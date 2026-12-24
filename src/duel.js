// Sfide tra amici al Centro Polisportivo (multiplayer): nuoto, basket e tennis uno contro uno, con punteggio e
// classifica uguali per tutti e due. Dalla segreteria «⚔️ Sfida un amico» → scegli l'amico (nella stessa sala e
// libero) → lui accetta o rifiuta entro 30 s. Chi sfida assegna corsie o postazioni libere (mai quelle di altri amici)
// e manda il via; da lì ognuno gioca la sua parte e i risultati viaggiano con gli eventi della stanza:
//   duel {i, sp} · duelr {i, ok, why} · duelgo {i, sp, la, lb, ha, hb, ra, rb} · duelq {i} (annullata o ritiro)
//   dready {i} (pronto sul blocco) · dres {i, v} (tempo o punti finali) · dping/dpong {i, t} (ritardo di rete)
//   th {i, n, b, sv} (tennis: colpo con la palla) · tp {i, n, a, b, m} (tennis: punto deciso da chi riceve)
// Tutto ciò che arriva dalla rete è ripulito. Qui anche SportsFriends: gli amici che nuotano o tirano a canestro
// nella stessa sala, disegnati nella loro corsia e con il loro pallone (nessuna sovrapposizione con i tuoi bot).
import * as THREE from 'three';
import { multiplayer } from './multiplayer.js';
import { friendsHere, friendName, peerInfo } from './slots.js';
import { makeSwimmer, swimStroke, swimSpot, basketSpots, makeBasketBall, friendLanes, friendHoops, LANE_ORDER, HOOP_SLOTS } from './sportscenes.js';
import { lookFromOutfit } from './player.js';
import { disposeObject3D } from './ui.js';
import { audio } from './audio.js';

const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = (v, lim) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= lim ? v : null);
const int = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null);
const angleDelta = (a) => ((((a + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;

const ID_RE = /^[a-z0-9]{4,10}$/;
const ASK_SECONDS = 30; // tempo per rispondere a una sfida
const GO_SECONDS = 10; // sfida accettata: tempo massimo per ricevere il via
const AWAY_SECONDS = 4; // l'avversario sparito (uscito dalla sala o dalla stanza) da più di così = si è ritirato
const PING_EVERY = 2;
const TENNIS_MSG = ['Rete!', 'Fuori!', 'Doppio rimbalzo!', 'Punto!'];
const DEFAULT_LOOK = { c: { height: 1.76, sex: 'm', skin: 0xd29f78, hair: 0x2e1f15, hairStyle: null, beard: false }, o: {}, u: null };
/** Sfide memorizzate nel salvataggio (una riga per amico, le più recenti). */
export const DUEL_RECORDS_MAX = 30;

/** Sport in cui si può sfidare un amico (tutti al Centro Polisportivo). */
export const DUEL_SPORTS = ['nuoto', 'basket', 'tennis'];
const DUEL_INFO = {
  nuoto: { name: 'Nuoto', icon: '🏊', desc: '50 m stile libero uno contro uno: si parte insieme quando siete pronti tutti e due. Vince il tempo migliore.' },
  basket: { name: 'Basket', icon: '🏀', desc: 'Gara di tiro allo stesso canestro: 15 tiri a testa, vince chi segna di più.' },
  tennis: { name: 'Tennis', icon: '🎾', desc: 'Partita a 5 punti (2 di scarto): tu da una parte della rete, il tuo amico dall\'altra.' },
};
export const duelInfo = (sp) => DUEL_INFO[sp] || null;

/** Riga «2 vinte · 1 pari · 0 perse» di un amico (ogni parola in un elemento suo per la traduzione). */
export function duelRecordHtml(r) {
  if (!r) return '';
  const w = r.w | 0, d = r.d | 0, l = r.l | 0;
  return `<span class="duel-rec"><b>${w}</b> <i>${w === 1 ? 'vinta' : 'vinte'}</i> · <b>${d}</b> <i>pari</i> · <b>${l}</b> <i>${l === 1 ? 'persa' : 'perse'}</i></span>`;
}

/** Due nomi uno contro l'altro (sfida, risultato). */
export function duelVsHtml(a, b) {
  return `<div class="duel-vs"><b data-notr>${esc(a)}</b><i data-notr>VS</i><b data-notr>${esc(b)}</b></div>`;
}

function newId() {
  let s = '';
  while (s.length < 8) s += Math.random().toString(36).slice(2);
  return s.slice(0, 8);
}

/** Risultato finale dalla rete: tempo in secondi (nuoto) o canestri segnati (basket). */
function cleanResult(sp, v) {
  if (sp === 'nuoto') {
    const t = num(v, 1000);
    return t != null && t > 0 && t <= 900 ? Math.round(t * 100) / 100 : null;
  }
  if (sp === 'basket') return int(v, 0, 15);
  return null;
}

/** Colpo di tennis: numero del punto e palla [x, z, h, vx, vz, vh] subito dopo il colpo (campo di chi ha colpito). */
function cleanHit(d) {
  const n = int(d.n, 0, 40);
  const lim = [20, 30, 20, 80, 80, 60];
  const b = Array.isArray(d.b) && d.b.length === 6 ? d.b.map((v, j) => num(v, lim[j])) : null;
  if (n == null || !b || b.some((v) => v == null)) return null;
  return { n, b, sv: d.sv ? 1 : 0 };
}

/** Punto di tennis deciso dall'amico: numero del punto, i suoi punti (a), i tuoi (b) e il motivo. */
function cleanPoint(d) {
  const n = int(d.n, 0, 40), a = int(d.a, 0, 20), b = int(d.b, 0, 20);
  if (n == null || a == null || b == null) return null;
  return { n, a, b, m: TENNIS_MSG.includes(d.m) ? d.m : 'Punto!' };
}

/**
 * Una sfida in corso (lato tuo). role 'a' = chi ha sfidato, 'b' = chi ha accettato. Le scene di gara la usano per
 * sapere quando l'amico è pronto (`rivalReady`), il suo risultato (`rivalValue`), se si è ritirato (`rivalGone`) e il
 * suo stato in diretta (`rivalSport`); il tennis anche per scambiarsi colpi e punti (`send`, `listen`).
 */
export class DuelMatch {
  constructor(service, { i, sp, rival, role, lane = 4, rivalLane = 5, hoop = 0, ring = 0, rivalHoop = 0, rivalRing = 1 }) {
    this.service = service;
    this.game = service.game;
    this.i = i;
    this.sp = sp;
    this.rival = rival;
    this.role = role;
    this.rivalName = friendName(rival);
    this.lane = lane;
    this.rivalLane = rivalLane;
    this.hoop = hoop;
    this.ring = ring;
    this.rivalHoop = rivalHoop;
    this.rivalRing = rivalRing;
    this.rivalReady = false;
    this.rivalValue = null;
    this.myValue = null;
    this.gone = false;
    this.quit = false;
    this.closed = false;
    this.awayT = 0;
    this.pingT = 0.4;
    this.rtt = 0.12;
    this.listener = null;
    this.queue = [];
  }

  /** L'amico si è ritirato, è uscito dalla sala o dalla stanza. */
  get rivalGone() { return this.gone; }

  /** Stato di gara in diretta dell'amico (`sg` ripulito) se è dello sport `k`. */
  rivalSport(k) {
    const rec = multiplayer.peers.get(this.rival);
    const s = rec ? peerInfo(rec) : null;
    return s && s.sg && s.sg.k === k ? s.sg : null;
  }

  send(k, d = {}) {
    if (this.closed) return;
    multiplayer.sendEvent(k, { ...d, i: this.i }, [this.rival]);
  }

  ready() { this.send('dready'); }

  result(v) {
    this.myValue = v;
    this.send('dres', { v });
  }

  /** Ritiro (ESC ×2, uscita dalla sala): l'amico vince a tavolino. */
  forfeit() {
    if (this.quit || this.closed) return;
    this.quit = true;
    this.send('duelq');
  }

  /** Colpi e punti del tennis: arrivano in ordine; quelli giunti prima che la partita ascolti aspettano in coda. */
  listen(fn) {
    this.listener = fn;
    if (fn && this.queue.length) for (const e of this.queue.splice(0)) fn(e.k, e.d);
  }

  emit(k, d) {
    if (this.listener) this.listener(k, d);
    else if (this.queue.length < 24) this.queue.push({ k, d });
  }

  /** Metà del ritardo di andata e ritorno (s): il tempo già volato dalla palla quando arriva il colpo. */
  lag() { return clamp(this.rtt / 2, 0, 0.25); }

  /** Il tuo stato di gara inviato all'amico (e agli altri) con lo stato della stanza. */
  setState(sg) { this.game.mpSport = sg; }

  update(dt) {
    if (this.closed) return;
    const here = multiplayer.peers.has(this.rival) && friendsHere(this.game).some((f) => f.id === this.rival);
    this.awayT = here ? 0 : this.awayT + dt;
    if (!this.gone && this.awayT > AWAY_SECONDS) this.gone = true;
    if ((this.pingT -= dt) <= 0) {
      this.pingT = PING_EVERY;
      this.send('dping', { t: Math.round(performance.now()) });
    }
  }

  close() {
    this.closed = true;
    this.listener = null;
    this.queue.length = 0;
  }
}

/**
 * Sfide del giocatore (`game.duel`): invito, risposta, assegnazione delle corsie/postazioni, via e sorveglianza
 * dell'avversario. Gli eventi arrivano da game.onMpEvent.
 */
export class DuelService {
  constructor(game) {
    this.game = game;
    this.out = null; // sfida inviata { i, sp, to, name, t }
    this.inc = null; // sfida ricevuta { i, sp, from, name, t }
    this.wait = null; // sfida accettata, si aspetta il via { i, sp, from, name, t }
    this.cur = null; // DuelMatch in corso
    this.outClose = null;
    this.incClose = null;
  }

  get busy() { return !!(this.out || this.inc || this.wait || this.cur); }

  /** Motivo per cui ora non si può sfidare (o essere sfidati) da `peerId`: null, 'far' o 'busy'. */
  blocked(peerId) {
    const g = this.game;
    const sc = g.sportsCenter;
    if (g.disposed || !multiplayer.inRoom || !sc || sc.disposed || sc.venue !== 'sports') return 'far';
    if (!friendsHere(g).some((f) => f.id === peerId)) return 'far';
    if (sc.busy || this.busy || g.transitioning) return 'busy';
    if (g.dialogs.isOpen && g.dialogs.locked) return 'busy';
    return null;
  }

  /** Lanci una sfida all'amico `id` nello sport `sp`. */
  challenge(id, sp) {
    const g = this.game;
    const info = DUEL_INFO[sp];
    if (!info) return;
    const name = friendName(id);
    const why = this.blocked(id);
    if (why === 'far') { g.toast(`${name} non è qui al Centro Polisportivo.`, 3000); return; }
    if (why) { g.toast('Finisci prima quello che stai facendo.', 2600); return; }
    const f = friendsHere(g).find((x) => x.id === id);
    if (f && f.s.sg) { g.toast(`${name} è già in gara.`, 2600); return; }
    const i = newId();
    this.out = { i, sp, to: id, name, t: 0 };
    multiplayer.sendEvent('duel', { i, sp }, [id]);
    audio.click();
    const onClose = () => { if (this.out && this.out.i === i) this.cancelOut(); };
    this.outClose = onClose;
    g.dialogs.show({
      title: `⚔️ Sfida inviata · ${info.name}`,
      subtitle: 'Il tuo amico ha 30 secondi per rispondere.',
      body: `${duelVsHtml(g.character.name || 'Tu', name)}
        <p class="duel-wait"><i class="duel-spin"></i><span>In attesa della risposta…</span></p>
        <div class="dlg-buttons"><button class="btn-ghost" data-act="cancel">Annulla la sfida</button></div>`,
      handlers: { cancel: () => g.dialogs.close() },
      onClose,
    });
  }

  onEvent(from, k, d) {
    if (!d || typeof d !== 'object') return;
    const i = typeof d.i === 'string' && ID_RE.test(d.i) ? d.i : null;
    if (!i) return;
    if (k === 'duel') { this.onChallenge(from, i, d); return; }
    if (k === 'duelr') { this.onReply(from, i, d); return; }
    if (k === 'duelgo') { this.onGo(from, i, d); return; }
    if (k === 'duelq') { this.onQuit(from, i); return; }
    const m = this.cur;
    if (!m || m.i !== i || m.rival !== from || m.closed) return;
    if (k === 'dready') m.rivalReady = true;
    else if (k === 'dres') {
      const v = cleanResult(m.sp, d.v);
      if (v != null) m.rivalValue = v;
    } else if (k === 'dping') {
      const t = num(d.t, 1e12);
      if (t != null) m.send('dpong', { t });
    } else if (k === 'dpong') {
      const t = num(d.t, 1e12);
      if (t != null) {
        const s = clamp((performance.now() - t) / 1000, 0, 2);
        m.rtt += (s - m.rtt) * 0.3;
      }
    } else if (k === 'th') {
      const h = cleanHit(d);
      if (h) m.emit('th', h);
    } else if (k === 'tp') {
      const p = cleanPoint(d);
      if (p) m.emit('tp', p);
    }
  }

  /** Un amico ti sfida: finestra con Accetta / Rifiuta (o rifiuto automatico se non puoi). */
  onChallenge(from, i, d) {
    const g = this.game;
    const sp = DUEL_SPORTS.includes(d.sp) ? d.sp : null;
    if (!sp) return;
    const why = this.blocked(from);
    if (why) { multiplayer.sendEvent('duelr', { i, ok: 0, why }, [from]); return; }
    const name = friendName(from);
    const info = DUEL_INFO[sp];
    this.inc = { i, sp, from, name, t: 0 };
    audio.beep(880);
    const onClose = () => { if (this.inc && this.inc.i === i) this.declineInc('no'); };
    this.incClose = onClose;
    g.dialogs.show({
      title: `⚔️ Nuova sfida · ${info.name}`,
      subtitle: 'Rispondi entro 30 secondi.',
      body: `${duelVsHtml(name, g.character.name || 'Tu')}
        <p class="duel-desc"><span>${info.icon}</span> <span>${info.desc}</span></p>
        <div class="dlg-buttons"><button class="btn-solid" data-act="yes">✔ Accetta la sfida</button><button class="btn-ghost" data-act="no">✖ Rifiuta</button></div>`,
      handlers: { yes: () => this.acceptInc(), no: () => g.dialogs.close() },
      onClose,
    });
  }

  acceptInc() {
    const g = this.game;
    const c = this.inc;
    if (!c) return;
    this.inc = null;
    this.closeDialog(this.incClose);
    const why = this.blocked(c.from);
    if (why) {
      multiplayer.sendEvent('duelr', { i: c.i, ok: 0, why }, [c.from]);
      g.toast(why === 'far' ? `${c.name} ha lasciato il Centro Polisportivo.` : 'Finisci prima quello che stai facendo.', 3000);
      return;
    }
    this.wait = { ...c, t: 0 };
    multiplayer.sendEvent('duelr', { i: c.i, ok: 1 }, [c.from]);
    g.toast('Sfida accettata: si parte!', 2200);
  }

  declineInc(why = 'no') {
    const c = this.inc;
    if (!c) return;
    this.inc = null;
    multiplayer.sendEvent('duelr', { i: c.i, ok: 0, why }, [c.from]);
    this.closeDialog(this.incClose);
  }

  /** Risposta alla tua sfida: rifiuto (con il motivo) o via con corsie/postazioni assegnate da te. */
  onReply(from, i, d) {
    const g = this.game;
    const o = this.out;
    if (!o || o.i !== i || o.to !== from) {
      // Risposta a una sfida che non c'è più: se l'amico aveva accettato, non deve aspettare il via
      if (d.ok === 1) multiplayer.sendEvent('duelq', { i }, [from]);
      return;
    }
    this.closeOut();
    if (d.ok !== 1) {
      const why = d.why === 'busy' || d.why === 'far' ? d.why : 'no';
      const text = why === 'busy' ? `${o.name} sta facendo altro in questo momento.` : why === 'far' ? `${o.name} non è qui al Centro Polisportivo.` : `${o.name} ha rifiutato la sfida.`;
      g.toast(text, 3200);
      return;
    }
    const why = this.blocked(from);
    if (why) {
      multiplayer.sendEvent('duelq', { i }, [from]);
      g.toast(why === 'far' ? `${o.name} non è qui al Centro Polisportivo.` : 'La sfida è stata annullata.', 3000);
      return;
    }
    const plan = this.assign(o.sp);
    if (!plan) {
      multiplayer.sendEvent('duelq', { i }, [from]);
      g.toast(o.sp === 'nuoto' ? 'Tutte le corsie sono occupate: riprova tra poco.' : 'Tutti i canestri sono occupati: riprova tra poco.', 3200);
      return;
    }
    multiplayer.sendEvent('duelgo', { i, sp: o.sp, ...plan }, [from]);
    this.begin(new DuelMatch(this, {
      i, sp: o.sp, rival: from, role: 'a',
      lane: plan.la, rivalLane: plan.lb, hoop: plan.ha, ring: plan.ra, rivalHoop: plan.hb, rivalRing: plan.rb,
    }));
  }

  /** Corsie (nuoto) o canestro e anello (basket) liberi dagli altri amici; meglio lo stesso canestro per vedervi tirare. */
  assign(sp) {
    const g = this.game;
    if (sp === 'nuoto') {
      const used = friendLanes(g);
      const free = LANE_ORDER.filter((l) => !used.has(l));
      return free.length >= 2 ? { la: free[0], lb: free[1] } : null;
    }
    if (sp === 'basket') {
      const used = friendHoops(g);
      const free = HOOP_SLOTS.filter(([h, r]) => !used.has(`${h}:${r}`));
      for (const h of [0, 1]) {
        if (!used.has(`${h}:0`) && !used.has(`${h}:1`)) return { ha: h, ra: 0, hb: h, rb: 1 };
      }
      return free.length >= 2 ? { ha: free[0][0], ra: free[0][1], hb: free[1][0], rb: free[1][1] } : null;
    }
    return {};
  }

  /** Il via di chi ti ha sfidato (dopo che hai accettato). */
  onGo(from, i, d) {
    const g = this.game;
    const w = this.wait;
    if (!w || w.i !== i || w.from !== from) { multiplayer.sendEvent('duelq', { i }, [from]); return; }
    this.wait = null;
    const opts = { i, sp: w.sp, rival: from, role: 'b' };
    if (w.sp === 'nuoto') {
      const la = int(d.la, 0, 9), lb = int(d.lb, 0, 9);
      if (la == null || lb == null || la === lb) { multiplayer.sendEvent('duelq', { i }, [from]); return; }
      Object.assign(opts, { lane: lb, rivalLane: la });
    } else if (w.sp === 'basket') {
      const bit = (v) => (v === 1 ? 1 : 0);
      Object.assign(opts, { hoop: bit(d.hb), ring: bit(d.rb), rivalHoop: bit(d.ha), rivalRing: bit(d.ra) });
      if (opts.hoop === opts.rivalHoop && opts.ring === opts.rivalRing) opts.ring = 1 - opts.rivalRing;
    }
    if (this.blocked(from)) {
      multiplayer.sendEvent('duelq', { i }, [from]);
      g.toast('La sfida è stata annullata.', 2600);
      return;
    }
    this.begin(new DuelMatch(this, opts));
  }

  begin(match) {
    const g = this.game;
    this.cur = match;
    if (g.sportsCenter) g.sportsCenter.startDuel(match);
    else { match.forfeit(); this.end(match); }
  }

  /** L'amico annulla la sfida (prima del via) o si ritira (durante la gara). */
  onQuit(from, i) {
    const g = this.game;
    if (this.inc && this.inc.i === i && this.inc.from === from) {
      const c = this.inc;
      this.inc = null;
      this.closeDialog(this.incClose);
      g.toast(`${c.name} ha annullato la sfida.`, 2600);
    } else if (this.wait && this.wait.i === i && this.wait.from === from) {
      this.wait = null;
      g.toast('La sfida è stata annullata.', 2600);
    } else if (this.out && this.out.i === i && this.out.to === from) {
      const o = this.out;
      this.closeOut();
      g.toast(`${o.name} ha annullato la sfida.`, 2600);
    } else if (this.cur && this.cur.i === i && this.cur.rival === from) {
      this.cur.gone = true;
    }
  }

  cancelOut() {
    const o = this.out;
    if (!o) return;
    this.out = null;
    multiplayer.sendEvent('duelq', { i: o.i }, [o.to]);
    this.closeDialog(this.outClose);
  }

  closeOut() {
    this.out = null;
    this.closeDialog(this.outClose);
  }

  /** Chiude la finestra della sfida solo se è ancora quella (senza far scattare il suo onClose). */
  closeDialog(fn) {
    const dl = this.game.dialogs;
    if (fn && dl.isOpen && dl.onClose === fn) {
      dl.onClose = null;
      dl.close();
    }
  }

  /** Fine della sfida in corso (risultato mostrato da SportsCenter). */
  end(match) {
    if (this.cur === match) this.cur = null;
    if (match) match.close();
  }

  update(dt) {
    if (!this.busy) return;
    const g = this.game;
    if (!multiplayer.inRoom) { this.reset(); return; }
    const o = this.out;
    if (o && (o.t += dt) > ASK_SECONDS + 2) {
      this.cancelOut();
      g.toast(`${o.name} non ha risposto alla sfida.`, 3000);
    }
    const c = this.inc;
    if (c) {
      c.t += dt;
      const here = friendsHere(g).some((f) => f.id === c.from);
      if (c.t > ASK_SECONDS || !here || !g.sportsCenter) {
        this.declineInc(c.t > ASK_SECONDS ? 'no' : 'far');
        if (!here) g.toast(`${c.name} ha lasciato il Centro Polisportivo.`, 2600);
      }
    }
    if (this.wait && (this.wait.t += dt) > GO_SECONDS) {
      this.wait = null;
      g.toast('La sfida è stata annullata.', 2600);
    }
    if (this.cur) this.cur.update(dt);
  }

  /** Stanza chiusa o partita smontata: si lascia tutto senza finestre (l'amico vede il ritiro). */
  reset() {
    if (this.out) this.cancelOut();
    if (this.inc) this.declineInc('far');
    this.wait = null;
    if (this.cur) { this.cur.gone = true; this.cur.forfeit(); }
  }

  dispose() {
    this.reset();
    if (this.cur) this.end(this.cur);
  }
}

/**
 * Amici che nuotano o tirano a canestro nella tua stessa sala del Centro Polisportivo: nuotatore nella sua corsia
 * (costume, cuffia della corsia, bracciata, virata, arrivo) e pallone che parte dalle sue mani a ogni tiro. Le
 * corsie e le postazioni degli amici restano libere dai tuoi bot (SwimRace.yieldLanes), così non si sovrappone niente.
 */
export class SportsFriends {
  constructor(game, interior) {
    this.game = game;
    this.I = interior;
    this.root = new THREE.Group();
    interior.group.add(this.root);
    this.swim = new Map(); // id → nuotatore
    this.balls = new Map(); // id → pallone
    this.t = 0;
    this.tmp = new THREE.Vector3();
  }

  update(dt) {
    this.t += dt;
    const g = this.game;
    const P = this.I.pool, C = this.I.court;
    const mine = g.mpSport;
    const seenS = new Set(), seenB = new Set();
    for (const f of friendsHere(g)) {
      const sg = f.s.sg;
      if (!sg) continue;
      if (sg.k === 'sw' && P) {
        if (mine && mine.k === 'sw' && mine.l === sg.l) continue; // corsia contesa: non due nuotatori uno sull'altro
        seenS.add(f.id);
        this.updateSwimmer(f, sg, dt);
      } else if (sg.k === 'bk' && C) {
        seenB.add(f.id);
        this.updateBall(f, sg, dt);
      }
    }
    for (const [id, s] of this.swim) {
      if (seenS.has(id)) continue;
      this.root.remove(s.cont);
      disposeObject3D(s.cont);
      this.swim.delete(id);
    }
    for (const [id, b] of this.balls) {
      if (seenB.has(id)) continue;
      this.root.remove(b.ball);
      disposeObject3D(b.ball);
      this.balls.delete(id);
    }
  }

  updateSwimmer(f, sg, dt) {
    const P = this.I.pool;
    const L = P.z0 - P.z1;
    let s = this.swim.get(f.id);
    const lookKey = JSON.stringify(f.rec.look || null);
    if (s && (s.lane !== sg.l || s.lookKey !== lookKey)) {
      this.root.remove(s.cont);
      disposeObject3D(s.cont);
      this.swim.delete(f.id);
      s = null;
    }
    if (!s) {
      const l = f.rec.look || DEFAULT_LOOK;
      const m = makeSwimmer(lookFromOutfit(l.c, l.o || {}, l.u || null), sg.l, false);
      this.root.add(m.cont);
      s = { lane: sg.l, lookKey, cont: m.cont, person: m.person, u: m.u, p: sg.p, rate: 0, src: sg, srcT: this.t, phase: Math.random() * 6, yaw: Math.PI };
      this.swim.set(f.id, s);
    }
    // Pacchetto nuovo: velocità stimata dai metri, poi metri previsti tra un pacchetto e l'altro
    if (sg !== s.src) {
      const gap = this.t - s.srcT;
      if (gap > 0.02) s.rate = clamp((sg.p - s.src.p) / gap, 0, 4);
      s.src = sg;
      s.srcT = this.t;
    }
    const target = sg.st === 'f' ? 50 : Math.min(50, sg.p + s.rate * Math.min(0.25, this.t - s.srcT));
    if (Math.abs(target - s.p) > 3) s.p = target;
    else s.p += (target - s.p) * (1 - Math.exp(-10 * dt));
    const x = P.lanesX[sg.l];
    const { u, person, cont } = s;
    if (sg.st === 'b') {
      // Sul blocco di partenza
      person.rotation.set(0, 0, 0);
      person.position.set(0, 0, 0);
      u.armL.rotation.set(0, 0, 0); u.armR.rotation.set(0, 0, 0);
      u.foreArmL.rotation.set(0, 0, 0); u.foreArmR.rotation.set(0, 0, 0);
      u.legL.rotation.set(0, 0, 0); u.legR.rotation.set(0, 0, 0);
      u.shinL.rotation.set(0, 0, 0); u.shinR.rotation.set(0, 0, 0);
      s.yaw = Math.PI;
      cont.position.set(x, 0.55, P.z0 + 0.45);
      cont.rotation.set(0, Math.PI, 0);
    } else if (sg.st === 'd') {
      // Tuffo
      const k = clamp(s.p / 3, 0, 1);
      person.rotation.set(k * Math.PI / 2, 0, 0);
      person.position.set(0, -0.07 * k, -0.95 * k);
      u.armL.rotation.x = u.armR.rotation.x = -2.9;
      s.yaw = Math.PI;
      cont.position.set(x, lerp(0.55, 0, k) + Math.sin(k * Math.PI) * 0.45, Math.min(P.z0 + 0.45, P.z0 - s.p));
      cont.rotation.set(0, Math.PI, 0);
    } else if (sg.st === 'f') {
      // Arrivato: aggrappato al bordo
      person.rotation.set(Math.PI / 2, 0, 0);
      person.position.set(0, -0.07, -0.95);
      u.armL.rotation.x = u.armR.rotation.x = -2.6;
      s.yaw = 0;
      cont.position.set(x, 0, P.z0 - 1.1);
      cont.rotation.set(0, 0, 0);
    } else {
      // Bracciata e virata morbida a metà vasca
      person.rotation.set(Math.PI / 2, 0, 0);
      person.position.set(0, -0.07, -0.95);
      s.phase += dt * (1.4 + Math.max(1.2, s.rate) * 1.7);
      swimStroke(u, s.phase);
      const sp = swimSpot(P, Math.min(s.p, 2 * L));
      const want = sp.dir < 0 ? Math.PI : 0;
      s.yaw += angleDelta(want - s.yaw) * (1 - Math.exp(-7 * dt));
      cont.position.set(x, 0, sp.z);
      cont.rotation.set(0, s.yaw, Math.sin(s.phase) * 0.22);
    }
  }

  updateBall(f, sg, dt) {
    const C = this.I.court;
    const hoop = (C.hoops && C.hoops[sg.h]) || C.hoop;
    let b = this.balls.get(f.id);
    if (!b) {
      b = { ball: makeBasketBall(), lastB: sg.b, phase: 'hold', t: 0, made: false, vel: new THREE.Vector3(), from: new THREE.Vector3(), to: new THREE.Vector3(), hoop };
      this.root.add(b.ball);
      this.balls.set(f.id, b);
    }
    const spot = basketSpots(hoop, sg.r)[sg.s];
    const facing = Math.atan2(hoop.x - spot.x, hoop.z - spot.z);
    if (sg.b !== b.lastB) {
      // Nuovo tiro dell'amico: il pallone parte dalle sue mani verso il canestro
      b.lastB = sg.b;
      b.phase = 'shot';
      b.t = 0;
      b.made = !!sg.m;
      b.hoop = hoop;
      b.from.set(spot.x + Math.sin(facing) * 0.25, 2.35, spot.z + Math.cos(facing) * 0.25);
      const side = this.tmp.set(Math.cos(facing), 0, -Math.sin(facing));
      b.to.set(hoop.x, hoop.y + 0.05, hoop.z).addScaledVector(side, sg.o);
      if (!b.made && Math.abs(sg.o) < 0.5) b.to.y += 0.03;
    }
    b.t += dt;
    const ball = b.ball;
    if (b.phase === 'shot') {
      const k = Math.min(1, b.t / 1.05);
      ball.position.lerpVectors(b.from, b.to, k);
      ball.position.y += Math.sin(k * Math.PI) * 1.6;
      ball.rotation.x -= dt * 8;
      if (k >= 1) {
        b.phase = 'after';
        b.t = 0;
        if (b.made) b.vel.set(0, -2.2, 0);
        else {
          const out = this.tmp.set(b.to.x - b.hoop.x, 0, b.to.z - b.hoop.z);
          if (out.lengthSq() < 0.01) out.set(Math.cos(facing), 0, -Math.sin(facing));
          out.normalize();
          b.vel.set(out.x * 2.2, 1.6, out.z * 2.2 - (b.hoop.side || -1) * 1.2);
        }
      }
    } else if (b.phase === 'after') {
      b.vel.y -= 9.8 * dt;
      ball.position.addScaledVector(b.vel, dt);
      if (ball.position.y < 0.12) {
        ball.position.y = 0.12;
        if (Math.abs(b.vel.y) > 0.8) audio.ballBounce(0.25);
        b.vel.y = Math.abs(b.vel.y) * 0.6;
        b.vel.x *= 0.8;
        b.vel.z *= 0.8;
      }
      if (b.t > 1.4) b.phase = 'hold';
    } else {
      // Pallone tra le mani, davanti al petto
      ball.position.set(spot.x + Math.sin(facing) * 0.35, 1.15, spot.z + Math.cos(facing) * 0.35);
    }
  }

  dispose() {
    this.I.group.remove(this.root);
    disposeObject3D(this.root);
    this.swim.clear();
    this.balls.clear();
  }
}
