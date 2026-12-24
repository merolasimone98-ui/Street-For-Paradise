// Organo a canne: cassa monumentale con le canne di facciata (piede, bocca, labbro a foglia) in campate e torri, intagli
// dorati, trombe orizzontali e coronamento (cinque stili), e consolle a finestra con tre tastiere, pedaliera, registri a
// pomello, leggio con lo spartito e panca. Tasti, pedali e pomelli si muovono davvero (InstancedMesh).
// - organCase(K, M, …): pezzi fermi nel kit della chiesa (classic.js, muro a z = 0 e sala verso −Z) → { depth, consoleZ }.
// - OrganConsole: spazio dell'organista (piedi nell'origine, guarda verso +Z, i bassi alla sua sinistra = +X), le stesse
//   misure del pianoforte del Laboratorio Musicale (seduta 0,50 m, tasti a 0,727 m): vale la posa 'play_piano'.
import * as THREE from 'three';
import { PBR, PbrBatch, softBox, prng } from './pbrtex.js';
import { BM } from './bigmat.js';
import { classic, opening } from './classic.js';
import { artTexture } from './sacredart.js';
import { picture, putStatue } from './basilicakit.js';
import { tipNode } from './hands.js';

const TAU = Math.PI * 2;

/* =====================================================================
   Registri, tastiere e pedaliera
   ===================================================================== */
/** Registri della consolle nell'ordine dei tasti 1-9 e 0. */
export const STOPS = [
  { id: 'principale', name: 'Principale', foot: "8'" },
  { id: 'bordone', name: 'Bordone', foot: "8'" },
  { id: 'ottava', name: 'Ottava', foot: "4'" },
  { id: 'flauto', name: 'Flauto', foot: "4'" },
  { id: 'quintadecima', name: 'Quintadecima', foot: "2'" },
  { id: 'ripieno', name: 'Ripieno', foot: 'V file' },
  { id: 'tromba', name: 'Tromba', foot: "8'" },
  { id: 'voce', name: 'Voce umana', foot: "8'" },
  { id: 'subbasso', name: 'Subbasso', foot: "16'" },
  { id: 'tremolo', name: 'Tremolo', foot: '' },
];
export const KEY_LO = 36, KEY_HI = 96, PED_LO = 36, PED_HI = 67;
const STEP = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
export const isBlack = (n) => [1, 3, 6, 8, 10].includes(((n % 12) + 12) % 12);
const white = (n) => Math.floor(n / 12) * 7 + STEP[n % 12];
const WHITES = white(KEY_HI) - white(KEY_LO) + 1, PWHITES = white(PED_HI) - white(PED_LO) + 1;
const KW = 0.0235, PW = 0.054;
/** Posizione laterale di una nota: i bassi alla sinistra dell'organista (+X). */
const keyX = (n, lo, count, w) => (count / 2 - (white(n) - white(lo)) - (isBlack(n) ? 1 : 0.5)) * w;
const manual = (m) => ({ y: 0.727 + m * 0.07, z: 0.295 + m * 0.118 });
const LIFT = 0.07; // la pedaliera sta sotto i piedi dell'organista

/* =====================================================================
   Cassa e canne di facciata
   ===================================================================== */
/** Campate [da, a (frazioni della larghezza), altezza, pianta, canne, ordine]: 'mitra' = la più alta al centro. */
const CASES = {
  gotico: { base: 3.2, wood: 'woodDark', bays: [[0, 0.2, 0.86, 'punta', 7, 'mitra'], [0.2, 0.39, 0.62, 'piana', 9, 'cala'], [0.39, 0.61, 1, 'punta', 9, 'mitra'], [0.61, 0.8, 0.62, 'piana', 9, 'sale'], [0.8, 1, 0.86, 'punta', 7, 'mitra']], top: 'guglie' },
  rinascimento: { base: 3.1, wood: 'wood', bays: [[0.08, 0.24, 0.8, 'piana', 7, 'mitra'], [0.24, 0.4, 0.8, 'piana', 7, 'mitra'], [0.4, 0.6, 0.8, 'piana', 9, 'mitra'], [0.6, 0.76, 0.8, 'piana', 7, 'mitra'], [0.76, 0.92, 0.8, 'piana', 7, 'mitra']], top: 'edicola', free: true },
  barocco: { base: 3.2, wood: 'woodDark', bays: [[0, 0.2, 0.88, 'tonda', 7, 'mitra'], [0.2, 0.37, 0.64, 'piana', 9, 'cala'], [0.37, 0.63, 1, 'tonda', 9, 'mitra'], [0.63, 0.8, 0.64, 'piana', 9, 'sale'], [0.8, 1, 0.88, 'tonda', 7, 'mitra']], top: 'angeli', trombe: 14 },
  bianco: { base: 3.1, wood: 'bianco', bays: [[0, 0.17, 0.82, 'tonda', 7, 'mitra'], [0.17, 0.36, 0.6, 'piana', 9, 'cala'], [0.36, 0.64, 1, 'tonda', 9, 'mitra'], [0.64, 0.83, 0.6, 'piana', 9, 'sale'], [0.83, 1, 0.82, 'tonda', 7, 'mitra']], top: 'urne' },
  moderno: { base: 3.0, wood: 'wood', bays: [[0, 0.15, 0.6, 'piana', 8, 'sale'], [0.15, 0.32, 0.8, 'piana', 8, 'sale'], [0.32, 0.68, 1, 'punta', 13, 'mitra'], [0.68, 0.85, 0.8, 'piana', 8, 'cala'], [0.85, 1, 0.6, 'piana', 8, 'cala']], top: 'nudo', free: true, trombe: 16 },
};

/** Canna labiale: y = punta del piede, z = asse; la bocca guarda verso −Z. */
function pipe(K, Q, x, y, z, r, foot, body, ry = 0) {
  const seg = Q.half ? 10 : 14, B = K.at(x, y, z, ry), mh = r * 0.44;
  B.P(Q.tin, new THREE.CylinderGeometry(r, r * 0.2, foot, seg, 1, true), 0, foot / 2, 0);
  B.P(Q.tin, new THREE.CylinderGeometry(r, r, body, seg, 1, true), 0, foot + body / 2, 0);
  B.P(Q.tin, new THREE.TorusGeometry(r * 0.99, r * 0.05, 5, seg), 0, foot + body, 0, Math.PI / 2);
  B.box(Q.black, -r * 0.62, r * 0.62, foot, foot + mh, -r * 1.02, -r * 0.7);
  const up = new THREE.ExtrudeGeometry(opening(0, 0, r * 1.3, r * 2.5, 'pointed', THREE.Shape), { depth: r * 0.34, bevelEnabled: false, curveSegments: 5 });
  B.P(Q.lip, up, 0, foot + mh, -r * 1.04);
  const low = new THREE.ExtrudeGeometry(opening(0, 0, r * 1.3, r * 1.7, 'pointed', THREE.Shape), { depth: r * 0.34, bevelEnabled: false, curveSegments: 5 });
  B.P(Q.lip, low, 0, foot, -r * 0.7, Math.PI, 0, 0);
}

/** Intaglio dorato che copre le punte delle canne: foglie e girali che scendono dalla cornice. */
function shade(K, Q, cx, y, w, h, z, rnd) {
  const n = Math.max(5, Math.round(w / 0.16));
  K.box(Q.trim, cx - w / 2, cx + w / 2, y - 0.07, y, z - 0.05, z + 0.03);
  for (let i = 0; i < n; i++) {
    const u = ((i + 0.5) / n) * 2 - 1, len = h * (0.3 + 0.7 * Math.pow(Math.abs(u), 1.6)) * (0.85 + rnd() * 0.3), g = new THREE.SphereGeometry(1, 7, 6);
    g.scale((w / n) * 0.62, len / 2, 0.035);
    K.P(Q.trim, g, cx + (u * w) / 2, y - len / 2, z - 0.01 - (i % 2) * 0.025, 0, 0, u * 0.35);
  }
  for (const e of [-1, 1]) for (const [q, r] of [[0.3, 0.2], [0.68, 0.26]]) K.P(Q.trim, new THREE.TorusGeometry(h * r, h * 0.045, 6, 14, Math.PI * 1.6), cx + (e * q * w) / 2, y - h * 0.3 * (1 + q * 0.6), z - 0.05, 0, 0, e > 0 ? 0.4 : 1.7);
  K.P(Q.trim, softBox(w * 0.16, h * 0.5, 0.07, 0.03, 2), cx, y - h * 0.2, z - 0.06);
}

/** Specchiatura del basamento: cornice, bugna e filo dorato. */
function panel(K, Q, x0, x1, y0, y1, z) {
  const t = 0.075, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  K.box(Q.wood, x0, x1, y0, y0 + t, z - 0.05, z); K.box(Q.wood, x0, x1, y1 - t, y1, z - 0.05, z); K.box(Q.wood, x0, x0 + t, y0, y1, z - 0.05, z); K.box(Q.wood, x1 - t, x1, y0, y1, z - 0.05, z);
  K.P(Q.field, softBox(x1 - x0 - t * 3.4, y1 - y0 - t * 3.4, 0.07, 0.03, 2), cx, cy, z - 0.012);
  for (const [a, b, c, d] of [[x0 + t, x1 - t, y0 + t, y0 + t + 0.016], [x0 + t, x1 - t, y1 - t - 0.016, y1 - t], [x0 + t, x0 + t + 0.016, y0 + t, y1 - t], [x1 - t - 0.016, x1 - t, y0 + t, y1 - t]]) K.box(Q.trim, a, b, c, d, z - 0.03, z);
}

/** Tromba orizzontale (en chamade) che esce dalla cassa verso −Z. */
function trumpet(K, Q, x, y, z, l) {
  const g = new THREE.CylinderGeometry(0.085, 0.017, l, 14, 1, true); g.rotateX(-Math.PI / 2);
  K.P(Q.brass, g, x, y, z - l / 2); K.P(Q.brass, new THREE.TorusGeometry(0.086, 0.006, 5, 16), x, y, z - l);
  K.P(Q.black, new THREE.CircleGeometry(0.07, 14), x, y, z - l + 0.12, 0, Math.PI, 0); K.P(Q.trim, new THREE.CylinderGeometry(0.028, 0.034, 0.12, 10), x, y, z - 0.05, Math.PI / 2);
}

/** Campata di canne tra x0 e x1, da y0 a y1; z = filo della facciata (le torri sporgono verso −Z). */
function bay(K, Q, { x0, x1, y0, y1, z, plan, n, order, free, rnd }) {
  const w = x1 - x0, cx = (x0 + x1) / 2, L = y1 - y0, ts = [], ws = [];
  for (let i = 0; i < n; i++) { const c = (2 * i) / (n - 1) - 1, t = order === 'sale' ? (1 + c) / 2 : order === 'cala' ? (1 - c) / 2 : Math.abs(c); ts.push(t); ws.push(1 - 0.42 * t); }
  const R = w / 2 - 0.1, len = plan === 'tonda' ? R * 2.62 : plan === 'punta' ? w * 1.28 : w - 0.12, k = (len * 0.97) / (2 * ws.reduce((a, b) => a + b, 0));
  let s = 0;
  const total = 2 * k * ws.reduce((a, b) => a + b, 0), out = 0.62;
  for (let i = 0; i < n; i++) {
    const r = ws[i] * k; s += r; const u = (s / total) * 2 - 1; s += r;
    let px = cx + (u * (w - 0.12)) / 2, pz = z + 0.12, ry = 0;
    if (plan === 'tonda') { const a = u * 1.31; px = cx + Math.sin(a) * (R - r * 0.4); pz = z - Math.cos(a) * R * out * 1.25 + 0.12; ry = -a * 0.8; } else if (plan === 'punta') { pz = z - (1 - Math.abs(u)) * w * 0.4 + 0.12; ry = -Math.sign(u) * (Math.abs(u) > 0.06 ? 0.55 : 0); }
    const foot = Math.min(L * 0.3, 0.42 + L * (order === 'mitra' ? 0.12 : 0.14) * ts[i] + r), body = (L - foot - (free ? 0.12 : 0.06)) * (free ? 1 - 0.36 * ts[i] : 1);
    pipe(K, Q, px, y0 + 0.02, pz, Math.min(r * 0.97, 0.17), foot, body, ry);
  }
  K.box(Q.black, x0 + 0.04, x1 - 0.04, y0, free ? y1 - 0.1 : y1, z + 0.42, z + 0.5);
  if (!free) shade(K, Q, cx, y1, w - 0.16, Math.min(1.0, L * 0.17), z - (plan === 'tonda' ? R * out * 0.75 : plan === 'punta' ? w * 0.2 : 0) - 0.1, rnd);
}

/** Mezzo tamburo (verso −Z) per imposte e cornici delle torri. */
const drum = (r0, r1, h) => { const g = new THREE.CylinderGeometry(r1, r0, h, 26, 1, false, Math.PI / 2, Math.PI); g.scale(1, 1, 0.8); return g; };
/** Prisma a punta (verso −Z) per le torri gotiche. */
function wedge(w, p, h) {
  const s = new THREE.Shape([[-w / 2, 0], [w / 2, 0], [0, p]].map(([a, b]) => new THREE.Vector2(a, b))), g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  return g;
}

/** Cassa dell'organo contro il muro del kit K. Ritorna la profondità della cassa e dove va la consolle (metri dal muro). */
export function organCase(K, M, { w = 8, h = 13, style = 'barocco', seed = 3, half = false } = {}) {
  const S = CASES[style], rnd = prng(seed * 977), D = 1.55, zf = -D, b0 = S.base, H = h - b0, up = S.top === 'edicola' ? 0 : 1.35;
  const Q = M.organ = { half, black: M.black, trim: S.top === 'nudo' ? M.silver : M.gold, brass: M.gold, tin: PBR.metal(style === 'bianco' ? 0xdadde0 : 0xc3c8cc, { rough: 0.2, rep: 1.2, bump: 0.18 }) };
  Q.lip = style === 'barocco' || style === 'gotico' ? M.gold : Q.tin;
  Q.wood = S.wood === 'bianco' ? BM.paint(0xf0eadc, { rough: 0.4, coat: 0.3 }) : M[S.wood]; Q.field = style === 'barocco' ? M.green : style === 'bianco' ? BM.paint(0xcbd6d2, { rough: 0.42, coat: 0.3 }) : style === 'gotico' ? M.wood : Q.wood;
  const X = (f) => -w / 2 + f * w, bx0 = X(S.bays[0][0]), bx1 = X(S.bays[S.bays.length - 1][1]);

  // Basamento con le specchiature; al centro lo spazio della consolle
  K.box(Q.wood, -w / 2, w / 2, 0, b0 - 0.3, zf, 0); K.box(Q.wood, -w / 2 - 0.06, w / 2 + 0.06, 0, 0.32, zf - 0.07, 0); K.box(Q.trim, -w / 2 - 0.065, w / 2 + 0.065, 0.32, 0.345, zf - 0.075, 0);
  const cw = 1.15, side = w / 2 - cw, m = Math.max(1, Math.round(side / 1.1));
  for (const e of [-1, 1]) for (let i = 0; i < m; i++) {
    const a = cw + (i * side) / m + 0.07, c = cw + ((i + 1) * side) / m - 0.07, p = e > 0 ? [a, c] : [-c, -a];
    panel(K, Q, p[0], p[1], 0.46, 1.5, zf);
    if (style === 'rinascimento' || style === 'gotico') { const cx = (p[0] + p[1]) / 2, pw = Math.min(0.8, p[1] - p[0] - 0.1); picture(K, M.paint, (i * 2 + (e > 0 ? 3 : 0)) % 8, cx, 1.68, pw, b0 - 2.12, 'flat', zf - 0.02); K.surround(M.gold, cx, 1.68, pw, b0 - 2.12, 'flat', 0.06, zf, 0.06, 0.06); } else panel(K, Q, p[0], p[1], 1.62, b0 - 0.38, zf);
  }
  panel(K, Q, -cw + 0.08, cw - 0.08, 1.75, b0 - 0.38, zf); K.P(Q.trim, new THREE.TorusGeometry(0.2, 0.035, 8, 26), 0, (1.75 + b0 - 0.38) / 2, zf - 0.06); K.P(Q.trim, new THREE.IcosahedronGeometry(0.12, 1), 0, (1.75 + b0 - 0.38) / 2, zf - 0.05, 0, 0, 0, { sz: 0.4 });
  for (const e of [-1, 1]) for (let i = 0; i < 3; i++) { const g = new THREE.SphereGeometry(1, 8, 6); g.scale(0.17, 0.05, 0.03); K.P(Q.trim, g, e * (0.34 + i * 0.16), (1.75 + b0 - 0.38) / 2 + (i % 2 ? 0.05 : -0.04), zf - 0.05, 0, 0, e * (i % 2 ? 0.5 : -0.5)); }
  // Cornice d'imposta
  let y = b0 - 0.3;
  for (const [o, hh, mt] of [[0.06, 0.08, Q.wood], [0.14, 0.08, Q.wood], [0.12, 0.03, Q.trim], [0.24, 0.11, Q.wood]]) { K.box(mt, -w / 2 - o, w / 2 + o, y, y + hh, zf - o, 0); y += hh; }
  const y0 = y;

  // Campate, montanti e imposte delle torri
  for (const [f0, f1, k, plan, n, order] of S.bays) {
    const x0 = X(f0), x1 = X(f1), cx = (x0 + x1) / 2, bw = x1 - x0, y1 = b0 + (H - up) * k;
    bay(K, Q, { x0: x0 + 0.08, x1: x1 - 0.08, y0, y1, z: zf + 0.1, plan, n: half ? Math.max(5, n - 2) : n, order, free: S.free, rnd });
    if (S.top !== 'nudo') for (const x of [x0, x1]) { K.box(Q.wood, x - 0.09, x + 0.09, y0, y1, zf - 0.08, zf + 0.55); K.box(Q.trim, x - 0.025, x + 0.025, y0 + 0.2, y1 - 0.2, zf - 0.1, zf - 0.07); }
    if (S.top !== 'nudo' && S.top !== 'edicola') K.box(Q.wood, x0, x1, y0, y1, zf + 0.55, 0);
    if (plan === 'tonda') {
      const R = bw / 2; K.P(Q.wood, drum(R * 0.98, R * 1.04, 0.16), cx, y0 - 0.03, zf + 0.1); K.P(Q.wood, drum(R * 0.34, R * 0.95, 0.75), cx, y0 - 0.48, zf + 0.1); K.P(Q.trim, drum(R * 0.99, R * 0.99, 0.04), cx, y0 - 0.13, zf + 0.1);
      K.P(Q.trim, new THREE.SphereGeometry(R * 0.3, 14, 10), cx, y0 - 0.9, zf - R * 0.08); for (let i = 0; i < 7; i++) { const a = (i / 6 - 0.5) * 2.5, g = new THREE.SphereGeometry(1, 7, 6); g.scale(0.09, 0.3, 0.04); K.P(Q.trim, g, cx + Math.sin(a) * R * 0.72, y0 - 0.48, zf + 0.1 - Math.cos(a) * R * 0.6, 0.3, -a, 0); }
      for (const [r, hh, dy, mt] of [[1.0, 0.16, 0, Q.wood], [1.0, 0.05, 0.16, Q.trim], [1.12, 0.12, 0.21, Q.wood], [1.22, 0.14, 0.33, Q.wood]]) K.P(mt, drum(R * r, R * r, hh), cx, y1 + dy + hh / 2, zf + 0.1);
      K.box(Q.wood, x0 - 0.1, x1 + 0.1, y1, y1 + 0.47, zf + 0.1, 0);
    } else if (plan === 'punta' && S.top !== 'nudo') {
      K.P(Q.wood, wedge(bw * 1.05, bw * 0.5, 0.18), cx, y0 - 0.1, zf + 0.1); K.P(Q.wood, wedge(bw * 0.7, bw * 0.32, 0.5), cx, y0 - 0.55, zf + 0.1); K.P(Q.trim, wedge(bw * 1.07, bw * 0.51, 0.035), cx, y0 + 0.05, zf + 0.1);
      K.P(Q.wood, wedge(bw * 1.08, bw * 0.52, 0.3), cx, y1, zf + 0.1); K.P(Q.trim, wedge(bw * 1.1, bw * 0.53, 0.05), cx, y1 + 0.3, zf + 0.1); K.box(Q.wood, x0 - 0.05, x1 + 0.05, y1, y1 + 0.35, zf + 0.1, 0);
    } else if (S.top !== 'nudo' && S.top !== 'edicola') { K.box(Q.wood, x0, x1, y1, y1 + 0.2, zf - 0.1, 0); K.box(Q.trim, x0, x1, y1 + 0.2, y1 + 0.24, zf - 0.13, 0); K.box(Q.wood, x0, x1, y1 + 0.24, y1 + 0.38, zf - 0.22, 0); }
    // Coronamenti
    if (S.top === 'guglie') {
      const gh = bw * (plan === 'punta' ? 0.9 : 0.55), yy = y1 + (plan === 'punta' ? 0.35 : 0.38), z = plan === 'punta' ? zf - bw * 0.2 : zf - 0.1;
      for (const e of [-1, 1]) { const l = Math.hypot(bw / 2, gh), a = Math.atan2(gh, bw / 2); K.P(Q.wood, new THREE.BoxGeometry(l, 0.12, 0.16), cx + (e * bw) / 4, yy + gh / 2, z, 0, 0, -e * a); for (let i = 0; i < 6; i++) K.P(Q.trim, new THREE.IcosahedronGeometry(0.065, 0), cx + (e * bw * (i + 0.5)) / 12, yy + gh * (1 - (i + 0.5) / 6) + 0.12, z); }
      K.P(Q.trim, new THREE.TorusGeometry(gh * 0.2, 0.035, 6, 20), cx, yy + gh * 0.36, z); for (let i = 0; i < 4; i++) K.P(Q.trim, new THREE.TorusGeometry(gh * 0.08, 0.02, 5, 12), cx + Math.cos((i * Math.PI) / 2) * gh * 0.1, yy + gh * 0.36 + Math.sin((i * Math.PI) / 2) * gh * 0.1, z);
      const pin = (px, hh, pz) => { K.box(Q.wood, px - 0.075, px + 0.075, yy - 0.1, yy + hh * 0.5, pz - 0.075, pz + 0.075); K.P(Q.wood, new THREE.ConeGeometry(0.12, hh * 0.55, 4), px, yy + hh * 0.77, pz, 0, Math.PI / 4, 0); K.P(Q.trim, new THREE.IcosahedronGeometry(0.06, 0), px, yy + hh * 1.06, pz); };
      pin(x0 + 0.02, 1.0, zf - 0.02); pin(x1 - 0.02, 1.0, zf - 0.02); pin(cx, gh + 0.55, z);
    } else if (S.top === 'angeli' && plan === 'tonda') {
      const big = k === 1; putStatue(K, M.gold, 7, cx, y1 + 0.47, zf - bw * 0.12, big ? 1.35 : 1.1, 0, half);
      const t = new THREE.CylinderGeometry(0.075, 0.012, 0.85, 10, 1, true); K.P(M.gold, t, cx + (cx > 0 ? 0.42 : -0.42), y1 + 0.47 + (big ? 1.2 : 0.98), zf - bw * 0.12 - 0.25, 0.9, 0, cx > 0 ? -1.0 : 1.0);
      for (const e of [-1, 1]) K.P(Q.trim, new THREE.TorusGeometry(bw * 0.16, 0.05, 7, 20, Math.PI * 1.5), cx + e * bw * 0.36, y1 + 0.47 + bw * 0.14, zf - 0.1, 0, 0, e > 0 ? 0 : Math.PI / 2);
    } else if (S.top === 'urne' && plan === 'tonda') {
      K.P(Q.trim, new THREE.LatheGeometry([[0, 0], [0.2, 0], [0.22, 0.06], [0.09, 0.14], [0.12, 0.2], [0.28, 0.42], [0.3, 0.56], [0.18, 0.66], [0.2, 0.7], [0.06, 0.82], [0.05, 1.0], [0, 1.05]].map(([a, b]) => new THREE.Vector2(a * (k === 1 ? 1.15 : 0.9), b * (k === 1 ? 1.15 : 0.9))), 18), cx, y1 + 0.47, zf - bw * 0.08);
    } else if ((S.top === 'angeli' || S.top === 'urne') && plan === 'piana') {
      const e = Math.sign(cx); for (const [q, r] of [[0.25, 0.4], [-0.15, 0.28], [-0.38, 0.18]]) K.P(Q.trim, new THREE.TorusGeometry(bw * r * 0.6, 0.055, 7, 22, Math.PI * 1.45), cx - e * bw * q, y1 + 0.38 + bw * r * 0.6, zf - 0.08, 0, 0, e > 0 ? 0.3 : 1.4);
    }
  }
  if (S.top === 'edicola') {
    // Grande edicola classica: colonne corinzie, trabeazione dorata e timpano
    const y1 = b0 + H * 0.8, cr = Math.min(0.26, w * 0.035);
    for (const e of [-1, 1]) { const cx = e * (w / 2 - w * 0.04); K.box(Q.wood, cx - 0.32, cx + 0.32, y0, y1, zf + 0.12, 0); K.column(Q.wood, cx, y0, zf - 0.06, { r: cr, h: y1 - y0, order: 'corinthian', cap: M.gold, base: M.gold, flutes: half ? 0 : 14, seg: 18 }); }
    K.box(Q.wood, -w / 2, w / 2, y1, y1 + 0.3, zf - 0.32, 0); K.box(M.gold, -w / 2, w / 2, y1 + 0.3, y1 + 0.72, zf - 0.28, 0); K.dentils(Q.wood, -w / 2, w / 2, y1 + 0.72, zf - 0.3, { s: 0.09, h: 0.1, d: 0.1, gap: 0.09 }); K.box(Q.wood, -w / 2 - 0.16, w / 2 + 0.16, y1 + 0.82, y1 + 0.96, zf - 0.5, 0); K.box(M.gold, -w / 2 - 0.2, w / 2 + 0.2, y1 + 0.96, y1 + 1.02, zf - 0.54, 0);
    K.pediment(Q.wood, 0, y1 + 1.14, w + 0.3, Math.min(w * 0.2, h - y1 - 1.3), zf + 0.1, 0.5); K.P(M.gold, new THREE.IcosahedronGeometry(0.26, 1), 0, y1 + 1.2 + w * 0.075, zf - 0.32, 0, 0, 0, { sz: 0.4 }); for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; K.P(M.gold, new THREE.ConeGeometry(0.025, i % 2 ? 0.3 : 0.45, 4), Math.cos(a) * 0.45, y1 + 1.2 + w * 0.075 + Math.sin(a) * 0.45, zf - 0.3, 0, 0, a - Math.PI / 2); }
    for (const [f0, f1] of S.bays) { const x0 = X(f0), x1 = X(f1); K.surround(M.gold, (x0 + x1) / 2, y0 + 0.05, x1 - x0 - 0.2, y1 - y0 - 0.12, 'round', 0.05, zf + 0.02, 0.06, 0); for (const e of [-1, 1]) { const g = new THREE.TorusGeometry((x1 - x0) * 0.16, 0.03, 6, 16, Math.PI * 1.5); K.P(M.gold, g, (x0 + x1) / 2 + e * (x1 - x0) * 0.3, y1 - 0.36, zf + 0.0, 0, 0, e > 0 ? 0 : Math.PI / 2); } }
  }
  if (S.trombe) { const n = half ? 9 : S.trombe, a = (bx1 - bx0) * 0.86; for (let i = 0; i < n; i++) { const c = (2 * i) / (n - 1) - 1; if (style === 'barocco' && Math.abs(c) < 0.24) continue; trumpet(K, Q, (c * a) / 2, y0 - 0.62, zf - 0.02, 1.35 - Math.abs(c) * 0.55); } }
  return { depth: D, consoleZ: D + 0.98 };
}

/* =====================================================================
   Consolle
   ===================================================================== */
/** Spartito d'organo: tre righi per sistema (mani e pedale). */
const score = () => artTexture('spartito-organo', 768, 512, (g, w, h, rnd) => {
  for (let p = 0; p < 2; p++) {
    const x0 = p * (w / 2), W = w / 2, q = g.createLinearGradient(x0, 0, x0 + W, 0); q.addColorStop(p ? 0 : 1, '#d8ccb0'); q.addColorStop(p ? 0.16 : 0.84, '#f4ecd8'); q.addColorStop(p ? 1 : 0, '#efe5cc'); g.fillStyle = q; g.fillRect(x0, 0, W, h);
    g.fillStyle = '#231c14'; g.textAlign = 'center'; if (!p) { g.font = 'italic 700 21px Georgia, serif'; g.fillText('Preludio', x0 + W / 2, 32); }
    for (let s = 0; s < 3; s++) {
      const top = 52 + s * 152;
      for (let r = 0; r < 3; r++) {
        const y = top + r * 44; g.strokeStyle = 'rgba(30,24,16,0.75)'; g.lineWidth = 1; for (let l = 0; l < 5; l++) { g.beginPath(); g.moveTo(x0 + 24, y + l * 5.5); g.lineTo(x0 + W - 20, y + l * 5.5); g.stroke(); }
        for (let b = 0; b <= 3; b++) { const x = x0 + 24 + (b * (W - 44)) / 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 22); g.stroke(); }
        let yy = 11; for (let n = 0; n < (r === 2 ? 9 : 22); n++) { const x = x0 + 44 + (n * (W - 78)) / (r === 2 ? 8 : 21); yy = Math.max(-4, Math.min(26, yy + (Math.floor(rnd() * 5) - 2) * 2.75)); g.save(); g.translate(x, y + yy); g.rotate(-0.35); g.beginPath(); g.ellipse(0, 0, 3.6, 2.6, 0, 0, TAU); g.fill(); g.restore(); const u = yy > 11 ? -1 : 1; g.lineWidth = 1.1; g.beginPath(); g.moveTo(x - u * 3.2 * -1 * (u > 0 ? -1 : 1), y + yy); g.lineTo(x - u * 3.2 * -1 * (u > 0 ? -1 : 1), y + yy + u * 15); g.stroke(); }
      }
      g.lineWidth = 2.4; g.beginPath(); g.moveTo(x0 + 23, top); g.lineTo(x0 + 23, top + 110); g.stroke();
    }
  }
});

/** Etichette d'avorio accanto ai pomelli (una tavola per lato, 2 × 6 registri). */
const LABELS = [['Principale', "8'"], ['Bordone', "8'"], ['Ottava', "4'"], ['Flauto', "4'"], ['Quintadecima', "2'"], ['Ripieno', 'V file'], ['Decimanona', "1⅓'"], ['Vigesimaseconda', "1'"], ['Cornetto', 'III file'], ['Flautino', "2'"], ['Unione', 'II · I'], ['Espressione', ''],
  ['Tromba', "8'"], ['Voce umana', "8'"], ['Subbasso', "16'"], ['Tremolo', ''], ['Clarone', "4'"], ['Cromorno', "8'"], ['Contrabbasso', "16'"], ['Bombarda', "16'"], ['Basso', "8'"], ['Unione', 'I · Ped.'], ['Unione', 'II · Ped.'], ['Campanelli', '']];
const jamb = (side) => artTexture(`registri${side}`, 512, 640, (g, w, h) => {
  const q = g.createLinearGradient(0, 0, w, h); q.addColorStop(0, '#3a2415'); q.addColorStop(1, '#2a190e'); g.fillStyle = q; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 70; i++) { g.strokeStyle = `rgba(${i % 2 ? '12,6,2' : '120,78,44'},0.16)`; g.lineWidth = 1 + (i % 3); g.beginPath(); g.moveTo(0, (i * h) / 70); g.bezierCurveTo(w * 0.3, (i * h) / 70 + 5, w * 0.7, (i * h) / 70 - 5, w, (i * h) / 70); g.stroke(); }
  for (let r = 0; r < 6; r++) for (let c = 0; c < 2; c++) {
    const [name, foot] = LABELS[side * 12 + r * 2 + c], x = (c + 0.5) * (w / 2), y = (r + 0.5) * (h / 6) + 26;
    g.fillStyle = '#efe6cf'; g.beginPath(); g.roundRect(x - 112, y - 16, 224, 36, 8); g.fill(); g.strokeStyle = '#a98a4c'; g.lineWidth = 2; g.stroke();
    g.fillStyle = '#2a1c10'; g.font = '600 23px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(foot ? `${name} ${foot}` : name, x, y + 3, 208);
  }
});
/** Pomello del registro i di STOPS: lato e posto sulla tavola. */
const KNOB = STOPS.map((s) => LABELS.findIndex(([n]) => n === s.name));

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(1, 1, 1), _p = new THREE.Vector3();

export class OrganConsole {
  /** x, y, z, ry = posto dell'organista nella chiesa (piedi, direzione dello sguardo). */
  constructor(parent, M, { x, y = 0, z, ry = 0, style = 'barocco' }) {
    const G = this.group = new THREE.Group(), S = new PbrBatch(), K = classic((m, g, ...a) => S.add(m, g, ...a));
    G.position.set(x, y + LIFT, z); G.rotation.y = ry; parent.add(G);
    this.x = x; this.y = y + LIFT; this.z = z; this.ry = ry;
    const W = (M.organ && M.organ.wood) || M.woodDark, trim = M.gold, bone = this.bone = new THREE.MeshPhysicalMaterial({ color: 0xe9e1cd, roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.15 }), ebony = this.ebony = new THREE.MeshPhysicalMaterial({ color: 0x14110f, roughness: 0.34, clearcoat: 0.6, clearcoatRoughness: 0.2 });
    const f = -LIFT; // pavimento
    // Corpo: fianchi, ginocchiera, piano delle tastiere, specchio
    for (const e of [-1, 1]) {
      const s = new THREE.Shape([[0.2, f], [1, f], [1, 1.36], [0.72, 1.36], [0.6, 1.16], [0.3, 0.98], [0.23, 0.84], [0.23, 0.62], [0.34, 0.54], [0.3, 0.2], [0.2, 0.12]].map(([a, b]) => new THREE.Vector2(-a, b))), g = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2 }); g.rotateY(Math.PI / 2); K.P(W, g, e > 0 ? 0.88 : -0.94, 0, 0);
      K.box(W, e > 0 ? 0.485 : -0.88, e > 0 ? 0.88 : -0.485, 0.6, 0.7, 0.27, 1);
    }
    K.box(W, -0.88, 0.88, f, 0.62, 0.78, 1); K.box(M.woodDark, -0.8, 0.8, 0.02, 0.52, 0.765, 0.785); K.box(W, -0.88, 0.88, 0.61, 0.655, 0.28, 1); K.box(W, -0.88, 0.88, 0.86, 1.36, 0.86, 1);
    K.box(W, -0.96, 0.96, 1.36, 1.42, 0.62, 1.02); K.box(trim, -0.965, 0.965, 1.42, 1.44, 0.61, 1.02); K.box(W, -1.0, 1.0, 1.44, 1.49, 0.58, 1.02);
    for (let m = 0; m < 3; m++) {
      const { y: ky, z: kz } = manual(m);
      K.box(M.woodDark, -0.485, 0.485, ky - 0.075, ky - 0.023, kz + 0.004, kz + 0.2); K.box(W, -0.485, 0.485, ky - 0.075, ky - 0.024, kz - 0.01, kz + 0.006);
      for (const e of [-1, 1]) { K.P(W, softBox(0.058, 0.09, 0.2, 0.008, 2), e * 0.455, ky - 0.018, kz + 0.09); K.box(trim, e * 0.455 - 0.018, e * 0.455 + 0.018, ky + 0.026, ky + 0.029, kz + 0.02, kz + 0.1); }
      K.box(M.velvet, -0.424, 0.424, ky - 0.012, ky + 0.004, kz + 0.158, kz + 0.17);
    }
    // Tavole dei registri, leggermente girate verso l'organista
    this.jambs = [];
    for (const e of [1, -1]) { // prima quella a sinistra dell'organista (+X)
      const J = new THREE.Object3D(); J.position.set(e * 0.685, 1.0, 0.66); J.rotation.set(-0.12, Math.PI + e * 0.5, 0, 'YXZ'); G.add(J); this.jambs.push(J);
      const k = e > 0 ? 0 : 1, mat = new THREE.MeshPhysicalMaterial({ map: jamb(k), roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.2 }), p = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.5), mat); p.receiveShadow = true; J.add(p);
      const fr = K.at(e * 0.685, 1.0, 0.66, e * 0.5); fr.P(W, softBox(0.44, 0.54, 0.06, 0.01, 2), 0, 0, 0.038, 0.12); fr.box(W, -0.22, 0.22, -0.4, -0.22, 0.0, 0.2);
    }
    // Leggio con lo spartito, lampada, pomelli laterali della cornice
    K.P(W, softBox(0.86, 0.34, 0.025, 0.008, 2), 0, 1.13, 0.79, 0.26); K.P(W, softBox(0.86, 0.025, 0.07, 0.006, 2), 0, 0.965, 0.72); K.box(trim, -0.42, 0.42, 0.978, 0.985, 0.69, 0.694);
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.31), PBR.paper(0xffffff, { map: score() })); sheet.position.set(0, 1.135, 0.768); sheet.rotation.set(-0.26, Math.PI, 0, 'YXZ'); sheet.receiveShadow = true; G.add(sheet); this.sheet = sheet;
    const tube = new THREE.CylinderGeometry(0.02, 0.02, 0.62, 12); tube.rotateZ(Math.PI / 2); K.P(trim, tube, 0, 1.335, 0.64); K.box(M.bulb, -0.29, 0.29, 1.315, 1.322, 0.628, 0.652); for (const e of [-1, 1]) K.P(trim, new THREE.CylinderGeometry(0.008, 0.008, 0.14, 8), e * 0.2, 1.35, 0.7, 1.2);
    // Pedaliera e staffe dell'espressione
    K.box(W, -0.6, 0.6, f, -0.034, -0.02, 0.78); K.box(W, -0.6, 0.6, f, -0.012, -0.035, 0.0); for (const e of [-1, 1]) K.box(W, e * 0.6 - 0.03, e * 0.6 + 0.03, f, 0.03, -0.035, 0.78);
    for (const e of [-0.09, 0.09]) { K.P(M.black, softBox(0.1, 0.03, 0.26, 0.012, 2), e, 0.2, 0.7, 0.5); K.box(M.iron, e - 0.02, e + 0.02, 0.05, 0.2, 0.72, 0.76); }
    // Panca
    K.P(W, softBox(1.36, 0.045, 0.32, 0.012, 2), 0, 0.472, -0.05); K.P(M.velvet, softBox(1.1, 0.022, 0.28, 0.01, 2), 0, 0.492, -0.05);
    for (const e of [-1, 1]) { K.box(W, e * 0.64 - 0.025, e * 0.64 + 0.025, f, 0.45, -0.19, 0.09); K.box(W, e * 0.64 - 0.035, e * 0.64 + 0.035, f, f + 0.06, -0.24, 0.14); } K.box(W, -0.64, 0.64, 0.12, 0.17, -0.17, -0.14);
    S.build(G);
    // Tasti, pedali e pomelli
    this.val = new Map(); this.want = new Map(); this.sets = [];
    const inst = (geo, mat, list) => { const m = new THREE.InstancedMesh(geo, mat, list.length); m.receiveShadow = true; m.castShadow = false; list.forEach((o, i) => { o.mesh = m; o.i = i; this.place(o, 0); }); G.add(m); return m; };
    this.keys = new Map(); const wh = [], bl = [], pw = [], pb = [];
    for (let m = 0; m < 3; m++) for (let n = KEY_LO; n <= KEY_HI; n++) { const k = manual(m), b = isBlack(n), o = { x: keyX(n, KEY_LO, WHITES, KW), y: k.y - (b ? -0.004 : 0.011), z: k.z + (b ? 0.11 : 0.079), l: 0.16, dip: 0.0095 }; this.keys.set(`${m}:${n}`, o); (b ? bl : wh).push(o); }
    for (let n = PED_LO; n <= PED_HI; n++) { const b = isBlack(n), o = { x: keyX(n, PED_LO, PWHITES, PW), y: b ? 0.014 : -0.02, z: b ? 0.53 : 0.34, l: 0.7, dip: 0.02 }; this.keys.set(`p:${n}`, o); (b ? pb : pw).push(o); }
    inst(softBox(KW - 0.0012, 0.022, 0.158, 0.0018, 1), bone, wh); inst(softBox(0.0115, 0.015, 0.095, 0.002, 1), ebony, bl);
    inst(softBox(0.026, 0.026, 0.64, 0.005, 1), new THREE.MeshPhysicalMaterial({ color: 0xb88a58, roughness: 0.42, clearcoat: 0.3 }), pw); inst(softBox(0.024, 0.055, 0.2, 0.008, 1), ebony, pb);
    const body = new THREE.LatheGeometry([[0, 0], [0.0062, 0], [0.0062, 0.036], [0.011, 0.043], [0.019, 0.05], [0.0205, 0.06], [0.018, 0.067], [0, 0.068]].map(([a, b]) => new THREE.Vector2(a, b)), 16); body.rotateX(Math.PI / 2);
    const face = new THREE.CircleGeometry(0.0145, 16); face.translate(0, 0, 0.0685);
    this.knobs = [];
    for (const J of [0, 1]) {
      const list = Array.from({ length: 12 }, (_, i) => ({ k: J * 12 + i, x: ((i % 2) + 0.5) * 0.2 - 0.2, y: 0.25 - (Math.floor(i / 2) + 0.5) * (0.5 / 6) + 0.012 }));
      const a = new THREE.InstancedMesh(body.clone(), ebony, 12), b = new THREE.InstancedMesh(face.clone(), bone, 12); this.jambs[J].add(a, b);
      for (const o of list) { o.out = 0; o.to = 0; o.a = a; o.b = b; this.pull(o); this.knobs.push(o); }
    }
    this.moving = new Set(); this.pulling = new Set();
  }

  place(o, v) { _m.compose(_p.set(o.x, o.y - o.dip * v * 0.6, o.z), _q.setFromEuler(_e.set((o.dip * v) / o.l, 0, 0)), _s); o.mesh.setMatrixAt(o.i, _m); o.mesh.instanceMatrix.needsUpdate = true; }

  pull(o) { const i = o.k % 12; _m.makeTranslation(o.x, o.y, -0.03 + o.out * 0.03); for (const m of [o.a, o.b]) { m.setMatrixAt(i, _m); m.instanceMatrix.needsUpdate = true; } }

  /** Preme o lascia un tasto: m = tastiera 0-2 oppure 'p' (pedale). */
  key(m, n, on) { const o = this.keys.get(`${m}:${n}`); if (!o) return; o.to = on ? 1 : 0; this.moving.add(o); }

  /** Registro i di STOPS tirato o chiuso. */
  stop(i, on) { const o = this.knobs[KNOB[i]]; if (!o) return; o.to = on ? 1 : 0; this.pulling.add(o); }

  /** Punto sopra un tasto (spazio della consolle): dove arriva il polpastrello. */
  point(m, n, out) { const k = m === 'p' ? { y: 0.03, z: 0.3 } : manual(m); return out.set(m === 'p' ? keyX(n, PED_LO, PWHITES, PW) : keyX(n, KEY_LO, WHITES, KW), k.y, k.z); }

  /** Nodi di presa delle due mani: 32 posizioni delle dita (bit k = dito k giù, dall'indice al mignolo e il pollice). */
  hands() {
    if (this.grips) return this.grips;
    const hand = (m) => { const T = [[m * 0.027, -0.043, 0.047], [m * 0.0085, -0.043, 0.052], [-m * 0.01, -0.043, 0.049], [-m * 0.031, -0.043, 0.036], [m * 0.047, -0.043, 0.012]]; return Array.from({ length: 32 }, (_, b) => T.map((p, k) => (b & (1 << k) ? [p[0], p[1] - 0.006, p[2]] : [p[0], p[1] + 0.012, p[2]]))); };
    const L = tipNode(this.group, 'L', [0, 0, 0], [1, 0, 0], [0, -1, 0], hand(1), { out: 0.12, id: 'orgL' }), R = tipNode(this.group, 'R', [0, 0, 0], [-1, 0, 0], [0, -1, 0], hand(-1), { out: 0.12, id: 'orgR' });
    L.position.set(-0.17, 0.777, 0.302); R.position.set(0.19, 0.777, 0.302);
    return (this.grips = { L, R });
  }

  /** Porta una mano ('L' = destra) sulle note [n, …] della tastiera m e abbassa le dita giuste. */
  reach(side, m, notes, dt) {
    const h = this.hands()[side], e = side === 'L' ? 1 : -1, k = manual(m), hand = [0.027, 0.0085, -0.01, -0.031, 0.047];
    if (notes.length) { const xs = notes.map((n) => keyX(n, KEY_LO, WHITES, KW)); this[`x${side}`] = (Math.min(...xs) + Math.max(...xs)) / 2 - e * 0.008; this[`m${side}`] = m; }
    const m1 = this[`m${side}`] ?? m, k1 = notes.length ? k : manual(m1), x = this[`x${side}`] ?? (side === 'L' ? -0.17 : 0.19), q = 1 - Math.exp(-16 * dt);
    h.position.x += (x - h.position.x) * q; h.position.y += (k1.y + 0.05 + (notes.length ? 0 : 0.012) - h.position.y) * q; h.position.z += (k1.z + 0.012 - h.position.z) * q;
    let bits = 0;
    for (const n of notes) { const dx = keyX(n, KEY_LO, WHITES, KW) - h.position.x; let best = 0, bd = 9; hand.forEach((f, i) => { const d = Math.abs(f * e - dx); if (d < bd && !(bits & (1 << i))) { bd = d; best = i; } }); bits |= 1 << best; }
    h.userData.grasp = h.userData.shapes[bits];
  }

  update(dt) {
    const step = (set, rate, f) => { for (const o of set) { const v = 'val' in o ? o.val : 0, d = o.to - v, s = Math.sign(d) * Math.min(Math.abs(d), dt * rate); o.val = v + s; f(o); if (o.val === o.to) set.delete(o); } };
    if (this.moving.size) step(this.moving, 16, (o) => this.place(o, o.val));
    if (this.pulling.size) step(this.pulling, 6, (o) => { o.out = o.val; this.pull(o); });
  }

  /** Lascia tutti i tasti. */
  release() { for (const o of this.keys.values()) if (o.to || o.val) { o.to = 0; this.moving.add(o); } }
}
