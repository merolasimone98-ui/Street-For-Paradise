// Distributori di benzina «Paradise Petroli»: due per città, appena fuori dalla circonvallazione esterna (a est e a
// ovest), con pensilina, isola con due colonnine a doppia faccia, chiosco Cassa · Market, totem dei prezzi, siepi e il
// benzinaio (distributore servito). Costruiti dopo la città senza usarne il generatore: disposizione e salvataggi non
// cambiano. FuelService (lato gioco): avvisi di riserva e «a secco», pieno pagato al benzinaio con animazione (prende la
// pistola dell'erogatore, la infila nel bocchettone, il livello sale fino al pieno, la riaggancia) e tanica d'emergenza.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { makePerson, HumanAnimator } from './characters.js';
import { Batch, canvasTex } from './railway.js';
import { GROUPS } from './playerstate.js';
import { audio } from './audio.js';
import { formatMoney } from './birthdata.js';
import { ITEMS, SERVICE_PRICES } from './items.js';
import { tr } from './i18n.js';
import { localFirstName } from './names.js';

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });
const FONT = '"Oswald", "Impact", sans-serif';
const MONO = '"Courier New", monospace';
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Volumi invisibili per la telecamera (world.collidables): cubo unitario scalato, mai disegnato
const CAM_BOX = new THREE.BoxGeometry(1, 1, 1);
const CAM_MAT = new THREE.MeshBasicMaterial({ visible: false });

function lerpAngle(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/* =====================================================================
   Geometria (coordinate locali del piazzale)
   ===================================================================== */
/**
 * Origine sul bordo esterno della circonvallazione (x = ±442), dir = verso la campagna: in coordinate locali lx va dalla
 * strada verso l'interno del piazzale e lz corre lungo la strada. Il distributore ovest è ruotato di 180°.
 */
export const FUEL_SITES = [
  { id: 'est', label: 'Est', ox: 442, oz: -290, dir: 1 },
  { id: 'ovest', label: 'Ovest', ox: -442, oz: 290, dir: -1 },
];
const LOT = { x1: 56, z0: -24, z1: 24 };
/** Isola delle pompe lungo lx; le due corsie le corrono accanto (lz = ±LANE). */
const ISLAND = { x0: 13.5, x1: 26.5, hw: 0.7, h: 0.18 };
const DISPENSERS = [17.4, 22.6];
const LANE = 3.4;
const CANOPY = { x0: 11, x1: 29, z0: -8, z1: 8, y: 5.2, t: 0.9 };
const KIOSK = { x0: 34, x1: 48, z0: 10, z1: 21, h: 4.2 };
/** Dove aspetta il benzinaio: davanti alla testata dell'isola, lato strada, tra le due corsie. */
const HOME = { lx: 11.6, lz: 0 };
/** Zona di servizio: un veicolo fermo qui può fare il pieno. */
const SERVICE = { x0: 10, x1: 30, z0: -6.9, z1: 6.9 };
const HOSE_MAX = 6.2; // lunghezza massima del tubo dell'erogatore (m)
const NOZZLE_TAIL = new THREE.Vector3(0, 0.12, 0); // attacco del tubo sulla pistola
const WALK = 1.5;

/** 1 sul piazzale dei distributori (terreno spianato, niente alberi), 0 lontano. */
export function fuelMask(x, z) {
  let m = 0;
  for (const s of FUEL_SITES) {
    const lx = (x - s.ox) * s.dir, lz = (z - s.oz) * s.dir;
    const dx = Math.max(0, -lx, lx - LOT.x1);
    const dz = Math.max(0, LOT.z0 - lz, lz - LOT.z1);
    m = Math.max(m, 1 - THREE.MathUtils.smoothstep(Math.hypot(dx, dz), 2, 24));
  }
  return m;
}

/* =====================================================================
   Texture e materiali (condivisi dai due distributori)
   ===================================================================== */
/** Marchio: sole rosso con la fiamma gialla. */
function drawLogo(g, cx, cy, r) {
  g.fillStyle = '#c62828';
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#ffd23f';
  g.beginPath();
  g.moveTo(cx, cy - r * 0.74);
  g.bezierCurveTo(cx + r * 0.58, cy - r * 0.1, cx + r * 0.44, cy + r * 0.56, cx, cy + r * 0.64);
  g.bezierCurveTo(cx - r * 0.44, cy + r * 0.56, cx - r * 0.58, cy - r * 0.1, cx, cy - r * 0.74);
  g.fill();
  g.fillStyle = '#c62828';
  g.beginPath(); g.arc(cx, cy + r * 0.24, r * 0.22, 0, Math.PI * 2); g.fill();
}

const priceText = () => SERVICE_PRICES.fuelPerLiter.toFixed(3).replace('.', ',');

function drawScreen(g, w, h, euro, liters) {
  g.fillStyle = '#0d1012';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#2a3238';
  g.lineWidth = 3;
  g.strokeRect(3, 3, w - 6, h - 6);
  g.fillStyle = '#7d8a93';
  g.font = `600 17px ${FONT}`;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText('EURO', 12, 28);
  g.fillText(tr('LITRI'), 12, 80);
  g.fillText('€/L', 12, 130);
  g.fillStyle = '#ffb21a';
  g.textAlign = 'right';
  g.font = `700 38px ${MONO}`;
  g.fillText(euro.toFixed(2).replace('.', ','), w - 12, 30);
  g.fillText(liters.toFixed(2).replace('.', ','), w - 12, 82);
  g.font = `700 26px ${MONO}`;
  g.fillText(priceText(), w - 12, 131);
}

function makeMaterials(makeCanvas) {
  const paint = { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 };
  const lotTex = canvasTex(makeCanvas, 512, 512, (g, w, h) => {
    g.fillStyle = '#8f9196';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) {
      const v = 118 + Math.floor(Math.random() * 44);
      g.fillStyle = `rgba(${v},${v},${v + 4},0.35)`;
      g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    for (let i = 0; i < 6; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = 10 + Math.random() * 26;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(38,36,34,0.38)');
      gr.addColorStop(1, 'rgba(38,36,34,0)');
      g.fillStyle = gr;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    // Giunti di dilatazione ogni 4 m (la piastrella della texture è di 8 m)
    g.strokeStyle = 'rgba(45,46,50,0.75)';
    g.lineWidth = 3;
    for (const p of [1.5, w / 2]) {
      g.beginPath(); g.moveTo(p, 0); g.lineTo(p, h); g.stroke();
      g.beginPath(); g.moveTo(0, p); g.lineTo(w, p); g.stroke();
    }
  }, [LOT.x1 / 8, (LOT.z1 - LOT.z0) / 8]);
  const hazardTex = canvasTex(makeCanvas, 128, 128, (g, w, h) => {
    g.fillStyle = '#1b1b1b';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#f2c200';
    for (let i = -w; i < w * 2; i += 32) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 16, 0); g.lineTo(i + 16 - h, h); g.lineTo(i - h, h); g.closePath(); g.fill();
    }
  });
  const fasciaTex = canvasTex(makeCanvas, 2048, 96, (g, w, h) => {
    g.fillStyle = '#f7f7f4';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#c62828';
    g.fillRect(0, 0, w, 16);
    g.fillStyle = '#ffd23f';
    g.fillRect(0, h - 12, w, 12);
    for (const cx of [w * 0.25, w * 0.75]) {
      drawLogo(g, cx - 250, h / 2 + 2, 30);
      g.fillStyle = '#1d2b4f';
      g.font = `700 50px ${FONT}`;
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText('PARADISE PETROLI', cx - 205, h / 2 + 3);
    }
  });
  const lights = [[96, 112], [256, 112], [416, 112], [96, 256], [256, 256], [416, 256], [96, 400], [256, 400], [416, 400]];
  const underTex = canvasTex(makeCanvas, 512, 512, (g, w, h) => {
    g.fillStyle = '#d9dcdf';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(120,124,130,0.55)';
    g.lineWidth = 2;
    for (let i = 0; i <= w; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); }
    g.fillStyle = '#ffffff';
    for (const [x, y] of lights) g.fillRect(x - 40, y - 26, 80, 52);
  });
  const underEmi = canvasTex(makeCanvas, 512, 512, (g, w, h) => {
    g.fillStyle = '#000000';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff6e0';
    for (const [x, y] of lights) g.fillRect(x - 40, y - 26, 80, 52);
  });
  const dispSignTex = canvasTex(makeCanvas, 256, 80, (g, w, h) => {
    g.fillStyle = '#f7f7f4';
    g.fillRect(0, 0, w, h);
    drawLogo(g, 40, h / 2, 26);
    g.fillStyle = '#c62828';
    g.font = `700 34px ${FONT}`;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText('PARADISE', 76, h / 2 + 2);
  });
  const kioskSignTex = canvasTex(makeCanvas, 1024, 96, (g, w, h) => {
    g.fillStyle = '#c62828';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffd23f';
    g.fillRect(0, h - 8, w, 8);
    drawLogo(g, 60, h / 2, 34);
    g.fillStyle = '#ffffff';
    g.font = `700 54px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(tr('CASSA · MARKET'), w / 2 + 30, h / 2 + 2);
  });
  const totemTex = canvasTex(makeCanvas, 320, 900, (g, w, h) => {
    g.fillStyle = '#1d2b4f';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#f7f7f4';
    g.fillRect(14, 14, w - 28, 230);
    drawLogo(g, w / 2, 98, 62);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#c62828';
    g.font = `700 42px ${FONT}`;
    g.fillText('PARADISE', w / 2, 192);
    g.fillStyle = '#1d2b4f';
    g.font = `600 28px ${FONT}`;
    g.fillText('PETROLI', w / 2, 228);
    const rows = [[tr('Benzina'), priceText(), '#2e7d32'], [tr('Gasolio'), '1,790', '#222222'], [tr('GPL'), '0,750', '#1565c0']];
    rows.forEach(([name, price, col], i) => {
      const y = 272 + i * 150;
      g.fillStyle = col;
      g.fillRect(14, y, w - 28, 44);
      g.fillStyle = '#ffffff';
      g.font = `600 30px ${FONT}`;
      g.fillText(String(name).toUpperCase(), w / 2, y + 23);
      g.fillStyle = '#0b0b0b';
      g.fillRect(14, y + 48, w - 28, 86);
      g.fillStyle = '#ffb21a';
      g.font = `700 62px ${MONO}`;
      g.fillText(price, w / 2, y + 93);
    });
    g.fillStyle = '#c62828';
    g.fillRect(14, h - 140, w - 28, 120);
    g.fillStyle = '#ffffff';
    g.font = `700 44px ${FONT}`;
    g.fillText(tr('SERVITO'), w / 2, h - 80);
  });
  const arrowTex = canvasTex(makeCanvas, 128, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#f1f1ea';
    g.beginPath();
    g.moveTo(w / 2, 6); g.lineTo(w - 10, 96); g.lineTo(w / 2 + 18, 96); g.lineTo(w / 2 + 18, h - 6);
    g.lineTo(w / 2 - 18, h - 6); g.lineTo(w / 2 - 18, 96); g.lineTo(10, 96); g.closePath();
    g.fill();
  });
  const hedgeTex = canvasTex(makeCanvas, 128, 128, (g, w, h) => {
    g.fillStyle = '#5b8a48';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      const v = Math.random();
      g.fillStyle = v < 0.5 ? 'rgba(40,70,32,0.5)' : 'rgba(130,170,90,0.35)';
      g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 0, Math.PI * 2); g.fill();
    }
  }, [6, 1]);
  return {
    lot: new THREE.MeshStandardMaterial({ map: lotTex, roughness: 0.92, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
    paint: std(0xf1f1ea, { roughness: 0.8, ...paint }),
    paintY: std(0xf2c200, { roughness: 0.8, ...paint }),
    arrow: new THREE.MeshStandardMaterial({ map: arrowTex, transparent: true, alphaTest: 0.5, roughness: 0.8, depthWrite: false, ...paint }),
    conc: std(0xb9bbbf, { roughness: 0.9 }),
    hazard: new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.7 }),
    yellow: std(0xf2c200, { roughness: 0.5 }),
    column: std(0xeceff1, { roughness: 0.35, metalness: 0.4 }),
    fascia: new THREE.MeshStandardMaterial({ map: fasciaTex, roughness: 0.45, emissive: 0xffffff, emissiveMap: fasciaTex, emissiveIntensity: 0.05 }),
    under: new THREE.MeshStandardMaterial({ map: underTex, emissive: 0xffffff, emissiveMap: underEmi, emissiveIntensity: 0.2, roughness: 0.6 }),
    roof: std(0x9ea3a8, { roughness: 0.8 }),
    dispBody: std(0xf4f4f2, { roughness: 0.4, metalness: 0.1 }),
    red: std(0xc62828, { roughness: 0.45 }),
    dispSign: new THREE.MeshStandardMaterial({ map: dispSignTex, emissive: 0xffffff, emissiveMap: dispSignTex, emissiveIntensity: 0.15, roughness: 0.4 }),
    black: std(0x161718, { roughness: 0.5 }),
    steel: std(0xb8bec4, { roughness: 0.3, metalness: 0.9 }),
    green: std(0x2e7d32, { roughness: 0.5 }),
    blue: std(0x1565c0, { roughness: 0.5 }),
    hose: std(0x1a1a1a, { roughness: 0.6 }),
    kioskWall: std(0xe9e5dc, { roughness: 0.85 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xa8c4d4, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.32, ior: 1.5 }),
    frame: std(0x3b3f45, { roughness: 0.4, metalness: 0.6 }),
    kioskSign: new THREE.MeshStandardMaterial({ map: kioskSignTex, emissive: 0xffffff, emissiveMap: kioskSignTex, emissiveIntensity: 0.3, roughness: 0.4 }),
    kioskLight: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3d6, emissiveIntensity: 0.3, roughness: 0.5 }),
    floorTile: std(0xd9d4ca, { roughness: 0.5 }),
    shelf: std(0x8a9096, { roughness: 0.5, metalness: 0.4 }),
    goods: [std(0xd84315), std(0x1e88e5), std(0xfdd835), std(0x43a047), std(0x8e24aa)],
    fridge: new THREE.MeshStandardMaterial({ color: 0xcfe8ff, emissive: 0xbfe0ff, emissiveIntensity: 0.4, roughness: 0.2 }),
    totemSide: std(0x2b3036, { roughness: 0.6, metalness: 0.3 }),
    totemFace: new THREE.MeshStandardMaterial({ map: totemTex, emissive: 0xffffff, emissiveMap: totemTex, emissiveIntensity: 0.25, roughness: 0.5 }),
    hedge: new THREE.MeshStandardMaterial({ map: hedgeTex, roughness: 1 }),
    bin: std(0x2f5d3a, { roughness: 0.6 }),
    wood: std(0x8a5a32, { roughness: 0.8 }),
  };
}

/** Pistola dell'erogatore (beccuccio lungo −Y, attacco del tubo in alto: NOZZLE_TAIL). */
function makeNozzle(M) {
  const g = new THREE.Group();
  const b = new Batch();
  b.box(M.black, 0.045, 0.15, 0.06, 0, 0.01, 0);
  b.box(M.black, 0.012, 0.1, 0.05, 0, -0.005, -0.05);
  b.cyl(M.green, 0.022, 0.022, 0.05, 10, 0, 0.1, 0);
  b.cyl(M.steel, 0.011, 0.013, 0.17, 10, 0, -0.14, 0.012, 0.12);
  b.build(g);
  return g;
}

/** Tubo dell'erogatore tra due punti (coordinate del piazzale), con la curva che pende verso terra. */
function hoseGeometry(a, b, bulge) {
  const d = a.distanceTo(b);
  const lowY = Math.max(0.08, Math.min(a.y, b.y) - 0.35 - d * 0.12);
  const m1 = new THREE.Vector3().lerpVectors(a, b, 0.3).add(bulge);
  m1.y = lowY + (a.y - lowY) * 0.35;
  const m2 = new THREE.Vector3().lerpVectors(a, b, 0.62).add(bulge);
  m2.y = lowY;
  const curve = new THREE.CatmullRomCurve3([a.clone(), m1, m2, b.clone()]);
  return new THREE.TubeGeometry(curve, 24, 0.017, 6, false);
}

/* =====================================================================
   Costruzione dei distributori (mondo)
   ===================================================================== */
function buildSite(world, def, M, makeCanvas, index) {
  const W = (lx, lz) => ({ x: def.ox + def.dir * lx, z: def.oz + def.dir * lz });
  const group = new THREE.Group();
  group.position.set(def.ox, 0, def.oz);
  group.rotation.y = def.dir > 0 ? 0 : Math.PI;
  world.root.add(group);
  const B = new Batch();
  const flat = new Batch(); // piazzale e segnaletica: niente ombre proiettate
  const solid = (lx, y, lz, hx, hy, hz, cam = false) => {
    const p = W(lx, lz);
    world.addStaticBox(p.x, y, p.z, hx, hy, hz);
    if (cam) {
      const m = new THREE.Mesh(CAM_BOX, CAM_MAT);
      m.position.set(p.x, y, p.z);
      m.scale.set(hx * 2, hy * 2, hz * 2);
      m.updateMatrixWorld(true);
      world.collidables.push(m);
    }
  };
  const plane = (mat, w, h, x, y, z, rx, ry, batch = B) => batch.add(mat, new THREE.PlaneGeometry(w, h), x, y, z, rx, ry, 0);

  /* ---- Piazzale e segnaletica orizzontale ---- */
  plane(M.lot, LOT.x1, LOT.z1 - LOT.z0, LOT.x1 / 2, 0.018, (LOT.z0 + LOT.z1) / 2, -Math.PI / 2, 0, flat);
  for (const s of [-1, 1]) {
    plane(M.paint, 20, 0.12, 20, 0.024, s * (LANE + 1.6), -Math.PI / 2, 0, flat); // bordo esterno delle corsie
    plane(M.paintY, 0.4, 2.8, ISLAND.x1 + 4.2, 0.024, s * LANE, -Math.PI / 2, 0, flat); // linea di arresto oltre la pensilina
    flat.add(M.arrow, new THREE.PlaneGeometry(1.3, 2.6), 6.5, 0.026, s * LANE, -Math.PI / 2, 0, -Math.PI / 2); // freccia d'ingresso
  }
  // Stalli di sosta davanti al chiosco
  for (let x = KIOSK.x0 + 1; x <= KIOSK.x1 - 1 + 0.01; x += 3) plane(M.paint, 0.12, 5, x, 0.024, KIOSK.z0 - 2.9, -Math.PI / 2, 0, flat);

  /* ---- Isola, colonnine di protezione e colonne della pensilina ---- */
  const iLen = ISLAND.x1 - ISLAND.x0, iMid = (ISLAND.x0 + ISLAND.x1) / 2;
  B.box(M.conc, iLen - 0.5, ISLAND.h, ISLAND.hw * 2, iMid, ISLAND.h / 2, 0);
  B.box(M.hazard, 0.25, ISLAND.h + 0.01, ISLAND.hw * 2 + 0.02, ISLAND.x0 + 0.125, ISLAND.h / 2, 0);
  B.box(M.hazard, 0.25, ISLAND.h + 0.01, ISLAND.hw * 2 + 0.02, ISLAND.x1 - 0.125, ISLAND.h / 2, 0);
  solid(iMid, 0.35, 0, iLen / 2, 0.35, ISLAND.hw); // alta abbastanza da non salirci con le ruote
  for (const bx of [ISLAND.x0 - 0.55, ISLAND.x1 + 0.55]) {
    for (const s of [-1, 1]) {
      B.cyl(M.yellow, 0.09, 0.09, 0.9, 10, bx, 0.45, s * 0.45);
      solid(bx, 0.45, s * 0.45, 0.09, 0.45, 0.09);
    }
  }
  for (const cx of [ISLAND.x0 + 1.1, ISLAND.x1 - 1.1]) {
    const h = CANOPY.y - ISLAND.h;
    B.box(M.column, 0.42, h, 0.42, cx, ISLAND.h + h / 2, 0);
    B.box(M.red, 0.46, 0.5, 0.46, cx, ISLAND.h + 0.25, 0);
    solid(cx, CANOPY.y / 2, 0, 0.21, CANOPY.y / 2, 0.21);
  }

  /* ---- Pensilina: fascia con il marchio, intradosso con i pannelli luminosi ---- */
  const cw = CANOPY.x1 - CANOPY.x0, cd = CANOPY.z1 - CANOPY.z0, cmx = (CANOPY.x0 + CANOPY.x1) / 2, cy = CANOPY.y + CANOPY.t / 2;
  plane(M.fascia, cd, CANOPY.t, CANOPY.x0, cy, 0, 0, -Math.PI / 2);
  plane(M.fascia, cd, CANOPY.t, CANOPY.x1, cy, 0, 0, Math.PI / 2);
  plane(M.fascia, cw, CANOPY.t, cmx, cy, CANOPY.z1, 0, 0);
  plane(M.fascia, cw, CANOPY.t, cmx, cy, CANOPY.z0, 0, Math.PI);
  plane(M.under, cw, cd, cmx, CANOPY.y, 0, Math.PI / 2, 0);
  plane(M.roof, cw, cd, cmx, CANOPY.y + CANOPY.t, 0, -Math.PI / 2, 0);
  solid(cmx, cy, 0, cw / 2, CANOPY.t / 2, cd / 2, true);

  /* ---- Colonnine erogatrici (due facce: una per corsia) ---- */
  const screens = DISPENSERS.map(() => {
    const c = makeCanvas(256, 160);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    drawScreen(c.getContext('2d'), 256, 160, 0, 0);
    const mat = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.85, roughness: 0.3 });
    return { c, tex, mat };
  });
  const slots = [];
  DISPENSERS.forEach((dl, di) => {
    B.box(M.conc, 1.25, 0.12, 0.8, dl, ISLAND.h + 0.06, 0);
    B.box(M.dispBody, 0.95, 1.55, 0.52, dl, 0.3 + 0.775, 0);
    B.box(M.red, 1.0, 0.34, 0.58, dl, 1.85 + 0.17, 0);
    solid(dl, 1.1, 0, 0.5, 1.1, 0.3);
    for (const s of [-1, 1]) {
      const fz = s * 0.262, ry = s > 0 ? 0 : Math.PI;
      plane(M.dispSign, 0.96, 0.3, dl, 2.02, s * 0.292, 0, ry);
      plane(screens[di].mat, 0.6, 0.375, dl - 0.12, 1.45, fz, 0, ry);
      B.box(M.black, 0.09, 0.16, 0.07, dl + 0.27, 1.0, s * 0.29); // fondina della pistola
      B.box(M.green, 0.06, 0.04, 0.012, dl + 0.24, 1.32, s * 0.264);
      B.box(M.yellow, 0.06, 0.04, 0.012, dl + 0.32, 1.32, s * 0.264);
      B.box(M.black, 0.06, 0.04, 0.012, dl + 0.24, 1.26, s * 0.264);
      // Pistola nella fondina e tubo che pende dall'attacco in alto
      const nozzle = makeNozzle(M);
      const holster = new THREE.Vector3(dl + 0.27, 1.13, s * 0.33);
      nozzle.position.copy(holster);
      group.add(nozzle);
      const outlet = new THREE.Vector3(dl - 0.3, 1.8, s * 0.27);
      const bulge = new THREE.Vector3(0, 0, s * 0.1);
      const hose = new THREE.Mesh(hoseGeometry(outlet, holster.clone().add(NOZZLE_TAIL), bulge), M.hose);
      hose.castShadow = true;
      group.add(hose);
      slots.push({ di, sgn: s, lx: dl, nozzle, hose, holster, outlet, bulge });
    }
  });

  /* ---- Chiosco Cassa · Market (vetrina verso le pompe, si vede l'interno) ---- */
  const K = KIOSK, kw = K.x1 - K.x0, kd = K.z1 - K.z0, kmx = (K.x0 + K.x1) / 2, kmz = (K.z0 + K.z1) / 2;
  B.box(M.kioskWall, kw, K.h, 0.25, kmx, K.h / 2, K.z1 - 0.125);
  B.box(M.kioskWall, 0.25, K.h, kd, K.x0 + 0.125, K.h / 2, kmz);
  B.box(M.kioskWall, 0.25, K.h, kd, K.x1 - 0.125, K.h / 2, kmz);
  B.box(M.roof, kw + 0.6, 0.25, kd + 0.6, kmx, K.h + 0.125, kmz);
  B.box(M.red, kw + 0.3, 0.9, 0.3, kmx, K.h - 0.45, K.z0 + 0.05);
  plane(M.kioskSign, 9, 0.76, kmx, K.h - 0.45, K.z0 - 0.105, 0, Math.PI);
  plane(M.glass, kw - 0.5, K.h - 1.25, kmx, (K.h - 0.9) / 2 + 0.1, K.z0 + 0.1, 0, Math.PI);
  for (const fx of [K.x0 + 0.25, K.x0 + 3.5, kmx - 0.9, kmx + 0.9, K.x1 - 3.5, K.x1 - 0.25]) B.box(M.frame, 0.12, K.h - 0.9, 0.14, fx, (K.h - 0.9) / 2, K.z0 + 0.1);
  B.box(M.frame, kw, 0.15, 0.18, kmx, 0.075, K.z0 + 0.1);
  plane(M.floorTile, kw - 0.5, kd - 0.5, kmx, 0.03, kmz, -Math.PI / 2, 0, flat);
  plane(M.kioskLight, kw - 1, kd - 1, kmx, K.h - 0.95, kmz, Math.PI / 2, 0);
  // Scaffali con la merce, banco cassa e frigo delle bibite (visibili dalla vetrina)
  for (let i = 0; i < 3; i++) {
    const sx = K.x0 + 3 + i * 3.6;
    B.box(M.shelf, 2.8, 1.9, 0.5, sx, 0.95, K.z1 - 0.7);
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 6; c++) B.box(M.goods[(i * 7 + r * 3 + c) % M.goods.length], 0.34, 0.3, 0.32, sx - 1.1 + c * 0.44, 0.35 + r * 0.45, K.z1 - 0.72);
    }
  }
  B.box(M.wood, 3, 1, 0.8, K.x1 - 3, 0.5, K.z0 + 2.4);
  B.box(M.black, 0.4, 0.3, 0.35, K.x1 - 3.6, 1.15, K.z0 + 2.4);
  B.box(M.fridge, 0.9, 2.0, 3.2, K.x0 + 0.8, 1.0, K.z1 - 3.2);
  solid(kmx, K.h / 2, kmz, kw / 2, K.h / 2, kd / 2, true);
  // Panchina e cestini accanto al chiosco
  B.box(M.wood, 0.45, 0.08, 2.2, K.x0 - 0.6, 0.46, K.z0 + 4);
  B.box(M.frame, 0.4, 0.42, 0.08, K.x0 - 0.6, 0.21, K.z0 + 3.1);
  B.box(M.frame, 0.4, 0.42, 0.08, K.x0 - 0.6, 0.21, K.z0 + 4.9);
  solid(K.x0 - 0.6, 0.25, K.z0 + 4, 0.25, 0.25, 1.1);
  for (const bx of [K.x0 - 0.6, K.x1 + 0.6]) {
    B.cyl(M.bin, 0.28, 0.25, 0.9, 12, bx, 0.45, K.z0 - 0.6);
    solid(bx, 0.45, K.z0 - 0.6, 0.28, 0.45, 0.28);
  }

  /* ---- Totem dei prezzi verso la strada ---- */
  const tx = 3.2, tz = -20;
  B.box(M.conc, 1.4, 0.6, 0.8, tx, 0.3, tz);
  B.box(M.totemSide, 2.0, 5.6, 0.3, tx, 0.6 + 2.8, tz);
  plane(M.totemFace, 1.9, 5.4, tx, 3.4, tz + 0.152, 0, 0);
  plane(M.totemFace, 1.9, 5.4, tx, 3.4, tz - 0.152, 0, Math.PI);
  solid(tx, 3.1, tz, 1.0, 3.1, 0.4, true);

  /* ---- Colonnina aria e acqua ---- */
  B.box(M.blue, 0.5, 1.3, 0.4, 31.5, 0.65, -12);
  B.add(M.black, new THREE.TorusGeometry(0.16, 0.025, 6, 16), 31.5, 0.85, -11.78, 0, 0, 0);
  solid(31.5, 0.65, -12, 0.25, 0.65, 0.2);

  /* ---- Siepi sui lati e sul retro ---- */
  const hedgeLen = LOT.x1 - 6;
  for (const s of [-1, 1]) {
    B.box(M.hedge, hedgeLen, 0.95, 0.8, 6 + hedgeLen / 2, 0.475, s * (LOT.z1 - 0.4));
    solid(6 + hedgeLen / 2, 0.475, s * (LOT.z1 - 0.4), hedgeLen / 2, 0.475, 0.4);
  }
  B.box(M.hedge, 0.8, 0.95, LOT.z1 - LOT.z0, LOT.x1 - 0.4, 0.475, 0);
  solid(LOT.x1 - 0.4, 0.475, 0, 0.4, 0.475, (LOT.z1 - LOT.z0) / 2);

  B.build(group);
  flat.build(group, false);
  group.updateMatrixWorld(true);

  // Luci della notte: sotto la pensilina e davanti al chiosco (le accende il gestore delle luci vicino al giocatore)
  for (const [lx, lz] of [[15.2, 4.2], [15.2, -4.2], [24.8, 4.2], [24.8, -4.2]]) {
    const p = W(lx, lz);
    world.lampPoints.push(new THREE.Vector3(p.x, CANOPY.y - 0.3, p.z));
  }
  const kp = W(kmx, K.z0 - 1.5);
  world.lampPoints.push(new THREE.Vector3(kp.x, 3.8, kp.z));

  /* ---- Benzinaio (servito): tuta rossa, cappellino giallo ---- */
  const skins = [0xf3d3b8, 0xe7bc98, 0xd29f78, 0xb7835b, 0x8d5a3b];
  const att = makePerson({
    sex: 'm', height: 1.76, skin: skins[(index * 3 + 2) % skins.length], hair: index ? 0x1b1410 : 0x4a3424,
    shirt: 0xc62828, pants: 0x1f2a44, shoes: 0x1b1b1d, sleeves: 'short', cap: 0xf2c200, uniform: 'mechanic', beard: index === 1,
  });
  att.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  world.root.add(att);
  const home = W(HOME.lx, HOME.lz);
  const body = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC });
  body.addShape(new CANNON.Sphere(0.3), new CANNON.Vec3(0, 0.3, 0));
  body.addShape(new CANNON.Sphere(0.3), new CANNON.Vec3(0, 1.2, 0));
  body.collisionFilterGroup = GROUPS.NPC;
  body.collisionFilterMask = GROUPS.PLAYER | GROUPS.VEHICLE;
  body.position.set(home.x, 0, home.z);
  world.physics.addBody(body);
  world.bodies.push(body);
  const homeFacing = Math.atan2(-def.dir, 0);
  const attendant = {
    mesh: att, anim: new HumanAnimator(att), body, name: localFirstName('m'),
    pos: new THREE.Vector3(home.x, 0, home.z), facing: homeFacing, homeFacing,
    speed: 0, path: null, onArrive: null, state: 'auto', carry: false, lookAt: null, phase: index * 2.3,
  };
  att.position.copy(attendant.pos);
  att.rotation.y = homeFacing;

  /* ---- Mappa e taxi ---- */
  const a = W(0, LOT.z0), b = W(LOT.x1, LOT.z1);
  world.mapData.zones = world.mapData.zones || [];
  world.mapData.zones.push({ x0: Math.min(a.x, b.x), z0: Math.min(a.z, b.z), x1: Math.max(a.x, b.x), z1: Math.max(a.z, b.z), color: '#3a3d44' });
  world.mapData.landmarks = world.mapData.landmarks || [];
  const mark = W(cmx, 0);
  world.mapData.landmarks.push({ x: mark.x, z: mark.z, type: 'fuel', name: 'Distributore di benzina' });
  const door = W(2, -12);

  return {
    def, id: def.id, group, W, slots, screens, attendant,
    toLocal: (x, z) => ({ lx: (x - def.ox) * def.dir, lz: (z - def.oz) * def.dir }),
    center: W(cmx, 0),
    taxiDoor: { id: `fuel-${def.id}`, type: 'fuel', name: `Distributore di benzina · ${def.label}`, x: door.x, z: door.z, nx: -def.dir, nz: 0 },
  };
}

/** Costruisce i due distributori della città (dopo la città, senza usarne il generatore). */
export function buildFuelStations(world, tools) {
  const M = makeMaterials(tools.makeCanvas);
  const sites = FUEL_SITES.map((def, i) => buildSite(world, def, M, tools.makeCanvas, i));
  let lastNight = -1;
  return {
    sites,
    /** Insegne e pannelli luminosi più forti di notte (solo emissione: nessuna luce aggiunta). */
    update(t, night) {
      const n = Math.round(night * 20) / 20;
      if (n === lastNight) return;
      lastNight = n;
      M.under.emissiveIntensity = 0.15 + n * 1.5;
      M.kioskLight.emissiveIntensity = 0.3 + n * 1.2;
      M.kioskSign.emissiveIntensity = 0.3 + n * 1.0;
      M.totemFace.emissiveIntensity = 0.25 + n * 0.85;
      M.fascia.emissiveIntensity = 0.05 + n * 0.45;
      M.dispSign.emissiveIntensity = 0.15 + n * 0.6;
    },
    dispose() {
      for (const s of sites) {
        for (const sc of s.screens) { sc.tex.dispose(); sc.mat.dispose(); }
        for (const sl of s.slots) sl.hose.geometry.dispose();
      }
    },
  };
}

/* =====================================================================
   Servizio: consumi, benzinaio e tanica (lato gioco)
   ===================================================================== */
/** Bocchettone del serbatoio in coordinate del veicolo (side: lato dell'auto, +1 = sinistro). */
function capLocal(v, side) {
  const s = v.spec;
  if (s.ride) return v.kind === 'moto' ? new THREE.Vector3(0, s.seatY + 0.1, s.seatZ + 0.55) : new THREE.Vector3(0, s.seatY - 0.04, s.seatZ + 0.12);
  return new THREE.Vector3(side * (s.wid / 2 + 0.01), 0.74 * (s.h / 1.45), -(s.len / 2 - 0.85));
}

export class FuelService {
  constructor(game) {
    this.game = game;
    this.job = null;
    this.promptOn = false;
    this.lowWarned = new Set();
    this.dryWarned = new Set();
    this.greetedAt = null;
    this.tmp = new THREE.Vector3();
  }

  get sites() {
    const f = this.game.world.fuel;
    return f ? f.sites : [];
  }

  /** Il veicolo è fermo nella zona delle pompe di un distributore? Ritorna il distributore. */
  siteFor(v) {
    const p = v.body.position;
    for (const s of this.sites) {
      const l = s.toLocal(p.x, p.z);
      if (l.lx > SERVICE.x0 && l.lx < SERVICE.x1 && l.lz > SERVICE.z0 && l.lz < SERVICE.z1) return s;
    }
    return null;
  }

  /** Costo del pieno (euro interi, come il resto del gioco). */
  costFor(v) {
    return v.litersToFull < 0.5 ? 0 : Math.max(1, Math.round(v.litersToFull * SERVICE_PRICES.fuelPerLiter));
  }

  ownedFuelVehicle(v) {
    return v && v.usesFuel && (v.owner === 'player' || v.owner === 'stolen');
  }

  /** Durante il pieno il veicolo resta fermo (comandi in folle) finché la pistola non torna all'erogatore. */
  holds(v) {
    return !!this.job && this.job.v === v && !['back', 'hang', 'home'].includes(this.job.phase);
  }

  /** Alla guida, fermo accanto alle pompe: [E] chiama il benzinaio. */
  considerDriving(v, consider) {
    this.promptOn = false;
    if (!this.ownedFuelVehicle(v)) return;
    const site = this.siteFor(v);
    if (!site) { this.greetedAt = null; return; }
    if (this.job || Math.abs(v.speed) > 0.6) return;
    this.promptOn = true;
    if (this.greetedAt !== site.id) {
      this.greetedAt = site.id;
      audio.voice(false, 6);
      this.game.toast(`Benzinaio ${site.attendant.name}: «Salve! Le faccio il pieno?»`, 2600);
    }
    const cost = this.costFor(v);
    consider(0, cost ? `fare il pieno dal benzinaio · ${formatMoney(cost)}` : 'parlare con il benzinaio (serbatoio pieno)', () => this.openDialog(site, v));
  }

  /** A piedi vicino al benzinaio: [E] per parlargli (pieno del tuo mezzo alle pompe, tanica). */
  considerOnFoot(feet, consider) {
    for (const s of this.sites) {
      const a = s.attendant;
      const d = Math.hypot(feet.x - a.pos.x, feet.z - a.pos.z);
      if (d < 2.2) consider(d, `parlare con ${a.name} (benzinaio)`, () => this.openDialog(s, this.vehicleAtPumps(s)));
    }
  }

  /** Il tuo veicolo fermo accanto alle pompe di questo distributore (il più vicino all'isola). */
  vehicleAtPumps(site) {
    let best = null, bestD = Infinity;
    for (const v of this.game.vehicles.list) {
      if (!this.ownedFuelVehicle(v) || !v.active || v.inGarage || Math.abs(v.speed) > 0.6) continue;
      if (this.siteFor(v) !== site) continue;
      const d = Math.hypot(v.body.position.x - site.center.x, v.body.position.z - site.center.z);
      if (d < bestD) { bestD = d; best = v; }
    }
    return best;
  }

  /** Finestra del benzinaio: pieno del veicolo alle pompe (servito) e tanica d'emergenza. */
  openDialog(site, v) {
    const g = this.game;
    const dl = g.dialogs;
    const a = site.attendant;
    audio.voice(false, 8);
    const render = (msg = '') => {
      let fill = '';
      if (v && !this.job) {
        const cost = this.costFor(v);
        const pct = Math.round(v.fuel);
        const icon = { scooter: '🛵', moto: '🏍️' }[v.kind] || '🚗';
        fill = `<div class="shop-row">
          <div class="shop-icon">${icon}</div>
          <div class="shop-info"><b>${esc(v.name)}</b><span>Serbatoio al ${pct}% · ${v.tank} litri${cost ? ` · mancano ${v.litersToFull.toFixed(1).replace('.', ',')} L` : ''}</span></div>
          ${cost ? `<button class="btn-solid small" data-act="fill">Fai il pieno · ${formatMoney(cost)}</button>` : '<span class="muted">Il serbatoio è già pieno.</span>'}
        </div>`;
      } else if (this.job) {
        fill = '<p class="muted">Sto già facendo un rifornimento: un attimo di pazienza!</p>';
      } else {
        fill = '<p class="muted">Ferma il tuo veicolo accanto a una colonnina, sotto la pensilina: al resto penso io.</p>';
      }
      const can = ITEMS.tanica;
      dl.show({
        title: `Benzinaio · ${a.name}`,
        subtitle: `Distributore servito Paradise Petroli · benzina € ${SERVICE_PRICES.fuelPerLiter.toFixed(2).replace('.', ',')} al litro`,
        body: dl.payToggleHtml() + msg + `<div class="shop-list">${fill}
          <div class="shop-row">
            <div class="shop-icon">${can.icon}</div>
            <div class="shop-info"><b>${esc(can.name)} (${can.fuelCan} L)</b><span>${esc(can.desc)}</span></div>
            <button class="btn-solid small" data-act="can">Compra · ${formatMoney(can.price)}</button>
          </div></div>`,
        handlers: {
          pay: (d) => { dl.payMethod = d.m; render(); },
          fill: () => {
            if (!v || this.job) return;
            const plan = this.plan(site, v);
            if (!plan) { render('<p class="warn">Il tubo non ci arriva: accosta il bocchettone alla colonnina.</p>'); return; }
            const cost = this.costFor(v);
            if (!g.state.payWith(cost, dl.payMethod)) { render('<p class="warn">Fondi insufficienti.</p>'); return; }
            audio.cash();
            const method = dl.payMethod;
            dl.close();
            this.startJob(site, v, plan, cost, method);
          },
          can: () => {
            if (!g.state.payWith(can.price, dl.payMethod)) { render('<p class="warn">Fondi insufficienti.</p>'); return; }
            g.state.addItem('tanica', 1);
            audio.cash();
            render(`<p class="ok">Ecco la tanica piena: la trovi nell'inventario [TAB].</p>`);
            dl.refreshWallet();
          },
        },
      });
    };
    render();
  }

  /** Colonnina e lato del bocchettone più comodi per il tubo; null se il veicolo è troppo lontano. */
  plan(site, v) {
    v.mesh.updateMatrixWorld(true);
    let best = null;
    for (const side of v.spec.ride ? [1] : [1, -1]) {
      const capW = v.mesh.localToWorld(capLocal(v, side));
      const cl = site.toLocal(capW.x, capW.z);
      const sgn = cl.lz >= 0 ? 1 : -1;
      for (const slot of site.slots) {
        if (slot.sgn !== sgn) continue;
        const outW = site.group.localToWorld(slot.outlet.clone());
        const d = outW.distanceTo(capW);
        const score = d + (v.spec.ride ? 0 : Math.abs(cl.lz) * 0.6);
        if (!best || score < best.score) best = { score, d, side, slot, capW, cl, sgn };
      }
    }
    return best && best.d <= HOSE_MAX ? best : null;
  }

  /** Percorso del benzinaio (punti locali → mondo) senza attraversare l'isola. */
  walk(site, pts, onArrive = null) {
    const a = site.attendant;
    a.path = pts.map(([lx, lz]) => { const p = site.W(lx, lz); return new THREE.Vector3(p.x, 0, p.z); });
    a.onArrive = onArrive;
    a.lookAt = null;
  }

  startJob(site, v, plan, cost, method) {
    const g = this.game;
    const a = site.attendant;
    const sgn = plan.sgn;
    const ride = v.spec.ride;
    let standLz = plan.cl.lz - sgn * (ride ? 0.7 : 0.55);
    if (Math.abs(standLz) < 1.05) standLz = sgn * 1.05;
    const job = {
      site, v, slot: plan.slot, side: plan.side, cost, method, sgn,
      vx: v.body.position.x, vz: v.body.position.z,
      corner: [ISLAND.x0 - 0.9, sgn * 1.35],
      p1: [plan.slot.lx + 0.27, sgn * 1.0],
      stand: [plan.cl.lx, standLz],
      phase: 'toPump', t: 0, from: v.fuel, liters: v.litersToFull, dur: 2 + ((100 - v.fuel) / 100) * 7,
      inHand: false, inCar: false, hoseLive: false,
    };
    this.job = job;
    v.fuelPending = 100;
    g.state.changeHappiness(1, 'Pieno di benzina');
    g.toast(`Hai pagato ${formatMoney(cost)}: ${a.name} ti fa il pieno. Resta fermo qualche secondo.`, 3200);
    this.walk(site, [job.corner, job.p1]);
  }

  /** Riporta la pistola nella fondina (e il tubo a riposo). */
  nozzleToHolster(job) {
    const sl = job.slot;
    sl.nozzle.removeFromParent();
    sl.nozzle.position.copy(sl.holster);
    sl.nozzle.rotation.set(0, 0, 0);
    job.site.group.add(sl.nozzle);
    job.inHand = job.inCar = false;
    job.hoseLive = false;
    sl.hose.geometry.dispose();
    sl.hose.geometry = hoseGeometry(sl.outlet, sl.holster.clone().add(NOZZLE_TAIL), sl.bulge);
    audio.nozzleClick();
  }

  nozzleToHand(job) {
    const sl = job.slot;
    const hold = job.site.attendant.mesh.userData.holdMain; // la pistola dell'erogatore nella destra
    sl.nozzle.removeFromParent();
    sl.nozzle.position.set(0, -0.02, 0.03);
    sl.nozzle.rotation.set(0, 0, 0);
    hold.add(sl.nozzle);
    job.inHand = true;
    job.inCar = false;
    job.hoseLive = true;
    audio.nozzleClick();
  }

  nozzleToCar(job) {
    const sl = job.slot, v = job.v;
    const cap = capLocal(v, job.side);
    sl.nozzle.removeFromParent();
    if (v.spec.ride) {
      sl.nozzle.position.set(cap.x, cap.y + 0.08, cap.z);
      sl.nozzle.rotation.set(0, 0, 0);
    } else {
      const s = job.side;
      sl.nozzle.position.set(cap.x + s * 0.07, cap.y + 0.03, cap.z);
      sl.nozzle.rotation.set(0, 0, Math.atan2(-s * 0.94, 0.34));
    }
    v.mesh.add(sl.nozzle);
    job.inHand = false;
    job.inCar = true;
    audio.nozzleClick();
  }

  /** Tubo tra l'erogatore e la pistola (in mano o nel serbatoio), ricostruito a ogni fotogramma. */
  updateHose(job) {
    const sl = job.slot;
    sl.nozzle.updateWorldMatrix(true, false);
    const tail = sl.nozzle.localToWorld(this.tmp.copy(NOZZLE_TAIL));
    const local = job.site.group.worldToLocal(tail.clone());
    sl.hose.geometry.dispose();
    sl.hose.geometry = hoseGeometry(sl.outlet, local, sl.bulge);
  }

  drawPump(job, liters) {
    const sc = job.site.screens[job.slot.di];
    drawScreen(sc.c.getContext('2d'), 256, 160, liters * SERVICE_PRICES.fuelPerLiter, liters);
    sc.tex.needsUpdate = true;
  }

  /** Rimborso se il pieno non parte (veicolo spostato prima che il benzinaio infili la pistola). */
  refund(job) {
    const st = this.game.state;
    if (job.method === 'card') st.bank.balance += job.cost;
    else st.cash += job.cost;
  }

  abortJob(job) {
    const g = this.game;
    if (job.inHand || job.inCar) this.nozzleToHolster(job);
    job.v.fuelPending = null;
    this.refund(job);
    audio.fuelPump(0);
    this.job = null;
    g.toast(`${job.site.attendant.name}: «Ehi, si è spostato! Le ho restituito ${formatMoney(job.cost)}.»`, 3200);
    this.sendHome(job.site, job.sgn);
  }

  /** Lontano (in un edificio, in viaggio…): il pieno si completa subito. */
  finishNow(job) {
    if (job.inHand || job.inCar) this.nozzleToHolster(job);
    if (job.phase === 'toPump' || job.phase === 'take' || job.phase === 'toCar' || job.phase === 'insert' || job.phase === 'fill') {
      job.v.fuel = 100;
      this.drawPump(job, job.liters);
    }
    job.v.fuelPending = null;
    audio.fuelPump(0);
    const a = job.site.attendant;
    const home = job.site.W(HOME.lx, HOME.lz);
    a.pos.set(home.x, 0, home.z);
    a.facing = a.homeFacing;
    a.path = null;
    a.state = 'auto';
    a.carry = false;
    a.lookAt = null;
    this.job = null;
  }

  sendHome(site, sgn) {
    const a = site.attendant;
    a.state = 'auto';
    a.carry = false;
    this.walk(site, [[ISLAND.x0 - 0.9, sgn * 1.35], [HOME.lx, HOME.lz]], () => { a.lookAt = null; });
  }

  updateJob(dt) {
    const g = this.game;
    const j = this.job;
    const a = j.site.attendant;
    const v = j.v;
    j.t += dt;
    const gone = !g.vehicles.list.includes(v) || v.inGarage;
    const far = g.interior || Math.hypot(g.player.feet.x - a.pos.x, g.player.feet.z - a.pos.z) > 150;
    if (far && !gone) { this.finishNow(j); return; }
    const moved = gone || Math.hypot(v.body.position.x - j.vx, v.body.position.z - j.vz) > 0.7;
    if (moved && ['toPump', 'take', 'toCar', 'insert'].includes(j.phase)) { this.abortJob(j); return; }
    const holsterW = () => j.site.group.localToWorld(j.slot.holster.clone());
    const capW = () => { v.mesh.updateMatrixWorld(true); return v.mesh.localToWorld(capLocal(v, j.side)); };
    switch (j.phase) {
      case 'toPump':
        if (!a.path) { j.phase = 'take'; j.t = 0; a.state = 'reach'; a.lookAt = holsterW(); }
        break;
      case 'take':
        if (j.t > 0.45 && !j.inHand) this.nozzleToHand(j);
        if (j.t > 0.9) { j.phase = 'toCar'; a.state = 'auto'; a.carry = true; this.walk(j.site, [j.p1, j.stand]); }
        break;
      case 'toCar':
        if (!a.path) { j.phase = 'insert'; j.t = 0; a.state = 'nozzle'; a.carry = false; a.lookAt = capW(); }
        break;
      case 'insert':
        if (j.t > 0.35 && !j.inCar) this.nozzleToCar(j);
        if (j.t > 0.6) { j.phase = 'fill'; j.t = 0; }
        break;
      case 'fill': {
        const k = Math.min(1, j.t / j.dur);
        v.fuel = j.from + (100 - j.from) * k;
        this.drawPump(j, j.liters * k);
        audio.fuelPump(1);
        if (k >= 1) {
          v.fuel = 100;
          v.fuelPending = null;
          audio.fuelPump(0);
          audio.nozzleClick(true);
          j.phase = 'remove';
          j.t = 0;
        }
        break;
      }
      case 'remove':
        if (j.t > 0.3 && j.inCar) this.nozzleToHand(j);
        if (j.t > 0.6) {
          j.phase = 'back';
          a.state = 'auto';
          a.carry = true;
          this.walk(j.site, [j.p1]);
          audio.voice(false, 7);
          g.toast(`${a.name}: «Fatto, pieno! ${j.liters.toFixed(1).replace('.', ',')} litri. Buon viaggio!»`, 3000);
        }
        break;
      case 'back':
        if (!a.path) { j.phase = 'hang'; j.t = 0; a.state = 'reach'; a.carry = false; a.lookAt = holsterW(); }
        break;
      case 'hang':
        if (j.t > 0.45 && j.inHand) this.nozzleToHolster(j);
        if (j.t > 0.9) { j.phase = 'home'; this.sendHome(j.site, j.sgn); }
        break;
      case 'home':
        if (!a.path) this.job = null;
        break;
      default:
        break;
    }
    if (this.job && j.hoseLive) this.updateHose(j);
  }

  /** Movimento e animazione del benzinaio (corpo cinematico che segue il modello). */
  updateAttendant(site, dt, animate) {
    const a = site.attendant;
    let moving = false;
    if (a.path && a.path.length) {
      const t = a.path[0];
      const dx = t.x - a.pos.x, dz = t.z - a.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.06) {
        a.path.shift();
        if (!a.path.length) {
          a.path = null;
          const cb = a.onArrive;
          a.onArrive = null;
          if (cb) cb();
        }
      } else {
        const step = Math.min(d, WALK * dt);
        a.pos.x += (dx / d) * step;
        a.pos.z += (dz / d) * step;
        a.facing = lerpAngle(a.facing, Math.atan2(dx, dz), 1 - Math.exp(-10 * dt));
        moving = true;
      }
    } else if (a.lookAt) {
      a.facing = lerpAngle(a.facing, Math.atan2(a.lookAt.x - a.pos.x, a.lookAt.z - a.pos.z), 1 - Math.exp(-8 * dt));
    } else if (!this.job || this.job.site !== site) {
      a.facing = lerpAngle(a.facing, a.homeFacing, 1 - Math.exp(-3 * dt));
    }
    a.speed += ((moving ? WALK : 0) - a.speed) * Math.min(1, dt * 8);
    a.body.position.set(a.pos.x, 0, a.pos.z);
    a.body.velocity.set(0, 0, 0);
    if (!animate) return;
    a.mesh.position.copy(a.pos);
    a.mesh.rotation.y = a.facing;
    a.phase += dt;
    a.anim.update(dt, { speed: a.speed, state: a.state, carry: a.carry, look: a.state === 'auto' && !moving ? Math.sin(a.phase * 0.4) * 0.35 : 0 });
  }

  /** Avvisi di riserva e «a secco» per il veicolo che guidi. */
  updateWarnings() {
    const g = this.game;
    const v = g.driving;
    if (!this.ownedFuelVehicle(v)) return;
    if (v.fuel < 15 && v.fuel > 0 && !this.lowWarned.has(v.uid)) {
      this.lowWarned.add(v.uid);
      audio.beep(520);
      g.toast(`⛽ Riserva: ${v.name} ha ancora poca benzina. Cerca un distributore (⛽ sulla mappa).`, 3800);
    } else if (v.fuel >= 20) this.lowWarned.delete(v.uid);
    if (v.fuel <= 0 && !this.dryWarned.has(v.uid)) {
      this.dryWarned.add(v.uid);
      audio.beep(330);
      g.toast(`Sei rimasto a secco! Compra una tanica dal benzinaio (⛽ sulla mappa) oppure chiama un taxi dal telefono.`, 4800);
    } else if (v.fuel > 0) this.dryWarned.delete(v.uid);
  }

  update(dt) {
    const g = this.game;
    if (!g.driving) this.promptOn = false;
    this.updateWarnings();
    const feet = g.player.feet;
    for (const s of this.sites) {
      const near = !g.interior && Math.hypot(feet.x - s.center.x, feet.z - s.center.z) < 140;
      this.updateAttendant(s, dt, near);
    }
    if (this.job) this.updateJob(dt);
  }

  /** Tanica dall'inventario: si versa nel tuo veicolo più vicino (o in quello che guidi). */
  pourCan(id) {
    const g = this.game;
    const st = g.state;
    const it = ITEMS[id];
    if (!it || !st.has(id)) return '';
    let v = this.ownedFuelVehicle(g.driving) ? g.driving : null;
    if (!v && !g.interior) {
      const f = g.player.feet;
      let bestD = 3.2;
      for (const c of g.vehicles.list) {
        if (!this.ownedFuelVehicle(c) || !c.active || c.inGarage) continue;
        const d = Math.hypot(c.body.position.x - f.x, c.body.position.z - f.z);
        if (d < bestD) { bestD = d; v = c; }
      }
    }
    if (!v) return 'Avvicinati al tuo veicolo per versare la benzina nel serbatoio.';
    if (v.litersToFull < 0.3) return `Il serbatoio di ${v.name} è già pieno.`;
    st.removeItem(id, 1);
    const put = v.addFuel(it.fuelCan || 10);
    audio.pour(1.6);
    return `Hai versato ${put.toFixed(1).replace('.', ',')} litri nel serbatoio di ${v.name} (${Math.round(v.fuel)}%).`;
  }

  dispose() {
    if (this.job) {
      this.job.v.fuelPending = null;
      this.job = null;
    }
    audio.fuelPump(0);
  }
}
