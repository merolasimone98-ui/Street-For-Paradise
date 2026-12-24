// Aereo di linea a corridoio singolo (circa 37 m, apertura alare 35 m) modellato a profili: fusoliera con livrea disegnata
// su canvas (finestrini, portelli, nome della compagnia, deriva con il simbolo), ali a freccia con alette, flap, motori con
// ventola che gira, carrello che rientra, luci di navigazione, anticollisione e di atterraggio.
// Origine a terra sotto il carrello principale, muso verso +Z (come tutti i mezzi del gioco): +X è l'ala sinistra.
// Geometrie e livree sono condivise tra gli aerei. Le compagnie sono di fantasia (airportdata.js).
import * as THREE from 'three';
import { MOBILE } from './settings.js';
import { AIRLINES } from './airportdata.js';

export const PLANE = {
  len: 37.6, span: 35.2, nose: 17.7, tail: -19.9, // estremi lungo Z
  cy: 3.87, rx: 1.975, ry: 2.07, // asse e raggi della fusoliera
  noseGear: 12.64, // interasse
  door: { z: 12.5, y: 3.42, w: 0.86, h: 1.9 }, // portello anteriore sinistro (soglia)
};
const { len: LEN, nose: ZN, cy: CY } = PLANE;
const SEG = 28;

/* ---------- Profili ---------- */
/** Fusoliera: [distanza dal muso, raggio x, raggio y, spostamento dell'asse]. */
const BODY = [
  [0, 0.03, 0.03, -0.62], [0.12, 0.33, 0.34, -0.61], [0.45, 0.68, 0.7, -0.56], [1.0, 1.04, 1.08, -0.46], [1.8, 1.4, 1.46, -0.3], [2.8, 1.7, 1.77, -0.15], [4.0, 1.89, 1.97, -0.05],
  [5.4, 1.96, 2.06, 0], [6.6, 1.975, 2.07, 0], [10, 1.975, 2.07, 0], [14, 1.975, 2.07, 0], [18, 1.975, 2.07, 0], [22, 1.975, 2.07, 0], [24.4, 1.97, 2.06, 0.01],
  [26.4, 1.9, 1.95, 0.1], [28.4, 1.74, 1.74, 0.26], [30.4, 1.48, 1.45, 0.5], [32.4, 1.13, 1.12, 0.78], [34.4, 0.76, 0.77, 1.05], [36.2, 0.43, 0.46, 1.27], [37.3, 0.22, 0.24, 1.38], [37.6, 0.02, 0.02, 1.4],
];
/** Raggi e asse della fusoliera a una distanza dal muso. */
function bodyAt(d) {
  for (let i = 1; i < BODY.length; i++) {
    if (d <= BODY[i][0]) {
      const a = BODY[i - 1], b = BODY[i], k = (d - a[0]) / (b[0] - a[0]);
      return { rx: a[1] + (b[1] - a[1]) * k, ry: a[2] + (b[2] - a[2]) * k, y: a[3] + (b[3] - a[3]) * k };
    }
  }
  return { rx: 0.02, ry: 0.02, y: 1.4 };
}

const TEX = { W: 2048, H: 768, F: 256 }; // canvas della livrea: in alto (F px) deriva e tinte, sotto la fusoliera
const vOf = (py) => 1 - py / TEX.H;

function fuselage() {
  const pos = [], uv = [], idx = [], n = BODY.length, S = SEG + 1;
  BODY.forEach(([d, rx, ry, oy]) => {
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * Math.PI * 2; // 0 = pancia, sale sul lato sinistro (+X)
      pos.push(Math.sin(a) * rx, CY + oy - Math.cos(a) * ry, ZN - d);
      uv.push(d / LEN, vOf(TEX.H - (i / SEG) * (TEX.H - TEX.F)));
    }
  });
  for (let k = 0; k < n - 1; k++) for (let i = 0; i < SEG; i++) { const a = k * S + i, b = a + S; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Cucitura sulla pancia: normali uguali ai due bordi
  const N = g.attributes.normal;
  for (let k = 0; k < n; k++) {
    const a = k * S, b = a + SEG, x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z) || 1;
    N.setXYZ(a, x / l, y / l, z / l); N.setXYZ(b, x / l, y / l, z / l);
  }
  return g;
}

/** Profilo alare: punti (corda 0-1, spessore) dal bordo d'uscita, sopra, al bordo d'entrata, sotto. */
function airfoil(t, camber = 0.018, n = 9) {
  const th = (x) => 5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
  const cl = (x) => camber * 4 * x * (1 - x), out = [];
  for (let i = 0; i <= n; i++) { const x = (1 + Math.cos((i / n) * Math.PI)) / 2; out.push([x, cl(x) + th(x)]); }
  for (let i = 1; i <= n; i++) { const x = (1 - Math.cos((i / n) * Math.PI)) / 2; out.push([x, cl(x) - th(x)]); }
  return out;
}

/** Superficie tra sezioni [[x, y, zEntrata, corda, spessore, rotazione dell'ala verso l'alto]]; vert = deriva. */
function loft(sections, { vert = false, camber = 0.018, from = 0, to = 1 } = {}) {
  const pos = [], uv = [], idx = [];
  const prof = airfoil(1, 1).length;
  sections.forEach(([x, y, z0, c, t, roll = 0], k) => {
    for (const [cx, cy] of airfoil(t, vert ? 0 : camber)) {
      const u = Math.max(from, Math.min(to, cx)), h = cy * c;
      if (vert) pos.push(x + h, y, z0 - u * c);
      else pos.push(x - Math.sin(roll) * h, y + Math.cos(roll) * h, z0 - u * c);
      uv.push(u, k / (sections.length - 1));
    }
  });
  const n = sections.length;
  for (let k = 0; k < n - 1; k++) for (let i = 0; i < prof - 1; i++) { const a = k * prof + i, b = a + prof; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  // Chiusura all'estremità
  const e = (n - 1) * prof;
  for (let i = 1; i < prof - 1; i++) idx.push(e, e + i, e + i + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Specchio sull'altro lato (x → −x) con il verso dei triangoli corretto. */
function mirror(g) {
  const m = g.clone();
  m.scale(-1, 1, 1);
  const a = m.index.array;
  for (let i = 0; i < a.length; i += 3) { const t = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t; }
  m.computeVertexNormals();
  return m;
}

const swatch = (g, px, py) => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, px / TEX.W, vOf(py)); return g; };
const COL = { main: [600, 60], accent: [600, 180], body: [760, 60], dark: [760, 180] };

/** Unisce geometrie indicizzate (posizione, normale, uv o colore). */
function merge(list, color = false) {
  let n = 0, ni = 0;
  for (const e of list) { const g = e[0] || e; if (!g.index) { const c = g.attributes.position.count; g.setIndex(Array.from({ length: c }, (_, i) => i)); } n += g.attributes.position.count; ni += g.index.count; }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), ex = new Float32Array(n * (color ? 3 : 2)), idx = new (n > 65535 ? Uint32Array : Uint16Array)(ni);
  let v = 0, o = 0;
  const c = new THREE.Color();
  for (const e of list) {
    const g = e[0] || e, k = g.attributes.position.count;
    pos.set(g.attributes.position.array, v * 3);
    nor.set(g.attributes.normal.array, v * 3);
    if (color) { c.set(e[1]); for (let i = 0; i < k; i++) c.toArray(ex, (v + i) * 3); } else ex.set(g.attributes.uv.array, v * 2);
    for (let i = 0; i < g.index.count; i++) idx[o + i] = g.index.array[i] + v;
    v += k; o += g.index.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute(color ? 'color' : 'uv', new THREE.BufferAttribute(ex, color ? 3 : 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  out.userData.shared = true;
  return out;
}

/** Unisce pezzi [geometria, colore] in una geometria con i colori nei vertici (mezzi di rampa, attrezzature). */
export const mergeColored = (list) => merge(list, true);

/* ---------- Geometrie condivise ---------- */
const ENG = { x: 5.75, y: 1.78, z: 6.7 };
const WING = [ // x, y, z del bordo d'entrata, corda, spessore, inclinazione
  [1.2, 2.52, 6.62, 7.5, 0.145, 0.07], [3.2, 2.7, 5.55, 6.25, 0.135, 0.08], [6.4, 3.0, 3.9, 4.55, 0.12, 0.09], [11.4, 3.5, 1.3, 3.1, 0.11, 0.1], [16.4, 4.02, -1.3, 1.78, 0.1, 0.11],
  [17.05, 4.16, -1.72, 1.55, 0.1, 0.4], [17.42, 4.6, -2.2, 1.28, 0.1, 1.0], [17.6, 5.5, -2.95, 0.92, 0.1, 1.36], [17.68, 6.35, -3.6, 0.5, 0.1, 1.42],
];
/** Cerniera dei flap esterni (ala sinistra): inizio, direzione e lunghezza. */
const HINGE = { a: new THREE.Vector3(6.9, 2.99, 0.02), d: new THREE.Vector3(5.7, 0.55, -1.72) };
HINGE.len = HINGE.d.length();
HINGE.q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), HINGE.d.clone().normalize());
const FLAP_Q = new THREE.Quaternion(), X_AXIS = new THREE.Vector3(1, 0, 0);
let GEO = null;
function geometries() {
  if (GEO) return GEO;
  const G = {};
  // Livrea: fusoliera, deriva, gondole dei motori e alette
  const fin = loft([[0, 5.35, -9.2, 7.6, 0.1], [0, 5.9, -10.4, 6.5, 0.1], [0, 8.4, -12.6, 4.7, 0.1], [0, 11.75, -15.4, 2.5, 0.095]], { vert: true });
  const fu = fin.attributes.uv, fp = fin.attributes.position;
  for (let i = 0; i < fu.count; i++) {
    // Proiezione laterale: 12 m di corda × 6,6 m di altezza sul riquadro 512 × 256 in alto a sinistra
    const right = fp.getX(i) < 0, zz = (-9 - fp.getZ(i)) / 9.2, yy = (fp.getY(i) - 5.3) / 6.6;
    fu.setXY(i, (right ? 256 + (1 - zz) * 250 : zz * 250) / TEX.W, vOf(252 - yy * 248));
  }
  const nac = (sx) => {
    // Gondola: labbro cromato a parte, esterno e condotto interno
    const outer = new THREE.LatheGeometry([[0.93, -3.7], [0.98, -3.75], [1.08, -3.4], [1.21, -2.4], [1.24, -1.3], [1.2, -0.5], [1.13, -0.12], [1.02, 0]].map(([r, y]) => new THREE.Vector2(r, y)), 30);
    outer.rotateX(Math.PI / 2);
    outer.translate(sx * ENG.x, ENG.y, ENG.z);
    return swatch(outer, ...COL.main);
  };
  const L = [fuselage(), fin, nac(1), nac(-1)];
  const tipL = loft(WING.slice(5).map((s) => [s[0], s[1], s[2], s[3], s[4], s[5]]));
  for (const t of [tipL, mirror(tipL)]) L.push(swatch(t, ...COL.main));
  for (const g of L) if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
  G.livery = merge(L);
  // Metallo grigio: ali, piani di coda, piloni, carenatura della pancia
  const wing = loft(WING.slice(0, 6)), stab = loft([[0.4, 4.75, -12.9, 4.0, 0.1, 0.1], [2.4, 4.95, -14.0, 3.0, 0.1, 0.1], [6.2, 5.35, -16.2, 1.5, 0.09, 0.1]], { camber: 0 });
  const metal = [[wing, 0xc3c8cd], [mirror(wing), 0xc3c8cd], [stab, 0xd5d9dc], [mirror(stab), 0xd5d9dc]];
  const belly = new THREE.SphereGeometry(1, 26, 14);
  belly.scale(2.05, 1.0, 5.6);
  belly.translate(0, 2.42, 2.6);
  metal.push([belly, 0xe4e7ea]);
  for (const s of [1, -1]) {
    const py = new THREE.BoxGeometry(0.34, 0.95, 3.9, 1, 1, 4), p = py.attributes.position;
    for (let i = 0; i < p.count; i++) { const z = p.getZ(i); if (z > 1.2) p.setY(i, p.getY(i) * 0.55 - 0.15); }
    py.computeVertexNormals();
    py.translate(s * ENG.x, ENG.y + 1.35, ENG.z - 3.4);
    metal.push([py, 0xd9dde0]);
    // Labbro cromato, ugello e cono di scarico
    const lip = new THREE.TorusGeometry(1.055, 0.075, 10, 30);
    lip.translate(s * ENG.x, ENG.y, ENG.z - 0.02);
    metal.push([lip, 0xeef1f3]);
    const core = new THREE.LatheGeometry([[0.46, -4.7], [0.5, -4.75], [0.72, -4.2], [0.78, -3.2]].map(([r, y]) => new THREE.Vector2(r, y)), 24);
    core.rotateX(Math.PI / 2);
    core.translate(s * ENG.x, ENG.y, ENG.z);
    metal.push([core, 0x8d8780]);
    const cone = new THREE.ConeGeometry(0.36, 1.1, 20);
    cone.rotateX(-Math.PI / 2);
    cone.translate(s * ENG.x, ENG.y, ENG.z - 5.0);
    metal.push([cone, 0x6f6a64]);
    const duct = new THREE.CylinderGeometry(1.0, 0.98, 0.9, 28, 1, true);
    const di = duct.index.array;
    for (let i = 0; i < di.length; i += 3) { const t = di[i + 1]; di[i + 1] = di[i + 2]; di[i + 2] = t; }
    duct.rotateX(Math.PI / 2);
    duct.computeVertexNormals();
    duct.translate(s * ENG.x, ENG.y, ENG.z - 0.5);
    metal.push([duct, 0x9aa0a6]);
    // Carenature dei meccanismi dei flap
    for (const x of [6.6, 9.4, 12.2]) {
      const f = new THREE.SphereGeometry(1, 10, 8);
      f.scale(0.13, 0.16, 1.15);
      f.translate(s * x, 2.86 + (x - 6.4) * 0.1, x < 7 ? -0.2 : 1.3 - (x - 11.4) * 0.5 - 2.6);
      metal.push([f, 0xb7bcc1]);
    }
  }
  const apu = new THREE.CylinderGeometry(0.16, 0.2, 0.3, 14);
  apu.rotateX(Math.PI / 2);
  apu.translate(0, CY + 1.38, ZN - 37.5);
  metal.push([apu, 0x4a4a4c]);
  G.metal = merge(metal, true);
  // Flap: superfici mobili del bordo d'uscita, disegnate nel sistema della cerniera (x lungo la cerniera, −z indietro)
  const flap = (len, c0, c1) => {
    const g = new THREE.BoxGeometry(len, 0.15, 1, 1, 1, 3), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = p.getX(i) / len + 0.5, t = 0.5 - p.getZ(i), c = c0 + (c1 - c0) * k;
      p.setXYZ(i, p.getX(i) + len / 2, p.getY(i) * (t < 0.1 ? 0.55 : 1 - t * 0.88), -t * c);
    }
    g.computeVertexNormals();
    return [g, 0x989ea5]; // più scuro dell'ala: esteso guarda il sole e non deve abbagliare
  };
  const inL = flap(3.5, 1.35, 1.1), inR = flap(3.5, 1.1, 1.35);
  inL[0].translate(2.15, 0, 0);
  inR[0].translate(-5.65, 0, 0);
  G.flapIn = merge([inL, inR], true); // i due interni ruotano insieme
  G.flapOut = merge([flap(HINGE.len, 0.95, 0.62)], true);
  // Ventola: palette ricurve e ogiva con la spirale
  const fan = [];
  for (let i = 0; i < 20; i++) {
    const b = new THREE.PlaneGeometry(0.24, 0.72, 1, 3), p = b.attributes.position;
    for (let v = 0; v < p.count; v++) { const k = (p.getY(v) + 0.36) / 0.72, a = 0.5 + k * 0.55, x = p.getX(v); p.setXYZ(v, x * Math.cos(a) + k * k * 0.07, p.getY(v) + 0.62, x * Math.sin(a)); }
    b.rotateZ((i / 20) * Math.PI * 2);
    b.computeVertexNormals();
    fan.push([b, 0x5a6067]);
  }
  const hub = new THREE.ConeGeometry(0.3, 0.55, 20);
  hub.rotateX(Math.PI / 2);
  hub.translate(0, 0, 0.2);
  fan.push([hub, 0x2a2d31]);
  const sp = new THREE.TorusGeometry(0.17, 0.022, 6, 16, Math.PI * 1.3);
  sp.translate(0, 0, 0.24);
  fan.push([sp, 0xf4f5f6]);
  const back = new THREE.CircleGeometry(0.99, 28);
  back.translate(0, 0, -0.16);
  fan.push([back, 0x17191c]);
  G.fan = merge(fan, true);
  // Carrello: gambe con ruote, origine alla cerniera
  const wheel = (x, y, z, r, w) => { const t = new THREE.CylinderGeometry(r, r, w, 22); t.rotateZ(Math.PI / 2); t.translate(x, y, z); const h = new THREE.CylinderGeometry(r * 0.52, r * 0.52, w + 0.02, 14); h.rotateZ(Math.PI / 2); h.translate(x, y, z); return [[t, 0x17181a], [h, 0xb9bec4]]; };
  const leg = (h, r) => { const c = new THREE.CylinderGeometry(r, r * 0.8, h, 12); c.translate(0, -h / 2, 0); return c; };
  const drag = new THREE.CylinderGeometry(0.05, 0.05, 1.6, 8);
  drag.rotateX(0.9);
  drag.translate(0, -0.75, 0.62);
  G.noseLeg = merge([[leg(1.72, 0.1), 0xd9dde0], [drag, 0xb9bec4], ...wheel(0.26, -1.72, 0, 0.38, 0.22), ...wheel(-0.26, -1.72, 0, 0.38, 0.22)], true);
  const side = new THREE.CylinderGeometry(0.06, 0.06, 1.7, 8);
  side.rotateZ(0.95);
  side.translate(-0.68, -0.6, 0);
  G.mainLeg = merge([[leg(1.92, 0.15), 0xd9dde0], [side, 0xb9bec4], ...wheel(0.46, -1.92, 0, 0.58, 0.4), ...wheel(-0.46, -1.92, 0, 0.58, 0.4)], true);
  const sideR = side.clone();
  sideR.scale(-1, 1, 1);
  G.mainLegR = merge([[leg(1.92, 0.15), 0xd9dde0], [sideR, 0xb9bec4], ...wheel(0.46, -1.92, 0, 0.58, 0.4), ...wheel(-0.46, -1.92, 0, 0.58, 0.4)], true);
  GEO = G;
  return G;
}

/* ---------- Livree ---------- */
const LIV = new Map();
let liveryNight = 0;

/** Simbolo della compagnia sulla deriva, centrato in (cx, cy), grande s. */
export function airlineMark(g, kind, cx, cy, s, c) {
  g.save();
  g.translate(cx, cy);
  g.fillStyle = c;
  g.strokeStyle = c;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  if (kind === 'star') {
    g.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? s * 0.2 : s * 0.5; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    g.closePath();
    g.fill();
  } else if (kind === 'wave') {
    g.lineWidth = s * 0.11;
    for (const y of [-0.24, 0.02, 0.28]) { g.beginPath(); g.moveTo(-s * 0.46, y * s); g.bezierCurveTo(-s * 0.2, (y - 0.24) * s, s * 0.1, (y + 0.24) * s, s * 0.46, (y - 0.08) * s); g.stroke(); }
  } else if (kind === 'aurora') {
    g.lineWidth = s * 0.075;
    for (let i = 0; i < 5; i++) { g.globalAlpha = 1 - i * 0.14; g.beginPath(); g.arc(-s * 0.1 + i * s * 0.05, s * 0.42, s * (0.3 + i * 0.13), Math.PI * 1.12, Math.PI * 1.82); g.stroke(); }
  } else if (kind === 'bird') {
    g.beginPath();
    g.moveTo(-s * 0.5, -s * 0.12); g.quadraticCurveTo(-s * 0.12, -s * 0.3, s * 0.02, -s * 0.02); g.quadraticCurveTo(s * 0.18, -s * 0.36, s * 0.5, -s * 0.38);
    g.quadraticCurveTo(s * 0.3, -s * 0.12, s * 0.16, s * 0.1); g.lineTo(s * 0.3, s * 0.42); g.lineTo(s * 0.02, s * 0.2); g.lineTo(-s * 0.22, s * 0.36); g.lineTo(-s * 0.1, s * 0.06); g.closePath();
    g.fill();
  } else {
    g.lineWidth = s * 0.055;
    g.beginPath(); g.arc(0, 0, s * 0.4, 0, 7); g.stroke();
    for (const r of [0.15, 0.3]) { g.beginPath(); g.ellipse(0, 0, s * r, s * 0.4, 0, 0, 7); g.stroke(); }
    for (const y of [-0.2, 0, 0.2]) { const w = Math.sqrt(0.16 - y * y) * s; g.beginPath(); g.moveTo(-w, y * s); g.lineTo(w, y * s); g.stroke(); }
  }
  g.restore();
}

/** Materiale della livrea (canvas con fusoliera, deriva e tinte; finestrini accesi di sera). */
export function liveryMaterial(al) {
  if (LIV.has(al.code)) return LIV.get(al.code);
  const k = MOBILE ? 0.5 : 1, W = TEX.W, H = TEX.H, F = TEX.F;
  const mk = () => { const c = document.createElement('canvas'); c.width = W * k; c.height = H * k; const g = c.getContext('2d'); g.scale(k, k); return [c, g]; };
  const [c, g] = mk(), [ce, ge] = mk();
  g.fillStyle = al.body;
  g.fillRect(0, 0, W, H);
  ge.fillStyle = '#000';
  ge.fillRect(0, 0, W, H);
  // Tinte piene per gondole e alette
  for (const [n, col] of [['main', al.main], ['accent', al.accent], ['body', al.body], ['dark', '#23262b']]) { g.fillStyle = col; g.fillRect(COL[n][0] - 60, COL[n][1] - 50, 140, 100); }
  // Deriva: due riquadri (lato sinistro con il muso a sinistra, lato destro specchiato)
  for (const [x0, flip] of [[0, 1], [256, -1]]) {
    g.save();
    g.beginPath(); g.rect(x0, 0, 256, F); g.clip();
    g.fillStyle = al.main;
    g.fillRect(x0, 0, 256, F);
    g.fillStyle = al.accent;
    g.globalAlpha = 0.9;
    g.beginPath();
    if (flip > 0) { g.moveTo(x0, F); g.lineTo(x0 + 256, F * 0.52); g.lineTo(x0 + 256, F * 0.64); g.lineTo(x0 + 70, F); } else { g.moveTo(x0 + 256, F); g.lineTo(x0, F * 0.52); g.lineTo(x0, F * 0.64); g.lineTo(x0 + 186, F); }
    g.closePath(); g.fill();
    g.globalAlpha = 1;
    airlineMark(g, al.mark, x0 + 128 + flip * 28, F * 0.36, 118, al.accent);
    g.restore();
  }
  // Fusoliera: lato sinistro (sotto) e destro (sopra, ruotato di 180°)
  const P = W / LEN, hh = (H - F) / 2, half = Math.PI * PLANE.ry; // metri di semicirconferenza → hh pixel
  const yAt = (h) => { // altezza rispetto all'asse → pixel dall'alto (0 = cresta, hh = pancia)
    return (Math.acos(Math.max(-1, Math.min(1, h / PLANE.ry))) / Math.PI) * hh;
  };
  void half;
  for (const left of [true, false]) {
    for (const [q, night] of [[g, false], [ge, true]]) {
      q.save();
      q.beginPath(); q.rect(0, left ? F + hh : F, W, hh); q.clip();
      if (left) q.translate(0, F + hh); else { q.translate(W, F + hh); q.rotate(Math.PI); }
      const X = (d) => (left ? d * P : W - d * P); // distanza dal muso → x locale
      const rect = (d0, d1, h0, h1, r = 3) => { const a = X(d0), b = X(d1); q.beginPath(); q.roundRect(Math.min(a, b), yAt(h1), Math.abs(b - a), yAt(h0) - yAt(h1), r); };
      if (!night) {
        // Onda di colore che sale verso la coda e fascia sulla pancia
        q.fillStyle = al.main;
        q.beginPath();
        q.moveTo(X(19), hh); q.bezierCurveTo(X(25), hh * 0.96, X(27.5), hh * 0.5, X(29.6), 0); q.lineTo(X(38), 0); q.lineTo(X(38), hh); q.closePath(); q.fill();
        q.fillStyle = al.accent;
        q.beginPath();
        q.moveTo(X(17.4), hh); q.bezierCurveTo(X(23.6), hh * 0.95, X(26.4), hh * 0.5, X(28.6), 0); q.lineTo(X(29.6), 0); q.bezierCurveTo(X(27.5), hh * 0.5, X(25), hh * 0.96, X(19), hh); q.closePath(); q.fill();
        q.fillStyle = al.main;
        q.fillRect(0, hh * 0.9, W, hh * 0.1);
        // Giunzioni dei pannelli
        q.strokeStyle = 'rgba(70,80,92,0.13)';
        q.lineWidth = 1;
        for (let d = 3.4; d < 36; d += 2.1) { q.beginPath(); q.moveTo(X(d), 0); q.lineTo(X(d), hh); q.stroke(); }
        for (const h of [1.5, -0.45, -1.35]) { q.beginPath(); q.moveTo(X(3), yAt(h)); q.lineTo(X(31), yAt(h)); q.stroke(); }
        // Nome della compagnia sopra i finestrini
        q.fillStyle = al.main;
        q.textBaseline = 'middle';
        q.font = `700 ${Math.round(hh * 0.23)}px "Oswald", sans-serif`;
        const name = al.name.toUpperCase(), tw = q.measureText(name).width, nx = left ? X(6.4) : X(6.4) - tw;
        q.fillText(name, nx, yAt(1.32));
        airlineMark(q, al.mark, left ? nx + tw + 46 : nx - 46, yAt(1.32), 58, al.accent === '#ffffff' ? al.main : al.accent);
        q.font = `600 ${Math.round(hh * 0.085)}px "Oswald", sans-serif`;
        q.fillStyle = al.accent;
        const reg = `SP-${al.code}`;
        q.textAlign = left ? 'left' : 'right';
        q.fillText(reg, X(29.4), yAt(0.95));
        q.textAlign = 'left';
        // Portelli: anteriore, posteriore e uscite sulle ali
        q.strokeStyle = 'rgba(52,62,76,0.8)';
        q.lineWidth = 2;
        for (const d of [ZN - PLANE.door.z, 30.4]) { rect(d - 0.43, d + 0.43, -0.45, 1.42, 7); q.stroke(); }
        for (const d of [15.3, 16.2]) { rect(d - 0.26, d + 0.26, -0.1, 0.92, 4); q.stroke(); }
        for (const d of [9.2, 25.6]) if (!left) { rect(d - 0.95, d + 0.95, -1.62, -0.55, 4); q.stroke(); }
      }
      // Finestrini dei passeggeri
      for (let i = 0; i < 44; i++) {
        const d = 6.35 + i * 0.533;
        if (d > 29.4) break;
        rect(d - 0.115, d + 0.115, 0.36, 0.72, 4);
        if (night) { if ((i * 7 + (left ? 3 : 0)) % 9 === 0) continue; q.fillStyle = '#ffdca0'; } else q.fillStyle = '#1b2430';
        q.fill();
      }
      // Vetri della cabina di pilotaggio
      q.fillStyle = night ? '#3a4a5c' : '#10161e';
      for (const [d0, h0, d1, h1, d2, h2, d3, h3] of [[1.62, 0.52, 2.16, 1.12, 2.62, 1.06, 2.28, 0.44], [2.36, 0.44, 2.72, 1.06, 3.2, 0.94, 3.12, 0.46]]) {
        q.beginPath();
        // Le quote sono riferite alla sezione locale (il muso è più stretto)
        const y = (d, h) => { const b = bodyAt(d); return (Math.acos(Math.max(-1, Math.min(1, (h - b.y - 0.15) / b.ry))) / Math.PI) * hh; };
        q.moveTo(X(d0), y(d0, h0)); q.lineTo(X(d1), y(d1, h1)); q.lineTo(X(d2), y(d2, h2)); q.lineTo(X(d3), y(d3, h3)); q.closePath(); q.fill();
      }
      q.beginPath();
      q.moveTo(X(1.5), yAt(3)); q.lineTo(X(2.05), yAt(3)); q.lineTo(X(2.05), hh * 0.21); q.lineTo(X(1.52), hh * 0.24); q.closePath(); q.fill();
      q.restore();
    }
  }
  const map = new THREE.CanvasTexture(c), em = new THREE.CanvasTexture(ce);
  for (const t of [map, em]) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.userData.sharedAsset = true; }
  const m = new THREE.MeshPhysicalMaterial({ map, emissiveMap: em, emissive: 0xffffff, emissiveIntensity: liveryNight, roughness: 0.34, metalness: 0.08, clearcoat: 0.7, clearcoatRoughness: 0.12, envMapIntensity: 1.05 });
  m.userData.sharedAsset = true;
  LIV.set(al.code, m);
  return m;
}

const METAL = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.45, side: THREE.DoubleSide });
METAL.userData.sharedAsset = true;

/** Finestrini accesi: intensità da 0 (giorno) a 1 (notte), per tutte le livree. */
export function setLiveryNight(n) {
  liveryNight = n * 1.25;
  for (const m of LIV.values()) m.emissiveIntensity = liveryNight;
}

/* ---------- Luci ---------- */
/** Punti luminosi (additivi, dimensione in metri): per gli aerei e per le luci della pista. */
export function glowMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uOn: { value: new THREE.Vector4(1, 1, 1, 1) }, uPx: { value: 450 }, uK: { value: 1 } },
    vertexShader: `attribute vec3 color; attribute vec2 aInfo; uniform vec4 uOn; uniform float uPx; uniform float uK; varying vec3 vC; varying float vA;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float on = aInfo.y < 0.5 ? uOn.x : aInfo.y < 1.5 ? uOn.y : aInfo.y < 2.5 ? uOn.z : uOn.w;
        float d = max(1.0, -mv.z);
        // Fari (gruppo 3): si vedono solo da davanti, abbaglianti lungo l'asse dell'aereo
        if (aInfo.y > 2.5) { float c = dot(normalize(normalMatrix * vec3(0.0, 0.0, 1.0)), normalize(-mv.xyz)); on *= smoothstep(-0.05, 0.55, c) * (0.55 + 0.75 * smoothstep(0.8, 1.0, c)); }
        gl_PointSize = clamp(aInfo.x * uPx * projectionMatrix[1][1] / d, 2.0, 120.0); // uPx = mezza altezza dello schermo
        vC = color; vA = on * uK * smoothstep(2600.0, 900.0, d);
        gl_Position = projectionMatrix * mv;
        if (vA < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: `varying vec3 vC; varying float vA;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        if (r > 1.0) discard;
        float core = smoothstep(0.34, 0.0, r), halo = pow(1.0 - r, 2.6);
        gl_FragColor = vec4((vC * (halo * 0.75) + mix(vC, vec3(1.0), 0.65) * core * 2.4) * vA, 1.0);
      }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
}

/** list = [[x, y, z, colore, diametro, gruppo 0-3]] → Points. */
export function glowPoints(list, mat) {
  const pos = [], col = [], inf = [], c = new THREE.Color();
  for (const [x, y, z, hex, s, k = 0] of list) { pos.push(x, y, z); c.set(hex); col.push(c.r, c.g, c.b); inf.push(s, k); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aInfo', new THREE.Float32BufferAttribute(inf, 2));
  g.computeBoundingSphere();
  const p = new THREE.Points(g, mat);
  p.renderOrder = 3;
  return p;
}

const LIGHTS = [ // gruppo 0 navigazione, 1 anticollisione rossa, 2 stroboscopiche, 3 atterraggio e rullaggio
  [17.7, 4.3, -2.4, 0xff2a1a, 1.5, 0], [-17.7, 4.3, -2.4, 0x25ff5a, 1.5, 0], [0, CY + 1.4, -20.2, 0xffffff, 1.3, 0],
  [0, CY + 2.12, 2, 0xff2414, 2.4, 1], [0, 1.4, 3, 0xff2414, 2.2, 1],
  [17.6, 4.3, -3.3, 0xffffff, 4.6, 2], [-17.6, 4.3, -3.3, 0xffffff, 4.6, 2], [0, CY + 1.3, -20.3, 0xffffff, 3.4, 2],
  [2.5, 2.6, 6.4, 0xfff4dc, 6.4, 3], [-2.5, 2.6, 6.4, 0xfff4dc, 6.4, 3], [0, 1.35, 12.9, 0xfff4dc, 4.6, 3],
];

/* ---------- Aereo ---------- */
export class Aircraft {
  constructor(parent) {
    const G = geometries();
    this.root = new THREE.Group();
    this.root.visible = false;
    parent.add(this.root);
    const mesh = (geo, mat, p = this.root) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; p.add(m); return m; };
    this.body = mesh(G.livery, liveryMaterial(AIRLINES[0]));
    this.metal = mesh(G.metal, METAL);
    this.flapIn = mesh(G.flapIn, METAL);
    const right = new THREE.Group();
    right.scale.x = -1;
    this.root.add(right);
    this.flapOut = [mesh(G.flapOut, METAL), mesh(G.flapOut, METAL, right)];
    this.fans = [1, -1].map((s) => { const f = mesh(G.fan, METAL); f.position.set(s * ENG.x, ENG.y, ENG.z - 0.72); f.castShadow = false; return f; });
    this.noseLeg = mesh(G.noseLeg, METAL);
    this.noseLeg.position.set(0, 2.1, PLANE.noseGear);
    this.legs = [mesh(G.mainLeg, METAL), mesh(G.mainLegR, METAL)];
    this.legs[0].position.set(3.8, 2.5, 0);
    this.legs[1].position.set(-3.8, 2.5, 0);
    this.lightMat = glowMaterial();
    this.glow = glowPoints(LIGHTS, this.lightMat);
    this.root.add(this.glow);
    this.code = 'PW';
    this.spin = Math.random() * 6;
    this.roll = 0;
  }

  /** s = stato calcolato dal traffico aereo; t = secondi; night 0-1. */
  apply(s, al, t, dt, night) {
    if (al.code !== this.code) { this.code = al.code; this.body.material = liveryMaterial(al); }
    this.root.visible = true;
    this.root.position.set(s.x, s.y, s.z);
    this.root.rotation.set(-s.pitch, s.h, s.bank || 0, 'YXZ');
    // Flap: scorrono fuori dal bordo d'uscita e si abbassano (retratti sono dentro il profilo dell'ala)
    const f = s.flaps, out = f > 0.02;
    this.flapIn.visible = out;
    for (const m of this.flapOut) m.visible = out;
    if (out) {
      this.flapIn.position.set(0, 2.72 - f * 0.13, 0.5 - f * 0.75);
      this.flapIn.rotation.x = -f * 0.56;
      FLAP_Q.setFromAxisAngle(X_AXIS, -f * 0.5);
      for (const m of this.flapOut) { m.position.set(HINGE.a.x, HINGE.a.y - f * 0.1, HINGE.a.z - f * 0.55); m.quaternion.copy(HINGE.q).multiply(FLAP_Q); }
    }
    this.spin += dt * (2 + s.thrust * 46);
    if (s.engines) for (const m of this.fans) m.rotation.z = this.spin;
    // Carrello: principale verso l'interno, anteriore in avanti
    const g = s.gear;
    this.legs[0].rotation.z = -(1 - g) * 1.45;
    this.legs[1].rotation.z = (1 - g) * 1.45;
    this.noseLeg.rotation.x = -(1 - g) * 1.5;
    this.noseLeg.rotation.y = g > 0.9 ? s.steer || 0 : 0;
    for (const m of [...this.legs, this.noseLeg]) m.visible = g > 0.04;
    // Luci: la notte accentua le luci di navigazione, le altre lampeggiano solo a motori accesi
    const u = this.lightMat.uniforms.uOn.value, b = (t + this.spin * 0) % 1.25, st = (t * 0.9) % 1.3;
    u.set(0.35 + night * 0.65, s.engines && b < 0.12 ? 1 : 0, s.strobe && (st < 0.05 || (st > 0.13 && st < 0.18)) ? 1 : 0, s.lights ? 0.75 + night * 0.25 : 0);
    this.lightMat.uniforms.uK.value = 0.55 + night * 0.6;
  }

  hide() { this.root.visible = false; }

  dispose() {
    this.root.removeFromParent();
    this.lightMat.dispose();
    this.glow.geometry.dispose();
  }
}

/** Modello da esposizione (senza parti mobili): scala s, muso verso ry. */
export function displayPlane(parent, al, x, y, z, s, ry) {
  const G = geometries(), g = new THREE.Group();
  for (const [geo, mat] of [[G.livery, liveryMaterial(al)], [G.metal, METAL]]) { const m = new THREE.Mesh(geo, mat); m.castShadow = true; g.add(m); }
  for (const e of [1, -1]) { const f = new THREE.Mesh(G.fan, METAL); f.position.set(e * ENG.x, ENG.y, ENG.z - 0.72); g.add(f); }
  g.scale.setScalar(s);
  g.position.set(x, y, z);
  g.rotation.y = ry;
  parent.add(g);
  return g;
}
