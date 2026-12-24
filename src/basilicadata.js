// Basiliche e grandi chiese visitabili: per ogni città con un monumento sacro in Piazza del Monumento nome, stile
// dell'interno, posizione dell'ingresso (rispetto al centro della piazza), prezzo base del biglietto e qualche notizia
// vera da farsi raccontare dal sacerdote. Solo dati e funzioni pure: lo usano il mondo, l'interno e il gioco.
import { priceMult } from './birthdata.js';

/**
 * style: chiave di LOOKS (basilica.js). at: [x, z] del portale, davanti = distanza a cui ci si ferma. rite: 'cattolica' |
 * 'luterana' | 'ortodossa' | 'islam'. price 0 = ingresso libero.
 */
export const BASILICAS = {
  milano: { name: 'Duomo di Milano', style: 'duomo', at: [0, 23.4], price: 10, story: [
    'I lavori cominciarono nel 1386, per volontà del vescovo Antonio da Saluzzo e di Gian Galeazzo Visconti, e sono durati quasi sei secoli.',
    'È costruito con il marmo di Candoglia, che arrivava in città su chiatte lungo i Navigli. In alto, sulla guglia maggiore, veglia la Madonnina dorata, dal 1774.',
    'Le navate sono cinque e i pilastri cinquantadue, come le settimane dell\'anno.'] },
  zagabria: { name: 'Cattedrale di Zagabria', style: 'gotica', at: [0, 23.4], price: 6, story: [
    'È dedicata all\'Assunzione di Maria e ai santi Stefano e Ladislao. La prima chiesa in questo luogo è della fine del XI secolo.',
    'Le due torri neogotiche nacquero dopo il terremoto del 1880; un altro terremoto, nel 2020, le ha ferite di nuovo.'] },
  praga: { name: 'Chiesa di Santa Maria di Týn', style: 'gotica', at: [0, 23.4], price: 5, story: [
    'Le due torri dominano la piazza della Città Vecchia; la chiesa gotica fu iniziata nel Trecento.',
    'Qui è sepolto l\'astronomo Tycho Brahe. L\'organo del 1673 è il più antico di Praga.'] },
  tallinn: { name: 'Chiesa di Sant\'Olaf', style: 'bianca', at: [0, 25.8], price: 5, rite: 'luterana', story: [
    'La sua guglia, alta oltre centoventi metri, guidava le navi verso il porto e attirò molti fulmini.',
    'L\'interno è sobrio e bianco: volte alte, poche immagini, tanta luce.'] },
  firenze: { name: 'Cattedrale di Santa Maria del Fiore', style: 'firenze', at: [0, 38.3], price: 12, story: [
    'La prima pietra fu posata nel 1296 su progetto di Arnolfo di Cambio.',
    'La cupola di Filippo Brunelleschi, finita nel 1436, fu alzata senza centine di legno: è ancora la più grande in muratura mai costruita.',
    'Sotto la cupola Vasari e Zuccari dipinsero il Giudizio Universale.'] },
  bari: { name: 'Basilica di San Nicola', style: 'romanica', at: [0, 26.8], price: 5, story: [
    'Fu costruita per custodire le reliquie di San Nicola, portate da Myra nel 1087 da un gruppo di marinai baresi.',
    'È un luogo caro sia ai cattolici sia agli ortodossi, che vengono a pregare nella cripta.'] },
  catanzaro: { name: 'Duomo di Catanzaro', style: 'barocca', at: [0, 26.8], price: 4, story: [
    'La cattedrale normanna del XII secolo fu più volte abbattuta dai terremoti e dalle bombe del 1943.',
    'Quella di oggi, dedicata a Santa Maria Assunta, è stata ricostruita negli anni Cinquanta.'] },
  lubiana: { name: 'Chiesa Francescana dell\'Annunciazione', style: 'barocca', at: [0, 26.8], price: 4, story: [
    'La facciata rosa guarda il Ponte Triplo; la chiesa fu costruita tra il 1646 e il 1660.',
    'L\'altare maggiore è opera di Francesco Robba, lo scultore della Fontana dei Fiumi della Carniola.'] },
  lavalletta: { name: 'Basilica di Nostra Signora del Monte Carmelo', style: 'barocca', at: [0, 37.4], price: 6, story: [
    'La grande cupola ovale, alta più di quaranta metri, si vede da tutto il porto.',
    'La chiesa del Cinquecento fu distrutta nella Seconda guerra mondiale e ricostruita tra il 1958 e il 1981.'] },
  vaticano: { name: 'Basilica di San Pietro', style: 'sanpietro', at: [0, -23.8], price: 10, story: [
    'Sorge sul luogo dove la tradizione pone la tomba dell\'apostolo Pietro. La costruzione cominciò nel 1506 e fu consacrata nel 1626.',
    'Ci lavorarono Bramante, Raffaello, Michelangelo e Maderno. Il baldacchino di bronzo sopra l\'altare è di Gian Lorenzo Bernini.'] },
  helsinki: { name: 'Cattedrale di Helsinki', style: 'neoclassica', at: [0, 37.4], price: 5, rite: 'luterana', story: [
    'La progettò Carl Ludvig Engel e fu finita nel 1852. La cupola verde e le quattro cupole minori si vedono dal mare.',
    'Dentro è bianca e semplice, come vuole la tradizione luterana.'] },
  reykjavik: { name: 'Hallgrímskirkja', style: 'nordica', at: [0, 6.4], price: 7, rite: 'luterana', story: [
    'Guðjón Samúelsson la disegnò nel 1937 ispirandosi alle colonne di basalto dell\'Islanda. È stata consacrata nel 1986.',
    'Il grande organo a canne, del 1992, ha più di cinquemila canne.'] },
  sofia: { name: 'Cattedrale Aleksandr Nevskij', style: 'bizantina', at: [0, 26.4], price: 5, rite: 'ortodossa', story: [
    'È in stile neobizantino; i lavori principali si svolsero tra il 1904 e il 1912.',
    'Può accogliere migliaia di persone. L\'iconostasi è di marmo e onice.'] },
  belgrado: { name: 'Tempio di San Sava', style: 'bizantina', at: [0, 26.4], price: 5, rite: 'ortodossa', story: [
    'È una delle chiese ortodosse più grandi del mondo, dedicata al fondatore della Chiesa serba.',
    'Il mosaico della cupola copre più di mille metri quadrati.'] },
  kiev: { name: 'San Michele dalle Cupole d\'Oro', style: 'bizantina', at: [0, 26.4], price: 4, rite: 'ortodossa', story: [
    'Il monastero nacque nel 1108. Fu demolito negli anni Trenta del Novecento e ricostruito nel 1999.'] },
  mosca: { name: 'Cattedrale di San Basilio', style: 'bizantina', at: [0, 13.6], price: 9, rite: 'ortodossa', story: [
    'La fece costruire Ivan il Terribile tra il 1555 e il 1561, dopo la presa di Kazan\'.',
    'Sono nove chiese riunite attorno a quella centrale, ognuna con la sua cupola colorata.'] },
  istanbul: { name: 'Moschea del Sultano', style: 'moschea', at: [0, 32.4], price: 0, rite: 'islam', story: [
    'Le moschee imperiali di Istanbul hanno una grande cupola centrale appoggiata su semicupole, e pareti di maioliche di İznik.'] },
  sarajevo: { name: 'Moschea di Gazi Husrev-beg', style: 'moschea', at: [0, 32.4], price: 0, rite: 'islam', story: [
    'Fu costruita nel 1531 per volere del governatore Gazi Husrev-beg ed è la più importante della Bosnia.'] },
};

export const VISIT_HOURS = [8, 19]; // ultimo ingresso alle 18:30

/** Prezzo del biglietto nella città (intero), in euro. */
export function visitPrice(city) {
  const b = BASILICAS[city.id];
  return b && b.price ? Math.max(2, Math.round(b.price * (0.6 + 0.4 * priceMult(city)))) : 0;
}

/** Stile della cattedrale di ogni città (porta 'cathedral'): diverso da quello del monumento, sempre lo stesso. */
export function cathedralStyle(city) {
  const own = BASILICAS[city.id] && BASILICAS[city.id].style, opts = ['barocca', 'gotica', 'romanica'].filter((s) => s !== own && !(own === 'duomo' && s === 'gotica'));
  let h = 7;
  for (const c of city.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return opts[h % opts.length];
}
