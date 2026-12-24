// Pattuglie e posti di blocco di Polizia e Carabinieri (game.patrols).
// - Poche auto girano nel traffico (traffic.js: addGuest) con due agenti a bordo; di sera tengono i lampeggianti lenti.
// - Tre posti di blocco (checkpoint.js) presidiano i punti strategici della città e cambiano ogni SLOT_HOURS ore di gioco:
//   quali e di quale forza dipende solo da città, giorno e ora, così gli amici in multiplayer vedono gli stessi.
// - Quando ne incroci uno alla guida si pesca da un sacchetto mescolato di dieci biglietti, uno solo dice «alt»
//   (state.patrol.bag): una volta su dieci ti fermano per i documenti (roadcheck.js), le altre ti lasciano passare.
// - Se non ti fermi parte l'inseguimento (police.js). Presi dopo la fuga: PENALTIES.fleeDays giorni di prigione e
//   PENALTIES.fleeFine di multa (game.busted). Chi è già ricercato e passa davanti a una pattuglia se la ritrova dietro.
// - Su auto e agenti non pesa la distanza: oltre SHOW metri l'auto esce dalla scena, gli agenti lontani sono istanze (folk.js).
import * as THREE from 'three';
import { Vehicle } from './vehicle.js';
import { Checkpoint, strategicSites } from './checkpoint.js';
import { RoadOfficer } from './roadofficers.js';
import { RoadCheck, footpath } from './roadcheck.js';
import { pursue, freshStart } from './pursuit.js';
import { boardCrew, showCrew } from './officers.js';
import { HALF, CELL } from './world.js';
import { PENALTIES } from './items.js';
import { formatMoney } from './birthdata.js';
import { prng } from './pbrtex.js';
import { audio } from './audio.js';
import { MOBILE } from './settings.js';
import { $ } from './ui.js';

const FORCES = ['polizia', 'carabinieri'];
const POSTS = 3; // posti di blocco attivi insieme in tutta la città
const SLOT_HOURS = 3; // ore di gioco prima che cambino posto
const APART = 230; // m tra un posto di blocco e l'altro
const BAG = 10; // biglietti nel sacchetto: uno solo dice «alt»
const BUILD = MOBILE ? 150 : 220, DROP = BUILD + 70; // m: posto di blocco montato e smontato
const SHOW = MOBILE ? 110 : 170; // m: auto di pattuglia nella scena
const AWAY = 290; // m: oltre, la pattuglia riparte da una strada vicino a te
const MEET = 24; // m: a questa distanza una pattuglia ti nota
const CHASE_CAR = 75, CHASE_POST = 46; // m: se sei già ricercato ti vengono dietro
const COOL = 120; // secondi senza altre fermate dopo un controllo
const BLOCK_IN = -24; // m prima dell'agente: da qui l'alt vale per te
const HALT_POST = 24, HALT_PATROL = 30; // secondi per fermarti
const BRAKE = { throttle: false, brake: true, steer: 0, handbrake: true };

const clamp = THREE.MathUtils.clamp;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
/** In bici e in monopattino, in gara e all'esame non ti ferma nessuno. */
const exempt = (v) => v.kind === 'bike' || v.kind === 'kick' || v.owner === 'race' || v.owner === 'exam';

/** Da cinematica (nel traffico) o parcheggiata a dinamica, con la velocità che ha. */
function wake(v) {
  const h = v.heading, s = v.speed;
  v.kinematic = false;
  v.isStatic = true;
  v.makeDynamic();
  v.body.velocity.set(Math.sin(h) * s, 0, Math.cos(h) * s);
  v.speed = s;
  freshStart(v);
}

export class PatrolService {
  constructor(game) {
    this.game = game;
    this.check = new RoadCheck(game);
    this.sites = strategicSites(game.world).filter((s) => this.free(s));
    this.plan = []; // posti di blocco di questa fascia oraria: [{ site, force }]
    this.slot = null;
    this.posts = new Map(); // id del luogo → Checkpoint montato
    this.units = []; // pattuglie in giro: { car, force, guest, mode: 'roam' | 'stop' | 'leave', officer, … }
    this.spare = []; // auto con l'equipaggio pronte per un posto di blocco
    this.behind = []; // agenti investiti rimasti a piedi: la loro pattuglia è partita all'inseguimento
    this.stop = null; // fermata in corso: { kind, unit, v, t, limit, still, state: 'halt' | 'pull' | 'check' }
    this.count = 0;
    this.cool = 25; // niente fermate appena entri in gioco
    this.t = this.planT = this.scanT = this.refillT = 0;
    this.visible = true;
    this.el = { box: $('hud-patrol'), text: $('hud-patrol-t'), bar: $('hud-patrol-bar') };
    this.shown = null;
    for (const f of FORCES) this.spare.push(this.makeCar(f));
  }

  /* ---------- Auto ---------- */
  makeCar(force) {
    const g = this.game, v = new Vehicle(g.scene, g.physics, { model: force, police: true, owner: 'police', x: 9000, z: 9000, heading: 0 });
    boardCrew(v, force);
    this.park(v);
    return v;
  }

  /** Fuori dalla scena e dalla fisica. */
  park(v) {
    const g = this.game;
    g.scene.remove(v.mesh);
    if (v.bodyInWorld) { g.physics.removeBody(v.body); v.bodyInWorld = false; }
    v.sirenOn = false;
  }

  unpark(v) {
    const g = this.game;
    if (!v.mesh.parent) g.scene.add(v.mesh);
    if (!v.bodyInWorld) { g.physics.addBody(v.body); v.bodyInWorld = true; }
    v.mesh.visible = this.visible;
  }

  /** Numero di pattuglie in giro (preset grafico). */
  setCount(n) {
    if (n === this.count) return;
    this.count = n;
    while (this.units.length > n) {
      const u = this.units.filter((q) => q.mode === 'roam').sort((a, b) => b.d - a.d)[0];
      if (!u) return;
      this.units.splice(this.units.indexOf(u), 1);
      this.game.traffic.removeGuest(u.guest);
      u.car.dispose();
    }
    while (this.units.length < n) this.enlist();
  }

  /** Una pattuglia in più, su una strada attorno a te. */
  enlist() {
    const other = this.units.filter((u) => u.force === FORCES[0]).length > this.units.length / 2, force = FORCES[this.units.length ? (other ? 1 : 0) : hash(this.game.city.id) % 2];
    const u = { car: this.makeCar(force), force, guest: null, mode: 'roam', officer: null, d: 1e9, met: true, awayT: 0, t: 0 };
    this.units.push(u);
    this.deploy(u, true);
    return u;
  }

  /** Mette la pattuglia nel traffico su una strada non in vista. */
  deploy(u, first = false) {
    const g = this.game, v = u.car, p = g.mapPosition();
    if (u.officer) { u.officer.dispose(); u.officer = null; }
    showCrew(v, true, true);
    this.unpark(v);
    if (!u.guest) {
      const k = Math.round((p.x + HALF) / CELL), l = Math.round((p.z + HALF) / CELL);
      v.teleport(clamp(k, 0, 6) * CELL - HALF + 3.4, clamp(l, 0, 6) * CELL - HALF + CELL / 2, Math.PI);
      u.guest = g.traffic.addGuest(v, 8.6);
    }
    u.mode = 'roam';
    u.met = true;
    v.speed = 0;
    for (let i = 0; i < 8; i++) {
      if (!g.traffic.respawn(u.guest, p, first)) { u.guest.retry = 0; continue; }
      if (dist(u.guest, p) > 60) break;
    }
    this.place(u);
  }

  /** Il corpo va subito dov'è il mezzo del traffico (niente viaggio istantaneo attraverso la città). */
  place(u) {
    const c = u.guest, v = u.car, b = v.body;
    v.teleport(c.x, c.z, c.heading, c.speed);
    b.position.y = b.previousPosition.y = b.interpolatedPosition.y = 0;
    u.d = dist(c, this.game.mapPosition());
    v.sync(0);
  }

  /* ---------- Posti di blocco ---------- */
  /** Nessuna auto in sosta dove vanno vettura e birilli. */
  free(s) {
    const w = this.game.world, [dx, dz] = s.d, hit = (x, z) => { const a = (x - s.x) * dx + (z - s.z) * dz, l = (x - s.x) * -dz + (z - s.z) * dx; return a > -23 && a < 10 && l > 3 && l < 8.5; };
    return !(w.parkedDecor || []).some((q) => hit(q.x, q.z)) && !(w.parkingSpots || []).some((q) => hit(q[0] ?? q.x, q[1] ?? q.z));
  }

  /** Dove sono i posti di blocco in questa fascia oraria: uguali per tutti i giocatori della stanza. */
  schedule() {
    const g = this.game, slot = Math.floor((g.railDay() * 24 + g.hour) / SLOT_HOURS);
    if (slot === this.slot) return;
    this.slot = slot;
    const rnd = prng(hash(`${g.city.id}|${slot}`)), pool = this.sites.slice(), out = [];
    while (pool.length && out.length < POSTS) {
      const site = pool.splice(Math.floor(rnd() * pool.length), 1)[0];
      if (out.every((o) => dist(o.site, site) > APART)) out.push({ site, force: FORCES[(slot + out.length) % 2] });
    }
    this.plan = out;
  }

  /** Monta i posti di blocco vicini (mai davanti ai tuoi occhi) e smonta quelli lontani o finiti. */
  tidy(p) {
    this.schedule();
    const g = this.game, tr = g.traffic;
    this.behind = this.behind.filter((o) => { const d = dist(o.pos, p), bye = d > 150 || (!o.path && !o.fall && d > 45 && tr.hidden(o.pos.x, o.pos.z)); if (bye) o.dispose(); return !bye; });
    for (const [id, c] of this.posts) {
      const q = this.plan.find((o) => o.site.id === id && o.force === c.force), d = dist(c, p);
      if ((this.stop && this.stop.unit === c) || (d < DROP && q && !c.gone) || (c.gone && !c.left)) continue;
      if (d < 330 && (d < 40 || !tr.hidden(c.x, c.z))) continue;
      this.posts.delete(id);
      this.clear(c);
      if (c.gone && q) q.done = true; // è partito all'inseguimento: in questa fascia non torna
    }
    if (g.police.stars) return;
    for (const q of this.plan) {
      if (q.done || this.posts.has(q.site.id)) continue;
      const d = dist(q.site, p);
      if (d > BUILD || (d < BUILD - 45 && (d < 50 || !tr.hidden(q.site.x, q.site.z)))) continue;
      const i = this.spare.findIndex((v) => v.force === q.force), car = i < 0 ? this.makeCar(q.force) : this.spare.splice(i, 1)[0];
      this.unpark(car);
      const c = new Checkpoint(g, q.site, q.force, car, prng(hash(`${g.city.id}|${this.slot}|${q.site.id}`)));
      c.setVisible(this.visible);
      this.posts.set(q.site.id, c);
      return; // uno per volta
    }
  }

  clear(c) {
    if (!c.gone) { this.park(c.car); this.spare.push(c.car); } else if (!c.left) c.car.dispose();
    c.dispose();
  }

  /* ---------- Aggiornamento (prima del passo della fisica) ---------- */
  update(dt) {
    const g = this.game;
    if (dt <= 0) return;
    if (g.interior || g.paradise || g.inferno) {
      if (this.stop && !g.transitioning) { if (g.interior) this.flee('fled'); else this.reset(); } // infilarsi in un edificio o in garage è una fuga
      return;
    }
    this.t += dt;
    this.cool = Math.max(0, this.cool - dt);
    const p = g.mapPosition();
    if ((this.planT -= dt) <= 0) { this.planT = 0.6; this.tidy(p); this.refill(p); }
    for (const c of this.posts.values()) c.update(dt, p);
    for (const u of [...this.units]) this.tickUnit(u, dt, p);
    for (const o of this.behind) o.tick(dt, dist(o.pos, p), o.eyes(p.x, p.z));
    if ((this.scanT -= dt) <= 0) { this.scanT = 0.12; this.scan(p, g.driving); }
    if (this.stop) this.tickStop(dt, p);
    this.check.update(dt);
    this.updateHud();
  }

  /** Dopo la fisica: mesh e lampeggianti di chi non è nel traffico. */
  sync(dt) {
    if (!this.visible) return;
    for (const c of this.posts.values()) if (!c.left) c.car.sync(dt);
    for (const u of this.units) if (!u.guest) u.car.sync(dt);
  }

  tickUnit(u, dt, p) {
    const g = this.game, v = u.car, night = g.lastNight || 0;
    u.d = dist(v.body.position, p);
    if (u.mode === 'roam') {
      const show = u.d < SHOW;
      if (show !== !!v.mesh.parent) { if (show) { g.scene.add(v.mesh); v.mesh.visible = this.visible; } else g.scene.remove(v.mesh); }
      v.sirenOn = night > 0.3;
      v.lightBar.slow = true;
      if (u.d < AWAY) u.awayT = 12 + Math.random() * 25;
      else if ((u.awayT -= dt) <= 0 && g.traffic.respawn(u.guest, p)) this.place(u);
      return;
    }
    v.setLights(night > 0.3 ? 1 : 0, Math.abs(v.speed) < 1);
    if (u.officer) u.officer.tick(dt, dist(u.officer.pos, p), u.officer.eyes(p.x, p.z));
    if (u.mode === 'chase' && u.officer && u.officer.fall) this.launch(u);
    if (u.mode === 'leave') {
      // Controllo finito, tutti a bordo: riparte (sorpassandoti se sei ancora fermo lì davanti)
      v.update(dt, BRAKE);
      if (u.officer || (u.t -= dt) > 0) return;
      u.guest = g.traffic.addGuest(v, 8.6);
      if (!u.guest) { if (u.d > 60) this.deploy(u); return; }
      g.traffic.overtake(u.guest);
      u.mode = 'roam';
      u.met = true;
    }
  }

  /** Una pattuglia passata all'inseguimento viene sostituita dopo un po'. */
  refill(p) {
    if (this.units.length >= this.count || this.game.police.stars) { this.refillT = 45; return; }
    if ((this.refillT -= 0.6) > 0 || this.game.driving && Math.abs(this.game.driving.speed) > 12) return;
    this.enlist();
  }

  /* ---------- Incontri ---------- */
  /** Un biglietto dal sacchetto: true = ti fermano. */
  ticket() {
    const P = this.game.state.patrol;
    if (!P.bag.length) {
      P.bag = Array.from({ length: BAG }, (_, i) => (i ? 0 : 1));
      for (let i = BAG - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [P.bag[i], P.bag[j]] = [P.bag[j], P.bag[i]]; }
    }
    return P.bag.pop() === 1;
  }

  /** Chi ti incrocia: posti di blocco sulla tua strada e pattuglie vicine. */
  scan(p, v) {
    const g = this.game, pol = g.police, wanted = pol.stars > 0, idle = !this.stop && !g.transitioning && !g.action && !g.knockdown;
    const at = { x: p.x, y: v ? v.body.position.y : g.player.feet.y, z: p.z };
    for (const c of this.posts.values()) {
      if (c.gone || c.busy) continue;
      const L = c.locate(p);
      if (wanted) { c.signal = null; if (L.d < CHASE_POST && idle && pol.officerSees(c.officer, at)) c.scramble((car) => this.adopt(car)); continue; }
      if (L.d > 130) c.met = false;
      if (L.d > 78 || !v || L.along > 16) { c.signal = null; if (L.d > 78) c.order = null; }
      if (!v || !idle) continue;
      const lane = Math.abs(L.lat + 4.9) < 8.5 && Math.cos(v.heading - c.heading) > 0.55;
      if (!c.met && lane && L.along > -64 && L.along < -12) {
        c.met = true;
        const free = exempt(v);
        c.order = c.signal = !free && !this.cool && this.ticket() ? 'halt' : 'wave';
        if (c.signal === 'halt') { audio.whistle(0.9); g.toast(c.force === 'carabinieri' ? '🚔 Posto di blocco dei Carabinieri: l\'agente alza la paletta. Accosta a destra e fermati.' : '🚔 Posto di blocco della Polizia: l\'agente alza la paletta. Accosta a destra e fermati.', 4200); } else g.toast('👮 Posto di blocco: l\'agente ti fa segno di proseguire.', 2400);
      }
      if (c.order === 'halt' && lane && L.along > BLOCK_IN) { c.order = null; this.stop = { kind: 'post', unit: c, v, t: 0, limit: HALT_POST, still: 0, fast: 0, state: 'halt' }; return; }
    }
    for (const u of this.units) {
      if (u.mode !== 'roam') continue;
      if (wanted) { if (u.d < CHASE_CAR && idle && pol.canSee(u.car, at)) this.pursue(u); continue; }
      if (u.d > 120) { u.met = false; continue; }
      if (u.met || !v || !idle || exempt(v) || u.d > MEET || !pol.canSee(u.car, at)) continue;
      u.met = true;
      if (!this.cool && this.ticket()) { this.halt(u, v); return; }
    }
  }

  /** La pattuglia esce dal traffico, accende tutto e ti si mette dietro. */
  halt(u, v) {
    const g = this.game;
    g.traffic.removeGuest(u.guest);
    u.guest = null;
    wake(u.car);
    this.unpark(u.car);
    u.car.sirenOn = true;
    u.car.lightBar.slow = false;
    u.mode = 'stop';
    this.stop = { kind: 'patrol', unit: u, v, t: 0, limit: HALT_PATROL, still: 0, fast: 0, state: 'halt' };
    audio.siren(3);
    g.toast(u.force === 'carabinieri' ? '🚔 I Carabinieri ti fanno segno di accostare: fermati a destra.' : '🚔 La Polizia ti fa segno di accostare: fermati a destra.', 4200);
  }

  /* ---------- Fermata ---------- */
  tickStop(dt, p) {
    const s = this.stop, g = this.game, u = s.unit, v = s.v, here = g.driving === v;
    // Un reato mentre ti fermano o ti controllano: niente più documenti, si passa all'inseguimento
    if (g.police.stars && !g.transitioning) { if (u.officer && u.officer.fall) this.flee('hurt'); else this.join(s); return; }
    if (g.transitioning || g.knockdown) return; // dissolvenza o caduta: si aspetta (arresto e ricovero chiamano reset)
    if (!here && g.driving) { this.flee('fled'); return; }
    const pos = here ? v.body.position : g.player.feet, car = u.car, patrol = s.kind === 'patrol';
    const d = patrol ? dist(car.body.position, pos) : dist(u, pos);
    if (patrol && s.state !== 'check') this.follow(u, v, pos, dt);
    else if (patrol) car.update(dt, BRAKE);
    if (s.state === 'check') return; // se ne occupa roadcheck.js
    s.t += dt;
    const speed = Math.abs(v.speed);
    s.still = speed < 0.7 ? s.still + dt : 0;
    s.fast = speed > 19 && d > 28 ? s.fast + dt : Math.max(0, s.fast - dt);
    if (s.state === 'halt') {
      const near = patrol || d < 38;
      if (s.still > 0.5 && near) {
        if (patrol) { s.state = 'pull'; s.pullT = 0; } else this.inspect(s, u.officer, []);
        return;
      }
      if (s.t > s.limit || s.fast > 3.5 || (patrol ? d > 125 : d > 64 || u.locate(pos).along > 40)) this.flee('fled');
      return;
    }
    // Fermo: la pattuglia si ferma dietro e il capopattuglia scende dal lato del marciapiede
    if (speed > 2.5) { s.state = 'halt'; s.t = Math.min(s.t, s.limit - 9); return; }
    s.pullT += dt;
    if ((Math.abs(car.speed) < 0.6 && d < 20) || (s.pullT > 9 && d < 45)) {
      const door = this.door(car);
      u.officer = new RoadOfficer(g, u.force, { ...door, facing: car.heading, vest: false });
      showCrew(car, true, false);
      audio.door();
      this.inspect(s, u.officer, [car]);
    } else if (s.pullT > 26) {
      // Non riesce ad arrivare (strada bloccata): ti lascia andare
      this.stop = null;
      g.toast('👮 La pattuglia ha un\'altra chiamata: puoi ripartire.', 3000);
      u.mode = 'leave';
      u.t = 0.5;
    }
  }

  /** Dietro al tuo mezzo, sempre più piano man mano che si avvicina. */
  follow(u, v, pos, dt) {
    const g = this.game, car = u.car, h = v.heading, back = v.spec.len / 2 + 2.2, at = { x: pos.x, y: pos.y, z: pos.z };
    const d = dist(car.body.position, pos), gap = d - v.spec.len / 2 - car.spec.len / 2 - 4.5, sees = d < 70 && g.police.canSee(car, at);
    pursue(car, dt, { x: pos.x - Math.sin(h) * back, z: pos.z - Math.cos(h) * back }, { game: g, direct: sees, vel: v.body.velocity, top: Math.abs(v.speed) + Math.sqrt(9 * Math.max(0, gap)), stop: 0, skip: v });
  }

  /** Portiera del capopattuglia (destra). */
  door(car) {
    const p = car.body.position, h = car.heading, w = car.spec.wid / 2 + 0.5;
    return { x: p.x - Math.cos(h) * w + Math.sin(h) * 0.3, z: p.z + Math.sin(h) * w + Math.cos(h) * 0.3 };
  }

  inspect(s, officer, cars) {
    s.state = 'check';
    if (s.kind === 'post') { s.unit.busy = true; s.unit.signal = null; cars = [s.unit.car]; }
    if (s.kind === 'patrol') s.unit.car.lightBar.slow = true;
    this.check.begin(s.v, { force: s.unit.force, officer, cars, onEnd: (r) => this.checked(s, r) });
  }

  checked(s, r) {
    if (r === 'hurt' && !this.game.police.stars) this.game.toast('👮 Controllo interrotto: puoi ripartire.', 3000); // l'agente l'ha investito qualcun altro
    else if (r === 'fled' || r === 'hurt') { this.flee(r); return; }
    this.stop = null;
    this.last = s;
    this.cool = COOL;
    if (s.kind === 'post') s.unit.resume(s.v);
    else this.aboard(s.unit, s.v, () => { s.unit.mode = 'leave'; s.unit.t = 1.4; });
  }

  /** L'agente torna in macchina (di corsa se c'è da inseguire). */
  aboard(u, v, done, run = false) {
    const o = u.officer, end = () => {
      if (u.officer !== o) return;
      if (o) o.dispose();
      u.officer = null;
      showCrew(u.car, true, true);
      audio.door();
      done();
    };
    if (!o) { end(); return; }
    o.onUp = () => this.aboard(u, v, done, run); // caduto per strada: ci riprova appena si rialza
    if (!o.fall) o.go(footpath(o.pos, this.door(u.car), v ? [v, u.car] : [u.car]), u.car.heading, end, run);
  }

  /* ---------- Fuga e inseguimento ---------- */
  /** Non ti sei fermato, te ne sei andato durante il controllo ('fled') o hai investito l'agente ('hurt'). */
  flee(how) {
    const s = this.stop, g = this.game, pol = g.police, st = g.state;
    if (!s) return;
    this.stop = null;
    this.check.cancel();
    this.cool = COOL;
    st.patrol.fled++;
    const post = s.kind === 'post', cc = s.unit.force === 'carabinieri', stakes = `Se ti prendono: ${PENALTIES.fleeDays} giorni di prigione e ${formatMoney(PENALTIES.fleeFine)} di multa.`;
    if (how !== 'hurt') {
      pol.report(PENALTIES.checkpointStars, post ? 'Posto di blocco forzato' : 'Alt non rispettato', {
        by: 'police', text: `${cc ? '🚨 Non ti sei fermato: i Carabinieri ti inseguono!' : '🚨 Non ti sei fermato: la Polizia ti insegue!'} ${stakes}`,
      });
    }
    pol.fled = true;
    this.give(s);
  }

  /** Sei ricercato per altro: chi ti stava fermando si unisce all'inseguimento. */
  join(s) {
    this.stop = null;
    this.check.cancel();
    this.cool = COOL;
    this.give(s);
  }

  /** Il posto di blocco o la pattuglia della fermata s parte all'inseguimento. */
  give(s) {
    if (s.kind === 'post') { s.unit.busy = false; s.unit.scramble((car) => this.adopt(car)); } else this.pursue(s.unit);
  }

  /** Una pattuglia (con l'agente a terra che risale di corsa) parte all'inseguimento. */
  pursue(u) {
    const g = this.game;
    if (u.guest) { g.traffic.removeGuest(u.guest); u.guest = null; wake(u.car); this.unpark(u.car); }
    u.mode = 'chase';
    u.car.sirenOn = true;
    u.car.lightBar.slow = false;
    if (u.officer && u.officer.fall) this.launch(u); else this.aboard(u, null, () => this.launch(u), true);
  }

  /** La pattuglia parte. Un collega ancora a terra resta lì: si rialza e aspetta sul marciapiede. */
  launch(u) {
    const o = u.officer;
    this.units = this.units.filter((q) => q !== u);
    if (o) {
      const p = u.car.body.position, h = u.car.heading;
      o.home = { x: p.x - Math.cos(h) * 4.9, z: p.z + Math.sin(h) * 4.9, facing: h + Math.PI / 2 };
      o.onUp = null;
      u.officer = null;
      this.behind.push(o);
      u.car.alone = true;
      showCrew(u.car, true, false);
    }
    this.adopt(u.car);
  }

  adopt(car) {
    if (this.game.disposed) return;
    if (car.isStatic || car.kinematic) wake(car);
    this.game.police.adopt(car);
  }

  /** Prigione, ospedale, partenza: il controllo finisce lì e tutti tornano ai loro posti (a schermo nero). */
  reset() {
    this.stop = null;
    this.check.cancel();
    this.cool = COOL;
    for (const c of this.posts.values()) { if (!c.gone) c.resume(null, true); c.order = null; }
    for (const u of this.units) if (u.mode !== 'roam') this.deploy(u);
    for (const o of this.behind) o.dispose();
    this.behind = [];
    this.updateHud();
  }

  /* ---------- HUD ---------- */
  updateHud() {
    const s = this.stop;
    let text = null, k = null;
    if (s && s.state === 'halt') { text = s.kind === 'post' ? 'Fermati al posto di blocco' : 'Accosta e fermati'; k = 1 - s.t / s.limit; } else if (s && (s.state === 'pull' || this.check.coming)) text = 'Resta a bordo: arriva l\'agente';
    if (text !== this.shown) {
      this.shown = text;
      this.el.box.classList.toggle('hidden', !text);
      this.el.box.classList.toggle('timed', k !== null);
      if (text) this.el.text.textContent = text;
    }
    if (k !== null) this.el.bar.style.width = `${Math.round(clamp(k, 0, 1) * 100)}%`;
  }

  /* ---------- Per gli altri servizi ---------- */
  /** Agenti in strada (investimenti, spari). */
  people() {
    const out = [];
    for (const c of this.posts.values()) for (const o of c.officers) if (o.visible && o.dist < 80) out.push(o);
    for (const u of this.units) if (u.officer && u.officer.visible) out.push(u.officer);
    out.push(...this.behind);
    return out;
  }

  /** Auto dei posti di blocco (colpibili dai proiettili; quelle nel traffico: TrafficManager.meshes). */
  cars() {
    const out = [];
    for (const c of this.posts.values()) if (!c.left) out.push(c.car);
    for (const u of this.units) if (!u.guest) out.push(u.car);
    return out;
  }

  /** Ostacoli per il traffico: la pattuglia ferma dietro di te. */
  obstacles() {
    const out = [];
    for (const u of this.units) if (!u.guest) out.push(u.car);
    return out;
  }

  /** Agenti sulla carreggiata mentre lavorano (il traffico si ferma dietro). */
  onRoad(add) {
    for (const u of this.units) if (u.officer) add(u.officer);
    for (const o of this.behind) add(o);
    for (const c of this.posts.values()) if (c.busy) add(c.officer);
  }

  drawFar(folk) {
    if (!this.visible) return;
    for (const c of this.posts.values()) for (const o of c.officers) o.drawFar(folk);
    for (const u of this.units) if (u.officer) u.officer.drawFar(folk);
    for (const o of this.behind) o.drawFar(folk);
  }

  /** Un agente o una pattuglia vede quel punto? (witness.js) */
  sees(at) {
    const pol = this.game.police;
    for (const u of this.units) if (u.d < 90 && pol.canSee(u.car, at)) return true;
    for (const c of this.posts.values()) if (!c.gone) for (const o of c.officers) if (!o.fall && dist(o.pos, at) < 60 && pol.officerSees(o, at)) return true;
    return false;
  }

  /** Punto sulla minimappa: la pattuglia che ti sta fermando. */
  dots() {
    const s = this.stop;
    if (!s) return [];
    const p = s.kind === 'patrol' ? s.unit.car.body.position : s.unit;
    return [{ x: p.x, z: p.z }];
  }

  setVisible(v) {
    this.visible = v;
    for (const c of this.posts.values()) c.setVisible(v);
    for (const u of this.units) { u.car.mesh.visible = v; if (u.officer) u.officer.setVisible(v); }
    for (const o of this.behind) o.setVisible(v);
    if (!v) { this.shown = null; this.el.box.classList.add('hidden'); }
  }

  dispose() {
    this.check.cancel();
    for (const c of this.posts.values()) { if (!c.left) c.car.dispose(); c.dispose(); }
    for (const u of this.units) { if (u.officer) u.officer.dispose(); u.car.dispose(); }
    for (const o of this.behind) o.dispose();
    for (const v of this.spare) v.dispose();
    this.posts.clear();
    this.units = [];
    this.behind = [];
    this.spare = [];
    this.el.box.classList.add('hidden');
  }
}
