// Piazzale della stazione: strada d'accesso che curva verso il centro della piazza, sagrato in pietra a filo davanti al
// fabbricato, parcheggio dei taxi con gli stalli a 45° (si sale con [F] senza telefonare), sosta breve, fermata dell'autobus,
// autonoleggio con i veicoli veri esposti, parcheggio su quattro file con colonnine e cassa automatica, orari luminosi
// (tabelloni delle partenze e degli arrivi in tempo reale, quadri dell'orario del giorno), orologio, panchine, pensiline,
// cestini, lanterne e lampioni a luce soffusa, alberi solo ai lati (l'ingresso resta libero).
// Coordinate locali con la facciata a z = 0 e la piazza verso −Z (sul mondo: girate di 180°, x = −578 − lx,
// z = −158 − lz); a est (lx negativo) arriva la strada, a ovest c'è la rotonda. Nessun uso dell'RNG della città.
import * as THREE from 'three';
import { BigSite, modernMats } from './bigbuild.js';
import { BM, wayfinding, pictogram, fitText } from './bigmat.js';
import { PBR } from './pbrtex.js';
import {
  Street, streetMats, ParkedFleet, LightPools, BoardScreen, laneArrow, hedge, shuttleBus, rentalKiosk, solarCanopy, flatPaint, groundText, totem,
  payStation, charger,
} from './streetkit.js';
import { rentalBoard } from './rentals.js';
import { buildRailHouse } from './railhouse.js';
import { tr } from './i18n.js';

const L = 'out', G = 'ground';
const R = -0.115, P = -0.106; // asfalto e pietra del sagrato (quota locale: la base è 14 cm sopra il terreno)
const H = Math.PI / 2;
const CARS = [0xf2f2f0, 0x1d1f23, 0x8a9096, 0x5b6168, 0x9c1f24, 0x1f3f77, 0x2e6a86, 0x4a5a3a, 0xc8b08a];
/** Veicoli esposti all'autonoleggio della stazione. */
const RENTAL_ROW = [
  ['utilitaria', 0xf2b90f], ['utilitaria', 0xf4f4f2], ['utilitaria', 0x2c6fb0], ['berlina', 0x1d1f23], ['berlina', 0xf4f4f2], ['berlina', 0x9c1f24],
  ['suv', 0x5b6168], ['suv', 0xf2f2f0], ['sportiva', 0xc4161c], ['suv', 0x1f3f77],
];
const RENTAL_BIKES = [['vespa_primavera', 0xf0e6d0], ['vespa_primavera125', 0xb3262a], ['scooter125', 0xe9e9e6], ['moto_naked', 0x23262b], ['ebike', 0x2f7a55], ['ebike', 0xf0f0ee]];

export function buildRailOutside(station, T) {
  const world = station.world;
  const S = new BigSite(world, { id: 'station', x: -578, z: T.bldZ1, flip: true, base: 0.14, seed: 4177, bounds: { x0: -74, x1: 48, z0: -70, z1: 32 } });
  station.S = S;
  const M = modernMats(S, { accent: 0x7a1f2b }), K = streetMats(S), rn = S.rnd;
  S.layer(G).reach = Infinity;
  const asphalt = flatPaint(BM.asphalt(0x41444a, { key: 'asF' }), 2), lot = flatPaint(BM.asphalt(0x52565b, { key: 'asL', size: 7 }), 2);
  const paint = (c, k = 5) => flatPaint(new THREE.MeshStandardMaterial({ color: c, roughness: 0.68 }), k);
  const white = paint(0xc9c7bf), yellow = paint(0xf0b319), blue = paint(0x2a62b5);
  const stone = flatPaint(BM.pavers(0xc9c0b0, { key: 'pavS', size: 2.8 }), 3), dark = flatPaint(BM.pavers(0x8b8579, { key: 'pavD', size: 1.9 }), 4), granite = flatPaint(BM.concrete(0xdedbd3, { key: 'kerbS', size: 2 }), 5);
  const pav = BM.pavers(0xb8b3a7, { key: 'pavA', size: 2.4 }), kerb = BM.concrete(0xd0cdc5, { key: 'kerb', size: 2 });
  const flat = (m, x0, x1, z0, z1, y = R) => S.flat(G, m, x0, x1, z0, z1, y);
  const walk = (x0, x1, z0, z1, sides = 'ns') => {
    S.box(G, pav, x0, x1, -0.2, 0, z0, z1, { solid: true });
    if (sides.includes('n')) S.box(G, kerb, x0, x1, -0.2, 0.012, z1 - 0.2, z1 + 0.02);
    if (sides.includes('s')) S.box(G, kerb, x0, x1, -0.2, 0.012, z0 - 0.02, z0 + 0.2);
    if (sides.includes('w')) S.box(G, kerb, x1 - 0.2, x1 + 0.02, -0.2, 0.012, z0, z1);
    if (sides.includes('e')) S.box(G, kerb, x0 - 0.02, x0 + 0.2, -0.2, 0.012, z0, z1);
  };

  /* ---------- Strada d'accesso, curva, strada del piazzale ---------- */
  const X0 = -136.4, B0 = -74, B1 = -46, TX = 36, C = -21; // inizio, curva, rotonda, mezzeria del piazzale
  const s3 = (k) => { const q = Math.max(0, Math.min(1, k)); return q * q * (3 - 2 * q); };
  const mid = (x) => -13 + (C + 13) * s3((x - B0) / (B1 - B0)), half = (x) => 7 - s3((x - B0) / (B1 - B0));
  /** Nastro lungo la curva: bordi e0(x) ed e1(x) misurati dalla mezzeria. */
  const ribbon = (mat, x0, x1, e0, e1, y) => {
    const n = Math.max(1, Math.round((x1 - x0) / 1.4)), pos = [], nor = [], idx = [];
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, d = (mid(x + 0.05) - mid(x - 0.05)) / 0.1, q = Math.hypot(1, d);
      for (const e of [e0(x), e1(x)]) { pos.push(x - (d / q) * e, 0, mid(x) + e / q); nor.push(0, 1, 0); }
      if (i) { const a = i * 2; idx.push(a - 2, a - 1, a, a - 1, a + 1, a); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((n + 1) * 4).fill(0), 2));
    g.setIndex(idx);
    S.add(G, mat, g, 0, y, 0);
  };
  flat(asphalt, X0, B0, -20, -6);
  ribbon(asphalt, B0, B1, (x) => -half(x), half, R);
  flat(asphalt, B1, TX, -27, -15);
  const disc = new THREE.CircleGeometry(10.4, 44);
  disc.rotateX(-H);
  S.add(G, asphalt, disc, TX, R + 0.001, C);
  for (let x = X0 + 4; x < B0 - 3; x += 6) flat(white, x, x + 3, -13.08, -12.92);
  for (let x = B0; x < B1 - 2; x += 5) ribbon(white, x, x + 2.8, () => -0.08, () => 0.08, R);
  for (const e of [-1, 1]) { flat(white, X0, B0, -13 + e * 6.6 - 0.07, -13 + e * 6.6 + 0.07); ribbon(white, B0, B1, (x) => e * (half(x) - 0.4) - 0.07, (x) => e * (half(x) - 0.4) + 0.07, R); }
  for (let x = -44; x < 26; x += 5) if (Math.abs(x + 1.4) > 5) flat(white, x, x + 2.6, C - 0.07, C + 0.07);
  for (const [x, z, r] of [[-41, -18.4, H], [8.5, -18.4, H], [22, -23.6, -H], [-32, -23.6, -H], [-100, -10.2, H], [-100, -15.8, -H]]) laneArrow(S, G, white, x, z, R, r, 3.4);
  // Attraversamento largo davanti all'ingresso
  for (let z = -26.7; z < -15.5; z += 1.05) flat(white, -3, 3, z, z + 0.52);
  for (const z of [-28.1, -14.4]) flat(granite, -3, 3, z, z + 0.5, z < -20 ? 0.001 : P);
  // Marciapiede dalla città alla piazza
  walk(-133, B1 - 1, -6, -3.1, 'ns');

  /* ---------- Sagrato in pietra a filo, stalli dei taxi e sosta breve ---------- */
  flat(stone, -46, 48, -9.6, 0, P);
  flat(stone, -46, -42.5, -15, -9.6, P);
  flat(stone, -14.5, 12.5, -15, -9.6, P);
  flat(stone, 12.5, 27.6, -12.4, -9.6, P);
  flat(stone, 27.6, 41, -15, -9.6, P);
  flat(dark, -6.6, 6.6, -14.5, -1.5, P);
  for (const e of [-1, 1]) flat(granite, e * 6.6 - 0.16, e * 6.6 + 0.16, -14.5, -1.5, P);
  for (let z = -13; z < -2; z += 3.6) flat(granite, -6.4, 6.4, z - 0.11, z + 0.11, P);
  for (const [x0, x1, z] of [[-46, -42.5, -15], [-42.5, -14.5, -9.6], [-14.5, 12.5, -15], [12.5, 27.6, -12.4], [27.6, 41, -15]]) flat(granite, x0, x1, z, z + 0.32, P);
  for (const [x, z0, z1] of [[-42.8, -15, -9.6], [-14.5, -15, -9.6], [12.2, -15, -12.4], [27.6, -15, -12.4]]) flat(granite, x, x + 0.3, z0, z1, P);
  flat(lot, -42.5, -14.5, -15, -9.6);
  flat(asphalt, 12.5, 27.6, -15, -12.4);
  flat(asphalt, -25.5, -6.5, -30, -27); // golfo dell'autobus
  // Taxi: cinque stalli a 45° verso la strada, ognuno riparte da solo
  const parked = [], skew = 3 * Math.PI / 4;
  const taxis = [0, 1, 2, 3, 4].map((i) => ({ model: 'taxi', x: -37.4 + i * 3.9, z: -12.35, y: R, ry: skew }));
  for (let i = 0; i <= 5; i++) {
    const g = new THREE.PlaneGeometry(0.13, 7.3);
    g.rotateX(-H);
    S.add(G, yellow, g, -37.4 - 1.95 + i * 3.9, R + 0.002, -12.3, 0, skew, 0);
  }
  flat(yellow, -42, -22.6, -10, -9.87);
  groundText(S, G, 'TAXI', -17.4, -11.4, 3.9, 1.6, Math.PI, R, 'y');
  Street.shelter(S, L, K, -30, P, -7.2, Math.PI, { len: 9, depth: 2.2, prefix: 'st', wall: true });
  totem(S, L, K, M, -12.9, -10.6, 'taxi', 'TAXI', '#14161a', '#ffc72e');
  // Sosta breve
  for (let i = 0; i < 2; i++) {
    const x = 14 + i * 6;
    for (const z of [-14.9, -12.6]) flat(blue, x, x + 5.8, z - 0.06, z + 0.06, R);
    for (const q of [x, x + 5.8]) flat(blue, q - 0.06, q + 0.06, -14.9, -12.6, R);
  }
  totem(S, L, K, M, 11, -11.6, 'parking', 'Sosta breve', '#2a62b5', '#ffffff', 'Massimo 10 minuti');
  for (const [a, b] of [[-6.6, -13.8], [3.6, 11.6], [28.4, 40.4]]) Street.bollards(S, L, K, Math.min(a, b), -14.5, Math.max(a, b), -14.5, P, 1.7);

  /* ---------- Rotonda: ruota di locomotiva su un'aiuola fiorita ---------- */
  wheelMonument(S, K, TX, C, station.world.city.city);

  /* ---------- Marciapiede sud: autobus, autonoleggio, cassa del parcheggio ---------- */
  walk(-37, -25.5, -35.2, -27, 'nse');
  walk(-25.5, -6.5, -35.2, -30, 'ns');
  walk(-6.5, 47.6, -35.2, -27, 'nsw');
  shuttleBus(S, L, K, -16.6, R, -28.55, -H, { color: 0x7a1f2b, line: tr('CENTRO') });
  Street.shelter(S, L, K, -16.6, 0, -32.2, 0, { len: 8, depth: 2.2, prefix: 'st' });
  totem(S, L, K, M, -10, -31.2, 'bus', 'Autobus', '#12305e', '#ffffff', 'Ogni 10 minuti');
  groundText(S, G, 'BUS', -28.5, -25.4, 3.4, 1.5, 0, R, 'y');

  const desk = rentalKiosk(S, L, K, M, { x: 11, z: -30, y: 0, accent: 0x1f6f5c, name: 'PARADISE RENT', board: rentalBoard(world.city) });
  const fleet = [], bay = 2.95, x0 = 16.4;
  RENTAL_ROW.forEach(([model, color], i) => fleet.push({ model, color, x: x0 + bay * (i + 0.5), z: -38.1, y: R, ry: Math.PI }));
  RENTAL_BIKES.forEach(([model, color], i) => fleet.push({ model, color, x: 6.6 + i * 1.3, z: -37.6, y: R, ry: Math.PI }));
  Street.bays(S, G, blue, x0, -38.1, RENTAL_ROW.length, bay, 5.2, R + 0.002, { closed: 1 });
  Street.bays(S, G, blue, 5.95, -37.6, RENTAL_BIKES.length, 1.3, 2.7, R + 0.002, { closed: 1 });
  solarCanopy(S, L, K, M, x0 - 0.4, x0 + bay * RENTAL_ROW.length + 0.4, -41.1, -35.1, 3.1);
  const rentFleet = new ParkedFleet(S, L, fleet);
  world.rentalDesks.push({ id: 'station', name: station.name, S, x: S.wx(desk.x), z: S.wz(desk.z), y: S.base, fleet: rentFleet, clerk: desk.clerk });

  /* ---------- Parcheggio ---------- */
  flat(lot, -46, 48, -68.6, -35.2);
  flat(lot, -46, -37, -35.2, -27);
  const islands = [9, 18];
  const row = (xa, n, z, dir, p, isl = []) => {
    const run = (a, b) => { if (b > a) Street.bays(S, G, white, xa + 2.75 * a, z, b - a, 2.75, 5, R + 0.002, { closed: dir }); };
    let from = 0;
    for (const i of [...isl, n]) { run(from, i); from = i + 1; }
    for (let i = 0; i < n; i++) {
      if (isl.includes(i) || rn() > p) continue;
      const q = rn();
      parked.push({ model: q < 0.5 ? 'utilitaria' : q < 0.8 ? 'berlina' : q < 0.96 ? 'suv' : 'sportiva', color: CARS[Math.floor(rn() * CARS.length)], x: xa + 2.75 * (i + 0.5) + (rn() - 0.5) * 0.2, z: z + (rn() - 0.5) * 0.3, y: R, ry: (dir > 0 ? 0 : Math.PI) + (rn() - 0.5) * 0.03 });
    }
  };
  row(-36, 12, -37.8, 1, 0.42);
  row(-35, 27, -49.2, -1, 0.3, islands);
  row(-35, 27, -54.2, 1, 0.24, islands);
  row(-44, 32, -65.6, -1, 0.2);
  for (const i of islands) {
    const x = -35 + 2.75 * (i + 0.5);
    Street.bed(S, L, K, x - 1.2, x + 1.2, -56, -47.4, R, 0.2);
    Street.tree(S, L, K, x, R + 0.18, -50, { h: 6.4, r: 2, grate: false });
    Street.tree(S, L, K, x, R + 0.18, -54.4, { h: 5.8, r: 1.8, grate: false });
  }
  for (const x of [-36.4, 40.6]) { Street.bed(S, L, K, x - 1, x + 1, -56.6, -46.8, R, 0.2); Street.tree(S, L, K, x, R + 0.18, -51.7, { h: 6.6, r: 2.1, grate: false }); }
  for (const [x, z, r] of [[-41.5, -31, Math.PI], [-41.5, -45, Math.PI], [-20, -43.5, H], [18, -43.5, H], [44.4, -52, Math.PI], [20, -59.8, -H], [-20, -59.8, -H], [-41.5, -56, 0]]) laneArrow(S, G, white, x, z, R + 0.002, r, 3);
  for (let i = 0; i < 4; i++) charger(S, L, K, M, -34.6 + i * 5.5, -34.8);
  payStation(S, L, K, M, -3.6, -33.2);
  totem(S, L, K, M, -35.8, -28.6, 'parking', 'Parcheggio', '#1c5fb8', '#ffffff', 'Prima ora gratuita');
  for (let x = -45.6; x < 46; x += 15.5) hedge(S, L, K, x, x + 12.6, -69.8, -68.9, R, 0.85);

  /* ---------- Orari luminosi: partenze e arrivi in tempo reale, quadri dell'orario del giorno ---------- */
  const arrivals = new BoardScreen(S, 1024, 512, {
    key: () => { const n = station.now || 0; return `${Math.floor(n)}`; },
    draw: (g, w, h) => station.paintBoard(g, w, h, 'arr', station.arrivals(station.now || 0, 6), station.now || 0),
    every: 1, reach: 90,
  });
  const depMat = new THREE.MeshBasicMaterial({ map: null, toneMapped: false });
  station.outBoard = depMat; // la texture del tabellone dell'atrio arriva quando viene creata (buildBoards)
  for (const [x, mat] of [[-15.6, depMat], [15.6, arrivals.mat]]) {
    S.soft(L, M.black, 3.9, 2.06, 0.22, x, 1.72, -5.4, 0.04);
    S.box(L, K.lamp, x - 1.85, x + 1.85, 2.76, 2.79, -5.5, -5.3);
    for (const e of [-1, 1]) { S.box(L, K.steel, x + e * 1.98 - 0.05, x + e * 1.98 + 0.05, P, 2.84, -5.48, -5.32); S.cyl(L, K.conc, 0.17, 0.2, 0.1, x + e * 1.98, P + 0.05, -5.4, { seg: 14 }); }
    S.solid(x - 2.05, x + 2.05, P, 2.8, -5.53, -5.27);
    for (const e of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 1.85), mat);
      m.position.set(x, S.base + 1.72, -5.4 + e * 0.113);
      m.rotation.y = e > 0 ? 0 : Math.PI;
      S.layer(L).group.add(m);
    }
    S.lamp(x, 2.4, -6.4, -2, 5);
  }
  timetableCase(S, M, K, station, 11.25, 'dep');
  timetableCase(S, M, K, station, -11.25, 'arr');
  streetClock(S, M, K, station, -9.6, -11.4);
  guidePost(S, M, K, 9.2, -8.4);

  /* ---------- Arredo del sagrato ---------- */
  const pools = [], lit = { pools, r: 5 };
  for (const x of [-7.9, 7.9]) for (const z of [-3.2, -13]) Street.lantern(S, L, K, x, P, z, lit);
  for (const x of [-40, -31, -22, 22, 31, 40]) Street.lantern(S, L, K, x, P, -2.2, lit);
  for (const x of [-35.5, -26.5, -18, 18, 26.5, 35.5]) Street.bench(S, L, K, x, P, -1.5, Math.PI, { prefix: 'st', place: 'station' });
  for (const x of [-24.6, -9.6, 9.6, 24.6, 37.4]) Street.bin(S, L, K, x, P, -1.4);
  Street.recycle(S, L, K, 29, P, -1.2, Math.PI);
  Street.trolleys(S, L, K, -20.6, P, -4.8, 6, 0);
  for (const x of [21.5, 33]) Street.planter(S, L, K, x, P, -9, 5, 1.1);
  Street.planter(S, L, K, 24.4, P, -11.5, 4.4, 1);
  Street.bikes(S, L, K, -43.6, P, -11.6, 5, H);
  Street.bench(S, L, K, 36.4, P, -11.2, 0, { prefix: 'st', place: 'station' });
  for (const [i, c] of [[0x7a1f2b, 0xf4f4f2, 0x7a1f2b], [0x1b3f94, 0x1b3f94, 0x1b3f94], [0xf4f4f2, 0x7a1f2b, 0xf4f4f2]].entries()) Street.flag(S, L, K, 28.4 + i * 2, P, -6.6, c, 9.5);
  // Alberi ai due capi della piazza e lungo il marciapiede sud: l'ingresso e la facciata restano liberi
  for (const [x, z] of [[-44, -8.4], [-38.6, -4.6], [44.6, -12], [45, -3]]) Street.tree(S, L, K, x, P, z, { h: 6.6, r: 2 });
  for (const x of [-31.4, -2.2, 21, 30, 39]) Street.tree(S, L, K, x, 0, -33.4, { h: 6.4, r: 1.9 });
  for (const x of [25.5, 34.5, 43]) Street.bench(S, L, K, x, 0, -33.6, 0, { prefix: 'st', place: 'station' });
  Street.bin(S, L, K, 3.6, 0, -34.4);
  Street.bin(S, L, K, 28, 0, -33.8);
  Street.bikes(S, L, K, 43.6, 0, -30, 6, 0);
  // Lampioni: strada d'accesso, piazza, marciapiede sud, parcheggio
  for (const x of [-126, -104, -82, -60]) Street.lamp(S, L, K, x, 0, -3.5, { h: 7.6, ry: Math.PI, pools, r: 8 });
  for (const x of [-12.6, 28.2, 42.4]) Street.lamp(S, L, K, x, P, -9.4, { h: 7.6, ry: Math.PI, pools, r: 9 });
  for (const x of [-30, -7.4, 20.6, 36]) Street.lamp(S, L, K, x, 0, -31.2, { h: 7.6, arms: 2, pools, r: 9 });
  for (const x of [-36.4, 40.6]) Street.lamp(S, L, K, x, R + 0.18, -48.4, { h: 8, arms: 2, pools, r: 10 });
  for (const i of islands) Street.lamp(S, L, K, -35 + 2.75 * (i + 0.5), R + 0.18, -52.2, { h: 8.2, arms: 2, pools, r: 11 });
  for (let i = 0; i < 5; i++) pools.push([x0 + bay * (i * 2 + 1), R, -37.6, 5]);
  pools.push([11, 0, -28.4, 5], [-30, P, -8.4, 5], [0, P, -2.2, 7], [-16.6, 0, -31, 5]);
  station.streetPools = new LightPools(S, G, pools, { color: 0xffd3a0, k: 0.4 });
  roadSign(S, M, K, station.name);

  /* ---------- Taxi, auto in sosta ---------- */
  const cars = new ParkedFleet(S, L, [...taxis, ...parked]);
  world.taxiRanks.push({ id: 'station', S, fleet: cars, ids: taxis.map((_, i) => i) });

  /* ---------- Persone ---------- */
  const people = [
    [-24.6, -8.6, 0.5, 'auto', 0x1b2a4a], [-23.7, -8.2, -2.4, 'auto', 0x1b2a4a], [-33.6, -8.9, 2.9, 'call', 0x1b2a4a],
    [-15, -4.1, Math.PI], [-16.4, -7.3, 0], [16.3, -7.4, 0.1], [14.7, -3.9, Math.PI], [-31.4, -7.6, Math.PI], [-18.6, -31.4, 0.3], [-14.9, -31.2, -0.2], [13.4, -28.6, Math.PI + 0.3],
    [-2.6, -31.8, Math.PI], [-9, -5.2, 0.8, 'phone'], [18, -30.4, 1.2, 'phone'],
  ];
  for (const [x, z, ry, state = 'auto', shirt] of people) S.person(L, x, z > -15 ? P : 0, z, ry, shirt ? { look: { shirt, sleeves: 'short', pants: 0x23262b }, state, keep: true } : { state });
  for (const [b, i] of S.world.benches.filter((q) => q.id.startsWith('st') && q.local).map((q, k) => [q, k])) if (i % 3 !== 1) S.sitOn(L, b, i % b.seats.length);
  S.walker(L, [{ x: 2.2, y: P, z: -4 }, { x: 1.6, y: P, z: -14.4 }, { x: 1.6, y: R, z: -16 }, { x: 1.6, y: R, z: -26.4 }, { x: 1.4, y: 0, z: -28.4 }, { x: 2.4, y: 0, z: -34, wait: 4, face: Math.PI }, { x: 1.9, y: 0, z: -28.4 }, { x: 2.2, y: R, z: -26.4 }, { x: 2.2, y: R, z: -16 }, { x: 2.4, y: P, z: -14.4 }]);
  S.walker(L, [{ x: -3.4, y: P, z: -3.6 }, { x: -10.8, y: P, z: -7.8 }, { x: -24.6, y: P, z: -5.6, wait: 4, face: Math.PI }, { x: -10.8, y: P, z: -8.4 }]);
  S.walker(L, [{ x: 4.4, y: P, z: -3 }, { x: 10.6, y: P, z: -5.6 }, { x: 30, y: P, z: -4.6 }, { x: 41, y: P, z: -8.4, wait: 5, face: 0 }, { x: 30, y: P, z: -5.2 }, { x: 10.8, y: P, z: -6.4 }]);

  buildRailHouse(S, station, M, K);
  world.addFoodTruck(S.wx(43), S.wz(-7.4), H, 'stazione');
  station.taxiDoor = { id: 'station', type: 'station', name: station.name, x: S.wx(0), z: S.wz(-13.4), nx: 0, nz: 1 };
  S.finish();
  return S;
}

/** Quadro luminoso con l'orario del giorno (giallo le partenze, bianco gli arrivi): [E] per leggerlo. */
function timetableCase(S, M, K, station, x, kind) {
  const W = 1.16, D = 1.62, y = 1.62, z = -1.24;
  const board = new BoardScreen(S, 768, 1072, { key: () => `${Math.floor((station.now || 0) / 1440)}`, draw: (g, w, h) => paintPoster(g, w, h, station, kind), every: 2, reach: 60 });
  const mat = S.glow(new THREE.MeshStandardMaterial({ map: board.tex, emissiveMap: board.tex, emissive: 0xffffff, roughness: 0.35 }), 0.16, 0.8);
  S.soft(L, M.black, W + 0.16, D + 0.3, 0.12, x, y + 0.05, z, 0.03);
  S.box(L, K.lamp, x - W / 2, x + W / 2, y + D / 2 + 0.08, y + D / 2 + 0.11, z - 0.09, z - 0.05);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(W, D), mat);
  m.position.set(x, S.base + y, z - 0.064);
  m.rotation.y = Math.PI;
  S.layer(L).group.add(m);
  S.spot(x, P, z - 1, 1.5, "leggere l'orario dei treni", (g) => g.railway.timetable(kind));
}

/** Tutte le corse del giorno in tre colonne: ora, treno, città, binario. */
function paintPoster(g, w, h, station, kind) {
  const dep = kind === 'dep', day = Math.floor((station.now || 0) / 1440), ink = '#1a1712';
  g.fillStyle = dep ? '#ffd94a' : '#f6f4ec';
  g.fillRect(0, 0, w, h);
  g.fillStyle = dep ? '#1a1712' : '#1c3f7a';
  g.fillRect(0, 0, w, 96);
  fitText(g, tr(dep ? 'Partenze' : 'Arrivi'), 26, 52, 300, 58, { weight: 700, color: dep ? '#ffd94a' : '#ffffff' });
  fitText(g, station.name, w - 26, 52, 380, 30, { weight: 500, color: '#ffffff', align: 'right' });
  const rows = 24, colW = (w - 40) / 3, rh = (h - 170) / rows;
  g.strokeStyle = 'rgba(26,23,18,0.35)';
  g.lineWidth = 1;
  station.daySlots(day, kind).forEach((d, i) => {
    const c = Math.floor(i / rows), y = 128 + (i % rows) * rh, x = 20 + c * colW;
    if (i % 2 === 0) { g.fillStyle = 'rgba(26,23,18,0.07)'; g.fillRect(x, y - rh / 2, colW - 12, rh); }
    fitText(g, d.time, x + 4, y + 1, 60, 22, { weight: 700, color: ink });
    fitText(g, d.code, x + 62, y + 1, 40, 15, { weight: 600, color: dep ? '#8a1c1c' : '#1c3f7a' });
    fitText(g, d.city, x + 96, y + 1, colW - 146, 19, { weight: 500, color: ink });
    fitText(g, `${d.track}`, x + colW - 22, y + 1, 26, 19, { weight: 700, color: ink, align: 'right' });
  });
  fitText(g, tr('Ora, treno, città e binario. Gli orari valgono per la giornata di oggi.'), w / 2, h - 24, w * 0.9, 17, { weight: 500, color: ink, align: 'center', font: '"Inter", sans-serif' });
}

/** Orologio da piazza a due facce, illuminato la sera, con l'ora di gioco. */
function streetClock(S, M, K, station, x, z) {
  const h = 3.7;
  S.cyl(L, K.conc, 0.24, 0.28, 0.2, x, P + 0.1, z, { seg: 16 });
  S.cyl(L, K.pole, 0.06, 0.085, h, x, P + h / 2, z, { seg: 14 });
  for (const [r, y] of [[0.12, 0.5], [0.1, 1.1], [0.09, h - 0.12]]) S.cyl(L, K.pole, r, r, 0.07, x, P + y, z, { seg: 16 });
  S.cyl(L, K.pole, 0.53, 0.53, 0.2, x, P + h + 0.5, z, { seg: 36, rx: H });
  const ring = new THREE.TorusGeometry(0.52, 0.035, 10, 40);
  for (const e of [-1, 1]) S.add(L, K.steel, ring.clone(), x, P + h + 0.5, z + e * 0.1);
  S.add(L, K.pole, new THREE.SphereGeometry(0.07, 14, 10), x, P + h + 1.08, z);
  S.solid(x - 0.12, x + 0.12, P, h, z - 0.12, z + 0.12);
  const dial = new BoardScreen(S, 256, 256, {
    key: () => `${Math.floor(station.now || 0)}`, every: 0.5, reach: 70,
    draw: (g, w) => {
      const c = w / 2, now = (station.now || 0) % 720;
      g.fillStyle = '#fbf8ef';
      g.fillRect(0, 0, w, w);
      g.fillStyle = g.strokeStyle = '#17181b';
      for (let i = 0; i < 60; i++) {
        const a = (i / 60) * Math.PI * 2, big = i % 5 === 0;
        g.lineWidth = big ? 8 : 2.4;
        g.beginPath(); g.moveTo(c + Math.sin(a) * 116, c - Math.cos(a) * 116); g.lineTo(c + Math.sin(a) * (big ? 92 : 107), c - Math.cos(a) * (big ? 92 : 107)); g.stroke();
      }
      const hand = (a, len, lw) => { g.lineWidth = lw; g.lineCap = 'round'; g.beginPath(); g.moveTo(c - Math.sin(a) * 18, c + Math.cos(a) * 18); g.lineTo(c + Math.sin(a) * len, c - Math.cos(a) * len); g.stroke(); };
      hand((now / 720) * Math.PI * 2, 62, 13);
      hand(((now % 60) / 60) * Math.PI * 2, 96, 8);
      g.fillStyle = '#b3261e';
      g.beginPath(); g.arc(c, c, 8, 0, 7); g.fill();
    },
  });
  const mat = S.glow(new THREE.MeshStandardMaterial({ map: dial.tex, emissiveMap: dial.tex, emissive: 0xfff2d6, roughness: 0.3 }), 0.12, 0.95);
  for (const e of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.49, 40), mat);
    m.position.set(x, S.base + P + h + 0.5, z + e * 0.104);
    m.rotation.y = e > 0 ? 0 : Math.PI;
    S.layer(L).group.add(m);
  }
}

/** Palo con le direzioni: per chi esce dai treni e, sul retro, per chi arriva. */
function guidePost(S, M, K, x, z) {
  const out = [[{ icon: 'taxi', text: 'Taxi', arrow: 'left' }], [{ icon: 'bus', text: 'Autobus', arrow: 'left' }], [{ icon: 'car', text: 'Autonoleggio', arrow: 'up' }], [{ icon: 'parking', text: 'Parcheggio', arrow: 'up' }]];
  const back = [[{ icon: 'train', text: 'Treni', arrow: 'up' }], [{ icon: 'ticket', text: 'Biglietteria', arrow: 'up' }], [{ icon: 'taxi', text: 'Taxi', arrow: 'right' }], [{ icon: 'info', text: 'Informazioni', arrow: 'up' }]];
  for (const e of [-1, 1]) S.cyl(L, K.steel, 0.045, 0.045, 3.2, x + e * 1.02, P + 1.6, z, { seg: 12 });
  out.forEach((it, i) => {
    const y = 2.86 - i * 0.44;
    S.box(L, M.black, x - 0.98, x + 0.98, y - 0.2, y + 0.2, z - 0.04, z + 0.04);
    S.sign(wayfinding(it), 1.92, 0.37, x, y, z + 0.046, 0, { px: 170 });
    S.sign(wayfinding(back[i], { bg: '#7a1f2b' }), 1.92, 0.37, x, y, z - 0.046, Math.PI, { px: 170 });
  });
  for (const e of [-1, 1]) S.solid(x + e * 1.02 - 0.06, x + e * 1.02 + 0.06, P, 3, z - 0.06, z + 0.06);
}

/** Cartello a sbalzo sulla strada d'accesso: stazione per chi arriva, centro città per chi va via. */
function roadSign(S, M, K, name) {
  const x = -84, z = -4.1;
  S.cyl(L, K.conc, 0.34, 0.38, 0.4, x, 0.2, z, { seg: 16 });
  S.cyl(L, K.steel, 0.12, 0.16, 6.9, x, 3.45, z, { seg: 16 });
  for (const y of [5.5, 6.6]) S.box(L, K.steel, x - 0.05, x + 0.05, y - 0.06, y + 0.06, z - 7.6, z);
  S.solid(x - 0.17, x + 0.17, 0, 7, z - 0.17, z + 0.17);
  S.box(L, M.black, x - 0.09, x + 0.09, 5.2, 6.9, z - 7.7, z - 2.5);
  S.sign((g, w, h) => {
    g.fillStyle = '#0c3f86'; g.fillRect(0, 0, w, h);
    pictogram(g, 'train', h * 0.52, h * 0.5, h * 0.62, '#ffffff');
    fitText(g, name, h * 0.98, h * 0.35, w * 0.94 - h, h * 0.36, { weight: 700 });
    fitText(g, `${tr('Taxi')} · ${tr('Autonoleggio')} · ${tr('Parcheggio')}`, h * 0.98, h * 0.72, w * 0.94 - h, h * 0.22, { color: '#cfe0ff', weight: 500 });
  }, 5.1, 1.62, x - 0.1, 6.05, z - 5.1, -H, { px: 90 });
  S.sign(wayfinding([{ icon: 'up', text: 'Centro città' }], { bg: '#0b5a35', ic: '#ffffff' }), 5.1, 1.62, x + 0.1, 6.05, z - 5.1, H, { px: 80 });
}

/** Opera al centro della rotonda: la ruota motrice di una locomotiva a vapore su un basamento di granito. */
function wheelMonument(S, K, x, z, city) {
  const iron = PBR.metal(0x34373c, { rough: 0.42 }), red = BM.paint(0x9c2026, { rough: 0.42, coat: 0.3 }), rim = PBR.metal(0xb9bec4, { rough: 0.24 }), base = BM.ashlar(0xa39c90, { key: 'wheelB' });
  S.cyl(L, K.conc, 2.5, 2.56, 0.26, x, R + 0.13, z, { seg: 48 });
  S.cyl(L, K.grass, 2.32, 2.32, 0.03, x, R + 0.27, z, { seg: 40 });
  S.solid(x - 1.8, x + 1.8, R, R + 0.3, z - 1.8, z + 1.8);
  // Corona fiorita attorno al basamento: dodici aiuole
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; Street.flowerBed(S, L, K, x + Math.cos(a) * 1.84, R + 0.27, z + Math.sin(a) * 1.84, 0.46, 0.26, 11, 40 + i); }
  S.soft(L, base, 1.1, 0.7, 2.3, x, R + 0.6, z, 0.04);
  S.solid(x - 0.55, x + 0.55, R, R + 3.4, z - 1.15, z + 1.15);
  const cy = R + 2.2, r = 1.22, at = (mat, geo, dx = 0) => { geo.rotateY(H); S.add(L, mat, geo, x + dx, cy, z); };
  const band = new THREE.CylinderGeometry(r, r, 0.16, 56, 1, true); band.rotateX(H);
  at(rim, band);
  // Bordino e cerchione: anelli, così i raggi restano a vista
  const hoop = (r0, r1, d, off) => { const q = new THREE.Shape(); q.absarc(0, 0, r1, 0, Math.PI * 2, false); const o = new THREE.Path(); o.absarc(0, 0, r0, 0, Math.PI * 2, true); q.holes.push(o); const g = new THREE.ExtrudeGeometry(q, { depth: d, bevelEnabled: false, curveSegments: 40 }); g.translate(0, 0, off - d / 2); return g; };
  at(rim, hoop(r - 0.12, r + 0.06, 0.035, -0.085));
  at(rim, hoop(r - 0.12, r, 0.03, 0.075));
  at(iron, new THREE.TorusGeometry(r - 0.07, 0.075, 12, 56));
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * Math.PI * 2, g = new THREE.BoxGeometry(0.055, r - 0.24, 0.075);
    g.translate(0, (r + 0.08) / 2 + 0.04, 0);
    g.rotateZ(a);
    at(red, g);
  }
  // Contrappeso a mezzaluna, mozzo, perno della biella e asse
  const cw = new THREE.Shape(); cw.absarc(0, 0, r - 0.1, Math.PI * 1.2, Math.PI * 1.8, false); cw.closePath();
  const cg = new THREE.ExtrudeGeometry(cw, { depth: 0.09, bevelEnabled: false, curveSegments: 18 }); cg.translate(0, 0, -0.045);
  at(red, cg);
  for (const [q, w] of [[0.24, 0.24], [0.15, 0.36]]) { const g = new THREE.CylinderGeometry(q, q, w, 28); g.rotateX(H); at(iron, g); }
  const pin = new THREE.CylinderGeometry(0.075, 0.075, 0.2, 18); pin.rotateX(H); pin.translate(0, 0.42, 0.1);
  at(rim, pin);
  S.soft(L, iron, 0.3, 0.3, 1.1, x, R + 1.02, z, 0.03);
  S.sign((g, w, h) => {
    g.fillStyle = '#2b2620'; g.fillRect(0, 0, w, h);
    fitText(g, tr('Ai ferrovieri'), w / 2, h * 0.36, w * 0.88, h * 0.4, { align: 'center', color: '#e6d3a4', weight: 600 });
    fitText(g, city, w / 2, h * 0.76, w * 0.88, h * 0.24, { align: 'center', color: '#c9b88c', weight: 500 });
  }, 1.3, 0.42, x - 0.556, R + 0.64, z, -H, { px: 200 });
}
