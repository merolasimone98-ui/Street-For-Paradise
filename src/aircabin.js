// Cabina dell'aereo di linea (interno 'cabin' per i voli di flights.js): fusoliera a sezione curva con oblò svasati e
// tendine, cappelliere con sportelli, luci d'ambiente, sedili 3+3 (Economy) e 2+2 in pelle (Business) con schermo e
// tavolino, moquette, cucine di bordo con tende, segnale delle cinture, passeggeri. Fuori dall'oblò si vedono l'ala vera,
// i flap, il motore e l'aletta dell'aereo di aircraft.js e il mondo di airview.js: il sole entra dagli oblò e disegna
// macchie di luce sui sedili.
// Coordinate: pavimento a y = 0, si vola verso −Z, il lato destro è +X.
import * as THREE from 'three';
import { PBR, PbrBatch, softBox, pillowGeometry, rod } from './pbrtex.js';
import { BM, fitText } from './bigmat.js';
import { Aircraft, airlineMark, liveryMaterial } from './aircraft.js';
import { AIRLINES } from './airportdata.js';
import { CrowdBatch, CROWD } from './crowd.js';
import { WHEELS_Y } from './airview.js';
import { graphicsOf } from './graphics-quality.js';
import { loadSettings, MOBILE } from './settings.js';
import { getCity } from './birthdata.js';

const PITCH = 0.81, ROWS = 18, ROW0 = -4.5; // file di Economy
const BIZ = [-8.2, -7.1, -6.0], SPLIT = -5.25; // file di Business e tenda divisoria
const Z0 = -9.5, Z1 = 10.1; // pareti delle cucine
const SEAT_Y = 0.485;
const WIN = 0.533, WA = 0.128, WB = 0.19; // passo degli oblò, semiassi dell'apertura
const MY_ROW = 10, MY_BIZ = 1;

/* ---------- Profili della sezione (lato destro, dal pavimento al soffitto) ---------- */
const DADO = [[1.8, 0], [1.832, 0.2], [1.846, 0.42], [1.843, 0.6]];
const WIN_A = [1.843, 0.6], WIN_B = [1.612, 1.385];
const UPPER = [[1.612, 1.385], [1.55, 1.5], [1.47, 1.585], [1.4, 1.607]];
const PSU = [[1.4, 1.607], [1.2, 1.63], [1.0, 1.655]];
const DOOR = [[1.0, 1.655], [0.968, 1.67], [0.95, 1.71], [0.925, 1.8], [0.89, 1.91], [0.85, 2.01], [0.806, 2.09], [0.775, 2.125]];
const COVE = [[0.775, 2.125], [0.7, 2.168]];
const CEIL = [[0.7, 2.168], [0.45, 2.2], [0.2, 2.214], [0, 2.217]];

/** Fascia estrusa lungo la cabina seguendo un profilo: normali morbide verso l'interno; side −1 = lato sinistro. */
function band(prof, z0, z1, side = 1, lift = 0) {
  const n = prof.length, pos = [], nor = [], uv = [], idx = [], N = [];
  for (let i = 0; i < n; i++) {
    let nx = 0, ny = 0;
    for (const [a, b] of [[i - 1, i], [i, i + 1]]) if (a >= 0 && b < n) { const dx = prof[b][0] - prof[a][0], dy = prof[b][1] - prof[a][1], l = Math.hypot(dx, dy) || 1; nx -= dy / l; ny += dx / l; }
    const l = Math.hypot(nx, ny) || 1;
    N.push([nx / l, ny / l]);
  }
  let v = 0;
  for (let i = 0; i < n; i++) {
    if (i) v += Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]);
    for (const z of [z0, z1]) {
      pos.push((prof[i][0] + N[i][0] * lift) * side, prof[i][1] + N[i][1] * lift, z);
      nor.push(N[i][0] * side, N[i][1], 0);
      uv.push(z, v);
    }
  }
  for (let i = 0; i < n - 1; i++) { const a = i * 2, b = a + 1, c = a + 2, d = a + 3; if (side > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Contorno arrotondato (superellisse) di semiassi a × b. */
const outline = (a, b, n = 28) => Array.from({ length: n }, (_, i) => {
  const t = (i / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), e = 0.62;
  return [Math.sign(c) * Math.abs(c) ** e * a, Math.sign(s) * Math.abs(s) ** e * b];
});

/** Anelli [semiasse a, semiasse b, profondità] uniti: la svasatura dell'oblò (verso +Z chi guarda dalla cabina). */
function rings(list) {
  const n = 28, pos = [], uv = [], idx = [];
  list.forEach(([a, b, z], k) => outline(a, b, n).concat([outline(a, b, n)[0]]).forEach(([x, y], i) => { pos.push(x, y, z); uv.push(i / n, k); }));
  for (let k = 0; k < list.length - 1; k++) for (let i = 0; i < n; i++) { const a = k * (n + 1) + i, b = a + n + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Matrice dal piano della parete degli oblò (x lungo la cabina, y in alto, z verso l'interno) alla cabina. */
function wallMatrix(side, z) {
  const L = Math.hypot(WIN_B[0] - WIN_A[0], WIN_B[1] - WIN_A[1]), ex = (WIN_B[0] - WIN_A[0]) / L, ey = (WIN_B[1] - WIN_A[1]) / L, v = 0.43;
  const X = new THREE.Vector3(0, 0, side), Y = new THREE.Vector3(ex * side, ey, 0), Z = new THREE.Vector3(-ey * side, ex, 0);
  return new THREE.Matrix4().makeBasis(X, Y, Z).setPosition((WIN_A[0] + ex * v) * side, WIN_A[1] + ey * v, z);
}

/** Poltrona (rivolta verso −Z, origine a terra sotto la seduta): aggiunge i pezzi a un PbrBatch. */
function seatParts(b, M, x, w, biz) {
  const T = 0.2, back = (y) => 0.2 + (y - 0.46) * Math.tan(T); // asse dello schienale inclinato
  const at = (y, off) => [x, y - Math.sin(T) * off, back(y) + Math.cos(T) * off];
  const pad = biz ? M.leather : M.fabric, k = biz ? 1.15 : 1;
  b.add(pad, pillowGeometry(w - 0.03, 0.13 * k, 0.47, 0.045, 0.16, 2), x, 0.415, -0.02, 0.05);
  const bk = pillowGeometry(w - 0.04, 0.115 * k, 0.6, 0.045, 0.26, 2);
  bk.rotateX(-Math.PI / 2);
  b.add(pad, bk, ...at(0.8, 0), T);
  b.add(pad, softBox(w - 0.1, 0.2, 0.1, 0.045, 2), ...at(1.14, 0.005), T);
  for (const s of [-1, 1]) b.add(pad, softBox(0.045, 0.18, 0.12, 0.02, 1), x + s * (w / 2 - 0.055), 1.13, back(1.13) - 0.02, T, s * -0.25);
  b.add(M.cover, softBox(w - 0.13, 0.15, 0.108, 0.02, 1), ...at(1.165, 0.0), T);
  // Guscio, tasca, schermo
  b.add(M.shell, softBox(w - 0.03, 0.8, 0.035, 0.016, 1), ...at(0.83, 0.072), T);
  b.add(M.pocket, softBox(w - 0.1, 0.17, 0.028, 0.012, 1), ...at(0.54, 0.1), T);
  b.add(M.paper, softBox(w - 0.2, 0.2, 0.008, 0.002, 1), ...at(0.575, 0.094), T);
  b.add(M.dark, softBox(biz ? 0.4 : 0.285, biz ? 0.25 : 0.185, 0.02, 0.009, 1), ...at(1.03, 0.095), T);
  b.add(M.screen, new THREE.PlaneGeometry(biz ? 0.37 : 0.256, biz ? 0.22 : 0.152), ...at(1.033, 0.1062), T, 0, 0, { uv: 'keep' });
  // Cintura di sicurezza
  for (const s of [-1, 1]) b.add(M.belt, softBox(w * 0.3, 0.007, 0.046, 0.003, 1), x + s * w * 0.2, 0.492, 0.06, 0, s * 0.12, s * -0.05);
  b.add(M.metal, softBox(0.05, 0.014, 0.056, 0.004, 1), x, 0.5, 0.055);
}

/** Bracciolo tra due posti. */
function armrest(b, M, x, wide) {
  b.add(M.dark, softBox(wide, 0.04, 0.4, 0.017, 1), x, 0.64, 0.02);
  b.add(M.shell, softBox(wide * 0.55, 0.22, 0.07, 0.015, 1), x, 0.53, 0.2);
}

/** Struttura metallica: longheroni, gambe e rotaie a pavimento. */
function legs(b, M, x0, x1) {
  const w = x1 - x0, xm = (x0 + x1) / 2;
  for (const z of [-0.13, 0.15]) b.add(M.metal, rod(0.02, w - 0.04, 10), xm, 0.325, z, 0, 0, Math.PI / 2);
  for (const x of [x0 + 0.32, x1 - 0.32]) {
    b.add(M.metal, softBox(0.03, 0.36, 0.045, 0.012, 1), x, 0.17, -0.17, -0.2);
    b.add(M.metal, softBox(0.03, 0.38, 0.045, 0.012, 1), x, 0.17, 0.2, 0.32);
    b.add(M.metal, softBox(0.045, 0.02, 0.66, 0.006, 1), x, 0.012, 0.03);
  }
}

/**
 * Cabina. ctx.journey = { cls (1 Business, 2 Economy), airline (codice), from, to, seed }.
 * I.cabin = { seat, seatY, aisle, screen (canvas), drawMap, belt(on), mood(colore, k), bin (sportello), tray, ext (Aircraft), … }
 */
export function buildAirCabin(I, ctx) {
  const J = ctx.journey || {}, al = AIRLINES.find((a) => a.code === J.airline) || AIRLINES[0], biz = J.cls === 1;
  const q = graphicsOf(loadSettings()), G = new THREE.Group(), main = new THREE.Color(al.main), acc = al.accent === '#ffffff' ? al.main : al.accent;
  G.name = 'cabin';
  I.group.add(G);
  const M = {
    lining: PBR.plastic(0xe9ebec, { rough: 0.5, bump: 0.06 }), bright: PBR.plastic(0xf4f5f5, { rough: 0.34, clear: 0.25, bump: 0.04 }), psu: PBR.plastic(0xd9dcde, { rough: 0.55 }),
    carpet: BM.carpet(main.clone().lerp(new THREE.Color(0x20242c), 0.62).getHex(), { key: `cab${al.code}` }), aisle: BM.carpet(main.clone().lerp(new THREE.Color(0x3a4150), 0.35).getHex(), { key: `caba${al.code}` }),
    fabric: PBR.fabric(main.clone().lerp(new THREE.Color(0x39424f), 0.45).getHex(), { rep: 14, bump: 0.6 }), leather: PBR.leather(main.clone().lerp(new THREE.Color(0x2c2a2b), 0.55).getHex(), { rough: 0.5 }),
    cover: PBR.fabric(new THREE.Color(acc).getHex(), { rep: 10, bump: 0.3 }), shell: PBR.plastic(0x9da4ab, { rough: 0.5 }), pocket: PBR.webbing(0x2c3036, { rep: 26 }), paper: PBR.paper(0xdfe6ea),
    dark: PBR.plastic(0x1d2024, { rough: 0.38 }), metal: PBR.metal(0xb9bfc4, { rough: 0.36 }), belt: PBR.webbing(0x3a4048), seam: new THREE.MeshStandardMaterial({ color: 0x7d8388, roughness: 0.8 }),
    led: new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xdfeaff, emissiveIntensity: 1.3 }), glow: new THREE.MeshStandardMaterial({ color: 0x20280f, emissive: 0x9dff6a, emissiveIntensity: 0.5 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xdfeaf0, roughness: 0.06, transparent: true, opacity: 0.1, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.04 }),
    blind: PBR.plastic(0xd5d3cc, { rough: 0.6 }), curtain: PBR.fabric(main.clone().lerp(new THREE.Color(0x15181e), 0.35).getHex(), { rep: 8, sheen: 1 }), steel: PBR.metal(0xd2d7da, { rough: 0.26 }),
    wood: BM.panelWood(0x7a5a3c, { size: 1.2, ny: 6, key: 'cab', coat: 0.4 }),
  };
  // Schermi dei sedili: la mappa del volo, uguale per tutti
  const screen = document.createElement('canvas');
  screen.width = 512; screen.height = 304;
  const screenTex = new THREE.CanvasTexture(screen);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  screenTex.anisotropy = 4;
  M.screen = new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false });
  const myZ = biz ? BIZ[MY_BIZ] : ROW0 + MY_ROW * PITCH, seatX = biz ? 1.24 : 1.41;

  /* ---------- Fusoliera ---------- */
  const b = new PbrBatch(), K = { uv: 'keep' };
  const floor = new THREE.PlaneGeometry(3.62, Z1 - Z0);
  floor.rotateX(-Math.PI / 2);
  b.add(M.carpet, floor, 0, 0, (Z0 + Z1) / 2);
  const run = new THREE.PlaneGeometry(0.5, Z1 - Z0);
  run.rotateX(-Math.PI / 2);
  b.add(M.aisle, run, 0, 0.004, (Z0 + Z1) / 2);
  for (const s of [-1, 1]) {
    b.add(M.lining, band(DADO, Z0, Z1, s), 0, 0, 0, 0, 0, 0, K);
    b.add(M.lining, band(UPPER, Z0, Z1, s), 0, 0, 0, 0, 0, 0, K);
    b.add(M.psu, band(PSU, Z0, Z1, s), 0, 0, 0, 0, 0, 0, K);
    b.add(M.led, band(COVE, Z0, Z1, s), 0, 0, 0, 0, 0, 0, K);
    b.add(M.lining, band(CEIL, Z0, Z1, s), 0, 0, 0, 0, 0, 0, K);
    b.add(M.seam, band([[1.846, 0.43], [1.8445, 0.445]], Z0, Z1, s, 0.0015), 0, 0, 0, 0, 0, 0, K);
    b.add(M.glow, new THREE.BoxGeometry(0.022, 0.006, Z1 - Z0 - 0.4), s * 0.262, 0.006, (Z0 + Z1) / 2);
    // Griglie dell'aria sulla fascia bassa
    for (let z = Z0 + 0.4; z < Z1 - 0.2; z += WIN) for (let k = 0; k < 4; k++) b.add(M.seam, new THREE.BoxGeometry(0.004, 0.012, 0.3), s * (1.822 + k * 0.0035), 0.12 + k * 0.03, z, 0, 0, s * -0.12);
  }
  /* ---------- Oblò ---------- */
  const H = Math.hypot(WIN_B[0] - WIN_A[0], WIN_B[1] - WIN_A[1]);
  const first = myZ - 0.24; // un oblò proprio davanti al tuo posto, un po' avanti
  const kMin = Math.ceil((Z0 + 0.3 - first) / WIN), kMax = Math.floor((Z1 - 0.3 - first) / WIN);
  const zEdge = [first + (kMin - 0.5) * WIN, first + (kMax + 0.5) * WIN];
  const shape = () => {
    const s = new THREE.Shape([[-WIN / 2, -0.43], [WIN / 2, -0.43], [WIN / 2, H - 0.43], [-WIN / 2, H - 0.43]].map(([x, y]) => new THREE.Vector2(x, y)));
    s.holes.push(new THREE.Path(outline(WA + 0.03, WB + 0.034).reverse().map(([x, y]) => new THREE.Vector2(x, y))));
    return new THREE.ShapeGeometry(s, 1);
  };
  const pane = () => new THREE.ShapeGeometry(new THREE.Shape(outline(WA - 0.018, WB - 0.02).map(([x, y]) => new THREE.Vector2(x, y))), 1);
  const put = (mat, geo, m, uv = 'box') => { if (!geo.attributes.normal) geo.computeVertexNormals(); geo.applyMatrix4(m); b.add(mat, geo, 0, 0, 0, 0, 0, 0, { uv }); };
  for (const s of [-1, 1]) {
    for (let k = kMin; k <= kMax; k++) {
      const m = wallMatrix(s, first + k * WIN), mine = s > 0 && Math.abs(first + k * WIN - myZ) < 1.4;
      put(M.lining, shape(), m);
      put(M.bright, rings([[WA + 0.031, WB + 0.035, -0.002], [WA + 0.028, WB + 0.031, 0.008], [WA + 0.012, WB + 0.013, 0.009], [WA + 0.002, WB + 0.003, 0], [WA - 0.006, WB - 0.007, -0.03], [WA - 0.02, WB - 0.022, -0.095]]), m);
      put(M.glass, pane(), m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, -0.075)));
      // Tendina: alzata davanti a te, qualcuna abbassata qua e là
      const r = I.rng(), h = mine ? 0.03 : r < 0.2 ? WB * 2 : r < 0.42 ? WB * (0.5 + I.rng()) : 0.035;
      put(M.blind, softBox((WA + 0.01) * 2, h, 0.006, 0.002, 1), m.clone().multiply(new THREE.Matrix4().makeTranslation(0, WB + 0.004 - h / 2, -0.026)));
      if (h > 0.05) put(M.psu, softBox(0.07, 0.012, 0.012, 0.004, 1), m.clone().multiply(new THREE.Matrix4().makeTranslation(0, WB + 0.012 - h, -0.02)));
    }
    // Raccordi della parete oltre l'ultimo oblò
    for (const [a, c] of [[Z0, zEdge[0]], [zEdge[1], Z1]]) if (c - a > 0.01) b.add(M.lining, band([WIN_A, WIN_B], a, c, s), 0, 0, 0, 0, 0, 0, K);
  }
  /* ---------- Cappelliere: sportelli di 1,32 m, quello sopra di te si apre davvero ---------- */
  const BIN = 1.32, open = [myZ - BIN / 2 - 0.1, myZ + BIN / 2 - 0.1];
  const seams = [];
  for (let z = open[0]; z > Z0; z -= BIN) seams.push(z);
  for (let z = open[1]; z < Z1; z += BIN) seams.push(z);
  for (const s of [-1, 1]) {
    if (s < 0) b.add(M.bright, band(DOOR, Z0, Z1, s), 0, 0, 0, 0, 0, 0, K);
    else for (const [a, c] of [[Z0, open[0]], [open[1], Z1]]) b.add(M.bright, band(DOOR, a, c, s), 0, 0, 0, 0, 0, 0, K);
    for (const z of seams) b.add(M.seam, band(DOOR, z - 0.004, z + 0.004, s, 0.0016), 0, 0, 0, 0, 0, 0, K);
    for (let z = open[0] - BIN / 2; z > Z0 + 0.3; z -= BIN) b.add(M.metal, softBox(0.014, 0.03, 0.13, 0.005, 1), s * 0.956, 1.7, z, 0, 0, s * 0.3);
    for (let z = open[1] + BIN / 2; z < Z1 - 0.3; z += BIN) b.add(M.metal, softBox(0.014, 0.03, 0.13, 0.005, 1), s * 0.956, 1.7, z, 0, 0, s * 0.3);
    // Profilo dorato della compagnia sotto le cappelliere
    b.add(M.cover, band([[1.06, 1.647], [1.035, 1.65]], Z0, Z1, s, 0.0015), 0, 0, 0, 0, 0, 0, K);
  }
  b.add(M.metal, softBox(0.014, 0.03, 0.13, 0.005, 1), -0.956, 1.7, (open[0] + open[1]) / 2, 0, 0, -0.3);
  // Vano aperto: fondo e pareti scure, con una borsa già sistemata
  const well = PBR.plastic(0x8e959b, { rough: 0.7 });
  b.add(well, new THREE.BoxGeometry(0.62, 0.012, BIN), 1.29, 1.672, (open[0] + open[1]) / 2);
  b.add(well, new THREE.BoxGeometry(0.012, 0.46, BIN), 1.47, 1.88, (open[0] + open[1]) / 2);
  b.add(well, new THREE.BoxGeometry(0.7, 0.012, BIN), 1.13, 2.13, (open[0] + open[1]) / 2);
  for (const z of open) {
    // Paretina sagomata: resta dietro la curva dello sportello
    const s = new THREE.Shape([[1.46, 1.665], ...DOOR.slice(1, -1).map(([x, y]) => [x + 0.012, y]), [0.83, 2.125], [1.46, 2.125]].map(([x, y]) => new THREE.Vector2(x, y)));
    b.add(well, new THREE.ExtrudeGeometry(s, { depth: 0.01, bevelEnabled: false }), 0, 0, z - 0.005);
  }
  b.add(PBR.fabric(0x51604a, { rep: 9 }), softBox(0.36, 0.24, 0.36, 0.08, 2), 1.2, 1.8, open[0] + 0.25, 0, 0.2);
  const bin = new THREE.Group(), door = new PbrBatch(), pv = [0.79, 2.12];
  const dg = band(DOOR.map(([x, y]) => [x - pv[0], y - pv[1]]), open[0] + 0.003 - myZ, open[1] - 0.003 - myZ, 1), dg2 = dg.clone();
  { const ix = dg2.index.array, n = dg2.attributes.normal; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), 0); }
  door.add(M.bright, dg, 0, 0, 0, 0, 0, 0, K).add(M.psu, dg2, 0, 0, 0, 0, 0, 0, K).add(M.metal, softBox(0.014, 0.03, 0.13, 0.005, 1), 0.956 - pv[0], 1.7 - pv[1], (open[0] + open[1]) / 2 - myZ, 0, 0, 0.3);
  door.build(bin);
  bin.position.set(pv[0], pv[1], myZ);
  G.add(bin);
  /* ---------- Cucine di bordo ai due capi ---------- */
  const section = () => {
    const p = [...DADO, WIN_B, ...UPPER.slice(1), ...PSU.slice(1), ...DOOR.slice(1), ...COVE.slice(1), ...CEIL.slice(1)];
    const s = new THREE.Shape([...p, ...p.slice(0, -1).reverse().map(([x, y]) => [-x, y])].map(([x, y]) => new THREE.Vector2(x, y)));
    s.holes.push(new THREE.Path([[-0.4, 0.001], [-0.4, 1.98], [0.4, 1.98], [0.4, 0.001]].map(([x, y]) => new THREE.Vector2(x, y))));
    return new THREE.ShapeGeometry(s, 2);
  };
  for (const [z, d] of [[Z0, 1], [Z1, -1]]) {
    b.add(biz && d > 0 ? M.wood : M.lining, section(), 0, 0, z + d * 0.01, 0, d > 0 ? 0 : Math.PI);
    // Stipiti, parete di fondo con carrelli d'acciaio, piano di lavoro e macchina del caffè
    for (const s of [-1, 1]) b.add(M.metal, softBox(0.05, 1.98, 0.12, 0.015, 1), s * 0.42, 0.99, z);
    b.add(M.metal, softBox(0.9, 0.05, 0.12, 0.015, 1), 0, 2.0, z);
    const zb = z - d * 1.5;
    b.add(M.carpet, new THREE.BoxGeometry(3.4, 0.02, 1.5), 0, -0.012, z - d * 0.75);
    b.add(M.lining, new THREE.BoxGeometry(3.4, 2.3, 0.05), 0, 1.1, zb);
    b.add(M.led, new THREE.BoxGeometry(1.4, 0.02, 0.1), 0, 1.72, zb + d * 0.32);
    for (let k = -2; k <= 2; k++) {
      b.add(M.steel, softBox(0.31, 0.98, 0.5, 0.012, 1), k * 0.33, 0.52, zb + d * 0.28);
      b.add(M.dark, softBox(0.2, 0.03, 0.02, 0.006, 1), k * 0.33, 0.9, zb + d * 0.54);
      b.add(k % 2 ? M.steel : M.bright, softBox(0.31, 0.4, 0.34, 0.01, 1), k * 0.33, 1.95, zb + d * 0.2);
    }
    b.add(M.steel, softBox(1.75, 0.035, 0.56, 0.01, 1), 0, 1.04, zb + d * 0.3);
    b.add(M.dark, softBox(0.24, 0.36, 0.26, 0.02, 1), -0.4, 1.24, zb + d * 0.26);
    b.add(M.steel, new THREE.CylinderGeometry(0.06, 0.065, 0.17, 18), -0.4, 1.15, zb + d * 0.34);
    for (let k = 0; k < 5; k++) b.add(M.paper, new THREE.CylinderGeometry(0.036, 0.028, 0.09, 14), 0.1 + k * 0.09, 1.11, zb + d * 0.34);
    // Tenda raccolta di lato
    const cg = new THREE.PlaneGeometry(0.34, 1.9, 40, 6), cp = cg.attributes.position;
    for (let i = 0; i < cp.count; i++) cp.setZ(i, Math.sin(cp.getX(i) * 74) * 0.028 * (0.7 + 0.3 * Math.cos(cp.getY(i) * 1.6)));
    cg.computeVertexNormals();
    b.add(M.curtain, cg, d * 0.2, 1.0, z + d * 0.05, 0, d > 0 ? 0 : Math.PI);
  }
  M.curtain.side = THREE.DoubleSide;
  // Divisorio tra Business ed Economy: pannelli e tende ai lati del corridoio
  for (const s of [-1, 1]) {
    const p = [[0.33, 0.02], [1.79, 0.02], [1.835, 0.5], [1.77, 0.86], [1.55, 1.3], [0.36, 1.3]];
    const sh = new THREE.ExtrudeGeometry(new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.035, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 1, curveSegments: 1 });
    if (s < 0) sh.rotateY(Math.PI);
    b.add(M.wood, sh, 0, 0, SPLIT + (s < 0 ? 0.035 : 0));
    const cg = new THREE.PlaneGeometry(0.6, 0.42, 60, 2), cp = cg.attributes.position;
    for (let i = 0; i < cp.count; i++) cp.setZ(i, Math.sin(cp.getX(i) * 60) * 0.02);
    cg.computeVertexNormals();
    b.add(M.curtain, cg, s * 0.72, 1.62 - 0.12, SPLIT);
  }

  /* ---------- Sedili ---------- */
  const unit = (seats, w, x0, x1, lux) => {
    const u = new PbrBatch(), tmp = new THREE.Group();
    for (const x of seats) seatParts(u, M, x, w, lux);
    const wide = lux ? 0.12 : 0.052;
    for (let k = 0; k <= seats.length; k++) armrest(u, M, seats[0] - w / 2 + (k - 0.0) * (w + (lux ? 0.03 : 0.0)) - (lux ? 0.015 : 0), wide);
    legs(u, M, x0, x1);
    u.build(tmp);
    return tmp.children.map((m) => [m.geometry, m.material]);
  };
  const inst = (parts, spots) => {
    const m4 = new THREE.Matrix4();
    for (const [geo, mat] of parts) {
      const im = new THREE.InstancedMesh(geo, mat, spots.length);
      spots.forEach(([x, z], i) => im.setMatrixAt(i, m4.makeTranslation(x, 0, z)));
      im.castShadow = im.receiveShadow = mat !== M.screen;
      im.computeBoundingSphere();
      G.add(im);
    }
  };
  const eco = [-0.46, 0, 0.46], pair = [-0.34, 0.34], ecoZ = Array.from({ length: ROWS }, (_, i) => ROW0 + i * PITCH);
  inst(unit(eco, 0.46, -0.7, 0.7, false), ecoZ.flatMap((z) => [[-0.95, z], [0.95, z]]));
  inst(unit(pair, 0.64, -0.68, 0.68, true), BIZ.flatMap((z) => [[-0.95, z], [0.95, z]]));
  // Tavolini chiusi (quello davanti a te è a parte: si apre)
  const seatsAt = [], tables = [];
  for (const z of ecoZ) for (const s of [-1, 1]) for (const x of eco) seatsAt.push({ x: s * 0.95 + x, z, lux: false });
  for (const z of BIZ) for (const s of [-1, 1]) for (const x of pair) seatsAt.push({ x: s * 0.95 + x, z, lux: true });
  const front = myZ - (biz ? 1.1 : PITCH);
  for (const q2 of seatsAt) if (!(Math.abs(q2.x - (biz ? 1.29 : 1.41)) < 0.05 && Math.abs(q2.z - front) < 0.1)) tables.push(q2);
  const T = 0.2, tb = new THREE.InstancedMesh(softBox(0.38, 0.235, 0.018, 0.008, 1), M.shell, tables.length);
  { const m4 = new THREE.Matrix4(), e = new THREE.Quaternion().setFromEuler(new THREE.Euler(T, 0, 0)), one = new THREE.Vector3(1, 1, 1); tables.forEach((s, i) => tb.setMatrixAt(i, m4.compose(new THREE.Vector3(s.x, 0.76, s.z + 0.2 + 0.3 * Math.tan(T) + 0.098), e, one))); }
  tb.castShadow = tb.receiveShadow = true;
  tb.computeBoundingSphere();
  G.add(tb);
  // Il tuo tavolino, con il servizio di bordo che compare quando passa l'assistente
  const tray = new THREE.Group(), tp = new PbrBatch(), served = new THREE.Group(), sv = new PbrBatch();
  tp.add(M.shell, softBox(0.38, 0.018, 0.235, 0.008, 1), 0, 0, 0.1175).add(M.dark, new THREE.CylinderGeometry(0.036, 0.036, 0.002, 24), 0.12, 0.0095, 0.17);
  tp.build(tray);
  sv.add(PBR.clear(0xf6b040, { opacity: 0.86 }), new THREE.CylinderGeometry(0.03, 0.025, 0.07, 22), 0.12, 0.045, 0.17)
    .add(PBR.clear(0xe8f1f5, { opacity: 0.35 }), new THREE.CylinderGeometry(0.033, 0.026, 0.09, 22, 1, true), 0.12, 0.055, 0.17)
    .add(PBR.paper(0xffffff), softBox(0.1, 0.006, 0.1, 0.002, 1), -0.03, 0.013, 0.16, 0, 0.3)
    .add(PBR.plastic(new THREE.Color(acc).getHex(), { rough: 0.28, clear: 0.6 }), pillowGeometry(0.1, 0.028, 0.065, 0.01, 0.6, 2), -0.11, 0.028, 0.13, 0, 0.35);
  sv.build(served);
  served.visible = false;
  tray.add(served);
  tray.position.set(biz ? 1.29 : 1.41, 0.7, front + 0.2 + 0.24 * Math.tan(T) + 0.105);
  G.add(tray);
  const traySet = (k) => { tray.rotation.x = -(1 - k) * (Math.PI / 2 - T); };
  traySet(0);
  /* ---------- Segnali luminosi: cinture, numeri di fila, uscita ---------- */
  const at = document.createElement('canvas');
  at.width = 512; at.height = 512;
  const drawSigns = (belt) => {
    const g = at.getContext('2d');
    g.fillStyle = '#d9dcde'; g.fillRect(0, 0, 512, 512);
    // Pannello sopra i posti: cintura allacciata, vietato fumare, luci di lettura
    g.fillStyle = '#23272c'; g.beginPath(); g.roundRect(10, 10, 300, 108, 18); g.fill();
    g.strokeStyle = g.fillStyle = belt ? '#ffc35a' : '#474b50';
    g.lineWidth = 9;
    g.beginPath(); g.arc(86, 40, 13, 0, 7); g.fill();
    g.beginPath(); g.moveTo(52, 100); g.quadraticCurveTo(86, 54, 120, 100); g.stroke();
    g.beginPath(); g.moveTo(44, 78); g.lineTo(78, 92); g.moveTo(128, 78); g.lineTo(94, 92); g.stroke();
    g.fillRect(78, 82, 17, 17);
    g.strokeStyle = g.fillStyle = '#ff6a4d';
    g.beginPath(); g.arc(224, 64, 38, 0, 7); g.stroke();
    g.beginPath(); g.moveTo(197, 91); g.lineTo(251, 37); g.stroke();
    g.fillStyle = '#f3f4f5'; g.fillRect(202, 58, 38, 9); g.fillStyle = '#ffb060'; g.fillRect(240, 58, 7, 9);
    for (const x of [372, 456]) { const r = g.createRadialGradient(x, 64, 3, x, 64, 34); r.addColorStop(0, '#fffbe9'); r.addColorStop(0.55, '#ffe9b8'); r.addColorStop(0.6, '#7c8186'); r.addColorStop(1, '#a9aeb2'); g.fillStyle = r; g.beginPath(); g.arc(x, 64, 34, 0, 7); g.fill(); }
    // Numeri di fila
    for (let i = 0; i < 24; i++) fitText(g, String(i + 1), 26 + (i % 8) * 62, 160 + Math.floor(i / 8) * 44, 56, 34, { align: 'center', color: '#3a4047' });
    // Uscita
    g.fillStyle = '#0d8a4a'; g.fillRect(10, 290, 300, 90);
    fitText(g, 'EXIT', 160, 337, 280, 70, { align: 'center' });
    // Logo della compagnia
    g.fillStyle = al.main; g.fillRect(330, 280, 172, 222);
    airlineMark(g, al.mark, 416, 366, 120, al.accent);
    fitText(g, al.name.toUpperCase(), 416, 466, 158, 30, { align: 'center' });
    signTex.needsUpdate = true;
  };
  const signTex = new THREE.CanvasTexture(at);
  signTex.colorSpace = THREE.SRGBColorSpace;
  signTex.anisotropy = 4;
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, emissiveMap: signTex, emissive: 0xffffff, emissiveIntensity: 0.75, roughness: 0.5 });
  const decal = (x0, y0, w, h, sw, sh) => { const g = new THREE.PlaneGeometry(sw, sh), u = g.attributes.uv; for (let i = 0; i < 4; i++) u.setXY(i, (x0 + u.getX(i) * w) / 512, 1 - (y0 + (1 - u.getY(i)) * h) / 512); return g; };
  const rowNo = (z, i) => {
    for (const s of [-1, 1]) {
      const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(Math.PI / 2, 0, s * -0.115, 'ZYX')).setPosition(s * 1.19, 1.6265, z - 0.18);
      const p = decal(10, 10, 492, 108, 0.36, 0.079);
      p.applyMatrix4(m);
      b.add(signMat, p, 0, 0, 0, 0, 0, 0, K);
      const n = decal(26 + (i % 8) * 62 - 28, 160 + Math.floor(i / 8) * 44 - 20, 56, 40, 0.07, 0.05);
      b.add(signMat, n, s * 0.9515, 1.76, z - 0.2, 0, s * -Math.PI / 2, 0, K);
    }
  };
  BIZ.forEach((z, i) => rowNo(z, i));
  ecoZ.forEach((z, i) => rowNo(z, i + 3));
  for (const [z, d] of [[Z0, 1], [Z1, -1]]) b.add(signMat, decal(10, 290, 300, 90, 0.4, 0.12), 0, 2.09, z + d * 0.075, 0, d > 0 ? 0 : Math.PI, 0, K);
  b.add(signMat, decal(330, 280, 172, 222, 0.62, 0.8), 1.04, 1.12, Z0 + 0.03, 0, 0, 0, K);
  drawSigns(true);
  const meshes = b.build(G);
  for (const m of meshes) { if (m.material === M.led || m.material === M.glow || m.material === signMat || m.material === M.glass) m.castShadow = false; }

  /* ---------- Passeggeri: due blocchi di cinque file ripetuti lungo la cabina ---------- */
  const people = [], dens = MOBILE ? 0.42 : q.tier === 'low' ? 0.45 : 0.66;
  const block = (seed, rows, xs, pitch, skip) => {
    const cb = new CrowdBatch(seed, dens, !MOBILE && q.tier !== 'low'), g = new THREE.Group();
    for (let r = 0; r < rows; r++) for (const x of xs) { if (skip && skip(x, r)) continue; cb.sit(x, SEAT_Y, r * pitch + 0.02, Math.PI); }
    cb.build(g);
    return { g, cb };
  };
  const xsE = [-1.41, -0.95, -0.49, 0.49, 0.95, 1.41], xsB = [-1.29, -0.61, 0.61, 1.29];
  const place = (B, z) => { const c = B.used ? B.g.clone() : B.g; B.used = true; c.position.z = z; G.add(c); people.push(c); };
  const A = block((J.seed || 7) + 11, 5, xsE, PITCH), C = block((J.seed || 7) + 23, 4, xsE, PITCH);
  // La tua fila e quella davanti (lato destro) restano libere: ci passa l'inquadratura
  const mine = block((J.seed || 7) + 37, 3, xsE, PITCH, (x, r) => x > 0.3 && !(r === 0 && x > 1.2 && biz));
  place(A, ecoZ[0]);
  place(C, ecoZ[5]);
  if (biz) { place(A, ecoZ[9]); place(C, ecoZ[14]); } else { place(mine, ecoZ[9]); place(A, ecoZ[12]); }
  const bz = block((J.seed || 7) + 51, 3, xsB, 1.1, (x, r) => biz && x > 0.3 && r > 0);
  place(bz, BIZ[0]);

  /* ---------- Carrello delle bevande (lo spinge l'assistente di volo) ---------- */
  const cart = new THREE.Group(), cb = new PbrBatch(), CW = 0.3, CD = 0.8;
  cb.add(M.steel, softBox(CW, 0.86, CD, 0.02, 2), 0, 0.53, 0).add(M.shell, softBox(CW + 0.02, 0.05, CD + 0.03, 0.015, 1), 0, 0.98, 0).add(M.dark, softBox(CW - 0.05, 0.02, CD - 0.06, 0.006, 1), 0, 1.006, 0);
  for (const s of [-1, 1]) {
    cb.add(PBR.plastic(new THREE.Color(al.main).getHex(), { rough: 0.36, clear: 0.5 }), softBox(CW - 0.03, 0.8, 0.012, 0.004, 1), 0, 0.53, s * (CD / 2 + 0.002));
    cb.add(M.metal, softBox(0.02, 0.16, 0.024, 0.006, 1), 0.1, 0.62, s * (CD / 2 + 0.016));
    cb.add(M.dark, rod(0.012, CW - 0.04, 10), 0, 1.04, s * (CD / 2 - 0.01), 0, 0, Math.PI / 2);
    for (const x of [-0.11, 0.11]) cb.add(M.dark, new THREE.CylinderGeometry(0.045, 0.045, 0.03, 16), x, 0.045, s * 0.32, 0, 0, Math.PI / 2);
  }
  // Succhi, acqua, lattine, bicchieri impilati, caffettiera, tovaglioli
  const juice = [0xf28c1e, 0xc62f3a, 0xe9e2c4].map((c) => PBR.paper(c, { rough: 0.35 })), cup = PBR.plastic(0xf4f6f7, { rough: 0.25, clear: 0.5 });
  juice.forEach((m, i) => { cb.add(m, softBox(0.07, 0.2, 0.07, 0.004, 1), -0.09 + (i % 2) * 0.085, 1.115, -0.28 + Math.floor(i / 2) * 0.09, 0, i * 0.2); cb.add(cup, new THREE.CylinderGeometry(0.014, 0.014, 0.016, 14), -0.09 + (i % 2) * 0.085, 1.222, -0.28 + Math.floor(i / 2) * 0.09); });
  for (let i = 0; i < 3; i++) cb.add(PBR.clear(0xbfe4f2, { opacity: 0.55 }), new THREE.LatheGeometry([[0, 0], [0.034, 0], [0.036, 0.02], [0.035, 0.16], [0.026, 0.19], [0.013, 0.215], [0.013, 0.235], [0, 0.235]].map(([x, y]) => new THREE.Vector2(x, y)), 18), 0.09, 1.016, -0.3 + i * 0.085);
  for (let i = 0; i < 6; i++) cb.add(PBR.metal([0xc4202c, 0x1f5fae, 0x2c9d52][i % 3], { rough: 0.3 }), new THREE.CylinderGeometry(0.031, 0.031, 0.115, 18), -0.1 + (i % 2) * 0.07, 1.075, 0 + Math.floor(i / 2) * 0.072);
  for (const [x, z, n] of [[0.08, 0.02, 9], [0.08, 0.11, 7]]) for (let i = 0; i < n; i++) cb.add(cup, new THREE.CylinderGeometry(0.036, 0.028, 0.07, 18, 1, true), x, 1.05 + i * 0.011, z);
  cb.add(M.steel, new THREE.LatheGeometry([[0, 0], [0.055, 0], [0.058, 0.02], [0.05, 0.17], [0.038, 0.2], [0.04, 0.215], [0, 0.222]].map(([x, y]) => new THREE.Vector2(x, y)), 24), -0.02, 1.016, 0.27)
    .add(M.dark, new THREE.TorusGeometry(0.045, 0.009, 8, 18, 3.4), -0.075, 1.13, 0.27, 0, 0, 1.4).add(PBR.paper(0xffffff), softBox(0.1, 0.05, 0.1, 0.004, 1), 0.09, 1.042, 0.26);
  cb.build(cart);
  cart.visible = false;
  G.add(cart);

  /* ---------- L'aereo visto da fuori (ala, flap, motore, aletta) ---------- */
  const ext = new Aircraft(I.group);
  ext.root.rotation.order = 'YXZ';
  liveryMaterial(al);
  const state = { x: 0, y: WHEELS_Y, z: 0, h: Math.PI, pitch: 0, bank: 0, flaps: 0.6, gear: 1, thrust: 0.2, engines: true, lights: true, strobe: true, steer: 0 };

  /* ---------- Luci di bordo ---------- */
  I.ambient(0xf4f7ff, 0xa3a099, 0.72);
  const amb = I.group.children[I.group.children.length - 1];
  amb.position.set(0, 4e6, 0); // la direzione di una luce emisferica è la sua posizione nel mondo
  const lights = [-6.4, myZ - 0.6, 7.4].map((z) => I.light(0, 1.5, z, 0xe9f0ff, 1.3, { fixture: 'none', distance: 9 }));
  const day = new THREE.Color(0xe9f1ff), tmp = new THREE.Color();
  I.cabin = {
    group: G, al, biz, seat: { x: biz ? 1.29 : seatX, z: myZ, f: -1 }, seatY: SEAT_Y, myZ, Z0, Z1, ext, state, bin, binAt: { x: 1.2, y: 1.68, z: myZ - 0.02 }, tray, served, traySet, lights,
    row: biz ? MY_BIZ + 1 : MY_ROW + 4, letter: 'F', people, cart, amb,
    /** Sportello della cappelliera: 0 chiuso, 1 aperto. */
    binSet(k) { bin.rotation.z = k * 1.35; },
    belt(on) { if (this._belt !== on) { this._belt = on; drawSigns(on); } },
    _belt: true,
    /** Luce d'ambiente: colore e intensità (1 = piena). */
    mood(color, k) {
      tmp.set(color);
      M.led.emissive.copy(tmp);
      M.led.emissiveIntensity = 0.25 + 1.35 * k;
      for (const l of lights) { l.color.copy(tmp).lerp(day, 0.35); l.intensity = 0.2 + 1.1 * k; }
      amb.color.copy(tmp).lerp(day, 0.55);
      amb.intensity = 0.16 + 0.56 * k;
    },
    /** Mappa del volo sugli schermi: dati = { p, alt, kmh, eta, clock, title } già tradotti. */
    drawMap(d) { drawFlightMap(screen.getContext('2d'), screen.width, screen.height, J.from, J.to, al, d); screenTex.needsUpdate = true; },
    /** Fusoliera esterna: dalla cabina non fa ombra (il sole entra dagli oblò), da fuori sì. */
    outside(on) { G.visible = !on; ext.body.castShadow = on; },
    crowd(t) { CROWD.uT.value = t; },
    lod(p) { for (const B of [A, C, mine, bz]) for (const z of B.cb.zones) if (z.hi) { z.hi.visible = !!p; z.lo.visible = !p; } },
    dispose() { ext.dispose(); screenTex.dispose(); signTex.dispose(); },
  };
  I.cabin.binSet(0);
  I.cabin.outside(false);
  I.cabin.lod(true);
  I.cabin.mood(0xe9f1ff, 1);
  return { w: 5, d: Z1 - Z0, h: 3.2 };
}

/* =====================================================================
   Mappa del volo
   ===================================================================== */
/** Coste del mondo molto semplificate (longitudine, latitudine). */
const LAND = [
  [-168, 66, -156, 71, -128, 70, -110, 73, -95, 72, -82, 73, -80, 68, -92, 62, -94, 58, -82, 55, -79, 51, -78, 58, -77, 62, -65, 60, -56, 53, -66, 50, -60, 46, -70, 43, -74, 40, -76, 35, -81, 31, -80, 25, -83, 30, -90, 30, -97, 27, -97, 22, -94, 18, -90, 21, -87, 21, -88, 16, -83, 15, -83, 10, -78, 9, -80, 7, -85, 10, -92, 14, -105, 20, -106, 24, -113, 31, -110, 23, -117, 33, -121, 35, -124, 41, -124, 48, -133, 56, -146, 61, -154, 58, -163, 55, -157, 59, -165, 61],
  [-55, 82, -30, 83, -18, 77, -22, 70, -40, 65, -44, 60, -53, 66, -54, 71, -68, 76],
  [-78, 9, -72, 12, -62, 10, -51, 4, -44, -2, -35, -6, -38, -13, -41, -22, -48, -27, -54, -34, -58, -38, -65, -42, -66, -48, -69, -52, -72, -53, -75, -48, -73, -38, -71, -28, -70, -18, -76, -14, -81, -6, -80, 1],
  [-6, 36, 10, 37, 11, 33, 20, 31, 32, 31, 35, 28, 37, 21, 43, 12, 51, 12, 47, 4, 40, -3, 40, -11, 35, -20, 33, -27, 27, -34, 19, -35, 15, -27, 12, -17, 13, -8, 9, -1, 9, 4, 3, 6, -8, 4, -15, 10, -17, 15, -16, 23, -10, 30],
  [49, -12, 50, -16, 47, -25, 44, -24, 44, -17],
  [-9, 43, -9, 37, -5, 36, 0, 39, 4, 43, 9, 44, 12, 41, 16, 38, 18, 40, 13, 45, 19, 42, 22, 37, 24, 38, 27, 41, 36, 36, 34, 31, 39, 22, 43, 13, 52, 16, 59, 22, 51, 25, 48, 30, 56, 27, 62, 25, 67, 25, 72, 19, 77, 8, 80, 14, 87, 21, 92, 22, 95, 16, 98, 10, 103, 1, 101, 8, 100, 13, 106, 10, 109, 14, 106, 20, 110, 21, 117, 24, 122, 30, 119, 36, 121, 40, 126, 38, 129, 35, 128, 39, 135, 44, 141, 53, 136, 55, 155, 59, 156, 52, 163, 60, 178, 63, 180, 69, 160, 70, 140, 73, 110, 76, 100, 78, 80, 73, 68, 69, 55, 69, 44, 67, 28, 71, 18, 69, 12, 64, 5, 61, 7, 58, 11, 59, 13, 56, 17, 61, 22, 65, 25, 65, 21, 61, 30, 60, 24, 59, 21, 55, 14, 54, 10, 57, 8, 54, 4, 52, -4, 48, -1, 44],
  [-5, 50, 1, 51, -2, 56, -3, 59, -6, 57, -3, 54], [-10, 52, -6, 52, -6, 55, -9, 55], [-24, 65, -15, 66, -14, 65, -19, 63],
  [130, 31, 135, 34, 140, 35, 142, 40, 145, 44, 141, 45, 139, 38, 133, 35], [95, 5, 104, -5, 114, -8, 106, -7, 101, -2], [109, 1, 117, 7, 119, 1, 116, -4, 110, -3], [131, -1, 141, -3, 150, -10, 142, -9, 133, -4],
  [114, -22, 122, -18, 130, -12, 137, -12, 141, -11, 146, -19, 153, -26, 150, -37, 141, -38, 131, -31, 118, -35, 115, -33], [173, -35, 178, -38, 170, -46, 167, -46, 174, -40],
];

/** Schermo del sedile: mappa centrata sulla rotta, aereo sul percorso, quota, velocità e arrivo. */
export function drawFlightMap(g, w, h, from, to, al, d) {
  const A = getCity(from), B = getCity(to);
  let dl = B.lon - A.lon;
  if (dl > 180) dl -= 360;
  if (dl < -180) dl += 360;
  const mapH = h * 0.78, cx = A.lon + dl / 2, cy = (A.lat + B.lat) / 2, bow = Math.min(16, Math.abs(dl) * 0.13);
  const sc = Math.min(w * 0.62 / Math.max(6, Math.abs(dl)), mapH * 0.5 / Math.max(5, Math.abs(A.lat - B.lat) + bow));
  const px = (lon) => w / 2 + (lon - cx) * sc, py = (lat) => mapH * 0.52 - (lat - cy) * sc * 1.18;
  g.fillStyle = '#0b2540';
  g.fillRect(0, 0, w, h);
  const sea = g.createLinearGradient(0, 0, 0, mapH);
  sea.addColorStop(0, '#113a63'); sea.addColorStop(1, '#0b2a4a');
  g.fillStyle = sea;
  g.fillRect(0, 0, w, mapH);
  g.strokeStyle = 'rgba(255,255,255,0.06)';
  g.lineWidth = 1;
  const step = sc > 30 ? 2 : sc > 9 ? 5 : 15;
  for (let k = Math.floor((cx - w / sc) / step) * step; k < cx + w / sc; k += step) { g.beginPath(); g.moveTo(px(k), 0); g.lineTo(px(k), mapH); g.stroke(); }
  for (let k = -90; k <= 90; k += step) { const y = py(k); if (y < 0 || y > mapH) continue; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  g.save();
  g.beginPath(); g.rect(0, 0, w, mapH); g.clip();
  g.fillStyle = '#4d7a4f';
  g.strokeStyle = '#8fb58a';
  g.lineWidth = 1.5;
  for (const p of LAND) for (const o of [-360, 0, 360]) {
    g.beginPath();
    for (let i = 0; i < p.length; i += 2) g.lineTo(px(p[i] + o), py(p[i + 1]));
    g.closePath(); g.fill(); g.stroke();
  }
  // Rotta: arco verso nord, percorso fatto più acceso
  const at = (t) => [px(A.lon + dl * t), py(A.lat + (B.lat - A.lat) * t + Math.sin(t * Math.PI) * bow)];
  for (const [t1, col, lw] of [[1, 'rgba(255,255,255,0.45)', 2], [d.p, '#ffc72e', 4]]) {
    g.strokeStyle = col; g.lineWidth = lw;
    g.beginPath();
    for (let k = 0; k <= 40; k++) { const [x, y] = at((k / 40) * t1); if (k) g.lineTo(x, y); else g.moveTo(x, y); }
    g.stroke();
  }
  for (const [c, t, up] of [[A, 0, 1], [B, 1, 1]]) {
    const [x, y] = at(t);
    g.fillStyle = '#fff';
    g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill();
    fitText(g, c.city, Math.min(w - 40, Math.max(40, x)), y + 18 * up, 150, 19, { align: 'center' });
  }
  const [x, y] = at(d.p), [x2, y2] = at(Math.min(1, d.p + 0.01)), [x1, y1] = at(Math.max(0, d.p - 0.01));
  g.translate(x, y);
  g.rotate(Math.atan2(y2 - y1, x2 - x1));
  g.fillStyle = '#ffffff';
  g.beginPath(); g.moveTo(17, 0); g.lineTo(5, -3); g.lineTo(-4, -16); g.lineTo(-8, -16); g.lineTo(-3, -3); g.lineTo(-12, -2.4); g.lineTo(-16, -8); g.lineTo(-18.5, -8); g.lineTo(-16.5, 0);
  g.lineTo(-18.5, 8); g.lineTo(-16, 8); g.lineTo(-12, 2.4); g.lineTo(-3, 3); g.lineTo(-8, 16); g.lineTo(-4, 16); g.lineTo(5, 3); g.closePath(); g.fill();
  g.restore();
  g.fillStyle = al.main;
  g.fillRect(0, mapH, w, h - mapH);
  const cell = w / d.cells.length;
  d.cells.forEach(([k, v], i) => {
    fitText(g, k, cell * i + 14, mapH + (h - mapH) * 0.28, cell - 22, 15, { color: 'rgba(255,255,255,0.66)', weight: 500 });
    fitText(g, v, cell * i + 14, mapH + (h - mapH) * 0.68, cell - 22, 27, { color: '#fff' });
  });
}
