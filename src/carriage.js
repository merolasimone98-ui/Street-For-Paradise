// Interni del viaggio: carrozza del treno (2ª e 1ª classe di Alta Velocità, EuroCity, Treno Notte ed Express
// Aeroporto), cabina dell'aereo per i voli, albergo delle città lontane da casa e paesaggio che scorre fuori dai
// finestrini (campi, filari, paesi, colline, montagne, gallerie, treni incrociati, banchine delle stazioni, nuvole).
// La regia del viaggio (camera, capotreno, tempo che passa) è in journey.js.
import * as THREE from 'three';
import { Batch, canvasTex } from './railway.js';
import { makePerson, HumanAnimator, randomLook } from './characters.js';

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });
const makeCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const smooth = THREE.MathUtils.smoothstep;
const TAU = Math.PI * 2;

/** Generatore pseudo-casuale deterministico (mulberry32). */
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* =====================================================================
   Carrozza (coordinate locali dell'interno: pavimento a y = 0, marcia verso −Z)
   ===================================================================== */
export const CARRIAGE = { W: 2.9, D: 24, H: 2.35, saloon: 9.7, seatY: 0.52 };
/** La cabina dell'aereo sta accanto alla carrozza (nascosta finché non si vola). */
export const PLANE_X = 40;
/** Quote rispetto al pavimento della carrozza: piano del ferro, terreno, banchine. */
const RAIL_Y = -1.2, GROUND_Y = -1.65, PLAT_TOP = -0.65, OTHER_TRACK_X = -4.6;

const CABIN_STYLES = {
  av: { seat: [0x2b3442, 0x6a1f2a], accent: 0xc8102e, floor: 0x5a5e66, wall: 0xf0f1f3, trim: 0x9aa1a8 },
  ec: { seat: [0x1f3a66, 0x3c2a1e], accent: 0x1f5fae, floor: 0x60646b, wall: 0xe7e9eb, trim: 0x8d949b },
  nj: { seat: [0x4a2338, 0x2a2f4a], accent: 0xd4a52a, floor: 0x5b4a3e, wall: 0xebe3d3, trim: 0x8b6b3a, curtain: 0x7a2a3a },
  re: { seat: [0x2a6a4c, 0x2a3b4a], accent: 0x2a9d5c, floor: 0x6a6e74, wall: 0xf1f3f1, trim: 0x8d949b },
};

/**
 * Carrozza passeggeri: fiancate con finestrini continui, cappelliere, plafoniere, sedili vis-à-vis con tavolino
 * (2ª classe 2+2, 1ª classe 2+1 in pelle), porte a vetri con display, passeggeri seduti. Per i voli aggiunge la
 * cabina dell'aereo (nascosta). ctx.journey = { code, cls, kind, coach, seat }.
 */
export function buildCarriage(I, ctx) {
  const J = ctx.journey || { code: 'EC', cls: 2, kind: 'rail' };
  const style = { AV: 'av', EC: 'ec', NJ: 'nj', RE: 're' }[J.code] || 'ec';
  const C = CABIN_STYLES[style];
  const first = J.cls === 1;
  const { W, D, H, saloon, seatY } = CARRIAGE;
  const rng = I.rng;
  const coach = new THREE.Group();
  coach.name = 'coach';
  I.group.add(coach);
  const b = new Batch();

  const floorTex = canvasTex(makeCanvas, 256, 256, (g, w, h) => {
    g.fillStyle = '#c4c4c4';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const v = 150 + Math.floor(rng() * 95);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(rng() * w, rng() * h, 2, 2);
    }
    if (first) {
      g.strokeStyle = 'rgba(0,0,0,0.1)';
      g.lineWidth = 3;
      for (let y = -32; y < h + 32; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + 32); g.stroke(); }
    }
  }, [2, 14]);
  const fabTex = canvasTex(makeCanvas, 128, 128, (g, w, h) => {
    g.fillStyle = '#d0d0d0';
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) {
      const v = 165 + (((x * 7 + y * 13) >> 2) % 5) * 11 + Math.floor(rng() * 18);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(x, y, 3, 3);
    }
  }, [2, 2]);
  const M = {
    floor: std(C.floor, { map: floorTex, roughness: 0.92 }),
    wall: std(C.wall, { roughness: 0.5 }),
    panel: std(new THREE.Color(C.wall).multiplyScalar(0.9).getHex(), { roughness: 0.6 }),
    trim: std(C.trim, { roughness: 0.3, metalness: 0.7 }),
    accent: std(C.accent, { roughness: 0.45 }),
    dark: std(0x23262b, { roughness: 0.6 }),
    seat: first ? std(C.seat[1], { roughness: 0.42, metalness: 0.05 }) : std(C.seat[0], { map: fabTex, roughness: 0.95 }),
    cover: std(0xf1f0ea, { roughness: 0.9 }),
    table: std(first ? 0x5e4030 : 0xcfd3d7, { roughness: first ? 0.35 : 0.5 }),
    rubber: std(0x15171a, { roughness: 0.95 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xcfe0ee, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.14, ior: 1.5, depthWrite: false }),
    lamp: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff1d6, emissiveIntensity: 1.3, roughness: 0.4 }),
    curtain: std(C.curtain || 0x6a6a72, { roughness: 1 }),
  };
  const bags = [0x2b3a55, 0x7a2a2a, 0x3a3a3a, 0x8a6a3a, 0x2f5a46].map((c) => std(c, { roughness: 0.55 }));

  // Pavimento (anche dei vestiboli)
  b.box(M.floor, W, 0.04, D, 0, -0.02, 0);

  // Fiancate: zoccolo, finestrini (cornici in gomma, vetro, davanzale) separati da montanti, parte alta
  const pitch = first ? 2.6 : 2.3, groups = first ? 7 : 8;
  const gz = (i) => (i - (groups - 1) / 2) * pitch;
  const winL = first ? 2.0 : 1.75, y0 = 0.92, y1 = 1.88;
  for (const sx of [-1, 1]) {
    const x = sx * (W / 2 + 0.05);
    b.box(M.wall, 0.1, y0, saloon * 2, x, y0 / 2, 0);
    b.box(M.wall, 0.1, H - y1, saloon * 2, x, (H + y1) / 2, 0);
    let z = -saloon;
    for (let i = 0; i < groups; i++) {
      const a = gz(i) - winL / 2, e = gz(i) + winL / 2;
      if (a - z > 0.01) b.box(M.wall, 0.1, y1 - y0, a - z, x, (y0 + y1) / 2, (z + a) / 2);
      b.box(M.rubber, 0.06, 0.05, winL, x - sx * 0.03, y0 + 0.025, gz(i));
      b.box(M.rubber, 0.06, 0.05, winL, x - sx * 0.03, y1 - 0.025, gz(i));
      b.box(M.rubber, 0.06, y1 - y0, 0.05, x - sx * 0.03, (y0 + y1) / 2, a + 0.025);
      b.box(M.rubber, 0.06, y1 - y0, 0.05, x - sx * 0.03, (y0 + y1) / 2, e - 0.025);
      b.box(M.glass, 0.012, y1 - y0, winL, x + sx * 0.02, (y0 + y1) / 2, gz(i));
      b.box(M.trim, 0.16, 0.03, winL + 0.1, x - sx * 0.1, y0 - 0.015, gz(i));
      if (style === 'nj') {
        // Treno Notte: tendine raccolte ai lati del finestrino
        b.box(M.curtain, 0.04, y1 - y0 + 0.06, 0.32, x - sx * 0.09, (y0 + y1) / 2, a + 0.2);
        b.box(M.curtain, 0.04, y1 - y0 + 0.06, 0.32, x - sx * 0.09, (y0 + y1) / 2, e - 0.2);
      }
      z = e;
    }
    if (saloon - z > 0.01) b.box(M.wall, 0.1, y1 - y0, saloon - z, x, (y0 + y1) / 2, (z + saloon) / 2);
    // Fascia colorata della livrea e copertura dei convettori
    b.box(M.accent, 0.012, 0.06, saloon * 2, x - sx * 0.056, 0.82, 0);
    b.box(M.panel, 0.14, 0.22, saloon * 2 - 0.4, x - sx * 0.12, 0.13, 0);
  }

  // Soffitto con gole luminose, cappelliere a vetri e valigie
  b.box(M.wall, W, 0.05, saloon * 2, 0, H + 0.025, 0);
  for (const sx of [-1, 1]) {
    b.add(M.panel, new THREE.BoxGeometry(0.62, 0.04, saloon * 2), sx * (W / 2 - 0.26), H - 0.16, 0, 0, 0, sx * 0.55);
    b.box(M.lamp, 0.08, 0.02, saloon * 2 - 0.6, sx * 0.46, H - 0.005, 0);
    b.box(M.glass, 0.44, 0.02, saloon * 2 - 0.4, sx * (W / 2 - 0.27), 1.98, 0);
    b.box(M.trim, 0.03, 0.05, saloon * 2 - 0.4, sx * (W / 2 - 0.5), 2.0, 0);
    for (let z = -saloon + 0.6; z < saloon; z += 2.4) b.box(M.trim, 0.42, 0.03, 0.03, sx * (W / 2 - 0.27), 1.995, z);
    for (let i = 0; i < 10; i++) {
      if (rng() < 0.35) continue;
      const z = -saloon + 1 + rng() * (saloon * 2 - 2);
      const bh = 0.2 + rng() * 0.12;
      b.box(bags[Math.floor(rng() * bags.length)], 0.36, bh, 0.48 + rng() * 0.25, sx * (W / 2 - 0.3), 1.99 + bh / 2, z, (rng() - 0.5) * 0.2);
    }
  }

  // Sedili: cuscino, basamento, schienale inclinato, poggiatesta con coprischienale bianco
  const seatXs = first ? [-0.98, 0.5, 1.12] : [-1.12, -0.6, 0.6, 1.12];
  const sw = first ? 0.56 : 0.5;
  const rowOff = first ? 0.74 : 0.68;
  const aisleX = first ? -0.24 : 0;
  const seats = [];
  const addSeat = (x, z, f) => {
    b.box(M.seat, sw, 0.13, 0.5, x, 0.455, z + f * 0.02);
    b.box(M.dark, sw - 0.08, 0.38, 0.36, x, 0.19, z - f * 0.03);
    b.add(M.seat, new THREE.BoxGeometry(sw, 0.74, 0.13), x, 0.88, z - f * 0.27, -f * 0.12, 0, 0);
    b.add(M.seat, new THREE.BoxGeometry(sw - 0.1, 0.24, 0.14), x, 1.34, z - f * 0.33, -f * 0.12, 0, 0);
    b.add(M.cover, new THREE.BoxGeometry(sw - 0.14, 0.2, 0.012), x, 1.33, z - f * 0.255, -f * 0.12, 0, 0);
    // Bracciolo sul lato del corridoio
    const ax = x + (x > aisleX ? -1 : 1) * (sw / 2 - 0.03);
    if (Math.abs(x - aisleX) < 0.9) b.box(M.dark, 0.06, 0.06, 0.42, ax, 0.66, z - f * 0.04);
    seats.push({ x, z, f });
  };
  for (let i = 0; i < groups; i++) {
    const z = gz(i);
    for (const f of [1, -1]) for (const x of seatXs) addSeat(x, z - f * rowOff, f);
    if (first) {
      b.box(M.table, 0.62, 0.04, 0.66, -0.98, 0.74, z);
      b.box(M.trim, 0.06, 0.72, 0.06, -1.2, 0.37, z);
      b.box(M.table, 1.18, 0.04, 0.66, 0.81, 0.74, z);
      b.box(M.trim, 0.06, 0.72, 0.06, 1.3, 0.37, z);
      // Lampade da tavolo (solo emissione: nessuna luce in più)
      b.cyl(M.trim, 0.012, 0.012, 0.26, 6, -1.26, 0.89, z + 0.24);
      b.cyl(M.lamp, 0.05, 0.08, 0.08, 12, -1.26, 1.04, z + 0.24);
    } else {
      for (const sx of [-1, 1]) {
        b.box(M.table, 0.96, 0.035, 0.6, sx * 0.86, 0.74, z);
        b.box(M.trim, 0.06, 0.72, 0.06, sx * 1.22, 0.37, z);
      }
    }
  }

  // Porte a vetri tra salone e vestiboli, vestiboli con le porte d'accesso, display sopra le porte
  const doorW = 0.95;
  const displays = [];
  for (const sz of [-1, 1]) {
    const z = sz * saloon;
    const lw = aisleX - doorW / 2 + W / 2, rw = W / 2 - (aisleX + doorW / 2);
    b.box(M.panel, lw, H, 0.08, -W / 2 + lw / 2, H / 2, z);
    b.box(M.panel, rw, H, 0.08, W / 2 - rw / 2, H / 2, z);
    b.box(M.panel, doorW, H - 2.05, 0.08, aisleX, 2.05 + (H - 2.05) / 2, z);
    b.box(M.glass, doorW - 0.06, 2.0, 0.03, aisleX, 1.0, z);
    b.box(M.trim, doorW, 0.05, 0.07, aisleX, 2.03, z);
    b.box(M.trim, 0.05, 2.05, 0.07, aisleX - doorW / 2, 1.025, z);
    b.box(M.trim, 0.05, 2.05, 0.07, aisleX + doorW / 2, 1.025, z);
    const vz = sz * (saloon + (D / 2 - saloon) / 2), vl = D / 2 - saloon;
    for (const sx of [-1, 1]) {
      b.box(M.panel, 0.1, H, vl, sx * (W / 2 + 0.05), H / 2, vz);
      b.box(M.accent, 0.04, 2.0, 1.1, sx * (W / 2 - 0.01), 1.0, vz);
      b.box(M.glass, 0.03, 0.7, 0.5, sx * (W / 2 - 0.04), 1.45, vz);
    }
    b.box(M.wall, W, 0.05, vl, 0, H + 0.025, vz);
    b.box(M.dark, W, H, 0.1, 0, H / 2, sz * D / 2);
    b.box(M.lamp, 0.5, 0.02, 0.5, 0, H - 0.01, vz);
    const canvas = makeCanvas(512, 64);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.11), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    m.position.set(aisleX, 2.2, z - sz * 0.05);
    m.rotation.y = sz < 0 ? 0 : Math.PI;
    coach.add(m);
    displays.push({ canvas, tex });
  }
  b.build(coach, false);

  // Posto del giocatore: finestrino di sinistra, quarto gruppo, rivolto nel senso di marcia (−Z)
  const playerSeat = { x: seatXs[0], z: gz(3) + rowOff, f: -1 };
  const key = (s) => `${s.x.toFixed(2)}|${s.z.toFixed(2)}`;
  const reserved = new Set([key(playerSeat), key({ x: seatXs[1], z: playerSeat.z })]);
  const free = seats.filter((s) => !reserved.has(key(s)));
  for (let i = free.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [free[i], free[j]] = [free[j], free[i]]; }
  const nPass = style === 'nj' ? 8 : first ? 9 : 13;
  for (const s of free.slice(0, nPass)) {
    const p = I.npcSit({}, s.x, s.z - s.f * 0.06, s.f > 0 ? 0 : Math.PI, seatY);
    coach.add(p);
  }

  // Luci: plafoniere (nessun corpo luminoso: le gole sono emissive) e luce diffusa
  I.ambient(0xfff6ea, 0x4a4640, 0.55);
  const lights = [-7.2, -2.4, 2.4, 7.2].map((z) => I.light(0, H - 0.2, z, 0xfff1dc, 6, { fixture: 'none', distance: 8 }));

  const plane = J.kind === 'air' ? buildPlaneCabin(I, rng) : null;
  I.carriage = {
    coach, plane, playerSeat, seatY, aisleX, displays, lamp: M.lamp, lights, first, style, saloon,
    rowZ: playerSeat.z,
  };
  return { w: W + 2, d: D, h: H + 1 };
}

/* =====================================================================
   Cabina dell'aereo (accanto alla carrozza, x = PLANE_X)
   ===================================================================== */
function buildPlaneCabin(I, rng) {
  const g = new THREE.Group();
  g.name = 'plane';
  g.visible = false;
  I.group.add(g);
  const PX = PLANE_X, R = 2.0, CY = 1.0, rows = 16, pitch = 0.82, L = rows * pitch + 2.4;
  const rowZ = (r) => (r - (rows - 1) / 2) * pitch;
  const b = new Batch();
  const M = {
    shell: std(0xeef0f2, { roughness: 0.55, side: THREE.DoubleSide }),
    carpet: std(0x3b4a66, { roughness: 1 }),
    seat: std(0x24345a, { roughness: 0.9 }),
    cover: std(0xd9dde3, { roughness: 0.9 }),
    dark: std(0x2a2d33, { roughness: 0.6 }),
    bin: std(0xf4f5f6, { roughness: 0.45 }),
    lamp: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xdfe9ff, emissiveIntensity: 1.2 }),
    wing: std(0xcfd4da, { roughness: 0.4, metalness: 0.55 }),
    engine: std(0xe6e9ec, { roughness: 0.35, metalness: 0.5 }),
    inlet: std(0x15171a, { roughness: 0.5, metalness: 0.6 }),
    accent: std(0x1f5fae, { roughness: 0.4 }),
  };
  // Fusoliera: archi di cilindro (θ misurato dal basso), con le aperture dei finestrini nella fascia centrale
  const arc = (mat, t0, t1, z0, z1, seg = 6) => {
    if (z1 - z0 < 0.005) return;
    b.add(mat, new THREE.CylinderGeometry(R, R, z1 - z0, seg, 1, true, t0, t1 - t0), PX, CY, (z0 + z1) / 2, Math.PI / 2, 0, 0);
  };
  const tF = Math.acos(CY / R), tW0 = Math.acos((CY - 0.95) / R), tW1 = Math.acos((CY - 1.55) / R);
  const z0 = -L / 2, z1 = L / 2;
  arc(M.shell, tF, tW0, z0, z1);
  arc(M.shell, tW1, TAU - tW1, z0, z1, 24);
  arc(M.shell, TAU - tW0, TAU - tF, z0, z1);
  for (const [a0, a1] of [[tW0, tW1], [TAU - tW1, TAU - tW0]]) {
    let z = z0;
    for (let r = 0; r < rows; r++) {
      const wz = rowZ(r) - 0.05;
      arc(M.shell, a0, a1, z, wz - 0.16, 3);
      z = wz + 0.16;
    }
    arc(M.shell, a0, a1, z, z1, 3);
  }
  const floorW = 2 * Math.sqrt(R * R - CY * CY);
  b.box(M.carpet, floorW, 0.04, L, PX, -0.02, 0);
  b.box(M.accent, 0.5, 0.045, L, PX, -0.015, 0);
  b.add(M.shell, new THREE.CircleGeometry(R, 32), PX, CY, z0, 0, 0, 0);
  b.add(M.shell, new THREE.CircleGeometry(R, 32), PX, CY, z1, 0, Math.PI, 0);
  b.box(M.accent, 1.0, 1.9, 0.04, PX, 0.95, z0 + 0.05);
  // Cappelliere, pannello del soffitto con le strisce luminose, luci di lettura
  for (const sx of [-1, 1]) {
    b.add(M.bin, new THREE.BoxGeometry(0.78, 0.42, L - 0.4), PX + sx * 1.28, 2.28, 0, 0, 0, sx * -0.32);
    b.box(M.lamp, 0.05, 0.02, L - 1, PX + sx * 0.86, 2.74, 0);
    for (let r = 0; r < rows; r++) b.box(M.lamp, 0.06, 0.012, 0.06, PX + sx * 1.0, 2.04, rowZ(r) - 0.2);
  }
  b.box(M.bin, 1.7, 0.03, L, PX, 2.78, 0);
  // Sedili 3+3 rivolti in avanti (−Z)
  const xs = [-1.47, -1.0, -0.53, 0.53, 1.0, 1.47];
  for (let r = 0; r < rows; r++) for (const x of xs) {
    const z = rowZ(r);
    b.box(M.seat, 0.44, 0.12, 0.46, PX + x, 0.42, z);
    b.box(M.dark, 0.4, 0.36, 0.06, PX + x, 0.2, z - 0.12);
    b.add(M.seat, new THREE.BoxGeometry(0.44, 0.78, 0.1), PX + x, 0.86, z + 0.25, 0.12, 0, 0);
    b.add(M.cover, new THREE.BoxGeometry(0.36, 0.22, 0.01), PX + x, 1.13, z + 0.19, 0.12, 0, 0);
    if (Math.abs(x) < 0.6) b.box(M.dark, 0.05, 0.05, 0.4, PX + Math.sign(x) * 0.27, 0.64, z);
  }
  // Ala destra vista dal finestrino: freccia, winglet, motore sotto l'ala
  b.add(M.wing, new THREE.BoxGeometry(6, 0.32, 4.4), PX + 4.9, -0.75, 1.0, 0, -0.18, 0.05);
  b.add(M.wing, new THREE.BoxGeometry(8.5, 0.22, 2.6), PX + 11.9, -0.5, 2.6, 0, -0.32, 0.05);
  b.add(M.wing, new THREE.BoxGeometry(0.12, 1.4, 1.1), PX + 16.1, 0.25, 4.15, 0, -0.32, -0.25);
  b.box(M.wing, 0.25, 0.9, 2.2, PX + 5.6, -1.1, 0.1);
  b.cyl(M.engine, 0.95, 0.85, 3.6, 24, PX + 5.6, -1.75, -0.6, Math.PI / 2, 0, 0);
  b.cyl(M.inlet, 0.82, 0.82, 0.05, 24, PX + 5.6, -1.75, -2.42, Math.PI / 2, 0, 0);
  b.build(g, false);
  // Passeggeri
  const seat = { x: PX + 1.47, z: rowZ(8), f: -1 };
  const free = [];
  for (let r = 0; r < rows; r++) for (const x of xs) {
    if (r === 8 && x > 0.9) continue;
    free.push({ x: PX + x, z: rowZ(r) });
  }
  for (let i = free.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [free[i], free[j]] = [free[j], free[i]]; }
  for (const s of free.slice(0, 22)) g.add(I.npcSit({}, s.x, s.z + 0.02, Math.PI, 0.48));
  // Luci della cabina: spente finché non si vola (il numero di luci non cambia)
  const lights = [-3.5, 3.5].map((z) => I.light(PX, 2.5, z, 0xe8f0ff, 0, { fixture: 'none', distance: 9 }));
  return { group: g, seat, seatY: 0.48, aisleX: PX, lights, lamp: M.lamp, rowZ, rows, front: z0 + 0.6, back: z1 - 0.6 };
}

/* =====================================================================
   Albergo (sostituisce la casa nelle città lontane da casa)
   ===================================================================== */
export function buildHotel(I) {
  const w = 14, d = 12, h = 3.6;
  const rng = I.rng;
  const marble = canvasTex(makeCanvas, 256, 256, (g, W, H) => {
    g.fillStyle = '#efe7d8';
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 14; i++) {
      g.strokeStyle = `rgba(150,130,105,${0.15 + rng() * 0.25})`;
      g.lineWidth = 1 + rng() * 2;
      g.beginPath();
      let x = rng() * W, y = rng() * H;
      g.moveTo(x, y);
      for (let k = 0; k < 6; k++) { x += (rng() - 0.3) * 60; y += (rng() - 0.5) * 60; g.lineTo(x, y); }
      g.stroke();
    }
    g.strokeStyle = 'rgba(120,100,80,0.35)';
    g.lineWidth = 2;
    g.strokeRect(0, 0, W, H);
  }, [5, 4]);
  const wallTex = canvasTex(makeCanvas, 128, 128, (g, W, H) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, W, H);
    for (let x = 0; x < W; x += 16) { g.fillStyle = 'rgba(160,130,90,0.08)'; g.fillRect(x, 0, 8, H); }
  }, [6, 1.5]);
  const wallMat = std(0xe9dfcc, { map: wallTex, roughness: 0.9 });
  I.room({ w, d, h, floorMat: std(0xffffff, { map: marble, roughness: 0.22, metalness: 0.05 }), wallMat, trim: 0x6b4a2e });
  I.ambient(0xfff1dc, 0x5a4a3a, 0.45);
  I.light(-3.5, h - 0.6, -2.2, 0xffe2b8, 16, { fixture: 'pendant', shadow: true });
  I.light(-3.2, h - 0.6, 3.0, 0xffe2b8, 12, { fixture: 'pendant' });
  I.light(4.3, h - 0.5, -3.8, 0xffd9a8, 9, { fixture: 'bulb' });
  const wood = std(0x5a3b26, { roughness: 0.45 });
  const brass = std(0xc9a646, { metalness: 0.9, roughness: 0.25 });
  // Reception: bancone in legno con piano di marmo, casellario delle chiavi, campanello
  const rz = -d / 2 + 2.2;
  I.box(3.2, 1.1, 0.7, wood, -3.5, 0.55, rz, { solid: true, shadow: true });
  I.box(3.3, 0.05, 0.8, std(0xf1ece2, { roughness: 0.2 }), -3.5, 1.12, rz);
  I.box(3.3, 0.06, 0.06, brass, -3.5, 0.95, rz + 0.36);
  I.mesh(new THREE.SphereGeometry(0.05, 12, 8, 0, TAU, 0, Math.PI / 2), brass, -2.3, 1.15, rz + 0.1);
  I.box(2.6, 1.4, 0.3, wood, -3.5, 1.9, -d / 2 + 0.2, { solid: true });
  for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) {
    I.box(0.36, 0.36, 0.04, std(0x3a2618, { roughness: 0.6 }), -4.6 + c * 0.44, 1.5 + r * 0.42, -d / 2 + 0.36);
    if (rng() < 0.6) I.box(0.03, 0.12, 0.02, brass, -4.6 + c * 0.44, 1.46 + r * 0.42, -d / 2 + 0.39);
  }
  I.sign('RECEPTION', '#f0d58a', 2.2, 0.42, -3.5, 2.95, -d / 2 + 0.06, 0, 'rgba(40,26,16,0.96)');
  I.npc({ shirt: 0x1d2a44, pants: 0x1a1d24 }, -3.5, -d / 2 + 1.35, 0);
  I.interact(-3.5, rz + 1.1, 'parlare con la reception (camera per la notte)', 'hoteldesk', {}, 1.6);
  // Salottino: divani, tavolino, tappeto, piante
  const rug = I.mesh(new THREE.PlaneGeometry(4.2, 3.2), std(0x7a2a2a, { roughness: 1 }), -3.3, 0.015, 2.8);
  rug.rotation.x = -Math.PI / 2;
  I.sofa(-5.1, 2.8, Math.PI / 2, 0x6b2a2a, 2.4);
  I.sofa(-1.5, 2.8, -Math.PI / 2, 0x6b2a2a, 2.4);
  I.table(-3.3, 2.8, 0.8, 1.3, 0x3a2a1e, 0.42);
  I.plant(-6.4, -1.0, 1.1);
  I.plant(-6.4, 5.2, 1.0);
  I.plant(2.3, 5.3, 1.0);
  // Ascensori
  for (const x of [5.0, 6.3]) {
    I.box(1.05, 2.3, 0.06, std(0xb8bec4, { metalness: 0.85, roughness: 0.25 }), x, 1.15, d / 2 - 0.05);
    I.box(0.02, 2.3, 0.07, std(0x2a2d33), x, 1.15, d / 2 - 0.06);
  }
  I.box(0.12, 0.22, 0.03, brass, 5.65, 1.2, d / 2 - 0.05);
  I.sign('ASCENSORI', '#ffffff', 1.4, 0.26, 5.65, 2.6, d / 2 - 0.04, Math.PI, 'rgba(40,26,16,0.92)');
  // Camera 214: pareti divisorie con porta, letto matrimoniale, comodini, armadio, televisore, finestra
  const part = std(0xe3d6bf, { roughness: 0.9 });
  I.box(0.12, h, 4.5, part, 1.5, h / 2, -3.75, { wall: true });
  I.box(1.1, h, 0.12, part, 2.05, h / 2, -1.5, { wall: true });
  I.box(3.4, h, 0.12, part, 5.3, h / 2, -1.5, { wall: true });
  I.box(1.0, h - 2.3, 0.12, part, 3.1, 2.3 + (h - 2.3) / 2, -1.5);
  I.sign('214', '#f0d58a', 0.4, 0.2, 3.1, 2.45, -1.43, 0, 'rgba(40,26,16,0.96)');
  const bx = 5.2, bz = -4.6;
  I.box(1.8, 0.4, 2.1, wood, bx, 0.2, bz, { solid: true });
  I.box(1.74, 0.22, 2.02, std(0xf6f2ea, { roughness: 1 }), bx, 0.51, bz);
  I.box(1.76, 0.12, 1.25, std(0x8a2b2b, { roughness: 1 }), bx, 0.63, bz + 0.38);
  I.box(0.6, 0.12, 0.36, std(0xffffff, { roughness: 1 }), bx - 0.45, 0.68, bz - 0.78);
  I.box(0.6, 0.12, 0.36, std(0xffffff, { roughness: 1 }), bx + 0.45, 0.68, bz - 0.78);
  I.box(1.9, 1.1, 0.1, wood, bx, 0.75, -5.75);
  for (const sx of [-1, 1]) I.box(0.45, 0.5, 0.42, wood, bx + sx * 1.25, 0.25, -5.5, { solid: true });
  I.box(0.9, 2.1, 0.55, wood, 2.1, 1.05, -5.7, { solid: true });
  I.box(1.1, 0.65, 0.05, std(0x0b0c0e, { roughness: 0.2, metalness: 0.4 }), 6.9, 1.5, -3.3, { rotY: -Math.PI / 2 });
  I.window(w / 2 - 0.02, 1.7, -4.6, 1.4, 1.5, -Math.PI / 2, 0x9fb8cf);
  I.interact(4.0, -3.6, 'dormire (camera prenotata)', 'sleep', { lie: I.toWorld(bx, 0.74, bz + 0.98), facing: 0 }, 1.5);
  // Quadri
  for (const z of [-3.0, 1.0]) {
    I.box(0.04, 0.8, 1.1, std(0xc9a646, { metalness: 0.8, roughness: 0.3 }), -6.95, 1.9, z);
    I.box(0.05, 0.7, 1.0, std([0x3a5a7a, 0x7a5a3a][Math.floor(rng() * 2)], { roughness: 0.8 }), -6.94, 1.9, z);
  }
  return { w, d, h };
}

/* =====================================================================
   Paesaggio che scorre fuori dai finestrini
   ===================================================================== */
const PALETTE = {
  nightTop: new THREE.Color(0x050914), nightBottom: new THREE.Color(0x141c33),
  dawnTop: new THREE.Color(0x3a4f86), dawnBottom: new THREE.Color(0xf2a36b),
  dayTop: new THREE.Color(0x3b7bd6), dayBottom: new THREE.Color(0xcfe3f5),
};

/**
 * Strati che si ripetono senza giunture (periodo L): il gruppo di ogni strato scorre verso +Z con la velocità del
 * treno e riparte da capo ogni L metri; ogni strato contiene due copie (z e z − L), così c'è sempre paesaggio davanti.
 */
export class Landscape {
  constructor(parent, { seed = 1, fromName = '', toName = '', fog = null } = {}) {
    this.rng = mulberry(seed);
    this.seed = seed;
    this.fog = fog;
    this.offset = 0;
    this.group = new THREE.Group();
    parent.add(this.group);
    this.land = new THREE.Group();
    this.group.add(this.land);
    this.landMats = [];
    this.layers = [];
    this.people = [];
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._s = new THREE.Vector3();
    this._p = new THREE.Vector3();
    this._e = new THREE.Euler();
    this._top = new THREE.Color();
    this._bottom = new THREE.Color();
    this._dir = new THREE.Vector3();
    this.buildSky();
    this.buildLights();
    this.buildGround();
    this.buildPoles();
    this.buildTrees();
    this.buildHouses();
    this.buildHills();
    this.platforms = { depart: this.makePlatform(fromName), arrive: this.makePlatform(toName) };
    this.platforms.depart.group.visible = true;
    this.tunnel = this.makeTunnel();
    this.passer = this.makePasser();
    this.clouds = null;
    this.flight = false;
    this.darkK = 0;
  }

  landMat(color, o = {}) {
    const m = std(color, { roughness: 0.95, ...o });
    this.landMats.push(m);
    return m;
  }

  /* ---------- Cielo, stelle, luci ---------- */
  buildSky() {
    this.skyU = {
      top: { value: new THREE.Color(0x3b7bd6) }, bottom: { value: new THREE.Color(0xcfe3f5) },
      sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunColor: { value: new THREE.Color(0xfff2d8) },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.skyU,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = p.xyww;
        }`,
      fragmentShader: `
        uniform vec3 top; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 sunColor;
        varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y * 1.6 + 0.08, 0.0, 1.0);
          vec3 col = mix(bottom, top, pow(h, 0.7));
          float haze = exp(-max(vDir.y, 0.0) * 9.0);
          col = mix(col, bottom * 1.1 + vec3(0.02), haze * 0.55);
          float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
          col += sunColor * (pow(s, 600.0) * 2.5 + pow(s, 12.0) * 0.25 + pow(s, 3.0) * 0.12 * haze);
          gl_FragColor = vec4(col, 1.0);
        }`,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), mat);
    this.sky.renderOrder = -1;
    this.sky.frustumCulled = false;
    this.group.add(this.sky);
    const pts = [];
    const r = mulberry(0x57a12);
    for (let i = 0; i < 1200; i++) {
      const u = r() * 2 - 1, th = r() * TAU;
      const y = Math.abs(u) * 0.95 + 0.05, k = Math.sqrt(1 - y * y);
      pts.push(Math.cos(th) * k * 850, y * 850, Math.sin(th) * k * 850);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false });
    this.stars = new THREE.Points(geo, this.starMat);
    this.stars.frustumCulled = false;
    this.group.add(this.stars);
  }

  buildLights() {
    this.sun = new THREE.DirectionalLight(0xfff1dc, 2.0);
    this.sun.position.set(200, 300, 100);
    this.group.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xcfe6ff, 0x4a4438, 0.6);
    this.group.add(this.hemi);
  }

  /* ---------- Terreno: campi coltivati, massicciata, binario accanto ---------- */
  buildGround() {
    const rng = this.rng;
    this.groundTex = canvasTex(makeCanvas, 1024, 1024, (g, w, h) => {
      const cols = ['#5d7a3a', '#6f8a3f', '#86943f', '#a89a52', '#7b6a43', '#4f6b34', '#93a35a', '#6c5a3a', '#b5a660'];
      g.fillStyle = '#5f7a3c';
      g.fillRect(0, 0, w, h);
      let y = 0;
      while (y < h) {
        const rowH = Math.min(h - y, 40 + rng() * 110);
        let x = 0;
        while (x < w) {
          const fw = Math.min(w - x, 60 + rng() * 200);
          g.fillStyle = cols[Math.floor(rng() * cols.length)];
          g.fillRect(x, y, fw, rowH);
          g.strokeStyle = 'rgba(0,0,0,0.08)';
          g.lineWidth = 2;
          const vertical = rng() < 0.5;
          for (let k = 4; k < (vertical ? fw : rowH); k += 6) {
            g.beginPath();
            if (vertical) { g.moveTo(x + k, y); g.lineTo(x + k, y + rowH); } else { g.moveTo(x, y + k); g.lineTo(x + fw, y + k); }
            g.stroke();
          }
          g.fillStyle = 'rgba(40,60,25,0.6)';
          g.fillRect(x, y, 3, rowH);
          x += fw;
        }
        g.fillStyle = 'rgba(40,60,25,0.6)';
        g.fillRect(0, y, w, 3);
        y += rowH;
      }
      // Strade di campagna
      g.fillStyle = '#9b9182';
      g.fillRect(0, 300, w, 7);
      g.fillRect(620, 0, 6, h);
      for (let i = 0; i < 9000; i++) {
        g.fillStyle = `rgba(${rng() < 0.5 ? '0,0,0' : '255,255,255'},${0.03 + rng() * 0.05})`;
        g.fillRect(rng() * w, rng() * h, 2, 2);
      }
    }, [8, 8]);
    this.groundTile = 3600 / 8;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(3600, 3600), this.landMat(0xffffff, { map: this.groundTex }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = GROUND_Y;
    ground.receiveShadow = false;
    this.land.add(ground);
    // Massicciata dei due binari (pietrisco) e rotaie del binario accanto (parallele: non serve farle scorrere)
    this.ballastTex = canvasTex(makeCanvas, 256, 256, (g, w, h) => {
      g.fillStyle = '#8a857c';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 5200; i++) {
        const v = 90 + Math.floor(rng() * 110);
        g.fillStyle = `rgb(${v},${v - 4},${v - 10})`;
        g.fillRect(rng() * w, rng() * h, 3, 3);
      }
    }, [3, 900]);
    this.ballastTile = 3600 / 900;
    const ballast = new THREE.Mesh(new THREE.PlaneGeometry(11, 3600), this.landMat(0xffffff, { map: this.ballastTex }));
    ballast.rotation.x = -Math.PI / 2;
    ballast.position.set(-2.3, GROUND_Y + 0.12, 0);
    this.land.add(ballast);
    const rail = this.landMat(0x8e9398, { roughness: 0.35, metalness: 0.85 });
    for (const dx of [-0.72, 0.72]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 3600), rail);
      m.position.set(OTHER_TRACK_X + dx, RAIL_Y - 0.08, 0);
      this.land.add(m);
    }
    const wire = this.landMat(0x2a2c30, { roughness: 0.5, metalness: 0.6 });
    for (const y of [4.3, 5.2]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.025, 3600), wire);
      m.position.set(OTHER_TRACK_X, y, 0);
      this.land.add(m);
    }
  }

  /** Strato periodico: gruppo che scorre, con due copie del contenuto. */
  layer(L) {
    const g = new THREE.Group();
    this.land.add(g);
    const l = { g, L };
    this.layers.push(l);
    return l;
  }

  /** InstancedMesh con due copie (z e z − L) delle istanze date: { x, y, z, ry, sx, sy, sz, color }. */
  instanced(parent, geo, mat, list, L) {
    const im = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length * 2));
    const col = new THREE.Color();
    let n = 0;
    for (let k = 0; k < 2; k++) for (const it of list) {
      this._e.set(0, it.ry || 0, 0);
      this._q.setFromEuler(this._e);
      this._p.set(it.x, it.y || 0, it.z - k * L);
      this._s.set(it.sx || 1, it.sy || 1, it.sz || 1);
      this._m.compose(this._p, this._q, this._s);
      im.setMatrixAt(n, this._m);
      if (it.color != null) { col.setHex(it.color); im.setColorAt(n, col); }
      n++;
    }
    im.count = n;
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.frustumCulled = false;
    parent.add(im);
    return im;
  }

  /* ---------- Pali della linea aerea ---------- */
  buildPoles() {
    const mat = this.landMat(0x8a9096, { roughness: 0.5, metalness: 0.6 });
    const poleGeo = new THREE.BoxGeometry(0.26, 7.2, 0.26);
    poleGeo.translate(0, 3.6, 0);
    const armGeo = new THREE.BoxGeometry(3.6, 0.1, 0.1);
    const L = 880, n = 16, list = [], arms = [];
    for (let i = 0; i < n; i++) {
      const z = -L / 2 + i * (L / n);
      list.push({ x: 3.4, y: GROUND_Y, z }, { x: -7.9, y: GROUND_Y, z });
      arms.push({ x: -6.2, y: 4.6, z }, { x: 1.7, y: 4.6, z });
    }
    const l = this.layer(L);
    this.instanced(l.g, poleGeo, mat, list, L);
    this.instanced(l.g, armGeo, mat, arms, L);
  }

  /* ---------- Alberi: isolati, a gruppi e filari di pioppi ---------- */
  buildTrees() {
    const rng = this.rng, L = 1400;
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 2.6, 6);
    trunkGeo.translate(0, 1.3, 0);
    const roundGeo = new THREE.IcosahedronGeometry(2.3, 1);
    roundGeo.translate(0, 4.4, 0);
    const coneGeo = new THREE.ConeGeometry(1.6, 6.5, 7);
    coneGeo.translate(0, 5.3, 0);
    const poplarGeo = new THREE.CylinderGeometry(0.5, 1.1, 9, 7);
    poplarGeo.translate(0, 6.4, 0);
    const trunkMat = this.landMat(0x5a4632);
    const leafMat = this.landMat(0xffffff, { flatShading: true });
    const greens = [0x3f6b2e, 0x4f7a34, 0x2f5a2a, 0x5d7f3a, 0x46702f];
    const trunks = [], rounds = [], cones = [], poplars = [];
    const tree = (x, z, kind) => {
      const s = 0.7 + rng() * 0.8;
      const it = { x, y: GROUND_Y, z, ry: rng() * TAU, sx: s, sy: s * (0.85 + rng() * 0.4), sz: s };
      trunks.push(it);
      const leaf = { ...it, color: greens[Math.floor(rng() * greens.length)] };
      if (kind === 'cone') { leaf.color = 0x2c4a2a; cones.push(leaf); } else if (kind === 'poplar') { leaf.color = 0x4e7a36; poplars.push(leaf); } else rounds.push(leaf);
    };
    for (let i = 0; i < 300; i++) {
      const side = rng() < 0.5 ? -1 : 1;
      const near = rng() < 0.45;
      const ax = near ? 10 + rng() * 60 : 70 + rng() * 260;
      const x = side < 0 ? OTHER_TRACK_X - ax : ax;
      tree(x, (rng() - 0.5) * L, rng() < 0.28 ? 'cone' : 'round');
    }
    for (let r = 0; r < 7; r++) {
      const side = rng() < 0.5 ? -1 : 1;
      const x = side < 0 ? OTHER_TRACK_X - (25 + rng() * 140) : 25 + rng() * 140;
      const z0 = (rng() - 0.5) * L, n = 8 + Math.floor(rng() * 10);
      for (let k = 0; k < n; k++) tree(x + (rng() - 0.5) * 0.8, z0 + k * 7, 'poplar');
    }
    const l = this.layer(L);
    this.instanced(l.g, trunkGeo, trunkMat, trunks, L);
    this.instanced(l.g, roundGeo, leafMat, rounds, L);
    this.instanced(l.g, coneGeo, leafMat, cones, L);
    this.instanced(l.g, poplarGeo, leafMat, poplars, L);
  }

  /* ---------- Paesi e cascine (finestre accese la sera) ---------- */
  buildHouses() {
    const rng = this.rng, L = 2400;
    const wallTex = canvasTex(makeCanvas, 128, 128, (g, w, h) => {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(0,0,0,0.06)';
      g.fillRect(0, h - 10, w, 10);
      g.fillStyle = '#3a4250';
      for (const y of [22, 70]) for (let x = 14; x < w - 10; x += 34) g.fillRect(x, y, 16, 22);
    });
    const glowTex = canvasTex(makeCanvas, 128, 128, (g, w, h) => {
      g.fillStyle = '#000000';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffffff';
      for (const y of [22, 70]) for (let x = 14; x < w - 10; x += 34) if (rng() < 0.55) g.fillRect(x, y, 16, 22);
    });
    this.houseMat = this.landMat(0xffffff, { map: wallTex, emissive: 0xffc070, emissiveMap: glowTex, emissiveIntensity: 0, roughness: 0.9 });
    const roofMat = this.landMat(0xffffff, { roughness: 0.85, flatShading: true });
    const wallGeo = new THREE.BoxGeometry(1, 1, 1);
    wallGeo.translate(0, 0.5, 0);
    const roofGeo = new THREE.CylinderGeometry(0.577, 0.577, 1, 3, 1, false, Math.PI / 2);
    roofGeo.rotateZ(Math.PI / 2);
    roofGeo.translate(0, 0.2885, 0);
    const spireGeo = new THREE.ConeGeometry(0.7, 1, 4);
    spireGeo.translate(0, 0.5, 0);
    const wallCols = [0xf1e6cf, 0xe8c99a, 0xf3d9c8, 0xf6f2ea, 0xe9dca0, 0xd9c2a8];
    const roofCols = [0xa84a2e, 0xb45a3a, 0x8e3e2a, 0x6d6f73];
    const walls = [], roofs = [], spires = [];
    const house = (x, z) => {
      const w = 7 + rng() * 7, d = 6 + rng() * 5, h = 4 + rng() * 5;
      const ry = (rng() < 0.5 ? 0 : Math.PI / 2) + (rng() - 0.5) * 0.3;
      walls.push({ x, y: GROUND_Y, z, ry, sx: w, sy: h, sz: d, color: wallCols[Math.floor(rng() * wallCols.length)] });
      roofs.push({ x, y: GROUND_Y + h, z, ry, sx: w + 0.6, sy: (2 + rng() * 1.5) / 0.866, sz: d + 0.6, color: roofCols[Math.floor(rng() * roofCols.length)] });
    };
    const awayX = (side, d) => (side < 0 ? OTHER_TRACK_X - d : d);
    for (let v = 0; v < 7; v++) {
      const side = rng() < 0.5 ? -1 : 1;
      const cx = awayX(side, 60 + rng() * 150), cz = (rng() - 0.5) * L;
      const n = 5 + Math.floor(rng() * 9);
      for (let i = 0; i < n; i++) house(cx + (rng() - 0.5) * 80, cz + (rng() - 0.5) * 110);
      if (rng() < 0.7) {
        const tx = cx + (rng() - 0.5) * 30, tz = cz + (rng() - 0.5) * 30, th = 16 + rng() * 8;
        walls.push({ x: tx, y: GROUND_Y, z: tz, sx: 3.2, sy: th, sz: 3.2, color: 0xe0cfae });
        spires.push({ x: tx, y: GROUND_Y + th, z: tz, ry: Math.PI / 4, sx: 3.4, sy: 6, sz: 3.4, color: 0x8e3e2a });
      }
    }
    for (let i = 0; i < 18; i++) {
      const side = rng() < 0.5 ? -1 : 1;
      house(awayX(side, 30 + rng() * 200), (rng() - 0.5) * L);
    }
    const l = this.layer(L);
    this.instanced(l.g, wallGeo, this.houseMat, walls, L);
    this.instanced(l.g, roofGeo, roofMat, roofs, L);
    this.instanced(l.g, spireGeo, roofMat, spires, L);
  }

  /* ---------- Colline vicine e montagne lontane (nastri periodici) ---------- */
  buildHills() {
    this.ribbon({ x0: 260, x1: 640, L: 3000, hMax: 70, segX: 16, segZ: 110, seed: 11, snow: false });
    this.ribbon({ x0: 700, x1: 1700, L: 6000, hMax: 430, segX: 18, segZ: 150, seed: 29, snow: true });
  }

  ribbon({ x0, x1, L, hMax, segX, segZ, seed, snow }) {
    const r = mulberry(this.seed * 31 + seed);
    const harm = [];
    for (let k = 0; k < 6; k++) harm.push({ k: 1 + Math.floor(r() * (k * 3 + 3)), a: 1 / (k + 1), p: r() * TAU });
    const amp = harm.reduce((s, h) => s + h.a, 0);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 });
    this.landMats.push(mat);
    const l = this.layer(L);
    const grass = new THREE.Color(0x4f6e34), forest = new THREE.Color(0x35532a), rock = new THREE.Color(0x7a7468), snowC = new THREE.Color(0xeef0f2);
    const c = new THREE.Color();
    for (const side of [-1, 1]) {
      const geo = new THREE.PlaneGeometry(x1 - x0, 2 * L, segX, segZ);
      geo.rotateX(-Math.PI / 2);
      const pos = geo.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const lx = pos.getX(i) + (x0 + x1) / 2;
        const z = pos.getZ(i) - L / 2;
        const u = (lx - x0) / (x1 - x0);
        let n = 0;
        for (const h of harm) n += h.a * Math.sin((TAU * h.k * z) / L + h.p + side * 1.7);
        n = 0.5 + 0.5 * (n / amp);
        const ramp = smooth(u, 0, 0.45);
        const y = GROUND_Y + hMax * ramp * (0.3 + 0.7 * n) * (0.75 + 0.25 * Math.sin(u * 7 + z * 0.01));
        pos.setXYZ(i, side * lx + (side < 0 ? OTHER_TRACK_X : 0), y, z);
        const t = (y - GROUND_Y) / hMax;
        if (snow && t > 0.72) c.copy(rock).lerp(snowC, smooth(t, 0.72, 0.85));
        else if (t > 0.45) c.copy(forest).lerp(rock, smooth(t, 0.45, 0.72) * (snow ? 1 : 0.4));
        else c.copy(grass).lerp(forest, smooth(t, 0.1, 0.45));
        colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
      }
      if (side < 0) {
        const idx = geo.index.array;
        for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 2]; idx[i + 2] = t; }
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat);
      m.frustumCulled = false;
      l.g.add(m);
    }
  }

  /* ---------- Banchine delle stazioni (partenza e arrivo) ---------- */
  makePlatform(name) {
    const g = new THREE.Group();
    g.visible = false;
    this.group.add(g);
    const b = new Batch();
    const len = 260;
    const slab = std(0x9c9a94, { roughness: 0.9 }), edge = std(0xe8e3d6, { roughness: 0.7 }), yellow = std(0xf2c230, { roughness: 0.6 });
    const roof = std(0x5b6168, { roughness: 0.6, metalness: 0.4 }), col = std(0x3a4047, { metalness: 0.6, roughness: 0.4 });
    const wood = std(0x6b4a32, { roughness: 0.6 });
    const lampM = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff0d0, emissiveIntensity: 1.2 });
    this.platLamps = this.platLamps || [];
    this.platLamps.push(lampM);
    for (const sx of [-1, 1]) {
      b.box(slab, 7, 1.0, len, sx * 5.12, PLAT_TOP - 0.5, 0);
      b.box(edge, 0.4, 0.02, len, sx * 1.82, PLAT_TOP + 0.01, 0);
      b.box(yellow, 0.1, 0.012, len, sx * 2.25, PLAT_TOP + 0.012, 0);
      for (let z = -len / 2 + 10; z < len / 2; z += 12) b.box(col, 0.22, 3.6, 0.22, sx * 5.6, PLAT_TOP + 1.8, z);
      b.box(roof, 5.4, 0.16, len - 10, sx * 5.0, PLAT_TOP + 3.7, 0);
      b.box(lampM, 0.12, 0.04, len - 12, sx * 3.2, PLAT_TOP + 3.6, 0);
      for (let z = -len / 2 + 16; z < len / 2; z += 24) {
        b.box(wood, 0.45, 0.06, 1.8, sx * 6.3, PLAT_TOP + 0.45, z);
        b.box(wood, 0.06, 0.4, 1.8, sx * 6.52, PLAT_TOP + 0.68, z);
        b.box(col, 0.4, 0.42, 0.08, sx * 6.3, PLAT_TOP + 0.21, z - 0.8);
        b.box(col, 0.4, 0.42, 0.08, sx * 6.3, PLAT_TOP + 0.21, z + 0.8);
      }
    }
    b.build(g, false);
    const tex = canvasTex(makeCanvas, 512, 96, (ctx, w, h) => {
      ctx.fillStyle = '#123a8a';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.strokeRect(6, 6, w - 12, h - 12);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      let size = 46;
      do { ctx.font = `700 ${size}px Inter, Arial, sans-serif`; size -= 2; } while (ctx.measureText(name).width > w - 40 && size > 16);
      ctx.fillText(name, w / 2, h / 2 + 2);
    });
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    const signMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
    const signGeo = new THREE.PlaneGeometry(2.8, 0.52);
    for (const sx of [-1, 1]) for (let z = -len / 2 + 22; z < len / 2; z += 36) {
      const m = new THREE.Mesh(signGeo, signMat);
      m.position.set(sx * 3.0, PLAT_TOP + 2.7, z);
      m.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
      g.add(m);
    }
    // Viaggiatori in attesa (solo vicino alla carrozza, dove si vedono dal finestrino)
    const rng = this.rng;
    for (let i = 0; i < 9; i++) {
      const sx = i % 3 === 0 ? 1 : -1;
      const p = makePerson({ ...randomLook(rng), height: 1.6 + rng() * 0.25 });
      p.position.set(sx * (2.9 + rng() * 2.6), PLAT_TOP, (rng() - 0.5) * 40);
      p.rotation.y = sx < 0 ? Math.PI / 2 + (rng() - 0.5) * 1.2 : -Math.PI / 2 + (rng() - 0.5) * 1.2;
      g.add(p);
      this.people.push({ p, anim: new HumanAnimator(p), ph: rng() * 6, state: i % 4 === 0 ? 'phone' : 'auto' });
    }
    return { group: g, len };
  }

  /* ---------- Galleria (con la collina sopra) e treno incrociato ---------- */
  makeTunnel() {
    const g = new THREE.Group();
    g.visible = false;
    this.group.add(g);
    const len = 320, b = new Batch();
    const wall = this.landMat(0x141517, { roughness: 0.95 });
    const portal = this.landMat(0x8a857a, { roughness: 0.9 });
    const lamp = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffd9a0, emissiveIntensity: 1.6 });
    b.box(wall, 0.6, 9, len, -8.0, 2.8, 0);
    b.box(wall, 0.6, 9, len, 3.1, 2.8, 0);
    b.box(wall, 11.6, 0.6, len, -2.45, 7.0, 0);
    for (let z = -len / 2 + 10; z < len / 2; z += 20) {
      b.box(lamp, 0.1, 0.12, 0.7, 2.78, 1.2, z);
      b.box(lamp, 0.1, 0.12, 0.7, -7.68, 1.2, z);
    }
    for (const sz of [-1, 1]) {
      const z = sz * len / 2;
      b.box(portal, 3, 12, 1.2, -10.2, 4.2, z);
      b.box(portal, 3, 12, 1.2, 5.3, 4.2, z);
      b.box(portal, 18.5, 3.2, 1.2, -2.45, 8.9, z);
    }
    b.build(g, false);
    const mound = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 10, 0, TAU, 0, Math.PI / 2), this.landMat(0x4a6a32, { flatShading: true }));
    mound.scale.set(80, 34, len / 2 - 6);
    mound.position.set(-2.45, GROUND_Y, 0);
    g.add(mound);
    return { group: g, len, z: 0, active: false, inside: false };
  }

  makePasser() {
    const g = new THREE.Group();
    g.visible = false;
    this.group.add(g);
    const len = 180;
    const tex = canvasTex(makeCanvas, 512, 64, (ctx, w, h) => {
      ctx.fillStyle = '#e9ecef';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#c8102e';
      ctx.fillRect(0, 44, w, 6);
      ctx.fillStyle = '#1b2531';
      ctx.fillRect(0, 14, w, 22);
      ctx.fillStyle = '#c8ccd1';
      for (let x = 30; x < w; x += 128) ctx.fillRect(x, 8, 18, 50);
    }, [len / 24, 1]);
    const glow = canvasTex(makeCanvas, 512, 64, (ctx, w, h) => {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#fff2d0';
      ctx.fillRect(0, 16, w, 18);
    }, [len / 24, 1]);
    this.passerMat = this.landMat(0xffffff, { map: tex, emissive: 0xffe6b0, emissiveMap: glow, emissiveIntensity: 0, roughness: 0.4, metalness: 0.3 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.9, 3.0, len), this.passerMat);
    body.position.set(OTHER_TRACK_X, RAIL_Y + 2.6, 0);
    g.add(body);
    const nose = this.landMat(0xe9ecef, { roughness: 0.35, metalness: 0.3 });
    for (const sz of [-1, 1]) {
      const n = new THREE.Mesh(new THREE.ConeGeometry(1.6, 6, 4, 1), nose);
      n.rotation.x = sz * Math.PI / 2;
      n.rotation.y = Math.PI / 4;
      n.scale.set(1, 1, 0.7);
      n.position.set(OTHER_TRACK_X, RAIL_Y + 2.4, sz * (len / 2 + 3));
      g.add(n);
    }
    return { group: g, len, z: 0, active: false, whoosh: false };
  }

  startTunnel() {
    const T = this.tunnel;
    if (T.active || this.flight) return false;
    T.active = true;
    T.z = -1100;
    T.group.visible = true;
    return true;
  }

  startPasser() {
    const P = this.passer;
    if (P.active || this.flight) return false;
    P.active = true;
    P.whoosh = false;
    P.z = -1700;
    P.group.visible = true;
    return true;
  }

  /* ---------- Volo: mare di nuvole ---------- */
  setFlight(on) {
    this.flight = on;
    this.land.visible = !on;
    for (const p of Object.values(this.platforms)) p.group.visible = false;
    this.tunnel.group.visible = false;
    this.tunnel.active = false;
    this.passer.group.visible = false;
    this.passer.active = false;
    if (on && !this.clouds) this.buildClouds();
    if (this.clouds) this.clouds.root.visible = on;
  }

  buildClouds() {
    const rng = this.rng, L = 3000;
    const root = new THREE.Group();
    this.group.add(root);
    const deck = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000), this.landMat(0xdfe6ee, { roughness: 1 }));
    deck.rotation.x = -Math.PI / 2;
    deck.position.set(PLANE_X, -120, 0);
    root.add(deck);
    const l = { g: new THREE.Group(), L };
    root.add(l.g);
    const list = [];
    for (let i = 0; i < 240; i++) {
      const x = PLANE_X + (rng() < 0.5 ? -1 : 1) * (40 + rng() * 1400);
      const z = (rng() - 0.5) * L;
      const y = -95 + rng() * 35;
      for (let k = 0; k < 3; k++) {
        list.push({ x: x + (rng() - 0.5) * 60, y: y + rng() * 8, z: z + (rng() - 0.5) * 60, ry: rng() * TAU, sx: 30 + rng() * 60, sy: 9 + rng() * 14, sz: 25 + rng() * 50 });
      }
    }
    this.instanced(l.g, new THREE.IcosahedronGeometry(1, 2), this.landMat(0xffffff, { roughness: 1 }), list, L);
    this.clouds = { root, layer: l };
  }

  /* ---------- Ora del giorno (cielo, sole, nebbia, finestre accese) ---------- */
  setTime(hour, extraDark = 0) {
    const angle = ((hour - 6) / 24) * TAU;
    const elev = Math.sin(angle);
    this._dir.set(Math.cos(angle) * 0.8, elev, 0.45).normalize();
    const day = smooth(elev, -0.12, 0.25);
    const dusk = Math.max(0, 1 - Math.abs(elev) / 0.3) * (elev > -0.2 ? 1 : 0);
    const P = PALETTE;
    this._top.copy(P.nightTop).lerp(P.dayTop, day).lerp(P.dawnTop, dusk * 0.5);
    this._bottom.copy(P.nightBottom).lerp(P.dayBottom, day).lerp(P.dawnBottom, dusk * 0.7);
    this.skyU.top.value.copy(this._top);
    this.skyU.bottom.value.copy(this._bottom);
    this.skyU.sunDir.value.copy(this._dir);
    this.skyU.sunColor.value.setRGB(1, 0.85 + day * 0.1, 0.7 + day * 0.2).multiplyScalar(day > 0.02 ? 1 : 0);
    if (this.fog) {
      this.fog.color.copy(this._bottom);
      this.fog.near = this.flight ? 300 : 160;
    }
    this.starMat.opacity = THREE.MathUtils.clamp((0.45 - day) * 2.2, 0, 0.9);
    const dark = Math.max(this.darkK, extraDark);
    const sunUp = elev > -0.05;
    this.sun.position.copy(this._dir).multiplyScalar(sunUp ? 300 : -300);
    if (!sunUp) this.sun.position.y = Math.abs(this.sun.position.y) + 90;
    this.sun.intensity = (sunUp ? 0.4 + day * 2.2 : 0.22) * (1 - 0.92 * dark);
    this.sun.color.setRGB(1, 0.75 + day * 0.2, 0.55 + day * 0.35);
    if (!sunUp) this.sun.color.set(0x8fa6d8);
    this.hemi.intensity = (0.16 + day * 0.62) * (1 - 0.85 * dark);
    this.hemi.color.copy(this._top).lerp(new THREE.Color(0xffffff), 0.4);
    const night = 1 - day;
    this.houseMat.emissiveIntensity = night * 0.9;
    this.passerMat.emissiveIntensity = 0.3 + night * 1.2;
    for (const m of this.platLamps || []) m.emissiveIntensity = 0.5 + night * 1.6;
    for (const m of this.landMats) m.envMapIntensity = 0.08 + 0.45 * day;
    this.day = day;
    return { day, night };
  }

  /**
   * Avanza il paesaggio di v·dt metri. Ritorna gli eventi del fotogramma: { tunnelIn, passBy }.
   */
  update(dt, v, t) {
    this.offset += v * dt;
    const o = this.offset;
    const ev = { tunnelIn: false, passBy: false };
    this.groundTex.offset.y = (o / this.groundTile) % 1;
    this.ballastTex.offset.y = (o / this.ballastTile) % 1;
    for (const l of this.layers) l.g.position.z = o % l.L;
    if (this.clouds) this.clouds.layer.g.position.z = (o * 0.7) % this.clouds.layer.L;
    const dep = this.platforms.depart;
    if (dep.group.visible) {
      dep.group.position.z += v * dt;
      if (dep.group.position.z > dep.len / 2 + 600) dep.group.visible = false;
    }
    // Galleria: buio dentro, rombo all'imbocco
    const T = this.tunnel;
    if (T.active) {
      T.z += v * dt;
      T.group.position.z = T.z;
      const into = Math.min(-(T.z - T.len / 2), T.z + T.len / 2);
      const k = smooth(into, 0, 26);
      if (!T.inside && into > 0) { T.inside = true; ev.tunnelIn = true; }
      this.darkK = k;
      if (T.z - T.len / 2 > 400) { T.active = false; T.inside = false; T.group.visible = false; this.darkK = 0; }
    }
    // Treno incrociato sul binario accanto
    const P = this.passer;
    if (P.active) {
      P.z += (v + 48) * dt;
      P.group.position.z = P.z;
      if (!P.whoosh && P.z + P.len / 2 > -18) { P.whoosh = true; ev.passBy = true; }
      if (P.z - P.len / 2 > 500) { P.active = false; P.group.visible = false; }
    }
    // Viaggiatori sulle banchine (solo se visibili)
    for (const p of this.people) {
      if (!p.p.parent || !p.p.parent.visible) continue;
      p.anim.update(dt, { speed: 0, state: p.state, look: Math.sin(t * 0.5 + p.ph) * 0.4 });
    }
    return ev;
  }

  /** Banchina d'arrivo che scivola accanto al treno in frenata (remaining = metri alla fermata). */
  placeArrival(remaining) {
    const a = this.platforms.arrive;
    a.group.visible = remaining < a.len / 2 + 900;
    a.group.position.z = -remaining;
  }
}
