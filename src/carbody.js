// Auto: scocca a pannelli con passaruota veri (le ruote non entrano mai nella carrozzeria, nemmeno sterzate a fondo,
// con l'assetto ribassato o in beccheggio), abitacolo cavo con interni scuri, posto di guida regolabile per ogni
// conducente (sedile, schienale, testa sempre sotto il tetto) e cruscotto funzionante per la prima persona.
// Coordinate locali dell'auto: muso verso +Z, guida a sinistra = +X, suolo a y = 0.
import * as THREE from 'three';
import { gripNode } from './hands.js';
import { plateMount } from './plateart.js';

const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0, ...o });

/** Unisce più geometrie (posizione e normale) in una sola; le geometrie di partenza vengono liberate. */
export function mergeGeometries(geos) {
  let vCount = 0, iCount = 0;
  for (const g of geos) { vCount += g.attributes.position.count; iCount += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(vCount * 3), nor = new Float32Array(vCount * 3), idx = new Uint32Array(iCount);
  let vo = 0, io = 0;
  for (const g of geos) {
    const p = g.attributes.position, n = g.attributes.normal;
    pos.set(p.array.subarray(0, p.count * 3), vo * 3);
    nor.set(n.array.subarray(0, n.count * 3), vo * 3);
    if (g.index) { for (let k = 0; k < g.index.count; k++) idx[io + k] = g.index.array[k] + vo; io += g.index.count; }
    else { for (let k = 0; k < p.count; k++) idx[io + k] = vo + k; io += p.count; }
    vo += p.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  return out;
}

/**
 * Dettagli piccoli raggruppati per materiale: tante parti (passaruota, minigonne, montanti, frecce…)
 * diventano UNA mesh per materiale, così i dettagli non moltiplicano le draw call dei veicoli parcheggiati.
 */
export class DetailBatch {
  constructor() {
    this.buckets = new Map();
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._s = new THREE.Vector3(1, 1, 1);
    this._p = new THREE.Vector3();
  }

  add(material, geo, x, y, z, rx = 0, ry = 0, rz = 0) {
    this._e.set(rx, ry, rz);
    this._q.setFromEuler(this._e);
    this._p.set(x, y, z);
    this._m.compose(this._p, this._q, this._s);
    geo.applyMatrix4(this._m);
    if (!this.buckets.has(material)) this.buckets.set(material, []);
    this.buckets.get(material).push(geo);
  }

  /** Unisce le geometrie di ogni materiale e aggiunge le mesh risultanti al gruppo (userData copiato su ogni mesh). */
  build(group, userData = null) {
    const out = [];
    for (const [material, geos] of this.buckets) {
      const mesh = new THREE.Mesh(mergeGeometries(geos), material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (userData) Object.assign(mesh.userData, userData);
      group.add(mesh);
      out.push(mesh);
    }
    this.buckets.clear();
    return out;
  }
}

/** Testo della radio sul display del cruscotto. */
export function radioCanvas(text) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#04131a'; g.fillRect(0, 0, 256, 64);
  g.fillStyle = '#5fe3ff'; g.font = '600 26px Oswald, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 128, 34);
  return c;
}

/** Sagoma laterale (z, y) estrusa lungo X e centrata: la lunghezza della sagoma va lungo +Z. */
export function extrudeProfile(points, depth, bevel) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 4,
  });
  geo.rotateY(-Math.PI / 2); // lunghezza della sagoma lungo +Z
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  geo.translate(-(bb.min.x + bb.max.x) / 2, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sagoma laterale (z, y) estrusa tra x = xa e x = xb (smusso compreso). Il contorno della sagoma è quello delle
 * facce laterali; all'interno lo smusso lo allarga di `bev` (passaruota: raggio reale = raggio della sagoma − bev).
 */
function prismGeo(input, xa, xb, bev) {
  // Niente punti doppi (lati di lunghezza nulla rovinerebbero lo smusso)
  const points = [];
  for (const p of input) {
    const q = points[points.length - 1];
    if (!q || Math.abs(p[0] - q[0]) > 1e-4 || Math.abs(p[1] - q[1]) > 1e-4) points.push(p);
  }
  const f = points[0], l = points[points.length - 1];
  if (points.length > 3 && Math.abs(f[0] - l[0]) < 1e-4 && Math.abs(f[1] - l[1]) < 1e-4) points.pop();
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
  shape.closePath();
  const depth = Math.max(0.004, xb - xa - 2 * bev);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev, bevelSegments: 3, curveSegments: 1,
  });
  geo.rotateY(-Math.PI / 2);
  geo.translate(xb - bev, 0, 0);
  return geo;
}

/**
 * Incavo del vano portaoggetti nella plancia: { x0, x1, y0, y1, z (faccia della plancia), d (profondità), pts (sezione con
 * l'incavo, già allargata dello smusso e) }. null se la plancia è troppo bassa o stretta.
 */
function gloveLayout(o, pts, half, e) {
  const [zr, yB] = pts[0], zf = pts[1][0], yF = pts[2][1], [zm, yT] = pts[3];
  const y0 = yB + 0.022, y1 = Math.min(yT - 0.06, y0 + 0.17), x1 = half < 0.5 ? -0.16 : -0.18, x0 = Math.max(-half + 0.035, x1 - 0.37); // accanto alla manopola della radio
  if (y1 - y0 < 0.075 || x1 - x0 < 0.22) return null;
  const top = (z) => (z <= zm ? yT : yT + (yF - yT) * ((z - zm) / Math.max(1e-6, zf - zm)));
  let d = 0.21;
  while (d > 0.08 && (top(zr + d) < y1 + 0.016 || zr + d > zf - 0.03)) d -= 0.01;
  const q = [[zr - e, yB - e], [zf + e, yB - e], [zf + e, yF + e], [zm, yT + e], [zr + 0.04, yT + e], [zr - e, yT - 0.05], [zr - e, y1], [zr + d, y1], [zr + d, y0], [zr - e, y0]];
  return { x0, x1, y0, y1, z: zr - e, d: d + e, pts: q };
}

/** Sagoma piatta (z, y) sul piano x (pannelli interni: rivestimenti, paratie). */
function flatGeo(points, x) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateY(-Math.PI / 2);
  geo.translate(x, 0, 0);
  return geo;
}

function interp(pts, z) {
  if (z <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (z <= pts[i][0]) {
      const [z0, y0] = pts[i - 1], [z1, y1] = pts[i];
      return y0 + (y1 - y0) * (z - z0) / Math.max(1e-6, z1 - z0);
    }
  }
  return pts[pts.length - 1][1];
}

/** Massimo morbido (raccordo dei parafanghi bombati sopra il cofano). */
const smax = (a, b, k) => (b === -Infinity ? a : (a + b + Math.sqrt((a - b) * (a - b) + k * k)) / 2);

/**
 * Misure della scocca per tipo (m): cofano, coda, parabrezza e lunotto (proiezione in pianta), fondo,
 * altezza del bacino sul pianale, schienale di partenza e massimo, divanetto posteriore.
 */
export const CAR_SHAPE = {
  car_small: { hood: 0.95, trunk: 0.45, ws: 0.55, rr: 0.3, bottom: 0.2, hipRise: 0.26, rec0: 0.3, recMax: 0.6, rearSeat: true },
  car: { hood: 1.25, trunk: 0.9, ws: 0.6, rr: 0.5, bottom: 0.2, hipRise: 0.27, rec0: 0.35, recMax: 0.6, rearSeat: true },
  suv: { hood: 1.25, trunk: 0.4, ws: 0.6, rr: 0.15, bottom: 0.3, hipRise: 0.33, rec0: 0.2, recMax: 0.6, rearSeat: true },
  sport: { hood: 1.55, trunk: 0.9, ws: 0.85, rr: 0.5, bottom: 0.15, hipRise: 0.18, rec0: 0.42, recMax: 0.75, rearSeat: false },
};
/** Smusso dei pannelli esterni (m). */
export const BEV = 0.06;
/** Sterzata massima delle ruote anteriori (rad, come Vehicle.poseParts). */
export const STEER_LOCK = 0.45;
/** Inclinazione del volante: la parte alta della corona va verso il parabrezza. */
const WHEEL_TILT = 0.42;
const RIM_R = 0.17;
const LEVER_LEN = 0.16;
/** Freno a mano tra i sedili: perno davanti (rispetto al bacino del guidatore), asta verso il guidatore, angoli giù/tirata. */
const HB_PIVOT = 0.02, HB_LEN = 0.25, HB_GRIP = 0.19;
export const HB_REST = -0.07, HB_UP = -0.52;
/** Pedaliera rispetto al centro del posto di guida (frizione a sinistra, acceleratore a destra = −X). */
const PEDAL_X = { clutch: 0.13, brake: -0.02, gas: -0.15 };
/** Mani sulla corona: «9 e 15», 75° dalla sommità. */
const GRIP_ANGLE = 1.31;

/**
 * Misure ricavate dalla scheda del mezzo: profili, archi passaruota, abitacolo, posto di guida di riferimento,
 * volante e cruscotto. Usate sia per costruire la scocca sia per far sedere i conducenti.
 */
export function carLayout(kind, s) {
  const C = CAR_SHAPE[kind] || CAR_SHAPE.car;
  const L = s.len, W = s.wid, k = s.h / 1.45, r = s.wheelR;
  const rear = -L / 2, front = L / 2;
  const gFront = front - C.hood, gRear = rear + C.trunk;
  const roofY = s.h;
  const o = {
    kind, C, L, W, k, r, rear, front, gFront, gRear, roofY,
    wb: L / 2 - 0.72,
    // Raggio reale dei passaruota: 9 cm d'aria sopra la gomma (8,5 sulla sportiva)
    archR: r + (kind === 'sport' ? 0.095 : 0.102),
    // Parafanghi anteriori larghi abbastanza da contenere la ruota sterzata a fondo (2 cm di margine)
    wF: 0.285 + 0.435 * r, // ruota sterzata a fondo con beccheggio e rollio: almeno 1 cm dal pannello centrale
    wQ: 0.3,
    door: 0.14,
    cz0: gRear + 0.05,
    cz1: gFront - 0.05,
    bottom: C.bottom,
    floorTop: C.bottom + 0.06,
    driverX: W / 2 - 0.5,
    roofF: gFront - C.ws,
    roofR: gRear + C.rr,
    glassBase: 0.94 * k,
    topPts: [[rear, 0.74 * k], [rear + 0.22, 0.9 * k], [gRear, 0.95 * k], [gFront, 0.95 * k], [front - 0.25, 0.8 * k], [front, 0.66 * k]],
  };
  o.beltY = 0.95 * k + BEV;
  o.glassPts = [[gRear, o.glassBase], [o.roofR, roofY - 0.05], [o.roofF, roofY - 0.04], [gFront, o.glassBase]];
  o.arches = [{ z: o.wb, front: true }, { z: -o.wb, front: false }];
  o.top = (z) => interp(o.topPts, z);
  // Spazio per la testa: 10 cm sotto il tetto (3 sotto il cielo dell'abitacolo), sotto i vetri inclinati 6 cm
  o.roofAt = (z) => Math.min(roofY - 0.1, interp(o.glassPts, z) - 0.06);
  o.wsY = (z) => interp([[o.roofF, roofY - 0.04], [gFront, o.glassBase]], z);
  o.wsZ = (y) => gFront - (y - o.glassBase) / Math.max(1e-6, roofY - 0.04 - o.glassBase) * C.ws;
  o.archAt = (z, R = o.archR) => o.arches.find((a) => Math.abs(z - a.z) < R) || null;
  o.archY = (z, R = o.archR) => {
    const a = o.archAt(z, R);
    return a ? r + Math.sqrt(R * R - (z - a.z) * (z - a.z)) : -Infinity;
  };
  // Pedaliera: dietro la paratia e fuori dal passaruota anteriore
  o.zPed = Math.min(o.cz1, o.wb - o.archR) - 0.1;
  o.padY = o.floorTop + 0.09;
  // Conducente di riferimento (scala 1): volante, cruscotto e sedile del passeggero si regolano su di lui
  const ref = fitDriver(o, 1, false);
  o.ref = ref;
  const shY = ref.hip.y + 0.08 + 0.405 * Math.cos(ref.rec), shZ = ref.hip.z - 0.405 * Math.sin(ref.rec);
  o.wheelC = new THREE.Vector3(o.driverX, shY - 0.12, shZ + 0.53);
  o.wheelN = new THREE.Vector3(0, -Math.sin(WHEEL_TILT), Math.cos(WHEEL_TILT)); // asse del piantone (verso il cruscotto)
  o.dashZ = o.wheelC.z + 0.12;
  // Ginocchio del conducente di riferimento: il cruscotto resta sopra
  const py = ref.hip.y - 0.02, pz = ref.hip.z, ay = o.floorTop + 0.1, az = o.zPed - 0.14;
  const dy = ay - py, dz = az - pz, dist = Math.hypot(dy, dz);
  const along = (0.45 * 0.45 - 0.41 * 0.41 + dist * dist) / (2 * dist);
  const hk = Math.sqrt(Math.max(0, 0.45 * 0.45 - along * along));
  const kneeY = py + (dy / dist) * along + (dz / dist) * hk;
  o.kneeZ = pz + (dz / dist) * along - (dy / dist) * hk;
  o.dashBottom = Math.min(o.beltY - 0.14, Math.max(o.beltY - 0.34, kneeY + 0.12));
  o.consoleTop = ref.hip.y + 0.04;
  o.lever = new THREE.Vector3(0, o.consoleTop + 0.03, ref.hip.z + 0.42);
  return o;
}

/**
 * Posto di guida per un conducente di scala s: i piedi sui pedali, il bacino alla distanza giusta dalla pedaliera
 * e la testa sempre sotto il tetto (prima abbassa il sedile, poi reclina lo schienale, poi abbassa ancora).
 * Ritorna { s, female, rec, hip, eye, meshPos } nel riferimento dell'abitacolo (meshPos = origine del modello).
 */
export function fitDriver(o, s, female) {
  const C = o.C;
  const ankleY = o.floorTop + 0.1 * s;
  const zA = o.zPed - 0.14 * s;
  const crown = (rec) => s * (0.35 + 0.55 * Math.cos(rec));
  const hipZ = (hy) => {
    const dy = Math.max(0, hy - 0.02 * s - ankleY);
    const d = (0.95 - 0.25 * dy / (0.86 * s)) * 0.86 * s;
    return zA - Math.sqrt(Math.max(0.04 * s * s, d * d - dy * dy));
  };
  const headZ = (hy, rec) => hipZ(hy) - 0.55 * s * Math.sin(rec);
  const hiHip = o.floorTop + C.hipRise * s, loHip = o.floorTop + 0.1 * s;
  let rec = C.rec0, hy = hiHip;
  for (let i = 0; i < 4; i++) hy = Math.min(hiHip, o.roofAt(headZ(hy, rec)) - crown(rec));
  if (hy < loHip) {
    hy = loHip;
    for (let i = 0; i < 4; i++) {
      const room = o.roofAt(headZ(hy, rec)) - hy - 0.35 * s;
      rec = clamp(Math.acos(clamp(room / (0.55 * s), -1, 1)), C.rec0, C.recMax);
    }
    for (let i = 0; i < 4; i++) hy = Math.max(o.floorTop + 0.02 * s, Math.min(loHip, o.roofAt(headZ(hy, rec)) - crown(rec)));
  }
  const hip = new THREE.Vector3(o.driverX, hy, hipZ(hy));
  const psi = 0.04 - 0.15 * rec; // inclinazione della testa (animatore: headX = 0.04 + 0.85·rec sulla schiena reclinata)
  const eye = new THREE.Vector3(
    hip.x,
    hy + s * (0.08 + 0.55 * Math.cos(rec) + 0.126 * Math.cos(psi) - 0.09 * Math.sin(psi)),
    hip.z + s * (-0.55 * Math.sin(rec) + 0.126 * Math.sin(psi) + 0.09 * Math.cos(psi)),
  );
  return { s, female: !!female, rec, hip, eye, meshPos: new THREE.Vector3(hip.x, hy - 0.95 * s, hip.z) };
}

/**
 * Divanetto posteriore (solo city car, berline e SUV): profondità bz0..bz1 e altezza del cuscino. null se non c'è
 * spazio (il divanetto disegnato in buildCarBody usa le stesse misure).
 */
export function rearBench(o) {
  if (!o.C.rearSeat) return null;
  const bz0 = o.cz0 + 0.16, bz1 = Math.min(o.cz0 + 0.66, o.ref.hip.z - 0.6);
  if (bz1 - bz0 <= 0.3) return null;
  const bh = 0.27 + (o.kind === 'suv' ? 0.04 : 0);
  return { bz0, bz1, bh, top: o.floorTop + bh };
}

/**
 * Posto di un passeggero di scala s (multiplayer): 1 = accanto al conducente (sedile come il suo, specchiato),
 * 2 = dietro al passeggero, 3 = dietro al conducente. Ritorna { s, rec, hip, eye, meshPos, pose } nel riferimento
 * dell'abitacolo, oppure null se il posto non c'è. pose = bersagli dell'animatore (stato 'drive', come driverPose):
 * piedi appoggiati sul pianale, mani sulle cosce, schiena sullo schienale.
 */
export function passengerFit(o, s, female, seat) {
  let rec, hip, footZ;
  if (seat <= 1) {
    const f = fitDriver(o, s, female);
    rec = f.rec;
    hip = f.hip.clone();
    hip.x = -o.driverX;
    footZ = o.zPed - 0.16 * s;
  } else {
    const b = rearBench(o);
    if (!b) return null;
    const x = (seat === 2 ? -1 : 1) * Math.max(0.3, o.driverX - 0.04);
    const crown = (r) => s * (0.35 + 0.55 * Math.cos(r));
    const hy0 = b.top + 0.085 * s;
    // Testa sotto il tetto (sulle berline il lunotto scende presto): dal fondo del divanetto in avanti si cerca il
    // primo punto in cui la testa ci sta con lo schienale meno reclinato; altrimenti il punto con più spazio,
    // affondando un po' nel cuscino.
    let pick = null, spare = -Infinity;
    for (let hz = b.bz0 + 0.11 * s; hz <= b.bz1 - 0.06 && !(pick && pick.fits); hz += 0.03) {
      for (let r = 0.12; r <= o.C.recMax + 1e-6; r += 0.06) {
        const free = o.roofAt(hz - 0.55 * s * Math.sin(r)) - (hy0 + crown(r));
        if (free >= 0) { pick = { hz, rec: r, fits: true, free }; break; }
        if (free > spare) { spare = free; pick = { hz, rec: r, fits: false, free }; }
      }
    }
    if (!pick) pick = { hz: b.bz0 + 0.11 * s, rec: 0.22, fits: false, free: 0 };
    rec = pick.rec;
    const hy = pick.fits ? hy0 : Math.max(b.top - 0.07, hy0 + pick.free);
    hip = new THREE.Vector3(x, hy, pick.hz);
    footZ = Math.min(pick.hz + 0.5 * s, o.ref.hip.z - 0.32);
  }
  const footY = o.floorTop + 0.1 * s;
  const psi = 0.04 - 0.15 * rec;
  const eye = new THREE.Vector3(
    hip.x,
    hip.y + s * (0.08 + 0.55 * Math.cos(rec) + 0.126 * Math.cos(psi) - 0.09 * Math.sin(psi)),
    hip.z + s * (-0.55 * Math.sin(rec) + 0.126 * Math.sin(psi) + 0.09 * Math.cos(psi)),
  );
  const rel = (x, y, z) => [x / s, (y - hip.y) / s, (z - hip.z) / s];
  const pose = {
    rec,
    legL: rel(-0.11 * s, footY, footZ), legR: rel(0.11 * s, footY, footZ),
    armL: [-0.15, 0.06, 0.3], armR: [0.15, 0.06, 0.3],
    footL: 0.35, footR: 0.35, rollL: -1.35, rollR: 1.35,
  };
  return { s, female: !!female, rec, hip, eye, meshPos: new THREE.Vector3(hip.x, hip.y - 0.95 * s, hip.z), pose };
}

/** Rotazione delle mani sul volante (rad): lo seguono fino a circa 45°, poi la corona scorre tra le dita (al massimo 68°). */
export function wheelHands(steer) {
  const a = -steer * 2.4, k = Math.abs(a);
  return k <= 0.75 ? a : Math.sign(a) * (0.75 + 0.45 * (1 - Math.exp(-(k - 0.75) / 0.45)));
}

/** Punto della corona del volante (angolo dalla sommità, + verso +X) nel riferimento dell'abitacolo. */
function rimPoint(o, angle, rot, out) {
  const x = RIM_R * Math.sin(angle), y = RIM_R * Math.cos(angle), z = -0.025;
  const c = Math.cos(rot), sn = Math.sin(rot);
  const x1 = x * c - y * sn, y1 = x * sn + y * c;
  const ct = Math.cos(WHEEL_TILT), st = Math.sin(WHEEL_TILT);
  return out.set(o.wheelC.x + x1, o.wheelC.y + y1 * ct - z * st, o.wheelC.z + y1 * st + z * ct);
}

const _p = new THREE.Vector3();
/**
 * Bersagli della posa di guida (characters.js, stato 'drive') in unità del modello rispetto al bacino:
 * piede destro su acceleratore/freno, sinistro sulla frizione (manuale) o sul poggiapiede, mani sulla corona
 * che segue il volante, mano destra sul pomello durante la cambiata e sulla leva del freno a mano quando la tiri.
 * st: { steer, gas, brake, footBrake, clutch, shift (0..1), knob: Vector3, manual, hb (0..1), hbGrip: Vector3 }
 */
export function driverPose(o, fit, st, d = {}) {
  const s = fit.s, h = fit.hip;
  const rel = (p, key) => {
    const a = d[key] || (d[key] = [0, 0, 0]);
    a[0] = (p.x - h.x) / s; a[1] = (p.y - h.y) / s; a[2] = (p.z - h.z) / s;
    return a;
  };
  d.rec = fit.rec;
  const fb = clamp(st.footBrake || 0, 0, 1);
  const press = lerp(st.gas || 0, st.brake || 0, fb);
  _p.set(o.driverX + lerp(PEDAL_X.gas, PEDAL_X.brake, fb), o.padY + 0.01 * press + 0.01 * s, o.zPed + 0.065 * press - 0.14 * s);
  rel(_p, 'legL');
  d.footL = 0.5 - 0.3 * press;
  if (st.manual) {
    const c = clamp(st.clutch || 0, 0, 1);
    _p.set(o.driverX + PEDAL_X.clutch, o.padY + 0.01 * c + 0.01 * s, o.zPed + 0.065 * c - 0.14 * s);
    d.footR = 0.5 - 0.3 * c;
  } else {
    _p.set(o.driverX + 0.22, o.padY + 0.01 * s, o.zPed - 0.03 - 0.14 * s); // poggiapiede
    d.footR = 0.45;
  }
  rel(_p, 'legR');
  const rot = wheelHands(st.steer || 0);
  rel(rimPoint(o, -GRIP_ANGLE, rot, _p), 'armL');
  rel(rimPoint(o, GRIP_ANGLE, rot, _p), 'armR');
  d.rollL = -1.2;
  d.rollR = 1.2;
  const w = clamp(st.shift || 0, 0, 1);
  if (w > 0 && st.knob) {
    _p.set(st.knob.x + 0.01, st.knob.y + 0.035, st.knob.z - 0.02);
    const a = d.armL;
    a[0] = lerp(a[0], (_p.x - h.x) / s, w);
    a[1] = lerp(a[1], (_p.y - h.y) / s, w);
    a[2] = lerp(a[2], (_p.z - h.z) / s, w);
    d.rollL = lerp(-1.2, -0.25, w);
  }
  // Freno a mano: la mano destra lascia il volante e impugna la leva (ha la precedenza sulla cambiata)
  const hw = clamp(st.hb || 0, 0, 1);
  if (hw > 0 && st.hbGrip) {
    _p.set(st.hbGrip.x + 0.012, st.hbGrip.y + 0.028, st.hbGrip.z);
    const a = d.armL;
    a[0] = lerp(a[0], (_p.x - h.x) / s, hw);
    a[1] = lerp(a[1], (_p.y - h.y) / s, hw);
    a[2] = lerp(a[2], (_p.z - h.z) / s, hw);
    d.rollL = lerp(d.rollL, -0.55, hw);
  }
  d.lean = st.lean || null; // busto verso il vano portaoggetti o il finestrino (glovebox.js)
  return d;
}

/** Ascisse di campionamento dei profili (vertici, archi passaruota fitti, bordi degli archi). */
function sampleZ(o, z0, z1, R) {
  const set = [z0, z1];
  for (const [z] of o.topPts) set.push(z);
  for (let z = z0; z < z1; z += 0.08) set.push(z);
  for (const a of o.arches) {
    for (const e of [-R - 0.003, -R + 0.003, R - 0.003, R + 0.003]) set.push(a.z + e);
    for (let z = a.z - R - 0.03; z < a.z + R + 0.03; z += 0.025) set.push(z);
  }
  const zs = set.filter((z) => z >= z0 && z <= z1).sort((a, b) => a - b);
  const out = [];
  for (const z of zs) if (!out.length || z - out[out.length - 1] > 0.0015) out.push(z);
  out[out.length - 1] = z1;
  return out;
}

/** Pannello esterno: fascia tra low(z) e top(z) per z in [z0, z1], estrusa tra xa e xb. */
function panelGeo(o, z0, z1, top, low, xa, xb, R) {
  const zs = sampleZ(o, z0, z1, R);
  const pts = zs.map((z) => [z, top(z)]);
  for (let i = zs.length - 1; i >= 0; i--) pts.push([zs[i], Math.min(low(zs[i]), top(zs[i]) - 0.02)]);
  return prismGeo(pts, xa, xb, BEV);
}

/** Pannello unito e centrato sul proprio baricentro (le ammaccature lo inclinano attorno al suo centro). */
function paintPiece(parent, geos, material, name) {
  const geo = mergeGeometries(geos);
  geo.computeBoundingBox();
  const c = geo.boundingBox.getCenter(new THREE.Vector3());
  geo.translate(-c.x, -c.y, -c.z);
  geo.computeBoundingSphere();
  const m = new THREE.Mesh(geo, material);
  m.position.copy(c);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** Quadro strumenti: tachimetro, contagiri, marcia, contachilometri e benzina (canvas 256×128). */
function dial(g, cx, cy, R, frac, max, step, labelEvery, redFrom) {
  const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
  g.lineWidth = 2;
  g.strokeStyle = '#323844';
  g.beginPath(); g.arc(cx, cy, R, a0, a1); g.stroke();
  if (redFrom != null) {
    g.strokeStyle = '#c3262e'; g.lineWidth = 4;
    g.beginPath(); g.arc(cx, cy, R - 3, a0 + (a1 - a0) * redFrom, a1); g.stroke();
  }
  g.font = '600 9px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const n = Math.round(max / step);
  for (let i = 0; i <= n; i++) {
    const a = a0 + (a1 - a0) * (i / n), major = i % labelEvery === 0;
    const ca = Math.cos(a), sa = Math.sin(a);
    g.strokeStyle = '#d4dbe4'; g.lineWidth = major ? 2 : 1;
    g.beginPath(); g.moveTo(cx + ca * (R - (major ? 9 : 5)), cy + sa * (R - (major ? 9 : 5))); g.lineTo(cx + ca * (R - 1), cy + sa * (R - 1)); g.stroke();
    if (major) { g.fillStyle = '#d4dbe4'; g.fillText(String(Math.round(i * step)), cx + ca * (R - 17), cy + sa * (R - 17)); }
  }
  const a = a0 + (a1 - a0) * clamp(frac, 0, 1);
  g.strokeStyle = '#ff5b2a'; g.lineWidth = 2.5;
  g.beginPath(); g.moveTo(cx - Math.cos(a) * 6, cy - Math.sin(a) * 6); g.lineTo(cx + Math.cos(a) * (R - 6), cy + Math.sin(a) * (R - 6)); g.stroke();
  g.fillStyle = '#1d2129'; g.beginPath(); g.arc(cx, cy, 5, 0, Math.PI * 2); g.fill();
}

export function drawCluster(canvas, d) {
  const g = canvas.getContext('2d');
  g.fillStyle = '#05060a';
  g.fillRect(0, 0, 256, 128);
  const mph = d.unit === 'mph';
  const v = Math.abs(d.speed || 0) * (mph ? 2.23694 : 3.6);
  dial(g, 62, 62, 54, v / (mph ? 160 : 260), mph ? 160 : 260, 10, mph ? 2 : 4, null);
  dial(g, 194, 62, 54, d.rpm || 0, 8, 0.5, 2, 0.8);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#f2f5f8'; g.font = '700 15px Arial, sans-serif';
  g.fillText(String(Math.round(v)), 62, 90);
  g.fillStyle = '#8b94a3'; g.font = '600 8px Arial, sans-serif';
  g.fillText(mph ? 'mph' : 'km/h', 62, 104);
  g.fillText('x1000 rpm', 194, 100);
  g.fillStyle = '#6fe0ff'; g.font = '700 28px Arial, sans-serif';
  g.fillText(d.gear || 'N', 128, 50);
  // Spie delle frecce (verdi, lampeggiano con le frecce) e delle quattro frecce
  if (d.blink) {
    for (const [on, sx] of [[d.blink.l, -1], [d.blink.r, 1]]) {
      g.fillStyle = on ? '#3ef06a' : '#16301e';
      g.beginPath();
      g.moveTo(128 + sx * 34, 18); g.lineTo(128 + sx * 22, 10); g.lineTo(128 + sx * 22, 26);
      g.closePath(); g.fill();
    }
    if (d.blink.hazard) { g.fillStyle = d.blink.l ? '#ff4a3a' : '#3a1512'; g.beginPath(); g.moveTo(128, 9); g.lineTo(122, 21); g.lineTo(134, 21); g.closePath(); g.fill(); }
  }
  // Benzina
  if (d.fuel != null) {
    g.strokeStyle = '#5b6372'; g.lineWidth = 1;
    g.strokeRect(108.5, 77.5, 40, 6);
    g.fillStyle = d.fuel < 15 ? '#ff4a3a' : '#e8edf2';
    g.fillRect(110, 79, 37 * clamp(d.fuel / 100, 0, 1), 3);
  }
  // Contachilometri
  g.fillStyle = '#0c1016'; g.fillRect(96, 104, 64, 16);
  g.fillStyle = '#e9eef3'; g.font = '600 11px Consolas, monospace';
  const dist = (d.odo || 0) / (mph ? 1609.344 : 1000);
  g.fillText(String(Math.floor(dist) % 1000000).padStart(6, '0') + (mph ? ' mi' : ' km'), 128, 112.5);
}

/** Seduta (blocco fino al pianale) e schienale reclinabile con poggiatesta, regolati su un conducente. */
function makeSeat(material, width) {
  const cushion = new THREE.Mesh(new THREE.BoxGeometry(width, 1, 0.5), material);
  const back = new THREE.Group();
  const geo = mergeGeometries([
    new THREE.BoxGeometry(width, 0.62, 0.12).translate(0, 0.36, -0.18),
    new THREE.BoxGeometry(width - 0.08, 0.06, 0.1).translate(0, 0.07, -0.2),
    new THREE.BoxGeometry(width * 0.52, 0.18, 0.1).translate(0, 0.8, -0.17),
    new THREE.BoxGeometry(0.02, 0.12, 0.02).translate(-0.06, 0.67, -0.17),
    new THREE.BoxGeometry(0.02, 0.12, 0.02).translate(0.06, 0.67, -0.17),
  ]);
  const backMesh = new THREE.Mesh(geo, material);
  back.add(backMesh);
  for (const m of [cushion, backMesh]) { m.castShadow = false; m.receiveShadow = true; m.userData.noDeform = true; }
  return { cushion, back };
}

function fitSeat(seat, o, fit, x) {
  const s = fit.s, h = fit.hip;
  const top = Math.max(o.floorTop + 0.04, h.y - 0.085 * s);
  seat.cushion.scale.y = top - o.floorTop;
  seat.cushion.position.set(x, (top + o.floorTop) / 2, h.z + 0.13 * s);
  seat.back.position.set(x, h.y, h.z);
  seat.back.rotation.set(-fit.rec, 0, 0);
  seat.back.scale.set(1, s, s);
}

/**
 * Costruisce scocca, interni e abitacolo di un'auto dentro `group` (le ruote le aggiunge il chiamante).
 * Ritorna { shell, layout, cockpit, rig }: shell = carrozzeria e interni (beccheggio, rollio, assetto),
 * cockpit = parti della prima persona, rig = volante, leva del cambio, pedali e sedile del conducente.
 */
export function buildCarBody(group, kind, s, m) {
  const o = carLayout(kind, s);
  const { W, k, r, rear, front, gFront, gRear, roofY, wb, archR, wF, wQ, door, cz0, cz1, floorTop } = o;
  const shell = new THREE.Group();
  shell.name = 'shell';
  group.add(shell);
  const Rp = archR + BEV;
  const bottomS = o.bottom + BEV;
  const low = (z) => Math.max(bottomS, o.archY(z, Rp));
  const flatLow = () => bottomS;
  const bulgeR = Rp + 0.02;
  const fenderTop = (z) => smax(o.top(z), o.archY(z, bulgeR), 0.05);
  const xH = W / 2 - wF, xQ = W / 2 - wQ, xD = W / 2 - door;

  // ---- Carrozzeria: cofano e parafanghi, portiere, coda e fiancate posteriori ----
  const front3 = [panelGeo(o, cz1, front, o.top, flatLow, -xH, xH, Rp)];
  const rear3 = [panelGeo(o, rear, cz0, o.top, flatLow, -xQ, xQ, Rp)];
  for (const sx of [-1, 1]) {
    front3.push(panelGeo(o, cz1, front, fenderTop, low, sx > 0 ? xH - BEV : -W / 2, sx > 0 ? W / 2 : -xH + BEV, Rp));
    rear3.push(panelGeo(o, rear, cz0, fenderTop, low, sx > 0 ? xQ - BEV : -W / 2, sx > 0 ? W / 2 : -xQ + BEV, Rp));
    paintPiece(shell, [panelGeo(o, cz0, cz1, o.top, low, sx > 0 ? xD : -W / 2, sx > 0 ? W / 2 : -xD, Rp)], m.paint, sx > 0 ? 'doorL' : 'doorR');
  }
  paintPiece(shell, front3, m.paint, 'front');
  paintPiece(shell, rear3, m.paint, 'rear');
  // Vetri, tetto
  const cabin = new THREE.Mesh(extrudeProfile(o.glassPts, W - 0.34, 0.04), m.glass);
  shell.add(cabin);
  const roofLen = o.roofF - o.roofR;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(W - 0.3, 0.05, roofLen + 0.04), m.paint);
  roof.position.set(0, roofY - 0.01, (o.roofF + o.roofR) / 2);
  roof.castShadow = true;
  shell.add(roof);
  // Paraurti, griglia, luci, targa, specchietti, maniglie
  for (const z of [front + 0.04, rear - 0.04]) {
    const bump = new THREE.Mesh(new THREE.BoxGeometry(W - 0.02, 0.16, 0.12), m.black);
    bump.position.set(0, 0.34, z);
    shell.add(bump);
  }
  const grille = new THREE.Mesh(new THREE.BoxGeometry(W * 0.45, 0.14, 0.02), m.black);
  grille.position.set(0, 0.55 * k, front + 0.07);
  shell.add(grille);
  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.04), m.headMat);
    hl.position.set(sx * (W / 2 - 0.3), 0.62 * k, front + 0.075); // oltre lo smusso: fari e fanali sempre visibili
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.04), m.tailMat);
    tl.position.set(sx * (W / 2 - 0.28), 0.7 * k, rear - 0.075);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.07), m.paint);
    mirror.position.set(sx * (W / 2 + 0.04), 0.98 * k, gFront - 0.15);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.03, 0.14), m.chrome);
    handle.position.set(sx * (W / 2 - 0.02), 0.82 * k, 0.1);
    shell.add(hl, tl, mirror, handle);
  }

  // ---- Dettagli esterni (uniti per materiale) ----
  const D = new DetailBatch();
  const plastic = std(0x111214, { roughness: 0.75 });
  // Frecce: un materiale per lato (sinistra = +x con il muso verso +z): si accendono cambiando solo l'emissione
  const amberL = new THREE.MeshStandardMaterial({ color: 0xffa21f, emissive: 0xff7a00, emissiveIntensity: 0.25, roughness: 0.2 });
  const amberR = amberL.clone();
  const midZ = (gFront + gRear) / 2;
  const doors4 = kind === 'car' || kind === 'suv';
  const doorLines = doors4 ? [cz1, midZ + 0.05, cz0] : [cz1, cz0];
  for (const sx of [-1, 1]) {
    // Bordo in plastica dei passaruota (il bordo interno coincide con l'arco: nessun contatto con la gomma)
    for (const a of o.arches) D.add(plastic, new THREE.TorusGeometry(archR + 0.032, 0.032, 6, 22, Math.PI), sx * (W / 2 - 0.018), r, a.z, 0, Math.PI / 2, 0);
    // Minigonne tra i passaruota
    D.add(plastic, new THREE.BoxGeometry(0.05, 0.09, Math.max(0.3, 2 * wb - 2 * (archR + 0.08))), sx * (W / 2 - 0.005), o.bottom + 0.06, 0);
    // Montante centrale nero tra i finestrini
    D.add(plastic, new THREE.BoxGeometry(0.035, Math.max(0.2, roofY - o.glassBase - 0.06), 0.11), sx * (W / 2 - 0.125), (o.glassBase + roofY) / 2, midZ + (kind === 'suv' ? -0.2 : 0.05));
    // Montanti anteriori e posteriori in tinta (bordi del parabrezza e del lunotto)
    for (const [za, ya, zb, yb] of [[gFront, o.glassBase + 0.04, o.roofF, roofY - 0.045], [gRear, o.glassBase + 0.04, o.roofR, roofY - 0.05]]) {
      const len = Math.hypot(yb - ya, zb - za);
      D.add(m.paint, new THREE.BoxGeometry(0.06, len, 0.05), sx * (W / 2 - 0.15), (ya + yb) / 2, (za + zb) / 2, Math.atan2(zb - za, yb - ya), 0, 0);
    }
    // Modanatura cromata sotto i finestrini
    D.add(m.chrome, new THREE.BoxGeometry(0.02, 0.022, Math.max(0.5, gFront - gRear)), sx * (W / 2 + 0.006), 0.93 * k, midZ);
    // Linee delle portiere: partono sopra il passaruota
    for (const z of doorLines) {
      const y0 = Math.max(o.bottom + 0.08, o.archY(z, archR + 0.03) + 0.02), y1 = o.beltY - 0.07;
      if (y1 - y0 > 0.08) D.add(plastic, new THREE.BoxGeometry(0.012, y1 - y0, 0.014), sx * (W / 2 + 0.004), (y0 + y1) / 2, z);
    }
    // Frecce anteriori, ripetitori laterali (dietro il passaruota anteriore) e frecce posteriori accanto ai fanali
    const amber = sx > 0 ? amberL : amberR;
    D.add(amber, new THREE.BoxGeometry(0.09, 0.05, 0.03), sx * (W / 2 - 0.09), 0.6 * k, front + 0.075);
    D.add(amber, new THREE.BoxGeometry(0.02, 0.03, 0.08), sx * (W / 2 + 0.008), Math.max(0.78 * k, r + archR + 0.06), wb - archR - 0.14);
    D.add(amber, new THREE.BoxGeometry(0.08, 0.045, 0.03), sx * (W / 2 - 0.07), 0.7 * k, rear - 0.075);
    // Fendinebbia nel paraurti (si accendono con i fari)
    D.add(m.headMat, new THREE.CylinderGeometry(0.045, 0.045, 0.03, 14), sx * (W / 2 - 0.32), 0.33, front + 0.105, Math.PI / 2, 0, 0);
    // Spazzole tergicristallo
    D.add(plastic, new THREE.BoxGeometry(0.48, 0.014, 0.02), sx * 0.27, 0.955 * k + BEV - 0.005, gFront - 0.06, 0, 0, sx * 0.08);
  }
  // Scarico (doppio sulle sportive), antenna, estrattore posteriore e barre sul tetto del SUV
  const pipes = kind === 'sport' ? [-0.35, -0.22, 0.22, 0.35] : [W / 2 - 0.4];
  for (const x of pipes) D.add(m.chrome, new THREE.CylinderGeometry(0.042, 0.048, 0.16, 12), x, 0.26, rear - 0.1, Math.PI / 2, 0, 0);
  D.add(plastic, new THREE.CylinderGeometry(0.006, 0.01, 0.32, 6), 0, roofY + 0.15, o.roofR - 0.05, -0.35, 0, 0);
  if (kind === 'sport') D.add(plastic, new THREE.BoxGeometry(W * 0.8, 0.06, 0.2), 0, 0.22, rear - 0.05, -0.25, 0, 0);
  if (kind === 'suv') for (const sx of [-1, 1]) D.add(m.chrome, new THREE.BoxGeometry(0.04, 0.05, roofLen * 0.95), sx * (W / 2 - 0.25), roofY + 0.04, roof.position.z);
  if (kind === 'sport') D.add(m.paint, new THREE.BoxGeometry(W * 0.75, 0.03, 0.22), 0, 0.97 * k + 0.08, rear + 0.12, 0.12, 0, 0); // spoiler
  // Portatarga davanti e dietro: la targa (plateart.js) si aggancia alla plastica dei paraurti e la segue
  const plates = [[front + 0.105, 0], [rear - 0.105, Math.PI]].map(([z, ry]) => plateMount(D, plastic, 'car', { x: 0, y: 0.36, z, rx: 0, ry }));
  D.build(shell).find((q) => q.material === plastic).userData.plateMounts = plates;

  // ---- Interni (scuri, non si deformano) ----
  const I = new DetailBatch();
  const trim = std(0x1c1d21, { roughness: 0.8, side: THREE.DoubleSide });
  const carpet = std(0x151618, { roughness: 1 });
  const fabric = std(0x2a2c31, { roughness: 0.95 });
  const liner = std(0x9a968e, { roughness: 1, side: THREE.DoubleSide });
  const well = std(0x0b0b0d, { roughness: 0.95, side: THREE.DoubleSide });
  // Passaruota: guscio scuro attorno alla ruota (visibile da fuori) e gobba nell'abitacolo, con la parete interna
  for (const a of o.arches) {
    const R = archR - 0.004;
    const alpha = Math.asin(clamp((r - o.bottom) / R, 0, 1));
    for (const sx of [-1, 1]) {
      const xin = W / 2 - (a.front ? wF : wQ) + 0.003, xout = W / 2 - 0.004;
      const cyl = new THREE.CylinderGeometry(R, R, xout - xin, 26, 1, true, -alpha, Math.PI + 2 * alpha);
      cyl.rotateZ(Math.PI / 2);
      I.add(well, cyl, sx * (xin + xout) / 2, r, a.z);
      const disc = new THREE.Shape();
      disc.moveTo(R * Math.cos(-alpha), R * Math.sin(-alpha));
      disc.absarc(0, 0, R, -alpha, Math.PI + alpha, false);
      disc.closePath();
      const dg = new THREE.ShapeGeometry(disc, 10);
      dg.rotateY(-Math.PI / 2);
      I.add(well, dg, sx * xin, r, a.z);
    }
  }
  // Pianale: più stretto dove ci sono le gobbe dei passaruota
  const xs = xD - 0.002;
  const cuts = [cz0, cz1];
  for (const a of o.arches) cuts.push(a.z - archR, a.z + archR);
  const zc = cuts.filter((z) => z >= cz0 && z <= cz1).sort((p, q) => p - q);
  for (let i = 0; i < zc.length - 1; i++) {
    const z0 = zc[i], z1 = zc[i + 1];
    if (z1 - z0 < 0.005) continue;
    const a = o.archAt((z0 + z1) / 2);
    const hw = a ? W / 2 - (a.front ? wF : wQ) : xs;
    I.add(carpet, new THREE.BoxGeometry(2 * hw, floorTop - o.bottom, z1 - z0), 0, (o.bottom + floorTop) / 2, (z0 + z1) / 2);
  }
  // Pannelli interni delle portiere (con il profilo delle gobbe) e braccioli
  const trimZs = sampleZ(o, cz0, cz1, archR);
  for (const sx of [-1, 1]) {
    const pts = trimZs.map((z) => [z, o.top(z) - 0.004]);
    for (let i = trimZs.length - 1; i >= 0; i--) pts.push([trimZs[i], Math.max(floorTop, o.archY(trimZs[i]) + 0.004)]);
    I.add(trim, flatGeo(pts, 0), sx * (xD - 0.003), 0, 0);
    I.add(trim, new THREE.BoxGeometry(0.07, 0.05, 0.46), sx * (xD - 0.035), o.ref.hip.y + 0.2, o.ref.hip.z + 0.12);
    I.add(trim, new THREE.BoxGeometry(0.05, 0.1, 0.4), sx * (xD - 0.025), o.beltY - 0.14, o.ref.hip.z + 0.25);
  }
  // Paratia del vano motore e parete posteriore (coprono le facce dei pannelli in tinta)
  const covers = [[cz1 - 0.004, xH, o.archAt(cz1), Math.min(o.top(cz1), o.wsY(cz1)) - 0.005], [cz0 + 0.004, xQ, o.archAt(cz0), o.top(cz0) - 0.005]];
  for (const [z, xi, arch, yTop] of covers) {
    const half = arch ? xi : xs;
    I.add(trim, new THREE.PlaneGeometry(2 * half, yTop - floorTop), 0, (yTop + floorTop) / 2, z);
    if (arch) {
      const y0 = o.archY(z) + 0.004;
      for (const sx of [-1, 1]) if (yTop - y0 > 0.01) I.add(trim, new THREE.PlaneGeometry(xs - xi, yTop - y0), sx * (xi + xs) / 2, (yTop + y0) / 2, z);
    }
  }
  // Rivestimenti interni dei montanti anteriori e posteriori (da dentro non si vede la lamiera in tinta)
  for (const sx of [-1, 1]) {
    for (const [za, ya, zb, yb] of [[gFront, o.glassBase + 0.04, o.roofF, roofY - 0.045], [gRear, o.glassBase + 0.04, o.roofR, roofY - 0.05]]) {
      const len = Math.hypot(yb - ya, zb - za);
      I.add(liner, new THREE.BoxGeometry(0.03, len, 0.085), sx * (W / 2 - 0.195), (ya + yb) / 2, (za + zb) / 2, Math.atan2(zb - za, yb - ya), 0, 0);
    }
  }
  // Cruscotto: profilo sotto il parabrezza; dove il passaruota anteriore entra nell'abitacolo la parte esterna è più corta
  const yT = o.beltY + 0.03;
  const zr = o.dashZ;
  const dashPts = (zf) => {
    const zm = clamp(o.wsZ(yT + 0.02) - 0.03, zr + 0.08, zf);
    const yF = Math.min(yT, o.wsY(zf) - 0.02);
    return [[zr, o.dashBottom], [zf, o.dashBottom], [zf, yF], [zm, yT], [zr + 0.04, yT], [zr, yT - 0.05]];
  };
  const archIn = o.archAt(cz1) && o.dashBottom < r + archR + 0.07;
  const zOut = archIn ? Math.max(zr + 0.15, wb - archR - 0.02) : cz1;
  // Vano portaoggetti davanti al passeggero: un incavo vero nella plancia (sportello, luce e contenuto in glovebox.js)
  const dashW = archIn ? xH : xs, dashB = 0.015;
  const glove = gloveLayout(o, dashPts(cz1), dashW, dashB);
  o.glove = glove;
  if (glove) {
    I.add(trim, prismGeo(dashPts(cz1), -dashW, glove.x0 + dashB, dashB), 0, 0, 0);
    I.add(trim, prismGeo(glove.pts, glove.x0, glove.x1, 0), 0, 0, 0);
    I.add(trim, prismGeo(dashPts(cz1), glove.x1 - dashB, dashW, dashB), 0, 0, 0);
  } else I.add(trim, prismGeo(dashPts(cz1), -dashW, dashW, dashB), 0, 0, 0);
  if (archIn) for (const sx of [-1, 1]) I.add(trim, prismGeo(dashPts(zOut), sx > 0 ? xH - 0.01 : -xs, sx > 0 ? xs : -xH + 0.01, 0.015), 0, 0, 0);
  // Palpebra del quadro strumenti e piantone dello sterzo
  // Il quadrante sta davanti alla faccia della plancia (z < zr), sotto una palpebra che sporge verso il guidatore
  const clusterY = o.wheelC.y + 0.135, clusterZ = zr - 0.022;
  I.add(trim, new THREE.BoxGeometry(0.36, 0.035, 0.17), o.driverX, clusterY + 0.085, zr - 0.03, -0.12, 0, 0);
  for (const sx of [-1, 1]) I.add(trim, new THREE.BoxGeometry(0.02, 0.15, 0.1), o.driverX + sx * 0.17, clusterY + 0.02, zr - 0.045);
  {
    const a = o.wheelC.clone().addScaledVector(o.wheelN, 0.03), b = o.wheelC.clone().addScaledVector(o.wheelN, 0.32);
    const col = new THREE.CylinderGeometry(0.03, 0.036, a.distanceTo(b), 12);
    col.rotateX(Math.PI / 2 + WHEEL_TILT);
    I.add(trim, col, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    // Leve dietro il volante (frecce e tergicristalli)
    for (const sx of [-1, 1]) I.add(trim, new THREE.BoxGeometry(0.13, 0.015, 0.015), o.driverX + sx * 0.09, o.wheelC.y + 0.01, o.wheelC.z + 0.09);
  }
  // Tunnel centrale con la base della leva del cambio
  const conZ0 = Math.max(cz0 + 0.3, o.ref.hip.z - 0.25);
  I.add(trim, new THREE.BoxGeometry(0.2, o.consoleTop - floorTop, zr + 0.05 - conZ0), 0, (o.consoleTop + floorTop) / 2, (conZ0 + zr + 0.05) / 2);
  I.add(trim, new THREE.BoxGeometry(0.2, 0.16, 0.24), 0, o.dashBottom - 0.04, zr + 0.06, 0.5, 0, 0);
  I.add(trim, new THREE.CylinderGeometry(0.05, 0.065, 0.05, 14), o.lever.x, o.consoleTop + 0.02, o.lever.z);
  // Sedile del passeggero (regolato sul conducente di riferimento) e divanetto posteriore
  const seatW = W < 1.75 ? 0.46 : 0.5;
  const pSeat = makeSeat(fabric, seatW);
  fitSeat(pSeat, o, o.ref, -o.driverX);
  shell.add(pSeat.cushion, pSeat.back);
  const bench = rearBench(o);
  if (bench) {
    const { bz0, bz1, bh } = bench;
    const hw = (o.archAt(bz0) || o.archAt(bz1) ? xQ : xs) - 0.03;
    I.add(fabric, new THREE.BoxGeometry(2 * hw, bh, bz1 - bz0), 0, floorTop + bh / 2, (bz0 + bz1) / 2);
    const backH = Math.min(0.5, o.roofAt(cz0 + 0.12) - floorTop - bh - 0.02);
    I.add(fabric, new THREE.BoxGeometry(2 * hw, backH, 0.12), 0, floorTop + bh + backH / 2 - 0.02, cz0 + 0.1, -0.22, 0, 0);
  }
  // Cielo dell'abitacolo
  const lin = new THREE.PlaneGeometry(W - 0.32, roofLen + 0.06);
  lin.rotateX(Math.PI / 2);
  I.add(liner, lin, 0, roofY - 0.07, (o.roofF + o.roofR) / 2);
  for (const mesh of I.build(shell, { noDeform: true })) mesh.castShadow = false;

  // ---- Sedile del conducente (si regola per chi guida) ----
  const seat = makeSeat(fabric, seatW);
  fitSeat(seat, o, o.ref, o.driverX);
  shell.add(seat.cushion, seat.back);

  // ---- Volante: corona, razze e mozzo in un'unica mesh che gira con lo sterzo ----
  const leather = std(0x17181b, { roughness: 0.55 });
  const pivot = new THREE.Group();
  pivot.position.copy(o.wheelC);
  pivot.rotation.x = WHEEL_TILT;
  const spin = new THREE.Group();
  {
    const W1 = new DetailBatch();
    W1.add(leather, new THREE.TorusGeometry(RIM_R, 0.019, 10, 36), 0, 0, 0);
    for (const a of [Math.PI / 2, -Math.PI / 2, Math.PI]) {
      const sp = new THREE.BoxGeometry(0.13, 0.03, 0.014);
      sp.translate(0.075, 0, 0.012);
      W1.add(leather, sp, 0, 0, 0, 0, 0, a);
    }
    W1.add(leather, new THREE.CylinderGeometry(0.055, 0.06, 0.05, 18), 0, 0, 0.02, Math.PI / 2, 0, 0);
    W1.add(m.chrome, new THREE.CylinderGeometry(0.018, 0.018, 0.006, 14), 0, 0, -0.008, Math.PI / 2, 0, 0);
    for (const mesh of W1.build(spin, { noDeform: true })) mesh.castShadow = false;
  }
  pivot.add(spin);
  shell.add(pivot);

  // ---- Leva del cambio ----
  const lever = new THREE.Group();
  lever.position.copy(o.lever);
  {
    const L1 = new DetailBatch();
    L1.add(m.chrome, new THREE.CylinderGeometry(0.009, 0.011, LEVER_LEN, 10).translate(0, LEVER_LEN / 2, 0), 0, 0, 0);
    L1.add(leather, new THREE.SphereGeometry(0.028, 14, 10).scale(1, 0.9, 1.15).translate(0, LEVER_LEN, 0), 0, 0, 0);
    L1.add(leather, new THREE.ConeGeometry(0.045, 0.07, 12, 1, true).translate(0, 0.035, 0), 0, 0, 0);
    for (const mesh of L1.build(lever, { noDeform: true })) mesh.castShadow = false;
  }
  shell.add(lever);

  // ---- Freno a mano: leva tra i sedili, dietro il cambio, perno in fondo; si alza quando lo tiri (mano destra) ----
  const hb = new THREE.Group();
  hb.position.set(0, o.consoleTop + 0.012, o.ref.hip.z + HB_PIVOT);
  hb.rotation.x = HB_REST;
  {
    const L2 = new DetailBatch();
    // asta in acciaio scuro, impugnatura in pelle e pulsante di sblocco cromato in punta
    L2.add(trim, new THREE.BoxGeometry(0.03, 0.022, HB_LEN).translate(0, 0.011, HB_LEN / 2), 0, 0, 0);
    L2.add(leather, new THREE.CylinderGeometry(0.019, 0.0175, 0.13, 14).rotateX(-Math.PI / 2).translate(0, 0.017, HB_LEN - 0.07), 0, 0, 0);
    L2.add(m.chrome, new THREE.CylinderGeometry(0.008, 0.008, 0.012, 12).rotateX(Math.PI / 2).translate(0, 0.017, HB_LEN + 0.004), 0, 0, 0);
    for (const mesh of L2.build(hb, { noDeform: true })) mesh.castShadow = false;
    // cuffia in pelle sul tunnel, ferma: la leva esce dalla sua fessura
    const B2 = new DetailBatch();
    B2.add(leather, new THREE.BoxGeometry(0.06, 0.02, 0.1), 0, o.consoleTop + 0.01, o.ref.hip.z + HB_PIVOT + 0.035);
    for (const mesh of B2.build(shell, { noDeform: true })) mesh.castShadow = false;
  }
  shell.add(hb);

  // ---- Prima persona: quadro strumenti, radio, pedaliera, specchietto interno ----
  const cg = new THREE.Group();
  cg.name = 'cockpit';
  const clusterCanvas = document.createElement('canvas');
  clusterCanvas.width = 256; clusterCanvas.height = 128;
  const clusterTex = new THREE.CanvasTexture(clusterCanvas);
  clusterTex.colorSpace = THREE.SRGBColorSpace;
  drawCluster(clusterCanvas, { speed: 0, rpm: 0, gear: 'P', odo: 0, unit: 'kmh', fuel: null });
  const cluster = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.14), new THREE.MeshBasicMaterial({ map: clusterTex, toneMapped: false }));
  cluster.position.set(o.driverX, clusterY, clusterZ);
  cluster.rotation.set(0.25, Math.PI, 0);
  cg.add(cluster);
  const radioTex = new THREE.CanvasTexture(radioCanvas('RADIO OFF'));
  radioTex.colorSpace = THREE.SRGBColorSpace;
  const radio = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.05), new THREE.MeshBasicMaterial({ map: radioTex, toneMapped: false }));
  const radioY = Math.min(yT - 0.09, (o.dashBottom + yT) / 2 + 0.04);
  radio.position.set(0, radioY, zr - 0.004);
  radio.rotation.y = Math.PI;
  cg.add(radio);
  const knobMat = std(0x2b2d32, { metalness: 0.5, roughness: 0.35 });
  const C1 = new DetailBatch();
  for (const sx of [-1, 1]) C1.add(knobMat, new THREE.CylinderGeometry(0.016, 0.018, 0.02, 16), sx * 0.13, radioY, zr - 0.012, Math.PI / 2, 0, 0);
  // Bocchette dell'aria e comandi del clima sotto la radio
  for (const x of [-0.07, 0.07]) C1.add(knobMat, new THREE.BoxGeometry(0.1, 0.035, 0.01), x, radioY + 0.055, zr - 0.006);
  for (const x of [-0.06, 0, 0.06]) C1.add(knobMat, new THREE.CylinderGeometry(0.014, 0.014, 0.016, 14), x, radioY - 0.06, zr - 0.01, Math.PI / 2, 0, 0);
  // Specchietto retrovisore interno
  const mirrorMat = new THREE.MeshStandardMaterial({ color: 0x9fb0bf, metalness: 0.9, roughness: 0.05 });
  const my = roofY - 0.15, mz = Math.min(o.roofF + 0.12, o.wsZ(my) - 0.04);
  C1.add(trim, new THREE.BoxGeometry(0.25, 0.075, 0.025), 0, my, mz);
  C1.add(mirrorMat, new THREE.BoxGeometry(0.23, 0.058, 0.004), 0, my, mz - 0.014);
  C1.add(trim, new THREE.CylinderGeometry(0.008, 0.008, 0.09, 8), 0, my + 0.07, mz + 0.01);
  for (const mesh of C1.build(cg, { noDeform: true })) mesh.castShadow = false;
  // Pedali sospesi: perno sotto il cruscotto, il pedale premuto ruota in avanti
  const pedalMat = std(0x2e3035, { metalness: 0.6, roughness: 0.45 });
  const pedals = {};
  for (const [name, dx, wdt] of [['clutch', PEDAL_X.clutch, 0.07], ['brake', PEDAL_X.brake, 0.08], ['gas', PEDAL_X.gas, 0.05]]) {
    const arm = 0.2;
    const pv = new THREE.Group();
    pv.position.set(o.driverX + dx, o.padY + arm, o.zPed + 0.03);
    const P1 = new DetailBatch();
    P1.add(pedalMat, new THREE.BoxGeometry(0.014, arm, 0.014).translate(0, -arm / 2, 0), 0, 0, 0);
    P1.add(pedalMat, new THREE.BoxGeometry(wdt, name === 'gas' ? 0.13 : 0.075, 0.014).translate(0, name === 'gas' ? -arm + 0.03 : -arm, -0.012), 0, 0, 0, -0.35, 0, 0);
    for (const mesh of P1.build(pv, { noDeform: true })) mesh.castShadow = false;
    cg.add(pv);
    pedals[name] = pv;
  }
  cg.traverse((c) => { if (c.isMesh) { c.castShadow = false; c.receiveShadow = true; c.userData.noDeform = true; } });
  cg.visible = false;
  shell.add(cg);

  const cockpit = {
    group: cg, wheel: spin, radioTex, radioCanvasText: 'RADIO OFF',
    cluster: clusterCanvas, clusterTex, drawn: 0,
    eye: o.ref.eye.clone(),
  };
  // Impugnature per le mani di chi guida (hands.js): corona a ore 9 e 3 (hands gira con wheelHands), pomello, freno a mano
  const hands = new THREE.Group();
  pivot.add(hands);
  const rim = (side, a) => {
    const s = Math.sin(a), c = Math.cos(a), up = a < 0 ? 1 : -1, k = 0.8; // k: palmo di lato alla corona, un po' da dietro
    return gripNode(hands, side, [RIM_R * s, RIM_R * c, 0], [up * c, -up * s, 0], [-k * s, -k * c, 0.6], 0.019);
  };
  const grips = {
    L: rim('L', -GRIP_ANGLE), R: rim('R', GRIP_ANGLE),
    knob: gripNode(lever, 'L', [0, LEVER_LEN, 0], [1, 0, 0.12], [0, -0.95, -0.3], 0.026, { kind: 'ball', out: 0.05 }),
    hb: gripNode(hb, 'L', [0, 0.017, HB_GRIP - 0.01], [0.25, 0.5, 0.83], [0.75, -0.65, 0.1], 0.0185, { out: 0.05, y: 0.014, axis: [0, 0, 1] }),
  };
  const rig = { trim, metal: m.chrome, spin, hands, lever, hb, grips, knob: new THREE.Vector3().copy(o.lever).add(new THREE.Vector3(0, LEVER_LEN, 0)), pedals, seat, layout: o };
  return { shell, layout: o, cockpit, rig, blink: { L: amberL, R: amberR } };
}

/**
 * Leva del cambio: griglia ad H nel manuale (1-2 verso il guidatore, R in fondo a sinistra), P/R/N/D nell'automatico.
 * Ritorna le rotazioni (x avanti/indietro, z di lato) e la lettera/numero da mostrare nel quadro.
 */
export function leverTarget(gear, gears, manual, speed, parked) {
  if (parked) return { rx: manual ? 0 : 0.3, rz: 0, label: manual ? 'N' : 'P' };
  if (speed < -0.3) return manual ? { rx: -0.28, rz: -0.32, label: 'R' } : { rx: 0.12, rz: 0, label: 'R' };
  if (!manual || !gears) return { rx: -0.25, rz: 0, label: 'D' };
  const col = Math.min(2, Math.floor((gear - 1) / 2));
  return { rx: gear % 2 ? 0.28 : -0.28, rz: [-0.2, 0, 0.2][col], label: String(gear) };
}

/** Centro dell'impugnatura del freno a mano (abitacolo) per l'inclinazione attuale della leva. */
export function handbrakeGrip(rig, out) {
  const l = rig.hb, a = l.rotation.x;
  return out.set(l.position.x, l.position.y - HB_GRIP * Math.sin(a) + 0.017 * Math.cos(a), l.position.z + HB_GRIP * Math.cos(a) + 0.017 * Math.sin(a));
}

/** Posizione del pomello (abitacolo) per le rotazioni attuali della leva. */
export function knobPosition(rig, out) {
  const l = rig.lever;
  const rx = l.rotation.x, rz = l.rotation.z;
  return out.set(l.position.x - LEVER_LEN * Math.sin(rz), l.position.y + LEVER_LEN * Math.cos(rz) * Math.cos(rx), l.position.z + LEVER_LEN * Math.cos(rz) * Math.sin(rx));
}

export { fitSeat as fitDriverSeat };
