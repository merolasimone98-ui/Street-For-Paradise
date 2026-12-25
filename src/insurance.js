// Assicurazione dei veicoli (game.insurance). In agenzia: orari, reception, consulenti (preventivo per ogni tuo mezzo, firma,
// stampa e consegna del certificato di carta), Ufficio Sinistri con la classe di merito. In auto [O] apre il vano nel
// cruscotto: il certificato si ripone, si legge e si porge all'agente al posto di blocco. Con la Kasko in officina paghi
// solo una parte della riparazione. Il palazzo è in agencyhouse.js, prezzi in civicdata.js, lo sportello in glovebox.js.
import * as THREE from 'three';
import { AGENCY_HOURS, GRACE_DAYS, KASKO_SHARE, NO_INSURANCE_FINE, POLICY_PLANS, POLICY_TERMS, insurable, premium } from './civicdata.js';
import { ADVISOR_Z } from './agencyhouse.js';
import { PENALTIES, VEHICLE_MODELS } from './items.js';
import { kindIcon } from './vehicle.js';
import { isTypingTarget } from './input.js';
import { plateFor } from './licenses.js';
import { formatMoney, getCity } from './birthdata.js';
import { paperHtml, setPaper } from './papers.js';
import { holdItem, releaseHeld } from './meal.js';
import { slotHolder } from './slots.js';
import { multiplayer } from './multiplayer.js';
import { tiltPlate } from './walletart.js';
import { audio } from './audio.js';
import { getLanguage } from './i18n.js';
import { keepName } from './names.js';
import { hideToast } from './ui.js';

const RENT = 'Paradise Rent';
const SLOW = 2.2; // m/s: oltre questa velocità il cruscotto resta chiuso
const REMIND = 5; // giorni prima della scadenza in cui arriva l'avviso
const RESIDENT = 0.05; // sconto con il certificato di residenza valido
const slotOf = (i) => `ag:${i}`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const perDay = (x) => `€ ${x.toLocaleString(getLanguage() === 'en' ? 'en-GB' : 'it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const sm = (k) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
const _e = new THREE.Vector3(), _h = new THREE.Vector3(), _t = new THREE.Vector3(), _q = new THREE.Quaternion();

/** Assicurazione di una partita nuova (state.insurance). */
export const newInsurance = () => ({ policies: {}, cls: 14, grace: {}, history: [], coffee: 0 });

export class InsuranceService {
  constructor(game) {
    this.game = game;
    const c = game.world.civic;
    this.A = c ? c.agency : null;
    this.S = this.A ? this.A.S : null;
    this.waits = [];
    this.act = null; // gesto in corso { steps, i, t, ok, v }
    this.mode = null; // 'read' = certificato in mano, 'ask' = l'agente lo aspetta
    this.asking = null;
    this.look = null; // cosa guarda l'inquadratura: 'glove' | 'paper' | 'officer'
    this.at = new THREE.Vector3();
    this.crowdOn = null;
    this.el = document.createElement('div');
    this.el.id = 'glove-bar';
    this.el.className = 'glove-bar hidden';
    this.el.setAttribute('aria-live', 'polite');
    document.body.appendChild(this.el);
    this.el.addEventListener('click', (e) => { const b = e.target.closest('[data-gv]'); if (b) this.command(b.dataset.gv); });
    this._key = (e) => this.onKey(e);
    window.addEventListener('keydown', this._key, true);
    this._cam = (dt, camera) => this.frame(dt, camera);
    this.syncItem();
  }

  dispose() {
    window.removeEventListener('keydown', this._key, true);
    this.el.remove();
    this.waits.length = 0;
    this.act = null;
  }

  get data() { return this.game.state.insurance; }
  /** Occhi del guidatore durante il gesto: testa e collo del giocatore non si vedono (game.js). */
  get closeup() { return !!this.look; }

  /* ---------- Polizze ---------- */
  policy(uid) { return this.data.policies[uid] || null; }
  valid(uid) { const p = this.policy(uid); return !!p && this.game.day <= p.to; }
  kasko(uid) { return this.valid(uid) && this.policy(uid).plan === 'kasko'; }

  /** Tutti i mezzi di proprietà con un motore, ovunque siano: in giro, in garage, in altre città, in deposito. */
  owned() {
    const g = this.game, out = [], put = (uid, model, place) => {
      const M = VEHICLE_MODELS[model];
      if (!M || out.some((q) => q.uid === uid)) return;
      const at = g.plates.where(uid);
      out.push({ uid, model, name: M.name, kind: M.kind, value: M.price, plate: at === 'none' ? '' : plateFor(model, uid), at, place });
    };
    for (const v of g.vehicles.list) if (v.owner === 'player' && !v.rental) put(v.uid, v.model, v === g.driving ? 'con te' : v.inGarage ? 'nel garage di casa' : 'parcheggiato in città');
    for (const t of g.state.impound) put(t.uid, t.model, 'in deposito all\'officina');
    for (const s of g.vehicles.elsewhere()) if (!s.rental) put(s.uid, s.model, s.city ? getCity(s.city).city : 'in un\'altra città');
    return out;
  }

  /** Stato di un mezzo: { ok, late, free, text }. */
  status(uid, kind) {
    const g = this.game, p = this.policy(uid);
    if (!insurable(kind)) return { free: true, text: 'Senza obbligo di assicurazione' };
    if (!p) {
      const gr = this.data.grace[uid];
      return { text: gr && g.day <= gr ? `Da assicurare entro il ${g.docDate(gr)}` : 'Non assicurato' };
    }
    return g.day <= p.to ? { ok: true, text: `Assicurato fino al ${g.docDate(p.to)}` } : { late: true, text: `Polizza scaduta il ${g.docDate(p.to)}` };
  }

  /** Riga per l'app Garage del telefono ('' per bici e monopattini). */
  phoneText(v) {
    if (v.rental) return 'assicurazione inclusa';
    if (!insurable(v.kind)) return '';
    const s = this.status(v.uid, v.kind);
    return s.ok ? `assicurato fino al ${this.game.docDate(this.policy(v.uid).to)}` : 'non assicurato';
  }

  /** Quota della riparazione che paghi: con la Kasko il 20%. */
  repairShare(v, cost) { return v && !v.rental && this.kasko(v.uid) ? Math.max(20, Math.round((cost * KASKO_SHARE) / 5) * 5) : cost; }

  /** Riparazione pagata con la Kasko: resta nello storico e pesa sulla classe di merito al rinnovo. */
  claim(uid, name, paid) {
    const p = this.policy(uid);
    if (!p || !this.kasko(uid)) return;
    p.claims = (p.claims || 0) + 1;
    this.log(name, `Riparazione con la Kasko: hai pagato ${formatMoney(paid)}`);
  }

  log(name, text) {
    const h = this.data.history;
    h.unshift({ day: this.game.day, name, text });
    h.length = Math.min(h.length, 12);
  }

  /** Mezzo appena comprato: il rivenditore lo copre per qualche giorno. */
  bought(v) {
    if (!insurable(v.kind)) return;
    this.data.grace[v.uid] = this.game.day + GRACE_DAYS;
    setTimeout(() => { if (!this.game.disposed) this.game.notify('Assicurazioni', `${v.name}: hai ${GRACE_DAYS} giorni per assicurarlo all'Agenzia Assicurativa del Centro Civico.`, '🛡️'); }, 5200);
  }

  /** Mezzo venduto: la polizza si chiude e torna indietro il premio non goduto. */
  sold(v) {
    const p = this.policy(v.uid), g = this.game;
    g.plates.sold(v);
    g.fines.sold(v);
    delete this.data.grace[v.uid];
    if (!p) return;
    const back = this.residual(p);
    delete this.data.policies[v.uid];
    this.syncItem();
    if (back > 0) { g.state.cash += back; g.notify('Assicurazioni', `Polizza chiusa: ti tornano ${formatMoney(back)} di premio non goduto.`, '🛡️'); }
  }

  /** Premio pagato e non ancora goduto (da domani alla scadenza). */
  residual(p) { const left = p.to - this.game.day; return left > 0 ? Math.floor((p.price * left) / (p.to - p.from + 1)) : 0; }

  /** Preventivo: { full, off (sconto residenti), rest (residuo della polizza in corso), price, days, to, cls }. */
  quote(m, plan, term) {
    const g = this.game, st = g.state, p = this.valid(m.uid) ? this.policy(m.uid) : null, cert = st.docs.certs.residence;
    const full = premium(m.kind, m.value, plan, term, g.city, this.data.cls), off = cert && g.day <= cert.to ? Math.round(full * RESIDENT) : 0, rest = p ? this.residual(p) : 0;
    return { full, off, rest, price: Math.max(0, full - off - rest), to: g.day + POLICY_TERMS[term].days - 1 };
  }

  /** Firma: polizza da oggi, certificato in mano. La classe scende di uno dopo un periodo quasi intero senza sinistri. */
  sign(m, plan, term, q) {
    const g = this.game, I = this.data, old = this.policy(m.uid);
    if (old) {
      if (old.claims) I.cls = Math.min(14, I.cls + 2 * Math.min(2, old.claims));
      else if (g.day - old.from >= (old.to - old.from + 1) * 0.8) I.cls = Math.max(1, I.cls - 1);
    }
    const no = `PA-${String(Math.floor(Math.random() * 9e6) + 1e6)}`;
    I.policies[m.uid] = { no, model: m.model, name: m.name, plan, from: g.day, to: q.to, price: q.full - q.off, cls: I.cls, where: 'bag', claims: 0 };
    delete I.grace[m.uid];
    this.log(m.name, `Polizza ${no}: ${POLICY_PLANS[plan].name}`);
    this.last = m.uid;
    this.syncItem();
  }

  /** Dati stampati sul certificato di un veicolo (o dell'autonoleggio). */
  paperOf(v) {
    const g = this.game;
    if (v.rental) return { key: `rent:${v.uid}`, holder: RENT, no: `PR-${plateFor(v.model, v.uid)}`, vehicle: v.name, plate: plateFor(v.model, v.uid), from: g.docDate(v.rental.since || g.day), to: g.docDate((v.rental.since || g.day) + 364), plan: POLICY_PLANS.kasko.name, cls: 'CU 1', price: '—' };
    const p = this.policy(v.uid);
    if (!p) return null;
    const o = g.wallet.owner();
    return { key: `${p.no}|${o.surname}`, holder: `${o.surname} ${o.name}`, no: p.no, vehicle: p.name, plate: plateFor(p.model, v.uid), from: g.docDate(p.from), to: g.docDate(p.to), plan: POLICY_PLANS[p.plan].name, cls: `CU ${p.cls}`, price: formatMoney(p.price) };
  }

  /** Certificati che hai con te: oggetto «polizza» dell'inventario e foglio da mostrare. */
  syncItem() {
    const st = this.game.state, ps = this.data.policies, bag = Object.keys(ps).filter((uid) => ps[uid].where === 'bag');
    const n = st.count('polizza');
    if (n < bag.length) st.addItem('polizza', bag.length - n);
    if (n > bag.length) st.removeItem('polizza', n - bag.length);
    if (!bag.length && st.equipped === 'polizza') { st.equipped = null; this.game.player && this.game.player.updateHeld(null); }
    const uid = bag.includes(this.last) ? this.last : bag[bag.length - 1];
    if (uid) setPaper('policy', this.paperOf({ uid, model: ps[uid].model, name: ps[uid].name }));
  }

  /** Descrizione nell'inventario: un mezzo per riga. */
  itemDesc() {
    const ps = this.data.policies, g = this.game;
    return Object.keys(ps).filter((u) => ps[u].where === 'bag').map((u) => `${ps[u].name} (${plateFor(ps[u].model, u)}) · ${g.day > ps[u].to ? 'scaduto il' : 'valido fino al'} ${g.docDate(ps[u].to)}`).join(' · ');
  }

  /** Ogni nuovo giorno: avvisi di scadenza delle polizze. */
  newDay() {
    const g = this.game, own = this.owned();
    for (const m of own) {
      const p = this.policy(m.uid);
      if (!p) continue;
      const left = p.to - g.day;
      if (left === REMIND) g.notify('Assicurazioni', `${p.name}: la polizza scade il ${g.docDate(p.to)}. Rinnovala in agenzia.`, '🛡️');
      else if (left === -1) g.notify('Assicurazioni', `${p.name}: la polizza è scaduta. Non puoi circolare finché non la rinnovi.`, '⚠️');
    }
  }

  /* ---------- Agenzia ---------- */
  get isOpen() { const h = this.game.hour; return h >= AGENCY_HOURS[0] && h < AGENCY_HOURS[1]; }
  hours() { return `${AGENCY_HOURS[0]}:00 – ${AGENCY_HOURS[1]}:00`; }
  delay(s) { return new Promise((ok) => this.waits.push({ t: s, ok })); }

  update(dt) {
    for (const w of this.waits) w.t -= dt;
    for (const w of this.waits.filter((q) => q.t <= 0)) { this.waits.splice(this.waits.indexOf(w), 1); w.ok(); }
    if (this.car && this.game.driving !== this.car) this.abort();
    this.advance(dt);
    if (!this.A) return;
    const on = this.isOpen;
    if (on !== this.crowdOn) {
      this.crowdOn = on;
      this.A.shut = !on;
      this.S.setPeople(['f0', 'f1'], on);
      for (const s of [...this.A.desks, this.A.reception, this.A.claims]) if (s.staff && s.staff.show) s.staff.show(on);
    }
  }

  hoursDialog() {
    this.game.dialogs.message(`🛡️ ${this.A.name}`, `<p class="dlg-msg">${this.isOpen ? 'Aperto adesso.' : 'Chiuso adesso.'}</p>
      <div class="queue-notes"><div><i>🕗</i><p>Tutti i giorni, ${this.hours()}<small>Consulenti e Ufficio Sinistri, senza appuntamento</small></p></div>
      <div><i>🔖</i><p>Targhe<small>Immatricolazione dei veicoli nuovi: la targa si ritira subito e la monta l'officina</small></p></div>
      <div><i>📄</i><p>Porta solo i dati del veicolo<small>Con il certificato di residenza del Comune hai lo sconto del 5%</small></p></div></div>`);
  }

  reception() {
    const g = this.game, own = this.owned().filter((m) => insurable(m.kind)), out = own.filter((m) => !this.valid(m.uid)), bare = own.some((m) => m.at === 'none');
    this.A.reception.staff.act('give', 1.6);
    audio.voice(true, 4);
    g.dialogs.message(`🛡️ ${this.A.name}`, `<p class="dlg-quote">«Benvenuto! ${!own.length ? 'Quando avrà un veicolo con un motore saremo felici di assicurarlo.' : bare ? 'Vedo un veicolo ancora senza targa: un consulente la prepara subito, e se vuole lo assicura anche.' : out.length ? 'Si accomodi da un consulente libero: vedo che ha ancora un veicolo da assicurare.' : 'I suoi veicoli sono tutti in regola. Un consulente può rinnovare in anticipo o passare alla Kasko.'}»</p>
      <div class="queue-notes"><div><i>🪑</i><p>Consulenti<small>In fondo alla hall: preventivo, firma e certificato in pochi minuti</small></p></div>
      <div><i>🔖</i><p>Targa dei veicoli nuovi<small>Dai consulenti: te la consegnano subito, poi la monta l'officina</small></p></div>
      <div><i>📈</i><p>Ufficio Sinistri<small>Primo piano: storico e classe di merito</small></p></div>
      <div><i>☕</i><p>Caffè<small>Nel salotto d'attesa, offerto da noi</small></p></div></div>`);
  }

  coffee() {
    const g = this.game;
    if (this.data.coffee === g.day) { g.toast('Hai già preso il caffè di oggi: lasciane un po\' anche agli altri clienti!', 2600); return; }
    if (!g.meal.start({ id: 'caffe', name: 'Caffè', drink: true, heal: 1, stamina: 25, happy: 1, why: 'Un caffè offerto in agenzia' })) return;
    this.data.coffee = g.day;
    audio.burst({ dur: 1.1, gain: 0.05, type: 'bandpass', freq: 1800, freqEnd: 900, q: 0.8, attack: 0.2 });
  }

  vespa() {
    this.game.dialogs.message('🛵 La prima polizza', `<div class="dlg-read"><p>Nel 1961 un postino entrò qui con il casco sotto il braccio e una sola domanda: «Se mi si ferma questa, chi porta le lettere?».</p>
      <p>Fu la prima polizza dell'agenzia. La Vespa ha percorso più di duecentomila chilometri con un solo incidente: un gatto, che stava benissimo.</p>
      <p>Quando andò in pensione il postino la lasciò a noi. Il motore parte ancora al primo colpo.</p></div>`);
  }

  claims() {
    const g = this.game, I = this.data;
    if (!this.isOpen) { this.hoursDialog(); return; }
    this.A.claims.staff.act('type', 2.2);
    const cls = I.cls, bar = Math.round(((15 - cls) / 14) * 100);
    g.dialogs.message('📈 Ufficio Sinistri', `<p class="dlg-quote">«Ecco la sua posizione. Meno sinistri, meno paga: la classe scende di uno a ogni rinnovo senza danni.»</p>
      <div class="ins-class"><b>CU ${cls}</b><span>Classe di merito</span><i><u style="width:${bar}%"></u></i><small>${cls === 1 ? 'La migliore: sconto massimo sul premio.' : cls === 14 ? 'Classe di partenza dei nuovi clienti.' : 'Con la classe 1 il premio base costa il 38% in meno.'}</small></div>
      ${I.history.length ? `<div class="queue-notes">${I.history.map((h) => `<div><i>${h.text.startsWith('Polizza') ? '🛡️' : '🔧'}</i><p><b>${esc(h.name)}</b><small>${esc(h.text)}</small><small>${g.docDate(h.day)}</small></p></div>`).join('')}</div>` : '<p class="muted">Nessuna polizza e nessun sinistro finora.</p>'}`);
  }

  deskLabel(i) { return this.isOpen ? `sederti dal consulente ${i + 1}` : 'leggere gli orari dell\'agenzia'; }

  sitDesk(i) {
    const g = this.game, S = this.S, d = this.A.desks[i];
    if (!this.isOpen) { this.hoursDialog(); return; }
    if (i === 2) { d.staff.act('give', 1.2); g.toast('Questo consulente sta seguendo un cliente: gli altri sono liberi.', 2600); return; }
    if (multiplayer.inRoom && slotHolder(g, slotOf(i))) { g.toast('Da questo consulente c\'è già un amico: scegline un altro.', 2600); return; }
    this.serving = d;
    g.mpSlot = slotOf(i);
    g.sitAt({ seat: new THREE.Vector3(S.wx(d.sx), S.base + 0.48, S.wz(d.z)), facing: S.wa(0), floor: S.base });
    this.deskView(d);
    audio.voice(i % 2 === 1, 5);
    d.staff.act('give', 1);
    this.desk(d, `Buongiorno, ${keepName(g.character.name)}! Quale veicolo vuole assicurare?`);
  }

  /** Inquadratura alla scrivania: dietro la spalla del cliente, il consulente di fronte. */
  deskView(d) {
    const g = this.game, S = this.S, from = new THREE.Vector3(S.wx(d.sx - 0.75), S.base + 1.5, S.wz(d.z - 1.35)), to = new THREE.Vector3(S.wx(d.x + 0.1), S.base + 1, S.wz(ADVISOR_Z + 0.7)), cam0 = g.camera.position.clone();
    let t = 0;
    const fn = (dt, camera) => { t = Math.min(1, t + dt * 1.6); camera.position.lerpVectors(cam0, from, sm(t)); camera.lookAt(to); };
    fn.fov = 50;
    g.cameraOverride = fn;
  }

  leaveDesk(d) {
    const g = this.game, S = this.S;
    if (this.serving !== d) return;
    this.serving = null;
    this.sel = null;
    if (g.mpSlot === slotOf(d.i)) g.mpSlot = null;
    g.cameraOverride = null;
    g.player.setPose('auto');
    g.player.setPhysicsEnabled(true);
    g.player.setPosition(S.wx(d.sx), S.base + 0.02, S.wz(d.z - 0.85), S.wa(0));
  }

  closeDesk(d) { return () => { if (this.serving === d && !this.working) this.leaveDesk(d); }; }

  /** Elenco dei tuoi veicoli. doc = quello che ti ha appena dato: { policy: true, plate: veicolo }. */
  desk(d, say, doc = null) {
    const g = this.game, D = g.dialogs, own = this.owned();
    this.sel = null;
    D.show({
      title: `🛡️ Consulente ${d.i + 1}`, subtitle: `<span>${esc(this.A.name)}</span> · <span>ore ${g.clockText()}</span>`,
      body: `<p class="dlg-quote">«${esc(say)}»</p>${doc && doc.plate ? `<div class="plate-tray">${g.plates.image(doc.plate.model, doc.plate.uid)}</div>` : ''}${doc && doc.policy ? `<div class="queue-doc">${paperHtml('policy')}</div>` : ''}
        ${own.length ? `<div class="shop-list">${own.map((m) => {
    const s = this.status(m.uid, m.kind);
    return `<div class="shop-row"><div class="shop-icon">${kindIcon(m.kind)}</div>
          <div class="shop-info"><b>${esc(m.name)}</b><span class="ins-where">${this.plateTag(m)}<span>${esc(m.place)}</span></span><span class="${s.ok || s.free ? 'doc-ok' : 'doc-late'}">${esc(s.text)}</span></div>
          ${s.free ? '' : `<div class="ins-acts">${m.at === 'none' ? `<button class="btn-solid small" data-act="plate" data-id="${esc(m.uid)}">Fai la targa · ${formatMoney(g.plates.cost(m.kind))}</button>` : ''}<button class="${m.at === 'none' ? 'btn-ghost' : 'btn-solid'} small" data-act="pick" data-id="${esc(m.uid)}">${s.ok ? 'Rinnova' : 'Preventivo'}</button></div>`}</div>`;
  }).join('')}</div>` : '<p class="muted">Non hai ancora un veicolo: li trovi nei concessionari della città.</p>'}
        <button class="btn-ghost" data-act="bye">Grazie, arrivederci</button>`,
      onClose: this.closeDesk(d),
      handlers: {
        pick: (x) => { const m = this.owned().find((q) => q.uid === x.id); if (m) this.offer(d, m); },
        plate: (x) => { const m = this.owned().find((q) => q.uid === x.id); if (m) this.plateOffer(d, m); },
        bye: () => D.close(),
      },
    });
  }

  /** Targa accanto al nome di un veicolo: numero, oppure «Senza targa» e «da montare». */
  plateTag(m) {
    if (!insurable(m.kind)) return '';
    if (m.at === 'none') return '<i class="ins-plate none">Senza targa</i>';
    return `<i class="ins-plate" data-notr>${esc(m.plate)}</i>${m.at === 'on' ? '' : '<span class="warn">targa da montare</span>'}`;
  }

  /** Immatricolazione di un veicolo nuovo: prezzo, pagamento e consegna della targa. */
  plateOffer(d, m, msg = '') {
    const g = this.game, D = g.dialogs, cost = g.plates.cost(m.kind);
    D.show({
      title: '🔖 Nuova targa', subtitle: `<span>${esc(m.name)}</span>`,
      body: `<p class="dlg-quote">«Registro il veicolo a suo nome e le consegno subito la targa. Poi la porta in officina: il meccanico la monta in un minuto.»</p>
        ${msg ? `<p class="warn">${esc(msg)}</p>` : ''}
        <div class="ins-sum"><div class="tot"><span>Immatricolazione e targa</span><b>${formatMoney(cost)}</b></div></div>
        ${D.payToggleHtml()}
        <div class="chips"><button class="btn-solid" data-act="make">Paga ${formatMoney(cost)} e ritira la targa</button><button class="btn-ghost" data-act="back">Altri veicoli</button></div>`,
      onClose: this.closeDesk(d),
      handlers: {
        pay: (x) => { D.payMethod = x.m; this.plateOffer(d, m); },
        back: () => this.desk(d, 'Certo: di quale veicolo parliamo?'),
        make: () => {
          if (!g.state.payWith(cost, D.payMethod)) { audio.error(); this.plateOffer(d, m, D.payMethod === 'card' ? 'Il saldo del conto non basta.' : 'I contanti non bastano: prova con la carta.'); return; }
          audio.cash();
          this.working = true;
          D.close();
          this.pressPlate(d, m).finally(() => { this.working = false; });
        },
      },
    });
  }

  /** Dati al terminale, due colpi di pressa sulla lamiera e la targa è tua: subito nell'inventario. */
  async pressPlate(d, m) {
    const g = this.game;
    g.openUi('civic');
    g.plates.make(m.uid);
    g.toast('Registro il veicolo e preparo la targa: un momento.', 2600);
    if (!await this.typing(d, 6)) return;
    if (!await this.stampPlate()) return;
    d.staff.act('give', 2);
    audio.itemUp();
    await this.delay(1);
    if (g.disposed) return;
    g.closeUi('civic');
    g.state.changeHappiness(1, 'Targa del veicolo ritirata');
    g.autosaver.saveNow();
    this.working = false;
    this.desk(d, m.kind === 'scooter' || m.kind === 'moto' || m.kind === 'quad' ? 'Ecco la targa: è già tra le sue cose. La porti in officina e il meccanico la monta in un minuto.'
      : 'Ecco la targa: è già tra le sue cose. Se vuole la riponga nel cruscotto con [O]; in officina il meccanico la monta in un minuto.', { plate: m });
  }

  /** Il consulente scrive al computer (n tasti). false se nel frattempo la partita si è chiusa. */
  async typing(d, n) {
    d.staff.act('type', n * 0.35);
    for (let i = 0; i < n; i++) { audio.keyClick(0.05, 0); await this.delay(0.16 + Math.random() * 0.16); if (this.game.disposed) return false; }
    return true;
  }

  /** Pressa delle targhe nell'ufficio dietro: due colpi sordi e la lamiera che vibra. */
  async stampPlate() {
    for (let i = 0; i < 2; i++) {
      audio.burst({ dur: 0.16, gain: 0.16, type: 'lowpass', freq: 240, freqEnd: 90, q: 0.9, attack: 0.004 });
      audio.burst({ dur: 0.42, gain: 0.035, type: 'bandpass', freq: 2600, freqEnd: 1900, q: 7, attack: 0.004 });
      await this.delay(0.5);
      if (this.game.disposed) return false;
    }
    return true;
  }

  /** Preventivo: copertura, durata, sconti e firma. */
  offer(d, m, msg = '') {
    const g = this.game, D = g.dialogs, s = (this.sel ||= { plan: 'rc', term: 1 }), q = this.quote(m, s.plan, s.term);
    const tag = m.at === 'none' ? g.plates.cost(m.kind) : 0, sum = q.price + tag; // veicolo nuovo: la targa si fa insieme
    const again = (o) => { Object.assign(s, o); audio.click(); this.offer(d, m); };
    D.show({
      title: '🛡️ Preventivo', subtitle: `<span>${esc(m.name)}</span>`,
      body: `<div class="ins-car"><div class="shop-icon">${kindIcon(m.kind)}</div><div><b>${esc(m.name)}</b><span class="ins-where">${this.plateTag(m)}<span>Valore ${formatMoney(m.value)}</span><span>Classe CU ${this.data.cls}</span></span></div></div>
        ${msg ? `<p class="warn">${esc(msg)}</p>` : ''}
        <div class="ins-plans">${Object.entries(POLICY_PLANS).map(([id, P]) => `<button data-act="plan" data-id="${id}" class="${s.plan === id ? 'on' : ''}" aria-pressed="${s.plan === id}"><b>${P.name}</b><em>${formatMoney(this.quote(m, id, s.term).full)}</em><span>${P.desc}</span></button>`).join('')}</div>
        <div class="ins-terms">${POLICY_TERMS.map((T, i) => { const f = this.quote(m, s.plan, i).full; return `<button data-act="term" data-i="${i}" class="${s.term === i ? 'on' : ''}" aria-pressed="${s.term === i}"><b>${T.name}</b><em>${formatMoney(f)}</em><small>${perDay(f / T.days)} al giorno</small></button>`; }).join('')}</div>
        <div class="ins-sum"><div><span>Premio</span><b>${formatMoney(q.full)}</b></div>${q.off ? `<div><span>Sconto residenti</span><b>−${formatMoney(q.off)}</b></div>` : ''}${q.rest ? `<div><span>Residuo della polizza in corso</span><b>−${formatMoney(q.rest)}</b></div>` : ''}${tag ? `<div><span>Immatricolazione e targa</span><b>${formatMoney(tag)}</b></div>` : ''}<div class="tot"><span>Valida da oggi fino al ${g.docDate(q.to)}</span><b>${formatMoney(sum)}</b></div></div>
        ${D.payToggleHtml()}
        <div class="chips"><button class="btn-solid" data-act="sign">Firma e paga ${formatMoney(sum)}</button><button class="btn-ghost" data-act="back">Altri veicoli</button></div>`,
      onClose: this.closeDesk(d),
      handlers: {
        plan: (x) => again({ plan: x.id }),
        term: (x) => again({ term: Number(x.i) }),
        pay: (x) => { D.payMethod = x.m; this.offer(d, m); },
        back: () => this.desk(d, 'Certo: di quale veicolo parliamo?'),
        sign: () => {
          if (sum && !g.state.payWith(sum, D.payMethod)) { audio.error(); this.offer(d, m, D.payMethod === 'card' ? 'Il saldo del conto non basta.' : 'I contanti non bastano: prova con la carta.'); return; }
          if (sum) audio.cash();
          this.working = true;
          D.close();
          this.issue(d, m, s.plan, s.term, q).finally(() => { this.working = false; });
        },
      },
    });
  }

  /** Firma, stampa e consegna del certificato. */
  async issue(d, m, plan, term, q) {
    const g = this.game;
    g.openUi('civic');
    const fresh = g.plates.make(m.uid);
    this.sign(m, plan, term, q);
    g.toast('Una firma qui… e una qui. Stampo il certificato.', 2600);
    audio.paper();
    if (!await this.typing(d, 8)) return;
    if (fresh && !await this.stampPlate()) return;
    audio.burst({ dur: 1.4, gain: 0.045, type: 'bandpass', freq: 900, freqEnd: 1300, q: 1.6, attack: 0.1 });
    await this.delay(1.5);
    if (g.disposed) return;
    d.staff.act('give', 2);
    audio.paper();
    await this.delay(1.1);
    if (g.disposed) return;
    g.closeUi('civic');
    g.state.changeHappiness(1, 'Veicolo assicurato');
    g.autosaver.saveNow();
    this.working = false;
    const car = !['scooter', 'moto', 'quad'].includes(m.kind);
    this.desk(d, fresh ? (car ? 'Ecco il certificato e la targa. In auto prema [O] e li riponga nel cruscotto; la targa gliela monta l\'officina.' : 'Ecco il certificato e la targa: li tenga con sé. La targa gliela monta l\'officina.')
      : car ? 'Ecco il certificato. In auto prema [O] e lo riponga nel cruscotto: lo mostrerà agli agenti.' : 'Ecco il certificato. Lo tenga con sé: ai controlli lo mostrerà agli agenti.', { policy: true, plate: fresh ? m : null });
  }

  /* ---------- Vano nel cruscotto [O] ---------- */
  get busy() { return !!this.act || this.mode === 'read' || !!this.car; }

  /** Dove sta la targa sciolta di quest'auto ('bag' | 'glove'), altrimenti null. */
  tagOf(v) { const w = v.owner === 'player' && !v.rental ? this.game.plates.where(v.uid) : 'on'; return w === 'bag' || w === 'glove' ? w : null; }

  /** Tasto O alla guida: riponi quello che hai con te (certificato, targa), oppure prendilo dal cruscotto e guardalo. */
  pressO() {
    const g = this.game, v = g.driving;
    if (this.mode === 'ask') { this.command('show'); return; }
    if (this.mode === 'read') { this.command('put'); return; }
    if (this.busy || !v || !g.player) return;
    if (v.owner === 'race' || v.owner === 'exam') return;
    if (v.spec.ride) { g.toast(insurable(v.kind) ? 'Su due ruote non c\'è il cruscotto: certificato e targa restano con te, nell\'inventario.' : 'Qui non c\'è un cruscotto da aprire.', 2800); return; }
    if (Math.abs(v.speed) > SLOW) { g.toast('Fermati prima di aprire il cruscotto.', 2000); return; }
    if (g.meal.active) { g.toast('Hai le mani occupate: finisci prima di mangiare.', 2000); return; }
    if (g.openUis.size && ![...g.openUis].every((k) => k === 'tab' || k === 'phone')) return;
    g.closeTabMenu();
    const p = this.policy(v.uid), tag = this.tagOf(v);
    if (v.rental || p) { this.last = v.uid; setPaper('policy', this.paperOf(v)); }
    if (tag) g.plates.show(v.uid);
    const bag = [], inside = [];
    if (v.rental || p) (v.rental || p.where === 'glove' ? inside : bag).push('policy');
    if (tag) (tag === 'glove' ? inside : bag).push('plate');
    if (!v.glovebox) this.plain(v, bag, inside); // auto da un file glTF: niente vano in 3D
    else if (bag.length) this.stash(v, bag);
    else if (inside.length) this.openAndRead(v, inside[0]);
    else this.emptyLook(v);
  }

  /** Certificato o targa di v passano nel cruscotto ('glove') o con te ('bag'). */
  place(v, doc, to) {
    if (doc === 'plate') { this.game.plates.put(v.uid, to); return; }
    const p = this.policy(v.uid);
    if (p) { p.where = to; this.syncItem(); }
  }

  /** Avviso dopo aver riposto qualcosa nel cruscotto. */
  stowedText(docs) { return docs.length > 1 ? 'Certificato e targa riposti nel cruscotto: premi [O] per riprenderli.' : docs[0] === 'plate' ? 'Targa riposta nel cruscotto: premi [O] per riprenderla.' : 'Certificato riposto nel cruscotto: premi [O] per riprenderlo.'; }

  /** Senza il vano in 3D: stessa cosa con una finestra. */
  plain(v, bag, inside) {
    const g = this.game;
    audio.drawer(true);
    if (bag.length) { for (const k of bag) this.place(v, k, 'glove'); g.toast(this.stowedText(bag), 2800); return; }
    if (!inside.length) { g.toast(this.emptyText(v), 3600); return; }
    const tag = inside.includes('plate'), paper = inside.includes('policy');
    g.dialogs.show({
      title: '🛡️ Nel cruscotto', subtitle: esc(v.name),
      body: `${paper ? `<div class="queue-doc">${paperHtml('policy')}</div>` : ''}${tag ? `<div class="plate-tray">${g.plates.image(v.model, v.uid)}</div>` : ''}<div class="chips">${paper && !v.rental ? '<button class="btn-ghost" data-act="policy">Prendi il certificato</button>' : ''}${tag ? '<button class="btn-ghost" data-act="plate">Prendi la targa</button>' : ''}</div>`,
      onClose: () => audio.drawer(false),
      handlers: { policy: () => { this.place(v, 'policy', 'bag'); g.dialogs.close(); }, plate: () => { this.place(v, 'plate', 'bag'); g.dialogs.close(); } },
    });
  }

  emptyText(v) {
    return v.owner === 'player' ? 'Nel cruscotto non c\'è nessun certificato: questo veicolo non è assicurato. Vai all\'Agenzia Assicurativa del Centro Civico.' : 'Nel cruscotto c\'è solo il libretto: il certificato non è qui.';
  }

  /* Tappe del gesto: [durata, fn(0-1), all'inizio, alla fine] */
  play(steps) { return new Promise((ok) => { this.act = { steps, i: 0, t: 0, ok }; if (steps[0][2]) steps[0][2](); }); }

  advance(dt) {
    const a = this.act;
    if (!a) return;
    a.t += dt;
    while (this.act === a) {
      const [d, fn, , end] = a.steps[a.i], k = d > 0 ? Math.min(1, a.t / d) : 1;
      if (fn) fn(k);
      if (k < 1) return;
      if (end) end();
      a.t -= d;
      if (++a.i >= a.steps.length) { this.act = null; a.ok(true); return; }
      if (a.steps[a.i][2]) a.steps[a.i][2]();
    }
  }

  /** Cosa tieni nella destra durante il gesto ('policy', 'plate', null) e se lo stai leggendo. */
  inHand(kind, read = false) {
    const pl = this.game.player;
    pl.forcedHeld = kind;
    pl.setHeld(kind);
    pl.readPaper = !!kind && read;
  }

  begin(v, look = 'glove') {
    const g = this.game;
    this.car = v;
    if (g.player.phone) g.closeTabMenu();
    g.openUi('glove');
    v.setCabinReveal(1);
    this.inHand(null);
    this.tilt = 0; // targa in mano: 0 = da leggere, 1 = di coltello, lontana dal cruscotto
    if (v.glovebox) {
      this.look = look;
      this.eye = null;
      this._cam.fov = 62;
      g.cameraOverride = this._cam;
      v.glovebox.setPaper(!!v.rental || !!(this.policy(v.uid) && this.policy(v.uid).where === 'glove'));
      v.glovebox.setPlate(this.tagOf(v) === 'glove');
    }
  }

  end() {
    const g = this.game, pl = g.player, v = this.car;
    if (!v) return;
    this.car = null;
    this.look = null;
    this.mode = null;
    this.bar(null);
    if (v.glovebox) v.glovebox.rest();
    pl.readPaper = false;
    pl.offer = pl.offerX = 0;
    pl.forcedHeld = undefined;
    pl.updateHeld(g.state.equipped);
    if (g.cameraOverride === this._cam) g.cameraOverride = null;
    if (g.openUis.has('glove')) g.closeUi('glove');
  }

  /** Sceso dall'auto, arrestato, svenuto: tutto torna com'era. */
  abort() {
    const a = this.act;
    this.act = null;
    if (this.asking) this.answer(null);
    this.end();
    if (a) a.ok(false);
  }

  /** Mano dal volante (null) o da una presa all'altra. */
  hand(v, a, b, w) { v.glovebox.hand = { a, b, w: sm(w) }; }

  reach(v) { const G = v.glovebox; return [0.6, (k) => { G.lean.k = sm(k); this.hand(v, null, G.latchGrip, k * 1.15); }]; }
  open(v) { const G = v.glovebox; return [0.38, (k) => { this.hand(v, G.latchGrip, null, 0); G.setOpen(k); this.tilt = 1 - sm(k); }, () => audio.drawer(true)]; }
  into(v) { const G = v.glovebox; return [0.3, (k) => this.hand(v, G.latchGrip, G.inGrip, k)]; }
  out(v) { const G = v.glovebox; return [0.28, (k) => this.hand(v, G.inGrip, G.latchGrip, k)]; }
  shut(v) { const G = v.glovebox; return [0.32, (k) => { this.hand(v, G.latchGrip, null, 0); G.setOpen(1 - k); this.tilt = sm(k); }, null, () => audio.drawer(false)]; }
  back(v) { const G = v.glovebox; return [0.55, (k) => { G.lean.k = sm(1 - k); this.hand(v, null, G.latchGrip, 1 - k); }, null, () => { G.hand = null; }]; }

  /** Rumore di quello che si prende in mano: carta o lamiera. */
  rustle(doc) { if (doc === 'plate') audio.itemUp(); else audio.paper(); }
  /** Dentro (on) o fuori dal vano. */
  inside(v, doc, on) { if (doc === 'plate') v.glovebox.setPlate(on); else v.glovebox.setPaper(on); }

  /** Prende il certificato (o la targa) dal vano: alla fine è nella mano destra, davanti agli occhi. */
  take(v, doc = 'policy') {
    const G = v.glovebox;
    return this.play([this.reach(v), this.open(v), this.into(v),
      [0.14, null, null, () => { this.inside(v, doc, false); this.inHand(doc); this.tilt = 0; this.rustle(doc); }], this.out(v), this.shut(v),
      [0.55, (k) => { G.lean.k = this.tilt = sm(1 - k); }, () => { G.hand = null; this.inHand(doc, true); this.look = 'paper'; }]]);
  }

  /** Mette nel vano quello che hai in mano; più cose: una dopo l'altra, con lo sportello aperto. */
  put(v, docs = ['policy']) {
    const G = v.glovebox, drop = (k) => [0.14, null, null, () => { this.inside(v, k, true); this.inHand(null); this.rustle(k); }];
    const steps = [[0.6, (k) => { G.lean.k = sm(k); this.tilt = sm(k * 1.8); this.hand(v, G.latchGrip, null, 0); }, () => { this.inHand(docs[0]); this.look = 'glove'; }], this.open(v), this.into(v), drop(docs[0])];
    for (const k of docs.slice(1)) steps.push(this.out(v), [0.3, null, () => { this.inHand(k); this.rustle(k); }], this.into(v), drop(k));
    return this.play([...steps, this.out(v), this.shut(v), this.back(v)]);
  }

  async openAndRead(v, doc = 'policy') {
    this.begin(v);
    if (!await this.take(v, doc) || this.car !== v) return;
    this.reading(v, doc);
  }

  /** In mano, davanti agli occhi: la barra dice che cos'è e che cosa puoi farne. */
  reading(v, doc) {
    const p = this.policy(v.uid), late = p && !v.rental && this.game.day > p.to;
    this.mode = 'read';
    this.doc = doc;
    if (doc === 'plate') {
      this.bar('Targa da montare: porta il veicolo in officina e chiedi al meccanico.', [['put', 'O', 'Riponila nel cruscotto'], ['keep', 'E', 'Tienila con te']]);
      return;
    }
    this.bar(late ? `Il certificato è scaduto il ${this.game.docDate(p.to)}: rinnovalo in agenzia.` : v.rental ? 'Assicurazione inclusa nel noleggio.' : `Valido fino al ${this.game.docDate(p.to)}.`,
      [['put', 'O', 'Riponilo nel cruscotto'], v.rental ? null : ['keep', 'E', 'Tienilo con te'], this.tagOf(v) === 'glove' ? ['plate', 'P', 'Prendi la targa'] : null]);
  }

  /** Quello che hai con te (certificato, targa) finisce nel cruscotto. */
  async stash(v, docs) {
    this.begin(v, 'paper');
    this.doc = docs[0];
    this.inHand(docs[0], true);
    this.rustle(docs[0]);
    if (!await this.play([[0.9, null]]) || !await this.put(v, docs)) return;
    for (const k of docs) this.place(v, k, 'glove');
    this.end();
    this.game.toast(this.stowedText(docs), 2800);
  }

  /** Vano aperto e richiuso: dentro non c'è il certificato. Ritorna false se interrotto. */
  async emptyLook(v, keep = false) {
    this.begin(v);
    const G = v.glovebox, ok = await this.play([this.reach(v), this.open(v), this.into(v), [0.7, null, () => audio.itemUp()], this.out(v), this.shut(v), this.back(v)]);
    if (!ok) return false;
    if (!keep) { this.end(); this.game.toast(this.emptyText(v), 4200); }
    return !!G;
  }

  /** Comando della barra (tasto, clic o tocco). */
  command(cmd) {
    if (this.act) return;
    if (this.mode === 'read') {
      const v = this.car, doc = this.doc;
      this.mode = null;
      this.bar(null);
      if (cmd === 'keep' && (doc === 'plate' || this.policy(v.uid))) {
        this.place(v, doc, 'bag');
        audio.itemUp();
        this.end();
        this.game.toast(doc === 'plate' ? 'Targa con te: la trovi nell\'inventario.' : 'Certificato con te: lo trovi nell\'inventario.', 2200);
        return;
      }
      this.put(v, [doc]).then(async (ok) => {
        if (!ok) return;
        if (cmd !== 'plate') { this.end(); return; }
        if (await this.take(v, 'plate') && this.car === v) this.reading(v, 'plate');
      });
    } else if (this.mode === 'ask') {
      const a = this.asking;
      if (cmd === 'none' || (a.say && cmd === 'yes')) { audio.click(); this.answer(cmd); return; }
      if (a.say) return;
      if (cmd === 'bag' && !a.inBag) return;
      if (cmd === 'show' && !a.car) return;
      this.mode = null;
      this.bar(null);
      this.hand2cop(a, cmd === 'bag');
    }
  }

  onKey(e) {
    if (!this.mode || e.repeat || isTypingTarget(e.target)) return;
    const map = this.mode === 'read' ? { KeyO: 'put', Escape: 'put', KeyE: 'keep', KeyP: 'plate' } : { KeyO: 'show', KeyE: this.asking && this.asking.say ? 'yes' : 'bag', KeyN: 'none' }, cmd = map[e.code];
    if (!cmd || !this.el.querySelector(`[data-gv="${cmd}"]`)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    this.command(cmd);
  }

  /**
   * Barra in basso: testo e comandi [comando, tasto, etichetta]. Un elenco di frasi è una battuta dell'agente: ogni frase sta
   * nel suo elemento, così si traduce intera; [a, b] diventa «a, b.».
   */
  bar(text, acts = []) {
    this.el.classList.toggle('hidden', !text);
    if (!text) return;
    if (acts.length) hideToast(); // l'avviso di prima non copre la richiesta
    const span = (t) => `<span>${esc(t)}</span>`, html = Array.isArray(text) ? `👮 «${text.map((t) => (Array.isArray(t) ? `${t.map(span).join(', ')}.` : span(t))).join(' ')}»` : esc(text);
    this.el.innerHTML = `<p>${html}</p><div>${acts.filter(Boolean).map(([cmd, key, label]) => `<button data-gv="${cmd}"><kbd class="kb-only">${key}</kbd><span>${esc(label)}</span></button>`).join('')}</div>`;
  }

  /* ---------- Controllo su strada (roadcheck.js) ---------- */
  /**
   * L'agente chiede una tessera del portafoglio (type 'id' o 'license'): 'shown' (l'ha letta), 'none' (non ce l'hai o non la
   * mostri) oppure null se te ne vai.
   */
  askCard(v, cop, type, text, has) {
    this.asking = { v, cop, card: type, inBag: has, ok: null };
    this.mode = 'ask';
    audio.voice(cop.female, 3);
    this.bar(text, [has ? ['bag', 'E', type === 'id' ? 'Dai la carta d\'identità' : 'Dai la patente'] : null, ['none', 'N', 'Non ce l\'ho']]);
    return new Promise((ok) => { this.asking.ok = ok; });
  }

  /** L'agente dice qualcosa e aspetta una risposta: ritorna il comando scelto ('yes' [E] o 'none' [N]), null se te ne vai. */
  tell(v, cop, text, acts) {
    this.asking = { v, cop, say: true, ok: null };
    this.mode = 'ask';
    audio.voice(cop.female, 4);
    this.bar(text, acts);
    return new Promise((ok) => { this.asking.ok = ok; });
  }

  /** L'agente chiede il certificato: 'shown' (l'ha letto), 'none' (non ce l'hai) oppure null se te ne vai. */
  ask(v, cop) {
    const p = this.policy(v.uid), car = !v.spec.ride, inGlove = car && (!!v.rental || (!!p && p.where === 'glove')), inBag = (!!p && p.where === 'bag') || (!!v.rental && !car);
    if (p || v.rental) { this.last = v.uid; setPaper('policy', this.paperOf(v)); }
    this.asking = { v, cop, car, inGlove, inBag, ok: null };
    this.mode = 'ask';
    audio.voice(cop.female, 3);
    this.bar('👮 «E il certificato di assicurazione, per favore.»', [car ? ['show', 'O', inGlove ? 'Prendilo dal cruscotto' : 'Cerca nel cruscotto'] : null, inBag ? ['bag', 'E', 'Mostralo: ce l\'hai con te'] : null, ['none', 'N', 'Non ce l\'ho']]);
    return new Promise((ok) => { this.asking.ok = ok; });
  }

  answer(r) {
    const a = this.asking;
    this.asking = null;
    if (this.mode === 'ask') { this.mode = null; this.bar(null); }
    if (a && a.held) { releaseHeld(a.held, a.cop.anim); a.held = null; }
    if (a) { a.cop.act = null; a.cop.read = false; if (a.ok) a.ok(r); }
  }

  /** Dal cruscotto (o dalla tasca, o dal portafoglio) alla mano dell'agente, che legge e restituisce. */
  async hand2cop(a, bag) {
    const g = this.game, pl = g.player, v = a.v, G = v.glovebox, doc = a.card ? `card:${a.card}` : 'policy';
    if (!bag && !a.inGlove) {
      if (G && !await this.emptyLook(v, true)) return;
      this.end();
      if (this.asking === a) { g.toast('Il certificato non è nel cruscotto.', 2200); if (a.inBag) this.ask2(a); else this.answer('none'); }
      return;
    }
    this.begin(v, bag ? 'paper' : 'glove');
    if (bag || !G) { this.inHand(doc, true); audio.paper(); if (!await this.play([[0.8, null]])) return; } else if (!await this.take(v)) return;
    // Lo porge dal finestrino dalla parte dell'agente
    v.mesh.updateMatrixWorld(true);
    const side = v.mesh.worldToLocal(_t.copy(a.cop.mesh.position)).x < 0 ? -1 : 1, L = G ? G.lean : null, rest = L ? { ...L } : null;
    if (L) Object.assign(L, side < 0 ? { x: 0.08, y: 0.16, z: 0.32, hx: -0.05, hy: -0.7 } : { x: 0.1, y: 0.66, z: -0.12, hx: -0.05, hy: 0.45 });
    pl.offerX = side < 0 ? -0.4 : 0.3;
    this.look = G ? 'officer' : null;
    const give = [0.6, (k) => { pl.offer = k; if (L) L.k = sm(k); }];
    if (!await this.play([give, [0.25, null, () => { a.cop.act = 'give'; }, () => { this.inHand(null); a.held = holdItem(a.cop.mesh, a.cop.anim, doc, false, true); a.cop.act = 'auto'; a.cop.upright = a.cop.lean; a.cop.lean = 0; a.cop.read = true; audio.paper(); }],
      [0.5, (k) => { pl.offer = 1 - k; if (L) L.k = sm(1 - k); }], [1.9, null], [0.6, (k) => { pl.offer = k; if (L) L.k = sm(k); }, () => { a.cop.act = 'give'; a.cop.read = false; a.cop.lean = a.cop.upright; }],
      [0.25, null, null, () => { releaseHeld(a.held, a.cop.anim); a.held = null; a.cop.act = null; this.inHand(doc, true); audio.paper(); }], [0.45, (k) => { pl.offer = 1 - k; if (L) L.k = sm(1 - k); }]])) { if (L) Object.assign(L, rest); return; }
    if (L) Object.assign(L, rest);
    pl.offer = pl.offerX = 0;
    if (G && !bag && !await this.put(v)) return;
    this.end();
    this.answer('shown');
  }

  /** L'hai cercato nel cruscotto, ma ce l'hai con te: resta la seconda possibilità. */
  ask2(a) {
    this.mode = 'ask';
    this.bar('👮 «Con calma: lo cerchi pure.»', [['bag', 'E', 'Mostralo: ce l\'hai con te'], ['none', 'N', 'Non ce l\'ho']]);
  }

  /**
   * Mezzo senza polizza valida fermato a un controllo: multa leggera finché hai ancora giorni per assicurarlo, poi quella
   * intera con l'Aura. Ritorna { fine, until: giorno entro cui metterti in regola, full, next } (la multa la incassa il verbale).
   */
  uninsured(v) {
    const g = this.game, st = g.state, I = this.data, gr = I.grace[v.uid];
    if (gr === undefined || g.day <= gr) {
      if (gr === undefined) I.grace[v.uid] = g.day + GRACE_DAYS;
      return { fine: PENALTIES.noPaperFine, until: I.grace[v.uid], full: false, next: NO_INSURANCE_FINE };
    }
    I.grace[v.uid] = g.day + 1;
    st.changeAura(-PENALTIES.noInsuranceAura, 'Guida senza assicurazione', true);
    st.changeHappiness(-4, 'Multa: veicolo senza assicurazione');
    this.log(v.name, `Multa: circolava senza assicurazione (${formatMoney(NO_INSURANCE_FINE)})`);
    return { fine: NO_INSURANCE_FINE, until: I.grace[v.uid], full: true, next: NO_INSURANCE_FINE };
  }

  /* ---------- Inquadratura dagli occhi del guidatore ---------- */
  frame(dt, camera) {
    const g = this.game, v = this.car, pl = g.player;
    if (!v || !v.cabin || !v.glovebox) return;
    v.mesh.updateMatrixWorld(true);
    pl.mesh.updateMatrixWorld(true);
    pl.mesh.userData.head.getWorldPosition(_h);
    v.cabin.worldToLocal(_h);
    let k = 1 - Math.exp(-6 * dt);
    if (!this.eye) { this.eye = v.fitDriver(pl.mesh).eye.clone().sub(_h); k = 1; }
    camera.position.copy(v.cabin.localToWorld(_e.copy(_h).add(this.eye)));
    const L = this.look, cop = this.asking && this.asking.cop;
    const tag = L === 'paper' && this.doc === 'plate' && pl.heldKind === 'plate';
    if (L === 'paper' && pl.heldMesh) { (tag ? pl.heldMesh.children[0] : pl.heldMesh).getWorldPosition(_t); _t.y += 0.02; }
    else if (L === 'officer' && cop) { cop.mesh.userData.head.getWorldPosition(_t); _t.y = Math.min(_t.y - 0.1, camera.position.y + 0.04) - 0.05; }
    else v.glovebox.center(_t);
    this.at.lerp(_t, k);
    camera.lookAt(this.at);
    // La targa è larga mezzo metro: il campo si allarga sugli schermi stretti, così si legge tutta
    if (pl.heldKind === 'plate' && pl.heldMesh) tiltPlate(pl.heldMesh, this.tilt);
    const wide = tag ? THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(0.84 / camera.aspect)), 46, 78) : L === 'paper' ? 38 : 62;
    this._cam.fov += (wide - this._cam.fov) * k;
  }
}
