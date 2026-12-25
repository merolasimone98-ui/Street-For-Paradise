// L'acquirente di PassaMano in carne e ossa (usedmarket.js lo crea venti minuti prima dell'appuntamento). Arriva a piedi sul
// marciapiede, aspetta accanto alla serranda del garage, entra con te o guarda il veicolo parcheggiato lì fuori, gli gira
// attorno e lo controlla, dice la sua cifra, firma con te il passaggio di proprietà, paga e se ne va guidando il veicolo che
// ha comprato, in mezzo al traffico. Se lo fai aspettare troppo, se il veicolo non c'è o se gli fai del male se ne va.
import * as THREE from 'three';
import { Npc } from './npcs.js';
import { randomLook } from './characters.js';
import { folkOf } from './folk.js';
import { prng } from './pbrtex.js';
import { holdItem, releaseHeld } from './meal.js';
import { footpath } from './roadcheck.js';
import { BLOCK, CELL, HALF, SIDEWALK_H } from './world.js';
import { GARAGE_LAYOUT, INTERIOR_ORIGIN as O } from './interiors.js';
import { MOBILE } from './settings.js';
import { PENALTIES } from './items.js';
import { plateFor } from './licenses.js';
import { formatMoney } from './birthdata.js';
import { paintPapers, paperHtml, setPaper } from './papers.js';
import { fadeTo } from './ui.js';
import { audio } from './audio.js';
import { KINDS, SAY, SEE, condText, kmText } from './marketdata.js';

const DETAIL = MOBILE ? 24 : 36; // m: più vicino la persona completa, più in là un'istanza della folla
const SOLID = 46; // m: più vicino anche il corpo fisico
const PACE = 1.35, LOOKING = 1.15; // m/s sul marciapiede e attorno al veicolo
const TALK = 2.5; // m: da qui puoi parlargli
const NEAR = 30; // m: un veicolo parcheggiato entro questa distanza si guarda sul posto
const FAR = 34; // m: oltre, mentre guarda il veicolo, te ne sei andato
const LATE = 25; // minuti di gioco dopo cui ti scrive che sta aspettando
const HOLD_FIRM = 0.7; // chi ritratta all'ultimo accetta il prezzo pattuito se tieni duro
const LANE = BLOCK / 2 - 2.9; // mezzeria del marciapiede dal centro dell'isolato
const LOOKS = 3.4; // s davanti a ogni punto da controllare

const clamp = THREE.MathUtils.clamp;
const turn = (from, to, k) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const firstName = (n) => n.split(' ')[0];

/** Persona guidata da un servizio di PassaMano (acquirente o suo ruolo): completa da vicino, istanza leggera da lontano. */
export class Buyer extends Npc {
  constructor(game, who, seed, { x, z, y = null, facing = 0 }) {
    const rnd = prng(seed);
    let look = randomLook(rnd);
    for (let i = 0; i < 40 && look.sex !== who.s; i++) look = randomLook(rnd);
    super(game.scene, game.physics, { ...look, hands: true }, { x, y: y ?? game.police.groundY(x, z), z, facing, name: firstName(who.n), lazy: true });
    this.game = game;
    this.face = facing; // dove si gira da fermo
    this.act = null; // stato dell'animatore quando è fermo
    this.lean = this.bend = this.nod = 0;
    this.held = null;
    this.aboard = false; // al volante del veicolo comprato
    this.shot = false;
    this.onUp = null;
    this.indoor = false;
    this.far = folkOf(look);
    this.visible = true;
    this.t = rnd() * 10;
    this.dist = 1e9;
    this.reactT = 0;
    this.reactPose = null;
    this.calling = false; // telefona alla polizia (witness.js): resta fermo
  }

  knockDown(seconds) { this.shot = true; super.knockDown(seconds); }
  afterFall() { if (this.onUp) this.onUp(); }

  show(on) {
    if (on === this.full) return;
    this.full = on;
    if (!on) { if (this.person) this.scene.remove(this.person); return; }
    const fresh = !this.person;
    this.scene.add(this.mesh);
    if (fresh) this.mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.mesh.visible = this.visible;
    this.sync();
  }

  setSolid(on) {
    if (on === this.solid) return;
    this.solid = on;
    if (on) { this.body.position.set(this.pos.x, this.pos.y, this.pos.z); this.physics.addBody(this.body); } else this.physics.removeBody(this.body);
  }

  ground(x, z) { return this.indoor ? 0 : this.game.police.groundY(x, z); }

  /** Cammina lungo i punti e alla fine si gira verso face. */
  go(points, face = null, done = null, pace = PACE) {
    this.rest();
    this.walkTo(points.map((p) => ({ x: p.x, y: this.ground(p.x, p.z), z: p.z })), pace, () => { if (face !== null) this.face = face; if (done) done(); });
  }

  /** In piedi, senza gesti né oggetti in mano. */
  rest() { this.act = null; this.lean = 0; this.nod = 0; this.hold(null); }

  place(x, z, facing, indoor = this.indoor) {
    this.indoor = indoor;
    this.stop();
    this.pos.set(x, this.ground(x, z), z);
    this.facing = this.face = facing;
    this.body.position.copy(this.pos);
    if (this.full) this.sync();
  }

  hold(kind) {
    if ((this.held ? this.held.kind : null) === kind) return;
    if (this.held) releaseHeld(this.held, this.anim);
    this.held = kind ? holdItem(this.mesh, this.animator, kind) : null;
  }

  /** Un fotogramma: d = distanza dal giocatore, look = sguardo (rad verso la sua sinistra). */
  tick(dt, d, look = 0) {
    this.dist = d;
    this.t += dt;
    this.show((d < DETAIL || !!this.fall) && this.visible);
    this.setSolid(d < SOLID && this.visible);
    if (this.fall) { if (this.held) this.hold(null); this.updateFall(dt, true); return; }
    const way = this.path;
    if (this.reactT > 0) this.reactT -= dt;
    if (this.calling) this.path = null;
    this.update(dt, false);
    if (this.calling) this.path = way;
    if (this.aboard) return; // arrivato al veicolo ci è appena salito: da qui lo guida Departure
    const moving = this.speed > 0.2;
    if (!this.path && !this.lookTarget) this.facing = turn(this.facing, this.face, Math.min(1, dt * 7));
    this.bend += ((moving ? 0 : this.lean) - this.bend) * Math.min(1, dt * 4.5);
    if (!this.full) return;
    this.sync();
    this.anim.update(dt, {
      speed: this.speed, grounded: true, state: moving ? 'auto' : this.calling ? 'call' : this.act || 'stand',
      bend: this.bend > 0.02 ? this.bend : 0, nod: moving ? 0 : this.nod, look: clamp(look, -0.9, 0.9),
    });
  }

  /** Direzione dello sguardo verso il punto, relativa al corpo. */
  eyes(p) {
    const a = Math.atan2(p.x - this.pos.x, p.z - this.pos.z) - this.facing;
    return clamp(Math.atan2(Math.sin(a), Math.cos(a)), -0.9, 0.9);
  }

  drawFar(folk) {
    if (this.full || this.fall || !this.visible || this.indoor || this.aboard) return;
    folk.put(this.far, this.pos.x, this.pos.y, this.pos.z, this.facing, this.speed > 0.25 ? 'walk' : this.act === 'phone' ? 'phone' : 'idle', this.t * (this.speed > 0.25 ? 0.9 : 0.12));
  }

  /** Sale al posto di guida: figlio del veicolo, senza più corpo fisico. Ritorna i dati del sedile (solo auto). */
  mount(v) {
    this.rest();
    this.stop();
    this.show(true);
    this.setSolid(false);
    this.aboard = true;
    const m = this.mesh;
    m.rotation.set(0, 0, 0);
    if (v.spec.ride) {
      v.riderLocal(m.userData.hipHeight, m.position);
      v.mesh.add(m);
      return null;
    }
    const fit = v.fitDriver(m);
    v.seatDriver(fit);
    m.position.copy(fit.meshPos);
    v.cabin.add(m);
    m.visible = v.hasCabin;
    v.setCabinReveal(0.52);
    return fit;
  }

  dispose() {
    if (this.held) releaseHeld(this.held, this.anim);
    this.held = null;
    this.setSolid(false);
    if (this.person) this.person.removeFromParent();
    this.drop();
  }
}

/* ---------------------------------------------------------------------------------------------------------------
   Il veicolo venduto che se ne va: al volante c'è chi l'ha comprato, poi entra nel traffico
   --------------------------------------------------------------------------------------------------------------- */
export class Departure {
  /** npc = Buyer già accanto al veicolo; y = quota da cui parte (marciapiede o strada). */
  constructor(game, v, npc) {
    this.g = game;
    this.v = v;
    this.npc = npc;
    this.guest = null;
    this.t = 0;
    this.on = false; // motore acceso
    this.idle = 0; // s da quando non lo vedi (al chiuso)
    this.y = v.body.position.y;
    this.kick = 0;
    this.over = false;
    this.fit = npc.mount(v);
    audio.door();
    this.pose(1 / 60);
  }

  update(dt) {
    const g = this.g, v = this.v, p = v.body.position, f = g.player.feet, two = !!v.spec.ride, sound = v.def.sound || v.kind;
    this.t += dt;
    if (!this.on && this.t > 1) { this.on = true; audio.engineIgnition(sound); }
    if (!this.guest) {
      // Parte quando la corsia è libera (dopo un po' si infila comunque)
      if (g.interior) { if (this.t > 3) this.over = true; return; }
      if (this.t < 2.2 || (this.t < 10 && !g.traffic.clearFor(p.x + Math.sin(v.heading) * 5, p.z + Math.cos(v.heading) * 5, 2.4))) return;
      this.guest = g.traffic.addGuest(v, two ? 8.4 : 9);
      if (!this.guest) { if (this.t > 14 && (g.traffic.hidden(p.x, p.z) || dist(p, f) > 60)) this.over = true; return; }
      audio.npcHorn(two ? 'scooter' : 'car', dist(p, f));
    }
    // Dal marciapiede alla strada le ruote seguono il terreno
    this.y += (g.police.groundY(p.x, p.z) - this.y) * Math.min(1, dt * 7);
    p.y = this.y;
    const d = dist(p, f);
    this.idle = g.interior || d > 90 ? this.idle + dt : 0;
    if (d > 230 || (d > 90 && g.traffic.hidden(p.x, p.z)) || (g.interior && this.idle > 14)) this.over = true;
  }

  /** Dopo la fisica: mesh del veicolo (finché non è nel traffico) e chi guida. */
  sync(dt) {
    if (!this.guest) this.v.sync(dt);
    this.pose(dt);
  }

  pose(dt) {
    const v = this.v, a = this.npc.animator;
    if (this.fit) { a.update(dt, { speed: 0, state: 'drive', drive: v.driverPose(this.fit), look: clamp(-v.steer * 0.5, -0.4, 0.4), grips: v.handGrips() }); return; }
    const push = v.spec.stand && !v.def.electric && v.speed > 0.4;
    this.kick = push ? (this.kick + (dt * Math.PI * 2) / 0.9) % (Math.PI * 2) : 0;
    a.update(dt, { speed: 0, state: 'ride', lean: v.lean, pedal: v.crank ? v.pedalPhase : null, rideStyle: v.rideStyle, kick: push ? this.kick : null, grips: v.handGrips() });
  }

  dispose() {
    const v = this.v;
    this.g.traffic.removeGuest(this.guest);
    audio.engineStop(v.uid, true);
    this.npc.dispose(); // prima chi guida: è figlio del veicolo
    v.dispose();
  }
}

/* ---------------------------------------------------------------------------------------------------------------
   Dove si aspetta e da dove si arriva (anche per l'appuntamento con un amico, marketnet.js)
   --------------------------------------------------------------------------------------------------------------- */
/** Posto accanto alla serranda, spalle al muro: { x, z, facing, side } (side = da che lato della porta, in X). */
export function waitingSpot(g, door, taken = null) {
  const z = door.z + door.nz * 0.75, lane = door.z + door.nz * 1.7;
  for (const dx of [2.95, -2.95, 3.5, -3.5]) {
    const x = door.x + dx;
    if (taken && Math.abs(taken.x - x) < 1.2) continue;
    if (g.npcs.free(x, lane, x, z)) return { x, z, facing: Math.atan2(0, door.nz), side: Math.sign(dx) };
  }
  return { x: door.x + 2.95, z: lane, facing: Math.atan2(0, door.nz), side: 1 };
}

/** Strada a piedi dal posto (at) fino a dietro l'angolo: punti da vicino a lontano, dal lato dell'isolato più comodo. */
function wayOut(g, door, at, side) {
  const cx = -HALF + (Math.floor((door.x + HALF) / CELL) + 0.5) * CELL, cz = -HALF + (Math.floor((door.z - door.nz * 2 + HALF) / CELL) + 0.5) * CELL;
  const z = cz + door.nz * LANE, x = cx + side * LANE;
  return [{ x: at.x, z: at.z }, { x: at.x + side * 0.8, z }, { x, z }, { x, z: cz - door.nz * LANE }, { x: cx - side * LANE, z: cz - door.nz * LANE }];
}

/** Punto a l metri lungo la spezzata e i punti che lo precedono (dal più vicino all'inizio). */
function along(pts, l) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const q = dist(pts[i - 1], pts[i]);
    if (l <= q) { const k = l / (q || 1); out.push({ x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k, z: pts[i - 1].z + (pts[i].z - pts[i - 1].z) * k }); return out; }
    l -= q;
    out.push(pts[i]);
  }
  return out;
}

/* ---------------------------------------------------------------------------------------------------------------
   Giro attorno al veicolo: punti da controllare e commenti
   --------------------------------------------------------------------------------------------------------------- */
/** Coordinate del veicolo (x = sua sinistra, z = muso) portate nel mondo: { at(x, z), yaw(dx, dz), lat(p) }. */
export function frameOf(v) {
  const p = v.body.position, sn = Math.sin(v.heading), cs = Math.cos(v.heading);
  return {
    at: (x, z) => ({ x: p.x + x * cs + z * sn, z: p.z - x * sn + z * cs }),
    yaw: (dx, dz) => Math.atan2(dx * cs + dz * sn, dz * cs - dx * sn),
    lat: (q) => (q.x - p.x) * cs - (q.z - p.z) * sn,
  };
}

/** Altri mezzi fermi da aggirare camminando vicino a v. */
export function around(g, v) {
  const p = v.body.position;
  return [v, ...g.vehicles.list.filter((o) => o !== v && o.bodyInWorld && dist(o.body.position, p) < 14)];
}

/** Fermate del giro: da davanti a dietro (o al contrario se è più vicino alla coda). */
function stops(g, v, n, checks, papersOk) {
  const F = frameOf(v), hx = v.spec.wid / 2, hz = v.spec.len / 2, L = v.layout, h = v.health, ride = !!v.spec.ride, motor = v.kind !== 'bike' && v.kind !== 'kick';
  // Dal lato del marciapiede; in garage dal lato in cui si trova
  const lat = F.lat(n.pos), gl = n.indoor ? 0 : g.police.groundY(F.at(hx + 0.7, 0).x, F.at(hx + 0.7, 0).z), gr = n.indoor ? 0 : g.police.groundY(F.at(-hx - 0.7, 0).x, F.at(-hx - 0.7, 0).z);
  const s = gl > gr ? 1 : gr > gl ? -1 : lat < 0 ? -1 : 1;
  const free = (p) => {
    if (n.indoor) return Math.abs(p.x - O.x) < GARAGE_LAYOUT.w / 2 - 0.4 && Math.abs(p.z - O.z) < GARAGE_LAYOUT.d / 2 - 0.4;
    const q = g.world.freeGroundPoint(p.x, p.z);
    return !!q && dist(p, q) < 0.05 && !around(g, v).some((o) => { if (o === v) return false; const f = frameOf(o), b = o.body.position; return Math.abs(f.lat(p)) < o.spec.wid / 2 + 0.3 && dist(p, b) < o.spec.len / 2 + 0.3; });
  };
  const by = (x, z, dx, dz, more) => {
    for (const k of dx ? [s, -s] : [1]) { const p = F.at(x * k, z); if (free(p)) return { ...p, face: F.yaw(dx * k, dz), ...more }; }
    return null;
  };
  const side = hx + (ride ? 0.62 : 0.5), wheel = v.tune.rims != null ? 2 : h < 55 ? 1 : 0;
  const all = {
    engine: ride ? by(side, 0.05, -1, 0, { act: 'tinker', text: SEE.engine[h < 45 ? 2 : v.odo < 60000 && h > 74 ? 0 : 1] })
      : by(0, hz + 0.5, 0, -1, { lean: 0.62, nod: 0.12, text: SEE.engine[h < 45 ? 2 : v.odo < 60000 && h > 74 ? 0 : 1] }),
    wheels: by(side, L ? L.wb : hz * 0.62, -1, 0, { act: 'tinker', text: SEE.wheels[wheel] }),
    chain: by(side, -hz * 0.5, -1, 0, { act: 'tinker', text: SEE.chain[h < 60 ? 1 : 0] }),
    inside: L ? by(hx + 0.62, L.ref.hip.z + 0.35, -1, 0, { lean: 0.55, text: SEE.inside[papersOk ? 0 : 1] }) : null,
    body: by(side + 0.12, -hz * (ride ? 0.2 : 0.62), -1, 0, { lean: 0.28, nod: 0.3, text: SEE.body[h >= 85 ? 0 : h >= 55 ? 1 : 2] }),
  };
  const first = !motor ? ['chain', 'wheels'] : ride ? ['engine', 'chain'] : ['engine', 'inside', 'wheels'];
  const want = new Set([...first.slice(0, checks - 1), 'body']);
  const list = ['engine', 'wheels', 'inside', 'chain', 'body'].filter((k) => want.has(k) && all[k]).map((k) => all[k]);
  if (list.length > 1 && dist(n.pos, list[list.length - 1]) < dist(n.pos, list[0]) - 1) list.reverse();
  return list;
}

/** Corpo della finestra dell'atto: frase, foglio e pulsante della firma (data-act="sign"). Lo usa anche friendsale.js. */
export const deedHtml = (say, label) => `<div class="deed-sheet"><p class="dlg-quote">${say}</p><div class="queue-doc">${paperHtml('deed')}</div>
  <div class="chips"><button class="btn-solid" data-act="sign">${label}</button></div></div>`;

/** Dati del foglio «Passaggio di proprietà» (papers.js, tipo 'deed'): signed = firma di chi vende, buyerSigned = di chi compra. */
export function deedData(g, v, { seller, buyer, price, bank, photo = null, signed = false, buyerSigned = true }) {
  const plate = v.np === 'none' ? '' : v.owner === 'player' ? g.plates.text(v) : plateFor(v.model, v.uid) || ''; // np: veicolo di un amico (friendsale.js)
  return {
    key: `${v.uid}|${buyer}|${seller}|${price}|${bank ? 1 : 0}|${signed ? 1 : 0}${buyerSigned ? 1 : 0}${photo ? 1 : 0}|${g.day}`, no: `${String(hash(v.uid + buyer) % 900000 + 100000)}/${String(g.day).padStart(3, '0')}`, date: g.docDate(g.day),
    photo, plate, seller, buyer, vehicle: v.name, km: kmText(v.odo), cond: condText(v.health), price: formatMoney(price), pay: bank ? 'Bonifico' : 'Contanti', signed, buyerSigned,
  };
}

/* ---------------------------------------------------------------------------------------------------------------
   Appuntamento
   Stati (mode): walk → wait ⇄ go (entra con te) → look (gira attorno al veicolo) → ready (vuole parlarne) → deal (atto da
   firmare) → pay → board → partenza (trip) | leave (se ne va a piedi). over = si può togliere di scena.
   --------------------------------------------------------------------------------------------------------------- */
export class BuyerVisit {
  constructor(market, c, ad, atOnce) {
    const g = market.game;
    this.m = market;
    this.g = g;
    this.c = c;
    this.ad = ad;
    this.door = g.garage.door;
    this.spot = waitingSpot(g, this.door);
    this.mode = 'walk';
    this.t = 0; // s nello stato di adesso
    this.over = false;
    this.inside = false; // nel garage con te
    this.follow = null; // sta entrando con te: 'see' (a vedere il veicolo) | 'door' (ti segue e basta)
    this.away = false; // esce dal garage insieme a te con il veicolo
    this.near = 0; // eri accanto a lui un attimo fa
    this.here = 0; // minuto in cui è arrivato
    this.met = this.late = this.quiet = this.signed = this.bank = false;
    this.plan = null; // { v, at, steps, i, on, t, said }
    this.deal = null; // { price, why, told }
    this.car = null; // il veicolo, appena è suo
    this.trip = null; // Departure
    this.idleT = 8;
    this.photo = new Image();
    if (ad.photos[0]) this.photo.src = ad.photos[0].src;
    // Parte da dietro l'angolo, dove non lo vedi comparire
    const out = wayOut(g, this.door, this.spot, this.spot.side), me = g.mapPosition();
    let l = atOnce ? 0 : 62;
    for (; l > 24; l -= 5) { const p = along(out, l).pop(); if (g.interior || dist(p, me) > 60 || g.traffic.hidden(p.x, p.z)) break; }
    const pts = l ? along(out, l).reverse() : [this.spot], p0 = pts[0], p1 = pts[1];
    this.npc = new Buyer(g, c.who, hash(c.id), { x: p0.x, z: p0.z, facing: p1 ? Math.atan2(p1.x - p0.x, p1.z - p0.z) : this.spot.facing });
    this.npc.onUp = () => this.up();
    if (p1) this.npc.go(pts.slice(1), this.spot.facing, () => this.arrive()); else this.arrive();
  }

  get talking() { return this.g.convo.npc === this.npc; }
  get busy() { return this.talking || !['walk', 'wait', 'leave'].includes(this.mode); }
  get guest() { return this.trip && this.trip.guest; }
  get me() { const g = this.g; return g.driving ? g.driving.body.position : g.player.feet; }

  set(mode) { this.mode = mode; this.t = 0; }

  arrive() {
    const g = this.g, n = this.npc;
    this.set('wait');
    n.rest();
    n.face = this.spot.facing;
    if (this.here) return;
    this.here = this.m.now;
    if (g.interior || dist(n.pos, this.me) > 14) this.m.they(this.c, SAY.here);
  }

  /* ---------- Ogni fotogramma ---------- */
  update(dt) {
    const g = this.g, n = this.npc;
    if (this.over) return;
    if (this.trip) { this.trip.update(dt); this.over = this.trip.over; return; }
    this.t += dt;
    const f = this.me, d = dist(n.pos, f), home = g.garage.inside;
    if (this.inside && !home && !this.away) this.bringOut();
    else if (!this.inside && home && this.mode !== 'leave' && (this.follow || (this.near > 0 && this.mode === 'wait'))) this.bringIn();
    this.near = !g.interior && d < 7 && this.mode === 'wait' ? 1.6 : Math.max(0, this.near - dt);
    if (n.fall) { if (this.talking) this.shut(); if (this.mode === 'pay') this.stopPay(); n.tick(dt, d); return; }
    const watch = d < 9 && !n.path && (this.mode === 'wait' || this.mode === 'ready' || this.mode === 'pay');
    switch (this.mode) {
      case 'wait': this.waiting(dt, d, f, watch); break;
      case 'go': if (this.t > 3 && !g.transitioning && !home) { this.follow = null; this.set('wait'); } break;
      case 'look': this.looking(dt, d); break;
      case 'ready': this.ready(d, f); break;
      case 'pay': if (this.t > 2) this.complete(); break;
      case 'leave': if (!this.inside && (g.interior ? this.t > 6 : d > 80 || (d > 26 && g.traffic.hidden(n.pos.x, n.pos.z)) || this.t > 120)) this.over = true; break;
      default:
    }
    if (watch) n.face = Math.atan2(f.x - n.pos.x, f.z - n.pos.z);
    n.tick(dt, d, watch && n.act !== 'phone' ? n.eyes(f) : 0);
  }

  waiting(dt, d, f, watch) {
    const n = this.npc;
    if (!this.late && this.here && this.m.now - this.here > LATE && d > 22) { this.late = true; this.m.they(this.c, SAY.late); }
    if (n.path) return;
    if (watch) { if (n.act === 'phone') n.rest(); return; }
    n.face = this.inside ? Math.PI : this.spot.facing;
    // Guarda il telefono, poi si guarda attorno
    if ((this.idleT -= dt) > 0) return;
    this.idleT = 7 + Math.random() * 10;
    if (n.act === 'phone' || !n.full) n.rest(); else { n.act = 'phone'; n.hold('phone'); }
  }

  /** Di fermata in fermata attorno al veicolo; se lo sposti o te ne vai con lui, si interrompe. */
  looking(dt, d) {
    const P = this.plan, n = this.npc, q = P.steps[P.i];
    if (this.moved()) return;
    if (!P.on || !q) return;
    P.t += dt;
    n.act = q.act || null;
    n.lean = q.lean || 0;
    n.nod = q.nod || 0;
    if (!P.said && P.t > 0.8) { P.said = true; this.bark(q.text, 2.7, d); }
    if (P.t > LOOKS) this.next();
  }

  /** Il veicolo non è più dov'era (lo stai guidando o l'hai spostato). */
  moved() {
    const g = this.g, P = this.plan, p = P.v.body.position;
    if (g.driving !== P.v && this.m.vehicle(this.ad.uid) === P.v && P.v.inGarage === this.inside && dist(p, P.at) < 0.8) return false;
    this.bark(SEE.moved, 3);
    this.back();
    return true;
  }

  ready(d, f) {
    const g = this.g, n = this.npc;
    if (this.moved()) return;
    if (d > FAR && this.t > 30) { this.back(); return; }
    if (g.transitioning) return;
    // Ti si avvicina e comincia a parlare da solo; se hai chiuso il discorso aspetta che glielo chieda tu
    if (!n.path && d > 2.5 && d < 13 && this.t > 0.8 && (this.stepT = (this.stepT || 0) - 1 / 60) <= 0) {
      this.stepT = 1.6;
      const k = 1.5 / d, to = { x: f.x + (n.pos.x - f.x) * k, z: f.z + (n.pos.z - f.z) * k };
      n.go(footpath(n.pos, to, around(g, this.plan.v)), null, null, LOOKING);
    } else if (n.path && d < 1.9) n.stop();
    if (!this.quiet && !n.path && d < 2.9 && this.t > 1.2 && !g.driving && g.player.speed < 0.5 && g.player.pose === 'auto' && g.blockingUis() === 0 && !g.convo.isOpen && !g.tabMenu.isOpen) this.offer();
  }

  /* ---------- Dentro e fuori dal garage ---------- */
  bringIn() {
    const g = this.g, see = this.follow === 'see';
    this.follow = null;
    this.inside = true;
    this.near = 0;
    this.npc.rest();
    this.npc.place(O.x + 1.7, O.z + GARAGE_LAYOUT.d / 2 - 2.5, Math.PI, true);
    if (see) this.inspect(); else { this.set('wait'); this.bark(SEE.follow, 2.6, 0); }
    if (g.vehicles.list.every((v) => v.uid !== this.ad.uid || !v.inGarage)) this.set('wait');
  }

  bringOut() {
    const g = this.g, n = this.npc, was = this.mode, mine = this.plan && g.driving === this.plan.v;
    this.inside = false;
    this.plan = null;
    if (this.talking) this.shut();
    n.rest();
    n.place(this.spot.x, this.spot.z, this.spot.facing, false);
    if (was === 'leave') { this.walkOff(); return; }
    this.set('wait');
    if (was !== 'wait') this.bark(mine ? SEE.moved : SEE.outside, 2.8, 0);
  }

  /** Dal garage: apri la serranda e lo fai entrare. */
  async letIn() {
    const g = this.g;
    if (g.transitioning) return;
    g.transitioning = true;
    g.hud.hidePrompt();
    audio.shutter();
    await fadeTo(1, 0.25, '#000');
    if (g.disposed) return;
    if (!this.over && this.mode === 'wait' && !this.inside) this.bringIn();
    await fadeTo(0, 0.35);
    g.transitioning = false;
  }

  /** Torna ad aspettare al suo posto (o vicino alla serranda, se è dentro). */
  back() {
    const n = this.npc, v = this.plan && this.plan.v;
    this.plan = null;
    this.quiet = false;
    n.rest();
    this.set('wait');
    if (this.inside) return;
    n.go(v ? footpath(n.pos, this.spot, around(this.g, v)) : [this.spot], this.spot.facing, null);
  }

  /* ---------- Punti d'interazione ---------- */
  consider(feet, consider) {
    const g = this.g, n = this.npc;
    if (this.trip || n.aboard || this.over) return;
    if (g.garage.inside && !this.inside) {
      // Tu sei dentro e lui aspetta fuori: dalla serranda lo fai entrare
      if (this.mode !== 'wait' || !this.here) return;
      const v = this.m.vehicle(this.ad.uid), e = g.interior.exitPoint, q = Math.hypot(feet.x - e.x, feet.z - e.z);
      if (v && v.inGarage && q < 2.2) consider(q - 0.8, `far entrare ${n.name}`, () => this.letIn());
      return;
    }
    const d = dist(feet, n.pos);
    if (d > TALK || Math.abs(feet.y - n.pos.y) > 1.5) return;
    if (n.fall) { if (n.canBeHelped()) consider(d, `soccorrere ${n.name}`, () => { this.helped = true; g.helpDowned(n); }); return; }
    // Vince sui passanti fermi lì accanto: è con lui che hai appuntamento
    if (['walk', 'wait', 'ready'].includes(this.mode)) consider(d - 1.1, `parlare con ${n.name}`, () => this.talk());
  }

  /* ---------- Dialogo ---------- */
  say(text, options = [], then = null) {
    const n = this.npc;
    n.rest();
    if (n.path && this.mode !== 'walk') n.stop();
    this.g.convo.talk(n, text, options, { indoor: true, onClose: then, foot: options.length ? 'Un attimo' : '' });
  }

  bark(text, secs = 2.8, d = dist(this.npc.pos, this.me)) { if (d < 17) this.g.convo.bark(this.npc, text, secs); }

  /** Chiude il dialogo senza conseguenze. */
  shut() { const V = this.g.convo; if (V.npc !== this.npc) return; V.onClose = null; V.close(); }

  talk() {
    const g = this.g, c = this.c;
    this.quiet = false;
    if (this.mode === 'ready') { this.offer(); return; }
    if (g.police.stars > 0) { this.say(SEE.police); return; }
    const first = !this.met;
    this.met = true;
    this.say(first ? SEE.greet[c.who.k](firstName(c.who.n)) : SEE.again, this.choices());
  }

  choices() {
    const g = this.g, v = this.m.vehicle(this.ad.uid), out = [];
    if (v && v.inGarage) out.push(this.inside ? { label: 'Eccolo, guardalo pure.', tone: 'good', act: () => this.inspect() } : { label: 'È in garage: entriamo.', tone: 'good', act: () => this.enter() });
    else if (v && this.inside) out.push({ label: 'È parcheggiato fuori: usciamo.', act: () => { this.shut(); g.exitBuilding(); } });
    else if (v && g.driving !== v && dist(v.body.position, this.npc.pos) < NEAR) out.push({ label: 'È qui fuori, guardalo pure.', tone: 'good', act: () => this.inspect() });
    else out.push({ label: 'Vado a prenderlo e torno.', act: () => this.say(SEE.waiting) });
    out.push({ label: 'Facciamo un\'altra volta.', act: () => this.say(SEE.later, [], () => { this.m.missed(this.c, SAY.later); this.m.dismiss(); }) });
    out.push({ label: 'Ho cambiato idea, scusami.', tone: 'bad', act: () => this.say(SEE.refuse, [], () => this.part()) });
    return out;
  }

  enter() {
    const g = this.g;
    this.shut();
    this.set('go');
    this.follow = 'see';
    g.enterBuilding(g.garage.door);
  }

  /** Comincia il giro attorno al veicolo. */
  inspect() {
    const g = this.g, n = this.npc, v = this.m.vehicle(this.ad.uid);
    this.shut();
    if (!v || v.inGarage !== this.inside || g.driving === v || (!this.inside && dist(v.body.position, n.pos) > NEAR + 6)) { this.set('wait'); this.bark(SEE.absent, 3); return; }
    const steps = stops(g, v, n, KINDS[this.c.who.k].checks, this.m.papersOk(v));
    this.set('look');
    this.met = true;
    this.plan = { v, at: { x: v.body.position.x, z: v.body.position.z }, steps, i: -1, on: false, t: 0, said: false };
    this.next();
  }

  next() {
    const P = this.plan, n = this.npc, q = P.steps[P.i += 1];
    P.on = P.said = false;
    P.t = 0;
    if (q) { n.go(footpath(n.pos, q, around(this.g, P.v)), q.face, () => { P.on = true; }, LOOKING); return; }
    n.rest();
    this.quiet = false;
    this.set('ready');
    if (dist(n.pos, this.me) < 14) this.bark(SEE.ready); else this.m.they(this.c, SEE.ready);
  }

  /** La sua cifra dopo aver visto il veicolo; le bugie della chat vengono a galla. */
  offer() {
    const g = this.g, c = this.c;
    if (g.police.stars > 0) { this.quiet = true; this.say(SEE.police); return; }
    const D = this.deal || (this.deal = this.m.verdict(c, this.ad, this.plan.v)), p = formatMoney(D.price), full = formatMoney(c.price);
    const quiet = () => { this.quiet = true; };
    if (D.why === 'dead') { this.say(SEE.dead, [], () => this.part()); return; }
    if (D.why === 'lied' && !D.told) g.state.changeAura(-PENALTIES.marketLieAura, 'Hai mentito a chi comprava il tuo veicolo (8° comandamento: non dire falsa testimonianza)');
    D.told = true;
    const yes = { label: D.why ? `Va bene, ${p}.` : 'Affare fatto.', tone: 'good', act: () => this.deed() };
    const no = { label: D.why ? 'A quel prezzo no.' : 'Ci ho ripensato, scusami.', tone: 'bad', act: () => this.say(D.why ? SEE.noDeal : SEE.refuse, [], () => this.part()) };
    const firm = {
      label: `Eravamo d'accordo su ${full}.`,
      act: () => {
        if (this.m.rnd() > HOLD_FIRM) { this.say(SEE.noDeal, [], () => this.part()); return; }
        this.deal = { price: c.price, why: null, told: true };
        this.say(SEE.fine(full), [{ ...yes, label: 'Affare fatto.' }, { ...no, label: 'Ci ho ripensato, scusami.' }], quiet);
      },
    };
    this.say(SEE[D.why || 'good'](p), D.why === 'last' ? [yes, firm, no] : [yes, no], quiet);
  }

  /** L'affare salta: chat chiusa, se ne va a piedi. */
  part() { this.m.walkAway(this.c); this.m.dismiss(); }

  /* ---------- Firma, soldi, partenza ---------- */
  deed() {
    const g = this.g, v = this.plan.v, D = this.deal;
    this.shut();
    this.set('deal');
    this.signed = false;
    this.bank = this.m.payBy(D.price) === 'bank';
    const paper = (signed) => setPaper('deed', deedData(g, v, { seller: `${g.character.name} ${g.character.surname}`, buyer: this.c.who.n, price: D.price, bank: this.bank, photo: this.photo, signed }));
    paper(false);
    audio.paper();
    g.dialogs.show({
      title: 'Passaggio di proprietà',
      body: deedHtml(`«${SEE.sign}»`, `Firma e vendi per ${formatMoney(D.price)}`),
      handlers: {
        sign: () => {
          if (this.signed) return;
          this.signed = true;
          paper(true);
          paintPapers(g.dialogs.box);
          audio.stamp();
          const b = g.dialogs.box.querySelector('[data-act="sign"]');
          if (b) b.disabled = true;
          setTimeout(() => { if (!g.disposed && this.mode === 'deal') g.dialogs.close(); }, 1200);
        },
      },
      onClose: () => { if (this.mode !== 'deal') return; if (this.signed) this.pay(); else { this.set('ready'); this.quiet = true; } },
    });
  }

  pay() {
    const g = this.g, n = this.npc, p = formatMoney(this.deal.price);
    this.set('pay');
    n.stop();
    n.act = this.bank ? 'phone' : 'give';
    n.hold(this.bank ? 'phone' : `cash:${this.deal.price}`);
    if (!this.bank && g.player.pose === 'auto') g.player.workState = 'give';
    this.bark(this.bank ? SEE.bank(p) : SEE.cash(p), 3);
  }

  stopPay() { const pl = this.g.player; if (pl.workState === 'give') pl.workState = null; this.set('ready'); this.quiet = true; }

  complete() {
    const g = this.g, m = this.m, v = this.plan.v, price = this.deal.price, p = formatMoney(price), inG = this.inside;
    if (g.player.workState === 'give') g.player.workState = null;
    this.npc.rest();
    m.handOver(v, price, this.c.who.n, { keep: true, chat: this.c });
    m.think(this.c, 'thanks', 70 + m.rnd() * 60);
    // Da qui il garage è libero per un altro appuntamento: lui resta in scena finché non è lontano
    if (m.visit === this) { m.visit = null; m.away.push(this); }
    this.car = v;
    this.set('board');
    audio.cash();
    g.toast(this.bank ? `💶 Bonifico ricevuto: ${p} sul tuo conto.` : `💶 Hai incassato ${p}.`, 3200);
    if (inG) this.driveAway(); else this.getIn();
  }

  /** In strada: raggiunge il posto di guida e parte. */
  getIn() {
    const v = this.car, n = this.npc, F = frameOf(v), L = v.layout, hx = v.spec.wid / 2, z = L ? L.ref.hip.z + 0.1 : 0;
    const q = [F.at(hx + 0.5, z), F.at(-hx - 0.5, z)].find((p) => { const w = this.g.world.freeGroundPoint(p.x, p.z); return w && dist(w, p) < 0.05; }) || F.at(hx + 0.5, z);
    n.go(footpath(n.pos, q, around(this.g, v)), F.yaw(-1, 0), () => { this.bark(SEE.bye, 2.6); this.trip = new Departure(this.g, v, n); }, 1.6);
  }

  /** Dal garage: si apre la serranda, tu esci a piedi accanto e lui parte. */
  async driveAway() {
    const g = this.g, v = this.car, n = this.npc, door = this.door, s = this.spot;
    this.away = true; // esce con noi: niente bringOut
    g.transitioning = true;
    g.hud.hidePrompt();
    this.bark(SEE.bye, 2.6, 0);
    await new Promise((r) => { setTimeout(r, 1300); });
    if (g.disposed || this.over) return;
    audio.shutter();
    await fadeTo(1, 0.45, '#000');
    if (g.disposed || this.over) return;
    v.leaveGarage();
    if (g.interior) g.leaveInteriorImmediate();
    const e = g.garage.exitSpot(v);
    v.teleport(e.x, e.z, e.heading, 0);
    v.isStatic = false;
    v.makeStatic();
    for (const q of [v.body.position, v.body.previousPosition, v.body.interpolatedPosition]) q.y = SIDEWALK_H;
    this.inside = false;
    n.indoor = false;
    n.pos.set(e.x, SIDEWALK_H, e.z);
    this.trip = new Departure(g, v, n);
    // Tu accanto alla serranda, lo guardi andare via
    const x = s.x, z = door.z + door.nz * 1.5;
    g.player.setPosition(x, SIDEWALK_H, z, Math.atan2(e.x - x, e.z + door.nz * 2 - z));
    g.rig.yaw = Math.atan2(s.side, door.nz * 0.35);
    g.rig.pitch = 0.14;
    g.rig.targetDist = g.rig.dist = 4.4;
    g.dayCycle.update(g.hour, g.player.feet);
    g.renderer.compile(g.scene, g.camera);
    await fadeTo(0, 0.5);
    g.transitioning = false;
  }

  /* ---------- Se ne va ---------- */
  /** Rialzato da una caduta: chi hai investito o ferito lascia perdere, a meno che tu non l'abbia aiutato ad alzarsi. */
  up() {
    const n = this.npc, mine = n.shot || (n.hitByPlayer && !this.helped);
    this.plan = null;
    n.rest();
    if (mine && this.mode !== 'leave') {
      this.bark(SEE.hurt, 3.2);
      this.part();
    } else if (this.mode === 'leave') this.walkOff(); else this.back();
  }

  /** Chiamata da usedmarket.dismiss: tempo scaduto, appuntamento annullato o affare saltato. */
  leave() {
    const n = this.npc;
    if (this.trip || this.mode === 'pay' || this.mode === 'board') return;
    this.shut();
    if (this.mode === 'deal' && this.g.dialogs.isOpen) { this.mode = 'leave'; this.g.dialogs.close(); }
    this.plan = null;
    this.follow = null;
    this.set('leave');
    if (n.fall) return;
    n.rest();
    if (!this.inside) { this.walkOff(); return; }
    const q = { x: O.x + 1.3, z: O.z + GARAGE_LAYOUT.d / 2 - 0.75 };
    n.go(footpath(n.pos, q, this.g.garage.vehicles().filter((v) => v.bayActive)), 0, () => { audio.shutter(); this.over = true; });
  }

  walkOff() {
    const g = this.g, n = this.npc, out = wayOut(g, this.door, n.pos, this.spot.side), near = g.vehicles.list.filter((v) => v.bodyInWorld && dist(v.body.position, n.pos) < 14);
    n.go([...footpath(n.pos, out[1], near), ...out.slice(2)], null, () => { this.over = true; });
  }

  sync(dt) { if (this.trip) this.trip.sync(dt); }

  dispose() {
    const pl = this.g.player;
    this.shut();
    if (this.mode === 'pay' && pl.workState === 'give') pl.workState = null;
    if (this.trip) this.trip.dispose(); else { this.npc.dispose(); if (this.car) this.car.dispose(); }
    this.over = true;
  }
}
