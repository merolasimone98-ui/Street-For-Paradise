// Agenzia Assicurativa (Centro Civico): un volume di vetro verde sorretto da una maglia di diagonali bianche, sospeso sopra
// l'ingresso arretrato, con il giardino pensile sul tetto. Dentro: hall a doppia altezza con reception, salotto d'attesa e
// angolo caffè, la Vespa d'epoca della prima polizza, quattro consulenti sotto il ballatoio; al primo piano gli uffici, la
// sala riunioni e l'Ufficio Sinistri. Il servizio di gioco è in insurance.js. Facciata a z = 0, interno verso +Z.
import * as THREE from 'three';
import { BigSite, modernMats, AutoDoor, Lift } from './bigbuild.js';
import { BM, fitText, wayfinding, panoramicGlass, frostedGlass } from './bigmat.js';
import { PBR, softBox } from './pbrtex.js';
import { unit, counter, chair, espresso } from './shopkit.js';
import { Street, streetMats, ParkedFleet, LightPools } from './streetkit.js';
import { CIVIC, AGENCY_HOURS } from './civicdata.js';
import { floodlit } from './floodlight.js';
import { INSURER } from './papers.js';
import { tr } from './i18n.js';

const W = 22, D = 36, ZF = 4, ZU = 0.7, ZB = 28, VZ = 16, Y1 = 5.2, YR = 10.6, H = Math.PI / 2;
const GREEN = '#0d6f63', DEEP = '#07352f', GOLD = '#f0c25a';
export const ADVISOR_X = [-15, -5, 5, 15], ADVISOR_Z = 21.6;

/** Marchio dell'agenzia: scudo con il sole che sorge sulla strada. */
export function agencyMark(g, cx, cy, s, { bg = GREEN, fg = '#ffffff', sun = GOLD } = {}) {
  const w = s * 0.8, h = s;
  g.save();
  g.beginPath();
  g.moveTo(cx, cy - h / 2); g.quadraticCurveTo(cx + w * 0.3, cy - h * 0.38, cx + w / 2, cy - h * 0.4);
  g.quadraticCurveTo(cx + w * 0.54, cy + h * 0.2, cx, cy + h / 2); g.quadraticCurveTo(cx - w * 0.54, cy + h * 0.2, cx - w / 2, cy - h * 0.4);
  g.quadraticCurveTo(cx - w * 0.3, cy - h * 0.38, cx, cy - h / 2); g.closePath();
  g.fillStyle = bg; g.fill(); g.lineWidth = s * 0.05; g.strokeStyle = fg; g.stroke(); g.clip();
  g.fillStyle = sun; g.beginPath(); g.arc(cx, cy + s * 0.02, s * 0.17, Math.PI, 0); g.fill();
  g.strokeStyle = sun; g.lineWidth = s * 0.032;
  for (let i = 0; i < 5; i++) { const a = Math.PI + (Math.PI * (i + 0.5)) / 5; g.beginPath(); g.moveTo(cx + Math.cos(a) * s * 0.21, cy + s * 0.02 + Math.sin(a) * s * 0.21); g.lineTo(cx + Math.cos(a) * s * 0.29, cy + s * 0.02 + Math.sin(a) * s * 0.29); g.stroke(); }
  g.fillStyle = fg; g.beginPath(); g.moveTo(cx - s * 0.03, cy + s * 0.06); g.lineTo(cx + s * 0.03, cy + s * 0.06); g.lineTo(cx + s * 0.17, cy + h / 2); g.lineTo(cx - s * 0.17, cy + h / 2); g.closePath(); g.fill();
  g.fillStyle = bg; for (let i = 0; i < 3; i++) g.fillRect(cx - s * 0.012, cy + s * (0.1 + i * 0.12), s * 0.024, s * 0.07);
  g.restore();
}

export function buildAgencyHouse(world) {
  const A = CIVIC.agency, S = new BigSite(world, { id: 'agency', x: A.x, z: CIVIC.z1, flip: true, base: 0.14, seed: 7717, bounds: { x0: -23, x1: 23, z0: -3, z1: 37 } });
  const M = modernMats(S, { accent: 0x0d6f63, floor: 0xd4d6d2, tint: 0xa9d2c6 });
  const T = {
    skin: panoramicGlass({ tint: 0x7fbfae, opacity: 0.26, reflect: 1.55 }), white: floodlit(BM.paint(0xd3d6d4, { rough: 0.38, metal: 0.25 }), { base: S.base, h: 14, k: 0.3, tone: 0xe6fff4 }), dark: BM.alu(0x24302f, { key: 'aluG', size: 3, nx: 2, ny: 2 }), panel: BM.alu(0xc6ccca, { key: 'aluW', size: 3, nx: 1, ny: 2 }),
    oak: S.lit(BM.panelWood(0xb98a57, { key: 'oakA', size: 2.4 }), 0.3), slats: S.lit(BM.slats(0xbf9159, { vertical: true, key: 'slatA' }), 0.32), felt: S.lit(PBR.fabric(0x2e6158), 0.26), sofa: S.lit(PBR.fabric(0xd5cbb8), 0.28), sofa2: S.lit(PBR.fabric(0x2e6158), 0.26),
    rug: S.lit(BM.carpet(0x9db0a7, { key: 'rugA' }), 0.28), brass: PBR.brass(0xb8924e, { rough: 0.3 }), paper: S.lit(BM.paint(0xf2eee3, { rough: 0.8 }), 0.35), stone: BM.pavers(0xaeb0aa, { key: 'pavG', size: 3, nx: 2, ny: 3 }),
  };
  M.floor.envMapIntensity *= 0.55;
  const ag = { S, name: tr(INSURER), desks: [], shut: false, T };
  shell(S, M, T, ag);
  inside(S, M, T, ag);
  ground(S, M, T, ag);
  upper(S, M, T, ag);
  S.finish();
  return ag;
}

/* ---------- Involucro ---------- */
function shell(S, M, T, ag) {
  const l = 'shell', fr = T.white;
  S.box(l, T.stone, -W - 0.6, W + 0.6, -0.3, 0, -1.2, ZF, { solid: true });
  S.box(l, M.floor, -W, W, -0.3, 0, ZF, ZB, { solid: true });
  // Piano terra arretrato: vetro chiaro con le porte; volume sospeso di vetro verde
  S.glassWall(l, { axis: 'x', at: ZF, a0: -W, a1: W, y0: 0, y1: Y1 - 0.5, bay: 2.75, rows: [2.86], glass: M.glass, frame: M.frame, gaps: [[-1.7, 1.7, 2.7]] });
  S.glassWall(l, { axis: 'x', at: ZU, a0: -W, a1: W, y0: Y1 - 0.5, y1: YR, bay: 2.2, rows: [Y1 + 2.6], glass: T.skin, frame: M.frame, depth: 0.1, post: 0.05 });
  for (const e of [-1, 1]) {
    S.glassWall(l, { axis: 'z', at: e * W, a0: ZF, a1: 20, y0: 0, y1: Y1 - 0.5, bay: 2.75, rows: [2.86], glass: M.glass, frame: M.frame });
    S.glassWall(l, { axis: 'z', at: e * W, a0: ZU, a1: 20, y0: Y1 - 0.5, y1: YR, bay: 2.2, rows: [Y1 + 2.6], glass: T.skin, frame: M.frame, depth: 0.1, post: 0.05 });
    S.box(l, T.panel, e * (W - 0.28), e * W, 0, YR, 20, D, { solid: true, cam: true });
  }
  S.box(l, T.panel, -W, W, 0, YR, D - 0.28, D, { solid: true, cam: true });
  const win = new THREE.MeshPhysicalMaterial({ color: 0x121f1d, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.3 }), warm = S.glow(new THREE.MeshPhysicalMaterial({ color: 0x2b2418, emissive: 0xffc88a, roughness: 0.1, clearcoat: 1 }), 0.05, 0.8);
  for (const y of [1.2, Y1 + 1.2]) { for (let i = 0; i < 8; i++) S.box(l, (i * 5 + Math.round(y)) % 4 ? win : warm, -19.2 + i * 5.5 - 1.9, -19.2 + i * 5.5 + 1.9, y, y + 2, D - 0.01, D + 0.03); for (const e of [-1, 1]) for (const z of [24, 30.5]) S.box(l, z > 28 ? warm : win, e * (W - 0.01), e * (W + 0.03), y, y + 2, z - 1.8, z + 1.8); }
  // Davanzale del volume sospeso (solaio di 3,3 m sopra l'ingresso), con il controsoffitto di legno e i faretti
  S.box(l, T.dark, -W, W, Y1 - 0.5, Y1 - 0.04, ZU, ZF + 0.1, { solid: true, cam: true });
  S.box(l, T.slats, -W + 0.2, W - 0.2, Y1 - 0.56, Y1 - 0.5, ZU + 0.1, ZF - 0.1);
  for (let x = -19.25; x <= 19.3; x += 2.75) S.cyl(l, M.led, 0.1, 0.1, 0.02, x, Y1 - 0.57, 2.3, { seg: 14 });
  // Maglia di diagonali bianche davanti al vetro: campate di 5,5 m
  const y0 = Y1 - 0.5, y1 = YR, zz = ZU - 0.24;
  const bar = (axis, at, a, ya, b, yb, k = 0.17) => { const len = Math.hypot(b - a, yb - ya), g = new THREE.BoxGeometry(k, len, k), t = Math.atan2(b - a, yb - ya); axis === 'x' ? S.add(l, fr, g, (a + b) / 2, (ya + yb) / 2, at, 0, 0, -t) : S.add(l, fr, g, at, (ya + yb) / 2, (a + b) / 2, t, 0, 0); };
  for (let i = 0; i < 8; i++) { const a = -W + i * 5.5, m = a + 2.75; bar('x', zz, a, y0, m, y1); bar('x', zz, m, y1, a + 5.5, y0); }
  for (const e of [-1, 1]) for (let i = 0; i < 3; i++) { const a = ZU + i * 6.43, m = a + 3.2; bar('z', e * (W + 0.24), a, y0, m, y1); bar('z', e * (W + 0.24), m, y1, a + 6.43, y0); }
  for (const y of [y0 - 0.02, y1 + 0.02]) { S.box(l, fr, -W - 0.36, W + 0.36, y - 0.14, y + 0.14, zz - 0.12, zz + 0.12); for (const e of [-1, 1]) S.box(l, fr, e * (W + 0.12), e * (W + 0.36), y - 0.14, y + 0.14, zz - 0.12, 20.1); }
  // Pilastri a V sotto lo sbalzo
  for (const x of [-16.5, -5.5, 5.5, 16.5]) for (const e of [-1, 1]) { bar('x', 1.5, x, 0, x + e * 1.4, Y1 - 0.52, 0.24); }
  for (const x of [-16.5, -5.5, 5.5, 16.5]) { S.solid(x - 0.45, x + 0.45, 0, 2.2, 1.3, 1.7); S.cyl(l, fr, 0.34, 0.4, 0.1, x, 0.05, 1.5, { seg: 22 }); }
  // Tetto con parapetto di vetro e giardino pensile
  S.box(l, T.dark, -W - 0.3, W + 0.3, YR, YR + 0.5, ZU - 0.4, D + 0.3, { solid: true, cam: true });
  S.box(l, BM.pavers(0xa9a69c, { key: 'pavR', size: 2.4 }), -W + 0.2, W - 0.2, YR + 0.5, YR + 0.53, ZU + 0.2, D - 0.2);
  const K = streetMats(S);
  for (let i = 0; i < 5; i++) { const x = -17.6 + i * 8.8; S.soft(l, K.conc, 6.4, 0.5, 1.3, x, YR + 0.76, 2.1, 0.03); S.box(l, K.soil, x - 3.1, x + 3.1, YR + 0.98, YR + 1.02, 1.55, 2.65); S.hedge(l, x - 3, x + 3, 1.6, 2.6, YR + 1, 0.75); }
  for (const [x, z] of [[-14, 10], [-4, 13], [7, 9.4], [15.6, 13.4]]) { S.soft(l, K.conc, 2.2, 0.7, 2.2, x, YR + 0.85, z, 0.04); Street.tree(S, l, K, x, YR + 1.14, z, { h: 3.9, r: 1.5, grate: false }); }
  S.add(l, M.rail, new THREE.PlaneGeometry(W * 2, 0.95), 0, YR + 1, ZU - 0.2);
  // Insegna luminosa sul volume e scudo all'angolo
  S.box(l, T.dark, -9.4, 9.4, 8.05, 9.95, zz - 0.36, zz - 0.14);
  S.sign((g, w, h) => {
    g.fillStyle = DEEP; g.fillRect(0, 0, w, h);
    agencyMark(g, h * 0.62, h * 0.5, h * 0.8);
    const [a, ...b] = ag.name.split(' ');
    fitText(g, a.toUpperCase(), h * 1.2, h * 0.37, w - h * 1.4, h * 0.46, { weight: 700 });
    fitText(g, b.join(' '), h * 1.2, h * 0.75, w - h * 1.4, h * 0.27, { weight: 400, color: '#bfe6db' });
  }, 18.6, 1.8, 0, 9, zz - 0.37, Math.PI, { px: 72 });
  S.box(l, M.led, -9.4, 9.4, 8, 8.04, zz - 0.36, zz - 0.3);
  // Porta scorrevole, zerbino, orari
  new AutoDoor(S, l, { x: 0, z: ZF, w: 3.4, h: 2.7, mats: { glass: M.rail, steel: M.steel }, locked: () => ag.shut && S.local.z < ZF });
  S.box(l, M.rubber, -1.9, 1.9, 0, 0.012, ZF + 0.4, ZF + 2.4);
  S.box(l, T.dark, 2.5, 3.6, 0.95, 2.35, ZF - 0.12, ZF - 0.07);
  S.sign((g, w, h) => {
    g.fillStyle = DEEP; g.fillRect(0, 0, w, h);
    agencyMark(g, w / 2, h * 0.21, h * 0.27);
    fitText(g, tr('Aperto tutti i giorni'), w / 2, h * 0.48, w * 0.84, h * 0.08, { align: 'center', color: '#bfe6db', weight: 500 });
    fitText(g, `${AGENCY_HOURS[0]}:00 – ${AGENCY_HOURS[1]}:00`, w / 2, h * 0.62, w * 0.84, h * 0.13, { align: 'center' });
    fitText(g, tr('Auto · Moto · Scooter · Quad'), w / 2, h * 0.82, w * 0.84, h * 0.065, { align: 'center', color: GOLD, weight: 500 });
  }, 1, 1.3, 3.05, 1.65, ZF - 0.13, Math.PI, { px: 210 });
  S.spot(3, 0, 2.8, 1.6, 'leggere gli orari dell\'agenzia', (g) => g.insurance.hoursDialog());
  const pools = [];
  for (const x of [-11, 0, 11]) pools.push([x, 0, 1.4, 5]);
  for (const e of [-1, 1]) for (const z of [6, 16]) { S.cyl(l, K.lamp, 0.1, 0.1, 0.4, e * (W + 1.6), 0.1, z, { seg: 14 }); pools.push([e * (W + 1.6), -0.1, z, 2.4]); }
  new LightPools(S, 'shell', pools, { color: 0xd8ffee, k: 0.32 });
  for (const x of [-12, 0, 12]) S.lamp(x, 4.2, 1, -2, 7);
}

/* ---------- Solai, scala, ascensore ---------- */
function inside(S, M, T, ag) {
  const slab = (x0, x1, z0, z1) => { S.box('f1', T.rug, x0, x1, Y1 - 0.04, Y1, z0, z1); S.box('f1', M.white, x0, x1, Y1 - 0.42, Y1 - 0.04, z0, z1); S.solid(x0, x1, Y1 - 0.42, Y1, z0, z1); S.cam(x0, x1, Y1 - 0.42, Y1, z0, z1); };
  slab(-W + 0.1, W - 0.1, VZ, ZB);
  S.box('f1', T.oak, -W + 0.1, W - 0.1, Y1 - 0.48, Y1 + 0.03, VZ - 0.08, VZ + 0.02);
  S.box('f1', M.led, -W + 0.6, W - 0.6, Y1 - 0.45, Y1 - 0.41, VZ - 0.13, VZ - 0.08);
  const ceil = (L, x0, x1, z0, z1, y, mat = M.ceiling) => { S.box(L, mat, x0, x1, y, y + 0.05, z0, z1); };
  ceil('f0', -W + 0.2, W - 0.2, VZ, ZB, 4.74); ceil('f1', -W + 0.2, W - 0.2, ZU + 0.2, ZB, YR - 0.12);
  // Luci: linee continue sotto il ballatoio, anelli sospesi nella hall
  for (const z of [18.2, 21.6, 25]) for (let x = -19; x < 19; x += 5.2) S.box('f0', M.led, x, x + 3.6, 4.72, 4.745, z - 0.05, z + 0.05);
  for (const z of [18.4, 22.4, 26]) for (let x = -19; x < 19; x += 5.2) S.box('f1', M.led, x, x + 3.6, YR - 0.14, YR - 0.115, z - 0.05, z + 0.05);
  for (const [x, z, r, y] of [[-12.6, 9.6, 1.9, 8.3], [-9.4, 11, 1.2, 7.3], [2, 9.2, 2.2, 8.6], [6.4, 10.6, 1.4, 7.6], [-1.6, 11.8, 1.1, 7.2]]) { S.add('f0', T.white, new THREE.TorusGeometry(r, 0.055, 10, 72), x, y, z, H); S.add('f0', M.led, new THREE.TorusGeometry(r, 0.04, 8, 72), x, y - 0.05, z, H); for (let k = 0; k < 3; k++) { const a = k * 2.094 + r; S.cyl('f0', M.steel, 0.005, 0.005, YR - 0.12 - y, x + Math.cos(a) * r, (YR - 0.12 + y) / 2, z + Math.sin(a) * r, { seg: 5 }); } }
  const r = { glass: M.rail, steel: M.steel };
  S.rail('f1', -W + 0.2, VZ, 12.2, VZ, Y1, r); S.rail('f1', 14.6, VZ, 16.4, VZ, Y1, r); S.rail('f1', 19.6, VZ, W - 0.2, VZ, Y1, r);
  S.stairs('core', { x0: 16.5, x1: 19.5, z0: VZ - 9.92, z1: VZ, y0: 0, y1: Y1, mat: T.oak, side: T.dark, glass: M.rail, steel: M.steel, led: M.led });
  S.understair('core', T.dark, 16.5, 19.5, VZ - 9.92, VZ, 0, Y1, {});
  new Lift(S, 'core', { x: 13.4, z: 14.8, side: 1, floors: [0, Y1], names: ['Piano terra · Consulenti', 'Primo piano · Ufficio Sinistri'], mats: M.lift, top: Y1 + 3.2 });
  for (const x of [-10, 0, 10]) S.column('core', M.white, x, VZ + 0.4, 0, YR, 0.24, { seg: 24 });
  // Pareti di fondo
  S.box('f0', T.slats, -W + 0.1, W - 0.1, 0, 4.74, ZB - 0.12, ZB, { solid: true, cam: true });
  S.box('f1', M.wall, -W + 0.1, W - 0.1, Y1, YR - 0.12, ZB - 0.12, ZB, { solid: true, cam: true });
  for (const x of [-13, 0, 13]) { S.lamp(x, 4.2, 20.5, -2, 4.4); S.lamp(x, 7.4, 9, -2, 12); S.lamp(x, 9.4, 22, 4.4, 12); }
  // Verde lungo il davanzale del volume sospeso
  for (let i = 0; i < 7; i++) { const x = -18.6 + i * 6.2; S.soft('f1', M.pot, 5.4, 0.42, 0.7, x, Y1 + 0.18, 2.1, 0.04); S.hedge('f1', x - 2.6, x + 2.6, 1.8, 2.4, Y1 + 0.36, 0.5); }
}

/* ---------- Piano terra ---------- */
function ground(S, M, T, ag) {
  const L = 'f0', name = ag.name;
  // Reception: banco di quercia e marmo con il marchio, quinta di legno alle spalle
  const F = unit(S, L, 0, 0, 10, Math.PI);
  counter(F, 4.6, { h: 1.1, d: 0.84, body: T.oak, top: M.top, led: M.led, kick: M.steel });
  F.sign((g, w, h) => { g.fillStyle = DEEP; g.fillRect(0, 0, w, h); agencyMark(g, h * 0.6, h / 2, h * 0.76); fitText(g, tr('Benvenuti'), h * 1.2, h * 0.53, w - h * 1.4, h * 0.5); }, 2.2, 0.52, 0, 0.58, 0.425, { px: 170 });
  F.geo(M.black, softBox(0.54, 0.34, 0.035, 0.01, 2), -0.9, 1.38, -0.12, 0, Math.PI + 0.25); F.cyl(M.black, 0.018, 0.08, 0.16, -0.9, 1.18, -0.12, 14);
  for (const [u, m] of [[0.7, T.felt], [0.96, T.brass], [1.22, T.paper]]) F.box(m, 0.2, 0.014, 0.28, u, 1.108, 0.14, 0.004);
  F.cyl(M.pot, 0.07, 0.055, 0.16, 1.9, 1.18, 0, 18);
  ag.reception = { x: 0, z: 8.6, staff: S.worker(L, { shirt: 0x0d6f63, pants: 0x1f2a2a, sleeves: 'long', female: true }, 0.2, 0, 10.95, Math.PI) };
  S.spot(0, 0, 8.9, 1.7, 'parlare con la reception', (g) => g.insurance.reception());
  S.box(L, T.slats, -3.6, 3.6, 0, 3, 12.6, 12.74, { solid: true, cam: true }); S.box(L, T.oak, -3.7, 3.7, 3, 3.08, 12.5, 12.84);
  S.sign((g, w, h) => { g.fillStyle = DEEP; g.fillRect(0, 0, w, h); agencyMark(g, h * 0.62, h / 2, h * 0.82); fitText(g, name, h * 1.25, h * 0.4, w - h * 1.5, h * 0.36, { weight: 700 }); fitText(g, tr('Al tuo fianco su ogni strada'), h * 1.25, h * 0.75, w - h * 1.5, h * 0.2, { weight: 500, color: GOLD }); }, 4.8, 1, 0, 2, 12.59, Math.PI, { px: 130 });
  S.box(L, T.dark, -2.5, 2.5, 1.44, 2.56, 12.592, 12.6);

  // Salotto d'attesa con tappeto, divani, schermo e angolo caffè
  S.flat(L, S.lit(BM.carpet(0xd3c5a8, { key: 'rugS' }), 0.28), -18.4, -7.4, 6.2, 12.4, 0.008);
  const sofa = (x, z, ry, n, mat) => { const Q = unit(S, L, x, 0, z, ry), w = n * 0.72 + 0.34; Q.box(mat, w, 0.3, 0.88, 0, 0.27, 0, 0.07); Q.box(mat, w, 0.52, 0.2, 0, 0.62, -0.38, 0.08); for (const e of [-1, 1]) Q.box(mat, 0.2, 0.52, 0.88, e * (w / 2 - 0.1), 0.36, 0, 0.07); for (let i = 0; i < n; i++) { Q.box(mat, 0.7, 0.17, 0.68, (i - (n - 1) / 2) * 0.72, 0.42, 0.06, 0.06); } Q.solid(w, 0.42, 0.88, 0, 0.21, 0); Q.solid(w, 0.92, 0.2, 0, 0.46, -0.38); const b = S.world.addBench('al', S.wx(x), S.base, S.base + 0.5, S.wz(z), S.wa(ry), n * 0.72, 'site'); b.local = { x, y: 0.03, z, facing: ry }; return b; };
  const s0 = sofa(-13, 11.6, Math.PI, 4, T.sofa), s1 = sofa(-17.2, 8.9, H, 3, T.sofa2), s2 = sofa(-8.8, 8.9, -H, 3, T.sofa2);
  S.sitOn(L, s0, 1); S.sitOn(L, s1, 2); S.sitOn(L, s2, 0);
  for (const [x, z, a] of [[-13.6, 8.9, 0.62], [-12.2, 8.5, 0.42]]) { S.cyl(L, T.oak, a, a, 0.045, x, 0.38 + (a < 0.5 ? 0.08 : 0), z, { seg: 40 }); for (let k = 0; k < 3; k++) { const q = k * 2.094; S.cyl(L, M.black, 0.016, 0.012, 0.4, x + Math.cos(q) * a * 0.7, 0.2, z + Math.sin(q) * a * 0.7, { seg: 8 }); } S.solid(x - a * 0.7, x + a * 0.7, 0, 0.42, z - a * 0.7, z + a * 0.7); }
  for (const [x, m, q] of [[-13.8, T.felt, 0.3], [-13.4, T.paper, -0.4]]) S.soft(L, m, 0.22, 0.012, 0.3, x, 0.41, 8.86, 0.003, q);
  const C = unit(S, L, -20.6, 0, 12.4, H);
  counter(C, 2.6, { h: 0.96, d: 0.62, body: T.oak, top: M.top, kick: M.steel });
  espresso(C, M, -0.4, 0.96, 0.02); for (let i = 0; i < 6; i++) C.cyl(M.white, 0.036, 0.026, 0.06, 0.5 + (i % 3) * 0.1, 0.99, 0.08 - Math.floor(i / 3) * 0.1, 16);
  ag.coffee = { x: -19.6, z: 12.4 };
  S.spot(-19.5, 0, 12.4, 1.4, 'prendere un caffè offerto dall\'agenzia', (g) => g.insurance.coffee());
  for (const [x, z, h, kind] of [[-20.6, 6, 3, 'kentia'], [-6.4, 12, 2.6, 'ficus'], [20.6, 17.4, 2.6, 'ficus'], [-20.8, 17.4, 2.6, 'kentia'], [4.6, 13.2, 2.4, 'kentia']]) S.plant(L, x, z, 0, { pot: M.pot, trunk: M.trunk, h, r: 0.44, kind });

  // La Vespa della prima polizza su una pedana rotonda
  S.cyl(L, T.dark, 1.5, 1.55, 0.11, 9, 0.055, 8.8, { seg: 56 }); S.cyl(L, M.led, 1.53, 1.53, 0.02, 9, 0.02, 8.8, { seg: 56 }); S.cyl(L, T.oak, 1.44, 1.44, 0.02, 9, 0.115, 8.8, { seg: 56 });
  S.solid(8, 10, 0, 0.12, 7.8, 9.8);
  new ParkedFleet(S, L, [{ model: 'vespa_special', color: 0x8fc4b4, x: 9, z: 8.8, y: 0.125, ry: 2.4 }]);
  const V = unit(S, L, 7.2, 0, 7.3, Math.PI - 0.5); V.cyl(M.steel, 0.02, 0.02, 1, 0, 0.5, 0, 10); V.cyl(M.steel, 0.16, 0.18, 0.02, 0, 0.01, 0, 24); V.geo(T.dark, softBox(0.6, 0.4, 0.02, 0.006, 1), 0, 1.1, 0, -0.5);
  S.spot(8, 0, 6.9, 1.6, 'leggere la storia della Vespa', (g) => g.insurance.vespa());

  // Quattro consulenti: scrivania, due sedie per i clienti, pareti fonoassorbenti
  for (const x of [-10, 0, 10]) { S.box(L, T.felt, x - 0.06, x + 0.06, 0.08, 1.75, 18.6, 24.4, { solid: true, cam: true }); S.box(L, T.oak, x - 0.08, x + 0.08, 1.75, 1.8, 18.58, 24.42); for (const z of [18.9, 24.1]) S.box(L, M.steel, x - 0.2, x + 0.2, 0, 0.08, z - 0.03, z + 0.03); }
  ADVISOR_X.forEach((x, i) => {
    S.flat(L, T.rug, x - 3.4, x + 3.4, 18.8, 24.6, 0.008);
    const Q = unit(S, L, x, 0, ADVISOR_Z, Math.PI);
    Q.box(T.oak, 2.2, 0.05, 0.95, 0, 0.745, 0, 0.014); for (const e of [-1, 1]) Q.box(T.dark, 0.06, 0.72, 0.8, e * 1.02, 0.36, 0, 0.01); Q.box(T.slats, 2, 0.42, 0.03, 0, 0.5, 0.3);
    Q.solid(2.2, 0.78, 0.95, 0, 0.39, 0);
    Q.geo(M.black, softBox(0.58, 0.36, 0.03, 0.01, 2), -0.62, 1.12, -0.1, 0, Math.PI + 0.45); Q.cyl(M.black, 0.016, 0.09, 0.2, -0.62, 0.87, -0.1, 14); Q.box(M.black, 0.42, 0.018, 0.14, -0.3, 0.78, -0.24, 0.006);
    for (let k = 0; k < 3; k++) Q.box(k === 1 ? T.felt : T.paper, 0.21, 0.012 + k * 0.004, 0.3, 0.34 + k * 0.02, 0.778 + k * 0.014, 0.02, 0.003);
    Q.cyl(T.brass, 0.05, 0.05, 0.02, 0.86, 0.78, 0.2, 20); Q.cyl(T.brass, 0.006, 0.006, 0.16, 0.86, 0.86, 0.2, 8, 0.3);
    Q.box(M.black, 0.42, 0.22, 0.36, 0.86, 0.9, -0.26, 0.02); // stampante
    Q.sign((g, w, h) => { g.fillStyle = DEEP; g.fillRect(0, 0, w, h); fitText(g, `${tr('Consulente')} ${i + 1}`, w / 2, h * 0.54, w * 0.86, h * 0.6, { align: 'center' }); }, 0.5, 0.12, 0, 0.84, 0.36, { px: 260 });
    // Poltrona del consulente, sedie dei clienti
    Q.box(M.leather, 0.52, 0.09, 0.5, 0, 0.48, -1.05, 0.04); Q.geo(M.leather, softBox(0.5, 0.66, 0.07, 0.035, 2), 0, 0.88, -1.32, 0.1); Q.cyl(M.steel, 0.03, 0.03, 0.4, 0, 0.25, -1.05, 12); Q.cyl(M.steel, 0.26, 0.3, 0.03, 0, 0.02, -1.05, 24);
    for (const e of [-1, 1]) chair(S, L, M, x + e * 0.62, ADVISOR_Z - 1.25, 0, 0, { pad: T.sofa2, wood: T.oak, seat: false, solid: false });
    S.cyl(L, T.white, 0.36, 0.42, 0.26, x, 3, ADVISOR_Z - 0.1, { seg: 32, open: true }); S.cyl(L, M.led, 0.34, 0.34, 0.02, x, 2.9, ADVISOR_Z - 0.1, { seg: 28 }); S.cyl(L, M.black, 0.008, 0.008, 1.6, x, 3.92, ADVISOR_Z - 0.1, { seg: 6 });
    const st = S.worker(L, { shirt: [0xe9edf2, 0x0d6f63, 0xe9edf2, 0x35506b][i], pants: 0x20262c, sleeves: 'long', female: i % 2 === 1 }, x, 0, ADVISOR_Z + 1.06, Math.PI, { seat: 0.53 });
    ag.desks.push({ i, x, z: ADVISOR_Z - 1.25, sx: x - 0.62, staff: st });
    S.spot(x, 0, ADVISOR_Z - 1.7, 1.25, (g) => g.insurance.deskLabel(i), (g) => g.insurance.sitDesk(i));
    S.sign(wayfinding([{ badge: String(i + 1), text: 'Polizze veicoli', sub: 'Preventivi e rinnovi' }], { bg: DEEP, ic: GOLD }), 2.6, 0.5, x, 3.9, 18.4, Math.PI, { px: 130 });
    S.box(L, T.dark, x - 1.33, x + 1.33, 3.62, 4.18, 18.402, 18.46); for (const e of [-1, 1]) S.cyl(L, M.steel, 0.008, 0.008, 0.56, x + e, 4.46, 18.43, { seg: 5 });
  });
  // Un cliente dal terzo consulente, schermo informativo sulla quinta di fondo
  S.crowd(L).sit(5 + 0.62, S.base + 0.48, ADVISOR_Z - 1.25, 0);
  for (const x of [-10, 10]) { S.soft(L, M.black, 4.2, 2.3, 0.07, x, 2.6, ZB - 0.17, 0.02); S.sign((g, w, h) => poster(g, w, h, x > 0 ? 1 : 0), 4.05, 2.15, x, 2.6, ZB - 0.21, Math.PI, { px: 110 }); }
  S.sign(wayfinding([{ icon: 'stairs', text: 'Ufficio Sinistri', sub: 'Storico e classe di merito' }], { bg: DEEP, ic: GOLD }), 2.8, 0.56, 18, 5.66, VZ - 0.14, Math.PI, { px: 130 });
  S.box(L, T.dark, 16.56, 19.44, 5.36, 5.96, VZ - 0.136, VZ - 0.09);
  // Clienti e due passanti nella hall
  for (const [x, z, ry, st = 'auto'] of [[-1.2, 7.6, 0.4], [10.8, 7.4, -1.1], [11.4, 8.2, -1.7]]) S.person(L, x, 0, z, ry, { state: st });
  S.walker(L, [{ x: 1.2, y: 0, z: 6 }, { x: 1.6, y: 0, z: 7.8, wait: 5, face: 0 }, { x: 5.4, y: 0, z: 9.6 }, { x: 6, y: 0, z: 15 }, { x: 5.6, y: 0, z: 17.6, wait: 7, face: 0 }, { x: 6, y: 0, z: 14.8 }, { x: 5.2, y: 0, z: 7 }, { x: 1, y: 0, z: 5 }, { x: 1, y: -0.1, z: -3, wait: 9 }, { x: 1, y: 0, z: 4.6 }], 0, { trolley: null });
  S.walker(L, [{ x: -5, y: 0, z: 15 }, { x: -5, y: 0, z: 9 }, { x: -1.4, y: 0, z: 6 }, { x: -1.2, y: -0.1, z: -3.2, wait: 8 }, { x: -1.4, y: 0, z: 6 }, { x: -5.2, y: 0, z: 8.6 }, { x: -5, y: 0, z: 15.4 }, { x: -14, y: 0, z: 17.4, wait: 8, face: 0 }], 2, { trolley: null });
}

/** Schermi pubblicitari dell'agenzia. */
function poster(g, w, h, k) {
  const gr = g.createLinearGradient(0, 0, w, h);
  gr.addColorStop(0, k ? '#0d6f63' : '#07352f'); gr.addColorStop(1, k ? '#0a4a55' : '#0d6f63');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  // Strada in prospettiva verso il sole
  g.fillStyle = GOLD; g.beginPath(); g.arc(w * 0.74, h * 0.46, h * 0.17, Math.PI, 0); g.fill();
  g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(w * 0.48, h * 0.46, w * 0.52, h * 0.54);
  g.fillStyle = '#24302f'; g.beginPath(); g.moveTo(w * 0.73, h * 0.46); g.lineTo(w * 0.75, h * 0.46); g.lineTo(w * 0.98, h); g.lineTo(w * 0.5, h); g.closePath(); g.fill();
  g.fillStyle = '#f4f6f4'; for (let i = 0; i < 5; i++) { const y = h * (0.52 + i * i * 0.022 + i * 0.05), s = 1 + i * 0.9; g.fillRect(w * 0.74 - s, y, s * 2, h * (0.012 + i * 0.011)); }
  const T = k ? ['Kasko completa', 'In officina paghi solo il 20%', 'Danni, incidenti e carro attrezzi'] : ['Assicura il tuo mezzo', 'Auto, moto, scooter e quad', 'Il certificato è subito tuo'];
  T.forEach((t, i) => fitText(g, tr(t), w * 0.05, h * [0.24, 0.42, 0.56][i], w * (i ? 0.48 : 0.6), h * [0.17, 0.09, 0.075][i], { weight: i ? 500 : 700, color: i === 1 ? GOLD : '#ffffff' }));
  agencyMark(g, w * 0.09, h * 0.83, h * 0.2);
}

/* ---------- Primo piano: uffici, sala riunioni, Ufficio Sinistri ---------- */
function upper(S, M, T, ag) {
  const L = 'f1', top = YR - 0.12;
  // Sala riunioni di vetro
  S.glassWall(L, { axis: 'z', at: -11, a0: 18, a1: ZB - 0.12, y0: Y1, y1: top, bay: 2.5, rows: [Y1 + 2.5], glass: M.rail, frame: M.frame, gaps: [[19, 20.6, 2.4]] });
  S.glassWall(L, { axis: 'x', at: 18, a0: -W + 0.2, a1: -11, y0: Y1, y1: top, bay: 2.7, rows: [Y1 + 2.5], glass: M.rail, frame: M.frame });
  S.add(L, frostedGlass(0xdfeeea, 0.5), new THREE.PlaneGeometry(7.2, 0.9), -11.01, Y1 + 1.3, 24.4, 0, H, 0);
  const Q = unit(S, L, -16.4, Y1, 23, 0);
  Q.box(T.oak, 1.5, 0.05, 5, 0, 0.745, 0, 0.02); for (const v of [-1.7, 1.7]) Q.box(T.dark, 0.9, 0.72, 0.08, 0, 0.36, v, 0.01); Q.solid(1.5, 0.78, 5, 0, 0.39, 0);
  for (const e of [-1, 1]) for (let i = 0; i < 4; i++) chair(S, L, M, -16.4 + e * 1.15, 21.2 + i * 1.2, Y1, -e * H, { pad: T.sofa2, wood: M.steel, seat: false });
  for (const [e, i] of [[-1, 1], [1, 0], [1, 2]]) S.crowd(L).sit(-16.4 + e * 1.15, S.base + Y1 + 0.48, 21.2 + i * 1.2, -e * H);
  S.soft(L, M.black, 0.07, 1.5, 2.6, -W + 0.34, Y1 + 1.9, 23, 0.02);
  S.sign((g, w, h) => { g.fillStyle = '#f4f6f4'; g.fillRect(0, 0, w, h); fitText(g, tr('Incidenti per mese'), w * 0.05, h * 0.12, w * 0.9, h * 0.12, { color: DEEP }); [0.62, 0.55, 0.58, 0.44, 0.4, 0.33, 0.28].forEach((v, i) => { g.fillStyle = i === 6 ? '#d79a2b' : GREEN; g.fillRect(w * (0.07 + i * 0.125), h * (0.92 - v), w * 0.08, h * v); }); }, 2.45, 1.38, -W + 0.385, Y1 + 1.9, 23, H, { px: 130 });
  // Ufficio Sinistri: banco con impiegato, archivi
  const F = unit(S, L, 10, Y1, 23.6, Math.PI);
  counter(F, 3.4, { h: 1.06, d: 0.74, body: M.white, top: T.oak, led: M.led, kick: M.steel });
  F.geo(M.black, softBox(0.54, 0.34, 0.035, 0.01, 2), 0.8, 1.34, -0.1, 0, Math.PI - 0.3); F.cyl(M.black, 0.018, 0.08, 0.16, 0.8, 1.13, -0.1, 14);
  for (let k = 0; k < 4; k++) F.box(k % 2 ? T.felt : T.paper, 0.22, 0.03, 0.31, -1, 1.075 + k * 0.03, 0.02, 0.004);
  const st = S.worker(L, { shirt: 0x7a5b2f, pants: 0x20262c, sleeves: 'long', female: true }, 10, Y1, 24.7, Math.PI);
  ag.claims = { x: 10, z: 22.3, y: Y1, staff: st };
  S.spot(10, Y1, 22.5, 1.6, 'chiedere all\'Ufficio Sinistri', (g) => g.insurance.claims());
  S.sign(wayfinding([{ icon: 'shield', text: 'Ufficio Sinistri', sub: 'Storico e classe di merito' }], { bg: DEEP, ic: GOLD }), 3.4, 0.64, 10, Y1 + 3, 25.9, Math.PI, { px: 130 });
  S.box(L, T.slats, 7.4, 12.6, Y1, Y1 + 3.6, 25.94, 26.06, { solid: true, cam: true }); S.box(L, T.dark, 8.24, 11.76, Y1 + 2.64, Y1 + 3.36, 25.905, 25.94);
  // Isole di lavoro con gli impiegati al computer
  for (const [x, z] of [[-5.4, 21.4], [-5.4, 25], [1.4, 21.4], [1.4, 25]]) {
    const P = unit(S, L, x, Y1, z, 0);
    P.box(T.oak, 3, 0.04, 1.5, 0, 0.74, 0, 0.012); for (const e of [-1, 1]) P.box(M.steel, 0.05, 0.72, 1.3, e * 1.42, 0.36, 0); P.box(T.felt, 2.8, 0.42, 0.04, 0, 0.97, 0, 0.01); P.solid(3, 0.78, 1.5, 0, 0.39, 0);
    for (const e of [-1, 1]) for (const u of [-0.72, 0.72]) {
      P.geo(M.black, softBox(0.52, 0.32, 0.03, 0.01, 2), u, 1.06, e * 0.2, 0, e > 0 ? 0 : Math.PI); P.box(M.black, 0.38, 0.018, 0.13, u, 0.77, e * 0.48, 0.005);
      P.box(M.leather, 0.48, 0.08, 0.46, u, 0.47, e * 1.05, 0.035); P.geo(M.leather, softBox(0.44, 0.5, 0.06, 0.03, 2), u, 0.82, e * 1.29, e * 0.08); P.cyl(M.steel, 0.028, 0.028, 0.4, u, 0.24, e * 1.05, 10); P.cyl(M.steel, 0.24, 0.27, 0.03, u, 0.02, e * 1.05, 20);
      if (S.rnd() < 0.55) S.crowd(L).sit(x + u, S.base + Y1 + 0.52, z + e * 1.05, e > 0 ? Math.PI : 0, { look: { sleeves: 'long' } });
    }
  }
  for (const [x, z] of [[-9.6, 17.2], [4.6, 17.2], [20.8, 26.8], [6, 26.9]]) S.plant(L, x, z, Y1, { pot: M.pot, trunk: M.trunk, h: 1.9, r: 0.36 });
  for (const x of [15.6, 17.2, 18.8]) { S.box(L, M.white, x - 0.78, x + 0.78, Y1, Y1 + 2, ZB - 0.6, ZB - 0.12, { solid: true }); for (let k = 0; k < 4; k++) { S.box(L, T.dark, x - 0.74, x + 0.74, Y1 + 0.49 + k * 0.49, Y1 + 0.5 + k * 0.49, ZB - 0.61, ZB - 0.6); S.box(L, M.steel, x - 0.12, x + 0.12, Y1 + 0.32 + k * 0.49, Y1 + 0.34 + k * 0.49, ZB - 0.63, ZB - 0.6); } }
  S.person(L, 15.2, Y1, 18.4, 2.6, { state: 'phone' });
}
