// Multiplayer: taxi condiviso. Chi chiama il taxi siede dietro, dietro al tassista (posto 3), e solo lui sceglie la
// destinazione; fino a 2 amici salgono con F accanto al taxi fermo (posto 1 davanti, posto 2 dietro) e viaggiano in
// prima persona nel taxi dell'amico (remoteplayers.js lo disegna dallo stato `tx`), senza fisica propria. Lo stato
// inviato porta `tr` = { d: chi ha chiamato, s: posto }: tutti vedono i passeggeri seduti al loro posto. All'arrivo
// (o quando chi ha chiamato scende) tutti scendono; con il taxi fermo si scende anche da soli con F. Paga chi ha chiamato.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { multiplayer } from './multiplayer.js';
import { GROUPS } from './playerstate.js';
import { audio } from './audio.js';
import { friendsInWorld, beats, friendName } from './slots.js';
import { TAXI_OWNER_SEAT } from './taxi.js';

const FRIEND_SEATS = [1, 2]; // posti liberi per gli amici (il 3 è di chi ha chiamato)
const BOARD_RANGE = 3.6; // m dal centro del taxi
const STOPPED = 0.8; // m/s: si sale e si scende solo con il taxi fermo
const CHECK_EVERY = 0.4; // s: controllo dei posti contesi
const _p = new THREE.Vector3();

export class TaxiRideService {
  constructor(game) {
    this.game = game;
    this.ride = null; // { d, s, name, checkT, h }
    this._eye = new THREE.Vector3();
  }

  get active() {
    return !!this.ride;
  }

  /** Taxi dell'amico (da remoteplayers.js) o null. */
  taxi() {
    const rp = this.game.remotes;
    return this.ride && rp ? rp.taxis.get(this.ride.d) || null : null;
  }

  get vehicle() {
    const t = this.taxi();
    return t ? t.v : null;
  }

  /** `tr` per gli amici, con la posizione dell'auto (minimappa, targhetta). */
  wire() {
    const r = this.ride, t = this.taxi();
    if (!r || !t) return null;
    const p = t.v.body.position;
    return { d: r.d, s: r.s, x: p.x, y: p.y, z: p.z, h: t.pose ? t.pose.h : t.v.heading };
  }

  /** Posti del taxi di `owner` già presi dagli altri amici: posto → id (il 3 è sempre di chi l'ha chiamato). */
  takenSeats(owner) {
    const out = new Map([[TAXI_OWNER_SEAT, owner]]);
    for (const f of friendsInWorld(this.game)) {
      const tr = f.s.tr;
      if (!tr || tr.d !== owner || f.id === owner) continue;
      const cur = out.get(tr.s);
      if (!cur || (cur !== owner && beats(f.id, cur))) out.set(tr.s, f.id);
    }
    return out;
  }

  /** Taxi di un amico fermo e in attesa a portata di mano (a piedi, all'aperto). */
  nearest(feet) {
    const g = this.game, rp = g.remotes;
    if (!rp || !multiplayer.inRoom || g.interior || g.driving || this.ride || g.passenger.active) return null;
    let best = null, bestD = Infinity;
    for (const [id, t] of rp.taxis) {
      if (!t.v.mesh.visible || !t.state || (t.state.s !== 'w' && t.state.s !== 'b')) continue;
      const p = t.v.body.position;
      const d = Math.hypot(p.x - feet.x, p.z - feet.z);
      if (d < BOARD_RANGE && d < bestD) { bestD = d; best = { id, t }; }
    }
    return best;
  }

  /** [F] accanto al taxi di un amico. */
  consider(feet, setF) {
    const n = this.nearest(feet);
    if (n) setF(`salire sul taxi di ${friendName(n.id)}`, () => this.board(n.id));
  }

  board(owner) {
    const g = this.game;
    if (this.ride || g.driving || g.interior || g.transitioning || g.knockdown || g.passenger.active) return;
    if (g.taxi.state !== 'idle') { g.toast('Hai già chiamato un taxi tuo.', 2200); audio.error(); return; }
    const t = g.remotes && g.remotes.taxis.get(owner);
    if (!t || !t.state || (t.state.s !== 'w' && t.state.s !== 'b')) return;
    if (Math.abs(t.state.sp) > STOPPED) { g.toast('Aspetta che il taxi si fermi.', 2000); audio.error(); return; }
    const taken = this.takenSeats(owner);
    const seat = FRIEND_SEATS.find((s) => !taken.has(s));
    if (!seat) { g.toast('Il taxi è pieno: ci sono già 3 passeggeri.', 2600); audio.error(); return; }
    const pl = g.player;
    this.ride = { d: owner, s: seat, name: friendName(owner), checkT: CHECK_EVERY, h: t.pose ? t.pose.h : t.v.heading };
    pl.setPhysicsEnabled(false);
    pl.aiming = false;
    this.prevFP = g.rig.firstPerson;
    g.rig.firstPerson = true;
    g.rig.yaw = this.ride.h + Math.PI;
    g.rig.pitch = 0.05;
    this.place();
    audio.door();
    g.toast(t.state.s === 'b'
      ? `Sei salito sul taxi di ${this.ride.name}: sceglie lui la destinazione. F per scendere.`
      : `Sei salito sul taxi di ${this.ride.name}: la destinazione la sceglie lui quando sale. F per scendere.`, 3600);
  }

  /** Ogni fotogramma, prima della fisica: il taxi c'è ancora e il posto è tuo. */
  update(dt) {
    const g = this.game, r = this.ride;
    if (!r) return;
    if (g.transitioning || g.interior || g.paradise || g.inferno || g.driving || g.knockdown) { this.leave('silent'); return; }
    const t = this.taxi();
    if (!multiplayer.inRoom || !t || !t.v.mesh.visible) { this.leave('gone'); return; }
    if (t.state && t.state.s === 'l') { this.leave('end'); return; }
    // La visuale ruota con l'auto (si guarda sempre nella stessa direzione rispetto al sedile)
    const h = t.pose ? t.pose.h : t.v.heading;
    let dh = h - r.h;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    if (Math.abs(dh) < 1) g.rig.yaw += dh;
    r.h = h;
    r.checkT -= dt;
    if (r.checkT > 0) return;
    r.checkT = CHECK_EVERY;
    // Due amici sullo stesso posto: resta chi ha la precedenza, l'altro passa al posto libero (o scende)
    const taken = this.takenSeats(r.d);
    const other = taken.get(r.s);
    if (other && other !== multiplayer.selfId && beats(other, multiplayer.selfId)) {
      const next = FRIEND_SEATS.find((s) => !taken.has(s));
      if (next) r.s = next;
      else this.leave('full');
    }
  }

  /** Dopo la posa dei mezzi: il giocatore (nascosto) segue il taxi; la sua posizione serve a minimappa e navigatore. */
  place() {
    const t = this.taxi();
    if (!this.ride || !t) return;
    const p = t.v.body.position;
    this.game.player.setPose('hidden', _p.set(p.x, 0, p.z), t.pose ? t.pose.h : t.v.heading);
  }

  /** Occhi del passeggero al suo posto, in coordinate mondo (seguono beccheggio e rollio della scocca). */
  eyeWorld() {
    const v = this.vehicle;
    if (!v) return this.game.player.feet.clone();
    v.mesh.updateMatrixWorld(true);
    const fit = v.passengerFit(this.game.player.mesh, this.ride.s);
    if (!fit) return v.mesh.localToWorld(this._eye.set(0, 1.2, 0)).clone();
    return v.cabin.localToWorld(this._eye.copy(fit.eye)).clone();
  }

  /** F: si scende solo con il taxi fermo. */
  requestLeave() {
    const t = this.taxi();
    if (t && t.state && Math.abs(t.state.sp) > STOPPED) {
      this.game.toast('Aspetta che il taxi si fermi per scendere.', 2000);
      audio.error();
      return;
    }
    this.leave('user');
  }

  /** Avvisi di chi ha chiamato il taxi: 'go' (si parte), 'skip' (viaggio saltato), 'end' (arrivati). */
  onEvent(from, d) {
    const r = this.ride;
    if (!r || from !== r.d || !d || typeof d !== 'object') return;
    const dest = typeof d.n === 'string' ? d.n.slice(0, 60) : '';
    if (d.k === 'go') this.game.toast(dest ? `${r.name}: «Andiamo a ${dest}!»` : `${r.name} ha scelto la destinazione.`, 3200);
    else if (d.k === 'skip') this.game.toast(`${r.name} salta il resto del viaggio.`, 2200);
    else if (d.k === 'end') this.leave('end', dest);
  }

  /** Punto di discesa accanto al proprio posto (se il marciapiede è libero), altrimenti dall'altro lato o dietro. */
  exitPoint(v, seat) {
    const p = v.body.position, h = v.heading;
    const fx = Math.sin(h), fz = Math.cos(h);
    const rx = Math.cos(h), rz = -Math.sin(h);
    let side = -1, lz = 0;
    const fit = v.passengerFit(this.game.player.mesh, seat);
    if (fit) { side = Math.sign(fit.hip.x) || -1; lz = fit.hip.z; }
    const off = (v.spec.wid || 1.8) / 2 + 0.7;
    const at = (sd) => ({ x: p.x + rx * sd * off + fx * lz, z: p.z + rz * sd * off + fz * lz, facing: h });
    const from = new CANNON.Vec3(p.x, p.y + 0.4, p.z);
    const ray = new CANNON.RaycastResult();
    const blocked = (pt) => {
      ray.reset();
      this.game.physics.raycastClosest(from, new CANNON.Vec3(pt.x, p.y + 0.4, pt.z), { collisionFilterMask: GROUPS.WORLD, skipBackfaces: true }, ray);
      return ray.hasHit;
    };
    for (const pt of [at(side), at(-side)]) if (!blocked(pt)) return pt;
    const back = v.spec.len / 2 + 0.8;
    return { x: p.x - fx * back, z: p.z - fz * back, facing: h };
  }

  /** Giù dal taxi. reason: 'user' | 'end' | 'gone' | 'full' | 'silent' (un'altra scena ha già spostato il giocatore). */
  leave(reason = 'user', dest = '') {
    const g = this.game, r = this.ride;
    if (!r) return;
    const v = this.vehicle;
    this.ride = null;
    const pl = g.player;
    g.rig.firstPerson = !!this.prevFP;
    if (v) v.updateCockpit(false);
    if (pl.pose !== 'hidden') return; // ospedale, prigione, viaggio…: la scena ha già sistemato il giocatore
    const ex = v ? this.exitPoint(v, r.s) : { x: pl.feet.x, z: pl.feet.z, facing: pl.facing };
    pl.setPose('auto');
    pl.setPhysicsEnabled(true);
    pl.setPosition(ex.x, Math.max(0.35, (v ? v.body.position.y : 0) + 0.3), ex.z, ex.facing);
    pl.updateHeld(g.state.equipped);
    if (reason !== 'silent') audio.door();
    const texts = {
      end: dest ? `Siete arrivati a ${dest}: sei sceso dal taxi di ${r.name}.` : `${r.name} è sceso dal taxi: sei sceso anche tu.`,
      gone: `Il taxi di ${r.name} non c'è più: sei sceso.`,
      full: 'Il tuo posto nel taxi è stato preso da un altro amico: sei sceso.',
    };
    if (texts[reason]) g.toast(texts[reason], 3000);
    if (reason === 'end' && dest) g.state.changeHappiness(1, 'Corsa in taxi con un amico');
  }
}
