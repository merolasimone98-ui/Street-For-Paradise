// Dati del Centro Civico (Comune e Agenzia Assicurativa): solo costanti e funzioni pure (nessuna grafica).
// Si trova a nord-ovest, sulla linea della strada x = −261 (taxi e navigatore ci arrivano da soli).
import { priceMult } from './birthdata.js';

export const CIVIC = {
  roadX: -261, roadZ0: -442, roadZ1: -500, kerbZ: -492, turnW: -330, turnE: -204, // strada d'accesso dalla circonvallazione
  z0: -442, z1: -508, // piazzale (le facciate stanno a z1)
  x0: -345, x1: -190,
  hall: { x: -304, z: -530, hw: 33, hd: 22 }, // Comune: centro e metà misure
  agency: { x: -226, z: -526, hw: 22, hd: 18 }, // Agenzia Assicurativa
};

/** 1 sul Centro Civico e sulla sua strada, 0 lontano (bordo sfumato). */
export function civicMask(x, z) {
  if (z > -400) return 0;
  const C = CIVIC;
  const dx = Math.max(0, C.x0 - x, x - C.x1), dz = Math.max(0, -562 - z, z + 436);
  const t = Math.min(1, Math.hypot(dx, dz) / 30);
  return 1 - t * t * (3 - 2 * t);
}

/* =====================================================================
   Comune: documenti e certificati
   ===================================================================== */
/** Orario degli sportelli (chiuso la domenica e nei festivi). */
export const HALL_HOURS = [8, 18];
/** Il palazzo (atrio, mostra, sala del consiglio e dei matrimoni) si visita ogni giorno. */
export const HALL_OPEN = [7, 22];
/** Durata dei documenti rilasciati dal Comune, in giorni di gioco (1 giorno = 1 ora reale). */
export const DOC_DAYS = { id: 365, health: 180, passport: 365 };
/** I primi documenti sono quelli di quando eri minorenne: scadono pochi giorni dopo l'inizio. */
export const FIRST_DOC_DAYS = { id: 30, health: 45 };
/** Con quanti giorni di anticipo si può rinnovare. */
export const RENEW_AHEAD = 20;

/** Pratiche dello sportello: costo base (prima del prestigio della città), minuti di attesa alla lavorazione. */
export const HALL_SERVICES = {
  id: { name: 'Carta d\'identità', icon: '🪪', fee: 22, item: 'carta_identita', desc: 'Prima emissione, rinnovo o duplicato: serve una fototessera, scattata allo sportello.' },
  health: { name: 'Tessera sanitaria', icon: '💚', fee: 0, item: 'tessera_sanitaria', desc: 'Rinnovo o duplicato della tessera sanitaria nazionale. Gratuita.' },
  passport: { name: 'Passaporto', icon: '📕', fee: 116, item: 'passaporto', desc: 'Serve per i voli verso i Paesi in cui la carta d\'identità non basta.' },
  residence: { name: 'Certificato di residenza', icon: '📄', fee: 16, item: 'cert_residenza', desc: 'Attesta l\'indirizzo della tua casa. Vale 90 giorni.' },
  family: { name: 'Stato di famiglia', icon: '👪', fee: 16, item: 'cert_famiglia', desc: 'La composizione della tua famiglia anagrafica. Vale 90 giorni.' },
  birth: { name: 'Estratto di nascita', icon: '👶', fee: 16, item: 'cert_nascita', desc: 'Data, ora e luogo della tua nascita, dal registro dello stato civile.' },
};
export const CERT_DAYS = 90;
export const hallFee = (id, city) => (HALL_SERVICES[id].fee ? Math.max(5, Math.round(HALL_SERVICES[id].fee * priceMult(city))) : 0);

/* =====================================================================
   Agenzia Assicurativa
   ===================================================================== */
export const AGENCY_HOURS = [8, 20];
/** Durate della polizza: giorni e moltiplicatore sul premio di 30 giorni (più è lunga, meno costa al giorno). */
export const POLICY_TERMS = [
  { days: 30, k: 1, name: '30 giorni' },
  { days: 90, k: 2.6, name: '90 giorni' },
  { days: 365, k: 8.5, name: 'Un anno' },
];
/** Coperture: RC obbligatoria oppure Kasko (paga anche i danni al tuo mezzo). */
export const POLICY_PLANS = {
  rc: { name: 'RC Auto', desc: 'La copertura obbligatoria: in regola ai posti di blocco.' },
  kasko: { name: 'Kasko completa', desc: 'RC più i danni al tuo mezzo: in officina e con il carro attrezzi paghi solo il 20% della riparazione.' },
};
export const KASKO_SHARE = 0.2;

/** Premio base di 30 giorni per tipo di mezzo (€) e quota sul valore del veicolo. */
const KIND_BASE = { scooter: 14, moto: 26, quad: 24, car_small: 30, car: 38, suv: 48, sport: 72 };
const KIND_VALUE = { scooter: 0.0045, moto: 0.005, quad: 0.0045, car_small: 0.0035, car: 0.0034, suv: 0.0036, sport: 0.0042 };
/** Bici e monopattini non hanno obbligo di assicurazione. */
export const insurable = (kind) => kind in KIND_BASE;

/**
 * Premio in euro: tipo di mezzo + quota del suo valore, scontato dalla classe di merito (anni senza incidenti: cls 1-14)
 * e adeguato alla città. plan = 'rc' | 'kasko', term = indice di POLICY_TERMS.
 */
export function premium(kind, value, plan, term, city, cls = 14) {
  if (!insurable(kind)) return 0;
  const merit = 0.62 + 0.38 * ((Math.max(1, Math.min(14, cls)) - 1) / 13);
  const rc = (KIND_BASE[kind] + value * KIND_VALUE[kind]) * merit;
  const kasko = plan === 'kasko' ? KIND_BASE[kind] * 0.6 + value * 0.0075 : 0;
  return Math.max(8, Math.round((rc + kasko) * POLICY_TERMS[term].k * (0.7 + 0.3 * priceMult(city))));
}

/** Sanzione per chi circola senza assicurazione (Codice della Strada, art. 193). */
export const NO_INSURANCE_FINE = 866;
/** La prima volta l'agente lascia il tempo per mettersi in regola (giorni). */
export const GRACE_DAYS = 3;
