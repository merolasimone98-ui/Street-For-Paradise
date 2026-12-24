// Visita dei monumenti di Piazza del Monumento (game.visits): biglietto d'ingresso del giorno, controllo del custode al
// portale, orari e notizie. Il biglietto vale per tutta la giornata; domeniche, feste e moschee: ingresso gratuito.
// La parte costruita (facciata, padiglione, porta) è in basilicagate.js, l'interno in basilica.js.
import { BASILICAS, VISIT_HOURS, visitPrice } from './basilicadata.js';
import { hoursText, visitOpen } from './basilicagate.js';
import { getCity, formatMoney } from './birthdata.js';
import { paperHtml, setPaper } from './papers.js';
import { ITEMS } from './items.js';
import { audio } from './audio.js';

const ITEM = 'biglietto_visita';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class VisitService {
  constructor(game) {
    this.game = game;
    this.B = BASILICAS[game.city.id] || null;
    this.price = this.B ? visitPrice(game.city) : 0;
    this.day = null;
    this.update();
  }

  get name() { return this.B ? this.B.name : ''; }
  get mosque() { return !!this.B && this.B.rite === 'islam'; }
  /** Oggi si entra senza biglietto. */
  get free() { return !this.price || this.game.festiveToday(); }
  get open() { return visitOpen(this.game.hour); }
  /** Hai già il biglietto di oggi per questo monumento. */
  get ticket() { const v = this.game.state.visit; return !!this.B && v.city === this.game.city.id && v.day === this.game.day; }

  update() {
    const g = this.game;
    if (g.day !== this.day) { this.day = g.day; this.last = false; this.sync(); }
    // Chi è ancora dentro all'ora di chiusura può restare, ma uscendo non rientra
    if (!this.last && g.basilica && g.basilica.C && g.basilica.C.monument && g.hour >= VISIT_HOURS[1]) { this.last = true; g.toast('Il custode sta chiudendo il portale: se esci, rientri domani.', 3400); }
  }

  /** Biglietto nell'inventario solo per il giorno in cui vale; i dati stampati sono quelli della città di emissione. */
  sync() {
    const g = this.game, st = g.state, v = st.visit, B = v.day === g.day ? BASILICAS[v.city] : null, n = st.count(ITEM);
    if (B && !n) st.addItem(ITEM, 1);
    else if (!B && n) {
      const held = st.equipped === ITEM;
      st.removeItem(ITEM, n);
      if (held) { st.equipped = null; g.player.updateHeld(null); }
    }
    if (!B) { setPaper('visit', null); return; }
    const town = getCity(v.city);
    let h = v.day * 7919; for (const c of v.city) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    setPaper('visit', { key: `${v.city}:${v.day}`, name: B.name, town: town.city, date: g.docDate(v.day), price: formatMoney(visitPrice(town)), no: String(h % 900000 + 100000), style: B.style, seed: h, hours: hoursText() });
  }

  itemDesc() {
    const v = this.game.state.visit, B = BASILICAS[v.city];
    return B && v.day === this.game.day ? `${B.name} · valido oggi, ${this.game.docDate(v.day)}` : '';
  }

  /* ---------- Portale ---------- */
  doorLabel() {
    if (!this.open) return `leggere gli orari di visita · ${this.name}`;
    return this.free || this.ticket ? `entrare · ${this.name}` : `entrare · ${this.name} · biglietto ${formatMoney(this.price)}`;
  }

  /** Gesto del custode accanto al portale. */
  guard(state) {
    const gate = this.game.world.basilicaGate;
    if (gate && gate.guard) gate.guard.act(state, 1.6);
  }

  async enter(door) {
    const g = this.game, it = ITEMS[g.state.equipped];
    if (!this.open) { this.read(); return; }
    if (it && (it.cat === 'armi' || g.state.equipped === 'motosega')) {
      this.guard('give');
      audio.error();
      g.toast('Il custode ti ferma: «Con un\'arma in mano non si entra. Riponila».', 3200);
      return;
    }
    if (!this.free && !this.ticket) { this.office(door); return; }
    this.guard('give');
    if (!this.free) audio.ticketPunch();
    await g.enterBuilding(door);
    if (!g.interior || g.disposed) return;
    if (this.mosque) g.toast('Lasci le scarpe sullo scaffale ed entri in silenzio.', 2800);
    else if (this.price && this.free && !this.ticket) g.toast('Oggi si entra gratis: è giorno di Messa.', 2800);
  }

  /* ---------- Biglietteria ---------- */
  deskLabel() {
    if (!this.open) return 'leggere gli orari di visita';
    if (this.free && !this.ticket) return 'chiedere informazioni sulla visita';
    return this.ticket ? 'mostrare il biglietto' : 'comprare il biglietto d\'ingresso';
  }

  /** Sportello; door = sei già al portale (dopo l'acquisto si può entrare subito). */
  office(door = null) {
    if (!this.open || !this.price) { this.read(); return; }
    const g = this.game, d = g.dialogs, st = g.state;
    const render = (msg = '') => {
      const own = this.ticket, enter = door ? '<button class="btn-solid" data-act="enter">Entra</button>' : '';
      d.show({
        title: '🎟️ Biglietteria', subtitle: `<span>${esc(this.name)}</span> · <span>ore ${g.clockText()}</span>`,
        body: `${msg ? `<p class="dlg-msg">${esc(msg)}</p>` : ''}
          ${own ? `<div class="visit-ticket">${paperHtml('visit')}</div><p class="muted">Vale per tutta la giornata: puoi uscire e rientrare quando vuoi.</p>${enter}`
    : this.free ? `<p class="dlg-read">Oggi è giorno di Messa: si entra gratis, senza biglietto.</p>${enter}`
      : `<div class="visit-price"><b>Biglietto d'ingresso</b><span>Navate, altare maggiore e cappelle · valido oggi</span><strong>${formatMoney(this.price)}</strong></div>
          ${d.payToggleHtml()}
          <button class="btn-solid" data-act="buy">Compra il biglietto</button>`}
          <p class="muted">Orario di visita: ${hoursText()}. Ultimo ingresso alle ${VISIT_HOURS[1] - 1}:30.</p>`,
        handlers: {
          pay: (x) => { d.payMethod = x.m; render(); },
          buy: () => {
            if (!st.payWith(this.price, d.payMethod)) { audio.error(); render(d.payMethod === 'card' ? 'Saldo del conto insufficiente.' : 'Non hai abbastanza contanti.'); return; }
            Object.assign(st.visit, { city: g.city.id, day: g.day });
            this.sync();
            audio.cash();
            audio.ticketPunch();
            render('Ecco il biglietto. Buona visita!');
          },
          enter: () => { d.close(); this.enter(door); },
        },
      });
    };
    render();
  }

  /** Orari, regole e notizie sul monumento. */
  read() {
    if (!this.B) return;
    const g = this.game, B = this.B, price = this.price ? formatMoney(this.price) : 'Gratuito';
    g.dialogs.show({
      title: B.name, subtitle: this.open ? 'Aperto ai visitatori' : 'Chiuso in questo momento',
      body: `<div class="visit-rows"><p><span>Orario di visita</span><b>${hoursText()}</b></p><p><span>Ultimo ingresso</span><b>${VISIT_HOURS[1] - 1}:30</b></p><p><span>Biglietto d'ingresso</span><b>${price}</b></p>${this.price ? '<p><span>Domeniche e feste</span><b>Gratuito</b></p>' : ''}</div>
        ${B.story.map((t) => `<p class="dlg-read">${esc(t)}</p>`).join('')}
        <p class="muted">${this.mosque ? 'All\'ingresso si lasciano le scarpe. Spalle e ginocchia coperte.' : 'Per suonare l\'organo a canne chiedi il permesso al sacerdote.'}</p>`,
    });
  }
}
