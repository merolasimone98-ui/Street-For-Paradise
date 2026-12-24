// Panchine all'aperto: Piazza del Monumento, parchi, lungomare e stazione (banchine e atrio). Con [E] ti siedi sul posto
// libero più vicino: mai su quello di un viaggiatore seduto o di un amico della stanza multiplayer (il posto occupato
// viaggia nello stato di rete come "bn:<panchina>:<posto>", vedi slots.js). Se due giocatori prendono lo stesso posto
// nello stesso istante resta a chi ha la precedenza e l'altro scivola sul posto libero accanto. In stazione, da seduti,
// [E] dice quando parte il tuo treno (o le prossime partenze); [F] ti alzi con un passo in avanti.
// Le panchine le registrano world.js, railway.js e riviera.js con `world.addBench(...)` (nessun uso dell'RNG).
import * as THREE from 'three';
import { friendSlots, slotLost } from './slots.js';

const REACH = 1.6; // distanza massima davanti alla seduta per sederti
const BEHIND = 1.0; // anche da dietro lo schienale, se sei proprio lì
const CHECK_EVERY = 0.4; // controllo dei posti contesi con gli amici (s)
const STAND_STEP = 0.75; // alzandoti fai un passo in avanti
const HIP_BACK = 0.06; // seduti un po' indietro, verso lo schienale

/** Etichetta di rete del posto `i` della panchina `b`. */
export const benchSlot = (b, i) => `bn:${b.id}:${i}`;

/** Punto del posto `i` (sulla seduta, verso lo schienale) in coordinate del mondo. */
export function benchSeatPoint(b, i, back = HIP_BACK) {
  const off = b.seats[i].off;
  const c = Math.cos(b.f), s = Math.sin(b.f);
  return { x: b.x + c * off - s * back, z: b.z - s * off - c * back };
}

export class BenchService {
  constructor(game) {
    this.game = game;
    this.list = (game.world && game.world.benches) || [];
    this.seated = null; // { b, i }
    this.checkT = 0;
  }

  /** Panchina a portata dei piedi (davanti alla seduta o appena dietro, alla stessa quota): { b, d } o null. */
  nearest(feet) {
    let best = null, bd = Infinity;
    for (const b of this.list) {
      const dx = feet.x - b.x, dz = feet.z - b.z;
      if (Math.abs(dx) > 4 || Math.abs(dz) > 4 || Math.abs(feet.y - b.gy) > 0.8) continue;
      const c = Math.cos(b.f), s = Math.sin(b.f);
      const along = dx * c - dz * s; // lungo la seduta
      const front = dx * s + dz * c; // davanti (+) o dietro (−) lo schienale
      if (front < -BEHIND || front > REACH) continue;
      const over = Math.abs(along) - b.len / 2;
      if (over > 0.6) continue;
      const d = Math.max(0, over) + Math.max(0, Math.abs(front) - 0.35);
      if (d < bd) { bd = d; best = b; }
    }
    return best ? { b: best, d: bd } : null;
  }

  /** Posti liberi: né viaggiatori seduti né amici della stanza. */
  freeSeats(b) {
    const taken = friendSlots(this.game, `bn:${b.id}:`);
    const out = [];
    b.seats.forEach((s, i) => { if (!s.npc && !taken.has(benchSlot(b, i))) out.push(i); });
    return out;
  }

  /** Scansione delle interazioni a piedi, all'aperto. */
  consider(feet, consider) {
    const g = this.game;
    if (this.seated || g.driving || g.interior || !this.list.length) return;
    const n = this.nearest(feet);
    if (!n) return;
    const label = n.b.place === 'station' ? 'sederti sulla panchina ad aspettare il treno' : n.b.place === 'airport' ? 'sederti ad aspettare il volo' : n.b.place === 'civic' ? 'sederti in sala d\'attesa' : 'sederti sulla panchina';
    consider(n.d + 0.15, label, () => this.sit(n.b));
  }

  sit(b) {
    const g = this.game;
    if (this.seated || g.driving || g.interior || g.transitioning || g.player.pose !== 'auto') return;
    const free = this.freeSeats(b);
    if (!free.length) { g.toast('La panchina è piena: prova quella accanto.', 2200); return; }
    const feet = g.player.feet;
    const along = (feet.x - b.x) * Math.cos(b.f) - (feet.z - b.z) * Math.sin(b.f);
    free.sort((p, q) => Math.abs(b.seats[p].off - along) - Math.abs(b.seats[q].off - along));
    this.take(b, free[0]);
  }

  /** Ti siedi sul posto `i` (anche per scivolare su quello accanto). */
  take(b, i) {
    const g = this.game;
    this.seated = { b, i };
    g.mpSlot = benchSlot(b, i);
    this.checkT = CHECK_EVERY;
    const p = benchSeatPoint(b, i);
    g.sitAt({ seat: new THREE.Vector3(p.x, b.y + 0.03, p.z), facing: b.f });
  }

  /** Ti alzi: un passo avanti, davanti al tuo posto. */
  stand() {
    const g = this.game, se = this.seated;
    if (!se) return;
    this.seated = null;
    if (g.mpSlot === benchSlot(se.b, se.i)) g.mpSlot = null;
    if (g.player.pose !== 'sit') return;
    const p = benchSeatPoint(se.b, se.i, -STAND_STEP);
    g.player.setPose('auto');
    g.player.setPhysicsEnabled(true);
    g.player.setPosition(p.x, se.b.gy + 0.02, p.z, se.b.f);
  }

  /** Da seduti: [E] in stazione il tuo treno o le prossime partenze, [F] ti alzi. */
  considerSeated(consider, setF) {
    const se = this.seated;
    if (!se) return;
    const g = this.game;
    const rail = g.railway;
    if (se.b.place === 'station' && rail && rail.station) {
      const t = g.state.ticket;
      const mine = !!(t && t.from === rail.cityId);
      consider(0, mine ? 'guardare quando parte il tuo treno' : 'guardare le prossime partenze', () => g.toast(rail.benchInfo(), 5600));
    }
    // In aeroporto: il tuo volo, le prossime partenze o l'attesa accorciata fino all'imbarco
    const fl = g.flights;
    if (se.b.place === 'airport' && fl && fl.A) {
      if (fl.canWait()) consider(0, 'aspettare l\'imbarco (il tempo passa in fretta)', () => fl.wait());
      else consider(0, fl.here() ? 'guardare quando parte il tuo volo' : 'guardare le prossime partenze', () => g.toast(fl.benchInfo(), 5600));
    }
    // In Comune: il tuo numero o l'attesa accorciata fino alla chiamata
    if (se.b.place === 'civic' && g.townhall && g.townhall.isOpen) consider(0, g.townhall.benchLabel(), () => g.townhall.benchUse());
    setF(se.b.place === 'airport' || se.b.place === 'civic' ? 'alzarti' : 'alzarti dalla panchina', () => this.stand());
  }

  update(dt) {
    const se = this.seated;
    if (!se) return;
    const g = this.game;
    // Qualcos'altro ti ha tolto dalla panchina (arresto, svenimento, viaggio, scena): il posto si libera
    if (g.player.pose !== 'sit' || g.driving || g.interior) {
      this.seated = null;
      if (g.mpSlot === benchSlot(se.b, se.i)) g.mpSlot = null;
      return;
    }
    this.checkT -= dt;
    if (this.checkT > 0) return;
    this.checkT = CHECK_EVERY;
    if (!slotLost(g, benchSlot(se.b, se.i))) return;
    // Un amico con la precedenza si è seduto proprio qui: il posto libero più vicino sulla stessa panchina
    const cur = se.b.seats[se.i].off;
    const free = this.freeSeats(se.b).filter((i) => i !== se.i);
    if (free.length) {
      free.sort((p, q) => Math.abs(se.b.seats[p].off - cur) - Math.abs(se.b.seats[q].off - cur));
      this.take(se.b, free[0]);
      g.toast('Quel posto l\'ha preso un amico: ti siedi accanto.', 2400);
    } else {
      this.stand();
      g.toast('La panchina è piena: ti alzi.', 2200);
    }
  }

  dispose() {
    if (this.seated && this.game.mpSlot === benchSlot(this.seated.b, this.seated.i)) this.game.mpSlot = null;
    this.seated = null;
  }
}
