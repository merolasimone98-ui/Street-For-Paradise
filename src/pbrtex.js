// Materiali PBR procedurali condivisi (canvas, nessun file esterno) per gli oggetti piccoli e gli arredi:
// metallo spazzolato, cromo, tessuto, vinile, pelle, legno, gomma, plastica, cinghie e carta.
// - Ogni texture si genera una sola volta con un generatore pseudo-casuale proprio (mai l'RNG della città) ed è
//   marcata userData.sharedAsset: disposeObject3D la salta, mentre i materiali che la usano si liberano come sempre.
// - Le varianti con ripetizioni diverse sono cloni che condividono l'immagine (un solo caricamento sulla GPU).
// - Con «Dettagli dei materiali» spento (preset Basso) i materiali nascono senza rilievo (bumpMap) né mappe di
//   ruvidezza e con l'anisotropia minima; l'environment map della scena dà i riflessi a tutti i preset.
// - PbrBatch unisce le parti per materiale (poche draw call) e dà a tutte UV in metri proiettate sull'asse dominante
//   della normale: la grana ha la stessa scala su ogni pezzo, qualunque sia la sua forma.
import * as THREE from 'three';
import { loadSettings } from './settings.js';
import { graphicsOf } from './graphics-quality.js';

/** Generatore pseudo-casuale deterministico (mulberry32). */
export function prng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashKey(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Dettaglio dei materiali secondo il preset grafico in uso: rilievi sì/no e anisotropia. */
export function pbrDetail() {
  const g = graphicsOf(loadSettings());
  return { bump: g.detail !== false, aniso: Math.max(1, g.anisotropy || 1) };
}

const BASE = new Map(); // chiave → texture base (canvas)
const VARIANT = new Map(); // chiave|rx|ry → clone con le ripetizioni
let round = 0; // partite chiuse finora

/** Texture da canvas, generata una volta per chiave. srgb = mappa di colore (altrimenti dati lineari). */
export function canvasTexture(key, size, draw, { srgb = false, w = size, h = size } = {}) {
  let t = BASE.get(key);
  if (!t) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d'), w, h, prng(hashKey(key)));
    t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.userData.sharedAsset = true;
    BASE.set(key, t);
  }
  t.userData.round = round;
  return t;
}

/**
 * Fine di una partita (menu, viaggio in un'altra città): libera la memoria della scheda grafica e dimentica i disegni che
 * la partita appena chiusa non ha mai chiesto (insegne, prodotti e cartoline delle città di prima). Un materiale che usa
 * ancora una di queste texture funziona lo stesso: Three.js la ricarica da sola alla prima inquadratura.
 */
export function releaseTextures() {
  for (const t of VARIANT.values()) t.dispose();
  for (const [key, t] of BASE) {
    t.dispose();
    if (round - t.userData.round >= 1) BASE.delete(key);
  }
  for (const key of [...VARIANT.keys()]) if (!BASE.has(key.slice(0, key.lastIndexOf('|', key.lastIndexOf('|') - 1)))) VARIANT.delete(key);
  round++;
}

/** Copia di una texture della cache con ripetizioni proprie (key = la chiave della texture di partenza). */
export function variant(base, key, rx, ry, aniso) {
  const k = `${key}|${rx}|${ry}`;
  let t = VARIANT.get(k);
  if (!t) {
    t = base.clone();
    t.repeat.set(rx, ry);
    t.userData.sharedAsset = true;
    VARIANT.set(k, t);
  }
  if (t.anisotropy !== aniso) {
    t.anisotropy = aniso;
    t.needsUpdate = true;
  }
  return t;
}

/* ---------------------------------------------------------------------------------------------------------------
   Mappe d'altezza (grigi: chiaro = in rilievo) e di ruvidezza
   --------------------------------------------------------------------------------------------------------------- */
function grayNoise(g, w, h, rnd, base, amount) {
  const img = g.createImageData(w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.max(0, Math.min(255, base + (rnd() - 0.5) * amount));
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}

/** Sfocatura leggera (media 3×3) di un canale grigio: toglie il rumore a singolo pixel che sfarfallerebbe. */
function soften(g, w, h, passes = 1) {
  for (let p = 0; p < passes; p++) {
    const src = g.getImageData(0, 0, w, h);
    const out = g.createImageData(w, h);
    const d = src.data, o = out.data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let s = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = (y + dy + h) % h;
          for (let dx = -1; dx <= 1; dx++) s += d[(yy * w + ((x + dx + w) % w)) * 4];
        }
        const i = (y * w + x) * 4;
        o[i] = o[i + 1] = o[i + 2] = s / 9;
        o[i + 3] = 255;
      }
    }
    g.putImageData(out, 0, 0);
  }
}

/** Disegna un elemento anche sui bordi opposti (texture senza giunture). */
function wrapDraw(w, h, x, y, r, fn) {
  for (const ox of [0, -w, w]) {
    if (x + ox < -r || x + ox > w + r) continue;
    for (const oy of [0, -h, h]) {
      if (y + oy < -r || y + oy > h + r) continue;
      fn(x + ox, y + oy);
    }
  }
}

const HEIGHT = {
  /** Metallo spazzolato: righe sottili lungo U. */
  brushed: (g, w, h, rnd) => {
    grayNoise(g, w, h, rnd, 128, 26);
    for (let i = 0; i < 2600; i++) {
      const y = Math.floor(rnd() * h), x = rnd() * w, len = 20 + rnd() * w * 0.9, v = Math.floor(90 + rnd() * 80);
      g.fillStyle = `rgba(${v},${v},${v},0.22)`;
      g.fillRect(x, y, len, 1);
      if (x + len > w) g.fillRect(x - w, y, len, 1);
    }
  },
  /** Tela di cotone: trama e ordito che si alternano a scacchiera. */
  weave: (g, w, h, rnd) => {
    const img = g.createImageData(w, h);
    const C = 4;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const cx = Math.floor(x / C), cy = Math.floor(y / C);
        const u = (x % C + 0.5) / C, v = (y % C + 0.5) / C;
        const hv = (cx + cy) % 2 ? Math.sin(Math.PI * v) : Math.sin(Math.PI * u);
        const val = Math.max(0, Math.min(255, 70 + 150 * hv + (rnd() - 0.5) * 30));
        const i = (y * w + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = val;
        img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  },
  /** Vinile: grana fine e regolare. */
  vinyl: (g, w, h, rnd) => {
    grayNoise(g, w, h, rnd, 128, 50);
    soften(g, w, h, 1);
    for (let i = 0; i < 900; i++) {
      const x = rnd() * w, y = rnd() * h, r = 1 + rnd() * 1.8;
      wrapDraw(w, h, x, y, r, (px, py) => {
        g.fillStyle = `rgba(200,200,200,${0.25 + rnd() * 0.25})`;
        g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fill();
      });
    }
  },
  /** Pelle: grana a pori irregolari e qualche grinza. */
  leather: (g, w, h, rnd) => {
    grayNoise(g, w, h, rnd, 118, 30);
    for (let i = 0; i < 1500; i++) {
      const x = rnd() * w, y = rnd() * h, r = 1.6 + rnd() * 3.8;
      wrapDraw(w, h, x, y, r, (px, py) => {
        const gr = g.createRadialGradient(px, py, 0, px, py, r);
        gr.addColorStop(0, 'rgba(190,190,190,0.55)');
        gr.addColorStop(1, 'rgba(90,90,90,0)');
        g.fillStyle = gr;
        g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fill();
      });
    }
    g.strokeStyle = 'rgba(40,40,40,0.35)';
    for (let i = 0; i < 26; i++) {
      let x = rnd() * w, y = rnd() * h;
      g.lineWidth = 0.6 + rnd() * 0.8;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 5; k++) { x += (rnd() - 0.5) * 30; y += (rnd() - 0.5) * 12; g.lineTo(x, y); }
      g.stroke();
    }
    soften(g, w, h, 1);
  },
  /** Gomma: puntinatura finissima. */
  rubber: (g, w, h, rnd) => {
    grayNoise(g, w, h, rnd, 128, 70);
    soften(g, w, h, 2);
  },
  /** Plastica stampata: buccia d'arancia leggerissima. */
  plastic: (g, w, h, rnd) => {
    grayNoise(g, w, h, rnd, 128, 90);
    soften(g, w, h, 3);
  },
  /** Fettuccia di nylon: costine fitte lungo U. */
  webbing: (g, w, h, rnd) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const rib = Math.sin((y / 3) * Math.PI * 2) * 0.5 + 0.5;
        const val = Math.max(0, Math.min(255, 60 + 160 * rib + (rnd() - 0.5) * 40));
        const i = (y * w + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = val;
        img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  },
  /** Carta: fibre corte. */
  paper: (g, w, h, rnd) => {
    grayNoise(g, w, h, rnd, 132, 24);
    g.strokeStyle = 'rgba(170,170,170,0.35)';
    for (let i = 0; i < 700; i++) {
      const x = rnd() * w, y = rnd() * h, a = rnd() * Math.PI, l = 2 + rnd() * 6;
      g.lineWidth = 0.5;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
  },
  /** Ruvidezza: macchie morbide (impronte, usura) attorno al valore medio. */
  smudge: (g, w, h, rnd) => {
    grayNoise(g, w, h, rnd, 205, 20);
    for (let i = 0; i < 60; i++) {
      const x = rnd() * w, y = rnd() * h, r = 8 + rnd() * 30;
      wrapDraw(w, h, x, y, r, (px, py) => {
        const gr = g.createRadialGradient(px, py, 0, px, py, r);
        const v = rnd() < 0.5 ? 150 : 255;
        gr.addColorStop(0, `rgba(${v},${v},${v},0.35)`);
        gr.addColorStop(1, `rgba(${v},${v},${v},0)`);
        g.fillStyle = gr;
        g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fill();
      });
    }
    soften(g, w, h, 1);
  },
};

const HEIGHT_SIZE = { brushed: 256, weave: 128, vinyl: 256, leather: 256, rubber: 128, plastic: 128, webbing: 64, paper: 128, smudge: 128 };

/** Mappa d'altezza o di ruvidezza condivisa (kind di HEIGHT), con rx × ry ripetizioni per metro. */
export function heightMap(kind, rx = 1, ry = rx) {
  const base = canvasTexture(`h:${kind}`, HEIGHT_SIZE[kind] || 128, HEIGHT[kind]);
  return variant(base, `h:${kind}`, rx, ry, pbrDetail().aniso);
}

/** Legno: mappa di colore (venature, anelli, nodi) e mappa d'altezza abbinata. Venature lungo U. */
export function woodMaps(color = 0x8a5a36, rx = 1, ry = rx) {
  const hex = new THREE.Color(color).getHexString();
  const key = `wood:${hex}`;
  const S = 256;
  const draw = (asHeight) => (g, w, h, rnd) => {
    const base = new THREE.Color(color);
    const img = g.createImageData(w, h);
    // Rumore a bande lungo V (anelli) con ondulazioni lente lungo U: due generatori uguali per colore e rilievo
    const waves = Array.from({ length: 6 }, () => ({ f: 1 + Math.floor(rnd() * 3), p: rnd() * Math.PI * 2, a: 2 + rnd() * 6 }));
    const fibers = Array.from({ length: h }, () => rnd());
    const knots = Array.from({ length: 2 }, () => ({ x: rnd() * w, y: rnd() * h, r: 6 + rnd() * 8 }));
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let off = 0;
        for (const wv of waves) off += Math.sin((x / w) * Math.PI * 2 * wv.f + wv.p) * wv.a;
        let k = 0;
        for (const kn of knots) {
          const dx = ((x - kn.x + w * 1.5) % w) - w / 2, dy = ((y - kn.y + h * 1.5) % h) - h / 2;
          const d = Math.hypot(dx, dy * 2.2);
          if (d < kn.r * 3) { off += (kn.r * 3 - d) * 0.9 * Math.sign(dy || 1); k = Math.max(k, 1 - d / (kn.r * 1.2)); }
        }
        const ring = Math.sin(((y + off) / h) * Math.PI * 2 * 9) * 0.5 + 0.5;
        const fib = fibers[(y + Math.floor(off)) % h < 0 ? 0 : (y + Math.floor(off)) % h];
        const v = 0.55 + 0.3 * Math.pow(ring, 3) + 0.15 * fib - 0.5 * Math.max(0, k);
        const i = (y * w + x) * 4;
        if (asHeight) {
          const hv = Math.max(0, Math.min(255, 255 * (1 - 0.6 * Math.pow(ring, 3) - 0.25 * fib)));
          img.data[i] = img.data[i + 1] = img.data[i + 2] = hv;
        } else {
          const l = 0.62 + 0.45 * v;
          img.data[i] = Math.min(255, base.r * 255 * l);
          img.data[i + 1] = Math.min(255, base.g * 255 * l * 0.97);
          img.data[i + 2] = Math.min(255, base.b * 255 * l * 0.92);
        }
        img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  };
  const map = canvasTexture(`${key}:c`, S, draw(false), { srgb: true });
  const bump = canvasTexture(`${key}:h`, S, draw(true));
  const aniso = pbrDetail().aniso;
  return { map: variant(map, `${key}:c`, rx, ry, aniso), bump: variant(bump, `${key}:h`, rx, ry, aniso) };
}

/* ---------------------------------------------------------------------------------------------------------------
   Materiali
   --------------------------------------------------------------------------------------------------------------- */
function withBump(opts, kind, rep, scale) {
  const d = pbrDetail();
  if (d.bump && kind) {
    opts.bumpMap = heightMap(kind, rep);
    opts.bumpScale = scale;
  }
  return opts;
}

export const PBR = {
  /** Alluminio o acciaio spazzolato. */
  metal(color = 0xc4cacf, { rough = 0.34, rep = 4, bump = 0.35 } = {}) {
    return new THREE.MeshStandardMaterial(withBump({ color, metalness: 1, roughness: rough }, 'brushed', rep, bump));
  },
  /** Cromo lucido (riflette l'environment map). */
  chrome(color = 0xeef1f4, { rough = 0.1 } = {}) {
    return new THREE.MeshStandardMaterial({ color, metalness: 1, roughness: rough });
  },
  /** Ottone, oro o metallo colorato. */
  brass(color = 0xd4a64a, { rough = 0.28 } = {}) {
    return new THREE.MeshStandardMaterial(withBump({ color, metalness: 1, roughness: rough }, 'smudge', 3, 0.15));
  },
  /** Tessuto (cotone, lana, tela) con lucentezza radente (sheen). */
  fabric(color = 0xf2f2ee, { rough = 0.92, rep = 22, bump = 0.5, sheen = 0.6 } = {}) {
    const c = new THREE.Color(color);
    return new THREE.MeshPhysicalMaterial(withBump({
      color: c, roughness: rough, metalness: 0,
      sheen, sheenRoughness: 0.75, sheenColor: c.clone().lerp(new THREE.Color(0xffffff), 0.35),
    }, 'weave', rep, bump));
  },
  /** Vinile o similpelle lavabile: grana fine e una velatura lucida. */
  vinyl(color = 0x1f3550, { rough = 0.48, rep = 7, bump = 0.45 } = {}) {
    return new THREE.MeshPhysicalMaterial(withBump({ color, roughness: rough, metalness: 0, clearcoat: 0.3, clearcoatRoughness: 0.45 }, 'vinyl', rep, bump));
  },
  /** Pelle vera: grana a pori, leggera cera. */
  leather(color = 0x5a3420, { rough = 0.55, rep = 9, bump = 0.6 } = {}) {
    const d = pbrDetail();
    const o = withBump({ color, roughness: rough, metalness: 0, clearcoat: 0.18, clearcoatRoughness: 0.6 }, 'leather', rep, bump);
    if (d.bump) o.roughnessMap = heightMap('smudge', 2);
    return new THREE.MeshPhysicalMaterial(o);
  },
  /** Gomma (ruote, guarnizioni, impugnature). */
  rubber(color = 0x1c1c1e, { rough = 0.82, rep = 20, bump = 0.3 } = {}) {
    return new THREE.MeshStandardMaterial(withBump({ color, roughness: rough, metalness: 0 }, 'rubber', rep, bump));
  },
  /** Plastica stampata (ABS, polipropilene). */
  plastic(color = 0xd9dcdc, { rough = 0.42, rep = 10, bump = 0.12, clear = 0 } = {}) {
    const o = withBump({ color, roughness: rough, metalness: 0 }, 'plastic', rep, bump);
    if (clear > 0) return new THREE.MeshPhysicalMaterial({ ...o, clearcoat: clear, clearcoatRoughness: 0.08 }); // laccata o lucida
    return new THREE.MeshStandardMaterial(o);
  },
  /** Legno con venature (map + bump), eventualmente verniciato (varnish = clearcoat). */
  wood(color = 0x8a5a36, { rough = 0.58, rep = 1.6, bump = 0.35, varnish = 0 } = {}) {
    const d = pbrDetail();
    const w = woodMaps(color, rep);
    const o = { color: 0xffffff, map: w.map, roughness: rough, metalness: 0 };
    if (d.bump) { o.bumpMap = w.bump; o.bumpScale = bump; }
    if (varnish > 0) { o.clearcoat = varnish; o.clearcoatRoughness = 0.35; }
    return new THREE.MeshPhysicalMaterial(o);
  },
  /** Fettuccia di nylon (cinghie, maniglie della valigia). */
  webbing(color = 0x16181b, { rough = 0.78, rep = 30, bump = 0.45 } = {}) {
    return new THREE.MeshStandardMaterial(withBump({ color, roughness: rough, metalness: 0 }, 'webbing', rep, bump));
  },
  /** Carta o cartoncino (eventuale disegno in map). */
  paper(color = 0xffffff, { map = null, rough = 0.88, rep = 6, bump = 0.12 } = {}) {
    const o = withBump({ color, roughness: rough, metalness: 0 }, 'paper', rep, bump);
    if (map) o.map = map;
    return new THREE.MeshStandardMaterial(o);
  },
  /** Plastica trasparente o vetro sottile (sacche, bottiglie, pellicole). */
  clear(color = 0xeef6fb, { opacity = 0.45, rough = 0.12 } = {}) {
    return new THREE.MeshPhysicalMaterial({ color, roughness: rough, metalness: 0, transparent: true, opacity, clearcoat: 0.6, clearcoatRoughness: 0.1, depthWrite: false });
  },
};

/* ---------------------------------------------------------------------------------------------------------------
   Geometrie
   --------------------------------------------------------------------------------------------------------------- */
/**
 * Parallelepipedo con spigoli e angoli arrotondati (raggio r, seg suddivisioni per curva), normali morbide.
 * Centrato nell'origine: w lungo X, h lungo Y, d lungo Z.
 */
export function softBox(w, h, d, r = 0.01, seg = 3) {
  const H = [w / 2, h / 2, d / 2];
  r = Math.max(0, Math.min(r, H[0], H[1], H[2]));
  const I = H.map((v) => Math.max(0, v - r));
  const samples = (hh, ii) => {
    if (r <= 0) return [-hh, hh];
    const out = [];
    for (let k = 0; k <= seg; k++) out.push(-ii - r * Math.tan((Math.PI / 4) * (1 - k / seg)));
    for (let k = 0; k <= seg; k++) out.push(ii + r * Math.tan((Math.PI / 4) * (k / seg)));
    return out;
  };
  const FACES = [
    { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] },
    { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
    { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] },
    { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
    { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
    { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
  ];
  const axis = (a) => (a[0] ? 0 : a[1] ? 1 : 2);
  const pos = [], nor = [], idx = [];
  const p = [0, 0, 0];
  for (const F of FACES) {
    const na = axis(F.n), ua = axis(F.u), va = axis(F.v);
    const nSign = F.n[na], uSign = F.u[ua], vSign = F.v[va];
    const us = samples(H[ua], I[ua]), vs = samples(H[va], I[va]);
    const base = pos.length / 3;
    for (let j = 0; j < vs.length; j++) {
      for (let i = 0; i < us.length; i++) {
        p[na] = nSign * H[na];
        p[ua] = uSign * us[i];
        p[va] = vSign * vs[j];
        // Punto del nucleo interno più vicino e spinta di r lungo la normale arrotondata
        const c0 = Math.max(-I[0], Math.min(I[0], p[0])), c1 = Math.max(-I[1], Math.min(I[1], p[1])), c2 = Math.max(-I[2], Math.min(I[2], p[2]));
        let nx = p[0] - c0, ny = p[1] - c1, nz = p[2] - c2;
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l; ny /= l; nz /= l;
        if (r <= 0) { nx = F.n[0]; ny = F.n[1]; nz = F.n[2]; pos.push(p[0], p[1], p[2]); }
        else pos.push(c0 + nx * r, c1 + ny * r, c2 + nz * r);
        nor.push(nx, ny, nz);
      }
    }
    const cols = us.length;
    for (let j = 0; j < vs.length - 1; j++) {
      for (let i = 0; i < cols - 1; i++) {
        const a = base + j * cols + i, b = a + 1, c = a + cols + 1, dd = a + cols;
        idx.push(a, b, dd, b, c, dd);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setIndex(idx);
  return geo;
}

/**
 * Cuscino o imbottitura: softBox gonfiato al centro (bulge = quanto cresce lo spessore al centro, in frazione).
 * Normali esatte della deformazione y' = y·g(x, z) (niente giunture fra le facce del softBox).
 */
export function pillowGeometry(w, h, d, r, bulge = 0.35, seg = 4) {
  const geo = softBox(w, h, d, r, seg);
  const p = geo.attributes.position, n = geo.attributes.normal;
  const hw = w / 2, hd = d / 2;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const ax = Math.max(-1, Math.min(1, p.getX(i) / hw)), az = Math.max(-1, Math.min(1, p.getZ(i) / hd));
    const kx = 1 - ax * ax, kz = 1 - az * az;
    const g = 1 + bulge * kx * kz;
    const gx = bulge * ((-2 * ax) / hw) * kz, gz = bulge * kx * ((-2 * az) / hd);
    // Le normali si trasformano con l'inversa trasposta dello jacobiano della deformazione
    const ny = n.getY(i);
    const mx = n.getX(i) - ((y * gx) / g) * ny, my = ny / g, mz = n.getZ(i) - ((y * gz) / g) * ny;
    const l = Math.hypot(mx, my, mz) || 1;
    n.setXYZ(i, mx / l, my / l, mz / l);
    p.setY(i, y * g);
  }
  return geo;
}

/** Versione leggera per chi guarda da lontano: i vertici della stessa cella si fondono, le facce restano nette. */
export function coarseGeometry(geo, cell, keepUv = false) {
  const p = geo.attributes.position, nn = geo.attributes.normal, c = geo.attributes.color, ix = geo.index.array;
  const t = keepUv && geo.attributes.uv; // disegno della superficie: i vertici si uniscono solo se vicini anche nella texture
  const cells = new Map(), verts = new Map(), map = new Uint32Array(p.count), cp = [], vs = [];
  for (let i = 0; i < p.count; i++) {
    const k = ((Math.round(p.getX(i) / cell) + 256) * 512 + Math.round(p.getY(i) / cell) + 256) * 512 + Math.round(p.getZ(i) / cell) + 256;
    let q = cells.get(k);
    if (q === undefined) { q = cp.length; cells.set(k, q); cp.push([0, 0, 0, 0]); }
    const w = cp[q];
    w[0] += p.getX(i); w[1] += p.getY(i); w[2] += p.getZ(i); w[3]++;
    const a = nn.getX(i), b = nn.getY(i), d = nn.getZ(i), ax = Math.abs(a), ay = Math.abs(b), az = Math.abs(d);
    const f = ax >= ay && ax >= az ? (a > 0 ? 0 : 1) : ay >= az ? (b > 0 ? 2 : 3) : d > 0 ? 4 : 5;
    const kv = (q * 6 + f) * 65536 + (t ? (Math.floor(t.getX(i) * 6) & 255) * 256 + (Math.floor(t.getY(i) * 6) & 255) : 0);
    let v = verts.get(kv);
    if (v === undefined) { v = vs.length; verts.set(kv, v); vs.push([q, 0, 0, 0, c ? c.getX(i) : 0, c ? c.getY(i) : 0, c ? c.getZ(i) : 0, 0, 0, 0]); }
    const u = vs[v];
    u[1] += a; u[2] += b; u[3] += d;
    if (t) { u[7] += t.getX(i); u[8] += t.getY(i); u[9]++; }
    map[i] = v;
  }
  const idx = [], seen = new Set();
  for (let i = 0; i < ix.length; i += 3) {
    const a = map[ix[i]], b = map[ix[i + 1]], d = map[ix[i + 2]], qa = vs[a][0], qb = vs[b][0], qd = vs[d][0];
    if (qa === qb || qb === qd || qa === qd) continue;
    const key = `${Math.min(a, b, d)}:${a + b + d}:${Math.max(a, b, d)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    idx.push(a, b, d);
  }
  const n = vs.length, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = c ? new Float32Array(n * 3) : null, uv = t ? new Float32Array(n * 2) : null;
  vs.forEach((u, i) => {
    const w = cp[u[0]], l = Math.hypot(u[1], u[2], u[3]) || 1;
    pos.set([w[0] / w[3], w[1] / w[3], w[2] / w[3]], i * 3);
    nor.set([u[1] / l, u[2] / l, u[3] / l], i * 3);
    if (col) col.set([u[4], u[5], u[6]], i * 3);
    if (uv) uv.set([u[7] / u[9], u[8] / u[9]], i * 2);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
  g.userData.shared = true;
  return g;
}

/** UV in metri proiettate sull'asse dominante della normale (grana uguale su ogni pezzo). */
export function boxUv(geo, scale = 1) {
  const p = geo.attributes.position, n = geo.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ax >= ay && ax >= az) { u = p.getZ(i); v = p.getY(i); }
    else if (ay >= az) { u = p.getX(i); v = p.getZ(i); }
    else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u * scale;
    uv[i * 2 + 1] = v * scale;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

function mergeWithUv(geos) {
  let vCount = 0, iCount = 0;
  for (const g of geos) { vCount += g.attributes.position.count; iCount += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(vCount * 3), nor = new Float32Array(vCount * 3), uv = new Float32Array(vCount * 2);
  const idx = new Uint32Array(iCount);
  let vo = 0, io = 0;
  for (const g of geos) {
    const p = g.attributes.position, n = g.attributes.normal, t = g.attributes.uv;
    pos.set(p.array.subarray(0, p.count * 3), vo * 3);
    nor.set(n.array.subarray(0, n.count * 3), vo * 3);
    if (t) uv.set(t.array.subarray(0, t.count * 2), vo * 2);
    if (g.index) { for (let k = 0; k < g.index.count; k++) idx[io + k] = g.index.array[k] + vo; io += g.index.count; }
    else { for (let k = 0; k < p.count; k++) idx[io + k] = vo + k; io += p.count; }
    vo += p.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}

/**
 * Parti di un oggetto raggruppate per materiale: add(materiale, geometria, posizione, rotazione, scala) e alla fine
 * build(gruppo) crea UNA mesh per materiale. uv: 'box' (UV in metri proiettate, predefinito), 'keep' (quelle della
 * geometria) oppure [su, sv] (quelle della geometria moltiplicate).
 */
export class PbrBatch {
  constructor() {
    this.buckets = new Map();
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._s = new THREE.Vector3();
    this._p = new THREE.Vector3();
  }

  add(material, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, { sx = 1, sy = 1, sz = 1, uv = 'box' } = {}) {
    if (!geo.attributes.normal) geo.computeVertexNormals();
    this._e.set(rx, ry, rz);
    this._q.setFromEuler(this._e);
    this._p.set(x, y, z);
    this._s.set(sx, sy, sz);
    this._m.compose(this._p, this._q, this._s);
    if (Array.isArray(uv) && geo.attributes.uv) {
      const t = geo.attributes.uv;
      for (let i = 0; i < t.count; i++) t.setXY(i, t.getX(i) * uv[0], t.getY(i) * uv[1]);
    }
    geo.applyMatrix4(this._m);
    if (uv === 'box' || !geo.attributes.uv) boxUv(geo);
    if (!this.buckets.has(material)) this.buckets.set(material, []);
    this.buckets.get(material).push(geo);
    return this;
  }

  build(group, { cast = true, receive = true } = {}) {
    const out = [];
    for (const [material, geos] of this.buckets) {
      const mesh = new THREE.Mesh(mergeWithUv(geos), material);
      mesh.castShadow = cast && !material.transparent;
      mesh.receiveShadow = receive;
      group.add(mesh);
      out.push(mesh);
    }
    this.buckets.clear();
    return out;
  }
}

/** Tubo lungo l'asse Y (cilindro con r raggio, l lunghezza). */
export function rod(r, l, seg = 12) {
  return new THREE.CylinderGeometry(r, r, l, seg, 1, false);
}

/** Soffietto di gomma attorno a una colonna (pieghe a zig-zag lungo Y, base in y = 0). */
export function bellows(rIn, rOut, height, folds = 10, seg = 18) {
  const pts = [];
  for (let i = 0; i <= folds * 2; i++) pts.push(new THREE.Vector2(i % 2 ? rOut : rIn, (height * i) / (folds * 2)));
  return new THREE.LatheGeometry(pts, seg);
}
