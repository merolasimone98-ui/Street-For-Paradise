// Traffico NPC: auto, scooter, Vespe e moto che circolano sulla griglia stradale (corsia di destra),
// rispettano i semafori del centro, gli STOP dei quartieri e le precedenze (si fermano prima delle strisce, lasciano passare
// chi attraversa), girano nelle rotatorie in senso antiorario dando la precedenza a chi è già sull'anello, mantengono la
// distanza dal veicolo davanti (e da te), accendono i fari di notte, frenano con le luci di stop e suonano il clacson.
// Chi trova la corsia chiusa da un mezzo fermo (accostato, in panne, fermato dalla polizia) lo supera quando di fronte è
// libero; chi sente una sirena accosta a destra e si ferma.
//
// Quanti sono dipende dal preset grafico (graphics-quality.js, voce «Traffico e passanti»). Ogni mezzo è leggero: posizione,
// percorso, colore. Come si vede dipende dalla distanza:
// - entro NEAR metri è un Vehicle vero preso da un piccolo parco (carrozzeria, abitacolo, conducente, corpo fisico);
// - più lontano è un'istanza di fleet.js (stessa carrozzeria «cotta», PBR, fari, stop, frecce, ruote che girano), con un
//   corpo fisico semplice se ti è comunque vicino.
// I corpi sono CINEMATICI: mesh e corpo coincidono e ti bloccano se ti urtano. Chi si allontana riparte da un'altra strada
// vicino a te, sempre fuori dalla vista (dietro la telecamera, dietro un palazzo o molto lontano).
// Le pattuglie (patrols.js) girano qui dentro con il loro Vehicle: addGuest / removeGuest.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { plateFor } from './licenses.js';
import { Vehicle, SPECS, BLINK_PERIOD, paintTone } from './vehicle.js';
import { VEHICLE_MODELS } from './items.js';
import { makePerson, HumanAnimator, randomLook } from './characters.js';
import { HALF, CELL, RINGS, GRID, ROAD, isSignalized, isRoundabout } from './world.js';
import { RB, ringPath } from './roundabouts.js';
import { roadMatrix, RIDER } from './fleet.js';
import { GROUPS } from './playerstate.js';
import { audio } from './audio.js';
import { disposeObject3D } from './ui.js';
import { MOBILE } from './settings.js';

const MIN = -RINGS, MAX = GRID + RINGS;
const LANE = 3.4; // distanza della corsia dalla mezzeria
const EDGE = ROAD / 2 + 1.2; // ingresso dell'incrocio (inizio della curva)
const IN = Math.hypot(EDGE, LANE) + 0.7; // m dal centro: chi è più vicino sta attraversando l'incrocio
const LINE = 2.8; // m tra il muso di un'auto ferma e l'ingresso dell'incrocio: le strisce pedonali restano libere
const DIRS = [[0, 1], [1, 0], [0, -1], [-1, 0]];
const TAU = Math.PI * 2;
const CARS = ['utilitaria', 'berlina', 'suv', 'utilitaria', 'berlina', 'sportiva', 'berlina', 'utilitaria', 'suv', 'berlina', 'utilitaria', 'berlina'];
const TWO = ['motorino', 'vespa_primavera', 'vespa_special', 'moto_naked', 'scooter125'];
const CAR_COLORS = [0xb3121d, 0x1d3f8f, 0xe8e8e8, 0x222222, 0x8a8f96, 0x2f6b3f, 0xd9a62b, 0x5b2a6e, 0x9ed9c9, 0xc9ccd0, 0x3a4048, 0xf0f0ee];
const JACKETS = [0x2f4b6e, 0x7a2f2f, 0x2c2c30, 0x4a5a3a, 0xd9d4c6, 0x8a5a2b, 0x5b2a6e, 0x1f6f78, 0xc46a2b];

/** Mezzi completi pronti per chi è vicino. */
const POOL = MOBILE
  ? { utilitaria: 2, berlina: 2, suv: 1, sportiva: 1, motorino: 1, vespa_primavera: 1, moto_naked: 1 }
  : { utilitaria: 3, berlina: 3, suv: 2, sportiva: 1, motorino: 1, vespa_primavera: 1, vespa_special: 1, moto_naked: 1, scooter125: 1 };
const NEAR = MOBILE ? 12 : 16; // m: sotto questa distanza il mezzo completo (oltre 100 pezzi: pochi alla volta)
const KEEP = MOBILE ? 17 : 22; // m: oltre torna un'istanza
const KEEP_HURT = 95; // m: un mezzo ammaccato resta completo più a lungo (si vedono i danni)
const TOUCH = 34; // m: chi non ha il mezzo completo ha comunque un corpo fisico semplice
const RECYCLE = 172, LOST = 285; // m: oltre RECYCLE riparte altrove se non si vede, oltre LOST comunque
const FAR = 120; // m: chi è più lontano si aggiorna un fotogramma sì e uno no
const STEP = 3, LOOKS = 12; // punti del percorso controllati davanti al muso (m, numero massimo)
const HEAR = 58, HALT = 36; // m: una sirena alle spalle o di fronte fa accostare a destra, più vicina fa fermare
const ASIDE = 1.15; // m verso il marciapiede quando si accosta
const PASS_GAP = 4.2, PASS_BACK = 9.5; // m lasciati dietro a un mezzo fermo, e quelli per rientrare in corsia dopo averlo superato
const PASS_MAX = 6.2; // m di spostamento massimo a sinistra per superare

const lineAt = (k) => -HALF + k * CELL;
const rightOf = (d) => [-d[1], d[0]];
/** Freccia per la svolta da din a dout: 0 dritto o rotatoria, 1 destra, −1 sinistra (anche l'inversione). */
const signalFor = (din, dout) => {
  if (dout[0] === din[0] && dout[1] === din[1]) return 0;
  const r = rightOf(din);
  return dout[0] === r[0] && dout[1] === r[1] ? 1 : -1;
};
const inRange = (i, j) => i >= MIN && i <= MAX && j >= MIN && j <= MAX;
const clamp = THREE.MathUtils.clamp;
/** Da fermo e di traverso fino alla corsia: parte dritto davanti al muso e si allinea alla strada (curva di Bézier). */
function swing(x, z, heading, d, lane, end) {
  const alongZ = d[1] !== 0, lat = Math.abs(lane - (alongZ ? x : z)), room = alongZ ? (end[1] - z) * d[1] : (end[0] - x) * d[0];
  const fwd = Math.min(Math.max(8, lat * 1.5), Math.max(4, room - 1));
  const bx = alongZ ? lane : x + d[0] * fwd, bz = alongZ ? z + d[1] * fwd : lane, k = Math.hypot(bx - x, bz - z) * 0.5;
  const ax = x + Math.sin(heading) * k, az = z + Math.cos(heading) * k, cx = bx - d[0] * k, cz = bz - d[1] * k, out = [];
  for (let i = 1; i <= 10; i++) {
    const t = i / 10, u = 1 - t, q = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    out.push([q[0] * x + q[1] * ax + q[2] * cx + q[3] * bx, q[0] * z + q[1] * az + q[2] * cz + q[3] * bz]);
  }
  return out;
}
const wrap = (a) => { a %= TAU; return a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a; };
const _m = new THREE.Matrix4();
const _lamp = [0, 0, 0, 0], _wheel = [0, 0];

let NEXT_ID = 1;

export class TrafficManager {
  /**
   * @param {object} game  usa scene, physics, world (semafori), police (volanti), driving, player, npcs
   * @param {() => number} rng generatore del traffico (separato da quello della città)
   * @param {number} count mezzi in circolazione (graphicsOf(...).crowd.cars)
   */
  constructor(game, rng = Math.random, count = 24) {
    this.game = game;
    this.rng = rng;
    this.cars = [];
    this.visible = true;
    this.engines = new Set();
    this.t = 0;
    this.frame = 0;
    this.assignT = 0;
    this.junctions = new Map(); // incrocio → chi sta passando (STOP)
    this.people = []; // chi è sulla carreggiata a piedi (npcs.js)
    this.sirens = []; // volanti a sirena spiegata (ctx.police)
    this.kerb = []; // mezzi fermi lungo i marciapiedi, quando c'è una sirena
    this.kerbT = 0;
    this.cross = false;
    this.strays = []; // mezzi lasciati fermi in mezzo alla strada
    this.strayT = 0;
    this.ctx = null;
    this._v = new THREE.Vector3();
    this._from = new CANNON.Vec3();
    this._to = new CANNON.Vec3();
    this._ray = new CANNON.RaycastResult();
    this._q = {};
    this.look = new Float32Array((LOOKS + 1) * 2);
    this.pool = Object.fromEntries(Object.entries(POOL).map(([model, n]) => [model, Array.from({ length: n }, () => this.makeFull(model))]));
    this.boxes = Array.from({ length: MOBILE ? 8 : 15 }, (_, i) => this.makeBox(i % 3 === 2));
    this.segs = null;
    this.setCount(count, true);
  }

  /* ---------- Mezzi ---------- */
  /** Modelli usati dal traffico (per preparare le istanze durante il caricamento). */
  static get models() { return Object.keys(POOL).concat(MOBILE ? ['vespa_special', 'scooter125'] : []); }

  makeCar() {
    const n = NEXT_ID++, two = n % 3 === 0, rng = this.rng;
    const model = two ? TWO[Math.floor(rng() * TWO.length)] : CARS[Math.floor(rng() * CARS.length)];
    const def = VEHICLE_MODELS[model], spec = { ...SPECS[def.kind], ...(def.spec || {}) };
    const color = CAR_COLORS[Math.floor(rng() * CAR_COLORS.length)];
    return {
      id: `tr${n}`, n, model, two, spec, half: spec.len / 2, halfW: two ? 0.36 : spec.wid / 2, color,
      paint: paintTone(color), tint: new THREE.Color(JACKETS[Math.floor(rng() * JACKETS.length)]),
      cruise: two ? 9 + rng() * 3 : 10.5 + rng() * 2.5,
      x: 9000, z: 9000, heading: 0, speed: 0, yawRate: 0, lean: 0, steer: 0, spin: 0, sig: 0, blinkT: 0, brake: false,
      pts: [], cum: [], s: 0, len: 0, node: null, dir: null, waitT: 0, stopDone: false, blockedT: 0, honkT: 0, lim: Infinity, flashT: 0, prevSpeed: 0,
      stuckT: 0, jamT: 0, ghostT: 0, shift: 0, passT: 0, pass: null, retry: 0, acc: 0, d: 1e9, v: null, unit: null, box: null, own: null,
    };
  }

  /** Mezzo completo con il conducente a bordo, fuori scena finché non serve. */
  makeFull(model) {
    const g = this.game, two = TWO.includes(model);
    const v = new Vehicle(g.scene, g.physics, { model, x: 9000, z: 9000, heading: 0, owner: 'traffic' });
    v.setKinematic();
    v.traffic = true;
    // Il conducente è figlio della mesh del veicolo: ne segue posizione, piega, beccheggio e visibilità
    const mesh = makePerson(two ? RIDER : randomLook(this.rng));
    const shirts = [];
    mesh.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      if (two && o.material.color && o.material.color.getHex() === RIDER.shirt && !shirts.includes(o.material)) shirts.push(o.material);
    });
    let fit = null;
    if (two) {
      mesh.position.set(0, v.spec.seatY - mesh.userData.hipHeight, v.spec.seatZ);
      v.mesh.add(mesh);
    } else {
      // Posto di guida (sinistra = +X) regolato sul conducente; figlio della scocca (beccheggio e rollio)
      fit = v.fitDriver(mesh);
      v.seatDriver(fit);
      mesh.position.copy(fit.meshPos);
      mesh.visible = v.hasCabin;
      v.cabin.add(mesh);
      v.setCabinReveal(0.52); // vetri un po' più chiari: il guidatore si vede da fuori
    }
    const anim = new HumanAnimator(mesh);
    anim.update(1 / 60, two ? { speed: 0, state: 'ride', lean: 0 } : { speed: 0, state: 'drive', drive: v.driverPose(fit) });
    g.scene.remove(v.mesh);
    g.physics.removeBody(v.body);
    v.bodyInWorld = false;
    return { v, car: null, rider: { mesh, anim, two, fit, shirts, animT: 0 } };
  }

  /** Corpo fisico semplice per un mezzo istanziato vicino. */
  makeBox(two) {
    const body = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC });
    const h = two ? new CANNON.Vec3(0.24, 0.6, 0.85) : new CANNON.Vec3(0.92, 0.58, 2.2);
    body.addShape(new CANNON.Box(h), new CANNON.Vec3(0, h.y + 0.22, 0));
    body.collisionFilterGroup = GROUPS.VEHICLE;
    body.collisionFilterMask = GROUPS.PLAYER | GROUPS.NPC | GROUPS.VEHICLE;
    return { body, two, car: null };
  }

  /** Il mezzo ti è vicino: prende un veicolo completo (stesso colore, stessa posa). */
  attach(car, P) {
    this.unbox(car);
    const v = P.v, b = v.body;
    P.car = car;
    car.unit = P;
    car.v = v;
    if (v.color !== car.color) { v.color = car.color; v.applyTune(); }
    v.setPlate(true, plateFor(car.model, `t${car.id}`)); // ogni mezzo del traffico ha la sua targa
    for (const m of P.rider.shirts) m.color.copy(car.tint);
    if (!v.mesh.parent) this.game.scene.add(v.mesh);
    if (!v.bodyInWorld) { this.game.physics.addBody(b); v.bodyInWorld = true; }
    v.teleport(car.x, car.z, car.heading, car.speed);
    b.position.y = b.previousPosition.y = b.interpolatedPosition.y = 0;
    v.wheelSpin = v.rearSpin = car.spin;
    v.lean = car.lean;
    v.steer = car.steer;
    v.indicator = car.sig;
    v.blinkT = car.blinkT;
    v.mesh.visible = this.visible;
    P.rider.animT = 1;
    v.sync(0);
  }

  detach(car) {
    const v = car.v, P = car.unit;
    if (!v || !P) return;
    car.spin = v.wheelSpin;
    if (this.engines.delete(car.id)) audio.engineStop(car.id, true);
    this.game.scene.remove(v.mesh);
    if (v.bodyInWorld) { this.game.physics.removeBody(v.body); v.bodyInWorld = false; }
    if (v.health < 100) v.repair();
    P.car = null;
    car.v = car.unit = null;
  }

  unbox(car) {
    const B = car.box;
    if (!B) return;
    this.game.physics.removeBody(B.body);
    B.car = null;
    car.box = null;
  }

  /** Chi è vicino diventa un mezzo completo, chi si allontana torna un'istanza. */
  assign(reach) {
    const near = [];
    for (const c of this.cars) {
      if (c.own) continue;
      if (c.v && c.d > (c.v.health < 100 ? KEEP_HURT : KEEP + reach)) this.detach(c);
      if (!c.v && c.pts.length && c.d < NEAR + reach) near.push(c);
      if (c.box && c.d > TOUCH + 8) this.unbox(c);
    }
    near.sort((a, b) => a.d - b.d);
    for (const c of near) {
      const units = this.pool[c.model];
      let P = units && units.find((u) => !u.car);
      if (!P && units) {
        // Tutti occupati: cede il posto il più lontano dello stesso modello
        const far = units.reduce((a, u) => (u.car.d > a.car.d ? u : a), units[0]);
        if (far.car.d > c.d + 7 && far.v.health >= 100) { this.detach(far.car); P = far; }
      }
      if (P) this.attach(c, P);
    }
    for (const c of this.cars) {
      if (c.v || c.box || c.own || !c.pts.length || c.d > TOUCH) continue;
      const B = this.boxes.find((b) => !b.car && b.two === c.two);
      if (!B) continue;
      B.car = c;
      c.box = B;
      this.place(B.body, c);
      this.game.physics.addBody(B.body);
    }
  }

  /** Mezzo completo subito, anche da lontano (colpito da uno sparo: si vedono i danni); null se non ce n'è uno libero. */
  promote(car) {
    if (car.v) return car.v;
    const units = this.pool[car.model], P = units && (units.find((u) => !u.car) || units.find((u) => u.car.d > car.d + 7 && u.car.v.health >= 100));
    if (!P) return null;
    if (P.car) this.detach(P.car);
    this.attach(car, P);
    return car.v;
  }

  place(b, car) {
    b.position.set(car.x, 0, car.z);
    b.quaternion.setFromEuler(0, car.heading, 0);
    b.previousPosition.copy(b.position);
    b.interpolatedPosition.copy(b.position);
    b.interpolatedQuaternion.copy(b.quaternion);
    b.velocity.set(0, 0, 0);
    b.aabbNeedsUpdate = true;
  }

  /** Numero di mezzi in circolazione (preset grafico o carico del momento). */
  setCount(n, first = false) {
    n = Math.max(0, Math.round(n));
    this.count = n;
    const p = this.game.mapPosition();
    let own = 0;
    for (const c of this.cars) if (c.own) own++;
    while (this.cars.length - own < n) {
      const c = this.makeCar();
      this.cars.push(c);
      if (first) this.respawn(c, p, true);
    }
    if (this.cars.length - own > n) {
      // Se ne vanno per primi i più lontani
      const out = this.cars.filter((c) => !c.own).sort((a, b) => b.d - a.d).slice(0, this.cars.length - own - n);
      for (const c of out) this.drop(c);
      this.cars = this.cars.filter((c) => !out.includes(c));
    }
  }

  drop(car) {
    this.detach(car);
    this.unbox(car);
    this.leaveJunction(car);
    for (const c of this.cars) { if (c.jam === car) c.jam = null; if (c.ghost === car) c.ghost = null; }
  }

  /* ---------- Pattuglie e altri mezzi con un loro Vehicle ---------- */
  /** Fa girare un veicolo con il traffico partendo da dov'è; ritorna il mezzo (cars) oppure null se è fuori dalla griglia. */
  addGuest(v, cruise = 9) {
    const def = VEHICLE_MODELS[v.model], color = v.color;
    const car = {
      ...this.makeCar(), id: v.uid, model: v.model, two: !!v.spec.ride, spec: v.spec, half: v.spec.len / 2, halfW: v.spec.wid / 2, color,
      paint: paintTone(color), cruise, own: v, v, name: def.name,
    };
    if (!this.enter(car, v.body.position.x, v.body.position.z, v.heading)) return null;
    v.setKinematic();
    this.cars.push(car);
    return car;
  }

  removeGuest(car) {
    if (!car) return;
    this.leaveJunction(car);
    if (this.engines.delete(car.id)) audio.engineStop(car.id, true);
    this.cars = this.cars.filter((c) => c !== car);
  }

  /** Entra nella corsia più vicina partendo da (x, z) con la direzione heading. */
  enter(car, x, z, heading) {
    const ix = clamp(Math.round((x + HALF) / CELL), MIN, MAX), iz = clamp(Math.round((z + HALF) / CELL), MIN, MAX);
    const alongZ = Math.abs(x - lineAt(ix)) <= Math.abs(z - lineAt(iz));
    const off = alongZ ? Math.abs(x - lineAt(ix)) : Math.abs(z - lineAt(iz));
    if (off > ROAD || Math.abs(x) > lineAt(MAX) + 8 || Math.abs(z) > lineAt(MAX) + 8) return false;
    const face = alongZ ? Math.cos(heading) : Math.sin(heading), side = (alongZ ? x - lineAt(ix) : z - lineAt(iz)) < 0 ? -1 : 1;
    let d = alongZ ? [0, face >= 0 ? 1 : -1] : [face >= 0 ? 1 : -1, 0];
    if (Math.abs(face) < 0.5) d = alongZ ? [0, -side] : [side, 0]; // di traverso (esce da un garage): prende la corsia dal suo lato
    const next = (dir) => (alongZ
      ? [ix, dir[1] > 0 ? Math.ceil((z + HALF) / CELL + 0.25) : Math.floor((z + HALF) / CELL - 0.25)]
      : [dir[0] > 0 ? Math.ceil((x + HALF) / CELL + 0.25) : Math.floor((x + HALF) / CELL - 0.25), iz]);
    let node = next(d);
    if (!inRange(...node)) { d = [-d[0], -d[1]]; node = next(d); }
    if (!inRange(...node)) return false;
    const end = this.laneEntry(node[0], node[1], d), r = rightOf(d);
    // Rientro graduale: 14 m avanti si è già in corsia
    const fwd = 14, jx = alongZ ? lineAt(ix) + r[0] * LANE : x + d[0] * fwd, jz = alongZ ? z + d[1] * fwd : lineAt(iz) + r[1] * LANE;
    const pts = [[x, z]];
    const bend = wrap(Math.atan2(d[0], d[1]) - heading);
    if (Math.abs(bend) > 0.6) pts.push(...swing(x, z, heading, d, alongZ ? lineAt(ix) + r[0] * LANE : lineAt(iz) + r[1] * LANE, end));
    else if ((end[0] - jx) * d[0] + (end[1] - jz) * d[1] > 1) pts.push([jx, jz]);
    pts.push(end);
    this.setPath(car, pts);
    car.s = 0;
    car.x = x;
    car.z = z;
    car.heading = heading;
    car.node = node;
    car.dir = d;
    car.ring = null;
    car.ringGo = false;
    car.stopDone = false;
    car.waitT = 0;
    // Curva d'uscita: piano e con la freccia, come a un incrocio
    car.turnSig = Math.abs(bend) > 0.6 ? (bend < 0 ? 1 : -1) : 0;
    car.turnEnd = car.turnSig ? car.cum[pts.length - 2] : 0;
    car.out = 0;
    this.nextTurn(car);
    return true;
  }

  /* ---------- Percorsi ---------- */
  center(i, j) {
    return [lineAt(i), lineAt(j)];
  }

  laneEntry(i, j, d) {
    const [cx, cz] = this.center(i, j);
    const r = rightOf(d);
    const k = isRoundabout(i, j) ? RB.hold : EDGE; // rotatoria: ci si ferma alla linea di dare precedenza
    return [cx - d[0] * k + r[0] * LANE, cz - d[1] * k + r[1] * LANE];
  }

  laneExit(i, j, d) {
    const [cx, cz] = this.center(i, j);
    const r = rightOf(d);
    const k = isRoundabout(i, j) ? RB.hold : EDGE;
    return [cx + d[0] * k + r[0] * LANE, cz + d[1] * k + r[1] * LANE];
  }

  /** Mezzi già sul tratto che dall'incrocio (i, j) va in direzione d. */
  load(i, j, d) {
    const ni = i + d[0], nj = j + d[1];
    let n = 0;
    for (const o of this.cars) if (o.node && o.node[0] === ni && o.node[1] === nj && o.dir[0] === d[0] && o.dir[1] === d[1]) n++;
    return n;
  }

  /**
   * Sceglie la prossima direzione all'incrocio (dritto più probabile, niente inversioni se evitabili, meno dove c'è coda).
   * beat = { x, z }: zona che la pattuglia tiene d'occhio, da lontano ci va incontro e da vicino ci resta attorno (fines.js).
   */
  chooseDir(i, j, din, beat = null) {
    const opts = [], off = (a, b) => Math.hypot(lineAt(a) - beat.x, lineAt(b) - beat.z);
    for (const d of DIRS) {
      if (d[0] === -din[0] && d[1] === -din[1]) continue;
      if (!inRange(i + d[0], j + d[1])) continue;
      const straight = d[0] === din[0] && d[1] === din[1];
      let w = (straight ? 0.56 : 0.22) * (this.load(i, j, d) > 2 ? 0.12 : 1);
      if (beat) { const a = off(i, j), b = off(i + d[0], j + d[1]); if (a > 70 || b > 105) w *= b < a ? 5 : 0.15; }
      opts.push([d, w]);
    }
    if (!opts.length) return [-din[0], -din[1]];
    let r = this.rng() * opts.reduce((a, o) => a + o[1], 0);
    for (const [d, w] of opts) { r -= w; if (r <= 0) return d; }
    return opts[0][0];
  }

  setPath(car, pts) {
    car.pts = pts;
    car.cum = [0];
    for (let k = 1; k < pts.length; k++) car.cum.push(car.cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    car.len = car.cum[car.cum.length - 1];
  }

  /** Decide la svolta al prossimo incrocio (le frecce si accendono prima). */
  nextTurn(car) {
    const [ni, nj] = car.node;
    car.nextOut = this.chooseDir(ni, nj, car.dir, car.beat);
    car.nextSig = isRoundabout(ni, nj) ? 0 : signalFor(car.dir, car.nextOut);
  }

  /** Nuovo tratto: curva dentro l'incrocio (i,j) e rettilineo fino all'ingresso del prossimo. */
  plan(car, i, j, din) {
    // Direzione già decisa (le frecce si accendono prima dell'incrocio), altrimenti si sceglie ora
    const pre = car.nextOut;
    const dout = pre && inRange(i + pre[0], j + pre[1]) && !(pre[0] === -din[0] && pre[1] === -din[1]) ? pre : this.chooseDir(i, j, din, car.beat);
    const entry = this.laneEntry(i, j, din);
    const exit = this.laneExit(i, j, dout);
    const [cx, cz] = this.center(i, j);
    const rin = rightOf(din), rout = rightOf(dout);
    const straight = dout[0] === din[0] && dout[1] === din[1];
    const uturn = dout[0] === -din[0] && dout[1] === -din[1];
    const pts = [];
    car.ring = null;
    car.ringGo = false;
    if (isRoundabout(i, j)) {
      // Rotatoria: giro attorno all'isola in senso antiorario, dalla linea d'attesa alla corsia d'uscita
      pts.push(...ringPath(cx, cz, din, dout, LANE));
      car.ring = { i, j, x: cx, z: cz, end: 0 };
    } else if (uturn) {
      pts.push(entry, [cx + din[0] * 2, cz + din[1] * 2], exit);
    } else {
      // A sinistra si taglia un po' prima del centro: due mezzi che svoltano uno di fronte all'altro si sfiorano senza toccarsi
      const left = signalFor(din, dout) < 0;
      const ctrl = straight ? [(entry[0] + exit[0]) / 2, (entry[1] + exit[1]) / 2]
        : left ? [cx + (dout[0] - din[0]) * 1.3, cz + (dout[1] - din[1]) * 1.3]
          : [cx + (rin[0] + rout[0]) * LANE, cz + (rin[1] + rout[1]) * LANE];
      for (let k = 0; k <= 8; k++) {
        const t = k / 8, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t;
        pts.push([a * entry[0] + b * ctrl[0] + c * exit[0], a * entry[1] + b * ctrl[1] + c * exit[1]]);
      }
    }
    const ni = i + dout[0], nj = j + dout[1];
    pts.push(this.laneEntry(ni, nj, dout));
    this.setPath(car, pts);
    car.pass = null;
    if (car.ring) car.ring.end = car.cum[car.cum.length - 2]; // fine del tratto sull'anello
    car.node = [ni, nj];
    car.dir = dout;
    car.stopDone = false;
    car.waitT = 0;
    // Frecce: quella della svolta in corso (fino all'uscita dalla curva) e quella del prossimo incrocio
    car.turnSig = car.ring ? 0 : signalFor(din, dout);
    car.turnEnd = car.ring ? 0 : car.cum[uturn ? 2 : straight ? 0 : 8];
    car.out = car.cum[car.cum.length - 2] + car.half; // da qui l'incrocio è libero
    this.nextTurn(car);
  }

  /** Posizione e direzione lungo il percorso alla distanza s (out: oggetto da riempire). */
  sample(car, s, out = {}) {
    const { pts, cum } = car;
    let k = 1;
    while (k < cum.length - 1 && cum[k] < s) k++;
    const a = pts[k - 1], b = pts[k];
    const seg = cum[k] - cum[k - 1] || 1;
    const t = clamp((s - cum[k - 1]) / seg, 0, 1);
    out.x = a[0] + (b[0] - a[0]) * t;
    out.z = a[1] + (b[1] - a[1]) * t;
    out.h = Math.atan2(b[0] - a[0], b[1] - a[1]);
    return out;
  }

  /* ---------- Dove ricomparire ---------- */
  /** Il punto è inquadrato dalla telecamera (davanti e non troppo lontano)? */
  inView(x, z) {
    const cam = this.game.camera;
    if (!cam) return false;
    cam.getWorldDirection(this._v);
    const dx = x - cam.position.x, dz = z - cam.position.z;
    const d = Math.hypot(dx, dz) || 1;
    const fl = Math.hypot(this._v.x, this._v.z) || 1;
    return d < 210 && (dx * this._v.x + dz * this._v.z) / (d * fl) > 0.3;
  }

  /** Il punto non si vede: fuori dall'inquadratura o dietro un palazzo. */
  hidden(x, z) {
    if (!this.inView(x, z)) return true;
    const cam = this.game.camera, d = Math.hypot(x - cam.position.x, z - cam.position.z);
    this._from.set(cam.position.x, Math.max(1.4, cam.position.y), cam.position.z);
    this._to.set(x, 1.1, z);
    this._ray.reset();
    this.game.physics.raycastClosest(this._from, this._to, { collisionFilterMask: GROUPS.WORLD, skipBackfaces: true }, this._ray);
    return this._ray.hasHit && this._ray.distance < d - 6;
  }

  /** Tratti di strada (incrocio di partenza e direzione) attorno a te: di più quelli della tua strada, verso di te. */
  segments(p) {
    const S = this.segs;
    if (S && Math.hypot(S.x - p.x, S.z - p.z) < 18) return S.list;
    const list = [];
    for (let i = MIN; i <= MAX; i++) for (let j = MIN; j <= MAX; j++) {
      const [cx, cz] = this.center(i, j);
      for (const d of DIRS) {
        if (!inRange(i + d[0], j + d[1])) continue;
        const mx = cx + d[0] * CELL / 2, mz = cz + d[1] * CELL / 2, dx = p.x - mx, dz = p.z - mz, dist = Math.hypot(dx, dz);
        if (dist > RECYCLE) continue;
        const lat = Math.abs(d[0] ? dz : dx); // distanza dalla linea di questa strada
        const mine = lat < CELL * 0.6, toward = d[0] * dx + d[1] * dz > 0;
        const w = mine ? (toward ? 6 : 3) : lat < CELL * 1.6 ? 2 : 1;
        for (let k = 0; k < w; k++) list.push([i, j, d]);
      }
    }
    this.segs = { x: p.x, z: p.z, list };
    return list;
  }

  /** Rimette un mezzo su una strada vicino al punto p, fuori dalla vista (first: ovunque, durante il caricamento). */
  respawn(car, p, first = false) {
    if (!first && car.retry > this.t) return false;
    const list = this.segments(p), q = {};
    for (let tries = 0; list.length && tries < (first ? 60 : 12); tries++) {
      const [i, j, d] = list[Math.floor(this.rng() * list.length)];
      const a = this.laneExit(i, j, d), b = this.laneEntry(i + d[0], j + d[1], d), t = 0.08 + this.rng() * (first ? 0.72 : 0.42); // mai a ridosso di un incrocio dove qualcuno sta svoltando
      const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, dist = Math.hypot(x - p.x, z - p.z);
      if (dist < (first ? 14 : 48) || dist > RECYCLE - 8 || this.load(i, j, d) > 2) continue;
      if (this.cars.some((o) => o !== car && o.pts.length && Math.hypot(o.x - x, o.z - z) < 11)) continue;
      if (!first && dist < 158 && !this.hidden(x, z)) continue;
      if (car.v) this.detach(car);
      this.unbox(car);
      this.leaveJunction(car);
      car.nextOut = d;
      this.plan(car, i, j, d);
      const s0 = car.cum[car.cum.length - 2];
      car.s = s0 + (car.len - s0) * t;
      this.sample(car, car.s, q);
      car.x = q.x;
      car.z = q.z;
      car.heading = q.h;
      car.speed = car.prevSpeed = car.cruise * 0.7;
      car.lean = car.yawRate = car.steer = car.stuckT = car.jamT = car.ghostT = car.blockedT = car.flashT = car.shift = 0;
      car.d = dist;
      return true;
    }
    car.retry = this.t + 0.3 + this.rng() * 0.7;
    return false;
  }

  /** Un mezzo che continua il suo giro mentre il traffico è fermo (sei in un edificio): solo la posizione sulla corsia. */
  glide(car, dt) {
    if (!car.pts.length) return;
    this.leaveJunction(car);
    car.speed = car.cruise * 0.8; // con le soste agli incroci
    car.s += car.speed * dt;
    while (car.s >= car.len) { const rest = car.s - car.len; this.plan(car, car.node[0], car.node[1], car.dir); car.s = rest; }
    const q = this.sample(car, car.s, this._q);
    car.x = q.x; car.z = q.z; car.heading = q.h;
  }

  /* ---------- Regole della strada ---------- */
  lightFor(i, j, dir) {
    // Semafori solo in metà degli incroci interni del centro, a scacchiera (come in world.buildTraffic)
    if (!isSignalized(i, j)) return null;
    const phase = this.game.world.trafficPhase;
    if (phase == null || phase < 0) return 'green';
    const axis = dir[0] === 0 ? 0 : 1;
    if (axis === 0) return phase === 0 ? 'green' : phase === 1 ? 'yellow' : 'red';
    return phase === 2 ? 'green' : phase === 3 ? 'yellow' : 'red';
  }

  /**
   * Chi arriva all'incrocio (i, j) con direzione dir: 'light' (semaforo), 'ring' (rotatoria), 'stop', 'yield' (dare
   * precedenza) o 'free' (ha la precedenza). Come i cartelli della città: in centro la strada est-ovest passa per prima
   * (STOP all'interno, dare precedenza ai confini), nei quartieri STOP per tutti, sulla strada più esterna chi ci entra aspetta.
   */
  rule(i, j, dir) {
    if (isRoundabout(i, j)) return 'ring';
    if (isSignalized(i, j)) return 'light';
    if (i >= 0 && i <= GRID && j >= 0 && j <= GRID) {
      if (dir[0] !== 0) return 'free';
      return i >= 1 && i <= GRID - 1 && j >= 1 && j <= GRID - 1 ? 'stop' : 'yield';
    }
    const sideX = i === MIN || i === MAX, sideZ = j === MIN || j === MAX;
    if (sideX && sideZ) return 'free'; // angolo della città: due soli bracci
    if (sideX) return dir[0] !== 0 ? 'yield' : 'free';
    if (sideZ) return dir[1] !== 0 ? 'yield' : 'free';
    return 'stop';
  }

  /** Punti del percorso davanti al mezzo, uno ogni STEP metri; oltre il prossimo incrocio si prosegue dritto. */
  lookAhead(car, n) {
    const L = this.look, q = this._q, end = car.pts[car.pts.length - 1];
    for (let i = 0; i <= n; i++) {
      const s = car.s + i * STEP;
      if (s <= car.len) { this.sample(car, s, q); L[i * 2] = q.x; L[i * 2 + 1] = q.z; } else {
        L[i * 2] = end[0] + car.dir[0] * (s - car.len);
        L[i * 2 + 1] = end[1] + car.dir[1] * (s - car.len);
      }
    }
  }

  /** Distanza lungo il percorso a cui si incontra il cerchio (x, z, r), Infinity se non è sulla strada. */
  meet(n, x, z, r) {
    const L = this.look;
    for (let i = 0; i < n; i++) {
      const ax = L[i * 2], az = L[i * 2 + 1], dx = L[i * 2 + 2] - ax, dz = L[i * 2 + 3] - az, l2 = dx * dx + dz * dz || 1;
      const t = ((x - ax) * dx + (z - az) * dz) / l2;
      if (i === 0 && t <= 0) continue; // è alle spalle
      if (t < -0.3 || t > 1.3) continue;
      const k = clamp(t, 0, 1), ex = ax + dx * k - x, ez = az + dz * k - z;
      if (ex * ex + ez * ez < r * r) return (i + k) * STEP;
    }
    return Infinity;
  }

  /** Ostacoli davanti (altri mezzi, volanti, pedoni sulla carreggiata, il tuo veicolo o tu a piedi): velocità consentita. */
  obstacleSpeed(car, ctx) {
    const n = Math.min(LOOKS, Math.ceil((9 + car.speed * 2.1) / STEP)), reach = n * STEP + 4;
    this.lookAhead(car, n);
    let limit = Infinity, byPlayer = false, jam = null, still = false;
    const check = (x, z, h, half, halfW, speed, player, who, veh = false) => {
      if (Math.abs(x - car.x) > reach || Math.abs(z - car.z) > reach) return;
      const R = halfW + car.halfW + 0.28;
      let at, end = halfW;
      // Chi va nella stessa direzione conta dal suo centro (se è davanti a me); chi è di traverso, da muso e coda
      if (h === null || half - halfW < 0.3) at = this.meet(n, x, z, R);
      else if (Math.cos(h - car.heading) > 0.7) { at = this.meet(n, x, z, R); end = half; } else {
        const o = half - halfW, sx = Math.sin(h) * o, sz = Math.cos(h) * o;
        at = Math.min(this.meet(n, x + sx, z + sz, R), this.meet(n, x - sx, z - sz, R));
      }
      if (at === Infinity) return;
      const gap = at - car.half - end;
      const idle = veh && Math.abs(speed) < 0.5; // mezzo fermo che non è del traffico: spazio per superarlo
      let v = gap < 1 ? 0 : Math.max(0, (gap - (idle ? PASS_GAP : 1.9)) * 1.15);
      if (v > 0 && speed > 0 && h !== null) v += Math.max(0, speed * Math.cos(h - car.heading)) * 0.4;
      if (v < limit) { limit = v; byPlayer = player; jam = who; still = idle; }
    };
    // Sull'anello della rotatoria non si aspetta chi è fermo alla linea di dare precedenza
    const ring = car.ring && car.s < car.ring.end ? car.ring : null, myA = ring ? Math.atan2(car.z - ring.z, car.x - ring.x) : 0;
    for (const o of this.cars) {
      if (o === car || !o.pts.length) continue;
      if (ring && !o.ringGo && o.node && o.node[0] === ring.i && o.node[1] === ring.j && o.len - o.s < 14) continue;
      // Sull'anello aspetta chi sta dietro (il giro è verso gli angoli minori)
      if (ring && o.ring && o.ring.i === ring.i && o.ring.j === ring.j && o.s < o.ring.end) {
        const back = wrap(Math.atan2(o.z - ring.z, o.x - ring.x) - myA);
        if (back > 0.03 && back < 2.3) continue;
      }
      // Ingorgo sciolto a mano: chi è incastrato passa accanto a chi lo blocca e a chi viaggia in un'altra direzione
      if (car.ghostT > 0 && (o === car.ghost || Math.cos(o.heading - car.heading) < 0.7)) continue;
      check(o.x, o.z, o.heading, o.half, o.halfW, o.speed, false, o);
    }
    for (const c of ctx.police) {
      const h = c.heading;
      check(c.body.position.x, c.body.position.z, Number.isFinite(h) ? h : null, c.spec.len / 2, Math.min(1, (c.spec.wid || c.spec.len) / 2), c.speed || 0, false, null, !!c.spec.wid);
    }
    for (const c of this.strays) check(c.body.position.x, c.body.position.z, c.heading, c.spec.len / 2, c.spec.ride ? 0.4 : c.spec.wid / 2, c.speed, false, null, true);
    for (const q of this.people) check(q.x, q.z, null, 0.5, 0.5, 0, false, null);
    const me = ctx.vehicle;
    if (me) check(me.body.position.x, me.body.position.z, me.heading, me.spec.len / 2, me.spec.ride ? 0.4 : me.spec.wid / 2, me.speed, true, null, true);
    else if (ctx.onFoot) check(ctx.onFoot.x, ctx.onFoot.z, null, 0.45, 0.45, 0, true, null);
    return { limit, byPlayer, jam, still };
  }

  /**
   * Supera chi è fermo nella corsia qui davanti (uno o più mezzi in fila, con chi ci sta attorno a piedi) e rientra prima
   * dell'incrocio, se di fronte non arriva nessuno. Ritorna false se adesso non si può.
   */
  overtake(car, ctx = this.ctx) {
    if (!ctx || car.pass || car.s < car.turnEnd || (car.ring && car.s < car.ring.end)) return false;
    const d = car.dir, rx = -d[1], rz = d[0], end = car.pts[car.pts.length - 1], room = (end[0] - car.x) * d[0] + (end[1] - car.z) * d[1];
    const fwd = (x, z) => (x - car.x) * d[0] + (z - car.z) * d[1], right = (x, z) => (x - end[0]) * rx + (z - end[1]) * rz; // rispetto al centro della corsia
    const list = [], add = (x, z, half, halfW, speed) => { const f = fwd(x, z); if (f > 0 && f < 42) list.push({ f, l: right(x, z), half, halfW, speed: Math.abs(speed || 0) }); };
    const veh = (v) => {
      const p = v.body.position, h = v.heading, c = Number.isFinite(h) ? Math.abs(Math.sin(h) * d[0] + Math.cos(h) * d[1]) : 1, s = Math.sqrt(Math.max(0, 1 - c * c)), hl = v.spec.len / 2, hw = v.spec.ride ? 0.45 : (v.spec.wid || v.spec.len) / 2;
      add(p.x, p.z, hl * c + hw * s, hw * c + hl * s, v.speed);
    };
    ctx.police.forEach(veh);
    this.strays.forEach(veh);
    if (ctx.vehicle) veh(ctx.vehicle);
    for (const q of this.people) add(q.x, q.z, 0.5, 0.5, 0);
    if (ctx.onFoot) add(ctx.onFoot.x, ctx.onFoot.z, 0.5, 0.5, 0);
    let a0 = Infinity, a1 = -1, side = 0;
    for (const o of list.sort((a, b) => a.f - a.half - b.f + b.half)) {
      if (a1 > 0 && o.f - o.half > a1 + car.half * 2 + 6) break;
      if (Math.abs(o.l) > o.halfW + car.halfW + 0.3) continue;
      if (o.speed > 0.6) return false;
      a0 = Math.min(a0, o.f - o.half);
      a1 = Math.max(a1, o.f + o.half);
      side = Math.min(side, o.l - o.halfW - car.halfW - 0.7);
    }
    if (a1 < 0 || side < -PASS_MAX || room < a1 + car.half + PASS_BACK + 1) return false;
    for (const o of this.cars) {
      if (o === car || !o.pts.length) continue;
      const f = fwd(o.x, o.z), l = right(o.x, o.z), same = Math.sin(o.heading) * d[0] + Math.cos(o.heading) * d[1];
      if (f < -9 || f > a1 + 36 || l > 2.5 || l < -9.5) continue;
      if (l > -2) { if (f > 0 && f < a1 + car.half * 2 + PASS_BACK) return false; continue; } // corsia di rientro occupata
      // Corsia opposta: conta solo chi verrebbe sfiorato e non è già passato
      if (l + o.halfW + 0.45 > side - car.halfW && f > -4 && (same < 0.3 || f < a1)) return false;
    }
    const at = (a, l) => { const k = right(car.x, car.z) * Math.max(0, 1 - a / 4) + l; return [end[0] - d[0] * (room - a) + rx * k, end[1] - d[1] * (room - a) + rz * k]; };
    const go = Math.max(2.8, a0 - car.half - 0.6), stay = a1 + car.half + 0.8, back = stay + PASS_BACK - 1, pts = [[car.x, car.z]], ease = (k) => k * k * (3 - 2 * k);
    for (const k of [0.25, 0.5, 0.75, 1]) pts.push(at(go * k, side * ease(k)));
    for (const k of [0, 0.25, 0.5, 0.75, 1]) pts.push(at(stay + (back - stay) * k, side * (1 - ease(k))));
    pts.push(end);
    this.setPath(car, pts);
    car.s = car.turnEnd = car.out = 0;
    car.pass = { go: car.cum[4], stay: car.cum[5], end: car.cum[9] };
    return true;
  }

  /**
   * Rotatoria (i, j): qualcuno sull'anello sta arrivando da sinistra (angolo maggiore, il giro è antiorario)
   * o passa davanti alla linea d'attesa? Contano gli altri mezzi, le volanti e il tuo veicolo.
   */
  ringBusy(car, i, j, ctx) {
    const [cx, cz] = this.center(i, j);
    const my = Math.atan2(car.z - cz, car.x - cx);
    const test = (x, z) => {
      const r = Math.hypot(x - cx, z - cz);
      if (r < RB.apron - 0.8 || r > RB.outer + 0.6) return false;
      const d = ((((Math.atan2(z - cz, x - cx) - my + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
      return d > -0.5 && d < 2.1;
    };
    for (const o of this.cars) if (o !== car && o.pts.length && test(o.x, o.z)) return true;
    for (const c of ctx.police) if (test(c.body.position.x, c.body.position.z)) return true;
    return !!ctx.vehicle && test(ctx.vehicle.body.position.x, ctx.vehicle.body.position.z);
  }

  /** Nessuno attraversa o ha prenotato l'incrocio e non sta arrivando chi ha la precedenza? */
  junctionClear(car, ctx) {
    const [i, j] = car.node, [cx, cz] = this.center(i, j), R = this.junctions.get(i * 64 + j);
    if (R && R.car !== car && R.until > this.t) return false;
    // Dopo un po' di attesa si fa avanti: chi ha la precedenza e non è ancora vicino lo lascia finire (taken)
    const w = car.waitT, far = w < 8 ? 27 : w < 18 ? 15 : 0;
    for (const o of this.cars) {
      if (o === car || !o.pts.length) continue;
      if (Math.hypot(o.x - cx, o.z - cz) < IN) return false;
      const d = o.len - o.s;
      if (d < far && o.node && o.node[0] === i && o.node[1] === j && !o.waiting && (o.speed > (w < 8 ? 2 : 1) || (w < 8 && d < 9)) && this.rule(i, j, o.dir) === 'free') return false;
    }
    const me = ctx.vehicle;
    if (me) {
      const p = me.body.position, d = Math.hypot(p.x - cx, p.z - cz);
      if (d < IN) return false;
      if (car.waitT < 8 && d < 30 && Math.abs(me.speed) > 3 && (cx - p.x) * Math.sin(me.heading) + (cz - p.z) * Math.cos(me.heading) > d * 0.85) return false;
    }
    return true;
  }

  /** All'uscita dell'incrocio c'è una coda ferma: non ci si infila in mezzo. */
  exitBlocked(car) {
    const [i, j] = car.node, d = car.nextOut, ni = i + d[0], nj = j + d[1];
    for (const o of this.cars) {
      if (o === car || !o.node || o.node[0] !== ni || o.node[1] !== nj || o.dir[0] !== d[0] || o.dir[1] !== d[1] || o.speed > 1.6) continue;
      if (o.s - o.cum[o.cum.length - 2] < o.half + car.half * 2 + 2.5) return true;
    }
    return false;
  }

  book(car) {
    const [i, j] = car.node;
    car.booked = i * 64 + j;
    this.junctions.set(car.booked, { car, dir: car.dir, left: car.nextSig === -1, until: this.t + 7 });
  }

  /** Qualcuno ha già impegnato il prossimo incrocio? (Non conta chi mi precede né chi svolta a sinistra di fronte a me che svolto a sinistra.) */
  taken(car) {
    const R = this.junctions.get(car.node[0] * 64 + car.node[1]);
    if (!R || R.car === car || R.until <= this.t) return false;
    const k = R.dir[0] * car.dir[0] + R.dir[1] * car.dir[1];
    return !(k > 0 || (k < 0 && R.left && car.nextSig === -1));
  }

  leaveJunction(car) {
    if (car.booked == null) return;
    const R = this.junctions.get(car.booked);
    if (R && R.car === car) this.junctions.delete(car.booked);
    car.booked = null;
  }

  /** Svolta a sinistra: arriva qualcuno di fronte, o sta già attraversando l'incrocio? Dopo una lunga attesa basta che possa frenare. */
  oncoming(car) {
    const [i, j] = car.node, [cx, cz] = this.center(i, j), late = car.waitT > 7;
    for (const o of this.cars) {
      if (o === car || !o.node) continue;
      if (Math.hypot(o.x - cx, o.z - cz) < IN && Math.sin(o.heading) * car.dir[0] + Math.cos(o.heading) * car.dir[1] < 0.5 && !(o.turnSig === -1 && o.s < o.turnEnd)) return true;
      if (o.node[0] !== i || o.node[1] !== j) continue;
      if (o.dir[0] !== -car.dir[0] || o.dir[1] !== -car.dir[1] || o.nextSig === -1) continue;
      const d = o.len - o.s;
      if (!o.waiting && d < (late ? 8 + (o.speed * o.speed) / 8 : Math.max(32, o.speed * 4.6)) && (o.speed > 1.5 || d < 13)) return true;
    }
    return false;
  }

  /**
   * Con il verde o con la precedenza ci si ferma lo stesso alla linea se si svolta a sinistra e arriva qualcuno di fronte, se
   * un altro ha già impegnato l'incrocio o se all'uscita c'è una coda ferma.
   */
  held(car, toLine) {
    const w = car.waitT;
    return (w < 16 && ((toLine < 13 && car.nextSig === -1 && this.oncoming(car)) || (toLine < 22 && this.taken(car)))) || (w < 7 && toLine < 7 && this.exitBlocked(car));
  }

  /**
   * Per chi attraversa a piedi: nessun mezzo arriva nel punto (x, z) della strada nei prossimi `sec` secondi?
   * Con il semaforo verde per le auto si aspetta (npcs.js controlla il semaforo).
   */
  clearFor(x, z, sec = 4) {
    for (const c of this.cars) {
      if (!c.pts.length) continue;
      const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz);
      if (d > 48) continue;
      if (d < 5) return false;
      const along = dx * Math.sin(c.heading) + dz * Math.cos(c.heading), lat = Math.abs(dx * Math.cos(c.heading) - dz * Math.sin(c.heading));
      if (along > 0 && lat < 9 && along < c.half + 3 + Math.max(c.speed, 3) * sec && c.speed > 0.4) return false;
    }
    const me = this.game.driving;
    if (me) {
      const p = me.body.position, dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
      if (d < 7 || (Math.abs(me.speed) > 1 && d < 6 + Math.abs(me.speed) * sec && dx * Math.sin(me.heading) + dz * Math.cos(me.heading) > 0)) return false;
    }
    return true;
  }

  /* ---------- Aggiornamento ---------- */
  update(dt, ctx) {
    if (!this.visible || dt <= 0) return;
    this.t += dt;
    this.frame++;
    this.night = ctx.night;
    const p = ctx.pos, npcs = this.game.npcs;
    this.people = npcs && npcs.onRoad ? npcs.onRoad() : [];
    this.listen(ctx);
    this.ctx = ctx;
    if ((this.strayT -= dt) <= 0) {
      this.strayT = 0.5;
      const off = (v) => { const k = Math.round((v + HALF) / CELL); return k < MIN || k > MAX ? 99 : Math.abs(v - lineAt(k)); };
      this.strays = this.game.vehicles.list.filter((v) => { const q = v.body.position; return v !== ctx.vehicle && v.active && !v.towed && Math.hypot(q.x - p.x, q.z - p.z) < 200 && Math.min(off(q.x), off(q.z)) < 5.1; });
    }
    for (const c of this.cars) c.d = c.pts.length ? Math.hypot(c.x - p.x, c.z - p.z) : 1e9;
    this.assignT -= dt;
    if (this.assignT <= 0) {
      this.assignT = 0.12;
      this.assign(ctx.vehicle ? Math.min(14, Math.abs(ctx.vehicle.speed) * 0.5) : 0);
    }
    for (const car of this.cars) {
      // Troppo lontano: riparte da un'altra strada vicino a te (se si vede ancora, dopo LOST metri)
      if (!car.own && car.d > RECYCLE) {
        const lost = !car.pts.length || car.d > LOST;
        if (lost || ((this.frame + car.n) % 20 === 0 && this.hidden(car.x, car.z))) this.respawn(car, p);
        if (!car.pts.length || car.d > LOST) continue;
      }
      car.acc += dt;
      if (car.d > FAR && !car.own && ((this.frame + car.n) & 1)) continue;
      const h = Math.min(0.1, car.acc);
      car.acc = 0;
      this.drive(car, h, ctx);
    }
    this.updateEngines(p);
  }

  /** Sirene accese e mezzi fermi lungo i marciapiedi (dove non c'è posto per accostare). */
  listen(ctx) {
    this.sirens = ctx.police.filter((c) => c.sirenOn && c.lightBar && !c.lightBar.slow);
    if (!this.sirens.length || (this.kerbT -= 1) > 0) return;
    this.kerbT = 90;
    const g = this.game, near = (x, z) => Math.hypot(x - ctx.pos.x, z - ctx.pos.z) < 220;
    this.kerb = (g.world.parkedDecor || []).filter((q) => near(q.x, q.z)).map((q) => [q.x, q.z]);
    for (const v of g.vehicles.list) { const q = v.body.position; if (!v.occupied && !v.inGarage && near(q.x, q.z)) this.kerb.push([q.x, q.z]); }
    if (g.patrols) for (const v of g.patrols.cars()) this.kerb.push([v.body.position.x, v.body.position.z]);
  }

  /** La sirena riguarda questo mezzo? 0 = no, 1 = accosta e rallenta, 2 = fermati; `cross` = sta per passare all'incrocio davanti. */
  hears(car) {
    let k = 0;
    this.cross = false;
    const fx = Math.sin(car.heading), fz = Math.cos(car.heading), jx = lineAt(car.node[0]), jz = lineAt(car.node[1]);
    for (const s of this.sirens) {
      if (s === car.v) continue;
      const p = s.body.position, dx = p.x - car.x, dz = p.z - car.z, d = Math.hypot(dx, dz);
      if (d > HEAR + 20) continue;
      const v = s.body.velocity, tx = jx - p.x, tz = jz - p.z, tj = Math.hypot(tx, tz);
      if (tj < 34 && (tj < 9 || v.x * tx + v.z * tz > 2 * tj)) this.cross = true;
      if (d > HEAR || Math.abs(dx * fz - dz * fx) > 8.5) continue; // su un'altra strada
      const ahead = dx * fx + dz * fz, along = v.x * fx + v.z * fz;
      // Si allontana, o è ferma dietro di me: aspetta solo che la fila si muova
      if (ahead < -4 ? along < Math.max(1.5, car.speed - 2) : ahead > 6 && along > -1) continue;
      k = Math.max(k, d < HALT ? 2 : 1);
    }
    return k;
  }

  /** C'è posto per accostare (nessun mezzo fermo lungo il marciapiede qui davanti)? */
  roomAside(car) {
    const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
    return !this.kerb.some(([x, z]) => { const dx = x - car.x, dz = z - car.z, f = dx * fx + dz * fz; return f > -6 && f < 13 && Math.abs(dx * fz - dz * fx) < 4.5; });
  }

  /** Un passo di guida di un mezzo. */
  drive(car, dt, ctx) {
    let target = car.cruise;
    const dEnd = car.len - car.s, [ni, nj] = car.node, hold = car.half + LINE, toLine = dEnd - hold;
    const brakeTo = (d, a) => Math.sqrt(2 * a * Math.max(0, d));
    if (car.ghostT > 0) car.ghostT -= dt;
    if (car.booked != null && car.s > car.out && car.node && car.booked !== ni * 64 + nj) this.leaveJunction(car);
    // Prossimo incrocio: ci si ferma prima delle strisce; chi le ha già passate prosegue
    const rule = this.rule(ni, nj, car.dir), light = rule === 'light' ? this.lightFor(ni, nj, car.dir) : null;
    const stopAtLine = (a = 4) => { target = Math.min(target, brakeTo(toLine, a)); if (toLine < 12) waiting = true; };
    let waiting = false;
    if (rule === 'ring') {
      // Rotatoria: rallenta, dai la precedenza a chi è già sull'anello e poi entra
      if (!car.ringGo) {
        if (dEnd < 9 && (this.ringBusy(car, ni, nj, ctx) || (car.waitT < 9 && this.exitBlocked(car)))) {
          target = Math.min(target, brakeTo(dEnd - 0.3, 4));
          waiting = true;
          if (car.speed < 0.5) car.waitT += dt;
        } else {
          target = Math.min(target, 4.5 + brakeTo(dEnd, 2.5));
          if (dEnd < 1.5) car.ringGo = true;
        }
      }
    } else if (toLine < (car.nextSig === -1 && (rule === 'free' || rule === 'light') ? -2.7 : -1.5)) {
      car.stopDone = true; // oltre la linea: si passa (chi svolta a sinistra può ancora aspettare con il muso sulle strisce)
    } else if (rule === 'light') {
      if (light === 'red' || (light === 'yellow' && toLine > (car.speed * car.speed) / 9)) stopAtLine(4.2);
      else if (this.held(car, toLine)) {
        stopAtLine();
        car.waitT += dt;
      }
    } else if (!car.stopDone) {
      if (rule === 'stop') {
        // STOP: fermarsi, attendere, ripartire se l'incrocio è libero
        stopAtLine(3.6);
        if (toLine < 1.4 && car.speed < 0.5) {
          car.waitT += dt;
          if (car.waitT > 0.8 && this.junctionClear(car, ctx) && (car.waitT > 9 || !this.exitBlocked(car))) { car.stopDone = true; this.book(car); }
        }
      } else if (rule === 'yield') {
        // Dare precedenza: si arriva piano e, se è libero, si passa senza fermarsi
        target = Math.min(target, 5 + brakeTo(toLine, 1.5));
        if (toLine < 8) {
          if (this.junctionClear(car, ctx) && (car.waitT > 9 || !this.exitBlocked(car))) { car.stopDone = true; this.book(car); } else {
            stopAtLine();
            if (car.speed < 0.5) car.waitT += dt;
          }
        }
      } else if (this.held(car, toLine)) {
        stopAtLine();
        if (car.speed < 0.5) car.waitT += dt;
      }
    }
    // Chi svolta a sinistra impegna l'incrocio: chi arriva di fronte lo lascia finire
    if (car.nextSig === -1 && !waiting && car.booked == null && toLine < 0.5 && (rule === 'free' || light === 'green')) this.book(car);
    // Sirena: chi è già nell'incrocio lo libera, gli altri accostano a destra, si fermano e non si infilano davanti
    if (car.pass && car.s > car.pass.end) car.pass = null;
    const inside = car.pass || (toLine < -1.5 && rule !== 'ring') || car.s < car.turnEnd || (car.ring && car.s < car.ring.end), siren = this.sirens.length && !inside ? this.hears(car) : 0;
    if (this.sirens.length && !inside && this.cross && toLine > -1.5) stopAtLine(5);
    if (siren) target = Math.min(target, siren === 2 ? (car.shift > 0.7 || car.speed < 1.5 ? 0 : 4) : 6);
    const aside = siren && this.roomAside(car) ? ASIDE : 0, wasAside = car.shift;
    if (car.shift !== aside) car.shift += clamp(aside - car.shift, -1, 1) * Math.min(1, clamp(car.speed * 0.3, 0, 1.5) * dt / Math.max(0.05, Math.abs(aside - car.shift)));
    const drift = (car.shift - wasAside) / dt;
    if (car.stopDone && !waiting && !siren && dEnd < hold + 1) target = Math.max(target, 4);
    car.waiting = waiting;
    // Sull'anello si gira piano
    if (car.ring && car.s < car.ring.end) target = Math.min(target, 5.2);
    // Curve: si rallenta prima della svolta e la si percorre piano (a destra è più stretta)
    if (car.nextSig && dEnd < 22) target = Math.min(target, Math.hypot(car.nextSig > 0 ? 4.3 : 5.4, brakeTo(dEnd, 2.4)));
    if (car.s < car.turnEnd) target = Math.min(target, car.turnSig > 0 ? 4.3 : car.turnSig < 0 ? 5.4 : 20);
    if (car.pass) target = Math.min(target, 6.5);
    // Ostacoli
    const obs = this.obstacleSpeed(car, ctx);
    target = Math.min(target, obs.limit);
    // Corsia chiusa da un mezzo fermo: dopo qualche secondo lo supera
    if (obs.still && car.speed < 0.5 && !siren && !car.pass && (!light || light === 'green')) {
      car.passT += dt;
      if (car.passT > 3) {
        const go = this.overtake(car, ctx);
        car.passT = go ? 0 : 2.4;
        if (go && obs.byPlayer) this.hoot(car, 0.5); // deve aggirarti: si fa sentire
      }
    } else car.passT = Math.max(0, car.passT - dt);
    // Bloccato da te: dopo un po' suona il clacson, e poi insiste
    if (car.honkT > 0) car.honkT -= dt;
    if (obs.byPlayer && car.speed < 0.6) {
      car.blockedT += dt;
      if (car.blockedT > 2.5) this.hoot(car, 0, car.blockedT > 9 ? 'long' : 'double');
    } else car.blockedT = 0;
    // Gli hai tagliato la strada: sei comparso di colpo davanti al muso e deve frenare
    if (obs.byPlayer && !siren && car.speed > 3 && obs.limit < car.speed - 1.5 && car.lim - obs.limit > 3) this.hoot(car, 0.12, 'long');
    car.lim = obs.limit;
    // Incastrato con un mezzo che va altrove o che a sua volta aspetta lui (non in coda e non fermo a uno STOP): dopo
    // qualche secondo passa accanto
    const J = obs.jam;
    car.jam = J;
    if (car.speed < 0.25 && !waiting && J && obs.limit < 0.4 && (J.jam === car || Math.cos(J.heading - car.heading) < 0.7)) {
      car.jamT += dt;
      if (car.jamT > (J.jam === car ? 1.6 : 3)) { car.jamT = 0; car.ghostT = 4; car.ghost = J; }
    } else car.jamT = 0;
    // Fermo troppo a lungo dietro qualcosa: se non si vede riparte altrove
    if (car.speed < 0.3 && !light) {
      car.stuckT += dt;
      if (car.stuckT > 16 && car.d > 42 && !car.own) { car.stuckT = 10; if (this.hidden(car.x, car.z) && this.respawn(car, ctx.pos)) return; }
    } else car.stuckT = Math.max(0, car.stuckT - dt * 4);
    // Accelerazione / frenata
    if (target > car.speed) car.speed = Math.min(target, car.speed + (car.two ? 3.2 : 2.6) * dt);
    else car.speed = Math.max(target, car.speed - Math.max(4.5, (car.speed - target) * 3) * dt);
    car.speed = Math.max(0, car.speed);
    // Avanzamento lungo il percorso
    car.s += car.speed * dt;
    while (car.s >= car.len) {
      const rest = car.s - car.len;
      this.plan(car, car.node[0], car.node[1], car.dir);
      car.s = rest;
    }
    const q = this.sample(car, car.s, this._q), prevH = car.heading;
    if (car.shift) { q.x -= Math.cos(q.h) * car.shift; q.z += Math.sin(q.h) * car.shift; }
    if (drift) q.h -= Math.atan2(drift, Math.max(1.5, car.speed));
    car.heading = wrap(car.heading + wrap(q.h - car.heading) * (1 - Math.exp(-10 * dt)));
    car.x = q.x;
    car.z = q.z;
    car.yawRate = wrap(car.heading - prevH) / dt;
    car.steer += (clamp(car.yawRate / 1.2, -1, 1) - car.steer) * Math.min(1, dt * 6);
    // Luci: anabbaglianti di notte, stop in frenata, lampeggio degli abbaglianti se abbagliato
    const braking = car.speed < car.prevSpeed - 1.2 * dt || (target < 0.5 && car.speed < 1);
    const gas = !braking && car.speed > car.prevSpeed - 0.2 * dt && car.speed > 0.5;
    car.prevSpeed = car.speed;
    car.brake = braking;
    if (car.flashT > 0) car.flashT -= dt;
    // Frecce: accese ~30 m prima della svolta e durante la curva
    const sig = car.pass ? (car.s < car.pass.go ? -1 : car.s > car.pass.stay - 3 ? 1 : 0) : car.s < (car.turnEnd || 0) ? car.turnSig : dEnd < 30 ? car.nextSig || 0 : 0;
    if (sig !== car.sig) { car.sig = sig; car.blinkT = 0; }
    const v = car.v;
    if (v) {
      // Corpo cinematico: velocità tale da arrivare esattamente nel punto calcolato
      const b = v.body;
      b.velocity.set((q.x - b.position.x) / dt, 0, (q.z - b.position.z) / dt);
      b.position.y = 0;
      b.quaternion.setFromEuler(0, car.heading, 0);
      b.angularVelocity.set(0, 0, 0);
      v.speed = car.speed;
      v.yawRate = car.yawRate;
      v.steer = car.steer;
      v.pedalIn.brake = braking; // piede del conducente sul freno o sull'acceleratore
      v.pedalIn.gas = gas;
      if (sig !== v.indicator) v.setIndicator(sig);
      v.setLights(this.headLevel(car), braking);
    } else {
      car.spin += (car.speed / car.spec.wheelR) * dt;
      if (car.two) {
        const max = car.model === 'moto_naked' ? 0.6 : 0.5;
        car.lean += (clamp(-car.yawRate * car.speed * 0.09, -max, max) - car.lean) * Math.min(1, dt * 7);
      }
      if (car.box) {
        const b = car.box.body;
        b.velocity.set((q.x - b.position.x) / dt, 0, (q.z - b.position.z) / dt);
        b.quaternion.setFromEuler(0, car.heading, 0);
      }
    }
  }

  headLevel(car) {
    if (car.flashT > 0 && Math.floor(car.flashT * 6) % 2) return 2;
    return this.night > 0.3 ? 1 : 0;
  }

  /** Rumore dei motori dei due mezzi più vicini (volume in base alla distanza). */
  updateEngines(p) {
    const near = [];
    for (const c of this.cars) {
      if (c.d > 32 || !c.pts.length) continue;
      near.push(c);
    }
    near.sort((a, b) => a.d - b.d);
    near.length = Math.min(2, near.length);
    for (const id of this.engines) if (!near.some((c) => c.id === id)) { audio.engineStop(id, true); this.engines.delete(id); }
    for (const c of near) {
      if (!this.engines.has(c.id)) { audio.engineStart(c.id, VEHICLE_MODELS[c.model].kind); this.engines.add(c.id); }
      audio.engineUpdate(c.id, c.speed, c.spec.maxSpeed, c.speed < c.cruise, null, Math.max(0, 1 - c.d / 32) * 0.7);
    }
  }

  /** Dopo la fisica: mesh, ruote, luci e conducenti dei mezzi completi. */
  sync(dt) {
    if (!this.visible) return;
    for (const car of this.cars) {
      const v = car.v;
      if (!v) { if (car.sig) car.blinkT = (car.blinkT + dt) % BLINK_PERIOD; continue; }
      if (car.own && !v.mesh.parent) continue;
      v.sync(dt);
      car.blinkT = v.blinkT;
      const P = car.unit;
      if (!P) continue;
      // Il conducente si anima a ogni fotogramma da vicino, più di rado da lontano (la posa resta quella di guida)
      const r = P.rider;
      r.animT += dt;
      if (r.animT < (car.d < 24 ? 0 : 0.08)) continue;
      const h = Math.min(0.1, r.animT);
      r.animT = 0;
      if (r.two) r.anim.update(h, { speed: 0, state: 'ride', lean: v.lean, grips: v.handGrips() });
      else r.anim.update(h, { speed: 0, state: 'drive', drive: v.driverPose(r.fit), look: clamp(-v.steer * 0.5, -0.4, 0.4) });
    }
  }

  /** Istanze di chi non ha il mezzo completo e fasci dei fari sull'asfalto (dopo la camera, tra fleet.begin e fleet.end). */
  draw(fleet) {
    if (!this.visible) return;
    const night = this.night || 0;
    for (const car of this.cars) {
      if (!car.pts.length) continue;
      if (!car.v) {
        const lv = this.headLevel(car), lit = car.sig && car.blinkT < 0.4;
        _lamp[0] = lv === 2 ? 4.2 : lv === 1 ? 2 : 0.05;
        _lamp[1] = car.brake ? 3.2 : lv ? 1.1 : 0.06;
        _lamp[2] = lit && car.sig === -1 ? 3.4 : 0.25;
        _lamp[3] = lit && car.sig === 1 ? 3.4 : 0.25;
        _wheel[0] = car.spin;
        _wheel[1] = car.steer * 0.45;
        fleet.put(car.model, roadMatrix(_m, car.x, 0, car.z, car.heading, car.lean), car.half + 0.4, car.paint, _lamp, _wheel, car.tint, car, true);
      } else if (car.own && !car.v.mesh.parent) continue;
      if (night > 0.3) fleet.beam(car.x, car.z, car.heading);
    }
  }

  /** Abbaglianti puntati: i mezzi che arrivano di fronte lampeggiano e a volte suonano. */
  reactHighBeam(x, z, heading) {
    const fx = Math.sin(heading), fz = Math.cos(heading);
    for (const car of this.cars) {
      if (car.flashT > 0 || car.own || !car.pts.length) continue;
      const dx = car.x - x, dz = car.z - z;
      const d = Math.hypot(dx, dz);
      if (d > 70 || d < 4) continue;
      if ((dx * fx + dz * fz) / d < 0.93) continue; // fuori dal fascio
      const facing = Math.sin(car.heading) * fx + Math.cos(car.heading) * fz;
      if (facing > -0.5) continue; // ti viene incontro
      car.flashT = 1.2;
      if (this.rng() < 0.5) setTimeout(() => audio.npcHorn(car.two ? 'scooter' : 'car', d), 450);
    }
  }

  /** Clacson del giocatore: chi ti sta davanti e vicino a volte risponde. */
  reactHorn(x, z) {
    for (const car of this.cars) if (Math.hypot(car.x - x, car.z - z) < 22 && this.rng() < 0.3) this.hoot(car, 0.6 + this.rng() * 0.5);
  }

  /** Un automobilista protesta: clacson ('double', 'long' o 'short') dopo `delay` secondi e, a volte, un lampeggio. */
  hoot(car, delay = 0, style = 'double') {
    if (car.honkT > 0 || car.own || !car.pts.length || car.d > 60) return false;
    car.honkT = 3.5 + this.rng() * 3;
    const flash = this.night > 0.3 || this.rng() < 0.4;
    setTimeout(() => {
      if (this.game.disposed || !this.visible || !car.pts.length) return;
      audio.npcHorn(car.two ? 'scooter' : 'car', car.d, style);
      if (flash) car.flashT = Math.max(car.flashT, 0.9);
    }, delay * 1000);
    return true;
  }

  /** Mesh dei mezzi completi colpibili dai proiettili (gli altri: Fleet.refOf). */
  meshes() {
    return this.cars.filter((c) => c.v && c.v.mesh.parent).map((c) => c.v.mesh);
  }

  setVisible(v) {
    this.visible = v;
    for (const c of this.cars) if (c.own) c.v.mesh.visible = v;
    if (v) return;
    // Al chiuso il traffico si ferma e non occupa né la scena né la fisica della città
    for (const c of this.cars) {
      if (c.own) { c.v.body.velocity.set(0, 0, 0); continue; }
      this.detach(c);
      this.unbox(c);
    }
    for (const id of this.engines) audio.engineStop(id, true);
    this.engines.clear();
    this.assignT = 0;
  }

  dispose() {
    for (const id of this.engines) audio.engineStop(id, true);
    this.engines.clear();
    for (const c of this.cars) if (!c.own) this.drop(c);
    for (const units of Object.values(this.pool)) for (const P of units) {
      P.v.cabin.remove(P.rider.mesh);
      P.v.mesh.remove(P.rider.mesh);
      disposeObject3D(P.rider.mesh);
      P.v.dispose();
    }
    this.pool = {};
    this.cars = [];
  }
}
