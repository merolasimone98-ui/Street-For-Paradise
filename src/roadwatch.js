// Infrazioni stradali (game.roadwatch): le riconosce da come guidi, fa protestare chi ti sta attorno (clacson e lampeggio)
// e avvisa le pattuglie (patrols.js), che accendono la sirena solo se ti hanno visto davvero.
// - velocità: 50 km/h in città e 70 sui viali fuori; gli agenti tollerano TOLERANCE km/h in più;
// - sorpasso azzardato: oltre la mezzeria accanto a chi va nella tua direzione, con qualcuno di fronte, vicino a un incrocio
//   o troppo forte; oppure rientrando a un palmo dal suo muso;
// - guida contromano, distanza di sicurezza non rispettata, frenata brusca e passaggio bloccato (mai vicino agli incroci, dove
//   fermarsi è normale), sgommata (W + S), rosso, veicolo senza targa, fari spenti di notte.
// Bici e monopattini, gare dell'autodromo ed esami di guida sono esclusi.
import { HALF, CELL, RINGS, GRID, ROAD, URBAN_HALF, isRoundabout } from './world.js';
import { RB } from './roundabouts.js';
import { PENALTIES } from './items.js';
import { audio } from './audio.js';

export const CITY_LIMIT = 50, AVENUE_LIMIT = 70; // km/h
const TOLERANCE = 15; // km/h oltre il limite prima che un agente ti fermi
const TICK = 0.08; // s tra un'occhiata e l'altra
const AGAIN = 6; // s prima che la stessa infrazione conti di nuovo
const NEAR_CROSS = 20; // m dall'asse dell'incrocio: qui non si sorpassa, e fermarsi è normale
const HOOT = 34; // m: chi si trova più vicino può protestare con il clacson

/** In bici e in monopattino, in gara e all'esame non ti ferma nessuno. */
export const exempt = (v) => v.kind === 'bike' || v.kind === 'kick' || v.owner === 'race' || v.owner === 'exam';

/** Multa per i km/h oltre il limite, a scaglioni come nel Codice della Strada. */
export const speedFine = (over) => (over > 60 ? 845 : over > 40 ? 543 : over > 10 ? 173 : 42);

/** Limite nel punto (x, z): strade della città, viali d'accesso. */
export const speedLimit = (x, z) => (Math.abs(x) < URBAN_HALF + 9 && Math.abs(z) < URBAN_HALF + 9 ? CITY_LIMIT : AVENUE_LIMIT);

/** Ogni infrazione: voce del verbale, che cosa dice l'agente, quanto costa e fin dove la vede (m). */
export const INFRACTIONS = {
  speed: { name: 'Eccesso di velocità', say: 'Andava troppo forte per questa strada.', see: 75 },
  red: { name: 'Passaggio con il rosso', say: 'Ha attraversato l\'incrocio con il rosso.', see: 60, fine: PENALTIES.redLightFine },
  overtake: { name: 'Sorpasso azzardato', say: 'Quel sorpasso era pericoloso.', see: 60, fine: PENALTIES.overtakeFine },
  wrongway: { name: 'Guida contromano', say: 'Viaggiava contromano.', see: 60, fine: PENALTIES.overtakeFine },
  burnout: { name: 'Sgommata in strada', say: 'Ha fatto sgommare le ruote in mezzo alla strada.', see: 65, fine: PENALTIES.burnoutFine },
  brake: { name: 'Frenata brusca senza motivo', say: 'Ha frenato di colpo senza motivo, con un veicolo dietro.', see: 50, fine: PENALTIES.brakeFine },
  block: { name: 'Intralcio alla circolazione', say: 'Stava bloccando il passaggio a chi era dietro.', see: 50, fine: PENALTIES.brakeFine },
  tail: { name: 'Distanza di sicurezza non rispettata', say: 'Era troppo vicino al veicolo davanti.', see: 48, fine: PENALTIES.distanceFine },
  plate: { name: 'Veicolo senza targa', say: 'Il suo veicolo è senza targa.', see: 26, fine: PENALTIES.noPlateFine },
  lights: { name: 'Fari spenti di notte', say: 'Viaggiava di notte con i fari spenti.', see: 45, fine: PENALTIES.lightsFine },
};
/** Importo di un'infrazione vista: { kind, kmh, lim }. */
export const fineOf = (w) => (w.kind === 'speed' ? speedFine(w.kmh - w.lim) : INFRACTIONS[w.kind].fine);
/** Voce del verbale (la velocità porta anche i numeri). */
export const rowOf = (w) => (w.kind === 'speed' ? `Eccesso di velocità: ${Math.round(w.kmh)} km/h (limite ${w.lim})` : INFRACTIONS[w.kind].name);

const MIN = -RINGS, MAX = GRID + RINGS;
const line = (v) => Math.max(MIN, Math.min(MAX, Math.round((v + HALF) / CELL)));

/**
 * Dove sei rispetto alla strada: { d (senso di marcia), lat (m a destra della mezzeria), next e prev (m dagli incroci davanti
 * e dietro), key } oppure { junction: true } dentro un incrocio o una rotatoria, null fuori strada o di traverso.
 */
export function roadAt(p, heading) {
  const i = line(p.x), j = line(p.z), x = p.x - (i * CELL - HALF), z = p.z - (j * CELL - HALF), half = ROAD / 2;
  if (Math.abs(p.x) > URBAN_HALF + half || Math.abs(p.z) > URBAN_HALF + half) return null;
  const vert = Math.abs(x) < half, hor = Math.abs(z) < half;
  if (vert && hor) return { junction: true };
  if (!vert && !hor) return null;
  const s = vert ? Math.cos(heading) : Math.sin(heading);
  if (Math.abs(s) < 0.75) return null;
  const k = Math.sign(s), rel = ((vert ? p.z : p.x) + HALF) / CELL, up = Math.floor(rel), next = (k > 0 ? up + 1 - rel : rel - up) * CELL, prev = CELL - next;
  // Bracci di una rotatoria: la carreggiata è divisa dalle isole spartitraffico
  const ring = (n) => (vert ? isRoundabout(i, n) : isRoundabout(n, j)), a = k > 0 ? up + 1 : up, b = k > 0 ? up : up + 1;
  if ((ring(a) && next < RB.reach + 2) || (ring(b) && prev < RB.reach + 2)) return { junction: true };
  return { d: vert ? [0, k] : [k, 0], lat: vert ? -x * k : z * k, next, prev, key: `${vert ? `v${i}` : `h${j}`}${k}` };
}

export class RoadWatch {
  constructor(game) {
    this.game = game;
    this.t = 0;
    this.clear();
  }

  /** Mezzo nuovo o fermata finita: si riparte da zero. */
  clear() {
    this.v = null;
    this.acc = this.seeT = 0;
    this.q = { burn: 0, pass: 0, wrong: 0, tail: 0, block: 0, dark: 0 }; // secondi da cui dura ogni comportamento
    this.past = []; // ultimo mezzo secondo: { t, s (velocità), lat, key, hp }
    this.last = {}; // quando è stata contata l'ultima volta ogni infrazione
    this.at = null;
    this.unlit = false; // di notte a fari spenti da qualche secondo
  }

  update(dt) {
    const g = this.game, v = g.driving;
    this.t += dt;
    if (!v || g.interior || g.transitioning || g.knockdown || g.paradise || g.inferno || exempt(v)) { if (this.v) this.clear(); return; }
    if (v !== this.v) { this.clear(); this.v = v; }
    if ((this.acc += dt) < TICK) return;
    this.look(v, this.acc);
    this.acc = 0;
  }

  /** Altri mezzi sulla tua strada: { c, f (m davanti a te), l (m alla tua destra), lat, gap (tra i paraurti), same }. */
  around(v, p, R) {
    const out = [], [dx, dz] = R.d, half = v.spec.len / 2;
    for (const c of this.game.traffic.cars) {
      if (!c.pts.length || c.d > 75) continue;
      const x = c.x - p.x, z = c.z - p.z, f = x * dx + z * dz, l = z * dx - x * dz, lat = R.lat + l, k = Math.sin(c.heading) * dx + Math.cos(c.heading) * dz;
      if (Math.abs(lat) < 6.8 && Math.abs(k) > 0.7) out.push({ c, f, l, lat, gap: Math.abs(f) - half - c.half, same: k > 0 });
    }
    return out;
  }

  /** Qualcosa di fermo (o qualcuno a piedi) nella corsia davanti a te, entro `far` metri? */
  hurdle(v, p, R, far) {
    const g = this.game, [dx, dz] = R.d, hit = (x, z, lim) => { const f = (x - p.x) * dx + (z - p.z) * dz, lat = R.lat + (z - p.z) * dx - (x - p.x) * dz; return f > -7 && f < far && lat > 0.4 && lat < lim; };
    for (const o of [...g.vehicles.list, ...g.patrols.obstacles(), ...g.police.cars]) if (o !== v && Math.abs(o.speed) < 1.5 && hit(o.body.position.x, o.body.position.z, 5)) return true;
    return g.traffic.cars.some((c) => c.pts.length && c.d < far + 5 && c.speed < 1.2 && hit(c.x, c.z, 5)) || g.traffic.people.some((q) => hit(q.x, q.z, 6.5));
  }

  look(v, h) {
    const g = this.game, q = this.q, p = v.body.position, b = v.body.velocity, fast = Math.hypot(b.x, b.z), kmh = fast * 3.6;
    const jump = this.at && Math.hypot(p.x - this.at.x, p.z - this.at.z) > 12;
    this.at = { x: p.x, z: p.z };
    if (jump) { this.past = []; return; }
    const hold = (k, on, up = 1, down = 2) => (q[k] = on ? q[k] + h * up : Math.max(0, q[k] - h * down));
    if (hold('burn', v.burnK > 0.5) > 0.45) this.hit('burnout', v);

    const R = v.speed > -0.4 ? roadAt(p, v.heading) : null, on = !!R && !R.junction, near = on ? this.around(v, p, R) : [];
    this.past.push({ t: this.t, s: v.speed, lat: on ? R.lat : 0, key: on ? R.key : '', hp: v.health });
    while (this.past[0].t < this.t - 0.62) this.past.shift();
    const was = this.past[0], half = v.spec.len / 2, side = near.filter((o) => o.same);
    // Davanti e dietro a te, nella tua fila
    const first = (list) => list.reduce((m, o) => (!m || o.gap < m.gap ? o : m), null);
    const front = first(side.filter((o) => o.f > 0 && Math.abs(o.l) < 1.5)), back = first(side.filter((o) => o.f < 0 && Math.abs(o.l) < 1.7));

    // Sorpasso: di fianco a chi va nella tua direzione, con il mezzo oltre la mezzeria
    const beside = on && R.lat < -0.3 ? side.find((o) => o.c.speed > 1.2 && o.lat > 1 && o.l > 1.9 && Math.abs(o.f) < half + o.c.half + 1.5) : null;
    const oncoming = on && near.some((o) => !o.same && o.lat < 0 && o.f > 0 && o.f < 46 && o.c.speed > 1);
    if (hold('pass', !!beside && fast > beside.c.speed + 0.8 && (oncoming || R.next < NEAR_CROSS || kmh > 85)) > 0.22) this.hit('overtake', v, beside && beside.c);
    // Rientro a un palmo dal muso di chi hai appena superato
    if (back && back.c.speed > 3 && back.gap < 1.2 + back.c.speed * 0.32 && was.key === R.key && Math.abs(back.lat - was.lat) > 1.7) this.hit('overtake', v, back.c);
    // Contromano (non mentre superi qualcuno o aggiri un mezzo fermo)
    if (hold('wrong', on && R.lat < -1.2 && fast > 5 && !beside && !this.hurdle(v, p, R, 22), 1, 2.5) > 2.6) { this.hit('wrongway', v); q.wrong = 0; }
    // Attaccato a chi ti precede
    if (hold('tail', !!front && front.gap < Math.max(2.4, fast * 0.33) && fast > 6.5 && front.c.speed > 4, 1, 1.5) > 2.2) { this.hit('tail', v, front && front.c); q.tail = 0.5; }
    // Inchiodata senza motivo con qualcuno dietro: non vicino a un incrocio, non per un urto
    if (on && was.s > 8 && was.s - v.speed > 5 && was.hp === v.health && R.next > NEAR_CROSS && back && back.gap < 14 && back.c.speed > 3.5 && !(front && front.gap < 16) && !this.hurdle(v, p, R, 18)) this.hit('brake', v, back.c);
    // Fermo in mezzo alla corsia: chi è dietro aspetta o deve aggirarti dalla corsia opposta
    const stuck = on && fast < 0.4 && R.lat > -4.6 && R.lat < 5 && R.next > NEAR_CROSS - 4 && R.prev > 12 && !v.broken && v.fuel !== 0 && !g.patrols.stop && !(front && front.gap < 9)
      ? g.traffic.cars.find((c) => (c.blockedT > 1.5 && c.d < 26) || (c.pass && c.d < 15)) : null;
    if (hold('block', !!stuck, 1, fast > 2 ? 4 : 0.3) > 4.5) { this.hit('block', v, stuck); q.block = 1; }

    // Cose che si vedono finché durano
    const lim = speedLimit(p.x, p.z), dark = hold('dark', (g.lastNight || 0) > 0.5 && g.lightLevel() === 0 && kmh > 10) > 4, bare = g.plates.missing(v);
    this.unlit = dark;
    if (bare) g.plates.track(h, v);
    if ((this.seeT -= h) > 0) return;
    this.seeT = 0.24;
    if (kmh > lim + TOLERANCE) g.patrols.notice('speed', v, { kmh, lim });
    if (dark) g.patrols.notice('lights', v);
    if (bare) g.patrols.notice('plate', v);
  }

  /** Infrazione appena commessa: chi l'ha subita (`by`) e chi l'ha vista protestano, una pattuglia che ti vede ti ferma. */
  hit(kind, v, by = null) {
    const t = this.last[kind];
    if (t !== undefined && this.t - t < AGAIN) return false;
    this.last[kind] = this.t;
    this.protest(v, by);
    return this.game.patrols.notice(kind, v);
  }

  /** Semaforo rosso (game.checkRedLight): true se un agente ti ha visto e ti ferma lui. */
  red(v) { return !exempt(v) && this.hit('red', v); }

  /** Clacson: subito chi hai ostacolato, poi uno o due automobilisti che ti hanno davanti agli occhi. */
  protest(v, by = null) {
    const g = this.game, p = v.body.position, list = [];
    for (const c of g.traffic.cars) {
      if (c === by || !c.pts.length || c.own || c.d > HOOT) continue;
      const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz) || 1;
      if ((dx * Math.sin(c.heading) + dz * Math.cos(c.heading)) / d > 0.25) list.push(c);
    }
    list.sort((a, b) => a.d - b.d);
    if (by && !by.own) g.traffic.hoot(by, 0.12 + Math.random() * 0.2, 'long');
    list.slice(0, by ? 1 : 2).forEach((c, n) => g.traffic.hoot(c, 0.4 + n * 0.5 + Math.random() * 0.3));
  }

  /** Lampo dell'autovelox o del semaforo. */
  static flash() {
    audio.cameraFlash();
    const el = document.createElement('div');
    el.className = 'cam-flash';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 700);
  }
}
