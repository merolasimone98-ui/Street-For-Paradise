// Arte sacra procedurale delle basiliche: vetrate istoriate legate a piombo, rosoni, vetri chiari, mosaici a tessere,
// cupole affrescate, pale d'altare e icone (disegni su canvas) e statue di marmo con il panneggio (geometrie).
// - Un solo disegnatore di figure: figure() (in piedi) e bust() (mezzo busto grande); lo stile cambia contorni e ombre:
//   'glass' = piombi neri e colori pieni, 'mosaic' = campiture piatte poi ridotte a tessere, 'paint' = chiaroscuro.
// - Texture in cache per stile di chiesa: entrando in una chiesa di stile diverso si liberano quelle di prima (artTexture).
// - Figure e soggetti sono di fantasia: nessuna copia di opere esistenti. Nessun uso dell'RNG della città.
import * as THREE from 'three';
import { prng } from './pbrtex.js';
import { mergeGeometries } from './carbody.js';

const TAU = Math.PI * 2;

/* =====================================================================
   Cache delle texture
   ===================================================================== */
const CACHE = new Map();
let owner = '';
/** Da chiamare all'inizio della costruzione: libera le texture di uno stile diverso. */
export function artOwner(name) {
  if (name === owner) return;
  for (const t of CACHE.values()) t.dispose();
  CACHE.clear();
  owner = name;
}
/** Texture disegnata una volta per chiave; srgb = colore. */
export function artTexture(key, w, h, draw, { srgb = true, repeat = false } = {}) {
  let t = CACHE.get(key);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = Math.round(w); c.height = Math.round(h);
  let seed = 2166136261;
  for (let i = 0; i < key.length; i++) seed = Math.imul(seed ^ key.charCodeAt(i), 16777619) >>> 0;
  draw(c.getContext('2d', { willReadFrequently: true }), c.width, c.height, prng(seed));
  t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.userData.sharedAsset = true; // la libera artOwner, non lo smontaggio dell'interno
  CACHE.set(key, t);
  return t;
}

/* =====================================================================
   Colori
   ===================================================================== */
const rgb = (c) => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const css = (c, k = 1, a = 1) => { const [r, g, b] = rgb(c), f = (v) => Math.max(0, Math.min(255, Math.round(k > 1 ? v + (255 - v) * (k - 1) : v * k))); return `rgba(${f(r)},${f(g)},${f(b)},${a})`; };
const pick = (rnd, l) => l[Math.floor(rnd() * l.length)];

/** Santi e figure (vesti, attributi): abbastanza diversi da riempire vetrate, nicchie e cupole. */
export const FIGURES = [
  { robe: '#2f5fb0', mantle: '#c23628', attr: 'book', hair: 'long', hairColor: '#5a3a22', beard: 1 },
  { robe: '#3462a8', mantle: '#dba63a', attr: 'keys', hair: 'short', hairColor: '#d9d5cc', beard: 1 },
  { robe: '#2f7d4c', mantle: '#b52c2a', attr: 'sword', hair: 'bald', hairColor: '#3a2a1c', beard: 2 },
  { robe: '#e9dfc8', mantle: '#3d6fc4', attr: 'child', head: 'veil', hair: 'none', female: 1 },
  { robe: '#efe6d4', mantle: '#b8323a', attr: 'crook', head: 'mitre', hair: 'short', hairColor: '#e2ded6', beard: 1 },
  { robe: '#b03545', mantle: '#2c7d58', attr: 'palm', head: 'crown', hair: 'long', hairColor: '#9a6a34', female: 1 },
  { robe: '#8a5f34', mantle: '#a3392c', attr: 'staff', hair: 'long', hairColor: '#4a2e1a', beard: 2 },
  { robe: '#7a5636', mantle: null, attr: 'lily', hair: 'tonsure', hairColor: '#5a3b22', pose: 'pray' },
  { robe: '#f1ead9', mantle: '#d8a842', attr: 'scroll', wings: '#e9eef2', hair: 'long', hairColor: '#c99a4a' },
  { robe: '#6d3f92', mantle: '#d79a34', attr: 'scroll', head: 'crown', hair: 'long', hairColor: '#8b8a86', beard: 2 },
  { robe: '#d9c27a', mantle: '#7a2f5e', attr: 'palm', hair: 'long', hairColor: '#6b4526', female: 1 },
  { robe: '#2b6f8a', mantle: '#c9552e', attr: 'book', hair: 'short', hairColor: '#2c2019', beard: 1 },
];

/* =====================================================================
   Figure
   ===================================================================== */
/** Figura in piedi: x = centro, y = piedi, s = altezza in pixel (aureola esclusa); o = FIGURES + { style, flip, sx }. */
export function figure(g, x, y, s, o = {}) {
  const u = s / 100, f = o.flip ? -1 : 1, kx = o.sx || 1, st = o.style || 'mosaic';
  const X = (v) => x + v * u * f * kx, Y = (v) => y - v * u;
  const line = st === 'paint' ? null : st === 'glass' ? '#0d0b0b' : '#3a2416', lw = (st === 'glass' ? 1.35 : 0.75) * u;
  const trace = (pts) => {
    g.beginPath();
    pts.forEach((p, i) => { if (p.length === 4) g.quadraticCurveTo(X(p[0]), Y(p[1]), X(p[2]), Y(p[3])); else if (i) g.lineTo(X(p[0]), Y(p[1])); else g.moveTo(X(p[0]), Y(p[1])); });
  };
  const paint = (c) => {
    if (st === 'mosaic') return css(c);
    const gr = g.createLinearGradient(X(-18), Y(80), X(20), Y(10));
    if (st === 'glass') { gr.addColorStop(0, css(c, 1.12)); gr.addColorStop(0.5, css(c, 1)); gr.addColorStop(1, css(c, 0.72)); }
    else { gr.addColorStop(0, css(c, 1.18)); gr.addColorStop(0.45, css(c, 0.92)); gr.addColorStop(1, css(c, 0.34)); }
    return gr;
  };
  const shape = (pts, c, k = 1) => {
    trace(pts); g.closePath();
    g.fillStyle = k === 1 ? paint(c) : css(c, k);
    g.fill();
    if (line) { g.strokeStyle = line; g.lineWidth = lw; g.lineJoin = 'round'; g.stroke(); }
  };
  const fold = (list, c, k, w = 0.8) => { g.strokeStyle = css(c, k, st === 'paint' ? 0.55 : 0.8); g.lineWidth = w * u; g.lineCap = 'round'; for (const p of list) { trace(p); g.stroke(); } };
  const disc = (cx, cy, r, c, ring = true) => { g.beginPath(); g.ellipse(X(cx), Y(cy), r * u * kx, r * u, 0, 0, TAU); g.fillStyle = c; g.fill(); if (ring && line) { g.strokeStyle = line; g.lineWidth = lw; g.stroke(); } };
  const skin = o.skin || '#e8c39c', gold = '#e8b53c', M = o.mantle, R = o.robe, hc = o.hairColor || '#5a3a22';

  if (o.wings) for (const e of [-1, 1]) {
    shape([[e * 5, 76], [e * 24, 104, e * 33, 82], [e * 38, 50, e * 25, 20], [e * 22, 44, e * 9, 58]], o.wings);
    fold([0, 1, 2, 3].map((k) => [[e * (10 + k * 5), 76 + k * 3], [e * (16 + k * 5), 56, e * (18 + k * 2), 34 + k * 3]]), o.wings, 0.6, 0.7);
  }
  if (o.halo !== false) {
    disc(0, 90, 12, st === 'paint' ? 'rgba(255,214,110,0.35)' : st === 'glass' ? css(gold, 1.25) : css('#f3cf62'), st !== 'paint');
    g.strokeStyle = st === 'glass' ? css('#c4262c') : css('#b8862a'); g.lineWidth = 0.9 * u; g.beginPath(); g.ellipse(X(0), Y(90), 10.4 * u * kx, 10.4 * u, 0, 0, TAU); g.stroke();
  }
  // Manto dietro, veste con le pieghe
  if (M) shape([[-11, 80], [-21, 62, -20, 36], [-22, 14, -19, 3], [19, 3], [22, 14, 20, 36], [21, 62, 11, 80]], M, 0.62);
  for (const e of [-1, 1]) { g.beginPath(); g.ellipse(X(e * 5), Y(1.4), 3.6 * u * kx, 1.7 * u, 0, 0, TAU); g.fillStyle = css(skin, 0.8); g.fill(); }
  shape([[-8, 81], [-13, 62, -10, 46], [-14, 20, -13.5, 2], [0, -1, 13.5, 2], [14, 20, 10, 46], [13, 62, 8, 81]], R);
  fold([-2, -1, 0, 1, 2].map((k) => [[k * 2.2, 48 - Math.abs(k)], [k * 3.4, 26, k * 5, 4]]), R, 0.55);
  fold([-1.5, 0.6, 1.7].map((k) => [[k * 2.2, 46], [k * 3.6, 24, k * 5.2, 6]]), R, 1.45, 0.6);
  if (M) {
    shape([[4, 81], [6, 72, 8, 62], [13, 46, 12.5, 28], [13, 14, 15, 4], [20, 5], [22, 32, 18, 54], [17, 72, 10, 80]], M);
    shape([[-9, 81], [-16, 72, -15.5, 56], [-19, 28, -17.5, 4], [-10.5, 2.5], [-9, 28, -6, 45], [4, 41, 13, 47], [15.5, 52, 13, 58], [4, 57, -1.5, 66], [-4, 74, -4, 81]], M);
    fold([[[-12, 74], [-12.5, 48, -14.5, 8]], [[-9, 62], [-9, 40, -12.4, 7]], [[-5, 48], [3, 44, 12.4, 50]], [[-3, 54], [4, 49, 12.4, 54]], [[16, 62], [17, 36, 17.6, 8]]], M, 0.52);
    fold([[[-10.5, 70], [-11, 44, -13, 12]], [[-4, 51], [4, 46.5, 12.4, 52]]], M, 1.4, 0.55);
  } else fold([[[-9.6, 47], [0, 44, 9.6, 47]]], '#e9dfc6', 1, 1.6); // cordone del saio
  // Braccia
  const pray = o.pose === 'pray';
  if (pray) {
    shape([[-9, 76], [-18, 66, -12, 56], [-2, 60], [-3, 66]], R); shape([[9, 76], [18, 66, 12, 56], [2, 60], [3, 66]], R);
    shape([[-1.9, 58], [-1.8, 68], [0, 71.5], [1.8, 68], [1.9, 58]], skin);
  } else {
    shape([[-9, 77], [-19, 70, -18, 57], [-14, 53.5], [-10.5, 61], [-7, 66]], M || R);
    shape([[-16.6, 60], [-17, 65], [-15.8, 71.6], [-14.5, 71.8], [-14.2, 67], [-13.4, 71], [-12.2, 70.6], [-12.4, 62], [-14, 58.8]], skin);
    shape([[9, 77], [18, 66, 15.5, 54], [8, 51.5], [6, 57], [9, 62], [7, 68]], M || R);
  }
  // Attributo
  const A = (pts, c) => shape(pts, c), G = (list, w) => { g.strokeStyle = css(st === 'paint' ? '#c79a3a' : gold); g.lineCap = 'round'; for (const p of list) { g.lineWidth = w * u; trace(p); g.stroke(); } };
  switch (o.attr) {
    case 'book': A([[3, 53], [2.4, 66], [11, 67.4], [11.8, 54.4]], '#8c1f26'); G([[[4.4, 55], [4, 64.4], [9.8, 65.4], [10.4, 56], [4.4, 55]], [[7.2, 57.6], [7, 63]], [[5.4, 60.6], [9, 61]]], 0.6); break;
    case 'scroll': A([[4, 38], [3.4, 64], [10, 66], [11, 40]], '#f4ecd6'); fold([0, 1, 2, 3, 4].map((k) => [[5, 60 - k * 4.4], [9.4, 61 - k * 4.4]]), '#5a4632', 1, 0.5); break;
    case 'keys': G([[[8, 50], [12.4, 68]], [[12, 50], [7.4, 68]], [[11, 66.4], [14, 65.4]], [[8.8, 66.4], [5.8, 65.4]]], 1.4); for (const k of [7.6, 12.4]) { g.beginPath(); g.arc(X(k), Y(48.4), 1.9 * u, 0, TAU); g.lineWidth = 1.1 * u; g.stroke(); } break;
    case 'sword': A([[12.6, 58], [12.9, 6], [14, 2], [15.1, 6], [15.4, 58]], '#cfd8de'); G([[[9.6, 58.6], [18.4, 58.6]], [[14, 59], [14, 68]]], 1.7); break;
    case 'palm': G([[[8, 48], [13, 70, 19, 90]]], 0.9); fold([0, 1, 2, 3, 4, 5].flatMap((k) => { const px = 10 + k * 1.6, py = 58 + k * 5.4; return [[[px, py], [px - 5, py + 6]], [[px, py], [px + 6, py + 3]]]; }), '#3f8a45', 1.1, 1.5); break;
    case 'staff': G([[[17, 0], [17, 96]], [[13.4, 90], [20.6, 90]]], 1.3); break;
    case 'crook': G([[[17, 0], [17, 86]], [[17, 86], [17, 99, 23, 97]], [[23, 97], [27, 92, 22, 90]]], 1.5); break;
    case 'lily': fold([[[6, 46], [10, 66, 11, 82]]], '#3f8a45', 1, 1.1); for (const [a, b] of [[11, 84], [7.6, 79], [14, 78]]) A([[a, b - 3], [a - 3.2, b + 2], [a, b + 0.8], [a, b + 3.6], [a + 0.6, b + 0.8], [a + 3.2, b + 2]], '#fbf8ee'); break;
    case 'child': disc(7.5, 73.5, 5.4, st === 'paint' ? 'rgba(255,214,110,0.35)' : css('#f3cf62')); A([[3, 52], [3.4, 68], [11.4, 68], [13.4, 52], [8, 49]], '#e3b24a'); disc(7.5, 72.6, 3.3, css(skin)); g.beginPath(); g.ellipse(X(7.5), Y(74.4), 3.4 * u, 2.2 * u, 0, Math.PI, TAU); g.fillStyle = css('#b98242'); g.fill(); break;
    default:
  }
  // Collo, capelli, viso
  shape([[-2.4, 78], [-2.2, 86], [2.2, 86], [2.4, 78]], skin, 0.82);
  if (o.hair === 'long') shape([[-5, 78.5], [-8.4, 84, -6.6, 93], [-5, 99.4, 0, 99.4], [5, 99.4, 6.6, 93], [8.4, 84, 5, 78.5]], hc);
  else if (o.hair !== 'none') shape([[-5, 87], [-6.6, 97, 0, 98.8], [6.6, 97, 5, 87]], hc);
  shape([[-4.7, 91], [-4.8, 84.4, 0, 82.4], [4.8, 84.4, 4.7, 91], [4.6, 97.4, 0, 97.4], [-4.6, 97.4, -4.7, 91]], skin);
  if (o.hair === 'short' || o.hair === 'long') shape([[-5, 91], [-6, 99.6, 0, 99.4], [6, 99.6, 5, 91], [4, 95.6, 0, 95.8], [-4, 95.6, -5, 91]], hc);
  if (o.hair === 'tonsure' || o.hair === 'bald') for (const e of [-1, 1]) shape([[e * 4.4, 95], [e * 6.4, 91, e * 4.7, 87.4], [e * 4.2, 91]], hc);
  if (o.beard) shape([[-4.7, 90], [-5.4, 83, -1.6, o.beard > 1 ? 74 : 79.6], [0, o.beard > 1 ? 72 : 78, 1.6, o.beard > 1 ? 74 : 79.6], [5.4, 83, 4.7, 90], [3.4, 86.6, 0, 87.2], [-3.4, 86.6, -4.7, 90]], hc);
  if (o.head === 'veil') { shape([[-9, 77], [-9.6, 96, -4, 100], [0, 102, 4, 100], [9.6, 96, 9, 77], [5, 80], [6, 94, 0, 96.8], [-6, 94, -5, 80]], M || '#3d6fc4'); }
  if (o.head === 'crown') shape([[-5, 95.6], [-6.4, 102.6], [-3, 99.6], [0, 104], [3, 99.6], [6.4, 102.6], [5, 95.6], [0, 97.2, -5, 95.6]], gold);
  if (o.head === 'mitre') { shape([[-5, 95], [-6.4, 103, 0, 110], [6.4, 103, 5, 95], [0, 96.8, -5, 95]], '#f3ead2'); G([[[0, 97], [0, 108]], [[-5, 96.4], [0, 98, 5, 96.4]]], 1.2); }
  // Tratti del viso
  const ink = st === 'paint' ? 'rgba(50,28,18,0.75)' : '#2a1a12';
  g.strokeStyle = ink; g.lineCap = 'round'; g.lineWidth = 0.62 * u;
  for (const e of [-1, 1]) { trace([[e * 1.1, 91.4], [e * 2, 92.3, e * 3.1, 91.3]]); g.stroke(); trace([[e * 1, 93.2], [e * 2.2, 94.2, e * 3.5, 93]]); g.stroke(); g.beginPath(); g.arc(X(e * 2.1), Y(91.2), 0.62 * u, 0, TAU); g.fillStyle = ink; g.fill(); }
  trace([[0.3, 92], [-0.7, 88.6], [0.5, 88.3]]); g.stroke();
  g.strokeStyle = css('#a14a3c'); trace([[-1.3, 86.3], [0, 85.8, 1.3, 86.3]]); g.stroke();
}

/** Mezzo busto grande (Pantocratore, Madre di Dio, icone): x centro, y base, s altezza; o = { veil, book, child, robe, mantle, … }. */
export function bust(g, x, y, s, o = {}) {
  const u = s / 100, X = (v) => x + v * u, Y = (v) => y - v * u;
  const line = '#3a2012', skin = o.skin || '#e2b98a', R = o.robe || '#8e2f2b', M = o.mantle || '#27508f', hc = o.hairColor || '#5b3820', gold = '#efc050';
  const trace = (pts) => { g.beginPath(); pts.forEach((p, i) => { if (p.length === 4) g.quadraticCurveTo(X(p[0]), Y(p[1]), X(p[2]), Y(p[3])); else if (i) g.lineTo(X(p[0]), Y(p[1])); else g.moveTo(X(p[0]), Y(p[1])); }); };
  const shape = (pts, c, k = 1, w = 0.8) => { trace(pts); g.closePath(); g.fillStyle = css(c, k); g.fill(); if (w) { g.strokeStyle = line; g.lineWidth = w * u; g.lineJoin = 'round'; g.stroke(); } };
  const run = (list, c, k, w) => { g.strokeStyle = css(c, k); g.lineWidth = w * u; g.lineCap = 'round'; for (const p of list) { trace(p); g.stroke(); } };
  // Aureola (con la croce per Cristo)
  g.beginPath(); g.arc(X(0), Y(74), 28 * u, 0, TAU); g.fillStyle = css('#f7d877'); g.fill(); g.strokeStyle = css('#a02a22'); g.lineWidth = 1.5 * u; g.stroke();
  g.beginPath(); g.arc(X(0), Y(74), 25.6 * u, 0, TAU); g.strokeStyle = css('#b98a2a'); g.lineWidth = 0.7 * u; g.stroke();
  if (!o.veil && !o.plain) for (const [a, b, c, d] of [[-3.6, 86, 3.6, 101], [-27, 70, -12, 78], [12, 70, 27, 78]]) { g.fillStyle = css('#c03a2c'); g.fillRect(X(a), Y(d), (c - a) * u, (d - b) * u); g.strokeStyle = css('#ffe9a8'); g.lineWidth = 0.7 * u; g.strokeRect(X(a), Y(d), (c - a) * u, (d - b) * u); }
  // Manto e tunica
  shape([[-47, 0], [-48, 26, -30, 38], [-18, 46, -9, 49], [9, 49], [18, 46, 30, 38], [48, 26, 47, 0]], M);
  shape([[-19, 0], [-22, 30, -9, 50], [0, 41, 9, 50], [22, 30, 17, 0]], R);
  if (!o.veil) { shape([[-20, 41], [-14, 44.6], [-17, 20, -19, 0], [-27, 0], [-24, 24, -20, 41]], '#d9a23a'); }
  run([[[-34, 34], [-40, 18, -39, 2]], [[-29, 37], [-33, 20, -31, 2]], [[31, 36], [37, 20, 36, 2]], [[24, 40], [28, 22, 26, 2]], [[38, 28], [42, 16, 42, 2]]], M, 0.55, 1.2);
  run([[[-31, 35], [-36, 18, -35, 3]], [[28, 38], [33, 22, 31, 3]]], M, 1.35, 0.9);
  run([[[-6, 42], [-9, 22, -8, 2]], [[0, 40], [1, 22, 0, 2]], [[6, 42], [10, 22, 9, 2]]], R, 0.6, 1.1);
  run([[[-3, 40], [-4, 22, -4, 3]], [[4, 41], [6, 24, 5, 3]]], R, 1.35, 0.8);
  shape([[-6.4, 45], [-6, 60], [6, 60], [6.4, 45], [0, 41, -6.4, 45]], skin, 0.78);
  if (o.veil) shape([[-24, 38], [-23, 70, -15, 86], [-8, 98, 0, 98], [8, 98, 15, 86], [23, 70, 24, 38], [12, 50], [13.4, 68, 10.6, 78], [7, 89, 0, 89], [-7, 89, -10.6, 78], [-13.4, 68, -12, 50]], M);
  else shape([[-10, 47], [-18, 56, -15.6, 74], [-14, 95, 0, 95.4], [14, 95, 15.6, 74], [18, 56, 10, 47], [6, 56], [-6, 56]], hc);
  // Viso
  shape([[-9.8, 74], [-9.8, 62, -4.8, 56], [0, 52, 4.8, 56], [9.8, 62, 9.8, 74], [9.4, 88.4, 0, 88.6], [-9.4, 88.4, -9.8, 74]], skin);
  g.save(); trace([[2, 88], [9.8, 88, 9.6, 72], [9.4, 61, 4, 55.4], [8, 66, 6.4, 74], [6, 82, 2, 88]]); g.closePath(); g.fillStyle = css(skin, 0.74, 0.55); g.fill(); g.restore();
  if (!o.veil) {
    shape([[0, 90.4], [-11.6, 91, -11.4, 72], [-10, 80, -5, 83.6], [-2, 85.4, 0, 87], [2, 85.4, 5, 83.6], [10, 80, 11.4, 72], [11.6, 91, 0, 90.4]], hc);
    shape([[-9.6, 69], [-10.4, 55, -3, 48.6], [0, 46, 3, 48.6], [10.4, 55, 9.6, 69], [7.4, 61.6, 3.6, 62.6], [0, 64.4, -3.6, 62.6], [-7.4, 61.6, -9.6, 69]], hc);
    run([[[-3, 58], [-3, 53, -1, 49.6]], [[0, 58], [0, 48.6]], [[3, 58], [3, 53, 1, 49.6]], [[-12.6, 74], [-14, 60, -10.4, 50]], [[12.6, 74], [14, 60, 10.4, 50]]], hc, 1.35, 0.6);
  } else {
    run([[[-12, 50], [-13.4, 68, -10.6, 78]], [[-10.6, 78], [-7, 89, 0, 89]], [[0, 89], [7, 89, 10.6, 78]], [[10.6, 78], [13.4, 68, 12, 50]]], gold, 1, 1.3);
    run([[[-2.4, 93], [2.4, 93]], [[0, 90.6], [0, 95.4]], [[24, 30], [28.6, 30]], [[26.3, 27.6], [26.3, 32.4]]], gold, 1.1, 1);
  }
  for (const e of [-1, 1]) {
    shape([[e * 1.9, 72.8], [e * 4.8, 75.6, e * 7.6, 72.8], [e * 4.8, 71, e * 1.9, 72.8]], '#f6efe0', 1, 0.5);
    g.beginPath(); g.arc(X(e * 4.6), Y(73.2), 1.35 * u, 0, TAU); g.fillStyle = '#2a170d'; g.fill();
    run([[[e * 1.7, 73.6], [e * 4.8, 76.6, e * 7.9, 73.2]]], '#2a170d', 1, 0.8);
    run([[[e * 1.7, 77], [e * 5, 80, e * 8.6, 76.6]]], hc, 0.75, 1.1);
    run([[[e * 2.6, 70.2], [e * 5, 69.4, e * 7, 70.8]]], skin, 0.62, 0.6);
  }
  run([[[-1.2, 77], [-1.5, 70], [-2, 67.4]], [[-2, 67.4], [0, 65.6, 2, 67.4]], [[1.2, 76], [1.3, 70]]], skin, 0.5, 0.75);
  run([[[-2.6, 61.4], [0, 60.4, 2.6, 61.4]]], '#a8483a', 1, 1.1);
  if (!o.veil) run([[[0, 64.2], [-3, 64, -5.4, 60.6]], [[0, 64.2], [3, 64, 5.4, 60.6]]], hc, 0.8, 1.2);
  // Mano benedicente e libro, oppure il Bambino
  if (o.child) {
    g.beginPath(); g.arc(X(22), Y(46), 12.6 * u, 0, TAU); g.fillStyle = css('#f7d877'); g.fill(); g.strokeStyle = css('#a02a22'); g.lineWidth = 0.9 * u; g.stroke();
    shape([[8, 6], [10, 30, 17, 36], [27, 37, 33, 28], [39, 14, 36, 4], [22, 0]], '#e0a838');
    run([[[16, 32], [14, 18, 15, 6]], [[24, 34], [24, 18, 26, 4]], [[31, 28], [33, 16, 32, 5]]], '#e0a838', 0.62, 0.9);
    shape([[15.4, 46], [15.2, 38, 22, 35.4], [28.8, 38, 28.6, 46], [28.6, 54, 22, 54], [15.4, 54, 15.4, 46]], skin);
    shape([[15, 47], [15, 56.6, 22, 56.6], [29, 56.6, 29, 47], [27, 51.6, 22, 51.6], [17, 51.6, 15, 47]], hc, 1.15);
    for (const e of [-1, 1]) { g.beginPath(); g.arc(X(22 + e * 2.6), Y(45.6), 0.85 * u, 0, TAU); g.fillStyle = '#2a170d'; g.fill(); }
    run([[[22, 46], [21.4, 42.8], [22.6, 42.6]], [[20.4, 40.4], [22, 39.8, 23.6, 40.4]]], '#8a4a34', 1, 0.6);
    shape([[-20, 14], [-12, 20, -2, 18], [6, 17], [8, 12], [-4, 11], [-14, 8]], skin); // mano della Madre
  } else {
    shape([[-36, 8], [-36, 24, -29, 30], [-19, 30], [-17, 18, -20, 6]], M, 0.82);
    shape([[-29, 27], [-30, 37], [-28.4, 41], [-29.4, 54], [-26.9, 54.6], [-25.7, 42.6], [-25.2, 56.4], [-22.6, 56.2], [-22.2, 42], [-18.4, 40.6], [-17.8, 34], [-19, 27]], skin);
    run([[[-25.6, 42], [-25, 36]], [[-21.6, 40], [-21.2, 35]], [[-28, 40], [-22, 36, -18.4, 38]]], skin, 0.55, 0.7);
    if (o.book !== false) {
      shape([[11, 8], [12, 36], [39, 33], [37, 5]], '#7e1f22');
      shape([[13.4, 10], [14.2, 34], [24.8, 32.8], [24, 8.8]], '#f7edd2'); shape([[25.2, 8.6], [26, 32.6], [36.6, 31.4], [35.2, 7.4]], '#f7edd2');
      g.save(); g.translate(X(14.8), Y(30.4)); g.rotate(0.09); g.fillStyle = '#5a2418'; g.font = `700 ${3.7 * u}px "Times New Roman", serif`; g.textBaseline = 'top';
      ['EGO', 'SVM', 'LVX'].forEach((t, i) => g.fillText(t, 0.6 * u, i * 6.4 * u));
      ['MVN', 'DI', '✠'].forEach((t, i) => g.fillText(t, 12 * u, i * 6.4 * u));
      g.restore();
      shape([[30, 1], [33, 9], [38, 12], [41, 8], [39, 1]], skin);
    }
  }
}

/* =====================================================================
   Finiture: tessere del mosaico, patina della pittura
   ===================================================================== */
/** Riduce il disegno a tessere: ogni cella prende il colore del centro con piccole differenze di tono. */
export function tessera(g, w, h, cell, rnd, grout = 'rgb(70,52,34)') {
  const src = g.getImageData(0, 0, w, h).data;
  g.fillStyle = grout; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += cell) {
    const off = (Math.floor(y / cell) % 2) * cell * 0.5;
    for (let x = -off; x < w; x += cell) {
      const px = Math.max(0, Math.min(w - 1, Math.round(x + cell / 2))), py = Math.min(h - 1, Math.round(y + cell / 2)), i = (py * w + px) * 4;
      const r = src[i], gr = src[i + 1], b = src[i + 2], goldish = r > 150 && gr > 100 && b < 120 ? 0.42 : 0.2, k = 1 + (rnd() - 0.5) * goldish;
      g.fillStyle = `rgb(${Math.min(255, (r * k) | 0)},${Math.min(255, (gr * k) | 0)},${Math.min(255, (b * k) | 0)})`;
      g.fillRect(x + rnd() * 0.5, y + rnd() * 0.5, cell - 1, cell - 1);
    }
  }
}

function patina(g, w, h, rnd, k = 1) {
  g.globalAlpha = 0.05 * k;
  for (let i = 0; i < (w * h) / 900; i++) { g.fillStyle = rnd() < 0.55 ? '#4a3420' : '#fff4dc'; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 3); }
  g.globalAlpha = 1;
}

const cloudBank = (g, x, y, r, rnd, c = '#f7e9cf', n = 9) => {
  for (let i = 0; i < n; i++) {
    const cx = x + (rnd() - 0.5) * r * 2.4, cy = y + (rnd() - 0.4) * r * 0.55, q = r * (0.35 + rnd() * 0.4), gr = g.createRadialGradient(cx - q * 0.25, cy - q * 0.35, q * 0.1, cx, cy, q);
    gr.addColorStop(0, css(c, 1.25, 0.95)); gr.addColorStop(0.7, css(c, 0.92, 0.75)); gr.addColorStop(1, css(c, 0.8, 0));
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, q, 0, TAU); g.fill();
  }
};

/* =====================================================================
   Vetrate
   ===================================================================== */
const BLUES = ['#1a3fae', '#2458cf', '#15308c', '#2f72e6', '#1c4cc0'], REDS = ['#b5121f', '#d5202f', '#920f1a'], GREENS = ['#1c7d48', '#2fa060'], GOLDS = ['#f2b530', '#ffd45c', '#e59c22'];

function lancetPath(g, x, y, w, h) {
  const R = w * 0.95, o = R - w / 2, rise = Math.sqrt(R * R - o * o);
  g.beginPath();
  g.moveTo(x, y + h); g.lineTo(x, y + rise);
  g.arc(x + R, y + rise, R, Math.PI, Math.PI + Math.acos(o / R), false);
  g.arc(x + w - R, y + rise, R, -Math.acos(o / R), 0, false);
  g.lineTo(x + w, y + h); g.closePath();
}

/** Una luce della vetrata: fondo a losanghe, bordo di tessere, medaglioni e santi sotto baldacchini. */
function lancet(g, x, y, w, h, rnd, k) {
  g.save();
  lancetPath(g, x, y, w, h); g.clip();
  const ground = k % 3 === 2 ? REDS : BLUES, d = w / 4.4, lead = Math.max(1, w * 0.012);
  g.fillStyle = ground[0]; g.fillRect(x, y, w, h);
  for (let j = -1; j < h / (d * 0.72) + 1; j++) for (let i = -1; i < 6; i++) {
    const cx = x + (i + (j % 2 ? 0.5 : 0)) * d, cy = y + j * d * 0.72;
    g.beginPath(); g.moveTo(cx, cy - d * 0.72); g.lineTo(cx + d / 2, cy); g.lineTo(cx, cy + d * 0.72); g.lineTo(cx - d / 2, cy); g.closePath();
    g.fillStyle = css(pick(rnd, ground), 0.8 + rnd() * 0.45); g.fill(); g.strokeStyle = '#090808'; g.lineWidth = lead; g.stroke();
    g.beginPath(); g.arc(cx, cy, d * 0.11, 0, TAU); g.fillStyle = css(pick(rnd, k % 3 === 2 ? GOLDS : REDS)); g.fill();
  }
  // Bordo
  const b = w * 0.105;
  for (const e of [0, 1]) {
    const bx = e ? x + w - b : x;
    for (let q = y, i = 0; q < y + h; q += b * 1.5, i++) {
      g.fillStyle = css([GOLDS[1], REDS[1], '#e8f1ec', GREENS[1]][i % 4], 0.9 + rnd() * 0.2); g.fillRect(bx, q, b, b * 1.5);
      g.strokeStyle = '#090808'; g.lineWidth = lead; g.strokeRect(bx, q, b, b * 1.5);
    }
  }
  // Riquadri dal basso: santo sotto il baldacchino, medaglione con la scena, …
  const cx = x + w / 2, iw = w - b * 2.6;
  let q = y + h - w * 0.12, i = k;
  while (q - y > w * 1.45) {
    if (i % 2 === 0 && q - y > w * 2.5) {
      const ph = w * 2.25, top = q - ph;
      g.fillStyle = css(k % 3 === 2 ? '#1d4ec6' : '#a3141f'); g.fillRect(cx - iw / 2, top + ph * 0.12, iw, ph * 0.84); g.strokeStyle = '#090808'; g.lineWidth = lead * 1.8; g.strokeRect(cx - iw / 2, top + ph * 0.12, iw, ph * 0.84);
      figure(g, cx, q - ph * 0.1, ph * 0.72, { ...FIGURES[(i * 5 + k * 3) % FIGURES.length], style: 'glass', flip: k % 2 === 1 });
      g.fillStyle = css(GOLDS[1]); // baldacchino: ghimberga con le guglie
      g.beginPath(); g.moveTo(cx - iw / 2, top + ph * 0.2); g.lineTo(cx - iw * 0.28, top + ph * 0.115); g.lineTo(cx, top - ph * 0.02); g.lineTo(cx + iw * 0.28, top + ph * 0.115); g.lineTo(cx + iw / 2, top + ph * 0.2); g.quadraticCurveTo(cx, top + ph * 0.02, cx - iw / 2, top + ph * 0.2); g.fill(); g.stroke();
      for (const e of [-1, 1]) { g.beginPath(); g.moveTo(cx + e * iw * 0.42 - iw * 0.05, top + ph * 0.19); g.lineTo(cx + e * iw * 0.42, top + ph * 0.02); g.lineTo(cx + e * iw * 0.42 + iw * 0.05, top + ph * 0.19); g.closePath(); g.fillStyle = '#eef4ee'; g.fill(); g.stroke(); }
      g.fillStyle = css(GOLDS[0]); g.fillRect(cx - iw / 2, q - ph * 0.09, iw, ph * 0.055); g.strokeRect(cx - iw / 2, q - ph * 0.09, iw, ph * 0.055);
      q = top - w * 0.05;
    } else {
      const r = iw * 0.52, cy = q - r * 1.08;
      g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fillStyle = css(REDS[1]); g.fill(); g.strokeStyle = '#090808'; g.lineWidth = lead * 1.8; g.stroke();
      for (let a = 0; a < 16; a++) { g.beginPath(); g.arc(cx + Math.cos((a / 16) * TAU) * r * 0.91, cy + Math.sin((a / 16) * TAU) * r * 0.91, r * 0.055, 0, TAU); g.fillStyle = '#f4f7ee'; g.fill(); }
      g.beginPath(); g.arc(cx, cy, r * 0.82, 0, TAU); g.fillStyle = css(i % 4 === 1 ? '#2c6fe2' : '#1f8a55'); g.fill(); g.stroke();
      g.save(); g.clip();
      const F = FIGURES[(i * 7 + k * 2) % FIGURES.length], H = FIGURES[(i * 3 + k + 5) % FIGURES.length];
      figure(g, cx - r * 0.36, cy + r * 0.78, r * 1.3, { ...F, style: 'glass' }); figure(g, cx + r * 0.38, cy + r * 0.8, r * 1.2, { ...H, style: 'glass', flip: true });
      g.fillStyle = css(GOLDS[0]); g.fillRect(cx - r, cy + r * 0.72, r * 2, r * 0.3);
      g.restore();
      q = cy - r - w * 0.1;
    }
    i++;
  }
  // Barre di ferro e velature del vetro soffiato
  g.strokeStyle = 'rgba(6,5,5,0.8)'; g.lineWidth = lead * 1.3;
  for (let v = y + w * 0.7; v < y + h; v += w * 0.72) { g.beginPath(); g.moveTo(x, v); g.lineTo(x + w, v); g.stroke(); }
  for (let n = 0; n < 26; n++) { const vx = x + rnd() * w, vy = y + rnd() * h, r = w * (0.1 + rnd() * 0.35), gr = g.createRadialGradient(vx, vy, 0, vx, vy, r); const l = rnd() < 0.5; gr.addColorStop(0, l ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.26)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(vx - r, vy - r, r * 2, r * 2); }
  g.restore();
}

/** Finestrone gotico a più luci con il traforo in alto (la pietra resta nera: è in controluce). */
export function stainedWindow(g, w, h, rnd, { lights = 3, k = 0 } = {}) {
  g.fillStyle = '#060505'; g.fillRect(0, 0, w, h);
  const m = w * 0.034, lw = (w - m * (lights + 1)) / lights, yL = Math.min(h * 0.36, w * 0.84);
  for (let i = 0; i < lights; i++) { const dy = lights > 2 && i > 0 && i < lights - 1 ? -w * 0.1 : 0; lancet(g, m + i * (lw + m), yL + dy, lw, h - yL - dy - m, rnd, i + k); }
  // Traforo: tondi quadrilobati e gocce
  const foil = (x, y, r, n, c) => {
    g.save(); g.beginPath();
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU - Math.PI / 2; g.moveTo(x + Math.cos(a) * r * 0.5 + r * 0.46, y + Math.sin(a) * r * 0.5); g.arc(x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, r * 0.46, 0, TAU); }
    g.fillStyle = css(c); g.fill(); g.restore();
    g.beginPath(); g.arc(x, y, r * 0.36, 0, TAU); g.fillStyle = css(pick(rnd, GOLDS)); g.fill(); g.strokeStyle = '#060505'; g.lineWidth = r * 0.07; g.stroke();
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU - Math.PI / 2; g.beginPath(); g.arc(x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62, r * 0.13, 0, TAU); g.fillStyle = css(pick(rnd, c === REDS[1] ? BLUES : REDS)); g.fill(); g.stroke(); }
  };
  foil(w / 2, yL * 0.42, w * 0.2, 4, BLUES[1]);
  for (const e of [-1, 1]) foil(w / 2 + e * w * 0.235, yL * 0.79, w * 0.105, 3, REDS[1]);
  foil(w / 2, yL * 0.72 - (lights > 2 ? w * 0.02 : 0), w * 0.055, 3, GREENS[1]);
}

/** Rosone: rosetta centrale, dodici petali con figure, giro esterno di tondi. La pietra è nera (controluce). */
export function roseWindow(g, w, h, rnd) {
  g.fillStyle = '#060505'; g.fillRect(0, 0, w, h);
  const c = w / 2, R = w * 0.485, at = (a, r) => [c + Math.cos(a) * r, c + Math.sin(a) * r], n = 12;
  const glass = (x, y, r, col, dot) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, css(col, 1.3)); gr.addColorStop(1, css(col, 0.75)); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = gr; g.fill(); if (dot) { g.beginPath(); g.arc(x, y, r * 0.42, 0, TAU); g.fillStyle = css(dot); g.fill(); g.strokeStyle = '#060505'; g.lineWidth = r * 0.1; g.stroke(); } };
  for (let i = 0; i < n * 2; i++) { const [x, y] = at(((i + 0.5) / (n * 2)) * TAU, R * 0.91); glass(x, y, R * 0.085, pick(rnd, i % 2 ? REDS : BLUES), pick(rnd, GOLDS)); }
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    g.save(); g.translate(c, c); g.rotate(a + Math.PI / 2);
    g.beginPath(); g.moveTo(0, -R * 0.27); g.lineTo(R * 0.155, -R * 0.66); g.arc(0, -R * 0.66, R * 0.155, 0, Math.PI, true); g.closePath(); g.clip();
    g.fillStyle = css(i % 2 ? BLUES[1] : '#a5131f'); g.fillRect(-R, -R, R * 2, R);
    for (let j = 0; j < 9; j++) for (let q = -3; q <= 3; q++) { g.beginPath(); g.arc(q * R * 0.052 + (j % 2) * R * 0.026, -R * (0.28 + j * 0.062), R * 0.014, 0, TAU); g.fillStyle = css(i % 2 ? '#7fb0ff' : '#ffcf6a', 1, 0.8); g.fill(); }
    figure(g, 0, -R * 0.42, R * 0.33, { ...FIGURES[(i * 5) % FIGURES.length], style: 'glass' });
    g.fillStyle = css(GOLDS[1]); g.beginPath(); g.moveTo(0, -R * 0.29); g.lineTo(R * 0.09, -R * 0.42); g.lineTo(-R * 0.09, -R * 0.42); g.closePath(); g.fill();
    g.restore();
    const [x, y] = at(((i + 0.5) / n) * TAU, R * 0.44); glass(x, y, R * 0.05, pick(rnd, GREENS), '#f4f7ee');
  }
  glass(c, c, R * 0.24, BLUES[3]);
  for (let i = 0; i < n; i++) { const [x, y] = at((i / n) * TAU, R * 0.19); glass(x, y, R * 0.04, i % 2 ? REDS[1] : GOLDS[1]); }
  // Colomba al centro, tra i raggi
  g.save(); g.translate(c, c); const s = R * 0.13;
  for (let i = 0; i < 16; i++) { g.rotate(TAU / 16); g.fillStyle = 'rgba(255,236,150,0.85)'; g.beginPath(); g.moveTo(-s * 0.05, 0); g.lineTo(0, -s * 1.15); g.lineTo(s * 0.05, 0); g.fill(); }
  g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(0, 0.1 * s, s * 0.2, s * 0.46, 0, 0, TAU); g.fill();
  for (const e of [-1, 1]) { g.beginPath(); g.moveTo(0, -s * 0.1); g.quadraticCurveTo(e * s * 0.5, -s * 0.75, e * s * 0.95, -s * 0.3); g.quadraticCurveTo(e * s * 0.5, -s * 0.1, 0, s * 0.3); g.fill(); }
  g.beginPath(); g.arc(0, -s * 0.42, s * 0.13, 0, TAU); g.fill(); g.restore();
}

/** Vetro chiaro cattedrale: piccole lastre legate a piombo con un filetto colorato. tone: '#rrggbb' della luce. */
export function clearWindow(g, w, h, rnd, { tone = '#fff3d6', nx = 6, border = true, arch = 'round' } = {}) {
  g.fillStyle = '#0c0b0a'; g.fillRect(0, 0, w, h);
  const s = w / nx, ny = Math.ceil(h / (s * 1.35));
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const edge = border && (i === 0 || i === nx - 1 || j === ny - 1), k = 0.8 + rnd() * 0.32;
    g.fillStyle = edge ? css((i + j) % 2 ? '#e8b64a' : '#6fa3c9', k) : css(tone, k);
    g.fillRect(i * s + s * 0.045, j * s * 1.35 + s * 0.045, s * 0.91, s * 1.35 - s * 0.09);
  }
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0.16)'); gr.addColorStop(1, 'rgba(60,40,20,0.22)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  void arch;
}

/* =====================================================================
   Absidi, cupole e volte dipinte
   ===================================================================== */
/** Catino dell'abside (u = da un lato all'altro, v = dal basso alla cima). kind: 'mosaico' | 'affresco'. */
export function apseArt(g, w, h, rnd, { kind = 'mosaico', cell = 5, mother = false } = {}) {
  const gold = kind === 'mosaico', c = w / 2;
  if (gold) { g.fillStyle = '#d3a236'; g.fillRect(0, 0, w, h); } else {
    const sky = g.createLinearGradient(0, h, 0, 0); sky.addColorStop(0, '#e9cf9c'); sky.addColorStop(0.45, '#c9b8a0'); sky.addColorStop(1, '#6f8fb4'); g.fillStyle = sky; g.fillRect(0, 0, w, h);
    const gl = g.createRadialGradient(c, h * 0.5, 10, c, h * 0.5, w * 0.36); gl.addColorStop(0, 'rgba(255,240,180,0.95)'); gl.addColorStop(1, 'rgba(255,230,160,0)'); g.fillStyle = gl; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 16; i++) cloudBank(g, rnd() * w, h * (0.5 + rnd() * 0.42), w * 0.05, rnd);
  }
  // Prato con le palme ai bordi e il fiume (mosaico); schiere di santi ai lati
  if (gold) {
    g.fillStyle = '#3f7d3c'; g.fillRect(0, h * 0.9, w, h * 0.1); g.fillStyle = '#f2ecd6'; g.fillRect(0, h * 0.892, w, h * 0.012);
    for (let i = 0; i < 90; i++) { g.fillStyle = pick(rnd, ['#f5f1e2', '#c93a2c', '#f0c04a', '#6fb54e']); g.beginPath(); g.arc(rnd() * w, h * (0.915 + rnd() * 0.08), h * 0.006, 0, TAU); g.fill(); }
    for (let i = 0; i < 70; i++) { g.fillStyle = css('#f7dc84', 1, 0.8); const x = rnd() * w, y = h * rnd() * 0.8; g.beginPath(); for (let q = 0; q < 8; q++) { const a = (q / 8) * TAU, r = h * (q % 2 ? 0.004 : 0.011); g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.fill(); }
  }
  [0.09, 0.185, 0.28, 0.72, 0.815, 0.91].forEach((p, i) => figure(g, w * p, h * 0.92, h * 0.5, { ...FIGURES[[1, 6, 10, 2, 4, 5][i]], style: gold ? 'mosaic' : 'paint', flip: p > 0.5 }));
  bust(g, c, h * (gold ? 0.9 : 0.86), h * 0.72, mother ? { veil: 1, child: 1, mantle: gold ? '#6d1f2c' : '#27508f', robe: '#2c5a94' } : {});
  if (!gold) { cloudBank(g, c, h * 0.88, w * 0.12, rnd, '#fbeed4', 16); patina(g, w, h, rnd, 1.6); } else {
    g.fillStyle = css('#7a1c20'); g.fillRect(0, h * 0.95, w, h * 0.05);
    tessera(g, w, h, cell, rnd);
    g.fillStyle = css('#f4d77c'); g.font = `700 ${h * 0.04}px "Times New Roman", serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('✠  GLORIA · IN · EXCELSIS · DEO · ET · IN · TERRA · PAX · HOMINIBVS  ✠', c, h * 0.976);
  }
}

/** Cupola (u = giro, v = dal tamburo alla lanterna). kind: 'cielo' | 'mosaico' | 'giudizio' | 'costolata' | 'cassettoni' | 'maiolica'. */
export function domeArt(g, w, h, rnd, { kind = 'cielo', cell = 5 } = {}) {
  const ring = (n, y, s, st, off = 0) => { for (let i = 0; i < n; i++) { const lat = (1 - y / h) * (Math.PI / 2), sx = Math.min(2.6, 1 / Math.max(0.25, Math.cos(lat))) * 0.75, x = ((i + 0.5) / n) * w; figure(g, x, y, s, { ...FIGURES[(i * 5 + off) % FIGURES.length], style: st, sx, flip: i % 2 === 1 }); } };
  const text = (s, y, size, c, times) => { g.fillStyle = c; g.font = `700 ${size}px "Times New Roman", serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; for (let i = 0; i < times; i++) g.fillText(s, ((i + 0.5) / times) * w, y); };
  if (kind === 'mosaico') {
    g.fillStyle = '#d6a63a'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#7a1c20'; g.fillRect(0, h * 0.93, w, h * 0.07);
    ring(12, h * 0.9, h * 0.42, 'mosaic');
    g.fillStyle = '#2a4f92'; g.fillRect(0, h * 0.33, w, h * 0.05); for (let i = 0; i < 48; i++) { g.fillStyle = '#f7dc84'; g.beginPath(); g.arc(((i + 0.5) / 48) * w, h * 0.355, h * 0.014, 0, TAU); g.fill(); }
    for (let i = 0; i < 8; i++) { const x = ((i + 0.5) / 8) * w; for (const e of [-1, 1]) { g.fillStyle = css('#b8322a', 1.1); g.beginPath(); g.ellipse(x + e * w * 0.026, h * 0.2, w * 0.03, h * 0.07, e * 0.5, 0, TAU); g.fill(); } g.fillStyle = '#e9c39a'; g.beginPath(); g.ellipse(x, h * 0.2, w * 0.014, h * 0.038, 0, 0, TAU); g.fill(); }
    tessera(g, w, h, cell, rnd);
    text('СВЯТЪ · СВЯТЪ · СВЯТЪ · ГОСПОДЬ · САВАОѲЪ', h * 0.966, h * 0.05, '#f6dc8a', 3);
    return;
  }
  if (kind === 'cassettoni') {
    g.fillStyle = '#efe9dc'; g.fillRect(0, 0, w, h);
    const n = 28;
    for (let j = 0; j < 5; j++) { const y1 = h * (0.94 - j * 0.17), y0 = y1 - h * (0.145 - j * 0.008); for (let i = 0; i < n; i++) { const x0 = (i / n) * w + w / n * 0.13, x1 = ((i + 1) / n) * w - w / n * 0.13; for (let q = 0; q < 4; q++) { const t = q * w * 0.0021; g.fillStyle = css('#cfc6b4', 0.94 - q * 0.09); g.fillRect(x0 + t, y0 + t, x1 - x0 - t * 2, y1 - y0 - t * 2); g.fillStyle = css('#fffaf0', 1, 0.8); g.fillRect(x0 + t, y1 - t - 1.5, x1 - x0 - t * 2, 1.5); } g.fillStyle = '#c79a3a'; g.beginPath(); g.arc((x0 + x1) / 2, (y0 + y1) / 2, w * 0.0036, 0, TAU); g.fill(); } }
    patina(g, w, h, rnd, 0.6);
    return;
  }
  if (kind === 'maiolica') {
    // Decoro ottomano: medaglioni a goccia blu con girali d'oro, gigli rosso mattone, tralci turchesi, fasce intrecciate
    g.fillStyle = '#f1e9d6'; g.fillRect(0, 0, w, h);
    const n = 16, q = w / n, drop = (x, y0, y1, r) => { g.beginPath(); g.moveTo(x, y0); g.bezierCurveTo(x + r * 0.25, y0 + (y1 - y0) * 0.2, x + r, y0 + (y1 - y0) * 0.4, x + r, y0 + (y1 - y0) * 0.66); g.bezierCurveTo(x + r, y0 + (y1 - y0) * 0.9, x + r * 0.4, y1 - (y1 - y0) * 0.03, x, y1); g.bezierCurveTo(x - r * 0.4, y1 - (y1 - y0) * 0.03, x - r, y0 + (y1 - y0) * 0.9, x - r, y0 + (y1 - y0) * 0.66); g.bezierCurveTo(x - r, y0 + (y1 - y0) * 0.4, x - r * 0.25, y0 + (y1 - y0) * 0.2, x, y0); };
    for (let i = 0; i <= n; i++) {
      const x = i * q; // tra un medaglione e l'altro: tralcio turchese e giglio
      for (const e of [-1, 1]) for (let k = 0; k < 4; k++) { g.strokeStyle = '#3f8f8a'; g.lineWidth = h * 0.006; const y = h * (0.9 - k * 0.14), r = q * (0.2 - k * 0.028); g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + e * r, y - h * 0.01, x + e * r * 1.15, y - h * 0.1, x + e * r * 0.45, y - h * 0.1); g.bezierCurveTo(x + e * r * 0.1, y - h * 0.1, x + e * r * 0.25, y - h * 0.045, x + e * r * 0.55, y - h * 0.055); g.stroke(); g.fillStyle = k % 2 ? '#8e3a2b' : '#c89a3c'; g.beginPath(); g.ellipse(x + e * r * 1.02, y - h * 0.055, q * 0.022, h * 0.022, e * 0.5, 0, TAU); g.fill(); }
      g.fillStyle = '#8e3a2b'; drop(x, h * 0.27, h * 0.5, q * 0.1); g.fill(); g.strokeStyle = '#d3a748'; g.lineWidth = h * 0.006; g.stroke();
    }
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * q;
      g.fillStyle = '#c89a3c'; drop(x, h * 0.28, h * 0.92, q * 0.33); g.fill(); g.fillStyle = '#f1e9d6'; drop(x, h * 0.3, h * 0.907, q * 0.305); g.fill(); g.fillStyle = '#1d4c88'; drop(x, h * 0.33, h * 0.89, q * 0.27); g.fill();
      g.strokeStyle = '#e2bd5c'; g.lineWidth = h * 0.007;
      for (const e of [-1, 1]) for (let k = 0; k < 3; k++) { const y = h * (0.84 - k * 0.13), r = q * (0.19 - k * 0.045); g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + e * r * 1.2, y, x + e * r * 1.1, y - h * 0.11, x + e * r * 0.3, y - h * 0.09); g.stroke(); }
      g.fillStyle = '#f1e9d6'; for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; g.beginPath(); g.ellipse(x + Math.cos(a) * q * 0.06, h * 0.7 + Math.sin(a) * h * 0.036, q * 0.032, h * 0.012, a, 0, TAU); g.fill(); } g.fillStyle = '#8e3a2b'; g.beginPath(); g.arc(x, h * 0.7, h * 0.02, 0, TAU); g.fill();
    }
    for (const [y, t] of [[0, 0.24], [0.935, 0.065]]) { g.fillStyle = '#173f73'; g.fillRect(0, h * y, w, h * t); g.fillStyle = '#d3a748'; g.fillRect(0, h * (y ? y - 0.008 : t), w, h * 0.012); }
    g.strokeStyle = '#dcb552'; g.lineWidth = h * 0.009; for (let i = 0; i < 48; i++) { const x = (i / 48) * w; g.beginPath(); g.moveTo(x, h * 0.23); g.quadraticCurveTo(x + w / 48, h * 0.12, x + w / 96, 0); g.moveTo(x + w / 48, h * 0.23); g.quadraticCurveTo(x, h * 0.12, x + w / 96, 0); g.stroke(); }
    g.strokeStyle = '#f0d998'; g.lineWidth = h * 0.006; for (let i = 0; i < 64; i++) for (const e of [-1, 1]) { const x = (i / 64) * w; g.beginPath(); g.moveTo(x, h * (0.968 + e * 0.018)); g.bezierCurveTo(x + w / 192, h * (0.968 + e * 0.018), x + w / 96, h * (0.968 - e * 0.018), x + w / 64, h * (0.968 - e * 0.018)); g.stroke(); }
    return;
  }
  // Cieli dipinti
  const sky = g.createLinearGradient(0, h, 0, 0);
  if (kind === 'costolata') { sky.addColorStop(0, '#24406e'); sky.addColorStop(1, '#3a62a0'); } else { sky.addColorStop(0, kind === 'giudizio' ? '#8e6f58' : '#b9a68c'); sky.addColorStop(0.35, '#8fa3b8'); sky.addColorStop(0.7, '#e3cfa2'); sky.addColorStop(1, '#fff1c4'); }
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  if (kind === 'costolata') {
    // Spicchi blu e oro con i santi a gironi, costoloni dorati e stelle verso la lanterna
    ring(16, h * 0.9, h * 0.27, 'paint', 2); ring(16, h * 0.6, h * 0.2, 'paint', 7);
    for (const y of [0.92, 0.63, 0.38, 0.2]) { g.fillStyle = '#d9ab44'; g.fillRect(0, h * y, w, h * 0.022); g.fillStyle = '#7d5a1c'; g.fillRect(0, h * (y + 0.022), w, h * 0.006); }
    for (let i = 0; i < 16; i++) { const x = (i / 16) * w; g.fillStyle = '#d9ab44'; g.fillRect(x - w * 0.006, 0, w * 0.012, h); g.fillStyle = '#fff0b8'; g.fillRect(x - w * 0.002, 0, w * 0.002, h); g.fillStyle = '#7d5a1c'; g.fillRect(x + w * 0.0045, 0, w * 0.0018, h); }
    g.fillStyle = '#f7dc84'; for (let i = 0; i < 160; i++) { g.beginPath(); g.arc(rnd() * w, h * rnd() * 0.36, h * 0.006, 0, TAU); g.fill(); }
    patina(g, w, h, rnd);
    return;
  }
  for (let i = 0; i < 70; i++) cloudBank(g, rnd() * w, h * (0.18 + rnd() * 0.8), w * (0.014 + rnd() * 0.014), rnd, i % 3 ? '#efdcbc' : '#c9b7a4', 7);
  if (kind === 'giudizio') { ring(24, h * 0.96, h * 0.26, 'paint'); ring(24, h * 0.7, h * 0.2, 'paint', 3); ring(16, h * 0.47, h * 0.16, 'paint', 6); for (let i = 0; i < 8; i++) { const x = (i / 8) * w; g.fillStyle = '#cdbb95'; g.fillRect(x - w * 0.007, 0, w * 0.014, h); g.fillStyle = 'rgba(70,50,30,0.6)'; g.fillRect(x + w * 0.005, 0, w * 0.002, h); } } else { ring(18, h * 0.93, h * 0.3, 'paint'); ring(12, h * 0.56, h * 0.2, 'paint', 4); }
  for (let i = 0; i < 26; i++) { const x = rnd() * w, y = h * (0.1 + rnd() * 0.16), r = h * 0.018; for (const e of [-1, 1]) { g.fillStyle = 'rgba(250,246,238,0.95)'; g.beginPath(); g.ellipse(x + e * r * 3, y + r * 0.7, r * 2.6, r * 0.7, e * 0.35, 0, TAU); g.fill(); } g.fillStyle = '#b9803f'; g.beginPath(); g.ellipse(x, y - r * 0.18, r * 1.75, r * 1.02, 0, 0, TAU); g.fill(); g.fillStyle = '#f2d2ac'; g.beginPath(); g.ellipse(x, y + r * 0.14, r * 1.4, r * 0.85, 0, 0, TAU); g.fill(); }
  for (let i = 0; i < 40; i++) { const x = (i / 40) * w; g.fillStyle = 'rgba(255,240,180,0.16)'; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + w * 0.02, 0); g.lineTo(x + w * 0.016, h * 0.7); g.lineTo(x + w * 0.006, h * 0.7); g.fill(); }
  g.fillStyle = '#2c4a78'; g.fillRect(0, h * 0.965, w, h * 0.035);
  patina(g, w, h, rnd, 1.3);
}

/** Medaglione tondo del Pantocratore per la cima delle cupole ortodosse. */
export function pantocrator(g, w, h, rnd, cell = 5) {
  g.fillStyle = '#d6a63a'; g.fillRect(0, 0, w, h);
  bust(g, w / 2, h * 0.93, h * 0.8);
  g.lineWidth = w * 0.03; g.strokeStyle = '#2a4f92'; g.beginPath(); g.arc(w / 2, h / 2, w * 0.475, 0, TAU); g.stroke(); g.lineWidth = w * 0.008; g.strokeStyle = '#f6dc8a'; g.beginPath(); g.arc(w / 2, h / 2, w * 0.455, 0, TAU); g.stroke();
  g.fillStyle = '#6d1f1c'; g.font = `700 ${w * 0.085}px "Times New Roman", serif`; g.textAlign = 'center'; g.fillText('IC', w * 0.18, h * 0.42); g.fillText('XC', w * 0.82, h * 0.42);
  tessera(g, w, h, cell, rnd);
}

/* =====================================================================
   Pale d'altare, icone, tappeti
   ===================================================================== */
export const PAINTINGS = ['madonna', 'annunciazione', 'crocifissione', 'santo', 'gloria', 'cena', 'nativita'];
/** Pala d'altare dipinta a chiaroscuro. */
export function painting(g, w, h, rnd, kind = 'madonna', n = 0) {
  const c = w / 2, P = (x, y, s, i, o = {}) => figure(g, x, y, s, { ...FIGURES[i], style: 'paint', ...o });
  const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#2b2a30'); bg.addColorStop(0.5, '#5b4a3a'); bg.addColorStop(1, '#2a1d14'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
  const glow = (x, y, r, col, a = 1) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, css(col, 1.1, a)); q.addColorStop(1, css(col, 1, 0)); g.fillStyle = q; g.fillRect(0, 0, w, h); };
  const arch = () => { g.fillStyle = '#7d6a54'; g.fillRect(w * 0.08, h * 0.2, w * 0.09, h * 0.66); g.fillRect(w * 0.83, h * 0.2, w * 0.09, h * 0.66); g.strokeStyle = '#8f7b62'; g.lineWidth = w * 0.05; g.beginPath(); g.arc(c, h * 0.3, w * 0.36, Math.PI, 0); g.stroke(); };
  const tiles = () => { for (let i = 0; i < 9; i++) { g.strokeStyle = 'rgba(30,20,14,0.6)'; g.lineWidth = 2; g.beginPath(); g.moveTo(c + (i - 4) * w * 0.05, h * 0.8); g.lineTo(c + (i - 4) * w * 0.17, h); g.stroke(); } };
  const land = () => { const s = g.createLinearGradient(0, 0, 0, h * 0.6); s.addColorStop(0, '#4d6684'); s.addColorStop(1, '#d9b98a'); g.fillStyle = s; g.fillRect(0, 0, w, h * 0.62); for (let i = 0; i < 3; i++) { g.fillStyle = ['#64748a', '#5a6a4e', '#4a4a2e'][i]; g.beginPath(); g.moveTo(0, h * (0.62 + i * 0.05)); for (let q = 0; q <= 8; q++) g.lineTo((q / 8) * w, h * (0.55 + i * 0.07 + Math.sin(q * 1.7 + i * 2 + n) * 0.035)); g.lineTo(w, h); g.lineTo(0, h); g.fill(); } g.fillStyle = '#3a2f1e'; g.fillRect(0, h * 0.82, w, h * 0.18); };
  if (kind === 'madonna') {
    arch(); tiles(); glow(c, h * 0.36, w * 0.42, '#ffdc90', 0.75);
    g.fillStyle = '#7a2230'; g.fillRect(c - w * 0.17, h * 0.2, w * 0.34, h * 0.62); g.fillStyle = '#9a7436'; g.fillRect(c - w * 0.22, h * 0.82, w * 0.44, h * 0.06);
    P(c, h * 0.84, h * 0.58, 3); P(w * 0.2, h * 0.93, h * 0.5, 1); P(w * 0.8, h * 0.93, h * 0.5, 7, { flip: true });
  } else if (kind === 'annunciazione') {
    arch(); tiles(); glow(w * 0.3, h * 0.12, w * 0.5, '#ffe6a4', 0.8);
    P(w * 0.26, h * 0.86, h * 0.56, 8, { attr: 'lily' }); P(w * 0.74, h * 0.9, h * 0.54, 3, { attr: null, pose: 'pray', flip: true });
    g.fillStyle = 'rgba(255,240,190,0.8)'; g.beginPath(); g.moveTo(w * 0.22, h * 0.04); g.lineTo(w * 0.7, h * 0.42); g.lineTo(w * 0.67, h * 0.44); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(w * 0.5, h * 0.27, w * 0.035, h * 0.011, 0.6, 0, TAU); g.ellipse(w * 0.49, h * 0.255, w * 0.012, h * 0.026, 0.9, 0, TAU); g.fill();
  } else if (kind === 'crocifissione') {
    land(); g.fillStyle = 'rgba(16,16,28,0.45)'; g.fillRect(0, 0, w, h * 0.6); glow(c, h * 0.3, w * 0.34, '#f0d8a0', 0.55);
    g.fillStyle = '#4a2f1c'; g.fillRect(c - w * 0.022, h * 0.08, w * 0.044, h * 0.78); g.fillRect(w * 0.2, h * 0.2, w * 0.6, h * 0.026);
    const s = '#dcb58c'; g.strokeStyle = s; g.lineCap = 'round'; g.lineWidth = w * 0.035; g.beginPath(); g.moveTo(w * 0.23, h * 0.205); g.quadraticCurveTo(c, h * 0.29, w * 0.77, h * 0.205); g.stroke();
    g.fillStyle = s; g.beginPath(); g.ellipse(c, h * 0.33, w * 0.062, h * 0.1, 0, 0, TAU); g.fill(); g.fillStyle = '#efe6d2'; g.fillRect(c - w * 0.062, h * 0.4, w * 0.124, h * 0.05); g.strokeStyle = s; g.lineWidth = w * 0.045; g.beginPath(); g.moveTo(c - w * 0.02, h * 0.46); g.quadraticCurveTo(c + w * 0.05, h * 0.56, c, h * 0.68); g.stroke();
    g.fillStyle = 'rgba(255,220,130,0.4)'; g.beginPath(); g.arc(c + w * 0.012, h * 0.2, w * 0.075, 0, TAU); g.fill(); g.fillStyle = '#4a2c1a'; g.beginPath(); g.ellipse(c + w * 0.012, h * 0.2, w * 0.045, h * 0.032, 0.3, 0, TAU); g.fill(); g.fillStyle = s; g.beginPath(); g.ellipse(c + w * 0.016, h * 0.208, w * 0.03, h * 0.025, 0.3, 0, TAU); g.fill();
    P(w * 0.22, h * 0.95, h * 0.44, 3, { attr: null, pose: 'pray' }); P(w * 0.79, h * 0.95, h * 0.45, 0, { flip: true, robe: '#2f7d4c' });
  } else if (kind === 'gloria') {
    glow(c, h * 0.3, w * 0.75, '#ffe09a', 1); for (let i = 0; i < 16; i++) cloudBank(g, rnd() * w, h * (0.45 + rnd() * 0.5), w * 0.12, rnd, '#d9c2a0', 6);
    P(c, h * 0.84, h * 0.6, [4, 5, 2, 10][n % 4]); P(w * 0.18, h * 0.5, h * 0.26, 8); P(w * 0.83, h * 0.46, h * 0.26, 8, { flip: true, robe: '#e7c0b2' }); P(w * 0.2, h * 0.93, h * 0.22, 8, { mantle: '#8fb2d0' });
  } else if (kind === 'cena') {
    arch(); glow(c, h * 0.3, w * 0.4, '#ffe2a0', 0.8);
    for (let i = 0; i < 7; i++) { const q = i - 3; P(c + q * w * 0.135, h * (0.82 + Math.abs(q) * 0.012), h * 0.44, q === 0 ? 0 : [1, 2, 6, 11, 0, 9][Math.abs(q + i) % 6], { attr: q === 0 ? 'book' : null, halo: true, flip: q > 0 }); }
    g.fillStyle = '#e9dfca'; g.fillRect(w * 0.03, h * 0.63, w * 0.94, h * 0.2); g.fillStyle = 'rgba(80,60,40,0.35)'; for (let i = 0; i < 12; i++) g.fillRect(w * (0.05 + i * 0.078), h * 0.67, w * 0.012, h * 0.16);
    for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? '#c79a3a' : '#8a5a2a'; g.beginPath(); g.ellipse(w * (0.12 + i * 0.095), h * 0.645, w * 0.022, h * 0.008, 0, 0, TAU); g.fill(); }
  } else if (kind === 'nativita') {
    land(); g.fillStyle = 'rgba(14,18,40,0.55)'; g.fillRect(0, 0, w, h); glow(c, h * 0.78, w * 0.5, '#ffd98a', 0.9);
    g.fillStyle = '#3c2b1a'; g.fillRect(w * 0.14, h * 0.3, w * 0.05, h * 0.56); g.fillRect(w * 0.81, h * 0.3, w * 0.05, h * 0.56); g.beginPath(); g.moveTo(w * 0.06, h * 0.33); g.lineTo(c, h * 0.17); g.lineTo(w * 0.94, h * 0.33); g.lineTo(w * 0.94, h * 0.37); g.lineTo(c, h * 0.22); g.lineTo(w * 0.06, h * 0.37); g.fill();
    P(w * 0.3, h * 0.9, h * 0.44, 3, { attr: null, pose: 'pray' }); P(w * 0.72, h * 0.9, h * 0.47, 6, { flip: true, robe: '#8a6a3a' });
    g.fillStyle = '#b8863a'; g.fillRect(c - w * 0.09, h * 0.84, w * 0.18, h * 0.05); g.fillStyle = '#f7ecd4'; g.beginPath(); g.ellipse(c, h * 0.835, w * 0.08, h * 0.018, 0, 0, TAU); g.fill(); g.fillStyle = '#edc79e'; g.beginPath(); g.arc(c - w * 0.055, h * 0.824, w * 0.022, 0, TAU); g.fill();
    g.fillStyle = '#fff2b8'; g.beginPath(); for (let q = 0; q < 16; q++) { const a = (q / 16) * TAU - Math.PI / 2, r = w * (q % 2 ? 0.012 : q % 4 ? 0.03 : 0.055); g.lineTo(c + Math.cos(a) * r, h * 0.1 + Math.sin(a) * r); } g.fill();
  } else { land(); glow(c, h * 0.26, w * 0.4, '#ffe0a0', 0.7); P(c, h * 0.93, h * 0.76, [1, 2, 4, 5, 6, 7, 10, 11][n % 8]); }
  const v = g.createRadialGradient(c, h * 0.46, w * 0.3, c, h * 0.5, h * 0.72); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(10,5,0,0.62)'); g.fillStyle = v; g.fillRect(0, 0, w, h);
  patina(g, w, h, rnd, 1.4);
}

/** Icona su fondo oro: kind 0 = Cristo, 1 = Madre di Dio con il Bambino, ≥ 2 = santi in piedi. */
export function icon(g, w, h, rnd, kind = 0) {
  const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#f0cf78'); gr.addColorStop(0.5, '#d3a236'); gr.addColorStop(1, '#a87a22'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(120,80,20,0.35)'; g.lineWidth = 1; for (let i = 0; i < 22; i++) { g.beginPath(); g.arc(w / 2, h * 0.3, i * w * 0.035, 0, TAU); g.stroke(); }
  if (kind === 0) bust(g, w / 2, h * 0.97, h * 0.86); else if (kind === 1) bust(g, w / 2, h * 0.97, h * 0.86, { veil: 1, child: 1, mantle: '#6d1f2c', robe: '#2c5a94' }); else figure(g, w / 2, h * 0.95, h * 0.8, { ...FIGURES[kind % FIGURES.length], style: 'mosaic' });
  g.strokeStyle = '#7a1c20'; g.lineWidth = w * 0.045; g.strokeRect(0, 0, w, h);
  patina(g, w, h, rnd);
}

/** Maioliche con garofani, tulipani e foglie saz (pareti della moschea). */
export function iznik(g, w, h, rnd) {
  g.fillStyle = '#f3f2ea'; g.fillRect(0, 0, w, h);
  const s = w / 2;
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
    g.save(); g.translate((i + 0.5) * s, (j + 0.5) * s);
    for (let q = 0; q < 4; q++) {
      g.rotate(Math.PI / 2);
      g.fillStyle = '#1b4f9a'; g.beginPath(); g.moveTo(0, -s * 0.08); g.bezierCurveTo(s * 0.2, -s * 0.12, s * 0.24, -s * 0.38, 0, -s * 0.47); g.bezierCurveTo(-s * 0.06, -s * 0.3, -s * 0.08, -s * 0.2, 0, -s * 0.08); g.fill();
      g.fillStyle = '#c23a28'; g.beginPath(); g.arc(s * 0.27, -s * 0.27, s * 0.07, 0, TAU); g.fill(); g.fillStyle = '#f3f2ea'; g.beginPath(); g.arc(s * 0.27, -s * 0.27, s * 0.03, 0, TAU); g.fill();
      g.strokeStyle = '#2a8a70'; g.lineWidth = s * 0.018; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(s * 0.12, -s * 0.2, s * 0.24, -s * 0.24); g.stroke();
      g.fillStyle = '#2aa0a8'; g.beginPath(); g.ellipse(s * 0.11, -s * 0.3, s * 0.022, s * 0.07, 0.5, 0, TAU); g.fill();
    }
    g.fillStyle = '#c23a28'; g.beginPath(); g.arc(0, 0, s * 0.075, 0, TAU); g.fill(); g.fillStyle = '#1b4f9a'; g.beginPath(); g.arc(0, 0, s * 0.035, 0, TAU); g.fill();
    g.restore();
    g.strokeStyle = 'rgba(120,130,130,0.55)'; g.lineWidth = 2; g.strokeRect(i * s, j * s, s, s);
  }
  patina(g, w, h, rnd, 0.4);
}

/* =====================================================================
   Statue
   ===================================================================== */
/** Superficie di rivoluzione con le pieghe: prof = [[raggio, y], …] dal basso; fold(t, a) = moltiplicatore del raggio. */
export function drape(prof, fold, { seg = 28, sz = 0.78, a0 = 0, a1 = TAU } = {}) {
  const pos = [], idx = [], m = prof.length, open = a1 - a0 < TAU - 1e-3;
  for (let i = 0; i < m; i++) for (let j = 0; j <= seg; j++) {
    const a = a0 + ((a1 - a0) * j) / seg, r = prof[i][0] * fold(i / (m - 1), a);
    pos.push(Math.sin(a) * r, prof[i][1], Math.cos(a) * r * sz);
  }
  for (let i = 0; i < m - 1; i++) for (let j = 0; j < seg; j++) { const p = i * (seg + 1) + j, q = p + seg + 1; idx.push(p, p + 1, q, q, p + 1, q + 1); if (open) idx.push(p, q, p + 1, q, q + 1, p + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const f = g.toNonIndexed();
  return f;
}

const SMOOTH = new THREE.Vector3();
/** Normali morbide unendo i vertici coincidenti (dopo aver unito i pezzi della statua). */
export function soften(g) {
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, map = new Map(), key = (i) => `${Math.round(p.getX(i) * 400)},${Math.round(p.getY(i) * 400)},${Math.round(p.getZ(i) * 400)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i), a = map.get(k); if (!a) map.set(k, [[n.getX(i), n.getY(i), n.getZ(i)]]); else a.push([n.getX(i), n.getY(i), n.getZ(i)]); }
  for (let i = 0; i < p.count; i++) {
    const me = [n.getX(i), n.getY(i), n.getZ(i)]; SMOOTH.set(0, 0, 0);
    for (const b of map.get(key(i))) if (b[0] * me[0] + b[1] * me[1] + b[2] * me[2] > 0.35) SMOOTH.add(_b.set(b[0], b[1], b[2]));
    SMOOTH.normalize(); n.setXYZ(i, SMOOTH.x, SMOOTH.y, SMOOTH.z);
  }
  return g;
}
const _b = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

export function limb(a, b, r0, r1, seg = 9) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), l = d.length(), g = new THREE.CylinderGeometry(r1, r0, l, seg, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(_up, d.normalize()));
  g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  return g;
}
export const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1, w = 12, h = 9) => { const g = new THREE.SphereGeometry(r, w, h); g.scale(sx, sy, sz); g.translate(x, y, z); return g; };

const STATUES = new Map();
/**
 * Statua drappeggiata alta 1 m (si scala quando si posa), rivolta verso +Z: una geometria sola. o = { female, attr, wings,
 * hair, beard, pose: 'bless'|'pray'|'book', lite }. attr: 'staff' | 'crook' | 'keys' | 'sword' | 'palm' | 'book' | 'child' | null.
 */
export function statue(seed = 0, o = {}) {
  const key = `${seed}|${JSON.stringify(o)}`;
  if (STATUES.has(key)) return STATUES.get(key).clone();
  const rnd = prng(seed * 977 + 13), parts = [], lite = !!o.lite, seg = lite ? 14 : 34, female = !!o.female, sway = (rnd() - 0.5) * 0.5;
  const n1 = 9 + Math.floor(rnd() * 4), n2 = 5 + Math.floor(rnd() * 3), ph = rnd() * 6, K = female ? 0.92 : 1;
  const prof = [[0.128, 0], [0.132, 0.05], [0.122, 0.16], [0.112, 0.28], [0.108, 0.38], [0.103, 0.46], [0.09, 0.54], [0.086, 0.58], [0.1, 0.66], [0.114, 0.74], [0.112, 0.79], [0.072, 0.825], [0.03, 0.838]].map(([r, y]) => [r * K, y]);
  const fold = (t, a) => 1 + (0.085 * Math.cos(a * n1 + ph + Math.sin(t * 4) * 0.8) + 0.06 * Math.cos(a * n2 - ph + t * 3)) * Math.max(0, 1 - t * 1.35) + 0.05 * Math.cos(a - sway) * Math.sin(t * Math.PI);
  parts.push(drape(prof, fold, { seg }));
  // Mantello: guscio aperto davanti con l'orlo in diagonale
  if (o.mantle !== false) {
    const mp = [[0.15, 0.05], [0.148, 0.18], [0.14, 0.32], [0.133, 0.46], [0.125, 0.58], [0.126, 0.7], [0.124, 0.785], [0.086, 0.832], [0.045, 0.85]].map(([r, y]) => [r * K, y]);
    parts.push(drape(mp, (t, a) => 1 + (0.08 * Math.cos(a * 7 + ph * 2 + t * 2) + 0.05 * Math.cos(a * 11 - ph)) * Math.max(0.15, 1 - t * 1.1), { seg: Math.round(seg * 0.8), a0: 0.55 + sway * 0.4, a1: TAU - 0.95 + sway * 0.4 }));
    if (!lite) { const band = drape([[0.13, 0.44], [0.136, 0.5], [0.128, 0.56]].map(([r, y]) => [r * K, y]), (t, a) => 1 + 0.05 * Math.cos(a * 9 + t * 5), { seg: 18, a0: -1.3, a1: 1.2 }); const p = band.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + p.getX(i) * 0.9 - 0.02); parts.push(band); }
  }
  // Testa, collo, capelli, barba o velo
  const turn = (rnd() - 0.5) * 0.5, head = [];
  parts.push(limb([0, 0.81, 0], [0, 0.88, 0.006], 0.03, 0.026));
  head.push(ball(0.045, 0, 0, 0, 0.9, 1.22, 1, lite ? 9 : 16, lite ? 7 : 12), ball(0.0095, 0, -0.004, 0.046, 0.8, 1.7, 1, 6, 5));
  if (!lite) for (const e of [-1, 1]) head.push(ball(0.01, e * 0.017, 0.011, 0.039, 1.3, 0.6, 0.6, 6, 4), ball(0.013, e * 0.016, 0.019, 0.036, 1.4, 0.5, 0.7, 6, 4));
  if (female || o.veil) { const v = drape([[0.082, -0.09], [0.066, -0.04], [0.056, 0.01], [0.05, 0.044], [0.028, 0.063], [0, 0.068]], (t, a) => 1 + 0.06 * Math.cos(a * 7) * (1 - t), { seg: lite ? 10 : 20, sz: 0.95, a0: 0.75, a1: TAU - 0.75 }); v.translate(0, 0, -0.004); head.push(v); } else {
    const hairG = new THREE.SphereGeometry(0.05, lite ? 9 : 16, lite ? 6 : 10, 0, TAU, 0, Math.PI * 0.55); hairG.rotateX(-0.42); hairG.scale(0.95, 1.16, 1.02); head.push(hairG);
    if (o.hair !== 'short') head.push(ball(0.04, 0, -0.032, -0.022, 1.05, 1.15, 0.6, 8, 6));
    if (o.beard !== false) head.push(ball(0.027, 0, -0.056, 0.022, 0.95, 1.35, 0.72, lite ? 7 : 10, 7));
  }
  if (o.head === 'mitre') { const m = new THREE.ConeGeometry(0.046, 0.1, 4, 1); m.rotateY(Math.PI / 4); m.scale(1, 1, 0.6); m.translate(0, 0.09, 0); head.push(m); }
  if (o.head === 'crown') { const m = new THREE.CylinderGeometry(0.052, 0.043, 0.032, 10, 1, true); m.translate(0, 0.055, 0); head.push(m); }
  for (const h of head) { h.rotateY(turn); h.translate(0, 0.925, 0.012); parts.push(h); }
  // Braccia
  const arm = (e, el, ha) => { parts.push(limb([e * 0.098, 0.775, 0], el, 0.036, 0.034), limb(el, ha, 0.038, 0.022), ball(0.036, ...el, 1, 1, 1, 8, 6), ball(0.019, ha[0], ha[1], ha[2], 0.8, 1.35, 0.6, 7, 5)); };
  const pose = o.pose || ['bless', 'book', 'pray'][Math.floor(rnd() * 3)];
  if (pose === 'pray') { arm(-1, [-0.13, 0.63, 0.05], [-0.012, 0.7, 0.135]); arm(1, [0.13, 0.63, 0.05], [0.012, 0.7, 0.135]); } else {
    if (pose === 'bless') { arm(-1, [-0.15, 0.65, 0.045], [-0.115, 0.79, 0.12]); parts.push(limb([-0.115, 0.8, 0.12], [-0.113, 0.842, 0.124], 0.006, 0.005, 5), limb([-0.106, 0.8, 0.12], [-0.103, 0.84, 0.124], 0.006, 0.005, 5)); } else arm(-1, [-0.14, 0.62, 0.0], [-0.075, 0.6, 0.12]);
    arm(1, [0.135, 0.62, 0.02], [0.075, 0.605, 0.13]);
  }
  const at = o.attr;
  if (at === 'staff' || at === 'crook') { parts.push(limb([0.135, 0.0, 0.135], [0.125, 1.02, 0.12], 0.0065, 0.0065, 6)); if (at === 'crook') { const t = new THREE.TorusGeometry(0.032, 0.007, 6, 12, Math.PI * 1.5); t.translate(0.155, 1.03, 0.12); parts.push(t); } else parts.push(limb([0.085, 0.965, 0.122], [0.168, 0.965, 0.122], 0.0065, 0.0065, 6)); }
  if (at === 'sword') { const b = new THREE.BoxGeometry(0.016, 0.5, 0.005); b.translate(0.082, 0.33, 0.148); parts.push(b, limb([0.045, 0.585, 0.148], [0.12, 0.585, 0.148], 0.006, 0.006, 6), limb([0.082, 0.585, 0.148], [0.082, 0.665, 0.148], 0.008, 0.008, 6)); }
  if (at === 'book' || pose === 'book') { const b = new THREE.BoxGeometry(0.085, 0.11, 0.022); b.rotateX(-0.35); b.rotateY(-0.2); b.translate(0.055, 0.66, 0.135); parts.push(b); }
  if (at === 'palm') { const rib = (t) => [0.078 + t * t * 0.09, 0.57 + t * 0.44, 0.142]; for (let i = 0; i < 6; i++) parts.push(limb(rib(i / 6), rib((i + 1) / 6), 0.006, 0.005, 5)); for (let i = 1; i < 12; i++) for (const e of [-1, 1]) { const q = rib(i / 12), l = 0.07 * Math.sin((i / 13) * Math.PI) + 0.02, f = new THREE.SphereGeometry(1, 5, 4); f.scale(0.008, l, 0.004); f.translate(0, l, 0); f.rotateZ(-e * 0.95 - (i / 12) * 0.3); f.translate(...q); parts.push(f); } }
  if (at === 'keys') for (const e of [-1, 1]) { parts.push(limb([0.075, 0.6, 0.15], [0.075 + e * 0.03, 0.49, 0.152], 0.005, 0.005, 5)); const t = new THREE.TorusGeometry(0.016, 0.004, 5, 10); t.translate(0.075 - e * 0.004, 0.618, 0.15); parts.push(t); }
  if (at === 'child') { parts.push(ball(0.05, 0.085, 0.69, 0.1, 0.9, 1.4, 0.9, 10, 8), ball(0.026, 0.085, 0.785, 0.108, 1, 1.15, 1, 10, 8), limb([0.06, 0.72, 0.13], [0.02, 0.77, 0.16], 0.012, 0.008, 6), limb([0.09, 0.64, 0.13], [0.07, 0.56, 0.165], 0.018, 0.011, 6)); }
  if (o.wings) for (const e of [-1, 1]) for (let i = 0; i < (lite ? 5 : 9); i++) { const t = i / (lite ? 4 : 8), l = 0.52 - t * 0.24, f = new THREE.SphereGeometry(1, 8, 5); f.scale(0.032 - t * 0.008, l / 2, 0.006); f.translate(0, -l / 2, 0); f.rotateZ(e * (0.16 + t * 0.95)); f.rotateY(e * 0.5); f.translate(e * (0.05 + Math.sin(t * 2.2) * 0.12), 0.78 + Math.sin(t * 2.6) * 0.17, -0.095 - t * 0.012); parts.push(f); }
  const base = new THREE.CylinderGeometry(0.15, 0.165, 0.035, lite ? 8 : 20); base.translate(0, -0.0175, 0); parts.push(base);
  const flat = parts.map((p) => { const q = p.index ? p.toNonIndexed() : p; for (const nme of Object.keys(q.attributes)) if (nme !== 'position') q.deleteAttribute(nme); q.computeVertexNormals(); return q; });
  const g = soften(mergeGeometries(flat));
  STATUES.set(key, g);
  return g.clone();
}

/** Scelte pronte per una fila di statue tutte diverse. */
export const STATUE_SET = [
  { attr: 'keys', pose: 'bless' }, { attr: 'sword', pose: 'book' }, { attr: 'crook', head: 'mitre', pose: 'bless' }, { female: 1, attr: 'palm', pose: 'bless', head: 'crown' }, { attr: 'staff', pose: 'bless' }, { female: 1, pose: 'pray' },
  { pose: 'book', attr: 'book' }, { wings: 1, beard: false, pose: 'pray' }, { female: 1, attr: 'child', pose: 'bless' }, { pose: 'pray', beard: false, hair: 'short', mantle: false },
];
