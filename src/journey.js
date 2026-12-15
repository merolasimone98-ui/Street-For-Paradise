// Viaggi in treno e in aereo: biglietteria ed emettitrici (tratte, prezzi, orari, posto assegnato), salita a bordo
// con [E] sul treno in imbarco, scena del viaggio in carrozza (paesaggio che scorre con l'ora del giorno, galleria,
// treno incrociato, display di bordo, controllo dei biglietti con multa e −Aura per chi viaggia senza), volo per le
// città lontane, arrivo sulla banchina della città di destinazione; autonoleggio della stazione e albergo nelle città
// lontane da casa. Il mondo della stazione (treni, tabellone, annunci) è in railway.js; carrozza, cabina dell'aereo e
// albergo in carriage.js.
import * as THREE from 'three';
import { SceneBase } from './sportscenes.js';
import { makeHeldItem } from './characters.js';
import {
  STATION, TRAIN_TYPES, SLOT_MIN, ARRIVE_LEAD, DWELL_MIN, RUN_MIN, routeInfo, slotInfo, stationName, clockOf,
  destLabel, RENTALS, rentalDayPrice, hotelPrice,
} from './railway.js';
import { PLANE_X, Landscape, CARRIAGE } from './carriage.js';
import { CITIES, getCity, formatMoney } from './birthdata.js';
import { PENALTIES, VEHICLE_MODELS, SERVICE_PRICES } from './items.js';
import { licenseFor, LICENSES } from './licenses.js';
import { audio } from './audio.js';
import { fadeTo, toast } from './ui.js';
import { multiplayer } from './multiplayer.js';
import { tr, getLocale } from './i18n.js';
import { HOTEL_ROOMS, hotelRoom, floorName } from './hotel.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** Minuto assoluto di gioco (giorno 1 alle 00:00 = 0). */
// Minuti assoluti di gioco per l'orario dei treni (da ospite in multiplayer col giorno dell'host: stessi treni per tutti)
const absNow = (g) => ((g.railDay ? g.railDay() : g.day) - 1) * 1440 + g.hour * 60;
const cityName = (id) => getCity(id).city;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const WAKE_HOUR = 7; // come in game.js: sveglia dopo una notte in albergo
const CHECKOUT_HOUR = 12; // check-out dell'albergo il giorno dopo l'ultima notte
const HOTEL_KEY_COPY = 20; // duplicato della chiave della camera

/** Sanzione per chi viaggia senza biglietto valido (oltre al prezzo della corsa): metà biglietto + € 50, minimo € 100. */
export const fareFine = (price) => Math.max(100, Math.round((price * 0.5 + 50) / 5) * 5);

/** Velocità del paesaggio nella scena (m/s, accelerata) e velocità di crociera mostrata sui display di bordo. */
export const RUN_SPEED = { AV: { vis: 46, kmh: 300 }, EC: { vis: 34, kmh: 160 }, NJ: { vis: 30, kmh: 140 }, RE: { vis: 26, kmh: 120 } };
const TRAIN_COLORS = { AV: '#c8102e', EC: '#1f5fae', NJ: '#5a3a8a', RE: '#2a9d5c' };
const KIND_NAMES = { car: 'Auto', car_small: 'Utilitaria', suv: 'SUV', sport: 'Auto sportiva', moto: 'Moto', scooter: 'Scooter', bike: 'Bicicletta' };

/** Durata leggibile: "45 min", "3 h 20". */
const fmtDur = (h) => {
  const m = Math.max(1, Math.round(h * 60));
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`;
};
const classLabel = (cls, kind) => (kind === 'air' ? (cls === 1 ? 'Business' : 'Economy') : cls === 1 ? '1ª classe' : '2ª classe');
const airportOf = (id) => `Aeroporto di ${cityName(id)}`;

/**
 * Voce di un personaggio nella lingua del gioco (se il browser ha una voce adatta, maschile o femminile),
 * altrimenti un mormorio procedurale. Non interrompe le altre voci (annunci, preghiere): si mette in coda.
 */
export function speak(text, female = false) {
  try {
    const s = window.speechSynthesis;
    if (!s || typeof SpeechSynthesisUtterance === 'undefined') throw new Error('tts');
    const loc = getLocale();
    const lang = loc.slice(0, 2).toLowerCase();
    const voices = s.getVoices().filter((v) => v.lang && v.lang.toLowerCase().startsWith(lang));
    if (!voices.length) throw new Error('voice');
    const fem = /female|femmin|woman|donna|frau|weib|женск|elsa|alice|federica|paola|isabella|katja|hedda|anna|irina|milena|svetlana|zira|samantha|victoria|karen|susan|helena|hazel|serena|vicki/i;
    const mal = /\bmale\b|uomo|mann\b|мужск|luca|cosimo|diego|giorgio|stefan|markus|conrad|pavel|dmitr|maxim|yuri|david|daniel|mark|george|alex|james|fred|guy|ryan/i;
    const pick = voices.find((v) => (female ? fem.test(v.name) : mal.test(v.name) && !fem.test(v.name))) || voices[0];
    const u = new SpeechSynthesisUtterance(text);
    u.lang = loc;
    u.voice = pick;
    u.rate = 1;
    u.pitch = female ? 1.12 : 0.88;
    u.volume = 0.9;
    s.speak(u);
  } catch (e) {
    audio.voice(female, Math.min(14, 4 + Math.round(String(text).length / 12)));
  }
}

/* =====================================================================
   Servizio ferroviario della città (biglietti, salita a bordo, noleggio, albergo)
   ===================================================================== */
export class RailwayService {
  constructor(game) {
    this.game = game;
    this.station = game.world.station || null;
    this.cityId = game.city.id;
    this.scene = null; // JourneyScene in corso
    this.trip = null; // viaggio in corso (dalla salita a bordo all'arrivo)
    this.extraLocks = []; // treni già visibili che mantengono la destinazione dopo un rimborso
    this.banner = null;
    this.bannerT = 0;
    this.hitCooldown = 0;
    const S = this.station;
    if (!S) return;
    S.override = (s) => this.overrideFor(s);
    S.onAnnounce = (text) => this.showBanner(text);
    S.onSilence = () => this.hideBanner();
    // Biglietti dei salvataggi precedenti ai 6 binari: binario ricalcolato con l'orario attuale
    const tk = game.state.ticket;
    if (tk && tk.from === this.cityId && Number.isFinite(tk.slot)) tk.track = slotInfo(this.cityId, tk.slot, tk.to).track;
    const w = game.world;
    w.spots = w.spots || [];
    w.spots.push(
      { kind: 'rail', x: S.ticketSpot.x, z: S.ticketSpot.z, r: 2.3, label: 'parlare con la biglietteria (biglietti, orari e rimborsi)', act: () => this.ticketOffice(false) },
      { kind: 'rail', x: S.machineSpot.x, z: S.machineSpot.z, r: 2.8, label: 'comprare un biglietto all\'emettitrice self-service', act: () => this.ticketOffice(true) },
      { kind: 'rail', x: S.rentalSpot.x, z: S.rentalSpot.z, r: 2.3, label: () => this.rentalLabel(), act: () => this.rentalDesk() },
    );
  }

  get homeId() {
    const g = this.game;
    return g.homeCity ? g.homeCity.id : g.character.cityId;
  }

  /* ---------- Biglietto: destinazione forzata sulla partenza assegnata ---------- */
  overrideFor(s) {
    const t = this.game.state.ticket;
    if (t && t.from === this.cityId) {
      if (t.slot === s) return t.to;
      for (const l of t.locks || []) if (l.s === s) return l.to;
    }
    for (const l of this.extraLocks) if (l.s === s) return l.to;
    return null;
  }

  /**
   * Partenza per un nuovo biglietto: un treno in orario che va già lì (e parte tra almeno 5 minuti),
   * altrimenti la prima partenza non ancora uscita dalla galleria (cambiarne la destinazione non si nota).
   */
  pickSlot(to, now) {
    const first = this.station ? this.station.firstBookableSlot(now) : Math.ceil((now + ARRIVE_LEAD + 1) / SLOT_MIN);
    for (let s = Math.ceil((now + 5) / SLOT_MIN); s < first; s++) {
      if (this.overrideFor(s)) continue;
      if (slotInfo(this.cityId, s).dest === to) return s;
    }
    let s = first;
    while (this.overrideFor(s) && s < first + 8) s++;
    return s;
  }

  assignSlot(t, s) {
    const info = slotInfo(this.cityId, s, t.to);
    t.slot = s;
    t.dep = info.dep;
    t.track = info.track;
    t.code = info.code;
    t.num = info.num;
    t.kind = info.kind;
    t.coach = t.cls === 1 ? 1 + (s % 2) : 3 + (s % 5);
    t.seat = 11 + ((s * 7) % 60);
  }

  ticketValidFor(info) {
    const st = this.game.state, t = st.ticket;
    // Serve il biglietto «fisico» nell'inventario (lo ritira il capotreno durante il controllo)
    return t && t.from === this.cityId && t.to === info.dest && t.slot === info.s && st.has('biglietto_treno') ? t : null;
  }

  /** Il biglietto nell'inventario segue state.ticket (comprato, rimborsato, consumato). */
  syncTicketItem() {
    const g = this.game, st = g.state;
    const n = st.count('biglietto_treno');
    if (st.ticket && n === 0) st.addItem('biglietto_treno', 1);
    else if (!st.ticket && n > 0) {
      st.removeItem('biglietto_treno', n);
      g.player.updateHeld(st.equipped);
    }
  }

  buyTicket(to, cls, method) {
    const g = this.game, st = g.state;
    if (st.ticket) return { ok: false, msg: 'Hai già un biglietto: chiedi il rimborso allo sportello prima di comprarne un altro.' };
    const route = routeInfo(this.cityId, to);
    const price = route.price[cls];
    if (!st.payWith(price, method)) return { ok: false, msg: method === 'card' ? 'Saldo del conto insufficiente.' : 'Non hai abbastanza contanti.' };
    const now = absNow(g);
    const t = { from: this.cityId, to, cls, price, bought: Math.round(now), locks: [] };
    this.assignSlot(t, this.pickSlot(to, now));
    st.ticket = t;
    st.stats.tickets = (st.stats.tickets || 0) + 1;
    this.syncTicketItem();
    if (this.station) this.station.lastBoardMin = -1;
    audio.cash();
    return { ok: true, t };
  }

  refundTicket() {
    const g = this.game, st = g.state, t = st.ticket;
    if (!t) return 0;
    const back = Math.round(t.price * 0.8);
    st.cash += back;
    // Il treno assegnato (forse già in vista) mantiene la destinazione fino alla partenza
    if (t.from === this.cityId) this.extraLocks.push({ s: t.slot, to: t.to }, ...(t.locks || []));
    st.ticket = null;
    this.syncTicketItem();
    if (this.station) this.station.lastBoardMin = -1;
    audio.cash();
    return back;
  }

  /** Treno perso: il biglietto passa (gratis) alla prossima partenza per la stessa destinazione. */
  updateTicket(now) {
    const alive = (l) => now < l.s * SLOT_MIN + RUN_MIN + 2;
    if (this.extraLocks.length) this.extraLocks = this.extraLocks.filter(alive);
    const t = this.game.state.ticket;
    if (!t || t.from !== this.cityId || this.trip) return;
    if (t.locks && t.locks.length) t.locks = t.locks.filter(alive);
    if (now > t.dep + 0.5) {
      t.locks = t.locks || [];
      if (now < t.dep + RUN_MIN + 2) t.locks.push({ s: t.slot, to: t.to });
      const old = clockOf(t.dep);
      this.assignSlot(t, this.pickSlot(t.to, now));
      if (this.station) this.station.lastBoardMin = -1;
      this.game.toast(`Hai perso il treno delle ${old}: il biglietto vale per il prossimo, alle ${clockOf(t.dep)} dal binario ${t.track + 1}.`, 5200);
    }
  }

  /* ---------- Biglietteria (sportello) ed emettitrice self-service ---------- */
  ticketHtml(t, { refund = false } = {}) {
    const here = t.from === this.cityId;
    return `<div class="rail-ticket">
      <div class="rt-head"><span class="rt-logo">🚆 Street Rail</span><span class="rt-cls">${classLabel(t.cls, t.kind)}</span></div>
      <div class="rt-route"><div><small>Da</small><b data-notr>${esc(tr(stationName(t.from)))}</b></div><i>→</i><div><small>Per</small><b data-notr>${esc(destLabel({ dest: t.to, kind: t.kind }))}</b></div></div>
      <div class="rt-grid">
        <span><small>Treno</small><b>${t.code} ${t.num}</b></span>
        <span><small>Partenza</small><b>${clockOf(t.dep)}</b></span>
        <span><small>Binario</small><b>${t.track + 1}</b></span>
        <span><small>Carrozza</small><b>${t.coach}</b></span>
        <span><small>Posto</small><b>${t.seat}</b></span>
        <span><small>Prezzo</small><b>${formatMoney(t.price)}</b></span>
      </div>
      ${here ? '' : `<p class="rt-warn">Valido solo in partenza da ${esc(stationName(t.from))}.</p>`}
      ${refund ? `<button class="btn-ghost small" data-act="refund">Rimborso (80%) · ${formatMoney(Math.round(t.price * 0.8))}</button>` : ''}
    </div>`;
  }

  departuresHtml(now, n = 6) {
    const S = this.station;
    if (!S) return '';
    const t = this.game.state.ticket;
    return S.departures(now, n).map((x) => {
      const rel = now - x.dep;
      const status = rel >= 0 ? 'Partito' : rel >= -DWELL_MIN ? 'Imbarco' : rel >= -ARRIVE_LEAD ? 'In arrivo' : 'In orario';
      const mine = t && t.from === this.cityId && t.slot === x.s;
      return `<div class="rail-dep ${mine ? 'mine' : ''} ${rel >= 0 ? 'gone' : rel >= -DWELL_MIN ? 'boarding' : ''}"><b>${clockOf(x.dep)}</b><span class="rd-train">${x.code} ${x.num}</span><span class="rd-dest" data-notr>${esc(destLabel(x))}</span><span class="rd-track">${x.track + 1}</span><em>${status}</em></div>`;
    }).join('');
  }

  ticketOffice(machine) {
    const g = this.game, d = g.dialogs, st = g.state;
    if (!this.station) return;
    const render = (msg = '') => {
      const now = absNow(g);
      const t = st.ticket;
      const dests = CITIES.filter((c) => c.id !== this.cityId).map((c) => ({ c, r: routeInfo(this.cityId, c.id) }))
        .sort((a, b) => (a.r.kind === b.r.kind ? a.r.km - b.r.km : a.r.kind === 'rail' ? -1 : 1));
      const rows = dests.map(({ c, r }) => {
        const T = TRAIN_TYPES[r.code];
        const how = r.kind === 'rail' ? `${T.name}${r.night ? ' · cuccetta' : ''}` : 'Express Aeroporto + volo';
        const dis = t ? 'disabled' : '';
        return `<div class="shop-row rail-row">
          <div class="shop-icon">${r.kind === 'rail' ? '🚆' : '✈️'}</div>
          <div class="shop-info"><b>${esc(c.city)}${c.id === this.homeId ? ' 🏠' : ''}</b><span>${esc(c.country)} · ${how} · ${r.km} km</span><span class="rr-time">Durata ${fmtDur(r.hours)}</span></div>
          <div class="sf-btns">
            <button class="btn-solid small" data-act="buy" data-to="${c.id}" data-cls="2" ${dis}>${classLabel(2, r.kind)} · ${formatMoney(r.price[2])}</button>
            <button class="btn-ghost small" data-act="buy" data-to="${c.id}" data-cls="1" ${dis}>${classLabel(1, r.kind)} · ${formatMoney(r.price[1])}</button>
          </div>
        </div>`;
      }).join('');
      d.show({
        title: machine ? '🎫 Emettitrice self-service' : '🚆 Biglietteria',
        subtitle: `${esc(this.station.name)} · ore ${g.clockText()} · un treno ogni ${SLOT_MIN} minuti${machine ? '' : ' · rimborsi allo sportello'}`,
        wide: true,
        body: `${msg ? `<p class="dlg-msg">${esc(msg)}</p>` : ''}
          ${t ? this.ticketHtml(t, { refund: !machine }) : ''}
          <div class="rail-board"><div class="rail-dep head"><b>Ora</b><span>Treno</span><span>Destinazione</span><span>Bin.</span><em>Stato</em></div>${this.departuresHtml(now)}</div>
          ${g.guest ? `<p class="dlg-msg">Sei ospite nella città di ${esc(multiplayer.hostName() || 'Host')}: il biglietto si paga con i tuoi soldi. Partendo in treno lasci la stanza e arrivi da solo a destinazione; se parte l'host, la stanza lo segue nella nuova città.</p>` : ''}
          <p class="muted">Il biglietto indica treno, binario, carrozza e posto: sali con [E] quando il treno è in banchina («Imbarco»). Senza biglietto valido il capotreno fa la multa (prezzo del biglietto + sanzione) e perdi ${PENALTIES.fareEvasionAura} Aura. Se perdi il treno, il biglietto passa gratis al successivo.</p>
          ${t ? '' : d.payToggleHtml()}
          <div class="shop-list">${rows}</div>`,
        handlers: {
          pay: (x) => { d.payMethod = x.m; render(); },
          buy: (x) => {
            const r = this.buyTicket(x.to, Number(x.cls), d.payMethod);
            if (!r.ok) { audio.error(); render(r.msg); return; }
            const tk = r.t;
            render(`Biglietto per ${cityName(tk.to)}: treno ${tk.code} ${tk.num} delle ${clockOf(tk.dep)}, binario ${tk.track + 1}, carrozza ${tk.coach}, posto ${tk.seat}. Lo trovi nell'inventario: tienilo per il controllo a bordo.`);
            g.toast(`🎫 Biglietto nell'inventario · treno delle ${clockOf(tk.dep)} · binario ${tk.track + 1}`, 3600);
          },
          refund: () => {
            if (machine) return;
            const back = this.refundTicket();
            render(back ? `Biglietto rimborsato: ti restituiamo ${formatMoney(back)} in contanti.` : '');
          },
        },
      });
    };
    render();
  }

  /* ---------- Albergo (nelle città lontane da casa): camere, notti, chiave, check-out ---------- */
  /** Notte in corso: prima delle 7 conta ancora quella del giorno precedente. */
  hotelNight() {
    const g = this.game;
    return g.hour < WAKE_HOUR ? g.day - 1 : g.day;
  }

  /** Soggiorno valido fino alle 12:00 del giorno dopo l'ultima notte prenotata. */
  hotelValid(h) {
    const g = this.game;
    if (!h || !h.room || !(h.from >= 0) || !(h.nights > 0)) return false;
    const out = h.from + h.nights;
    return g.day < out || (g.day === out && g.hour < CHECKOUT_HOUR);
  }

  /** Prenotazione attiva in questa città (o null). */
  hotelStay() {
    const h = this.game.state.hotel;
    return h && h.city === this.cityId && this.hotelValid(h) ? h : null;
  }

  hotelBooked() {
    return !!this.hotelStay();
  }

  /** Motivo per cui non si può dormire nel letto della camera (null = si può). */
  hotelSleepBlock() {
    const h = this.hotelStay();
    if (!h) return 'Prima prenota la camera alla reception.';
    const n = this.hotelNight();
    if (n < h.from || n >= h.from + h.nights) return 'Le notti prenotate sono finite: prenota altre notti alla reception.';
    if (h.slept === n) return 'Hai già dormito stanotte: la sveglia è alle 7:00.';
    return null;
  }

  markHotelSlept() {
    const h = this.hotelStay();
    if (h) h.slept = this.hotelNight();
  }

  /** Una sola chiave della camera nell'inventario. */
  giveHotelKey() {
    const st = this.game.state;
    const n = st.count('chiave_hotel');
    if (n > 0) st.removeItem('chiave_hotel', n);
    st.addItem('chiave_hotel', 1);
  }

  /** Notti prenotate non ancora godute: quelle future e stanotte, se non ci hai ancora dormito. */
  hotelUnused(h) {
    const n = this.hotelNight();
    let k = 0;
    for (let night = h.from; night < h.from + h.nights; night++) if (night > n || (night === n && h.slept !== n)) k++;
    return k;
  }

  /**
   * Valigia lasciata sul portavaligie della camera (state.hotel.bag): torna con te al check-out, quando parti in
   * treno o in aereo dalla città e quando lasci la città dell'amico. Ritorna true se l'hai ripresa.
   */
  collectHotelBag(say = true) {
    const g = this.game, st = g.state, h = st.hotel;
    if (!h || !h.bag) return false;
    h.bag = false;
    if (!st.has('valigia')) st.addItem('valigia', 1);
    g.player.setLuggage(true);
    if (g.hotelSvc) g.hotelSvc.syncBag();
    if (say) g.toast('🧳 Hai ripreso la valigia dalla camera dell\'hotel.', 3400);
    return true;
  }

  /**
   * Riconsegna della chiave alla reception = check-out. Con il soggiorno ancora in corso le notti non godute
   * tornano indietro con lo stesso mezzo di pagamento della prenotazione. Ritorna il rimborso.
   */
  returnHotelKey() {
    const g = this.game, st = g.state, h = st.hotel;
    if (!h || !h.room) return 0;
    let refund = 0;
    if (h.city === this.cityId && this.hotelValid(h)) {
      const unused = this.hotelUnused(h);
      refund = unused * (h.price || hotelPrice(g.city));
      st.stats.hotelNights = Math.max(0, (st.stats.hotelNights || 0) - unused);
    }
    if (refund > 0) {
      if (h.pay === 'card' && st.bank.account) st.bank.balance += refund;
      else st.cash += refund;
    }
    this.bagBack = this.collectHotelBag();
    st.hotel = { city: null, room: null, from: -1, nights: 0, slept: -1 };
    const n = st.count('chiave_hotel');
    if (n > 0) st.removeItem('chiave_hotel', n);
    g.player.updateHeld(st.equipped);
    if (g.hotelSvc) g.hotelSvc.refreshRoom();
    return refund;
  }

  /**
   * Fine del soggiorno (12:00 del giorno dopo l'ultima notte): la camera non si apre più. Se sei in città con la
   * chiave in tasca, la riconsegni tu alla reception (un avviso, una volta sola); altrimenti torna da sola.
   */
  checkHotel() {
    const g = this.game, st = g.state, h = st.hotel;
    if (!h || !h.room || this.hotelValid(h)) return;
    if (h.city === this.cityId && st.count('chiave_hotel') > 0) {
      if (!h.over) {
        h.over = true;
        if (g.hotelSvc) g.hotelSvc.refreshRoom();
        g.toast(`🛎️ Il soggiorno al Grand Hotel è finito: riconsegna la chiave della camera ${h.room} alla reception.`, 5200);
      }
      return;
    }
    const room = h.room;
    this.returnHotelKey();
    g.toast(`🛎️ Check-out del Grand Hotel: hai riconsegnato la chiave della camera ${room}.`, 4200);
  }

  hotelDesk() {
    const g = this.game, d = g.dialogs, st = g.state;
    const price = hotelPrice(g.city);
    if (!this.deskNights) this.deskNights = 1;
    this.deskConfirm = false;
    const nightsWord = (k) => (k === 1 ? 'notte' : 'notti');
    const render = (msg = '') => {
      const stay = this.hotelStay();
      const n = this.deskNights;
      // Soggiorno finito con la chiave ancora in tasca: si riconsegna qui
      const old = st.hotel;
      const overKey = !stay && old && old.room && old.city === this.cityId && st.has('chiave_hotel');
      const keyBack = overKey
        ? `<div class="hotel-card hotel-return">
            <p>Il tuo soggiorno nella camera ${esc(old.room)} è finito: riconsegna qui la chiave.</p>
            <button class="btn-solid" data-act="returnkey">🔑 Riconsegna la chiave</button>
          </div>`
        : '';
      const chips = [1, 2, 3, 4, 5, 6, 7].map((k) => `<button class="chip${k === n ? ' on' : ''}" data-act="nights" data-n="${k}">${k}</button>`).join('');
      let body;
      if (stay) {
        const r = hotelRoom(stay.room);
        const left = stay.from + stay.nights - g.day;
        const out = left <= 0 ? 'Check-out oggi alle 12:00.' : left === 1 ? 'Check-out domani alle 12:00.' : `Check-out tra ${left} giorni alle 12:00.`;
        const hasKey = st.has('chiave_hotel');
        const unused = this.hotelUnused(stay), back = unused * (stay.price || price);
        const outBox = this.deskConfirm
          ? `<div class="hotel-out">
              <p>${back > 0 ? (unused === 1 ? `Confermi il check-out? Ti rimborsiamo 1 notte non goduta: ${formatMoney(back)}.` : `Confermi il check-out? Ti rimborsiamo ${unused} notti non godute: ${formatMoney(back)}.`) : 'Confermi il check-out? Le notti prenotate sono già godute: nessun rimborso.'}</p>
              <div class="hotel-out-btns">
                <button class="btn-solid" data-act="checkout">Sì, check-out</button>
                <button class="btn-ghost" data-act="nocheckout">Annulla</button>
              </div>
            </div>`
          : `<button class="btn-ghost" data-act="askout">${hasKey ? '🔑 Riconsegna la chiave · check-out' : 'Check-out'}</button>`;
        body = `<div class="hotel-card">
            <p>La tua camera è la ${esc(stay.room)} (${esc(floorName(r ? r.f : 1))}): prendi l'ascensore o le scale e apri la porta impugnando la chiave.</p>
            <p class="muted">${out}</p>
            <p class="muted">Vuoi restare di più? Scegli quante notti aggiungere.</p>
            <div class="hotel-nights">${chips}</div>
            ${d.payToggleHtml()}
            <button class="btn-solid" data-act="extend">Aggiungi ${n} ${nightsWord(n)} · ${formatMoney(price * n)}</button>
            ${hasKey ? '' : `<button class="btn-ghost" data-act="dupkey">Duplicato della chiave · ${formatMoney(HOTEL_KEY_COPY)}</button>`}
            ${outBox}
            ${msg ? `<p class="dlg-msg">${esc(msg)}</p>` : ''}
          </div>`;
      } else {
        body = `${keyBack}<div class="hotel-card">
            <p>Suite con bagno privato, salotto, letto matrimoniale e colazione inclusa · ${formatMoney(price)} a notte.</p>
            <p class="muted">Quante notti vuoi restare?</p>
            <div class="hotel-nights">${chips}</div>
            ${d.payToggleHtml()}
            <button class="btn-solid" data-act="book">Prenota ${n} ${nightsWord(n)} · ${formatMoney(price * n)}</button>
            <p class="muted">Dormire ripristina salute e stamina; sveglia alle 7:00. Check-out alle 12:00 del giorno dopo l'ultima notte.</p>
            ${msg ? `<p class="dlg-msg">${esc(msg)}</p>` : ''}
          </div>`;
      }
      d.show({
        title: '🛎️ Grand Hotel · Reception',
        subtitle: `${esc(g.city.city)} · camere e suite`,
        body,
        handlers: {
          pay: (x) => { d.payMethod = x.m; render(); },
          nights: (x) => { this.deskNights = Math.max(1, Math.min(7, Number(x.n) || 1)); render(); },
          book: () => {
            if (this.hotelStay()) return;
            const k = this.deskNights, cost = price * k;
            if (!st.payWith(cost, d.payMethod)) { audio.error(); render(d.payMethod === 'card' ? 'Saldo del conto insufficiente.' : 'Non hai abbastanza contanti.'); return; }
            const room = HOTEL_ROOMS[Math.floor(Math.random() * HOTEL_ROOMS.length)].number;
            st.hotel = { city: this.cityId, room, from: this.hotelNight(), nights: k, slept: -1, price, pay: d.payMethod === 'card' ? 'card' : 'cash' };
            st.stats.hotelNights = (st.stats.hotelNights || 0) + k;
            this.giveHotelKey();
            g.player.updateHeld(st.equipped);
            audio.cash();
            if (g.hotelSvc) g.hotelSvc.refreshRoom();
            g.toast(`🔑 Chiave della camera ${room} nell'inventario`, 3600);
            render(`Ecco la chiave della camera ${room}: la trovi nell'inventario. Buon soggiorno!`);
          },
          extend: () => {
            const s0 = this.hotelStay();
            if (!s0) return;
            const k = this.deskNights, cost = price * k;
            if (!st.payWith(cost, d.payMethod)) { audio.error(); render(d.payMethod === 'card' ? 'Saldo del conto insufficiente.' : 'Non hai abbastanza contanti.'); return; }
            s0.nights += k;
            st.stats.hotelNights = (st.stats.hotelNights || 0) + k;
            audio.cash();
            render(k === 1 ? 'Soggiorno prolungato di una notte.' : `Soggiorno prolungato di ${k} notti.`);
          },
          askout: () => { this.deskConfirm = true; render(); },
          nocheckout: () => { this.deskConfirm = false; render(); },
          checkout: () => {
            this.deskConfirm = false;
            const s0 = this.hotelStay();
            if (!s0) { render(); return; }
            const room = s0.room;
            const refund = this.returnHotelKey();
            audio.click();
            g.toast(this.bagBack ? '🛎️ Grazie per aver soggiornato al Grand Hotel! Il facchino ti riporta la valigia.' : '🛎️ Grazie per aver soggiornato al Grand Hotel!', 3600);
            render(refund > 0 ? `Check-out della camera ${room}: ti abbiamo rimborsato ${formatMoney(refund)}. Arrivederci!` : `Check-out della camera ${room}: chiave riconsegnata. Arrivederci!`);
          },
          returnkey: () => {
            const h0 = st.hotel;
            if (!h0 || !h0.room || this.hotelStay()) { render(); return; }
            const room = h0.room;
            this.returnHotelKey();
            audio.click();
            g.toast(this.bagBack ? '🛎️ Grazie per aver soggiornato al Grand Hotel! Il facchino ti riporta la valigia.' : '🛎️ Grazie per aver soggiornato al Grand Hotel!', 3600);
            render(`Chiave della camera ${room} riconsegnata. Arrivederci!`);
          },
          dupkey: () => {
            if (!this.hotelStay() || st.has('chiave_hotel')) return;
            if (!st.payWith(HOTEL_KEY_COPY, d.payMethod)) { audio.error(); render(d.payMethod === 'card' ? 'Saldo del conto insufficiente.' : 'Non hai abbastanza contanti.'); return; }
            this.giveHotelKey();
            audio.cash();
            render('Ecco una nuova chiave della camera: la trovi nell\'inventario.');
          },
        },
      });
    };
    render();
  }

  /* ---------- Autonoleggio della stazione ---------- */
  rentals() {
    return this.game.vehicles.list.filter((v) => v.rental && v.owner === 'player');
  }

  rentalLabel() {
    const n = this.rentals().length;
    return n ? `autonoleggio (${n} ${n === 1 ? 'veicolo' : 'veicoli'} a noleggio: restituzione)` : 'autonoleggio: auto, moto e Vespe a noleggio';
  }

  freeBay() {
    const S = this.station;
    for (const b of S.rentalBays) {
      const busy = this.game.vehicles.list.some((v) => Math.hypot(v.body.position.x - b.x, v.body.position.z - b.z) < 2.8);
      if (!busy) return b;
    }
    return null;
  }

  damageFee(v) {
    if (!v.rental || v.health >= 90) return 0;
    return Math.round((((100 - v.health) / 100) * v.rental.price * 4) / 5) * 5;
  }

  rentalDesk() {
    const g = this.game, d = g.dialogs, st = g.state, S = this.station;
    if (!S) return;
    const render = (msg = '') => {
      const mine = this.rentals();
      const desk = S.rentalSpot;
      const rows = RENTALS.map((r) => {
        const def = VEHICLE_MODELS[r.model];
        if (!def) return '';
        const price = rentalDayPrice(r, g.city);
        return `<div class="shop-row">
          <div class="shop-icon">${r.icon}</div>
          <div class="shop-info"><b>${esc(def.name)}</b><span>${KIND_NAMES[def.kind] || 'Veicolo'}${def.cc ? ` · ${def.cc} cc` : ''} · casco e assicurazione inclusi</span>${licenseFor(st.licenses.held, r.model).ok ? '' : `<span class="warn">Serve la ${esc(LICENSES[licenseFor(st.licenses.held, r.model).need].name)}</span>`}</div>
          <button class="btn-solid small" data-act="rent" data-m="${r.model}" ${mine.length >= 2 ? 'disabled' : ''}>Noleggia · ${formatMoney(price)}/giorno</button>
        </div>`;
      }).join('');
      const current = mine.map((v) => {
        const p = v.body.position;
        const dist = Math.round(Math.hypot(p.x - desk.x, p.z - desk.z));
        const fee = this.damageFee(v);
        const can = dist <= 90 && g.driving !== v;
        return `<div class="shop-row">
          <div class="shop-icon">🔑</div>
          <div class="shop-info"><b>${esc(v.name)}</b><span>${formatMoney(v.rental.price)}/giorno · a ${dist} m · condizioni ${Math.round(v.health)}%${fee ? ` · danni ${formatMoney(fee)}` : ''}</span></div>
          <button class="btn-ghost small" data-act="ret" data-uid="${v.uid}" ${can ? '' : 'disabled'}>${can ? 'Restituisci' : 'Riportalo qui'}</button>
        </div>`;
      }).join('');
      const away = g.vehicles.elsewhere();
      const awayRows = away.map((s) => `<div class="shop-row"><div class="shop-icon">${s.inGarage ? '🏠' : '📍'}</div><div class="shop-info"><b>${esc(s.name)}</b><span>${s.inGarage ? 'Nel garage di casa' : 'Parcheggiato'} a ${esc(cityName(s.city))}</span></div></div>`).join('');
      d.show({
        title: '🔑 Autonoleggio · Rent a car',
        subtitle: `${esc(S.name)} · si paga un giorno alla volta (alle 00:00 il giorno successivo)`,
        wide: true,
        body: `${msg ? `<p class="dlg-msg">${esc(msg)}</p>` : ''}${d.payToggleHtml()}
          <div class="shop-list">${rows}</div>
          ${current ? `<h4 class="dlg-h">I tuoi noleggi</h4><div class="shop-list">${current}</div>` : ''}
          <p class="muted">I veicoli a noleggio non entrano nel garage di casa e non si vendono: restituiscili qui (entro 90 m dal chiosco). Partendo in treno vengono restituiti alla stazione in automatico.</p>
          ${awayRows ? `<h4 class="dlg-h">I tuoi veicoli in altre città</h4><div class="shop-list">${awayRows}</div>` : ''}`,
        handlers: {
          pay: (x) => { d.payMethod = x.m; render(); },
          rent: (x) => {
            const r = RENTALS.find((y) => y.model === x.m);
            const def = r && VEHICLE_MODELS[r.model];
            if (!def) return;
            if (this.rentals().length >= 2) { render('Puoi noleggiare al massimo due veicoli alla volta.'); return; }
            // Il noleggio controlla la patente (bici e monopattini esclusi)
            const lic = licenseFor(st.licenses.held, r.model);
            if (!lic.ok) { audio.error(); render(`Per noleggiare ${def.name} serve la ${LICENSES[lic.need].name}: prenota l'esame in Motorizzazione.`); return; }
            const bay = this.freeBay();
            if (!bay) { render('Gli stalli del noleggio sono occupati: libera un posto e riprova.'); return; }
            const price = rentalDayPrice(r, g.city);
            if (!st.payWith(price, d.payMethod)) { audio.error(); render(d.payMethod === 'card' ? 'Saldo del conto insufficiente.' : 'Non hai abbastanza contanti.'); return; }
            const color = def.colors[Math.floor(Math.random() * def.colors.length)];
            const v = g.vehicles.add({ model: r.model, color, x: bay.x, z: bay.z, heading: bay.heading, owner: 'player', city: this.cityId, rental: { price, since: g.day, paid: g.day } });
            v.teleport(bay.x, bay.z, bay.heading);
            st.stats.rentals = (st.stats.rentals || 0) + 1;
            audio.cash();
            render(`${def.name}: pronto negli stalli del noleggio, sul lato ovest del piazzale. Sali con F.`);
          },
          ret: (x) => {
            const v = this.rentals().find((y) => y.uid === x.uid);
            if (!v) return;
            if (g.driving === v) { render('Scendi dal veicolo prima di restituirlo.'); return; }
            const p = v.body.position;
            if (Math.hypot(p.x - desk.x, p.z - desk.z) > 90) { render('Riporta il veicolo al piazzale della stazione per restituirlo.'); return; }
            const fee = this.damageFee(v);
            if (fee) st.cash -= fee;
            g.vehicles.remove(v);
            render(fee ? `Veicolo restituito. Addebito per i danni: ${formatMoney(fee)}.` : 'Veicolo restituito in perfette condizioni. Grazie!');
          },
        },
      });
    };
    render();
  }

  /** Alle 00:00 ogni noleggio costa un altro giorno (prima dalla carta, se basta il saldo, poi in contanti anche in debito). */
  onNewDay() {
    const g = this.game, st = g.state;
    let total = 0;
    for (const v of this.rentals()) {
      if (v.rental.paid >= g.day) continue;
      v.rental.paid = g.day;
      total += v.rental.price;
    }
    if (!total) return;
    if (st.bank.account && st.has('carta_credito') && st.bank.balance >= total) st.bank.balance -= total;
    else st.cash -= total;
    setTimeout(() => { if (!g.disposed) g.toast(`🔑 Autonoleggio: addebitati ${formatMoney(total)} per un altro giorno di noleggio.`, 3800); }, 2600);
  }

  /** Restituisce tutti i noleggi (partenza in treno o carro attrezzi): danni addebitati. */
  returnRentals(silent = false) {
    const g = this.game, st = g.state;
    let n = 0, fees = 0;
    for (const v of this.rentals()) {
      if (g.driving === v) continue;
      const fee = this.damageFee(v);
      fees += fee;
      g.vehicles.remove(v);
      n++;
    }
    if (fees) st.cash -= fees;
    if (n && !silent) g.toast(`🔑 ${n === 1 ? 'Veicolo a noleggio restituito' : `${n} veicoli a noleggio restituiti`}${fees ? ` · danni ${formatMoney(fees)}` : ''}.`, 3200);
    return n;
  }

  /**
   * Ospite che lascia la città dell'host: noleggi restituiti (danni addebitati) e biglietto non usato da questa
   * stazione rimborsato per intero, perché l'orario dei treni dell'host non vale nel tuo mondo.
   */
  leaveGuestWorld() {
    const g = this.game, st = g.state;
    const n = this.returnRentals(true);
    let back = 0;
    if (st.ticket && st.ticket.from === this.cityId && !this.trip) {
      back = Math.round(st.ticket.price || 0);
      st.cash += back;
      st.ticket = null;
      this.syncTicketItem();
    }
    const bag = !!(st.hotel && st.hotel.city === this.cityId) && this.collectHotelBag(false);
    if (n || back || bag) {
      const parts = [];
      if (n) parts.push(n === 1 ? 'veicolo a noleggio restituito' : `${n} veicoli a noleggio restituiti`);
      if (back) parts.push(`biglietto del treno rimborsato (${formatMoney(back)})`);
      if (bag) parts.push('valigia ripresa dalla camera dell\'hotel');
      setTimeout(() => toast(`🔑 Lasci la città dell'amico: ${parts.join(' · ')}.`, 4200), 1500);
    }
  }

  /* ---------- Treno in banchina: salita a bordo ---------- */
  consider(feet, consider) {
    const S = this.station;
    const g = this.game;
    if (!S || this.trip || g.driving) return;
    const t = S.boardable(feet);
    if (!t) return;
    const info = t.plan;
    const valid = this.ticketValidFor(info);
    const label = valid
      ? `salire sul treno ${info.code} ${info.num} per ${destLabel(info)} · carrozza ${valid.coach}, posto ${valid.seat}`
      : `salire sul treno ${info.code} ${info.num} per ${destLabel(info)} (senza biglietto: multa!)`;
    consider(Math.max(0, Math.abs(feet.x - t.x) - 1.2), label, () => this.board(t));
  }

  async board(train) {
    const g = this.game, S = this.station;
    if (!S || this.trip || g.transitioning || g.interior || g.driving || g.disposed) return;
    const info = train.plan;
    if (!info || info.arrivalOnly || train.phase !== 'dwell') return;
    if (g.police && g.police.wanted) {
      audio.error();
      g.toast('Sei ricercato: la Polizia Ferroviaria controlla le porte del treno!', 3200);
      return;
    }
    const st = g.state;
    // La valigia lasciata in camera parte con te
    if (st.hotel && st.hotel.bag && st.hotel.city === this.cityId) this.collectHotelBag();
    const ticket = this.ticketValidFor(info);
    const route = routeInfo(this.cityId, info.dest);
    const cls = ticket ? ticket.cls : 2;
    const trip = {
      from: this.cityId, to: info.dest, code: info.code, num: info.num, kind: info.kind, track: info.track, s: info.s,
      dep: info.dep, hours: route.hours, flight: route.flight || 0, night: !!route.night, km: route.km,
      cls, ticket: ticket ? { ...ticket } : null, other: !ticket && !!st.ticket,
      coach: ticket ? ticket.coach : 3 + (((info.s % 5) + 5) % 5), seat: ticket ? ticket.seat : null, paid: 0,
    };
    this.trip = trip;
    g.transitioning = true;
    g.hud.hidePrompt();
    if (g.tabMenu && g.tabMenu.phoneOpen) g.tabMenu.closePhone();
    if (g.convo && g.convo.isOpen) g.convo.close();
    g.player.aiming = false;
    audio.trainDoors();
    await fadeTo(1, 0.6, '#000');
    if (g.disposed) return;
    // Pseudo-porta della carrozza: se si salva durante il viaggio si riparte dal piazzale della stazione
    const door = {
      id: 'carriage', type: 'carriage', name: `${TRAIN_TYPES[info.code].name} ${info.num}`,
      x: STATION.x, z: STATION.courtZ0 + 2, nx: 0, nz: 1,
      journey: { code: info.code, cls, kind: info.kind, coach: trip.coach, seat: trip.seat },
    };
    if (!g.openInterior(door)) {
      this.trip = null;
      g.transitioning = false;
      await fadeTo(0, 0.4);
      g.toast('Le porte del treno non si aprono: riprova.', 2400);
      return;
    }
    let playing;
    try {
      this.scene = new JourneyScene(g, g.interior, trip, this);
      playing = this.scene.play();
    } catch (e) {
      console.error('[Railway] scena del viaggio', e);
      if (this.scene) { try { this.scene.dispose(); } catch (e2) { /* già smontata */ } }
      this.scene = null;
      await this.putOff(trip, true);
      return;
    }
    g.openUi('journey');
    g.renderer.compile(g.scene, g.camera);
    await fadeTo(0, 0.8);
    if (g.disposed) return;
    g.transitioning = false;
    const res = await playing;
    if (g.disposed || !this.scene) return;
    if (res === 'arrived') await this.completeTrip(trip);
    else await this.putOff(trip, true);
  }

  /** Controllo senza biglietto valido: prezzo della 2ª classe + sanzione, −Aura. Ritorna i dettagli per il capotreno. */
  applyFine(trip) {
    const g = this.game, st = g.state;
    const price = routeInfo(trip.from, trip.to).price[2];
    const fine = fareFine(price);
    const total = price + fine;
    if (st.cash >= total) st.cash -= total;
    else if (st.bank.account && st.has('carta_credito') && st.bank.balance >= total) st.bank.balance -= total;
    else st.cash -= total; // quel che manca va in debito
    st.changeAura(-PENALTIES.fareEvasionAura, 'Sul treno senza biglietto');
    st.changeHappiness(-4, 'Multa sul treno');
    st.stats.fareFines = (st.stats.fareFines || 0) + 1;
    trip.paid = total;
    audio.error();
    g.toast(`Multa sul treno: ${formatMoney(total)} (biglietto ${formatMoney(price)} + sanzione ${formatMoney(fine)}) e −${PENALTIES.fareEvasionAura} Aura.`, 5600);
    return { price, fine, total, other: trip.other };
  }

  /** Il tempo salta in avanti fino al minuto assoluto `target` (con i giorni nuovi che passano). */
  advanceTo(target) {
    const g = this.game;
    const now = absNow(g);
    if (!(target > now)) return;
    g.hour += (target - now) / 60;
    while (g.hour >= 24) {
      g.hour -= 24;
      g.newDay();
    }
  }

  async completeTrip(trip) {
    const g = this.game, st = g.state;
    g.transitioning = true;
    await fadeTo(1, 0.9, '#000');
    if (g.disposed) return;
    this.disposeScene();
    g.closeUi('journey');
    if (typeof g.onTravel !== 'function') { await this.putOff(trip, true); return; }
    // Il biglietto usato si consuma; i noleggi di questa città si restituiscono prima che passi la notte
    if (trip.ticket && st.ticket && st.ticket.from === trip.from && st.ticket.slot === trip.ticket.slot) st.ticket = null;
    this.syncTicketItem();
    this.returnRentals(true);
    this.advanceTo(trip.dep + Math.round(trip.hours * 60));
    if (trip.night) {
      st.heal(st.maxHealth);
      st.stamina = st.maxStamina;
      st.exhausted = false;
      st.stats.nightsSlept++;
      st.changeHappiness(3, 'Una notte in cuccetta');
    }
    st.stats.trips++;
    st.stats.fares += trip.paid || 0;
    const home = trip.to === this.homeId;
    st.location = { city: home ? null : trip.to, arrivedDay: g.day, arrival: { code: trip.kind === 'air' ? 'RE' : trip.code, from: trip.from } };
    st.changeHappiness(home ? 4 : 6, home ? 'Di nuovo a casa' : `In viaggio a ${cityName(trip.to)}`);
    this.trip = null;
    g.leaveInteriorImmediate();
    g.autosaver.saveNow();
    g.onTravel(g.getSaveData());
  }

  /** Il viaggio non si completa: si torna sul piazzale della stazione di partenza. */
  async putOff(trip, aborted) {
    const g = this.game;
    g.transitioning = true;
    await fadeTo(1, 0.5, '#000');
    if (g.disposed) return;
    this.disposeScene();
    g.closeUi('journey');
    this.trip = null;
    this.syncTicketItem(); // viaggio interrotto: il biglietto non è stato usato
    if (g.interior) {
      g.leaveInteriorImmediate();
      g.rig.yaw = 0;
      g.rig.pitch = 0.15;
      g.rig.targetDist = g.rig.dist = 4.6;
      g.dayCycle.update(g.hour, g.player.feet);
      g.renderer.compile(g.scene, g.camera);
    }
    await fadeTo(0, 0.6);
    g.transitioning = false;
    if (aborted) g.toast('Il viaggio è stato interrotto: sei tornato sul piazzale della stazione.', 3200);
  }

  disposeScene() {
    if (this.scene) { this.scene.dispose(); this.scene = null; }
    audio.trainCabin(0, 0);
    audio.planeCabin(0);
  }

  /* ---------- Arrivo dalla città di partenza ---------- */
  /** Binario con la prossima partenza più lontana (il treno d'arrivo resta in banchina una ventina di minuti). */
  arrivalTrack(now) {
    let best = 0, bestGap = -Infinity;
    const s0 = Math.ceil((now - RUN_MIN - 2) / SLOT_MIN);
    for (let k = 0; k < STATION.tracks.length; k++) {
      let gap = Infinity;
      for (let s = s0; s < s0 + 8; s++) {
        const info = this.station.slot(s);
        if (info.track !== k) continue;
        gap = info.dep - now;
        break;
      }
      if (gap > bestGap) { bestGap = gap; best = k; }
    }
    return best;
  }

  /** Nuova partita dopo il viaggio: il giocatore scende sulla banchina accanto al treno appena arrivato. */
  placeArrival() {
    const g = this.game, st = g.state, S = this.station;
    const a = st.location && st.location.arrival;
    if (!a) return false;
    delete st.location.arrival;
    if (!S) return false;
    const now = absNow(g);
    const track = this.arrivalTrack(now);
    S.setArrival(track, TRAIN_TYPES[a.code] ? a.code : 'EC', now);
    const sp = S.arrivalSpot(track);
    g.player.setPosition(sp.x, STATION.platH + 0.05, sp.z, sp.facing);
    g.rig.yaw = sp.facing;
    g.rig.pitch = 0.14;
    const home = !st.location.city;
    setTimeout(() => {
      if (g.disposed) return;
      audio.stationChime();
      g.showCaption(S.name, home ? `Bentornato a ${g.city.city}!` : `Benvenuto a ${g.city.city}!`,
        home ? 'Sei di nuovo a casa: i tuoi veicoli ti aspettano nel garage.' : 'Per dormire c\'è il Grand Hotel (🛎️ sulla mappa); auto, moto e Vespe a noleggio sul piazzale della stazione.', 4200);
    }, 900);
    return true;
  }

  /* ---------- Investiti dal treno (camminando sui binari) ---------- */
  checkTrainHit() {
    const g = this.game, S = this.station;
    if (!S || g.interior || g.transitioning || this.trip || g.driving || g.paradise) return;
    const f = g.player.feet;
    if (f.y > STATION.platH - 0.12) return; // sulla banchina si è al sicuro
    for (const t of S.trains) {
      if (t.phase === 'away' || !t.inWorld || Math.abs(t.speed) < 0.8) continue;
      if (Math.abs(f.x - t.x) > 1.75) continue;
      if (f.z > t.southZ + 0.9 || f.z < t.northZ - 0.9) continue;
      this.hitByTrain();
      return;
    }
  }

  async hitByTrain() {
    const g = this.game, st = g.state;
    if (g.transitioning) return;
    g.transitioning = true;
    this.hitCooldown = 6;
    audio.trainHorn(1);
    audio.crash(1);
    st.damage(70);
    st.changeHappiness(-12, 'Investito dal treno');
    st.stats.trainHits = (st.stats.trainHits || 0) + 1;
    await fadeTo(1, 0.45, '#000');
    if (g.disposed) return;
    if (g.hospital && g.hospital.door) {
      await g.hospital.admit({ reason: 'faint', bill: SERVICE_PRICES.faintBill * 2, title: 'Investito dal treno: i paramedici ti portano in barella…' });
    } else {
      const spot = g.world.doorExitSpot({ x: STATION.x, z: STATION.courtZ0 + 2, nx: 0, nz: 1 });
      g.player.setPosition(spot.x, 0.2, spot.z, spot.facing);
      await fadeTo(0, 0.6);
      g.transitioning = false;
    }
  }

  /* ---------- Loop ---------- */
  update(dt) {
    const g = this.game, S = this.station;
    if (this.bannerT > 0) {
      this.bannerT -= dt;
      if (this.bannerT <= 0 && this.banner) this.banner.classList.remove('on');
    }
    this.hotelT = (this.hotelT || 0) - dt;
    if (this.hotelT <= 0 && dt > 0) { this.hotelT = 2; this.checkHotel(); }
    if (!S) return;
    const focus = g.interior ? null : g.driving ? g.driving.position : g.player.feet;
    S.update(dt, g, focus);
    this.updateTicket(S.now);
    if (this.hitCooldown > 0) this.hitCooldown -= dt;
    else if (dt > 0) this.checkTrainHit();
    if (this.scene) this.scene.update(dt);
  }

  /** Dopo il passo della fisica: i treni seguono i corpi cinematici. */
  sync() {
    if (this.station) this.station.sync();
  }

  showBanner(text) {
    let el = this.banner;
    if (!el) {
      el = this.banner = document.createElement('div');
      el.className = 'rail-announce';
      el.setAttribute('data-notr', '');
      document.body.appendChild(el);
    }
    el.innerHTML = `<b>🔊 ${esc(tr('Annuncio'))}</b><span>${esc(text)}</span>`;
    el.classList.add('on');
    this.bannerT = 7;
  }

  hideBanner() {
    this.bannerT = 0;
    if (this.banner) this.banner.classList.remove('on');
  }

  /** App «Treni» del telefono: biglietto, prossime partenze, noleggi e veicoli rimasti in altre città. */
  phoneHtml() {
    const g = this.game, st = g.state, S = this.station;
    const now = absNow(g);
    const home = getCity(this.homeId);
    let h = `<div class="ph-card"><b>🚆 ${esc(S ? S.name : stationName(this.cityId))}</b><small>${this.cityId === this.homeId ? 'Sei nella tua città' : `In viaggio · casa a ${esc(home.city)}`}</small>
      <p class="ph-tip">Biglietti alla biglietteria o alle emettitrici dell'atrio (🚆 sulla mappa). Senza biglietto: multa e −${PENALTIES.fareEvasionAura} Aura.</p></div>`;
    if (st.ticket) h += `<div class="ph-sec">Il tuo biglietto</div>${this.ticketHtml(st.ticket)}`;
    if (S) h += `<div class="ph-sec">Prossime partenze</div><div class="rail-board mini">${this.departuresHtml(now, 5)}</div>`;
    const rent = this.rentals();
    if (rent.length) {
      h += `<div class="ph-sec">Noleggi in corso</div><div class="ph-list">${rent.map((v) => `<div class="ph-row"><span class="ph-ri">🔑</span><span class="ph-rt"><b>${esc(v.name)}</b><small>${formatMoney(v.rental.price)}/giorno · ${Math.round(v.health)}%</small></span><em>›</em></div>`).join('')}</div>`;
    }
    const away = g.vehicles.elsewhere();
    if (away.length) {
      h += `<div class="ph-sec">Veicoli in altre città</div><div class="ph-list">${away.map((s) => `<div class="ph-row"><span class="ph-ri">${s.inGarage ? '🏠' : '📍'}</span><span class="ph-rt"><b>${esc(s.name)}</b><small>${esc(cityName(s.city))}</small></span><em>›</em></div>`).join('')}</div>`;
    }
    return h;
  }

  dispose() {
    if (this.scene) { this.scene.dispose(); this.scene = null; }
    if (this.banner) { this.banner.remove(); this.banner = null; }
    audio.trainCabin(0, 0);
    audio.planeCabin(0);
    if (this.station) {
      this.station.silence();
      this.station.override = null;
      this.station.onAnnounce = null;
      this.station.onSilence = null;
    }
  }
}

/* =====================================================================
   Scena del viaggio: carrozza, paesaggio, controllo dei biglietti, volo
   ===================================================================== */
export class JourneyScene extends SceneBase {
  constructor(game, interior, trip, service) {
    super(game, interior);
    this.trip = trip;
    this.service = service;
    this.C = interior.carriage;
    this.air = trip.kind === 'air';
    const sp = RUN_SPEED[trip.code] || RUN_SPEED.EC;
    this.vis = sp.vis;
    this.kmh = sp.kmh;
    this.v = 0;
    this.mode = 'rail'; // 'rail' | 'toFlight' | 'flight'
    this.flight = false;
    this.checkDone = false;
    this.ctl = null;
    this.att = null;
    this.fired = new Set();
    this.shot = null;
    this.shotT = 0;
    this.hudT = 0;
    this.dispT = 0;
    this.sayT = 0;
    // Tempi della scena (secondi reali)
    if (this.air) {
      this.tCheck = 6; this.tArrive = 28; this.tStop = 38; this.tFlight = 41; this.tEnd = 76;
    } else {
      this.tCheck = 8; this.tArrive = 62; this.tStop = 75; this.tEnd = 77.5;
    }
    // Ora del cielo: dalla partenza all'arrivo, accelerata durante la crociera
    const H = trip.hours;
    this.H = H;
    this.h0 = (((trip.dep % 1440) + 1440) % 1440) / 60;
    this.frames = this.air
      ? [[0, 0], [this.tArrive, 0.42 / H], [this.tStop, 0.5 / H], [this.tFlight, 1.6 / H], [this.tEnd - 2, (H - 0.45) / H], [this.tEnd, 1]]
      : [[0, 0], [this.tCheck, 0.008], [this.tArrive, 0.985], [this.tStop, 1], [this.tEnd, 1]];
    this.flightCode = `SF ${100 + (trip.num % 900)}`;
    const toName = this.air ? tr(airportOf(trip.from)) : tr(stationName(trip.to));
    this.L = new Landscape(this.root, { seed: (trip.s * 31 + trip.num) >>> 0, fromName: tr(stationName(trip.from)), toName, fog: game.scene.fog });
    // Il giocatore al suo posto, accanto al finestrino; con la valigia prima la sistema sulla cappelliera
    this.lug = null;
    this.rackBag = null;
    if (game.player.luggage) {
      this.rackBag = this.makeRackBag();
      this.lug = { stage: 'stow', t0: 0, up: false, moved: false };
      this.standInAisle();
    } else this.seatPlayer(this.C.playerSeat, this.C.seatY);
    game.player.phone = false;
    this.buildHud();
    this.cut('aisle');
    this.L.setTime(this.h0, 0);
    this.drawDisplays();
  }

  /* ---------- Tempo, velocità, ora ---------- */
  progress(t) {
    const k = this.frames;
    if (t <= k[0][0]) return k[0][1];
    for (let i = 1; i < k.length; i++) {
      if (t <= k[i][0]) {
        const [t0, p0] = k[i - 1], [t1, p1] = k[i];
        return p0 + (p1 - p0) * ((t - t0) / Math.max(1e-6, t1 - t0));
      }
    }
    return k[k.length - 1][1];
  }

  hourAt(t) {
    return (this.h0 + this.progress(t) * this.H) % 24;
  }

  speedAt(t) {
    if (this.mode === 'flight') return 150;
    if (this.mode === 'toFlight') return 0;
    if (t < this.tArrive) {
      const x = Math.min(1, t / 16);
      return this.vis * x * x * (3 - 2 * x);
    }
    const T = this.tStop - this.tArrive;
    return this.vis * Math.max(0, 1 - (t - this.tArrive) / T);
  }

  remainingAt(t) {
    const T = this.tStop - this.tArrive;
    const tau = Math.min(T, Math.max(0, t - this.tArrive));
    return (this.vis * (T - tau) ** 2) / (2 * T);
  }

  /** Velocità reale del treno in m/s (per i suoni e i display). */
  realSpeed() {
    return (this.v / this.vis) * (this.kmh / 3.6);
  }

  once(key, cond, fn) {
    if (!cond || this.fired.has(key)) return;
    this.fired.add(key);
    fn();
  }

  seatPlayer(seat, seatY) {
    const g = this.game;
    g.player.setPhysicsEnabled(false);
    g.player.aiming = false;
    g.rig.firstPerson = false;
    const p = this.W(seat.x, 0, seat.z);
    p.y = seatY + 0.02 - g.player.mesh.userData.hipHeight;
    g.player.setPose('sit', p, seat.f > 0 ? 0 : Math.PI);
  }

  /** In piedi nel corridoio accanto al proprio posto, rivolto verso la cappelliera (valigia). */
  standInAisle() {
    const g = this.game, C = this.C;
    g.player.setPhysicsEnabled(false);
    g.player.aiming = false;
    g.rig.firstPerson = false;
    let x, z, f;
    if (this.flight && C.plane) {
      const s = C.plane.seat;
      x = PLANE_X;
      z = s.z;
      f = s.x < PLANE_X ? -Math.PI / 2 : Math.PI / 2;
    } else {
      const s = C.playerSeat, left = s.x < C.aisleX;
      x = C.aisleX + (left ? -0.06 : 0.06);
      z = s.z;
      f = left ? -Math.PI / 2 : Math.PI / 2;
    }
    g.player.setPose('stand', this.W(x, 0, z), f);
  }

  /** Valigia del giocatore sdraiata sulla cappelliera sopra il suo posto (nascosta finché non la ripone). */
  makeRackBag() {
    const C = this.C, s = C.playerSeat;
    const bag = makeHeldItem('suitcase');
    bag.rotation.z = Math.PI / 2; // sul fianco: 22 cm di altezza
    const holder = new THREE.Group();
    holder.add(bag);
    holder.rotation.y = Math.PI / 2; // il lato lungo segue la carrozza
    holder.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(holder);
    const side = s.x < C.aisleX ? -1 : 1;
    const rx = side * (CARRIAGE.W / 2 - 0.3);
    holder.position.set(rx - (box.min.x + box.max.x) / 2, 1.99 - box.min.y, s.z + 0.1 - (box.min.z + box.max.z) / 2);
    holder.visible = false;
    C.coach.add(holder);
    return holder;
  }

  /** Valigia: sistemata sulla cappelliera alla partenza (poi ci si siede), ripresa in mano all'arrivo. */
  updateLuggage() {
    const L = this.lug;
    if (!L || L.stage === 'seated' || L.stage === 'done') return;
    const p = this.game.player;
    const e = this.t - L.t0;
    if (L.stage === 'stow') {
      if (e > 0.3 && !L.up) { L.up = true; p.poseState = 'stow'; }
      if (e > 1.3 && !L.moved) {
        L.moved = true;
        p.setLuggage(false);
        if (this.rackBag) this.rackBag.visible = true;
        audio.luggage();
      }
      if (e > 1.75 && L.up) { L.up = false; p.poseState = null; }
      if (e > 2.35) {
        L.stage = 'seated';
        if (this.flight && this.C.plane) this.seatPlayer(this.C.plane.seat, this.C.plane.seatY);
        else this.seatPlayer(this.C.playerSeat, this.C.seatY);
      }
    } else if (L.stage === 'retrieve') {
      if (e > 0.25 && !L.up) { L.up = true; p.poseState = 'stow'; }
      if (e > 1.05 && !L.moved) {
        L.moved = true;
        if (this.rackBag) this.rackBag.visible = false;
        p.setLuggage(true);
        audio.luggage();
      }
      if (e > 1.55 && L.up) { L.up = false; p.poseState = null; }
      if (e > 2.0) L.stage = 'done';
    }
  }

  /** Arrivo: ci si alza e si riprende la valigia dalla cappelliera (o dalla cappelliera dell'aereo). */
  startRetrieve() {
    const L = this.lug;
    if (!L || L.stage !== 'seated') return;
    Object.assign(L, { stage: 'retrieve', t0: this.t, up: false, moved: false });
    this.standInAisle();
  }

  /* ---------- Inquadrature (coordinate locali della carrozza o della cabina) ---------- */
  cut(name) {
    const C = this.C;
    let pos, look;
    if (this.flight && C.plane) {
      const P = C.plane, s = P.seat;
      if (name === 'paisle') { pos = [PLANE_X + 0.05, 1.7, P.back - 0.25]; look = [PLANE_X, 1.05, P.front + 1]; }
      else if (name === 'pstow') { pos = [PLANE_X + 0.12, 1.66, s.z + 2.3]; look = [(s.x + PLANE_X) / 2, 1.35, s.z - 0.2]; }
      else if (name === 'pface') { pos = [PLANE_X + 0.25, 1.6, s.z - 1.0]; look = [s.x, 1.12, s.z]; }
      else { pos = [s.x - 0.42, 1.24, s.z + 0.12]; look = [s.x + 1.8, 0.82, s.z - 2.0]; }
    } else {
      const s = C.playerSeat, a = C.aisleX, S = C.saloon;
      if (name === 'aisle') { pos = [a + 0.12, 1.75, S - 0.6]; look = [a, 1.0, -S + 1.5]; }
      else if (name === 'stow') { pos = [a + 0.3, 1.66, s.z + 2.3]; look = [(s.x + a) / 2 - 0.1, 1.45, s.z - 0.2]; }
      else if (name === 'check') { pos = [a + 0.15, 1.62, s.z + 1.9]; look = [s.x + 0.2, 1.0, s.z - 1.8]; }
      else if (name === 'across') { pos = [a + 0.2, 1.5, s.z - 1.75]; look = [s.x, 1.05, s.z + 0.1]; }
      else { pos = [s.x + 0.42, 1.3, s.z + 0.18]; look = [s.x - 1.6, 1.0, s.z - 2.2]; }
    }
    this.shot = name;
    this.shotT = 0;
    this.setCamera(this.W(...pos), this.W(...look), true);
  }

  /** Sceglie l'inquadratura in base alla fase del viaggio. */
  direct() {
    const t = this.t;
    let want;
    if (this.mode === 'toFlight') return;
    if (this.lug && (this.lug.stage === 'stow' || this.lug.stage === 'retrieve')) {
      want = this.flight ? 'pstow' : 'stow';
    } else if (this.flight) {
      const cyc = ['pwindow', 'paisle', 'pwindow', 'pface'];
      want = cyc[Math.floor((t - this.tFlight) / 8) % cyc.length];
    } else if (this.ctl && (this.ctl.stage === 'walk' || this.ctl.stage === 'ask')) {
      want = 'check';
    } else if (t < 4) {
      want = 'aisle';
    } else if (t >= this.tArrive) {
      want = t > this.tStop - 2.5 ? 'aisle' : 'window';
    } else if (this.ctl && this.ctl.stage === 'leave') {
      want = 'window';
    } else {
      const base = this.ctlGoneT != null ? this.ctlGoneT : this.tCheck;
      const cyc = ['window', 'across', 'aisle', 'window'];
      want = t < base + 6 ? 'window' : cyc[Math.floor((t - base - 6) / 7) % cyc.length];
    }
    if (want !== this.shot) this.cut(want);
  }

  applyCamera(dt, cam) {
    super.applyCamera(dt, cam);
    // Vibrazioni del treno (o dell'aereo) e leggero rollio
    const k = this.flight ? 0.0011 : Math.min(1, this.realSpeed() / 30) * 0.0016;
    cam.position.y += Math.sin(this.t * 13.1) * k + Math.sin(this.t * 7.3) * k * 0.6;
    cam.rotateZ(Math.sin(this.t * 0.9) * (this.flight ? 0.004 : 0.0022));
  }

  /* ---------- Capotreno e controllo dei biglietti ---------- */
  spawnController(near = false) {
    const C = this.C, seat = C.playerSeat;
    const x = C.first ? C.aisleX + 0.2 : C.aisleX;
    const stopZ = seat.z - 0.3;
    const a = this.person({ shirt: 0x223a66, pants: 0x1a1d24, cap: 0x8a1020, sleeves: 'long', sex: 'm' }, x, near ? stopZ : -C.saloon + 0.4, 0);
    this.ctl = { a, x, z: near ? stopZ : -C.saloon + 0.4, stopZ, stage: 'walk', t0: 0, punched: false, verdict: false };
  }

  greeting() {
    const h = this.hourAt(this.t);
    return h >= 5 && h < 13 ? 'Buongiorno' : h >= 13 && h < 18 ? 'Buon pomeriggio' : 'Buonasera';
  }

  updateController(dt) {
    const c = this.ctl;
    if (!c || c.stage === 'gone') return;
    const a = c.a;
    const turn = (target) => { a.p.rotation.y += (target - a.p.rotation.y) * Math.min(1, dt * 6); };
    if (c.stage === 'walk') {
      c.z = Math.min(c.stopZ, c.z + 1.15 * dt);
      a.speed = 1.15;
      a.state = 'auto';
      turn(0);
      if (c.z >= c.stopZ - 0.001) {
        c.stage = 'ask';
        c.t0 = this.t;
        a.speed = 0;
        this.say('Capotreno', `${this.greeting()}, biglietto prego.`);
      }
    } else if (c.stage === 'ask') {
      a.speed = 0;
      turn(-Math.PI / 2); // verso il giocatore (lato finestrino a sinistra)
      const e = this.t - c.t0;
      if (e > 0.6 && !c.shown && this.trip.ticket) { c.shown = true; this.game.player.setHeld('ticket'); }
      if (e > 1.8 && !c.punched) {
        c.punched = true;
        a.state = 'give';
        if (this.trip.ticket) audio.ticketPunch();
      }
      if (e > 3.4 && !c.verdict) { c.verdict = true; this.verdict(); }
      if (e > 7.4) { c.stage = 'leave'; a.state = 'auto'; }
    } else if (c.stage === 'leave') {
      turn(0);
      c.z += 1.15 * dt;
      a.speed = 1.15;
      if (c.z > this.C.saloon - 0.3) {
        c.stage = 'gone';
        a.speed = 0;
        a.p.visible = false;
        this.ctlGoneT = this.t;
      }
    }
    a.p.position.copy(this.W(c.x, 0, c.z));
  }

  verdict() {
    const trip = this.trip;
    this.checkDone = true;
    if (trip.ticket) {
      trip.paid = trip.ticket.price;
      // Il capotreno ritira (e annulla) il biglietto fisico
      const g = this.game, st = g.state, n = st.count('biglietto_treno');
      if (n) st.removeItem('biglietto_treno', n);
      g.player.updateHeld(st.equipped);
      g.toast('🎫 Il capotreno ha ritirato il biglietto.', 2600);
      if (trip.cls === 1) {
        this.say('Capotreno', 'Grazie, il biglietto lo ritiro io. Benvenuto in prima classe: tra poco passa il servizio di bordo. Buon viaggio!');
        this.game.state.changeHappiness(2, 'Viaggio in prima classe');
      } else this.say('Capotreno', 'Grazie, è tutto in regola: il biglietto lo ritiro io. Buon viaggio!');
    } else {
      const f = this.service.applyFine(trip);
      this.say('Capotreno', f.other
        ? `Questo biglietto vale per un altro treno. Sono ${formatMoney(f.fine)} di sanzione più ${formatMoney(f.price)} di biglietto.`
        : `Senza biglietto? Mi dispiace: sono ${formatMoney(f.fine)} di sanzione più ${formatMoney(f.price)} di biglietto.`);
    }
  }

  /* ---------- Assistente di volo ---------- */
  updateAttendant(dt) {
    const at = this.att;
    if (!at || at.stage === 'gone') return;
    const a = at.a;
    if (at.stage === 'in') {
      at.z = Math.min(at.stop, at.z + 0.55 * dt);
      a.speed = 0.55;
      a.p.rotation.y = 0;
      if (at.z >= at.stop) { at.stage = 'serve'; at.t0 = this.t; a.speed = 0; a.state = 'give'; }
    } else if (at.stage === 'serve') {
      a.p.rotation.y += (Math.PI / 2 - a.p.rotation.y) * Math.min(1, dt * 5);
      if (this.t - at.t0 > 4.5) { at.stage = 'out'; a.state = 'auto'; }
    } else if (at.stage === 'out') {
      a.p.rotation.y += (Math.PI - a.p.rotation.y) * Math.min(1, dt * 5);
      at.z -= 0.6 * dt;
      a.speed = 0.6;
      if (at.z < this.C.plane.front + 0.4) { at.stage = 'gone'; a.p.visible = false; a.speed = 0; }
    }
    a.p.position.copy(this.W(PLANE_X, 0, at.z));
  }

  /* ---------- [E]: mostra subito il biglietto, poi salta il viaggio ---------- */
  onKey(e) {
    if (e.code !== 'KeyE' || e.repeat || this.done) return;
    e.preventDefault();
    this.skip();
  }

  skip() {
    if (this.mode === 'toFlight') return;
    if (!this.checkDone) {
      if (!this.ctl) this.spawnController(true);
      else if (this.ctl.stage === 'walk') this.ctl.z = this.ctl.stopZ;
      else if (this.ctl.stage === 'ask' && !this.ctl.verdict) this.ctl.t0 = Math.min(this.ctl.t0, this.t - 3.3);
      return;
    }
    this.clearEvents();
    if (this.flight) { this.t = Math.max(this.t, this.tEnd - (this.lug ? 2.8 : 1.2)); return; }
    if (this.ctl && this.ctl.stage !== 'gone') { this.ctl.stage = 'gone'; this.ctl.a.p.visible = false; this.ctl.a.speed = 0; }
    const target = this.air ? this.tStop + 0.2 : this.tArrive + (this.tStop - this.tArrive) * 0.72;
    if (this.t < target) this.t = target;
  }

  clearEvents() {
    const L = this.L;
    if (L.tunnel.active) { L.tunnel.active = false; L.tunnel.inside = false; L.tunnel.group.visible = false; L.darkK = 0; }
    if (L.passer.active) { L.passer.active = false; L.passer.group.visible = false; }
  }

  /* ---------- Dal treno per l'aeroporto alla cabina dell'aereo ---------- */
  async toFlight() {
    this.mode = 'toFlight';
    await fadeTo(1, 0.8, '#000');
    if (this.done || this.disposed || this.game.disposed) return;
    const C = this.C, P = C.plane;
    if (this.ctl) { this.ctl.stage = 'gone'; this.ctl.a.p.visible = false; this.ctl.a.speed = 0; }
    if (!P) { this.finish('arrived'); return; }
    C.coach.visible = false;
    P.group.visible = true;
    this.L.setFlight(true);
    this.flight = true;
    this.mode = 'flight';
    this.t = this.tFlight;
    this.seatPlayer(P.seat, P.seatY);
    // Assistente di volo che passa con il servizio di bordo
    const a = this.person({ shirt: 0x1d3f7a, pants: 0x1d3f7a, sex: 'f', sleeves: 'long' }, PLANE_X, P.front + 0.5, 0);
    this.att = { a, z: P.front + 0.5, stop: P.seat.z - 0.7, stage: 'wait', t0: 0 };
    a.p.visible = false;
    const top = this.overlay && this.overlay.querySelector('.jr-top b');
    if (top) top.textContent = `${tr('Volo')} ${this.flightCode}`;
    const badge = this.overlay && this.overlay.querySelector('.jr-badge');
    if (badge) { badge.textContent = '✈'; badge.style.background = '#1d3f7a'; }
    const route = this.overlay && this.overlay.querySelector('.jr-route');
    if (route) route.innerHTML = `<span>${esc(tr(airportOf(this.trip.from)))}</span><i>✈</i><span>${esc(tr(cityName(this.trip.to)))}</span>`;
    const seatEl = this.overlay && this.overlay.querySelector('.jr-seat');
    if (seatEl) seatEl.textContent = `${tr(classLabel(this.trip.cls, 'air'))} · ${tr('Fila')} ${10 + (this.trip.num % 20)} · ${tr('Posto')} ${'ABCDEF'[this.trip.num % 6]}`;
    this.cut('pwindow');
    this.game.renderer.compile(this.game.scene, this.game.camera);
    await fadeTo(0, 0.9);
  }

  /* ---------- Testo e voce ---------- */
  say(who, text, female = false) {
    const line = tr(text);
    if (this.sayEl) {
      this.sayEl.innerHTML = `<b>${esc(tr(who))}</b> «${esc(line)}»`;
      this.sayEl.classList.add('on');
    }
    this.sayT = Math.max(3.4, line.length * 0.07);
    speak(line, female);
  }

  /* ---------- HUD del viaggio ---------- */
  buildHud() {
    const trip = this.trip, T = TRAIN_TYPES[trip.code];
    const seatTxt = `${tr('Carrozza')} ${trip.coach} · ${trip.seat ? `${tr('Posto')} ${trip.seat}` : tr('Posto libero')} · ${tr(classLabel(trip.cls, 'rail'))}`;
    const el = this.hud(`
      <div class="jr-card">
        <div class="jr-top"><span class="jr-badge" style="background:${TRAIN_COLORS[trip.code] || '#1f5fae'}">${trip.code}</span><b data-notr>${esc(tr(T.name))} ${trip.num}</b></div>
        <div class="jr-route" data-notr><span>${esc(tr(stationName(trip.from)))}</span><i>→</i><span>${esc(this.air ? tr(airportOf(trip.from)) : destLabel({ dest: trip.to, kind: trip.kind }))}</span></div>
        <div class="jr-bar"><i></i></div>
        <div class="jr-stats">
          <span><small>Velocità</small><b class="jr-speed" data-notr>0 km/h</b></span>
          <span><small>Ora</small><b class="jr-clock" data-notr>--:--</b></span>
          <span><small>Arrivo</small><b class="jr-eta" data-notr>--:--</b></span>
        </div>
        <div class="jr-seat" data-notr>${esc(seatTxt)}</div>
      </div>
      <div class="jr-say" data-notr></div>
      <div class="jr-hint" data-notr></div>`, 'journey-hud');
    this.el = {
      fill: el.querySelector('.jr-bar i'), speed: el.querySelector('.jr-speed'), clock: el.querySelector('.jr-clock'),
      eta: el.querySelector('.jr-eta'), hint: el.querySelector('.jr-hint'),
    };
    this.sayEl = el.querySelector('.jr-say');
  }

  updateHud() {
    const E = this.el;
    if (!E) return;
    const trip = this.trip;
    const p = this.progress(this.t);
    const arr = trip.dep + trip.hours * 60;
    const days = Math.floor(arr / 1440) - Math.floor(trip.dep / 1440);
    E.fill.style.width = `${(p * 100).toFixed(1)}%`;
    const kmh = this.flight ? Math.round(842 + Math.sin(this.t * 0.21) * 9) : Math.round((this.v / this.vis) * this.kmh);
    E.speed.textContent = `${kmh} km/h`;
    E.clock.textContent = clockOf(trip.dep + p * trip.hours * 60);
    E.eta.textContent = `${clockOf(arr)}${days > 0 ? ` (+${days})` : ''}`;
    E.hint.textContent = !this.checkDone ? tr('[E] Mostra subito il biglietto') : this.flight ? tr('[E] Salta il volo') : tr('[E] Salta il viaggio');
  }

  /** Display LED sopra le porte della carrozza: treno, destinazione, ora, velocità e prossima fermata. */
  drawDisplays() {
    const C = this.C;
    if (!C.displays || this.flight) return;
    const trip = this.trip;
    const p = this.progress(this.t);
    const kmh = Math.round((this.v / this.vis) * this.kmh);
    const clock = clockOf(trip.dep + p * trip.hours * 60);
    const dest = (this.air ? tr(airportOf(trip.from)) : tr(cityName(trip.to))).toUpperCase();
    const page = Math.floor(this.t / 4) % 3;
    const line2 = page === 0 ? `${tr('Prossima fermata')}: ${dest}` : page === 1 ? `${tr('Velocità')} ${kmh} km/h` : `${tr('Carrozza')} ${trip.coach} · ${tr('Arrivo')} ${clockOf(trip.dep + trip.hours * 60)}`;
    for (const d of C.displays) {
      const g = d.canvas.getContext('2d');
      const W = d.canvas.width, H = d.canvas.height;
      g.fillStyle = '#05080f';
      g.fillRect(0, 0, W, H);
      g.textBaseline = 'middle';
      g.font = '700 22px Inter, Arial, sans-serif';
      g.fillStyle = '#ffb21c';
      g.textAlign = 'left';
      let head = `${trip.code} ${trip.num} → ${dest}`;
      while (g.measureText(head).width > W - 96 && head.length > 6) head = head.slice(0, -2);
      g.fillText(head, 10, H * 0.3);
      g.textAlign = 'right';
      g.fillText(clock, W - 10, H * 0.3);
      g.textAlign = 'left';
      g.fillStyle = '#ffd27a';
      g.font = '600 19px Inter, Arial, sans-serif';
      let l2 = line2;
      while (g.measureText(l2).width > W - 20 && l2.length > 6) l2 = l2.slice(0, -2);
      g.fillText(l2, 10, H * 0.74);
      d.tex.needsUpdate = true;
    }
  }

  /* ---------- Aggiornamento ---------- */
  update(dt) {
    if (this.done) return;
    super.update(dt);
    const t = this.t;
    const C = this.C;
    const trip = this.trip;
    if (this.mode !== 'toFlight') this.v = this.speedAt(t);
    else this.v = 0;
    // Paesaggio: scorrimento, galleria, treno incrociato, banchine
    const ev = this.L.update(dt, this.v, t);
    if (ev.tunnelIn) audio.tunnelWhoosh();
    if (ev.passBy) { audio.tunnelWhoosh(); audio.trainHorn(0.3); }
    if (!this.flight && this.mode === 'rail' && t >= this.tArrive) this.L.placeArrival(this.remainingAt(t));
    const { night } = this.L.setTime(this.hourAt(t), 0);
    const dark = Math.max(night, this.L.darkK);
    // Luci di bordo: più forti di notte e in galleria (stesso numero di luci, cambia solo l'intensità)
    for (const l of C.lights) l.intensity = this.flight ? 0 : 2.6 + 5 * dark;
    if (C.lamp) C.lamp.emissiveIntensity = 0.6 + 1.6 * dark;
    if (C.plane) {
      for (const l of C.plane.lights) l.intensity = this.flight ? 2.2 + 3 * night : 0;
      if (C.plane.lamp) C.plane.lamp.emissiveIntensity = 0.5 + 1.2 * night;
    }
    // Suoni di bordo
    if (dt > 0) {
      if (this.flight) {
        audio.trainCabin(0, 0);
        audio.planeCabin(0.55);
      } else {
        const vr = this.realSpeed();
        audio.planeCabin(0);
        audio.trainCabin(this.mode === 'toFlight' ? 0 : (0.35 + 0.65 * Math.min(1, vr / 30)) * (0.5 + 0.3 * this.L.darkK), vr);
      }
    }
    // Eventi a tempo
    if (!this.flight && this.mode === 'rail') {
      this.once('doors', t > 0.3, () => { audio.whistle(0.55); audio.trainDoors(); });
      this.once('horn', t > 1.6, () => audio.trainHorn(0.35));
      this.once('ctl', t >= this.tCheck, () => { if (!this.ctl) this.spawnController(false); });
      if (!this.air) {
        this.once('tunnel', t >= 12 && t < this.tArrive - 14, () => this.L.startTunnel());
        this.once('passer', t >= 36 && t < this.tArrive - 12, () => this.L.startPasser());
      } else this.once('passer', t >= 10 && t < this.tArrive - 8, () => this.L.startPasser());
      this.once('arrive', t >= this.tArrive, () => {
        audio.stationChime();
        if (this.air) this.say('Annuncio', `Prossima fermata: ${tr(airportOf(trip.from))}. Per i voli internazionali scendete qui.`, true);
        else this.say('Annuncio', `Signore e signori, stiamo arrivando a ${tr(stationName(trip.to))}. Grazie per aver viaggiato con noi.`, true);
      });
      this.once('brake', t >= this.tStop - 4, () => audio.trainBrake(0.5));
      if (!this.air) this.once('bag', !!this.lug && t >= this.tStop - 2.3, () => this.startRetrieve());
      this.once('stop', t >= this.tStop, () => audio.trainDoors());
      if (this.air) this.once('toFlight', t >= this.tStop + 0.5 && this.checkDone, () => { this.toFlight(); });
      else this.once('end', t >= this.tEnd, () => this.finish('arrived'));
    } else if (this.flight) {
      this.once('welcome', t >= this.tFlight + 1.5, () => {
        audio.cabinDing();
        this.say('Assistente di volo', `Signore e signori, benvenuti a bordo del volo ${this.flightCode} per ${tr(cityName(trip.to))}. Durata del volo: ${fmtDur(trip.flight)}. Buon viaggio!`, true);
      });
      this.once('service', t >= this.tFlight + 9 && this.att, () => { this.att.stage = 'in'; this.att.a.p.visible = true; });
      this.once('descent', t >= this.tEnd - 9, () => {
        audio.cabinDing();
        this.say('Comandante', `Abbiamo iniziato la discesa verso ${tr(cityName(trip.to))}. Allacciate le cinture di sicurezza.`);
      });
      this.once('pbag', !!this.lug && t >= this.tEnd - 2.6, () => this.startRetrieve());
      this.once('end', t >= this.tEnd, () => this.finish('arrived'));
    }
    this.updateLuggage();
    this.updateController(dt);
    this.updateAttendant(dt);
    this.direct();
    // Sottotitoli, HUD e display
    if (this.sayT > 0) {
      this.sayT -= dt;
      if (this.sayT <= 0 && this.sayEl) this.sayEl.classList.remove('on');
    }
    this.hudT -= dt;
    if (this.hudT <= 0) { this.hudT = 0.25; this.updateHud(); }
    this.dispT -= dt;
    if (this.dispT <= 0) { this.dispT = 0.5; this.drawDisplays(); }
  }

  dispose() {
    this.disposed = true;
    const p = this.game.player;
    p.poseState = null;
    p.setLuggage(this.game.state.has('valigia'));
    audio.trainCabin(0, 0);
    audio.planeCabin(0);
    try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch (e) { /* nessuna voce */ }
    super.dispose();
    this.ctl = null;
    this.att = null;
  }
}

