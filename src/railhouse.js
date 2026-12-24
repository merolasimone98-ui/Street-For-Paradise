// Fabbricato viaggiatori della stazione, in pietra: avancorpo con tre grandi arcate, vetrata termale trasparente da
// entrambi i lati e orologio sull'attico; dentro, il salone alto venti metri con volta a botte a cassettoni, lampadari
// d'ottone, pavimento di marmo e manifesti di viaggio; due ali con finestre ad arco vere (vetri fisici: la sera si
// vedono la sala d'attesa e il buffet accesi) e finestre con il timpano al primo piano.
// Coordinate locali di railoutside.js: facciata sud a z = 0 (verso −Z), binari oltre z = 32.
import * as THREE from 'three';
import { classic } from './classic.js';
import { BM, panoramicGlass, wayfinding, fitText } from './bigmat.js';
import { canvasTexture, softBox } from './pbrtex.js';
import { Street } from './streetkit.js';
import { floodlit } from './floodlight.js';
import { tr } from './i18n.js';

const Y0 = -0.112, H = Math.PI / 2;

export function buildRailHouse(S, station, M, K) {
  const L = 'shell', IN = 'hall', world = station.world;
  S.zone(IN, { x0: -12, x1: 12, z0: 0, z1: 16, reach: 120 });
  const stone = BM.ashlar(0xd9ccb0, { key: 'stStone', size: 3.6, nx: 3, ny: 7, rough: 0.84 }), rust = BM.ashlar(0xcbbb9a, { key: 'stRust', size: 3.2, nx: 2, ny: 5, rough: 0.88 });
  const trim = BM.plaster(0xe9dfca, { key: 'stTrim', rough: 0.72 }), copper = BM.alu(0x6d9486, { key: 'stCopper', rough: 0.55, metal: 0.35, nx: 1, ny: 6 });
  const iron = BM.paint(0x26352f, { rough: 0.4, metal: 0.3 }), glass = panoramicGlass({ tint: 0xc4dade, opacity: 0.15 });
  for (const m of [stone, rust, trim, copper]) floodlit(m, { base: S.base, h: 20, k: 0.36 }); // la sera la facciata è illuminata dal basso
  const plaster = S.lit(BM.plaster(0xf1e6cf, { key: 'stWall', rough: 0.9 }), 0.4), vault = S.lit(BM.plaster(0xf4ecda, { key: 'stVault', rough: 0.92 }), 0.36), gilt = S.lit(BM.plaster(0xd9c08a, { key: 'stGilt', rough: 0.6 }), 0.2);
  const marble = S.lit(BM.marble(0x7d4f3c, 0xd9b79a, { key: 'stRed', size: 2.2 }), 0.3), pale = S.lit(BM.marble(0xe9e2d4, 0xa08e78, { key: 'stPale', size: 2.6 }), 0.34);
  const inTrim = S.lit(BM.plaster(0xe9dfca, { key: 'stTrimIn', rough: 0.72 }), 0.4);
  const C = classic((m, g, ...p) => S.add(L, m, g, ...p)), I = classic((m, g, ...p) => S.add(IN, m, g, ...p));

  /* ---------- Pavimenti lucidi: galleria e atrio ---------- */
  S.flat('ground', S.lit(BM.checker(0xe9e4d8, 0x8d5f48, { key: 'stFloor', size: 2.4 }), 0.14), -11, 11, 0.2, 15.8, Y0);
  for (const e of [-1, 1]) S.flat('ground', marble, e > 0 ? 11 : -12, e > 0 ? 12 : -11, 0.2, 15.8, Y0);
  S.flat('ground', BM.terrazzo(0xd8d2c4, 'stHall'), -36, 36, 15.8, 32, Y0 - 0.003);
  for (const z of [16.2, 31.4]) S.flat('ground', marble, -36, 36, z, z + 0.5, Y0);

  /* ---------- Avancorpo: arcate, vetrata termale, ordini di lesene, attico ---------- */
  const arches = [-7.5, 0, 7.5].map((cx) => ({ cx, y: Y0, w: 6, h: 7.5 - Y0, kind: 'round' })), win = { cx: 0, y: 10.2, w: 14, h: 9.8, kind: 'round' };
  for (const [A, side] of [[C, 1], [C.at(0, 0, 16, Math.PI), -1]]) {
    const f = side > 0 ? -1 : -0.4, d = side > 0 ? 1.2 : 0.8; // faccia esterna e spessore
    A.wall(stone, -14, 14, Y0, 22, f, d, [...arches, win], 20);
    A.band(inTrim, -12, 12, f + d - 0.05, f + d + 0.02, 7.7, [[0.1, 0.2], [0.03, 0.5], [0.16, 0.14], [0.28, 0.14]]);
    A.wall(plaster, -12, 12, Y0, 20.4, f + d, 0.03, [...arches, win], 20); // intonaco chiaro verso il salone
    for (const a of arches) {
      A.archBand(trim, a.cx, a.y, a.w, a.h, 'round', 0.42, f - 0.1, 0.12);
      A.box(trim, a.cx - 0.28, a.cx + 0.28, 7.35, 8.05, f - 0.2, f); // chiave di volta
      for (const e of [-1, 1]) A.box(trim, a.cx + e * 3 - 0.16, a.cx + e * 3 + 0.16, 4.3, 4.62, f - 0.08, f + d + 0.05);
    }
    for (const x of [-11.25, -3.75, 3.75, 11.25]) A.band(trim, x - 0.75, x + 0.75, f, f + d, Y0, [[0.1, 0.42], [0.05, 0.14]]);
    for (const x of [-12.95, -3.75, 3.75, 12.95]) A.pilaster(trim, x, 0.45, 8.1, f, { w: Math.abs(x) > 12 ? 0.95 : 0.62, d: 0.16 });
    A.band(trim, -14, 14, f, f + d, 8.1, [[0.12, 0.16], [0.2, 0.1]]);
    A.band(trim, -14, 14, f, f + d, 9.72, [[0.12, 0.12], [0.26, 0.14], [0.34, 0.1]]);
    A.surround(trim, 0, win.y, win.w, win.h, 'round', 0.55, f, 0.22, 0.05);
    A.box(trim, -0.45, 0.45, 19.75, 21, f - 0.34, f);
    for (const x of [-12.9, -8.9, 8.9, 12.9]) A.pilaster(trim, x, 10.1, 20.2, f, { w: 0.85, d: 0.18 });
    A.dentils(trim, -13.9, 13.9, 20.72, f - 0.12, { s: 0.2, gap: 0.2, h: 0.24, d: 0.2 });
    // Vetrata: due montanti di pietra, bacchette di ferro e vetro
    for (const x of [-2.55, 2.55]) A.box(trim, x - 0.28, x + 0.28, 10.2, x ? 19.4 : 20, f + 0.18, f + 0.62);
    A.box(trim, -7, 7, 13.0, 13.34, f + 0.2, f + 0.6);
    for (let x = -6; x <= 6; x += 1) if (Math.abs(Math.abs(x) - 2.55) > 0.5) A.box(iron, x - 0.03, x + 0.03, 10.2, 13 + Math.sqrt(Math.max(0, 49 - x * x)), f + 0.37, f + 0.43);
    for (const y of [11.6, 14.8, 16.3, 17.8]) { const q = y > 13 ? Math.sqrt(49 - (y - 13) ** 2) : 7; A.box(iron, -q, q, y - 0.03, y + 0.03, f + 0.37, f + 0.43); }
    const pane = new THREE.Shape();
    pane.moveTo(-7, 10.2); pane.lineTo(7, 10.2); pane.lineTo(7, 13); pane.absarc(0, 13, 7, 0, Math.PI, false); pane.closePath();
    A.P(glass, new THREE.ShapeGeometry(pane, 24), 0, 0, f + 0.4);
  }
  for (const e of [-1, 1]) {
    S.box(L, stone, e * 14, e * 12.8, 12.5, 22, 0.2, 15.6);
    S.solid(e * 12, e * 14, Y0, 8, -1, 0.2);
    S.box(L, stone, e * 12, e * 14, Y0, 13, 0.18, 0.3);
  }
  C.band(trim, -14, 14, -1, 16.4, 20.96, [[0.14, 0.16], [0.3, 0.2], [0.55, 0.26], [0.62, 0.16]]);
  for (const x of [-11.25, -3.75, 3.75, 11.25]) for (const z of [-0.4, 16]) S.solid(x - 0.75, x + 0.75, Y0, 4.5, z - 0.6, z + 0.4);
  S.cam(-14, 14, 7.6, 22, -1, 0.2);
  S.cam(-14, 14, 7.6, 22, 15.6, 16.4);
  // Tetto di rame, attico con l'orologio tra due volute e timpano
  hip(S, copper, -13.4, 13.4, 1, 15.8, 21.7, 3.1);
  C.box(stone, -5.6, 5.6, 21.7, 26.9, -0.9, 1.1);
  C.band(trim, -5.6, 5.6, -0.9, 1.1, 21.7, [[0.2, 0.3], [0.1, 0.16]]);
  C.band(trim, -5.6, 5.6, -0.9, 1.1, 26.7, [[0.1, 0.14], [0.26, 0.18], [0.36, 0.12]]);
  C.pediment(trim, 0, 27.24, 11.6, 1.5, -0.7, 0.3);
  for (const e of [-1, 1]) {
    C.pilaster(trim, e * 4.9, 22.2, 26.7, -0.9, { w: 0.8, d: 0.14 });
    const v = new THREE.Shape();
    v.moveTo(0, 0); v.lineTo(3.4, 0); v.bezierCurveTo(3.6, 1.2, 2.3, 1.1, 1.7, 1.5); v.bezierCurveTo(0.8, 2.1, 1, 3.4, 0, 3.9); v.closePath();
    const g = new THREE.ExtrudeGeometry(v, { depth: 0.7, bevelEnabled: false, curveSegments: 10 });
    if (e < 0) g.rotateY(Math.PI);
    C.P(trim, g, e * 5.6, 21.75, e > 0 ? -0.35 : 0.35);
    for (const [r, x, y] of [[0.42, 3, 0.45], [0.3, 0.42, 3.5]]) C.P(trim, new THREE.CylinderGeometry(r, r, 0.84, 20), e * (5.6 + x), 21.75 + y, 0, H);
    urn(C, trim, e * 12.6, 21.74, -0.2);
  }
  clock(S, station, C, trim, iron, 24.76, -0.92);
  S.sign((g, w, h) => {
    g.fillStyle = '#13233f'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#c9a45a'; g.lineWidth = h * 0.045; g.strokeRect(h * 0.09, h * 0.09, w - h * 0.18, h * 0.82);
    fitText(g, station.name.toUpperCase(), w / 2, h * 0.54, w * 0.9, h * 0.62, { align: 'center', color: '#f1e2bd', weight: 600 });
  }, 21, 1.2, 0, 9.04, -1.06, Math.PI, { px: 62 });

  /* ---------- Salone: pareti, volta, lampadari, manifesti ---------- */
  for (const e of [-1, 1]) {
    const W = I.at(e * 12, 0, 8, e * H), nich = [-3.9, 3.9].map((cx) => ({ cx, y: 0.9, w: 4.2, h: 5.6, kind: 'round' })); // la parete guarda verso il centro
    W.wall(plaster, -7.6, 7.6, Y0, 11.6, 0, 0.3, nich, 14);
    W.box(marble, -7.6, 7.6, Y0, 0.9, -0.09, 0);
    W.box(pale, -7.6, 7.6, 0.9, 1.0, -0.13, 0);
    for (const x of [-7.1, 0, 7.1]) W.pilaster(pale, x, Y0, 7.7, 0, { w: 0.85, d: 0.22, cap: gilt });
    W.band(inTrim, -7.6, 7.6, 0, 0.2, 7.7, [[0.24, 0.2], [0.16, 0.5], [0.3, 0.14], [0.42, 0.14]]);
    W.band(gilt, -7.6, 7.6, 0, 0.2, 11.2, [[0.1, 0.12], [0.24, 0.16], [0.34, 0.1]]);
    for (const o of nich) { W.surround(inTrim, o.cx, o.y, o.w, o.h, 'round', 0.24, 0, 0.09); W.box(plaster, o.cx - 2.2, o.cx + 2.2, 0.9, 6.7, 0.28, 0.34); }
  }
  I.barrel(vault, gilt, 0, 11.5, 24, 8.7, 0.2, 15.6, { seg: 30, coffers: [12, 2.2] });
  const globe = S.glow(new THREE.MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffd49a, roughness: 0.4 }), 0.5, 1.5), brass = K.brass || BM.paint(0xb8923f, { rough: 0.3, metal: 0.85 });
  for (const z of [4.6, 11.4]) {
    const y = 9.6;
    S.cyl(IN, brass, 0.03, 0.03, 10, 0, y + 5.4, z, { seg: 8 });
    for (const [r, dy, n] of [[1.75, 0, 14], [0.95, 0.75, 8]]) {
      S.add(IN, brass, new THREE.TorusGeometry(r, 0.055, 8, 40), 0, y + dy, z, H);
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; S.add(IN, globe, new THREE.SphereGeometry(0.15, 12, 9), Math.cos(a) * r, y + dy + 0.2, z + Math.sin(a) * r); S.cyl(IN, brass, 0.075, 0.03, 0.12, Math.cos(a) * r, y + dy + 0.04, z + Math.sin(a) * r, { seg: 10 }); }
      for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; S.add(IN, brass, new THREE.CylinderGeometry(0.018, 0.018, Math.hypot(r, 1.6 - dy), 6), (Math.cos(a) * r) / 2, y + dy + (1.6 - dy) / 2, z + (Math.sin(a) * r) / 2, Math.sin(a) * -Math.atan2(r, 1.6 - dy), 0, Math.cos(a) * Math.atan2(r, 1.6 - dy)); }
    }
    S.add(IN, brass, new THREE.SphereGeometry(0.26, 18, 12), 0, y + 1.6, z);
    S.lamp(0, 7.2, z, -2, 9);
  }
  const names = [...new Set(station.daySlots(0, 'dep').map((d) => d.city))].slice(0, 4);
  [[-12, 4.1], [-12, 11.9], [12, 4.1], [12, 11.9]].forEach(([x, z], i) => {
    const e = Math.sign(x);
    S.box(IN, iron, x + e * 0.16, x + e * 0.29, 1.35, 5.35, z - 1.42, z + 1.42);
    S.sign((g, w, h) => poster(g, w, h, names[i % names.length], i), 2.66, 3.82, x + e * 0.15, 3.35, z, -e * H, { px: 105 });
    Street.bench(S, IN, K, e * 11.25, Y0, z, -e * H, { prefix: 'sg', place: 'station', back: false });
  });
  for (const [z, ry, items] of [[15, Math.PI, [{ icon: 'train', text: 'Binari', arrow: 'up' }, { icon: 'ticket', text: 'Biglietteria', arrow: 'right' }]], [1.2, 0, [{ icon: 'exit', text: 'Uscita', arrow: 'up' }, { icon: 'taxi', text: 'Taxi' }]]]) {
    S.box(IN, M.black, -2.7, 2.7, 6.0, 6.7, z - 0.06, z + 0.06);
    S.sign(wayfinding(items, { bg: '#7a1f2b', ic: '#ffffff' }), 5.2, 0.62, 0, 6.35, z + (ry ? -0.066 : 0.066), ry, { px: 105 });
    for (const x of [-2.4, 2.4]) S.cyl(IN, iron, 0.012, 0.012, 6, x, 9.7, z, { seg: 6 });
  }

  /* ---------- Ali: bugnato al piano terra, finestre ad arco vere, primo piano con timpani ---------- */
  const curtain = new THREE.MeshStandardMaterial({ map: curtainTex(false), emissiveMap: curtainTex(true), emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.9 });
  world.windowMaterials.push(curtain);
  for (const e of [-1, 1]) {
    const x0 = e > 0 ? 12 : -36, x1 = x0 + 24, cs = [4, 12, 20].map((q) => x0 + q);
    S.solid(x0, x1, Y0, 13, 0, 16);
    S.cam(x0, x1, Y0, 13.6, 0, 16);
    for (const [A, m, back] of [[C, 1, false], [C.at(0, 0, 16, Math.PI), -1, true]]) {
      const [a, b] = m > 0 ? [x0, x1] : [-x1, -x0], c = cs.map((q) => q * m);
      const low = back ? [] : c.map((cx) => ({ cx, y: 0.85, w: 3.3, h: 4.25, kind: 'round' })), up = c.map((cx) => ({ cx, y: 7.1, w: 2, h: 3.3, kind: 'flat' }));
      A.wall(rust, a, b, Y0, 5.9, 0, 0.45, low, 14);
      A.wall(stone, a, b, 5.9, 12.5, 0, 0.45, up);
      A.band(trim, a, b, 0, 0.45, 5.75, [[0.1, 0.14], [0.2, 0.14], [0.08, 0.1]]);
      A.box(trim, a - 0.02, b + 0.02, Y0, 0.62, -0.12, 0);
      for (const o of low) { A.surround(trim, o.cx, o.y, o.w, o.h, 'round', 0.3, 0, 0.12, 0.02); A.box(trim, o.cx - 0.24, o.cx + 0.24, 5.0, 5.62, -0.2, 0); A.sill(trim, o.cx, o.y, o.w, 0); }
      for (const o of up) {
        A.surround(trim, o.cx, o.y, o.w, o.h, 'flat', 0.2, 0, 0.12, 0.02);
        A.sill(trim, o.cx, o.y, o.w, 0);
        A.pediment(trim, o.cx, o.y + o.h + 0.42, 2.9, 0.72, 0, 0.26, o.cx * m === cs[1]);
        A.box(iron, o.cx - 0.03, o.cx + 0.03, o.y, o.y + o.h, 0.2, 0.26);
        for (const y of [8.2, 9.3]) A.box(iron, o.cx - 1, o.cx + 1, y - 0.025, y + 0.025, 0.2, 0.26);
        for (const [p, q] of [[-1, -0.94], [0.94, 1]]) A.box(iron, o.cx + p, o.cx + q, o.y, o.y + o.h, 0.18, 0.28);
        A.P(glass, new THREE.PlaneGeometry(2, 3.3), o.cx, o.y + 1.65, 0.23);
        const cg = new THREE.PlaneGeometry(2, 3.3); cg.rotateY(Math.PI);
        A.P(curtain, cg, o.cx, o.y + 1.65, 0.42, 0, 0, 0, { uv: 'keep' });
      }
      for (const x of [a + 0.45, a + 8, a + 16, b - 0.45]) A.pilaster(trim, x, 6.13, 12.4, 0, { w: 0.62, d: 0.13 });
      A.dentils(trim, a + 0.1, b - 0.1, 12.42, -0.06, { s: 0.16, gap: 0.18, h: 0.2, d: 0.16 });
      if (back) for (const x of c) { A.surround(trim, x, 0.9, 3, 3.9, 'round', 0.22, 0, 0.1); A.box(pale, x - 1.5, x + 1.5, 0.95, 4.7, -0.02, 0.02); }
    }
    // Testata e cornicione, tetto e balaustra
    const E = C.at(e * 36, 0, 8, -e * H);
    E.wall(rust, -8, 8, Y0, 5.9, 0, 0.4);
    E.wall(stone, -8, 8, 5.9, 12.5, 0, 0.4, [-4, 4].map((cx) => ({ cx, y: 7.1, w: 2, h: 3.3, kind: 'flat' })));
    for (const cx of [-4, 4]) { E.surround(trim, cx, 7.1, 2, 3.3, 'flat', 0.2, 0, 0.12); E.sill(trim, cx, 7.1, 2, 0); E.box(M.black, cx - 1, cx + 1, 7.1, 10.4, 0.2, 0.3); E.P(glass, new THREE.PlaneGeometry(2, 3.3), cx, 8.75, 0.18); }
    E.band(trim, -8, 8, 0, 0.4, 5.75, [[0.1, 0.14], [0.2, 0.14], [0.08, 0.1]]);
    for (const x of [-7.5, 0, 7.5]) E.pilaster(trim, x, 6.13, 12.4, 0, { w: 0.7, d: 0.13 });
    C.band(trim, x0, x1, 0, 16, 12.5, [[0.1, 0.14], [0.26, 0.18], [0.5, 0.22], [0.58, 0.14]]);
    C.balustrade(trim, x0 + (e < 0 ? 0.2 : 2.2), x1 - (e < 0 ? 2.2 : 0.2), 13.16, 0, { h: 1, post: 4 });
    hip(S, copper, x0 + 0.6, x1 - 0.6, 1.2, 15.6, 13.16, 2.3);
    lounge(S, M, K, glass, iron, x0, x1, cs, e > 0);
  }
}

/** Interni dietro le finestre ad arco: a ovest la sala d'attesa, a est il buffet (vetro vero, luce calda la sera). */
function lounge(S, M, K, glass, iron, x0, x1, cs, waiting) {
  const L = waiting ? 'attesa' : 'buffet', z1 = 5.4;
  S.zone(L, { x0, x1, z0: -14, z1, reach: 42 });
  const wall = S.lit(BM.plaster(waiting ? 0xe9dcc0 : 0xe3cfae, { key: `st${L}`, rough: 0.9 }), 0.36), wood = S.lit(BM.panelWood(0x7a4d2c, { key: `stw${L}` }), 0.16), floor = S.lit(BM.terrazzo(0xcfc4b0, `stf${L}`), 0.14);
  S.box(L, floor, x0 + 0.3, x1 - 0.3, Y0, 0.02, 0.45, z1);
  S.box(L, wall, x0 + 0.3, x1 - 0.3, 0, 5.6, z1, z1 + 0.1);
  S.box(L, wall, x0 + 0.3, x1 - 0.3, 5.5, 5.62, 0.45, z1);
  for (const x of [x0 + 0.3, x1 - 0.4]) S.box(L, wall, x, x + 0.1, 0, 5.6, 0.45, z1);
  S.box(L, wood, x0 + 0.42, x1 - 0.42, 0.02, 1.7, z1 - 0.07, z1);
  S.box(L, wood, x0 + 0.42, x1 - 0.42, 1.7, 1.78, z1 - 0.13, z1);
  for (const cx of cs) {
    // Serramento: telaio, bacchette e vetro
    S.box('shell', iron, cx - 1.65, cx + 1.65, 0.85, 0.93, 0.16, 0.3);
    S.box('shell', iron, cx - 1.65, cx + 1.65, 3.38, 3.46, 0.18, 0.28);
    for (const x of [-1.62, -0.55, 0.55, 1.62]) S.box('shell', iron, cx + x - 0.03, cx + x + 0.03, 0.85, 3.45 + Math.sqrt(Math.max(0, 1.65 * 1.65 - x * x)), 0.18, 0.28);
    const s = new THREE.Shape();
    s.moveTo(cx - 1.65, 0.85); s.lineTo(cx + 1.65, 0.85); s.lineTo(cx + 1.65, 3.45); s.absarc(cx, 3.45, 1.65, 0, Math.PI, false); s.closePath();
    S.add('shell', glass, new THREE.ShapeGeometry(s, 14), 0, 0, 0.23);
    for (const z of [1.9, 4]) { S.cyl(L, M.black, 0.012, 0.012, 1.4, cx, 4.8, z, { seg: 6 }); S.cyl(L, M.black, 0.1, 0.27, 0.2, cx, 4.05, z, { seg: 18 }); S.cyl(L, K.lamp, 0.22, 0.22, 0.02, cx, 3.95, z, { seg: 18 }); }
  }
  const crowd = S.crowd(L), rn = S.rnd;
  if (waiting) {
    for (const cx of cs) for (const [z, f] of [[2.1, Math.PI], [2.75, 0]]) {
      S.soft(L, M.leather, 3.2, 0.12, 0.5, cx, 0.45, z, 0.04);
      S.soft(L, M.leather, 3.2, 0.5, 0.1, cx, 0.75, z + (f ? 0.27 : -0.27), 0.04);
      for (const e of [-1.3, 1.3]) S.box(L, M.steel, cx + e - 0.03, cx + e + 0.03, 0.02, 0.4, z - 0.2, z + 0.2);
      for (const e of [-1, 0, 1]) if (rn() < 0.55) crowd.sit(cx + e, S.base + 0.5, z, f, {});
    }
    for (const x of [x0 + 1, x0 + 8, x0 + 16, x1 - 1]) S.plant(L, x, 1.4, 0.02, { pot: M.pot, trunk: M.trunk, h: 2.2, r: 0.34, solid: false });
    S.sign((g, w, h) => { g.fillStyle = '#3a2416'; g.fillRect(0, 0, w, h); fitText(g, tr("Sala d'attesa"), w / 2, h * 0.54, w * 0.9, h * 0.6, { align: 'center', color: '#f0dfb8', weight: 600 }); }, 4.6, 0.7, cs[1], 2.5, z1 - 0.02, Math.PI, { px: 80 });
  } else {
    S.soft(L, wood, 15, 1.06, 0.6, cs[1], 0.55, 3.7, 0.03);
    S.soft(L, M.top, 15.3, 0.05, 0.76, cs[1], 1.1, 3.66, 0.02);
    for (let i = 0; i < 9; i++) { const x = cs[1] - 6.4 + i * 1.6; S.cyl(L, M.steel, 0.03, 0.03, 0.7, x, 0.37, 2.95, { seg: 10 }); S.cyl(L, M.leather, 0.19, 0.19, 0.08, x, 0.76, 2.95, { seg: 18 }); }
    const bottle = [0x2f5a35, 0x7a2f1c, 0xc9a95a, 0x3b4c66].map((c) => BM.paint(c, { rough: 0.15 }));
    for (const y of [1.95, 2.5]) {
      S.box(L, wood, cs[1] - 6.6, cs[1] + 6.6, y - 0.04, y, z1 - 0.38, z1 - 0.1);
      for (let x = cs[1] - 6.4; x < cs[1] + 6.4; x += 0.23) if (Math.abs(x - cs[1]) > 2.4) { const h = 0.24 + rn() * 0.08; S.cyl(L, bottle[Math.floor(rn() * 4)], 0.036, 0.04, h, x, y + h / 2, z1 - 0.24, { seg: 8 }); S.cyl(L, M.black, 0.013, 0.016, 0.07, x, y + h + 0.03, z1 - 0.24, { seg: 6 }); }
    }
    S.soft(L, M.steel, 1.5, 0.52, 0.5, cs[1] + 3.6, 1.38, 3.8, 0.05);
    S.sign((g, w, h) => { g.fillStyle = '#3a2416'; g.fillRect(0, 0, w, h); fitText(g, tr('Buffet della stazione'), w / 2, h * 0.54, w * 0.9, h * 0.6, { align: 'center', color: '#f0dfb8', weight: 600 }); }, 4.6, 0.7, cs[1], 2.35, z1 - 0.02, Math.PI, { px: 80 });
    crowd.stand(cs[1] - 2, S.base + 0.02, 4.6, Math.PI, { look: { shirt: 0xf4f4f2, pants: 0x1c1c20 } });
    for (const x of [-4.8, -0.2, 3]) if (rn() < 0.8) crowd.stand(cs[1] + x + 0.6, S.base + 0.02, 2.6, 0.2 - rn() * 0.4, {});
  }
}

/** Tetto a padiglione basso (rettangolo x0..x1, z0..z1, gronda in y, colmo a y + h). */
function hip(S, mat, x0, x1, z0, z1, y, h) {
  const w = x1 - x0, d = z1 - z0, r = Math.min(w, d) / 2, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, a = w > d ? w / 2 - r * 0.9 : 0.4, b = w > d ? 0.4 : d / 2 - r * 0.9;
  const v = [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [cx - a, y + h, cz - b], [cx + a, y + h, cz - b], [cx + a, y + h, cz + b], [cx - a, y + h, cz + b]];
  const pos = [], quad = (i, j, k, l) => { for (const q of [i, k, j, i, l, k]) pos.push(...v[q]); };
  quad(0, 1, 5, 4); quad(1, 2, 6, 5); quad(2, 3, 7, 6); quad(3, 0, 4, 7); quad(4, 5, 6, 7);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
  g.computeVertexNormals();
  S.add('shell', mat, g);
}

/** Vaso ornamentale sugli angoli della cornice. */
function urn(C, mat, x, y, z) {
  C.box(mat, x - 0.42, x + 0.42, y, y + 0.7, z - 0.42, z + 0.42);
  const pts = [[0, 0], [0.26, 0], [0.26, 0.08], [0.12, 0.16], [0.12, 0.26], [0.36, 0.55], [0.42, 0.9], [0.36, 1.08], [0.44, 1.14], [0.42, 1.2], [0.2, 1.3], [0.1, 1.5], [0, 1.56]].map(([a, b]) => new THREE.Vector2(a, b));
  C.P(mat, new THREE.LatheGeometry(pts, 20), x, y + 0.7, z);
}

/** Orologio dell'attico: mostra in rilievo, quadrante illuminato e lancette mosse da Station.update. */
function clock(S, station, C, trim, iron, y, z) {
  C.P(trim, new THREE.TorusGeometry(1.92, 0.2, 12, 48), 0, y, z);
  const tex = canvasTexture('stationDial', 512, (g, w) => {
    const c = w / 2;
    g.fillStyle = '#f7f1e2'; g.fillRect(0, 0, w, w);
    g.fillStyle = g.strokeStyle = '#17181b';
    for (let i = 0; i < 60; i++) { const a = (i / 60) * Math.PI * 2, big = i % 5 === 0; g.lineWidth = big ? 9 : 3; g.beginPath(); g.moveTo(c + Math.sin(a) * 240, c - Math.cos(a) * 240); g.lineTo(c + Math.sin(a) * (big ? 212 : 226), c - Math.cos(a) * (big ? 212 : 226)); g.stroke(); }
    g.font = '600 62px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((t, i) => { const a = (i / 12) * Math.PI * 2; g.save(); g.translate(c + Math.sin(a) * 172, c - Math.cos(a) * 172); g.rotate(a); g.fillText(t, 0, 4); g.restore(); });
  }, { srgb: true });
  const face = new THREE.Mesh(new THREE.CircleGeometry(1.86, 48), S.glow(new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffecc8, roughness: 0.4 }), 0.08, 0.7));
  const grp = new THREE.Group();
  grp.position.set(0, S.base + y, z - 0.05);
  grp.rotation.y = Math.PI;
  grp.add(face);
  const hand = (len, w, dz) => { const g = softBox(w, len, 0.04, 0.015, 1); g.translate(0, len / 2 - 0.24, dz); const m = new THREE.Mesh(g, iron); grp.add(m); return m; };
  station.hourHand = hand(1.25, 0.15, 0.05);
  station.minHand = hand(1.85, 0.09, 0.09);
  S.layer('shell').group.add(grp);
}

/** Tende dietro le finestre del primo piano (glow = versione accesa, vista la sera). */
function curtainTex(glow) {
  return canvasTexture(`stCurtain${glow ? 1 : 0}`, 128, (g, w, h) => {
    g.fillStyle = glow ? '#5a3a1a' : '#1f2830'; g.fillRect(0, 0, w, h);
    for (const e of [0, 1]) for (let i = 0; i < 9; i++) { const x = e ? w - 6 - i * 5.4 : i * 5.4; g.fillStyle = glow ? (i % 2 ? '#ffce8a' : '#e9ac62') : (i % 2 ? '#c9bda4' : '#a99c82'); g.fillRect(x, 0, 6, h); }
  }, { srgb: true, w: 128, h: 208 });
}

/** Manifesto di viaggio in stile anni Trenta: cielo a fasce, sole, colline, binari e il nome di una città. */
function poster(g, w, h, city, k) {
  const pal = [['#f3c65b', '#e8803f', '#8f2f2a', '#1d2b45'], ['#bfe0df', '#5fa7ad', '#1f5f75', '#f3e6c8'], ['#f6dcae', '#d98a55', '#5a3b52', '#1d2036'], ['#dfe8c6', '#8fb573', '#2f6a4d', '#f4e7c4']][k % 4], hz = h * 0.6;
  for (let i = 0; i < 6; i++) { g.fillStyle = pal[i < 3 ? 0 : 1]; g.globalAlpha = 1 - (i % 3) * 0.16; g.fillRect(0, (hz / 6) * i, w, hz / 6 + 1); }
  g.globalAlpha = 1;
  g.fillStyle = '#fff3cf';
  g.beginPath(); g.arc(w * (0.3 + 0.13 * k), h * 0.24, w * 0.13, 0, 7); g.fill();
  for (let r = 0; r < 3; r++) {
    g.fillStyle = [pal[1], pal[2], pal[2]][r];
    g.globalAlpha = r === 1 ? 0.75 : 1;
    g.beginPath(); g.moveTo(0, h);
    for (let x = 0; x <= 20; x++) g.lineTo((w * x) / 20, hz - h * (0.17 - r * 0.075) - Math.sin(x * (0.42 + r * 0.17) + k * 2 + r) * h * 0.045);
    g.lineTo(w, h); g.closePath(); g.fill();
  }
  g.globalAlpha = 1;
  // Binari in prospettiva e locomotiva in arrivo
  g.fillStyle = pal[3];
  g.beginPath(); g.moveTo(w * 0.1, h * 0.84); g.lineTo(w * 0.47, hz - h * 0.02); g.lineTo(w * 0.53, hz - h * 0.02); g.lineTo(w * 0.9, h * 0.84); g.closePath(); g.fill();
  g.fillStyle = '#c0202a';
  g.beginPath(); g.moveTo(w * 0.36, h * 0.72); g.lineTo(w * 0.36, h * 0.52); g.quadraticCurveTo(w * 0.5, h * 0.42, w * 0.64, h * 0.52); g.lineTo(w * 0.64, h * 0.72); g.closePath(); g.fill();
  g.fillStyle = '#1b2330'; g.fillRect(w * 0.41, h * 0.515, w * 0.18, h * 0.055);
  g.fillStyle = '#fff3cf';
  for (const e of [0.42, 0.58]) { g.beginPath(); g.arc(w * e, h * 0.665, w * 0.028, 0, 7); g.fill(); }
  g.fillStyle = '#f7ecd2'; g.fillRect(0, h * 0.84, w, h * 0.16);
  fitText(g, city.toUpperCase(), w / 2, h * 0.9, w * 0.88, h * 0.085, { align: 'center', color: '#1b2330', weight: 700 });
  fitText(g, tr('In treno, ogni giorno'), w / 2, h * 0.963, w * 0.8, h * 0.032, { align: 'center', color: '#8f2f2a', weight: 500 });
  g.strokeStyle = '#f7ecd2'; g.lineWidth = w * 0.03; g.strokeRect(w * 0.015, w * 0.015, w * 0.97, h - w * 0.03);
}
