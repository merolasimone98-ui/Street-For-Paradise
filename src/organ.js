// Suonare l'organo a canne di una grande chiesa: ci si siede alla consolle, si tirano i registri e si suona con la tastiera
// del computer (A-À i tasti bianchi, W-P i neri, Z-. la pedaliera) o con le dita sullo schermo. Otto brani di pubblico
// dominio si ascoltano oppure si imparano nota per nota («Segui le note»). Tasti, pedali, pomelli e mani si muovono davvero.
// - OrganSession: la finestra bloccante 'organ' (#organ-ui) con la sua telecamera, creata da BasilicaService (basilicalife.js).
// - OrganEcho: l'organo suonato da un amico della stanza multiplayer, sentito e visto da chi è nella stessa chiesa.
import * as THREE from 'three';
import { SceneBase } from './sportscenes.js';
import { audio } from './audio.js';
import { STOPS, KEY_LO, KEY_HI, PED_LO, PED_HI, isBlack } from './organart.js';
import { ORGAN_PIECES, OrganSynth, melodyOf, pieceSeconds } from './organmusic.js';
import { multiplayer } from './multiplayer.js';
import { friendsHere } from './slots.js';

/** Tasti del computer → semitoni sopra il do della tastiera; pedaliera → note bianche dal do grave (Maiusc = diesis). */
const MANUAL = ['KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyT', 'KeyG', 'KeyY', 'KeyH', 'KeyU', 'KeyJ', 'KeyK', 'KeyO', 'KeyL', 'KeyP', 'Semicolon', 'Quote'];
const PEDALS = { KeyZ: 36, KeyX: 38, KeyC: 40, KeyV: 41, KeyB: 43, KeyN: 45, KeyM: 47, Comma: 48, Period: 50 };
const CAPS = { Semicolon: 'Ò', Quote: 'À', Comma: ',', Period: '.' };
const FOLLOW_TEMPO = 0.85, LANE_BEATS = 4.5;
const HAND = { r: 1, l: 0, p: 'p' }; // mano o piede → tastiera della consolle
const START = ['principale', 'ottava', 'subbasso'];
const VIEWS = ['spalla', 'occhi', 'navata'];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/** Esecuzione di un brano a tempo: suono programmato in anticipo, tasti mossi al momento giusto. */
class Runner {
  constructor(piece, synth, key, from = 0) {
    Object.assign(this, { piece, synth, key, i: 0, q: [], beat: 60 / piece.bpm, pos: from });
    this.t0 = this.now() + 0.35 - from * this.beat;
    while (this.i < piece.notes.length && piece.notes[this.i][0] < from) this.i++;
  }

  now() { return this.synth.c ? this.synth.c.currentTime : performance.now() / 1000; }

  /** false quando il brano è finito. */
  update() {
    const N = this.piece.notes, now = this.now(), pos = (this.pos = (now - this.t0) / this.beat);
    while (this.i < N.length && N[this.i][0] <= pos + 0.22 / this.beat) {
      const [t, d, n, h] = N[this.i++];
      if (t < pos - 0.3 / this.beat) continue; // scheda nascosta: le note perse non si recuperano
      this.synth.play(n, h, this.t0 + t * this.beat, d * this.beat * 0.96);
      this.q.push([t, t + d * 0.96 - 0.03, n, h, false]);
    }
    for (let k = this.q.length - 1; k >= 0; k--) {
      const o = this.q[k];
      if (!o[4] && pos >= o[0]) { o[4] = true; this.key(o[3], o[2], true); }
      if (pos >= o[1]) { if (o[4]) this.key(o[3], o[2], false); this.q.splice(k, 1); }
    }
    return pos < this.piece.len + 0.4;
  }

  stop() { this.synth.silence(); for (const o of this.q) if (o[4]) this.key(o[3], o[2], false); this.q.length = 0; }
}

/* =====================================================================
   La finestra dell'organista
   ===================================================================== */
export class OrganSession extends SceneBase {
  constructor(game, interior, { name = 'Organo a canne' } = {}) {
    super(game, interior);
    const O = (this.O = interior.organ), p = game.player, u = p.mesh.userData;
    this.synth = new OrganSynth();
    this.on = new Set(START);
    this.held = new Map(); // chi preme (tasto del computer o dito) → { n, h, v }
    this.down = new Map(); // 'tastiera:nota' → quante volte è premuta
    this.base = 60;
    this.mode = 'free'; // 'free' | 'listen' | 'follow'
    this.view = 0;
    this.out = []; // note da mandare agli amici
    this.caps = {};
    // L'organista: seduto sulla panca, mani sulle due tastiere (posa del pianoforte)
    p.setPhysicsEnabled(false);
    p.setPose('stand', this.W(O.x, O.y + 0.52 - u.hipHeight, O.z), O.ry);
    p.workState = 'play_piano';
    p.animator.time = 0;
    game.rig.firstPerson = false;
    this.hidden = [u.holdR, u.holdL].filter((o) => o && o.visible);
    for (const o of this.hidden) o.visible = false;
    const { L, R } = O.hands();
    p.animator.toolGrips = this.grips = { L: { a: L, b: null, w: 0 }, R: { a: R, b: null, w: 0 }, pose: () => {} };
    this.buildUi(name);
    this.setStops(this.on);
    this.setView(0, true);
    this.up = (e) => { const k = `k:${e.code}`; if (this.held.has(k)) this.release(k); };
    this.blur = () => { for (const k of [...this.held.keys()]) this.release(k); };
    this.fit = () => { this.drawKeys(); };
    window.addEventListener('keyup', this.up, true);
    window.addEventListener('blur', this.blur);
    window.addEventListener('resize', this.fit);
    // Le scritte sui tasti seguono la tastiera vera del giocatore (dove il browser lo permette)
    const kb = navigator.keyboard;
    if (kb && kb.getLayoutMap) kb.getLayoutMap().then((m) => { if (this.closed) return; for (const c of [...MANUAL, ...Object.keys(PEDALS)]) if (m.get(c)) this.caps[c] = m.get(c).toUpperCase(); this.drawKeys(); }).catch(() => {});
  }

  cap(code) { return this.caps[code] || CAPS[code] || code.replace('Key', ''); }

  /* ---------- Telecamera ---------- */
  setView(i, snap = false) {
    this.view = i;
    const far = this.I.church.look.altarAt === 'crociera' ? [[3.0, 2.2, -7.4], [0, 3.4, 1.4], 74] : [[1.3, 2.3, -13], [0, 2.9, 1.4], 62];
    const at = { spalla: [[-0.86, 1.66, -0.86], [0.06, 0.5, 0.52], 54], occhi: [[0, 1.33, 0.2], [0, 0.42, 0.66], 64], navata: far }[VIEWS[i]];
    const G = this.O.group; G.updateWorldMatrix(true, false);
    this.setCamera(G.localToWorld(new THREE.Vector3(...at[0])), G.localToWorld(new THREE.Vector3(...at[1])), snap);
    this.game.cameraOverride.fov = at[2];
    this.eyes = VIEWS[i] === 'occhi';
  }

  /* ---------- Interfaccia ---------- */
  buildUi(name) {
    const el = (this.ui = document.createElement('div'));
    el.id = 'organ-ui';
    el.innerHTML = `<div class="og-top"><div class="og-name"><b>Organo a canne</b><span></span></div><button class="btn-ghost og-list-btn" data-og="list">Brani</button><button class="btn-ghost" data-og="view">Cambia vista</button><button class="btn-solid" data-og="exit">Alzati</button></div>
      <div class="og-pieces"><h3>Brani</h3><div class="og-scroll">${ORGAN_PIECES.map((p) => `<div class="og-piece" data-p="${p.id}"><b>${p.title}</b><small data-notr>${p.by}</small><i data-notr>${mmss(pieceSeconds(p))}</i><div><button data-og="listen" data-p="${p.id}">Ascolta</button><button data-og="follow" data-p="${p.id}">Segui le note</button></div></div>`).join('')}</div></div>
      <div class="og-desk"><div class="og-now hidden"><b></b><span></span><i><u></u></i><button class="btn-ghost" data-og="stop">Ferma</button></div>
        <div class="og-stops">${STOPS.map((s, i) => `<button class="og-stop" data-og="stopk" data-i="${i}"><u data-notr>${s.name}<em>${s.foot}</em></u><kbd data-notr>${(i + 1) % 10}</kbd></button>`).join('')}</div>
        <div class="og-board"><canvas class="og-lane"></canvas><div class="og-row"><button class="og-oct" data-og="down" aria-label="Ottava più grave">‹</button><div class="og-keys"></div><button class="og-oct" data-og="up" aria-label="Ottava più acuta">›</button></div></div>
        <div class="og-foot"><div class="og-peds"></div><p class="og-hint kb-only"><span><kbd data-notr>← →</kbd> <span>ottava</span></span><span><kbd data-notr>1-0</kbd> <span>registri</span></span><span><kbd data-notr>↑</kbd> <span>vista</span></span><span><kbd data-notr>Esc</kbd> <span>alzati</span></span></p></div></div>`;
    el.querySelector('.og-name span').textContent = name;
    document.body.appendChild(el);
    this.keysEl = el.querySelector('.og-keys'); this.pedsEl = el.querySelector('.og-peds'); this.lane = el.querySelector('.og-lane'); this.nowEl = el.querySelector('.og-now');
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-og]'); if (!b) return;
      const a = b.dataset.og; b.blur();
      if (a === 'exit') this.finish(true);
      else if (a === 'view') this.setView((this.view + 1) % VIEWS.length);
      else if (a === 'list') el.classList.toggle('show-list');
      else if (a === 'listen' || a === 'follow') { el.classList.remove('show-list'); this.begin(a, ORGAN_PIECES.find((p) => p.id === b.dataset.p)); }
      else if (a === 'stop') this.halt();
      else if (a === 'stopk') this.toggleStop(Number(b.dataset.i));
      else if (a === 'down') this.shift(-12); else if (a === 'up') this.shift(12);
    });
    // Più dita insieme sui tasti dello schermo; scivolando si passa al tasto accanto
    const hit = (e) => { const k = document.elementFromPoint(e.clientX, e.clientY); return k && k.closest ? k.closest('[data-n]') : null; };
    const play = (e, k) => { const id = `d:${e.pointerId}`, cur = this.held.get(id), n = k ? Number(k.dataset.n) : null, h = k && k.dataset.h; if (cur && cur.key === `${h}${n}`) return; if (cur) this.release(id); if (k) this.press(id, n, h, `${h}${n}`); };
    for (const box of [this.keysEl, this.pedsEl]) {
      box.addEventListener('pointerdown', (e) => { e.preventDefault(); if (e.target.releasePointerCapture && e.target.hasPointerCapture && e.target.hasPointerCapture(e.pointerId)) e.target.releasePointerCapture(e.pointerId); play(e, hit(e)); });
      box.addEventListener('pointermove', (e) => { if (e.buttons || this.held.has(`d:${e.pointerId}`)) play(e, hit(e)); });
      for (const t of ['pointerup', 'pointercancel', 'pointerleave']) box.addEventListener(t, (e) => this.release(`d:${e.pointerId}`));
    }
    this.drawKeys();
  }

  /** Tastiera e pedaliera sullo schermo: tre ottave (due su schermi stretti) attorno a quella dei tasti del computer. */
  drawKeys() {
    const narrow = window.innerWidth < 980, lo = (this.lo = narrow ? clamp(this.base, KEY_LO, 72) : clamp(this.base - 12, KEY_LO, 60)), hi = (this.hi = Math.min(KEY_HI, lo + (narrow ? 24 : 36)));
    const whites = []; for (let n = lo; n <= hi; n++) if (!isBlack(n)) whites.push(n);
    const w = 100 / whites.length, code = (n) => { const i = n - this.base; return i >= 0 && i < MANUAL.length ? this.cap(MANUAL[i]) : ''; };
    this.keyX = new Map();
    let html = '';
    whites.forEach((n, i) => { this.keyX.set(n, [(i + 0.5) * w, w]); html += `<div class="og-w" data-n="${n}" data-h="m" style="left:${i * w}%;width:${w}%"><kbd data-notr>${code(n)}</kbd>${n % 12 === 0 ? `<i data-notr>${n / 12 - 1}</i>` : ''}</div>`; });
    whites.forEach((n, i) => { if (n + 1 <= hi && isBlack(n + 1)) { this.keyX.set(n + 1, [(i + 1) * w, w * 0.6]); html += `<div class="og-b" data-n="${n + 1}" data-h="m" style="left:${(i + 1) * w - w * 0.3}%;width:${w * 0.6}%"><kbd data-notr>${code(n + 1)}</kbd></div>`; } });
    this.keysEl.innerHTML = html;
    this.pedsEl.innerHTML = Object.entries(PEDALS).map(([c, n]) => `<div class="og-p" data-n="${n}" data-h="p"><kbd data-notr>${this.cap(c)}</kbd></div>`).join('');
    this.ui.classList.toggle('narrow', narrow);
    const r = this.lane.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1); this.lane.width = Math.max(2, Math.round(r.width * dpr)); this.lane.height = Math.max(2, Math.round(r.height * dpr));
    for (const k of this.down.keys()) this.light(k, true);
    this.hintKey(true);
  }

  light(key, on) {
    const [m, n] = key.split(':'), e = (m === 'p' ? this.pedsEl : this.keysEl).querySelector(`[data-n="${n}"]`);
    if (e) e.classList.toggle('on', on);
  }

  shift(d) { const b = clamp(this.base + d, KEY_LO, 72); if (b === this.base) return; this.blur(); this.base = b; this.drawKeys(); audio.click(); }

  /* ---------- Registri ---------- */
  setStops(set) {
    this.on = new Set(set);
    this.synth.setStops(this.on);
    STOPS.forEach((s, i) => { this.O.stop(i, this.on.has(s.id)); this.ui.querySelector(`[data-og="stopk"][data-i="${i}"]`).classList.toggle('on', this.on.has(s.id)); });
    this.share({ s: [...this.on].join() });
  }

  toggleStop(i) {
    const id = STOPS[i].id, s = new Set(this.on);
    if (s.has(id)) s.delete(id); else s.add(id);
    audio.tone({ type: 'square', freq: 170, freqEnd: 90, dur: 0.05, gain: 0.03 });
    this.setStops(s);
  }

  /* ---------- Note ---------- */
  /** Tasto della consolle giù o su (h = 'r' | 'l' | 'p'), contando chi lo tiene. */
  key(h, n, on) {
    const m = HAND[h], k = `${m}:${n}`, c = (this.down.get(k) || 0) + (on ? 1 : -1);
    if (c > 0) this.down.set(k, c); else this.down.delete(k);
    if (on ? c === 1 : c <= 0) { this.O.key(m, n, on); this.light(k, on); }
  }

  /** Preme una nota (id = tasto del computer o dito). h: 'm' = manuali, 'p' = pedaliera. */
  press(id, n, h, key = '') {
    if (this.held.has(id)) return;
    if (h === 'p') { if (n < PED_LO || n > PED_HI) return; } else if (n < KEY_LO || n > KEY_HI) return;
    if (this.mode === 'listen') this.halt();
    // Segui le note: vale il nome della nota, in qualunque ottava; la canna che suona è quella dello spartito
    const F = this.follow; let hand = h === 'p' ? 'p' : n < 60 ? 'l' : 'r', note = n;
    if (F && h !== 'p' && !F.over) {
      const T = F.mel[F.i];
      if (T && (T.n - n) % 12 === 0) {
        note = T.n; hand = 'r'; if (!F.miss) F.ok++; F.miss = false; F.i++; this.hintKey();
        // In anticipo sul tempo: gli accordi saltati non partono tutti insieme
        if (F.pos < T.t) { while (F.k < F.rest.length && F.rest[F.k][0] < T.t - 0.3) F.k++; F.pos = T.t; }
      }
      else if (T) { F.miss = true; F.bad++; const e = this.keysEl.querySelector(`[data-n="${n}"]`); if (e) { e.classList.add('no'); setTimeout(() => e.classList.remove('no'), 260); } }
    }
    this.key(hand, note, true);
    this.held.set(id, { n: note, h: hand, key, v: this.synth.on(note, hand) });
    this.out.push([note, hand, 1, Math.round(this.t * 1000)]);
    if (this.mode === 'free') this.played = (this.played || 0) + 1;
  }

  release(id) {
    const o = this.held.get(id); if (!o) return;
    this.held.delete(id);
    this.key(o.h, o.n, false);
    this.synth.off(o.v);
    this.out.push([o.n, o.h, 0, Math.round(this.t * 1000)]);
  }

  onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || /^F\d/.test(e.key)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat) return;
    const c = e.code;
    if (c === 'Escape') { if (this.mode !== 'free') this.halt(); else this.finish(true); return; }
    if (c === 'ArrowLeft') return this.shift(-12);
    if (c === 'ArrowRight') return this.shift(12);
    if (c === 'ArrowUp' || c === 'ArrowDown') return this.setView((this.view + (c === 'ArrowUp' ? 1 : VIEWS.length - 1)) % VIEWS.length);
    const d = /^(?:Digit|Numpad)(\d)$/.exec(c);
    if (d) return this.toggleStop((Number(d[1]) + 9) % 10);
    const i = MANUAL.indexOf(c);
    if (i >= 0) return this.press(`k:${c}`, this.base + i, 'm');
    if (PEDALS[c]) this.press(`k:${c}`, PEDALS[c] + (e.shiftKey && isBlack(PEDALS[c] + 1) ? 1 : 0), 'p');
  }

  /* ---------- Brani ---------- */
  begin(mode, piece) {
    if (!piece) return;
    this.halt();
    this.mode = mode; this.piece = piece;
    this.setStops(piece.stops);
    this.nowEl.classList.remove('hidden');
    this.nowEl.querySelector('b').textContent = piece.title;
    this.nowEl.querySelector('span').textContent = mode === 'listen' ? 'Ascolta' : 'Segui le note';
    this.ui.classList.add('playing');
    if (mode === 'listen') { this.run = new Runner(piece, this.synth, (h, n, on) => this.key(h, n, on)); this.share({ b: piece.id }); } else {
      const mel = melodyOf(piece);
      this.follow = { mel, i: 0, ok: 0, bad: 0, miss: false, pos: -2, last: this.synth.c ? this.synth.c.currentTime : performance.now() / 1000, beat: 60 / (piece.bpm * FOLLOW_TEMPO), k: 0, q: [], rest: piece.notes.filter(([t, , n, h]) => h !== 'r' || !mel.some((m) => Math.abs(m.t - t) < 0.02 && m.n === n)) };
      // Ottava dei tasti: quella che copre più note della melodia (le altre si suonano nell'ottava accanto)
      let best = -1; for (const b of [48, 60, 72]) { const c = mel.filter((m) => m.n >= b && m.n < b + MANUAL.length).length; if (c > best) { best = c; this.base = b; } }
      this.drawKeys();
    }
  }

  /** Ferma il brano in corso e torna a suonare liberamente. */
  halt() {
    if (this.run) { this.run.stop(); this.run = null; this.share({ x: 1 }); }
    if (this.follow) { for (const o of this.follow.q) if (o[4]) this.key(o[3], o[2], false); this.synth.silence(); this.follow = null; this.hintKey(true); }
    this.blur();
    this.mode = 'free'; this.piece = null;
    this.nowEl.classList.add('hidden'); this.ui.classList.remove('playing');
    this.clearLane();
  }

  /** Dove si vede una nota della melodia da seguire: sempre su un tasto con la sua lettera. */
  fold(n) { while (n < this.base) n += 12; while (n >= this.base + MANUAL.length) n -= 12; return n; }

  /** Tasto da premere adesso (Segui le note). */
  hintKey() {
    for (const e of this.keysEl.querySelectorAll('.next')) e.classList.remove('next');
    const F = this.follow; if (!F || F.over) return;
    const T = F.mel[F.i]; if (!T) return;
    const e = this.keysEl.querySelector(`[data-n="${this.fold(T.n)}"]`); if (e) e.classList.add('next');
  }

  tickFollow() {
    const F = this.follow, now = this.synth.c ? this.synth.c.currentTime : performance.now() / 1000, T = F.mel[F.i];
    F.pos += Math.min(0.25, now - F.last) / F.beat; F.last = now;
    F.wait = !!T && F.pos >= T.t; if (F.wait) F.pos = T.t; // la musica aspetta la nota giusta
    const lim = F.wait ? T.t - 0.01 : F.pos;
    while (F.k < F.rest.length && F.rest[F.k][0] <= lim) { const [t, d, n, h] = F.rest[F.k++]; this.synth.play(n, h, 0, d * F.beat * 0.96); F.q.push([t, F.pos + d * 0.94, n, h, true]); this.key(h, n, true); }
    for (let k = F.q.length - 1; k >= 0; k--) if (F.pos >= F.q[k][1] || (F.wait && F.q[k][1] - F.pos < 0.2)) { this.key(F.q[k][3], F.q[k][2], false); F.q.splice(k, 1); }
    if (!T && F.pos > this.piece.len + 0.6 && !F.over) { F.over = true; this.score(F); }
  }

  /** Fine del brano: quante note giuste e, una volta al giorno, un po' di Felicità. */
  score(F) {
    const g = this.game, st = g.state, k = Math.round((F.ok / F.mel.length) * 100), title = this.piece.title;
    this.halt();
    const n = this.nowEl; n.classList.remove('hidden'); n.querySelector('b').textContent = title; n.querySelector('span').textContent = `Note giuste: ${k}%`; n.querySelector('u').style.width = `${k}%`;
    this.ui.classList.add('playing');
    if (k >= 60) { audio.confirm(); g.toast(k >= 90 ? 'Magnifico! La navata è rimasta in silenzio ad ascoltarti.' : 'Bravo! Alcuni fedeli si sono fermati ad ascoltarti.', 3400); } else g.toast('Brano finito: riprova con calma, la musica ti aspetta.', 3000);
    if (k >= 60 && st.daily.organ !== g.day) { st.daily.organ = g.day; st.changeHappiness(5, 'Hai suonato l\'organo'); }
  }

  /* ---------- Note che scendono sui tasti ---------- */
  clearLane() { const c = this.lane; c.getContext('2d').clearRect(0, 0, c.width, c.height); }

  drawLane() {
    const c = this.lane, x = c.getContext('2d'), W = c.width, H = c.height, pos = this.run ? this.run.pos : this.follow.pos, F = this.follow;
    x.clearRect(0, 0, W, H);
    const bar = (n, t, d, col, a, pick, mel) => {
      let m = mel ? this.fold(n) : n; while (m < this.lo) m += 12; while (m > this.hi) m -= 12;
      const k = this.keyX.get(m); if (!k) return;
      const y1 = H - ((t - pos) / LANE_BEATS) * H, h = (Math.max(0.12, d * 0.94) / LANE_BEATS) * H, w = (k[1] / 100) * W * (isBlack(m) ? 0.8 : 0.62);
      if (y1 < 0 || y1 - h > H) return;
      x.globalAlpha = a; x.fillStyle = col; x.beginPath(); if (x.roundRect) x.roundRect((k[0] / 100) * W - w / 2, y1 - h, w, h, Math.min(w / 3, 6)); else x.rect((k[0] / 100) * W - w / 2, y1 - h, w, h); x.fill();
      if (pick) { x.globalAlpha = 1; x.strokeStyle = '#fff6df'; x.lineWidth = Math.max(1.5, W / 700); x.stroke(); }
    };
    if (F) { for (const [t, d, n, h] of F.rest) if (h !== 'p' && t < pos + LANE_BEATS && t + d > pos) bar(n, t, d, '#8fb7c9', 0.28); for (let i = F.i; i < F.mel.length; i++) { const m = F.mel[i]; if (m.t > pos + LANE_BEATS) break; bar(m.n, m.t, m.d, '#f0b43c', i === F.i ? 1 : 0.78, i === F.i, true); } } else for (const [t, d, n, h] of this.run.piece.notes) { if (t > pos + LANE_BEATS) break; if (h !== 'p' && t + d > pos) bar(n, t, d, h === 'r' ? '#f0b43c' : '#8fb7c9', h === 'r' ? 0.9 : 0.6); }
    x.globalAlpha = 1;
  }

  /* ---------- Ciclo ---------- */
  update(dt) {
    super.update(dt);
    if (this.run && !this.run.update()) this.halt();
    if (this.follow) this.tickFollow();
    if (this.run || this.follow) { this.drawLane(); this.nowEl.querySelector('u').style.width = `${clamp(((this.run ? this.run.pos : this.follow.pos) / this.piece.len) * 100, 0, 100).toFixed(1)}%`; }
    const R = [], L = []; for (const k of this.down.keys()) { const [m, n] = k.split(':'); if (m === '1') R.push(Number(n)); else if (m === '0') L.push(Number(n)); }
    this.O.reach('L', 1, R, dt); this.O.reach('R', 0, L, dt);
    // Suonando a lungo per conto proprio ci si rasserena (una volta al giorno)
    const g = this.game; if (this.played > 40 && g.state.daily.organ !== g.day) { g.state.daily.organ = g.day; g.state.changeHappiness(3, 'Hai suonato l\'organo'); }
    if (this.out.length && (this.outT = (this.outT || 0) + dt) > 0.15) { this.outT = 0; const n = this.out.splice(0, 24), t0 = n[0][3]; this.share({ n: n.map((a) => [a[0], a[1], a[2], a[3] - t0]) }); }
  }

  /** Quello che suoni arriva agli amici nella stessa chiesa. */
  share(d) { if (!multiplayer.inRoom) return; const to = friendsHere(this.game).map((f) => f.id); if (to.length) multiplayer.sendEvent('organo', d, to); }

  dispose() {
    if (this.closed) return;
    this.closed = true;
    this.halt();
    this.share({ x: 1 });
    window.removeEventListener('keyup', this.up, true); window.removeEventListener('blur', this.blur); window.removeEventListener('resize', this.fit);
    STOPS.forEach((s, i) => this.O.stop(i, false));
    this.O.release();
    this.synth.dispose();
    const p = this.game.player;
    if (p.animator.toolGrips === this.grips) p.animator.toolGrips = null;
    for (const o of this.hidden) o.visible = true;
    p.workState = null;
    this.ui.remove();
    super.dispose();
  }
}

/* =====================================================================
   L'organo suonato da un amico
   ===================================================================== */
export class OrganEcho {
  constructor(organ) { this.O = organ; this.synth = null; this.voices = new Map(); this.run = null; this.queue = []; this.idle = 0; }

  key(h, n, on) { this.O.key(HAND[h], n, on); }

  receive(d) {
    if (!this.synth) this.synth = new OrganSynth();
    this.idle = 0;
    if (typeof d.s === 'string') { const s = d.s.split(',').filter((x) => STOPS.some((o) => o.id === x)); this.synth.setStops(s); STOPS.forEach((o, i) => this.O.stop(i, s.includes(o.id))); }
    if (d.x) { if (this.run) this.run.stop(); this.run = null; this.hush(); }
    if (typeof d.b === 'string') { const p = ORGAN_PIECES.find((q) => q.id === d.b); if (p) { if (this.run) this.run.stop(); this.hush(); this.run = new Runner(p, this.synth, (h, n, on) => this.key(h, n, on)); } }
    if (Array.isArray(d.n)) { const now = performance.now(); for (const a of d.n.slice(0, 24)) { if (!Array.isArray(a)) continue; const n = Math.round(Number(a[0])), h = a[1]; if (!(n >= KEY_LO && n <= KEY_HI) || !(h in HAND)) continue; this.queue.push([now + clamp(Number(a[3]) || 0, 0, 600), n, h, !!a[2]]); } }
  }

  hush() { for (const [k, v] of this.voices) { const [h, n] = k.split(':'); this.synth.off(v); this.key(h, Number(n), false); } this.voices.clear(); this.queue.length = 0; }

  update(dt) {
    if (!this.synth) return;
    if (this.run) { this.idle = 0; if (!this.run.update()) this.run = null; }
    const now = performance.now();
    while (this.queue.length && this.queue[0][0] <= now) {
      const [, n, h, on] = this.queue.shift(), k = `${h}:${n}`, v = this.voices.get(k);
      if (v) { this.synth.off(v); this.voices.delete(k); this.key(h, n, false); }
      if (on) { this.voices.set(k, this.synth.on(n, h) || {}); this.key(h, n, true); }
    }
    if ((this.idle += dt) > 20) this.dispose(); // l'amico si è alzato o è uscito
  }

  dispose() { if (!this.synth) return; if (this.run) this.run.stop(); this.run = null; this.hush(); this.O.release(); this.synth.dispose(); this.synth = null; }
}
