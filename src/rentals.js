// Autonoleggio dell'aeroporto e della stazione: i veicoli sono parcheggiati davvero davanti al chiosco. Si sceglie dal
// banco oppure direttamente dal veicolo esposto con [E]: l'auto noleggiata è proprio quella che avevi davanti e lo stallo
// resta vuoto finché non la riporti. Si paga un giorno alla volta, al massimo due noleggi insieme, serve la patente giusta;
// si restituisce a uno qualsiasi dei due autonoleggi della città (entro RETURN_RANGE metri dal chiosco).
// world.rentalDesks = [{ id, name, S, x, z, y, fleet, clerk }] (airoutside.js e railoutside.js).
import { VEHICLE_MODELS } from './items.js';
import { formatMoney, priceMult } from './birthdata.js';
import { licenseFor, LICENSES } from './licenses.js';
import { audio } from './audio.js';
import { fitText } from './bigmat.js';
import { tr } from './i18n.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const RETURN_RANGE = 90;
const MAX_RENTALS = 2;

/** Listino dell'autonoleggio: prezzo base al giorno (adeguato alla città). */
export const RENTALS = [
  { model: 'monopattino_el', day: 12, icon: '🛴' },
  { model: 'ebike', day: 18, icon: '🚲' },
  { model: 'vespa_primavera', day: 35, icon: '🛵' },
  { model: 'scooter125', day: 40, icon: '🛵' },
  { model: 'vespa_primavera125', day: 45, icon: '🛵' },
  { model: 'utilitaria', day: 55, icon: '🚗' },
  { model: 'quad125', day: 65, icon: '🏎️' },
  { model: 'moto_naked', day: 75, icon: '🏍️' },
  { model: 'berlina', day: 89, icon: '🚘' },
  { model: 'suv', day: 125, icon: '🚙' },
  { model: 'sportiva', day: 290, icon: '🏁' },
];
const KIND_NAMES = { car: 'Auto', car_small: 'Utilitaria', suv: 'SUV', sport: 'Auto sportiva', moto: 'Moto', scooter: 'Scooter', bike: 'Bicicletta', kick: 'Monopattino', quad: 'Quad' };
export const rentalDayPrice = (r, city) => Math.max(r.day < 25 ? 8 : 15, Math.round((r.day * priceMult(city)) / 5) * 5);
const offerOf = (model) => RENTALS.find((r) => r.model === model);

/** Disegna il listino appeso nel chiosco (nomi e prezzi al giorno della città). */
export function rentalBoard(city) {
  return (g, w, h) => {
    g.fillStyle = '#12171f';
    g.fillRect(0, 0, w, h);
    fitText(g, tr('Tariffe al giorno'), w * 0.04, h * 0.1, w * 0.7, h * 0.12, { weight: 700, color: '#ffc72e' });
    const rows = Math.ceil(RENTALS.length / 2);
    RENTALS.forEach((r, i) => {
      const cx = i < rows ? w * 0.04 : w * 0.53, y = h * (0.27 + (i % rows) * (0.7 / rows));
      fitText(g, tr(VEHICLE_MODELS[r.model].name), cx, y, w * 0.3, h * 0.085, { weight: 500 });
      fitText(g, formatMoney(rentalDayPrice(r, city)), cx + w * 0.42, y, w * 0.12, h * 0.095, { weight: 700, color: '#ffffff', align: 'right' });
      g.fillStyle = 'rgba(255,255,255,0.12)';
      g.fillRect(cx, y + h * 0.055, w * 0.42, 1.5);
    });
  };
}

export class RentalService {
  constructor(game) {
    this.game = game;
    this.wait = 0;
  }

  get desks() {
    return this.game.world.rentalDesks || [];
  }

  /** Veicoli che stai noleggiando. */
  mine() {
    return this.game.vehicles.list.filter((v) => v.rental && v.owner === 'player');
  }

  /** Danni da pagare alla riconsegna. */
  damageFee(v) {
    if (!v.rental || v.health >= 90) return 0;
    return Math.round((((100 - v.health) / 100) * v.rental.price * 4) / 5) * 5;
  }

  /** Chiosco più vicino a un punto: { desk, d }. */
  nearest(p) {
    let best = null;
    for (const desk of this.desks) { const d = Math.hypot(p.x - desk.x, p.z - desk.z); if (!best || d < best.d) best = { desk, d }; }
    return best;
  }

  slotPos(desk, i) {
    const o = desk.fleet.list[i], S = desk.S;
    return { x: S.wx(o.x), z: S.wz(o.z), heading: S.wa(o.ry || 0), o };
  }

  /* ---------- Interazioni ---------- */
  consider(feet, consider) {
    const g = this.game;
    for (const desk of this.desks) {
      const d = Math.hypot(feet.x - desk.x, feet.z - desk.z);
      if (d > 75 || Math.abs(feet.y - (desk.y || 0)) > 1.2) continue;
      if (d < 2.3) consider(d - 0.2, this.deskLabel(), () => this.open(desk));
      desk.fleet.list.forEach((o, i) => {
        if (!o.on || !offerOf(o.model)) return;
        const p = this.slotPos(desk, i), dx = feet.x - p.x, dz = feet.z - p.z, c = Math.cos(p.heading), s = Math.sin(p.heading);
        // Distanza dal bordo del veicolo (scatola orientata)
        const ex = Math.max(0, Math.abs(dx * c - dz * s) - o.size.x / 2), ez = Math.max(0, Math.abs(dx * s + dz * c) - o.size.z / 2), e = Math.hypot(ex, ez);
        if (e > 1.15) return;
        const def = VEHICLE_MODELS[o.model];
        consider(1.2 + e, `noleggiare: ${def.name} · ${formatMoney(rentalDayPrice(offerOf(o.model), g.city))} al giorno`, () => this.open(desk, i));
      });
    }
  }

  deskLabel() {
    const n = this.mine().length;
    return n ? `autonoleggio (${n} ${n === 1 ? 'veicolo' : 'veicoli'} a noleggio: restituzione)` : 'autonoleggio: auto, moto e Vespe a noleggio';
  }

  /** Finestra del banco; slot = veicolo esposto da cui sei partito (in cima, con la sua scheda). */
  open(desk, slot = null) {
    const g = this.game, d = g.dialogs, st = g.state;
    if (desk.clerk && slot == null) desk.clerk.act('give', 1.2);
    const free = (model) => desk.fleet.list.map((o, i) => i).filter((i) => desk.fleet.list[i].on && desk.fleet.list[i].model === model);
    const row = (r, i = null) => {
      const def = VEHICLE_MODELS[r.model], n = free(r.model).length, lic = licenseFor(st.licenses.held, r.model);
      const full = this.mine().length >= MAX_RENTALS || !n;
      return `<div class="shop-row${i != null ? ' rent-pick' : ''}">
        <div class="shop-icon">${r.icon}</div>
        <div class="shop-info"><b>${esc(def.name)}</b><span>${KIND_NAMES[def.kind] || 'Veicolo'}${def.cc ? ` · ${def.cc} cc` : ''} · casco e assicurazione inclusi</span>
          <span>${i != null ? 'Il veicolo che hai davanti' : n ? `Disponibili: ${n}` : 'Tutti noleggiati'}</span>${lic.ok ? '' : `<span class="warn">Serve la ${esc(LICENSES[lic.need].name)}</span>`}</div>
        <button class="btn-solid small" data-act="rent" data-m="${r.model}" ${i != null ? `data-i="${i}"` : ''} ${full ? 'disabled' : ''}>Noleggia · ${formatMoney(rentalDayPrice(r, g.city))}/giorno</button>
      </div>`;
    };
    const render = (msg = '', kind = '') => {
      const models = new Set(desk.fleet.list.map((o) => o.model));
      const list = RENTALS.filter((r) => models.has(r.model));
      const pick = slot != null && desk.fleet.list[slot].on ? offerOf(desk.fleet.list[slot].model) : null;
      const current = this.mine().map((v) => {
        const p = v.body.position, near = this.nearest(p), dist = Math.round(Math.hypot(p.x - desk.x, p.z - desk.z)), fee = this.damageFee(v);
        const can = near && near.d <= RETURN_RANGE && g.driving !== v;
        return `<div class="shop-row">
          <div class="shop-icon">🔑</div>
          <div class="shop-info"><b>${esc(v.name)}</b><span>${formatMoney(v.rental.price)}/giorno · a ${dist} m · condizioni ${Math.round(v.health)}%${fee ? ` · danni ${formatMoney(fee)}` : ''}</span></div>
          <button class="btn-ghost small" data-act="ret" data-uid="${v.uid}" ${can ? '' : 'disabled'}>${can ? 'Restituisci' : 'Riportalo qui'}</button>
        </div>`;
      }).join('');
      const away = g.vehicles.elsewhere();
      const awayRows = away.map((s) => `<div class="shop-row"><div class="shop-icon">${s.inGarage ? '🏠' : '📍'}</div><div class="shop-info"><b>${esc(s.name)}</b><span>${s.inGarage ? 'Nel garage di casa' : 'Parcheggiato'} a ${esc(s.cityName || s.city)}</span></div></div>`).join('');
      d.show({
        title: '🔑 Autonoleggio · Rent a car',
        subtitle: `${esc(desk.name)} · si paga un giorno alla volta (alle 00:00 il giorno successivo)`,
        wide: true,
        body: `${msg ? `<p class="${kind || 'dlg-msg'}">${esc(msg)}</p>` : ''}${d.payToggleHtml()}
          ${pick ? `<div class="rent-top">${row(pick, slot)}</div>` : ''}
          <div class="shop-list">${list.map((r) => row(r)).join('')}</div>
          ${current ? `<h4 class="dlg-h">I tuoi noleggi</h4><div class="shop-list">${current}</div>` : ''}
          <p class="muted">I veicoli a noleggio non entrano nel garage di casa e non si vendono: restituiscili a uno degli autonoleggi della città (stazione o aeroporto, entro 90 m dal chiosco). Partendo in treno o in aereo vengono restituiti in automatico.</p>
          ${awayRows ? `<h4 class="dlg-h">I tuoi veicoli in altre città</h4><div class="shop-list">${awayRows}</div>` : ''}`,
        handlers: {
          pay: (x) => { d.payMethod = x.m; render(); },
          rent: (x) => {
            const r = offerOf(x.m), def = r && VEHICLE_MODELS[r.model];
            if (!def) return;
            if (this.mine().length >= MAX_RENTALS) { render('Puoi noleggiare al massimo due veicoli alla volta.', 'warn'); return; }
            // Il noleggio controlla la patente (bici e monopattini esclusi)
            const lic = licenseFor(st.licenses.held, r.model);
            if (!lic.ok) { audio.error(); render(`Per noleggiare ${def.name} serve la ${LICENSES[lic.need].name}: prenota l'esame in Motorizzazione.`, 'warn'); return; }
            const i = x.i != null && desk.fleet.list[Number(x.i)].on ? Number(x.i) : free(r.model)[0];
            if (i == null) { render('Questo modello è già tutto noleggiato: scegline un altro.', 'warn'); return; }
            const price = rentalDayPrice(r, g.city);
            if (!st.payWith(price, d.payMethod)) { audio.error(); render(d.payMethod === 'card' ? 'Saldo del conto insufficiente.' : 'Non hai abbastanza contanti.', 'warn'); return; }
            const p = this.slotPos(desk, i);
            desk.fleet.set(i, false);
            const v = g.vehicles.add({ model: r.model, color: p.o.color, x: p.x, z: p.z, heading: p.heading, owner: 'player', city: g.city.id, rental: { price, since: g.day, paid: g.day, desk: desk.id, slot: i } });
            v.teleport(p.x, p.z, p.heading);
            st.stats.rentals = (st.stats.rentals || 0) + 1;
            audio.cash();
            slot = null;
            if (desk.clerk) desk.clerk.act('give', 1.4);
            render(`${def.name}: le chiavi sono tue, è nello stallo n. ${i + 1} davanti al chiosco. Sali con F.`, 'ok');
          },
          ret: (x) => {
            const v = this.mine().find((y) => y.uid === x.uid);
            if (!v) return;
            if (g.driving === v) { render('Scendi dal veicolo prima di restituirlo.', 'warn'); return; }
            const near = this.nearest(v.body.position);
            if (!near || near.d > RETURN_RANGE) { render('Riporta il veicolo davanti a un autonoleggio della città per restituirlo.', 'warn'); return; }
            const fee = this.damageFee(v);
            if (fee) st.cash -= fee;
            g.vehicles.remove(v);
            this.wait = 0;
            render(fee ? `Veicolo restituito. Addebito per i danni: ${formatMoney(fee)}.` : 'Veicolo restituito in perfette condizioni. Grazie!', 'ok');
          },
        },
      });
    };
    render();
  }

  /* ---------- Stalli e addebiti ---------- */
  /** Gli stalli tornano pieni quando il veicolo rientra (mai sopra un altro mezzo o addosso a te). */
  update(dt) {
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = 1.5;
    const g = this.game, mine = this.mine(), f = g.player.feet;
    for (const desk of this.desks) {
      if (Math.hypot(f.x - desk.x, f.z - desk.z) > 260 && this.synced) continue;
      desk.fleet.list.forEach((o, i) => {
        const p = this.slotPos(desk, i), taken = mine.some((v) => v.rental.desk === desk.id && v.rental.slot === i);
        const r = Math.max(1.5, o.size.z / 2 + 0.6);
        const busy = !taken && g.vehicles.list.some((v) => v.body && Math.hypot(v.body.position.x - p.x, v.body.position.z - p.z) < r);
        const want = !taken && !busy;
        if (want && !o.on && Math.hypot(f.x - p.x, f.z - p.z) < r + 1) return;
        desk.fleet.set(i, want);
      });
    }
    this.synced = true;
  }

  /** Alle 00:00 ogni noleggio costa un altro giorno (prima dalla carta, se basta il saldo, poi in contanti anche in debito). */
  onNewDay() {
    const g = this.game, st = g.state;
    let total = 0;
    for (const v of this.mine()) {
      if (v.rental.paid >= g.day) continue;
      v.rental.paid = g.day;
      total += v.rental.price;
    }
    if (!total) return;
    if (st.bank.account && st.has('carta_credito') && st.bank.balance >= total) st.bank.balance -= total;
    else st.cash -= total;
    setTimeout(() => { if (!g.disposed) g.toast(`🔑 Autonoleggio: addebitati ${formatMoney(total)} per un altro giorno di noleggio.`, 3800); }, 2600);
  }

  /** Restituisce tutti i noleggi (partenza in treno o in aereo, carro attrezzi): danni addebitati. */
  returnAll(silent = false) {
    const g = this.game, st = g.state;
    let n = 0, fees = 0;
    for (const v of this.mine()) {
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
}
