// Stato persistente del giocatore: salute, stamina, aura, portafoglio, banca, inventario, vestiti, veicoli.
import { DEFAULT_OUTFIT, CLOTHES, ITEMS, PENALTIES, itemInfo } from './items.js';
import { legacyLicenses } from './licenses.js';
import { FIRST_DOC_DAYS } from './civicdata.js';

/** Gruppi di collisione Cannon-es condivisi da tutti i moduli. */
export const GROUPS = { WORLD: 1, PLAYER: 2, NPC: 4, VEHICLE: 8 };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Tiene solo i tornei degli ultimi giorni (chiavi "sport:giorno"): il salvataggio non cresce all'infinito. */
function pruneKeys(played) {
  const days = Object.keys(played).map((k) => Number(k.split(':')[1]) || 0);
  const max = days.length ? Math.max(...days) : 0;
  const out = {};
  for (const [k, v] of Object.entries(played)) if ((Number(k.split(':')[1]) || 0) > max - 14) out[k] = v;
  return out;
}

/** Pile di oggetti { id, qty, from? } lette dal salvataggio (valigia e cassetti): solo oggetti esistenti, una pila per tipo. */
function cleanStacks(list) {
  const out = [];
  for (const it of Array.isArray(list) ? list : []) {
    if (!it || !ITEMS[it.id] || !((it.qty | 0) > 0)) continue;
    const old = out.find((x) => x.id === it.id), from = it.from && typeof it.from === 'object' && !Array.isArray(it.from) ? it.from : null;
    if (old) { old.qty += it.qty | 0; if (from) mergeFrom(old, from); } else out.push({ id: it.id, qty: it.qty | 0, ...(from ? { from: { ...from } } : {}) });
  }
  return out;
}

/** Aggiunge a una pila le città in cui sono stati vinti medaglie e trofei. */
function mergeFrom(it, from) {
  const f = it.from && typeof it.from === 'object' && !Array.isArray(it.from) ? it.from : {};
  for (const [city, n] of Object.entries(from)) if ((n | 0) > 0) f[city] = (f[city] | 0) + (n | 0);
  it.from = f;
}

/** Cassetti di un mobile: tre elenchi di pile. */
const cleanDrawers = (d) => [0, 1, 2].map((i) => cleanStacks(Array.isArray(d) ? d[i] : null));

export class PlayerState {
  /**
   * @param {object|null} saved  save.state di una partita precedente (può mancare nei salvataggi vecchi)
   * @param {object} character
   * @param {number} fallbackCash
   */
  constructor(saved, character, fallbackCash) {
    const s = saved || {};
    const res = character.stats ? character.stats.resistenza : 50;
    this.maxHealth = Math.round(90 + res * 0.3);
    this.maxStamina = 100;
    this.health = clamp(s.health ?? this.maxHealth, 1, this.maxHealth);
    this.stamina = clamp(s.stamina ?? this.maxStamina, 0, this.maxStamina);
    this.aura = clamp(s.aura ?? 50, 0, 100);
    this.auraLog = Array.isArray(s.auraLog) ? s.auraLog.slice(0, 12) : [];
    // I contanti possono andare in negativo: è il debito (multe, penalità con Aura a zero)
    this.cash = Math.round(s.cash ?? fallbackCash ?? character.money ?? 0);
    this.bank = { account: false, balance: 0, pin: null, ...(s.bank || {}) };
    this.inventory = Array.isArray(s.inventory) ? s.inventory.filter((i) => i && i.id && i.qty > 0) : [];
    this.wardrobe = Array.isArray(s.wardrobe) ? s.wardrobe.slice() : Object.values(DEFAULT_OUTFIT).filter(Boolean);
    this.outfit = { ...DEFAULT_OUTFIT, ...(s.outfit || {}) };
    this.vehicles = Array.isArray(s.vehicles) ? s.vehicles.slice() : [];
    this.equipped = s.equipped && this.count(s.equipped) > 0 ? s.equipped : null;
    this.stats = {
      goodDeeds: 0, badDeeds: 0, arrests: 0, meals: 0, donations: 0, donatedMoney: 0,
      stolenVehicles: 0, prayers: 0, nightsSlept: 0, ...(s.stats || {}),
    };
    this.daily = { momCall: -1, prayer: -1, candle: -1, mass: -1, confession: -1, ...(s.daily || {}) };
    this.homelessGifts = s.homelessGifts || {};
    this.exhausted = false;
    // Fase 2: livelli Aura, chiesa, ubriachezza, case di proprietà
    this.auraLevel = Math.max(0, Math.min(100, s.auraLevel ?? 0));
    this.rewardsClaimed = Array.isArray(s.rewardsClaimed) ? s.rewardsClaimed.slice() : [];
    this.lastChurchDay = s.lastChurchDay ?? 1;
    this.lastChurchPenaltyDay = s.lastChurchPenaltyDay ?? 0;
    this.drunk = Math.max(0, s.drunk ?? 0);
    this.houses = Array.isArray(s.houses) ? s.houses.slice() : [];
    this.levelUps = [];
    // Fase 3: lavoro da meccanico e crimini
    this.jobs = { mechanic: false, repairs: 0, earned: 0, ...(s.jobs || {}) };
    this.stats.robberies = this.stats.robberies || 0;
    this.stats.shots = this.stats.shots || 0;
    // Felicità 0-100: sale con cibo buono e attività piacevoli, scende con eventi negativi o tristi
    this.happiness = clamp(s.happiness ?? 60, 0, 100);
    // Ospedale: conto da pagare all'accettazione prima di uscire; sostanze illegali (secondi di effetto)
    this.hospitalBill = Math.max(0, s.hospitalBill ?? 0);
    this.high = Math.max(0, s.high ?? 0);
    this.highDrug = s.highDrug || null; // sostanza più pesante ancora in corpo (intensità degli effetti)
    this.stats.drugs = this.stats.drugs || 0;
    this.stats.debtPenalties = this.stats.debtPenalties || 0;
    this.happyLog = Array.isArray(s.happyLog) ? s.happyLog.slice(0, 8) : [];
    // Casco scelto per moto/scooter/bici (indossato solo in sella)
    this.helmet = s.helmet && this.count(s.helmet) > 0 ? s.helmet : null;
    // Veicoli distrutti portati in officina dopo un incidente con ricovero: { uid, name, cost }
    this.impound = Array.isArray(s.impound) ? s.impound.slice() : [];
    // Sport: medagliere e tornei già disputati (chiave "sport:giorno"); danza e musica: lezioni della settimana
    const sp = s.sports || {};
    this.sports = {
      medals: { gold: 0, silver: 0, bronze: 0, ...(sp.medals || {}) }, played: { ...(sp.played || {}) }, races: sp.races || 0,
      duels: { ...(sp.duels && typeof sp.duels === 'object' ? sp.duels : {}) }, // testa a testa con gli amici (duel.js)
    };
    this.arts = { ...(s.arts || {}) };
    // Quiz di Tecnologia Musicale (Laboratorio Musicale): giorno dell'ultimo quiz, compito da correggere (risposte
    // salvate mentre lo fai), ultimo risultato, quiz fatti/superati, voto migliore e nome scritto sul compito
    this.school = { day: -1, pending: null, last: null, count: 0, passed: 0, best: 0, name: '', ...(s.school || {}) };
    // Inferno a 0 Aura: salvataggi ricevuti e indice del prossimo brano del Vangelo detto da Gesù
    this.inferno = { jesus: 0, rescues: 0, ...(s.inferno || {}) };
    // Cimitero (familygraves.js): settimana dell'ultima preghiera con i fiori, fiori posati e giorno; i nonni a parte
    const cem = s.cemetery || {};
    this.cemetery = { week: -999, flowers: null, day: 0, ...cem, grand: { week: -999, flowers: null, day: 0, ...(cem.grand || {}) } };
    // Benedizione pasquale della casa: anno dell'ultima benedizione (+5 Aura una volta l'anno), rifiuti e avvisi
    this.blessing = { year: 0, declinedDay: -1, noticeDay: -1, count: 0, ...(s.blessing || {}) };
    // Viaggi in treno: città in cui ti trovi (null = città natale), biglietto in tasca, notti in albergo
    this.location = { city: null, arrivedDay: 0, ...(s.location || {}) };
    this.ticket = s.ticket && s.ticket.to ? { ...s.ticket } : null;
    // Biglietto «fisico» nell'inventario (salvataggi precedenti: si aggiunge se c'è un biglietto)
    if (this.ticket && !this.count('biglietto_treno')) this.addItem('biglietto_treno', 1);
    if (!this.ticket && this.count('biglietto_treno')) this.inventory = this.inventory.filter((i) => i.id !== 'biglietto_treno');
    // Voli (flights.js): biglietto aereo o carta d'imbarco; oggetti lasciati ai controlli { idCittà: [{ id, qty }] }
    this.flight = s.flight && s.flight.to ? { ...s.flight } : null;
    this.custody = {};
    for (const [k, l] of Object.entries(s.custody && typeof s.custody === 'object' ? s.custody : {})) { const c = cleanStacks(l); if (c.length) this.custody[k] = c; }
    // Documenti del Comune (civicdata.js): { from, to } in giorni di gioco (from null = quelli di quando eri minorenne)
    // per carta d'identità, tessera sanitaria e passaporto; certs = certificati ritirati { residence, family, birth }
    const dc = s.docs || {};
    // Monumenti: biglietto d'ingresso di oggi { city, day } e permesso del sacerdote per l'organo (chiave porta:città:giorno)
    const vi = s.visit && typeof s.visit === 'object' ? s.visit : {};
    this.visit = { city: vi.city || null, day: Number(vi.day) || -1, organ: vi.organ || null };
    // Assicurazione dei veicoli (insurance.js): polizze per uid, classe di merito, giorni di tolleranza, storico
    const ins = s.insurance && typeof s.insurance === 'object' ? s.insurance : {};
    this.insurance = { policies: { ...(ins.policies || {}) }, cls: ins.cls || 14, grace: { ...(ins.grace || {}) }, history: (ins.history || []).slice(0, 12), coffee: ins.coffee || 0 };
    // Targhe non ancora montate (plates.js): { uid: 'none' | 'bag' | 'glove' }; chi non compare ha la targa sul veicolo
    this.plates = {};
    for (const [uid, w] of Object.entries(s.plates && typeof s.plates === 'object' ? s.plates : {})) if (['none', 'bag', 'glove'].includes(w)) this.plates[uid] = w;
    // Multe da pagare (fines.js): where = 'car' (sul veicolo), 'bag' (con te), 'post' (alle Poste); done = posto dell'ultima
    // multa di ogni veicolo { uid: [x, z] }, warned = quante volte ti ha avvisato del divieto
    const fn = s.fines && typeof s.fines === 'object' ? s.fines : {};
    this.fines = { seq: Number(fn.seq) || 0, warned: Number(fn.warned) || 0, done: { ...(fn.done || {}) }, list: (Array.isArray(fn.list) ? fn.list : []).filter((f) => f && f.id && f.amount > 0 && ['car', 'bag', 'post'].includes(f.where)).map((f) => ({ ...f })) };
    const slips = this.fines.list.filter((f) => f.where === 'bag').length;
    if (this.count('multa') !== slips) { this.inventory = this.inventory.filter((i) => i.id !== 'multa'); if (slips) this.inventory.push({ id: 'multa', qty: slips }); }
    this.docs = { id: dc.id || null, health: dc.health || null, passport: dc.passport || null, certs: { ...(dc.certs || {}) } };
    // Albergo: città, camera, prima notte, notti prenotate, ultima notte dormita (chiave nell'inventario)
    this.hotel = { city: null, room: null, from: -1, nights: 0, slept: -1, ...(s.hotel || {}) };
    if ('nightDay' in this.hotel) {
      // Salvataggi precedenti: una sola notte nella vecchia camera 214 → camera 201 con la sua chiave
      const nd = this.hotel.nightDay;
      delete this.hotel.nightDay;
      if (nd >= 0 && this.hotel.city) {
        Object.assign(this.hotel, { room: '201', from: nd, nights: 1, slept: -1 });
        if (!this.count('chiave_hotel')) this.addItem('chiave_hotel', 1);
      }
    }
    // Valigia e cassetti (storage.js): oggetti riposti, a pile { id, qty, from? }. I cassetti hanno una chiave per mobile:
    // 'home' (casa di famiglia), 'house:<id>' (case comprate), 'hotel' (la camera prenotata)
    this.luggage = cleanStacks(s.luggage);
    this.drawers = {};
    for (const [k, d] of Object.entries(s.drawers && typeof s.drawers === 'object' ? s.drawers : {})) this.drawers[k] = cleanDrawers(d);
    this.stats.trips = this.stats.trips || 0;
    this.stats.fares = this.stats.fares || 0;
    // Autodromo: gare già disputate oggi (chiave "serie:giorno"), trofei, giri veloci e gare corse
    const rc = s.racing || {};
    this.racing = {
      played: { ...(rc.played || {}) }, trophies: { gold: 0, silver: 0, bronze: 0, ...(rc.trophies || {}) },
      best: { f1: null, motogp: null, ...(rc.best || {}) }, races: rc.races || 0, wins: rc.wins || 0,
    };
    // Patenti (licenses.js): categorie conseguite { cat: { day, auto } } (auto = codice 78, solo cambio automatico),
    // esami prenotati { cat: { day, gearbox, paid, retake } }, teoria superata { cat: giorno }, bocciature { cat: giorno }.
    // I salvataggi precedenti ricevono la patente dei veicoli che possedevano già.
    const lc = s.licenses || {};
    this.licenses = {
      held: { ...(s.licenses ? lc.held || {} : legacyLicenses(this.vehicles)) }, bookings: { ...(lc.bookings || {}) },
      theory: { ...(lc.theory || {}) }, failed: { ...(lc.failed || {}) },
      exams: lc.exams || 0, passed: lc.passed || 0, checks: lc.checks || 0, seized: lc.seized || 0,
    };
    // Controlli su strada (patrols.js): biglietti rimasti nei sacchetti di posti di blocco e pattuglie (1 = ti fermano), quante
    // volte sei scappato e fino a quando (in ore di gioco) non ti fermano più per la targa mancante di un veicolo: { uid: ora }
    const pt = s.patrol || {}, bag = (list, n) => (Array.isArray(list) ? list.slice(0, n).map((t) => (t ? 1 : 0)) : []);
    this.patrol = { post: bag(pt.post, 4), roam: bag(pt.roam || pt.bag, 10), fled: pt.fled || 0, slip: { ...(pt.slip || {}) } };
    // PassaMano: annunci, chat e vendite dell'usato (usedmarket.js); tra amici (marketnet.js, friendsale.js)
    // me = il tuo identificativo, hold = soldi messi da parte, sent = veicoli consegnati da confermare, got = acquisti conclusi
    const mk = s.market || {}, list = (x) => (Array.isArray(x) ? x : []);
    this.market = { me: typeof mk.me === 'string' ? mk.me : '', seq: mk.seq || 0, ads: list(mk.ads), draft: mk.draft || null, chats: list(mk.chats), sold: list(mk.sold), hold: { ...(mk.hold || {}) }, sent: { ...(mk.sent || {}) }, got: list(mk.got) };
    // Bici iniziale nel garage di casa (consegnata una volta sola, anche ai salvataggi precedenti)
    this.starterBike = !!s.starterBike;
    // Il telefono è un oggetto dell'inventario: si apre solo cliccandolo nel menu TAB
    if (!this.has('telefono')) this.inventory.unshift({ id: 'telefono', qty: 1 });
    // Portafoglio sempre in tasca, con carta d'identità, tessera sanitaria e (dopo il primo esame) patente di guida
    for (const id of ['portafoglio', 'carta_identita', 'tessera_sanitaria']) if (!this.has(id)) this.inventory.push({ id, qty: 1 });
    this.syncLicenseCard();
  }

  /** Prima carta d'identità e prima tessera sanitaria: valgono ancora qualche giorno (anche nei salvataggi precedenti). */
  ensureDocs(day) {
    for (const k of ['id', 'health']) if (!this.docs[k]) this.docs[k] = { from: null, to: day + FIRST_DOC_DAYS[k] - 1 };
    if (this.docs.passport && !this.has('passaporto')) this.addItem('passaporto', 1);
    if (!this.docs.passport && this.has('passaporto')) this.removeItem('passaporto', this.count('passaporto'));
  }

  /** Il documento c'è ed è ancora valido nel giorno di gioco `day` (kind: 'id' | 'health' | 'passport'). */
  docValid(kind, day) {
    const d = this.docs[kind];
    return !!d && day <= d.to;
  }

  /** La patente nell'inventario c'è solo se hai almeno una categoria. */
  syncLicenseCard() {
    const any = Object.keys(this.licenses.held).length > 0;
    if (any && !this.has('patente')) this.inventory.push({ id: 'patente', qty: 1 });
    if (!any && this.has('patente')) this.inventory = this.inventory.filter((i) => i.id !== 'patente');
  }

  /** Varia la Felicità (0-100) e ne tiene un breve registro. */
  changeHappiness(delta, reason = '') {
    const before = this.happiness;
    this.happiness = clamp(this.happiness + delta, 0, 100);
    const real = this.happiness - before;
    if (reason && Math.abs(real) >= 0.5) {
      this.happyLog.unshift({ delta: Math.round(real * 10) / 10, reason });
      this.happyLog = this.happyLog.slice(0, 8);
    }
    return real;
  }

  happinessTitle() {
    const h = this.happiness;
    if (h >= 85) return 'Al settimo cielo';
    if (h >= 65) return 'Felice';
    if (h >= 45) return 'Sereno';
    if (h >= 25) return 'Giù di morale';
    return 'Triste';
  }

  happinessIcon() {
    const h = this.happiness;
    return h >= 85 ? '😄' : h >= 65 ? '🙂' : h >= 45 ? '😐' : h >= 25 ? '🙁' : '😢';
  }

  serialize() {
    return {
      health: Math.round(this.health), stamina: Math.round(this.stamina), aura: Math.round(this.aura * 10) / 10,
      auraLog: this.auraLog, cash: Math.round(this.cash), bank: this.bank, inventory: this.inventory,
      wardrobe: this.wardrobe, outfit: this.outfit, vehicles: this.vehicles, equipped: this.equipped,
      stats: this.stats, daily: this.daily, homelessGifts: this.homelessGifts,
      auraLevel: this.auraLevel, rewardsClaimed: this.rewardsClaimed, lastChurchDay: this.lastChurchDay,
      lastChurchPenaltyDay: this.lastChurchPenaltyDay, drunk: Math.round(this.drunk), houses: this.houses,
      jobs: this.jobs, happiness: Math.round(this.happiness * 10) / 10, happyLog: this.happyLog,
      hospitalBill: this.hospitalBill, high: Math.round(this.high), helmet: this.helmet, highDrug: this.highDrug,
      impound: this.impound,
      sports: { ...this.sports, played: pruneKeys(this.sports.played) }, arts: this.arts, school: this.school, inferno: this.inferno, cemetery: this.cemetery,
      blessing: this.blessing, location: this.location, ticket: this.ticket, hotel: this.hotel,
      racing: { ...this.racing, played: pruneKeys(this.racing.played) },
      licenses: this.licenses, patrol: this.patrol, market: this.market, starterBike: this.starterBike, luggage: this.luggage,
      flight: this.flight, custody: this.custody, docs: this.docs, visit: this.visit, insurance: this.insurance, plates: this.plates, fines: this.fines,
      drawers: Object.fromEntries(Object.entries(this.drawers).filter(([, d]) => d.some((x) => x.length))),
    };
  }

  /* ---------- Inventario ---------- */
  count(id) {
    const it = this.inventory.find((i) => i.id === id);
    return it ? it.qty : 0;
  }

  has(id) {
    return this.count(id) > 0;
  }

  addItem(id, qty = 1) {
    if (CLOTHES[id]) {
      if (!this.wardrobe.includes(id)) this.wardrobe.push(id);
      return;
    }
    const it = this.inventory.find((i) => i.id === id);
    if (it) it.qty += qty;
    else this.inventory.push({ id, qty });
  }

  /**
   * Medaglie e trofei: come addItem, ma ricorda in quale città sono stati vinti (`from` = { idCittà: quantità },
   * nell'ordine delle vittorie) per la descrizione dell'inventario.
   */
  addKeepsake(id, cityId) {
    this.addItem(id, 1);
    const it = this.inventory.find((i) => i.id === id);
    if (!it) return;
    const from = it.from && typeof it.from === 'object' && !Array.isArray(it.from) ? it.from : {};
    from[cityId] = (from[cityId] | 0) + 1;
    it.from = from;
  }

  removeItem(id, qty = 1) {
    if (CLOTHES[id]) {
      this.wardrobe = this.wardrobe.filter((w) => w !== id);
      for (const slot of Object.keys(this.outfit)) if (this.outfit[slot] === id) this.outfit[slot] = slot === 'shirt' || slot === 'pants' || slot === 'shoes' ? DEFAULT_OUTFIT[slot] : null;
      if (!this.wardrobe.includes(this.outfit.shirt)) this.wardrobe.push(this.outfit.shirt);
      if (!this.wardrobe.includes(this.outfit.pants)) this.wardrobe.push(this.outfit.pants);
      if (!this.wardrobe.includes(this.outfit.shoes)) this.wardrobe.push(this.outfit.shoes);
      return true;
    }
    if (id === 'telefono' || id === 'portafoglio') return false; // telefono e portafoglio non si consumano né si regalano
    const it = this.inventory.find((i) => i.id === id);
    if (!it || it.qty < qty) return false;
    it.qty -= qty;
    if (it.qty <= 0) {
      this.inventory = this.inventory.filter((i) => i !== it);
      if (this.equipped === id) this.equipped = null;
    }
    return true;
  }

  /* ---------- Valigia e cassetti: gli oggetti si spostano a pile ---------- */
  /** I tre cassetti di un mobile ('home', 'house:<id>', 'hotel'). */
  drawersOf(key) { return (this.drawers[key] ||= cleanDrawers(null)); }

  /**
   * Sposta fino a qty pezzi di un oggetto da un elenco di pile a un altro (medaglie e trofei portano con sé le città in cui
   * sono stati vinti). Ritorna quanti ne ha spostati.
   */
  moveItems(from, to, id, qty = 1) {
    const it = from.find((x) => x.id === id), n = it ? Math.min(qty, it.qty) : 0;
    if (n <= 0) return 0;
    let cities = null;
    if (it.from && typeof it.from === 'object') {
      const keys = Object.keys(it.from);
      // Pezzi già ceduti senza aggiornare le città: si scalano le vittorie più vecchie
      let over = keys.reduce((s, k) => s + (it.from[k] | 0), 0) - it.qty;
      for (const k of keys) { const c = Math.min(Math.max(0, over), it.from[k] | 0); it.from[k] -= c; over -= c; }
      cities = {};
      let left = n;
      for (const k of keys.reverse()) {
        const c = Math.min(left, it.from[k] | 0);
        if (c > 0) { cities[k] = c; it.from[k] -= c; left -= c; }
        if (!(it.from[k] > 0)) delete it.from[k];
      }
    }
    it.qty -= n;
    if (it.qty <= 0) from.splice(from.indexOf(it), 1);
    let dst = to.find((x) => x.id === id);
    if (dst) dst.qty += n;
    else to.push((dst = { id, qty: n }));
    if (cities && Object.keys(cities).length) mergeFrom(dst, cities);
    // Ciò che hai riposto non è più in mano né in testa
    if (from === this.inventory && !this.has(id)) {
      if (this.equipped === id) this.equipped = null;
      if (this.helmet === id) this.helmet = null;
    }
    return n;
  }

  groupedInventory() {
    const groups = {};
    for (const it of this.inventory) {
      const info = itemInfo(it.id);
      if (info.inWallet) continue; // documenti e carte stanno nel portafoglio (wallet.js)
      (groups[info.cat] ||= []).push({ ...info, qty: it.qty });
    }
    // I vestiti (this.wardrobe) stanno nell'armadio di casa, non nell'inventario
    return groups;
  }

  /* ---------- Soldi ---------- */
  pay(amount) {
    if (this.cash < amount) return false;
    this.cash -= amount;
    return true;
  }

  /** Paga in contanti oppure con carta (dal conto) se method === 'card'. */
  payWith(amount, method) {
    if (method === 'card') {
      if (!this.bank.account || !this.has('carta_credito') || this.bank.balance < amount) return false;
      this.bank.balance -= amount;
      return true;
    }
    return this.pay(amount);
  }

  /* ---------- Salute / stamina / aura ---------- */
  heal(v) { this.health = clamp(this.health + v, 0, this.maxHealth); }
  damage(v) { this.health = clamp(this.health - v, 0, this.maxHealth); }
  restoreStamina(v) { this.stamina = clamp(this.stamina + v, 0, this.maxStamina); }

  /** Aura 1..100: sale con le buone azioni, scende con quelle cattive. */
  /**
   * Varia l'Aura. Raggiunto il 100% si sale di 1 Livello Aura (max 100) e la barra riparte dal 20%,
   * conservando l'eccedenza. I livelli raggiunti vengono accodati in this.levelUps.
   */
  changeAura(delta, reason, exact = false) {
    const before = this.aura;
    // Aura più impegnativa: i guadagni sono graduali (−30%), tranne i valori fissi (candele, elemosina)
    if (delta > 0 && !exact) delta = Math.round(delta * 0.7 * 100) / 100;
    let next = this.aura + delta;
    while (next >= 100 && this.auraLevel < 100) {
      this.auraLevel++;
      this.levelUps.push(this.auraLevel);
      next = 20 + (next - 100);
    }
    // Può scendere fino a 0: con Aura a zero scatta la penalità giornaliera di € 1.000
    this.aura = clamp(next, 0, 100);
    if (delta > 0) this.stats.goodDeeds++;
    else if (delta < 0) this.stats.badDeeds++;
    // Fare del bene rende sereni; i peccati lasciano un po' di amarezza
    if (delta > 0) this.changeHappiness(Math.min(3, delta * 0.6));
    else if (delta < 0) this.changeHappiness(Math.max(-4, delta * 0.35));
    this.auraLog.unshift({ delta: Math.round(delta * 10) / 10, reason, t: Date.now() });
    this.auraLog = this.auraLog.slice(0, 12);
    return this.aura - before;
  }

  /** Aura ricevuta oggi da un gesto con il tetto giornaliero ('homeless' = doni di carità, 'church' = offerte e candele). */
  auraToday(kind, day) {
    const d = this.daily[`${kind}Aura`];
    return d && d.day === day ? d.n : 0;
  }

  /** Quanta Aura può ancora dare oggi quel gesto. */
  auraLeft(kind, day) { return Math.max(0, Math.round((PENALTIES.charityAuraMax - this.auraToday(kind, day)) * 100) / 100); }

  /** Dona Aura (valore esatto) entro il tetto giornaliero del gesto. Ritorna quella arrivata davvero, 0 se il tetto è raggiunto. */
  changeAuraCapped(kind, day, amount, reason) {
    const gain = Math.round(Math.min(this.auraLeft(kind, day), amount) * 100) / 100;
    if (gain <= 0) return 0;
    this.daily[`${kind}Aura`] = { day, n: Math.round((this.auraToday(kind, day) + gain) * 100) / 100 };
    this.changeAura(gain, reason, true);
    return gain;
  }

  auraTitle() {
    const a = this.aura;
    if (a >= 90) return 'Anima luminosa';
    if (a >= 75) return 'Giusto e generoso';
    if (a >= 55) return 'Persona per bene';
    if (a >= 40) return 'In bilico';
    if (a >= 20) return 'Sulla cattiva strada';
    return 'Anima smarrita';
  }
}
