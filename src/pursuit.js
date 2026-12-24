// Guida delle pattuglie con la sirena accesa (inseguimenti di police.js, fermate di patrols.js).
// - Lontano dal bersaglio seguono la strada più corta (taxi.js: gridRoute) tenendo la mezzeria: il traffico sente la sirena,
//   accosta e lascia libero il centro (traffic.js). Vicino alle rotatorie stanno nella corsia di destra e girano sull'anello.
// - Con il bersaglio vicino e in vista puntano dritto su di lui, anticipandolo, e gli restano incollate senza tamponarlo.
// - Una delle volanti (flank) ti supera, si mette davanti e rallenta: se non la scansi ti blocca.
// - Passano accanto a chi hanno davanti scegliendo il lato libero; se non c'è spazio si accodano e, se la fila non si muove,
//   arretrano e passano larghe, anche con due ruote sul marciapiede. Frenano prima delle curve.
// - Incastrate: retromarcia. Se non basta e non le vedi, ripartono da un punto libero più avanti sulla stessa strada.
import * as THREE from 'three';
import { gridRoute, samplePath } from './taxi.js';
import { ROUNDABOUT_SPOTS } from './world.js';
import { ringAim } from './roundabouts.js';

const LANE = 3; // corsia del percorso (spostata sulla mezzeria lontano dalle rotatorie)
const CORNER = 8; // m/s in una curva ad angolo retto
const DECEL = 9; // m/s²: frenata su cui contano prima delle curve
const NEAR = 5.3; // m dal centro del bersaglio: paraurti a circa un metro
const FRESH = 1.5; // secondi di validità di un percorso
const SIDE = 5.2, WIDE = 6.7; // m di spostamento laterale per passare accanto a qualcuno: di norma, e quando la fila è ferma
const AHEAD = 8.5; // m davanti al bersaglio per bloccarlo
const TIGHT = 3.6; // m di paraurti dal mezzo fermo davanti: meno di così prima si arretra, poi si passa
const STUCK = 6; // secondi senza avanzare prima di ripartire più avanti

const clamp = THREE.MathUtils.clamp;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const _q = {}, _o = [];

/** Distanza dalla rotatoria più vicina. */
const ringDist = (x, z) => { let d = Infinity; for (const c of ROUNDABOUT_SPOTS) d = Math.min(d, Math.hypot(c.x - x, c.z - z)); return d; };

/** Avanzamento sul percorso R: il punto più vicino a p, cercato poco più avanti di dove si era. */
function progress(R, p) {
  let best = Infinity, s = R.s;
  for (let i = 1; i < R.pts.length; i++) {
    if (R.cum[i] < R.s - 6) continue;
    if (R.cum[i - 1] > R.s + 45) break;
    const a = R.pts[i - 1], b = R.pts[i], l = R.cum[i] - R.cum[i - 1];
    if (l < 1e-3) continue;
    const t = clamp(((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / (l * l), 0, 1);
    const d = Math.hypot(a.x + (b.x - a.x) * t - p.x, a.z + (b.z - a.z) * t - p.z);
    if (d < best - 0.05) { best = d; s = R.cum[i - 1] + t * l; }
  }
  R.s = s;
}

/** Velocità con cui si può arrivare alla prossima curva del percorso. */
function curveSpeed(R, v) {
  const look = 14 + (v * v) / (2 * DECEL);
  let lim = Infinity, h0 = samplePath(R, R.s + 1).h;
  for (let d = 5; d <= look && R.s + d < R.len; d += 4) {
    const h = samplePath(R, R.s + d).h;
    if (Math.abs(wrap(h - h0)) > 0.3) lim = Math.min(lim, Math.sqrt(CORNER * CORNER + 2 * DECEL * Math.max(0, d - 9)));
    h0 = h;
  }
  return lim;
}

/** Altri mezzi attorno alla volante: traffico, volanti, posti di blocco, i tuoi veicoli lasciati in strada, amici, carro attrezzi. */
function others(car, game, skip) {
  const p = car.body.position;
  _o.length = 0;
  const add = (x, z, heading, half, halfW, speed) => { if (Math.abs(x - p.x) < 34 && Math.abs(z - p.z) < 34) _o.push({ x, z, heading, half, halfW, speed }); };
  for (const c of game.traffic.cars) if (c.pts.length && c.v !== car) add(c.x, c.z, c.heading, c.half, c.halfW, c.speed);
  const veh = (v) => { if (v !== car && v !== skip) add(v.body.position.x, v.body.position.z, v.heading, v.spec.len / 2, v.spec.wid / 2, v.speed); };
  game.police.cars.forEach(veh);
  if (game.patrols) game.patrols.cars().forEach(veh);
  for (const v of game.vehicles.list) if (v.active && !v.towed) veh(v);
  if (game.remotes) game.remotes.vehicleList().forEach(veh);
  if (game.tow && game.tow.truck) game.tow.obstacles().forEach(veh);
  return _o;
}

/**
 * Passa accanto a chi sta davanti: ritorna { x, z } da mirare e il limite di velocità se deve accodarsi. Il lato è quello che
 * chiede meno spostamento (al massimo `room` metri), se è libero anche dagli altri mezzi alla stessa altezza. `tight` = troppo
 * sotto a un mezzo fermo per sterzare, `shut` = qualcuno dietro (niente retromarcia).
 */
function around(car, x, z, list, room) {
  const p = car.body.position, dx = x - p.x, dz = z - p.z, L = Math.hypot(dx, dz) || 1, fx = dx / L, fz = dz / L, dir = Math.atan2(fx, fz);
  const me = car.spec.wid / 2 + 0.4, see = 9 + Math.max(0, car.speed) * 0.95, front = car.spec.len / 2;
  const seen = [];
  let shut = false;
  for (const o of list) {
    const ox = o.x - p.x, oz = o.z - p.z, c = Math.abs(Math.cos(o.heading - dir)), s = Math.sqrt(1 - c * c);
    const f = ox * fx + oz * fz, l = ox * fz - oz * fx, hl = o.half * c + o.halfW * s, hw = o.halfW * c + o.half * s + me;
    if (f < 0 && f + hl > -front - 3 && Math.abs(l) < hw - 0.3) shut = true;
    if (f + hl < front - 0.5 || f - hl > see + front) continue;
    seen.push({ f, l, hl, hw, v: Math.cos(o.heading - dir) * o.speed });
  }
  seen.sort((a, b) => a.f - b.f);
  const hit = seen.find((o) => Math.abs(o.l) < o.hw && o.v < Math.max(3, car.speed) + 0.5);
  _q.x = x; _q.z = z; _q.limit = Infinity; _q.tight = false; _q.shut = shut;
  if (!hit) return _q;
  const free = (l) => Math.abs(l) < room && !seen.some((o) => Math.abs(o.f - hit.f) < o.hl + hit.hl + 2 && Math.abs(o.l - l) < o.hw - 0.05);
  const a = hit.l + hit.hw, b = hit.l - hit.hw, side = [a, b].sort((m, n) => Math.abs(m) - Math.abs(n)).find(free), gap = hit.f - hit.hl - front;
  if (side === undefined) { _q.limit = Math.max(0, hit.v) + Math.max(0, gap - 1.2) * 1.3; return _q; }
  // Il punto da mirare sta poco prima del paraurti del mezzo da superare, già spostato di lato: lo spigolo non lo tocca
  const ahead = Math.max(3.2, Math.min(L, hit.f - hit.hl - front * 0.35));
  _q.tight = gap < TIGHT && Math.abs(hit.v) < 0.6;
  _q.x = p.x + fx * ahead + fz * side;
  _q.z = p.z + fz * ahead - fx * side;
  if (gap < Math.abs(side) * 1.6) _q.limit = 6;
  return _q;
}

/** Incastrata da un po' e fuori dalla tua vista: riparte da un punto libero più avanti. */
function skipAhead(car, R, game, list) {
  const p = car.body.position, me = game.mapPosition(), hid = (x, z) => Math.hypot(x - me.x, z - me.z) > 45 && game.traffic.hidden(x, z);
  if (!hid(p.x, p.z)) return false;
  for (let d = 14; d <= 78 && R.s + d < R.len; d += 8) {
    const q = samplePath(R, R.s + d);
    if (!hid(q.x, q.z) || game.traffic.cars.some((c) => c.pts.length && Math.hypot(c.x - q.x, c.z - q.z) < 7) || list.some((o) => Math.hypot(o.x - q.x, o.z - q.z) < 7)) continue;
    car.teleport(q.x, q.z, q.h, 7);
    return true;
  }
  return false;
}

/**
 * Un passo di guida della volante `car` verso `target` = { x, z }. direct = bersaglio vicino e in vista; vel = { x, z } sua
 * velocità; top = velocità massima di adesso; stop = distanza dal centro del bersaglio a cui fermarsi (0 = proprio lì);
 * skip = il mezzo inseguito, da non aggirare; flank = superalo e mettiti davanti.
 */
export function pursue(car, dt, target, { game, direct = false, vel = null, top = Infinity, stop = NEAR, skip = null, flank = false }) {
  const p = car.body.position, dT = Math.hypot(target.x - p.x, target.z - p.z);
  let x = target.x, z = target.z, limit = top;
  car.routeT = (car.routeT || 0) - dt;
  if (direct) {
    // Dritto sul bersaglio, dove sarà tra un attimo; vicino si va alla sua velocità
    const lead = Math.min(0.7, dT / 28), ts = vel ? Math.hypot(vel.x, vel.z) : 0;
    if (flank && ts > 5 && dT < 40) {
      // Sorpasso: accanto, poi davanti; da lì rallenta e gli chiude la strada
      const fx = vel.x / ts, fz = vel.z / ts, along = (p.x - target.x) * fx + (p.z - target.z) * fz, lat = (p.x - target.x) * fz - (p.z - target.z) * fx;
      const front = along > AHEAD, k = along + 13, side = front ? 0 : (lat >= 0 ? 1 : -1) * 2.9;
      x = target.x + fx * k + fz * side;
      z = target.z + fz * k - fx * side;
      limit = Math.min(limit, front ? Math.max(ts - 4, ts * 0.6) + Math.max(0, 14 - along) * 0.3 : ts + 7);
      if (!front) skip = null; // passa accanto, non attraverso
    } else {
      if (vel) { x += vel.x * lead; z += vel.z * lead; }
      limit = Math.min(limit, ts + Math.max(0, dT - stop) * 1.35);
    }
    const ring = ringAim(ROUNDABOUT_SPOTS, p.x, p.z, car.heading, { x, z }, true);
    if (ring) { x = ring.x; z = ring.z; limit = Math.min(limit, 9); }
  } else {
    let R = car.route;
    if (!R || car.routeT <= 0 || Math.hypot(R.tx - target.x, R.tz - target.z) > 40) {
      R = car.route = Object.assign(gridRoute(p, target, LANE), { tx: target.x, tz: target.z, s: 0 });
      car.routeT = FRESH * (0.8 + Math.random() * 0.4);
    }
    progress(R, p);
    if (R.len - R.s > 6) {
      const q = samplePath(R, Math.min(R.len, R.s + clamp(5 + Math.abs(car.speed) * 0.5, 7, 19)));
      // Sulla mezzeria, ma nella corsia di destra vicino alle rotatorie (isole spartitraffico al centro)
      const k = LANE * THREE.MathUtils.smoothstep(Math.min(ringDist(q.x, q.z), ringDist(p.x, p.z)), 27, 38);
      x = q.x + Math.cos(q.h) * k;
      z = q.z - Math.sin(q.h) * k;
      limit = Math.min(limit, curveSpeed(R, car.speed));
    } else limit = Math.min(limit, 12);
  }
  const list = others(car, game, skip), a = around(car, x, z, list, car.waitT > 1.2 ? WIDE : SIDE);
  x = a.x; z = a.z;
  // Fermo dietro a chi non si muove
  const queued = a.limit < 1.5 && limit > 2 && Math.abs(car.speed) < 1.2;
  car.waitT = queued ? (car.waitT || 0) + dt : Math.max(0, (car.waitT || 0) - dt * 0.4);
  limit = Math.min(limit, a.limit);
  const err = wrap(Math.atan2(x - p.x, z - p.z) - car.heading), ctl = { throttle: false, brake: false, steer: clamp(err * (a.tight ? 4.5 : 2.3), -1, 1), handbrake: false };
  // Appena dietro a un mezzo fermo: subito indietro di qualche metro, girando già il muso verso il lato libero
  if (a.tight && !a.shut && !(car.reverseT > 0) && car.speed < 1.2 && limit > 2 && Math.abs(err) < 0.75) { car.reverseT = 1.35; car.stuckT = 0; }
  if (Math.abs(err) > 0.9) limit = Math.min(limit, 6); // inversione o svolta stretta
  if (car.reverseT > 0) {
    // Manovra per sbloccarsi: retromarcia con lo sterzo girato
    car.reverseT -= dt;
    ctl.brake = true;
    ctl.steer = -ctl.steer || (car.turnBack || 0.6);
  } else {
    if (car.speed < limit - 0.4) ctl.throttle = true;
    else if (car.speed > limit + 0.8) ctl.brake = car.speed > 0.5;
    if (limit < 0.5 && car.speed < 1.2) ctl.handbrake = true;
    if (car.waitT > 2.6) { car.waitT = 1.8; car.reverseT = 1; car.turnBack = Math.random() < 0.5 ? -0.5 : 0.5; } else if (ctl.throttle && limit > 1.5 && Math.abs(car.speed) < 1) {
      car.stuckT += dt;
      if (car.stuckT > 1.3) { car.stuckT = 0; car.reverseT = 1.1 + Math.random() * 0.6; car.turnBack = Math.random() < 0.5 ? -0.7 : 0.7; }
    } else car.stuckT = Math.max(0, car.stuckT - dt);
  }
  // Quanto tempo è passato senza fare strada
  if (!car.mark || (limit < 1 && !queued) || dT < 12 || Math.hypot(car.mark.x - p.x, car.mark.z - p.z) > 5) { car.mark = { x: p.x, z: p.z }; car.jamT = 0; } else if ((car.jamT += dt) > STUCK && !direct && car.route) {
    car.jamT = STUCK - 1;
    if (skipAhead(car, car.route, game, list)) { car.mark = null; car.reverseT = car.stuckT = car.waitT = car.routeT = 0; return; }
  }
  car.update(dt, ctl);
}

/** Dimentica percorso e manovre in corso (cambio di compito). */
export function freshStart(car) {
  Object.assign(car, { route: null, routeT: 0, stuckT: 0, reverseT: 0, waitT: 0, jamT: 0, mark: null });
}
