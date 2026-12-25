// Multe (game.fines, stato in state.fines): autovelox e veicoli lasciati in divieto di sosta.
// - Autovelox (roadrules.js): fotografa chi passa sopra il limite con TOLERANCE km/h di margine. La multa arriva alle Poste
//   Italiane; senza targa montata la foto non serve a niente e non ti può multare nessuno.
// - Divieto di sosta: davanti ai cartelli, all'incrocio, in mezzo alla strada e sul marciapiede. Nessuno se ne accorge finché
//   una pattuglia non passa davvero lì accanto (patrols.js: mode 'fine'): l'agente scende, compila il verbale e lascia il
//   bigliettino (slip.js) sotto il tergicristallo dell'auto o sul manubrio di moto e bici. Se sei in un edificio le pattuglie
//   continuano il giro (traffic.glide) e il foglio lo trovi quando esci.
// - Il foglio si legge con [E] accanto al veicolo, oppure lo prendi salendo a bordo; poi resta nell'inventario ('multa').
// - Si paga alle Poste Italiane (post.js): entro CUT_DAYS giorni con il 30% di sconto, entro DUE_DAYS per intero, dopo
//   l'importo aumenta della metà e viene riscosso da solo.
import * as CANNON from 'cannon-es';
import { PENALTIES } from './items.js';
import { HALF, CELL, RINGS, GRID, ROAD, URBAN_HALF, isRoundabout } from './world.js';
import { GROUPS } from './playerstate.js';
import { RB } from './roundabouts.js';
import { exempt, speedFine, RoadWatch } from './roadwatch.js';
import { RoadOfficer } from './roadofficers.js';
import { FORCE_NAME, footpath } from './roadcheck.js';
import { BRAKE } from './patrols.js';
import { showCrew } from './officers.js';
import { POST_HOURS } from './postoffice.js';
import { putSlip, dropSlip, slipOn, slipSpot, standSpot } from './slip.js';
import { setPaper, paperHtml } from './papers.js';
import { formatMoney } from './birthdata.js';
import { clockOf } from './railway.js';
import { audio } from './audio.js';
import { tr } from './i18n.js';

export const CUT = 0.3, CUT_DAYS = 5, DUE_DAYS = 15; // sconto, giorni per averlo e giorni per pagare
const TOLERANCE = 5; // km/h che l'autovelox toglie sempre
const TICK = 0.5; // s tra un'occhiata e l'altra ai veicoli parcheggiati
const STAY = 8; // s da fermo prima che una sosta conti
const PASS = 21; // m: la pattuglia che passa più vicino vede il veicolo
const SCENE = 80; // m: se sei più lontano l'agente non scende davvero, il foglio c'è e basta
const BEAT = 260; // m: le pattuglie tengono d'occhio la zona di un veicolo in divieto fino a questa distanza da te
const LANE_EDGE = 4.3; // m dalla mezzeria: più vicino sei in mezzo alla carreggiata
const CROSS = 12; // m dall'asse dell'incrocio (strisce comprese)
const WALK_IN = 4.4; // m oltre il cordolo: larghezza del marciapiede
const WRITE = 6, PUT = 1.9; // s per compilare il verbale e per lasciarlo
const INDOOR = { put: 11, end: 17 }; // s: la stessa scena quando sei in un edificio
const OFFICERS = ['R. Conti', 'M. Leone', 'S. Galli', 'P. Ferri', 'A. Basile', 'L. Marini'];
const ON = { glass: 'parabrezza', bar: 'manubrio', tank: 'serbatoio' }; // dove sta il foglio (slip.js)
/** Davanti a queste porte (raggio in m) il marciapiede si può usare: box, officina, consegne. */
const FREE_DOORS = { home: 10, mphome: 10, homegarage: 11, house: 10, workshop: 22, garage: 14, motodealer: 14, bikeshop: 12 };

/** Che cosa c'è scritto sul foglio; bad = violazione grave; warn = avviso quando scendi. */
export const REASONS = {
  sign: { name: 'Sosta in divieto', note: 'Divieto di sosta con rimozione, tutti i giorni dalle 0 alle 24.', warn: '🅿️ Qui c\'è il divieto di sosta: se passa una pattuglia trovi la multa sul veicolo.' },
  cross: { name: 'Sosta all\'incrocio o sulle strisce', note: 'Vicino agli incroci e sulle strisce la sosta è sempre vietata.', bad: true, warn: '🅿️ Vicino all\'incrocio non si parcheggia: se passa una pattuglia trovi la multa sul veicolo.' },
  lane: { name: 'Sosta in mezzo alla carreggiata', note: 'Il veicolo intralciava la circolazione.', bad: true, warn: '🅿️ Il veicolo è in mezzo alla strada: se passa una pattuglia trovi la multa.' },
  walk: { name: 'Sosta sul marciapiede', note: 'Il marciapiede è riservato a chi va a piedi.', bad: true, warn: '🅿️ Sul marciapiede non si parcheggia: se passa una pattuglia trovi la multa sul veicolo.' },
  speed: { name: 'Eccesso di velocità' },
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lineIdx = (v) => clamp(Math.round((v + HALF) / CELL), -RINGS, GRID + RINGS);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const SOFT = { throttle: false, brake: true, steer: 0, handbrake: false }; // frenata dolce: da fermi si passa a BRAKE, altrimenti va in retromarcia

export class FineService {
  constructor(game) {
    this.game = game;
    this.parked = new Map(); // veicolo → { x, z, t (secondi fermo), why, told }
    this.cams = []; // per ogni autovelox dov'eri nell'ultimo fotogramma
    this.shot = {}; // ultimo scatto di ogni autovelox
    this.t = this.acc = 0;
    this.blink = 0;
    this._a = new CANNON.Vec3();
    this._b = new CANNON.Vec3();
    this._ray = new CANNON.RaycastResult();
    this.sync();
  }

  get data() { return this.game.state.fines; }
  get list() { return this.data.list; }

  /* ---------- Il foglio ---------- */
  /** Quanto si paga oggi. */
  owed(f, day = this.game.day) { return Math.round(f.amount * (day <= f.day + CUT_DAYS ? 1 - CUT : day <= f.day + DUE_DAYS ? 1 : 1.5)); }

  /** Dati per il disegno (papers.js). */
  paper(f) {
    const g = this.game, cut = Math.round(f.amount * (1 - CUT)), R = REASONS[f.kind];
    return {
      key: `${f.id}|${f.uid}|${f.amount}`, force: f.force, office: FORCE_NAME[f.force], town: f.town, no: `${String(f.id * 137 % 9000 + 1000)}/${f.day}`,
      date: g.docDate(f.day), time: clockOf(Math.floor(f.hour * 60)), vehicle: f.name, plate: f.plate, bare: f.bare, place: f.place, what: R.name,
      note: f.kind === 'speed' ? `Rilevati ${f.kmh} km/h, limite ${f.lim} km/h (tolleranza già tolta).` : R.note,
      amount: formatMoney(f.amount), cut: formatMoney(cut), cutTo: tr(`entro il ${g.docDate(f.day + CUT_DAYS)}`),
      due: tr(`Importo intero fino al ${g.docDate(f.day + DUE_DAYS)}, poi aumenta della metà.`), seed: f.id * 7919 + f.day * 31 + 17, sign: OFFICERS[f.id % OFFICERS.length],
    };
  }

  /** Registra una multa: where = 'car' (sul veicolo), 'bag' (l'hai con te), 'post' (ti aspetta alle Poste). */
  add(v, kind, force, amount, where, extra = {}) {
    const g = this.game, p = v.body.position, D = this.data;
    const f = {
      id: ++D.seq, kind, uid: v.uid, model: v.model, name: v.name, plate: v.plated ? v.plateText : '', town: g.city.city, force, amount, where,
      place: g.world.getDistrictAt(p.x, p.z).name, day: g.day, hour: Math.round(g.hour * 100) / 100, ...(g.plates.missing(v) ? { bare: true } : {}), ...extra,
    };
    D.list.push(f);
    if (D.list.length > 24) this.collect(D.list.reduce((m, q) => (q.day < m.day ? q : m))); // troppe insieme: la più vecchia si riscuote
    g.state.stats.fines = (g.state.stats.fines || 0) + 1;
    return f;
  }

  /** Multa ancora sul veicolo v. */
  on(v) { return this.list.find((f) => f.uid === v.uid && f.where === 'car') || null; }

  /** Agente o pattuglia che lascia il bigliettino sul veicolo. */
  leave(v, force, why) {
    if (!this.game.vehicles.list.includes(v) || this.on(v)) return null;
    const ride = !!v.spec.ride, bad = REASONS[why].bad, p = v.body.position;
    const f = this.add(v, why, force, bad ? (ride ? PENALTIES.parkingBadRide : PENALTIES.parkingBadFine) : ride ? PENALTIES.parkingFineRide : PENALTIES.parkingFine, 'car');
    this.data.done[v.uid] = [Math.round(p.x * 10) / 10, Math.round(p.z * 10) / 10];
    const q = this.parked.get(v);
    if (q) q.why = null;
    putSlip(v, this.paper(f), this.sideOf(v));
    return f;
  }

  /** Il veicolo l'ha messo lì il gioco (ospedale, stazione di polizia): niente multa finché non lo sposti. */
  allow(v) {
    const p = v.body.position;
    this.data.done[v.uid] = [Math.round(p.x * 10) / 10, Math.round(p.z * 10) / 10];
    this.parked.delete(v);
  }

  /** Lato del veicolo da cui ci si avvicina: quello del marciapiede. −1 = destra, +1 = sinistra. */
  sideOf(v) {
    const p = v.body.position, h = v.heading, lx = lineIdx(p.x) * CELL - HALF, lz = lineIdx(p.z) * CELL - HALF, vert = Math.abs(p.x - lx) < Math.abs(p.z - lz);
    if (Math.abs(p.x) > URBAN_HALF + ROAD || Math.abs(p.z) > URBAN_HALF + ROAD) return -1;
    // Verso lontano dalla mezzeria, nel riferimento del veicolo (la sua sinistra è +X locale)
    const ox = vert ? Math.sign(p.x - lx) : 0, oz = vert ? 0 : Math.sign(p.z - lz);
    return ox * Math.cos(h) - oz * Math.sin(h) > 0 ? 1 : -1;
  }

  /** Bigliettini sui veicoli in scena: dopo il caricamento, un cambio di città o una vendita. */
  sync() {
    const g = this.game, all = [...g.vehicles.list], away = new Set((g.vehicles.offsite || []).map((s) => s.uid));
    for (const f of this.list) {
      if (f.where !== 'car') continue;
      const v = all.find((o) => o.uid === f.uid && o.owner === 'player');
      if (v) { if (!v.fineSheet) putSlip(v, this.paper(f), this.sideOf(v)); } else if (!away.has(f.uid) && !this.game.guest) f.where = 'post'; // venduto, portato via, restituito
    }
    for (const v of all) if (v.fineSheet && v.owner === 'player' && !this.on(v)) dropSlip(v);
  }

  /** Il veicolo non è più tuo: la multa resta tua e la trovi alle Poste. */
  sold(v) {
    const f = this.on(v);
    if (f) f.where = 'post';
    dropSlip(v);
    this.parked.delete(v);
    delete this.data.done[v.uid];
  }

  /** Prendi il foglio dal veicolo e lo metti in tasca. */
  take(v) {
    const f = this.on(v), g = this.game;
    dropSlip(v);
    if (!f) return null;
    f.where = 'bag';
    g.state.addItem('multa', 1);
    audio.paper();
    return f;
  }

  /** Sali a bordo e il foglio è lì davanti: lo prendi. */
  boarded(v) {
    this.parked.delete(v);
    delete this.data.done[v.uid];
    if (!v.fineSheet) return;
    const on = ON[slipOn(v)], f = this.take(v);
    if (!f) return;
    this.game.state.changeHappiness(-2, 'Multa per divieto di sosta');
    this.game.toast(`🧾 Sul ${on} c'era una multa di ${formatMoney(this.owed(f))}: si paga alle Poste Italiane.`, 4600);
  }

  label(v) { return `leggere la multa sul ${ON[slipOn(v)]}`; }

  /** Veicolo con un bigliettino a portata di mano: { v, d }. */
  near(p) {
    let best = null;
    for (const v of this.game.vehicles.list) {
      if (!v.fineSheet || v.owner !== 'player' || dist(v.body.position, p) > 5) continue;
      const s = slipSpot(v), d = Math.hypot(s.x - p.x, s.z - p.z);
      if (d < 1.75 && (!best || d < best.d)) best = { v, d };
    }
    return best;
  }

  /* ---------- Finestre ---------- */
  /** Riepilogo accanto al foglio. */
  factsHtml(f) {
    const g = this.game, late = g.day > f.day + CUT_DAYS, last = g.docDate(late ? f.day + DUE_DAYS : f.day + CUT_DAYS);
    return `<dl class="fine-facts"><div><dt>Violazione</dt><dd>${REASONS[f.kind].name}</dd></div>
      <div><dt>Veicolo</dt><dd><span>${f.name}</span>${f.plate ? ` <b data-notr>${f.plate}</b>` : ''}</dd></div>
      <div><dt>Luogo</dt><dd>${f.place}</dd></div>
      <div class="big"><dt>Da pagare oggi</dt><dd data-notr>${formatMoney(this.owed(f))}</dd></div></dl>
      <p>${late ? `Importo intero fino al ${last}, poi aumenta della metà.` : `Sconto del 30% già tolto: vale fino al ${last}.`}</p>
      <p>Si paga alle Poste Italiane, in contanti o con carta.</p>`;
  }

  /** Il bigliettino sul veicolo: si legge e si prende, oppure si lascia lì. */
  read(v) {
    const f = this.on(v), dl = this.game.dialogs;
    if (!f) { dropSlip(v); return; }
    audio.paper();
    this.show([f], 0, {
      title: 'Multa sul veicolo',
      buttons: '<button class="btn-solid" data-act="take">Prendi la multa</button>',
      handlers: { take: () => { this.take(v); dl.close(); this.game.toast('🧾 Multa presa: la trovi nell\'inventario. Si paga alle Poste Italiane.', 3600); } },
    });
  }

  /** Riga nell'inventario. */
  itemDesc() {
    const L = this.list.filter((f) => f.where === 'bag'), sum = L.reduce((a, f) => a + this.owed(f), 0);
    return L.length ? `Da pagare oggi: ${formatMoney(sum)}` : '';
  }

  /** Le multe che hai con te, una alla volta. */
  open(i = 0) {
    const L = this.list.filter((f) => f.where === 'bag');
    if (L.length) this.show(L, clamp(i, 0, L.length - 1));
  }

  show(L, i, o = {}) {
    const { title = 'Multa da pagare', buttons = '', handlers = {}, onClose = null } = o;
    const g = this.game, dl = g.dialogs, f = L[i], step = (k) => { audio.paper(); this.show(L, (i + k + L.length) % L.length, o); }, post = !g.post && g.world.doors.find((d) => d.type === 'post');
    setPaper('fine', this.paper(f));
    dl.show({
      title, subtitle: 'Avviso di violazione da pagare alle Poste Italiane.',
      body: `<div class="fine-doc">${paperHtml('fine')}<div>${this.factsHtml(f)}
        ${L.length > 1 ? `<div class="fine-nav"><button class="btn-ghost" data-act="prev" aria-label="Multa precedente">‹</button><span data-notr>${i + 1} / ${L.length}</span><button class="btn-ghost" data-act="next" aria-label="Multa successiva">›</button></div>` : ''}
        <div class="dlg-buttons">${buttons}${post ? '<button class="btn-ghost" data-act="go">📍 Portami alle Poste</button>' : ''}</div></div></div>`,
      onClose,
      handlers: { ...handlers, prev: () => step(-1), next: () => step(1), go: () => { dl.close(); this.route(); } },
    });
  }

  /** Multe di cui sai già: quelle con te e quelle che ti aspettano alle Poste (un foglio sul parabrezza lo scopri al veicolo). */
  known() { return this.due().filter((f) => f.where !== 'car'); }

  /** Dal telefono: la multa scelta, da sfogliare con le altre. */
  openId(id) {
    const L = this.known(), i = L.findIndex((f) => f.id === id);
    if (i >= 0) this.show(L, i);
  }

  /** App «Poste» del telefono. */
  phoneHtml() {
    const g = this.game, L = this.known(), sum = L.reduce((a, f) => a + this.owed(f), 0), d = g.world.doors.find((q) => q.type === 'post'), p = g.mapPosition();
    const row = (f) => {
      const cut = g.day <= f.day + CUT_DAYS, until = g.docDate(f.day + (cut ? CUT_DAYS : DUE_DAYS));
      return `<button class="ph-row post-fine" data-tb="fineread" data-id="${f.id}"><span class="ph-ri">${f.kind === 'speed' ? '📸' : '🅿️'}</span><span class="ph-rt"><b>${REASONS[f.kind].name}</b><small class="pf-sum"><span>${f.name}</span><b data-notr>${formatMoney(this.owed(f))}</b></small><small>${cut ? `Sconto fino al ${until}` : `Da pagare entro il ${until}`}</small></span></button>`;
    };
    return `<div class="ph-card"><b>${L.length ? `Da pagare oggi: ${formatMoney(sum)}` : 'Nessuna multa da pagare'}</b><small>Entro 5 giorni paghi il 30% in meno.</small></div>
      ${L.length ? `<div class="ph-sec">Le tue multe</div><div class="ph-list">${L.map(row).join('')}</div>` : ''}
      <div class="ph-sec">Ufficio postale</div><div class="ph-card"><b>${d ? `a ${Math.round(Math.hypot(d.x - p.x, d.z - p.z))} m` : '—'}</b><p>Sportelli, dal lunedì al sabato</p><p data-notr>${POST_HOURS[0]}:00 – ${POST_HOURS[1]}:00</p><p>Totem automatico, solo carta: sempre aperto.</p></div>
      ${d ? '<button class="ph-btn" data-tb="finego">📍 Portami alle Poste</button>' : ''}
      <p class="ph-tip">Gli autovelox sono sulla mappa con il simbolo 📸.</p>`;
  }

  /** Navigatore verso l'ufficio postale. */
  route() {
    const d = this.game.world.doors.find((q) => q.type === 'post');
    if (d) this.game.nav.setTarget({ x: d.x, z: d.z, name: d.name, sub: this.game.world.getDistrictAt(d.x, d.z).name });
  }

  /* ---------- Pagamento (post.js) ---------- */
  /** Multe che lo sportello trova con il tuo nome, dalla più urgente. */
  due() { return this.list.slice().sort((a, b) => a.day - b.day || a.id - b.id); }

  /** Paga le multe scelte: false se i soldi non bastano. */
  pay(ids, method) {
    const g = this.game, st = g.state, L = this.list.filter((f) => ids.includes(f.id)), total = L.reduce((a, f) => a + this.owed(f), 0);
    if (!L.length || !st.payWith(total, method)) return false;
    for (const f of L) this.close(f);
    st.stats.finesPaid = (st.stats.finesPaid || 0) + L.length;
    return true;
  }

  /** La multa è chiusa: via dall'elenco, dalla tasca e dal veicolo. */
  close(f) {
    const g = this.game;
    this.data.list = this.list.filter((q) => q !== f);
    if (f.where === 'bag') g.state.removeItem('multa', 1);
    if (f.where === 'car') { const v = g.vehicles.list.find((o) => o.uid === f.uid); if (v) dropSlip(v); }
  }

  /** Non pagata in tempo: riscossa da sola con l'aumento (dal conto se basta, altrimenti dai contanti, anche a debito). */
  collect(f) {
    const g = this.game, st = g.state, sum = Math.round(f.amount * 1.5);
    this.close(f);
    if (st.bank.account && st.bank.balance >= sum) st.bank.balance -= sum; else st.cash -= sum;
    st.changeHappiness(-4, 'Multa non pagata in tempo');
    g.notify('Poste Italiane', `Multa non pagata in tempo: riscossi ${formatMoney(sum)}, metà in più dell'importo.`, '📮');
  }

  newDay() {
    const g = this.game;
    for (const f of [...this.list]) {
      if (g.day > f.day + DUE_DAYS) this.collect(f);
      else if (f.where === 'car') continue; // non sai ancora di averla
      else if (g.day === f.day + CUT_DAYS) setTimeout(() => { if (!g.disposed && this.list.includes(f)) g.notify('Poste Italiane', `Ultimo giorno per pagare la multa con lo sconto: ${formatMoney(this.owed(f))}.`, '📮'); }, 6500);
      else if (g.day === f.day + DUE_DAYS) setTimeout(() => { if (!g.disposed && this.list.includes(f)) g.notify('Poste Italiane', `Ultimo giorno per pagare la multa di ${formatMoney(f.amount)}: da domani aumenta della metà.`, '📮'); }, 6500);
    }
  }

  /* ---------- Autovelox ---------- */
  /** Passaggio sul punto di misura di un autovelox, nel suo senso di marcia. */
  radar(v) {
    const g = this.game, C = g.world.roadrules ? g.world.roadrules.cams : [], p = v.body.position, b = v.body.velocity, kmh = Math.hypot(b.x, b.z) * 3.6;
    for (let i = 0; i < C.length; i++) {
      const c = C[i], q = c.side.locate(p.x, p.z), was = this.cams[i];
      this.cams[i] = q.a;
      if (was === undefined || was >= c.at || q.a < c.at || q.a - was > 8 || Math.abs(q.l) > ROAD / 2 || Math.cos(v.heading - c.side.heading) < 0.5) continue;
      if (kmh > c.lim + TOLERANCE && !(this.t < (this.shot[c.id] || 0))) this.snap(v, c, kmh);
    }
  }

  snap(v, cam, kmh) {
    const g = this.game, net = Math.round(kmh - TOLERANCE);
    this.shot[cam.id] = this.t + 6;
    this.blink = 0.14;
    g.world.roadrules.flash(7);
    RoadWatch.flash();
    if (g.plates.missing(v)) { g.toast('📸 L\'autovelox non ha potuto leggere nessuna targa: niente multa.', 3400); return; }
    if (v.owner !== 'player') { g.toast('📸 Autovelox! La multa arriverà al proprietario del veicolo.', 3200); return; } // rubato, di un amico
    const f = this.add(v, 'speed', 'polizia', speedFine(net - cam.lim), 'post', { kmh: net, lim: cam.lim, place: g.world.getDistrictAt(cam.x, cam.z).name });
    g.state.changeHappiness(-2, 'Multa dell\'autovelox');
    g.toast(`📸 Autovelox: ${net} km/h dove il limite è ${cam.lim}.`, 3400);
    setTimeout(() => { if (!g.disposed && this.list.includes(f)) g.notify('Poste Italiane', `Multa per eccesso di velocità: ${formatMoney(this.owed(f))} se paghi entro ${CUT_DAYS} giorni.`, '📮'); }, 4200);
  }

  /* ---------- Sosta ---------- */
  /** Perché in quel punto non si può sostare: chiave di REASONS o null. */
  reasonAt(x, z, light = false) {
    const g = this.game, half = ROAD / 2;
    if (Math.abs(x) > URBAN_HALF + half || Math.abs(z) > URBAN_HALF + half) return null; // piazzali e strade fuori città
    const i = lineIdx(x), j = lineIdx(z), dx = Math.abs(x - (i * CELL - HALF)), dz = Math.abs(z - (j * CELL - HALF)), onV = dx < half + 0.35, onH = dz < half + 0.35;
    if (onV || onH) {
      if (onV && onH) return 'cross';
      const along = onV ? dz : dx, lat = onV ? dx : dz;
      if (along < (isRoundabout(i, j) ? RB.zebra + 3 : CROSS)) return 'cross';
      if (lat < LANE_EDGE) return 'lane';
      const Z = g.world.roadrules ? g.world.roadrules.zones : [];
      return Z.some((q) => { const s = q.side.locate(x, z); return s.a > q.a0 - 0.6 && s.a < q.a1 + 0.6 && s.l > 3 && s.l < half + 1; }) ? 'sign' : null;
    }
    if (light || Math.min(dx, dz) - half > WALK_IN) return null; // bici e monopattini si appoggiano ovunque; dentro l'isolato non è marciapiede
    return g.world.doors.some((d) => FREE_DOORS[d.type] && Math.hypot(d.x - x, d.z - z) < FREE_DOORS[d.type]) ? null : 'walk';
  }

  /** Ogni mezzo secondo: quali veicoli tuoi sono fermi e dove. */
  watch(dt) {
    const g = this.game, st = this.data, keep = new Set();
    for (const v of g.vehicles.list) {
      if (v.owner !== 'player' || v.inGarage || v.towed || v.occupied || v === g.driving) continue;
      const p = v.body.position;
      keep.add(v);
      let q = this.parked.get(v);
      if (!q || Math.hypot(q.x - p.x, q.z - p.z) > 1) {
        const done = st.done[v.uid], again = done && Math.hypot(done[0] - p.x, done[1] - p.z) < 1.6; // per questa sosta la multa l'hai già presa
        if (done && !again) delete st.done[v.uid];
        q = { x: p.x, z: p.z, t: 0, why: again || v.fineSheet ? null : this.reasonAt(p.x, p.z, exempt(v)), told: false };
        this.parked.set(v, q);
      }
      if (Math.abs(v.speed) > 0.4) { q.t = 0; continue; }
      q.t += dt;
      if (v.fineSheet) q.why = null;
      // Appena sceso: le prime volte ti avvisa
      if (q.why && !q.told && q.t >= 1) {
        q.told = true;
        const R = g.lastRide;
        if (st.warned < 5 && !g.interior && R && R.v === v && g.elapsed - R.time < 4 && !g.police.stars && !g.patrols.stop) { st.warned++; g.toast(REASONS[q.why].warn, 4600); }
      }
    }
    for (const v of this.parked.keys()) if (!keep.has(v)) this.parked.delete(v);
    // Le due pattuglie più vicine tengono d'occhio la zona (traffic.chooseDir): prima o poi passano davvero
    const me = g.mapPosition();
    let spot = null;
    for (const [v, q] of this.parked) { const d = dist(q, me); if (q.why && d < BEAT && (!spot || d < spot.d)) spot = { x: v.body.position.x, z: v.body.position.z, d }; }
    const units = g.patrols.units.filter((u) => u.guest).sort((a, b) => a.d - b.d);
    units.forEach((u, i) => { u.guest.beat = spot && i < 2 ? spot : null; });
    this.any = !!spot;
  }

  /** La pattuglia nel punto c passa accanto a un veicolo in divieto e lo vede: { v, why }. */
  spotted(c) {
    if (!this.any) return null;
    for (const [v, q] of this.parked) {
      const p = v.body.position;
      if (!q.why || q.t < STAY || dist(c, p) > PASS || this.game.patrols.units.some((u) => u.job && u.job.v === v)) continue; // ci pensa già un'altra pattuglia
      this._a.set(c.x, 1.5, c.z);
      this._b.set(p.x, 1.2, p.z);
      this._ray.reset();
      this.game.physics.raycastClosest(this._a, this._b, { collisionFilterMask: GROUPS.WORLD, skipBackfaces: true }, this._ray);
      if (!this._ray.hasHit || this._ray.distance > dist(c, p) - 1.4) return { v, why: q.why };
    }
    return null;
  }

  update(dt) {
    const g = this.game, v = g.driving;
    this.t += dt;
    if (this.blink > 0 && (this.blink -= dt) <= 0) g.world.roadrules.flash(0);
    if (v && !g.interior && !g.transitioning && !exempt(v)) this.radar(v); else if (this.cams.length) this.cams = [];
    if ((this.acc += dt) >= TICK) { this.watch(this.acc); this.acc = 0; }
    // Ogni tanto si controlla che i veicoli con il foglio ci siano ancora (noleggi restituiti, sequestri, carro attrezzi)
    if ((this.checkT = (this.checkT || 0) + dt) > 8) { this.checkT = 0; if (this.list.some((f) => f.where === 'car')) this.sync(); }
  }

  /* ---------- L'agente che lascia la multa (patrols.js, mode 'fine') ---------- */
  /** Il giocatore può vedere la scena? Altrimenti basta il foglio. */
  watched(v) { return dist(v.body.position, this.game.mapPosition()) < SCENE; }

  /** Un fotogramma del lavoro della pattuglia u: u.job = { v, why, st: 'brake' | 'walk' | 'write' | 'put' | 'back', t }. */
  work(u, dt, p) {
    const g = this.game, P = g.patrols, j = u.job, v = j.v, car = u.car, q = this.parked.get(v);
    car.update(dt, j.st === 'brake' && car.speed > 0.8 ? SOFT : BRAKE);
    j.t += dt;
    if (j.st === 'back') return;
    if (u.officer && u.officer.fall) { this.back(u, false); return; } // buttato a terra: lascia stare e, quando si rialza, risale
    // Il veicolo se n'è andato, o ci sei salito tu: niente multa
    if (!q || !g.vehicles.list.includes(v) || v.occupied || dist(q, j.at) > 1.2) { this.back(u, g.driving === v); return; }
    if (j.st === 'brake') {
      if (Math.abs(car.speed) > 0.5 && j.t < 5) return;
      this.stepOut(u, P.door(car), car.heading);
      if (u.d < 34) audio.door();
      const S = standSpot(v, j.side);
      j.st = 'walk';
      j.t = 0;
      u.officer.go(footpath(u.officer.pos, S, [car, v]), S.face, () => this.write(u));
    } else if (j.st === 'walk') {
      if (j.t > 40) this.back(u, false); // strada sbarrata
    } else if (j.st === 'write') {
      const o = u.officer;
      if (!j.said && !g.driving && !g.interior && dist(o.pos, p) < 7) { j.said = true; g.convo.bark(o, 'È suo questo veicolo? Qui non può stare: se lo sposta subito, lascio perdere.', 5); }
      if (j.t < WRITE) return;
      o.use('slip', slipSpot(v, j.side));
      j.st = 'put';
      j.t = 0;
    } else if (j.st === 'put' && j.t > PUT * 0.6) {
      if (!j.done) { j.done = true; u.officer.letGo(); this.leave(v, u.force, j.why); if (u.d < 30) audio.paper(); }
      if (j.t > PUT) this.back(u, false);
    }
  }

  /** Il capopattuglia scende (o è già in piedi in quel punto). */
  stepOut(u, at, facing) {
    u.officer = new RoadOfficer(this.game, u.force, { ...at, facing, vest: false });
    showCrew(u.car, true, false);
  }

  write(u) {
    const j = u.job;
    if (!j || j.st === 'back') return;
    j.st = 'write';
    j.t = Math.min(j.t0 || 0, WRITE - 2.5);
    u.officer.use('pad');
  }

  /** Torna in macchina e la pattuglia riparte. */
  back(u, moved) {
    const g = this.game, o = u.officer;
    u.job.st = 'back';
    if (moved) g.toast('👮 Hai spostato il veicolo in tempo: niente multa.', 3400);
    if (!o) { u.mode = 'leave'; u.t = 0.6; u.job = null; return; }
    g.patrols.aboard(u, null, () => { u.mode = 'leave'; u.t = 1.2; u.job = null; });
  }

  /** Mentre sei in un edificio: la stessa scena senza nessuno che guarda. Ritorna true finché la pattuglia è ferma lì. */
  workIndoors(u, dt) {
    const j = u.job;
    j.t += dt;
    if (!j.done && j.t > INDOOR.put) { j.done = true; const q = this.parked.get(j.v); if (q && q.why && dist(q, j.at) < 1.2) this.leave(j.v, u.force, j.why); }
    if (j.t > INDOOR.end) { u.job = null; return false; }
    return true;
  }

  /** Sei entrato in un edificio a metà scena: va avanti lo stesso e poi la pattuglia riprende il giro (true = finita). */
  hidden(u, dt) {
    const j = u.job;
    if (!j) return true;
    if (j.st === 'back') return (j.out = (j.out || 0) + dt) > 9;
    j.hid = (j.hid || 0) + dt;
    if (j.hid < (j.st === 'write' || j.st === 'put' ? 6 : 12)) return false;
    const q = this.parked.get(j.v);
    if (!j.done && q && q.why && dist(q, j.at) < 1.2) this.leave(j.v, u.force, j.why);
    return true;
  }

  /** Esci e l'agente è ancora lì che scrive: la scena continua davanti a te. */
  resume(u) {
    const j = u.job, S = standSpot(j.v, j.side);
    this.stepOut(u, { x: S.x, z: S.z }, S.face);
    j.t0 = Math.max(0, j.t - 5);
    this.write(u);
  }

  dispose() {
    if (this.blink > 0 && this.game.world.roadrules) this.game.world.roadrules.flash(0);
    this.parked.clear();
  }
}
