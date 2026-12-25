// Compravendita tra amici: l'appuntamento davanti al garage (market.net.sale). Chi vende porta fuori il veicolo (o lo fa arrivare
// dalla sua città, se è ospite), tutti e due aprono lo stesso «Passaggio di proprietà» e vedono comparire la firma dell'altro;
// con la seconda firma i soldi e le chiavi cambiano mano. Messaggi (evento «usato», t: 'mt', x: trattativa, k: che cosa):
//   ask → data | no   chi compra chiede i dati del veicolo com'è adesso      open   chi vende ha aperto l'atto
//   sign / unsign     firmato, o finestra chiusa prima della fine
//   pay → keys | void → done | back   lo scambio in due tempi, sempre salvato prima di rispondere
// Scambio: chi compra mette i soldi da parte (state.market.hold) e manda pay; chi vende consegna il veicolo, tiene una copia in
// state.market.sent e manda keys; chi compra prende il veicolo e conferma con done. Se la risposta non arriva i soldi tornano a chi
// compra; se le chiavi arrivano tardi, back rimette tutto com'era. Un veicolo non è mai di due persone.
import { VEHICLE_MODELS } from './items.js';
import { formatMoney } from './birthdata.js';
import { licenseFor, plateFor } from './licenses.js';
import { audio } from './audio.js';
import { friendsHere } from './slots.js';
import { paintPapers, setPaper } from './papers.js';
import { deedData, deedHtml } from './buyers.js';
import { fadeTo, hideToast } from './ui.js';
import { CELL } from './world.js';
import { PAY_CASH, STAY } from './marketdata.js';

const NEAR = 26; // m dal garage: il veicolo è «all'appuntamento»
const REACH = 2.8; // m dal veicolo o dall'amico per firmare
const TOGETHER = 10; // m tra l'amico e il veicolo
const REMIND = 20; // minuti di gioco prima dell'appuntamento
const ANSWER = 5000, SETTLE = 12000; // ms: risposta dell'amico, scambio tra soldi e chiavi
const LAST_GOT = 20; // acquisti ricordati, per non prendere due volte lo stesso veicolo
const KERB = 5.4; // m tra il filo del garage e i mezzi accostati al marciapiede
const UID = /^[A-Za-z0-9_-]{1,40}$/, ID = /^[a-z0-9]{3,16}$/;

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const num = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
const clock = () => performance.now();

/** Distanza dal bordo del veicolo (0 = lo tocchi). */
function edge(p, v) {
  const q = v.body.position, sn = Math.sin(v.heading), cs = Math.cos(v.heading), dx = p.x - q.x, dz = p.z - q.z;
  return Math.hypot(Math.max(0, Math.abs(dx * cs - dz * sn) - v.spec.wid / 2), Math.max(0, Math.abs(dx * sn + dz * cs) - v.spec.len / 2));
}

/** Il veicolo com'è adesso, per la rete (e la copia di sicurezza di chi vende). */
export function record(v, plates) {
  const p = v.body.position, r = (x, k) => Math.round(x * k) / k;
  return { u: v.uid, m: v.model, c: v.color, h: r(v.health, 10), o: Math.round(v.odo || 0), f: v.usesFuel ? r(v.fuel, 10) : null, tu: { ...v.tune }, np: { none: 1, loose: 2 }[plates.travel(v.uid)] || 0, px: r(p.x, 100), pz: r(p.z, 100), r: r(v.heading, 1000) };
}

/** Dati di un veicolo arrivati da un amico: solo campi conosciuti e valori possibili. */
export function cleanRecord(d) {
  if (!d || typeof d !== 'object' || typeof d.u !== 'string' || !UID.test(d.u) || typeof d.m !== 'string' || !Object.prototype.hasOwnProperty.call(VEHICLE_MODELS, d.m)) return null;
  const def = VEHICLE_MODELS[d.m], t = d.tu && typeof d.tu === 'object' ? d.tu : {}, rgb = (x) => (Number.isFinite(x) ? Math.round(num(x, 0, 0xffffff, 0)) : null);
  if (def.hidden || !Number.isFinite(d.px) || !Number.isFinite(d.pz)) return null;
  return {
    uid: d.u, model: d.m, name: def.name, color: rgb(d.c) ?? def.colors[0], health: num(d.h, 0, 100, 100), odo: Math.round(num(d.o, 0, 1e9, 0)), fuel: Number.isFinite(d.f) ? num(d.f, 0, 100, 50) : undefined,
    tune: { rims: rgb(t.rims), lowered: !!t.lowered, engine: Math.round(num(t.engine, 0, 3, 0)), brakes: !!t.brakes, neon: rgb(t.neon), tint: !!t.tint },
    np: d.np === 1 ? 'none' : d.np === 2 ? 'loose' : 'on', // targa: mai fatta, ancora da montare, montata (plates.js)
    x: num(d.px, -9000, 9000, 0), z: num(d.pz, -9000, 9000, 0), heading: num(d.r, -100, 100, 0),
  };
}

export class FriendSale {
  constructor(net) {
    this.net = net;
    this.m = net.m;
    this.g = net.m.game;
    this.t = 0;
    this.deal = null; // atto aperto: { c, fr, rec, price, me, he, paid, over, hidden, until, photo, from, bank }
    this.ask = null; // aspetto i dati del veicolo: { c, until }
    this.signs = new Map(); // firme dell'amico arrivate prima di aprire la finestra: x → { b }
    this.ghost = null; // veicolo appena venduto: resta in scena finché arriva la copia dell'amico { v, key, until }
    this.hand = 0; // s: gesto di consegna in corso
    this.busy = false;
    this.ready = false;
  }

  dispose() { this.deal = null; this.ask = null; this.lay(); }

  /** Toglie dalla scena il veicolo appena venduto. */
  lay() { if (this.ghost) this.ghost.v.dispose(); this.ghost = null; }

  get data() { return this.m.data; }
  tell(x, k, fr, more = {}) { return this.net.send({ t: 'mt', x, k, ...more }, fr.id); }
  /** Soldi o chiavi in viaggio: la trattativa non si può chiudere a metà. */
  pending(c) { return !!this.data.hold[c.x] || !!this.data.sent[c.x]; }

  /* ---------- Luogo e veicolo ---------- */
  /** Davanti al garage di casa (quello dell'host, per i suoi ospiti); se l'host è in viaggio, davanti al concessionario. */
  place() {
    const g = this.g, w = g.world, D = w.homeGarage || w.doors.find((d) => d.type === 'garage');
    if (!D) return null;
    const home = D === w.homeGarage, mid = Math.round(D.x / CELL) * CELL; // centro dell'isolato: mai accanto agli incroci
    return {
      x: D.x, z: D.z + D.nz * 3.4, door: D, name: !home ? D.name : g.guest ? `Garage di ${this.net.mp.hostName() || 'Host'}` : 'Garage di casa',
      street: home || !D.spot ? { x: D.x, z: D.z + D.nz * KERB, heading: -D.nz * Math.PI / 2, steps: [5.4, -5.4, 10.8, -10.8, 16.2, -16.2].filter((k) => Math.abs(D.x - D.nz * k - mid) < 15.5) } : { ...D.spot, steps: [0, 6, -6, 12, -12] },
    };
  }

  /** Le frasi dicono «al garage»: con l'host in viaggio l'incontro è al concessionario. */
  here(text) { return this.g.world.homeGarage ? text : text.replace('al garage', 'al concessionario'); }

  /** Un tuo veicolo: in scena ({ v }) o rimasto nella tua città ({ rec }). */
  mine(uid) {
    const v = this.m.vehicle(uid), rec = v ? null : this.g.vehicles.offsite.find((s) => s.uid === uid && !s.rental && s.owner !== 'stolen');
    return v ? { v } : rec ? { rec } : null;
  }

  /** I tuoi veicoli rimasti nella tua città, quando sei ospite o in viaggio con la stanza: si possono far arrivare. */
  far() {
    const g = this.g;
    return this.net.room && g.abroad ? g.vehicles.offsite.filter((s) => !s.rental && s.owner !== 'stolen' && VEHICLE_MODELS[s.model] && !VEHICLE_MODELS[s.model].hidden) : [];
  }

  /** Il veicolo della trattativa, se è già davanti al garage e nessuno lo sta guidando: il tuo, o la copia di quello dell'amico. */
  car(c) {
    const g = this.g, P = this.place();
    let v = null;
    if (c.buy) {
      const f = this.net.online(c.peer), r = f && g.remotes ? g.remotes.cars.get(`${f.id}:${c.uid}`) : null;
      if (r && !r.driven && r.v.mesh.visible) v = r.v;
    } else {
      const q = this.m.vehicle(c.uid);
      if (q && !q.inGarage && q.bodyInWorld && q !== g.driving && !q.towed) v = q;
    }
    return v && P && dist(v.body.position, P) < NEAR ? v : null;
  }

  /** L'amico, se è all'aperto nella stessa città: { id, name, s } (s.x, s.z = dove si trova). */
  friend(c) {
    const f = this.net.online(c.peer);
    return (f && friendsHere(this.g, 'o').find((q) => q.id === f.id)) || null;
  }

  /** Posto libero lungo il marciapiede, ai lati della serranda (che resta sgombra): mai addosso a un mezzo o a una persona. null = tutto occupato. */
  spot(P) {
    const g = this.g, s = P.street, sn = Math.sin(s.heading), cs = Math.cos(s.heading);
    const cars = [...g.vehicles.list.filter((v) => v.bodyInWorld).map((v) => v.body.position), ...(g.remotes ? [...g.remotes.cars.values()].map((c) => c.v.body.position) : []), ...(g.world.parkedDecor || []), ...(g.traffic ? g.traffic.cars : [])];
    const folk = [g.player.feet, ...friendsHere(g, 'o').map((f) => f.s)];
    for (const k of s.steps) {
      const q = { x: s.x + sn * k, z: s.z + cs * k, heading: s.heading };
      const hit = (w, l) => (p) => Math.abs((p.x - q.x) * cs - (p.z - q.z) * sn) < w && Math.abs((p.x - q.x) * sn + (p.z - q.z) * cs) < l;
      if (!cars.some(hit(1.95, 5.1)) && !folk.some(hit(1.4, 2.9))) return q;
    }
    return null;
  }

  /** Il veicolo esce dal garage, o arriva con il trasportatore dalla tua città, e accosta accanto alla serranda. */
  async bring(uid) {
    const g = this.g, q = this.mine(uid), P = this.place();
    if (!q || !P || this.busy || g.transitioning) return null;
    if (!this.spot(P)) { g.toast(this.here('Davanti al garage non c\'è posto: sposta un veicolo e riprova.'), 3400); audio.error(); return null; }
    const seen = !g.interior && dist(g.mapPosition(), P) < 70;
    this.busy = true;
    if (seen) { g.transitioning = true; await fadeTo(1, 0.3); }
    let v = null;
    if (!g.disposed) {
      const s = this.spot(P) || P.street;
      v = this.m.vehicle(uid);
      if (v) { v.leaveGarage(); v.teleport(s.x, s.z, s.heading, 0); } else {
        const rec = q.rec, home = { city: rec.city, inGarage: !!rec.inGarage, bay: rec.bay ?? -1, x: rec.x || 0, z: rec.z || 0, heading: rec.heading || 0 };
        g.vehicles.offsite = g.vehicles.offsite.filter((o) => o !== rec);
        v = g.vehicles.add({ ...rec, owner: 'player', city: g.city.id, inGarage: false, bay: -1, x: s.x, z: s.z, heading: s.heading });
        v.origin = home; // se resta tuo, nel salvataggio è ancora dov'era
        if (g.interior) v.mesh.visible = false;
      }
      if (g.remotes) g.remotes.pkT = 0; // gli amici lo vedono subito
      audio.door();
    }
    if (seen) { await fadeTo(0, 0.35); if (!g.disposed) g.transitioning = false; }
    this.busy = false;
    return v;
  }

  /** Dal telefono: fai arrivare un veicolo rimasto nella tua città, per fotografarlo e venderlo qui. */
  async order(uid) {
    const g = this.g, P = this.place(), v = await this.bring(uid);
    if (!v || g.disposed) return;
    if (dist(g.mapPosition(), v.body.position) > 40) g.nav.setTarget({ x: v.body.position.x, z: v.body.position.z, name: v.name, sub: P.name });
    g.toast(this.here(`🚚 ${v.name}: il trasportatore l'ha lasciato davanti al garage.`), 3600);
    this.m.startDraft(v);
    if (g.tabMenu.phoneOpen) this.m.phone.open('mkedit');
  }

  /* ---------- Appuntamento ---------- */
  watch(c) {
    const g = this.g, fr = this.net.online(c.peer), left = c.when - this.m.now, n = c.who.n;
    if (this.deal && this.deal.c === c) return;
    if (left < -STAY) {
      if (!fr) { c.st = 'time'; c.when = 0; c.by = ''; if (!c.buy) this.m.free(this.m.ad(c.ad)); } else if (!c.buy) this.net.act(c, 'late');
      return;
    }
    if (!fr) return;
    if (!c.rem && left <= REMIND) { c.rem = 1; if (left > 2) g.notify('PassaMano', this.here(`Appuntamento con ${n} ${this.m.when(c.when)} davanti al garage.`), '🏷️'); }
    const P = this.place(), f = this.friend(c), him = !!f && !!P && dist(f.s, P) < 16, me = !!P && !g.interior && dist(g.mapPosition(), P) < 16;
    if (him && !c.arr) { c.arr = 1; if (!me) g.notify('PassaMano', this.here(`${n} è davanti al garage.`), '🏷️'); } else if (f && !him && dist(f.s, P) > 45) c.arr = 0;
    if (!me || !him) { if (!me) c.both = 0; return; }
    const v = this.car(c), k = v ? 2 : 1;
    if ((c.both || 0) >= k) return;
    c.both = k;
    if (v) g.toast('Siete tutti e due qui: firmate il passaggio di proprietà accanto al veicolo.', 4200);
    else if (c.buy) g.toast(this.here(`${n} deve ancora portare il veicolo davanti al garage.`), 3600);
  }

  consider(feet, consider) {
    const g = this.g;
    if (g.interior || !this.net.room || this.deal || this.busy) return;
    const P = this.place();
    if (!P || dist(feet, P) > 45) return;
    for (const c of this.data.chats) {
      if (!c.peer || c.st !== 'set' || !this.net.online(c.peer)) continue;
      const v = this.car(c);
      if (!v) {
        // Il veicolo è in garage o nella tua città: lo porti qui tu (la porta del garage, da vicino, ha la precedenza)
        const q = c.buy ? null : this.mine(c.uid);
        if (q && (q.rec || q.v.inGarage) && dist(feet, P) < 9) consider(1.5, q.rec ? `far arrivare ${c.name}` : `portare fuori ${c.name}`, () => this.bring(c.uid));
        continue;
      }
      const f = this.friend(c), d = Math.min(edge(feet, v), f ? dist(feet, f.s) : 99);
      if (f && d < REACH && edge(f.s, v) < TOGETHER) consider(d - 1.1, c.buy ? `comprare ${c.name} da ${c.who.n}` : `vendere ${c.name} a ${c.who.n}`, () => this.meet(c));
    }
  }

  /** [E] accanto al veicolo: chi vende apre l'atto, chi compra chiede prima i dati di adesso. */
  meet(c) {
    const fr = this.net.online(c.peer), v = this.car(c);
    if (!fr || !v || this.deal || this.ask) return;
    if (c.buy) { this.ask = { c, until: clock() + ANSWER }; this.tell(c.x, 'ask', fr); return; }
    const rec = record(v, this.g.plates);
    this.tell(c.x, 'open', fr);
    this.open(c, fr, cleanRecord(rec));
  }

  /* ---------- L'atto e le firme ---------- */
  /** Con che cosa paghi: contanti fino a PAY_CASH, poi bonifico; se non bastano, l'altro. null = non hai abbastanza soldi. */
  funds(price) {
    const st = this.g.state, bank = st.bank.account && st.bank.balance >= price, cash = st.cash >= price;
    return price > PAY_CASH ? (bank ? 'bank' : cash ? 'cash' : null) : cash ? 'cash' : bank ? 'bank' : null;
  }

  open(c, fr, rec) {
    const g = this.g, D = { c, fr, rec, price: c.price, me: false, he: this.signs.has(c.x), paid: false, over: false, hidden: false, until: 0, photo: null, from: c.buy ? this.funds(c.price) : null, bank: c.price > PAY_CASH };
    if (c.buy && D.from) D.bank = D.from === 'bank';
    if (!c.buy && D.he) D.bank = this.signs.get(c.x).b;
    this.deal = D;
    const ad = this.net.adOf(c), src = this.m.thumb(ad) || c.thumb;
    if (src) { const im = new Image(); im.onload = () => { if (this.deal === D) { D.photo = im; this.paint(D); } }; im.src = src; }
    this.paper(D);
    audio.paper();
    hideToast();
    g.dialogs.show({ title: 'Passaggio di proprietà', body: deedHtml(this.say(D), this.label(D)), handlers: { sign: () => this.sign(D) }, onClose: () => this.shut(D) });
    this.paint(D);
  }

  paper(D) {
    const me = `${this.g.character.name} ${this.g.character.surname}`, peer = this.net.mp.peers.get(D.fr.id), he = (peer && peer.cn) || D.fr.name, buy = D.c.buy;
    setPaper('deed', deedData(this.g, D.rec, { seller: buy ? he : me, buyer: buy ? me : he, price: D.price, bank: D.bank, photo: D.photo, signed: buy ? D.he : D.me, buyerSigned: buy ? D.me : D.he }));
  }

  /** Che cosa resta da fare, una frase per riga. */
  say(D) {
    const n = D.c.who.n, p = formatMoney(D.price), out = [];
    if (D.over) out.push('Firmato da tutti e due: affare fatto!');
    else if (D.me) out.push(D.he ? 'Scambio in corso…' : `Hai firmato: manca la firma di ${n}.`);
    else {
      if (D.he) out.push(`${n} ha già firmato.`);
      if (!D.c.buy) out.push(`Se firmi ricevi ${p}.`);
      else {
        if (D.from) out.push(D.from === 'bank' ? `Se firmi paghi ${p} con un bonifico.` : `Se firmi paghi ${p} in contanti.`);
        else out.push(`Ti mancano ${formatMoney(D.price - Math.max(this.g.state.cash, this.g.state.bank.account ? this.g.state.bank.balance : 0))}: così non puoi comprarlo.`);
        const ad = this.net.adOf(D.c), L = licenseFor(this.g.state.licenses.held, D.rec.model);
        if (ad && D.rec.health < ad.cond - 7) out.push('Attenzione: è messo peggio che nell\'annuncio.');
        if (!L.ok) out.push(`Per guidarlo serve la patente ${L.need}: non ce l'hai ancora.`);
      }
    }
    return out.map((t) => `<span>${t.replace(/[&<>]/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[x]))}</span>`).join(' ');
  }

  label(D) { return D.me ? 'Firmato' : D.c.buy ? `Firma e paga ${formatMoney(D.price)}` : `Firma e vendi per ${formatMoney(D.price)}`; }

  /** Ridisegna foglio, frase e pulsante nella finestra aperta. */
  paint(D) {
    if (this.deal !== D) return;
    this.paper(D);
    if (D.hidden) return;
    const box = this.g.dialogs.box, q = box.querySelector('.deed-sheet .dlg-quote'), b = box.querySelector('.deed-sheet [data-act="sign"]');
    if (!q || !b) return;
    paintPapers(box);
    q.innerHTML = this.say(D);
    b.textContent = this.label(D);
    b.disabled = D.me || D.over || (D.c.buy && !D.from);
    if (D.over) this.g.dialogs.refreshWallet();
  }

  sign(D) {
    if (this.deal !== D || D.me || D.over) return;
    if (D.c.st !== 'set' || D.c.price !== D.price || !this.car(D.c)) { this.stop(D, this.here('Il veicolo non è più davanti al garage.')); return; }
    if (D.c.buy && !(D.from = this.funds(D.price))) { audio.error(); this.paint(D); return; }
    if (D.c.buy) D.bank = D.from === 'bank';
    D.me = true;
    audio.paper();
    this.tell(D.c.x, 'sign', D.fr, { b: D.c.buy && D.bank ? 1 : 0 });
    this.paint(D);
    this.check(D);
  }

  /** Due firme: chi compra paga, chi vende aspetta i soldi. */
  check(D) {
    if (!D.me || !D.he || D.paid) return;
    D.until = clock() + SETTLE;
    if (D.c.buy) this.pay(D);
  }

  /** Finestra chiusa. Prima dello scambio la firma si ritira; dopo, si aspetta comunque la risposta. */
  shut(D) {
    if (this.deal !== D) return;
    if (D.paid && !D.over) { D.hidden = true; return; }
    this.deal = null;
    this.signs.delete(D.c.x);
    if (D.me && !D.over) this.tell(D.c.x, 'unsign', D.fr);
  }

  /** L'atto si interrompe: finestra chiusa con un avviso. */
  stop(D, text) {
    const shown = !D.hidden;
    D.paid = false;
    this.signs.delete(D.c.x);
    if (shown && this.deal === D && this.g.dialogs.isOpen) this.g.dialogs.close();
    if (this.deal === D) this.deal = null;
    if (text) { this.g.toast(text, 3600); audio.error(); }
  }

  /** La trattativa non è più un appuntamento (orario cambiato, annullata, veicolo venduto ad altri). */
  drop(c) {
    this.signs.delete(c.x);
    if (this.ask && this.ask.c === c) this.ask = null;
    if (this.deal && this.deal.c === c && !this.deal.paid && !this.deal.over) this.stop(this.deal, 'La trattativa è cambiata: niente firma.');
  }

  /* ---------- Soldi e chiavi ---------- */
  save() { const g = this.g; g.state.vehicles = g.vehicles.serializeOwned(); g.autosaver.saveNow(); }

  pay(D) {
    const st = this.g.state, H = { p: D.price, b: D.bank ? 1 : 0 };
    if (H.b) st.bank.balance -= H.p; else st.cash -= H.p;
    this.data.hold[D.c.x] = H;
    D.paid = true;
    this.save();
    this.tell(D.c.x, 'pay', D.fr, H);
  }

  /** I soldi messi da parte tornano a chi compra. */
  refund(x) {
    const H = this.data.hold[x], st = this.g.state;
    if (!H) return 0;
    delete this.data.hold[x];
    if (H.b && st.bank.account) st.bank.balance += H.p; else st.cash += H.p;
    return H.p;
  }

  /** Chi vende: arrivano i soldi, il veicolo passa all'amico e partono le chiavi. */
  onPay(fr, c, x, d) {
    if (this.data.sent[x]) { this.again(fr, x); return; }
    const D = this.deal, v = c && !c.buy ? this.m.vehicle(c.uid) : null;
    if (!D || D.c !== c || !D.me || D.over || d.p !== D.price || !v || v === this.g.driving) { this.tell(x, 'void', fr); return; }
    const rec = record(v, this.g.plates);
    this.data.sent[x] = { to: c.peer, p: D.price, b: d.b ? 1 : 0, rec, org: v.origin || null };
    this.m.handOver(v, D.price, c.who.n, { keep: true, chat: c, bank: !!d.b });
    this.lay();
    this.ghost = { v, key: `${fr.id}:${rec.u}`, until: clock() + 4000 };
    this.save();
    this.tell(x, 'keys', fr, rec);
    if (this.g.remotes) this.g.remotes.pkT = 0;
    this.finish(D);
  }

  /** Chi compra: il veicolo è tuo, nello stesso punto e con la stessa targa. */
  onKeys(fr, c, x, d) {
    const g = this.g, got = this.data.got, r = cleanRecord(d);
    if (got.includes(x)) { this.tell(x, 'done', fr); return; }
    if (!this.data.hold[x] || !c || !r || r.uid !== c.uid || this.mine(r.uid)) { this.tell(x, 'back', fr); return; }
    delete this.data.hold[x];
    got.push(x);
    got.splice(0, Math.max(0, got.length - LAST_GOT));
    if (g.remotes) g.remotes.removeCar(`${fr.id}:${r.uid}`); // la copia dell'amico lascia il posto al veicolo vero
    const v = g.vehicles.add({ ...r, owner: 'player' });
    if (g.interior) v.mesh.visible = false;
    c.thumb = c.thumb || this.m.thumb(this.net.adOf(c));
    c.st = 'done';
    g.state.changeHappiness(10, `Nuovo veicolo: ${v.name}`);
    g.insurance.bought(v);
    g.plates.received(v, r.np);
    this.save();
    if (g.remotes) g.remotes.pkT = 0;
    this.tell(x, 'done', fr);
    const D = this.deal;
    if (D && D.c === c) this.finish(D); else this.m.note(c, 'Passaggio di proprietà firmato.', true);
  }

  /** Timbro, la finestra si chiude da sola e vi date soldi e chiavi. */
  finish(D) {
    const g = this.g;
    D.over = true;
    this.signs.delete(D.c.x);
    this.m.note(D.c, 'Passaggio di proprietà firmato.', true);
    this.paint(D);
    audio.stamp();
    setTimeout(() => {
      if (g.disposed) return;
      if (this.deal === D) { if (!D.hidden && g.dialogs.isOpen) g.dialogs.close(); this.deal = null; }
      this.gesture(D);
    }, 1500);
  }

  gesture(D) {
    const g = this.g, pl = g.player, p = formatMoney(D.price), f = this.friend(D.c);
    audio.cash();
    g.toast(D.c.buy ? `🔑 ${D.rec.name}: le chiavi sono tue.` : D.bank && g.state.bank.account ? `💶 Bonifico ricevuto: ${p} sul tuo conto.` : `💶 Hai incassato ${p}.`, 3600);
    if (g.driving || g.interior || pl.pose !== 'auto' || pl.workState || g.transitioning) return;
    if (f) pl.facing = Math.atan2(f.s.x - pl.feet.x, f.s.z - pl.feet.z);
    pl.workState = 'give';
    pl.setHeld(!D.c.buy ? 'keys' : D.bank ? 'phone' : `cash:${D.price}`);
    this.hand = 1.8;
  }

  letGo() {
    const g = this.g, pl = g.player;
    this.hand = 0;
    if (pl.workState !== 'give') return;
    pl.workState = null;
    pl.updateHeld(g.state.equipped);
  }

  /** Chiavi non ancora confermate: si rimandano (l'amico è tornato, o ha richiesto lo stato). */
  again(fr, x) {
    const S = this.data.sent[x];
    if (!S || S.to !== fr.me) return false;
    this.tell(x, 'keys', fr, S.rec);
    return true;
  }

  /** L'amico è (di nuovo) nella stanza: le firme di prima non valgono più, le chiavi in sospeso ripartono. */
  resume(fr) {
    for (const c of this.data.chats) if (c.peer === fr.me) this.signs.delete(c.x);
    for (const x of Object.keys(this.data.sent)) this.again(fr, x);
  }

  /** L'amico non ha più potuto prendere il veicolo: torna tuo e i soldi tornano a lui. */
  undo(x, c) {
    const g = this.g, S = this.data.sent[x], st = g.state;
    if (!S) return;
    delete this.data.sent[x];
    this.lay();
    if (S.b && st.bank.account) st.bank.balance -= S.p; else st.cash -= S.p;
    const r = cleanRecord(S.rec);
    if (r && !this.mine(r.uid)) {
      if (g.abroad) g.vehicles.offsite.push({ uid: r.uid, model: r.model, color: r.color, owner: 'player', health: r.health, odo: r.odo, fuel: r.fuel, tune: r.tune, city: g.homeCity.id, inGarage: true, bay: -1, x: 0, z: 0, heading: 0, ...(S.org || {}) });
      else {
        const v = g.vehicles.add({ ...r, owner: 'player' });
        g.insurance.bought(v);
        g.plates.received(v, r.np);
        if (!g.garage.store(v)) { const P = this.place(), s = this.spot(P) || P.street; v.teleport(s.x, s.z, s.heading, 0); if (g.interior) v.mesh.visible = false; }
      }
      if (g.abroad) g.plates.received(r, r.np);
      const i = this.data.sold.findIndex((s) => s.price === S.p && s.plate === (r.np === 'none' ? '' : plateFor(r.model, r.uid) || ''));
      if (i >= 0) this.data.sold.splice(i, 1);
      g.notify('PassaMano', `Vendita annullata: ${r.name} è di nuovo tuo.`, '🏷️');
    }
    if (c) { c.st = 'closed'; this.m.note(c, 'Vendita annullata: i soldi e il veicolo sono tornati come prima.', true); }
    this.save();
    this.m.phone.refresh();
  }

  onEvent(fr, d) {
    const x = typeof d.x === 'string' && ID.test(d.x) ? d.x : null, c = x ? this.net.chat(fr.me, x) : null, D = this.deal && c && this.deal.c === c ? this.deal : null, g = this.g;
    if (!x) return;
    switch (d.k) {
      case 'ask': {
        const v = c && !c.buy && c.st === 'set' ? this.car(c) : null;
        if (!v) { this.tell(x, 'no', fr); return; }
        this.tell(x, 'data', fr, record(v, g.plates));
        if (!D) g.notify('PassaMano', `${fr.name} ti aspetta accanto al veicolo per firmare.`, '🏷️');
        return;
      }
      case 'no': if (this.ask && this.ask.c === c) { this.ask = null; g.toast(this.here('Il veicolo non è ancora davanti al garage.'), 3000); } return;
      case 'data': {
        if (!this.ask || this.ask.c !== c) return;
        const r = cleanRecord(d);
        this.ask = null;
        if (r && r.uid === c.uid && c.st === 'set' && !this.deal && !g.dialogs.isOpen && !g.driving) this.open(c, fr, r);
        return;
      }
      case 'open': if (c && c.buy && c.st === 'set' && !D) g.notify('PassaMano', `${fr.name} ti aspetta accanto al veicolo per firmare.`, '🏷️'); return;
      case 'sign':
        if (!c || c.st !== 'set') return;
        this.signs.set(x, { b: !!d.b });
        if (!D || D.over) return;
        D.he = true;
        if (!c.buy) D.bank = !!d.b;
        audio.paper();
        this.paint(D);
        this.check(D);
        return;
      case 'unsign': this.signs.delete(x); if (D && !D.paid && !D.over) { D.he = false; D.until = 0; this.paint(D); } return;
      case 'pay': this.onPay(fr, c, x, d); return;
      case 'keys': this.onKeys(fr, c, x, d); return;
      case 'void': if (this.data.hold[x]) { this.refund(x); this.save(); if (D) this.stop(D, 'La vendita non è andata in porto: i soldi sono tornati a te.'); } return;
      case 'done': if (this.data.sent[x] && this.data.sent[x].to === fr.me) { delete this.data.sent[x]; this.save(); } return;
      case 'back': if (this.data.sent[x] && this.data.sent[x].to === fr.me) this.undo(x, c); return;
      default: return;
    }
  }

  /* ---------- Ogni fotogramma ---------- */
  update(dt) {
    const g = this.g;
    if (!this.ready) {
      // Partita ricaricata a metà di uno scambio: i soldi messi da parte tornano subito
      this.ready = true;
      let sum = 0;
      for (const x of Object.keys(this.data.hold)) sum += this.refund(x);
      if (sum) { g.notify('PassaMano', `Un acquisto non si è concluso: ti tornano ${formatMoney(sum)}.`, '🏷️'); this.save(); }
    }
    if (this.ghost && (clock() > this.ghost.until || !g.remotes || g.remotes.cars.has(this.ghost.key))) this.lay();
    if (this.hand && ((this.hand -= dt) <= 0 || g.driving || g.player.speed > 0.6)) this.letGo();
    const t = clock(), D = this.deal;
    if (this.ask && t > this.ask.until) { g.toast(`${this.ask.c.who.n} non risponde: riprova tra poco.`, 3000); this.ask = null; }
    if (D && !D.over) {
      const off = !this.net.online(D.fr.me);
      if (off || (D.until && t > D.until)) {
        const back = this.refund(D.c.x);
        if (back) this.save();
        this.stop(D, back ? `${D.c.who.n} non risponde: i soldi sono tornati a te.` : `${D.c.who.n} non risponde: niente firma.`);
      }
    }
    if ((this.t += dt) < 0.4) return;
    this.t = 0;
    if (g.paradise || g.inferno) return;
    for (const c of [...this.data.chats]) if (c.peer && c.st === 'set') this.watch(c);
  }
}
