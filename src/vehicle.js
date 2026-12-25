// Veicoli guidabili (bici, motorini, moto, auto): modelli 3D, fisica Cannon-es arcade, gestione parco veicoli.
// Tasto F: sali/scendi (o forza la serratura con il cacciavite speciale se il veicolo non è tuo).
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { GROUPS } from './playerstate.js';
import { VEHICLE_MODELS, ENGINE_STAGES } from './items.js';
import { disposeObject3D } from './ui.js';
import { models } from './models.js';
import { gripNode } from './hands.js';
import { GloveBox } from './glovebox.js';
import { dressPatrol, forceOf } from './policecar.js';
import { PlateMesh, plainPlates, plateMount, plateStyle } from './plateart.js';
import { plateFor } from './licenses.js';
import { DetailBatch, radioCanvas, extrudeProfile, mergeGeometries, buildCarBody, fitDriver, driverPose, wheelHands, leverTarget, knobPosition, handbrakeGrip, HB_REST, HB_UP, drawCluster, fitDriverSeat, passengerFit, rearBench } from './carbody.js';

export { DetailBatch };

export const SPECS = {
  bike: { len: 1.75, wid: 0.6, h: 1.05, mass: 90, maxSpeed: 9, accel: 3.2, brake: 8, reverseAccel: 1.2, reverseMax: 1.5, steer: 2.4, ride: true, seatY: 0.92, seatZ: -0.2, wheelR: 0.34, wheelBase: 1.05 },
  // Monopattino: si guida in piedi sulla pedana (deckY = altezza dei piedi), ruote piccole, poca piega
  kick: { len: 1.15, wid: 0.5, h: 1.15, mass: 75, maxSpeed: 5, accel: 1.7, brake: 6, reverseAccel: 0.8, reverseMax: 1, steer: 2.6, ride: true, stand: true, deckY: 0.15, seatY: 0, seatZ: -0.08, wheelR: 0.1, wheelBase: 0.82, maxLean: 0.3 },
  // Quad 125cc: quattro ruote larghe (carreggiata track), niente piega, seduto a cavalcioni
  quad: { len: 1.9, wid: 1.12, h: 1.15, mass: 260, maxSpeed: 18, accel: 5, brake: 9, reverseAccel: 2, reverseMax: 3, steer: 1.9, ride: true, wide: true, noLean: true, seatY: 0.84, seatZ: -0.18, wheelR: 0.27, wheelBase: 1.18, track: 0.88 },
  scooter: { len: 1.8, wid: 0.66, h: 1.15, mass: 110, maxSpeed: 15, accel: 4.5, brake: 9, reverseAccel: 1.2, reverseMax: 1.5, steer: 2.2, ride: true, seatY: 0.76, seatZ: -0.25, wheelR: 0.26, wheelBase: 1.25 },
  moto: { len: 2.1, wid: 0.72, h: 1.15, mass: 200, maxSpeed: 38, accel: 9, brake: 12, reverseAccel: 1.5, reverseMax: 2, steer: 2.0, ride: true, seatY: 0.84, seatZ: -0.3, wheelR: 0.32, wheelBase: 1.45 },
  car_small: { len: 3.7, wid: 1.68, h: 1.45, mass: 950, maxSpeed: 30, accel: 6.5, brake: 12, reverseAccel: 4, reverseMax: 6, steer: 1.6, wheelR: 0.3 },
  car: { len: 4.6, wid: 1.84, h: 1.45, mass: 1350, maxSpeed: 40, accel: 8, brake: 13, reverseAccel: 4, reverseMax: 7, steer: 1.45, wheelR: 0.33 },
  suv: { len: 4.8, wid: 1.95, h: 1.8, mass: 1900, maxSpeed: 36, accel: 7, brake: 12, reverseAccel: 4, reverseMax: 7, steer: 1.35, wheelR: 0.38 },
  sport: { len: 4.4, wid: 1.95, h: 1.22, mass: 1300, maxSpeed: 55, accel: 13, brake: 16, reverseAccel: 5, reverseMax: 7, steer: 1.6, wheelR: 0.34 },
};

export const KIND_LABEL = { bike: 'bici', kick: 'monopattino', scooter: 'motorino', moto: 'moto', quad: 'quad', car_small: 'auto', car: 'auto', suv: 'auto', sport: 'auto' };
/** Icona per tipo di veicolo (telefono, officina, concessionari). */
export const kindIcon = (k) => ({ bike: '🚲', kick: '🛴', scooter: '🛵', moto: '🏍️', quad: '🛞' }[k] || '🚗');

/** Marce per tipo di veicolo (0 = senza cambio: bici, monopattini, motorini e quad a variatore). */
export const GEARS = { bike: 0, kick: 0, scooter: 0, moto: 6, quad: 0, car_small: 5, car: 5, suv: 5, sport: 6 };
/** Serbatoio in litri per tipo di veicolo (bici e monopattini non hanno motore a benzina). */
export const TANK_LITERS = { scooter: 7, moto: 17, quad: 12, car_small: 35, car: 50, suv: 70, sport: 65 };
/**
 * Consumo in % del serbatoio per km con l'acceleratore premuto (al rilascio ne consuma meno della metà):
 * un pieno dura 15-25 km di guida (≈ 20-30 minuti al volante), poi serve un distributore.
 */
export const FUEL_USE = { scooter: 7, moto: 6, quad: 6, car_small: 5, car: 5, suv: 6.5, sport: 7.5 };
/** Frecce: periodo del lampeggio e tempo da accese (s), come le frecce vere (~80 lampeggi al minuto). */
export const BLINK_PERIOD = 0.76;
const BLINK_ON = 0.4;
/** Materiale ambra delle frecce (uno per lato: si accende cambiando solo l'emissione). */
export const blinkMaterial = () => new THREE.MeshStandardMaterial({ color: 0xffa21f, emissive: 0xff7a00, emissiveIntensity: 0.25, roughness: 0.2 });
/** Durata della cambiata manuale (mano sulla leva, piede sulla frizione), s. */
const SHIFT_T = 0.5;
/** Moto e motorini: secondi di sterzata tenuta per arrivare alla piega massima (in velocità). */
export const LEAN_RAMP_S = 1.2;
/** Sgommata (W + S): sotto questa velocità (m/s) le ruote posteriori girano a vuoto, più in alto W + S frena soltanto. */
const BURN_FROM = 6;
/** Giro a vuoto delle ruote posteriori (rad/s) e spinta in più nella ripartenza dopo una sgommata piena. */
const BURN_SPIN = 46;
const LAUNCH = 0.38;
/** Velocità massima di ogni marcia come frazione della velocità massima del mezzo. */
const gearTop = (gear, n) => (n ? Math.pow(gear / n, 0.85) : 1);

/** Modifiche dell'officina di casa (garage): estetiche e meccaniche. */
export const DEFAULT_TUNE = { rims: null, lowered: false, engine: 0, brakes: false, neon: null, tint: false };

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0, ...o });

function tube(parent, a, b, r, material) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), material);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  m.castShadow = true;
  parent.add(m);
  return m;
}

function wheel(r, width, kind) {
  const g = new THREE.Group();
  const tireGeo = new THREE.CylinderGeometry(r, r, width, 22);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, std(0x141414, { roughness: 0.9 }));
  const rimMat = std(kind === 'sport' ? 0x2b2b2e : 0xc4c8cc, { metalness: 0.9, roughness: 0.28 });
  rimMat.userData.rim = true; // tuning: colore dei cerchi
  // Cerchio, razze e dado centrale in un'unica mesh (2 draw call per ruota invece di 7)
  const parts = [new THREE.CylinderGeometry(r * 0.62, r * 0.62, width + 0.01, 18).rotateZ(Math.PI / 2)];
  for (let i = 0; i < 5; i++) parts.push(new THREE.BoxGeometry(width + 0.02, 0.035, r * 1.1).rotateX((i / 5) * Math.PI));
  parts.push(new THREE.CylinderGeometry(r * 0.16, r * 0.16, width + 0.04, 10).rotateZ(Math.PI / 2));
  const rim = new THREE.Mesh(mergeGeometries(parts), rimMat);
  g.add(tire, rim);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

function twoWheel(r, tubeR) {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.TorusGeometry(r, tubeR, 10, 30), std(0x151515, { roughness: 0.9 }));
  tire.rotation.y = Math.PI / 2;
  g.add(tire);
  const hubMat = std(0xbfc4c9, { metalness: 0.9, roughness: 0.3 });
  hubMat.userData.rim = true;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.1, 10), hubMat);
  hub.rotation.z = Math.PI / 2;
  g.add(hub);
  const spokeMat = std(0xc9ced3, { metalness: 0.9 });
  spokeMat.userData.rim = true;
  for (let i = 0; i < 8; i++) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.008, r * 2 - tubeR, 0.008), spokeMat);
    sp.rotation.x = (i / 8) * Math.PI;
    g.add(sp);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

/**
 * Impugnature del manubrio per le mani di chi guida: node gira con lo sterzo, (x, y, z) = manopola sinistra (+x), r = raggio,
 * tilt = verso della barra dalla manopola al centro (semimanubri), out = gomiti larghi.
 */
function barGrips(group, node, x, y, z, r, { tilt = [-1, 0, 0], out = 0.3, palm = [0, -0.96, 0.28] } = {}) {
  const side = (s, sx) => gripNode(node, s, [sx * x, y, z], [sx * tilt[0], tilt[1], tilt[2]], palm, r, { out });
  group.userData.grips = { L: side('L', -1), R: side('R', 1) };
}

/** Vespa: scocca a "goccia" con cofani laterali, scudo, faro tondo sul manubrio e parafango anteriore. */
/** Calotta del faro: chiude i lati e il dietro della lampada, così dalla sella non si vede la luce. */
function lampCup(parent, r, depth, mat, x, y, z) {
  const b = -depth / 2, P = (a, h) => new THREE.Vector2(a, h);
  const g = new THREE.LatheGeometry([P(0.001, b - r * 0.8), P(r * 0.42, b - r * 0.74), P(r * 0.82, b - r * 0.42), P(r, b), P(r, depth / 2 - 0.004)], 20);
  g.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
}

function buildVespa(group, s, paint, black, chrome, headMat, tailMat, wheels, steerNodes, plate = 'moto') {
  const r = s.wheelR;
  const fw = twoWheel(r, 0.07);
  const rw = twoWheel(r, 0.08);
  const fHolder = new THREE.Group();
  fHolder.position.set(0, r, s.wheelBase / 2);
  fHolder.add(fw);
  rw.position.set(0, r, -s.wheelBase / 2);
  group.add(fHolder, rw);
  wheels.push({ node: fw, front: true }, { node: rw, front: false });
  steerNodes.push(fHolder);
  const parts = [];
  // Pedana e scudo anteriore curvo
  const floor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.55), paint);
  floor.position.set(0, 0.3, 0.08);
  const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.26, 0.78, 20, 1, true, -Math.PI * 0.45, Math.PI * 0.9), paint);
  shield.material = paint;
  shield.position.set(0, 0.68, 0.3);
  shield.rotation.x = -0.18;
  // Scocca posteriore con i due cofani laterali bombati
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 14), paint);
  body.scale.set(0.95, 0.7, 1.45);
  body.position.set(0, 0.52, -0.38);
  for (const sx of [-1, 1]) {
    const cowl = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), paint);
    cowl.scale.set(0.7, 0.8, 1.5);
    cowl.position.set(sx * 0.17, 0.46, -0.42);
    parts.push(cowl);
  }
  // Parafango anteriore sopra la ruota (gira con lo sterzo)
  const fender = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), paint);
  fender.scale.set(0.7, 0.6, 1.2);
  fender.position.set(0, 0.07, 0);
  fHolder.add(fender);
  // Sella lunga biposto e portapacchi cromato
  const seat = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.5, 6, 12), black);
  seat.rotation.x = Math.PI / 2;
  seat.scale.set(1, 1, 0.55);
  seat.position.set(0, 0.79, -0.32);
  const rack = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.02, 0.22), chrome);
  rack.position.set(0, 0.76, -0.75);
  parts.push(floor, shield, body, seat, rack);
  parts.forEach((m) => { m.castShadow = true; group.add(m); });
  // Sterzo: piantone, manubrio con faro tondo (gira con il manubrio, come sulle Vespa vere)
  const col = new THREE.Group();
  fHolder.add(col);
  tube(col, new THREE.Vector3(0, 0.05, -0.02), new THREE.Vector3(0, 0.78, -0.16), 0.032, paint);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.07, 0.09), paint);
  bar.position.set(0, 0.8, -0.17);
  col.add(bar);
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 20), headMat);
  lamp.rotation.x = Math.PI / 2;
  lamp.position.set(0, 0.8, -0.1);
  lampCup(col, 0.0725, 0.05, paint, 0, 0.8, -0.1);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.01, 8, 20), chrome);
  rim.position.set(0, 0.8, -0.075);
  col.add(lamp, rim);
  for (const sx of [-0.27, 0.27]) {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.1, 10), black);
    grip.rotation.z = Math.PI / 2;
    grip.position.set(sx, 0.8, -0.17);
    col.add(grip);
  }
  barGrips(group, col, 0.268, 0.8, -0.17, 0.022);
  const tl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.03), tailMat);
  tl.position.set(0, 0.62, -0.83);
  group.add(tl);
  // Specchietti tondi cromati, cresta sul parafango, targa e marmitta
  for (const sx of [-1, 1]) {
    tube(col, new THREE.Vector3(sx * 0.22, 0.8, -0.17), new THREE.Vector3(sx * 0.27, 1.0, -0.2), 0.006, chrome);
    const mirror = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.015, 16), chrome);
    mirror.rotation.x = Math.PI / 2;
    mirror.position.set(sx * 0.28, 1.02, -0.2);
    col.add(mirror);
  }
  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.03, 0.2), chrome);
  crest.position.set(0, 0.17, 0.02);
  fHolder.add(crest);
  const D = new DetailBatch();
  const mount = plateMount(D, black, plate, { x: 0, y: 0.505, z: -0.965, rx: 0.1, ry: Math.PI }, [0, 0.56, -0.78]);
  D.add(chrome, new THREE.CylinderGeometry(0.038, 0.045, 0.36, 12), -0.2, 0.3, -0.42, Math.PI / 2 - 0.15, 0, 0);
  D.add(chrome, new THREE.BoxGeometry(0.34, 0.015, 0.015), 0, 0.33, 0.35);
  hangPlate(D.build(group), black, mount);
}

/**
 * Moto carenata: sportiva 1000 ("sport") oppure hypersport con compressore e alette ("hyper", Ninja H2R):
 * cupolino con doppio faro, plexiglass fumé, fianchetti, codone rialzato, telaio a traliccio verde (hyper),
 * forcella a steli dorati, semimanubri, dischi freno, forcellone e scarico laterale.
 */
/** Cilindro (tubo) da a a b già trasformato: per unire braccetti e halo in un DetailBatch. */
function tubeGeo(a, b, r, seg = 8) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const g = new THREE.CylinderGeometry(r, r, dir.length(), seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}

/** Numero di gara su tela (sfondo opzionale): muso della monoposto, cupolino e codone della MotoGP. */
function raceNumberTexture(number, fg = '#ffffff', bg = null) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const g = c.getContext('2d');
  if (bg) {
    g.fillStyle = bg;
    g.beginPath();
    g.ellipse(64, 32, 60, 30, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.font = '700 46px Oswald, Impact, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 5;
  g.strokeStyle = bg ? 'rgba(0,0,0,0)' : 'rgba(0,0,0,0.75)';
  if (!bg) g.strokeText(String(number), 64, 35);
  g.fillStyle = fg;
  g.fillText(String(number), 64, 35);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Gomma da gara: spalla alta, cerchio scuro, copricerchio e banda colorata della mescola. */
function raceWheel(r, width, band) {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, width, 26), std(0x111113, { roughness: 0.88 }));
  tire.rotation.z = Math.PI / 2;
  const rimMat = std(0x1d1f23, { metalness: 0.75, roughness: 0.35 });
  rimMat.userData.rim = true;
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.56, r * 0.56, width + 0.008, 18), rimMat);
  rim.rotation.z = Math.PI / 2;
  g.add(tire, rim);
  const bandMat = std(band, { roughness: 0.6 });
  const coverMat = std(0x2a2c31, { metalness: 0.6, roughness: 0.4 });
  for (const sx of [-1, 1]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.8, 0.012, 4, 30), bandMat);
    ring.rotation.y = Math.PI / 2;
    ring.position.x = sx * (width / 2 + 0.002);
    const cover = new THREE.Mesh(new THREE.CircleGeometry(r * 0.5, 18), coverMat);
    cover.rotation.y = sx * Math.PI / 2;
    cover.position.x = sx * (width / 2 + 0.006);
    // Scritta sul fianco (si vede girare la ruota)
    const logo = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.035, r * 0.42), bandMat);
    logo.position.set(sx * (width / 2 + 0.003), r * 0.9, 0);
    g.add(ring, cover, logo);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

/**
 * Monoposto di Formula 1 (procedurale): fondo piatto, muso affusolato, ala anteriore e posteriore, pance,
 * cofano motore con pinna e airbox, halo, ruote scoperte con braccetti e pilota con il casco (driver:
 * nascosto in prima persona). L'abitacolo per la prima persona ha il volante con display (marcia, velocità,
 * posizione e led di cambiata). Coordinate locali: muso verso +Z.
 */
function buildFormulaCar(group, s, paint, black, tailMat, wheels, steerNodes, extra) {
  const accent = new THREE.MeshPhysicalMaterial({ color: extra.accent ?? 0xf2f2f2, metalness: 0.35, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.05 });
  accent.userData.accent = true;
  const carbon = std(0x15161a, { metalness: 0.35, roughness: 0.32 });
  const r = s.wheelR;
  const fz = 1.78, rz = -1.86; // assi anteriore e posteriore
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const D = new DetailBatch();
  // Fondo piatto con i bordi
  D.add(carbon, new THREE.BoxGeometry(1.42, 0.035, 3.3), 0, 0.075, -0.15);
  for (const sx of [-1, 1]) D.add(carbon, new THREE.BoxGeometry(0.03, 0.06, 2.6), sx * 0.71, 0.1, -0.3);
  // Cella di sopravvivenza e muso: sezioni arrotondate che si stringono verso la punta
  const tub = new THREE.CylinderGeometry(0.31, 0.36, 1.7, 18);
  tub.rotateX(Math.PI / 2);
  tub.scale(1, 0.72, 1);
  D.add(paint, tub, 0, 0.36, 0.45);
  const nose = new THREE.CylinderGeometry(0.075, 0.3, 1.45, 16);
  nose.rotateX(Math.PI / 2);
  nose.scale(1, 0.62, 1);
  D.add(paint, nose, 0, 0.3, 1.98, 0.07, 0, 0);
  D.add(black, new THREE.BoxGeometry(0.42, 0.02, 0.72), 0, 0.625, -0.04); // bordo dell'abitacolo
  // Pance laterali con le prese d'aria, coda "a bottiglia" e deviatori di flusso
  for (const sx of [-1, 1]) {
    D.add(paint, new THREE.BoxGeometry(0.4, 0.34, 1.55), sx * 0.52, 0.3, -0.35);
    D.add(black, new THREE.BoxGeometry(0.34, 0.24, 0.04), sx * 0.52, 0.33, 0.43);
    D.add(accent, new THREE.BoxGeometry(0.405, 0.05, 1.2), sx * 0.52, 0.42, -0.4);
    D.add(paint, new THREE.BoxGeometry(0.26, 0.26, 0.9), sx * 0.36, 0.27, -1.35, 0, sx * 0.18, 0);
    D.add(carbon, new THREE.BoxGeometry(0.02, 0.22, 0.5), sx * 0.74, 0.22, 0.75);
  }
  // Cofano motore con airbox sopra la testa del pilota e pinna
  D.add(paint, extrudeProfile([[-0.32, 0.6], [-0.3, 0.9], [-0.6, 0.93], [-1.2, 0.7], [-1.95, 0.5], [-2.2, 0.36], [-2.2, 0.2], [-0.32, 0.2]], 0.38, 0.04), 0, 0, 0);
  D.add(black, new THREE.BoxGeometry(0.2, 0.14, 0.05), 0, 0.8, -0.27);
  D.add(accent, new THREE.BoxGeometry(0.13, 0.045, 0.09), 0, 0.97, -0.45);
  D.add(accent, new THREE.BoxGeometry(0.012, 0.2, 1.25), 0, 0.82, -1.35, -0.3, 0, 0);
  // Ala anteriore a tre elementi con le paratie
  D.add(accent, new THREE.BoxGeometry(1.84, 0.025, 0.36), 0, 0.11, 2.5);
  D.add(paint, new THREE.BoxGeometry(1.7, 0.02, 0.2), 0, 0.17, 2.36, 0.3, 0, 0);
  D.add(accent, new THREE.BoxGeometry(1.6, 0.02, 0.14), 0, 0.22, 2.26, 0.5, 0, 0);
  for (const sx of [-1, 1]) {
    D.add(carbon, new THREE.BoxGeometry(0.025, 0.2, 0.55), sx * 0.93, 0.18, 2.45);
    D.add(carbon, new THREE.BoxGeometry(0.02, 0.14, 0.3), sx * 0.1, 0.18, 2.45);
  }
  // Ala posteriore (piano principale + flap del DRS), paratie, pilone, beam wing e diffusore
  D.add(accent, new THREE.BoxGeometry(1.0, 0.03, 0.32), 0, 0.82, -2.38, 0.12, 0, 0);
  D.add(paint, new THREE.BoxGeometry(1.0, 0.02, 0.2), 0, 0.93, -2.47, 0.45, 0, 0);
  for (const sx of [-1, 1]) D.add(paint, new THREE.BoxGeometry(0.025, 0.55, 0.6), sx * 0.51, 0.7, -2.4);
  D.add(carbon, new THREE.BoxGeometry(0.06, 0.45, 0.12), 0, 0.55, -2.3);
  D.add(carbon, new THREE.BoxGeometry(0.9, 0.025, 0.18), 0, 0.42, -2.38, 0.2, 0, 0);
  D.add(carbon, new THREE.BoxGeometry(1.2, 0.03, 0.5), 0, 0.17, -2.3, 0.32, 0, 0);
  // Halo in titanio: arco davanti al pilota, pilone centrale e attacchi alla scocca
  const halo = new THREE.TorusGeometry(0.31, 0.022, 8, 26, Math.PI);
  halo.rotateX(Math.PI / 2);
  D.add(carbon, halo, 0, 0.76, 0.0);
  D.add(carbon, tubeGeo(V(0, 0.76, 0.31), V(0, 0.58, 0.56), 0.024), 0, 0, 0);
  for (const sx of [-1, 1]) D.add(carbon, tubeGeo(V(sx * 0.31, 0.76, 0), V(sx * 0.28, 0.6, -0.22), 0.024), 0, 0, 0);
  // Specchietti sulle pance
  const mirrorGlass = std(0x9fb0bf, { metalness: 0.9, roughness: 0.05 });
  for (const sx of [-1, 1]) {
    D.add(carbon, tubeGeo(V(sx * 0.36, 0.58, 0.42), V(sx * 0.5, 0.63, 0.36), 0.012), 0, 0, 0);
    D.add(paint, new THREE.BoxGeometry(0.16, 0.07, 0.06), sx * 0.52, 0.64, 0.34);
    D.add(mirrorGlass, new THREE.BoxGeometry(0.14, 0.055, 0.01), sx * 0.52, 0.64, 0.305);
  }
  // Sospensioni a braccetti (anteriori e posteriori)
  for (const sx of [-1, 1]) {
    for (const [z0, z1] of [[1.62, fz], [1.95, fz]]) {
      D.add(carbon, tubeGeo(V(sx * 0.25, 0.5, z0), V(sx * 0.68, r + 0.1, z1), 0.014), 0, 0, 0);
      D.add(carbon, tubeGeo(V(sx * 0.22, 0.3, z0), V(sx * 0.68, r - 0.08, z1), 0.014), 0, 0, 0);
    }
    for (const [z0, z1] of [[-1.62, rz], [-2.1, rz]]) {
      D.add(carbon, tubeGeo(V(sx * 0.22, 0.48, z0), V(sx * 0.6, r + 0.1, z1), 0.014), 0, 0, 0);
      D.add(carbon, tubeGeo(V(sx * 0.2, 0.26, z0), V(sx * 0.6, r - 0.08, z1), 0.014), 0, 0, 0);
    }
  }
  // Luce posteriore antipioggia (si accende in frenata come uno stop)
  D.add(tailMat, new THREE.BoxGeometry(0.12, 0.05, 0.03), 0, 0.33, -2.47);
  D.build(group);
  // Numero di gara sul muso
  if (extra.number != null) {
    const num = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.11), new THREE.MeshStandardMaterial({ map: raceNumberTexture(extra.number), transparent: true, roughness: 0.4, depthWrite: false }));
    num.position.set(0, 0.486, 1.6);
    num.rotation.set(-Math.PI / 2 + 0.165, 0, Math.PI); // segue la pendenza del muso, leggibile da dietro
    num.userData.noShadow = true;
    group.add(num);
  }
  // Ruote: anteriori più strette (sterzano), posteriori larghe
  for (const [sx, z, front] of [[-1, fz, true], [1, fz, true], [-1, rz, false], [1, rz, false]]) {
    const holder = new THREE.Group();
    holder.position.set(sx * (front ? 0.79 : 0.76), r, z);
    const w = raceWheel(r, front ? 0.3 : 0.4, extra.compound ?? 0xe8202a);
    holder.add(w);
    group.add(holder);
    wheels.push({ node: w, front });
    if (front) steerNodes.push(holder);
  }
  // Pilota: spalle nella scocca e casco con visiera fumé (nascosto in prima persona)
  const driver = new THREE.Group();
  driver.name = 'driver';
  const suit = std(extra.accent ?? 0x2a2c31, { roughness: 0.75 });
  const shoulders = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.26, 4, 10), suit);
  shoulders.rotation.z = Math.PI / 2;
  shoulders.position.set(0, 0.6, -0.2);
  const helmetMat = new THREE.MeshPhysicalMaterial({ color: extra.helmet ?? extra.accent ?? 0xf2f2f2, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05 });
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.135, 20, 14), helmetMat);
  helmet.scale.set(0.95, 1, 1.1);
  helmet.position.set(0, 0.76, -0.12);
  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.138, 18, 6, Math.PI / 2 - 0.85, 1.7, Math.PI / 2 - 0.42, 0.42), new THREE.MeshPhysicalMaterial({ color: 0x0c1016, roughness: 0.05, metalness: 0.5, clearcoat: 1 }));
  visor.scale.copy(helmet.scale);
  visor.position.copy(helmet.position);
  const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.137, 0.012, 6, 30, Math.PI), paint);
  stripe.rotation.set(0, Math.PI / 2, 0);
  stripe.scale.copy(helmet.scale);
  stripe.position.copy(helmet.position);
  driver.add(shoulders, helmet, visor, stripe);
  group.add(driver);
  // Abitacolo per la prima persona: volante con display, impugnature e palette
  const cg = new THREE.Group();
  cg.name = 'cockpit';
  const wheelPivot = new THREE.Group();
  // Sopra il bordo dell'abitacolo e inclinato verso gli occhi del pilota: il display resta leggibile
  wheelPivot.position.set(0, 0.668, 0.3);
  wheelPivot.rotation.x = 0.45;
  const spin = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.12, 0.035), std(0x121317, { roughness: 0.5, metalness: 0.3 }));
  spin.add(body);
  const rubber = std(0x1b1b1d, { roughness: 0.95 });
  for (const sx of [-1, 1]) {
    const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.07, 4, 10), rubber);
    grip.position.set(sx * 0.155, -0.012, 0);
    spin.add(grip);
    for (const k of [0, 1]) {
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.01, 10), std([0xe8202a, 0x2b6cb0, 0xf2c200, 0x2f855a][k + (sx > 0 ? 2 : 0)], { roughness: 0.4 }));
      btn.rotation.x = Math.PI / 2;
      btn.position.set(sx * 0.095, -0.03 + k * 0.035, -0.02);
      spin.add(btn);
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 64;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const disp = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.055), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  disp.position.set(0, 0.008, -0.019);
  disp.rotation.y = Math.PI;
  spin.add(disp);
  wheelPivot.add(spin);
  cg.add(wheelPivot);
  cg.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
  cg.visible = false;
  const cockpit = {
    group: cg, wheel: spin, needle: new THREE.Group(), radioTex: tex, radioCanvasText: '', formula: true,
    display: { canvas, tex, key: '', t: 0 },
    eye: new THREE.Vector3(0, 0.84, -0.12),
  };
  return { cockpit, driver };
}

function buildSportBike(group, s, paint, black, chrome, headMat, tailMat, wheels, steerNodes, hyper, race = null, plate = 'moto') {
  const r = s.wheelR;
  const fw = twoWheel(r, race ? 0.085 : 0.07);
  const rw = twoWheel(r, hyper || race ? 0.1 : 0.085);
  const fHolder = new THREE.Group();
  fHolder.position.set(0, r, s.wheelBase / 2);
  fHolder.add(fw);
  rw.position.set(0, r, -s.wheelBase / 2);
  group.add(fHolder, rw);
  wheels.push({ node: fw, front: true }, { node: rw, front: false });
  steerNodes.push(fHolder);
  const smoke = new THREE.MeshPhysicalMaterial({ color: 0x10161d, roughness: 0.03, transparent: true, opacity: 0.55, clearcoat: 1 });
  const frameMat = std(hyper ? 0x3fbf3f : 0x2b2d31, { metalness: 0.6, roughness: 0.35 });
  const carbon = std(0x18191c, { metalness: 0.3, roughness: 0.3 });
  const gold = std(0xd6a73a, { metalness: 0.9, roughness: 0.25 });
  const parts = [];
  const add = (m, x, y, z, rx = 0, ry = 0, rz = 0) => { m.position.set(x, y, z); m.rotation.set(rx, ry, rz); parts.push(m); return m; };
  // Cupolino e plexiglass
  const nose = add(new THREE.Mesh(new THREE.SphereGeometry(0.22, 22, 14), paint), 0, 0.8, 0.5);
  nose.scale.set(0.72, 0.78, 1.45);
  const screen = add(new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), smoke), 0, 0.95, 0.42, -1.0, 0, 0);
  screen.scale.set(0.68, 0.6, 1.1);
  // Fianchetti, pancia, serbatoio, sella, codone
  const accent = race ? new THREE.MeshPhysicalMaterial({ color: race.accent ?? 0xf2f2f2, metalness: 0.3, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.05 }) : null;
  if (accent) accent.userData.accent = true;
  for (const sx of [-1, 1]) {
    add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.4, 0.78), paint), sx * 0.19, 0.62, 0.18, 0, sx * 0.08, sx * -0.1);
    if (hyper) add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.012, 0.1), carbon), sx * 0.25, 0.86, 0.5, 0, 0, sx * 0.25); // alette
    if (race) {
      // Prototipo da gara: doppie alette aerodinamiche, banda del colore della squadra, niente specchietti
      for (const k of [0, 1]) add(new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.012, 0.11), accent), sx * 0.26, 0.82 + k * 0.07, 0.5 - k * 0.04, 0, 0, sx * (0.2 + k * 0.1));
      add(new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.08, 0.72), accent), sx * 0.2, 0.7, 0.18, 0, sx * 0.08, sx * -0.1);
    } else {
      add(new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.05, 0.02), black), sx * 0.24, 0.96, 0.43); // specchietti
    }
  }
  add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.62), carbon), 0, 0.36, 0.05);
  const tank = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.26, 6, 12), paint), 0, 0.9, 0.12, Math.PI / 2 - 0.25, 0, 0);
  tank.scale.set(1, 1, 0.85);
  group.userData.tank = tank; // con i semimanubri bassi la multa si lascia qui (slip.js)
  add(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.36), black), 0, 0.87, -0.28, 0.1, 0, 0);
  add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.13, 0.55), paint), 0, 0.96, -0.62, -0.32, 0, 0);
  add(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.32, 0.42), std(0x2a2c30, { metalness: 0.7, roughness: 0.35 })), 0, 0.5, 0.05);
  // Fari: due proiettori nel cupolino; fanale e targa
  for (const sx of [-1, 1]) add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.035, 0.03), headMat), sx * 0.07, 0.79, 0.8, 0.25, 0, 0);
  add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.035, 0.03), tailMat), 0, 1.0, -0.9, -0.3, 0, 0);
  if (!race) {
    const P = new DetailBatch(), mount = plateMount(P, black, plate, { x: 0, y: 0.7, z: -1.0, rx: 0.3, ry: Math.PI }, [0, 0.88, -0.84]);
    hangPlate(P.build(group), black, mount);
  }
  // Scarico: laterale e massiccio sulla H2R, corto sotto il codone sulla 1000, in titanio sul prototipo
  if (hyper) add(new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.55, 16), chrome), 0.2, 0.52, -0.42, Math.PI / 2 - 0.35, 0, 0);
  else if (race) add(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.42, 14), std(0x8a8f96, { metalness: 0.9, roughness: 0.3 })), 0.12, 0.62, -0.72, Math.PI / 2 - 0.35, 0, 0);
  else add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.35, 14), black), 0.16, 0.42, -0.5, Math.PI / 2 - 0.15, 0, 0);
  // Numero di gara: tabella ovale sul cupolino e sui fianchi del codone
  if (race && race.number != null) {
    const front = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.08), new THREE.MeshStandardMaterial({ map: raceNumberTexture(race.number, '#111111', '#f4f4f0'), transparent: true, roughness: 0.45 }));
    front.position.set(0, 0.87, 0.805);
    front.rotation.x = -0.55;
    front.userData.noShadow = true;
    parts.push(front);
    for (const sx of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.11), new THREE.MeshStandardMaterial({ map: raceNumberTexture(race.number), transparent: true, roughness: 0.45, depthWrite: false }));
      side.position.set(sx * 0.103, 0.97, -0.6);
      side.rotation.set(0, sx * Math.PI / 2, -0.32 * sx);
      side.userData.noShadow = true;
      parts.push(side);
    }
  }
  parts.forEach((m) => { m.castShadow = !m.userData.noShadow; group.add(m); });
  // Telaio a traliccio (verde Kawasaki sulla H2R) e forcellone
  for (const sx of [-1, 1]) {
    tube(group, new THREE.Vector3(sx * 0.15, 0.82, 0.42), new THREE.Vector3(sx * 0.16, 0.5, -0.18), 0.018, frameMat);
    tube(group, new THREE.Vector3(sx * 0.15, 0.82, 0.42), new THREE.Vector3(sx * 0.17, 0.82, -0.15), 0.016, frameMat);
    tube(group, new THREE.Vector3(sx * 0.17, 0.82, -0.15), new THREE.Vector3(sx * 0.16, 0.5, -0.18), 0.014, frameMat);
    tube(group, new THREE.Vector3(sx * 0.12, 0.45, -0.12), new THREE.Vector3(sx * 0.1, r, -s.wheelBase / 2), 0.026, hyper ? carbon : black);
  }
  // Sterzo: steli della forcella dorati, semimanubri e dischi freno (girano con il manubrio)
  const fork = new THREE.Group();
  fHolder.add(fork);
  for (const sx of [-1, 1]) {
    tube(fork, new THREE.Vector3(sx * 0.08, 0, 0), new THREE.Vector3(sx * 0.08, 0.55, -0.2), 0.024, gold);
    tube(fork, new THREE.Vector3(sx * 0.08, 0.53, -0.21), new THREE.Vector3(sx * 0.24, 0.5, -0.3), 0.014, black);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.008, 26), chrome);
    disc.rotation.z = Math.PI / 2;
    disc.position.x = sx * 0.075;
    fHolder.add(disc);
  }
  barGrips(group, fork, 0.205, 0.5065, -0.2805, 0.0155, { tilt: [-0.16, 0.03, 0.09], out: 0.42 });
}

/**
 * Costruisce il modello 3D.
 * Ritorna { group, wheels: [{ node, front }], steerNodes: [], lights: { head, tail }, crank, cockpit, driver, shell, layout, rig }
 * (auto: shell = scocca e interni, layout = misure di carbody.js, rig = volante, leva, pedali e sedile)
 */
/** Scatola allineata al segmento a→b (sezione w × d): batterie, telai, portapacchi. */
function alignedBox(parent, a, b, w, d, material) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, dir.length(), d), material);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  parent.add(m);
  return m;
}

/** Ruota piena da monopattino: gomma compatta e cerchio a disco (il mozzo motore è più grosso). */
function smallWheel(r, width, hubR = 0.45) {
  const g = new THREE.Group();
  const tireGeo = new THREE.CylinderGeometry(r, r, width, 20);
  tireGeo.rotateZ(Math.PI / 2);
  g.add(new THREE.Mesh(tireGeo, std(0x161616, { roughness: 0.85 })));
  const rimMat = std(0xb9bec4, { metalness: 0.85, roughness: 0.3 });
  rimMat.userData.rim = true;
  const rimGeo = new THREE.CylinderGeometry(r * hubR + 0.012, r * hubR + 0.012, width + 0.012, 16);
  rimGeo.rotateZ(Math.PI / 2);
  g.add(new THREE.Mesh(rimGeo, rimMat));
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

/**
 * Monopattino (classico a spinta o elettrico): pedana bassa, piantone alto con manubrio a T che gira con la ruota,
 * parafango posteriore con freno a pedale; l'elettrico ha batteria nella pedana, motore nel mozzo, display e fari.
 */
function buildKickScooter(group, s, paint, black, chrome, headMat, tailMat, wheels, steerNodes, electric) {
  const r = s.wheelR;
  const half = s.wheelBase / 2;
  const fw = smallWheel(r, 0.05, electric ? 0.72 : 0.45);
  const rw = smallWheel(r, 0.05);
  const fHolder = new THREE.Group();
  fHolder.position.set(0, r, half);
  fHolder.add(fw);
  rw.position.set(0, r, -half);
  group.add(fHolder, rw);
  wheels.push({ node: fw, front: true }, { node: rw, front: false });
  steerNodes.push(fHolder);
  const deckTop = s.deckY;
  const deckH = electric ? 0.075 : 0.045;
  // Pedana (nell'elettrico contiene la batteria) con il grip antiscivolo
  const deck = new THREE.Mesh(new THREE.BoxGeometry(electric ? 0.17 : 0.15, deckH, 0.64), paint);
  deck.position.set(0, deckTop - deckH / 2, -0.06);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(electric ? 0.15 : 0.13, 0.006, 0.58), std(0x1b1b1d, { roughness: 0.95 }));
  grip.position.set(0, deckTop + 0.003, -0.06);
  group.add(deck, grip);
  // Collo che sale dalla pedana alla forcella e parafango posteriore (freno a pedale)
  alignedBox(group, new THREE.Vector3(0, deckTop - 0.02, 0.24), new THREE.Vector3(0, r + 0.1, half - 0.05), 0.07, 0.06, paint);
  const fender = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.012, 0.2), black);
  fender.position.set(0, r + 0.075, -half + 0.01);
  fender.rotation.x = 0.12;
  group.add(fender);
  for (const sx of [-1, 1]) tube(group, new THREE.Vector3(sx * 0.03, deckTop - 0.03, -0.36), new THREE.Vector3(sx * 0.03, r, -half), 0.008, black);
  // Piantone che gira con la ruota anteriore, manubrio a T con manopole (a circa 1,1 m da terra, come quelli veri)
  const by = 0.99, bz = -0.13;
  const col = new THREE.Group();
  fHolder.add(col);
  for (const sx of [-1, 1]) tube(col, new THREE.Vector3(sx * 0.035, 0, 0), new THREE.Vector3(sx * 0.02, 0.18, -0.03), 0.01, chrome);
  tube(col, new THREE.Vector3(0, 0.14, -0.025), new THREE.Vector3(0, by, bz), 0.019, electric ? black : chrome);
  tube(col, new THREE.Vector3(-0.23, by, bz), new THREE.Vector3(0.23, by, bz), 0.012, black);
  for (const sx of [-1, 1]) {
    const gripM = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.1, 10), black);
    gripM.rotation.z = Math.PI / 2;
    gripM.position.set(sx * 0.2, by, bz);
    col.add(gripM);
  }
  barGrips(group, col, 0.2, by, bz, 0.018, { out: 0.15 });
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), chrome);
  bell.position.set(-0.11, by + 0.02, bz);
  col.add(bell);
  // Fanalino sul piantone e catarifrangente/luce posteriore sul parafango
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(electric ? 0.03 : 0.022, electric ? 0.03 : 0.022, 0.04, 12), headMat);
  lamp.rotation.x = Math.PI / 2;
  lamp.position.set(0, electric ? 0.6 : 0.5, -0.06);
  col.add(lamp);
  const tl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.025, 0.02), tailMat);
  tl.position.set(0, r + 0.08, -half - 0.09);
  group.add(tl);
  if (electric) {
    // Display al centro del manubrio, motore nel mozzo, cavalletto laterale
    const disp = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.02, 0.05), std(0x0b0d10, { roughness: 0.2, metalness: 0.4 }));
    disp.position.set(0, by + 0.015, bz + 0.01);
    col.add(disp);
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.16), black);
    stand.position.set(0.09, 0.05, -0.12);
    stand.rotation.set(0.2, 0, 0.6);
    group.add(stand);
  }
}

/**
 * Quad 125cc: telaio basso a quattro ruote larghe, parafanghi in tinta, portapacchi, sella a cavalcioni,
 * manubrio largo che gira con le ruote anteriori, doppio faro, frecce e marmitta laterale.
 */
function buildQuad(group, s, paint, black, chrome, headMat, tailMat, wheels, steerNodes, plate = 'moto') {
  const r = s.wheelR;
  const hx = s.track / 2, hz = s.wheelBase / 2;
  for (const [sx, sz, isFront] of [[1, hz, true], [-1, hz, true], [1, -hz, false], [-1, -hz, false]]) {
    const holder = new THREE.Group();
    holder.position.set(sx * hx, r, sz);
    const w = wheel(r, 0.21, 'quad');
    holder.add(w);
    group.add(holder);
    wheels.push({ node: w, front: isFront });
    if (isFront) steerNodes.push(holder);
  }
  const dark = std(0x2a2c30, { metalness: 0.65, roughness: 0.4 });
  const D = new DetailBatch();
  // Telaio e motore
  D.add(dark, new THREE.BoxGeometry(0.46, 0.12, 1.34), 0, 0.34, 0);
  D.add(dark, new THREE.BoxGeometry(0.36, 0.3, 0.44), 0, 0.5, 0.02);
  // Pedane, paraurti anteriore e portapacchi
  for (const sx of [-1, 1]) {
    D.add(black, new THREE.BoxGeometry(0.2, 0.03, 0.5), sx * 0.3, 0.34, -0.02);
    D.add(black, new THREE.BoxGeometry(0.025, 0.025, 0.42), sx * 0.26, 0.86, 0.66);
    D.add(black, new THREE.BoxGeometry(0.025, 0.025, 0.44), sx * 0.26, 0.82, -0.66);
  }
  D.add(black, new THREE.BoxGeometry(0.56, 0.04, 0.04), 0, 0.46, 0.97);
  D.add(black, new THREE.BoxGeometry(0.04, 0.2, 0.04), 0.2, 0.38, 0.95);
  D.add(black, new THREE.BoxGeometry(0.04, 0.2, 0.04), -0.2, 0.38, 0.95);
  for (const z of [0.5, 0.66, 0.82]) D.add(black, new THREE.BoxGeometry(0.54, 0.02, 0.02), 0, 0.87, z);
  for (const z of [-0.5, -0.66, -0.82]) D.add(black, new THREE.BoxGeometry(0.54, 0.02, 0.02), 0, 0.83, z);
  // Targa posteriore
  const mount = plateMount(D, black, plate, { x: 0, y: 0.49, z: -0.95, rx: 0.1, ry: Math.PI }, [0, 0.56, -0.8]);
  hangPlate(D.build(group), black, mount);
  // Carrozzeria in tinta: parafanghi sulle quattro ruote, musetto e codino, serbatoio
  const body = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 0.6), paint);
      f.position.set(sx * hx, r + 0.33, sz * hz);
      f.rotation.x = sz * 0.1;
      const lip = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 0.05), paint);
      lip.position.set(sx * hx, r + 0.26, sz * (hz + 0.31));
      body.push(f, lip);
    }
  }
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.16, 0.36), paint);
  nose.position.set(0, 0.68, 0.66);
  const tailB = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.13, 0.46), paint);
  tailB.position.set(0, 0.66, -0.66);
  const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.22, 6, 12), paint);
  tank.rotation.x = Math.PI / 2 - 0.12;
  tank.scale.set(1.15, 1, 0.75);
  tank.position.set(0, 0.78, 0.2);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.62), black);
  seat.position.set(0, 0.815, -0.22);
  body.push(nose, tailB, tank, seat);
  for (const m of body) { m.castShadow = true; group.add(m); }
  // Manubrio largo (gira con le ruote anteriori)
  const bar = new THREE.Group();
  bar.position.set(0, 0.62, 0.34);
  group.add(bar);
  steerNodes.push(bar);
  tube(bar, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.33, -0.06), 0.022, black);
  tube(bar, new THREE.Vector3(-0.38, 0.36, -0.1), new THREE.Vector3(0.38, 0.36, -0.1), 0.014, black);
  for (const sx of [-1, 1]) {
    const gripM = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.11, 10), black);
    gripM.rotation.z = Math.PI / 2;
    gripM.position.set(sx * 0.34, 0.36, -0.1);
    bar.add(gripM);
  }
  barGrips(group, bar, 0.34, 0.36, -0.1, 0.02);
  const dash = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.08), std(0x0b0d10, { roughness: 0.25, metalness: 0.4 }));
  dash.position.set(0, 0.38, -0.06);
  bar.add(dash);
  // Fari, fanale, frecce (una per lato: sinistra = +x), marmitta a destra
  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.07, 0.03), headMat);
    hl.position.set(sx * 0.15, 0.7, 0.85);
    group.add(hl);
  }
  const tl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.03), tailMat);
  tl.position.set(0, 0.66, -0.9);
  group.add(tl);
  const L = blinkMaterial(), R = blinkMaterial();
  for (const [sx, m] of [[1, L], [-1, R]]) {
    for (const [y, z] of [[0.7, 0.85], [0.66, -0.9]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.035, 0.03), m);
      b.position.set(sx * 0.27, y, z);
      group.add(b);
    }
  }
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.4, 12), chrome);
  pipe.rotation.x = Math.PI / 2 - 0.12;
  pipe.position.set(-0.2, 0.48, -0.6);
  group.add(pipe);
  return { L, R };
}

/** Il portatarga sta nella minuteria nera appena unita: la targa si aggancia a quella mesh (plateart.js). */
function hangPlate(meshes, mat, mount) {
  meshes.find((m) => m.material === mat).userData.plateMounts = [mount];
}

/** Frecce di moto, Vespe e motorini: accanto ai fari (cupolino o manubrio, girano con lo sterzo) e al fanale. */
function addRideBlinkers(group, headMat, tailMat) {
  const L = blinkMaterial(), R = blinkMaterial();
  const geo = new THREE.BoxGeometry(0.05, 0.035, 0.045);
  const place = (mat, gap) => {
    let parent = null;
    const bb = new THREE.Box3();
    group.traverse((o) => {
      if (!o.isMesh || o.material !== mat || (parent && o.parent !== parent)) return;
      parent = o.parent;
      o.updateMatrix();
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      bb.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrix));
    });
    if (!parent) return;
    const c = bb.getCenter(new THREE.Vector3());
    const hw = Math.max(0.04, (bb.max.x - bb.min.x) / 2);
    for (const [sx, m] of [[1, L], [-1, R]]) {
      const lamp = new THREE.Mesh(geo, m);
      lamp.position.set(c.x + sx * (hw + gap), c.y, c.z);
      lamp.castShadow = true;
      parent.add(lamp);
    }
  };
  place(headMat, 0.08);
  place(tailMat, 0.07);
  return { L, R };
}

/** Colore della vernice: le tinte chiare restano sotto la soglia del bloom anche in pieno sole. */
export function paintTone(color, out = new THREE.Color(), max = 0.5) {
  out.set(color);
  const lum = out.r * 0.2126 + out.g * 0.7152 + out.b * 0.0722;
  return lum > max ? out.multiplyScalar(max / lum) : out;
}

export function buildVehicleMesh(kind, color, style = null, extra = {}) {
  const s = extra.spec || SPECS[kind];
  const group = new THREE.Group();
  const wheels = [];
  const steerNodes = [];
  let crank = null;
  let cockpit = null;
  let driver = null;
  let shell = null, layout = null, rig = null, blink = null;
  const plate = extra.plate || 'moto'; // formato del portatarga delle due ruote (i ciclomotori ce l'hanno più piccolo)
  // Vernice a due strati: base metallizzata + trasparente lucido (clearcoat) che riflette cielo e città
  const paint = new THREE.MeshPhysicalMaterial({ color: paintTone(color), metalness: 0.45, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.25 });
  const black = std(0x16171a, { roughness: 0.5 });
  const chrome = std(0xd0d4d8, { metalness: 0.95, roughness: 0.2 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x141d28, metalness: 0, roughness: 0.02, ior: 1.5, clearcoat: 1, clearcoatRoughness: 0, envMapIntensity: 1.6, transparent: true, opacity: 0.86 });
  paint.userData.paint = true; // tuning: colore della carrozzeria
  glass.userData.glass = true; // tuning: vetri oscurati
  // Fari e fanali: sempre visibili (lente bianca / rossa); si "accendono" alzando l'emissione (vedi Vehicle.setLights)
  const headMat = new THREE.MeshStandardMaterial({ color: 0xeef2f6, emissive: 0xfff2d6, emissiveIntensity: 0.05, roughness: 0.08, metalness: 0.2 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x5a0606, emissive: 0xff1a1a, emissiveIntensity: 0.06, roughness: 0.15 });

  if (!s.ride && style === 'formula') {
    ({ cockpit, driver } = buildFormulaCar(group, s, paint, black, tailMat, wheels, steerNodes, extra));
  } else if (!s.ride) {
    // Scocca a pannelli con passaruota, interni e abitacolo (carbody.js); le ruote restano fuori dalla scocca
    const body = buildCarBody(group, kind, s, { paint, black, chrome, glass, headMat, tailMat });
    ({ cockpit, shell, layout, rig, blink } = body);
    const wb = layout.wb;
    for (const [sx, sz, isFront] of [[-1, wb, true], [1, wb, true], [-1, -wb, false], [1, -wb, false]]) {
      const holder = new THREE.Group();
      holder.position.set(sx * (s.wid / 2 - 0.13), s.wheelR, sz);
      const w = wheel(s.wheelR, 0.24, kind);
      holder.add(w);
      group.add(holder);
      wheels.push({ node: w, front: isFront });
      if (isFront) steerNodes.push(holder);
    }
  } else if (kind === 'moto' && (style === 'sport' || style === 'hyper' || style === 'motogp')) {
    buildSportBike(group, s, paint, black, chrome, headMat, tailMat, wheels, steerNodes, style === 'hyper', style === 'motogp' ? extra : null, plate);
  } else if (kind === 'moto') {
    const r = s.wheelR;
    const fw = twoWheel(r, 0.065);
    const rw = twoWheel(r, 0.075);
    const fHolder = new THREE.Group();
    fHolder.position.set(0, r, s.wheelBase / 2);
    fHolder.add(fw);
    rw.position.set(0, r, -s.wheelBase / 2);
    group.add(fHolder, rw);
    wheels.push({ node: fw, front: true }, { node: rw, front: false });
    steerNodes.push(fHolder);
    const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.3, 6, 12), paint);
    tank.rotation.x = Math.PI / 2 - 0.15;
    tank.scale.set(1, 1, 0.85);
    tank.position.set(0, 0.86, 0.22);
    tank.castShadow = true;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.09, 0.62), black);
    seat.position.set(0, 0.82, -0.3);
    seat.rotation.x = 0.08;
    const engine = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, 0.4), std(0x3a3d42, { metalness: 0.7, roughness: 0.35 }));
    engine.position.set(0, 0.48, 0.05);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.4), paint);
    tail.position.set(0, 0.86, -0.7);
    tail.rotation.x = -0.25;
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.6, 12), chrome);
    exhaust.rotation.x = Math.PI / 2 - 0.2;
    exhaust.position.set(0.18, 0.42, -0.45);
    group.add(tank, seat, engine, tail, exhaust);
    const fork = new THREE.Group();
    fHolder.add(fork);
    for (const sx of [-0.08, 0.08]) tube(fork, new THREE.Vector3(sx, 0, 0), new THREE.Vector3(sx, 0.62, -0.22), 0.022, chrome);
    tube(fork, new THREE.Vector3(-0.32, 0.72, -0.27), new THREE.Vector3(0.32, 0.72, -0.27), 0.016, black);
    barGrips(group, fork, 0.272, 0.72, -0.27, 0.0165);
    const light = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 16), headMat);
    light.rotation.x = Math.PI / 2;
    light.position.set(0, 0.55, -0.1);
    fork.add(light);
    lampCup(fork, 0.0835, 0.06, black, 0, 0.55, -0.1);
    tube(group, new THREE.Vector3(0, 0.75, 0.45), new THREE.Vector3(0, r, -s.wheelBase / 2), 0.035, black);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.03), tailMat);
    tl.position.set(0, 0.84, -0.92);
    group.add(tl);
    // Dettagli: radiatore, pedane, catena, forcellone, targa, specchietti e dischi freno
    const D = new DetailBatch();
    D.add(std(0x1c1d20, { metalness: 0.5, roughness: 0.45 }), new THREE.BoxGeometry(0.34, 0.26, 0.05), 0, 0.62, 0.36, -0.2, 0, 0);
    for (const sx of [-1, 1]) {
      D.add(black, new THREE.BoxGeometry(0.12, 0.025, 0.04), sx * 0.2, 0.36, -0.2);
      D.add(black, new THREE.BoxGeometry(0.03, 0.05, 0.75), sx * 0.11, r + 0.02, -0.36, 0.08, 0, 0);
    }
    D.add(std(0x2b2b2e, { metalness: 0.7, roughness: 0.4 }), new THREE.BoxGeometry(0.02, 0.05, 0.8), 0.15, r + 0.04, -0.34);
    const mount = plateMount(D, black, plate, { x: 0, y: 0.68, z: -0.99, rx: 0.28, ry: Math.PI }, [0, 0.78, -0.8]);
    hangPlate(D.build(group), black, mount);
    for (const sx of [-1, 1]) {
      tube(fork, new THREE.Vector3(sx * 0.3, 0.73, -0.27), new THREE.Vector3(sx * 0.33, 0.9, -0.3), 0.007, black);
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.02), black);
      mirror.position.set(sx * 0.34, 0.92, -0.31);
      fork.add(mirror);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.008, 24), chrome);
      disc.rotation.z = Math.PI / 2;
      disc.position.x = sx * 0.075;
      fHolder.add(disc);
    }
  } else if (kind === 'kick') {
    buildKickScooter(group, s, paint, black, chrome, headMat, tailMat, wheels, steerNodes, !!extra.electric);
  } else if (kind === 'quad') {
    blink = buildQuad(group, s, paint, black, chrome, headMat, tailMat, wheels, steerNodes, plate);
  } else if (kind === 'scooter' && style === 'vespa') {
    buildVespa(group, s, paint, black, chrome, headMat, tailMat, wheels, steerNodes, plate);
  } else if (kind === 'scooter') {
    const r = s.wheelR;
    const fw = twoWheel(r, 0.07);
    const rw = twoWheel(r, 0.08);
    const fHolder = new THREE.Group();
    fHolder.position.set(0, r, s.wheelBase / 2);
    fHolder.add(fw);
    rw.position.set(0, r, -s.wheelBase / 2);
    group.add(fHolder, rw);
    wheels.push({ node: fw, front: true }, { node: rw, front: false });
    steerNodes.push(fHolder);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.6), paint);
    floor.position.set(0, 0.32, 0.05);
    const shield = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.62, 0.1), paint);
    shield.position.set(0, 0.68, 0.42);
    shield.rotation.x = -0.25;
    const rearBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.42, 6, 12), paint);
    rearBody.rotation.x = Math.PI / 2;
    rearBody.scale.set(1, 1, 0.8);
    rearBody.position.set(0, 0.55, -0.42);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.09, 0.6), black);
    seat.position.set(0, 0.76, -0.32);
    [floor, shield, rearBody, seat].forEach((m) => { m.castShadow = true; group.add(m); });
    const col = new THREE.Group();
    fHolder.add(col);
    tube(col, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.75, -0.12), 0.03, black);
    tube(col, new THREE.Vector3(-0.3, 0.8, -0.14), new THREE.Vector3(0.3, 0.8, -0.14), 0.016, black);
    barGrips(group, col, 0.252, 0.8, -0.14, 0.0165);
    const light = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.04), headMat);
    light.position.set(0, 0.72, -0.08);
    col.add(light);
    const cup = new THREE.Mesh(new THREE.BoxGeometry(0.174, 0.094, 0.05), black);
    cup.position.set(0, 0.72, -0.093);
    col.add(cup);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.03), tailMat);
    tl.position.set(0, 0.6, -0.86);
    group.add(tl);
    // Specchietti sul manubrio, marmitta, targa e bauletto sotto sella
    for (const sx of [-1, 1]) {
      tube(col, new THREE.Vector3(sx * 0.26, 0.8, -0.14), new THREE.Vector3(sx * 0.3, 0.98, -0.16), 0.007, black);
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.055, 0.02), black);
      mirror.position.set(sx * 0.31, 1.0, -0.16);
      col.add(mirror);
    }
    const D = new DetailBatch();
    D.add(chrome, new THREE.CylinderGeometry(0.04, 0.05, 0.42, 12), 0.17, 0.3, -0.5, Math.PI / 2 - 0.1, 0, 0);
    const mount = plateMount(D, black, plate, { x: 0, y: 0.485, z: -0.93, rx: 0.15, ry: Math.PI }, [0, 0.55, -0.76]);
    D.add(black, new THREE.BoxGeometry(0.3, 0.025, 0.5), 0, 0.71, -0.32);
    hangPlate(D.build(group), black, mount);
  } else {
    // bicicletta
    const r = s.wheelR;
    const fw = twoWheel(r, 0.022);
    const rw = twoWheel(r, 0.022);
    const fHolder = new THREE.Group();
    fHolder.position.set(0, r, s.wheelBase / 2);
    fHolder.add(fw);
    rw.position.set(0, r, -s.wheelBase / 2);
    group.add(fHolder, rw);
    wheels.push({ node: fw, front: true }, { node: rw, front: false });
    steerNodes.push(fHolder);
    const frame = new THREE.MeshPhysicalMaterial({ color, metalness: 0.6, roughness: 0.3, clearcoat: 1 });
    frame.userData.paint = true;
    const bb = new THREE.Vector3(0, r, 0.0);
    const seatTop = new THREE.Vector3(0, 0.88, -0.22);
    const head = new THREE.Vector3(0, 0.86, 0.38);
    const rearAx = new THREE.Vector3(0, r, -s.wheelBase / 2);
    tube(group, bb, seatTop, 0.02, frame);
    tube(group, bb, head, 0.022, frame);
    tube(group, seatTop, head, 0.02, frame);
    tube(group, bb, rearAx, 0.014, frame);
    tube(group, seatTop, rearAx, 0.014, frame);
    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.05, 0.25), black);
    saddle.position.set(0, 0.93, -0.24);
    group.add(saddle);
    const fork = new THREE.Group();
    fHolder.add(fork);
    tube(fork, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.6, -0.12), 0.016, chrome);
    tube(fork, new THREE.Vector3(-0.28, 0.66, -0.15), new THREE.Vector3(0.28, 0.66, -0.15), 0.014, black);
    barGrips(group, fork, 0.235, 0.66, -0.15, 0.0145, { out: 0.2 });
    // Guarnitura che gira con la pedalata: corona, pedivelle opposte e pedali
    crank = new THREE.Group();
    crank.position.copy(bb);
    const ringGear = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.02, 16), chrome);
    ringGear.rotation.z = Math.PI / 2;
    ringGear.position.x = 0.04;
    crank.add(ringGear);
    for (const side of [1, -1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.17, 0.03), chrome);
      arm.position.set(side * 0.07, -side * 0.085, 0);
      const pedal = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 0.06), black);
      pedal.position.set(side * 0.12, -side * 0.17, 0);
      crank.add(arm, pedal);
    }
    group.add(crank);
    // Fanalino anteriore sul manubrio e catarifrangente/luce posteriore sotto la sella
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.05, 12), headMat);
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(0, 0.6, -0.05);
    fork.add(lamp);
    lampCup(fork, 0.0375, 0.05, black, 0, 0.6, -0.05);
    const rear = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.02), tailMat);
    rear.position.set(0, 0.8, -0.38);
    group.add(rear);
    // Parafanghi, catena e campanello
    const D = new DetailBatch();
    D.add(black, new THREE.TorusGeometry(r + 0.04, 0.012, 4, 16, Math.PI * 0.55), 0, r, -s.wheelBase / 2, 0, Math.PI / 2, Math.PI * 0.25);
    D.add(std(0x3a3c40, { metalness: 0.7, roughness: 0.4 }), new THREE.BoxGeometry(0.012, 0.03, s.wheelBase / 2), 0.05, r, -s.wheelBase / 4);
    D.build(group);
    const fender = new THREE.Mesh(new THREE.TorusGeometry(r + 0.04, 0.012, 4, 16, Math.PI * 0.5), black);
    fender.rotation.set(0, Math.PI / 2, Math.PI * 0.3);
    fHolder.add(fender);
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), chrome);
    bell.position.set(-0.2, 0.68, -0.15);
    fork.add(bell);
    if (style === 'ebike') {
      // Bici elettrica: batteria sul tubo obliquo, motore nel mozzo posteriore, display e faro più grande
      const batt = std(0x1c1e22, { metalness: 0.35, roughness: 0.4 });
      alignedBox(group, new THREE.Vector3(0, r + 0.12, 0.07), new THREE.Vector3(0, 0.74, 0.31), 0.075, 0.085, batt).castShadow = true;
      const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.07, 18), std(0x2b2d31, { metalness: 0.7, roughness: 0.35 }));
      motor.rotation.z = Math.PI / 2;
      rw.add(motor);
      const disp = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.015, 0.04), std(0x0b0d10, { roughness: 0.2, metalness: 0.4 }));
      disp.position.set(0.07, 0.675, -0.15);
      fork.add(disp);
      lamp.scale.set(1.4, 1, 1.4);
    }
  }
  // Frecce di moto, Vespe e motorini (non sui prototipi da gara; bici e monopattini si segnalano con il braccio)
  if (!blink && (kind === 'moto' || kind === 'scooter') && style !== 'motogp') blink = addRideBlinkers(group, headMat, tailMat);
  // Interni delle auto (noDeform): ricevono ombre ma non ne proiettano
  group.traverse((o) => { if (o.isMesh) { o.castShadow = !o.userData.noShadow && !o.userData.noDeform; o.receiveShadow = true; } });
  if (cockpit && !cockpit.group.parent) group.add(cockpit.group);
  return { group, wheels, steerNodes, lights: { head: headMat, tail: tailMat }, crank, cockpit, driver, shell, layout, rig, blink };
}

/**
 * Mesh di un modello (esposizione nei concessionari, mezzi istanziati): stessa carrozzeria dei mezzi veri, senza fisica.
 * plates = false: portatarga vuoto, come un mezzo ancora da immatricolare.
 */
export function buildModelMesh(model, color, { plates = true, flat = false } = {}) {
  const def = VEHICLE_MODELS[model] || VEHICLE_MODELS.berlina;
  const spec = { ...SPECS[def.kind], ...(def.spec || {}) };
  // Carrozzeria da file (models.js): la stessa dei veicoli veri. flat = a tinte piatte, per i mezzi istanziati
  const glb = models.createVehicle(model, def.kind, spec, color ?? def.colors[0], { flat });
  if (glb && glb.mixer) models.releaseMixer(glb.mixer);
  if (glb && glb.replacesWheels) {
    for (const m of glb.paintMats) paintTone(color ?? def.colors[0], m.color);
    return { group: glb.root, wheels: glb.wheels, steerNodes: glb.steerNodes, lights: glb.lights, blink: glb.blink, layout: null };
  }
  const built = buildVehicleMesh(def.kind, color ?? def.colors[0], def.style || null, { spec, electric: !!def.electric, plate: plateStyle(model) });
  if (plates) plainPlates(built.group);
  return built;
}

let UID = 1;

export class Vehicle {
  /**
   * @param {{ model: string, color?: number, x: number, z: number, heading?: number, owner?: 'player'|'npc'|'stolen', uid?: string }} o
   */
  constructor(scene, physics, o) {
    this.scene = scene;
    this.physics = physics;
    this.model = o.model;
    const def = VEHICLE_MODELS[o.model] || VEHICLE_MODELS.berlina;
    this.name = def.name;
    this.kind = def.kind;
    // Copia per veicolo (con le eventuali caratteristiche del modello, es. Vespa 50): il tuning modifica solo questo mezzo
    this.def = def;
    this.baseSpec = { ...SPECS[this.kind], ...(def.spec || {}) };
    this.spec = { ...this.baseSpec };
    this.color = o.color ?? def.colors[0];
    this.owner = o.owner || 'npc';
    this.uid = o.uid || `v${Date.now().toString(36)}${(UID++).toString(36)}`;
    if (!Number.isFinite(o.odo)) {
      let hsh = 2166136261;
      for (let i = 0; i < this.uid.length; i++) hsh = Math.imul(hsh ^ this.uid.charCodeAt(i), 16777619);
      const u = (hsh >>> 0) / 4294967296;
      this.odoStart = this.owner === 'player' ? u * 12000 : 2e7 + u * 1.6e8;
    }
    // Città in cui si trova il mezzo (viaggi in treno) e noleggio ({ day, price, desk }) per i mezzi presi in affitto
    this.city = o.city || null;
    this.rental = o.rental ? { ...o.rental } : null;
    // Mezzi da gara (monoposto F1, prototipo MotoGP): colore secondario della squadra e numero di gara
    this.accent = o.accent ?? null;
    this.number = o.number ?? null;
    this.race = def.style === 'formula' || def.style === 'motogp';
    const built = buildVehicleMesh(this.kind, this.color, def.style || null, { spec: this.baseSpec, accent: o.accent, number: o.number, helmet: o.helmet, electric: !!def.electric, plate: plateStyle(this.model) });
    this.mesh = built.group;
    this.driverDummy = built.driver || null;
    this.wheels = built.wheels;
    this.steerNodes = built.steerNodes;
    this.lightMats = built.lights;
    // Frecce: materiali ambra per lato (auto, moto, motorini, quad); bici e monopattini segnalano con il braccio
    this.blinkMats = built.blink || null;
    this.indicator = 0; // 0 spente, −1 sinistra, 1 destra, 2 quattro frecce
    this.blinkT = 0;
    this.blinkLit = false;
    this.blinkFlips = 0;
    // Monopattino a spinta: fase della spinta con il piede (anche per l'animazione del pilota)
    this.kickPhase = 0;
    this.kicking = false;
    this.crank = built.crank;
    this.cockpit = built.cockpit;
    // Auto: scocca sospesa (beccheggio, rollio, assetto), misure dell'abitacolo e comandi animati
    this.shell = built.shell || null;
    this.layout = built.layout || null;
    this.carRig = built.rig || null;
    // Impugnature per le mani di chi guida (gripNode): manopole del manubrio oppure volante, pomello e freno a mano
    this.grips = built.rig ? built.rig.grips : built.group.userData.grips || null;
    this.suspPitch = 0;
    this.suspRoll = 0;
    // Pedali (0..1) e cambiata manuale: li seguono la pedaliera e i piedi del conducente
    this.pedalIn = { gas: false, brake: false };
    this.pGas = 0;
    this.pBrake = 0;
    this.pFoot = 0;
    this.pClutch = 0;
    this.shiftT = 0;
    this.shiftW = 0;
    this.leverLabel = 'P'; // posizione della leva (P/R/N/D o marcia) per il quadro strumenti
    this.speedUnit = 'kmh';
    this._knob = new THREE.Vector3();
    this._hbGrip = new THREE.Vector3();
    // Contachilometri (m): salvato con il mezzo; i mezzi nuovi hanno pochi km, gli altri un chilometraggio
    // ricavato dall'identificativo (sempre lo stesso, nessuna estrazione dal generatore della città)
    this.odo = Number.isFinite(o.odo) ? Math.max(0, o.odo) : null;
    this.lightLevel = -1;
    this.pedalPhase = 0;
    this.stoppie = 0;
    this.wheelieVel = 0;
    this.stoppieVel = 0;
    this.crash = null; // 'wheelie' | 'stoppie' quando il mezzo si ribalta
    this.fallen = false; // moto/motorino a terra dopo una caduta
    if (this.odo === null) this.odo = this.odoStart || 0;
    this.setLights(0, false);
    // Modello .glb opzionale (assets/models/manifest.json): sostituisce la carrozzeria procedurale
    this.glb = this.race ? null : models.createVehicle(this.model, this.kind, this.spec, this.color);
    if (this.glb) {
      const keep = this.glb.replacesWheels ? [] : [...this.wheels.map((w) => w.node), ...this.steerNodes];
      for (const child of [...this.mesh.children]) {
        if (keep.some((n) => n === child || isDescendant(n, child))) continue;
        this.mesh.remove(child);
        disposeObject3D(child);
      }
      this.mesh.add(this.glb.root);
      this.grips = null; // le misure del file non sono quelle del modello procedurale
      // La carrozzeria del file sostituisce scocca e interni procedurali (niente abitacolo in prima persona)
      if (this.shell && !this.shell.parent) {
        this.shell = null;
        this.carRig = null;
        this.cockpit = null;
      }
      if (this.glb.replacesWheels) {
        this.wheels = this.glb.wheels;
        this.steerNodes = this.glb.steerNodes;
      }
      // Fari, stop e frecce del file, se il manifest li indica
      if (this.glb.lights.head && this.glb.lights.tail) this.lightMats = this.glb.lights;
      if (this.glb.blink) this.blinkMats = this.glb.blink;
      this.lightLevel = -1;
      this.setLights(0, false);
    }
    // Targa: testo dall'identificativo (bici, monopattini e mezzi da gara non ne hanno). plated = montata: quella che
    // leggono agenti, semafori e autovelox. Le pattuglie portano le loro (policecar.js)
    this.plateText = this.race ? '' : o.plate ?? plateFor(this.model, this.uid);
    this.plated = !!this.plateText;
    this.plate = this.glb || o.police ? null : PlateMesh.of(this.mesh);
    if (this.plate) this.plate.set(this.plateText);
    this.mesh.userData.vehicle = this; // per il raycast dei proiettili
    this.police = !!o.police;
    this.force = this.police ? forceOf(o.model) || 'polizia' : null; // 'polizia' | 'carabinieri'
    this.lightBar = null;
    if (this.police) this.addPoliceLivery();
    scene.add(this.mesh);
    // Parti deformabili (carrozzeria, paraurti, luci): si piegano/spostano con gli urti
    // Per i .glb si piega la carrozzeria intera: scocca e vetri restano uniti e le ruote (sotto i loro perni) non si toccano
    const parts = [];
    if (this.glb) {
      parts.push(this.glb.shell);
    } else {
      // Auto: i pannelli della scocca (gli interni hanno userData.noDeform)
      for (const c of (this.shell || this.mesh).children) if (c.isMesh && !c.userData.noDeform && !this.wheels.some((w) => w.node === c)) parts.push(c);
    }
    this.deformables = parts.map((m) => {
      // Ammaccature proporzionate alla parte: i pannelli grandi si spostano e inclinano poco (restano lontani dalle ruote)
      let kt = 1, ko = 1;
      if (this.glb || (this.shell && m.geometry)) {
        if (!this.glb && !m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
        const size = this.glb ? this.spec.len / 2 : Math.max(0.05, m.geometry.boundingSphere.radius);
        kt = Math.min(1, 0.2 / size);
        ko = Math.min(1, 0.4 / size);
      }
      return { m, kt, ko, pos: m.position.clone(), rot: m.rotation.clone(), off: new THREE.Vector3(), tilt: new THREE.Vector3() };
    });
    this.health = THREE.MathUtils.clamp(o.health ?? 100, 0, 100);
    this.broken = this.health <= 0;
    // Benzina (0-100% del serbatoio): bici e mezzi da gara non ne hanno; i veicoli nuovi arrivano con il pieno
    this.tank = this.race ? 0 : TANK_LITERS[this.kind] || 0;
    this.fuel = this.tank ? THREE.MathUtils.clamp(Number.isFinite(o.fuel) ? o.fuel : 100, 0, 100) : null;
    this.fuelPending = null; // pieno pagato al benzinaio e in corso (per il salvataggio)
    this.wheelie = 0;
    this.looted = false;
    if (this.health < 100) this.applyDeformation(100 - this.health, true);

    const s = this.spec;
    this.body = new CANNON.Body({ mass: s.mass, allowSleep: false, linearDamping: 0.02, angularDamping: 0.6 });
    const sphereR = s.ride ? 0.28 : 0.32;
    if (s.wide) {
      // Quad: telaio largo e quattro "ruote" sferiche sulla carreggiata vera
      const chassisH = s.h - 0.4;
      this.body.addShape(new CANNON.Box(new CANNON.Vec3(s.wid / 2 - 0.05, chassisH / 2, s.len / 2 - 0.05)), new CANNON.Vec3(0, 0.4 + chassisH / 2, 0));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.body.addShape(new CANNON.Sphere(sphereR), new CANNON.Vec3(sx * (s.track / 2), sphereR, sz * (s.wheelBase / 2)));
    } else if (s.ride) {
      this.body.addShape(new CANNON.Box(new CANNON.Vec3(0.2, (s.h - 0.45) / 2, s.len / 2 - 0.15)), new CANNON.Vec3(0, 0.45 + (s.h - 0.45) / 2, 0));
      for (const z of [s.wheelBase / 2, -s.wheelBase / 2]) this.body.addShape(new CANNON.Sphere(sphereR), new CANNON.Vec3(0, sphereR, z));
    } else {
      const chassisH = s.h - 0.32;
      this.body.addShape(new CANNON.Box(new CANNON.Vec3(s.wid / 2, chassisH / 2, s.len / 2)), new CANNON.Vec3(0, 0.32 + chassisH / 2, 0));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        this.body.addShape(new CANNON.Sphere(sphereR), new CANNON.Vec3(sx * (s.wid / 2 - 0.3), sphereR, sz * (s.len / 2 - 0.7)));
      }
    }
    this.body.angularFactor.set(0, 1, 0);
    this.body.collisionFilterGroup = GROUPS.VEHICLE;
    this.body.collisionFilterMask = GROUPS.WORLD | GROUPS.PLAYER | GROUPS.NPC | GROUPS.VEHICLE;
    this.body.position.set(o.x, 0.25, o.z);
    this.body.quaternion.setFromEuler(0, o.heading || 0, 0);
    physics.addBody(this.body);

    this.speed = 0;
    this.steer = 0;
    this.wheelSpin = 0;
    // Freno a mano (auto e quad): blocca le ruote posteriori e fa derapare il retrotreno
    this.hbK = 0; // quanto è tirato (0..1): si tira in fretta, si rilascia in modo graduale
    this.slip = 0; // velocità laterale della derapata (m/s, + verso la sinistra del mezzo)
    this.skid = 0; // gomme che strisciano (0..1): stridio e fumo
    this.rearSpin = 0; // rotazione delle ruote posteriori (ferme con il freno a mano tirato)
    this.burnK = 0; // sgommata (0..1): giri alti, ruote posteriori a vuoto, fumo
    this.burnT = 0; // da quanto dura (s)
    this.launch = 0; // spinta in più appena riparti (0..1)
    this.odoT = 0; // orologio delle vibrazioni
    this.hbLever = 0; // leva del freno a mano nell'abitacolo (0 giù, 1 tirata)
    this.hbHand = 0; // mano destra sulla leva (0 sul volante, 1 sulla leva)
    this.occupied = false;
    this.impact = 0;
    this.lean = 0;
    this.isStatic = false;
    this.settle = 0; // tempo per appoggiarsi al suolo prima di diventare statico
    // Cambio: automatico o manuale (impostazione), marcia e regime (0..1) per HUD e suono del motore
    this.gear = 1;
    this.rpm = 0;
    this.manual = false;
    // Garage di casa: il veicolo è custodito al chiuso (fuori dalla fisica finché non entri nel garage)
    this.inGarage = false;
    this.bay = Number.isInteger(o.bay) ? o.bay : -1;
    this.bayActive = false;
    this.bodyInWorld = true;
    this.tune = { ...DEFAULT_TUNE, ...(o.tune || {}) };
    this.dropApplied = 0;
    this.applyTune();
    if (o.inGarage) this.stash();
  }

  get gears() {
    return this.def.gears ?? (GEARS[this.kind] || 0);
  }

  /** Riferimento dell'abitacolo: la scocca sospesa delle auto (o la mesh intera per gli altri mezzi). */
  get cabin() {
    return this.shell || this.mesh;
  }

  /** Posto di guida per una persona (sedile, schienale, occhi): calcolato una volta per scala e corporatura. */
  fitDriver(person) {
    if (!this.layout) return null;
    const u = person.userData;
    const key = `${(u.scale || 1).toFixed(3)}|${u.female ? 1 : 0}`;
    if (!this._fits) this._fits = new Map();
    let f = this._fits.get(key);
    if (!f) {
      f = fitDriver(this.layout, u.scale || 1, u.female);
      this._fits.set(key, f);
    }
    return f;
  }

  /**
   * Multiplayer: posto di un passeggero (1 accanto al conducente, 2-3 sul divanetto posteriore) per una persona,
   * calcolato una volta per posto, scala e corporatura. null se l'auto non ha quel posto.
   */
  passengerFit(person, seat) {
    if (!this.layout) return null;
    const u = person.userData;
    const key = `p${seat}|${(u.scale || 1).toFixed(3)}|${u.female ? 1 : 0}`;
    if (!this._fits) this._fits = new Map();
    if (!this._fits.has(key)) this._fits.set(key, passengerFit(this.layout, u.scale || 1, u.female, seat));
    return this._fits.get(key);
  }

  /** Auto con il divanetto posteriore (posti 2 e 3 per i passeggeri). */
  get hasRearBench() {
    return !!(this.layout && rearBench(this.layout));
  }

  /** In sella dietro al pilota (moto, scooter, quad): origine del passeggero nella mesh del mezzo. */
  pillionLocal(hipHeight, out = new THREE.Vector3()) {
    const s = this.spec;
    return out.set(0, s.seatY - hipHeight + 0.07, s.seatZ - (s.wide ? 0.44 : 0.36));
  }

  /** false = carrozzeria da file senza interni: chi sta a bordo non si disegna (spunterebbe dal tetto). */
  get hasCabin() {
    return !this.glb || !!this.cockpit;
  }

  /** Regola il sedile del conducente (altezza della seduta, schienale) su chi guida. */
  seatDriver(fit) {
    if (!this.carRig || !fit || this._seated === fit) return;
    this._seated = fit;
    fitDriverSeat(this.carRig.seat, this.layout, fit, this.layout.driverX);
  }

  /** Bersagli della posa di guida (piedi sui pedali, mani sul volante o sulla leva) per l'animatore. */
  driverPose(fit) {
    if (!this.layout || !fit) return null;
    this._pose = driverPose(this.layout, fit, {
      steer: this.steer, gas: this.pGas, brake: this.pBrake, footBrake: this.pFoot, clutch: this.pClutch,
      shift: this.shiftW, knob: this.carRig ? knobPosition(this.carRig, this._knob) : null, manual: this.manual && !!this.gears,
      lean: this.glovebox && this.glovebox.lean.k > 0.001 ? this.glovebox.lean : null, hb: this.hbHand, hbGrip: this.carRig && this.carRig.hb ? handbrakeGrip(this.carRig, this._hbGrip) : null,
    }, this._pose || {});
    return this._pose;
  }

  /**
   * Dove stringono le mani di chi guida (HumanAnimator, input grips): { L: { a, b, w }, R: { a } }. La destra passa dal
   * volante (a) al pomello o al freno a mano (b) con peso w; il freno a mano ha la precedenza sulla cambiata.
   */
  handGrips() {
    const G = this.grips;
    if (!G) return null;
    const H = (this._hg ||= { L: { a: G.L, b: null, w: 0 }, R: { a: G.R, b: null, w: 0 } });
    if (this.glovebox && this.glovebox.hand) { // mano destra sul vano portaoggetti (glovebox.js)
      const h = this.glovebox.hand;
      H.L.a = h.a || G.L; H.L.b = h.b; H.L.w = h.w;
      return H;
    }
    H.L.a = G.L;
    if (this.carRig) {
      const pull = this.hbHand > 0.01;
      H.L.w = THREE.MathUtils.clamp(pull ? Math.max(this.hbHand, H.L.b === G.hb ? 0 : H.L.w) : this.shiftW || 0, 0, 1);
      H.L.b = H.L.w > 0 ? (pull ? G.hb : G.knob) : null;
    }
    return H;
  }

  /** Il mezzo ha un serbatoio (non bici né mezzi da gara). */
  get usesFuel() {
    return this.fuel !== null;
  }

  /** Litri che mancano per il pieno. */
  get litersToFull() {
    return this.usesFuel ? ((100 - this.fuel) / 100) * this.tank : 0;
  }

  /** Aggiunge litri di benzina (fino al pieno); ritorna i litri davvero versati. */
  addFuel(liters) {
    if (!this.usesFuel || liters <= 0) return 0;
    const put = Math.min(liters, this.litersToFull);
    this.fuel = Math.min(100, this.fuel + (put / this.tank) * 100);
    return put;
  }

  /** Moto e motorini (impennata con equilibrio, stoppie, cadute). */
  get motorTwoWheel() {
    return this.kind === 'moto' || this.kind === 'scooter';
  }

  /**
   * Fari e fanali. level: 0 spenti (lenti visibili), 1 anabbaglianti, 2 abbaglianti; brake: luci di stop.
   * Cambia solo l'emissione dei materiali: nessuna luce aggiunta o tolta dalla scena.
   */
  setLights(level, brake = false) {
    const key = level * 2 + (brake ? 1 : 0);
    if (key === this.lightLevel || !this.lightMats) return;
    this.lightLevel = key;
    this.lightMats.head.emissiveIntensity = [0.05, 2.0, 4.2][level] || 0.05;
    this.lightMats.tail.emissiveIntensity = brake ? 3.2 : level > 0 ? 1.1 : 0.06;
    if (this.plate) this.plate.light(level > 0);
    this.updateBlink(0);
  }

  /** Targa montata oppure portatarga vuoto; text = altra targa (mezzi del traffico e degli amici). */
  setPlate(on, text = this.plateText) {
    this.plateText = text;
    this.plated = on && !!text;
    if (this.plate) this.plate.set(this.plated ? text : '');
  }

  /** Display della radio nell'abitacolo. */
  setRadioText(text) {
    const c = this.cockpit;
    if (!c || c.formula || c.radioCanvasText === text) return;
    c.radioCanvasText = text;
    const canvas = c.radioTex.image;
    const g = canvas.getContext('2d');
    const src = radioCanvas(text);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.drawImage(src, 0, 0);
    c.radioTex.needsUpdate = true;
  }

  /** Opacità dei vetri: quella del tuning (oscurati o no), schiarita da setCabinReveal (guidatore ben visibile). */
  glassOpacity() {
    const base = this.tune && this.tune.tint ? 0.96 : 0.86;
    return base + (0.26 - base) * (this.cabinReveal || 0);
  }

  /**
   * Vetri più trasparenti (0 = normali, 1 = quasi trasparenti): con il telefono in mano alla guida si vedono bene
   * il guidatore, il braccio e lo smartphone. Cambia solo l'opacità dei materiali del mezzo (niente ricompilazioni).
   */
  setCabinReveal(k) {
    k = Math.min(1, Math.max(0, k || 0));
    if (Math.abs(k - (this.cabinReveal || 0)) < 0.005 && (k > 0 || !this.cabinReveal)) return;
    this.cabinReveal = k < 0.005 ? 0 : k;
    if (!this.glassMats) {
      this.glassMats = [];
      this.mesh.traverse((o) => {
        if (!o.isMesh) return;
        for (const m of [].concat(o.material)) if (m && m.userData && m.userData.glass && !m.userData.sharedAsset && !this.glassMats.includes(m)) this.glassMats.push(m);
      });
    }
    const op = this.glassOpacity();
    for (const m of this.glassMats) m.opacity = op;
  }

  /**
   * Abitacolo in prima persona: quadro strumenti (tachimetro, contagiri, marcia, contachilometri, benzina) ridisegnato
   * ~10 volte al secondo, radio e pedaliera. Volante e leva del cambio si muovono sempre (poseCabin).
   */
  updateCockpit(visible) {
    const c = this.cockpit;
    // Monoposto: il pilota (casco e spalle) sparisce quando la camera è al suo posto
    if (this.driverDummy) this.driverDummy.visible = !visible;
    if (!c) return;
    if (!this.glovebox && this.layout && this.layout.glove && this.carRig) this.glovebox = new GloveBox(this); // sportello del cruscotto
    c.group.visible = visible;
    if (!visible) return;
    if (c.formula) {
      c.wheel.rotation.z = -this.steer * 2.4;
      if (c.display) this.drawWheelDisplay(c.display);
      return;
    }
    const now = performance.now();
    if (now - c.drawn < 100) return;
    c.drawn = now;
    const rpm = Math.max(0.1, this.rpm || Math.min(0.85, 0.1 + Math.abs(this.speed) / Math.max(1, this.spec.maxSpeed)));
    const ind = this.indicator || 0;
    drawCluster(c.cluster, {
      speed: this.speed, rpm, gear: this.leverLabel, odo: this.odo, unit: this.speedUnit, fuel: this.usesFuel ? this.fuel : null,
      blink: { l: this.blinkLit && (ind === -1 || ind === 2), r: this.blinkLit && (ind === 1 || ind === 2), hazard: ind === 2 },
    });
    c.clusterTex.needsUpdate = true;
  }

  /** Volante, pedali e leva del cambio (anche in terza persona, si vedono dai finestrini). */
  poseCabin(dt) {
    const R = this.carRig;
    const k = Math.min(1, dt * 12);
    const g = this.pedalIn.gas ? 1 : 0, b = this.pedalIn.brake ? 1 : 0;
    this.pGas += (g - this.pGas) * k;
    this.pBrake += (b - this.pBrake) * k;
    this.pFoot += ((b ? 1 : g ? 0 : this.pFoot) - this.pFoot) * Math.min(1, dt * 9);
    this.shiftT = Math.max(0, this.shiftT - dt);
    this.shiftW = this.shiftT > 0 ? THREE.MathUtils.clamp(Math.min((SHIFT_T - this.shiftT) / 0.14, this.shiftT / 0.14), 0, 1) : 0;
    const manual = this.manual && !!this.gears;
    const clutch = manual && (this.shiftT > 0 || (Math.abs(this.speed) < 0.6 && b > 0));
    this.pClutch += ((clutch ? 1 : 0) - this.pClutch) * k;
    R.spin.rotation.z = -this.steer * 2.4;
    R.hands.rotation.z = wheelHands(this.steer);
    R.pedals.gas.rotation.x = -0.3 * this.pGas;
    R.pedals.brake.rotation.x = -0.3 * this.pBrake;
    R.pedals.clutch.rotation.x = -0.3 * this.pClutch;
    R.pedals.clutch.visible = manual;
    const parked = !this.occupied && !this.traffic && this.owner !== 'taxi' && this.owner !== 'remote' && Math.abs(this.speed) < 0.05;
    const t = leverTarget(this.gear, this.gears, manual, this.speed, parked);
    this.leverLabel = t.label;
    const kl = Math.min(1, dt * 14);
    R.lever.rotation.x += (t.rx - R.lever.rotation.x) * kl;
    R.lever.rotation.z += (t.rz - R.lever.rotation.z) * kl;
    // Freno a mano: la mano destra va sulla leva e la tira su; al rilascio la leva scende e la mano torna al volante
    const hbOn = this.hbK > 0.02;
    this.hbHand += ((hbOn ? 1 : 0) - this.hbHand) * Math.min(1, dt * (hbOn ? 14 : 7));
    this.hbLever += (Math.min(1, this.hbK * 1.6) * Math.min(1, this.hbHand * 1.3) - this.hbLever) * Math.min(1, dt * 16);
    if (R.hb) R.hb.rotation.x = HB_REST + (HB_UP - HB_REST) * this.hbLever;
  }

  /** Display del volante della monoposto: led di cambiata, marcia, velocità e posizione in gara (~11 Hz). */
  drawWheelDisplay(d) {
    const now = performance.now();
    const mph = this.speedUnit === 'mph';
    const spd = Math.round(Math.abs(this.speed) * (mph ? 2.23694 : 3.6));
    const leds = Math.round(Math.min(1, this.rpm || 0) * 12);
    const key = `${this.gearLabel}|${spd}|${leds}|${this.racePos || 0}`;
    if (key === d.key || now - d.t < 90) return;
    d.key = key;
    d.t = now;
    const g = d.canvas.getContext('2d');
    g.fillStyle = '#05070a';
    g.fillRect(0, 0, 128, 64);
    for (let i = 0; i < 12; i++) {
      g.fillStyle = i < leds ? (i < 4 ? '#2bd14a' : i < 8 ? '#ff3b30' : '#3d7bff') : '#1a1d22';
      g.fillRect(6 + i * 9.8, 4, 7, 7);
    }
    g.textBaseline = 'middle';
    g.fillStyle = '#ffffff';
    g.font = '700 34px Oswald, Impact, sans-serif';
    g.textAlign = 'center';
    g.fillText(this.gearLabel || 'N', 64, 40);
    g.font = '600 15px Oswald, Impact, sans-serif';
    g.textAlign = 'left';
    g.fillText(String(spd), 5, 36);
    g.fillStyle = '#8a9099';
    g.font = '600 10px Oswald, Impact, sans-serif';
    g.fillText(mph ? 'MPH' : 'KM/H', 5, 52);
    if (this.racePos) {
      g.textAlign = 'right';
      g.fillStyle = '#ffd200';
      g.font = '700 17px Oswald, Impact, sans-serif';
      g.fillText(`P${this.racePos}`, 123, 40);
    }
    d.tex.needsUpdate = true;
  }

  /** Traffico: corpo cinematico mosso dal gestore del traffico (spinge il giocatore, non viene spinto). */
  setKinematic() {
    const b = this.body;
    b.type = CANNON.Body.KINEMATIC;
    b.mass = 0;
    b.updateMassProperties();
    b.velocity.set(0, 0, 0);
    b.angularVelocity.set(0, 0, 0);
    this.isStatic = false;
    this.kinematic = true;
  }

  /** Etichetta della marcia per il tachimetro ('' se il mezzo non ha il cambio). */
  get gearLabel() {
    if (!this.gears) return '';
    if (this.speed < -0.3) return 'R';
    return String(this.gear);
  }

  /** Applica tuning: vernice, cerchi, vetri, assetto, neon, motore e freni. */
  applyTune() {
    const t = this.tune;
    const base = this.baseSpec;
    const eng = Math.max(0, Math.min(ENGINE_STAGES.length, t.engine || 0));
    const stage = eng ? ENGINE_STAGES[eng - 1] : { speed: 1, accel: 1 };
    this.spec.maxSpeed = base.maxSpeed * stage.speed;
    this.spec.accel = base.accel * stage.accel;
    this.spec.brake = base.brake * (t.brakes ? 1.22 : 1);
    this.spec.steer = base.steer * (t.lowered ? 1.08 : 1);
    this.mesh.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of [].concat(o.material)) {
        if (!m || !m.userData || m.userData.sharedAsset) continue;
        if (m.userData.paint) paintTone(this.color, m.color);
        if (m.userData.rim) {
          if (m.userData.baseColor === undefined) m.userData.baseColor = m.color.getHex();
          m.color.setHex(t.rims ?? m.userData.baseColor);
        }
        if (m.userData.glass) {
          m.color.setHex(t.tint ? 0x05070a : 0x141d28);
          m.opacity = this.glassOpacity();
        }
      }
    });
    // Assetto ribassato: la carrozzeria scende di 4,5 cm (le ruote restano sul corpo fisico)
    const drop = t.lowered && !this.spec.ride ? 0.045 : 0;
    if (this.shell) {
      // Auto: scende tutta la scocca (gli archi hanno 9 cm d'aria: la gomma non tocca nemmeno sterzata)
      this.shell.position.y = -drop;
      this.dropApplied = drop;
    } else if (drop !== this.dropApplied && this.deformables) {
      for (const d of this.deformables) {
        d.pos.y -= drop - this.dropApplied;
        d.m.position.copy(d.pos).addScaledVector(d.off, d.ko);
      }
      this.dropApplied = drop;
    }
    // Neon sottoscocca (solo auto): una superficie luminosa, nessuna luce aggiunta alla scena
    if (t.neon != null && !this.spec.ride) {
      if (!this.neonMesh) {
        const geo = new THREE.PlaneGeometry(this.spec.wid + 0.5, this.spec.len * 0.95);
        geo.rotateX(-Math.PI / 2);
        this.neonMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: t.neon, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
        this.neonMesh.position.y = 0.05;
        this.neonMesh.renderOrder = 3;
        this.mesh.add(this.neonMesh);
      }
      this.neonMesh.material.color.setHex(t.neon);
      this.neonMesh.visible = true;
    } else if (this.neonMesh) {
      this.neonMesh.visible = false;
    }
  }

  /** Custodito in garage: niente corpo fisico né mesh in città. */
  stash() {
    this.inGarage = true;
    this.bayActive = false;
    this.occupied = false;
    this.speed = 0;
    if (this.bodyInWorld) {
      this.physics.removeBody(this.body);
      this.bodyInWorld = false;
    }
    this.body.velocity.set(0, 0, 0);
    this.body.angularVelocity.set(0, 0, 0);
    this.body.position.set(-9000, -50, -9000);
    this.mesh.visible = false;
  }

  /** Posteggiato in un box del garage (coordinate mondo dell'interno). */
  placeInBay(x, z, heading) {
    this.inGarage = true;
    this.bayActive = true;
    this.speed = 0;
    this.body.velocity.set(0, 0, 0);
    this.body.angularVelocity.set(0, 0, 0);
    this.body.position.set(x, 0, z); // ruote appoggiate al pavimento del box (statico subito)
    this.body.quaternion.setFromEuler(0, heading, 0);
    this.body.previousPosition.copy(this.body.position);
    this.body.interpolatedPosition.copy(this.body.position);
    this.body.interpolatedQuaternion.copy(this.body.quaternion);
    if (!this.bodyInWorld) {
      this.physics.addBody(this.body);
      this.bodyInWorld = true;
    }
    this.isStatic = false;
    this.makeStatic();
    this.mesh.visible = true;
  }

  /** Esce dal garage: torna un veicolo normale in città (il corpo resta nella fisica). */
  leaveGarage() {
    this.inGarage = false;
    this.bayActive = false;
    this.bay = -1;
    if (!this.bodyInWorld) {
      this.physics.addBody(this.body);
      this.bodyInWorld = true;
    }
    this.mesh.visible = true;
  }

  /** Sposta il veicolo (fermo) in un punto della mappa. */
  teleport(x, z, heading, speed = 0) {
    const b = this.body;
    b.position.set(x, 0.25, z);
    b.quaternion.setFromEuler(0, heading, 0);
    b.velocity.set(Math.sin(heading) * speed, 0, Math.cos(heading) * speed);
    b.angularVelocity.set(0, 0, 0);
    b.previousPosition.copy(b.position);
    b.interpolatedPosition.copy(b.position);
    b.interpolatedQuaternion.copy(b.quaternion);
    this.speed = speed;
  }

  /** Il veicolo partecipa alla simulazione (non è custodito fuori scena). */
  get active() {
    return !this.inGarage || this.bayActive;
  }

  /**
   * Auto di pattuglia (Polizia o Carabinieri): livrea a tutta carrozzeria, targhe di servizio e barra dei lampeggianti
   * a LED blu (policecar.js). sirenOn accende i lampeggianti, lightBar.slow = true li fa lampeggiare piano.
   */
  addPoliceLivery() {
    this.lightBar = dressPatrol(this, this.force);
    this.sirenOn = false;
  }

  /**
   * Danni da urto: la salute scende e la carrozzeria si deforma progressivamente.
   * @returns {number} danno effettivo
   */
  applyDamage(amount) {
    if (amount <= 0 || this.health <= 0) return 0;
    const before = this.health;
    this.health = Math.max(0, this.health - amount);
    this.applyDeformation(before - this.health);
    if (this.health <= 0) {
      this.broken = true;
      this.speed = 0;
    }
    return before - this.health;
  }

  /** Sposta e inclina in modo casuale alcune parti della carrozzeria (ammaccature). */
  applyDeformation(amount, silent = false) {
    const n = Math.max(1, Math.round(amount / 8));
    for (let i = 0; i < n && this.deformables.length; i++) {
      const d = this.deformables[Math.floor(Math.random() * this.deformables.length)];
      const k = Math.min(1, amount / 30) * (silent ? 0.6 : 1);
      d.off.x = THREE.MathUtils.clamp(d.off.x + (Math.random() - 0.5) * 0.05 * k, -0.08, 0.08);
      d.off.y = THREE.MathUtils.clamp(d.off.y - Math.random() * 0.04 * k, -0.08, 0.02);
      d.off.z = THREE.MathUtils.clamp(d.off.z + (Math.random() - 0.5) * 0.06 * k, -0.1, 0.1);
      d.tilt.x = THREE.MathUtils.clamp(d.tilt.x + (Math.random() - 0.5) * 0.12 * k, -0.18, 0.18);
      d.tilt.z = THREE.MathUtils.clamp(d.tilt.z + (Math.random() - 0.5) * 0.12 * k, -0.18, 0.18);
      d.m.position.copy(d.pos).addScaledVector(d.off, d.ko);
      d.m.rotation.set(d.rot.x + d.tilt.x * d.kt, d.rot.y, d.rot.z + d.tilt.z * d.kt);
    }
  }

  /** Riparazione completa (officina). */
  repair() {
    this.health = 100;
    this.broken = false;
    for (const d of this.deformables) {
      d.off.set(0, 0, 0);
      d.tilt.set(0, 0, 0);
      d.m.position.copy(d.pos);
      d.m.rotation.copy(d.rot);
    }
  }

  /** Punto del motore (locale) da cui esce il fumo. */
  smokePoint() {
    const s = this.spec;
    if (this.def.style === 'formula') return new THREE.Vector3(0, 0.75, -1.5); // motore dietro il pilota
    return s.ride ? new THREE.Vector3(0, 0.55, 0.1) : new THREE.Vector3(0, s.h * 0.62, s.len / 2 - 0.7);
  }

  /** Parcheggiato: corpo statico (massa infinita), il giocatore non lo spinge più. */
  makeStatic() {
    if (this.isStatic) return;
    const b = this.body;
    b.velocity.set(0, 0, 0);
    b.angularVelocity.set(0, 0, 0);
    b.type = CANNON.Body.STATIC;
    b.mass = 0;
    b.updateMassProperties();
    b.aabbNeedsUpdate = true;
    this.isStatic = true;
    this.speed = 0;
    this.slip = 0;
    this.hbK = 0;
    this.skid = 0;
    this.burnK = this.burnT = this.launch = 0;
  }

  /** Alla guida: corpo dinamico con la sua massa reale. */
  makeDynamic() {
    if (!this.isStatic) return;
    const b = this.body;
    b.type = CANNON.Body.DYNAMIC;
    b.mass = this.spec.mass;
    b.updateMassProperties();
    b.wakeUp();
    this.isStatic = false;
    this.settle = 0;
  }

  /** Auto e quad (non i mezzi da gara): il freno a mano blocca le ruote posteriori e fa derapare. */
  get drifts() {
    return !this.race && (!this.spec.ride || !!this.spec.wide);
  }

  /** Può sgommare (W + S): auto, moto, scooter e quad; mai i mezzi da gara e d'esame. */
  get burns() {
    return this.owner !== 'exam' && (this.drifts || (this.motorTwoWheel && !this.race));
  }

  get heading() {
    const q = this.body.quaternion;
    return Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x));
  }

  get position() {
    return this.body.interpolatedPosition;
  }

  get locked() {
    return this.owner === 'npc';
  }

  /** Punto di discesa sul lato sinistro (lato guida). */
  exitPoint() {
    const h = this.heading;
    const fx = Math.sin(h), fz = Math.cos(h);
    const lx = fz, lz = -fx;
    const d = this.spec.wid / 2 + 0.75;
    const p = this.body.position;
    return { x: p.x + lx * d, z: p.z + lz * d, facing: h };
  }

  /** Punto della sella in coordinate mondo (dove vanno appoggiate le anche del pilota; monopattino: la pedana). */
  seatPosition() {
    const h = this.heading;
    const p = this.position;
    const s = this.spec;
    return new THREE.Vector3(p.x + Math.sin(h) * s.seatZ, p.y + (s.stand ? s.deckY : s.seatY), p.z + Math.cos(h) * s.seatZ);
  }

  /**
   * Punto locale (nella mesh del mezzo) in cui va l'origine del pilota: sulla pedana in piedi per i monopattini,
   * con le anche sulla sella per gli altri mezzi a due ruote e per il quad.
   */
  riderLocal(hipHeight, out = new THREE.Vector3()) {
    const s = this.spec;
    return s.stand ? out.set(0, s.deckY, s.seatZ) : out.set(0, s.seatY - hipHeight, s.seatZ);
  }

  /** Stile della posa del pilota per l'animatore: 'stand' (monopattino), 'quad' o null. */
  get rideStyle() {
    return this.spec.stand ? 'stand' : this.spec.wide ? 'quad' : null;
  }

  /**
   * @param {number} dt
   * @param {{ throttle: boolean, brake: boolean, steer: number, handbrake: boolean } | null} ctl
   */
  update(dt, ctl) {
    if (ctl || this.occupied) this.makeDynamic();
    if (this.isStatic) return;
    if (!ctl && !this.occupied) {
      // Appena lasciato (o appena comparso): si ferma, si appoggia a terra e poi diventa statico
      this.settle += dt;
      if (this.settle > 0.8 && Math.abs(this.speed) < 0.15 && Math.abs(this.body.velocity.y) < 0.2) {
        this.makeStatic();
        return;
      }
    } else {
      this.settle = 0;
    }
    const s = this.spec;
    const h = this.heading;
    const fx = Math.sin(h), fz = Math.cos(h);
    const v = this.body.velocity;
    const measured = v.x * fx + v.z * fz;
    // Freno a mano: si tira in fretta (~0,1 s) e si rilascia in modo graduale (~0,3 s)
    const drifts = this.drifts;
    this.hbK = ctl && ctl.handbrake ? Math.min(1, this.hbK + dt * 9) : Math.max(0, this.hbK - dt * 3.2);
    // Derapata (auto e quad): con le ruote posteriori bloccate il mezzo scivola anche di lato (velocità laterale
    // misurata sul corpo fisico, poi smorzata dall'aderenza che torna al rilascio). Senza freno a mano la guida è
    // quella di sempre: nessuna velocità laterale.
    const lx = Math.cos(h), lz = -Math.sin(h); // verso la sinistra del mezzo
    const sliding = drifts && (this.hbK > 0 || Math.abs(this.slip) > 0.05);
    const measuredL = sliding ? v.x * lx + v.z * lz : 0;
    // Urto: velocità persa di colpo (in derapata conta tutta la velocità, anche quella laterale)
    const lost = sliding ? Math.hypot(this.speed, this.slip) - Math.hypot(measured, measuredL) : Math.abs(this.speed) - Math.abs(measured);
    this.impact = (this.occupied || ctl) && lost > 6 ? lost : 0;
    // Un pedone appena investito in auto non è un urto: niente danni al mezzo né a chi guida
    if (this.noImpactT > 0) { this.noImpactT -= dt; this.impact = 0; }
    // Danni progressivi in base alla forza dell'urto
    if (this.impact > 0) this.applyDamage((this.impact - 4) * (s.ride ? 3.2 : 2.4) * (s.damageMul ?? 1));
    let speed = measured;
    let slip = measuredL;
    // Motore danneggiato: meno potenza e velocità; in panne o a secco non accelera più.
    // Con le ruote posteriori bloccate dal freno a mano il motore spinge meno (le gomme strisciano).
    const power = (this.broken || this.fuel === 0 ? 0 : this.health < 50 ? 0.45 + this.health / 100 : 1) * (drifts ? 1 - 0.55 * this.hbK : 1) * (1 + LAUNCH * this.launch);
    // Sgommata (W + S): il freno tiene l'anteriore e le ruote posteriori girano a vuoto. Più dura, più la ripartenza è svelta;
    // in velocità W + S prima rallenta. In impennata il freno serve solo a rimettere giù la ruota.
    const both = !!(ctl && this.burns && power > 0 && ctl.throttle && ctl.brake && !ctl.stoppie && speed > -0.6 && this.wheelie < 0.05);
    const burning = both && speed < BURN_FROM;
    if (burning) this.burnT = Math.min(1.2, this.burnT + dt);
    else if (this.burnT > 0) {
      if (ctl && ctl.throttle && !ctl.brake && this.burnT > 0.25) this.launch = this.burnT / 1.2;
      this.burnT = 0;
    }
    this.launch = Math.max(0, this.launch - (ctl && ctl.throttle ? dt / 1.1 : dt * 4));
    this.burnK += ((burning ? 1 : this.launch * 0.55) - this.burnK) * Math.min(1, dt * (burning ? 6 : 4));
    if (this.burnK < 0.01) this.burnK = 0;
    const vmax = s.maxSpeed * (this.health < 50 ? 0.55 + this.health / 110 : 1);

    if (ctl) {
      // Impennata (Shift) su moto, motorini e bici: si alza la ruota anteriore
      if (this.motorTwoWheel) {
        // Impennata con equilibrio: tenendo SHIFT + gas il muso sale sempre più in fretta (instabile).
        // Va dosata a colpi di SHIFT: oltre l'angolo limite il mezzo si ribalta all'indietro ("ti schieni").
        const push = ctl.wheelie && ctl.throttle && speed > 3 && !this.broken && this.stoppie < 0.02;
        if (push) this.wheelieVel += (1.25 + this.wheelie * 2.4) * dt * (this.kind === 'moto' ? 1.15 : 1);
        else if (this.wheelie > 0) this.wheelieVel -= (1.9 + this.wheelie * 1.4) * dt; // la ruota torna giù gradualmente
        if (ctl.brake && this.wheelie > 0) this.wheelieVel -= 3.5 * dt; // freno posteriore: muso giù
        this.wheelieVel *= 1 - Math.min(1, dt * 1.6);
        this.wheelie += this.wheelieVel * dt;
        if (this.wheelie <= 0) { this.wheelie = 0; this.wheelieVel = Math.max(0, this.wheelieVel); }
        if (this.wheelie > (this.kind === 'moto' ? 1.12 : 0.98)) this.crash = 'wheelie';
        // Stoppie: CTRL + freno a velocità sostenuta solleva la ruota posteriore (anche qui serve equilibrio)
        const lift = ctl.stoppie && ctl.brake && speed > 4 && this.wheelie < 0.02;
        if (lift) this.stoppieVel += (2.4 + this.stoppie * 2.8) * dt * Math.min(1.5, speed / 7);
        else if (this.stoppie > 0) this.stoppieVel -= (2.6 + this.stoppie * 1.5) * dt;
        this.stoppieVel *= 1 - Math.min(1, dt * 1.8);
        this.stoppie += this.stoppieVel * dt;
        if (this.stoppie <= 0) { this.stoppie = 0; this.stoppieVel = Math.max(0, this.stoppieVel); }
        if (this.stoppie > 0.82) this.crash = 'stoppie';
        if (this.stoppie > 0.02) speed -= Math.sign(speed) * Math.min(Math.abs(speed), s.brake * 0.6 * dt);
      } else {
        // Bici: impennata semplice e sicura (non sui monopattini né sul quad)
        const wantWheelie = s.ride && !s.stand && !s.wide && ctl.wheelie && speed > 2.5;
        this.wheelie += ((wantWheelie ? 0.45 : 0) - this.wheelie) * Math.min(1, dt * (wantWheelie ? 2.6 : 4.5));
      }
      const steerIn = ctl.steer * (1 - Math.min(0.7, this.wheelie + this.stoppie));
      if (this.motorTwoWheel) {
        // Moto e motorini: la sterzata (e quindi la piega) cresce in modo progressivo tenendo premuto il tasto e
        // arriva a fondo dopo ~1,2 s in velocità (più svelta da fermi); rilasciando torna dritta in 0,3 s.
        const rampT = THREE.MathUtils.lerp(0.45, LEAN_RAMP_S, THREE.MathUtils.clamp((Math.abs(speed) - 2) / 6, 0, 1));
        const outward = Math.abs(steerIn) > Math.abs(this.steer) && Math.sign(steerIn) === Math.sign(this.steer || steerIn);
        const dS = steerIn - this.steer;
        this.steer += Math.sign(dS) * Math.min(Math.abs(dS), (outward ? 1 / rampT : 1 / 0.3) * dt);
        this.leanFromSteer = true;
      } else {
        this.steer += (steerIn - this.steer) * Math.min(1, dt * (s.ride ? 9 : 6));
      }
      // Cambio: in manuale E/Q cambiano marcia; in automatico la marcia segue la velocità
      const n = this.gears;
      if (n) {
        if (this.manual) {
          if (ctl.gearUp) this.gear = Math.min(n, this.gear + 1);
          if (ctl.gearDown) this.gear = Math.max(1, this.gear - 1);
        } else {
          let g = 1;
          while (g < n && speed > gearTop(g, n) * vmax * 0.92) g++;
          this.gear = g;
        }
        // Cambio manuale: la mano va sulla leva e il piede sulla frizione
        if (this._lastGear !== undefined && this._lastGear !== this.gear && this.manual && this.carRig) this.shiftT = SHIFT_T;
        this._lastGear = this.gear;
      }
      // Pedali premuti (in retromarcia il gas è S, il freno W)
      this.pedalIn.gas = (!!ctl.throttle && speed >= -0.4) || (!!ctl.brake && speed <= 0.4 && !ctl.throttle);
      this.pedalIn.brake = (!!ctl.brake && speed > 0.4) || (!!ctl.throttle && speed < -0.4) || !!ctl.handbrake || burning;
      const gTop = n ? gearTop(this.gear, n) * vmax : vmax;
      const gLow = n && this.gear > 1 ? gearTop(this.gear - 1, n) * vmax : 0;
      this.rpm = n ? THREE.MathUtils.clamp(Math.abs(speed) / Math.max(1, gTop), 0, 1) : Math.min(1, Math.abs(speed) / vmax);
      // Sgommata: giri al limitatore, che «taglia» in fretta
      if (this.burnK > 0.05) this.rpm += (0.88 + 0.08 * Math.sin(this.odoT * 46) - this.rpm) * this.burnK;
      // Monopattino a spinta: si avanza a colpi di piede (una spinta ogni ~0,9 s), tra una spinta e l'altra si scorre
      let kickMul = 1;
      this.kicking = !!(s.stand && !this.def.electric && ctl.throttle && speed >= -0.2 && speed < vmax * 0.97);
      if (this.kicking) {
        this.kickPhase = (this.kickPhase + dt * (Math.PI * 2) / 0.9) % (Math.PI * 2);
        kickMul = 0.2 + 2.1 * Math.max(0, Math.sin(this.kickPhase));
      } else this.kickPhase = 0;
      if (burning) speed += ((this.motorTwoWheel ? 0.2 : 0.6) - speed) * Math.min(1, dt * 2.6);
      else if (both) speed -= s.brake * 0.75 * dt;
      else if (ctl.throttle && power > 0) {
        if (speed < -0.4) speed += s.brake * dt;
        else if (s.stand) speed += s.accel * kickMul * dt * Math.max(0.12, 1 - speed / vmax);
        else if (n && this.manual) {
          // Marcia troppo alta da fermo: il motore "strappa" e spinge poco; oltre il limite della marcia c'è il limitatore
          const lug = speed < gLow * 0.55 ? 0.35 : 1;
          const boost = 1.35 - 0.09 * (this.gear - 1);
          if (speed < gTop) speed = Math.min(gTop, speed + s.accel * power * dt * boost * lug * Math.max(0.2, 1 - speed / vmax));
          else speed -= 1.5 * dt;
        } else speed += s.accel * power * dt * Math.max(0.15, 1 - speed / vmax);
      } else if (n && this.manual && speed > gTop + 0.5 && !ctl.brake) {
        // Scalata con il mezzo veloce: freno motore
        speed -= 3.5 * dt;
      } else if (ctl.brake) {
        if (speed > 0.4) speed -= s.brake * dt;
        else speed -= s.reverseAccel * dt;
      } else {
        speed -= Math.sign(speed) * Math.min(Math.abs(speed), (1.2 + Math.abs(speed) * 0.06) * dt);
      }
      if (drifts) {
        // Auto e quad: frenano solo le ruote posteriori, bloccate (meno del pedale: il retrotreno scivola)
        if (this.hbK > 0) speed -= Math.sign(speed) * Math.min(Math.abs(speed), s.brake * 0.55 * this.hbK * dt);
      } else if (ctl.handbrake) speed -= Math.sign(speed) * Math.min(Math.abs(speed), s.brake * 1.4 * dt);
    } else {
      this.leanFromSteer = false;
      this.kicking = false;
      this.pedalIn.gas = false;
      this.pedalIn.brake = false;
      this.steer += (0 - this.steer) * Math.min(1, dt * 4);
      this.wheelie += (0 - this.wheelie) * Math.min(1, dt * 4);
      this.stoppie += (0 - this.stoppie) * Math.min(1, dt * 4);
      this.wheelieVel = this.stoppieVel = 0;
      speed -= Math.sign(speed) * Math.min(Math.abs(speed), 7 * dt);
    }
    speed = THREE.MathUtils.clamp(speed, -s.reverseMax, Math.max(vmax, Math.min(speed, s.maxSpeed)));
    // Benzina: solo i tuoi mezzi consumano (strada percorsa, più con l'acceleratore premuto, un filo al minimo)
    if (ctl && this.fuel > 0 && (this.owner === 'player' || this.owner === 'stolen')) {
      const perMeter = (FUEL_USE[this.kind] || 5) / 1000;
      this.fuel = Math.max(0, this.fuel - (Math.abs(speed) * dt * perMeter * (ctl.throttle ? 1.15 : 0.45) + dt * (0.003 + 0.02 * this.burnK)));
    }
    // Moto e motorini sterzano di più alle alte velocità (piega): curva più reattiva e fluida
    // (i mezzi da gara hanno il proprio valore: più aderenza, curvano forte anche ad alta velocità)
    const speedDamp = 1 + Math.abs(speed) / (s.damp || (this.motorTwoWheel ? 50 : 30));
    let yawRate = this.steer * s.steer * (this.motorTwoWheel ? 1.18 : 1) * THREE.MathUtils.clamp(speed / 5, -1, 1) / speedDamp;
    const total = sliding ? Math.hypot(speed, slip) : Math.abs(speed);
    if (sliding) {
      // Aderenza laterale: quasi nulla con le ruote posteriori bloccate, torna piena (in modo graduale) al rilascio
      const grip = THREE.MathUtils.lerp(14, 1.1, this.hbK);
      slip *= Math.exp(-grip * dt);
      slip -= Math.sign(slip) * Math.min(Math.abs(slip), 2.2 * this.hbK * dt); // attrito delle gomme che strisciano
      if (!this.hbK && Math.abs(slip) < 0.05) slip = 0;
      // Retrotreno libero: in curva il muso gira di più (sovrasterzo); in scivolata il mezzo tende ad allinearsi
      // alla direzione in cui va, e controsterzando si tiene la derapata
      const spin = this.hbK * THREE.MathUtils.clamp((total - 3) / 8, 0, 1);
      yawRate *= 1 + (s.wide ? 0.7 : 1.1) * spin;
      if (speed > 0.5) yawRate += Math.atan2(slip, Math.max(2, speed)) * (1.6 - 0.9 * this.hbK);
    }
    this.slip = slip;
    // Sgommando con lo sterzo girato il retrotreno va via di lato e il mezzo ruota attorno alle ruote anteriori
    let swing = 0;
    if (this.burnK > 0.2 && burning) {
      const w = this.steer * (this.motorTwoWheel ? 0.6 : 1.25) * this.burnK * (1 - THREE.MathUtils.clamp(speed / BURN_FROM, 0, 1));
      yawRate += w;
      swing = -w * (s.wheelBase ? s.wheelBase / 2 : s.len * 0.3);
    }
    // Gomme che strisciano (stridio e fumo): ruote posteriori bloccate in movimento, forte scivolata laterale o sgommata
    const skidT = Math.max(this.burnK * 0.7, drifts && total > 2 ? THREE.MathUtils.clamp((total - 2) / 7, 0, 1) * Math.max(this.hbK, THREE.MathUtils.clamp((Math.abs(slip) - 0.8) / 4, 0, 1)) : 0);
    this.skid += (skidT - this.skid) * Math.min(1, dt * 10);
    v.x = fx * speed + lx * (slip + swing);
    v.z = fz * speed + lz * (slip + swing);
    if (v.y > 2) v.y = 2; // niente "salti" sui cordoli
    const moving = Math.abs(speed) >= 0.05 || Math.abs(slip) >= 0.05 || burning;
    this.body.angularVelocity.set(0, moving ? yawRate : 0, 0);
    if (!ctl && !moving) { v.x = 0; v.z = 0; }
    this.speed = speed;
    this.yawRate = yawRate;
    if (ctl) this.odo += total * dt;
  }

  sync(dt) {
    const p = this.body.interpolatedPosition;
    this.mesh.position.set(p.x, p.y, p.z);
    this.mesh.quaternion.set(this.body.interpolatedQuaternion.x, this.body.interpolatedQuaternion.y, this.body.interpolatedQuaternion.z, this.body.interpolatedQuaternion.w);
    if (this.spec.ride && !this.fallen && !this.spec.noLean) {
      // Piega in curva stile MotoGP: molto marcata su moto e motorini, leggera sulla bici
      const maxLean = this.spec.maxLean || (this.kind === 'moto' ? 0.88 : this.kind === 'scooter' ? 0.66 : 0.42);
      const leanK = this.motorTwoWheel ? 0.09 : 0.06;
      let targetLean;
      if (this.leanFromSteer && this.motorTwoWheel && !this.isStatic) {
        // Guidata dal giocatore: la piega segue la sterzata (massima solo con la sterzata a fondo, ~1,2 s)
        targetLean = -this.steer * maxLean * THREE.MathUtils.clamp((Math.abs(this.speed) - 1.5) / 10, 0, 1);
        this.lean += (targetLean - this.lean) * Math.min(1, dt * 11);
      } else {
        targetLean = this.isStatic ? 0 : THREE.MathUtils.clamp(-(this.yawRate || 0) * this.speed * leanK, -maxLean, maxLean);
        this.lean += (targetLean - this.lean) * Math.min(1, dt * (this.motorTwoWheel ? 7.5 : 5));
      }
    }
    this.poseParts(dt);
    this.updateBlink(dt);
    if (this.lightBar) this.lightBar.update(dt, this.sirenOn);
  }

  /**
   * Multiplayer: mezzo guidato (o lasciato) da un amico. Posa interpolata dalla rete; il corpo cinematico
   * sta nello stesso punto della mesh (urti con chi è nei paraggi), con la velocità ricevuta per spingere.
   * @param {{ x: number, y: number, z: number, h: number, sp: number, st: number, ln: number, wh: number, so: number, fa: boolean }} s
   */
  applyRemotePose(s, dt) {
    const b = this.body;
    b.position.set(s.x, s.y, s.z);
    b.quaternion.setFromEuler(0, s.h, 0);
    const moving = Math.abs(s.sp) > 0.05;
    b.velocity.set(moving ? Math.sin(s.h) * s.sp : 0, 0, moving ? Math.cos(s.h) * s.sp : 0);
    b.angularVelocity.set(0, 0, 0);
    b.previousPosition.copy(b.position);
    b.interpolatedPosition.copy(b.position);
    b.previousQuaternion.copy(b.quaternion);
    b.interpolatedQuaternion.copy(b.quaternion);
    b.aabbNeedsUpdate = true;
    this.speed = s.sp;
    this.steer = s.st;
    this.lean = s.ln;
    this.wheelie = s.wh;
    this.stoppie = s.so;
    this.fallen = !!s.fa;
    // Freno a mano dell'amico: ruote posteriori ferme, leva tirata, fumo delle gomme
    this.hbK = s.hb || 0;
    this.skid = s.sk || 0;
    this.burnK = s.bu || 0; // sgommata: ruote posteriori che girano a vuoto
    this.mesh.position.set(s.x, s.y, s.z);
    this.mesh.quaternion.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
    this.poseParts(dt);
    this.setIndicator(s.bl || 0);
    this.updateBlink(dt);
  }

  /** Frecce: 0 spente, −1 sinistra, 1 destra, 2 quattro frecce (si accendono subito, poi lampeggiano). */
  setIndicator(mode) {
    mode = mode === -1 || mode === 1 || mode === 2 ? mode : 0;
    if (mode === this.indicator) return;
    this.indicator = mode;
    this.blinkT = 0;
  }

  /** Lampeggio delle frecce (~80 al minuto): cambia solo l'emissione dei materiali ambra, nessuna luce in più. */
  updateBlink(dt) {
    const ind = this.indicator || 0;
    let lit = false;
    if (ind) {
      this.blinkT = (this.blinkT + dt) % BLINK_PERIOD;
      lit = this.blinkT < BLINK_ON;
    } else this.blinkT = 0;
    if (lit !== this.blinkLit) {
      this.blinkLit = lit;
      this.blinkFlips++;
    }
    const m = this.blinkMats;
    if (!m) return;
    const l = lit && (ind === -1 || ind === 2), r = lit && (ind === 1 || ind === 2);
    const rest = this.lightLevel > 1 ? 0.25 : 0.04; // spente: un filo di luce solo con i fari accesi
    if (l === this._blL && r === this._blR && rest === this._blRest) return;
    this._blL = l;
    this._blR = r;
    this._blRest = rest;
    m.L.emissiveIntensity = l ? 3.4 : rest;
    m.R.emissiveIntensity = r ? 3.4 : rest;
  }

  /** Piega, impennata/stoppie, pedali, ruote e sterzo sulla mesh già allineata al corpo. */
  poseParts(dt) {
    this.odoT = (this.odoT + dt) % 1000; // orologio delle vibrazioni
    if (this.spec.ride) {
      if (this.fallen) {
        // A terra su un fianco dopo una caduta (finché non lo rialzi con F)
        this.mesh.rotateZ(1.32);
        this.mesh.position.y += 0.05;
      } else {
        this.mesh.rotateZ(this.lean + (this.burnK > 0.05 ? Math.sin(this.odoT * 31) * 0.012 * this.burnK : 0)); // il retrotreno scodinzola
        const half = this.spec.wheelBase / 2;
        if (this.wheelie > 0.005) {
          // Impennata attorno all'asse posteriore
          this.mesh.translateZ(-half);
          this.mesh.rotateX(-this.wheelie);
          this.mesh.translateZ(half);
        } else if (this.stoppie > 0.005) {
          // Stoppie attorno all'asse anteriore
          this.mesh.translateZ(half);
          this.mesh.rotateX(this.stoppie);
          this.mesh.translateZ(-half);
        }
      }
      // Pedalata: la guarnitura gira con la velocità (rapporto ~1:2 rispetto alla ruota)
      if (this.crank) {
        this.pedalPhase += (Math.max(0, this.speed) / this.spec.wheelR) * dt * 0.5;
        this.crank.rotation.x = this.pedalPhase;
      }
    }
    const roll = (this.speed / this.spec.wheelR) * dt;
    this.wheelSpin += roll;
    // Freno a mano tirato: le ruote posteriori si fermano (al rilascio riprendono a girare)
    this.rearSpin += roll * (this.hbK > 0 && this.drifts ? 1 - THREE.MathUtils.smoothstep(this.hbK, 0.15, 0.6) : 1) + this.burnK * BURN_SPIN * dt;
    // Ruote di un modello da file (w.r = raggio vero): più piccole girano più svelte, senza slittare sull'asfalto
    for (const w of this.wheels) w.node.rotation.x = (w.front === false ? this.rearSpin : this.wheelSpin) * (w.r ? this.spec.wheelR / w.r : 1);
    for (const n of this.steerNodes) n.rotation.y = this.steer * 0.45;
    if (this.shell) {
      // Sospensioni: la scocca beccheggia in accelerazione/frenata e rolla in curva (le ruote restano a terra);
      // escursione limitata (metà con l'assetto ribassato) perché le gomme non tocchino mai i passaruota
      if (dt > 0) {
        const h = this.heading;
        let dh = h - (this._suspH ?? h);
        dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        const acc = (this.speed - (this._suspV ?? this.speed)) / dt;
        this._suspH = h;
        this._suspV = this.speed;
        const lim = this.tune && this.tune.lowered ? 0.5 : 1;
        const tp = THREE.MathUtils.clamp(-acc * 0.0035, -0.016, 0.016) * lim;
        const tr = THREE.MathUtils.clamp(this.speed * (dh / dt) * 0.0042, -0.022, 0.022) * lim;
        const ks = Math.min(1, dt * 6);
        this.suspPitch += (tp - this.suspPitch) * ks;
        this.suspRoll += (tr - this.suspRoll) * ks;
      }
      // Sgommando la coda si siede e la scocca vibra
      const bk = this.burnK, shake = bk > 0.05 ? Math.sin(this.odoT * 57) * 0.0024 * bk : 0;
      this.shell.rotation.set(this.suspPitch - 0.011 * bk, 0, this.suspRoll + shake);
    }
    if (this.carRig) this.poseCabin(dt);
  }

  dispose() {
    if (this.bodyInWorld) this.physics.removeBody(this.body);
    this.bodyInWorld = false;
    // Amici seduti a bordo (multiplayer): il loro modello torna nella scena, non si libera con il mezzo
    const riders = [];
    this.mesh.traverse((o) => { if (o !== this.mesh && o.userData && o.userData.mpAvatar) riders.push(o); });
    for (const o of riders) { o.parent.remove(o); o.visible = false; this.scene.add(o); }
    this.scene.remove(this.mesh);
    if (this.glb) models.releaseMixer(this.glb.mixer);
    disposeObject3D(this.mesh); // salta geometrie/texture condivise dei .glb (userData.sharedAsset)
  }
}

/** true se `node` sta dentro `ancestor` nella gerarchia. */
function isDescendant(node, ancestor) {
  for (let p = node.parent; p; p = p.parent) if (p === ancestor) return true;
  return false;
}

/** Fumo (grigio → nero) e fiammelle dai motori danneggiati: pool di sprite riutilizzati. */
export class SmokeFX {
  constructor(scene, count = 140) {
    this.scene = scene;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.5, 'rgba(255,255,255,0.45)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    this.tex = new THREE.CanvasTexture(c);
    this.tex.colorSpace = THREE.SRGBColorSpace; // texture di colore: sRGB
    this.group = new THREE.Group();
    scene.add(this.group);
    this.parts = [];
    for (let i = 0; i < count; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, transparent: true, depthWrite: false, opacity: 0 }));
      s.visible = false;
      this.group.add(s);
      this.parts.push({ s, life: 0, max: 1, vel: new THREE.Vector3(), size: 1, fire: false, tyre: false, alpha: 0.55 });
    }
    this.next = 0;
    // Fumo delle gomme: luce della scena (le sprite non sono illuminate: di notte il fumo resta scuro)
    // e quantità di sbuffi secondo il preset grafico
    this.light = 1;
    this.rate = 1;
  }

  emit(pos, damage, fire = false) {
    const p = this.parts[this.next];
    this.next = (this.next + 1) % this.parts.length;
    p.s.position.copy(pos);
    p.vel.set((Math.random() - 0.5) * 0.4, (fire ? 1.6 : 1.1) + Math.random() * 0.6, (Math.random() - 0.5) * 0.4);
    p.max = p.life = fire ? 0.45 : 1.8 + damage * 1.5;
    p.size = fire ? 0.35 : 0.5 + damage * 0.6;
    p.fire = fire;
    p.tyre = false;
    p.alpha = fire ? 0.9 : 0.55;
    const shade = fire ? 1 : 0.75 - damage * 0.62;
    p.s.material.color.setRGB(fire ? 1 : shade, fire ? 0.55 : shade, fire ? 0.15 : shade);
    p.s.material.blending = fire ? THREE.AdditiveBlending : THREE.NormalBlending;
    p.s.visible = true;
  }

  /**
   * Fumo delle gomme che strisciano (freno a mano, derapata): sbuffi chiari, bassi e larghi che salgono piano
   * e si allargano; strength 0..1 = quanto strisciano.
   */
  emitTyre(pos, strength = 1) {
    const p = this.parts[this.next];
    this.next = (this.next + 1) % this.parts.length;
    p.s.position.copy(pos);
    p.vel.set((Math.random() - 0.5) * 0.8, 0.25 + Math.random() * 0.35, (Math.random() - 0.5) * 0.8);
    p.max = p.life = 1 + strength * 0.9 + Math.random() * 0.4;
    p.size = 0.45 + strength * 0.4;
    p.fire = false;
    p.tyre = true;
    p.alpha = 0.24 + 0.3 * strength;
    const shade = 0.93 * this.light;
    p.s.material.color.setRGB(shade, shade, shade * 1.02);
    p.s.material.blending = THREE.NormalBlending;
    p.s.visible = true;
  }

  update(dt) {
    for (const p of this.parts) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { p.s.visible = false; continue; }
      const k = 1 - p.life / p.max;
      p.s.position.addScaledVector(p.vel, dt);
      p.vel.x += 0.25 * dt; // un filo di vento
      if (p.tyre) p.vel.multiplyScalar(1 - Math.min(1, dt * 0.9)); // il fumo delle gomme si ferma e resta basso
      const sc = p.size * (1 + k * (p.fire ? 0.2 : p.tyre ? 3.6 : 2.4));
      p.s.scale.set(sc, sc, sc);
      // il fumo delle gomme compare in fretta e svanisce piano
      p.s.material.opacity = p.alpha * (p.tyre ? Math.min(1, k * 12) * (1 - k) * (1 - k) : 1 - k);
    }
  }

  setVisible(v) {
    this.group.visible = v;
  }

  dispose() {
    this.scene.remove(this.group);
    for (const p of this.parts) p.s.material.dispose();
    this.tex.dispose();
  }
}

/** Gestisce tutti i veicoli: parcheggiati (non tuoi), acquistati, rubati. */
export class VehicleManager {
  constructor(scene, physics) {
    this.scene = scene;
    this.physics = physics;
    this.list = [];
    this.smoke = new SmokeFX(scene);
    this._p = new THREE.Vector3();
    // Viaggi: città attuale e veicoli rimasti in altre città (salvati così come sono, mai in scena)
    this.city = null;
    this.homeCity = null;
    this.offsite = [];
    // Multiplayer: ospite nella città di un amico (i propri mezzi restano dove sono, quelli presi qui vanno nel garage di casa)
    this.guestMode = false;
    this.plates = {}; // state.plates: veicoli tuoi senza la targa montata
  }

  /** Emette fumo/fuoco dai veicoli danneggiati vicini al punto di vista e il fumo delle gomme che strisciano. */
  updateSmoke(dt, near, extra = []) {
    for (const v of [...this.list, ...extra]) {
      if (!v.mesh.visible) continue;
      const p = v.body.position;
      if (near && Math.abs(p.x - near.x) + Math.abs(p.z - near.z) > 140) continue;
      if (v.skid > 0.12) this.tyreSmoke(v, dt);
      if (v.health >= 55) continue;
      const dmg = 1 - v.health / 55;
      v.smokeT = (v.smokeT || 0) - dt;
      if (v.smokeT <= 0) {
        v.smokeT = 0.32 - dmg * 0.22;
        this._p.copy(v.smokePoint());
        v.mesh.localToWorld(this._p);
        this.smoke.emit(this._p, dmg);
        if (v.health < 15) this.smoke.emit(this._p, dmg, true);
      }
    }
    this.smoke.update(dt);
  }

  /** Fumo leggero dalle ruote posteriori che strisciano (freno a mano, derapata): uno sbuffo per ruota a intervalli. */
  tyreSmoke(v, dt) {
    v.tyreT = (v.tyreT || 0) - dt;
    if (v.tyreT > 0) return;
    v.tyreT = (0.1 - 0.045 * v.skid) / Math.max(0.3, this.smoke.rate);
    for (const w of v.wheels) {
      if (w.front !== false) continue;
      w.node.getWorldPosition(this._p);
      this._p.y -= v.spec.wheelR * 0.35;
      this.smoke.emitTyre(this._p, v.skid);
    }
  }

  add(opts) {
    const v = new Vehicle(this.scene, this.physics, opts);
    if (!v.city && v.owner !== 'npc') v.city = this.city;
    if (v.owner === 'player' && !v.rental && this.plates[v.uid]) v.setPlate(false); // targa ancora da montare (plates.js)
    this.list.push(v);
    return v;
  }

  remove(v) {
    v.dispose();
    this.list = this.list.filter((x) => x !== v);
  }

  spawnParked(spots, rng) {
    const models = ['utilitaria', 'utilitaria', 'berlina', 'berlina', 'suv', 'sportiva', 'motorino', 'moto_naked', 'bici', 'vespa_primavera'];
    for (const [x, z, heading] of spots) {
      const model = models[Math.floor(rng() * models.length)];
      const colors = VEHICLE_MODELS[model].colors;
      // Benzina a caso tra 30% e 90% (dalla posizione, senza estrazioni in più dal generatore della città)
      const fuel = 30 + (((Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1 + 1) % 1) * 60;
      const v = this.add({ model, color: colors[Math.floor(rng() * colors.length)], x, z, heading, owner: 'npc', fuel });
      // Posto di partenza (uguale per tutti i giocatori della stessa città): in multiplayer chi vede un amico
      // portarlo via toglie la propria copia parcheggiata lì
      v.parkedOrigin = { x, z };
    }
  }

  /** Multiplayer: un amico ha preso il mezzo parcheggiato in (x, z): la copia locale sparisce. */
  removeParkedAt(model, x, z) {
    for (const v of [...this.list]) {
      if (v.owner !== 'npc' || v.occupied || v.model !== model || !v.parkedOrigin) continue;
      if (Math.hypot(v.parkedOrigin.x - x, v.parkedOrigin.z - z) < 1.5) this.remove(v);
    }
  }

  /**
   * Veicoli salvati: compaiono solo quelli della città attuale (i salvataggi senza città sono della città natale);
   * gli altri restano «altrove» e tornano nel salvataggio invariati. I noleggi di altre città sono già stati resi.
   */
  spawnSaved(saved) {
    this.offsite = [];
    // Ospite in multiplayer: nessun mezzo proprio in scena, tutti restano «altrove» (noleggi compresi) e invariati
    if (this.guestMode) {
      this.offsite = (saved || []).map((s) => ({ ...s, city: s.city || this.homeCity }));
      return;
    }
    for (const s of saved || []) {
      // Un veicolo rubato non è mai tuo: i vecchi salvataggi che lo contenevano lo perdono
      if (s.owner === 'stolen') continue;
      const city = s.city || this.homeCity;
      if (this.city && city && city !== this.city) {
        if (!s.rental) this.offsite.push({ ...s, city });
        continue;
      }
      this.add({ ...s, city: city || this.city, owner: 'player' });
    }
  }

  /** Veicoli posseduti lasciati in un'altra città (per il telefono e la mappa). */
  elsewhere() {
    return this.offsite.map((s) => ({ ...s, name: (VEHICLE_MODELS[s.model] || VEHICLE_MODELS.berlina).name }));
  }

  /** Veicolo più vicino entro maxDist dal bordo. */
  nearest(x, z, maxDist = 1.6) {
    let best = null;
    let bestD = Infinity;
    for (const v of this.list) {
      if (v.occupied || !v.active || v.towed) continue;
      const p = v.body.position;
      const d = Math.hypot(p.x - x, p.z - z) - Math.max(v.spec.wid, v.spec.len * 0.5) * 0.5;
      if (d < maxDist && d < bestD) { bestD = d; best = v; }
    }
    return best;
  }

  update(dt, driven, ctl) {
    // Il mezzo sul carro attrezzi ha la posa del pianale (towtruck.js): niente fisica propria
    for (const v of this.list) if (v.active && !v.towed) v.update(dt, v === driven ? ctl : null);
  }

  sync(dt) {
    for (const v of this.list) if (v.active) v.sync(dt);
  }

  /** Veicoli custoditi nel garage di casa (mai quelli rubati). */
  garaged() {
    return this.list.filter((v) => v.inGarage && v.owner === 'player');
  }

  /** Veicoli da salvare: solo quelli tuoi (un veicolo rubato non entra mai nel salvataggio come proprio). */
  serializeOwned() {
    const here = this.list
      // Ospite in multiplayer: i noleggi sono della stazione dell'host (si restituiscono uscendo), non vanno salvati
      .filter((v) => v.owner === 'player' && !(this.guestMode && v.rental))
      .map((v) => {
        const o = {
          uid: v.uid, model: v.model, color: v.color, owner: v.owner, health: Math.round(v.health),
          x: +v.body.position.x.toFixed(2), z: +v.body.position.z.toFixed(2), heading: +v.heading.toFixed(3),
          inGarage: v.inGarage, bay: v.bay, tune: { ...v.tune }, odo: Math.round(v.odo || 0),
        };
        // Benzina (un pieno pagato e in corso conta già come fatto)
        if (v.usesFuel) o.fuel = Math.round(Math.max(v.fuel, v.fuelPending ?? 0) * 10) / 10;
        const city = v.city || this.city;
        if (city) o.city = city;
        if (v.rental) o.rental = { ...v.rental };
        // Ospite in multiplayer: i mezzi comprati o presi nella città dell'amico finiscono nel garage di casa
        if (this.guestMode) Object.assign(o, { city: this.homeCity, inGarage: true, bay: -1, x: 0, z: 0, heading: 0 });
        // Fatto arrivare dalla tua città per venderlo a un amico (friendsale.js): se resta tuo, nel salvataggio è dov'era
        if (v.origin) Object.assign(o, v.origin);
        return o;
      });
    return [...here, ...this.offsite.map((s) => ({ ...s }))];
  }

  dispose() {
    for (const v of this.list) v.dispose();
    this.list = [];
    this.smoke.dispose();
  }
}
