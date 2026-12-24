// Esterno dell'aeroporto: viale d'accesso con portale segnaletico, strada davanti agli ingressi con rotonda in fondo,
// marciapiede largo sotto la gronda, parcheggio dei taxi (si sale con [F] senza telefonare), autonoleggio con i veicoli
// veri esposti sotto una pensilina fotovoltaica, parcheggio pubblico con colonnine e cassa automatica, fermata della
// navetta, tabelloni luminosi con partenze e arrivi, panchine, cestini, carrelli, fioriere, alberi e lampioni.
// Coordinate locali dell'aerostazione (facciata a z = −26, la città è verso −Z); nessun uso dell'RNG della città.
import * as THREE from 'three';
import { BM, wayfinding, shopSign, pictogram, fitText } from './bigmat.js';
import { Street, streetMats, ParkedFleet, LightPools, laneArrow, hedge, shuttleBus, rentalKiosk, solarCanopy, flatPaint, groundText, totem, payStation, charger } from './streetkit.js';
import { rentalBoard } from './rentals.js';
import { tr } from './i18n.js';

const R = -0.115; // asfalto (quota locale: 2,5 cm sul terreno)
const CARS = [0xf2f2f0, 0x1d1f23, 0x8a9096, 0x5b6168, 0x9c1f24, 0x1f3f77, 0x2e6a86, 0x4a5a3a, 0xc8b08a];

/** Veicoli esposti all'autonoleggio dell'aeroporto: modello e colore, dal chiosco verso ovest. */
const RENTAL_ROW = [
  ['utilitaria', 0xd9383a], ['utilitaria', 0xf4f4f2], ['berlina', 0x8a9096], ['berlina', 0x1f3f77], ['suv', 0x1d1f23], ['suv', 0xf2f2f0], ['sportiva', 0xf2b90f],
  ['utilitaria', 0x4fa3d1], ['berlina', 0xf4f4f2], ['suv', 0x7a2a2a],
];
const RENTAL_BIKES = [['vespa_primavera', 0x8fc6b5], ['vespa_primavera125', 0xe9dcc3], ['scooter125', 0x2f3338], ['moto_naked', 0xb3262a], ['ebike', 0x2c6fb0], ['ebike', 0xf0f0ee]];

export function buildAirOutside(airport) {
  const S = airport.S, M = airport.M, K = airport.K = streetMats(S), L = 'out', G = 'ground', rn = S.rnd;
  const asphalt = flatPaint(BM.asphalt(0x41444a, { key: 'asF' }), 2), lot = flatPaint(BM.asphalt(0x52565b, { key: 'asL', size: 7 }), 2);
  const white = flatPaint(new THREE.MeshStandardMaterial({ color: 0xc9c7bf, roughness: 0.7 }), 5), yellow = flatPaint(new THREE.MeshStandardMaterial({ color: 0xf0b319, roughness: 0.66 }), 5), blue = flatPaint(new THREE.MeshStandardMaterial({ color: 0x2a62b5, roughness: 0.68 }), 5);
  const pav = BM.pavers(0xb8b3a7, { key: 'pavA', size: 2.4 }), kerb = BM.concrete(0xd0cdc5, { key: 'kerb', size: 2 });
  const flat = (m, x0, x1, z0, z1) => S.flat(G, m, x0, x1, z0, z1, R);
  /** Marciapiede rialzato con il cordolo chiaro sui lati di strada. */
  const walk = (x0, x1, z0, z1, sides = 'ns') => {
    S.box(G, pav, x0, x1, -0.2, 0, z0, z1, { solid: true });
    if (sides.includes('n')) S.box(G, kerb, x0, x1, -0.2, 0.012, z0 - 0.02, z0 + 0.2);
    if (sides.includes('s')) S.box(G, kerb, x0, x1, -0.2, 0.012, z1 - 0.2, z1 + 0.02);
    if (sides.includes('w')) S.box(G, kerb, x0 - 0.02, x0 + 0.2, -0.2, 0.012, z0, z1);
    if (sides.includes('e')) S.box(G, kerb, x1 - 0.2, x1 + 0.02, -0.2, 0.012, z0, z1);
  };

  /* ---------- Strade, marciapiedi e segnaletica a terra ---------- */
  flat(asphalt, -92, 62, -50, -38);
  const disc = new THREE.CircleGeometry(10.4, 44);
  disc.rotateX(-Math.PI / 2);
  S.add(G, asphalt, disc, 62, R + 0.001, -44);
  flat(asphalt, -7, 7, -98, -50);
  flat(lot, -90, -10, -92, -58);
  flat(lot, -26, -10, -58, -54);
  flat(lot, 10, 90, -92, -58);
  flat(lot, 10, 40, -58, -54);
  for (const x of [-20, 20]) flat(lot, x - 4, x + 4, -54, -50);
  walk(-92, 92, -38, -25.8, 'n');
  walk(-92, -26, -58, -50, 'nse');
  walk(-26, -24, -54, -50, 'ns');
  walk(-16, -7.4, -54, -50, 'nsew');
  walk(7.4, 16, -54, -50, 'nsew');
  walk(24, 40, -54, -50, 'nsw');
  walk(40, 92, -58, -50, 'nsw');
  // Mezzeria e frecce della strada davanti agli ingressi
  for (let x = -88; x < 48; x += 5) if (Math.abs(x) > 9) flat(white, x, x + 2.6, -44.07, -43.93);
  for (const [x, z, r] of [[-60, -41.4, Math.PI / 2], [24, -41.4, Math.PI / 2], [30, -46.6, -Math.PI / 2], [-50, -46.6, -Math.PI / 2]]) laneArrow(S, G, white, x, z, R, r, 3.4);
  flat(white, -91, 52, -49.75, -49.6);
  // Viale d'accesso: mezzeria, stop, frecce
  for (let z = -95; z < -54; z += 5) flat(white, -0.07, 0.07, z, z + 2.6);
  flat(white, -6.6, -0.4, -50.9, -50.4);
  flat(white, 0.4, 6.6, -96.6, -96.1);
  laneArrow(S, G, white, -3.4, -86, R, 0, 4);
  laneArrow(S, G, white, 3.4, -62, R, Math.PI, 4);
  // Attraversamenti pedonali davanti agli ingressi
  for (const x of [-9.5, 12.5, 42]) for (let z = -49.4; z < -38.4; z += 1.05) flat(white, x - 2.1, x + 2.1, z, z + 0.52);
  // Isola della rotonda con il pennone e i fiori
  Street.bed(S, L, K, 59.9, 64.1, -46.1, -41.9, R, 0.22);
  Street.planter(S, L, K, 62, R + 0.1, -44, 2.4, 2.4, { hedge: 0.3 });

  /* ---------- Viale: portale segnaletico, spartitraffico alberato, aiuole ---------- */
  for (const x of [-8.6, 8.6]) { S.cyl(L, K.steel, 0.17, 0.2, 6.9, x, 3.35, -93, { seg: 16 }); S.cyl(L, K.conc, 0.45, 0.5, 0.5, x, 0.1, -93, { seg: 16 }); S.solid(x - 0.25, x + 0.25, R, 7, -93.25, -92.75); }
  for (const y of [5.35, 6.7]) S.box(L, K.steel, -8.7, 8.7, y - 0.07, y + 0.07, -93.07, -92.93);
  for (let x = -8; x < 8.5; x += 2) S.add(L, K.steel, new THREE.CylinderGeometry(0.03, 0.03, 1.72, 8), x, 6.03, -93, 0, 0, (x / 2) % 2 ? 0.66 : -0.66);
  S.box(L, M.black, -8.2, 8.2, 5.3, 6.95, -93.3, -93.1);
  S.sign((g, w, h) => {
    g.fillStyle = '#0c3f86'; g.fillRect(0, 0, w, h);
    pictogram(g, 'plane', h * 0.52, h * 0.5, h * 0.62, '#ffffff');
    fitText(g, airport.name.replace(/^.*· /, ''), h * 0.98, h * 0.36, w * 0.92 - h, h * 0.44, { weight: 700 });
    fitText(g, `${tr('Partenze')} · ${tr('Arrivi')} · ${airport.code}`, h * 0.98, h * 0.74, w * 0.92 - h, h * 0.26, { color: '#cfe0ff', weight: 500 });
  }, 8, 1.55, -4.1, 6.12, -93.31, Math.PI, { px: 80 });
  S.sign(wayfinding([{ icon: 'parking', text: 'Parcheggio' }, { icon: 'car', text: 'Autonoleggio' }, { icon: 'taxi', text: 'Taxi' }], { bg: '#0c3f86', ic: '#ffffff' }), 8, 1.55, 4.1, 6.12, -93.31, Math.PI, { px: 80 });
  S.box(L, M.black, -8.2, 8.2, 5.3, 6.95, -92.9, -92.7);
  S.sign(wayfinding([{ icon: 'up', text: 'Centro città' }, { icon: 'train', text: 'Stazione' }], { bg: '#0b5a35', ic: '#ffffff' }), 8, 1.55, 4.1, 6.12, -92.69, 0, { px: 80 });
  S.sign((g, w, h) => { g.fillStyle = '#0b5a35'; g.fillRect(0, 0, w, h); fitText(g, tr('Buon viaggio!'), w / 2, h * 0.54, w * 0.84, h * 0.5, { align: 'center', weight: 600 }); }, 8, 1.55, -4.1, 6.12, -92.69, 0, { px: 80 });
  for (const e of [-1, 1]) {
    const x = e * 8.5;
    hedge(S, L, K, Math.min(x - 0.6, x + 0.6), Math.max(x - 0.6, x + 0.6), -90.5, -72, R, 0.95);
    hedge(S, L, K, Math.min(x - 0.6, x + 0.6), Math.max(x - 0.6, x + 0.6), -65, -56, R, 0.95);
    hedge(S, L, K, e < 0 ? -90 : 10, e < 0 ? -10 : 90, -93.3, -92.3, R, 0.95);
  }

  /* ---------- Marciapiede: dissuasori, panchine, carrelli, cestini, fioriere, tabelloni ---------- */
  for (const [a, b] of [[-90, -47], [-6.5, 9.5], [15.5, 39], [45, 52]]) Street.bollards(S, L, K, a, -37.3, b, -37.3, 0, 2.2);
  for (const x of [-57, -50, -34.5, -27, 7.6, 20, 27, 50, 57]) {
    Street.bench(S, L, K, x, 0, -27.3, Math.PI, { prefix: 'ao', place: 'airport' });
    if (x !== 7.6) Street.bin(S, L, K, x + 1.5, 0, -27.0);
  }
  for (const x of [-36.8, -5.2, 36.6]) Street.trolleys(S, L, K, x, 0, -30.4, 7, 0);
  Street.recycle(S, L, K, 13.2, 0, -27.1, Math.PI);
  Street.recycle(S, L, K, -20.2, 0, -27.1, Math.PI);
  for (const x of [-60, -25, 25, 58]) Street.planter(S, L, K, x, 0, -32.6, 4.2, 1.1);
  // Totem con partenze e arrivi (gli stessi tabelloni della hall, in tempo reale)
  for (const [x, top, bottom] of [[-14.4, airport.depBoard, airport.arrBoard], [17.4, airport.depBoard, airport.arrBoard]]) {
    S.box(L, M.black, x - 1.8, x + 1.8, 0.55, 2.55, -33.72, -33.48);
    for (const e of [-1, 1]) { S.box(L, K.steel, x + e * 1.86 - 0.06, x + e * 1.86 + 0.06, 0, 2.95, -33.7, -33.5); }
    S.solid(x - 1.95, x + 1.95, 0, 2.9, -33.75, -33.45);
    top.panel(L, 3.5, 1.75, x, 1.58, -33.74, Math.PI);
    bottom.panel(L, 3.5, 1.75, x, 1.58, -33.46, 0);
    S.box(L, K.lamp, x - 1.8, x + 1.8, 2.56, 2.6, -33.7, -33.5);
    S.sign(wayfinding([{ icon: 'depart', text: 'Partenze' }]), 3.6, 0.32, x, 2.77, -33.71, Math.PI, { px: 130 });
    S.sign(wayfinding([{ icon: 'arrive', text: 'Arrivi' }]), 3.6, 0.32, x, 2.77, -33.49, 0, { px: 130 });
    S.box(L, M.black, x - 1.8, x + 1.8, 2.6, 2.94, -33.7, -33.5);
    S.lamp(x, 2.5, -34.4, -2, 5);
  }

  /* ---------- Parcheggio taxi ---------- */
  const taxis = [-15, -22.2, -29.4, -36.6, -43.8].map((x) => ({ model: 'taxi', x, z: -39.55, y: R, ry: Math.PI / 2 }));
  const taxiFleet = new ParkedFleet(S, L, taxis);
  for (const o of taxis) {
    for (const z of [-40.85, -38.35]) flat(yellow, o.x - 2.75, o.x + 2.75, z - 0.06, z + 0.06);
    for (const x of [o.x - 2.75, o.x + 2.75]) flat(yellow, x - 0.06, x + 0.06, -40.85, -38.35);
  }
  groundText(S, G, 'TAXI', -49.6, -39.6, 4.2, 1.7, Math.PI, R, 'y');
  S.world.taxiRanks.push({ id: 'airport', S, fleet: taxiFleet, ids: taxis.map((_, i) => i) });
  Street.shelter(S, L, K, -27, 0, -35.2, Math.PI, { len: 9, depth: 2.2, prefix: 'at', wall: true });
  totem(S, L, K, M, -12.6, -36.4, 'taxi', 'TAXI', '#14161a', '#ffc72e');
  for (const [x, z, ry, state] of [[-17.8, -36.9, 0.4, 'auto'], [-18.7, -36.2, 1.9, 'auto'], [-30.6, -36.7, 2.8, 'call']]) S.person(L, x, 0, z, ry, { look: { shirt: 0x1b2a4a, sleeves: 'short', pants: 0x23262b }, state, keep: true });

  /* ---------- Sosta breve e navetta ---------- */
  for (let i = 0; i < 4; i++) { const x = 20 + i * 5.6; for (const z of [-40.85, -38.35]) flat(blue, x, x + 5.4, z - 0.06, z + 0.06); for (const q of [x, x + 5.4]) flat(blue, q - 0.06, q + 0.06, -40.85, -38.35); }
  totem(S, L, K, M, 18.4, -36.6, 'parking', 'Sosta breve', '#2a62b5', '#ffffff', 'Massimo 10 minuti');
  shuttleBus(S, L, K, -66, R, -39.9, Math.PI / 2, { color: airport.accent, line: tr('CENTRO CITTÀ') });
  Street.shelter(S, L, K, -66, 0, -35.2, Math.PI, { len: 8, depth: 2.2, prefix: 'ab' });
  totem(S, L, K, M, -60.4, -36.4, 'bus', 'Navetta', '#12305e', '#ffffff', 'Ogni 15 minuti');
  groundText(S, G, 'BUS', -76.5, -39.7, 3.4, 1.7, Math.PI, R, 'y');

  /* ---------- Autonoleggio: chiosco, pensilina fotovoltaica, veicoli esposti ---------- */
  const desk = rentalKiosk(S, L, K, M, { x: -33, z: -55.2, y: 0, accent: airport.accent, name: 'PARADISE RENT', board: rentalBoard(S.world.city) });
  const fleet = [], bay = 2.95, x0 = -44.2;
  RENTAL_ROW.forEach(([model, color], i) => fleet.push({ model, color, x: x0 - bay * (i + 0.5), z: -60.6, y: R, ry: Math.PI }));
  RENTAL_BIKES.forEach(([model, color], i) => fleet.push({ model, color, x: x0 - bay * RENTAL_ROW.length - 0.9 - i * 1.25, z: -60.2, y: R, ry: Math.PI }));
  Street.bays(S, G, blue, x0 - bay * RENTAL_ROW.length, -60.6, RENTAL_ROW.length, bay, 5.2, R + 0.002, { closed: 1 });
  Street.bays(S, G, blue, x0 - bay * RENTAL_ROW.length - 0.3 - RENTAL_BIKES.length * 1.25, -60.2, RENTAL_BIKES.length, 1.25, 2.6, R + 0.002, { closed: 1 });
  solarCanopy(S, L, K, M, x0 - bay * RENTAL_ROW.length - 0.4, x0 + 0.4, -63.6, -57.4, 3.1);
  S.sign(shopSign('PARADISE RENT', { bg: `#${airport.accent.toString(16).padStart(6, '0')}`, icon: 'car', sub: 'Autonoleggio · Rent a car' }), 9, 0.86, x0 - bay * 5, 2.86, -57.3, 0, { px: 90 });
  const rentFleet = new ParkedFleet(S, L, fleet);
  S.world.rentalDesks.push({ id: 'airport', name: airport.name, S, x: S.wx(desk.x), z: S.wz(desk.z), y: S.base, fleet: rentFleet, clerk: desk.clerk });
  for (const x of [-52, -64]) Street.planter(S, L, K, x, 0, -54, 5, 1);
  Street.bench(S, L, K, -46.2, 0, -55, 0, { prefix: 'ao', place: 'airport' });
  Street.bin(S, L, K, -44.6, 0, -55);

  /* ---------- Parcheggio pubblico ---------- */
  const parked = [];
  const row = (xa, n, z, dir, p) => {
    Street.bays(S, G, white, xa, z, n, 2.75, 5, R + 0.002, { closed: dir });
    for (let i = 0; i < n; i++) {
      if (rn() > p) continue;
      const q = rn();
      parked.push({ model: q < 0.46 ? 'utilitaria' : q < 0.76 ? 'berlina' : q < 0.94 ? 'suv' : 'sportiva', color: CARS[Math.floor(rn() * CARS.length)], x: xa + 2.75 * (i + 0.5) + (rn() - 0.5) * 0.2, z: z + (rn() - 0.5) * 0.3, y: R, ry: (dir > 0 ? 0 : Math.PI) + (rn() < 0.3 ? Math.PI : 0) + (rn() - 0.5) * 0.03 });
    }
  };
  row(-82, 21, -88.4, -1, 0.2);
  row(-82, 21, -77, -1, 0.14);
  row(-82, 21, -72, 1, 0.22);
  row(28, 20, -88.4, -1, 0.12);
  row(28, 20, -77, -1, 0.16);
  row(28, 20, -72, 1, 0.26);
  row(44, 14, -60.6, 1, 0.55);
  new ParkedFleet(S, L, parked);
  for (const [x, z, r] of [[-16, -82.8, Math.PI / 2], [-50, -82.8, Math.PI / 2], [-50, -66.4, -Math.PI / 2], [18, -66.4, Math.PI / 2], [60, -66.4, Math.PI / 2], [60, -82.8, -Math.PI / 2], [-20, -56, 0], [20, -56, 0]]) laneArrow(S, G, white, x, z, R + 0.002, r, 2.8);
  for (const e of [-1, 1]) { // aiuole di testa con gli alberi
    for (const x of e < 0 ? [-84.6, -21.6] : [25.4, 85.8]) { Street.bed(S, L, K, x - 1, x + 1, -79.5, -69.5, R, 0.2); Street.tree(S, L, K, x, R + 0.18, -74.5, { h: 6.4, r: 2.1, grate: false }); }
  }
  // Cassa automatica, colonnine di ricarica, pannello dei posti liberi
  payStation(S, L, K, M, 42.6, -56.4);
  for (let i = 0; i < 4; i++) charger(S, L, K, M, 45.4 + i * 5.5, -57.7);
  totem(S, L, K, M, 25.4, -51.6, 'parking', 'Parcheggio', '#1c5fb8', '#ffffff', 'Sosta gratuita con il biglietto aereo');
  Street.bikes(S, L, K, 48, 0, -53, 6, 0);
  Street.bikes(S, L, K, 56, 0, -53, 6, 0);
  for (const x of [66, 80]) { Street.planter(S, L, K, x, 0, -53.2, 5, 1); Street.bench(S, L, K, x, 0, -55, 0, { prefix: 'ao', place: 'airport' }); }

  /* ---------- Alberi, bandiere, lampioni ---------- */
  for (const x of [-88, -76, -12, 12, 74, 88]) Street.tree(S, L, K, x, 0, -52.6, { h: 6.8, r: 2 });
  for (const [i, c] of [[airport.accent, 0xf4f4f2, airport.accent], [0x1b3f94, 0x1b3f94, 0x1b3f94], [0xf4f4f2, airport.accent, 0xf4f4f2]].entries()) Street.flag(S, L, K, 60 + i * 2, R + 0.2, -42.6, c, 9.5);
  const pools = [];
  for (const x of [-82, -62, -42, -14.6, 14.6, 34, 52, 72]) Street.lamp(S, L, K, x, 0, -51.2, { h: 7.6, arms: 2, pools, r: 9 });
  for (const z of [-86, -68]) for (const e of [-1, 1]) Street.lamp(S, L, K, e * 7.6, R, z, { h: 7.6, ry: -e * Math.PI / 2, pools, r: 8 });
  for (const x of [-68, -46, -28, 34, 52, 70]) Street.lamp(S, L, K, x, R, -74.5, { h: 8.2, arms: 2, pools, r: 10 });
  for (const x of [-70, -28, 14, 48]) pools.push([x, 0, -32, 9]); // luce della gronda
  for (let i = 0; i < 5; i++) pools.push([x0 - bay * (i * 2 + 1), R, -59.6, 5.2]); // luci a LED della pensilina
  pools.push([-33, 0, -53.6, 5]);
  airport.streetPools = new LightPools(S, G, pools, { color: 0xffd7a4, k: 0.42 });

  /* ---------- Persone in attesa e viaggiatori con il trolley ---------- */
  for (const [x, z, ry, state] of [[-23.4, -36.8, Math.PI, 'auto'], [-22.6, -36.4, 2.6, 'auto'], [-68, -36.9, Math.PI, 'auto'], [-63.8, -36.6, 2.7, 'call'], [21.6, -36.4, 2.9, 'auto'], [22.5, -36.1, -2.2, 'auto'], [10.4, -29.6, 0.6, 'call'], [-10.6, -34.6, 1.2, 'auto'], [33, -30, 2.2, 'auto'], [-31.2, -52.4, Math.PI, 'auto'], [-46, -34, 0.4, 'auto'], [42.8, -54.9, Math.PI, 'auto'], [66.8, -52.4, 1.1, 'call']]) S.person(L, x, 0, z, ry, { state, keep: Math.abs(x) < 24 });
  const H = 0;
  // Viaggiatori che attraversano sulle strisce e camminano sotto la gronda
  S.walker(L, [{ x: 14.4, y: H, z: -36.4 }, { x: 14.2, y: R, z: -39 }, { x: 13.6, y: R, z: -49 }, { x: 14, y: H, z: -51 }, { x: 34, y: H, z: -52.6, wait: 5, face: 0 }, { x: 14, y: H, z: -51 }, { x: 13.4, y: R, z: -49 }, { x: 13.4, y: R, z: -39 }, { x: 8, y: H, z: -35.6 }, { x: 3.2, y: H, z: -29.6, wait: 4, face: 0 }]);
  S.walker(L, [{ x: -12, y: H, z: -30.6 }, { x: -40, y: H, z: -30.2, wait: 4, face: 0 }, { x: -70, y: H, z: -30.8 }, { x: -40, y: H, z: -29.6 }]);
  return { taxiFleet, rentFleet };
}

