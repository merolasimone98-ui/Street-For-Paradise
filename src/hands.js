// Mani articolate del giocatore e degli amici: palmo, quattro dita e pollice con due snodi, in una sola mesh per mano.
// Le dita si chiudono davvero attorno a ciò che la mano tiene (bicchiere, panino, posata, manico della valigia…).
import * as THREE from 'three';

/* Spazio della mano (nodo handL/handR di characters.js): Y verso il polso, dita verso −Y, palmo rivolto a −Z, pollice
   verso +X. Tutte le pose sono scritte per la mano destra; la sinistra è la sua immagine allo specchio.
   Il nodo di presa (hold) sta in (0, −0.08, 0.02): spazio della presa + HOLD = spazio della mano. */
const HOLD = { y: -0.08, z: 0.02 };
const DIGITS = [ // indice, medio, anulare, mignolo, pollice: nocca, lunghezze delle due falangi, raggi
  { x: 0.0225, y: -0.0745, z: -0.002, l1: 0.0345, l2: 0.0325, r0: 0.0088, r1: 0.0079, r2: 0.0068 },
  { x: 0.0076, y: -0.0775, z: -0.0015, l1: 0.0375, l2: 0.0355, r0: 0.009, r1: 0.0081, r2: 0.007 },
  { x: -0.0073, y: -0.0755, z: -0.0015, l1: 0.0345, l2: 0.0335, r0: 0.0086, r1: 0.0077, r2: 0.0067 },
  { x: -0.0217, y: -0.071, z: -0.0025, l1: 0.0275, l2: 0.0265, r0: 0.0077, r1: 0.0068, r2: 0.006 },
  { x: 0.0235, y: -0.0215, z: -0.0055, l1: 0.0375, l2: 0.0275, r0: 0.0118, r1: 0.0098, r2: 0.0082 },
];
const N = DIGITS.length;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;

/* Modello: ogni vertice sa a quale falange appartiene (−1 = palmo) ---------------------------------------------- */
let MODEL = null;
function buildModel() {
  const pos = [], nor = [], col = [], seg = [], idx = [];
  /** Superficie ad anelli: rings = [{ c: [x, y, z], w, d, n }] sezioni ellittiche (n > 2 = più squadrate). */
  const loft = (rings, s, radial, color) => {
    const base = pos.length / 3, P = rings.map((r) => {
      const row = [];
      for (let j = 0; j < radial; j++) {
        const a = (j / radial) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), e = 2 / (r.n || 2);
        row.push(V(r.c[0] + Math.sign(ca) * Math.pow(Math.abs(ca), e) * r.w, r.c[1], r.c[2] + Math.sign(sa) * Math.pow(Math.abs(sa), e) * r.d));
      }
      return row;
    });
    for (let i = 0; i < rings.length; i++) for (let j = 0; j < radial; j++) {
      const p = P[i][j], a = P[i][(j + 1) % radial], b = P[i][(j + radial - 1) % radial];
      const up = P[Math.max(0, i - 1)][j], dn = P[Math.min(rings.length - 1, i + 1)][j];
      const t = a.clone().sub(b), v = dn.clone().sub(up), n = v.cross(t);
      if (n.lengthSq() < 1e-14) n.set(0, i ? -1 : 1, 0); // estremi chiusi in un punto
      n.normalize();
      const o = p.clone().sub(V(...rings[i].c));
      if (n.dot(o) < 0 && o.lengthSq() > 1e-10) n.negate();
      pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); seg.push(s);
      const c = color ? color(i / (rings.length - 1), j / radial, n) : [1, 1, 1];
      col.push(c[0], c[1], c[2]);
    }
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < radial; j++) {
      const a = base + i * radial + j, b = base + i * radial + ((j + 1) % radial), c = a + radial, d = b + radial;
      idx.push(a, b, c, b, d, c);
    }
  };
  // Palmo: polso, dorso arrotondato, nocche; eminenza del pollice dalla parte del palmo
  const shade = (k, a, n) => (n.z < -0.5 ? [1.05, 0.95, 0.93] : [1, 1, 1]);
  loft([
    { c: [0, 0.012, 0], w: 0.0215, d: 0.0165 }, { c: [0, 0.002, 0], w: 0.0235, d: 0.0165, n: 2.4 }, { c: [0.001, -0.016, 0], w: 0.029, d: 0.0155, n: 2.8 },
    { c: [0.0005, -0.036, 0], w: 0.0322, d: 0.0142, n: 3 }, { c: [0, -0.056, 0.0003], w: 0.0325, d: 0.0132, n: 3 }, { c: [0, -0.071, 0.0006], w: 0.0318, d: 0.0122, n: 2.8 },
    { c: [0, -0.0795, -0.0002], w: 0.0292, d: 0.0092, n: 2.6 }, { c: [0, -0.0835, -0.0012], w: 0.02, d: 0.004 },
  ], -1, 18, shade);
  const pad = [];
  for (let i = 0; i <= 7; i++) { const a = (i / 7) * Math.PI; pad.push({ c: [0.0155 - 0.004 * (i / 7), -0.033 + 0.026 * Math.cos(a), -0.0078], w: 0.0145 * Math.sin(a), d: 0.0098 * Math.sin(a) }); }
  loft(pad, -1, 10, () => [1.05, 0.95, 0.93]);
  // Falangi: capsule affusolate, pieghe più scure sugli snodi; unghia sull'ultima
  DIGITS.forEach((D, k) => {
    const bone = (s, l, a, b, tip) => {
      const R = [];
      for (const t of [1, 0.75, 0.4]) R.push({ c: [0, a * t, 0], w: a * Math.sqrt(1 - t * t), d: a * Math.sqrt(1 - t * t) });
      for (const t of [0, 0.3, 0.7, 1]) { const r = a + (b - a) * t, m = tip && t > 0.2 && t < 0.9 ? 1.03 : 1; R.push({ c: [0, -l * t, tip ? -0.0004 * t : 0], w: r * m, d: r * (tip ? 1 - 0.1 * t : 1) }); }
      for (const t of [0.45, 0.8, 1]) R.push({ c: [0, -l - b * t * (tip ? 1.12 : 1), tip ? -0.0006 : 0], w: b * Math.sqrt(1 - t * t), d: b * Math.sqrt(1 - t * t) * (tip ? 0.9 : 1) });
      const n = R.length - 1;
      loft(R, s, 9, (u) => { const i = Math.round(u * n), crease = (i === 3 || (!tip && i === 6)) ? 0.93 : 1, pink = tip && i >= 6 ? 1 : 0; return [crease * (1 + 0.04 * pink), crease * (1 - 0.06 * pink), crease * (1 - 0.07 * pink)]; });
    };
    bone(k * 2, D.l1, D.r0, D.r1, false);
    bone(k * 2 + 1, D.l2, D.r1, D.r2, true);
    const nail = [], w = D.r2 * 0.72, l = D.r2 * 1.35;
    for (let i = 0; i <= 5; i++) { const a = (i / 5) * Math.PI, q = Math.pow(Math.sin(a), 0.6); nail.push({ c: [0, -D.l2 - D.r2 * 0.05 + l * 0.62 * Math.cos(a), D.r2 * (0.72 - 0.1 * (i / 5))], w: w * q, d: D.r2 * 0.2 * q }); }
    loft(nail, k * 2 + 1, 8, () => [1.2, 1.06, 1.05]);
  });
  // Appoggi della sinistra: indici con il verso opposto (specchio)
  const flip = [];
  for (let i = 0; i < idx.length; i += 3) flip.push(idx[i], idx[i + 2], idx[i + 1]);
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), col: new Float32Array(col), seg: new Int8Array(seg), idx, flip };
}

/* Pose: per ogni dito due orientamenti (falange prossimale e distale) nello spazio della mano ------------------- */
const _x = V(), _y = V(), _z = V(), _m = new THREE.Matrix4();
/** Orientamento di una falange diretta lungo d; back = lato dell'unghia (dita: ricavato dall'asse di piega X). */
function bone(d, back = null) {
  _y.copy(d).normalize().negate();
  if (back) { _x.crossVectors(_y, back).normalize(); _z.crossVectors(_x, _y); } else { _z.set(1, 0, 0).cross(_y).normalize(); _x.crossVectors(_y, _z); }
  return new THREE.Quaternion().setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}
/** Dito che si piega nel suo piano: a1 = piega della nocca, a2 = piega totale dell'ultima falange, s = apertura laterale. */
const curl = (a1, a2, s = 0) => {
  const c = Math.cos(s), n = Math.sin(s);
  return [bone(V(n * Math.cos(a1), -c * Math.cos(a1), -Math.sin(a1))), bone(V(n * Math.cos(a2) * 0.6, -c * Math.cos(a2), -Math.sin(a2)))];
};
/** Dito che porta la punta in T: la nocca intermedia sporge verso pole. back = lato dell'unghia (pollice). */
function reach(k, T, pole, back = null) {
  const D = DIGITS[k], B = V(D.x, D.y, D.z), d = T.clone().sub(B), l = clamp(d.length(), Math.abs(D.l1 - D.l2) + 0.012, D.l1 + D.l2 - 0.0005);
  d.normalize();
  const a = (D.l1 * D.l1 - D.l2 * D.l2 + l * l) / (2 * l), h = Math.sqrt(Math.max(0, D.l1 * D.l1 - a * a));
  const p = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  const J = d.clone().multiplyScalar(a).addScaledVector(p, h), E = d.clone().multiplyScalar(l).sub(J);
  return [bone(J, back), bone(E, back)];
}
const THUMB_BACK = V(0.75, 0.15, 0.65);
/** Dita avvolte su un cilindro (asse lungo X, centro (y, z) e raggio r): ogni falange lo tocca senza attraversarlo. */
function wrap(k, cy, cz, r, loose = 0) {
  const D = DIGITS[k];
  let y = D.y, z = D.z, prev = 0;
  const out = [];
  for (const [l, rf, lo, hi] of [[D.l1, (D.r0 + D.r1) / 2, -0.15, 1.75], [D.l2, (D.r1 + D.r2) / 2, 0.05, 1.95]]) {
    const dy = cy - y, dz = cz - z, d = Math.hypot(dy, dz), q = Math.asin(clamp((r + rf) / Math.max(1e-6, d), -1, 1));
    let a = Math.atan2(-dz, -dy) - q;
    if (a < -1.2) a += Math.PI * 2;
    a = prev + clamp(a - prev, lo, hi) - loose;
    out.push(a);
    prev = a;
    y -= Math.cos(a) * l; z -= Math.sin(a) * l;
  }
  return curl(out[0], out[1], [0.03, 0.01, -0.015, -0.045][k]);
}

const RELAX = () => [curl(0.2, 0.42, 0.05), curl(0.26, 0.52, 0.015), curl(0.33, 0.64, -0.02), curl(0.4, 0.78, -0.07), [bone(V(0.3, -0.86, -0.42), THUMB_BACK), bone(V(0.02, -0.92, -0.4), THUMB_BACK)]];
/**
 * Presa: { kind, … } con le misure nello spazio del nodo di presa.
 *  relax (mano a riposo) · fist (pugno) · point (indice teso) · flat (palmo aperto sotto un vassoio o un piatto)
 *  vee (indice e medio tesi, sigaretta in mezzo) · phone (telefono adagiato sulle dita) · pistol { y, z, r } (impugnatura, indice sul grilletto)
 *  cyl { y, z, r, t, u }: cilindro lungo l'asse del pollice (bicchieri, coni, manici); t, u = pendenza se è di traverso
 *  clamp { y0, y1, z }: dita sopra (y0) e pollice sotto (y1) un cibo appoggiato di costa al palmo; z = fin dove arrivano
 *  ball { y, z, r }: palla o frutto nel cavo della mano
 *  pen { p, d, r }: posata tenuta come una penna, stretta nel punto p lungo la direzione d
 *  pick { p }: pezzetto tra i polpastrelli
 *  card { x, y, z, t }: oggetto piatto spesso t, pollice sul fronte nel punto (x, y, z) e dita distese dietro
 *  hook { a, b }: dita a uncino, a = piega delle nocche, b = piega totale delle punte (maniglie a coppetta)
 *  tips { T }: polpastrelli su cinque punti dello spazio della mano, dall'indice al pollice (corde, tasti, pistoni;
 *  null = dito a riposo): si prepara con tipNode
 */
export function graspPose(g) {
  const kind = g ? g.kind : 'relax';
  if (kind === 'fist') return [0, 1, 2, 3].map((k) => curl(1.45, 3.05, [0.03, 0.01, -0.015, -0.04][k])).concat([[bone(V(0.05, -0.75, -0.66), THUMB_BACK), bone(V(-0.75, -0.55, -0.35), V(0.3, -0.4, -0.86))]]);
  if (kind === 'point') return [curl(0.55, 1.1, 0.02), curl(1.15, 2.6, 0.01), curl(1.2, 2.7, -0.01), curl(1.25, 2.75, -0.03), [bone(V(0.12, -0.86, -0.5), THUMB_BACK), bone(V(-0.1, -0.95, -0.3), THUMB_BACK)]];
  if (kind === 'vee') return [curl(0.24, 0.5, 0.13), curl(0.2, 0.44, -0.05), curl(0.85, 1.75, -0.02), curl(1.0, 2.1, -0.05), [bone(V(0.1, -0.84, -0.53), THUMB_BACK), bone(V(-0.25, -0.88, -0.4), THUMB_BACK)]];
  if (kind === 'flat') return [curl(-0.02, 0.1, 0.12), curl(0.02, 0.14, 0.03), curl(0.04, 0.18, -0.06), curl(0.06, 0.24, -0.17), [bone(V(0.72, -0.62, -0.3), V(0.45, 0.1, 0.9)), bone(V(0.55, -0.7, -0.45), V(0.45, 0.1, 0.9))]];
  // Il mignolo, più corto, resta chiuso sotto la maniglia
  if (kind === 'hook') return [0.03, 0.01, -0.015, -0.045].map((s, k) => (k < 3 ? curl(g.a, g.b + 0.03 * k, s) : curl(g.a + 0.5, g.b + 0.85, s))).concat([[bone(V(0.42, -0.84, -0.34), THUMB_BACK), bone(V(0.16, -0.94, -0.3), THUMB_BACK)]]);
  if (kind === 'phone') {
    // Dita distese dietro il telefono, pollice lungo il bordo
    return [curl(0.08, 0.2, 0.04), curl(0.08, 0.2, 0.01), curl(0.1, 0.26, -0.03), curl(0.14, 0.42, -0.08), reach(4, V(0.0415, -0.072, -0.0255), V(1, 0.1, 0.2), V(0.9, 0, 0.45))];
  }
  if (kind === 'card') {
    // Oggetto piatto (tessera, banconote, portafoglio): polpastrello del pollice sul fronte, dita distese dietro
    const zf = g.z + HOLD.z, zb = zf + g.t, P = [0, 1, 2, 3].map((k) => {
      const D = DIGITS[k], L = (D.l1 + D.l2) * [0.9, 0.95, 0.955, 0.95][k], z = Math.min(D.z + 0.004, zb + D.r2 * 0.92), dz = z - D.z;
      return reach(k, V(D.x * 1.03, D.y - Math.sqrt(Math.max(1e-5, L * L - dz * dz)), z), V(0, 0, 1));
    });
    P.push(reach(4, V(g.x, g.y + HOLD.y, zf - DIGITS[4].r2 * 0.92), V(0.7, 0.3, -0.6), V(0.3, 0.1, -1)));
    return P;
  }
  if (kind === 'pistol') {
    // Indice sul grilletto, le altre tre dita attorno all'impugnatura, pollice sul lato opposto del fusto
    const cy = g.y + HOLD.y, cz = g.z + HOLD.z;
    return [reach(0, V(0.008, -0.129, -0.0265), V(0, -0.2, 1)), wrap(1, cy, cz, g.r), wrap(2, cy, cz, g.r), wrap(3, cy, cz, g.r), reach(4, V(0.029, -0.061, -0.0465), V(0.4, 0.8, -0.2), V(0.5, 0.75, -0.3))];
  }
  if (kind === 'cyl' || kind === 'ball') {
    const t = g.t || 0, u = g.u || 0, r = g.r * (0.5 + 0.5 * Math.hypot(1, t, u)), y0 = g.y + HOLD.y, z0 = g.z + HOLD.z, cy = y0 + t * 0.0185, cz = z0 + u * 0.0185;
    const P = [0, 1, 2, 3].map((k) => wrap(k, y0 + t * DIGITS[k].x, z0 + u * DIGITS[k].x, kind === 'ball' ? Math.max(0.006, Math.sqrt(Math.max(0, r * r - Math.pow(DIGITS[k].x * 0.8, 2)))) : r));
    // Pollice dalla parte opposta: il più avanti possibile, senza allungarsi oltre la sua misura
    const D = DIGITS[4], B = V(D.x, D.y, D.z), rr = r + D.r2 * 0.92, T = V(0.016, 0, 0);
    for (let a = 1.35; a > -0.6; a -= 0.08) {
      T.set(kind === 'ball' ? 0.012 : 0.0185, cy + rr * Math.cos(a), cz - rr * Math.sin(a));
      if (T.distanceTo(B) <= (D.l1 + D.l2) * 0.96) break;
    }
    const out = V(0.35, T.y - cy, T.z - cz).normalize();
    P.push(reach(4, T, V(0.8, 0.5, -0.3), out));
    return P;
  }
  if (kind === 'clamp') {
    const y0 = g.y0 + HOLD.y, y1 = g.y1 + HOLD.y, zt = g.z + HOLD.z, P = [];
    for (let k = 0; k < 4; k++) {
      const D = DIGITS[k], ty = Math.min(y0 - D.r2 * 0.9, D.y + 0.012), dy = ty - D.y, L = (D.l1 + D.l2) * 0.965;
      P.push(reach(k, V(D.x * 0.94, ty, Math.max(zt, D.z - Math.sqrt(Math.max(1e-5, L * L - dy * dy)))), V(0, -1, 0.25)));
    }
    const D = DIGITS[4], ty = y1 + D.r2 * 0.9, B = V(D.x, D.y, D.z), T = V(0.006, ty, zt + 0.004), m = (D.l1 + D.l2) * 0.965;
    if (T.distanceTo(B) > m) T.z = D.z - Math.sqrt(Math.max(1e-4, m * m - Math.pow(T.x - D.x, 2) - Math.pow(ty - D.y, 2)));
    P.push(reach(4, T, V(0.35, 1, -0.1), V(0.1, 1, 0.1)));
    return P;
  }
  if (kind === 'pen' || kind === 'pick') {
    const p = V(g.p[0], g.p[1] + HOLD.y, g.p[2] + HOLD.z), d = V(...(g.d || [-0.174, -0.745, -0.644])).normalize(), r = g.r ?? 0.003;
    const side = V(1, 0, 0).addScaledVector(d, -d.x).normalize(), top = V().crossVectors(d, side).normalize(); // side = verso il pollice
    if (top.z < 0) top.negate();
    const at = (k, s, t, along) => p.clone().addScaledVector(side, s * (r + DIGITS[k].r2 * 0.9)).addScaledVector(top, t * (r + DIGITS[k].r2 * 0.9)).addScaledVector(d, along);
    const back = V(0, -0.5, 1), pinch = kind === 'pick';
    return [
      reach(0, at(0, 0.1, 1, 0.002), back),
      reach(1, at(1, -0.95, pinch ? 0.35 : -0.35, pinch ? 0 : 0.004), back),
      pinch ? curl(0.75, 1.75, -0.02) : curl(1.0, 2.25, -0.01), pinch ? curl(0.85, 1.95, -0.05) : curl(1.1, 2.45, -0.04),
      reach(4, at(4, 0.62, -0.78, -0.004), V(0.9, 0.35, -0.25), V(0.6, 0.4, -0.55)),
    ];
  }
  if (kind === 'tips') {
    const free = RELAX();
    return g.T.map((T, k) => (T ? (k < 4 ? reach(k, V(...T), V(...(g.pole || [0, -0.25, 1]))) : reach(4, V(...T), V(0.8, 0.5, -0.3), THUMB_BACK)) : free[k]));
  }
  return RELAX();
}

/** Nodo orientato come una mano: thumb = dove punta il pollice, palm = dal palmo verso l'oggetto. */
function handNode(parent, side, pos, thumb, palm) {
  const n = new THREE.Object3D(), m = side === 'L' ? 1 : -1, x = V(...thumb).normalize().multiplyScalar(m), z = V(...palm).negate();
  z.addScaledVector(x, -z.dot(x)).normalize();
  n.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, V().crossVectors(z, x), z));
  n.position.set(...pos);
  parent.add(n);
  return n;
}

/** Punto del palmo (spazio della mano) che tipNode porta in `at`: a fior di pelle, tra le nocche. */
const PALM = { y: -0.0745, z: -0.013 };
/**
 * Mano con i polpastrelli su punti precisi (corde, tasti, pistoni). at = dove sta il palmo all'altezza delle nocche; thumb e
 * palm come in gripNode; shapes = una o più posizioni delle dita, ognuna [indice, medio, anulare, mignolo, pollice] in
 * coordinate di parent (o della mano con local: true), null = dito a riposo. userData.shapes = le prese, userData.grasp = quella in uso.
 */
export function tipNode(parent, side, at, thumb, palm, shapes, { out = 0.1, id = 'tips', pole = null, local = false } = {}) {
  const n = handNode(parent, side, at, thumb, palm), m = side === 'L' ? 1 : -1, qi = n.quaternion.clone().invert(), A = V(...at);
  const toHand = (p) => { const t = V(...p).sub(A).applyQuaternion(qi); return [t.x * m, t.y + PALM.y, t.z + PALM.z]; };
  n.userData.shapes = shapes.map((s, i) => ({ kind: 'tips', y: PALM.y - HOLD.y, z: PALM.z - HOLD.z, pole, T: s.map((p) => (p && !local ? toHand(p) : p)), id: `${id}${side}${i}` }));
  n.userData.grasp = n.userData.shapes[0];
  n.userData.out = out;
  return n;
}

/**
 * Impugnatura per la mano di un personaggio: nodo da fissare a volante, leva o manubrio. I suoi assi sono quelli del nodo
 * di presa (characters.js) e l'origine è il centro di ciò che si stringe; userData.grasp = presa delle dita.
 * side 'L' = mano destra anatomica; pos, thumb (dove punta il pollice) e palm (dal palmo verso l'oggetto) sono nello
 * spazio di parent; r = raggio; out = quanto si allarga il gomito (rad); y = dove passa nella mano (−0.014 sulle
 * dita, 0.015 nel pugno); axis = direzione dell'impugnatura presa di traverso (freno a mano): senza, è quella del pollice.
 */
export function gripNode(parent, side, pos, thumb, palm, r, { kind = 'cyl', out = 0.1, y = -0.014, axis = null } = {}) {
  const n = handNode(parent, side, pos, thumb, palm), m = side === 'L' ? 1 : -1;
  const g = { kind, y, z: -0.03 - r, r, id: `${kind}${Math.round(r * 2000)}/${y}` };
  if (axis) {
    const a = V(...axis).applyQuaternion(n.quaternion.clone().invert());
    g.t = (m * a.y) / a.x; g.u = (m * a.z) / a.x;
    g.id += `/${g.t.toFixed(2)}/${g.u.toFixed(2)}`;
  }
  n.userData.grasp = g;
  n.userData.out = out;
  return n;
}

/* Mesh della mano ------------------------------------------------------------------------------------------------ */
const _p = V(), _n = V(), _j = V(), _qa = new THREE.Quaternion();
export class HandRig {
  /** side 'L' = mano destra anatomica (vedi characters.js), 'R' = sinistra; mat = materiale della pelle (colori per vertice). */
  constructor(side, mat) {
    MODEL ||= buildModel();
    this.m = side === 'L' ? 1 : -1;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(MODEL.pos.slice(), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(MODEL.nor.slice(), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(MODEL.col, 3));
    g.setIndex(this.m > 0 ? MODEL.idx : MODEL.flip);
    g.boundingSphere = new THREE.Sphere(V(0, -0.06, -0.02), 0.14);
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.castShadow = true;
    this.cur = graspPose(null).flat();
    this.from = this.cur.map((q) => q.clone());
    this.to = this.cur;
    this.k = 1;
    this.key = 'relax';
    this.ring = null; // anello: segue l'anulare
    this.bake();
  }

  /** Nuova presa (null = mano a riposo): le dita la raggiungono con calma. */
  grasp(g, instant = false) {
    const key = g ? g.id || JSON.stringify(g) : 'relax';
    if (key === this.key && !instant) return;
    this.key = key;
    this.from = this.cur.map((q) => q.clone());
    this.to = graspPose(g).flat();
    this.k = instant ? 1 : 0;
    if (instant) { this.cur = this.to.map((q) => q.clone()); this.bake(); }
  }

  update(dt, rate = 5) {
    if (this.k >= 1) return;
    this.k = Math.min(1, this.k + dt * rate);
    const s = this.k * this.k * (3 - 2 * this.k);
    this.cur = this.from.map((q, i) => q.clone().slerp(this.to[i], s));
    this.bake();
  }

  /** Ricalcola i vertici dalle falangi. */
  bake() {
    const g = this.mesh.geometry, P = g.attributes.position.array, R = g.attributes.normal.array, { pos, nor, seg } = MODEL, m = this.m;
    const J = [];
    for (let k = 0; k < N; k++) {
      const D = DIGITS[k];
      J.push(V(D.x, D.y, D.z), V(0, -D.l1, 0).applyQuaternion(this.cur[k * 2]).add(_j.set(D.x, D.y, D.z)));
    }
    for (let i = 0; i < seg.length; i++) {
      const s = seg[i], o = i * 3;
      _p.set(pos[o], pos[o + 1], pos[o + 2]);
      _n.set(nor[o], nor[o + 1], nor[o + 2]);
      if (s >= 0) { _qa.copy(this.cur[s]); _p.applyQuaternion(_qa).add(J[s]); _n.applyQuaternion(_qa); }
      P[o] = _p.x * m; P[o + 1] = _p.y; P[o + 2] = _p.z;
      R[o] = _n.x * m; R[o + 1] = _n.y; R[o + 2] = _n.z;
    }
    g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
    if (this.ring) {
      const q = this.cur[4], y = V(0, -0.014, 0).applyQuaternion(q).add(J[4]);
      this.ring.position.set(y.x * m, y.y, y.z);
      this.ring.quaternion.set(q.x, q.y * m, q.z * m, q.w).multiply(_qa.setFromAxisAngle(_n.set(1, 0, 0), Math.PI / 2));
    }
  }
}
