// Documenti di carta: biglietto aereo e carta d'imbarco, passaporto, certificato di assicurazione, certificati del Comune,
// biglietto d'ingresso dei monumenti, passaggio di proprietà dei veicoli usati (buyers.js, marketnet.js), avviso di
// violazione (la multa lasciata sul parabrezza o arrivata dall'autovelox, fines.js).
// Ogni documento è disegnato su canvas (coordinate in millimetri, vedi Sheet di walletart.js) con i dati veri del
// giocatore: la stessa immagine si vede nelle finestre (data-paper) e in mano al personaggio. Grafica di fantasia.
// - setPaper(tipo, dati): dati del documento del giocatore; null = nessuno (e chi guarda un amico vede il foglio senza dati).
// - paperHtml(tipo) + paintPapers(radice): il documento dentro una finestra.
import * as THREE from 'three';
import { PAPERS, Sheet, emblem, guilloche, photoBox, rosette, sheetMesh, signature } from './walletart.js';
import { airlineMark } from './aircraft.js';
import { pictogram } from './bigmat.js';
import { PBR, prng, softBox } from './pbrtex.js';
import { MOBILE } from './settings.js';
import { getLanguage, tr } from './i18n.js';

const gateLabel = () => (getLanguage() === 'it' ? 'Uscita' : 'Gate'); // come gateWord di airportdata.js (qui niente import della stazione)

const MONO = '"Consolas", "Lucida Console", "Courier New", monospace';
const PX = MOBILE ? 4.5 : 7;
const up = (s) => (s == null ? '' : String(s).toLocaleUpperCase());
const DATA = {};

/** Dati del documento del giocatore ({ key, … }: key cambia quando cambia il contenuto). */
export function setPaper(kind, data) { DATA[kind] = data || null; }
export const paperData = (kind) => DATA[kind] || null;

/** Codice a matrice di fantasia: riquadri di mira e punti deterministici. */
function matrix(S, x, y, size, seed, ink = '#14181d', n = 25) {
  const rnd = prng(seed), u = size / n;
  S.rect(x - u, y - u, size + 2 * u, size + 2 * u, '#ffffff');
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (rnd() < 0.47) S.rect(x + i * u, y + j * u, u * 1.04, u * 1.04, ink);
  const c = (n - 9) / 2;
  S.rect(x + c * u, y + c * u, 9 * u, 9 * u, '#ffffff');
  for (const [d, col] of [[0, ink], [1, '#ffffff'], [2, ink], [3, '#ffffff'], [4, ink]]) S.rect(x + (c + d) * u, y + (c + d) * u, (9 - 2 * d) * u, (9 - 2 * d) * u, col);
}

/** Timbro a inchiostro: due cerchi, testo in tondo e stemma al centro. */
function stamp(S, x, y, r, text, col = 'rgba(34,62,140,0.72)', rot = -0.2) {
  const g = S.g, p = S.px;
  g.save();
  g.translate(x * p, y * p);
  g.rotate(rot);
  g.strokeStyle = g.fillStyle = col;
  g.lineWidth = 0.42 * p;
  g.beginPath(); g.arc(0, 0, r * p, 0, 7); g.stroke();
  g.lineWidth = 0.2 * p;
  g.beginPath(); g.arc(0, 0, r * 0.68 * p, 0, 7); g.stroke();
  const s = `${up(text)} ★ `, n = s.length, size = Math.min(r * 0.24, (Math.PI * 2 * r * 0.8) / n / 0.74);
  g.font = `600 ${size * p}px "Oswald", "Arial Narrow", sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 0; i < n; i++) { g.save(); g.rotate((i / n) * Math.PI * 2); g.fillText(s[i], 0, -r * 0.835 * p); g.restore(); }
  g.restore();
  emblem(S, x, y, r * 0.46, col, 0.24);
}

/* ---------------------------------------------------------------------------------------------------------------
   Biglietto aereo e carta d'imbarco (178 × 76 mm)
   --------------------------------------------------------------------------------------------------------------- */
function drawBoarding(S, t) {
  const W = S.w, H = S.h, p = S.px, ink = '#1b2230', al = t ? t.al : { main: '#12305e', accent: '#f0b43c', name: 'Paradise Airways', mark: 'star' }, X = 134;
  S.rect(0, 0, W, H, S.gradient(0, 0, W, H, ['#fdfdfb', '#f3f4f2']));
  guilloche(S, prng(91), [`${al.main}1c`, `${al.main}14`], { y: 15, h: H - 15, n: 11 });
  S.rect(0, 0, W, 14, al.main);
  airlineMark(S.g, al.mark, 9 * p, 7 * p, 9.4 * p, al.accent);
  S.text(up(al.name), 16.5, 9.2, 5.6, { w: 600, f: 'Oswald', c: '#ffffff', sp: 0.35, max: 62 });
  const on = t && t.checked;
  S.text(up(tr(on || !t ? 'Carta d\'imbarco' : 'Biglietto aereo')), X - 5, 9, 4.1, { w: 600, f: 'Oswald', c: '#ffffff', a: 'right', sp: 0.25, max: 46 });
  // Rotta: codici grandi, nomi e aereo in mezzo
  S.text(t ? t.fromCode : '', 6, 30.6, 14.5, { w: 700, f: 'Oswald', c: ink });
  S.text(t ? tr(t.from) : '', 6, 35.4, 3, { w: 500, c: 'rgba(27,34,48,0.75)', max: 44 });
  S.text(t ? t.toCode : '', X - 6, 30.6, 14.5, { w: 700, f: 'Oswald', c: ink, a: 'right' });
  S.text(t ? tr(t.to) : '', X - 6, 35.4, 3, { w: 500, c: 'rgba(27,34,48,0.75)', a: 'right', max: 44 });
  S.line(42, 25.4, X - 42, 25.4, 'rgba(27,34,48,0.35)', 0.3);
  S.g.save();
  S.g.translate((X / 2) * p, 25.4 * p);
  S.g.rotate(Math.PI / 2);
  pictogram(S.g, 'plane', 0, 0, 10 * p, al.main);
  S.g.restore();
  S.text(t ? t.dur : '', X / 2, 33.4, 2.5, { w: 500, c: 'rgba(27,34,48,0.6)', a: 'center' });
  const F = (l, v, x, y, max, size = 4.1) => S.field(tr(l), t ? v : null, x, y, { max, size, gap: 4.5, c: ink });
  F('Passeggero', t && t.name, 6, 42.6, 50);
  F('Volo', t && t.number, 60, 42.6, 24);
  F('Data', t && t.date, 88, 42.6, 32);
  F('Partenza', t && t.time, 6, 55.4, 22, 5);
  if (on || !t) {
    F('Imbarco dalle', t && t.board, 32, 55.4, 24, 5);
    F(gateLabel(), t && t.gate, 60, 55.4, 14, 5.6);
    F('Posto', t && t.seat, 78, 55.4, 16, 5.6);
    F('Classe', t && t.cls, 97, 55.4, 16, 3.3);
    matrix(S, X - 19.4, 55, 14.6, 4711 + (t ? t.slot % 997 : 0));
  } else {
    F('Classe', t.cls, 32, 55.4, 24, 4.1);
    F('Prezzo', t.price, 60, 55.4, 26, 4.1);
    S.text(tr('Presentati al check-in con un documento valido: posto e uscita li trovi sulla carta d\'imbarco.'), 6, 70.6, 2.4, { w: 500, c: 'rgba(27,34,48,0.72)', max: X - 14 });
  }
  if (on) S.text(tr('L\'uscita chiude un minuto prima della partenza.'), 6, 70.6, 2.4, { w: 500, c: 'rgba(27,34,48,0.72)', max: 96 });
  // Talloncino con la perforazione
  for (let y = 15.4; y < H; y += 2.1) S.rect(X - 0.2, y, 0.4, 1.05, 'rgba(27,34,48,0.45)');
  S.text(t ? t.number : '', W - 5, 9.1, 4.4, { w: 700, c: '#ffffff', a: 'right' });
  F('Passeggero', t && t.name, X + 5, 20, 36, 3.2);
  F('Da', t && t.fromCode, X + 5, 31, 12, 4.6);
  F('Per', t && t.toCode, X + 23, 31, 14, 4.6);
  F('Partenza', t && t.time, X + 5, 42.6, 16, 4.6);
  if (on || !t) { F(gateLabel(), t && t.gate, X + 23, 42.6, 14, 4.6); F('Posto', t && t.seat, X + 5, 55.4, 14, 5.6); F('Classe', t && t.cls, X + 23, 55.4, 17, 3.1); }
  const rnd = prng(913);
  for (let x = X + 5; x < W - 5;) { const w = 0.35 + Math.floor(rnd() * 3) * 0.35; S.rect(x, 66, w, 6.6, '#14181c'); x += w + 0.35 + Math.floor(rnd() * 2) * 0.35; }
}

/* ---------------------------------------------------------------------------------------------------------------
   Passaporto: copertina (88 × 125 mm) e pagina dei dati (125 × 88 mm)
   --------------------------------------------------------------------------------------------------------------- */
function drawCover(S, t) {
  const W = S.w, H = S.h, gold = '#d9b25c', g = S.g, p = S.px, rnd = prng(5150);
  S.rect(0, 0, W, H, S.gradient(0, 0, W, H, ['#6d1628', '#5a1020', '#661425']));
  for (let i = 0; i < 2600; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(255,220,220,0.035)' : 'rgba(20,0,6,0.08)'; g.fillRect(rnd() * W * p, rnd() * H * p, p * 0.7, p * 0.4); }
  S.text(t ? up(tr(t.country)) : '', W / 2, 22, 6.4, { w: 600, f: 'Oswald', c: gold, a: 'center', sp: 0.7, max: 74 });
  emblem(S, W / 2, 60, 21, gold, 0.75);
  S.text(up(tr('Passaporto')), W / 2, 99, 8.4, { w: 600, f: 'Oswald', c: gold, a: 'center', sp: 0.9, max: 74 });
  g.strokeStyle = gold; g.lineWidth = 0.5 * p;
  S.path(W / 2 - 6, 108, 12, 7.4, 1.2); g.stroke();
  g.beginPath(); g.arc((W / 2) * p, 111.7 * p, 2 * p, 0, 7); g.stroke();
  S.line(W / 2 - 6, 111.7, W / 2 - 2, 111.7, gold, 0.5);
  S.line(W / 2 + 2, 111.7, W / 2 + 6, 111.7, gold, 0.5);
}

function drawPassport(S, t) {
  const W = S.w, H = S.h, o = t;
  S.rect(0, 0, W, H, S.gradient(0, 0, W, H, ['#f3e6e4', '#efe9e0', '#e6ebee', '#f1e2e6']));
  guilloche(S, prng(77), ['rgba(150,60,80,0.2)', 'rgba(70,110,150,0.18)', 'rgba(190,140,70,0.16)'], { n: 16, h: 64 });
  rosette(S, 100, 30, 21, 'rgba(150,60,80,0.2)', { petals: 11, turns: 12, lw: 0.12 });
  S.text(up(tr('Passaporto')), 5, 8.4, 4.2, { w: 600, f: 'Oswald', c: '#7a1c30', sp: 0.4, max: 44 });
  S.text(o ? up(tr(o.country)) : '', W - 5, 8.2, 3.4, { w: 600, c: '#7a1c30', a: 'right', sp: 0.2, max: 52 });
  S.line(5, 10.6, W - 5, 10.6, 'rgba(122,28,48,0.45)', 0.25);
  photoBox(S, o && o.photo, 5, 14, 33, 43, { frame: 'rgba(120,40,70,0.4)' });
  const x = 43;
  S.field(tr('Tipo'), 'P', x, 15, { max: 8 });
  S.field(tr('Codice'), o && o.code, x + 14, 15, { max: 12 });
  S.field(tr('Passaporto n.'), o && o.no, x + 34, 15, { max: 40, size: 3.6, gap: 3.6, c: '#8f1f37' });
  S.field(tr('Cognome'), o && up(o.surname), x, 23.6, { max: 60, size: 3.2 });
  S.field(tr('Nome'), o && up(o.name), x, 31.4, { max: 60, size: 3.2 });
  S.field(tr('Cittadinanza'), o && tr(o.country), x, 39.2, { max: 34 });
  S.field(tr('Data di nascita'), o && o.born, x + 40, 39.2, { max: 26 });
  S.field(tr('Sesso'), o && up(o.sex), x, 46.6, { max: 8 });
  S.field(tr('Luogo di nascita'), o && tr(o.city), x + 14, 46.6, { max: 36 });
  S.field(tr('Rilasciato il'), o && o.issued, x, 54, { max: 24 });
  S.field(tr('Scade il'), o && o.expires, x + 28, 54, { max: 24 });
  photoBox(S, o && o.photo, 104, 38, 14, 18, { alpha: o ? 0.34 : 0, frame: null });
  if (o) signature(S, o, 84, 62.6, 4);
  S.rect(0, 65, W, 23, 'rgba(255,255,255,0.72)');
  const f = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '<').padEnd(44, '<').slice(0, 44);
  const d = (s) => (s ? s.split('/').reverse().map((q) => q.slice(-2)).join('') : '000000');
  const rows = o ? [f(`P<SFP${o.surname}<<${o.name}`), f(`${o.no}<4SFP${d(o.born)}7${o.sex}${d(o.expires)}3`)] : [f(''), f('')];
  rows.forEach((r, i) => S.text(r, 5, 73.6 + i * 7.4, 4.1, { w: 600, f: MONO, c: '#15181c', max: W - 10 }));
}

/* ---------------------------------------------------------------------------------------------------------------
   Certificato di assicurazione del veicolo (148 × 105 mm)
   --------------------------------------------------------------------------------------------------------------- */
export const INSURER = 'Paradise Assicurazioni';
function drawPolicy(S, t) {
  const W = S.w, H = S.h, p = S.px, ink = '#17323a', main = '#0d5c63', acc = '#f0b43c';
  S.rect(0, 0, W, H, S.gradient(0, 0, W, H, ['#fbfcfa', '#eef4f2']));
  guilloche(S, prng(31), ['rgba(13,92,99,0.16)', 'rgba(240,180,60,0.18)'], { y: 17, h: H - 17, n: 14 });
  rosette(S, W - 27, 74, 21, 'rgba(13,92,99,0.17)', { petals: 14, turns: 12, lw: 0.13 });
  S.rect(0, 0, W, 16, main);
  S.rect(0, 16, W, 1.1, acc);
  pictogram(S.g, 'shield', 10 * p, 8 * p, 11 * p, acc);
  S.text(up(INSURER), 18, 10.6, 6, { w: 600, f: 'Oswald', c: '#ffffff', sp: 0.35, max: 72 });
  S.text(up(tr('Certificato di assicurazione')), W - 5, 10.2, 3.9, { w: 600, f: 'Oswald', c: '#ffffff', a: 'right', sp: 0.2, max: 50 });
  const F = (l, v, x, y, max, size = 4) => S.field(tr(l), t ? v : null, x, y, { max, size, gap: 4.4, c: ink });
  F('Assicurato', t && t.holder, 6, 23, 74);
  F('Polizza n.', t && t.no, 92, 23, 50);
  F('Veicolo', t && t.vehicle, 6, 35, 74);
  // Targa come sul mezzo
  S.text(tr('Targa'), 92, 35, 1.62, { w: 500, c: 'rgba(30,40,54,0.62)' });
  S.rect(92, 36.6, 44, 10.4, '#ffffff', 1.2);
  S.rect(92, 36.6, 5, 10.4, '#1f4fa8', 1.2);
  S.rect(131, 36.6, 5, 10.4, '#1f4fa8', 1.2);
  S.path(92, 36.6, 44, 10.4, 1.2);
  S.g.strokeStyle = '#20262c'; S.g.lineWidth = 0.35 * p; S.g.stroke();
  S.text(t ? t.plate : '', 114, 44.8, 8, { w: 700, f: 'Oswald', c: '#14181d', a: 'center', max: 32, sp: 0.4 });
  // Validità in evidenza
  S.rect(6, 50.4, W - 12, 17, 'rgba(13,92,99,0.09)', 1.4);
  F('Valida dal', t && t.from, 10, 55.4, 34, 5.4);
  F('Fino al (compreso)', t && t.to, 52, 55.4, 38, 5.4);
  F('Copertura', t && tr(t.plan), 98, 55.4, 40, 4.4);
  F('Classe di merito', t && t.cls, 6, 74, 26);
  F('Premio pagato', t && t.price, 40, 74, 30);
  S.text(tr('Da tenere nel cruscotto e mostrare agli agenti durante i controlli.'), 6, 88.6, 2.5, { w: 600, c: ink, max: 88 });
  S.text(tr('Il veicolo non può circolare dopo la scadenza.'), 6, 92.6, 2.3, { c: 'rgba(23,50,58,0.75)', max: 88 });
  if (t) { stamp(S, W - 27, 78, 13, INSURER, 'rgba(13,92,99,0.72)', -0.24); S.text('G. Marini', W - 58, 98, 6, { f: '"Segoe Script", "Brush Script MT", "Snell Roundhand", cursive', c: '#1c2f63', rot: -0.06 }); }
  S.line(W - 62, 99.4, W - 32, 99.4, 'rgba(23,50,58,0.4)', 0.2);
  S.text(tr('Il direttore'), W - 47, 102.4, 2, { c: 'rgba(23,50,58,0.65)', a: 'center' });
}

/* ---------------------------------------------------------------------------------------------------------------
   Passaggio di proprietà di un veicolo usato (210 × 148 mm): foto dell'annuncio, targa, le due parti e le firme
   --------------------------------------------------------------------------------------------------------------- */
const PEN = '"Segoe Script", "Brush Script MT", "Snell Roundhand", cursive';
function drawDeed(S, t) {
  const W = S.w, H = S.h, p = S.px, g = S.g, ink = '#1b2420', main = '#1f5a3c', soft = 'rgba(27,36,32,0.62)';
  S.rect(0, 0, W, H, S.gradient(0, 0, W, H, ['#fbfbf6', '#eff3ea']));
  guilloche(S, prng(57), ['rgba(31,90,60,0.13)', 'rgba(255,90,31,0.09)'], { y: 24, h: H - 24, n: 15 });
  emblem(S, 17, 13, 8, main, 0.42);
  S.text(up(tr('Passaggio di proprietà')), 29, 14, 7, { w: 600, f: 'Oswald', c: ink, sp: 0.3, max: 116 });
  S.text(tr('Registro dei veicoli usati tra privati'), 29, 19.6, 3.7, { c: soft, max: 116 });
  S.text(t ? `N. ${t.no}` : '', W - 9, 12.4, 3.4, { w: 600, f: MONO, c: ink, a: 'right' });
  S.text(t ? t.date : '', W - 9, 19.2, 3.7, { c: soft, a: 'right', max: 56 });
  S.rect(9, 23.6, W - 18, 0.6, main);
  // Foto dell'annuncio e targa
  S.rect(9, 30, 72, 54, '#d3dad2');
  if (t && t.photo && t.photo.naturalWidth) g.drawImage(t.photo, 9 * p, 30 * p, 72 * p, 54 * p);
  g.strokeStyle = ink; g.lineWidth = 0.35 * p;
  S.path(9, 30, 72, 54); g.stroke();
  if (!t || t.plate) {
    S.rect(21, 88.6, 48, 11.4, '#ffffff', 1.3);
    S.rect(21, 88.6, 5.4, 11.4, '#1f4fa8', 1.3);
    S.rect(63.6, 88.6, 5.4, 11.4, '#1f4fa8', 1.3);
    S.path(21, 88.6, 48, 11.4, 1.3); g.stroke();
    S.text(t ? t.plate : '', 45, 97.5, 8.6, { w: 700, f: 'Oswald', c: '#14181d', a: 'center', max: 34, sp: 0.4 });
  } else S.text(tr('Veicolo senza targa'), 45, 95, 3.4, { c: soft, a: 'center' });
  const F = (l, v, x, y, max, size = 5) => { S.text(tr(l), x, y, 3.4, { w: 500, c: soft, max }); if (v == null) S.rect(x, y + 2, Math.min(max, 34), 3.6, 'rgba(27,36,32,0.14)', 0.6); else S.text(v, x, y + 5.9, size, { w: 700, c: ink, max }); };
  F('Venditore', t && t.seller, 90, 33, 110);
  F('Acquirente', t && t.buyer, 90, 45.5, 110);
  F('Veicolo', t && tr(t.vehicle), 90, 58, 110);
  F('Chilometri', t && tr(t.km), 90, 70.5, 48);
  F('Condizioni', t && tr(t.cond), 145, 70.5, 54);
  S.rect(90, 81, W - 99, 19, 'rgba(31,90,60,0.1)', 1.2);
  S.text(tr('Prezzo'), 94, 86.4, 3.4, { w: 500, c: soft });
  S.text(t ? t.price : '', 94, 96.4, 9, { w: 600, f: 'Oswald', c: main, max: 62 });
  S.text(tr('Pagamento'), 160, 86.4, 3.4, { w: 500, c: soft, max: 38 });
  S.text(t ? tr(t.pay) : '', 160, 95, 5, { w: 700, c: ink, max: 38 });
  S.text(tr('Il venditore cede il veicolo nello stato in cui si trova, visto e accettato dall\'acquirente.'), 9, 110, 3.8, { c: ink, max: W - 18 });
  // Firme
  if (t) {
    if (t.buyerSigned) S.text(t.buyer, 122, 131.5, 8, { f: PEN, c: '#1c2f63', rot: -0.045, max: 66 });
    if (t.signed) S.text(t.seller, 14, 131.5, 8, { f: PEN, c: '#1c2f63', rot: -0.05, max: 66 });
    if (t.signed && t.buyerSigned) { stamp(S, 100, 128, 12, tr('Passaggio di proprietà'), 'rgba(31,90,60,0.7)', -0.22); }
  }
  for (const [x, l] of [[9, 'Firma del venditore'], [119, 'Firma dell\'acquirente']]) {
    S.line(x, 134.5, x + 74, 134.5, 'rgba(27,36,32,0.45)', 0.22);
    S.text(tr(l), x, 139.6, 3.4, { c: soft, max: 74 });
  }
}

/* ---------------------------------------------------------------------------------------------------------------
   Biglietto d'ingresso di un monumento (160 × 70 mm): profilo della chiesa in oro, data in evidenza, talloncino
   --------------------------------------------------------------------------------------------------------------- */
/**
 * Profilo di una chiesa secondo lo stile (chiavi di BASILICAS). Base centrata in (x, y), metà larghezza e altezza `s` mm:
 * le coordinate vanno da −1 a 1 in larghezza e da 0 a 1 in altezza.
 */
function churchOutline(S, style, x, y, s, col, cut) {
  const g = S.g, p = S.px, X = (u) => (x + u * s) * p, Y = (v) => (y - v * s) * p;
  const poly = (...q) => { g.beginPath(); for (let i = 0; i < q.length; i += 2) g[i ? 'lineTo' : 'moveTo'](X(q[i]), Y(q[i + 1])); g.closePath(); g.fill(); };
  const both = (...q) => { poly(...q); poly(...q.map((v, i) => (i % 2 ? v : -v))); };
  const box = (x0, x1, y0, y1) => poly(x0, y0, x1, y0, x1, y1, x0, y1);
  const pair = (x0, x1, y0, y1) => { box(x0, x1, y0, y1); box(-x1, -x0, y0, y1); };
  const cross = (cx, v, h = 0.1) => { box(cx - h * 0.09, cx + h * 0.09, v, v + h); box(cx - h * 0.3, cx + h * 0.3, v + h * 0.56, v + h * 0.74); };
  // Cupola: r = raggio, k = slancio della calotta; a bulbo (onion) si allarga e finisce a punta
  const dome = (cx, v, r, k = 1, onion = false) => {
    const h = r * k;
    g.beginPath();
    if (onion) {
      g.moveTo(X(cx - r * 0.72), Y(v));
      g.bezierCurveTo(X(cx - r * 1.3), Y(v + h * 0.34), X(cx - r * 0.86), Y(v + h * 0.68), X(cx), Y(v + h));
      g.bezierCurveTo(X(cx + r * 0.86), Y(v + h * 0.68), X(cx + r * 1.3), Y(v + h * 0.34), X(cx + r * 0.72), Y(v));
    } else {
      g.moveTo(X(cx - r), Y(v));
      g.bezierCurveTo(X(cx - r), Y(v + h * 0.56), X(cx - r * 0.52), Y(v + h), X(cx), Y(v + h));
      g.bezierCurveTo(X(cx + r * 0.52), Y(v + h), X(cx + r), Y(v + h * 0.56), X(cx + r), Y(v));
    }
    g.closePath();
    g.fill();
  };
  // Porta o finestra ritagliata: arco tondo o a punta
  const arch = (cx, v, w, h, sharp = false) => {
    g.save();
    g.fillStyle = cut;
    g.beginPath();
    g.moveTo(X(cx - w / 2), Y(v));
    g.lineTo(X(cx - w / 2), Y(v + h - w * (sharp ? 0.8 : 0.5)));
    if (sharp) { g.quadraticCurveTo(X(cx - w * 0.42), Y(v + h - w * 0.2), X(cx), Y(v + h)); g.quadraticCurveTo(X(cx + w * 0.42), Y(v + h - w * 0.2), X(cx + w / 2), Y(v + h - w * 0.8)); }
    else g.arc(X(cx), Y(v + h - w * 0.5), (w / 2) * s * p, Math.PI, 0);
    g.lineTo(X(cx + w / 2), Y(v));
    g.closePath();
    g.fill();
    g.restore();
  };
  const disc = (cx, v, r) => { g.save(); g.fillStyle = cut; g.beginPath(); g.arc(X(cx), Y(v), r * s * p, 0, 7); g.fill(); g.fillStyle = col; g.beginPath(); g.arc(X(cx), Y(v), r * 0.42 * s * p, 0, 7); g.fill(); g.restore(); };
  g.save();
  g.fillStyle = col;
  if (style === 'duomo') {
    // Facciata a capanna con i contrafforti, le guglie e la guglia maggiore dietro
    poly(-0.045, 0.5, 0.045, 0.5, 0.012, 1, -0.012, 1);
    poly(-0.92, 0, 0.92, 0, 0.92, 0.36, 0.56, 0.5, 0.3, 0.58, 0, 0.72, -0.3, 0.58, -0.56, 0.5, -0.92, 0.36);
    for (const [u, v, t] of [[0.9, 0.36, 0.55], [0.56, 0.48, 0.7], [0.28, 0.56, 0.82]]) both(u - 0.042, 0, u + 0.042, 0, u + 0.042, v, u + 0.014, v + 0.06, u, t, u - 0.014, v + 0.06, u - 0.042, v);
    for (const u of [0.42, 0.72]) both(u - 0.012, 0.44, u + 0.012, 0.44, u, 0.6);
    arch(0, 0, 0.2, 0.3); arch(0.42, 0, 0.13, 0.21); arch(-0.42, 0, 0.13, 0.21); arch(0.73, 0, 0.11, 0.18); arch(-0.73, 0, 0.11, 0.18);
    arch(0, 0.36, 0.13, 0.22, true); arch(0.42, 0.27, 0.08, 0.15, true); arch(-0.42, 0.27, 0.08, 0.15, true);
  } else if (style === 'gotica') {
    pair(0.36, 0.76, 0, 0.58); box(-0.36, 0.36, 0, 0.4); poly(-0.36, 0.4, 0.36, 0.4, 0, 0.64);
    both(0.38, 0.58, 0.74, 0.58, 0.56, 1); both(0.36, 0.58, 0.42, 0.58, 0.39, 0.74); both(0.7, 0.58, 0.76, 0.58, 0.73, 0.74);
    arch(0, 0, 0.22, 0.27, true); arch(0.56, 0, 0.14, 0.18, true); arch(-0.56, 0, 0.14, 0.18, true); disc(0, 0.43, 0.085);
    for (const u of [-0.56, 0.56]) { arch(u, 0.24, 0.09, 0.14, true); arch(u - 0.07, 0.42, 0.07, 0.13, true); arch(u + 0.07, 0.42, 0.07, 0.13, true); }
  } else if (style === 'bianca') {
    box(-0.17, 0.17, 0, 0.5); poly(-0.17, 0.5, 0.17, 0.5, 0.012, 1, -0.012, 1);
    poly(0.17, 0, 0.82, 0, 0.82, 0.2, 0.17, 0.42); poly(-0.17, 0, -0.82, 0, -0.82, 0.2, -0.17, 0.42);
    arch(0, 0, 0.13, 0.22, true); arch(0, 0.29, 0.08, 0.15, true);
    for (const u of [-0.66, -0.42, 0.42, 0.66]) arch(u, 0.05, 0.08, 0.17, true);
  } else if (style === 'firenze') {
    box(-0.62, 0.4, 0, 0.36); poly(-0.62, 0.36, -0.42, 0.36, -0.12, 0.52, 0.18, 0.36, 0.4, 0.36, 0.4, 0.3, -0.62, 0.3);
    box(-0.42, 0.3, 0.36, 0.46); dome(-0.06, 0.46, 0.36, 1.02); box(-0.095, -0.025, 0.8, 0.9); poly(-0.11, 0.9, -0.01, 0.9, -0.06, 0.99);
    box(0.56, 0.82, 0, 0.8); poly(0.54, 0.8, 0.84, 0.8, 0.69, 0.86);
    arch(-0.12, 0, 0.17, 0.24, true); arch(-0.44, 0, 0.12, 0.17, true); arch(0.21, 0, 0.12, 0.17, true); disc(-0.12, 0.36, 0.06);
    for (const v of [0.16, 0.36, 0.57]) arch(0.69, v, 0.09, 0.14, true);
  } else if (style === 'romanica') {
    box(-0.42, 0.42, 0, 0.5); poly(-0.45, 0.5, 0.45, 0.5, 0, 0.74); both(0.42, 0, 0.62, 0, 0.62, 0.34, 0.42, 0.42); pair(0.62, 0.86, 0, 0.62); both(0.6, 0.62, 0.88, 0.62, 0.74, 0.7);
    cross(0, 0.74, 0.14);
    arch(0, 0, 0.18, 0.27); arch(0.3, 0, 0.11, 0.17); arch(-0.3, 0, 0.11, 0.17); disc(0, 0.56, 0.06);
    for (const u of [-0.28, 0, 0.28]) { arch(u - 0.045, 0.34, 0.06, 0.12); arch(u + 0.045, 0.34, 0.06, 0.12); }
    for (const u of [-0.74, 0.74]) arch(u, 0.4, 0.09, 0.14);
  } else if (style === 'barocca') {
    box(-0.6, 0.6, 0, 0.36); box(-0.36, 0.36, 0.36, 0.6); both(0.36, 0.36, 0.58, 0.36, 0.42, 0.44, 0.36, 0.56);
    poly(-0.4, 0.6, 0.4, 0.6, 0.4, 0.63, 0, 0.8, -0.4, 0.63); cross(0, 0.79, 0.13); box(-0.64, 0.64, 0.34, 0.38); box(-0.39, 0.39, 0.585, 0.62);
    pair(0.62, 0.86, 0, 0.6); for (const u of [-0.74, 0.74]) { dome(u, 0.6, 0.11, 1.5, true); cross(u, 0.76, 0.1); }
    arch(0, 0, 0.18, 0.27); arch(0.38, 0, 0.12, 0.2); arch(-0.38, 0, 0.12, 0.2); arch(0, 0.41, 0.13, 0.16); for (const u of [-0.74, 0.74]) { arch(u, 0.4, 0.1, 0.15); arch(u, 0.1, 0.08, 0.15); }
  } else if (style === 'sanpietro') {
    box(-0.95, 0.95, 0, 0.36); poly(-0.3, 0.36, 0.3, 0.36, 0, 0.47); box(-0.98, 0.98, 0.33, 0.375); box(-0.36, 0.36, 0.38, 0.55); dome(0, 0.55, 0.32, 0.92); box(-0.055, 0.055, 0.82, 0.92); cross(0, 0.91, 0.1);
    for (const u of [-0.56, 0.56]) { box(u - 0.11, u + 0.11, 0.36, 0.44); dome(u, 0.44, 0.1, 1.1); }
    for (let i = -8; i <= 8; i += 1) { g.save(); g.fillStyle = cut; box(i * 0.113 - 0.028, i * 0.113 + 0.028, 0.03, i % 2 ? 0.27 : 0.21); g.restore(); }
    for (let i = -3; i <= 3; i++) arch(i * 0.095, 0.41, 0.045, 0.1);
  } else if (style === 'neoclassica') {
    pair(0.3, 0.9, 0.1, 0.38); box(-0.34, 0.34, 0.1, 0.4); poly(-0.4, 0.4, 0.4, 0.4, 0, 0.53); box(-0.19, 0.19, 0.48, 0.66); dome(0, 0.66, 0.19, 1.05); box(-0.03, 0.03, 0.85, 0.91); cross(0, 0.9, 0.1);
    for (const u of [-0.72, 0.72]) { box(u - 0.09, u + 0.09, 0.38, 0.52); dome(u, 0.52, 0.09, 1.1); }
    for (let i = 0; i < 4; i++) box(-0.94 - i * 0.015, 0.94 + i * 0.015, 0.075 - i * 0.025, 0.1 - i * 0.025);
    for (let i = -2; i <= 2; i++) { g.save(); g.fillStyle = cut; box(i * 0.125 - 0.032, i * 0.125 + 0.032, 0.12, 0.36); g.restore(); }
    for (const u of [-0.66, -0.5, 0.5, 0.66]) arch(u, 0.16, 0.07, 0.15);
  } else if (style === 'nordica') {
    // Colonne di basalto che salgono a gradini fino al campanile
    const H = [0.86, 0.72, 0.58, 0.46, 0.36, 0.28, 0.21, 0.15];
    H.forEach((v, i) => pair(0.02 + i * 0.105, 0.105 + i * 0.105, 0, v));
    box(-0.07, 0.07, 0, 0.9); poly(-0.1, 0.86, 0.1, 0.86, 0, 0.98); cross(0, 0.96, 0.09);
    arch(0, 0, 0.13, 0.22, true); arch(0, 0.3, 0.06, 0.3, true);
  } else if (style === 'moschea') {
    box(-0.62, 0.62, 0, 0.32); dome(0, 0.42, 0.4, 0.82); box(-0.4, 0.4, 0.32, 0.42); both(0.62, 0.32, 0.4, 0.42, 0.4, 0.32); for (const u of [-0.5, 0.5]) dome(u, 0.32, 0.12, 0.9);
    box(-0.012, 0.012, 0.74, 0.86); pair(0.76, 0.84, 0, 0.82); both(0.76, 0.82, 0.84, 0.82, 0.8, 1); pair(0.73, 0.87, 0.52, 0.55); pair(0.73, 0.87, 0.71, 0.74);
    arch(0, 0, 0.16, 0.25, true); for (const u of [-0.46, -0.26, 0.26, 0.46]) arch(u, 0, 0.12, 0.18, true); for (let i = -3; i <= 3; i++) arch(i * 0.105, 0.35, 0.05, 0.09);
  } else {
    // Chiesa bizantina: corpo a croce e cupole a bulbo con le croci
    box(-0.72, 0.72, 0, 0.36); poly(-0.3, 0.36, 0.3, 0.36, 0, 0.48); box(-0.15, 0.15, 0.4, 0.62); dome(0, 0.62, 0.2, 1.35, true); cross(0, 0.87, 0.13);
    for (const [u, v] of [[0.42, 0.46], [0.66, 0.4]]) { pair(u - 0.075, u + 0.075, 0.3, v); for (const q of [-u, u]) { dome(q, v, 0.11, 1.35, true); cross(q, v + 0.135, 0.1); } }
    arch(0, 0, 0.18, 0.28); for (const u of [-0.5, -0.3, 0.3, 0.5]) arch(u, 0.08, 0.08, 0.19); arch(-0.06, 0.45, 0.06, 0.13); arch(0.06, 0.45, 0.06, 0.13);
  }
  g.restore();
}

/** Nome su una o due righe di lunghezza simile. */
function twoLines(text, limit) {
  const w = String(text).split(' ');
  if (text.length <= limit || w.length < 2) return [text];
  let best = 1, d = 1e9;
  for (let i = 1; i < w.length; i++) { const e = Math.abs(w.slice(0, i).join(' ').length - w.slice(i).join(' ').length); if (e < d) { d = e; best = i; } }
  return [w.slice(0, best).join(' '), w.slice(best).join(' ')];
}

function drawVisit(S, t) {
  const W = S.w, H = S.h, p = S.px, ink = '#2a1c18', red = '#6b1626', gold = '#e2bd68', B = 47, X = 126;
  S.rect(0, 0, W, H, S.gradient(0, 0, W, H, ['#fbf6ea', '#f1e8d4']));
  guilloche(S, prng(218), ['rgba(107,22,38,0.13)', 'rgba(176,132,52,0.17)'], { x: B, w: W - B, n: 13 });
  // Fascia con il profilo della chiesa
  S.rect(0, 0, B, H, S.gradient(0, 0, 0, H, ['#7d1c2e', '#571019']));
  S.rect(B, 0, 0.9, H, '#c39a45');
  rosette(S, B / 2, 31, 21, 'rgba(226,189,104,0.2)', { petals: 12, turns: 10, lw: 0.14 });
  churchOutline(S, t ? t.style : 'duomo', B / 2, 52, 20.5, gold, '#64141f');
  S.line(4, 52.2, B - 4, 52.2, gold, 0.35);
  S.text(t ? up(tr(t.town)) : '', B / 2, 60.4, 5, { w: 600, f: 'Oswald', c: gold, a: 'center', sp: 0.6, max: B - 9 });
  // Corpo
  S.text(tr('Biglietto d\'ingresso'), B + 7, 9.6, 3.5, { w: 500, c: red, max: X - B - 14 });
  const L = t ? twoLines(tr(t.name), 25) : [''];
  const size = L.length > 1 ? 6.3 : 8.4;
  L.forEach((s, i) => S.text(s, B + 7, (L.length > 1 ? 17.6 : 19.6) + i * 7.3, size, { w: 600, f: 'Oswald', c: ink, max: X - B - 13 }));
  S.rect(B + 7, 29.4, X - B - 14, 17.4, 'rgba(107,22,38,0.08)', 1.2);
  S.text(tr('Valido solo il giorno'), B + 10.5, 34.2, 2.5, { w: 500, c: 'rgba(42,28,24,0.7)', max: 40 });
  S.text(t ? t.date : '', B + 10.5, 43.6, 8.6, { w: 700, f: 'Oswald', c: red, max: X - B - 22 });
  const F = (l, v, x, y, max, k = 3.8) => S.field(tr(l), t ? v : null, x, y, { max, size: k, gap: 4.4, c: ink });
  F('Orario di visita', t && t.hours, B + 7, 52.4, 30);
  F('Prezzo', t && t.price, B + 45, 52.4, 22);
  S.text(tr('Navate, altare maggiore e cappelle. Si può uscire e rientrare per tutta la giornata.'), B + 7, 65, 2.25, { w: 500, c: 'rgba(42,28,24,0.72)', max: X - B - 13 });
  // Talloncino con la perforazione e il foro dell'obliteratrice
  for (let y = 0.8; y < H; y += 2.1) S.rect(X - 0.2, y, 0.4, 1.05, 'rgba(42,28,24,0.42)');
  matrix(S, X + 8.5, 8, 17, t ? t.seed % 99991 : 77, ink);
  S.text(t ? `N. ${t.no}` : '', X + 17, 32.4, 3.1, { w: 600, f: MONO, c: ink, a: 'center', max: 28 });
  F('Data', t && t.date, X + 6, 39.6, 24, 3.6);
  F('Prezzo', t && t.price, X + 6, 49.6, 24, 3.6);
  S.g.fillStyle = 'rgba(42,28,24,0.55)';
  S.g.beginPath(); S.g.arc((W - 7) * p, (H - 7.4) * p, 1.9 * p, 0, 7); S.g.fill();
  S.text(tr('Conserva il talloncino'), X + 6, 64.6, 2, { w: 500, c: 'rgba(42,28,24,0.66)', max: 19 });
}

/* ---------------------------------------------------------------------------------------------------------------
   Certificati del Comune (148 × 210 mm): residenza, stato di famiglia, estratto di nascita
   --------------------------------------------------------------------------------------------------------------- */
function drawCert(S, t) {
  const W = S.w, H = S.h, p = S.px, g = S.g, ink = '#1d2430';
  S.rect(0, 0, W, H, S.gradient(0, 0, W, H, ['#fcfaf3', '#f5f1e4']));
  emblem(S, W / 2, 116, 40, 'rgba(120,96,48,0.07)', 0.9);
  g.strokeStyle = 'rgba(120,96,48,0.55)'; g.lineWidth = 0.45 * p;
  S.path(6, 6, W - 12, H - 12, 1); g.stroke();
  g.lineWidth = 0.16 * p; S.path(7.6, 7.6, W - 15.2, H - 15.2, 0.6); g.stroke();
  emblem(S, W / 2, 23, 9.5, '#7a6130', 0.5);
  S.text(t ? up(t.town) : '', W / 2, 40, 5.6, { w: 600, f: 'Oswald', c: ink, a: 'center', sp: 0.4, max: 120 });
  S.text(tr('Ufficio anagrafe e stato civile'), W / 2, 45.4, 3, { c: 'rgba(29,36,48,0.7)', a: 'center' });
  S.line(26, 50, W - 26, 50, 'rgba(120,96,48,0.5)', 0.25);
  S.text(t ? up(tr(t.title)) : '', W / 2, 62, 6.6, { w: 600, f: 'Oswald', c: '#7a1c30', a: 'center', sp: 0.3, max: 118 });
  let y = 74;
  S.text(tr('L\'ufficiale dell\'anagrafe, visti gli atti, certifica che:'), 16, y, 3.2, { c: ink, max: 116 });
  y += 10;
  for (const [l, v] of (t && t.rows) || [['', null], ['', null], ['', null], ['', null]]) {
    S.text(l ? tr(l) : '', 16, y, 2.6, { w: 500, c: 'rgba(29,36,48,0.62)', max: 42 });
    if (v == null) S.rect(60, y - 2.6, 62, 3, 'rgba(30,40,54,0.13)', 0.6); else S.text(v, 60, y, 3.7, { w: 600, c: ink, max: 74 });
    S.line(16, y + 2.8, W - 16, y + 2.8, 'rgba(120,96,48,0.25)', 0.14);
    y += 9.4;
  }
  S.text(t ? t.issued : '', 16, 172, 3, { c: ink, max: 70 });
  S.text(t ? t.valid : '', 16, 177, 2.7, { c: 'rgba(29,36,48,0.7)', max: 70 });
  S.text(t ? `N. ${t.no}` : '', 16, 194, 2.8, { w: 600, f: MONO, c: ink });
  if (t) { stamp(S, 104, 176, 14.5, t.town, 'rgba(34,62,140,0.68)', -0.16); S.text('L. Ferri', 84, 190, 6.4, { f: '"Segoe Script", "Brush Script MT", "Snell Roundhand", cursive', c: '#1c2f63', rot: -0.07 }); }
  S.line(78, 192, 128, 192, 'rgba(29,36,48,0.4)', 0.2);
  S.text(tr('L\'ufficiale dell\'anagrafe'), 103, 196, 2.3, { c: 'rgba(29,36,48,0.65)', a: 'center' });
}

/* ---------------------------------------------------------------------------------------------------------------
   Avviso di violazione (100 × 200 mm): il foglietto rosa della multa, sul parabrezza, in mano e nelle finestre
   --------------------------------------------------------------------------------------------------------------- */
/** Testo a capo entro max millimetri: ritorna le righe (al massimo n, l'ultima si stringe). */
function wrapped(S, text, size, max, n, { w = 600, f = 'Inter' } = {}) {
  const g = S.g, lines = [''];
  g.save();
  g.font = `${w} ${(size * S.px).toFixed(2)}px ${f}, "Segoe UI", Arial, sans-serif`;
  for (const s of String(text).split(' ')) {
    const last = lines[lines.length - 1], t = last ? `${last} ${s}` : s;
    if (last && lines.length < n && g.measureText(t).width > max * S.px) lines.push(s); else lines[lines.length - 1] = t;
  }
  g.restore();
  return lines;
}

function drawFine(S, t) {
  const W = S.w, H = S.h, p = S.px, ink = '#33161d', cc = !!t && t.force === 'carabinieri', main = cc ? '#1b2036' : '#173f7c', soft = 'rgba(51,22,29,0.66)';
  S.rect(0, 0, W, H, S.gradient(0, 0, W, H, ['#f6dcdc', '#efcfd2']));
  guilloche(S, prng(64), ['rgba(150,40,62,0.12)', 'rgba(60,70,120,0.09)'], { y: 21, h: H - 21, n: 15 });
  // Testata: forza, città e comando
  S.rect(0, 0, W, 20, main);
  S.rect(0, 20, W, 1, cc ? '#c4171f' : '#e8eaed');
  emblem(S, 11, 10, 7, '#f3efe6', 0.32);
  S.text(up(t ? tr(t.office) : ''), 21, 9.4, 6, { w: 600, f: 'Oswald', c: '#ffffff', sp: 0.3, max: W - 26 });
  S.text(t ? tr(t.town) : '', 21, 15.4, 3.1, { w: 500, c: 'rgba(255,255,255,0.82)', max: W - 26 });
  S.text(tr('Avviso di violazione'), 6, 31, 7, { w: 600, f: 'Oswald', c: ink, max: 60 });
  S.text(t ? `N. ${t.no}` : '', W - 6, 30.6, 3.4, { w: 600, f: MONO, c: ink, a: 'right', max: 30 });
  S.line(6, 34.4, W - 6, 34.4, 'rgba(51,22,29,0.35)', 0.25);
  const F = (l, v, x, y, max, size = 4) => S.field(tr(l), t ? v : null, x, y, { max, size, gap: 4.6, c: ink, lc: soft });
  F('Data', t && t.date, 6, 40.4, 30); F('Ora', t && t.time, 40, 40.4, 16); F('Veicolo', t && tr(t.vehicle), 60, 40.4, 34);
  // Targa come sul veicolo (chi non ce l'ha: bici e monopattini)
  if (!t || t.plate) {
    S.text(tr('Targa'), 6, 52.4, 1.62, { w: 500, c: soft });
    S.rect(6, 54, 46, 11, '#ffffff', 1.2);
    S.rect(6, 54, 5, 11, '#1f4fa8', 1.2); S.rect(47, 54, 5, 11, '#1f4fa8', 1.2);
    S.path(6, 54, 46, 11, 1.2); S.g.strokeStyle = '#20262c'; S.g.lineWidth = 0.35 * p; S.g.stroke();
    S.text(t ? t.plate : '', 29, 62.6, 8.4, { w: 700, f: 'Oswald', c: '#14181d', a: 'center', max: 33, sp: 0.4 });
  } else F('Targa', tr(t.bare ? 'Assente' : 'Non prevista'), 6, 52.4, 44, 4.6);
  S.text(tr('Luogo'), 58, 52.4, 1.62, { w: 500, c: soft });
  if (t) wrapped(S, tr(t.place), 3.6, 37, 2).forEach((s, i) => S.text(s, 58, 57.6 + i * 4.6, 3.6, { w: 600, c: ink, max: 37 }));
  // Che cosa è successo
  S.rect(6, 70, W - 12, 29, 'rgba(150,40,62,0.1)', 1.4);
  S.text(tr('Violazione'), 10, 75.4, 2.3, { w: 500, c: soft });
  if (t) wrapped(S, tr(t.what), 5.4, W - 21, 2, { f: 'Oswald' }).forEach((s, i, all) => S.text(s, 10, (all.length > 1 ? 82.6 : 84.4) + i * 6.4, 5.4, { w: 600, f: 'Oswald', c: ink, max: W - 20 }));
  S.text(t ? tr(t.note) : '', 10, 95.6, 2.7, { w: 500, c: ink, max: W - 20 });
  // Importi
  S.text(tr('Da pagare'), 6, 107.6, 2.3, { w: 500, c: soft });
  S.text(t ? t.amount : '', 6, 119, 11.5, { w: 700, f: 'Oswald', c: '#9c1230', max: 46 });
  if (t && t.cut) {
    S.rect(54, 104, W - 60, 17.4, '#fbf1f0', 1.4);
    S.text(tr('Con lo sconto del 30%'), 57, 109, 2.5, { w: 600, c: '#1d5c37', max: W - 66 });
    S.text(t.cut, 57, 116.4, 6, { w: 700, f: 'Oswald', c: '#1d5c37', max: 20 });
    S.text(t.cutTo, W - 9, 116.2, 2.7, { w: 500, c: ink, a: 'right', max: 18 });
  }
  S.text(t ? t.due : '', 6, 126.4, 2.7, { w: 500, c: ink, max: W - 12 });
  // Bollettino da pagare
  for (let x = 2; x < W; x += 3) S.rect(x, 131, 1.6, 0.35, 'rgba(51,22,29,0.5)');
  S.rect(6, 136, W - 12, 11, '#f2c21a', 1.6);
  S.text(tr('Si paga alle Poste Italiane'), 10, 143.2, 4.6, { w: 600, f: 'Oswald', c: '#16305e', max: W - 20 });
  S.text(tr('In contanti o con carta, a qualsiasi sportello.'), 6, 152.6, 2.7, { w: 500, c: ink, max: W - 12 });
  matrix(S, 8, 158, 27, t ? t.seed % 99991 : 5, ink);
  const rnd = prng(t ? t.seed : 9); // codice a barre
  for (let x = 42; x < W - 7;) { const w = 0.35 + rnd() * 1.1; S.rect(x, 158, w, 12.5, ink); x += w + 0.35 + rnd() * 0.9; }
  S.text(t ? t.no.replace(/\D/g, '').padStart(12, '0') : '', 42, 174.4, 2.7, { w: 500, f: MONO, c: ink, max: W - 49 });
  if (t) { stamp(S, W - 22, 184, 10.5, tr(t.office), cc ? 'rgba(27,32,54,0.6)' : 'rgba(34,62,140,0.62)', 0.18); S.text(t.sign, 44, 187, 5, { f: PEN, c: '#1c2f63', rot: -0.07, max: 34 }); }
  S.line(42, 189.6, 74, 189.6, 'rgba(51,22,29,0.4)', 0.2);
  S.text(tr('L\'agente'), 42, 193, 2.2, { c: soft });
}

/* ---------------------------------------------------------------------------------------------------------------
   Immagini, finestre e modelli in mano
   --------------------------------------------------------------------------------------------------------------- */
const KINDS = {
  boarding: { w: 178, h: 76, draw: drawBoarding, name: 'Carta d\'imbarco' },
  passport: { w: 125, h: 88, draw: drawPassport, name: 'Passaporto' },
  cover: { w: 88, h: 125, draw: drawCover, name: 'Passaporto', data: 'passport' },
  policy: { w: 148, h: 105, draw: drawPolicy, name: 'Certificato di assicurazione' },
  cert: { w: 148, h: 210, draw: drawCert, name: 'Certificato' },
  visit: { w: 160, h: 70, draw: drawVisit, name: 'Biglietto d\'ingresso' },
  deed: { w: 210, h: 148, draw: drawDeed, name: 'Passaggio di proprietà' },
  fine: { w: 100, h: 200, draw: drawFine, name: 'Avviso di violazione' },
};
const CACHE = new Map();

/** Immagine del documento con i dati passati (o quelli del giocatore se data manca; null = foglio senza dati). */
export function paperCanvas(name, data) {
  // «cert:residence»: stesso foglio, dati di quel certificato
  const kind = name.split(':')[0], K = KINDS[kind], d = data === undefined ? DATA[K.data || name] || DATA[kind] || null : data;
  const key = `${name}|${getLanguage()}|${d ? d.key : ''}`;
  let c = CACHE.get(key);
  if (!c) {
    const S = new Sheet(K.w, K.h, PX);
    K.draw(S, d);
    c = S.c;
    CACHE.set(key, c);
    if (CACHE.size > 12) CACHE.delete(CACHE.keys().next().value);
  }
  return c;
}

/** Il documento dentro una finestra: lo disegna paintPapers (chiamata da dialogs.show e dal telefono). */
export const paperHtml = (kind, cls = '') => `<canvas class="paper paper-${kind} ${cls}" data-paper="${kind}" role="img" aria-label="${KINDS[kind].name}"></canvas>`;
export function paintPapers(root) {
  root.querySelectorAll('canvas[data-paper]').forEach((c) => {
    const src = paperCanvas(c.dataset.paper);
    c.width = src.width; c.height = src.height;
    c.getContext('2d').drawImage(src, 0, 0);
  });
}

const flat = (kind) => (own, arg) => sheetMesh(paperCanvas(arg ? `${kind}:${arg}` : kind, own ? undefined : null), KINDS[kind].w, KINDS[kind].h);
PAPERS.boarding = flat('boarding');
PAPERS.policy = flat('policy');
PAPERS.cert = flat('cert');
PAPERS.visit = flat('visit');
PAPERS.fine = flat('fine');
/** Passaporto chiuso: libretto con la copertina goffrata e il taglio delle pagine. */
PAPERS.passport = (own) => {
  const { w: W, h: H } = KINDS.cover, g = sheetMesh(paperCanvas('cover', own ? undefined : null), W, H, { rough: 0.52, one: true }), T = 0.0034;
  const c = g.children[0].position, bx = c.x, by = c.y;
  const pages = new THREE.Mesh(new THREE.BoxGeometry(W / 1000 - 0.003, H / 1000 - 0.003, T - 0.0008), PBR.paper(0xf1ead9, { rough: 0.85 }));
  pages.position.set(bx, by, -T / 2 - 0.0002);
  const back = new THREE.Mesh(softBox(W / 1000, H / 1000, 0.0006, 0.0002, 1), PBR.leather(0x5a1020, { rep: 30, bump: 0.35, rough: 0.55 }));
  back.position.set(bx, by, -T);
  const lid = back.clone();
  lid.position.z = -0.00045;
  for (const m of [pages, back, lid]) { m.castShadow = m.receiveShadow = true; g.add(m); }
  return g;
};
