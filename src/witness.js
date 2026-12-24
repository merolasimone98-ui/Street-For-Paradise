// Testimoni dei reati. L'Aura si perde sempre (la toglie chi chiama crime()), ma la polizia arriva solo se qualcuno
// ti vede. Passanti e automobilisti vicini ti notano se guardano dalla tua parte (cono visivo) e nessun palazzo è in
// mezzo (raycast sui corpi statici); di notte si vede meno lontano. Un rumore forte (spari, antifurto, motosega) fa
// girare chi è nel raggio del rumore. Il testimone più vicino si ferma, prende il telefono e chiama il 112: dopo
// qualche secondo la polizia arriva sul luogo del reato. Se il testimone finisce a terra prima di finire la chiamata,
// chiama un altro testimone (se c'è) o lui stesso quando si rialza; la vittima di uno sparo o di un investimento
// chiama appena si rialza (chi hai investito non chiama se ti fermi a soccorrerlo: forgive).
// Una volante o un agente che ti vede fa scattare subito le stelle. Nell'HUD: «Un testimone chiama la polizia» con
// la barra della chiamata, oppure «Nessun testimone».
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { GROUPS } from './playerstate.js';
import { makeHeldItem, mountHeld } from './characters.js';
import { disposeObject3D, $ } from './ui.js';

const RANGE_DAY = 55; // un passante ti nota fino a questa distanza di giorno
const RANGE_NIGHT = 30; // di notte (dalle 20:30 alle 6) si vede meno lontano
const FOV_FOOT = THREE.MathUtils.degToRad(75); // metà del cono visivo dei passanti
const FOV_DRIVER = THREE.MathUtils.degToRad(60); // metà del cono degli automobilisti
const ALWAYS = 7; // così vicino ti nota anche di lato o alle spalle
const CALL_FOOT = [3.5, 5]; // secondi al telefono prima che la chiamata arrivi
const CALL_DRIVER = [5, 7]; // vivavoce in auto
const TOAST_DELAY = 1.3; // l'avviso del testimone arriva dopo quello del reato (non lo copre)
const CLEAR_SHOW = 2.6; // «Nessun testimone» resta a schermo per poco

function wrap(a) {
  a %= Math.PI * 2;
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class WitnessService {
  constructor(game) {
    this.game = game;
    this.call = null; // { kind: 'npc' | 'car', who, t, total, stars, reason, pos, phone }
    this.victim = null; // { npc, stars, reason, pos, t }: chiama quando si rialza (t = entro quanti secondi, se sei al chiuso)
    this.clearT = 0;
    this.toastT = 0;
    this.toastText = '';
    this.ray = new CANNON.RaycastResult();
    this._from = new CANNON.Vec3();
    this._to = new CANNON.Vec3();
    this.el = { box: $('hud-witness'), text: $('hud-witness-t'), bar: $('hud-witness-bar') };
    this.shown = null;
  }

  /** Una chiamata al 112 è in corso (o la vittima aspetta di rialzarsi per farla). */
  get pending() {
    return !!(this.call || this.victim);
  }

  /**
   * Reato commesso (di norma dove sei). stars e reason come police.report; noise = raggio del rumore in metri
   * (0 = reato silenzioso); victim = la persona colpita (ti ha visto: chiama quando si rialza).
   * Ritorna 'police' (ti ha visto la polizia), 'call' (un testimone chiama) o 'none' (nessuno ti ha visto).
   */
  crime(stars, reason, { pos = null, noise = 0, victim = null } = {}) {
    const g = this.game;
    if (g.interior || g.paradise) return 'none';
    const f = g.player.feet;
    const at = pos ? { x: pos.x, y: pos.y ?? f.y, z: pos.z } : { x: f.x, y: f.y, z: f.z };
    if (this.policeSees(at)) {
      this.panic(at, noise);
      g.police.report(stars, reason, { pos: at, by: 'police' });
      return 'police';
    }
    // Chiamata già in corso: il testimone racconta anche questo (vale il reato più grave)
    if (this.call) {
      if (stars >= this.call.stars) { this.call.stars = stars; this.call.reason = reason; }
      this.call.pos = at;
      this.panic(at, noise);
      return 'call';
    }
    const w = this.findWitness(at, noise, victim ? [victim] : []);
    if (w) {
      this.startCall(w, stars, reason, at);
      this.panic(at, noise);
      return 'call';
    }
    // Senzatetto, spacciatori e fedeli della processione non chiamano: solo i passanti
    if (victim && victim.downT > 0 && this.around(victim)) {
      if (!this.victim || stars >= this.victim.stars) this.victim = { npc: victim, stars, reason, pos: at, t: victim.downT + CALL_FOOT[1] };
      this.panic(at, noise);
      return 'call';
    }
    this.panic(at, noise);
    this.clearT = CLEAR_SHOW;
    return 'none';
  }

  /** Chi può telefonare: i passanti e chi è venuto a comprare un tuo veicolo (buyers.js). */
  around(n) { const g = this.game; return !!g.npcs && (g.npcs.pedestrians.includes(n) || (!!g.market && g.market.people().includes(n))); }

  /** Ti sei fermato a soccorrere chi hai investito: non chiama più la polizia. Ritorna true se stava per farlo. */
  forgive(npc) {
    if (!this.victim || this.victim.npc !== npc) return false;
    this.victim = null;
    return true;
  }

  /** Chi sente il rumore scappa (chi sta telefonando resta fermo al telefono). */
  panic(at, noise) {
    if (noise > 0 && this.game.npcs) this.game.npcs.panic(at.x, at.z, noise);
  }

  /** Una volante o un agente a piedi ti vede adesso? */
  policeSees(at) {
    const pol = this.game.police;
    if (!pol) return false;
    for (const c of pol.cars) if (!c.leaving && pol.canSee(c, at)) return true;
    for (const o of pol.officers) {
      if (o.state === 'return' || Math.hypot(o.pos.x - at.x, o.pos.z - at.z) > 60) continue;
      if (pol.officerSees(o, at)) return true;
    }
    return !!this.game.patrols && this.game.patrols.sees(at); // pattuglie di passaggio e posti di blocco
  }

  /** Testimone più vicino che ti vede: passanti (non a terra) e automobilisti del traffico. */
  findWitness(at, noise, exclude = []) {
    const g = this.game;
    const night = g.hour >= 20.5 || g.hour < 6;
    const range = night ? RANGE_NIGHT : RANGE_DAY;
    const cands = [];
    const consider = (kind, who, x, y, z, facing, fov, eye) => {
      const dx = at.x - x, dz = at.z - z;
      const d = Math.hypot(dx, dz);
      if (d > range) return;
      // Lontano e senza rumore: deve guardare dalla tua parte
      if (d > ALWAYS && d > noise && Math.abs(wrap(Math.atan2(dx, dz) - facing)) > fov) return;
      cands.push({ kind, who, d, x, y: y + eye, z });
    };
    for (const n of g.npcs ? g.npcs.pedestrians : []) {
      if (exclude.includes(n) || n.downT > 0 || n.inConversation || n.calling) continue;
      consider('npc', n, n.pos.x, n.pos.y, n.pos.z, n.facing, FOV_FOOT, 1.6);
    }
    for (const c of g.traffic ? g.traffic.cars : []) {
      if (!c.pts.length || c.own) continue; // le pattuglie ti vedono per conto loro (policeSees)
      consider('car', c, c.x, 0, c.z, c.heading, FOV_DRIVER, 1.25);
    }
    cands.sort((a, b) => a.d - b.d);
    // Linea di vista solo per i candidati, dal più vicino: il primo che ti vede chiama
    for (const c of cands) if (this.lineOfSight(c, at)) return { kind: c.kind, who: c.who };
    return null;
  }

  /** Nessun palazzo (corpo statico del mondo) tra gli occhi del testimone e te. */
  lineOfSight(from, at) {
    const d = Math.hypot(at.x - from.x, at.z - from.z);
    if (d < 2) return true;
    this._from.set(from.x, from.y, from.z);
    this._to.set(at.x, (at.y || 0) + 1.2, at.z);
    this.ray.reset();
    this.game.physics.raycastClosest(this._from, this._to, { collisionFilterMask: GROUPS.WORLD, skipBackfaces: true }, this.ray);
    return !(this.ray.hasHit && this.ray.distance < d - 1);
  }

  startCall(w, stars, reason, at) {
    const [a, b] = w.kind === 'npc' ? CALL_FOOT : CALL_DRIVER;
    const total = a + Math.random() * (b - a);
    const call = { kind: w.kind, who: w.who, t: total, total, stars, reason, pos: at, phone: null };
    if (w.kind === 'npc') {
      const n = w.who;
      n.calling = true;
      n.fleeT = 0;
      n.reactT = total + 0.6;
      n.reactPose = 'call';
      n.reactLook = { x: at.x, z: at.z };
      call.phone = makeHeldItem('phone');
      mountHeld(n.mesh, 'phone', call.phone);
      this.toastText = `👁 ${n.name} ti ha visto e chiama la polizia!`;
    } else this.toastText = '👁 Un automobilista ti ha visto e chiama la polizia!';
    this.toastT = TOAST_DELAY;
    this.clearT = 0;
    this.call = call;
  }

  /** Fine della chiamata (riuscita o interrotta): il telefono torna in tasca. */
  endCall() {
    const c = this.call;
    if (!c) return;
    this.call = null;
    if (c.kind === 'npc') {
      const n = c.who;
      n.calling = false;
      if (n.reactPose === 'call') { n.reactT = 0; n.reactPose = null; }
      if (c.phone) {
        if (c.phone.parent) c.phone.parent.remove(c.phone);
        disposeObject3D(c.phone);
      }
    }
  }

  update(dt) {
    const g = this.game;
    const c = this.call;
    if (c) {
      if (c.kind === 'npc') {
        const n = c.who;
        const gone = !this.around(n);
        if (gone || n.downT > 0) {
          // Il testimone è finito a terra: chiama un altro (se c'è) o lui stesso appena si rialza
          this.endCall();
          const other = this.findWitness(c.pos, 0, [n]);
          if (other) this.startCall(other, c.stars, c.reason, c.pos);
          else if (!gone) this.victim = { npc: n, stars: c.stars, reason: c.reason, pos: c.pos, t: n.downT + CALL_FOOT[1] };
        } else {
          n.fleeT = 0;
          n.reactT = Math.max(n.reactT, c.t + 0.3);
          n.reactPose = 'call';
        }
      } else if (!g.traffic || !g.traffic.cars.includes(c.who) || c.who.d > 200) {
        // L'auto del testimone è uscita dalla zona del traffico: la chiamata arriva lo stesso
        c.t = Math.min(c.t, 0.5);
      }
      if (this.call === c) {
        c.t -= dt;
        if (c.t <= 0) {
          this.endCall();
          g.police.report(c.stars, c.reason, { pos: c.pos, by: 'witness' });
        }
      }
    }
    if (!this.call && this.victim) {
      const v = this.victim;
      v.t -= dt;
      if (!this.around(v.npc)) this.victim = null;
      else if (!(v.npc.downT > 0)) {
        this.victim = null;
        this.startCall({ kind: 'npc', who: v.npc }, v.stars, v.reason, v.pos);
      } else if (g.interior && v.t <= 0) {
        // Sei entrato in un edificio e fuori i passanti sono fermi: la chiamata arriva lo stesso
        this.victim = null;
        g.police.report(v.stars, v.reason, { pos: v.pos, by: 'witness' });
      }
    }
    if (this.toastT > 0) {
      this.toastT -= dt;
      if (this.toastT <= 0 && this.call && this.toastText) g.toast(this.toastText, 2800);
    }
    if (this.clearT > 0) this.clearT -= dt;
    this.updateHud();
  }

  updateHud() {
    const el = this.el;
    if (!el.box) return;
    let mode = '';
    let text = '';
    if (this.call) {
      mode = 'calling';
      text = this.call.kind === 'car' ? 'Un automobilista chiama la polizia' : 'Un testimone chiama la polizia';
    } else if (this.victim) {
      mode = 'calling';
      text = 'La vittima ti ha visto';
    } else if (this.clearT > 0) {
      mode = 'clear';
      text = 'Nessun testimone';
    }
    const key = `${mode}|${text}`;
    if (key !== this.shown) {
      this.shown = key;
      el.box.classList.toggle('hidden', !mode);
      el.box.classList.toggle('calling', mode === 'calling');
      el.box.classList.toggle('clear', mode === 'clear');
      el.text.textContent = text;
    }
    if (el.bar) el.bar.style.width = this.call ? `${Math.round((1 - this.call.t / this.call.total) * 100)}%` : '0%';
  }

  dispose() {
    this.endCall();
    this.victim = null;
    this.clearT = 0;
    this.toastT = 0;
    this.shown = null;
    if (this.el.box) this.el.box.classList.add('hidden');
  }
}
