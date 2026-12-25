// Segnaletica e controlli fissi sulle strade della città (world.roadrules), costruiti a città finita con un generatore
// proprio (l'RNG della città non si tocca, gli amici della stanza vedono le stesse cose):
// - tratti con divieto di sosta (`zones`): cartello con rimozione forzata ai due capi e cordolo a strisce gialle e nere;
// - autovelox (`cams`): colonnina sul marciapiede con obiettivi e flash, preavviso e limite prima, traguardi bianchi
//   sull'asfalto dove si misura la velocità.
// Chi fa le multe è fines.js. Importato da world.js: non importa il mondo né il gioco.
import * as THREE from 'three';
import { PBR, PbrBatch, canvasTexture, pbrDetail, prng, softBox } from './pbrtex.js';
import { getLanguage, tr } from './i18n.js';

const BLOCK = 44, ROAD = 14, GRID = 7, CELL = 58, HALF = 203, KERB = 0.12; // come world.js
const HALF_ZONE = 13; // m: metà di un tratto con divieto di sosta (centrato sull'isolato)
const POLE = ROAD / 2 + 0.55; // m dalla mezzeria: pali dei cartelli
const CAM_AT = 12, CAM_LAT = ROAD / 2 + 0.75; // colonnina: m oltre metà isolato e dalla mezzeria
const TRAP = CAM_AT - 8; // qui si misura la velocità (l'obiettivo guarda chi arriva)
const NEAR_SIGN = -13, FAR_SIGN = -CELL + 2; // preavvisi: nello stesso isolato e in quello prima
/** Davanti a queste porte un veicolo ce lo lascia il gioco (ricovero, arresto, consegne, box): niente divieto. */
const KEEP = new Set(['home', 'mphome', 'homegarage', 'hotel', 'hospital', 'police', 'workshop', 'garage', 'motodealer', 'bikeshop', 'house']);
/** Negozi davanti ai quali il cartello c'è di sicuro (se il lato è libero). */
const SHOPS = ['bank', 'restaurant', 'church', 'bar', 'clothing', 'pizzeria', 'market', 'weapons'];
/** Isolati del centro dove si montano i posti di blocco (checkpoint.js: corso e viale). */
const CHECKS = [[true, 5, 4], [false, 4, 1]];

const lineAt = (k) => k * CELL - HALF, blockAt = (m) => lineAt(m) + CELL / 2;
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

/**
 * Lato di una strada con il suo senso di marcia: v = corre lungo Z sulla linea x = at (altrimenti lungo X), k = ±1 verso,
 * c = centro dell'isolato. Le misure sono (a, l): metri lungo la marcia da metà isolato e metri a destra della mezzeria.
 */
export class Side {
  constructor(v, at, k, c) {
    Object.assign(this, { v, at, k, c, d: v ? [0, k] : [k, 0], r: v ? [-k, 0] : [0, k] });
    this.heading = Math.atan2(this.d[0], this.d[1]);
    this.face = Math.atan2(-this.d[0], -this.d[1]); // rotazione di un cartello che guarda chi arriva
  }

  point(a, l) { return [(this.v ? this.at : this.c) + this.d[0] * a + this.r[0] * l, (this.v ? this.c : this.at) + this.d[1] * a + this.r[1] * l]; }

  /** Dov'è il punto (x, z) rispetto a questo lato. */
  locate(x, z) {
    const X = x - (this.v ? this.at : this.c), Z = z - (this.v ? this.c : this.at);
    return { a: X * this.d[0] + Z * this.d[1], l: X * this.r[0] + Z * this.r[1] };
  }
}

/* ---------- Disegni ---------- */
const TAU = Math.PI * 2;
/** Disco «divieto di sosta»: blu, bordo rosso, una barra. */
const banTexture = () => canvasTexture('segnale|sosta', 256, (g, w) => {
  const c = w / 2;
  g.fillStyle = '#e9ebec'; g.fillRect(0, 0, w, w);
  g.fillStyle = '#bf1a22'; g.beginPath(); g.arc(c, c, c * 0.965, 0, TAU); g.fill();
  g.fillStyle = '#1b4a9c'; g.beginPath(); g.arc(c, c, c * 0.73, 0, TAU); g.fill();
  g.save();
  g.beginPath(); g.arc(c, c, c * 0.8, 0, TAU); g.clip();
  g.translate(c, c); g.rotate(Math.PI / 4);
  g.fillStyle = '#bf1a22'; g.fillRect(-c, -c * 0.115, w, c * 0.23);
  g.restore();
}, { srgb: true });

/** Pannello sotto il divieto: orario, freccia nei due versi e carro attrezzi (rimozione). */
const panelTexture = () => canvasTexture('segnale|rimozione', 256, (g, w, h) => {
  g.fillStyle = '#e4e6e6'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#17191c'; g.lineWidth = 6; g.strokeRect(9, 9, w - 18, h - 18);
  g.fillStyle = '#17191c';
  g.font = '700 46px Oswald, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('0–24', w * 0.4, h * 0.27);
  // Freccia verticale a due punte
  const x = w * 0.82;
  g.fillRect(x - 5, h * 0.24, 10, h * 0.52);
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(x, h * (0.5 + s * 0.4)); g.lineTo(x - 17, h * (0.5 + s * 0.24)); g.lineTo(x + 17, h * (0.5 + s * 0.24)); g.closePath(); g.fill(); }
  // Carro attrezzi con l'auto sollevata per il muso
  g.save();
  g.translate(w * 0.08, h * 0.86);
  g.fillRect(4, -30, 58, 14); g.fillRect(6, -54, 26, 26); g.clearRect(11, -49, 14, 12);
  g.fillStyle = '#e4e6e6'; g.fillRect(11, -49, 14, 12); g.fillStyle = '#17191c';
  g.lineWidth = 6; g.strokeStyle = '#17191c'; g.beginPath(); g.moveTo(40, -30); g.lineTo(74, -62); g.lineTo(78, -40); g.stroke();
  g.save(); g.translate(76, -34); g.rotate(0.26); g.fillRect(0, -13, 72, 14); g.beginPath(); g.moveTo(14, -12); g.lineTo(26, -28); g.lineTo(48, -28); g.lineTo(60, -12); g.closePath(); g.fill(); g.restore();
  for (const [cx, cy] of [[17, -10], [50, -10], [135, -8]]) { g.beginPath(); g.arc(cx, cy, 9, 0, TAU); g.fill(); }
  g.restore();
}, { srgb: true, w: 256, h: 176 });

/** Limite di velocità. */
const limitTexture = (n) => canvasTexture(`segnale|limite${n}`, 256, (g, w) => {
  const c = w / 2;
  g.fillStyle = '#bf1a22'; g.fillRect(0, 0, w, w);
  g.fillStyle = '#e9ebec'; g.beginPath(); g.arc(c, c, c * 0.76, 0, TAU); g.fill();
  g.fillStyle = '#14161a'; g.font = '700 118px Oswald, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(n), c, c + 8);
}, { srgb: true });

/** Preavviso blu: macchina fotografica che inquadra e scritta nella lingua del gioco. */
const warnTexture = () => canvasTexture(`segnale|velox|${getLanguage()}`, 512, (g, w, h) => {
  g.fillStyle = '#1b4a9c'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#e9ebec'; g.lineWidth = 9; g.strokeRect(15, 15, w - 30, h - 30);
  g.fillStyle = '#e9ebec';
  // Obiettivo con le onde del radar
  g.save();
  g.translate(w * 0.5, h * 0.27);
  g.beginPath(); g.roundRect(-62, -34, 92, 68, 10); g.fill();
  g.beginPath(); g.roundRect(-46, -50, 38, 20, 6); g.fill();
  g.fillStyle = '#1b4a9c'; g.beginPath(); g.arc(-15, 0, 23, 0, TAU); g.fill();
  g.fillStyle = '#e9ebec'; g.beginPath(); g.arc(-15, 0, 13, 0, TAU); g.fill();
  g.strokeStyle = '#e9ebec'; g.lineWidth = 8; g.lineCap = 'round';
  for (const r of [22, 42, 62]) { g.beginPath(); g.arc(34, 0, r, -0.62, 0.62); g.stroke(); }
  g.restore();
  // Testo su più righe, il più grande che ci sta
  const words = tr('Controllo elettronico della velocità').toLocaleUpperCase().split(' ');
  g.textAlign = 'center'; g.textBaseline = 'middle';
  let size = 58, lines = [];
  for (; size > 26; size -= 3) {
    g.font = `600 ${size}px Oswald, "Arial Narrow", sans-serif`;
    lines = [''];
    for (const s of words) { const t = `${lines[lines.length - 1]} ${s}`.trim(); if (g.measureText(t).width > w - 74 && lines[lines.length - 1]) lines.push(s); else lines[lines.length - 1] = t; }
    if (lines.length * size * 1.16 < h * 0.46 && lines.every((t) => g.measureText(t).width <= w - 74)) break;
  }
  lines.forEach((t, i) => g.fillText(t, w / 2, h * 0.7 + (i - (lines.length - 1) / 2) * size * 1.16));
}, { srgb: true, w: 512, h: 384 });

/** Cordolo dipinto: un metro giallo e uno nero, consumati. */
const kerbTexture = () => canvasTexture('segnale|cordolo', 256, (g, w, h, rnd) => {
  g.fillStyle = '#c99a1e'; g.fillRect(0, 0, w / 2, h);
  g.fillStyle = '#1d1e20'; g.fillRect(w / 2, 0, w / 2, h);
  for (let n = 0; n < 420; n++) { // graffi e sporco: si rivede il cemento
    g.fillStyle = rnd() < 0.6 ? `rgba(150,147,140,${0.08 + rnd() * 0.3})` : `rgba(30,28,24,${0.06 + rnd() * 0.16})`;
    g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 7, 1 + rnd() * 2);
  }
}, { srgb: true, w: 256, h: 32 });

/* ---------- Pezzi ---------- */
/** Colonnina dell'autovelox, origine a terra, +Z = verso chi arriva: piastra, fusto, testata con visiera, obiettivi e flash. */
function camParts(M) {
  const B = new PbrBatch(), cyl = (r0, r1, h, n = 28) => new THREE.CylinderGeometry(r0, r1, h, n);
  B.add(M.steel, softBox(0.46, 0.022, 0.46, 0.006, 1), 0, 0.011, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.add(M.steel, cyl(0.016, 0.016, 0.034, 6), sx * 0.185, 0.034, sz * 0.185);
  // Fusto con due fasce rifrangenti e lo sportello dell'impianto
  B.add(M.body, cyl(0.145, 0.16, 1.5), 0, 0.77, 0);
  for (const y of [1.02, 1.17]) B.add(M.band, cyl(0.1525, 0.1535, 0.085), 0, y, 0);
  B.add(M.body, softBox(0.17, 0.4, 0.03, 0.008, 2), 0, 0.42, -0.146);
  B.add(M.steel, cyl(0.011, 0.011, 0.012, 14), 0.055, 0.42, -0.163, Math.PI / 2);
  // Testata: collare, guscio, visiera, cornice e vetro scuro inclinato di poco verso la strada
  B.add(M.steel, cyl(0.13, 0.15, 0.05), 0, 1.545, 0);
  B.add(M.shell, softBox(0.44, 0.78, 0.38, 0.05, 4), 0, 1.955, 0);
  B.add(M.band, softBox(0.446, 0.07, 0.386, 0.03, 3), 0, 1.655, 0);
  B.add(M.shell, softBox(0.4, 0.028, 0.14, 0.012, 2), 0, 2.292, 0.235, 0.1);
  B.add(M.trim, softBox(0.36, 0.56, 0.02, 0.012, 2), 0, 1.99, 0.186);
  B.add(M.glass, softBox(0.322, 0.522, 0.012, 0.006, 2), 0, 1.99, 0.194);
  // Due obiettivi con la ghiera e il pannello del flash
  for (const [x, y, r] of [[-0.075, 2.13, 0.062], [0.088, 2.13, 0.04]]) {
    B.add(M.steel, new THREE.TorusGeometry(r, 0.0085, 10, 30), x, y, 0.203);
    B.add(M.trim, cyl(r * 0.96, r * 0.8, 0.02, 30), x, y, 0.205, Math.PI / 2);
    B.add(M.lens, new THREE.SphereGeometry(r * 0.95, 26, 12, 0, TAU, 0, 0.72), x, y, 0.209 - r * 0.62, Math.PI / 2);
  }
  B.add(M.trim, softBox(0.25, 0.15, 0.014, 0.008, 2), 0, 1.86, 0.203);
  B.add(M.flash, softBox(0.222, 0.122, 0.01, 0.005, 1), 0, 1.86, 0.2085);
  // Spia di funzionamento, antenna e pressacavi
  B.add(M.led, cyl(0.006, 0.006, 0.006, 12), 0.13, 2.215, 0.203, Math.PI / 2);
  B.add(M.trim, cyl(0.004, 0.006, 0.2, 8), -0.14, 2.44, -0.08);
  B.add(M.trim, cyl(0.014, 0.014, 0.02, 10), -0.14, 2.35, -0.08);
  const g = new THREE.Group();
  B.build(g);
  return g.children;
}

/** Cartello: lamiera con il bordo, collari sul palo; `front` = geometrie con il disegno [{ geo, mat }]. */
function signBack(M, B, w, h, y, disc) {
  B.add(M.back, disc ? new THREE.CylinderGeometry(w / 2, w / 2, 0.012, 40) : softBox(w, h, 0.012, 0.005, 1), 0, y, 0.052, disc ? Math.PI / 2 : 0);
  for (const s of [-1, 1]) B.add(M.steel, softBox(0.12, 0.03, 0.06, 0.006, 1), 0, y + s * h * 0.26, 0.018);
}

/**
 * Tutto l'arredo delle regole della strada. tools: { spots: rotatorie [{ i, j }] }.
 * Ritorna { zones: [{ side, a0, a1, name }], cams: [{ id, side, at, lim, x, z }], flash(on) }.
 */
export function buildRoadRules(world, { spots = [] } = {}) {
  const rnd = prng((hash(world.city.id) ^ world.seed ^ 0x5a17) >>> 0), root = new THREE.Group();
  root.name = 'roadrules';
  const ring = (i, j) => spots.some((s) => s.i === i && s.j === j);
  const parked = [...(world.parkingSpots || []), ...(world.parkedDecor || []).map((p) => [p.x, p.z])];
  const cars = (S, a0, a1) => parked.some(([x, z]) => { const q = S.locate(x, z); return q.a > a0 && q.a < a1 && q.l > 2 && q.l < 9; });
  const doors = (S, a0, a1, only = null) => world.doors.some((d) => { const q = S.locate(d.x, d.z); return q.a > a0 && q.a < a1 && q.l > 6 && q.l < 24 && (!only || only.has(d.type)); });
  const trees = (x, z, r) => (world.treeSpots || []).some(([tx, tz]) => Math.hypot(tx - x, tz - z) < r);

  /* Divieti di sosta: davanti ad alcuni negozi e su altri lati del centro scelti a caso */
  const zones = [], used = new Set(), keyOf = (S) => `${S.v ? 'v' : 'h'}${Math.round(S.at)}|${Math.round(S.c)}|${S.k}`;
  const good = (S, i, m) => {
    if (used.has(keyOf(S)) || CHECKS.some(([v, a, b]) => v === S.v && a === i && b === m)) return false;
    const ends = S.v ? [[i, m], [i, m + 1]] : [[m, i], [m + 1, i]];
    return !ends.some(([a, b]) => ring(a, b)) && !cars(S, -HALF_ZONE - 4, HALF_ZONE + 4) && !doors(S, -HALF_ZONE - 7, HALF_ZONE + 7, KEEP);
  };
  const add = (S) => { used.add(keyOf(S)); zones.push({ side: S, a0: -HALF_ZONE, a1: HALF_ZONE }); };
  for (const type of SHOPS) {
    if (zones.length >= 5) break;
    const d = world.doors.find((q) => q.type === type && Math.abs(q.x) < HALF && Math.abs(q.z) < HALF);
    if (!d) continue;
    const m = Math.floor((d.x + HALF) / CELL), j = Math.floor((d.z + HALF) / CELL), i = d.nz > 0 ? j + 1 : j;
    const S = new Side(false, lineAt(i), d.nz > 0 ? -1 : 1, blockAt(m));
    if (good(S, i, m)) add(S);
  }
  const pool = [];
  for (const v of [true, false]) for (let i = 0; i <= GRID; i++) for (let m = 0; m < GRID; m++) for (const k of [-1, 1]) pool.push([v, i, m, k]);
  while (pool.length && zones.length < 16) {
    const [v, i, m, k] = pool.splice(Math.floor(rnd() * pool.length), 1)[0], S = new Side(v, lineAt(i), k, blockAt(m));
    const [x, z] = S.point(0, 0);
    if (zones.some((o) => { const [ox, oz] = o.side.point(0, 0); return Math.hypot(ox - x, oz - z) < CELL * 1.2; }) || !good(S, i, m)) continue;
    add(S);
  }

  /* Autovelox: uno per ogni lato della circonvallazione del centro e due nei quartieri a est e a ovest */
  const cams = [];
  const place = (id, v, i, k, list) => {
    const order = list.slice();
    while (order.length) {
      const m = order.splice(Math.floor(rnd() * order.length), 1)[0], S = new Side(v, lineAt(i), k, blockAt(m));
      const pts = [S.point(CAM_AT, CAM_LAT), S.point(NEAR_SIGN, POLE), S.point(FAR_SIGN, POLE)];
      if (used.has(keyOf(S)) || cars(S, -4, CAM_AT + 5) || cars(S, NEAR_SIGN - 5, NEAR_SIGN + 1.5) || pts.some(([x, z]) => trees(x, z, 1.5) || world.doors.some((d) => Math.hypot(d.x - x, d.z - z) < 5))) continue;
      used.add(keyOf(S));
      cams.push({ id, side: S, at: TRAP, lim: 50, x: pts[0][0], z: pts[0][1] });
      return;
    }
  };
  place('nord', false, 0, 1, [1, 2, 3, 4, 5]);
  place('sud', false, GRID, -1, [1, 2, 3, 4, 5]);
  place('ovest', true, 0, -1, [1, 2, 3, 4, 5]);
  place('est', true, GRID, 1, [1, 2, 3, 4, 5]);
  place('levante', true, GRID + 3, rnd() < 0.5 ? 1 : -1, [0, 1, 2, 3, 4, 5, 6]);
  place('ponente', true, -3, rnd() < 0.5 ? 1 : -1, [0, 1, 2, 3, 4, 5, 6]);

  /* Materiali */
  const aniso = pbrDetail().aniso, print = (map, rough = 0.42) => { map.anisotropy = aniso; return new THREE.MeshStandardMaterial({ map, roughness: rough, metalness: 0 }); };
  const M = {
    steel: PBR.metal(0x9aa1a6, { rough: 0.42 }), back: PBR.metal(0x868c91, { rough: 0.55 }), trim: PBR.plastic(0x17191c, { rough: 0.5 }),
    body: new THREE.MeshPhysicalMaterial({ color: 0x33393f, roughness: 0.42, metalness: 0.4, clearcoat: 0.35, clearcoatRoughness: 0.3 }),
    shell: new THREE.MeshPhysicalMaterial({ color: 0x9da3a6, roughness: 0.4, metalness: 0.15, clearcoat: 0.35, clearcoatRoughness: 0.28 }),
    band: new THREE.MeshStandardMaterial({ color: 0xd1631f, roughness: 0.36 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x07090c, roughness: 0.05, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03 }),
    lens: new THREE.MeshPhysicalMaterial({ color: 0x0c1830, roughness: 0.03, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.02 }),
    flash: new THREE.MeshStandardMaterial({ color: 0x8f959b, roughness: 0.3, emissive: 0xe9f1ff, emissiveIntensity: 0 }),
    led: new THREE.MeshStandardMaterial({ color: 0x0a2a12, emissive: 0x37ff6a, emissiveIntensity: 1.6 }),
  };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  const spread = (geo, mat, list, cast = true) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach(([x, z, ry], i) => im.setMatrixAt(i, m4.compose(p.set(x, KERB, z), q.setFromAxisAngle(up, ry), one)));
    im.castShadow = cast;
    im.receiveShadow = true;
    root.add(im);
  };
  const kit = (fill) => { const B = new PbrBatch(), g = new THREE.Group(); fill(B); B.build(g); return g.children; };
  const front = (geo, y) => geo.translate(0, y, 0.0595);

  /* Cartelli «divieto di sosta» ai due capi di ogni tratto (mai davanti a una porta) */
  const bans = [];
  for (const z of zones) {
    for (const end of [z.a0, z.a1]) {
      let a = end;
      for (let n = 0; n < 4 && doors(z.side, a - 1.8, a + 1.8); n++) a -= Math.sign(end) * 1.6;
      const [x, zz] = z.side.point(a, POLE);
      bans.push([x, zz, z.side.face]);
      world.addStaticBox(x, KERB + 1.2, zz, 0.05, 1.2, 0.05);
    }
  }
  for (const m of kit((B) => {
    B.add(M.steel, new THREE.CylinderGeometry(0.03, 0.03, 2.62, 14), 0, 1.31, 0);
    B.add(M.trim, new THREE.CylinderGeometry(0.032, 0.032, 0.02, 14), 0, 2.62, 0);
    signBack(M, B, 0.62, 0.62, 2.26, true);
    signBack(M, B, 0.46, 0.316, 1.77, false);
  })) spread(m.geometry, m.material, bans);
  spread(front(new THREE.CircleGeometry(0.302, 40), 2.26), print(banTexture()), bans, false);
  spread(front(new THREE.PlaneGeometry(0.45, 0.306), 1.77), print(panelTexture()), bans, false);

  /* Preavvisi e limite degli autovelox */
  const warns = [];
  for (const c of cams) {
    for (const a of [NEAR_SIGN, FAR_SIGN]) {
      const [x, z] = c.side.point(a, POLE);
      warns.push([x, z, c.side.face]);
      world.addStaticBox(x, KERB + 1.4, z, 0.05, 1.4, 0.05);
    }
  }
  for (const m of kit((B) => {
    B.add(M.steel, new THREE.CylinderGeometry(0.03, 0.03, 3.02, 14), 0, 1.51, 0);
    B.add(M.trim, new THREE.CylinderGeometry(0.032, 0.032, 0.02, 14), 0, 3.02, 0);
    signBack(M, B, 0.62, 0.62, 2.68, true);
    signBack(M, B, 0.8, 0.6, 2.05, false);
  })) spread(m.geometry, m.material, warns);
  spread(front(new THREE.CircleGeometry(0.302, 40), 2.68), print(limitTexture(50)), warns, false);
  spread(front(new THREE.PlaneGeometry(0.785, 0.588), 2.05), print(warnTexture()), warns, false);

  /* Colonnine */
  const at = cams.map((c) => [c.x, c.z, c.side.face]);
  for (const c of cams) world.addStaticBox(c.x, KERB + 1.2, c.z, 0.2, 1.2, 0.2);
  for (const m of camParts(M)) spread(m.geometry, m.material, at, m.material !== M.led && m.material !== M.flash);

  /* Segni sull'asfalto e sul cordolo */
  const paint = new THREE.MeshStandardMaterial({ color: 0xcfccc2, roughness: 0.78, transparent: true, opacity: 0.92, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const marks = kit((B) => {
    for (const c of cams) for (const a of [TRAP - 1, TRAP + 1]) { const [x, z] = c.side.point(a, 3.5); B.add(paint, new THREE.PlaneGeometry(6.1, 0.14).rotateX(-Math.PI / 2), x, 0.026, z, 0, c.side.face, 0); }
  });
  for (const m of marks) { m.castShadow = false; root.add(m); }
  if (zones.length) {
    const pos = [], nor = [], uv = [], idx = [];
    const quad = (pts, n, len) => {
      const o = pos.length / 3;
      pts.forEach(([x, y, z], i) => { pos.push(x, y, z); nor.push(...n); uv.push(i === 1 || i === 2 ? len / 2 : 0, i > 1 ? 1 : 0); });
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    };
    const lip = ROAD / 2 - 0.004;
    for (const z of zones) {
      const S = z.side, len = z.a1 - z.a0, A = (a, l) => S.point(a, l);
      const [ax, az] = A(z.a0, lip), [bx, bz] = A(z.a1, lip), [cx, cz] = A(z.a1, lip + 0.17), [dx, dz] = A(z.a0, lip + 0.17);
      quad([[ax, 0.002, az], [bx, 0.002, bz], [bx, KERB + 0.004, bz], [ax, KERB + 0.004, az]], [-S.r[0], 0, -S.r[1]], len);
      quad([[ax, KERB + 0.004, az], [bx, KERB + 0.004, bz], [cx, KERB + 0.004, cz], [dx, KERB + 0.004, dz]], [0, 1, 0], len);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const map = kerbTexture();
    map.anisotropy = aniso;
    const kerb = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, roughness: 0.74, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
    kerb.receiveShadow = true;
    root.add(kerb);
  }
  world.root.add(root);
  return { zones, cams, flash: (k) => { M.flash.emissiveIntensity = k; } };
}
