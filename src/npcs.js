// NPC: pedoni sui marciapiedi, barboni a cui donare, e la classe base per camerieri e poliziotti.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { makePerson, HumanAnimator, randomLook, rootFromHips, riseCurve, hipLift } from './characters.js';
import { Passersby } from './passersby.js';
import { GROUPS } from './playerstate.js';
import { disposeObject3D } from './ui.js';
import { BLOCK, GRID, CELL, HALF, RINGS, districtForRow, SIDEWALK_H } from './world.js';
import { audio } from './audio.js';
import { localFirstName, localNickname } from './names.js';

const SIDEWALK_Y = SIDEWALK_H;

// Cadute (investimenti, spinte, spari): gravità del volo, attrito della scivolata a terra, durata della rialzata
const FALL_G = 14;
const SLIDE_DECEL = 7;
const RISE_TIME = 1.2;
const FALL_MASK = GROUPS.WORLD | GROUPS.VEHICLE;
const _ra = new CANNON.Vec3(), _rb = new CANNON.Vec3();
const _ray = new CANNON.RaycastResult();
const _root = new THREE.Vector3(), _hip = new THREE.Vector3();
const _rc = {};

/** Quota del terreno (strada, marciapiede, scalini) sotto (x, z), cercata scendendo da fromY; fallback se non c'è. */
export function groundUnder(physics, x, z, fromY, fallback = 0) {
  _ra.set(x, fromY, z);
  _rb.set(x, fromY - 6, z);
  _ray.reset();
  physics.raycastClosest(_ra, _rb, { collisionFilterMask: GROUPS.WORLD, skipBackfaces: true }, _ray);
  return _ray.hasHit ? _ray.hitPointWorld.y : fallback;
}

/** Spazio libero da a verso b prima di un muro, un palo o un veicolo (skip = corpo da ignorare); Infinity se libero. */
export function obstacleDist(physics, ax, ay, az, bx, by, bz, skip = null) {
  _ra.set(ax, ay, az);
  _rb.set(bx, by, bz);
  let best = Infinity;
  physics.raycastAll(_ra, _rb, { collisionFilterMask: FALL_MASK, skipBackfaces: true }, (r) => {
    if (r.body !== skip && r.distance < best) best = r.distance;
  });
  return best;
}

const blockCenter = (i) => -HALF + i * CELL + CELL / 2;

function lerpAngle(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/**
 * Persona non giocante con corpo cinematico Cannon (sincronizzato con il modello). lazy = passante lontano (passersby.js):
 * modello e animatore nascono solo quando servono (`mesh`, `animator`) e il corpo fisico entra in gioco da vicino.
 */
export class Npc {
  constructor(scene, physics, look, { x, y = 0, z, facing = 0, name = null, radius = 0.33, lazy = false }) {
    this.scene = scene;
    this.physics = physics;
    this.look = look;
    // Nome coerente con la nazione della città in cui si gioca (names.js)
    this.name = name || localFirstName(look.sex);
    this.person = null;
    this.anim = null;
    this.pos = new THREE.Vector3(x, y, z);
    this.facing = facing;
    this.speed = 0;
    this.path = null;
    this.pathIdx = 0;
    this.walkSpeed = 1.3;
    this.onArrive = null;
    this.pose = 'auto';
    this.lookTarget = null;
    this.full = this.solid = !lazy; // modello in scena, corpo nel mondo fisico
    this.body = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC });
    this.body.addShape(new CANNON.Sphere(radius), new CANNON.Vec3(0, radius, 0));
    this.body.addShape(new CANNON.Sphere(radius), new CANNON.Vec3(0, 1.2, 0));
    this.body.collisionFilterGroup = GROUPS.NPC;
    this.body.collisionFilterMask = GROUPS.PLAYER | GROUPS.VEHICLE;
    this.body.position.set(x, y, z);
    if (lazy) return;
    scene.add(this.mesh);
    physics.addBody(this.body);
    this.sync();
  }

  get mesh() { if (!this.person) this.build(); return this.person; }
  get animator() { if (!this.anim) this.build(); return this.anim; }
  get hasModel() { return !!this.person; }

  build() {
    this.person = makePerson(this.look);
    this.person.userData.npc = this; // per il raycast dei proiettili
    this.anim = new HumanAnimator(this.person);
  }

  /** Libera il modello (chi esce di scena); se servirà ancora rinasce da solo. */
  drop() {
    if (!this.person) return;
    this.scene.remove(this.person);
    disposeObject3D(this.person);
    this.person = this.anim = null;
  }

  /** Un'altra persona al posto di questa: aspetto, nome e posizione nuovi (il modello vecchio va già tolto con drop). */
  reuse(look, x, y, z, facing = 0) {
    this.look = look;
    this.name = localFirstName(look.sex);
    this.pos.set(x, y, z);
    this.facing = facing;
    this.stop();
    this.pathIdx = 0;
    this.pose = 'auto';
    this.onArrive = this.onRecover = this.savedPath = this.lookTarget = this.fall = this.reactPose = this.reactLook = null;
    this.downT = this.fleeT = this.reactT = this.ghostT = this.slowT = 0;
    this.inConversation = this.calling = this.held = this.hitByPlayer = this.snapGround = false;
    this.body.collisionResponse = true;
    this.body.position.set(x, y, z);
  }

  walkTo(points, speed = 1.3, onArrive = null) {
    this.path = points.map((p) => new THREE.Vector3(p.x, p.y ?? this.pos.y, p.z));
    this.pathIdx = 0;
    this.walkSpeed = speed;
    this.onArrive = onArrive;
  }

  stop() {
    this.path = null;
    this.speed = 0;
  }

  /**
   * Caduta fisica: il bacino vola con la velocità data (vh orizzontale lungo dX/dZ, vy verticale), il corpo ruota
   * fino a pitchTo (−π/2 sulla schiena, +π/2 a pancia in giù) con l'orientamento yaw, poi scivola, resta a terra lie
   * secondi e si rialza. skip = corpo da ignorare nei controlli dei muri (il mezzo che l'ha investito), quiet = muto.
   */
  startFall(dX, dZ, vh, vy, pitchTo, yaw, lie, skip = null, quiet = false) {
    const prev = this.fall;
    if (!prev && !this.full) this.sync(); // era solo un'istanza leggera: il modello parte da dove si trova
    this.mesh.updateMatrixWorld(true);
    this.mesh.userData.hips.getWorldPosition(_hip);
    if (this.pose === 'sit' || this.pose === 'phone') this.pose = 'auto';
    this.stop();
    this.onArrive = null;
    this.reactT = 0;
    this.lookTarget = null;
    this.savedPath = null;
    this.hitByPlayer = false;
    const g = groundUnder(this.physics, _hip.x, _hip.z, _hip.y + 1, this.pos.y);
    const yawNow = prev ? prev.yawNow : this.facing;
    const pitch = prev ? prev.pitch : 0;
    this.fall = {
      phase: 'fly', t: 0, hx: _hip.x, hy: Math.max(_hip.y, g + 0.12), hz: _hip.z,
      vx: dX * vh, vy, vz: dZ * vh,
      yaw0: yawNow, yawNow, yaw, pitchFrom: pitch, pitch, pitchTo, roll: 0,
      spin: Math.random() < 0.5 ? -1 : 1, ground: g, lie, lieT: lie, skip, quiet,
    };
    this.downT = lie + 3;
    // Il corpo fisico resta, ma non respinge più i mezzi (niente «palo invisibile» sopra chi è a terra)
    this.body.collisionResponse = false;
  }

  /**
   * Investito da un mezzo che va nella direzione (dX, dZ) a speed m/s: viene sbalzato in avanti (oltre i 16 m/s
   * scavalca il cofano), a pancia in giù se guardava il mezzo, sulla schiena se l'urto arriva da dietro; la testa
   * finisce verso il mezzo. Più l'urto è forte, più a lungo resta a terra (il tempo per fermarsi a soccorrerlo).
   * ride = moto o scooter (urto più basso). false se è già in volo o a terra.
   */
  hitBy(dX, dZ, speed, { ride = false, skip = null, quiet = false } = {}) {
    const f = this.fall;
    if (f && f.phase !== 'rise') return false;
    const yawNow = f ? f.yawNow : this.facing;
    let prone = Math.sin(yawNow) * dX + Math.cos(yawNow) * dZ < 0;
    if (f && Math.abs(f.pitch) > 0.8) prone = f.pitch > 0; // ancora quasi a terra: resta sullo stesso lato
    const yaw = prone ? Math.atan2(-dX, -dZ) : Math.atan2(dX, dZ);
    const sp = Math.abs(speed);
    let vh, vy;
    if (ride) { vh = sp * 0.6 + 1; vy = 1 + 0.12 * sp; } else if (sp <= 16) { vh = Math.min(sp * 1.08 + 1.2, 19); vy = 1.2 + 0.2 * sp; } else { vh = sp * 0.75; vy = Math.min(8.5, 4 + 0.15 * sp); }
    this.startFall(dX, dZ, vh, vy, prone ? Math.PI / 2 : -Math.PI / 2, yaw, 4 + Math.min(6, sp * 0.4) + Math.random() * 2.5, skip, quiet);
    return true;
  }

  /** Colpito (o spinto a terra): cade all'indietro, resta sdraiato per qualche secondo, poi si rialza. */
  knockDown(seconds = 12) {
    const f = this.fall;
    if (f && f.phase !== 'rise') {
      f.lie = Math.max(f.lie, seconds);
      if (f.phase === 'lie') f.lieT = Math.max(f.lieT, seconds);
      this.downT = Math.max(this.downT, seconds + 1.2);
      return;
    }
    const yaw = f ? f.yawNow : this.facing;
    this.startFall(-Math.sin(yaw), -Math.cos(yaw), 1.8, 0.2, -Math.PI / 2, yaw, seconds);
  }

  /** Soccorso: si rialza subito (se è a terra e fermo). */
  helpUp() {
    const f = this.fall;
    if (f && f.phase === 'lie') { f.lie = 0; f.lieT = 0; }
  }

  /** A terra e fermo (non mentre vola, scivola o si sta già rialzando): si può soccorrere. */
  canBeHelped() {
    return !!this.fall && this.fall.phase === 'lie';
  }

  /**
   * Spinto da un mezzo mentre è a terra o scivola: rotola più in là nella direzione (px, pz) invece di finire sotto
   * le ruote. true se si è mosso (al massimo una spinta ogni 0,4 s).
   */
  nudge(px, pz, power) {
    const f = this.fall;
    if (!f || (f.phase !== 'slide' && f.phase !== 'lie')) return false;
    const now = performance.now();
    if (now - (f.nudgeAt || 0) < 400) return false;
    f.nudgeAt = now;
    f.vx = px * power;
    f.vz = pz * power;
    if (f.phase === 'lie') {
      f.phase = 'slide';
      f.lie = Math.max(f.lieT, 1.5);
    }
    return true;
  }

  /** Appena rialzato resta «fantasma» per un istante (esce da sotto un'auto senza spingerla). */
  tickGhost(dt) {
    if (!(this.ghostT > 0)) return;
    this.ghostT -= dt;
    if (this.ghostT > 0) return;
    if (this.underVehicle()) this.ghostT = 0.4; else this.body.collisionResponse = true;
  }

  /** Si è rialzato a ridosso di un mezzo: torna solido solo quando ne è uscito, altrimenti la fisica lo sparerebbe via. */
  underVehicle() {
    const p = this.pos, r = 0.35;
    return this.physics.bodies.some((b) => {
      if (b.collisionFilterGroup !== GROUPS.VEHICLE) return false;
      const l = b.aabb.lowerBound, u = b.aabb.upperBound;
      return p.x > l.x - r && p.x < u.x + r && p.z > l.z - r && p.z < u.z + r && p.y < u.y && p.y + 1.7 > l.y;
    });
  }

  /** Volo, scivolata, attesa a terra e rialzata (startFall): il bacino guida e la radice del modello lo segue. */
  updateFall(dt, animate) {
    const f = this.fall;
    const sc = this.mesh.userData.scale || 1;
    f.t += dt;
    let state = 'sprawl', k = 0;
    if (f.phase !== 'rise') {
      const kk = Math.min(1, f.t / 0.45);
      f.pitch = f.pitchFrom + (f.pitchTo - f.pitchFrom) * kk * (2 - kk);
      f.yawNow = lerpAngle(f.yaw0, f.yaw, Math.min(1, f.t / 0.3));
      f.roll = Math.sin(f.t * 10) * 0.3 * (1 - kk) * f.spin;
    }
    if ((f.phase === 'fly' || f.phase === 'slide') && dt > 0) {
      const v = Math.hypot(f.vx, f.vz);
      if (v > 1e-3) {
        const step = v * dt;
        const dx = f.vx / v, dz = f.vz / v;
        // Muri, pali e auto ferme: il corpo si ferma contro l'ostacolo (con un piccolo rimbalzo)
        const ry = THREE.MathUtils.clamp(f.hy, f.ground + 0.25, f.ground + 1.4);
        const reach = step + 0.3 + 0.95 * sc * Math.abs(Math.sin(f.pitch));
        const free = obstacleDist(this.physics, f.hx, ry, f.hz, f.hx + dx * reach, ry, f.hz + dz * reach, f.skip);
        let adv = step;
        if (free < reach) {
          adv = Math.max(0, free - (reach - step));
          f.vx *= -0.12;
          f.vz *= -0.12;
          if (!f.quiet) audio.land(0.8);
        }
        f.hx += dx * adv;
        f.hz += dz * adv;
        f.ground = groundUnder(this.physics, f.hx, f.hz, Math.max(f.hy, f.ground) + 1.2, f.ground);
      }
    }
    if (f.phase === 'fly') {
      f.vy -= FALL_G * dt;
      f.hy += f.vy * dt;
      // Mentre il corpo ruota i piedi non scendono mai sotto il terreno
      const floor = f.ground + Math.max(0.12, 0.05 + 0.88 * sc * Math.cos(f.pitch));
      if (f.hy < floor) f.hy = floor;
      state = 'tumble';
      if (f.hy <= f.ground + 0.121 && f.vy < 0) {
        f.phase = 'slide';
        f.vx *= 0.5;
        f.vz *= 0.5;
        f.vy = 0;
        if (!f.quiet) audio.land(1.1);
      }
    } else if (f.phase === 'slide') {
      const v = Math.hypot(f.vx, f.vz);
      const nv = Math.max(0, v - SLIDE_DECEL * dt);
      if (nv <= 0.02) { f.vx = 0; f.vz = 0; f.phase = 'lie'; f.lieT = f.lie; } else { f.vx *= nv / v; f.vz *= nv / v; }
      f.hy += (f.ground + 0.12 - f.hy) * Math.min(1, dt * 12);
    } else if (f.phase === 'lie') {
      f.lieT -= dt;
      this.downT = Math.max(0.01, f.lieT + 1.2);
      f.hy += (f.ground + 0.12 - f.hy) * Math.min(1, dt * 12);
      if (f.lieT <= 0) {
        f.phase = 'rise';
        f.t = 0;
        f.ox = f.hx;
        f.oz = f.hz;
        f.dy0 = f.hy - (f.ground + 0.12);
      }
    }
    if (f.phase === 'rise') {
      k = Math.min(1, f.t / RISE_TIME);
      riseCurve(_rc, k, f.pitchTo > 0, sc);
      f.hx = f.ox + Math.sin(f.yawNow) * _rc.s * sc;
      f.hz = f.oz + Math.cos(f.yawNow) * _rc.s * sc;
      f.hy = f.ground + _rc.y + f.dy0 * (1 - _rc.a);
      f.pitch = _rc.p;
      f.roll = 0;
      state = 'rise';
      this.downT = 0.01;
      if (k >= 1) {
        // In piedi: torna a camminare (il manager decide dove: giro dell'isolato, angolo, cartone)
        this.fall = null;
        this.downT = 0;
        this.facing = f.yawNow;
        const gy = groundUnder(this.physics, f.hx, f.hz, f.ground + 1.5, f.ground);
        this.pos.set(f.hx, gy, f.hz);
        this.mesh.rotation.set(0, this.facing, 0);
        this.ghostT = 1.5;
        this.snapGround = true;
        this.body.velocity.set(0, 0, 0);
        this.body.position.set(f.hx, gy, f.hz);
        const cb = this.onRecover;
        this.onRecover = null;
        if (cb) cb(this);
        if (animate) {
          this.sync();
          this.animator.update(dt, { speed: 0, grounded: true, state: 'auto' });
        }
        return;
      }
    }
    if (animate) {
      this.animator.update(dt, { speed: 0, grounded: true, state, prone: f.pitchTo > 0, rise: k });
      // Rialzata: il bacino si posa sull'altezza reale dell'animazione (piedi e ginocchia restano a terra)
      if (f.phase === 'rise') f.hy = f.ground + hipLift(this.mesh.userData.hips.position.y, sc) + f.dy0 * (1 - _rc.a);
    }
    const hipH = this.mesh.userData.hips.position.y * sc;
    rootFromHips(_root, f.hx, f.hy, f.hz, f.yawNow, f.pitch, hipH, f.roll);
    this.mesh.position.copy(_root);
    this.mesh.rotation.set(f.pitch, f.yawNow, f.roll, 'YXZ');
    this.pos.set(f.hx, f.ground, f.hz);
    this.body.velocity.set(0, 0, 0);
    this.body.position.set(f.hx, f.ground, f.hz);
  }

  update(dt, animate = true) {
    if (this.fall) { this.updateFall(dt, animate); return; }
    this.tickGhost(dt);
    let moving = false;
    if (this.path && this.pose === 'auto') {
      const target = this.path[this.pathIdx];
      const dx = target.x - this.pos.x, dz = target.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.08) {
        this.pos.y = target.y;
        this.pathIdx++;
        if (this.pathIdx >= this.path.length) {
          this.snapGround = false;
          const cb = this.onArrive;
          this.path = null;
          this.onArrive = null;
          if (cb) cb(this);
        }
      } else {
        const step = Math.min(d, this.walkSpeed * dt);
        this.pos.x += (dx / d) * step;
        this.pos.z += (dz / d) * step;
        // Rialzato in mezzo alla strada: segue l'asfalto e sale sul marciapiede solo quando ci arriva
        if (this.snapGround) this.pos.y += (groundUnder(this.physics, this.pos.x, this.pos.z, this.pos.y + 0.6, target.y) - this.pos.y) * Math.min(1, dt * 14);
        else this.pos.y += (target.y - this.pos.y) * Math.min(1, dt * 6);
        this.facing = lerpAngle(this.facing, Math.atan2(dx, dz), 1 - Math.exp(-8 * dt));
        moving = true;
      }
    }
    if (!moving && this.lookTarget) {
      const a = Math.atan2(this.lookTarget.x - this.pos.x, this.lookTarget.z - this.pos.z);
      this.facing = lerpAngle(this.facing, a, 1 - Math.exp(-5 * dt));
    }
    this.speed += ((moving ? this.walkSpeed : 0) - this.speed) * Math.min(1, dt * 8);
    this.body.velocity.set(0, 0, 0);
    this.body.position.set(this.pos.x, this.pos.y, this.pos.z);
    if (!animate) return; // lontano dal giocatore: si muove ma non si anima (prestazioni)
    this.sync();
    // Reazioni momentanee (clacson, abbaglianti) sopra la camminata
    const state = this.reactT > 0 && this.reactPose ? this.reactPose : this.pose === 'auto' ? 'auto' : this.pose;
    this.animator.update(dt, { speed: this.speed, grounded: true, state });
  }

  sync() {
    if (this.pose === 'sit' && this.seatY != null) {
      this.mesh.position.set(this.pos.x, this.seatY - this.mesh.userData.hipHeight + 0.05, this.pos.z);
    } else {
      this.mesh.position.copy(this.pos);
    }
    this.mesh.rotation.y = this.facing;
  }

  setVisible(v) {
    this.mesh.visible = v;
  }

  dispose() {
    this.physics.removeBody(this.body);
    this.drop();
  }
}

/* ---------- Frasi ---------- */
const TALK_GOOD = [
  'Buongiorno! Si vede che sei una brava persona.',
  'Grazie per aver salutato, non lo fa più nessuno.',
  'Che bella giornata, vero? Dio ti benedica.',
  'Ti ho visto aiutare quel signore l\'altro giorno. Bravo!',
];
const TALK_NEUTRAL = [
  'Scusa, vado di fretta.',
  'Conosci un buon ristorante qui vicino? C\'è una trattoria in centro.',
  'Hai visto i prezzi delle case? Assurdo.',
  'Il concessionario in periferia fa buoni prezzi sulle moto.',
  'Se ti serve contante c\'è un bancomat sul marciapiede.',
  'Questa città non dorme mai.',
];
const TALK_BAD = [
  'Stai lontano da me.',
  'Ho sentito parlare di te... meglio non avere guai.',
  'Non ho niente per te, vattene.',
];
const HOMELESS_THANKS = [
  'Grazie di cuore. Che Dio ti benedica.',
  'Non so come ringraziarti… oggi potrò mangiare.',
  'Sei un angelo. Ricorderò il tuo volto.',
  'Grazie, fratello. La gente di solito non mi guarda nemmeno.',
];

/* ---------- Gestore NPC ---------- */
export class NpcManager {
  constructor(scene, physics, world, state, rng) {
    this.scene = scene;
    this.physics = physics;
    this.world = world;
    this.state = state;
    this.rng = rng;
    this.pedestrians = [];
    this.homeless = [];
    this.giftMeshes = [];
    this.visible = true;
    this.walkers = new Passersby(this); // giri, attraversamenti, folla attorno al giocatore
  }

  /** Partita pronta: da qui la folla attorno a te (setCrowd: quanti, fin dove persone vere, fin dove si vedono). */
  join(game) { this.game = game; this.walkers.join(game); }
  setCrowd(c) { this.walkers.setCrowd(c); }
  /** Folla leggera, con la camera già al suo posto. */
  draw(camera) { if (this.visible) this.walkers.draw(camera); }
  /** Passante disegnato leggero colpito da un raggio (spari da lontano). */
  rayHit(origin, dir, max) { return this.walkers.rayHit(origin, dir, max); }

  /** Passante senza modello finché non ti avvicini. */
  create(look, x, z, facing) { return new Npc(this.scene, this.physics, look, { x, y: SIDEWALK_Y, z, facing, lazy: true }); }

  /** Si cammina da (ax, az) a (bx, bz) senza urtare muri, pali o arredi (r = mezza larghezza delle spalle)? */
  free(ax, az, bx, bz, r = 0.22) {
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1, nx = (dz / l) * r, nz = (-dx / l) * r;
    for (const s of [-1, 1]) if (obstacleDist(this.physics, ax + nx * s, 0.65, az + nz * s, bx + nx * s, 0.65, bz + nz * s) !== Infinity) return false;
    return true;
  }

  /** Chi è a piedi sulla carreggiata: passanti, processione, agenti e chi è finito a terra. Le auto si fermano. */
  onRoad() {
    const g = this.game, out = this.walkers.road.slice();
    const add = (n) => { if (n && n.pos.y < SIDEWALK_Y * 0.7) out.push({ x: n.pos.x, z: n.pos.z }); };
    for (const n of this.homeless) if (n.fall) add(n);
    for (const n of this.dealers || []) if (n.fall) add(n);
    if (g && g.procession && g.procession.npcs.length) { add(g.procession.priest); g.procession.npcs.forEach(add); }
    if (g && g.police) g.police.officers.forEach(add);
    if (g && g.patrols) g.patrols.onRoad(add);
    if (g && g.market) g.market.people().forEach(add);
    return out;
  }

  spawnPedestrians(count) {
    const W = this.walkers;
    for (let i = 0; i < count; i++) {
      // 70% in centro città, 30% nei quartieri residenziali
      const inCity = this.rng() < 0.7;
      const span = inCity ? GRID : GRID + RINGS * 2;
      const off = inCity ? 0 : -RINGS;
      const r = off + Math.floor(this.rng() * span), c = off + Math.floor(this.rng() * span);
      const dir = this.rng() < 0.5 ? -1 : 1;
      const start = Math.floor(this.rng() * 4);
      const t = this.rng();
      const npc = new Npc(this.scene, this.physics, randomLook(this.rng), { x: 0, y: SIDEWALK_Y, z: 0, lazy: true });
      npc.baseSpeed = 1.1 + this.rng() * 0.6;
      npc.kind = 'pedestrian';
      npc.talkedDay = -1;
      // Sul lato tra l'angolo start e il successivo, già in cammino
      W.setLoop(npc, r, c, dir, start);
      npc.pos.copy(W.corner(npc, start)).lerp(W.corner(npc, start + dir), t);
      npc.body.position.set(npc.pos.x, npc.pos.y, npc.pos.z);
      npc.idx = (start + dir + 4) % 4;
      W.leg(npc);
      this.pedestrians.push(npc);
    }
  }

  spawnHomeless(spots) {
    spots.forEach((s, i) => {
      const id = `h${i}`;
      const look = { ...randomLook(this.rng), shirt: 0x5b5346, pants: 0x3e3a33, shoes: 0x2b2620, sleeves: 'long', cap: null, glasses: false, beard: true, sex: 'm', hairStyle: 'curly', hair: 0x6b6b66 };
      const npc = new Npc(this.scene, this.physics, look, { x: s.x, y: SIDEWALK_Y, z: s.z, facing: s.facing, name: localFirstName(look.sex) });
      npc.kind = 'homeless';
      npc.id = id;
      npc.pose = 'sit';
      npc.seatY = SIDEWALK_Y + 0.32;
      // Cassetta, cartone, bicchiere
      const g = new THREE.Group();
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 0.4), new THREE.MeshStandardMaterial({ color: 0x8a6a45, roughness: 1 }));
      crate.position.set(0, 0.15, -0.05);
      const card = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, 0.02), new THREE.MeshStandardMaterial({ color: 0xc9a77a, roughness: 1 }));
      card.position.set(0.45, 0.18, 0.35);
      card.rotation.y = -0.4;
      card.rotation.x = -0.3;
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.1, 12), new THREE.MeshStandardMaterial({ color: 0xe8e2d6, roughness: 0.8 }));
      cup.position.set(-0.3, 0.05, 0.45);
      g.add(crate, card, cup);
      g.position.set(s.x, SIDEWALK_Y, s.z);
      g.rotation.y = s.facing;
      g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      this.scene.add(g);
      npc.props = g;
      npc.spot = s;
      this.homeless.push(npc);
      this.refreshGifts(npc);
    });
  }

  /** Spacciatori: felpa scura e cappellino, appoggiati in un angolo appartato. */
  spawnDealers(spots) {
    this.dealers = [];
    spots.forEach((s, i) => {
      const look = { ...randomLook(this.rng), shirt: 0x1a1b1f, pants: 0x24262b, shoes: 0x111111, sleeves: 'long', cap: 0x15161a, glasses: i % 2 === 0, sex: 'm' };
      const npc = new Npc(this.scene, this.physics, look, { x: s.x, y: SIDEWALK_Y, z: s.z, facing: s.facing, name: localNickname(i) });
      npc.kind = 'dealer';
      npc.home = s;
      this.dealers.push(npc);
    });
  }

  nearestDealer(x, z, maxDist = 2.2) {
    let best = null, bestD = maxDist;
    for (const n of this.dealers || []) {
      if (n.downT > 0) continue; // a terra non vende niente
      const d = Math.hypot(n.pos.x - x, n.pos.z - z);
      if (d < bestD) { bestD = d; best = n; }
    }
    return best;
  }

  /**
   * Investimento (game.checkPedestrianHits): n viene sbalzato nella direzione (dX, dZ) e cade (Npc.hitBy); chi è
   * vicino si spaventa e scappa. Rialzato, torna alle sue abitudini (giro dell'isolato, angolo, cartone).
   * player = l'hai investito tu (soccorrendolo non guadagni Aura), quiet = senza urla (lontano da te).
   */
  hit(n, dX, dZ, speed, { ride = false, skip = null, player = false, quiet = false } = {}) {
    if (!n.hitBy(dX, dZ, speed, { ride, skip, quiet })) return false;
    n.savedPath = null;
    n.fleeT = 0;
    n.hitByPlayer = !!player;
    const x = n.pos.x, z = n.pos.z;
    n.onRecover = (m) => this.recover(m, x, z);
    if (!quiet) setTimeout(() => audio.scream(n.look && n.look.sex === 'f'), 60 + Math.random() * 160);
    this.panic(x, z, 26);
    return true;
  }

  /** Colpito da uno sparo (o spinto a terra): cade all'indietro (Npc.knockDown) e, rialzato, torna alle sue abitudini. */
  knockDown(n, seconds = 12) {
    n.knockDown(seconds);
    if (!n.fall) return;
    n.fleeT = 0;
    const x = n.pos.x, z = n.pos.z;
    n.onRecover = (m) => this.recover(m, x, z);
  }

  /** Dopo la caduta ognuno torna a quello che faceva (agenti e processione li guidano i loro servizi). */
  recover(n, x, z) {
    n.lookTarget = null;
    if (n.afterFall) { n.afterFall(); return; } // agenti dei posti di blocco (roadofficers.js)
    if (n.kind === 'pedestrian') this.walkers.rejoin(n, x, z);
    else if (n.kind === 'dealer' && n.home) n.walkTo([{ x: n.home.x, y: SIDEWALK_Y, z: n.home.z }], 1.5);
    else if (n.kind === 'homeless' && n.spot) {
      n.walkTo([{ x: n.spot.x, y: SIDEWALK_Y, z: n.spot.z }], 0.9, () => { n.pose = 'sit'; n.facing = n.spot.facing; });
    }
  }

  /** Mostra accanto al barbone i regali "visibili" (sacco a pelo, tenda, coperta). */
  refreshGifts(npc) {
    if (npc.giftGroup) { this.scene.remove(npc.giftGroup); disposeObject3D(npc.giftGroup); }
    const gifts = this.state.homelessGifts[npc.id] || {};
    const g = new THREE.Group();
    if (gifts.sacco_a_pelo) {
      const bag = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.3, 6, 12), new THREE.MeshStandardMaterial({ color: 0x2f6b9a, roughness: 0.8 }));
      bag.rotation.z = Math.PI / 2;
      bag.position.set(-1.2, 0.2, 0.1);
      g.add(bag);
    }
    if (gifts.tenda) {
      const tent = new THREE.Mesh(new THREE.ConeGeometry(1.1, 1.3, 4), new THREE.MeshStandardMaterial({ color: 0x4f7a3a, roughness: 0.9 }));
      tent.rotation.y = Math.PI / 4;
      tent.scale.set(1, 1, 1.4);
      tent.position.set(1.7, 0.65, -0.3);
      g.add(tent);
    }
    if (gifts.coperta) {
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.05, 0.5), new THREE.MeshStandardMaterial({ color: 0x8b3a3a, roughness: 1 }));
      bl.position.set(0, 0.33, 0.15);
      g.add(bl);
    }
    g.position.set(npc.spot.x, SIDEWALK_Y, npc.spot.z);
    g.rotation.y = npc.spot.facing;
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.scene.add(g);
    npc.giftGroup = g;
  }

  setVisible(v) {
    this.visible = v;
    this.walkers.setVisible(v);
    for (const n of [...this.homeless, ...(this.dealers || [])]) {
      n.setVisible(v);
      if (n.props) n.props.visible = v;
      if (n.giftGroup) n.giftGroup.visible = v;
    }
  }

  /**
   * Panico (furto, rapina, spari): i passanti vicini scappano di corsa lungo il marciapiede,
   * nella direzione opposta al pericolo, e qualcuno urla.
   */
  panic(x, z, radius = 45) {
    let screams = 0;
    for (const n of this.pedestrians) {
      const d = Math.hypot(n.pos.x - x, n.pos.z - z);
      // Chi sta chiamando il 112 (witness.js) resta fermo al telefono
      if (d > radius || n.inConversation || n.calling || n.fall) continue;
      const wasFleeing = n.fleeT > 0;
      n.fleeT = 8 + Math.random() * 4;
      n.reactT = 0;
      if (!wasFleeing || d < 12) this.walkers.flee(n, x, z);
      if (!wasFleeing && screams < 2 && d < 30) {
        screams++;
        setTimeout(() => audio.scream(n.look && n.look.sex === 'f'), Math.random() * 400);
      }
    }
  }

  /** Clacson: chi è vicino sobbalza e si gira verso il rumore. */
  startle(x, z, radius = 22) {
    for (const n of this.pedestrians) {
      if (n.fleeT > 0 || n.inConversation || n.fall) continue;
      if (Math.hypot(n.pos.x - x, n.pos.z - z) > radius) continue;
      n.reactT = 1.3;
      n.reactPose = 'startle';
      n.reactLook = { x, z };
    }
  }

  /** Abbaglianti puntati addosso: si coprono gli occhi. */
  dazzle(x, z, heading, range = 45) {
    const fx = Math.sin(heading), fz = Math.cos(heading);
    for (const n of this.pedestrians) {
      if (n.fleeT > 0 || n.reactT > 0 || n.fall) continue;
      const dx = n.pos.x - x, dz = n.pos.z - z;
      const d = Math.hypot(dx, dz);
      if (d > range || d < 2) continue;
      if ((dx * fx + dz * fz) / d < 0.95) continue;
      n.reactT = 2.2;
      n.reactPose = 'shield';
      n.reactLook = { x, z };
    }
  }

  update(dt, playerFeet) {
    if (!this.visible) return;
    this.walkers.update(dt, playerFeet);
    for (const h of this.homeless) {
      const d = h.pos.distanceTo(playerFeet);
      h.lookTarget = d < 6 ? playerFeet : null;
      if (d < 120) h.update(dt);
      else if (h.fall) h.update(dt, false); // la caduta finisce anche lontano (niente corpi sospesi a mezz'aria)
    }
    for (const s of this.dealers || []) {
      const d = s.pos.distanceTo(playerFeet);
      s.lookTarget = d < 9 ? playerFeet : { x: s.pos.x + Math.sin(s.home.facing), z: s.pos.z + Math.cos(s.home.facing) };
      s.mesh.visible = d < 80;
      if (d < 80) s.update(dt);
      else if (s.fall) s.update(dt, false);
    }
  }

  /** NPC interagibile più vicino. */
  nearest(x, z, maxDist = 2.0) {
    let best = null, bestD = maxDist;
    // Anche uno spacciatore a terra si può soccorrere
    for (const n of [...this.homeless, ...this.pedestrians, ...(this.dealers || []).filter((d) => d.downT > 0)]) {
      const d = Math.hypot(n.pos.x - x, n.pos.z - z);
      if (d < bestD) { bestD = d; best = n; }
    }
    return best;
  }

  talkLine(aura) {
    const pool = aura >= 65 ? [...TALK_GOOD, ...TALK_NEUTRAL] : aura <= 25 ? [...TALK_BAD, ...TALK_NEUTRAL] : TALK_NEUTRAL;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  thanksLine() {
    return HOMELESS_THANKS[Math.floor(Math.random() * HOMELESS_THANKS.length)];
  }

  /** Posizioni per la mappa grande (chi gira tutta la città, non la folla che si forma attorno a te). */
  mapDots() {
    return [
      ...this.pedestrians.filter((n) => !n.extra).map((n) => ({ x: n.pos.x, z: n.pos.z, kind: 'pedestrian' })),
      ...this.homeless.map((n) => ({ x: n.pos.x, z: n.pos.z, kind: 'homeless' })),
    ];
  }

  dispose() {
    this.walkers.dispose();
    for (const n of [...this.pedestrians, ...this.homeless, ...(this.dealers || [])]) {
      n.dispose();
      if (n.props) { this.scene.remove(n.props); disposeObject3D(n.props); }
      if (n.giftGroup) { this.scene.remove(n.giftGroup); disposeObject3D(n.giftGroup); }
    }
    this.pedestrians = [];
    this.homeless = [];
    this.dealers = [];
  }
}

/** Sceglie dove far sedere i barboni (lontano dalle porte), in centro e periferia. */
export function pickHomelessSpots(world, rng, count = 5) {
  const spots = [];
  const featureKeys = new Set(Object.keys(world.features));
  const candidates = [];
  for (let r = 2; r < GRID; r++) for (let c = 0; c < GRID; c++) {
    if (featureKeys.has(`${r},${c}`)) continue;
    const dist = districtForRow(r);
    if (dist.id === 'rich') continue;
    candidates.push([r, c]);
  }
  for (let i = 0; i < count && candidates.length; i++) {
    const [r, c] = candidates.splice(Math.floor(rng() * candidates.length), 1)[0];
    const cx = blockCenter(c), cz = blockCenter(r);
    const south = rng() < 0.5;
    const off = BLOCK / 2 - 3.6;
    spots.push({ x: cx + (rng() < 0.5 ? -12 : 12), z: south ? cz + off : cz - off, facing: south ? 0 : Math.PI });
  }
  return spots;
}
