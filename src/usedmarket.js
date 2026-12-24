// PassaMano (game.market): l'app del telefono per vendere i tuoi veicoli usati. Fotografi il veicolo (phonecam.js), pubblichi
// l'annuncio, un acquirente ti scrive, trattate il prezzo in chat, fissate un orario e lui viene davvero al garage (buyers.js).
// In multiplayer gli stessi annunci si vedono tra amici (marketnet.js, friendsale.js). Schermate in marketphone.js, prezzi e
// frasi in marketdata.js. Stato salvato: state.market = { me, seq, ads, draft, chats, sold, hold, sent, got }.
// Passi di una chat (st): hello → ask → offer → time ⇄ timeBack → set → (missed) → done | closed. Il testo dei messaggi è in
// italiano: lo traduce il DOM, come il resto dell'interfaccia.
import { VEHICLE_MODELS } from './items.js';
import { formatMoney } from './birthdata.js';
import { plateFor } from './licenses.js';
import { localFirstName, localSurname } from './names.js';
import { clockOf } from './railway.js';
import { audio } from './audio.js';
import { PHOTO_MAX, PhoneCamera } from './phonecam.js';
import { MarketPhone } from './marketphone.js';
import { MarketNet } from './marketnet.js';
import { BuyerVisit } from './buyers.js';
import { CHATS_PER_AD, FACES, KINDS, MAX_ADS, OPEN_HOURS, PAY_CASH, REPLY, SAY, STAY, firstOffer, nice, pickKind, priceMood, valueOf } from './marketdata.js';

const TICK = 0.25; // s tra un controllo e l'altro
const REMIND = 30; // minuti di gioco prima dell'appuntamento in cui arriva il promemoria
const LEAD = 20; // minuti prima in cui l'acquirente si incammina
const FULL = { warm: 0.6, hurry: 0.85, picky: 0.35, young: 0.35, haggler: 0 }; // accetta subito il prezzo dell'annuncio
const YES = { warm: 0.6, hurry: 0.85, picky: 0.45, young: 0.55, haggler: 0.3 }; // accetta il tuo rilancio se ci arriva
const KEEP_CHATS = 14, KEEP_MSGS = 40, KEEP_SOLD = 12;
const DEAD = new Set(['closed', 'done']);

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export class UsedMarket {
  constructor(game) {
    this.game = game;
    this.rnd = Math.random;
    this.t = 0;
    this.visit = null; // acquirente in arrivo o davanti al garage
    this.away = []; // acquirenti che se ne vanno (a piedi o con il veicolo comprato)
    this.phone = new MarketPhone(this);
    this.net = new MarketNet(this);
    if (!game.phonecam) game.phonecam = new PhoneCamera(game);
  }

  dispose() {
    for (const q of this.visits()) q.dispose();
    this.visit = null;
    this.away = [];
    this.net.dispose();
    this.phone.dispose();
  }

  get data() { return this.game.state.market; }
  visits() { return this.visit ? [this.visit, ...this.away] : this.away; }
  /** L'acquirente di turno se ne va: resta in scena finché non è lontano. */
  dismiss() { const q = this.visit; if (!q) return; this.visit = null; q.leave(); this.away.push(q); }
  /** Minuto assoluto del tuo calendario (da ospite resta il tuo: marketnet.js converte gli orari della stanza). */
  get now() { const g = this.game; return (g.day - 1) * 1440 + g.hour * 60; }
  /** Gli acquirenti scrivono solo quando sei nella tua città: il garage è lì. */
  get home() { const g = this.game; return !g.abroad && !g.guest && !!g.garage.door; }

  ad(id) { return this.data.ads.find((a) => a.id === id) || null; }
  chat(id) { return this.data.chats.find((c) => c.id === id) || null; }
  /** Un tuo veicolo presente in questa città (mai noleggi, rubati o mezzi di servizio). */
  vehicle(uid) { return this.game.vehicles.list.find((v) => v.uid === uid && v.owner === 'player' && !v.rental) || null; }
  forSale() { return this.game.vehicles.list.filter((v) => v.owner === 'player' && !v.rental && VEHICLE_MODELS[v.model] && !VEHICLE_MODELS[v.model].hidden); }
  unread() { return this.data.chats.reduce((n, c) => n + (c.unread || 0), 0); }
  id(p) { this.data.seq += 1; return `${p}${this.data.seq.toString(36)}${Math.floor(1296 + this.rnd() * 45360).toString(36)}`; }

  /** Dati dell'annuncio presi dal veicolo com'è adesso. */
  facts(v) {
    return { model: v.model, color: v.color, name: v.name, plate: plateFor(v.model, v.uid) || '', km: Math.round(v.odo || 0), cond: Math.round(v.health), value: valueOf(v) };
  }

  where(v) {
    if (v.inGarage) return 'Nel garage di casa';
    const f = this.game.mapPosition(), d = Math.hypot(v.body.position.x - f.x, v.body.position.z - f.z);
    return v === this.game.driving ? 'Lo stai guidando' : `Parcheggiato a ${Math.round(d)} m`;
  }

  /** «oggi alle 15:30», «domani alle 10:00». */
  when(t) {
    const d = Math.floor(t / 1440) - Math.floor(this.now / 1440), h = clockOf(t);
    return d <= 0 ? `oggi alle ${h}` : d === 1 ? `domani alle ${h}` : `dopodomani alle ${h}`;
  }

  /* ---------- Annuncio ---------- */
  startDraft(v) {
    const d = this.data.draft;
    if (!d || d.uid !== v.uid) this.data.draft = { uid: v.uid, price: valueOf(v), photos: [] };
    return this.data.draft;
  }

  setDraftPrice(p) {
    const d = this.data.draft;
    if (d) d.price = clamp(Math.round(p) || 0, 5, 999000);
  }

  /** Apre la fotocamera per la bozza o per un annuncio già online; ritorna il motivo se non si può. */
  shoot(target) {
    const g = this.game, v = this.vehicle(target.uid);
    if (!v) return 'Questo veicolo non è più tuo.';
    if (target.photos.length >= PHOTO_MAX) return 'Hai già tre foto: tocca una foto per toglierla.';
    const why = g.phonecam.whyNot(v);
    if (why) return why;
    const screen = g.tabMenu.phoneScreen, stack = g.tabMenu.phoneStack.slice();
    g.phonecam.open(v, target.photos, (shots, quiet) => {
      target.photos = shots;
      if (target.id) this.net.changed();
      if (quiet || !g.tabMenu.phoneOpen) return;
      g.tabMenu.phoneStack = stack;
      g.tabMenu.phoneScreen = screen;
      g.tabMenu.renderPhone();
    });
    return null;
  }

  publish() {
    const d = this.data.draft, v = d && this.vehicle(d.uid);
    if (!v) return 'Questo veicolo non è più tuo.';
    if (!d.photos.length) return 'Serve almeno una foto.';
    if (this.data.ads.length >= MAX_ADS) return `Puoi avere ${MAX_ADS} annunci insieme: ritirane uno.`;
    if (this.data.ads.some((a) => a.uid === v.uid)) return 'Questo veicolo ha già un annuncio.';
    const ad = { id: this.id('a'), uid: v.uid, ...this.facts(v), price: d.price, photos: d.photos, at: Math.round(this.now), next: 0, views: 0, n: 0, st: 'on' };
    ad.next = this.pause(ad);
    this.data.ads.unshift(ad);
    this.data.draft = null;
    this.phone.adId = ad.id;
    audio.confirm();
    this.net.changed();
    this.save();
    return null;
  }

  setPrice(ad, p) {
    ad.price = clamp(Math.round(p) || 0, 5, 999000);
    ad.next = Math.min(ad.next, this.pause(ad));
    this.net.changed();
  }

  /** Secondi veri prima che scriva il prossimo: dipendono da prezzo, foto, ora e da quanti hanno già scritto. */
  pause(ad) {
    const [a, b] = priceMood(ad.price / ad.value).wait, best = Math.max(0.2, ...ad.photos.map((p) => p.q)), h = this.game.hour;
    const q = clamp(best + 0.06 * (new Set(ad.photos.map((p) => p.view)).size - 1), 0, 1);
    return (a + this.rnd() * (b - a)) * (1.25 - 0.5 * q) * (h < 7 || h > 23 ? 1.5 : 1) * (ad.n ? 1.5 : 1);
  }

  /** Toglie l'annuncio; gli acquirenti ancora in chat lo vedono sparire. */
  withdraw(ad, { quiet = false, sold = null } = {}) {
    this.data.ads = this.data.ads.filter((a) => a !== ad);
    if (this.visit && this.visit.c.ad === ad.id && this.visit.c !== sold) this.dismiss();
    for (const c of this.data.chats) {
      if (c.ad !== ad.id || DEAD.has(c.st) || c === sold) continue;
      c.thumb = c.thumb || this.thumb(ad);
      c.st = 'closed';
      c.wait = null;
      if (c.peer) continue; // gli amici lo sanno da marketnet.js
      if (!quiet) this.they(c, SAY.gone, true);
    }
    this.net.changed();
  }

  thumb(ad) { return ad && ad.photos[0] ? ad.photos[0].src : ''; }

  /* ---------- Chat ---------- */
  /** m: 1 tuo, 0 dell'altro, 2 nota al centro; k = frase pronta (in una chat tra amici il testo libero non si traduce). */
  push(c, m, t, k = 0) {
    c.msgs.push({ m, t, at: Math.round(this.now), ...(k ? { k: 1 } : {}) });
    if (c.msgs.length > KEEP_MSGS) c.msgs.splice(0, c.msgs.length - KEEP_MSGS);
    c.at = Math.round(this.now);
    // La chat più recente in cima
    const i = this.data.chats.indexOf(c);
    if (i > 0) { this.data.chats.splice(i, 1); this.data.chats.unshift(c); }
  }

  /** Scrive l'altro: notifica se non stai già guardando la chat. */
  they(c, text, quiet = false, k = 0) {
    const g = this.game;
    this.push(c, 0, text, k);
    if (this.phone.watching(c)) audio.keyClick();
    else {
      c.unread = (c.unread || 0) + 1;
      if (!quiet) g.notify('PassaMano', text, '🏷️', !!c.peer && !k, c.who.n);
    }
    this.phone.refresh();
  }

  mine(c, text, k = 0) {
    this.push(c, 1, text, k);
    audio.click();
  }

  /** Riga al centro della chat: qualcosa è successo, non l'ha scritto nessuno. */
  note(c, text, quiet = false) {
    this.push(c, 2, text, 1);
    if (!quiet && !this.phone.watching(c)) { c.unread = (c.unread || 0) + 1; this.game.notify('PassaMano', text, '🏷️', false, c.who.n); }
    this.phone.refresh();
  }

  /** Le conversazioni finite più vecchie si cancellano. */
  trim() {
    const D = this.data;
    while (D.chats.length > KEEP_CHATS) {
      const i = D.chats.map((x) => DEAD.has(x.st)).lastIndexOf(true);
      if (i < 0) break;
      D.chats.splice(i, 1);
    }
  }

  think(c, a, secs = 0) { c.wait = { t: secs || 2 + this.rnd() * 2.8, a }; }

  /** Un nuovo acquirente scrive per l'annuncio. */
  contact(ad) {
    const D = this.data, R = this.rnd;
    ad.next = this.pause(ad);
    if (D.chats.filter((c) => c.ad === ad.id && !DEAD.has(c.st)).length >= CHATS_PER_AD) return null;
    const kind = pickKind(priceMood(ad.price / ad.value).id, R), K = KINDS[kind], s = R() < 0.5 ? 'm' : 'f';
    const c = {
      id: this.id('c'), ad: ad.id, who: { n: `${localFirstName(s)} ${localSurname()}`, s, k: kind, f: Math.floor(R() * FACES.length) }, name: ad.name,
      st: 'hello', msgs: [], at: 0, unread: 0, wait: null, q: K.asks.slice(), left: K.patience, max: nice(ad.value * (K.budget[0] + R() * (K.budget[1] - K.budget[0]))),
      offer: 0, price: 0, when: 0, lied: false, soft: 1,
    };
    ad.n += 1;
    D.chats.unshift(c);
    this.trim();
    this.they(c, SAY.hello[kind](ad.name));
    return c;
  }

  /** Le tue risposte possibili adesso: [{ id, text, at? }] (vuoto mentre l'altro sta scrivendo). */
  options(c) {
    if (c.wait || c.peer) return [];
    switch (c.st) {
      case 'hello': return [{ id: 'yes', text: REPLY.yes }, { id: 'no', text: REPLY.no }];
      case 'ask': return ({ why: ['other', 'unused', 'money'], damage: ['clean', 'honest', 'see'], papers: ['papers', 'half'] })[c.ask].map((id) => ({ id, text: REPLY[id] }));
      case 'offer': return [{ id: 'accept', text: `Accetta ${formatMoney(c.offer)}` }, { id: 'counter', text: 'Fai una controproposta' }, { id: 'firm', text: 'Prezzo fermo' }, { id: 'refuse', text: 'No, grazie' }];
      case 'time': return this.slots().map((at) => ({ id: 'time', at, text: this.when(at) }));
      case 'timeBack': return [{ id: 'timeYes', text: REPLY.timeYes(this.when(c.when)) }, { id: 'timeOther', text: REPLY.timeOther }];
      case 'missed': return [{ id: 'retry', text: REPLY.retry }, { id: 'drop', text: REPLY.drop }];
      default: return [];
    }
  }

  /** Orari proponibili: tra poco, nel pomeriggio, domani (mai sopra un altro appuntamento). */
  slots() {
    const now = this.now, out = [], day = Math.floor(now / 1440) * 1440;
    const busy = this.data.chats.filter((c) => c.st === 'set').map((c) => c.when);
    const add = (t) => {
      const h = (t % 1440) / 60;
      if (h >= OPEN_HOURS[0] && h <= OPEN_HOURS[1] && t > now + 30 && out.length < 4 && !out.some((x) => Math.abs(x - t) < 45) && !busy.some((x) => Math.abs(x - t) < STAY + 30)) out.push(t);
    };
    add(Math.ceil((now + 45) / 30) * 30);
    add(Math.ceil((now + 170) / 60) * 60);
    for (const h of [10, 17, 12, 19]) add(day + 1440 + h * 60);
    add(day + 2880 + 600);
    return out.sort((a, b) => a - b);
  }

  /** Hai scelto una risposta (id, eventuale prezzo o orario). */
  choose(c, id, arg = 0) {
    const ad = this.ad(c.ad), g = this.game;
    if (c.wait || c.peer || !ad) return;
    switch (id) {
      case 'yes': this.mine(c, REPLY.yes); this.think(c, 'next'); break;
      case 'no': this.mine(c, REPLY.no); this.end(c, SAY.bye); break;
      case 'other': case 'unused': case 'see': case 'half': this.mine(c, REPLY[id]); if (id === 'see') c.left = Math.max(1, c.left - 1); this.think(c, 'next'); break;
      case 'money': this.mine(c, REPLY.money); c.soft = 0.95; this.think(c, 'next'); break; // chi ha fretta di vendere riceve offerte più basse
      case 'clean': { this.mine(c, REPLY.clean); const v = this.vehicle(ad.uid); if (v && v.health < 88) c.lied = true; this.think(c, 'next'); break; }
      case 'honest': this.mine(c, REPLY.honest); c.trust = true; this.think(c, 'next'); break;
      case 'papers': { this.mine(c, REPLY.papers); const v = this.vehicle(ad.uid); if (v && !this.papersOk(v)) c.paper = true; this.think(c, 'next'); break; }
      case 'accept': this.mine(c, REPLY.accept(formatMoney(c.offer))); c.price = c.offer; this.think(c, 'deal'); break;
      case 'counter': case 'firm': {
        const x = id === 'firm' ? ad.price : clamp(nice(arg), c.offer, ad.price);
        this.mine(c, id === 'firm' ? REPLY.firm : REPLY.counter(formatMoney(x)));
        c.want = x;
        this.think(c, 'bid');
        break;
      }
      case 'refuse': this.mine(c, REPLY.refuse); this.end(c, SAY.bye); break;
      case 'time': this.mine(c, REPLY.time(this.when(arg))); c.when = arg; this.think(c, 'time'); break;
      case 'timeYes': this.mine(c, REPLY.timeYes(this.when(c.when))); this.think(c, 'set'); break;
      case 'timeOther': this.mine(c, REPLY.timeOther); c.st = 'time'; break;
      case 'retry': this.mine(c, REPLY.retry); c.st = 'time'; break;
      case 'drop': this.mine(c, REPLY.drop); this.end(c, SAY.cancel); break;
      case 'move':
        if (this.visit && this.visit.c === c) { if (this.visit.busy) return; this.dismiss(); }
        this.mine(c, REPLY.move);
        c.st = 'time';
        c.when = 0;
        break;
      case 'cancel':
        if (this.visit && this.visit.c === c) { if (this.visit.busy) return; this.dismiss(); }
        this.mine(c, REPLY.cancel);
        this.end(c, SAY.cancel);
        break;
      default: return;
    }
    this.phone.refresh();
  }

  /** La trattativa finisce qui: ultima frase dell'altro e chat chiusa. */
  end(c, text) { c.last = text; this.think(c, 'end'); }

  /** Tocca a lui: quello che stava scrivendo. */
  react(c) {
    const a = c.wait.a, ad = this.ad(c.ad);
    c.wait = null;
    if (a === 'end') { this.they(c, c.last || SAY.bye); c.st = 'closed'; this.free(ad); this.phone.refresh(); return; }
    if (a === 'thanks') { this.they(c, SAY.after[Math.floor(this.rnd() * SAY.after.length)]); return; }
    if (!ad) { this.they(c, SAY.gone); c.st = 'closed'; return; }
    if (a === 'next') {
      if (c.q.length) { c.ask = c.q.shift(); c.st = 'ask'; this.they(c, SAY.ask[c.ask]); } else this.open(c, ad);
    } else if (a === 'deal') { c.st = 'time'; this.they(c, SAY.deal); } else if (a === 'bid') this.bid(c, ad);
    else if (a === 'time') {
      const K = KINDS[c.who.k];
      if (!c.shifted && this.rnd() < K.shift) {
        c.shifted = true;
        const h = (c.when % 1440) / 60, t = c.when + (h + 1.5 <= OPEN_HOURS[1] ? 90 : -90);
        if (t > this.now + 40) { c.when = t; c.st = 'timeBack'; this.they(c, SAY.timeNo(this.when(t))); return; }
      }
      this.fix(c, ad);
    } else if (a === 'set') this.fix(c, ad);
  }

  fix(c, ad) {
    c.st = 'set';
    c.rem = false;
    ad.st = 'deal';
    this.they(c, SAY.timeOk(this.when(c.when)));
    this.save();
  }

  /** Prima offerta: chi ci arriva a volte accetta subito il prezzo dell'annuncio. */
  open(c, ad) {
    const k = c.who.k;
    if (ad.price <= c.max && this.rnd() < FULL[k]) { this.agree(c, ad.price, SAY.full(formatMoney(ad.price))); return; }
    const p = Math.min(firstOffer(k, ad.price, c.max * c.soft), ad.price);
    if (p >= ad.price) { this.agree(c, ad.price, SAY.full(formatMoney(ad.price))); return; }
    c.offer = p;
    c.st = 'offer';
    this.they(c, ad.price > c.max * 1.2 ? SAY.dear(formatMoney(p)) : SAY.offer[k](formatMoney(p)));
  }

  /** Risposta al tuo rilancio (c.want): accetta, si avvicina, dice l'ultima offerta o lascia perdere. */
  bid(c, ad) {
    const k = c.who.k, x = c.want, top = Math.min(x, c.max);
    if (x <= c.max && (x <= c.offer * 1.025 || c.left <= 0 || this.rnd() < YES[k])) { this.agree(c, x, SAY.yes(formatMoney(x))); return; }
    if (c.final) { this.they(c, SAY.quit); c.st = 'closed'; this.free(ad); return; }
    const p = Math.min(top, nice(c.offer + (top - c.offer) * KINDS[k].step));
    c.left -= 1;
    if (p >= x) { this.agree(c, x, SAY.yes(formatMoney(x))); return; }
    if (c.left <= 0 || p <= c.offer) {
      c.offer = Math.max(c.offer, Math.min(nice(c.max * 0.99), x));
      c.final = true;
      this.they(c, SAY.last(formatMoney(c.offer)));
    } else { c.offer = p; this.they(c, SAY.more(formatMoney(p))); }
    c.st = 'offer';
  }

  agree(c, price, text) { c.price = price; c.offer = price; c.st = 'time'; this.they(c, text); }

  /** L'annuncio torna libero se nessuno ha più un appuntamento. */
  free(ad) { if (ad && ad.st === 'deal' && !this.data.chats.some((c) => c.ad === ad.id && c.st === 'set')) ad.st = 'on'; }

  /** Non ci siete visti (o il veicolo non c'era): la prima volta si riprova, la seconda lascia perdere. */
  missed(c, text = SAY.missed) {
    const ad = this.ad(c.ad), again = (c.miss = (c.miss || 0) + 1) > 1;
    this.they(c, again ? SAY.missed2 : text);
    c.st = again ? 'closed' : 'missed';
    c.when = 0;
    this.free(ad);
    this.phone.refresh();
  }

  /** Davanti al veicolo ha cambiato idea, o tu non hai accettato la sua cifra. */
  walkAway(c) {
    c.st = 'closed';
    this.free(this.ad(c.ad));
    this.phone.refresh();
  }

  /* ---------- Vendita ---------- */
  /** Assicurazione in regola (o non necessaria: bici e monopattini). */
  papersOk(v) { const s = this.game.insurance.status(v.uid, v.kind); return s.ok || s.free; }

  /** Che cosa dice dopo aver guardato il veicolo: { price, why }; why = null (va bene così), 'dead', 'lied', 'worse', 'paper' o 'last'. */
  verdict(c, ad, v) {
    const K = KINDS[c.who.k], worse = ad.cond - v.health, ratio = clamp(valueOf(v) / ad.value, 0.3, 1);
    if (v.health < 12) return { price: 0, why: 'dead' };
    if (c.lied && v.health < 88) return { price: nice(c.price * Math.min(0.93, ratio)), why: 'lied' };
    if (worse > 7) return { price: nice(c.price * Math.min(0.97, ratio)), why: 'worse' };
    if (c.paper && !this.papersOk(v)) return { price: nice(c.price * 0.97), why: 'paper' };
    if (!c.trust && this.rnd() < K.last) { const p = nice(c.price * (c.who.k === 'haggler' ? 0.94 : 0.96)); if (p < c.price) return { price: p, why: 'last' }; }
    return { price: c.price, why: null };
  }

  /** Come paga: contanti fino a PAY_CASH, poi bonifico istantaneo se hai il conto. */
  payBy(price) { return price > PAY_CASH && this.game.state.bank.account ? 'bank' : 'cash'; }

  cashIn(price, bank) {
    const st = this.game.state;
    if (bank && st.bank.account) st.bank.balance += price; else st.cash += price;
  }

  /**
   * Passaggio di proprietà: il veicolo esce dai tuoi, la polizza si chiude, arrivano i soldi. keep = la mesh resta in scena
   * (l'acquirente ci sale e parte): chi chiama la libera quando è lontana. bank = pagato con un bonifico.
   */
  handOver(v, price, who, { keep = false, chat = null, bank = this.payBy(price) === 'bank' } = {}) {
    const g = this.game, ad = this.data.ads.find((a) => a.uid === v.uid) || null;
    if (g.driving === v) g.exitVehicle();
    audio.engineStop(v.uid);
    v.owner = 'sold';
    v.inGarage = false;
    if (keep) g.vehicles.list = g.vehicles.list.filter((x) => x !== v); else g.vehicles.remove(v);
    this.cashIn(price, bank);
    g.insurance.sold(v);
    if (ad) {
      if (chat) { chat.thumb = this.thumb(ad); chat.st = 'done'; }
      this.withdraw(ad, { sold: chat });
    }
    if (this.data.draft && this.data.draft.uid === v.uid) this.data.draft = null;
    this.data.sold.unshift({ name: v.name, plate: plateFor(v.model, v.uid) || '', price, day: g.day, who });
    this.data.sold.length = Math.min(this.data.sold.length, KEEP_SOLD);
    g.state.vehicles = g.vehicles.serializeOwned();
    g.state.changeHappiness(4, 'Hai venduto un tuo veicolo');
    this.phone.refresh();
    this.save();
  }

  save() {
    const g = this.game;
    setTimeout(() => { if (!g.disposed) g.autosaver.saveNow(); }, 300);
  }

  /* ---------- Ogni fotogramma ---------- */
  update(dt) {
    const g = this.game;
    this.net.update(dt);
    for (const q of [...this.visits()]) {
      q.update(dt);
      if (!q.over) continue;
      q.dispose();
      if (this.visit === q) this.visit = null; else this.away = this.away.filter((x) => x !== q);
    }
    if ((this.t += dt) < TICK) return;
    const step = this.t;
    this.t = 0;
    if (g.paradise || g.inferno) return;
    this.phone.tick();
    if (!this.home) return;
    const now = this.now;
    for (const ad of [...this.data.ads]) {
      if (!this.vehicle(ad.uid)) { // venduto, perso, sequestrato o portato via
        g.notify('PassaMano', `Annuncio ritirato: ${ad.name} non è più disponibile.`, '🏷️');
        this.withdraw(ad);
        continue;
      }
      if (this.rnd() < step * 0.05 / (0.5 + ad.price / ad.value)) ad.views += 1;
      if (ad.st === 'on' && (ad.next -= step) <= 0) this.contact(ad);
    }
    for (const c of [...this.data.chats]) {
      if (c.wait && (c.wait.t -= step) <= 0) this.react(c);
      if (c.st === 'set' && !c.peer) this.appointment(c, now);
    }
  }

  appointment(c, now) {
    const g = this.game, ad = this.ad(c.ad), left = c.when - now, here = this.visit && this.visit.c === c;
    if (!ad) { c.st = 'closed'; return; }
    if (!c.rem && left <= REMIND && left > 3) {
      c.rem = true;
      g.notify('PassaMano', `${c.who.n} arriva al tuo garage alle ${clockOf(c.when)} per ${ad.name}.`, '🏷️');
    }
    if (left > LEAD) return;
    if (left < -STAY && !(here && this.visit.busy)) {
      const met = here && this.visit.met;
      if (here) this.dismiss();
      this.missed(c, met ? SAY.noCar : SAY.missed);
      return;
    }
    // Riavvolgimento del sonno o caricamento: se l'ora è già passata lo trovi davanti al garage
    if (this.visit || g.transitioning) return;
    this.visit = new BuyerVisit(this, c, ad, left < 6);
    if (left > 5) this.they(c, SAY.coming, true);
  }

  /** Punti d'interazione vicini (chiamata da updateInteraction, dentro e fuori dal garage). */
  consider(feet, consider) {
    if (this.visit) this.visit.consider(feet, consider);
    this.net.consider(feet, consider);
  }

  /** Acquirenti a piedi (investimenti, spari, auto che si fermano) e mezzi appena venduti che escono dal garage. */
  people() { return this.visits().map((q) => q.npc).filter((n) => n && n.visible && !n.aboard); }
  obstacles() { return this.visits().filter((q) => q.car && !q.guest).map((q) => q.car); }
  drawFar(folk) { for (const n of this.people()) n.drawFar(folk); }

  /** Mezzi di acquirenti che se ne vanno e simili: ostacoli e corpi aggiornati dopo la fisica. */
  sync(dt) { for (const q of this.visits()) q.sync(dt); }
}
