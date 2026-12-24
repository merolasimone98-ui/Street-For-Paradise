// Pezzi delle facciate delle grandi chiese: portali strombati con colonnine e timpano scolpito, battenti di bronzo o di
// legno (quelli del portale maggiore si aprono all'orario di visita e lasciano vedere la navata), finestroni con i trafori,
// rosoni, guglie, contrafforti, nicchie con le statue, archetti pensili e cornici inclinate dei frontoni.
// Coordinate della facciata: x lungo il muro, y in altezza dal piano d'appoggio, z = 0 sul filo del muro e negativa verso
// la piazza (la stessa convenzione di classic.js). Tutto finisce nei livelli di un BigSite, unito per materiale.
import * as THREE from 'three';
import { stoneTone } from './monumentskin.js';
import { PBR, canvasTexture, softBox, pbrDetail } from './pbrtex.js';
import { BM } from './bigmat.js';
import { classic, opening } from './classic.js';
import { figure, FIGURES, stainedWindow, roseWindow, clearWindow, tessera } from './sacredart.js';
import { cell, putStatue, tracery } from './basilicakit.js';
import { MOBILE } from './settings.js';

const TAU = Math.PI * 2;
export const sorted = (a, b) => (a < b ? [a, b] : [b, a]);
const PX = MOBILE ? 0.5 : 1;

/* =====================================================================
   Texture
   ===================================================================== */
/** Bassorilievo: il disegno a colori diventa altezza (grigi); tint = colore del materiale (null = mappa di rilievo). */
function toRelief(g, w, h, tint) {
  const d = g.getImageData(0, 0, w, h), a = d.data;
  for (let i = 0; i < a.length; i += 4) {
    const l = (a[i] * 0.4 + a[i + 1] * 0.42 + a[i + 2] * 0.18) / 255;
    if (tint) { const k = 0.42 + 0.78 * l; a[i] = Math.min(255, tint[0] * k); a[i + 1] = Math.min(255, tint[1] * k); a[i + 2] = Math.min(255, tint[2] * k); } else a[i] = a[i + 1] = a[i + 2] = l * 255;
  }
  g.putImageData(d, 0, 0);
}
const rgb = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];

/** Battente a formelle: storie in rilievo (bronzo), specchiature (legno) o stelle geometriche (moschea). */
function leafArt(kind) {
  return (g, w, h, rnd) => {
    g.fillStyle = '#7a7a7a'; g.fillRect(0, 0, w, h);
    const nx = kind === 'legno' ? 1 : 2, ny = kind === 'legno' ? 4 : kind === 'stelle' ? 4 : 5, m = w * 0.06, cw = (w - m) / nx, ch = (h - m) / ny;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = m + i * cw, y = m + j * ch, W = cw - m, H = ch - m;
      g.fillStyle = '#d8d8d8'; g.fillRect(x - 3, y - 3, W + 6, H + 6); g.fillStyle = '#4c4c4c'; g.fillRect(x + 2, y + 2, W - 4, H - 4);
      if (kind === 'legno') { const gr = g.createLinearGradient(x, y, x + W, y + H); gr.addColorStop(0, '#b8b8b8'); gr.addColorStop(1, '#8a8a8a'); g.fillStyle = gr; g.fillRect(x + W * 0.12, y + H * 0.08, W * 0.76, H * 0.84); continue; }
      if (kind === 'stelle') {
        g.save(); g.beginPath(); g.rect(x + 3, y + 3, W - 6, H - 6); g.clip(); g.strokeStyle = '#cfcfcf'; g.lineWidth = w * 0.014;
        for (let q = 0; q < 8; q++) { g.save(); g.translate(x + W / 2, y + H / 2); g.rotate((q * Math.PI) / 8); g.strokeRect(-W * 0.3, -W * 0.3, W * 0.6, W * 0.6); g.restore(); }
        g.fillStyle = '#efefef'; g.beginPath(); g.arc(x + W / 2, y + H / 2, W * 0.1, 0, TAU); g.fill(); g.restore(); continue;
      }
      g.save(); g.beginPath(); g.rect(x + 3, y + 3, W - 6, H - 6); g.clip();
      const bg = g.createLinearGradient(0, y, 0, y + H); bg.addColorStop(0, '#5a5a5a'); bg.addColorStop(1, '#3c3c3c'); g.fillStyle = bg; g.fillRect(x, y, W, H);
      const n = 2 + Math.floor(rnd() * 2);
      for (let q = 0; q < n; q++) figure(g, x + W * ((q + 0.5) / n + (rnd() - 0.5) * 0.06), y + H * 0.96, H * (0.72 + rnd() * 0.14), { ...FIGURES[Math.floor(rnd() * FIGURES.length)], style: 'paint', halo: rnd() > 0.5, flip: rnd() > 0.5 });
      g.restore();
      for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { g.fillStyle = '#f0f0f0'; g.beginPath(); g.arc(x - m / 2 + a * cw, y - m / 2 + b * ch, m * 0.28, 0, TAU); g.fill(); }
    }
  };
}

/** Timpano: Cristo in trono nella mandorla tra santi e angeli. */
function tympanumArt(g, w, h, rnd) {
  const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#6a6a6a'); bg.addColorStop(1, '#4a4a4a'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = '#8c8c8c'; g.beginPath(); g.ellipse(w / 2, h * 0.52, w * 0.135, h * 0.45, 0, 0, TAU); g.fill();
  g.lineWidth = w * 0.012; g.strokeStyle = '#e4e4e4'; g.stroke();
  for (const [i, x, s] of [[4, 0.1, 0.42], [2, 0.21, 0.55], [8, 0.33, 0.7], [8, 0.67, 0.7], [1, 0.79, 0.55], [3, 0.9, 0.42]]) figure(g, w * x, h * 0.97, h * s, { ...FIGURES[i], style: 'paint', flip: x > 0.5 });
  figure(g, w / 2, h * 0.97, h * 0.8, { ...FIGURES[0], mantle: '#f0ede4', robe: '#d8d2c6', style: 'paint' });
  for (let i = 0; i < 26; i++) { g.fillStyle = '#dcdcdc'; g.beginPath(); g.arc((i + 0.5) * (w / 26), h * 0.985, w * 0.011, 0, TAU); g.fill(); }
  void rnd;
}
/** Lunetta a mosaico su fondo oro (San Pietro, Firenze, chiese ortodosse). */
function mosaicArt(g, w, h, rnd) {
  const bg = g.createRadialGradient(w / 2, h, h * 0.1, w / 2, h, h * 1.15); bg.addColorStop(0, '#f6d982'); bg.addColorStop(1, '#c8912c'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
  for (const [i, x, s] of [[2, 0.17, 0.6], [3, 0.32, 0.72], [6, 0.68, 0.72], [1, 0.83, 0.6]]) figure(g, w * x, h * 0.98, h * s, { ...FIGURES[i], style: 'mosaic', flip: x > 0.5 });
  figure(g, w / 2, h * 0.98, h * 0.86, { ...FIGURES[0], style: 'mosaic' });
  tessera(g, w, h, Math.max(3, Math.round(w / 170)), rnd, 'rgb(96,66,28)');
}
/** La navata intravista dal portale aperto: penombra, archi che si allontanano, candele e altare in fondo. */
function naveArt(g, w, h) {
  g.fillStyle = '#0b0705'; g.fillRect(0, 0, w, h);
  const cx = w / 2, vy = h * 0.6, glow = (x, y, r, c) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, c); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); };
  const fl = g.createLinearGradient(0, vy, 0, h); fl.addColorStop(0, '#5a4026'); fl.addColorStop(1, '#1a110a'); g.fillStyle = fl; g.beginPath(); g.moveTo(cx - w * 0.07, vy); g.lineTo(cx + w * 0.07, vy); g.lineTo(cx + w * 0.62, h); g.lineTo(cx - w * 0.62, h); g.fill();
  for (let i = 0; i < 7; i++) { const k = 1 / (1 + i * 0.62), l = 34 - i * 2; for (const e of [-1, 1]) { g.fillStyle = `rgb(${l + i * 13},${l * 0.72 + i * 8},${l * 0.45 + i * 4})`; const x = cx + e * w * 0.5 * k; g.fillRect(x - w * 0.05 * k, vy - h * 0.62 * k, w * 0.1 * k, h * 0.62 * k + (h - vy) * k * 0.8); } }
  glow(cx, vy - h * 0.05, w * 0.3, 'rgba(255,196,110,0.95)'); glow(cx, vy - h * 0.02, w * 0.1, 'rgba(255,240,205,1)');
  for (let i = 0; i < 9; i++) for (const e of [-1, 1]) { const k = 1 / (1 + i * 0.5); glow(cx + e * w * 0.3 * k, vy - h * 0.3 * k, w * 0.07 * k + 3, 'rgba(255,180,90,0.75)'); }
  const sh = g.createLinearGradient(0, 0, 0, h * 0.35); sh.addColorStop(0, 'rgba(0,0,0,0.92)'); sh.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = sh; g.fillRect(0, 0, w, h * 0.35);
}

const reliefMat = (key, w, h, draw, tint, o) => {
  const c = canvasTexture(`${key}:c`, 512, (g, W, H, rnd) => { draw(g, W, H, rnd); toRelief(g, W, H, rgb(tint)); }, { srgb: true, w: w * PX, h: h * PX });
  const p = { map: c, ...o };
  if (pbrDetail().bump) { p.bumpMap = canvasTexture(`${key}:h`, 512, (g, W, H, rnd) => { draw(g, W, H, rnd); toRelief(g, W, H, null); }, { w: w * PX, h: h * PX }); p.bumpScale = 3; }
  return new THREE.MeshStandardMaterial(p);
};

/* =====================================================================
   Materiali
   ===================================================================== */
/** Tavolozza di una facciata: wall e trim sono materiali già pronti; stone = tinta dei rilievi e delle statue. */
export function frontMats(S, { wall, trim, stone: tone = 0xe6dfd2, door = 'bronzo', doorTint = null, glass = 'istoriate', steps = 0xb4aea2 }) {
  const stone = stoneTone(tone);
  const M = { wall, trim, door };
  M.steps = BM.ashlar(steps, { size: 3.6, nx: 3, ny: 6, rough: 0.8, key: 'gradini' });
  M.gold = PBR.brass(0xe2b24c, { rough: 0.24 });
  M.bronze = PBR.metal(0x6b4b2a, { rough: 0.42, rep: 2 });
  M.iron = PBR.metal(0x2b2d31, { rough: 0.55 });
  M.lead = BM.alu(0x8b8a84, { size: 3, nx: 4, ny: 2, rough: 0.6, metal: 0.24, env: 0.55, key: 'tetto' }); // opaco: un piombo a specchio prende tutto l'azzurro del cielo
  M.statue = BM.marble(stone, 0xa89f93, { size: 2, n: 1, key: 'fstat', rough: 0.5, joint: 0, strength: 0.45 });
  const tint = doorTint ?? { bronzo: 0x8a6238, legno: 0x6b452a, stelle: 0x7a4c28, rame: 0x5f7f6a }[door];
  const metal = door === 'bronzo' || door === 'rame';
  M.leaf = reliefMat(`battente:${door}:${tint.toString(16)}`, 256, 768, leafArt(door === 'legno' ? 'legno' : door === 'stelle' ? 'stelle' : 'storie'), tint, { roughness: metal ? 0.42 : 0.6, metalness: metal ? 0.72 : 0 });
  M.tymp = reliefMat(`timpano:${stone.toString(16)}`, 1024, 512, tympanumArt, stone, { roughness: 0.78, side: THREE.DoubleSide });
  const mos = canvasTexture('lunetta', 1024, mosaicArt, { srgb: true, w: 1024 * PX, h: 512 * PX });
  M.mosaic = new THREE.MeshStandardMaterial({ map: mos, roughness: 0.34, metalness: 0.35, side: THREE.DoubleSide });
  const nave = canvasTexture('navata', 256, naveArt, { srgb: true, w: 256, h: 512 });
  M.nave = S.glow(new THREE.MeshStandardMaterial({ color: 0x050302, emissive: 0xffffff, emissiveMap: nave, roughness: 0.9 }), 0.5, 0.95);
  // Vetrate viste da fuori: scure e riflettenti di giorno, accese dalle luci della chiesa la sera
  const st = glass === 'istoriate';
  const tex = canvasTexture(`fvetri:${glass}`, 512, (g, w, h, rnd) => {
    const n = st ? 4 : 1; for (let i = 0; i < n; i++) { g.save(); g.beginPath(); g.rect((i * w) / n, 0, w / n, h); g.clip(); g.translate((i * w) / n, 0); if (st) stainedWindow(g, w / n, h, rnd, { lights: 3, k: i }); else clearWindow(g, w / n, h, rnd, { tone: '#cfe0e2', nx: 6 }); g.restore(); }
  }, { srgb: true, w: (st ? 1024 : 256) * PX, h: 768 * PX });
  M.glass = S.glow(new THREE.MeshPhysicalMaterial({ color: st ? 0x5f6470 : 0x7d8a94, map: tex, emissive: 0xffe2b8, emissiveMap: tex, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide }), 0.05, 0.75);
  M.glass.userData.cells = [st ? 4 : 1, 1];
  const rt = canvasTexture('frosone', 1024, roseWindow, { srgb: true, w: 1024 * PX, h: 1024 * PX });
  M.rose = S.glow(new THREE.MeshPhysicalMaterial({ color: 0x5f6470, map: rt, emissive: 0xffe2b8, emissiveMap: rt, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide }), 0.05, 0.8);
  return M;
}

/**
 * Battenti del portale maggiore (Front.door con live) e i loro corpi fisici: si aprono o si chiudono in circa tre secondi;
 * jump = subito (nessuno guarda). Si chiama a ogni aggiornamento del sito.
 */
export function swingLeaves(S, dt, open, jump = false) {
  const to = open ? 1 : 0, was = S.leafK;
  if (was === to) return;
  const a = was == null || jump ? to : to > was ? Math.min(1, was + dt / 3.2) : Math.max(0, was - dt / 3.2), k = a * a * (3 - 2 * a);
  S.leafK = a;
  for (const { p, e, b } of S.battenti) { p.rotation.y = -e * 1.52 * k; b.quaternion.setFromEuler(0, (S.flip ? 0 : Math.PI) + p.rotation.y, 0); b.aabbNeedsUpdate = true; }
}

/* =====================================================================
   Facciata
   ===================================================================== */
/** Contorno (da sinistra a destra, punti [x, y]) con il vano di un arco aperto sul bordo inferiore: nessuna striscia sotto l'arco. */
function notched(outline, cx, y, w, h, kind) {
  const r = w / 2, arc = opening(cx, y, w, h, kind, THREE.Shape).getPoints(18).filter((q, i, a) => i > 0 && (i < a.length - 1 || q.x < cx - r + 0.01));
  return new THREE.Shape([...outline.map((q) => new THREE.Vector2(q[0], q[1])), ...arc.map((q) => new THREE.Vector2(q.x, Math.max(y, q.y)))]);
}

export class Front {
  /** S = BigSite della piazza; F = quota z del filo della facciata (verso +z); y = piano d'appoggio; M = frontMats. */
  constructor(S, F, M, { y = 0, mark = true } = {}) {
    this.S = S; this.F = F; this.M = M; this.y0 = y;
    const put = (layer) => (mat, geo, px, py, pz, rx, ry, rz, o) => S.add(layer, mat, geo, px, py, pz, rx, ry, rz, o);
    this.W = classic(put('shell')).at(0, y, F, Math.PI);
    this.K = classic(put('facciata')).at(0, y, F, Math.PI);
    this.D = classic(put('dettagli')).at(0, y, F, Math.PI);
    if (mark) S.battenti = [];
    this.n = 0;
  }

  /** Collider e ostacolo per la telecamera in coordinate della facciata. */
  solid(x0, x1, y0, y1, z0, z1, cam = true) {
    const e = [-x1, -x0, this.y0 + y0, this.y0 + y1, this.F - z1, this.F - z0];
    this.S.solid(...e); if (cam) this.S.cam(...e);
  }

  statue(x, y, z, h, i = this.n++, lite = true, far = false) { putStatue(far ? this.K : this.D, this.M.statue, i, x, y, z, h, 0, lite); }

  /** Battenti: live = quelli del portale maggiore, che si aprono (update di S.battenti). */
  door(cx, w, h, live = false, z = 0) {
    const M = this.M, leaf = (e) => { const g = new THREE.BoxGeometry(w / 2 - 0.015, h, 0.1); if (e > 0) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); } return g; };
    if (!live) {
      for (const e of [-1, 1]) this.K.P(M.leaf, leaf(e), cx + e * (w / 4), h / 2, z - 0.09, 0, 0, 0, { uv: 'keep' });
      for (const e of [-1, 1]) this.D.P(M.gold, new THREE.TorusGeometry(0.11, 0.022, 7, 18), cx + e * 0.2, h * 0.36, z - 0.17);
      return;
    }
    const back = new THREE.PlaneGeometry(w, h); this.K.P(M.nave, back, cx, h / 2, z - 0.06, 0, Math.PI, 0, { uv: 'keep' });
    const G = new THREE.Group(); G.position.set(0, this.S.base + this.y0, this.F); G.rotation.y = Math.PI; this.S.layer('facciata').group.add(G);
    for (const e of [-1, 1]) {
      const p = new THREE.Group(); p.position.set(cx + e * (w / 2 - 0.02), 0, z - 0.13); G.add(p);
      const g = leaf(e); g.translate(-e * (w / 4), h / 2, 0);
      const m = new THREE.Mesh(g, M.leaf); m.castShadow = m.receiveShadow = true; p.add(m);
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.026, 8, 20), M.gold); r.position.set(-e * (w / 2 - 0.26), h * 0.34, -0.08); p.add(r);
      // Corpo fisico del battente: ruota sul cardine insieme alla mesh (basilicagate.js)
      const b = this.S.mover([[w / 2 - 0.015, h, 0.12, -e * (w / 4), h / 2, 0]], -p.position.x, this.y0, this.F - p.position.z);
      this.S.battenti.push({ p, e, b });
    }
  }

  /**
   * Portale strombato: rings anelli larghi t che avanzano di dz l'uno, colonnine negli spigoli, architrave, timpano
   * ('rilievo' | 'mosaico' | null) e battenti. live = portale maggiore. Ritorna { half, depth, spring, top }.
   */
  portal({ cx = 0, w = 3.4, h = 7, kind = 'round', rings = 4, t = 0.34, dz = 0.34, mats = [this.M.trim], col = this.M.trim, cap = this.M.trim, tymp = 'rilievo', live = false, hit = true } = {}) {
    // L'imposta degli archi acuti scende un poco a ogni anello (l'arco esterno è più largo)
    const sp = (i) => (kind === 'pointed' ? h + t * i - 0.8367 * (w + 2 * t * i) : kind === 'flat' ? h + t * i : h - w / 2);
    const { K, D, M } = this, spring = sp(0), doorH = kind === 'flat' ? h : spring - 0.4;
    for (let i = 0; i < rings; i++) {
      K.surround(mats[i % mats.length], cx, 0, w + 2 * t * i, h + t * i, kind, t, 0, dz * (i + 1));
      if (!i) continue;
      const r = t * 0.33, x = w / 2 + t * i - r, z = -dz * i - r, y1 = sp(i);
      for (const e of [-1, 1]) {
        D.P(col, new THREE.CylinderGeometry(r, r, y1 - 1.25, 12), cx + e * x, 0.75 + (y1 - 1.25) / 2, z);
        D.P(cap, new THREE.CylinderGeometry(r * 1.55, r * 1.02, 0.38, 10), cx + e * x, y1 - 0.31, z); K.box(cap, cx + e * x - r * 1.5, cx + e * x + r * 1.5, y1 - 0.12, y1, z - r * 1.5, z + r);
        K.box(cap, cx + e * x - r * 1.5, cx + e * x + r * 1.5, 0, 0.6, z - r * 1.5, z + r); D.P(cap, new THREE.CylinderGeometry(r * 1.08, r * 1.5, 0.17, 12), cx + e * x, 0.68, z);
      }
      if (kind !== 'flat') D.archBand(col, cx, 0, w + 2 * t * i - 4 * r, h + t * i - 2 * r, kind, 2 * r, -dz * i - 2 * r, 2 * r);
      else K.box(col, cx - x, cx + x, y1 - r * 2, y1, z - r, z + r);
    }
    if (kind !== 'flat') {
      K.box(mats[0], cx - w / 2, cx + w / 2, doorH, spring, -0.26, 0); K.box(cap, cx - w / 2, cx + w / 2, spring - 0.09, spring + 0.03, -0.32, 0);
      const mt = tymp && tymp.isMaterial ? tymp : tymp === 'mosaico' ? M.mosaic : M.tymp, g = new THREE.ShapeGeometry(opening(cx, spring, w, h - spring, kind, THREE.Shape), 18);
      K.P(mt, cell(g, mt, 0, cx - w / 2, cx + w / 2, spring, h), 0, 0, -0.06, 0, 0, 0, { uv: 'keep' });
    }
    this.door(cx, w, doorH, live);
    const half = w / 2 + t * rings, depth = dz * rings;
    if (hit) for (const e of [-1, 1]) this.solid(...[cx + e * w / 2, cx + e * half].sort((a, b) => a - b), 0, h, -depth, 0);
    return { cx, kind, half, depth, spring: sp(rings), top: h + t * rings, doorH };
  }

  /** Ghimberga: frontone aguzzo largo w e alto h sopra un portale ad arco (p = quello che ritorna portal), con foglie rampanti. */
  wimperg(p, w, h, { z = -p.depth + 0.12, mat = this.M.trim, art = null } = {}) {
    // Triangolo che segue l'arco del portale: nessuna striscia orizzontale davanti all'apertura
    const { cx, spring } = p, s = notched([[cx - w / 2, spring], [cx, spring + h], [cx + w / 2, spring]], cx, spring, p.half * 2 - 0.04, p.top - spring - 0.02, p.kind);
    this.K.P(mat, new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: false, curveSegments: 16 }), 0, 0, z - 0.3);
    this.rake(cx, spring, w, h, z - 0.12, 0.62, 0.24, mat, { crock: Math.round(h * 1.6) });
    if (art) this.D.P(art, new THREE.CircleGeometry(w * 0.075, 20), cx, spring + h * 0.66, z - 0.32, 0, Math.PI, 0, { uv: 'keep' });
    this.cross(cx, spring + h + 0.1, z - 0.12, h * 0.16);
  }

  /**
   * Portale classico: mostra modanata, colonne (o lesene) su piedistalli, trabeazione con dentelli e frontone triangolare
   * o curvo (ped = 'tri' | 'round' | null), con la lunetta scolpita se lun.
   */
  classicPortal({ cx = 0, w = 3, h = 5.6, cols = 'column', ped = 'tri', live = false, mat = this.M.trim, col = mat, cap = mat, lun = false } = {}) {
    const { K, D, M } = this, px = w / 2 + 1.12, z = cols === 'column' ? -0.92 : -0.42, r = 0.1 + w * 0.075;
    this.portal({ cx, w, h, kind: 'flat', rings: 2, t: 0.3, dz: 0.22, mats: [mat], live, hit: false });
    let y = h + 0.62;
    if (cols === 'column') for (const e of [-1, 1]) {
      K.band(mat, cx + e * px - r * 1.5, cx + e * px + r * 1.5, z - r * 1.5, 0, 0, [[0.1, 0.24], [0, 0.66], [0.08, 0.12]]);
      K.column(col, cx + e * px, 1.02, z, { r, h: y - 1.02, order: 'corinthian', cap, base: mat, seg: 20 });
    } else for (const e of [-1, 1]) K.pilaster(mat, cx + e * px, 0, y, 0, { w: r * 2.4, d: 0.34, cap });
    const x0 = cx - px - r * 1.3, x1 = cx + px + r * 1.3, d = z - r * 1.35;
    K.box(mat, x0, x1, y, y + 0.34, d + 0.06, 0); K.box(mat, x0 + 0.04, x1 - 0.04, y + 0.34, y + 0.78, d + 0.12, 0);
    D.dentils(mat, x0, x1, y + 0.78, d + 0.06, { s: 0.12, h: 0.13, d: 0.1, gap: 0.11 }); K.band(mat, x0, x1, d + 0.06, 0, y + 0.78, [[0.02, 0.13], [0.24, 0.1], [0.34, 0.12]]);
    y += 1.13;
    if (lun) { const R = (x1 - x0) * 0.3, g = new THREE.ShapeGeometry(opening(cx, y, R * 2, R, 'round', THREE.Shape), 18); K.P(M.tymp, cell(g, M.tymp, 0, cx - R, cx + R, y, y + R), 0, 0, -0.05, 0, 0, 0, { uv: 'keep' }); K.archBand(mat, cx, y, R * 2, R, 'round', 0.3, -0.4, 0.4); }
    if (ped) { const W = x1 - x0 + 0.5, H = W * (ped === 'round' ? 0.2 : 0.24); K.pediment(mat, cx, y, W, H, d + 0.1, -d - 0.1, ped === 'round'); y += H; }
    for (const e of [-1, 1]) this.solid(...[cx + e * (w / 2 + 0.3), cx + e * (px + r * 1.5)].sort((a, b) => a - b), 0, h, d, 0);
    return { cx, half: px + r * 1.5, depth: -d, top: y };
  }

  /** Parete della facciata: poligono [[x, y], …] spesso d a partire dal filo z = 0 (dietro). */
  wall(pts, d, mat = this.M.wall, z = 0) { this.W.P(mat, new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), { depth: d, bevelEnabled: false }), 0, 0, z); }

  /** Muro sospeso (sopra due colonne) con l'arco aperto sul bordo inferiore; o = { cx, w, h, kind }, spessore d da z verso il fondo. */
  archWall(mat, x0, x1, y0, y1, z, d, o) { this.K.P(mat, new THREE.ExtrudeGeometry(notched([[x0, y0], [x0, y1], [x1, y1], [x1, y0]], o.cx, y0, o.w, o.h, o.kind), { depth: d, bevelEnabled: false }), 0, 0, z); }

  /** Marcapiano sporgente tra x0 e x1. */
  course(x0, x1, y, { z = 0, d = 0.3, h = 0.36, mat = this.M.trim, dent = false } = {}) { this.K.band(mat, x0, x1, z - 0.02, z, y, [[d * 0.35, h * 0.4], [d * 0.7, h * 0.25], [d, h * 0.35]]); if (dent) this.D.dentils(mat, x0, x1, y - 0.2, z, { s: 0.2, h: 0.2, d: d * 0.7, gap: 0.2 }); }

  cross(x, y, z, h, mat = this.M.trim) { this.K.box(mat, x - h * 0.07, x + h * 0.07, y, y + h, z - h * 0.07, z + h * 0.07); this.K.box(mat, x - h * 0.32, x + h * 0.32, y + h * 0.56, y + h * 0.7, z - h * 0.07, z + h * 0.07); }

  /** Cornice inclinata di un frontone (base w in y, altezza h), profonda d e alta th; crock = foglie rampanti per lato. */
  rake(cx, y, w, h, z, d, th, mat = this.M.trim, { crock = 0, steps = 1 } = {}) {
    const a = Math.atan2(h, w / 2), len = Math.hypot(h, w / 2);
    for (const e of [-1, 1]) {
      for (let i = 0; i < steps; i++) { const o = th * (0.5 + i), c = Math.cos(a), s = Math.sin(a); this.K.P(mat, new THREE.BoxGeometry(len + th, th, d + i * 0.24), cx + e * (w / 4 + s * o), y + h / 2 + c * o, z, 0, 0, -e * a); }
      for (let i = 1; i <= crock; i++) { const t = i / (crock + 1), q = th * steps + 0.12; this.D.P(mat, new THREE.OctahedronGeometry(0.2, 0), cx + e * ((w / 2) * (1 - t) + Math.sin(a) * q), y + h * t + Math.cos(a) * q, z, 0, 0.4, -e * a, { sx: 0.75, sy: 1.35, sz: 0.75 }); }
    }
  }

  /** Guglia: fusto quadrato con le cuspidi, piramide con le foglie, fiore. w = lato, h = altezza totale. */
  pinnacle(x, y, z, w, h, mat = this.M.trim, { stat = false } = {}) {
    const { K, D } = this, a = h * 0.4, r = w / 2;
    K.box(mat, x - r, x + r, y, y + a, z - r, z + r); K.band(mat, x - r, x + r, z - r, z + r, y + a - 0.12, [[0.08, 0.08], [0.16, 0.1]]);
    for (const [ex, ez] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) D.P(mat, new THREE.ConeGeometry(w * 0.4, w * 1.05, 4), x + ex * r * 0.9, y + a + w * 0.42, z + ez * r * 0.9, 0, Math.PI / 4, 0, { sx: ex ? 0.5 : 1, sz: ez ? 0.5 : 1 });
    const g = new THREE.ConeGeometry(w * 0.66, h * 0.58, 4); K.P(mat, g, x, y + a + h * 0.29, z, 0, Math.PI / 4, 0);
    for (let i = 1; i < 5; i++) for (const [ex, ez] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const t = i / 5.4, q = w * 0.47 * (1 - t) + 0.05; D.P(mat, new THREE.OctahedronGeometry(w * 0.11, 0), x + ex * q, y + a + h * 0.58 * t, z + ez * q); }
    K.P(mat, new THREE.OctahedronGeometry(w * 0.2, 0), x, y + h * 0.985, z);
    if (stat) this.statue(x, y + h, z, w * 2.1);
  }

  /** Contrafforte a gradoni: levels = [[y1, profondità], …] dal basso, largo w; specchiature a traforo e cornici. */
  buttress(x, w, levels, { mat = this.M.trim, panel = true, y = 0 } = {}) {
    const { K, D } = this; let y0 = y;
    levels.forEach(([y1, d], i) => {
      K.box(mat, x - w / 2, x + w / 2, y0, y1, -d, 0); K.band(mat, x - w / 2, x + w / 2, -d, 0, y1 - 0.34, [[0.08, 0.12], [0.18, 0.22]]);
      if (!i) K.band(mat, x - w / 2, x + w / 2, -d, 0, y0, [[0.22, 0.7], [0.12, 0.16], [0.06, 0.1]]);
      const h = y1 - y0; if (panel && h > 4) {
        const n = Math.max(1, Math.round(h / 7)), hh = h / n; for (let k = 0; k < n; k++) { const b = y0 + k * hh + 1.15, ph = hh - 1.9; if (ph > 1.6) { D.surround(mat, x, b, w * 0.56, ph, 'pointed', 0.13, -d, 0.1); D.box(mat, x - 0.05, x + 0.05, b, b + ph * 0.72, -d - 0.08, -d); } }
      }
      y0 = y1;
    });
  }

  /** Finestrone: mostra a due gradini, vetrata, trafori, davanzale. lights = luci (0 = senza trafori). */
  window({ cx, y, w, h, kind = 'pointed', lights = 3, i = this.n++, mat = this.M.trim, t = 0.3, d = 0.42, sill = true, glass = this.M.glass, z = 0 }) {
    const { K, D } = this, g = new THREE.ShapeGeometry(opening(cx, y, w, h, kind, THREE.Shape), 16);
    K.P(glass, cell(g, glass, i, cx - w / 2, cx + w / 2, y, y + h), 0, 0, z - 0.05, 0, 0, 0, { uv: 'keep' });
    K.surround(mat, cx, y, w, h, kind, t * 0.55, z, d * 0.55); K.surround(mat, cx, y, w + t * 1.1, h + t * 0.55, kind, t * 0.6, z, d);
    if (lights > 1 && kind === 'pointed') tracery(D, mat, cx, y, w, h, z - 0.12, lights);
    else if (lights > 0) { for (let k = 1; k < lights + 1; k++) { const x = cx - w / 2 + (w * k) / (lights + 1); D.box(mat, x - 0.05, x + 0.05, y, y + h - (kind === 'flat' ? 0 : w * 0.24), z - 0.16, z - 0.05); } for (let k = 1; k < 4; k++) D.box(mat, cx - w / 2, cx + w / 2, y + (h * k) / 4.6 - 0.035, y + (h * k) / 4.6 + 0.035, z - 0.12, z - 0.05); }
    if (sill) K.sill(mat, cx, y, w + t, z, d + 0.16);
  }

  /** Rosone con la raggiera di pietra. */
  rose(cx, cy, r, mat = this.M.trim, { frame = false, z = 0 } = {}) {
    const { K, D, M } = this, big = r > 2.7, q = big ? 1 : 0.6, ring = (L, R, tb, seg = 40) => L.P(mat, new THREE.TorusGeometry(R, tb, big ? 8 : 6, Math.round(seg * q)), cx, cy, z - 0.12);
    K.P(M.rose, new THREE.CircleGeometry(r, 48), cx, cy, z - 0.05, 0, Math.PI, 0, { uv: 'keep' });
    ring(K, r + 0.16, r * 0.085, 56); ring(K, r + 0.16 + r * 0.16, r * 0.06, 56); ring(D, r * 0.79, r * 0.026); ring(D, r * 0.26, r * 0.03, 24);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU, c = Math.cos(a), s = Math.sin(a), b = ((i + 0.5) / 12) * TAU;
      D.P(mat, new THREE.BoxGeometry(r * 0.56, r * 0.035, 0.16), cx + Math.cos(b) * r * 0.53, cy + Math.sin(b) * r * 0.53, z - 0.12, 0, 0, b);
      D.P(mat, new THREE.TorusGeometry(r * 0.16, r * 0.018, big ? 6 : 4, big ? 16 : 8, Math.PI), cx + c * r * 0.655, cy + s * r * 0.655, z - 0.12, 0, 0, a - Math.PI / 2);
      for (const q of [0.25, 0.75]) { const e = ((i + q) / 12) * TAU; D.P(mat, new THREE.TorusGeometry(r * 0.095, r * 0.014, big ? 5 : 4, big ? 12 : 8), cx + Math.cos(e) * r * 0.9, cy + Math.sin(e) * r * 0.9, z - 0.11); }
    }
    if (frame) { const q = r * 1.34; K.box(mat, cx - q - 0.3, cx + q + 0.3, cy + q, cy + q + 0.34, z - 0.34, z); K.box(mat, cx - q - 0.3, cx + q + 0.3, cy - q - 0.34, cy - q, z - 0.34, z); for (const e of [-1, 1]) { K.box(mat, cx + e * q - 0.17, cx + e * q + 0.17, cy - q, cy + q, z - 0.3, z); for (const v of [-1, 1]) D.P(mat, new THREE.TorusGeometry(q * 0.13, 0.05, 6, 16), cx + e * q * 0.8, cy + v * q * 0.8, z - 0.06); } }
  }

  /** Nicchia (o mensola con baldacchino) con la statua alta h. */
  niche(x, y, h, { mat = this.M.trim, z = 0, kind = 'round', canopy = false, box = true } = {}) {
    const { K, D } = this, w = h * 0.62;
    if (box) { D.P(mat, new THREE.ShapeGeometry(opening(x, y, w, h * 1.28, kind, THREE.Shape), 12).rotateY(Math.PI).translate(2 * x, 0, 0), 0, 0, z - 0.02); K.surround(mat, x, y, w, h * 1.28, kind, h * 0.1, z, h * 0.3); }
    D.P(mat, new THREE.CylinderGeometry(w * 0.46, w * 0.16, h * 0.24, 8), x, y - h * 0.1, z - h * 0.2); K.box(mat, x - w * 0.5, x + w * 0.5, y, y + 0.08, z - h * 0.42, z);
    this.statue(x, y + 0.08, z - h * 0.2, h);
    if (canopy) { K.box(mat, x - w * 0.5, x + w * 0.5, y + h * 1.14, y + h * 1.26, z - h * 0.46, z); D.P(mat, new THREE.ConeGeometry(w * 0.52, h * 0.62, 4), x, y + h * 1.56, z - h * 0.2, 0, Math.PI / 4, 0); }
  }

  /** Loggetta cieca: n archetti con le colonnine tra x0 e x1; stat = una statua in ogni archetto. */
  arcade(x0, x1, y, h, n, { mat = this.M.trim, kind = 'round', z = 0, d = 0.4, stat = false, back = null } = {}) {
    const { K, D } = this, s = (x1 - x0) / n, w = s * 0.76, holes = [];
    for (let i = 0; i < n; i++) holes.push({ cx: x0 + s * (i + 0.5), y: y + 0.02, w, h: h - Math.max(0.24, s * 0.16), kind });
    if (back) K.box(back, x0, x1, y, y + h, z - 0.03, z);
    K.wall(mat, x0, x1, y, y + h, z - d, d * 0.45, holes.map((o) => ({ ...o, y: y + 0.03, h: o.h })), 10);
    for (let i = 0; i <= n; i++) { const x = x0 + s * i; D.P(mat, new THREE.CylinderGeometry(s * 0.08, s * 0.08, h * 0.5, 9), x, y + h * 0.27, z - d - s * 0.05); D.box(mat, x - s * 0.12, x + s * 0.12, y + h * 0.5, y + h * 0.56, z - d - s * 0.16, z - d); }
    K.box(mat, x0 - 0.1, x1 + 0.1, y - 0.18, y, z - d - 0.22, z); K.band(mat, x0, x1, z - d, z, y + h, [[0.08, 0.1], [0.2, 0.14]]);
    if (stat) for (let i = 0; i < n; i++) this.statue(x0 + s * (i + 0.5), y + 0.02, z - d * 0.35, Math.min(h * 0.72, w * 1.65));
  }

  /** Archetti pensili sotto una cornice: orizzontali o lungo la falda del frontone (slope = altezza guadagnata per metro). */
  corbels(x0, x1, y, { mat = this.M.trim, w = 0.9, z = 0, slope = 0, peak = 0 } = {}) {
    const n = Math.max(1, Math.round((x1 - x0) / w)), k = (x1 - x0) / n;
    for (let i = 0; i < n; i++) {
      const x = x0 + k * (i + 0.5), yy = y + (slope ? peak - Math.abs(x) * slope : 0);
      this.D.archBand(mat, x, yy - 1, k * 0.66, 1, 'round', k * 0.17, z - 0.24, 0.24, 6);
      this.D.box(mat, x - k * 0.5 - 0.07, x - k * 0.5 + 0.07, yy - k * 0.95, yy - k * 0.33, z - 0.22, z);
    }
  }

  /** Gradini bassi davanti all'ingresso (fino a 12 cm si sale camminando). */
  slab(x0, x1, depth, h = 0.1, mat = this.M.steps) { this.K.box(mat, x0, x1, -0.02, h, -depth, 0); this.solid(x0, x1, -0.3, h, -depth, 0, false); }

  /** Lampade di ferro battuto ai lati del portale, accese la sera (nessuna luce in più: solo il punto lampione). */
  get lamp() {
    const M = this.M;
    if (!M.lamp) M.lamp = this.S.glow(new THREE.MeshStandardMaterial({ color: 0x3a3126, emissive: 0xffc77a, roughness: 0.4 }), 0.12, 2.4);
    return M.lamp;
  }

  /** Candelabro di bronzo su un piedistallo: base a zampe, fusto con nodo e tre globi di vetro. */
  candelabrum(x, y, z, h = 3.6) {
    const { K, D, M, S } = this, br = M.bronze, globe = this.lamp;
    K.P(br, new THREE.LatheGeometry([[0, 0], [0.34, 0], [0.34, 0.09], [0.22, 0.16], [0.13, 0.34], [0.17, 0.46], [0.09, 0.6], [0.065, h * 0.5], [0.11, h * 0.53], [0.06, h * 0.56], [0.05, h * 0.86], [0.09, h * 0.88], [0, h * 0.9]].map(([a, b]) => new THREE.Vector2(a, b)), 16), x, y, z);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.5, r = 0.46, cx = x + Math.cos(a) * r, cz = z + Math.sin(a) * r;
      D.P(br, new THREE.TorusGeometry(r / 2, 0.026, 7, 16, Math.PI), x + Math.cos(a) * r * 0.5, y + h * 0.76, z + Math.sin(a) * r * 0.5, Math.PI, -a, 0);
      K.P(br, new THREE.CylinderGeometry(0.1, 0.04, 0.1, 10), cx, y + h * 0.77, cz); K.P(globe, new THREE.SphereGeometry(0.17, 14, 10), cx, y + h * 0.77 + 0.19, cz);
    }
    K.P(globe, new THREE.SphereGeometry(0.21, 16, 12), x, y + h * 0.9 + 0.19, z);
    S.lamp(-x, this.y0 + y + h * 0.7, this.F - z + 0.9);
  }

  /** Lanterne ai lati del portale; one = un solo punto luce in mezzo, staccato dal muro (portali bassi). */
  lanterns(xs, y, z = 0, one = false) {
    const { K, M, S } = this, glow = this.lamp;
    for (const x of xs) {
      K.box(M.iron, x - 0.04, x + 0.04, y + 0.62, y + 0.7, z - 0.7, z); K.P(M.iron, new THREE.ConeGeometry(0.26, 0.24, 6), x, y + 0.5, z - 0.62); K.P(glow, new THREE.CylinderGeometry(0.17, 0.12, 0.5, 6), x, y + 0.14, z - 0.62); K.P(M.iron, softBox(0.24, 0.07, 0.24, 0.02, 1), x, y - 0.14, z - 0.62);
      if (!one) S.lamp(-x * 1.1, this.y0 + y + 0.8, this.F - z + 2.7); // staccato dal muro: più vicino lo brucerebbe di bianco
    }
    if (one) S.lamp(0, this.y0 + y + 1.4, this.F - z + 3.2);
  }
}

/** Un lato dell'edificio con gli stessi pezzi della facciata: origine (x, z) sul filo del muro, ry = verso in cui guarda; L = livelli del sito. */
export class Side extends Front {
  constructor(S, M, x, z, ry, L = ['shell', 'facciata', 'dettagli']) {
    super(S, z, M, { mark: false });
    const put = (l) => classic((mat, geo, ...a) => S.add(l, mat, geo, ...a)).at(x, 0, z, ry);
    [this.W, this.K, this.D] = L.map(put);
    this.ry = ry; this.square = Math.abs(Math.sin(ry * 2)) < 1e-6;
    this.o = this.square ? [x, z, Math.round(Math.cos(ry)), Math.round(Math.sin(ry))] : [x, z, Math.cos(ry), Math.sin(ry)];
  }

  /** Sui lati in diagonale (absidi) il corpo è ruotato e la telecamera non lo sente. */
  solid(x0, x1, y0, y1, z0, z1, cam = true) {
    const [x, z, c, s] = this.o;
    if (!this.square) { const u = (x0 + x1) / 2, v = (z0 + z1) / 2; this.S.solidY(x + u * c + v * s, (y0 + y1) / 2, z - u * s + v * c, Math.abs(x1 - x0), y1 - y0, Math.abs(z1 - z0), this.ry); return; }
    const e = [...sorted(x + x0 * c + z0 * s, x + x1 * c + z1 * s), y0, y1, ...sorted(z - x0 * s + z0 * c, z - x1 * s + z1 * c)];
    this.S.solid(...e);
    if (cam) this.S.cam(...e);
  }
}

/** Falda di coppi (M.tiles) dalla gronda (ax, ay) al colmo (bx, by), con la tavola di gronda (M.wood) e il canale (M.lead). */
export function falda(S, M, ax, ay, bx, by, z0, z1, L = 'facciata') {
  const len = Math.hypot(bx - ax, by - ay), f = Math.sign(bx - ax), nx = (-(by - ay) / len) * f, ny = Math.abs(bx - ax) / len, g = new THREE.BufferGeometry(), e = Math.sign(ax);
  g.setAttribute('position', new THREE.Float32BufferAttribute([ax, ay, z0, ax, ay, z1, bx, by, z1, bx, by, z0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([nx, ny, 0, nx, ny, 0, nx, ny, 0, nx, ny, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([z0, 0, z1, 0, z1, len, z0, len], 2));
  g.setIndex(f > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]);
  S.add('shell', M.tiles, g, 0, 0, 0, 0, 0, 0, { uv: 'keep' });
  S.box(L, M.wood, ax - 0.04, ax + 0.04, ay - 0.2, ay - 0.01, z0, z1);
  S.cyl(L, M.lead, 0.1, 0.1, z1 - z0, ax + e * 0.12, ay - 0.08, (z0 + z1) / 2, { rx: Math.PI / 2, seg: 10 });
}
