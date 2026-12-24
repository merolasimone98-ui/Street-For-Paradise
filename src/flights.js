// Voli di linea dall'aeroporto della città: biglietteria (tutte le città, economy e business, rimborsi), check-in al
// banco o al totem con il controllo dei documenti, controlli di sicurezza (gli oggetti vietati restano in custodia
// all'agente e si riprendono al ritorno), uscita d'imbarco, salita a bordo dal pontile, volo (flightscene.js) e arrivo
// nell'aeroporto dell'altra città. Binocoli della terrazza, annunci in sala, app «Voli» del telefono.
// L'aerostazione è in airport.js, l'orario in airportdata.js, gli aerei in pista in airfield.js.
import * as THREE from 'three';
import { FlightScene } from './flightscene.js';
import { GATE_X, SEC, Y1, Y2 } from './airport.js';
import {
  AIRLINES, BOARD_FROM, BOARD_TO, FLIGHT_SLOT, STAY, airportCode, airportName, arrival, departure, flightRoute, gateWord, needsPassport, nextSlot, slotAt,
} from './airportdata.js';
import { CITIES, formatMoney } from './birthdata.js';
import { ITEMS, itemInfo } from './items.js';
import { absNow, cityName, classLabel, fmtDur, speak } from './journey.js';
import { clockOf } from './railway.js';
import { paperHtml, setPaper } from './papers.js';
import { gameDate } from './calendar.js';
import { multiplayer } from './multiplayer.js';
import { audio } from './audio.js';
import { fadeTo, toast } from './ui.js';
import { tr } from './i18n.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const dmy = (d) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;

/** Oggetti che non passano i controlli: l'agente li tiene in custodia. Le sostanze illegali si sequestrano. */
const FORBIDDEN = new Set(['coltello', 'mazza', 'pistola', 'cacciavite', 'motosega', 'tanica']);
const isDrug = (id) => !!ITEMS[id] && ITEMS[id].cat === 'illegali';
const REFUND = 0.8; // rimborso allo sportello
const BRIDGE_Z = 32.8; // punto del pontile (z locale) davanti al portello dell'aereo

export class FlightService {
  constructor(game) {
    this.game = game;
    this.A = (game.world && game.world.airport) || null;
    this.cityId = game.city.id;
    this.scene = null; // FlightScene in corso
    this.trip = null; // viaggio in corso (dalla salita a bordo all'arrivo)
    this.closeup = false; // occhio al finestrino: la testa del giocatore non si disegna
    this.scope = null; // binocolo in uso
    this.lastMin = null;
    this.beepT = 0;
    this.inside = false;
    this.passed = false;
    this._l = new THREE.Vector3();
    this.syncItem();
    const A = this.A;
    if (!A) return;
    A.now = () => absNow(game);
    A.gateOpen = (i) => this.gateOpen(i);
    const S = A.S, flight = () => this.here();
    for (const c of A.ticketAt) S.spot(c.x, 0, c.z, 1.7, 'parlare con la biglietteria (voli, prezzi e rimborsi)', () => { c.staff.act('type', 2.4); this.office(); });
    S.spot(A.info.x, 0, A.info.z, A.info.r, 'chiedere al banco informazioni', () => this.infoDesk(), { bias: 0.6 });
    const label = (how) => () => { const f = flight(); return !f ? how : f.checked ? 'rivedere la carta d\'imbarco' : `fare il check-in · volo ${f.number}`; };
    for (const c of A.checkinAt) S.spot(c.x, 0, c.z, 1.7, label('parlare con il banco del check-in'), () => { if (c.staff) c.staff.act('type', 2.4); this.checkin(); });
    for (const k of A.kiosks) S.spot(k.x, 0, k.z, 1.1, label('usare il totem del check-in'), () => this.checkin());
    S.spot(SEC.x0 + 2.4, Y1, -0.75, 2.1, () => this.guardLabel(), () => this.guard());
    A.gateAt.forEach((d) => S.spot(d.x + 4.35, Y1, d.z, 1.9, `chiedere al banco dell'uscita ${d.i + 1}`, () => this.gateDesk(d)));
    A.scopes.forEach((p, i) => S.spot(p.x, Y2, p.z, 1.1, 'guardare la pista col binocolo', () => this.openScope(i)));
  }

  get homeId() {
    const g = this.game;
    return g.homeCity ? g.homeCity.id : g.character.cityId;
  }

  /** Il tuo volo in partenza da questa città (o null). */
  here() {
    const f = this.game.state.flight;
    return f && f.from === this.cityId ? f : null;
  }

  left(f) { return f.dep - absNow(this.game); }

  depDate(f) {
    const g = this.game, days = Math.floor(f.dep / 1440) + 1 - (g.railDay ? g.railDay() : g.day);
    return dmy(gameDate(g.character, g.day + days));
  }

  /* ---------- Biglietto e carta d'imbarco ---------- */
  /** Oggetto nell'inventario, dati stampati e volo sul tabellone seguono state.flight. */
  syncItem() {
    const g = this.game, st = g.state, f = st.flight;
    for (const [id, on] of [['biglietto_aereo', !!f && !f.checked], ['carta_imbarco', !!f && f.checked]]) {
      const n = st.count(id);
      if (on && !n) st.addItem(id, 1);
      else if (!on && n) st.removeItem(id, n);
    }
    if (st.equipped && !st.has(st.equipped)) { st.equipped = null; g.player.updateHeld(null); }
    if (this.A) { this.A.override = f && f.from === this.cityId ? { slot: f.slot, to: f.to } : null; }
    this.print();
  }

  print() {
    const g = this.game, f = g.state.flight;
    if (!f) setPaper('boarding', null);
    else {
      const al = AIRLINES.find((a) => a.code === f.airline) || AIRLINES[0], c = g.character;
      setPaper('boarding', {
        key: [f.slot, f.to, f.checked ? 1 : 0, f.dep, f.cls, c.name, c.surname].join('|'), al, checked: !!f.checked, slot: f.slot,
        name: `${c.name} ${c.surname}`.toLocaleUpperCase(), from: cityName(f.from), to: cityName(f.to), fromCode: airportCode(f.from), toCode: airportCode(f.to),
        number: f.number, gate: String(f.gate), date: this.depDate(f), time: clockOf(f.dep), board: clockOf(f.dep - BOARD_FROM), seat: f.seat || '', cls: classLabel(f.cls, 'air'),
        price: formatMoney(f.price), dur: fmtDur(flightRoute(f.from, f.to).flight),
      });
    }
    if (g.player.heldKind === 'boarding') { g.player.setHeld(null); g.player.updateHeld(g.state.equipped); }
  }

  assign(f, slot) {
    const d = departure(f.from, slot, { slot, to: f.to });
    Object.assign(f, { slot, number: d.number, gate: d.gate, airline: d.airline.code, dep: d.at });
  }

  buy(to, cls, method) {
    const g = this.game, st = g.state;
    if (st.flight) return { ok: false, msg: 'Hai già un biglietto aereo: chiedi il rimborso prima di comprarne un altro.' };
    const price = flightRoute(this.cityId, to).price[cls];
    if (!st.payWith(price, method)) return { ok: false, msg: method === 'card' ? 'Saldo del conto insufficiente.' : 'Non hai abbastanza contanti.' };
    const now = absNow(g), f = { from: this.cityId, to, cls, price, bought: Math.round(now), checked: false, seat: null };
    // Un volo in orario che va già lì, altrimenti la prima partenza utile
    let slot = nextSlot(now);
    for (let s = slot; s < slot + 3; s++) if (departure(this.cityId, s).to === to) { slot = s; break; }
    this.assign(f, slot);
    st.flight = f;
    st.stats.tickets = (st.stats.tickets || 0) + 1;
    this.warned = null;
    this.syncItem();
    audio.cash();
    audio.ticketPunch();
    return { ok: true, f };
  }

  refund(share = REFUND) {
    const st = this.game.state, f = st.flight;
    if (!f) return 0;
    const back = Math.round(f.price * share);
    st.cash += back;
    st.flight = null;
    this.syncItem();
    audio.cash();
    return back;
  }

  /** Documento che serve per il volo: { kind, ok, why }. */
  papers(f) {
    const st = this.game.state, day = this.game.day, kind = needsPassport(f.from, f.to) ? 'passport' : 'id';
    if (st.docValid(kind, day)) return { kind, ok: true, why: '' };
    if (kind === 'passport') return { kind, ok: false, why: st.docs.passport ? 'Il tuo passaporto è scaduto: rinnovalo in Comune, poi torna al check-in.' : `Per ${tr(cityName(f.to))} serve il passaporto: lo rilascia il Comune. Il biglietto passa gratis al volo successivo finché non sei pronto.` };
    return { kind, ok: false, why: 'La tua carta d\'identità è scaduta: rinnovala in Comune, poi torna al check-in.' };
  }

  /* ---------- Finestre ---------- */
  ticketHtml(f, { refund = false } = {}) {
    const r = flightRoute(f.from, f.to), al = AIRLINES.find((a) => a.code === f.airline) || AIRLINES[0], here = f.from === this.cityId;
    return `<div class="rail-ticket air" style="border-left-color:${al.main}">
      <div class="rt-head"><span class="rt-logo" data-notr style="color:${al.main}">✈ ${esc(al.name)}</span><span class="rt-cls">${classLabel(f.cls, 'air')}</span></div>
      <div class="rt-route"><div><small>Da</small><b data-notr>${esc(tr(cityName(f.from)))} (${airportCode(f.from)})</b></div><i>→</i><div><small>Per</small><b data-notr>${esc(tr(cityName(f.to)))} (${airportCode(f.to)})</b></div></div>
      <div class="rt-grid">
        <span><small>Volo</small><b data-notr>${f.number}</b></span>
        <span><small>Partenza</small><b data-notr>${clockOf(f.dep)}</b></span>
        <span><small>Imbarco dalle</small><b data-notr>${clockOf(f.dep - BOARD_FROM)}</b></span>
        <span><small>${gateWord()}</small><b data-notr>${f.gate}</b></span>
        <span><small>Posto</small><b data-notr>${f.seat || '—'}</b></span>
        <span><small>Durata</small><b data-notr>${fmtDur(r.flight)}</b></span>
      </div>
      <p class="rt-note">${f.checked ? 'Check-in fatto: passa ai controlli di sicurezza al primo piano.' : 'Prossimo passo: check-in al piano terra, con un documento valido.'}</p>
      ${here ? '' : `<p class="rt-warn">Valido solo in partenza da ${esc(airportName(f.from))}.</p>`}
      ${refund ? `<button class="btn-ghost small" data-act="refund">Rimborso (80%) · ${formatMoney(Math.round(f.price * REFUND))}</button>` : ''}
    </div>`;
  }

  departuresHtml(n = 6) {
    const now = absNow(this.game), mine = this.here(), out = [];
    for (let s = slotAt(now); out.length < n; s++) {
      const d = departure(this.cityId, s, this.A && this.A.override), left = d.at - now;
      if (left < -2) continue;
      const st = left <= 0 ? 'Partito' : left <= BOARD_TO ? 'Uscita chiusa' : left <= BOARD_FROM ? 'Imbarco' : 'In orario', on = left <= BOARD_FROM && left > BOARD_TO;
      out.push(`<div class="rail-dep ${mine && mine.slot === s ? 'mine' : ''} ${left <= BOARD_TO ? 'gone' : on ? 'boarding' : ''}"><b data-notr>${clockOf(d.at)}</b><span class="rd-train" data-notr>${d.number}</span><span class="rd-dest" data-notr>${esc(tr(cityName(d.to)))}</span><span class="rd-track" data-notr>${d.gate}</span><em>${st}</em></div>`);
    }
    return out.join('');
  }

  office() {
    const g = this.game, d = g.dialogs, st = g.state;
    const render = (msg = '', why = '') => {
      const f = st.flight, dis = f ? 'disabled' : '';
      const rows = CITIES.filter((c) => c.id !== this.cityId && c.id !== 'vaticano').map((c) => ({ c, r: flightRoute(this.cityId, c.id) })).sort((a, b) => a.r.km - b.r.km).map(({ c, r }) => `<div class="shop-row rail-row">
          <div class="shop-icon">✈️</div>
          <div class="shop-info"><b>${esc(c.city)}${c.id === this.homeId ? ' 🏠' : ''}</b><span>${esc(c.country)} · ${r.km} km</span><span class="rr-time">Volo diretto di ${fmtDur(r.flight)}</span>${r.passport ? '<span class="fl-pass">🛂 Serve il passaporto</span>' : ''}</div>
          <div class="sf-btns">
            <button class="btn-solid small" data-act="buy" data-to="${c.id}" data-cls="2" ${dis}>Economy · ${formatMoney(r.price[2])}</button>
            <button class="btn-ghost small" data-act="buy" data-to="${c.id}" data-cls="1" ${dis}>Business · ${formatMoney(r.price[1])}</button>
          </div>
        </div>`).join('');
      d.show({
        title: '✈️ Biglietteria aerea', subtitle: `${esc(airportName(this.cityId))} · ore ${g.clockText()} · un volo ogni ${FLIGHT_SLOT} minuti`, wide: true,
        body: `${msg ? `<p class="dlg-msg"><span>${esc(msg)}</span>${why ? ` <span>${esc(why)}</span>` : ''}</p>` : ''}
          ${f ? this.ticketHtml(f, { refund: true }) : ''}
          <div class="rail-board"><div class="rail-dep head"><b>Ora</b><span>Volo</span><span>Destinazione</span><span>${gateWord()}</span><em>Stato</em></div>${this.departuresHtml()}</div>
          ${g.guest ? '<p class="dlg-msg">Sei ospite nella città di un amico: il biglietto si paga con i tuoi soldi e partendo lasci la stanza. Se parte l\'host, la stanza lo segue nella nuova città.</p>' : ''}
          <p class="muted">Dopo l'acquisto fai il check-in al piano terra, passa i controlli al primo piano e sali a bordo dalla tua uscita: l'imbarco apre ${BOARD_FROM} minuti prima. Se perdi il volo, il biglietto vale per il successivo.</p>
          ${f ? '' : d.payToggleHtml()}
          <div class="shop-list">${rows}</div>`,
        handlers: {
          pay: (x) => { d.payMethod = x.m; render(); },
          buy: (x) => {
            const r = this.buy(x.to, Number(x.cls), d.payMethod);
            if (!r.ok) { audio.error(); render(r.msg); return; }
            const p = this.papers(r.f);
            render(`Biglietto per ${cityName(r.f.to)}: volo ${r.f.number} delle ${clockOf(r.f.dep)}.`, p.ok ? '' : p.why);
            g.toast(`🎫 Volo ${r.f.number} delle ${clockOf(r.f.dep)}: ora fai il check-in`, 3600);
          },
          refund: () => { const back = this.refund(); render(back ? `Biglietto rimborsato: ti restituiamo ${formatMoney(back)} in contanti.` : ''); },
        },
      });
    };
    render();
  }

  /** Banco o totem del check-in: controllo del documento e carta d'imbarco. */
  checkin() {
    const g = this.game, d = g.dialogs, f = this.here();
    if (!f) {
      audio.scanBeep(false);
      g.toast('Per il check-in serve un biglietto: la biglietteria è al piano terra, a destra dell\'ingresso.', 3800);
      return;
    }
    const doc = g.state.docs, render = () => {
      if (f.checked) {
        d.show({
          title: '🛄 Check-in completato', subtitle: `Volo ${f.number} · ${esc(cityName(f.to))}`, wide: true,
          body: `${paperHtml('boarding')}
            <ol class="fl-steps"><li>Sali al primo piano con le scale mobili o l'ascensore.</li><li>Passa i controlli di sicurezza con la carta d'imbarco.</li><li><span>Raggiungi l'uscita</span> <b data-notr>${f.gate}</b>: <span>l'imbarco apre alle</span> <b data-notr>${clockOf(f.dep - BOARD_FROM)}</b>.</li></ol>`,
          handlers: {},
        });
        return;
      }
      const p = this.papers(f), to = p.kind === 'passport' ? doc.passport : doc.id, exp = to ? dmy(gameDate(g.character, to.to)) : '';
      d.show({
        title: '🛄 Check-in', subtitle: `Volo ${f.number} · ${esc(cityName(f.to))} · ore ${clockOf(f.dep)}`, wide: true,
        body: `${paperHtml('boarding')}
          <div class="fl-doc"><div>${p.kind === 'passport' ? (doc.passport ? paperHtml('passport') : '<p class="doc-none">Nessun passaporto: lo rilascia il Comune.</p>') : g.wallet.docsHtml(['id'])}</div>
          <div><p class="${p.ok ? 'ok' : 'warn'}">${p.ok ? `Documento valido fino al ${exp}.` : esc(p.why)}</p>
          <p class="muted">Ti assegniamo un posto accanto al finestrino. La valigia viaggia con te in cabina.</p>
          <button class="btn-solid" data-act="go" ${p.ok ? '' : 'disabled'}>Consegna il documento e ritira la carta d'imbarco</button></div></div>`,
        handlers: {
          go: () => {
            if (!this.papers(f).ok || f.checked) return;
            f.checked = true;
            f.seat = f.cls === 1 ? '2F' : '14F';
            this.syncItem();
            audio.scanBeep(true);
            audio.ticketPunch();
            g.toast(`🛫 Carta d'imbarco: uscita ${f.gate}, posto ${f.seat}, imbarco dalle ${clockOf(f.dep - BOARD_FROM)}`, 4200);
            render();
          },
        },
      });
    };
    if (g.state.docs.passport) g.wallet.syncPassport();
    render();
  }

  infoDesk() {
    const f = this.here();
    audio.voice(true, 8);
    if (!f) this.game.toast('«Benvenuto! I biglietti si comprano alla biglietteria qui accanto; negozi e ristoranti sono ai piani superiori, la terrazza sulla pista al secondo.»', 5600);
    else if (!f.checked) this.game.toast(`«Il suo volo ${f.number} parte alle ${clockOf(f.dep)}: faccia il check-in ai banchi o ai totem, dall'altra parte della hall.»`, 5200);
    else this.game.toast(`«Il suo volo ${f.number} parte alle ${clockOf(f.dep)} dall'uscita ${f.gate}: i controlli sono al primo piano.»`, 5200);
  }

  gateDesk(d) {
    const g = this.game, f = this.here(), x = this.A.gateFlight(d.i), left = x.at - absNow(g);
    d.staff.act('type', 1.8);
    audio.voice(true, 6);
    if (f && f.checked && f.gate !== d.i + 1) g.toast(`«Il suo volo parte dall'uscita ${f.gate}, non da questa.»`, 3800);
    else if (left <= BOARD_FROM && left > BOARD_TO) g.toast(`«Volo ${x.number} per ${cityName(x.to)}: imbarco in corso, si accomodi sul pontile.»`, 4200);
    else g.toast(`«Volo ${x.number} per ${cityName(x.to)}: l'imbarco apre alle ${clockOf(x.at - BOARD_FROM)}.»`, 4200);
  }

  /* ---------- Controlli di sicurezza ---------- */
  /** Oggetti vietati addosso e in valigia: { keep: [in custodia], drugs: [sequestrati] }. */
  scan() {
    const st = this.game.state, keep = [], drugs = [];
    for (const list of [st.inventory, st.has('valigia') ? st.luggage : []]) for (const it of list) { if (FORBIDDEN.has(it.id)) keep.push(it); else if (isDrug(it.id)) drugs.push(it); }
    return { keep, drugs };
  }

  get clean() { const s = this.scan(); return !s.keep.length && !s.drugs.length; }
  stored() { return this.game.state.custody[this.cityId] || []; }

  guardLabel() {
    const s = this.scan(), f = this.here();
    if (f && f.checked && (s.keep.length || s.drugs.length)) return 'consegnare gli oggetti vietati all\'agente';
    if (this.stored().length) return 'riprendere i tuoi oggetti dall\'agente';
    return 'chiedere all\'agente dei controlli';
  }

  guard() {
    const g = this.game, st = g.state, d = g.dialogs, f = this.here(), s = this.scan(), box = this.stored();
    const row = (it, note) => `<div class="shop-row"><div class="shop-icon">${itemInfo(it.id).icon}</div><div class="shop-info"><b>${esc(itemInfo(it.id).name)}</b><span>${note}</span></div>${it.qty > 1 ? `<b data-notr>× ${it.qty}</b>` : ''}</div>`;
    if (f && f.checked && (s.keep.length || s.drugs.length)) {
      d.show({
        title: '🛂 Controlli di sicurezza', subtitle: 'Alcuni oggetti non possono salire a bordo', wide: false,
        body: `<div class="shop-list">${s.keep.map((it) => row(it, 'Resta in custodia: lo riprendi qui al ritorno.')).join('')}${s.drugs.map((it) => row(it, 'Sostanza illegale: viene sequestrata.')).join('')}</div>
          <p class="muted">L'agente li chiude in una busta con il tuo nome. Anche la valigia passa ai raggi X.</p>
          <button class="btn-solid" data-act="give">Consegna tutto</button>`,
        handlers: {
          give: () => {
            const keep = st.custody[this.cityId] = box.slice();
            for (const list of [st.inventory, st.luggage]) {
              for (const it of list.slice()) {
                const k = FORBIDDEN.has(it.id);
                if (!k && !isDrug(it.id)) continue;
                if (k) { const old = keep.find((x) => x.id === it.id); if (old) old.qty += it.qty; else keep.push({ id: it.id, qty: it.qty }); }
                list.splice(list.indexOf(it), 1);
              }
            }
            if (st.equipped && !st.has(st.equipped)) { st.equipped = null; g.player.updateHeld(null); }
            audio.luggage();
            d.close();
            g.toast(s.drugs.length ? 'Oggetti consegnati. Le sostanze illegali sono state sequestrate: stavolta te la cavi così.' : 'Oggetti consegnati: li ritrovi qui al ritorno. Ora puoi passare i tornelli.', 4600);
          },
        },
      });
      return;
    }
    if (box.length) {
      for (const it of box) st.addItem(it.id, it.qty);
      delete st.custody[this.cityId];
      audio.luggage();
      g.toast(`L'agente ti restituisce: ${box.map((it) => tr(itemInfo(it.id).name)).join(', ')}.`, 4200);
      return;
    }
    audio.voice(false, 7);
    g.toast(f && f.checked ? '«Prego, appoggi la carta d\'imbarco sul lettore del tornello.»' : '«Di qui si passa solo con la carta d\'imbarco: la danno i banchi del check-in, al piano terra.»', 4400);
  }

  /** Tornelli: carta d'imbarco e niente oggetti vietati; dagli imbarchi si esce sempre. */
  updateFlaps(dt, l) {
    const A = this.A, near = this.inside && Math.abs(l.y - Y1) < 1.2 && l.x > SEC.x0 + 3.6 && l.x < SEC.x1 - 3 && Math.abs(l.z - 1.6) < 2.1, f = this.here();
    const back = l.z > 2.6 || (this.passed && l.z > 0.4), ok = near && (back || (!!f && f.checked && this.clean));
    this.passed = near && (back || (this.passed && l.z > 0.4));
    if (ok && !back && !this.beeped) { this.beeped = true; audio.scanBeep(true); this.game.toast(`Carta d'imbarco valida · uscita ${f.gate}`, 2600); }
    if (!near) this.beeped = false;
    A.updateFlaps(dt, ok);
    this.beepT -= dt;
    if (near && !ok && l.z < 1.6 && l.z > 0 && this.beepT <= 0) {
      this.beepT = 5;
      audio.scanBeep(false);
      this.game.toast(!f || !f.checked ? 'Per passare serve la carta d\'imbarco: fai il check-in al piano terra.' : 'Hai oggetti che non possono salire a bordo: consegnali all\'agente accanto ai tornelli.', 4200);
    }
  }

  /* ---------- Uscita e pontile ---------- */
  boardingOn(f) { const left = this.left(f); return left <= BOARD_FROM && left > BOARD_TO; }

  /** Porta del pontile dell'uscita i: aperta durante il tuo imbarco (e sempre se sei già nel pontile). */
  gateOpen(i) {
    const l = this.A.S.local, f = this.here();
    if (l.z > 26.2 && Math.abs(l.x - GATE_X[i]) < 2.4) return true;
    return !!f && !!f.checked && f.gate === i + 1 && this.boardingOn(f);
  }

  consider(feet, consider) {
    const g = this.game, A = this.A;
    if (!A || this.trip || g.driving || g.interior) return;
    const l = A.S.toLocal(feet, this._l);
    if (l.z < BRIDGE_Z || l.z > 42 || Math.abs(l.y - Y1) > 2.2) return;
    const i = GATE_X.findIndex((x) => Math.abs(l.x - x) < 2.4), f = this.here();
    if (i < 0) return;
    if (!f || f.gate !== i + 1) return;
    consider(0.1, `salire a bordo del volo ${f.number} per ${cityName(f.to)} · posto ${f.seat}`, () => this.board());
  }

  async board() {
    const g = this.game, st = g.state, f = this.here(), A = this.A;
    if (!f || !f.checked || this.trip || g.transitioning || g.interior || g.driving || g.disposed) return;
    if (!this.boardingOn(f)) { audio.scanBeep(false); g.toast('Il portello è chiuso: aspetta l\'imbarco del tuo volo.', 3000); return; }
    if (g.police && g.police.wanted) { audio.error(); g.toast('Sei ricercato: la Polizia di frontiera ti aspetta al portello!', 3200); return; }
    if (!this.clean) { audio.scanBeep(false); g.toast('Hai addosso oggetti vietati: torna dall\'agente dei controlli.', 3600); return; }
    // Le cose lasciate in albergo in questa città partono con te
    const rail = g.railway;
    if (st.hotel && st.hotel.city === this.cityId && rail.hotelHasThings()) rail.collectHotelBag();
    const r = flightRoute(f.from, f.to), trip = this.trip = { ...f, hours: r.hours, flight: r.flight, km: r.km };
    g.transitioning = true;
    g.hud.hidePrompt();
    if (g.tabMenu && g.tabMenu.phoneOpen) g.tabMenu.closePhone();
    if (g.convo && g.convo.isOpen) g.convo.close();
    g.player.aiming = false;
    audio.scanBeep(true);
    await fadeTo(1, 0.6, '#000');
    if (g.disposed) return;
    const S = A.S, fail = async (msg) => { this.trip = null; g.transitioning = false; await fadeTo(0, 0.4); g.toast(msg, 2600); };
    // Pseudo-porta: salvando durante il volo si riparte dall'ingresso dell'aeroporto
    const door = {
      id: 'aircabin', type: 'aircabin', name: `Volo ${f.number}`, x: S.wx(0), z: S.wz(-26), nx: 0, nz: -1,
      journey: { cls: f.cls, airline: f.airline, from: f.from, to: f.to, seed: f.slot },
    };
    this.back = { x: g.player.feet.x, y: S.base + Y1, z: S.wz(23.4) }; // sala dell'uscita (il pontile scende)
    if (!g.openInterior(door)) { await fail('Il portello non si apre: riprova.'); return; }
    let playing;
    try {
      this.scene = new FlightScene(g, g.interior, trip, this);
      playing = this.scene.play();
    } catch (e) {
      console.error('[Flights] scena del volo', e);
      if (this.scene) { try { this.scene.dispose(); } catch (e2) { /* già smontata */ } }
      this.scene = null;
      await this.putOff();
      return;
    }
    g.openUi('journey');
    g.renderer.compile(g.scene, g.camera);
    await fadeTo(0, 0.8);
    if (g.disposed) return;
    g.transitioning = false;
    const res = await playing;
    if (g.disposed || !this.scene) return;
    if (res === 'arrived') await this.complete(trip); else await this.putOff();
  }

  disposeScene() {
    if (this.scene) { this.scene.dispose(); this.scene = null; }
    this.closeup = false;
  }

  /** Atterrati: il tempo passa, il biglietto si consuma e la partita riparte nell'aeroporto dell'altra città. */
  async complete(trip) {
    const g = this.game, st = g.state;
    g.transitioning = true;
    await fadeTo(1, 0.9, '#000');
    if (g.disposed) return;
    this.disposeScene();
    g.closeUi('journey');
    if (typeof g.onTravel !== 'function') { await this.putOff(); return; }
    st.flight = null;
    this.syncItem();
    g.rentals.returnAll(true);
    g.railway.advanceTo(trip.dep + Math.round(trip.hours * 60));
    st.stamina = st.maxStamina;
    st.exhausted = false;
    if (trip.hours >= 6) st.heal(Math.round(st.maxHealth * 0.3)); // sui voli lunghi si dorme un po'
    st.stats.trips++;
    st.stats.flights = (st.stats.flights || 0) + 1;
    const home = trip.to === this.homeId;
    st.location = { city: home ? null : trip.to, arrivedDay: g.day, arrival: { code: 'FL', from: trip.from } };
    st.changeHappiness(home ? 4 : 6, home ? 'Di nuovo a casa' : `In viaggio a ${cityName(trip.to)}`);
    this.trip = null;
    g.leaveInteriorImmediate();
    g.autosaver.saveNow();
    g.onTravel(g.getSaveData());
  }

  /** Il volo non si completa: si torna all'uscita d'imbarco. */
  async putOff() {
    const g = this.game, b = this.back;
    g.transitioning = true;
    await fadeTo(1, 0.4, '#000');
    if (g.disposed) return;
    this.disposeScene();
    g.closeUi('journey');
    this.trip = null;
    if (g.interior) g.leaveInteriorImmediate();
    if (b) g.player.setPosition(b.x, b.y + 0.05, b.z, 0);
    g.rig.targetDist = g.rig.dist = 4.6;
    g.dayCycle.update(g.hour, g.player.feet);
    g.renderer.compile(g.scene, g.camera);
    await fadeTo(0, 0.6);
    g.transitioning = false;
    g.toast('Il volo è stato interrotto: sei di nuovo all\'uscita d\'imbarco.', 3200);
  }

  /** Nuova partita dopo il volo: si arriva nella sala bagagli dell'aeroporto. */
  placeArrival() {
    const g = this.game, st = g.state, A = this.A, a = st.location && st.location.arrival;
    if (!a || a.code !== 'FL') return false;
    delete st.location.arrival;
    if (!A) return false;
    const p = A.arriveAt, S = A.S, f = S.wa(p.facing);
    g.player.setPosition(S.wx(p.x), S.base + 0.05, S.wz(p.z), f);
    g.rig.yaw = f + Math.PI;
    g.rig.pitch = 0.12;
    const home = !st.location.city;
    setTimeout(() => {
      if (g.disposed) return;
      audio.airportChime();
      g.showCaption(airportName(this.cityId), home ? `Bentornato a ${g.city.city}!` : `Benvenuto a ${g.city.city}!`,
        home ? 'Sei di nuovo a casa: taxi e parcheggi sono fuori dagli arrivi.' : 'Taxi e auto a noleggio ti aspettano appena fuori; per dormire c\'è il Grand Hotel (🛎️ sulla mappa).', 4200);
    }, 900);
    return true;
  }

  /** Ospite che lascia la città dell'host: biglietto rimborsato per intero e oggetti in custodia restituiti. */
  leaveGuestWorld() {
    const st = this.game.state, box = this.stored(), parts = [];
    if (this.here() && !this.trip) { parts.push(`biglietto aereo rimborsato (${formatMoney(this.game.state.flight.price)})`); this.refund(1); }
    if (box.length) { for (const it of box) st.addItem(it.id, it.qty); delete st.custody[this.cityId]; parts.push('oggetti in custodia restituiti'); }
    if (parts.length) setTimeout(() => toast(`✈️ Aeroporto: ${parts.join(' · ')}.`, 4200), 2600);
  }

  /* ---------- Attesa, annunci, volo perso ---------- */
  /** Seduti in aeroporto: informazioni sul tuo volo o sulle prossime partenze. */
  benchInfo() {
    const f = this.here(), now = absNow(this.game);
    if (f) {
      const left = Math.round(f.dep - now), what = `${f.number} per ${cityName(f.to)}`;
      if (!f.checked) return `Il tuo volo ${what} parte alle ${clockOf(f.dep)}: manca ancora il check-in.`;
      if (this.boardingOn(f)) return `Il tuo volo ${what} è in imbarco all'uscita ${f.gate}: alzati e sali, parte alle ${clockOf(f.dep)}!`;
      return `Il tuo volo ${what} parte alle ${clockOf(f.dep)} dall'uscita ${f.gate}: mancano ${left} min.`;
    }
    const out = [];
    for (let s = slotAt(now); out.length < 2; s++) { const d = departure(this.cityId, s); if (d.at - now > 1) out.push(`${clockOf(d.at)} ${d.number} per ${cityName(d.to)} (uscita ${d.gate})`); }
    return `Prossime partenze: ${out.join(' · ')}. Il biglietto si compra alla biglietteria.`;
  }

  /** Da seduti si può saltare l'attesa fino all'imbarco (non in multiplayer: l'ora è di tutti). */
  canWait() {
    const f = this.here();
    return !!f && f.checked && this.left(f) > BOARD_FROM + 1 && !multiplayer.inRoom && !this.waiting;
  }

  async wait() {
    const g = this.game, f = this.here();
    if (!this.canWait() || g.transitioning) return;
    this.waiting = true;
    g.transitioning = true;
    await fadeTo(1, 0.5, '#000');
    if (g.disposed) return;
    g.railway.advanceTo(f.dep - BOARD_FROM + 0.2);
    g.dayCycle.update(g.hour, g.player.feet);
    await fadeTo(0, 0.6);
    g.transitioning = false;
    this.waiting = false;
    g.toast(`Imbarco aperto: uscita ${f.gate}.`, 2800);
  }

  /** Volo perso: il biglietto passa gratis alla partenza successiva (il check-in resta valido). */
  updateFlight(now) {
    const g = this.game, f = this.here();
    if (!f || this.trip || g.transitioning) return;
    if (now > f.dep - BOARD_TO + 0.2) {
      const old = clockOf(f.dep);
      this.assign(f, nextSlot(now, f.checked ? BOARD_FROM + 4 : undefined));
      this.warned = null;
      this.syncItem();
      g.toast(`Hai perso il volo delle ${old}: il biglietto vale per il prossimo, alle ${clockOf(f.dep)} dall'uscita ${f.gate}.`, 5200);
      return;
    }
    // Avvisi sul telefono quando non sei in aeroporto
    const left = f.dep - now, stage = left <= BOARD_FROM ? 'board' : left <= 45 ? 'soon' : null;
    if (stage && this.warned !== `${f.slot}${stage}`) {
      this.warned = `${f.slot}${stage}`;
      if (!this.inside) g.notify('Voli', stage === 'board' ? `Volo ${f.number}: imbarco aperto all'uscita ${f.gate}.` : `Volo ${f.number}: partenza alle ${clockOf(f.dep)}, uscita ${f.gate}.`, '✈️');
      else if (stage === 'board' && f.checked) g.toast(`🛫 Imbarco aperto: uscita ${f.gate}`, 3600);
    }
  }

  announce(text, female = true) {
    audio.airportChime();
    this.game.railway.showBanner(text);
    setTimeout(() => { if (!this.game.disposed && this.inside) speak(text, female); }, 1300);
  }

  updateAnnounce(now) {
    const m = Math.floor(now), prev = this.lastMin;
    this.lastMin = m;
    if (!this.inside || prev == null || m <= prev || m - prev > 3) return;
    for (let s = slotAt(prev); s <= slotAt(m) + 1; s++) {
      const d = departure(this.cityId, s, this.A.override), cross = (left) => prev < d.at - left && m >= d.at - left;
      if (cross(BOARD_FROM)) return void this.announce(tr(`Il volo ${d.number} per ${tr(cityName(d.to))} è in imbarco all'uscita ${d.gate}.`));
      if (cross(7)) return void this.announce(tr(`Ultima chiamata per il volo ${d.number} per ${tr(cityName(d.to))}: uscita ${d.gate}.`));
      if (s % 2 === 0 && cross(16)) return void this.announce(tr('Si ricorda ai passeggeri di non lasciare i bagagli incustoditi.'));
    }
  }

  /* ---------- Binocolo della terrazza ---------- */
  openScope(i) {
    const g = this.game, A = this.A, S = A.S, sc = A.scopes[i];
    if (this.scope || !sc || g.transitioning || g.cameraOverride) return;
    const el = document.createElement('div');
    el.id = 'scope-ui';
    el.innerHTML = `<svg class="sco-mask" viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><filter id="sco-b" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="1.1"/></filter><path fill="#05070a" fill-rule="evenodd" filter="url(#sco-b)" d="M-80-80H240V170H-80ZM80 12.140A39 39 0 1 1 80 77.860A39 39 0 1 1 80 12.140Z"/><path d="M77 45h2.400M80.600 45H83M80 42v2.400M80 45.600V48" stroke="rgba(255,255,255,.4)" stroke-width=".16" fill="none"/></svg><div class="sco-info" data-notr></div>
      <div class="sco-help"><span class="kb-only">Trascina per guardare · rotellina per lo zoom</span><span class="touch-only">Trascina per guardare</span></div>
      <div class="sco-btns"><button type="button" data-sco="out" data-notr aria-label="Allontana">−</button><button type="button" data-sco="in" data-notr aria-label="Avvicina">+</button><button type="button" data-sco="close">Chiudi</button></div>`;
    document.body.appendChild(el);
    const s = this.scope = { el, info: el.querySelector('.sco-info'), eye: new THREE.Vector3(S.wx(sc.x), S.base + Y2 + 1.42, S.wz(26.25)), yaw: 0, pitch: -0.08, zoom: 1, fov: 22, manual: 0, drag: null, t: 0 };
    s.down = (e) => { if (e.target.closest('button')) return; s.drag = { x: e.clientX, y: e.clientY }; el.setPointerCapture && el.setPointerCapture(e.pointerId); };
    s.move = (e) => {
      if (!s.drag) return;
      const k = (s.fov / 60) * 0.0032;
      s.yaw -= (e.clientX - s.drag.x) * k;
      s.pitch = clamp(s.pitch - (e.clientY - s.drag.y) * k, -0.5, 0.6);
      s.drag = { x: e.clientX, y: e.clientY };
      s.manual = 5;
    };
    s.up = () => { s.drag = null; };
    s.wheel = (e) => { e.preventDefault(); s.zoom = clamp(s.zoom * (e.deltaY > 0 ? 0.87 : 1.15), 0.5, 3); };
    s.click = (e) => { const b = e.target.closest('[data-sco]'); if (!b) return; if (b.dataset.sco === 'close') this.closeScope(); else s.zoom = clamp(s.zoom * (b.dataset.sco === 'in' ? 1.3 : 0.77), 0.5, 3); };
    s.key = (e) => { if (!['Escape', 'KeyE', 'KeyF', 'Tab'].includes(e.code)) return; e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) this.closeScope(); };
    el.addEventListener('pointerdown', s.down);
    el.addEventListener('pointermove', s.move);
    el.addEventListener('pointerup', s.up);
    el.addEventListener('pointercancel', s.up);
    el.addEventListener('wheel', s.wheel, { passive: false });
    el.addEventListener('click', s.click);
    window.addEventListener('keydown', s.key, true);
    s.fn = (dt, cam) => this.frameScope(dt, cam);
    g.openUi('scope');
    g.cameraOverride = s.fn;
    audio.pickup && audio.pickup();
  }

  frameScope(dt, cam) {
    const s = this.scope;
    if (!s) return;
    const star = this.A.field && this.A.field.star(), k = 1 - Math.exp(-dt * 4);
    s.manual = Math.max(0, s.manual - dt);
    let fov = 20;
    if (star && star.st) {
      const p = star.st, dx = p.x - s.eye.x, dz = p.z - s.eye.z, h = Math.hypot(dx, dz), dist = Math.hypot(h, p.y + 3.6 - s.eye.y);
      fov = clamp(THREE.MathUtils.radToDeg(2 * Math.atan(17 / dist)), 3.2, 34);
      if (!s.manual) {
        let d = (Math.atan2(dx, dz) - s.yaw) % (Math.PI * 2);
        if (d > Math.PI) d -= Math.PI * 2;
        if (d < -Math.PI) d += Math.PI * 2;
        const q = s.t < 0.02 ? 1 : k;
        s.yaw += d * q;
        s.pitch += (Math.atan2(p.y + 3.6 - s.eye.y, h) - s.pitch) * q;
      }
    }
    fov = clamp(fov / s.zoom, 2.6, 42);
    s.fov = s.t < 0.02 ? fov : s.fov + (fov - s.fov) * k;
    s.t += dt;
    const w = 0.0006 * Math.min(1, s.fov / 8), y = s.yaw + Math.sin(s.t * 1.3) * w, p = s.pitch + Math.sin(s.t * 1.9 + 1) * w;
    cam.position.copy(s.eye);
    cam.up.set(0, 1, 0);
    cam.lookAt(s.eye.x + Math.sin(y) * Math.cos(p), s.eye.y + Math.sin(p), s.eye.z + Math.cos(y) * Math.cos(p));
    s.fn.fov = s.fov;
    s.infoT = (s.infoT || 0) - dt;
    if (s.infoT <= 0) { s.infoT = 0.4; s.info.innerHTML = this.scopeInfo(star); }
  }

  scopeInfo(star) {
    const st = star && star.st;
    if (!st) return esc(tr('Nessun aereo in movimento: aspetta il prossimo.'));
    const inn = st.phase === 'approach' || st.phase === 'landing' || st.phase === 'taxiin', f = inn ? arrival(this.cityId, st.slot) : departure(this.cityId, st.slot + STAY, this.A.override);
    const what = { approach: 'In avvicinamento', landing: 'In atterraggio', taxiin: 'Verso la piazzola', stand: 'In piazzola', push: 'Uscita dalla piazzola', taxiout: 'Verso la pista', hold: 'Pronto al decollo', takeoff: 'In decollo', climb: 'In salita' }[st.phase];
    const where = tr(cityName(inn ? f.from : f.to));
    return `<b>${esc(f.number)}</b> ${esc(f.airline.name)}<br>${esc(tr(inn ? `in arrivo da ${where}` : `in partenza per ${where}`))} · ${esc(tr(what))}${Math.abs(st.v) > 1 ? ` · ${Math.round(Math.abs(st.v) * 3.6)} km/h` : ''}`;
  }

  closeScope() {
    const s = this.scope, g = this.game;
    if (!s) return;
    this.scope = null;
    window.removeEventListener('keydown', s.key, true);
    s.el.remove();
    if (g.cameraOverride === s.fn) g.cameraOverride = null;
    g.closeUi('scope');
  }

  /* ---------- Ciclo di gioco ---------- */
  update(dt) {
    const g = this.game, A = this.A;
    if (this.scene) this.scene.update(dt);
    if (!A) return;
    const now = absNow(g), was = this.inside, l = A.S.local;
    this.inside = !g.interior && !g.driving && !g.paradise && A.S.dist === 0 && l.y > -1;
    if (was && !this.inside && !this.trip) { g.railway.hideBanner(); try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch (e) { /* nessuna voce */ } }
    this.updateFlight(now);
    if (g.interior) return;
    this.updateFlaps(dt, l);
    this.updateAnnounce(now);
  }

  /* ---------- App «Voli» del telefono ---------- */
  phoneHtml() {
    const f = this.game.state.flight, box = this.stored();
    let h = `<div class="ph-card"><b data-notr>✈️ ${esc(airportName(this.cityId))} (${airportCode(this.cityId)})</b><small>${this.inside ? 'Sei in aeroporto' : 'Aeroporto della città'}</small>
      <p class="ph-tip">Voli per tutte le città: compra il biglietto alla biglietteria del piano terra (✈️ sulla mappa).</p></div>`;
    if (f) h += `<div class="ph-sec">Il tuo volo</div>${this.ticketHtml(f)}`;
    if (this.A) h += `<div class="ph-sec">Prossime partenze</div><div class="rail-board mini">${this.departuresHtml(5)}</div>`;
    if (box.length) h += `<div class="ph-sec">In custodia ai controlli</div><div class="ph-list">${box.map((it) => `<div class="ph-row"><span class="ph-ri">${itemInfo(it.id).icon}</span><span class="ph-rt"><b>${esc(itemInfo(it.id).name)}</b><small>Lo riprendi dall'agente, al primo piano</small></span></div>`).join('')}</div>`;
    return h;
  }

  /** Descrizione del biglietto e della carta d'imbarco nell'inventario. */
  itemDesc() {
    const f = this.game.state.flight;
    if (!f) return '';
    return f.checked ? `Volo ${f.number} per ${cityName(f.to)}, ore ${clockOf(f.dep)}: uscita ${f.gate}, posto ${f.seat}.` : `Volo ${f.number} per ${cityName(f.to)}, ore ${clockOf(f.dep)}. Manca il check-in.`;
  }

  dispose() {
    this.closeScope();
    this.disposeScene();
    setPaper('boarding', null);
    if (this.A) { this.A.now = () => 0; this.A.gateOpen = null; this.A.override = null; }
  }
}
