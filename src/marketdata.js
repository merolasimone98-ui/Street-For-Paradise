// PassaMano, l'usato tra privati: valori, tempi, caratteri degli acquirenti e frasi della chat. Solo dati e funzioni pure
// (nessun import di servizi): la logica è in usedmarket.js, l'acquirente in carne e ossa in buyers.js, gli amici in marketnet.js.
import { TUNING, VEHICLE_MODELS } from './items.js';
import { formatMoney } from './birthdata.js';

export const MAX_ADS = 4; // annunci aperti insieme
export const OPEN_HOURS = [8, 21]; // ore in cui un acquirente viene al garage
export const STAY = 75; // minuti di gioco che aspetta davanti al garage
export const CHATS_PER_AD = 3;
export const PAY_CASH = 5000; // €: oltre questa cifra si paga con un bonifico (se hai il conto in banca)
const PRIVATE = 0.8; // un privato paga fino all'80% del listino (il concessionario ritira al 55%)

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** Prezzo «tondo» come lo scriverebbe una persona. */
export function nice(x) {
  const s = x < 300 ? 5 : x < 1500 ? 10 : x < 6000 ? 50 : x < 40000 ? 100 : 500;
  return Math.max(s, Math.round(x / s) * s);
}

/** Parte del tuning che un acquirente è disposto a pagare. */
function extras(model, tune) {
  const m = VEHICLE_MODELS[model], c = TUNING.cost, k = clamp(m.price / 33500, 0.12, 2.2);
  if (!tune) return 0;
  let sum = 0;
  if (tune.rims != null) sum += c.rims;
  if (tune.lowered) sum += c.lowered;
  if (tune.tint) sum += c.tint;
  if (tune.neon != null) sum += c.neon;
  if (tune.brakes) sum += c.brakes;
  for (let i = 1; i <= (tune.engine || 0); i++) sum += c[`engine${i}`] || 0;
  return sum * k * 0.3;
}

/** Valore di mercato tra privati: listino, condizioni (0-100), chilometri (m) e una parte del tuning. */
export function valueOf({ model, health, odo, tune }) {
  const m = VEHICLE_MODELS[model];
  if (!m) return 0;
  const km = Math.max(0, (odo || 0) / 1000 - 15);
  return nice((m.price * PRIVATE + extras(model, tune)) * (0.32 + 0.68 * clamp(health, 0, 100) / 100) * (1 - 0.22 * (1 - Math.exp(-km / 900))));
}

/** Com'è il prezzo rispetto al valore: decide quanto in fretta scrivono (secondi veri, prima e successive volte). */
export function priceMood(ratio) {
  if (ratio <= 0.85) return { id: 'low', text: 'Un affare: ti scriveranno subito', wait: [35, 80] };
  if (ratio <= 1.04) return { id: 'fair', text: 'Prezzo giusto: ti scriveranno presto', wait: [70, 150] };
  if (ratio <= 1.2) return { id: 'high', text: 'Un po\' alto: aspettati offerte più basse', wait: [130, 260] };
  if (ratio <= 1.45) return { id: 'dear', text: 'Alto: scriverà chi vuole trattare', wait: [240, 420] };
  return { id: 'mad', text: 'Troppo alto: difficile che qualcuno scriva', wait: [420, 720] };
}

export const condText = (h) => (h >= 92 ? 'Ottime' : h >= 75 ? 'Buone' : h >= 50 ? 'Discrete' : h >= 25 ? 'Da sistemare' : 'Da riparare');
export const kmText = (m) => `${Math.round((m || 0) / 1000).toLocaleString('it-IT')} km`;

/* ---------------------------------------------------------------------------------------------------------------
   Acquirenti
   --------------------------------------------------------------------------------------------------------------- */
/**
 * budget = quanto può spendere rispetto al valore; open = prima offerta rispetto a quello che può spendere;
 * step = quanto si avvicina a ogni rilancio; patience = rilanci prima dell'ultima offerta; asks = domande prima di offrire;
 * shift = probabilità che l'orario proposto non gli vada bene; last = probabilità che ritratti all'ultimo davanti al veicolo.
 */
export const KINDS = {
  warm: { budget: [0.98, 1.1], open: 0.93, step: 0.55, patience: 3, asks: ['why'], shift: 0.25, last: 0.1, checks: 3 },
  haggler: { budget: [0.92, 1.05], open: 0.8, step: 0.36, patience: 4, asks: ['damage'], shift: 0.25, last: 0.65, checks: 3 },
  hurry: { budget: [1, 1.14], open: 0.97, step: 0.7, patience: 2, asks: [], shift: 0.12, last: 0, checks: 2 },
  picky: { budget: [0.96, 1.08], open: 0.9, step: 0.45, patience: 3, asks: ['damage', 'papers'], shift: 0.4, last: 0.3, checks: 4 },
  young: { budget: [0.87, 1], open: 0.9, step: 0.5, patience: 3, asks: ['why'], shift: 0.2, last: 0.15, checks: 2 },
};
const MIX = { low: ['warm', 'hurry', 'young', 'picky', 'warm'], fair: ['warm', 'hurry', 'haggler', 'picky', 'young'], high: ['haggler', 'warm', 'picky', 'haggler'], dear: ['haggler', 'haggler', 'picky'], mad: ['haggler'] };
export const pickKind = (mood, rnd) => { const m = MIX[mood]; return m[Math.floor(rnd() * m.length)]; };

/** Frasi dell'acquirente. v = nome del veicolo, p = prezzo già scritto, t = «oggi alle 15:30». */
export const SAY = {
  hello: {
    warm: (v) => `Ciao! Ti scrivo per l'annuncio «${v}». È ancora in vendita?`,
    haggler: (v) => `Buongiorno, scrivo per l'annuncio «${v}». Se ci accordiamo sul prezzo concludiamo subito.`,
    hurry: (v) => `Salve, mi serve un mezzo al più presto e ho visto l'annuncio «${v}». È ancora in vendita?`,
    picky: (v) => `Buongiorno, l'annuncio «${v}» mi interessa, ma prima di venire vorrei qualche informazione. È ancora in vendita?`,
    young: (v) => `Ehi! Cerco il mio primo mezzo e l'annuncio «${v}» mi piace un sacco. C'è ancora?`,
  },
  ask: {
    why: 'Come mai hai deciso di vendere?',
    damage: 'Ci sono danni che nelle foto non si vedono?',
    papers: 'Documenti e assicurazione sono in regola?',
  },
  full: (p) => `Il prezzo mi va bene: ${p}. Quando posso venire a vedere?`,
  offer: {
    warm: (p) => `Ci sto pensando seriamente. Scenderesti a ${p}?`,
    haggler: (p) => `Ti do ${p}, soldi in mano e senza storie.`,
    hurry: (p) => `Chiudiamo a ${p}? Vengo appena puoi.`,
    picky: (p) => `Ho confrontato altri annunci: per me il prezzo corretto è ${p}.`,
    young: (p) => `Ho messo da parte ${p}: può bastare?`,
  },
  dear: (p) => `A quel prezzo non ci arrivo. Posso offrirti ${p}.`,
  more: (p) => `Posso arrivare a ${p}.`,
  last: (p) => `Più di così non posso: ${p}. È la mia ultima offerta.`,
  yes: (p) => `Va bene, ${p}. Quando posso venire a vedere?`,
  deal: 'Affare fatto! Quando posso venire a vedere?',
  quit: 'È troppo per me, lascio perdere. Grazie lo stesso.',
  timeOk: (t) => `Perfetto, ci vediamo ${t} davanti al tuo garage.`,
  timeNo: (t) => `A quell'ora non riesco. Facciamo ${t}?`,
  coming: 'Sto arrivando!',
  here: 'Sono davanti al garage.',
  late: 'Io sono qui davanti. Tu dove sei?',
  missed: 'Ho aspettato, ma non ti ho visto. Vuoi che ci riproviamo un\'altra volta?',
  missed2: 'Non c\'eri neanche stavolta. Lascio perdere.',
  noCar: 'Il veicolo non c\'era. Fammi sapere quando ci sarà e ci riproviamo.',
  cancel: 'Peccato! Se cambi idea scrivimi.',
  later: 'Allora dimmi tu quando posso ripassare.',
  gone: 'Ho visto che l\'annuncio non c\'è più. Peccato!',
  bye: 'Capisco, grazie lo stesso.',
  after: ['Tutto perfetto, grazie ancora!', 'Ci sto girando da ore: va che è una meraviglia!', 'L\'ho fatto vedere al meccanico: tutto a posto. Grazie!'],
};

/** Frasi a voce, davanti al garage (buyers.js). n = nome, p = prezzo già scritto. */
export const SEE = {
  greet: {
    warm: (n) => `Ciao! Sono ${n}, ci siamo scritti per l'annuncio. Me lo fai vedere?`,
    haggler: (n) => `Buongiorno, sono ${n}. Vediamo se è l'affare che dici.`,
    hurry: (n) => `Salve, sono ${n}. Ho poco tempo: dov'è il veicolo?`,
    picky: (n) => `Buongiorno, sono ${n}. Se non hai fretta vorrei guardarlo con calma.`,
    young: (n) => `Ehi, sono ${n}! Non vedo l'ora di vederlo dal vivo.`,
  },
  again: 'Allora, me lo fai vedere?',
  absent: 'Ma il veicolo dov\'è? Qui non lo vedo.',
  police: 'Hai la polizia alle calcagna? Prima risolvi quella faccenda, io aspetto.',
  waiting: 'Va bene, ti aspetto qui. Non farmi fare notte!',
  outside: 'D\'accordo, ci vediamo qui fuori.',
  follow: 'Permesso? Vengo dentro con te.',
  later: 'Va bene, sarà per un\'altra volta.',
  moved: 'Ehi, dove lo porti? Non avevo finito di guardarlo!',
  ready: 'Ho visto tutto. Ne parliamo?',
  body: ['La carrozzeria è come nelle foto.', 'Qualche segno, niente di grave.', 'Qui c\'è una bella botta…'],
  engine: ['Con così pochi chilometri il motore è come nuovo.', 'Il motore è in ordine.', 'Questo motore ha bisogno del meccanico.'],
  wheels: ['Gomme e freni a posto.', 'Le gomme sono da rivedere.', 'Che cerchi! Questi fanno la differenza.'],
  chain: ['Catena e freni a posto.', 'La catena è da sistemare.'],
  inside: ['Dentro è tenuto bene.', 'E il certificato di assicurazione? Qui non c\'è.'],
  good: (p) => `È proprio come nell'annuncio. Affare fatto a ${p}!`,
  lied: (p) => `Mi avevi scritto che non c'erano danni, e invece guarda qui. Ti do ${p}, prendere o lasciare.`,
  worse: (p) => `Nell'annuncio era messo meglio: qui c'è un danno nuovo. Posso darti ${p}.`,
  paper: (p) => `Avevi detto che l'assicurazione era in regola, e invece no. Facciamo ${p}.`,
  last: (p) => `Visto dal vivo… facciamo ${p} e lo prendo subito.`,
  dead: 'Ma non parte nemmeno! Così non lo compro, mi dispiace.',
  fine: (p) => `E va bene, ci ho provato: ${p}, come d'accordo.`,
  noDeal: 'Allora non se ne fa niente. Peccato per il viaggio.',
  refuse: 'Potevi dirmelo prima di farmi venire fin qui…',
  sign: 'Se è tutto chiaro, manca solo la tua firma.',
  cash: (p) => `Ecco ${p}. Contali pure.`,
  bank: (p) => `Bonifico fatto: ${p}. Controlla pure.`,
  bye: 'Grazie! Lo tratterò bene.',
  hurt: 'Mi hai fatto male! Tieniti pure il tuo veicolo.',
};

/** Le tue risposte pronte. */
export const REPLY = {
  yes: 'Sì, è ancora in vendita.',
  no: 'Mi dispiace, non è più in vendita.',
  other: 'Ho preso un altro mezzo.',
  money: 'Mi servono soldi in fretta.',
  unused: 'Lo uso poco: sta sempre in garage.',
  clean: 'No, nessun danno.',
  honest: 'Qualche botta c\'è: le condizioni sono quelle dell\'annuncio.',
  see: 'Vieni a vedere di persona e controlla tutto.',
  papers: 'Sì, tutto in regola.',
  half: 'I documenti sì, l\'assicurazione va rifatta.',
  accept: (p) => `D'accordo, ${p}.`,
  counter: (p) => `Facciamo ${p}.`,
  firm: 'Il prezzo è quello dell\'annuncio.',
  refuse: 'No, grazie.',
  time: (t) => `Ti va bene ${t}?`,
  timeYes: (t) => `Va bene, ${t}.`,
  timeOther: 'Preferisco un altro orario.',
  move: 'Dobbiamo cambiare orario.',
  cancel: 'Devo annullare l\'appuntamento, mi dispiace.',
  retry: 'Scusami! Riproviamo.',
  drop: 'Meglio lasciar perdere.',
};

/** Colori degli avatar della chat (iniziali). */
export const FACES = ['#c2410c', '#0f766e', '#1d4ed8', '#7e22ce', '#be123c', '#4d7c0f', '#0369a1', '#a16207'];

/** Prima offerta di un acquirente: sul prezzo chiesto se ci arriva, altrimenti su quello che può spendere. */
export function firstOffer(kind, price, max) {
  const K = KINDS[kind], top = Math.min(price, max);
  return Math.min(price, nice(top * K.open));
}

export const euro = formatMoney;
