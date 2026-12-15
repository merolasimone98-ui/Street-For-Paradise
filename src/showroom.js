// Concessionari a più piani: Concessionario Auto (porta 'garage'), Moto & Vespe ('motodealer') e Bici & Monopattini
// ('bikeshop'). Reception con il controllo di carta d'identità e patente (obbligatorio prima di comprare), piani
// collegati da scale a due rampe praticabili e da un ascensore funzionante (chiamata al piano, pulsantiera in cabina,
// porte automatiche con fotocellula, display del piano, corsa con accelerazione e frenata), veicoli esposti su pedane
// (uno per piano su pedana girevole) con la scheda [E]: targa, prestazioni, prezzo, colori e acquisto. Il ritiro
// dell'usato è al piano terra del Concessionario Auto; il venditore di ogni piano mostra il catalogo del salone.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { Batch } from './railway.js';
import { makePerson, HumanAnimator, randomLook } from './characters.js';
import { buildModelMesh, SPECS, GEARS, TANK_LITERS, kindIcon } from './vehicle.js';
import { VEHICLE_MODELS } from './items.js';
import { licenseFor, requiredLicense, plateFor, licenseList, LICENSES, LICENSE_ORDER } from './licenses.js';
import { formatMoney, getCity } from './birthdata.js';
import { tr } from './i18n.js';
import { audio } from './audio.js';

/* =====================================================================
   Misure comuni (metri, coordinate locali dell'interno: ingresso a +Z)
   ===================================================================== */
const FH = 4.5; // altezza di un piano (soletta compresa)
const SLAB = 0.3;
const RISE = 0.125; // alzata
const TREAD = 0.28; // pedata
const STEPS = 18; // alzate per rampa: due rampe = un piano
const RUN = STEPS * TREAD; // sviluppo di una rampa (5,04 m)
const LAND = 1.8; // pianerottolo intermedio
const FLIGHT = 1.45; // larghezza di una rampa
const SPINE = 0.2; // muretto tra le due rampe
const CORE = FLIGHT * 2 + SPINE; // profondità di vano scala e vano ascensore
const LIFT = { w: 3.0, open: 1.2, doorH: 2.4, vmax: 1.8, acc: 1.0, doorT: 1.0 };
const SPIN = 0.28; // velocità delle pedane girevoli (rad/s)
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ease = (t) => t * t * (3 - 2 * t);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });
const H2 = Math.PI / 2;

/** Potenza dichiarata (solo per la scheda): cavalli per i motori a scoppio, watt per quelli elettrici. */
const POWER_CV = {
  motorino: 4, scooter125: 12, vespa_primavera: 4, vespa_special: 4, vespa_primavera125: 11, vespa_special125: 12,
  moto_naked: 70, moto_sport: 200, ninja_h2r: 310, quad125: 9, utilitaria: 70, berlina: 130, suv: 190, sportiva: 560,
};
const POWER_W = { ebike: 250, monopattino_el: 350 };
/** Autonomia della batteria dichiarata dal costruttore (km). */
const RANGE_KM = { ebike: 80, monopattino_el: 30 };
/** Posti a sedere (scheda). */
const SEATS = { bike: 1, kick: 1, scooter: 2, moto: 2, quad: 2, car_small: 4, car: 5, suv: 5, sport: 2 };

/**
 * I tre saloni. slots: [piano, modello, indice del colore, x, z, rotazione, pedana girevole]; staff: punti dei venditori
 * e dei clienti; desk = reception (sempre al piano terra, a destra dell'ingresso).
 */
export const SHOWROOMS = {
  garage: {
    short: 'Concessionario Auto', title: 'PARADISE MOTORS', W: 34, D: 26, floors: 3,
    accent: '#8fd0ff', accentHex: 0x4fb6ff, wall: 0xeef1f4, wallDark: 0x2a313b, tile: [236, 238, 240], uniform: 0xf4f6f8, pants: 0x1e2a3c,
    floorNames: ['Piano terra · Reception e city car', 'Piano 1 · Berline e SUV', 'Piano 2 · Sportive'],
    posters: [['LA CITTÀ È TUA', 'City car da'], ['SPAZIO PER TUTTI', 'Berline e SUV da'], ['PURA ADRENALINA', 'Sportive da']],
    desk: { x: 9.5, z: 8 },
    usedDesk: { x: -9.5, z: 8 },
    slots: [
      [0, 'utilitaria', 0, 0, -1.6, 0.5, true],
      [0, 'utilitaria', 1, -9, -4.6, 0.6],
      [0, 'utilitaria', 2, 9, -4.6, -0.6],
      [0, 'utilitaria', 3, -9, 2.6, 2.5],
      [1, 'suv', 0, 0, -1.6, 0.4, true],
      [1, 'berlina', 0, -9, -4.6, 0.6],
      [1, 'berlina', 1, -9, 3.6, 2.5],
      [1, 'suv', 1, 9, 3.6, -2.5],
      [1, 'berlina', 2, 9, -4.6, -0.6],
      [2, 'sportiva', 0, 0, -1.6, 0.5, true],
      [2, 'sportiva', 1, -9, -4.6, 0.6],
      [2, 'sportiva', 2, -9, 3.6, 2.5],
      [2, 'suv', 2, 9, 3.6, -2.5],
      [2, 'berlina', 3, 9, -4.6, -0.6],
    ],
    sellers: [[0, 4.2, 2.6, -2.4], [1, 4.4, 3.2, -2.6], [2, 4.4, 3.2, -2.6]],
    customers: [[0, -6.2, -1.2, -2.3], [1, -6.0, 0.4, -1.9], [1, 6.4, -1.4, 2.2], [2, -5.8, -0.6, -2.0]],
  },
  motodealer: {
    short: 'Moto & Vespe', title: 'PARADISE MOTO', W: 28, D: 22, floors: 3,
    accent: '#ffb347', accentHex: 0xff8a1f, wall: 0xf1efec, wallDark: 0x2b2622, tile: [214, 216, 218], uniform: 0x1d1f23, pants: 0x1d1f23,
    floorNames: ['Piano terra · Reception, scooter e quad', 'Piano 1 · Vespa', 'Piano 2 · Moto'],
    posters: [['MUOVITI LIBERO', 'Scooter da'], ['STILE ITALIANO', 'Vespa da'], ['NATA PER CORRERE', 'Moto da']],
    desk: { x: 6.8, z: 6.0 },
    slots: [
      [0, 'scooter125', 0, 0, -2.2, 0.6, true],
      [0, 'motorino', 0, -9, -4.2, H2],
      [0, 'motorino', 1, -9, -1.8, H2],
      [0, 'motorino', 2, -9, 0.6, H2],
      [0, 'scooter125', 1, -9, 3.0, H2],
      [0, 'quad125', 0, 7.6, -3.6, -0.8],
      [0, 'quad125', 1, 7.6, 0.4, -2.3],
      [1, 'vespa_special125', 0, 0, -2.2, 0.6, true],
      [1, 'vespa_primavera', 0, -9, -4.2, H2],
      [1, 'vespa_primavera', 1, -9, -1.8, H2],
      [1, 'vespa_special', 0, -9, 0.6, H2],
      [1, 'vespa_special', 2, -9, 3.0, H2],
      [1, 'vespa_primavera125', 0, 8.6, -4.2, -H2],
      [1, 'vespa_primavera125', 3, 8.6, -1.8, -H2],
      [1, 'vespa_special125', 1, 8.6, 0.6, -H2],
      [1, 'vespa_primavera', 3, 8.6, 3.0, -H2],
      [2, 'ninja_h2r', 0, 0, -2.2, 0.6, true],
      [2, 'moto_naked', 0, -9, -4.2, H2],
      [2, 'moto_naked', 1, -9, -1.2, H2],
      [2, 'moto_naked', 2, -9, 1.8, H2],
      [2, 'moto_sport', 0, 8.6, -4.2, -H2],
      [2, 'moto_sport', 1, 8.6, -1.2, -H2],
      [2, 'ninja_h2r', 1, 8.6, 1.8, -H2],
    ],
    sellers: [[0, 3.0, 1.6, -2.6], [1, 3.2, 1.4, -2.6], [2, 3.2, 1.4, -2.6]],
    customers: [[0, -6.6, -0.6, -1.6], [1, -6.8, 2.0, -1.4], [2, 6.4, -2.8, 1.7], [2, -6.4, 0.4, -1.6]],
  },
  bikeshop: {
    short: 'Bici & Monopattini', title: 'PARADISE BIKE', W: 24, D: 18, floors: 2,
    accent: '#7dff9a', accentHex: 0x2fd46a, wall: 0xf2f3ef, wallDark: 0x22302a, tile: [222, 220, 214], uniform: 0x2f7d4a, pants: 0x23262b,
    floorNames: ['Piano terra · Reception e biciclette', 'Piano 1 · E-bike e monopattini'],
    posters: [['PEDALA LA CITTÀ', 'Biciclette da'], ['ELETTRICO È FACILE', 'Monopattini da']],
    desk: { x: 5.2, z: 4.6 },
    slots: [
      [0, 'mtb', 0, 0, -1.8, 0.6, true],
      [0, 'bici', 0, -7.6, -3.4, H2],
      [0, 'bici', 1, -7.6, -1.6, H2],
      [0, 'bici', 2, -7.6, 0.2, H2],
      [0, 'mtb', 1, 6.6, -3.4, -H2],
      [0, 'bici', 1, 6.6, -1.6, -H2],
      [1, 'ebike', 0, 0, -1.8, 0.6, true],
      [1, 'ebike', 1, -7.6, -3.4, H2],
      [1, 'ebike', 2, -7.6, -1.6, H2],
      [1, 'monopattino', 0, -7.6, 0.4, H2],
      [1, 'monopattino', 1, -7.6, 1.8, H2],
      [1, 'monopattino_el', 0, 6.6, -3.4, -H2],
      [1, 'monopattino_el', 1, 6.6, -2.0, -H2],
      [1, 'monopattino_el', 2, 6.6, -0.6, -H2],
      [1, 'monopattino', 2, 6.6, 0.8, -H2],
    ],
    sellers: [[0, 2.6, 1.2, -2.6], [1, 2.6, 1.2, -2.6]],
    customers: [[0, -5.2, -0.8, -1.5], [1, 4.4, -2.6, 1.6]],
  },
};
export const SHOWROOM_TYPES = Object.keys(SHOWROOMS);
export const floorLabel = (S, f) => S.floorNames[f] || `Piano ${f}`;

/** Nuovo identificativo (e quindi nuova targa) per un veicolo esposto. */
const newUid = () => `v${Date.now().toString(36)}${Math.floor(Math.random() * 46656).toString(36).padStart(3, '0')}`;

/* =====================================================================
   Prestazioni per la scheda (stesso modello di guida di vehicle.js)
   ===================================================================== */
/**
 * Tempo (s) per passare da 0 a v (m/s) con l'acceleratore premuto: dv/dt = a·(1 − v/vmax), poi costante a 0,15·a
 * oltre l'85% della velocità massima (come Vehicle.update con il cambio automatico).
 */
function accelTime(spec, v) {
  const vmax = spec.maxSpeed, a = spec.accel;
  if (v >= vmax * 0.99) return null;
  const knee = 0.85 * vmax;
  if (v <= knee) return -(vmax / a) * Math.log(1 - v / vmax);
  return -(vmax / a) * Math.log(0.15) + (v - knee) / (0.15 * a);
}

/** Scheda tecnica di un modello: righe [etichetta, valore]. */
export function vehicleFacts(model, speedUnit = 'kmh') {
  const def = VEHICLE_MODELS[model];
  const spec = { ...SPECS[def.kind], ...(def.spec || {}) };
  const mph = speedUnit === 'mph';
  const speed = (ms) => (mph ? `${Math.round(ms * 2.23694)} mph` : `${Math.round(ms * 3.6)} km/h`);
  const rows = [];
  const kmh = spec.maxSpeed * 3.6;
  if (def.electric) rows.push(['Motore', `Elettrico · ${POWER_W[model] || 250} W`]);
  else if (def.kind === 'bike' || def.kind === 'kick') rows.push(['Motore', 'A spinta muscolare']);
  else {
    const cv = POWER_CV[model] || Math.round(def.cc / 12);
    rows.push(['Motore', `${def.cc.toLocaleString('it-IT')} cc · ${cv} CV (${Math.round(cv * 0.7355)} kW)`]);
  }
  rows.push(['Velocità massima', speed(spec.maxSpeed)]);
  const target = [100, 50, 30, 20, 15].find((t) => t < kmh * 0.97) || 10;
  const t = accelTime(spec, target / 3.6);
  if (t != null) rows.push([`Accelerazione 0-${mph ? Math.round(target * 0.621) : target} ${mph ? 'mph' : 'km/h'}`, `${t.toFixed(1).replace('.', ',')} s`]);
  const gears = def.gears || GEARS[def.kind] || 0;
  let box;
  if (def.kind === 'bike') box = def.electric ? 'Pedalata assistita · 7 rapporti' : model === 'mtb' ? 'Deragliatore · 21 rapporti' : 'Cambio al mozzo · 3 rapporti';
  else if (def.kind === 'kick') box = 'Nessun cambio';
  else if (def.gears) box = `Manuale · ${gears} marce al manubrio`;
  else if (!gears) box = 'Automatico a variatore';
  else box = `${gears} marce · automatico o manuale`;
  rows.push(['Cambio', box]);
  rows.push(['Massa', `${Math.round(spec.mass)} kg`]);
  if (def.electric) rows.push(['Autonomia', `${RANGE_KM[model] || 40} km · batteria al litio`]);
  else if (TANK_LITERS[def.kind]) rows.push(['Serbatoio', `${TANK_LITERS[def.kind]} l`]);
  rows.push(['Posti', String(SEATS[def.kind] || 1)]);
  return rows;
}

/* =====================================================================
   Fisica: corpi statici composti per zona (anche ruotati)
   ===================================================================== */
class Phys {
  constructor(I) {
    this.I = I;
    this.O = I.group.position;
    this.bodies = new Map();
  }

  body(key) {
    let b = this.bodies.get(key);
    if (!b) {
      b = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: this.I.staticMaterial });
      b.position.set(this.O.x, this.O.y, this.O.z);
      this.bodies.set(key, b);
    }
    return b;
  }

  /** Box per estremi (coordinate locali). */
  box(key, x0, x1, y0, y1, z0, z1) {
    const xa = Math.min(x0, x1), xb = Math.max(x0, x1), za = Math.min(z0, z1), zb = Math.max(z0, z1);
    this.body(key).addShape(new CANNON.Box(new CANNON.Vec3((xb - xa) / 2, (y1 - y0) / 2, (zb - za) / 2)),
      new CANNON.Vec3((xa + xb) / 2, (y0 + y1) / 2, (za + zb) / 2));
  }

  /** Box per centro e misure, ruotato attorno a Y. */
  rbox(key, cx, cy, cz, w, h, d, ry) {
    const q = new CANNON.Quaternion();
    q.setFromEuler(0, ry, 0);
    this.body(key).addShape(new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)), new CANNON.Vec3(cx, cy, cz), q);
  }

  /** Corpo singolo che si può spostare o disattivare (porte, cabina, pedane). Coordinate locali del centro. */
  single(w, h, d, x, y, z) {
    const b = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: this.I.staticMaterial });
    if (w > 0) b.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)));
    b.position.set(this.O.x + x, this.O.y + y, this.O.z + z);
    return b;
  }

  add(b) {
    this.I.physics.addBody(b);
    this.I.bodies.push(b);
    return b;
  }

  finish() {
    for (const b of this.bodies.values()) this.add(b);
    this.bodies.clear();
  }
}

/* =====================================================================
   Texture procedurali
   ===================================================================== */
const makeCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
function canvasTexture(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const rgb = (a, d = 0) => `rgb(${clamp(Math.round(a[0] + d), 0, 255)},${clamp(Math.round(a[1] + d), 0, 255)},${clamp(Math.round(a[2] + d), 0, 255)})`;

/** Gres porcellanato lucido 120 × 120 (2 × 2 lastre per tela) con venature leggere e fughe sottili. */
function tileTexture(rng, base) {
  const c = makeCanvas(512, 512);
  const g = c.getContext('2d');
  g.fillStyle = rgb(base, -38); g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    const x0 = i * 256, y0 = j * 256;
    g.fillStyle = rgb(base, (rng() - 0.5) * 8);
    g.fillRect(x0 + 2, y0 + 2, 252, 252);
    g.save();
    g.beginPath(); g.rect(x0 + 2, y0 + 2, 252, 252); g.clip();
    for (let k = 0; k < 16; k++) {
      g.globalAlpha = 0.05 + rng() * 0.07;
      g.strokeStyle = rng() < 0.5 ? '#ffffff' : rgb(base, -40);
      g.lineWidth = 0.6 + rng() * 2.2;
      const sx = x0 + rng() * 256, sy = y0 + rng() * 256;
      g.beginPath();
      g.moveTo(sx, sy);
      g.bezierCurveTo(sx + rng() * 120 - 60, sy + rng() * 120 - 60, sx + rng() * 180 - 90, sy + rng() * 180 - 90, sx + rng() * 240 - 120, sy + rng() * 240 - 120);
      g.stroke();
    }
    g.restore();
  }
  g.globalAlpha = 1;
  const t = canvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Vista dalle vetrate: palazzi di fronte, marciapiede e strada (giorno, tramonto o notte secondo l'ora). */
function streetViewTexture(rng, hour) {
  const c = makeCanvas(1024, 256);
  const g = c.getContext('2d');
  const night = hour < 6.4 || hour > 20.2;
  const dusk = !night && (hour < 7.6 || hour > 18.6);
  const sky = g.createLinearGradient(0, 0, 0, 176);
  if (night) { sky.addColorStop(0, '#070d1c'); sky.addColorStop(1, '#1b2742'); }
  else if (dusk) { sky.addColorStop(0, '#4f6d9f'); sky.addColorStop(1, '#f0aa72'); }
  else { sky.addColorStop(0, '#76aee6'); sky.addColorStop(1, '#d9e9f6'); }
  g.fillStyle = sky; g.fillRect(0, 0, 1024, 256);
  let x = -30;
  while (x < 1050) {
    const w = 64 + rng() * 120, h = 64 + rng() * 96;
    const tone = night ? 16 + rng() * 14 : 118 + rng() * 76;
    g.fillStyle = `rgb(${tone | 0},${(tone - 6) | 0},${(tone - 14) | 0})`;
    g.fillRect(x, 176 - h, w, h + 6);
    for (let wy = 176 - h + 9; wy < 166; wy += 16) {
      for (let wx = x + 7; wx < x + w - 10; wx += 14) {
        const lit = night ? rng() < 0.42 : rng() < 0.06;
        g.fillStyle = lit ? 'rgba(255,212,138,0.95)' : night ? 'rgba(18,24,34,0.9)' : 'rgba(68,88,110,0.55)';
        g.fillRect(wx, wy, 8, 10);
      }
    }
    x += w + 4 + rng() * 12;
  }
  g.fillStyle = night ? '#26282c' : '#a19e97'; g.fillRect(0, 176, 1024, 16);
  g.fillStyle = night ? '#141619' : '#4b4e53'; g.fillRect(0, 192, 1024, 64);
  g.fillStyle = night ? '#87896f' : '#ece8d8';
  for (let k = 8; k < 1024; k += 72) g.fillRect(k, 222, 38, 4);
  // Lampioni accesi la sera
  if (night || dusk) {
    for (let k = 60; k < 1024; k += 210) {
      g.fillStyle = '#30343a'; g.fillRect(k, 120, 4, 72);
      const glow = g.createRadialGradient(k + 2, 120, 1, k + 2, 120, 26);
      glow.addColorStop(0, 'rgba(255,222,160,0.95)'); glow.addColorStop(1, 'rgba(255,222,160,0)');
      g.fillStyle = glow; g.fillRect(k - 26, 94, 56, 56);
    }
  }
  return canvasTexture(c);
}

/** Insegna nella lingua scelta: la tela segue le proporzioni del pannello. */
function labelTexture(text, fg, bg, aspect = 4) {
  const ch = aspect * 128 > 1100 || aspect < 2.5 ? 128 : 192;
  const cw = Math.min(2048, Math.max(128, Math.round(ch * aspect)));
  const c = makeCanvas(cw, ch);
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, cw, ch);
  const s = tr(text);
  let size = Math.round(ch * 0.52);
  const setFont = () => { g.font = `600 ${size}px "Oswald", "Impact", sans-serif`; };
  setFont();
  while (g.measureText(s).width > cw - ch * 0.34 && size > 12) { size -= 2; setFont(); }
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (ch > 128) { g.shadowColor = fg; g.shadowBlur = 14; }
  g.fillText(s, cw / 2, ch * 0.53);
  return canvasTexture(c);
}

/** Display dell'ascensore: numero del piano e freccia di salita/discesa. */
function liftTexture(f, dir) {
  const c = makeCanvas(128, 64);
  const g = c.getContext('2d');
  g.fillStyle = '#07080a'; g.fillRect(0, 0, 128, 64);
  g.fillStyle = '#ff3b2e'; g.shadowColor = '#ff2010'; g.shadowBlur = 10;
  g.font = '700 46px "Oswald", "Impact", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(f === 0 ? 'T' : String(f), 50, 34);
  if (dir) {
    g.beginPath();
    if (dir > 0) { g.moveTo(96, 16); g.lineTo(112, 38); g.lineTo(80, 38); } else { g.moveTo(96, 48); g.lineTo(112, 26); g.lineTo(80, 26); }
    g.closePath(); g.fill();
  }
  return canvasTexture(c);
}

/** Manifesto pubblicitario: sfondo sfumato, sagoma del mezzo, slogan e prezzo di partenza. */
function posterTexture(S, k, title, sub, price) {
  const c = makeCanvas(512, 720);
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, 720);
  bg.addColorStop(0, S.accent); bg.addColorStop(0.55, '#20252c'); bg.addColorStop(1, '#0c0e11');
  g.fillStyle = bg; g.fillRect(0, 0, 512, 720);
  g.globalAlpha = 0.18;
  for (let i = 0; i < 9; i++) { g.fillStyle = '#ffffff'; g.fillRect(-40 + i * 70, 0, 18, 720); }
  g.globalAlpha = 1;
  // Sagoma: auto, moto/scooter o bici a seconda del salone
  g.fillStyle = '#0b0c0f'; g.strokeStyle = '#0b0c0f'; g.lineWidth = 14; g.lineCap = 'round';
  const wheel = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.fillStyle = '#9aa1a8'; g.beginPath(); g.arc(x, y, r * 0.45, 0, Math.PI * 2); g.fill(); g.fillStyle = '#0b0c0f'; };
  if (S === SHOWROOMS.garage) {
    g.beginPath(); g.moveTo(70, 470); g.lineTo(96, 410); g.quadraticCurveTo(180, 350, 300, 352); g.quadraticCurveTo(380, 360, 420, 410);
    g.lineTo(450, 420); g.lineTo(452, 470); g.closePath(); g.fill();
    wheel(150, 472, 40); wheel(380, 472, 40);
  } else if (S === SHOWROOMS.motodealer) {
    g.beginPath(); g.moveTo(140, 430); g.lineTo(230, 380); g.lineTo(330, 380); g.lineTo(380, 430); g.stroke();
    g.beginPath(); g.moveTo(330, 380); g.lineTo(360, 330); g.lineTo(390, 330); g.stroke();
    wheel(150, 460, 46); wheel(380, 460, 46);
  } else {
    g.beginPath(); g.moveTo(150, 460); g.lineTo(230, 380); g.lineTo(330, 380); g.lineTo(370, 460); g.moveTo(230, 380); g.lineTo(270, 460); g.lineTo(330, 380);
    g.moveTo(330, 380); g.lineTo(320, 340); g.lineTo(350, 336); g.stroke();
    g.lineWidth = 8;
    for (const x of [150, 370]) { g.beginPath(); g.arc(x, 460, 52, 0, Math.PI * 2); g.stroke(); }
  }
  g.fillStyle = '#ffffff'; g.textAlign = 'center';
  const fit = (text, size, y, weight = 700) => {
    let s = size;
    g.font = `${weight} ${s}px "Oswald", "Impact", sans-serif`;
    while (g.measureText(text).width > 460 && s > 16) { s -= 2; g.font = `${weight} ${s}px "Oswald", "Impact", sans-serif`; }
    g.fillText(text, 256, y);
  };
  fit(tr(title), 58, 150);
  g.fillStyle = 'rgba(255,255,255,0.8)';
  fit(S.title, 30, 200, 500);
  g.fillStyle = '#ffffff';
  fit(`${tr(sub)} ${price}`, 40, 600);
  g.fillStyle = S.accent; g.fillRect(156, 626, 200, 6);
  return canvasTexture(c);
}

function showroomMaterials(S, rng, hour) {
  const tile = tileTexture(rng, S.tile);
  const M = {
    floor: new THREE.MeshStandardMaterial({ map: tile, roughness: 0.14, metalness: 0.02 }),
    ceiling: std(0xf4f5f6, { roughness: 0.95 }),
    wall: std(S.wall, { roughness: 0.85 }),
    wallDark: std(S.wallDark, { roughness: 0.55, metalness: 0.15 }),
    accent: new THREE.MeshStandardMaterial({ color: S.accentHex, emissive: S.accentHex, emissiveIntensity: 0.45, roughness: 0.4 }),
    led: new THREE.MeshStandardMaterial({ color: S.accentHex, emissive: S.accentHex, emissiveIntensity: 2.4, roughness: 0.3 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xe2f0f6, roughness: 0.03, metalness: 0, ior: 1.5, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }),
    alu: std(0x9aa1a8, { metalness: 0.85, roughness: 0.32 }),
    steel: std(0xc5cacf, { metalness: 0.9, roughness: 0.22 }),
    dark: std(0x1b1d21, { roughness: 0.45, metalness: 0.3 }),
    gloss: new THREE.MeshPhysicalMaterial({ color: 0xf6f7f8, roughness: 0.14, clearcoat: 0.8, clearcoatRoughness: 0.1 }),
    black: new THREE.MeshPhysicalMaterial({ color: 0x0e0f11, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08 }),
    stair: std(0xd8d4cc, { roughness: 0.62 }),
    nosing: std(0x2a2c30, { roughness: 0.5, metalness: 0.4 }),
    panel: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4e4, emissiveIntensity: 1.25, roughness: 0.6 }),
    view: new THREE.MeshBasicMaterial({ map: streetViewTexture(rng, hour), toneMapped: false }),
    granite: std(0x34363a, { roughness: 0.3, metalness: 0.1 }),
    mirror: new THREE.MeshStandardMaterial({ color: 0xdfe6ea, metalness: 1, roughness: 0.05 }),
    leather: std(0x2c2f36, { roughness: 0.55 }),
    wood: std(0x8a6340, { roughness: 0.55 }),
    leaf: std(0x3f7d3a, { roughness: 0.8 }),
    pot: std(0xe9e6df, { roughness: 0.5 }),
    screen: new THREE.MeshStandardMaterial({ color: 0x0b1220, emissive: 0x3a7bd5, emissiveIntensity: 0.7, roughness: 0.2 }),
    rubber: std(0x18191b, { roughness: 0.92 }),
    red: std(0xc0392b, { roughness: 0.4 }),
  };
  return M;
}

/* =====================================================================
   Costruzione del salone (I = Interior)
   ===================================================================== */
export function buildShowroom(I, kind, ctx = {}) {
  const S = SHOWROOMS[kind] || SHOWROOMS.garage;
  const { W, D, floors } = S;
  const hw = W / 2, hd = D / 2, TOP = floors * FH;
  const O = I.group.position;
  const rng = I.rng;
  const M = showroomMaterials(S, rng, ctx.hour ?? 12);
  const P = new Phys(I);
  const shellG = new THREE.Group();
  const floorG = [];
  for (let f = 0; f < floors; f++) floorG.push(new THREE.Group());
  I.group.add(shellG, ...floorG);
  const batches = new Map();
  const B = (key) => {
    let b = batches.get(String(key));
    if (!b) batches.set(String(key), (b = new Batch()));
    return b;
  };
  const parentOf = (key) => {
    const k = String(key).replace(/^w/, '');
    return k === 'S' ? shellG : floorG[Number(k)];
  };
  const camGeo = new THREE.BoxGeometry(1, 1, 1);
  const camMat = new THREE.MeshBasicMaterial({ visible: false });
  // Geometria del nucleo: scale in fondo a sinistra, ascensore in fondo a destra
  const st = { xW: -hw, xE: -hw + LAND + RUN, zN: -hd, zS: -hd + CORE };
  st.zM = st.zN + FLIGHT + SPINE / 2;
  const cab = { cx: hw - LIFT.w / 2, zB: -hd + 0.25, zF: -hd + CORE };
  cab.cz = (cab.zB + cab.zF - 0.1) / 2;
  cab.depth = cab.zF - 0.1 - cab.zB;
  const K = {
    S, kind, floors, top: TOP, hw, hd, st, floorG, shellG, M, lights: [], landing: [], callLamps: [], liftTex: [],
    slots: [], turntables: [], cab: null, svc: null,
  };
  const H = {
    /** Box per estremi nel gruppo del piano (key = numero) o sempre visibile (key = 'S'). */
    box(key, mat, x0, x1, y0, y1, z0, z1, uv = null) {
      const xa = Math.min(x0, x1), xb = Math.max(x0, x1), za = Math.min(z0, z1), zb = Math.max(z0, z1);
      B(key).box(mat, xb - xa, y1 - y0, zb - za, (xa + xb) / 2, (y0 + y1) / 2, (za + zb) / 2, 0, uv);
    },
    /** Muro: visibile, ferma la camera e ha il suo corpo fisico. */
    wall(key, mat, x0, x1, y0, y1, z0, z1, per = null) {
      const len = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0));
      H.box('w' + key, mat, x0, x1, y0, y1, z0, z1, per ? [len / per[0], (y1 - y0) / per[1]] : null);
      P.box('p' + key, x0, x1, y0, y1, z0, z1);
    },
    solid(key, x0, x1, y0, y1, z0, z1) { P.box('p' + key, x0, x1, y0, y1, z0, z1); },
    plane(key, mat, x0, x1, z0, z1, y, per = null, down = false) {
      const w = Math.abs(x1 - x0), d = Math.abs(z1 - z0);
      B(key).add(mat, new THREE.PlaneGeometry(w, d), (x0 + x1) / 2, y, (z0 + z1) / 2, down ? H2 : -H2, 0, 0, per ? [w / per[0], d / per[1]] : null);
    },
    vplane(key, mat, w, h, x, y, z, ry = 0) { B(key).add(mat, new THREE.PlaneGeometry(w, h), x, y, z, 0, ry, 0); },
    cyl(key, mat, rt, rb, h, seg, x, y, z, rx = 0, ry = 0, rz = 0) { B(key).cyl(mat, rt, rb, h, seg, x, y, z, rx, ry, rz); },
    add(key, mat, geo, x, y, z, rx = 0, ry = 0, rz = 0) { B(key).add(mat, geo, x, y, z, rx, ry, rz); },
    /** Box ruotato attorno a Y (centro e misure). */
    rbox(key, mat, cx, cy, cz, w, h, d, ry) { B(key).box(mat, w, h, d, cx, cy, cz, ry); },
    camBox(parent, x0, x1, y0, y1, z0, z1) {
      const m = new THREE.Mesh(camGeo, camMat);
      m.scale.set(Math.abs(x1 - x0), y1 - y0, Math.abs(z1 - z0));
      m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      m.visible = false;
      parent.add(m);
      I.collidables.push(m);
      return m;
    },
    sign(key, text, w, h, x, y, z, ry = 0, fg = S.accent, bg = 'rgba(14,17,22,0.96)') {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: labelTexture(text, fg, bg, w / h), toneMapped: false }));
      m.position.set(x, y, z);
      m.rotation.y = ry;
      parentOf(key).add(m);
      return m;
    },
    /** Punto [E] con quota: vale solo sul suo piano. */
    interact(f, x, z, label, data, radius = 1.6, action = 'showroom') {
      const it = { x: O.x + x, z: O.z + z, y: O.y + f * FH, label, action, data, radius };
      I.interactables.push(it);
      return it;
    },
    /** Personaggio in piedi (si guarda intorno) su un piano qualsiasi. */
    npcAt(f, opts, x, z, ry) {
      const p = makePerson({ ...randomLook(rng), height: 1.62 + rng() * 0.2, ...opts });
      p.position.set(x, f * FH, z);
      p.rotation.y = ry;
      p.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      floorG[f].add(p);
      P.box('p' + f, x - 0.3, x + 0.3, f * FH, f * FH + 1.8, z - 0.3, z + 0.3);
      const anim = new HumanAnimator(p);
      const phase = rng() * 10;
      I.animators.push((t, dt) => { if (floorG[f].visible) anim.update(dt, { speed: 0, look: Math.sin(t * 0.4 + phase) * 0.45 }); });
      return p;
    },
    plant(key, x, y, z, s = 1) {
      H.cyl(key, M.pot, 0.26 * s, 0.2 * s, 0.55 * s, 16, x, y + 0.275 * s, z);
      H.add(key, M.leaf, new THREE.IcosahedronGeometry(0.46 * s, 1), x, y + 1.0 * s, z);
      H.add(key, M.leaf, new THREE.IcosahedronGeometry(0.32 * s, 1), x + 0.12 * s, y + 1.36 * s, z - 0.06 * s);
      P.box('p' + key, x - 0.27 * s, x + 0.27 * s, y, y + 1.0 * s, z - 0.27 * s, z + 0.27 * s);
    },
  };
  Object.assign(H, { I, O, rng, M, P, K, S, B, shellG, floorG, W, D, hw, hd, TOP, floors, st, cab });

  buildShell(H);
  buildStairs(H);
  buildLift(H);
  buildFloors(H);
  buildReception(H);
  buildDisplays(H);

  // Luci: 6 sempre presenti, spostate al piano del giocatore (il numero di luci non cambia mai)
  for (let i = 0; i < 6; i++) {
    const l = new THREE.PointLight(0xfff4e6, 0, 24, 2);
    I.group.add(l);
    K.lights.push(l);
  }
  K.lights[4].intensity = 9; // vano scala (segue il giocatore)
  K.lights[4].distance = 9;
  K.lights[5].intensity = 4; // cabina dell'ascensore
  K.lights[5].distance = 5;
  K.lights[5].color.setHex(0xf4f6ff);
  I.ambient(0xf6f8ff, 0x6a6660, 0.95);
  placeLights(K, 0);

  for (const [key, b] of batches) {
    const meshes = b.build(parentOf(key), false);
    if (key[0] === 'w') for (const m of meshes) I.collidables.push(m);
  }
  P.finish();
  I.showroom = K;
  return { w: W, d: D, h: TOP };
}

/** Le quattro plafoniere principali al piano f (le altre due seguono scala e cabina). */
function placeLights(K, f) {
  const y = Math.min(K.top, (f + 1) * FH) - (f === K.floors - 1 ? 0.6 : SLAB + 0.6);
  const xs = [-K.hw / 2.2, K.hw / 2.2], zs = [-K.hd / 3, K.hd / 2.6];
  let i = 0;
  for (const x of xs) for (const z of zs) {
    const l = K.lights[i++];
    l.position.set(x, y, z);
    l.intensity = 46;
  }
}

/* ---------- Involucro: muri, vetrate con la vista sulla strada, solette, soffitti ---------- */
function buildShell(H) {
  const { M, hw, hd, TOP, floors, st, cab, P } = H;
  const T = 0.3;
  // Pavimento del piano terra (il terreno fisico è il piano infinito del mondo)
  H.plane('S', M.floor, -hw, hw, -hd, hd, 0.006, [2.4, 2.4]);
  // Muri perimetrali (il fronte vetrato a +Z ha un solo collider pieno)
  H.wall('S', M.wall, -hw - T, hw + T, 0, TOP, -hd - T, -hd, [3, 3]);
  H.wall('S', M.wall, -hw - T, -hw, 0, TOP, -hd, hd, [3, 3]);
  H.wall('S', M.wall, hw, hw + T, 0, TOP, -hd, hd, [3, 3]);
  P.box('pS', -hw - T, hw + T, 0, TOP, hd, hd + T);
  H.camBox(H.shellG, -hw - T, hw + T, 0, TOP, hd, hd + T);
  // Vetrata su tutti i piani: vista, vetro, montanti e traversi d'alluminio
  H.vplane('S', M.view, H.W + 0.6, TOP, 0, TOP / 2, hd + 0.26, Math.PI);
  H.box('S', M.glass, -hw, hw, 0, TOP, hd + 0.04, hd + 0.05);
  const n = Math.max(4, Math.round(H.W / 2.8));
  for (let i = 0; i <= n; i++) {
    const x = -hw + (i * H.W) / n;
    H.box('S', M.alu, x - 0.05, x + 0.05, 0, TOP, hd - 0.02, hd + 0.12);
  }
  for (let f = 0; f <= floors; f++) {
    const y = f * FH;
    H.box('S', M.alu, -hw, hw, Math.max(0, y - 0.06), Math.min(TOP, y + 0.08), hd - 0.03, hd + 0.12);
  }
  // Porte d'ingresso a vetri (chiuse: si esce con [E]) e insegna USCITA
  H.box('S', M.alu, -1.6, 1.6, 2.55, 2.75, hd - 0.08, hd + 0.12);
  H.box('S', M.alu, -0.04, 0.04, 0, 2.55, hd - 0.06, hd + 0.1);
  for (const sx of [-1, 1]) H.box('S', M.steel, sx * 0.12 - 0.02, sx * 0.12 + 0.02, 0.9, 1.6, hd - 0.12, hd - 0.08);
  H.sign('S', 'USCITA', 0.9, 0.25, 0, 2.95, hd - 0.05, Math.PI, '#7dff9a');
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xf0b43c, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.6, 40), ringMat);
  ring.rotation.x = -H2;
  ring.position.set(0, 0.03, hd - 0.9);
  H.shellG.add(ring);
  H.I.animators.push((t) => { ringMat.opacity = 0.35 + Math.sin(t * 3) * 0.2; });
  // Zerbino dell'ingresso
  H.box('S', M.rubber, -1.4, 1.4, 0.006, 0.02, hd - 2.0, hd - 0.15);
  // Solette dei piani superiori: fascia anteriore intera + fascia di fondo tra scale e ascensore
  const liftX0 = hw - LIFT.w - 0.2;
  for (let f = 1; f < floors; f++) {
    const y = f * FH;
    H.box('S', M.ceiling, -hw, hw, y - SLAB, y, st.zS, hd);
    H.box('S', M.ceiling, st.xE, liftX0, y - SLAB, y, -hd, st.zS);
    H.plane('S', M.floor, -hw, hw, st.zS, hd, y + 0.004, [2.4, 2.4]);
    H.plane('S', M.floor, st.xE, liftX0, -hd, st.zS, y + 0.004, [2.4, 2.4]);
    P.box('slab' + f, -hw, hw, y - SLAB, y, st.zS, hd);
    P.box('slab' + f, st.xE, liftX0, y - SLAB, y, -hd, st.zS);
    // Battiscopa e cornice luminosa lungo il bordo delle solette verso il vano scala
    H.box('S', M.nosing, st.xW, st.xE, y - SLAB, y + 0.01, st.zS - 0.012, st.zS);
  }
  // Soffitto dell'ultimo piano
  H.wall('S', M.ceiling, -hw - T, hw + T, TOP, TOP + 0.2, -hd - T, hd + T);
  // Battiscopa scuri lungo i muri di ogni piano
  for (let f = 0; f < floors; f++) {
    const y = f * FH;
    H.box(f, M.dark, -hw, hw, y, y + 0.1, -hd, -hd + 0.02);
    H.box(f, M.dark, -hw, -hw + 0.02, y, y + 0.1, -hd, hd);
    H.box(f, M.dark, hw - 0.02, hw, y, y + 0.1, -hd, hd);
  }
  void cab;
}

/* ---------- Scale a due rampe nel vano chiuso da una parete di vetro ---------- */
function buildStairs(H) {
  const { M, P, st, floors, TOP, hd } = H;
  const tanA = RISE / TREAD;
  const ang = Math.atan(tanA);
  const slope = RUN / Math.cos(ang);
  /** Gradino: pedata di pietra, alzata rivolta verso chi sale (dir = +1 alzata a est, −1 a ovest), naso scuro. */
  const step = (pk, x0, x1, top, z0, z1, dir) => {
    H.box('S', M.stair, x0, x1, top - 0.3, top, z0, z1);
    P.box(pk, x0, x1, top - 0.3, top, z0, z1);
    const xr = dir > 0 ? x1 : x0;
    H.box('S', M.nosing, xr - (dir > 0 ? 0.045 : 0), xr + (dir > 0 ? 0 : 0.045), top - 0.02, top + 0.004, z0 + 0.02, z1 - 0.02);
  };
  /** Corrimano d'acciaio lungo una rampa (salita verso −x se down = true). */
  const rail = (x, y, z, rising) => {
    const rz = rising > 0 ? -(H2 - ang) : H2 - ang;
    H.add('S', M.steel, new THREE.CylinderGeometry(0.024, 0.024, slope, 8), x, y, z, 0, 0, rz);
  };
  for (let f = 0; f < floors - 1; f++) {
    const y0 = f * FH, pk = 'st' + f;
    // Rampa A (lato della sala): parte dal piano e sale verso ovest fino al pianerottolo
    for (let k = 0; k < STEPS; k++) {
      const xe = st.xE - k * TREAD;
      step(pk, xe - TREAD, xe, y0 + (k + 1) * RISE, st.zM + SPINE / 2, st.zS, 1);
    }
    // Pianerottolo intermedio
    H.box('S', M.stair, st.xW, st.xW + LAND, y0 + FH / 2 - 0.3, y0 + FH / 2, st.zN, st.zS);
    P.box(pk, st.xW, st.xW + LAND, y0 + FH / 2 - 0.3, y0 + FH / 2, st.zN, st.zS);
    H.box('S', M.nosing, st.xW + LAND - 0.045, st.xW + LAND, y0 + FH / 2 - 0.02, y0 + FH / 2 + 0.004, st.zM + SPINE / 2, st.zS);
    // Rampa B (contro il muro di fondo): dal pianerottolo sale verso est fino al piano superiore
    for (let k = 0; k < STEPS; k++) {
      const xw = st.xW + LAND + k * TREAD;
      step(pk, xw, xw + TREAD, y0 + FH / 2 + (k + 1) * RISE, st.zN, st.zM - SPINE / 2, -1);
    }
    // Intradosso liscio sotto le rampe
    const midA = st.xE - RUN / 2, midB = st.xW + LAND + RUN / 2;
    H.add('S', M.ceiling, new THREE.BoxGeometry(slope, 0.05, FLIGHT), midA, y0 - 0.175 + (RUN / 2) * tanA - 0.03, (st.zM + SPINE / 2 + st.zS) / 2, 0, 0, -ang);
    H.add('S', M.ceiling, new THREE.BoxGeometry(slope, 0.05, FLIGHT), midB, y0 + FH / 2 - 0.175 + (RUN / 2) * tanA - 0.03, (st.zN + st.zM - SPINE / 2) / 2, 0, 0, ang);
    // Corrimano su entrambi i lati di ogni rampa
    const yA = y0 + RISE + (RUN / 2) * tanA + 0.9, yB = y0 + FH / 2 + RISE + (RUN / 2) * tanA + 0.9;
    rail(midA, yA, st.zS - 0.07, -1);
    rail(midA, yA, st.zM + SPINE / 2 + 0.07, -1);
    rail(midB, yB, st.zN + 0.07, 1);
    rail(midB, yB, st.zM - SPINE / 2 - 0.07, 1);
  }
  // Muretto tra le rampe, a tutta altezza
  H.wall('S', M.wall, st.xW + LAND, st.xE, 0, TOP, st.zM - SPINE / 2, st.zM + SPINE / 2, [2, 2]);
  // Parete di vetro verso la sala (montanti ogni 1,7 m) con collider pieno
  H.box('S', M.glass, st.xW, st.xE, 0, TOP, st.zS + 0.01, st.zS + 0.03);
  P.box('pS', st.xW, st.xE, 0, TOP, st.zS, st.zS + 0.05);
  H.camBox(H.shellG, st.xW, st.xE, 0, TOP, st.zS, st.zS + 0.05);
  for (let x = st.xW + 1.7; x < st.xE - 0.2; x += 1.7) H.box('S', M.alu, x - 0.03, x + 0.03, 0, TOP, st.zS, st.zS + 0.06);
  H.box('S', M.alu, st.xE - 0.06, st.xE, 0, TOP, st.zS - 0.02, st.zS + 0.06);
  // Piano terra: ripostiglio chiuso sotto la rampa B (porta di servizio)
  H.wall('S', M.wall, st.xE - 0.12, st.xE, 0, FH - 0.34, st.zN, st.zM - SPINE / 2, [2, 2]);
  H.vplane('S', M.wallDark, 0.85, 2.05, st.xE + 0.004, 1.03, (st.zN + st.zM) / 2, H2);
  H.sign('S', 'LOCALE TECNICO', 0.9, 0.2, st.xE + 0.006, 2.25, (st.zN + st.zM) / 2, H2, '#e6e9ee');
  // Ultimo piano: parapetto di vetro sul vuoto della rampa sottostante
  const yt = (floors - 1) * FH;
  H.box('S', M.glass, st.xE - 0.03, st.xE - 0.01, yt, yt + 1.05, st.zM + SPINE / 2, st.zS);
  H.box('S', M.steel, st.xE - 0.05, st.xE + 0.01, yt + 1.02, yt + 1.08, st.zM + SPINE / 2, st.zS);
  P.box('pS', st.xE - 0.06, st.xE, yt, yt + 1.35, st.zM + SPINE / 2, st.zS);
  // Insegna SCALE a ogni piano
  for (let f = 0; f < floors; f++) H.sign(f, 'SCALE', 0.9, 0.24, st.xE - 1.2, f * FH + 2.95, st.zS + 0.07, 0, '#e6e9ee');
  void hd;
}

/* ---------- Ascensore: vano, cabina, porte di piano, pulsanti e display ---------- */
function buildLift(H) {
  const { M, P, K, O, I, cab, hw, hd, floors, TOP } = H;
  const { cx, zB, zF } = cab;
  const x0 = hw - LIFT.w - 0.2;
  for (let f = 0; f < floors; f++) K.liftTex.push([-1, 0, 1].map((dir) => liftTexture(f, dir)));
  const holder = new THREE.Mesh(new THREE.BufferGeometry(), K.liftTex.flat().map((t) => new THREE.MeshBasicMaterial({ map: t })));
  holder.visible = false;
  H.shellG.add(holder);
  // Vano: muro ovest, fronte con l'apertura e architravi a ogni piano
  H.wall('S', M.wallDark, x0, hw - LIFT.w, 0, TOP, -hd, zF + 0.2, [2, 2]);
  H.wall('S', M.wallDark, x0, cx - LIFT.open / 2, 0, TOP, zF, zF + 0.2, [2, 2]);
  H.wall('S', M.wallDark, cx + LIFT.open / 2, hw, 0, TOP, zF, zF + 0.2, [2, 2]);
  for (let f = 0; f < floors; f++) {
    const top = f === floors - 1 ? TOP : (f + 1) * FH;
    H.wall('S', M.wallDark, cx - LIFT.open / 2, cx + LIFT.open / 2, f * FH + LIFT.doorH, top, zF, zF + 0.2);
  }
  // Cabina (gruppo che sale e scende) con pavimento, pareti, specchio, corrimano e pulsantiera
  const g = new THREE.Group();
  const cb = new Batch();
  const cz = cab.cz, depth = cab.depth;
  cb.box(M.granite, 2.4, 0.12, depth, cx, -0.055, cz);
  cb.box(M.ceiling, 2.4, 0.08, depth, cx, 2.6, cz);
  cb.add(M.panel, new THREE.PlaneGeometry(1.4, 1.6), cx, 2.555, cz, H2, 0, 0);
  cb.box(M.steel, 2.4, 2.6, 0.05, cx, 1.3, zB - 0.025);
  cb.add(M.mirror, new THREE.PlaneGeometry(1.9, 1.2), cx, 1.62, zB + 0.002, 0, 0, 0);
  for (const sx of [-1, 1]) {
    cb.box(M.steel, 0.05, 2.6, depth, cx + sx * 1.2, 1.3, cz);
    cb.cyl(M.steel, 0.02, 0.02, depth - 0.3, 8, cx + sx * 1.12, 0.92, cz, H2, 0, 0);
    cb.box(M.steel, 0.6, 2.6, 0.05, cx + sx * 0.9, 1.3, zF - 0.15);
  }
  cb.box(M.steel, 1.2, 0.2, 0.05, cx, 2.5, zF - 0.15);
  cb.box(M.dark, 0.012, 0.62, 0.36, cx + 1.172, 1.25, zF - 0.5);
  cb.cyl(M.red, 0.022, 0.022, 0.012, 12, cx + 1.165, 1.48, zF - 0.5, 0, 0, H2);
  cb.build(g, false);
  const btnGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.012, 14);
  const btnMats = [];
  for (let fl = 0; fl < floors; fl++) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xd9d4c8, emissive: 0xff8a1f, emissiveIntensity: 0, metalness: 0.6, roughness: 0.3 });
    const b = new THREE.Mesh(btnGeo, mat);
    b.rotation.z = H2;
    b.position.set(cx + 1.165, 1.06 + fl * 0.1, zF - 0.5);
    g.add(b);
    btnMats.push(mat);
  }
  const dispMat = new THREE.MeshBasicMaterial({ map: K.liftTex[0][1], toneMapped: false });
  const disp = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.17), dispMat);
  disp.position.set(cx, 2.5, zF - 0.12);
  disp.rotation.y = Math.PI;
  g.add(disp);
  const leafGeo = new THREE.BoxGeometry(0.62, LIFT.doorH, 0.04);
  const doorL = new THREE.Mesh(leafGeo, M.steel);
  const doorR = new THREE.Mesh(leafGeo, M.steel);
  doorL.position.set(cx - 0.3, LIFT.doorH / 2, zF - 0.1);
  doorR.position.set(cx + 0.3, LIFT.doorH / 2, zF - 0.1);
  g.add(doorL, doorR);
  I.group.add(g);
  // Corpo della cabina (pavimento e pareti) che segue la corsa
  const body = P.single(0, 0, 0, cx, 0, cz);
  const addS = (w, h, d, x, y, z) => body.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)), new CANNON.Vec3(x - cx, y, z - cz));
  addS(2.4, 0.12, depth, cx, -0.06, cz);
  addS(2.4, 2.6, 0.1, cx, 1.3, zB - 0.05);
  for (const sx of [-1, 1]) {
    addS(0.1, 2.6, depth, cx + sx * 1.22, 1.3, cz);
    addS(0.6, 2.6, 0.1, cx + sx * 0.9, 1.3, zF - 0.15);
  }
  P.add(body);
  const c = {
    cx, cz, zB, zF, y: 0, floor: 0, target: null, state: 'idle', door: 0, timer: 0, v: 0,
    group: g, doorL, doorR, dispMat, btnMats, body, shown: '', panelIt: null,
  };
  c.panelIt = H.interact(0, cx, cz, () => (K.svc && K.svc.inCab() ? 'usare la pulsantiera dell\'ascensore' : null), { kind: 'panel' }, 1.5);
  K.cab = c;
  // Porte di piano, cornice, display, pulsante di chiamata e insegna
  for (let f = 0; f < floors; f++) {
    const y0 = f * FH;
    const l = new THREE.Mesh(leafGeo, M.steel);
    const r = new THREE.Mesh(leafGeo, M.steel);
    l.position.set(cx - 0.3, y0 + LIFT.doorH / 2, zF + 0.1);
    r.position.set(cx + 0.3, y0 + LIFT.doorH / 2, zF + 0.1);
    H.floorG[f].add(l, r);
    H.box(f, M.steel, cx - 0.72, cx - 0.6, y0, y0 + LIFT.doorH + 0.12, zF + 0.2, zF + 0.23);
    H.box(f, M.steel, cx + 0.6, cx + 0.72, y0, y0 + LIFT.doorH + 0.12, zF + 0.2, zF + 0.23);
    H.box(f, M.steel, cx - 0.72, cx + 0.72, y0 + LIFT.doorH, y0 + LIFT.doorH + 0.12, zF + 0.2, zF + 0.23);
    H.box(f, M.steel, cx - 0.6, cx + 0.6, y0, y0 + 0.012, zF, zF + 0.2);
    const dm = new THREE.MeshBasicMaterial({ map: K.liftTex[0][1], toneMapped: false });
    const d = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.17), dm);
    d.position.set(cx, y0 + 2.66, zF + 0.215);
    H.floorG[f].add(d);
    const lb = P.add(P.single(LIFT.open, LIFT.doorH, 0.2, cx, y0 + LIFT.doorH / 2, zF + 0.1));
    const cam = H.camBox(H.floorG[f], cx - 0.6, cx + 0.6, y0, y0 + LIFT.doorH, zF, zF + 0.2);
    K.landing.push({ l, r, dm, body: lb, cam, open: 0, ready: false });
    const px = cx - LIFT.open / 2 - 0.38;
    H.box(f, M.steel, px - 0.07, px + 0.07, y0 + 1.0, y0 + 1.3, zF + 0.2, zF + 0.215);
    const lamp = new THREE.MeshStandardMaterial({ color: 0xe8e2d4, emissive: 0xff8a1f, emissiveIntensity: 0, metalness: 0.5, roughness: 0.3 });
    const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.014, 16), lamp);
    btn.rotation.x = H2;
    btn.position.set(px, y0 + 1.15, zF + 0.22);
    H.floorG[f].add(btn);
    K.callLamps.push(lamp);
    H.sign(f, 'ASCENSORE', 1.1, 0.27, cx, y0 + 3.0, zF + 0.22, 0, '#e6e9ee');
    H.interact(f, px, zF + 0.95, 'chiamare l\'ascensore', { kind: 'call', f }, 1.2);
  }
  void O;
}

/* ---------- Arredo dei piani: plafoniere, manifesti, insegne del piano, piante ---------- */
function buildFloors(H) {
  const { M, K, S, hw, hd, floors, st, TOP } = H;
  const cheapest = (f) => {
    const prices = S.slots.filter((s) => s[0] === f).map((s) => VEHICLE_MODELS[s[1]].price);
    return formatMoney(Math.min(...prices));
  };
  const posterMats = S.posters.map(([title, sub], k) => new THREE.MeshStandardMaterial({ map: posterTexture(S, k, title, sub, cheapest(k)), roughness: 0.6, emissive: 0xffffff, emissiveIntensity: 0.08 }));
  for (let f = 0; f < floors; f++) {
    const y0 = f * FH;
    const ceil = f === floors - 1 ? TOP : (f + 1) * FH - SLAB;
    // Plafoniere a pannello (fuori dal nucleo scale/ascensore)
    for (let x = -hw + 3; x <= hw - 3 + 0.01; x += 4) {
      for (let z = -hd + CORE + 1.6; z <= hd - 1.5 + 0.01; z += 3.6) {
        H.add(f, M.panel, new THREE.PlaneGeometry(1.5, 0.34), x, ceil - 0.006, z, H2, 0, 0);
      }
    }
    // Fascia luminosa del colore del marchio sui muri laterali
    H.box(f, M.accent, -hw + 0.001, -hw + 0.03, y0 + 3.15, y0 + 3.25, -hd + CORE + 0.4, hd - 0.4);
    H.box(f, M.accent, hw - 0.03, hw - 0.001, y0 + 3.15, y0 + 3.25, -hd + CORE + 0.4, hd - 0.4);
    // Nome del piano sul muro di fondo tra le scale e l'ascensore, marchio sopra
    const mid = (st.xE + hw - LIFT.w - 0.2) / 2;
    H.sign(f, floorLabel(S, f).toUpperCase(), 7.2, 0.62, mid, y0 + 3.3, -hd + 0.02, 0, S.accent);
    H.sign(f, S.title, 4.4, 0.7, mid, y0 + 2.2, -hd + 0.02, 0, '#ffffff', 'rgba(20,24,30,0.96)');
    // Manifesti sui muri laterali
    const pm = posterMats[f % posterMats.length];
    H.add(f, M.dark, new THREE.BoxGeometry(0.04, 2.5, 1.84), -hw + 0.02, y0 + 1.75, 1.0);
    H.vplane(f, pm, 1.7, 2.36, -hw + 0.045, y0 + 1.75, 1.0, H2);
    H.add(f, M.dark, new THREE.BoxGeometry(0.04, 2.5, 1.84), hw - 0.02, y0 + 1.75, 1.0);
    H.vplane(f, pm, 1.7, 2.36, hw - 0.045, y0 + 1.75, 1.0, -H2);
    // Piante agli angoli della vetrata
    H.plant(f, -hw + 0.7, y0, hd - 0.8, 1.05);
    H.plant(f, hw - 0.7, y0, hd - 0.8, 1.05);
    // Divanetti d'attesa ai piani superiori
    if (f > 0) sofa(H, f, -hw + 3.2, y0, hd - 1.4, Math.PI, 2.2);
  }
  // Venditori (uno per piano) e clienti
  S.sellers.forEach(([f, x, z, ry]) => {
    H.npcAt(f, { shirt: S.uniform, pants: S.pants, sleeves: 'long', sex: H.rng() < 0.5 ? 'm' : 'f' }, x, z, ry);
    H.interact(f, x + Math.sin(ry) * 0.9, z + Math.cos(ry) * 0.9, 'parlare con il venditore (catalogo)', { kind: 'seller', f }, 1.5);
  });
  for (const [f, x, z, ry] of S.customers) H.npcAt(f, {}, x, z, ry);
  void K;
}

/** Divanetto rivolto verso ry (0 = +Z). */
function sofa(H, key, x, y, z, ry, len = 2.2) {
  const { M } = H;
  const c = Math.cos(ry), s = Math.sin(ry);
  const part = (m, w, h, d, px, py, pz) => H.add(key, m, new THREE.BoxGeometry(w, h, d), x + px * c + pz * s, y + py, z - px * s + pz * c, 0, ry, 0);
  part(M.leather, len, 0.36, 0.86, 0, 0.24, 0);
  part(M.leather, len, 0.48, 0.2, 0, 0.64, -0.33);
  for (const sd of [-1, 1]) part(M.leather, 0.18, 0.56, 0.86, sd * (len / 2 - 0.09), 0.34, 0);
  const hx = Math.abs(len / 2 * c) + Math.abs(0.45 * s), hz = Math.abs(len / 2 * s) + Math.abs(0.45 * c);
  H.solid(key, x - hx, x + hx, y, y + 0.85, z - hz, z + hz);
}

/* ---------- Piano terra: reception, sala d'attesa e (concessionario auto) ritiro dell'usato ---------- */
function buildReception(H) {
  const { M, S, hw, hd } = H;
  const desk = (x, z, w, label, signText, signColor) => {
    H.box(0, M.gloss, x - w / 2, x + w / 2, 0, 1.02, z - 0.4, z + 0.4);
    H.box(0, M.black, x - w / 2 - 0.08, x + w / 2 + 0.08, 1.02, 1.07, z - 0.48, z + 0.48);
    H.box(0, M.led, x - w / 2, x + w / 2, 0.06, 0.1, z + 0.4, z + 0.42);
    H.box(0, M.dark, x - 0.35, x + 0.35, 1.07, 1.1, z - 0.3, z - 0.1);
    H.box(0, M.dark, x - 0.03, x + 0.03, 1.1, 1.3, z - 0.22, z - 0.18);
    H.box(0, M.dark, x - 0.32, x + 0.32, 1.3, 1.7, z - 0.24, z - 0.2);
    H.vplane(0, M.screen, 0.6, 0.36, x, 1.5, z - 0.25, Math.PI);
    H.box(0, M.dark, x + 0.55, x + 0.9, 1.07, 1.16, z - 0.2, z + 0.1);
    H.solid(0, x - w / 2 - 0.08, x + w / 2 + 0.08, 0, 1.1, z - 0.48, z + 0.48);
    H.sign(0, label, Math.min(w, 2.6), 0.34, x, 0.62, z + 0.425, 0, signColor);
    // Insegna sospesa sopra il banco
    H.sign(0, signText, 3.2, 0.5, x, 3.3, z - 0.2, 0, signColor);
    H.box(0, M.steel, x - 1.3, x - 1.28, 3.55, FH - SLAB, z - 0.22, z - 0.18);
    H.box(0, M.steel, x + 1.28, x + 1.3, 3.55, FH - SLAB, z - 0.22, z - 0.18);
  };
  const { x: dx, z: dz } = S.desk;
  desk(dx, dz, 4.2, 'RECEPTION', 'RECEPTION · CONTROLLO DOCUMENTI', S.accent);
  H.npcAt(0, { shirt: S.uniform, pants: S.pants, sleeves: 'long', sex: 'f', glasses: H.rng() < 0.4 }, dx, dz - 0.95, 0);
  H.interact(0, dx, dz + 1.15, () => (H.K.svc && H.K.svc.verified ? 'parlare con la reception (documenti verificati)' : 'farti controllare i documenti (reception)'), { kind: 'reception' }, 1.8);
  // Sala d'attesa vicino alla vetrata, dal lato della reception
  sofa(H, 0, hw - 1.0, 0, hd - 3.6, -H2, 2.0);
  H.box(0, M.black, hw - 2.4, hw - 1.9, 0, 0.42, hd - 4.3, hd - 2.9);
  H.solid(0, hw - 2.4, hw - 1.9, 0, 0.42, hd - 4.3, hd - 2.9);
  // Concessionario auto: banco del ritiro dell'usato con il perito
  if (S.usedDesk) {
    const { x, z } = S.usedDesk;
    desk(x, z, 3.4, 'RITIRO USATO', 'RITIRO USATO · VALUTAZIONI', '#7dff9a');
    H.npcAt(0, { shirt: 0x1f2f55, pants: 0x22262e, sleeves: 'long', glasses: true, sex: H.rng() < 0.5 ? 'm' : 'f' }, x, z - 0.95, 0);
    H.interact(0, x, z + 1.15, 'vendere un tuo veicolo (ritiro usato)', {}, 1.7, 'sellcar');
  }
}

/* ---------- Veicoli esposti: pedane, sagome fisiche, schede [E] ---------- */
function buildDisplays(H) {
  const { M, P, K, S, floorG, I } = H;
  S.slots.forEach(([f, model, ci, x, z, ry, hero], i) => {
    const def = VEHICLE_MODELS[model];
    if (!def) return;
    const spec = { ...SPECS[def.kind], ...(def.spec || {}) };
    const color = def.colors[ci % def.colors.length];
    const y0 = f * FH;
    const car = !spec.ride;
    const built = buildModelMesh(model, color);
    const mesh = built.group;
    mesh.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
    // Vernice della carrozzeria (per cambiare colore dalla scheda)
    const paints = [];
    mesh.traverse((o) => {
      const mats = o.isMesh ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of mats) if (m && m.userData && m.userData.paint && !paints.includes(m)) paints.push(m);
    });
    const slot = { i, f, model, color, colorIndex: ci, x, z, ry, hero: !!hero, uid: newUid(), paints, mesh, turntable: null };
    const len = spec.len, wid = car ? spec.wid : Math.max(0.6, spec.wid);
    if (hero) {
      // Pedana girevole con anello LED: mezzo e sagoma fisica ruotano insieme
      const r = len / 2 + (car ? 0.45 : 0.35);
      const tg = new THREE.Group();
      tg.position.set(x, y0, z);
      const deck = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.04, 0.16, 48), M.black);
      deck.position.y = 0.08;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r + 0.03, 0.025, 8, 64), M.led);
      ring.rotation.x = H2;
      ring.position.y = 0.03;
      tg.add(deck, ring);
      mesh.position.set(0, 0.16, 0);
      mesh.rotation.y = ry;
      const spinner = new THREE.Group();
      spinner.add(mesh);
      tg.add(spinner);
      floorG[f].add(tg);
      const body = P.single(0, 0, 0, x, y0, z);
      const half = r * Math.cos(Math.PI / 8);
      const q45 = new CANNON.Quaternion();
      q45.setFromEuler(0, Math.PI / 4, 0);
      body.addShape(new CANNON.Box(new CANNON.Vec3(half, 0.08, half)), new CANNON.Vec3(0, 0.08, 0));
      body.addShape(new CANNON.Box(new CANNON.Vec3(half, 0.08, half)), new CANNON.Vec3(0, 0.08, 0), q45);
      const vq = new CANNON.Quaternion();
      vq.setFromEuler(0, ry, 0);
      body.addShape(new CANNON.Box(new CANNON.Vec3(wid / 2, (spec.h - 0.2) / 2, len / 2 - 0.05)), new CANNON.Vec3(0, 0.16 + 0.2 + (spec.h - 0.2) / 2, 0), vq);
      P.add(body);
      slot.turntable = { spinner, body, angle: H.rng() * Math.PI * 2 };
      K.turntables.push(slot.turntable);
    } else {
      // Pedana fissa: lastra bianca per le auto, base scura con il cavalletto per moto, bici e monopattini
      const ph = car ? 0.08 : 0.06;
      if (car) H.rbox(f, M.gloss, x, y0 + ph / 2, z, wid + 0.9, ph, len + 0.9, ry);
      else H.rbox(f, M.dark, x, y0 + ph / 2, z, Math.max(0.7, wid + 0.2), ph, len + 0.3, ry);
      mesh.position.set(x, y0 + ph, z);
      mesh.rotation.y = ry;
      floorG[f].add(mesh);
      P.rbox('p' + f, x, y0 + ph / 2, z, wid + (car ? 0.9 : 0.2), ph, len + (car ? 0.9 : 0.3), ry);
      P.rbox('p' + f, x, y0 + ph + 0.2 + (spec.h - 0.2) / 2, z, car ? wid : 0.5, spec.h - 0.2, len - 0.1, ry);
    }
    // Leggio con il prezzo davanti al mezzo (lato corridoio)
    const fx = x + Math.sin(ry) * (len / 2 + (hero ? 0.95 : 0.75)), fz = z + Math.cos(ry) * (len / 2 + (hero ? 0.95 : 0.75));
    if (!hero) {
      H.box(f, M.steel, fx - 0.03, fx + 0.03, y0, y0 + 0.95, fz - 0.03, fz + 0.03);
      const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.26), new THREE.MeshBasicMaterial({ map: labelTexture(formatMoney(def.price), '#ffffff', 'rgba(18,20,24,0.96)', 0.62 / 0.26), toneMapped: false }));
      tag.position.set(fx, y0 + 1.06, fz);
      tag.rotation.set(-0.5, ry, 0, 'YXZ');
      floorG[f].add(tag);
    }
    const radius = len / 2 + (car ? 1.0 : 0.6);
    H.interact(f, x, z, `vedere la scheda · ${def.name}`, { kind: 'card', slot: i }, radius);
    K.slots.push(slot);
  });
  void I;
}

/* =====================================================================
   Servizio di gioco: reception, schede, acquisti, ascensore, piani
   ===================================================================== */
export class ShowroomService {
  constructor(game, interior, door) {
    this.game = game;
    this.I = interior;
    this.K = interior.showroom;
    this.O = interior.group.position;
    this.door = door;
    this.K.svc = this;
    this.riding = null;
    this.rideOff = { x: 0, z: 0 };
    this.calls = new Set();
    this.lightKey = -1;
    this.hum = 0;
    this.disposed = false;
    this.camFn = (dt, camera) => this.rideCamera(camera);
    const chk = game.showroomCheck;
    // Documenti già controllati oggi in questo salone: non serve ripassare dalla reception
    this.verified = !!(chk && chk.door === door.id && chk.day === game.day);
    this.selColor = new Map();
  }

  get S() {
    return this.K.S;
  }

  local() {
    const f = this.game.player.feet;
    return { x: f.x - this.O.x, y: f.y - this.O.y, z: f.z - this.O.z };
  }

  interact(it) {
    if (this.disposed || this.riding) return;
    const d = it.data || {};
    if (d.kind === 'card') this.openCard(d.slot);
    else if (d.kind === 'reception') this.reception();
    else if (d.kind === 'seller') this.catalogue(d.f);
    else if (d.kind === 'call') this.callLift(d.f);
    else if (d.kind === 'panel' && this.inCab()) this.openPanel();
  }

  /* ---------- Reception: carta d'identità e patente ---------- */
  idNumber() {
    const c = this.game.character;
    let h = 2166136261;
    for (const ch of `${c.name}|${c.surname}|${c.birthYear}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    h >>>= 0;
    const L = 'ABCDEFGHJKLMNPRSTVWXYZ';
    return `CA${String(h % 100000).padStart(5, '0')}${L[(h >>> 17) % L.length]}${L[(h >>> 23) % L.length]}`;
  }

  documentsHtml() {
    const g = this.game, c = g.character, held = g.state.licenses.held;
    const bd = c.birthday || { day: 1, month: 0 };
    const born = `${String(bd.day).padStart(2, '0')}/${String((bd.month || 0) + 1).padStart(2, '0')}/${c.birthYear || ''}`;
    let city = '';
    try { city = getCity(c.cityId).city; } catch (e) { city = ''; }
    const cats = LICENSE_ORDER.filter((k) => held[k]);
    const lic = cats.length
      ? `<div class="idc lic"><div class="idc-head">🚘 <span>PATENTE DI GUIDA</span></div>
          <div class="idc-row"><span>Titolare</span><b data-notr>${esc(c.name)} ${esc(c.surname)}</b></div>
          <div class="idc-row"><span>Categorie</span><b>${esc(licenseList(held))}</b></div></div>`
      : '<div class="idc lic none"><div class="idc-head">🚘 <span>PATENTE DI GUIDA</span></div><p>Non hai ancora nessuna patente.</p></div>';
    return `<div class="id-cards">
      <div class="idc cie"><div class="idc-head">🪪 <span>CARTA D'IDENTITÀ</span></div>
        <div class="idc-body"><div class="idc-photo">${c.sex === 'f' ? '👩' : '👨'}</div><div>
          <div class="idc-row"><span>Cognome</span><b data-notr>${esc(String(c.surname || '').toUpperCase())}</b></div>
          <div class="idc-row"><span>Nome</span><b data-notr>${esc(String(c.name || '').toUpperCase())}</b></div>
          <div class="idc-row"><span>Nato/a il</span><b data-notr>${esc(born)}</b></div>
          <div class="idc-row"><span>Luogo di nascita</span><b data-notr>${esc(city)}</b></div>
          <div class="idc-row"><span>N. documento</span><b data-notr>${this.idNumber()}</b></div></div></div></div>
      ${lic}</div>`;
  }

  /** Esito del controllo: quali mezzi di questo salone puoi comprare con le patenti che hai. */
  verdictHtml() {
    const held = this.game.state.licenses.held;
    const models = [...new Set(this.K.slots.map((s) => s.model))];
    const ok = models.filter((m) => licenseFor(held, m).ok);
    const need = [...new Set(models.filter((m) => !licenseFor(held, m).ok).map((m) => requiredLicense(m)))];
    let html = ok.length ? '<p class="ok">✔ Documenti in regola: ora puoi acquistare.</p>' : '<p class="ok">✔ Documenti in regola</p>';
    if (ok.length === models.length) html += '<p>Puoi comprare tutti i mezzi esposti in questo salone.</p>';
    // Un <b> per nome: ogni modello si traduce da solo (un elenco in un unico testo finirebbe nei modelli «{*} marce»)
    else if (ok.length) html += `<p>Con le tue patenti puoi comprare: ${ok.map((m) => `<b>${esc(VEHICLE_MODELS[m].name)}</b>`).join(', ')}.</p>`;
    else html += '<p class="warn">Con le patenti che hai non puoi ancora comprare nessun mezzo di questo salone.</p>';
    if (need.length) {
      html += `<p class="warn">${ok.length ? 'Per gli altri mezzi serve:' : 'Per questi mezzi serve:'} ${need.map((k) => `<b>${esc(LICENSES[k].name)}</b>`).join(', ')}.</p>
        <p class="muted">Prenota l'esame alla Motorizzazione (🪪 sulla mappa) o dall'app «Patente» del telefono.</p>`;
    }
    return html;
  }

  reception() {
    const g = this.game, dl = g.dialogs, st = g.state;
    const title = 'Reception · controllo documenti';
    if (this.verified) {
      dl.show({ title, subtitle: this.S.short, wide: true, body: `${this.documentsHtml()}${this.verdictHtml()}` });
      return;
    }
    if (!st.has('carta_identita')) {
      audio.error();
      dl.show({ title, body: '<p class="warn">«Senza un documento d\'identità non possiamo procedere con nessuna vendita.»</p>' });
      return;
    }
    const check = () => {
      audio.click();
      dl.show({ title, subtitle: this.S.short, locked: true, body: '<p class="dlg-npc">L\'impiegata inserisce i tuoi documenti nel lettore e controlla i dati al terminale…</p><div class="doc-scan"><span></span></div>' });
      setTimeout(() => {
        if (this.disposed || !dl.isOpen) return;
        this.verified = true;
        g.showroomCheck = { door: this.door.id, day: g.day };
        audio.stamp();
        dl.show({ title, subtitle: this.S.short, wide: true, body: `${this.documentsHtml()}${this.verdictHtml()}<p class="muted">Avvicinati a un mezzo esposto e premi [E] per la scheda e l'acquisto.</p>` });
      }, 1600);
    };
    dl.show({
      title,
      subtitle: this.S.short,
      body: `<p class="dlg-npc">«Buongiorno e benvenuto da ${esc(this.S.title)}! Prima di qualsiasi acquisto controlliamo un documento d'identità e la patente di guida.»</p>
        <div class="chips"><button class="btn-solid" data-act="check">🪪 Mostra carta d'identità e patente</button><button class="btn-ghost" data-act="close">Più tardi</button></div>`,
      handlers: { check },
    });
  }

  /* ---------- Venditore: catalogo del salone ---------- */
  catalogue(f) {
    const g = this.game, dl = g.dialogs, held = g.state.licenses.held;
    const seen = new Map();
    for (const s of this.K.slots) if (!seen.has(s.model)) seen.set(s.model, s);
    const rows = [...seen.values()].map((s) => {
      const def = VEHICLE_MODELS[s.model];
      const lic = licenseFor(held, s.model);
      const need = requiredLicense(s.model);
      return `<div class="shop-row">
        <div class="shop-icon">${kindIcon(def.kind)}</div>
        <div class="shop-info"><b>${esc(def.name)}</b><span>${esc(floorLabel(this.S, s.f))}</span>
          <span>${need ? (lic.ok ? `<span class="ok">Patente ${need} ✓</span>` : `<span class="warn">Serve la patente ${need}</span>`) : '<span class="ok">Nessuna patente richiesta</span>'}</span></div>
        <button class="btn-solid small" data-act="card" data-i="${s.i}">${formatMoney(def.price)}</button></div>`;
    }).join('');
    dl.show({
      title: 'Catalogo del salone',
      subtitle: `<span>${esc(floorLabel(this.S, f))}</span> · <span>«Benvenuto! Ecco tutti i nostri modelli: tocca il prezzo per la scheda completa.»</span>`,
      wide: true,
      body: `<div class="shop-list">${rows}</div>${this.verified ? '' : '<p class="warn">Prima di comprare passa alla reception al piano terra per il controllo dei documenti.</p>'}`,
      handlers: { card: (d) => this.openCard(Number(d.i)) },
    });
  }

  /* ---------- Scheda del veicolo: targa, prestazioni, prezzo, colori, acquisto ---------- */
  openCard(i, msg = '') {
    const g = this.game, dl = g.dialogs, st = g.state;
    const slot = this.K.slots[i];
    if (!slot) return;
    const def = VEHICLE_MODELS[slot.model];
    const lic = licenseFor(st.licenses.held, slot.model);
    const need = requiredLicense(slot.model);
    const plate = plateFor(slot.model, slot.uid);
    const color = this.selColor.has(i) ? this.selColor.get(i) : slot.color;
    const facts = vehicleFacts(slot.model, g.settings.speedUnit);
    const plateHtml = plate
      ? `<div class="vc-plate"><span class="vc-eu">★<br>I</span><b data-notr>${esc(plate)}</b></div>`
      : `<div class="vc-plate none"><b>${def.kind === 'kick' && def.electric ? 'Contrassegno adesivo' : 'Senza targa'}</b></div>`;
    const licHtml = need
      ? (lic.ok ? `<b class="ok">Patente ${need} ✓ (la hai)</b>` : `<b class="warn">Serve la ${esc(LICENSES[need].name)}${lic.auto ? ' (la tua AM vale solo per il cambio automatico)' : ''}</b>`)
      : '<b class="ok">Nessuna patente</b>';
    const docs = this.verified
      ? '<p class="ok">✔ Documenti verificati alla reception.</p>'
      : '<p class="warn">⚠ Prima dell\'acquisto passa alla reception al piano terra per il controllo di carta d\'identità e patente.</p>';
    const canBuy = this.verified && lic.ok;
    const body = `${msg}<div class="vc">
      <div class="vc-top">
        <div class="vc-id"><span class="vc-icon">${kindIcon(def.kind)}</span><div><small>Targa del mezzo esposto</small>${plateHtml}</div></div>
        <div class="vc-price"><small>Prezzo chiavi in mano</small><b>${formatMoney(def.price)}</b><small>Messa su strada inclusa</small></div>
      </div>
      <div class="vc-grid">${facts.map(([k, v]) => `<div class="vc-cell"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}
        <div class="vc-cell"><span>Patente richiesta</span>${licHtml}</div></div>
      <div class="vc-colors"><span>Colore</span>${def.colors.map((c) => `<button class="dot ${c === color ? 'on' : ''}" style="background:${hex(c)}" data-act="color" data-c="${c}"></button>`).join('')}</div>
      ${docs}
      ${dl.payToggleHtml()}
      <div class="chips"><button class="btn-solid" data-act="buy" ${canBuy ? '' : 'disabled'}>Acquista · ${formatMoney(def.price)}</button>
      ${this.verified ? '' : '<button class="btn-ghost" data-act="close">Vado alla reception</button>'}</div>
      <p class="muted small">Il mezzo nuovo viene consegnato nel garage di casa (box libero) con la targa indicata.</p></div>`;
    dl.show({
      title: def.name,
      subtitle: `<span>${esc(this.S.short)}</span> · <span>${esc(floorLabel(this.S, slot.f))}</span>`,
      wide: true,
      body,
      handlers: {
        pay: (d) => { dl.payMethod = d.m; this.openCard(i); },
        color: (d) => {
          const c = Number(d.c);
          this.selColor.set(i, c);
          for (const m of slot.paints) m.color.setHex(c);
          audio.click();
          this.openCard(i);
        },
        buy: () => this.buy(i, color),
      },
    });
  }

  buy(i, color) {
    const g = this.game, dl = g.dialogs, st = g.state;
    const slot = this.K.slots[i];
    const def = VEHICLE_MODELS[slot.model];
    if (!this.verified) { audio.error(); this.openCard(i, '<p class="warn">Il venditore: «Prima passi dalla reception per il controllo dei documenti, per favore.»</p>'); return; }
    const lic = licenseFor(st.licenses.held, slot.model);
    if (!lic.ok) { audio.error(); this.openCard(i, `<p class="warn">Il venditore: «Senza la ${esc(LICENSES[lic.need].name)} non posso venderle questo mezzo.»</p>`); return; }
    if (!st.payWith(def.price, dl.payMethod)) { audio.error(); this.openCard(i, '<p class="warn">Fondi insufficienti per questo veicolo.</p>'); return; }
    audio.cash();
    dl.close();
    const uid = slot.uid;
    const plate = plateFor(slot.model, uid);
    slot.uid = newUid(); // il prossimo cliente vedrà una nuova targa
    g.onPurchaseVehicle(slot.model, color, { uid, spot: this.door.spot || null });
    setTimeout(() => {
      if (!this.disposed) g.toast(`🔑 Il venditore ti consegna le chiavi${plate ? ` e il libretto (targa ${plate})` : ''}. Complimenti per l'acquisto!`, 4200);
    }, 1800);
  }

  /* ---------- Ascensore (una cabina) ---------- */
  inCab(p = this.local()) {
    const c = this.K.cab;
    if (!c || c.state === 'moving') return false;
    return Math.abs(p.x - c.cx) < 1.1 && p.z > c.zB + 0.05 && p.z < c.zF - 0.05 && Math.abs(p.y - c.y) < 0.8;
  }

  inDoorway(p = this.local()) {
    const c = this.K.cab;
    return Math.abs(p.x - c.cx) < 0.75 && p.z > c.zF - 0.9 && p.z < c.zF + 1.1 && Math.abs(p.y - c.y) < 0.8;
  }

  callLift(f) {
    audio.click();
    const c = this.K.cab;
    if (c.floor === f && c.state !== 'moving' && c.target == null) { this.holdOpen(); return; }
    if (!this.calls.has(f)) {
      this.calls.add(f);
      const lamp = this.K.callLamps[f];
      if (lamp) lamp.emissiveIntensity = 1.6;
    }
    this.game.toast('Ascensore chiamato: arriva tra poco.');
  }

  clearCall(f) {
    this.calls.delete(f);
    const lamp = this.K.callLamps[f];
    if (lamp) lamp.emissiveIntensity = 0;
  }

  holdOpen() {
    const c = this.K.cab;
    if (c.state === 'moving') return;
    if (c.state === 'open') { c.timer = 0; return; }
    if (c.state !== 'opening') { c.state = 'opening'; audio.liftDoor(); }
  }

  dispatch(p) {
    const c = this.K.cab;
    if (c.target != null || this.riding || c.state === 'moving') return;
    for (const f of this.calls) {
      if (f === c.floor) { this.clearCall(f); this.holdOpen(); continue; }
      if (this.inCab(p) || this.inDoorway(p)) return;
      c.target = f;
      if (c.state === 'idle') { c.state = 'moving'; c.v = 0; } else { c.state = 'closing'; audio.liftDoor(); }
      return;
    }
  }

  updateLift(dt, p) {
    this.dispatch(p);
    const c = this.K.cab;
    const ds = dt / LIFT.doorT;
    switch (c.state) {
      case 'opening':
        c.door = Math.min(1, c.door + ds);
        if (c.door >= 1) { c.state = 'open'; c.timer = 0; }
        break;
      case 'open':
        c.timer += dt;
        if (this.inDoorway(p)) c.timer = 0;
        if (c.timer > 5) { c.state = 'closing'; audio.liftDoor(); }
        break;
      case 'closing':
        if (!this.riding && this.inDoorway(p)) { c.state = 'opening'; break; }
        c.door = Math.max(0, c.door - ds);
        if (c.door <= 0) {
          if (c.target != null && c.target !== c.floor) { c.state = 'moving'; c.v = 0; } else { c.state = 'idle'; c.target = null; }
        }
        break;
      case 'moving':
        this.moveCab(dt);
        break;
      default:
        if (c.target != null) {
          if (c.target === c.floor) { c.target = null; this.holdOpen(); } else { c.state = 'moving'; c.v = 0; }
        }
    }
    this.poseCab();
  }

  moveCab(dt) {
    const c = this.K.cab;
    const ty = c.target * FH;
    const dist = Math.abs(ty - c.y);
    const vStop = Math.sqrt(2 * LIFT.acc * dist);
    c.v = Math.max(0.15, Math.min(LIFT.vmax, c.v + LIFT.acc * dt, vStop));
    const step = c.v * dt;
    if (step >= dist) {
      c.y = ty;
      c.v = 0;
      c.floor = c.target;
      c.target = null;
      this.clearCall(c.floor);
      c.btnMats[c.floor].emissiveIntensity = 0;
      audio.liftDing();
      audio.liftDoor();
      c.state = 'opening';
    } else c.y += Math.sign(ty - c.y) * step;
  }

  poseCab() {
    const O = this.O, K = this.K, c = K.cab;
    c.group.position.y = c.y;
    c.body.position.y = O.y + c.y;
    c.body.aabbNeedsUpdate = true;
    c.panelIt.y = O.y + c.y;
    const e = ease(c.door);
    c.doorL.position.x = c.cx - 0.3 - e * 0.58;
    c.doorR.position.x = c.cx + 0.3 + e * 0.58;
    for (let f = 0; f < K.floors; f++) {
      const L = K.landing[f];
      const open = c.state !== 'moving' && f === c.floor ? c.door : 0;
      if (L.ready && Math.abs(open - L.open) < 1e-4) continue;
      L.ready = true;
      L.open = open;
      const le = ease(open);
      L.l.position.x = c.cx - 0.3 - le * 0.58;
      L.r.position.x = c.cx + 0.3 + le * 0.58;
      L.body.collisionResponse = open < 0.6;
      L.cam.layers.set(open > 0.05 ? 5 : 0);
    }
    const fl = clamp(Math.round(c.y / FH), 0, K.floors - 1);
    const dir = c.state === 'moving' && c.target != null ? (c.target * FH > c.y ? 1 : -1) : 0;
    const key = fl + ':' + dir;
    if (key !== c.shown) {
      c.shown = key;
      const tex = K.liftTex[fl][dir + 1];
      c.dispMat.map = tex;
      for (const L of K.landing) L.dm.map = tex;
    }
  }

  /** Pulsantiera in cabina (anche con i tasti numerici) e apertura porte. */
  openPanel() {
    const dl = this.game.dialogs, c = this.K.cab, S = this.S;
    const btns = [];
    for (let f = this.K.floors - 1; f >= 0; f--) {
      btns.push(`<button class="lift-btn${c.floor === f ? ' here' : ''}" data-act="go" data-f="${f}"><b>${f === 0 ? 'T' : f}</b><span>${esc(floorLabel(S, f))}</span></button>`);
    }
    const go = (f) => { dl.close(); this.startRide(f); };
    dl.show({
      title: '🛗 Ascensore',
      subtitle: `Scegli il piano (tasti 0-${this.K.floors - 1})`,
      body: `<div class="lift-panel"><div class="lift-screen">${esc(floorLabel(S, c.floor))}</div><div class="lift-grid">${btns.join('')}</div>
        <button class="lift-btn open" data-act="open"><b>◀▶</b><span>Apri le porte</span></button></div>`,
      handlers: {
        go: (d) => go(Number(d.f)),
        open: () => { dl.close(); this.holdOpen(); },
      },
      keyHandler: (e) => {
        const n = Number(e.key);
        if (e.key >= '0' && e.key <= '9' && n < this.K.floors) { e.preventDefault(); go(n); }
      },
    });
  }

  startRide(f) {
    const g = this.game, c = this.K.cab;
    if (this.disposed || this.riding || !this.inCab()) return;
    audio.click();
    if (f === c.floor) { this.holdOpen(); return; }
    c.target = f;
    c.btnMats[f].emissiveIntensity = 1.4;
    if (c.door > 0) { c.state = 'closing'; audio.liftDoor(); } else { c.state = 'moving'; c.v = 0; }
    this.riding = c;
    const p = this.local();
    this.rideOff.x = clamp(p.x, c.cx - 0.8, c.cx + 0.8);
    this.rideOff.z = clamp(p.z, c.zB + 0.5, c.zF - 0.6);
    const pl = g.player;
    pl.setPhysicsEnabled(false);
    pl.setPose('stand', new THREE.Vector3(this.O.x + this.rideOff.x, this.O.y + c.y + 0.012, this.O.z + this.rideOff.z), 0);
    g.rig.firstPerson = false;
    g.cameraOverride = this.camFn;
  }

  rideCamera(camera) {
    const c = this.riding;
    if (!c) return;
    const O = this.O;
    camera.position.set(O.x + c.cx + 0.95, O.y + c.y + 2.3, O.z + c.zB + 0.3);
    camera.lookAt(O.x + c.cx - 0.15, O.y + c.y + 1.15, O.z + c.zF + 0.4);
  }

  release() {
    const c = this.riding;
    if (!c) return;
    this.riding = null;
    const g = this.game, pl = g.player;
    if (g.cameraOverride === this.camFn) g.cameraOverride = null;
    pl.setPose('auto');
    pl.setPhysicsEnabled(true);
    pl.setPosition(this.O.x + this.rideOff.x, this.O.y + c.y + 0.02, this.O.z + this.rideOff.z, 0);
    g.rig.yaw = Math.PI;
    g.toast(floorLabel(this.S, c.floor));
  }

  /* ---------- Aggiornamento ---------- */
  update(dt) {
    if (this.disposed) return;
    const K = this.K;
    const p = this.local();
    const pf = p.y / FH;
    for (let f = 0; f < K.floors; f++) K.floorG[f].visible = pf > f - 0.6 && pf < f + 0.9;
    const fl = clamp(Math.floor(pf + 0.25), 0, K.floors - 1);
    if (fl !== this.lightKey) { this.lightKey = fl; placeLights(K, fl); }
    K.lights[4].position.set(K.st.xW + LAND + RUN / 2, clamp(p.y + 2.4, 2.4, K.top - 0.6), (K.st.zN + K.st.zS) / 2);
    const c = K.cab;
    K.lights[5].position.set(c.cx, c.y + 2.3, c.cz);
    if (dt > 0) {
      for (const t of K.turntables) {
        t.angle = (t.angle + dt * SPIN) % (Math.PI * 2);
        t.spinner.rotation.y = t.angle;
        t.body.quaternion.setFromEuler(0, t.angle, 0);
        t.body.aabbNeedsUpdate = true;
      }
      this.updateLift(dt, p);
      if (this.riding) {
        const pl = this.game.player;
        if (pl.posePosition) pl.posePosition.y = this.O.y + c.y + 0.012;
        if ((c.state === 'opening' && c.door > 0.55) || c.state === 'open') this.release();
      }
    }
    let hum = this.riding && c.state === 'moving' ? 1 : 0;
    if (!hum && c.state === 'moving' && Math.abs(c.cx - p.x) < 6 && Math.abs(c.y - p.y) < 8) hum = 0.25;
    if (dt === 0) hum = 0;
    if (hum !== this.hum) { this.hum = hum; audio.liftHum(hum); }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    audio.liftHum(0);
    const g = this.game;
    if (this.riding) {
      this.riding = null;
      g.player.setPose('auto');
      g.player.setPhysicsEnabled(true);
    }
    if (g.cameraOverride === this.camFn) g.cameraOverride = null;
    if (this.K) this.K.svc = null;
  }
}
