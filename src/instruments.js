// Strumenti musicali 3D del Laboratorio Musicale: modelli procedurali (chitarra acustica ed elettrica, basso,
// violino, violoncello, sassofono, tromba, flauto traverso, fisarmonica, archetti e bacchette) con geometrie e
// materiali condivisi fra tutte le copie (marcati: disposeObject3D non li libera), strumenti fissi della sala
// (pianoforte a coda, batteria, arpa) e HeldInstrument, che monta lo strumento sul musicista con la stessa matrice
// della posa (characters.js: MUSIC_RIGS, rigFrame): mani e strumento restano a contatto per ogni corporatura.
// Lo usano il laboratorio (arts.js), la vetrina all'esterno (world.js) e gli amici in multiplayer.
import * as THREE from 'three';
import { MUSIC_RIGS, rigFrame, accordionOpen, playPoints } from './characters.js';
import { gripNode, tipNode } from './hands.js';
import { Batch } from './railway.js';

/** Strumenti portati addosso (pianoforte, batteria e arpa restano nella sala). */
export const HELD_KINDS = new Set(['guitar', 'eguitar', 'bass', 'violin', 'cello', 'sax', 'trumpet', 'flute', 'accordion']);

/** Tipo di strumento valido (anche quando arriva dalla rete: solo chiavi proprie di MUSIC_RIGS). */
export function isMusicKind(kind) {
  return typeof kind === 'string' && Object.prototype.hasOwnProperty.call(MUSIC_RIGS, kind);
}

/* =====================================================================
   Materiali e texture condivisi
   ===================================================================== */
const std = (color, roughness, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
const lac = (color, roughness = 0.3, clearcoat = 0.8, extra = {}) =>
  new THREE.MeshPhysicalMaterial({ color, roughness, metalness: 0, clearcoat, clearcoatRoughness: 0.1, ...extra });

function canvasTex(w, h, draw, { repeat = null, offset = null, wrap = false } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  if (offset) t.offset.set(offset[0], offset[1]);
  return t;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Sunburst del basso: centro ambrato, bordi quasi neri (mappato sulle coordinate del profilo in metri). */
function sunburstTex() {
  return canvasTex(256, 192, (g, w, h) => {
    const grad = g.createRadialGradient(w * 0.4, h / 2, 8, w * 0.4, h / 2, w * 0.62);
    grad.addColorStop(0, '#f2b44c');
    grad.addColorStop(0.42, '#d27f1e');
    grad.addColorStop(0.7, '#78280b');
    grad.addColorStop(1, '#130805');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
  }, { repeat: [1 / 0.52, 1 / 0.36], offset: [0.33 / 0.52, 0.18 / 0.36] });
}

/** Pieghe del mantice della fisarmonica. */
function pleatTex() {
  return canvasTex(64, 16, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#17171b');
    grad.addColorStop(0.45, '#4b4b54');
    grad.addColorStop(0.55, '#5c5c66');
    grad.addColorStop(1, '#141418');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
  }, { wrap: true, repeat: [14, 1] });
}

/** Pelle frontale della grancassa con il logo del laboratorio. */
function kickTex() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#111114';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#d4a63a';
    g.lineWidth = 10;
    g.beginPath();
    g.arc(w / 2, h / 2, 92, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = 3;
    g.beginPath();
    g.arc(w / 2, h / 2, 76, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#f2e6c8';
    g.font = 'bold 112px serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('♫', w / 2, h / 2 + 6);
  });
}

/** Tavola del pianoforte vista dall'alto: telaio dorato, corde (rivestite di rame nei bassi), smorzatori, caviglie. */
function plateTex() {
  return canvasTex(256, 320, (g, w, h) => {
    g.fillStyle = '#c99d5e';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#b48a2c';
    roundRect(g, 8, 10, w - 16, h - 20, 18);
    g.fill();
    g.fillStyle = '#c99d5e';
    for (const [x, y, rx, ry] of [[70, 120, 34, 46], [150, 104, 30, 40], [204, 186, 24, 52], [112, 226, 40, 28]]) {
      g.beginPath();
      g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      g.fill();
    }
    for (let i = 0; i < 88; i++) {
      const u = 0.05 + (i / 87) * 0.9;
      const len = 0.25 + 0.68 * Math.pow(u, 0.85);
      const bassString = u > 0.72;
      g.strokeStyle = bassString ? 'rgba(184,115,51,0.95)' : 'rgba(228,228,222,0.9)';
      g.lineWidth = bassString ? 1.6 : 1;
      g.beginPath();
      g.moveTo(u * w, h * 0.96);
      g.lineTo(u * w + (u - 0.5) * 10, h * (1 - len));
      g.stroke();
    }
    g.fillStyle = '#1b1b1b';
    g.fillRect(6, h * 0.82, w - 12, 10);
    g.fillStyle = '#dadada';
    for (let i = 0; i < 44; i++) {
      g.beginPath();
      g.arc(10 + i * ((w - 20) / 43), h * 0.93, 1.6, 0, Math.PI * 2);
      g.fill();
    }
  }, { repeat: [1 / 1.48, 1 / 1.75], offset: [0.5, 0] });
}

/** Tasti bianchi del pianoforte (52, separati da una riga). */
function keysTex() {
  return canvasTex(1024, 32, (g, w, h) => {
    g.fillStyle = '#f7f5ee';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#9a9890';
    for (let i = 1; i < 52; i++) g.fillRect(Math.round((i * w) / 52) - 1, 0, 2, h);
  });
}

/** Spartito: pentagrammi con note (leggii, pianoforte). */
function sheetTex() {
  return canvasTex(256, 192, (g, w, h) => {
    g.fillStyle = '#f7f3e6';
    g.fillRect(0, 0, w, h);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    g.strokeStyle = '#3a3630';
    g.lineWidth = 1;
    g.fillStyle = '#26231f';
    for (let st = 0; st < 5; st++) {
      const y0 = 20 + st * 34;
      for (let l = 0; l < 5; l++) {
        g.beginPath();
        g.moveTo(12, y0 + l * 4);
        g.lineTo(w - 12, y0 + l * 4);
        g.stroke();
      }
      for (let x = 30; x < w - 16; x += 14 + rnd() * 8) {
        const y = y0 + Math.round(rnd() * 8) * 2;
        g.beginPath();
        g.ellipse(x, y, 3.2, 2.4, -0.4, 0, Math.PI * 2);
        g.fill();
        g.fillRect(x + 2.4, y - 13, 1.1, 13);
      }
    }
  });
}

const MAT_DEFS = {
  spruce: () => lac(0xe2b679, 0.38, 0.55),
  rosewood: () => lac(0x4b2514, 0.32, 0.7),
  neck: () => lac(0x6e4020, 0.4, 0.4),
  maple: () => lac(0xd9b47e, 0.35, 0.6),
  ebony: () => std(0x15110e, 0.38),
  bone: () => std(0xf0e8d4, 0.4),
  hole: () => std(0x0d0805, 0.95),
  rosette: () => std(0x2a1a0f, 0.45),
  tortoise: () => lac(0x3a1608, 0.35, 0.9),
  pearl: () => std(0xf6f2e8, 0.22),
  nickel: () => std(0xcfd3d8, 0.28, 0.95),
  chrome: () => std(0xe6e9ee, 0.14, 1),
  string: () => std(0xd9d4c4, 0.35, 0.85),
  red: () => lac(0xa3101c, 0.22, 1),
  black: () => lac(0x0b0b0d, 0.25, 1),
  sunburst: () => lac(0xffffff, 0.25, 1, { map: sunburstTex() }),
  varnish: () => lac(0xa24f18, 0.3, 0.85),
  cello: () => lac(0x7a3214, 0.32, 0.85),
  brass: () => std(0xdcae55, 0.24, 0.92),
  brassIn: () => std(0xd5a44c, 0.3, 0.9, { side: THREE.DoubleSide }),
  silver: () => std(0xe8eaed, 0.12, 1),
  rubber: () => std(0x111113, 0.3),
  accRed: () => lac(0x9a1322, 0.28, 1),
  keyWhite: () => std(0xf7f5ee, 0.3),
  keyBlack: () => std(0x121214, 0.3),
  keyGap: () => std(0x8a8a86, 0.6),
  leather: () => std(0x3b2516, 0.7),
  bellows: () => std(0xffffff, 0.75, 0, { map: pleatTex() }),
  hair: () => std(0xf2ede0, 0.8),
  bowStick: () => lac(0x4a1e0c, 0.35, 0.7),
  stick: () => std(0xdcc08c, 0.55),
  cymbal: () => std(0xc99c3e, 0.3, 0.88),
  shell: () => lac(0x6d0d1c, 0.25, 1, { metalness: 0.25 }),
  head: () => std(0xf1eee4, 0.6),
  logo: () => std(0xffffff, 0.55, 0, { map: kickTex() }),
  piano: () => lac(0x070708, 0.1, 1),
  plate: () => std(0xffffff, 0.42, 0.55, { map: plateTex() }),
  keys: () => std(0xffffff, 0.32, 0, { map: keysTex() }),
  sheet: () => std(0xffffff, 0.85, 0, { map: sheetTex() }),
  gold: () => std(0xcfa54a, 0.28, 0.9),
  harpWood: () => lac(0xb8763a, 0.3, 0.8),
  gutCream: () => std(0xeadfc6, 0.5),
  gutRed: () => std(0xb3141e, 0.5),
  gutBlue: () => std(0x1d3a8a, 0.5),
  steel: () => std(0x9aa0a6, 0.35, 0.9),
  seat: () => std(0x1a1a1d, 0.75),
  rug: () => std(0x5b1820, 0.95),
};
const MATS = new Map();

/** Materiale condiviso degli strumenti (creato una volta, mai liberato dalle copie). */
export function mat(key) {
  let m = MATS.get(key);
  if (!m) {
    m = MAT_DEFS[key]();
    m.userData.sharedAsset = true;
    if (m.map) m.map.userData.sharedAsset = true;
    MATS.set(key, m);
  }
  return m;
}

/* =====================================================================
   Helper di geometria (tutto si unisce per materiale con Batch)
   ===================================================================== */
const _gv = new THREE.Vector3();
const _gd = new THREE.Vector3();
const _gq = new THREE.Quaternion();
const _gm = new THREE.Matrix4();
const _UP = new THREE.Vector3(0, 1, 0);
const _ONE = new THREE.Vector3(1, 1, 1);
const V = (p) => new THREE.Vector3(p[0], p[1], p[2]);

/** Cilindro dal punto a al punto c (raggio ra in a, rc in c). */
export function rod(b, material, ra, a, c, seg = 6, rc = ra) {
  _gd.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
  const len = _gd.length();
  if (len < 1e-5) return;
  _gq.setFromUnitVectors(_UP, _gd.multiplyScalar(1 / len));
  const geo = new THREE.CylinderGeometry(rc, ra, len, seg, 1);
  _gm.compose(_gv.set((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2), _gq, _ONE);
  geo.applyMatrix4(_gm);
  b.add(material, geo);
}

/** Geometria con l'asse Y orientato lungo dir e l'origine in p. */
function along(b, material, geo, p, dir) {
  _gd.set(dir[0], dir[1], dir[2]).normalize();
  _gq.setFromUnitVectors(_UP, _gd);
  _gm.compose(_gv.set(p[0], p[1], p[2]), _gq, _ONE);
  geo.applyMatrix4(_gm);
  b.add(material, geo);
}

/** Tubo curvo (Bézier quadratica o cubica). */
function bezier(b, material, p0, p1, p2, p3, r, seg = 12, radial = 8) {
  const curve = p3 ? new THREE.CubicBezierCurve3(V(p0), V(p1), V(p2), V(p3)) : new THREE.QuadraticBezierCurve3(V(p0), V(p1), V(p2));
  b.add(material, new THREE.TubeGeometry(curve, seg, r, radial, false));
}

/** Profilo simmetrico rispetto all'asse X: metà superiore (y ≥ 0) dal fondo alla cima. */
function outline(half) {
  const up = half.map(([x, y]) => new THREE.Vector2(x, y));
  const last = half[half.length - 1];
  const tail = last[1] > 1e-6 ? half.slice(1) : half.slice(1, -1);
  const down = tail.reverse().map(([x, y]) => new THREE.Vector2(x, -y));
  const s = new THREE.Shape();
  s.moveTo(up[0].x, up[0].y);
  s.splineThru([...up.slice(1), ...down, up[0].clone()]);
  return s;
}

/** Tasti metallici e segnatasti di una tastiera (scala in metri dal capotasto). */
function frets(b, nut, scale, from, n, width, boardTop) {
  const xs = [];
  for (let k = 1; k <= n; k++) {
    const x = nut - scale * (1 - Math.pow(2, -k / 12));
    if (x < from) break;
    xs.push(x);
    b.box(mat('nickel'), 0.0018, width, 0.0016, x, 0, boardTop + 0.0006);
  }
  for (const k of [3, 5, 7, 9, 12, 15, 17]) {
    if (k > xs.length) break;
    const xa = xs[k - 2], xb = xs[k - 1];
    for (const y of k === 12 ? [-width * 0.25, width * 0.25] : [0]) {
      b.add(mat('pearl'), new THREE.CircleGeometry(0.0034, 10), (xa + xb) / 2, y, boardTop + 0.0003);
    }
  }
}

/** Corde tese fra due punti (x0, z0) → (x1, z1), con spaziatura s0 → s1 lungo Y. */
function strings(b, n, x0, z0, s0, x1, z1, s1, r0, r1) {
  for (let i = 0; i < n; i++) {
    const k = i - (n - 1) / 2;
    rod(b, mat('string'), r0 + (r1 - r0) * (i / Math.max(1, n - 1)), [x0, k * s0, z0], [x1, k * s1, z1], 3);
  }
}

/** Unisce le parti per materiale; shared = geometrie condivise fra le copie (non si liberano). */
function parts(fill, shared = true) {
  const b = new Batch();
  fill(b);
  const out = b.merge();
  if (shared) for (const [, geo] of out) geo.userData.shared = true;
  return out;
}

function addParts(list, parent, shadows = true) {
  for (const [material, geo] of list) {
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    parent.add(mesh);
  }
}

/* =====================================================================
   Strumenti portati: sistema locale coerente con MUSIC_RIGS
   (X verso la paletta/il riccio/il bocchino, Z = davanti della tavola)
   ===================================================================== */
const BUILD = {
  guitar: () => ({
    main: parts((b) => {
      const shape = outline([[-0.33, 0], [-0.318, 0.1], [-0.26, 0.17], [-0.16, 0.192], [-0.07, 0.168], [-0.005, 0.122], [0.045, 0.126], [0.105, 0.142], [0.16, 0.122], [0.198, 0.07], [0.212, 0]]);
      const body = new THREE.ExtrudeGeometry(shape, { depth: 0.09, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.005, bevelSegments: 2, curveSegments: 5 });
      body.translate(0, 0, -0.045);
      b.add(mat('rosewood'), body);
      const top = new THREE.ShapeGeometry(shape, 5);
      top.translate(0, 0, 0.0504);
      b.add(mat('spruce'), top);
      b.add(mat('rosette'), new THREE.RingGeometry(0.043, 0.053, 32), 0.075, 0, 0.0509);
      b.add(mat('hole'), new THREE.CircleGeometry(0.043, 32), 0.075, 0, 0.051);
      const pg = new THREE.CircleGeometry(0.05, 24);
      pg.scale(1.3, 0.75, 1);
      b.add(mat('tortoise'), pg, 0.01, -0.09, 0.0508, 0, 0, 0.35);
      b.box(mat('ebony'), 0.024, 0.16, 0.009, -0.135, 0, 0.055);
      b.box(mat('bone'), 0.003, 0.08, 0.004, -0.128, 0, 0.0615);
      b.box(mat('neck'), 0.33, 0.05, 0.03, 0.3575, 0, 0.03);
      b.box(mat('ebony'), 0.41, 0.052, 0.007, 0.315, 0, 0.0485);
      frets(b, 0.52, 0.65, 0.12, 20, 0.052, 0.052);
      b.box(mat('bone'), 0.005, 0.052, 0.009, 0.5225, 0, 0.0505);
      // Paletta inclinata all'indietro con sei meccaniche
      const tilt = 0.2;
      const hx = (s) => 0.525 + s * Math.cos(tilt);
      const hz = (s) => 0.036 - s * Math.sin(tilt);
      b.add(mat('rosewood'), new THREE.BoxGeometry(0.19, 0.078, 0.016), hx(0.095), 0, hz(0.095), 0, tilt, 0);
      for (const s of [0.045, 0.095, 0.145]) for (const side of [-1, 1]) {
        rod(b, mat('chrome'), 0.0035, [hx(s), side * 0.036, hz(s)], [hx(s), side * 0.062, hz(s)], 6);
        b.box(mat('bone'), 0.014, 0.012, 0.02, hx(s), side * 0.07, hz(s));
      }
      strings(b, 6, -0.128, 0.0635, 0.0105, 0.522, 0.0556, 0.007, 0.0011, 0.0006);
    }),
  }),

  eguitar: () => ({
    main: parts((b) => {
      const shape = outline([[-0.3, 0], [-0.29, 0.1], [-0.225, 0.163], [-0.125, 0.157], [-0.04, 0.118], [0.028, 0.113], [0.1, 0.136], [0.158, 0.145], [0.186, 0.12], [0.162, 0.086], [0.115, 0.048], [0.097, 0.026]]);
      const body = new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.005, bevelSegments: 2, curveSegments: 5 });
      body.translate(0, 0, -0.02);
      b.add(mat('red'), body);
      const pgPts = [[-0.215, -0.1], [-0.262, -0.03], [-0.24, 0.06], [-0.155, 0.1], [-0.05, 0.094], [0.06, 0.068], [0.1, 0.032], [0.1, -0.04], [0.04, -0.088], [-0.08, -0.118]];
      const pg = new THREE.Shape();
      pg.moveTo(pgPts[0][0], pgPts[0][1]);
      pg.splineThru([...pgPts.slice(1), pgPts[0]].map(([x, y]) => new THREE.Vector2(x, y)));
      const pgGeo = new THREE.ShapeGeometry(pg, 6);
      pgGeo.translate(0, 0, 0.0255);
      b.add(mat('pearl'), pgGeo);
      for (const x of [-0.13, -0.055, 0.015]) b.box(mat('bone'), 0.02, 0.07, 0.008, x, 0, 0.0295);
      b.box(mat('chrome'), 0.045, 0.078, 0.008, -0.195, 0, 0.0295);
      for (const [x, y] of [[-0.175, -0.085], [-0.215, -0.065], [-0.135, -0.098]]) {
        b.add(mat('bone'), new THREE.CylinderGeometry(0.011, 0.012, 0.014, 14), x, y, 0.032, Math.PI / 2, 0, 0);
      }
      rod(b, mat('chrome'), 0.002, [-0.11, -0.1, 0.026], [-0.105, -0.1, 0.045], 5);
      b.box(mat('maple'), 0.43, 0.046, 0.03, 0.29, 0, 0.027);
      b.box(mat('rosewood'), 0.43, 0.046, 0.006, 0.29, 0, 0.045);
      frets(b, 0.5, 0.648, 0.08, 22, 0.046, 0.048);
      b.box(mat('bone'), 0.005, 0.046, 0.008, 0.5025, 0, 0.046);
      b.box(mat('maple'), 0.19, 0.085, 0.016, 0.595, 0.012, 0.022);
      for (let i = 0; i < 6; i++) {
        const x = 0.53 + i * 0.027;
        rod(b, mat('chrome'), 0.004, [x, 0.035, 0.03], [x, 0.035, 0.042], 8);
        b.box(mat('chrome'), 0.012, 0.022, 0.01, x, 0.062, 0.022);
      }
      strings(b, 6, -0.19, 0.0345, 0.0105, 0.5, 0.0505, 0.0072, 0.0011, 0.0005);
    }),
  }),

  bass: () => ({
    main: parts((b) => {
      const shape = outline([[-0.32, 0], [-0.31, 0.105], [-0.245, 0.172], [-0.14, 0.168], [-0.05, 0.126], [0.015, 0.12], [0.085, 0.142], [0.145, 0.152], [0.172, 0.128], [0.148, 0.092], [0.1, 0.05], [0.085, 0.028]]);
      const body = new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.005, bevelSegments: 2, curveSegments: 5 });
      body.translate(0, 0, -0.02);
      b.add(mat('black'), body);
      const top = new THREE.ShapeGeometry(shape, 5);
      top.translate(0, 0, 0.0254);
      b.add(mat('sunburst'), top);
      const pgPts = [[-0.2, -0.11], [-0.25, -0.05], [-0.23, 0.04], [-0.12, 0.08], [0.0, 0.07], [0.09, 0.04], [0.09, -0.04], [0.0, -0.1], [-0.11, -0.13]];
      const pg = new THREE.Shape();
      pg.moveTo(pgPts[0][0], pgPts[0][1]);
      pg.splineThru([...pgPts.slice(1), pgPts[0]].map(([x, y]) => new THREE.Vector2(x, y)));
      const pgGeo = new THREE.ShapeGeometry(pg, 6);
      pgGeo.translate(0, 0, 0.0258);
      b.add(mat('tortoise'), pgGeo);
      b.box(mat('rubber'), 0.022, 0.05, 0.01, -0.06, 0.02, 0.03);
      b.box(mat('rubber'), 0.022, 0.05, 0.01, -0.082, -0.02, 0.03);
      b.box(mat('rubber'), 0.02, 0.086, 0.01, -0.17, 0, 0.03);
      b.box(mat('chrome'), 0.05, 0.09, 0.01, -0.25, 0, 0.0305);
      for (const [x, y] of [[-0.2, -0.1], [-0.15, -0.116], [-0.25, -0.082]]) {
        b.add(mat('chrome'), new THREE.CylinderGeometry(0.011, 0.012, 0.014, 14), x, y, 0.033, Math.PI / 2, 0, 0);
      }
      b.box(mat('maple'), 0.595, 0.05, 0.03, 0.3675, 0, 0.027);
      b.box(mat('rosewood'), 0.595, 0.05, 0.006, 0.3675, 0, 0.045);
      frets(b, 0.66, 0.864, 0.08, 24, 0.05, 0.048);
      b.box(mat('bone'), 0.005, 0.05, 0.008, 0.6625, 0, 0.046);
      b.box(mat('maple'), 0.195, 0.09, 0.016, 0.7625, 0.012, 0.022);
      for (let i = 0; i < 4; i++) {
        const x = 0.7 + i * 0.045;
        rod(b, mat('chrome'), 0.005, [x, 0.035, 0.03], [x, 0.035, 0.045], 8);
        b.box(mat('chrome'), 0.022, 0.026, 0.006, x, 0.066, 0.022);
      }
      strings(b, 4, -0.25, 0.036, 0.019, 0.66, 0.0505, 0.011, 0.0019, 0.0012);
    }),
  }),

  violin: () => ({
    main: parts((b) => {
      const shape = outline([[-0.185, 0], [-0.179, 0.058], [-0.152, 0.094], [-0.102, 0.103], [-0.058, 0.093], [-0.032, 0.076], [-0.018, 0.06], [0.002, 0.056], [0.022, 0.06], [0.038, 0.073], [0.072, 0.082], [0.118, 0.08], [0.153, 0.06], [0.171, 0]]);
      const body = new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.003, bevelSegments: 3, curveSegments: 5 });
      body.translate(0, 0, -0.015);
      b.add(mat('varnish'), body);
      for (const s of [-1, 1]) b.add(mat('hole'), new THREE.BoxGeometry(0.058, 0.0035, 0.002), -0.04, s * 0.038, 0.0232, 0, 0, s * 0.18);
      b.box(mat('ebony'), 0.27, 0.03, 0.008, 0.175, 0, 0.037);
      b.box(mat('varnish'), 0.145, 0.024, 0.022, 0.2375, 0, 0.022);
      b.box(mat('varnish'), 0.065, 0.022, 0.034, 0.342, 0, 0.018);
      for (const y of [-0.0065, 0.0065]) b.add(mat('varnish'), new THREE.TorusGeometry(0.011, 0.0055, 6, 14), 0.384, y, 0.02, Math.PI / 2, 0, 0);
      for (const [x, s] of [[0.322, 1], [0.336, -1], [0.35, 1], [0.364, -1]]) {
        rod(b, mat('ebony'), 0.003, [x, 0, 0.02], [x, s * 0.03, 0.02], 6);
        b.box(mat('ebony'), 0.012, 0.006, 0.018, x, s * 0.033, 0.02);
      }
      b.box(mat('ebony'), 0.004, 0.03, 0.008, 0.31, 0, 0.041);
      b.box(mat('maple'), 0.003, 0.042, 0.026, -0.05, 0, 0.036);
      b.box(mat('ebony'), 0.085, 0.034, 0.008, -0.1325, 0, 0.03);
      b.box(mat('ebony'), 0.05, 0.055, 0.012, -0.163, 0.042, 0.029);
      for (let i = 0; i < 4; i++) {
        const k = i - 1.5;
        rod(b, mat('string'), 0.0005, [-0.095, k * 0.008, 0.035], [-0.05, k * 0.011, 0.0495], 3);
        rod(b, mat('string'), 0.0005, [-0.05, k * 0.011, 0.0495], [0.31, k * 0.005, 0.0455], 3);
      }
    }),
  }),

  cello: () => ({
    main: parts((b) => {
      const shape = outline([[-0.45, 0], [-0.44, 0.13], [-0.395, 0.198], [-0.3, 0.222], [-0.19, 0.2], [-0.125, 0.162], [-0.092, 0.124], [-0.05, 0.116], [-0.01, 0.124], [0.03, 0.15], [0.1, 0.172], [0.19, 0.166], [0.258, 0.128], [0.3, 0]]);
      const body = new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.006, bevelSegments: 3, curveSegments: 5 });
      body.translate(0, 0, -0.05);
      b.add(mat('cello'), body);
      for (const s of [-1, 1]) b.add(mat('hole'), new THREE.BoxGeometry(0.13, 0.007, 0.003), -0.1, s * 0.085, 0.0702, 0, 0, s * 0.15);
      b.add(mat('ebony'), new THREE.BoxGeometry(0.6, 0.058, 0.012), 0.28, 0, 0.089, 0, 0.11, 0);
      b.add(mat('cello'), new THREE.BoxGeometry(0.28, 0.05, 0.045), 0.44, 0, 0.052, 0, 0.142, 0);
      b.add(mat('cello'), new THREE.BoxGeometry(0.1, 0.042, 0.05), 0.63, 0, 0.026, 0, 0.14, 0);
      for (const y of [-0.008, 0.008]) b.add(mat('cello'), new THREE.TorusGeometry(0.021, 0.011, 6, 14), 0.695, y, 0.018, Math.PI / 2, 0, 0);
      for (const [x, s] of [[0.6, 1], [0.622, -1], [0.644, 1], [0.666, -1]]) {
        const z = 0.026 - (x - 0.63) * 0.14;
        rod(b, mat('ebony'), 0.005, [x, 0, z], [x, s * 0.05, z], 6);
        b.box(mat('ebony'), 0.02, 0.01, 0.03, x, s * 0.055, z);
      }
      b.box(mat('ebony'), 0.006, 0.058, 0.01, 0.58, 0, 0.064);
      b.box(mat('maple'), 0.006, 0.09, 0.072, -0.12, 0, 0.106);
      b.box(mat('ebony'), 0.17, 0.07, 0.012, -0.335, 0, 0.08);
      rod(b, mat('chrome'), 0.005, [-0.45, 0, 0], [-0.72, 0, 0], 8);
      rod(b, mat('rubber'), 0.016, [-0.445, 0, 0], [-0.475, 0, 0], 12);
      for (let i = 0; i < 4; i++) {
        const k = i - 1.5;
        rod(b, mat('string'), 0.0009, [-0.26, k * 0.016, 0.087], [-0.12, k * 0.022, 0.142], 3);
        rod(b, mat('string'), 0.0009, [-0.12, k * 0.022, 0.142], [0.58, k * 0.0095, 0.069], 3);
      }
    }),
  }),

  sax: () => {
    const r = (x) => 0.042 + (0.013 - 0.042) * ((x - 0.03) / 0.47);
    return {
      main: parts((b) => {
        const B = mat('brass');
        rod(b, B, 0.042, [0.03, 0, 0], [0.5, 0, 0], 20, 0.013);
        bezier(b, B, [0.035, 0, 0], [-0.085, 0.045, 0.012], [0.035, 0.088, 0.03], null, 0.043, 16, 14);
        rod(b, B, 0.044, [0.035, 0.088, 0.03], [0.2, 0.088, 0.03], 18, 0.05);
        // Campana svasata e leggermente in avanti (interno visibile)
        const prof = [];
        for (let i = 0; i <= 10; i++) {
          const k = i / 10;
          prof.push(new THREE.Vector2(0.05 + 0.04 * Math.pow(k, 2.2), k * 0.1));
        }
        const bd = [Math.cos(0.35), 0, Math.sin(0.35)];
        along(b, mat('brassIn'), new THREE.LatheGeometry(prof, 24), [0.2, 0.088, 0.03], bd);
        const rim = new THREE.TorusGeometry(0.09, 0.0045, 6, 28);
        rim.rotateX(Math.PI / 2);
        along(b, B, rim, [0.2 + bd[0] * 0.1, 0.088, 0.03 + bd[2] * 0.1], bd);
        // Collo ricurvo verso la bocca e bocchino nero con la fascetta
        bezier(b, B, [0.5, 0, 0], [0.57, 0, 0.005], [0.605, 0, -0.035], [0.607, 0, -0.085], 0.0115, 14, 10);
        rod(b, mat('rubber'), 0.0125, [0.607, 0, -0.083], [0.622, 0, -0.128], 14, 0.008);
        rod(b, mat('nickel'), 0.0135, [0.6072, 0, -0.088], [0.609, 0, -0.097], 14);
        // Chiavi con le madreperle sul davanti, tamponi sul fianco, aste, poggiapollice e anello della tracolla
        for (const x of [0.12, 0.155, 0.19, 0.3, 0.335, 0.37]) {
          rod(b, B, 0.0105, [x, 0, r(x) - 0.002], [x, 0, r(x) + 0.004], 14);
          rod(b, mat('pearl'), 0.0075, [x, 0, r(x) + 0.004], [x, 0, r(x) + 0.0065], 14);
        }
        for (const x of [0.07, 0.11, 0.16, 0.22, 0.28, 0.34, 0.4, 0.45]) {
          rod(b, B, 0.009 + r(x) * 0.22, [x, -(r(x) - 0.004), 0.012], [x, -(r(x) + 0.006), 0.014], 14);
        }
        rod(b, B, 0.0022, [0.09, -0.02, r(0.09) + 0.008], [0.43, -0.012, r(0.43) + 0.008], 5);
        rod(b, B, 0.0022, [0.09, 0.02, r(0.09) + 0.008], [0.43, 0.012, r(0.43) + 0.008], 5);
        b.box(B, 0.024, 0.02, 0.01, 0.17, 0, -r(0.17) - 0.004);
        b.add(B, new THREE.TorusGeometry(0.008, 0.0018, 6, 12), 0.39, 0, -r(0.39) - 0.009, 0, Math.PI / 2, 0);
        rod(b, B, 0.0018, [0.52, 0, 0.012], [0.598, 0, -0.03], 5);
      }),
    };
  },

  trumpet: () => ({
    main: parts((b) => {
      const B = mat('brass'), S = mat('silver');
      // Bocchino (origine = bordo alle labbra) e canneggio d'imboccatura accanto ai pistoni
      rod(b, S, 0.0135, [0, 0, 0], [0.018, 0, 0], 16, 0.007);
      rod(b, S, 0.007, [0.018, 0, 0], [0.085, 0, 0], 12, 0.005);
      bezier(b, B, [0.085, 0, 0], [0.13, 0, 0], [0.15, 0, 0.018], [0.19, 0, 0.018], 0.0055, 10, 8);
      rod(b, B, 0.0058, [0.19, 0, 0.018], [0.4, 0, 0.018], 10, 0.0065);
      bezier(b, B, [0.4, 0, 0.018], [0.445, 0, 0.018], [0.445, -0.05, 0.016], [0.4, -0.05, 0.012], 0.0065, 12, 8);
      rod(b, B, 0.0065, [0.4, -0.05, 0.012], [0.272, -0.05, 0.004], 10);
      // Tre pistoni con i bottoni di madreperla
      for (const x of [0.215, 0.24, 0.265]) {
        rod(b, S, 0.0088, [x, -0.075, 0], [x, 0.04, 0], 16);
        rod(b, S, 0.011, [x, 0.04, 0], [x, 0.05, 0], 16);
        rod(b, S, 0.0028, [x, 0.05, 0], [x, 0.064, 0], 6);
        rod(b, mat('pearl'), 0.0085, [x, 0.064, 0], [x, 0.069, 0], 16);
        rod(b, S, 0.0105, [x, -0.085, 0], [x, -0.075, 0], 16);
      }
      bezier(b, B, [0.215, -0.02, 0.008], [0.17, -0.02, 0.03], [0.17, -0.048, 0.03], [0.215, -0.048, 0.008], 0.005, 12, 6);
      bezier(b, B, [0.265, -0.03, 0.008], [0.33, -0.03, 0.032], [0.33, -0.058, 0.032], [0.265, -0.058, 0.008], 0.005, 12, 6);
      // Ritorno verso la campana
      rod(b, B, 0.006, [0.215, -0.068, -0.006], [0.11, -0.068, -0.012], 10);
      bezier(b, B, [0.11, -0.068, -0.012], [0.07, -0.068, -0.016], [0.07, -0.024, -0.02], [0.11, -0.024, -0.02], 0.0065, 12, 8);
      rod(b, B, 0.0065, [0.11, -0.024, -0.02], [0.36, -0.024, -0.02], 12, 0.0085);
      const prof = [];
      for (let i = 0; i <= 12; i++) {
        const k = i / 12;
        prof.push(new THREE.Vector2(0.0085 + 0.054 * Math.pow(k, 3), k * 0.15));
      }
      along(b, mat('brassIn'), new THREE.LatheGeometry(prof, 28), [0.36, -0.024, -0.02], [1, 0, 0]);
      const rim = new THREE.TorusGeometry(0.0625, 0.0028, 6, 32);
      rim.rotateX(Math.PI / 2);
      along(b, B, rim, [0.51, -0.024, -0.02], [1, 0, 0]);
      rod(b, B, 0.002, [0.3, 0, 0.018], [0.3, -0.024, -0.02], 4);
      rod(b, B, 0.002, [0.14, 0, 0.01], [0.14, -0.024, -0.02], 4);
    }),
  }),

  flute: () => ({
    main: parts((b) => {
      const S = mat('silver');
      rod(b, S, 0.0095, [-0.07, 0, 0], [0.6, 0, 0], 16);
      rod(b, S, 0.0105, [-0.086, 0, 0], [-0.07, 0, 0], 16);
      // Piattello e foro d'imboccatura rivolti verso le labbra
      const na = Math.atan2(-0.012, 0.02);
      const nx = Math.cos(na), nz = Math.sin(na);
      b.add(S, new THREE.BoxGeometry(0.032, 0.003, 0.02), 0, 0.0105 * nx, 0.0105 * nz, na, 0, 0);
      const hole = new THREE.CircleGeometry(0.0045, 14);
      hole.scale(1.4, 1, 1);
      b.add(mat('hole'), hole, 0, 0.0122 * nx, 0.0122 * nz, na - Math.PI / 2, 0, 0);
      for (const x of [0.15, 0.5]) rod(b, S, 0.0107, [x, 0, 0], [x + 0.016, 0, 0], 16);
      for (const x of [0.2, 0.235, 0.27, 0.305, 0.34, 0.39, 0.425, 0.46, 0.53, 0.565]) rod(b, S, 0.0068, [x, 0.0085, 0], [x, 0.0128, 0], 14);
      rod(b, S, 0.0018, [0.18, 0.006, 0.0108], [0.585, 0.006, 0.0108], 5);
    }),
  }),

  accordion: () => ({
    main: parts((b) => {
      // Lato del canto (tastiera a destra del musicista, −X)
      b.box(mat('accRed'), 0.14, 0.42, 0.18, -0.17, 0, 0);
      b.box(mat('chrome'), 0.11, 0.13, 0.004, -0.17, 0.12, 0.0915);
      b.box(mat('chrome'), 0.006, 0.4, 0.004, -0.103, 0, 0.0915);
      b.box(mat('keyWhite'), 0.012, 0.37, 0.07, -0.246, 0, 0.05);
      const n = 24, kh = 0.37 / n, pattern = [1, 1, 0, 1, 1, 1, 0];
      for (let k = 0; k < n - 1; k++) {
        const y = -0.185 + (k + 1) * kh;
        b.box(mat('keyGap'), 0.0125, 0.0012, 0.07, -0.246, y, 0.05);
        if (pattern[k % 7]) b.box(mat('keyBlack'), 0.009, kh * 0.6, 0.04, -0.255, y, 0.064);
      }
    }),
    bellows: parts((b) => {
      b.box(mat('bellows'), 0.2, 0.4, 0.17, 0, 0, 0);
      for (const y of [-0.2, 0.2]) for (const z of [-0.085, 0.085]) b.box(mat('chrome'), 0.2, 0.012, 0.012, 0, y, z);
    }),
    bass: parts((b) => {
      // Lato dei bassi (+X): bottoni e cinghia della mano sinistra
      b.box(mat('accRed'), 0.12, 0.42, 0.18, 0.16, 0, 0);
      for (let row = 0; row < 12; row++) for (let col = 0; col < 6; col++) {
        const y = -0.15 + row * (0.3 / 11), z = 0.005 + col * 0.013 + (row % 2) * 0.0065;
        rod(b, mat('keyWhite'), 0.0045, [0.22, y, z], [0.2265, y, z], 8);
      }
      // Cinghia ad arco: la mano sinistra ci passa sotto
      const arc = [];
      for (let i = 0; i <= 10; i++) { const y = -0.15 + i * 0.03; arc.push([0.222 + 0.077 * Math.pow(Math.cos((y / 0.15) * Math.PI / 2), 0.55), y]); }
      for (let i = 0; i < 10; i++) {
        const [xa, ya] = arc[i], [xb, yb] = arc[i + 1];
        b.add(mat('leather'), new THREE.BoxGeometry(0.004, Math.hypot(xb - xa, yb - ya) + 0.003, 0.05), (xa + xb) / 2, (ya + yb) / 2, -0.035, 0, 0, Math.atan2(xa - xb, yb - ya));
      }
    }),
  }),
};

/** Archetto lungo +X: impugnatura nell'origine, crini sotto la bacchetta (−Z). */
function buildBow(cello) {
  const k = cello ? 1.15 : 1, len = cello ? 0.71 : 0.74;
  return parts((b) => {
    rod(b, mat('bowStick'), 0.0042 * k, [-0.06, 0, 0], [len - 0.06, 0, -0.004], 6, 0.0028 * k);
    b.box(mat('ebony'), 0.05, 0.012 * k, 0.022 * k, -0.035, 0, -0.012 * k);
    rod(b, mat('nickel'), 0.0048 * k, [-0.072, 0, 0], [-0.06, 0, 0], 8);
    rod(b, mat('leather'), 0.0056 * k, [-0.005, 0, 0], [0.045, 0, -0.0003], 8);
    b.box(mat('bone'), 0.018, 0.006 * k, 0.018 * k, len - 0.065, 0, -0.011 * k);
    const L = len - 0.09, ang = Math.atan2(0.006, L);
    b.add(mat('hair'), new THREE.BoxGeometry(L, 0.009 * k, 0.0012), -0.012 + L / 2, 0, -0.02 * k + 0.003, 0, -ang, 0);
  });
}

/** Bacchetta lungo +Z: impugnatura nell'origine, punta a 0,32 m. */
function buildStick() {
  return parts((b) => {
    rod(b, mat('stick'), 0.0072, [0, 0, -0.08], [0, 0, 0.29], 8, 0.0058);
    rod(b, mat('stick'), 0.0058, [0, 0, 0.29], [0, 0, 0.318], 8, 0.0025);
    b.add(mat('stick'), new THREE.SphereGeometry(0.005, 8, 6), 0, 0, 0.322);
  });
}

const TEMPLATES = new Map();
function template(key, make) {
  let t = TEMPLATES.get(key);
  if (!t) {
    t = make();
    TEMPLATES.set(key, t);
  }
  return t;
}

/** Copia di uno strumento portato (geometrie e materiali condivisi). La fisarmonica ha userData.setOpen(m). */
export function makeInstrument(kind) {
  const g = new THREE.Group();
  g.name = 'instrument';
  if (!HELD_KINDS.has(kind)) return g;
  const t = template(kind, BUILD[kind]);
  addParts(t.main, g);
  if (t.bellows) {
    const bel = new THREE.Group();
    const bass = new THREE.Group();
    addParts(t.bellows, bel);
    addParts(t.bass, bass);
    g.add(bel, bass);
    g.userData.setOpen = (o) => {
      bel.scale.x = (0.2 + o) / 0.2;
      bel.position.x = o / 2;
      bass.position.x = o;
    };
  }
  return g;
}

export function makeBow(cello = false) {
  const g = new THREE.Group();
  addParts(template(cello ? 'bowC' : 'bowV', () => buildBow(cello)), g);
  return g;
}

export function makeStick() {
  const g = new THREE.Group();
  addParts(template('stick', buildStick), g);
  return g;
}

/* =====================================================================
   Strumento in mano al musicista
   ===================================================================== */
const _p = new THREE.Vector3();
const _t = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _hl = new THREE.Vector3();
const _hr = new THREE.Vector3();
const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _mb = new THREE.Matrix4();
const _Z = new THREE.Vector3(0, 0, 1);
/** Seduta della batteria (sgabello alto 0,55 m + 2 cm): lì sta il bacino del batterista. Così pianoforte e arpa. */
const SEATS = { drums: 0.57, piano: 0.52, harp: 0.57 };

/* ---------------------------------------------------------------------------------------------------------------------
   Mani dei musicisti: per ogni strumento i nodi di presa (hands.js) nelle sue coordinate, L = destra anatomica e
   R = sinistra. HeldInstrument li muove con playPoints e l'animatore ci porta le mani (toolGrips).
   beat(t) = quale posizione delle dita (userData.shapes) usare al tempo t.
   --------------------------------------------------------------------------------------------------------------------- */
const V3 = (a) => new THREE.Vector3(...a);
/**
 * Sinistra su un manico lungo X con le corde davanti (+Z): pollice dietro, polpastrelli sulle corde, palmo sotto il
 * bordo −Y. tilt = quanto la mano passa davanti (0 = di lato, violino); chords = posizioni di traverso delle quattro dita.
 */
function neckHand(g, x, { top, back, half, tilt, chords, span = 0.0155, out = 0.12 }) {
  const c = Math.cos(tilt), s = Math.sin(tilt), z = top + 0.0064;
  const thumb = [x + 0.012, -half * 0.5 + 0.012 * (1 - s), back - 0.0065 * s];
  return tipNode(g, 'R', [x, -half - 0.006 * c + 0.007 * s, top + 0.006 * s + 0.007 * c], [1, 0, 0], [0, c, -s],
    chords.map((ys) => [...ys.map((y, k) => (y === null ? null : [x + span * (1.5 - k), y, z])), thumb]), { out, id: 'neck', pole: [0, -0.4 - 0.6 * c * c, 1] });
}
const CHORDS = [[0.004, 0.0125, -0.001, -0.009], [0.0125, 0.001, 0.0105, -0.004]];

/** Archetto tra pollice e dita, mignolo appoggiato sulla bacchetta: presa nello spazio della mano e punto in cui passa. */
const BOW_AT = [0, -0.0785, -0.0262];
const BOW_TIPS = [[0.0245, -0.1, -0.034], [0.0076, -0.0985, -0.0372], [-0.0073, -0.0975, -0.0372], [-0.0215, -0.084, -0.0185], [0.0065, -0.0745, -0.0338]];
function bowHand(g, out) {
  const n = tipNode(g, 'L', [0, 0, 0], [1, 0, 0], [0, 0, -1], [BOW_TIPS], { out, id: 'bow', local: true });
  Object.assign(n.userData.grasp, { y: BOW_AT[1] + 0.08, z: BOW_AT[2] - 0.02 });
  return n;
}

/** Bacchetta della batteria: punto della mano destra in cui passa (la sinistra è a specchio) e polpastrelli attorno. */
const STICK_AT = [0.012, -0.0921, -0.0235];
const STICK_TIPS = [[0.0195, -0.1238, -0.0265], [0.0076, -0.0905, -0.0385], [-0.0073, -0.0665, -0.0385], [-0.0217, -0.05, -0.0365], [0.0217, -0.0795, -0.0262]];

/** Plettro stretto tra pollice e indice: spazio della presa (punto, direzione della punta). */
const PICK = { p: [0.012, 0.003, -0.05], d: [0, -0.35, -0.94] };
function pickHand(g) {
  const n = gripNode(g, 'L', [0, 0, 0], [0.85, 0.5, 0], [0.06, -0.12, -1], 0.01, { out: 0.35 });
  n.userData.grasp = { kind: 'pick', x: PICK.p[0], y: PICK.p[1], z: PICK.p[2], p: PICK.p, d: PICK.d, r: 0.0012, id: 'plectrum' };
  return n;
}

/** Il plettro, già al suo posto nello spazio della mano. */
function makePick() {
  const g = new THREE.Group();
  addParts(template('pick', () => parts((b) => {
    const s = new THREE.Shape();
    s.moveTo(-0.0095, 0.0135);
    s.quadraticCurveTo(0, 0.0165, 0.0095, 0.0135);
    s.quadraticCurveTo(0.0145, 0.011, 0.0118, 0.004);
    s.quadraticCurveTo(0.0075, -0.0095, 0.0018, -0.0125);
    s.quadraticCurveTo(0, -0.0135, -0.0018, -0.0125);
    s.quadraticCurveTo(-0.0075, -0.0095, -0.0118, 0.004);
    s.quadraticCurveTo(-0.0145, 0.011, -0.0095, 0.0135);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.0009, bevelEnabled: false, curveSegments: 5 });
    geo.translate(0, 0, -0.00045);
    b.add(mat('tortoise'), geo);
  })), g);
  const x = new THREE.Vector3(1, 0, 0), y = V3(PICK.d).normalize().negate();
  g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)));
  g.position.set(PICK.p[0], PICK.p[1] - 0.08, PICK.p[2] + 0.02);
  return g;
}

/** Mano su una fila di tasti: polpastrelli in `at` + scostamenti; ogni forma solleva alcune dita di `lift`. */
const ups = (tips, lift, sets) => sets.map((up) => tips.map((p, k) => (p && up.includes(k) ? p.map((v, i) => v + lift[i]) : p)));
const step = (rate, n) => (t) => ((Math.floor(t * rate) % n) + n) % n;

const PLAY_HANDS = {
  guitar: (g) => ({ L: pickHand(g), R: neckHand(g, 0.47, { top: 0.052, back: 0.015, half: 0.026, tilt: 0.66, chords: CHORDS }), lift: [0, 0, -0.006], beatR: (t) => (Math.sin(t * Math.PI / 2) > 0 ? 0 : 1) }),
  eguitar: (g) => ({ L: pickHand(g), R: neckHand(g, 0.44, { top: 0.048, back: 0.012, half: 0.023, tilt: 0.66, chords: CHORDS }), lift: [0, 0, 0.003], beatR: (t) => (Math.sin(t * Math.PI / 2) > 0 ? 0 : 1) }),
  bass: (g) => ({
    // Indice e medio pizzicano a turno, pollice appoggiato sul pick-up
    L: tipNode(g, 'L', [-0.045, 0.03, 0.082], [0.55, 0.83, 0], [0, 0, -1], [
      [[0.021, -0.112, -0.05], [0.0076, -0.094, -0.046], [-0.0073, -0.098, -0.04], [-0.0217, -0.09, -0.036], [0.034, -0.062, -0.045]],
      [[0.021, -0.094, -0.044], [0.0076, -0.114, -0.05], [-0.0073, -0.098, -0.04], [-0.0217, -0.09, -0.036], [0.034, -0.062, -0.045]]], { out: 0.35, id: 'pluck', local: true }),
    R: neckHand(g, 0.6, { top: 0.048, back: 0.012, half: 0.025, tilt: 0.66, span: 0.018, chords: [[0.006, -0.003, -0.01, -0.014], [-0.004, 0.009, 0.001, -0.012]] }), beatL: step(5, 2), beatR: step(1.25, 2),
  }),
  violin: (g) => ({ L: bowHand(g, 0.5), R: neckHand(g, 0.27, { top: 0.041, back: 0.011, half: 0.015, tilt: 0.05, chords: [[0.004, -0.003, 0.004, -0.004], [-0.004, 0.004, -0.002, 0.004]] }), beatR: step(3, 2) }),
  cello: (g) => ({ L: bowHand(g, 0.35), R: neckHand(g, 0.5, { top: 0.0707, back: 0.021, half: 0.029, tilt: 0.93, span: 0.019, chords: [[0.008, -0.002, 0.006, -0.01], [-0.006, 0.01, -0.004, 0.006]] }), beatR: step(1.5, 2) }),
  sax: (g) => {
    const low = [[0.19, 0, 0.0448], [0.155, 0, 0.047], [0.12, 0, 0.0492], [0.094, 0.006, 0.05], [0.2, 0.034, 0.05]];
    const high = [[0.37, 0, 0.0336], [0.335, 0, 0.0357], [0.3, 0, 0.0379], [0.279, -0.014, 0.036], [0.345, -0.003, -0.031]];
    return {
      L: tipNode(g, 'L', [0.155, 0.042, 0.079], [1, 0, 0], [0, 0.2, -0.98], ups(low, [0, 0, 0.011], [[], [1], [1, 2], [2]]), { out: 0.25, id: 'saxlow' }),
      R: tipNode(g, 'R', [0.335, -0.02, 0.026], [1, 0, 0], [0, 0.88, -0.48], ups(high, [0, 0, 0.011], [[], [2], [1], [1, 2]]), { out: 0.15, id: 'saxhigh' }), beatL: step(6, 4), beatR: step(4.5, 4),
    };
  },
  trumpet: (g) => ({
    L: tipNode(g, 'L', [0.243, 0.09, 0.043], [-1, 0, 0], [0, -0.966, -0.26], ups([[0.215, 0.0755, 0], [0.24, 0.0755, 0], [0.265, 0.0755, 0], [0.285, 0.066, 0.014], [0.224, 0.05, 0.044]], [0, 0.009, 0], [[], [0], [1, 2], [2]]), { out: 0.4, id: 'valves' }),
    R: gripNode(g, 'R', [0.25, -0.022, -0.003], [0, 1, 0], [0, 0, 1], 0.027, { out: 0.25 }), beatL: step(6, 4),
  }),
  flute: (g) => {
    const top = 0.0193, R0 = [[0.235, top, 0], [0.255, top, 0], [0.272, top, 0], [0.29, 0.012, -0.012], [0.246, -0.0172, 0.003]], L0 = [[0.385, top, 0], [0.405, top, 0], [0.425, top, 0], [0.442, 0.014, 0.012], [0.392, -0.0172, -0.003]];
    return {
      L: tipNode(g, 'L', [0.41, -0.004, 0.0215], [-1, 0, 0], [0, 0.5, -0.87], ups(L0, [0, 0.01, 0.002], [[], [1], [2], [1, 2]]), { out: 0.3, id: 'fluteR' }),
      R: tipNode(g, 'R', [0.262, -0.004, -0.0215], [-1, 0, 0], [0, 0.5, 0.87], ups(R0, [0, 0.01, -0.002], [[], [2], [0], [1]]), { out: 0.3, id: 'fluteL' }), beatL: step(5, 4), beatR: step(6.5, 4),
    };
  },
  accordion: (g) => ({
    L: tipNode(g, 'L', [-0.286, 0.02, 0.018], [0, 1, 0], [1, 0, 0], ups([[-0.2586, 0.049, 0.06], [-0.2586, 0.031, 0.064], [-0.2586, 0.013, 0.062], [-0.2586, -0.006, 0.05], [-0.262, 0.064, 0.018]], [-0.011, 0, 0.002], [[1, 3], [0, 2, 4], [0, 1], [2, 3]]), { out: 0.2, id: 'keysR' }),
    R: tipNode(g, 'R', [0.263, 0, -0.004], [0, 1, 0], [-1, 0, 0], ups([[0.233, 0.026, 0.042], [0.233, 0.009, 0.046], [0.233, -0.008, 0.044], [0.233, -0.025, 0.036], null], [0.01, 0, 0.002], [[1], [0, 2], [3]]), { out: 0.2, id: 'buttons' }), beatL: step(4, 4), beatR: step(2.6, 3),
  }),
  piano: (g) => {
    const hand = (m) => ups([[m * 0.027, -0.043, 0.047], [m * 0.0085, -0.043, 0.052], [-m * 0.01, -0.043, 0.049], [-m * 0.031, -0.043, 0.036], [m * 0.047, -0.043, 0.012]], [0, 0.013, 0], [[1, 3], [0, 2], [1, 4], [0, 2, 3]]);
    return { L: tipNode(g, 'L', [0, 0, 0], [1, 0, 0], [0, -1, 0], hand(1), { out: 0.12, id: 'keyL' }), R: tipNode(g, 'R', [0, 0, 0], [-1, 0, 0], [0, -1, 0], hand(-1), { out: 0.12, id: 'keyR' }), beatL: step(13 / Math.PI, 4), beatR: step(11 / Math.PI, 4) };
  },
  harp: (g) => {
    // Dita verso le corde (piano a x = −0,17): pizzicano e si chiudono nel palmo
    const hand = (m) => [[[m * 0.045, 0.03, 0.046], [m * 0.045, 0.01, 0.05], [m * 0.045, -0.01, 0.046], null, [m * 0.04, 0.056, 0.024]], [[m * 0.03, 0.026, 0.022], [m * 0.03, 0.009, 0.022], [m * 0.045, -0.01, 0.046], null, [m * 0.036, 0.05, 0.03]]];
    return { L: tipNode(g, 'L', [0, 0, 0], [0, 1, 0], [1, 0, 0], hand(1), { out: 0.2, id: 'harpL' }), R: tipNode(g, 'R', [0, 0, 0], [0, 1, 0], [-1, 0, 0], hand(-1), { out: 0.2, id: 'harpR' }), beatL: step(2.4, 2), beatR: step(1.9, 2) };
  },
  drums: (g) => {
    // La bacchetta (verso +Z) attraversa il palmo di sbieco: perno tra pollice e indice, le altre dita la accompagnano
    const hand = (side, m) => {
      const n = tipNode(g, side, [0, 0, 0], [m * 0.693, 0.52, 0.5], [m * 0.6, -0.8, 0], [STICK_TIPS], { out: 0.05, id: 'stick', pole: [0, -1, 0.3], local: true });
      Object.assign(n.userData.grasp, { x: m * STICK_AT[0], y: STICK_AT[1] + 0.08, z: STICK_AT[2] - 0.02 });
      return n;
    };
    return { L: hand('L', 1), R: hand('R', -1) };
  },
};
/** Punto della mano (spazio della mano) su cui ruota l'archetto. */
const BOW_PIVOT = V3(BOW_AT);

/** Punti colpiti dalle bacchette (coordinate della batteria, origine ai piedi dello sgabello). */
const DRUM_HIT = {
  snare: [0.12, 0.645, 0.46], ride: [-0.42, 1.015, 0.6], tom1: [0.15, 0.935, 0.64], tom2: [-0.13, 0.945, 0.66], floor: [-0.45, 0.645, 0.4],
};
const _fillA = [0, 0, 0];
const _fillB = [0, 0, 0];
/** Rullata: dal primo tom al secondo e poi al timpano (k da 0 a 1). */
function fillPoint(k, out) {
  const a = k < 0.5 ? DRUM_HIT.tom1 : DRUM_HIT.tom2;
  const c = k < 0.5 ? DRUM_HIT.tom2 : DRUM_HIT.floor;
  const u = k < 0.5 ? k * 2 : (k - 0.5) * 2;
  for (let i = 0; i < 3; i++) out[i] = a[i] + (c[i] - a[i]) * u;
  return out;
}

/**
 * Strumenti della sala: dove stanno le mani al tempo dell'animatore (metri veri, origine ai piedi del musicista).
 * Per la batteria anche il punto dove va la punta della bacchetta (userData.tip): sale con la mano fra un colpo e l'altro.
 */
const FIXED_PLAY = {
  piano(time, L, R) {
    // Destra negli acuti, sinistra nei bassi; la mano accompagna le dita che premono
    const s = Math.sin, y = 0.777;
    L.position.set(-0.2 + s(time * 1.3) * 0.1, y + Math.max(0, s(time * 13)) * 0.01, 0.302);
    R.position.set(0.21 + s(time * 0.9 + 1) * 0.09, y + Math.max(0, s(time * 11 + 1)) * 0.01, 0.302);
  },
  harp(time, L, R) {
    // Una mano per lato: i polpastrelli sulle corde (x = −0,17)
    const s = Math.sin, k = time * 2.4;
    L.position.set(-0.222, 1.0 + s(k * 0.5 + 2) * 0.08, 0.3 + s(k * 0.8 + 1) * 0.03);
    R.position.set(-0.118, 0.95 + s(k * 0.45) * 0.09, 0.32 + s(k * 0.7) * 0.03);
  },
  drums(time, L, R) {
    // Destra sul ride a ottavi, sinistra sul rullante al 2 e al 4; nel rullo scendono dai tom al timpano
    const beat = time * (110 / 60), fill = Math.floor(beat / 4) % 4 === 3 && beat % 4 >= 2, k = ((beat % 4) - 2) / 2;
    const up = (v) => Math.abs(Math.sin(v * Math.PI));
    if (fill) {
      drumHand(L, fillPoint(k, _fillA), -1, up(beat * 2), 0.09, 0.2);
      drumHand(R, fillPoint(Math.max(0, k - 0.12), _fillB), 1, up(beat * 2 + 0.5), 0.09, 0.2);
    } else {
      drumHand(L, DRUM_HIT.ride, -1, up(beat * 2), 0.035, 0.13);
      drumHand(R, DRUM_HIT.snare, 1, up((beat + 1) / 2), 0.13, 0.26);
    }
  },
};
/** Mano che impugna la bacchetta: dietro il punto colpito, dalla parte della sua spalla; u = quanto è alzata (0 = colpo). */
function drumHand(n, hit, sx, u, rise, tipRise) {
  const T = (n.userData.tip ||= new THREE.Vector3()).set(...hit), dx = sx * 0.18 - T.x, dz = -T.z, l = Math.hypot(dx, dz);
  n.position.set(T.x + (dx / l) * 0.3, T.y + 0.085 + rise * u, T.z + (dz / l) * 0.3);
  T.y += tipRise * u;
  _x.subVectors(T, n.position).normalize();
  n.quaternion.setFromUnitVectors(_Z, _x).multiply(n.userData.q0);
}

/**
 * Strumento portato da un personaggio (giocatore, musicista NPC o amico): montato sul busto (o sul bacino per il
 * violoncello) con la matrice di rigFrame. Archetto e bacchette sono figli della mano (punto di presa): seguono le
 * dita a ogni fotogramma e si orientano verso il punto di contatto delle corde o il tamburo colpito.
 * update(animatore) dopo l'aggiornamento della posa.
 */
export class HeldInstrument {
  constructor(person, kind) {
    this.person = person;
    this.u = person.userData;
    this.kind = kind;
    this.group = null;
    this.bow = null;
    this.sticks = null;
    this.pick = null;
    this.base = null; // strumenti della sala: spazio dello strumento (metri veri, origine ai piedi del musicista)
    this.time = NaN;
    if (HELD_KINDS.has(kind)) {
      const r = MUSIC_RIGS[kind];
      const F = rigFrame(kind);
      this.group = makeInstrument(kind);
      this.group.position.copy(F.pos);
      this.group.quaternion.copy(F.quat);
      if (r.body) {
        this.group.position.y += 0.08; // spazio del corpo = bacino + 8 cm (origine del busto senza la sua rotazione)
        this.u.hips.add(this.group);
      } else this.u.spine.add(this.group);
      if (r.bow) {
        this.bow = makeBow(kind === 'cello');
        this.bow.position.copy(BOW_PIVOT);
        this.u.handL.add(this.bow); // mano destra (braccio 'L')
      } else if (kind === 'guitar' || kind === 'eguitar') {
        this.pick = makePick();
        this.u.handL.add(this.pick);
      }
    } else {
      const s = this.u.scale || 1;
      this.base = new THREE.Group();
      this.base.scale.setScalar(1 / s);
      this.base.position.y = -SEATS[kind] / s;
      this.u.hips.add(this.base);
      if (kind === 'drums') {
        this.sticks = [makeStick(), makeStick()];
        this.sticks.forEach((o, i) => o.position.set(i ? -STICK_AT[0] : STICK_AT[0], STICK_AT[1], STICK_AT[2]));
        this.u.handL.add(this.sticks[0]);
        this.u.handR.add(this.sticks[1]);
      }
    }
    // Mani: i nodi di presa seguono la musica, l'animatore ci porta braccia e dita
    const H = this.hands = PLAY_HANDS[kind](this.group || this.base);
    for (const n of [H.L, H.R]) { n.userData.p0 = n.position.clone(); n.userData.q0 = n.quaternion.clone(); }
    this.grips = { L: { a: H.L, b: null, w: 0 }, R: { a: H.R, b: null, w: 0 }, pose: (t) => this.pose(t) };
    this.anim = null;
  }

  update(anim) {
    if (!anim || !this.hands) return;
    if (this.anim !== anim) { this.anim = anim; anim.toolGrips = this.grips; }
    if (this.time !== anim.time) this.pose(anim.time);
    if (this.group && this.group.userData.setOpen) this.group.userData.setOpen(accordionOpen(anim.time));
    if (this.bow) this.updateBow();
    if (this.sticks) for (const [i, side] of [[0, 'L'], [1, 'R']]) this.aimStick(this.sticks[i], this.u['hand' + side], this.hands[side].userData.tip);
  }

  /** Mani e dita sullo strumento al tempo dell'animatore (la chiama lui, prima di muovere le braccia). */
  pose(time) {
    this.time = time;
    const { L, R, beatL, beatR, lift } = this.hands, kind = this.kind;
    if (beatL) L.userData.grasp = L.userData.shapes[beatL(time)];
    if (beatR) R.userData.grasp = R.userData.shapes[beatR(time)];
    if (this.base) return FIXED_PLAY[kind](time, L, R);
    const r = MUSIC_RIGS[kind];
    playPoints(kind, time, _hl, _hr);
    R.position.copy(R.userData.p0).add(_hr).sub(_t.set(...r.R));
    if (r.bow) {
      // Archetto: pollice verso la punta, dorso della mano opposto alle corde
      L.position.copy(_hl);
      _x.set(r.bow[0], r.bow[1], r.bow[2] + 0.02).sub(_hl).normalize();
      _z.set(0, 0, 1).addScaledVector(_x, -_x.z).normalize();
      L.quaternion.setFromRotationMatrix(_mb.makeBasis(_x, _y.crossVectors(_z, _x), _z));
    } else if (lift) L.position.set(_hl.x + lift[0], _hl.y + lift[1], _hl.z + lift[2]);
    else L.position.copy(L.userData.p0).add(_hl).sub(_t.set(...r.L));
  }

  /** Orienta un figlio della mano in modo che nel mondo abbia la rotazione q. */
  setWorldQuat(obj, hand, q) {
    hand.getWorldQuaternion(_qa);
    obj.quaternion.copy(_qa.invert().multiply(q));
  }

  /** Archetto: tallone nella mano destra, crini sul punto di contatto (sopra le corde, lato tavola). */
  updateBow() {
    const hand = this.u.handL;
    hand.updateWorldMatrix(true, false);
    _p.copy(BOW_PIVOT).applyMatrix4(hand.matrixWorld);
    this.group.updateWorldMatrix(true, false);
    const B = MUSIC_RIGS[this.kind].bow;
    _t.set(B[0], B[1], B[2] + 0.02).applyMatrix4(this.group.matrixWorld);
    _x.subVectors(_t, _p);
    if (_x.lengthSq() < 1e-8) return;
    _x.normalize();
    this.group.getWorldQuaternion(_qb);
    _z.set(0, 0, 1).applyQuaternion(_qb).addScaledVector(_x, -_z.dot(_x));
    if (_z.lengthSq() < 1e-8) return;
    _z.normalize();
    _y.crossVectors(_z, _x);
    _qb.setFromRotationMatrix(_mb.makeBasis(_x, _y, _z));
    this.setWorldQuat(this.bow, hand, _qb);
  }

  /** Bacchetta dalla mano al punto colpito (spazio della batteria). */
  aimStick(stick, hand, target) {
    hand.updateWorldMatrix(true, false);
    _p.copy(stick.position).applyMatrix4(hand.matrixWorld);
    this.person.worldToLocal(_p);
    _t.copy(target);
    this.base.updateWorldMatrix(true, false);
    this.person.worldToLocal(_t.applyMatrix4(this.base.matrixWorld));
    // La punta tocca la pelle (o il piatto) senza attraversarla: si allunga in orizzontale oltre il centro
    const L = 0.32;
    const dx = _t.x - _p.x, dy = _t.y - _p.y, dz = _t.z - _p.z;
    const hz = Math.hypot(dx, dz) || 1e-6;
    if (Math.abs(dy) < L) {
      const hd = Math.sqrt(L * L - dy * dy);
      if (hd >= hz) _t.set(_p.x + (dx / hz) * hd, _t.y, _p.z + (dz / hz) * hd);
    }
    _x.subVectors(_t, _p).normalize();
    this.person.getWorldQuaternion(_qb);
    _x.applyQuaternion(_qb);
    _qb.setFromUnitVectors(_Z, _x);
    this.setWorldQuat(stick, hand, _qb);
  }

  dispose() {
    for (const o of [this.group, this.base, this.bow, this.pick, ...(this.sticks || [])]) if (o && o.parent) o.parent.remove(o);
    if (this.anim && this.anim.toolGrips === this.grips) this.anim.toolGrips = null;
    this.group = this.base = this.bow = this.pick = this.sticks = this.hands = this.anim = null;
  }
}

/* =====================================================================
   Strumenti fissi della sala (coordinate del musicista: origine ai suoi piedi, guarda verso +Z).
   Restituiscono il gruppo e i collider { solids: [mezze misure x, y, z, centro x, y, z] }.
   ===================================================================== */
function pianoShape(k = 1) {
  const cy = 0.88;
  const P = (x, y) => [x * k, cy + (y - cy) * k];
  const s = new THREE.Shape();
  s.moveTo(...P(-0.74, 0));
  s.lineTo(...P(0.74, 0));
  s.lineTo(...P(0.74, 1.3));
  s.quadraticCurveTo(...P(0.74, 1.75), ...P(0.22, 1.75));
  s.bezierCurveTo(...P(-0.25, 1.75), ...P(-0.35, 0.95), ...P(-0.74, 0.7));
  s.lineTo(...P(-0.74, 0));
  return s;
}

/** Pianoforte a coda con il coperchio aperto verso il pubblico (bassi a +X), leggio con spartito e panchetta. */
export function buildGrandPiano() {
  const b = new Batch();
  const P = mat('piano'), G = mat('gold');
  const Z0 = 0.45, TOP = 0.99;
  const body = new THREE.ExtrudeGeometry(pianoShape(), { depth: 0.27, bevelEnabled: false, curveSegments: 12 });
  body.rotateX(Math.PI / 2);
  body.translate(0, TOP - 0.06, Z0);
  b.add(P, body);
  const ring = pianoShape();
  ring.holes.push(pianoShape(0.95));
  const rim = new THREE.ExtrudeGeometry(ring, { depth: 0.06, bevelEnabled: false, curveSegments: 12 });
  rim.rotateX(Math.PI / 2);
  rim.translate(0, TOP, Z0);
  b.add(P, rim);
  const plate = new THREE.ShapeGeometry(pianoShape(0.95), 12);
  plate.rotateX(Math.PI / 2);
  plate.scale(1, -1, 1); // faccia verso l'alto
  plate.translate(0, TOP - 0.057, Z0);
  b.add(mat('plate'), plate);
  // Coperchio aperto a 35°, incernierato sul lato dei bassi, con l'asta
  const lid = new THREE.ExtrudeGeometry(pianoShape(), { depth: 0.022, bevelEnabled: false, curveSegments: 12 });
  lid.rotateX(Math.PI / 2);
  lid.translate(-0.74, 0.025, Z0);
  lid.rotateZ(-0.6);
  lid.translate(0.74, TOP, 0);
  b.add(P, lid);
  rod(b, P, 0.009, [-0.66, TOP, Z0 + 0.7], [-0.37, TOP + 0.745, Z0 + 0.7], 8);
  // Tastiera: 52 bianchi e 36 neri (dai bassi a +X), listello, guance, copritastiera con filetto dorato
  b.box(mat('keys'), 1.22, 0.022, 0.15, 0, 0.716, 0.375);
  const hasBlack = [1, 0, 1, 1, 0, 1, 1]; // La Si Do Re Mi Fa Sol: nero dopo La, Do, Re, Fa, Sol
  for (let k = 0; k < 51; k++) if (hasBlack[k % 7]) b.box(mat('keyBlack'), 0.0125, 0.014, 0.092, 0.61 - (k + 1) * (1.22 / 52), 0.734, 0.404);
  b.box(P, 1.48, 0.06, 0.2, 0, 0.675, 0.37);
  b.box(P, 1.3, 0.05, 0.02, 0, 0.716, 0.292);
  for (const sx of [-1, 1]) b.box(P, 0.13, 0.13, 0.2, sx * 0.675, 0.715, 0.37);
  b.box(P, 1.22, 0.07, 0.05, 0, 0.765, 0.475);
  b.box(G, 0.36, 0.006, 0.002, 0, 0.778, 0.449);
  b.add(P, new THREE.BoxGeometry(0.82, 0.3, 0.018), 0, TOP + 0.14, 0.64, 0.3, 0, 0);
  b.add(mat('sheet'), new THREE.BoxGeometry(0.52, 0.24, 0.002), 0, TOP + 0.143, 0.63, 0.3, 0, 0);
  // Gambe con le ruote, lira con i pedali
  for (const [lx, lz] of [[-0.6, 0.62], [0.6, 0.62], [0.45, 1.9]]) {
    b.box(P, 0.09, 0.6, 0.09, lx, 0.36, lz);
    b.add(G, new THREE.CylinderGeometry(0.03, 0.03, 0.06, 12), lx, 0.03, lz, 0, 0, Math.PI / 2);
  }
  for (const sx of [-1, 1]) rod(b, P, 0.012, [sx * 0.07, 0.09, 0.66], [sx * 0.05, 0.66, 0.64], 8);
  b.box(P, 0.26, 0.05, 0.1, 0, 0.07, 0.66);
  for (const px of [-0.07, 0, 0.07]) b.box(G, 0.03, 0.014, 0.1, px, 0.06, 0.575);
  // Panchetta imbottita
  b.box(mat('seat'), 0.76, 0.07, 0.34, 0, 0.465, -0.01);
  b.box(P, 0.78, 0.05, 0.36, 0, 0.405, -0.01);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(P, 0.045, 0.38, 0.045, sx * 0.34, 0.19, -0.01 + sz * 0.14);
  const group = new THREE.Group();
  addParts(b.merge(), group);
  return { group, solids: [[0.74, 0.5, 0.96, 0, 0.5, 1.26], [0.39, 0.25, 0.18, 0, 0.25, -0.01]] };
}

/** Batteria: cassa con logo, rullante, due tom, timpano, ride, crash, charleston, pedali, sgabello e tappeto. */
export function buildDrumKit() {
  const b = new Batch();
  const C = mat('chrome');
  const drum = (x, y, z, r, h, rx = 0, rz = 0, logo = false) => {
    b.add(mat('shell'), new THREE.CylinderGeometry(r, r, h, 28, 1, true), x, y, z, rx, 0, rz);
    const top = new THREE.CircleGeometry(r, 28);
    top.rotateX(-Math.PI / 2);
    top.translate(0, h / 2, 0);
    b.add(logo ? mat('logo') : mat('head'), top, x, y, z, rx, 0, rz);
    const bot = new THREE.CircleGeometry(r, 28);
    bot.rotateX(Math.PI / 2);
    bot.translate(0, -h / 2, 0);
    b.add(mat('head'), bot, x, y, z, rx, 0, rz);
    for (const sy of [-1, 1]) {
      const hoop = new THREE.TorusGeometry(r + 0.004, 0.0085, 6, 28);
      hoop.rotateX(Math.PI / 2);
      hoop.translate(0, sy * (h / 2 - 0.004), 0);
      b.add(C, hoop, x, y, z, rx, 0, rz);
    }
    const n = r > 0.2 ? 10 : 6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const lug = new THREE.BoxGeometry(0.016, Math.min(0.07, h * 0.45), 0.02);
      lug.translate(Math.cos(a) * (r + 0.01), 0, Math.sin(a) * (r + 0.01));
      b.add(C, lug, x, y, z, rx, 0, rz);
    }
  };
  drum(0, 0.29, 0.8, 0.28, 0.42, Math.PI / 2, 0, true);
  drum(0.15, 0.565, 0.48, 0.18, 0.13, -0.08, -0.06);
  drum(0.17, 0.84, 0.67, 0.115, 0.17, -0.32, -0.08);
  drum(-0.14, 0.845, 0.69, 0.13, 0.19, -0.32, 0.1);
  drum(-0.47, 0.44, 0.42, 0.19, 0.38);
  const cymbal = (x, y, z, r, rx = 0, rz = 0) => {
    b.add(mat('cymbal'), new THREE.CylinderGeometry(0.03, r, 0.012, 40, 1), x, y, z, rx, 0, rz);
    const bell = new THREE.SphereGeometry(0.048, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    bell.scale(1, 0.5, 1);
    bell.translate(0, 0.004, 0);
    b.add(mat('cymbal'), bell, x, y, z, rx, 0, rz);
  };
  cymbal(-0.52, 1.0, 0.66, 0.28, -0.16, 0.12);
  cymbal(0.46, 1.2, 0.8, 0.23, -0.24, -0.14);
  cymbal(0.5, 0.935, 0.4, 0.18);
  cymbal(0.5, 0.91, 0.4, 0.18, Math.PI);
  const stand = (x, z, top, legR = 0.22) => {
    rod(b, C, 0.011, [x, 0.04, z], [x, top, z], 8);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4;
      rod(b, C, 0.007, [x, 0.3, z], [x + Math.cos(a) * legR, 0.01, z + Math.sin(a) * legR], 6);
    }
  };
  stand(-0.52, 0.66, 0.99);
  stand(0.46, 0.8, 1.19);
  stand(0.5, 0.4, 0.9);
  stand(0.15, 0.48, 0.5, 0.17);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.3;
    rod(b, C, 0.007, [-0.47 + Math.cos(a) * 0.205, 0.55, 0.42 + Math.sin(a) * 0.205], [-0.47 + Math.cos(a) * 0.25, 0.01, 0.42 + Math.sin(a) * 0.25], 6);
  }
  rod(b, C, 0.011, [0, 0.57, 0.8], [0, 0.72, 0.74], 8);
  rod(b, C, 0.009, [0, 0.72, 0.74], [0.13, 0.78, 0.69], 8);
  rod(b, C, 0.009, [0, 0.72, 0.74], [-0.1, 0.78, 0.71], 8);
  for (const sx of [-1, 1]) rod(b, C, 0.007, [sx * 0.24, 0.2, 0.95], [sx * 0.36, 0.01, 1.05], 6);
  b.box(C, 0.08, 0.02, 0.26, -0.09, 0.02, 0.45);
  rod(b, C, 0.006, [-0.09, 0.04, 0.55], [-0.09, 0.3, 0.57], 6);
  b.add(mat('rubber'), new THREE.SphereGeometry(0.025, 10, 8), -0.09, 0.3, 0.575);
  b.box(C, 0.08, 0.02, 0.24, 0.28, 0.02, 0.38);
  rod(b, C, 0.005, [0.32, 0.03, 0.42], [0.47, 0.06, 0.41], 5);
  b.add(mat('seat'), new THREE.CylinderGeometry(0.19, 0.18, 0.08, 22), 0, 0.51, 0);
  rod(b, C, 0.02, [0, 0.04, 0], [0, 0.47, 0], 10);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 1.0;
    rod(b, C, 0.008, [0, 0.2, 0], [Math.cos(a) * 0.24, 0.01, Math.sin(a) * 0.24], 6);
  }
  b.box(mat('rug'), 2.1, 0.012, 1.9, 0, 0.006, 0.42);
  const group = new THREE.Group();
  addParts(b.merge(), group);
  return { group, solids: [[0.85, 0.55, 0.48, 0, 0.55, 0.66], [0.21, 0.28, 0.21, 0, 0.28, 0]] };
}

/** Arpa da concerto appoggiata alla spalla destra (piano delle corde a x = −0,17) e sgabello. */
export function buildHarp() {
  const b = new Batch();
  const W = mat('harpWood'), G = mat('gold');
  const X = -0.17;
  b.box(W, 0.3, 0.13, 0.46, X, 0.065, 0.52);
  for (let i = 0; i < 7; i++) b.box(G, 0.022, 0.012, 0.06, X - 0.12 + i * 0.04, 0.02, 0.27);
  // Cassa armonica inclinata verso la spalla
  const sbLen = Math.hypot(0.47, 1.3);
  const sb = new THREE.CylinderGeometry(0.06, 0.14, sbLen, 16, 1);
  sb.scale(0.75, 1, 0.62);
  b.add(W, sb, X, 0.13 + 0.65, 0.52 - 0.235, -Math.atan2(0.47, 1.3), 0, 0);
  // Colonna con capitello dorato e collo a S
  rod(b, W, 0.034, [X, 0.13, 0.7], [X, 1.62, 0.66], 14, 0.03);
  b.add(G, new THREE.CylinderGeometry(0.05, 0.04, 0.14, 14), X, 1.69, 0.655);
  b.add(G, new THREE.CylinderGeometry(0.045, 0.05, 0.05, 14), X, 0.155, 0.7);
  const neckPts = [[0.66, 1.76], [0.56, 1.72], [0.44, 1.74], [0.3, 1.71], [0.18, 1.62], [0.08, 1.5], [0.03, 1.43]].map(([z, y]) => new THREE.Vector3(X, y, z));
  const curve = new THREE.CatmullRomCurve3(neckPts);
  const neck = new THREE.TubeGeometry(curve, 40, 0.032, 8, false);
  neck.translate(-X, 0, 0);
  neck.scale(0.55, 1, 1);
  neck.translate(X, 0, 0);
  b.add(W, neck);
  // Corde verticali dalla cassa al collo (Do rossi, Fa blu)
  const pts = curve.getPoints(160).sort((a, c) => a.z - c.z);
  const neckY = (z) => {
    for (let i = 1; i < pts.length; i++) {
      if (pts[i].z >= z) {
        const a = pts[i - 1], c = pts[i];
        const u = (z - a.z) / Math.max(1e-6, c.z - a.z);
        return a.y + (c.y - a.y) * u;
      }
    }
    return pts[pts.length - 1].y;
  };
  const N = 24;
  for (let i = 0; i < N; i++) {
    const z = 0.09 + (i * (0.52 - 0.09)) / (N - 1);
    const y0 = 0.13 + ((0.52 - z) / 0.47) * 1.3 + 0.03;
    const y1 = neckY(z) - 0.03;
    if (y1 - y0 < 0.06) continue;
    const note = (N - 1 - i) % 7;
    const m = note === 0 ? mat('gutRed') : note === 3 ? mat('gutBlue') : mat('gutCream');
    rod(b, m, i > 17 ? 0.0016 : 0.0011, [X, y0, z], [X, y1, z], 4);
  }
  // Sgabello
  b.add(mat('seat'), new THREE.CylinderGeometry(0.2, 0.2, 0.06, 22), 0, 0.52, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    rod(b, mat('steel'), 0.014, [Math.cos(a) * 0.13, 0.5, Math.sin(a) * 0.13], [Math.cos(a) * 0.18, 0.0, Math.sin(a) * 0.18], 8);
  }
  const group = new THREE.Group();
  addParts(b.merge(), group);
  return { group, solids: [[0.17, 0.9, 0.36, X, 0.9, 0.4], [0.21, 0.28, 0.21, 0, 0.28, 0]] };
}
