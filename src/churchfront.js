// Facciate dei monumenti visitabili (basilicagate.js le apre al pubblico): il Duomo di Milano con i contrafforti, le statue e le
// guglie, le gotiche a due torri, i marmi di Firenze, le romaniche, le barocche, i pronai con la scalinata, San Pietro, le
// ortodosse con il portico a mosaici, San Basilio con le cupole a cipolla dipinte e le moschee con il portico a cupolette.
// landmarks.js dà le masse e i collider; qui si aggiunge la pelle scolpita, sempre in coordinate della facciata.
import * as THREE from 'three';
import { BM } from './bigmat.js';
import { PBR, canvasTexture } from './pbrtex.js';
import { classic, opening } from './classic.js';
import { iznik } from './sacredart.js';
import { Front, frontMats } from './frontkit.js';
import { putStatue } from './basilicakit.js';
import { stoneTone } from './monumentskin.js';
import { floodlit } from './floodlight.js';
import { dressSides } from './monumentsides.js';

const TAU = Math.PI * 2;
const conci = (c, o = {}) => BM.ashlar(stoneTone(c), { size: 4, nx: 3, ny: 7, rough: 0.8, key: 'conci', ...o });
const marmo = (c, o = {}) => BM.marble(stoneTone(c), 0x84796e, { size: 3.4, n: 2, rough: 0.34, key: 'marmof', strength: 0.75, ...o });
const intonaco = (c) => BM.plaster(stoneTone(c), { rough: 0.9, key: 'intof' });

/* =====================================================================
   Gotico
   ===================================================================== */
/** Duomo di Milano: cinque portali tra sei contrafforti carichi di statue e guglie, finestroni e coronamento a cuspide. */
function duomo(S) {
  const M = frontMats(S, { wall: marmo(0xe6d5c6), trim: marmo(0xf1e6da, { size: 2.6 }), stone: 0xeee2d5 }), F = new Front(S, 25, M), { K, D } = F;
  F.wall([[-28, 0], [28, 0], [28, 30], [0, 46.4], [-28, 30]], 2.06); F.solid(-28, 28, 0, 30, 0, 2);
  F.slab(-30.5, 30.5, 7.2);
  const px = [5.3, 15.7, 26.7], tops = [44.6, 38.4, 32];
  px.forEach((x, i) => { for (const e of [-1, 1]) {
    F.buttress(e * x, 2.3, [[10.6, 2.3], [18, 1.95], [tops[i], 1.5]]);
    F.solid(e * x - 1.3, e * x + 1.3, 0, 10.6, -2.5, 0);
    F.pinnacle(e * x, tops[i], -0.7, 1.75, 9.5, M.trim, { stat: true });
    F.niche(e * x, 3.6, 2.1, { z: -2.3, box: false, canopy: true }); F.niche(e * x, 12.6, 2.1, { z: -1.95, box: false, canopy: true }); F.niche(e * x, 21.4, 2.1, { z: -1.5, box: false, canopy: true });
    if (i < 2) F.niche(e * x, 29.6, 2, { z: -1.5, box: false, canopy: true });
  } });
  // Portali: il maggiore con le colonne, i quattro laterali con le lesene
  const main = F.classicPortal({ w: 3.7, h: 6.7, live: true, col: marmo(0xc9a08c, { key: 'rosaf' }), cap: M.trim });
  for (const e of [-1, 1]) { F.classicPortal({ cx: e * 10.5, w: 2.7, h: 4.9, cols: 'pilaster', ped: 'round' }); F.classicPortal({ cx: e * 21.2, w: 2.6, h: 4.6, cols: 'pilaster' }); }
  // Secondo ordine: finestre con frontone, balcone al centro; terzo: finestroni gotici
  F.window({ cx: 0, y: 12.2, w: 2.6, h: 4.8, kind: 'round', lights: 2 }); K.balustrade(M.trim, -2.4, 2.4, 11.1, -0.9, { h: 0.95 }); K.box(M.trim, -2.6, 2.6, 10.84, 11.1, -1.1, 0);
  for (const e of [-1, 1]) for (const [x, y, w, h] of [[10.5, 11.8, 2.2, 4], [21.2, 11.6, 2, 3.6]]) { F.window({ cx: e * x, y, w, h, kind: 'flat', lights: 2 }); K.pediment(M.trim, e * x, y + h + 0.4, w + 1.7, 1, -0.5, 0.5, x > 15); }
  F.window({ cx: 0, y: 20, w: 5, h: 17, lights: 3, t: 0.4 });
  for (const e of [-1, 1]) { F.window({ cx: e * 10.5, y: 20, w: 3.5, h: 12.4 }); F.window({ cx: e * 21.2, y: 19.6, w: 3, h: 8.8 }); }
  // Marcapiani tra i contrafforti e trafori ciechi
  for (const [a, b] of [[-4.1, 4.1], [6.5, 14.5], [16.9, 25.5], [-14.5, -6.5], [-25.5, -16.9]]) { F.course(a, b, 9.7, { dent: true }); F.course(a, b, 18.3, { d: 0.42 }); F.corbels(a + 0.1, b - 0.1, 9.5, { w: 0.62 }); }
  D.archBand(M.trim, 0, 37.6, 3.4, 3.4, 'round', 0.3, -0.4, 0.4); F.rose(0, 39.4, 1.15);
  // Coronamento
  F.rake(0, 30, 56, 16.4, -0.3, 1.2, 0.5, M.trim, { crock: 22, steps: 2 });
  for (const e of [-1, 1]) for (const [x, y] of [[10.5, 41.2], [21.2, 34.9]]) F.pinnacle(e * x, y, -0.3, 0.95, 5.6);
  for (let i = 0; i < 11; i++) for (const e of [-1, 1]) { const x = 2.1 + i * 2.35, y = 46.4 - (x / 28) * 16.4 - 2.6; if (!px.some((q) => Math.abs(q - x) < 1.5)) D.surround(M.trim, e * x, y - 1.5, 0.95, 2.6, 'pointed', 0.12, 0, 0.16); }
  F.pinnacle(0, 47.2, -0.3, 1.6, 9, M.trim, { stat: true });
  F.lanterns([-3.55, 3.55], 5.4, -0.35);
  return { F, main, ahead: 7.2, wide: 28, floor: 0.1 };
}

/** Portale gotico profondo con la ghimberga; ritorna il portale. */
const gothicDoor = (F, o, W, H, art = null) => { const p = F.portal({ kind: 'pointed', live: true, ...o }); F.wimperg(p, W, H, { art }); for (const e of [-1, 1]) F.pinnacle((o.cx || 0) + e * (W / 2 + 0.2), 0, -p.depth + 0.45, 0.8, p.spring + H * 0.8); return p; };

/** Gotica con due torri (Zagabria, Praga): campata centrale con rosone tra le torri a finestre bifore. */
function gemella(S, p) {
  const c = p.color, M = frontMats(S, { wall: conci(c), trim: conci(new THREE.Color(c).multiplyScalar(1.06).getHex(), { size: 2.6, nx: 2, ny: 5, key: 'conci2' }), stone: c, door: 'legno' }), F = new Front(S, 25, M), { K, D } = F;
  F.wall([[-6.6, 0], [6.6, 0], [6.6, 38], [0, 46.4], [-6.6, 38]], 2.06); F.solid(-6.6, 6.6, 0, 30, 0, 2);
  F.slab(-19, 19, 6);
  const main = gothicDoor(F, { w: 3.7, h: 7.6, rings: 5, t: 0.36, dz: 0.42, mats: [M.trim, M.wall] }, 9.6, 8.4, M.rose);
  F.course(-6.5, 6.5, 14.6, { dent: true }); F.arcade(-6, 6, 15.4, 2.6, 10, { kind: 'pointed', d: 0.36, stat: true, back: M.wall }); F.rose(0, 24.6, 4.1, M.trim, { frame: true });
  F.course(-6.5, 6.5, 31, { d: 0.42 }); F.window({ cx: 0, y: 32.4, w: 2.2, h: 5.6 }); F.rake(0, 38, 13.2, 8.4, -0.2, 0.9, 0.36, M.trim, { crock: 9, steps: 2 }); F.pinnacle(0, 46.8, -0.2, 1, 5);
  for (const e of [-1, 1]) {
    const cx = e * 12, z = -0.5;
    for (const s of [-1, 1]) { F.buttress(cx + s * 5, 1.5, [[14, 1.7], [28, 1.35], [45, 1.0], [64, 0.8]].map(([y, d]) => [y, d + 0.5])); F.solid(cx + s * 5 - 0.8, cx + s * 5 + 0.8, 0, 14, -2.3, 0); }
    for (const y of [14, 28, 45, 62.6]) K.band(M.trim, cx - 5.5, cx + 5.5, z, z + 11, y, [[0.14, 0.2], [0.34, 0.16], [0.46, 0.14]]);
    const q = F.portal({ cx, w: 2.4, h: 5.2, kind: 'pointed', rings: 3, t: 0.3, dz: 0.5, mats: [M.trim, M.wall] }); F.wimperg(q, 5.6, 4.4);
    F.window({ cx, y: 16, w: 3, h: 9.6, z }); F.window({ cx, y: 30.4, w: 3, h: 11.6, z }); F.window({ cx, y: 47.4, w: 3.2, h: 12.6, z });
    for (const [y, w] of [[43.2, 0.8], [61, 0.8]]) F.corbels(cx - 4.2, cx + 4.2, y + 1.4, { z, w });
  }
  F.lanterns([-4.9, 4.9], 4.6, 0);
  return { F, main, ahead: 6, wide: 18, floor: 0.1 };
}

/** Gotica baltica con una torre sola (Tallinn): pareti imbiancate, portale di dolomia, nicchie cieche. */
function torre(S, p) {
  const M = frontMats(S, { wall: conci(p.color), trim: BM.ashlar(0x9a9488, { size: 2.2, nx: 2, ny: 5, rough: 0.82, key: 'dolomia' }), stone: 0xb9b1a2, door: 'legno', glass: 'chiaro' }), F = new Front(S, 25.5, M), { K } = F;
  F.slab(-8, 8, 5.4);
  const main = gothicDoor(F, { w: 3.1, h: 6.6, rings: 4, t: 0.36, dz: 0.42, mats: [M.trim] }, 7.6, 6);
  for (const s of [-1, 1]) { F.buttress(s * 5, 1.5, [[16, 1.7], [33, 1.3], [50, 0.9], [64.4, 0.6]], { panel: false }); F.solid(s * 5 - 0.8, s * 5 + 0.8, 0, 14, -1.8, 0); }
  for (const y of [16, 33, 50, 63]) K.band(M.trim, -5.5, 5.5, 0, 11, y, [[0.14, 0.2], [0.34, 0.16], [0.44, 0.14]]);
  F.window({ cx: 0, y: 18.4, w: 3, h: 11.6 });
  for (const e of [-1, 1]) { for (const y of [35, 40.6]) K.surround(M.trim, e * 2, y, 1.7, 4.4, 'pointed', 0.18, 0, 0.16); K.surround(M.trim, e * 11.3, 3, 4.6, 19, 'pointed', 0.3, 2.5, 0.3); F.window({ cx: e * 11.3, y: 6, w: 2.8, h: 14, z: 2.5 }); F.course(e > 0 ? 5.6 : -17, e > 0 ? 17 : -5.6, 26, { z: 2.5 }); F.window({ cx: e * 1.9, y: 52.4, w: 1.9, h: 7.6, lights: 2 }); }
  F.lanterns([-3.4, 3.4], 4.4, 0);
  return { F, main, ahead: 5.4, wide: 17, floor: 0.1 };
}

/* =====================================================================
   Firenze, romaniche e barocche
   ===================================================================== */
/** Marmi di Firenze: specchiature bianche con riquadri verdi e rosa. */
function marmiFiorentini() {
  const T = canvasTexture('specchi-firenze', 1024, (g, w, h, rnd) => {
    g.fillStyle = '#f1ebde'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(150,140,125,${0.05 + rnd() * 0.08})`; g.lineWidth = 1 + rnd() * 3; g.beginPath(); const x = rnd() * w, y = rnd() * h; g.moveTo(x, y); g.bezierCurveTo(x + 60, y + 20, x + 90, y + 90, x + 160 * rnd(), y + 160); g.stroke(); }
    const fr = (x, y, W, H, c, l) => { g.strokeStyle = c; g.lineWidth = l; g.strokeRect(x, y, W, H); }, V = '#3f5c4a', R = '#c98f86';
    g.fillStyle = V; g.fillRect(0, 0, w, h * 0.018); g.fillRect(0, h * 0.71, w, h * 0.018); g.fillStyle = R; g.fillRect(0, h * 0.024, w, h * 0.012); g.fillRect(0, h * 0.735, w, h * 0.012);
    for (let i = 0; i < 4; i++) { const x = (i * w) / 4; fr(x + w * 0.03, h * 0.075, w * 0.19, h * 0.59, V, w * 0.013); fr(x + w * 0.052, h * 0.097, w * 0.146, h * 0.546, R, w * 0.005); g.fillStyle = V; g.fillRect(x + w * 0.085, h * 0.16, w * 0.08, h * 0.42); g.fillStyle = '#f4efe4'; g.fillRect(x + w * 0.094, h * 0.172, w * 0.062, h * 0.396); }
    for (let i = 0; i < 8; i++) { const x = ((i + 0.5) * w) / 8, y = h * 0.865, s = w * 0.05; g.fillStyle = i % 2 ? V : R; g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + s, y); g.lineTo(x, y + s); g.lineTo(x - s, y); g.fill(); g.fillStyle = '#f4efe4'; g.beginPath(); g.arc(x, y, s * 0.46, 0, TAU); g.fill(); }
  }, { srgb: true, w: 1024, h: 1024 });
  T.wrapS = T.wrapT = THREE.RepeatWrapping;
  const t = T.clone(); t.repeat.set(1 / 5.2, 1 / 6.5); t.userData = { sharedAsset: true };
  return new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.34, clearcoat: 0.35, clearcoatRoughness: 0.2, envMapIntensity: 0.8 });
}
function firenze(S) {
  const verde = BM.marble(0x47634f, 0x9fb5a6, { size: 1.6, n: 1, rough: 0.3, key: 'verdef' }), rosa = BM.marble(0xc99a90, 0xf0dcd4, { size: 1.6, n: 1, rough: 0.3, key: 'rosaf' });
  const M = frontMats(S, { wall: marmiFiorentini(), trim: marmo(0xf2ecdf, { size: 2.4 }), stone: 0xf0e8da }), F = new Front(S, 40, M), { K } = F;
  F.wall([[-17, 0], [17, 0], [17, 26], [0, 38.2], [-17, 26]], 2.06); F.solid(-17, 17, 0, 26, 0, 2); F.slab(-19, 19, 6);
  const mats = [M.trim, verde, M.trim, rosa], main = gothicDoor(F, { w: 3.7, h: 7.8, rings: 4, t: 0.36, dz: 0.42, mats, tymp: 'mosaico', col: rosa, cap: M.gold }, 9.4, 7.6, M.rose);
  for (const e of [-1, 1]) {
    const q = F.portal({ cx: e * 11, w: 2.6, h: 5.9, kind: 'pointed', rings: 3, t: 0.32, dz: 0.4, mats: [verde, M.trim, rosa], tymp: 'mosaico', col: M.trim }); F.wimperg(q, 6.2, 4.8);
    for (const x of [6.05, 16]) { F.buttress(e * x, 1.9, [[12.4, 1.1], [18.4, 0.95], [27, 0.8]], { panel: false }); F.solid(e * x - 1, e * x + 1, 0, 12, -1.3, 0); for (const y of [4.4, 14]) F.niche(e * x, y, 1.7, { z: y > 10 ? -0.95 : -1.1, kind: 'pointed' }); F.pinnacle(e * x, 27, -0.3, 1.25, 6.4, M.trim, { stat: x > 10 }); for (const y of [3, 8.6, 13, 19.4]) K.box(verde, e * x - 1, e * x + 1, y, y + 0.22, -1.24, 0); }
    F.rose(e * 11, 14.9, 1.5, M.trim, { frame: true });
  }
  F.arcade(-15, 15, 19.2, 3.1, 15, { mat: M.trim, back: verde, stat: true, d: 0.5 }); F.course(-17, 17, 25.2, { d: 0.7, h: 0.7, dent: true }); F.corbels(-16.8, 16.8, 25, { w: 0.8 });
  F.rose(0, 29.4, 2.4, M.trim, { frame: true });
  const g = new THREE.CircleGeometry(0.9, 24); K.P(M.mosaic, g, 0, 34.6, -0.06, 0, Math.PI, 0, { uv: 'keep' }); K.P(M.trim, new THREE.TorusGeometry(1, 0.14, 8, 30), 0, 34.6, -0.1);
  F.rake(0, 26, 34, 12.2, -0.2, 1, 0.42, M.trim, { crock: 16, steps: 2 }); F.rake(0, 25, 32.4, 11.6, -0.05, 0.12, 0.26, verde); F.pinnacle(0, 38.8, -0.2, 1.2, 5.4);
  F.lanterns([-4.6, 4.6], 4.8, 0);
  return { F, main, ahead: 6, wide: 18, floor: 0.1 };
}

/** Leone stiloforo accucciato (regge la colonna del protiro), rivolto verso −z. */
function lion(K, mat, x, z) {
  const b = (r, dx, y, dz, sx, sy, sz) => K.P(mat, new THREE.SphereGeometry(r, 14, 10), x + dx, y, z + dz, 0, 0, 0, { sx, sy, sz });
  K.box(mat, x - 0.55, x + 0.55, 0, 0.42, z - 1.05, z + 0.85); b(0.5, 0, 0.86, 0.1, 0.8, 0.86, 1.5); b(0.44, 0, 1.12, -0.62, 1, 1.05, 0.9); b(0.26, 0, 1.08, -0.98, 0.9, 0.85, 1); b(0.12, 0, 1.02, -1.2, 1, 0.7, 0.8);
  for (const e of [-1, 1]) { K.P(mat, new THREE.CapsuleGeometry(0.13, 0.62, 3, 8), x + e * 0.3, 0.55, z - 0.78, Math.PI / 2, 0, 0); b(0.1, e * 0.26, 1.46, -0.6, 1, 1, 0.6); b(0.3, e * 0.34, 0.66, 0.55, 0.6, 1, 1.2); }
}

/** Romanica pugliese (Bari): facciata a capanna con lesene, protiro sui leoni, bifore, oculo e archetti pensili. */
function romanica(S, p) {
  const M = frontMats(S, { wall: conci(p.color), trim: conci(0xf3ead4, { size: 2.4, nx: 2, ny: 5, key: 'conci2' }), stone: 0xefe5cd, door: 'legno', glass: 'chiaro' }), F = new Front(S, 26.5, M), { K } = F;
  F.wall([[-18, 0], [18, 0], [18, 26], [0, 37.2], [-18, 26]], 0.03, conci(p.color), -0.03); F.slab(-19, 19, 6.4);
  const main = F.portal({ w: 3.3, h: 6.6, rings: 3, t: 0.4, dz: 0.3, live: true, mats: [M.trim] });
  // Protiro: due colonne sui leoni, archivolto e tettuccio
  for (const e of [-1, 1]) { lion(K, M.trim, e * 3.15, -2.5); K.column(marmo(0xb9a58c, { key: 'rosaf' }), e * 3.15, 1.2, -2.4, { r: 0.25, h: 4.6, order: 'corinthian', cap: M.trim, seg: 18 }); K.box(M.trim, e * 3.15 - 0.42, e * 3.15 + 0.42, 5.8, 6.1, -2.85, 0); F.solid(e * 3.15 - 0.55, e * 3.15 + 0.55, 0, 5.8, -3.55, -1.6); }
  K.archBand(M.trim, 0, 6.1, 5.5, 2.75, 'round', 0.5, -2.8, 2.8); K.pediment(M.trim, 0, 8.7, 8, 2, -2.9, 2.9); F.rake(0, 8.7, 8, 2, -1.45, 3.2, 0.22);
  for (const e of [-1, 1]) {
    const cx = e * 11.4; F.portal({ cx, w: 2.2, h: 4.8, rings: 2, t: 0.34, dz: 0.26 }); F.lanterns([cx], 6.4, 0);
    for (const x of [6.2, 17.2]) { K.box(M.trim, e * x - 0.55, e * x + 0.55, 0, x > 10 ? 25.4 : 32, -0.45, 0); K.box(M.trim, e * x - 0.75, e * x + 0.75, 0, 0.9, -0.65, 0); F.solid(e * x - 0.55, e * x + 0.55, 0, 12, -0.45, 0); }
    F.window({ cx, y: 11.6, w: 1.4, h: 3.8, kind: 'round', lights: 1 }); F.window({ cx: e * 3.2, y: 13.4, w: 1.9, h: 4.2, kind: 'round', lights: 1 });
    // Corsi alterni ai lati e toro in pietra sopra le lesene
    F.window({ cx: e * 9.2, y: 19.6, w: 1.1, h: 3, kind: 'round', lights: 0 }); F.window({ cx: e * 14, y: 19.6, w: 1.1, h: 3, kind: 'round', lights: 0 });
  }
  // Campanili (un metro più indietro della facciata): bifore, marcapiani e archetti sotto la cornice
  for (const [x, h] of [[21, 34], [-21, 30]]) {
    for (const y of [h - 8.6, h - 15.8]) F.window({ cx: x, y, w: 2.2, h: 4.6, kind: 'round', lights: 2, z: 1 });
    for (const y of [9.9, h - 17.4, h - 10.2]) F.course(x - 4.6, x + 4.6, y, { z: 1, d: 0.2 });
    F.corbels(x - 4.2, x + 4.2, h - 1.7, { w: 0.92, z: 1 }); F.course(x - 4.6, x + 4.6, h - 0.38, { z: 1, d: 0.34 });
  }
  F.course(-18, 18, 9.9, { d: 0.24 }); F.window({ cx: 0, y: 20.8, w: 2.6, h: 4.8, kind: 'round', lights: 1 }); F.rose(0, 29.6, 1.7);
  for (const [a, b] of [[-16.6, -6.8], [6.8, 16.6]]) F.corbels(a, b, 24.9, { w: 0.95 });
  F.corbels(-17.6, 17.6, 25.2, { w: 0.98, slope: 11.2 / 18, peak: 11.2 }); F.rake(0, 26, 36, 11.2, -0.1, 0.7, 0.36, M.trim, { steps: 2 });
  return { F, main, ahead: 6.4, wide: 26, floor: 0.1 };
}

/** Barocca (Catanzaro, Lubiana): due ordini di lesene, statue nelle nicchie, finestrone, volute e frontone mosso. */
function barocca(S, p) {
  const M = frontMats(S, { wall: intonaco(p.color), trim: intonaco(0xf4efe4), stone: 0xf4efe4, door: 'legno', glass: 'chiaro' }), F = new Front(S, 26.5, M), { K, D } = F, capM = intonaco(0xf8f4ea);
  F.wall([[-18, 0], [18, 0], [18, 26], [0, 37.2], [-18, 26]], 0.03, M.wall, -0.03); F.slab(-19, 19, 5.6);
  const main = F.classicPortal({ w: 3.4, h: 6, live: true, ped: 'round', col: marmo(0xb98a76, { key: 'rosaf' }), lun: false, cap: M.gold });
  K.box(M.trim, -18, 18, 0, 0.5, -0.3, 0.02); // zoccolo, interrotto dai portali
  const ord = (y0, y1, xs, w) => { for (const x of xs) for (const e of [-1, 1]) { K.pilaster(M.trim, e * x, y0, y1, -0.03, { w, d: 0.3, cap: capM }); D.P(capM, new THREE.TorusGeometry(0.2, 0.08, 7, 14), e * x - w * 0.42, y1 - 0.52, -0.42); D.P(capM, new THREE.TorusGeometry(0.2, 0.08, 7, 14), e * x + w * 0.42, y1 - 0.52, -0.42); } };
  ord(0.5, 13, [4.4, 6.1, 11.9, 17], 1.05); F.course(-18, 18, 13, { d: 0.32, h: 0.9 }); F.course(-18, 18, 14, { d: 0.95, h: 0.62, dent: true });
  ord(15.4, 24.6, [4.4, 6.1, 11.9], 0.95); F.course(-13, 13, 24.6, { d: 0.32, h: 0.8 }); F.course(-13, 13, 25.5, { d: 0.9, h: 0.6, dent: true });
  F.window({ cx: 0, y: 16.8, w: 3.6, h: 6.4, kind: 'round', lights: 2 }); K.pediment(M.trim, 0, 23.4, 5.6, 1, -0.5, 0.5, true);
  for (const e of [-1, 1]) {
    F.niche(e * 9, 4.2, 2.7); F.niche(e * 9, 16.8, 2.5); F.classicPortal({ cx: e * 14.4, w: 2, h: 4, cols: 'pilaster' }); F.window({ cx: e * 14.4, y: 8, w: 1.7, h: 2.6, kind: 'segment', lights: 1 });
    // Volute che raccordano i due ordini
    const v = new THREE.Shape(); v.moveTo(13, 15.2); v.lineTo(17.6, 15.2); v.bezierCurveTo(17.9, 17.4, 15.4, 17.2, 14.6, 19.4); v.bezierCurveTo(14, 21, 14.2, 22.6, 13, 23.2); v.closePath();
    const g = new THREE.ExtrudeGeometry(v, { depth: 0.5, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 2, curveSegments: 14 }); if (e < 0) { g.scale(-1, 1, 1); const a = g.attributes.position.array; for (let i = 0; i < a.length; i += 9) for (let q = 0; q < 3; q++) { const t = a[i + 3 + q]; a[i + 3 + q] = a[i + 6 + q]; a[i + 6 + q] = t; } g.computeVertexNormals(); } K.P(M.trim, g, 0, 0, -0.6);
    for (const [x, y, r] of [[16.9, 16.2, 0.72], [13.7, 21.7, 0.5]]) for (const q of [1, 0.55]) K.P(M.trim, new THREE.TorusGeometry(r * q, 0.12, 8, 22), e * x, y, -0.78);
    K.P(M.trim, new THREE.SphereGeometry(0.62, 18, 12), e * 17.1, 16.6, -0.35); F.statue(e * 12.4, 26.2, -0.4, 2.7);
  }
  F.rose(0, 29.6, 1.35); F.rake(0, 26, 36, 11.2, -0.15, 0.95, 0.42, M.trim, { steps: 2 }); F.lanterns([-3.7, 3.7], 5, 0);
  return { F, main, ahead: 5.6, wide: 18, floor: 0.1 };
}

/* =====================================================================
   Classiche: pronao con scalinata e San Pietro
   ===================================================================== */
function pronao(S, p, id) {
  const hel = id === 'helsinki', stone = hel ? marmo(0xf2f1ec, { size: 3.2 }) : conci(p.color), M = frontMats(S, { wall: stone, trim: hel ? marmo(0xf7f6f2, { size: 2.6 }) : conci(0xefdcae, { size: 2.6, nx: 2, ny: 5, key: 'conci2' }), stone: hel ? 0xf0efe9 : 0xeedcb2, door: hel ? 'bronzo' : 'legno', glass: 'chiaro', steps: hel ? 0xb9b7b1 : 0xd8c08c });
  const F = new Front(S, 16, M, { y: 4 }), { K, D } = F;
  // Sei colonne corinzie, architrave a fasce con dentelli e timpano scolpito
  for (let i = 0; i < 6; i++) K.column(M.trim, -15 + i * 6, 0, -10, { r: 1.32, h: 18.8, order: 'corinthian', cap: M.trim, seg: 34, flutes: 0 });
  for (const e of [-1, 1]) K.pilaster(M.trim, e * 15, 0, 18.8, 0, { w: 2.3, d: 0.4 }); for (const e of [-1, 1]) K.pilaster(M.trim, e * 9, 0, 18.8, 0, { w: 2, d: 0.4 });
  K.band(M.trim, -19, 19, -12, 0, 18.8, [[0.05, 0.5], [0.12, 0.5], [0.2, 0.3]]); D.dentils(M.trim, -19, 19, 21.4, -12, { s: 0.3, h: 0.34, d: 0.4, gap: 0.26 }); K.band(M.trim, -19, 19, -12, 0, 21.74, [[0.45, 0.24], [0.62, 0.2]]);
  const tg = new THREE.Shape([new THREE.Vector2(-16.4, 22.5), new THREE.Vector2(16.4, 22.5), new THREE.Vector2(0, 28.5)]), G = new THREE.ShapeGeometry(tg); { const q = G.attributes.position, uv = G.attributes.uv; for (let i = 0; i < q.count; i++) uv.setXY(i, 0.5 - q.getX(i) / 13, (q.getY(i) - 22.4) / 6.4); } K.P(M.tymp, G, 0, 0, -12.12, 0, 0, 0, { uv: 'keep' });
  F.rake(0, 21.9, 38, 7, -6.2, 12.4, 0.44, M.trim, { steps: 2 });
  if (!p.statues) for (const x of [-18, 0, 18]) F.statue(x, x ? 22.8 : 29.9, -11.4, 3.4, undefined, true, true);
  const main = F.classicPortal({ w: 3.6, h: 6.8, live: true, col: hel ? M.trim : marmo(0xb98a76, { key: 'rosaf' }), cap: hel ? M.trim : M.gold });
  for (const e of [-1, 1]) { F.classicPortal({ cx: e * 12, w: 2.2, h: 4.8, cols: 'pilaster', ped: null }); F.window({ cx: e * 12, y: 9, w: 2.4, h: 4.6, kind: 'round', lights: 2 }); F.niche(e * 6, 3, 2.6); }
  F.window({ cx: 0, y: 11.2, w: 3, h: 4.6, kind: 'round', lights: 2 }); F.lanterns([-3.9, 3.9], 4.4, 0);
  // Scalinata vera: si sale camminando fino al pronao
  S.solid(-20, 20, 0, 4, 29, 30.4);
  S.stairs('facciata', { x0: -20, x1: 20, z0: 37.5, z1: 30.4, y0: 0, y1: 4, mat: M.steps, side: M.steps, rails: [0, 0], n: 24 });
  for (const e of [-1, 1]) { S.box('facciata', M.trim, e * 20 - 0.8, e * 20 + 0.8, 0, 4.5, 29, 37.2, { solid: true }); S.box('facciata', M.trim, e * 20 - 1, e * 20 + 1, 4.5, 4.75, 28.8, 37.4); F.candelabrum(e * 20, 0.75, -20.2, 3.9); putStatue(K, M.bronze, e > 0 ? 3 : 6, e * 20, 0.75, -14.4, 3.6, 0, false); }
  return { F, main, ahead: 21.6, wide: 20, floor: 0 };
}

function sanPietro(S) {
  const M = frontMats(S, { wall: conci(0xe6dcc6), trim: BM.marble(stoneTone(0xeae0cb), 0x9a8b72, { size: 3.4, n: 2, rough: 0.55, key: 'travertino', strength: 0.8 }), stone: 0xe9dfc9, door: 'bronzo', glass: 'chiaro' }), F = new Front(S, -24, M), { K, D } = F;
  F.wall([[-48, 0], [48, 0], [48, 46], [-48, 46]], 0.04, M.wall, -0.04); F.slab(-46, 46, 7);
  for (let i = 0; i < 8; i++) { const x = -31.5 + i * 9; K.column(M.trim, x, 0.1, -1.15, { r: 1.36, h: 31.8, order: 'corinthian', cap: M.trim, seg: 30 }); F.solid(x - 1.9, x + 1.9, 0, 12, -2.8, 0); }
  for (const e of [-1, 1]) for (const x of [40, 46]) K.pilaster(M.trim, e * x, 0, 31.9, -0.04, { w: 2.5, d: 0.6 });
  for (const e of [-1, 1]) F.solid(e * 43 - 4.5, e * 43 + 4.5, 0, 8, -0.7, 0);
  // Trabeazione con la scritta di Paolo V, attico e tredici statue
  D.dentils(M.trim, -49, 49, 34.4, -1.2, { s: 0.42, h: 0.4, d: 0.4, gap: 0.36 }); K.band(M.trim, -48, 48, -1.2, 0, 34.9, [[0.5, 0.34], [0.9, 0.24], [1.1, 0.2]]);
  const ins = canvasTexture('iscrizione-sp', 1024, (g, w, h) => { g.fillStyle = '#c9bda4'; g.fillRect(0, 0, w, h); g.fillStyle = '#3a3226'; g.textAlign = 'center'; g.textBaseline = 'middle'; let s = h * 0.74; const T = 'IN HONOREM PRINCIPIS APOST PAVLVS V BVRGHESIVS ROMANVS PONT MAX AN MDCXII PONT VII'; do { g.font = `600 ${s}px "Times New Roman", serif`; s *= 0.97; } while (g.measureText(T).width > w * 0.97); g.fillText(T, w / 2, h * 0.54); }, { srgb: true, w: 4096, h: 70 });
  K.P(new THREE.MeshStandardMaterial({ map: ins, roughness: 0.6 }), new THREE.PlaneGeometry(88, 1.5), 0, 33.2, -1.26, 0, Math.PI, 0, { uv: 'keep' });
  F.rake(0, 35.7, 29, 5.4, -1.4, 1.6, 0.4, M.trim, { steps: 2 });
  for (let i = 0; i < 13; i++) F.statue(-36 + i * 6, 46.1, 1.6, 4.8, i, true, true);
  K.balustrade(M.trim, -47, 47, 46, 0.4, { h: 1.3, step: 0.9, post: 6 });
  // Cinque porte e, sopra, le logge: al centro quella delle benedizioni con il drappo
  const main = F.classicPortal({ w: 3.7, h: 7.2, live: true, col: marmo(0xb79a8c, { key: 'rosaf' }), ped: null });
  for (const e of [-1, 1]) {
    F.portal({ cx: e * 9, w: 3, h: 6.4, kind: 'flat', rings: 2, t: 0.34, dz: 0.24 }); F.portal({ cx: e * 18, w: 3, h: 6.4, kind: 'flat', rings: 2, t: 0.34, dz: 0.24 }); F.portal({ cx: e * 27, w: 3.6, h: 9, rings: 2, t: 0.4, dz: 0.3 });
    for (const [x, r] of [[9, 1], [18, 0], [27, 1], [43, 0]]) { F.window({ cx: e * x, y: 14.4, w: 2.7, h: 5.4, kind: 'flat', lights: 2 }); K.pediment(M.trim, e * x, 20.4, 4.8, 1.3, -0.7, 0.7, !!r); K.balustrade(M.trim, e * x - 1.9, e * x + 1.9, 13.2, -0.9, { h: 0.95 }); K.box(M.trim, e * x - 2.1, e * x + 2.1, 12.9, 13.2, -1.1, 0); F.window({ cx: e * x, y: 24.6, w: 2.4, h: 2.2, kind: 'flat', lights: 1, sill: false }); }
  }
  F.window({ cx: 0, y: 14, w: 3.4, h: 6.4, kind: 'round', lights: 2 }); K.pediment(M.trim, 0, 21, 6.4, 1.7, -0.9, 0.9); K.box(M.trim, -3.2, 3.2, 12.6, 12.95, -1.9, 0); K.balustrade(M.trim, -3, 3, 12.95, -1.7, { h: 1 }); K.P(PBR.fabric(0x8c1a28, { rep: 3 }), new THREE.PlaneGeometry(2.6, 2.4), 0, 12.6, -1.96, 0, Math.PI, 0);
  F.window({ cx: 0, y: 25.4, w: 2.4, h: 2.2, kind: 'flat', lights: 1, sill: false });
  for (let i = 0; i < 9; i++) F.window({ cx: -36 + i * 9, y: 41.2, w: 2.2, h: 2.6, kind: 'flat', lights: 1, sill: false });
  F.lanterns([-4.1, 4.1], 5.6, -0.4);
  return { F, main, ahead: 7, wide: 48, floor: 0.1 };
}

/* =====================================================================
   Ortodosse
   ===================================================================== */
/** Bizantina (Sofia, Belgrado, Kiev): portico a tre archi con i mosaici, bifore e fasce di pietra alternate. */
function bizantina(S, p) {
  const kiev = !!p.onion, wall = kiev ? intonaco(p.color) : conci(p.color), M = frontMats(S, { wall, trim: kiev ? intonaco(0xf8f6ef) : conci(0xf7f2e6, { size: 2.4, nx: 2, ny: 5, key: 'conci2' }), stone: 0xf1ebde, door: 'bronzo', glass: 'chiaro' }), F = new Front(S, 26, M), { K, D } = F;
  const red = kiev ? M.gold : BM.ashlar(0xb5634a, { size: 1.5, nx: 5, ny: 16, rough: 0.88, key: 'mattoni' });
  F.wall([[-15, 0], [15, 0], [15, 24], [0, 31.2], [-15, 24]], 0.03, wall, -0.03); F.slab(-17, 17, 9);
  const main = F.portal({ w: 3.3, h: 6.6, rings: 4, t: 0.32, dz: 0.24, live: true, mats: [M.trim, red], tymp: 'mosaico', col: marmo(0x7c8f86, { key: 'verdef' }), cap: M.gold });
  // Portico sporgente
  const z = -5, holes = [{ cx: 0, y: 0.03, w: 4.4, h: 7.4, kind: 'round' }, ...[-1, 1].map((e) => ({ cx: e * 6.3, y: 0.03, w: 3.6, h: 6.4, kind: 'round' }))];
  F.K.wall(M.wall, -9, 9, 0, 10.4, z - 0.45, 0.9, holes); for (const o of holes) { K.surround(red, o.cx, 0.05, o.w, o.h - 0.02, 'round', 0.42, z - 0.45, 0.1); K.surround(M.trim, o.cx, 0.05, o.w + 0.84, o.h + 0.4, 'round', 0.16, z - 0.45, 0.18); }
  for (const e of [-1, 1]) { K.box(M.wall, ...(e > 0 ? [8.1, 9] : [-9, -8.1]), 0, 10.4, z, 0); F.solid(...(e > 0 ? [8.1, 9] : [-9, -8.1]), 0, 10.4, z - 0.45, 0); F.solid(...(e > 0 ? [2.2, 4.5] : [-4.5, -2.2]), 0, 10.4, z - 0.45, z + 0.45); K.column(marmo(0x7c8f86, { key: 'verdef' }), e * 3.35, 0, z - 0.75, { r: 0.34, h: 5.1, order: 'corinthian', cap: M.gold, base: M.trim, seg: 20 }); K.column(marmo(0x7c8f86, { key: 'verdef' }), e * 8.6, 0, z - 0.75, { r: 0.34, h: 5.1, order: 'corinthian', cap: M.gold, base: M.trim, seg: 20 }); F.solid(e * 3.35 - 0.4, e * 3.35 + 0.4, 0, 5, z - 1.2, z - 0.45, false); }
  K.box(M.trim, -9.2, 9.2, 10.1, 10.4, z - 0.2, 0); K.band(M.trim, -9, 9, z - 0.45, 0, 10.4, [[0.12, 0.2], [0.4, 0.22], [0.5, 0.12]]); D.dentils(M.trim, -9, 9, 10.2, z - 0.45, { s: 0.2, h: 0.2, d: 0.22, gap: 0.2 });
  K.P(M.mosaic, (() => { const g = new THREE.ShapeGeometry(opening(0, 10.95, 7, 3.5, 'round', THREE.Shape), 24), q = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < q.count; i++) uv.setXY(i, 0.5 - q.getX(i) / 7, (q.getY(i) - 10.95) / 3.5); return g; })(), 0, 0, z - 0.32, 0, 0, 0, { uv: 'keep' }); K.archBand(M.trim, 0, 10.95, 7, 3.5, 'round', 0.5, z - 0.6, 0.7); K.archBand(red, 0, 10.95, 8, 4, 'round', 0.22, z - 0.5, 0.5); K.box(M.wall, -3.4, 3.4, 10.9, 12.6, z - 0.28, z + 0.2); F.cross(0, 15.2, z - 0.3, 1.7, M.gold);
  // Parete alta: tre bifore, tondo a mosaico, archetti sotto la cornice
  for (const x of [-5.6, 0, 5.6]) { F.window({ cx: x, y: x ? 14.2 : 16, w: 2.2, h: x ? 6.2 : 6.8, kind: 'round', lights: 1 }); K.archBand(red, x, x ? 14.2 : 16, 3, x ? 6.6 : 7.2, 'round', 0.34, -0.36, 0.36); }
  for (const e of [-1, 1]) { K.pilaster(M.trim, e * 14.2, 0, 23.4, -0.03, { w: 1.5, d: 0.4 }); K.pilaster(M.trim, e * 10.2, 0, 23.4, -0.03, { w: 1.1, d: 0.3 }); F.window({ cx: e * 12.2, y: 5, w: 1.5, h: 4.4, kind: 'round', lights: 1 }); F.window({ cx: e * 12.2, y: 14.6, w: 1.5, h: 4.8, kind: 'round', lights: 1 }); }
  if (!kiev) for (let i = 0; i < 5; i++) for (const [a, b] of [[-15, -9.2], [9.2, 15]]) K.box(red, a, b, 1.6 + i * 1.7, 2 + i * 1.7, -0.08, 0);
  F.course(-15, 15, 23.4, { d: 0.6, h: 0.6, dent: true }); F.corbels(-14.9, 14.9, 23.2, { w: 0.86 }); K.P(M.mosaic, new THREE.CircleGeometry(1.5, 30), 0, 26.8, -0.08, 0, Math.PI, 0, { uv: 'keep' }); K.P(M.trim, new THREE.TorusGeometry(1.62, 0.2, 8, 36), 0, 26.8, -0.14);
  F.rake(0, 24, 30, 7.2, -0.15, 0.9, 0.36, M.trim, { steps: 2 }); F.cross(0, 31.9, 0, 2.6, M.gold); F.lanterns([-3.35, 3.35], 6.2, z - 0.5);
  return { F, main, ahead: 9, wide: 17, floor: 0.1 };
}

/** Cupola a cipolla dipinta: 'spirale', 'zigzag', 'squame', 'spicchi'. */
function onionMat(kind, a, b) {
  const hx = (c) => `#${c.toString(16).padStart(6, '0')}`, draw = (asH) => (g, w, h) => {
    const A = asH ? '#ffffff' : hx(a), B = asH ? '#4a4a4a' : hx(b); g.fillStyle = B; g.fillRect(0, 0, w, h); g.fillStyle = A; const n = 12, s = w / n;
    if (kind === 'spirale') for (let i = -n; i < n * 2; i++) { g.beginPath(); g.moveTo(i * s, 0); g.lineTo((i + 0.5) * s, 0); g.lineTo((i + 0.5) * s + w * 0.34, h); g.lineTo(i * s + w * 0.34, h); g.fill(); }
    else if (kind === 'zigzag') for (let j = -1; j < 9; j++) { g.beginPath(); const y = (j * h) / 8, q = h / 8; g.moveTo(0, y); for (let i = 0; i <= n * 2; i++) g.lineTo((i * s) / 2, y + (i % 2 ? q * 0.6 : 0)); for (let i = n * 2; i >= 0; i--) g.lineTo((i * s) / 2, y + q * 0.5 + (i % 2 ? q * 0.6 : 0)); g.fill(); }
    else if (kind === 'squame') for (let j = 0; j < 14; j++) for (let i = -1; i <= 16; i++) { const x = (i + (j % 2) / 2) * (w / 16), y = (j * h) / 14; g.fillStyle = (i + j) % 3 ? A : B; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w / 16, y); g.lineTo(x + w / 32, y + h / 9); g.fill(); g.strokeStyle = asH ? '#202020' : 'rgba(0,0,0,0.35)'; g.lineWidth = 2; g.stroke(); }
    else for (let i = 0; i < n; i++) g.fillRect(i * s, 0, s * 0.5, h);
  };
  const k = `cipolla:${kind}:${a}:${b}`;
  return new THREE.MeshPhysicalMaterial({ map: canvasTexture(k, 512, draw(false), { srgb: true }), bumpMap: canvasTexture(`${k}:h`, 256, draw(true)), bumpScale: 4, roughness: 0.32, metalness: 0.12, clearcoat: 0.6, clearcoatRoughness: 0.2 });
}
const onion = (r, h) => new THREE.LatheGeometry([[0.9, 0], [1.12, 0.12], [1.2, 0.26], [1.13, 0.4], [0.9, 0.53], [0.6, 0.65], [0.33, 0.76], [0.14, 0.87], [0.04, 1]].map(([x, y]) => new THREE.Vector2(x * r, y * h)), 36);

/** San Basilio (Mosca): mattoni rossi e pietra bianca, kokoshnik, portico con la tenda, torri con le cipolle dipinte. */
const otre = (h) => new THREE.LatheGeometry(new THREE.SplineCurve([[0.62, 0.09], [0.5, 0.17], [0.42, 0.27], [0.56, 0.37], [0.66, 0.48], [0.6, 0.6], [0.44, 0.7], [0.45, 0.8], [0.6, 0.9], [0.66, 0.935]].map(([r, t]) => new THREE.Vector2(r, t * h))).getPoints(44), 32);
function basilio(S) {
  const brick = BM.ashlar(0xa5432d, { size: 1.5, nx: 5, ny: 16, rough: 0.88, key: 'mattoni' }), M = frontMats(S, { wall: brick, trim: intonaco(0xf6f1e6), stone: 0xf3ece0, door: 'legno', glass: 'chiaro' }), F = new Front(S, 13, M), { K, D } = F;
  const verde = BM.alu(0x2f7d57, { size: 2, nx: 4, ny: 4, rough: 0.46, metal: 0.3, key: 'tetto' }); F.slab(-56, 56, 7.5);
  const main = F.portal({ w: 3.2, h: 6, rings: 4, t: 0.32, dz: 0.24, live: true, mats: [M.trim, brick], tymp: 'mosaico', col: M.trim, cap: M.gold });
  // Portico con quattro colonne a otre e tetto a tenda
  for (const x of [-4.6, 4.6]) for (const z of [-4.6]) { K.box(M.trim, x - 0.8, x + 0.8, 0, 0.36, z - 0.8, z + 0.8); K.P(M.trim, otre(4.1), x, 0, z); for (const [r, y] of [[0.5, 0.74], [0.46, 1.02], [0.47, 2.86], [0.5, 3.16]]) K.P(y > 1 && y < 3 ? M.gold : brick, new THREE.TorusGeometry(r, 0.075, 8, 28), x, y, z, Math.PI / 2); K.box(M.trim, x - 0.78, x + 0.78, 3.82, 4.1, z - 0.78, z + 0.78); F.solid(x - 0.75, x + 0.75, 0, 5, z - 0.75, z + 0.75); }
  F.archWall(brick, -5.6, 5.6, 4.1, 8.6, -5.2, 1.1, { cx: 0, w: 7.4, h: 3.72, kind: 'round' }); K.archBand(M.trim, 0, 4.12, 7.4, 3.74, 'round', 0.5, -5.36, 0.3); for (const e of [-1, 1]) K.box(brick, ...(e > 0 ? [4.7, 5.6] : [-5.6, -4.7]), 4.1, 8.6, -4.1, 0);
  K.band(M.trim, -5.6, 5.6, -5.2, 0, 8.6, [[0.12, 0.24], [0.36, 0.22]]); D.dentils(M.trim, -5.6, 5.6, 8.36, -5.2, { s: 0.22, h: 0.22, d: 0.2, gap: 0.2 }); K.P(verde, new THREE.ConeGeometry(4.6, 9, 8), 0, 13.5, -2.6, 0, Math.PI / 8, 0); K.P(M.gold, onion(0.7, 1.9), 0, 17.6, -2.6); F.cross(0, 19.4, -2.6, 1.5, M.gold);
  // Hall: lesene, finestre incorniciate, due file di kokoshnik colorati
  const tint = [verde, M.gold, onionMat('spicchi', 0x2f6fb0, 0xf2e6c8), M.trim];
  for (let i = 0; i < 23; i++) {
    const x = -52.5 + i * (105 / 22); if (Math.abs(x) > 6.4) { K.pilaster(M.trim, x - 2.38, 0, 13.6, 0, { w: 0.6, d: 0.24 }); F.window({ cx: x, y: 4.4, w: 1.6, h: 4.6, kind: 'round', lights: 1 }); K.pediment(M.trim, x, 9.5, 2.9, 0.95, -0.4, 0.4); }
    const g = (r, m, z) => { const s = opening(x, 14.6, r * 2, r * 1.22, 'round', THREE.Shape); K.P(m, new THREE.ExtrudeGeometry(s, { depth: 0.4, bevelEnabled: false, curveSegments: 12 }), 0, 0, z); }; g(2.3, M.trim, -0.5); g(1.75, tint[i % 4], -0.62); g(1.1, brick, -0.72); K.P(M.trim, new THREE.ConeGeometry(0.4, 1.1, 4), x, 17.7, -0.3);
  }
  F.course(-55, 55, 13.8, { d: 0.5, h: 0.6, dent: true });
  // Cinque torri: kokoshnik attorno al tamburo e cipolle; al centro la tenda con la cupoletta d'oro
  const domes = [['spirale', 0x2f8f5a, 0xf2d36a], ['zigzag', 0xc23a2b, 0xf4efe2], null, ['squame', 0x2f6fb0, 0xf2f0e6], ['spirale', 0xc23a2b, 0x2f8f5a]], H = [36, 46, 60, 46, 36];
  H.forEach((h, i) => {
    const x = 48 - i * 24, z = 13, base = classic((mat, geo, px, py, pz, rx, ry, rz, o) => S.add('facciata', mat, geo, px, py, pz, rx, ry, rz, o));
    for (let k = 0; k < 10; k++) { const T = base.at(-x, 0, 0, (k / 10) * TAU); T.archBand(M.trim, 0, h - 7, 3, 3.4, 'round', 0.42, -7.7, 0.7); T.box(M.trim, -0.16, 0.16, 18, h - 7.4, -7.85, -7.2); T.box(PBR.metal(0x20242c, { rough: 0.2 }), -0.55, 0.55, h - 15, h - 10.4, -7.72, -7.2); T.surround(M.trim, 0, h - 15, 1.1, 4.6, 'round', 0.24, -7.6, 0.3); }
    for (const y of [h - 8, h - 2.6]) K.P(M.trim, new THREE.CylinderGeometry(7.9, 7.9, 0.6, 30), x, y, z); K.P(M.trim, new THREE.CylinderGeometry(7.2, 7.9, 0.8, 30), x, h + 0.2, z);
    const d = domes[i];
    if (d) { K.P(M.trim, new THREE.CylinderGeometry(5.6, 6.2, 4, 26), x, h + 2.4, z); K.P(onionMat(...d), onion(6.6, 17), x, h + 4.2, z, 0, 0, 0, { uv: 'keep' }); F.cross(x, h + 20.8, z, 3.4, M.gold); K.P(M.gold, new THREE.SphereGeometry(0.5, 14, 10), x, h + 20.8, z); } else { K.P(onionMat('zigzag', 0x3f9b6c, 0xc23a2b), new THREE.ConeGeometry(7.2, 25, 8), x, h + 12.8, z, 0, Math.PI / 8, 0, { uv: 'keep' }); K.P(M.trim, new THREE.CylinderGeometry(1.5, 1.8, 3, 16), x, h + 24.4, z); K.P(M.gold, onion(2.2, 5.4), x, h + 25.8, z); F.cross(x, h + 31, z, 3.6, M.gold); }
  });
  F.lanterns([-3.4, 3.4], 4.4, 0);
  return { F, main, ahead: 7.5, wide: 55, floor: 0.1 };
}

/* =====================================================================
   Luterana moderna e moschee
   ===================================================================== */
/** Hallgrímskirkja: portale a gradoni di cemento chiaro e lame di vetro tra le canne di basalto. */
function basalto(S) {
  const c = BM.concrete(stoneTone(0xd2d4d2), { key: 'basalto' }), M = frontMats(S, { wall: c, trim: c, stone: 0xd5d6d3, door: 'rame', glass: 'chiaro', steps: 0x8f9396 }), F = new Front(S, 6, M), { K } = F;
  F.slab(-9, 9, 6.4);
  const main = F.portal({ w: 3.4, h: 9, kind: 'pointed', rings: 5, t: 0.3, dz: 0.34, live: true, mats: [c], tymp: 'rilievo', col: c, cap: c });
  for (const [x, y, h] of [[-3.7, 15.5, 25], [0, 13.6, 31], [3.7, 15.5, 25]]) F.window({ cx: x, y, w: 1.3, h, kind: 'pointed', lights: 0, d: 0.7, t: 0.34, sill: false });
  // Canne prismatiche che salgono verso il centro, sul corpo e sulle ali
  for (const e of [-1, 1]) { for (const [x, y1] of [[1.85, 52], [5.4, 49], [6.6, 46]]) K.P(c, new THREE.CylinderGeometry(0.42, 0.42, y1, 6), e * x, y1 / 2 + (x < 2 ? 5.6 : 0), -0.18); for (let k = 0; k < 7; k++) { const h = 46 - k * 6.2; for (const o of [-0.95, 0, 0.95]) K.P(c, new THREE.CylinderGeometry(0.5, 0.5, h + (o ? 0 : 1.1), 6), e * (8.5 + k * 3 + o), (h + (o ? 0 : 1.1)) / 2, k * 0.6 - 0.1); } }
  F.lanterns([-4.1, 4.1], 4.6, 0);
  return { F, main, ahead: 6.4, wide: 24, floor: 0.1 };
}

/** Moschea imperiale: portico a cupolette su colonne, portale con la nicchia a stalattiti, maioliche e minareti a balconi. */
/** Lunetta della moschea: stelle a otto punte intrecciate, oro su maiolica blu (nessuna figura). */
function stelleArt(g, w, h) {
  const gold = '#d9ad4b', pale = '#efe6cf', R = h / 5, star = (x, y, r, n = 8, k = 0.7654, a0 = 0) => { g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * TAU + a0, q = i % 2 ? r * k : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); };
  g.fillStyle = '#143f78'; g.fillRect(0, 0, w, h);
  for (let j = -1; j < 4; j++) for (let i = -4; i <= 4; i++) {
    const x = w / 2 + i * R * 2, y = h * 0.52 + (j - 1) * R * 2;
    star(x, y, R * 0.98); g.fillStyle = '#1f8f97'; g.fill(); g.lineJoin = 'miter'; g.strokeStyle = gold; g.lineWidth = R * 0.11; g.stroke();
    star(x, y, R * 0.6, 8, 0.7654, Math.PI / 8); g.fillStyle = '#143f78'; g.fill(); g.strokeStyle = pale; g.lineWidth = R * 0.04; g.stroke();
    for (let q = 0; q < 8; q++) { g.save(); g.translate(x, y); g.rotate((q / 8) * TAU); g.fillStyle = q % 2 ? pale : '#c8d9dc'; g.beginPath(); g.ellipse(0, -R * 0.26, R * 0.075, R * 0.17, 0, 0, TAU); g.fill(); g.restore(); }
    g.fillStyle = gold; g.beginPath(); g.arc(x, y, R * 0.09, 0, TAU); g.fill();
    star(x + R, y + R, R * 0.34, 4, 0.5); g.fillStyle = '#b5472f'; g.fill(); g.strokeStyle = gold; g.lineWidth = R * 0.05; g.stroke();
  }
  // Rosone centrale a sedici punte
  star(w / 2, h * 0.52, R * 1.46, 16, 0.8); g.fillStyle = '#0f2f5e'; g.fill(); g.strokeStyle = gold; g.lineWidth = R * 0.1; g.stroke();
  for (let q = 0; q < 16; q++) { g.save(); g.translate(w / 2, h * 0.52); g.rotate((q / 16) * TAU); g.fillStyle = q % 2 ? '#1f8f97' : pale; g.beginPath(); g.moveTo(0, -R * 0.34); g.quadraticCurveTo(R * 0.17, -R * 0.72, 0, -R * 1.06); g.quadraticCurveTo(-R * 0.17, -R * 0.72, 0, -R * 0.34); g.fill(); g.restore(); }
  star(w / 2, h * 0.52, R * 0.32, 8, 0.6); g.fillStyle = gold; g.fill();
  g.fillStyle = gold; g.fillRect(0, h * 0.955, w, h * 0.045); g.fillStyle = pale; for (let i = 0; i < 40; i++) { g.beginPath(); g.arc(((i + 0.5) / 40) * w, h * 0.978, h * 0.011, 0, TAU); g.fill(); }
}
function moschea(S) {
  const st = BM.ashlar(stoneTone(0xe0d7c5), { size: 4, nx: 3, ny: 7, rough: 0.8, key: 'conci' }), M = frontMats(S, { wall: st, trim: marmo(0xeee9df, { size: 2.8 }), stone: 0xe9e3d6, door: 'stelle', glass: 'chiaro', steps: 0xc9c2b4 }), F = new Front(S, 32, M), { K, D } = F;
  const red = marmo(0xa9635a, { key: 'rosaf' }), tiles = new THREE.MeshPhysicalMaterial({ map: canvasTexture('iznikf', 512, iznik, { srgb: true }).clone(), roughness: 0.18, clearcoat: 0.8, clearcoatRoughness: 0.06 }); tiles.map.wrapS = tiles.map.wrapT = THREE.RepeatWrapping; tiles.map.repeat.set(0.8, 0.8); tiles.map.needsUpdate = true;
  F.slab(-38, 38, 9.4, 0.11);
  const main = F.portal({ w: 3.2, h: 6.6, kind: 'pointed', rings: 4, t: 0.32, dz: 0.24, live: true, mats: [M.trim, red], tymp: new THREE.MeshPhysicalMaterial({ map: canvasTexture('lunetta-stelle', 1024, stelleArt, { srgb: true, w: 1024, h: 512 }), roughness: 0.2, clearcoat: 0.7, clearcoatRoughness: 0.08, side: THREE.DoubleSide }), col: M.trim, cap: M.gold });
  for (const e of [-1, 1]) K.box(tiles, ...(e > 0 ? [2.9, 7.4] : [-7.4, -2.9]), 1.1, 9.4, -0.1, 0); for (const s of [[-7.4, 7.4, 9.4, 9.7], [-7.4, -2.9, 0.8, 1.1], [2.9, 7.4, 0.8, 1.1]]) K.box(M.trim, s[0], s[1], s[2], s[3], -0.22, 0);
  // Portico: archi bicolori su colonne di marmo, nove cupolette di piombo; la campata centrale è più alta
  const z = -7.4, holes = []; for (let i = -4; i <= 4; i++) if (i) holes.push({ cx: i * 8 + Math.sign(i) * 0.9, y: 0.04, w: 6.6, h: 8.6, kind: 'pointed' });
  for (const e of [-1, 1]) { K.wall(st, ...(e > 0 ? [5.2, 37.4] : [-37.4, -5.2]), 0, 10.6, z - 0.4, 0.8, holes.filter((o) => o.cx * e > 0)); K.box(st, ...(e > 0 ? [36.6, 37.4] : [-37.4, -36.6]), 0, 10.6, z, 0); F.solid(...(e > 0 ? [36.6, 37.4] : [-37.4, -36.6]), 0, 10, z, 0); K.box(M.trim, ...(e > 0 ? [5.2, 37.6] : [-37.6, -5.2]), 10.6, 11, z - 0.6, 0); K.box(M.lead, ...(e > 0 ? [5.2, 37.4] : [-37.4, -5.2]), 11, 11.3, z - 0.4, 0); }
  for (const o of holes) { for (let k = 0; k < 3; k++) K.archBand(k % 2 ? red : M.trim, o.cx, 0.04, o.w + k * 0.44, o.h + k * 0.22, 'pointed', 0.22, z - 0.52 + k * 0.02, 0.14); K.P(M.lead, new THREE.SphereGeometry(3.3, 26, 11, 0, TAU, 0, Math.PI / 2), o.cx, 11.3, z / 2, 0, 0, 0, { sy: 0.86 }); K.P(M.trim, new THREE.CylinderGeometry(3.36, 3.5, 0.5, 26), o.cx, 11.4, z / 2); K.P(M.gold, new THREE.ConeGeometry(0.14, 1.3, 8), o.cx, 14.7, z / 2); }
  for (let i = 0; i < 5; i++) for (const e of [-1, 1]) { const x = e * (4.9 + i * 8 + (i ? 0 : 0)); if (x * e < 37) { K.column(marmo(i % 2 ? 0x8f9b94 : 0xc3ada2, { key: 'rosaf' }), x, 0.1, z - 0.75, { r: 0.36, h: 5.4, order: 'tuscan', cap: M.trim, base: M.trim, seg: 20 }); for (let k = 0; k < 3; k++) K.box(M.trim, x - 0.4 - k * 0.12, x + 0.4 + k * 0.12, 5.5 + k * 0.24, 5.74 + k * 0.24, z - 1.15 - k * 0.12, z - 0.4); F.solid(x - 0.7, x + 0.7, 0, 8, z - 1.15, z + 0.4); } }
  // Portale monumentale con le stalattiti
  for (const e of [-1, 1]) F.solid(...(e > 0 ? [3.2, 5.2] : [-5.2, -3.2]), 0, 12, z - 1, z + 0.4);
  K.wall(M.trim, -5.2, 5.2, 0, 15.4, z - 1, 1.4, [{ cx: 0, y: 0.04, w: 6.4, h: 12, kind: 'pointed' }]); K.surround(tiles, 0, 0.05, 6.4, 12, 'pointed', 0.5, z - 1, 0.08); K.surround(M.gold, 0, 0.05, 7.4, 12.5, 'pointed', 0.1, z - 1, 0.12); K.band(M.trim, -5.2, 5.2, z - 1, z + 0.4, 15.4, [[0.14, 0.24], [0.4, 0.22], [0.52, 0.16]]); K.box(tiles, -4.9, 4.9, 13.2, 14.6, z - 1.07, z - 1);
  for (let j = 0; j < 5; j++) { const n = 9 - j, r = 3.1 - j * 0.42; for (let i = 0; i < n; i++) { const a = Math.PI * ((i + 0.5) / n); D.P(j % 2 ? M.trim : M.gold, new THREE.ConeGeometry(0.44, 0.9, 5), Math.cos(a) * r, 7.6 + j * 0.78, z + 0.7 + Math.sin(a) * r * 0.5, Math.PI, 0, 0); } }
  for (let i = 0; i < 13; i++) D.P(M.trim, new THREE.ConeGeometry(0.34, 0.9, 4), -4.8 + i * 0.8, 16.4, z - 0.6, 0, Math.PI / 4, 0); K.P(M.lead, new THREE.SphereGeometry(4.2, 30, 12, 0, TAU, 0, Math.PI / 2), 0, 15.8, -2.6); K.P(M.gold, new THREE.ConeGeometry(0.18, 1.8, 8), 0, 20.8, -2.6);
  // Pareti alte: due file di finestre, cornici, cupole angolari, merli
  for (let i = 0; i < 9; i++) { const x = -32 + i * 8; F.window({ cx: x, y: i === 4 ? 21.6 : 14.6, w: 2, h: 4, kind: 'pointed', lights: 0 }); if (i !== 4) F.window({ cx: x, y: 21.6, w: 2, h: 4, kind: 'pointed', lights: 0 }); }
  F.course(-40, 40, 20.2, { d: 0.3 }); F.course(-40, 40, 28.8, { d: 0.6, h: 0.7, dent: true }); for (let i = 0; i < 54; i++) K.P(M.trim, new THREE.ConeGeometry(0.5, 1.4, 4), -39.2 + i * 1.48, 30.7, 0.5, 0, Math.PI / 4, 0);
  for (const e of [-1, 1]) { for (const dz of [9, 55]) { K.P(st, new THREE.CylinderGeometry(6.4, 6.6, 3.4, 26), e * 31, 31.6, dz); K.P(M.lead, new THREE.SphereGeometry(6.4, 28, 12, 0, TAU, 0, Math.PI / 2), e * 31, 33.2, dz); K.P(M.gold, new THREE.ConeGeometry(0.24, 2.6, 8), e * 31, 40.8, dz); } for (const mz of [-8, 72]) for (const y of [42, 58]) { K.P(M.trim, new THREE.CylinderGeometry(4.2, 2.9, 1.8, 20), e * 48, y, mz); K.P(M.trim, new THREE.CylinderGeometry(4.25, 4.25, 1.1, 20, 1, true), e * 48, y + 1.45, mz); K.P(M.trim, new THREE.TorusGeometry(4.2, 0.12, 6, 28), e * 48, y + 2, mz, Math.PI / 2, 0, 0); } }
  F.lanterns([-6.2, 6.2], 5.6, 0);
  return { F, main, ahead: 9.4, wide: 48, floor: 0.11 };
}

/* =====================================================================
   Scelta
   ===================================================================== */
/**
 * Costruisce la facciata del monumento della città nei livelli del BigSite S.
 * @returns {{ door: object, front: number, half: number, ahead: number, floor: number, M: object }} soglia del portale
 *   (coordinate locali), filo del portale e sua mezza larghezza, fine del sagrato, quota del pavimento, materiali
 */
export function buildChurchFront(S, cityId, style) {
  const p = style.p || {}, L = style.landmark;
  S.layer('facciata').reach = Math.max(300, S.quality.reach * 1.8);
  const f = L === 'gothic' ? (p.twin ? gemella : p.single ? torre : duomo) : { florence: firenze, basilica: p.towers === false ? barocca : romanica, pantheon: pronao, stpeter: sanPietro, byzantine: bizantina, domes: basilio, hallgrim: basalto, mosque: moschea }[L];
  if (!f) return null;
  const { F, main, ahead, wide, floor } = f(S, p, cityId);
  dressSides(S, style, F.M);
  // Distanze misurate dal sagrato: le parti minute si accendono avvicinandosi alla facciata, non al retro della chiesa
  // Proiettori: di notte illuminano dal basso ogni materiale della facciata (i vetri hanno già la luce della chiesa)
  for (const l of ['shell', 'facciata', 'dettagli', 'lati', 'lati-d']) for (const m of S.layer(l).batch.buckets.keys()) floodlit(m, { base: S.base });
  floodlit(F.M.leaf, { base: S.base });
  S.bounds = { x0: -wide, x1: wide, z0: F.F - 3, z1: F.F + ahead + 6 };
  return { door: { x: 0, y: F.y0, z: F.F + main.depth * 0.5 + 0.1 }, F: F.F, front: F.F + main.depth, half: main.half, ahead: F.F + ahead, wide, floor: F.y0 + floor, M: F.M };
}
