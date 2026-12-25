// Qualità grafica: preset Basso / Medio / Ultra (più «Automatico» e «Personalizzato»), rilevamento del dispositivo,
// post-processing unificato e regolazioni della scena.
//
// - Preset: ogni preset fissa risoluzione (`quality`), ombre (`shadows`), bloom, riflessi e dettagli dei materiali.
//   «Automatico» sceglie il preset dal dispositivo (più prudente su smartphone e tablet); cambiando una singola voce
//   nelle Impostazioni si passa a «Personalizzato», che parte dai valori del preset in uso.
// - Post-processing (Medio e Ultra): EffectComposer di three/addons r160 (stessa release dell'import map, caricato in
//   modo dinamico: se il CDN non risponde si disegna come prima) con RenderPass su un render target HalfFloat (HDR,
//   MSAA dove c'è WebGL2), UnrealBloomPass (luci, fari, insegne e sole che «sbavano»), l'eventuale effetto
//   dell'ubriachezza come ShaderPass e OutputPass finale (tone mapping ACES del renderer + sRGB). Basso, o il bloom
//   spento, disegna direttamente sullo schermo come prima (ACES applicato dai materiali).
// - Scena: ombre scalabili (risoluzione e distanza, più corte su mobile), riflessi PBR (mappa d'ambiente del cielo)
//   attivabili, nebbia più o meno lontana secondo il preset (il colore e la distanza seguono già l'ora: DayCycle),
//   anisotropia e normal map di asfalto e facciate, insegne che brillano di sera.
// - Misuratore FPS facoltativo (#fps-meter) per vedere subito l'effetto di ogni voce.
import * as THREE from 'three';

/*
 * Rilievi (bumpMap) su triangoli più piccoli di un pixel: in three r160 le derivate nulle danno un vettore di lunghezza
 * zero da normalizzare e il pixel diventa «non un numero»; il bloom poi lo allarga e annerisce lo schermo. Qui la
 * normalizzazione ha un valore di riserva (va fatto prima che si compili il primo materiale).
 */
THREE.ShaderChunk.bumpmap_pars_fragment = THREE.ShaderChunk.bumpmap_pars_fragment
  .replace('vec3 perturbNormalArb(', 'vec3 sfpUnit( vec3 v, vec3 d ) { float l = dot( v, v ); return l > 1e-20 && l < 1e20 ? v * inversesqrt( l ) : d; }\n\tvec3 perturbNormalArb(')
  .replace('normalize( dFdx( surf_pos.xyz ) )', 'sfpUnit( dFdx( surf_pos.xyz ), vec3( 1.0, 0.0, 0.0 ) )')
  .replace('normalize( dFdy( surf_pos.xyz ) )', 'sfpUnit( dFdy( surf_pos.xyz ), vec3( 0.0, 1.0, 0.0 ) )')
  .replace('return normalize( abs( fDet ) * surf_norm - vGrad );', 'return sfpUnit( abs( fDet ) * surf_norm - vGrad, surf_norm );');

/* ---------- Dispositivo ---------- */
/**
 * Smartphone o tablet (schermo touch come comando principale, o browser mobile/iPad): attiva la modalità
 * prestazioni mobile (ombre leggere, meno traffico e pedoni lontani). Un PC con schermo touch e mouse non lo è.
 */
export function isMobileDevice() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const touch = 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0;
  if (!touch) return false;
  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPad|iPod|Mobile|Silk|Kindle/i.test(ua)) return true;
  if (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) return true; // iPadOS si presenta come Mac
  try { return window.matchMedia('(hover: none) and (pointer: coarse)').matches; } catch (e) { return false; }
}

const IS_MOBILE = isMobileDevice();

/* ---------- Preset ---------- */
/** Voci delle Impostazioni governate dal preset (Personalizzato le salva una per una). */
export const GRAPHICS_KEYS = ['quality', 'shadows', 'bloom', 'reflections', 'detail', 'density'];

export const GRAPHICS_PRESETS = {
  // Basso: niente post-processing, ombre corte e leggere, risoluzione contenuta, riflessi semplici
  low: { quality: 'medium', shadows: 'low', bloom: false, reflections: true, detail: false, density: 'low' },
  // Medio: bloom, ombre 2048 a 70 m, risoluzione fino a 1,5×
  medium: { quality: 'high', shadows: 'high', bloom: true, reflections: true, detail: true, density: 'medium' },
  // Ultra: ombre 4096 più lontane, risoluzione fino a 2× (1,75× su mobile), bloom più ampio
  ultra: { quality: 'ultra', shadows: 'ultra', bloom: true, reflections: true, detail: true, density: 'high' },
};

export const PRESET_LABELS = { auto: 'Automatico', low: 'Basso', medium: 'Medio', ultra: 'Ultra', custom: 'Personalizzato' };

/** Ombre: risoluzione della shadow map e metà del lato coperto attorno al giocatore (m). */
const SHADOW_TIERS = {
  off: { enabled: false, size: 1024, range: 70 },
  low: { enabled: true, size: 1024, range: 45 },
  high: { enabled: true, size: 2048, range: 70 },
  ultra: { enabled: true, size: 4096, range: 95 },
};

/**
 * Traffico e passanti: cars = mezzi in circolazione, people = passanti in più attorno a te (oltre ai 52 che abitano la città),
 * full = distanza (m) a cui un passante è una persona completa, reach = distanza a cui si vede la folla leggera,
 * patrols = pattuglie in giro. Su smartphone e tablet numeri e distanze più bassi.
 */
const CROWD_TIERS = IS_MOBILE ? {
  low: { cars: 18, people: 30, full: 10, reach: 70, patrols: 2 },
  medium: { cars: 26, people: 52, full: 12, reach: 85, patrols: 2 },
  high: { cars: 34, people: 76, full: 14, reach: 100, patrols: 2 },
} : {
  low: { cars: 28, people: 64, full: 14, reach: 90, patrols: 2 },
  medium: { cars: 42, people: 124, full: 18, reach: 115, patrols: 2 },
  high: { cars: 58, people: 190, full: 22, reach: 140, patrols: 3 },
};

/** Parametri del preset effettivo che non sono voci delle Impostazioni. */
const TUNING = {
  low: { fog: 0.82, bloomStrength: 0, bloomRadius: 0.4, anisotropy: 2, samples: 0, envStep: 0.08 },
  medium: { fog: 1, bloomStrength: 0.42, bloomRadius: 0.42, anisotropy: 8, samples: 4, envStep: 0.05 },
  ultra: { fog: 1.12, bloomStrength: 0.5, bloomRadius: 0.55, anisotropy: 16, samples: 4, envStep: 0.03 },
};
const BLOOM_THRESHOLD = 0.92; // in luce lineare prima dell'esposizione: solo ciò che supera il bianco brilla

/* ---------- Rilevamento automatico ---------- */
const DETECT_KEY = 'sfp_gfx_detect_v1';
let detected = null;
try { detected = localStorage.getItem(DETECT_KEY); } catch (e) { /* storage non disponibile */ }
if (!GRAPHICS_PRESETS[detected]) detected = null;

/** Nome della GPU (minuscolo) se il browser lo rivela, altrimenti ''. */
export function gpuName(renderer) {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return String(name || '').toLowerCase();
  } catch (e) {
    return '';
  }
}

/**
 * Preset consigliato per questo dispositivo. Smartphone e tablet partono da Basso e salgono a Medio solo con una
 * GPU recente o molta memoria; i PC vanno su Ultra con una GPU dedicata riconosciuta, altrimenti su Medio (grafica
 * integrata o nome della GPU nascosto dal browser), su Basso col rendering software. Il risultato resta salvato (`sfp_gfx_detect_v1`) per gli avvii successivi.
 */
export function detectPreset(renderer) {
  const gpu = gpuName(renderer);
  const caps = renderer.capabilities;
  const mem = navigator.deviceMemory || 0; // GB (solo Chrome/Edge/Android)
  const cores = navigator.hardwareConcurrency || 0;
  let preset;
  if (/swiftshader|llvmpipe|software|basic render/.test(gpu) || caps.maxTextureSize < 4096 || !caps.isWebGL2) preset = 'low';
  else if (IS_MOBILE) {
    const strongGpu = /apple gpu|adreno[^0-9]*(7[3-9]\d|[89]\d\d)|mali-g7[1-9]|mali-g[89]\d|mali-g7\d\d|immortalis|xclipse/.test(gpu);
    preset = strongGpu || (mem >= 8 && cores >= 8) ? 'medium' : 'low';
  } else {
    // PC: Ultra solo con una GPU dedicata riconosciuta (o Apple Silicon); grafica integrata o GPU nascosta → Medio
    const strongGpu = /nvidia|geforce|rtx|gtx|quadro|radeon rx|radeon pro|apple m\d/.test(gpu) && !/mx\d{3}/.test(gpu);
    preset = strongGpu && !(mem && mem <= 4) ? 'ultra' : 'medium';
  }
  detected = preset;
  try { localStorage.setItem(DETECT_KEY, preset); } catch (e) { /* storage non disponibile */ }
  return preset;
}

/** Preset scelto da «Automatico» (prima del rilevamento: Basso su mobile, Medio su PC). */
export function autoPreset() {
  return detected || (IS_MOBILE ? 'low' : 'medium');
}

/** Nome del preset effettivo: low / medium / ultra, oppure custom. */
export function presetName(s) {
  const p = s.gfxPreset || 'auto';
  if (p === 'auto') return autoPreset();
  return GRAPHICS_PRESETS[p] || p === 'custom' ? p : autoPreset();
}

/**
 * Valori grafici effettivi delle Impostazioni: quelli del preset, o le singole voci con «Personalizzato».
 * Ritorna anche le regolazioni interne (`tier`, `shadow`, `fog`, `bloomStrength`…).
 */
export function graphicsOf(s) {
  const name = presetName(s);
  const base = name === 'custom' ? {
    quality: s.quality || 'high',
    shadows: s.shadows || 'high',
    bloom: s.bloom !== false,
    reflections: s.reflections !== false,
    detail: s.detail !== false,
    density: CROWD_TIERS[s.density] ? s.density : 'medium',
  } : { ...GRAPHICS_PRESETS[name] };
  // Regolazioni interne: dal preset, o (Personalizzato) dalla risoluzione scelta
  const tier = name === 'custom' ? ({ low: 'low', medium: 'medium', high: 'medium', ultra: 'ultra' }[base.quality] || 'medium') : name;
  const t = TUNING[tier];
  const sh = { ...(SHADOW_TIERS[base.shadows] || SHADOW_TIERS.high) };
  if (IS_MOBILE) {
    // Su mobile ombre più piccole e più corte: la shadow map pesa più di quanto si veda su uno schermo piccolo
    sh.size = Math.min(sh.size, 2048);
    sh.range = Math.round(sh.range * 0.8);
  }
  return {
    ...base,
    preset: name,
    tier,
    shadow: sh,
    fog: t.fog,
    bloomStrength: base.bloom ? (TUNING[tier].bloomStrength || TUNING.medium.bloomStrength) : 0,
    bloomRadius: t.bloomRadius,
    anisotropy: base.detail ? t.anisotropy : 1,
    samples: IS_MOBILE ? Math.min(2, t.samples) : t.samples,
    envStep: t.envStep,
    crowd: CROWD_TIERS[base.density] || CROWD_TIERS.medium,
  };
}

/**
 * Traffico e passanti si alleggeriscono da soli quando il dispositivo non tiene il passo (sotto i 28 fotogrammi al secondo
 * per qualche secondo) e tornano quando il gioco è di nuovo fluido. k = quota di mezzi e passanti in giro (0,4-1).
 */
export class LoadGovernor {
  constructor() {
    this.k = 1;
    this.avg = 1 / 60;
    this.slow = 0;
    this.fast = 0;
    this.last = 0;
    this.warm = 6; // s: dopo il caricamento non si misura
  }

  /** Da chiamare a ogni fotogramma con performance.now(); true se la quota è cambiata. */
  frame(now) {
    const dt = (now - this.last) / 1000;
    this.last = now;
    if (!(dt > 0) || dt > 0.25) return false; // scheda nascosta o caricamento
    if (this.warm > 0) { this.warm -= dt; return false; }
    this.avg += (dt - this.avg) * 0.06;
    this.slow = this.avg > 1 / 28 ? Math.min(5, this.slow + dt) : Math.max(0, this.slow - dt);
    this.fast = this.avg < 1 / 50 ? this.fast + dt : 0;
    if (this.slow > 4 && this.k > 0.4) {
      this.k = Math.max(0.4, this.k - 0.15);
      this.slow = 0;
      return true;
    }
    if (this.fast > 14 && this.k < 1) {
      this.k = Math.min(1, this.k + 0.1);
      this.fast = 0;
      return true;
    }
    return false;
  }
}

/* ---------- Pipeline di disegno (post-processing unificato) ---------- */
let current = null;
/** La pipeline del renderer condiviso (creata in main.js). */
export function getPipeline() {
  return current;
}

/**
 * Un'unica strada per disegnare un fotogramma: diretto sullo schermo (Basso, bloom spento, addon non caricati,
 * finestre-portale del Grand Hotel che hanno bisogno dello schermo) oppure con l'EffectComposer.
 */
export class GraphicsPipeline {
  constructor(renderer) {
    this.renderer = renderer;
    this.composer = null;
    this.mods = null; // classi degli addon, caricate una volta
    this.loading = null;
    this.failed = false;
    this.want = false; // post-processing richiesto dalle Impostazioni
    this.opts = null;
    this.size = new THREE.Vector2();
    this.drunkPass = null;
    this.drunkFx = null;
    this.halfFloat = false;
    this.samples = 0;
    this.usedPost = false; // l'ultimo fotogramma è passato dal composer
    current = this;
  }

  /** Applica i valori grafici effettivi (graphicsOf): crea, aggiorna o spegne il composer. */
  apply(g) {
    this.opts = g;
    this.want = g.bloomStrength > 0;
    if (this.want && !this.mods && !this.failed) this.load();
    if (this.composer) this.configure();
  }

  load() {
    if (this.loading) return this.loading;
    this.loading = Promise.all([
      import('three/addons/postprocessing/EffectComposer.js'),
      import('three/addons/postprocessing/RenderPass.js'),
      import('three/addons/postprocessing/UnrealBloomPass.js'),
      import('three/addons/postprocessing/ShaderPass.js'),
      import('three/addons/postprocessing/OutputPass.js'),
    ]).then(([a, b, c, d, e]) => {
      this.mods = { EffectComposer: a.EffectComposer, RenderPass: b.RenderPass, UnrealBloomPass: c.UnrealBloomPass, ShaderPass: d.ShaderPass, OutputPass: e.OutputPass };
      if (this.want) this.build();
    }).catch((err) => {
      this.failed = true; // si continua a disegnare direttamente, come prima
      console.warn('[Street for Paradise] post-processing non disponibile:', err);
    });
    return this.loading;
  }

  /** Render target HDR del composer: HalfFloat se la GPU può disegnarci sopra, MSAA con WebGL2. */
  makeTarget(samples) {
    const r = this.renderer;
    const gl2 = r.capabilities.isWebGL2;
    const half = gl2 ? r.extensions.has('EXT_color_buffer_float') || r.extensions.has('EXT_color_buffer_half_float') : r.extensions.has('EXT_color_buffer_half_float');
    this.halfFloat = half;
    r.getDrawingBufferSize(this.size);
    return new THREE.WebGLRenderTarget(Math.max(1, this.size.x), Math.max(1, this.size.y), {
      type: half ? THREE.HalfFloatType : THREE.UnsignedByteType,
      samples: gl2 ? samples : 0,
    });
  }

  build() {
    const M = this.mods, r = this.renderer;
    if (!M || this.composer) return;
    this.samples = this.opts ? this.opts.samples : 0;
    this.composer = new M.EffectComposer(r, this.makeTarget(this.samples));
    this.renderPass = new M.RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    this.bloomPass = new M.UnrealBloomPass(new THREE.Vector2(this.size.x, this.size.y), 0.4, 0.4, BLOOM_THRESHOLD);
    // Un pixel non valido (NaN o infinito) non deve mai entrare nelle sfocature del bloom; il riflesso del sole su una
    // carrozzeria (migliaia di volte il bianco) resta un luccichio e non diventa una macchia quadrata
    const hp = this.bloomPass.materialHighPassFilter;
    if (hp) hp.fragmentShader = hp.fragmentShader.replace('vec4 texel = texture2D( tDiffuse, vUv );', `vec4 texel = texture2D( tDiffuse, vUv );
      if ( ! ( texel.r >= 0.0 && texel.g >= 0.0 && texel.b >= 0.0 && texel.r + texel.g + texel.b < 60000.0 ) ) texel = vec4( 0.0 );
      texel.rgb = min( texel.rgb, vec3( 7.0 ) );`);
    this.outputPass = new M.OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);
    this.composedSize = new THREE.Vector2(-1, -1);
    this.configure();
  }

  configure() {
    const g = this.opts;
    if (!g || !this.composer) return;
    // Antialiasing del render target: cambia solo ricreando il composer
    if (g.samples !== this.samples) {
      this.destroyComposer();
      this.build();
      return;
    }
    this.bloomPass.strength = g.bloomStrength;
    this.bloomPass.radius = g.bloomRadius;
    this.bloomPass.threshold = BLOOM_THRESHOLD;
  }

  /** Dimensioni del composer allineate al canvas (pixel ratio compreso), controllate a ogni fotogramma. */
  syncSize() {
    const r = this.renderer;
    r.getDrawingBufferSize(this.size);
    if (this.size.x === this.composedSize.x && this.size.y === this.composedSize.y) return;
    this.composedSize.copy(this.size);
    const pr = r.getPixelRatio();
    this.composer.setPixelRatio(pr);
    this.composer.setSize(this.size.x / pr, this.size.y / pr);
  }

  /** ShaderPass dell'ubriachezza con il materiale della partita in corso (DrunkEffect di drunk.js). */
  drunkPassFor(fx) {
    if (this.drunkFx === fx && this.drunkPass) return this.drunkPass;
    if (this.drunkPass) {
      this.composer.removePass(this.drunkPass);
      this.drunkPass.fsQuad.dispose(); // il materiale appartiene a DrunkEffect
    }
    this.drunkFx = fx;
    this.drunkPass = new this.mods.ShaderPass(fx.material, 'tDiffuse');
    this.composer.insertPass(this.drunkPass, 2); // dopo il bloom, prima di OutputPass
    return this.drunkPass;
  }

  /**
   * Disegna scene/camera. opts: { fx: DrunkEffect, amount, trip, time, pre } come DrunkEffect.render.
   * Con un passaggio preliminare (finestre-portale) si disegna direttamente: le «foto» della strada sono già
   * in colore di schermo e non devono ripassare dal tone mapping.
   */
  render(scene, camera, opts = null) {
    const fx = opts && opts.fx;
    const pre = opts && opts.pre;
    const post = this.want && this.composer && !pre;
    this.usedPost = !!post;
    if (!post) {
      if (fx) fx.render(scene, camera, opts.amount || 0, opts.time || 0, opts.trip || 0, pre || null);
      else this.renderer.render(scene, camera);
      return;
    }
    this.syncSize();
    this.renderPass.scene = scene;
    this.renderPass.camera = camera;
    if (fx) {
      const pass = this.drunkPassFor(fx);
      const amount = fx.setUniforms(opts.amount || 0, opts.time || 0, opts.trip || 0);
      pass.enabled = amount >= 0.01;
    } else if (this.drunkPass) this.drunkPass.enabled = false;
    this.composer.render();
  }

  /** La partita è finita: il passaggio dell'ubriachezza va via con il suo materiale. */
  releaseFx(fx) {
    if (!this.drunkPass || this.drunkFx !== fx) return;
    this.composer.removePass(this.drunkPass);
    this.drunkPass.fsQuad.dispose();
    this.drunkPass = null;
    this.drunkFx = null;
  }

  destroyComposer() {
    if (!this.composer) return;
    if (this.drunkPass) { this.drunkPass.fsQuad.dispose(); this.drunkPass = null; this.drunkFx = null; }
    this.bloomPass.dispose();
    this.outputPass.dispose();
    this.composer.renderTarget1.dispose();
    this.composer.renderTarget2.dispose();
    this.composer = null;
  }

  dispose() {
    this.destroyComposer();
  }
}

/* ---------- Scena: ombre, riflessi, nebbia, materiali e insegne ---------- */
/**
 * Applica i valori grafici effettivi alla partita: ombre (risoluzione e distanza), riflessi PBR, distanza della
 * nebbia, anisotropia e normal map dei materiali della città.
 */
export function applySceneGraphics(game, g) {
  const dc = game.dayCycle;
  dc.setShadows(g.shadow.enabled, g.shadow.size, g.shadow.range);
  dc.setReflections(g.reflections, g.envStep);
  dc.fogScale = g.fog;
  materialDetail(game).apply(g, game.renderer);
}

/** Materiali della città con texture: anisotropia e normal map attivabili (una ricompilazione solo al cambio). */
class MaterialDetail {
  constructor(root) {
    this.items = []; // { mat, normalMap }
    this.textures = new Set();
    this.signs = new Set(); // insegne (MeshBasicMaterial con texture d'insegna)
    root.traverse((o) => {
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of mats) {
        if (m.normalMap && !this.items.some((it) => it.mat === m)) this.items.push({ mat: m, normalMap: m.normalMap });
        for (const k of ['map', 'normalMap', 'roughnessMap']) if (m[k] && m[k].isTexture) this.textures.add(m[k]);
        if (m.isMeshBasicMaterial && m.map && m.map.userData && m.map.userData.sign) this.signs.add(m);
      }
    });
    this.detail = true;
    this.aniso = -1;
    this.glow = -1;
  }

  apply(g, renderer) {
    const aniso = Math.max(1, Math.min(g.anisotropy, renderer.capabilities.getMaxAnisotropy() || 1));
    if (aniso !== this.aniso) {
      this.aniso = aniso;
      for (const t of this.textures) {
        if (t.anisotropy === aniso) continue;
        t.anisotropy = aniso;
        t.needsUpdate = true;
      }
    }
    if (g.detail !== this.detail) {
      this.detail = g.detail;
      for (const it of this.items) {
        it.mat.normalMap = g.detail ? it.normalMap : null;
        it.mat.needsUpdate = true;
      }
    }
  }

  /**
   * Insegne: col post-processing passano anche loro dal tone mapping (OutputPass), quindi vengono alzate oltre il
   * bianco per restare piene e, di sera, brillare col bloom. Senza post-processing restano a 1 (toneMapped: false).
   */
  setSignGlow(post, night) {
    const k = post ? 1.18 + night * 0.95 : 1;
    if (Math.abs(k - this.glow) < 0.01) return;
    this.glow = k;
    for (const m of this.signs) m.color.setScalar(k);
  }
}

const DETAIL = new WeakMap(); // Game → MaterialDetail (la città si costruisce una volta per partita)
function materialDetail(game) {
  let d = DETAIL.get(game);
  if (!d) {
    d = new MaterialDetail(game.world.group || game.scene);
    DETAIL.set(game, d);
  }
  return d;
}

/** Ogni fotogramma: intensità delle insegne secondo la notte e il post-processing in uso. */
export function updateSceneGraphics(game, pipeline, night) {
  const bloom = !!(pipeline && pipeline.want && pipeline.composer);
  materialDetail(game).setSignGlow(bloom, night);
  if (game.world) game.world.bloom = bloom; // lampade dei semafori: più tenui senza alone, così il colore resta netto (updateTraffic)
}

/* ---------- Misuratore FPS ---------- */
/** FPS, millisecondi per fotogramma, draw call e preset in un riquadro in alto (#fps-meter). */
export class FpsMeter {
  constructor(el) {
    this.el = el;
    this.on = false;
    this.acc = 0;
    this.frames = 0;
    this.ms = 0;
    this.fps = 0;
    this.label = '';
  }

  setVisible(on, label = '') {
    this.on = !!on;
    this.label = label;
    if (this.el) this.el.classList.toggle('hidden', !this.on);
  }

  /** realDt: secondi reali tra due fotogrammi (non limitati), calls: draw call dell'ultimo fotogramma. */
  tick(realDt, calls, post) {
    if (!this.on || !this.el) return;
    this.acc += realDt;
    this.frames++;
    if (this.acc < 0.5) return;
    this.fps = this.frames / this.acc;
    this.ms = (this.acc / this.frames) * 1000;
    this.acc = 0;
    this.frames = 0;
    const cls = this.fps >= 50 ? 'good' : this.fps >= 30 ? 'ok' : 'bad';
    this.el.className = `fps-meter ${cls}`;
    this.el.innerHTML = `<b>${Math.round(this.fps)}</b><span>FPS</span><span>${this.ms.toFixed(1)} ms</span><span>${calls} draw</span><span>${post ? 'Bloom' : 'Diretto'}</span><span>${this.label}</span>`;
  }
}
