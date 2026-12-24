// Servizio del Comune (game.townhall): numeri presi al distributore, coda vera agli sportelli con i cittadini che entrano,
// aspettano e vengono chiamati, tabellone e display, pratica allo sportello (fototessera, stampa, consegna) per carta
// d'identità, tessera sanitaria, passaporto e certificati; banco informazioni, albo pretorio, plastico della città.
// Il palazzo è in hallhouse.js, prezzi e durate dei documenti in civicdata.js.
import * as THREE from 'three';
import { CERT_DAYS, DOC_DAYS, HALL_HOURS, HALL_OPEN, HALL_SERVICES, RENEW_AHEAD, hallFee } from './civicdata.js';
import { DESK_Z } from './hallhouse.js';
import { formatMoney } from './birthdata.js';
import { formatDate, gameDate, nextFeast, officeClosed } from './calendar.js';
import { keepName, localFirstName, localSurname } from './names.js';
import { paperHtml, setPaper } from './papers.js';
import { SPORTS, tournamentsToday } from './sports.js';
import { slotHolder } from './slots.js';
import { multiplayer } from './multiplayer.js';
import { absNow, speak } from './journey.js';
import { fadeTo } from './ui.js';
import { audio } from './audio.js';
import { tr } from './i18n.js';

const CATS = {
  A: { name: 'Carta d\'identità e passaporto', first: ['id', 'passport'] },
  B: { name: 'Tessera sanitaria', first: ['health'] },
  C: { name: 'Certificati anagrafici', first: ['residence', 'family', 'birth'] },
};
const CALL_TIME = 60; // secondi per presentarsi allo sportello
const HOME = 60; // oltre questa distanza la coda riposa
const DOOR = [{ x: -2.4, z: -4.6, y: -0.1 }, { x: -2.4, z: 1, y: 0 }, { x: -2.4, z: 6.6, y: 0 }], LANE = 20.4;
const SPOTS = [[-23.2, 17.6], [-14.7, 17.2], [-23.2, 14.8], [-14.7, 13.8], [-23.2, 12]].map(([x, z]) => ({ x, z, who: null }));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rand = (a, b) => a + Math.random() * (b - a);
const slotOf = (i) => `sp:${i}`;

export class TownHallService {
  constructor(game) {
    this.game = game;
    const c = game.world.civic;
    this.H = c ? c.hall : null;
    this.S = this.H ? this.H.S : null;
    this.mine = null; // { num, cat, state: 'wait' | 'called' | 'desk', desk, t }
    this.queue = [];
    this.desks = this.H ? this.H.desks.map((d) => ({ i: d.i, x: d.x, staff: d.staff, phase: 'idle', t: rand(1, 6), who: null })) : [];
    this.people = this.H ? this.H.clients.map((w) => ({ w, state: 'out', t: rand(2, 30), spot: null })) : [];
    this.seq = null;
    this.idle = 1e9;
    this.nextIn = 8;
    this.waits = [];
    this.face = false;
    this.opened = null;
    const $ = (id) => document.getElementById(id);
    this.el = { box: $('hud-queue'), num: $('hud-queue-n'), text: $('hud-queue-t'), bar: $('hud-queue-bar') };
    this.hud(true);
    this.syncPapers();
  }

  dispose() { this.mine = null; if (this.el.box) this.el.box.classList.add('hidden'); }

  /* ---------- Orari ---------- */
  closedOn(day) { return officeClosed(gameDate(this.game.character, day)); }
  get isOpen() { const g = this.game; return !this.closedOn(g.day) && g.hour >= HALL_HOURS[0] && g.hour < HALL_HOURS[1]; }
  hours() { return `${HALL_HOURS[0]}:00 – ${HALL_HOURS[1]}:00`; }

  /** Prossimo giorno in cui gli sportelli sono aperti, a partire da `day`. */
  nextOpen(day) { let d = day; while (this.closedOn(d)) d++; return d; }

  setOpen(on) {
    const H = this.H;
    this.opened = on;
    H.open = on;
    for (const d of H.desks) if (d.staff.show) d.staff.show(on);
    if (on) { this.seq = null; this.idle = 1e9; return; }
    this.queue.length = 0;
    H.calls.length = 0;
    H.nums.fill('');
    H.waiting = 0;
    for (const d of this.desks) { d.phase = 'idle'; d.who = null; }
    for (const p of this.people) if (p.state !== 'out') this.leave(p);
    if (this.mine && this.mine.state !== 'desk') { this.mine = null; this.hud(); this.game.toast('Gli sportelli hanno chiuso: torna domani con un numero nuovo.', 3600); }
  }

  /* ---------- Aggiornamento ---------- */
  update(dt) {
    for (const w of this.waits) w.t -= dt;
    for (const w of this.waits.filter((q) => q.t <= 0)) { this.waits.splice(this.waits.indexOf(w), 1); w.ok(); }
    if (!this.H) return;
    const g = this.game, H = this.H, open = this.isOpen;
    H.now = g.hour * 60;
    const shut = g.hour < HALL_OPEN[0] || g.hour >= HALL_OPEN[1];
    if (shut !== H.shut || this.crowdOn == null) { H.shut = shut; this.crowdOn = !shut; this.S.setPeople(['f0', 'f1'], !shut); for (const s of H.info.staff) if (s.show) s.show(!shut); }
    if (open !== this.opened) this.setOpen(open);
    if (!open) return;
    const away = this.S.dist > HOME;
    if (away && !this.mine) { this.idle += dt; return; }
    if (this.idle > 40) this.seed();
    this.idle = 0;
    this.sim(dt);
    const m = this.mine;
    if (m && m.state !== 'desk' && this.S.dist > 130) { this.drop(); g.toast(`Hai lasciato il Comune: il numero ${m.num} non vale più.`, 3600); }
    this.hud();
  }

  /** Attesa in secondi di gioco (funziona anche con le finestre aperte). */
  delay(s) { return new Promise((ok) => this.waits.push({ t: s, ok })); }

  numOf(cat) { this.seq[cat] = (this.seq[cat] % 999) + 1; return `${cat}${String(this.seq[cat]).padStart(3, '0')}`; }

  /** Coda già avviata quando arrivi: qualcuno agli sportelli, qualcuno in piedi, altri numeri in attesa. */
  seed() {
    const g = this.game, H = this.H, k = Math.max(0, g.hour - HALL_HOURS[0]);
    if (!this.seq) this.seq = { A: Math.round(4 + k * 9), B: Math.round(2 + k * 5), C: Math.round(3 + k * 6) };
    if (this.mine) return;
    this.queue.length = 0;
    H.calls.length = 0;
    H.nums.fill('');
    for (const s of SPOTS) s.who = null;
    const ps = [...this.people];
    for (const p of ps) { p.state = 'out'; p.spot = null; p.t = rand(4, 30); }
    for (const d of this.desks) {
      const p = Math.random() < 0.75 ? ps.pop() : null, num = this.numOf('ABC'[Math.floor(Math.random() * 3)]);
      d.who = null; d.phase = 'idle'; d.t = rand(1, 7);
      if (!p) continue;
      this.put(p, d.x, DESK_Z - 0.95, 0);
      p.state = 'desk';
      d.who = { num, p };
      d.phase = 'serve';
      d.t = rand(8, 34);
      H.nums[d.i] = num;
      H.calls.unshift({ num, desk: d.i });
    }
    for (const p of ps.splice(0, 2)) {
      const s = SPOTS.find((q) => !q.who), num = this.numOf('ABC'[Math.floor(Math.random() * 3)]);
      s.who = p; p.spot = s; p.state = 'wait';
      this.put(p, s.x, s.z, 0);
      this.queue.push({ num, p });
    }
    for (let i = Math.round(rand(1, 2.4)); i > 0; i--) this.queue.push({ num: this.numOf('ABC'[Math.floor(Math.random() * 3)]), p: null });
    H.waiting = this.queue.length;
    this.nextIn = rand(10, 24);
  }

  /** Un passo della coda (dt in secondi). */
  sim(dt) {
    const H = this.H, g = this.game;
    // Nuovi arrivi: i cittadini passano dal distributore; con poche persone in giro arrivano anche numeri «seduti»
    if ((this.nextIn -= dt) <= 0) {
      this.nextIn = rand(14, 30);
      if (this.queue.length < 6 && (!this.people.length || Math.random() < 0.35)) this.queue.push({ num: this.numOf('ABC'[Math.floor(Math.random() * 3)]), p: null });
    }
    for (const p of this.people) this.person(p, dt);
    for (const d of this.desks) {
      if (d.phase === 'idle') {
        if ((d.t -= dt) <= 0 && this.queue.length) this.call(d);
      } else if (d.phase === 'coming') {
        if (d.who.p.state === 'desk') { d.phase = 'serve'; d.t = rand(16, 38); if (Math.random() < 0.5) d.staff.act('type', 4); } else if ((d.t -= dt) < -30) this.free(d);
      } else if (d.phase === 'noshow') { if ((d.t -= dt) <= 0) this.free(d); } else if (d.phase === 'serve') {
        const t0 = d.t;
        d.t -= dt;
        if (t0 > 3 && d.t <= 3) d.staff.act('give', 1.8); else if (t0 > 12 && d.t <= 12) d.staff.act('type', 5);
        if (d.t <= 0) this.free(d);
      } else if (d.phase === 'mine') {
        const m = this.mine;
        if (!m) this.free(d);
        else if (m.state === 'called' && (m.t -= dt) <= 0) { this.mine = null; this.free(d); audio.error(); g.toast(`Hai perso il turno: il numero ${m.num} è stato saltato. Prendi un altro numero.`, 4200); }
      }
    }
    H.waiting = this.queue.length;
  }

  /** Chiama il prossimo numero allo sportello d. */
  call(d) {
    const g = this.game, H = this.H, q = this.queue[0];
    // Uno sportello usato da un amico nella stessa città non chiama te
    if (q.me && multiplayer.inRoom && slotHolder(g, slotOf(d.i))) { d.t = 4; return; }
    this.queue.shift();
    d.who = q;
    H.nums[d.i] = q.num;
    H.calls.unshift({ num: q.num, desk: d.i });
    H.calls.length = Math.min(H.calls.length, 5);
    if (this.S.dist < 6 && !this.quiet) for (const [f, t] of [[784, 0], [988, 0.17]]) audio.tone({ type: 'sine', freq: f, start: t, dur: 0.42, gain: 0.05, attack: 0.01, reverb: 0.5 });
    if (q.me) {
      d.phase = 'mine';
      Object.assign(this.mine, { state: 'called', desk: d.i, t: CALL_TIME });
      if (this.quiet) return;
      this.announce();
    } else if (q.p) {
      d.phase = 'coming';
      d.t = 10;
      if (q.p.spot) { q.p.spot.who = null; q.p.spot = null; }
      q.p.state = 'go';
      this.go(q.p, [{ x: q.p.w.pos.x < -19 ? -23.2 : -14.7, z: LANE }, { x: d.x, z: LANE }, { x: d.x, z: DESK_Z - 0.95 }], 0);
    } else { d.phase = 'noshow'; d.t = rand(5, 8); }
  }

  announce() {
    const m = this.mine, g = this.game;
    speak(`${tr('Numero')} ${m.num[0]} ${Number(m.num.slice(1))}. ${tr('Sportello')} ${m.desk + 1}.`, true);
    g.toast(`🎟️ ${m.num}: è il tuo turno allo sportello ${m.desk + 1}`, 4200);
    if (this.S.dist > 12) g.notify('Municipio', `È il tuo turno: sportello ${m.desk + 1}.`, '🏛️');
    this.hud(true);
  }

  free(d) {
    if (d.who && d.who.p && d.who.p.state !== 'out') this.leave(d.who.p);
    d.who = null;
    d.phase = 'idle';
    d.t = rand(2, 5);
    this.H.nums[d.i] = '';
  }

  /* ---------- Cittadini ---------- */
  go(p, pts, face = null) {
    const w = p.w, b = this.S.base;
    w.route = [{ x: w.pos.x, y: w.pos.y, z: w.pos.z }, ...pts.map((q, i) => ({ x: q.x, y: b + (q.y || 0), z: q.z, ...(i === pts.length - 1 ? { wait: 1e9, face } : {}) }))];
    w.i = 0;
    w.hold = 0;
  }

  put(p, x, z, face) {
    p.w.pos.set(x, this.S.base, z);
    p.w.route = [{ x, y: this.S.base, z, wait: 1e9, face }, { x, y: this.S.base, z }];
    p.w.i = 0;
    p.w.hold = 1e9;
    p.w.yaw = face;
  }

  arrived(p) { return p.w.i === p.w.route.length - 1 && p.w.hold > 0; }

  leave(p) {
    if (p.spot) { p.spot.who = null; p.spot = null; }
    const x = p.w.pos.x, z = p.w.pos.z, out = { x: rand(-30, -8), z: -5.6, y: -0.1 }, pts = [];
    if (z > 18.6) pts.push({ x, z: LANE }, { x: -14.7, z: LANE });
    if (z > 7) pts.push({ x: z > 18.6 || x > -19 ? -14.7 : -23.2, z: 8.1 });
    if (z > 2) pts.push(DOOR[2], DOOR[1]);
    p.state = 'leave';
    this.go(p, [...pts, DOOR[0], out], Math.PI);
  }

  person(p, dt) {
    if (p.state === 'out') {
      if ((p.t -= dt) > 0 || this.queue.length > 5) return;
      p.state = 'enter';
      this.go(p, [...DOOR, { x: -9.6, z: 8 }, this.H.totem], 2.5 + Math.PI);
    } else if (p.state === 'enter' && this.arrived(p)) { p.state = 'totem'; p.t = rand(2.5, 4); } else if (p.state === 'totem' && (p.t -= dt) <= 0) {
      const s = SPOTS.find((q) => !q.who);
      if (!s) { p.t = 2; return; }
      s.who = p;
      p.spot = s;
      p.state = 'wait';
      this.queue.push({ num: this.numOf('ABC'[Math.floor(Math.random() * 3)]), p });
      this.go(p, [{ x: s.x, z: 8.1 }, { x: s.x, z: s.z }], 0);
    } else if (p.state === 'go' && this.arrived(p)) p.state = 'desk';
    else if (p.state === 'leave' && this.arrived(p)) { p.state = 'out'; p.t = rand(5, 26); }
  }

  /* ---------- Il tuo numero ---------- */
  hud(force = false) {
    const e = this.el, m = this.mine;
    if (!e.box) return;
    const ahead = m ? this.queue.findIndex((q) => q.me) : 0, key = m ? `${m.num}|${m.state}|${ahead}|${m.desk}` : '';
    if (m && m.state === 'called') e.bar.style.width = `${Math.max(0, (m.t / CALL_TIME) * 100)}%`;
    if (key === this.hudKey && !force) return;
    this.hudKey = key;
    e.box.classList.toggle('hidden', !m || m.state === 'desk');
    if (!m) return;
    e.box.classList.toggle('calling', m.state === 'called');
    e.num.textContent = m.num;
    e.text.textContent = m.state === 'called' ? `Tocca a te: sportello ${m.desk + 1}` : ahead < 1 ? 'Sei il prossimo' : ahead === 1 ? 'Una persona davanti a te' : `${ahead} persone davanti a te`;
  }

  drop() {
    const m = this.mine;
    if (!m) return;
    this.queue = this.queue.filter((q) => !q.me);
    const d = this.desks.find((q) => q.phase === 'mine');
    this.mine = null;
    if (d) this.free(d);
    this.hud();
  }

  totemLabel() {
    if (!this.isOpen) return 'leggere gli orari degli sportelli';
    return this.mine ? `guardare il tuo numero · ${this.mine.num}` : 'prendere il numero per gli sportelli';
  }

  openTotem() {
    const g = this.game, d = g.dialogs;
    if (!this.isOpen) { this.hoursDialog(); return; }
    if (this.idle > 40 || !this.seq) this.seed();
    const m = this.mine, n = this.queue.length;
    d.show({
      title: '🎟️ Prendi il numero', subtitle: `<span>${esc(this.H.name)}</span> · <span>ore ${g.clockText()}</span>`,
      body: m ? `<div class="queue-ticket"><small>Il tuo numero</small><b data-notr>${m.num}</b><span>${esc(CATS[m.cat].name)}</span></div>
          <p class="dlg-read">${m.state === 'called' ? `Ti stanno chiamando allo sportello ${m.desk + 1}.` : 'Siediti e guarda il tabellone: ti chiamiamo allo sportello.'}</p>
          <button class="btn-ghost" data-act="drop">Annulla il numero</button>`
        : `<p class="dlg-read">Che cosa ti serve? Persone in attesa: ${n}.</p>
          <div class="queue-cats">${Object.entries(CATS).map(([k, c]) => `<button data-act="take" data-c="${k}"><b data-notr>${k}</b><span>${esc(c.name)}</span></button>`).join('')}</div>`,
      handlers: {
        drop: () => { this.drop(); d.close(); },
        take: (x) => {
          this.mine = { num: this.numOf(x.c), cat: x.c, state: 'wait', desk: null, t: 0 };
          this.queue.push({ num: this.mine.num, me: true });
          this.H.waiting = this.queue.length;
          audio.ticketPunch();
          audio.paper();
          d.close();
          this.hud();
          g.toast(`Numero ${this.mine.num}. Siediti: ti chiamano dal tabellone.`, 3600);
        },
      },
    });
  }

  /* ---------- Attesa da seduti ---------- */
  canWait() { return !!this.mine && this.mine.state === 'wait' && !this.waiting; }
  benchLabel() { return this.canWait() ? 'aspettare il tuo turno (il tempo passa in fretta)' : 'guardare il tabellone'; }
  benchUse() {
    if (this.canWait()) { this.wait(); return; }
    const m = this.mine, c = this.H.calls[0];
    this.game.toast(m ? `Il tuo numero è ${m.num}: sportello ${m.desk + 1}.` : c ? `Stanno servendo il numero ${c.num} allo sportello ${c.desk + 1}.` : 'Nessun numero chiamato in questo momento.', 3200);
  }

  async wait() {
    const g = this.game;
    if (g.transitioning) return;
    this.waiting = true;
    g.transitioning = true;
    await fadeTo(1, 0.5, '#000');
    if (g.disposed) return;
    let s = 0;
    this.quiet = true;
    while (this.mine && this.mine.state === 'wait' && s < 600) { this.sim(0.25); for (const p of this.people) p.w.update(0.25, null); s += 0.25; }
    this.quiet = false;
    // In multiplayer l'ora è di tutti: la coda scorre, l'orologio no
    if (!multiplayer.inRoom && g.railway) { g.railway.advanceTo(absNow(g) + Math.min(45, s * 0.4)); g.dayCycle.update(g.hour, g.player.feet); }
    await fadeTo(0, 0.6);
    g.transitioning = false;
    this.waiting = false;
    if (this.mine && this.mine.state === 'called') { this.mine.t = CALL_TIME; this.announce(); }
  }

  /* ---------- Sportello ---------- */
  deskLabel(i) {
    const m = this.mine;
    if (!this.isOpen && !(m && m.state === 'desk')) return 'leggere gli orari degli sportelli';
    return m && m.state === 'called' && m.desk === i ? `presentarti allo sportello ${i + 1}` : `chiedere allo sportello ${i + 1}`;
  }

  deskUse(i) {
    const g = this.game, m = this.mine, d = this.desks.find((q) => q.i === i);
    if (!this.isOpen) { this.hoursDialog(); return; }
    if (!m || m.state !== 'called' || m.desk !== i) {
      if (d && d.phase !== 'serve') d.staff.act('give', 1.4);
      g.toast(m ? (m.state === 'called' ? `Ti aspettano allo sportello ${m.desk + 1}.` : 'L\'impiegato ti sorride: «Un attimo di pazienza, la chiamiamo noi dal tabellone».') : 'L\'impiegato ti indica l\'ingresso: «Prenda un numero al distributore, poi la chiamiamo».', 3600);
      return;
    }
    if (multiplayer.inRoom && slotHolder(g, slotOf(i))) {
      this.queue.unshift({ num: m.num, me: true });
      Object.assign(m, { state: 'wait', desk: null });
      this.free(d);
      g.toast('Quello sportello lo sta usando un amico: ti chiamano subito a un altro.', 3200);
      return;
    }
    this.serve(d);
  }

  /** Inquadratura dello sportello: 'desk' = dietro la spalla, 'photo' = l'obiettivo della fototessera. */
  view(kind, d) {
    const g = this.game, S = this.S;
    this.face = kind === 'photo';
    if (!kind) { g.cameraOverride = null; return; }
    const P = (x, y, z) => new THREE.Vector3(S.wx(x), S.base + y, S.wz(z)), eye = (g.player.mesh.userData.height || 1.75) * 0.915;
    const from = kind === 'photo' ? P(d.x - 0.12, eye + 0.03, DESK_Z + 0.32) : P(d.x + 0.98, 1.74, DESK_Z - 2.05), to = kind === 'photo' ? P(d.x, eye - 0.02, DESK_Z - 0.95) : P(d.x - 0.32, 1.22, DESK_Z + 0.9);
    let t = 0;
    const cam0 = g.camera.position.clone(), look = to.clone();
    const fn = (dt, camera) => {
      t = kind === 'photo' ? 1 : Math.min(1, t + dt * 1.8);
      const k = t * t * (3 - 2 * t);
      camera.position.lerpVectors(cam0, from, k);
      camera.lookAt(look);
    };
    fn.fov = kind === 'photo' ? 34 : 52;
    g.cameraOverride = fn;
  }

  async serve(d) {
    const g = this.game, S = this.S, m = this.mine;
    m.state = 'desk';
    this.hud();
    this.serving = d;
    g.mpSlot = slotOf(d.i);
    g.player.setPose('stand', new THREE.Vector3(S.wx(d.x), S.base, S.wz(DESK_Z - 0.95)), S.wa(0));
    g.player.setPhysicsEnabled(false);
    this.view('desk', d);
    audio.voice(d.i % 2 === 0, 5);
    d.staff.act('give', 1);
    this.desk(d, `Buongiorno, ${keepName(g.character.name)}. Mi dica pure.`);
  }

  /** Fine della pratica: lo sportello torna libero. */
  done(d) {
    const g = this.game;
    this.serving = null;
    this.mine = null;
    if (g.mpSlot === slotOf(d.i)) g.mpSlot = null;
    this.view(null);
    g.player.setPose('auto');
    g.player.setPhysicsEnabled(true);
    this.free(d);
    this.hud();
  }

  /** Stato di un documento o certificato: { can, text, act }. */
  status(id) {
    const g = this.game, st = g.state, day = g.day;
    if (id === 'residence' || id === 'family' || id === 'birth') {
      const c = st.docs.certs[id], ok = c && day <= c.to;
      return { can: !ok, text: ok ? `Valido fino al ${g.docDate(c.to)}` : c ? 'Scaduto' : '', act: 'Richiedi' };
    }
    const doc = st.docs[id];
    if (!doc) return { can: true, text: 'Non ancora rilasciato', act: 'Richiedi' };
    if (day > doc.to) return { can: true, text: `Scaduta il ${g.docDate(doc.to)}`, act: 'Rinnova', late: true };
    const from = doc.from === null ? 0 : doc.to - RENEW_AHEAD + 1;
    return day >= from ? { can: true, text: `Valida fino al ${g.docDate(doc.to)}`, act: 'Rinnova' } : { can: false, text: `Valida fino al ${g.docDate(doc.to)}`, act: `Dal ${g.docDate(from)}` };
  }

  desk(d, say, doc = null) {
    const g = this.game, D = g.dialogs, cat = this.mine ? this.mine.cat : 'A';
    const ids = [...CATS[cat].first, ...Object.keys(HALL_SERVICES).filter((k) => !CATS[cat].first.includes(k))];
    D.show({
      title: `🏛️ Sportello ${d.i + 1}`, subtitle: `<span>${esc(this.H.name)}</span> · <span>ore ${g.clockText()}</span>`,
      body: `<p class="dlg-quote">«${esc(say)}»</p>${doc ? `<div class="queue-doc">${this.docHtml(doc)}</div>` : ''}
        ${D.payToggleHtml()}
        <div class="shop-list">${ids.map((id) => {
    const V = HALL_SERVICES[id], s = this.status(id), fee = hallFee(id, g.city);
    return `<div class="shop-row"><div class="shop-icon">${V.icon}</div>
          <div class="shop-info"><b>${esc(V.name)}</b><span>${esc(V.desc)}</span>${s.text ? `<span class="${s.late ? 'doc-late' : 'doc-ok'}">${esc(s.text)}</span>` : ''}</div>
          <button class="btn-solid small" data-act="ask" data-id="${id}" ${s.can ? '' : 'disabled'}><span>${esc(s.act)}</span>${s.can ? `<b>${fee ? formatMoney(fee) : 'Gratis'}</b>` : ''}</button></div>`;
  }).join('')}</div>
        <button class="btn-ghost" data-act="bye">Grazie, arrivederci</button>`,
      onClose: () => { if (this.serving === d && !this.working) this.done(d); },
      handlers: {
        pay: (x) => { D.payMethod = x.m; this.swap(() => this.desk(d, say, doc)); },
        ask: (x) => {
          const fee = hallFee(x.id, g.city);
          if (fee && !g.state.payWith(fee, D.payMethod)) { audio.error(); this.swap(() => this.desk(d, D.payMethod === 'card' ? 'La carta non passa: il saldo non basta.' : 'I contanti non bastano. Può pagare anche con la carta.')); return; }
          if (fee) audio.cash();
          this.working = true;
          D.close();
          this.make(d, x.id).finally(() => { this.working = false; });
        },
        bye: () => { D.close(); },
      },
    });
  }

  /** Ridisegna la finestra senza chiudere la pratica. */
  swap(fn) { this.working = true; fn(); this.working = false; }

  docHtml(id) {
    if (id === 'id' || id === 'health') return this.game.wallet.docsHtml([id]);
    if (id === 'passport') return paperHtml('passport');
    this.syncPapers(id);
    return paperHtml('cert');
  }

  /** Fototessera (carta d'identità e passaporto), stampa e consegna. */
  async make(d, id) {
    const g = this.game, st = g.state, day = g.day, say = (t, ms) => g.toast(t, ms);
    g.openUi('civic');
    if (id === 'id' || id === 'passport') {
      this.view('photo', d);
      say('Guardi nell\'obiettivo, per favore…', 1500);
      await this.delay(1.5);
      if (g.disposed) return;
      audio.cameraFlash();
      g.wallet.takePhotos();
      await fadeTo(0.95, 0.05, '#fff');
      await fadeTo(0, 0.45, '#fff');
      await this.delay(0.5);
      if (g.disposed) return;
      this.view('desk', d);
    }
    d.staff.act('type', 3.2);
    say('Un attimo: stampo il documento.', 2400);
    for (let i = 0; i < 9; i++) { audio.keyClick(0.05, 0); await this.delay(0.16 + Math.random() * 0.16); if (g.disposed) return; }
    audio.burst({ dur: 1.5, gain: 0.045, type: 'bandpass', freq: 900, freqEnd: 1300, q: 1.6, attack: 0.1 });
    await this.delay(1.6);
    if (g.disposed) return;
    // Il documento vale da oggi; quello vecchio viene ritirato
    if (DOC_DAYS[id]) {
      st.docs[id] = { from: day, to: day + DOC_DAYS[id] - 1 };
      st.ensureDocs(day);
      if (id === 'passport') g.wallet.syncPassport();
      g.wallet.owner();
    } else {
      st.docs.certs[id] = { from: day, to: day + CERT_DAYS - 1, no: String(100000 + Math.floor(Math.random() * 900000)) };
      this.syncPapers(id);
    }
    d.staff.act('give', 2.2);
    audio.paper();
    g.player.workState = 'give';
    await this.delay(1.3);
    if (g.disposed) return;
    g.player.workState = null;
    g.closeUi('civic');
    st.changeHappiness(1, 'Documenti in regola');
    this.working = false;
    this.desk(d, { id: 'Ecco la sua nuova carta d\'identità. Le serve altro?', health: 'Ecco la sua tessera sanitaria. Le serve altro?', passport: 'Ecco il suo passaporto: buon viaggio! Le serve altro?' }[id] || 'Ecco il certificato, firmato e timbrato. Le serve altro?', id);
  }

  /** Ogni nuovo giorno: avvisi di scadenza dei documenti. */
  newDay() {
    const g = this.game, names = { id: ['carta d\'identità', '🪪'], health: ['tessera sanitaria', '💚'], passport: ['passaporto', '📕'] };
    for (const [k, [name, icon]] of Object.entries(names)) {
      const d = g.state.docs[k];
      if (!d) continue;
      const left = d.to - g.day;
      if (left === 5) g.notify('Municipio', `Documento in scadenza il ${g.docDate(d.to)}: ${name}. Rinnovalo agli sportelli.`, icon);
      else if (left === -1) g.notify('Municipio', `Documento scaduto: ${name}. Rinnovalo agli sportelli del Comune.`, icon);
    }
  }

  /* ---------- Certificati ---------- */
  /** Oggetti dell'inventario allineati ai certificati e foglio da mostrare (l'ultimo richiesto o quello in mano). */
  syncPapers(kind = null) {
    const g = this.game, st = g.state, C = st.docs.certs;
    for (const k of ['residence', 'family', 'birth']) {
      const item = HALL_SERVICES[k].item, n = st.count(item);
      if (C[k] && !n) st.addItem(item, 1); else if (!C[k] && n) st.removeItem(item, n);
      setPaper(`cert:${k}`, C[k] ? this.certData(k) : null);
    }
    if (kind) setPaper('cert', this.certData(kind));
  }

  certData(kind) {
    const g = this.game, c = g.state.docs.certs[kind], o = g.wallet.owner(), f = o.sex === 'f', ch = g.character;
    if (!c) return null;
    const who = `${o.surname} ${o.name}`, born = `${o.born} · ${o.city}`, h = [...who].reduce((a, q) => (a * 31 + q.charCodeAt(0)) >>> 0, 11);
    const rows = {
      residence: [['Cognome e nome', who], [f ? 'Nata il' : 'Nato il', born], ['Cittadinanza', tr(o.country)], ['Indirizzo', o.address], ['Comune di residenza', o.city], ['Residente dal', o.born]],
      family: [['Intestatario', who], [f ? 'Nata il' : 'Nato il', born], ['Stato civile', tr(f ? 'Nubile' : 'Celibe')], ['Indirizzo', o.address], ['Componenti', '1'], ['Genitori', tr('Deceduti')]],
      birth: [['Cognome e nome', who], ['Sesso', tr(f ? 'Femminile' : 'Maschile')], ['Data di nascita', o.born], ['Ora', `${String(h % 24).padStart(2, '0')}:${String((h >>> 5) % 60).padStart(2, '0')}`], ['Luogo', `${o.city} (${tr(o.country)})`], ['Peso alla nascita', ch.birth && ch.birth.weightKg ? `${ch.birth.weightKg.toFixed(2).replace('.', ',')} kg` : '—']],
    }[kind];
    return { key: `${kind}|${c.from}|${o.key}`, town: tr(`Comune di ${tr(o.city)}`), title: HALL_SERVICES[kind].name, rows, issued: `${tr('Rilasciato il')} ${g.docDate(c.from)}`, valid: `${tr('Valido fino al')} ${g.docDate(c.to)}`, no: c.no };
  }

  itemDesc(id) {
    const k = Object.keys(HALL_SERVICES).find((q) => HALL_SERVICES[q].item === id), g = this.game, c = k && g.state.docs.certs[k];
    return c ? (g.day <= c.to ? `Valido fino al ${g.docDate(c.to)}` : `Scaduto il ${g.docDate(c.to)}`) : '';
  }

  /* ---------- Banco informazioni, orari, mostra, albo ---------- */
  hoursDialog() {
    const g = this.game, next = this.nextOpen(g.hour >= HALL_HOURS[1] ? g.day + 1 : g.day), today = next === g.day;
    g.dialogs.show({
      title: this.H.name, subtitle: this.isOpen ? 'Sportelli aperti' : 'Sportelli chiusi in questo momento',
      body: `<div class="visit-rows"><p><span>Sportelli, dal lunedì al sabato</span><b>${this.hours()}</b></p><p><span>Atrio, mostra e sale</span><b>${HALL_OPEN[0]}:00 – ${HALL_OPEN[1]}:00</b></p><p><span>Domenica e festivi</span><b>Sportelli chiusi</b></p></div>
        ${this.isOpen ? '' : `<p class="dlg-read">${today ? `Gli sportelli aprono oggi alle ${HALL_HOURS[0]}:00.` : `Prossima apertura: ${formatDate(gameDate(g.character, next), true)}, ore ${HALL_HOURS[0]}:00.`}</p>`}
        <p class="muted">Carta d'identità, tessera sanitaria, passaporto e certificati: prendi il numero al distributore nell'ala sinistra.</p>`,
    });
  }

  info() {
    const g = this.game, H = this.H;
    H.info.staff[Math.random() < 0.5 ? 0 : 1].act('give', 1.8);
    audio.voice(true, 6);
    const row = (id) => { const s = this.status(id); return `<p><span>${esc(HALL_SERVICES[id].name)}</span><b class="${s.late ? 'doc-late' : ''}">${esc(s.text || 'Mai richiesto')}</b></p>`; };
    g.dialogs.show({
      title: 'ℹ️ Informazioni', subtitle: H.name,
      body: `<p class="dlg-quote">«${esc(this.isOpen ? 'Per i documenti prenda un numero al distributore, qui a sinistra. Poi si sieda: la chiama il tabellone.' : 'Gli sportelli ora sono chiusi, ma può visitare la mostra e le sale al primo piano.')}»</p>
        <div class="dlg-sec">I tuoi documenti</div>
        <div class="visit-rows">${['id', 'health', 'passport'].map(row).join('')}</div>
        <div class="dlg-sec">Dove andare</div>
        <div class="visit-rows"><p><span>Ala sinistra</span><b>Sportelli e sala d'attesa</b></p><p><span>Ala destra</span><b>Plastico della città e albo pretorio</b></p><p><span>Primo piano</span><b>Sala del Consiglio e Sala dei Matrimoni</b></p></div>
        <p class="muted">Un documento si rinnova negli ultimi ${RENEW_AHEAD} giorni di validità o dopo la scadenza. I certificati valgono ${CERT_DAYS} giorni.</p>`,
    });
  }

  modelInfo() {
    const g = this.game, c = g.city, md = g.world.mapData, parks = md.blocks.filter((b) => b.park).length;
    g.dialogs.show({
      title: 'La città in miniatura', subtitle: `<span data-notr>${esc(tr(c.city))}</span> · <span>${esc(c.country)}</span>`,
      body: `<div class="visit-rows"><p><span>Scala del plastico</span><b data-notr>1:200</b></p><p><span>Edifici riprodotti</span><b data-notr>${md.buildings.filter((b) => b.district !== 'car').length}</b></p><p><span>Parchi e giardini</span><b data-notr>${parks}</b></p><p><span>Prestigio della città</span><b data-notr>${c.prestige}/100</b></p></div>
        <p class="dlg-read">Al centro i grattacieli del quartiere degli affari, attorno i palazzi delle famiglie, poi i quattro anelli di villette fino alle colline.</p>`,
    });
  }

  /** Albo pretorio: prossima festa, sport del giorno, scadenze dei tuoi documenti. */
  noticeBoard() {
    const g = this.game, today = g.today(), feast = nextFeast(today), sport = [...tournamentsToday(today, 'sports'), ...tournamentsToday(today, 'stadium')], st = g.state;
    const late = ['id', 'health', 'passport'].filter((k) => st.docs[k] && st.docs[k].to - g.day < RENEW_AHEAD);
    const N = [];
    if (feast) N.push(['📅', 'Prossima festa', `<b>${esc(feast.feast)}</b><small>${formatDate(feast.date, true)}</small>`]);
    N.push(['🏅', 'Cittadella dello Sport', sport.length ? sport.map((s) => `<b>${esc(SPORTS[s.sport].name)}</b>`).join(' · ') : '<span>Nessun torneo oggi: allenamenti aperti a tutti.</span>']);
    N.push(['🚗', 'Obbligo di assicurazione', '<span>Auto, moto e scooter circolano solo con il certificato di assicurazione a bordo.</span>']);
    N.push(['🚲', 'Mobilità', '<span>Biciclette e monopattini viaggiano senza patente e senza assicurazione.</span>']);
    if (late.length) N.push(['🪪', 'Per te', late.map((k) => `<b>${esc(HALL_SERVICES[k].name)}</b>`).join(' · ') + ' <span>in scadenza: passa allo sportello.</span>']);
    g.dialogs.show({ title: '📌 Albo pretorio', subtitle: esc(this.H.name), body: `<div class="queue-notes">${N.map(([i, t, b]) => `<div><i>${i}</i><p><small>${t}</small>${b}</p></div>`).join('')}</div>` });
  }

  /** Pubblicazioni di matrimonio: coppie della città, le stesse per tutta la settimana. */
  weddings() {
    const g = this.game, wk = Math.floor(g.day / 7);
    if (!this.couples || this.couples.wk !== wk) {
      let day = g.day + 1; // solo nei giorni in cui il Comune è aperto
      const other = (s) => { let t = s; for (let k = 0; k < 9 && t === s; k++) t = localSurname(); return t; };
      this.couples = { wk, list: Array.from({ length: 4 }, () => { const s = localSurname(); day = this.nextOpen(day + 1); return { a: `${localFirstName('f')} ${s}`, b: `${localFirstName('m')} ${other(s)}`, day }; }) };
    }
    g.dialogs.show({
      title: '💍 Pubblicazioni di matrimonio', subtitle: esc(this.H.name),
      body: `<div class="queue-notes">${this.couples.list.map((c) => `<div><i>💐</i><p><b data-notr>${esc(c.a)}</b> <span>e</span> <b data-notr>${esc(c.b)}</b><small>${formatDate(gameDate(g.character, c.day), true)}</small></p></div>`).join('')}</div>
        <p class="muted">Chi conosce un impedimento lo comunichi all'ufficio di stato civile.</p>`,
    });
  }
}
