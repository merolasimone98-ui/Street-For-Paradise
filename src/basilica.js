// Interni delle basiliche e delle cattedrali: navate con pilastri e volte, transetto, crociera con cupola su pennacchi,
// coro e abside, altari laterali, vetrate, cappella della Madonna con le candele, organo e tutti i gesti della chiesa.
// - LOOKS: undici chiese diverse (Duomo a cinque navate, gotica, gotica bianca, Firenze, romanica, barocca, San Pietro,
//   neoclassica, nordica, bizantina, moschea), stesso costruttore con misure, materiali e arredi propri.
// - Porte: 'basilica' = monumento con il biglietto (BASILICAS), 'cathedral' = cattedrale della città (ingresso libero).
// - Coordinate locali: ingresso a +Z, altare a −Z, navata lungo Z; H = mezza luce della navata, P = faccia esterna del muro
//   della navata, X = filo interno dei muri perimetrali, Xt = fondo del transetto, Cz = centro della crociera.
// - Tre gruppi di mesh unite per materiale: shell (muri: ombra del sole), low (arredi e sostegni) e high (volte, cornici,
//   statue in alto: nessuna ombra). Un solo corpo statico composto; muri della telecamera = scatole invisibili.
// - La luce che cambia con l'ora, il sole dalle vetrate, il sacerdote e l'organo stanno in basilicalife.js.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { PbrBatch, softBox, prng, coarseGeometry } from './pbrtex.js';
import { classic, vaultProfile, opening } from './classic.js';
import { artOwner, artTexture, apseArt, domeArt, pantocrator, statue, STATUE_SET, tessera } from './sacredart.js';
import {
  churchMats, cell, picture, tracery, putStatue, candlestick, mensa, sideAltar, vase, baldachin, ciborium, polyptych, tempietto,
  pew, confessional, stalls, pulpit, chandelier, stoup, wallTomb, noticeBoard, iconostasis, mihrab, minbar, VotiveRack, rackFrame,
} from './basilicakit.js';
import { organCase, OrganConsole } from './organart.js';
import { makeCrucifix, makeMadonna } from './sacred.js';
import { BASILICAS, cathedralStyle } from './basilicadata.js';
import { CrowdBatch } from './crowd.js';
import { MOBILE, loadSettings } from './settings.js';
import { graphicsOf } from './graphics-quality.js';

const TAU = Math.PI * 2;

/* =====================================================================
   Stili
   ===================================================================== */
export const LOOKS = {
  // Duomo: cinque navate, selva di pilastri con le statue nei capitelli, volte dipinte a trafori, vetrate istoriate
  duomo: {
    wall: 0xd2c5b4, stone: 0xddd2c4, stoneKind: 'marble', rib: 0xcfc2b0, vault: 0xc8bca9, vaultArt: 'trafori', wood: 0x4a2f1c,
    floor: ['duomo', '#e4dbcd', '#26272c', '#8c3b30'], glass: 'istoriate', lights: 3, rose: true, arch: 'pointed',
    H: 4.8, T: 1.25, a: [5.2, 4.6], b: 6.6, n: 6, bc: 6.6, trans: 2.4, ys: 15.8, rise: 6.4, as: [11.2, 8.2], ar: [3.9, 3.3],
    support: 'fascio', r: 1.12, statues: true, nave: 'crociera', apse: 'poligono', altar: 'tempietto', organ: 'gotico',
    win: { w: 2.8, y: 4.7, h: 6.1 }, cl: { w: 2.0, y: 16.4, h: 4.2 }, side: ['altare', 'tomba', 'altare', 'confessionale', 'altare', 'tomba'], altarH: 2.5, altarW: 2.3,
    lamp: { r: 1.5, y: 7.2, every: 2 }, warm: 0xffe2b8, fill: 0.62,
  },
  gotica: {
    wall: 0xc6b89e, stone: 0xcabb9f, rib: 0xd8cbb1, vault: 0xcfc2aa, vaultArt: 'stelle', wood: 0x4a301d,
    floor: ['lastre', '#bcb2a3', '#8f877a', '#6d655c'], glass: 'istoriate', lights: 3, rose: true, arch: 'pointed',
    H: 4.2, T: 1.1, a: [4.0], b: 5.8, n: 6, bc: 5.8, trans: 2.8, ys: 13.6, rise: 5.6, as: [6.6], ar: [3.3],
    support: 'fascio', r: 0.9, nave: 'crociera', gallery: 'triforio', apse: 'poligono', altar: 'polittico', organ: 'gotico',
    win: { w: 2.2, y: 3.1, h: 5.6 }, cl: { w: 2.6, y: 12.7, h: 5.5 }, side: ['statua', 'confessionale', 'tomba', 'statua', 'altare', 'tomba'], altarH: 2.4, altarW: 2.2,
    lamp: { r: 1.25, y: 5.6, every: 2 }, warm: 0xffdcae, fill: 0.55,
  },
  bianca: {
    wallKind: 'plaster', wall: 0xded8cb, stone: 0xc9bfac, rib: 0xd3cab8, vault: 0xe6e1d5, wood: 0x6a5542,
    floor: ['lastre', '#c4bcad', '#a89f8f', '#8a8173'], glass: 'chiare', tone: '#f3f6f0', arch: 'pointed',
    H: 4.4, T: 1.0, a: [3.9], b: 5.8, n: 5, bc: 5.8, trans: 0.6, ys: 13.2, rise: 5.0, as: [7.2], ar: [3.2],
    support: 'ottagono', r: 0.78, nave: 'crociera', apse: 'poligono', altar: 'semplice', organ: 'bianco',
    win: { w: 2.0, y: 2.7, h: 6.6 }, cl: { w: 1.9, y: 12.0, h: 4.8 }, side: ['tomba', 'stemmi', 'statua', 'stemmi', 'tomba'], altarH: 2.6, altarW: 2.2,
    lamp: { r: 1.2, y: 5.0, every: 1 }, warm: 0xffeed4, fill: 0.7,
  },
  // Firenze: poche campate enormi in pietra forte, ballatoio, cupola del Giudizio sulla crociera
  firenze: {
    wallKind: 'plaster', wall: 0xe8dfcb, stone: 0xa08d70, rib: 0x94815f, vault: 0xece3d0, wood: 0x5b3d26,
    floor: ['duomo', '#e9e2d3', '#3b574a', '#8f3d33'], glass: 'istoriate', lights: 2, rose: true, arch: 'pointed',
    H: 5.6, T: 1.5, a: [4.8], b: 9.4, n: 4, bc: 6, trans: 1.6, ys: 14.6, rise: 6.0, as: [7.4], ar: [4.4],
    support: 'pilastro', pr: 1.0, nave: 'crociera', gallery: 'ballatoio', apse: 'tonda', apseArt: 'affresco', altar: 'ciborio', organ: 'rinascimento',
    dome: { art: 'giudizio', drum: 5.0, win: 'circle', k: 1.12 }, win: { w: 1.7, y: 4.9, h: 5.6 }, cl: { w: 2.6, y: 16.2, h: 2.6, kind: 'circle' }, side: ['altare', 'tomba', 'confessionale', 'altare'], altarH: 2.7, altarW: 2.6,
    lamp: { r: 1.6, y: 6.4, every: 1 }, warm: 0xffe4bc, fill: 0.72,
  },
  // Romanica: colonne antiche, matroneo a trifore, soffitto di legno dorato, catino a mosaico e ciborio
  romanica: {
    wall: 0xd9cbae, stone: 0xcdbb99, rib: 0xddd0b6, vault: 0xe6dcc6, wood: 0x5a3b22,
    floor: ['rota', '#e8dfcd', '#7c2f2a', '#2f5145'], glass: 'chiare', tone: '#ffdf9e', arch: 'round',
    H: 4.4, T: 0.85, a: [3.4], b: 3.9, n: 9, bc: 4.2, trans: 2.2, ys: 14.2, rise: 0, as: [5.7], ar: [1.7],
    support: 'colonna', r: 0.34, nave: 'legno', gallery: 'trifore', apse: 'tonda', apseArt: 'mosaico', altar: 'ciborio', organ: 'rinascimento',
    win: { w: 0.8, y: 3.5, h: 2.1 }, cl: { w: 0.95, y: 11.4, h: 2.1 }, side: ['statua', null, 'confessionale', null, 'altare', null, 'tomba', null, 'statua'], altarH: 2.6, altarW: 2.2,
    lamp: { r: 1.2, y: 5.4, every: 3 }, warm: 0xffd9a0, fill: 0.6,
  },
  barocca: {
    wallKind: 'plaster', wall: 0xe9dfc9, stone: 0xece5d7, stoneKind: 'marble', rib: 0xf3ecdd, vault: 0xf0e8d6, vaultArt: 'grottesche', wood: 0x56341f,
    floor: ['rota', '#ece5d8', '#8a3a32', '#2c3f38'], glass: 'chiare', tone: '#fff0cc', arch: 'round',
    H: 5.0, T: 1.7, a: [3.6], b: 6.4, n: 4, bc: 5, trans: 1.8, ys: 12.0, rise: 5.0, as: [5.9], ar: [1.8],
    support: 'pilastro', pr: 1.15, pil: 'red', gold: true, nave: 'lunette', fresco: true, apse: 'tonda', apseArt: 'affresco', mother: true, altar: 'baldacchino', organ: 'barocco',
    dome: { art: 'cielo', drum: 4.2, k: 1.05 }, win: { w: 1.6, y: 5.95, h: 1.35, kind: 'segment' }, cl: { w: 1.9, y: 12.3, h: 2.5, lw: 4.2, lr: 3.1 }, side: ['altare', 'altare', 'altare', 'confessionale'], altarH: 3.7, altarW: 3.0,
    lamp: { r: 1.3, y: 6.0, every: 1 }, warm: 0xffe6bf, fill: 0.85,
  },
  // San Pietro: tre campate giganti, botte a cassettoni d'oro, baldacchino di bronzo sotto la cupola a sedici costoloni
  sanpietro: {
    wall: 0xe2d5be, wallKind: 'plaster', stone: 0xe8dfcf, stoneKind: 'marble', rib: 0xd6b25c, vault: 0xeadfc8, wood: 0x56341f,
    floor: ['duomo', '#e8decb', '#6a5b4c', '#9a4a38'], glass: 'chiare', tone: '#ffe9b8', arch: 'round',
    H: 6.2, T: 2.3, a: [4.8], b: 10, n: 3, bc: 6, trans: 1.2, ys: 15.6, rise: 6.2, as: [7.6], ar: [2.4],
    support: 'pilastro', pr: 1.95, pil: 'stone', gold: true, niches: true, text: true, nave: 'cassettoni', apse: 'tonda', apseArt: 'affresco', altar: 'baldacchino', altarAt: 'crociera', glory: true, organ: 'barocco',
    dome: { art: 'costolata', drum: 6, ribs: 16, k: 1.12, n: 16 }, win: { w: 1.7, y: 7.5, h: 1.9, kind: 'segment' }, cl: null, side: ['altare', 'tomba', 'altare'], altarH: 4.2, altarW: 3.4,
    lamp: null, warm: 0xffe6b8, fill: 0.85,
  },
  neoclassica: {
    wallKind: 'plaster', wall: 0xc3ccd0, stone: 0xe8e3d8, stoneKind: 'marble', rib: 0xece8de, vault: 0xd3dadc, wood: 0x7c654a, gold: true, pil: 'stone',
    floor: ['lastre', '#d2ccc0', '#b9b2a5', '#958e81'], glass: 'chiare', tone: '#eef4fb', arch: 'round',
    H: 5.4, T: 1.7, a: [3.4], b: 6.2, n: 3, bc: 4.4, trans: 0.8, ys: 11.0, rise: 5.4, as: [5.6], ar: [1.7],
    support: 'pilastro', pr: 1.15, nave: 'cassettoni', apse: 'tonda', altar: 'semplice', organ: 'bianco',
    dome: { art: 'cassettoni', drum: 4.0, k: 1 }, win: { w: 1.6, y: 2.5, h: 3.5 }, cl: null, side: ['statua', 'stemmi', 'statua'], altarH: 3.4, altarW: 2.8,
    lamp: { r: 1.5, y: 5.6, every: 1 }, warm: 0xfff0d8, fill: 0.74,
  },
  nordica: {
    wallKind: 'plaster', wall: 0xcfcec8, stone: 0xc6c5be, stoneKind: 'plaster', rib: 0xd6d4cc, vault: 0xdddbd4, wood: 0x8a6a48,
    floor: ['lastre', '#aeada9', '#9f9e9a', '#8e8d89'], glass: 'chiare', tone: '#eff5ff', arch: 'pointed',
    H: 4.5, T: 0.75, a: [2.6], b: 4.2, n: 8, bc: 4.2, trans: 1.6, ys: 12.8, rise: 6.8, as: [9.0], ar: [3.0],
    support: 'fascio', r: 0.52, nave: 'crociera', apse: 'poligono', altar: 'semplice', organ: 'moderno',
    win: { w: 1.35, y: 2.2, h: 8.6 }, cl: { w: 1.25, y: 13.2, h: 4.8 }, side: [], altarH: 2.4, altarW: 2,
    lamp: { r: 0.9, y: 5.0, every: 2 }, warm: 0xfff3e0, fill: 0.72,
  },
  bizantina: {
    wall: 0xd9c49a, wallKind: 'plaster', stone: 0xd6c8b2, stoneKind: 'marble', rib: 0xc99d42, vault: 0xd6a63a, vaultArt: 'oro', wood: 0x4a2c18,
    floor: ['rota', '#e6dccb', '#7c2b28', '#2c4f48'], glass: 'chiare', tone: '#ffdc94', arch: 'round', icons: true,
    H: 5.4, T: 1.8, a: [4.4], b: 6.2, n: 2, bc: 4.4, trans: 0, ys: 10.2, rise: 5.4, as: [5.8], ar: [2.2],
    support: 'pilastro', pr: 1.2, pil: 'green', gold: true, dado: 'green', nave: 'lunette', apse: 'tonda', apseArt: 'mosaico', mother: true, altar: 'iconostasi', organ: 'rinascimento', pews: false,
    dome: { art: 'mosaico', drum: 4.4, k: 1.05, top: true }, win: { w: 0.9, y: 5.0, h: 2.2 }, cl: { w: 1.3, y: 10.7, h: 2.6, lw: 3.4, lr: 3.0 }, side: ['icona', 'icona'], altarH: 2.8, altarW: 2.2,
    lamp: { r: 1.1, y: 4.8, every: 1 }, big: 2.7, warm: 0xffd48c, fill: 0.6,
  },
  moschea: {
    wallKind: 'plaster', wall: 0xe6dfcf, stone: 0xd2ccbe, stoneKind: 'marble', rib: 0xdcd4c2, vault: 0xf0eadc, vaultArt: 'arabeschi', wood: 0x5b3b22, ablaq: true,
    floor: 'tappeto', tiles: true, glass: 'chiare', tone: '#ffeec4', arch: 'round',
    H: 6.2, T: 1.9, a: [4.8], b: 6.6, n: 1, bc: 6.6, trans: 0, ys: 9.6, rise: 6.2, as: [5.8], ar: [2.4],
    support: 'pilastro', pr: 1.0, dado: 'tiles', nave: 'lunette', apse: 'piana', altar: 'mihrab', organ: null, pews: false,
    dome: { art: 'maiolica', drum: 3.6, k: 0.92, n: 16 }, win: { w: 1.3, y: 3.6, h: 3.0 }, cl: { w: 1.4, y: 10.2, h: 2.8, lw: 3.6, lr: 3.4 }, side: [], altarH: 0, altarW: 0,
    lamp: null, big: 4.2, low: true, warm: 0xffe6bc, fill: 0.72,
  },
};

/* =====================================================================
   Volte dipinte (disegni ripetuti in metri)
   ===================================================================== */
const VAULTS = {
  trafori: [5, (g, w, h, rnd) => {
    g.fillStyle = '#c6b9a3'; g.fillRect(0, 0, w, h);
    const n = 3, s = w / n, k = w / 1024, stroke = (f) => { for (const [c, o, l] of [['#84755d', 3.5, 7], ['#f1e8d6', -2.5, 5], ['#aa9b83', 0, 4]]) { g.strokeStyle = c; g.lineWidth = l * k; g.save(); g.translate(o * k, o * k); f(); g.restore(); } };
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const x = i * s, y = j * s;
      stroke(() => { for (let q = 0; q < 4; q++) { const a = (q * Math.PI) / 2; g.beginPath(); g.arc(x + Math.cos(a) * s * 0.2, y + Math.sin(a) * s * 0.2, s * 0.19, 0, TAU); g.stroke(); } g.beginPath(); g.arc(x, y, s * 0.46, 0, TAU); g.stroke(); });
      stroke(() => { g.beginPath(); g.arc(x + s / 2, y + s / 2, s * 0.17, 0, TAU); g.stroke(); for (let q = 0; q < 3; q++) { const a = (q / 3) * TAU; g.beginPath(); g.arc(x + s / 2 + Math.cos(a) * s * 0.075, y + s / 2 + Math.sin(a) * s * 0.075, s * 0.07, 0, TAU); g.stroke(); } });
    }
    for (let i = 0; i < 2600; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(70,56,40,0.07)' : 'rgba(255,250,236,0.08)'; g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 5, 2 + rnd() * 5); }
  }],
  stelle: [3, (g, w, h, rnd) => {
    g.fillStyle = '#27457f'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(12,26,66,0.16)' : 'rgba(96,136,196,0.12)'; const r = 8 + rnd() * 40; g.beginPath(); g.arc(rnd() * w, rnd() * h, r, 0, TAU); g.fill(); }
    const n = 6, s = w / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i + (j % 2 ? 0.75 : 0.25)) * s, y = (j + 0.5) * s; for (const [c, k] of [['#8a6420', 1.12], ['#f3cd62', 1]]) { g.fillStyle = c; g.beginPath(); for (let q = 0; q < 16; q++) { const a = (q / 16) * TAU, r = s * k * (q % 2 ? 0.07 : 0.17); g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.fill(); } }
  }],
  grottesche: [4.2, (g, w, h, rnd) => {
    g.fillStyle = '#f1e8d5'; g.fillRect(0, 0, w, h);
    const s = w / 2, k = w / 1024;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      g.save(); g.translate((i + 0.5) * s, (j + 0.5) * s);
      g.strokeStyle = '#cfa14a'; g.lineWidth = 9 * k; g.strokeRect(-s * 0.47, -s * 0.47, s * 0.94, s * 0.94); g.strokeStyle = '#fffaf0'; g.lineWidth = 3 * k; g.strokeRect(-s * 0.455, -s * 0.455, s * 0.91, s * 0.91);
      for (let q = 0; q < 4; q++) { g.rotate(Math.PI / 2); g.lineCap = 'round'; for (const [c, l, o] of [['#9b8450', 9, 2], ['#d9ad55', 6, 0]]) { g.strokeStyle = c; g.lineWidth = l * k; g.beginPath(); g.moveTo(o, s * 0.1); g.bezierCurveTo(s * 0.18, s * 0.14, s * 0.24, s * 0.3, s * 0.12, s * 0.36); g.bezierCurveTo(s * 0.02, s * 0.38, s * 0.03, s * 0.26, s * 0.11, s * 0.28); g.moveTo(o, s * 0.1); g.bezierCurveTo(-s * 0.18, s * 0.14, -s * 0.24, s * 0.3, -s * 0.12, s * 0.36); g.bezierCurveTo(-s * 0.02, s * 0.38, -s * 0.03, s * 0.26, -s * 0.11, s * 0.28); g.stroke(); } for (const e of [-1, 1]) { g.fillStyle = '#8fa77b'; g.beginPath(); g.ellipse(e * s * 0.23, s * 0.3, s * 0.02, s * 0.06, e * 0.7, 0, TAU); g.fill(); } }
      for (const [r, c] of [[0.13, '#b98c3c'], [0.115, '#f7efdd'], [0.09, '#d9ad55'], [0.05, '#a83c34']]) { g.fillStyle = c; g.beginPath(); for (let q = 0; q < 24; q++) { const a = (q / 24) * TAU, d = s * r * (q % 2 ? 0.86 : 1); g.lineTo(Math.cos(a) * d, Math.sin(a) * d); } g.fill(); }
      g.restore();
    }
    for (let i = 0; i < 1200; i++) { g.fillStyle = 'rgba(120,96,60,0.05)'; g.fillRect(rnd() * w, rnd() * h, 4, 4); }
  }],
  oro: [2.6, (g, w, h, rnd) => {
    g.fillStyle = '#d5a439'; g.fillRect(0, 0, w, h);
    const s = w / 2; for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const x = (i + 0.5) * s, y = (j + 0.5) * s; for (const [r, c] of [[0.3, '#2a4f92'], [0.25, '#e9c766'], [0.2, '#8e2a26'], [0.12, '#f3e6c0']]) { g.fillStyle = c; g.beginPath(); g.arc(x, y, s * r, 0, TAU); g.fill(); } g.fillStyle = '#2a4f92'; g.fillRect(x - s * 0.02, y - s * 0.1, s * 0.04, s * 0.2); g.fillRect(x - s * 0.1, y - s * 0.02, s * 0.2, s * 0.04); g.fillStyle = '#3f7a56'; for (let q = 0; q < 8; q++) { const a = (q / 8) * TAU; g.beginPath(); g.ellipse(i * s + Math.cos(a) * s * 0.11, j * s + Math.sin(a) * s * 0.11, s * 0.06, s * 0.025, a, 0, TAU); g.fill(); } }
    tessera(g, w, h, Math.max(4, Math.round(w / 150)), rnd, 'rgb(96,70,34)');
  }],
  arabeschi: [3.4, (g, w, h, rnd) => {
    g.fillStyle = '#f4f0e5'; g.fillRect(0, 0, w, h);
    const s = w / 2, k = w / 1024;
    for (let j = 0; j <= 2; j++) for (let i = 0; i <= 2; i++) for (const o of [0, 0.5]) { const x = (i + o) * s, y = (j + o) * s, big = o === 0; for (let q = 0; q < 8; q++) { g.save(); g.translate(x, y); g.rotate((q / 8) * TAU); g.fillStyle = q % 2 ? '#2a5c9c' : '#a93a2e'; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(s * 0.07, -s * 0.1, 0, -s * (big ? 0.23 : 0.15)); g.quadraticCurveTo(-s * 0.07, -s * 0.1, 0, 0); g.fill(); g.strokeStyle = '#c79a3e'; g.lineWidth = 3 * k; g.stroke(); g.strokeStyle = '#3b7a68'; g.lineWidth = 4 * k; g.beginPath(); g.moveTo(0, -s * 0.2); g.bezierCurveTo(s * 0.1, -s * 0.3, s * 0.02, -s * 0.36, s * 0.12, -s * 0.36); g.stroke(); g.restore(); } g.fillStyle = '#e0b955'; g.beginPath(); g.arc(x, y, s * 0.035, 0, TAU); g.fill(); }
    for (let i = 0; i < 700; i++) { g.fillStyle = 'rgba(120,110,90,0.05)'; g.fillRect(rnd() * w, rnd() * h, 4, 4); }
  }],
};

/* =====================================================================
   Superfici curve viste da dentro
   ===================================================================== */
const prof = (kind, u) => (kind === 'pointed' ? vaultProfile('pointed', u) : Math.sqrt(Math.max(0, 1 - u * u)));
const v2 = (x, y) => new THREE.Vector2(x, y);

/** Griglia di punti [[x, y, z], …] per righe → superficie; uv = (colonna, riga) da 0 a 1. */
function sheet(rows) {
  const pos = [], uv = [], idx = [], m = rows[0].length, n = rows.length;
  rows.forEach((r, j) => r.forEach((p, i) => { pos.push(p[0], p[1], p[2]); uv.push(i / (m - 1), j / (n - 1)); }));
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < m - 1; i++) { const a = j * m + i, c = a + m; idx.push(a, a + 1, c, c, a + 1, c + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** Gira le facce verso il punto (px, py, pz) della sala. */
function toward(g, px, py, pz) {
  const p = g.attributes.position, n = g.attributes.normal;
  let s = 0;
  for (let i = 0; i < p.count; i++) s += n.getX(i) * (px - p.getX(i)) + n.getY(i) * (py - p.getY(i)) + n.getZ(i) * (pz - p.getZ(i));
  if (s < 0) { const a = g.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t; } g.computeVertexNormals(); }
  return g;
}
/** Superficie di rivoluzione vista da dentro: profilo [[raggio, y], …] attorno a (cx, cz), angolo 0 = verso +Z, π/2 = +X. */
function revolve(profile, cx, cz, a0 = 0, a1 = TAU, seg = 56) {
  const rows = profile.map(([r, y]) => Array.from({ length: seg + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / seg; return [cx + Math.sin(a) * r, y, cz + Math.cos(a) * r]; }));
  const ym = profile.reduce((s, q) => s + q[1], 0) / profile.length;
  return toward(sheet(rows), cx + Math.sin((a0 + a1) / 2) * 0.001, ym, cz);
}

/** Arco in rilievo che segue il profilo di una volta (luce w, freccia rise), spesso t verso l'interno, da z0 a z1 (k0..k1 = un tratto solo). */
function rib(K, mat, cx, y, w, rise, kind, z0, z1, t, seg = 24, k0 = 0, k1 = seg) {
  const o = [], n = [];
  for (let k = k0; k <= k1; k++) { const u = -Math.cos((Math.PI * k) / seg), v = prof(kind, u); o.push(v2(cx + (u * w) / 2, y + v * rise)); n.push(v2(cx + u * (w / 2 - t), y + v * (rise - t))); }
  K.P(mat, new THREE.ExtrudeGeometry(new THREE.Shape([...o, ...n.reverse()]), { depth: z1 - z0, bevelEnabled: false }), 0, 0, z0);
}

const RISE = 0.8367; // freccia di un arco acuto di luce 1 (come le aperture 'pointed')
const holeOf = (o) => { if (o.kind !== 'circle') return opening(o.cx, o.y, o.w, o.h, o.kind); const p = new THREE.Path(); p.absarc(o.cx, o.y + o.h / 2, o.w / 2, 0, TAU, false); return p; };
/** Muro con aperture (anche tonde): faccia in vista a z, verso −Z. */
function wallH(K, mat, x0, x1, y0, y1, z, d, holes = []) {
  const s = new THREE.Shape([v2(x0, y0), v2(x1, y0), v2(x1, y1), v2(x0, y1)]);
  holes.forEach((o) => s.holes.push(holeOf(o)));
  K.P(mat, new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 18 }), 0, 0, z);
}
/** Muro sopra una fila di archi: il bordo di sotto segue gli archi [{ cx, w, spring, rise, kind }] in ordine di cx. */
function arcade(K, mat, x0, x1, top, z, d, arches, holes = []) {
  const p = [v2(x0, top), v2(x0, arches[0].spring)];
  arches.forEach((a, i) => {
    if (i && arches[i - 1].spring !== a.spring) { const q = arches[i - 1], xm = (q.cx + q.w / 2 + a.cx - a.w / 2) / 2; p.push(v2(xm, q.spring), v2(xm, a.spring)); }
    for (let k = 0; k <= 26; k++) { const u = -Math.cos((Math.PI * k) / 26); p.push(v2(a.cx + (u * a.w) / 2, a.spring + prof(a.kind, u) * a.rise)); }
  });
  p.push(v2(x1, arches[arches.length - 1].spring), v2(x1, top));
  const s = new THREE.Shape(p.filter((q, i) => !i || q.distanceTo(p[i - 1]) > 1e-4));
  holes.forEach((o) => s.holes.push(holeOf(o)));
  K.P(mat, new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 18 }), 0, 0, z);
}

/** Volta a botte di una campata con le lunette (larghe lw, alte lr) sopra le finestre: spigoli netti. */
function lunettes(K, mat, y, w, rise, cz, b, lw, lr, kind = 'round') {
  const W = w / 2, lb = Math.min(0.98, lw / b), vs = [-1, -(1 + lb) / 2], m = 12;
  for (let k = 0; k <= 18; k++) vs.push(-lb * Math.cos((Math.PI * k) / 18));
  vs.push((1 + lb) / 2, 1);
  const bar = [], left = [], right = [];
  for (const v of vs) {
    const q = v / lb, yl = Math.abs(q) < 1 ? lr * prof(kind, q) : 0, th = Math.asin(Math.min(1, yl / rise)), z = cz + (v * b) / 2;
    bar.push(Array.from({ length: m * 2 + 1 }, (_, k) => { const t = th + ((Math.PI - 2 * th) * k) / (m * 2); return [-Math.cos(t) * W, y + Math.sin(t) * rise, z]; }));
    left.push([0, 1, 2].map((k) => [-W + (W - Math.cos(th) * W) * (k / 2), y + yl, z])); right.push([0, 1, 2].map((k) => [W - (W - Math.cos(th) * W) * (k / 2), y + yl, z]));
  }
  for (const g of [bar, left, right]) K.P(mat, toward(sheet(g), 0, y - 4, cz));
}

/** Pannello dipinto che segue la botte (angoli a0..a1 in frazioni di π), da z1 (piede, verso l'ingresso) a z0. */
function vaultPanel(y, w, rise, z0, z1, a0, a1, off) {
  const rows = [];
  for (let j = 0; j <= 4; j++) rows.push(Array.from({ length: 17 }, (_, k) => { const t = Math.PI * (a0 + ((a1 - a0) * k) / 16); return [-Math.cos(t) * (w / 2 - off), y + Math.sin(t) * (rise - off), z1 + ((z0 - z1) * j) / 4]; }));
  return toward(sheet(rows), 0, y - 4, (z0 + z1) / 2);
}

/** Capitello di lesena: campana svasata, foglie, volute e abaco. */
function pilCap(K, m, x, y, z, w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * 1.2); if (p.getZ(i) < 0) p.setZ(i, p.getZ(i) * 1.5); }
  g.computeVertexNormals();
  K.P(m, g, x, y + h / 2, z - d / 2);
  K.box(m, x - w * 0.67, x + w * 0.67, y + h * 0.96, y + h * 1.12, z - d * 1.7, z);
  for (const e of [-1, 1]) K.P(m, new THREE.TorusGeometry(h * 0.12, h * 0.05, 6, 12), x + e * w * 0.55, y + h * 0.84, z - d * 1.3);
  for (let j = 0; j < 2; j++) for (let i = 0; i < 4 - j; i++) { const l = new THREE.SphereGeometry(1, 6, 5); l.scale(w * 0.13, h * 0.24, d * 0.22); K.P(m, l, x + ((i + 0.5) / (4 - j) - 0.5) * w * (1 + j * 0.08), y + h * (0.24 + j * 0.34), z - d * (1.04 + j * 0.14), -0.25); }
}
/** Lesena gigante con base, fusto (materiale diverso) e capitello dorato o di marmo. */
function giant(K, M, x, y0, y1, z, { w = 0.8, d = 0.2, shaft = M.stone, cap = M.stone } = {}) {
  const ch = w * 1.05;
  K.box(M.white, x - w / 2 - 0.12, x + w / 2 + 0.12, y0, y0 + 0.5, z - d - 0.12, z); K.box(M.white, x - w / 2 - 0.05, x + w / 2 + 0.05, y0 + 0.5, y0 + 0.72, z - d - 0.05, z);
  K.box(shaft, x - w / 2, x + w / 2, y0 + 0.72, y1 - ch * 1.12, z - d, z);
  pilCap(K, cap, x, y1 - ch * 1.12, z, w, ch, d);
}
/** Trabeazione: architrave, fregio (dorato), dentelli e cornicione sporgente. Ritorna la cima. */
function entablature(K, M, x0, x1, y, h, z, { gold = false, d = 0.16 } = {}) {
  K.box(M.stone, x0, x1, y, y + h * 0.24, z - d, z); K.box(M.white, x0, x1, y + h * 0.24, y + h * 0.29, z - d - 0.05, z);
  K.box(gold ? M.gold : M.stone, x0, x1, y + h * 0.29, y + h * 0.6, z - d * 0.8, z);
  K.dentils(M.white, x0, x1, y + h * 0.61, z - d, { s: 0.14, h: h * 0.08, d: 0.14, gap: 0.16 }); K.box(M.white, x0, x1, y + h * 0.6, y + h * 0.7, z - d, z);
  K.box(M.white, x0, x1, y + h * 0.7, y + h * 0.84, z - d - 0.34, z); K.box(M.white, x0, x1, y + h * 0.84, y + h, z - d - 0.46, z);
  return y + h;
}

const TINY = new Map();
/** Statuetta leggera (capitelli del Duomo, guglie): poche centinaia di triangoli. */
function tiny(i) { if (!TINY.has(i)) TINY.set(i, coarseGeometry(statue(i, { ...STATUE_SET[i % STATUE_SET.length], lite: true }), 0.036)); return TINY.get(i).clone(); }

/* =====================================================================
   Costruttore
   ===================================================================== */
/** Interno di una basilica o cattedrale (porte 'basilica' e 'cathedral'). */
export function buildBasilica(I, ctx) {
  const city = ctx.city, info = BASILICAS[city.id], monument = I.door.type === 'basilica' && !!info;
  const style = monument ? info.style : cathedralStyle(city), L = LOOKS[style];
  const g0 = graphicsOf(loadSettings()), half = MOBILE || g0.tier === 'low', rnd = prng((ctx.seed ^ 0x51a7) + style.length * 7919);
  artOwner(style);
  const M = churchMats(L, half), group = I.group;
  if (L.vaultArt) {
    const [size, draw] = VAULTS[L.vaultArt], q = half ? 512 : 1024, t = artTexture(`volta:${L.vaultArt}${q}`, q, q, draw, { repeat: true });
    t.repeat.set(1 / size, 1 / size);
    M.vault = L.vaultArt === 'oro' ? new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.36, metalness: 0.45, clearcoat: 0.25, clearcoatRoughness: 0.3 }) : new THREE.MeshStandardMaterial({ map: t, roughness: 0.92 });
  }
  const shell = new PbrBatch(), low = new PbrBatch(), high = new PbrBatch(), kit = (b) => classic((m, g, ...a) => b.add(m, g, ...a));
  const SH = kit(shell), LO = kit(low), HI = kit(high);
  const { H, T, a: A, b, n, bc, ys, rise, as, ar, arch, trans } = L, pointed = arch === 'pointed', flat = L.nave === 'legno', TL = Math.min(1.1, T);
  const P = H + T, aisles = [];
  let x = P;
  A.forEach((w, i) => { if (i) x += TL; aisles.push([x, x + w]); x += w; });
  const X = x, Xt = X + trans, ad = L.apse === 'piana' ? 0 : H, D = n * b + 2 * T + 2 * H + bc + ad;
  const Z0 = D / 2, Zn = Z0 - n * b, Cz = Zn - T - H, Zc = Cz - H - T, Za = Zc - bc, top = ys + rise + (flat ? 0.1 : 0.3);
  const atop = as.map((q, i) => q + ar[i] + 0.3), sx2 = [1, -1];

  /* ---------- Fisica e muri della telecamera ---------- */
  const o0 = I.toWorld(0, 0, 0), body = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: I.staticMaterial });
  body.position.set(o0.x, o0.y, o0.z);
  const camMat = new THREE.MeshBasicMaterial({ visible: false });
  const cam = (x0, x1, y0, y1, z0, z1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), camMat); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.visible = false; group.add(m); I.collidables.push(m); };
  const solid = (x0, x1, y0, y1, z0, z1, ry = 0, wall = false) => {
    if (x1 < x0) [x0, x1] = [x1, x0];
    body.addShape(new CANNON.Box(new CANNON.Vec3((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2)), new CANNON.Vec3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), ry ? new CANNON.Quaternion().setFromEuler(0, ry, 0) : undefined);
    if (wall) cam(x0, x1, y0, y1, z0, z1);
  };
  /** Ingombro di un arredo nel riferimento di un muro: s = ±1 (parete destra/sinistra a x = s·R), largo w, sporgente d. */
  const block = (s, R, z, w, d, h) => solid(s > 0 ? R - d : -R, s > 0 ? R : -R + d, 0, h, z - w / 2, z + w / 2);

  /* ---------- Vetrate: vetro, traforo, mostra e registro per il sole ---------- */
  const wins = [];
  let gi = 0;
  const K0 = (B, X0, Z1, ry) => { const k = B.at(X0, 0, Z1, ry); k.o = [X0, Z1, ry]; return k; };
  const istor = L.glass === 'istoriate';
  /** Finestra nel muro del kit K (nato con K0): vetro a profondità z dietro la faccia. */
  function glaze(K, o, z) {
    const { cx, y, w, h, kind = arch } = o, c = gi++ % 4, [X0, Z1, ry] = K.o, cs = Math.cos(ry), sn = Math.sin(ry);
    wins.push({ x: X0 + cx * cs + z * sn, y, z: Z1 - cx * sn + z * cs, ux: cs, uz: -sn, nx: -sn, nz: -cs, w, h, c, kind, glass: true });
    if (kind === 'circle') {
      const g = new THREE.CircleGeometry(w / 2, 40);
      K.P(M.rose || M.glass, g, cx, y + h / 2, z, 0, Math.PI, 0, { uv: 'keep' });
      K.P(M.rib, new THREE.TorusGeometry(w / 2 + 0.12, 0.14, 8, 40), cx, y + h / 2, 0); K.P(M.rib, new THREE.TorusGeometry(w / 2 - 0.05, 0.07, 6, 40), cx, y + h / 2, z - 0.12);
      return;
    }
    const nat = istor ? 3 * w : 2.2 * w, flatTop = kind === 'flat' || kind === 'segment';
    let y1 = y;
    if (h > nat * 1.35) {
      // Finestroni altissimi: riquadri sovrapposti con le traverse di pietra, in cima quello con il traforo
      const rest = h - nat, rows = Math.max(1, Math.round(rest / (istor ? w * 1.9 : nat))), hp = rest / rows;
      for (let r = 0; r < rows; r++) {
        const g = new THREE.ShapeGeometry(opening(cx, y1, w, hp, 'flat', THREE.Shape));
        K.P(M.glass, cell(g, M.glass, c + r + 1, cx - w / 2, cx + w / 2, y1, y1 + (istor ? hp / 0.62 : hp)), 0, 0, z, 0, 0, 0, { uv: 'keep' });
        if (istor) { const lt = L.lights || 3, m = w * 0.034, lw = (w - m * (lt + 1)) / lt; for (let i = 1; i < lt; i++) { const q = cx - w / 2 + m / 2 + i * (lw + m); K.box(M.rib, q - 0.04, q + 0.04, y1, y1 + hp, z - 0.1, z + 0.04); } }
        y1 += hp;
        K.box(M.rib, cx - w / 2, cx + w / 2, y1 - 0.07, y1 + 0.07, z - 0.14, z + 0.05);
      }
    }
    picture(K, M.glass, c, cx, y1, w, y + h - y1, kind, z);
    if (istor && !flatTop) tracery(K, M.rib, cx, y1, w, y + h - y1, z - 0.02, L.lights || 3);
    K.surround(L.gold ? M.white : M.rib, cx, y, w, h, kind, Math.min(0.2, w * 0.12), 0, 0.09, 0.05);
    if (L.gold && kind !== 'segment') K.surround(M.gold, cx, y, w, h, kind, 0.05, -0.05, 0.05, 0.02);
  }

  /* ---------- Sostegni ---------- */
  const shaftOf = M[L.pil] || M.stone, capOf = L.gold ? M.gold : M.white;
  const pr = L.support === 'pilastro' ? L.pr : L.support === 'colonna' ? L.r * 1.45 : L.r, aw = b - 2 * pr;
  const spring = as.map((q) => q - (pointed ? 0.35 : 0.3)), arise = (w, i) => Math.min(pointed ? w * RISE : w / 2, as[i] + ar[i] - spring[i] - 0.25);
  const zi = (i) => Z0 - i * b;
  /** Pilastro o colonna della linea l (0 = navata centrale) nel punto (px, pz). hh = altezza del fascio. */
  function pillar(px, pz, l, i) {
    const s = Math.sign(px), sp = spring[l], hh = l === 0 && !flat ? ys : as[l];
    if (L.support === 'fascio') {
      LO.pier(M.stone, px, 0, pz, { r: L.r * (l ? 0.86 : 1), h: hh, n: 8, cap: M.rib, rings: hh > 12 ? 2 : 1 });
      if (L.statues && l === 0 && (!half || i % 2)) {
        // Capitello del Duomo: corona di nicchie con le statue sotto le ghimberghe
        const yy = 9.2, r = L.r * 1.18, oct = (q, hq, y0) => { const g = new THREE.CylinderGeometry(q, q, hq, 8); g.rotateY(Math.PI / 8); HI.P(M.rib, g, px, y0 + hq / 2, pz); };
        oct(r * 1.02, 0.22, yy - 0.22); oct(r * 0.86, 2.5, yy); oct(r * 1.05, 0.18, yy + 2.5);
        for (let q = 0; q < 8; q++) {
          const a = (q / 8) * TAU, cxp = px + Math.sin(a) * r * 0.98, czp = pz + Math.cos(a) * r * 0.98;
          if (px * Math.sin(a) > 0 && Math.abs(Math.sin(a)) > 0.9 && aisles.length < 2) continue;
          const g = tiny((i * 3 + q * 5 + (s > 0 ? 1 : 0)) % STATUE_SET.length); g.scale(1.75, 1.75, 1.75);
          HI.P(M.statue, g, cxp, yy + 0.08, czp, 0, a, 0);
          HI.P(M.rib, new THREE.ConeGeometry(0.3, 0.95, 4), px + Math.sin(a) * r * 0.95, yy + 2.7, pz + Math.cos(a) * r * 0.95, 0, a + Math.PI / 4, 0);
          const b2 = a + Math.PI / 8; HI.P(M.rib, new THREE.CylinderGeometry(0.06, 0.06, 2.9, 6), px + Math.sin(b2) * r, yy + 1.35, pz + Math.cos(b2) * r); HI.P(M.rib, new THREE.ConeGeometry(0.09, 0.6, 6), px + Math.sin(b2) * r, yy + 3.05, pz + Math.cos(b2) * r);
        }
      }
    } else if (L.support === 'colonna') {
      LO.column([M.red, M.green, M.dark, M.stone][(i + (s > 0 ? 1 : 0)) % 4], px, 0, pz, { r: L.r, h: sp - 0.42, order: 'corinthian', cap: M.white, base: M.white, seg: half ? 16 : 24 });
      LO.box(M.white, px - TL * 0.62, px + TL * 0.62, sp - 0.42, sp, pz - pr, pz + pr);
    } else if (L.support === 'ottagono') {
      const o = (r, h, y0, m) => { const g = new THREE.CylinderGeometry(r, r, h, 8); g.rotateY(Math.PI / 8); LO.P(m, g, px, y0 + h / 2, pz); };
      o(L.r, sp, 0, M.wall); o(L.r * 1.18, 0.35, 0, M.stone); o(L.r * 1.1, 0.12, 0.35, M.stone); o(L.r * 1.16, 0.22, sp - 0.22, M.stone); o(L.r * 1.08, 0.12, sp - 0.5, M.stone);
      if (l === 0) for (const q of [-0.16, 0, 0.16]) HI.P(M.rib, new THREE.CylinderGeometry(q ? 0.075 : 0.12, q ? 0.075 : 0.12, ys - sp, 10), s * (H - (q ? 0 : 0.06)), (ys + sp) / 2, pz + q);
    } else {
      // Pilastro quadrato con lesene giganti verso la navata e imposta dell'arco
      const wz = L.pr, x0 = l === 0 ? H : Math.abs(px) - TL / 2, x1 = l === 0 ? P : Math.abs(px) + TL / 2;
      LO.box(M.stone, Math.min(s * x0, s * x1), Math.max(s * x0, s * x1), 0, sp, pz - wz, pz + wz);
      LO.box(M.white, Math.min(s * (x0 - 0.05), s * (x1 + 0.05)), Math.max(s * (x0 - 0.05), s * (x1 + 0.05)), 0, 0.6, pz - wz - 0.05, pz + wz + 0.05);
      LO.box(M.white, Math.min(s * (x0 - 0.02), s * (x1 + 0.07)), Math.max(s * (x0 - 0.02), s * (x1 + 0.07)), sp - 0.32, sp, pz - wz - 0.1, pz + wz + 0.1);
    }
    const e = L.support === 'pilastro' ? [T / 2 + 0.05, wz1()] : [pr * 0.92, pr * 0.92];
    solid(px - e[0], px + e[0], 0, 6, pz - e[1], pz + e[1], 0, true);
  }
  const wz1 = () => L.pr + 0.08;

  /* ---------- Pavimento ---------- */
  const fl = (x0, x1, z0, z1, y = 0.01) => { const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0); LO.P(M.floor, g, (x0 + x1) / 2, y, (z0 + z1) / 2, -Math.PI / 2); };
  fl(-X, X, Zn, Z0); fl(-Xt, Xt, Zc, Zn); if (L.apse === 'piana') fl(-H, H, Za, Zc);

  /* ---------- Navata centrale: muri, archi, volte ---------- */
  const eh = L.support === 'pilastro' && !L.gallery ? Math.min(2.0, ys * 0.14) : 0, ey = ys - eh - (L.nave === 'cassettoni' ? 0.05 : 0.6); // trabeazione sotto l'imposta
  for (const s of sx2) {
    const Ks = K0(SH, s * H, 0, (s * Math.PI) / 2), Kh = K0(HI, s * H, 0, (s * Math.PI) / 2), xs = [-s * Z0, -s * Zn].sort((p, q) => p - q);
    const bays = Array.from({ length: n }, (_, i) => -s * (Z0 - (i + 0.5) * b)).sort((p, q) => p - q);
    const arches = bays.map((cx) => ({ cx, w: aw, spring: spring[0], rise: arise(aw, 0), kind: arch }));
    const holes = L.cl ? bays.map((cx) => ({ cx, kind: arch, ...L.cl })) : [];
    arcade(Ks, M.wall, xs[0], xs[1], L.nave === 'cassettoni' || flat ? ys + 0.1 : top, 0, T, arches, holes);
    for (const a of arches) {
      const t = L.support === 'colonna' ? 0.22 : 0.3;
      rib(Kh, L.gold ? M.white : M.rib, a.cx, a.spring, a.w + 2 * t, a.rise + t, arch, -0.09, 0.02, t); rib(Kh, L.gold ? M.white : M.rib, a.cx, a.spring, a.w + 2 * t, a.rise + t, arch, T - 0.02, T + 0.07, t);
      if (!flat) rib(Kh, L.gold ? M.white : M.rib, a.cx, a.spring, a.w, a.rise, arch, T * 0.28, T * 0.72, 0.13);
      if (L.gold) { Kh.P(M.gold, softBox(0.5, 0.75, 0.22, 0.05, 2), a.cx, a.spring + a.rise + 0.28, -0.14); for (const e of [-1, 1]) { const w = new THREE.SphereGeometry(1, 8, 6); w.scale(0.5, 0.17, 0.09); Kh.P(M.statue, w, a.cx + e * 0.75, a.spring + a.rise + 0.3, -0.14, 0, 0, e * 0.35); } }
    }
    holes.forEach((o) => glaze(Kh, o, T * 0.55));
    // Matronei, triforio, ballatoio
    if (L.gallery === 'triforio') {
      const y0 = spring[0] + arise(aw, 0) + 0.75;
      Kh.box(M.rib, xs[0], xs[1], y0 - 0.2, y0, -0.16, 0); Kh.box(M.rib, xs[0], xs[1], y0 + 2.15, y0 + 2.33, -0.16, 0);
      for (const cx of bays) for (let j = 0; j < 4; j++) { const q = cx + (j - 1.5) * ((b - 1.7) / 4); picture(Kh, M.black, 0, q, y0, 0.66, 1.85, 'pointed', -0.012); Kh.surround(M.rib, q, y0, 0.66, 1.85, 'pointed', 0.09, 0, 0.12, 0); for (const e of [-1, 1]) Kh.P(M.rib, new THREE.CylinderGeometry(0.05, 0.05, 1.2, 8), q + e * 0.38, y0 + 0.6, -0.14); }
    } else if (L.gallery === 'trifore') {
      const y0 = 8.35;
      Kh.band(M.rib, xs[0], xs[1], 0, 0.1, y0 - 0.3, [[0.05, 0.12], [0.1, 0.12]]);
      for (const cx of bays) { picture(Kh, M.black, 0, cx, y0, 2.5, 2.3, 'round', -0.012); Kh.surround(M.rib, cx, y0, 2.5, 2.3, 'round', 0.16, 0, 0.12, 0); for (const j of [-1, 0, 1]) { const q = cx + j * 0.8; Kh.surround(M.white, q, y0, 0.62, 1.55, 'round', 0.09, 0, 0.1, 0); } for (const e of [-0.4, 0.4]) { Kh.P(M.white, new THREE.CylinderGeometry(0.06, 0.07, 1.15, 10), cx + e, y0 + 0.6, -0.12); Kh.box(M.white, cx + e - 0.12, cx + e + 0.12, y0 + 1.16, y0 + 1.3, -0.22, -0.02); } }
    } else if (L.gallery === 'ballatoio') {
      const y0 = ys - 1.25; Kh.box(M.stone, xs[0], xs[1], y0, y0 + 0.2, -0.8, 0); Kh.balustrade(M.stone, xs[0], xs[1], y0 + 0.2, -0.64, { h: 0.95, step: half ? 0.5 : 0.36, post: 3.1 });
      for (let q = xs[0] + 0.4; q < xs[1]; q += 0.8) Kh.box(M.stone, q - 0.09, q + 0.09, y0 - 0.45, y0, -0.62, 0);
    }
    // Lesene giganti e trabeazione (chiese a pilastri)
    if (L.support === 'pilastro') for (let i = 0; i < n; i++) {
      const cx = -s * zi(i), yt = eh ? ey : ys - (L.gallery ? 1.3 : 0);
      if (L.pr > 1.7) {
        for (const e of [-1, 1]) if (i || e * s < 0) giant(K0(LO, s * H, 0, (s * Math.PI) / 2), M, cx + e * (L.pr - 0.62), 0, yt, 0, { w: 0.95, d: 0.26, shaft: shaftOf, cap: capOf });
        if (i && L.niches) for (const [y0, k] of [[2.4, 3.2]]) { const Kl = K0(LO, s * H, 0, (s * Math.PI) / 2); picture(Kl, M.dark, 0, cx, y0, 1.3, k, 'round', -0.02); Kl.surround(M.white, cx, y0, 1.3, k, 'round', 0.14, 0, 0.12, 0.1); Kl.box(M.white, cx - 0.62, cx + 0.62, y0 - 0.3, y0, -0.62, 0); putStatue(Kl, M.statue, i * 3 + (s > 0 ? 1 : 4), cx, y0, -0.34, 2.5); }
      } else giant(K0(LO, s * H, 0, (s * Math.PI) / 2), M, cx, 0, yt, 0, { w: Math.min(1.3, L.pr * 1.15), d: 0.24, shaft: shaftOf, cap: capOf });
    }
    if (eh) entablature(Kh, M, xs[0], xs[1], ey, eh, 0, { gold: L.gold });
    if (L.text) {
      const t = artTexture('iscrizione', 2048, 96, (g, w, h) => { const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#e8bf57'); q.addColorStop(1, '#c08f2c'); g.fillStyle = q; g.fillRect(0, 0, w, h); g.fillStyle = '#23304a'; g.font = '700 66px "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('TV · ES · PETRVS · ET · SVPER · HANC · PETRAM · ÆDIFICABO · ECCLESIAM · MEAM ·', w / 2, h * 0.54, w * 0.98); }, { repeat: true });
      M.text = M.text || new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.35, metalness: 0.35 });
      const w = xs[1] - xs[0], g = new THREE.PlaneGeometry(w, eh * 0.3), uv = g.attributes.uv; for (let q = 0; q < uv.count; q++) uv.setX(q, (uv.getX(q) * w) / 15);
      Kh.P(M.text, g, (xs[0] + xs[1]) / 2, ey + eh * 0.445, -0.15, 0, Math.PI, 0, { uv: 'keep' });
    }
    // Pilastri delle linee
    for (let i = 1; i < n; i++) { pillar(s * (H + T / 2), zi(i), 0, i); if (aisles[1]) pillar(s * (aisles[0][1] + TL / 2), zi(i), 1, i); }
    // Mezzi pilastri contro la facciata e contro il transetto
    for (const [z, e] of [[Z0, -1], [Zn, 1]]) for (let l = 0; l < aisles.length; l++) {
      const w = l ? TL : T, c = l ? aisles[0][1] + TL / 2 : H + T / 2, d = pr;
      LO.box(M.stone, s * c - w / 2, s * c + w / 2, 0, spring[l], Math.min(z, z + e * d), Math.max(z, z + e * d)); LO.box(M.rib, s * c - w / 2 - 0.05, s * c + w / 2 + 0.05, spring[l] - 0.25, spring[l], Math.min(z, z + e * (d + 0.06)), Math.max(z, z + e * (d + 0.06)));
      if (e < 0) solid(s * c - w / 2, s * c + w / 2, 0, 5, z - d, z);
    }
    if (flat) for (let i = 1; i < n; i++) Kh.box(M.rib, -s * zi(i) - 0.2, -s * zi(i) + 0.2, spring[0], 8.05, -0.1, 0);

    /* Navatelle: archi interni, volte, muri perimetrali */
    aisles.forEach(([x0, x1], k) => {
      const c = (s * (x0 + x1)) / 2, w = x1 - x0;
      if (k) {
        const Ka = K0(SH, s * (x0 - TL), 0, (s * Math.PI) / 2), Kb = K0(HI, s * (x0 - TL), 0, (s * Math.PI) / 2), w1 = b - 2 * pr * 0.88, r1 = arise(w1, k);
        const list = bays.map((cx) => ({ cx, w: w1, spring: spring[k], rise: r1, kind: arch }));
        arcade(Ka, M.wall, xs[0], xs[1], atop[k - 1], 0, TL, list);
        for (const q of list) for (const [z0, z1] of [[-0.07, 0.02], [TL - 0.02, TL + 0.07]]) rib(Kb, M.rib, q.cx, q.spring, q.w + 0.44, q.rise + 0.22, arch, z0, z1, 0.22);
      }
      for (let i = 0; i < n; i++) HI.groin(M.vault, M.rib, c, Z0 - (i + 0.5) * b, as[k], w, b, ar[k], { kind: arch, n: half ? 7 : 11, t: 0.11, boss: L.gold ? M.gold : M.rib });
      for (let i = 0; i <= n; i++) { const z = zi(i); rib(HI, M.rib, c, as[k], w, ar[k], arch, z - (i ? 0.2 : 0.4), z + (i === n ? 0 : 0.2), 0.2); }
    });
    const Ke = K0(SH, s * X, 0, (s * Math.PI) / 2), Kf = K0(HI, s * X, 0, (s * Math.PI) / 2), Kl = K0(LO, s * X, 0, (s * Math.PI) / 2), last = as.length - 1;
    const sideAt = (cx) => Math.round((Z0 + s * cx) / b - 0.5), wn = bays.filter(() => L.win).map((cx) => ({ cx, kind: arch, ...L.win }));
    wallH(Ke, M.wall, xs[0] - (s > 0 ? 0.9 : 0), xs[1] + (s < 0 ? 0.9 : 0), 0, atop[last], 0, 0.9, wn);
    wn.forEach((o) => glaze(Kf, o, 0.45));
    for (let i = 0; i <= n; i++) {
      const cx = -s * zi(i);
      if (L.support === 'pilastro') giant(Kl, M, cx + (i === 0 ? s * -0.35 : i === n ? s * 0.35 : 0), 0, as[last], 0, { w: 0.62, d: 0.16, shaft: M.stone, cap: capOf });
      else for (const q of [-0.2, 0, 0.2]) { Kl.P(M.stone, new THREE.CylinderGeometry(q ? 0.1 : 0.16, q ? 0.1 : 0.16, as[last], 10), cx + q, as[last] / 2, q ? -0.02 : -0.12); Kl.box(M.rib, cx - 0.36, cx + 0.36, as[last] - 0.28, as[last], -0.3, 0); }
      if (i < n) rib(Kf, M.rib, cx + (s * b) / 2, as[last], b, ar[last], arch, -0.1, 0.02, 0.14);
    }
    Kl.box(M.stone, xs[0], xs[1], 0, 0.55, -0.12, 0); Kl.box(M.rib, xs[0], xs[1], 0.55, 0.63, -0.16, 0);
    if (L.dado) { Kl.box(M[L.dado], xs[0], xs[1], 0.63, 3.0, -0.05, 0); Kl.band(M.white, xs[0], xs[1], -0.05, 0, 3.0, [[0.03, 0.1], [0.07, 0.07]]); }
    solid(s > 0 ? X : -X - 0.9, s > 0 ? X + 0.9 : -X, 0, 9, Zn - 0.5, Z0 + 0.9, 0, true);

    /* Arredi lungo le navatelle */
    if (L.side.length) bays.forEach((cx) => {
      const i = sideAt(cx), what = i === 0 && L.side.length > 2 ? 'ingresso' : L.side[(i + (s > 0 ? 1 : 0)) % L.side.length], z = -s * cx, Kz = Kl.at(cx, 0, 0, 0);
      if (what === 'altare') { sideAltar(Kz, M, { w: L.altarW, h: L.altarH, art: (i * 2 + (s > 0 ? 1 : 0)) % 8, twist: style === 'barocca' && i % 2 === 0, round: i % 2 === 1, col: [M.red, M.green, M.yellow][(i + (s > 0 ? 1 : 0)) % 3], plain: style === 'neoclassica' }); block(s, X, z, L.altarW + 0.6, 1.75, 4); }
      else if (what === 'confessionale') { confessional(Kz, M); block(s, X, z, 2.8, 1.25, 3); I.confess = I.confess || { x: s * (X - 2.0), z }; }
      else if (what === 'tomba') { wallTomb(Kz, M, i + (s > 0 ? 1 : 0)); block(s, X, z, 2.6, 0.9, 2.4); }
      else if (what === 'statua') { Kz.box(M.white, -0.55, 0.55, 0, 1.15, -1.05, 0); Kz.box(M.red, -0.4, 0.4, 0.25, 0.9, -1.07, -1.0); Kz.box(M.white, -0.62, 0.62, 1.15, 1.27, -1.12, 0); putStatue(Kz, M.statue, i * 3 + (s > 0 ? 2 : 0), 0, 1.27, -0.55, 1.75); block(s, X, z, 1.3, 1.15, 3); }
      else if (what === 'stemmi') for (let q = 0; q < 5; q++) { const g = new THREE.CircleGeometry(0.34, 6); g.rotateZ(Math.PI / 6); const px = (q - 2) * 0.62, py = 1.9 + (q % 2) * 0.55; Kz.P([M.red, M.green, M.dark, M.yellow, M.bronze][q], g, px, py, -0.05, 0, Math.PI, 0); Kz.P(M.gold, new THREE.TorusGeometry(0.35, 0.035, 6, 6), px, py, -0.05, 0, 0, Math.PI / 6); }
      else if (what === 'icona') { Kz.box(M.wood, -0.6, 0.6, 0, 1.0, -0.8, -0.2); Kz.box(M.gold, -0.75, 0.75, 1.0, 1.08, -0.9, -0.15); picture(Kz, M.icon, i * 2 + (s > 0 ? 1 : 0), 0, 1.15, 1.25, 1.75, 'round', -0.3); Kz.surround(M.gold, 0, 1.15, 1.25, 1.75, 'round', 0.12, -0.25, 0.12, 0.1); for (const e of [-1, 1]) candlestick(Kz, M, e * 0.95, 0, -0.7, 1.1); block(s, X, z, 1.8, 1.0, 3); }
    });
  }

  // Volta della navata centrale
  for (let i = 0; i < n; i++) {
    const z = Z0 - (i + 0.5) * b;
    if (L.nave === 'crociera') HI.groin(M.vault, M.rib, 0, z, ys, 2 * H, b, rise, { kind: arch, n: half ? 9 : 14, t: 0.17, boss: M.gold });
    else if (L.nave === 'lunette') {
      lunettes(HI, M.vault, ys, 2 * H, rise, z, b, L.cl.lw, L.cl.lr);
      for (const s of sx2) rib(HI.at(s * H, 0, 0, (s * Math.PI) / 2), L.gold ? M.white : M.rib, -s * z, ys, L.cl.lw + 0.3, L.cl.lr + 0.15, 'round', -0.12, 0.02, 0.17);
      if (L.fresco) {
        const g = vaultPanel(ys, 2 * H, rise, z - b * 0.33, z + b * 0.33, 0.34, 0.66, 0.05); // affresco in cornice dorata
        const c2 = [4, 0, 1, 6, 5][i % 5], uv = g.attributes.uv; for (let q = 0; q < uv.count; q++) uv.setXY(q, ((c2 % 4) + 0.02 + uv.getX(q) * 0.96) / 4, 1 - (Math.floor(c2 / 4) + 0.98 - uv.getY(q) * 0.96) / 2);
        HI.P(M.paint, g, 0, 0, 0, 0, 0, 0, { uv: 'keep' });
        for (const e of [-1, 1]) HI.P(M.gold, new THREE.CylinderGeometry(0.09, 0.09, b * 0.68, 8), e * -Math.cos(Math.PI * 0.34) * (H - 0.08), ys + Math.sin(Math.PI * 0.34) * (rise - 0.08), z, Math.PI / 2); for (const e of [-1, 1]) HI.P(M.gold, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, k) => { const t = Math.PI * (0.34 + 0.04 * k); return new THREE.Vector3(-Math.cos(t) * (H - 0.08), ys + Math.sin(t) * (rise - 0.08), z + e * b * 0.335); })), 14, 0.09, 8));
      }
    }
  }
  if (L.nave === 'cassettoni') HI.barrel(M.vault, L.gold ? M.gold : M.rib, 0, ys, 2 * H, rise, Zn, Z0, { coffers: [half ? 7 : 11, half ? 1.9 : 1.35] });
  if (!flat && L.nave !== 'cassettoni') for (let i = 0; i <= n; i++) rib(HI, L.gold ? M.white : M.rib, 0, ys, 2 * H, rise, arch, zi(i) - (i ? 0.28 : 0.5), zi(i) + (i === n ? 0 : 0.28), 0.26);
  if (L.gold && L.nave === 'lunette') for (let i = 1; i < n; i++) rib(HI, M.gold, 0, ys, 2 * H - 0.5, rise - 0.25, 'round', zi(i) - 0.14, zi(i) + 0.14, 0.03);
  /** Soffitto di legno a cassettoni dorati con riquadri dipinti. */
  function woodCeiling(x0, x1, z0, z1, y) {
    HI.P(M.woodDark, new THREE.PlaneGeometry(x1 - x0, z1 - z0), (x0 + x1) / 2, y, (z0 + z1) / 2, Math.PI / 2);
    const nx = Math.max(1, Math.round((x1 - x0) / 2.1)), nz = Math.max(1, Math.round((z1 - z0) / 2.1)), dx = (x1 - x0) / nx, dz = (z1 - z0) / nz;
    for (let i = 0; i <= nx; i++) { HI.box(M.wood, x0 + i * dx - 0.13, x0 + i * dx + 0.13, y - 0.32, y, z0, z1); HI.box(M.gold, x0 + i * dx - 0.05, x0 + i * dx + 0.05, y - 0.345, y - 0.3, z0, z1); }
    for (let j = 0; j <= nz; j++) { HI.box(M.wood, x0, x1, y - 0.32, y, z0 + j * dz - 0.13, z0 + j * dz + 0.13); HI.box(M.gold, x0, x1, y - 0.345, y - 0.3, z0 + j * dz - 0.05, z0 + j * dz + 0.05); }
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const cx = x0 + (i + 0.5) * dx, cz = z0 + (j + 0.5) * dz, mid = i === (nx - 1) / 2 || nx < 3;
      if ((i + j) % 2 === 0 || mid) { const g = new THREE.PlaneGeometry(dx - 0.42, dz - 0.42); g.rotateX(Math.PI / 2); const p = g.attributes.position, uv = g.attributes.uv, c = (i * 3 + j) % 8; for (let q = 0; q < uv.count; q++) uv.setXY(q, ((c % 4) + 0.03 + 0.94 * (p.getX(q) / (dx - 0.42) + 0.5)) / 4, 1 - (Math.floor(c / 4) + 0.03 + 0.94 * (p.getZ(q) / (dz - 0.42) + 0.5)) / 2); HI.P(M.paint, g, cx, y - 0.02, cz, 0, 0, 0, { uv: 'keep' }); } else { HI.P(M.gold, new THREE.IcosahedronGeometry(0.2, 1), cx, y - 0.04, cz, 0, 0, 0, { sy: 0.5 }); for (let q = 0; q < 8; q++) { const l = new THREE.SphereGeometry(1, 6, 4); l.scale(0.09, 0.03, 0.26); HI.P(M.gold, l, cx + Math.sin((q / 8) * TAU) * 0.38, y - 0.03, cz + Math.cos((q / 8) * TAU) * 0.38, 0, (q / 8) * TAU, 0); } }
    }
  }
  if (flat) { woodCeiling(-H, H, Zn, Z0, ys); woodCeiling(-H, H, Cz - H, Cz + H, ys); for (const s of sx2) woodCeiling(Math.min(s * P, s * Xt), Math.max(s * P, s * Xt), Cz - H, Cz + H, ys); woodCeiling(-H, H, Za, Zc, ys); }

  /* ---------- Facciata (controfacciata) con il portale e il rosone ---------- */
  {
    const K = K0(SH, 0, Z0, 0), Kh = K0(HI, 0, Z0, 0), Kl = K0(LO, 0, Z0, 0), rr = L.rose ? Math.min(H * 0.62, 3.1) : 0, ry = L.rose ? Math.min(ys + rise * 0.18, ys + rise - rr - 1.3) : 0, dw = 3.0, dh = Math.min(5.6, spring[0] + 1);
    const holes = [{ cx: 0, y: 0, w: dw, h: dh, kind: arch }];
    if (rr) holes.push({ cx: 0, y: ry - rr, w: rr * 2, h: rr * 2, kind: 'circle' }); else holes.push({ cx: 0, y: Math.max(dh + 1.6, ys * 0.62), w: Math.min(3.4, H * 0.7), h: ys * 0.3, kind: arch });
    // Il muro parte appena sotto il pavimento: il portale può toccare il bordo
    const wall = new THREE.Shape([v2(-P, 0), v2(-dw / 2, 0)]), op = opening(0, 0, dw, dh, arch, THREE.Shape).getPoints(16).filter((p) => p.y > 1e-3).sort((p, q) => p.x - q.x || (p.x < 0 ? p.y - q.y : q.y - p.y));
    op.forEach((p) => wall.lineTo(p.x, p.y)); [[dw / 2, 0], [P, 0], [P, top], [-P, top]].forEach(([p, q]) => wall.lineTo(p, q));
    wall.holes.push(holeOf(holes[1]));
    K.P(M.wall, new THREE.ExtrudeGeometry(wall, { depth: 1.1, bevelEnabled: false, curveSegments: 24 }));
    for (const s of sx2) aisles.forEach(([x0, x1], k) => wallH(K, M.wall, Math.min(s * (k ? x0 - TL : x0), s * x1), Math.max(s * (k ? x0 - TL : x0), s * x1), 0, atop[k], 0, 0.9));
    // Portale di bronzo o legno a formelle
    const DM = L.gold || L.statues ? M.bronze : M.wood; Kl.box(DM, -dw / 2, dw / 2, 0, dh, 0.42, 0.52);
    for (const e of [-1, 1]) for (let j = 0; j < 5; j++) { Kl.P(DM, softBox(dw / 2 - 0.34, 0.72, 0.09, 0.03, 2), e * dw * 0.25, 0.62 + j * 0.86, 0.41); Kl.P(L.gold || L.statues ? M.gold : M.woodDark, softBox(dw / 2 - 0.62, 0.44, 0.04, 0.02, 2), e * dw * 0.25, 0.62 + j * 0.86, 0.355); }
    Kl.box(M.black, -0.012, 0.012, 0, dh, 0.35, 0.43); for (const e of [-1, 1]) Kl.P(M.gold, new THREE.TorusGeometry(0.09, 0.016, 6, 16), e * 0.2, 1.15, 0.34);
    Kl.surround(M.stone, 0, 0, dw, dh, arch, 0.35, 0, 0.16, 0); Kl.surround(L.gold ? M.gold : M.rib, 0, 0, dw, dh, arch, 0.09, -0.12, 0.08, 0);
    // Bussola di legno ai lati e targa con il nome
    for (const s of sx2) { Kl.box(M.wood, s * 2.35 - 0.05, s * 2.35 + 0.05, 0, 2.6, -1.4, 0); Kl.box(M.woodDark, s * 2.35 - 0.09, s * 2.35 + 0.09, 2.6, 2.75, -1.45, 0); }
    solid(-X - 0.9, X + 0.9, 0, 9, Z0, Z0 + 1.1, 0, true); solid(-2.42, -2.28, 0, 2.7, Z0 - 1.4, Z0); solid(2.28, 2.42, 0, 2.7, Z0 - 1.4, Z0);
    if (rr) {
      const g = new THREE.CircleGeometry(rr, 72); Kh.P(M.rose, g, 0, ry, 0.55, 0, Math.PI, 0, { uv: 'keep' });
      wins.push({ x: 0, y: ry - rr, z: Z0 + 0.55, ux: 1, uz: 0, nx: 0, nz: -1, w: rr * 2, h: rr * 2, c: 0, kind: 'rose', glass: true });
      for (const [q, t] of [[1.02, 0.17], [0.8, 0.06], [0.27, 0.08]]) Kh.P(M.rib, new THREE.TorusGeometry(rr * q, t, 8, 64), 0, ry, 0.45);
      for (let i = 0; i < 12; i++) { const a = ((i + 0.5) / 12) * TAU, c = Math.cos(a), q = Math.sin(a); Kh.P(M.rib, new THREE.BoxGeometry(rr * 0.55, 0.075, 0.16), c * rr * 0.54, ry + q * rr * 0.54, 0.47, 0, 0, a); Kh.P(M.rib, new THREE.TorusGeometry(rr * 0.165, 0.045, 6, 18, Math.PI), Math.cos((i / 12) * TAU) * rr * 0.655, ry + Math.sin((i / 12) * TAU) * rr * 0.655, 0.47, 0, 0, (i / 12) * TAU - Math.PI / 2); }
      for (let i = 0; i < 24; i++) { const a = ((i + 0.5) / 24) * TAU; Kh.P(M.rib, new THREE.TorusGeometry(rr * 0.095, 0.035, 6, 14), Math.cos(a) * rr * 0.905, ry + Math.sin(a) * rr * 0.905, 0.47); }
      Kh.P(M.rib, new THREE.TorusGeometry(rr + 0.42, 0.13, 8, 64), 0, ry, -0.02);
    } else glaze(Kh, holes[1], 0.5);
    if (eh) entablature(Kh, M, -H, H, ey, eh, 0, { gold: L.gold });
  }

  /* ---------- Transetto ---------- */
  const armV = (B, s) => { // volta di un braccio
    const x0 = Math.min(s * P, s * Xt), x1 = Math.max(s * P, s * Xt);
    if (flat) return;
    if (L.nave === 'crociera') B.groin(M.vault, M.rib, (x0 + x1) / 2, Cz, ys, x1 - x0, 2 * H, rise, { kind: arch, n: half ? 9 : 14, t: 0.17, boss: M.gold });
    else B.at(0, 0, Cz, Math.PI / 2).barrel(M.vault, L.gold ? M.gold : M.rib, 0, ys, 2 * H, rise, x0, x1, { coffers: L.nave === 'cassettoni' ? [half ? 7 : 11, half ? 1.9 : 1.35] : null, ribs: L.nave === 'cassettoni' ? [] : [s * (P + 0.3), s * (Xt - 0.3)] });
  };
  const wtop = flat || L.nave === 'cassettoni' ? ys + 0.1 : top, ewin = { cx: 0, w: Math.min(3.2, H * 0.62), y: Math.max(ys * 0.46, 6.2) };
  ewin.h = Math.min(ewin.w * 3, (flat ? ys - 0.7 : ys + rise * 0.72) - ewin.y); ewin.kind = arch;
  for (const s of sx2) {
    // Muro verso le navatelle (archi) e muro verso l'altare
    const W = K0(SH, 0, Cz + H, 0), Wh = K0(HI, 0, Cz + H, 0), Wl = K0(LO, 0, Cz + H, 0), x0 = Math.min(s * P, s * Xt), x1 = Math.max(s * P, s * Xt);
    const list = aisles.map(([p, q], k) => ({ cx: (s * (p + q)) / 2, w: q - p - 0.5, spring: as[k] - 0.05, rise: ar[k] - 0.2, kind: arch, k })).sort((p, q) => p.cx - q.cx);
    arcade(W, M.wall, x0, x1, wtop, 0, T, list);
    list.forEach((q) => { rib(Wh, L.gold ? M.white : M.rib, q.cx, q.spring, q.w + 0.5, q.rise + 0.25, arch, -0.09, 0.02, 0.25); for (const e of [-1, 1]) Wl.box(M.stone, q.cx + e * (q.w / 2 + 0.125) - 0.125, q.cx + e * (q.w / 2 + 0.125) + 0.125, 0, q.spring, 0, T); });
    if (trans > 0.05) { Wl.box(M.wall, Math.min(s * (X - 0.02), s * Xt), Math.max(s * (X - 0.02), s * Xt), 0, as[as.length - 1], 0, T); solid(Math.min(s * X, s * Xt), Math.max(s * X, s * Xt), 0, 9, Cz + H, Zn, 0, true); }
    for (let k = 1; k < aisles.length; k++) { const c = s * (aisles[k][0] - TL / 2); Wl.box(M.stone, c - TL / 2, c + TL / 2, 0, Math.min(as[k - 1], as[k]), 0, T); solid(c - TL / 2 - 0.2, c + TL / 2 + 0.2, 0, 5, Cz + H, Zn, 0, true); }
    const E = K0(SH, 0, Cz - H, Math.PI), Eh = K0(HI, 0, Cz - H, Math.PI), El = K0(LO, 0, Cz - H, Math.PI), ex = Math.min(-s * P, -s * Xt), ew = Xt - P, ec = ex + ew / 2, ehole = ew > 4 ? [{ ...ewin, cx: ec, w: Math.min(ewin.w, ew * 0.4), h: Math.min(ewin.h, ew * 1.4) }] : [];
    wallH(E, M.wall, ex, ex + ew, 0, wtop, 0, T, ehole); ehole.forEach((o) => glaze(Eh, o, T * 0.5));
    solid(x0, x1, 0, 9, Cz - H - T, Cz - H, 0, true);
    // Testata del braccio
    const F = K0(SH, s * Xt, 0, (s * Math.PI) / 2), Fh = K0(HI, s * Xt, 0, (s * Math.PI) / 2), Fl = K0(LO, s * Xt, 0, (s * Math.PI) / 2), fc = -s * Cz, org = s < 0 && L.organ;
    const fhole = org ? (L.rose && ys + rise > 17 ? [{ cx: fc, y: ys + rise * 0.1, w: 2.6, h: 2.6, kind: 'circle' }] : []) : [{ ...ewin, cx: fc }];
    wallH(F, M.wall, fc - H, fc + H, 0, flat ? wtop : top, 0, 1.0, fhole); fhole.forEach((o) => glaze(Fh, o, 0.5));
    solid(s > 0 ? Xt : -Xt - 1, s > 0 ? Xt + 1 : -Xt, 0, 9, Cz - H - 0.5, Cz + H + 0.5, 0, true);
    armV(HI, s);
    if (!flat && L.nave === 'crociera') rib(HI.at(0, 0, Cz, Math.PI / 2), M.rib, 0, ys, 2 * H, rise, arch, s > 0 ? Xt - 0.3 : -Xt, s > 0 ? Xt : -Xt + 0.3, 0.2);
    if (eh) { entablature(Fh, M, fc - H, fc + H, ey, eh, 0, { gold: L.gold }); entablature(Wh, M, x0, x1, ey, eh, 0, { gold: L.gold }); entablature(Eh, M, ex, ex + ew, ey, eh, 0, { gold: L.gold }); }
    for (const [K, p, q] of [[Fl, fc - H, fc + H], [El, ex, ex + ew]]) { K.box(M.stone, p, q, 0, 0.55, -0.1, 0); if (L.dado) { K.box(M[L.dado], p, q, 0.55, 3.0, -0.05, 0); K.band(M.white, p, q, -0.05, 0, 3.0, [[0.03, 0.1], [0.07, 0.07]]); } }
    armFurniture(s, El, ec, ew, Fl, fc);
  }

  /** Cappelle del transetto: a destra la Madonna con le candele, a sinistra l'organo; Crocifisso sul lato dell'altare. */
  function armFurniture(s, El, ec, ew, Fl, fc) {
    if (L.altar === 'mihrab') return;
    const aw2 = Math.min(3.6, 2 * H - 2.4), ez = Cz - H;
    if (s > 0) {
      const K = Fl.at(fc, 0, 0, 0), ah = Math.min(5.6, ewin.y - 2.0);
      if (L.altar === 'iconostasi') { picture(K, M.icon, 1, 0, 1.3, 1.9, 2.7, 'round', -0.3); K.surround(M.gold, 0, 1.3, 1.9, 2.7, 'round', 0.18, -0.25, 0.16, 0.15); K.box(M.white, -1.3, 1.3, 0, 1.2, -0.7, 0); K.box(M.green, -1.1, 1.1, 0.25, 0.95, -0.72, -0.6); solid(Xt - 0.9, Xt, 0, 4, Cz - 1.5, Cz + 1.5); }
      else { sideAltar(K, M, { w: aw2, h: ah, stat: 99, col: M.green, round: true, twist: L.gold }); block(1, Xt, Cz, aw2 + 0.6, 1.75, 4); }
      if (L.altar !== 'iconostasi') { const m = makeMadonna(1.75); m.position.set(Xt - 0.38, 1.56, Cz); m.rotation.y = -Math.PI / 2; group.add(m); I.glow = m.userData.glowMat; }
      // Candele votive ai lati della cappella
      const rx = Xt - 1.1, rz = Cz + Math.min(H - 1.0, aw2 / 2 + 1.3), K2 = LO.at(rx, 0, rz, Math.PI / 2);
      rackFrame(K2, M); I.rack = new VotiveRack(group, M, rx, 0, rz, -Math.PI / 2, { lit: 15, seed: 5 }); solid(rx - 0.4, rx + 0.4, 0, 1.2, rz - 0.85, rz + 0.85);
      I.interact(rx - 0.95, rz, 'accendere una candela votiva', 'candle', {}, 1.25);
      I.interact(Xt - 2.75, Cz - 0.4, 'pregare davanti alla Madonna', 'statue', { kind: 'madonna', x: Xt - 2.7, z: Cz - 0.3, facing: Math.PI / 2 }, 1.15);
      I.lightCandle = () => I.rack.light(); I.rackAt = [rx, 1.25, rz];
      if (ew > 3) { const q = Math.min(2.8, ew - 1); sideAltar(El.at(ec, 0, 0, 0), M, { w: q, h: Math.min(4.4, L.altarH + 0.6), art: 3, col: M.yellow }); solid(P + ew / 2 - q / 2 - 0.3, P + ew / 2 + q / 2 + 0.3, 0, 4, ez, ez + 1.75); }
    } else {
      // Crocifisso
      const cx = -(P + ew / 2), h = 2.6;
      El.box(M.velvet, ec - 1.0, ec + 1.0, 0.9, 4.3, -0.03, 0); El.surround(M.gold, ec, 0.9, 2.0, 3.4, 'flat', 0.1, 0, 0.07, 0.1); El.box(M.white, ec - 0.95, ec + 0.95, 0, 0.85, -0.55, 0); El.box(M.red, ec - 0.75, ec + 0.75, 0.18, 0.68, -0.57, -0.5); El.box(M.white, ec - 1.02, ec + 1.02, 0.85, 0.95, -0.62, 0);
      for (const e of [-1, 1]) candlestick(El, M, ec + e * 0.72, 0.95, -0.32, 0.5);
      const c = makeCrucifix(h); c.position.set(cx, 1.25, ez + 0.2); group.add(c); solid(cx - 1.05, cx + 1.05, 0, 3, ez, ez + 0.65);
      I.interact(cx, ez + 1.6, 'pregare davanti al Crocifisso', 'statue', { kind: 'crucifix', x: cx, z: ez + 1.55, facing: Math.PI }, 1.1);
      if (L.organ) {
        const w = Math.min(8.4, 2 * H - 1.3), oh = Math.min(L.rose && ys + rise > 17 ? ys + 0.2 : ys + rise * 0.5, w * 1.75, ys + rise * 0.55);
        const K = Fl.at(fc, 0, 0, 0);
        const o = organCase(K, M, { w, h: oh, style: L.organ, seed: 3 + style.length, half });
        I.organ = new OrganConsole(group, M, { x: -Xt + o.consoleZ, y: 0, z: Cz, ry: -Math.PI / 2, style: L.organ });
        solid(-Xt, -Xt + o.depth, 0, 6, Cz - w / 2, Cz + w / 2); solid(-Xt + o.depth, -Xt + o.consoleZ + 0.2, 0, 1.4, Cz - 0.95, Cz + 0.95);
        I.interact(-Xt + o.consoleZ + 1.5, Cz, 'suonare l\'organo a canne', 'organ', {}, 1.5);
      }
    }
  }

  /* ---------- Crociera: pilastri, archi, cupola o volta ---------- */
  for (const s of sx2) for (const e of [1, -1]) {
    const cx = s * (H + T / 2), cz = Cz + e * (H + T / 2);
    if (L.support === 'fascio') LO.pier(M.stone, cx, 0, cz, { r: Math.max(T * 0.84, L.r * 1.12), h: ys, n: 12, cap: M.rib, rings: 2 });
    else if (L.support === 'ottagono') { const g = new THREE.CylinderGeometry(T * 0.78, T * 0.78, ys, 8); g.rotateY(Math.PI / 8); LO.P(M.wall, g, cx, ys / 2, cz); const q = new THREE.CylinderGeometry(T * 0.9, T * 0.9, 0.35, 8); q.rotateY(Math.PI / 8); LO.P(M.stone, q, cx, 0.17, cz); const c = new THREE.CylinderGeometry(T * 0.9, T * 0.9, 0.3, 8); c.rotateY(Math.PI / 8); HI.P(M.stone, c, cx, ys - 0.15, cz); }
    else {
      LO.box(M.stone, cx - T / 2, cx + T / 2, 0, flat ? ys : ys, cz - T / 2, cz + T / 2); LO.box(M.white, cx - T / 2 - 0.06, cx + T / 2 + 0.06, 0, 0.6, cz - T / 2 - 0.06, cz + T / 2 + 0.06);
      if (L.support === 'pilastro') {
        const yt = eh ? ey : ys, w = Math.min(1.1, T * 0.62), KA = LO.at(cx, 0, cz - (e * T) / 2, e > 0 ? 0 : Math.PI), KB = LO.at(cx - (s * T) / 2, 0, cz, (s * Math.PI) / 2);
        for (const k of [KA, KB]) giant(k, M, 0, 0, yt, 0, { w, d: 0.22, shaft: shaftOf, cap: capOf });
        if (eh) for (const [B, a] of [[HI.at(cx, 0, cz - (e * T) / 2, e > 0 ? 0 : Math.PI), T / 2], [HI.at(cx - (s * T) / 2, 0, cz, (s * Math.PI) / 2), T / 2]]) entablature(B, M, -a, a, ey, eh, 0, { gold: L.gold });
      }
    }
    solid(cx - T / 2 - 0.1, cx + T / 2 + 0.1, 0, 7, cz - T / 2 - 0.1, cz + T / 2 + 0.1, 0, true);
  }
  const RB = L.gold ? M.white : M.rib;
  if (flat) {
    const a = [{ cx: 0, w: 2 * H - 0.5, spring: ys - H - 0.75, rise: H - 0.25, kind: 'round' }];
    for (const z of [Cz + H, Cz - H - T]) { arcade(SH.at(0, 0, z, 0), M.wall, -H, H, ys + 0.1, 0, T, a); for (const q of [-0.08, T - 0.02]) rib(HI.at(0, 0, z, 0), M.rib, 0, a[0].spring, a[0].w + 0.6, a[0].rise + 0.3, 'round', q, q + 0.1, 0.3); }
    for (const s of sx2) { const Kc = s > 0 ? SH.at(H, 0, Cz, Math.PI / 2) : SH.at(-H, 0, Cz, -Math.PI / 2), Kd = s > 0 ? HI.at(H, 0, Cz, Math.PI / 2) : HI.at(-H, 0, Cz, -Math.PI / 2); arcade(Kc, M.wall, -H, H, ys + 0.1, 0, T, a); rib(Kd, M.rib, 0, a[0].spring, a[0].w + 0.6, a[0].rise + 0.3, 'round', -0.08, 0.02, 0.3); }
  } else {
    for (const [z0, z1] of [[Cz + H, Zn], [Zc, Cz - H]]) { rib(HI, RB, 0, ys, 2 * H + 0.02, rise + 0.01, arch, z0, z1, 0.3); if (L.gold) rib(HI, M.gold, 0, ys, 2 * H - 0.58, rise - 0.29, arch, (z0 + z1) / 2 - T * 0.28, (z0 + z1) / 2 + T * 0.28, 0.03); }
    const Kx = HI.at(0, 0, Cz, Math.PI / 2); for (const [x0, x1] of [[H, P], [-P, -H]]) { rib(Kx, RB, 0, ys, 2 * H + 0.02, rise + 0.01, arch, x0, x1, 0.3); if (L.gold) rib(Kx, M.gold, 0, ys, 2 * H - 0.58, rise - 0.29, arch, (x0 + x1) / 2 - T * 0.28, (x0 + x1) / 2 + T * 0.28, 0.03); }
    // Conci rossi e bianchi delle grandi arcate ottomane
    if (L.ablaq) for (let k = 0; k < 11; k++) { const a = 1 + k * 4, seg = 46; for (const [z0, z1] of [[Cz + H, Zn], [Zc, Cz - H]]) rib(HI, M.red, 0, ys, 2 * H + 0.02, rise + 0.01, arch, z0 - 0.02, z1 + 0.02, 0.32, seg, a, a + 2); for (const [x0, x1] of [[H, P], [-P, -H]]) rib(Kx, M.red, 0, ys, 2 * H + 0.02, rise + 0.01, arch, x0 - 0.02, x1 + 0.02, 0.32, seg, a, a + 2); }
    if (!L.dome) { HI.groin(M.vault, M.rib, 0, Cz, ys, 2 * H, 2 * H, rise, { kind: arch, n: half ? 10 : 16, t: 0.2, boss: M.gold }); HI.P(M.gold, new THREE.TorusGeometry(1.0, 0.09, 8, 40), 0, ys + rise - 0.3, Cz, Math.PI / 2); for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU, l = i % 2 ? 0.7 : 1.1; HI.P(M.gold, new THREE.ConeGeometry(0.045, l, 4), Math.sin(a) * (1.05 + l / 2), ys + rise - 0.42, Cz + Math.cos(a) * (1.05 + l / 2), Math.PI / 2, 0, -a); } } else dome();
  }

  /** Tondo verde della moschea con una stella intrecciata d'oro (nessuna figura e nessuna scritta). */
  function rosette() {
    if (M.rosette) return M.rosette;
    const t = artTexture('tondo-moschea', 512, 512, (g, w) => {
      const c = w / 2; g.fillStyle = '#12382e'; g.fillRect(0, 0, w, w); g.translate(c, c);
      for (const [r, l] of [[0.95, 9], [0.88, 4], [0.36, 5]]) { g.strokeStyle = '#dcb44e'; g.lineWidth = l; g.beginPath(); g.arc(0, 0, c * r, 0, TAU); g.stroke(); }
      for (const [r, l, col] of [[0.84, 11, '#8a6420'], [0.84, 6, '#e8c462']]) for (let k = 0; k < 4; k++) { g.save(); g.rotate((k * Math.PI) / 8); g.strokeStyle = col; g.lineWidth = l; g.strokeRect(-c * r * 0.68, -c * r * 0.68, c * r * 1.36, c * r * 1.36); g.restore(); }
      for (let k = 0; k < 16; k++) { g.save(); g.rotate((k * TAU) / 16); g.fillStyle = k % 2 ? '#e8c462' : '#f4ead0'; g.beginPath(); g.moveTo(0, -c * 0.3); g.quadraticCurveTo(c * 0.055, -c * 0.17, 0, 0); g.quadraticCurveTo(-c * 0.055, -c * 0.17, 0, -c * 0.3); g.fill(); g.restore(); }
      g.fillStyle = '#e8c462'; g.beginPath(); g.arc(0, 0, c * 0.06, 0, TAU); g.fill(); g.setTransform(1, 0, 0, 1, 0, 0);
    });
    return (M.rosette = new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.4, metalness: 0.2, clearcoat: 0.4 }));
  }

  function dome() {
    const { art, drum, k = 1, n: nw = 12, win = arch, ribs = 0, top: pant = false } = L.dome, y1 = ys + H, Rs = H * Math.SQRT2;
    // Pennacchi (sfera che passa per i quattro archi) con un tondo dipinto
    for (let q = 0; q < 4; q++) {
      const rows = [];
      for (let j = 0; j <= 9; j++) rows.push(Array.from({ length: 21 }, (_, i) => { const a = (q * Math.PI) / 2 + (i / 20) * (Math.PI / 2), c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), r1 = H / Math.max(c, s), r = H + (r1 - H) * (j / 9), u = Math.min(c, s) / Math.max(c, s), e = (j / 9) * (j / 9) * (prof(arch, u) - Math.sqrt(Math.max(0, 1 - u * u))); return [Math.sin(a) * r, ys + (Math.sqrt(Math.max(0, Rs * Rs - r * r)) / H + e) * rise - 0.02, Cz + Math.cos(a) * r]; })); // e: il bordo segue l'arco anche quando è acuto
      HI.P(M.vault, toward(sheet(rows), 0, ys, Cz));
      const a = Math.PI / 4 + (q * Math.PI) / 2, dir = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), rr = H * 1.19, yy = ys + Math.sqrt(Math.max(0, Rs * Rs - rr * rr)), nrm = new THREE.Vector3(-dir.x * rr, -(yy - ys), -dir.z * rr).normalize(), r0 = H * 0.17;
      const disc = new THREE.CircleGeometry(r0, 32), ring = new THREE.TorusGeometry(r0 + 0.06, 0.09, 8, 36), mat = L.tiles ? rosette() : L.icons ? M.icon : M.paint, qt = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(nrm, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)));
      const [cn, rn] = mat.userData.cells || [1, 1], c2 = L.icons ? 2 + q : [3, 4, 7, 0][q], uv = disc.attributes.uv; if (!L.tiles) for (let i = 0; i < uv.count; i++) uv.setXY(i, ((c2 % cn) + 0.12 + uv.getX(i) * 0.76) / cn, 1 - (Math.floor(c2 / cn) + 0.72 - uv.getY(i) * 0.56) / rn);
      for (const [g, m, off] of [[disc, mat, 0.12], [ring, M.gold, 0.1]]) { g.applyQuaternion(qt); HI.P(m, g, dir.x * rr + nrm.x * off, yy + nrm.y * off, Cz + dir.z * rr + nrm.z * off, 0, 0, 0, { uv: m === mat ? 'keep' : 'box' }); }
    }
    // Cornicione, tamburo con finestre, seconda cornice
    const ring = (y, hh, m2 = M.white) => { HI.P(m2, revolve([[H + 0.02, y], [H - 0.18, y + hh * 0.2], [H - 0.2, y + hh * 0.5], [H - 0.46, y + hh * 0.62], [H - 0.5, y + hh], [H + 0.05, y + hh]], 0, Cz)); };
    ring(y1, 0.7); if (L.gold) HI.P(M.gold, revolve([[H - 0.21, y1 + 0.16], [H - 0.23, y1 + 0.34]], 0, Cz));
    HI.P(L.dome.art === 'mosaico' ? M.vault : M.wall, revolve([[H, y1 + 0.6], [H, y1 + drum + 0.2]], 0, Cz, 0, TAU, 72));
    const ww = Math.min(1.5, (TAU * H) / nw * 0.42), wh = Math.min(drum - 1.5, ww * 2.4);
    for (let i = 0; i < nw; i++) {
      const a = (i / nw) * TAU, K = K0(HI, Math.sin(a) * (H - 0.04), Cz + Math.cos(a) * (H - 0.04), a), y0 = y1 + 0.7 + (drum - 0.7 - wh) / 2;
      if (win === 'circle') glaze(K, { cx: 0, y: y1 + drum * 0.36, w: ww * 1.5, h: ww * 1.5, kind: 'circle' }, -0.03); else glaze(K, { cx: 0, y: y0, w: ww, h: wh, kind: arch === 'pointed' ? 'pointed' : 'round' }, -0.03);
      wins.pop(); // luce della cupola: diffusa, non disegna macchie sul pavimento
      const b2 = a + Math.PI / nw, K2 = HI.at(Math.sin(b2) * (H - 0.02), 0, Cz + Math.cos(b2) * (H - 0.02), b2); giant(K2, M, 0, y1 + 0.65, y1 + drum, 0, { w: Math.min(0.55, ww * 0.42), d: 0.14, shaft: L.pil && L.pil !== 'stone' ? shaftOf : M.stone, cap: capOf });
    }
    ring(y1 + drum, 0.55, L.gold ? M.gold : M.white);
    // Calotta dipinta e lanterna
    const y2 = y1 + drum + 0.45, tex = artTexture(`cupola:${art}${half ? 1 : 2}`, half ? 1024 : 2048, half ? 320 : 640, (g, w, h, r) => domeArt(g, w, h, r, { kind: art, cell: half ? 4 : 5 })), rows = [], hole = 0.17;
    for (let j = 0; j <= 18; j++) { const t = (j / 18) * Math.acos(hole); rows.push(Array.from({ length: 73 }, (_, i) => { const a = (i / 72) * TAU; return [Math.sin(a) * Math.cos(t) * H, y2 + Math.sin(t) * H * k, Cz + Math.cos(a) * Math.cos(t) * H]; })); }
    const cap = toward(sheet(rows), 0, y2, Cz), uv = cap.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    const mesh = new THREE.Mesh(cap, new THREE.MeshStandardMaterial({ map: tex, roughness: art === 'mosaico' ? 0.42 : 0.85, metalness: art === 'mosaico' ? 0.3 : 0, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.16 })); mesh.receiveShadow = false; group.add(mesh); I.domeMat = mesh.material;
    for (let i = 0; i < ribs; i++) { const a = (i / ribs) * TAU, pts = []; for (let j = 0; j <= 14; j++) { const t = (j / 14) * Math.acos(hole); pts.push(new THREE.Vector3(Math.sin(a) * Math.cos(t) * (H - 0.06), y2 + Math.sin(t) * (H * k - 0.06), Cz + Math.cos(a) * Math.cos(t) * (H - 0.06))); } HI.P(M.gold, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.12, 6)); }
    const y3 = y2 + Math.sin(Math.acos(hole)) * H * k, lr = H * hole;
    HI.P(M.gold, new THREE.TorusGeometry(lr + 0.06, 0.14, 8, 40), 0, y3, Cz, Math.PI / 2);
    if (pant) { const t = artTexture(`pantocratore${half}`, half ? 384 : 768, half ? 384 : 768, (g, w, h, r) => pantocrator(g, w, h, r, half ? 4 : 5)), d = new THREE.Mesh(new THREE.CircleGeometry(H * 0.36, 48), new THREE.MeshStandardMaterial({ map: t, roughness: 0.4, metalness: 0.3, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.25 })); d.position.set(0, y2 + H * k * 0.9, Cz); d.rotation.set(Math.PI / 2, 0, 0); d.rotation.z = 0; group.add(d); I.pantMat = d.material; HI.P(M.gold, new THREE.TorusGeometry(H * 0.37, 0.12, 8, 48), 0, y2 + H * k * 0.9, Cz, Math.PI / 2); } else {
      HI.P(M.white, revolve([[lr, y3], [lr, y3 + lr * 1.9]], 0, Cz, 0, TAU, 32)); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, K = HI.at(Math.sin(a) * (lr - 0.03), 0, Cz + Math.cos(a) * (lr - 0.03), a); picture(K, M.glass, i, 0, y3 + lr * 0.3, lr * 0.42, lr * 1.25, 'round', -0.02); }
      HI.P(M.gold, revolve([[lr, y3 + lr * 1.9], [lr * 0.7, y3 + lr * 2.5], [0.02, y3 + lr * 2.8]], 0, Cz, 0, TAU, 32));
    }
    I.domeTop = y3;
  }

  /* ---------- Coro e abside ---------- */
  const py = 0.51, zr = L.altarAt === 'crociera' ? Zc + 0.3 : Cz - H + 0.55; // quota del presbiterio, linea della balaustra
  for (const s of sx2) {
    const Ks = K0(SH, s * H, 0, (s * Math.PI) / 2), Kh = K0(HI, s * H, 0, (s * Math.PI) / 2), Kl = LO.at(s * H, py, -s * 0, (s * Math.PI) / 2), xs = [-s * Zc, -s * Za].sort((p, q) => p - q), cx = (xs[0] + xs[1]) / 2, o = L.cl ? { kind: arch, ...L.cl, cx } : { cx, w: Math.min(2, bc * 0.35), y: ys * 0.5, h: ys * 0.3, kind: arch };
    wallH(Ks, M.wall, xs[0] - (s < 0 && L.apse === 'piana' ? 0.9 : 0), xs[1] + (s > 0 && L.apse === 'piana' ? 0.9 : 0), 0, wtop, 0, T, [o]); glaze(Kh, o, T * 0.5);
    if (eh) entablature(Kh, M, xs[0], xs[1], ey, eh, 0, { gold: L.gold });
    if (!['mihrab', 'iconostasi'].includes(L.altar) && bc > 4) stalls(Kl.at(cx, 0, 0, 0), M, bc - 0.8, Math.max(4, Math.round((bc - 0.8) / 0.72)));
    solid(Math.min(s * H, s * P), Math.max(s * H, s * P), 0, 9, Za - 0.5, Zc, 0, true);
  }
  if (L.nave === 'crociera') HI.groin(M.vault, M.rib, 0, (Zc + Za) / 2, ys, 2 * H, bc, rise, { kind: arch, n: half ? 9 : 14, t: 0.17, boss: M.gold });
  else if (L.nave === 'lunette') lunettes(HI, M.vault, ys, 2 * H, rise, (Zc + Za) / 2, bc, Math.min(L.cl.lw, bc * 0.8), L.cl.lr);
  else if (L.nave === 'cassettoni') HI.barrel(M.vault, L.gold ? M.gold : M.rib, 0, ys, 2 * H, rise, Za, Zc, { coffers: [half ? 7 : 11, half ? 1.9 : 1.35] });
  if (!flat) rib(HI, RB, 0, ys, 2 * H, rise, arch, Za, Za + 0.5, 0.26);

  if (L.apse === 'poligono') {
    const N = 5, V = Array.from({ length: N + 1 }, (_, k) => { const t = -Math.PI / 2 + (k * Math.PI) / N; return [Math.sin(t) * H, Za - Math.cos(t) * H]; }), key = [0, ys + rise, Za], wa = 0.72;
    for (let j = 0; j < N; j++) {
      const [ax, az] = V[j], [bx, bz] = V[j + 1], mx = (ax + bx) / 2, mz = (az + bz) / 2, sl = Math.hypot(bx - ax, bz - az), ry = Math.atan2(mx, mz - Za), K = K0(SH, mx, mz, ry), Kh = K0(HI, mx, mz, ry), y0 = 3.7, w = sl - 0.85, wh = ys + rise * wa * 0.78 - y0;
      wallH(K, M.wall, -sl / 2 - 0.12, sl / 2 + 0.12, 0, ys + rise * wa + 0.25, 0, 0.8, [{ cx: 0, y: y0, w, h: wh, kind: 'pointed' }]); glaze(Kh, { cx: 0, y: y0, w, h: wh, kind: 'pointed' }, 0.4);
      const Kl = LO.at(mx, 0, mz, ry); for (let q = 0; q < 3; q++) Kl.surround(M.rib, (q - 1) * (sl / 3.2), py + 0.4, sl / 4.2, 2.1, 'pointed', 0.07, 0, 0.08, 0); Kl.box(M.rib, -sl / 2, sl / 2, 3.15, 3.35, -0.14, 0);
      const rows = [];
      for (let t = 0; t <= 10; t++) rows.push(Array.from({ length: 11 }, (_, k) => { const f = k / 10, u = f * 2 - 1, q = t / 10, px = ax + (bx - ax) * f, pz = az + (bz - az) * f, e = prof(arch, 1 - q); return [px + (key[0] - px) * q, ys + rise * (e + wa * prof(arch, u) * (1 - e)), pz + (key[2] - pz) * q]; }));
      HI.P(M.vault, toward(sheet(rows), 0, ys - 3, Za));
    }
    for (let k = 0; k <= N; k++) { const pts = [], [px, pz] = V[k]; for (let t = 0; t <= 14; t++) { const q = t / 14; pts.push(new THREE.Vector3(px * (1 - q), ys + rise * prof(arch, 1 - q) - 0.04, Za + (pz - Za) * (1 - q))); } HI.P(M.rib, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 18, 0.14, 6)); if (k && k < N) for (const q of [-0.13, 0, 0.13]) { const a = Math.atan2(px, pz - Za); HI.P(M.stone, new THREE.CylinderGeometry(q ? 0.09 : 0.14, q ? 0.09 : 0.14, ys, 8), px * (q ? 0.985 : 0.965) + Math.cos(a) * q, ys / 2, Za + (pz - Za) * (q ? 0.985 : 0.965) - Math.sin(a) * q); } }
    HI.P(M.gold, new THREE.CylinderGeometry(0.42, 0.3, 0.3, 16), 0, ys + rise - 0.2, Za);
  } else if (L.apse === 'tonda') {
    const A0 = Math.PI / 2, A1 = Math.PI * 1.5; // semicerchio verso −Z
    SH.P(M.wall, revolve([[H, 0], [H, ys + 0.05]], 0, Za, A0, A1, 40)); LO.P(M.stone, revolve([[H - 0.1, 0], [H - 0.1, py + 0.9], [H - 0.02, py + 0.95]], 0, Za, A0, A1, 40));
    if (eh) { HI.P(M.stone, revolve([[H - 0.16, ey], [H - 0.16, ey + eh * 0.25], [H - 0.21, ey + eh * 0.29]], 0, Za, A0, A1, 40)); HI.P(L.gold ? M.gold : M.stone, revolve([[H - 0.13, ey + eh * 0.29], [H - 0.13, ey + eh * 0.6]], 0, Za, A0, A1, 40)); HI.P(M.white, revolve([[H - 0.14, ey + eh * 0.6], [H - 0.18, ey + eh * 0.7], [H - 0.5, ey + eh * 0.72], [H - 0.62, ey + eh], [H, ey + eh]], 0, Za, A0, A1, 40)); } else HI.P(M.rib, revolve([[H, ys - 0.4], [H - 0.14, ys - 0.3], [H - 0.16, ys - 0.1], [H - 0.26, ys], [H, ys + 0.02]], 0, Za, A0, A1, 40));
    const aw3 = L.altar === 'semplice' ? [-0.62, 0.62] : L.glory ? [-0.72, 0.72] : [-0.7, 0, 0.7], wy = L.support === 'colonna' ? 5.4 : ys * 0.4, wh = L.support === 'colonna' ? 2.6 : Math.min(ys * 0.34, (eh ? ey : ys) - wy - 0.7);
    for (const t of aw3) { const ry = Math.PI + t, K = K0(HI, Math.sin(ry) * (H - 0.05), Za + Math.cos(ry) * (H - 0.05), ry); glaze(K, { cx: 0, y: wy, w: Math.min(1.6, H * 0.3), h: wh, kind: arch }, -0.03); wins.pop(); }
    const pp = L.support === 'pilastro' ? [-1.15, -0.36, 0.36, 1.15] : L.support === 'colonna' ? [-1.05, -0.35, 0.35, 1.05] : [];
    for (const t of pp) { const ry = Math.PI + t; giant(LO.at(Math.sin(ry) * (H - 0.03), 0, Za + Math.cos(ry) * (H - 0.03), ry), M, 0, py, eh ? ey : ys - 0.42, 0, { w: 0.62, d: 0.18, shaft: shaftOf === M.stone && !L.gold ? M.stone : shaftOf, cap: capOf }); }
    // Catino
    const ay = flat ? ys - H - 0.75 + 0.5 : ys, rr = flat ? H : H, rows = [];
    for (let j = 0; j <= 16; j++) { const p = (j / 16) * (Math.PI / 2); rows.push(Array.from({ length: 41 }, (_, i) => { const t = -Math.PI / 2 + (i / 40) * Math.PI; return [Math.sin(t) * Math.cos(p) * rr, (flat ? ys - H * 1.0 : ay) + Math.sin(p) * (flat ? H : rise), Za - Math.cos(t) * Math.cos(p) * rr]; })); }
    const geo = toward(sheet(rows), 0, ys - 2, Za);
    if (L.apseArt) {
      const t = artTexture(`abside:${L.apseArt}${L.mother ? 1 : 0}${half}`, half ? 768 : 1536, half ? 384 : 768, (g, w, h, r) => apseArt(g, w, h, r, { kind: L.apseArt, cell: half ? 4 : 5, mother: !!L.mother })), gold = L.apseArt === 'mosaico';
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: t, roughness: gold ? 0.4 : 0.85, metalness: gold ? 0.3 : 0, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.14 })); group.add(m); I.apseMat = m.material;
    } else HI.P(M.vault, geo);
    if (flat) { rib(HI.at(0, 0, Za, 0), M.rib, 0, ys - H, 2 * H, H, 'round', -0.02, 0.3, 0.3); arcade(SH.at(0, 0, Za, 0), M.wall, -H, H, ys + 0.1, 0, 0.25, [{ cx: 0, w: 2 * H - 0.02, spring: ys - H, rise: H - 0.01, kind: 'round' }]); }
    if (L.glory) {
      // Gloria dorata attorno a una finestra ovale d'alabastro
      const z = Za - H + 0.35, y = ey - 3.4; HI.P(M.rose || M.glass, new THREE.CircleGeometry(1.0, 40), 0, y, z, 0, 0, 0, { sy: 1.2 }); HI.P(M.gold, new THREE.TorusGeometry(1.1, 0.12, 8, 48), 0, y, z, 0, 0, 0, { sy: 1.18 });
      for (let i = 0; i < 40; i++) { const a = (i / 40) * TAU, l = 0.9 + ((i * 7) % 5) * 0.32; HI.P(M.gold, new THREE.ConeGeometry(0.05, l, 4), Math.cos(a) * (1.2 + l / 2), y + Math.sin(a) * (1.4 + l / 2), z - 0.05, 0, 0, a - Math.PI / 2); }
      for (let i = 0; i < 22; i++) { const a = rnd() * TAU, r = 1.5 + rnd() * 1.4, q = new THREE.IcosahedronGeometry(0.28 + rnd() * 0.22, 1); HI.P(M.gold, q, Math.cos(a) * r * 1.1, y + Math.sin(a) * r, z - 0.05, 0, 0, 0, { sz: 0.45 }); }
      for (const e of [-1, 1]) putStatue(HI.at(0, 0, 0, Math.PI), M.gold, 7, e * 2.4, y - 2.1, -z - 0.2, 1.7, 0, true);
    }
  } else {
    const K = K0(SH, 0, Za, Math.PI), Kh = K0(HI, 0, Za, Math.PI), holes = [-1, 1].map((e) => ({ cx: e * H * 0.62, y: 3.9, w: 1.2, h: 3, kind: arch })).concat([{ cx: 0, y: ys * 0.72, w: 2, h: 3.4, kind: arch }]);
    wallH(K, M.wall, -P, P, 0, top, 0, 1.0, holes); holes.forEach((o) => glaze(Kh, o, 0.5)); solid(-P, P, 0, 9, Za - 1, Za, 0, true);
    if (L.dado) { const Kl = LO.at(0, 0, Za, Math.PI); Kl.box(M[L.dado], -H, H, 0.1, 3.0, -0.05, 0); Kl.band(M.white, -H, H, -0.05, 0, 3.0, [[0.03, 0.1], [0.07, 0.07]]); }
  }

  /* ---------- Presbiterio, altare maggiore ---------- */
  const catholic = !['mihrab', 'iconostasi'].includes(L.altar);
  /** Pedana con tre gradini e balaustra di marmo. */
  function platform(x0, x1, z0, z1) {
    for (let i = 0; i < 3; i++) LO.box(i === 2 ? M.white : M.stone, x0 - (2 - i) * 0.34, x1 + (2 - i) * 0.34, 0, 0.17 * (i + 1), z0, z1 + (2 - i) * 0.34);
    fl(x0 + 0.05, x1 - 0.05, z0, z1 - 0.05, py + 0.008);
  }
  const cross = (px, y, pz, h) => { const c = makeCrucifix(h); c.position.set(px, y, pz); group.add(c); return c; };
  const big = (K, y = 0) => { for (const e of [-1, 1]) for (let i = 0; i < 3; i++) candlestick(K, M, e * (0.55 + i * 0.36), y, 0.1, 0.72 - i * 0.05); };
  if (L.altarAt === 'crociera') {
    platform(-3.3, 3.3, Cz - 3.3, Cz + 3.3);
    const K = LO.at(0, py, Cz, Math.PI); baldachin(K, M, { w: 4.5, h: Math.min(12.5, ys - 2) }); mensa(K.at(0, 0, 0, 0), M, 3.0, 0, { front: M.green }); big(K, 1.03);
    const c = makeCrucifix(0.75, { wood: 0xc9a646, body: 0xf1e2c0 }); c.position.set(0, py + 1.04, Cz - 0.1); group.add(c);
    const q = 4.55; for (const [K2, l] of [[LO.at(0, 0, Cz + q, 0), q], [LO.at(0, 0, Cz - q, 0), q], [LO.at(q, 0, Cz, Math.PI / 2), q], [LO.at(-q, 0, Cz, Math.PI / 2), q]]) K2.balustrade(M.white, -l, l, 0, 0, { h: 0.85, step: half ? 0.5 : 0.34, post: 2.3 });
    solid(-q - 0.2, q + 0.2, 0, 3, Cz - q - 0.2, Cz + q + 0.2); cam(-3, 3, 0, 9, Cz - 3, Cz + 3);
    LO.balustrade(M.white, -H, H, 0, zr, { h: 0.9, step: half ? 0.5 : 0.34, post: 2.6 }); solid(-H, H, 0, 3, zr - 0.6, zr + 0.2); fl(-H, H, Za - H * 0.96, Zc, 0.012);
    LO.box(M.white, -2.2, 2.2, 0, 0.5, Za - H * 0.55, Za - H * 0.1); mensa(LO.at(0, 0.5, Za - H * 0.4, Math.PI), M, 2.8, 0);
    I.altarFront = Cz + q; I.altarLight = [0, 5.2, Cz + 1.2];
  } else if (catholic) {
    platform(-H - T * 0.4, H + T * 0.4, Za - H * 0.98, zr - 0.75);
    LO.balustrade(M.white, -H + 0.35, H - 0.35, 0, zr, { h: 0.88, step: half ? 0.5 : 0.32, post: 2.4 }); solid(-H, H, 0, 3, Za - H, zr + 0.2);
    // L'altare sta appena dietro la balaustra: baldacchino e ciborio più indietro, perché le colonne restino sulla pedana
    const az = L.altar === 'baldacchino' ? zr - 0.95 - 2.55 : L.altar === 'ciborio' ? zr - 0.95 - 2.0 : Zc + T * 0.2, K = LO.at(0, py, az, Math.PI);
    if (L.altar === 'baldacchino') { baldachin(K, M, { w: 3.9, h: Math.min(9.2, ys - 1.8) }); mensa(K, M, 2.7, 0, { front: M.green }); big(K, 1.03); picture(LO.at(0, 0, Za - H + 0.18, Math.PI), M.paint, 4, 0, py + 2.0, 2.6, 4.2, 'round', -0.02); LO.at(0, 0, Za - H + 0.18, Math.PI).surround(M.gold, 0, py + 2.0, 2.6, 4.2, 'round', 0.18, 0, 0.14, 0.16); } else if (L.altar === 'ciborio') { ciborium(K, M, { w: 3.3, h: Math.min(7.4, ys - 4) }); mensa(K, M, 2.3, 0); for (const e of [-1, 1]) candlestick(K, M, e * 0.85, 1.03, 0.1, 0.6); } else {
      mensa(K, M, 3.3, 0, { front: L.altar === 'semplice' ? M.white : M.red }); big(K, 1.03);
      if (L.altar === 'polittico') { LO.box(M.white, -3, 3, py, py + 1.5, Zc - 2.1, Zc - 1.3); polyptych(LO.at(0, py + 1.5, Zc - 1.7, Math.PI), M, { w: 5.8, h: 5.6 }); }
      if (L.altar === 'tempietto') { LO.box(M.white, -1.7, 1.7, py, py + 0.7, Zc - 3.8, Zc - 0.9); LO.box(M.red, -1.4, 1.4, py + 0.7, py + 1.4, Zc - 3.5, Zc - 1.2); tempietto(LO.at(0, py + 1.4, Zc - 2.35, Math.PI), M, { r: 1.15, h: 4.2 }); }
      if (L.altar === 'semplice') { const q = LO.at(0, 0, Za - (L.apse === 'poligono' ? H * 0.94 : H - 0.16), Math.PI), hh = L.apse === 'poligono' ? 2.6 : 4.4; if (L.apse !== 'poligono') { picture(q, M.paint, 2, 0, py + 1.6, 2.7, hh, 'round', -0.02); q.surround(M.gold, 0, py + 1.6, 2.7, hh, 'round', 0.16, 0, 0.14, 0.14); } else { LO.box(M.white, -0.5, 0.5, py, py + 0.9, Zc - 2.4, Zc - 1.4); cross(0, py + 0.9, Zc - 1.9, 3.4); } }
    }
    // Grande Crocifisso appeso all'arco (altari bassi); con baldacchino e ciborio una croce dorata sulla mensa
    if (!['tempietto', 'polittico'].includes(L.altar)) { const c = makeCrucifix(0.72, { wood: 0xc9a646, body: 0xf1e2c0 }); c.position.set(0, py + 1.03, az - 0.12); group.add(c); } else { const h = 2.9, c = cross(0, Math.min(ys - 4.6, 8.6) + (L.dome ? 0.6 : 0), Cz - H - 0.4, h); for (const e of [-1, 1]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, ys + rise * 0.6 - c.position.y - h * 0.7, 5), M.iron); w.position.set(e * h * 0.24, (ys + rise * 0.6 + c.position.y + h * 0.7) / 2, Cz - H - 0.4); group.add(w); } }
    // Ambone e lampada del Santissimo
    LO.P(M.white, softBox(0.62, 1.05, 0.42, 0.03, 2), H * 0.52, py + 0.52, zr - 1.45); LO.P(M.wood, softBox(0.6, 0.04, 0.46, 0.01, 1), H * 0.52, py + 1.12, zr - 1.45, 0.45); LO.P(M.velvet, softBox(0.42, 0.5, 0.02, 0.005, 1), H * 0.52, py + 0.72, zr - 1.23);
    for (const e of [-1, 1]) vase(LO, M, e * 1.9, py, zr - 1.3, 1.5);
    const rl = [-H * 0.58, 3.4, zr - 1.2]; LO.P(M.gold, new THREE.CylinderGeometry(0.1, 0.05, 0.22, 12), ...rl); const red = new THREE.MeshStandardMaterial({ color: 0x400808, emissive: 0xff2a1c, emissiveIntensity: 2.2 }); HI.P(red, new THREE.SphereGeometry(0.07, 10, 8), rl[0], rl[1] + 0.15, rl[2]); HI.P(M.iron, new THREE.CylinderGeometry(0.006, 0.006, ys - rl[1], 4), rl[0], (ys + rl[1]) / 2, rl[2]);
    I.altarFront = zr; I.altarLight = [0, 5.4, zr - 1.4];
  } else if (L.altar === 'iconostasi') {
    iconostasis(LO.at(0, 0.17, Zc + T * 0.5, Math.PI), M, 2 * H + 0.1, 6.2); LO.box(M.white, -H, H, 0, 0.17, Zc, Cz - H + 1.2); fl(-H, H, Zc + T * 0.5, Cz - H + 1.15, 0.178); fl(-H, H, Za - H * 0.98, Zc, 0.012);
    solid(-H, H, 0, 6, Za - H, Zc + T * 0.5 + 0.4, 0, true); LO.balustrade(M.white, -H + 0.3, -1.4, 0, Cz - H + 1.3, { h: 0.85, step: 0.34, post: 2 }); LO.balustrade(M.white, 1.4, H - 0.3, 0, Cz - H + 1.3, { h: 0.85, step: 0.34, post: 2 }); solid(-H, H, 0, 3, Zc, Cz - H + 1.45);
    // Leggio con l'icona della festa al centro della crociera
    const K = LO.at(0, 0, Cz - H * 0.35, Math.PI); K.box(M.wood, -0.35, 0.35, 0, 1.05, -0.3, 0.3); K.P(M.velvet, softBox(0.9, 0.04, 0.72, 0.01, 1), 0, 1.12, 0, -0.35); K.P(M.gold, softBox(0.6, 0.03, 0.48, 0.01, 1), 0, 1.15, 0, -0.35); solid(-0.45, 0.45, 0, 1.5, Cz - H * 0.35 - 0.4, Cz - H * 0.35 + 0.4);
    I.altarFront = Cz - H + 1.4; I.altarLight = [0, 5, Cz - H + 2.4];
  } else {
    mihrab(LO.at(0, 0, Za, Math.PI), M, 2.4, 5.0); minbar(LO.at(H * 0.66, 0, Za + 0.1, Math.PI), M); solid(H * 0.66 - 3.1, H * 0.66 + 2.2, 0, 4, Za, Za + 1.35); solid(-2.8, 2.8, 0, 4, Za, Za + 0.95);
    // Loggia di legno, leggii con il Corano, scaffale delle scarpe
    const K = LO.at(-H * 0.72, 0, Za + 1.6, Math.PI); K.box(M.wood, -1.5, 1.5, 0.75, 0.87, -1.1, 1.1); for (const e of [-1, 1]) for (const f of [-1, 1]) K.box(M.wood, e * 1.4 - 0.06, e * 1.4 + 0.06, 0, 0.8, f - 0.06, f + 0.06); K.balustrade(M.wood, -1.5, 1.5, 0.87, -1.02, { h: 0.6, step: 0.24, post: 1.5 }); solid(-H * 0.72 - 1.6, -H * 0.72 + 1.6, 0, 2, Za + 0.4, Za + 2.8);
    for (const e of [-1, 1]) for (let j = 0; j < 4; j++) { LO.box(M.wood, e * (X - 1.4) - 1.1, e * (X - 1.4) + 1.1, 0.12 + j * 0.34, 0.16 + j * 0.34, Z0 - 0.5, Z0 - 0.1); if (j < 3) for (let q = 0; q < 4; q++) if ((q * 7 + j * 3 + (e > 0 ? 1 : 0)) % 3) for (const f of [-0.06, 0.06]) LO.P([M.black, M.wood, M.velvet, M.green][(q + j) % 4], softBox(0.09, 0.09, 0.27, 0.035, 2), e * (X - 1.4) - 0.8 + q * 0.53 + f, 0.21 + j * 0.34, Z0 - 0.3); } solid(-X + 0.2, -X + 2.6, 0, 1.4, Z0 - 0.55, Z0); solid(X - 2.6, X - 0.2, 0, 1.4, Z0 - 0.55, Z0);
    I.altarFront = Za + 1.6; I.altarLight = [0, 3.4, Za + 3];
  }

  /* ---------- Banchi, pulpito, acquasantiere, bacheca, offerte ---------- */
  I.pews = [];
  const inner = L.support === 'fascio' ? H + T / 2 - L.r : L.support === 'pilastro' ? H - 0.26 : L.support === 'ottagono' ? H + T / 2 - L.r : H, pw = Math.min(3.6, inner - 0.28 - 1.12);
  if (L.pews !== false) {
    const zs = Z0 - Math.max(b, 5.6) - 0.4, ze = L.altarAt === 'crociera' ? Zn + 0.6 : Zn + 0.8, step = 1.32;
    for (let z = ze; z < zs; z += step) for (const s of [-1, 1]) {
      const px = s * (1.12 + pw / 2); pew(LO, M, px, z, pw); solid(px - pw / 2, px + pw / 2, 0, 1.05, z - 0.26, z + 0.34);
      const seats = [], m = Math.floor((pw - 0.2) / 0.62); for (let k = 0; k < m; k++) seats.push({ x: px - pw / 2 + (pw - (m - 1) * 0.62) / 2 + k * 0.62, taken: false });
      const p = { x: px, z, seats, aisleX: s * 0.67 }; I.pews.push(p);
      I.interact(p.aisleX, z + 0.1, 'sederti nel banco (Messa)', 'pew', { pew: p }, 0.72);
    }
    // Pulpito contro il pilastro destro dell'incrocio, con la scaletta verso l'altare
    if (L.altar !== 'iconostasi' && L.altarAt !== 'crociera' && L.support !== 'colonna') {
      const px = L.support === 'fascio' ? H + T / 2 - Math.max(T * 0.84, L.r * 1.12) + 0.04 : L.support === 'ottagono' ? H + T / 2 - T * 0.76 : L.support === 'pilastro' ? H - 0.22 : H, pz = Cz + H + T / 2;
      pulpit(LO.at(px, 0, pz, Math.PI / 2), M, M.white, M.red);
      solid(px - 1.55, px - 0.33, 0, 2.2, pz - 0.61, pz + 0.61); solid(px - 1.0, px, 0, 1.7, pz - 3.5, pz - 0.7);
    }
  } else for (const s of sx2) for (let i = 0; i < n; i++) if (L.altar === 'iconostasi') { const z = Z0 - (i + 0.5) * b; LO.P(M.wood, softBox(0.42, 0.06, 2.2, 0.015, 2), s * (P + 0.4), 0.46, z); for (const e of [-1, 1]) LO.box(M.wood, s * (P + 0.4) - 0.18, s * (P + 0.4) + 0.18, 0, 0.44, z + e * 0.95 - 0.04, z + e * 0.95 + 0.04); solid(s * (P + 0.4) - 0.22, s * (P + 0.4) + 0.22, 0, 0.5, z - 1.1, z + 1.1); }
  if (catholic) for (const s of sx2) { const zq = Z0 - 3.2; stoup(LO, M, s * (H - 0.9), zq); solid(s * (H - 0.9) - 0.32, s * (H - 0.9) + 0.32, 0, 1.1, zq - 0.32, zq + 0.32); }
  const ax = (aisles[0][0] + aisles[0][1]) / 2;
  if (L.altar !== 'mihrab') {
    // Cassetta delle offerte
    const bx = -1.75, bz = Z0 - 3.4, K = LO.at(bx, 0, bz, 0); K.P(M.wood, softBox(0.5, 1.02, 0.4, 0.02, 2), 0, 0.51, 0); K.P(M.gold, softBox(0.52, 0.05, 0.42, 0.01, 1), 0, 1.04, 0); K.box(M.black, -0.08, 0.08, 1.066, 1.07, -0.015, 0.015); K.box(M.gold, -0.02, 0.02, 0.5, 0.86, -0.215, -0.2); K.box(M.gold, -0.09, 0.09, 0.7, 0.74, -0.215, -0.2);
    solid(bx - 0.27, bx + 0.27, 0, 1.1, bz - 0.22, bz + 0.22); I.sign('OFFERTE', '#ffd98a', 0.6, 0.16, bx, 1.24, bz, Math.PI, 'rgba(30,22,12,0.95)'); I.sign('OFFERTE', '#ffd98a', 0.6, 0.16, bx, 1.24, bz + 0.004, 0, 'rgba(30,22,12,0.95)');
    I.interact(bx - 0.1, bz - 0.8, 'fare un\'offerta in chiesa (+1 Aura)', 'offering', {}, 1.05);
    I.calendar(ax, 1.75, Z0 - 0.02, Math.PI); I.interact(ax, Z0 - 1.0, 'guardare il calendario liturgico', 'calendar', {}, 1.2);
  }
  noticeBoard(LO.at(-ax, 0, Z0, 0), M, 0, 0.9, 1.6); I.interact(-ax, Z0 - 1.05, 'leggere la storia', 'churchstory', {}, 1.25);

  /* ---------- Lampadari ---------- */
  const lamps = [];
  if (L.lamp) for (let i = L.lamp.every > 1 ? 1 : 0; i < n; i += L.lamp.every) { const z = Z0 - (i + 0.5) * b; chandelier(HI, M, 0, L.lamp.y, z, { r: L.lamp.r, n: half ? 10 : 16, top: flat ? ys : ys + rise - 0.3 }); lamps.push([0, L.lamp.y + 0.5, z]); }
  if (L.big) {
    const y = L.low ? 3.4 : 5.4, tp = I.domeTop ? I.domeTop - 0.4 : ys + rise;
    if (L.low) { // anelli di lampade bassi della moschea
      for (const [r, m, dy] of [[L.big, 40, 0], [L.big * 0.55, 20, 0.35]]) { HI.P(M.iron, new THREE.TorusGeometry(r, 0.03, 6, 64), 0, y + dy, Cz, Math.PI / 2); HI.P(M.iron, new THREE.TorusGeometry(r, 0.018, 6, 64), 0, y + dy + 0.16, Cz, Math.PI / 2); for (let i = 0; i < m; i++) { const a = (i / m) * TAU, px = Math.sin(a) * r, pz = Cz + Math.cos(a) * r; HI.P(M.wax, new THREE.CylinderGeometry(0.055, 0.03, 0.12, 8), px, y + dy + 0.02, pz); HI.P(M.bulb, new THREE.SphereGeometry(0.035, 7, 6), px, y + dy + 0.11, pz); } for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; HI.P(M.iron, new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(Math.sin(a) * r, y + dy, Cz + Math.cos(a) * r), new THREE.Vector3(Math.sin(a) * 0.12, tp, Cz + Math.cos(a) * 0.12)), 1, 0.006, 4)); } }
    } else chandelier(HI, M, 0, y, Cz, { r: L.big, n: 32, top: tp, tiers: 3 });
    lamps.push([0, y + 0.6, Cz]);
  }

  /* ---------- Unione, soffitto per l'ombra del sole ---------- */
  const shadow = g0.shadow && g0.shadow.enabled;
  shell.build(group);
  // Ori, fiori e candele non fanno ombra: pezzi minuti, ombre invisibili e molti triangoli
  for (const m of low.build(group)) if ([M.gold, M.flower, M.leaf, M.wax, M.flame, M.bulb, M.silver].includes(m.material)) m.castShadow = false;
  const roof = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), lid = (x0, x1, y, z0, z1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.3, z1 - z0), roof); m.position.set((x0 + x1) / 2, y + 0.15, (z0 + z1) / 2); m.castShadow = true; group.add(m); };
  lid(-P, P, top, Zc, Z0 + 1); lid(-Xt - 0.5, Xt + 0.5, top, Zc, Zn); lid(-P, P, top, Za - H - 0.8, Zc);
  for (const s of sx2) aisles.forEach(([x0, x1], k) => { const p = k ? x0 - TL : x0; lid(Math.min(s * p, s * (x1 + 0.9)), Math.max(s * p, s * (x1 + 0.9)), atop[k], Zn - 0.1, Z0 + 0.9); });
  if (L.apse === 'tonda') { const m = new THREE.Mesh(revolve([[H + 0.4, 0], [H + 0.4, top]], 0, Za, Math.PI / 2, Math.PI * 1.5, 24), roof); m.castShadow = true; group.add(m); }
  for (const m of high.build(group, { cast: false })) m.castShadow = false;
  I.bodies.push(body); I.physics.addBody(body);

  /* ---------- Gente ---------- */
  const density = MOBILE ? 0.4 : { low: 0.45, medium: 0.75, ultra: 1 }[g0.tier] ?? 0.75, cb = new CrowdBatch((ctx.seed ^ 0x3c11) >>> 0, 1);
  const seats = I.pews.flatMap((p) => p.seats.map((s) => [p, s])), want = Math.round((ctx.festive ? Math.min(seats.length * 0.62, 96) : 9 + rnd() * 6) * density);
  for (let i = seats.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [seats[i], seats[j]] = [seats[j], seats[i]]; }
  for (const [p, s] of seats.slice(0, want)) if (cb.sit(s.x, 0.5, p.z, Math.PI, { look: { sleeves: 'long' }, keep: true })) s.taken = true;
  const stand = (px, pz, ry, o) => cb.stand(px, 0, pz, ry, { look: { sleeves: 'long' }, keep: true, ...o });
  const tour = Math.round((monument ? 9 : 4) * density);
  for (let i = 0; i < tour; i++) { const s = i % 2 ? 1 : -1, z = Z0 - b * (0.9 + (i * 0.83) % Math.max(1, n - 1.2)); stand(s * (ax + (rnd() - 0.5) * 0.8), z, s > 0 ? Math.PI / 2 + (rnd() - 0.5) : -Math.PI / 2 + (rnd() - 0.5), { state: i % 5 === 3 ? 'phone' : 'auto' }); if (i % 3 === 0) stand(s * (ax + 0.7), z + 0.65, s > 0 ? 1.2 : -1.2, {}); }
  if (ctx.festive && catholic) for (let i = 0; i < 10 * density; i++) stand((i % 2 ? 1 : -1) * (ax - 0.4), Zn + 1.5 + i * 1.1, Math.PI + (i % 2 ? 0.35 : -0.35), {});
  cb.build(group); I.crowd = cb;

  /* ---------- Luci ---------- */
  const hemi = new THREE.HemisphereLight(0xfff4e4, L.warm, L.fill); hemi.position.set(0, 4e6, 0); group.add(hemi);
  const dir = (color, k, size, range, far) => { const l = new THREE.DirectionalLight(color, k); if (shadow) { l.castShadow = true; l.shadow.mapSize.set(size, size); const c = l.shadow.camera; c.left = c.bottom = -range; c.right = c.top = range; c.near = 0.1; c.far = far; c.updateProjectionMatrix(); l.shadow.bias = -0.0004; l.shadow.normalBias = 0.03; l.shadow.radius = 3; } group.add(l, l.target); return l; };
  const sz = shadow ? Math.min(2048, g0.shadow.size) : 1024, lt = dir(0xfff1dd, 0.7, sz, 13, 16), sun = dir(0xffedcf, 0, sz, 24, 120);
  const pts = (half ? lamps.slice(0, 1) : lamps.slice(0, 3)).map((p) => { const l = new THREE.PointLight(0xffcf94, 20, 26, 2); l.position.set(...p); group.add(l); return l; });
  const altar = new THREE.PointLight(0xffd7a0, 26, 22, 2); altar.position.set(...I.altarLight); group.add(altar);
  const candle = I.rackAt ? new THREE.PointLight(0xffa24a, 4, 8, 2) : null; if (candle) { candle.position.set(I.rackAt[0] - 0.5, I.rackAt[1] + 0.35, I.rackAt[2]); group.add(candle); }

  /* ---------- Uscita e punti di preghiera ---------- */
  I.spawnLocal = { x: 0, z: Z0 - 4.3, facing: Math.PI }; I.exitLocal = { x: 0, z: Z0 - 0.75 };
  const rm = new THREE.MeshBasicMaterial({ color: 0xf0b43c, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }), ring = I.mesh(new THREE.RingGeometry(0.45, 0.6, 40), rm, 0, 0.03, Z0 - 0.95); ring.rotation.x = -Math.PI / 2; I.animators.push((t) => { rm.opacity = 0.35 + Math.sin(t * 3) * 0.2; });
  I.sign('USCITA', '#7dff9a', 0.9, 0.25, 0, Math.min(5.6, spring[0] + 1) + 0.75, Z0 - 0.2, Math.PI);
  if (L.altar !== 'mihrab') {
    I.interact(0, I.altarFront + 1.35, 'inginocchiarti e pregare davanti all\'altare', 'pray', { x: 0, z: I.altarFront + 1.0 }, 1.5);
    I.interact(0, I.altarFront + 3.6, 'contemplare la luce (Paradiso)', 'paradise', {}, 1.1);
  }
  if (I.confess) I.interact(I.confess.x, I.confess.z, 'confessarti', 'confess', {}, 1.35);
  // Il sacerdote sta tra la balaustra e il braccio dell'organo
  I.priestAt = L.altar === 'mihrab' ? null : { x: -H + 0.9, z: I.altarFront + (L.altarAt === 'crociera' ? -1.4 : 1.7), ry: 0.45 };
  if (L.altarAt === 'crociera') { I.priestAt.x = -H + 0.2; I.priestAt.z = Cz + 1.6; I.priestAt.ry = 0.6; }
  I.church = { style, look: L, monument, info: monument ? info : null, M, wins, hemi, top: lt, sun, pts, altar, candle, lamps, shadow, dims: { H, P, X, Xt, Z0, Zn, Cz, Zc, Za, ys, rise, top }, half };
  return { w: Xt * 2, d: D, h: top };
}
