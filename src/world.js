// Città procedurale open-world (grafica Three.js + collisioni Cannon-es) e ciclo giorno/notte.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { seededRandom, priceMult } from './birthdata.js';
import { buildLandmark, CITY_STYLE } from './landmarks.js';
import { tr } from './i18n.js';
import { makeFountain, makeShrine } from './sacred.js';
import { stadiumFor } from './stadiums.js';
import { buildCemetery } from './cemetery.js';
import { buildRiviera } from './riviera.js';
import { buildMaradonaQuarter } from './naples.js';
import { buildFoodTruck } from './streetfood.js';
import { buildStation, stationMask, stationBerm, STATION, Batch } from './railway.js';
import { buildCircuit, circuitMask, CIRCUIT } from './circuit.js';
import { buildFuelStations, fuelMask } from './fuel.js';
import { buildDmvSite, dmvMask } from './dmv.js';
import { dressPostFront } from './postoffice.js';
import { airportMask, AIRPORT } from './airportdata.js';
import { civicMask, CIVIC } from './civicdata.js';
import { buildAirport } from './airport.js';
import { buildCivicCenter } from './civic.js';
import { buildBasilicaGate } from './basilicagate.js';
import { buildCityChurch, CHURCH_BACK } from './citychurch.js';
import { BM } from './bigmat.js';
import { BigSite } from './bigbuild.js';
import { Street, streetMats } from './streetkit.js';
import { boxUv } from './pbrtex.js';
import { SPECS } from './vehicle.js';
import { VEHICLE_MODELS } from './items.js';
import { buildRoundabouts, RB } from './roundabouts.js';
import { buildRoadRules } from './roadrules.js';
import { MP_HOME_SLOTS } from './multiplayer.js';

export const BLOCK = 44;
export const ROAD = 14;
export const GRID = 7;
export const CELL = BLOCK + ROAD;
export const HALF = (GRID * CELL) / 2;
/** Anelli di quartieri residenziali attorno al centro città. */
export const RINGS = 4;
export const URBAN_HALF = HALF + RINGS * CELL; // fine dei quartieri (strade comprese)
export const PLAY_EDGE = 690; // confine giocabile (campagna e colline comprese): area ~10x la città iniziale
export const WORLD_EXT = PLAY_EDGE + 20; // estensione usata da minimappa e mappa grande
const TERRAIN_ES = 10; // passo della griglia del terreno (fisica e grafica coincidono)
const LAKE = { x: -560, z: 120, r: 75 };
/** Punto del "burrone" (allucinazioni alla guida): sopra la conca del lago, lontano dalla città. */
export const LAKE_SPOT = { x: LAKE.x + LAKE.r + 30, z: LAKE.z, heading: -Math.PI / 2 };
// Gradino del marciapiede: basso (12 cm) per salirci a piedi e coi veicoli senza incastrarsi
export const SIDEWALK_H = 0.12;
/** Bancomat per città (uno accanto alla banca + due sparsi). */
const MAX_ATMS = 3;
/**
 * Piazza del Monumento: a nord della città, in campagna, collegata alla strada nord-sud x = PLAZA.x.
 * Il terreno viene spianato sotto la piazza e lungo la strada d'accesso (vedi terrainHeight).
 */
export const PLAZA = { x: -(GRID * CELL) / 2 + 4 * CELL, z: -((GRID * CELL) / 2 + RINGS * CELL) - 128, half: 92 };

/**
 * Cittadella dello Sport: a sud della città, in campagna, collegata alla strada nord-sud x = SPORTS_PARK.x.
 * Stadio da calcio (nome reale della città) a ovest, Centro Polisportivo a est. Terreno spianato come la piazza.
 */
export const SPORTS_PARK = { x: -(GRID * CELL) / 2 + 4 * CELL, z: (GRID * CELL) / 2 + RINGS * CELL + 120, hx: 112, hz: 82 };

/**
 * Rotatorie: cinque incroci del centro che avevano il semaforo (stessa scacchiera di isSignalized) diventano
 * rotatorie con un'opera al centro (roundabouts.js). La prima è sul viale della piazza e ha il monumento della città.
 * Indici di griglia i (strada nord-sud, x) e j (strada est-ovest, z).
 */
export const ROUNDABOUTS = [[4, 4], [2, 2], [6, 2], [2, 6], [6, 6]];
export function isRoundabout(i, j) {
  return ROUNDABOUTS.some(([a, b]) => a === i && b === j);
}
/** Centri delle rotatorie in coordinate del mondo. */
export const ROUNDABOUT_SPOTS = ROUNDABOUTS.map(([i, j]) => ({ i, j, x: -HALF + i * CELL, z: -HALF + j * CELL }));

/**
 * Incroci con il semaforo: metà degli incroci interni del centro, a scacchiera (uno sì e uno no lungo ogni strada),
 * tranne le rotatorie. Negli altri incroci interni la strada nord-sud ha lo STOP e quella est-ovest la precedenza.
 */
/** Ciclo dei semafori (secondi): verde e giallo per ogni asse, poi tocca all'altro. */
const LIGHT_GREEN = 14, LIGHT_YELLOW = 3, LIGHT_CYCLE = 2 * (LIGHT_GREEN + LIGHT_YELLOW);
export function isSignalized(i, j) {
  return i >= 1 && i <= GRID - 1 && j >= 1 && j <= GRID - 1 && (i + j) % 2 === 0 && !isRoundabout(i, j);
}

/** Cimitero: a est della città, in campagna, collegato alla strada est-ovest z = CEMETERY.roadZ. */
export const CEMETERY = { x: 562, z: -150, hx: 62, hz: 46, roadZ: -145 };
/**
 * Riviera (solo città sul mare): lungomare a sud-est, spiaggia e mare. La strada d'accesso scende da x = RIVIERA.roadX,
 * il lungomare corre lungo z = RIVIERA.roadZ, la battigia è a z = RIVIERA.shore; oltre, il fondale scende sotto l'acqua.
 */
/** Distanza tra i posti di una panchina (m) e posti di una panchina lunga `len` (scostamenti dal centro). */
export const BENCH_GAP = 0.6;
export function benchSeats(len) {
  const n = Math.max(1, Math.floor((len + 0.1) / BENCH_GAP));
  return Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * BENCH_GAP);
}

export const RIVIERA = { x0: 175, x1: 630, roadX: (GRID * CELL) / 2 + 2 * CELL, roadZ: 568, promZ: 581, shore: 634 };
let seaCity = false;
/** Imposta le opzioni del terreno che dipendono dalla città (prima di costruire il mondo). */
export function setTerrainCity(sea) {
  seaCity = !!sea;
}

function cemeteryMask(x, z) {
  const urbanEdge = (GRID * CELL) / 2 + RINGS * CELL;
  const C = CEMETERY;
  const dx = Math.max(0, Math.abs(x - C.x) - C.hx);
  const dz = Math.max(0, Math.abs(z - C.z) - C.hz);
  const park = 1 - THREE.MathUtils.smoothstep(Math.hypot(dx, dz), 2, 26);
  let road = 0;
  if (x > urbanEdge - 15 && x < C.x) road = 1 - THREE.MathUtils.smoothstep(Math.abs(z - C.roadZ), 10, 24);
  return Math.max(park, road);
}

/** 1 sulla riviera (strada, lungomare, spiaggia e mare fino all'orizzonte), 0 lontano. */
function rivieraMask(x, z) {
  if (!seaCity) return 0;
  const urbanEdge = (GRID * CELL) / 2 + RINGS * CELL;
  const R = RIVIERA;
  const dx = Math.max(0, Math.max(R.x0 - x, x - R.x1));
  const band = z > R.roadZ - 22 ? 1 - THREE.MathUtils.smoothstep(dx, 4, 40) : 0;
  const edgeIn = z > R.roadZ - 22 ? 1 : 1 - THREE.MathUtils.smoothstep(R.roadZ - 22 - z, 0, 20);
  let road = 0;
  if (z > urbanEdge - 15 && z < R.roadZ + 4) road = 1 - THREE.MathUtils.smoothstep(Math.abs(x - R.roadX), 10, 24);
  return Math.max(band * edgeIn, road);
}

/** Quota della riviera: 0 su strada, lungomare e spiaggia; il fondale scende dolcemente oltre la battigia. */
function rivieraHeight(z) {
  if (z <= RIVIERA.shore) return 0;
  return -Math.min(3.2, (z - RIVIERA.shore) * 0.12);
}

/** 1 dentro la Cittadella dello Sport e sulla sua strada d'accesso, 0 lontano. */
function sportsMask(x, z) {
  const urbanEdge = (GRID * CELL) / 2 + RINGS * CELL;
  const S = SPORTS_PARK;
  const dx = Math.max(0, Math.abs(x - S.x) - S.hx);
  const dz = Math.max(0, Math.abs(z - S.z) - S.hz);
  const park = 1 - THREE.MathUtils.smoothstep(Math.hypot(dx, dz), 2, 30);
  let road = 0;
  if (z > urbanEdge - 15 && z < S.z) road = 1 - THREE.MathUtils.smoothstep(Math.abs(x - S.x), 10, 26);
  return Math.max(park, road);
}

/** 1 dentro piazza e strada d'accesso, 0 lontano (bordo sfumato). */
function plazaMask(x, z) {
  const urbanEdge = (GRID * CELL) / 2 + RINGS * CELL;
  const dx = Math.max(0, Math.abs(x - PLAZA.x) - PLAZA.half);
  const dz = Math.max(0, Math.abs(z - PLAZA.z) - PLAZA.half);
  const plaza = 1 - THREE.MathUtils.smoothstep(Math.hypot(dx, dz), 2, 30);
  let road = 0;
  if (z < -urbanEdge + 15 && z > PLAZA.z) road = 1 - THREE.MathUtils.smoothstep(Math.abs(x - PLAZA.x), 10, 26);
  return Math.max(plaza, road);
}

/** Rumore deterministico a somma di sinusoidi (0..1). */
function terrainNoise(x, z) {
  return 0.5 + 0.25 * Math.sin(x * 0.011 + 1.3) * Math.cos(z * 0.013 - 0.7)
    + 0.15 * Math.sin(x * 0.027 + z * 0.019 + 2.1)
    + 0.1 * Math.cos(x * 0.051 - z * 0.043 + 0.4);
}

/**
 * Altezza del terreno: piatto in città e nei quartieri, colline dolci in campagna, montagne oltre il confine.
 */
export function terrainHeight(x, z) {
  const d = Math.max(Math.abs(x), Math.abs(z)) - (URBAN_HALF + 12);
  if (d <= 0) return 0;
  const k = THREE.MathUtils.smoothstep(d, 0, 140);
  let h = k * (4 + 22 * terrainNoise(x, z));
  // Lago con conca
  const ld = Math.hypot(x - LAKE.x, z - LAKE.z);
  if (ld < LAKE.r + 40) h = THREE.MathUtils.lerp(-1.2, h, THREE.MathUtils.smoothstep(ld, LAKE.r - 25, LAKE.r + 40));
  // Montagne oltre l'area giocabile
  const r = Math.max(Math.abs(x), Math.abs(z));
  if (r > PLAY_EDGE - 20) h += THREE.MathUtils.smoothstep(r, PLAY_EDGE - 20, PLAY_EDGE + 500) * (90 + 220 * terrainNoise(x * 0.6 + 300, z * 0.6 - 200));
  // Piazza del Monumento e strada d'accesso in piano
  if (r < PLAY_EDGE) h *= 1 - Math.max(plazaMask(x, z), sportsMask(x, z), cemeteryMask(x, z), circuitMask(x, z), fuelMask(x, z), dmvMask(x, z), civicMask(x, z));
  // Aeroporto: piazzali e pista in piano anche oltre il confine; oltre la pista, nelle città di mare, c'è l'acqua
  const am = airportMask(x, z);
  if (am > 0) h *= 1 - am;
  if (seaCity && z > 800 && x < RIVIERA.x0) h = THREE.MathUtils.lerp(h, -3.4, THREE.MathUtils.smoothstep(z, 800, 835) * (1 - THREE.MathUtils.smoothstep(-x, 1500, 1750)));
  // Riviera: spiaggia in piano e fondale marino, anche oltre il confine (si vede il mare aperto)
  const rm = rivieraMask(x, z);
  if (rm > 0) h = THREE.MathUtils.lerp(h, rivieraHeight(z), rm);
  // Stazione: piazzale, fascio binari fino alla galleria e strada d'accesso in piano; collina sopra la galleria
  const sm = stationMask(x, z);
  if (sm > 0) h *= 1 - sm;
  h += stationBerm(x, z);
  return h;
}
const TILE_W = 16; // metri coperti da una ripetizione della texture di facciata
const TILE_H = 14;

export const DISTRICTS = {
  rich: { id: 'rich', name: 'Quartiere Alto', style: 'glass', minH: 26, maxH: 78, lots: [1, 2], sidewalk: 0xc4bfb4, trees: true },
  middle: { id: 'middle', name: 'Centro', style: 'concrete', minH: 14, maxH: 36, lots: [2, 2], sidewalk: 0xaaa59b, trees: true },
  worker: { id: 'worker', name: 'Zona Industriale', style: 'industrial', minH: 7, maxH: 14, lots: [2, 2], sidewalk: 0x8f8b83, trees: false },
  poor: { id: 'poor', name: 'Periferia', style: 'brick', minH: 9, maxH: 22, lots: [2, 3], sidewalk: 0x7f7b73, trees: false },
  suburb: { id: 'suburb', name: 'Quartiere residenziale', style: 'house', minH: 6, maxH: 8, lots: [2, 2], sidewalk: 0xb8b3a8, trees: true },
  villas: { id: 'villas', name: 'Zona villette', style: 'house', minH: 6, maxH: 8, lots: [2, 2], sidewalk: 0xc2bdb2, trees: true },
  cemetery: { id: 'cemetery', name: 'Cimitero', style: 'none', minH: 0, maxH: 0, lots: [0, 0], sidewalk: 0xb9b6ae, trees: false },
  riviera: { id: 'riviera', name: 'Riviera · Lungomare', style: 'none', minH: 0, maxH: 0, lots: [0, 0], sidewalk: 0xd9cba8, trees: false },
  sport: { id: 'sport', name: 'Cittadella dello Sport', style: 'none', minH: 0, maxH: 0, lots: [0, 0], sidewalk: 0xb9b6ae, trees: false },
  airport: { id: 'airport', name: 'Aeroporto', style: 'none', minH: 0, maxH: 0, lots: [0, 0], sidewalk: 0xb7b2a8, trees: false },
  civic: { id: 'civic', name: 'Centro Civico', style: 'none', minH: 0, maxH: 0, lots: [0, 0], sidewalk: 0xb7b2a8, trees: false },
  station: { id: 'station', name: 'Stazione Centrale', style: 'none', minH: 0, maxH: 0, lots: [0, 0], sidewalk: 0xb9b4aa, trees: false },
  circuit: { id: 'circuit', name: 'Autodromo', style: 'none', minH: 0, maxH: 0, lots: [0, 0], sidewalk: 0xa9a7a1, trees: false },
  country: { id: 'country', name: 'Campagna e colline', style: 'none', minH: 0, maxH: 0, lots: [0, 0], sidewalk: 0x8f8b83, trees: false },
  plaza: { id: 'plaza', name: 'Piazza del Monumento', style: 'none', minH: 0, maxH: 0, lots: [0, 0], sidewalk: 0xb9ad97, trees: true },
};

const SPAWN_ROW = { rich: 1, middle: 3, worker: 4, poor: 5 };
const SPAWN_COL = 3;

/** Edifici accessibili con [E]. */
export const BUILDING_TYPES = {
  home: { name: 'Casa', sign: null, w: 16, d: 14 },
  // Casa di un amico nato in questa città (multiplayer): porta su una facciata esistente, creata solo quando serve
  mphome: { name: 'Casa', sign: null, w: 0, d: 0 },
  hospital: { name: 'Ospedale', sign: null, w: 30, d: 24, h: 22 },
  market: { name: 'Minimarket', sign: 'MINIMARKET', signColor: '#7dff9a', signBg: 'rgba(16,60,36,0.95)', w: 18, d: 12, h: 6, style: 'concrete' },
  bank: { name: 'Banca', sign: 'BANCA', signColor: '#f0c860', signBg: 'rgba(30,22,12,0.95)', w: 20, d: 16, h: 18, style: 'glass' },
  bar: { name: 'Locale "Paradise"', sign: 'PARADISE', signColor: '#ff6fae', signBg: 'rgba(10,6,12,0.95)', w: 14, d: 12, h: 9, style: 'brick' },
  garage: { name: 'Concessionario Auto', sign: 'CONCESSIONARIO', signColor: '#8fd0ff', signBg: 'rgba(10,20,32,0.95)', w: 24, d: 16, h: 8, style: 'industrial' },
  weapons: { name: 'Armeria', sign: 'ARMERIA', signColor: '#ff9a4a', signBg: 'rgba(24,14,8,0.95)', w: 14, d: 12, h: 7, style: 'brick' },
  clothing: { name: 'Boutique abbigliamento', sign: 'BOUTIQUE', signColor: '#f5e6ff', signBg: 'rgba(30,18,40,0.95)', w: 18, d: 13, h: 10, style: 'glass' },
  pharmacy: { name: 'Farmacia', sign: '✚ FARMACIA', signColor: '#5dff8a', signBg: 'rgba(6,30,14,0.95)', w: 14, d: 12, h: 9, style: 'concrete' },
  restaurant: { name: 'Trattoria del Porto', sign: 'RISTORANTE', signColor: '#ffd27a', signBg: 'rgba(40,14,10,0.95)', w: 18, d: 14, h: 9, style: 'brick' },
  pizzeria: { name: 'Pizzeria Vesuvio', sign: 'PIZZERIA', signColor: '#ff6a4d', signBg: 'rgba(16,40,20,0.95)', w: 16, d: 13, h: 8, style: 'brick' },
  church: { name: 'Chiesa di San Michele', sign: null, w: 18, d: 26, h: 14, style: 'concrete', own: true },
  police: { name: 'Stazione di Polizia', sign: 'POLIZIA', signColor: '#8fc0ff', signBg: 'rgba(10,20,50,0.95)', w: 22, d: 14, h: 12, style: 'concrete' },
  cathedral: { name: 'Cattedrale di Santa Maria', sign: null, w: 26, d: 36, h: 22, style: 'concrete', own: true },
  chapel: { name: 'Chiesa di San Francesco', sign: null, w: 16, d: 22, h: 12, style: 'concrete', own: true },
  house: { name: 'Casa in vendita', sign: null, w: 12, d: 10, h: 7 },
  workshop: { name: 'Officina Meccanica', sign: 'OFFICINA', signColor: '#ffb347', signBg: 'rgba(28,18,6,0.95)', w: 26, d: 18, h: 8, style: 'industrial' },
  homegarage: { name: 'Garage di casa', sign: null, w: 4.4, d: 1 },
  barber: { name: 'Salone di bellezza', sign: '✂ BARBIERE', signColor: '#ff9ad5', signBg: 'rgba(30,10,24,0.95)', w: 11, d: 9 },
  helmets: { name: 'Caschi & Moto Store', sign: 'CASCHI · MOTO', signColor: '#ffd24a', signBg: 'rgba(20,16,6,0.95)', w: 12, d: 10 },
  sports: { name: 'Centro Polisportivo', sign: 'CENTRO POLISPORTIVO', signColor: '#5cc8ff', signBg: 'rgba(8,24,48,0.95)', w: 56, d: 40 },
  stadium: { name: 'Stadio', sign: null, w: 92, d: 72 },
  dance: { name: 'Scuola di Danza', sign: 'SCUOLA DI DANZA', signColor: '#ff9ad5', signBg: 'rgba(40,12,30,0.95)', w: 14, d: 11 },
  music: { name: 'Laboratorio Musicale', sign: '♫ LAB. MUSICALE', signColor: '#ffd27a', signBg: 'rgba(20,14,8,0.95)', w: 13, d: 10 },
  pastry: { name: 'Pasticceria', sign: 'PASTICCERIA', signColor: '#ffc2d6', signBg: 'rgba(60,20,34,0.95)', w: 12, d: 9 },
  florist: { name: 'Fiorista', sign: '✿ FIORI', signColor: '#a6f08a', signBg: 'rgba(14,40,18,0.95)', w: 11, d: 9 },
  tobacco: { name: 'Tabacchi', sign: 'T TABACCHI', signColor: '#ffffff', signBg: 'rgba(16,30,90,0.97)', w: 10, d: 8 },
  sansevero: { name: 'Cappella Sansevero', sign: 'CAPPELLA SANSEVERO', signColor: '#f6e7b0', signBg: 'rgba(30,24,14,0.96)', w: 10, d: 16 },
  // Lontano da casa la casa di famiglia diventa un albergo (stessa sagoma: la città non cambia)
  hotel: { name: 'Grand Hotel', sign: 'HOTEL ★★★★', signColor: '#ffd98a', signBg: 'rgba(60,14,20,0.96)', w: 16, d: 14 },
  // Rivenditori a più piani (showroom.js) e Motorizzazione (dmv.js)
  motodealer: { name: 'Moto & Vespe', sign: 'MOTO · VESPE', signColor: '#ffb347', signBg: 'rgba(30,16,6,0.95)', w: 14, d: 12 },
  bikeshop: { name: 'Bici & Monopattini', sign: 'BICI · MONOPATTINI', signColor: '#7dff9a', signBg: 'rgba(8,30,16,0.95)', w: 12, d: 10 },
  post: { name: 'Poste Italiane', sign: '✉ POSTE ITALIANE', signColor: '#f0c22a', signBg: 'rgba(15,34,71,0.97)', w: 15, d: 12 },
  dmv: { name: 'Motorizzazione Civile', sign: 'MOTORIZZAZIONE', signColor: '#9fc4ff', signBg: 'rgba(10,22,56,0.96)', w: 36, d: 20 },
};

/** Icone/colori per minimappa e mappa grande. */
export const MAP_ICONS = {
  home: { color: '#f0b43c', letter: 'C' }, mphome: { color: '#ffd98a', letter: 'C' }, hospital: { color: '#ff5a5a', letter: 'H' }, market: { color: '#7dff9a', letter: 'M' },
  bank: { color: '#f0c860', letter: 'B' }, bar: { color: '#ff6fae', letter: 'L' }, garage: { color: '#8fd0ff', letter: 'V' },
  weapons: { color: '#ff9a4a', letter: 'A' }, clothing: { color: '#d9b8ff', letter: 'S' }, pharmacy: { color: '#5dff8a', letter: '+' },
  restaurant: { color: '#ffd27a', letter: 'R' }, pizzeria: { color: '#ff6a4d', letter: 'P' }, church: { color: '#ffffff', letter: '†' },
  police: { color: '#8fc0ff', letter: 'Π' }, atm: { color: '#7fd0ff', letter: '€' },
  cathedral: { color: '#fff3c4', letter: '✝' }, chapel: { color: '#ffffff', letter: '†' }, house: { color: '#9be37a', letter: '⌂' },
  workshop: { color: '#ffb347', letter: 'O' }, homegarage: { color: '#f0b43c', letter: 'G' },
  monument: { color: '#e8d9b0', letter: '★' }, barber: { color: '#ff9ad5', letter: '✂' }, helmets: { color: '#ffd24a', letter: 'K' },
  sports: { color: '#5cc8ff', letter: '◎' }, stadium: { color: '#7dff9a', letter: '⚽' },
  dance: { color: '#ff9ad5', letter: '✦' }, music: { color: '#ffd27a', letter: '♫' },
  pastry: { color: '#ffc2d6', letter: '◕' }, florist: { color: '#a6f08a', letter: '✿' }, tobacco: { color: '#7fa2ff', letter: 'T' },
  sansevero: { color: '#f6e7b0', letter: '✝' }, cemetery: { color: '#cfd3d8', letter: '✟' }, mural: { color: '#5cc8ff', letter: '⑩' },
  riviera: { color: '#ffe08a', letter: '☀' }, food: { color: '#ffb35c', letter: '♨' },
  fountain: { color: '#7fd0ff', letter: '≈' }, madonna: { color: '#9fc4ff', letter: 'M' }, crucifix: { color: '#ffe2b0', letter: '✝' },
  station: { color: '#ff8f6b', letter: '🚆' }, hotel: { color: '#ffd98a', letter: '🛏' },
  circuit: { color: '#e53935', letter: '🏁' }, fuel: { color: '#ffcf3f', letter: '⛽' },
  motodealer: { color: '#ffb347', letter: '🛵' }, bikeshop: { color: '#7dff9a', letter: '🚲' }, post: { color: '#ffd83d', letter: '✉' }, cam: { color: '#ff8a5c', letter: '📸' }, dmv: { color: '#7fa8ff', letter: '🪪' },
  airport: { color: '#8fd0ff', letter: '✈' }, townhall: { color: '#e8d9b0', letter: '🏛' }, insurance: { color: '#7fe0c0', letter: '🛡' }, basilica: { color: '#fff3c4', letter: '✝' },
};

function signTexture(text, color, bg) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, 1024, 256);
  g.strokeStyle = color;
  g.lineWidth = 6;
  g.strokeRect(10, 10, 1004, 236);
  g.fillStyle = color;
  g.shadowColor = color;
  g.shadowBlur = 28;
  const label = tr(text); // insegna nella lingua scelta all'avvio della partita
  g.font = `600 ${Math.round(140 * Math.min(1, 12 / Math.max(12, label.length)))}px "Oswald", "Impact", sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label, 512, 134);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.userData.sign = true; // insegna: col post-processing brilla di sera (graphics-quality.js)
  return t;
}

export function districtForRow(row) {
  if (row <= 1) return DISTRICTS.rich;
  if (row <= 3) return DISTRICTS.middle;
  if (row === 4) return DISTRICTS.worker;
  return DISTRICTS.poor;
}

const blockCenter = (i) => -HALF + i * CELL + CELL / 2;

/**
 * Porta della casa di famiglia (blocco fisso per tipo di famiglia, facciata sud): stesso punto in ogni città.
 * Serve a capire se un amico, nel suo salvataggio, era a casa sua.
 */
export function homeDoorFor(familyId) {
  const d = BUILDING_TYPES.home.d;
  const bz = blockCenter(SPAWN_ROW[familyId] ?? 3) + (BLOCK / 2 - 4 - d / 2);
  return { x: blockCenter(SPAWN_COL), z: bz + d / 2 };
}

/* ---------- Texture procedurali ---------- */
function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Insegna su canvas con proporzioni libere (testo già tradotto). */
function makeSignCanvas(label, color, bg, w, h) {
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = color;
  g.lineWidth = Math.max(3, h * 0.03);
  g.strokeRect(h * 0.06, h * 0.06, w - h * 0.12, h - h * 0.12);
  let size = Math.floor(h * 0.55);
  const font = () => `600 ${size}px "Oswald", "Impact", sans-serif`;
  g.font = font();
  while (size > 12 && g.measureText(label).width > w - h * 0.4) {
    size -= 2;
    g.font = font();
  }
  g.fillStyle = color;
  g.shadowColor = color;
  g.shadowBlur = h * 0.1;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label, w / 2, h / 2 + h * 0.03);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Locandina dei concerti (testi tradotti). */
function posterTexture(title, sub, bg, accent, glyph) {
  const c = makeCanvas(256, 360);
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 360);
  gr.addColorStop(0, bg[0]);
  gr.addColorStop(1, bg[1]);
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 360);
  g.strokeStyle = accent;
  g.lineWidth = 6;
  g.strokeRect(12, 12, 232, 336);
  g.fillStyle = accent;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'bold 150px serif';
  g.fillText(glyph, 128, 135);
  const fit = (text, size, min, weight, family, y, color) => {
    g.font = `${weight} ${size}px ${family}`;
    while (size > min && g.measureText(text).width > 216) {
      size -= 1;
      g.font = `${weight} ${size}px ${family}`;
    }
    g.fillStyle = color;
    g.fillText(text, 128, y);
  };
  fit(tr(title), 36, 16, 600, '"Oswald", "Impact", sans-serif', 262, '#ffffff');
  fit(tr(sub), 20, 11, 500, 'Inter, "Segoe UI", sans-serif', 304, accent);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Interno delle vetrine del Laboratorio Musicale (due metà: a sinistra pianoforte a coda, chitarre e violino;
 * a destra batteria, sassofono e tromba), con parete calda, faretti e pavimento in legno.
 */
function musicWindowTexture() {
  const c = makeCanvas(1024, 512);
  const g = c.getContext('2d');
  for (let k = 0; k < 2; k++) {
    const ox = k * 512;
    const bg = g.createLinearGradient(0, 0, 0, 400);
    bg.addColorStop(0, '#2c1a0e');
    bg.addColorStop(1, '#6b4426');
    g.fillStyle = bg;
    g.fillRect(ox, 0, 512, 400);
    g.fillStyle = 'rgba(0,0,0,0.2)';
    for (let x = 0; x < 512; x += 32) g.fillRect(ox + x, 0, 3, 400);
    for (const sx of [128, 384]) {
      const sp = g.createRadialGradient(ox + sx, 20, 4, ox + sx, 170, 220);
      sp.addColorStop(0, 'rgba(255,226,170,0.7)');
      sp.addColorStop(1, 'rgba(255,226,170,0)');
      g.fillStyle = sp;
      g.fillRect(ox, 0, 512, 400);
    }
    g.fillStyle = '#3e2514';
    g.fillRect(ox, 400, 512, 112);
    g.fillStyle = 'rgba(255,220,160,0.08)';
    g.fillRect(ox, 400, 512, 6);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    for (let y = 412; y < 512; y += 16) g.fillRect(ox, y, 512, 2);
    g.fillStyle = '#ffd27a';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '600 34px "Oswald", "Impact", sans-serif';
    g.fillText(tr(k ? 'NOLEGGIO STRUMENTI' : 'LEZIONI DI MUSICA'), ox + 256, 34);
  }
  const guitar = (x, y, s, body, rot, electric = false) => {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.scale(s, s);
    g.fillStyle = '#2a190d';
    g.fillRect(-7, -150, 14, 140);
    g.fillStyle = '#1a0f08';
    g.fillRect(-11, -182, 22, 34);
    g.fillStyle = body;
    g.beginPath();
    if (electric) {
      g.ellipse(0, 30, 46, 42, 0, 0, Math.PI * 2);
      g.ellipse(-26, -6, 16, 26, 0.5, 0, Math.PI * 2);
      g.ellipse(24, 0, 14, 22, -0.5, 0, Math.PI * 2);
    } else {
      g.ellipse(0, -8, 36, 32, 0, 0, Math.PI * 2);
      g.ellipse(0, 40, 50, 44, 0, 0, Math.PI * 2);
    }
    g.fill();
    g.fillStyle = electric ? '#f2f2f2' : '#140b05';
    g.beginPath();
    if (electric) g.ellipse(6, 26, 22, 30, 0.3, 0, Math.PI * 2);
    else g.arc(0, 4, 12, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#c9c9c9';
    g.fillRect(-16, 50, 32, 6);
    g.strokeStyle = 'rgba(255,255,255,0.55)';
    g.lineWidth = 1;
    for (let i = -2.5; i <= 2.5; i++) {
      g.beginPath();
      g.moveTo(i * 2.2, -176);
      g.lineTo(i * 2.8, 54);
      g.stroke();
    }
    g.restore();
  };
  const gold = '#d9b04a';
  // Sinistra: chitarre appese, violino e pianoforte a coda
  guitar(80, 200, 0.9, '#c8904f', -0.05);
  guitar(178, 196, 0.9, '#b3122a', 0.04, true);
  g.save();
  g.translate(262, 170);
  g.rotate(0.18);
  g.fillStyle = '#8a3c12';
  g.beginPath();
  g.ellipse(0, -16, 17, 20, 0, 0, Math.PI * 2);
  g.ellipse(0, 22, 21, 24, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#1a0f08';
  g.fillRect(-4, -100, 8, 80);
  g.beginPath();
  g.arc(0, -104, 7, 0, Math.PI * 2);
  g.fill();
  g.restore();
  g.fillStyle = '#0c0c0e';
  g.beginPath();
  g.moveTo(300, 330);
  g.lineTo(300, 300);
  g.quadraticCurveTo(330, 240, 420, 250);
  g.quadraticCurveTo(500, 260, 500, 300);
  g.lineTo(500, 330);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(300, 300);
  g.lineTo(350, 170);
  g.lineTo(368, 178);
  g.lineTo(330, 300);
  g.fill();
  g.fillRect(310, 330, 10, 70);
  g.fillRect(478, 330, 10, 70);
  g.fillStyle = '#f4f1e8';
  g.fillRect(296, 318, 110, 12);
  g.fillStyle = '#0c0c0e';
  for (let i = 0; i < 15; i++) if ([1, 2, 4, 5, 6].includes(i % 7)) g.fillRect(300 + i * 7.3, 318, 4, 7);
  // Destra: batteria, sassofono e tromba
  const ox = 512;
  g.strokeStyle = '#c9ccd1';
  g.lineWidth = 3;
  for (const [sx, top] of [[ox + 70, 210], [ox + 300, 190]]) {
    g.beginPath();
    g.moveTo(sx, 400);
    g.lineTo(sx, top);
    g.stroke();
  }
  g.fillStyle = gold;
  g.beginPath();
  g.ellipse(ox + 70, 210, 62, 9, -0.12, 0, Math.PI * 2);
  g.ellipse(ox + 300, 190, 54, 8, 0.1, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#7a0f1c';
  g.beginPath();
  g.arc(ox + 185, 330, 70, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#efe9dc';
  g.beginPath();
  g.arc(ox + 185, 330, 58, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#7a0f1c';
  g.font = '600 26px "Oswald", "Impact", sans-serif';
  g.fillText('♫', ox + 185, 332);
  g.fillStyle = '#7a0f1c';
  for (const [tx, ty, r] of [[ox + 145, 245, 30], [ox + 225, 248, 32]]) {
    g.fillRect(tx - r, ty, r * 2, 36);
    g.fillStyle = '#efe9dc';
    g.beginPath();
    g.ellipse(tx, ty, r, 8, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#7a0f1c';
  }
  g.fillRect(ox + 262, 300, 62, 96);
  g.fillStyle = '#efe9dc';
  g.beginPath();
  g.ellipse(ox + 293, 300, 31, 8, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = gold;
  g.lineWidth = 16;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(ox + 420, 120);
  g.lineTo(ox + 420, 300);
  g.quadraticCurveTo(ox + 420, 350, ox + 450, 350);
  g.quadraticCurveTo(ox + 480, 350, ox + 480, 310);
  g.stroke();
  g.fillStyle = gold;
  g.beginPath();
  g.moveTo(ox + 466, 312);
  g.lineTo(ox + 494, 312);
  g.lineTo(ox + 506, 280);
  g.lineTo(ox + 454, 280);
  g.closePath();
  g.fill();
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(ox + 420, 122);
  g.quadraticCurveTo(ox + 412, 96, ox + 392, 92);
  g.stroke();
  g.fillStyle = '#f2e3b0';
  for (let i = 0; i < 6; i++) {
    g.beginPath();
    g.arc(ox + 431, 160 + i * 24, 4, 0, Math.PI * 2);
    g.fill();
  }
  g.lineCap = 'butt';
  g.lineWidth = 7;
  g.strokeStyle = gold;
  g.beginPath();
  g.moveTo(ox + 340, 150);
  g.lineTo(ox + 470, 150);
  g.stroke();
  g.fillStyle = gold;
  g.beginPath();
  g.moveTo(ox + 470, 150);
  g.lineTo(ox + 500, 128);
  g.lineTo(ox + 500, 172);
  g.closePath();
  g.fill();
  for (let i = 0; i < 3; i++) g.fillRect(ox + 380 + i * 14, 132, 7, 22);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}


function facadeTextures(style, rng) {
  const W = 512, H = 448;
  const cols = 4, rows = 4;
  const cw = W / cols, rh = H / rows;
  const map = makeCanvas(W, H), emi = makeCanvas(W, H);
  const g = map.getContext('2d'), e = emi.getContext('2d');
  e.fillStyle = '#000';
  e.fillRect(0, 0, W, H);

  if (style === 'glass') {
    g.fillStyle = '#9fb0bf';
    g.fillRect(0, 0, W, H);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const grd = g.createLinearGradient(c * cw, r * rh, c * cw + cw, r * rh + rh);
      grd.addColorStop(0, '#5f7488');
      grd.addColorStop(1, '#3a4b5c');
      g.fillStyle = grd;
      g.fillRect(c * cw + 4, r * rh + 4, cw - 8, rh - 10);
      if (rng() < 0.42) { e.fillStyle = rng() < 0.5 ? '#ffe2a8' : '#cfe3ff'; e.fillRect(c * cw + 4, r * rh + 4, cw - 8, rh - 10); }
    }
  } else if (style === 'concrete') {
    g.fillStyle = '#d9d4ca';
    g.fillRect(0, 0, W, H);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      g.fillStyle = '#b7b1a6';
      g.fillRect(c * cw + 18, r * rh + 18, cw - 36, rh - 30);
      g.fillStyle = '#39424d';
      g.fillRect(c * cw + 24, r * rh + 24, cw - 48, rh - 42);
      g.fillStyle = '#c9c3b8';
      g.fillRect(c * cw + 14, r * rh + rh - 14, cw - 28, 6);
      if (rng() < 0.38) { e.fillStyle = '#ffd590'; e.fillRect(c * cw + 24, r * rh + 24, cw - 48, rh - 42); }
    }
  } else if (style === 'brick') {
    g.fillStyle = '#b9b2a6';
    g.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 10) for (let x = (y / 10) % 2 ? -12 : 0; x < W; x += 24) {
      const v = 160 + Math.floor(rng() * 50);
      g.fillStyle = `rgb(${v},${v - 8},${v - 18})`;
      g.fillRect(x + 1, y + 1, 22, 8);
    }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      g.fillStyle = '#2b2f35';
      g.fillRect(c * cw + 36, r * rh + 30, cw - 72, rh - 52);
      g.fillStyle = '#8d8478';
      g.fillRect(c * cw + 30, r * rh + rh - 24, cw - 60, 6);
      if (rng() < 0.3) { e.fillStyle = '#ffc878'; e.fillRect(c * cw + 36, r * rh + 30, cw - 72, rh - 52); }
      if (rng() < 0.15) { g.fillStyle = 'rgba(40,40,35,0.35)'; g.fillRect(c * cw + rng() * cw, r * rh, 20 + rng() * 40, rh); }
    }
  } else {
    // industriale: lamiera ondulata con finestre a nastro
    g.fillStyle = '#b8bcbf';
    g.fillRect(0, 0, W, H);
    for (let x = 0; x < W; x += 8) { g.fillStyle = x % 16 ? '#a7abaf' : '#c4c8cb'; g.fillRect(x, 0, 4, H); }
    for (let r = 0; r < rows; r++) {
      g.fillStyle = '#3b444d';
      g.fillRect(0, r * rh + 14, W, 26);
      if (rng() < 0.4) { e.fillStyle = '#d8ecff'; e.fillRect(0, r * rh + 14, W, 26); }
    }
  }
  // Roughness map ricavata dal disegno (nessun numero casuale in più: il seed della città non cambia):
  // i vetri delle finestre (zone scure) sono lisci e riflettono il cielo, i muri restano opachi.
  const rough = makeCanvas(W, H);
  const rgc = rough.getContext('2d');
  const src = g.getImageData(0, 0, W, H).data;
  const rimg = rgc.createImageData(W, H);
  const glassCut = style === 'glass' ? 0.5 : 0.3;
  for (let i = 0; i < W * H; i++) {
    const l = (src[i * 4] * 0.299 + src[i * 4 + 1] * 0.587 + src[i * 4 + 2] * 0.114) / 255;
    const r = l < glassCut ? 22 : style === 'industrial' ? 150 : 235;
    rimg.data[i * 4] = rimg.data[i * 4 + 1] = rimg.data[i * 4 + 2] = r;
    rimg.data[i * 4 + 3] = 255;
  }
  rgc.putImageData(rimg, 0, 0);
  const tMap = new THREE.CanvasTexture(map);
  tMap.colorSpace = THREE.SRGBColorSpace;
  const tEmi = new THREE.CanvasTexture(emi);
  tEmi.colorSpace = THREE.SRGBColorSpace;
  const tRough = new THREE.CanvasTexture(rough);
  for (const t of [tMap, tEmi, tRough]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
  }
  return { map: tMap, emissive: tEmi, rough: tRough };
}

function noiseTexture(base, variance, size = 256, repeat = 1, rng = Math.random, lines = false) {
  const c = makeCanvas(size, size);
  const g = c.getContext('2d');
  const col = new THREE.Color(base);
  const img = g.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const n = (rng() - 0.5) * variance;
    img.data[i * 4] = THREE.MathUtils.clamp(col.r * 255 + n, 0, 255);
    img.data[i * 4 + 1] = THREE.MathUtils.clamp(col.g * 255 + n, 0, 255);
    img.data[i * 4 + 2] = THREE.MathUtils.clamp(col.b * 255 + n, 0, 255);
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  if (lines) {
    g.strokeStyle = 'rgba(0,0,0,0.18)';
    g.lineWidth = 2;
    for (let p = 0; p <= size; p += size / 4) {
      g.beginPath(); g.moveTo(p, 0); g.lineTo(p, size); g.stroke();
      g.beginPath(); g.moveTo(0, p); g.lineTo(size, p); g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  return t;
}

/** Normal map tangente ricavata da un'immagine in scala di grigi (altezza = luminosità). */
function normalMapFromCanvas(src, strength = 2) {
  const W = src.width, H = src.height;
  const sg = src.getContext('2d').getImageData(0, 0, W, H).data;
  const out = makeCanvas(W, H);
  const og = out.getContext('2d');
  const img = og.createImageData(W, H);
  const h = (x, y) => sg[(((y + H) % H) * W + ((x + W) % W)) * 4] / 255;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = (h(x + 1, y) - h(x - 1, y)) * strength;
    const dy = (h(x, y + 1) - h(x, y - 1)) * strength;
    const len = Math.hypot(dx, dy, 1);
    const i = (y * W + x) * 4;
    img.data[i] = (-dx / len * 0.5 + 0.5) * 255;
    img.data[i + 1] = (dy / len * 0.5 + 0.5) * 255;
    img.data[i + 2] = (1 / len * 0.5 + 0.5) * 255;
    img.data[i + 3] = 255;
  }
  og.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(out); // dati lineari: nessuno spazio colore sRGB
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/**
 * Asfalto PBR procedurale: colore (graniglia, rattoppi, macchie d'olio), normal map dalla graniglia
 * e roughness map con chiazze più lisce e lucide (usura e umidità) che riflettono il cielo.
 */
function asphaltTextures(rng, repeat) {
  const S = 512;
  const height = makeCanvas(S, S);
  const hg = height.getContext('2d');
  const himg = hg.createImageData(S, S);
  for (let i = 0; i < S * S; i++) {
    const v = 110 + (rng() - 0.5) * 120 + (rng() < 0.04 ? 70 : 0); // graniglia con sassolini
    himg.data[i * 4] = himg.data[i * 4 + 1] = himg.data[i * 4 + 2] = THREE.MathUtils.clamp(v, 0, 255);
    himg.data[i * 4 + 3] = 255;
  }
  hg.putImageData(himg, 0, 0);
  const color = makeCanvas(S, S);
  const cg = color.getContext('2d');
  cg.drawImage(height, 0, 0);
  cg.globalCompositeOperation = 'multiply';
  cg.fillStyle = '#4a4c51';
  cg.fillRect(0, 0, S, S);
  cg.globalCompositeOperation = 'source-over';
  const rough = makeCanvas(S, S);
  const rg = rough.getContext('2d');
  rg.fillStyle = 'rgb(235,235,235)';
  rg.fillRect(0, 0, S, S);
  for (let k = 0; k < 14; k++) {
    // Rattoppi più scuri e lisci
    const x = rng() * S, y = rng() * S, w = 30 + rng() * 90, h = 20 + rng() * 60;
    cg.fillStyle = `rgba(20,20,22,${0.15 + rng() * 0.2})`;
    cg.fillRect(x, y, w, h);
    rg.fillStyle = `rgba(150,150,150,${0.5 + rng() * 0.3})`;
    rg.fillRect(x, y, w, h);
  }
  for (let k = 0; k < 10; k++) {
    // Macchie d'olio / pozzanghere: quasi a specchio
    const x = rng() * S, y = rng() * S, r = 12 + rng() * 40;
    const grd = cg.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, 'rgba(8,8,10,0.45)');
    grd.addColorStop(1, 'rgba(8,8,10,0)');
    cg.fillStyle = grd;
    cg.fillRect(x - r, y - r, r * 2, r * 2);
    const rgr = rg.createRadialGradient(x, y, 0, x, y, r);
    rgr.addColorStop(0, 'rgba(40,40,40,0.95)');
    rgr.addColorStop(1, 'rgba(40,40,40,0)');
    rg.fillStyle = rgr;
    rg.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Crepe sottili
  cg.strokeStyle = 'rgba(10,10,10,0.5)';
  cg.lineWidth = 1.2;
  for (let k = 0; k < 8; k++) {
    let x = rng() * S, y = rng() * S;
    cg.beginPath(); cg.moveTo(x, y);
    for (let s = 0; s < 6; s++) { x += (rng() - 0.5) * 50; y += (rng() - 0.5) * 50; cg.lineTo(x, y); }
    cg.stroke();
  }
  const map = new THREE.CanvasTexture(color);
  map.colorSpace = THREE.SRGBColorSpace;
  const roughnessMap = new THREE.CanvasTexture(rough);
  const normalMap = normalMapFromCanvas(height, 2.2);
  for (const t of [map, roughnessMap, normalMap]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    t.anisotropy = 8;
  }
  return { map, roughnessMap, normalMap };
}

function buildingGeometry(w, h, d) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  const snap = (v) => Math.max(0.25, Math.round(v * 4) / 4);
  for (let face = 0; face < 6; face++) {
    let su, sv;
    if (face === 0 || face === 1) { su = snap(d / TILE_W); sv = h / TILE_H; }
    else if (face === 4 || face === 5) { su = snap(w / TILE_W); sv = h / TILE_H; }
    else { su = w / 10; sv = d / 10; }
    for (let i = 0; i < 4; i++) {
      const idx = face * 4 + i;
      uv.setXY(idx, uv.getX(idx) * su, uv.getY(idx) * sv);
    }
  }
  return geo;
}

/* =====================================================================
   CityWorld
   ===================================================================== */
export class CityWorld {
  /**
   * @param {THREE.Scene} scene
   * @param {CANNON.World} physics
   * @param {{ city: object, familyId: string, seed: number }} opts
   */
  constructor(scene, physics, { city, familyId, seed, surname = '', abroad = false }) {
    this.characterSurname = surname;
    // In viaggio (città diversa da quella natale): albergo al posto di casa, nessun garage, case in vendita con id propri
    this.abroad = !!abroad;
    this.scene = scene;
    this.physics = physics;
    this.city = city;
    this.familyId = familyId;
    this.rng = seededRandom(seed >>> 0);
    // Riviera e fondale solo per le città sul mare (il terreno lo sa prima di essere costruito)
    setTerrainCity(!!(CITY_STYLE[city.id] && CITY_STYLE[city.id].sea));
    this.root = new THREE.Group();
    scene.add(this.root);
    this.collidables = []; // mesh per il raycast della camera
    this.bodies = [];
    this.windowMaterials = [];
    this.doors = [];
    this.doorRings = [];
    this.mapData = { blocks: [], buildings: [], home: null, hospital: null, doors: [] };
    const homeRow = SPAWN_ROW[familyId] ?? 3;
    this.style = CITY_STYLE[city.id] || {};
    this.atms = [];
    this.lampPoints = [];
    this.benches = []; // panchine su cui sedersi, con posti distinti (benches.js, addBench)
    this.benchCount = {};
    this.parkingSpots = [];
    this.dealerSpot = null;
    // Blocchi con edifici speciali. Le righe 0, 2 e 6 non ospitano mai la casa (righe 1, 3, 4, 5).
    this.features = {
      [`${homeRow},${SPAWN_COL}`]: 'home',
      [`${homeRow},2`]: 'market',
      [`${homeRow},4`]: 'bar',
      '2,5': 'hospital',
      '2,1': { south: 'bank', north: 'pharmacy' },
      '2,3': 'church',
      '2,4': 'restaurant',
      '0,3': { south: 'clothing', north: 'police' },
      '6,3': { south: 'garage', north: 'weapons' },
      '6,5': { south: 'pizzeria', north: 'pharmacy' },
    };

    this.staticMaterial = new CANNON.Material('static');
    this.seed = seed >>> 0;
    this.houses = [];
    // Chiese aggiuntive nei quartieri (chiave: riga,colonna nella griglia estesa)
    this.suburbFeatures = { '-2,3': 'cathedral', '8,1': 'chapel', '3,9': 'chapel', '-1,1': 'workshop' };

    this.buildMaterials();
    this.buildGround();
    this.buildBlocks();
    this.buildRoadMarkings();
    this.buildStreetProps();
    this.buildAtms();
    // Espansione: quartieri residenziali, campagna collinare, lago e montagne (generatore separato:
    // il centro città resta identico a prima, quindi i salvataggi esistenti restano validi)
    this.buildSuburbs();
    this.buildTerrain();
    this.buildBounds();
    this.buildSky();
    // Monumento tipico in una piazza dedicata (solido), sfondo naturale oltre il confine.
    // Tutto ciò che segue non usa il generatore della città: disposizione e salvataggi restano identici.
    this.buildPlaza();
    if (this.abroad) this.convertHomeToHotel();
    else this.buildHomeGarage();
    this.buildTraffic();
    this.buildBarber();
    this.buildShopFront('helmets', 45);
    // Scuola di danza e laboratorio musicale in centro, Cittadella dello Sport a sud (nessun uso del generatore della città)
    this.buildShopFront('dance', 55);
    this.buildShopFront('music', 70);
    this.buildSportsPark();
    // Pasticceria, fiorista e tabacchino in centro; cimitero a est; riviera e (a Napoli) Cappella Sansevero e murales
    this.buildShopFront('pastry', 80);
    this.buildShopFront('florist', 92);
    this.buildShopFront('tobacco', 104);
    const tools = { signTexture, makeCanvas, asphaltTextures, seededRandom, terrainHeight };
    this.tools = tools;
    // Rotatorie con l'opera al centro al posto di cinque semafori (nessun uso del generatore della città)
    this.roundabouts = buildRoundabouts(this, tools, ROUNDABOUT_SPOTS);
    this.spots = []; // punti d'interazione all'aperto ([E]): street food, stazione, autodromo…
    this.cemetery = buildCemetery(this, tools);
    this.riviera = seaCity ? buildRiviera(this, tools) : null;
    if (this.city.id === 'napoli') {
      this.buildShopFront('sansevero', 116);
      this.mural = buildMaradonaQuarter(this, tools);
    }
    // Rivenditori di moto/Vespe e di bici/monopattini (dopo tutti gli altri negozi: le loro porte non si spostano)
    this.buildShopFront('motodealer', 60);
    this.buildShopFront('bikeshop', 40);
    // Poste Italiane: qui si pagano le multe (post.js)
    this.buildShopFront('post', 50);
    // Facciate a più piani dei tre rivenditori (vetrate, solai, insegne): nessun generatore casuale
    this.buildDealerFacades();
    // Street food: furgoncini in piazza, fuori dallo stadio e sul lungomare (stazione e autodromo li aggiungono i loro piazzali)
    this.buildStreetFood();
    // Stazione ferroviaria a ovest (generatore separato: la città e i salvataggi non cambiano)
    this.sites = this.sites || []; // la piazza ha già il suo (plazaGreen)
    this.taxiRanks = []; // parcheggi taxi: { S, fleet, ids } (taxi.js)
    this.rentalDesks = []; // autonoleggi con i veicoli esposti (rentals.js)
    this.station = buildStation(this, tools);
    this.stationDistrict = { ...DISTRICTS.station, name: this.station.name };
    // Autodromo a nord-est (F1 e MotoGP): generatore separato, la città e i salvataggi non cambiano
    this.circuit = buildCircuit(this, tools);
    this.circuitDistrict = { ...DISTRICTS.circuit, name: this.circuit.name };
    // Due distributori di benzina appena fuori dalla circonvallazione (est e ovest), senza usare il generatore
    this.fuel = buildFuelStations(this, tools);
    // Motorizzazione Civile con il piazzale d'esame, appena fuori dalla circonvallazione est (senza generatore)
    this.dmv = buildDmvSite(this, { ...tools, buildingTypes: BUILDING_TYPES });
    // Aeroporto multipiano a sud-ovest e Centro Civico (Comune e Agenzia Assicurativa) a nord-ovest: edifici veri senza
    // porte di caricamento (bigbuild.js), costruiti dopo la città con generatori propri
    this.airport = buildAirport(this, tools);
    this.airportDistrict = { ...DISTRICTS.airport, name: this.airport.name };
    this.civic = buildCivicCenter(this, tools);
    this.civicDistrict = { ...DISTRICTS.civic };
    // Monumenti sacri visitabili: facciata, biglietteria e portale (porta 'basilica'), solo nelle città di BASILICAS
    this.basilicaGate = buildBasilicaGate(this, PLAZA);
    // Divieti di sosta e autovelox (roadrules.js): dopo porte e auto in sosta, con un generatore proprio
    this.roadrules = buildRoadRules(this, { spots: ROUNDABOUT_SPOTS });
    this.pickDealerSpots();
    this.buildSacredSites();
    // Case degli amici (multiplayer): facciate calcolate ora, a città finita; le porte nascono quando un amico ne riceve una
    this.guestHomes = [];
    this.guestHomeSpots();
  }

  /* ---------- Chiese decorate, alberi, fontane, Madonna e crocifisso in città ---------- */
  /**
   * Aggiunte dopo la città (generatore separato dal seme: la disposizione della città e i salvataggi non cambiano):
   * portali, contrafforti, vetrate e alberi attorno a chiese e cattedrali; alberi lungo il viale della piazza;
   * due fontane (piazza e parco alberato); una statua della Madonna illuminata e un crocifisso in due punti diversi.
   */
  buildSacredSites() {
    const rng = seededRandom((this.seed ^ 0x5acced) >>> 0);
    this.fountains = [];
    this.shrines = [];
    this.extraTrees = [];
    this.night = 0;
    for (const c of this.churchSpots || []) {
      buildCityChurch(this, c);
      for (const sx of [-1, 1]) this.extraTrees.push([c.cx + sx * (c.w / 2 + 4.6), c.bz - (c.nz * c.d) / 3]); // solo sul retro: davanti l'ingresso resta libero
    }
    // Il viale che porta alla Piazza del Monumento non ha alberi: coprivano l'entrata dei monumenti
    const P = this.mapData.plaza || PLAZA;
    // Fontana 1: in piazza (quadrante libero lontano dal monumento e dalle aiuole del bordo)
    if (P) this.addFountain(P.x - 52, P.z + 46, 3.4);
    // Fontana 2: nel parco alberato più vicino al centro (posizione lontana da alberi e panchine)
    const parks = this.mapData.blocks.filter((b) => b.park).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
    const park = parks[0];
    let parkSpot = null;
    if (park) {
      parkSpot = this.freeSpotIn(park.x, park.z, BLOCK / 2 - 7, 4.6);
      if (parkSpot) this.addFountain(parkSpot.x, parkSpot.z, 3.0);
    } else {
      // Nessun parco in questa città: un giardino con fontana nella seconda metà della piazza
      if (P) this.addFountain(P.x + 52, P.z + 46, 3.0);
    }
    // Candidati per Madonna e crocifisso: collina, parco (giardino/giochi), angolo della piazza, viale alberato
    const cands = [];
    const hill = this.findHillTop();
    if (hill) cands.push({ ...hill, where: 'collina' });
    for (const pk of parks.slice(0, 3)) {
      const s = this.freeSpotIn(pk.x, pk.z, BLOCK / 2 - 6, 2.6, parkSpot);
      if (s) cands.push({ ...s, y: SIDEWALK_H, where: 'parco' });
    }
    if (P) {
      cands.push({ x: P.x + 52, z: P.z - 50, y: 0, where: 'piazza' });
      cands.push({ x: P.x - 52, z: P.z - 50, y: 0, where: 'piazza' });
      cands.push({ x: P.x + ROAD / 2 + 6, z: -URBAN_HALF - 30, y: this.getHeight(P.x + ROAD / 2 + 6, -URBAN_HALF - 30), where: 'viale' });
    }
    if (cands.length >= 2) {
      const i = Math.floor(rng() * cands.length);
      let j = Math.floor(rng() * (cands.length - 1));
      if (j >= i) j++;
      // Due luoghi di tipo diverso quando possibile
      if (cands[j].where === cands[i].where) {
        const other = cands.findIndex((c, k) => k !== i && c.where !== cands[i].where);
        if (other >= 0) j = other;
      }
      this.addShrine('madonna', cands[i]);
      this.addShrine('crucifix', cands[j]);
    }
    this.buildExtraTrees();
  }

  /* ---------- Street food ---------- */
  /** Furgoncino con il menù tipico della città: interazione [E] e icona sulla mappa. */
  addFoodTruck(x, z, facing, place) {
    const t = buildFoodTruck(this, { x, z, facing, cityId: this.city.id, place });
    this.foodTrucks = this.foodTrucks || [];
    this.foodTrucks.push(t);
    this.spots.push({ kind: 'food', x: t.x, z: t.z, r: 2.3, truck: t });
    this.mapData.landmarks = this.mapData.landmarks || [];
    this.mapData.landmarks.push({ x, z, type: 'food', name: `Street food · ${t.name}` });
    return t;
  }

  buildStreetFood() {
    this.foodTrucks = this.foodTrucks || [];
    const P = PLAZA, S = SPORTS_PARK;
    // Piazza del Monumento: lato est del viale d'ingresso, bancone verso ovest
    this.addFoodTruck(P.x + 36, P.z + 60, -Math.PI / 2, 'piazza');
    // Fuori dallo stadio: tra l'ingresso dello stadio e il Centro Polisportivo
    this.addFoodTruck(S.x - 26, S.z - S.hz + 30, -Math.PI / 2, 'stadio');
    // Lungomare (solo città sul mare): sul lato a monte della strada, bancone verso il mare
    if (this.riviera) this.addFoodTruck((RIVIERA.x0 + RIVIERA.x1) / 2 + 70, RIVIERA.roadZ - ROAD / 2 - 4.5, 0, 'lungomare');
  }

  /** Punto libero (lontano da alberi, panchine e da un punto da evitare) dentro un quadrato attorno a (cx, cz). */
  freeSpotIn(cx, cz, half, clearance, avoid = null) {
    let best = null, bestScore = -1;
    for (let gx = -half; gx <= half; gx += 2) {
      for (let gz = -half; gz <= half; gz += 2) {
        const x = cx + gx, z = cz + gz;
        let dmin = Infinity;
        for (const [tx, tz] of this.treeSpots) dmin = Math.min(dmin, Math.hypot(tx - x, tz - z));
        for (const [bx, bz] of this.benchSpots) dmin = Math.min(dmin, Math.hypot(bx - x, bz - z) - 1);
        if (avoid) dmin = Math.min(dmin, Math.hypot(avoid.x - x, avoid.z - z) - 5);
        if (dmin > bestScore) { bestScore = dmin; best = { x, z }; }
      }
    }
    return bestScore >= clearance ? best : null;
  }

  /** Cima di una collina in campagna, non troppo lontana dalla città (raggiungibile a piedi). */
  findHillTop() {
    let best = null;
    const P = PLAZA;
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 24) {
      for (let r = URBAN_HALF + 40; r < URBAN_HALF + 170; r += 10) {
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        // Niente piazza, lago né strada d'accesso alla piazza
        if (Math.abs(x - P.x) < P.half + 14 && z < -URBAN_HALF + 10) continue;
        if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 18) continue;
        if (Math.max(Math.abs(x), Math.abs(z)) > PLAY_EDGE - 20) continue;
        const y = this.getHeight(x, z);
        if (!best || y > best.y) best = { x, z, y };
      }
    }
    return best && best.y > 3 ? best : null;
  }

  addFountain(x, z, radius) {
    const f = makeFountain(radius);
    const y = this.getHeight(x, z) > 0.5 ? this.getHeight(x, z) : (Math.abs(x) < URBAN_HALF && Math.abs(z) < URBAN_HALF ? SIDEWALK_H : 0);
    f.group.position.set(x, y, z);
    this.root.add(f.group);
    // Collider: vasca (cilindro approssimato con due box incrociati) e colonna
    const r = f.radius;
    this.addStaticBox(x, y + 0.4, z, r, 0.4, r * 0.72);
    this.addStaticBox(x, y + 0.4, z, r * 0.72, 0.4, r);
    this.fountains.push({ x, z, r, f });
    (this.mapData.landmarks || (this.mapData.landmarks = [])).push({ x, z, type: 'fountain', name: 'Fontana' });
  }

  addShrine(kind, spot) {
    const s = makeShrine(kind);
    const y = spot.y ?? this.getHeight(spot.x, spot.z);
    s.group.position.set(spot.x, y, spot.z);
    // Rivolta verso il centro della città
    s.group.rotation.y = Math.atan2(-spot.x, -spot.z);
    this.root.add(s.group);
    this.addStaticBox(spot.x, y + 0.9, spot.z, 0.75, 0.9, 0.75);
    const nx = Math.sin(s.group.rotation.y), nz = Math.cos(s.group.rotation.y);
    this.shrines.push({ kind, x: spot.x, z: spot.z, y, px: spot.x + nx * 1.9, pz: spot.z + nz * 1.9, facing: s.group.rotation.y + Math.PI, where: spot.where, s });
    (this.mapData.landmarks || (this.mapData.landmarks = [])).push({ x: spot.x, z: spot.z, type: kind === 'madonna' ? 'madonna' : 'crucifix', name: kind === 'madonna' ? 'Statua della Madonna' : 'Crocifisso' });
  }

  /** Portale con colonne e timpano, gradini, contrafforti, vetrate laterali, aiuole e alberi attorno alla chiesa. */
  /** Un albero in questo punto coprirebbe l'ingresso di una chiesa (la fascia davanti alla facciata, fin oltre la strada)? */
  hidesEntrance(x, z) {
    return (this.churchSpots || []).some((c) => {
      const front = (z - (c.bz + (c.nz * c.d) / 2)) * c.nz;
      return Math.abs(x - c.cx) < c.w / 2 + 4 && front > -3 && front < 26;
    });
  }

  /** Alberi aggiunti sul retro delle chiese: istanziati, con collider sottile sul tronco. */
  buildExtraTrees() {
    const spots = this.extraTrees.filter(([x, z]) => !this.doors.some((dd) => Math.hypot(dd.x - x, dd.z - z) < 4));
    if (!spots.length) return;
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.26, 3.2, 7);
    trunkGeo.translate(0, 1.6, 0);
    const crownGeo = new THREE.IcosahedronGeometry(2.0, 1);
    crownGeo.translate(0, 4.4, 0);
    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x5a3f2c, roughness: 1 }), spots.length);
    const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ color: 0x4d7a3a, roughness: 1, flatShading: true }), spots.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), col = new THREE.Color();
    const yAxis = new THREE.Vector3(0, 1, 0);
    spots.forEach(([x, z], i) => {
      const inCity = Math.abs(x) < URBAN_HALF && Math.abs(z) < URBAN_HALF;
      const y = inCity ? SIDEWALK_H : this.getHeight(x, z);
      const sc = 0.85 + ((i * 37) % 10) / 25;
      p.set(x, y, z);
      q.setFromAxisAngle(yAxis, i * 1.3);
      m4.compose(p, q, new THREE.Vector3(sc, sc, sc));
      trunks.setMatrixAt(i, m4);
      crowns.setMatrixAt(i, m4);
      crowns.setColorAt(i, col.setHSL(0.26 + ((i * 13) % 7) / 100, 0.45, 0.3 + ((i * 7) % 9) / 100));
      this.addStaticBox(x, y + 1.5, z, 0.3, 1.5, 0.3);
    });
    trunks.castShadow = crowns.castShadow = true;
    crowns.receiveShadow = true;
    this.root.add(trunks, crowns);
  }

  /**
   * Salone di bellezza: porta e insegna sulla facciata di un palazzo del centro che dà sul marciapiede
   * (scelto in modo deterministico, il più vicino a casa, senza usare il generatore della città).
   */
  buildBarber() {
    this.buildShopFront('barber', 30);
  }

  /**
   * Negozio su una facciata esistente del centro (deterministico, senza generatore): il palazzo più vicino
   * a casa oltre minDist metri, lontano dalle altre porte e dai bancomat. La porta va in coda all'elenco.
   */
  buildShopFront(type, minDist, wide = false) {
    const home = this.mapData.home || this.homeAnchor || { x: 0, z: 0 };
    let best = null, bestD = Infinity;
    for (const b of this.mapData.buildings) {
      if (b.district !== 'middle' && b.district !== 'rich' && b.district !== 'worker' && !(wide && b.district === 'poor')) continue;
      if (b.w < 9 || b.d < 8) continue;
      const row = Math.floor((b.z + HALF) / CELL);
      const col = Math.floor((b.x + HALF) / CELL);
      if (row < 0 || row >= GRID || col < 0 || col >= GRID) continue;
      const edge = -HALF + row * CELL + CELL / 2 + BLOCK / 2;
      const face = b.z + b.d / 2;
      if (edge - face < 1 || edge - face > 7.5) continue; // facciata sul marciapiede sud
      if (this.doors.some((d) => Math.hypot(d.x - b.x, d.z - face) < (wide ? 10 : 14))) continue;
      if (this.atms.some((a) => Math.hypot(a.mx - b.x, a.mz - face) < 4)) continue;
      // Napoli: niente negozi sulla facciata del murales (vale solo per i negozi aggiunti dopo il murales)
      if (this.mural && Math.hypot(this.mural.x - b.x, this.mural.z - 2.6 - face) < 16) continue;
      const dd = Math.hypot(b.x - home.x, face - home.z);
      if (dd > minDist && dd < bestD) { bestD = dd; best = { x: b.x, face, w: b.w, edge }; }
    }
    if (!best) return type === 'post' && !wide ? this.buildShopFront(type, 0, true) : null; // le Poste devono esserci in ogni città: si cerca anche più in là
    const door = this.addDoor(type, best.x, best.face, BUILDING_TYPES[type], 1.8, 1);
    if (type === 'music') this.decorateMusicFront(best.x, best.face, best.w);
    if (type === 'post') dressPostFront(this, best.x, best.face, best.w, SIDEWALK_H);
    // Punto sulla strada davanti all'ingresso (veicoli consegnati dai rivenditori quando il garage è pieno o lontano)
    door.spot = { x: best.x + 4, z: best.edge + 2.8, heading: Math.PI / 2 };
    return door;
  }

  /**
   * Multiplayer: facciate per le case degli amici nati in questa città (una per ospite, MP_HOME_SLOTS in tutto), le più
   * vicine a casa oltre 24 m e lontane da porte, bancomat, edicole e furgoncini. Calcolate una volta sola, a città finita
   * e senza generatore: host e ospiti, che costruiscono la stessa città, trovano le stesse case.
   */
  guestHomeSpots() {
    if (this._guestSpots) return this._guestSpots;
    const home = this.mapData.home || this.homeAnchor || { x: 0, z: 0 };
    const far = (x, z, list, r, kx = 'x', kz = 'z') => !(list || []).some((o) => Math.hypot(o[kx] - x, o[kz] - z) < r);
    const cands = [];
    for (const b of this.mapData.buildings) {
      if (!['rich', 'middle', 'worker', 'poor'].includes(b.district)) continue;
      if (b.w < 8 || b.d < 7) continue;
      const row = Math.floor((b.z + HALF) / CELL);
      const col = Math.floor((b.x + HALF) / CELL);
      if (row < 0 || row >= GRID || col < 0 || col >= GRID) continue;
      const edge = -HALF + row * CELL + CELL / 2 + BLOCK / 2;
      const face = b.z + b.d / 2;
      if (edge - face < 1 || edge - face > 7.5) continue; // facciata sul marciapiede sud
      if (!far(b.x, face, this.doors, 14) || !far(b.x, face, this.atms, 4, 'mx', 'mz')) continue;
      if (!far(b.x, face + 2, this.shrines, 6, 'px', 'pz') || !far(b.x, face + 2, this.spots, 8)) continue;
      if (!far(b.x, face, this.dealerSpots, 10)) continue;
      if (this.mural && Math.hypot(this.mural.x - b.x, this.mural.z - 2.6 - face) < 16) continue;
      const dd = Math.hypot(b.x - home.x, face - home.z);
      if (dd < 24) continue;
      cands.push({ x: b.x, face, dd });
    }
    cands.sort((a, b) => a.dd - b.dd || a.x - b.x || a.face - b.face);
    const spots = [];
    for (const c of cands) {
      if (spots.some((s) => Math.hypot(s.x - c.x, s.face - c.face) < 14)) continue;
      spots.push(c);
      if (spots.length >= MP_HOME_SLOTS) break;
    }
    this._guestSpots = spots;
    return spots;
  }

  /**
   * Casa dell'amico nella casella slot (info = { owner, name, familyId } oppure null se libera). La porta nasce la prima
   * volta che serve; una casa libera resta una porta chiusa, senza anello e senza icona sulla mappa.
   * Ritorna true se qualcosa è cambiato (la minimappa va ridisegnata).
   */
  setGuestHome(slot, info) {
    const spot = this.guestHomeSpots()[slot];
    if (!spot) return false;
    let door = this.guestHomes[slot];
    if (!door) {
      if (!info) return false;
      door = this.addDoor('mphome', spot.x, spot.face, BUILDING_TYPES.mphome, 1.8, 1);
      door.slot = slot;
      door.ring = this.doorRings[this.doorRings.length - 1];
      door.active = false;
      door.key = '';
      this.guestHomes[slot] = door;
    }
    const key = info ? `${info.owner}|${info.name}|${info.familyId}|${info.mine ? 1 : 0}` : '';
    if (door.key === key) return false;
    door.key = key;
    door.active = !!info;
    door.mine = !!(info && info.mine); // la tua casa (sei ospite nella tua città natale)
    door.owner = info ? info.owner : null;
    door.ownerName = info ? info.name : '';
    door.familyId = (info && info.familyId) || 'middle';
    door.name = !info ? BUILDING_TYPES.mphome.name : door.mine ? BUILDING_TYPES.home.name : `Casa di ${info.name}`;
    door.icon = door.mine ? 'home' : 'mphome';
    door.ring.visible = !!info;
    return true;
  }

  /**
   * Punto libero vicino a (x, z): se cade dentro un palazzo della città viene spinto fuori dal lato più vicino
   * (un amico con un altro seme ha palazzi diversi nello stesso isolato). null se non si trova.
   */
  freeGroundPoint(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    let px = x, pz = z;
    for (let i = 0; i < 5; i++) {
      const b = this.mapData.buildings.find((o) => Math.abs(px - o.x) < o.w / 2 + 0.5 && Math.abs(pz - o.z) < o.d / 2 + 0.5);
      if (!b) return { x: px, z: pz };
      const dx = px - b.x, dz = pz - b.z;
      if (b.w / 2 - Math.abs(dx) < b.d / 2 - Math.abs(dz)) px = b.x + (dx < 0 ? -1 : 1) * (b.w / 2 + 1.2);
      else pz = b.z + (dz < 0 ? -1 : 1) * (b.d / 2 + 1.2);
    }
    return null;
  }

  /**
   * Facciate dei rivenditori a più piani (interni in showroom.js), dopo la città e senza generatore casuale.
   * Il Concessionario Auto (capannone alto 8 m) sale a tre piani con un volume superiore dotato di collider;
   * Moto & Vespe e Bici & Monopattini, ricavati in palazzi esistenti, ricevono vetrine al piano terra e una
   * fascia vetrata alta quanto i piani espositivi. Solai a vista, montanti d'alluminio e insegna del salone;
   * di notte le vetrate si accendono con le altre finestre (windowMaterials).
   */
  buildDealerFacades() {
    const FL = 4.5; // altezza di un piano (come in showroom.js)
    const B = new Batch();
    const glass = new THREE.MeshStandardMaterial({ color: 0x182430, emissive: 0x7f9bb4, emissiveIntensity: 0, roughness: 0.06, metalness: 0.6 }); // di notte: luce del salone attraverso il vetro fumé
    this.windowMaterials.push(glass);
    const alu = new THREE.MeshStandardMaterial({ color: 0xc3cad1, metalness: 0.8, roughness: 0.3 });
    const clad = new THREE.MeshStandardMaterial({ color: 0x2b323b, metalness: 0.3, roughness: 0.6 });
    const DEALERS = {
      garage: { floors: 3, title: 'PARADISE MOTORS', color: '#8fd0ff', bg: 'rgba(10,20,32,0.95)' },
      motodealer: { floors: 3, title: 'PARADISE MOTO', color: '#ffb347', bg: 'rgba(30,16,6,0.95)' },
      bikeshop: { floors: 2, title: 'PARADISE BIKE', color: '#7dff9a', bg: 'rgba(8,30,16,0.95)' },
    };
    for (const [type, D] of Object.entries(DEALERS)) {
      const door = this.doors.find((d) => d.type === type);
      if (!door) continue;
      const nz = door.nz < 0 ? -1 : 1;
      const cx = door.x, fz = door.z;
      const y0 = SIDEWALK_H;
      // Palazzo che ospita il salone (stessa x della porta, facciata sulla porta): misure e altezza del suo volume
      const info = this.mapData.buildings.find((b) => Math.abs(b.x - cx) < 0.05 && Math.abs(b.z + nz * b.d / 2 - fz) < 0.2);
      const host = info ? this.collidables.find((m) => m.isMesh && Math.abs(m.position.x - info.x) < 0.01 && Math.abs(m.position.z - info.z) < 0.01) : null;
      const hb = host ? (host.position.y - y0) * 2 : FL * D.floors;
      const bw = info ? info.w : 12, bd = info ? info.d : 10;
      let top = FL * D.floors + 0.3; // sommità della vetrata
      if (type === 'garage') {
        // Volume dei piani superiori sopra il capannone, con il suo corpo statico
        const hUp = top + 0.5 - hb;
        if (hUp > 0.2) {
          B.box(clad, bw, hUp, bd, cx, y0 + hb + hUp / 2, fz - nz * bd / 2);
          this.addStaticBox(cx, y0 + hb + hUp / 2, fz - nz * bd / 2, bw / 2, hUp / 2, bd / 2);
          const capMesh = new THREE.Mesh(new THREE.BoxGeometry(bw, hUp, bd));
          capMesh.position.set(cx, y0 + hb + hUp / 2, fz - nz * bd / 2);
          capMesh.visible = false;
          capMesh.updateMatrixWorld(true);
          this.collidables.push(capMesh); // la telecamera non entra nel volume
        }
      } else top = Math.min(top, hb - 0.4);
      const zf = fz + nz * 0.05; // davanti alla facciata
      const half = type === 'garage' ? bw / 2 - 0.5 : Math.min(4.2, bw / 2 - 0.6);
      // Vetrate dei piani espositivi (dal primo piano alla cima) con solai a vista e montanti
      const g0 = FL + 0.55;
      if (top > g0 + 1) {
        B.box(glass, half * 2, top - g0, 0.06, cx, y0 + (g0 + top) / 2, zf);
        // Solai sottili e appena davanti al vetro: l'insegna della porta (a 12 cm dal muro) resta sempre davanti
        for (let f = 1; f < D.floors && f * FL < top; f++) B.box(clad, half * 2 + 0.3, 0.5, 0.1, cx, y0 + f * FL + 0.3, zf + nz * 0.01);
        B.box(clad, half * 2 + 0.3, 0.4, 0.1, cx, y0 + top + 0.2, zf + nz * 0.01);
        const n = Math.max(2, Math.round((half * 2) / 2.2));
        for (let i = 0; i <= n; i++) B.box(alu, 0.09, top - g0, 0.12, cx - half + (i * half * 2) / n, y0 + (g0 + top) / 2, zf + nz * 0.06);
      }
      // Vetrine del piano terra ai lati dell'ingresso (il Concessionario ha la serranda sulla sinistra)
      const gap = (type === 'garage' ? 1.3 : 0.9) + 0.95; // metà porta + stipite + lampada
      const shop = [[gap, half]];
      if (type !== 'garage') shop.push([-half, -gap]);
      for (const [a, b] of shop) {
        if (b - a < 1.2) continue;
        B.box(glass, b - a, 2.9, 0.06, cx + (a + b) / 2, y0 + 1.75, zf);
        B.box(alu, b - a + 0.16, 0.12, 0.12, cx + (a + b) / 2, y0 + 3.26, zf + nz * 0.04);
      }
      // Insegna del salone sull'ultimo piano espositivo
      const sw = Math.min(10, half * 2 - 1);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(sw, sw / 4), new THREE.MeshBasicMaterial({ map: signTexture(D.title, D.color, D.bg), toneMapped: false }));
      sign.position.set(cx, y0 + Math.max(g0 + sw / 8 + 0.2, top - sw / 8 - 0.5), zf + nz * 0.1);
      if (nz < 0) sign.rotation.y = Math.PI;
      this.root.add(sign);
    }
    B.build(this.root, true);
  }

  /**
   * Facciata del Laboratorio Musicale: due vetrine illuminate con gli strumenti (pianoforte, chitarre, violino,
   * batteria, sassofono, tromba), insegna a bandiera «♫ MUSICA» e locandine. Solo dettagli piatti sul muro
   * (nessun collider, nessun generatore casuale).
   */
  decorateMusicFront(x, face, bw) {
    const y0 = SIDEWALK_H;
    const ww = Math.min(2.6, bw / 2 - 2.6);
    const group = new THREE.Group();
    const frame = new THREE.MeshStandardMaterial({ color: 0x1b1d21, roughness: 0.4, metalness: 0.6 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.3, metalness: 0.9 });
    const box = (m, w, h, d, px, py, pz) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(px, py, pz);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    };
    if (ww >= 1.2) {
      const base = musicWindowTexture();
      const glass = new THREE.MeshPhysicalMaterial({ color: 0xcfe2ee, roughness: 0.04, metalness: 0, ior: 1.5, transparent: true, opacity: 0.16, depthWrite: false });
      const wh = 2.0, cy = y0 + 0.6 + wh / 2;
      [-1, 1].forEach((s, k) => {
        const cx = x + s * (2.25 + ww / 2);
        const tex = base.clone();
        tex.repeat.set(0.5, 1);
        tex.offset.set(k * 0.5, 0);
        tex.needsUpdate = true;
        const back = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.45, roughness: 0.85 }));
        back.position.set(cx, cy, face + 0.04);
        group.add(back);
        const gl = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), glass);
        gl.position.set(cx, cy, face + 0.1);
        gl.renderOrder = 1;
        group.add(gl);
        box(frame, ww + 0.16, 0.08, 0.14, cx, cy + wh / 2 + 0.04, face + 0.07);
        box(frame, ww + 0.16, 0.08, 0.14, cx, cy - wh / 2 - 0.04, face + 0.07);
        for (const e of [-1, 1]) box(frame, 0.08, wh, 0.14, cx + e * (ww / 2 + 0.04), cy, face + 0.07);
        box(brass, ww + 0.24, 0.05, 0.2, cx, cy - wh / 2 - 0.105, face + 0.1);
        box(frame, ww + 0.16, 0.5, 0.06, cx, y0 + 0.3, face + 0.03);
      });
    }
    // Insegna a bandiera a due facce, oltre l'insegna principale
    const bladeTex = makeSignCanvas(`♫ ${tr('MUSICA')}`, '#ffd27a', 'rgba(20,14,8,0.96)', 512, 256);
    const bladeMat = new THREE.MeshBasicMaterial({ map: bladeTex, toneMapped: false });
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.56, 1.12), [bladeMat, bladeMat, frame, frame, frame, frame]);
    blade.position.set(x + 2.95, y0 + 3.75, face + 0.72);
    group.add(blade);
    box(brass, 0.04, 0.04, 1.3, x + 2.95, y0 + 4.06, face + 0.65);
    box(brass, 0.18, 0.18, 0.04, x + 2.95, y0 + 4.06, face + 0.02);
    // Locandine ai lati della porta
    const poster = (title, sub, bg, accent, glyph, px, py) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.84), new THREE.MeshStandardMaterial({ map: posterTexture(title, sub, bg, accent, glyph), roughness: 0.75 }));
      m.position.set(px, py, face + 0.03);
      group.add(m);
      box(frame, 0.66, 0.9, 0.02, px, py, face + 0.015);
    };
    poster('SERATA JAZZ', 'ogni venerdì', ['#1b2a4a', '#0b1020'], '#ffd27a', '♫', x - 1.65, y0 + 1.55);
    poster('OPEN MIC', 'sabato sera', ['#103a33', '#06140f'], '#7fffd4', '♩', x + 1.65, y0 + 1.45);
    this.root.add(group);
  }

  /** Spacciatori: angoli appartati dei marciapiedi in periferia e zona industriale (nessuna icona sulla mappa). */
  pickDealerSpots() {
    const spots = [];
    for (const [r, c] of [[5, 0], [6, 2], [4, 6], [5, 2]]) {
      if (this.features[`${r},${c}`]) continue;
      const cx = -HALF + c * CELL + CELL / 2, cz = -HALF + r * CELL + CELL / 2;
      // Più nascosti: addossati al muro del palazzo (a mezzo metro), coperti verso la strada da un cassonetto
      spots.push({ x: cx + BLOCK / 2 - 3.5, z: cz - 7.5, facing: -Math.PI / 2 });
    }
    this.dealerSpots = spots.slice(0, 3);
    const binMat = new THREE.MeshStandardMaterial({ color: 0x2f4a32, roughness: 0.7, metalness: 0.3 });
    const lidMat = new THREE.MeshStandardMaterial({ color: 0x1d2a1e, roughness: 0.6, metalness: 0.2 });
    for (const s of this.dealerSpots) {
      const bx = s.x + 1.6, bz = s.z - 0.6;
      const bin = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.3, 1.9), binMat);
      bin.position.set(bx, SIDEWALK_H + 0.65, bz);
      bin.castShadow = bin.receiveShadow = true;
      const lid = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.08, 1.98), lidMat);
      lid.position.set(bx, SIDEWALK_H + 1.34, bz);
      this.root.add(bin, lid);
      this.addStaticBox(bx, SIDEWALK_H + 0.65, bz, 0.5, 0.65, 0.95);
    }
  }

  /* ---------- Cittadella dello Sport: Stadio e Centro Polisportivo ---------- */
  buildSportsPark() {
    const S = SPORTS_PARK;
    const stadium = stadiumFor(this.city.id);
    // Piazzale in cemento a lastre
    const c = makeCanvas(512, 512);
    const g = c.getContext('2d');
    g.fillStyle = '#b4b1a9';
    g.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 64) for (let x = 0; x < 512; x += 64) {
      const k = 0.92 + ((x * 3 + y * 7) % 13) / 100;
      g.fillStyle = `rgb(${Math.round(186 * k)},${Math.round(182 * k)},${Math.round(172 * k)})`;
      g.fillRect(x + 2, y + 2, 60, 60);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(S.hx / 10, S.hz / 10);
    tex.anisotropy = 8;
    const paving = new THREE.Mesh(new THREE.PlaneGeometry(S.hx * 2, S.hz * 2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }));
    paving.rotation.x = -Math.PI / 2;
    paving.position.set(S.x, 0.04, S.z);
    paving.receiveShadow = true;
    this.root.add(paving);
    // Strada d'accesso dalla città
    const z0 = URBAN_HALF - 2, z1 = S.z - S.hz + 1;
    const roadTex = asphaltTextures(seededRandom((this.seed ^ 0x5b0a7) >>> 0), 4);
    const road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD, z1 - z0), new THREE.MeshStandardMaterial({ map: roadTex.map, normalMap: roadTex.normalMap, roughnessMap: roadTex.roughnessMap, roughness: 1 }));
    road.rotation.x = -Math.PI / 2;
    road.position.set(S.x, 0.035, (z0 + z1) / 2);
    road.receiveShadow = true;
    this.root.add(road);
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.5, metalness: 0.6 });

    /* --- Stadio: catino ellittico con facciata a lamelle e fascia LED nei colori della squadra (accesa di notte),
       copertura con travature e anello LED, torri faro a traliccio con griglia di lampade --- */
    const SX = S.x - 52, SZ = S.z + 10, A = 46, B = 34, H = 20;
    const team = stadium.teams[0];
    const lumOf = (c) => (((c >> 16) & 255) * 0.299 + ((c >> 8) & 255) * 0.587 + (c & 255) * 0.114) / 255;
    const hexOf = (c) => `#${(c >>> 0).toString(16).padStart(6, '0')}`;
    const ledCol = lumOf(team.c1) < 0.15 ? team.c2 : team.c1;
    const m4 = new THREE.Matrix4();
    const fc = makeCanvas(512, 256);
    const fg = fc.getContext('2d');
    fg.fillStyle = '#d9dcdf'; fg.fillRect(0, 0, 512, 256);
    fg.fillStyle = hexOf(ledCol); fg.fillRect(0, 12, 512, 26);
    fg.fillStyle = '#2b3a55'; fg.fillRect(0, 70, 512, 50); fg.fillRect(0, 170, 512, 40);
    fg.fillStyle = 'rgba(255,255,255,0.16)';
    for (let x = 0; x < 512; x += 16) { fg.fillRect(x, 70, 2, 50); fg.fillRect(x, 170, 2, 40); }
    for (let x = 0; x < 512; x += 32) { fg.fillStyle = '#eef0f2'; fg.fillRect(x, 0, 8, 256); }
    fg.fillStyle = '#9ea4ab'; fg.fillRect(0, 234, 512, 22);
    const ftex = new THREE.CanvasTexture(fc);
    ftex.colorSpace = THREE.SRGBColorSpace;
    ftex.wrapS = THREE.RepeatWrapping;
    ftex.repeat.set(10, 1);
    const fe = makeCanvas(512, 256);
    const feg = fe.getContext('2d');
    feg.fillStyle = '#000'; feg.fillRect(0, 0, 512, 256);
    feg.fillStyle = '#8fd0ff'; feg.fillRect(0, 74, 512, 42); feg.fillStyle = '#ffd9a0'; feg.fillRect(0, 174, 512, 32);
    feg.fillStyle = hexOf(ledCol); feg.fillRect(0, 12, 512, 26); // fascia LED
    feg.fillStyle = '#000'; for (let x = 0; x < 512; x += 32) feg.fillRect(x, 0, 8, 256); // le lamelle non si illuminano
    const fetex = new THREE.CanvasTexture(fe);
    fetex.colorSpace = THREE.SRGBColorSpace;
    fetex.wrapS = THREE.RepeatWrapping;
    fetex.repeat.set(10, 1);
    const facadeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: ftex, emissive: 0xffffff, emissiveMap: fetex, emissiveIntensity: 0, roughness: 0.6, metalness: 0.2 });
    this.windowMaterials.push(facadeMat);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, H, 72, 1, true), facadeMat);
    bowl.scale.set(A, 1, B);
    bowl.position.set(SX, H / 2, SZ);
    bowl.castShadow = bowl.receiveShadow = true;
    this.root.add(bowl);
    this.collidables.push(bowl);
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.97, 0.7, H - 1, 72, 1, true), new THREE.MeshStandardMaterial({ color: 0x5d6470, roughness: 0.9, side: THREE.BackSide }));
    inner.scale.set(A, 1, B);
    inner.position.set(SX, (H - 1) / 2, SZ);
    this.root.add(inner);
    const roof = new THREE.Mesh(new THREE.RingGeometry(0.72, 1.04, 72, 1), new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.4, metalness: 0.3, side: THREE.DoubleSide }));
    roof.rotation.x = -Math.PI / 2;
    roof.scale.set(A, B, 1);
    roof.position.set(SX, H + 0.2, SZ);
    roof.castShadow = true;
    this.root.add(roof);
    // Lamelle verticali in alluminio attorno alla facciata (non davanti all'ingresso e al maxischermo)
    const FINS = 64;
    const finGeo = new THREE.BoxGeometry(0.35, H + 1.4, 1.4);
    finGeo.translate(0, (H + 1.4) / 2, 0);
    const finSpots = [];
    for (let i = 0; i < FINS; i++) {
      const a = (i / FINS) * Math.PI * 2;
      const px = Math.sin(a) * A, pz = -Math.cos(a) * B;
      if (pz < 0 && Math.abs(px) < 11) continue;
      const nx = px / (A * A), nz = pz / (B * B), nl = Math.hypot(nx, nz);
      finSpots.push({ x: SX + px + (nx / nl) * 0.55, z: SZ + pz + (nz / nl) * 0.55, ry: Math.atan2(nx / nl, nz / nl) });
    }
    const fins = new THREE.InstancedMesh(finGeo, new THREE.MeshStandardMaterial({ color: 0xf1f3f5, roughness: 0.45, metalness: 0.35 }), finSpots.length);
    finSpots.forEach((f, i) => { m4.makeRotationY(f.ry); m4.setPosition(f.x, 0, f.z); fins.setMatrixAt(i, m4); });
    fins.castShadow = fins.receiveShadow = true;
    this.root.add(fins);
    // Travature radiali sulla copertura e anello LED sul bordo (si accende di notte)
    const RIBS = 40;
    const ribs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 1.1, 1), new THREE.MeshStandardMaterial({ color: 0xe8ebee, roughness: 0.35, metalness: 0.6 }), RIBS);
    const rq = new THREE.Quaternion(), rp = new THREE.Vector3(), rs = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < RIBS; i++) {
      const a = (i / RIBS) * Math.PI * 2;
      const x0 = Math.sin(a) * A * 0.72, z0 = -Math.cos(a) * B * 0.72, x1 = Math.sin(a) * A * 1.04, z1 = -Math.cos(a) * B * 1.04;
      rq.setFromAxisAngle(UP, Math.atan2(x1 - x0, z1 - z0));
      rp.set(SX + (x0 + x1) / 2, H + 0.75, SZ + (z0 + z1) / 2);
      rs.set(1, 1, Math.hypot(x1 - x0, z1 - z0));
      ribs.setMatrixAt(i, m4.compose(rp, rq, rs));
    }
    ribs.castShadow = true;
    this.root.add(ribs);
    const ledMat = new THREE.MeshStandardMaterial({ color: ledCol, emissive: ledCol, emissiveIntensity: 0, roughness: 0.4 });
    this.windowMaterials.push(ledMat);
    const ledRing = new THREE.Mesh(new THREE.CylinderGeometry(1.045, 1.045, 0.9, 72, 1, true), ledMat);
    ledRing.scale.set(A, 1, B);
    ledRing.position.set(SX, H + 0.15, SZ);
    this.root.add(ledRing);
    const pitchCanvas = makeCanvas(64, 64);
    const pg = pitchCanvas.getContext('2d');
    for (let i = 0; i < 8; i++) { pg.fillStyle = i % 2 ? '#3f8f40' : '#367f37'; pg.fillRect(i * 8, 0, 8, 64); }
    const pt = new THREE.CanvasTexture(pitchCanvas);
    pt.colorSpace = THREE.SRGBColorSpace;
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(A * 1.2, B * 1.1), new THREE.MeshStandardMaterial({ map: pt, roughness: 1 }));
    pitch.rotation.x = -Math.PI / 2;
    pitch.position.set(SX, 1.5, SZ);
    this.root.add(pitch);
    // Torri faro a traliccio con la griglia di lampade rivolta verso il campo
    const TB = new Batch();
    const latC = makeCanvas(64, 256);
    const lg = latC.getContext('2d');
    lg.clearRect(0, 0, 64, 256);
    lg.fillStyle = '#ffffff'; lg.fillRect(0, 0, 7, 256); lg.fillRect(57, 0, 7, 256);
    for (let y = 0; y < 256; y += 64) lg.fillRect(0, y, 64, 5);
    lg.strokeStyle = '#ffffff'; lg.lineWidth = 4;
    for (let y = 0; y < 256; y += 64) { lg.beginPath(); lg.moveTo(5, y + 3); lg.lineTo(59, y + 61); lg.moveTo(59, y + 3); lg.lineTo(5, y + 61); lg.stroke(); }
    const latTex = new THREE.CanvasTexture(latC);
    latTex.colorSpace = THREE.SRGBColorSpace;
    latTex.wrapS = latTex.wrapT = THREE.RepeatWrapping;
    const latMat = new THREE.MeshStandardMaterial({ color: 0x9aa1a9, map: latTex, alphaTest: 0.5, side: THREE.DoubleSide, metalness: 0.6, roughness: 0.45 });
    const lampC = makeCanvas(256, 128);
    const lpg = lampC.getContext('2d');
    lpg.fillStyle = '#16191e'; lpg.fillRect(0, 0, 256, 128);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 8; i++) {
      const x = 16 + i * 32, y = 16 + j * 32;
      const gr = lpg.createRadialGradient(x, y, 1, x, y, 14);
      gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.55, '#fff3d0'); gr.addColorStop(1, '#3a3428');
      lpg.fillStyle = gr; lpg.beginPath(); lpg.arc(x, y, 13, 0, Math.PI * 2); lpg.fill();
    }
    const lampTex = new THREE.CanvasTexture(lampC);
    lampTex.colorSpace = THREE.SRGBColorSpace;
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: lampTex, emissive: 0xffffff, emissiveMap: lampTex, emissiveIntensity: 1.8, roughness: 0.4 });
    const towerGeo = (geo, x, y, z, ry, rx) => { geo.rotateX(rx); geo.rotateY(ry); geo.translate(x, y, z); return geo; };
    for (const [ax, az] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const tx = SX + ax * A * 0.78, tz = SZ + az * B * 0.78;
      const mast = new THREE.CylinderGeometry(0.55, 1.25, 30, 4, 1, true);
      mast.rotateY(Math.PI / 4);
      TB.add(latMat, mast, tx, 15, tz, 0, 0, 0, [4, 7]);
      TB.box(ironMat, 0.25, 30, 0.25, tx, 15, tz);
      const yaw = Math.atan2(SX - tx, SZ - tz);
      TB.add(ironMat, towerGeo(new THREE.BoxGeometry(6.2, 3.8, 0.45), tx, 31, tz, yaw, 0.3));
      TB.add(lampMat, towerGeo(new THREE.PlaneGeometry(5.8, 3.4).translate(0, 0, 0.24), tx, 31, tz, yaw, 0.3));
      TB.add(ironMat, towerGeo(new THREE.BoxGeometry(6.6, 0.12, 1.6), tx, 29, tz, yaw, 0));
      this.addStaticBox(tx, 15, tz, 0.9, 15, 0.9);
    }
    // Collider: anello di box lungo l'ellisse
    for (let i = 0; i < 44; i++) {
      const a = (i / 44) * Math.PI * 2;
      this.addStaticBox(SX + Math.sin(a) * A, H / 2, SZ - Math.cos(a) * B, 3.6, H / 2, 3.6);
    }
    // Avancorpo d'ingresso con la porta e il nome reale dello stadio
    const entW = 18, entD = 7, entH = 9;
    const entZ = SZ - B - entD / 2 + 2;
    const ent = new THREE.Mesh(new THREE.BoxGeometry(entW, entH, entD), new THREE.MeshStandardMaterial({ color: 0x2b3a55, roughness: 0.5, metalness: 0.3 }));
    ent.position.set(SX, entH / 2, entZ);
    ent.castShadow = ent.receiveShadow = true;
    this.root.add(ent);
    this.collidables.push(ent);
    this.addStaticBox(SX, entH / 2, entZ, entW / 2, entH / 2, entD / 2);
    const faceZ = entZ - entD / 2;
    const nameMat = new THREE.MeshBasicMaterial({ map: signTexture(stadium.name.toUpperCase(), '#ffffff', 'rgba(16,22,40,0.96)'), toneMapped: false });
    const nameSign = new THREE.Mesh(new THREE.PlaneGeometry(16, 2.6), nameMat);
    nameSign.position.set(SX, entH - 2, faceZ - 0.08);
    nameSign.rotation.y = Math.PI;
    this.root.add(nameSign);
    this.addDoor('stadium', SX, faceZ, { ...BUILDING_TYPES.stadium, name: stadium.name }, 2.6, -1);
    // Stendardi della squadra sulla facciata, ai lati dell'ingresso
    const banC = makeCanvas(128, 448);
    const banG = banC.getContext('2d');
    banG.fillStyle = hexOf(team.c1); banG.fillRect(0, 0, 128, 448);
    banG.fillStyle = hexOf(team.c2); banG.fillRect(46, 0, 36, 448);
    banG.fillStyle = '#ffffff'; banG.beginPath(); banG.arc(64, 92, 46, 0, Math.PI * 2); banG.fill();
    banG.fillStyle = hexOf(team.c1); banG.beginPath(); banG.arc(64, 92, 39, 0, Math.PI * 2); banG.fill();
    const initials = team.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 3).toUpperCase();
    banG.fillStyle = lumOf(team.c1) > 0.6 ? '#111111' : '#ffffff';
    banG.font = '700 34px Oswald, Impact, sans-serif'; banG.textAlign = 'center'; banG.textBaseline = 'middle';
    banG.fillText(initials, 64, 94);
    banG.save();
    banG.translate(64, 300); banG.rotate(-Math.PI / 2);
    let bpx = 40;
    banG.font = `700 ${bpx}px Oswald, Impact, sans-serif`;
    while (banG.measureText(team.name.toUpperCase()).width > 250 && bpx > 16) { bpx -= 2; banG.font = `700 ${bpx}px Oswald, Impact, sans-serif`; }
    banG.lineWidth = 5; banG.strokeStyle = 'rgba(0,0,0,0.55)'; banG.strokeText(team.name.toUpperCase(), 0, 0);
    banG.fillStyle = '#ffffff'; banG.fillText(team.name.toUpperCase(), 0, 0);
    banG.restore();
    const banTex = new THREE.CanvasTexture(banC);
    banTex.colorSpace = THREE.SRGBColorSpace;
    const bannerMat = new THREE.MeshStandardMaterial({ map: banTex, roughness: 0.8, side: THREE.DoubleSide });
    for (const k of [4, 6, 8, -5, -7, -9]) {
      const a = ((k + 0.5) / FINS) * Math.PI * 2;
      const px = Math.sin(a) * A, pz = -Math.cos(a) * B;
      const nx = px / (A * A), nz = pz / (B * B), nl = Math.hypot(nx, nz);
      TB.add(bannerMat, new THREE.PlaneGeometry(2.6, 9), SX + px + (nx / nl) * 0.3, 11, SZ + pz + (nz / nl) * 0.3, 0, Math.atan2(nx / nl, nz / nl), 0);
    }
    // Tornelli davanti all'ingresso (passaggio libero al centro, verso la porta)
    const tsZ = faceZ - 5;
    const tsSteel = new THREE.MeshStandardMaterial({ color: 0xb8bec6, roughness: 0.3, metalness: 0.85 });
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        const x = SX + sx * (3.2 + k * 1.5);
        TB.box(ironMat, 0.32, 1.0, 0.7, x, 0.5, tsZ);
        TB.box(tsSteel, 0.36, 0.05, 0.74, x, 1.02, tsZ);
        TB.cyl(tsSteel, 0.025, 0.025, 0.55, 6, x - sx * 0.44, 0.9, tsZ, 0, 0, Math.PI / 2);
        TB.box(tsSteel, 0.05, 0.95, 0.05, x + sx * 0.75, 0.48, tsZ - 0.33);
        TB.box(tsSteel, 0.05, 0.95, 0.05, x + sx * 0.75, 0.48, tsZ + 0.33);
      }
      this.addStaticBox(SX + sx * 5.45, 0.5, tsZ, 2.6, 0.5, 0.4);
    }
    TB.build(this.root, true);
    // Maxischermo sulla facciata, sopra l'ingresso: nome dello stadio e della squadra
    const scC = makeCanvas(1024, 448);
    const scg = scC.getContext('2d');
    scg.fillStyle = '#05070b'; scg.fillRect(0, 0, 1024, 448);
    scg.fillStyle = hexOf(team.c1); scg.fillRect(0, 0, 1024, 18);
    scg.fillStyle = hexOf(team.c2); scg.fillRect(0, 430, 1024, 18);
    scg.textAlign = 'center'; scg.textBaseline = 'middle';
    const fitLine = (text, px, weight, color, y) => {
      scg.font = `${weight} ${px}px Oswald, Impact, sans-serif`;
      while (scg.measureText(text).width > 940 && px > 18) { px -= 2; scg.font = `${weight} ${px}px Oswald, Impact, sans-serif`; }
      scg.fillStyle = color; scg.fillText(text, 512, y);
    };
    fitLine(stadium.name.toUpperCase(), 88, 700, '#ffd24a', 150);
    fitLine(team.name.toUpperCase(), 62, 600, '#ffffff', 262);
    fitLine(tr('Benvenuti allo stadio'), 44, 500, '#bfe3ff', 352);
    scg.fillStyle = 'rgba(0,0,0,0.3)';
    for (let x = 0; x < 1024; x += 4) scg.fillRect(x, 0, 1, 448);
    for (let y = 0; y < 448; y += 4) scg.fillRect(0, y, 1024, 1);
    const scTex = new THREE.CanvasTexture(scC);
    scTex.colorSpace = THREE.SRGBColorSpace;
    scTex.anisotropy = 4;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(14, 6.1), new THREE.MeshBasicMaterial({ map: scTex, toneMapped: false }));
    screen.position.set(SX, 15.2, SZ - B - 0.95);
    screen.rotation.y = Math.PI;
    const screenFrame = new THREE.Mesh(new THREE.BoxGeometry(14.6, 6.7, 0.5), ironMat);
    screenFrame.position.set(SX, 15.2, SZ - B - 0.6);
    this.root.add(screen, screenFrame);
    this.mapData.buildings.push({ x: SX, z: SZ, w: A * 2, d: B * 2, district: 'church' });

    /* --- Centro Polisportivo: edificio vetrato con tetto a volta e striscione degli sport --- */
    const PX = S.x + 50, PZ = S.z + 12, PW = 56, PD = 40, PH = 12;
    const gc = makeCanvas(512, 256);
    const gg = gc.getContext('2d');
    gg.fillStyle = '#e8eaee'; gg.fillRect(0, 0, 512, 256);
    gg.fillStyle = '#3d6f9a'; gg.fillRect(0, 40, 512, 150);
    for (let x = 0; x < 512; x += 64) { gg.fillStyle = '#d0d4da'; gg.fillRect(x, 40, 6, 150); }
    gg.fillStyle = '#d0d4da'; gg.fillRect(0, 112, 512, 5);
    const gtex = new THREE.CanvasTexture(gc);
    gtex.colorSpace = THREE.SRGBColorSpace;
    gtex.wrapS = THREE.RepeatWrapping;
    gtex.repeat.set(6, 1);
    const ge = makeCanvas(512, 256);
    const geg = ge.getContext('2d');
    geg.fillStyle = '#000'; geg.fillRect(0, 0, 512, 256);
    geg.fillStyle = '#cfe8ff'; geg.fillRect(0, 44, 512, 140);
    const getex = new THREE.CanvasTexture(ge);
    getex.wrapS = THREE.RepeatWrapping;
    getex.repeat.set(6, 1);
    const hallMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: gtex, emissive: 0xffffff, emissiveMap: getex, emissiveIntensity: 0, roughness: 0.3, metalness: 0.4 });
    this.windowMaterials.push(hallMat);
    const roofMat = new THREE.MeshStandardMaterial({ color: 0xc9ccd2, roughness: 0.6, metalness: 0.3 });
    const hall = new THREE.Mesh(new THREE.BoxGeometry(PW, PH, PD), [hallMat, hallMat, roofMat, roofMat, hallMat, hallMat]);
    hall.position.set(PX, PH / 2, PZ);
    hall.castShadow = hall.receiveShadow = true;
    this.root.add(hall);
    this.collidables.push(hall);
    this.addStaticBox(PX, PH / 2, PZ, PW / 2, PH / 2, PD / 2);
    // Tetto a volta: mezzo cilindro con l'asse lungo X, schiacciato in altezza
    const vault = new THREE.Mesh(new THREE.CylinderGeometry(PD / 2, PD / 2, PW - 2, 32, 1, false, 0, Math.PI), roofMat);
    vault.rotation.z = Math.PI / 2;
    vault.scale.set(0.22, 1, 1);
    vault.position.set(PX, PH, PZ);
    vault.castShadow = true;
    this.root.add(vault);
    const bc = makeCanvas(1024, 160);
    const bg = bc.getContext('2d');
    bg.fillStyle = '#123a6b'; bg.fillRect(0, 0, 1024, 160);
    ['NUOTO', 'TENNIS', 'CALCETTO', 'BASKET', 'PALLAVOLO', 'SCHERMA'].forEach((t, i) => {
      bg.fillStyle = '#ffd24a';
      bg.font = '700 34px Oswald, Inter, sans-serif';
      bg.textAlign = 'center';
      bg.fillText(tr(t), (i + 0.5) * (1024 / 6), 94);
    });
    const btex = new THREE.CanvasTexture(bc);
    btex.colorSpace = THREE.SRGBColorSpace;
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(36, 4.6), new THREE.MeshBasicMaterial({ map: btex, toneMapped: false }));
    banner.position.set(PX, PH - 2.6, PZ - PD / 2 - 0.06);
    banner.rotation.y = Math.PI;
    this.root.add(banner);
    this.addDoor('sports', PX, PZ - PD / 2, BUILDING_TYPES.sports, 2.6, -1);
    this.mapData.buildings.push({ x: PX, z: PZ, w: PW, d: PD, district: 'middle' });

    // Pennoni con le bandiere delle squadre della città all'ingresso del piazzale
    const poleZ = S.z - S.hz + 6;
    stadium.teams.forEach((t, i) => {
      for (const side of [-1, 1]) {
        const px = S.x + side * (12 + i * 7);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 9, 8), ironMat);
        pole.position.set(px, 4.5, poleZ);
        const fcv = makeCanvas(64, 40);
        const fcg = fcv.getContext('2d');
        fcg.fillStyle = `#${t.c1.toString(16).padStart(6, '0')}`; fcg.fillRect(0, 0, 64, 40);
        fcg.fillStyle = `#${t.c2.toString(16).padStart(6, '0')}`; fcg.fillRect(0, 15, 64, 10);
        const ft = new THREE.CanvasTexture(fcv);
        ft.colorSpace = THREE.SRGBColorSpace;
        const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.5), new THREE.MeshStandardMaterial({ map: ft, side: THREE.DoubleSide, roughness: 0.8 }));
        flag.position.set(px + 1.25, 8.1, poleZ);
        this.root.add(pole, flag);
        this.addStaticBox(px, 2, poleZ, 0.15, 2, 0.15);
      }
    });
    // Targa all'ingresso
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(8, 1.6), new THREE.MeshBasicMaterial({ map: signTexture(tr('CITTADELLA DELLO SPORT'), '#ffd24a', 'rgba(16,22,40,0.95)'), toneMapped: false }));
    plate.position.set(S.x + 11, 2.6, poleZ + 2);
    plate.rotation.y = Math.PI;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.6, 0.2), ironMat);
    post.position.set(S.x + 11, 1.3, poleZ + 2.05);
    this.root.add(plate, post);
    this.addStaticBox(S.x + 11, 1.3, poleZ + 2.05, 0.1, 1.3, 0.1);
    this.mapData.sportsPark = { x: S.x, z: S.z, hx: S.hx, hz: S.hz, roadZ0: z0, roadZ1: z1 };
  }


  /* ---------- Piazza del Monumento ---------- */
  buildPlaza() {
    const lm = buildLandmark(this.city.id, { ...PLAZA, edge: PLAY_EDGE });
    this.landmark = lm.group;
    this.root.add(this.landmark);
    for (const c of lm.colliders) this.addStaticBox(c.x, c.y, c.z, c.hx, c.hy, c.hz);
    this.collidables.push(...lm.solids);
    const P = PLAZA;
    // Pavimentazione in lastre di pietra (rilievo e ruvidezza in bigmat.js) con toni appena diversi da zona a zona e un
    // reticolo di fasce più scure ogni 23 m, come nelle grandi piazze italiane
    const slabs = new THREE.PlaneGeometry(P.half * 2, P.half * 2, 46, 46).rotateX(-Math.PI / 2);
    const at = slabs.attributes.position, tones = new Float32Array(at.count * 3);
    for (let i = 0; i < at.count; i++) {
      const h = Math.sin(at.getX(i) * 12.9898 + at.getZ(i) * 78.233) * 43758.5453, k = 0.86 + (h - Math.floor(h)) * 0.2;
      tones[i * 3] = k; tones[i * 3 + 1] = k * 0.99; tones[i * 3 + 2] = k * 0.97;
    }
    slabs.setAttribute('color', new THREE.BufferAttribute(tones, 3));
    const slabMat = BM.pavers(0xaaa294, { size: 3.2, nx: 4, ny: 8, key: 'piazza' });
    slabMat.vertexColors = true;
    const paving = new THREE.Mesh(boxUv(slabs), slabMat);
    paving.position.set(P.x, 0.04, P.z);
    paving.receiveShadow = true;
    const strips = new Batch();
    const stripMat = BM.pavers(0x77706a, { size: 1.8, nx: 2, ny: 6, key: 'fasce' });
    stripMat.polygonOffset = true; stripMat.polygonOffsetFactor = -2; stripMat.polygonOffsetUnits = -2;
    for (let i = -4; i <= 4; i++) {
      const o = i * 23 - Math.sign(i) * (Math.abs(i) === 4 ? 0.7 : 0);
      strips.add(stripMat, new THREE.PlaneGeometry(P.half * 2, 1.2).rotateX(-Math.PI / 2), 0, 0, o);
      strips.add(stripMat, new THREE.PlaneGeometry(1.2, P.half * 2).rotateX(-Math.PI / 2), o, 0, 0);
    }
    const bands = new THREE.Group();
    strips.build(bands, false);
    for (const m of bands.children) boxUv(m.geometry);
    bands.position.set(P.x, 0.043, P.z);
    this.root.add(paving, bands);
    // Strada d'accesso dalla città
    const z0 = -URBAN_HALF + 2, z1 = P.z + P.half - 1;
    const roadTex = asphaltTextures(seededRandom((this.seed ^ 0x9a2a) >>> 0), 4);
    const road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD, z0 - z1), new THREE.MeshStandardMaterial({ map: roadTex.map, normalMap: roadTex.normalMap, roughnessMap: roadTex.roughnessMap, roughness: 1 }));
    road.rotation.x = -Math.PI / 2;
    road.position.set(P.x, 0.035, (z0 + z1) / 2);
    road.receiveShadow = true;
    this.root.add(road);
    // Panchine, aiuole con alberi, lampioni decorativi (con collider) ai bordi della piazza
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.5, metalness: 0.6 });
    this.plazaGreen(P, lm.colliders);
    // Targa con il nome del monumento all'ingresso
    const plateTex = signTexture(`★ ${CITY_STYLE[this.city.id] ? CITY_STYLE[this.city.id].label : 'Monumento'}`, '#f6e7b0', 'rgba(30,24,14,0.95)');
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.5), new THREE.MeshBasicMaterial({ map: plateTex, toneMapped: false }));
    plate.position.set(P.x + 11, 2.4, P.z + P.half - 2);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.4, 0.2), ironMat);
    post.position.set(P.x + 11, 1.2, P.z + P.half - 2.05);
    this.root.add(plate, post);
    this.addStaticBox(P.x + 11, 1.2, P.z + P.half - 2.05, 0.1, 1.2, 0.1);
    this.mapData.plaza = { x: P.x, z: P.z, half: P.half, roadZ0: z0, roadZ1: z1, label: lm.style.label };
    this.mapData.landmarks = [{ x: P.x, z: P.z, type: 'monument', name: `Piazza del Monumento · ${lm.style.label}` }];
  }

  /**
   * Verde della piazza: fioriere di pietra con un albero a grappoli di foglie e la panchina accanto, ogni 24 m lungo i bordi.
   * Restano liberi il lato sud (facciata ed entrata del monumento) e i punti occupati dai muri del monumento.
   */
  plazaGreen(P, walls) {
    const S = new BigSite(this, { id: 'q', x: P.x, z: P.z, base: 0.04, seed: 5309, bounds: { x0: 0, x1: 0, z0: 0, z1: 0 } }), K = streetMats(S), L = 'verde', R = P.half - 8;
    const stone = BM.ashlar(0xa59d90, { size: 2.4, nx: 2, ny: 5, rough: 0.82, key: 'fioriere' }), cap = BM.concrete(0xb9b3a6, { key: 'skc', size: 3 });
    const busy = (x, z, r) => walls.some((c) => Math.abs(P.x + x - c.x) < c.hx + r && Math.abs(P.z + z - c.z) < c.hz + r);
    S.layer(L).reach = 420;
    for (let i = -3; i <= 3; i++) for (const [x, z] of [[i * 24, -R], [i * 24, R], [-R, i * 24], [R, i * 24]]) {
      if ((z > 0 && Math.abs(x) < 60) || busy(x, z, 2.6)) continue;
      S.box(L, stone, x - 1.05, x + 1.05, 0, 0.46, z - 1.05, z + 1.05);
      for (const e of [-1, 1]) { S.box(L, cap, x - 1.15, x + 1.15, 0.46, 0.56, z + e * 1.15, z + e * 0.87); S.box(L, cap, x + e * 1.15, x + e * 0.87, 0.46, 0.56, z - 0.87, z + 0.87); }
      S.box(L, K.soil, x - 0.88, x + 0.88, 0.4, 0.5, z - 0.88, z + 0.88);
      Street.flowerBed(S, L, K, x, 0.5, z, 0.84, 0.3, 26, 700 + Math.round(x * 7 + z)); // aiuola fiorita ai piedi dell'albero
      S.solid(x - 1.15, x + 1.15, 0, 0.56, z - 1.15, z + 1.15);
      Street.tree(S, L, K, x, 0.5, z, { h: 6.6, r: 2.1, grate: false });
      const bx = x + (Math.abs(z) === R ? 3.2 : 0), bz = z + (Math.abs(x) === R ? 3.2 : 0);
      if (!busy(bx, bz, 1.4)) Street.bench(S, L, K, bx, 0, bz, Math.atan2(-bx, -bz), { len: 1.8, prefix: 'q', place: 'plaza' });
    }
    S.finish();
  }

  /* ---------- Garage di casa: serranda accanto all'ingresso di casa ---------- */
  buildHomeGarage() {
    const home = this.mapData.home;
    if (!home) return;
    const nz = this.spawn && this.spawn.yaw === Math.PI ? -1 : 1;
    const x = home.x + 5.2;
    const faceZ = home.z;
    const W = 4.2, H = 3.0;
    const slatC = makeCanvas(128, 128);
    const sg = slatC.getContext('2d');
    sg.fillStyle = '#9aa3ab';
    sg.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 12) { sg.fillStyle = '#7c858d'; sg.fillRect(0, y, 128, 2); sg.fillStyle = '#b8c0c7'; sg.fillRect(0, y + 2, 128, 2); }
    const slatTex = new THREE.CanvasTexture(slatC);
    slatTex.colorSpace = THREE.SRGBColorSpace;
    slatTex.wrapS = slatTex.wrapT = THREE.RepeatWrapping;
    slatTex.repeat.set(2, 2);
    const g = new THREE.Group();
    const shutter = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.1), new THREE.MeshStandardMaterial({ map: slatTex, bumpMap: slatTex, bumpScale: 0.6, metalness: 0.6, roughness: 0.4 }));
    shutter.position.set(0, H / 2, 0.06);
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.4, metalness: 0.5 });
    const fl = new THREE.Mesh(new THREE.BoxGeometry(0.16, H + 0.2, 0.2), frameMat);
    fl.position.set(-W / 2 - 0.08, (H + 0.2) / 2, 0.1);
    const fr = fl.clone();
    fr.position.x = W / 2 + 0.08;
    const box = new THREE.Mesh(new THREE.BoxGeometry(W + 0.4, 0.4, 0.35), frameMat);
    box.position.set(0, H + 0.2, 0.17);
    const signMat = new THREE.MeshBasicMaterial({ map: signTexture('GARAGE', '#f0b43c', 'rgba(14,12,8,0.95)'), toneMapped: false });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.45), signMat);
    sign.position.set(0, H + 0.75, 0.12);
    g.add(shutter, fl, fr, box, sign);
    g.position.set(x, SIDEWALK_H, faceZ);
    if (nz < 0) g.rotation.y = Math.PI;
    this.root.add(g);
    // Rampa/passo carrabile dipinto sul marciapiede
    const ramp = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.6, 4), new THREE.MeshStandardMaterial({ color: 0x6d6a66, roughness: 0.9 }));
    ramp.rotation.x = -Math.PI / 2;
    ramp.position.set(x, SIDEWALK_H + 0.012, faceZ + nz * 2);
    ramp.receiveShadow = true;
    this.root.add(ramp);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xf0b43c, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.68, 48), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, SIDEWALK_H + 0.02, faceZ + nz * 1.2);
    ring.renderOrder = 2;
    this.root.add(ring);
    this.doorRings.push(ring);
    const door = { id: 'homegarage', type: 'homegarage', name: 'Garage di casa', x, z: faceZ, nx: 0, nz };
    this.doors.push(door);
    this.mapData.doors.push(door);
    this.homeGarage = door;
    // Nessun veicolo parcheggiato davanti alla serranda
    this.parkingSpots = this.parkingSpots.filter(([px, pz]) => Math.hypot(px - x, pz - (faceZ + nz * 8)) > 9);
  }

  /* ---------- Semafori agli incroci del centro e segnaletica nei quartieri ---------- */
  buildTraffic() {
    const lines = [];
    for (let i = 0; i <= GRID; i++) lines.push(-HALF + i * CELL);
    const yAxis = new THREE.Vector3(0, 1, 0);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    const p = new THREE.Vector3();
    // Semafori: metà degli incroci interni del centro, a scacchiera (isSignalized), un palo per ogni angolo.
    // Ogni testa guarda il traffico che arriva lungo un asse: gruppo 0 = asse Z (nord-sud), gruppo 1 = asse X.
    // Negli altri incroci interni: STOP per chi arriva lungo l'asse nord-sud (precedenza all'asse est-ovest).
    const poles = [];
    const heads = [[], []];
    const innerStops = [];
    for (let i = 1; i < GRID; i++) {
      for (let j = 1; j < GRID; j++) {
        const ix = lines[i], iz = lines[j];
        if (isRoundabout(i, j)) continue; // rotatoria: segnaletica propria (roundabouts.js)
        if (!isSignalized(i, j)) {
          // Cartello alla destra di chi arriva da nord (verso +Z) e da sud (verso −Z), oltre le strisce pedonali
          innerStops.push([ix - ROAD / 2 - 0.6, iz - ROAD / 2 - 3.5, Math.PI], [ix + ROAD / 2 + 0.6, iz + ROAD / 2 + 3.5, 0]);
          continue;
        }
        for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          // Il palo sta sul marciapiede vicino all'angolo (lontano dal lampione d'angolo);
          // la testa guarda chi arriva verso l'incrocio lungo il suo asse
          const axis = sx * sz > 0 ? 0 : 1;
          const x = ix + sx * (ROAD / 2 + (axis === 0 ? 0.6 : 3.2));
          const z = iz + sz * (ROAD / 2 + (axis === 0 ? 3.2 : 0.6));
          const rot = axis === 0 ? (sz > 0 ? 0 : Math.PI) : (sx > 0 ? Math.PI / 2 : -Math.PI / 2);
          poles.push([x, z, rot]);
          heads[axis].push([x, z, rot]);
          this.addStaticBox(x, SIDEWALK_H + 1.7, z, 0.1, 1.7, 0.1);
        }
      }
    }
    const poleGeo = new THREE.CylinderGeometry(0.07, 0.09, 3.4, 8);
    poleGeo.translate(0, 1.7, 0);
    const housingGeo = new THREE.BoxGeometry(0.34, 0.95, 0.26);
    housingGeo.translate(0, 3.35, 0.05);
    const visorGeo = new THREE.BoxGeometry(0.36, 0.05, 0.16);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.5, metalness: 0.6 });
    const housingMat = new THREE.MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.6, metalness: 0.3 });
    const inst = (geo, mat, list, offset = null) => {
      const im = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
      list.forEach(([x, z, rot], i) => {
        p.set(x, SIDEWALK_H, z);
        q.setFromAxisAngle(yAxis, rot);
        m4.compose(p, q, one);
        if (offset) m4.multiply(offset);
        im.setMatrixAt(i, m4);
      });
      im.count = list.length;
      im.instanceMatrix.needsUpdate = true;
      this.root.add(im);
      return im;
    };
    inst(poleGeo, poleMat, poles).castShadow = true;
    inst(housingGeo, housingMat, poles).castShadow = true;
    // Lampade: 3 per testa (rosso, giallo, verde); materiali per gruppo → si accendono a turno
    const bulbGeo = new THREE.CircleGeometry(0.085, 16);
    this.trafficMats = [0, 1].map(() => ({
      red: new THREE.MeshStandardMaterial({ color: 0x180000, emissive: 0xff1206, emissiveIntensity: 0, roughness: 0.85 }),
      yellow: new THREE.MeshStandardMaterial({ color: 0x181000, emissive: 0xffa60c, emissiveIntensity: 0, roughness: 0.85 }),
      green: new THREE.MeshStandardMaterial({ color: 0x00180b, emissive: 0x0cff62, emissiveIntensity: 0, roughness: 0.85 }),
    }));
    for (const axis of [0, 1]) {
      for (const [k, y] of [['red', 3.64], ['yellow', 3.36], ['green', 3.08]]) {
        const off = new THREE.Matrix4().makeTranslation(0, y, 0.185);
        inst(bulbGeo, this.trafficMats[axis][k], heads[axis], off);
        const vOff = new THREE.Matrix4().makeTranslation(0, y + 0.11, 0.24);
        inst(visorGeo, housingMat, heads[axis], vOff);
      }
    }
    this.trafficPhase = -1;

    // Segnaletica nei quartieri: STOP agli incroci delle strade residenziali, limite 50 all'ingresso della città,
    // precedenza sulle strade di bordo del centro. Pali con collider sottile.
    const signCanvas = (draw) => {
      const c = makeCanvas(128, 128);
      draw(c.getContext('2d'));
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const stopTex = signCanvas((g) => {
      g.fillStyle = '#ffffff';
      g.beginPath();
      for (let k = 0; k < 8; k++) { const a = Math.PI / 8 + (k * Math.PI) / 4; g.lineTo(64 + Math.cos(a) * 62, 64 + Math.sin(a) * 62); }
      g.closePath(); g.fill();
      g.fillStyle = '#c8102e';
      g.beginPath();
      for (let k = 0; k < 8; k++) { const a = Math.PI / 8 + (k * Math.PI) / 4; g.lineTo(64 + Math.cos(a) * 56, 64 + Math.sin(a) * 56); }
      g.closePath(); g.fill();
      g.fillStyle = '#ffffff'; g.font = '700 38px Oswald, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('STOP', 64, 66);
    });
    const yieldTex = signCanvas((g) => {
      g.fillStyle = '#c8102e';
      g.beginPath(); g.moveTo(4, 10); g.lineTo(124, 10); g.lineTo(64, 120); g.closePath(); g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath(); g.moveTo(24, 22); g.lineTo(104, 22); g.lineTo(64, 96); g.closePath(); g.fill();
    });
    const limitTex = signCanvas((g) => {
      g.fillStyle = '#c8102e'; g.beginPath(); g.arc(64, 64, 62, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(64, 64, 48, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#111111'; g.font = '700 50px Oswald, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('50', 64, 68);
    });
    const allLines = [];
    for (let i = -RINGS; i <= GRID + RINGS; i++) allLines.push(-HALF + i * CELL);
    const stops = [...innerStops], yields = [], limits = [];
    for (const [x, z] of innerStops) this.addStaticBox(x, SIDEWALK_H + 1.2, z, 0.06, 1.2, 0.06);
    for (const ix of allLines) {
      for (const iz of allLines) {
        const inner = Math.abs(ix) < HALF - 1 && Math.abs(iz) < HALF - 1;
        if (inner) continue; // incroci del centro: ci sono i semafori
        const edge = Math.abs(ix) > URBAN_HALF - 1 || Math.abs(iz) > URBAN_HALF - 1;
        if (edge) continue;
        const onCityBorder = Math.abs(Math.abs(ix) - HALF) < 1 || Math.abs(Math.abs(iz) - HALF) < 1;
        // Un cartello per incrocio, vicino all'angolo sud-est (lontano dal lampione), rivolto al traffico da sud
        const x = ix + ROAD / 2 + 0.6, z = iz + ROAD / 2 + 3.5;
        (onCityBorder ? yields : stops).push([x, z, 0]);
        this.addStaticBox(x, SIDEWALK_H + 1.2, z, 0.06, 1.2, 0.06);
      }
    }
    // Limite 50 sulle quattro strade principali d'ingresso al centro
    for (const l of [lines[2], lines[5]]) {
      const o = ROAD / 2 + 6;
      limits.push([l + ROAD / 2 + 0.6, HALF + o, 0], [l - ROAD / 2 - 0.6, -HALF - o, Math.PI], [HALF + o, l - ROAD / 2 - 0.6, Math.PI / 2], [-HALF - o, l + ROAD / 2 + 0.6, -Math.PI / 2]);
    }
    for (const [x, z] of limits) this.addStaticBox(x, SIDEWALK_H + 1.2, z, 0.06, 1.2, 0.06);
    const signPole = new THREE.CylinderGeometry(0.04, 0.04, 2.4, 6);
    signPole.translate(0, 1.2, 0);
    const plate = new THREE.CircleGeometry(0.38, 24);
    plate.translate(0, 2.25, 0.05);
    const tri = new THREE.PlaneGeometry(0.8, 0.8);
    tri.translate(0, 2.25, 0.05);
    const all = [...stops, ...yields, ...limits];
    inst(signPole, poleMat, all).castShadow = true;
    inst(plate, new THREE.MeshStandardMaterial({ map: stopTex, transparent: true, alphaTest: 0.5, roughness: 0.5 }), stops);
    inst(tri, new THREE.MeshStandardMaterial({ map: yieldTex, transparent: true, alphaTest: 0.5, roughness: 0.5 }), yields);
    inst(plate, new THREE.MeshStandardMaterial({ map: limitTex, transparent: true, alphaTest: 0.5, roughness: 0.5 }), limits);
    // Retro dei cartelli (grigio)
    const back = plate.clone();
    back.rotateY(Math.PI);
    inst(back, new THREE.MeshStandardMaterial({ color: 0x8a8f96, roughness: 0.6, metalness: 0.4 }), [...stops, ...limits]);
  }

  /**
   * Secondi da cui il semaforo dell'asse (0 = nord-sud, 1 = est-ovest) è rosso al tempo t, oppure −1 se è verde
   * o giallo. Stesso ciclo di updateTraffic: asse Z verde 0-14 s e giallo 14-17 s, asse X verde 17-31 s e giallo 31-34 s.
   */
  redSince(axis, t) {
    const k = ((t % LIGHT_CYCLE) + LIGHT_CYCLE) % LIGHT_CYCLE;
    const half = LIGHT_GREEN + LIGHT_YELLOW;
    if (axis === 0) return k >= half ? k - half : -1;
    return k < half ? k : -1;
  }

  /** Ciclo dei semafori: 14 s verde, 3 s giallo, poi tocca all'altro asse (rosso per l'asse fermo). */
  updateTraffic(t, night) {
    this.night = night; // usato anche da edicole votive e fontane (update)
    if (!this.trafficMats) return;
    const k = t % LIGHT_CYCLE;
    const half = LIGHT_GREEN + LIGHT_YELLOW;
    // 0: Z verde · 1: Z giallo · 2: X verde · 3: X giallo
    const phase = k < LIGHT_GREEN ? 0 : k < half ? 1 : k < half + LIGHT_GREEN ? 2 : 3;
    const glow = this.bloom ? 2.2 + night * 1.6 : 1.2 + night * 0.2; // senza alone una luce troppo forte sbiadisce nel bianco
    if (phase === this.trafficPhase && Math.abs(glow - (this.trafficGlow || 0)) < 0.05) return;
    this.trafficPhase = phase;
    this.trafficGlow = glow;
    const set = (axis, light) => {
      const m = this.trafficMats[axis];
      m.red.emissiveIntensity = light === 'red' ? glow : 0;
      m.yellow.emissiveIntensity = light === 'yellow' ? glow : 0;
      m.green.emissiveIntensity = light === 'green' ? glow : 0;
    };
    set(0, phase === 0 ? 'green' : phase === 1 ? 'yellow' : 'red');
    set(1, phase === 2 ? 'green' : phase === 3 ? 'yellow' : 'red');
  }

  /** Bancomat sui marciapiedi (uno accanto alla banca + altri sparsi). */
  buildAtms() {
    const spots = [];
    const bankDoor = this.doors.find((d) => d.type === 'bank');
    if (bankDoor) spots.push({ x: bankDoor.x + 4.5, z: bankDoor.z + bankDoor.nz * 0.35, nz: bankDoor.nz });
    const picks = [[3, 5], [4, 2], [1, 1], [5, 4], [3, 0], [0, 5], [6, 1], [5, 6]];
    for (const [r, c] of picks) {
      const cx = blockCenter(c), cz = blockCenter(r);
      spots.push({ x: cx + 3, z: cz + BLOCK / 2 - 0.9, nz: -1 });
    }
    // Al massimo 3 bancomat per città (quello della banca + due in quartieri diversi)
    spots.length = Math.min(spots.length, MAX_ATMS);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x2c3e50, metalness: 0.6, roughness: 0.35 });
    const screenMat = new THREE.MeshStandardMaterial({ color: 0x0a1a2a, emissive: 0x3fa9ff, emissiveIntensity: 0.9 });
    const topMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x7fd0ff, emissiveIntensity: 0.8 });
    for (const s of spots) {
      const g = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.7, 0.6), bodyMat);
      box.position.y = 0.85;
      box.castShadow = true;
      const screen = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.32, 0.02), screenMat);
      screen.position.set(0, 1.28, 0.31);
      screen.rotation.x = -0.25;
      const keypad = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, 0.22), new THREE.MeshStandardMaterial({ color: 0x8a9099, metalness: 0.7 }));
      keypad.position.set(0, 1.02, 0.36);
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.18, 0.62), topMat);
      top.position.y = 1.79;
      g.add(box, screen, keypad, top);
      g.position.set(s.x, SIDEWALK_H, s.z);
      // Lo schermo guarda verso il lato da cui arriva il giocatore
      g.rotation.y = s.nz > 0 ? 0 : Math.PI;
      this.root.add(g);
      this.addStaticBox(s.x, SIDEWALK_H + 0.85, s.z, 0.45, 0.85, 0.3);
      const front = { x: s.x, z: s.z + (s.nz > 0 ? 0.9 : -0.9) };
      this.atms.push({ x: front.x, z: front.z, mx: s.x, mz: s.z, group: g, screen, robbedDay: -1 });
    }
    this.windowMaterials.push(topMat);
  }

  /* ---------- Fisica ---------- */
  /**
   * Collider statico a scatola. I collider piccoli e medi (palazzi, alberi, lampioni, pali, cartelli…) vengono
   * raggruppati in un corpo composto per zona di 44 m: le collisioni sono identiche, ma la fase di broadphase
   * di Cannon-es gestisce poche centinaia di corpi invece di migliaia (fisica molto più leggera e fluida).
   */
  /** Scatola statica (eventualmente ruotata di rotY attorno all'asse verticale), raggruppata per zona. */
  /**
   * Panchina su cui ci si siede (benches.js): centro (x, z), quota del terreno `gy` e della seduta `top`, direzione in cui
   * si guarda da seduti (`facing`, come la rotazione Y della panchina) e lunghezza. Posti a `BENCH_GAP` m l'uno
   * dall'altro, id stabile per prefisso e ordine di costruzione (uguale per host e ospiti). Nessun uso dell'RNG.
   */
  addBench(prefix, x, gy, top, z, facing, len, place = 'park') {
    const n = this.benchCount[prefix] = (this.benchCount[prefix] || 0) + 1;
    const b = { id: `${prefix}${n - 1}`, x, z, gy, y: top, f: facing, len, place, seats: benchSeats(len).map((off) => ({ off, npc: false })) };
    this.benches.push(b);
    return b;
  }

  addStaticBox(x, y, z, hx, hy, hz, rotY = 0) {
    if (Math.max(hx, hz) > 30) {
      const body = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: this.staticMaterial });
      body.addShape(new CANNON.Box(new CANNON.Vec3(hx, hy, hz)));
      body.position.set(x, y, z);
      if (rotY) body.quaternion.setFromEuler(0, rotY, 0);
      this.physics.addBody(body);
      this.bodies.push(body);
      return body;
    }
    if (!this.staticBuckets) this.staticBuckets = new Map();
    const S = 44;
    const kx = Math.floor(x / S), kz = Math.floor(z / S);
    const key = `${kx},${kz}`;
    let body = this.staticBuckets.get(key);
    if (!body) {
      body = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: this.staticMaterial });
      body.position.set((kx + 0.5) * S, 0, (kz + 0.5) * S);
      this.physics.addBody(body);
      this.bodies.push(body);
      this.staticBuckets.set(key, body);
    }
    const q = rotY ? new CANNON.Quaternion().setFromEuler(0, rotY, 0) : undefined;
    body.addShape(new CANNON.Box(new CANNON.Vec3(hx, hy, hz)), new CANNON.Vec3(x - body.position.x, y, z - body.position.z), q);
    return body;
  }

  /* ---------- Materiali ---------- */
  buildMaterials() {
    const rng = this.rng;
    this.styleMaterials = {};
    this.roofMat = new THREE.MeshStandardMaterial({ color: 0x55585c, roughness: 0.92, metalness: 0.05 });
    const palette = this.city.palette;
    for (const style of ['glass', 'concrete', 'brick', 'industrial']) {
      const tex = facadeTextures(style, rng);
      const mats = [];
      const variants = style === 'glass' ? [0xffffff, 0xdfe8f0, 0xcfd9e2] : palette.slice(0, 5);
      for (const col of variants) {
        const m = new THREE.MeshStandardMaterial({
          color: col,
          map: tex.map,
          bumpMap: tex.map,
          bumpScale: style === 'glass' ? 0.3 : 1.2,
          emissive: 0xffffff,
          emissiveMap: tex.emissive,
          emissiveIntensity: 0,
          roughnessMap: tex.rough,
          roughness: 1,
          metalness: style === 'glass' ? 0.25 : style === 'industrial' ? 0.35 : 0,
          envMapIntensity: style === 'glass' ? 1.3 : 1.0,
        });
        mats.push(m);
        this.windowMaterials.push(m);
      }
      this.styleMaterials[style] = mats;
    }
  }

  pickMaterialArray(style) {
    const list = this.styleMaterials[style];
    const side = list[Math.floor(this.rng() * list.length)];
    return [side, side, this.roofMat, this.roofMat, side, side];
  }

  /* ---------- Terreno ---------- */
  buildGround() {
    // Asfalto su città e quartieri; il resto è terreno (vedi buildTerrain)
    const size = URBAN_HALF * 2 + 20;
    // La vecchia texture consumava 256×256 numeri dal generatore della città: li scartiamo uguali,
    // così la disposizione di edifici e porte resta identica e i salvataggi esistenti restano validi.
    for (let i = 0; i < 256 * 256; i++) this.rng();
    // Generatore separato per il nuovo asfalto PBR
    const tex = asphaltTextures(seededRandom((this.seed ^ 0xa5fa17) >>> 0), size / 14);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      new THREE.MeshStandardMaterial({
        color: 0xffffff, map: tex.map, normalMap: tex.normalMap, normalScale: new THREE.Vector2(0.7, 0.7),
        roughnessMap: tex.roughnessMap, roughness: 1, metalness: 0, envMapIntensity: 0.9,
      }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.root.add(ground);
    this.groundMesh = ground;
    // Pavimento fisico della zona degli interni (lontana dalla mappa)
    this.addStaticBox(4000, -0.5, 4000, 150, 0.5, 150);
  }

  /** Terreno giocabile (heightfield Cannon-es + mesh identica), lago e montagne all'orizzonte. */
  buildTerrain() {
    const es = TERRAIN_ES;
    const n = Math.round((PLAY_EDGE + 10) * 2 / es) + 1;
    const x0 = -(n - 1) * es / 2;
    const z0 = (n - 1) * es / 2;
    const matrix = [];
    for (let i = 0; i < n; i++) {
      const col = [];
      for (let j = 0; j < n; j++) col.push(terrainHeight(x0 + i * es, z0 - j * es));
      matrix.push(col);
    }
    const hf = new CANNON.Heightfield(matrix, { elementSize: es });
    const body = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: this.staticMaterial });
    body.addShape(hf);
    body.position.set(x0, 0, z0);
    body.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.physics.addBody(body);
    this.bodies.push(body);

    // Mesh del terreno con gli stessi vertici della fisica (sotto l'asfalto in città)
    const size = (n - 1) * es;
    const geo = new THREE.PlaneGeometry(size, size, n - 1, n - 1);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let v = 0; v < pos.count; v++) {
      const x = pos.getX(v), z = pos.getZ(v);
      const h = terrainHeight(x, z);
      const urban = Math.max(Math.abs(x), Math.abs(z)) < URBAN_HALF + 10;
      pos.setY(v, urban ? -0.06 : h);
      const lake = Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 4;
      if (lake) c.setRGB(0.55, 0.5, 0.38);
      else c.setHSL(0.27 + terrainNoise(x * 3, z * 3) * 0.05, 0.42, 0.26 + Math.min(0.12, h * 0.004) + terrainNoise(x * 7, z * 7) * 0.05);
      colors[v * 3] = c.r; colors[v * 3 + 1] = c.g; colors[v * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const grassTex = noiseTexture(0xffffff, 40, 128, size / 8, this.rng);
    const terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map: grassTex, roughness: 1 }));
    terrain.receiveShadow = true;
    this.root.add(terrain);

    // Lago
    const water = new THREE.Mesh(new THREE.CircleGeometry(LAKE.r + 2, 48), new THREE.MeshStandardMaterial({ color: 0x2f6f8f, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.88 }));
    water.rotation.x = -Math.PI / 2;
    water.position.set(LAKE.x, -0.45, LAKE.z);
    this.root.add(water);
    this.mapData.lake = { ...LAKE };

    // Montagne (solo grafica, oltre il confine)
    const mSize = 3600, mSeg = 90;
    const mGeo = new THREE.PlaneGeometry(mSize, mSize, mSeg, mSeg);
    mGeo.rotateX(-Math.PI / 2);
    const mp = mGeo.attributes.position;
    const mCol = new Float32Array(mp.count * 3);
    for (let v = 0; v < mp.count; v++) {
      const x = mp.getX(v), z = mp.getZ(v);
      const r = Math.max(Math.abs(x), Math.abs(z));
      // Davanti alla galleria ferroviaria le montagne (maglia larga) si abbassano: binari e imbocco restano visibili
      const nearTunnel = Math.abs(x - STATION.x) < 60 && z > STATION.tunnelZ - 40;
      const h = r < PLAY_EDGE + 15 || nearTunnel ? -2 : terrainHeight(x, z);
      mp.setY(v, h);
      if (h > 230) c.setRGB(0.95, 0.96, 0.98);
      else if (h > 140) c.setRGB(0.48, 0.46, 0.44);
      else c.setHSL(0.28, 0.35, 0.22 + h * 0.0006);
      mCol[v * 3] = c.r; mCol[v * 3 + 1] = c.g; mCol[v * 3 + 2] = c.b;
    }
    mGeo.setAttribute('color', new THREE.BufferAttribute(mCol, 3));
    mGeo.computeVertexNormals();
    const mountains = new THREE.Mesh(mGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
    mountains.position.y = -0.1;
    this.root.add(mountains);

    // Alberi di campagna (latifoglie e pini) con collider
    const rng = seededRandom((this.seed ^ 0x7a3c11) >>> 0);
    const spots = [];
    let guard = 0;
    while (spots.length < 320 && guard++ < 6000) {
      const x = (rng() * 2 - 1) * (PLAY_EDGE - 15);
      const z = (rng() * 2 - 1) * (PLAY_EDGE - 15);
      if (Math.max(Math.abs(x), Math.abs(z)) < URBAN_HALF + 25) continue;
      if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 8) continue;
      if (plazaMask(x, z) > 0.01 || sportsMask(x, z) > 0.01 || cemeteryMask(x, z) > 0.01 || rivieraMask(x, z) > 0.01) continue; // niente alberi su piazze, cimitero, riviera e strade d'accesso
      spots.push([x, z, rng() < 0.5]);
    }
    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.32, 4, 6);
    trunkGeo.translate(0, 2, 0);
    const leafGeo = new THREE.IcosahedronGeometry(2.4, 1);
    leafGeo.translate(0, 5.2, 0);
    const pineGeo = new THREE.ConeGeometry(2.2, 7, 8);
    pineGeo.translate(0, 6.5, 0);
    const leafy = spots.filter((s) => !s[2]), pines = spots.filter((s) => s[2]);
    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x5a3f2c, roughness: 1 }), spots.length);
    const leaves = new THREE.InstancedMesh(leafGeo, new THREE.MeshStandardMaterial({ color: 0x4f7d3a, roughness: 1, flatShading: true }), Math.max(1, leafy.length));
    const pineM = new THREE.InstancedMesh(pineGeo, new THREE.MeshStandardMaterial({ color: 0x2f5a35, roughness: 1, flatShading: true }), Math.max(1, pines.length));
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const sc = new THREE.Vector3();
    let li = 0, pi = 0;
    spots.forEach(([x, z, pine], i) => {
      const y = terrainHeight(x, z);
      const s = 0.8 + rng() * 0.6;
      p.set(x, y - 0.2, z);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * Math.PI * 2);
      // Niente alberi su stazione, autodromo, distributori e Motorizzazione (stesse estrazioni: il generatore non cambia)
      const onStation = stationMask(x, z) > 0.01 || circuitMask(x, z) > 0.01 || fuelMask(x, z) > 0.01 || dmvMask(x, z) > 0.01 || airportMask(x, z) > 0.01 || civicMask(x, z) > 0.01;
      sc.setScalar(onStation ? 0 : s);
      m4.compose(p, q, sc);
      trunks.setMatrixAt(i, m4);
      if (pine) pineM.setMatrixAt(pi++, m4); else leaves.setMatrixAt(li++, m4);
      if (!onStation) this.addStaticBox(x, y + 2, z, 0.35, 2, 0.35);
    });
    leaves.count = li;
    pineM.count = pi;
    trunks.castShadow = leaves.castShadow = pineM.castShadow = true;
    this.root.add(trunks, leaves, pineM);
  }

  getHeight(x, z) {
    return terrainHeight(x, z);
  }

  buildBlocks() {
    const rng = this.rng;
    const sidewalkTex = noiseTexture(0xffffff, 30, 256, BLOCK / 4, rng, true);
    const sidewalkGeo = new THREE.BoxGeometry(BLOCK, SIDEWALK_H, BLOCK);
    const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: sidewalkTex, bumpMap: sidewalkTex, bumpScale: 1.0, roughness: 0.85 });
    const sidewalks = new THREE.InstancedMesh(sidewalkGeo, sidewalkMat, GRID * GRID);
    sidewalks.receiveShadow = true;
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x5f8a45, roughness: 1, map: noiseTexture(0x5f8a45, 40, 128, 8, rng) });
    this.treeSpots = [];
    this.benchSpots = [];

    const m4 = new THREE.Matrix4();
    const col = new THREE.Color();
    let idx = 0;

    for (let row = 0; row < GRID; row++) {
      for (let c = 0; c < GRID; c++) {
        const cx = blockCenter(c);
        const cz = blockCenter(row);
        const dist = districtForRow(row);
        m4.makeTranslation(cx, SIDEWALK_H / 2, cz);
        sidewalks.setMatrixAt(idx, m4);
        sidewalks.setColorAt(idx, col.set(dist.sidewalk));
        idx++;
        this.addStaticBox(cx, SIDEWALK_H / 2, cz, BLOCK / 2, SIDEWALK_H / 2, BLOCK / 2);

        const feature = this.features[`${row},${c}`] || null;
        const isPark = !feature && (dist.id === 'rich' || dist.id === 'middle' ? rng() < 0.14 : rng() < 0.07);
        this.mapData.blocks.push({ x: cx, z: cz, size: BLOCK, district: dist.id, park: isPark });

        if (feature === 'hospital') this.buildHospitalBlock(cx, cz);
        else if (feature) this.buildFeatureBlock(cx, cz, dist, feature);
        else if (isPark) this.buildPark(cx, cz, grassMat);
        else this.buildBuildingsOnBlock(cx, cz, dist);

        if (dist.trees && !isPark) {
          for (let s = -BLOCK / 2 + 6; s <= BLOCK / 2 - 6; s += 12) {
            this.treeSpots.push([cx + s, cz + BLOCK / 2 - 1.6], [cx + s, cz - BLOCK / 2 + 1.6]);
          }
        }
      }
    }
    sidewalks.instanceMatrix.needsUpdate = true;
    if (sidewalks.instanceColor) sidewalks.instanceColor.needsUpdate = true;
    this.root.add(sidewalks);
  }

  addBuilding(x, z, w, d, h, style, district) {
    const mesh = new THREE.Mesh(buildingGeometry(w, h, d), this.pickMaterialArray(style));
    mesh.position.set(x, SIDEWALK_H + h / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.root.add(mesh);
    this.collidables.push(mesh);
    this.addStaticBox(x, SIDEWALK_H + h / 2, z, w / 2, h / 2, d / 2);
    this.mapData.buildings.push({ x, z, w, d, district });
    // Cornicione sul tetto
    if (h > 10 && this.rng() < 0.7) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w * 0.4, 2.5, d * 0.4), this.roofMat);
      cap.position.set(x + (this.rng() - 0.5) * w * 0.3, SIDEWALK_H + h + 1.25, z + (this.rng() - 0.5) * d * 0.3);
      cap.castShadow = true;
      this.root.add(cap);
    }
    return mesh;
  }

  buildBuildingsOnBlock(cx, cz, dist) {
    const rng = this.rng;
    const inset = 4;
    const inner = BLOCK - inset * 2;
    const [minL, maxL] = dist.lots;
    const n = minL + Math.floor(rng() * (maxL - minL + 1));
    const lot = inner / n;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (n >= 3 && rng() < 0.12) continue; // cortili/terreni vuoti in periferia
        const w = lot - 1.5 - rng() * lot * 0.18;
        const d = lot - 1.5 - rng() * lot * 0.18;
        let h = dist.minH + Math.pow(rng(), 1.6) * (dist.maxH - dist.minH);
        if (n === 1) h *= 1.15;
        const x = cx - inner / 2 + lot * (i + 0.5);
        const z = cz - inner / 2 + lot * (j + 0.5);
        let style = dist.style;
        if (dist.id === 'middle' && rng() < 0.25) style = 'brick';
        if (dist.id === 'rich' && rng() < 0.2) style = 'concrete';
        this.addBuilding(x, z, w, d, h, style, dist.id);
      }
    }
  }

  /**
   * Blocco con edifici accessibili: uno sul lato sud (porta verso +Z) e/o uno sul lato nord (porta verso −Z).
   * Se c'è un solo edificio speciale, la metà libera viene riempita con palazzi generici.
   */
  buildFeatureBlock(cx, cz, dist, spec) {
    const rng = this.rng;
    const faces = typeof spec === 'string' ? { south: spec } : spec;
    let southDepth = 0, northDepth = 0;
    for (const [face, type] of Object.entries(faces)) {
      if (!type) continue;
      const def = BUILDING_TYPES[type];
      const nz = face === 'south' ? 1 : -1;
      const w = def.w, d = def.d;
      const h = def.h ?? { rich: 12, middle: 18, worker: 11, poor: 16 }[dist.id];
      const style = def.style ?? (dist.id === 'rich' ? 'concrete' : dist.style);
      const bz = cz + nz * (BLOCK / 2 - 4 - d / 2);
      const faceZ = bz + nz * (d / 2 - (type === 'church' ? CHURCH_BACK : 0));
      if (face === 'south') southDepth = d; else northDepth = d;

      if (type === 'church') this.buildChurch(cx, bz, w, d, h, nz, type);
      else this.addBuilding(cx, bz, w, d, h, style, dist.id);
      const fdoor = this.addDoor(type, cx, faceZ, def, type === 'church' || type === 'garage' ? 2.6 : 1.8, nz);

      if (type === 'market' || type === 'clothing' || type === 'pharmacy' || type === 'restaurant' || type === 'pizzeria') {
        // Vetrine illuminate ai lati dell'ingresso
        const tint = { market: 0xdfffe8, clothing: 0xf6eaff, pharmacy: 0xe4ffe9, restaurant: 0xffe3b0, pizzeria: 0xffd6a8 }[type];
        const glow = new THREE.MeshStandardMaterial({ color: 0x0c1014, emissive: tint, emissiveIntensity: 0.7, roughness: 0.08, metalness: 0.4 });
        this.windowMaterials.push(glow);
        for (const sx of [-1, 1]) {
          const win = new THREE.Mesh(new THREE.BoxGeometry(Math.min(5, w / 2 - 2.2), 2.4, 0.08), glow);
          win.position.set(cx + sx * (Math.min(5, w / 2 - 2.2) / 2 + 1.7), SIDEWALK_H + 1.6, faceZ + nz * 0.05);
          this.root.add(win);
        }
      }
      if (type === 'pharmacy') {
        const crossMat = new THREE.MeshStandardMaterial({ color: 0x0a3d1a, emissive: 0x2dff6a, emissiveIntensity: 1.4 });
        this.pharmacyCross = crossMat;
        const cross = new THREE.Group();
        cross.add(new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.5, 0.15), crossMat), new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.6, 0.15), crossMat));
        cross.position.set(cx + w / 2 - 1.2, SIDEWALK_H + 4.2, faceZ + nz * 0.5);
        this.root.add(cross);
      }
      if (type === 'garage') {
        const shutter = new THREE.Mesh(new THREE.BoxGeometry(6, 4.2, 0.12), new THREE.MeshStandardMaterial({ color: 0x8e979f, metalness: 0.7, roughness: 0.35 }));
        shutter.position.set(cx - 7, SIDEWALK_H + 2.1, faceZ + nz * 0.06);
        this.root.add(shutter);
        // Piazzale dove compaiono i veicoli acquistati (sulla strada davanti al concessionario)
        this.dealerSpot = { x: cx + 6, z: faceZ + nz * 6.8, heading: Math.PI / 2 };
        fdoor.spot = this.dealerSpot;
      }
      if (type === 'home') {
        this.mapData.home = { x: cx, z: faceZ };
        // Esci di casa: personaggio rivolto verso la strada, camera sul marciapiede che guarda la porta.
        this.spawn = { x: cx, z: faceZ + nz * 1.6, yaw: nz > 0 ? 0 : Math.PI };
      }
    }

    // Palazzi generici nella metà libera del blocco
    const inner = BLOCK - 8;
    if (!northDepth && southDepth) {
      const depth = Math.min(inner / 2 - 2, inner - southDepth - 1.5);
      if (depth > 6) {
        for (const sx of [-1, 1]) {
          const hh = dist.minH + rng() * (dist.maxH - dist.minH) * 0.6;
          this.addBuilding(cx + sx * inner / 4, cz - inner / 2 + depth / 2, inner / 2 - 2, depth, hh, dist.style, dist.id);
        }
      }
    } else if (!southDepth && northDepth) {
      const depth = Math.min(inner / 2 - 2, inner - northDepth - 1.5);
      if (depth > 6) {
        for (const sx of [-1, 1]) {
          const hh = dist.minH + rng() * (dist.maxH - dist.minH) * 0.6;
          this.addBuilding(cx + sx * inner / 4, cz + inner / 2 - depth / 2, inner / 2 - 2, depth, hh, dist.style, dist.id);
        }
      }
    }
  }

  /** Chiesa: navata in pietra, tetto a capanna, campanile con croce e rosone. */
  buildChurch(cx, bz, w, d, h, nz, type) {
    // La texture non si usa più, ma prende numeri dal generatore della città: senza, cambierebbero i palazzi dei salvataggi
    if (!this.stoneTex) this.stoneTex = noiseTexture(0xd8cdb6, 30, 256, 6, this.rng, true);
    // Facciata arretrata di CHURCH_BACK (la cattedrale anche sul retro): spazio per gradini, colonne e passanti
    const cut = type === 'cathedral' ? 0 : CHURCH_BACK, D = d - CHURCH_BACK * 2 + cut, z = bz - (nz * cut) / 2;
    this.mapData.buildings.push({ x: cx, z, w, d: D, district: 'church' });
    // L'edificio nasce a città finita (buildSacredSites → citychurch.js): qui niente altro generatore casuale
    (this.churchSpots || (this.churchSpots = [])).push({ type, name: BUILDING_TYPES[type].name, cx, bz: z, w, d: D, h, nz, base: SIDEWALK_H });
  }

  /** Officina meccanica: capannone con serrande, piazzale e pneumatici impilati. */
  buildWorkshop(cx, bz, def) {
    const { w, d, h } = def;
    this.addBuilding(cx, bz, w, d, h, 'industrial', 'worker');
    const shutterMat = new THREE.MeshStandardMaterial({ color: 0x9aa3ab, metalness: 0.7, roughness: 0.35 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf0b43c, roughness: 0.5 });
    for (const sx of [-1, 1]) {
      const shutter = new THREE.Mesh(new THREE.BoxGeometry(6.5, 4.6, 0.12), shutterMat);
      shutter.position.set(cx + sx * 7.5, SIDEWALK_H + 2.3, bz + d / 2 + 0.06);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.25, 0.14), stripeMat);
      stripe.position.set(cx + sx * 7.5, SIDEWALK_H + 4.75, bz + d / 2 + 0.07);
      this.root.add(shutter, stripe);
    }
    // Pneumatici impilati sul piazzale (con collider)
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 });
    for (let i = 0; i < 4; i++) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.14, 10, 20), tireMat);
      t.rotation.x = Math.PI / 2;
      t.position.set(cx + w / 2 - 1, SIDEWALK_H + 0.14 + i * 0.28, bz + d / 2 + 1.6);
      t.castShadow = true;
      this.root.add(t);
    }
    this.addStaticBox(cx + w / 2 - 1, SIDEWALK_H + 0.6, bz + d / 2 + 1.6, 0.5, 0.6, 0.5);
  }

  /** Porta accessibile: battente, telaio, pensilina, lampada, insegna e anello luminoso a terra. */
  addDoor(type, x, faceZ, def, doorW = 1.8, nz = 1) {
    if (!def.own) this.doorMesh(type, x, faceZ, def, doorW, nz); // own = l'edificio ha già il suo portale (chiese)
    return this.registerDoor(type, x, faceZ, def, nz);
  }

  /** Porta con telaio, pensilina, lampada e insegna. */
  doorMesh(type, x, faceZ, def, doorW, nz) {
    const g = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: type === 'hospital' ? 0x9fb3bd : 0x4a3324, roughness: 0.55, metalness: type === 'hospital' ? 0.4 : 0 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.4, metalness: 0.5 });
    const door = new THREE.Mesh(new THREE.BoxGeometry(doorW, 2.7, 0.14), wood);
    door.position.set(0, 1.35, 0.07);
    const fl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.9, 0.22), frameMat);
    fl.position.set(-doorW / 2 - 0.08, 1.45, 0.1);
    const fr = fl.clone();
    fr.position.x = doorW / 2 + 0.08;
    const ft = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.32, 0.16, 0.22), frameMat);
    ft.position.set(0, 2.9, 0.1);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.06), new THREE.MeshStandardMaterial({ color: 0xc9b27a, metalness: 0.9, roughness: 0.25 }));
    handle.position.set(doorW / 2 - 0.25, 1.15, 0.18);
    const awning = new THREE.Mesh(new THREE.BoxGeometry(doorW + 1.8, 0.15, 1.6), new THREE.MeshStandardMaterial({ color: 0x2b2e33, roughness: 0.6 }));
    awning.position.set(0, 3.25, 0.8);
    awning.castShadow = true;
    if (!this.doorLampMat) {
      this.doorLampMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffd28a, emissiveIntensity: 1.5 });
    }
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.2), this.doorLampMat);
    lamp.position.set(doorW / 2 + 0.6, 2.5, 0.12);
    g.add(door, fl, fr, ft, handle, awning, lamp);

    if (def.sign) {
      const signMat = new THREE.MeshBasicMaterial({ map: signTexture(def.sign, def.signColor, def.signBg), toneMapped: false });
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.25), signMat);
      sign.position.set(0, 4.3, 0.12);
      g.add(sign);
    }
    g.position.set(x, SIDEWALK_H, faceZ);
    if (nz < 0) g.rotation.y = Math.PI;
    this.root.add(g);
  }

  /** Punto d'ingresso: cerchio luminoso a terra e voce tra le porte del gioco. */
  registerDoor(type, x, faceZ, def, nz) {
    // Indicatore luminoso discreto a terra
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xf0b43c, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.68, 48), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, SIDEWALK_H + (def.own ? 0.12 : 0.02), faceZ + nz * 1.2);
    ring.renderOrder = 2;
    this.root.add(ring);
    this.doorRings.push(ring);

    const doorInfo = { id: `${type}-${this.doors.length}`, type, name: def.name, x, z: faceZ, nx: 0, nz };
    this.doors.push(doorInfo);
    this.mapData.doors.push(doorInfo);
    return doorInfo;
  }

  buildHospitalBlock(cx, cz) {
    const def = BUILDING_TYPES.hospital;
    const w = def.w, d = def.d, h = def.h;
    const mesh = this.addBuilding(cx, cz - 2, w, d, h, 'concrete', 'middle');
    mesh.material = mesh.material.map((m, i) => (i === 2 || i === 3 ? m : this.styleMaterials.concrete[0]));
    const crossMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xff2a2a, emissiveIntensity: 1.2 });
    this.hospitalCrossMat = crossMat;
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.BoxGeometry(4, 1.3, 0.3), crossMat));
    g.add(new THREE.Mesh(new THREE.BoxGeometry(1.3, 4, 0.3), crossMat));
    g.position.set(cx, SIDEWALK_H + h - 4, cz - 2 + d / 2 + 0.2);
    this.root.add(g);
    const heli = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 0.2, 32), new THREE.MeshStandardMaterial({ color: 0x3a3f44 }));
    heli.position.set(cx, SIDEWALK_H + h + 0.1, cz - 2);
    this.root.add(heli);
    this.addDoor('hospital', cx, cz - 2 + d / 2, { ...def, sign: 'OSPEDALE', signColor: '#ff5a5a', signBg: 'rgba(250,250,250,0.95)' }, 2.6);
    this.mapData.hospital = { x: cx, z: cz - 2 };
  }

  buildPark(cx, cz, grassMat) {
    const rng = this.rng;
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(BLOCK - 6, BLOCK - 6), grassMat);
    grass.rotation.x = -Math.PI / 2;
    grass.position.set(cx, SIDEWALK_H + 0.01, cz);
    grass.receiveShadow = true;
    this.root.add(grass);
    for (let i = 0; i < 14; i++) {
      this.treeSpots.push([cx + (rng() - 0.5) * (BLOCK - 10), cz + (rng() - 0.5) * (BLOCK - 10)]);
    }
    for (let i = 0; i < 4; i++) this.benchSpots.push([cx + (rng() - 0.5) * 20, cz + (rng() - 0.5) * 20, rng() * Math.PI]);
  }

  buildRoadMarkings() {
    const dashLen = 3, gap = 3;
    const positions = [];
    const lines = [];
    // Strade di città + quartieri residenziali
    for (let i = -RINGS; i <= GRID + RINGS; i++) lines.push(-HALF + i * CELL);
    const nearIntersection = (v) => lines.some((l) => Math.abs(v - l) < ROAD / 2 + 4.5);
    // Bracci delle rotatorie: niente mezzeria tratteggiata fino alla fine della zebratura davanti alle isole
    const ringArm = (x, z) => ROUNDABOUT_SPOTS.some((c) => (Math.abs(c.x - x) < 0.5 && Math.abs(c.z - z) < RB.reach + 1.6) || (Math.abs(c.z - z) < 0.5 && Math.abs(c.x - x) < RB.reach + 1.6));
    for (const l of lines) {
      for (let s = -URBAN_HALF; s <= URBAN_HALF; s += dashLen + gap) {
        const mid = s + dashLen / 2;
        if (nearIntersection(mid)) continue;
        if (!ringArm(l, mid)) positions.push([l, mid, 0]); // linea lungo Z
        if (!ringArm(mid, l)) positions.push([mid, l, 1]); // linea lungo X
      }
    }
    const geo = new THREE.PlaneGeometry(0.18, dashLen);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ color: 0xe9e4d6, roughness: 0.8 });
    const dashes = new THREE.InstancedMesh(geo, mat, positions.length);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3(1, 1, 1);
    const p = new THREE.Vector3();
    const yAxis = new THREE.Vector3(0, 1, 0);
    positions.forEach(([a, b, along], i) => {
      p.set(a, 0.02, b);
      q.setFromAxisAngle(yAxis, along ? Math.PI / 2 : 0);
      m4.compose(p, q, s);
      dashes.setMatrixAt(i, m4);
    });
    dashes.receiveShadow = true;
    this.root.add(dashes);

    // Strisce pedonali vicino agli incroci
    const zebra = [];
    for (let i = 0; i <= GRID; i++) for (let j = 0; j < GRID; j++) {
      const roadX = -HALF + i * CELL;
      const bz = blockCenter(j);
      for (const side of [-1, 1]) zebra.push([roadX, bz + side * (BLOCK / 2 - 2), 0]);
      const roadZ = -HALF + i * CELL;
      const bx = blockCenter(j);
      for (const side of [-1, 1]) zebra.push([bx + side * (BLOCK / 2 - 2), roadZ, 1]);
    }
    // Bracci delle rotatorie: strisce arretrate (tra le strisce e l'anello c'è posto per un'auto ferma)
    for (const zb of zebra) {
      for (const c of ROUNDABOUT_SPOTS) {
        if (zb[2] === 0 && Math.abs(zb[0] - c.x) < 0.5 && Math.abs(zb[1] - c.z) < CELL / 2) zb[1] = c.z + Math.sign(zb[1] - c.z) * RB.zebra;
        if (zb[2] === 1 && Math.abs(zb[1] - c.z) < 0.5 && Math.abs(zb[0] - c.x) < CELL / 2) zb[0] = c.x + Math.sign(zb[0] - c.x) * RB.zebra;
      }
    }
    // Ogni striscia è parallela al senso di marcia; le strisce si susseguono attraverso la carreggiata.
    const zGeo = new THREE.PlaneGeometry(0.55, 3);
    zGeo.rotateX(-Math.PI / 2);
    const stripes = new THREE.InstancedMesh(zGeo, mat, zebra.length * 11);
    let k = 0;
    for (const [x, z, along] of zebra) {
      for (let n = -5; n <= 5; n++) {
        if (along === 0) p.set(x + n * 1.1, 0.021, z);
        else p.set(x, 0.021, z + n * 1.1);
        q.setFromAxisAngle(yAxis, along ? Math.PI / 2 : 0);
        m4.compose(p, q, s);
        stripes.setMatrixAt(k++, m4);
      }
    }
    this.root.add(stripes);
  }

  buildStreetProps() {
    const rng = this.rng;
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    const p = new THREE.Vector3();
    const yAxis = new THREE.Vector3(0, 1, 0);

    /* Alberi */
    // Città calde: palme (tronco alto e chioma appiattita); altrimenti latifoglie.
    const palms = !!this.style.warm;
    const trunkGeo = palms ? new THREE.CylinderGeometry(0.14, 0.22, 6, 7) : new THREE.CylinderGeometry(0.18, 0.25, 3, 6);
    trunkGeo.translate(0, palms ? 3 : 1.5, 0);
    const crownGeo = palms ? new THREE.IcosahedronGeometry(2.1, 1) : new THREE.IcosahedronGeometry(1.9, 1);
    if (palms) crownGeo.scale(1, 0.32, 1);
    crownGeo.translate(0, palms ? 6.1 : 4.2, 0);
    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: palms ? 0x7a6248 : 0x5a3f2c, roughness: 1 }), this.treeSpots.length);
    const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ color: 0x4d7a3a, roughness: 1, flatShading: true }), this.treeSpots.length);
    const col = new THREE.Color();
    this.treeSpots.forEach(([x, z], i) => {
      const hide = this.hidesEntrance(x, z), sc = (0.8 + rng() * 0.5) * (hide ? 0 : 1);
      p.set(x, SIDEWALK_H, z);
      q.setFromAxisAngle(yAxis, rng() * Math.PI * 2);
      m4.compose(p, q, new THREE.Vector3(sc, sc, sc));
      trunks.setMatrixAt(i, m4);
      crowns.setMatrixAt(i, m4);
      crowns.setColorAt(i, col.setHSL(0.25 + rng() * 0.08, 0.45, 0.28 + rng() * 0.1));
      if (!hide) this.addStaticBox(x, SIDEWALK_H + 1.5, z, 0.3, 1.5, 0.3);
    });
    trunks.castShadow = crowns.castShadow = true;
    crowns.receiveShadow = true;
    this.root.add(trunks, crowns);

    /* Lampioni agli angoli dei blocchi */
    const lampSpots = [];
    for (let r = 0; r < GRID; r++) for (let c = 0; c < GRID; c++) {
      const cx = blockCenter(c), cz = blockCenter(r);
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) lampSpots.push([cx + sx * (BLOCK / 2 - 1), cz + sz * (BLOCK / 2 - 1), Math.atan2(sx, sz)]);
      // A metà lato ma spostati dal centro, dove si trovano gli ingressi degli edifici
      lampSpots.push([cx + 9, cz + BLOCK / 2 - 1, 0], [cx - 9, cz - BLOCK / 2 + 1, Math.PI]);
    }
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.12, 6, 6);
    poleGeo.translate(0, 3, 0);
    const armGeo = new THREE.BoxGeometry(0.1, 0.1, 1.6);
    armGeo.translate(0, 5.9, 0.8);
    const headGeo = new THREE.BoxGeometry(0.4, 0.15, 0.6);
    headGeo.translate(0, 5.8, 1.5);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.5, metalness: 0.6 });
    this.lampHeadMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffd9a0, emissiveIntensity: 0 });
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampSpots.length);
    const arms = new THREE.InstancedMesh(armGeo, poleMat, lampSpots.length);
    const heads = new THREE.InstancedMesh(headGeo, this.lampHeadMat, lampSpots.length);
    lampSpots.forEach(([x, z, rot], i) => {
      p.set(x, SIDEWALK_H, z);
      q.setFromAxisAngle(yAxis, rot);
      m4.compose(p, q, one);
      poles.setMatrixAt(i, m4);
      arms.setMatrixAt(i, m4);
      heads.setMatrixAt(i, m4);
      this.addStaticBox(x, SIDEWALK_H + 3, z, 0.15, 3, 0.15);
      // Posizione della lampada (per le luci reali notturne vicino al giocatore)
      this.lampPoints.push(new THREE.Vector3(x + Math.sin(rot) * 1.5, SIDEWALK_H + 5.6, z + Math.cos(rot) * 1.5));
    });
    poles.castShadow = true;
    this.root.add(poles, arms, heads);
    this.lampSpots = lampSpots;

    /* Auto parcheggiate */
    const carSpots = [];
    for (let r = 0; r < GRID; r++) for (let c = 0; c < GRID; c++) {
      const cx = blockCenter(c), cz = blockCenter(r);
      for (let k = 0; k < 3; k++) {
        if (rng() < 0.45) continue;
        const along = (rng() - 0.5) * (BLOCK - 14);
        const side = Math.floor(rng() * 4);
        const off = BLOCK / 2 + 1.4;
        if (side === 0) carSpots.push([cx + along, cz + off, Math.PI / 2]);
        else if (side === 1) carSpots.push([cx + along, cz - off, -Math.PI / 2]);
        else if (side === 2) carSpots.push([cx + off, cz + along, 0]);
        else carSpots.push([cx - off, cz + along, Math.PI]);
      }
    }
    // Una parte dei posti va ai veicoli veri (guidabili/rubabili), il resto resta decorativo.
    for (let i = carSpots.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [carSpots[i], carSpots[j]] = [carSpots[j], carSpots[i]];
    }
    const nearDoor = (x, z) => this.doors.some((d) => Math.hypot(d.x - x, d.z + d.nz * 6 - z) < 10);
    const decor = [];
    for (const s of carSpots) {
      if (nearDoor(s[0], s[1])) continue;
      if (this.parkingSpots.length < 18) this.parkingSpots.push(s);
      else if (decor.length < 30) decor.push(s);
    }
    carSpots.length = 0;
    carSpots.push(...decor);
    this.clearRoundaboutArms([...this.parkingSpots, ...carSpots]);
    // Carrozzerie vere, istanziate con quelle del traffico (fleet.js): qui posizione, modello, colore e corpo fisico.
    // Il modello dipende dalla posizione, senza estrazioni in più dal generatore della città.
    const carColors = [0xb3121d, 0x1d3f8f, 0xe8e8e8, 0x222222, 0x8a8f96, 0x2f6b3f, 0xd9a62b, 0x5b2a6e];
    const carModels = ['utilitaria', 'berlina', 'utilitaria', 'suv', 'berlina', 'utilitaria', 'berlina', 'suv', 'utilitaria', 'sportiva'];
    this.parkedDecor = [];
    for (const [x, z, rot] of carSpots) {
      const color = carColors[Math.floor(rng() * carColors.length)];
      const model = carModels[Math.floor((((Math.sin(x * 7.13 + z * 3.71) * 9731.7) % 1) + 1) % 1 * carModels.length)];
      const s = SPECS[VEHICLE_MODELS[model].kind], turned = Math.abs(Math.sin(rot)) > 0.5;
      this.parkedDecor.push({ model, color, x, z, rot });
      // Corpo fisico orientato, grande quanto la carrozzeria
      const body = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: this.staticMaterial });
      body.addShape(new CANNON.Box(new CANNON.Vec3(s.wid / 2, s.h / 2, s.len / 2)));
      body.position.set(x, s.h / 2, z);
      body.quaternion.setFromEuler(0, rot, 0);
      this.physics.addBody(body);
      this.bodies.push(body);
      this.mapData.buildings.push({ x, z, w: turned ? s.len : s.wid, d: turned ? s.wid : s.len, district: 'car' });
    }

    /* Panchine nei parchi */
    for (const [x, z, rot] of this.benchSpots) {
      const g = new THREE.Group();
      const wood = new THREE.MeshStandardMaterial({ color: 0x7a5434, roughness: 0.9 });
      const seat = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 0.5), wood);
      seat.position.y = 0.48;
      const back = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.45, 0.06), wood);
      back.position.set(0, 0.78, -0.24);
      g.add(seat, back);
      for (const sx of [-0.8, 0.8]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.48, 0.45), poleMat);
        leg.position.set(sx, 0.24, 0);
        g.add(leg);
      }
      g.position.set(x, SIDEWALK_H, z);
      g.rotation.y = rot;
      this.root.add(g);
      this.addBench('p', x, SIDEWALK_H, SIDEWALK_H + 0.52, z, rot, 1.8, 'park');
    }
  }

  /**
   * Auto parcheggiate vicino alle rotatorie: spostate lungo il marciapiede oltre le strisce pedonali arretrate
   * (cambia solo la posizione: numero e ordine dei posti, e quindi i salvataggi, restano gli stessi).
   */
  clearRoundaboutArms(spots) {
    const minD = RB.zebra + 1.5 + 2.15 + 0.4; // strisce + metà auto + margine
    for (const s of spots) {
      const alongX = Math.abs(Math.sin(s[2])) > 0.5;
      for (const c of ROUNDABOUT_SPOTS) {
        const lat = alongX ? s[1] - c.z : s[0] - c.x;
        const d = alongX ? s[0] - c.x : s[1] - c.z;
        if (Math.abs(lat) > ROAD / 2 || Math.abs(d) >= minD) continue;
        const dir = d >= 0 ? 1 : -1;
        let v = (alongX ? c.x : c.z) + dir * minD;
        // Niente sovrapposizioni con un'altra auto dello stesso lato della strada
        for (let k = 0; k < 4; k++) {
          const hit = spots.some((o) => o !== s && (Math.abs(Math.sin(o[2])) > 0.5) === alongX
            && Math.abs((alongX ? o[1] : o[0]) - (alongX ? s[1] : s[0])) < 1 && Math.abs((alongX ? o[0] : o[1]) - v) < 4.8);
          if (!hit) break;
          v += dir * 4.8;
        }
        if (alongX) s[0] = v;
        else s[1] = v;
      }
    }
  }

  buildBounds() {
    // Confine invisibile dell'area giocabile (dove iniziano le montagne)
    const edge = PLAY_EDGE;
    const len = edge * 2 + 10;
    this.addStaticBox(0, 100, -edge, len / 2, 200, 1);
    this.addStaticBox(0, 100, edge, len / 2, 200, 1);
    this.addStaticBox(-edge, 100, 0, 1, 200, len / 2);
    this.addStaticBox(edge, 100, 0, 1, 200, len / 2);
  }

  /* ---------- Quartieri residenziali: case, villette, chiese ---------- */
  houseTexture() {
    const c = makeCanvas(256, 256);
    const g = c.getContext('2d');
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.05})`; g.fillRect(Math.random() * 256, Math.random() * 256, 3, 3); }
    // Due piani, due finestre per piano con persiane
    for (const y of [40, 150]) {
      for (const x of [40, 156]) {
        g.fillStyle = '#5b4a3a'; g.fillRect(x - 14, y, 12, 62); g.fillRect(x + 62, y, 12, 62);
        g.fillStyle = '#f4f1ea'; g.fillRect(x - 4, y - 4, 68, 70);
        g.fillStyle = '#2d3a46'; g.fillRect(x, y, 60, 62);
        g.fillStyle = '#e8e4dc'; g.fillRect(x + 28, y, 4, 62); g.fillRect(x, y + 29, 60, 4);
      }
    }
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(0, 128, 256, 4);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    const e = makeCanvas(256, 256);
    const ge = e.getContext('2d');
    ge.fillStyle = '#000';
    ge.fillRect(0, 0, 256, 256);
    ge.fillStyle = '#ffcf86';
    ge.fillRect(40, 150, 60, 62);
    ge.fillRect(156, 40, 60, 62);
    const te = new THREE.CanvasTexture(e);
    te.colorSpace = THREE.SRGBColorSpace;
    return { map: t, emissive: te };
  }

  buildSuburbs() {
    const rng = seededRandom((this.seed ^ 0x51ed27) >>> 0);
    const cells = [];
    for (let gj = -RINGS; gj < GRID + RINGS; gj++) {
      for (let gi = -RINGS; gi < GRID + RINGS; gi++) {
        if (gi >= 0 && gi < GRID && gj >= 0 && gj < GRID) continue;
        cells.push([gj, gi]);
      }
    }
    const tex = this.houseTexture();
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex.map, emissive: 0xffffff, emissiveMap: tex.emissive, emissiveIntensity: 0, roughness: 0.85 });
    this.windowMaterials.push(wallMat);
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-0.5, 0); roofShape.lineTo(0, 1); roofShape.lineTo(0.5, 0); roofShape.closePath();
    const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 1, bevelEnabled: false });
    roofGeo.translate(0, 0, -0.5);
    roofGeo.rotateY(Math.PI / 2); // colmo lungo X
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    boxGeo.translate(0, 0.5, 0);
    const walls = [], roofs = [], gardens = [], hedges = [], doors = [], walksY = [], lamps = [], trees = [];
    const wallColors = [0xf2e6d0, 0xe8d3b0, 0xf4f0e6, 0xd9c2a3, 0xefd9c9, 0xcfd8d6, 0xf0e1b8];
    const roofColors = [0xa5452b, 0x8c3b25, 0x6b4a3a, 0x4a4d52, 0xb0573a];
    const sidewalkCol = new THREE.Color();
    let forSale = 0;

    for (const [gj, gi] of cells) {
      const cx = blockCenter(gi), cz = blockCenter(gj);
      const ring = Math.max(-gi, gi - (GRID - 1), -gj, gj - (GRID - 1));
      const villas = ring >= 3;
      const dist = villas ? DISTRICTS.villas : DISTRICTS.suburb;
      walksY.push([cx, cz, dist.sidewalk]);
      this.addStaticBox(cx, SIDEWALK_H / 2, cz, BLOCK / 2, SIDEWALK_H / 2, BLOCK / 2);
      const feature = this.suburbFeatures[`${gj},${gi}`];
      const park = !feature && rng() < 0.07;
      this.mapData.blocks.push({ x: cx, z: cz, size: BLOCK, district: dist.id, park });
      lamps.push([cx - BLOCK / 2 + 1, cz - BLOCK / 2 + 1], [cx + BLOCK / 2 - 1, cz + BLOCK / 2 - 1]);

      if (feature) {
        const def = BUILDING_TYPES[feature];
        const bz = cz + BLOCK / 2 - 4 - def.d / 2;
        if (feature === 'workshop') this.buildWorkshop(cx, bz, def);
        else this.buildChurch(cx, bz, def.w, def.d, def.h, 1, feature);
        this.addDoor(feature, cx, bz + def.d / 2 - (feature === 'workshop' ? 0 : CHURCH_BACK), def, feature === 'workshop' ? 2.2 : 2.6, 1);
        continue;
      }
      if (park) {
        gardens.push([cx, cz, BLOCK - 6, BLOCK - 6]);
        for (let k = 0; k < 10; k++) trees.push([cx + (rng() - 0.5) * (BLOCK - 10), cz + (rng() - 0.5) * (BLOCK - 10)]);
        continue;
      }
      // Lotti: due file di case (una guarda a sud, una a nord)
      const perRow = villas ? 1 : 2;
      for (const nz of [1, -1]) {
        for (let k = 0; k < perRow; k++) {
          const lx = perRow === 1 ? cx : cx + (k === 0 ? -9.5 : 9.5);
          const w = villas ? 13 + rng() * 3 : 8.5 + rng() * 2.5;
          const d = villas ? 10.5 + rng() * 2 : 8 + rng() * 2;
          const h = villas ? 6.6 + rng() * 0.8 : 5.8 + rng() * 1.4;
          const frontZ = cz + nz * (BLOCK / 2 - (villas ? 7 : 5.5));
          const hz = frontZ - nz * d / 2;
          const wallC = wallColors[Math.floor(rng() * wallColors.length)];
          walls.push([lx, hz, w, h, d, wallC]);
          roofs.push([lx, hz, w + 0.7, villas ? 2.6 : 2.2, d + 0.7, roofColors[Math.floor(rng() * roofColors.length)], h]);
          this.addStaticBox(lx, SIDEWALK_H + h / 2, hz, w / 2, h / 2, d / 2);
          this.mapData.buildings.push({ x: lx, z: hz, w, d, district: 'suburb' });
          if (villas) {
            gardens.push([lx, frontZ + nz * 2.2, w + 6, 4.2]);
            hedges.push([lx - (w / 2 + 2.6), frontZ + nz * 4.1, 0.6, 1.1, 0.7], [lx + (w / 2 + 2.6), frontZ + nz * 4.1, 0.6, 1.1, 0.7]);
          }
          const sale = forSale < 16 && rng() < (villas ? 0.22 : 0.1);
          if (sale) {
            forSale++;
            const kind = villas ? 'villetta' : 'casa';
            // Prezzi ribassati del 35% (a Napoli): case ~€ 105.000-215.000, villette ~€ 255.000-580.000
            // (una sola estrazione dal generatore, come prima: la città e i salvataggi non cambiano)
            const listPrice = villas ? (390 + rng() * 500) * 1000 : (165 + rng() * 165) * 1000;
            const price = Math.round((listPrice * 0.65 * priceMult(this.city)) / 5000) * 5000; // prestigio della città
            // Città visitate in viaggio: id con il prefisso della città (le case comprate a casa restano distinte)
            const id = this.abroad ? `${this.city.id}:h${gj}_${gi}_${nz}_${k}` : `h${gj}_${gi}_${nz}_${k}`;
            const name = villas ? 'Villetta in vendita' : 'Casa in vendita';
            const door = this.addDoor('house', lx, frontZ + nz * 0.02, { ...BUILDING_TYPES.house, name }, 1.4, nz);
            door.house = { id, kind, price, tier: villas ? 'rich' : 'middle' };
            // Cartello VENDESI in giardino
            const board = new THREE.Group();
            const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.4, 0.08), new THREE.MeshStandardMaterial({ color: 0x5a3e2b }));
            post.position.y = 0.7;
            const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.6), new THREE.MeshBasicMaterial({ map: signTexture('VENDESI', '#ffffff', 'rgba(200,30,40,0.98)'), side: THREE.DoubleSide, toneMapped: false }));
            panel.position.y = 1.3;
            board.add(post, panel);
            board.position.set(lx + w / 2 - 0.5, SIDEWALK_H, frontZ + nz * 2.6);
            if (nz < 0) board.rotation.y = Math.PI;
            this.root.add(board);
            door.saleSign = board;
            this.houses.push(door);
          } else {
            doors.push([lx, frontZ + nz * 0.05, nz]);
          }
          trees.push([lx + w / 2 + (villas ? 3.5 : 1.5), cz + nz * (BLOCK / 2 - 1.6)]);
        }
      }
    }

    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const sc = new THREE.Vector3();
    const col = new THREE.Color();
    const yAxis = new THREE.Vector3(0, 1, 0);
    const inst = (geo, mat, list, fn) => {
      const im = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
      list.forEach((it, i) => fn(im, it, i));
      im.count = list.length;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      this.root.add(im);
      return im;
    };
    const sidewalkGeo = new THREE.BoxGeometry(BLOCK, SIDEWALK_H, BLOCK);
    inst(sidewalkGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, map: noiseTexture(0xffffff, 30, 256, BLOCK / 4, rng, true), roughness: 0.85 }), walksY, (im, [x, z, c], i) => {
      m4.makeTranslation(x, SIDEWALK_H / 2, z); im.setMatrixAt(i, m4); im.setColorAt(i, sidewalkCol.set(c));
    }).receiveShadow = true;
    const wallsMesh = inst(boxGeo, wallMat, walls, (im, [x, z, w, h, d, c], i) => {
      p.set(x, SIDEWALK_H, z); q.identity(); sc.set(w, h, d); m4.compose(p, q, sc); im.setMatrixAt(i, m4); im.setColorAt(i, col.set(c));
    });
    wallsMesh.castShadow = wallsMesh.receiveShadow = true;
    this.collidables.push(wallsMesh);
    const roofMesh = inst(roofGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 }), roofs, (im, [x, z, w, h, d, c, wallH], i) => {
      p.set(x, SIDEWALK_H + wallH, z); q.identity(); sc.set(w, h, d); m4.compose(p, q, sc); im.setMatrixAt(i, m4); im.setColorAt(i, col.set(c));
    });
    roofMesh.castShadow = true;
    const garden = new THREE.PlaneGeometry(1, 1);
    garden.rotateX(-Math.PI / 2);
    inst(garden, new THREE.MeshStandardMaterial({ color: 0x5f9a45, roughness: 1, map: noiseTexture(0x5f9a45, 40, 128, 4, rng) }), gardens, (im, [x, z, w, d], i) => {
      p.set(x, SIDEWALK_H + 0.012, z); q.identity(); sc.set(w, 1, d); m4.compose(p, q, sc); im.setMatrixAt(i, m4);
    }).receiveShadow = true;
    inst(boxGeo, new THREE.MeshStandardMaterial({ color: 0x3f6b33, roughness: 1 }), hedges, (im, [x, z, w, h, d], i) => {
      p.set(x, SIDEWALK_H, z); q.identity(); sc.set(w, h, d); m4.compose(p, q, sc); im.setMatrixAt(i, m4);
    });
    inst(new THREE.BoxGeometry(1.2, 2.3, 0.12), new THREE.MeshStandardMaterial({ color: 0x5a3a24, roughness: 0.6 }), doors, (im, [x, z, nz], i) => {
      p.set(x, SIDEWALK_H + 1.15, z); q.setFromAxisAngle(yAxis, nz > 0 ? 0 : Math.PI); sc.set(1, 1, 1); m4.compose(p, q, sc); im.setMatrixAt(i, m4);
    });
    // Alberi di quartiere
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.22, 3, 6);
    trunkGeo.translate(0, 1.5, 0);
    const crownGeo = new THREE.IcosahedronGeometry(1.7, 1);
    crownGeo.translate(0, 4, 0);
    const tMat = new THREE.MeshStandardMaterial({ color: 0x5a3f2c, roughness: 1 });
    const cMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
    inst(trunkGeo, tMat, trees, (im, [x, z], i) => {
      const hide = this.hidesEntrance(x, z);
      p.set(x, SIDEWALK_H, z); q.identity(); sc.setScalar(hide ? 0 : 1); m4.compose(p, q, sc); im.setMatrixAt(i, m4);
      if (!hide) this.addStaticBox(x, SIDEWALK_H + 1.5, z, 0.25, 1.5, 0.25);
    }).castShadow = true;
    inst(crownGeo, cMat, trees, (im, [x, z], i) => {
      p.set(x, SIDEWALK_H, z); q.setFromAxisAngle(yAxis, i * 1.7); sc.setScalar(this.hidesEntrance(x, z) ? 0 : 0.85 + ((i * 37) % 10) / 20); m4.compose(p, q, sc); im.setMatrixAt(i, m4);
      im.setColorAt(i, col.setHSL(0.24 + ((i * 13) % 10) / 120, 0.45, 0.3));
    }).castShadow = true;
    // Lampioni di quartiere
    const poleGeo = new THREE.CylinderGeometry(0.07, 0.1, 5, 6);
    poleGeo.translate(0, 2.5, 0);
    const headGeo = new THREE.SphereGeometry(0.28, 10, 8);
    headGeo.translate(0, 5.1, 0);
    inst(poleGeo, new THREE.MeshStandardMaterial({ color: 0x2c3036, metalness: 0.6, roughness: 0.5 }), lamps, (im, [x, z], i) => {
      m4.makeTranslation(x, SIDEWALK_H, z); im.setMatrixAt(i, m4);
      this.addStaticBox(x, SIDEWALK_H + 2.5, z, 0.12, 2.5, 0.12);
    });
    inst(headGeo, this.lampHeadMat, lamps, (im, [x, z], i) => { m4.makeTranslation(x, SIDEWALK_H, z); im.setMatrixAt(i, m4); });
    for (const [x, z] of lamps) this.lampPoints.push(new THREE.Vector3(x, SIDEWALK_H + 5.6, z + 1.5));
  }

  buildSky() {
    this.skyUniforms = {
      top: { value: new THREE.Color(0x3b7bd6) },
      bottom: { value: new THREE.Color(0xcfe3f5) },
      sunDir: { value: new THREE.Vector3(0, 1, 0) },
      sunColor: { value: new THREE.Color(0xfff2d8) },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = p.xyww;
        }`,
      fragmentShader: `
        uniform vec3 top; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 sunColor;
        varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y * 1.6 + 0.08, 0.0, 1.0);
          vec3 col = mix(bottom, top, pow(h, 0.7));
          // Foschia atmosferica: l'orizzonte è più chiaro e lattiginoso (prospettiva aerea)
          float haze = exp(-max(vDir.y, 0.0) * 9.0);
          col = mix(col, bottom * 1.1 + vec3(0.02), haze * 0.55);
          float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
          // Disco solare, alone vicino e diffusione ampia (Mie) più forte verso l'orizzonte
          col += sunColor * (pow(s, 600.0) * 2.5 + pow(s, 12.0) * 0.25 + pow(s, 3.0) * 0.12 * haze);
          gl_FragColor = vec4(col, 1.0);
        }`,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), mat);
    this.sky.renderOrder = -1;
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);
  }

  /* ---------- Query ---------- */
  getDistrictAt(x, z) {
    if (Math.abs(x - PLAZA.x) < PLAZA.half + 4 && Math.abs(z - PLAZA.z) < PLAZA.half + 4) return DISTRICTS.plaza;
    if (this.airportDistrict && x > AIRPORT.fence.x0 && x < AIRPORT.fence.x1 && z > AIRPORT.z0) return this.airportDistrict;
    if (this.civicDistrict && x > CIVIC.x0 && x < CIVIC.x1 && z < CIVIC.z0 && z > -562) return this.civicDistrict;
    if (this.stationDistrict && x > STATION.cx0 - 6 && x < STATION.cx1 + 6 && z > STATION.platZ1 - 10 && z < STATION.courtZ1 + 6) return this.stationDistrict;
    if (this.circuitDistrict && x > CIRCUIT.x0 && x < CIRCUIT.x1 && z > CIRCUIT.z0 && z < CIRCUIT.z1 + 2) return this.circuitDistrict;
    if (Math.abs(x - SPORTS_PARK.x) < SPORTS_PARK.hx + 4 && Math.abs(z - SPORTS_PARK.z) < SPORTS_PARK.hz + 4) return DISTRICTS.sport;
    if (Math.abs(x - CEMETERY.x) < CEMETERY.hx + 4 && Math.abs(z - CEMETERY.z) < CEMETERY.hz + 4) return DISTRICTS.cemetery;
    if (this.riviera && x > RIVIERA.x0 - 10 && x < RIVIERA.x1 + 10 && z > RIVIERA.roadZ - 12) return DISTRICTS.riviera;
    const r = Math.max(Math.abs(x), Math.abs(z));
    if (r > URBAN_HALF + 8) return DISTRICTS.country;
    if (Math.abs(x) > HALF + ROAD / 2 || Math.abs(z) > HALF + ROAD / 2) {
      const ring = Math.ceil((r - HALF) / CELL);
      return ring >= 3 ? DISTRICTS.villas : DISTRICTS.suburb;
    }
    const row = THREE.MathUtils.clamp(Math.floor((z + HALF) / CELL), 0, GRID - 1);
    return districtForRow(row);
  }

  getSpawn() {
    return this.spawn || { x: blockCenter(SPAWN_COL), z: blockCenter(3) + BLOCK / 2 + 2, yaw: 0 };
  }

  /** Porta più vicina entro maxDist (misurata dal punto davanti all'ingresso). */
  nearestDoor(x, z, maxDist = 2.5) {
    let best = null;
    let bestD = maxDist;
    for (const d of this.doors) {
      if (d.active === false) continue; // casa di un amico non assegnata: porta chiusa
      const px = d.x + d.nx * 0.9;
      const pz = d.z + d.nz * 0.9;
      const dist = Math.hypot(x - px, z - pz);
      if (dist <= bestD) { bestD = dist; best = d; }
    }
    return best;
  }

  /** Punto esterno davanti alla porta (dove ricompare il giocatore uscendo). */
  /** Dove ti ritrovi uscendo da una porta (y = altezza del pavimento davanti alla porta, 0 al livello della strada). */
  doorExitSpot(door) {
    return { x: door.x + door.nx * 1.7, y: door.y || 0, z: door.z + door.nz * 1.7, facing: Math.atan2(door.nx, door.nz) };
  }

  /** Dove si ferma un taxi per una porta: davanti all'uscita o, se la porta è in cima a una scalinata, ai suoi piedi. */
  doorStop(door) {
    return door.stop ? { x: door.stop.x, y: 0, z: door.stop.z, facing: Math.PI } : this.doorExitSpot(door);
  }

  setVisible(v) {
    this.root.visible = v;
    this.sky.visible = v;
  }

  update(t, focus = null) {
    for (const ft of this.foodTrucks || []) ft.update(t, focus);
    // Fontane (acqua animata) ed edicole votive (lumini, fascio di luce più forte di notte)
    for (const f of this.fountains || []) f.f.update(t);
    for (const s of this.shrines || []) s.s.update(t, this.night || 0);
    if (this.riviera) this.riviera.update(t);
    if (this.cemetery) this.cemetery.update(t, this.night || 0);
    if (this.circuit) this.circuit.update(t, focus);
    if (this.fuel) this.fuel.update(t, this.night || 0);
    if (this.dmv) this.dmv.update(t, this.night || 0);
    if (this.roundabouts) this.roundabouts.update(t);
    for (let i = 0; i < this.doorRings.length; i++) {
      const r = this.doorRings[i];
      r.material.opacity = 0.32 + Math.sin(t * 2.6 + i) * 0.16;
      const s = 1 + Math.sin(t * 2.6 + i) * 0.05;
      r.scale.set(s, s, 1);
    }
  }

  dispose() {
    if (this.station) this.station.dispose();
    if (this.circuit) this.circuit.dispose();
    if (this.fuel) this.fuel.dispose();
    if (this.airport) this.airport.dispose();
    if (this.civic) this.civic.dispose();
    for (const b of this.bodies) this.physics.removeBody(b);
    this.bodies.length = 0;
    this.scene.remove(this.root);
    this.scene.remove(this.sky);
  }

  /**
   * Lontano da casa: la casa di famiglia della griglia diventa il Grand Hotel (stessa sagoma, nessuna estrazione
   * dal generatore). Insegna luminosa, tappeto rosso e piante all'ingresso; icona dell'albergo sulla mappa.
   */
  convertHomeToHotel() {
    const door = this.doors.find((d) => d.type === 'home');
    if (!door) return;
    const def = BUILDING_TYPES.hotel;
    door.type = 'hotel';
    door.id = `hotel-${this.doors.indexOf(door)}`;
    door.name = def.name;
    const g = new THREE.Group();
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.6), new THREE.MeshBasicMaterial({ map: signTexture(def.sign, def.signColor, def.signBg), toneMapped: false }));
    sign.position.set(0, 4.55, 0.16);
    const carpet = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.02, 3.2), new THREE.MeshStandardMaterial({ color: 0x8a1424, roughness: 0.9 }));
    carpet.position.set(0, 0.01, 1.7);
    carpet.receiveShadow = true;
    g.add(sign, carpet);
    const pot = new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.6 });
    const leaf = new THREE.MeshStandardMaterial({ color: 0x2f6b35, roughness: 0.9, flatShading: true });
    for (const sx of [-1, 1]) {
      const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.26, 0.7, 14), pot);
      vase.position.set(sx * 1.9, 0.35, 0.6);
      const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 1), leaf);
      bush.position.set(sx * 1.9, 1.05, 0.6);
      bush.castShadow = true;
      g.add(vase, bush);
      this.addStaticBox(door.x + sx * 1.9 * (door.nz < 0 ? -1 : 1), SIDEWALK_H + 0.5, door.z + door.nz * 0.6, 0.36, 0.5, 0.36);
    }
    g.position.set(door.x, SIDEWALK_H, door.z);
    if (door.nz < 0) g.rotation.y = Math.PI;
    this.root.add(g);
    this.mapData.hotel = { x: door.x, z: door.z, name: def.name };
    // I negozi aggiunti dopo la città si orientano ancora sulla casa: stessa città, stessi indirizzi
    this.homeAnchor = this.mapData.home;
    this.mapData.home = null;
    this.hotelDoor = door;
  }
}

/* =====================================================================
   Ciclo giorno / notte
   ===================================================================== */
export class DayCycle {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.hemi = new THREE.HemisphereLight(0xcfe6ff, 0x4a4438, 1.0);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const s = 70;
    Object.assign(this.sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 400 });
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.035;
    this.shadowHalf = this.shadowSpan = s;
    scene.add(this.sun, this.sun.target);
    this.fog = new THREE.Fog(0xcfe3f5, 60, 420);
    scene.fog = this.fog;
    this._dir = new THREE.Vector3();
    this._snap = new THREE.Vector3();
    this._lightM = new THREE.Matrix4();
    this._lightInv = new THREE.Matrix4();
    this._up = new THREE.Vector3(0, 1, 0);
    this._origin = new THREE.Vector3();
    this.exposure = 1;

    // Luci reali dei lampioni: un piccolo gruppo di PointLight assegnate di notte ai lampioni più vicini
    this.lampLights = [];
    for (let i = 0; i < 6; i++) {
      // Sempre nella scena (intensità 0 di giorno): cambiare il numero di luci visibili ricompila gli shader
      const l = new THREE.PointLight(0xffc98a, 0, 22, 2);
      l.position.set(0, -500, 0);
      scene.add(l);
      this.lampLights.push(l);
    }
    this.lampTimer = 0;

    // Stelle (visibili solo di notte), agganciate al cielo
    const starGeo = new THREE.BufferGeometry();
    const pts = [];
    const rnd = seededRandom(0x57a12 >>> 0);
    for (let i = 0; i < 1400; i++) {
      const u = rnd() * 2 - 1, th = rnd() * Math.PI * 2;
      const y = Math.abs(u) * 0.95 + 0.05;
      const r = Math.sqrt(1 - y * y);
      pts.push(Math.cos(th) * r * 850, y * 850, Math.sin(th) * r * 850);
    }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false });
    this.stars = new THREE.Points(starGeo, this.starMat);
    this.stars.frustumCulled = false;
    world.sky.add(this.stars);

    this.palette = {
      nightTop: new THREE.Color(0x050914), nightBottom: new THREE.Color(0x141c33),
      dawnTop: new THREE.Color(0x3a4f86), dawnBottom: new THREE.Color(0xf2a36b),
      dayTop: new THREE.Color(0x3b7bd6), dayBottom: new THREE.Color(0xcfe3f5),
    };
    this._top = new THREE.Color();
    this._bottom = new THREE.Color();
    this._white = new THREE.Color(0xffffff);
    this._pdir = new THREE.Vector3();
    this._saved = null; // luce salvata durante un passaggio-portale (finestre del Grand Hotel)
    this.portalEnvDay = -1;
    this.portalEnvDusk = -1;
    this.indoor = false;
    this.shadowsEnabled = true;
    this.pmrem = null;
    // Qualità grafica (graphics-quality.js): riflessi del cielo, passo di aggiornamento della mappa d'ambiente,
    // distanza della nebbia
    this.reflections = true;
    this.envStep = 0.05;
    this.fogScale = 1;
  }

  /** Riflessi PBR: mappa d'ambiente generata dal cielo (aggiornata quando cambia la luce). */
  setupEnvironment(renderer) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envScene = new THREE.Scene();
    this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), this.world.sky.material));
    this.envGround = new THREE.Mesh(new THREE.CircleGeometry(9.5, 32), new THREE.MeshBasicMaterial({ color: 0x404040 }));
    this.envGround.rotation.x = -Math.PI / 2;
    this.envGround.position.y = -0.5;
    this.envScene.add(this.envGround);
    const indoor = new THREE.Scene();
    indoor.add(new THREE.Mesh(new THREE.SphereGeometry(10, 16, 8), new THREE.MeshBasicMaterial({ color: 0x5a524a, side: THREE.BackSide })));
    const light = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.MeshBasicMaterial({ color: 0xfff3e0 }));
    light.rotation.x = Math.PI / 2;
    light.position.y = 8;
    indoor.add(light);
    this.indoorEnv = this.pmrem.fromScene(indoor, 0.04);
    for (const m of indoor.children) { m.geometry.dispose(); m.material.dispose(); }
    this.envTarget = null;
    this.lastEnvDay = -1;
    this.lastEnvDusk = -1;
  }

  updateEnvironment(day, dusk) {
    if (!this.pmrem) return;
    if (this.indoor) {
      this.scene.environment = this.envOverride || this.indoorEnv.texture; // envOverride: aereo in volo visto da fuori
      this.lastEnvDay = -1;
      return;
    }
    if (!this.reflections) {
      // Riflessi spenti: niente mappa d'ambiente all'aperto (più luce emisferica in applySky)
      this.scene.environment = null;
      this.lastEnvDay = -1;
      return;
    }
    if (this.envTarget && Math.abs(day - this.lastEnvDay) < this.envStep && Math.abs(dusk - this.lastEnvDusk) < this.envStep * 1.6) {
      this.scene.environment = this.envTarget.texture;
      return;
    }
    this.lastEnvDay = day;
    this.lastEnvDusk = dusk;
    this.portalEnvDay = day;
    this.portalEnvDusk = dusk;
    this.envGround.material.color.setScalar(0.04 + day * 0.22);
    const rt = this.pmrem.fromScene(this.envScene, 0.03);
    if (this.envTarget) this.envTarget.dispose();
    this.envTarget = rt;
    this.scene.environment = rt.texture;
  }

  /** Riflessi dell'aperto visti dalla hall del Grand Hotel: envTarget rigenerata anche al chiuso, se la luce cambia. */
  portalEnv(hour) {
    if (!this.pmrem) return;
    const L = this.skyAt(hour);
    if (this.envTarget && Math.abs(L.day - this.portalEnvDay) < 0.05 && Math.abs(L.dusk - this.portalEnvDusk) < 0.08) return;
    this.portalEnvDay = L.day;
    this.portalEnvDusk = L.dusk;
    const sky = this.world.skyUniforms;
    sky.top.value.copy(this._top);
    sky.bottom.value.copy(this._bottom);
    sky.sunDir.value.copy(this._dir);
    sky.sunColor.value.setRGB(1, 0.85 + L.day * 0.1, 0.7 + L.day * 0.2).multiplyScalar(L.day > 0.02 ? 1 : 0);
    this.envGround.material.color.setScalar(0.04 + L.day * 0.22);
    const rt = this.pmrem.fromScene(this.envScene, 0.03);
    if (this.envTarget) this.envTarget.dispose();
    this.envTarget = rt;
  }

  /** hour: 0..24 */
  update(hour, focus) {
    if (this.indoor) {
      // Dentro un edificio: niente sole, solo luce diffusa di base (le luci le fornisce l'interno).
      this.sun.intensity = 0;
      this.sun.castShadow = false;
      this.hemi.intensity = 0.08;
      this.hemi.color.set(0xffffff);
      this.fog.far = 2000;
      this.exposure = 1;
      for (const l of this.lampLights) l.intensity = 0;
      this.updateEnvironment(1, 0);
      return { day: 1, night: 0 };
    }
    this.sun.castShadow = this.shadowsEnabled;
    const L = this.skyAt(hour);
    const { elev, day, dusk } = L;
    const exposure = this.applySky(L, focus);

    // Sole (o luna) che segue il giocatore per le ombre. Il centro della shadow camera viene agganciato
    // alla griglia dei texel della shadow map nello spazio della luce: le ombre non "tremolano" camminando.
    const sunUp = elev > -0.05;
    const lightDir = sunUp ? this._dir : this._dir.clone().negate().setY(Math.abs(this._dir.y) + 0.3).normalize();
    this._lightM.lookAt(this._origin, lightDir, this._up);
    this._lightInv.copy(this._lightM).invert();
    const texel = (this.shadowSpan * 2) / this.sun.shadow.mapSize.x;
    this._snap.set(focus.x, focus.y, focus.z).applyMatrix4(this._lightInv);
    this._snap.x = Math.round(this._snap.x / texel) * texel;
    this._snap.y = Math.round(this._snap.y / texel) * texel;
    this._snap.applyMatrix4(this._lightM);
    this.sun.position.set(this._snap.x + lightDir.x * 150, this._snap.y + lightDir.y * 150, this._snap.z + lightDir.z * 150);
    this.sun.target.position.copy(this._snap);
    this.sun.target.updateMatrixWorld();
    this.updateEnvironment(day, dusk);
    const night = 1 - day;
    this.updateLampLights(focus, night);
    this.exposure = exposure;
    return { day, night };
  }

  /** Direzione del sole (this._dir) e colori del cielo (this._top, this._bottom) all'ora data (0..24). */
  skyAt(hour) {
    const angle = ((hour - 6) / 24) * Math.PI * 2; // 6:00 alba, 12:00 zenit, 18:00 tramonto
    const elev = Math.sin(angle);
    this._dir.set(Math.cos(angle) * 0.8, elev, 0.45).normalize();
    const day = THREE.MathUtils.smoothstep(elev, -0.12, 0.25);
    const dusk = Math.max(0, 1 - Math.abs(elev) / 0.3) * (elev > -0.2 ? 1 : 0);
    const p = this.palette;
    this._top.copy(p.nightTop).lerp(p.dayTop, day).lerp(p.dawnTop, dusk * 0.5);
    this._bottom.copy(p.nightBottom).lerp(p.dayBottom, day).lerp(p.dawnBottom, dusk * 0.7);
    return { elev, day, dusk };
  }

  /**
   * Luce all'aperto di skyAt: cielo e stelle centrati su focus, nebbia, colore e intensità di sole e luce
   * emisferica, finestre e lampioni accesi di sera. Ritorna l'esposizione (un filo più alta di notte, più bassa
   * a mezzogiorno pieno). Solo valori: nessuno shader da ricompilare.
   */
  applySky(L, focus) {
    const { elev, day, dusk } = L;
    const sky = this.world.skyUniforms;
    sky.top.value.copy(this._top);
    sky.bottom.value.copy(this._bottom);
    sky.sunDir.value.copy(this._dir);
    sky.sunColor.value.setRGB(1, 0.85 + day * 0.1, 0.7 + day * 0.2).multiplyScalar(day > 0.02 ? 1 : 0);
    this.fog.color.copy(this._bottom);
    // Nebbia legata all'ora: più vicina di notte e con la foschia dell'alba e del tramonto; il preset grafico la
    // allontana o l'avvicina (fogScale)
    this.fog.near = 90 * this.fogScale;
    this.fog.far = (750 + day * 950) * (1 - dusk * 0.18) * this.fogScale;
    // Il cielo (con le stelle) è centrato sul giocatore: niente bordi visibili ai margini della mappa
    this.world.sky.position.set(focus.x, 0, focus.z);
    this.starMat.opacity = THREE.MathUtils.clamp((0.45 - day) * 2.2, 0, 0.9);
    const sunUp = elev > -0.05;
    this.sun.intensity = sunUp ? 0.4 + day * 2.4 : 0.35;
    this.sun.color.setRGB(1, 0.75 + day * 0.2, 0.55 + day * 0.35);
    if (!sunUp) this.sun.color.set(0x8fa6d8);
    // Con la mappa d'ambiente attiva la luce emisferica serve meno
    this.hemi.intensity = this.pmrem && this.reflections ? 0.18 + day * 0.5 : 0.35 + day * 0.85;
    this.hemi.color.copy(this._top).lerp(this._white, 0.4);
    // Finestre e lampioni accesi di sera
    const night = 1 - day;
    for (const m of this.world.windowMaterials) m.emissiveIntensity = night * 0.55;
    if (this.world.lampHeadMat) this.world.lampHeadMat.emissiveIntensity = night * 2.2;
    if (this.world.doorLampMat) this.world.doorLampMat.emissiveIntensity = 0.4 + night * 1.8;
    return 0.92 + night * 0.16 + dusk * 0.06;
  }

  /* ---------- Finestre-portale del Grand Hotel (portal.js): la luce dell'altro lato per un passaggio ---------- */
  portalSave() {
    const s = this._saved || (this._saved = {
      sunC: new THREE.Color(), sunP: new THREE.Vector3(), sunT: new THREE.Vector3(),
      hemiC: new THREE.Color(), hemiG: new THREE.Color(), fogC: new THREE.Color(),
      lamps: this.lampLights.map(() => ({ p: new THREE.Vector3(), i: 0 })),
    });
    this.lampLights.forEach((l, i) => { s.lamps[i].p.copy(l.position); s.lamps[i].i = l.intensity; });
    s.sunI = this.sun.intensity;
    s.sunC.copy(this.sun.color);
    s.sunP.copy(this.sun.position);
    s.sunT.copy(this.sun.target.position);
    s.hemiI = this.hemi.intensity;
    s.hemiC.copy(this.hemi.color);
    s.hemiG.copy(this.hemi.groundColor);
    s.fogC.copy(this.fog.color);
    s.fogN = this.fog.near;
    s.fogF = this.fog.far;
    s.env = this.scene.environment;
  }

  /**
   * Dalla hall verso la strada: luce all'aperto dell'ora data attorno al punto `at` (senza ombre) e, di sera,
   * i lampioni `lamps` accesi (le stesse 6 luci, spostate). Ritorna l'esposizione.
   */
  portalOutdoor(hour, at, lamps = null) {
    this.portalSave();
    const L = this.skyAt(hour);
    const exposure = this.applySky(L, at);
    const night = 1 - L.day;
    const k = night > 0.35 ? 38 * Math.min(1, (night - 0.35) * 2.5) : 0;
    this.lampLights.forEach((l, i) => {
      const p = lamps && lamps[i];
      if (p) l.position.copy(p);
      l.intensity = p ? k * (p.k ?? 1) : 0;
    });
    const dir = L.elev > -0.05 ? this._dir : this._pdir.copy(this._dir).negate().setY(Math.abs(this._dir.y) + 0.3).normalize();
    this.sun.target.position.copy(at);
    this.sun.position.copy(at).addScaledVector(dir, 150);
    this.portalMatrices();
    this.scene.environment = this.envTarget && this.reflections ? this.envTarget.texture : null;
    return exposure;
  }

  /** Matrici di sole, bersaglio, lampioni e cielo spostati (i passaggi di portal.js non aggiornano tutta la scena). */
  portalMatrices() {
    this.sun.updateMatrixWorld();
    this.sun.target.updateMatrixWorld();
    for (const l of this.lampLights) l.updateMatrixWorld();
    this.world.sky.updateMatrixWorld();
  }

  /** Dalla strada verso la hall: luce calda d'interno, niente sole. Ritorna l'esposizione. */
  portalIndoor() {
    this.portalSave();
    this.sun.intensity = 0;
    this.hemi.intensity = 1.1;
    this.hemi.color.set(0xfff1dc);
    this.hemi.groundColor.set(0x4a3c30);
    this.fog.near = 400;
    this.fog.far = 2000;
    if (this.indoorEnv) this.scene.environment = this.indoorEnv.texture;
    return 1;
  }

  /** Rimette la luce salvata da portalOutdoor / portalIndoor. */
  portalRestore() {
    const s = this._saved;
    if (!s) return;
    this.sun.intensity = s.sunI;
    this.sun.color.copy(s.sunC);
    this.sun.position.copy(s.sunP);
    this.sun.target.position.copy(s.sunT);
    this.hemi.intensity = s.hemiI;
    this.hemi.color.copy(s.hemiC);
    this.hemi.groundColor.copy(s.hemiG);
    this.fog.color.copy(s.fogC);
    this.fog.near = s.fogN;
    this.fog.far = s.fogF;
    this.scene.environment = s.env;
    this.lampLights.forEach((l, i) => { l.position.copy(s.lamps[i].p); l.intensity = s.lamps[i].i; });
    this.portalMatrices();
  }

  /** Accende luci reali sui lampioni più vicini al giocatore (illuminano strada, auto e personaggi). */
  updateLampLights(focus, night) {
    const on = night > 0.35 && !this.indoor;
    this.lampTimer -= 1 / 60;
    if (on && this.lampTimer <= 0) {
      this.lampTimer = 0.5;
      const pts = this.world.lampPoints;
      const best = [];
      for (const p of pts) {
        // Dentro i grandi edifici ogni punto luce vale solo sul suo piano
        if (p.y0 !== undefined && (focus.y < p.y0 || focus.y > p.y1)) continue;
        const d = (p.x - focus.x) ** 2 + (p.z - focus.z) ** 2;
        if (d > 70 * 70) continue;
        best.push([d, p]);
      }
      best.sort((a, b) => a[0] - b[0]);
      this.lampLights.forEach((l, i) => {
        const b = best[i];
        if (b) l.position.copy(b[1]);
        l.userData.active = !!b;
        l.userData.k = b && b[1].k !== undefined ? b[1].k : 1; // punti luce più deboli sotto le coperture chiare
      });
    }
    const k = on ? 38 * Math.min(1, (night - 0.35) * 2.5) : 0;
    for (const l of this.lampLights) l.intensity = l.userData.active ? k * l.userData.k : 0;
  }

  /** Ombre: accese o spente, risoluzione della shadow map e metà del lato coperto attorno al giocatore (m). */
  setShadows(enabled, size = 2048, range = 70) {
    this.shadowsEnabled = enabled;
    this.sun.castShadow = enabled && !this.indoor;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    }
    if (range !== this.shadowHalf) {
      this.shadowHalf = range;
      this.fitShadows();
    }
  }

  /** Primo piano (valigia o cassetto aperto): la shadow map copre solo `range` metri attorno al giocatore, null = normale. */
  setCloseShadows(range = null) {
    if ((this.shadowClose || null) === range) return;
    this.shadowClose = range;
    this.fitShadows();
  }

  fitShadows() {
    const sh = this.sun.shadow, r = this.shadowSpan = this.shadowClose ? Math.min(this.shadowClose, this.shadowHalf) : this.shadowHalf;
    Object.assign(sh.camera, { left: -r, right: r, top: r, bottom: -r });
    sh.camera.updateProjectionMatrix();
    // Stessa nitidezza per texel: il bias normale segue la dimensione del texel (da vicino servono ombre di contatto)
    sh.normalBias = 0.035 * (r / 70) * (2048 / sh.mapSize.x) ** 0.5;
    sh.bias = this.shadowClose ? -0.00001 : -0.0003;
  }

  /** Riflessi PBR del cielo all'aperto (mappa d'ambiente) e passo di aggiornamento quando cambia la luce. */
  setReflections(on, step = 0.05) {
    this.envStep = step;
    if (on === this.reflections) return;
    this.reflections = on;
    this.lastEnvDay = -1;
  }

  dispose() {
    this.scene.remove(this.hemi, this.sun, this.sun.target, ...this.lampLights);
    this.stars.geometry.dispose();
    this.starMat.dispose();
    this.scene.fog = null;
    this.scene.environment = null;
    if (this.envTarget) this.envTarget.dispose();
    if (this.indoorEnv) this.indoorEnv.dispose();
    if (this.envScene) { for (const m of this.envScene.children) m.geometry.dispose(); this.envGround.material.dispose(); }
    if (this.pmrem) this.pmrem.dispose();
  }
}
