// Patenti di guida: categorie, veicoli che richiedono ciascuna patente, costi degli esami, domande del quiz teorico
// (vero/falso, come all'esame italiano) e targhe dei veicoli. Solo dati e funzioni pure: li usano i concessionari
// (showroom.js), la Motorizzazione (dmv.js), i controlli su strada (roadcheck.js), l'inventario e il telefono.
import { VEHICLE_MODELS, registerPrices } from './items.js';

/** Categorie in ordine di presentazione. */
export const LICENSE_ORDER = ['AM', 'A1', 'A2', 'A', 'B1', 'B'];

/**
 * Categorie: veicoli consentiti, mezzo della prova pratica, quiz (domande e errori massimi), requisito.
 * A si prende solo con la A2 (accesso graduale: il protagonista ha 18 anni).
 */
export const LICENSES = {
  AM: { name: 'Patente AM', icon: '🛵', allows: 'Ciclomotori 50cc: motorini e Vespe 50', exam: 'Vespa Special 50 a marce o Vespa Primavera 50 automatica', quiz: 10, maxErr: 3 },
  A1: { name: 'Patente A1', icon: '🛵', allows: 'Scooter e moto fino a 125cc', exam: 'Vespa Special 125cc a marce', quiz: 15, maxErr: 2 },
  A2: { name: 'Patente A2', icon: '🏍️', allows: 'Moto fino a 35 kW (naked 650)', exam: 'Moto naked 650', quiz: 20, maxErr: 2 },
  A: { name: 'Patente A', icon: '🏍️', allows: 'Tutte le moto, anche sportive e hypersport', exam: 'Moto sportiva 1000', quiz: 20, maxErr: 2, needs: 'A2' },
  B1: { name: 'Patente B1', icon: '🛞', allows: 'Quadricicli: quad 125cc', exam: 'Quad 125cc', quiz: 15, maxErr: 2 },
  B: { name: 'Patente B', icon: '🚗', allows: 'Automobili fino a 3,5 t (e in Italia anche moto 125cc, quad e ciclomotori)', exam: 'Utilitaria 3 porte', quiz: 30, maxErr: 3 },
};

/** Costo dell'esame (teoria + pratica) per categoria: € a Napoli, adeguato alla città come gli altri listini. */
export const LICENSE_FEES = { AM: 120, A1: 180, A2: 220, A: 260, B1: 200, B: 300 };
registerPrices(LICENSE_FEES, Object.keys(LICENSE_FEES));
/** Dopo una bocciatura alla prova pratica (teoria già superata) si paga solo metà dell'esame. */
export const RETAKE_SHARE = 0.5;
/** La teoria superata resta valida per questi giorni di gioco (poi si rifà anche il quiz). */
export const THEORY_VALID_DAYS = 30;
/** Orari della Motorizzazione: sportelli aperti dalle 8 alle 18, ultimo esame che inizia alle 17. */
export const DMV_HOURS = { open: 8, close: 18, lastExam: 17 };
/** Giorni prenotabili: da oggi fino a 7 giorni dopo. */
export const BOOK_AHEAD = 7;

/** Mezzo della prova pratica (AM: scelta tra cambio manuale e automatico). */
export const EXAM_MODEL = { AM: { manual: 'vespa_special', auto: 'vespa_primavera' }, A1: 'vespa_special125', A2: 'moto_naked', A: 'moto_sport', B1: 'quad125', B: 'utilitaria' };
export const examModel = (cat, gearbox = 'manual') => {
  const m = EXAM_MODEL[cat];
  return typeof m === 'string' ? m : m[gearbox === 'auto' ? 'auto' : 'manual'];
};

/** Ogni patente vale anche per le categorie elencate (A → A2 → A1 → AM; B → B1, A1 e AM come in Italia). */
export const COVERS = { AM: ['AM'], A1: ['A1', 'AM'], A2: ['A2', 'A1', 'AM'], A: ['A', 'A2', 'A1', 'AM'], B1: ['B1', 'AM'], B: ['B', 'B1', 'A1', 'AM'] };

/** Categoria richiesta da un modello (null = nessuna patente: bici e monopattini). */
export function requiredLicense(model) {
  const d = VEHICLE_MODELS[model];
  if (!d || d.hidden) return null;
  if (d.kind === 'bike' || d.kind === 'kick') return null;
  if (d.kind === 'quad') return 'B1';
  if (d.kind === 'scooter') return (d.cc || 50) <= 50 ? 'AM' : 'A1';
  if (d.kind === 'moto') {
    if ((d.cc || 0) <= 125) return 'A1';
    return d.style === 'sport' || d.style === 'hyper' || (d.cc || 0) > 700 ? 'A' : 'A2';
  }
  return 'B';
}

/** Il modello ha il cambio a marce (per il codice 78: patente AM presa con il mezzo automatico). */
const hasGears = (model) => !!(VEHICLE_MODELS[model] && VEHICLE_MODELS[model].gears);

/**
 * Le patenti possedute permettono di guidare il modello? held = { AM: { day, auto }, ... }.
 * Ritorna { ok, need, by, auto } (by = patente che lo copre, auto = solo cambio automatico).
 */
export function licenseFor(held, model) {
  const need = requiredLicense(model);
  if (!need) return { ok: true, need: null, by: null };
  let autoOnly = false;
  for (const cat of LICENSE_ORDER) {
    const h = held && held[cat];
    if (!h || !COVERS[cat].includes(need)) continue;
    // Codice 78: la patente presa con il mezzo automatico vale solo per i mezzi senza marce della stessa categoria
    if (h.auto && cat === need && hasGears(model)) { autoOnly = true; continue; }
    return { ok: true, need, by: cat };
  }
  return { ok: false, need, by: null, auto: autoOnly };
}

/** Elenco breve delle patenti possedute: «AM (cod. 78) · B». */
export function licenseList(held) {
  const out = [];
  for (const cat of LICENSE_ORDER) if (held && held[cat]) out.push(held[cat].auto ? `${cat} (cod. 78)` : cat);
  return out.join(' · ');
}

/** Salvataggi precedenti alle patenti: chi possedeva già un mezzo riceve la patente per guidarlo. */
export function legacyLicenses(vehicles) {
  const held = {};
  for (const v of vehicles || []) {
    if (!v || (v.owner && v.owner !== 'player')) continue;
    const need = requiredLicense(v.model);
    if (need && !held[need]) held[need] = { day: 0, auto: false, legacy: true };
  }
  return held;
}

/* ---------------- Targhe ---------------- */
// Lettere delle targhe italiane (senza I, O, Q, U)
const PLATE_L = 'ABCDEFGHJKLMNPRSTVWXYZ';

function hashUid(uid) {
  let h = 2166136261;
  const s = String(uid || '');
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Targa del veicolo ricavata dal suo identificativo (sempre la stessa, nessun salvataggio in più):
 * auto «AB 123 CD», moto e quad «AB 12345», ciclomotori 50cc 6 caratteri «X2B4C7», bici e monopattini nessuna.
 */
export function plateFor(model, uid) {
  const d = VEHICLE_MODELS[model];
  if (!d || d.kind === 'bike' || d.kind === 'kick') return '';
  let h = hashUid(uid);
  const next = (n) => { h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; h = (h + 0x9e3779b9) >>> 0; return h % n; };
  const L = () => PLATE_L[next(PLATE_L.length)];
  const D = () => String(next(10));
  const need = requiredLicense(model);
  if (need === 'AM') return `${L()}${D()}${L()}${D()}${L()}${D()}`;
  if (d.kind === 'scooter' || d.kind === 'moto' || d.kind === 'quad') return `${L()}${L()} ${D()}${D()}${D()}${D()}${D()}`;
  // Le auto nuove partono dalle serie più recenti (G…)
  return `${'FGH'[next(3)]}${L()} ${D()}${D()}${D()} ${L()}${L()}`;
}

/* ---------------- Quiz teorico (vero/falso) ---------------- */
// G = norme generali, M = moto e ciclomotori, C = automobili e quadricicli
export const THEORY = {
  G: [
    ['Il semaforo giallo fisso impone di fermarsi, a meno che non si sia così vicini all\'incrocio da non poterlo fare in sicurezza.', true],
    ['Con il semaforo rosso è consentito svoltare a destra se l\'incrocio è libero.', false],
    ['Il segnale di STOP obbliga a fermarsi sempre, anche se l\'incrocio è libero.', true],
    ['Il triangolo bianco rovesciato con il bordo rosso indica «dare precedenza».', true],
    ['In assenza di segnali, all\'incrocio si dà la precedenza ai veicoli che arrivano da sinistra.', false],
    ['Nelle rotatorie con il segnale «dare precedenza» all\'ingresso, chi entra lascia passare chi circola sull\'anello.', true],
    ['Il limite di velocità generale nei centri abitati è di 50 km/h.', true],
    ['In autostrada il limite massimo per le automobili è sempre di 150 km/h.', false],
    ['Le frecce di direzione vanno azionate prima di svoltare o di cambiare corsia.', true],
    ['Le quattro frecce servono a segnalare un veicolo fermo in una situazione di pericolo.', true],
    ['Si può sorpassare vicino a un dosso o in una curva senza visibilità, se si va piano.', false],
    ['Il sorpasso si effettua di norma a sinistra.', true],
    ['Con la strada bagnata lo spazio di frenata aumenta.', true],
    ['La distanza di sicurezza deve permettere di fermarsi senza urtare il veicolo che precede.', true],
    ['Per i neopatentati, nei primi tre anni, il tasso alcolemico consentito alla guida è zero.', true],
    ['Alla guida è consentito telefonare con il vivavoce o con l\'auricolare.', true],
    ['Tenere il telefono in mano mentre si guida è permesso quando si è fermi al semaforo.', false],
    ['Davanti alle strisce pedonali bisogna fermarsi per lasciar attraversare i pedoni.', true],
    ['Gli abbaglianti vanno spenti quando si incrocia un altro veicolo, per non abbagliarlo.', true],
    ['Nei centri abitati il clacson si può usare liberamente, anche senza un pericolo.', false],
    ['I segnali rotondi a sfondo blu indicano un obbligo, quelli con il bordo rosso un divieto.', true],
    ['Il segnale di senso vietato indica che non si può entrare in quella strada.', true],
    ['Quando un agente con la paletta ti fa segno di fermarti, devi accostare e fermarti.', true],
    ['Chi guida deve avere con sé la patente e il documento di circolazione del veicolo.', true],
    ['Dopo un incidente si può ripartire senza fermarsi, se i danni sembrano lievi.', false],
    ['La linea bianca tratteggiata al centro della carreggiata si può oltrepassare.', true],
    ['La linea continua al centro della carreggiata si può superare per sorpassare se non arriva nessuno.', false],
    ['La velocità va adeguata alle condizioni della strada, del traffico e della visibilità.', true],
  ],
  M: [
    ['Su moto e ciclomotori il casco omologato è obbligatorio per chi guida e per il passeggero.', true],
    ['Il casco si può tenere slacciato se si percorrono pochi metri.', false],
    ['Con la moto si può viaggiare affiancati a un\'altra moto nella stessa corsia.', false],
    ['In curva la moto si inclina verso l\'interno: gas e freni vanno dosati con dolcezza.', true],
    ['Per frenare con la moto conviene usare insieme il freno anteriore e quello posteriore.', true],
    ['Il ciclomotore 50cc può circolare in autostrada.', false],
    ['Con la patente AM si guidano i ciclomotori che non superano i 45 km/h.', true],
    ['La patente A2 consente di guidare moto con una potenza fino a 35 kW.', true],
    ['Con la moto si può salire sul marciapiede per superare la coda.', false],
    ['Moto e ciclomotori devono tenere accesi gli anabbaglianti anche di giorno.', true],
    ['L\'impennata sulla strada pubblica è consentita se non ci sono altri veicoli.', false],
    ['Sul ciclomotore si può portare un passeggero solo se il documento di circolazione lo prevede.', true],
    ['La patente A1 consente di guidare moto fino a 125cc e 11 kW.', true],
  ],
  C: [
    ['Le cinture di sicurezza vanno allacciate anche sui sedili posteriori.', true],
    ['I bambini piccoli devono viaggiare su seggiolini omologati adatti al loro peso.', true],
    ['Con l\'airbag non è necessario allacciare la cintura di sicurezza.', false],
    ['La patente B consente di guidare automobili fino a 3,5 tonnellate.', true],
    ['Prima di aprire la portiera bisogna controllare che non arrivino veicoli o ciclisti.', true],
    ['Se ci si ferma per un\'emergenza in autostrada si indossa il giubbotto ad alta visibilità.', true],
    ['Il triangolo va posizionato ad almeno 50 metri dal veicolo fermo.', true],
    ['Le gomme con il battistrada consumato aumentano il rischio di aquaplaning.', true],
    ['Si può parcheggiare sulle strisce pedonali per pochi minuti con le quattro frecce accese.', false],
    ['Il freno a mano va tirato quando si parcheggia, soprattutto in pendenza.', true],
    ['In autostrada la retromarcia è consentita per tornare a un\'uscita appena superata.', false],
    ['In Italia la patente B consente di guidare anche le moto fino a 125cc.', true],
    ['Per guidare il quad 125cc serve la patente B1 oppure la patente B.', true],
  ],
};

/** Pool di domande per categoria: generali + specifiche (moto per AM/A1/A2/A, auto per B e B1). */
function poolsFor(cat) {
  return cat === 'B' || cat === 'B1' ? [THEORY.C, THEORY.G] : [THEORY.M, THEORY.G];
}

/**
 * Domande del quiz di una categoria (ordine casuale con rng): circa il 40% specifiche, il resto generali.
 * Ritorna [{ q, a }] con a = risposta esatta (true = VERO).
 */
export function buildTheory(cat, rng = Math.random) {
  const n = LICENSES[cat].quiz;
  const [spec, gen] = poolsFor(cat);
  const shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const k = Math.min(spec.length, Math.round(n * 0.4));
  const picked = [...shuffle(spec).slice(0, k), ...shuffle(gen).slice(0, n - k)];
  return shuffle(picked).map(([q, a]) => ({ q, a }));
}
