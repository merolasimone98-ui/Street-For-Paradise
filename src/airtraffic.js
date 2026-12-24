// Movimento degli aerei: funzione pura dell'orario (nessuna grafica, nessuno stato). Ogni fascia di 30 minuti di gioco
// (75 secondi reali) un aereo atterra da est, libera la pista a ovest, rulla fino alla sua piazzola e quattro fasce dopo
// viene spinto indietro, rulla all'estremità est, si allinea e decolla verso ovest. Lo stesso minuto di gioco dà sempre le
// stesse posizioni: tabelloni, uscite d'imbarco, pontili e aerei coincidono, anche tra amici in multiplayer.
// Coordinate del mondo (z 642 via del piazzale, 706 via parallela, 765 pista): vedi AIRPORT in airportdata.js.
import { AIRPORT as A, FLIGHT_SLOT, STAY, standOf } from './airportdata.js';

export const SLOT_S = 75; // secondi reali di una fascia
export const secondsOf = (absMin) => (absMin / FLIGHT_SLOT) * SLOT_S;
const WB = 12.64; // distanza tra carrello anteriore e principale
const NOSE_Z = 576; // punta dell'aereo parcheggiato
const STOP_Z = NOSE_Z + 5.06; // carrello anteriore in piazzola
const R = 22; // raggio delle curve di rullaggio
const HALF_PI = Math.PI / 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (t) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };

/* ---------- Percorsi ---------- */
export class Path {
  /** Spezzata con gli angoli raccordati ad arco di raggio r. */
  constructor(pts, r = R) {
    const out = [];
    const push = (x, z, arc) => {
      const l = out[out.length - 1];
      if (l && Math.hypot(l.x - x, l.z - z) < 1e-4) { l.arc = l.arc || arc; return; }
      out.push({ x, z, arc, s: l ? l.s + Math.hypot(l.x - x, l.z - z) : 0 });
    };
    const line = (x0, z0, x1, z1) => { const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 4)); for (let i = 0; i <= n; i++) push(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n, false); };
    let px = pts[0][0], pz = pts[0][1];
    for (let i = 1; i < pts.length; i++) {
      const [x, z] = pts[i];
      if (i === pts.length - 1) { line(px, pz, x, z); break; }
      const [nx, nz] = pts[i + 1];
      const a = Math.atan2(x - pts[i - 1][0], z - pts[i - 1][1]), b = Math.atan2(nx - x, nz - z);
      let d = b - a;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      const t = r * Math.tan(Math.abs(d) / 2);
      const sx = x - Math.sin(a) * t, sz = z - Math.cos(a) * t;
      line(px, pz, sx, sz);
      const sg = Math.sign(d), cx = sx + Math.cos(a) * r * sg, cz = sz - Math.sin(a) * r * sg, n = Math.max(6, Math.ceil((Math.abs(d) * r) / 1.5));
      for (let k = 1; k <= n; k++) { const h = a + (d * k) / n; push(cx - Math.cos(h) * r * sg, cz + Math.sin(h) * r * sg, true); }
      px = x + Math.sin(b) * t; pz = z + Math.cos(b) * t;
    }
    this.p = out;
    this.len = out[out.length - 1].s;
  }

  /** Punto e direzione a s metri dall'inizio (oltre gli estremi prosegue dritto). */
  at(s) {
    const p = this.p;
    let i = 0;
    if (s >= this.len) i = p.length - 2;
    else if (s > 0) {
      let lo = 0, hi = p.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (p[m].s <= s) lo = m; else hi = m; }
      i = lo;
    }
    const a = p[i], b = p[i + 1], k = (s - a.s) / (b.s - a.s);
    return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, h: Math.atan2(b.x - a.x, b.z - a.z) };
  }
}

/** Legge oraria lungo un percorso da s0 a s1: velocità massima, in curva, accelerazione e frenata. */
class Run {
  constructor(path, s0, s1, { v0 = 0, v1 = 0, vmax = 13, vc = 9, acc = 0.9, dec = 0.9 }) {
    const s = [s0], v = [];
    for (const q of path.p) if (q.s > s0 + 0.01 && q.s < s1 - 0.01) s.push(q.s);
    s.push(s1);
    // Punti più fitti ai capi, dove si parte e ci si ferma
    for (const e of [0.4, 1, 2, 3.4]) { if (s0 + e < s1) s.push(s0 + e); if (s1 - e > s0) s.push(s1 - e); }
    s.sort((a, b) => a - b);
    const arcAt = (x) => { for (let i = 1; i < path.p.length; i++) if (path.p[i].s >= x) return path.p[i].arc; return false; };
    for (const x of s) v.push(arcAt(x) || arcAt(x - WB) ? vc : vmax);
    v[0] = Math.min(v[0], v0);
    v[v.length - 1] = Math.min(v[v.length - 1], v1);
    for (let i = v.length - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * dec * (s[i + 1] - s[i])));
    for (let i = 1; i < v.length; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * acc * (s[i] - s[i - 1])));
    const t = [0];
    for (let i = 1; i < s.length; i++) t.push(t[i - 1] + (2 * (s[i] - s[i - 1])) / Math.max(0.05, v[i] + v[i - 1]));
    this.s = s; this.v = v; this.t = t;
    this.dur = t[t.length - 1];
  }

  at(t) {
    const T = this.t;
    if (t <= 0) return [this.s[0], this.v[0]];
    if (t >= this.dur) return [this.s[this.s.length - 1], this.v[this.v.length - 1]];
    let lo = 0, hi = T.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= t) lo = m; else hi = m; }
    // Accelerazione costante nel tratto
    const dt = T[hi] - T[lo], q = t - T[lo], a = (this.v[hi] - this.v[lo]) / dt;
    return [this.s[lo] + this.v[lo] * q + 0.5 * a * q * q, this.v[lo] + a * q];
  }
}

/* ---------- Tempi (secondi dall'inizio della fascia) ---------- */
export const TIMES = {
  touchdown: 20, appear: -14, // atterraggio e primo avvistamento
  boardEnd: 10.4, bridge: 6, // il pontile si stacca appena chiude l'imbarco
  push: 17, start: 5, // spinta indietro, poi avviamento
  lineup: 104.5, roll: 121, gone: 174, // allineamento, corsa di decollo, sparito all'orizzonte
};
const TD_X = 36, V_TD = 66, FREE = 1.2, V_EXIT = 9; // atterraggio
const ACC = 3.7, V_R = 62, T_ROT = 2.2; // decollo
const LINE_X = 4; // muso allineato in pista

const plans = [];
/** Percorsi e tempi della piazzola i (0-3), calcolati una volta sola. */
export function plan(i) {
  if (plans[i]) return plans[i];
  const X = A.x + A.stands[i];
  const inP = new Path([[A.rwyX1, A.rwyZ], [A.exitX, A.rwyZ], [A.exitX, A.laneZ], [X, A.laneZ], [X, STOP_Z]]);
  const sExit = A.rwyX1 - (A.exitX + R);
  const inRun = new Run(inP, sExit, inP.len, { v0: V_EXIT, vmax: 13.5, vc: V_EXIT });
  const back = new Path([[X, STOP_Z + WB], [X, A.laneZ], [X - 27, A.laneZ]], 20); // percorso del carrello principale
  const backRun = new Run(back, 0, back.len, { vmax: 3.7, vc: 3.4, acc: 0.6, dec: 0.6 });
  const outP = new Path([[X - 70, A.laneZ], [A.eastX, A.laneZ], [A.eastX, A.taxiZ], [A.holdX, A.taxiZ], [A.holdX, A.rwyZ], [A.rwyX0, A.rwyZ]]);
  const s0 = 70 - 27 + WB; // muso dopo la spinta
  // Attesa prima della pista e allineamento
  let sHold = 0, sLine = 0;
  for (const q of outP.p) { if (!sHold && q.x > A.holdX - 0.2 && q.z > A.taxiZ + R + 2) sHold = q.s; if (!sLine && sHold && q.z > A.rwyZ - 0.05 && q.x < LINE_X) sLine = q.s; }
  const outRun = new Run(outP, s0, sHold, { vmax: 14, vc: 9 });
  const lineRun = new Run(outP, sHold, sLine, { vmax: 8, vc: 7, acc: 1.1, dec: 1.1 });
  plans[i] = { X, inP, sExit, inRun, back, backRun, outP, outRun, lineRun, sLine, parked: TIMES.touchdown + FREE + rollTime(sExit) + inRun.dur };
  return plans[i];
}

const noseAtTd = A.rwyX1 - (TD_X - WB); // avanzamento del muso al tocco
const DEC = (sExit) => (V_TD ** 2 - V_EXIT ** 2) / (2 * (sExit - noseAtTd - V_TD * FREE));
const rollTime = (sExit) => (V_TD - V_EXIT) / DEC(sExit);

/** Aereo con il carrello anteriore a s metri e quello principale dietro, sullo stesso percorso. */
function onPath(path, s, v, o) {
  const n = path.at(s), m = path.at(s - WB);
  const h = Math.atan2(n.x - m.x, n.z - m.z);
  let st = n.h - h;
  while (st > Math.PI) st -= Math.PI * 2;
  while (st < -Math.PI) st += Math.PI * 2;
  return { x: m.x, y: 0, z: m.z, h, pitch: 0, bank: 0, v, gear: 1, steer: st, ...o };
}

/**
 * Stato dell'aereo arrivato nella fascia s, al secondo T (secondsOf del minuto assoluto). null = non c'è.
 * phase: approach, landing, taxiin, stand, push, taxiout, hold, takeoff, climb.
 */
export function planeState(s, T) {
  const a = T - s * SLOT_S, d = a - STAY * SLOT_S; // secondi dalla fascia d'arrivo e da quella di partenza
  if (a < TIMES.appear || d > TIMES.gone) return null;
  const st = standOf(s), P = plan(st), td = TIMES.touchdown;
  const base = { stand: st, slot: s, dep: s + STAY, thrust: 0.18, engines: true, strobe: false, lights: true, flaps: 0 };
  if (a < td) {
    // Avvicinamento: sentiero di 3° e richiamata
    const u = td - a, x = TD_X + V_TD * u + 0.03 * u * u, y = u < 4 ? 0.445 * u * u : 3.56 * (u - 2);
    return { ...base, phase: 'approach', x, y, z: A.rwyZ, h: -HALF_PI, pitch: 0.045 + 0.04 * smooth(1 - u / 4), bank: Math.sin(u * 0.7) * 0.012 * smooth(u / 8), v: V_TD, gear: 1, flaps: 1, thrust: u < 3 ? 0.18 : 0.5, strobe: true };
  }
  const pk = P.parked, roll = FREE + rollTime(P.sExit);
  if (a < td + roll) {
    const u = a - td, k = Math.max(0, u - FREE), dec = DEC(P.sExit);
    const s1 = noseAtTd + V_TD * u - 0.5 * dec * k * k, v = V_TD - dec * k;
    return onPath(P.inP, s1, v, { ...base, phase: 'landing', pitch: 0.085 * (1 - smooth((u - 0.6) / 3)), flaps: 1, thrust: u > 1.6 && v > 26 ? 0.92 : 0.2, strobe: true, reverse: u > 1.6 && v > 26 });
  }
  if (a < pk) {
    const [q, v] = P.inRun.at(a - td - roll);
    return onPath(P.inP, q, v, { ...base, phase: 'taxiin', flaps: 1 - smooth((a - td - roll - 4) / 12) });
  }
  if (d < TIMES.push) {
    const run = a < pk + 6 || d > TIMES.push - 1; // motori spenti in piazzola
    return onPath(P.inP, P.inP.len, 0, { ...base, phase: 'stand', thrust: run ? 0.12 : 0, engines: run, lights: false });
  }
  const p1 = TIMES.push + P.backRun.dur;
  if (d < p1 + TIMES.start) {
    const [q, v] = P.backRun.at(d - TIMES.push), m = P.back.at(q);
    // Spinto di coda: il muso guarda dalla parte opposta al moto (corda di qualche metro: la rotazione è continua)
    const f0 = P.back.at(q - 7), f1 = P.back.at(q + 1);
    const h = Math.atan2(f0.x - f1.x, f0.z - f1.z);
    return { ...base, phase: 'push', x: m.x, y: 0, z: m.z, h, pitch: 0, bank: 0, v: -v, gear: 1, steer: 0, thrust: 0.05 + 0.13 * smooth((d - TIMES.push - 8) / 12), lights: false };
  }
  const t1 = p1 + TIMES.start;
  const flaps = 0.45 * smooth((d - t1) / 8);
  if (d < TIMES.lineup) {
    const [q, v] = P.outRun.at(d - t1);
    return onPath(P.outP, q, v, { ...base, phase: d - t1 < P.outRun.dur ? 'taxiout' : 'hold', flaps, thrust: v > 0.5 && d - t1 < 6 ? 0.34 : 0.2 });
  }
  if (d < TIMES.roll) {
    const [q, v] = P.lineRun.at(d - TIMES.lineup);
    return onPath(P.outP, q, v, { ...base, phase: 'hold', flaps, strobe: true, thrust: 0.2 + 0.5 * smooth((d - TIMES.roll + 3) / 3) });
  }
  // Corsa di decollo, rotazione e salita
  const u = d - TIMES.roll, tr = V_R / ACC, x0 = P.outP.at(P.sLine - WB).x;
  const u2 = u - tr, s2 = u2 <= 0 ? 0.5 * ACC * u * u : 0.5 * ACC * tr * tr + V_R * u2 + 0.5 * 1.5 * Math.min(u2, 14) ** 2 + (u2 > 14 ? 21 * (u2 - 14) : 0);
  const v = u2 <= 0 ? ACC * u : V_R + 1.5 * Math.min(u2, 14);
  const c = Math.max(0, u2 - T_ROT); // secondi da quando le ruote lasciano la pista
  const y = c < 5.2 ? 1.35 * c * c : 1.35 * 27.04 + 14.04 * (c - 5.2);
  const pitch = 0.255 * smooth(u2 / 5) - 0.05 * smooth((c - 9) / 8);
  return {
    ...base, phase: c > 0 ? 'climb' : 'takeoff', x: x0 - s2, y, z: A.rwyZ, h: -HALF_PI, pitch, bank: 0, v, steer: 0, strobe: true, thrust: 1,
    gear: 1 - smooth((c - 3.5) / 5), flaps: 0.45 * (1 - smooth((c - 11) / 7)),
  };
}

/** Fasce d'arrivo degli aerei che possono essere presenti al secondo T. */
export function activeSlots(T) {
  const out = [], hi = Math.floor((T - TIMES.appear) / SLOT_S), lo = Math.ceil((T - TIMES.gone) / SLOT_S) - STAY;
  for (let s = lo; s <= hi; s++) out.push(s);
  return out;
}

/** Aereo in piazzola i al secondo T: fascia d'arrivo (o null) — anche mentre sta arrivando o uscendo dallo stallo. */
export function planeAtStand(i, T) {
  for (const s of activeSlots(T)) {
    if (standOf(s) !== i) continue;
    const a = T - s * SLOT_S;
    if (a >= plan(i).parked && a - STAY * SLOT_S < TIMES.push) return s;
  }
  return null;
}

/** Pontile dell'uscita i: 1 agganciato al portello, 0 ritirato. */
export function bridgeDock(i, T) {
  const s = planeAtStand(i, T);
  if (s == null) return 0;
  const a = T - s * SLOT_S, d = a - STAY * SLOT_S;
  return Math.min(smooth((a - plan(i).parked - 3) / 8), 1 - smooth((d - TIMES.boardEnd) / TIMES.bridge));
}

/** Trattore di spinta della piazzola i: { x, z, h } (parcheggiato, agganciato o di ritorno). park = [x, z, h]. */
export function tugState(i, T, park) {
  const L = 4.3; // dal carrello anteriore al centro del trattore
  for (const s of activeSlots(T)) {
    if (standOf(s) !== i) continue;
    const d = T - s * SLOT_S - STAY * SLOT_S, P = plan(i), p1 = TIMES.push + P.backRun.dur;
    if (d < 0 || d > p1 + 26) continue;
    const hook = (st) => ({ x: st.x + Math.sin(st.h) * (WB + L), z: st.z + Math.cos(st.h) * (WB + L), h: st.h + Math.PI });
    if (d < TIMES.push) {
      // Si avvicina al muso negli ultimi secondi
      const q = planeState(s, T), h = hook(q), k = smooth((d - 6) / 8);
      return { x: park[0] + (h.x - park[0]) * k, z: park[1] + (h.z - park[1]) * k, h: turnTo(park[2], h.h, k) };
    }
    const e = hook(planeState(s, Math.min(T, s * SLOT_S + STAY * SLOT_S + p1 + 1)));
    if (d < p1 + 2) return e;
    const k = smooth((d - p1 - 2) / 22), back = Math.atan2(park[0] - e.x, park[1] - e.z);
    const h = k < 0.12 ? turnTo(e.h, back, k / 0.12) : k > 0.9 ? turnTo(back, park[2], (k - 0.9) / 0.1) : back;
    return { x: e.x + (park[0] - e.x) * k, z: e.z + (park[1] - e.z) * k, h, v: k > 0 && k < 1 ? 1 : 0 };
  }
  return { x: park[0], z: park[1], h: park[2] };
}

function turnTo(a, b, k) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * clamp(k, 0, 1);
}

/** Linee di rullaggio da dipingere a terra e su cui stendere l'asfalto (coordinate del mondo). */
export function taxiLines() {
  const lead = A.stands.map((s) => new Path([[A.x + s - 60, A.laneZ], [A.x + s, A.laneZ], [A.x + s, STOP_Z]]));
  return {
    exit: new Path([[A.exitX + 90, A.rwyZ], [A.exitX, A.rwyZ], [A.exitX, A.laneZ], [A.exitX + 60, A.laneZ]]),
    lane: new Path([[A.exitX + 20, A.laneZ], [A.eastX - 20, A.laneZ]]),
    out: new Path([[A.eastX - 60, A.laneZ], [A.eastX, A.laneZ], [A.eastX, A.taxiZ], [A.holdX, A.taxiZ], [A.holdX, A.rwyZ], [A.holdX - 70, A.rwyZ]]),
    lead,
  };
}
