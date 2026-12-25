// Contenuto del portafoglio: documenti, carte e banconote disegnati su canvas e i loro modelli 3D PBR (tessere da
// 85,6 × 54 mm, banconote, portafoglio di pelle a libro con cuciture, tasche e scomparto dei contanti).
// La grafica è di fantasia (stemma del gioco): nessun documento, marchio o banconota reale. Le stesse immagini si
// vedono in mano al personaggio, nella finestra del portafoglio (wallet.js) e alla reception dei concessionari.
import * as THREE from 'three';
import { MOBILE } from './settings.js';
import { PBR, PbrBatch, softBox, canvasTexture, pbrDetail, prng } from './pbrtex.js';
import { heldPlate, heldPlateSize } from './plateart.js';
import { tr, getLanguage } from './i18n.js';

/** Misure di una tessera (mm) e di un'anta del portafoglio (m). */
export const CARD = { w: 85.6, h: 54, r: 3.2, t: 0.8 };
export const HALF = { w: 0.108, h: 0.096 };
/** Tessere nell'ordine delle tasche, dalla più in alto (dietro) alla più in basso (davanti). */
export const CARD_TYPES = ['id', 'license', 'health', 'bank'];
/** Tessera ↔ oggetto dell'inventario. */
export const CARD_ITEMS = { id: 'carta_identita', license: 'patente', health: 'tessera_sanitaria', bank: 'carta_credito' };
export const cardOfItem = (id) => CARD_TYPES.find((t) => CARD_ITEMS[t] === id) || null;

const PX = MOBILE ? 6 : 9; // pixel per millimetro
const TAU = Math.PI * 2;

/* ---------------------------------------------------------------------------------------------------------------
   Disegno (coordinate in millimetri)
   --------------------------------------------------------------------------------------------------------------- */
export class Sheet {
  constructor(w, h, px = PX, canvas = null) {
    this.w = w; this.h = h; this.px = px;
    if (canvas) { this.c = canvas.canvas; this.g = canvas; return; }
    this.c = document.createElement('canvas');
    this.c.width = Math.round(w * px);
    this.c.height = Math.round(h * px);
    this.g = this.c.getContext('2d');
  }

  path(x, y, w, h, r = 0) {
    const g = this.g, p = this.px;
    g.beginPath();
    if (r && g.roundRect) g.roundRect(x * p, y * p, w * p, h * p, r * p); else g.rect(x * p, y * p, w * p, h * p);
  }

  rect(x, y, w, h, fill, r = 0) {
    this.path(x, y, w, h, r);
    this.g.fillStyle = fill;
    this.g.fill();
  }

  line(x0, y0, x1, y1, col, lw = 0.2) {
    const g = this.g, p = this.px;
    g.strokeStyle = col; g.lineWidth = lw * p;
    g.beginPath(); g.moveTo(x0 * p, y0 * p); g.lineTo(x1 * p, y1 * p); g.stroke();
  }

  gradient(x0, y0, x1, y1, stops) {
    const p = this.px, gr = this.g.createLinearGradient(x0 * p, y0 * p, x1 * p, y1 * p);
    stops.forEach((s, i) => (Array.isArray(s) ? gr.addColorStop(s[0], s[1]) : gr.addColorStop(i / (stops.length - 1), s)));
    return gr;
  }

  /** Testo: size = corpo in mm, w = peso, a = allineamento, max = larghezza massima (si stringe), sp = spaziatura. */
  text(str, x, y, size, { w = 400, f = 'Inter', c = '#1b1f24', a = 'left', max = 0, sp = 0, rot = 0 } = {}) {
    const g = this.g, p = this.px, s = String(str ?? '');
    g.save();
    g.font = `${w} ${(size * p).toFixed(2)}px ${f}, "Segoe UI", Arial, sans-serif`;
    if ('letterSpacing' in g) g.letterSpacing = `${(sp * p).toFixed(2)}px`;
    g.fillStyle = c; g.textAlign = a; g.textBaseline = 'alphabetic';
    g.translate(x * p, y * p);
    if (rot) g.rotate(rot);
    const W = max ? g.measureText(s).width : 0;
    if (max && W > max * p) g.scale((max * p) / W, 1);
    g.fillText(s, 0, 0);
    g.restore();
  }

  /** Dato di un documento: etichetta piccola e valore sotto (una barra se i dati non ci sono: tessera di un amico). */
  field(label, value, x, y, { max = 30, size = 2.75, lc = 'rgba(30,40,54,0.62)', c = '#14181d', gap = 3 } = {}) {
    this.text(label, x, y, 1.62, { w: 500, c: lc, max });
    if (value == null) this.rect(x, y + gap - size * 0.72, Math.min(max, 20), size * 0.7, 'rgba(30,40,54,0.16)', 0.5);
    else this.text(value, x, y + gap, size, { w: 700, c, max });
  }
}

/** Arabeschi di sicurezza: fasci di sinusoidi sottili. */
export function guilloche(S, rnd, cols, { x = 0, y = 0, w = S.w, h = S.h, n = 12, lw = 0.1, amp = 0.34 } = {}) {
  const g = S.g, p = S.px;
  g.save();
  S.path(x, y, w, h); g.clip();
  for (const col of cols) {
    const f1 = (1 + rnd() * 1.6) * (TAU / w), f2 = (0.5 + rnd() * 1.4) * (TAU / w), p1 = rnd() * TAU, p2 = rnd() * TAU, dy = h * (0.025 + rnd() * 0.02);
    g.strokeStyle = col; g.lineWidth = lw * p;
    for (let i = 0; i < n; i++) {
      g.beginPath();
      for (let k = 0; k <= 64; k++) {
        const u = (k / 64) * w, v = h / 2 + Math.sin(u * f1 + i * 0.2 + p1) * h * amp * Math.cos(u * f2 + i * 0.12 + p2) + (i - n / 2) * dy;
        if (k) g.lineTo((x + u) * p, (y + v) * p); else g.moveTo((x + u) * p, (y + v) * p);
      }
      g.stroke();
    }
  }
  g.restore();
}

/** Rosone: petali ruotati attorno a un centro. */
export function rosette(S, x, y, r, col, { petals = 8, turns = 9, lw = 0.1, k = 0.32 } = {}) {
  const g = S.g, p = S.px;
  g.strokeStyle = col; g.lineWidth = lw * p;
  for (let t = 0; t < turns; t++) {
    g.beginPath();
    for (let i = 0; i <= 120; i++) {
      const a = (i / 120) * TAU, q = r * (0.35 + 0.65 * (t + 1) / turns) * (1 + k * Math.cos(petals * a + t * 0.35)) / (1 + k);
      const px = (x + Math.cos(a) * q) * p, py = (y + Math.sin(a) * q) * p;
      if (i) g.lineTo(px, py); else g.moveTo(px, py);
    }
    g.stroke();
  }
}

/** Stemma del gioco: il sole che sorge dal mare. */
export function emblem(S, x, y, r, col, lw = 0.28) {
  const g = S.g;
  g.save();
  g.translate(x * S.px, y * S.px);
  g.scale(r * S.px, r * S.px);
  g.strokeStyle = g.fillStyle = col;
  g.lineWidth = lw / r; g.lineCap = 'round';
  g.beginPath(); g.arc(0, 0, 0.95, 0, TAU); g.stroke();
  g.beginPath(); g.arc(0, 0.08, 0.3, Math.PI, 0); g.fill();
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI + (i / 8) * Math.PI, c = Math.cos(a), s = Math.sin(a), e = i % 2 ? 0.62 : 0.74;
    g.beginPath(); g.moveTo(c * 0.42, 0.08 + s * 0.42); g.lineTo(c * e, 0.08 + s * e); g.stroke();
  }
  for (let k = 0; k < 3; k++) {
    const yy = 0.24 + k * 0.19, w = 0.78 * Math.sqrt(1 - yy * yy);
    g.beginPath();
    for (let i = 0; i <= 24; i++) { const u = -w + (2 * w * i) / 24, v = yy + 0.035 * Math.sin(u * 9 + k * 1.4); if (i) g.lineTo(u, v); else g.moveTo(u, v); }
    g.stroke();
  }
  g.restore();
}

/** Fototessera (canvas) o sagoma se non c'è. */
export function photoBox(S, photo, x, y, w, h, { alpha = 1, r = 1, frame = 'rgba(40,60,90,0.45)' } = {}) {
  const g = S.g, p = S.px;
  g.save();
  S.path(x, y, w, h, r); g.clip();
  g.globalAlpha = alpha;
  if (photo) {
    const k = Math.max((w * p) / photo.width, (h * p) / photo.height), iw = photo.width * k, ih = photo.height * k;
    g.drawImage(photo, x * p + (w * p - iw) / 2, y * p + (h * p - ih) / 2, iw, ih);
  } else {
    S.rect(x, y, w, h, '#d5dce5');
    g.fillStyle = '#9aa7b6';
    g.beginPath(); g.arc((x + w / 2) * p, (y + h * 0.4) * p, w * 0.24 * p, 0, TAU); g.fill();
    g.beginPath(); g.ellipse((x + w / 2) * p, (y + h * 1.02) * p, w * 0.42 * p, h * 0.36 * p, 0, 0, TAU); g.fill();
  }
  g.restore();
  if (frame && alpha === 1) { S.path(x, y, w, h, r); g.strokeStyle = frame; g.lineWidth = 0.18 * p; g.stroke(); }
}

export const signature = (S, o, x, y, size = 4.2, c = '#1c2f63') => {
  if (o) S.text(`${o.name} ${o.surname}`, x, y, size, { w: 400, f: '"Segoe Script", "Brush Script MT", "Snell Roundhand", "Dancing Script", cursive', c, max: 27, rot: -0.05 });
};
const up = (s) => (s == null ? null : String(s).toLocaleUpperCase());

/* ---------- Carta d'identità ---------- */
function idFront(S, o, rnd) {
  S.rect(0, 0, S.w, S.h, S.gradient(0, 0, S.w, S.h, ['#dce8f5', '#e9e6f1', '#f4e7ea', '#e2efe6']));
  guilloche(S, rnd, ['rgba(72,112,168,0.28)', 'rgba(176,92,120,0.22)', 'rgba(70,140,104,0.22)'], { n: 14 });
  emblem(S, 57, 33, 13, 'rgba(60,96,150,0.13)', 0.5);
  S.rect(0, 0, S.w, 6.6, S.gradient(0, 0, S.w, 0, ['#1d4d86', '#3a74b4', '#2a5c98']));
  emblem(S, 5.2, 3.3, 2.5, '#f3f7fc', 0.22);
  S.text(up(tr('Carta d\'identità')), 9.2, 4.55, 3.35, { w: 600, f: 'Oswald', c: '#ffffff', sp: 0.22, max: 46 });
  S.text(o ? up(tr(o.country)) : '', S.w - 3.6, 4.4, 2.3, { w: 600, c: 'rgba(255,255,255,0.92)', a: 'right', sp: 0.1, max: 26 });
  photoBox(S, o && o.photo, 3.8, 9.4, 24.5, 31);
  S.text(o ? o.idNo : '', S.w - 3.8, 12.4, 3.5, { w: 700, f: '"Consolas", "Courier New", monospace', c: '#9c1f36', a: 'right' });
  const x = 31.4;
  S.field(tr('Cognome'), o && up(o.surname), x, 10.9, { max: 28 });
  S.field(tr('Nome'), o && up(o.name), x, 17.1, { max: 34 });
  S.field(tr('Luogo e data di nascita'), o && `${tr(o.city)} · ${o.born}`, x, 23.3, { max: 38 });
  S.field(tr('Sesso'), o && up(o.sex), x, 29.5, { max: 8 });
  S.field(tr('Statura'), o && o.height, x + 11, 29.5, { max: 12 });
  S.field(tr('Cittadinanza'), o && tr(o.country), x + 25.5, 29.5, { max: 25 });
  S.field(tr('Rilasciata il'), o && o.issued, x, 35.7, { max: 20 });
  S.field(tr('Scade il'), o && o.expires, x + 22, 35.7, { max: 20 });
  photoBox(S, o && o.photo, 72.6, 36.6, 9.4, 11.9, { alpha: o ? 0.42 : 0, frame: null });
  signature(S, o, 32, 47.4);
  S.line(31.4, 48.6, 58, 48.6, 'rgba(30,40,54,0.35)', 0.14);
  S.text(tr('Firma del titolare'), 31.4, 51, 1.5, { c: 'rgba(30,40,54,0.6)' });
  hologram(S, 15.8, 46.4, 4.4);
}

function idBack(S, o, rnd) {
  S.rect(0, 0, S.w, S.h, S.gradient(0, S.h, S.w, 0, ['#dce8f5', '#ece6f0', '#e2efe6']));
  guilloche(S, rnd, ['rgba(72,112,168,0.26)', 'rgba(70,140,104,0.22)'], { h: 34, n: 14 });
  emblem(S, 70, 16.5, 9.5, 'rgba(50,88,144,0.5)', 0.34);
  S.field(tr('Residenza'), o && o.address, 4.6, 6.4, { max: 52 });
  S.field(tr('Comune di nascita'), o && tr(o.city), 4.6, 13, { max: 40 });
  S.field(tr('Stato civile'), o && tr('Stato libero'), 4.6, 19.6, { max: 24 });
  S.field(tr('Colore degli occhi'), o && tr('Castani'), 30, 19.6, { max: 24 });
  S.field(tr('Documento n.'), o && o.idNo, 4.6, 26.2, { max: 40 });
  // Righe a lettura ottica, con uno Stato inventato (SFP)
  S.rect(0, 34, S.w, 20, 'rgba(255,255,255,0.72)');
  const f = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '<').padEnd(30, '<').slice(0, 30);
  const d = (s) => (s ? s.split('/').reverse().map((q) => q.slice(-2)).join('') : '000000');
  const rows = o ? [f(`C<SFP${o.idNo}`), f(`${d(o.born)}7${o.sex.toUpperCase()}${d(o.expires)}3SFP`), f(`${o.surname}<<${o.name}`)] : [f(''), f(''), f('')];
  rows.forEach((r, i) => S.text(r, 4.4, 40 + i * 5, 3.5, { w: 600, f: '"Consolas", "Lucida Console", "Courier New", monospace', c: '#15181c', max: 77 }));
}

/* ---------- Patente ---------- */
function licenseFront(S, o, rnd) {
  S.rect(0, 0, S.w, S.h, S.gradient(0, 0, S.w, S.h, ['#f7dbe4', '#f3cdd9', '#e9dbea', '#dfe6f4']));
  guilloche(S, rnd, ['rgba(190,70,110,0.24)', 'rgba(90,100,170,0.2)', 'rgba(210,130,90,0.18)'], { n: 14 });
  S.rect(0, 0, S.w, 6.6, 'rgba(255,255,255,0.42)');
  S.rect(3.4, 1.1, 7, 4.6, '#22437e', 0.7);
  S.text(o ? o.code : '', 6.9, 4.55, 3.1, { w: 700, c: '#ffffff', a: 'center' });
  S.text(up(tr('Patente di guida')), 12.6, 4.6, 3.35, { w: 600, f: 'Oswald', c: '#7e1f42', sp: 0.22, max: 44 });
  S.text(o ? up(tr(o.country)) : '', S.w - 3.6, 4.4, 2.3, { w: 600, c: '#7e1f42', a: 'right', sp: 0.1, max: 26 });
  photoBox(S, o && o.photo, 3.8, 10.4, 23, 29.6, { frame: 'rgba(120,40,70,0.4)' });
  const x = 30, row = (n, v, y, max = 50) => {
    S.text(n, x, y, 2.1, { w: 500, c: 'rgba(90,24,48,0.75)' });
    if (v == null) S.rect(x + 6, y - 2, 24, 2, 'rgba(30,40,54,0.16)', 0.5); else S.text(v, x + 6, y, 2.65, { w: 700, max });
  };
  row('1.', o && up(o.surname), 12.4);
  row('2.', o && up(o.name), 16.6);
  row('3.', o && `${o.born}  ${tr(o.city)}`, 20.8);
  row('4a.', o && o.licFrom, 25, 18);
  row('4b.', o && o.licTo, 29.2, 18);
  row('4c.', o && `${tr('Motorizzazione')} · ${tr(o.city)}`, 33.4, 46);
  row('5.', o && o.licNo, 37.6, 40);
  S.text('7.', x, 44.4, 2.1, { w: 500, c: 'rgba(90,24,48,0.75)' });
  signature(S, o, x + 6, 45, 3.8);
  S.text('9.', x, 50.4, 2.1, { w: 500, c: 'rgba(90,24,48,0.75)' });
  S.text(o ? o.cats.map((k) => k.cat).join(' / ') : '', x + 6, 50.6, 3.5, { w: 700, c: '#7e1f42', max: 46 });
  photoBox(S, o && o.photo, 74.6, 21.5, 7.6, 9.8, { alpha: o ? 0.36 : 0, frame: null });
  hologram(S, 15.3, 46.6, 4.2);
}

function licenseBack(S, o, rnd) {
  S.rect(0, 0, S.w, S.h, S.gradient(S.w, 0, 0, S.h, ['#f7dbe4', '#efd2de', '#e2e4f2']));
  guilloche(S, rnd, ['rgba(190,70,110,0.2)', 'rgba(90,100,170,0.18)'], { n: 12 });
  const X = [4, 22, 42, 62], H = 5.4;
  ['9.', '10.', '11.', '12.'].forEach((t, i) => S.text(t, X[i] + 1, 6.4, 2.2, { w: 600, c: '#7e1f42' }));
  ['AM', 'A1', 'A2', 'A', 'B1', 'B'].forEach((k, i) => {
    const y = 8 + i * H, got = o && o.cats.find((q) => q.cat === k);
    S.rect(3.4, y, 78.8, H - 0.5, got ? 'rgba(255,255,255,0.6)' : 'rgba(255,255,255,0.24)', 0.6);
    S.text(k, X[0] + 1, y + 3.6, 3, { w: 700, c: got ? '#7e1f42' : 'rgba(90,24,48,0.42)' });
    S.text(got ? got.from : '—', X[1] + 1, y + 3.5, 2.4, { w: 600, c: got ? '#1b1f24' : 'rgba(30,40,54,0.35)' });
    S.text(got ? got.to : '—', X[2] + 1, y + 3.5, 2.4, { w: 600, c: got ? '#1b1f24' : 'rgba(30,40,54,0.35)' });
    if (got && got.auto) S.text('78', X[3] + 1, y + 3.5, 2.4, { w: 700 });
  });
  S.text(tr('78 = solo veicoli con cambio automatico'), 4.4, 45.4, 1.9, { w: 500, c: 'rgba(60,20,40,0.75)', max: 60 });
  S.text(o ? o.licNo : '', 4.4, 50, 2.5, { w: 600, f: '"Consolas", "Courier New", monospace', c: '#1b1f24' });
  emblem(S, 76, 47, 4.2, 'rgba(126,31,66,0.55)', 0.24);
}

/* ---------- Tessera sanitaria ---------- */
function healthFront(S, o, rnd) {
  S.rect(0, 0, S.w, S.h, S.gradient(0, 0, S.w, S.h, ['#e6f4ee', '#d4ecea', '#cfe6f2']));
  guilloche(S, rnd, ['rgba(30,140,120,0.26)', 'rgba(40,110,170,0.2)'], { n: 14 });
  const g = S.g, p = S.px;
  g.save();
  for (const [dx, c] of [[0, '#1a8f78'], [4.6, '#3aa7a0'], [9.2, '#5aa9cf']]) {
    g.fillStyle = c;
    g.beginPath(); g.moveTo((66 + dx) * p, S.h * p); g.quadraticCurveTo((74 + dx) * p, 30 * p, (69 + dx * 1.25) * p, 6.6 * p); g.lineTo(S.w * p, 6.6 * p); g.lineTo(S.w * p, S.h * p); g.fill();
  }
  g.restore();
  S.rect(0, 0, S.w, 6.6, '#0f7a66');
  S.rect(4, 2.55, 4.6, 1.5, '#ffffff', 0.3); S.rect(5.55, 1, 1.5, 4.6, '#ffffff', 0.3);
  S.text(up(tr('Tessera sanitaria')), 11, 4.6, 3.35, { w: 600, f: 'Oswald', c: '#ffffff', sp: 0.22, max: 46 });
  S.text(o ? up(tr(o.country)) : '', S.w - 3.6, 4.4, 2.3, { w: 600, c: 'rgba(255,255,255,0.92)', a: 'right', sp: 0.1, max: 24 });
  S.field(tr('Numero assistito'), o && o.healthNo, 4.6, 11.2, { max: 46, size: 3.5, gap: 3.8, c: '#0b5b4c' });
  S.field(tr('Cognome'), o && up(o.surname), 4.6, 20.2, { max: 40 });
  S.field(tr('Nome'), o && up(o.name), 4.6, 27, { max: 40 });
  S.field(tr('Luogo di nascita'), o && tr(o.city), 4.6, 33.8, { max: 30 });
  S.field(tr('Sesso'), o && up(o.sex), 40, 33.8, { max: 8 });
  S.field(tr('Data di nascita'), o && o.born, 4.6, 40.6, { max: 24 });
  S.field(tr('Scade il'), o && o.healthTo, 40, 40.6, { max: 24 });
  emblem(S, 76, 45.4, 5, 'rgba(255,255,255,0.9)', 0.3);
}

function healthBack(S, o, rnd) {
  S.rect(0, 0, S.w, S.h, S.gradient(0, 0, 0, S.h, ['#f3faf8', '#dceeed']));
  guilloche(S, rnd, ['rgba(30,140,120,0.18)'], { y: 16, h: 38, n: 12 });
  S.rect(0, 4, S.w, 11, S.gradient(0, 4, 0, 15, ['#231d1a', '#3a302b', '#1c1715']));
  S.text(tr('Assistenza sanitaria'), 4.6, 20.6, 2.6, { w: 700, c: '#0b5b4c', max: 50 });
  S.text(tr('Mostrala al medico, in farmacia e all\'accettazione dell\'ospedale.'), 4.6, 24.4, 1.9, { c: 'rgba(20,50,46,0.8)', max: 74 });
  // Codice a barre del numero assistito
  let x = 6;
  S.rect(4.6, 28, 60, 15, '#ffffff');
  while (x < 63) { const w = 0.28 + Math.floor(rnd() * 3) * 0.28; S.rect(x, 29.2, w, 12.6, '#14181c'); x += w + 0.28 + Math.floor(rnd() * 3) * 0.28; }
  S.text(o ? o.healthNo : '', 34.6, 47, 2.6, { w: 600, f: '"Consolas", "Courier New", monospace', c: '#14181c', a: 'center' });
  emblem(S, 75, 42, 6, 'rgba(15,122,102,0.55)', 0.3);
}

/* ---------- Carta di credito della banca di città ---------- */
const CHIP = { x: 7.6, y: 19.4, w: 11.6, h: 9 };
function bankFront(S, o, rnd) {
  const g = S.g, p = S.px;
  S.rect(0, 0, S.w, S.h, S.gradient(0, 0, S.w, S.h, ['#0c1626', '#16304f', '#0d1a2e', '#251a33']));
  for (let i = 0; i < 26; i++) {
    g.strokeStyle = `rgba(240,180,60,${0.05 + 0.1 * (i / 26)})`; g.lineWidth = 0.14 * p;
    g.beginPath();
    for (let k = 0; k <= 60; k++) { const u = (k / 60) * S.w, v = 34 + i * 0.95 + Math.sin(u * 0.055 + i * 0.09) * (12 - i * 0.2) + Math.sin(u * 0.021 + 1.3) * 9; if (k) g.lineTo(u * p, v * p); else g.moveTo(u * p, v * p); }
    g.stroke();
  }
  emblem(S, 8, 7.2, 4.1, '#f0b43c', 0.36);
  S.text('BANCA PARADISE', 14, 6.6, 3.7, { w: 600, f: 'Oswald', c: '#f7f1e2', sp: 0.3 });
  S.text(tr('Carta di credito'), 14, 10, 2, { w: 500, c: 'rgba(247,241,226,0.7)' });
  // Microchip dorato e simbolo senza contatto
  const { x, y, w, h } = CHIP;
  S.rect(x, y, w, h, S.gradient(x, y, x + w, y + h, ['#f6e2a4', '#c99a3e', '#f0d48a', '#b98a34']), 1.6);
  g.strokeStyle = 'rgba(70,46,10,0.75)'; g.lineWidth = 0.22 * p;
  S.path(x + w * 0.33, y + h * 0.24, w * 0.34, h * 0.52, 0.8); g.stroke();
  for (const [a, b, c, d] of [[0, 0.36, 0.33, 0.36], [0, 0.64, 0.33, 0.64], [0.67, 0.36, 1, 0.36], [0.67, 0.64, 1, 0.64], [0.5, 0, 0.5, 0.24], [0.5, 0.76, 0.5, 1]]) S.line(x + w * a, y + h * b, x + w * c, y + h * d, 'rgba(70,46,10,0.75)', 0.22);
  g.strokeStyle = 'rgba(247,241,226,0.85)'; g.lineWidth = 0.55 * p; g.lineCap = 'round';
  for (let i = 0; i < 4; i++) { g.beginPath(); g.arc((x + w + 2.6) * p, (y + h / 2) * p, (1.5 + i * 1.35) * p, -0.62, 0.62); g.stroke(); }
  S.text(`••••  ••••  ••••  ${o && o.bank ? o.bank.last : '••••'}`, 7.6, 36.4, 4.7, { w: 500, f: '"Consolas", "Courier New", monospace', c: '#fbf6ea', sp: 0.2, max: 70 });
  S.text(up(tr('Valida fino a')), 34, 40.6, 1.5, { w: 500, c: 'rgba(247,241,226,0.7)' });
  S.text(o && o.bank ? o.bank.to : '••/••', 34, 43.8, 2.9, { w: 600, f: '"Consolas", "Courier New", monospace', c: '#fbf6ea' });
  S.text(o ? up(`${o.name} ${o.surname}`) : '', 7.6, 49.4, 3, { w: 600, c: '#fbf6ea', sp: 0.12, max: 48 });
  S.text('PARADISE', S.w - 5, 46.4, 3.4, { w: 600, f: 'Oswald', c: '#f0b43c', a: 'right', sp: 0.25 });
  S.text('CREDIT', S.w - 5, 49.6, 2.1, { w: 600, c: 'rgba(247,241,226,0.85)', a: 'right', sp: 0.5 });
}

function bankBack(S, o, rnd) {
  S.rect(0, 0, S.w, S.h, S.gradient(0, 0, S.w, S.h, ['#16263d', '#0e1a2d', '#1c1830']));
  S.rect(0, 5.4, S.w, 11, S.gradient(0, 5, 0, 16, ['#100d0c', '#2c2624', '#0e0b0a']));
  S.rect(5, 21, 52, 8, '#eceae2', 0.5);
  guilloche(S, rnd, ['rgba(70,110,170,0.4)'], { x: 5, y: 21, w: 52, h: 8, n: 8, lw: 0.08 });
  signature(S, o, 8, 27.4, 4.4);
  S.rect(58.4, 22, 12, 6, '#ffffff', 0.5);
  S.text('•••', 64.4, 26.4, 3.4, { w: 700, c: '#15181c', a: 'center' });
  S.text(tr('Usala ai bancomat con il tuo PIN: non dirlo a nessuno.'), 5, 36, 2, { c: 'rgba(247,241,226,0.8)', max: 74 });
  S.text(tr('Se la perdi, richiedine una nuova allo sportello della banca.'), 5, 39.6, 2, { c: 'rgba(247,241,226,0.8)', max: 74 });
  emblem(S, 76, 46, 4.6, '#f0b43c', 0.3);
}

/** Bollino olografico: spicchi iridescenti con lo stemma (il metallo lo aggiunge la mappa foilMap). */
function hologram(S, x, y, r) {
  const g = S.g, p = S.px, n = 36;
  for (let i = 0; i < n; i++) {
    g.fillStyle = `hsl(${(i * 360 * 3) / n}, 45%, ${72 + 10 * Math.sin(i * 1.7)}%)`;
    g.beginPath(); g.moveTo(x * p, y * p); g.arc(x * p, y * p, r * p, (i / n) * TAU, ((i + 1.04) / n) * TAU); g.fill();
  }
  emblem(S, x, y, r * 0.78, 'rgba(255,255,255,0.95)', 0.3);
}

const DRAW = { id: [idFront, idBack], license: [licenseFront, licenseBack], health: [healthFront, healthBack], bank: [bankFront, bankBack] };
const CARDS = new Map(); // immagini già disegnate (le ultime 16)
/**
 * Immagine di una tessera. owner = dati del titolare (wallet.js) oppure null = tessera di un amico, senza dati.
 * owner.key cambia quando cambiano i dati (o la foto): l'immagine si ridisegna solo allora.
 */
export function cardCanvas(type, owner = null, back = false) {
  const key = `${type}|${back ? 1 : 0}|${getLanguage()}|${owner ? owner.key : ''}`;
  let c = CARDS.get(key);
  if (!c) {
    const S = new Sheet(CARD.w, CARD.h);
    (DRAW[type] || DRAW.id)[back ? 1 : 0](S, owner, prng(type.length * 7919 + type.charCodeAt(0)));
    c = S.c;
    CARDS.set(key, c);
    if (CARDS.size > 16) CARDS.delete(CARDS.keys().next().value);
  }
  return c;
}

/* ---------- Banconote ---------- */
export const NOTE_VALUES = [200, 100, 50, 20, 10, 5];
// Larghezza e altezza in mm, tinta, saturazione e luminosità dell'inchiostro
export const NOTES = {
  5: [120, 62, 212, 10, 46], 10: [127, 67, 356, 48, 45], 20: [133, 72, 214, 48, 42], 50: [140, 77, 24, 72, 44], 100: [147, 77, 146, 38, 35], 200: [153, 77, 44, 62, 38],
};

function drawNote(S, v, rnd) {
  const [w, h, hue, sat, lum] = NOTES[v], g = S.g, p = S.px, ink = (l, a = 1, dh = 0) => `hsla(${hue + dh}, ${sat}%, ${l}%, ${a})`;
  S.rect(0, 0, w, h, S.gradient(0, 0, w, 0, [ink(88), ink(80, 1, 8), ink(90), ink(76, 1, -8)]));
  guilloche(S, rnd, [ink(lum, 0.3), ink(lum + 12, 0.3, 26), ink(lum, 0.24, -26)], { n: 16, lw: 0.13 });
  rosette(S, w * 0.3, h * 0.5, h * 0.44, ink(lum, 0.42), { petals: 12, turns: 12, lw: 0.14 });
  rosette(S, w * 0.3, h * 0.5, h * 0.2, ink(lum - 8, 0.6, 20), { petals: 7, turns: 7, lw: 0.14, k: 0.5 });
  // Il viale delle palme verso il mare: arcata, sole e orizzonte (disegno di fantasia)
  const cx = w * 0.62, by = h * 0.8, W = h * 0.62;
  g.save();
  g.fillStyle = ink(lum + 4, 0.28);
  S.path(cx - W / 2, h * 0.18, W, by - h * 0.18, 2); g.fill(); g.clip();
  g.fillStyle = ink(93, 0.85, 10);
  g.beginPath(); g.arc(cx * p, h * 0.52 * p, W * 0.2 * p, 0, TAU); g.fill();
  g.fillStyle = ink(lum, 0.6);
  S.rect(cx - W / 2, h * 0.58, W, h * 0.3, ink(lum, 0.55));
  for (let i = 0; i < 9; i++) S.line(cx - W * 0.45, h * (0.61 + i * 0.022), cx + W * 0.45, h * (0.61 + i * 0.022), ink(88, 0.55), 0.16);
  for (const [dx, s] of [[-0.34, 1], [0.32, 0.86], [-0.14, 0.62], [0.13, 0.58]]) {
    const x = cx + W * dx, y0 = by, y1 = h * (0.62 - 0.32 * s);
    g.strokeStyle = ink(lum - 14, 0.95); g.lineWidth = 0.75 * s * p;
    g.beginPath(); g.moveTo(x * p, y0 * p); g.quadraticCurveTo((x + 1.2 * s) * p, (y0 + y1) / 2 * p, x * p, y1 * p); g.stroke();
    g.lineWidth = 0.5 * s * p;
    for (let k = 0; k < 9; k++) { const a = Math.PI * (1.02 + (k / 8) * 0.96), r = 7.4 * s; g.beginPath(); g.moveTo(x * p, y1 * p); g.quadraticCurveTo((x + Math.cos(a) * r * 0.7) * p, (y1 + Math.sin(a) * r * 0.62) * p, (x + Math.cos(a) * r) * p, (y1 + Math.sin(a) * r * 0.3 + 1.6 * s) * p); g.stroke(); }
  }
  g.restore();
  S.path(cx - W / 2, h * 0.18, W, by - h * 0.18, 2); g.strokeStyle = ink(lum - 8, 0.8); g.lineWidth = 0.4 * p; g.stroke();
  // Testata colorata (la parte che spunta dal portafoglio), fascia argentata, cifre e numero di serie
  S.rect(0, 0, w, h * 0.13, S.gradient(0, 0, w, 0, [ink(lum + 4), ink(lum + 14, 1, 10), ink(lum + 2, 1, -10)]));
  S.rect(0, h * 0.965, w, h * 0.035, ink(lum + 6, 0.85));
  S.rect(w * 0.885, 0, w * 0.075, h, S.gradient(w * 0.885, 0, w * 0.96, h, ['#d9dfe4', '#a9b6c0', '#eef2f4', '#b9c5cd', '#e4e9ec']));
  for (let k = 0; k < 4; k++) emblem(S, w * 0.9225, h * (0.16 + k * 0.23), w * 0.028, 'rgba(70,90,110,0.55)', 0.22);
  S.text('BANCA PARADISE', w * 0.05, h * 0.092, 3.8, { w: 600, f: 'Oswald', c: '#ffffff', sp: 0.4 });
  S.text(v, w * 0.045, h * 0.94, h * 0.3, { w: 700, f: 'Oswald', c: ink(lum - 8) });
  S.text(v, w * 0.865, h * 0.3, h * 0.16, { w: 700, f: 'Oswald', c: ink(lum - 8), a: 'right' });
  S.text('€', w * 0.865, h * 0.93, h * 0.16, { w: 700, f: 'Inter', c: ink(lum - 6), a: 'right' });
  S.text(`SFP ${String(4000000 + Math.floor(rnd() * 5999999))}`, w * 0.05, h * 0.21, 2.9, { w: 600, f: '"Consolas", "Courier New", monospace', c: ink(lum - 14) });
  S.path(1.6, 1.6, w - 3.2, h - 3.2, 0.6); g.strokeStyle = ink(lum, 0.55); g.lineWidth = 0.25 * p; g.stroke();
}

/** Immagine di una banconota (canvas condiviso). */
export const noteCanvas = (v) => noteTexture(v).image;
function noteTexture(v) {
  const [w, h] = NOTES[v], px = MOBILE ? 3 : 5;
  const t = canvasTexture(`note:${v}`, 0, (g, cw, ch, rnd) => drawNote(new Sheet(w, h, px, g), v, rnd), { srgb: true, w: Math.round(w * px), h: Math.round(h * px) });
  t.anisotropy = pbrDetail().aniso;
  return t;
}

/** Banconote per un importo, dalla più grande (al massimo max pezzi). */
export function breakdown(amount, max = 12) {
  const out = [];
  let left = Math.max(0, Math.floor(amount));
  for (const v of NOTE_VALUES) while (left >= v && out.length < max) { out.push(v); left -= v; }
  return out;
}

/* ---------------------------------------------------------------------------------------------------------------
   Modelli 3D
   --------------------------------------------------------------------------------------------------------------- */
/** Ruvidezza (verde) e metallo (blu) delle tessere: microchip e bollini olografici riflettono come metallo. */
function foilMap(type) {
  return canvasTexture(`foil:${type}`, 0, (g, w, h) => {
    const S = new Sheet(CARD.w, CARD.h, w / CARD.w, g), metal = 'rgb(0,64,255)';
    S.rect(0, 0, CARD.w, CARD.h, 'rgb(0,190,0)');
    g.fillStyle = metal;
    const disc = (x, y, r) => { g.beginPath(); g.arc(x * S.px, y * S.px, r * S.px, 0, TAU); g.fill(); };
    if (type === 'bank') S.rect(CHIP.x, CHIP.y, CHIP.w, CHIP.h, metal, 1.6);
    else if (type === 'id') disc(15.8, 46.4, 4.4);
    else if (type === 'license') disc(15.3, 46.6, 4.2);
  }, { w: 256, h: 162 });
}

/** Tessera di plastica: fronte, retro e bordo arrotondato, centrata nell'origine (fronte verso +Z, alto +Y), in metri. */
export function buildCard(type, owner = null) {
  const W = CARD.w / 2000, H = CARD.h / 2000, R = CARD.r / 1000, T = CARD.t / 2000, pts = [];
  for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= 6; i++) { const a = (a0 + i / 6) * (Math.PI / 2); pts.push([sx * (W - R) + Math.cos(a) * R, sy * (H - R) + Math.sin(a) * R]); }
  const n = pts.length, pos = [], nor = [], uv = [], idx = [];
  for (const z of [1, -1]) {
    const base = pos.length / 3;
    pos.push(0, 0, z * T); nor.push(0, 0, z); uv.push(0.5, 0.5);
    for (const [x, y] of pts) { pos.push(x, y, z * T); nor.push(0, 0, z); uv.push(0.5 + (z * x) / (2 * W), 0.5 + y / (2 * H)); }
    for (let i = 0; i < n; i++) { const a = base + 1 + i, b = base + 1 + ((i + 1) % n); if (z > 0) idx.push(base, a, b); else idx.push(base, b, a); }
  }
  const side = pos.length / 3;
  pts.forEach(([x, y], i) => {
    const [ax, ay] = pts[(i + 1) % n], [bx, by] = pts[(i + n - 1) % n], l = Math.hypot(ax - bx, ay - by), nx = (ay - by) / l, ny = -(ax - bx) / l;
    pos.push(x, y, T, x, y, -T); nor.push(nx, ny, 0, nx, ny, 0); uv.push(0, 0, 0, 0);
  });
  for (let i = 0; i < n; i++) { const a = side + i * 2, b = side + ((i + 1) % n) * 2; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.addGroup(0, n * 3, 0); geo.addGroup(n * 3, n * 3, 1); geo.addGroup(n * 6, n * 6, 2);
  const d = pbrDetail();
  const face = (back) => {
    const t = new THREE.CanvasTexture(cardCanvas(type, owner, back));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = d.aniso;
    const m = new THREE.MeshPhysicalMaterial({ map: t, roughness: type === 'bank' ? 0.42 : 0.5, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.16 });
    if (d.bump && !back && type !== 'health') { m.metalnessMap = m.roughnessMap = foilMap(type); m.metalness = 1; m.roughness = 0.62; }
    return m;
  };
  const mesh = new THREE.Mesh(geo, [face(false), face(true), new THREE.MeshStandardMaterial({ color: type === 'bank' ? 0x15233a : 0xe9eef2, roughness: 0.45 })]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Piano con la grafica di una banconota, appena incurvato: x, y, z, rotazione rz; u0-u1 = parte in larghezza, v0 = dal basso. */
function noteGeometry(v, { x = 0, y = 0, z = 0, droop = 0, u0 = 0, u1 = 1, v0 = 0 } = {}) {
  const w = NOTES[v][0] / 1000, h = NOTES[v][1] / 1000, g = new THREE.PlaneGeometry(w * (u1 - u0), h * (1 - v0), 12, droop ? 6 : 1), P = g.attributes.position, U = g.attributes.uv;
  g.translate(x, y, z);
  for (let i = 0; i < P.count; i++) {
    // Tenuta per un angolo la carta si piega sotto il suo peso oltre la punta delle dita, uguale per tutte (non si attraversano)
    if (droop) P.setZ(i, z - droop * Math.max(0, Math.hypot(P.getX(i), P.getY(i)) - 0.072) ** 2);
    U.setXY(i, u0 + U.getX(i) * (u1 - u0), v0 + U.getY(i) * (1 - v0));
  }
  g.computeVertexNormals();
  return g;
}
const paperOf = (v) => {
  const m = PBR.paper(0xffffff, { map: noteTexture(v), rough: 0.82, rep: 14, bump: 0.18 });
  m.side = THREE.DoubleSide;
  return m;
};
/** Mazzetta nel portafoglio: al massimo due pezzi per taglio, così spuntano i colori di più banconote. */
function bundle(amount, max = 8) {
  const out = [];
  let left = Math.max(0, Math.floor(amount));
  for (const v of NOTE_VALUES) for (let k = 0; k < 2 && left >= v && out.length < max; k++) { out.push(v); left -= v; }
  return out;
}
/** Banconote unite per taglio: list = [{ v, …posizione }]. */
function notesGroup(list) {
  const g = new THREE.Group(), by = new Map();
  for (const n of list) { if (!by.has(n.v)) by.set(n.v, []); by.get(n.v).push(noteGeometry(n.v, n)); }
  const B = new PbrBatch();
  for (const [v, geos] of by) { const m = paperOf(v); for (const q of geos) B.add(m, q, 0, 0, 0, 0, 0, 0, { uv: 'keep' }); }
  B.build(g);
  return g;
}

/** Distanza del pollice dall'angolo in alto a destra di una banconota (m). */
const NOTE_GRIP = { x: 0.0115, y: 0.0035 };
/**
 * Banconote in mano (le più grandi davanti): il pollice le stringe nello stesso punto di una tessera (THUMB_AT).
 * userData.fan(k) apre il ventaglio attorno al pollice: 0 = mazzetta pari (come nel portafoglio), 1 = ventaglio.
 */
export function buildCash(amount) {
  const vals = breakdown(amount, 7), n = vals.length, g = new THREE.Group(), mats = new Map(), leaves = [];
  vals.forEach((v, i) => {
    if (!mats.has(v)) mats.set(v, paperOf(v));
    const w = NOTES[v][0] / 1000, h = NOTES[v][1] / 1000;
    const leaf = new THREE.Mesh(noteGeometry(v, { x: -w / 2 + NOTE_GRIP.x, y: -h / 2 + NOTE_GRIP.y, droop: 2.6 }), mats.get(v));
    leaf.position.set(THUMB_AT.x, THUMB_AT.y, -i * 0.0005);
    leaf.castShadow = leaf.receiveShadow = true;
    g.add(leaf);
    leaves.push(leaf);
  });
  g.userData.fan = (k) => leaves.forEach((l, i) => { l.rotation.z = k * (i * 0.1 - 0.12 * Math.min(1, (n - 1) / 3)); });
  g.userData.fan(1);
  return g;
}

/** Foglio disegnato su canvas (W × H mm) da tenere tra pollice e dita: angolo in alto a destra sotto il pollice. */
export function sheetMesh(canvas, W, H, { rough = 0.7, one = false } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = pbrDetail().aniso;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W / 1000, H / 1000), PBR.paper(0xffffff, { map: tex, rough }));
  if (!one) mesh.material.side = THREE.DoubleSide;
  mesh.position.set(THUMB_AT.x - W / 2000 + 0.012, THUMB_AT.y - H / 2000 + 0.0035, 0);
  mesh.castShadow = mesh.receiveShadow = true;
  const g = new THREE.Group();
  g.add(mesh);
  return g;
}

/** Documenti di carta di papers.js: tipo → (own) => modello in mano (own = con i dati del giocatore). */
export const PAPERS = {};

/* Biglietto del treno: cartoncino con i dati stampati (quelli veri del viaggio, se ci sono) */
let ticketData = null;
export const setTicketData = (t) => { ticketData = t; };
export function buildTicket(own = false) {
  const W = 92, H = 56, S = new Sheet(W, H), t = own ? ticketData : null, ink = '#1b2a4a';
  S.rect(0, 0, W, H, S.gradient(0, 0, W, H, ['#fbf9f3', '#f3efe3']));
  guilloche(S, prng(77), ['rgba(179,18,42,0.12)', 'rgba(27,42,74,0.1)'], { y: 12, h: 44, n: 10 });
  S.rect(0, 0, W, 10.5, '#b3122a');
  emblem(S, 7, 5.25, 3.5, '#ffffff', 0.3);
  S.text('STREET RAIL', 12.5, 6.9, 4.4, { w: 600, f: 'Oswald', c: '#ffffff', sp: 0.4 });
  S.text(t ? t.train : '', W - 4, 6.8, 3.4, { w: 700, c: '#ffffff', a: 'right', max: 30 });
  const F = (l, v, x, y, max, size = 3.4) => S.field(l, v, x, y, { max, size, gap: 3.9, c: ink });
  F(tr('Da'), t && tr(t.from), 5, 15.6, 38); F(tr('Per'), t && tr(t.to), 46, 15.6, 40);
  F(tr('Data'), t && t.date, 5, 25.4, 24); F(tr('Partenza'), t && t.time, 31, 25.4, 18); F(tr('Binario'), t && t.track, 53, 25.4, 12); F(tr('Classe'), t && t.cls, 70, 25.4, 14);
  F(tr('Carrozza'), t && t.coach, 5, 35.2, 18); F(tr('Posto'), t && t.seat, 31, 35.2, 14);
  const rnd = prng(4242);
  for (let i = 0, x = 53; x < 86; i++) { const w = 0.35 + Math.floor(rnd() * 3) * 0.35; S.rect(x, 36, w, 9, '#14181c'); x += w + 0.35 + Math.floor(rnd() * 2) * 0.35; }
  S.line(4, 48, W - 4, 48, 'rgba(27,42,74,0.35)', 0.15);
  S.text(tr('Da mostrare al capotreno durante il viaggio'), 5, 52, 2, { c: 'rgba(27,42,74,0.7)', max: 80 });
  return sheetMesh(S.c, W, H);
}

/* ---------- Portafoglio ---------- */
/** Colori della pelle: uno per personaggio. */
const LEATHERS = [[0x3b2416, 0x4d3020], [0x1d1b1c, 0x2b2829], [0x6a3a1c, 0x7a4726], [0x1c2838, 0x283648]];
const STRIP = 0.0064, PITCH = 0.0092, TOP0 = 0.0395; // striscia visibile di ogni tessera, passo delle tasche, bordo della prima
export const slotTop = (k) => TOP0 - k * PITCH;
export const slotZ = (k) => 0.0016 + k * 0.0017;
export const CASH_TOP = 0.0515, CASH_OFF = 0.026; // bordo superiore delle banconote (quelle dietro più alte) e scostamento verso destra

/** Cuciture: trattini di filo lungo una spezzata [[x, y], …] sul piano z. */
function stitch(B, mat, pts, z) {
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], l = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.round(l / 0.0037)), a = Math.atan2(y1 - y0, x1 - x0);
    for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; B.add(mat, softBox(0.0024, 0.0007, 0.0006, 0.0003, 1), x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z, 0, 0, a); }
  }
}

/**
 * Portafoglio di pelle a libro. Origine sulla piega, a metà altezza; anta sinistra lungo −X (quella che si tiene in
 * mano), anta destra che si apre (setOpen 0-1), fronte verso +Z. photo = foto ricordo nella finestrella (canvas).
 */
export class WalletModel {
  constructor({ seed = 0, initials = '', photo = null } = {}) {
    this.root = new THREE.Group();
    this.right = new THREE.Group();
    this.root.add(this.right);
    const [dark, soft] = LEATHERS[Math.abs(seed) % LEATHERS.length], { w: W, h: H } = HALF;
    const outer = PBR.leather(dark, { rep: 26, bump: 0.7, rough: 0.5 }), inner = PBR.leather(soft, { rep: 30, bump: 0.55, rough: 0.6 });
    const thread = PBR.fabric(0xb58a55, { rep: 60, bump: 0.2 }), lining = PBR.fabric(0x2a2320, { rep: 40, bump: 0.4 });
    const m = 0.0035, hw = W / 2;
    for (const s of [-1, 1]) {
      const g = s < 0 ? this.root : this.right, B = new PbrBatch(), cx = s * hw;
      B.add(outer, softBox(W, H, 0.0021, 0.001, 2), cx, 0, -0.0036);
      B.add(lining, softBox(W - 0.004, H - 0.004, 0.0004, 0, 1), cx, -0.001, -0.0023);
      B.add(inner, softBox(W - 0.002, H - 0.0095, 0.0013, 0.0006, 2), cx, -0.0042, 0.0004);
      const x0 = cx - hw + m, x1 = cx + hw - m, yb = -H / 2 + m, yt = H / 2 - 0.0095 - 0.0002;
      stitch(B, thread, [[s < 0 ? x1 : x0, yb], [s < 0 ? x0 : x1, yb], [s < 0 ? x0 : x1, yt]], 0.0012);
      stitch(B, thread, [[x0 + 0.002, yt], [x1 - 0.002, yt]], 0.0012);
      if (s > 0) {
        // Quattro tasche sfalsate: di ogni tessera si vede la striscia in alto
        for (let k = 0; k < 4; k++) {
          const top = slotTop(k) - STRIP, bot = -H / 2 + 0.002;
          B.add(inner, softBox(W - 0.009, top - bot, 0.0009, 0.0004, 2), cx + 0.0005, (top + bot) / 2, slotZ(k) + 0.0009);
          stitch(B, thread, [[x0 + 0.004, top - 0.0018], [x1 - 0.004, top - 0.0018]], slotZ(k) + 0.0014);
        }
      } else {
        // Finestrella con la foto ricordo, tasca nascosta e iniziali a caldo
        const bot = -H / 2 + 0.002;
        B.add(inner, softBox(W - 0.008, 0.0052, 0.001, 0.0004, 2), cx, 0.0355, 0.0016);
        B.add(inner, softBox(0.0125, 0.052, 0.001, 0.0004, 2), cx - 0.0435, 0.0095, 0.0016);
        B.add(inner, softBox(0.0125, 0.052, 0.001, 0.0004, 2), cx + 0.0435, 0.0095, 0.0016);
        B.add(inner, softBox(W - 0.008, 0.029, 0.0012, 0.0005, 2), cx, bot + 0.0145, 0.0018);
        stitch(B, thread, [[cx - 0.036, 0.0318], [cx + 0.036, 0.0318], [cx + 0.036, -0.0148], [cx - 0.036, -0.0148], [cx - 0.036, 0.0318]], 0.0023);
      }
      B.build(g);
    }
    const w2 = 0.0745, h2 = 0.0475, cx = -hw, cy = 0.0085;
    // Foto (o cartoncino) dietro la finestrella trasparente
    const pic = photo ? new THREE.CanvasTexture(photo) : null;
    if (pic) { pic.colorSpace = THREE.SRGBColorSpace; pic.anisotropy = pbrDetail().aniso; }
    const card = new THREE.Mesh(new THREE.PlaneGeometry(w2, h2), new THREE.MeshPhysicalMaterial({ map: pic, color: pic ? 0xffffff : 0xd8cfc0, roughness: 0.4, clearcoat: 0.4, clearcoatRoughness: 0.2 }));
    card.position.set(cx, cy, 0.00125);
    card.receiveShadow = true;
    const film = new THREE.Mesh(new THREE.PlaneGeometry(w2, h2), PBR.clear(0xffffff, { opacity: 0.12, rough: 0.08 }));
    film.position.set(cx, cy, 0.0016);
    film.renderOrder = 2;
    this.root.add(card, film);
    this.pic = card;
    if (initials) {
      const c = new Sheet(18, 8, 10);
      c.text(initials, 17, 6.4, 6.4, { w: 600, f: 'Oswald', c: '#ffffff', a: 'right', sp: 0.7, max: 16 });
      const t = new THREE.CanvasTexture(c.c);
      const gold = new THREE.Mesh(new THREE.PlaneGeometry(0.018, 0.008), new THREE.MeshStandardMaterial({ color: 0xe9b553, metalness: 0.3, roughness: 0.42, alphaMap: t, map: null, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }));
      gold.material.alphaMap.colorSpace = THREE.NoColorSpace;
      gold.position.set(-0.0165, -0.0365, 0.00248);
      gold.renderOrder = 1;
      this.root.add(gold);
    }
    // Dorso: nastro di pelle che segue la piega
    this.spine = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 8, 1), outer.clone());
    this.spine.material.side = THREE.DoubleSide;
    this.spine.material.bumpMap = null;
    this.spine.frustumCulled = false;
    this.root.add(this.spine);
    this.cards = {};
    this.cash = [null, null];
    this.cashKey = '';
    this.setOpen(1);
  }

  /** Apertura dell'anta destra: 0 = chiuso (sopra la sinistra), 1 = aperto. */
  setOpen(k) {
    this.open = k;
    const psi = THREE.MathUtils.lerp(Math.PI * 0.985, 0.3, k), zp = 0.0148 * (1 - k) * (1 - k) + 0.0002;
    this.right.rotation.y = -psi;
    this.right.position.set(0.0012 * k, 0, zp);
    // Nastro del dorso: curva di Bézier tra i bordi esterni delle due ante
    const P = this.spine.geometry.attributes.position, c = Math.cos(psi), s = Math.sin(psi), z0 = -0.0036;
    const B = [this.right.position.x - s * z0 * 1, zp + c * z0], r = 0.006 + 0.016 * (1 - k);
    const pt = (t) => { const a = (1 - t) ** 3, b = 3 * t * (1 - t) ** 2, d = 3 * t * t * (1 - t), e = t ** 3; return [b * r + d * (B[0] - c * r) + e * B[0] - a * 0.001, a * z0 + b * z0 + d * (B[1] - s * r) + e * B[1]]; };
    for (let i = 0; i <= 8; i++) {
      const [x, z] = pt(i / 8);
      P.setXYZ(i, x, HALF.h / 2 - 0.0006, z);
      P.setXYZ(i + 9, x, -HALF.h / 2 + 0.0006, z);
    }
    P.needsUpdate = true;
    this.spine.geometry.computeVertexNormals();
  }

  /** Tessere presenti: have = { id: true, … }; owner = dati del titolare. */
  setCards(have, owner) {
    CARD_TYPES.forEach((t, k) => {
      const on = !!have[t], cur = this.cards[t];
      if (cur && cur.userData.key !== (owner ? owner.key : '')) { this.dropCard(t); }
      if (on && !this.cards[t]) {
        const c = buildCard(t, owner);
        c.userData.key = owner ? owner.key : '';
        c.position.set(HALF.w / 2 + 0.0005, slotTop(k) - CARD.h / 2000, slotZ(k) + 0.0002);
        this.right.add(c);
        this.cards[t] = c;
      }
      if (this.cards[t]) this.cards[t].visible = on;
    });
  }

  /** Foto ricordo nella finestrella (canvas), anche a portafoglio già aperto. */
  setPhoto(canvas) {
    const m = this.pic.material;
    if (m.map) m.map.dispose();
    m.map = new THREE.CanvasTexture(canvas);
    m.map.colorSpace = THREE.SRGBColorSpace;
    m.map.anisotropy = pbrDetail().aniso;
    m.color.set(0xffffff);
    m.needsUpdate = true;
  }

  dropCard(t) {
    const c = this.cards[t];
    if (!c) return;
    c.removeFromParent();
    c.geometry.dispose();
    for (const m of c.material) { if (m.map) m.map.dispose(); m.dispose(); }
    delete this.cards[t];
  }

  /** Contanti nello scomparto: dal bordo spuntano le banconote. */
  setCash(amount) {
    const vals = bundle(amount), key = vals.join();
    if (key === this.cashKey) return;
    this.cashKey = key;
    this.cash.forEach((g) => { if (g) { g.removeFromParent(); g.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); } });
    // Metà sinistra e metà destra di ogni banconota, ognuna sulla sua anta (la piega sta in mezzo)
    this.cash = [-1, 1].map((s) => {
      const g = notesGroup(vals.map((v, i) => {
        const w = NOTES[v][0] / 1000, h = NOTES[v][1] / 1000, top = CASH_TOP - i * 0.0014 - ((i * 7) % 3) * 0.0004, off = CASH_OFF + (((i * 5) % 4) - 1.5) * 0.0016, k = 0.5 - off / w;
        const half = Math.min(w / 2, HALF.w - 0.005), ww = s < 0 ? k * w : (1 - k) * w;
        return { v, x: s * (Math.min(ww, half) / 2), y: top - 0.013, z: -0.0021 + i * 0.00022, u0: s < 0 ? k - Math.min(ww, half) / w : k, u1: s < 0 ? k : k + Math.min(ww, half) / w, v0: 1 - 0.026 / h };
      }));
      (s < 0 ? this.root : this.right).add(g);
      return g;
    });
  }

  dispose() {
    this.root.removeFromParent();
    for (const t of CARD_TYPES) this.dropCard(t);
    this.root.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      for (const m of [].concat(o.material)) { for (const k of ['map', 'alphaMap']) if (m[k] && !m[k].userData.sharedAsset) m[k].dispose(); m.dispose(); }
    });
  }
}

/* ---------------------------------------------------------------------------------------------------------------
   Oggetti sottili in mano: pollice davanti, dita dietro
   --------------------------------------------------------------------------------------------------------------- */
/** Punto in cui il polpastrello del pollice preme sull'oggetto, nello spazio del nodo di presa (mano destra). */
export const PINCH = { x: 0.02, y: 0.006, z: -0.047 };
/** Presa delle dita per un oggetto spesso t metri (hands.js, tipo 'card'). */
export const cardGrasp = (t) => ({ kind: 'card', t, z: PINCH.z, x: PINCH.x, y: PINCH.y, id: `card${Math.round(t * 1e4)}` });
/** Dove preme il pollice su una tessera o su una banconota, dal centro della tessera (angolo in alto a destra). */
export const THUMB_AT = { x: 0.031, y: 0.0235 };
/** Inclinazione delle dita dietro l'oggetto rispetto al suo bordo orizzontale. */
export const PINCH_ANGLE = 0.3;

const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _mt = new THREE.Matrix4();
/**
 * Posa di un oggetto piatto (fronte +Z, alto +Y) nello spazio del nodo di presa: m = 1 mano destra, −1 sinistra;
 * a = inclinazione delle dita; (qx, qy, qz) = punto dell'oggetto sotto il pollice. Scrive in pos e quat.
 */
export function slabPose(m, a, qx, qy, qz, pos, quat) {
  const c = Math.cos(a) * m, s = Math.sin(a);
  _x.set(s, c, 0); _y.set(c, -s, 0); _z.set(0, 0, -1);
  quat.setFromRotationMatrix(_mt.makeBasis(_x, _y, _z));
  pos.set(m * PINCH.x, PINCH.y, PINCH.z).addScaledVector(_x, -qx).addScaledVector(_y, -qy).addScaledVector(_z, -qz);
  return pos;
}

const _sp = new THREE.Vector3(), _sq = new THREE.Quaternion();
/**
 * Bersaglio della cinematica inversa (solveArm) perché l'oggetto piatto tenuto con slabPose si trovi in P (centro) con
 * orientamento R, nello spazio del busto. s = rotazione del gomito.
 */
export function slabGoal(out, m, a, q, P, R, s = 0) {
  slabPose(m, a, q.x, q.y, q.z || 0, _sp, _sq);
  out.Q.copy(R).multiply(_sq.invert());
  out.H.copy(P).sub(_z.copy(_sp).applyQuaternion(out.Q));
  out.p.set(m * PINCH.x, PINCH.y, PINCH.z);
  out.s = s;
  return out;
}

/** Targa in lamiera tenuta per il bordo destro, con il pollice sul fronte (plateart.js). */
function plateInHand(own) {
  const g = new THREE.Group();
  g.add(heldPlate(own));
  tiltPlate(g, 0, own);
  return g;
}
/** Quanto è girata attorno al pollice: 0 = dritta davanti agli occhi, 1 = di coltello, mentre la mano lavora nel cruscotto. */
export function tiltPlate(held, k, own = true) {
  const { w, h } = heldPlateSize(own), a = -k * Math.PI / 2, cx = w / 2 - 0.014, cy = h / 2 - 0.022, p = held.children[0];
  p.rotation.z = a;
  p.position.set(THUMB_AT.x - cx * Math.cos(a) + cy * Math.sin(a), THUMB_AT.y - cx * Math.sin(a) - cy * Math.cos(a), 0.0006);
}

/** Tessera o banconote nella mano destra (makeHeldItem): kind = 'card:<tipo>' o 'cash:<importo>'; own = del giocatore. */
let localOwner = null;
export const setLocalOwner = (o) => { localOwner = o; };
export function heldPaper(kind, own = false) {
  const [base, arg] = kind.split(':');
  if (base === 'cash') return buildCash(Number(arg) || 50);
  if (base === 'ticket') return buildTicket(own);
  if (base === 'plate') return plateInHand(own);
  if (PAPERS[base]) return PAPERS[base](own, arg);
  return buildCard(CARD_TYPES.includes(arg) ? arg : 'id', own ? localOwner : null);
}
export const isPaper = (kind) => /^(card:|cash|ticket|boarding|passport|policy|cert|visit|plate|fine)/.test(kind || '');
