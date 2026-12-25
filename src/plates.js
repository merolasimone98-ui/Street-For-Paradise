// Targhe dei tuoi veicoli (game.plates): chi ce l'ha, dove si trova e chi può leggerla.
// Un mezzo a motore nuovo esce dal concessionario senza targa. La si fa all'Agenzia Assicurativa (insurance.js), che la
// consegna subito: sta nell'inventario oppure nel cruscotto con [O]. Per vederla sul veicolo la monta l'officina
// (dialogs.repairShop). Finché non è montata semafori e autovelox non possono leggerla, ma gli agenti se ne accorgono.
// state.plates = { uid: 'none' (mai fatta) | 'bag' (con te) | 'glove' (nel cruscotto di quel veicolo) }: chi non compare
// ha la sua targa montata, come tutti i veicoli dei salvataggi precedenti, i noleggi e i mezzi degli altri.
import { VEHICLE_MODELS, SERVICE_PRICES } from './items.js';
import { plateFor } from './licenses.js';
import { gridRoute } from './taxi.js';
import { CIVIC } from './civicdata.js';
import { formatMoney } from './birthdata.js';
import { plateImage, plateStyle, setOwnPlate } from './plateart.js';
import { audio } from './audio.js';

const NEAR_SHOP = 45; // m dalla porta dell'officina: fin lì il meccanico esce a montarla
const SCREWS = [0.35, 0.95, 1.5]; // s: il giro di viti mentre la monta
const LOOK = 1.2, KEEP = 14; // s tra una misura e l'altra della strada che manca, e quante se ne tengono

export class PlateService {
  constructor(game) {
    this.game = game;
    this.last = null; // ultima targa ricevuta o presa: è quella che si vede in mano
    this.trip = null; // strada fatta senza targa: { uid, t, run, log: [{ run, left }] }
    this.sync();
  }

  get data() { return this.game.state.plates; }

  /* ---------- Chi ha la targa ---------- */
  /** 'on' (montata, o mezzo che non la porta) | 'none' | 'bag' | 'glove'. */
  where(uid) { return this.data[uid] || 'on'; }
  /** La targa esiste (montata o ancora da montare). */
  made(uid) { return this.where(uid) !== 'none'; }
  /** Numero di targa di un mezzo qualsiasi: '' se non ne ha o se è ancora da fare. */
  text(v) { return v.owner === 'player' && !v.rental && !this.made(v.uid) ? '' : plateFor(v.model, v.uid); }
  /** Mezzo che dovrebbe avere la targa e non la porta montata. */
  missing(v) { return !v.plated && !!plateStyle(v.model) && !v.race; }
  cost(kind) { return ['scooter', 'moto', 'quad'].includes(kind) ? SERVICE_PRICES.plateRide : SERVICE_PRICES.plateCar; }

  /** Il veicolo in scena mostra la targa solo se è montata. */
  dress(uid) {
    const v = this.game.vehicles.list.find((q) => q.uid === uid);
    if (v) v.setPlate(this.where(uid) === 'on');
  }

  /* ---------- Stai andando a metterti in regola? (roadcheck.js) ---------- */
  /** Dove si risolve: l'Agenzia Assicurativa se la targa è da fare, l'officina se è da montare. */
  goal(v) {
    if (!this.made(v.uid)) return { x: CIVIC.agency.x, z: CIVIC.z1 + 4 };
    return this.game.world.doors.find((d) => d.type === 'workshop') || null;
  }

  /** Alla guida di un mezzo senza targa: ogni tanto si misura quanta strada manca (roadwatch.js). */
  track(dt, v) {
    if (!this.trip || this.trip.uid !== v.uid) this.trip = { uid: v.uid, t: 0, run: 0, log: [] };
    const T = this.trip, p = v.body.position;
    T.run += Math.abs(v.speed) * dt;
    if ((T.t -= dt) > 0) return;
    T.t = LOOK;
    const to = this.goal(v);
    if (!to) return;
    T.log.push({ run: T.run, left: gridRoute({ x: p.x, z: p.z }, to).len });
    if (T.log.length > KEEP) T.log.shift();
  }

  /** Ci stai andando davvero: navigatore puntato lì, ormai vicino, oppure la strada che manca diminuisce. */
  bound(v) {
    const g = this.game, to = this.goal(v), p = v.body.position, near = (q, m) => Math.hypot(q.x - to.x, q.z - to.z) < m;
    if (!to) return false;
    if ((g.nav.target && near(g.nav.target, 70)) || near(p, 110)) return true;
    const L = this.trip && this.trip.uid === v.uid ? this.trip.log : [];
    if (L.length < 2) return true; // appena partito: non si può dire il contrario
    const a = L[0], b = L[L.length - 1], run = b.run - a.run;
    return run < 45 ? a.left - b.left > -12 : a.left - b.left > run * 0.5;
  }

  /* ---------- Vita di una targa ---------- */
  /** Veicolo nuovo di fabbrica: è ancora da immatricolare. */
  bought(v) {
    if (!plateStyle(v.model)) return;
    this.data[v.uid] = 'none';
    this.dress(v.uid);
    setTimeout(() => { if (!this.game.disposed) this.game.notify('Assicurazioni', `${v.name} è ancora senza targa: falla all'Agenzia Assicurativa del Centro Civico, poi la monta l'officina.`, '🔖'); }, 9000);
  }

  /** Veicolo usato arrivato da un amico: how = 'on' | 'none' | 'loose' (targa fatta ma non montata, arriva con il mezzo). */
  received(v, how) {
    if (!plateStyle(v.model) || how === 'on' || !how) delete this.data[v.uid];
    else this.data[v.uid] = how === 'none' ? 'none' : plateStyle(v.model) === 'car' ? 'glove' : 'bag';
    this.dress(v.uid);
    this.sync();
  }

  /** Come viaggia la targa con un veicolo che cambia proprietario. */
  travel(uid) { const w = this.where(uid); return w === 'bag' || w === 'glove' ? 'loose' : w; }

  /** Fatta all'agenzia: è nell'inventario. */
  make(uid) {
    if (this.where(uid) !== 'none') return false;
    this.put(uid, 'bag');
    return true;
  }

  /** Targa sciolta spostata tra inventario ('bag') e cruscotto ('glove'). */
  put(uid, to) {
    if (this.where(uid) === 'on') return;
    this.data[uid] = to;
    this.last = uid;
    this.sync();
  }

  /** Avvitata al portatarga. */
  mount(uid) {
    delete this.data[uid];
    this.dress(uid);
    this.sync();
  }

  /** Il veicolo non è più tuo: la sua targa se ne va con lui. */
  sold(v) {
    if (!(v.uid in this.data)) return;
    delete this.data[v.uid];
    this.sync();
  }

  /* ---------- Oggetto dell'inventario ---------- */
  loose(at) { return Object.keys(this.data).filter((uid) => this.data[uid] === at); }

  model(uid) {
    const g = this.game, v = g.vehicles.list.find((q) => q.uid === uid) || g.state.impound.find((q) => q.uid === uid) || g.vehicles.offsite.find((q) => q.uid === uid);
    return v ? v.model : null;
  }

  /** Targhe che hai con te: oggetto «targa» dell'inventario e lamiera da mostrare in mano. */
  sync() {
    const st = this.game.state, bag = this.loose('bag'), n = st.count('targa');
    if (n < bag.length) st.addItem('targa', bag.length - n);
    if (n > bag.length) st.removeItem('targa', n - bag.length);
    if (!bag.length && st.equipped === 'targa') { st.equipped = null; if (this.game.player) this.game.player.updateHeld(null); }
    this.show(bag.includes(this.last) ? this.last : bag[bag.length - 1]);
  }

  /** La targa di quel veicolo è quella che si vede in mano (o nel cruscotto). */
  show(uid) {
    const m = uid && this.model(uid);
    if (m && plateStyle(m)) setOwnPlate({ text: plateFor(m, uid), style: plateStyle(m) });
  }

  itemDesc() {
    return this.loose('bag').map((uid) => { const m = this.model(uid); return m ? `${plateFor(m, uid)} · ${VEHICLE_MODELS[m].name}` : ''; }).filter(Boolean).join(' · ');
  }

  image(model, uid) { return plateImage(model, uid); }

  /** Riga per l'app Garage del telefono ('' se è montata). */
  phoneText(v) {
    if (v.rental || !plateStyle(v.model)) return '';
    return { on: '', none: 'senza targa', bag: 'targa da montare', glove: 'targa da montare' }[this.where(v.uid)];
  }

  /* ---------- Officina: il meccanico la monta ---------- */
  /** Veicoli con la targa da montare o da fare: { v, uid, model, name, kind, at, here (è davanti all'officina) }. */
  jobs() {
    const g = this.game, d = g.world.doors.find((q) => q.type === 'workshop'), out = [];
    for (const uid of Object.keys(this.data)) {
      const v = g.vehicles.list.find((q) => q.uid === uid && q.owner === 'player');
      if (!v) continue;
      const p = v.body.position, here = !!d && !v.inGarage && Math.hypot(p.x - d.x, p.z - d.z) < NEAR_SHOP;
      out.push({ v, uid, model: v.model, name: v.name, kind: v.kind, at: this.where(uid), here });
    }
    return out;
  }

  /** Righe della sezione «Targhe» all'accettazione dell'officina ('' se non c'è niente da montare). */
  shopHtml(esc, icon) {
    const list = this.jobs();
    if (!list.length) return '';
    const why = (j) => (j.at === 'none' ? 'Non ha ancora la targa: falla all\'Agenzia Assicurativa del Centro Civico.'
      : !j.here ? 'Parcheggialo qui davanti: il meccanico la monta in un minuto.' : j.at === 'bag' ? 'Hai la targa con te: il meccanico la monta subito.' : 'La targa è nel cruscotto: il meccanico la prende e la monta.');
    return `<div class="shop-section">Targhe</div><div class="shop-list">${list.map((j) => `<div class="shop-row"><div class="shop-icon">${icon(j.kind)}</div>
      <div class="shop-info"><b>${esc(j.name)}</b>${j.at === 'none' ? '' : `<span class="plate-line">${plateImage(j.model, j.uid)}</span>`}<span class="${j.at === 'none' || !j.here ? 'warn' : ''}">${why(j)}</span></div>
      ${j.at === 'none' ? '' : `<button class="btn-solid small" data-act="plate" data-uid="${esc(j.uid)}" ${j.here ? '' : 'disabled'}>Monta la targa · ${formatMoney(SERVICE_PRICES.plateMount)}</button>`}</div>`).join('')}</div>`;
  }

  /** Lavoro pagato: viti, rivettatrice e targa sul veicolo. Ritorna il nome del veicolo. */
  fit(uid) {
    const g = this.game, j = this.jobs().find((q) => q.uid === uid);
    if (!j || !j.here || j.at === 'none') return null;
    this.mount(uid);
    for (const t of SCREWS) setTimeout(() => { if (!g.disposed) audio.screwdriver(); }, t * 1000);
    g.state.changeHappiness(2, 'Targa montata sul veicolo');
    g.autosaver.saveNow();
    return j.name;
  }
}
