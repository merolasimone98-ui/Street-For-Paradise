// Scena del volo di linea (flights.js la fa partire salendo a bordo): valigia nella cappelliera, benvenuto dell'assistente,
// corsa sulla pista vista dal finestrino, decollo ripreso da terra, salita tra le nuvole, crociera con il servizio di bordo
// e il sole che gira, discesa, atterraggio con il fumo delle gomme, frenata e arrivo. Tutto dipende solo dal tempo `t`:
// ogni inquadratura ha la sua durata e la sua funzione di volo (posizione, quota, assetto, flap, carrello, spinta).
// Cabina e aereo sono in aircabin.js, il mondo fuori in airview.js.
import * as THREE from 'three';
import { SceneBase } from './sportscenes.js';
import { makeHeldItem } from './characters.js';
import { AirView } from './airview.js';
import { CROWD } from './crowd.js';
import { graphicsOf } from './graphics-quality.js';
import { loadSettings } from './settings.js';
import { CITY_STYLE } from './landmarks.js';
import { audio } from './audio.js';
import { fadeTo } from './ui.js';
import { tr } from './i18n.js';
import { clockOf } from './railway.js';
import { AIRLINES, airportCode } from './airportdata.js';
import { cityName, classLabel, fmtDur, speak } from './journey.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x, a, b) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, k) => a + (b - a) * k;

/** Regia: inquadratura e durata in secondi. */
const SHOTS = [
  ['board', 6.8], ['roll', 6], ['takeoff', 7.6], ['climb', 7.4], ['above', 6], ['service', 6.2], ['meal', 4.6], ['cruise', 7],
  ['descent', 7.4], ['final', 8.4], ['brake', 6], ['arrive', 4.4],
];
const START = {};
let END = 0;
for (const [n, d] of SHOTS) { START[n] = END; END += d; }
/** Inquadrature da fuori e inquadrature con l'occhio al finestrino (la testa del giocatore non si disegna). */
const OUTSIDE = new Set(['takeoff', 'above', 'final']);
const CLOSE = new Set(['roll', 'climb', 'cruise', 'descent', 'brake']);

const ACC = 6.6; // accelerazione sulla pista (m/s², un po' più svelta del vero)
const FAR = 400000; // metri percorsi all'inizio della pista d'arrivo
const TD = 4.6, VTD = 70; // tocco: secondi dall'inizio di 'final', velocità

/** Stato del volo a u secondi dall'inizio dell'inquadratura (durata d). p = parte del viaggio già fatta. */
const FLY = {
  board: () => ({ s: 0, alt: 0, kmh: 0, flaps: 0.6, gear: 1, thrust: 0.2, z0: 0, p: 0 }),
  roll: (u) => ({ s: 0.5 * ACC * u * u, alt: 0, kmh: ACC * u * 3.6, flaps: 0.6, gear: 1, thrust: 0.3 + 0.7 * smooth(u, 0, 1.6), z0: 0, p: 0.004, bump: u / 6 }),
  takeoff: (u) => {
    const v0 = ACC * 6, e = Math.max(0, u - 5.1);
    return { s: 18 * ACC + v0 * u + 0.5 * ACC * u * u, alt: 2.6 * e * e, kmh: (v0 + ACC * u) * 3.6, pitch: 0.21 * smooth(u, 4.1, 6.4), flaps: 0.6, gear: 1 - smooth(u, 6.7, 8.4), thrust: 1, z0: 0, p: 0.007 };
  },
  climb: (u, d) => {
    const k = u / d;
    return { s: 1700 + 150 * u + 14 * u * u, alt: 150 + 2750 * k ** 1.4, kmh: 330 + 170 * k, pitch: 0.2 - 0.06 * k, bank: 0.34 * smooth(k, 0.05, 0.3) * (1 - smooth(k, 0.5, 0.78)), flaps: 0.6 * (1 - smooth(k, 0.25, 0.6)), gear: 0, thrust: 0.92, z0: 0, p: mix(0.012, 0.035, k), bump: 0.12 + 0.3 * smooth(k, 0.45, 0.6) * (1 - smooth(k, 0.8, 0.95)) };
  },
  above: (u, d) => ({ s: 24000 + 640 * u, alt: 4300 + 90 * u, kmh: 640 + 12 * u, pitch: 0.075, bank: 0.05 * Math.sin(u * 0.7), flaps: 0, gear: 0, thrust: 0.8, z0: null, p: 0.06 + 0.02 * (u / d) }),
  service: (u, d) => ({ s: 60000 + 2100 * u, alt: 11000, kmh: 842 + Math.sin(u) * 5, bank: 0.02 * Math.sin(u * 0.5), flaps: 0, gear: 0, thrust: 0.62, z0: null, p: mix(0.12, 0.26, u / d), bump: 0.05 }),
  meal: (u, d) => ({ s: 76000 + 2100 * u, alt: 11000, kmh: 846 + Math.sin(u) * 5, bank: 0.02 * Math.sin(u * 0.5), flaps: 0, gear: 0, thrust: 0.62, z0: null, p: mix(0.26, 0.4, u / d), bump: 0.05 }),
  cruise: (u, d) => ({ s: 90000 + 3300 * u, alt: 11000, kmh: 851 + Math.sin(u) * 5, bank: 0.03 * Math.sin(u * 0.6), flaps: 0, gear: 0, thrust: 0.62, z0: null, p: mix(0.4, 0.88, u / d), bump: 0.05 }),
  descent: (u, d) => {
    const k = u / d;
    return { s: FAR - 9000 + 520 * u, alt: 420 + 2500 * (1 - k) ** 1.5, kmh: 520 - 210 * k, pitch: -0.05 + 0.06 * k, bank: 0.3 * smooth(k, 0.3, 0.5) * (1 - smooth(k, 0.68, 0.9)), flaps: 0.25 + 0.6 * smooth(k, 0.35, 0.85), gear: smooth(k, 0.66, 0.92), thrust: 0.4, z0: FAR, arrive: true, p: mix(0.94, 0.975, k), bump: 0.1 + 0.3 * smooth(k, 0.1, 0.25) * (1 - smooth(k, 0.45, 0.6)) };
  },
  final: (u) => {
    const w = TD - u, air = w > 0, e = Math.max(0, -w);
    return {
      s: FAR + 210 + (air ? -VTD * w : VTD * e - 2.6 * e * e), alt: air ? (3.7 * w * w) / (w + 0.8) : 0, kmh: (air ? VTD : VTD - 5.2 * e) * 3.6,
      pitch: air ? 0.055 + 0.03 * (1 - smooth(w, 0, 1.4)) : 0.085 * (1 - smooth(e, 0.1, 1.5)), bank: air ? 0.018 * Math.sin(u * 1.9) : 0, flaps: 1, gear: 1, thrust: air ? 0.35 : 0.1 + 0.6 * smooth(e, 0.8, 1.6), z0: FAR, arrive: true, p: 0.985, touch: e,
    };
  },
  brake: (u) => ({ s: FAR + 560 + 48 * u - 2.9 * u * u, alt: 0, kmh: Math.max(20, (48 - 5.8 * u) * 3.6), pitch: -0.008 * (1 - smooth(u, 3, 5.5)), flaps: 1, gear: 1, thrust: 0.75 * (1 - smooth(u, 1.5, 4)), z0: FAR, arrive: true, p: 0.99, bump: 0.9 * (1 - u / 7) }),
  arrive: () => ({ s: FAR + 760, alt: 0, kmh: 0, flaps: 0.4, gear: 1, thrust: 0.12, z0: FAR, arrive: true, p: 1 }),
};

export class FlightScene extends SceneBase {
  /** trip = { from, to, cls, airline (codice), number, gate, seat, dep, hours, flight }; service = FlightService. */
  constructor(game, interior, trip, service) {
    super(game, interior);
    this.trip = trip;
    this.service = service;
    this.C = interior.cabin;
    this.al = AIRLINES.find((a) => a.code === trip.airline) || AIRLINES[0];
    this.h0 = (((trip.dep % 1440) + 1440) % 1440) / 60;
    this.fired = new Set();
    this.shot = null;
    this.hudT = this.mapT = 0;
    this.sayT = 0;
    this.trayK = 0;
    this.shake = 0;
    this.jumping = false;
    this.F = FLY.board(0, 1);
    this._up = new THREE.Vector3(0, 1, 0);
    this._a = new THREE.Vector3();
    this._b = new THREE.Vector3();
    const st = (id) => CITY_STYLE[id] || {};
    this.V = new AirView(interior.group, { seed: trip.slot || 1, sea: !!(st(trip.from).sea || st(trip.to).sea), fog: game.scene.fog, quality: graphicsOf(loadSettings()) });
    this.V.addMonument(trip.to);
    // Assistente di volo in divisa della compagnia, con il carrello
    const main = parseInt(this.al.main.slice(1), 16), dark = new THREE.Color(main).multiplyScalar(0.55).getHex();
    this.att = this.person({ shirt: main, pants: dark, sex: 'f', sleeves: 'long' }, 0, this.C.myZ - 3.2, 0);
    // Il giocatore: con la valigia prima la sistema nella cappelliera, poi si siede
    this.lug = null;
    this.bag = null;
    const p = game.player;
    p.setPhysicsEnabled(false);
    p.aiming = false;
    p.phone = false;
    p.setHeld(null); // carta d'imbarco e telefono in tasca durante il volo
    game.rig.firstPerson = false;
    if (p.luggage) {
      this.bag = this.makeBag();
      this.lug = { stage: 'stow', t0: 0, up: false, moved: false };
      this.C.binSet(1);
      this.standInAisle();
    } else this.sit();
    this.buildHud();
    this.step(0);
  }

  once(key, cond, fn) {
    if (!cond || this.fired.has(key)) return;
    this.fired.add(key);
    fn();
  }

  hourAt(p) { return (this.h0 + p * this.trip.hours) % 24; }

  /* ---------- Giocatore e valigia ---------- */
  sit() {
    const p = this.game.player, s = this.C.seat, at = this.W(s.x, 0, s.z);
    at.y = this.C.seatY + 0.02 - p.mesh.userData.hipHeight;
    p.setPose('sit', at, Math.PI);
  }

  standInAisle() { this.game.player.setPose('stand', this.W(0.14, 0, this.C.myZ), Math.PI / 2); }

  /** Valigia del giocatore coricata nella cappelliera sopra il suo posto (nascosta finché non la ripone). */
  makeBag() {
    const bag = makeHeldItem('suitcase'), h = new THREE.Group(), at = this.C.binAt;
    bag.rotation.z = -Math.PI / 2;
    h.add(bag);
    h.rotation.y = Math.PI / 2;
    h.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(h);
    h.position.set(at.x - (box.min.x + box.max.x) / 2, at.y - box.min.y, at.z + 0.12 - (box.min.z + box.max.z) / 2);
    h.visible = false;
    this.C.group.add(h);
    return h;
  }

  updateLuggage() {
    const L = this.lug;
    if (!L || L.stage === 'seated' || L.stage === 'done') return;
    const p = this.game.player, e = this.t - L.t0;
    if (L.stage === 'stow') {
      if (e > 0.5 && !L.up) { L.up = true; p.poseState = 'stow'; }
      if (e > 1.5 && !L.moved) { L.moved = true; p.setLuggage(false); this.bag.visible = true; audio.luggage(); }
      if (e > 2.0 && L.up && L.moved) { p.poseState = null; }
      this.C.binSet(1 - smooth(e, 2.5, 3.2));
      if (e > 3.2 && !L.shut) { L.shut = true; audio.luggage(); }
      if (e > 3.9) { L.stage = 'seated'; this.sit(); }
    } else if (L.stage === 'retrieve') {
      this.C.binSet(smooth(e, 0.1, 0.7));
      if (e > 0.6 && !L.up) { L.up = true; p.poseState = 'stow'; }
      if (e > 1.4 && !L.moved) { L.moved = true; this.bag.visible = false; p.setLuggage(true); audio.luggage(); }
      if (e > 1.9) { p.poseState = null; L.stage = 'done'; }
    }
  }

  /** Arrivo: ci si alza e si riprende la valigia. */
  getUp() {
    if (this.lug) Object.assign(this.lug, { stage: 'retrieve', t0: this.t, up: false, moved: false });
    this.standInAisle();
  }

  /* ---------- Assistente di volo ---------- */
  updateAttendant(name, u) {
    const a = this.att, C = this.C, z = C.myZ;
    a.p.visible = !this.out && (name === 'board' || name === 'service' || name === 'meal' || name === 'arrive');
    C.cart.visible = name === 'service' || name === 'meal';
    if (!a.p.visible) return;
    if (name === 'service' || name === 'meal') {
      const stop = z - 0.75, from = z - 4.6, v = 0.95, w = name === 'meal' ? 99 : u, at = Math.min(stop, from + v * w), walk = at < stop;
      C.cart.position.set(0, 0, at);
      a.p.position.copy(this.W(0, 0, at - 0.74));
      a.speed = walk ? v : 0;
      a.state = walk || (name === 'meal' && u > 2.4) ? 'auto' : 'give';
      const ry = walk ? 0 : 1.05;
      a.p.rotation.y += (ry - a.p.rotation.y) * 0.12;
    } else {
      a.p.position.copy(this.W(0, 0, z - 3.2));
      a.p.rotation.y = 0;
      a.speed = 0;
      a.state = 'auto';
    }
  }

  /* ---------- Inquadrature ---------- */
  cut(name) {
    const g = this.game, C = this.C, V = this.V, out = OUTSIDE.has(name);
    this.shot = name;
    this.out = out;
    this.close = CLOSE.has(name);
    this.service.closeup = this.close;
    C.outside(out);
    V.inside(!out);
    V.setShadowRange(out ? 26 : 11);
    g.player.mesh.visible = !out;
    // Riflessi del cielo vero sulla fusoliera; in cabina torna l'ambiente d'interno
    const dc = g.dayCycle;
    dc.envOverride = out && dc.pmrem ? V.environment(dc.pmrem) : null;
    const z = C.myZ, x = C.seat.x;
    const shots = {
      board: this.lug ? [[-0.2, 1.6, z + 2.0], [-0.24, 1.58, z + 1.75], [0.7, 1.36, z - 0.15], [0.7, 1.36, z - 0.15], 56] : [[0, 1.66, z + 3.6], [0, 1.62, z + 2.7], [0, 1.18, z - 6], [0, 1.18, z - 6], 58],
      roll: [[x + 0.02, 1.14, z - 0.14], [x + 0.06, 1.13, z - 0.17], [x + 1.0, 1.0, z - 0.5], [x + 1.0, 1.0, z - 0.54], 56],
      climb: [[x + 0.04, 1.15, z - 0.15], [x + 0.08, 1.13, z - 0.19], [x + 1.0, 0.9, z - 0.46], [x + 1.0, 0.98, z - 0.56], 56],
      service: [[-0.33, 1.52, z + 1.5], [-0.33, 1.5, z + 1.25], [0.2, 1.06, z - 2], [0.24, 1.06, z - 2], 56],
      meal: [[x - 1.06, 1.44, z - 0.27], [x - 0.98, 1.41, z - 0.31], [x + 0.05, 0.96, z - 0.42], [x + 0.05, 0.95, z - 0.42], 46],
      cruise: [[x - 0.1, 1.2, z + 0.06], [x - 0.07, 1.19, z + 0.02], [x + 0.18, 0.95, z - 0.6], [x + 0.36, 0.94, z - 0.6], 62],
      descent: [[x + 0.08, 1.14, z - 0.18], [x + 0.03, 1.14, z - 0.15], [x + 1.0, 0.9, z - 0.54], [x + 1.0, 0.97, z - 0.48], 56],
      brake: [[x + 0.06, 1.13, z - 0.17], [x + 0.02, 1.14, z - 0.14], [x + 1.0, 1.0, z - 0.54], [x + 1.0, 1.0, z - 0.5], 56],
      arrive: [[-0.26, 1.62, z - 2.0], [-0.24, 1.6, z - 1.8], [0.42, 1.16, z + 0.3], [0.42, 1.16, z + 0.3], 54],
    };
    this.cam = shots[name] || null;
    this.camInit = false;
  }

  /** Posizione della camera all'istante t (richiamata anche dal gioco a ogni fotogramma). */
  applyCamera(dt, cam) {
    const O = this.game.cameraOverride;
    if (this.out) {
      const V = this.V, F = this.F, G = V.group, a = this._a, b = this._b;
      let fov = 40;
      if (this.shot === 'above') {
        const k = this.u / this.d, ang = mix(2.5, 3.65, k), r = 47 - 7 * k;
        a.set(Math.sin(ang) * r, 9 + 5 * Math.sin(k * 2.4), Math.cos(ang) * r);
        b.set(0, 3.6, -1);
        fov = 42;
      } else {
        // Camera a terra accanto alla pista: segue l'aereo col teleobiettivo e lo guarda passare
        const at = this.shot === 'takeoff' ? [-46, 2.1, -478] : [-44, 1.9, -292];
        a.set(at[0], at[1] - F.alt, at[2] + F.s - (F.z0 || 0));
        b.set(0, 3.4, 0);
        fov = Math.max(11, Math.min(46, THREE.MathUtils.radToDeg(2 * Math.atan(17 / a.distanceTo(b)))));
      }
      cam.up.set(0, 1, 0).transformDirection(G.matrixWorld);
      cam.position.copy(a.applyMatrix4(G.matrixWorld));
      cam.lookAt(b.applyMatrix4(G.matrixWorld));
      if (O) O.fov = fov;
      return;
    }
    if (!this.cam) return;
    const [p0, p1, l0, l1, fov] = this.cam, k = smooth(this.u, 0, this.d), q = (m, n, i) => m[i] + (n[i] - m[i]) * k;
    const pos = this.W(q(p0, p1, 0), q(p0, p1, 1), q(p0, p1, 2)), look = this.W(q(l0, l1, 0), q(l0, l1, 1), q(l0, l1, 2));
    // Vibrazioni: la pista sotto le ruote, l'aria nelle nuvole, il fremito dei motori
    const s = 0.0005 + 0.006 * this.shake, t = this.t;
    pos.y += (Math.sin(t * 41) * 0.5 + Math.sin(t * 27.3 + 1) * 0.35 + Math.sin(t * 63) * 0.2) * s;
    pos.x += Math.sin(t * 33.7) * s * 0.35;
    cam.up.set(0, 1, 0);
    cam.position.copy(pos);
    cam.lookAt(look);
    cam.rotateZ(Math.sin(t * 0.9) * 0.0035);
    if (O) O.fov = fov;
  }

  /* ---------- [E]: salta alla fine del volo ---------- */
  onKey(e) {
    if (e.code !== 'KeyE' || e.repeat || this.done) return;
    e.preventDefault();
    this.skip();
  }

  async skip() {
    if (this.jumping || this.done) return;
    if (this.t >= START.arrive) { if (!this.lug || this.lug.stage === 'done') this.finish('arrived'); return; }
    this.jumping = true;
    await fadeTo(1, 0.3, '#000');
    if (this.done || this.gone) return;
    if (this.lug && this.lug.stage === 'stow') { this.game.player.poseState = null; this.game.player.setLuggage(false); this.bag.visible = true; this.lug.stage = 'seated'; this.C.binSet(0); this.sit(); }
    this.t = START.arrive;
    for (const k of ['welcome', 'ready', 'ding', 'service', 'descent', 'gear', 'touch']) this.fired.add(k);
    this.step(0);
    await fadeTo(0, 0.35);
    this.jumping = false;
  }

  /* ---------- Voce e sottotitoli ---------- */
  say(who, text, female = false) {
    const line = tr(text);
    if (this.sayEl) {
      this.sayEl.innerHTML = `<b>${esc(tr(who))}</b> «${esc(line)}»`;
      this.sayEl.classList.add('on');
    }
    this.sayT = Math.max(3.4, line.length * 0.068);
    speak(line, female);
  }

  /* ---------- HUD del viaggio ---------- */
  buildHud() {
    const T = this.trip, al = this.al;
    const el = this.hud(`
      <div class="jr-card">
        <div class="jr-top"><span class="jr-badge" data-notr style="background:${al.main};color:${al.accent}">${esc(T.number)}</span><b data-notr>${esc(al.name)}</b></div>
        <div class="jr-route" data-notr><span>${esc(tr(cityName(T.from)))} (${airportCode(T.from)})</span><i>✈</i><span>${esc(tr(cityName(T.to)))} (${airportCode(T.to)})</span></div>
        <div class="jr-bar"><i></i></div>
        <div class="jr-stats four">
          <span><small>Quota</small><b class="jr-alt" data-notr>0 m</b></span>
          <span><small>Velocità</small><b class="jr-speed" data-notr>0 km/h</b></span>
          <span><small>Ora</small><b class="jr-clock" data-notr>--:--</b></span>
          <span><small>Arrivo</small><b class="jr-eta" data-notr>--:--</b></span>
        </div>
        <div class="jr-seat" data-notr>${esc(`${tr(classLabel(T.cls, 'air'))} · ${tr('Posto')} ${T.seat}`)}</div>
      </div>
      <div class="jr-say" data-notr></div>
      <button type="button" class="jr-hint jr-skip"><span class="kb-only"><kbd>E</kbd> </span><span>Salta il volo</span></button>`, 'journey-hud');
    const q = (c) => el.querySelector(c);
    this.el = { fill: q('.jr-bar i'), alt: q('.jr-alt'), speed: q('.jr-speed'), clock: q('.jr-clock'), eta: q('.jr-eta') };
    this.sayEl = q('.jr-say');
    q('.jr-skip').addEventListener('click', () => this.skip());
  }

  info() {
    const T = this.trip, F = this.F, arr = T.dep + T.hours * 60, days = Math.floor(arr / 1440) - Math.floor(T.dep / 1440);
    const alt = F.alt < 1000 ? Math.round(F.alt / 10) * 10 : Math.round(F.alt / 50) * 50;
    return {
      alt: `${String(alt).replace(/\B(?=(\d{3})+$)/g, ' ')} m`, kmh: `${Math.round(F.kmh)} km/h`,
      clock: clockOf(T.dep + F.p * T.hours * 60), eta: `${clockOf(arr)}${days > 0 ? ` (+${days})` : ''}`,
    };
  }

  /* ---------- Un istante del volo ---------- */
  step(dt) {
    const g = this.game, C = this.C, V = this.V, T = this.trip, t = this.t;
    let i = SHOTS.length - 1;
    while (i > 0 && t < START[SHOTS[i][0]]) i--;
    const [name, d] = SHOTS[i], u = Math.min(d, t - START[name]);
    this.u = u;
    this.d = d;
    const F = this.F = FLY[name](u, d);
    this.shake = F.bump || 0;
    // Mondo e aereo
    V.set({ s: F.s, alt: F.alt, pitch: F.pitch || 0, bank: F.bank || 0, z0: F.z0, arrive: !!F.arrive });
    const { night } = V.setTime(this.hourAt(F.p));
    if (name === 'final') V.touch(F.touch > 0 ? F.touch : -1, F.kmh / 3.6 * 0.72);
    else if (V.puffs) V.touch(-1, 0);
    V.group.updateMatrixWorld(true);
    if (name !== this.shot) this.cut(name);
    Object.assign(C.state, { flaps: F.flaps, gear: F.gear, thrust: F.thrust, lights: F.alt < 3000, strobe: true });
    C.ext.apply(C.state, this.al, t, dt, night);
    // Luce di bordo: piena di giorno, calda al tramonto, abbassata di notte e nelle fasi di decollo e atterraggio
    const low = name === 'roll' || name === 'climb' || name === 'descent' || name === 'brake', dusk = clamp01(1 - Math.abs(night - 0.5) * 2.6);
    if (this.out) C.mood(0xe9f1ff, 0);
    else C.mood(night > 0.7 && !low && name !== 'board' && name !== 'arrive' ? 0x86a4ff : dusk > 0.3 ? 0xffd9b0 : 0xe9f1ff, mix(0.95, low ? 0.16 : name === 'board' || name === 'arrive' ? 0.75 : 0.3, night));
    C.belt(name !== 'service' && name !== 'meal' && name !== 'cruise');
    C.crowd(t);
    CROWD.uFill.value = 0;
    this.updateAttendant(name, u);
    this.updateLuggage();
    // Tavolino con succo e biscotto
    const open = name === 'meal' || name === 'cruise';
    this.trayK += ((open ? 1 : 0) - this.trayK) * Math.min(1, dt * 5);
    if (name === 'descent' || this.out) this.trayK = 0;
    C.traySet(this.trayK);
    C.served.visible = open && (name === 'cruise' || u > 1.1);
    // Voci e segnali
    this.once('welcome', t > 1.2, () => {
      audio.cabinDing();
      this.say('Assistente di volo', `Benvenuti a bordo del volo ${T.number} per ${tr(cityName(T.to))}. Durata del volo: ${fmtDur(T.flight)}. Allacciate le cinture di sicurezza.`, true);
    });
    this.once('ready', name === 'roll', () => { audio.cabinDing(); });
    this.once('service', name === 'service', () => { audio.cabinDing(); });
    this.once('drink', name === 'meal' && u > 1, () => { audio.drink(); });
    this.once('descent', name === 'descent', () => {
      audio.cabinDing();
      this.say('Comandante', `Abbiamo iniziato la discesa verso ${tr(cityName(T.to))}. Allacciate le cinture di sicurezza.`);
    });
    this.once('gear', name === 'descent' && F.gear > 0.05, () => audio.trainDoors());
    this.once('touch', name === 'final' && F.touch > 0, () => audio.touchdown());
    this.once('arrive', name === 'arrive', () => {
      this.getUp();
      audio.cabinDing();
      this.say('Assistente di volo', `Benvenuti a ${tr(cityName(T.to))}. Grazie per aver volato con noi e buona permanenza!`, true);
    });
    this.once('end', t >= END, () => this.finish('arrived'));
    // Rumori: dentro il soffio della cabina, fuori i motori che si avvicinano e passano
    if (dt > 0) {
      if (this.out) {
        const near = name === 'above' ? 0.5 : clamp01(60 / Math.max(30, this._a.set(-46, 0, (name === 'takeoff' ? -478 : -292) + F.s - (F.z0 || 0)).length()));
        audio.planeCabin(0);
        audio.jetNoise(name === 'above' ? 0.32 : 0.15 + 0.85 * near, F.thrust);
      } else {
        audio.jetNoise(0, 0);
        audio.planeCabin(0.16 + 0.34 * F.thrust + 0.22 * clamp01(F.kmh / 800) + 0.22 * (F.bump || 0));
      }
    }
  }

  update(dt) {
    if (this.done || this.jumping) return;
    super.update(dt);
    this.step(dt);
    if (this.sayT > 0) {
      this.sayT -= dt;
      if (this.sayT <= 0 && this.sayEl) this.sayEl.classList.remove('on');
    }
    this.hudT -= dt;
    if (this.hudT <= 0 && this.el) {
      this.hudT = 0.2;
      const I = this.info(), E = this.el;
      E.fill.style.width = `${(this.F.p * 100).toFixed(1)}%`;
      E.alt.textContent = I.alt;
      E.speed.textContent = I.kmh;
      E.clock.textContent = I.clock;
      E.eta.textContent = I.eta;
    }
    this.mapT -= dt;
    if (this.mapT <= 0) {
      this.mapT = 0.6;
      const I = this.info();
      this.C.drawMap({ p: this.F.p, cells: [[tr('Quota'), I.alt], [tr('Velocità'), I.kmh], [tr('Arrivo'), I.eta]] });
    }
  }

  dispose() {
    this.gone = true;
    const g = this.game, p = g.player;
    p.poseState = null;
    p.mesh.visible = true;
    p.setLuggage(g.state.has('valigia'));
    this.service.closeup = false;
    g.dayCycle.envOverride = null;
    g.camera.up.set(0, 1, 0);
    audio.planeCabin(0);
    audio.jetNoise(0, 0);
    try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch (e) { /* nessuna voce */ }
    super.dispose();
    this.V.dispose();
    this.C.dispose();
  }
}
