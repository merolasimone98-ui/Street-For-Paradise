// Multiplayer: passeggeri sui mezzi degli amici. In auto si sale accanto al guidatore e, su city car, berline e SUV,
// anche sul divanetto posteriore (posti 2 e 3); in moto, scooter e quad dietro al pilota. Chi sale manda nel suo stato
// ps = { d: id del guidatore, u: uid del mezzo, s: posto }: il guidatore e gli altri amici lo vedono seduto sul mezzo
// (remoteplayers.js), mentre lui segue il mezzo dell'amico interpolato, senza fisica propria, finché non scende con F.
// Mai su bici, monopattini, monoposto, mezzi da gara o d'esame.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { multiplayer, MP_SEATS_MAX } from './multiplayer.js';
import { GROUPS } from './playerstate.js';
import { audio } from './audio.js';

const BOARD_SPEED = 2.2; // m/s: si sale solo con il mezzo quasi fermo
const LEAVE_SPEED = 3; // m/s: per scendere il mezzo deve rallentare
const CHECK_EVERY = 0.4; // s: controllo dei posti contesi tra due amici
const _p = new THREE.Vector3();

/**
 * Posti per i passeggeri di un mezzo (0 = nessuno): 1 su moto, scooter e quad; in auto 1 (sportive) o 3 (con il
 * divanetto posteriore). np = il guidatore non accetta passeggeri (mezzo da gara o d'esame).
 */
export function passengerSeats(v, np = false) {
  if (!v || !v.spec || np || v.driverDummy || v.owner === 'race' || v.owner === 'exam') return 0;
  if (v.spec.ride) return v.kind === 'moto' || v.kind === 'scooter' || v.kind === 'quad' ? 1 : 0;
  if (!v.layout) return 0;
  return v.hasRearBench ? MP_SEATS_MAX : 1;
}

/** Campo ps arrivato dalla rete, ripulito: { d, u, s } oppure null. */
export function cleanPs(p) {
  if (!p || typeof p !== 'object') return null;
  const d = typeof p.d === 'string' && /^[A-Za-z0-9]{1,8}$/.test(p.d) ? p.d : null;
  const u = typeof p.u === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(p.u) ? p.u : null;
  const s = Number.isInteger(p.s) && p.s >= 1 && p.s <= MP_SEATS_MAX ? p.s : null;
  return d && u && s ? { d, u, s } : null;
}

/**
 * Mette a sedere il modello di un amico (makePerson) al posto `seat` del mezzo e ne anima la posa.
 * Auto: figlio della scocca (segue beccheggio e rollio), stato 'drive' con i bersagli del passeggero.
 * Due ruote e quad: figlio del mezzo, dietro al pilota, stato 'ride' in posa 'pillion'. false se il posto non c'è.
 */
export function seatPerson(v, mesh, anim, seat, dt, phone = false) {
  if (v.spec.ride) {
    // Figlio del mezzo come il pilota: segue piega, impennata e sterzate senza ritardi
    if (mesh.parent !== v.mesh) {
      v.mesh.add(mesh);
      mesh.rotation.set(0, 0, 0);
    }
    mesh.position.copy(v.pillionLocal(mesh.userData.hipHeight, _p));
    mesh.visible = true;
    anim.update(dt, { speed: 0, grounded: true, state: 'ride', lean: v.lean || 0, rideStyle: 'pillion', phone });
    return true;
  }
  const fit = v.passengerFit(mesh, seat);
  if (!fit) return false;
  if (mesh.parent !== v.cabin) {
    v.cabin.add(mesh);
    mesh.rotation.set(0, 0, 0);
  }
  mesh.position.copy(fit.meshPos);
  mesh.visible = v.hasCabin;
  anim.update(dt, { speed: 0, grounded: true, state: 'drive', look: 0, drive: fit.pose, phone });
  return true;
}

/* =====================================================================
   Il giocatore come passeggero sul mezzo di un amico (uno per Game: game.passenger)
   ===================================================================== */
export class PassengerService {
  constructor(game) {
    this.game = game;
    this.ride = null; // { d, u, s, key, name, checkT }
    this._q = new THREE.Quaternion();
  }

  get active() {
    return !!this.ride;
  }

  /** Mezzo dell'amico su cui sei seduto (Vehicle cinematico di remoteplayers.js) o null. */
  get vehicle() {
    const car = this.car();
    return car ? car.v : null;
  }

  car() {
    const rp = this.game.remotes;
    return this.ride && rp ? rp.cars.get(this.ride.key) || null : null;
  }

  /** Campo ps del tuo stato per gli amici (null a piedi o alla guida). */
  wire() {
    const r = this.ride;
    return r ? { d: r.d, u: r.u, s: r.s } : null;
  }

  driverName(id) {
    const rec = multiplayer.peers.get(id);
    return (rec && rec.name) || 'Amico';
  }

  /** Posti del mezzo (d, u) già presi dagli altri amici: posto → id di chi lo occupa. */
  takenSeats(d, u) {
    const out = new Map();
    const world = this.game.worldKey;
    for (const [id, rec] of multiplayer.peers) {
      const last = rec.last;
      if (!last || last.hid || last.w !== world) continue;
      const ps = cleanPs(last.ps);
      if (ps && ps.d === d && ps.u === u) out.set(ps.s, id);
    }
    return out;
  }

  freeSeat(car, max) {
    const taken = this.takenSeats(car.id, car.uid);
    for (let s = 1; s <= max; s++) if (!taken.has(s)) return s;
    return 0;
  }

  /** Mezzo guidato da un amico a portata di mano (a piedi, all'aperto, nella stessa città). */
  nearestCar(feet) {
    const g = this.game;
    const rp = g.remotes;
    if (!rp || !multiplayer.inRoom || g.interior || g.driving || this.ride) return null;
    let best = null, bestD = Infinity;
    for (const car of rp.cars.values()) {
      if (!car.driven || car.world !== g.worldKey || !car.v.mesh.visible) continue;
      if (!passengerSeats(car.v, car.np)) continue;
      const p = car.v.body.position;
      const d = Math.hypot(p.x - feet.x, p.z - feet.z);
      if (d < car.v.spec.len / 2 + 1.3 && d < bestD) { bestD = d; best = car; }
    }
    return best;
  }

  /** [F] accanto al mezzo di un amico: salire come passeggero. */
  consider(feet, setF) {
    const car = this.nearestCar(feet);
    if (car) setF(`salire come passeggero (${this.driverName(car.id)})`, () => this.board(car));
  }

  board(car) {
    const g = this.game;
    if (this.ride || g.driving || g.interior || g.transitioning || g.knockdown) return;
    const max = passengerSeats(car.v, car.np);
    if (!max) return;
    if (Math.abs(car.v.speed) > BOARD_SPEED) {
      g.toast('Aspetta che il mezzo si fermi per salire.', 2200);
      audio.error();
      return;
    }
    const seat = this.freeSeat(car, max);
    if (!seat) {
      g.toast('Non c\'è più posto su questo mezzo.', 2400);
      audio.error();
      return;
    }
    const v = car.v;
    const pl = g.player;
    this.ride = { d: car.id, u: car.uid, s: seat, key: car.key, name: this.driverName(car.id), checkT: CHECK_EVERY };
    pl.setPhysicsEnabled(false);
    pl.aiming = false;
    pl.phone = !!(g.tabMenu && g.tabMenu.phoneOpen);
    pl.setHeld(pl.phone ? 'phone' : null);
    // In sella dietro al pilota con il casco scelto nell'inventario
    const st = g.state;
    if (v.spec.ride) pl.showHelmet(st.helmet && st.has(st.helmet) ? st.helmet : null);
    g.rig.firstPerson = false;
    g.rig.maxDist = v.spec.ride ? 8 : 12;
    g.rig.targetDist = v.spec.ride ? 4.8 : 7.5;
    g.rig.height = v.spec.ride ? 1.6 : 1.3;
    g.rig.yaw = v.heading + Math.PI;
    g.viewBack = null;
    this.place();
    audio.door();
    g.toast(`Sei salito sul mezzo di ${this.ride.name}: F per scendere.`, 3000);
  }

  /** Ogni fotogramma, prima della fisica: il mezzo c'è ancora, il guidatore è a bordo, il posto è libero. */
  update(dt) {
    const g = this.game, r = this.ride;
    if (!r) return;
    if (g.transitioning || g.interior || g.paradise || g.inferno || g.driving || g.knockdown) { this.leave('silent'); return; }
    const car = this.car();
    const gone = !multiplayer.inRoom || !car || car.world !== g.worldKey;
    if (gone || !car.driven || car.v.fallen) {
      // Il guidatore a terra senza mezzo = caduta (impennata, stoppie, incidente): anche il passeggero cade
      const drv = multiplayer.peers.get(r.d);
      const last = drv && drv.last;
      const fell = (car && car.v.fallen) || (last && !last.v && last.po === 'l');
      this.leave(fell ? 'crash' : gone ? 'gone' : 'driver');
      return;
    }
    r.checkT -= dt;
    if (r.checkT > 0) return;
    r.checkT = CHECK_EVERY;
    const max = passengerSeats(car.v, car.np);
    if (!max) { this.leave('driver'); return; }
    // Due amici sullo stesso posto: resta chi ha l'id più basso, l'altro passa al primo posto libero
    const taken = this.takenSeats(r.d, r.u);
    const other = taken.get(r.s);
    if (r.s > max || (other && other < multiplayer.selfId)) {
      let next = 0;
      for (let s = 1; s <= max; s++) if (!taken.has(s)) { next = s; break; }
      if (next) r.s = next;
      else this.leave('full');
    }
  }

  /** Dopo la posa dei mezzi: il giocatore al suo posto (segue piega, beccheggio e rollio del mezzo). */
  place() {
    const r = this.ride;
    const car = this.car();
    if (!r || !car) return;
    const v = car.v, pl = this.game.player;
    pl.setHeld(pl.phone ? 'phone' : null);
    v.mesh.updateMatrixWorld(true);
    if (v.spec.ride) {
      const seat = v.mesh.localToWorld(v.pillionLocal(pl.mesh.userData.hipHeight, _p));
      pl.rideQuat = v.mesh.quaternion;
      pl.rideLean = v.lean || 0;
      pl.pedalPhase = null;
      pl.kickPhase = null;
      pl.signal = 0;
      pl.rideStyle = 'pillion';
      pl.setPose('ride', seat, v.heading);
      return;
    }
    const fit = v.passengerFit(pl.mesh, r.s);
    if (!fit) { this.leave('driver'); return; }
    if (!v.hasCabin) { // carrozzeria da file senza interni: come al posto di guida, il corpo non si disegna
      pl.setPose('hidden', _p.copy(v.mesh.position), v.heading);
      return;
    }
    pl.drivePose = fit.pose;
    pl.rideSteer = 0;
    pl.phoneFront = false;
    pl.rideQuat = v.cabin.getWorldQuaternion(this._q);
    pl.setPose('drive', v.cabin.localToWorld(_p.copy(fit.meshPos)), v.heading);
  }

  /** F: si scende (con il mezzo quasi fermo). */
  requestLeave() {
    const car = this.car();
    if (car && Math.abs(car.v.speed) > LEAVE_SPEED) {
      this.game.toast('Aspetta che il mezzo rallenti per scendere.', 2000);
      audio.error();
      return;
    }
    this.leave('user');
  }

  /** Punto di discesa: accanto al tuo posto, altrimenti dall'altra parte, altrimenti dietro al mezzo. */
  exitPoint(v, seat) {
    const p = v.body.position, h = v.heading;
    const fx = Math.sin(h), fz = Math.cos(h); // avanti
    const rx = Math.cos(h), rz = -Math.sin(h); // +X del mezzo
    let side = -1, lz = 0;
    if (v.spec.ride) lz = v.spec.seatZ - 0.36;
    else {
      const fit = v.passengerFit(this.game.player.mesh, seat);
      if (fit) { side = Math.sign(fit.hip.x) || -1; lz = fit.hip.z; }
    }
    const off = v.spec.ride ? 0.95 : (v.spec.wid || 1.8) / 2 + 0.7;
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

  /**
   * Giù dal mezzo, a piedi accanto al proprio posto con la fisica di nuovo attiva (a meno che il gioco non ti stia
   * già portando altrove). reason: 'user' | 'driver' | 'gone' | 'crash' | 'full' | 'silent'.
   */
  leave(reason = 'user') {
    const g = this.game, r = this.ride;
    if (!r) return;
    this.ride = null;
    const pl = g.player;
    const car = g.remotes ? g.remotes.cars.get(r.key) : null;
    const wasSeated = pl.pose === 'drive' || pl.pose === 'ride';
    const seatPos = pl.posePosition ? pl.posePosition.clone() : pl.feet;
    const helm = g.helmetFactor();
    pl.drivePose = null;
    pl.rideQuat = null;
    pl.rideStyle = null;
    pl.rideLean = 0;
    pl.rideSteer = 0;
    pl.phoneFront = false;
    pl.showHelmet(null);
    g.rig.maxDist = g.interior ? 4 : 10;
    g.rig.height = 1.55;
    g.rig.targetDist = Math.min(g.rig.targetDist, 5);
    if (!wasSeated) return; // un'altra scena (ospedale, prigione, Inferno…) ha già spostato il giocatore
    const v = car ? car.v : null;
    if (v) v.updateCockpit(false);
    g.rig.firstPerson = false;
    const ex = v ? this.exitPoint(v, r.s) : { x: seatPos.x, z: seatPos.z, facing: pl.facing };
    const y = Math.max(0.35, (v ? v.body.position.y : seatPos.y) - 0.3);
    if (reason === 'crash') {
      // Il mezzo è caduto: anche il passeggero finisce a terra per qualche istante (il casco dimezza i danni)
      const dmg = Math.round(9 * helm);
      g.state.damage(dmg);
      g.state.changeHappiness(-4, 'Caduta dal mezzo di un amico');
      audio.crash(0.8);
      audio.hurt();
      pl.setPose('lie', new THREE.Vector3(ex.x, y - 0.2, ex.z), ex.facing);
      g.knockdown = { t: 0, dur: 1.6, x: ex.x, z: ex.z, facing: ex.facing };
      g.toast(`Il mezzo di ${r.name} è caduto: sei finito a terra! −${dmg} salute.`, 3200);
      return;
    }
    pl.setPose('auto');
    pl.setPhysicsEnabled(true);
    pl.setPosition(ex.x, y, ex.z, ex.facing);
    pl.updateHeld(g.state.equipped);
    if (reason !== 'silent') audio.door();
    const texts = {
      driver: `${r.name} è sceso dal mezzo: sei sceso anche tu.`,
      gone: 'Il mezzo dell\'amico non c\'è più: sei sceso.',
      full: 'Il tuo posto è stato preso da un altro amico: sei sceso.',
    };
    if (texts[reason]) g.toast(texts[reason], 2800);
  }
}
