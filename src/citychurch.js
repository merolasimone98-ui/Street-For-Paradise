// Cattedrale e chiese di quartiere viste da fuori: corpo a navate con il manto di coppi, facciata scolpita (gotica, barocca
// o romanica come l'interno della cattedrale; pieve di mattoni per San Michele, chiesetta intonacata per San Francesco),
// fianchi con contrafforti e finestre, abside, campanile con la cella aperta e la campana, aiuole e bacheca degli avvisi.
// Costruite a città finita (world.buildSacredSites) con un generatore proprio; ogni massa ha il suo collider.
import * as THREE from 'three';
import { BigSite } from './bigbuild.js';
import { BM, fitText } from './bigmat.js';
import { PBR, canvasTexture } from './pbrtex.js';
import { classic } from './classic.js';
import { Front, Side, falda, frontMats, sorted, swingLeaves } from './frontkit.js';
import { floodlit } from './floodlight.js';
import { stoneTone } from './monumentskin.js';
import { cathedralStyle } from './basilicadata.js';
import { MOBILE } from './settings.js';
import { tr } from './i18n.js';

/** Arretramento della facciata rispetto al lotto: spazio per gradini e colonne senza intralciare chi passa. */
export const CHURCH_BACK = 1.4;
const OPEN = [7, 20.5]; // ore in cui il portale è spalancato (si entra comunque a ogni ora)

/** Masse (m): half = mezza larghezza, nave = mezza navata centrale, eave/ridge = gronda e colmo, low/high = tetto delle navate laterali, tw = lato del campanile, apse = [raggio, quanto il centro sta dentro il muro]: San Michele ha un palazzo a 1,5 m dal retro. */
const SIZE = {
  cathedral: { half: 13, nave: 7.6, eave: 18.4, ridge: 25, low: 10.8, high: 14.2, tower: 31, tw: 5.2, bay: 5.6, apse: [6.3, 4.7] },
  church: { half: 9, nave: 9, eave: 12.6, ridge: 18.4, tower: 23, tw: 4.4, bay: 5, apse: [4.4, 3.2] },
  chapel: { half: 8, nave: 8, eave: 10.4, ridge: 15.6, tower: 18.8, tw: 3.8, bay: 5, apse: [3.6, 0] },
};
/** Finestre dei fianchi per ogni stile. */
const SIDE = {
  gotica: { kind: 'pointed', w: 1.9, h: 5, y: 3.4, lights: 2 },
  romanica: { kind: 'round', w: 1.15, h: 3.2, y: 4.2, lights: 1 },
  barocca: { kind: 'segment', w: 1.6, h: 2.8, y: 4.2, lights: 1 },
  pieve: { kind: 'round', w: 1, h: 3, y: 5.2, lights: 1 },
  cappella: { kind: 'round', w: 0.9, h: 2.4, y: 4.2, lights: 1 },
};
/** Colori [muro, pietra, mattoni?] tra cui sceglie la città. */
const TONES = {
  gotica: [[0xd6c9b2, 0xe6dcc8], [0xc4bdb0, 0xdcd6ca], [0xa9583f, 0xe4d8c2, 1]],
  romanica: [[0xd8c49c, 0xeee2c6], [0xc7b7a1, 0xe6dccb], [0xb0634a, 0xe8dcc6, 1]],
  barocca: [[0xe7c98f, 0xf4efe4], [0xe0b49a, 0xf4efe4], [0xe6dcc6, 0xfaf6ec], [0xc6d0c2, 0xf6f3ea]],
  pieve: [[0xb0634a, 0xe8dcc6, 1], [0x9c5a44, 0xddd2be, 1]],
  cappella: [[0xe9d9b4, 0xe2d8c6], [0xe8cbb0, 0xe6dccb], [0xe6e1d4, 0xd8cfbf]],
};

const TAU = Math.PI * 2;
const hash = (s) => { let h = 11; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const conci = (c) => BM.ashlar(stoneTone(c), { size: 3.4, nx: 3, ny: 7, rough: 0.82, key: 'conci' });
const liscio = (c) => BM.ashlar(stoneTone(c), { size: 2.4, nx: 2, ny: 5, rough: 0.78, key: 'conci2' });
const mattoni = (c) => BM.ashlar(stoneTone(c), { size: 1.6, nx: 5, ny: 16, rough: 0.9, key: 'mattoni' });
const intonaco = (c) => BM.plaster(stoneTone(c), { rough: 0.9, key: 'intoc', size: 11 });

/** Cono con le facce piane (tetti e guglie). */
function spire(r, h, n) {
  const g = new THREE.ConeGeometry(r, h, n).toNonIndexed();
  g.computeVertexNormals();
  return g;
}

/* =====================================================================
   Corpo, tetto, fianchi, abside
   ===================================================================== */
function masses(S, M, P, D) {
  const { half: a, nave: n, eave, ridge, low, high } = P, q = [[-a, 0], [a, 0]], z0 = -D / 2, z1 = D / 2;
  if (low) q.push([a, low], [n, high], [n, eave], [0, ridge], [-n, eave], [-n, high], [-a, low]); else q.push([a, eave], [0, ridge], [-a, eave]);
  S.add('shell', M.wall, new THREE.ExtrudeGeometry(new THREE.Shape(q.map(([x, y]) => new THREE.Vector2(x, y))), { depth: D - 0.06, bevelEnabled: false }), 0, 0, z0);
  S.solid(-n, n, 0, eave, z0, z1); S.cam(-n, n, 0, eave + 2, z0, z1);
  if (low) for (const e of [-1, 1]) { const x = sorted(e * n, e * a); S.solid(...x, 0, low, z0, z1); S.cam(...x, 0, low + 1.5, z0, z1); }
  const o = 0.55, r0 = z0 - 0.35, r1 = z1 - 0.5;
  for (const e of [-1, 1]) {
    falda(S, M, e * (n + o), eave - (o * (ridge - eave)) / n + 0.12, 0, ridge + 0.12, r0, r1);
    if (low) falda(S, M, e * (a + o), low - (o * (high - low)) / (a - n) + 0.12, e * n, high + 0.12, r0, r1);
  }
  S.cyl('shell', M.tiles, 0.17, 0.17, r1 - r0, 0, ridge + 0.15, (r0 + r1) / 2, { rx: Math.PI / 2, seg: 10 });
}

/** Fianco e (1 = destra, −1 = sinistra) dal retro fino alla quota zf (dove comincia il campanile o la facciata). */
function flank(S, M, P, style, e, D, zf) {
  const W = new Side(S, M, e * P.half, 0, (-e * Math.PI) / 2), { K } = W, v = SIDE[style], top = P.low || P.eave, z0 = -D / 2, len = zf - z0;
  const n = Math.max(2, Math.round(len / P.bay)), s = len / n, X = (z) => e * z, ends = sorted(X(z0), X(zf));
  const C = P.low ? new Side(S, M, e * P.nave, 0, (-e * Math.PI) / 2) : null, dent = style === 'barocca';
  K.box(M.trim, ...ends, 0, 0.6, -0.14, 0);
  W.course(...ends, top - 0.36, { d: 0.42, h: 0.34, dent });
  for (let i = 0; i <= n; i++) {
    const z = z0 + i * s + (i === 0 ? 0.45 : i === n ? -0.45 : 0), x = X(z);
    if (style === 'gotica') {
      W.buttress(x, 0.9, [[top * 0.56, 1.15], [top + 0.1, 0.75]], { panel: false }); W.solid(x - 0.45, x + 0.45, 0, top, -1.15, 0);
      W.pinnacle(x, top + 0.1, -0.42, 0.62, 3.2);
      // Arco rampante dal contrafforte alla navata centrale
      const a = P.half, m = P.nave, h = P.high, q = new THREE.Shape();
      q.moveTo(e * (a + 0.35), top - 0.4); q.lineTo(e * (a + 0.35), top + 1.3); q.lineTo(e * (m - 0.1), h + 3); q.lineTo(e * (m - 0.1), h + 2.1); q.quadraticCurveTo(e * (a - 2), h + 1.7, e * (a - 0.5), top - 0.4); q.closePath();
      S.add('facciata', M.trim, new THREE.ExtrudeGeometry(q, { depth: 0.42, bevelEnabled: false, curveSegments: 10 }), 0, 0, z - 0.21);
    } else if (style === 'barocca') K.pilaster(M.trim, x, 0.6, top - 0.5, 0, { w: 0.8, d: 0.22 });
    else { K.box(M.trim, x - 0.38, x + 0.38, 0, top - 0.36, -0.24, 0); K.box(M.trim, x - 0.46, x + 0.46, 0, 0.8, -0.34, 0); }
    if (i === n) break;
    const c = X(z0 + (i + 0.5) * s);
    W.window({ cx: c, ...v });
    if (dent) K.pediment(M.trim, c, v.y + v.h + 0.42, v.w + 1.3, 0.6, -0.3, 0.3, i % 2 === 0);
    else if (style !== 'gotica') W.corbels(...sorted(X(z0 + i * s + 0.55), X(z0 + (i + 1) * s - 0.55)), top - 0.4, { w: 0.82 });
    if (C) C.window({ cx: c, y: P.high + 0.8, w: 1.35, h: P.eave - P.high - 1.75, kind: v.kind, lights: style === 'gotica' ? 2 : 1, sill: false });
  }
  if (C) { const all = sorted(X(z0), X(D / 2)); C.course(...all, P.eave - 0.36, { d: 0.42, h: 0.34, dent }); if (style === 'romanica') C.corbels(...all, P.eave - 0.4, { w: 0.82 }); }
}

/** Retro: abside curva con il tetto a cono, oculo e cornici del frontone. */
function apse(S, M, P, style, D) {
  const z = -D / 2, big = !!P.low, [r, c] = P.apse, h = big ? 11.6 : P.eave * 0.7, al = Math.acos(c / r), t0 = Math.PI - al, tl = al * 2, zc = z + c, arc = r * tl, v = SIDE[style];
  const tube = (mat, r0, r1, hh, y, o) => S.add(o ? 'shell' : 'facciata', mat, new THREE.CylinderGeometry(r0, r1, hh, 30, 1, !!o, t0, tl), 0, y, zc, 0, 0, 0, o || undefined);
  tube(M.wall, r, r, h, h / 2, { uv: [arc, h] });
  tube(M.trim, r + 0.1, r + 0.14, 0.6, 0.3); tube(M.trim, r + 0.34, r + 0.16, 0.34, h - 0.12);
  const hr = big ? 4.4 : r * 0.62;
  S.add('shell', M.tiles, new THREE.ConeGeometry(r + 0.5, hr, 30, 1, true, t0, tl), 0, h + 0.05 + hr / 2, zc, 0, 0, 0, { uv: [arc * 1.05, Math.hypot(r + 0.5, hr)] });
  for (const k of [-0.62, 0, 0.62]) {
    const a = al * k, ox = Math.sin(a), oz = -Math.cos(a), w = new Side(S, M, r * ox, zc + r * oz, Math.atan2(-ox, -oz));
    w.window({ cx: 0, y: v.y, w: Math.min(v.w, big ? 1.6 : 0.9), h: big ? v.h : v.h * 0.85, kind: v.kind, lights: 1 });
  }
  const out = r - c;
  for (let i = 0; i < 3; i++) { const q = c + (out * (i + 0.5)) / 3, x = Math.sqrt(r * r - q * q), e = [-x, x, 0, h, z - (out * (i + 1)) / 3, z - (out * i) / 3]; S.solid(...e); S.cam(...e); }
  const R = new Side(S, M, 0, z, 0), n = P.nave;
  R.rake(0, P.eave + 0.1, n * 2, P.ridge - P.eave, -0.1, 0.5, 0.24, M.trim);
  R.rose(0, P.eave + (big ? 1.6 : 0.9), big ? 1.3 : 0.9);
  if (style !== 'gotica') for (const e of [-1, 1]) R.K.box(M.trim, ...sorted(e * n, e * (n - 0.8)), 0, P.eave - 0.2, -0.2, 0);
}

/* =====================================================================
   Campanile
   ===================================================================== */
function campanile(S, M, P, style, cx, cz) {
  const w = P.tw, r = w / 2, H = P.tower, yb = H - w * 1.3, G = classic((m, g, ...a) => S.add('facciata', m, g, ...a)), old = style === 'gotica';
  S.box('shell', M.wall, cx - r, cx + r, 0, yb, cz - r, cz + r);
  S.solid(cx - r, cx + r, 0, H, cz - r, cz + r); S.cam(cx - r, cx + r, 0, H, cz - r, cz + r);
  const N = [0, 1, 2, 3].map((i) => new Side(S, M, cx, cz, (i * Math.PI) / 2)), kind = old ? 'pointed' : 'round', big = !!P.low;
  // Cella campanaria: quattro muri con la bifora, solaio, ceppo di legno e campana di bronzo
  const oh = (H - yb) * 0.62, ow = w * 0.24, oy = yb + (H - yb) * 0.16;
  for (const F of N) {
    F.W.wall(M.wall, -r, r, yb, H, -r, 0.42, [-1, 1].map((e) => ({ cx: e * w * 0.17, y: oy, w: ow, h: oh, kind })));
    for (const e of [-1, 1]) F.K.surround(M.trim, e * w * 0.17, oy, ow, oh, kind, 0.13, -r, 0.12);
    F.K.sill(M.trim, 0, oy, w * 0.6, -r, 0.26);
    if (!old && style !== 'barocca') F.corbels(-r + 0.2, r - 0.2, H - 0.1, { w: 0.74, z: -r });
  }
  S.box('facciata', M.wood, cx - r + 0.3, cx + r - 0.3, yb, yb + 0.12, cz - r + 0.3, cz + r - 0.3); S.box('facciata', M.wood, cx - r + 0.3, cx + r - 0.3, H - 0.2, H, cz - r + 0.3, cz + r - 0.3);
  const k = w * 0.15, bell = new THREE.LatheGeometry([[0, 1.3], [0.36, 1.28], [0.5, 1.16], [0.55, 0.9], [0.62, 0.55], [0.78, 0.22], [1, 0.02], [0.98, -0.03], [0.86, 0], [0.7, 0.24], [0.52, 0.8], [0, 1.1]].map(([a, b]) => new THREE.Vector2(a * k, b * k)), 28), by = oy + oh * 0.42;
  S.add('facciata', M.bell, bell, cx, by, cz); S.cyl('facciata', M.iron, 0.035, 0.05, k * 0.9, cx, by + k * 0.2, cz, { seg: 8 });
  S.box('facciata', M.wood, cx - r + 0.35, cx + r - 0.35, by + k * 1.28, by + k * 1.28 + 0.26, cz - 0.13, cz + 0.13);
  // Marcapiani tutt'attorno e finestrelle
  const ring = (y, q = 1) => G.band(M.trim, cx - r, cx + r, cz - r, cz + r, y, [[0.08 * q, 0.14], [0.22 * q, 0.16], [0.32 * q, 0.12]]);
  G.band(M.trim, cx - r, cx + r, cz - r, cz + r, 0, [[0.16, 0.7], [0.08, 0.14]]);
  const lv = big ? [P.low + 0.2, 18, yb - 0.42] : [yb * 0.52, yb - 0.42];
  for (const y of lv) ring(y);
  ring(H, 1.25);
  const [back, left, front, right] = N; // θ = 0 guarda verso −z, π/2 verso −x, π verso la piazza, −π/2 verso +x
  const see = big ? [[front, 0], [right, 0], [left, 2], [back, 1]] : [[front, 0], [right, 0], [back, 0]];
  for (const [F, from] of see) {
    const rows = big ? [[3.4, 0.9, old ? 5 : 3.2], [12.2, 1.1, 4], [19.4, 1.2, 3.6]] : [[yb * 0.2, 0.55, yb * 0.17], [yb * 0.66, 0.6, yb * 0.18]];
    rows.forEach(([y, ww, hh], i) => { if (i >= from) F.window({ cx: 0, y, w: ww, h: hh, kind, lights: big && old ? 2 : 0, z: -r }); });
    if (style === 'barocca') for (const e of [-1, 1]) F.K.box(M.trim, ...sorted(e * r, e * (r - 0.6)), from ? 14.6 : 0.8, H - 0.1, -r - 0.12, -r);
    else if (old) for (const e of [-1, 1]) F.buttress(e * (r - 0.42), 0.84, from ? [[H - 0.1, 0.36]] : [[8, 0.62], [18, 0.5], [H - 0.1, 0.36]], { panel: false });
  }
  // Coronamento
  const T = N[0], y = H + 0.42;
  if (old) {
    const h = w * 2.1; T.K.P(M.slate, spire(r * 1.1, h, 8), 0, y + h / 2, 0, 0, Math.PI / 8, 0);
    for (const e of [-1, 1]) for (const f of [-1, 1]) T.pinnacle(e * (r - 0.38), y, f * (r - 0.38), 0.72, 4);
    for (let i = 1; i < 9; i++) for (let j = 0; j < 4; j++) { const t = i / 9.4, a = (j * Math.PI) / 2 + Math.PI / 4, q = r * 1.1 * (1 - t) + 0.06; T.D.P(M.trim, new THREE.OctahedronGeometry(0.16, 0), Math.cos(a) * q, y + h * t, Math.sin(a) * q); }
    T.cross(0, y + h - 0.1, 0, 1.6, M.gold);
  } else if (style === 'barocca') {
    const cap = (rr, h) => new THREE.LatheGeometry([[1, 0], [1.06, 0.06], [1.04, 0.2], [0.86, 0.36], [0.56, 0.5], [0.4, 0.64], [0.34, 0.8], [0.36, 1]].map(([a, b]) => new THREE.Vector2(a * rr, b * h)), 8);
    const flat = (g) => { const q = g.toNonIndexed(); q.computeVertexNormals(); return q; };
    T.K.P(M.wall, flat(new THREE.CylinderGeometry(r * 0.94, r * 0.98, 1.3, 8)), 0, y + 0.65, 0, 0, Math.PI / 8, 0); T.K.P(M.trim, flat(new THREE.CylinderGeometry(r * 1.1, r * 1.02, 0.3, 8)), 0, y + 1.42, 0, 0, Math.PI / 8, 0);
    T.K.P(M.copper, flat(cap(r * 1.02, 3.6)), 0, y + 1.55, 0, 0, Math.PI / 8, 0);
    for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * TAU; T.D.P(M.trim, new THREE.CylinderGeometry(0.07, 0.07, 1.3, 8), Math.cos(a) * r * 0.32, y + 5.8, Math.sin(a) * r * 0.32); }
    T.K.P(M.trim, new THREE.CylinderGeometry(r * 0.42, r * 0.42, 0.14, 16), 0, y + 5.2, 0); T.K.P(M.trim, new THREE.CylinderGeometry(r * 0.42, r * 0.42, 0.14, 16), 0, y + 6.5, 0);
    T.K.P(M.copper, new THREE.LatheGeometry([[0.4, 0], [0.44, 0.18], [0.3, 0.42], [0.1, 0.72], [0.03, 1]].map(([a, b]) => new THREE.Vector2(a * r, b * 1.9)), 20), 0, y + 6.56, 0);
    T.K.P(M.gold, new THREE.SphereGeometry(0.17, 14, 10), 0, y + 8.5, 0); T.cross(0, y + 8.6, 0, 1.3, M.gold);
  } else {
    const h = w * 0.78, R = (r + 0.42) * Math.SQRT2; T.K.P(M.tiles, spire(R, h, 4), 0, y + h / 2, 0, 0, Math.PI / 4, 0);
    T.K.P(M.gold, new THREE.SphereGeometry(0.15, 14, 10), 0, y + h + 0.05, 0); T.cross(0, y + h + 0.1, 0, 1.4, M.gold);
  }
}

/* =====================================================================
   Facciate (F = Front: x lungo il muro, z negativa verso la piazza; il campanile della cattedrale sta a sinistra)
   ===================================================================== */
/** Muri della facciata: capanna che supera il tetto e, nella cattedrale, l'ala della navata laterale libera. */
function gable(F, P) {
  const { nave: n, half: a, eave, ridge, low, high } = P, y = eave + 0.5, top = ridge + 0.9, k = (top - y) / n;
  F.wall([[-n, 0], [n, 0], [n, y], [0, top], [-n, y]], 0.66, F.M.wall, -0.02);
  if (low) { F.wall([[n, 0], [a, 0], [a, low + 0.4], [n, high + 0.6]], 0.6); slant(F, n, high + 0.6, a + 0.2, low + 0.26, -0.1, 0.8, 0.3); }
  return { y, top, k };
}
/** Cornice lungo una falda sola. */
function slant(F, x0, y0, x1, y1, z, d, th, mat = F.M.trim) {
  const a = Math.atan2(y1 - y0, x1 - x0);
  F.K.P(mat, new THREE.BoxGeometry(Math.hypot(x1 - x0, y1 - y0), th, d), (x0 + x1) / 2 - (Math.sin(a) * th) / 2, (y0 + y1) / 2 + (Math.cos(a) * th) / 2, z, 0, 0, a);
}

const FRONTS = {
  gotica(F, P) {
    const { K, M } = F, n = P.nave, g = gable(F, P);
    F.slab(-5.4, 5.4, 1.7);
    const p = F.portal({ kind: 'pointed', live: true, w: 3, h: 6.2, rings: 4, t: 0.3, dz: 0.24, mats: [M.trim, M.wall] });
    F.wimperg(p, 7.2, 5.6, { art: M.rose });
    F.arcade(-6.3, 6.3, 9.7, 1.6, 12, { kind: 'pointed', d: 0.34, stat: true, back: M.wall });
    F.rose(0, 15, 2.35, M.trim, { frame: true });
    for (const e of [-1, 1]) {
      F.pinnacle(e * 3.95, 0, -0.5, 0.62, 8.2); F.window({ cx: e * 5.3, y: 3.2, w: 1.15, h: 5, lights: 2 });
      F.buttress(e * 7.2, 1.1, [[6.6, 1.25], [13, 0.92], [P.eave + 0.2, 0.6]]); F.pinnacle(e * 7.2, P.eave + 0.2, -0.3, 0.9, 5); F.solid(e * 7.2 - 0.55, e * 7.2 + 0.55, 0, 9, -1.25, 0);
    }
    F.window({ cx: 10.2, y: 3.4, w: 2, h: 5.4, lights: 3 }); F.buttress(12.55, 0.9, [[6, 1.1], [P.low + 0.4, 0.75]], { panel: false }); F.pinnacle(12.55, P.low + 0.4, -0.4, 0.7, 3.4); F.solid(12.1, 13, 0, 9, -1.1, 0);
    F.course(n + 0.6, 12.1, 9.4); F.rake(0, g.y, n * 2, g.top - g.y, -0.1, 0.8, 0.32, M.trim, { crock: 8, steps: 2 }); F.pinnacle(0, g.top + 0.5, -0.1, 0.8, 3.6);
    F.window({ cx: 0, y: 19.4, w: 1, h: 2.8, lights: 0 }); K.box(M.trim, n, 13, 0, 0.6, -0.14, 0);
    F.lanterns([-4.75, 4.75], 2.9, 0, true);
    return p;
  },

  romanica(F, P) {
    const { K, M } = F, n = P.nave, g = gable(F, P);
    F.slab(-4.6, 4.6, 1.9);
    const p = F.portal({ w: 2.8, h: 5.2, rings: 3, t: 0.34, dz: 0.24, live: true, mats: [M.trim] });
    // Protiro: due colonne su plinti, arco a botte e tettuccio
    for (const e of [-1, 1]) { K.box(M.trim, e * 2.92 - 0.34, e * 2.92 + 0.34, 0.1, 0.85, -1.62, -0.94); K.column(M.col, e * 2.92, 0.85, -1.28, { r: 0.2, h: 3.9, order: 'corinthian', cap: M.trim, seg: 18 }); K.box(M.trim, e * 2.92 - 0.36, e * 2.92 + 0.36, 4.75, 5.0, -1.64, 0); F.solid(e * 2.92 - 0.36, e * 2.92 + 0.36, 0, 4.9, -1.64, -0.92); }
    F.archWall(M.trim, -3.28, 3.28, 5, 8, -1.62, 1.62, { cx: 0, w: 5.1, h: 2.55, kind: 'round' });
    K.pediment(M.trim, 0, 8.05, 7, 1.5, -1.62, 1.62); F.rake(0, 8.05, 7, 1.5, -0.8, 1.9, 0.18, M.trim); F.cross(0, 9.75, -1.4, 0.8);
    F.arcade(-6.2, 6.2, 10.9, 1.9, 10, { d: 0.32, back: M.wall }); F.rose(0, 16.2, 1.95);
    for (const e of [-1, 1]) { F.window({ cx: e * 5.3, y: 4.4, w: 1.1, h: 3.2, kind: 'round', lights: 1 }); K.box(M.trim, ...sorted(e * n, e * (n - 0.95)), 0, g.y - 0.7, -0.3, 0); K.box(M.trim, ...sorted(e * n, e * (n - 1.05)), 0, 0.9, -0.42, 0); }
    F.corbels(-n + 0.2, n - 0.2, g.y - 0.36, { w: 0.82, slope: g.k, peak: g.top - g.y }); F.rake(0, g.y, n * 2, g.top - g.y, -0.08, 0.85, 0.32, M.trim, { steps: 2 }); F.cross(0, g.top + 0.85, 0.1, 1.5);
    F.window({ cx: 10.2, y: 4, w: 1.2, h: 3.6, kind: 'round', lights: 1 }); K.box(M.trim, 12.15, 13, 0, P.low, -0.3, 0); K.box(M.trim, n, 13, 0, 0.6, -0.14, 0); F.course(n, 12.15, 9.2, { d: 0.22 });
    F.lanterns([-4.1, 4.1], 3.4, 0, true);
    return p;
  },

  barocca(F, P) {
    const { K, D, M } = F, n = P.nave, y1 = 9.8, y2 = 18, a = P.half;
    F.wall([[-n, 0], [n, 0], [n, y2 + 1.6], [-n, y2 + 1.6]], 0.66, M.wall, -0.02); F.wall([[n, 0], [a, 0], [a, P.low + 0.4], [n, P.low + 0.4]], 0.6);
    F.slab(-4.8, 4.8, 1.7);
    const p = F.classicPortal({ w: 2.7, h: 4.6, live: true, ped: 'round', col: M.col, cap: M.gold });
    K.box(M.trim, -n, -3.2, 0, 0.6, -0.26, 0); K.box(M.trim, 3.2, a, 0, 0.6, -0.26, 0);
    // Due ordini di lesene con la trabeazione, nicchie con le statue, finestrone
    const ord = (y0, yt, xs) => { for (const x of xs) for (const e of [-1, 1]) K.pilaster(M.trim, e * x, y0, yt, -0.02, { w: 0.85, d: 0.26, cap: M.cap }); };
    ord(0.6, y1, [3.65, 7.05]); F.course(-n, n, y1, { d: 0.3, h: 0.6 }); F.course(-n, n, y1 + 0.6, { d: 0.72, h: 0.5, dent: true });
    ord(y1 + 1.4, y2, [3.65, 7.05]); F.course(-n, n, y2, { d: 0.3, h: 0.6 }); F.course(-n, n, y2 + 0.6, { d: 0.72, h: 0.5, dent: true });
    F.window({ cx: 0, y: 12, w: 2.6, h: 4.4, kind: 'round', lights: 2 }); K.pediment(M.trim, 0, 16.75, 4.3, 0.8, -0.42, 0.42, true);
    for (const e of [-1, 1]) { F.niche(e * 5.35, 3.4, 2.2); F.niche(e * 5.35, 12.2, 2.1); }
    // Fastigio mistilineo sopra la trabeazione, con l'oculo e la croce
    const crown = (b) => { const s = new THREE.Shape(), t = P.ridge + 1 - b, y = y2 + 1.5, q = n - b, c = 3.7 - b; s.moveTo(-q, y); s.lineTo(q, y); s.lineTo(q, y + 0.5); s.bezierCurveTo(q - 0.3, y + 2.4, c + 1.4, y + 1.8, c, t - 1.9); s.lineTo(c, t - 1.3); s.quadraticCurveTo(0, t + 1.7, -c, t - 1.3); s.lineTo(-c, t - 1.9); s.bezierCurveTo(-c - 1.4, y + 1.8, -q + 0.3, y + 2.4, -q, y + 0.5); s.closePath(); return s; };
    const ex = (s, d) => new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 16 });
    K.P(M.trim, ex(crown(0), 0.9), 0, 0, -0.32); K.P(M.wall, ex(crown(0.42), 0.1), 0, 0, -0.38); F.rose(0, 22.2, 1.05, M.trim, { z: -0.38 }); F.cross(0, P.ridge + 1.1, 0.1, 1.7, M.gold);
    for (const e of [-1, 1]) { K.box(M.trim, e * 6.95 - 0.4, e * 6.95 + 0.4, y2 + 1.7, y2 + 2.5, -0.5, 0.3); D.P(M.trim, new THREE.LatheGeometry([[0.3, 0], [0.16, 0.12], [0.36, 0.5], [0.34, 0.66], [0.12, 0.84], [0.05, 1.2]].map(([u, v]) => new THREE.Vector2(u, v)), 16), e * 6.95, y2 + 2.5, -0.1); }
    // Ala: finestra, lesena d'angolo e voluta che raccorda i due ordini
    F.window({ cx: 10.2, y: 4.2, w: 1.6, h: 2.8, kind: 'segment', lights: 1 }); K.pediment(M.trim, 10.2, 7.4, 2.9, 0.6, -0.3, 0.3); K.pilaster(M.trim, 12.45, 0.6, P.low - 0.5, 0, { w: 0.85, d: 0.26, cap: M.cap }); F.course(n, a, P.low - 0.4, { d: 0.6, h: 0.6, dent: true });
    const v = new THREE.Shape(); v.moveTo(n, P.low + 0.3); v.lineTo(a - 0.2, P.low + 0.3); v.bezierCurveTo(a, 13.4, 10.6, 12.9, 9.4, 14.9); v.bezierCurveTo(8.6, 16.3, 8.7, 17.3, n, 17.7); v.closePath();
    K.P(M.trim, ex(v, 0.5), 0, 0, -0.1); for (const [x, y, r] of [[12.1, 11.9, 0.58], [8.15, 16.7, 0.36]]) for (const q of [1, 0.5]) K.P(M.trim, new THREE.TorusGeometry(r * q, 0.09, 8, 22), x, y, -0.14);
    F.lanterns([-3.65, 3.65], 3.2, -0.26, true);
    return p;
  },

  /** San Michele: pieve lombarda di mattoni con le lesene di pietra e gli archetti pensili. */
  pieve(F, P) {
    const { K, M } = F, n = P.nave, g = gable(F, P), up = (x) => g.y + (n - x) * g.k;
    F.slab(-4.2, 4.2, 1.6);
    const p = F.portal({ w: 2.4, h: 4.6, rings: 3, t: 0.3, dz: 0.22, live: true, mats: [M.trim, M.wall, M.trim] });
    for (const e of [-1, 1]) {
      K.box(M.trim, e * 2.62 - 0.17, e * 2.62 + 0.17, 4.7, 5.6, -0.8, 0); K.box(M.trim, e * 2.62 - 0.17, e * 2.62 + 0.17, 4.35, 4.7, -0.45, 0);
      for (const x of [3.9, n - 0.45]) { K.box(M.trim, e * x - 0.42, e * x + 0.42, 0, up(x) - 1, -0.26, 0); K.box(M.trim, e * x - 0.5, e * x + 0.5, 0, 0.8, -0.36, 0); }
      F.window({ cx: e * 6.2, y: 4.4, w: 1.05, h: 3.4, kind: 'round', lights: 1 }); K.box(M.trim, ...sorted(e * 4.4, e * 8.1), 0, 0.6, -0.12, 0);
    }
    K.pediment(M.trim, 0, 5.75, 6, 1.5, -1.1, 1.1); F.rake(0, 5.75, 6, 1.5, -0.56, 1.4, 0.16, M.tiles); F.rose(0, 11, 1.65);
    F.corbels(-n + 0.3, n - 0.3, g.y - 0.36, { w: 0.8, slope: g.k, peak: g.top - g.y }); F.rake(0, g.y, n * 2, g.top - g.y, -0.08, 0.8, 0.28, M.trim, { steps: 2 }); F.cross(0, g.top + 0.75, 0.1, 1.4);
    F.lanterns([-2.95, 2.95], 2.9, 0, true);
    return p;
  },

  /** San Francesco: chiesetta intonacata con il portichetto di coppi e l'oculo. */
  cappella(F, P) {
    const { K, D, M } = F, n = P.nave, g = gable(F, P);
    F.slab(-3.6, 3.6, 1.7);
    const p = F.portal({ w: 2.2, h: 3.5, kind: 'flat', rings: 2, t: 0.24, dz: 0.16, live: true, mats: [M.trim] });
    for (const e of [-1, 1]) {
      K.column(M.trim, e * 1.95, 0.1, -1.28, { r: 0.16, h: 3.6, seg: 18 }); F.solid(e * 1.95 - 0.24, e * 1.95 + 0.24, 0, 3.7, -1.52, -1.04); K.box(M.wood, e * 1.95 - 0.12, e * 1.95 + 0.12, 3.7, 3.94, -1.4, 0);
      for (let i = 0; i * 0.62 < g.y - 0.9; i++) D.box(M.trim, ...sorted(e * n, e * (n - (i % 2 ? 0.55 : 0.95))), i * 0.62, i * 0.62 + 0.58, -0.1, 0.02); // cantonali
      F.window({ cx: e * 5, y: 3.6, w: 0.95, h: 2.6, kind: 'round', lights: 1 }); K.box(M.trim, ...sorted(e * 1.8, e * n), 0, 0.6, -0.12, 0);
    }
    K.box(M.wood, -2.25, 2.25, 3.94, 4.2, -1.44, -1.16); K.pediment(M.wall, 0, 4.25, 4.7, 1.15, -1.36, 0.3); F.rake(0, 4.25, 5.1, 1.25, -0.74, 1.7, 0.13, M.tiles); F.rose(0, 9.2, 1.15);
    F.course(-n, n, 7.2, { d: 0.18, h: 0.26 }); F.rake(0, g.y, n * 2, g.top - g.y, -0.05, 0.75, 0.24, M.trim); F.cross(0, g.top + 0.4, 0.05, 1.2);
    F.lanterns([-2.75, 2.75], 2.5, 0, true);
    return p;
  },
};

/* =====================================================================
   Costruzione
   ===================================================================== */
/** Bacheca di bronzo accanto al portale: nome della chiesa e giorni della Messa (carta stampata, non illuminata). */
function board(S, M, name, x, z) {
  S.soft('facciata', M.bronze, 1.04, 1.42, 0.09, x, 1.72, z + 0.045, 0.02);
  const art = (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#efe6d2'); bg.addColorStop(1, '#ddd0b4'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = '#7a2a26'; g.fillRect(w * 0.47, h * 0.07, w * 0.06, h * 0.22); g.fillRect(w * 0.39, h * 0.13, w * 0.22, h * 0.05);
    fitText(g, tr(name), w / 2, h * 0.41, w * 0.88, h * 0.1, { align: 'center', color: '#2c2118' });
    g.fillStyle = 'rgba(122,42,38,0.7)'; g.fillRect(w * 0.12, h * 0.5, w * 0.76, h * 0.008);
    fitText(g, tr('Santa Messa'), w / 2, h * 0.62, w * 0.8, h * 0.09, { align: 'center', color: '#7a2a26' });
    fitText(g, tr('Domeniche e feste'), w / 2, h * 0.75, w * 0.8, h * 0.07, { align: 'center', color: '#4a3c2c', weight: 500 });
    fitText(g, tr('Confessioni ogni giorno'), w / 2, h * 0.87, w * 0.84, h * 0.06, { align: 'center', color: '#4a3c2c', weight: 500 });
  };
  const map = canvasTexture(`bacheca:${tr(name)}:${tr('Santa Messa')}`, 512, art, { srgb: true, w: 360, h: 512 });
  S.add('facciata', new THREE.MeshStandardMaterial({ map, roughness: 0.72 }), new THREE.PlaneGeometry(0.9, 1.28), x, 1.72, z + 0.095, 0, 0, 0, { uv: 'keep' });
}

/**
 * Costruisce l'esterno di una chiesa della città.
 * @param {{ type: 'cathedral'|'church'|'chapel', name: string, cx: number, bz: number, d: number, nz: number }} c centro della
 *   pianta e profondità; la facciata sta a bz + nz·d/2
 */
export function buildCityChurch(world, c) {
  const P = SIZE[c.type], D = c.d, style = c.type === 'cathedral' ? cathedralStyle(world.city) : c.type === 'church' ? 'pieve' : 'cappella';
  const S = new BigSite(world, { id: `chiesa-${c.type}`, x: c.cx, z: c.bz, flip: c.nz < 0, base: c.base, seed: (world.seed ^ hash(`${c.type}${Math.round(c.cx)}`)) >>> 0, bounds: { x0: -P.half, x1: P.half, z0: -D / 2, z1: D / 2 } });
  const tones = TONES[style], [wc, tc, bricks] = tones[hash(world.city.id + c.type) % tones.length], plain = style === 'barocca' || style === 'cappella';
  const M = frontMats(S, { wall: bricks ? mattoni(wc) : plain ? intonaco(wc) : conci(wc), trim: plain ? intonaco(tc) : liscio(tc), stone: tc, door: style === 'gotica' ? 'bronzo' : 'legno', glass: style === 'gotica' ? 'istoriate' : 'chiaro' });
  M.tiles = BM.coppi([0xa85f40, 0x9c5638, 0xb06a48][hash(world.city.id) % 3]); M.tiles.side = THREE.DoubleSide;
  M.slate = BM.ashlar(0x565d66, { size: 1.8, nx: 7, ny: 10, rough: 0.7, key: 'ardesia' }); M.wood = PBR.wood(0x5a4030, { rough: 0.75 }); M.cap = intonaco(0xfaf6ec); M.copper = BM.alu(0x6f9a86, { size: 2, nx: 4, ny: 4, rough: 0.5, metal: 0.35, key: 'tetto' });
  M.col = BM.marble(stoneTone(0xb98a76), 0x84796e, { size: 3.4, n: 2, rough: 0.34, key: 'rosaf', strength: 0.75 }); M.bell = PBR.metal(0x7d5a2e, { rough: 0.38, rep: 2 });
  const tier = S.quality.tier, k = (MOBILE ? 0.6 : 1) * (tier === 'low' ? 0.5 : tier === 'medium' ? 0.8 : 1), big = c.type === 'cathedral';
  S.layer('shell').reach = big ? Infinity : 620; S.layer('facciata').reach = (big ? 330 : 210) * k; S.layer('dettagli').reach = (big ? 95 : 70) * k;

  masses(S, M, P, D);
  const zt = D / 2 - P.tw + 0.1;
  flank(S, M, P, style, 1, D, big ? zt : D / 2); flank(S, M, P, style, -1, D, D / 2);
  apse(S, M, P, style, D);
  if (big) campanile(S, M, P, style, P.half + 0.1 - P.tw / 2, D / 2 + 0.1 - P.tw / 2); else campanile(S, M, P, style, P.half + P.tw / 2 - 0.3, D / 2 - 3.4 - P.tw / 2);
  const F = new Front(S, D / 2, M), p = FRONTS[style](F, P);

  // Aiuole ai lati del portale e bacheca
  for (const e of [-1, 1]) {
    const x = e * (big ? 7.4 : 6.1), w = 1.15, z = D / 2 + 0.42 + (style === 'gotica' ? 1.05 : 0);
    if (style !== 'gotica') { S.box('facciata', M.steps, x - w, x + w, 0, 0.42, z - 0.34, z + 0.42, { solid: true }); S.hedge('dettagli', x - w + 0.1, x + w - 0.1, z - 0.26, z + 0.34, 0.4, 0.42); }
  }
  board(S, M, c.name, big ? -(p.half + (style === 'romanica' ? 1.35 : style === 'gotica' ? 0 : 0.2)) - (style === 'gotica' ? 6.55 : 0) : -4.6 - (style === 'pieve' ? 0 : -0.9), D / 2);
  for (const l of ['shell', 'facciata', 'dettagli']) for (const m of S.layer(l).batch.buckets.keys()) floodlit(m, { base: S.base, h: big ? 24 : 14, k: big ? 0.46 : 0.3 });
  floodlit(M.leaf, { base: S.base, h: big ? 24 : 14, k: big ? 0.46 : 0.3 });
  S.services.push((g, dt) => swingLeaves(S, dt, (g.hour >= OPEN[0] && g.hour < OPEN[1]) || (big && g.procession.atDoor), !S.near));
  S.finish();
  return S;
}
