// Dati degli aeroporti: solo costanti e funzioni pure (nessuna grafica).
// - AIRPORTS: nome vero e codice dell'aeroporto di ogni città (dove non c'è, un aeroporto con il nome della città).
// - AIRLINES: compagnie di fantasia con i colori della livrea.
// - Orario dei voli: uno ogni FLIGHT_SLOT minuti di gioco, deterministico dal minuto assoluto: tabelloni, aerei in
//   pista, uscite d'imbarco e annunci usano sempre le stesse funzioni, quindi coincidono (anche in multiplayer).
import { getCity, priceMult, CITIES } from './birthdata.js';
import { getLanguage } from './i18n.js';
import { haversineKm } from './railway.js';

/** Etichetta dell'uscita d'imbarco: «Uscita» in italiano, «Gate» altrove (da sola «Uscita» si traduce come porta d'uscita). */
export const gateWord = () => (getLanguage() === 'it' ? 'Uscita' : 'Gate');

/** Posizione: a sud-ovest, sulla linea della strada x = −319 (taxi e navigatore ci arrivano da soli). */
export const AIRPORT = {
  x: -319, z: 540, // centro dell'aerostazione (ingressi a nord, vetrate sulla pista a sud)
  hw: 84, hd: 26, // metà larghezza e metà profondità
  F: 6, // altezza di un piano
  z0: 442, z1: 690, // piazzale … fine del piazzale aeromobili (confine giocabile)
  fence: { x0: -566, x1: -146, z0: 566.6, z1: 688 },
  stands: [-63, -21, 21, 63], // piazzole (x locali), l'aereo ha il muso verso i vetri
  laneZ: 642, // via di rullaggio del piazzale
  taxiZ: 706, // via di rullaggio parallela alla pista
  rwyZ: 765, rwyW: 45, rwyX0: -770, rwyX1: 62, // pista (decolli e atterraggi verso ovest)
  exitX: -536, // uscita dalla pista a ovest
  holdX: 40, // attesa e allineamento a est
  eastX: -186, // dal piazzale alla via parallela
};

/** Intradosso del tetto dell'aerostazione: onda lungo X, più bassa sopra i pilastri (x locale). */
export const roofY = (x) => 17.3 - 0.8 * Math.cos(((x - 77) / 14) * Math.PI * 2);

/** 1 su piazzale, aerostazione, piazzale aeromobili e pista; corridoio libero ai due capi della pista; 0 lontano. */
export function airportMask(x, z) {
  const A = AIRPORT;
  const rect = (x0, x1, z0, z1, s) => {
    const dx = Math.max(0, x0 - x, x - x1), dz = Math.max(0, z0 - z, z - z1);
    const t = Math.min(1, Math.hypot(dx, dz) / s);
    return 1 - t * t * (3 - 2 * t);
  };
  if (z < 400) return 0;
  let m = rect(A.fence.x0 - 4, A.fence.x1 + 4, 446, 700, 34);
  // Pista e prati attorno (oltre il confine giocabile)
  m = Math.max(m, rect(A.rwyX0 - 40, A.rwyX1 + 60, 690, 806, 60));
  // Corridoi di avvicinamento e di salita: la valle si allarga con la distanza
  if (z > 640) {
    const out = Math.max(0, A.rwyX0 - x, x - A.rwyX1);
    if (out > 0) {
      const w = 60 + out * 0.16, t = Math.min(1, Math.max(0, Math.abs(z - A.rwyZ) - w) / 160);
      m = Math.max(m, (1 - t * t * (3 - 2 * t)) * 0.985);
    }
  }
  return m;
}

export const AIRPORTS = {
  napoli: ['NAP', 'Napoli Capodichino'], newyork: ['JFK', 'New York JFK'], tokyo: ['HND', 'Tokyo Haneda'],
  rio: ['GIG', 'Rio de Janeiro Galeão'], berlino: ['BER', 'Berlin Brandenburg'], lagos: ['LOS', 'Lagos Murtala Muhammed'],
  mumbai: ['BOM', 'Mumbai Chhatrapati Shivaji'], cdmx: ['MEX', 'Ciudad de México Benito Juárez'], mosca: ['SVO', 'Moskva Sheremetyevo'],
  sydney: ['SYD', 'Sydney Kingsford Smith'], cairo: ['CAI', 'Cairo International'], londra: ['LHR', 'London Heathrow'],
  seoul: ['ICN', 'Seoul Incheon'], buenosaires: ['EZE', 'Buenos Aires Ezeiza'], parigi: ['CDG', 'Paris Charles de Gaulle'],
  istanbul: ['IST', 'İstanbul Havalimanı'], losangeles: ['LAX', 'Los Angeles International'], johannesburg: ['JNB', 'Johannesburg O. R. Tambo'],
  // Capoluoghi di regione italiani
  torino: ['TRN', 'Torino Caselle'], aosta: ['AOT', 'Aosta Corrado Gex'], milano: ['MXP', 'Milano Malpensa'], trento: ['TNC', 'Trento Caproni'],
  venezia: ['VCE', 'Venezia Marco Polo'], trieste: ['TRS', 'Trieste Ronchi dei Legionari'], genova: ['GOA', 'Genova Cristoforo Colombo'],
  bologna: ['BLQ', 'Bologna Guglielmo Marconi'], firenze: ['FLR', 'Firenze Amerigo Vespucci'], ancona: ['AOI', 'Ancona Falconara'],
  perugia: ['PEG', "Perugia San Francesco d'Assisi"], roma: ['FCO', 'Roma Fiumicino'], laquila: ['QAQ', "L'Aquila Preturo"],
  campobasso: ['CBX', 'Campobasso'], bari: ['BRI', 'Bari Karol Wojtyła'], potenza: ['PZX', 'Potenza'], catanzaro: ['SUF', 'Catanzaro Lamezia Terme'],
  palermo: ['PMO', 'Palermo Falcone e Borsellino'], cagliari: ['CAG', 'Cagliari Elmas'],
  // Capitali europee
  tirana: ['TIA', 'Tirana Nënë Tereza'], andorra: ['LEU', "Andorra · La Seu d'Urgell"], vienna: ['VIE', 'Wien-Schwechat'], minsk: ['MSQ', 'Minsk National'],
  bruxelles: ['BRU', 'Bruxelles-Zaventem'], sarajevo: ['SJJ', 'Sarajevo Butmir'], sofia: ['SOF', 'Sofia Vasil Levski'], zagabria: ['ZAG', 'Zagreb Franjo Tuđman'],
  nicosia: ['LCA', 'Nicosia · Larnaca'], praga: ['PRG', 'Praha Václav Havel'], copenaghen: ['CPH', 'København Kastrup'], tallinn: ['TLL', 'Tallinn Lennart Meri'],
  helsinki: ['HEL', 'Helsinki-Vantaa'], atene: ['ATH', 'Athína Elefthérios Venizélos'], budapest: ['BUD', 'Budapest Liszt Ferenc'],
  reykjavik: ['KEF', 'Reykjavík Keflavík'], dublino: ['DUB', 'Dublin Airport'], riga: ['RIX', 'Rīga Skulte'], vaduz: ['ACH', 'Vaduz · Altenrhein'],
  vilnius: ['VNO', 'Vilnius Čiurlionis'], lussemburgo: ['LUX', 'Luxembourg Findel'], lavalletta: ['MLA', 'Malta Luqa'], chisinau: ['RMO', 'Chișinău Eugen Doga'],
  monaco: ['NCE', "Monaco · Nice Côte d'Azur"], podgorica: ['TGD', 'Podgorica Golubovci'], amsterdam: ['AMS', 'Amsterdam Schiphol'], skopje: ['SKP', 'Skopje Petrovec'],
  oslo: ['OSL', 'Oslo Gardermoen'], varsavia: ['WAW', 'Warszawa Chopin'], lisbona: ['LIS', 'Lisboa Humberto Delgado'], bucarest: ['OTP', 'București Henri Coandă'],
  sanmarino: ['RMI', 'San Marino · Rimini Fellini'], belgrado: ['BEG', 'Beograd Nikola Tesla'], bratislava: ['BTS', 'Bratislava M. R. Štefánik'],
  lubiana: ['LJU', 'Ljubljana Jože Pučnik'], madrid: ['MAD', 'Madrid-Barajas'], stoccolma: ['ARN', 'Stockholm Arlanda'], berna: ['BRN', 'Bern-Belp'],
  kiev: ['KBP', 'Kyiv Boryspil'], pristina: ['PRN', 'Prishtina Adem Jashari'], vaticano: ['CIA', 'Roma Ciampino'],
};
export const airportName = (id) => (AIRPORTS[id] ? AIRPORTS[id][1] : getCity(id).city);
export const airportCode = (id) => (AIRPORTS[id] ? AIRPORTS[id][0] : id.slice(0, 3).toUpperCase());

/** Compagnie di fantasia: codice, nome e colori della livrea (fusoliera, fascia, coda). */
export const AIRLINES = [
  { code: 'PW', name: 'Paradise Airways', body: '#f7f8fa', main: '#12305e', accent: '#f0b43c', mark: 'star' },
  { code: 'SL', name: 'Aerostella', body: '#f8f7f5', main: '#a5172c', accent: '#ffffff', mark: 'wave' },
  { code: 'BJ', name: 'Boreale Jet', body: '#eef4f6', main: '#0e6a74', accent: '#8fe0c8', mark: 'aurora' },
  { code: 'RN', name: 'Rondine Air', body: '#f6f7fb', main: '#2c3f97', accent: '#e8502f', mark: 'bird' },
  { code: 'GB', name: 'Globo Linee Aeree', body: '#fbfaf6', main: '#1f6d3c', accent: '#f4c430', mark: 'globe' },
];

/* =====================================================================
   Orario
   ===================================================================== */
export const FLIGHT_SLOT = 30; // minuti di gioco tra una partenza e l'altra (75 secondi reali)
export const DEP_MIN = 5; // la partenza della fascia s è al minuto s · 30 + 5…
export const ARR_MIN = 8; // …e l'atterraggio al minuto s · 30 + 8
export const STAY = 4; // un aereo riparte 4 fasce dopo essere arrivato
export const BOARD_FROM = 25; // imbarco: da 25 minuti prima…
export const BOARD_TO = 1; // …a un minuto prima della partenza
export const MIN_LEAD = 50; // anticipo minimo per comprare un biglietto (check-in, controlli e imbarco)

function mix(n) {
  n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d);
  n = Math.imul(n ^ (n >>> 12), 0x297a2d39);
  return (n ^ (n >>> 15)) >>> 0;
}
function idHash(id) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const others = new Map();
const destinations = (cityId) => {
  if (!others.has(cityId)) others.set(cityId, CITIES.filter((c) => c.id !== cityId && c.id !== 'vaticano').map((c) => c.id));
  return others.get(cityId);
};

/** Compagnia dell'aereo che atterra nella fascia s (la stessa con cui riparte STAY fasce dopo). */
export const airlineOf = (cityId, s) => AIRLINES[mix(idHash(cityId) ^ Math.imul(s, 7919)) % AIRLINES.length];
/** Piazzola (0-3) = uscita d'imbarco − 1. */
export const standOf = (s) => ((s % 4) + 4) % 4;
export const slotAt = (abs) => Math.floor(abs / FLIGHT_SLOT);

/** Volo in partenza nella fascia s: override = { slot, to } del biglietto del giocatore (quella partenza è la sua). */
export function departure(cityId, s, override = null) {
  const al = airlineOf(cityId, s - STAY), h = mix(idHash(cityId) ^ Math.imul(s, 104729) ^ 0x51a7);
  const list = destinations(cityId);
  const to = override && override.slot === s ? override.to : list[h % list.length];
  return { slot: s, to, airline: al, number: `${al.code} ${100 + ((h >>> 8) % 880)}`, gate: standOf(s) + 1, at: s * FLIGHT_SLOT + DEP_MIN };
}

/** Volo in arrivo nella fascia s. */
export function arrival(cityId, s) {
  const al = airlineOf(cityId, s), h = mix(idHash(cityId) ^ Math.imul(s, 130363) ^ 0x2f91);
  const list = destinations(cityId);
  return { slot: s, from: list[h % list.length], airline: al, number: `${al.code} ${100 + ((h >>> 8) % 880)}`, gate: standOf(s) + 1, at: s * FLIGHT_SLOT + ARR_MIN };
}

/** Prima partenza utile a chi compra adesso un biglietto. */
export const nextSlot = (abs, lead = MIN_LEAD) => Math.ceil((abs + lead - DEP_MIN) / FLIGHT_SLOT);

/* =====================================================================
   Tariffe e documenti
   ===================================================================== */
/** Paesi in cui basta la carta d'identità; per gli altri serve il passaporto (Comune). */
const ID_CARD_OK = new Set(['IT', 'DE', 'FR', 'AL', 'AD', 'AT', 'BE', 'BA', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'GR', 'HU', 'IS', 'IE', 'LV', 'LI', 'LT', 'LU',
  'MT', 'MD', 'MC', 'ME', 'NL', 'MK', 'NO', 'PL', 'PT', 'RO', 'SM', 'RS', 'SK', 'SI', 'ES', 'SE', 'CH', 'XK', 'VA', 'TR']);
export function needsPassport(fromId, toId) {
  const a = getCity(fromId).code, b = getCity(toId).code;
  return a !== b && !(ID_CARD_OK.has(a) && ID_CARD_OK.has(b));
}

/** Volo diretto tra due città: km, durata in ore e prezzi (2 = economy, 1 = business). */
export function flightRoute(fromId, toId) {
  const A = getCity(fromId), B = getCity(toId);
  const km = Math.round(haversineKm(A, B)), flight = km / 820 + 0.6;
  const p2 = Math.round((48 + km * 0.064) * priceMult(A));
  return { km, flight, hours: flight + 0.7, price: { 2: p2, 1: Math.round(p2 * 2.5) }, passport: needsPassport(fromId, toId) };
}
