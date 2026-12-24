// Divise di Polizia e Carabinieri per le persone di characters.js: cinturone bianco con fondina, bandoliera, banda sui
// pantaloni, berretto rigido con visiera lucida, spalline, scritte su petto e schiena e gilet ad alta visibilità per i
// posti di blocco. Pezzi piccoli, geometrie e materiali condivisi tra tutti gli agenti.
// Grafica di fantasia: nessuno stemma né grado reale.
// Coordinate dei gruppi di makePerson: guardano verso +Z, la destra della persona è −X.
import * as THREE from 'three';
import { canvasTexture } from './pbrtex.js';

/** uniform di makePerson → forza */
export const OFFICER_OF = { police: 'polizia', carabinieri: 'carabinieri' };

const KIT = {
  polizia: { shirt: 0x22345f, pants: 0x65789a, cap: 0x1c2947, band: 0x7d1535, stripe: 0x7d1535, stripeW: 0.013, badge: 0xd9b04a, label: 'POLIZIA', bg: '#16264a' },
  carabinieri: { shirt: 0x141c33, pants: 0x141c33, cap: 0x10172b, band: 0xb3141b, stripe: 0xc4161c, stripeW: 0.027, badge: 0xd5d9de, label: 'CARABINIERI', bg: '#10172b' },
};

const SKINS = [0xf0cdb0, 0xe7bc98, 0xd29f78, 0xb7835b, 0x8d5a3b];
const HAIRS = [0x1b1410, 0x2e1f15, 0x4a2f1d, 0x2a2a2a, 0x6b4a2b];

/** Aspetto di un agente (opzioni di makePerson). extra: { sex, vest, bareHead, height… } */
export function officerLook(force = 'polizia', rnd = Math.random, extra = {}) {
  const k = KIT[force] || KIT.polizia, sex = extra.sex || (rnd() < 0.68 ? 'm' : 'f');
  return {
    sex, skin: SKINS[Math.floor(rnd() * SKINS.length)], hair: HAIRS[Math.floor(rnd() * HAIRS.length)],
    hairStyle: sex === 'f' ? 'bun' : rnd() < 0.5 ? 'short' : 'buzz', shirt: k.shirt, pants: k.pants, shoes: 0x0f0f11, sleeves: 'long',
    height: sex === 'f' ? 1.66 + rnd() * 0.1 : 1.76 + rnd() * 0.12, beard: sex === 'm' && rnd() < 0.2, glasses: false, cap: null,
    uniform: force === 'carabinieri' ? 'carabinieri' : 'police', ...extra,
  };
}

/* ---------- Geometrie e materiali condivisi ---------- */
const GEO = new Map();
function geo(key, make) {
  let g = GEO.get(key);
  if (!g) { g = make(); g.userData.shared = true; GEO.set(key, g); }
  return g;
}
const MAT = new Map();
function mat(key, make) {
  let m = MAT.get(key);
  if (!m) { m = make(); m.userData.sharedAsset = true; MAT.set(key, m); }
  return m;
}
const plain = (color, o = {}) => mat(`c${color}|${o.roughness || 0}|${o.metalness || 0}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0, ...o }));
const LEATHER = () => plain(0xe6e9ea, { roughness: 0.42 });

function labelMaterial(text, bg, ink = '#eef2f6') {
  return mat(`scritta|${text}|${bg}`, () => {
    const map = canvasTexture(`divisa|${text}|${bg}`, 256, (g, w, h) => {
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '800 46px Arial, sans-serif';
      const k = Math.min(1.25, (w - 22) / g.measureText(text).width);
      g.setTransform(k, 0, 0, 1.05, w / 2, h / 2 + 2);
      g.fillText(text, 0, 0);
    }, { srgb: true, w: 256, h: 64 });
    const m = new THREE.MeshStandardMaterial({ map, roughness: 0.7 });
    m.userData.bake = new THREE.Color(bg).lerp(new THREE.Color(ink), 0.3); // colore per le persone «cotte» (crowd.js)
    return m;
  });
}

/** Raggio del busto (profilo di makePerson) alla quota y. */
const PROFILE = {
  m: [[0.148, -0.01], [0.14, 0.1], [0.155, 0.2], [0.17, 0.3], [0.17, 0.37], [0.15, 0.43], [0.08, 0.465]],
  f: [[0.145, -0.01], [0.125, 0.1], [0.13, 0.18], [0.15, 0.26], [0.152, 0.31], [0.145, 0.37], [0.12, 0.43], [0.07, 0.46]],
};
function torsoR(sex, y) {
  const P = PROFILE[sex];
  if (y <= P[0][1]) return P[0][0];
  for (let i = 1; i < P.length; i++) if (y <= P[i][1]) return P[i - 1][0] + ((P[i][0] - P[i - 1][0]) * (y - P[i - 1][1])) / (P[i][1] - P[i - 1][1]);
  return P[P.length - 1][0];
}
const squash = (sex) => (sex === 'f' ? 0.66 : 0.62);

/** Etichetta che segue la curva del busto: larga w, alta h, centrata in (cx, y); back = sulla schiena. */
function torsoLabel(sex, w, h, cx, y, back, lift = 0.004) {
  const g = new THREE.PlaneGeometry(w, h, 8, 1), p = g.attributes.position, n = g.attributes.normal;
  const s = back ? -1 : 1, q = squash(sex);
  for (let i = 0; i < p.count; i++) {
    const X = cx + p.getX(i) * s, Y = y + p.getY(i), R = torsoR(sex, Y) + lift;
    const z = q * Math.sqrt(Math.max(1e-5, R * R - X * X));
    p.setXYZ(i, X, Y, s * z);
    const nx = X, nz = (s * z) / (q * q), l = Math.hypot(nx, nz) || 1;
    n.setXYZ(i, nx / l, 0, nz / l);
  }
  return g;
}

/** Bandoliera bianca: dalla spalla sinistra (+X) al fianco destro, davanti e dietro, appoggiata al busto. */
function bandolier(sex) {
  const q = squash(sex), pts = [];
  // Mezza cinghia (davanti), poi specchiata dietro
  const half = [[0.098, 0.468, 0.006], [0.09, 0.452, 0.05], [0.066, 0.41], [0.035, 0.34], [0, 0.265], [-0.04, 0.19], [-0.082, 0.115], [-0.118, 0.05], [-0.142, 0.012, 0.02]];
  const place = ([x, y, z], s) => {
    const R = torsoR(sex, y) + 0.0045;
    return new THREE.Vector3(x, y, s * (z != null ? z : q * Math.sqrt(Math.max(1e-4, R * R - x * x))));
  };
  for (const p of half) pts.push(place(p, 1));
  for (let i = half.length - 1; i >= 0; i--) pts.push(place(half[i], -1));
  const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
  const N = 72, W = 0.021, pos = [], nor = [], idx = [];
  const t = new THREE.Vector3(), c = new THREE.Vector3(), o = new THREE.Vector3(), side = new THREE.Vector3();
  for (let i = 0; i <= N; i++) {
    curve.getPointAt((i % N) / N, c);
    curve.getTangentAt((i % N) / N, t);
    o.set(c.x, 0, c.z / (q * q));
    if (c.y > 0.44) o.y = (c.y - 0.44) * 9;
    o.normalize();
    side.crossVectors(t, o).normalize();
    for (const [w, d] of [[-W, 0], [-W, 0.004], [W, 0.004], [W, 0]]) {
      pos.push(c.x + side.x * w + o.x * d, c.y + side.y * w + o.y * d, c.z + side.z * w + o.z * d);
      nor.push(o.x, o.y, o.z);
    }
  }
  for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) {
    const a = i * 4 + k, b = a + 4;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

/** Banda laterale dei pantaloni su un tratto di gamba dal profilo [raggio, y] (sx = lato esterno). */
function legStripe(profile, sx, w) {
  const pos = [], nor = [], idx = [];
  profile.forEach(([r, y], i) => {
    for (const z of [-w / 2, w / 2]) { pos.push(sx * (Math.sqrt(r * r - z * z) + 0.0025), y, z); nor.push(sx, 0, 0); }
    if (i) { const a = (i - 1) * 2; if (sx > 0) idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); else idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

/** Fondina con la pistola (fianco destro, −X), portacaricatori e fibbia. */
function beltGear() {
  const parts = [
    [new THREE.BoxGeometry(0.03, 0.13, 0.062), -0.17, -0.005, 0.004, 0.05],
    [new THREE.BoxGeometry(0.036, 0.05, 0.07), -0.17, 0.052, 0.004, 0.05],
    [new THREE.BoxGeometry(0.03, 0.055, 0.05), 0.16, 0.05, -0.02, 0],
    [new THREE.BoxGeometry(0.045, 0.045, 0.02), 0.085, 0.072, 0.1, 0],
  ];
  const pos = [], nor = [], idx = [];
  for (const [g, x, y, z, rz] of parts) {
    g.rotateZ(-rz).translate(x, y, z);
    const o = pos.length / 3;
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    for (const i of g.index.array) idx.push(i + o);
    g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

/** Gilet ad alta visibilità: busto leggermente allargato, aperto sulle spalle. */
const vestShell = (sex, y0, y1, k) => {
  const pts = [];
  for (let i = 0; i <= 12; i++) { const y = y0 + ((y1 - y0) * i) / 12; pts.push(new THREE.Vector2(torsoR(sex, y) + k, y)); }
  return new THREE.LatheGeometry(pts, 26);
};

const THIGH = { m: [[0.08, -0.02], [0.0585, -0.45]], f: [[0.082, -0.02], [0.0565, -0.45]] };
const CALF = [[0.056, 0], [0.058, -0.04], [0.064, -0.13], [0.06, -0.22], [0.052, -0.36], [0.05, -0.42]];

/**
 * Veste una persona appena creata. parts = { hips, spine, head, legs: { L, R } }, uniform = 'police' | 'carabinieri',
 * opts: vest (gilet dei posti di blocco), bareHead (in auto: senza berretto).
 */
export function dressOfficer(parts, uniform, sex, opts = {}) {
  const force = OFFICER_OF[uniform], k = KIT[force];
  const { hips, spine, head, legs } = parts;
  const add = (parent, g, m, x = 0, y = 0, z = 0, shadow = false) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = shadow;
    parent.add(o);
    return o;
  };
  const metal = plain(k.badge, { metalness: 0.9, roughness: 0.25 });
  add(hips, geo('cinturone', beltGear), LEATHER());
  add(hips, geo('fibbia', () => new THREE.BoxGeometry(0.036, 0.03, 0.008)), metal, 0, 0.075, sex === 'f' ? 0.115 : 0.112);
  if (opts.vest) {
    const v = add(spine, geo('gilet' + sex, () => vestShell(sex, -0.01, 0.44, 0.0065)), mat('gilet', () => new THREE.MeshStandardMaterial({ color: 0xc8dc1c, roughness: 0.75, side: THREE.DoubleSide })), 0, 0, 0, true);
    v.scale.z = squash(sex);
    const silver = mat('rifrangente', () => new THREE.MeshStandardMaterial({ color: 0xc9ced4, metalness: 0.55, roughness: 0.3, side: THREE.DoubleSide }));
    for (const y of [0.075, 0.175]) add(spine, geo(`banda${sex}${y}`, () => vestShell(sex, y - 0.017, y + 0.017, 0.0085)), silver).scale.z = squash(sex);
    const m = labelMaterial(k.label, k.bg);
    add(spine, geo('scrittaPettoG' + sex, () => torsoLabel(sex, 0.15, 0.038, 0, 0.305, false, 0.0095)), m);
    add(spine, geo('scrittaDorsoG' + sex, () => torsoLabel(sex, 0.24, 0.062, 0, 0.3, true, 0.0095)), m);
  } else {
    const m = labelMaterial(k.label, k.bg);
    // Con la bandoliera la scritta passa sul lato destro del petto, il distintivo su quello sinistro
    const cc = force === 'carabinieri', cx = cc ? -0.066 : 0.074;
    add(spine, geo(`scrittaPetto${sex}${cx}`, () => torsoLabel(sex, 0.092, 0.023, cx, 0.335, false)), m);
    add(spine, geo('scrittaDorso' + sex, () => torsoLabel(sex, 0.21, 0.052, 0, 0.345, true)), m);
    if (cc) add(spine, geo('bandoliera' + sex, () => bandolier(sex)), mat('bandoliera', () => new THREE.MeshStandardMaterial({ color: 0xeef0f0, roughness: 0.45, side: THREE.DoubleSide })), 0, 0, 0, true);
    add(spine, geo('distintivo', () => new THREE.CylinderGeometry(0.02, 0.023, 0.008, 6).rotateX(Math.PI / 2)), metal, cc ? 0.094 : -0.075, cc ? 0.33 : 0.335, (sex === 'f' ? 0.088 : 0.0975) - (cc ? 0.006 : 0)).rotation.y = cc ? 0.42 : -0.3;
  }
  // Spalline
  for (const s of [-1, 1]) add(spine, geo('spallina', () => new THREE.BoxGeometry(0.062, 0.01, 0.036)), plain(k.band, { roughness: 0.7 }), s * (sex === 'f' ? 0.128 : 0.142), 0.459, 0).rotation.z = s * -0.36;
  // Banda dei pantaloni
  const stripe = plain(k.stripe, { roughness: 0.8 });
  for (const [side, sx] of [['L', -1], ['R', 1]]) {
    add(legs[side].thigh, geo(`bandaCoscia${sex}${side}${force}`, () => legStripe(THIGH[sex], sx, k.stripeW)), stripe);
    add(legs[side].shin, geo(`bandaGamba${side}${force}`, () => legStripe(CALF, sx, k.stripeW)), stripe);
  }
  // Berretto rigido: fascia, calotta larga e visiera lucida (in auto l'agente se lo toglie)
  if (opts.bareHead) return;
  const capG = new THREE.Group();
  capG.position.set(0, 0.154, -0.002);
  capG.rotation.x = -0.09;
  capG.scale.set(0.96, 1, 1.07);
  head.add(capG);
  const cloth = plain(k.cap, { roughness: 0.75 });
  add(capG, geo('berrettoCalotta', () => new THREE.LatheGeometry([[0.1, 0.03], [0.112, 0.042], [0.131, 0.064], [0.134, 0.071], [0.128, 0.079], [0.09, 0.088], [0.001, 0.092]].map(([r, y]) => new THREE.Vector2(r, y)), 28)), cloth, 0, 0, 0, true);
  add(capG, geo('berrettoFascia', () => new THREE.CylinderGeometry(0.1015, 0.1, 0.034, 28, 1, true)), plain(k.band, { roughness: 0.7 }), 0, 0.016, 0);
  add(capG, geo('berrettoVisiera', () => {
    const g = new THREE.CylinderGeometry(0.098, 0.104, 0.007, 24, 1, false, -Math.PI * 0.42, Math.PI * 0.84);
    return g.scale(1, 1, 0.86).translate(0, 0, 0.022).rotateX(0.34);
  }), plain(0x08090b, { roughness: 0.12, metalness: 0.1 }), 0, -0.002, 0.028);
  add(capG, geo('berrettoFregio', () => new THREE.CylinderGeometry(0.0155, 0.018, 0.006, 8).rotateX(Math.PI / 2)), metal, 0, 0.034, 0.108);
}
