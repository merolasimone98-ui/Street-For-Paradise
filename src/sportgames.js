// Minigiochi sportivi "arcade" a schermo intero (canvas 2D, tempo reale): tennis, pallavolo, scherma, calcetto e calcio.
// Ogni partita: conto alla rovescia, tabellone in stile TV, avversario bot con abilità 0..1, esito {win, a, b}.
import { audio } from './audio.js';
import { tr } from './i18n.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const hex = (c) => `#${(c >>> 0).toString(16).padStart(6, '0')}`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/**
 * Curva di difficoltà progressiva comune a tutti gli sport: l'abilità del bot parte dalla difficoltà scelta,
 * sale quando il giocatore è in vantaggio (fino a +0,12) e con l'avanzare della partita (+0,05), cala appena se il
 * giocatore è indietro (al massimo −0,06: mai impossibile, mai regalata) e per qualche secondo dopo un errore del
 * giocatore il bot attacca di più (+0,08). Le finali per il titolo sono un po' più dure (+0,04).
 */
export class AdaptiveSkill {
  constructor(base, round = '') {
    this.base = clamp(base, 0, 1);
    this.bonus = /finale/i.test(round) && !/3/.test(round) ? 0.04 : 0;
    this.punishT = 0;
  }

  /** Errore del giocatore: il bot ne approfitta per `seconds` secondi. */
  punish(seconds = 4) { this.punishT = Math.max(this.punishT, seconds); }

  tick(dt) { this.punishT = Math.max(0, this.punishT - dt); }

  /** a = punti del giocatore, b = punti del bot, progress = avanzamento della partita 0..1. */
  value(a = 0, b = 0, progress = 0) {
    const lead = Math.tanh((a - b) / 2.5);
    const adj = lead > 0 ? lead * 0.12 : lead * 0.06;
    return clamp(this.base + this.bonus + adj + clamp(progress, 0, 1) * 0.05 + (this.punishT > 0 ? 0.08 : 0), 0.05, 0.99);
  }
}

/** Avvia una partita e risolve con { win, a, b } (a = giocatore, b = avversario). */
export function playArcade(sport, opts) {
  return new Promise((resolve) => {
    const make = { tennis: () => new Tennis(opts), pallavolo: () => new Volley(opts), scherma: () => new Fencing(opts), calcetto: () => new Football(opts, false), calcio: () => new Football(opts, true) }[sport];
    new ArcadeRunner(make(), opts, resolve);
  });
}

/* =====================================================================
   Contenitore: overlay, input, ciclo in tempo reale, conto alla rovescia, fine partita
   ===================================================================== */
class ArcadeRunner {
  constructor(game, opts, resolve) {
    this.g = game;
    this.opts = opts;
    this.resolve = resolve;
    this.root = document.createElement('div');
    this.root.id = 'arcade';
    this.root.innerHTML = `
      <div class="arc-board">
        <div class="arc-team a"><i style="background:${game.colorA}"></i><b class="arc-na" data-notr>${esc(game.nameA)}</b></div>
        <div class="arc-score"><b class="arc-sa">0</b><span>-</span><b class="arc-sb">0</b></div>
        <div class="arc-team b"><b class="arc-nb" data-notr>${esc(game.nameB)}</b><i style="background:${game.colorB}"></i></div>
        <div class="arc-info"></div>
      </div>
      <div class="arc-title">${esc(opts.title || '')}</div>
      <canvas class="arc-canvas"></canvas>
      <div class="arc-msg hidden"></div>
      <div class="arc-help"><i class="arc-ht">${game.help}</i> · <span>ESC ×2 = ritirati</span></div>`;
    document.body.appendChild(this.root);
    this.canvas = this.root.querySelector('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.el = {
      sa: this.root.querySelector('.arc-sa'), sb: this.root.querySelector('.arc-sb'),
      info: this.root.querySelector('.arc-info'), msg: this.root.querySelector('.arc-msg'),
      help: this.root.querySelector('.arc-help'), helpText: this.root.querySelector('.arc-ht'),
    };
    this.helpShown = game.help;
    this.keys = new Set();
    this.pressed = new Set();
    this.escT = 0;
    if (location.hash.includes('debug')) window.sfpArcade = this; // ispezione con #debug
    this.phase = 'count';
    this.t = 0;
    this.msgT = 0;
    this.input = {
      down: (...codes) => codes.some((c) => this.keys.has(c)),
      pressed: (...codes) => codes.some((c) => this.pressed.has(c)),
    };
    game.api = { message: (text, ms = 1200) => this.message(text, ms) };
    this.onKeyDown = (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      if (e.code === 'Escape') {
        e.preventDefault();
        if (this.escT > 0) this.finish(true);
        else { this.escT = 2; this.message(tr('Premi di nuovo ESC per ritirarti'), 1600); }
        return;
      }
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
    };
    this.onKeyUp = (e) => this.keys.delete(e.code);
    this.onBlur = () => this.keys.clear();
    this.onMouse = (e) => { if (e.button === 0) this.pressed.add('Mouse0'); };
    window.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('keyup', this.onKeyUp, true);
    window.addEventListener('blur', this.onBlur);
    this.canvas.addEventListener('pointerdown', this.onMouse);
    this.onResize = () => this.resize();
    window.addEventListener('resize', this.onResize);
    this.resize();
    audio.whistle(0.5);
    this.last = performance.now();
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  resize() {
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const r = this.canvas.getBoundingClientRect();
    this.W = Math.max(320, r.width);
    this.H = Math.max(240, r.height);
    this.canvas.width = Math.round(this.W * dpr);
    this.canvas.height = Math.round(this.H * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  message(text, ms = 1200) {
    this.el.msg.textContent = text;
    this.el.msg.classList.remove('hidden');
    this.msgT = ms / 1000;
  }

  frame(now) {
    if (this.done) return;
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.t += dt;
    if (this.escT > 0) this.escT -= dt;
    if (this.msgT > 0) { this.msgT -= dt; if (this.msgT <= 0) this.el.msg.classList.add('hidden'); }
    const g = this.g;
    if (this.phase === 'count') {
      const n = 3 - Math.floor(this.t);
      const label = n > 0 ? String(n) : tr(g.goLabel || 'VIA!');
      if (label !== this.lastCount) {
        this.lastCount = label;
        this.message(label, 900);
        if (n > 0) audio.beep(660); else audio.whistle(0.6);
      }
      if (this.t >= 3.2) { this.phase = 'play'; this.pressed.clear(); }
    } else if (this.phase === 'play') {
      g.update(dt, this.input);
      if (g.over) {
        this.phase = 'end';
        this.endT = 0;
        const r = g.result();
        audio.whistle(1.2);
        if (r.win) audio.cheer();
        this.message(r.win ? tr('VITTORIA!') : tr('SCONFITTA'), 2400);
      }
    } else if (this.phase === 'end') {
      this.endT += dt;
      if (g.updateEnd) g.updateEnd(dt);
      if (this.endT > 2.6) this.finish(false);
    }
    this.el.sa.textContent = g.scoreA;
    this.el.sb.textContent = g.scoreB;
    this.el.info.textContent = g.info ? g.info() : '';
    // Comandi che cambiano durante la partita (calcio: portiere guidato dal giocatore)
    if (g.helpNow) {
      const h = g.helpNow();
      if (h !== this.helpShown) {
        this.helpShown = h;
        this.el.helpText.textContent = h;
        this.el.help.classList.toggle('hot', h !== g.help);
      }
    }
    g.draw(this.ctx, this.W, this.H, this.t);
    this.pressed.clear();
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  finish(forfeit) {
    if (this.done) return;
    this.done = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('keyup', this.onKeyUp, true);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('resize', this.onResize);
    this.canvas.removeEventListener('pointerdown', this.onMouse);
    if (forfeit && this.g.onForfeit) this.g.onForfeit(); // sfida tra amici: l'amico vince a tavolino
    if (this.g.dispose) this.g.dispose();
    this.root.remove();
    const r = forfeit ? { win: false, a: this.g.scoreA, b: Math.max(this.g.scoreB, this.g.scoreA + 1), forfeit: true } : this.g.result();
    this.resolve(r);
  }
}

/** Disegna un atleta stilizzato visto di lato (scherma, pallavolo). */
function sideAthlete(c, x, y, s, { shirt, pants, skin = '#e0b48c', face = 1, pose = 'idle', t = 0, mask = false }) {
  c.save();
  c.translate(x, y);
  c.scale(face * s, s);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  const step = pose === 'run' ? Math.sin(t * 14) * 0.25 : 0;
  // Gambe
  c.strokeStyle = pants;
  c.lineWidth = 0.17;
  if (pose === 'lunge') {
    c.beginPath(); c.moveTo(0, -0.95); c.lineTo(0.55, -0.45); c.lineTo(0.7, 0); c.stroke();
    c.beginPath(); c.moveTo(0, -0.95); c.lineTo(-0.55, -0.35); c.lineTo(-0.85, 0); c.stroke();
  } else if (pose === 'guard') {
    c.beginPath(); c.moveTo(0, -0.95); c.lineTo(0.3, -0.5); c.lineTo(0.35, 0); c.stroke();
    c.beginPath(); c.moveTo(0, -0.95); c.lineTo(-0.25, -0.5); c.lineTo(-0.35, 0); c.stroke();
  } else if (pose === 'jump') {
    c.beginPath(); c.moveTo(0, -0.95); c.lineTo(0.15, -0.5); c.lineTo(0.05, -0.1); c.stroke();
    c.beginPath(); c.moveTo(0, -0.95); c.lineTo(-0.2, -0.55); c.lineTo(-0.1, -0.15); c.stroke();
  } else {
    c.beginPath(); c.moveTo(0, -0.95); c.lineTo(0.12 + step, -0.48); c.lineTo(0.1 + step * 1.4, 0); c.stroke();
    c.beginPath(); c.moveTo(0, -0.95); c.lineTo(-0.12 - step, -0.48); c.lineTo(-0.1 - step * 1.4, 0); c.stroke();
  }
  // Busto
  c.fillStyle = shirt;
  c.beginPath();
  c.moveTo(-0.2, -0.95); c.lineTo(0.2, -0.95); c.lineTo(0.24, -1.5); c.lineTo(-0.24, -1.5); c.closePath();
  c.fill();
  // Testa (o maschera da scherma)
  c.fillStyle = mask ? '#1d1f24' : skin;
  c.beginPath(); c.arc(0.02, -1.68, 0.15, 0, Math.PI * 2); c.fill();
  if (mask) { c.strokeStyle = '#cfd3d8'; c.lineWidth = 0.03; c.beginPath(); c.arc(0.02, -1.68, 0.15, -0.9, 0.9); c.stroke(); }
  c.restore();
}

/* =====================================================================
   TENNIS (vista dall'alto in prospettiva, giocatore in basso)
   Sfida tra amici (opts.net = DuelMatch): ognuno si vede in basso e vede l'amico in alto, a specchio. Chi colpisce
   manda la palla appena partita dalla racchetta (evento `th`); il punto lo decide chi la riceve (evento `tp`), così
   il punteggio è lo stesso per tutti e due. Il servizio si alterna con il numero del punto (chi sfida serve il primo).
   ===================================================================== */
const TG = 9.8;
const r3 = (v) => Math.round(v * 1000) / 1000;
class Tennis {
  constructor(opts) {
    this.ad = new AdaptiveSkill(opts.skill, opts.round);
    this.net = opts.net || null;
    this.nameA = opts.playerName;
    this.nameB = this.net ? this.net.rivalName : opts.away.name;
    this.colorA = '#f0b43c';
    this.colorB = '#5cc8ff';
    this.help = 'A/D (←/→) muovi · W/S avanti/indietro · SPAZIO colpisci (tieni A o D per angolare il tiro)';
    this.goLabel = 'GIOCO!';
    this.L = 11.9;
    this.HW = 4.11;
    this.scoreA = 0;
    this.scoreB = 0;
    this.me = { x: 0, z: 12.4, swing: 0, side: 1 };
    this.bot = { x: 0, z: -12.4, swing: 0, side: -1, delay: 0 };
    this.server = Math.random() < 0.5 ? 'me' : 'bot';
    this.trail = [];
    this.newPoint();
    if (this.net) this.net.listen((k, d) => { if (k === 'th') this.onHit(d); else if (k === 'tp') this.applyPoint(d); });
  }

  info() { return tr('Primo a 5 punti'); }

  get skill() { return this.ad.value(this.scoreA, this.scoreB, Math.max(this.scoreA, this.scoreB) / 5); }

  newPoint() {
    this.pointNo = this.scoreA + this.scoreB;
    if (this.net) this.server = (this.pointNo % 2 === 0) === (this.net.role === 'a') ? 'me' : 'bot';
    this.me.x = 0; this.me.z = 12.4; this.bot.x = 0; this.bot.z = -12.4;
    const s = this.server === 'me' ? this.me : this.bot;
    this.ball = { x: s.x + 0.4 * s.side, z: s.z - 0.2 * s.side, h: 2.5, vx: 0, vz: 0, vh: 0 };
    this.phase = 'serve';
    this.serveT = 0;
    this.lastHitter = null;
    this.bounces = 0;
    this.bounceSide = 0;
    this.crossedNet = false;
    this.trail.length = 0;
  }

  /** Calcola la traiettoria verso (tx, tz) con un tempo di volo che superi la rete. */
  launch(tx, tz, T) {
    const b = this.ball;
    for (let k = 0; k < 14; k++) {
      const vx = (tx - b.x) / T, vz = (tz - b.z) / T;
      const vh = (0 - b.h + 0.5 * TG * T * T) / T;
      const tn = vz !== 0 ? -b.z / vz : -1;
      const hn = tn > 0 && tn < T ? b.h + vh * tn - 0.5 * TG * tn * tn : 9;
      if (hn > 1.05 || k === 13) { b.vx = vx; b.vz = vz; b.vh = vh; return; }
      T += 0.06;
    }
  }

  hit(who, quality = 1, aim = 0) {
    const toward = who === 'me' ? -1 : 1;
    const b = this.ball;
    const wasServe = this.phase === 'serve';
    let tx, tz, T;
    if (this.phase === 'serve') {
      tx = clamp(aim * 2.6 + rand(-1, 1), -3.6, 3.6);
      tz = toward * rand(3.2, 6.1);
      T = who === 'bot' ? 0.88 - this.skill * 0.18 : 0.85;
    } else {
      tx = aim !== 0 ? aim * rand(2.6, 3.7) : clamp(-(b.x) * 0.35 + rand(-2.6, 2.6), -3.7, 3.7);
      tz = toward * rand(6.5, 10.8);
      T = who === 'bot' ? 1.08 - this.skill * 0.32 + rand(-0.05, 0.08) : 1.0 + rand(-0.06, 0.08);
    }
    // Errori: colpo sporco (giocatore lontano dalla palla) o sbaglio del bot
    const err = who === 'bot' ? Math.random() < 0.16 - this.skill * 0.13 : quality < 0.35 && Math.random() < 0.55;
    if (err) {
      if (Math.random() < 0.5) tx = Math.sign(tx || 1) * rand(4.5, 5.6);
      else tz = toward * rand(12.4, 13.4);
    }
    tx += (1 - quality) * rand(-1.2, 1.2);
    this.launch(tx, tz, T);
    this.phase = 'rally';
    this.lastHitter = who;
    this.bounces = 0;
    this.bounceSide = 0;
    this.crossedNet = false;
    audio.racket();
    // Sfida: la palla appena colpita va all'amico (nel suo campo è dall'altra parte della rete)
    if (this.net && who === 'me') this.net.send('th', { n: this.pointNo, b: [r3(b.x), r3(b.z), r3(b.h), r3(b.vx), r3(b.vz), r3(b.vh)], sv: wasServe ? 1 : 0 });
  }

  point(winner, msg) {
    if (this.phase === 'point' || this.over) return;
    // Sfida: il punto lo decide chi riceve la palla; sui tuoi colpi decide l'amico (evento tp)
    if (this.net && this.lastHitter !== 'bot') return;
    this.phase = 'point';
    this.pointT = 0;
    if (winner === 'me') this.scoreA++; else this.scoreB++;
    // Punto perso per un proprio errore (rete, fuori): il bot ne approfitta
    if (winner === 'bot' && this.lastHitter === 'me') this.ad.punish(5);
    this.api.message(tr(msg), 1100);
    if (winner === 'me') audio.cheer();
    if (this.net) this.net.send('tp', { n: this.pointNo, a: this.scoreA, b: this.scoreB, m: msg });
    this.checkOver();
    this.server = this.server === 'me' ? 'bot' : 'me';
  }

  checkOver() {
    const a = this.scoreA, b = this.scoreB;
    if ((a >= 5 || b >= 5) && (Math.abs(a - b) >= 2 || a >= 9 || b >= 9)) this.over = true;
  }

  /** Sfida: colpo dell'amico. La palla riparte dalla sua racchetta (a specchio), già in volo da metà del ritardo. */
  onHit(d) {
    if (this.over) return;
    if (this.phase === 'point') {
      // L'amico serve il punto successivo mentre qui il precedente si sta ancora chiudendo
      if (d.n !== this.scoreA + this.scoreB) return;
      this.newPoint();
    }
    if (d.n !== this.pointNo) return;
    const [x, z, h, vx, vz, vh] = d.b;
    Object.assign(this.ball, { x: -x, z: -z, h, vx: -vx, vz: -vz, vh });
    this.phase = 'rally';
    this.lastHitter = 'bot';
    this.bounces = 0;
    this.bounceSide = 0;
    this.crossedNet = false;
    this.trail.length = 0;
    this.bot.swing = 0.32;
    audio.racket();
    const lag = this.net.lag();
    for (let t = 0; t < lag && this.phase === 'rally'; t += 1 / 120) this.physics(1 / 120);
  }

  /** Sfida: punto deciso dall'amico sui tuoi colpi (a = i suoi punti, b = i tuoi). */
  applyPoint(d) {
    if (this.over || d.n !== this.pointNo || this.phase === 'point') return;
    const won = d.b > this.scoreA;
    this.phase = 'point';
    this.pointT = 0;
    this.scoreA = d.b;
    this.scoreB = d.a;
    if (this.api) this.api.message(tr(d.m), 1100);
    if (won) audio.cheer();
    this.checkOver();
  }

  /** Sfida: l'amico si muove come nel suo campo, visto a specchio; il tuo stato va a lui con lo stato di rete. */
  syncRival(dt) {
    const sg = this.net.rivalSport('tn');
    const bot = this.bot;
    if (sg) {
      const k = 1 - Math.exp(-12 * dt);
      bot.x += (-sg.x - bot.x) * k;
      bot.z += (-sg.z - bot.z) * k;
      bot.swing = Math.max(bot.swing, sg.w * 0.32);
    }
    this.net.setState({ k: 'tn', x: Math.round(this.me.x * 100) / 100, z: Math.round(this.me.z * 100) / 100, w: Math.round((this.me.swing / 0.32) * 100) / 100 });
  }

  onForfeit() { if (this.net) this.net.forfeit(); }

  dispose() { if (this.net) this.net.listen(null); }

  reach(p) {
    const b = this.ball;
    const dx = b.x - p.x, dz = b.z - p.z;
    return { d: Math.hypot(dx, dz * 0.8), ok: Math.abs(dx) < 1.6 && Math.abs(dz) < 1.3 && b.h < 2.9 };
  }

  update(dt, inp) {
    const me = this.me, bot = this.bot, b = this.ball;
    const net = this.net;
    if (net && !this.over && net.rivalGone) {
      // L'amico si è ritirato o ha lasciato il centro sportivo: vinci a tavolino
      this.over = true;
      this.rivalLeft = true;
      if (this.api) this.api.message(tr('L\'avversario si è ritirato'), 2200);
      return;
    }
    this.ad.tick(dt);
    // Giocatore
    const sx = (inp.down('KeyD', 'ArrowRight') ? 1 : 0) - (inp.down('KeyA', 'ArrowLeft') ? 1 : 0);
    const sz = (inp.down('KeyS', 'ArrowDown') ? 1 : 0) - (inp.down('KeyW', 'ArrowUp') ? 1 : 0);
    if (!(this.phase === 'serve' && this.server === 'me')) {
      me.x = clamp(me.x + sx * 6.2 * dt, -7, 7);
      me.z = clamp(me.z + sz * 5 * dt, 1.8, 14.5);
    }
    me.swing = Math.max(0, me.swing - dt);
    bot.swing = Math.max(0, bot.swing - dt);
    if (inp.pressed('Space', 'Mouse0') && me.swing <= 0) me.swing = 0.32;
    if (net) this.syncRival(dt);

    if (this.phase === 'serve') {
      this.serveT += dt;
      b.h = 2.4 + Math.sin(Math.min(1, this.serveT) * Math.PI) * 0.8;
      if (this.server === 'me') {
        b.x = me.x + 0.4; b.z = me.z - 0.2;
        // In sfida dopo 8 s il servizio parte da solo (l'amico non resta ad aspettare)
        if (net && this.serveT > 8 && me.swing <= 0) me.swing = 0.32;
        if (me.swing > 0.25 && this.serveT > 0.3) this.hit('me', 1, sx);
      } else {
        b.x = bot.x - 0.4; b.z = bot.z + 0.2;
        if (!net && this.serveT > 1.1) { bot.swing = 0.32; this.hit('bot', 1, rand(-1, 1)); }
      }
      return;
    }
    if (this.phase === 'point') {
      this.pointT += dt;
      this.physics(dt);
      if (this.pointT > 1.5 && !this.over) this.newPoint();
      return;
    }
    // Bot: si sposta verso il punto di arrivo previsto (in sfida l'avversario è l'amico: lo muove syncRival)
    if (net) bot.delay = 0;
    else if (b.vz < 0) {
      bot.delay += dt;
      if (bot.delay > Math.max(0.04, 0.22 - this.skill * 0.17)) {
        const tt = Math.max(0, (bot.z - b.z) / b.vz);
        const target = clamp(b.x + b.vx * tt, -7, 7) + 0.35;
        const sp = 4 + this.skill * 3.4;
        bot.x += clamp(target - bot.x, -sp * dt, sp * dt);
      }
      bot.z += clamp(-12.2 - bot.z, -3 * dt, 3 * dt);
    } else {
      bot.delay = 0;
      bot.x += clamp(0 - bot.x, -2 * dt, 2 * dt);
    }
    // Colpi
    if (this.lastHitter !== 'me' && b.vz > 0) {
      const r = this.reach(me);
      if (r.ok && me.swing > 0.05) this.hit('me', clamp(1.25 - r.d * 0.6, 0, 1), sx);
    }
    if (!net && this.lastHitter !== 'bot' && b.vz < 0) {
      const r = this.reach(bot);
      const whiff = r.d > 1.15 && Math.random() < (1 - this.skill) * 0.45;
      if (r.ok && r.d < 1.45 && !whiff && b.z > bot.z - 0.6) {
        bot.swing = 0.32;
        // I bot bravi giocano lontano dal giocatore (lato opposto del campo)
        const away = -Math.sign(this.me.x || rand(-1, 1));
        const aim = Math.random() < this.skill * 0.6 ? away * rand(0.6, 1) : rand(-1, 1) * (0.4 + this.skill * 0.6);
        this.hit('bot', 1, aim);
      }
    }
    this.physics(dt);
  }

  physics(dt) {
    const b = this.ball;
    const pz = b.z;
    b.x += b.vx * dt; b.z += b.vz * dt; b.h += b.vh * dt; b.vh -= TG * dt;
    this.trail.unshift({ x: b.x, z: b.z, h: b.h });
    if (this.trail.length > 8) this.trail.pop();
    if (this.phase !== 'rally') {
      if (b.h < 0) { b.h = 0; b.vh = -b.vh * 0.55; b.vx *= 0.8; b.vz *= 0.8; }
      return;
    }
    // Rete
    if (Math.sign(pz) !== Math.sign(b.z) && pz !== 0) {
      if (b.h < 0.95) {
        b.vz = -b.vz * 0.1; b.vx *= 0.3; b.z = pz;
        audio.ballBounce(0.5);
        this.point(this.lastHitter === 'me' ? 'bot' : 'me', 'Rete!');
        return;
      }
      this.crossedNet = true;
    }
    if (b.h <= 0 && b.vh < 0) {
      b.h = 0;
      b.vh = -b.vh * 0.62;
      b.vx *= 0.85; b.vz *= 0.85;
      audio.ballBounce(0.7);
      const side = b.z > 0 ? 'me' : 'bot';
      const target = this.lastHitter === 'me' ? 'bot' : 'me';
      if (this.bounces === 0) {
        const inside = Math.abs(b.x) <= this.HW + 0.05 && Math.abs(b.z) <= this.L + 0.05 && side === target;
        if (!inside) { this.point(target, 'Fuori!'); return; }
      } else if (side === target) {
        this.point(this.lastHitter, 'Doppio rimbalzo!');
        return;
      }
      this.bounces++;
    }
    if (this.bounces >= 1 && (Math.abs(b.z) > 18 || Math.abs(b.x) > 11)) this.point(this.lastHitter, 'Punto!');
  }

  result() {
    if (this.rivalLeft) return { win: true, a: this.scoreA, b: this.scoreB, rivalLeft: true };
    return { win: this.scoreA > this.scoreB, a: this.scoreA, b: this.scoreB };
  }

  draw(c, W, H, t) {
    const K = Math.min(H * 1.12, W * 0.95);
    const proj = (x, z, h = 0) => {
      const D = 26 - z;
      const s = K / D;
      return { x: W / 2 + x * s, y: H * 0.17 + (9 - h) * s, s };
    };
    // Sfondo: tribune e prato
    const sky = c.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#1b2836'); sky.addColorStop(0.35, '#26394a'); sky.addColorStop(1, '#2f5a3a');
    c.fillStyle = sky; c.fillRect(0, 0, W, H);
    c.fillStyle = '#2a4f6b';
    const quad = (pts, col) => { c.fillStyle = col; c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.closePath(); c.fill(); };
    quad([proj(-9, -16), proj(9, -16), proj(9, 16), proj(-9, 16)], '#3e6f8a');
    quad([proj(-this.HW - 1.37, -this.L), proj(this.HW + 1.37, -this.L), proj(this.HW + 1.37, this.L), proj(-this.HW - 1.37, this.L)], '#2c5ea8');
    // Linee
    c.strokeStyle = 'rgba(255,255,255,0.92)';
    const line = (x1, z1, x2, z2) => { const a = proj(x1, z1), b = proj(x2, z2); c.lineWidth = Math.max(1.2, 0.06 * (a.s + b.s) / 2); c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); };
    const L = this.L, HW = this.HW, DW = HW + 1.37;
    line(-DW, -L, DW, -L); line(-DW, L, DW, L);
    line(-DW, -L, -DW, L); line(DW, -L, DW, L);
    line(-HW, -L, -HW, L); line(HW, -L, HW, L);
    line(-HW, -6.4, HW, -6.4); line(-HW, 6.4, HW, 6.4);
    line(0, -6.4, 0, 6.4);
    // Ordine di disegno: lontano → vicino
    const drawPlayer = (p, col, shirt) => {
      const q = proj(p.x, p.z);
      const s = q.s;
      c.fillStyle = 'rgba(0,0,0,0.3)';
      c.beginPath(); c.ellipse(q.x, q.y, 0.45 * s, 0.16 * s, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#20252b';
      c.fillRect(q.x - 0.18 * s, q.y - 0.95 * s, 0.14 * s, 0.95 * s);
      c.fillRect(q.x + 0.04 * s, q.y - 0.95 * s, 0.14 * s, 0.95 * s);
      c.fillStyle = shirt;
      c.fillRect(q.x - 0.26 * s, q.y - 1.55 * s, 0.52 * s, 0.62 * s);
      c.fillStyle = '#e0b48c';
      c.beginPath(); c.arc(q.x, q.y - 1.72 * s, 0.17 * s, 0, Math.PI * 2); c.fill();
      // Racchetta
      const sw = p.swing > 0 ? (0.32 - p.swing) / 0.32 : 0;
      const ang = -0.6 + sw * 2.4;
      const rx = q.x + 0.3 * s + Math.cos(ang) * 0.55 * s, ry = q.y - 1.3 * s - Math.sin(ang) * 0.55 * s;
      c.strokeStyle = col; c.lineWidth = Math.max(1.5, 0.05 * s);
      c.beginPath(); c.moveTo(q.x + 0.26 * s, q.y - 1.25 * s); c.lineTo(rx, ry); c.stroke();
      c.beginPath(); c.ellipse(rx, ry, 0.16 * s, 0.2 * s, ang, 0, Math.PI * 2); c.stroke();
    };
    const drawNet = () => {
      const a = proj(-DW - 0.4, 0, 0), b = proj(DW + 0.4, 0, 0), at = proj(-DW - 0.4, 0, 1.07), bt = proj(DW + 0.4, 0, 0.92);
      c.fillStyle = 'rgba(20,20,24,0.55)';
      c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.lineTo(bt.x, bt.y); c.lineTo(at.x, at.y); c.closePath(); c.fill();
      c.strokeStyle = '#f4f4f4'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(at.x, at.y); c.lineTo(bt.x, bt.y); c.stroke();
      c.fillStyle = '#ccc'; c.fillRect(a.x - 2, at.y, 4, a.y - at.y); c.fillRect(b.x - 2, bt.y, 4, b.y - bt.y);
    };
    const drawBall = () => {
      const b = this.ball;
      const g0 = proj(b.x, b.z, 0), q = proj(b.x, b.z, b.h);
      c.fillStyle = 'rgba(0,0,0,0.35)';
      c.beginPath(); c.ellipse(g0.x, g0.y, Math.max(3, 0.12 * g0.s), Math.max(1.5, 0.05 * g0.s), 0, 0, Math.PI * 2); c.fill();
      this.trail.forEach((p, i) => {
        const tq = proj(p.x, p.z, p.h);
        c.fillStyle = `rgba(220,255,90,${0.25 - i * 0.03})`;
        c.beginPath(); c.arc(tq.x, tq.y, Math.max(2, 0.08 * tq.s), 0, Math.PI * 2); c.fill();
      });
      c.fillStyle = '#e4ff4a';
      c.beginPath(); c.arc(q.x, q.y, Math.max(3.5, 0.11 * q.s), 0, Math.PI * 2); c.fill();
    };
    drawPlayer(this.bot, '#cfe8ff', this.colorB);
    if (this.ball.z < 0) drawBall();
    drawNet();
    if (this.ball.z >= 0) drawBall();
    drawPlayer(this.me, '#ffe9b0', this.colorA);
    c.fillStyle = 'rgba(255,255,255,0.75)';
    c.font = '600 13px Inter, sans-serif';
    c.textAlign = 'center';
    const tb = proj(this.bot.x, this.bot.z, 2.2);
    c.fillText(this.nameB, tb.x, tb.y);
    if (this.phase === 'serve' && this.server === 'me') {
      c.fillStyle = '#ffd24a';
      c.font = '700 16px Inter, sans-serif';
      c.fillText(tr('Al servizio: premi SPAZIO'), W / 2, H - 22);
    } else if (this.net && this.phase === 'serve') {
      c.fillStyle = 'rgba(255,255,255,0.8)';
      c.font = '600 15px Inter, sans-serif';
      c.fillText(tr('Serve il tuo avversario'), W / 2, H - 22);
    }
    void t;
  }
}

/* =====================================================================
   PALLAVOLO (vista laterale, 1 contro 1, rally point a 11)
   ===================================================================== */
class Volley {
  constructor(opts) {
    this.ad = new AdaptiveSkill(opts.skill, opts.round);
    this.nameA = opts.playerName;
    this.nameB = opts.away.name;
    this.colorA = '#f0b43c';
    this.colorB = '#e2445c';
    this.help = 'A/D (←/→) muovi · W, ↑ o SPAZIO salta · tieni SPAZIO in aria per schiacciare';
    this.goLabel = 'GIOCO!';
    this.scoreA = 0;
    this.scoreB = 0;
    this.GB = 7.2; // gravità della palla (arcade)
    this.R = 0.34;
    this.NET = 2.43;
    this.me = { x: -5, y: 0, vx: 0, vy: 0, side: -1, ground: true };
    this.bot = { x: 5, y: 0, vx: 0, vy: 0, side: 1, ground: true, think: 0, target: 5 };
    this.server = 'me';
    this.newRally();
  }

  info() { return tr('Set a 11 punti'); }

  get skill() { return this.ad.value(this.scoreA, this.scoreB, Math.max(this.scoreA, this.scoreB) / 11); }

  newRally() {
    this.me.x = -5; this.bot.x = 5; this.me.y = this.bot.y = 0; this.me.vy = this.bot.vy = 0;
    const s = this.server === 'me' ? this.me : this.bot;
    this.ball = { x: s.x + 0.25 * -s.side, y: 4.2, vx: 0, vy: 0 };
    this.touches = 0;
    this.touchSide = 0;
    this.last = null;
    this.phase = 'rally';
    this.cool = 0;
    this.waitT = 0;
  }

  point(winner, msg) {
    if (this.phase === 'point') return;
    this.phase = 'point';
    this.pointT = 0;
    if (winner === 'me') { this.scoreA++; audio.cheer(); } else this.scoreB++;
    if (winner === 'bot' && this.last === 'me') this.ad.punish(5); // palla fuori o 4 tocchi del giocatore
    this.server = winner;
    this.api.message(tr(msg), 1100);
    const a = this.scoreA, b = this.scoreB;
    if ((a >= 11 || b >= 11) && (Math.abs(a - b) >= 2 || a >= 15 || b >= 15)) this.over = true;
  }

  movePlayer(p, dir, jump, dt) {
    const minX = p.side < 0 ? -9.8 : 0.4, maxX = p.side < 0 ? -0.4 : 9.8;
    const sp = p === this.bot ? 5 + this.skill * 2.6 : 6.4;
    p.vx = dir * sp;
    p.x = clamp(p.x + p.vx * dt, minX, maxX);
    if (jump && p.ground) { p.vy = 6.6; p.ground = false; audio.footstep('wood', false); }
    p.vy -= 15 * dt;
    p.y += p.vy * dt;
    if (p.y <= 0) { p.y = 0; p.vy = 0; p.ground = true; }
  }

  contact(p, spike) {
    const b = this.ball;
    const cx = p.x, cy = p.y + 1.55, rr = 0.58 + this.R;
    const dx = b.x - cx, dy = b.y - cy;
    const d = Math.hypot(dx, dy);
    if (d >= rr || this.cool > 0) return false;
    const side = p.side;
    if (this.touchSide === side) this.touches++; else { this.touches = 1; this.touchSide = side; }
    if (this.touches > 3) { this.point(side < 0 ? 'bot' : 'me', 'Fallo: 4 tocchi!'); return true; }
    const nx = dx / (d || 1), ny = dy / (d || 1);
    if (spike && !p.ground && b.y > p.y + 1.5) {
      b.vx = -side * rand(10.5, 12.5);
      b.vy = -rand(1.5, 3.2);
      audio.spike();
    } else {
      const sp = Math.max(7.2, Math.hypot(b.vx, b.vy) * 0.85);
      b.vx = nx * sp + p.vx * 0.35;
      b.vy = Math.max(3.2, ny * sp + Math.max(0, p.vy) * 0.4);
      // Un leggero aiuto verso la rete (gioco più fluido)
      b.vx += -side * 1.4;
      audio.ballBounce(0.6);
    }
    b.x = cx + nx * rr;
    b.y = cy + ny * rr;
    this.last = side < 0 ? 'me' : 'bot';
    this.cool = 0.12;
    return true;
  }

  predictLanding() {
    // Simula la palla finché scende all'altezza dei colpi (~2 m) sul lato del bot
    let x = this.ball.x, y = this.ball.y, vx = this.ball.vx, vy = this.ball.vy;
    for (let i = 0; i < 300; i++) {
      x += vx / 60; y += vy / 60; vy -= this.GB / 60;
      if (y < 2.0 && vy < 0) return x;
    }
    return x;
  }

  update(dt, inp) {
    const me = this.me, bot = this.bot, b = this.ball;
    this.ad.tick(dt);
    this.cool = Math.max(0, this.cool - dt);
    const dir = (inp.down('KeyD', 'ArrowRight') ? 1 : 0) - (inp.down('KeyA', 'ArrowLeft') ? 1 : 0);
    const jump = inp.pressed('KeyW', 'ArrowUp', 'Space');
    this.movePlayer(me, dir, jump, dt);
    // Bot
    bot.think -= dt;
    if (bot.think <= 0) {
      bot.think = 0.18 - this.skill * 0.12;
      const land = this.predictLanding();
      const err = (1 - this.skill) * rand(-0.9, 0.9);
      bot.target = land > 0.3 ? clamp(land + 0.32 + err, 0.6, 9.4) : 5;
      bot.wantJump = land > 0.3 && Math.abs(b.x - bot.x) < 1.6 && b.y > 2.3 && b.y < 4.2 && b.vy < 2 && Math.random() < 0.45 + this.skill * 0.55;
    }
    const bdir = Math.abs(bot.target - bot.x) < 0.12 ? 0 : Math.sign(bot.target - bot.x);
    this.movePlayer(bot, bdir, !!bot.wantJump && this.phase === 'rally', dt);
    bot.wantJump = false;
    if (this.phase === 'point') {
      this.pointT += dt;
      b.vy -= this.GB * dt; b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.y < this.R) { b.y = this.R; b.vy = -b.vy * 0.4; b.vx *= 0.7; }
      if (this.pointT > 1.5 && !this.over) this.newRally();
      return;
    }
    // Palla
    this.waitT += dt;
    if (this.touches === 0 && this.last === null && this.waitT < 0.6) return; // attimo prima del servizio
    b.vy -= this.GB * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    // Rete (asta sottile)
    if (Math.abs(b.x) < 0.06 + this.R && b.y < this.NET + this.R) {
      if (b.y > this.NET && Math.abs(b.x) < 0.06 + this.R * 0.6) { b.vy = Math.abs(b.vy) * 0.6 + 1; b.y = this.NET + this.R; }
      else { b.vx = -b.vx * 0.5; b.x = Math.sign(b.x || 1) * (0.06 + this.R + 0.01); audio.ballBounce(0.3); }
    }
    this.contact(me, inp.down('Space'));
    this.contact(bot, Math.random() < 0.15 + this.skill * 0.75);
    if (b.y <= this.R) {
      b.y = this.R;
      audio.ballBounce(0.9);
      if (Math.abs(b.x) > 9) this.point(this.last === 'me' ? 'bot' : 'me', 'Fuori!');
      else this.point(b.x < 0 ? 'bot' : 'me', 'Punto!');
    } else if (Math.abs(b.x) > 12.5) {
      this.point(this.last === 'me' ? 'bot' : 'me', 'Fuori!');
    }
  }

  result() { return { win: this.scoreA > this.scoreB, a: this.scoreA, b: this.scoreB }; }

  draw(c, W, H, t) {
    const S = Math.min(W / 24, H / 8.2);
    const gy = H * 0.86;
    const X = (x) => W / 2 + x * S, Y = (y) => gy - y * S;
    const bg = c.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#20304a'); bg.addColorStop(0.6, '#33486a'); bg.addColorStop(1, '#1a2230');
    c.fillStyle = bg; c.fillRect(0, 0, W, H);
    // Tribune sullo sfondo
    for (let i = 0; i < 4; i++) {
      c.fillStyle = `rgba(255,255,255,${0.04 + i * 0.015})`;
      c.fillRect(0, gy - (5.6 - i * 0.7) * S, W, 0.5 * S);
    }
    for (let i = 0; i < 90; i++) {
      const px = (i * 97.3) % W, py = gy - (5.2 - (i % 4) * 0.7) * S;
      c.fillStyle = ['#e2445c', '#f0b43c', '#5cc8ff', '#ffffff'][i % 4];
      c.globalAlpha = 0.35;
      c.beginPath(); c.arc(px, py + Math.sin(t * 3 + i) * 2, 0.12 * S, 0, Math.PI * 2); c.fill();
    }
    c.globalAlpha = 1;
    // Campo
    c.fillStyle = '#d8894a';
    c.fillRect(X(-9), gy, 18 * S, 0.35 * S);
    c.fillStyle = '#c4703a';
    c.fillRect(X(-12.5), gy + 0.35 * S, 25 * S, H - gy);
    c.fillStyle = '#ffffff';
    c.fillRect(X(-9) - 2, gy, 4, 0.35 * S); c.fillRect(X(9) - 2, gy, 4, 0.35 * S);
    c.fillRect(X(-3) - 1, gy, 2, 0.35 * S); c.fillRect(X(3) - 1, gy, 2, 0.35 * S);
    // Rete
    c.fillStyle = '#ddd'; c.fillRect(X(0) - 3, Y(this.NET + 0.25), 6, (this.NET + 0.25) * S);
    c.strokeStyle = 'rgba(240,240,240,0.65)'; c.lineWidth = 1;
    for (let y = this.NET - 1; y <= this.NET; y += 0.1) { c.beginPath(); c.moveTo(X(-0.05), Y(y)); c.lineTo(X(0.05), Y(y)); c.stroke(); }
    c.fillStyle = 'rgba(20,20,26,0.6)'; c.fillRect(X(-0.05), Y(this.NET), 0.1 * S, 1 * S);
    c.fillStyle = '#fff'; c.fillRect(X(-0.07), Y(this.NET) - 3, 0.14 * S, 5);
    // Atleti
    const pose = (p) => (!p.ground ? 'jump' : Math.abs(p.vx) > 0.5 ? 'run' : 'idle');
    sideAthlete(c, X(this.me.x), Y(this.me.y), S, { shirt: this.colorA, pants: '#1d2a44', face: 1, pose: pose(this.me), t });
    sideAthlete(c, X(this.bot.x), Y(this.bot.y), S, { shirt: this.colorB, pants: '#1d1d22', face: -1, pose: pose(this.bot), t });
    // Palla e ombra
    const b = this.ball;
    c.fillStyle = 'rgba(0,0,0,0.3)';
    c.beginPath(); c.ellipse(X(b.x), gy + 2, 0.3 * S, 0.08 * S, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#f7f3e6';
    c.beginPath(); c.arc(X(b.x), Y(b.y), this.R * S, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#2b62c4'; c.lineWidth = 2;
    c.beginPath(); c.arc(X(b.x), Y(b.y), this.R * S * 0.7, t * 3, t * 3 + 2); c.stroke();
    c.strokeStyle = '#f0b43c';
    c.beginPath(); c.arc(X(b.x), Y(b.y), this.R * S * 0.7, t * 3 + 3, t * 3 + 5); c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.8)';
    c.font = '600 13px Inter, sans-serif';
    c.textAlign = 'center';
    c.fillText(`${tr('Tocchi')}: ${this.touches}/3`, W / 2, 26);
  }
}

/* =====================================================================
   SCHERMA (spada, vista laterale, 5 stoccate)
   ===================================================================== */
class Fencing {
  constructor(opts) {
    this.ad = new AdaptiveSkill(opts.skill, opts.round);
    this.nameA = opts.playerName;
    this.nameB = opts.away.name;
    this.colorA = '#5ee07a';
    this.colorB = '#ff4a4a';
    this.help = 'A/D (←/→) avanza/arretra · J o SPAZIO affondo · K o SHIFT parata';
    this.goLabel = 'A VOI!';
    this.scoreA = 0;
    this.scoreB = 0;
    this.lights = { a: 0, b: 0 };
    this.reset();
  }

  info() { return tr('Assalto a 5 stoccate'); }

  get skill() { return this.ad.value(this.scoreA, this.scoreB, Math.max(this.scoreA, this.scoreB) / 5); }

  reset() {
    this.me = { x: -2, face: 1, st: 'idle', t: 0, cd: 0, hit: false };
    this.bot = { x: 2, face: -1, st: 'idle', t: 0, cd: 0, hit: false, think: 0, react: -1 };
    this.phase = 'fight';
    this.haltT = 0;
  }

  lungeExt(f) {
    if (f.st !== 'lunge') return 0;
    const k = f.t / 0.42;
    return k < 0.35 ? k / 0.35 : k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
  }

  tip(f) { return f.x + f.face * (0.95 + this.lungeExt(f) * 1.05); }

  act(f, kind) {
    if (f.st !== 'idle' || f.cd > 0) return;
    if (kind === 'lunge') { f.st = 'lunge'; f.t = 0; f.hit = false; audio.swoosh(); }
    else { f.st = 'parry'; f.t = 0; }
  }

  step(f, dt) {
    f.cd = Math.max(0, f.cd - dt);
    if (f.st === 'idle') return;
    f.t += dt;
    if (f.st === 'lunge' && f.t > 0.42) {
      if (f === this.me && !f.hit) this.missed = true; // affondo a vuoto: il bot può punirlo
      f.st = 'idle';
      f.cd = 0.35;
    } else if (f.st === 'parry' && f.t > (f === this.me ? 0.25 : 0.3)) { f.st = 'idle'; f.cd = 0.4; }
    else if (f.st === 'stun' && f.t > 0.6) { f.st = 'idle'; }
  }

  touch(scorers, msg) {
    if (this.phase !== 'fight') return;
    this.phase = 'halt';
    this.haltT = 0;
    if (scorers.includes('a')) { this.scoreA++; this.lights.a = 1.6; }
    if (scorers.includes('b')) { this.scoreB++; this.lights.b = 1.6; }
    audio.buzzer();
    if (scorers.includes('a') && !scorers.includes('b')) audio.cheer();
    this.api.message(tr(msg), 1200);
    if (this.scoreA >= 5 || this.scoreB >= 5) {
      if (this.scoreA === this.scoreB) { /* colpo doppio sul 5-5: si continua alla stoccata decisiva */ }
      else this.over = true;
    }
  }

  update(dt, inp) {
    const me = this.me, bot = this.bot;
    this.ad.tick(dt);
    this.lights.a = Math.max(0, this.lights.a - dt);
    this.lights.b = Math.max(0, this.lights.b - dt);
    if (this.phase === 'halt') {
      this.haltT += dt;
      this.step(me, dt); this.step(bot, dt);
      if (this.haltT > 1.6 && !this.over) this.reset();
      return;
    }
    // Movimento
    const dir = (inp.down('KeyD', 'ArrowRight') ? 1 : 0) - (inp.down('KeyA', 'ArrowLeft') ? 1 : 0);
    if (me.st === 'idle' || me.st === 'parry') me.x += dir * 2.7 * dt;
    if (inp.pressed('KeyJ', 'Space', 'Mouse0')) this.act(me, 'lunge');
    if (inp.pressed('KeyK', 'ShiftLeft', 'ShiftRight')) this.act(me, 'parry');
    // Bot: distanza, affondi e parate
    const dist = bot.x - me.x;
    bot.think -= dt;
    if (me.st === 'lunge' && bot.react < 0 && me.t < 0.1) bot.react = Math.max(0.03, 0.17 - this.skill * 0.12);
    if (bot.react >= 0) {
      bot.react -= dt;
      if (bot.react < 0) {
        bot.react = -1;
        if (Math.random() < 0.18 + this.skill * 0.55) this.act(bot, 'parry');
        else if (Math.random() < 0.4) bot.retreat = 0.35;
      }
    }
    let bdir = 0;
    if (bot.retreat > 0) { bot.retreat -= dt; bdir = 1; }
    else if (bot.think <= 0) {
      bot.think = rand(0.25, 0.6);
      bot.want = dist > 3.3 ? -1 : dist < 2.2 ? 1 : (Math.random() < 0.5 ? -1 : 1) * (Math.random() < 0.6 ? 1 : 0);
      if (dist < 2.75 && Math.random() < 0.3 + this.skill * 0.55) this.act(bot, 'lunge');
    }
    if (!bot.retreat || bot.retreat <= 0) bdir = bot.want || 0;
    if (bot.st === 'idle' || bot.st === 'parry') bot.x += bdir * (2.3 + this.skill * 0.9) * dt;
    // Riposta dopo una parata riuscita
    if (bot.riposte > 0) { bot.riposte -= dt; if (bot.riposte <= 0 && dist < 3) this.act(bot, 'lunge'); }
    // Distanza minima tra i corpi
    if (bot.x - me.x < 0.6) { const m = (bot.x + me.x) / 2; me.x = m - 0.3; bot.x = m + 0.3; }
    this.step(me, dt);
    this.step(bot, dt);
    // Affondo del giocatore andato a vuoto: il bot contrattacca mentre si ricompone
    if (this.missed) {
      this.missed = false;
      this.ad.punish(3);
      if (dist < 3.2 && Math.random() < 0.2 + this.skill * 0.6) bot.riposte = 0.08;
    }
    // Fine pedana: chi esce subisce la stoccata
    if (me.x < -7) { me.x = -7; this.touch(['b'], 'Fuori pedana!'); return; }
    if (bot.x > 7) { bot.x = 7; this.touch(['a'], 'Fuori pedana!'); return; }
    // Stoccate (fase attiva dell'affondo)
    const active = (f) => f.st === 'lunge' && f.t > 0.12 && f.t < 0.3 && !f.hit;
    let aHit = false, bHit = false;
    if (active(me) && this.tip(me) >= bot.x - 0.22) {
      me.hit = true;
      if (bot.st === 'parry') { me.st = 'stun'; me.t = 0; audio.swordClash(); this.api.message(tr('Parata!'), 800); if (Math.random() < this.skill) bot.riposte = 0.12; }
      else aHit = true;
    }
    if (active(bot) && this.tip(bot) <= me.x + 0.22) {
      bot.hit = true;
      if (me.st === 'parry') { bot.st = 'stun'; bot.t = 0; audio.swordClash(); this.api.message(tr('Parata! Ora la riposta!'), 900); }
      else bHit = true;
    }
    if (aHit && bHit) this.touch(['a', 'b'], 'Colpo doppio!');
    else if (aHit) this.touch(['a'], 'Stoccata!');
    else if (bHit) this.touch(['b'], 'Stoccata subita!');
  }

  result() { return { win: this.scoreA > this.scoreB, a: this.scoreA, b: this.scoreB }; }

  draw(c, W, H, t) {
    const S = Math.min(W / 17, H / 6.5);
    const gy = H * 0.78;
    const X = (x) => W / 2 + x * S, Y = (y) => gy - y * S;
    const bg = c.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#15171c'); bg.addColorStop(0.7, '#262a33'); bg.addColorStop(1, '#101114');
    c.fillStyle = bg; c.fillRect(0, 0, W, H);
    // Faretti
    for (const fx of [-0.3, 0.3]) {
      const gr = c.createRadialGradient(W / 2 + fx * W, 0, 10, W / 2 + fx * W, gy, H * 0.9);
      gr.addColorStop(0, 'rgba(255,255,240,0.18)'); gr.addColorStop(1, 'rgba(255,255,240,0)');
      c.fillStyle = gr; c.fillRect(0, 0, W, H);
    }
    // Pedana
    c.fillStyle = '#8d939c'; c.fillRect(X(-7.2), gy, 14.4 * S, 0.18 * S);
    c.fillStyle = '#5d636b'; c.fillRect(X(-7.2), gy + 0.18 * S, 14.4 * S, 0.12 * S);
    c.fillStyle = '#fff';
    for (const lx of [-7, -5, -2, 0, 2, 5, 7]) c.fillRect(X(lx) - 1.5, gy, 3, 0.18 * S);
    // Segnapunti con le luci
    const bx = W / 2, by = H * 0.16;
    c.fillStyle = '#0b0c0f'; c.fillRect(bx - 150, by - 34, 300, 68);
    c.strokeStyle = '#333'; c.strokeRect(bx - 150, by - 34, 300, 68);
    c.fillStyle = this.lights.b > 0 ? '#ff2a2a' : '#3a1414'; c.fillRect(bx - 140, by - 24, 70, 48);
    c.fillStyle = this.lights.a > 0 ? '#2aff5a' : '#143a1c'; c.fillRect(bx + 70, by - 24, 70, 48);
    c.fillStyle = '#ffd24a'; c.font = '700 30px Oswald, Inter, sans-serif'; c.textAlign = 'center';
    c.fillText(`${this.scoreB}  :  ${this.scoreA}`, bx, by + 11);
    // Schermidori (giallo = tu, rosso = bot: il cavo del rullo li distingue)
    const draw = (f, col) => {
      const pose = f.st === 'lunge' ? 'lunge' : 'guard';
      const shift = f.st === 'lunge' ? this.lungeExt(f) * 0.45 * f.face : 0;
      const x = f.x + shift;
      sideAthlete(c, X(x), Y(0.18), S, { shirt: '#f3f3f0', pants: '#e6e6e2', face: f.face, pose, t, mask: true });
      // Braccio armato e lama
      const ext = this.lungeExt(f);
      const shX = X(x + f.face * 0.18), shY = Y(0.18 + 1.42);
      const hand = { x: X(x + f.face * (0.45 + ext * 0.25)), y: Y(0.18 + 1.35 + (f.st === 'parry' ? 0.25 : 0) - ext * 0.05) };
      c.strokeStyle = '#f3f3f0'; c.lineWidth = 0.12 * S;
      c.beginPath(); c.moveTo(shX, shY); c.lineTo(hand.x, hand.y); c.stroke();
      const tipX = X(this.tip(f) + shift * 0.2);
      const tipY = f.st === 'parry' ? hand.y - 0.6 * S : Y(0.18 + 1.25 - ext * 0.15);
      c.strokeStyle = '#d8dde4'; c.lineWidth = 2.2;
      c.beginPath(); c.moveTo(hand.x, hand.y); c.lineTo(tipX, tipY); c.stroke();
      c.fillStyle = '#9aa2ac'; c.beginPath(); c.arc(hand.x, hand.y, 0.09 * S, 0, Math.PI * 2); c.fill();
      // Cavo e colore della squadra
      c.strokeStyle = col; c.lineWidth = 2;
      c.beginPath(); c.moveTo(X(x - f.face * 0.2), Y(1.1)); c.quadraticCurveTo(X(x - f.face * 1.2), Y(2.6), X(x - f.face * 2), Y(3.4)); c.stroke();
      if (f.st === 'stun') { c.fillStyle = '#ffd24a'; c.font = '700 14px Inter'; c.fillText('!', X(x), Y(2.3)); }
    };
    draw(this.me, this.colorA);
    draw(this.bot, this.colorB);
    c.fillStyle = 'rgba(255,255,255,0.75)'; c.font = '600 13px Inter, sans-serif';
    c.fillText(this.nameA, X(this.me.x), Y(2.35));
    c.fillText(this.nameB, X(this.bot.x), Y(2.35));
  }
}

/* =====================================================================
   CALCETTO (5 contro 5) e CALCIO (11 contro 11), vista dall'alto
   ===================================================================== */
const FORM5 = [[-0.95, 0], [-0.55, -0.45], [-0.55, 0.45], [-0.15, 0], [0.3, 0]];
const FORM11 = [[-0.95, 0], [-0.66, -0.62], [-0.7, -0.22], [-0.7, 0.22], [-0.66, 0.62], [-0.3, -0.62], [-0.34, -0.2], [-0.34, 0.2], [-0.3, 0.62], [0.05, -0.2], [0.05, 0.2]];
// Portiere guidato dal giocatore
const SLOWMO = 0.42; // velocità del gioco mentre arriva un tiro avversario (tempo per tuffarsi)
const SLOWMO_TIME = 1.4; // secondi reali di rallentatore al massimo
const KEEPER_HOLD = 6; // secondi al massimo con la palla in mano, poi rinvia da solo
/**
 * Stamina del tuo giocatore nel calcio e nel calcetto (scala 0-1): consumo al secondo (scatto) o per azione,
 * ricarica al secondo camminando, da fermo e nelle pause. Sotto `low` non si scatta finché non risale oltre `ok`.
 */
const STAMINA = { sprint: 0.16, shot: 0.07, tackle: 0.08, pass: 0.03, dive: 0.06, clear: 0.04, walk: 0.05, rest: 0.09, pause: 0.12, low: 0.15, ok: 0.3 };

/** Rettangolo arrotondato (con ripiego sul rettangolo semplice dove `roundRect` manca). */
function rrect(c, x, y, w, h, r) {
  c.beginPath();
  if (c.roundRect) c.roundRect(x, y, w, h, r);
  else c.rect(x, y, w, h);
}

/** Distanza del punto (px, py) dal segmento { ax, ay, bx, by }. */
function segDist(px, py, s) {
  const ex = s.bx - s.ax, ey = s.by - s.ay;
  const L = ex * ex + ey * ey;
  const t = L > 0 ? clamp(((px - s.ax) * ex + (py - s.ay) * ey) / L, 0, 1) : 0;
  return Math.hypot(px - (s.ax + ex * t), py - (s.ay + ey * t));
}

class Football {
  constructor(opts, big) {
    this.big = big;
    this.ad = new AdaptiveSkill(opts.skill, opts.round);
    this.home = opts.home;
    this.away = opts.away;
    this.nameA = opts.home.name;
    this.nameB = opts.away.name;
    this.colorA = hex(opts.home.c1);
    this.colorB = hex(opts.away.c1);
    this.help = 'WASD/frecce muovi · SHIFT scatto (consuma la stamina) · SPAZIO tiro (senza palla: contrasto) · K o J passaggio · Q portiere';
    this.helpKeeper = 'PORTIERE: WASD muovi · SPAZIO tuffo (con W/S di lato) · con la palla: SPAZIO rinvio, K o J passaggio · Q torna in campo';
    this.goLabel = 'CALCIO D\'INIZIO!';
    this.lblKeeper = tr('PORTIERE');
    this.lblShot = tr('TIRO! Tuffati con SPAZIO');
    // Stamina del tuo giocatore: lo scatto e le azioni intense la consumano, camminando o da fermo torna piano
    this.stamina = 1;
    this.tired = false;
    this.lblStamina = tr('STAMINA');
    this.lblTired = tr('Senza fiato!');
    this.FL = big ? 100 : 40;
    this.FW = big ? 64 : 20;
    this.GW = big ? 7.32 : 3;
    this.box = big ? { d: 16.5, w: 40.3 } : { d: 6, w: 12 }; // area di rigore: il portiere non ne esce
    this.gkCtl = false; // il giocatore guida il portiere
    this.slowmo = 0;
    this.noSave = 0;
    this.saves = 0;
    this.dur = big ? 180 : 150;
    this.minutes = big ? 90 : 40;
    this.time = 0;
    this.scoreA = 0;
    this.scoreB = 0;
    this.agents = [];
    const form = big ? FORM11 : FORM5;
    for (const team of [0, 1]) {
      form.forEach(([fx, fy], i) => {
        const s = team === 0 ? 1 : -1;
        this.agents.push({ team, i, gk: i === 0, hx: fx * s * this.FL / 2, hy: fy * this.FW / 2, x: 0, y: 0, vx: 0, vy: 0, fx: s, fy: 0, stun: 0, num: i === 0 ? 1 : i + (big ? 1 : 4) });
      });
    }
    this.keeper = this.agents.find((a) => a.team === 0 && a.gk);
    this.ball = { x: 0, y: 0, vx: 0, vy: 0, owner: null, last: 0, z: 0, px: 0, py: 0 };
    this.ctrl = null;
    this.kickoff(Math.random() < 0.5 ? 0 : 1);
  }

  /** Comandi mostrati sotto il campo: cambiano quando guidi il portiere. */
  helpNow() { return this.gkCtl ? this.helpKeeper : this.help; }

  info() {
    const m = Math.min(this.minutes, Math.floor((this.time / this.dur) * this.minutes));
    return this.extra ? `${tr('Golden goal')} · ${this.minutes}+` : `${m}'`;
  }

  get skill() { return this.ad.value(this.scoreA, this.scoreB, this.time / this.dur); }

  /** Fattore 0,75-1 su corsa, potenza e precisione del tuo giocatore: con la stamina bassa rallenta e sbaglia di più. */
  get fit() { return 0.75 + 0.25 * this.stamina; }

  /** Stamina spesa da un'azione del tuo giocatore; sotto la soglia resti senza fiato (niente scatto). */
  tire(v) {
    this.stamina = Math.max(0, this.stamina - v);
    if (this.stamina < STAMINA.low) this.tired = true;
  }

  /** Ricarica lenta (al secondo): camminando, da fermo o nelle pause del gioco. */
  rest(rate, dt) {
    this.stamina = Math.min(1, this.stamina + rate * dt);
    if (this.tired && this.stamina >= STAMINA.ok) this.tired = false;
  }

  kickoff(team) {
    for (const a of this.agents) {
      a.x = a.hx * (a.gk ? 1 : 0.85);
      a.y = a.hy;
      if (!a.gk && Math.sign(a.x) === (a.team === 0 ? 1 : -1)) a.x = -a.x * 0.2; // ognuno nella propria metà
      a.vx = a.vy = 0;
      a.stun = 0;
      a.dive = null;
    }
    this.gkCtl = false;
    this.slowmo = 0;
    this.noSave = 0;
    this.kpHolding = false;
    const taker = this.agents.find((a) => a.team === team && a.i === (this.big ? 10 : 4));
    taker.x = team === 0 ? -0.6 : 0.6;
    taker.y = 0;
    const b = this.ball;
    b.x = 0; b.y = 0; b.vx = b.vy = 0;
    b.owner = taker;
    b.last = team;
    this.pause = 0.8;
    this.holdT = 0;
  }

  attackDir(team) { return team === 0 ? 1 : -1; }

  nearest(team, x, y, exclude = null, noGk = false) {
    let best = null, bd = Infinity;
    for (const a of this.agents) {
      if (a.team !== team || a === exclude || (noGk && a.gk)) continue;
      const d = Math.hypot(a.x - x, a.y - y);
      if (d < bd) { bd = d; best = a; }
    }
    return { a: best, d: bd };
  }

  speedOf(a, sprint) {
    if (a === this.ctrl) {
      const run = sprint && !this.tired;
      return (a.gk ? (run ? 7.2 : 5.8) : (run ? 8.6 : 6.6)) * this.fit;
    }
    if (a.team === 1) return (a.gk ? 6.2 : 5.4) + this.skill * 2.3;
    return a.gk ? 6.5 : 6.1;
  }

  moveTo(a, tx, ty, sp, dt) {
    const dx = tx - a.x, dy = ty - a.y;
    const d = Math.hypot(dx, dy);
    const k = d > 0.05 ? Math.min(1, d / 1.2) : 0;
    const vx = d > 0.05 ? (dx / d) * sp * k : 0, vy = d > 0.05 ? (dy / d) * sp * k : 0;
    a.vx += (vx - a.vx) * Math.min(1, dt * 8);
    a.vy += (vy - a.vy) * Math.min(1, dt * 8);
  }

  kick(a, tx, ty, power) {
    const b = this.ball;
    const dx = tx - b.x, dy = ty - b.y;
    const d = Math.hypot(dx, dy) || 1;
    b.owner = null;
    b.vx = (dx / d) * power;
    b.vy = (dy / d) * power;
    b.last = a.team;
    b.kicker = a;
    b.kickT = 0.25;
    audio.kick(power > 16 ? 1 : 0.6);
    // Rinvio o passaggio del portiere guidato: il controllo torna al giocatore di movimento
    if (a === this.keeper) { this.gkCtl = false; this.holdT = 0; }
  }

  shoot(a, aimY = null) {
    const dir = this.attackDir(a.team);
    const gx = dir * this.FL / 2 + dir * 0.6;
    const mine = a === this.ctrl;
    // Il tuo tiro: preciso e potente con la stamina piena, più impreciso e debole quando sei stanco
    const acc = a.team === 1 ? 0.4 + this.skill * 0.55 : (mine ? 0.55 + 0.3 * this.stamina : 0.6);
    const want = aimY != null ? aimY * this.GW * 0.42 : rand(-0.35, 0.35) * this.GW;
    const ty = want + (1 - acc) * rand(-this.GW, this.GW) * 0.9;
    this.kick(a, gx, ty, (this.big ? 27 : 22) * (mine ? 0.82 + 0.18 * this.stamina : 1));
    if (mine) this.tire(STAMINA.shot);
    // Tiro avversario: passi al portiere e il gioco rallenta per darti il tempo di tuffarti
    if (a.team === 1) { this.gkCtl = true; this.slowmo = SLOWMO_TIME; }
  }

  pass(a, preferDir = null) {
    const dir = this.attackDir(a.team);
    let best = null, bs = -Infinity;
    for (const m of this.agents) {
      if (m.team !== a.team || m === a) continue;
      const dx = m.x - a.x, dy = m.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d < 3 || d > (this.big ? 38 : 22)) continue;
      const press = this.nearest(1 - a.team, m.x, m.y).d;
      let s = dx * dir * 0.6 + Math.min(press, 8) * 1.2 - d * 0.15 - (m.gk ? 12 : 0);
      if (preferDir) {
        const dot = (dx * preferDir.x + dy * preferDir.y) / d;
        s += dot * 10;
      }
      if (s > bs) { bs = s; best = m; }
    }
    if (!best) return false;
    const d = Math.hypot(best.x - a.x, best.y - a.y);
    const lead = 0.25;
    // Stanco, il tuo passaggio arriva meno preciso
    const miss = a === this.ctrl ? (1 - this.stamina) * 1.4 : 0;
    this.kick(a, best.x + best.vx * lead + rand(-miss, miss), best.y + best.vy * lead + rand(-miss, miss), clamp(d * 1.6 + 6, 9, this.big ? 21 : 17));
    if (a === this.ctrl) this.tire(STAMINA.pass);
    return true;
  }

  goal(team) {
    if (team === 0) this.scoreA++; else this.scoreB++;
    this.api.message(tr('GOL!'), 1800);
    audio.goal(team === 0);
    this.celebrate = 2.2;
    this.nextKick = 1 - team;
    this.slowmo = 0;
    if (this.extra) this.over = true;
  }

  restart(team, x, y) {
    const b = this.ball;
    this.slowmo = 0;
    const { a } = this.nearest(team, x, y, null, true);
    a.x = clamp(x, -this.FL / 2, this.FL / 2);
    a.y = clamp(y, -this.FW / 2, this.FW / 2);
    b.x = a.x; b.y = a.y; b.vx = b.vy = 0;
    b.owner = a;
    b.last = team;
    this.pause = 0.6;
  }

  update(dtReal, inp) {
    const b = this.ball;
    let dt = dtReal;
    if (this.slowmo > 0) { this.slowmo -= dtReal; dt *= SLOWMO; }
    this.ad.tick(dt);
    if (this.celebrate > 0) {
      this.celebrate -= dt;
      this.rest(STAMINA.pause, dt);
      this.integrateBall(dt, true);
      this.updateDives(dt);
      if (this.celebrate <= 0 && !this.over) this.kickoff(this.nextKick);
      return;
    }
    this.time += dt;
    if (this.time >= this.dur && !this.extra) {
      if (this.scoreA !== this.scoreB) { this.over = true; return; }
      if (this.knockout !== false) { this.extra = true; this.extraT = 0; this.api.message(tr('Golden goal!'), 1500); }
    }
    if (this.extra) {
      this.extraT += dt;
      if (this.extraT > 45) { this.penalties(); return; }
    }
    if (this.pause > 0) { this.pause -= dt; }
    this.noSave = Math.max(0, this.noSave - dt);

    // Portiere: Q per passare a lui e per tornare in campo; lo prendi da solo sui tiri avversari e quando ha la palla
    const kp = this.keeper;
    if (inp.pressed('KeyQ')) {
      if (!this.gkCtl) this.gkCtl = true;
      else if (b.owner !== kp && !kp.dive) this.gkCtl = false;
    }
    if (b.owner === kp) {
      if (!this.kpHolding) this.holdT = 0;
      this.kpHolding = true;
      this.gkCtl = true;
    } else {
      this.kpHolding = false;
      // Pericolo finito: la palla a un compagno o nell'altra metà campo
      if (this.gkCtl && !kp.dive && this.slowmo <= 0 && ((b.owner && b.owner.team === 0) || b.x > 0)) this.gkCtl = false;
    }

    // Giocatore controllato: il portiere, il portatore della squadra 0 o il più vicino alla palla
    if (this.gkCtl) this.ctrl = kp;
    else if (b.owner && b.owner.team === 0 && !b.owner.gk) this.ctrl = b.owner;
    else {
      const n = this.nearest(0, b.x, b.y, null, true);
      if (!this.ctrl || this.ctrl.gk || (this.ctrl !== n.a && Math.hypot(this.ctrl.x - b.x, this.ctrl.y - b.y) > n.d + 2)) this.ctrl = n.a;
    }
    const c = this.ctrl;
    const mx = (inp.down('KeyD', 'ArrowRight') ? 1 : 0) - (inp.down('KeyA', 'ArrowLeft') ? 1 : 0);
    const my = (inp.down('KeyS', 'ArrowDown') ? 1 : 0) - (inp.down('KeyW', 'ArrowUp') ? 1 : 0);
    const sprint = inp.down('ShiftLeft', 'ShiftRight');
    // Stamina: lo scatto la consuma, camminare o stare fermi la ricarica piano (più in fretta nelle pause)
    const moving = mx !== 0 || my !== 0;
    if (this.pause > 0) this.rest(STAMINA.pause, dt);
    else if (sprint && moving && !this.tired && c && !c.dive && c.stun <= 0) this.tire(STAMINA.sprint * dt);
    else this.rest(moving ? STAMINA.walk : STAMINA.rest, dt);
    if (c && c.gk) this.controlKeeper(c, mx, my, sprint, inp, dt);
    else if (c && c.stun <= 0) {
      const len = Math.hypot(mx, my) || 1;
      const sp = this.speedOf(c, sprint);
      c.vx += ((mx / len) * sp - c.vx) * Math.min(1, dt * 10);
      c.vy += ((my / len) * sp - c.vy) * Math.min(1, dt * 10);
      if (mx || my) { c.fx = mx / len; c.fy = my / len; }
      if (b.owner === c && this.pause <= 0) {
        if (inp.pressed('Space', 'Mouse0')) this.shoot(c, my !== 0 ? my : null);
        else if (inp.pressed('KeyK', 'KeyJ')) this.pass(c, mx || my ? { x: c.fx, y: c.fy } : null);
      } else if (inp.pressed('Space', 'Mouse0') && b.owner && b.owner.team === 1 && Math.hypot(b.owner.x - c.x, b.owner.y - c.y) < 1.5) {
        // Contrasto (riesce meno quando sei stanco)
        if (Math.random() < (0.6 - this.skill * 0.15) * (0.7 + 0.3 * this.stamina)) { b.owner.stun = 0.7; b.owner = c; b.last = 0; audio.kick(0.4); }
        else { c.stun = 0.45; this.ad.punish(3); } // contrasto sbagliato: il bot riparte veloce
        this.tire(STAMINA.tackle);
      }
    }

    // IA di tutti gli altri
    for (const a of this.agents) {
      a.stun = Math.max(0, a.stun - dt);
      if (a === c || a.dive) continue;
      if (a.stun > 0) { a.vx *= 0.9; a.vy *= 0.9; continue; }
      this.think(a, dt);
    }
    this.updateDives(dt);
    for (const a of this.agents) {
      a.x = clamp(a.x + a.vx * dt, -this.FL / 2 - 2, this.FL / 2 + 2);
      a.y = clamp(a.y + a.vy * dt, -this.FW / 2 - 2, this.FW / 2 + 2);
      if (Math.hypot(a.vx, a.vy) > 0.3 && a !== c && !a.dive) { const l = Math.hypot(a.vx, a.vy); a.fx = a.vx / l; a.fy = a.vy / l; }
    }
    // Il portiere guidato dal giocatore non esce dalla sua area di rigore
    if (c && c.gk) {
      const hx = this.FL / 2;
      c.x = clamp(c.x, -hx + 0.1, -hx + this.box.d - 0.3);
      c.y = clamp(c.y, -this.box.w / 2 + 0.3, this.box.w / 2 - 0.3);
    }
    // Uscita bassa: il tuffo sui piedi dell'attaccante può portargli via la palla
    if (kp.dive && !kp.dive.tried && kp.dive.t < kp.dive.dur && b.owner && b.owner.team !== kp.team) {
      const R = this.keeperReach(kp);
      if (segDist(b.x, b.y, R) < R.r) {
        kp.dive.tried = true;
        if (Math.random() < 0.6) {
          b.owner.stun = 0.6; b.owner = kp; b.last = kp.team; this.holdT = 0; this.kpHolding = true;
          this.saves++;
          audio.catchBall(); this.api.message(tr('Parata!'), 900);
        }
      }
    }
    // Contrasti dei bot (e dei compagni) sul portatore avversario
    if (b.owner && !b.owner.gk) {
      const opp = this.nearest(1 - b.owner.team, b.x, b.y);
      if (opp.a && opp.a !== c && opp.d < 0.9 && opp.a.stun <= 0) {
        const rate = opp.a.team === 1 ? 0.7 + this.skill * 1.6 : 1.1;
        if (Math.random() < rate * dt) { b.owner.stun = 0.6; b.owner = opp.a; b.last = opp.a.team; audio.kick(0.35); }
      }
    }
    this.integrateBall(dt, false);
    // Il rallentatore finisce appena il tiro è parato, deviato o non punta più verso la porta
    if (this.slowmo > 0 && (b.owner || b.vx > -4)) this.slowmo = 0;
  }

  /** Portiere guidato dal giocatore: spostamenti nell'area, tuffi, rinvii e passaggi. */
  controlKeeper(k, mx, my, sprint, inp, dt) {
    const b = this.ball;
    if (k.dive || k.stun > 0) return;
    const len = Math.hypot(mx, my) || 1;
    const sp = this.speedOf(k, sprint);
    k.vx += ((mx / len) * sp - k.vx) * Math.min(1, dt * 12);
    k.vy += ((my / len) * sp - k.vy) * Math.min(1, dt * 12);
    if (b.owner === k) {
      if (mx || my) { k.fx = mx / len; k.fy = my / len; }
      this.holdT += dt;
      if (this.pause > 0) return;
      if (inp.pressed('Space', 'Mouse0')) this.clearance(k, my);
      else if (inp.pressed('KeyK', 'KeyJ')) { if (!this.pass(k, mx || my ? { x: k.fx, y: k.fy } : null)) this.clearance(k, my); }
      else if (this.holdT > KEEPER_HOLD) { if (!this.pass(k)) this.clearance(k, 0); }
      return;
    }
    // Senza palla guarda sempre la palla; SPAZIO = tuffo
    const dx = b.x - k.x, dy = b.y - k.y, d = Math.hypot(dx, dy) || 1;
    k.fx = dx / d; k.fy = dy / d;
    if (inp.pressed('Space', 'Mouse0')) this.startDive(k, mx, my);
  }

  /** Rinvio lungo del portiere verso la metà campo avversaria (W/S per angolarlo). */
  clearance(k, my) {
    const dir = this.attackDir(k.team);
    const mine = k === this.ctrl;
    const ty = clamp(k.y + my * this.FW * 0.3 + rand(-2, 2) * (mine ? 2 - this.stamina : 1), -this.FW / 2 + 1.5, this.FW / 2 - 1.5);
    this.kick(k, k.x + dir * this.FL * 0.5, ty, (this.big ? 24 : 18) * (mine ? 0.85 + 0.15 * this.stamina : 1));
    if (mine) this.tire(STAMINA.clear);
  }

  /** Tuffo: nella direzione tenuta (o verso la palla vicina, oppure parata sul posto), poi qualche istante a terra. */
  startDive(k, mx, my) {
    const b = this.ball;
    let dx = mx, dy = my;
    if (!dx && !dy) {
      const ex = b.x - k.x, ey = b.y - k.y, d = Math.hypot(ex, ey);
      if (d > 0.4 && d < (this.big ? 7 : 4)) { dx = ex; dy = ey; }
    }
    const len = Math.hypot(dx, dy);
    if (len > 0) { dx /= len; dy /= len; }
    const sp = (this.big ? 7.6 : 6.2) * (k === this.ctrl ? this.fit : 1);
    if (k === this.ctrl) this.tire(STAMINA.dive);
    k.dive = { t: 0, dur: 0.42, rec: 0.55, dx, dy, tried: false };
    k.vx = dx * sp;
    k.vy = dy * sp;
    if (len > 0) { k.fx = dx; k.fy = dy; }
    audio.jump();
  }

  /** Avanza i tuffi: slancio che si spegne, poi il portiere resta a terra e si rialza. */
  updateDives(dt) {
    for (const a of this.agents) {
      const v = a.dive;
      if (!v) continue;
      v.t += dt;
      const f = Math.exp((v.t < v.dur ? -2.4 : -14) * dt);
      a.vx *= f;
      a.vy *= f;
      if (v.t >= v.dur + v.rec) a.dive = null;
    }
  }

  /** Zona di parata: un cerchio da fermo, una capsula dai piedi ai guanti durante il tuffo (anche a terra). */
  keeperReach(k) {
    const v = k.dive;
    if (!v) return { ax: k.x, ay: k.y, bx: k.x, by: k.y, r: this.big ? 1.0 : 0.85 };
    if (!v.dx && !v.dy) return { ax: k.x, ay: k.y, bx: k.x, by: k.y, r: this.big ? 1.35 : 1.1 };
    const ext = clamp(v.t / 0.12, 0.35, 1) * (this.big ? 1.5 : 1.15);
    return { ax: k.x - v.dx * 0.45, ay: k.y - v.dy * 0.45, bx: k.x + v.dx * ext, by: k.y + v.dy * ext, r: 0.5 };
  }

  /** Palla libera vicino al portiere guidato: presa, respinta o (a volte) palla che sfugge. true = toccata. */
  keeperTouch(k, sp) {
    const b = this.ball;
    if (this.noSave > 0) return false;
    const R = this.keeperReach(k);
    const d = Math.min(segDist(b.x, b.y, R), segDist((b.x + b.px) / 2, (b.y + b.py) / 2, R));
    if (d > R.r) return false;
    if (sp <= 9) { b.owner = k; b.last = k.team; this.holdT = 0; this.kpHolding = true; audio.catchBall(); return true; }
    const v = k.dive;
    const lying = v && v.t > v.dur;
    if (Math.random() < (lying ? 0.55 : v ? 0.9 : 0.8)) {
      if (v && (sp > (this.big ? 21 : 17) || Math.random() < 0.3)) {
        // Respinta: la palla torna in campo, lontano dalla porta
        b.vx = this.attackDir(k.team) * rand(5, 9);
        b.vy = (b.y >= k.y ? 1 : -1) * rand(3, 8);
        b.last = k.team; b.kicker = k; b.kickT = 0.4;
        audio.kick(0.7);
        this.api.message(tr('Respinta!'), 900);
      } else {
        b.owner = k; b.last = k.team; this.holdT = 0; this.kpHolding = true;
        audio.catchBall();
        this.api.message(tr('Parata!'), 900);
      }
      this.saves++;
      this.slowmo = 0;
    } else {
      // Non trattenuta: la palla prosegue appena frenata
      b.vx *= 0.8;
      b.vy *= 0.8;
      this.noSave = 0.35;
    }
    return true;
  }

  /** Decisioni dell'IA: portiere, portatore, pressing e posizioni della formazione. */
  think(a, dt) {
    const b = this.ball;
    const dir = this.attackDir(a.team);
    const sp = this.speedOf(a, false);
    if (a.gk) {
      const gx = -dir * (this.FL / 2 - 0.8);
      if (b.owner === a) {
        this.holdT += dt;
        a.vx *= 0.8; a.vy *= 0.8;
        if (this.holdT > 1.1 && this.pause <= 0) { this.holdT = 0; if (!this.pass(a)) this.kick(a, 0, rand(-8, 8), 20); }
        return;
      }
      let ty = clamp(b.y * 0.45, -this.GW / 2 + 0.3, this.GW / 2 - 0.3);
      // Tiro in arrivo: intercetta sulla linea
      if (!b.owner && Math.sign(b.vx) === -dir && Math.abs(b.vx) > 6) {
        const tt = (gx - b.x) / b.vx;
        if (tt > 0 && tt < 2) ty = clamp(b.y + b.vy * tt, -this.GW / 2 - 0.5, this.GW / 2 + 0.5);
      }
      // Esce sulla palla vicina e libera
      const near = Math.hypot(b.x - a.x, b.y - a.y);
      if (!b.owner && near < (this.big ? 9 : 4) && Math.abs(b.x - gx) < (this.big ? 14 : 6)) this.moveTo(a, b.x, b.y, sp, dt);
      else this.moveTo(a, gx, ty, sp, dt);
      return;
    }
    if (b.owner === a) {
      if (this.pause > 0) { a.vx = a.vy = 0; return; }
      const gx = dir * this.FL / 2;
      const dGoal = Math.hypot(gx - a.x, b.y);
      const press = this.nearest(1 - a.team, a.x, a.y).d;
      const range = this.big ? 22 : 12;
      const smart = a.team === 1 ? 0.5 + this.skill * 0.5 : 0.75;
      if (dGoal < range && Math.random() < dt * (1.5 + smart * 2)) { this.shoot(a); return; }
      if (press < 2.6 && Math.random() < dt * (1 + smart * 3)) { if (this.pass(a)) return; }
      if (Math.random() < dt * 0.25) { if (this.pass(a)) return; }
      // Dribbling verso la porta, schivando l'avversario più vicino
      const opp = this.nearest(1 - a.team, a.x, a.y).a;
      let ty = a.y * 0.9;
      if (opp && Math.abs(opp.y - a.y) < 2 && (opp.x - a.x) * dir > 0) ty = a.y + (a.y > opp.y ? 3 : -3);
      this.moveTo(a, a.x + dir * 6, clamp(ty, -this.FW / 2 + 1, this.FW / 2 - 1), sp * 0.92, dt);
      return;
    }
    // Senza palla: il più vicino (o i due più vicini) della squadra in difesa pressano
    const mineHas = b.owner && b.owner.team === a.team;
    const n1 = this.nearest(a.team, b.x, b.y, null, true);
    const n2 = this.nearest(a.team, b.x, b.y, n1.a, true);
    if (!mineHas && (a === n1.a || (a === n2.a && Math.hypot(b.x - a.x, b.y - a.y) < (this.big ? 12 : 6)))) {
      const lead = b.owner ? 0.3 : 0.15;
      this.moveTo(a, b.x + b.vx * lead, b.y + b.vy * lead, sp, dt);
      return;
    }
    // Posizione di formazione traslata sulla palla (più alta quando la squadra attacca)
    const push = mineHas ? 0.18 : -0.05;
    const tx = clamp(a.hx * 0.75 + b.x * 0.5 + dir * push * this.FL / 2, -this.FL / 2 + 2, this.FL / 2 - 2);
    const ty = clamp(a.hy * 0.9 + b.y * 0.25, -this.FW / 2 + 1, this.FW / 2 - 1);
    this.moveTo(a, tx, ty, sp * 0.8, dt);
  }

  integrateBall(dt, frozen) {
    const b = this.ball;
    b.px = b.x;
    b.py = b.y;
    if (b.owner && !frozen) {
      const o = b.owner;
      b.x = o.x + o.fx * 0.55;
      b.y = o.y + o.fy * 0.55;
      b.vx = o.vx; b.vy = o.vy;
    } else {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      const f = Math.exp(-0.85 * dt);
      b.vx *= f; b.vy *= f;
    }
    if (frozen) return;
    b.kickT = Math.max(0, (b.kickT || 0) - dt);
    // Possesso / intercetti / parate
    if (!b.owner) {
      const sp = Math.hypot(b.vx, b.vy);
      for (const a of this.agents) {
        if (a.stun > 0 || (a === b.kicker && b.kickT > 0)) continue;
        // Portiere guidato dal giocatore: conta la sua posizione e il tuffo, non il caso
        if (a.gk && a === this.ctrl) { if (this.keeperTouch(a, sp)) break; continue; }
        if (a.dive) continue;
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const r = a.gk ? 1.05 : 0.7;
        if (d > r) continue;
        if (a.gk && sp > 9) {
          const saveP = a.team === 1 ? 0.35 + this.skill * 0.45 : 0.6;
          if (Math.random() < saveP) { b.owner = a; b.last = a.team; this.holdT = 0; audio.catchBall(); this.api.message(tr('Parata!'), 900); }
          else { a.stun = 0.4; }
          break;
        }
        if (sp < 12 || Math.random() < 0.4) { b.owner = a; b.last = a.team; break; }
      }
    }
    // Gol e palla fuori
    const hx = this.FL / 2, hy = this.FW / 2;
    if (Math.abs(b.x) > hx) {
      const side = Math.sign(b.x);
      if (Math.abs(b.y) < this.GW / 2) { this.goal(side > 0 ? 0 : 1); b.owner = null; b.vx *= 0.2; b.vy *= 0.2; return; }
      const defending = side > 0 ? 1 : 0;
      if (b.last === defending) this.restart(1 - defending, side * (hx - 0.3), Math.sign(b.y) * (hy - 0.3)); // angolo
      else {
        const gk = this.agents.find((a) => a.team === defending && a.gk);
        gk.x = side * (hx - 1); gk.y = 0;
        b.x = gk.x; b.y = 0; b.vx = b.vy = 0; b.owner = gk; b.last = defending; this.holdT = 0;
      }
      this.api.message(tr(b.last === defending ? 'Rimessa dal fondo' : 'Calcio d\'angolo'), 900);
      return;
    }
    if (Math.abs(b.y) > hy) {
      this.restart(1 - b.last, b.x, Math.sign(b.y) * (hy - 0.2));
      this.api.message(tr('Rimessa laterale'), 800);
    }
  }

  /** Rigori (dopo il golden goal senza reti): serie simulata, 5 a testa e poi a oltranza. */
  penalties() {
    const pA = 0.78, pB = 0.66 + this.skill * 0.2;
    let a = 0, b = 0, n = 0;
    while (n < 5 || a === b) {
      if (Math.random() < pA) a++;
      if (Math.random() < pB) b++;
      n++;
      if (n > 20) { a++; break; }
    }
    this.pensA = a; this.pensB = b;
    if (a > b) this.scoreA++; else this.scoreB++;
    this.api.message(`${tr('Rigori')}: ${a} - ${b}`, 2400);
    this.over = true;
  }

  result() {
    return { win: this.scoreA > this.scoreB, a: this.scoreA, b: this.scoreB, pens: this.pensA != null ? [this.pensA, this.pensB] : null };
  }

  draw(c, W, H, t) {
    const b = this.ball;
    const big = this.big;
    const S = big ? Math.max(W / 52, H / 40) : Math.min(W / 46, H / 27);
    let cx = 0, cy = 0;
    if (big) {
      cx = clamp(b.x, -this.FL / 2 + W / S / 2 - 4, this.FL / 2 - W / S / 2 + 4);
      cy = clamp(b.y, -this.FW / 2 + H / S / 2 - 3, this.FW / 2 - H / S / 2 + 3);
      if (W / S > this.FL + 8) cx = 0;
      if (H / S > this.FW + 6) cy = 0;
    }
    const X = (x) => W / 2 + (x - cx) * S, Y = (y) => H / 2 + 10 + (y - cy) * S;
    c.fillStyle = '#1f4a26'; c.fillRect(0, 0, W, H);
    // Prato a strisce
    const hx = this.FL / 2, hy = this.FW / 2;
    const n = big ? 20 : 10;
    for (let i = 0; i < n; i++) {
      c.fillStyle = i % 2 ? '#3c8a3e' : '#358035';
      c.fillRect(X(-hx - 3 + (i * (this.FL + 6)) / n), Y(-hy - 3), ((this.FL + 6) / n) * S + 1, (this.FW + 6) * S);
    }
    c.strokeStyle = 'rgba(255,255,255,0.9)';
    c.lineWidth = Math.max(1.5, 0.12 * S);
    c.strokeRect(X(-hx), Y(-hy), this.FL * S, this.FW * S);
    c.beginPath(); c.moveTo(X(0), Y(-hy)); c.lineTo(X(0), Y(hy)); c.stroke();
    c.beginPath(); c.arc(X(0), Y(0), (big ? 9.15 : 3) * S, 0, Math.PI * 2); c.stroke();
    const pa = big ? { d: 16.5, w: 40.3, gd: 5.5, gw: 18.3 } : { d: 6, w: 12, gd: 0, gw: 0 };
    for (const s of [-1, 1]) {
      const x0 = X(s * hx);
      c.strokeRect(Math.min(x0, X(s * (hx - pa.d))), Y(-pa.w / 2), pa.d * S, pa.w * S);
      if (pa.gd) c.strokeRect(Math.min(x0, X(s * (hx - pa.gd))), Y(-pa.gw / 2), pa.gd * S, pa.gw * S);
      // Porta con rete
      c.fillStyle = 'rgba(255,255,255,0.18)';
      const gx = Math.min(x0, X(s * (hx + 1.6)));
      c.fillRect(gx, Y(-this.GW / 2), 1.6 * S, this.GW * S);
      c.strokeStyle = '#fff';
      c.strokeRect(gx, Y(-this.GW / 2), 1.6 * S, this.GW * S);
      c.strokeStyle = 'rgba(255,255,255,0.9)';
    }
    // Giocatori
    const r = Math.max(8, (big ? 0.8 : 0.55) * S);
    for (const a of this.agents) {
      const kit = a.team === 0 ? this.home : this.away;
      const shirt = a.gk ? (a.team === 0 ? '#2fd06a' : '#ff8c1a') : hex(kit.c1);
      const trim = a.gk ? '#111' : hex(kit.c2);
      if (a.dive) this.drawDive(c, a, X, Y, S, r, shirt, trim);
      else {
        c.fillStyle = 'rgba(0,0,0,0.3)';
        c.beginPath(); c.ellipse(X(a.x) + 2, Y(a.y) + 3, r, r * 0.7, 0, 0, Math.PI * 2); c.fill();
        c.fillStyle = shirt;
        c.beginPath(); c.arc(X(a.x), Y(a.y), r, 0, Math.PI * 2); c.fill();
        c.lineWidth = Math.max(2, r * 0.28); c.strokeStyle = trim; c.stroke();
        // Direzione
        c.fillStyle = trim;
        c.beginPath(); c.arc(X(a.x + a.fx * 0.42), Y(a.y + a.fy * 0.42), r * 0.25, 0, Math.PI * 2); c.fill();
      }
      if (a === this.ctrl) {
        // Senza fiato: l'anello del tuo giocatore diventa arancione
        const ring = this.tired ? '#ff8a3d' : '#ffd24a';
        c.strokeStyle = ring; c.lineWidth = 2.5;
        c.beginPath(); c.arc(X(a.x), Y(a.y), r + 5, 0, Math.PI * 2); c.stroke();
        c.fillStyle = ring;
        c.beginPath(); c.moveTo(X(a.x), Y(a.y) - r - 8); c.lineTo(X(a.x) - 6, Y(a.y) - r - 17); c.lineTo(X(a.x) + 6, Y(a.y) - r - 17); c.closePath(); c.fill();
        if (a.gk) {
          c.font = `800 ${Math.max(10, Math.round(r * 0.8))}px Inter, sans-serif`;
          c.textAlign = 'center'; c.textBaseline = 'bottom';
          c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,0.65)';
          c.strokeText(this.lblKeeper, X(a.x), Y(a.y) - r - 20);
          c.fillText(this.lblKeeper, X(a.x), Y(a.y) - r - 20);
        }
      }
      if (r >= 9 && !a.dive) {
        c.fillStyle = a.gk ? '#111' : (kit.c1 === 0xf2f2f2 || kit.c1 === 0xffffff ? '#111' : '#fff');
        c.font = `700 ${Math.round(r * 0.9)}px Inter, sans-serif`;
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(String(a.num), X(a.x), Y(a.y) + 1);
      }
    }
    // Palla
    const br = Math.max(4, 0.32 * S);
    c.fillStyle = 'rgba(0,0,0,0.35)';
    c.beginPath(); c.ellipse(X(b.x) + 2, Y(b.y) + 2, br, br * 0.7, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fafafa';
    c.beginPath(); c.arc(X(b.x), Y(b.y), br, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#222';
    c.beginPath(); c.arc(X(b.x) + Math.cos(t * 6) * br * 0.35, Y(b.y) + Math.sin(t * 6) * br * 0.35, br * 0.35, 0, Math.PI * 2); c.fill();
    // Radar del campo intero (calcio a 11)
    if (big) {
      const mw = 180, mh = mw * this.FW / this.FL, mx0 = W / 2 - mw / 2, my0 = H - mh - 14;
      c.fillStyle = 'rgba(10,30,14,0.75)'; c.fillRect(mx0, my0, mw, mh);
      c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 1; c.strokeRect(mx0, my0, mw, mh);
      c.beginPath(); c.moveTo(mx0 + mw / 2, my0); c.lineTo(mx0 + mw / 2, my0 + mh); c.stroke();
      const mX = (x) => mx0 + (x / this.FL + 0.5) * mw, mY = (y) => my0 + (y / this.FW + 0.5) * mh;
      for (const a of this.agents) {
        c.fillStyle = a === this.ctrl ? '#ffd24a' : a.team === 0 ? this.colorA : this.colorB;
        c.fillRect(mX(a.x) - 2, mY(a.y) - 2, 4, 4);
      }
      c.fillStyle = '#fff'; c.fillRect(mX(b.x) - 1.5, mY(b.y) - 1.5, 3, 3);
    }
    this.drawStamina(c, W, H, t);
    // Rallentatore sul tiro avversario: bande scure e invito al tuffo
    if (this.slowmo > 0) {
      const bh = Math.round(H * 0.06);
      c.fillStyle = 'rgba(0,0,0,0.32)';
      c.fillRect(0, 0, W, bh);
      c.fillRect(0, H - bh, W, bh);
      c.font = `800 ${Math.round(clamp(H * 0.032, 14, 26))}px Inter, sans-serif`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.lineWidth = 4; c.strokeStyle = 'rgba(0,0,0,0.6)';
      const ty = bh + Math.round(clamp(H * 0.05, 22, 40));
      c.strokeText(this.lblShot, W / 2, ty);
      c.fillStyle = '#ffd24a';
      c.fillText(this.lblShot, W / 2, ty);
    }
  }

  /** Barra della stamina in basso a sinistra: verde, gialla, rossa; lampeggia quando resti senza fiato. */
  drawStamina(c, W, H, t) {
    const s = this.stamina;
    const w = clamp(W * 0.2, 120, 220), h = Math.max(8, Math.round(H * 0.014));
    const fs = Math.round(clamp(H * 0.018, 10, 14));
    const x = 18, y = H - h - 18;
    c.fillStyle = 'rgba(6,14,9,0.66)';
    rrect(c, x - 10, y - fs - 14, w + 20, h + fs + 24, 9); c.fill();
    c.font = `800 ${fs}px Inter, sans-serif`;
    c.textBaseline = 'alphabetic';
    c.textAlign = 'left';
    c.fillStyle = this.tired ? (Math.sin(t * 10) > 0 ? '#ff5a4a' : '#ffb0a6') : 'rgba(255,255,255,0.88)';
    c.fillText(this.tired ? this.lblTired : this.lblStamina, x, y - 7);
    c.textAlign = 'right';
    c.fillStyle = 'rgba(255,255,255,0.7)';
    c.fillText(`${Math.round(s * 100)}%`, x + w, y - 7);
    c.fillStyle = 'rgba(255,255,255,0.14)';
    rrect(c, x, y, w, h, h / 2); c.fill();
    if (s > 0.005) {
      const g = c.createLinearGradient(x, 0, x + w, 0);
      if (s > 0.5) { g.addColorStop(0, '#2bbf6e'); g.addColorStop(1, '#6ff0a4'); }
      else if (s > STAMINA.low) { g.addColorStop(0, '#e0a21a'); g.addColorStop(1, '#ffd24a'); }
      else { g.addColorStop(0, '#c9302c'); g.addColorStop(1, '#ff6a52'); }
      c.fillStyle = g;
      rrect(c, x, y, Math.max(h, w * s), h, h / 2); c.fill();
    }
    // Tacca della soglia: sotto non si scatta
    c.fillStyle = 'rgba(255,255,255,0.6)';
    c.fillRect(x + w * STAMINA.low - 1, y - 2, 2, h + 4);
  }

  /** Portiere in tuffo (o a terra): corpo allungato dai piedi ai guanti, guanti bianchi alle estremità. */
  drawDive(c, a, X, Y, S, r, shirt, trim) {
    const v = a.dive;
    const R = this.keeperReach(a);
    const side = v.dx || v.dy;
    const ang = side ? Math.atan2(v.dy, v.dx) : Math.PI / 2;
    const half = side ? (Math.hypot(R.bx - R.ax, R.by - R.ay) * S) / 2 + r * 0.3 : R.r * S * 0.85;
    c.save();
    c.translate(X((R.ax + R.bx) / 2), Y((R.ay + R.by) / 2));
    c.rotate(ang);
    c.fillStyle = 'rgba(0,0,0,0.3)';
    c.beginPath(); c.ellipse(3, 4, half, r * 0.72, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = shirt;
    c.beginPath(); c.ellipse(0, 0, half, r * 0.72, 0, 0, Math.PI * 2); c.fill();
    c.lineWidth = Math.max(2, r * 0.25); c.strokeStyle = trim; c.stroke();
    c.fillStyle = '#f6f6f6'; c.strokeStyle = '#222'; c.lineWidth = 1.5;
    const g = Math.max(3, r * 0.34);
    const ends = side ? [[half, -r * 0.42], [half, r * 0.42]] : [[half, 0], [-half, 0]];
    for (const [gx, gy] of ends) { c.beginPath(); c.arc(gx, gy, g, 0, Math.PI * 2); c.fill(); c.stroke(); }
    c.restore();
  }
}
