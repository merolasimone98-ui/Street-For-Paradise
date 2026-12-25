// Finestre di dialogo del gameplay: negozi, concessionario, banca, ATM, menù ristorante, scontrino, donazioni, guardaroba.
import { ITEMS, CLOTHES, CLOTH_SLOTS, VEHICLE_MODELS, MENUS, SHOP_STOCK, DRINKS, TUNING, BARBER, DEALER_STOCK, ENGINE_STAGES, HELMETS, PENALTIES, TOW_REPAIR, TAXI_FARE, itemInfo, basePrice, SERVICE_PRICES } from './items.js';
import { calendarHtml, dayInfo, formatDate, MONTHS_IT } from './calendar.js';
import { formatMoney, getCity } from './birthdata.js';
import { licenseFor, LICENSES } from './licenses.js';
import { kindIcon } from './vehicle.js';
import { $ } from './ui.js';
import { audio, bindUiSounds } from './audio.js';
import { isTypingTarget } from './input.js';
import { attachListSearch, forgetSearch, searchHasFocus } from './listsearch.js';
import { friendSlots } from './slots.js';
import { paintPapers } from './papers.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hex = (n) => '#' + n.toString(16).padStart(6, '0');

export class Dialogs {
  /**
   * @param {object} game  espone: state, ui (openUi/closeUi), toast(text), onPurchaseVehicle(model,color,delivery),
   *                       refreshOutfit(), applyAura(delta, reason), onDonate(npc, gift)
   */
  constructor(game) {
    this.game = game;
    this.root = $('dialog');
    this.box = $('dialog-box');
    this.openFlag = false;
    this.onClose = null;
    this.payMethod = 'cash';
    this._onKey = (e) => {
      if (!this.openFlag) return;
      if (e.code === 'Escape' && !this.locked) { e.preventDefault(); this.close(); }
      // Mentre scrivi nel campo «Cerca…» i tasti restano al campo (niente scorciatoie della finestra)
      if (this.keyHandler && !isTypingTarget(e.target)) this.keyHandler(e);
    };
    window.addEventListener('keydown', this._onKey);
    bindUiSounds(this.root);
    this._onClick = (e) => {
      const btn = e.target.closest('[data-act]');
      if (btn && this.handlers && this.handlers[btn.dataset.act]) this.handlers[btn.dataset.act](btn.dataset, btn);
    };
    this.root.addEventListener('click', this._onClick);
  }

  get isOpen() {
    return this.openFlag;
  }

  /** Apre la finestra: title, subtitle, html del corpo, handlers per i data-act. */
  show({ title, subtitle = '', body, handlers = {}, locked = false, wide = false, onClose = null, keyHandler = null }) {
    this.handlers = { close: () => this.close(), ...handlers };
    this.locked = locked;
    this.onClose = onClose;
    this.keyHandler = keyHandler;
    this.box.classList.toggle('wide', wide);
    // Ricerca negli elenchi: resta scritta mentre la stessa finestra si ridisegna, riparte vuota in una finestra nuova
    const searchKey = `dlg:${title}`;
    if (!this.openFlag || this.searchKey !== searchKey) forgetSearch(searchKey);
    const hadFocus = this.openFlag && this.searchKey === searchKey && searchHasFocus(this.box);
    this.searchKey = searchKey;
    this.box.innerHTML = `
      <div class="dlg-head">
        <div><div class="dlg-title">${esc(title)}</div>${subtitle ? `<div class="dlg-sub">${subtitle}</div>` : ''}</div>
        <div class="dlg-wallet">${this.walletHtml()}</div>
      </div>
      <div class="dlg-body">${body}</div>
      ${locked ? '' : '<div class="dlg-foot"><button class="btn-ghost" data-act="close">Chiudi<span class="kb-only"> [Esc]</span></button></div>'}`;
    attachListSearch(this.box.querySelector('.dlg-body'), { key: searchKey, focus: hadFocus });
    if (this.box.querySelector('canvas[data-doc]')) this.game.wallet.paintDocs(this.box); // documenti del portafoglio
    if (this.box.querySelector('canvas[data-paper]')) paintPapers(this.box); // carta d'imbarco, passaporto, certificati
    if (!this.openFlag) {
      this.openFlag = true;
      this.root.classList.remove('hidden');
      this.game.openUi('dialog');
    }
  }

  refreshWallet() {
    const w = this.box.querySelector('.dlg-wallet');
    if (w) w.innerHTML = this.walletHtml();
  }

  walletHtml() {
    const s = this.game.state;
    return `<span>Contanti <b>${formatMoney(s.cash)}</b></span>${s.bank.account ? `<span>Conto <b>${formatMoney(s.bank.balance)}</b></span>` : ''}`;
  }

  close() {
    if (!this.openFlag) return;
    this.openFlag = false;
    this.root.classList.add('hidden');
    this.box.innerHTML = '';
    this.keyHandler = null;
    if (this.searchKey) { forgetSearch(this.searchKey); this.searchKey = null; }
    const cb = this.onClose;
    this.onClose = null;
    this.game.closeUi('dialog');
    if (cb) cb();
  }

  payToggleHtml() {
    const s = this.game.state;
    if (!(s.bank.account && s.has('carta_credito'))) { this.payMethod = 'cash'; return ''; }
    return `<div class="pay-toggle">Paga con:
      <button class="chip ${this.payMethod === 'cash' ? 'on' : ''}" data-act="pay" data-m="cash">Contanti</button>
      <button class="chip ${this.payMethod === 'card' ? 'on' : ''}" data-act="pay" data-m="card">Carta</button></div>`;
  }

  /* ---------- Negozi generici ---------- */
  shop(shopId) {
    if (shopId === 'clothing') return this.clothingShop();
    const titles = { market: 'Minimarket', pharmacy: 'Farmacia', weapons: 'Armeria', bar: 'Locale "Paradise"', helmets: 'Caschi & Moto Store', pastry: 'Pasticceria', florist: 'Fiorista', tobacco: 'Tabacchi', airtobacco: 'Tabacchi · Aeroporto', perfume: 'Essenze', cheese: 'La Bottega del Latte', airmarket: `Sapori di ${this.game.city.city}` };
    const subs = {
      helmets: 'Caschi omologati per moto e scooter. Dall\'inventario [TAB] scegli "Usa in moto": lo indossi ogni volta che sali in sella e dimezza i danni nelle cadute.',
      market: 'Alimentari, bevande e articoli vari.',
      pharmacy: 'I medicinali ripristinano la salute in 3 secondi quando li usi dall\'inventario [TAB].',
      weapons: 'Il <b>cacciavite speciale</b> si trova nell\'armadietto attrezzi: serve per forzare i veicoli non tuoi.',
      bar: 'Qualcosa da bere o da mangiare al volo.',
      pastry: 'Dolci freschi ogni mattina: mangiarli dall\'inventario [TAB] mette di buon umore (+Felicità).',
      florist: 'Mazzi per ogni occasione. Portali al cimitero sulle tombe di mamma e papà e dei nonni e recita tre «L\'eterno riposo» (+5 Aura per ogni tomba, una volta a settimana).',
      tobacco: `Pacchetto di sigarette ${formatMoney(ITEMS.sigarette.price)}: ogni pacchetto comprato costa −2 Aura. Il fumo fa male a te e a chi ti sta vicino.`,
    };
    subs.airtobacco = `Giornali, dolciumi e articoli da viaggio. Ogni pacchetto di sigarette comprato costa −${PENALTIES.cigaretteAura} Aura.`;
    subs.perfume = 'Profumi e cosmetici: un regalo gradito, oppure usali dall\'inventario [TAB] per sentirti meglio.';
    subs.cheese = 'Formaggi freschi di giornata: si mangiano dall\'inventario [TAB].';
    subs.airmarket = 'Specialità, ricordi e piatti caldi della città in cui ti trovi. In un\'altra città trovi altri prodotti.';
    const render = () => {
      const list = SHOP_STOCK[shopId].map((id) => {
        const it = ITEMS[id];
        const owned = this.game.state.count(id);
        return `<div class="shop-row">
          <div class="shop-icon">${it.icon}</div>
          <div class="shop-info"><b>${esc(it.name)}</b><span>${esc(it.desc)}${it.heal ? ` · +${it.heal} salute` : ''}${it.stamina ? ` · +${it.stamina} stamina` : ''}</span></div>
          <div class="shop-owned">${owned ? `x${owned}` : ''}</div>
          <button class="btn-solid small" data-act="buy" data-id="${id}">${formatMoney(it.price)}</button>
        </div>`;
      }).join('');
      this.show({
        title: titles[shopId], subtitle: subs[shopId],
        body: this.payToggleHtml() + `<div class="shop-list">${list}</div>`,
        handlers: {
          pay: (d) => { this.payMethod = d.m; render(); },
          buy: (d) => {
            const it = ITEMS[d.id];
            if (!this.game.state.payWith(it.price, this.payMethod)) {
              this.game.toast(this.payMethod === 'card' ? 'Saldo del conto insufficiente.' : 'Non hai abbastanza contanti.');
              return;
            }
            this.game.state.addItem(d.id, 1);
            audio.cash();
            this.game.toast(`Acquistato: ${it.name}`);
            // Sigarette: un vizio che pesa sull'anima
            if (it.smoke) {
              this.game.state.changeAura(-PENALTIES.cigaretteAura, 'Hai comprato le sigarette');
              this.game.state.stats.cigarettes = (this.game.state.stats.cigarettes || 0) + 1;
              this.game.toast(`Acquistato: ${it.name} (−${PENALTIES.cigaretteAura} Aura)`, 2800);
            }
            // Il primo casco comprato viene subito impostato per la moto
            if (it.helmet && !this.game.state.helmet) {
              this.game.state.helmet = d.id;
              this.game.toast(`${it.name}: lo indosserai in sella a moto, scooter e bici.`, 3000);
            }
            render();
          },
        },
      });
    };
    render();
  }

  clothingShop() {
    const render = () => {
      const s = this.game.state;
      const bySlot = {};
      for (const [id, c] of Object.entries(CLOTHES)) (bySlot[c.slot] ||= []).push([id, c]);
      const sections = Object.entries(bySlot).map(([slot, list]) => `
        <div class="shop-section">${esc(CLOTH_SLOTS[slot])}</div>
        ${list.map(([id, c]) => {
          const owned = s.wardrobe.includes(id);
          const worn = s.outfit[slot] === id;
          return `<div class="shop-row">
            <div class="swatch" style="background:${hex(c.color)}"></div>
            <div class="shop-info"><b>${esc(c.name)}</b><span>${owned ? (worn ? 'Indossato' : 'Nell\'armadio di casa') : 'Nuovo'}</span></div>
            ${owned
              ? `<button class="btn-ghost small" disabled>${worn ? 'Indossato' : 'Nell\'armadio'}</button>`
              : `<button class="btn-solid small" data-act="buy" data-id="${id}">${formatMoney(c.price)}</button>`}
          </div>`;
        }).join('')}`).join('');
      this.show({
        title: 'Boutique abbigliamento', subtitle: 'Maglie, pantaloni, scarpe, berretti, bracciali, anelli e occhiali. I capi acquistati li indossi subito, poi li ritrovi nell\'armadio di casa.',
        wide: true,
        body: this.payToggleHtml() + `<div class="shop-list">${sections}</div>`,
        handlers: {
          pay: (d) => { this.payMethod = d.m; render(); },
          buy: (d) => {
            const c = CLOTHES[d.id];
            if (!s.payWith(c.price, this.payMethod)) { this.game.toast('Fondi insufficienti.'); return; }
            s.addItem(d.id);
            audio.cash();
            s.outfit[c.slot] = d.id;
            this.game.refreshOutfit();
            this.game.toast(`Hai comprato: ${c.name}`);
            render();
          },
        },
      });
    };
    render();
  }

  /** Armadio di casa: indossa/togli i vestiti posseduti (si apre solo a casa tua). */
  wardrobe() {
    const render = () => {
      const s = this.game.state;
      const rows = Object.entries(CLOTH_SLOTS).map(([slot, label]) => {
        const owned = s.wardrobe.filter((id) => CLOTHES[id] && CLOTHES[id].slot === slot);
        const optional = !['shirt', 'pants', 'shoes'].includes(slot);
        return `<div class="shop-section">${esc(label)}</div><div class="chips">
          ${optional ? `<button class="chip ${!s.outfit[slot] ? 'on' : ''}" data-act="set" data-slot="${slot}" data-id="">Nessuno</button>` : ''}
          ${owned.map((id) => `<button class="chip ${s.outfit[slot] === id ? 'on' : ''}" data-act="set" data-slot="${slot}" data-id="${id}"><i style="background:${hex(CLOTHES[id].color)}"></i>${esc(CLOTHES[id].name)}</button>`).join('') || '<span class="muted">Niente in questa categoria</span>'}
        </div>`;
      }).join('');
      this.show({
        title: 'Guardaroba', subtitle: 'Armadio di casa: scegli cosa indossare.', body: rows, wide: true,
        handlers: {
          set: (d) => {
            s.outfit[d.slot] = d.id || null;
            this.game.refreshOutfit();
            render();
          },
        },
      });
    };
    render();
  }

  /* ---------- Salone di bellezza / barbiere ---------- */
  /** Seduto sulla poltrona: scegli taglio, colore e barba; il barbiere lavora e il personaggio cambia aspetto. */
  barber(seat) {
    const g = this.game;
    const c = g.character;
    const female = c.sex === 'f';
    // Multiplayer: se un amico è già su questa poltrona ti siedi sull'altra; se sono occupate tutte e due aspetti
    const busy = friendSlots(g, 'bb:');
    if (busy.has(`bb:${seat.index}`)) {
      const other = ((g.interior && g.interior.seats) || []).find((s) => !busy.has(`bb:${s.index}`));
      if (!other) { g.toast('Le poltrone sono occupate: aspetta il tuo turno.', 2800); return; }
      seat = other;
    }
    g.sitAt(seat);
    g.holdSlot(`bb:${seat.index}`, 'sit');
    const pick = { style: c.hairStyle || (female ? 'long' : 'short'), color: c.hair, beard: !!c.beard };
    const orig = { ...pick };
    const P = BARBER.prices;
    const cost = () => (pick.style !== orig.style ? P.cut : 0) + (pick.color !== orig.color ? P.color : 0) + (pick.beard !== orig.beard ? P.beard : 0);
    let done = false;
    const render = (msg = '') => {
      const body = `${this.payToggleHtml()}${msg}<div class="barber-grid">
        <div class="shop-section">Taglio · ${formatMoney(P.cut)}</div>
        <div class="chips">${BARBER.styles.map(([id, label]) => `<button class="chip ${pick.style === id ? 'on' : ''}" data-act="style" data-v="${id}">${esc(label)}</button>`).join('')}</div>
        <div class="shop-section">Colore · ${formatMoney(P.color)}</div>
        <div class="chips">${BARBER.colors.map(([col, label]) => `<button class="dot ${pick.color === col ? 'on' : ''}" style="background:${hex(col)}" data-act="color" data-v="${col}" title="${esc(label)}"></button>`).join('')}</div>
        ${female ? '' : `<div class="shop-section">Stile del viso · ${formatMoney(P.beard)}</div>
        <div class="chips"><button class="chip ${!pick.beard ? 'on' : ''}" data-act="beard" data-v="0">Viso rasato</button><button class="chip ${pick.beard ? 'on' : ''}" data-act="beard" data-v="1">Barba e baffi</button></div>`}
        <div class="barber-total"><span>Totale</span><b>${formatMoney(cost())}</b></div>
        <div class="chips"><button class="btn-solid" data-act="confirm" ${cost() ? '' : 'disabled'}>Conferma e paga</button><button class="btn-ghost" data-act="leave">Alzati</button></div></div>`;
      this.show({
        title: 'Salone di bellezza', subtitle: 'Il barbiere ti mette la mantellina: scegli il nuovo look.', wide: true, body,
        onClose: () => { if (!done) g.standUp(); },
        handlers: {
          pay: (d) => { this.payMethod = d.m; render(); },
          style: (d) => { pick.style = d.v; render(); },
          color: (d) => { pick.color = Number(d.v); render(); },
          beard: (d) => { pick.beard = d.v === '1'; render(); },
          leave: () => this.close(),
          confirm: () => {
            const total = cost();
            if (!g.state.payWith(total, this.payMethod)) { render('<p class="warn">Fondi insufficienti.</p>'); return; }
            done = true;
            audio.cash();
            this.close();
            g.barberWork(pick, total);
          },
        },
      });
    };
    render();
  }

  /* ---------- Taxi: scelta della destinazione dal sedile posteriore ---------- */
  taxiDestinations(taxi, onPick, onCancel) {
    const g = this.game;
    let picked = false;
    const rows = g.taxiDestinations().map((d, i) => {
      const fare = taxi.estimate(d);
      return `<div class="shop-row"><div class="shop-icon">${d.type === 'plaza' ? '★' : '📍'}</div>
        <div class="shop-info"><b>${esc(d.name)}</b><span>Corsa stimata · ${formatMoney(fare)}</span></div>
        <button class="btn-solid small" data-act="go" data-i="${i}">Vai</button></div>`;
    }).join('');
    this.show({
      title: 'Taxi · dove la porto?',
      subtitle: `Sei seduto dietro. Il tassametro parte da ${formatMoney(TAXI_FARE.base)} e arriva al massimo a ${formatMoney(TAXI_FARE.max)}: paghi alla fine in contanti (o con la carta).`,
      wide: true,
      body: `<div class="shop-list">${rows}</div>`,
      onClose: () => { if (!picked) onCancel(); },
      handlers: {
        go: (d) => {
          picked = true;
          const door = g.taxiDestinations()[Number(d.i)];
          this.close();
          onPick(door);
        },
      },
    });
  }

  /* ---------- Offerta in chiesa (cassetta delle offerte) ---------- */
  /** Ogni offerta dà +1 Aura, al massimo 5 al giorno insieme alle candele votive; oltre il limite resta un gesto di carità. */
  churchOffering() {
    const g = this.game;
    const s = g.state;
    const MAX = PENALTIES.charityAuraMax;
    const render = (msg = '') => {
      const left = s.auraLeft('church', g.day);
      this.show({
        title: 'Cassetta delle offerte',
        subtitle: `Ogni offerta sostiene la parrocchia e i poveri: +1 Aura (oggi ancora ${left} su ${MAX}, candele votive comprese).`,
        body: `${this.payToggleHtml()}${msg}<div class="chips">${[2, 5, 10, 20, 50].map((a) => `<button class="chip" data-act="give" data-a="${a}">${formatMoney(a)}</button>`).join('')}</div>`,
        handlers: {
          pay: (d) => { this.payMethod = d.m; render(); },
          give: (d) => {
            const amount = Number(d.a);
            if (!s.payWith(amount, this.payMethod)) { render('<p class="warn">Fondi insufficienti.</p>'); return; }
            audio.cash();
            s.stats.donations++;
            s.stats.donatedMoney = (s.stats.donatedMoney || 0) + amount;
            if (s.changeAuraCapped('church', g.day, PENALTIES.offeringAura, 'Hai fatto un\'offerta in chiesa')) {
              render(`<p class="ok">Grazie per la tua offerta di ${formatMoney(amount)}. (+1 Aura)</p>`);
            } else {
              s.changeHappiness(1, 'Offerta in chiesa');
              render(`<p class="ok">Grazie per la tua generosità (${formatMoney(amount)}). Oggi hai già ricevuto il massimo di Aura da offerte e candele.</p>`);
            }
            this.refreshWallet();
          },
        },
      });
    };
    render();
  }

  /* ---------- Spacciatore nel vicolo (solo contanti) ---------- */
  dealerShop(dealer) {
    const g = this.game;
    const s = g.state;
    audio.voice(false, 5);
    const render = (msg = '') => {
      const rows = DEALER_STOCK.map((id) => {
        const it = ITEMS[id];
        return `<div class="shop-row"><div class="shop-icon">${it.icon}</div>
          <div class="shop-info"><b>${esc(it.name)}</b><span>${esc(it.desc)}</span></div>
          <div class="shop-owned">${s.count(id) ? `x${s.count(id)}` : ''}</div>
          <button class="btn-solid small danger" data-act="buy" data-id="${id}">${formatMoney(it.price)}</button></div>`;
      }).join('');
      this.show({
        title: `${dealer.name} · nel vicolo`,
        subtitle: '«Ehi… cerchi qualcosa? Solo contanti, e non hai visto niente.» Comprare sostanze illegali toglie Aura e, se qualcuno ti vede, arriva la polizia.',
        wide: true,
        body: `${msg}<div class="shop-list">${rows}</div>`,
        handlers: {
          buy: (d) => {
            const it = ITEMS[d.id];
            if (!s.pay(it.price)) { render('<p class="warn">«Niente soldi, niente roba.»</p>'); return; }
            s.addItem(d.id, 1);
            s.changeAura(-2, 'Hai comprato sostanze illegali');
            audio.cash();
            // La polizia arriva solo se un passante o un automobilista ti vede (witness.js): nel vicolo è raro
            if (g.witness.crime(1, 'Acquisto di sostanze illegali') !== 'none') {
              this.close();
              return;
            }
            render(`<p class="ok">«Affare fatto. Sparisci.» (${esc(it.name)} nell'inventario)</p>`);
            this.refreshWallet();
          },
        },
      });
    };
    render();
  }

  /* ---------- Garage di casa: officina tuning ---------- */
  /** Computer del garage: elenco dei veicoli nei box da modificare. */
  tuningGarage() {
    const g = this.game;
    const list = g.garage.vehicles();
    const icon = kindIcon;
    const rows = list.map((v) => `<div class="shop-row">
        <div class="shop-icon">${icon(v.kind)}</div>
        <div class="shop-info"><b>${esc(v.name)}</b><span>Box ${v.bay + 1} · Condizioni ${Math.round(v.health)}% · Motore stage ${v.tune.engine || 0}</span></div>
        <button class="btn-solid small" data-act="pick" data-uid="${v.uid}">Modifica</button>
      </div>`).join('') || '<p class="muted">Il garage è vuoto: compra un veicolo al concessionario (viene consegnato qui) oppure entra guidando dalla serranda.</p>';
    this.show({
      title: 'Officina tuning · garage di casa',
      subtitle: `Box occupati: ${list.length}/${g.garage.capacity}. Vernice, cerchi, vetri, assetto, neon, motore e freni.`,
      wide: true,
      body: `<div class="shop-list">${rows}</div>`,
      handlers: {
        pick: (d) => {
          const v = list.find((x) => x.uid === d.uid);
          if (v) this.tuning(v);
        },
      },
    });
  }

  /** Modifiche estetiche e meccaniche di un veicolo (prezzi proporzionati al valore del mezzo). */
  tuning(v) {
    const g = this.game;
    const s = g.state;
    // Fattore dal prezzo base del modello: TUNING.cost è già adeguato al prestigio della città (niente doppio aumento)
    const base = VEHICLE_MODELS[v.model] ? basePrice(VEHICLE_MODELS[v.model]) : 20000;
    const factor = Math.max(0.25, Math.min(2.6, Math.sqrt(base / 33500)));
    const price = (k) => Math.max(20, Math.round((TUNING.cost[k] * factor) / 10) * 10);
    const car = !v.spec.ride;
    const motor = v.kind !== 'bike' && v.kind !== 'kick'; // bici e monopattini (anche elettrici): niente motore da preparare
    const kmh = (ms) => Math.round(ms * 3.6);
    // Uno stage costa anche quelli precedenti non ancora montati
    const stageCost = (stage) => {
      let c = 0;
      for (let k = (v.tune.engine || 0) + 1; k <= stage; k++) c += price(`engine${k}`);
      return c;
    };
    const fail = () => render('<p class="warn">Fondi insufficienti per questa modifica.</p>');
    const apply = (cost, label) => {
      if (cost > 0 && !s.payWith(cost, this.payMethod)) return false;
      v.applyTune();
      audio.impactWrench();
      if (cost > 0) {
        audio.cash();
        s.changeHappiness(3, `Tuning: ${label}`);
      }
      s.vehicles = g.vehicles.serializeOwned();
      render(`<p class="ok">${esc(label)}: fatto!</p>`);
      this.refreshWallet();
      return true;
    };
    const render = (msg = '') => {
      const t = v.tune;
      const chip = (on, act, data, label, cost) => `<button class="chip ${on ? 'on' : ''}" data-act="${act}" ${data}>${label}${cost && !on ? ` · ${formatMoney(cost)}` : ''}</button>`;
      let body = `${this.payToggleHtml()}${msg}
        <div class="tune-stats">
          <span>Velocità max <b>${kmh(v.spec.maxSpeed)} km/h</b></span>
          <span>Accelerazione <b>${v.spec.accel.toFixed(1)}</b></span>
          <span>Freni <b>${v.spec.brake.toFixed(1)}</b></span>
          <span>Condizioni <b>${Math.round(v.health)}%</b></span>
        </div>
        <div class="shop-section">Vernice · ${formatMoney(price('paint'))}</div>
        <div class="chips">${TUNING.paints.map((c) => `<button class="dot ${c === v.color ? 'on' : ''}" style="background:${hex(c)}" data-act="paint" data-c="${c}" title="Vernice"></button>`).join('')}</div>
        <div class="shop-section">Cerchi · ${formatMoney(price('rims'))}</div>
        <div class="chips">${TUNING.rims.map(([c, l]) => chip((t.rims ?? null) === c, 'rims', `data-c="${c ?? ''}"`, esc(l), c === null ? 0 : price('rims'))).join('')}</div>`;
      if (car) {
        body += `<div class="shop-section">Carrozzeria</div>
          <div class="chips">
            ${chip(t.tint, 'tint', '', 'Vetri oscurati', price('tint'))}
            ${chip(t.lowered, 'lower', '', 'Assetto ribassato (+ maneggevolezza)', price('lowered'))}
          </div>
          <div class="shop-section">Neon sottoscocca · ${formatMoney(price('neon'))}</div>
          <div class="chips">${TUNING.neons.map(([c, l]) => chip((t.neon ?? null) === c, 'neon', `data-c="${c ?? ''}"`, esc(l), c === null ? 0 : price('neon'))).join('')}</div>`;
      }
      if (motor) {
        body += `<div class="shop-section">Meccanica</div>
          <div class="chips">
            ${ENGINE_STAGES.map((st, i) => chip((t.engine || 0) >= i + 1, 'engine', `data-s="${i + 1}"`, `Motore stage ${i + 1} (+${Math.round((st.speed - 1) * 100)}% velocità, +${Math.round((st.accel - 1) * 100)}% accelerazione)`, stageCost(i + 1))).join('')}
            ${chip(t.brakes, 'brakes', '', 'Freni sportivi (+22%)', price('brakes'))}
          </div>`;
      }
      this.show({
        title: `Tuning · ${v.name}`,
        subtitle: 'Le modifiche si vedono subito sul veicolo nel box e vengono salvate.',
        wide: true,
        body,
        handlers: {
          pay: (d) => { this.payMethod = d.m; render(); },
          paint: (d) => {
            const c = Number(d.c);
            if (c === v.color) return;
            const old = v.color;
            v.color = c;
            if (!apply(price('paint'), 'Riverniciatura')) { v.color = old; v.applyTune(); fail(); }
          },
          rims: (d) => {
            const c = d.c === '' ? null : Number(d.c);
            if ((v.tune.rims ?? null) === c) return;
            const old = v.tune.rims;
            v.tune.rims = c;
            if (!apply(c === null ? 0 : price('rims'), 'Cerchi')) { v.tune.rims = old; v.applyTune(); fail(); }
          },
          tint: () => {
            v.tune.tint = !v.tune.tint;
            if (!apply(v.tune.tint ? price('tint') : 0, 'Vetri')) { v.tune.tint = false; v.applyTune(); fail(); }
          },
          lower: () => {
            v.tune.lowered = !v.tune.lowered;
            if (!apply(v.tune.lowered ? price('lowered') : 0, 'Assetto')) { v.tune.lowered = false; v.applyTune(); fail(); }
          },
          neon: (d) => {
            const c = d.c === '' ? null : Number(d.c);
            if ((v.tune.neon ?? null) === c) return;
            const old = v.tune.neon;
            v.tune.neon = c;
            if (!apply(c === null ? 0 : price('neon'), 'Neon')) { v.tune.neon = old; v.applyTune(); fail(); }
          },
          engine: (d) => {
            const stage = Number(d.s);
            if ((v.tune.engine || 0) >= stage) return;
            const cost = stageCost(stage);
            const old = v.tune.engine || 0;
            v.tune.engine = stage;
            if (!apply(cost, `Motore stage ${stage}`)) { v.tune.engine = old; v.applyTune(); fail(); }
          },
          brakes: () => {
            if (v.tune.brakes) return;
            v.tune.brakes = true;
            if (!apply(price('brakes'), 'Freni sportivi')) { v.tune.brakes = false; v.applyTune(); fail(); }
          },
        },
      });
    };
    render();
  }

  /* ---------- Concessionario: ritiro dell'usato ---------- */
  sellVehicle() {
    const g = this.game;
    const render = (msg = '') => {
      // I veicoli a noleggio non sono tuoi: si restituiscono alla stazione
      const list = g.vehicles.list.filter((v) => (v.owner === 'player' || v.owner === 'stolen') && !v.rental);
      const rows = list.map((v) => {
        const offer = g.vehicleSellPrice(v);
        const stolen = v.owner === 'stolen';
        return `<div class="shop-row">
          <div class="shop-icon">${kindIcon(v.kind)}</div>
          <div class="shop-info"><b>${esc(v.name)}</b><span>Condizioni: <b class="${v.health < 40 ? 'warn' : ''}">${Math.round(v.health)}%</b> · a ${Math.round(Math.hypot(v.body.position.x - g.mapPosition().x, v.body.position.z - g.mapPosition().z))} m${stolen ? ' · <span class="warn">rubato</span>' : ''}</span></div>
          ${stolen ? '<span class="muted">Senza documenti</span>' : `<button class="btn-solid small" data-act="sell" data-uid="${v.uid}">Vendi · ${formatMoney(offer)}</button>`}
        </div>`;
      }).join('') || '<p class="muted">Non possiedi veicoli da vendere.</p>';
      this.show({
        title: 'Ritiro usato · valutazione',
        subtitle: 'Offerta in base al listino (55%) e allo stato del mezzo. I veicoli rubati non si possono vendere.',
        wide: true,
        body: `${msg}<div class="shop-list">${rows}</div>`,
        handlers: {
          sell: (d) => {
            const v = g.vehicles.list.find((x) => x.uid === d.uid);
            if (!v) return;
            const offer = g.vehicleSellPrice(v);
            g.sellVehicle(v);
            audio.cash();
            render(`<p class="ok">Venduto: ${esc(v.name)} per ${formatMoney(offer)}.</p>`);
            this.refreshWallet();
          },
        },
      });
    };
    render();
  }

  /** Officina (fuori turno): il meccanico ripara i tuoi veicoli a pagamento. */
  repairShop() {
    const g = this.game;
    const render = (msg = '') => {
      const list = g.vehicles.list.filter((v) => (v.owner === 'player' || v.owner === 'stolen') && v.health < 99.5);
      const rows = list.map((v) => {
        const cost = g.repairCost(v);
        return `<div class="shop-row">
          <div class="shop-icon">${kindIcon(v.kind)}</div>
          <div class="shop-info"><b>${esc(v.name)}</b><span>Salute del veicolo: <b class="${v.health < 40 ? 'warn' : ''}">${Math.round(v.health)}%</b>${v.broken ? ' · <span class="warn">in panne</span>' : ''}</span>${g.insurance.kasko(v.uid) ? '<span class="doc-ok">Kasko: paghi solo il 20%</span>' : ''}</div>
          <button class="btn-solid small" data-act="fix" data-uid="${v.uid}">Ripara · ${formatMoney(cost)}</button>
        </div>`;
      }).join('') || '<p class="muted">Tutti i tuoi veicoli sono in perfette condizioni.</p>';
      // Veicoli portati qui dal carro attrezzi dopo un incidente con ricovero: si ritirano riparati pagando
      // (ogni città ha la sua officina: qui solo quelli di questa città; i vecchi salvataggi sono della città natale)
      const homeId = g.homeCity ? g.homeCity.id : g.city.id;
      const elsewhere = g.state.impound.filter((t) => (t.city || homeId) !== g.city.id);
      // Motivo del deposito: incidente con ricovero, carro attrezzi chiamato dal telefono, sequestro al posto di blocco
      const towed = g.state.impound.map((t, i) => {
        if ((t.city || homeId) !== g.city.id) return '';
        const lic = t.reason === 'seized' ? licenseFor(g.state.licenses.held, t.model) : { ok: true };
        const why = t.reason === 'seized'
          ? `Sotto sequestro dopo il posto di blocco: per ritirarlo serve la ${esc(LICENSES[lic.need] ? LICENSES[lic.need].name : 'patente')}.`
          : t.reason === 'tow' ? 'Portato qui dal carro attrezzi: riparato e pronto davanti all\'officina.'
            : 'Recuperato dal carro attrezzi dopo l\'incidente: riparato e pronto davanti all\'officina.';
        const btn = lic.ok
          ? `<button class="btn-solid small" data-act="redeem" data-i="${i}">Ritira · ${formatMoney(t.cost)}</button>`
          : `<button class="btn-solid small" disabled>Serve la ${esc(lic.need)}</button>`;
        return `<div class="shop-row">
          <div class="shop-icon">${t.reason === 'seized' ? '🚔' : '🚚'}</div>
          <div class="shop-info"><b>${esc(t.name)}</b><span>${why}</span></div>
          ${btn}
        </div>`;
      }).join('') + (elsewhere.length ? `<p class="muted">In deposito in altre città: ${elsewhere.map((t) => `${esc(t.name)} (${esc(getCity(t.city || homeId).city)})`).join(', ')}.</p>` : '');
      const plates = g.plates.shopHtml(esc, kindIcon);
      this.show({
        title: 'Officina · accettazione',
        subtitle: 'Il meccanico ripara carrozzeria e motore: il veicolo torna come nuovo ovunque sia parcheggiato.',
        body: this.payToggleHtml() + msg + plates + (towed ? `<div class="shop-section">Veicoli in deposito</div><div class="shop-list">${towed}</div>` : '') + (towed || plates ? '<div class="shop-section">Riparazioni</div>' : '') + `<div class="shop-list">${rows}</div>`,
        handlers: {
          pay: (d) => { this.payMethod = d.m; render(); },
          // Targa ritirata all'agenzia (con te o nel cruscotto): il meccanico la avvita al portatarga
          plate: (d) => {
            if (!g.plates.jobs().some((j) => j.uid === d.uid && j.here && j.at !== 'none')) { render(); return; }
            if (!g.state.payWith(SERVICE_PRICES.plateMount, this.payMethod)) { render('<p class="warn">Fondi insufficienti.</p>'); return; }
            const name = g.plates.fit(d.uid);
            audio.cash();
            render(`<p class="ok"><b>${esc(name)}</b>: <span>targa montata davanti e dietro. Ora puoi circolare in regola.</span></p>`);
            this.refreshWallet();
          },
          redeem: (d) => {
            const t = g.state.impound[Number(d.i)];
            if (!t) return;
            if (t.reason === 'seized' && !licenseFor(g.state.licenses.held, t.model).ok) { render('<p class="warn">Senza la patente giusta il veicolo resta sotto sequestro.</p>'); return; }
            if (!g.state.payWith(t.cost, this.payMethod)) { render('<p class="warn">Fondi insufficienti.</p>'); return; }
            g.redeemImpounded(Number(d.i));
            audio.cash();
            audio.impactWrench();
            render(`<p class="ok">${esc(t.name)} è pronto davanti all'officina, come nuovo.</p>`);
            this.refreshWallet();
          },
          fix: (d) => {
            const v = g.vehicles.list.find((x) => x.uid === d.uid);
            if (!v) return;
            const cost = g.repairCost(v);
            if (!g.state.payWith(cost, this.payMethod)) { render('<p class="warn">Fondi insufficienti.</p>'); return; }
            g.insurance.claim(v.uid, v.name, cost);
            v.repair();
            audio.cash();
            audio.screwdriver();
            render(`<p class="ok">${esc(v.name)} riparato!</p>`);
            this.refreshWallet();
          },
        },
      });
    };
    render();
  }

  /* ---------- Banca (sportello) ---------- */
  bank() {
    const s = this.game.state;
    const render = (msg = '') => {
      if (!s.bank.account) {
        this.show({
          title: 'Banca · sportello', subtitle: 'Apri un conto corrente e ritira la tua carta di credito.',
          body: `${msg}<p>Aprire un conto è gratuito. Riceverai una <b>carta di credito</b> con un <b>PIN casuale a 4 cifre</b>: memorizzalo, ti servirà agli ATM.</p>
            <button class="btn-solid" data-act="open">Apri il conto e ritira la carta</button>`,
          handlers: {
            open: () => {
              s.bank.account = true;
              s.bank.pin = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
              s.addItem('carta_credito', 1);
              this.game.toast('Conto aperto: hai ricevuto la carta di credito.');
              render(`<div class="pin-reveal">Il tuo PIN è <b>${s.bank.pin}</b><span>Lo trovi anche nelle Note del telefono [TAB].</span></div>`);
            },
          },
        });
        return;
      }
      const amounts = [20, 50, 100, 500, 1000];
      this.show({
        title: 'Banca · sportello', subtitle: `Conto corrente intestato a te · Carta ${s.has('carta_credito') ? 'attiva' : 'non presente'}`,
        body: `${msg}
          <div class="shop-section">Deposita contanti</div>
          <div class="chips">${amounts.map((a) => `<button class="chip" data-act="dep" data-a="${a}">${formatMoney(a)}</button>`).join('')}<button class="chip" data-act="dep" data-a="all">Tutto</button></div>
          <div class="shop-section">Preleva</div>
          <div class="chips">${amounts.map((a) => `<button class="chip" data-act="wd" data-a="${a}">${formatMoney(a)}</button>`).join('')}</div>
          ${s.has('carta_credito') ? '' : '<div class="shop-section">Carta</div><button class="btn-solid" data-act="newcard">Richiedi una nuova carta (nuovo PIN)</button>'}`,
        handlers: {
          dep: (d) => {
            const a = d.a === 'all' ? s.cash : Number(d.a);
            if (a <= 0 || s.cash < a) { render('<p class="warn">Contanti insufficienti.</p>'); return; }
            s.cash -= a; s.bank.balance += a; render(`<p class="ok">Depositati ${formatMoney(a)}.</p>`);
          },
          wd: (d) => {
            const a = Number(d.a);
            if (s.bank.balance < a) { render('<p class="warn">Saldo insufficiente.</p>'); return; }
            s.bank.balance -= a; s.cash += a; render(`<p class="ok">Prelevati ${formatMoney(a)}.</p>`);
          },
          newcard: () => {
            s.bank.pin = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
            s.addItem('carta_credito', 1);
            render(`<div class="pin-reveal">Nuovo PIN: <b>${s.bank.pin}</b></div>`);
          },
        },
      });
    };
    render();
  }

  /* ---------- ATM con PIN a 4 cifre ---------- */
  atm() {
    const s = this.game.state;
    if (!s.bank.account || !s.has('carta_credito')) {
      this.message('Bancomat', 'Ti serve una carta di credito: apri un conto allo sportello della banca.');
      return;
    }
    let pin = '';
    let tries = 0;
    const keypad = (msg) => {
      this.show({
        title: 'Bancomat', subtitle: 'Inserisci il PIN della carta (tastiera numerica o mouse).',
        body: `${msg || ''}<div class="pin-display">${'●'.repeat(pin.length)}${'○'.repeat(4 - pin.length)}</div>
          <div class="keypad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-act="k" data-n="${n}">${n}</button>`).join('')}
          <button data-act="del">⌫</button><button data-act="k" data-n="0">0</button><button data-act="ok" class="ok">OK</button></div>`,
        handlers: {
          k: (d) => { if (pin.length < 4) { pin += d.n; keypad(msg); } },
          del: () => { pin = pin.slice(0, -1); keypad(msg); },
          ok: () => check(),
        },
        keyHandler: (e) => {
          const m = /^(Digit|Numpad)(\d)$/.exec(e.code);
          if (m && pin.length < 4) { pin += m[2]; keypad(msg); }
          else if (e.code === 'Backspace') { pin = pin.slice(0, -1); keypad(msg); }
          else if (e.code === 'Enter' || e.code === 'NumpadEnter') check();
        },
      });
    };
    const check = () => {
      if (pin.length < 4) return;
      if (pin === s.bank.pin) { menu(); return; }
      tries++;
      pin = '';
      if (tries >= 3) { this.message('Bancomat', 'PIN errato per 3 volte: operazione annullata. Il PIN è nelle Note del telefono [TAB].'); return; }
      keypad(`<p class="warn">PIN errato (${tries}/3).</p>`);
    };
    const menu = (msg = '') => {
      const amounts = [20, 50, 100, 200, 500];
      this.show({
        title: 'Bancomat', subtitle: `Saldo disponibile: <b>${formatMoney(s.bank.balance)}</b>`,
        body: `${msg}<div class="shop-section">Preleva</div>
          <div class="chips">${amounts.map((a) => `<button class="chip" data-act="wd" data-a="${a}">${formatMoney(a)}</button>`).join('')}</div>
          <div class="shop-section">Deposita</div>
          <div class="chips">${amounts.map((a) => `<button class="chip" data-act="dep" data-a="${a}">${formatMoney(a)}</button>`).join('')}<button class="chip" data-act="dep" data-a="all">Tutti i contanti</button></div>`,
        handlers: {
          wd: (d) => {
            const a = Number(d.a);
            if (s.bank.balance < a) { menu('<p class="warn">Saldo insufficiente.</p>'); return; }
            s.bank.balance -= a; s.cash += a; menu(`<p class="ok">Prelevati ${formatMoney(a)}.</p>`);
          },
          dep: (d) => {
            const a = d.a === 'all' ? s.cash : Number(d.a);
            if (a <= 0 || s.cash < a) { menu('<p class="warn">Contanti insufficienti.</p>'); return; }
            s.cash -= a; s.bank.balance += a; menu(`<p class="ok">Depositati ${formatMoney(a)}.</p>`);
          },
        },
      });
    };
    keypad();
  }

  /* ---------- Ristorante: menù e scontrino ---------- */
  restaurantMenu(menuKey, onOrder, onCancel) {
    const menu = MENUS[menuKey];
    const qty = {};
    const render = () => {
      const cats = [...new Set(menu.items.map((i) => i.cat))];
      const total = menu.items.reduce((t, i) => t + (qty[i.id] || 0) * i.price, 0);
      const body = cats.map((c) => `<div class="shop-section">${esc(c)}</div>${menu.items.filter((i) => i.cat === c).map((i) => `
        <div class="shop-row menu-row">
          <div class="shop-info"><b>${esc(i.name)}</b><span>+${i.heal} salute</span></div>
          <div class="price">${formatMoney(i.price)}</div>
          <div class="stepper"><button data-act="minus" data-id="${i.id}">−</button><b>${qty[i.id] || 0}</b><button data-act="plus" data-id="${i.id}">+</button></div>
        </div>`).join('')}`).join('');
      this.show({
        title: menu.title, subtitle: 'Il cameriere aspetta la tua ordinazione. Il conto arriva a fine pasto.',
        wide: true,
        body: `<div class="shop-list">${body}</div><div class="order-bar"><span>Totale ordine <b>${formatMoney(total)}</b></span>
          <button class="btn-ghost" data-act="cancel">Non ordino</button>
          <button class="btn-solid" data-act="order" ${total ? '' : 'disabled'}>Ordina</button></div>`,
        handlers: {
          plus: (d) => { qty[d.id] = Math.min(5, (qty[d.id] || 0) + 1); render(); },
          minus: (d) => { qty[d.id] = Math.max(0, (qty[d.id] || 0) - 1); render(); },
          cancel: () => { this.onClose = null; this.close(); onCancel(); },
          order: () => {
            const items = menu.items.filter((i) => qty[i.id]).map((i) => ({ ...i, qty: qty[i.id] }));
            this.onClose = null;
            this.close();
            onOrder(items);
          },
        },
        onClose: () => onCancel(),
      });
    };
    render();
  }

  /** Scontrino con tasto Paga (scala dal portafoglio, cioè dai contanti). */
  /**
   * Scontrino al tavolo. opts.friends = amici seduti allo stesso tavolo con il conto aperto ({ id, name, amount }):
   * con opts.onTreat compare «Offri a tutto il tavolo» (paghi il tuo ordine e le loro quote, in contanti).
   */
  receipt(title, items, onPaid, onCannotPay, opts = {}) {
    const total = items.reduce((t, i) => t + i.price * i.qty, 0);
    const now = new Date();
    const lines = items.map((i) => `<div class="rc-line"><span>${i.qty} × ${esc(i.name)}</span><span>${formatMoney(i.price * i.qty)}</span></div>`).join('');
    const friends = opts.onTreat ? (opts.friends || []).filter((f) => f.amount > 0) : [];
    const tableTotal = total + friends.reduce((t, f) => t + f.amount, 0);
    const cash = this.game.state.cash;
    const treat = friends.length ? `
        <div class="rc-treat">
          <div class="shop-section">Al tuo tavolo</div>
          ${friends.map((f) => `<div class="rc-line"><span><b data-notr>${esc(f.name)}</b></span><span>${formatMoney(f.amount)}</span></div>`).join('')}
          <div class="rc-line tot"><span>Tutto il tavolo</span><span>${formatMoney(tableTotal)}</span></div>
          <button class="btn-solid wide rc-treat-btn" data-act="treat" ${cash < tableTotal ? 'disabled' : ''}>🍷 Offri a tutto il tavolo (${formatMoney(tableTotal)})</button>
          ${cash < tableTotal ? '<p class="muted">Non hai abbastanza contanti per offrire a tutti.</p>' : ''}
        </div>` : '';
    this.show({
      title: 'Il conto', subtitle: friends.length ? 'Paga il tuo ordine oppure offri il pasto a tutto il tavolo.' : 'Il cameriere ti porta lo scontrino.',
      locked: true,
      body: `<div class="receipt">
          <div class="rc-head">${esc(title)}<span>Scontrino n. ${Math.floor(1000 + Math.random() * 9000)} · ${now.toLocaleDateString('it-IT')} ${now.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}</span></div>
          ${lines}
          <div class="rc-line tot"><span>TOTALE</span><span>${formatMoney(total)}</span></div>
          <div class="rc-foot">Grazie e arrivederci!</div>
        </div>
        <p class="muted">Contanti nel portafoglio: <b>${formatMoney(cash)}</b></p>
        <button class="btn-solid wide" data-act="pay">${friends.length ? `Paga solo il tuo ordine (${formatMoney(total)})` : `Paga ${formatMoney(total)}`}</button>
        ${treat}`,
      handlers: {
        pay: () => {
          if (this.game.state.pay(total)) {
            this.close();
            onPaid(total);
          } else {
            this.close();
            onCannotPay(total);
          }
        },
        treat: () => {
          if (!friends.length || !this.game.state.pay(tableTotal)) { this.game.toast('Non hai abbastanza contanti per offrire a tutti.', 2200); audio.error(); return; }
          this.close();
          opts.onTreat(tableTotal, friends);
        },
      },
    });
  }

  /* ---------- Donazioni ai barboni (o a chi ne ha bisogno) ---------- */
  donate(npc) {
    const s = this.game.state;
    const render = (msg = '') => {
      const giftable = s.inventory.filter((i) => i.id !== 'telefono' && !itemInfo(i.id).noGift && ['cibo', 'medicinali', 'varie'].includes(itemInfo(i.id).cat));
      const clothes = s.wardrobe.filter((id) => !Object.values(s.outfit).includes(id));
      const vehicles = this.game.ownedVehicles();
      const left = s.auraLeft('homeless', this.game.day);
      this.show({
        title: `Aiuta ${npc.name}`, subtitle: left > 0 ? `Ogni dono fatto con il cuore fa crescere la tua Aura (oggi ancora ${left.toLocaleString('it-IT')} su ${PENALTIES.charityAuraMax}).` : 'Oggi hai già ricevuto il massimo di Aura dai doni: chi aiuti ti ringrazia lo stesso.',
        wide: true,
        body: `${msg}
          <div class="shop-section">Soldi</div>
          <div class="chips">${[2, 5, 10, 20, 50, 100].map((a) => `<button class="chip" data-act="money" data-a="${a}" ${s.cash < a ? 'disabled' : ''}>${formatMoney(a)}</button>`).join('')}</div>
          <div class="shop-section">Cibo, medicinali e oggetti (sacco a pelo, tenda, coperta…)</div>
          <div class="chips">${giftable.map((i) => { const info = itemInfo(i.id); return `<button class="chip" data-act="item" data-id="${i.id}">${info.icon} ${esc(info.name)} <small>x${i.qty}</small></button>`; }).join('') || '<span class="muted">Niente da donare nell\'inventario.</span>'}</div>
          <div class="shop-section">Vestiti non indossati</div>
          <div class="chips">${clothes.map((id) => `<button class="chip" data-act="cloth" data-id="${id}"><i style="background:${hex(CLOTHES[id].color)}"></i>${esc(CLOTHES[id].name)}</button>`).join('') || '<span class="muted">Nessun vestito libero.</span>'}</div>
          <div class="shop-section">Veicoli</div>
          <div class="chips">${vehicles.map((v) => `<button class="chip" data-act="veh" data-uid="${v.uid}">${esc(v.name)}</button>`).join('') || '<span class="muted">Non possiedi veicoli.</span>'}</div>`,
        handlers: {
          money: (d) => {
            const a = Number(d.a);
            if (!s.pay(a)) return;
            this.game.onDonate(npc, { kind: 'money', amount: a });
            render(`<p class="ok">"${esc(this.game.thanks())}"</p>`);
          },
          item: (d) => {
            if (!s.removeItem(d.id, 1)) return;
            this.game.onDonate(npc, { kind: 'item', id: d.id });
            render(`<p class="ok">"${esc(this.game.thanks())}"</p>`);
          },
          cloth: (d) => {
            s.removeItem(d.id);
            this.game.onDonate(npc, { kind: 'cloth', id: d.id });
            render(`<p class="ok">"${esc(this.game.thanks())}"</p>`);
          },
          veh: (d) => {
            this.game.onDonate(npc, { kind: 'vehicle', uid: d.uid });
            render(`<p class="ok">"${esc(this.game.thanks())}"</p>`);
          },
        },
      });
    };
    render();
  }

  /* ---------- Bar "Paradise": bevande consumate sul momento ---------- */
  barMenu(onDrink) {
    const s = this.game.state;
    const render = () => {
      const cats = ['Analcolici', 'Alcolici'];
      const body = cats.map((c) => `<div class="shop-section">${c}</div>${DRINKS.filter((d) => d.cat === c).map((d) => `
        <div class="shop-row">
          <div class="swatch" style="background:#${d.color}"></div>
          <div class="shop-info"><b>${esc(d.name)}</b><span>${d.alcohol ? `Alcol: +${d.alcohol}% ubriachezza` : 'Senza alcol'}${d.stamina ? ` · +${d.stamina} stamina` : ''}</span></div>
          <div class="shop-owned"></div>
          <button class="btn-solid small" data-act="drink" data-id="${d.id}">${formatMoney(d.price)}</button>
        </div>`).join('')}`).join('');
      this.show({
        title: 'Locale "Paradise" · bancone',
        subtitle: `Il barista prepara il drink e lo bevi subito.${s.drunk > 0 ? ` Ubriachezza attuale: <b>${Math.round(s.drunk)}%</b> (oltre il 50% svieni).` : ''}`,
        body: this.payToggleHtml() + `<div class="shop-list">${body}</div>`,
        handlers: {
          pay: (d) => { this.payMethod = d.m; render(); },
          drink: (d) => {
            const drink = DRINKS.find((x) => x.id === d.id);
            const why = this.game.meal.whyNot(drink.id, true); // mentre mangi o bevi non si paga a vuoto
            if (why) { this.game.toast(why, 2000); return; }
            if (!s.payWith(drink.price, this.payMethod)) { this.game.toast('Fondi insufficienti.'); return; }
            audio.cash();
            this.close();
            onDrink(drink);
          },
        },
      });
    };
    render();
  }

  /* ---------- Calendario liturgico sfogliabile ---------- */
  calendar(today) {
    let y = today.getFullYear(), m = today.getMonth();
    const render = () => {
      const info = dayInfo(today);
      this.show({
        title: `${MONTHS_IT[m]} ${y}`,
        subtitle: `Oggi: <b>${formatDate(today, true)}</b>${info.feast ? ` · <span class="red">${esc(info.feast)}</span>` : info.sunday ? ' · <span class="red">Domenica</span>' : ''}`,
        wide: true,
        body: `<div class="cal-nav"><button class="btn-ghost small" data-act="prev">‹ Mese precedente</button><button class="btn-ghost small" data-act="today">Oggi</button><button class="btn-ghost small" data-act="next">Mese successivo ›</button></div>${calendarHtml(y, m, today)}`,
        handlers: {
          prev: () => { m--; if (m < 0) { m = 11; y--; } render(); },
          next: () => { m++; if (m > 11) { m = 0; y++; } render(); },
          today: () => { y = today.getFullYear(); m = today.getMonth(); render(); },
        },
      });
    };
    render();
  }

  /* ---------- Case in vendita ---------- */
  houseForSale(door, { onBuy, onVisit }) {
    const h = door.house;
    const s = this.game.state;
    const owned = s.houses.includes(h.id);
    const render = (msg = '') => {
      this.show({
        title: owned ? 'La tua casa' : (h.kind === 'villetta' ? 'Villetta in vendita' : 'Casa in vendita'),
        subtitle: owned ? 'È tua: puoi entrare, dormire e consultare il calendario.' : `${h.kind === 'villetta' ? 'Villetta indipendente con giardino' : 'Casa a due piani'} · Quartiere residenziale`,
        body: `${msg}<div class="house-card"><div class="house-ico">${h.kind === 'villetta' ? '🏡' : '🏠'}</div>
          <div><div class="house-price">${formatMoney(h.price)}</div><div class="muted">Pagamento in contanti o con carta (dal conto)</div></div></div>
          ${this.payToggleHtml()}
          <div class="dlg-buttons">
            <button class="btn-ghost" data-act="visit">${owned ? 'Entra' : 'Visita la casa'}</button>
            ${owned ? '' : `<button class="btn-solid" data-act="buy">Compra per ${formatMoney(h.price)}</button>`}
          </div>`,
        handlers: {
          pay: (d) => { this.payMethod = d.m; render(); },
          visit: () => { this.close(); onVisit(); },
          buy: () => {
            if (!s.payWith(h.price, this.payMethod)) { render('<p class="warn">Fondi insufficienti per questa casa.</p>'); return; }
            audio.cash();
            this.close();
            onBuy();
          },
        },
      });
    };
    render();
  }

  /** Viale degli Illustri: scheda di un personaggio famoso sepolto in città (il luogo reale resta nella lingua del posto). */
  famousGrave(g) {
    this.show({
      title: g.name,
      subtitle: `${esc(g.years)} · ${esc(g.role)}`,
      body: `<div class="grave-card">
        <p class="grave-bio">${esc(g.bio)}</p>
        <p class="grave-place"><span>Luogo di sepoltura</span> <b data-notr>${esc(g.place)}</b></p>
      </div>`,
    });
  }

  /** Messaggio semplice con pulsanti. */
  message(title, text, buttons = null) {
    const handlers = {};
    const btns = (buttons || [{ label: 'OK', primary: true }]).map((b, i) => {
      handlers['b' + i] = () => { this.close(); if (b.onClick) b.onClick(); };
      return `<button class="${b.primary ? 'btn-solid' : 'btn-ghost'}" data-act="b${i}">${esc(b.label)}</button>`;
    }).join('');
    this.show({ title, body: `<p>${text}</p><div class="dlg-buttons">${btns}</div>`, handlers });
  }

  dispose() {
    window.removeEventListener('keydown', this._onKey);
    this.root.removeEventListener('click', this._onClick);
    this.handlers = null;
    this.openFlag = false;
    this.root.classList.add('hidden');
    this.box.innerHTML = '';
  }
}
