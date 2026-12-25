// PassaMano tra amici (market.net): in una stanza multiplayer ognuno vede gli annunci degli altri, scrive a chi vende, tratta il
// prezzo e fissa l'orario. L'incontro al garage, le due firme e lo scambio tra soldi e chiavi sono in friendsale.js.
// Viaggia tutto con l'evento «usato» (multiplayer.sendEvent); d.t dice che cosa è:
//   hi { me, a, ads }  chi sono e che cosa vendo (a: 1 = rispondimi)       ads { ads }  i miei annunci sono cambiati
//   fr { f }           mandami la foto f                                   ph { f, i, n, b }  pezzo i di n della foto f
//   do { x, a, n, v }  mossa a della trattativa x (versione v)             msg { x, s } testo libero
//   cq { x, v }        a che punto siamo? (chi compra)                     cs { x, v, st… } siamo qui (chi vende)
//   gone { x }         questa trattativa non c'è più                       mt { x, k… } incontro, firme, soldi e chiavi
// me = identificativo salvato (state.market.me): le chat restano anche se l'amico esce e rientra con un altro numero di stanza.
// Le frasi pronte le scrive ogni telefono nella sua lingua (viaggia solo il codice); il testo libero non si traduce mai.
// Se due mosse si incrociano vale lo stato di chi vende. Tutto ciò che arriva dalla rete è ripulito.
import { VEHICLE_MODELS } from './items.js';
import { formatMoney } from './birthdata.js';
import { licenseFor, plateFor } from './licenses.js';
import { audio } from './audio.js';
import { cleanText, multiplayer } from './multiplayer.js';
import { FACES, MAX_ADS, REPLY, condText, kmText, nice } from './marketdata.js';
import { btn, esc, plateHtml, signHtml, stepOf } from './marketphone.js';
import { FriendSale } from './friendsale.js';

const PART = 1800, PARTS = 40; // caratteri di una foto per messaggio e messaggi per foto
const RATE = 12; // messaggi di foto al secondo (il limite di un ospite è 40 eventi al secondo)
const ASK_AGAIN = 12000; // ms: una foto non arrivata si richiede dopo
const JOBS = 24; // foto in coda al massimo
const MSG_MAX = 160;
const OPEN_MAX = 4; // trattative aperte con lo stesso amico
const JPEG = 'data:image/jpeg;base64,';
const ID = /^[a-z0-9]{3,16}$/, UID = /^[A-Za-z0-9_-]{1,40}$/, PID = /^[a-z0-9]{4,8}$/, B64 = /^[A-Za-z0-9+/=]{1,1800}$/;
const DEAD = new Set(['closed', 'done']);
const LIVE = new Set(['talk', 'offer', 'time', 'timeBack', 'set']);

export const int = (v, a, b) => (Number.isFinite(v) ? Math.max(a, Math.min(b, Math.round(v))) : null);
const test = (re, s) => typeof s === 'string' && re.test(s);
const token = (n) => Array.from({ length: n }, () => Math.floor(Math.random() * 36).toString(36)).join('');

/** Impronta di una foto (FNV-1a): la stessa foto non si scarica due volte. */
function print(s) {
  let h = 2166136261, k = 5381;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h = Math.imul(h ^ c, 16777619); k = (Math.imul(k, 33) + c) | 0; }
  return ((h >>> 0).toString(36) + (k >>> 0).toString(36)).slice(0, 8).padEnd(4, '0');
}

/**
 * Una mossa della trattativa fatta da who ('b' = chi compra, 's' = chi vende): i campi che cambiano, null se non è il suo
 * momento. È la stessa funzione sui due telefoni: partendo dallo stesso punto arrivano allo stesso punto.
 * by = chi ha fatto l'ultima proposta (cifra o orario); price = cifra su cui siete d'accordo.
 */
export function move(c, who, a, n, listed) {
  const mine = c.by === who, money = Number.isInteger(n) && n >= 5 && n <= 999000;
  // Prezzo fatto: se l'appuntamento c'era già resta quello
  const agree = (price) => ({ st: c.when ? 'set' : 'time', price, offer: 0, by: '' });
  if (!LIVE.has(c.st)) return null;
  switch (a) {
    case 'buy': return who === 'b' && (c.st === 'talk' || (c.st === 'offer' && mine)) && money && n === listed ? agree(n) : null;
    case 'bid': return money && !(c.st === 'offer' && mine && n === c.offer) ? { st: 'offer', offer: n, by: who, when: c.st === 'set' || c.st === 'offer' ? c.when : 0 } : null;
    case 'yes': return c.st === 'offer' && !mine && n === c.offer ? agree(n) : null;
    case 'no': return c.st === 'offer' && !mine ? (c.price ? agree(c.price) : { st: 'talk', offer: 0, by: '' }) : null;
    case 'when': return (c.st === 'time' || c.st === 'timeBack') && n > 0 ? { st: 'timeBack', when: n, by: who } : null;
    case 'ok': return c.st === 'timeBack' && !mine ? { st: 'set', by: '' } : null;
    case 'move': return c.st === 'set' || c.st === 'timeBack' ? { st: 'time', when: 0, by: '' } : null;
    case 'late': return who === 's' && c.st === 'set' ? { st: 'time', when: 0, by: '' } : null; // non vi siete visti
    case 'bye': return { st: 'closed', by: '' };
    default: return null;
  }
}

/** Annuncio di un amico, ripulito: nome e targa si ricavano dal modello e dall'identificativo del mezzo. */
function cleanAd(o) {
  if (!o || typeof o !== 'object' || !test(ID, o.i) || !test(UID, o.u) || typeof o.m !== 'string' || !Object.prototype.hasOwnProperty.call(VEHICLE_MODELS, o.m)) return null;
  const def = VEHICLE_MODELS[o.m], price = int(o.p, 5, 999000);
  if (def.hidden || price == null) return null;
  return {
    id: o.i, uid: o.u, model: o.m, name: def.name, plate: o.np ? '' : plateFor(o.m, o.u) || '', color: int(o.c, 0, 0xffffff) ?? def.colors[0], km: int(o.k, 0, 1e9) ?? 0,
    cond: int(o.h, 0, 100) ?? 100, price, busy: !!o.d, f: (Array.isArray(o.f) ? o.f : []).filter((x) => test(PID, x)).slice(0, 3),
  };
}

export class MarketNet {
  constructor(market) {
    this.m = market;
    this.mp = multiplayer;
    this.friends = new Map(); // numero nella stanza → { id, me, name, ads }
    this.greeted = new Set();
    this.photos = new Map(); // impronta → { f, src, parts, n, asked }
    this.prints = new WeakMap(); // foto di un mio annuncio → impronta
    this.jobs = []; // foto da spedire: { f, to: [numeri], parts, i }
    this.budget = 0;
    this.known = new Set(); // annunci già visti nella scheda «Amici»
    this.sel = null; // annuncio aperto: { p: chi vende, id }
    this.bid = 0;
    this.dirty = false;
    this.t = 0;
    this.adsT = 0;
    if (!market.data.me) market.data.me = token(10);
    this.sale = new FriendSale(this);
  }

  dispose() { this.sale.dispose(); this.friends.clear(); this.jobs = []; }

  get game() { return this.m.game; }
  get room() { return this.mp.inRoom; }
  send(d, id = null) { return this.mp.sendEvent('usato', d, id ? [id] : null); }
  /** Differenza tra il tuo calendario e quello della stanza (minuti): sulla rete viaggiano gli orari dell'host. */
  get skew() { const g = this.game; return (g.day - g.railDay()) * 1440; }

  /** L'amico con questo identificativo, se è nella stanza. */
  online(me) { for (const f of this.friends.values()) if (f.me === me && this.mp.peers.has(f.id)) return f; return null; }
  chat(me, x) { return this.m.data.chats.find((c) => c.peer === me && c.x === x) || null; }
  /** L'annuncio di una trattativa: il tuo, o quello dell'amico da cui compri (null se non c'è più o se è uscito). */
  adOf(c) {
    if (!c.buy) return this.m.ad(c.ad);
    const f = this.online(c.peer);
    return (f && f.ads.find((a) => a.id === c.aid)) || null;
  }

  /* ---------- Annunci e foto ---------- */
  changed() { this.dirty = true; }

  print(photo) {
    let f = this.prints.get(photo);
    if (!f) this.prints.set(photo, f = print(photo.src));
    return f;
  }

  wire() {
    return this.m.data.ads.filter((a) => this.sale.mine(a.uid)).slice(0, MAX_ADS).map((a) => ({
      i: a.id, u: a.uid, m: a.model, c: a.color, k: a.km, h: a.cond, p: a.price, d: a.st === 'deal' ? 1 : 0, np: a.plate ? 0 : 1, f: a.photos.filter((p) => p.src.startsWith(JPEG)).map((p) => this.print(p)),
    }));
  }

  hello(id, ask) { this.greeted.add(id); this.send({ t: 'hi', me: this.m.data.me, a: ask ? 1 : 0, ads: this.wire() }, id); }

  photo(f) {
    let p = this.photos.get(f);
    if (!p) {
      this.photos.set(f, p = { f, src: '', parts: [], n: 0, asked: 0 });
      if (this.photos.size > 80) this.photos.delete(this.photos.keys().next().value); // le più vecchie (gli annunci aperti tengono le loro)
    }
    return p;
  }

  /** Chiede una foto che non c'è ancora (solo quando la stai per guardare). */
  want(fr, p) {
    const t = performance.now();
    if (p.src || (p.asked && t - p.asked < ASK_AGAIN)) return;
    p.asked = t;
    p.parts = [];
    this.send({ t: 'fr', f: p.f }, fr.id);
  }

  /** Un amico chiede una foto: se la sto già per spedire si aggiunge ai destinatari. */
  serve(id, f) {
    if (!test(PID, f)) return;
    const job = this.jobs.find((j) => j.f === f && j.i === 0);
    if (job) { if (!job.to.includes(id)) job.to.push(id); return; }
    if (this.jobs.length >= JOBS || this.jobs.some((j) => j.f === f && j.to.includes(id))) return;
    for (const a of this.m.data.ads) {
      const p = a.photos.find((q) => q.src.startsWith(JPEG) && this.print(q) === f);
      if (!p) continue;
      const b = p.src.slice(JPEG.length), n = Math.ceil(b.length / PART);
      if (n <= PARTS) this.jobs.push({ f, to: [id], b, n, i: 0 });
      return;
    }
  }

  ship(dt) {
    if (!this.jobs.length) { this.budget = 0; return; }
    this.budget = Math.min(3, this.budget + dt * RATE);
    while (this.budget >= 1 && this.jobs.length) {
      const j = this.jobs[0];
      this.budget -= 1;
      j.to = j.to.filter((id) => this.mp.peers.has(id));
      if (j.to.length) this.mp.sendEvent('usato', { t: 'ph', f: j.f, i: j.i, n: j.n, b: j.b.slice(j.i * PART, (j.i + 1) * PART) }, j.to);
      if (!j.to.length || ++j.i >= j.n) this.jobs.shift();
    }
  }

  /** Pezzo di foto ricevuto: si accetta solo se l'avevo chiesta e se alla fine l'impronta torna. */
  receive(d) {
    const p = test(PID, d.f) ? this.photos.get(d.f) : null, n = int(d.n, 1, PARTS), i = int(d.i, 0, PARTS - 1);
    if (!p || p.src || !p.asked || n == null || i == null || i >= n || !test(B64, d.b)) return;
    if (p.n !== n) { p.n = n; p.parts = []; }
    p.parts[i] = d.b;
    for (let k = 0; k < n; k++) if (!p.parts[k]) return;
    const src = JPEG + p.parts.join('');
    p.parts = [];
    if (!p.f || !src.startsWith(`${JPEG}/9j/`) || print(src) !== p.f) return;
    p.src = src;
    this.m.phone.refresh();
  }

  /** Annunci di un amico: quelli nuovi si annunciano, le trattative di quelli spariti si chiudono. */
  list(fr, raw, first) {
    const g = this.game, old = new Set(fr.ads.map((a) => a.id));
    fr.ads = (Array.isArray(raw) ? raw : []).slice(0, MAX_ADS).map(cleanAd).filter(Boolean);
    for (const a of fr.ads) a.photos = a.f.map((f) => this.photo(f));
    if (!first) for (const a of fr.ads) if (!old.has(a.id)) g.notify('PassaMano', `${fr.name} vende ${a.name} a ${formatMoney(a.price)}.`, '🏷️');
    for (const c of [...this.m.data.chats]) if (c.buy && c.peer === fr.me && LIVE.has(c.st) && !fr.ads.some((a) => a.id === c.aid) && !this.sale.pending(c)) this.over(c, 'Il veicolo non è più in vendita.');
    this.m.phone.refresh();
  }

  /** La trattativa finisce senza vendita: resta una riga al centro della chat. */
  over(c, note) {
    const src = this.adOf(c);
    c.thumb = c.thumb || this.m.thumb(src);
    c.st = 'closed';
    this.sale.drop(c);
    if (note) this.m.note(c, note);
    if (!c.buy && src) { const was = src.st; this.m.free(src); if (src.st !== was) this.changed(); }
    this.m.phone.refresh();
  }

  seen() { for (const f of this.friends.values()) for (const a of f.ads) this.known.add(`${f.me}/${a.id}`); }
  fresh() { let n = 0; for (const f of this.friends.values()) for (const a of f.ads) if (!this.known.has(`${f.me}/${a.id}`)) n += 1; return n; }

  /* ---------- Trattativa ---------- */
  /** Frase pronta della mossa a, scritta da who. */
  said(c, who, a, n) {
    const p = formatMoney(n);
    switch (a) {
      case 'hello': return `Ciao! Mi interessa l'annuncio «${c.name}».`;
      case 'buy': return `Lo prendo al prezzo dell'annuncio: ${p}.`;
      case 'bid': return who === 'b' ? `Ti offro ${p}.` : REPLY.counter(p);
      case 'yes': return REPLY.accept(p);
      case 'no': return 'A questa cifra no, mi dispiace.';
      case 'when': return this.sale.here(this.soon(n) ? 'Ci vediamo adesso davanti al garage?' : `Ci vediamo ${this.m.when(n)} davanti al garage?`);
      case 'ok': return this.soon(c.when) ? 'Va bene, arrivo subito.' : REPLY.timeYes(this.m.when(c.when));
      case 'move': return REPLY.move;
      default: return REPLY.drop;
    }
  }

  soon(t) { return t <= this.m.now + 4; }

  log(c, mine, a, n) {
    if (a === 'late') { this.m.note(c, 'Appuntamento saltato: scegliete un altro orario.'); return; }
    const text = this.said(c, !!c.buy === mine ? 'b' : 's', a, n);
    if (mine) this.m.mine(c, text, 1); else this.m.they(c, text, false, 1);
  }

  /** Fai una mossa: cambia lo stato, scrive la frase e la manda all'amico. */
  act(c, a, n = 0) {
    const fr = this.online(c.peer), ad = this.adOf(c), next = move(c, c.buy ? 'b' : 's', a, n, ad ? ad.price : 0);
    if (!next || (!fr && a !== 'bye') || this.sale.pending(c)) return false;
    Object.assign(c, next);
    c.v += 1;
    if (fr) this.send({ t: 'do', x: c.x, a, n: a === 'when' ? n - this.skew : n, v: c.v }, fr.id);
    this.log(c, true, a, n);
    this.after(c);
    return true;
  }

  after(c) {
    if (DEAD.has(c.st)) { this.over(c, ''); return; }
    if (c.st !== 'set') this.sale.drop(c);
    if (c.st === 'set') { c.rem = 0; c.arr = 0; c.both = 0; }
    if (!c.buy) { const ad = this.m.ad(c.ad), was = ad && ad.st; if (ad) { if (c.st === 'set') ad.st = 'deal'; else this.m.free(ad); if (ad.st !== was) this.changed(); } }
    if (c.st === 'set') this.m.save();
    this.m.phone.refresh();
  }

  /** Scrivi al venditore: riprende la chat aperta o ne comincia una. */
  contact(fr, ad) {
    const D = this.m.data;
    let c = D.chats.find((q) => q.buy && q.peer === fr.me && q.aid === ad.id && LIVE.has(q.st));
    if (!c) {
      c = this.start(fr, { x: this.m.id('x'), buy: 1, aid: ad.id, ad: `${fr.me}:${ad.id}`, uid: ad.uid, name: ad.name });
      this.send({ t: 'do', x: c.x, a: 'hello', ad: ad.id, v: 1 }, fr.id);
      this.log(c, true, 'hello', 0);
    }
    this.m.phone.show(c);
  }

  start(fr, o) {
    const c = { id: this.m.id('c'), v: 1, peer: fr.me, who: { n: fr.name, f: parseInt(print(fr.me), 36) % FACES.length }, st: 'talk', msgs: [], at: 0, unread: 0, wait: null, offer: 0, by: '', price: 0, when: 0, ...o };
    this.m.data.chats.unshift(c);
    this.m.trim();
    return c;
  }

  onDo(fr, d) {
    const a = typeof d.a === 'string' ? d.a : '', v = int(d.v, 1, 1e6), D = this.m.data;
    if (!test(ID, d.x) || v == null) return;
    let c = this.chat(fr.me, d.x);
    if (a === 'hello') {
      const ad = test(ID, d.ad) ? this.m.ad(d.ad) : null;
      if (c || D.chats.filter((q) => q.peer === fr.me && !q.buy && LIVE.has(q.st)).length >= OPEN_MAX) return;
      if (!ad || !this.sale.mine(ad.uid)) { this.send({ t: 'gone', x: d.x }, fr.id); return; }
      c = this.start(fr, { x: d.x, ad: ad.id, uid: ad.uid, name: ad.name });
      this.log(c, false, a, 0);
      return;
    }
    if (!c || DEAD.has(c.st)) { if (a !== 'bye' && !(c && c.st === 'done')) this.send({ t: 'gone', x: d.x }, fr.id); return; }
    const who = c.buy ? 's' : 'b', n = a === 'when' ? int(d.n, 0, 1e9) + this.skew : int(d.n, 0, 1e9) || 0, ad = this.adOf(c);
    const next = a === 'bye' || v === c.v + 1 ? move(c, who, a, n, ad ? ad.price : 0) : null;
    if (!next) {
      // Mosse incrociate o ormai superate: la frase resta nella chat, lo stato è quello di chi vende
      if (['bid', 'when', 'move'].includes(a)) this.log(c, false, a, n);
      if (c.buy) this.send({ t: 'cq', x: c.x, v: c.v }, fr.id); else this.state(fr, c, v);
      return;
    }
    Object.assign(c, next);
    c.v = v;
    this.log(c, false, a, n);
    this.after(c);
  }

  /** Chi vende dice a che punto è la trattativa. */
  state(fr, c, v = 0) {
    c.v = Math.max(c.v, v);
    this.send({ t: 'cs', x: c.x, v: c.v, st: c.st, by: c.by, o: c.offer, p: c.price, w: c.when ? c.when - this.skew : 0 }, fr.id);
  }

  onAsk(fr, d) {
    const c = test(ID, d.x) ? this.chat(fr.me, d.x) : null;
    if (!c || c.buy) { if (test(ID, d.x)) this.send({ t: 'gone', x: d.x }, fr.id); return; }
    if (c.st === 'done') { if (!this.sale.again(fr, c.x)) this.send({ t: 'gone', x: c.x }, fr.id); return; }
    if (c.st === 'closed') this.send({ t: 'gone', x: c.x }, fr.id); else this.state(fr, c, int(d.v, 1, 1e6) || 0);
  }

  onState(fr, d) {
    const c = test(ID, d.x) ? this.chat(fr.me, d.x) : null, v = int(d.v, 1, 1e6);
    if (!c || !c.buy || DEAD.has(c.st) || v == null || v < c.v || !LIVE.has(d.st) || this.sale.pending(c)) return;
    const o = int(d.o, 0, 999000) || 0, p = int(d.p, 0, 999000) || 0, w = int(d.w, 0, 1e9) || 0, by = d.by === 's' || d.by === 'b' ? d.by : '', when = w ? w + this.skew : 0;
    const same = c.st === d.st && c.offer === o && c.price === p && c.by === by && Math.abs(c.when - when) < 2;
    c.v = v;
    if (same) return;
    Object.assign(c, { st: d.st, offer: o, price: p, by, when });
    if (d.st === 'offer' && by === 's') this.log(c, false, 'bid', o);
    else if (d.st === 'timeBack' && by === 's') this.log(c, false, 'when', when);
    this.after(c);
  }

  text(c, s) {
    const fr = this.online(c.peer), t = cleanText(s, MSG_MAX);
    if (!fr || !t || DEAD.has(c.st)) return false;
    this.send({ t: 'msg', x: c.x, s: t }, fr.id);
    this.m.mine(c, t);
    return true;
  }

  /* ---------- Rete ---------- */
  onEvent(id, d) {
    if (!d || typeof d !== 'object' || !this.room) return;
    if (d.t === 'hi') { this.onHi(id, d); return; }
    const fr = this.friends.get(id);
    if (!fr) return; // il suo saluto deve ancora arrivare: update() glielo chiede
    fr.name = this.nameOf(id);
    if (d.t === 'ads') this.list(fr, d.ads, false);
    else if (d.t === 'fr') this.serve(id, d.f);
    else if (d.t === 'ph') this.receive(d);
    else if (d.t === 'do') this.onDo(fr, d);
    else if (d.t === 'cq') this.onAsk(fr, d);
    else if (d.t === 'cs') this.onState(fr, d);
    else if (d.t === 'mt') this.sale.onEvent(fr, d);
    else if (d.t === 'msg' || d.t === 'gone') {
      const c = test(ID, d.x) ? this.chat(fr.me, d.x) : null;
      if (!c || DEAD.has(c.st)) return;
      if (d.t === 'gone') { if (!this.sale.pending(c)) this.over(c, c.buy ? 'Il veicolo non è più in vendita.' : 'La trattativa è stata chiusa.'); return; }
      const t = cleanText(d.s, MSG_MAX), now = performance.now();
      if (t) this.m.they(c, t, now - (fr.msgT || 0) < 900);
      fr.msgT = now;
    }
  }

  nameOf(id) { const r = this.mp.peers.get(id); return (r && r.name) || 'Amico'; }

  onHi(id, d) {
    if (!test(ID, d.me) || d.me === this.m.data.me || !this.mp.peers.has(id)) return;
    const twin = this.online(d.me);
    if (twin && twin.id !== id) return; // identificativo già usato da un altro amico nella stanza
    const old = this.friends.get(id), fr = { id, me: d.me, name: this.nameOf(id), ads: old && old.me === d.me ? old.ads : [], hi: true };
    this.friends.set(id, fr);
    if (d.a) this.hello(id, false);
    for (const c of this.m.data.chats) if (c.peer === fr.me) c.who.n = fr.name;
    this.list(fr, d.ads, true);
    for (const c of this.m.data.chats) if (c.buy && c.peer === fr.me && LIVE.has(c.st)) this.send({ t: 'cq', x: c.x, v: c.v }, id);
    this.sale.resume(fr);
  }

  update(dt) {
    this.sale.update(dt);
    if (!this.room) {
      if (this.friends.size || this.greeted.size) { this.friends.clear(); this.greeted.clear(); this.jobs = []; this.m.phone.refresh(); }
      return;
    }
    this.ship(dt);
    this.adsT -= dt;
    if ((this.t += dt) < 0.3) return;
    this.t = 0;
    let gone = false;
    for (const id of this.greeted) if (!this.mp.peers.has(id)) { this.greeted.delete(id); gone = this.friends.delete(id) || gone; }
    for (const id of this.mp.peers.keys()) if (!this.greeted.has(id)) this.hello(id, true);
    if (gone) this.m.phone.refresh();
    if (this.dirty && this.adsT <= 0) { this.dirty = false; this.adsT = 0.5; this.send({ t: 'ads', ads: this.wire() }); }
  }

  consider(feet, consider) { this.sale.consider(feet, consider); }
  place() { const P = this.sale.place(); return P && { x: P.x, z: P.z, name: P.name }; }

  /* ---------- Schermate ---------- */
  /** Scheda «Amici»: gli annunci di chi è nella stanza. */
  listHtml() {
    const rows = [];
    for (const f of this.friends.values()) {
      for (const a of f.ads) {
        if (a.photos[0]) this.want(f, a.photos[0]);
        rows.push(btn('friend', `${signHtml(a.price, a.photos[0] ? a.photos[0].src : '')}<span class="mk-line"><b>${esc(a.name)}</b>${plateHtml(a.plate)}</span><span class="mk-line soft"><span class="mk-from" data-notr>${esc(f.name)}</span><span>${kmText(a.km)}</span><span>${condText(a.cond)}</span></span>`, 'mk-ad', `data-p="${f.me}" data-id="${a.id}"`));
      }
    }
    return `<div class="mk-body">${rows.length ? rows.join('') : '<div class="mk-empty"><b>Nessun annuncio degli amici</b><p>Quando un amico della stanza mette in vendita un veicolo, lo trovi qui.</p></div>'}</div>`;
  }

  picked() {
    const f = this.sel && this.online(this.sel.p);
    return { f, a: (f && f.ads.find((x) => x.id === this.sel.id)) || null };
  }

  /** L'annuncio di un amico, con quello che serve per decidere: patente e prezzo da nuovo. */
  adHtml() {
    const { f, a } = this.picked(), p = this.m.phone;
    if (!a) return '<div class="mk-body"><div class="mk-empty"><b>L\'annuncio non c\'è più</b></div></div>';
    for (const x of a.photos) this.want(f, x);
    if (p.shot >= a.photos.length) p.shot = 0;
    const strip = a.photos.length > 1 ? `<div class="mk-strip">${a.photos.map((x, i) => btn('look', x.src ? `<img src="${x.src}" alt="">` : '<i class="mk-nopic">📷</i>', i === p.shot ? 'on' : '', `data-i="${i}" aria-label="Foto ${i + 1}"`)).join('')}</div>` : '';
    const L = licenseFor(this.game.state.licenses.held, a.model), chat = this.m.data.chats.some((c) => c.buy && c.peer === f.me && c.aid === a.id && LIVE.has(c.st));
    const rows = [
      ['Vende', `<b data-notr>${esc(f.name)}</b>`], ['Condizioni', `<b>${condText(a.cond)}</b> <span data-notr>${a.cond}%</span>`], ['Chilometri', kmText(a.km)],
      ['Patente', L.need ? `<b data-notr>${L.need}</b> <span>${L.ok ? 'ce l\'hai' : 'non ce l\'hai'}</span>` : 'Non serve'], ['Prezzo da nuovo', formatMoney(VEHICLE_MODELS[a.model].price)],
    ];
    return `<div class="mk-body">${signHtml(a.price, a.photos[p.shot] ? a.photos[p.shot].src : '', 'big')}${strip}
      <span class="mk-line"><b>${esc(a.name)}</b>${plateHtml(a.plate)}</span>${p.sheet(rows)}
      ${a.busy ? '<p class="mk-hint">Ha già fissato un appuntamento con un altro acquirente.</p>' : ''}${btn('write', chat ? 'Torna alla chat' : 'Scrivi a chi vende', 'mk-go')}</div>`;
  }

  /** Orari proponibili: adesso, tra poco, più tardi (tra amici va bene qualsiasi ora). */
  times() {
    const now = Math.round(this.m.now), out = [now];
    for (const d of [30, 60, 120]) { const t = Math.ceil((now + d) / 30) * 30; if (out.every((x) => Math.abs(x - t) >= 20)) out.push(t); }
    return out;
  }

  /** Le risposte in fondo alla chat con un amico. */
  repliesHtml(c) {
    const p = this.m.phone, ad = this.adOf(c), who = c.buy ? 'b' : 's', mine = c.by === who, say = (a, text, cls = '', n = 0) => btn('act', text, cls, `data-do="${a}" data-n="${n}"`);
    if (DEAD.has(c.st)) return c.st === 'closed' && c.buy && ad ? `<div class="mk-reply">${btn('again', 'Scrivi di nuovo', 'mk-alt')}</div>` : '';
    const wrap = (html, cls = '') => `<div class="mk-reply pals ${cls}">${html}</div>`, hint = (t) => `<p class="mk-hint wide">${t}</p>`;
    if (!this.online(c.peer)) return wrap(`${hint('Non è nella stanza: la trattativa riprende quando vi ritrovate.')}${say('bye', 'Chiudi la trattativa', 'mk-alt wide')}`);
    if (p.mode === 'pbid') {
      return wrap(`<div class="mk-price wide">${btn('pless', '−', '', 'aria-label="Abbassa la cifra"')}<label><span data-notr>€</span><input data-keep="mkbid" inputmode="numeric" autocomplete="off" maxlength="7" value="${this.bid}" aria-label="Prezzo"></label>${btn('pplus', '+', '', 'aria-label="Alza la cifra"')}</div>${btn('psend', `Proponi ${formatMoney(this.bid)}`, 'mk-go wide')}${btn('back', 'Indietro', 'mk-alt wide')}`);
    }
    const write = `<div class="mk-send wide"><input data-keep="mkmsg" maxlength="${MSG_MAX}" autocomplete="off" placeholder="Scrivi un messaggio" aria-label="Messaggio">${btn('send', '➤', '', 'aria-label="Invia"')}</div>`;
    const times = () => `${hint(this.sale.here('Quando vi vedete al garage?'))}${this.times().map((t, i) => say('when', i ? this.m.when(t) : 'Adesso', '', t)).join('')}`;
    if (c.st === 'time' || p.mode === 'ptime') return wrap(times() + write);
    switch (c.st) {
      case 'talk': return wrap(`${c.buy && ad ? say('buy', `Compra a ${formatMoney(ad.price)}`, 'main wide', ad.price) : ''}${btn('pbid', c.buy ? 'Fai un\'offerta' : 'Proponi un prezzo', c.buy ? 'wide' : 'main wide')}${write}`);
      case 'offer': return mine ? wrap(`${hint(`Hai proposto ${formatMoney(c.offer)}: aspetta la risposta.`)}${btn('pbid', 'Cambia cifra', 'mk-alt wide')}${write}`)
        : wrap(`${say('yes', `Accetta ${formatMoney(c.offer)}`, 'main wide', c.offer)}${btn('pbid', 'Altra cifra')}${say('no', 'No, grazie')}${write}`);
      case 'timeBack': return mine ? wrap(`${hint(`Hai proposto ${this.m.when(c.when)}: aspetta la conferma.`)}${btn('ptime', 'Cambia orario', 'mk-alt wide')}${write}`)
        : wrap(`${say('ok', this.soon(c.when) ? 'Va bene, arrivo subito' : `Va bene, ${this.m.when(c.when)}`, 'main wide')}${btn('ptime', 'Un altro orario', 'wide')}${write}`);
      default: return wrap(`${btn('pbid', 'Rivedi il prezzo', 'mk-alt wide')}${write}`);
    }
  }

  /** Cifra di partenza della proposta: chi compra sta un po' sotto, chi vende a metà strada. */
  firstBid(c) {
    const ad = this.adOf(c), ask = ad ? ad.price : c.price || c.offer, last = c.offer || c.price;
    return c.buy ? nice(Math.min(ask, last || ask) * 0.9) : nice(last ? (last + ask) / 2 : ask);
  }

  setBid(n) { this.bid = Math.max(5, Math.min(999000, Math.round(n) || 0)); }

  /** Cifra scritta a mano: cambia solo il pulsante, il campo resta com'è. */
  onBid(el) {
    const n = Number(el.value.replace(/\D/g, '')) || 0, go = this.m.phone.root.querySelector('[data-a="psend"]');
    if (el.value !== String(n || '')) el.value = n || '';
    this.setBid(n);
    if (go) go.textContent = `Proponi ${formatMoney(this.bid)}`;
  }

  /** Tocchi sulle schermate degli amici; true = il telefono si è già ridisegnato. */
  action(d, c) {
    const p = this.m.phone, pal = c && c.peer && p.screen === 'mkchat' ? c : null, n = Number(d.n) || 0;
    switch (d.a) {
      case 'friend': this.sel = { p: d.p, id: d.id }; p.shot = 0; p.open('mkfriend'); return true;
      case 'write': { const { f, a } = this.picked(); if (!a) return false; this.contact(f, a); return true; }
      case 'again': { const f = pal && this.online(pal.peer), a = pal && this.adOf(pal); if (!a) return false; this.contact(f, a); return true; }
      case 'bring': this.sale.order(d.uid); return true;
      default: break;
    }
    if (!pal) return false;
    switch (d.a) {
      case 'act': p.mode = null; if (!this.act(pal, String(d.do), n)) audio.error(); return false;
      case 'move': case 'cancel': p.mode = null; this.act(pal, d.a === 'move' ? 'move' : 'bye'); return false;
      case 'pbid': p.mode = 'pbid'; this.setBid(this.firstBid(pal)); return false;
      case 'ptime': p.mode = 'ptime'; return false;
      case 'pless': case 'pplus': {
        const b = this.bid, s = stepOf(d.a === 'pless' ? b - 1 : b);
        this.setBid(d.a === 'pless' ? Math.ceil(b / s - 1) * s : Math.floor(b / s + 1) * s);
        return false;
      }
      case 'psend': {
        // Stessa cifra già sul tavolo: vale come un sì
        const ad = this.adOf(pal), full = pal.buy && pal.st === 'talk' && ad && this.bid === ad.price, yes = pal.st === 'offer' && pal.by !== (pal.buy ? 'b' : 's') && this.bid === pal.offer;
        p.mode = null;
        if (!this.act(pal, full ? 'buy' : yes ? 'yes' : 'bid', this.bid)) audio.error();
        return false;
      }
      case 'send': { const f = p.root.querySelector('[data-keep="mkmsg"]'); if (f && this.text(pal, f.value)) f.value = ''; return false; }
      default: return false;
    }
  }
}
