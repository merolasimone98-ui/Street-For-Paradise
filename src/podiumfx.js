/**
 * Premiazioni dei tornei della Cittadella e del Gran Premio (usato da PodiumCeremony di sportscenes.js):
 * - PodiumCrowd: tifosi veri attorno al podio, rivolti verso il primo classificato: applausi non sincronizzati,
 *   esultanze con salti di gioia, bandiere sventolate e sciarpe tese «CAMPIONI» nei colori della squadra.
 *   Quanti, lo decide il preset grafico (Basso 8, Medio 12, Ultra 16; al massimo 8 su smartphone).
 * - PodiumLights: due torri di luci con proiettori PBR e fasci volumetrici additivi (shader, nessuna luce in più),
 *   pozze di luce sui gradini, cono dorato e pulviscolo sul campione: brillano col bloom del post-processing.
 * - makeCup / trophyMetal / Glints: coppa e medaglie in metallo fisico (riflettono l'environment map) con luccichii.
 */
import * as THREE from 'three';
import { randomLook } from './characters.js';
import { graphicsOf } from './graphics-quality.js';
import { MOBILE } from './settings.js';
import { tr } from './i18n.js';
import { disposeObject3D } from './ui.js';

const rand = (a, b) => a + Math.random() * (b - a);
const hex = (c) => `#${((c >>> 0) & 0xffffff).toString(16).padStart(6, '0')}`;
const UP = new THREE.Vector3(0, 1, 0);

/* ---------- Texture procedurali (canvas) ---------- */
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Alone morbido (centro bianco → bordo trasparente): pozze di luce, riflessi delle lenti, pulviscolo. */
function glowTexture() {
  return canvasTex(128, 128, (g, w, h) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.35, 'rgba(255,255,255,0.5)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, w, h);
  });
}

/** Stellina a quattro punte dei luccichii sul metallo. */
function starTexture() {
  return canvasTex(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 24);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
    for (const horiz of [true, false]) {
      const lg = horiz ? g.createLinearGradient(0, 0, 128, 0) : g.createLinearGradient(0, 0, 0, 128);
      lg.addColorStop(0, 'rgba(255,255,255,0)');
      lg.addColorStop(0.5, 'rgba(255,255,255,0.95)');
      lg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = lg;
      if (horiz) g.fillRect(0, 61, 128, 6);
      else g.fillRect(61, 0, 6, 128);
    }
  });
}

/** Bandiera dei tifosi: due bande con i colori della squadra (o di festa) e una stella. */
function flagTexture(c1, c2) {
  return canvasTex(96, 64, (g) => {
    g.fillStyle = hex(c1);
    g.fillRect(0, 0, 96, 32);
    g.fillStyle = hex(c2);
    g.fillRect(0, 32, 96, 32);
    g.fillStyle = 'rgba(255,210,74,0.95)';
    g.font = '900 30px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('★', 48, 33);
  });
}

/** Sciarpa da stadio: colore della squadra, righe alle estremità e la scritta «CAMPIONI». */
function scarfTexture(c1, c2, text) {
  return canvasTex(512, 64, (g) => {
    g.fillStyle = hex(c1);
    g.fillRect(0, 0, 512, 64);
    g.fillStyle = hex(c2);
    for (const x of [6, 24, 476, 494]) g.fillRect(x, 0, 12, 64);
    g.fillRect(0, 3, 512, 4);
    g.fillRect(0, 57, 512, 4);
    g.font = '800 38px Oswald, Inter, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 256, 33, 400);
  });
}

/* ---------- Metalli, coppa e luccichii ---------- */
/** Colori base dei metalli (oro, argento, bronzo). */
export const PODIUM_METALS = [0xd9a830, 0xc9cfd6, 0xb5763d];

/** Metallo lucido di medaglie e coppe: fisicamente basato, riflette l'environment map della scena. */
export function trophyMetal(place = 1) {
  return new THREE.MeshPhysicalMaterial({
    color: PODIUM_METALS[place - 1] || PODIUM_METALS[2],
    metalness: 1,
    roughness: place === 1 ? 0.16 : 0.22,
    clearcoat: 0.6,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.5,
  });
}

/**
 * Coppa del torneo: corpo d'oro tornito con coperchio e pomolo, due grandi manici, base di marmo nero con fascia
 * dorata. `userData.grip` = altezza dei manici (dove stanno le mani), `userData.glints` = punti dei luccichii.
 */
export function makeCup() {
  const g = new THREE.Group();
  const gold = trophyMetal(1);
  gold.side = THREE.DoubleSide;
  const marble = new THREE.MeshPhysicalMaterial({ color: 0x15161b, roughness: 0.2, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05 });
  const add = (geo, mat, y) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.y = y;
    m.castShadow = true;
    g.add(m);
    return m;
  };
  add(new THREE.CylinderGeometry(0.085, 0.095, 0.06, 32), marble, 0.03);
  add(new THREE.CylinderGeometry(0.0965, 0.0965, 0.014, 32), gold, 0.03);
  add(new THREE.CylinderGeometry(0.066, 0.078, 0.05, 32), marble, 0.085);
  const prof = [
    [0, 0.11], [0.05, 0.11], [0.053, 0.118], [0.03, 0.13], [0.018, 0.16], [0.016, 0.2], [0.027, 0.214], [0.02, 0.228],
    [0.03, 0.244], [0.06, 0.27], [0.09, 0.31], [0.107, 0.36], [0.112, 0.41], [0.106, 0.44], [0.119, 0.452], [0.115, 0.462],
    [0.1, 0.474], [0.062, 0.492], [0.024, 0.5], [0.012, 0.506], [0.012, 0.516], [0, 0.518],
  ];
  add(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 40), gold, 0);
  add(new THREE.SphereGeometry(0.022, 18, 12), gold, 0.535);
  for (const sx of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.009, 10, 24, Math.PI * 1.25), gold);
    h.position.set(sx * 0.124, 0.37, 0);
    h.rotation.z = sx > 0 ? -Math.PI * 0.625 : Math.PI * 0.375;
    h.castShadow = true;
    g.add(h);
  }
  g.userData.grip = 0.37;
  g.userData.glints = [[0.07, 0.4, 0.085, 0.13], [-0.075, 0.31, 0.07, 0.1], [0.02, 0.48, 0.09, 0.1]];
  return g;
}

/** Luccichii che si accendono e si spengono sul metallo (sprite additivi: col bloom diventano stelline). */
export class Glints {
  constructor() {
    this.list = [];
    this.tex = starTexture();
  }

  add(parent, x, y, z, size = 0.1) {
    const m = new THREE.SpriteMaterial({ map: this.tex, color: 0xfff3d0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 });
    const s = new THREE.Sprite(m);
    s.position.set(x, y, z);
    s.scale.setScalar(size);
    s.renderOrder = 3;
    parent.add(s);
    this.list.push({ s, size, ph: Math.random() * 6.28, sp: 1.4 + Math.random() * 1.8 });
    return s;
  }

  update(t) {
    for (const g of this.list) {
      const k = Math.pow(Math.max(0, Math.sin(t * g.sp + g.ph)), 6);
      g.s.material.opacity = 0.12 + k * 0.88;
      g.s.material.rotation = t * 0.5 + g.ph;
      g.s.scale.setScalar(g.size * (0.5 + k));
    }
  }

  dispose() {
    for (const g of this.list) {
      if (g.s.parent) g.s.parent.remove(g.s);
      g.s.material.dispose();
    }
    this.list.length = 0;
    this.tex.dispose();
  }
}

/* ---------- Tifosi attorno al podio ---------- */
const FANS = { low: 8, medium: 12, ultra: 16 };
const FLAG_COLORS = [[0xd8202a, 0xffffff], [0x1d4ea0, 0xffd24a], [0x2f8f4e, 0xffffff], [0xffd24a, 0x1d1d22], [0x6b2fa0, 0xffffff]];

/** Posti ai lati del podio (coordinate locali, prima fila vicina, poi dietro): mai tra la camera e gli atleti. */
function fanSpots(P, n) {
  const out = [];
  for (let row = 0; row < 3; row++) {
    for (let k = 0; k < 5; k++) {
      for (const side of [-1, 1]) {
        out.push({
          x: P.x + side * (4.8 + row * 0.85 + (k % 2) * 0.32 + rand(-0.08, 0.08)),
          z: P.z - 0.5 + k * 0.95 + (row % 2) * 0.45 + rand(-0.08, 0.08),
        });
      }
    }
  }
  return out.slice(0, n);
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
const _m = new THREE.Matrix4();

export class PodiumCrowd {
  /**
   * @param cer scena della premiazione (SceneBase: person(), game)
   * @param P podio (coordinate locali dell'interno)
   * @param colors [maglia, dettagli] della squadra campione (sport di squadra e Gran Premio) o null
   */
  constructor(cer, P, colors = null) {
    this.game = cer.game;
    const tier = graphicsOf(this.game.settings || {}).tier;
    let n = FANS[tier] || FANS.medium;
    if (MOBILE) n = Math.min(n, 8);
    this.fans = [];
    this.flags = [];
    this.scarves = [];
    this.textures = [];
    this.party = false;
    this.cheerT = 0;
    this.frame = 0;
    const c2 = colors ? (colors[1] ?? 0xffffff) : 0xffffff;
    const scarfTex = colors ? scarfTexture(colors[0], c2, tr('CAMPIONI')) : null;
    if (scarfTex) {
      this.textures.push(scarfTex);
      this.scarfGeo = new THREE.PlaneGeometry(1, 0.17);
    }
    const champ = { x: P.x, z: P.z + 0.3 };
    fanSpots(P, n).forEach((s, i) => {
      const look = randomLook();
      if (colors && Math.random() < 0.55) look.shirt = colors[0];
      if (colors && look.cap) look.cap = c2;
      const a = cer.person(look, s.x, s.z, Math.atan2(champ.x - s.x, champ.z - s.z));
      if (tier === 'low') a.p.traverse((o) => { if (o.isMesh) o.castShadow = false; });
      a.anim.time = Math.random() * 4; // applausi e sventolii non sincronizzati
      const role = i % 4 === 1 ? 'flag' : colors && i % 4 === 3 ? 'scarf' : i % 3 === 0 ? 'jump' : 'cheer';
      const fan = { a, role, y: a.p.position.y, ph: Math.random() * 6.28 };
      if (role === 'flag') this.addFlag(fan, colors ? [colors[0], c2] : FLAG_COLORS[i % FLAG_COLORS.length]);
      if (role === 'scarf') this.addScarf(fan, scarfTex);
      a.state = role === 'flag' ? 'flag' : role === 'scarf' ? 'cheer' : 'clap';
      this.fans.push(fan);
    });
  }

  /** Bandiera impugnata con la destra (asta lungo il braccio alzato, telo mosso dal vento). */
  addFlag(fan, [c1, c2]) {
    const hand = fan.a.p.userData.holdMain;
    if (!hand) { fan.role = 'cheer'; return; }
    const tex = flagTexture(c1, c2);
    const rig = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 1.05, 6), new THREE.MeshStandardMaterial({ color: 0xc9ced4, metalness: 0.85, roughness: 0.35 }));
    pole.position.y = -0.44;
    rig.add(pole);
    const geo = new THREE.PlaneGeometry(0.62, 0.4, 10, 5);
    geo.translate(0.325, -0.74, 0);
    const cloth = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.86, side: THREE.DoubleSide }));
    cloth.castShadow = true;
    rig.add(cloth);
    hand.add(rig);
    this.flags.push({ cloth, base: Float32Array.from(geo.attributes.position.array), ph: fan.ph });
  }

  /** Sciarpa tesa tra le mani alzate (posizionata a ogni fotogramma tra i due palmi). */
  addScarf(fan, tex) {
    const m = new THREE.Mesh(this.scarfGeo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, side: THREE.DoubleSide }));
    m.castShadow = true;
    this.game.scene.add(m);
    this.scarves.push({ m, fan });
  }

  /** Esultanza breve (medaglie di bronzo e d'argento). */
  cheer(sec = 1.2) {
    this.cheerT = Math.max(this.cheerT, sec);
  }

  /** Festa per il campione: braccia al cielo, salti di gioia, sciarpe e bandiere. */
  celebrate() {
    this.party = true;
  }

  update(dt, t) {
    if (this.cheerT > 0) this.cheerT -= dt;
    for (const f of this.fans) {
      const a = f.a;
      if (f.role === 'flag') a.state = 'flag';
      else if (f.role === 'scarf') a.state = 'cheer';
      else if (this.party) a.state = f.role === 'jump' || f.ph > 2.4 ? 'cheer' : 'clap';
      else a.state = this.cheerT > 0 && f.ph > 1.8 ? 'cheer' : 'clap';
      const hop = this.party && (f.role === 'jump' || f.role === 'scarf') ? Math.max(0, Math.sin(t * 7.5 + f.ph)) * 0.15 : 0;
      a.p.position.y = f.y + hop;
    }
    if (this.flags.length && ++this.frame % 2 === 0) this.waveFlags(t);
    if (this.scarves.length) this.placeScarves();
  }

  waveFlags(t) {
    for (const f of this.flags) {
      const pos = f.cloth.geometry.attributes.position, b = f.base;
      for (let i = 0; i < pos.count; i++) {
        const bx = b[i * 3], by = b[i * 3 + 1];
        const k = Math.max(0, bx - 0.015) / 0.62;
        const w = Math.sin(t * 11 + f.ph - bx * 9 + by * 2.5);
        pos.array[i * 3] = bx - k * k * 0.04 * (1 + w);
        pos.array[i * 3 + 2] = w * 0.11 * k;
      }
      pos.needsUpdate = true;
      f.cloth.geometry.computeVertexNormals();
    }
  }

  placeScarves() {
    for (const s of this.scarves) {
      const u = s.fan.a.p.userData;
      if (!u.handL || !u.handR) continue;
      u.handL.updateWorldMatrix(true, false);
      u.handR.updateWorldMatrix(true, false);
      _a.set(0, -0.06, 0).applyMatrix4(u.handL.matrixWorld);
      _b.set(0, -0.06, 0).applyMatrix4(u.handR.matrixWorld);
      const d = _a.distanceTo(_b);
      _x.subVectors(_b, _a).normalize();
      _y.copy(UP).addScaledVector(_x, -_x.y).normalize();
      _z.crossVectors(_x, _y);
      _m.makeBasis(_x, _y, _z);
      s.m.quaternion.setFromRotationMatrix(_m);
      s.m.position.addVectors(_a, _b).multiplyScalar(0.5);
      s.m.position.y -= 0.07;
      s.m.scale.set(d + 0.14, 1, 1);
    }
  }

  dispose() {
    for (const s of this.scarves) {
      this.game.scene.remove(s.m);
      s.m.material.dispose();
    }
    this.scarves.length = 0;
    if (this.scarfGeo) this.scarfGeo.dispose();
    for (const t of this.textures) t.dispose();
    this.textures.length = 0;
    this.flags.length = 0;
    this.fans.length = 0; // le persone (e le bandiere nelle loro mani) le smonta la scena
  }
}

/* ---------- Luci del podio ---------- */
const BEAM_VS = `
varying float vAlong;
varying vec3 vN;
varying vec3 vV;
void main() {
  vAlong = uv.y;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

// Fascio volumetrico: più intenso vicino alla sorgente e al centro del cono (bordi sfumati), tremolio leggero
const BEAM_FS = `
uniform vec3 uColor;
uniform float uInt;
uniform float uTime;
uniform float uTopFade;
varying float vAlong;
varying vec3 vN;
varying vec3 vV;
void main() {
  // Interpolazione: vAlong può uscire appena da [0, 1] e pow() di un negativo darebbe NaN (schermo nero col bloom)
  float va = clamp(vAlong, 0.0, 1.0);
  float edge = pow(clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 1.8);
  float src = pow(va, 1.3);
  float top = mix(1.0, 1.0 - smoothstep(0.7, 1.0, va), uTopFade);
  float end = smoothstep(0.0, 0.14, va);
  float flick = 0.93 + 0.07 * sin(uTime * 6.0 + va * 11.0);
  float a = max(edge * (0.22 + 0.78 * src) * top * end * uInt * flick, 0.0);
  gl_FragColor = vec4(uColor * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function beamMaterial(color, topFade = 0) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uInt: { value: 0 }, uTime: { value: 0 }, uTopFade: { value: topFade } },
    vertexShader: BEAM_VS,
    fragmentShader: BEAM_FS,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/** Cono aperto dall'origine verso +Z, lungo `len`: raggio `r0` alla sorgente (uv.y = 1), `r1` in fondo. */
function beamGeometry(len, r0, r1) {
  const g = new THREE.CylinderGeometry(r0, r1, len, 28, 1, true);
  g.translate(0, -len / 2, 0);
  g.rotateX(-Math.PI / 2);
  return g;
}

export class PodiumLights {
  /**
   * @param parent gruppo della scena (coordinate locali dell'interno)
   * @param P podio { x, z, steps: [{ n, x, y, z }] }
   * @param strength intensità dei fasci (all'aperto di giorno più tenui)
   */
  constructor(parent, P, strength = 1) {
    this.root = new THREE.Group();
    parent.add(this.root);
    this.strength = strength;
    this.level = 0;
    this.gold = 0;
    this.goldTarget = 0;
    this.beams = [];
    this.flares = [];
    this.pools = [];
    this.glow = glowTexture();
    this.mats = {
      alu: new THREE.MeshStandardMaterial({ color: 0xaab2bc, metalness: 0.9, roughness: 0.32 }),
      black: new THREE.MeshStandardMaterial({ color: 0x17181c, metalness: 0.55, roughness: 0.48 }),
      lens: new THREE.MeshStandardMaterial({ color: 0x0c0c0d, emissive: 0xfff0d6, emissiveIntensity: 0, roughness: 0.15 }),
      lensGold: new THREE.MeshStandardMaterial({ color: 0x0c0c0d, emissive: 0xffd38a, emissiveIntensity: 0, roughness: 0.15 }),
    };
    this.poolGeo = new THREE.PlaneGeometry(1, 1);
    const step = (n) => P.steps.find((s) => s.n === n);
    const s1 = step(1);
    this.root.updateWorldMatrix(true, false);
    for (const side of [-1, 1]) {
      const tx = P.x + side * 3.6, tz = P.z - 0.3;
      this.tree(tx, tz);
      // Due proiettori per torre: uno sul gradino vicino, uno (dorato) sul campione
      const near = step(side < 0 ? 3 : 2);
      if (near) this.head(tx, 3.16, tz + 0.2, near, false);
      if (s1) this.head(tx, 3.44, tz - 0.2, s1, true);
    }
    for (const s of P.steps) this.pool(s.x, s.y + 0.008, s.z, 0.62, 0.6, s.n === 1);
    this.pool(P.x, 0.075, P.z + 1.4, 2.4, 1.3, false);
    if (s1) this.halo(s1);
  }

  add(geo, mat, x, y, z) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    this.root.add(m);
    return m;
  }

  /** Torre di luci: treppiede, palo telescopico, barra in alto e cavo. */
  tree(x, z) {
    const { alu, black } = this.mats;
    this.add(new THREE.CylinderGeometry(0.028, 0.036, 3.3, 12), alu, x, 1.65, z);
    this.add(new THREE.CylinderGeometry(0.042, 0.042, 0.08, 12), black, x, 1.55, z); // ghiera del telescopico
    const top = new THREE.Vector3(x, 0.62, z);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + 0.5;
      const foot = new THREE.Vector3(x + Math.sin(a) * 0.55, 0.02, z + Math.cos(a) * 0.55);
      const dir = top.clone().sub(foot);
      const leg = this.add(new THREE.CylinderGeometry(0.016, 0.016, dir.length(), 8), black, (foot.x + top.x) / 2, (foot.y + top.y) / 2, (foot.z + top.z) / 2);
      leg.quaternion.setFromUnitVectors(UP, dir.normalize());
      this.add(new THREE.SphereGeometry(0.026, 8, 6), black, foot.x, 0.026, foot.z);
    }
    this.add(new THREE.BoxGeometry(0.05, 0.05, 0.84), alu, x, 3.3, z);
    this.add(new THREE.CylinderGeometry(0.007, 0.007, 3.2, 6), black, x + 0.045, 1.62, z + 0.02);
  }

  /** Proiettore puntato sul petto dell'atleta del gradino `target`, con fascio, lente luminosa e riflesso. */
  head(x, y, z, target, gold) {
    const { black } = this.mats;
    const h = new THREE.Group();
    h.position.set(x, y, z);
    this.root.add(h);
    const can = new THREE.CylinderGeometry(0.11, 0.13, 0.3, 20);
    can.rotateX(Math.PI / 2);
    const body = new THREE.Mesh(can, black);
    body.castShadow = true;
    h.add(body);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.012, 8, 24), black);
    rim.position.z = 0.15;
    h.add(rim);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.1, 24), gold ? this.mats.lensGold : this.mats.lens);
    lens.position.z = 0.153;
    h.add(lens);
    for (const sx of [-1, 1]) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.22, 0.06), black);
      plate.position.set(sx * 0.145, -0.05, 0);
      h.add(plate);
    }
    const tgt = new THREE.Vector3(target.x, target.y + 1.25, target.z + 0.05);
    h.lookAt(this.root.localToWorld(tgt.clone()));
    const mat = beamMaterial(gold ? 0xffcf7a : 0xfff1dc);
    const beam = new THREE.Mesh(beamGeometry(Math.max(1, tgt.distanceTo(h.position) - 0.05), 0.1, gold ? 0.58 : 0.52), mat);
    beam.position.z = 0.16;
    beam.renderOrder = 2;
    h.add(beam);
    const flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color: gold ? 0xffd38a : 0xfff0d6, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
    flare.position.z = 0.19;
    flare.scale.setScalar(0.55);
    flare.renderOrder = 3;
    h.add(flare);
    this.beams.push({ mat, gold });
    this.flares.push({ s: flare, gold, ph: Math.random() * 6.28 });
  }

  /** Pozza di luce additiva su gradini e tappeto. */
  pool(x, y, z, rx, rz, gold) {
    const m = new THREE.Mesh(this.poolGeo, new THREE.MeshBasicMaterial({
      map: this.glow, color: gold ? 0xffd38a : 0xfff2e0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0,
      polygonOffset: true, polygonOffsetFactor: -2,
    }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.scale.set(rx * 2, rz * 2, 1);
    m.renderOrder = 1;
    this.root.add(m);
    this.pools.push({ m, gold });
  }

  /** Cono dorato dall'alto sul campione e pulviscolo d'oro che sale lentamente. */
  halo(s1) {
    this.haloMat = beamMaterial(0xffd07a, 1);
    const cone = new THREE.Mesh(beamGeometry(5.4, 0.3, 0.8), this.haloMat);
    cone.position.set(s1.x, s1.y + 5.4, s1.z);
    cone.rotation.x = Math.PI / 2;
    cone.renderOrder = 2;
    this.root.add(cone);
    const n = 42;
    this.motes = [];
    for (let i = 0; i < n; i++) this.motes.push({ a: Math.random() * 6.28, r: Math.random() * 0.55, y: Math.random() * 3.3, sp: rand(0.22, 0.6) });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.moteMat = new THREE.PointsMaterial({ map: this.glow, color: 0xffe2a0, size: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 });
    this.points = new THREE.Points(geo, this.moteMat);
    this.points.position.set(s1.x, s1.y, s1.z);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
    this.root.add(this.points);
  }

  /** Luce piena e dorata sul primo classificato (dopo la medaglia d'oro). */
  champion() {
    this.goldTarget = 1;
  }

  update(dt, t) {
    this.level = Math.min(1, this.level + dt / 0.8);
    this.gold += (this.goldTarget - this.gold) * (1 - Math.exp(-2.5 * dt));
    const L = this.level * this.strength;
    for (const b of this.beams) {
      b.mat.uniforms.uInt.value = L * (b.gold ? 0.3 + 0.4 * this.gold : 0.3);
      b.mat.uniforms.uTime.value = t;
    }
    this.mats.lens.emissiveIntensity = 3.2 * this.level;
    this.mats.lensGold.emissiveIntensity = (2.6 + 2.4 * this.gold) * this.level;
    for (const f of this.flares) f.s.material.opacity = this.level * (f.gold ? 0.5 + 0.4 * this.gold : 0.5) * (0.92 + 0.08 * Math.sin(t * 9 + f.ph));
    for (const p of this.pools) p.m.material.opacity = L * (p.gold ? 0.32 + 0.4 * this.gold : 0.28);
    if (this.haloMat) {
      this.haloMat.uniforms.uInt.value = L * this.gold * (0.4 + 0.06 * Math.sin(t * 2.2));
      this.haloMat.uniforms.uTime.value = t;
    }
    if (this.points) {
      this.moteMat.opacity = this.gold * this.level * 0.9;
      const arr = this.points.geometry.attributes.position.array;
      for (let i = 0; i < this.motes.length; i++) {
        const m = this.motes[i];
        m.y += m.sp * dt;
        if (m.y > 3.4) m.y = 0.15;
        m.a += dt * 0.6;
        const r = m.r * (0.6 + m.y * 0.12);
        arr[i * 3] = Math.cos(m.a) * r;
        arr[i * 3 + 1] = m.y;
        arr[i * 3 + 2] = Math.sin(m.a) * r;
      }
      this.points.geometry.attributes.position.needsUpdate = true;
    }
  }

  dispose() {
    if (this.root.parent) this.root.parent.remove(this.root);
    disposeObject3D(this.root);
    this.poolGeo.dispose();
    this.glow.dispose();
    for (const m of Object.values(this.mats)) m.dispose();
  }
}
