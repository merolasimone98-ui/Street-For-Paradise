// Bar e ristorante dell'aeroporto (airport.js, airshops.js).
// - Caffè Partenze (piano terra): banco con vetrine di dolci e panini, macchine del caffè, tavolini; si ordina e si
//   consuma sul posto con il gesto completo di meal.js, oppure da asporto.
// - Ristorante Orizzonte (secondo piano, vista sulla pista): cucina a vista, tavoli veri, servizio al tavolo con lo stesso
//   RestaurantService dei ristoranti in città (menù con i piatti tipici della città in cui ti trovi).
import * as THREE from 'three';
import { BM, shopSign, fitText } from './bigmat.js';
import { PBR, softBox } from './pbrtex.js';
import { unit, shelfWall, counter, glassCase, tray, chair, cafeTable, stool, espresso, till, pendant, fillRow } from './shopkit.js';
import { ITEMS, MENUS, DRINKS, registerPrices } from './items.js';
import { goodsOf } from './localgoods.js';
import { menuForCity, dishInfo } from './streetfood.js';
import { CITIES, formatMoney } from './birthdata.js';
import { AIRPORT } from './airportdata.js';
import { audio } from './audio.js';
import { tr } from './i18n.js';

const Y2 = AIRPORT.F * 2;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Bottiglie da esporre: vini e liquori tipici di città diverse (ordine fisso per ogni aeroporto). */
export function bottles(kinds, n, seed) {
  const all = CITIES.flatMap((c) => goodsOf(c.id).filter((g) => kinds.includes(g.kind)));
  const out = [];
  for (let i = 0; i < n && all.length; i++) { seed = (seed * 48271 + 11) % 2147483647; out.push(all.splice(seed % all.length, 1)[0].id); }
  return out;
}

/** Vassoi nelle vetrine: sets[ripiano] = [[id, colonne, file, giro, scala]…], uno accanto all'altro con il cartellino. */
export function trays(F, G, M, mat, w, levels, sets) {
  sets.forEach((row, i) => {
    const [h, v] = levels[i], tw = (w - 0.14) / row.length, d = i ? 0.3 : 0.5;
    row.forEach(([id, nx, nz, turn = 0, k = 1], j) => {
      const u = -w / 2 + 0.07 + tw * (j + 0.5);
      tray(F, mat, tw - 0.03, d, u, h, v);
      for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) F.put(G, id, u + ((a + 0.5) / nx - 0.5) * (tw - 0.07), h + 0.013, v + ((b + 0.5) / nz - 0.5) * (d - 0.06), turn + (F.S.rnd() - 0.5) * 0.12, k);
      F.box(M.black, 0.075, 0.048, 0.004, u, h + 0.036, v + d / 2 + 0.012);
      F.box(M.white, 0.068, 0.041, 0.005, u, h + 0.036, v + d / 2 + 0.0125);
    });
  });
}

/* =====================================================================
   Caffè Partenze (piano terra)
   ===================================================================== */
/** Lavagna luminosa con i prezzi. */
const priceBoard = (title, rows) => (g, w, h) => {
  g.fillStyle = '#17120e';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#8d6a3a';
  g.lineWidth = h * 0.012;
  g.strokeRect(h * 0.03, h * 0.03, w - h * 0.06, h * 0.94);
  fitText(g, tr(title), w / 2, h * 0.15, w * 0.86, h * 0.15, { align: 'center', color: '#f0cf95' });
  rows.forEach(([n, p], i) => {
    const y = h * (0.34 + (i * 0.56) / Math.max(1, rows.length - 1));
    fitText(g, tr(n), w * 0.07, y, w * 0.62, h * 0.094, { weight: 500, font: '"Inter", sans-serif', color: '#f6f1e6' });
    fitText(g, formatMoney(p), w * 0.93, y, w * 0.24, h * 0.1, { align: 'right', color: '#ffd98a' });
  });
};

const BAR_SWEET = ['cornetto', 'sfogliatella', 'cannolo', 'bigne', 'baba', 'zeppola', 'tiramisu', 'pastiera'];
const BAR_SAVOURY = ['panino', 'pizza_trancio', 'barretta'];

export function buildAirBar(A, room, goods) {
  const { S, M } = A, x0 = 44.2, x1 = 83.6, zf = -2.6, zb = 8.6, box = { x0, x1, z0: zf, z1: zb, y: 0 };
  const floor = S.lit(BM.checker(0xece6d8, 0x4a4038, { size: 1.8, key: 'caffe' }), 0.24);
  room(A, 'f0', { x0, x1, zf, zb, h: 5.05, floor, wallW: false, wallE: false, gaps: [[49.2, 55.4], [60.2, 67.6], [72.6, 78.8]], sw: 13, sign: shopSign('Caffè Partenze', { icon: 'coffee', ic: '#f0b43c', sub: 'Colazioni, panini e aperitivi', bg: '#2a1a12' }) });
  const Z = S.zone('bar', { ...box, reach: 62 }), G = goods(A, 'bar_g', box, 27);
  const wood = S.lit(BM.panelWood(0x6d4529, { nx: 1, ny: 1, size: 1.3, key: 'barw', coat: 0.35 }), 0.3);
  const slats = S.lit(BM.slats(0x7d5232, { key: 'bars', vertical: true, size: 1 }), 0.32);
  const stone = S.lit(BM.marble(0x2c4438, 0xa9bcae, { key: 'verde', n: 1, joint: 0, rough: 0.1, strength: 0.8 }), 0.22);
  const tile = S.lit(BM.paint(0xf0eadc, { rough: 0.22, coat: 0.7 }), 0.3);
  const brass = PBR.brass(), red = PBR.leather(0x7d2a24), steel = M.steel, K = { body: wood, steel, glass: M.rail, led: M.led, top: stone, slats };
  // Parete di fondo: boiserie, piastrelle dietro il banco, mensole con le bottiglie
  S.box('f0', slats, x0, x1, 0, 5.05, zb - 0.07, zb - 0.01);
  S.box(Z, tile, 54.4, 74.1, 0.95, 1.62, zb - 0.11, zb - 0.07);
  const B = unit(S, Z, 64.25, 0, zb - 0.08, Math.PI);
  counter(unit(S, Z, 64.25, 0, zb - 0.42, Math.PI), 19.4, { h: 0.95, d: 0.62, body: wood, top: stone, kick: M.black });
  for (const y of [1.72, 2.2, 2.68]) {
    B.box(wood, 11, 0.04, 0.26, 0, y - 0.02, 0.13, 0.008);
    B.box(M.led, 10.8, 0.012, 0.02, 0, y - 0.05, 0.22);
    for (let u = -5.2; u <= 5.21; u += 2.08) B.box(brass, 0.018, 0.06, 0.24, u, y - 0.05, 0.12);
  }
  const list = bottles(['liquore', 'vino'], 9, 97 + A.cityId.length * 31);
  [1.72, 2.2, 2.68].forEach((y, i) => fillRow(B, G, list.slice(i * 3, i * 3 + 3).map((id) => [id, 0.15]), -5.3, 5.3, y, 0.13));
  espresso(B, M, 1.9, 0.95, 0.34);
  espresso(B, M, -2.6, 0.95, 0.34);
  for (let i = 0; i < 12; i++) B.cyl(tile, 0.045, 0.034, 0.06, 4.2 + (i % 6) * 0.11, 0.98 + (i > 5 ? 0.062 : 0), 0.3, 16); // tazze
  // Lavagne con i prezzi
  const price = (id) => [ITEMS[id].name, ITEMS[id].price], drink = (id) => { const d = DRINKS.find((q) => q.id === id); return [d.name, d.price]; };
  const boards = [
    ['Caffetteria', [price('caffe'), price('cornetto'), price('sfogliatella'), price('bigne'), price('cannolo')]],
    ['Dolci', [price('baba'), price('zeppola'), price('pastiera'), price('tiramisu')]],
    ['Panini', [price('panino'), price('pizza_trancio'), price('barretta'), price('acqua')]],
    ['Bevande', [drink('succo'), drink('cola_bar'), drink('spritz'), drink('birra_bar'), drink('vino_bar')]],
  ];
  boards.forEach(([t, rows], i) => {
    const x = 72.4 - i * 5.45;
    S.box(Z, M.black, x - 1.32, x + 1.32, 3.2, 4.52, 7.86, 7.92);
    S.sign(priceBoard(t, rows), 2.56, 1.24, x, 3.86, 7.85, Math.PI, { px: 190 });
    for (const e of [-1, 1]) S.cyl(Z, M.black, 0.01, 0.01, 0.5, x + e * 1.1, 4.8, 7.89, { seg: 6 });
  });
  // Banco: due vetrine dolci, banco della caffetteria, cassa, due vetrine salate
  const row = (x, w, fn) => fn(unit(S, Z, x, 0, 4.6, Math.PI), w);
  const sweet = [[['cornetto', 3, 3], ['sfogliatella', 3, 3], ['cannolo', 4, 2]], [['bigne', 4, 3], ['baba', 4, 3], ['zeppola', 3, 2]]];
  const cakes = [[['torta_festa', 1, 1, 0.4, 1.3], ['pastiera', 3, 2, 0.5], ['tiramisu', 3, 3]], [['hf:pastel_nata', 4, 2], ['hf:maritozzo', 3, 2], ['hf:crepe_nutella', 3, 1]]];
  const bread = [[['panino', 2, 3, 0.2], ['hf:panuozzo', 2, 2, 0.1], ['hf:burger', 3, 3]], [['hf:tramezzino', 3, 2], ['hf:croque', 3, 2], ['hf:focaccia', 2, 2]]];
  const snack = [[['pizza_trancio', 3, 2, 0.3], ['hf:piadina', 2, 3], ['hf:sausage_roll', 3, 3]], [['hf:arancina', 4, 2], ['hf:suppli', 4, 2], ['hf:panzerotto', 3, 2]]];
  const tray0 = S.lit(BM.paint(0x33363b, { rough: 0.62 }), 0.3); // ardesia: i dolci risaltano
  for (const [x, sets] of [[73.0, sweet], [70.5, cakes], [57.8, bread], [55.3, snack]]) row(x, 2.44, (F, w) => trays(F, G, M, tray0, w, glassCase(F, w, K), sets));
  row(66.35, 5.7, (F, w) => {
    counter(F, w, { h: 1.1, d: 0.72, body: wood, top: stone, led: M.led, kick: M.black, slats });
    F.cyl(brass, 0.02, 0.02, w - 0.2, 0, 0.22, 0.48, 12, 0, Math.PI / 2); // poggiapiedi
    for (let u = -2.6; u <= 2.61; u += 1.3) F.cyl(brass, 0.014, 0.014, 0.1, u, 0.22, 0.43, 8, Math.PI / 2);
    // Spina della birra, zuccheriere e tovaglioli
    F.cyl(brass, 0.05, 0.06, 0.36, -1.9, 1.28, -0.1, 20);
    F.cyl(brass, 0.045, 0.045, 0.34, -1.9, 1.47, -0.1, 20, 0, Math.PI / 2);
    for (const e of [-0.1, 0, 0.1]) { F.cyl(M.black, 0.014, 0.011, 0.12, -1.9 + e, 1.57, -0.04, 10, 0.3); F.cyl(brass, 0.01, 0.01, 0.06, -1.9 + e, 1.42, -0.04, 10); }
    for (const u of [-0.5, 1.2, 2.3]) { F.box(brass, 0.13, 0.09, 0.09, u, 1.145, 0.16, 0.008); F.box(tile, 0.12, 0.1, 0.06, u, 1.15, 0.16); }
    for (const u of [0.1, 0.8, 1.8]) F.put(G, 'caffe', u, 1.1, 0.2, 0.4, 1, true);
  });
  row(61.25, 4.4, (F, w) => {
    counter(F, w, { h: 1.02, d: 0.72, body: wood, top: stone, led: M.led, kick: M.black, slats });
    till(F, M, 1.1, 1.02, -0.05);
    till(F, M, -1.1, 1.02, -0.05);
    fillRow(F, G, [['barretta', 0.15], ['mentine', 0.1]], -0.6, 0.6, 1.02, 0.2, { rows: 2 });
  });
  // Fianchi del banco: sportelli chiusi
  for (const [a, b] of [[54.02, 54.08], [74.24, 74.3]]) S.box(Z, wood, a, b, 0, 1.02, 4.25, zb - 0.1, { solid: true });
  for (let x = 56; x <= 73; x += 2.8) pendant(S, Z, M, x, 2.45, 4.45, 5.05, { shade: brass, r: 0.17, h: 0.2, led: M.led });
  for (const x of [64.2, 65.3, 66.4, 67.5, 68.6]) stool(S, Z, M, x, 3.72, 0, { pad: red });
  // Baristi
  const uniform = { shirt: 0x1d1a1a, pants: 0x20222a, sleeves: 'long', uniform: 'waiter' };
  const crew = [[66.6, 5.75], [61.9, 5.65], [57.4, 5.75], [72, 5.75]].map(([x, z], i) => S.worker('f0', { ...uniform, sex: i % 2 ? 'm' : 'f' }, x, 0, z, Math.PI));
  // Tavolini
  const opt = { top: stone, pad: red, wood: S.lit(BM.paint(0x3a261a, { rough: 0.4, coat: 0.4 }), 0.3) };
  const seats = [];
  for (const [x, z, n, a] of [[46.5, -0.7, 2, 0], [46.5, 2.3, 2, 0.4], [46.7, 5.5, 3, 0.2], [50.2, 1.8, 2, 1.2], [50.4, 5.2, 2, 0.6], [81.2, -0.7, 2, 0], [81.2, 2.3, 2, -0.5], [81, 5.5, 3, 0.7], [77.4, 1.8, 2, 1.7], [77.2, 5.2, 2, 0.4]]) {
    seats.push([x, z, cafeTable(S, Z, M, x, z, 0, { n, turn: a, ...opt })]);
    const T = unit(S, Z, x, 0, z, a);
    T.put(G, 'caffe', 0.14, 0.757, 0.12, 1, 1, true);
    T.box(brass, 0.09, 0.07, 0.06, 0, 0.79, 0, 0.006);
    if (seats.length % 3 === 0) T.put(G, 'cornetto', -0.14, 0.76, 0.05, 0.6, 1, true);
  }
  seats.forEach(([, , cs], i) => cs.forEach((b, k) => { if ((i * 3 + k) % 4 < 2 && k < 2) S.sitOn('f0', b, 0); }));
  for (const [x, z] of [[53, 7.4], [75.4, 7.4], [47, 7.9], [81.4, 7.9]]) S.plant(Z, x, z, 0, { pot: M.pot, leaf: M.leaf, trunk: M.trunk, h: 2 });
  for (const [x, z, r, st] of [[59.4, 3.5, 0.2, 'auto'], [59.2, 2.4, 0.1, 'phone'], [54.8, 3.5, 0, 'auto'], [69.9, 3.5, -0.2, 'auto']]) S.person('f0', x, 0, z, r, { state: st });
  // Ordinazioni: davanti alla cassa, al banco e alle vetrine
  const serve = (x) => { const st = crew.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a)); if (st.act) st.act('give', 1.6); };
  for (const [x, r] of [[56.6, 2], [61.25, 2.1], [66.3, 2.4], [71.8, 2]]) S.spot(x, 0, 3.3, r, 'ordinare al Caffè Partenze', (game) => openAirBar(game, () => serve(x)));
}

/** Finestra di ordinazione: al banco (consumi subito, con il gesto) o da asporto. */
export function openAirBar(game, serve) {
  const d = game.dialogs, st = game.state;
  const pay = (price) => {
    if (st.payWith(price, d.payMethod)) { audio.cash(); return true; }
    game.toast(d.payMethod === 'card' ? 'Saldo del conto insufficiente.' : 'Non hai abbastanza contanti.');
    return false;
  };
  const foodRow = (id) => {
    const it = ITEMS[id], own = st.count(id), fx = [`+${it.heal} salute`];
    if (it.stamina) fx.push(`+${it.stamina} energia`);
    if (it.happy) fx.push(`+${it.happy} Felicità`);
    return `<div class="shop-row sf-row">
      <div class="shop-icon">${it.icon}</div>
      <div class="shop-info"><b>${esc(it.name)}</b><span>${esc(it.desc)}</span><span class="sf-fx">${fx.join(' · ')}</span></div>
      <div class="shop-owned">${own ? `x${own}` : ''}</div>
      <div class="sf-btns">
        <button class="btn-solid small" data-act="here" data-id="${id}">Al banco · ${formatMoney(it.price)}</button>
        <button class="btn-ghost small" data-act="away" data-id="${id}">Da asporto</button>
      </div>
    </div>`;
  };
  const drinkRow = (q) => `<div class="shop-row">
      <div class="swatch" style="background:#${q.color}"></div>
      <div class="shop-info"><b>${esc(q.name)}</b><span>${q.alcohol ? `Alcol: +${q.alcohol}% ubriachezza` : 'Senza alcol'}${q.stamina ? ` · +${q.stamina} stamina` : ''}</span></div>
      <div class="shop-owned"></div>
      <button class="btn-solid small" data-act="drink" data-id="${q.id}">${formatMoney(q.price)}</button>
    </div>`;
  const render = () => {
    const sec = (t, rows) => `<div class="shop-section">${t}</div>${rows}`;
    d.show({
      title: 'Caffè Partenze',
      subtitle: `Ordina al banco: mangi e bevi subito, oppure porti via.${st.drunk > 0 ? ` Ubriachezza attuale: <b>${Math.round(st.drunk)}%</b> (oltre il 50% svieni).` : ''}`,
      wide: true,
      body: d.payToggleHtml() + `<div class="shop-list">${sec('Caffetteria', foodRow('caffe') + foodRow('acqua'))}${sec('Dolci', BAR_SWEET.map(foodRow).join(''))}${sec('Panini', BAR_SAVOURY.map(foodRow).join(''))}${['Analcolici', 'Alcolici'].map((c) => sec(c, DRINKS.filter((q) => q.cat === c).map(drinkRow).join(''))).join('')}</div>`,
      handlers: {
        pay: (x) => { d.payMethod = x.m; render(); },
        away: (x) => {
          if (!pay(ITEMS[x.id].price)) return;
          serve();
          st.addItem(x.id, 1);
          game.toast(`Da asporto: ${ITEMS[x.id].name} nell'inventario [TAB]`, 2400);
          render();
        },
        here: (x) => {
          const it = ITEMS[x.id], why = game.meal.whyNot(x.id);
          if (why) { game.toast(why, 2000); return; }
          if (!pay(it.price)) return;
          serve();
          d.close();
          game.startEating({ id: x.id, name: it.name, heal: it.heal, stamina: it.stamina || 0, happy: it.happy || 0 });
        },
        drink: (x) => {
          const q = DRINKS.find((e) => e.id === x.id), why = game.meal.whyNot(q.id, true);
          if (why) { game.toast(why, 2000); return; }
          if (!pay(q.price)) return;
          serve();
          d.close();
          game.startDrink(q);
        },
      },
    });
  };
  render();
}

/* =====================================================================
   Ristorante Orizzonte (secondo piano)
   ===================================================================== */
const AIR_MENU = [
  { id: 'bruschetta', name: 'Bruschetta al pomodoro', cat: 'Antipasti', price: 10, heal: 6, color: 0xc0392b },
  { id: 'tagliere', name: 'Tagliere di salumi e formaggi', cat: 'Antipasti', price: 21, heal: 12, color: 0xd98880 },
  { id: 'carbonara', name: 'Spaghetti alla carbonara', cat: 'Primi', price: 18, heal: 22, color: 0xf4d03f },
  { id: 'lasagna', name: 'Lasagna al forno', cat: 'Primi', price: 19, heal: 25, color: 0xc0392b },
  { id: 'risotto', name: 'Risotto ai funghi porcini', cat: 'Primi', price: 22, heal: 22, color: 0xd5c4a1 },
  { id: 'bistecca', name: 'Tagliata di manzo', cat: 'Secondi', price: 36, heal: 30, color: 0x7b3f2a },
  { id: 'branzino', name: 'Branzino al forno', cat: 'Secondi', price: 32, heal: 26, color: 0xe5e7e9 },
  { id: 'cotoletta', name: 'Cotoletta con patate', cat: 'Secondi', price: 23, heal: 26, color: 0xd4a017 },
  { id: 'margherita', name: 'Pizza Margherita', cat: 'Secondi', price: 12, heal: 24, color: 0xe74c3c },
  { id: 'tiramisu', name: 'Tiramisù', cat: 'Dolci', price: 9, heal: 8, color: 0x8b6b4a },
  { id: 'pannacotta', name: 'Panna cotta ai frutti di bosco', cat: 'Dolci', price: 8, heal: 7, color: 0xf5eef8 },
  { id: 'acqua_tav', name: 'Acqua minerale 75cl', cat: 'Bevande', price: 5, heal: 2, color: 0xaed6f1 },
  { id: 'vino', name: 'Calice di vino rosso', cat: 'Bevande', price: 10, heal: 2, color: 0x7b241c },
  { id: 'bibita', name: 'Bibita in lattina', cat: 'Bevande', price: 5, heal: 2, color: 0xc0392b },
  { id: 'espresso', name: 'Caffè espresso', cat: 'Bevande', price: 3, heal: 1, color: 0x3e2723 },
];
for (const it of AIR_MENU) registerPrices(it, ['price']);

const AISLE = 17.3; // corridoio del cameriere, lungo X

export function buildAirRestaurant(A, goods) {
  const { S, M } = A, x0 = -83.6, x1 = -40, y = Y2, z0 = 10.2, z1 = 25.7, box = { x0, x1, z0, z1, y };
  // Menù: piatti fissi più tre specialità della città
  const dishes = menuForCity(A.cityId).dishes.slice(0, 3).map(dishInfo).filter(Boolean);
  MENUS.airport = { title: 'Ristorante Orizzonte', items: [...dishes.map((q) => ({ id: q.itemId, name: q.name, cat: 'Specialità della città', price: Math.round(q.price * 1.6), heal: q.heal + 4, color: q.color })), ...AIR_MENU] };
  const Z = S.zone('rst', { ...box, reach: 66 }), G = goods(A, 'rst_g', box, 27), L = 'f2';
  const parquet = S.lit(BM.panelWood(0x9b7347, { nx: 2, ny: 16, size: 3.2, key: 'parq', rough: 0.34, coat: 0.45 }), 0.24);
  const wood = S.lit(BM.panelWood(0x5d3c25, { nx: 1, ny: 1, size: 1.4, key: 'rstw', coat: 0.3 }), 0.3);
  const slats = S.lit(BM.slats(0xa87a4c, { key: 'rsts', vertical: true, size: 1 }), 0.36);
  const tile = S.lit(BM.checker(0xf4f4f0, 0xeceee9, { size: 0.6, key: 'cucina' }), 0.36);
  const cloth = S.lit(PBR.fabric(0xf5f1e8, { rough: 0.92 }).clone(), 0.32), green = PBR.leather(0x2f4a3c), dark = S.lit(BM.paint(0x2e2119, { rough: 0.42, coat: 0.4 }), 0.3);
  const stone = S.lit(BM.marble(0x26282c, 0x9a958c, { key: 'nero', n: 1, joint: 0, rough: 0.1, strength: 0.7 }), 0.2), brass = PBR.brass(), china = BM.paint(0xfbfaf6, { rough: 0.16, coat: 1 });
  S.box(L, parquet, x0, x1, y, y + 0.01, z0, z1);
  // Portale d'ingresso con l'insegna e siepi basse
  for (const [a, b] of [[z0, 14.4], [19.6, z1]]) {
    S.box(L, wood, x1 - 0.22, x1 + 0.22, y, y + 0.62, a, b, { solid: true });
    S.box(L, M.pot, x1 - 0.24, x1 + 0.24, y + 0.6, y + 0.66, a, b);
    S.hedge(L, x1 - 0.18, x1 + 0.18, a + 0.06, b - 0.06, y + 0.64, 0.42);
    S.solid(x1 - 0.2, x1 + 0.2, y, y + 1.05, a, b);
  }
  for (const z of [14.4, 19.6]) S.box(L, dark, x1 - 0.12, x1 + 0.12, y, y + 3.75, z - 0.12, z + 0.12, { solid: true });
  S.box(L, dark, x1 - 0.14, x1 + 0.14, y + 2.85, y + 3.85, 14.3, 19.7);
  S.box(L, M.led, x1 - 0.08, x1 + 0.08, y + 2.82, y + 2.85, 14.5, 19.5);
  const title = shopSign('Orizzonte', { sub: 'Ristorante con vista sulla pista', bg: '#241a14', fg: '#f4dcae', font: 'Georgia, serif' });
  S.sign(title, 5, 0.84, x1 + 0.15, y + 3.35, 17, Math.PI / 2, { px: 120 });
  S.sign(title, 5, 0.84, x1 - 0.15, y + 3.35, 17, -Math.PI / 2, { px: 120, key: 'orizzonte' });
  // Leggio con il menù
  const H = unit(S, Z, -42.6, y, 19, Math.PI / 2);
  H.box(wood, 0.6, 1.06, 0.4, 0, 0.53, 0, 0.02);
  H.geo(dark, softBox(0.56, 0.03, 0.44, 0.01, 2), 0, 1.12, 0, 0.35);
  H.geo(china, new THREE.BoxGeometry(0.32, 0.006, 0.24), 0, 1.145, 0.01, 0.35);
  H.solid(0.6, 1.2, 0.42, 0, 0.6, 0);
  S.worker(L, { shirt: 0x1c1a1d, pants: 0x1c1d22, sleeves: 'long', sex: 'f' }, -43.35, y, 19, Math.PI / 2);
  // Cucina a vista: parete con il passavivande, cappa, pensili e cuochi
  const kx = -78.4, w = (a, b, c, e) => S.box(L, wood, kx - 0.2, kx, y + c, y + e, a, b, { solid: true, cam: true });
  w(z0, 14.2, 0, 3.4); w(20.2, z1, 0, 3.4); w(14.2, 20.2, 0, 1.02); w(14.2, 20.2, 2.35, 3.4);
  S.box(L, dark, kx - 0.24, kx + 0.04, y + 3.4, y + 3.52, z0, z1);
  S.box(Z, stone, kx - 0.4, kx + 0.3, y + 1.02, y + 1.07, 14.1, 20.3);
  S.box(Z, brass, kx - 0.02, kx + 0.02, y + 2.3, y + 2.35, 14.2, 20.2);
  for (let z = 15; z <= 19.6; z += 1.15) pendant(S, Z, M, kx - 0.05, y + 1.72, z, y + 2.33, { shade: brass, r: 0.13, h: 0.18, led: M.led }); // lampade scaldavivande
  S.box(L, tile, x0, x0 + 0.06, y, y + 3.4, z0, z1);
  S.box(Z, M.black, x0 + 0.06, kx - 0.2, y + 0.011, y + 0.016, z0, z1);
  const V = unit(S, Z, x0 + 0.08, y, 17.2, Math.PI / 2);
  V.box(M.steel, 9, 0.86, 0.72, 0, 0.47, 0.36, 0.01);
  V.box(M.chrome, 9.04, 0.04, 0.76, 0, 0.92, 0.37, 0.008);
  V.box(M.steel, 5.2, 0.5, 0.9, 0, 2.55, 0.46, 0.02);
  V.geo(M.steel, new THREE.CylinderGeometry(1.1, 3.3, 0.42, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 0.24), 0, 2.98, 0.46);
  V.box(M.led, 4.8, 0.02, 0.06, 0, 2.29, 0.6);
  for (let i = 0; i < 4; i++) { V.cyl(M.black, 0.16, 0.16, 0.02, -1.8 + i * 1.2, 0.95, 0.36, 22); V.cyl(M.chrome, 0.14, 0.13, i % 2 ? 0.2 : 0.11, -1.8 + i * 1.2, i % 2 ? 1.06 : 1.015, 0.36, 22); }
  for (const u of [-3.7, 3.7]) { V.box(M.steel, 1.4, 0.03, 0.3, u, 1.6, 0.18); for (let i = 0; i < 6; i++) V.cyl(china, 0.12, 0.09, 0.02 + (i % 3) * 0.05, u - 0.5 + i * 0.2, 1.63 + (i % 3) * 0.025, 0.18, 20); }
  const chef = { shirt: 0xf6f6f3, pants: 0x30343c, sleeves: 'long', uniform: 'waiter' };
  const cooks = [S.worker(L, { ...chef, sex: 'm' }, -80.3, y, 15.8, Math.PI / 2), S.worker(L, { ...chef, sex: 'f' }, -80.4, y, 18.7, Math.PI / 2)];
  for (const z of [14.8, 17.1, 18]) unit(S, Z, kx, y, z, Math.PI / 2).cyl(china, 0.14, 0.1, 0.018, 0, 1.08, 0.06, 26);
  // Parete dei vini verso la hall
  const W = unit(S, Z, -55.2, y, z0 + 0.16, 0), wines = bottles(['vino'], 10, 53 + A.cityId.length * 17);
  shelfWall(W, 9.4, { levels: [0.5, 0.95, 1.4, 1.85, 2.3], depth: 0.36, mat: wood, back: wood, side: dark, led: M.led, base: 0.3 });
  [0.5, 0.95, 1.4, 1.85, 2.3].forEach((h, i) => fillRow(W, G, [wines[i * 2], wines[i * 2 + 1]].filter(Boolean).map((id) => [id, 0.15]), -4.55, 4.55, h, 0.2));
  // Tavoli: quelli liberi (4 posti) servono a te e agli amici, gli altri sono occupati
  const seats = [], P = (px, py, pz) => new THREE.Vector3(S.wx(px), S.base + py, S.wz(pz));
  const setting = (T, ax, az, plate) => {
    const tw = Math.atan2(ax, az), F = T.sub(0, 0.772, 0, tw); // v verso il commensale
    if (plate) F.cyl(china, 0.145, 0.1, 0.018, 0, 0.012, 0.3, 28);
    F.box(M.chrome, 0.016, 0.004, 0.19, -0.2, 0.006, 0.31);
    F.box(M.chrome, 0.016, 0.004, 0.21, 0.2, 0.006, 0.31);
    F.box(cloth, 0.1, 0.012, 0.12, -0.28, 0.008, 0.31, 0.004);
    F.cyl(M.rail, 0.036, 0.026, 0.11, 0.2, 0.06, 0.13, 18);
  };
  const table = (x, z, free) => {
    const T = unit(S, Z, x, y, z, 0);
    T.box(cloth, 1.14, 0.03, 1.14, 0, 0.757, 0, 0.012);
    for (const [u, v, a, b] of [[0, 0.568, 1.13, 0.012], [0, -0.568, 1.13, 0.012], [0.568, 0, 0.012, 1.13], [-0.568, 0, 0.012, 1.13]]) T.box(cloth, a, 0.24, b, u, 0.64, v);
    T.cyl(dark, 0.05, 0.05, 0.72, 0, 0.38, 0, 14);
    T.cyl(dark, 0.3, 0.33, 0.035, 0, 0.018, 0, 28);
    T.cyl(brass, 0.035, 0.05, 0.02, 0, 0.782, 0, 20);
    T.cyl(M.led, 0.02, 0.02, 0.075, 0, 0.83, 0, 14);
    T.cyl(M.rail, 0.04, 0.036, 0.13, 0, 0.85, 0, 20);
    T.solid(1.1, 0.77, 1.1, 0, 0.385, 0);
    pendant(S, Z, M, x, y + 1.95, z, y + 3.24, { shade: brass, r: 0.2, h: 0.22, led: M.led });
    const o = { pad: green, wood: dark, seat: false };
    if (!free) {
      for (const e of [-1, 1]) {
        chair(S, Z, M, x + e * 0.86, z, y, -e * Math.PI / 2, o);
        setting(T, e, 0, true);
        S.crowd(L).sit(x + e * 0.86, S.base + y + 0.47, z, -e * Math.PI / 2, { keep: true, look: { sleeves: 'long' } });
      }
      T.put(G, wines[(seats.length + Math.round(x + 90)) % wines.length], 0.24, 0.772, -0.2, 0.5, 1, true);
      return;
    }
    const no = seats.length / 4, ad = z > AISLE ? -1 : 1;
    [[0, 1], [1, 0], [0, -1], [-1, 0]].forEach(([ax, az], seatNo) => {
      chair(S, Z, M, x + ax * 0.86, z + az * 0.86, y, Math.atan2(-ax, -az), o);
      setting(T, ax, az, false);
      let spot, via = null;
      if (ax) spot = [x + ax * 1.35, z + ad * 0.7];
      else if (az === ad) spot = [x + 0.6, z + ad * 1.5];
      else { via = P(x + 1.5, y, z - ad * 1.3); spot = [x + 0.55, z - ad * 1.4]; }
      seats.push({
        tableNo: no, seatNo, floor: S.base + y,
        seat: P(x + ax * 0.86, y + 0.49, z + az * 0.86), facing: Math.atan2(-ax, -az),
        table: P(x, y + 0.77, z), plate: P(x + ax * 0.31, y + 0.775, z + az * 0.31),
        toward: { x: ax, z: az }, right: { x: az, z: -ax }, waiterSpot: P(spot[0], y, spot[1]), waiterVia: via,
      });
    });
    S.spot(x, y, z, 1.95, 'sederti al tavolo', (game) => { if (game.restaurant) game.restaurant.sitTable(no); });
  };
  for (const [x, z, free] of [[-73.2, 21.9, true], [-66.6, 21.9, true], [-59.7, 21.9, false], [-53, 21.9, false], [-46, 21.9, false], [-70.4, 13, true], [-64.2, 13, false], [-45.4, 13, false]]) table(x, z, free);
  // Pergole di legno sopra i tavoli
  for (const [a, b, c, e] of [[-75.5, -43.6, 20.3, 23.5], [-72.9, -61.6, 11.4, 14.6], [-48, -42.8, 11.4, 14.6]]) {
    S.box(L, dark, a, b, y + 3.36, y + 3.44, c, c + 0.08); S.box(L, dark, a, b, y + 3.36, y + 3.44, e - 0.08, e);
    for (let x = a + 0.1; x < b; x += 0.36) S.box(L, slats, x, x + 0.06, y + 3.24, y + 3.37, c, e);
    for (let x = a + 0.6; x < b; x += 5.1) for (const z of [c + 0.06, e - 0.06]) S.cyl(L, M.steel, 0.012, 0.012, 3.4, x, y + 5.1, z, { seg: 6 });
  }
  for (const [x, z] of [[-76.6, 24.6], [-41.4, 24.9], [-61.2, 11.2], [-49.4, 11.2], [-74.6, 11.2], [-41.4, 11.2]]) S.plant(Z, x, z, y, { pot: M.pot, leaf: M.leaf, trunk: M.trunk, h: 2.3 });
  /* ---------- Servizio al tavolo: attivo quando sei vicino ---------- */
  const place = { kitchen: P(-77.6, y, 17.3), aisle: { z: S.wz(AISLE) }, pass: P(-76.9, y, AISLE), facing: Math.PI / 2, toWorld: P, exitPoint: P(-41.2, y, 17), seats };
  let own = null;
  S.services.push((game) => {
    const l = S.local, near = S.dist === 0 && Math.abs(l.y - y) < 3.2 && l.x < -30 && l.z > 6;
    if (own && game.restaurant !== own) own = null; // chiuso dal gioco (arresto, uscita)
    if (near && !game.restaurant && !game.interior) {
      own = game.restaurant = game.tableService(place, 'airport'); // creato dal gioco: niente ciclo di import con la città
      own.onServe = () => { const c = cooks[Math.floor(S.rnd() * cooks.length)]; if (c.act) c.act('give', 1.4); };
    } else if (own && !near && !own.seated && !own.blocksExit) { own.dispose(); game.restaurant = own = null; }
  });
}
