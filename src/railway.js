// Stazione ferroviaria internazionale a ovest della città: fascio di 6 binari con tre banchine a isola e pensiline,
// atrio di testa coperto con tabellone delle partenze, biglietteria ed emettitrici, fabbricato viaggiatori con
// galleria ad archi e orologio, piazzale con taxi, autonoleggio e street food, e la galleria a nord da cui entrano
// ed escono i treni. Qui ci sono solo il mondo, i treni e i dati (tratte, prezzi, orari): biglietti, salita a bordo,
// viaggio in carrozza, noleggio e albergo sono in journey.js. Costruita dopo la città con un generatore separato:
// la disposizione della città e i salvataggi non cambiano.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { CITIES, getCity, priceMult } from './birthdata.js';
import { makePerson, HumanAnimator, randomLook } from './characters.js';
import { benchSeatPoint } from './benches.js';
import { tr, getLocale } from './i18n.js';
import { GROUPS } from './playerstate.js';
import { audio } from './audio.js';
import { buildRailOutside } from './railoutside.js';

const smoothstep = THREE.MathUtils.smoothstep;
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });
const GAME_MIN_PER_SEC = 0.4; // come in game.js: 1 giorno di gioco = 1 ora reale

/* =====================================================================
   Geometria (coordinate del mondo)
   ===================================================================== */
/**
 * Binari in direzione nord-sud: i treni entrano dalla galleria (z = tunnelZ, oltre il confine giocabile) e si fermano
 * davanti ai paraurti dell'atrio di testa. Banchine alte 55 cm con rampa verso l'atrio; il fabbricato viaggiatori
 * guarda a sud, sul piazzale dove arriva la strada d'accesso (z = roadZ, dalla circonvallazione esterna).
 */
export const STATION = {
  x: -578,
  tracks: [-598.05, -587.75, -583.15, -572.85, -568.25, -557.95], // binari 1-6
  platforms: [{ x: -592.9, tracks: [0, 1] }, { x: -578, tracks: [2, 3] }, { x: -563.1, tracks: [4, 5] }],
  platW: 7, platH: 0.55, platZ0: -196, platZ1: -386, rampZ: -190,
  bufZ: -192, stopZ: -199,
  hallZ0: -190, hallZ1: -174,
  bldZ0: -174, bldZ1: -158, bx0: -614, bx1: -542,
  courtZ0: -158, courtZ1: -87, cx0: -626, cx1: -532, // piazzale: marciapiede, strada, parcheggi (railoutside.js)
  roadZ: -145, roadX1: -442,
  sqZ: -137, bendX: -504, turnX: -614, // strada del piazzale: mezzeria, inizio della curva d'accesso, rotonda in fondo
  tunnelZ: -706,
  railTop: 0.4,
};

/** 1 su piazzale, fascio binari fino alla galleria e strada d'accesso (terreno in piano), 0 lontano. */
export function stationMask(x, z) {
  const S = STATION;
  const dx1 = Math.max(0, Math.max(S.cx0 - x, x - S.cx1));
  const dz1 = Math.max(0, Math.max(-208 - z, z - S.courtZ1));
  const yard = 1 - smoothstep(Math.hypot(dx1, dz1), 2, 28);
  const dx2 = Math.max(0, Math.abs(x - S.x) - 28);
  const dz2 = Math.max(0, Math.max(S.tunnelZ - 6 - z, z + 200));
  const line = 1 - smoothstep(Math.hypot(dx2, dz2), 2, 24);
  let road = 0;
  if (x > S.cx1 - 6 && x < S.roadX1 + 16) road = 1 - smoothstep(Math.abs(z - S.roadZ), 10, 24);
  // Curva con cui la strada d'accesso si abbassa verso il centro del piazzale
  road = Math.max(road, 1 - smoothstep(Math.hypot(Math.max(0, S.cx1 - 8 - x, x - (S.cx1 + 34)), Math.max(0, S.courtZ0 - z, z + 125)), 2, 22));
  return Math.max(yard, line, road);
}

/** Collina sopra l'imbocco della galleria (oltre il confine giocabile): nasconde i treni che entrano ed escono. */
export function stationBerm(x, z) {
  const S = STATION;
  if (z > S.tunnelZ - 3) return 0;
  const kz = smoothstep(S.tunnelZ - 3 - z, 0, 20);
  const kx = 1 - smoothstep(Math.abs(x - S.x), 45, 100);
  return 24 * kz * kx;
}

/* =====================================================================
   Tratte, prezzi e orari
   ===================================================================== */
export const STATION_NAMES = {
  napoli: 'Napoli Centrale', newyork: 'New York Penn Station', tokyo: 'Tokyo Station', rio: 'Central do Brasil',
  berlino: 'Berlin Hauptbahnhof', lagos: 'Lagos Terminus', mumbai: 'Chhatrapati Shivaji Terminus', cdmx: 'Estación Buenavista',
  mosca: 'Belorussky Vokzal', sydney: 'Sydney Central', cairo: 'Ramses Station', londra: 'London St Pancras',
  seoul: 'Seoul Station', buenosaires: 'Estación Retiro', parigi: 'Paris Gare de Lyon', istanbul: 'Sirkeci Garı',
  losangeles: 'Los Angeles Union Station', johannesburg: 'Johannesburg Park Station',
  // Capoluoghi di regione italiani
  torino: 'Torino Porta Nuova', aosta: 'Stazione di Aosta', milano: 'Milano Centrale', trento: 'Stazione di Trento',
  venezia: 'Venezia Santa Lucia', trieste: 'Trieste Centrale', genova: 'Genova Piazza Principe', bologna: 'Bologna Centrale',
  firenze: 'Firenze Santa Maria Novella', ancona: 'Stazione di Ancona', perugia: 'Perugia Fontivegge', roma: 'Roma Termini',
  laquila: "Stazione dell'Aquila", campobasso: 'Stazione di Campobasso', bari: 'Bari Centrale', potenza: 'Potenza Centrale',
  catanzaro: 'Catanzaro Lido', palermo: 'Palermo Centrale', cagliari: 'Stazione di Cagliari',
  // Capitali europee
  tirana: 'Stacioni i Tiranës', andorra: 'Andorra la Vella Estació', vienna: 'Wien Hauptbahnhof', minsk: 'Minsk-Pasažyrski',
  bruxelles: 'Bruxelles-Midi / Brussel-Zuid', sarajevo: 'Željeznička stanica Sarajevo', sofia: 'Tsentralna gara Sofia',
  zagabria: 'Zagreb Glavni kolodvor', praga: 'Praha hlavní nádraží', copenaghen: 'København H', tallinn: 'Balti jaam',
  helsinki: 'Helsingin päärautatieasema', atene: 'Athína Larissa', budapest: 'Budapest-Keleti', dublino: 'Dublin Heuston',
  riga: 'Rīgas Centrālā stacija', vaduz: 'Schaan-Vaduz', vilnius: 'Vilniaus geležinkelio stotis', lussemburgo: 'Gare de Luxembourg',
  chisinau: 'Gara Chișinău', monaco: 'Gare de Monaco-Monte-Carlo', podgorica: 'Željeznička stanica Podgorica',
  amsterdam: 'Amsterdam Centraal', skopje: 'Železnička stanica Skopje', oslo: 'Oslo S', varsavia: 'Warszawa Centralna',
  lisbona: 'Lisboa Santa Apolónia', bucarest: 'București Nord', belgrado: 'Beograd Centar', bratislava: 'Bratislava hlavná stanica',
  lubiana: 'Ljubljana železniška postaja', madrid: 'Madrid Puerta de Atocha', stoccolma: 'Stockholm Centralstation',
  berna: 'Bern Bahnhof', kiev: 'Kyiv-Pasazhyrskyi', pristina: 'Stacioni i Prishtinës', vaticano: 'Stazione di Città del Vaticano',
};
export const stationName = (id) => STATION_NAMES[id] || `${getCity(id).city} Centrale`;

/**
 * Città collegate da linee ferroviarie internazionali; le altre (isole, città senza ferrovia verso l'estero) si
 * raggiungono con treno per l'aeroporto + volo. In Europa oltre max km di binario si vola comunque.
 */
const RAIL_NETWORKS = [
  { max: 3200, cities: ['napoli', 'berlino', 'parigi', 'londra', 'mosca', 'istanbul',
    'torino', 'aosta', 'milano', 'trento', 'venezia', 'trieste', 'genova', 'bologna', 'firenze', 'ancona', 'perugia', 'roma',
    'laquila', 'campobasso', 'bari', 'potenza', 'catanzaro', 'palermo', 'vaticano', 'sanmarino',
    'vienna', 'minsk', 'bruxelles', 'sarajevo', 'sofia', 'zagabria', 'praga', 'copenaghen', 'tallinn', 'helsinki', 'atene',
    'budapest', 'riga', 'vaduz', 'vilnius', 'lussemburgo', 'chisinau', 'monaco', 'podgorica', 'amsterdam', 'skopje', 'oslo',
    'varsavia', 'lisbona', 'bucarest', 'belgrado', 'bratislava', 'lubiana', 'madrid', 'stoccolma', 'berna', 'kiev', 'pristina'] },
  { max: Infinity, cities: ['newyork', 'losangeles'] },
];

export const TRAIN_TYPES = {
  AV: { name: 'Alta Velocità', style: 'av', base: 9500, span: 400 },
  EC: { name: 'EuroCity', style: 'ec', base: 30, span: 170 },
  NJ: { name: 'Treno Notte', style: 'nj', base: 400, span: 99 },
  RE: { name: 'Express Aeroporto', style: 're', base: 3100, span: 800 },
};

export function haversineKm(a, b) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Collegamento tra due città: treno diretto (stessa rete: Alta Velocità, EuroCity o Treno Notte con cuccetta) oppure
 * treno per l'aeroporto + volo. Prezzi in euro per la 2ª e la 1ª classe (in volo: economy e business), ore di viaggio.
 */
export function routeInfo(fromId, toId) {
  const A = getCity(fromId), B = getCity(toId);
  const gc = haversineKm(A, B);
  const railKm = Math.round(gc * 1.22);
  const k = priceMult(A); // biglietti secondo il prestigio della città di partenza
  if (RAIL_NETWORKS.some((n) => n.cities.includes(fromId) && n.cities.includes(toId) && railKm <= n.max)) {
    const km = railKm;
    const hours = km / 150 + 0.5;
    const code = hours >= 9 ? 'NJ' : km > 300 ? 'AV' : 'EC';
    const p2 = Math.round((19 + km * 0.085) * k);
    return { kind: 'rail', km, hours, code, night: code === 'NJ', price: { 2: p2, 1: Math.round(p2 * 1.6) } };
  }
  const km = Math.round(gc);
  const flight = km / 820 + 0.6;
  const p2 = Math.round((95 + km * 0.062) * k);
  return { kind: 'air', km, hours: flight + 2.2, flight, code: 'RE', night: false, price: { 2: p2, 1: Math.round(p2 * 2.4) } };
}

/** Orario: una partenza ogni 20 minuti di gioco, a rotazione sui 6 binari (ogni binario ogni 120 minuti). */
export const SLOT_MIN = 20;
export const ARRIVE_LEAD = 26; // il treno esce dalla galleria 26 minuti prima della partenza…
export const DWELL_MIN = 10; // …ed è fermo in banchina negli ultimi 10 (imbarco)
export const RUN_MIN = 16; // minuti di gioco per entrare o uscire dalla stazione
const TRACK_CYCLE = [0, 2, 4, 1, 3, 5];

function hash32(n) {
  n = (n ^ 61) ^ (n >>> 16);
  n = (n + (n << 3)) | 0;
  n ^= n >>> 4;
  n = Math.imul(n, 0x27d4eb2d);
  n ^= n >>> 15;
  return n >>> 0;
}
function cityHash(id) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Partenza numero s (minuti assoluti di gioco = s · 20): destinazione, treno, binario. */
export function slotInfo(cityId, s, override = null) {
  let dest = override;
  if (!dest) {
    const h = hash32((s * 7919) ^ cityHash(cityId));
    const others = CITIES.filter((c) => c.id !== cityId);
    const rail = others.filter((c) => routeInfo(cityId, c.id).kind === 'rail');
    // Due partenze su tre verso le città raggiungibili in treno (se ce ne sono), le altre verso l'aeroporto
    const pool = rail.length && h % 3 !== 2 ? rail : others;
    dest = pool[(h >>> 3) % pool.length].id;
  }
  const route = routeInfo(cityId, dest);
  const T = TRAIN_TYPES[route.code];
  const num = T.base + (hash32(s * 31 + 7) % T.span);
  return { s, dep: s * SLOT_MIN, track: TRACK_CYCLE[((s % TRACK_CYCLE.length) + TRACK_CYCLE.length) % TRACK_CYCLE.length], dest, kind: route.kind, code: route.code, num, route };
}

/** "14:40" per un minuto assoluto di gioco. */
export function clockOf(absMin) {
  const m = ((Math.round(absMin) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Nome della destinazione sul tabellone: la città, oppure "Aeroporto ✈ città" per treno + volo. */
export function destLabel(info) {
  const city = tr(getCity(info.dest).city);
  return info.kind === 'air' ? `${tr('Aeroporto')} ✈ ${city}` : city;
}

/* ---------- Albergo (prezzo secondo il prestigio della città) ---------- */
export const hotelPrice = (city) => Math.max(25, Math.round((80 * priceMult(city)) / 5) * 5);

/* =====================================================================
   Utilità di costruzione
   ===================================================================== */
/** Geometrie unite per materiale (con UV): poche draw call per tutto l'arredo della stazione (e della carrozza). */
export class Batch {
  constructor() {
    this.buckets = new Map();
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3(1, 1, 1);
  }

  add(mat, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, uv = null) {
    this._e.set(rx, ry, rz);
    this._q.setFromEuler(this._e);
    this._p.set(x, y, z);
    this._m.compose(this._p, this._q, this._s);
    geo.applyMatrix4(this._m);
    if (uv && geo.attributes.uv) {
      const a = geo.attributes.uv;
      for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * uv[0], a.getY(i) * uv[1]);
    }
    if (!this.buckets.has(mat)) this.buckets.set(mat, []);
    this.buckets.get(mat).push(geo);
  }

  box(mat, w, h, d, x, y, z, ry = 0, uv = null) { this.add(mat, new THREE.BoxGeometry(w, h, d), x, y, z, 0, ry, 0, uv); }

  cyl(mat, rt, rb, h, seg, x, y, z, rx = 0, ry = 0, rz = 0) { this.add(mat, new THREE.CylinderGeometry(rt, rb, h, seg), x, y, z, rx, ry, rz); }

  /** Unisce e restituisce le coppie [materiale, geometria] (senza creare mesh). */
  merge() {
    const out = [];
    for (const [mat, geos] of this.buckets) {
      let vCount = 0, iCount = 0;
      for (const g of geos) { vCount += g.attributes.position.count; iCount += g.index ? g.index.count : g.attributes.position.count; }
      const pos = new Float32Array(vCount * 3), nor = new Float32Array(vCount * 3), uvs = new Float32Array(vCount * 2);
      const idx = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
      let vo = 0, io = 0;
      for (const g of geos) {
        const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
        pos.set(p.array.subarray(0, p.count * 3), vo * 3);
        if (n) nor.set(n.array.subarray(0, n.count * 3), vo * 3);
        if (u) uvs.set(u.array.subarray(0, u.count * 2), vo * 2);
        if (g.index) { for (let k = 0; k < g.index.count; k++) idx[io + k] = g.index.array[k] + vo; io += g.index.count; }
        else { for (let k = 0; k < p.count; k++) idx[io + k] = vo + k; io += p.count; }
        vo += p.count;
        g.dispose();
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      geo.computeBoundingSphere();
      out.push([mat, geo]);
    }
    this.buckets.clear();
    return out;
  }

  build(parent, shadows = true) {
    const meshes = [];
    for (const [mat, geo] of this.merge()) {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = shadows && !mat.transparent;
      m.receiveShadow = true;
      parent.add(m);
      meshes.push(m);
    }
    return meshes;
  }
}

export function canvasTex(makeCanvas, w, h, draw, repeat = [1, 1], srgb = true) {
  const c = makeCanvas(w, h);
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 4;
  return t;
}

function repeated(tex, rx, ry) {
  const t = tex.clone();
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}

/* =====================================================================
   Treni: modelli procedurali (Alta Velocità, EuroCity, Treno Notte, Express Aeroporto)
   ===================================================================== */
const TRAIN_STYLES = {
  av: { paint: 0xf2f3f5, band: 0xc8102e, roof: 0x8d949b, skirt: 0x2b2f35, door: 0xd8dce1, cars: [['nose', 20], ['coach', 24], ['coach', 24], ['coach', 24], ['coach', 24], ['nose', 20]] },
  ec: { paint: 0xe6e9ec, band: 0x1f5fae, roof: 0x7d848b, skirt: 0x30343a, door: 0xc7ccd2, cars: [['cab', 24.5], ['coach', 24.5], ['coach', 24.5], ['coach', 24.5], ['coach', 24.5], ['loco', 19]] },
  nj: { paint: 0x1b2b4f, band: 0xd4a52a, roof: 0x5c6168, skirt: 0x202329, door: 0x2c3e66, cars: [['cab', 26], ['coach', 26], ['coach', 26], ['coach', 26], ['loco', 19]] },
  re: { paint: 0xf4f5f2, band: 0x2a9d5c, roof: 0x8d949b, skirt: 0x2b2f35, door: 0x2a9d5c, cars: [['cab', 25], ['coach', 25], ['cab', 25]] },
};
const BODY_W = 1.46, BODY_Y0 = 1.12, BODY_TOP = 4.05, BODY_CY = 2.6;

function bodyShape() {
  const s = new THREE.Shape();
  const w = BODY_W, y0 = BODY_Y0, y1 = 3.35, top = BODY_TOP;
  s.moveTo(-w + 0.12, y0);
  s.lineTo(w - 0.12, y0);
  s.quadraticCurveTo(w, y0, w, y0 + 0.14);
  s.lineTo(w, y1);
  s.quadraticCurveTo(w - 0.04, top - 0.16, w - 0.62, top);
  s.lineTo(-w + 0.62, top);
  s.quadraticCurveTo(-w + 0.04, top - 0.16, -w, y1);
  s.lineTo(-w, y0 + 0.14);
  s.quadraticCurveTo(-w, y0, -w + 0.12, y0);
  return s;
}

/**
 * Muso del treno ricavato dalla sezione della cassa: anelli sempre più stretti e bassi fino alla punta (Alta Velocità)
 * oppure cabina corta e squadrata con frontale piatto (locomotive, carrozze pilota, elettrotreni). Due gruppi di
 * materiale: 0 = vernice, 1 = parabrezza.
 */
function noseGeometry(pts, len, dir, blunt) {
  const rings = blunt ? 6 : 16, n = pts.length;
  const pos = [], body = [], glass = [];
  const ring = (t) => {
    const fw = blunt ? 1 - 0.1 * t * t : Math.pow(Math.max(0, 1 - t ** 2.1), 0.5);
    const fh = blunt ? 1 - 0.16 * t ** 3 : Math.pow(Math.max(0, 1 - t ** 1.7), 0.55);
    const drop = blunt ? 0.12 * t * t : 0.95 * t * t;
    for (const p of pts) pos.push(p.x * fw, BODY_CY + (p.y - BODY_CY) * fh - drop, dir * len * t);
  };
  for (let i = 0; i <= rings; i++) ring(i / rings);
  for (let i = 0; i < rings; i++) {
    const t = i / rings;
    for (let j = 0; j < n; j++) {
      const a = i * n + j, b = i * n + ((j + 1) % n), c = (i + 1) * n + j, d = (i + 1) * n + ((j + 1) % n);
      const high = pts[j].y > 3.25 && pts[(j + 1) % n].y > 3.25;
      const isGlass = !blunt && high && t >= 0.16 && t < 0.6;
      const arr = isGlass ? glass : body;
      if (dir > 0) arr.push(a, b, c, b, d, c); else arr.push(a, c, b, b, c, d);
    }
  }
  if (blunt) {
    // Frontale piatto: ventaglio dal centro dell'ultimo anello; la parte alta è il vetro della cabina
    const base = rings * n;
    let cx = 0, cy = 0, cz = 0;
    for (let j = 0; j < n; j++) { cx += pos[(base + j) * 3]; cy += pos[(base + j) * 3 + 1]; cz += pos[(base + j) * 3 + 2]; }
    const ci = pos.length / 3;
    pos.push(cx / n, cy / n, cz / n);
    for (let j = 0; j < n; j++) {
      const a = base + j, b = base + ((j + 1) % n);
      const midY = (pos[a * 3 + 1] + pos[b * 3 + 1]) / 2;
      const arr = midY > 3.0 ? glass : body;
      if (dir > 0) arr.push(a, b, ci); else arr.push(a, ci, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex([...body, ...glass]);
  geo.addGroup(0, body.length, 0);
  geo.addGroup(body.length, glass.length, 1);
  geo.computeVertexNormals();
  return geo;
}

/** Divide un muso con due gruppi in due geometrie (per unirle ai lotti della vernice e dei vetri). */
function splitGroups(geo) {
  const idx = geo.index.array;
  const out = [];
  for (const g of geo.groups) {
    const sub = new THREE.BufferGeometry();
    sub.setAttribute('position', geo.attributes.position.clone());
    sub.setAttribute('normal', geo.attributes.normal.clone());
    sub.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    sub.setIndex(Array.from(idx.subarray(g.start, g.start + g.count)));
    out.push(sub);
  }
  geo.dispose();
  return out;
}

/** Modello di un treno (geometrie unite per materiale), condiviso da tutti i convogli dello stesso tipo. */
function buildTrainTemplate(style, mats) {
  const S = TRAIN_STYLES[style];
  const paint = new THREE.MeshPhysicalMaterial({ color: S.paint, roughness: 0.32, metalness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.18 });
  const band = new THREE.MeshPhysicalMaterial({ color: S.band, roughness: 0.3, metalness: 0.3, clearcoat: 0.7 });
  const roof = std(S.roof, { roughness: 0.55, metalness: 0.4 });
  const skirt = std(S.skirt, { roughness: 0.6, metalness: 0.3 });
  const door = new THREE.MeshPhysicalMaterial({ color: S.door, roughness: 0.3, metalness: 0.45, clearcoat: 0.5 });
  const { glass, dark, metal, rubber } = mats;
  const batch = new Batch();
  const shape = bodyShape();
  let pts = shape.getPoints(4);
  if (pts.length > 1 && pts[0].distanceTo(pts[pts.length - 1]) < 1e-4) pts = pts.slice(0, -1);
  const cars = [];
  let z0 = 0;
  const N = S.cars.length;
  S.cars.forEach(([kind, len], i) => {
    const zS = z0, zN = z0 - len; // estremi sud e nord della carrozza
    let bodyS = zS - 0.4, bodyN = zN + 0.4;
    const endS = i === 0, endN = i === N - 1;
    const nose = kind === 'nose', blunt = kind === 'cab' || kind === 'loco';
    const noseLen = nose ? 5.8 : 1.3;
    if (endS && (nose || blunt)) {
      bodyS = zS - noseLen;
      const [b, g] = splitGroups(noseGeometry(pts, noseLen, 1, blunt));
      batch.add(paint, b, 0, 0, bodyS);
      batch.add(glass, g, 0, 0, bodyS);
    }
    if (endN && (nose || blunt)) {
      bodyN = zN + noseLen;
      const [b, g] = splitGroups(noseGeometry(pts, noseLen, -1, blunt));
      batch.add(paint, b, 0, 0, bodyN);
      batch.add(glass, g, 0, 0, bodyN);
    }
    const bodyLen = bodyS - bodyN;
    const ext = new THREE.ExtrudeGeometry(shape, { depth: bodyLen, bevelEnabled: false, curveSegments: 4 });
    batch.add(paint, ext, 0, 0, bodyN);
    const zc = (bodyS + bodyN) / 2;
    // Fascia della livrea, zoccolo scuro, tetto con le coperture degli apparati
    for (const sx of [-1, 1]) {
      batch.box(band, 0.02, 0.22, bodyLen - 0.2, sx * (BODY_W + 0.004), 1.86, zc);
      batch.box(skirt, 0.02, 0.3, bodyLen - 0.2, sx * (BODY_W + 0.006), BODY_Y0 + 0.2, zc);
    }
    batch.box(roof, 1.5, 0.12, bodyLen - 1.2, 0, BODY_TOP + 0.04, zc);
    if (kind === 'coach' || kind === 'cab') {
      // Finestrini continui (vetri scuri, accesi la sera) e porte a due ante
      for (const sx of [-1, 1]) batch.box(glass, 0.02, 0.66, bodyLen - 2.6, sx * (BODY_W + 0.008), 2.65, zc);
      const doorZ = kind === 'coach' ? [bodyS - 2.1, bodyN + 2.1] : [bodyN + 2.1, zc + (bodyS - bodyN) * 0.12];
      for (const dz of doorZ) for (const sx of [-1, 1]) {
        batch.box(door, 0.03, 2.05, 1.3, sx * (BODY_W + 0.014), 2.24, dz);
        batch.box(glass, 0.03, 0.7, 0.42, sx * (BODY_W + 0.03), 2.75, dz - 0.3);
        batch.box(glass, 0.03, 0.7, 0.42, sx * (BODY_W + 0.03), 2.75, dz + 0.3);
        batch.box(dark, 0.03, 2.05, 0.03, sx * (BODY_W + 0.03), 2.24, dz);
      }
    } else if (nose) {
      // Motrice: oblò dei finestrini della sala macchine e porta del macchinista
      for (const sx of [-1, 1]) {
        batch.box(glass, 0.02, 0.55, 3.2, sx * (BODY_W + 0.008), 2.7, zc);
        batch.box(door, 0.03, 1.9, 0.8, sx * (BODY_W + 0.014), 2.25, endS ? bodyS - 1.4 : bodyN + 1.4);
      }
    } else if (kind === 'loco') {
      // Locomotiva: griglie di aerazione e porta della cabina
      for (const sx of [-1, 1]) {
        for (let k = 0; k < 4; k++) batch.box(dark, 0.03, 1.0, 1.6, sx * (BODY_W + 0.01), 2.7, bodyN + 4 + k * 2.4);
        batch.box(door, 0.03, 1.9, 0.8, sx * (BODY_W + 0.014), 2.25, endS ? bodyS - 1.2 : bodyN + 1.2);
        batch.box(glass, 0.02, 0.55, 0.9, sx * (BODY_W + 0.02), 2.9, endS ? bodyS - 0.4 : bodyN + 0.4);
      }
    }
    // Pantografo sulle motrici e sulle locomotive
    if (nose || kind === 'loco' || (style === 're' && i === 1)) {
      const pz = endS ? bodyS - 5.5 : endN ? bodyN + 5.5 : zc;
      batch.box(dark, 1.2, 0.18, 1.8, 0, BODY_TOP + 0.19, pz);
      batch.box(metal, 0.06, 0.06, 1.15, 0, BODY_TOP + 0.62, pz - 0.3, 0);
      batch.add(metal, new THREE.BoxGeometry(0.05, 0.05, 1.2), 0, BODY_TOP + 0.55, pz - 0.35, 0.7, 0, 0);
      batch.add(metal, new THREE.BoxGeometry(0.05, 0.05, 1.1), 0, BODY_TOP + 1.0, pz - 0.35, -0.75, 0, 0);
      batch.box(metal, 1.4, 0.05, 0.12, 0, BODY_TOP + 1.35, pz - 0.35);
    }
    // Telaio, apparati sotto cassa e carrelli (con le ruote)
    batch.box(dark, 2.3, 0.36, Math.max(1, bodyLen - 7.5), 0, 0.98, zc);
    for (const bz of [bodyS - 3.0, bodyN + 3.0]) {
      batch.box(dark, 2.2, 0.42, 2.9, 0, 0.84, bz);
      for (const ax of [-1.2, 1.2]) for (const sx of [-1, 1]) {
        batch.add(metal, new THREE.CylinderGeometry(0.43, 0.43, 0.14, 14), sx * 0.78, 0.83, bz + ax, 0, 0, Math.PI / 2);
      }
      batch.box(rubber, 0.5, 0.25, 0.5, 0, 1.05, bz);
    }
    // Mantice d'intercomunicazione verso la carrozza successiva
    if (!endN) batch.box(rubber, 2.3, 2.7, 0.85, 0, 2.55, zN);
    cars.push({ zc: (zS + zN) / 2, half: len / 2 - 0.4 });
    z0 = zN;
  });
  const length = -z0;
  // Fari (bianchi) e fanali di coda (rossi) alle due estremità: materiali propri di ogni convoglio
  const lights = { headS: new Batch(), tailS: new Batch(), headN: new Batch(), tailN: new Batch() };
  const endLights = (key, z, dir, nose) => {
    const y = nose ? 1.72 : 1.62, x = nose ? 0.46 : 0.92;
    for (const sx of [-1, 1]) {
      lights['head' + key].box(lightKey(key, 'head'), 0.34, 0.12, 0.06, sx * x, y, z + dir * 0.02);
      lights['tail' + key].box(lightKey(key, 'tail'), 0.16, 0.12, 0.06, sx * (x + (nose ? 0.32 : 0.36)), y, z + dir * 0.02);
    }
  };
  const firstNose = S.cars[0][0] === 'nose', lastNose = S.cars[N - 1][0] === 'nose';
  endLights('S', firstNose ? -0.9 : 0, 1, firstNose);
  endLights('N', lastNose ? -length + 0.9 : -length, -1, lastNose);
  return {
    parts: batch.merge(), length, cars,
    lights: Object.fromEntries(Object.entries(lights).map(([k, b]) => [k, b.merge()[0][1]])),
  };
}
// Segnaposto di materiale per i lotti delle luci (sostituito da un materiale per convoglio)
const LIGHT_KEYS = {};
function lightKey(end, kind) {
  const k = end + kind;
  return LIGHT_KEYS[k] || (LIGHT_KEYS[k] = new THREE.MeshBasicMaterial());
}

class Train {
  constructor(station, track) {
    this.st = station;
    this.track = track;
    this.x = STATION.tracks[track];
    this.code = null;
    this.group = null;
    this.body = null;
    this.inWorld = false;
    this.z = -2000;
    this.speed = 0; // m/s, positivo verso sud (in arrivo)
    this.phase = 'away';
    this.plan = null;
    this.length = 0;
  }

  setCode(code) {
    if (this.code === code) return;
    this.removeMesh();
    this.code = code;
    const tpl = this.st.template(TRAIN_TYPES[code].style);
    this.length = tpl.length;
    this.group = new THREE.Group();
    for (const [mat, geo] of tpl.parts) {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      this.group.add(m);
    }
    const lm = (color) => new THREE.MeshStandardMaterial({ color: 0x111111, emissive: color, emissiveIntensity: 0, roughness: 0.3 });
    this.lightMats = { headS: lm(0xffffff), tailS: lm(0xff2010), headN: lm(0xffffff), tailN: lm(0xff2010) };
    for (const [k, geo] of Object.entries(tpl.lights)) this.group.add(new THREE.Mesh(geo, this.lightMats[k]));
    this.group.position.set(this.x, 0, this.z);
    this.group.visible = false;
    this.st.root.add(this.group);
    this.body = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC });
    for (const c of tpl.cars) this.body.addShape(new CANNON.Box(new CANNON.Vec3(BODY_W, 1.45, c.half)), new CANNON.Vec3(0, 2.6, c.zc));
    this.body.collisionFilterGroup = GROUPS.WORLD;
    this.body.collisionFilterMask = GROUPS.PLAYER | GROUPS.NPC | GROUPS.VEHICLE;
    this.body.position.set(this.x, 0, this.z);
    this.inWorld = false;
  }

  removeMesh() {
    if (this.group) {
      this.st.root.remove(this.group);
      for (const m of Object.values(this.lightMats || {})) m.dispose();
      this.group = null;
    }
    if (this.body && this.inWorld) this.st.physics.removeBody(this.body);
    this.body = null;
    this.inWorld = false;
  }

  /** Posizione e fase dal tempo di gioco (funzione pura dell'orario: niente stato che si accumula). */
  update(now) {
    const p = this.plan;
    if (!p) { this.hide(); return; }
    this.setCode(p.code);
    const S = STATION;
    const far = S.tunnelZ - 12;
    const runSec = RUN_MIN / GAME_MIN_PER_SEC;
    const rel = now - p.dep - (p.shift || 0);
    let z, v;
    if (rel < -DWELL_MIN) {
      const u = Math.max(0, (rel + ARRIVE_LEAD) / (ARRIVE_LEAD - DWELL_MIN));
      z = far + (S.stopZ - far) * (1 - (1 - u) ** 2);
      v = ((S.stopZ - far) * 2 * (1 - u)) / runSec;
      this.phase = 'arriving';
    } else if (rel < 0) {
      z = S.stopZ;
      v = 0;
      this.phase = 'dwell';
    } else {
      const u = Math.min(1, rel / RUN_MIN);
      z = S.stopZ + (far - S.stopZ) * u * u;
      v = ((far - S.stopZ) * 2 * u) / runSec;
      this.phase = u >= 1 ? 'away' : 'departing';
    }
    this.rel = rel;
    this.z = z;
    this.speed = v;
    const visible = this.phase !== 'away' && z > S.tunnelZ - 14;
    this.group.visible = visible;
    if (visible && !this.inWorld) { this.st.physics.addBody(this.body); this.inWorld = true; }
    if (!visible && this.inWorld) { this.st.physics.removeBody(this.body); this.inWorld = false; }
    this.body.position.set(this.x, 0, z);
    this.body.velocity.set(0, 0, visible ? v : 0);
    this.group.position.set(this.x, 0, z);
    // Fari bianchi sul lato che avanza, fanali rossi in coda (fermo: pronto a ripartire verso nord)
    const southLead = this.phase === 'arriving';
    const L = this.lightMats;
    L.headS.emissiveIntensity = southLead ? 2.4 : 0;
    L.tailS.emissiveIntensity = southLead ? 0 : 1.8;
    L.headN.emissiveIntensity = southLead ? 0 : 2.4;
    L.tailN.emissiveIntensity = southLead ? 1.8 : 0;
  }

  hide() {
    this.phase = 'away';
    this.speed = 0;
    if (this.group) this.group.visible = false;
    if (this.inWorld) { this.st.physics.removeBody(this.body); this.inWorld = false; }
  }

  /** Dopo il passo della fisica: la mesh segue esattamente il corpo cinematico. */
  sync() {
    if (this.group && this.inWorld) this.group.position.set(this.body.position.x, 0, this.body.position.z);
  }

  get southZ() { return this.group ? this.group.position.z : this.z; }
  get northZ() { return this.southZ - this.length; }
}

/* =====================================================================
   Costruzione della stazione
   ===================================================================== */
export function buildStation(world, tools) {
  return new Station(world, tools);
}

class Station {
  constructor(world, { signTexture, makeCanvas, asphaltTextures, seededRandom }) {
    const S = STATION;
    this.world = world;
    this.physics = world.physics;
    this.cityId = world.city.id;
    this.name = stationName(this.cityId);
    this.root = new THREE.Group();
    world.root.add(this.root);
    this.templates = {};
    this.people = [];
    this.lastBoardMin = -1;
    this.override = null; // (s) => destinazione del biglietto del giocatore, se assegnata a quella partenza
    this.arrival = null;
    this.announced = new Set();
    this.slotCache = new Map();
    // Viaggiatori seduti sulle panchine: generatore a parte (la sequenza di this.rng resta quella di sempre)
    this.benchRng = seededRandom((world.seed ^ 0x5ea7b1) >>> 0);
    this.mats = {
      glass: new THREE.MeshStandardMaterial({ color: 0x18242e, roughness: 0.12, metalness: 0.55, emissive: 0x8a7350, emissiveIntensity: 0 }),
      dark: std(0x2a2c30, { roughness: 0.75, metalness: 0.3 }),
      metal: std(0x6f757c, { roughness: 0.35, metalness: 0.85 }),
      rubber: std(0x121214, { roughness: 0.95 }),
    };
    world.windowMaterials.push(this.mats.glass);
    const rng = seededRandom((world.seed ^ 0x57a710) >>> 0);
    this.rng = rng;
    this.tools = { signTexture, makeCanvas };
    this.buildTextures(makeCanvas, rng);
    this.buildTracks();
    this.buildPlatforms(signTexture);
    this.buildHall(signTexture);
    buildRailOutside(this, STATION);
    this.buildTunnel();
    this.buildBoards(makeCanvas);
    this.buildPeople();
    this.trains = S.tracks.map((_, i) => new Train(this, i));
    // Mappa: piazzale, fascio binari e strada d'accesso; icona della stazione
    world.mapData.zones = world.mapData.zones || [];
    world.mapData.zones.push(
      { x0: S.cx1 + 26, z0: S.roadZ - 7, x1: S.roadX1 + 6, z1: S.roadZ + 7, color: '#23262b' },
      { x0: S.cx1, z0: S.roadZ - 4, x1: S.cx1 + 27, z1: S.roadZ + 12, color: '#23262b' },
      { x0: S.cx0, z0: S.hallZ0, x1: S.cx1, z1: S.courtZ1, color: '#b9b4aa' },
      { x0: S.cx0, z0: S.roadZ + 2, x1: S.cx1, z1: S.roadZ + 14, color: '#23262b' },
      { x0: S.cx0 + 2, z0: S.roadZ + 22, x1: S.cx1, z1: S.courtZ1 - 2, color: '#34383e' },
      { x0: S.tracks[0] - 3, z0: -690, x1: S.tracks[S.tracks.length - 1] + 3, z1: S.hallZ0, color: '#5d554c' },
      { x0: S.bx0, z0: S.bldZ0, x1: S.bx1, z1: S.bldZ1, color: '#d9c9a6' },
    );
    world.mapData.landmarks = world.mapData.landmarks || [];
    world.mapData.landmarks.push({ x: S.x, z: S.bldZ1 + 4, type: 'station', name: this.name });
    world.mapData.station = { x: S.x, z: S.bldZ1 + 6, name: this.name };
  }

  template(style) {
    return this.templates[style] || (this.templates[style] = buildTrainTemplate(style, this.mats));
  }

  /* ---------- Texture procedurali ---------- */
  buildTextures(makeCanvas, rng) {
    const speck = (g, w, h, n, cols, a = 0.25, size = 2) => {
      for (let i = 0; i < n; i++) {
        g.fillStyle = cols[Math.floor(rng() * cols.length)];
        g.globalAlpha = a * (0.5 + rng());
        g.fillRect(rng() * w, rng() * h, size, size);
      }
      g.globalAlpha = 1;
    };
    // Cemento delle banchine
    this.platTex = canvasTex(makeCanvas, 256, 256, (g) => {
      g.fillStyle = '#a7a59f'; g.fillRect(0, 0, 256, 256);
      speck(g, 256, 256, 3000, ['#7f7d78', '#c4c2bc', '#93918b'], 0.3);
      g.strokeStyle = 'rgba(60,60,58,0.4)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, 128); g.lineTo(256, 128); g.moveTo(0, 0); g.lineTo(256, 0); g.stroke();
    });
    // Massicciata (pietrisco)
    this.ballastTex = canvasTex(makeCanvas, 256, 256, (g) => {
      g.fillStyle = '#6d655c'; g.fillRect(0, 0, 256, 256);
      speck(g, 256, 256, 5000, ['#4a443e', '#8d857a', '#5c554e', '#a29a8f', '#3a3631'], 0.6, 3);
    });
  }

  /* ---------- Binari, massicciata, traversine, catenaria, segnali ---------- */
  buildTracks() {
    const S = STATION, root = this.root;
    const zN = S.tunnelZ - 84, zS = S.bufZ - 0.5;
    const len = zS - zN;
    const ballast = new THREE.MeshStandardMaterial({ map: repeated(this.ballastTex, 1.2, len / 3), roughness: 1 });
    for (const x of S.tracks) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.16, len), ballast);
      m.position.set(x, 0.08, (zN + zS) / 2);
      m.receiveShadow = true;
      root.add(m);
    }
    // Pietrisco anche tra i binari (intervia) e ai lati
    const inter = new THREE.Mesh(new THREE.PlaneGeometry(S.tracks[S.tracks.length - 1] - S.tracks[0] + 8, len), new THREE.MeshStandardMaterial({ map: repeated(this.ballastTex, 8, len / 4), color: 0x9a948c, roughness: 1 }));
    inter.rotation.x = -Math.PI / 2;
    inter.position.set(S.x, 0.03, (zN + zS) / 2);
    inter.receiveShadow = true;
    root.add(inter);
    // Traversine (istanze) e rotaie (unite)
    const step = 0.62;
    const n = Math.floor(len / step);
    const sleeperGeo = new THREE.BoxGeometry(2.5, 0.1, 0.24);
    const sleepers = new THREE.InstancedMesh(sleeperGeo, std(0x8a8378, { roughness: 0.95 }), n * S.tracks.length);
    const m4 = new THREE.Matrix4();
    let k = 0;
    for (const x of S.tracks) for (let i = 0; i < n; i++) { m4.makeTranslation(x, 0.21, zS - 0.3 - i * step); sleepers.setMatrixAt(k++, m4); }
    sleepers.receiveShadow = true;
    root.add(sleepers);
    const b = new Batch();
    const steel = std(0x9ea3a8, { metalness: 0.9, roughness: 0.32 });
    const web = std(0x4a3a30, { metalness: 0.6, roughness: 0.7 });
    for (const x of S.tracks) for (const sx of [-1, 1]) {
      b.box(web, 0.14, 0.1, len, x + sx * 0.7175, 0.3, (zN + zS) / 2);
      b.box(steel, 0.07, 0.05, len, x + sx * 0.7175, S.railTop - 0.025, (zN + zS) / 2);
    }
    // Paraurti di fine corsa (con fanale rosso) davanti all'atrio
    this.bufferLamp = new THREE.MeshStandardMaterial({ color: 0x400404, emissive: 0xff2010, emissiveIntensity: 1.6 });
    const red = std(0xc0202a, { roughness: 0.5 }), white = std(0xf2f2f2, { roughness: 0.5 });
    for (const x of S.tracks) {
      b.box(this.mats.dark, 2.6, 0.8, 0.6, x, 0.75, S.bufZ - 0.3);
      for (let i = 0; i < 5; i++) b.box(i % 2 ? white : red, 0.52, 0.32, 0.04, x - 1.04 + i * 0.52, 1.0, S.bufZ - 0.62);
      for (const sx of [-1, 1]) b.cyl(this.mats.metal, 0.2, 0.2, 0.5, 12, x + sx * 0.9, 1.0, S.bufZ - 0.85, Math.PI / 2, 0, 0);
      b.box(this.bufferLamp, 0.24, 0.24, 0.1, x, 1.55, S.bufZ - 0.5);
      this.world.addStaticBox(x, 0.75, S.bufZ - 0.4, 1.3, 0.75, 0.45);
    }
    // Catenaria: portali ogni 50 m, filo di contatto e corda portante sopra ogni binario
    const xw = S.tracks[0] - 3.6, xe = S.tracks[S.tracks.length - 1] + 3.6;
    for (let z = S.bufZ - 8; z > S.tunnelZ + 4; z -= 50) {
      for (const x of [xw, xe]) {
        b.box(this.mats.metal, 0.32, 7.6, 0.32, x, 3.8, z);
        this.world.addStaticBox(x, 3.8, z, 0.2, 3.8, 0.2);
      }
      b.box(this.mats.metal, xe - xw + 0.4, 0.36, 0.3, S.x, 7.3, z);
      for (const x of S.tracks) b.box(this.mats.metal, 0.04, 1.6, 0.04, x, 6.4, z);
    }
    const wire = std(0x3a3a36, { metalness: 0.7, roughness: 0.5 });
    for (const x of S.tracks) {
      b.box(wire, 0.03, 0.03, len, x, 5.55, (zN + zS) / 2);
      b.box(wire, 0.025, 0.025, len, x, 6.55, (zN + zS) / 2);
    }
    // Portale dei segnali in fondo alle banchine: un segnale luminoso per binario (rosso/verde)
    const sz = S.platZ1 - 8;
    b.box(this.mats.metal, xe - xw, 0.4, 0.4, S.x, 6.6, sz);
    for (const x of [xw, xe]) b.box(this.mats.metal, 0.35, 6.8, 0.35, x, 3.4, sz);
    this.signalMats = S.tracks.map(() => ({
      red: new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff1a10, emissiveIntensity: 2 }),
      green: new THREE.MeshStandardMaterial({ color: 0x002a10, emissive: 0x20ff70, emissiveIntensity: 0 }),
    }));
    S.tracks.forEach((x, i) => {
      b.box(this.mats.dark, 0.5, 1.1, 0.25, x, 5.85, sz);
      const r = new THREE.Mesh(new THREE.CircleGeometry(0.13, 16), this.signalMats[i].red);
      r.position.set(x, 6.1, sz + 0.14);
      r.rotation.y = Math.PI;
      const gr = new THREE.Mesh(new THREE.CircleGeometry(0.13, 16), this.signalMats[i].green);
      gr.position.set(x, 5.7, sz + 0.14);
      gr.rotation.y = Math.PI;
      const r2 = r.clone(); r2.rotation.y = 0; r2.position.z = sz - 0.14;
      const g2 = gr.clone(); g2.rotation.y = 0; g2.position.z = sz - 0.14;
      root.add(r, gr, r2, g2);
    });
    b.build(root);
  }

  /* ---------- Banchine a isola con rampe, pensiline, cartelli e arredi ---------- */
  buildPlatforms(signTexture) {
    const S = STATION, root = this.root;
    const len = S.platZ0 - S.platZ1;
    const topMat = new THREE.MeshStandardMaterial({ map: repeated(this.platTex, S.platW / 3, len / 3), roughness: 0.9 });
    const sideMat = std(0x8f8c86, { roughness: 0.9 });
    const b = new Batch();
    const yellow = std(0xf0c419, { roughness: 0.6 }), white = std(0xf4f4f0, { roughness: 0.6 });
    const roofMat = std(0x5d646c, { roughness: 0.5, metalness: 0.6 });
    const stripGlow = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2d8, emissiveIntensity: 0.3 });
    this.world.windowMaterials.push(stripGlow);
    this.platformInfo = [];
    for (const P of S.platforms) {
      const zc = (S.platZ0 + S.platZ1) / 2;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(S.platW, S.platH, len), [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]);
      slab.position.set(P.x, S.platH / 2, zc);
      slab.castShadow = slab.receiveShadow = true;
      root.add(slab);
      this.world.collidables.push(slab);
      this.world.addStaticBox(P.x, S.platH / 2, zc, S.platW / 2, S.platH / 2, len / 2);
      // Rampa verso l'atrio (6 m, pendenza dolce): collider inclinato
      const rl = S.platZ0 - S.rampZ; // negativo: la rampa sale andando verso nord
      const rampLen = Math.abs(rl);
      const shape = new THREE.Shape();
      shape.moveTo(0, 0); shape.lineTo(rampLen, S.platH); shape.lineTo(rampLen, 0); shape.closePath();
      const rg = new THREE.ExtrudeGeometry(shape, { depth: S.platW, bevelEnabled: false });
      rg.rotateY(Math.PI / 2);
      const ramp = new THREE.Mesh(rg, topMat);
      ramp.position.set(P.x - S.platW / 2, 0.01, S.rampZ);
      ramp.receiveShadow = true;
      root.add(ramp);
      this.addRamp(P.x, S.rampZ, S.platZ0, S.platW, S.platH);
      // Linea gialla di sicurezza, bordo bianco, percorso tattile
      for (const sx of [-1, 1]) {
        b.add(white, new THREE.PlaneGeometry(0.12, len), P.x + sx * (S.platW / 2 - 0.08), S.platH + 0.012, zc, -Math.PI / 2, 0, 0);
        b.add(yellow, new THREE.PlaneGeometry(0.1, len), P.x + sx * (S.platW / 2 - 0.65), S.platH + 0.012, zc, -Math.PI / 2, 0, 0);
      }
      // Pensilina a farfalla su pilastri, con le strisce luminose sotto la copertura
      const r0 = S.platZ0 - 2, r1 = S.platZ0 - 98;
      for (let z = S.platZ0 - 8; z >= r1 + 4; z -= 12) {
        b.box(this.mats.metal, 0.28, 4.0, 0.28, P.x, S.platH + 2.0, z);
        b.box(this.mats.metal, 6.6, 0.22, 0.22, P.x, S.platH + 3.95, z);
        this.world.addStaticBox(P.x, S.platH + 2, z, 0.18, 2, 0.18);
      }
      for (const sx of [-1, 1]) {
        b.add(roofMat, new THREE.BoxGeometry(3.4, 0.16, r0 - r1), P.x + sx * 1.65, S.platH + 4.22, (r0 + r1) / 2, 0, 0, sx * 0.08);
        b.box(stripGlow, 0.18, 0.04, r0 - r1 - 4, P.x + sx * 1.6, S.platH + 4.05, (r0 + r1) / 2);
        for (let z = r0 - 6; z > r1; z -= 14) this.world.lampPoints.push(new THREE.Vector3(P.x + sx * 1.6, S.platH + 3.8, z));
      }
      // Panchine, cestini, sala d'attesa vetrata
      for (const z of [S.platZ0 - 20, S.platZ0 - 56, S.platZ0 - 120]) {
        b.box(this.mats.dark, 1.8, 0.08, 0.5, P.x, S.platH + 0.45, z);
        b.box(this.mats.dark, 1.8, 0.45, 0.06, P.x, S.platH + 0.7, z + 0.24);
        for (const sx of [-0.8, 0.8]) b.box(this.mats.metal, 0.06, 0.45, 0.45, P.x + sx, S.platH + 0.22, z);
        this.world.addStaticBox(P.x, S.platH + 0.4, z, 0.95, 0.4, 0.3);
        this.world.addBench('s', P.x, S.platH, S.platH + 0.49, z, Math.PI, 1.8, 'station');
        b.cyl(std(0x2f6b3f, { roughness: 0.6 }), 0.22, 0.2, 0.75, 12, P.x + 1.6, S.platH + 0.38, z);
      }
      const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xbfd6e0, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.32, depthWrite: false });
      const wz = S.platZ0 - 82;
      for (const sx of [-1, 1]) b.box(glassMat, 0.05, 2.4, 4.6, P.x + sx * 1.3, S.platH + 1.2, wz);
      b.box(glassMat, 2.6, 2.4, 0.05, P.x, S.platH + 1.2, wz - 2.3);
      b.box(roofMat, 2.9, 0.12, 4.9, P.x, S.platH + 2.45, wz);
      this.world.addStaticBox(P.x, S.platH + 1.2, wz, 1.35, 1.2, 2.35);
      // Numeri dei binari appesi alla pensilina e nome della stazione
      const [ta, tb] = P.tracks;
      for (const z of [S.platZ0 - 8, S.platZ0 - 56]) {
        for (const [sx, t] of [[-1, ta], [1, tb]]) {
          const num = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ map: signTexture(String(t + 1), '#ffffff', 'rgba(18,52,122,0.98)'), toneMapped: false, side: THREE.DoubleSide }));
          num.position.set(P.x + sx * 2.2, S.platH + 3.4, z - 0.2);
          root.add(num);
        }
      }
      for (const z of [S.platZ0 - 32, S.platZ0 - 80]) {
        const nm = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.62), new THREE.MeshBasicMaterial({ map: signTexture(this.name, '#ffffff', 'rgba(18,52,122,0.98)'), toneMapped: false, side: THREE.DoubleSide }));
        nm.position.set(P.x, S.platH + 3.5, z);
        nm.rotation.y = Math.PI / 2;
        root.add(nm);
      }
      this.platformInfo.push({ x: P.x, tracks: P.tracks });
    }
    b.build(root);
  }

  /** Rampa calpestabile (box ruotato attorno all'asse X) dalla quota 0 in zFrom alla quota h in zTo. */
  addRamp(x, zFrom, zTo, width, h) {
    const L = Math.hypot(zTo - zFrom, h);
    const ang = Math.atan2(h, Math.abs(zTo - zFrom));
    const t = 0.2;
    const body = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: this.world.staticMaterial });
    body.addShape(new CANNON.Box(new CANNON.Vec3(width / 2, t, L / 2)));
    // La faccia superiore passa per (zFrom, 0) e (zTo, h): il centro sta mezzo spessore sotto il punto medio
    const dir = Math.sign(zTo - zFrom); // −1: sale verso nord
    const q = new CANNON.Quaternion();
    q.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), dir < 0 ? ang : -ang);
    body.quaternion.copy(q);
    const n = q.vmult(new CANNON.Vec3(0, 1, 0));
    body.position.set(x - n.x * t, h / 2 - n.y * t, (zFrom + zTo) / 2 - n.z * t);
    this.physics.addBody(body);
    this.world.bodies.push(body);
  }

  /* ---------- Atrio di testa: copertura vetrata, biglietteria, emettitrici, panchine ---------- */
  buildHall(signTexture) {
    const S = STATION, root = this.root;
    const b = new Batch();
    const steel = std(0x4b5560, { roughness: 0.45, metalness: 0.75 });
    const glassRoof = new THREE.MeshPhysicalMaterial({ color: 0xb8d0dc, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
    const roofY = 9.4;
    const zA = S.hallZ0 + 0.4, zB = S.hallZ1;
    // Colonne sul fronte dei binari (fuori da binari e banchine) e trave di bordo
    for (const x of [S.bx0 + 1.5, -598, -558, S.bx1 - 1.5]) {
      b.box(steel, 0.6, roofY, 0.6, x, roofY / 2, zA);
      this.world.addStaticBox(x, roofY / 2, zA, 0.35, roofY / 2, 0.35);
    }
    b.box(steel, S.bx1 - S.bx0, 1.3, 0.5, (S.bx0 + S.bx1) / 2, roofY - 0.2, zA);
    b.box(steel, S.bx1 - S.bx0, 0.5, 0.4, (S.bx0 + S.bx1) / 2, roofY - 0.2, zB - 0.2);
    // Travi reticolari nord-sud e pannelli di vetro
    for (let x = S.bx0 + 3; x <= S.bx1 - 3; x += 6) {
      b.box(steel, 0.22, 0.22, zB - zA, x, roofY + 0.5, (zA + zB) / 2);
      b.box(steel, 0.16, 0.16, zB - zA, x, roofY - 0.25, (zA + zB) / 2);
      for (let z = zA + 2; z < zB - 1; z += 3) b.add(steel, new THREE.BoxGeometry(0.08, 0.95, 0.08), x, roofY + 0.12, z, 0.6, 0, 0);
    }
    b.box(glassRoof, S.bx1 - S.bx0, 0.04, zB - zA, (S.bx0 + S.bx1) / 2, roofY + 0.62, (zA + zB) / 2);
    // Biglietteria: box vetrato con sportelli verso est
    const wall = std(0x2c3d52, { roughness: 0.6 });
    const glassP = new THREE.MeshPhysicalMaterial({ color: 0xcfe4ec, roughness: 0.05, transparent: true, opacity: 0.35, depthWrite: false });
    const tx0 = S.bx0 + 1, tx1 = -603, tz0 = S.hallZ0 + 1.5, tz1 = S.hallZ1 - 1;
    b.box(wall, tx1 - tx0, 3.4, 0.2, (tx0 + tx1) / 2, 1.7, tz0);
    b.box(wall, tx1 - tx0, 3.4, 0.2, (tx0 + tx1) / 2, 1.7, tz1);
    b.box(wall, 0.2, 3.4, tz1 - tz0, tx0, 1.7, (tz0 + tz1) / 2);
    b.box(wall, 0.3, 1.05, tz1 - tz0, tx1, 0.52, (tz0 + tz1) / 2);
    b.box(std(0xd9d2c3, { roughness: 0.4 }), 0.8, 0.06, tz1 - tz0, tx1 + 0.2, 1.08, (tz0 + tz1) / 2);
    b.box(glassP, 0.05, 2.0, tz1 - tz0, tx1, 2.1, (tz0 + tz1) / 2);
    for (let z = tz0 + 2.6; z < tz1; z += 2.6) b.box(wall, 0.12, 2.0, 0.12, tx1, 2.1, z);
    b.box(wall, (tx1 - tx0) + 0.4, 0.3, tz1 - tz0 + 0.4, (tx0 + tx1) / 2, 3.55, (tz0 + tz1) / 2);
    this.world.addStaticBox((tx0 + tx1) / 2, 1.7, (tz0 + tz1) / 2, (tx1 - tx0) / 2 + 0.2, 1.7, (tz1 - tz0) / 2);
    const tsign = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 0.8), new THREE.MeshBasicMaterial({ map: signTexture('BIGLIETTERIA · TICKETS', '#ffffff', 'rgba(18,52,122,0.98)'), toneMapped: false }));
    tsign.position.set(tx1 + 0.2, 3.25, (tz0 + tz1) / 2);
    tsign.rotation.y = Math.PI / 2;
    root.add(tsign);
    this.ticketSpot = { x: tx1 + 1.6, z: (tz0 + tz1) / 2 };
    this.clerkSpots = [{ x: tx1 - 1.4, z: (tz0 + tz1) / 2 - 1.6, ry: Math.PI / 2 }, { x: tx1 - 1.4, z: (tz0 + tz1) / 2 + 2.2, ry: Math.PI / 2 }];
    // Emettitrici self-service contro la parete del fabbricato (ala est)
    const kiosk = std(0xc8102e, { roughness: 0.4, metalness: 0.2 });
    const screen = new THREE.MeshStandardMaterial({ color: 0x0a1424, emissive: 0x4fa3ff, emissiveIntensity: 0.9, roughness: 0.2 });
    const mx = [-556.5, -553, -549.5];
    for (const x of mx) {
      b.box(kiosk, 1.1, 1.9, 0.6, x, 0.95, S.hallZ1 - 0.5);
      b.box(screen, 0.6, 0.45, 0.04, x, 1.45, S.hallZ1 - 0.82);
      b.box(this.mats.dark, 0.5, 0.06, 0.25, x, 1.0, S.hallZ1 - 0.9);
      this.world.addStaticBox(x, 0.95, S.hallZ1 - 0.5, 0.55, 0.95, 0.3);
    }
    const msign = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.55), new THREE.MeshBasicMaterial({ map: signTexture('BIGLIETTI SELF-SERVICE', '#ffffff', 'rgba(168,14,36,0.98)'), toneMapped: false }));
    msign.position.set(-553, 2.4, S.hallZ1 - 0.22);
    msign.rotation.y = Math.PI;
    root.add(msign);
    this.machineSpot = { x: -553, z: S.hallZ1 - 2.0 };
    // Panchine nell'atrio, rivolte verso i binari (quella ovest fuori dal box della biglietteria)
    for (const x of [-596, -556]) {
      b.box(std(0x7a5a3c, { roughness: 0.6 }), 2.4, 0.08, 0.55, x, 0.48, S.hallZ0 + 7);
      b.box(this.mats.dark, 2.4, 0.5, 0.06, x, 0.75, S.hallZ0 + 7.27);
      for (const sx of [-1.05, 1.05]) b.box(this.mats.metal, 0.06, 0.44, 0.5, x + sx, 0.22, S.hallZ0 + 7);
      this.world.addStaticBox(x, 0.4, S.hallZ0 + 7, 1.25, 0.4, 0.32);
      this.world.addBench('s', x, 0, 0.52, S.hallZ0 + 7, Math.PI, 2.4, 'station');
    }
    for (let x = S.bx0 + 9; x < S.bx1; x += 18) this.world.lampPoints.push(new THREE.Vector3(x, 7.6, (S.hallZ0 + S.hallZ1) / 2));
    b.build(root);
  }

  /* ---------- Galleria d'imbocco a nord (oltre il confine giocabile) ---------- */
  buildTunnel() {
    const S = STATION, root = this.root;
    const conc = new THREE.MeshStandardMaterial({ map: repeated(this.platTex, 6, 2), color: 0xb9b5ad, roughness: 0.95 });
    const inner = std(0x08090a, { roughness: 1 });
    const b = new Batch();
    const z = S.tunnelZ, ox0 = S.tracks[0] - 5.5, ox1 = S.tracks[S.tracks.length - 1] + 5.5, oh = 8;
    b.box(conc, 15, 17, 3, ox0 - 7.5, 8.5, z - 1.5, 0, [2, 2]);
    b.box(conc, 15, 17, 3, ox1 + 7.5, 8.5, z - 1.5, 0, [2, 2]);
    b.box(conc, ox1 - ox0, 17 - oh, 3, S.x, oh + (17 - oh) / 2, z - 1.5, 0, [4, 1]);
    b.box(std(0x8f8a80, { roughness: 0.9 }), ox1 - ox0 + 30, 0.8, 3.6, S.x, 17.2, z - 1.5);
    // Muri d'ala inclinati
    for (const sx of [-1, 1]) b.add(conc, new THREE.BoxGeometry(1.2, 10, 22), (sx < 0 ? ox0 - 15 : ox1 + 15) + sx * 6, 5, z + 6, 0, sx * 0.55, 0, [3, 1]);
    // Interno buio della galleria
    const depth = 90;
    b.box(inner, 0.5, oh, depth, ox0 + 0.25, oh / 2, z - 3 - depth / 2);
    b.box(inner, 0.5, oh, depth, ox1 - 0.25, oh / 2, z - 3 - depth / 2);
    b.box(inner, ox1 - ox0, 0.5, depth, S.x, oh + 0.25, z - 3 - depth / 2);
    b.box(inner, ox1 - ox0, oh, 0.5, S.x, oh / 2, z - 3 - depth);
    b.box(inner, ox1 - ox0, 0.1, depth, S.x, 0.02, z - 3 - depth / 2);
    b.build(root);
  }

  /* ---------- Tabellone delle partenze e display di banchina ---------- */
  buildBoards(makeCanvas) {
    const S = STATION, root = this.root;
    this.boardCanvas = makeCanvas(1024, 512);
    this.boardTex = new THREE.CanvasTexture(this.boardCanvas);
    this.boardTex.colorSpace = THREE.SRGBColorSpace;
    this.boardTex.anisotropy = 4;
    if (this.outBoard) { this.outBoard.map = this.boardTex; this.outBoard.needsUpdate = true; } // totem del piazzale
    const bm = new THREE.MeshBasicMaterial({ map: this.boardTex, toneMapped: false });
    const frame = std(0x1b1e24, { roughness: 0.5, metalness: 0.5 });
    const bz = S.hallZ0 + 1.4, by = 6.1;
    const box = new THREE.Mesh(new THREE.BoxGeometry(10.6, 5.5, 0.4), frame);
    box.position.set(S.x, by, bz);
    root.add(box);
    for (const [dz, ry] of [[0.21, 0], [-0.21, Math.PI]]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(10.2, 5.1), bm);
      p.position.set(S.x, by, bz + dz);
      p.rotation.y = ry;
      root.add(p);
    }
    for (const sx of [-4, 4]) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 9.4 - by - 2.7, 6), this.mats.metal);
      c.position.set(S.x + sx, (by + 2.75 + 9.4) / 2, bz);
      root.add(c);
    }
    // Display sulla testata di ogni banchina (un lato per binario)
    this.platDisplays = [];
    for (const P of this.platformInfo) {
      for (const [k, t] of P.tracks.entries()) {
        const c = makeCanvas(512, 128);
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        const sx = k === 0 ? -1 : 1;
        const m = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
        m.position.set(P.x + sx * 1.0, S.platH + 2.6, S.platZ0 - 3);
        m.rotation.y = 0;
        const back = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
        back.position.set(P.x + sx * 1.0, S.platH + 2.6, S.platZ0 - 3.08);
        back.rotation.y = Math.PI;
        const pole = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.75, 0.06), frame);
        pole.position.set(P.x + sx * 1.0, S.platH + 2.6, S.platZ0 - 3.04);
        root.add(m, back, pole);
        this.platDisplays.push({ track: t, canvas: c, tex });
      }
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.3, 8), this.mats.metal);
      post.position.set(P.x, S.platH + 1.15, S.platZ0 - 3.04);
      root.add(post);
    }
  }

  /* ---------- Persone: impiegati, viaggiatori in attesa, capotreno ---------- */
  buildPeople() {
    const S = STATION, rng = this.rng;
    const add = (opts, x, y, z, ry, state = 'auto', collider = true) => {
      const p = makePerson({ ...randomLook(rng), height: 1.6 + rng() * 0.25, ...opts });
      p.position.set(x, y, z);
      p.rotation.y = ry;
      p.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      this.root.add(p);
      const anim = new HumanAnimator(p);
      const person = { p, anim, state, phase: rng() * 10 };
      this.people.push(person);
      if (collider) this.world.addStaticBox(x, y + 0.9, z, 0.28, 0.9, 0.28);
      return person;
    };
    const uniform = { shirt: 0x1d3f7a, pants: 0x1a1d24 };
    for (const c of this.clerkSpots) add(uniform, c.x, 0, c.z, c.ry, 'auto', false);
    const suitcase = std(0x2b3a55, { roughness: 0.5 }), suitcase2 = std(0x7a2a2a, { roughness: 0.5 });
    const b = new Batch();
    for (let i = 0; i < 12; i++) {
      const P = S.platforms[i % S.platforms.length];
      const x = P.x + (rng() - 0.5) * 2.6, z = S.platZ0 - 10 - rng() * 70;
      const person = add({}, x, S.platH, z, rng() * Math.PI * 2, i % 5 === 0 ? 'phone' : 'auto');
      if (i % 3 === 0) {
        b.box(i % 2 ? suitcase : suitcase2, 0.42, 0.6, 0.26, x + 0.45, S.platH + 0.32, z + 0.1);
        b.box(this.mats.dark, 0.2, 0.3, 0.03, x + 0.45, S.platH + 0.75, z + 0.1);
      }
      void person;
    }
    for (let i = 0; i < 6; i++) {
      const x = S.x - 10 + rng() * 20, z = S.hallZ0 + 4 + rng() * 6;
      add({}, x, 0, z, Math.PI + (rng() - 0.5) * 0.6, i % 4 === 0 ? 'phone' : 'auto');
    }
    this.seatBenchPassengers();
    b.build(this.root);
    // Capotreno: si sposta sulla banchina del treno in partenza e fischia prima della chiusura delle porte
    this.conductor = add({ shirt: 0x223a66, pants: 0x1a1d24, cap: 0x8a1020 }, -9000, 0, -9000, 0, 'auto', false);
  }

  /**
   * Viaggiatori seduti sulle panchine di banchine e atrio, a posti fissi (uguali per tutti i giocatori della stanza).
   * I posti su cui sta in piedi qualcuno restano occupati: nessuno ci si siede addosso.
   */
  seatBenchPassengers() {
    const benches = (this.world.benches || []).filter((bn) => bn.place === 'station' && !bn.local); // quelle del piazzale hanno la loro folla
    const standing = this.people.map((q) => q.p.position);
    for (const bn of benches) {
      bn.seats.forEach((seat, i) => {
        const p = benchSeatPoint(bn, i, 0);
        if (standing.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 0.6 && Math.abs(q.y - bn.gy) < 0.6)) seat.npc = true;
      });
    }
    const r = this.benchRng;
    const seatNpc = (bn, i) => {
      if (!bn.seats[i] || bn.seats[i].npc) return;
      bn.seats[i].npc = true;
      const p = benchSeatPoint(bn, i);
      const person = makePerson({ ...randomLook(r), height: 1.6 + r() * 0.22 });
      person.position.set(p.x, bn.y + 0.05 - person.userData.hipHeight, p.z);
      person.rotation.y = bn.f;
      person.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      this.root.add(person);
      this.people.push({ p: person, anim: new HumanAnimator(person), state: 'sit', phase: r() * 10 });
    };
    benches.forEach((bn, k) => {
      if (bn.len > 2) { seatNpc(bn, k % 2 ? 0 : bn.seats.length - 1); return; } // atrio: un posto all'estremità
      const row = Math.floor(k / 3) % 3; // banchina
      if (k % 3 === 0) seatNpc(bn, row);
      else if (k % 3 === 2) seatNpc(bn, 2 - row);
    });
  }

  /* =====================================================================
     Orario e aggiornamento
     ===================================================================== */
  slot(s) {
    const dest = this.override ? this.override(s) : null;
    // Cache: la stessa partenza viene chiesta più volte per fotogramma (treni, tabellone, display)
    const key = `${s}|${dest || ''}`;
    let info = this.slotCache.get(key);
    if (!info) {
      if (this.slotCache.size > 96) this.slotCache.clear();
      info = slotInfo(this.cityId, s, dest);
      this.slotCache.set(key, info);
    }
    return info;
  }

  /** Prossime partenze dal minuto assoluto `now` (compresa quella in imbarco e quella appena partita). */
  /** Tutte le corse di un giorno (0 = il primo) per i quadri dell'orario: { time, code, city, track }. */
  daySlots(day, kind) {
    const out = [], n = 1440 / SLOT_MIN;
    for (let s = day * n; s < (day + 1) * n; s++) {
      const d = this.slot(s), o = kind === 'arr' ? slotInfo(this.cityId, s + 50021) : d;
      out.push({ time: clockOf(kind === 'arr' ? d.dep - DWELL_MIN : d.dep), code: d.code, city: destLabel(o), track: d.track + 1 });
    }
    return out;
  }

  /**
   * Prossimi arrivi: ogni partenza nasce da un treno che arriva DWELL_MIN minuti prima, sullo stesso binario, da
   * un'altra città (origin, sempre la stessa per quell'orario).
   */
  arrivals(now, n = 6) {
    const out = [];
    for (let s = Math.ceil((now - 1 + DWELL_MIN) / SLOT_MIN); out.length < n; s++) {
      const d = this.slot(s);
      out.push({ ...d, num: d.num + 1, arr: d.dep - DWELL_MIN, origin: slotInfo(this.cityId, s + 50021) });
    }
    return out;
  }

  departures(now, n = 7) {
    const out = [];
    for (let s = Math.ceil((now - 1) / SLOT_MIN); out.length < n; s++) out.push(this.slot(s));
    return out;
  }

  /**
   * Primo slot che si può assegnare a un nuovo biglietto: il suo treno non è ancora uscito dalla galleria
   * (cambiarne la destinazione non fa «saltare» un treno già visibile).
   */
  firstBookableSlot(now) {
    return Math.ceil((now + ARRIVE_LEAD + 1) / SLOT_MIN);
  }

  /** Treno d'arrivo da un'altra città: fermo al binario per qualche minuto, poi riparte verso la galleria. */
  setArrival(track, code, now) {
    this.arrival = { track, code, dep: now + 7, s: -1, shift: 0, dest: this.cityId };
  }

  /** Punto della banchina accanto al treno d'arrivo (comparsa del giocatore che scende). */
  arrivalSpot(track) {
    const S = STATION;
    const P = S.platforms.find((p) => p.tracks.includes(track)) || S.platforms[0];
    const side = S.tracks[track] < P.x ? -1 : 1;
    return { x: P.x + side * 1.9, z: S.platZ0 - 46, facing: 0 };
  }

  /** Treno fermo in banchina vicino al giocatore (per salire con [E]). */
  boardable(feet) {
    const S = STATION;
    if (feet.y < S.platH - 0.2) return null;
    for (const t of this.trains) {
      if (t.phase !== 'dwell' || !t.plan || t.plan.arrivalOnly) continue;
      const P = S.platforms.find((p) => p.tracks.includes(t.track));
      if (!P || Math.abs(feet.x - P.x) > S.platW / 2 + 0.2) continue;
      if (Math.abs(feet.x - t.x) > 3.4) continue;
      if (feet.z > t.southZ + 1 || feet.z < t.northZ - 1) continue;
      if (t.rel > -0.6) continue; // porte chiuse: il treno sta per partire
      return t;
    }
    return null;
  }

  update(dt, g, focus) {
    const S = STATION;
    const now = ((g.railDay ? g.railDay() : g.day) - 1) * 1440 + g.hour * 60; // da ospite col giorno dell'host
    this.now = now;
    for (const t of this.trains) t.plan = null;
    // Treno su cui sei appena arrivato
    if (this.arrival) {
      const a = this.arrival;
      if (now > a.dep + RUN_MIN + 1) this.arrival = null;
      else this.trains[a.track].plan = { ...a, arrivalOnly: true };
    }
    const sMin = Math.ceil((now - RUN_MIN) / SLOT_MIN), sMax = Math.floor((now + ARRIVE_LEAD) / SLOT_MIN);
    for (let s = sMin; s <= sMax; s++) {
      const info = this.slot(s);
      const t = this.trains[info.track];
      if (t.plan && t.plan.arrivalOnly) continue;
      t.plan = info;
    }
    for (const t of this.trains) t.update(now);
    this.updateEffects(dt, g, focus, now);
    // Tabellone e display: una volta per minuto di gioco
    const minute = Math.floor(now);
    if (minute !== this.lastBoardMin) {
      this.lastBoardMin = minute;
      this.drawBoard(now, g);
    }
    // Orologio della facciata
    const h = g.hour % 12, m = (g.hour * 60) % 60;
    this.hourHand.rotation.z = -(h / 12) * Math.PI * 2;
    this.minHand.rotation.z = -(m / 60) * Math.PI * 2;
    // Persone: animate solo se il giocatore è vicino
    const near = focus && Math.abs(focus.x - S.x) < 170 && focus.z < S.courtZ1 + 120 && focus.z > S.platZ1 - 60;
    if (near) {
      for (const p of this.people) p.anim.update(dt, { speed: 0, state: p.state, look: Math.sin(this.now * 0.6 + p.phase) * 0.35 });
    }
  }

  /** Dopo il passo della fisica: le mesh dei treni seguono i corpi cinematici. */
  sync() {
    for (const t of this.trains) t.sync();
  }

  /** Suoni, annunci, segnali e capotreno in base alle fasi dei treni. */
  updateEffects(dt, g, focus, now) {
    const S = STATION;
    const indoor = !!g.interior;
    // Annunci solo dentro la stazione (fabbricato, atrio, banchine): uscendo si interrompono subito
    const inside = !!focus && !indoor && this.inZone(focus);
    if (this.wasInside && !inside) this.silence();
    this.wasInside = inside;
    let rumble = 0, rumbleSpeed = 0;
    let conductorAt = null;
    this.trains.forEach((t, i) => {
      const sig = this.signalMats[i];
      const go = t.phase === 'departing' || (t.phase === 'dwell' && t.rel > -1);
      sig.green.emissiveIntensity = go ? 2.2 : 0;
      sig.red.emissiveIntensity = go ? 0 : 2.0;
      if (!focus || t.phase === 'away' || !t.plan) return;
      const dz = Math.max(t.northZ - focus.z, focus.z - t.southZ, 0);
      const d = Math.hypot(focus.x - t.x, dz);
      if (Math.abs(t.speed) > 0.5) {
        const lvl = Math.max(0, 1 - d / 260) * Math.min(1, Math.abs(t.speed) / 18);
        if (lvl > rumble) { rumble = lvl; rumbleSpeed = Math.abs(t.speed); }
      }
      if (indoor) return;
      const key = (ev) => `${t.plan.s}:${t.plan.dep}:${ev}`;
      const once = (ev, fn) => { const k = key(ev); if (!this.announced.has(k)) { this.announced.add(k); fn(); } };
      if (t.phase === 'arriving' && t.z > S.tunnelZ - 6 && d < 520) once('horn-in', () => audio.trainHorn(Math.max(0.15, 1 - d / 520)));
      if (t.phase === 'arriving' && t.z > S.stopZ - 90 && d < 180) once('brake', () => audio.trainBrake(Math.max(0.2, 1 - d / 180)));
      if (t.phase === 'dwell' && !t.plan.arrivalOnly) {
        conductorAt = t;
        if (inside) once('arrived', () => this.announce(t.plan, 'arrived'));
        if (t.rel > -2.2 && inside) once('call', () => this.announce(t.plan, 'call'));
        if (t.rel > -1.0 && d < 90) once('whistle', () => { audio.whistle(0.9); audio.trainDoors(); });
      }
      if (t.phase === 'departing' && t.rel < 0.6 && d < 300) once('horn-out', () => audio.trainHorn(Math.max(0.15, 1 - d / 300) * 0.8));
    });
    audio.trainRumble(indoor ? 0 : rumble, rumbleSpeed);
    if (this.announced.size > 200) this.announced.clear();
    // Capotreno accanto al treno in imbarco (lato banchina)
    const c = this.conductor;
    if (conductorAt) {
      const P = S.platforms.find((p) => p.tracks.includes(conductorAt.track));
      const side = conductorAt.x < P.x ? -1 : 1;
      c.p.position.set(P.x + side * 2.2, S.platH, S.stopZ - 40);
      c.p.rotation.y = side < 0 ? -Math.PI / 2 : Math.PI / 2;
      c.state = conductorAt.rel > -1.2 ? 'give' : 'auto';
    } else c.p.position.set(-9000, 0, -9000);
  }

  /** Annuncio sonoro (gong + voce nella lingua del gioco, se disponibile) e sottotitolo. */
  announce(info, kind) {
    const dest = destLabel(info);
    const text = kind === 'arrived'
      ? tr(`Il treno ${info.code} ${info.num} per ${dest}, in partenza alle ore ${clockOf(info.dep)}, è in arrivo al binario ${info.track + 1}.`)
      : tr(`Il treno ${info.code} ${info.num} per ${dest} è in partenza dal binario ${info.track + 1}. Allontanarsi dalla linea gialla.`);
    audio.stationChime();
    this.lastAnnouncement = { text, t: performance.now() };
    if (this.onAnnounce) this.onAnnounce(text);
    if (this.speakTimer) clearTimeout(this.speakTimer);
    this.speakTimer = setTimeout(() => {
      this.speakTimer = 0;
      if (!this.wasInside) return; // nel frattempo sei uscito dalla stazione
      try {
        const s = window.speechSynthesis;
        if (!s || s.speaking) return;
        const u = new SpeechSynthesisUtterance(text);
        const loc = getLocale();
        u.lang = loc;
        u.rate = 0.98;
        u.volume = 0.8;
        const v = s.getVoices().find((x) => x.lang && x.lang.toLowerCase().startsWith(loc.slice(0, 2).toLowerCase()));
        if (v) u.voice = v;
        u.onend = u.onerror = () => { if (this.utter === u) this.utter = null; };
        this.utter = u;
        s.speak(u);
      } catch (e) { /* sintesi vocale non disponibile */ }
    }, 1500);
  }

  /** Dentro la stazione: fabbricato viaggiatori, atrio di testa, binari e banchine (non il piazzale). */
  inZone(p) {
    const S = STATION;
    return p.x > S.bx0 - 1 && p.x < S.bx1 + 1 && p.z < S.bldZ1 + 1 && p.z > S.platZ1 - 6;
  }

  /** Annuncio interrotto subito: voce, voce in attesa e sottotitolo. */
  silence() {
    if (this.speakTimer) { clearTimeout(this.speakTimer); this.speakTimer = 0; }
    if (this.utter) {
      this.utter = null;
      try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) { /* nessuna voce */ }
    }
    if (this.onSilence) this.onSilence();
  }

  /** Tabellone di partenze ('dep') o arrivi ('arr') su canvas: atrio e totem del piazzale. */
  paintBoard(ctx, W, H, kind, list, now, ticket = null) {
    const font = (w, s) => `${w} ${s}px Inter, Arial, sans-serif`;
    ctx.fillStyle = '#06122e';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#0d2a6b';
    ctx.fillRect(0, 0, W, 72);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd200';
    ctx.font = font(800, 40);
    ctx.fillText(tr(kind === 'arr' ? 'ARRIVI' : 'PARTENZE'), 22, 37);
    ctx.fillStyle = '#d6e3ff';
    ctx.font = font(600, 22);
    ctx.fillText(this.name, 300, 38);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.font = font(700, 38);
    ctx.fillText(clockOf(now), W - 22, 37);
    const cols = [22, 150, 330, 800, 880];
    ctx.textAlign = 'left';
    ctx.fillStyle = '#7fa8ff';
    ctx.font = font(700, 19);
    [tr('ORA'), tr('TRENO'), tr(kind === 'arr' ? 'PROVENIENZA' : 'DESTINAZIONE'), tr('BIN.'), tr('STATO')].forEach((h, i) => ctx.fillText(h, cols[i], 94));
    const blink = Math.floor(now * 2) % 2 === 0;
    list.forEach((d, i) => {
      const y = 132 + i * 62;
      ctx.fillStyle = i % 2 ? '#0a1a40' : '#081634';
      ctx.fillRect(0, y - 29, W, 60);
      if (ticket && ticket.slot === d.s && ticket.to === d.dest) { ctx.fillStyle = 'rgba(255,210,0,0.16)'; ctx.fillRect(0, y - 29, W, 60); }
      const at = kind === 'arr' ? d.arr : d.dep, rel = now - at;
      let note = tr('IN ORARIO'), col = '#ffffff';
      if (kind === 'arr') {
        if (rel >= 0) { note = tr('ARRIVATO'); col = '#9aa7c2'; } else if (rel >= -(ARRIVE_LEAD - DWELL_MIN)) { note = tr('IN ARRIVO'); col = '#ffb547'; }
      } else if (rel >= 0) { note = tr('PARTITO'); col = '#9aa7c2'; }
      else if (rel >= -DWELL_MIN) { note = tr('IMBARCO'); col = blink ? '#4dff88' : '#1f9c50'; }
      else if (rel >= -ARRIVE_LEAD) { note = tr('IN ARRIVO'); col = '#ffb547'; }
      ctx.font = font(700, 30);
      ctx.fillStyle = '#ffd200';
      ctx.fillText(clockOf(at), cols[0], y);
      ctx.font = font(700, 24);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`${d.code} ${d.num}`, cols[1], y);
      ctx.font = font(700, 28);
      ctx.fillStyle = '#ffd200';
      let label = destLabel(kind === 'arr' ? d.origin : d).toUpperCase();
      while (ctx.measureText(label).width > 450 && label.length > 4) label = label.slice(0, -2);
      ctx.fillText(label, cols[2], y);
      ctx.font = font(800, 32);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(String(d.track + 1), cols[3] + 18, y);
      ctx.font = font(800, 20);
      ctx.fillStyle = col;
      ctx.fillText(note, cols[4], y);
    });
  }

  drawBoard(now, g) {
    const c = this.boardCanvas, ctx = c.getContext('2d');
    const W = c.width, H = c.height;
    const font = (w, s) => `${w} ${s}px Inter, Arial, sans-serif`;
    this.paintBoard(ctx, W, H, 'dep', this.departures(now, 6), now, g.state && g.state.ticket);
    this.boardTex.needsUpdate = true;
    // Display di banchina: prossima partenza da quel binario
    for (const disp of this.platDisplays) {
      const cx = disp.canvas.getContext('2d');
      cx.fillStyle = '#06122e';
      cx.fillRect(0, 0, 512, 128);
      cx.fillStyle = '#ffffff';
      cx.font = font(900, 84);
      cx.textAlign = 'center';
      cx.textBaseline = 'middle';
      cx.fillText(String(disp.track + 1), 58, 66);
      let next = null;
      for (let s = Math.ceil((now - 1) / SLOT_MIN); s < Math.ceil((now - 1) / SLOT_MIN) + 8; s++) {
        const d = this.slot(s);
        if (d.track === disp.track) { next = d; break; }
      }
      if (this.arrival && this.arrival.track === disp.track) next = null;
      cx.textAlign = 'left';
      if (next) {
        cx.fillStyle = '#ffd200';
        cx.font = font(800, 34);
        cx.fillText(`${clockOf(next.dep)}  ${next.code} ${next.num}`, 120, 40);
        cx.font = font(700, 30);
        cx.fillStyle = '#ffffff';
        let label = destLabel(next).toUpperCase();
        while (cx.measureText(label).width > 380 && label.length > 4) label = label.slice(0, -2);
        cx.fillText(label, 120, 90);
      } else {
        cx.fillStyle = '#9aa7c2';
        cx.font = font(700, 30);
        cx.fillText(this.arrival && this.arrival.track === disp.track ? tr('TRENO IN ARRIVO · NON SALIRE') : '—', 120, 64);
      }
      disp.tex.needsUpdate = true;
    }
  }

  dispose() {
    for (const t of this.trains) t.removeMesh();
    for (const tpl of Object.values(this.templates)) {
      for (const [, geo] of tpl.parts) geo.dispose();
      for (const geo of Object.values(tpl.lights)) geo.dispose();
    }
    this.templates = {};
    audio.trainRumble(0, 0);
  }
}
