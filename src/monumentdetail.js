// Dettagli dei monumenti: landmarks.js costruisce le masse (e le loro collisioni), qui si aggiungono le parti fini di quelli
// che da sole sarebbero semplici sagome: quadranti e bifore delle torri dell'orologio, finestre e corona dei grattacieli,
// panneggio della statua, archi e torrette, merli dei castelli, cupole dell'osservatorio, statue in cima alle colonne.
// Solo per il monumento vero in piazza: miniature e souvenir restano leggeri. Di notte i vetri e i quadranti si accendono
// con la stessa intensità dei proiettori (floodlight.js), senza luci in più.
import * as THREE from 'three';
import { PBR, PbrBatch, canvasTexture, prng } from './pbrtex.js';
import { BM } from './bigmat.js';
import { classic, opening } from './classic.js';
import { stoneTone } from './monumentskin.js';
import { floodlit, nightLit } from './floodlight.js';
import { ball, drape, limb, soften, statue } from './sacredart.js';
import { mergeGeometries } from './carbody.js';

const TAU = Math.PI * 2;
const HALF_PI = Math.PI / 2;

const conci = (c, o = {}) => floodlit(BM.ashlar(stoneTone(c), { size: 3, nx: 3, ny: 6, rough: 0.8, key: 'conci', ...o }));
const metal = (c, rough = 0.32) => floodlit(PBR.metal(c, { rough, rep: 0.6 }), { k: 0.3 });
const ferro = () => PBR.metal(0x2a2c30, { rough: 0.5 });

/** Vetro scuro di giorno; lit = finestra con la luce accesa la sera (si vedono piombi e riquadri). */
function glass(lit = 0) {
  const p = { color: 0x18222c, roughness: 0.1, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide };
  if (lit) {
    const t = canvasTexture('vetro-acceso', 128, (g, w, h, rnd) => {
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const k = 0.62 + rnd() * 0.38; g.fillStyle = `rgb(${Math.round(255 * k)},${Math.round(226 * k)},${Math.round(184 * k)})`; g.fillRect((i * w) / 4, (j * h) / 4, w / 4, h / 4); }
      g.fillStyle = '#080503'; for (let i = 0; i < 4; i++) { g.fillRect((i * w) / 4 - 2, 0, i % 2 ? 3 : 6, h); g.fillRect(0, (i * h) / 4 - 2, w, i % 2 ? 3 : 6); }
    }, { srgb: true });
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true;
    Object.assign(p, { emissive: 0xffbf78, emissiveIntensity: lit, emissiveMap: t });
  }
  return nightLit(new THREE.MeshPhysicalMaterial(p));
}

/** Quadrante di un orologio da torre: vetro opalino, numeri romani, minutiera, lancette. */
function dialArt(g, w) {
  const c = w / 2, R = w * 0.485, ink = '#1d1a16';
  g.fillStyle = '#cfa24a'; g.fillRect(0, 0, w, w);
  const gr = g.createRadialGradient(c, c, 0, c, c, R); gr.addColorStop(0, '#fbf5e2'); gr.addColorStop(1, '#ece0c0');
  g.fillStyle = gr; g.beginPath(); g.arc(c, c, R, 0, TAU); g.fill();
  g.strokeStyle = ink; g.lineWidth = w * 0.007; for (const r of [0.985, 0.9, 0.62, 0.56]) { g.beginPath(); g.arc(c, c, R * r, 0, TAU); g.stroke(); }
  for (let i = 0; i < 60; i++) { const a = (i / 60) * TAU; g.lineWidth = w * (i % 5 ? 0.004 : 0.011); g.beginPath(); g.moveTo(c + Math.sin(a) * R * 0.9, c - Math.cos(a) * R * 0.9); g.lineTo(c + Math.sin(a) * R * 0.975, c - Math.cos(a) * R * 0.975); g.stroke(); }
  g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${w * 0.088}px "Times New Roman", serif`;
  ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((t, i) => { const a = (i / 12) * TAU; g.save(); g.translate(c + Math.sin(a) * R * 0.76, c - Math.cos(a) * R * 0.76); g.rotate(a); g.fillText(t, 0, 0); g.restore(); });
  g.strokeStyle = 'rgba(29,26,22,0.5)'; g.lineWidth = w * 0.005; for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, b = a + TAU / 12; g.beginPath(); g.moveTo(c, c); g.quadraticCurveTo(c + Math.sin(a) * R * 0.4, c - Math.cos(a) * R * 0.4, c + Math.sin(b) * R * 0.56, c - Math.cos(b) * R * 0.56); g.stroke(); }
  const hand = (a, l, t) => { g.save(); g.translate(c, c); g.rotate(a); g.fillStyle = '#141822'; g.beginPath(); g.moveTo(-t, R * 0.16); g.lineTo(-t * 0.6, -l * 0.7); g.lineTo(-t * 1.5, -l * 0.74); g.lineTo(0, -l); g.lineTo(t * 1.5, -l * 0.74); g.lineTo(t * 0.6, -l * 0.7); g.lineTo(t, R * 0.16); g.closePath(); g.fill(); g.restore(); };
  hand((10 + 9 / 60) / 12 * TAU, R * 0.56, w * 0.017); hand((9 / 60) * TAU, R * 0.86, w * 0.011);
  g.fillStyle = '#cfa24a'; g.beginPath(); g.arc(c, c, w * 0.022, 0, TAU); g.fill();
}

/** Facciata di un grattacielo: due finestre per quattro piani, pannelli di pietra tra un piano e l'altro. */
const towerArt = (night) => (g, w, h, rnd) => {
  g.fillStyle = night ? '#000' : '#8b8e92'; g.fillRect(0, 0, w, h);
  const cw = w / 4, ch = h / 8;
  for (let j = 0; j < 8; j++) for (let i = 0; i < 4; i++) {
    const x = i * cw + cw * 0.14, y = j * ch + ch * 0.12, ww = cw * 0.72, hh = ch * 0.6, on = rnd() < 0.42, k = 0.5 + rnd() * 0.5;
    if (night) { if (on) { g.fillStyle = `rgb(${Math.round(255 * k)},${Math.round(200 * k)},${Math.round(130 * k)})`; g.fillRect(x, y, ww, hh); } continue; }
    const gr = g.createLinearGradient(0, y, 0, y + hh); gr.addColorStop(0, '#5a7488'); gr.addColorStop(0.5, '#2c3c4a'); gr.addColorStop(1, '#1b2530'); g.fillStyle = gr; g.fillRect(x, y, ww, hh);
    g.fillStyle = '#c9ccd0'; g.fillRect(x + ww / 2 - w * 0.004, y, w * 0.008, hh); g.fillRect(x, y + hh * 0.48, ww, h * 0.004);
    g.fillStyle = '#6d7175'; g.fillRect(x, y + hh + ch * 0.05, ww, ch * 0.2); g.fillStyle = 'rgba(255,255,255,0.2)'; g.fillRect(x, y + hh + ch * 0.05, ww, ch * 0.025); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x + ww * 0.44, y + hh + ch * 0.08, ww * 0.12, ch * 0.14);
  }
};

/** Piano con la texture ripetuta ogni tw × th metri, rivolto verso −Z (convenzione di classic.js). */
function sheet(T, mat, x0, x1, y0, y1, z, tw, th) {
  const g = new THREE.PlaneGeometry(x1 - x0, y1 - y0), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(1, Math.round((x1 - x0) / tw)), uv.getY(i) * Math.max(1, Math.round((y1 - y0) / th)));
  T.P(mat, g, (x0 + x1) / 2, (y0 + y1) / 2, z, 0, Math.PI, 0, { uv: 'keep' });
}

/** Finestra: vetro incassato e mostra di pietra. */
function pane(T, vetro, mat, cx, y, w, h, z, kind = 'pointed', t = 0.28, d = 0.26) {
  vetro.side = THREE.DoubleSide;
  T.P(vetro, new THREE.ShapeGeometry(opening(cx, y, w, h, kind, THREE.Shape), 10), 0, 0, z - 0.05);
  T.surround(mat, cx, y, w, h, kind, t, z, d);
}

/* =====================================================================
   Torri
   ===================================================================== */
function clocktower({ K, B, P }) {
  const H = P.h || 80, tx = P.hall === false ? 0 : 30, trim = conci(P.trim || 0xb09560, { size: 2.4, nx: 2, ny: 5, key: 'conci2' }), oro = metal(0xd9ae4c, 0.24), vetri = [glass(0), glass(0.9)];
  const dial = canvasTexture('quadrante', 512, dialArt, { srgb: true }), opale = nightLit(new THREE.MeshStandardMaterial({ map: dial, emissiveMap: dial, emissive: 0xffefcf, emissiveIntensity: 1.15, roughness: 0.3 }));
  const rnd = prng(H * 31 + 7), n = Math.max(1, Math.round((H - 8) / 12)), th = (H - 8.4) / n, top = H + 18;
  for (let q = 0; q < 4; q++) {
    const T = K.at(tx, 0, 0, q * HALF_PI), z = -7;
    for (const e of [-1, 1]) { T.box(trim, e * 6.3 - 0.95, e * 6.3 + 0.95, 0, H, z - 0.5, z); T.box(trim, e * 6.3 - 1.2, e * 6.3 + 1.2, 0, 2.2, z - 0.8, z); }
    T.band(trim, -7.3, 7.3, z - 0.5, z, 6.9, [[0.14, 0.4], [0.34, 0.34]]);
    for (let i = 0; i < n; i++) {
      const y0 = 8.2 + i * th;
      for (const x of [-3.3, 0, 3.3]) pane(T, vetri[rnd() < 0.45 ? 1 : 0], trim, x, y0 + 0.7, 1.7, Math.max(2.6, th - 2.4), z);
      T.band(trim, -7.3, 7.3, z - 0.5, z, y0 + th - 0.95, [[0.1, 0.28], [0.3, 0.28]]);
    }
    // Porta alla base
    pane(T, PBR.wood(0x4a3222), trim, 0, 0.05, 2.8, 5, z, 'pointed', 0.5, 0.7);
    // Camera dell'orologio: quadrante in una cornice dorata, spigoli e cornicione
    T.P(opale, new THREE.CircleGeometry(6.35, 56), 0, H + 8.8, -8.82, 0, Math.PI, 0, { uv: 'keep' }); T.P(oro, new THREE.TorusGeometry(6.5, 0.3, 10, 64), 0, H + 8.8, -8.8);
    for (const e of [-1, 1]) { T.box(trim, e * 8.05 - 0.75, e * 8.05 + 0.75, H, top, -8.95, -8.4); for (const f of [-1, 1]) T.P(oro, new THREE.TorusGeometry(0.72, 0.13, 8, 20), e * 5.9, H + 8.8 + f * 5.9, -8.62); }
    T.band(trim, -8.5, 8.5, -8.5, -7, H - 1.1, [[0.12, 0.36], [0.4, 0.36], [0.62, 0.38]]); T.dentils(trim, -8.4, 8.4, top - 1.05, -8.5, { s: 0.44, h: 0.6, d: 0.5, gap: 0.4 }); T.band(trim, -8.5, 8.5, -8.5, -7, top - 0.45, [[0.5, 0.4], [0.85, 0.34]]);
    // Abbaini della cuspide
    T.box(trim, -2, 2, top + 0.3, top + 5, -7.3, -3.4); pane(T, vetri[1], trim, 0, top + 1, 1.7, 3.3, -7.3, 'pointed', 0.26, 0.2); T.pediment(trim, 0, top + 5, 4.8, 3, -7.3, 3.9);
    const c = new THREE.ConeGeometry(0.95, 6.4, 6); B.add(trim, c, tx + (q % 3 ? 1 : -1) * 8.1, top + 4.6, (q < 2 ? 1 : -1) * 8.1); B.add(trim, new THREE.BoxGeometry(1.7, 1.6, 1.7), tx + (q % 3 ? 1 : -1) * 8.1, top + 0.9, (q < 2 ? 1 : -1) * 8.1);
  }
  for (const [r, y] of [[0.8, top + 30.2], [0.46, top + 32.4]]) B.add(oro, new THREE.SphereGeometry(r, 16, 12), tx, y, 0);
  B.add(oro, new THREE.CylinderGeometry(0.08, 0.16, 5, 8), tx, top + 33, 0); B.add(oro, new THREE.BoxGeometry(1.5, 0.14, 0.14), tx, top + 34.6, 0);
  if (P.hall !== false) palace(K, { cx: -18, hw: 40, hd: 12, h: 26, bays: 12, trim, vetri, rnd });
}

/** Palazzo gotico: campate con contrafforti e pinnacoli, due ordini di finestre, merlatura e tetto d'ardesia. */
function palace(K, { cx, hw, hd, h, bays, trim, vetri, rnd }) {
  const bw = (hw * 2) / bays, tetto = floodlit(BM.alu(0x55606a, { size: 3, nx: 4, ny: 3, rough: 0.55, metal: 0.2, key: 'tetto' }), { k: 0.2 });
  for (const s of [0, 1]) {
    const T = K.at(cx, 0, 0, s * Math.PI), z = -hd;
    for (let i = 0; i <= bays; i++) { const x = -hw + i * bw, k = i % 3 ? 0 : 0.35; T.box(trim, x - 0.5 - k, x + 0.5 + k, 0, h + 0.8, z - 0.9 - k, z); T.box(trim, x - 0.8 - k, x + 0.8 + k, 0, 1.4, z - 1.3 - k, z); T.P(trim, new THREE.ConeGeometry(0.8 + k, 4.4 + k * 4, 4), x, h + 3 + k * 2, z - 0.4, 0, Math.PI / 4, 0); }
    for (let i = 0; i < bays; i++) {
      const x = -hw + (i + 0.5) * bw;
      for (const [y, wh] of [[2, 8], [13, 9.6]]) for (const e of [-1, 1]) pane(T, vetri[rnd() < 0.5 ? 1 : 0], trim, x + e * 1.25, y, 1.6, wh, z, 'pointed', 0.22, 0.22);
      for (let k = 0; k < 4; k++) T.box(trim, x - bw / 2 + 1 + k * (bw - 1.2) / 4, x - bw / 2 + 1.75 + k * (bw - 1.2) / 4, h + 0.5, h + 1.5, z - 0.35, z + 0.15);
    }
    T.band(trim, -hw, hw, z, z + 0.4, 11, [[0.16, 0.3], [0.36, 0.3]]); T.band(trim, -hw, hw, z, z + 0.4, h - 0.7, [[0.2, 0.4], [0.5, 0.4], [0.35, 0.4]]);
  }
  const s = new THREE.Shape([new THREE.Vector2(-hd + 1, 0), new THREE.Vector2(hd - 1, 0), new THREE.Vector2(0, 8)]);
  K.P(tetto, new THREE.ExtrudeGeometry(s, { depth: hw * 2 - 1, bevelEnabled: false }), cx - hw + 0.5, h, 0, 0, HALF_PI, 0);
}

/** Grattacielo art déco: costoloni fino in cima, finestre a griglia, corona ad archi d'acciaio e atrio dorato. */
function spire({ K, B }) {
  const T1 = canvasTexture('torre-deco', 512, towerArt(false), { srgb: true }), T2 = canvasTexture('torre-deco-notte', 512, towerArt(true), { srgb: true });
  for (const t of [T1, T2]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; }
  const win = nightLit(new THREE.MeshStandardMaterial({ map: T1, emissiveMap: T2, emissive: 0xffffff, emissiveIntensity: 1.1, roughness: 0.34, metalness: 0.2 })), rib = conci(0xc6c4bd, { size: 4, nx: 2, ny: 4, key: 'conci2' }), steel = metal(0xc8cbd0, 0.22), oro = metal(0xcf9f48, 0.26), luce = nightLit(new THREE.MeshStandardMaterial({ color: 0xe8dcc0, emissive: 0xffd9a0, emissiveIntensity: 2.2, roughness: 0.4 })), vetro = glass(1);
  for (let q = 0; q < 4; q++) {
    const T = K.at(0, 0, 0, q * HALF_PI);
    for (const [half, y0, y1, n] of [[17, 12, 160, 5], [13, 160, 200, 4], [8, 200, 226, 3]]) {
      const w = (half * 2) / n;
      for (let i = 0; i < n; i++) sheet(T, win, -half + i * w + 0.7, -half + (i + 1) * w - 0.7, y0, y1 - 1.6, -half - 0.06, w - 1.4, 15);
      for (let i = 0; i <= n; i++) { const x = -half + i * w, tall = i === 0 || i === n ? 0 : 2.6; T.box(rib, x - 0.7, x + 0.7, y0, y1 + tall, -half - 0.62, -half + 0.4); T.P(steel, new THREE.ConeGeometry(0.9, 2.4, 4), x, y1 + tall + 1.2, -half - 0.1, 0, Math.PI / 4, 0); }
      T.band(rib, -half, half, -half, -half + 0.5, y1 - 1.6, [[0.3, 0.5], [0.8, 0.5], [0.5, 0.6]]);
      // Aquile d'acciaio agli angoli dei ripiani
      T.P(steel, new THREE.BoxGeometry(1.3, 1.1, 4.4), -half - 0.6, y1 - 3.4, -half - 0.6, 0.12, Math.PI / 4, 0); T.P(steel, new THREE.ConeGeometry(0.7, 1.8, 6), -half - 2.6, y1 - 3.6, -half - 2.6, -HALF_PI, Math.PI / 4, 0);
    }
    // Corona: archi concentrici con le finestre triangolari illuminate
    for (let i = 0; i < 4; i++) {
      const r = 7.6 - i * 1.55, y = 226 + i * 4.3, z = -(8.1 - i * 1.7), s = opening(0, y, r * 2, r * 1.42, 'round', THREE.Shape);
      T.P(steel, new THREE.ExtrudeGeometry(s, { depth: 1.7, bevelEnabled: false, curveSegments: 18 }), 0, 0, z);
      for (let k = 0; k < 7 - i; k++) { const a = Math.PI * ((k + 0.5) / (7 - i)), rr = r * 0.72, t = new THREE.Shape([new THREE.Vector2(-r * 0.12, -r * 0.12), new THREE.Vector2(r * 0.12, -r * 0.12), new THREE.Vector2(0, r * 0.2)]); T.P(luce, new THREE.ShapeGeometry(t), Math.cos(a) * rr, y + r * 0.42 + Math.sin(a) * rr, z - 0.04, 0, Math.PI, a - HALF_PI, { uv: 'keep' }); }
    }
    // Atrio: vetrate tra pilastri di granito, pensilina e fregio dorato
    const nero = PBR.metal(0x1d1f23, { rough: 0.3 });
    for (let i = 0; i <= 8; i++) { const x = -22 + i * 5.5; T.box(rib, x - 0.6, x + 0.6, 0, 11.4, -22.6, -22); T.box(oro, x - 0.18, x + 0.18, 1.2, 10.4, -22.72, -22.6); }
    for (let i = 0; i < 8; i++) { const x = -22 + (i + 0.5) * 5.5; T.box(vetro, x - 2.1, x + 2.1, 0.5, 8.4, -22.1, -22.02); T.box(nero, x - 0.06, x + 0.06, 0.5, 8.4, -22.2, -22.1); T.box(nero, x - 2.1, x + 2.1, 3.5, 3.62, -22.2, -22.1); for (let k = 0; k < 5; k++) T.P(oro, new THREE.BoxGeometry(0.14, 1.9 - Math.abs(k - 2) * 0.4, 0.16), x - 1 + k * 0.5, 9.8, -22.1); }
    T.band(rib, -22, 22, -22, -21.6, 11.4, [[0.5, 0.4], [0.9, 0.36], [0.6, 0.4]]);
    if (q === 2) { T.box(nero, -6.4, 6.4, 4.1, 4.7, -25.4, -22); T.box(luce, -6.2, 6.2, 4.02, 4.1, -25.2, -22.2); T.box(oro, -6.5, 6.5, 4.3, 4.5, -25.5, -22); }
  }
}

/** Torre della televisione: fasce di vetro sulla sfera, anelli, antenna a bande bianche e rosse, padiglione alla base. */
function tvtower({ K, B }) {
  const steel = metal(0xb9c0c7, 0.26), vetro = glass(1.5), bianco = floodlit(BM.paint(0xe9e9e6, { rough: 0.4 })), rosso = nightLit(new THREE.MeshStandardMaterial({ color: 0x5a0f0c, emissive: 0xff2a1c, emissiveIntensity: 2.4 }), 0.25), cemento = conci(0xb4b3ae, { size: 6, nx: 2, ny: 2 });
  for (const [y, h] of [[194.6, 2.1], [200.4, 2.1]]) { const r = Math.sqrt(18.1 ** 2 - (y + h / 2 - 200) ** 2); B.add(vetro, new THREE.CylinderGeometry(r, r, h, 64, 1, true), 0, y + h / 2, 0); for (const e of [0, 1]) B.add(steel, new THREE.TorusGeometry(r + 0.12, 0.26, 8, 64), 0, y + e * h, 0, HALF_PI); for (let i = 0; i < 40; i++) { const a = (i / 40) * TAU; B.add(steel, new THREE.BoxGeometry(0.16, h, 0.24), Math.sin(a) * (r + 0.06), y + h / 2, Math.cos(a) * (r + 0.06), 0, a, 0); } }
  for (const y of [186, 189, 208, 212]) { const r = Math.sqrt(Math.max(1, 18.05 ** 2 - (y - 200) ** 2)); B.add(steel, new THREE.TorusGeometry(r, 0.12, 6, 56), 0, y, 0, HALF_PI); }
  B.add(steel, new THREE.CylinderGeometry(6.4, 5.2, 4, 28), 0, 181.4, 0); B.add(steel, new THREE.CylinderGeometry(5, 6.6, 3.4, 28), 0, 219, 0);
  for (let i = 0; i < 5; i++) B.add(bianco, new THREE.CylinderGeometry(2.1 - i * 0.25, 2.3 - i * 0.25, 5.4, 16), 0, 224.6 + i * 11, 0);
  for (const y of [222, 246, 278.5]) B.add(rosso, new THREE.SphereGeometry(0.6, 12, 8), 0, y, y > 270 ? 0 : 2.6 - (y - 222) * 0.03);
  for (let i = 1; i < 12; i++) { const y = i * 15.5, r = 8 - (y / 200) * 3.5 + 0.06; B.add(cemento, new THREE.CylinderGeometry(r, r + 0.03, 0.5, 32, 1, true), 0, y, 0); for (let q = 0; q < 4; q++) B.add(vetro, new THREE.BoxGeometry(0.7, 1.7, 0.16), Math.sin(q * HALF_PI) * r, y + 6, Math.cos(q * HALF_PI) * r, 0, q * HALF_PI, 0); }
  // Padiglione d'ingresso a raggiera
  for (let i = 0; i < 6; i++) { const T = K.at(0, 0, 0, (i / 6) * TAU); T.box(cemento, -11.4, 11.4, 6.2, 7, -22.6, -14); T.box(vetro, -8.6, 8.6, 0.4, 6.1, -19.5, -19.3); for (let k = 0; k < 7; k++) T.box(steel, -8.7 + k * 2.9, -8.5 + k * 2.9, 0, 6.2, -19.7, -19.2); for (const e of [-1, 1]) T.P(cemento, new THREE.CylinderGeometry(0.34, 0.5, 6.4, 12), e * 9.6, 3.1, -21.8); T.P(steel, new THREE.BoxGeometry(22, 0.3, 0.4), 0, 6.9, -22.7); }
}

/** Trave squadrata tra due punti (coordinate locali della faccia). */
const V0 = new THREE.Vector3(), V1 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), QT = new THREE.Quaternion();
function beam(T, mat, a, b, s) {
  V0.set(...a); V1.set(...b).sub(V0); const l = V1.length(), g = new THREE.BoxGeometry(s, l, s);
  g.applyQuaternion(QT.setFromUnitVectors(UP, V1.divideScalar(l))).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  T.P(mat, g);
}

/** Torre di ferro: gambe a traliccio, crociere su ogni faccia, balconate con padiglioni di vetro, arconi e luci serali. */
function iron(k, H, W, tones, sc, flood) {
  const { K, B } = k, mats = tones.map((c) => floodlit(PBR.metal(c, { rough: 0.5, rep: 0.6 }), { h: H * 0.6, k: flood, tone: 0xffb05a })), vetro = glass(1.6), lampada = nightLit(new THREE.MeshStandardMaterial({ color: 0xbfae8c, emissive: 0xffdc9c, emissiveIntensity: 5, roughness: 0.4 }));
  const half = (y) => (W * Math.pow(Math.max(0, 1 - y / H), 1.6) + 2) / 2, mat = (y) => mats[tones.length > 1 ? Math.floor(y / (H / 14)) % 2 : 0], N = 26, top = H * 0.93;
  for (let q = 0; q < 4; q++) {
    const T = K.at(0, 0, 0, q * HALF_PI);
    for (let i = 0; i < N; i++) {
      const y0 = (i / N) * top, y1 = ((i + 1) / N) * top, a = half(y0), b = half(y1), m = mat(y0), s = sc * (0.62 - 0.34 * (i / N));
      if (y1 < H * 0.44) {
        // Gamba: corrente interno, traversi e croci
        const p = a * 0.36, r = b * 0.36;
        for (const e of [-1, 1]) { beam(T, m, [e * (a - p), y0, -a], [e * (b - r), y1, -b], s * 1.5); beam(T, m, [e * a, y0, -a], [e * (b - r), y1, -b], s); beam(T, m, [e * (a - p), y0, -a], [e * b, y1, -b], s); beam(T, m, [e * a, y1 * 0.5 + y0 * 0.5, -(a + b) / 2], [e * ((a + b) / 2 - (p + r) / 2), (y0 + y1) / 2, -(a + b) / 2], s * 0.8); beam(T, m, [e * b, y1, -b], [e * (b - r), y1, -b], s); }
      } else { beam(T, m, [-a, y0, -a], [b, y1, -b], s); beam(T, m, [a, y0, -a], [-b, y1, -b], s); beam(T, m, [-b, y1, -b], [b, y1, -b], s); if (a > 3) beam(T, m, [0, y0, -a], [0, y1, -b], s * 0.7); }
      for (const e of [-1, 1]) T.P(lampada, new THREE.OctahedronGeometry(0.34 * sc, 0), e * (b + 0.4), y1, -b - 0.4); if (i % 2 && y1 > H * 0.44) T.P(lampada, new THREE.OctahedronGeometry(0.3 * sc, 0), 0, y1, -b - 0.5);
    }
    // Arconi: due nervature e la grata tra l'una e l'altra
    const R = W * 0.32, z = -W * 0.47, m = mats[0];
    for (const [f, d] of [[1.1, 0.5], [0.9, 0.4]]) T.P(m, new THREE.TorusGeometry(R * f, sc * d, 6, 40, Math.PI), 0, 0, z, 0, 0, 0, { sy: 1.15 });
    for (let i = 1; i < 30; i++) { const a = (i / 30) * Math.PI, c = Math.cos(a) * R, s = Math.sin(a) * R * 1.15; beam(T, m, [c * 0.9, s * 0.9, z], [c * 1.1, s * 1.1, z], sc * 0.26); if (i < 29) { const n = ((i + 1) / 30) * Math.PI; beam(T, m, [c * 1.1, s * 1.1, z], [Math.cos(n) * R * 0.9, Math.sin(n) * R * 1.035, z], sc * 0.2); } }
    // Balconate: mensole, parapetto, padiglioni vetrati ai primi due piani
    for (const [lv, pav] of [[3, 1], [6, 1], [9, 0], [12, 0]]) {
      const y = (H * lv) / 14, w = half(y) + 1.5, g = mat(y); if (w < 2) continue;
      T.box(g, -w - 0.5, w + 0.5, y - 1.5, y - 0.7, -w - 0.5, -w + 0.4); T.box(g, -w - 0.5, w + 0.5, y + 1.86, y + 2, -w - 0.42, -w - 0.28);
      const n = Math.max(6, Math.round(w / 0.9)); for (let i = 0; i <= n; i++) { const x = -w - 0.35 + (i / n) * (w * 2 + 0.7); T.box(g, x - 0.05, x + 0.05, y + 0.7, y + 1.9, -w - 0.4, -w - 0.3); }
      for (let i = 0; i <= n / 2; i++) { const x = -w + (i / Math.floor(n / 2)) * w * 2; beam(T, g, [x, y - 2.9, -w + 1.2], [x, y - 0.8, -w - 0.4], sc * 0.22); }
      if (pav) { const c = w * 0.52; T.box(vetro, -c, c, y + 0.8, y + 4.3, -w + 2.2, -w + 2.4); T.box(g, -c - 0.4, c + 0.4, y + 4.3, y + 4.8, -w + 1.6, -w + 6); for (let i = 0; i <= 10; i++) T.box(g, -c + (i / 10) * c * 2 - 0.1, -c + (i / 10) * c * 2 + 0.1, y + 0.7, y + 4.4, -w + 2.1, -w + 2.3); }
    }
    // Zoccoli di pietra sotto le gambe
    const px = half(0); for (const e of q < 2 ? [-1, 1] : []) { const c = conci(0xbdb5a4), Z = q ? 1 : -1; B.add(c, new THREE.BoxGeometry(sc * 5, 2, sc * 5), e * px, 1, Z * px); }
  }
  for (const y of [H * 0.93, H * 0.99, H * 1.115]) B.add(lampada, new THREE.SphereGeometry(0.7 * sc, 12, 8), 0, y, y > H ? 0 : 1.6);
}

/* =====================================================================
   Statua del Redentore
   ===================================================================== */
function statueRio({ K, B }) {
  const pietra = floodlit(BM.ashlar(stoneTone(0xe6e3d8), { size: 1.1, nx: 4, ny: 8, rough: 0.62, key: 'conci3' }), { h: 40 }), trim = conci(0xb9b0a0), bronzo = PBR.metal(0x6b4b2a, { rough: 0.4 }), H = 28, y0 = 10.6;
  const parts = [], fold = (t, a) => 1 + (0.075 * Math.cos(a * 9 + 0.6 + Math.sin(t * 5) * 0.5) + 0.04 * Math.cos(a * 15 - 1)) * Math.max(0.12, 1 - t * 1.15);
  parts.push(drape([[0.128, 0], [0.13, 0.03], [0.116, 0.12], [0.108, 0.26], [0.102, 0.4], [0.1, 0.52], [0.108, 0.62], [0.116, 0.7], [0.11, 0.755], [0.074, 0.79], [0.036, 0.808], [0.03, 0.84]], fold, { seg: 72, sz: 0.74 }));
  // Mantello che scende dalla spalla sinistra e attraversa il busto
  parts.push(drape([[0.137, 0.1], [0.131, 0.24], [0.122, 0.4], [0.12, 0.54], [0.126, 0.66], [0.121, 0.75], [0.08, 0.796]], (t, a) => 1 + 0.06 * Math.cos(a * 11 + t * 4), { seg: 46, sz: 0.76, a0: 0.75, a1: TAU - 1.6 }));
  for (const e of [-1, 1]) {
    // Manica larga: sezione ovale che pende verso il basso, con le pieghe
    const pos = [], idx = [], N = 26, M = 22;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) {
      const s = i / N, a = (j / M) * TAU, up = Math.cos(a), hang = up < 0 ? 1.75 - s * 0.5 + 0.5 * Math.sin(s * Math.PI) : 1, ry = (0.036 - s * 0.012) * hang * (1 + 0.06 * Math.cos(s * 34 + a)), rz = (0.05 - s * 0.022) * (1 + 0.08 * Math.cos(s * 30 + a * 2));
      pos.push(e * (0.07 + s * 0.345), 0.752 + s * 0.012 + up * ry, Math.sin(a) * rz * e);
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const p = i * (M + 1) + j, q = p + M + 1; idx.push(p, q, p + 1, q, q + 1, p + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); parts.push(g.toNonIndexed());
    // Avambraccio e mano aperta, palmo in avanti
    parts.push(limb([e * 0.4, 0.763, 0], [e * 0.452, 0.765, 0.002], 0.017, 0.0125, 12), ball(0.018, e * 0.466, 0.765, 0.003, 1.25, 1, 0.55, 12, 8));
    for (let f = 0; f < 4; f++) parts.push(limb([e * 0.482, 0.7755 - f * 0.0066, 0.003], [e * (0.514 - Math.abs(f - 1.4) * 0.004), 0.777 - f * 0.0074, 0.006], 0.0036, 0.0028, 6));
    parts.push(limb([e * 0.464, 0.779, 0.008], [e * 0.476, 0.794, 0.014], 0.004, 0.003, 6));
  }
  // Testa china, capelli sulle spalle, barba
  parts.push(limb([0, 0.8, 0], [0, 0.856, 0.008], 0.022, 0.018, 12), ball(0.034, 0, 0.884, 0.014, 0.86, 1.22, 0.98, 22, 16), ball(0.0385, 0, 0.892, -0.002, 1, 1.12, 0.95, 20, 14), ball(0.013, 0, 0.848, 0.034, 1.3, 1.25, 0.9, 12, 8), ball(0.006, 0, 0.879, 0.05, 0.7, 1.3, 0.8, 8, 6), ball(0.02, 0, 0.898, 0.034, 1.1, 0.3, 0.6, 12, 6));
  for (const e of [-1, 1]) parts.push(ball(0.02, e * 0.027, 0.85, -0.004, 0.85, 2, 0.95, 12, 10), ball(0.016, e * 0.034, 0.815, 0.002, 0.9, 1.3, 0.8, 10, 8));
  // Piedi sotto la veste
  for (const e of [-1, 1]) parts.push(ball(0.02, e * 0.04, 0.008, 0.088, 0.9, 0.55, 1.7, 10, 8));
  const flat = parts.map((p) => { const q = p.index ? p.toNonIndexed() : p; for (const k of Object.keys(q.attributes)) if (k !== 'position') q.deleteAttribute(k); q.computeVertexNormals(); return q; });
  const fig = soften(mergeGeometries(flat)); fig.scale(H, H, H); B.add(pietra, fig, 0, y0, 0);
  // Piedistallo con la cappella: cornici, lesene d'angolo, portale
  B.add(trim, new THREE.CylinderGeometry(4.6, 4.9, 0.6, 40), 0, 10.3, 0);
  for (let q = 0; q < 4; q++) {
    const T = K.at(0, 0, 0, q * HALF_PI); for (const e of [-1, 1]) T.box(trim, e * 6.5 - 0.75, e * 6.5 + 0.75, 1.5, 9.4, -7.3, -7);
    T.band(trim, -7, 7, -7, -6.5, 1.5, [[0.5, 0.5], [0.3, 0.3]]); T.band(trim, -7, 7, -7, -6.5, 9.3, [[0.24, 0.3], [0.5, 0.3], [0.34, 0.24]]);
    if (q === 2) { pane(T, bronzo, trim, 0, 1.52, 2.4, 4.6, -7, 'round', 0.42, 0.4); T.box(bronzo, -1.7, 1.7, 7, 8.2, -7.12, -7); } else pane(T, glass(0.8), trim, 0, 3.4, 1.5, 3.4, -7, 'round', 0.26, 0.22);
  }
  // Balaustra attorno al belvedere
  for (let i = 0; i < 72; i++) { const a = (i / 72) * TAU; if (Math.abs(a - 0) < 0.17 || a > TAU - 0.17) continue; B.add(trim, new THREE.CylinderGeometry(0.09, 0.13, 0.85, 6), Math.sin(a) * 13.3, 1.95, Math.cos(a) * 13.3); }
  B.add(trim, new THREE.TorusGeometry(13.3, 0.15, 6, 80, TAU - 0.34), 0, 2.42, 0, HALF_PI, 0, HALF_PI + 0.17);
}

/* =====================================================================
   Archi, colonne, castelli, osservatorio
   ===================================================================== */
/** Arco sul mare (Gateway of India): vano ogivale, archi minori, gelosie traforate, torrette con cupolette. */
function gateway({ K, B, solid }) {
  const st = conci(0xc9a878, { size: 3.4, nx: 3, ny: 6 }), trim = conci(0xdcc096, { size: 2.4, nx: 2, ny: 5, key: 'conci2' }), buio = floodlit(new THREE.MeshStandardMaterial({ color: 0x3a2c1d, roughness: 0.95, side: THREE.DoubleSide })), oro = metal(0xd2a548, 0.28);
  const jali = canvasTexture('gelosia', 256, (g, w, h) => { g.fillStyle = '#b99565'; g.fillRect(0, 0, w, h); g.fillStyle = '#2b2016'; const s = w / 4; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { g.save(); g.translate((i + 0.5) * s, (j + 0.5) * s); for (let k = 0; k < 6; k++) { g.rotate(TAU / 6); g.beginPath(); g.moveTo(0, -s * 0.09); g.lineTo(s * 0.12, -s * 0.26); g.lineTo(0, -s * 0.42); g.lineTo(-s * 0.12, -s * 0.26); g.closePath(); g.fill(); } g.beginPath(); g.arc(0, 0, s * 0.055, 0, TAU); g.fill(); g.restore(); } }, { srgb: true }); jali.wrapS = jali.wrapT = THREE.RepeatWrapping; jali.needsUpdate = true;
  const gel = floodlit(new THREE.MeshStandardMaterial({ map: jali, roughness: 0.85 }));
  for (const s of [0, 1]) {
    const T = K.at(0, 0, 0, s * Math.PI), z = -8.2;
    T.wall(st, -25, 25, 0, 53, z, 1.4, [{ cx: 0, y: 0.03, w: 18.4, h: 39, kind: 'pointed' }, { cx: -17.4, y: 0.03, w: 7, h: 17, kind: 'pointed' }, { cx: 17.4, y: 0.03, w: 7, h: 17, kind: 'pointed' }], 24);
    T.surround(trim, 0, 0.03, 18.4, 39, 'pointed', 1.1, z, 0.5); T.surround(trim, 0, 0.03, 20.8, 40.4, 'pointed', 0.5, z, 0.9);
    for (const e of [-1, 1]) {
      const x = e * 17.4; T.surround(trim, x, 0.03, 7, 17, 'pointed', 0.7, z, 0.4); T.box(buio, x - 3.6, x + 3.6, 0, 17.4, z + 1.1, z + 1.3); sheet(T, gel, x - 3.4, x + 3.4, 0.2, 16, z + 1, 3.4, 3.4); solid(7.2, 18, 1, e * 17.4 * (s ? -1 : 1), 9, (s ? 1 : -1) * 7.4);
      sheet(T, gel, x - 3.5, x + 3.5, 23, 33, z - 0.03, 3.5, 3.5); T.surround(trim, x, 23, 7, 10, 'flat', 0.5, z, 0.34); T.surround(trim, x, 36, 7, 6.6, 'pointed', 0.5, z, 0.3); T.P(buio, new THREE.ShapeGeometry(opening(x, 36, 7, 6.6, 'pointed', THREE.Shape), 10), 0, 0, z - 0.02);
    }
    for (const [a, b] of [[-25, -10.8], [10.8, 25]]) T.band(trim, a, b, z, z + 1, 19.6, [[0.2, 0.4], [0.5, 0.4]]); T.band(trim, -25, 25, z, z + 1, 43.6, [[0.2, 0.5], [0.6, 0.5], [0.3, 0.4]]); T.dentils(trim, -25, 25, 50.6, z, { s: 0.7, h: 1.1, d: 0.6, gap: 0.6 }); T.band(trim, -25, 25, z, z + 1, 51.7, [[0.7, 0.5], [1.1, 0.5]]);
    for (let i = 0; i < 30; i++) T.P(trim, new THREE.ConeGeometry(0.7, 1.9, 4), -24 + i * (48 / 29), 53.9, z + 0.4, 0, Math.PI / 4, 0);
  }
  for (const e of [-1, 1]) { const T = K.at(0, 0, 0, e * HALF_PI); T.wall(st, -8.2, 8.2, 0, 53, -25, 0.9, [{ cx: 0, y: 0.03, w: 7, h: 17, kind: 'pointed' }]); T.surround(trim, 0, 0.03, 7, 17, 'pointed', 0.7, -25, 0.4); sheet(T, gel, -3.4, 3.4, 0.2, 16, -24.6, 3.4, 3.4); sheet(T, gel, -3.5, 3.5, 23, 33, -25.03, 3.5, 3.5); T.surround(trim, 0, 23, 7, 10, 'flat', 0.5, -25, 0.34); T.band(trim, -8.2, 8.2, -25, -24, 43.6, [[0.2, 0.5], [0.6, 0.5], [0.3, 0.4]]); }
  // Torrette ottagonali agli angoli, cupolette e puntali
  for (const x of [-1, 1]) for (const zz of [-1, 1]) for (const [cx, r, h] of [[x * 25, 2.5, 58], [x * 11.6, 1.7, 55]]) {
    const cz = zz * 8.2; B.add(trim, new THREE.CylinderGeometry(r, r * 1.08, h, 8), cx, h / 2, cz); for (const y of [19.8, 44, 52]) B.add(trim, new THREE.CylinderGeometry(r * 1.24, r * 1.12, 0.7, 8), cx, y, cz);
    for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU + TAU / 16; B.add(trim, new THREE.CylinderGeometry(0.16, 0.18, 2.6, 6), cx + Math.sin(a) * r * 0.86, h + 1.3, cz + Math.cos(a) * r * 0.86); }
    B.add(trim, new THREE.CylinderGeometry(r * 1.3, r * 1.1, 0.4, 16), cx, h + 2.7, cz); B.add(trim, new THREE.SphereGeometry(r * 1.02, 18, 10, 0, TAU, 0, HALF_PI), cx, h + 2.9, cz, 0, 0, 0, { sy: 1.25 }); B.add(oro, new THREE.ConeGeometry(0.16, 2.4, 8), cx, h + 5 + r, cz);
    solid(r * 2, 20, r * 2, cx, 10, cz);
  }
  // Cupola centrale bassa e volta del passaggio
  B.add(st, new THREE.CylinderGeometry(9, 9.4, 3.4, 32), 0, 54.4, 0); B.add(st, new THREE.SphereGeometry(9, 32, 12, 0, TAU, 0, HALF_PI), 0, 56, 0, 0, 0, 0, { sy: 0.7 }); B.add(oro, new THREE.ConeGeometry(0.3, 3.4, 8), 0, 63.8, 0);
}

/** Colonna monumentale: capitello, basamento con rilievi e la figura alata in cima. */
function column({ K, B, P, city }) {
  const st = conci(0xcfc4b0), trim = conci(0xe2d8c4, { size: 2.2, nx: 2, ny: 4, key: 'conci2' }), fig = metal(P.figure || 0xd6a73a, 0.3), bronzo = metal(0x6e5233, 0.42);
  const C = K.at(0, 0, 0, 0); C.column(trim, 0, 10, 0, { r: 2.95, h: 60.6, order: 'corinthian', cap: trim, base: trim, seg: 40, flutes: 20 }); B.add(trim, new THREE.CylinderGeometry(3.2, 3.8, 1.2, 24), 0, 71.2, 0); B.add(trim, new THREE.SphereGeometry(1.9, 24, 14), 0, 73.2, 0);
  const g = statue(city.length * 5 + 3, { female: 1, wings: city === 'cdmx' ? 1 : 0, pose: 'bless', head: city === 'riga' ? null : 'crown', attr: city === 'nicosia' ? 'staff' : 'palm' }); g.scale(9, 9, 9); B.add(fig, g, 0, 75.3, 0);
  for (let q = 0; q < 4; q++) { const T = K.at(0, 0, 0, q * HALF_PI + Math.PI / 4); T.box(st, -3.1, 3.1, 0, 7.4, -15.4, -11); T.band(trim, -3.1, 3.1, -15.4, -11, 7.4, [[0.2, 0.3], [0.45, 0.3]]); const s = statue(q + 20, { female: q % 2, pose: q % 2 ? 'book' : 'bless', attr: q % 2 ? 'book' : 'sword' }); s.scale(5, 5, 5); T.P(bronzo, s, 0, 8.2, -13.3, 0, Math.PI, 0); }
  for (let q = 0; q < 4; q++) { const T = K.at(0, 0, 0, q * HALF_PI); T.P(bronzo, new THREE.CylinderGeometry(13.05, 13.6, 4.6, 14, 1, true, -0.42 + Math.PI, 0.84), 0, 5, 0); }
  B.add(trim, new THREE.TorusGeometry(12.2, 0.4, 8, 64), 0, 9.9, 0, HALF_PI); B.add(trim, new THREE.TorusGeometry(14.1, 0.5, 8, 64), 0, 0.5, 0, HALF_PI);
}

/** Castello: merli e caditoie, feritoie, arco trionfale di marmo tra le torri dell'ingresso. */
function castle({ K, B, P, solid }) {
  const chiodi = ferro(), st = conci(P.color || 0x8f877a, { size: 3.4, nx: 3, ny: 7 }), marmo = floodlit(BM.marble(stoneTone(0xe9e4d8), 0x8f877c, { size: 3, n: 2, rough: 0.4, key: 'marmof', strength: 0.5 })), vetro = glass(1), legno = PBR.wood(0x3e2a1b);
  for (const [cx, cz] of [[-26, -18], [26, -18], [-26, 18], [26, 18]]) {
    for (let i = 0; i < 22; i++) { const a = (i / 22) * TAU, T = K.at(cx, 0, cz, a); T.box(st, -0.34, 0.34, 28.4, 30.2, -9.5, -8.1); T.P(st, new THREE.CylinderGeometry(0.34, 0.34, 0.68, 10), 0, 28.4, -9, 0, 0, HALF_PI); if (i % 2) T.box(st, -0.9, 0.9, 33, 35.2, -9.35, -8.35); }
    B.add(st, new THREE.CylinderGeometry(9.7, 9.7, 0.6, 40), cx, 30.4, cz); B.add(st, new THREE.CylinderGeometry(9.2, 9.9, 3, 40, 1, true), cx, 1.5, cz); B.add(st, new THREE.TorusGeometry(8.75, 0.3, 8, 40), cx, 8, cz, HALF_PI);
    for (let k = 0; k < 6; k++) { const T = K.at(cx, 0, cz, (k / 6) * TAU + 0.3); T.box(vetro, -0.22, 0.22, 14.4, 17, -8.62, -8.3); pane(T, vetro, marmo, 0, 21, 1.3, 2.8, -8.34, 'round', 0.24, 0.24); }
  }
  for (const [x0, x1, z, ry] of [[-18, 18, -22, 0], [-26, -8, -22, Math.PI], [8, 26, -22, Math.PI]]) { const T = K.at(0, 0, 0, ry); for (let x = x0 + 0.8; x < x1; x += 2.3) T.box(st, x, x + 1.25, 22, 23.9, z, z + 0.9); T.band(st, x0, x1, z, z + 0.4, 19.4, [[0.12, 0.3], [0.3, 0.3]]); for (let x = x0 + 5; x < x1 - 3; x += 6.2) pane(T, vetro, marmo, x, 11, 1.8, 3.8, z, 'flat', 0.3, 0.24); }
  for (const e of [-1, 1]) { const T = K.at(0, 0, 0, e * HALF_PI); for (let x = -9.2; x < 8.6; x += 2.3) T.box(st, x, x + 1.25, 22, 23.9, -30, -29.1); for (const x of [-6, 0, 6]) pane(T, vetro, marmo, x, 11, 1.8, 3.8, -30, 'flat', 0.3, 0.24); }
  // Arco trionfale: due ordini sovrapposti, colonne binate, attico con le nicchie e lunetta
  const T = K.at(0, 0, 0, Math.PI), z = -22.6;
  T.wall(marmo, -8, 8, 0, 33.6, z, 2.4, [{ cx: 0, y: 0.03, w: 6, h: 10.4, kind: 'round' }, { cx: 0, y: 14.4, w: 6, h: 8.4, kind: 'round' }], 22); for (const e of [-1, 1]) solid(5, 12, 5, e * 5.5, 6, 20.3);
  T.box(legno, -3.4, 3.4, 0, 11, z + 2.6, z + 2.9); for (let i = 0; i < 6; i++) for (let j = 0; j < 9; j++) T.P(chiodi, new THREE.SphereGeometry(0.1, 6, 4), -2.5 + i, 0.8 + j * 1.05, z + 2.56); solid(7, 12, 0.6, 0, 6, 19.9);
  T.surround(marmo, 0, 0.03, 6, 10.4, 'round', 0.6, z, 0.34); T.surround(marmo, 0, 14.4, 6, 8.4, 'round', 0.5, z, 0.3); T.box(marmo, -3.2, 3.2, 14, 23, z + 1.8, z + 2.4);
  for (const y of [0.05, 13.4]) for (const e of [-1, 1]) for (const x of [4.6, 7]) { T.box(marmo, e * x - 0.7, e * x + 0.7, y, y + 1.2, z - 1.35, z); T.column(marmo, e * x, y + 1.2, z - 0.72, { r: 0.42, h: 7.6, order: 'corinthian', cap: marmo, base: marmo, seg: 18 }); }
  T.band(marmo, -8, 8, z - 1.3, z, 11.4, [[0.1, 0.5], [0.24, 0.9], [0.6, 0.3], [0.8, 0.26]]); T.band(marmo, -8, 8, z - 1.3, z, 22.4, [[0.1, 0.5], [0.24, 0.9], [0.6, 0.3], [0.8, 0.26]]); T.dentils(marmo, -8.2, 8.2, 12.5, z - 1.5, { s: 0.22, h: 0.26, d: 0.2, gap: 0.2 });
  for (let i = 0; i < 4; i++) { const x = -5.4 + i * 3.6; T.P(vetro, new THREE.ShapeGeometry(opening(x, 25, 2.2, 5, 'round', THREE.Shape), 10), 0, 0, z - 0.02); T.surround(marmo, x, 25, 2.2, 5, 'round', 0.3, z, 0.3); const s = statue(40 + i, { female: i % 2, pose: i % 2 ? 'pray' : 'bless', attr: [null, 'staff', 'sword', 'palm'][i], lite: true }); s.scale(3.7, 3.7, 3.7); T.P(marmo, s, x, 25.2, z - 0.42, 0, Math.PI, 0); }
  T.band(marmo, -8, 8, z, z + 1, 31.4, [[0.2, 0.3], [0.5, 0.3]]); T.pediment(marmo, 0, 33.6, 16.4, 4.4, z, 0.8, true); const cima = statue(51, { pose: 'bless', attr: 'staff', wings: 1, beard: false }); cima.scale(4, 4, 4); T.P(marmo, cima, 0, 38.1, z - 0.2, 0, Math.PI, 0);
}

/** Osservatorio: paraste e finestroni, portale con il fregio, cupole di rame a spicchi con la fenditura del telescopio. */
function observatory({ K, B }) {
  const st = conci(0xefece4, { size: 3, nx: 2, ny: 4, key: 'conci2', rough: 0.6 }), rame = metal(0x3f5f58, 0.4), bronzo = metal(0x6b4b2a, 0.36), vetri = [glass(0.2), glass(1.1)], buio = PBR.metal(0x14171a, { rough: 0.6 });
  for (const s of [0, 1]) {
    const T = K.at(0, 0, 0, s * Math.PI), z = -11;
    for (let i = 0; i <= 10; i++) { const x = -30 + i * 6; if (Math.abs(x) > 5) T.pilaster(st, x + (i === 0 ? 0.6 : i === 10 ? -0.6 : 0), 0, 12.2, z, { w: 1.1, d: 0.36 }); }
    for (let i = 0; i < 10; i++) { const x = -27 + i * 6; if (Math.abs(x) > 5) { pane(T, vetri[(i * 7 + s) % 3 ? 1 : 0], st, x, 2.4, 2.2, 7.6, z, 'flat', 0.26, 0.2); for (const y of [4.6, 7]) T.box(bronzo, x - 1.1, x + 1.1, y, y + 0.14, z - 0.14, z); T.box(bronzo, x - 0.07, x + 0.07, 2.4, 10, z - 0.14, z); } }
    T.band(st, -30, 30, z, z + 0.4, 12.2, [[0.18, 0.4], [0.3, 0.9], [0.7, 0.3], [0.9, 0.26]]); for (let i = 0; i < 74; i++) { const x = -29.6 + i * 0.81; T.box(bronzo, x, x + 0.5, 12.8, 12.95, z - 0.36, z); T.box(bronzo, x, x + 0.12, 12.8, 13.3, z - 0.36, z); T.box(bronzo, x + 0.26, x + 0.38, 13, 13.3, z - 0.36, z); }
    T.box(st, -5.4, 5.4, 0, 15.6, z - 1.3, z); pane(T, bronzo, st, 0, 0.05, 3.6, 7, z - 1.3, 'flat', 0.5, 0.4); for (const e of [-1, 1]) { T.pilaster(st, e * 3.8, 0, 13.6, z - 1.3, { w: 1, d: 0.4 }); T.P(vetri[1], new THREE.SphereGeometry(0.34, 14, 10), e * 2.9, 5.4, z - 1.9); } T.band(st, -5.4, 5.4, z - 1.3, z, 13.6, [[0.2, 0.5], [0.5, 0.4]]); T.pediment(st, 0, 15.6, 10.8, 2.2, z - 1.3, 0.6);
  }
  for (const x of [-26, 0, 26]) {
    const R = x ? 7.4 : 11.5, r = x ? 7 : 11, n = x ? 16 : 24; for (let i = 0; i < n; i++) { const T = K.at(x, 0, 0, (i / n) * TAU); if (i % 2) pane(T, vetri[1], st, 0, 15.6, 1.1, 3.4, -r - 0.02, 'round', 0.16, 0.16); else T.box(st, -0.28, 0.28, 14, 21.4, -r - 0.24, -r + 0.2); }
    B.add(st, new THREE.CylinderGeometry(r + 0.5, r + 0.2, 0.7, 48), x, 21.7, 0); B.add(rame, new THREE.TorusGeometry(R + 0.06, 0.22, 8, 60), x, 22.2, 0, HALF_PI);
    for (let i = 0; i < n; i++) { const rib = new THREE.TorusGeometry(R + 0.03, 0.09, 6, 22, HALF_PI); B.add(rame, rib, x, 22, 0, 0, (i / n) * TAU, 0); }
    // Fenditura del telescopio aperta verso il cielo
    const slit = new THREE.SphereGeometry(R + 0.07, 6, 16, HALF_PI - 0.1, 0.2, 0.16, 1.1); B.add(buio, slit, x, 22, 0); for (const e of [-1, 1]) { const g = new THREE.TorusGeometry(R + 0.12, 0.13, 6, 18, 1.12); B.add(rame, g, x, 22, 0, 0, -HALF_PI + e * 0.1, 0); } B.add(rame, new THREE.SphereGeometry(0.6, 14, 10), x, 22 + R, 0);
  }
}

const MAKERS = { lattice: (k) => iron(k, 300, 118, [0x6b5a46], 1.5, 6), redtower: (k) => iron(k, 220, 70, [0xd8452b, 0xe9e6e0], 1, 1.2), clocktower, spire, tvtower, statue: statueRio, arch: gateway, column, castle, observatory };

/** Dettagli del monumento della città: { group, solids: [[w, h, d, x, y, z, ry]] } oppure null. */
export function monumentDetail(style, city) {
  const make = MAKERS[style.landmark];
  if (!make) return null;
  const B = new PbrBatch(), solids = [], group = new THREE.Group();
  const K = classic((m, g, x, y, z, rx, ry, rz, o) => B.add(m, g, x, y, z, rx, ry, rz, o));
  make({ K, B, P: style.p || {}, city, solid: (w, h, d, x, y, z, ry = 0) => solids.push([w, h, d, x, y, z, ry]) });
  B.build(group);
  return { group, solids };
}
