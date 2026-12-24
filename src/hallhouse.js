// Palazzo del Comune (Centro Civico): portico di lame di travertino, facciata tutta a vetri, portale monumentale con il
// nome della città, atrio a doppia altezza sotto una lanterna di legno e luce. Al piano terra: sala d'attesa con il
// distributore dei numeri, tabellone delle chiamate e sei sportelli, banco informazioni, mostra con il plastico della
// città e albo pretorio. Il primo piano (sala del consiglio e sala dei matrimoni) è in hallrooms.js, il servizio di
// gioco in townhall.js. Coordinate locali del sito: facciata a z = 0, interno verso +Z.
import * as THREE from 'three';
import { AutoDoor, Lift } from './bigbuild.js';
import { BM, pictogram, fitText, wayfinding, rr } from './bigmat.js';
import { PBR, softBox, canvasTexture } from './pbrtex.js';
import { unit, counter } from './shopkit.js';
import { BoardScreen } from './streetkit.js';
import { CITY_STYLE } from './landmarks.js';
import { floodlit } from './floodlight.js';
import { buildHallRooms } from './hallrooms.js';
import { HALL_HOURS, HALL_OPEN } from './civicdata.js';
import { tr } from './i18n.js';

/** Misure dell'edificio (metà larghezza, profondità, vetrata, parete di fondo, quote dei piani e del tetto). */
export const HH = { W: 33, D: 44, ZF: 4.6, ZB: 30, Y1: 5.4, YR: 10.9, AT: 13, VX: 9.4, VZ: 25.3 };
const { W, D, ZF, ZB, Y1, YR, AT, VX, VZ } = HH;
const H = Math.PI / 2;
export const DESK_X = [-30, -27, -24, -21, -18, -15], DESK_Z = 23.2;
const STAFFED = [0, 1, 3, 4]; // sportelli con un impiegato (gli altri espongono «Chiuso»)

/* =====================================================================
   Stemma della città
   ===================================================================== */
const PALETTE = [['#1c4c78', '#f0d9a4'], ['#8d1f24', '#f4efe2'], ['#1f6b4a', '#f4e6b8'], ['#5e2a5c', '#f0d9a4'], ['#a8701c', '#fff6dc'], ['#23456b', '#e8c15a']];
const hashOf = (id) => [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

/** Scudo con corona muraria, alto s, centrato in (cx, cy): colori e figura dipendono dalla città (stemma di fantasia). */
export function crest(g, cx, cy, s, city) {
  const h = hashOf(city.id), [a, b] = PALETTE[h % PALETTE.length], sea = !!(CITY_STYLE[city.id] && CITY_STYLE[city.id].sea);
  const w = s * 0.62, x = cx - w / 2, y = cy - s * 0.24, hh = s * 0.72;
  const path = (k) => { const e = k; g.beginPath(); g.moveTo(x + e, y + e); g.lineTo(x + w - e, y + e); g.lineTo(x + w - e, y + hh * 0.58); g.quadraticCurveTo(x + w - e, y + hh * 0.86, cx, y + hh - e * 1.2); g.quadraticCurveTo(x + e, y + hh * 0.86, x + e, y + hh * 0.58); g.closePath(); };
  g.save();
  // Corona muraria a cinque torri
  g.fillStyle = '#c79a3e';
  g.strokeStyle = '#6d4d16';
  g.lineWidth = Math.max(1, s * 0.008);
  g.beginPath();
  g.moveTo(cx - w * 0.44, y - s * 0.03);
  g.lineTo(cx - w * 0.5, y - s * 0.15);
  for (let i = 0; i < 5; i++) { const p = cx - w * 0.5 + (w * i) / 5, q = w / 5; g.lineTo(p, y - s * 0.22); g.lineTo(p + q * 0.62, y - s * 0.22); g.lineTo(p + q * 0.62, y - s * 0.16); g.lineTo(p + q, y - s * 0.16); }
  g.lineTo(cx + w * 0.44, y - s * 0.03);
  g.closePath(); g.fill(); g.stroke();
  // Scudo
  path(0); g.fillStyle = '#c79a3e'; g.fill();
  path(s * 0.022); g.clip();
  g.fillStyle = a; g.fillRect(x, y, w, hh);
  g.fillStyle = b;
  const kind = h % 4;
  if (kind === 0) g.fillRect(x, y, w / 2, hh);
  else if (kind === 1) g.fillRect(x, y + hh * 0.42, w, hh * 0.18);
  else if (kind === 2) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y); g.lineTo(x, y + hh); g.closePath(); g.fill(); }
  else { g.fillRect(x, y, w, hh * 0.34); }
  // Figura: onde e sole per le città di mare, torre e stella per le altre
  g.fillStyle = '#c79a3e'; g.strokeStyle = '#5a3d10'; g.lineWidth = Math.max(1, s * 0.01);
  if (sea) {
    g.beginPath(); g.arc(cx, y + hh * 0.34, w * 0.17, 0, 7); g.fill(); g.stroke();
    for (let r = 0; r < 3; r++) { g.beginPath(); for (let k = 0; k <= 20; k++) { const px = x + (w * k) / 20, py = y + hh * (0.6 + r * 0.1) + Math.sin(k * 1.25 + r) * s * 0.014; k ? g.lineTo(px, py) : g.moveTo(px, py); } g.strokeStyle = '#f4efe2'; g.lineWidth = s * 0.024; g.stroke(); }
  } else {
    const tw = w * 0.34, ty = y + hh * 0.3, th = hh * 0.42;
    g.beginPath(); g.moveTo(cx - tw / 2, ty + th); g.lineTo(cx - tw / 2, ty);
    for (let i = 0; i < 3; i++) { const p = cx - tw / 2 + (tw * i) / 3; g.lineTo(p, ty - s * 0.05); g.lineTo(p + tw / 5, ty - s * 0.05); g.lineTo(p + tw / 5, ty); g.lineTo(p + tw / 3, ty); }
    g.lineTo(cx + tw / 2, ty + th); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#5a3d10'; g.beginPath(); g.arc(cx, ty + th * 0.72, tw * 0.17, Math.PI, 0); g.lineTo(cx + tw * 0.17, ty + th); g.lineTo(cx - tw * 0.17, ty + th); g.closePath(); g.fill();
    g.fillStyle = '#f4efe2';
    g.beginPath(); for (let i = 0; i < 10; i++) { const t = (i / 10) * Math.PI * 2 - H, r = (i % 2 ? 0.05 : 0.115) * w; g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(t) * r, y + hh * 0.13 + Math.sin(t) * r); } g.closePath(); g.fill();
  }
  g.restore();
}

/** Lettere di bronzo su fondo trasparente (di sera si accendono). */
function letters(S, text, w, h, x, y, z, ry, { color = 0x4a3422, night = 1.1, key }) {
  const map = canvasTexture(`hall:${key}`, 256, (g, cw, ch) => {
    g.clearRect(0, 0, cw, ch);
    fitText(g, text, cw / 2, ch * 0.54, cw * 0.96, ch * 0.86, { align: 'center', color: '#ffffff', weight: 600, font: '"Trajan Pro", Georgia, "Times New Roman", serif' });
  }, { srgb: true, w: 1024, h: Math.round((1024 * h) / w) });
  const mat = S.glow(new THREE.MeshStandardMaterial({ color, map, emissive: 0xffd8a0, emissiveMap: map, transparent: true, alphaTest: 0.25, roughness: 0.42, metalness: 0.45 }), 0, night);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, S.base + y, z);
  m.rotation.y = ry;
  S.layer('shell').group.add(m);
}

/* =====================================================================
   Edificio
   ===================================================================== */
export function buildHallHouse(S, M, world) {
  const city = world.city, name = tr(`Comune di ${city.city}`);
  const T = {
    trav: floodlit(BM.marble(0xc9bda5, 0x9d8c70, { size: 3.4, n: 2, key: 'trav', rough: 0.55, joint: 1.2, strength: 0.7 }), { base: S.base, h: 15, k: 0.42, tone: 0xffcf94 }),
    travIn: S.lit(BM.marble(0xd8ceb9, 0xa8977b, { size: 3.4, n: 2, key: 'travIn', rough: 0.42, joint: 1.2, strength: 0.7 }), 0.28),
    step: S.lit(BM.marble(0xcfc3ab, 0x9d8c70, { size: 2.4, n: 1, key: 'travS', rough: 0.4, joint: 0, strength: 0.6 }), 0.2),
    bronze: PBR.metal(0x6f5233, { rough: 0.42 }), brass: PBR.brass(0xb8924e, { rough: 0.3 }),
    fascia: BM.alu(0x54422f, { key: 'aluB', size: 3.2, nx: 1, ny: 1, rough: 0.42 }),
    wood: S.lit(BM.panelWood(0xa9764a, { key: 'oak', size: 2.6 }), 0.3), slatsV: S.lit(BM.slats(0xb98752, { vertical: true, key: 'slatV' }), 0.32),
    soffit: BM.slats(0xb98752, { key: 'slatS' }), stone: BM.pavers(0xb9ae9a, { key: 'pavH', size: 3, nx: 2, ny: 4 }), gravel: BM.concrete(0x8f8c85, { key: 'gravel', size: 4 }),
    fabric: PBR.fabric(0x35506b), fabric2: PBR.fabric(0x9c6a3c), blue: S.lit(BM.paint(0x1c4c78, { rough: 0.4 }), 0.3), gold: S.lit(BM.paint(0xd7a548, { rough: 0.4 }), 0.3),
    paper: S.lit(BM.paint(0xf2eee3, { rough: 0.8 }), 0.35), door: S.lit(BM.panelWood(0x6f4d30, { key: 'doorW', size: 1.4, nx: 1, ny: 1 }), 0.24),
  };
  M.floor.envMapIntensity *= 0.55; M.floor2.envMapIntensity *= 0.55; // la sala non riflette tutto l'azzurro del cielo
  const hall = { S, name, city, HH, shut: false, desks: [], calls: [], waiting: 0, nums: ['', '', '', '', '', ''], open: false, clients: [], T, crest };
  shell(S, M, T, hall);
  floors(S, M, T);
  atrium(S, M, T, hall);
  counters(S, M, T, hall);
  exhibition(S, M, T, hall, world);
  buildHallRooms(S, M, T, hall);
  // Cittadini che vengono davvero agli sportelli: li guida townhall.js (numero, attesa, chiamata, uscita)
  const start = [{ x: -10, y: -0.1, z: -5.6 }, { x: -24, y: -0.1, z: -6.4 }];
  for (let i = 0; i < 5; i++) { const c = S.walker('f0', start, 0, { trolley: null }); if (c) hall.clients.push(c); }
  S.walker('f0', [{ x: 4.4, y: 0, z: 9 }, { x: 11.4, y: 0, z: 12 }, { x: 19.4, y: 0, z: 10.4, wait: 6, face: 0.6 }, { x: 26.8, y: 0, z: 17.6, wait: 7, face: -2.2 }, { x: 17.4, y: 0, z: 19.4 }, { x: 11.2, y: 0, z: 14 }, { x: 5, y: 0, z: 11.4 }, { x: 2.6, y: 0, z: 3 }, { x: 5.4, y: -0.1, z: -5, wait: 9 }, { x: 2.6, y: 0, z: 3 }], 0, { trolley: null });
  return hall;
}

/* ---------- Involucro: portico, vetrate, tetto, lanterna, portale ---------- */
function shell(S, M, T, hall) {
  const l = 'shell', glass = M.glass, frame = T.bronze;
  S.box(l, T.stone, -35, 35, -0.3, 0, -1.2, ZF, { solid: true });
  S.box(l, M.floor, -W, W, -0.3, 0, ZF, ZB, { solid: true });
  // Lame di travertino: la profondità cambia e disegna un'onda sulla facciata; girano anche sui fianchi
  for (let i = -11; i <= 11; i++) {
    if (Math.abs(i * 3) < 7.5) continue;
    const d = 1.45 + 0.6 * Math.sin(i * 0.8 + 0.6);
    S.box(l, T.trav, i * 3 - 0.18, i * 3 + 0.18, 0, YR, 2 - d, 2, { solid: true });
  }
  for (const e of [-1, 1]) for (let k = 0; k < 9; k++) { const z = ZF + 1.4 + k * 3, d = 0.8 + 0.35 * Math.sin(k * 0.8 + e); S.box(l, T.trav, e * (W + 0.1), e * (W + 0.1 + d), 0, YR, z - 0.16, z + 0.16, { solid: true }); }
  const rows = [2.86, Y1 - 0.42, Y1 + 0.06, 8.3];
  S.glassWall(l, { axis: 'x', at: ZF, a0: -W, a1: W, y0: 0, y1: YR, bay: 3, rows, glass, frame, gaps: [[-3.9, -0.9, 2.7], [0.9, 3.9, 2.7]] });
  for (const e of [-1, 1]) S.glassWall(l, { axis: 'z', at: e * W, a0: ZF, a1: ZB, y0: 0, y1: YR, bay: 3, rows, glass, frame });
  // Corpo di fondo (uffici): pietra con finestre a nastro, in parte accese la sera
  for (const e of [-1, 1]) S.box(l, T.trav, e * (W - 0.3), e * W, 0, YR, ZB, D, { solid: true, cam: true });
  S.box(l, T.trav, -W, W, 0, YR, D - 0.3, D, { solid: true, cam: true });
  const dark = new THREE.MeshPhysicalMaterial({ color: 0x151d25, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.3 }), warm = S.glow(new THREE.MeshPhysicalMaterial({ color: 0x2b2418, emissive: 0xffc27a, roughness: 0.1, clearcoat: 1 }), 0.05, 0.85);
  for (const y of [1.1, Y1 + 1.1]) {
    for (let i = 0; i < 13; i++) { const x = -30 + i * 5; S.box(l, (i * 7 + y * 3) % 5 < 2 ? warm : dark, x - 1.7, x + 1.7, y, y + 2.5, D - 0.02, D + 0.03); S.box(l, T.bronze, x - 1.8, x + 1.8, y - 0.1, y, D - 0.02, D + 0.16); }
    for (const e of [-1, 1]) for (let i = 0; i < 3; i++) { const z = 32.6 + i * 4.4; S.box(l, (i + (e > 0 ? 1 : 0)) % 3 ? dark : warm, e * (W - 0.02), e * (W + 0.03), y, y + 2.5, z - 1.5, z + 1.5); }
  }
  // Tetto: grande lastra sporgente con il foro della lanterna, soffitto di doghe sul portico, ghiaia e pannelli solari
  const roof = [[-35.4, 35.4, -1.7, 9], [-35.4, -11, 9, 26], [11, 35.4, 9, 26], [-35.4, 35.4, 26, D + 0.5]];
  for (const [x0, x1, z0, z1] of roof) { S.box(l, T.fascia, x0, x1, YR, YR + 0.85, z0, z1, { solid: true, cam: true }); S.flat(l, T.gravel, x0 + (x0 < -30 ? 0.5 : 0), x1 - (x1 > 30 ? 0.5 : 0), z0 + (z0 < 0 ? 0.5 : 0), z1 - (z1 > 40 ? 0.5 : 0), YR + 0.86); }
  S.box(l, T.soffit, -35.2, 35.2, YR - 0.05, YR - 0.005, -1.5, ZF - 0.1);
  for (let x = -31.5; x <= 31.5; x += 3) if (Math.abs(x) > 7.4) S.cyl(l, M.led, 0.11, 0.11, 0.03, x, YR - 0.06, 3.3, { seg: 16 });
  for (let r = 0; r < 2; r++) for (let i = 0; i < 9; i++) for (const e of [-1, 1]) S.add(l, dark, new THREE.BoxGeometry(2, 0.05, 1.5), e * (13.6 + i * 2.2), YR + 1.25, 12 + r * 6, -0.42);
  // Lanterna sull'atrio: vetro, travi di legno, soffitto luminoso
  const y0 = YR + 0.85, y1 = 14.8;
  for (const z of [9, 26]) S.glassWall(l, { axis: 'x', at: z, a0: -11, a1: 11, y0, y1, bay: 2.2, glass, frame, solid: false });
  for (const e of [-1, 1]) S.glassWall(l, { axis: 'z', at: e * 11, a0: 9, a1: 26, y0, y1, bay: 2.15, glass, frame, solid: false });
  S.box(l, T.fascia, -11.8, 11.8, y1, y1 + 0.5, 8.2, 26.8, { solid: true, cam: true });
  S.box(l, M.ceiling, -10.9, 10.9, y1 - 0.06, y1 - 0.01, 9.1, 25.9);
  for (let i = 0; i < 9; i++) S.box(l, T.wood, -8.8 + i * 2.2 - 0.09, -8.8 + i * 2.2 + 0.09, 13.1, y1 - 0.06, 9.1, 25.9);
  for (let i = 0; i < 6; i++) S.box(l, T.wood, -10.9, 10.9, 13.5, y1 - 0.06, 10.4 + i * 2.8 - 0.07, 10.4 + i * 2.8 + 0.07);
  for (let i = 0; i < 10; i++) for (let k = 0; k < 5; k++) S.box(l, M.led, -9.9 + i * 2.2 - 0.6, -9.9 + i * 2.2 + 0.6, y1 - 0.08, y1 - 0.055, 11.8 + k * 2.8 - 0.12, 11.8 + k * 2.8 + 0.12);
  for (const e of [-1, 1]) S.box(l, T.wood, e * 10.9, e * 11.05, YR - 0.4, YR + 0.85, 9, 26);
  for (const z of [9, 26]) S.box(l, T.wood, -11, 11, YR - 0.4, YR + 0.85, z - 0.08, z + 0.08);

  // Portale: due setti e un architrave di travertino con il nome del Comune in lettere di bronzo, stemma sopra le porte
  for (const e of [-1, 1]) S.box(l, T.trav, e * 6, e * 7, 0, 12.7, -2.4, ZF, { solid: true, cam: true });
  S.box(l, T.trav, -6, 6, 9.7, 12.7, -2.4, -1.5);
  S.box(l, T.bronze, -6, 6, 9.62, 9.7, -2.42, -1.48);
  for (let x = -4.8; x < 5; x += 2.4) S.cyl(l, M.led, 0.1, 0.1, 0.03, x, 9.6, -1.95, { seg: 14 });
  letters(S, hall.name.toUpperCase(), 11.4, 1.55, 0, 11.2, -2.43, Math.PI, { key: `comune:${hall.name}` });
  const shield = canvasTexture(`hallCrest:${hall.city.id}`, 512, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#efe6d2'; g.beginPath(); g.arc(w / 2, h / 2, w / 2 - 4, 0, 7); g.fill(); crest(g, w / 2, h / 2, h * 0.86, hall.city); }, { srgb: true });
  hall.shield = shield;
  const cm = S.glow(new THREE.MeshStandardMaterial({ map: shield, emissiveMap: shield, emissive: 0xffffff, roughness: 0.5 }), 0.05, 0.55);
  hall.crestMat = cm;
  S.add(l, cm, new THREE.CircleGeometry(1.15, 48), 0, 7.3, ZF - 0.2, 0, Math.PI, 0, { uv: 'keep' });
  S.add(l, T.brass, new THREE.TorusGeometry(1.2, 0.09, 12, 56), 0, 7.3, ZF - 0.18);
  S.cyl(l, T.bronze, 1.2, 1.2, 0.08, 0, 7.3, ZF - 0.14, { rx: H, seg: 48 });
  // Porte, tappeto, orari
  const locked = () => hall.shut && S.local.z < ZF;
  for (const x of [-2.4, 2.4]) new AutoDoor(S, l, { x, z: ZF, w: 3, h: 2.7, mats: { glass: M.rail, steel: T.bronze }, locked });
  S.box(l, M.rubber, -4.2, 4.2, 0, 0.012, ZF + 0.4, ZF + 2.6);
  S.sign((g, w, h) => hoursPlate(g, w, h, hall), 1.1, 1.5, 5.2, 1.7, ZF - 0.12, Math.PI, { px: 210, key: 'hallHours' });
  S.box(l, T.bronze, 4.6, 5.8, 0.9, 2.5, ZF - 0.11, ZF - 0.06);
  S.spot(5.1, 0, 3.4, 1.7, 'leggere gli orari del Comune', (g) => g.townhall.hoursDialog());
  for (const [x, y] of [[-20, 4.4], [20, 4.4], [0, 8]]) S.lamp(x, y, 1, -2, 9);
}

function hoursPlate(g, w, h, hall) {
  g.fillStyle = '#17263a'; g.fillRect(0, 0, w, h);
  crest(g, w / 2, h * 0.15, h * 0.22, hall.city);
  const row = (t, y, s, o = {}) => fitText(g, tr(t), w / 2, h * y, w * 0.86, h * s, { align: 'center', ...o });
  row('Sportelli', 0.36, 0.075, { color: '#f0d9a4' });
  row('Dal lunedì al sabato', 0.45, 0.05, { weight: 500 });
  row(`${HALL_HOURS[0]}:00 – ${HALL_HOURS[1]}:00`, 0.53, 0.08);
  row('Atrio, mostra e sale', 0.67, 0.06, { color: '#f0d9a4' });
  row(`${HALL_OPEN[0]}:00 – ${HALL_OPEN[1]}:00`, 0.75, 0.07);
  row('Domenica e festivi: sportelli chiusi', 0.89, 0.042, { weight: 500, color: '#c9d4e2' });
}

/* ---------- Solai, controsoffitti, ballatoi, scala, ascensori ---------- */
function floors(S, M, T) {
  const slab = (x0, x1, z0, z1) => { S.box('f1', M.floor2, x0, x1, Y1 - 0.06, Y1, z0, z1); S.box('f1', M.white, x0, x1, Y1 - 0.42, Y1 - 0.06, z0, z1); S.solid(x0, x1, Y1 - 0.42, Y1, z0, z1); S.cam(x0, x1, Y1 - 0.42, Y1, z0, z1); };
  slab(-W + 0.1, -VX, ZF + 0.2, ZB); slab(VX, W - 0.1, ZF + 0.2, ZB);
  // Pianerottolo in fondo, con i vani dei due ascensori
  const L0 = 6.4 - 1.19, L1 = 6.4 + 1.19, la = 26.86, lb = 29.24;
  slab(-VX, VX, VZ, la); slab(-VX, VX, lb, ZB); slab(-VX, -L1, la, lb); slab(-L0, L0, la, lb); slab(L1, VX, la, lb);
  // Bordi con luce radente
  for (const e of [-1, 1]) { S.box('f1', T.travIn, e * (VX - 0.08), e * (VX + 0.02), Y1 - 0.5, Y1 + 0.03, ZF + 0.2, VZ); S.box('f1', M.led, e * (VX + 0.03), e * (VX + 0.1), Y1 - 0.47, Y1 - 0.43, ZF + 0.6, VZ); }
  S.box('f1', T.travIn, -VX, VX, Y1 - 0.5, Y1 + 0.03, VZ - 0.08, VZ + 0.02);
  // Controsoffitti con le linee di luce
  const ceil = (L, x0, x1, z0, z1, y, mat = M.ceiling) => {
    S.box(L, mat, x0, x1, y, y + 0.05, z0, z1);
    for (let z = z0 + 1.5; z < z1 - 0.7; z += 2.9) for (let x = x0 + 1.3; x < x1 - 1; x += 3.4) S.box(L, M.led, x, Math.min(x1 - 0.4, x + 1.9), y - 0.012, y + 0.01, z - 0.06, z + 0.06);
  };
  ceil('f0', -W + 0.2, -VX, ZF + 0.3, ZB, 4.94); ceil('f0', VX, W - 0.2, ZF + 0.3, ZB, 4.94); ceil('f0', -VX, VX, VZ, ZB, 4.94);
  ceil('f1', -W + 0.2, -11.05, ZF + 0.3, ZB, YR - 0.1); ceil('f1', 11.05, W - 0.2, ZF + 0.3, ZB, YR - 0.1);
  ceil('f1', -11.05, 11.05, ZF + 0.3, 8.9, YR - 0.1); ceil('f1', -11.05, 11.05, 26.1, ZB, YR - 0.1);
  // Colonne tonde a tutta altezza sul bordo dell'atrio
  for (const e of [-1, 1]) for (const z of [8.4, 14, 19.6, 25]) S.column('core', T.travIn, e * (VX + 0.42), z, 0, YR, 0.3, { collar: T.bronze, seg: 28 });
  // Parapetti dei ballatoi
  const r = { glass: M.rail, steel: T.brass };
  for (const e of [-1, 1]) { S.rail('f1', e * (VX + 0.02), ZF + 0.3, e * (VX + 0.02), VZ, Y1, r); S.rail('f1', Math.min(e * 2.4, e * VX), VZ + 0.02, Math.max(e * 2.4, e * VX), VZ + 0.02, Y1, r); }
  // Scalone e ascensori
  S.stairs('core', { x0: -2.4, x1: 2.4, z0: VZ - 10.24, z1: VZ, y0: 0, y1: Y1, mat: T.step, side: T.wood, glass: M.rail, steel: T.brass, led: M.led });
  S.understair('core', T.wood, -2.4, 2.4, VZ - 10.24, VZ, 0, Y1, {});
  const names = ['Piano terra · Sportelli', 'Primo piano · Consiglio e matrimoni'];
  for (const x of [-6.4, 6.4]) new Lift(S, 'core', { x, z: 28.05, side: -1, floors: [0, Y1], names, mats: M.lift, top: Y1 + 3.3 });
  // Parete di fondo rivestita di doghe, per tutta l'altezza
  S.box('core', T.slatsV, -AT, AT, 0, YR - 0.1, ZB - 0.12, ZB, { solid: true, cam: true });
  for (const e of [-1, 1]) { S.box('f0', M.wall, e * AT, e * W, 0, 4.94, ZB - 0.1, ZB, { solid: true, cam: true }); S.box('f1', M.wall, e * AT, e * W, Y1, YR - 0.1, ZB - 0.1, ZB, { solid: true, cam: true }); }
  for (const [x, y] of [[-26, 4.2], [-19, 4.2], [20, 4.2], [27, 4.2]]) S.lamp(x, y, 14, -2, 4.6);
  S.lamp(0, 9.5, 12, -2, 5); S.lamp(0, 9.5, 22, -2, 12);
  for (const x of [-23, 23]) { S.lamp(x, 9.6, 12, 4.6, 12); S.lamp(x, 9.6, 23, 4.6, 12); }
}

/* ---------- Atrio: stemma intarsiato nel pavimento, banco informazioni, segnaletica ---------- */
function atrium(S, M, T, hall) {
  const inlay = canvasTexture(`hallInlay:${hall.city.id}`, 1024, (g, w, h) => {
    const c = w / 2;
    g.clearRect(0, 0, w, h);
    const disc = (r, col) => { g.fillStyle = col; g.beginPath(); g.arc(c, c, r * c, 0, 7); g.fill(); };
    disc(0.99, '#8d7a5c'); disc(0.96, '#e6dcc6'); disc(0.8, '#6e2f2a'); disc(0.775, '#e6dcc6'); disc(0.5, '#8d7a5c'); disc(0.485, '#efe7d6');
    // Rosa dei venti a 16 punte
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, r = i % 4 === 0 ? 0.76 : i % 2 === 0 ? 0.68 : 0.6;
      for (const e of [-1, 1]) { g.fillStyle = e < 0 ? '#7d6a4b' : '#b89d6c'; g.beginPath(); g.moveTo(c + Math.sin(a) * r * c, c - Math.cos(a) * r * c); g.lineTo(c + Math.sin(a + e * 0.13) * 0.49 * c, c - Math.cos(a + e * 0.13) * 0.49 * c); g.lineTo(c + Math.sin(a) * 0.49 * c, c - Math.cos(a) * 0.49 * c); g.closePath(); g.fill(); }
    }
    crest(g, c, c, c * 0.82, hall.city);
    // Nome della città lungo l'anello
    const t = `${hall.name} · `.toUpperCase().repeat(2);
    g.fillStyle = '#4a3a22'; g.font = `600 ${w * 0.052}px Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    [...t].forEach((ch, i) => { const a = (i / t.length) * Math.PI * 2; g.save(); g.translate(c + Math.sin(a) * 0.88 * c, c - Math.cos(a) * 0.88 * c); g.rotate(a); g.fillText(ch, 0, 0); g.restore(); });
  }, { srgb: true });
  const im = S.lit(new THREE.MeshPhysicalMaterial({ map: inlay, transparent: true, roughness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.06, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), 0.22);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(2.7, 64).rotateX(-H).rotateY(Math.PI), im);
  disc.position.set(0, S.base + 0.004, 10.6);
  disc.receiveShadow = true;
  S.layer('f0').group.add(disc);
  // Linee guida a terra: blu verso gli sportelli, oro verso la mostra
  const line = (m, x0, x1, z0, z1) => S.box('f0', m, x0, x1, 0, 0.006, z0, z1);
  line(T.blue, -2.46, -2.34, ZF + 2.7, 7.36); line(T.blue, -13.6, -2.34, 7.24, 7.36);
  line(T.gold, 2.34, 2.46, ZF + 2.7, 7.06); line(T.gold, 2.34, 19, 6.94, 7.06);

  // Banco informazioni: arco di legno con il piano di marmo, insegna sospesa
  const ix = 6.4, iz = 11.2;
  const arc = (r0, r1, h, mat, y) => {
    const s = new THREE.Shape();
    s.absarc(0, 0, r1, -0.35, Math.PI + 0.35, false);
    s.absarc(0, 0, r0, Math.PI + 0.35, -0.35, true);
    const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 40 });
    g.rotateX(-H); // arco verso −Z (chi entra)
    S.add('f0', mat, g, ix, y, iz);
  };
  arc(1.15, 1.72, 0.94, T.slatsV, 0.06); arc(1.2, 1.66, 0.06, M.black, 0); arc(1.05, 1.86, 0.05, M.top, 1); arc(1.7, 1.74, 0.03, M.led, 0.9);
  for (const [w, d, x, z] of [[3.5, 0.62, 0, -1.4], [0.7, 1.9, -1.4, -0.4], [0.7, 1.9, 1.4, -0.4]]) S.solid(ix + x - w / 2, ix + x + w / 2, 0, 1.06, iz + z - d / 2, iz + z + d / 2);
  S.cyl('f0', T.bronze, 1.5, 1.5, 0.42, ix, 3.6, iz - 0.4, { seg: 56 });
  S.cyl('f0', M.white, 1.47, 1.47, 0.02, ix, 3.385, iz - 0.4, { seg: 56 });
  for (const r of [1.42, 0.8]) S.add('f0', M.led, new THREE.TorusGeometry(r, 0.026, 8, 72), ix, 3.375, iz - 0.4, H);
  for (let k = 0; k < 6; k++) { const a = (k * Math.PI) / 3; S.sign((g, w, h) => { g.fillStyle = '#1c4c78'; g.fillRect(0, 0, w, h); pictogram(g, 'info', h * 0.6, h / 2, h * 0.72, '#ffffff'); fitText(g, tr('Informazioni'), h * 1.15, h * 0.53, w - h * 1.3, h * 0.6); }, 1.34, 0.34, ix + Math.sin(a) * 1.515, 3.61, iz - 0.4 + Math.cos(a) * 1.515, a, { px: 150, key: 'hallInfo' }); }
  for (const e of [-0.9, 0.9]) S.cyl('f0', T.bronze, 0.012, 0.012, YR - 3.9, ix + e, (YR + 3.8) / 2, iz - 0.4, { seg: 6 });
  S.soft('f0', M.black, 0.52, 0.33, 0.035, ix + 0.75, 1.32, iz - 1.06, 0.01, Math.PI + 0.5);
  S.cyl('f0', M.black, 0.02, 0.09, 0.14, ix + 0.75, 1.12, iz - 1.06, { seg: 14 });
  for (const [x, c] of [[-0.9, T.gold], [-0.62, T.blue], [-0.34, T.paper]]) S.soft('f0', c, 0.2, 0.012, 0.28, ix + x, 1.062, iz - 1.42, 0.004, 0.2 * x);
  hall.info = { x: ix, z: iz, staff: [S.worker('f0', { shirt: 0x1c4c78, pants: 0x23262e, sleeves: 'long', female: true }, ix - 0.45, 0, iz - 0.5, Math.PI - 0.12), S.worker('f0', { shirt: 0xf0f0ec, pants: 0x1c2a3c, sleeves: 'long', female: false }, ix + 0.62, 0, iz - 0.28, Math.PI + 0.3)] };
  S.spot(ix, 0, iz - 2.2, 2, 'chiedere informazioni', (g) => g.townhall.info());

  // Indicazioni sospese all'ingresso dei due bracci e in cima alla scala
  const hang = (L, x, y, z, ry, items) => { const w = 5.2; S.box(L, M.black, x - (ry % Math.PI ? 0.05 : w / 2), x + (ry % Math.PI ? 0.05 : w / 2), y - 0.31, y + 0.31, z - (ry % Math.PI ? w / 2 : 0.05), z + (ry % Math.PI ? w / 2 : 0.05)); S.sign(wayfinding(items, { bg: '#14202f', ic: '#f0c25a' }), w, 0.6, x + Math.sin(ry) * 0.056, y, z + Math.cos(ry) * 0.056, ry, { px: 110 }); };
  hang('f0', -AT + 0.4, 4.1, 9.2, H, [{ icon: 'doc', text: 'Sportelli', sub: 'Documenti · certificati' }, { icon: 'health', text: 'Tessera sanitaria' }]);
  hang('f0', AT - 0.4, 4.1, 9.2, -H, [{ icon: 'info', text: 'La città in miniatura', sub: 'Mostra e albo pretorio' }]);
  S.sign(wayfinding([{ icon: 'stairs', text: 'Sala del Consiglio' }, { icon: 'crown', text: 'Sala dei Matrimoni' }], { bg: '#14202f', ic: '#f0c25a' }), 5.4, 0.56, 0, 4.66, VZ - 0.1, Math.PI, { px: 110 });
  S.box('f0', M.black, -2.76, 2.76, 4.36, 4.96, VZ - 0.09, VZ - 0.02);
  // Porte di servizio nella parete di fondo
  for (const [x, icon, t] of [[-11.2, 'wc', 'Toilette'], [0, 'doc', 'Archivio storico'], [11.2, 'info', 'Ufficio relazioni']]) {
    S.box('f0', T.door, x - 0.95, x + 0.95, 0, 2.4, ZB - 0.17, ZB - 0.12); S.box('f0', T.bronze, x - 1.02, x + 1.02, 2.4, 2.46, ZB - 0.2, ZB - 0.12);
    for (const e of [-0.12, 0.12]) S.cyl('f0', T.brass, 0.014, 0.014, 0.5, x + e, 1.1, ZB - 0.22, { seg: 10 });
    S.sign(wayfinding([{ icon, text: t }], { bg: '#14202f', ic: '#f0c25a' }), 1.7, 0.32, x, 2.66, ZB - 0.135, Math.PI, { px: 170 });
  }
  for (const [x, z, h, kind] of [[-7.6, 6.6, 3.2, 'kentia'], [7.6, 6.6, 3.2, 'kentia'], [-4.2, 24.2, 2.6, 'ficus'], [4.2, 24.2, 2.6, 'ficus']]) S.plant('f0', x, z, 0, { pot: M.pot, trunk: M.trunk, h, r: 0.46, kind });
  for (const [x, z, ry, st = 'auto'] of [[-4.6, 13.6, 0.6], [-3.8, 14.2, -2.3], [4.6, 20.4, 2.9, 'phone']]) S.person('f0', x, 0, z, ry, { state: st });
}

/* ---------- Sala d'attesa e sportelli ---------- */
function counters(S, M, T, hall) {
  const L = 'f0';
  // Distributore dei numeri, girato verso chi entra
  const F = unit(S, L, -11.4, 0, 10, 2.5);
  F.box(M.white, 0.62, 1.14, 0.34, 0, 0.57, 0, 0.05); F.box(T.blue, 0.64, 0.14, 0.36, 0, 0.1, 0, 0.02);
  F.geo(M.black, softBox(0.6, 0.66, 0.05, 0.02, 2), 0, 1.42, 0.04, -0.2);
  F.box(M.steel, 0.2, 0.05, 0.04, 0, 0.98, 0.172); F.box(M.black, 0.14, 0.014, 0.045, 0, 0.985, 0.175);
  F.solid(0.66, 1.7, 0.4, 0, 0.85, 0);
  const [tx, tz] = F.P(0, 0.075);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.58), new THREE.MeshBasicMaterial({ map: totemScreen(), toneMapped: false }));
  scr.position.set(tx, S.base + 1.42, tz);
  scr.rotation.set(-0.2, 2.5, 0, 'YXZ');
  S.layer(L).group.add(scr);
  F.sign((g, w, h) => { g.fillStyle = '#1c4c78'; g.fillRect(0, 0, w, h); pictogram(g, 'ticket', h * 0.7, h / 2, h * 0.66, '#f0c25a'); fitText(g, tr('Prendi il numero'), h * 1.3, h * 0.53, w - h * 1.5, h * 0.5); }, 1.5, 0.36, 0, 2.3, 0.032, { px: 180 });
  F.box(M.black, 1.54, 0.4, 0.05, 0, 2.3, 0); F.cyl(M.steel, 0.02, 0.02, 0.4, 0, 1.94, 0, 10);
  const [ux, uz] = F.P(0, 0.85);
  hall.totem = { x: ux, z: uz };
  S.spot(ux, 0, uz, 1.25, (g) => g.townhall.totemLabel(), (g) => g.townhall.openTotem());

  // Sedute: due blocchi di quattro file che guardano gli sportelli
  const pad = T.fabric, metal = M.steel;
  hall.benches = [];
  for (const x of [-28, -18.4]) for (let i = 0; i < 4; i++) hall.benches.push(S.seats(L, x, 9.6 + i * 2.4, 0, 6, 0, { pad, metal, prefix: 'ch', place: 'civic', pitch: 0.66 }));
  [[0, 1], [0, 4], [1, 3], [2, 0], [3, 4], [4, 2], [5, 5], [5, 1], [6, 3], [7, 0], [7, 4]].forEach(([b, i]) => S.sitOn(L, hall.benches[b], Math.min(i, hall.benches[b].seats.length - 1)));
  for (const [x, z] of [[-31.8, 7], [-23.2, 7], [-31.8, 19.4], [-13.9, 19.4]]) S.plant(L, x, z, 0, { pot: M.pot, trunk: M.trunk, h: 2, r: 0.38 });

  // Tabellone delle chiamate
  const board = hall.board = new BoardScreen(S, 1024, 384, { key: () => `${hall.open}|${hall.waiting}|${hall.calls.map((c) => c.num + c.desk).join()}|${Math.floor(hall.now || 0)}`, draw: (g, w, h) => paintBoard(g, w, h, hall), every: 0.4, reach: 60 });
  S.soft(L, M.black, 5.5, 2.14, 0.16, -23.2, 3.74, 21.2, 0.04);
  board.panel(L, 5.3, 1.98, -23.2, 3.74, 21.115, Math.PI);
  for (const e of [-2, 2]) S.cyl(L, M.steel, 0.02, 0.02, 0.4, -23.2 + e, 4.85, 21.2, { seg: 8 });

  // Sportelli: banco di marmo, lamelle, divisori, schermo, scanner, fotocamera per le fototessere, lettore delle carte
  const body = M.white, face = [];
  DESK_X.forEach((x, i) => {
    const on = STAFFED.includes(i), Q = unit(S, L, x, 0, DESK_Z, Math.PI);
    counter(Q, 2.2, { h: 1.06, d: 0.78, body, top: M.top, led: M.led, kick: M.steel, slats: T.slatsV });
    // Tratto basso accessibile accanto al banco
    Q.box(M.top, 0.62, 0.04, 0.72, 1.44, 0.76, 0, 0.01); Q.box(M.steel, 0.05, 0.74, 0.5, 1.72, 0.37, 0);
    Q.box(T.wood, 0.05, 1.86, 2.2, 1.5 + 0.29, 0.93, -0.62, 0.01); Q.solid(0.06, 1.86, 2.2, 1.79, 0.93, -0.62);
    Q.geo(M.black, softBox(0.54, 0.34, 0.035, 0.01, 2), -0.5, 1.36, -0.12, 0, Math.PI + 0.3); Q.cyl(M.black, 0.018, 0.08, 0.2, -0.5, 1.14, -0.12, 14);
    Q.box(M.black, 0.4, 0.02, 0.15, -0.34, 1.07, -0.28, 0.006);
    Q.box(M.white, 0.42, 0.12, 0.34, 0.62, 1.12, -0.14, 0.02); Q.box(M.black, 0.36, 0.012, 0.28, 0.62, 1.186, -0.14); // scanner
    Q.box(M.black, 0.09, 0.05, 0.15, 0.16, 1.09, 0.2, 0.012); // lettore delle carte
    Q.cyl(M.steel, 0.012, 0.016, 0.62, 0.92, 1.37, 0.04, 10); Q.cyl(M.black, 0.045, 0.05, 0.07, 0.92, 1.7, 0.06, 18, H); Q.cyl(M.chrome, 0.03, 0.03, 0.012, 0.92, 1.7, 0.1, 18, H);
    Q.box(T.paper, 0.21, 0.02, 0.3, -0.02, 1.072, -0.12, 0.004); Q.cyl(T.blue, 0.03, 0.028, 0.09, -0.86, 1.105, 0.1, 14);
    // Seduta alta dell'impiegato
    Q.box(M.leather, 0.48, 0.07, 0.46, 0, 0.68, -1.02, 0.03); Q.geo(M.leather, softBox(0.44, 0.5, 0.06, 0.03, 2), 0, 1.0, -1.27, 0.08); Q.cyl(M.steel, 0.03, 0.03, 0.62, 0, 0.36, -1.02, 12); Q.cyl(M.steel, 0.26, 0.29, 0.03, 0, 0.02, -1.02, 24);
    // Portale di legno con il numero dello sportello e il display della chiamata
    Q.box(T.wood, 3, 0.5, 0.1, 0.29, 2.72, -0.3, 0.01); Q.box(M.led, 2.9, 0.02, 0.04, 0.29, 2.46, -0.28);
    Q.sign((g, w, h) => { g.fillStyle = '#f0c25a'; g.fillRect(0, 0, w, h); fitText(g, String(i + 1), w / 2, h * 0.55, w * 0.8, h * 0.86, { align: 'center', color: '#15202e', weight: 700 }); }, 0.42, 0.42, -0.9, 2.72, -0.245, { px: 150 });
    const [fx, fz] = Q.P(0.42, -0.24);
    face.push([fx, fz, i]);
    if (on) {
      const st = S.worker(L, { shirt: [0xe9edf2, 0x35506b, 0xe9edf2, 0x7a2f3c, 0x2f5a4a, 0xe9edf2][i], pants: 0x23262e, sleeves: 'long', female: i % 2 === 0 }, x, 0, DESK_Z + 1.02, Math.PI, { seat: 0.72 });
      hall.desks.push({ i, x, z: DESK_Z - 0.86, staff: st });
      S.spot(x, 0, DESK_Z - 0.95, 1.05, (g) => g.townhall.deskLabel(i), (g) => g.townhall.deskUse(i));
    }
  });
  // Un solo canvas per i sei display (una draw call)
  const disp = new BoardScreen(S, 1152, 96, { key: () => `${hall.open}|${hall.nums.join()}`, draw: (g, w, h) => paintDesks(g, w, h, hall), every: 0.3, reach: 50 });
  const pos = [], uv = [], idx = [];
  for (const [x, z, i] of face) { // rivolti verso −Z: u cresce verso −X
    const n = pos.length / 3, hw = 0.92, hh = 0.2;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(x - a * hw, S.base + 2.72 + b * hh, z); uv.push((i + (a + 1) / 2) / 6, (b + 1) / 2); }
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  S.layer(L).group.add(new THREE.Mesh(g, disp.mat));

  // Retro: parete di legno con lo stemma, stampanti e armadi dei moduli; ingresso di servizio
  S.box(L, T.slatsV, -W + 0.1, -AT, 0, 4.94, 26.6, 26.74, { solid: true, cam: true });
  S.add(L, hall.crestMat, new THREE.CircleGeometry(0.85, 40), -23.2, 3.5, 26.58, 0, Math.PI, 0, { uv: 'keep' });
  S.add(L, T.brass, new THREE.TorusGeometry(0.88, 0.05, 10, 48), -23.2, 3.5, 26.57);
  for (const [x, w] of [[-29.4, 4], [-17.2, 4.4]]) { S.box(L, M.white, x - w / 2, x + w / 2, 0, 1.1, 26.1, 26.58, { solid: true }); for (let k = 1; k < w / 0.9; k++) S.box(L, M.steel, x - w / 2 + k * 0.9 - 0.006, x - w / 2 + k * 0.9 + 0.006, 0.05, 1.08, 26.085, 26.1); }
  for (const x of [-30.2, -28.4, -17.4]) { S.soft(L, M.white, 0.62, 0.42, 0.46, x, 1.31, 26.32, 0.03); S.box(L, M.black, x - 0.24, x + 0.24, 1.28, 1.32, 26.07, 26.1); S.box(L, T.paper, x - 0.15, x + 0.15, 1.27, 1.28, 25.92, 26.1); }
  hall.printer = { x: -28.4, z: 26.2 };
  S.box(L, M.wall, -AT - 0.1, -AT, 0, 4.94, DESK_Z + 0.4, 26.7, { solid: true, cam: true });
  // Il banco chiude il passaggio verso il retro
  S.solid(-W + 0.1, -31.2, 0, 1.1, DESK_Z - 0.35, DESK_Z + 0.35); S.box(L, T.wood, -W + 0.1, -31.1, 0, 1.05, DESK_Z - 0.3, DESK_Z + 0.3);
  S.solid(-13.9, -AT, 0, 1.1, DESK_Z - 0.35, DESK_Z + 0.35); S.box(L, T.wood, -13.95, -AT, 0, 1.05, DESK_Z - 0.3, DESK_Z + 0.3);
}

/** Schermata del distributore dei numeri. */
function totemScreen() {
  const c = document.createElement('canvas');
  c.width = 432; c.height = 464;
  const g = c.getContext('2d'), w = c.width, h = c.height;
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, '#173a5e'); gr.addColorStop(1, '#0d2338');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  fitText(g, tr('Tocca il servizio'), w / 2, h * 0.09, w * 0.9, h * 0.08, { align: 'center', color: '#f0d9a4' });
  [['A', 'Documenti d\'identità', 'doc', '#2a6fb0'], ['B', 'Tessera sanitaria', 'health', '#2f8a5a'], ['C', 'Certificati', 'ticket', '#a8701c']].forEach(([k, t, ic, col], i) => {
    const y = h * (0.18 + i * 0.27);
    g.fillStyle = col; rr(g, w * 0.06, y, w * 0.88, h * 0.23, 18); g.fill();
    fitText(g, k, w * 0.17, y + h * 0.122, w * 0.15, h * 0.17, { align: 'center', weight: 700 });
    pictogram(g, ic, w * 0.33, y + h * 0.115, h * 0.12, '#ffffff');
    fitText(g, tr(t), w * 0.43, y + h * 0.12, w * 0.48, h * 0.075);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.userData.sign = true;
  return t;
}

/** Tabellone: numero chiamato in grande, ultime chiamate, persone in attesa. */
function paintBoard(g, w, h, hall) {
  g.fillStyle = '#0b1522'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#1c4c78'; g.fillRect(0, 0, w, h * 0.17);
  fitText(g, tr('Sportelli del Comune'), w * 0.025, h * 0.09, w * 0.5, h * 0.11);
  const m = Math.floor(hall.now || 0) % 1440;
  fitText(g, `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, w * 0.975, h * 0.09, w * 0.2, h * 0.13, { align: 'right', color: '#f0c25a' });
  if (!hall.open) {
    fitText(g, tr('Sportelli chiusi'), w / 2, h * 0.52, w * 0.86, h * 0.24, { align: 'center', color: '#f0c25a' });
    fitText(g, `${tr('Dal lunedì al sabato')} · ${HALL_HOURS[0]}:00 – ${HALL_HOURS[1]}:00`, w / 2, h * 0.76, w * 0.8, h * 0.1, { align: 'center', color: '#c9d4e2', weight: 500 });
    return;
  }
  const [a, ...rest] = hall.calls;
  fitText(g, tr('Numero'), w * 0.03, h * 0.25, w * 0.25, h * 0.075, { color: '#8fa6bf', weight: 500 });
  fitText(g, tr('Sportello'), w * 0.36, h * 0.25, w * 0.2, h * 0.075, { color: '#8fa6bf', weight: 500 });
  fitText(g, a ? a.num : '–', w * 0.03, h * 0.53, w * 0.3, h * 0.44, { color: '#ffffff', weight: 700 });
  if (a) { g.fillStyle = '#f0c25a'; rr(g, w * 0.36, h * 0.35, w * 0.14, h * 0.38, 16); g.fill(); fitText(g, String(a.desk + 1), w * 0.43, h * 0.555, w * 0.12, h * 0.34, { align: 'center', color: '#0b1522', weight: 700 }); }
  g.fillStyle = '#1f3247'; g.fillRect(w * 0.555, h * 0.22, 3, h * 0.72);
  fitText(g, tr('Ultime chiamate'), w * 0.585, h * 0.25, w * 0.3, h * 0.075, { color: '#8fa6bf', weight: 500 });
  rest.slice(0, 4).forEach((c, i) => {
    const y = h * (0.385 + i * 0.145);
    if (i % 2 === 0) { g.fillStyle = 'rgba(255,255,255,0.045)'; g.fillRect(w * 0.575, y - h * 0.068, w * 0.4, h * 0.136); }
    fitText(g, c.num, w * 0.59, y, w * 0.2, h * 0.115, { color: '#dce6f2' });
    fitText(g, String(c.desk + 1), w * 0.93, y, w * 0.08, h * 0.115, { align: 'center', color: '#f0c25a' });
  });
  fitText(g, `${tr('In attesa')}: ${hall.waiting}`, w * 0.03, h * 0.88, w * 0.48, h * 0.1, { color: '#8fd0a8', weight: 500 });
}

/** Display dei sei sportelli affiancati nello stesso canvas. */
function paintDesks(g, w, h, hall) {
  g.fillStyle = '#0b1522'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 6; i++) {
    const x = (w / 6) * i, cw = w / 6, on = hall.open && hall.desks.some((d) => d.i === i), n = hall.nums[i];
    fitText(g, on ? n || tr('Libero') : tr('Chiuso'), x + cw / 2, h * 0.54, cw * 0.9, h * (n ? 0.86 : 0.56), { align: 'center', color: on ? (n ? '#f0c25a' : '#7fd59a') : '#5d6b7c' });
  }
}

/* ---------- Mostra: plastico della città, pannelli, albo pretorio, angolo lettura ---------- */
function exhibition(S, M, T, hall, world) {
  const L = 'f0', cx = 22.6, cz = 13.4, half = 2.3, y = 0.86;
  // Tavolo e plastico: strade, isolati, parchi e palazzi della città vera in scala 1:200 circa
  S.box(L, T.wood, cx - half - 0.12, cx + half + 0.12, 0.1, y - 0.04, cz - half - 0.12, cz + half + 0.12, { solid: true });
  S.box(L, M.black, cx - half, cx + half, 0, 0.1, cz - half, cz + half);
  S.box(L, T.brass, cx - half - 0.14, cx + half + 0.14, y - 0.04, y, cz - half - 0.14, cz + half + 0.14);
  S.box(L, M.led, cx - half + 0.1, cx + half - 0.1, 0.06, 0.09, cz - half - 0.03, cz + half + 0.03);
  const D0 = world.mapData, ext = 450, k = half / ext, base = canvasTexture(`hallMap:${world.city.id}`, 1024, (g, w) => {
    const p = (v) => ((v + ext) / (2 * ext)) * w;
    g.fillStyle = '#3a3f45'; g.fillRect(0, 0, w, w);
    for (const b of D0.blocks) { g.fillStyle = b.park ? '#5c8a3f' : '#8f8a7e'; const s = (b.size / (2 * ext)) * w; g.fillRect(p(b.x) - s / 2, p(b.z) - s / 2, s, s); }
    g.strokeStyle = '#e6e0cf'; g.lineWidth = 1; g.setLineDash([5, 5]);
    for (let i = -7; i <= 7; i++) for (const o of [0, 1]) { g.beginPath(); o ? g.moveTo(p(i * 58 - 29), 0) : g.moveTo(0, p(i * 58 - 29)); o ? g.lineTo(p(i * 58 - 29), w) : g.lineTo(w, p(i * 58 - 29)); g.stroke(); }
  }, { srgb: true });
  const top = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, half * 2).rotateX(-H).rotateY(Math.PI), S.lit(new THREE.MeshStandardMaterial({ map: base, roughness: 0.85 }), 0.16));
  top.position.set(cx, S.base + y + 0.003, cz);
  top.receiveShadow = true;
  const tall = { rich: [26, 78], middle: [14, 36], worker: [7, 14], poor: [9, 22], church: [18, 26], suburb: [6, 8], villas: [6, 8] }, col = { rich: 0x7fa3bb, middle: 0xc4ad84, worker: 0x8f8c86, poor: 0xb07f58, church: 0xe0b64c, suburb: 0xb86a47, villas: 0xc08a5e };
  const list = D0.buildings.filter((b) => b.district !== 'car' && Math.abs(b.x) < ext - 8 && Math.abs(b.z) < ext - 8), inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), S.lit(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }), 0.05), Math.max(1, list.length));
  const m4 = new THREE.Matrix4(), c = new THREE.Color();
  list.forEach((b, i) => {
    const [h0, h1] = tall[b.district] || [8, 12], q = ((Math.sin(b.x * 12.9898 + b.z * 78.233) * 43758.5453) % 1 + 1) % 1, h = (h0 + (h1 - h0) * q) * k * 1.25;
    // Il plastico è orientato come la mappa: nord (−Z del mondo) verso il fondo della sala
    inst.setMatrixAt(i, m4.makeScale(b.w * k, h, b.d * k).setPosition(cx - b.x * k, S.base + y + h / 2, cz - b.z * k));
    inst.setColorAt(i, c.set(col[b.district] || 0xc8c0b0).multiplyScalar(0.86 + q * 0.2));
  });
  inst.castShadow = inst.receiveShadow = true;
  inst.computeBoundingSphere();
  S.layer(L).group.add(top, inst);
  // Teca di vetro bassa e puntatore luminoso su piazza, ospedale, stazione…
  for (const [a, b, r] of [[0, -half, 0], [0, half, 0], [-half, 0, H], [half, 0, H]]) S.add(L, M.rail, new THREE.PlaneGeometry(half * 2, 0.42), cx + a, y + 0.21, cz + b, 0, r, 0);
  hall.model = { x: cx, z: cz };
  S.spot(cx - half - 0.9, 0, cz, 1.9, 'guardare il plastico della città', (g) => g.townhall.modelInfo());
  S.spot(cx, 0, cz - half - 0.9, 1.9, 'guardare il plastico della città', (g) => g.townhall.modelInfo());
  for (const e of [-1.3, 0, 1.3]) { S.cyl(L, M.black, 0.1, 0.13, 0.24, cx + e, 4.2, cz, { seg: 18 }); S.cyl(L, M.led, 0.085, 0.085, 0.02, cx + e, 4.07, cz, { seg: 18 }); S.cyl(L, M.black, 0.012, 0.012, 0.6, cx + e, 4.62, cz, { seg: 8 }); }

  // Pannelli della mostra
  const themes = [['La città ieri', 'Le origini, le mura, il porto', '#8d5a34'], ['La città oggi', 'Quartieri, parchi e grandi opere', '#1c4c78'], ['La città domani', 'Energia pulita e strade a misura di persona', '#1f6b4a'], ['Le nostre feste', 'Santi patroni, sport e musica', '#8d1f4a']];
  const art = canvasTexture(`hallShow:${hall.city.id}`, 1024, (g, w, h) => themes.forEach(([t, s, c0], i) => { g.save(); g.translate((i % 2) * (w / 2), i < 2 ? 0 : h / 2); panel(g, w / 2, h / 2, t, s, c0, i, hall.city); g.restore(); }), { srgb: true, w: 1024, h: 932 });
  const quads = [];
  themes.forEach((t, i) => {
    const x = 16.2 + (i % 2) * 13, z = i < 2 ? 7.4 : 20.4, F = unit(S, L, x, 0, z, i < 2 ? 0.2 : Math.PI - 0.2);
    F.box(M.white, 2.3, 2.1, 0.07, 0, 1.25, 0, 0.01); for (const e of [-1, 1]) F.box(M.steel, 0.05, 2.3, 0.05, e * 1.12, 1.15, 0); F.box(M.steel, 2.4, 0.03, 0.5, 0, 0.015, 0);
    F.solid(2.4, 2.3, 0.2, 0, 1.15, 0);
    const ry = i < 2 ? 0.2 : Math.PI - 0.2, u = (i % 2) / 2, v = i < 2 ? 0.5 : 0;
    for (const e of [0, Math.PI]) quads.push([x + Math.sin(ry + e) * 0.037, 1.25, z + Math.cos(ry + e) * 0.037, ry + e, 2.2, 2, u, v, u + 0.5, v + 0.5]);
  });
  prints(S, L, art, quads);

  // Albo pretorio sulla parete di fondo, angolo lettura con divani e libreria
  const ax = 21, az = ZB - 0.12;
  S.box(L, T.bronze, ax - 2.5, ax + 2.5, 0.95, 2.75, az - 0.05, az); S.box(L, T.fabric, ax - 2.42, ax + 2.42, 1.03, 2.5, az - 0.07, az - 0.04);
  for (let i = 0; i < 12; i++) { const px = ax - 2.05 + (i % 6) * 0.82, py = 2.12 - Math.floor(i / 6) * 0.68; S.box(L, i % 5 === 2 ? T.gold : T.paper, px - 0.19, px + 0.19, py - 0.27, py + 0.27, az - 0.078, az - 0.07); for (let r = 0; r < 6; r++) S.box(L, M.black, px - 0.15, px + 0.15 - (r % 3) * 0.05, py + 0.16 - r * 0.065, py + 0.172 - r * 0.065, az - 0.081, az - 0.078); }
  S.text('Albo pretorio', 3, 0.26, ax, 2.62, az - 0.056, Math.PI, { bg: '#14202f', fg: '#f0d9a4', px: 150 });
  S.spot(ax, 0, az - 1.1, 1.9, 'leggere l\'albo pretorio', (g) => g.townhall.noticeBoard());
  const sofa = (x, z, ry, n) => { const F = unit(S, L, x, 0, z, ry), w = n * 0.72 + 0.3; F.box(T.fabric2, w, 0.3, 0.86, 0, 0.27, 0, 0.06); F.box(T.fabric2, w, 0.5, 0.2, 0, 0.62, -0.36, 0.07); for (const e of [-1, 1]) F.box(T.fabric2, 0.18, 0.5, 0.86, e * (w / 2 - 0.09), 0.36, 0, 0.06); for (let i = 0; i < n; i++) F.box(T.fabric2, 0.7, 0.16, 0.66, (i - (n - 1) / 2) * 0.72, 0.42, 0.06, 0.06); F.solid(w, 0.42, 0.86, 0, 0.21, 0); F.solid(w, 0.9, 0.2, 0, 0.45, -0.36); const b = S.world.addBench('ch', S.wx(x), S.base, S.base + 0.5, S.wz(z), S.wa(ry), n * 0.72, 'site'); b.local = { x, y: 0.03, z, facing: ry }; return b; };
  const s0 = sofa(28.6, 25.6, 0, 3), s1 = sofa(31.4, 27.4, -H, 2);
  S.sitOn(L, s0, 0); S.sitOn(L, s1, 1);
  const Q = unit(S, L, 28.6, 0, 27.4, 0); Q.box(M.top, 1.2, 0.04, 0.6, 0, 0.4, 0, 0.01); for (const e of [-0.5, 0.5]) Q.box(T.bronze, 0.04, 0.38, 0.5, e, 0.19, 0); Q.solid(1.2, 0.42, 0.6, 0, 0.21, 0);
  for (const [x, m] of [[-0.3, T.blue], [0.02, T.gold], [0.32, T.paper]]) Q.box(m, 0.22, 0.012, 0.3, x, 0.43, 0.04, 0.003);
  S.plant(L, 31.9, 24, 0, { pot: M.pot, trunk: M.trunk, h: 2.4, r: 0.42, kind: 'ficus' });
  S.plant(L, 14.6, 28.6, 0, { pot: M.pot, trunk: M.trunk, h: 2.6, r: 0.42, kind: 'kentia' });
  for (const [x, z, ry, st = 'auto'] of [[cx - 3.1, cz + 0.6, 1.5], [cx + 0.7, cz - 3.2, -0.15], [19.6, 28.2, 0.2], [17, 9, 3.3, 'phone']]) S.person(L, x, 0, z, ry, { state: st });
}

/** Stampe opache da un solo canvas, illuminate dalla sala: [x, y, z, ry, larghezza, altezza, u0, v0, u1, v1]. */
export function prints(S, layer, map, quads) {
  const pos = [], nor = [], uv = [], idx = [];
  for (const [x, y, z, ry, w, h, u0, v0, u1, v1] of quads) {
    const n = pos.length / 3, c = Math.cos(ry), s = Math.sin(ry);
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(x + (a * c * w) / 2, S.base + y + (b * h) / 2, z - (a * s * w) / 2); nor.push(s, 0, c); uv.push(a < 0 ? u0 : u1, b < 0 ? v0 : v1); }
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, S.lit(new THREE.MeshStandardMaterial({ map, roughness: 0.72 }), 0.3));
  S.layer(layer).group.add(m);
  return m;
}

/** Pannello illustrato della mostra: titolo, veduta stilizzata, colonne di testo. */
function panel(g, w, h, title, sub, c0, i, city) {
  g.fillStyle = '#f6f1e6'; g.fillRect(0, 0, w, h);
  const x0 = w * 0.06, x1 = w * 0.94, y0 = h * 0.24, y1 = h * 0.66;
  g.fillStyle = c0; g.fillRect(0, 0, w, h * 0.03);
  fitText(g, tr(title), x0, h * 0.1, w * 0.6, h * 0.1, { color: c0, weight: 700 });
  fitText(g, tr(sub), x0, h * 0.185, w * 0.7, h * 0.042, { color: '#4a4338', weight: 500 });
  crest(g, w * 0.87, h * 0.12, h * 0.17, city);
  g.save();
  g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.clip();
  const sky = g.createLinearGradient(0, y0, 0, y1);
  sky.addColorStop(0, ['#e8c58d', '#9cc7e0', '#bfe3d0', '#3b2b57'][i]); sky.addColorStop(1, ['#f7ead0', '#eaf4f8', '#f1f8ee', '#d9698a'][i]);
  g.fillStyle = sky; g.fillRect(x0, y0, x1 - x0, y1 - y0);
  // Profilo della città: torri, tetti, cupole secondo il tema
  let s = hashOf(city.id) + i * 97;
  const rnd = () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296);
  for (let r = 0; r < 3; r++) {
    g.fillStyle = c0; g.globalAlpha = 0.28 + r * 0.28;
    let x = x0 - 10;
    while (x < x1) {
      const bw = w * (0.03 + rnd() * 0.05), bh = (y1 - y0) * ((i === 0 ? 0.2 : 0.34) - r * 0.07 + rnd() * (i === 0 ? 0.18 : 0.36));
      g.fillRect(x, y1 - bh, bw + 1, bh);
      if (i === 0 && rnd() < 0.4) { g.beginPath(); g.moveTo(x - 2, y1 - bh); g.lineTo(x + bw / 2, y1 - bh - bw * 0.6); g.lineTo(x + bw + 2, y1 - bh); g.fill(); }
      if (rnd() < 0.12) { g.beginPath(); g.arc(x + bw / 2, y1 - bh, bw / 2, Math.PI, 0); g.fill(); }
      x += bw + 1;
    }
  }
  g.globalAlpha = 1;
  if (i === 2) for (let k = 0; k < 3; k++) { const px = x0 + (x1 - x0) * (0.2 + k * 0.28), py = y0 + (y1 - y0) * 0.42; g.strokeStyle = '#ffffff'; g.lineWidth = w * 0.008; g.beginPath(); g.moveTo(px, y1); g.lineTo(px, py); for (let b = 0; b < 3; b++) { const a = b * 2.094 + k; g.moveTo(px, py); g.lineTo(px + Math.cos(a) * w * 0.06, py + Math.sin(a) * w * 0.06); } g.stroke(); }
  if (i === 3) for (let k = 0; k < 7; k++) { const px = x0 + (x1 - x0) * rnd(), py = y0 + (y1 - y0) * (0.1 + rnd() * 0.35); g.strokeStyle = ['#ffd36b', '#ff9ec0', '#9fe0ff'][k % 3]; g.lineWidth = 2; for (let b = 0; b < 12; b++) { const a = b * 0.5236, q = w * (0.02 + rnd() * 0.03); g.beginPath(); g.moveTo(px + Math.cos(a) * q * 0.3, py + Math.sin(a) * q * 0.3); g.lineTo(px + Math.cos(a) * q, py + Math.sin(a) * q); g.stroke(); } }
  g.restore();
  g.fillStyle = '#6b6354';
  for (let col = 0; col < 3; col++) for (let r = 0; r < 9; r++) g.fillRect(x0 + col * w * 0.305, h * (0.71 + r * 0.026), w * (0.27 - (r === 8 ? 0.12 : rnd() * 0.03)), h * 0.009);
}
