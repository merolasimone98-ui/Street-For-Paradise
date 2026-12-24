// Negozi dell'aeroporto (airport.js), tutti visitabili a piedi senza porte di caricamento:
//   Piano terra: Tabacchi ed edicola, Caffè Partenze (airdining.js).
//   Primo piano: Essenze (profumeria), Sapori di <città> (prodotti tipici della città in cui ti trovi, ricordi e piatti
//   caldi), La Bottega del Latte (caseificio), toilette e salottini.
//   Secondo piano: Ristorante Orizzonte (airdining.js) e salotto panoramico.
// Gli arredi stanno in livelli di zona (BigSite.zone): ogni negozio si disegna solo quando sei nei paraggi, i prodotti
// (modelli veri, a istanze: shopkit.js) solo da vicino.
import * as THREE from 'three';
import { BM, shopSign, wayfinding, fitText, rr } from './bigmat.js';
import { PBR, softBox } from './pbrtex.js';
import { Goods, unit, shelfWall, gondola, counter, glassCase, clearGlass, till, pendant, crate, fillRow, packWidth, cafeTable } from './shopkit.js';
import { SHOP_STOCK } from './items.js';
import { GOOD_KINDS, goodsOf, localGood, marketStock } from './localgoods.js';
import { menuForCity } from './streetfood.js';
import { getCity } from './birthdata.js';
import { AIRPORT } from './airportdata.js';
import { buildAirBar, buildAirRestaurant, bottles, trays } from './airdining.js';
import { tr } from './i18n.js';

const Y1 = AIRPORT.F, Y2 = AIRPORT.F * 2;
const BACK_WALL = 15; // parete verso gli imbarchi (AIRSIDE_Z di airport.js)
const LINTEL = 3.05; // luce libera sotto l'architrave

/** Prodotti di un negozio: livello di zona a sé, visibile da vicino. */
function goods(A, name, box, reach = 25) {
  return new Goods(A.S, A.S.zone(name, { ...box, reach }));
}

/**
 * Vano di un negozio con il fronte verso −Z: pavimento, pareti, vetrina con le aperture `gaps`, architrave con l'insegna.
 * top = soffitto e copertura propri (primo piano: dall'alto si vede il tetto del negozio).
 */
function room(A, L, { x0, x1, zf, zb, y = 0, h = 5.05, floor, gaps, sign, sw = 9, wallW = true, wallE = true, wall = null, top = false, band = null, line = null, deep = zb }) {
  const { S, M } = A, W = wall || M.wall, hs = Math.min(1.25, h - LINTEL - 0.16);
  if (floor) S.box(L, floor, x0, x1, y, y + 0.01, zf - 0.02, zb);
  for (const [on, a, b] of [[wallW, x0 - 0.2, x0], [wallE, x1, x1 + 0.2]]) if (on) S.box(L, W, a, b, y, y + h, zf - 0.1, deep, { solid: true, cam: true });
  S.box(L, band || M.black, x0 - 0.2, x1 + 0.2, y + LINTEL, y + h, zf - 0.12, zf + 0.12);
  S.cam(x0 - 0.2, x1 + 0.2, y + LINTEL, y + h, zf - 0.12, zf + 0.12);
  S.box(L, line || M.led, x0, x1, y + LINTEL - 0.03, y + LINTEL, zf - 0.08, zf + 0.08);
  S.sign(sign, sw, hs, (x0 + x1) / 2, y + (LINTEL + h) / 2, zf - 0.13, Math.PI, { px: 104 });
  S.glassWall(L, { axis: 'x', at: zf, a0: x0, a1: x1, y0: y, y1: y + LINTEL - 0.03, bay: 2.8, glass: M.glass, frame: M.frame, depth: 0.09, post: 0.05, gaps: gaps.map(([a, b]) => [a, b, LINTEL - 0.03]) });
  if (top) {
    S.box(L, W, x0, x1, y, y + h, zb, zb + 0.16, { solid: true, cam: true });
    S.box(L, M.whiteIn, x0 - 0.2, x1 + 0.2, y + h, y + h + 0.12, zf - 0.12, BACK_WALL);
    S.box(L, M.ceiling, x0, x1, y + h - 0.05, y + h, zf + 0.12, zb);
    S.cam(x0, x1, y + h - 0.05, y + h + 0.12, zf, zb);
    for (let z = zf + 1.3; z < zb - 0.4; z += 2.1) for (let x = x0 + 1.2; x < x1 - 0.6; x += 2.2) { S.cyl(L, M.black, 0.09, 0.09, 0.012, x, y + h - 0.054, z, { seg: 16 }); S.cyl(L, M.led, 0.068, 0.068, 0.012, x, y + h - 0.06, z, { seg: 16 }); }
    S.lamp((x0 + x1) / 2, y + h - 0.4, (zf + zb) / 2, y - 1, y + 3.4);
  }
}

/** Espositore girevole da banco o da terra: `n` facce con file di prodotti piatti (cartoline, calamite). */
function carousel(F, G, ids, { r = 0.17, y0 = 0.7, rows = 5, step = 0.17, h = 1.72, metal, faces = 4 } = {}) {
  F.cyl(metal, 0.2, 0.23, 0.03, 0, 0.015, 0, 28);
  F.cyl(metal, 0.018, 0.018, h, 0, h / 2, 0, 12);
  F.cyl(metal, 0.05, 0.05, 0.03, 0, h, 0, 16);
  for (let f = 0; f < faces; f++) {
    const s = F.sub(0, 0, 0, (f * Math.PI * 2) / faces);
    s.box(metal, r * 1.9, rows * step + 0.04, 0.006, 0, y0 + (rows * step) / 2, r - 0.03);
    for (let i = 0; i < rows; i++) {
      s.box(metal, r * 1.9, 0.02, 0.03, 0, y0 + i * step + 0.01, r - 0.012);
      s.put(G, ids[(f + i) % ids.length], 0, y0 + i * step + 0.02, r - 0.006, 0, 1, false, -0.08);
    }
  }
  F.solid(0.5, h, 0.5, 0, h / 2, 0);
}

/** Poltrona da salottino con il suo posto. */
function armchair(S, L, M, x, z, y, facing, fabric) {
  const F = unit(S, L, x, y, z, facing);
  F.box(fabric, 0.8, 0.2, 0.74, 0, 0.28, 0, 0.06);
  F.box(fabric, 0.6, 0.12, 0.62, 0, 0.42, 0.04, 0.05);
  F.geo(fabric, softBox(0.8, 0.56, 0.16, 0.06, 2), 0, 0.62, -0.32, -0.12);
  for (const e of [-1, 1]) F.box(fabric, 0.14, 0.42, 0.74, e * 0.36, 0.42, 0, 0.05);
  for (const u of [-0.3, 0.3]) for (const v of [-0.28, 0.28]) F.cyl(M.black, 0.018, 0.012, 0.18, u, 0.09, v, 8);
  F.solid(0.8, 0.5, 0.74, 0, 0.25, 0);
  F.solid(0.8, 1, 0.16, 0, 0.5, -0.34);
  const b = S.world.addBench('al', S.wx(x), S.base + y, S.base + y + 0.48, S.wz(z), S.wa(facing), 0.6, 'airport');
  b.local = { x, y, z, facing };
  return b;
}

/** Gruppo di poltrone attorno a un tavolino basso, su un tappeto tondo. */
function lounge(A, Z, x, z, y, { fabric, rug, n = 4, turn = 0, crowd = null, r = 1.45 }) {
  const { S, M } = A;
  S.cyl(Z, rug, r + 0.75, r + 0.75, 0.014, x, y + 0.012, z, { seg: 48 });
  S.cyl(Z, M.top, 0.42, 0.42, 0.035, x, y + 0.4, z, { seg: 36 });
  S.cyl(Z, M.black, 0.03, 0.2, 0.39, x, y + 0.2, z, { seg: 20 });
  S.solid(x - 0.3, x + 0.3, y, y + 0.42, z - 0.3, z + 0.3);
  for (let i = 0; i < n; i++) {
    const a = turn + (i * Math.PI * 2) / n, b = armchair(S, Z, M, x + Math.sin(a) * r, z + Math.cos(a) * r, y, a + Math.PI, fabric);
    if (crowd && S.rnd() < 0.45) S.sitOn(crowd, b, 0);
  }
}

/* =====================================================================
   Piano terra: tabacchi ed edicola
   ===================================================================== */
function buildTobacco(A) {
  const { S, M } = A, x0 = 30.2, x1 = 44, zf = -2.6, zb = 8.6, box = { x0, x1, z0: zf, z1: zb, y: 0 }, L = 'f0';
  const base = shopSign('Tabacchi', { sub: 'Giornali · Souvenir · Ricariche', bg: '#12233f' });
  room(A, L, { x0, x1, zf, zb, wallW: false, gaps: [[34.4, 40.4]], sw: 8.4, floor: S.lit(BM.terrazzo(0xd9d3c6, 'tabac'), 0.24), sign: (g, w, h) => {
    base(g, w, h);
    // La «T» delle tabaccherie italiane
    const s = h * 0.74, x = h * 0.3, y = h * 0.13;
    g.fillStyle = '#ffffff'; rr(g, x, y, s, s, s * 0.08); g.fill();
    g.fillStyle = '#12233f'; g.fillRect(x + s * 0.16, y + s * 0.17, s * 0.68, s * 0.17); g.fillRect(x + s * 0.41, y + s * 0.17, s * 0.18, s * 0.66);
  } });
  const Z = S.zone('tob', { ...box, reach: 60 }), G = goods(A, 'tob_g', box);
  const sweets = bottles(['snack', 'biscotti', 'cioccolato', 'caramelle'], 9, 41 + A.cityId.length * 13).map((q) => [q, packWidth(GOOD_KINDS[localGood(q).good.kind].pack)]);
  const wood = S.lit(BM.panelWood(0x8a5f3a, { nx: 1, ny: 1, size: 1.3, key: 'tabw', coat: 0.25 }), 0.32), blue = S.lit(BM.paint(0x1c3a66, { rough: 0.35, coat: 0.5 }), 0.32), pale = S.lit(BM.paint(0xf2efe8, { rough: 0.4, coat: 0.3 }), 0.32);
  // Parete delle sigarette dietro il banco
  const B = unit(S, Z, 37.1, 0, zb - 0.01, Math.PI);
  shelfWall(B, 8.4, { levels: [0.98, 1.24, 1.5, 1.76, 2.02, 2.28], depth: 0.3, mat: pale, back: pale, side: blue, led: M.led, base: 0.92, top: 2.62 });
  const sig = ['sig_a', 'sig_b', 'sig_c', 'sig_d', 'sig_e'];
  [0.98, 1.24, 1.5, 1.76, 2.02, 2.28].forEach((h, i) => fillRow(B, G, [0, 1, 2, 3, 4, 5].map((k) => [sig[(i * 2 + k) % 5], 0.064]), -4.1, 4.1, h, 0.22, { jitter: 0.01 }));
  S.box(Z, blue, x0, 32.9, 0, 3.05, zb - 0.32, zb); S.box(Z, blue, 41.3, x1, 0, 3.05, zb - 0.32, zb);
  // Banco con la cassa
  const C = unit(S, Z, 37.1, 0, 5, Math.PI);
  counter(C, 6.6, { h: 1.05, d: 0.74, body: blue, top: M.top, led: M.led, kick: M.black, slats: wood });
  till(C, M, -0.2, 1.05, -0.04);
  C.geo(wood, new THREE.BoxGeometry(2.5, 0.02, 0.32), 1.85, 1.1, 0.16, 0.42);
  for (let r = 0; r < 3; r++) fillRow(C, G, [['mentine', 0.105], ['barretta', 0.15], ['mentine', 0.105]], 0.62, 3.08, 1.075 + r * 0.043, 0.25 - r * 0.1, { rx: r === 1 ? 0.42 : 0.1, jitter: 0.03 });
  fillRow(C, G, [['candela', 0.09], ['rossetto', 0.07]], -3.1, -1, 1.05, 0.2, { rows: 2, dp: 0.1 });
  const clerk = S.worker(L, { shirt: 0x1c3a66, pants: 0x23262e, sleeves: 'long' }, 37.3, 0, 6.05, Math.PI);
  for (const e of [33.74, 40.4]) S.box(Z, blue, e, e + 0.06, 0, 1.0, 5.3, zb - 0.3, { solid: true });
  // Edicola: gradoni con le copertine in vista lungo la parete ovest
  const N = unit(S, Z, x0 + 0.02, 0, 2.1, Math.PI / 2), mags = ['rivista', 'rivista_b', 'rivista_c', 'rivista_d', 'rivista_e'], nw = 8.4;
  N.box(blue, nw, 0.34, 0.66, 0, 0.17, 0.33, 0.01);
  for (let i = 0; i < 5; i++) {
    const v = 0.56 - i * 0.11, y = 0.36 + i * 0.335;
    N.geo(wood, new THREE.BoxGeometry(nw, 0.33, 0.012), 0, y + 0.165, v - 0.055, -0.14);
    N.box(wood, nw, 0.02, 0.1, 0, y - 0.004, v);
    N.box(pale, nw, 0.05, 0.008, 0, y + 0.02, v + 0.05);
    for (let k = 0; k < 34; k++) N.put(G, mags[(k * 2 + i * 3 + (k > 16 ? 1 : 0)) % 5], -nw / 2 + 0.16 + k * 0.245, y + 0.012, v + 0.006, 0, 1, false, -0.14);
  }
  N.box(blue, nw, 0.36, 0.05, 0, 2.28, 0.05, 0.01);
  S.text('Giornali e riviste', 3, 0.26, x0 + 0.1, 2.28, 2.1, Math.PI / 2, { bg: '#1c3a66', px: 110 });
  N.solid(nw, 2, 0.66, 0, 1, 0.33);
  // Frigorifero delle bevande e scaffale da viaggio lungo la parete est
  const E = unit(S, Z, x1 - 0.02, 0, 5.4, -Math.PI / 2);
  E.box(M.black, 2.4, 2.1, 0.08, 0, 1.05, 0.04);
  for (const e of [-1.17, 0, 1.17]) E.box(M.black, 0.06, 2.1, 0.62, e, 1.05, 0.31);
  E.box(M.black, 2.4, 0.2, 0.62, 0, 0.1, 0.31, 0.01); E.box(M.black, 2.4, 0.26, 0.64, 0, 2.1, 0.32, 0.01);
  S.text('Bevande fresche', 2.2, 0.2, x1 - 0.67, 2.1, 5.4, -Math.PI / 2, { bg: '#0d5c8f', px: 120 });
  for (const e of [-0.585, 0.585]) { E.box(clearGlass(S), 1.1, 1.74, 0.012, e, 1.07, 0.61); E.box(M.steel, 0.025, 0.7, 0.03, e > 0 ? 0.1 : -0.1, 1.1, 0.635, 0.006); }
  for (const h of [0.24, 0.62, 1.0, 1.38, 1.72]) {
    E.box(M.steel, 2.24, 0.012, 0.46, 0, h - 0.006, 0.32);
    E.box(M.led, 2.2, 0.008, 0.016, 0, h + 0.33, 0.55);
    fillRow(E, G, h > 1.2 ? [['hf:limonata', 0.09], ['acqua', 0.085]] : [['acqua', 0.085], ['hf:soda', 0.085], ['acqua', 0.085]], -1.08, 1.08, h, 0.46, { rows: 2, dp: 0.13 });
  }
  E.solid(2.4, 2.2, 0.64, 0, 1.1, 0.32);
  const T = unit(S, Z, x1 - 0.02, 0, 1.2, -Math.PI / 2), snack = goodsOf(A.cityId).filter((q) => !GOOD_KINDS[q.kind].gift).map((q) => [q.id, packWidth(GOOD_KINDS[q.kind].pack)]);
  shelfWall(T, 4.6, { levels: [0.45, 0.88, 1.31, 1.74], depth: 0.36, mat: pale, back: wood, side: blue, led: M.led });
  fillRow(T, G, [['candela', 0.09], ['acqua', 0.09], ['crema_mani', 0.08]], -2.2, 2.2, 0.45, 0.26, { rows: 2 });
  fillRow(T, G, [sweets[2], sweets[5], sweets[7]], -2.2, 2.2, 0.88, 0.24);
  fillRow(T, G, snack.length ? snack : [sweets[0]], -2.2, 2.2, 1.31, 0.22);
  fillRow(T, G, [['mentine', 0.105], ['barretta', 0.15], ['mentine', 0.105]], -2.2, 2.2, 1.74, 0.24, { rx: 0.9 });
  // Gondola al centro e cartoline vicino all'ingresso
  const [ga, gb] = gondola(unit(S, Z, 36.6, 0, 1.5, 0), 3.4, { mat: pale, side: blue, led: M.led, cap: wood });
  for (const [k, f] of [ga, gb].entries()) f.levels.forEach(([h, v], i) => fillRow(f, G, [0, 1, 2].map((j) => sweets[(i * 3 + j + k * 4) % sweets.length]), -1.62, 1.62, h, v - 0.09, { rows: i ? 1 : 2, dp: 0.12 }));
  carousel(unit(S, Z, 41.6, 0, -0.8, 0.3), G, [`post_${A.cityId}`], { metal: M.steel });
  carousel(unit(S, Z, 33.4, 0, -1, 0.7), G, [`post_${A.cityId}`, `mag_${A.cityId}`], { metal: M.steel });
  for (const [x, z, r, st] of [[31.8, 0.6, -Math.PI / 2, 'auto'], [36.4, 4, 0, 'auto'], [42.4, 1.6, Math.PI / 2, 'auto']]) S.person(L, x, 0, z, r, { state: st });
  const act = (game) => { clerk.act('give', 1.6); game.dialogs.shop('airtobacco'); };
  S.spot(37.1, 0, 3.9, 2.6, 'comprare dal tabaccaio', act);
  S.spot(31.6, 0, 2.1, 1.7, 'sfogliare giornali e riviste', act);
  S.spot(42.8, 0, 3.4, 1.7, 'prendere qualcosa per il viaggio', act);
}

/* =====================================================================
   Primo piano: profumeria
   ===================================================================== */
function buildPerfumery(A) {
  const { S, M } = A, x0 = -74.8, x1 = -49, zf = -1, zb = 9.4, y = Y1, h = 3.9, box = { x0, x1, z0: zf, z1: zb, y }, L = 'f1';
  const white = S.lit(BM.paint(0xf6f3ee, { rough: 0.22, coat: 0.8 }), 0.34), gold = PBR.metal(0xd9b47a, { rough: 0.26 }), rose = S.lit(BM.paint(0xe9cfc6, { rough: 0.3, coat: 0.6 }), 0.34);
  room(A, L, { x0, x1, zf, zb, y, h, top: true, deep: BACK_WALL, gaps: [[-66.2, -57.6]], sw: 8, wall: S.lit(BM.plaster(0xefe2da, { key: 'rosa' }), 0.36), band: S.lit(BM.paint(0x19161a, { rough: 0.3, coat: 0.7 }), 0.2),
    floor: S.lit(BM.marble(0xf3f0ea, 0xb4aca4, { key: 'perf', rough: 0.08, size: 2 }), 0.24), sign: shopSign('Essenze', { sub: 'Profumeria e cosmesi', bg: '#19161a', fg: '#f1d9ae', font: 'Georgia, serif', weight: 500 }) });
  const Z = S.zone('perf', { ...box, reach: 58 }), G = goods(A, 'perf_g', box);
  const P = [['profumo_fiori', 0.092], ['profumo_agrumi', 0.085], ['profumo_legni', 0.07]], K = [['crema_mani', 0.07], ['rossetto', 0.062]];
  const levels = [0.62, 1.0, 1.38, 1.76, 2.14];
  const wall = (x, z, ry, w, kind) => {
    const F = unit(S, Z, x, y, z, ry);
    shelfWall(F, w, { levels, depth: 0.3, mat: white, back: rose, side: white, led: M.led, base: 0.52, top: 2.56 });
    F.box(gold, w, 0.03, 0.01, 0, 2.5, 0.315);
    levels.forEach((q, i) => fillRow(F, G, kind === 'k' ? [K[i % 2], K[(i + 1) % 2]] : [P[i % 3], P[(i + 1) % 3]], -w / 2 + 0.06, w / 2 - 0.06, q, 0.2, { rows: 1, jitter: 0.02 }));
    return F;
  };
  // Pareti di fondo e laterali con le mensole retroilluminate; tra una e l'altra pannelli con l'immagine di un profumo
  const poster = (hue, name) => (g, w, hh) => {
    const gr = g.createLinearGradient(0, 0, w, hh);
    gr.addColorStop(0, hue[0]); gr.addColorStop(1, hue[1]);
    g.fillStyle = gr; g.fillRect(0, 0, w, hh);
    g.fillStyle = 'rgba(255,255,255,0.16)';
    for (let i = 0; i < 9; i++) { g.beginPath(); g.ellipse(w * (0.2 + ((i * 37) % 60) / 100), hh * (0.2 + ((i * 23) % 60) / 100), w * 0.22, hh * 0.05, i, 0, 7); g.fill(); }
    const cx = w / 2, cy = hh * 0.55, bw = w * 0.34, bh = hh * 0.34;
    g.fillStyle = 'rgba(255,240,214,0.82)'; rr(g, cx - bw / 2, cy - bh / 2, bw, bh, bw * 0.12); g.fill();
    g.fillStyle = hue[2]; rr(g, cx - bw / 2, cy - bh * 0.12, bw, bh * 0.62, bw * 0.12); g.fill();
    g.fillStyle = '#c9a15a'; g.fillRect(cx - bw * 0.17, cy - bh * 0.72, bw * 0.34, bh * 0.22);
    fitText(g, tr(name), cx, hh * 0.88, w * 0.86, hh * 0.07, { align: 'center', color: '#fff8ea', font: 'Georgia, serif', weight: 500 });
  };
  const ads = [poster(['#e79aa8', '#7c2f5a', '#d8728a'], 'Notte di fiori'), poster(['#f7d679', '#d9762b', '#f2b134'], 'Costa d\'agrumi'), poster(['#5a7a6a', '#1d2b2a', '#8a5a2b'], 'Bosco antico')];
  [-71, -65, -59, -53].forEach((x, i) => {
    wall(x, zb - 0.02, Math.PI, 4.4, i === 3 ? 'k' : 'p');
    if (i < 3) { S.box(Z, gold, x + 2.32, x + 3.68, y + 0.5, y + 2.62, zb - 0.06, zb - 0.02); S.sign(ads[i], 1.28, 2.04, x + 3, y + 1.56, zb - 0.07, Math.PI, { px: 150 }); }
  });
  wall(x0 + 0.02, 4.6, Math.PI / 2, 7.4, 'p');
  wall(x1 - 0.02, 6.2, -Math.PI / 2, 4.4, 'k');
  // Isole: tavoli a gradoni con i flaconi di prova e quello gigante in cima
  for (const [x, z, big] of [[-69.6, 3.2, 'profumo_fiori'], [-54.4, 3.2, 'profumo_agrumi']]) {
    const F = unit(S, Z, x, y, z, 0);
    for (const [w, a, b] of [[2.6, 0, 0.8], [1.7, 0.8, 1.02], [0.9, 1.02, 1.26]]) F.box(white, w, b - a, w * 0.62, 0, (a + b) / 2, 0, 0.02);
    F.box(gold, 2.62, 0.025, 1.63, 0, 0.72, 0); F.box(M.led, 2.5, 0.03, 1.5, 0, 0.03, 0);
    for (const turn of [0, Math.PI]) { const f = F.sub(0, 0, 0, turn); fillRow(f, G, P, -1.2, 1.2, 0.8, 0.68); fillRow(f, G, [K[0], P[1], K[1]], -0.78, 0.78, 1.02, 0.42); }
    F.put(G, big, 0, 1.26, 0, 0.3, 3.4, true);
    F.solid(2.6, 1.2, 1.62, 0, 0.6, 0);
  }
  // Tavolo tondo d'ingresso: il profumo dell'anno sotto una cornice dorata
  const E = unit(S, Z, -62, y, 1.7, 0);
  E.cyl(white, 0.95, 1.0, 0.78, 0, 0.39, 0, 48); E.cyl(gold, 1.0, 1.0, 0.03, 0, 0.795, 0, 48); E.cyl(M.led, 1.0, 1.0, 0.02, 0, 0.02, 0, 48);
  E.cyl(white, 0.42, 0.45, 0.24, 0, 0.92, 0, 40); E.cyl(gold, 0.46, 0.46, 0.02, 0, 0.815, 0, 40);
  E.put(G, 'profumo_fiori', 0, 1.04, 0, Math.PI, 5, true);
  for (let i = 0; i < 24; i++) { const a = (i * Math.PI) / 12; E.put(G, P[i % 3][0], Math.sin(a) * 0.78, 0.81, Math.cos(a) * 0.78, a); }
  E.solid(1.5, 1.2, 1.5, 0, 0.6, 0);
  for (const e of [-1, 1]) E.cyl(gold, 0.022, 0.022, h - 0.1, e * 1.25, (h - 0.1) / 2, 0.02, 14);
  E.geo(gold, new THREE.TorusGeometry(1.25, 0.022, 10, 48, Math.PI), 0, h - 1.4, 0.02);
  // Vetrina: piedistalli con i flaconi grandi
  for (const [x, id, k] of [[-73.4, 'profumo_legni', 3.6], [-71.6, 'profumo_fiori', 4], [-69.8, 'profumo_agrumi', 3.6], [-54, 'profumo_agrumi', 3.6], [-52.2, 'profumo_legni', 4], [-50.4, 'profumo_fiori', 3.6]]) {
    const F = unit(S, Z, x, y, zf + 0.62, Math.PI), hh = k > 3.8 ? 1.05 : 0.8;
    F.box(white, 0.5, hh, 0.5, 0, hh / 2, 0, 0.012); F.box(gold, 0.52, 0.02, 0.52, 0, hh - 0.05, 0);
    F.put(G, id, 0, hh, 0, 0.12, k, true);
    F.solid(0.5, 1.3, 0.5, 0, 0.65, 0);
  }
  // Banco cassa e tavolo del trucco con gli specchi illuminati
  const C = unit(S, Z, -62, y, 5.9, Math.PI);
  counter(C, 4.2, { h: 1.04, d: 0.7, body: white, top: M.top, led: M.led, kick: gold });
  till(C, M, 0.9, 1.04, -0.04);
  fillRow(C, G, [K[1], P[2]], -1.9, -0.3, 1.04, 0.2, { rows: 2 });
  const clerk = S.worker(L, { shirt: 0x17161a, pants: 0x17161a, sleeves: 'long', sex: 'f' }, -62.3, y, 6.95, Math.PI);
  const V = unit(S, Z, x1 - 0.02, y, 1.9, -Math.PI / 2);
  V.box(white, 3.4, 0.08, 0.5, 0, 0.84, 0.25, 0.015); V.box(gold, 3.4, 0.02, 0.51, 0, 0.79, 0.25);
  for (const e of [-1.1, 0, 1.1]) {
    V.geo(M.led, new THREE.TorusGeometry(0.28, 0.022, 10, 40), e, 1.42, 0.05);
    V.geo(PBR.chrome(0xf4f7f9, { rough: 0.03 }), new THREE.CylinderGeometry(0.265, 0.265, 0.012, 40).rotateX(Math.PI / 2), e, 1.42, 0.045);
    V.cyl(rose, 0.17, 0.17, 0.07, e, 0.55, 0.72, 26); V.cyl(M.chrome, 0.02, 0.02, 0.52, e, 0.27, 0.72, 10); V.cyl(M.chrome, 0.18, 0.2, 0.016, e, 0.01, 0.72, 26);
    for (let i = 0; i < 4; i++) V.put(G, 'rossetto', e - 0.24 + i * 0.16, 0.88, 0.32, (i - 1.5) * 0.2);
  }
  V.solid(3.4, 0.9, 0.5, 0, 0.45, 0.25);
  for (const [x, z, r, st] of [[-70.6, 5.2, 0.2, 'auto'], [-63.1, 4.7, 0, 'auto'], [-55.6, 1.4, 0.4, 'phone'], [-50.9, 5.6, Math.PI / 2, 'auto']]) S.person(L, x, y, z, r, { state: st });
  S.worker(L, { shirt: 0x17161a, pants: 0x17161a, sleeves: 'long', sex: 'f' }, -57.2, y, 2.4, 2.8);
  const act = (game) => { clerk.act('give', 1.6); game.dialogs.shop('perfume'); };
  S.spot(-62, y, 4.7, 2.4, 'comprare in profumeria', act);
  for (const [x, z] of [[-69.6, 4.9], [-54.4, 4.9]]) S.spot(x, y, z, 1.9, 'provare i profumi', act);
}

/* =====================================================================
   Primo piano: prodotti tipici della città
   ===================================================================== */
function buildMarket(A) {
  const { S, M } = A, x0 = -48.8, x1 = -14.4, zf = -1, zb = 9.4, y = Y1, h = 3.9, box = { x0, x1, z0: zf, z1: zb, y }, L = 'f1';
  const city = getCity(A.cityId), id = A.cityId, list = goodsOf(id), dishes = menuForCity(id).dishes;
  SHOP_STOCK.airmarket = [...marketStock(id), ...dishes.map((d) => `sf_${d}`)];
  const wood = S.lit(BM.panelWood(0xa67846, { nx: 1, ny: 1, size: 1.4, key: 'mktw', rough: 0.5, coat: 0.15 }), 0.34), dark = S.lit(BM.panelWood(0x4b3121, { nx: 1, ny: 1, size: 1.4, key: 'mktd', coat: 0.25 }), 0.3), accent = S.lit(BM.paint(A.accent || 0x1f6fb5, { rough: 0.4, coat: 0.4 }), 0.3), cream = S.lit(BM.paint(0xf5edda, { rough: 0.5 }), 0.34);
  const plank = S.lit(BM.panelWood(0x8f6a45, { nx: 2, ny: 16, size: 3.2, key: 'mktf', rough: 0.42, coat: 0.3 }), 0.24);
  room(A, L, { x0, x1, zf, zb, y, h, top: true, deep: BACK_WALL, wallW: false, wall: S.lit(BM.plaster(0xeadfc6, { key: 'crema' }), 0.36), floor: plank, gaps: [[-43.4, -37.2], [-33.4, -27.2], [-23, -18]], sw: 13, band: dark, sign: shopSign(`Sapori di ${city.city}`, { icon: 'shop', ic: '#f0b43c', sub: 'Prodotti tipici, ricordi e cucina della città', bg: '#2b1c12', fg: '#fff3dc' }) });
  const Z = S.zone('mkt', { ...box, reach: 60 }), G = goods(A, 'mkt_g', box, 27);
  const W = (g) => packWidth(GOOD_KINDS[g.kind].pack);
  // Parete di fondo: una sezione per ogni specialità, con il nome sopra
  const levels = [0.42, 0.86, 1.3, 1.74];
  list.forEach((g, i) => {
    const x = -45.6 + i * 4.75, F = unit(S, Z, x, y, zb - 0.02, Math.PI);
    shelfWall(F, 4.4, { levels, depth: 0.4, mat: wood, back: dark, side: dark, led: M.led, top: 2.2 });
    levels.forEach((q, k) => fillRow(F, G, k % 2 ? [[g.id, W(g)], [list[(i + 1) % 4].id, W(list[(i + 1) % 4])]] : [[g.id, W(g)]], -2.1, 2.1, q, 0.26, { rows: k === 1 ? 2 : 1, dp: 0.13 }));
    S.sign((c, w, hh) => { c.fillStyle = '#2b1c12'; c.fillRect(0, 0, w, hh); c.strokeStyle = '#c9a15a'; c.lineWidth = hh * 0.05; c.strokeRect(hh * 0.08, hh * 0.08, w - hh * 0.16, hh * 0.84); fitText(c, g.name, w / 2, hh * 0.54, w * 0.88, hh * 0.52, { align: 'center', color: '#fff3dc' }); }, 3.6, 0.5, x, y + 2.52, zb - 0.1, Math.PI, { px: 110 });
    S.box(Z, dark, x - 1.86, x + 1.86, y + 2.24, y + 2.8, zb - 0.09, zb - 0.01);
  });
  // Tavoli di mercato con le cassette inclinate e botti con le bottiglie
  [[-42, 3.4], [-36.2, 3.4], [-30.4, 3.4]].forEach(([x, z], k) => {
    const F = unit(S, Z, x, y, z, 0);
    F.box(dark, 3.2, 0.62, 1.1, 0, 0.31, 0, 0.012); F.box(wood, 3.3, 0.05, 1.24, 0, 0.645, 0, 0.012);
    F.box(wood, 3.1, 0.3, 0.34, 0, 0.82, 0, 0.01);
    for (const turn of [0, Math.PI]) {
      const f = F.sub(0, 0, 0, turn);
      for (let i = 0; i < 4; i++) {
        const g = list[(i + k + (turn ? 2 : 0)) % 4], u = -1.17 + i * 0.78, pw = W(g), nx = Math.max(1, Math.floor(0.68 / pw));
        crate(f, wood, 0.74, 0.44, u, 0.68, 0.38, 0.2);
        for (let a = 0; a < nx; a++) for (let b = 0; b < 2; b++) f.put(G, g.id, u + ((a + 0.5) / nx - 0.5) * 0.68, 0.7 + (b ? 0.034 : 0) , 0.46 - b * 0.17, (S.rnd() - 0.5) * 0.1);
      }
      fillRow(f, G, [[list[k % 4].id, W(list[k % 4])], [list[(k + 2) % 4].id, W(list[(k + 2) % 4])]], -1.5, 1.5, 0.97, 0.09);
    }
    F.solid(3.2, 1, 1.2, 0, 0.5, 0);
    for (const e of [-1, 1]) pendant(S, Z, M, x + e * 0.8, y + 2.25, z, y + h - 0.06, { shade: accent, r: 0.2, h: 0.2, led: M.led });
  });
  const wine = bottles(['vino', 'birra', 'liquore'], 1, 7).concat(list.filter((g) => ['vino', 'birra', 'liquore', 'olio', 'bibita'].includes(g.kind)).map((g) => g.id)).pop();
  const hoop = PBR.metal(0x5a5f66, { rough: 0.45 });
  for (const [x, z] of [[-46.9, 0.9], [-25.4, 1.3]]) {
    const F = unit(S, Z, x, y, z, 0.3), pts = [];
    for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector2(0.27 + Math.sin(t * Math.PI) * 0.075, t * 0.86)); }
    F.geo(wood, new THREE.LatheGeometry(pts, 26), 0, 0, 0); F.cyl(wood, 0.26, 0.26, 0.02, 0, 0.85, 0, 26);
    for (const q of [0.08, 0.24, 0.62, 0.78]) F.geo(hoop, new THREE.CylinderGeometry(0.277 + Math.sin((q / 0.86) * Math.PI) * 0.076, 0.277 + Math.sin(((q - 0.04) / 0.86) * Math.PI) * 0.076, 0.04, 26, 1, true), 0, q, 0);
    for (let i = 0; i < 6; i++) { const a = i * 1.047; F.put(G, wine, Math.sin(a) * 0.15, 0.862, Math.cos(a) * 0.15, a * 0.4); }
    F.solid(0.6, 0.9, 0.6, 0, 0.45, 0);
  }
  // Angolo dei ricordi: lavagna magnetica, teca illuminata con le miniature, cartoline
  const V = unit(S, Z, x0 + 0.03, y, 4.9, Math.PI / 2);
  V.box(M.steel, 3.6, 1.5, 0.03, 0, 1.5, 0.02, 0.008); V.box(dark, 3.72, 1.62, 0.02, 0, 1.5, 0.008);
  for (let i = 0; i < 9; i++) for (let j = 0; j < 28; j++) if ((i * 7 + j * 5) % 9) V.put(G, `mag_${id}`, -1.66 + j * 0.123, 0.81 + i * 0.158, 0.043, 0, 1.55, false);
  S.text('Ricordi della città', 3, 0.3, x0 + 0.05, y + 2.52, 4.9, Math.PI / 2, { bg: '#2b1c12', fg: '#fff3dc', px: 110 });
  V.box(dark, 3.6, 0.5, 0.4, 0, 0.25, 0.22, 0.01); V.solid(3.6, 0.6, 0.42, 0, 0.3, 0.22);
  fillRow(V, G, [[`post_${id}`, 0.17]], -1.7, 1.7, 0.5, 0.3, { rows: 3, dp: 0.07, rx: -0.25 });
  carousel(unit(S, Z, -44.6, y, 0.6, 0.4), G, [`post_${id}`], { metal: M.steel });
  carousel(unit(S, Z, -34.6, y, 0.1, 0.9), G, [`post_${id}`, `mag_${id}`], { metal: M.steel });
  const T = unit(S, Z, -47.4, y, 8, 2.3);
  T.box(dark, 0.9, 0.9, 0.9, 0, 0.45, 0, 0.012);
  for (const q of [0.9, 1.26, 1.62, 1.98]) { T.box(q > 1.9 || q < 1 ? dark : clearGlass(S), 0.88, 0.02, 0.88, 0, q, 0); if (q < 1.9) for (const e of [-0.22, 0.22]) for (const f of [-0.2, 0.2]) T.put(G, `mini_${id}`, e, q + 0.012, f, 0, 1.25, true); }
  for (const e of [-0.43, 0.43]) for (const f of [-0.43, 0.43]) T.box(M.steel, 0.02, 1.1, 0.02, e, 1.44, f);
  for (const [w, d, u, v] of [[0.88, 0.006, 0, 0.44], [0.006, 0.88, 0.44, 0], [0.006, 0.88, -0.44, 0]]) T.box(clearGlass(S), w, 1.06, d, u, 1.43, v);
  T.box(M.led, 0.7, 0.012, 0.7, 0, 1.965, 0); T.solid(0.9, 2, 0.9, 0, 1, 0);
  // Cucina della città: vetrina calda con i piatti da asporto, tendone a righe, cassa
  const cz = 5.4, D = (k) => `hf:${dishes[k % dishes.length]}`;
  const flat = [[D(0), 3, 2], [D(1), 3, 2], [D(2), 3, 2]], up = [[D(3), 3, 1], [D(4), 3, 1], [D(1), 3, 1]];
  const kit = { body: wood, steel: M.steel, glass: M.rail, led: M.led, top: M.top, slats: dark };
  for (const [x, sets] of [[-22.6, [flat, up]], [-19.9, [up.map((q) => [q[0], 3, 2]), flat.map((q) => [q[0], 3, 1])]]]) { const F = unit(S, Z, x, y, cz, Math.PI); trays(F, G, M, M.steel, 2.6, glassCase(F, 2.6, kit), sets); }
  const C = unit(S, Z, -16.5, y, cz, Math.PI);
  counter(C, 3.9, { h: 1.04, d: 0.74, body: wood, top: M.top, led: M.led, kick: M.black, slats: dark });
  till(C, M, 0.4, 1.04, -0.04);
  fillRow(C, G, [[list[0].id, W(list[0])], [`mini_${id}`, 0.15]], -1.8, -0.4, 1.04, 0.18);
  for (let i = 0; i < 22; i++) { const g = new THREE.BoxGeometry(0.44, 0.02, 1.15); S.add(Z, i % 2 ? cream : accent, g, -23.96 + i * 0.44, y + 2.74, cz - 0.55, -0.34); S.add(Z, i % 2 ? cream : accent, new THREE.CylinderGeometry(0.22, 0.22, 0.02, 20, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(-Math.PI / 2), -23.96 + i * 0.44, y + 2.55, cz - 1.1); }
  for (const x of [-24.1, -14.6]) S.box(Z, dark, x - 0.05, x + 0.05, y, y + 2.95, cz - 0.05, cz + 0.05);
  S.box(Z, dark, -24.1, -24.0, y, y + 1, cz + 0.4, zb, { solid: true });
  const cook = S.worker(L, { shirt: 0xf4f4f1, pants: 0x30343c, sleeves: 'long', uniform: 'waiter' }, -21.3, y, cz + 1.05, Math.PI), clerk = S.worker(L, { shirt: 0x7d3b22, pants: 0x2a2d33, sleeves: 'long' }, -16.9, y, cz + 1.05, Math.PI);
  for (const [x, z, r, st] of [[-40.6, 5.2, Math.PI, 'auto'], [-45.9, 4.2, -1.2, 'auto'], [-31, 7.4, 0, 'auto'], [-21, 3.9, 0.1, 'auto'], [-17.2, 3.9, 0, 'phone'], [-28.6, 1.2, 0.5, 'auto']]) S.person(L, x, y, z, r, { state: st });
  const act = (who) => (game) => { who.act('give', 1.6); game.dialogs.shop('airmarket'); };
  S.spot(-16.5, y, 4.2, 2.1, 'comprare prodotti tipici', act(clerk));
  S.spot(-21.2, y, 4.2, 2.1, 'ordinare un piatto tipico', act(cook));
  for (const x of [-43.2, -38.4, -33.7]) S.spot(x, y, 7.9, 2, 'scegliere un prodotto tipico', act(clerk));
  S.spot(-47.2, y, 4.9, 1.6, 'scegliere un ricordo della città', act(clerk));
}

/* =====================================================================
   Primo piano: caseificio
   ===================================================================== */
function buildDairy(A) {
  const { S, M } = A, x0 = 35.4, x1 = 57, zf = -1, zb = 9.4, y = Y1, h = 3.9, box = { x0, x1, z0: zf, z1: zb, y }, L = 'f1';
  const tile = S.lit(BM.checker(0xf6f6f1, 0xeef1ee, { size: 0.5, key: 'latte' }), 0.36), blue = S.lit(BM.paint(0x2f6f9c, { rough: 0.35, coat: 0.5 }), 0.32), wood = S.lit(BM.panelWood(0xb98d5c, { nx: 1, ny: 1, size: 1.4, key: 'casw', rough: 0.55, coat: 0.1 }), 0.34);
  const stone = S.lit(BM.marble(0xf1f1ee, 0x9fa3a6, { key: 'carrara', n: 1, joint: 0, rough: 0.12 }), 0.26), steel = M.steel, copper = PBR.metal(0xc4713f, { rough: 0.24 });
  room(A, L, { x0, x1, zf, zb, y, h, top: true, deep: BACK_WALL, wallW: false, wall: null, gaps: [[41.8, 50.4]], sw: 9.4, band: blue, floor: S.lit(BM.checker(0xeeeae0, 0x8fb0c4, { size: 1.6, key: 'casf' }), 0.24), sign: shopSign('La Bottega del Latte', { sub: 'Caseificio artigianale', bg: '#2f6f9c' }) });
  const Z = S.zone('dairy', { ...box, reach: 58 }), G = goods(A, 'dairy_g', box);
  S.box(Z, tile, x0 + 0.01, x1 - 0.01, y, y + h - 0.06, zb - 0.03, zb - 0.005);
  // Forme di formaggio sugli assi di stagionatura
  const rind = S.lit(BM.paint(0xc8923f, { rough: 0.55 }), 0.34), rind2 = S.lit(BM.paint(0xe3bf74, { rough: 0.5 }), 0.34);
  const B = unit(S, Z, 46.2, y, zb - 0.04, Math.PI), bw = 13.6;
  const wheel = new THREE.LatheGeometry([[0, 0], [0.19, 0], [0.215, 0.02], [0.225, 0.09], [0.215, 0.16], [0.19, 0.18], [0, 0.18]].map(([a, b]) => new THREE.Vector2(a, b)), 32);
  for (const q of [0.98, 1.4, 1.82, 2.24]) {
    B.box(wood, bw, 0.05, 0.5, 0, q - 0.025, 0.26, 0.008);
    B.box(M.led, bw - 0.2, 0.01, 0.02, 0, q - 0.055, 0.48);
    for (let u = -bw / 2 + 0.34; u < bw / 2 - 0.2; u += 0.52) {
      const two = S.rnd() < 0.42 && q < 2.1;
      B.geo(S.rnd() < 0.7 ? rind : rind2, wheel.clone(), u + (S.rnd() - 0.5) * 0.03, q, 0.26, 0, S.rnd() * 6);
      if (two) B.geo(rind, wheel.clone(), u, q + 0.182, 0.26, 0, S.rnd() * 6);
    }
  }
  for (let u = -bw / 2; u <= bw / 2 + 0.01; u += bw / 5) B.box(wood, 0.07, 2.6, 0.5, u, 1.3, 0.26);
  B.box(steel, bw, 0.9, 0.62, 0, 0.45, 0.32, 0.01); B.box(stone, bw + 0.05, 0.035, 0.66, 0, 0.915, 0.33, 0.008);
  // Banco: quattro vetrine refrigerate con le ciotole
  const kit = { body: tile, steel, glass: M.rail, led: M.ledCool, top: stone, slats: null };
  const bowl = (F, u, h0, v, r, id, n, k = 1) => {
    F.geo(blue, new THREE.LatheGeometry([[0.0, 0], [r * 0.55, 0], [r * 0.92, 0.045], [r, 0.08], [r * 0.96, 0.08], [r * 0.86, 0.045], [r * 0.5, 0.012], [0, 0.012]].map(([a, b]) => new THREE.Vector2(a, b)), 32), u, h0, v);
    for (let i = 0; i < n; i++) { const a = i * 2.4, q = i ? r * 0.52 : 0; F.put(G, id, u + Math.cos(a) * q, h0 + 0.022 + (i > 4 ? 0.035 : 0), v + Math.sin(a) * q, a, k); }
  };
  [40.2, 42.9, 45.6, 48.3].forEach((x, i) => {
    const F = unit(S, Z, x, y, 4.8, Math.PI), lv = glassCase(F, 2.66, { ...kit, h: 1.3 });
    const [low, up] = lv;
    if (i % 2 === 0) {
      for (let k = 0; k < 4; k++) bowl(F, -0.96 + k * 0.64, low[0], low[1], 0.27, k % 2 ? 'burrata' : 'mozzarella', k % 2 ? 5 : 7);
      for (let k = 0; k < 6; k++) F.put(G, 'provola', -1.05 + k * 0.42, up[0], up[1], k * 0.5, 1);
    } else {
      F.box(wood, 2.4, 0.02, 0.52, 0, low[0] + 0.01, low[1], 0.006);
      for (let k = 0; k < 9; k++) for (let j = 0; j < 2; j++) F.put(G, 'parmigiano', -1.05 + k * 0.262, low[0] + 0.02, low[1] + 0.12 - j * 0.24, 0.3 + j * 0.4, 1.7);
      for (let k = 0; k < 4; k++) bowl(F, -0.9 + k * 0.6, up[0], up[1], 0.17, 'mozzarella', 4, 0.8);
    }
    for (let k = 0; k < 4; k++) { F.box(M.black, 0.1, 0.065, 0.004, -0.96 + k * 0.64, low[0] + 0.06, 0.39); F.box(M.white, 0.092, 0.057, 0.005, -0.96 + k * 0.64, low[0] + 0.06, 0.3905); }
  });
  const C = unit(S, Z, 51.4, y, 4.8, Math.PI);
  counter(C, 3.4, { h: 1.04, d: 0.76, body: tile, top: stone, led: M.led, kick: blue });
  till(C, M, 0.9, 1.04, -0.04);
  C.box(wood, 0.62, 0.03, 0.4, -0.7, 1.055, 0.04, 0.008); // tagliere con gli assaggi
  C.geo(rind, new THREE.LatheGeometry([[0, 0], [0.19, 0], [0.215, 0.02], [0.225, 0.09], [0.215, 0.16], [0.19, 0.18], [0, 0.18]].map(([a, b]) => new THREE.Vector2(a, b)), 32, 0, Math.PI * 1.6), -0.78, 1.07, 0.02);
  for (let k = 0; k < 4; k++) C.put(G, 'parmigiano', -0.52 + (k % 2) * 0.09, 1.071, 0.12 - Math.floor(k / 2) * 0.1, k, 1.2);
  // Caciocavalli e provole appesi alle aste sopra il banco
  S.box(Z, steel, 39.2, 49.6, y + 2.6, y + 2.63, 4.98, 5.01);
  for (const x of [39.4, 42.8, 46.2, 49.4]) S.cyl(Z, steel, 0.012, 0.012, h - 2.66, x, y + (h + 2.6) / 2, 4.995, { seg: 8 });
  const cord = PBR.fabric(0xcdb98a, { rough: 0.95 });
  for (let i = 0; i < 27; i++) {
    const x = 39.55 + i * 0.37, l = 0.16 + (i % 3) * 0.05;
    S.cyl(Z, cord, 0.003, 0.003, l, x, y + 2.6 - l / 2, 4.995, { seg: 5 });
    G.put(i % 3 === 1 ? 'hang:provola' : 'hang:caciocavallo', x, y + 2.6 - l, 4.995, i * 1.7, 1.25);
  }
  // Tino di rame e bidoni del latte in vetrina
  const T = unit(S, Z, 38.4, y, 1.1, 0);
  T.geo(copper, new THREE.LatheGeometry([[0.05, 0], [0.4, 0.05], [0.62, 0.28], [0.68, 0.6], [0.7, 0.9], [0.74, 0.92], [0.74, 0.95], [0.68, 0.95], [0.66, 0.6], [0.58, 0.3], [0.05, 0.12]].map(([a, b]) => new THREE.Vector2(a, b)), 44), 0, 0.16, 0);
  T.cyl(M.white, 0.655, 0.655, 0.01, 0, 0.98, 0, 40); T.cyl(M.black, 0.34, 0.42, 0.18, 0, 0.09, 0, 30);
  for (const e of [-1, 1]) T.geo(copper, new THREE.TorusGeometry(0.09, 0.014, 8, 20, Math.PI), e * 0.75, 0.9, 0, 0, Math.PI / 2, (-e * Math.PI) / 2);
  T.solid(1.3, 1.1, 1.3, 0, 0.55, 0);
  const churn = new THREE.LatheGeometry([[0, 0], [0.17, 0], [0.18, 0.02], [0.18, 0.4], [0.16, 0.47], [0.1, 0.53], [0.1, 0.6], [0.125, 0.62], [0.125, 0.65], [0.06, 0.67], [0, 0.67]].map(([a, b]) => new THREE.Vector2(a, b)), 30);
  for (const [x, z] of [[52.4, 0.1], [53, 0.5], [53.2, -0.1], [55.4, 0.3]]) { const F = unit(S, Z, x, y, z, x * 3); F.geo(steel, churn.clone(), 0, 0, 0); for (const e of [-1, 1]) F.geo(steel, new THREE.TorusGeometry(0.05, 0.009, 6, 14, Math.PI), e * 0.15, 0.47, 0, 0, 0, (-e * Math.PI) / 2); F.solid(0.34, 0.66, 0.34, 0, 0.33, 0); }
  // Assaggi: due tavolini alti; cartello con la lavorazione
  for (const [x, z] of [[54.8, 3.4], [54.8, 6.2]]) cafeTable(S, Z, M, x, z, y, { n: 2, top: stone, pad: PBR.leather(0x2f6f9c), turn: 0.3, prefix: 'ac' });
  S.sign((g, w, hh) => {
    g.fillStyle = '#f4efe2'; g.fillRect(0, 0, w, hh); g.fillStyle = '#2f6f9c'; g.fillRect(0, 0, w, hh * 0.2);
    fitText(g, tr('Dal latte alla forma'), w / 2, hh * 0.105, w * 0.9, hh * 0.12, { align: 'center' });
    [['1', 'Latte fresco di stalla'], ['2', 'Cagliata nel tino di rame'], ['3', 'Filatura a mano in acqua calda'], ['4', 'Stagionatura sulle assi di legno']].forEach(([n, t], i) => {
      const yy = hh * (0.32 + i * 0.18);
      g.fillStyle = '#2f6f9c'; g.beginPath(); g.arc(w * 0.12, yy, hh * 0.06, 0, 7); g.fill();
      fitText(g, n, w * 0.12, yy + 1, hh * 0.1, hh * 0.08, { align: 'center' });
      fitText(g, tr(t), w * 0.22, yy + 1, w * 0.72, hh * 0.075, { color: '#22384a', font: '"Inter", sans-serif', weight: 600 });
    });
  }, 2.1, 1.5, x1 - 0.03, y + 1.85, 4.8, -Math.PI / 2, { px: 170 });
  const cheese = S.worker(L, { shirt: 0xf6f6f2, pants: 0xf0f0ec, sleeves: 'long', uniform: 'waiter' }, 45.2, y, 5.9, Math.PI);
  S.worker(L, { shirt: 0xf6f6f2, pants: 0x2f6f9c, sleeves: 'long', uniform: 'waiter', sex: 'f' }, 51, y, 5.9, Math.PI);
  for (const [x, z, r] of [[44.4, 3.5, 0.1], [47.6, 3.4, -0.1]]) S.person(L, x, y, z, r, {});
  const act = (game) => { cheese.act('give', 1.6); game.dialogs.shop('cheese'); };
  S.spot(42, y, 3.6, 2.2, 'comprare al caseificio', act);
  S.spot(46.6, y, 3.6, 2.2, 'comprare al caseificio', act);
  S.spot(51.2, y, 3.6, 2, 'comprare al caseificio', act);
}

/* =====================================================================
   Toilette e salottini
   ===================================================================== */
function buildToilets(A, x0, x1) {
  const { S, M } = A, y = Y1, zf = -1, h = 3.9, L = 'f1', n = x1 - x0 > 8.2 ? 3 : 2, w = (x1 - x0) / n;
  const tile = S.lit(BM.checker(0xe9edef, 0xdfe5e8, { size: 0.6, key: 'wc' }), 0.34), door = S.lit(BM.paint(0x39424c, { rough: 0.35, coat: 0.5 }), 0.26);
  S.box(L, M.whiteIn, x0 - 0.2, x1 + 0.2, y + h, y + h + 0.12, zf - 0.12, BACK_WALL);
  S.box(L, M.black, x0 - 0.2, x1 + 0.2, y + 2.7, y + h, zf - 0.12, zf + 0.12);
  S.sign(wayfinding([{ icon: 'wc', text: 'Toilette' }]), Math.min(5, x1 - x0 - 1), 0.72, (x0 + x1) / 2, y + 3.3, zf - 0.13, Math.PI, { px: 104 });
  S.box(L, M.led, x0, x1, y + 2.67, y + 2.7, zf - 0.08, zf + 0.08);
  S.solid(x0 - 0.2, x1 + 0.2, y, y + h, zf + 0.9, BACK_WALL);
  S.cam(x0 - 0.2, x1 + 0.2, y, y + h, zf - 0.1, BACK_WALL);
  const kinds = n === 3 ? ['Donne', 'Famiglie', 'Uomini'] : ['Donne', 'Uomini'];
  for (let i = 0; i <= n; i++) { const x = x0 + w * i, a = i === 0 ? x0 - 0.2 : x - 0.5, b = i === n ? x1 + 0.2 : x + 0.5; S.box(L, M.slats, a, b, y, y + 2.7, zf - 0.06, zf + 0.9, { solid: true }); }
  kinds.forEach((k, i) => {
    const cx = x0 + w * (i + 0.5), hw = w / 2 - 0.5;
    S.box(L, tile, cx - hw, cx + hw, y, y + 2.7, zf + 0.86, zf + 0.92);
    S.box(L, door, cx - 0.52, cx + 0.52, y, y + 2.16, zf + 0.82, zf + 0.87);
    S.box(L, M.steel, cx - 0.56, cx + 0.56, y + 2.16, y + 2.2, zf + 0.8, zf + 0.88);
    S.box(L, M.steel, cx + 0.36, cx + 0.42, y + 0.85, y + 1.35, zf + 0.79, zf + 0.82);
    S.box(L, M.led, cx - hw + 0.1, cx + hw - 0.1, y + 2.62, y + 2.66, zf + 0.5, zf + 0.56);
    S.sign((g, pw, ph) => {
      g.fillStyle = '#15181d'; g.fillRect(0, 0, pw, ph);
      const c = '#ffc72e', X = pw / 2, person = (cx0, skirt, s) => {
        g.fillStyle = c; g.beginPath(); g.arc(cx0, ph * 0.2, ph * 0.075 * s, 0, 7); g.fill();
        g.beginPath();
        if (skirt) { g.moveTo(cx0 - ph * 0.06 * s, ph * 0.3); g.lineTo(cx0 + ph * 0.06 * s, ph * 0.3); g.lineTo(cx0 + ph * 0.15 * s, ph * 0.56); g.lineTo(cx0 - ph * 0.15 * s, ph * 0.56); g.closePath(); g.fill(); } else g.fillRect(cx0 - ph * 0.09 * s, ph * 0.3, ph * 0.18 * s, ph * 0.26);
        for (const e of [-1, 1]) g.fillRect(cx0 + e * ph * 0.045 * s - ph * 0.032 * s, ph * 0.55, ph * 0.064 * s, ph * 0.17);
      };
      if (k === 'Famiglie') { person(X - ph * 0.22, true, 0.9); person(X + ph * 0.2, false, 0.9); person(X, true, 0.55); } else person(X, k === 'Donne', 1.15);
      fitText(g, tr(k), X, ph * 0.87, pw * 0.9, ph * 0.14, { align: 'center' });
    }, 0.62, 0.72, cx, y + 1.62, zf + 0.81, Math.PI, { px: 200, key: `wc${k}` });
  });
}

function buildLounges(A) {
  const { S, M } = A, L = 'f1', wool = S.lit(PBR.fabric(0x5a7488, { rough: 0.95 }).clone(), 0.3), sand = S.lit(PBR.fabric(0xb9a083, { rough: 0.95 }).clone(), 0.3), rug = S.lit(BM.carpet(0x46586a, { key: 'rugA' }), 0.28), rug2 = S.lit(BM.carpet(0x8a6a4a, { key: 'rugB' }), 0.28);
  // Primo piano, ala est: salotto di lettura accanto al caseificio
  const x0 = 67.2, x1 = 83.6, y = Y1, Z = S.zone('sal1', { x0, x1, z0: -1, z1: BACK_WALL, y, reach: 60 });
  S.box(L, S.lit(BM.carpet(0x6d7d8a, { key: 'rugC' }), 0.26), x0, x1, y, y + 0.012, -0.6, BACK_WALL - 0.12);
  for (const [cx, cz, f, r, t] of [[71, 3, wool, rug, 0.4], [77.6, 2.6, sand, rug2, 0], [74.4, 9.4, sand, rug2, 0.8], [80.6, 8.6, wool, rug, 0.2]]) lounge(A, Z, cx, cz, y, { fabric: f, rug: r, turn: t, crowd: L });
  for (const [px, pz] of [[68.2, 0.2], [82.6, 0.2], [68.2, 13.6], [82.6, 13.4], [77.4, 6]]) S.plant(Z, px, pz, y, { pot: M.pot, leaf: M.leaf, trunk: M.trunk, h: 2.4 });
  // Libreria con le riviste e colonnine per ricaricare il telefono
  const B = unit(S, Z, 75.4, y, BACK_WALL - 0.14, Math.PI), G = goods(A, 'sal1_g', { x0, x1, z0: -1, z1: BACK_WALL, y }), wood = S.lit(BM.panelWood(0x8a6440, { nx: 1, ny: 1, size: 1.4, key: 'salw' }), 0.32);
  shelfWall(B, 9, { levels: [0.5, 0.95, 1.4, 1.85], depth: 0.34, mat: wood, back: wood, side: M.black, led: M.led });
  [0.5, 0.95, 1.4, 1.85].forEach((q, i) => fillRow(B, G, [[['rivista', 0.23], ['rivista_c', 0.23], ['rivista_e', 0.23]], [['rivista_b', 0.23], ['rivista_d', 0.23]], [['rivista_e', 0.23], ['rivista', 0.23]], [['rivista_c', 0.23], ['rivista_b', 0.23]]][i], -4.3, 4.3, q, 0.2, { rx: -0.12 }));
  for (const [px, pz] of [[74.3, 5.4], [70, 12.6]]) {
    const F = unit(S, Z, px, y, pz, 0);
    F.cyl(M.white, 0.24, 0.28, 0.06, 0, 0.03, 0, 28); F.cyl(M.steel, 0.04, 0.04, 1, 0, 0.5, 0, 14); F.cyl(M.top, 0.3, 0.3, 0.035, 0, 1.02, 0, 32); F.cyl(M.led, 0.305, 0.305, 0.012, 0, 0.995, 0, 32);
    for (let i = 0; i < 4; i++) { const s = F.sub(0, 0, 0, (i * Math.PI) / 2); s.box(M.black, 0.08, 0.05, 0.006, 0, 0.94, 0.045); }
    F.solid(0.5, 1.04, 0.5, 0, 0.52, 0);
  }
  S.sign(wayfinding([{ icon: 'info', text: 'Sala lettura', sub: 'Silenzio, per favore · ricarica gratuita' }]), 4.6, 0.62, 75.4, y + 2.75, BACK_WALL - 0.16, Math.PI, { px: 110 });
  // Secondo piano: salotto panoramico tra il ristorante e la terrazza
  const Y = Y2, Q = S.zone('sal2', { x0: -39, x1: -16, z0: 10, z1: 26, y: Y, reach: 60 });
  for (const [cx, cz, f, r, t] of [[-34.4, 21.4, sand, rug2, 0.3], [-28.6, 21, wool, rug, 0], [-21.2, 21.4, sand, rug2, 0.6], [-31.6, 13.6, wool, rug, 0.78], [-20.4, 13.8, sand, rug2, 0.2]]) lounge(A, Q, cx, cz, Y, { fabric: f, rug: r, turn: t, crowd: 'f2' });
  for (const [px, pz] of [[-38.4, 11.4], [-26, 11.6], [-25.2, 24.8], [-17.4, 24.8], [-16.8, 11.4]]) S.plant(Q, px, pz, Y, { pot: M.pot, leaf: M.leaf, trunk: M.trunk, h: 2.5 });
}

/** Costruisce tutti i negozi dell'aerostazione. */
export function buildAirShops(A) {
  buildTobacco(A);
  buildAirBar(A, room, goods);
  buildToilets(A, -83.6, -75);
  buildPerfumery(A);
  buildMarket(A);
  buildDairy(A);
  buildToilets(A, 57.2, 67);
  buildLounges(A);
  buildAirRestaurant(A, goods);
}
