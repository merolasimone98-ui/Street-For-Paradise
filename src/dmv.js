// Motorizzazione Civile: sede appena fuori dalla circonvallazione est con parcheggio e piazzale d'esame (birilli),
// prenotazione degli esami allo sportello pagando la tariffa (scelta del giorno), esame di teoria vero/falso alla
// postazione quiz e prova pratica nel piazzale con il mezzo della categoria: slalom tra i birilli, inversione attorno
// alla boa, corridoio di birilli al ritorno e arresto nel riquadro STOP. Toccare un birillo, cadere, urtare o uscire
// dal piazzale = bocciatura: si riprenota dal giorno dopo (la teoria superata resta valida 30 giorni). Costruita dopo
// la città senza usarne il generatore: disposizione e salvataggi non cambiano. App «Patente» del telefono.
import * as THREE from 'three';
import { Batch, canvasTex } from './railway.js';
import { makePerson, HumanAnimator } from './characters.js';
import { VEHICLE_MODELS } from './items.js';
import {
  LICENSES, LICENSE_ORDER, LICENSE_FEES, RETAKE_SHARE, THEORY_VALID_DAYS, DMV_HOURS, BOOK_AHEAD,
  examModel, buildTheory, licenseList,
} from './licenses.js';
import { formatMoney, getCity } from './birthdata.js';
import { gameDate, formatDate, easterDate } from './calendar.js';
import { fadeTo } from './ui.js';
import { tr } from './i18n.js';
import { audio } from './audio.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });
const FONT = '"Oswald", "Impact", sans-serif';
const CAM_BOX = new THREE.BoxGeometry(1, 1, 1);
const CAM_MAT = new THREE.MeshBasicMaterial({ visible: false });
const H2 = Math.PI / 2;

/* =====================================================================
   Sede: coordinate (x verso est dalla circonvallazione, z verso sud)
   ===================================================================== */
export const DMV_SITE = { ox: 442, oz: 200 };
const LOT = { x1: 128, z0: -60, z1: 60 };
/** Edificio: facciata con l'ingresso verso sud (verso il parcheggio). */
const BLD = { x0: 14, x1: 50, z0: -58, z1: -38, h: 9 };
const DOOR_X = 32;
/** Piazzale d'esame recintato (accesso dal parcheggio sul lato ovest, tra z −50 e −36). */
export const YARD = { x0: 66, x1: 126, z0: -54, z1: 54, gate0: -50, gate1: -36 };
const OUT_X = 86; // corsia d'andata (slalom verso sud)
const RET_X = 104; // corsia di ritorno (corridoio verso nord)
const START = { x: OUT_X, z: -46 };
const TURN_Z = 40; // boa dell'inversione: si gira oltre questa linea
const EXAM_SECONDS = 150;
/** Festivi civili italiani a data fissa (mese-giorno): la Motorizzazione è chiusa, come la domenica, a Pasqua e a Pasquetta. */
const PUBLIC_HOLIDAYS = ['1-1', '1-6', '4-25', '5-1', '6-2', '8-15', '11-1', '12-8', '12-25', '12-26'];
const W = (lx, lz) => ({ x: DMV_SITE.ox + lx, z: DMV_SITE.oz + lz });
const L = (x, z) => ({ lx: x - DMV_SITE.ox, lz: z - DMV_SITE.oz });

/** 1 sull'area della Motorizzazione (terreno in piano, niente alberi), 0 lontano. */
export function dmvMask(x, z) {
  const lx = x - DMV_SITE.ox, lz = z - DMV_SITE.oz;
  const dx = Math.max(0, -lx, lx - LOT.x1);
  const dz = Math.max(0, LOT.z0 - lz, lz - LOT.z1);
  return 1 - THREE.MathUtils.smoothstep(Math.hypot(dx, dz), 2, 24);
}

/**
 * Percorso della prova pratica per categoria (coordinate locali): birilli dello slalom sulla corsia d'andata,
 * boa dell'inversione, coppie di birilli del corridoio di ritorno e riquadro STOP. Le auto e il quad hanno distanze
 * e corridoio più larghi.
 */
export function courseFor(cat) {
  const wide = cat === 'B' || cat === 'B1';
  const slalom = wide ? [-30, -15, 0, 15] : [-30, -21, -12, -3, 6];
  const half = wide ? 1.95 : 1.3; // metà larghezza del corridoio di ritorno
  const pairs = [30, 22, 14, 6, -2, -10];
  const stop = { x: RET_X, z0: wide ? -25 : -23, z1: -17, hw: wide ? 1.9 : 1.25 };
  const cones = [];
  for (const z of slalom) cones.push({ x: OUT_X, z, role: 'slalom' });
  for (const z of [TURN_Z - 6, TURN_Z]) cones.push({ x: (OUT_X + RET_X) / 2, z, role: 'turn' });
  for (const z of pairs) {
    cones.push({ x: RET_X - half - 0.2, z, role: 'lane' });
    cones.push({ x: RET_X + half + 0.2, z, role: 'lane' });
  }
  // Fine del riquadro STOP: due birilli oltre la linea (chi non frena li tocca)
  cones.push({ x: RET_X - stop.hw, z: stop.z0 - 2.2, role: 'end' }, { x: RET_X + stop.hw, z: stop.z0 - 2.2, role: 'end' });
  return { cat, wide, slalom, pairs, half, stop, cones };
}

/* =====================================================================
   Costruzione all'aperto (dopo la città, senza RNG)
   ===================================================================== */
function makeMaterials(makeCanvas) {
  const noise = (g, w, h, base, amp, n) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    let s = 1234567;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) {
      const v = Math.round((rnd() - 0.5) * amp);
      g.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${Math.abs(v) / 255})`;
      g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2);
    }
  };
  const asphalt = canvasTex(makeCanvas, 256, 256, (g, w, h) => noise(g, w, h, '#4a4c50', 60, 5000), [32, 30]);
  const yard = canvasTex(makeCanvas, 256, 256, (g, w, h) => noise(g, w, h, '#77797c', 46, 4200), [15, 27]);
  const facade = canvasTex(makeCanvas, 512, 256, (g, w, h) => {
    g.fillStyle = '#d9dcd8'; g.fillRect(0, 0, w, h);
    // Pannelli prefabbricati e fasce di finestre a nastro
    g.strokeStyle = 'rgba(80,84,90,0.35)'; g.lineWidth = 2;
    for (let x = 0; x <= w; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (const y of [40, 168]) {
      g.fillStyle = '#28323c'; g.fillRect(0, y, w, 56);
      g.fillStyle = 'rgba(160,200,230,0.35)';
      for (let x = 4; x < w; x += 32) g.fillRect(x, y + 4, 26, 48);
      g.fillStyle = '#9aa1a8'; g.fillRect(0, y + 54, w, 4);
    }
  }, [3, 1]);
  const cone = canvasTex(makeCanvas, 64, 128, (g, w, h) => {
    g.fillStyle = '#ff6a10'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f4f6f6'; g.fillRect(0, h * 0.3, w, h * 0.16); g.fillRect(0, h * 0.58, w, h * 0.1);
  });
  const flagIt = canvasTex(makeCanvas, 96, 64, (g) => {
    g.fillStyle = '#009246'; g.fillRect(0, 0, 32, 64);
    g.fillStyle = '#ffffff'; g.fillRect(32, 0, 32, 64);
    g.fillStyle = '#ce2b37'; g.fillRect(64, 0, 32, 64);
  });
  const flagEu = canvasTex(makeCanvas, 96, 64, (g) => {
    g.fillStyle = '#003399'; g.fillRect(0, 0, 96, 64);
    g.fillStyle = '#ffcc00';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.beginPath(); g.arc(48 + Math.cos(a) * 20, 32 + Math.sin(a) * 20, 3, 0, Math.PI * 2); g.fill();
    }
  });
  return {
    asphalt: new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.92 }),
    yard: new THREE.MeshStandardMaterial({ map: yard, roughness: 0.86 }),
    facade: new THREE.MeshStandardMaterial({ map: facade, roughness: 0.75 }),
    paint: new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }),
    paintY: new THREE.MeshStandardMaterial({ color: 0xf2c200, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }),
    paintR: new THREE.MeshStandardMaterial({ color: 0xd32f2f, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }),
    curb: std(0xc8c6c0, { roughness: 0.85 }),
    walk: std(0xb9b5ad, { roughness: 0.9 }),
    roof: std(0x6f7378, { roughness: 0.8 }),
    dark: std(0x2a2d31, { roughness: 0.5, metalness: 0.4 }),
    steel: std(0xb7bcc2, { roughness: 0.35, metalness: 0.85 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x9fc4dc, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.45, ior: 1.5 }),
    blue: std(0x1f4fa3, { roughness: 0.5 }),
    fence: std(0x3c6e47, { roughness: 0.6, metalness: 0.3 }),
    cone: new THREE.MeshStandardMaterial({ map: cone, roughness: 0.55 }),
    coneBase: std(0x1b1b1d, { roughness: 0.8 }),
    flagIt: new THREE.MeshStandardMaterial({ map: flagIt, roughness: 0.8, side: THREE.DoubleSide }),
    flagEu: new THREE.MeshStandardMaterial({ map: flagEu, roughness: 0.8, side: THREE.DoubleSide }),
    lamp: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff1d6, emissiveIntensity: 0.2 }),
    tape: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -3 }),
  };
}

/** Insegna su tela (testo tradotto al momento della costruzione). */
function signMaterial(makeCanvas, text, sub, fg, bg, w = 1024, h = 192) {
  const tex = canvasTex(makeCanvas, w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    let size = Math.round(h * (sub ? 0.42 : 0.56));
    g.font = `700 ${size}px ${FONT}`;
    const s = tr(text);
    while (g.measureText(s).width > w * 0.92 && size > 12) { size -= 2; g.font = `700 ${size}px ${FONT}`; }
    g.fillText(s, w / 2, h * (sub ? 0.38 : 0.53));
    if (sub) {
      g.globalAlpha = 0.85;
      g.font = `500 ${Math.round(h * 0.2)}px ${FONT}`;
      g.fillText(tr(sub), w / 2, h * 0.78);
    }
  });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(1, 1);
  return new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
}

export function buildDmvSite(world, tools) {
  const M = makeMaterials(tools.makeCanvas);
  const group = new THREE.Group();
  group.position.set(DMV_SITE.ox, 0, DMV_SITE.oz);
  world.root.add(group);
  const B = new Batch();
  const flat = new Batch();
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
  const plane = (mat, w, d, x, y, z, batch = flat, rz = 0) => batch.add(mat, new THREE.PlaneGeometry(w, d), x, y, z, -H2, 0, rz);

  /* ---- Piazzale: parcheggio, strada interna, area d'esame ---- */
  plane(M.asphalt, 64, LOT.z1 - LOT.z0, 32, 0.018, (LOT.z0 + LOT.z1) / 2);
  plane(M.yard, YARD.x1 - YARD.x0, YARD.z1 - YARD.z0, (YARD.x0 + YARD.x1) / 2, 0.02, (YARD.z0 + YARD.z1) / 2);
  plane(M.asphalt, LOT.x1 - 64, YARD.z0 - LOT.z0, 64 + (LOT.x1 - 64) / 2, 0.019, (LOT.z0 + YARD.z0) / 2);
  plane(M.asphalt, LOT.x1 - 64, LOT.z1 - YARD.z1, 64 + (LOT.x1 - 64) / 2, 0.019, (YARD.z1 + LOT.z1) / 2);
  plane(M.asphalt, YARD.x0 - 64, YARD.z1 - YARD.z0, (64 + YARD.x0) / 2, 0.019, 0);
  plane(M.asphalt, LOT.x1 - YARD.x1, YARD.z1 - YARD.z0, (YARD.x1 + LOT.x1) / 2, 0.019, 0);
  // Stalli del parcheggio (due file) e frecce
  for (let x = 14; x <= 50.01; x += 3) {
    plane(M.paint, 0.12, 5, x, 0.026, -27.5);
    plane(M.paint, 0.12, 5, x, 0.026, -16.5);
  }
  plane(M.paint, 36, 0.12, 32, 0.026, -30);
  plane(M.paint, 36, 0.12, 32, 0.026, -14);
  // Stallo disabili
  plane(M.blue, 2.9, 4.9, 15.5, 0.025, -27.5);
  // Linea d'ingresso dalla circonvallazione
  plane(M.paintY, 0.18, 30, 1.2, 0.026, -14);
  // Piazzale d'esame: bordo, corsie e riquadri della partenza
  plane(M.paint, YARD.x1 - YARD.x0 - 1, 0.16, (YARD.x0 + YARD.x1) / 2, 0.028, YARD.z0 + 0.6);
  plane(M.paint, YARD.x1 - YARD.x0 - 1, 0.16, (YARD.x0 + YARD.x1) / 2, 0.028, YARD.z1 - 0.6);
  plane(M.paint, 0.16, YARD.z1 - YARD.z0 - 1, YARD.x1 - 0.6, 0.028, 0);
  // Linee tratteggiate delle due corsie
  for (let z = -40; z <= 46; z += 6) {
    plane(M.paint, 0.12, 3, OUT_X - 4.5, 0.028, z);
    plane(M.paint, 0.12, 3, OUT_X + 4.5, 0.028, z);
    plane(M.paint, 0.12, 3, RET_X - 4.5, 0.028, z);
    plane(M.paint, 0.12, 3, RET_X + 4.5, 0.028, z);
  }
  // Partenza: riquadro giallo e scritta a terra
  for (const [w, d, x, z] of [[4.6, 0.16, OUT_X, START.z - 3], [4.6, 0.16, OUT_X, START.z + 3], [0.16, 6, OUT_X - 2.3, START.z], [0.16, 6, OUT_X + 2.3, START.z]]) {
    plane(M.paintY, w, d, x, 0.03, z);
  }
  flat.build(group, false);

  /* ---- Edificio della Motorizzazione ---- */
  const bw = BLD.x1 - BLD.x0, bd = BLD.z1 - BLD.z0, bcx = (BLD.x0 + BLD.x1) / 2, bcz = (BLD.z0 + BLD.z1) / 2;
  const shell = new THREE.Mesh(new THREE.BoxGeometry(bw, BLD.h, bd), [M.facade, M.facade, M.roof, M.roof, M.facade, M.facade]);
  shell.position.set(bcx, BLD.h / 2, bcz);
  shell.castShadow = shell.receiveShadow = true;
  group.add(shell);
  // Il pannello dei materiali della facciata ripete la texture secondo la larghezza
  for (const i of [0, 1, 4, 5]) {
    const g = shell.geometry;
    const uv = g.attributes.uv;
    const len = i < 2 ? bd : bw;
    for (let k = i * 4; k < i * 4 + 4; k++) uv.setX(k, uv.getX(k) * (len / 12));
  }
  shell.geometry.attributes.uv.needsUpdate = true;
  solid(bcx, BLD.h / 2, bcz, bw / 2, BLD.h / 2, bd / 2, true);
  // Parapetto del tetto, pensilina d'ingresso, marciapiede
  B.box(M.dark, bw + 0.4, 0.5, 0.3, bcx, BLD.h + 0.25, BLD.z1);
  B.box(M.dark, bw + 0.4, 0.5, 0.3, bcx, BLD.h + 0.25, BLD.z0);
  B.box(M.dark, 0.3, 0.5, bd, BLD.x0, BLD.h + 0.25, bcz);
  B.box(M.dark, 0.3, 0.5, bd, BLD.x1, BLD.h + 0.25, bcz);
  B.box(M.walk, bw + 4, 0.12, 5, bcx, 0.06, BLD.z1 + 2.5);
  B.box(M.curb, bw + 4.2, 0.13, 0.2, bcx, 0.065, BLD.z1 + 5);
  solid(bcx, 0.06, BLD.z1 + 2.5, bw / 2 + 2, 0.06, 2.5);
  // Pensilina sopra l'ingresso con due pilastri
  B.box(M.steel, 9, 0.22, 3.6, DOOR_X, 3.6, BLD.z1 + 1.8);
  for (const sx of [-1, 1]) {
    B.cyl(M.steel, 0.1, 0.1, 3.5, 10, DOOR_X + sx * 4.2, 1.87, BLD.z1 + 3.3);
    solid(DOOR_X + sx * 4.2, 1.87, BLD.z1 + 3.3, 0.12, 1.75, 0.12);
  }
  // Fioriere ai lati dell'ingresso
  for (const sx of [-1, 1]) {
    B.box(M.curb, 2.4, 0.6, 1.1, DOOR_X + sx * 7, 0.42, BLD.z1 + 1.2);
    B.add(std(0x3f7d3a, { roughness: 0.9 }), new THREE.IcosahedronGeometry(0.75, 1), DOOR_X + sx * 7, 1.0, BLD.z1 + 1.2);
    solid(DOOR_X + sx * 7, 0.42, BLD.z1 + 1.2, 1.2, 0.3, 0.55);
  }
  // Pennoni con le bandiere (Italia ed Europa)
  for (const [sx, flagMat] of [[-1, M.flagIt], [1, M.flagEu]]) {
    const x = DOOR_X + sx * 11, z = BLD.z1 + 4;
    B.cyl(M.steel, 0.05, 0.07, 8, 10, x, 4.12, z);
    B.add(flagMat, new THREE.PlaneGeometry(1.8, 1.2), x + 0.92, 7.3, z, 0, 0, 0);
    solid(x, 4, z, 0.08, 4, 0.08);
  }
  // Insegna grande sulla facciata
  const big = new THREE.Mesh(new THREE.PlaneGeometry(22, 2.2), signMaterial(tools.makeCanvas, 'MOTORIZZAZIONE CIVILE', 'Ministero dei Trasporti · Esami di guida', '#ffffff', 'rgba(20,46,110,0.97)'));
  big.position.set(bcx, BLD.h - 1.3, BLD.z1 + 0.04);
  group.add(big);
  // Totem all'ingresso dalla circonvallazione
  const totem = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.4), signMaterial(tools.makeCanvas, 'MOTORIZZAZIONE', 'Esami di guida', '#ffffff', 'rgba(20,46,110,0.97)', 384, 512));
  totem.position.set(5, 2.4, -32.4);
  group.add(totem);
  B.box(M.dark, 2.9, 3.9, 0.6, 5, 2.15, -32.75);
  B.box(M.curb, 3.2, 0.4, 1.0, 5, 0.2, -32.75);
  solid(5, 2.0, -32.75, 1.5, 2.0, 0.5);

  /* ---- Recinzione del piazzale d'esame (varco dal parcheggio) ---- */
  const fence = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, ry = Math.atan2(x1 - x0, z1 - z0);
    B.box(M.fence, 0.06, 0.06, len, cx, 1.15, cz, ry);
    B.box(M.fence, 0.06, 0.06, len, cx, 0.45, cz, ry);
    const n = Math.max(1, Math.round(len / 2.5));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      B.box(M.fence, 0.08, 1.25, 0.08, x0 + (x1 - x0) * t, 0.62, z0 + (z1 - z0) * t);
    }
    const p = W(cx, cz);
    const vertical = Math.abs(x1 - x0) < 0.01;
    world.addStaticBox(p.x, 0.65, p.z, vertical ? 0.06 : len / 2, 0.65, vertical ? len / 2 : 0.06);
  };
  fence(YARD.x0, YARD.z0, YARD.x1, YARD.z0);
  fence(YARD.x0, YARD.z1, YARD.x1, YARD.z1);
  fence(YARD.x1, YARD.z0, YARD.x1, YARD.z1);
  fence(YARD.x0, YARD.z0, YARD.x0, YARD.gate0);
  fence(YARD.x0, YARD.gate1, YARD.x0, YARD.z1);
  // Cartello del piazzale
  const ys = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.1), signMaterial(tools.makeCanvas, 'AREA ESAMI · PROVA PRATICA', null, '#1b1b1d', 'rgba(242,194,0,0.98)', 768, 200));
  ys.position.set(YARD.x0 - 0.1, 2.1, YARD.gate1 + 1.5);
  ys.rotation.y = -H2;
  group.add(ys);
  B.box(M.dark, 0.08, 2.6, 0.08, YARD.x0 - 0.12, 1.3, YARD.gate1 + 3.4);
  B.box(M.dark, 0.08, 2.6, 0.08, YARD.x0 - 0.12, 1.3, YARD.gate1 - 0.4);

  /* ---- Gabbiotto dell'esaminatore accanto alla partenza ---- */
  const kx = 74, kz = -49;
  B.box(M.facade, 3.4, 2.7, 2.6, kx, 1.35, kz);
  B.box(M.roof, 3.8, 0.18, 3.0, kx, 2.79, kz);
  B.box(M.glass, 2.6, 1.1, 0.04, kx, 1.65, kz + 1.31);
  solid(kx, 1.4, kz, 1.7, 1.4, 1.3, true);

  /* ---- Torri faro (solo emissione: nessuna luce aggiunta) ---- */
  for (const [x, z] of [[YARD.x0 + 2, YARD.z0 + 2], [YARD.x1 - 2, YARD.z0 + 2], [YARD.x0 + 2, YARD.z1 - 2], [YARD.x1 - 2, YARD.z1 - 2]]) {
    B.cyl(M.steel, 0.12, 0.18, 10, 10, x, 5, z);
    B.box(M.dark, 1.6, 0.5, 0.4, x, 10.1, z);
    B.box(M.lamp, 1.4, 0.06, 0.3, x, 9.84, z);
    solid(x, 5, z, 0.2, 5, 0.2);
    const p = W(x, z);
    world.lampPoints.push(new THREE.Vector3(p.x, 9.6, p.z));
  }
  for (const [x, z] of [[20, -22], [44, -22]]) {
    B.cyl(M.steel, 0.07, 0.09, 6, 10, x, 3, z);
    B.box(M.dark, 0.7, 0.18, 0.3, x, 6.05, z);
    B.box(M.lamp, 0.6, 0.04, 0.22, x, 5.95, z);
    solid(x, 3, z, 0.1, 3, 0.1);
    const p = W(x, z);
    world.lampPoints.push(new THREE.Vector3(p.x, 5.8, p.z));
  }
  B.build(group, true);
  group.updateMatrixWorld(true);

  /* ---- Birilli (istanziati): spostati a ogni esame, cadono quando li tocchi ---- */
  const MAXC = 32;
  const coneGeo = new THREE.ConeGeometry(0.17, 0.62, 14, 1, true);
  coneGeo.translate(0, 0.33, 0);
  const baseGeo = new THREE.BoxGeometry(0.38, 0.03, 0.38);
  baseGeo.translate(0, 0.015, 0);
  const coneMesh = new THREE.InstancedMesh(coneGeo, M.cone, MAXC);
  const baseMesh = new THREE.InstancedMesh(baseGeo, M.coneBase, MAXC);
  coneMesh.castShadow = true;
  coneMesh.frustumCulled = baseMesh.frustumCulled = false;
  group.add(coneMesh, baseMesh);
  // Strisce bianche del riquadro STOP (istanziate: cambiano con il percorso)
  const tapeMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-H2), M.tape, 6);
  tapeMesh.frustumCulled = false;
  group.add(tapeMesh);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p3 = new THREE.Vector3(), s3 = new THREE.Vector3(1, 1, 1), axis = new THREE.Vector3();
  const site = {
    M, group, cones: [], course: null, coneMesh, baseMesh, tapeMesh,
    door: null,
    start: { ...W(START.x, START.z), heading: 0 },
    exitSpot: { ...W(DOOR_X, BLD.z1 + 3.4), facing: 0 },
    booth: W(kx, kz + 2.2),
    toLocal: L,
    W,
    /** Dispone i birilli e il riquadro STOP del percorso della categoria. */
    setCourse(cat) {
      const c = courseFor(cat);
      this.course = c;
      this.cones = c.cones.slice(0, MAXC).map((k) => ({ ...k, fall: 0, fallT: -1, ax: 0, az: 0 }));
      for (let i = 0; i < this.cones.length; i++) this.poseCone(i);
      coneMesh.count = baseMesh.count = this.cones.length;
      coneMesh.instanceMatrix.needsUpdate = baseMesh.instanceMatrix.needsUpdate = true;
      const s = c.stop;
      const tapes = [
        [s.hw * 2 + 0.2, 0.18, s.x, s.z0], [s.hw * 2 + 0.2, 0.18, s.x, s.z1],
        [0.18, s.z1 - s.z0, s.x - s.hw, (s.z0 + s.z1) / 2], [0.18, s.z1 - s.z0, s.x + s.hw, (s.z0 + s.z1) / 2],
        [s.hw * 2, 0.5, s.x, s.z0 + 0.6],
      ];
      tapeMesh.count = tapes.length;
      tapes.forEach(([w, d, x, z], i) => {
        p3.set(x, 0.032, z); q.identity(); s3.set(w, 1, d);
        m4.compose(p3, q, s3);
        tapeMesh.setMatrixAt(i, m4);
      });
      s3.set(1, 1, 1);
      tapeMesh.instanceMatrix.needsUpdate = true;
    },
    poseCone(i) {
      const c = this.cones[i];
      p3.set(c.x, 0, c.z);
      if (c.fall > 0) {
        axis.set(c.az, 0, -c.ax).normalize();
        q.setFromAxisAngle(axis, c.fall * 1.42);
        p3.y = c.fall * 0.05;
      } else q.identity();
      m4.compose(p3, q, s3);
      coneMesh.setMatrixAt(i, m4);
      if (c.fall > 0) { p3.y = 0; m4.compose(p3, q, s3); }
      baseMesh.setMatrixAt(i, m4);
    },
    /** Il veicolo (rettangolo orientato) tocca un birillo in piedi? Ritorna l'indice o −1. */
    hitTest(v) {
      if (!this.cones.length) return -1;
      const bp = v.body.position;
      const lc = L(bp.x, bp.z);
      if (lc.lx < YARD.x0 - 4 || lc.lx > YARD.x1 + 4 || lc.lz < YARD.z0 - 4 || lc.lz > YARD.z1 + 4) return -1;
      const h = v.heading, fx = Math.sin(h), fz = Math.cos(h);
      const hl = v.spec.len / 2, hw = v.spec.ride && !v.spec.wide ? 0.36 : v.spec.wid / 2;
      for (let i = 0; i < this.cones.length; i++) {
        const c = this.cones[i];
        if (c.fall > 0 || c.fallT >= 0) continue;
        const dx = c.x - lc.lx, dz = c.z - lc.lz;
        const along = dx * fx + dz * fz, side = dx * fz - dz * fx;
        const cx = Math.max(-hl, Math.min(hl, along)), cs = Math.max(-hw, Math.min(hw, side));
        if (Math.hypot(along - cx, side - cs) < 0.19) return i;
      }
      return -1;
    },
    /** Fa cadere il birillo i nella direzione del veicolo. */
    knock(i, v) {
      const c = this.cones[i];
      if (!c || c.fallT >= 0) return;
      c.fallT = 0;
      c.ax = Math.sin(v.heading); c.az = Math.cos(v.heading);
      audio.coneHit();
    },
    resetCones() {
      for (let i = 0; i < this.cones.length; i++) { const c = this.cones[i]; c.fall = 0; c.fallT = -1; this.poseCone(i); }
      coneMesh.instanceMatrix.needsUpdate = baseMesh.instanceMatrix.needsUpdate = true;
    },
    examiner: null,
    lastT: null,
    update(t, night) {
      const dt = this.lastT == null ? 0 : Math.min(0.1, Math.max(0, t - this.lastT));
      this.lastT = t;
      let dirty = false;
      for (let i = 0; i < this.cones.length; i++) {
        const c = this.cones[i];
        if (c.fallT < 0 || c.fall >= 1) continue;
        c.fallT += dt;
        c.fall = Math.min(1, (c.fallT / 0.45) ** 2);
        this.poseCone(i);
        dirty = true;
      }
      if (dirty) coneMesh.instanceMatrix.needsUpdate = baseMesh.instanceMatrix.needsUpdate = true;
      M.lamp.emissiveIntensity = 0.2 + (night || 0) * 2.2;
      const ex = this.examiner;
      if (ex && ex.mesh.visible && dt > 0) ex.anim.update(dt, { speed: 0, look: Math.sin(t * 0.5) * 0.5, state: ex.state });
    },
  };
  site.setCourse('AM');

  /* ---- Esaminatore (accanto al gabbiotto; durante la prova guarda il percorso) ---- */
  const exMesh = makePerson({ sex: 'm', height: 1.78, skin: 0xe2b48f, hair: 0x3a3a3a, shirt: 0x1f4fa3, pants: 0x2b2f36, shoes: 0x1b1b1d, sleeves: 'long', glasses: true });
  exMesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  const bp = W(kx + 1.2, kz + 2.0);
  exMesh.position.set(bp.x, 0, bp.z);
  exMesh.rotation.y = 0.6;
  world.root.add(exMesh);
  site.examiner = { mesh: exMesh, anim: new HumanAnimator(exMesh), state: 'stand' };
  world.addStaticBox(bp.x, 0.9, bp.z, 0.3, 0.9, 0.3);

  /* ---- Porta, mappa e zona ---- */
  const dp = W(DOOR_X, BLD.z1);
  site.door = world.addDoor('dmv', dp.x, dp.z, tools.buildingTypes.dmv, 2.2, 1);
  site.door.spot = { ...W(30, -20), heading: H2 };
  const a = W(0, LOT.z0), b = W(LOT.x1, LOT.z1);
  world.mapData.zones = world.mapData.zones || [];
  world.mapData.zones.push({ x0: a.x, z0: a.z, x1: b.x, z1: b.z, color: '#3a4256' });
  return site;
}

/* =====================================================================
   Interno: sportelli, sala d'attesa, aula quiz (costruttore per interiors.js)
   ===================================================================== */
export function buildDmvInterior(I, ctx, T) {
  const { std: mat, TEX } = T;
  const rng = I.rng;
  const w = 24, d = 16, h = 4.4;
  const floorMat = mat(0xffffff, { map: TEX.tiles(0xd7d9d6, '#b4b7b3', rng, 8, 6, 3), roughness: 0.35 });
  const wallMat = mat(0xffffff, { map: TEX.plaster(0xdfe6ec, rng, 3, 1), roughness: 0.9 });
  I.room({ w, d, h, floorMat, wallMat, ceilMat: mat(0xf3f4f5, { roughness: 1 }), trim: 0x2d3a52 });
  I.ambient(0xf4f7ff, 0x6f747a, 0.75);
  for (const [x, z] of [[-7, -3], [0, -3], [7, -3], [-5, 3.5], [5, 3.5]]) I.light(x, h - 0.4, z, 0xf6f8ff, 20, { fixture: 'panel', shadow: x === 0 && z === -3 });
  const navy = mat(0x22324f, { roughness: 0.45 });
  const white = mat(0xf4f5f6, { roughness: 0.4 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xdfefff, roughness: 0.05, transparent: true, opacity: 0.2, depthWrite: false });
  const steel = mat(0xb9bec4, { metalness: 0.9, roughness: 0.25 });
  // Fascia blu istituzionale lungo le pareti
  I.box(w, 0.18, 0.02, mat(0x1f4fa3, { roughness: 0.5 }), 0, 2.2, -d / 2 + 0.02);
  // Sportelli lungo la parete di fondo
  const COUNTERS = [
    { x: -8.4, n: 1, label: 'PRENOTAZIONE ESAMI', it: 'prenotare un esame di guida (sportello 1)', kind: 'book' },
    { x: -2.8, n: 2, label: 'PATENTI E DOCUMENTI', it: 'chiedere informazioni sulle patenti (sportello 2)', kind: 'info' },
    { x: 2.8, n: 3, label: 'ESAMI DI OGGI', it: 'sostenere l\'esame prenotato per oggi (sportello 3)', kind: 'exam' },
  ];
  for (const c of COUNTERS) {
    I.box(4.6, 1.1, 0.8, navy, c.x, 0.55, -d / 2 + 2.2, { solid: true, shadow: true });
    I.box(4.7, 0.05, 0.9, white, c.x, 1.125, -d / 2 + 2.2);
    I.box(4.6, 1.0, 0.03, glass, c.x, 1.65, -d / 2 + 2.25, { solid: true });
    I.box(0.05, 1.0, 0.05, steel, c.x - 2.3, 1.65, -d / 2 + 2.25);
    I.box(0.05, 1.0, 0.05, steel, c.x + 2.3, 1.65, -d / 2 + 2.25);
    // Fessura per i documenti e monitor dell'impiegato
    I.box(0.6, 0.06, 0.3, mat(0x9aa1a8, { metalness: 0.6 }), c.x, 1.16, -d / 2 + 2.45);
    I.box(0.55, 0.35, 0.04, mat(0x101418, { roughness: 0.3 }), c.x + 1.2, 1.45, -d / 2 + 1.95, { rotY: Math.PI + 0.3 });
    I.chair(c.x, -d / 2 + 1.15, 0, 0x2b2f36);
    I.npcSit({ skin: I.randomSkin(), shirt: [0xf0f2f5, 0x9fb7d9, 0xffffff][c.n % 3], pants: 0x23262b, sex: rng() < 0.5 ? 'm' : 'f', glasses: rng() < 0.4 }, c.x, -d / 2 + 1.2, 0, 0.48);
    I.sign(`${c.n} · ${c.label}`, '#ffffff', 3.6, 0.42, c.x, 2.75, -d / 2 + 0.04, 0, 'rgba(31,79,163,0.97)');
    I.interact(c.x, -d / 2 + 3.1, c.it, 'dmv', { kind: c.kind }, 1.5);
  }
  // Tabellone eliminacode
  I.sign('ORA SI SERVE · A 042 → SPORTELLO 1', '#ff5a3c', 5.2, 0.5, 6.6, 3.45, -d / 2 + 0.04, 0, 'rgba(8,8,10,0.97)');
  // Sala d'attesa: file di sedie rivolte agli sportelli
  for (let r = 0; r < 3; r++) {
    for (let k = 0; k < 6; k++) {
      const x = -8.2 + k * 1.0, z = 0.6 + r * 1.5;
      I.box(0.52, 0.06, 0.5, mat(0x1f4fa3, { roughness: 0.5 }), x, 0.46, z);
      I.box(0.52, 0.5, 0.05, mat(0x1f4fa3, { roughness: 0.5 }), x, 0.72, z + 0.23);
      I.box(0.05, 0.44, 0.05, steel, x, 0.22, z);
    }
    I.addBody(6.1, 0.9, 0.6, -5.7, 0.45, 0.6 + r * 1.5);
  }
  // Qualche persona in attesa
  for (const [x, z] of [[-7.2, 0.55], [-4.2, 2.05], [-6.2, 3.55]]) I.npcSit({ skin: I.randomSkin(), sex: rng() < 0.5 ? 'm' : 'f' }, x, z, Math.PI, 0.5);
  // Distributore dei numeri (eliminacode) vicino all'ingresso
  I.box(0.6, 1.4, 0.45, mat(0xd8dde3, { metalness: 0.3, roughness: 0.4 }), -10.2, 0.7, 5.6, { solid: true });
  I.box(0.4, 0.3, 0.02, new THREE.MeshBasicMaterial({ color: 0x7fd0ff }), -10.2, 1.15, 5.83);
  I.interact(-10.2, 6.4, 'prendere il numero (eliminacode)', 'dmv', { kind: 'ticket' }, 1.2);
  // Aula quiz vetrata a destra: 6 postazioni con monitor
  const qx0 = 5.2;
  I.box(0.06, h, 7.2, glass, qx0, h / 2, 3.2, { solid: true });
  I.box(0.08, h, 0.08, steel, qx0, h / 2, -0.4);
  I.box(0.08, h, 0.08, steel, qx0, h / 2, 6.8);
  I.sign('AULA QUIZ · ESAMI DI TEORIA', '#ffffff', 3.2, 0.36, qx0 - 0.05, 3.1, 3.2, -H2, 'rgba(31,79,163,0.97)');
  const desks = [];
  for (let r = 0; r < 2; r++) {
    for (let k = 0; k < 3; k++) {
      const x = 7.0 + k * 1.75, z = 1.2 + r * 2.6;
      I.box(1.4, 0.05, 0.7, white, x, 0.75, z, { solid: false });
      I.box(1.4, 0.73, 0.04, mat(0x9aa1a8, { metalness: 0.5 }), x, 0.37, z - 0.33);
      I.addBody(1.4, 0.78, 0.7, x, 0.39, z);
      I.box(0.5, 0.32, 0.04, mat(0x0b1220, { emissive: 0x2a64c8, emissiveIntensity: 0.6, roughness: 0.3 }), x, 1.05, z - 0.22);
      I.box(0.06, 0.16, 0.06, mat(0x22262b), x, 0.85, z - 0.24);
      I.chair(x, z + 0.62, Math.PI, 0x1f4fa3);
      desks.push({ x, z: z + 0.62, facing: Math.PI });
    }
  }
  I.dmvDesks = desks;
  // Manifesti dei segnali stradali e regole
  I.sign('LA SICUREZZA PRIMA DI TUTTO · CASCO E CINTURE', '#1b1b1d', 5.2, 0.42, -w / 2 + 0.04, 2.6, -1.5, H2, 'rgba(242,194,0,0.97)');
  I.sign('ORARI · LUN-SAB 8:00-18:00', '#ffffff', 3.4, 0.38, -w / 2 + 0.04, 3.2, 3.5, H2, 'rgba(31,79,163,0.97)');
  I.plant(-w / 2 + 0.8, -d / 2 + 0.8, 1.3);
  I.plant(w / 2 - 0.8, -d / 2 + 0.8, 1.3);
  I.calendar(-w / 2 + 0.03, 1.7, -4.5, H2);
  return { w, d, h };
}

/* =====================================================================
   Servizio: prenotazioni, teoria, prova pratica
   ===================================================================== */
const PRACTICE_TIPS = {
  slalom: 'Slalom: passa a zig-zag tra i birilli della corsia d\'andata.',
  turn: 'Inversione: gira attorno alla boa in fondo e torna indietro.',
  lane: 'Rientro: percorri il corridoio di birilli senza toccarli.',
  stop: 'Fermati dentro il riquadro STOP.',
};

export class DmvService {
  constructor(game) {
    this.game = game;
    this.exam = null; // prova pratica in corso
    this.quiz = null; // esame di teoria in corso
    this.panel = null;
    this.idleT = 0;
  }

  get site() {
    return this.game.world.dmv || null;
  }

  get L() {
    return this.game.state.licenses;
  }

  /* ---------- Calendario ---------- */
  dateText(day, long = true) {
    return formatDate(gameDate(this.game.character, day), long);
  }

  /** Giorno di chiusura: domeniche e festivi civili (le altre feste liturgiche in rosso sono giorni lavorativi). */
  closedOn(day) {
    const d = gameDate(this.game.character, day);
    if (d.getDay() === 0 || PUBLIC_HOLIDAYS.includes(`${d.getMonth() + 1}-${d.getDate()}`)) return true;
    const e = easterDate(d.getFullYear());
    const fromEaster = Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(e.getFullYear(), e.getMonth(), e.getDate())) / 86400000);
    return fromEaster === 0 || fromEaster === 1; // Pasqua e Lunedì dell'Angelo
  }

  isOpen() {
    const g = this.game;
    return !this.closedOn(g.day) && g.hour >= DMV_HOURS.open && g.hour < DMV_HOURS.close;
  }

  theoryValid(cat, day = this.game.day) {
    const t = this.L.theory[cat];
    return Number.isFinite(t) && day - t <= THEORY_VALID_DAYS;
  }

  feeFor(cat) {
    const full = LICENSE_FEES[cat];
    return this.theoryValid(cat) && this.L.failed[cat] != null ? Math.round(full * RETAKE_SHARE) : full;
  }

  /** Primo giorno prenotabile (oggi se c'è ancora tempo, mai il giorno di una bocciatura). */
  firstBookable(cat) {
    const g = this.game;
    let d = g.day;
    if (g.hour >= DMV_HOURS.lastExam - 0.5 || this.L.failed[cat] === g.day) d += 1;
    return d;
  }

  bookableDays(cat) {
    const out = [];
    const first = this.firstBookable(cat);
    for (let d = first; d < this.game.day + BOOK_AHEAD + 1 && out.length < BOOK_AHEAD; d++) if (!this.closedOn(d)) out.push(d);
    return out;
  }

  /** Prenotazioni scadute (giorno passato senza esame): si cancellano. */
  expire() {
    const L = this.L, g = this.game;
    let changed = false;
    for (const cat of Object.keys(L.bookings)) {
      const b = L.bookings[cat];
      if (!b || b.day < g.day || (b.day === g.day && g.hour >= DMV_HOURS.close)) {
        delete L.bookings[cat];
        changed = true;
        if (b) g.toast(`📅 Hai saltato l'esame della ${LICENSES[cat].name}: la prenotazione è scaduta.`, 3600);
      }
    }
    return changed;
  }

  /* ---------- Interazioni ---------- */
  interact(it) {
    const kind = (it.data && it.data.kind) || 'info';
    this.expire();
    if (kind === 'ticket') {
      audio.click();
      const n = 40 + Math.floor(Math.random() * 30);
      this.game.toast(`🎫 Numero A ${String(n).padStart(3, '0')}: attendi il tuo turno o vai direttamente allo sportello.`, 3000);
      return;
    }
    if (!this.isOpen()) {
      audio.error();
      this.game.dialogs.show({
        title: 'Motorizzazione Civile',
        body: `<p class="dlg-npc">«Sportelli chiusi.»</p><p>Orari: dal lunedì al sabato dalle ${DMV_HOURS.open}:00 alle ${DMV_HOURS.close}:00 (chiuso la domenica e nei giorni festivi).</p>`,
      });
      return;
    }
    if (kind === 'book') this.bookDialog();
    else if (kind === 'exam') this.examDialog();
    else this.infoDialog();
  }

  statusOf(cat) {
    const L = this.L, held = L.held[cat];
    if (held) return `<span class="ok">✔ Conseguita${held.auto ? ' (cod. 78: solo cambio automatico)' : ''}</span>`;
    const b = L.bookings[cat];
    if (b) return `<span class="ok">📅 Esame il ${esc(this.dateText(b.day))}</span>`;
    const parts = [];
    if (this.theoryValid(cat)) parts.push(`Teoria superata (valida fino al ${esc(this.dateText(L.theory[cat] + THEORY_VALID_DAYS, false))})`);
    if (L.failed[cat] === this.game.day) parts.push('<span class="warn">Bocciato oggi: si riprenota da domani</span>');
    return parts.join(' · ') || 'Da prenotare';
  }

  bookDialog(msg = '') {
    const g = this.game, dl = g.dialogs, L = this.L;
    const rows = LICENSE_ORDER.map((cat) => {
      const lic = LICENSES[cat];
      const held = !!L.held[cat], booked = !!L.bookings[cat];
      const needs = lic.needs && !L.held[lic.needs];
      const fee = this.feeFor(cat);
      const btn = held ? '<button class="btn-ghost small" disabled>Conseguita</button>'
        : booked ? `<button class="btn-ghost small" data-act="cancel" data-c="${cat}">Annulla</button>`
          : needs ? `<button class="btn-ghost small" disabled>Serve la ${esc(lic.needs)}</button>`
            : `<button class="btn-solid small" data-act="pick" data-c="${cat}">Prenota · ${formatMoney(fee)}</button>`;
      return `<div class="shop-row"><div class="shop-icon">${lic.icon}</div>
        <div class="shop-info"><b>${esc(lic.name)}</b><span>${esc(lic.allows)}</span>
        <span>Quiz: ${lic.quiz} domande, massimo ${lic.maxErr} errori · Prova pratica: ${esc(lic.exam)}</span><span>${this.statusOf(cat)}</span></div>${btn}</div>`;
    }).join('');
    dl.show({
      title: 'Sportello 1 · Prenotazione esami',
      subtitle: '«Buongiorno! Per quale patente vuole prenotare l\'esame?»',
      wide: true,
      body: `${msg}<div class="shop-list">${rows}</div>
        <p class="muted small">La tariffa comprende teoria e prova pratica. Se vieni bocciato alla prova pratica con la teoria ancora valida (${THEORY_VALID_DAYS} giorni) paghi la metà. Annullando una prenotazione ti viene restituito metà del pagamento.</p>`,
      handlers: {
        pick: (d) => this.pickDay(d.c),
        cancel: (d) => {
          const b = L.bookings[d.c];
          if (!b) return;
          const back = Math.round((b.paid || 0) / 2);
          delete L.bookings[d.c];
          if (back > 0) { g.state.cash += back; dl.refreshWallet(); }
          audio.click();
          this.bookDialog(`<p class="ok">Prenotazione annullata: ti restituiscono ${formatMoney(back)}.</p>`);
        },
      },
    });
  }

  pickDay(cat, gearbox = null, day = null, msg = '') {
    const g = this.game, dl = g.dialogs, L = this.L;
    const lic = LICENSES[cat];
    const days = this.bookableDays(cat);
    if (!days.length) { this.bookDialog('<p class="warn">Nessun giorno disponibile nella prossima settimana.</p>'); return; }
    const sel = day != null && days.includes(day) ? day : days[0];
    const gb = cat === 'AM' ? (gearbox || 'manual') : 'manual';
    const fee = this.feeFor(cat);
    const model = VEHICLE_MODELS[examModel(cat, gb)];
    const dayBtns = days.map((dd) => `<button class="${dd === sel ? 'btn-solid' : 'btn-ghost'} small" data-act="day" data-d="${dd}">${dd === g.day ? 'Oggi · ' : dd === g.day + 1 ? 'Domani · ' : ''}${esc(this.dateText(dd, false))}</button>`).join('');
    const gbHtml = cat === 'AM'
      ? `<div class="shop-section">Mezzo della prova pratica</div><div class="chips">
          <button class="${gb === 'manual' ? 'btn-solid' : 'btn-ghost'} small" data-act="gb" data-g="manual">Vespa Special 50 a marce</button>
          <button class="${gb === 'auto' ? 'btn-solid' : 'btn-ghost'} small" data-act="gb" data-g="auto">Vespa Primavera 50 automatica (cod. 78)</button></div>
          <p class="muted small">Con il mezzo automatico la patente AM vale solo per i ciclomotori senza marce (codice 78).</p>`
      : '';
    dl.show({
      title: `Prenotazione · ${lic.name}`,
      subtitle: 'Scegli il giorno dell\'esame (teoria e prova pratica nello stesso giorno).',
      wide: true,
      body: `${msg}<div class="shop-section">Giorno dell'esame</div><div class="chips wrap">${dayBtns}</div>${gbHtml}
        <div class="cc-receipt"><div class="cc-item"><span>Categoria</span><b>${esc(lic.name)}</b></div>
        <div class="cc-item"><span>Mezzo d'esame</span><b>${esc(model ? model.name : lic.exam)}</b></div>
        <div class="cc-item"><span>Giorno</span><b>${esc(this.dateText(sel))}</b></div>
        <div class="cc-item"><span>Orario</span><b>Dalle ${DMV_HOURS.open}:00 alle ${DMV_HOURS.lastExam}:00</b></div>
        <div class="cc-item"><span>Tariffa</span><b>${formatMoney(fee)}${fee < LICENSE_FEES[cat] ? ' (ripetizione della prova pratica)' : ''}</b></div></div>
        ${dl.payToggleHtml()}
        <div class="chips"><button class="btn-solid" data-act="confirm">Paga e prenota · ${formatMoney(fee)}</button><button class="btn-ghost" data-act="back">Indietro</button></div>`,
      handlers: {
        day: (d) => this.pickDay(cat, gb, Number(d.d)),
        gb: (d) => this.pickDay(cat, d.g, sel),
        pay: (d) => { dl.payMethod = d.m; this.pickDay(cat, gb, sel); },
        confirm: () => {
          if (!g.state.payWith(fee, dl.payMethod)) { audio.error(); this.pickDay(cat, gb, sel, '<p class="warn">Fondi insufficienti.</p>'); return; }
          audio.cash();
          audio.stamp();
          L.bookings[cat] = { day: sel, gearbox: gb, paid: fee, retake: fee < LICENSE_FEES[cat] };
          dl.refreshWallet();
          g.autosaver.saveNow();
          this.bookDialog(`<p class="ok">✔ Esame della ${esc(lic.name)} prenotato per ${esc(this.dateText(sel))}. Presentati allo sportello 3 entro le ${DMV_HOURS.lastExam}:00.</p>`);
        },
        back: () => this.bookDialog(),
      },
    });
  }

  infoDialog() {
    const g = this.game, L = this.L, c = g.character;
    const held = LICENSE_ORDER.filter((k) => L.held[k]);
    const rows = LICENSE_ORDER.map((cat) => `<div class="cc-item"><span>${LICENSES[cat].icon} ${esc(LICENSES[cat].name)}</span><b>${this.statusOf(cat)}</b></div>`).join('');
    g.dialogs.show({
      title: 'Sportello 2 · Patenti e documenti',
      subtitle: `«Buongiorno ${esc(c.name)}! Ecco la sua situazione.»`,
      wide: true,
      body: `<div class="cc-receipt">${rows}</div>
        <p>${held.length ? `Patenti conseguite: <b>${esc(licenseList(L.held))}</b>.` : 'Non hai ancora nessuna patente: bici e monopattini si guidano senza.'}</p>
        <p class="muted small">Puoi guidare anche senza patente, ma ai posti di blocco della polizia rischi il sequestro del mezzo, una multa di 2.000 €, una notte in carcere e −10 Aura. La patente B vale anche per i ciclomotori, le moto fino a 125cc e il quad; la A si prende dopo la A2.</p>`,
    });
  }

  /** Esame del giorno: teoria (se non è già valida) e poi prova pratica. */
  examDialog() {
    const g = this.game, dl = g.dialogs, L = this.L;
    const today = LICENSE_ORDER.filter((cat) => L.bookings[cat] && L.bookings[cat].day === g.day && !L.held[cat]);
    if (!today.length) {
      const list = LICENSE_ORDER.filter((cat) => L.bookings[cat]).map((cat) => `<li>${esc(LICENSES[cat].name)}: ${esc(this.dateText(L.bookings[cat].day))}</li>`).join('');
      dl.show({
        title: 'Sportello 3 · Esami di oggi',
        body: `<p class="dlg-npc">«Non risulta nessun esame prenotato per oggi a suo nome.»</p>${list ? `<p>I tuoi esami prenotati:</p><ul>${list}</ul>` : '<p>Prenota un esame allo sportello 1.</p>'}`,
      });
      return;
    }
    if (g.hour >= DMV_HOURS.lastExam) {
      dl.show({ title: 'Sportello 3 · Esami di oggi', body: `<p class="dlg-npc">«Mi dispiace, gli esami di oggi sono terminati alle ${DMV_HOURS.lastExam}:00.»</p>` });
      return;
    }
    const rows = today.map((cat) => {
      const valid = this.theoryValid(cat);
      return `<div class="shop-row"><div class="shop-icon">${LICENSES[cat].icon}</div>
        <div class="shop-info"><b>${esc(LICENSES[cat].name)}</b><span>${valid ? 'Teoria già superata: oggi solo la prova pratica.' : `Quiz di ${LICENSES[cat].quiz} domande vero/falso (massimo ${LICENSES[cat].maxErr} errori), poi la prova pratica.`}</span></div>
        <button class="btn-solid small" data-act="go" data-c="${cat}">${valid ? 'Prova pratica' : 'Inizia la teoria'}</button></div>`;
    }).join('');
    dl.show({
      title: 'Sportello 3 · Esami di oggi',
      subtitle: '«Mi mostri un documento, prego… Perfetto, possiamo cominciare.»',
      wide: true,
      body: `<div class="shop-list">${rows}</div>`,
      handlers: {
        go: (d) => {
          if (this.theoryValid(d.c)) this.beginPractical(d.c);
          else this.beginTheory(d.c);
        },
      },
    });
  }

  /* ---------- Teoria: quiz vero/falso alla postazione ---------- */
  beginTheory(cat) {
    const g = this.game, I = g.interior;
    const desks = (I && I.dmvDesks) || [];
    const desk = desks[Math.floor(Math.random() * desks.length)];
    g.dialogs.close();
    if (desk && I) {
      const O = I.group.position;
      g.player.setPhysicsEnabled(false);
      g.rig.firstPerson = false;
      const p = new THREE.Vector3(O.x + desk.x, O.y + 0.485 + 0.02 - g.player.mesh.userData.hipHeight, O.z + desk.z);
      g.player.setPose('sit', p, desk.facing);
      g.rig.yaw = desk.facing + Math.PI;
    }
    this.quiz = { cat, qs: buildTheory(cat), i: 0, answers: [], desk, started: g.elapsed };
    this.L.exams++;
    audio.click();
    this.renderQuiz();
  }

  renderQuiz() {
    const g = this.game, dl = g.dialogs, Q = this.quiz;
    if (!Q) return;
    const lic = LICENSES[Q.cat];
    const q = Q.qs[Q.i];
    const pct = Math.round((Q.i / Q.qs.length) * 100);
    const answer = (v) => {
      if (!this.quiz || this.quiz !== Q) return;
      Q.answers.push(v);
      audio.click();
      Q.i++;
      if (Q.i >= Q.qs.length) this.endTheory();
      else this.renderQuiz();
    };
    dl.show({
      title: `Esame di teoria · ${lic.name}`,
      subtitle: `Domanda ${Q.i + 1} di ${Q.qs.length} · massimo ${lic.maxErr} errori`,
      wide: true,
      locked: true,
      body: `<div class="dmv-quiz"><div class="dq-bar"><i style="width:${pct}%"></i></div>
        <p class="dq-q">${esc(q.q)}</p>
        <div class="dq-ans"><button class="dq-btn v" data-act="v"><b>V</b> VERO</button><button class="dq-btn f" data-act="f"><b>F</b> FALSO</button></div>
        <p class="muted small">Tasti V / F (oppure 1 / 2). Le risposte non si possono cambiare.</p></div>`,
      handlers: { v: () => answer(true), f: () => answer(false) },
      keyHandler: (e) => {
        const k = e.key.toLowerCase();
        if (k === 'v' || k === '1') { e.preventDefault(); answer(true); }
        else if (k === 'f' || k === '2') { e.preventDefault(); answer(false); }
      },
    });
  }

  endTheory() {
    const g = this.game, dl = g.dialogs, Q = this.quiz, L = this.L;
    this.quiz = null;
    const lic = LICENSES[Q.cat];
    const wrong = Q.qs.map((q, i) => ({ ...q, given: Q.answers[i] })).filter((q) => q.given !== q.a);
    const pass = wrong.length <= lic.maxErr;
    // La domanda in un elemento a parte: si traduce intera (un testo che inizia con « · » resterebbe in italiano)
    const list = wrong.map((q) => `<li><span class="warn">${q.given ? 'VERO' : 'FALSO'}</span> → corretta: <b>${q.a ? 'VERO' : 'FALSO'}</b> · <span>${esc(q.q)}</span></li>`).join('');
    if (pass) {
      L.theory[Q.cat] = g.day;
      audio.stamp();
      g.state.changeHappiness(4, `Teoria della ${lic.name} superata`);
    } else {
      L.failed[Q.cat] = g.day;
      delete L.bookings[Q.cat];
      audio.error();
      g.state.changeHappiness(-4, `Bocciato alla teoria della ${lic.name}`);
    }
    g.autosaver.saveNow();
    const stand = () => this.standFromDesk(Q.desk);
    dl.show({
      title: pass ? '✔ Teoria superata!' : '✖ Teoria non superata',
      subtitle: `${lic.name} · ${wrong.length} ${wrong.length === 1 ? 'errore' : 'errori'} su ${Q.qs.length} domande (massimo ${lic.maxErr})`,
      wide: true,
      locked: true,
      body: `${list ? `<ul class="dq-wrong">${list}</ul>` : '<p class="ok">Nessun errore: complimenti!</p>'}
        ${pass ? `<p>La teoria resta valida ${THEORY_VALID_DAYS} giorni. Ora la prova pratica nel piazzale con: <b>${esc(VEHICLE_MODELS[examModel(Q.cat, (L.bookings[Q.cat] || {}).gearbox)].name)}</b>.</p>`
          : '<p class="warn">Dovrai prenotare un nuovo esame allo sportello 1, a partire da domani.</p>'}
        <div class="chips">${pass ? '<button class="btn-solid" data-act="go">Vai alla prova pratica</button><button class="btn-ghost" data-act="later">Più tardi</button>' : '<button class="btn-solid" data-act="later">Alzati</button>'}</div>`,
      handlers: {
        go: () => { dl.close(); stand(); this.beginPractical(Q.cat); },
        later: () => {
          dl.close();
          stand();
          if (pass) g.toast(`La prova pratica ti aspetta: torna allo sportello 3 entro le ${DMV_HOURS.lastExam}:00.`, 3200);
        },
      },
    });
  }

  standFromDesk(desk) {
    const g = this.game;
    if (g.player.pose !== 'sit') return;
    g.player.setPose('auto');
    g.player.setPhysicsEnabled(true);
    if (desk && g.interior) {
      const O = g.interior.group.position;
      g.player.setPosition(O.x + desk.x, O.y + 0.1, O.z + desk.z + 0.7, desk.facing);
    }
  }

  /* ---------- Prova pratica nel piazzale ---------- */
  async beginPractical(cat) {
    const g = this.game, site = this.site, L = this.L;
    if (!site || this.exam || g.transitioning) return;
    g.dialogs.close();
    const b = L.bookings[cat] || { gearbox: 'manual' };
    const model = examModel(cat, b.gearbox);
    g.transitioning = true;
    await fadeTo(1, 0.8, '#000');
    if (g.disposed) return;
    g.leaveInteriorImmediate();
    site.setCourse(cat);
    const def = VEHICLE_MODELS[model];
    const v = g.vehicles.add({ model, color: def.colors[0], x: site.start.x, z: site.start.z, heading: site.start.heading, owner: 'exam' });
    // Mezzi a marce dell'esame: cambio manuale anche se nelle impostazioni hai l'automatico
    v.forceManual = !!def.gears;
    g.player.setPosition(site.start.x - 1.2, 0.3, site.start.z, 0);
    g.mountVehicle(v);
    g.rig.yaw = Math.PI;
    const ex = site.examiner;
    if (ex) {
      const p = W(OUT_X - 6, START.z + 2);
      ex.mesh.position.set(p.x, 0, p.z);
      ex.mesh.rotation.y = H2 * 0.6;
    }
    this.exam = {
      cat, v, t: 0, stage: 'slalom', idx: 0, lastLz: null, side: 0, turned: false, stopT: 0, done: false, msg: '',
      wide: site.course.wide, gearbox: b.gearbox,
    };
    this.showPanel();
    await fadeTo(0, 0.8);
    g.transitioning = false;
    audio.click();
    g.toast(`Prova pratica · ${LICENSES[cat].name}: slalom, inversione attorno alla boa, corridoio di birilli e STOP nel riquadro. Non toccare i birilli! (F = ritiro)`, 5200);
  }

  showPanel() {
    if (!this.panel) {
      const el = document.createElement('div');
      el.id = 'exam-panel';
      document.body.appendChild(el);
      this.panel = el;
    }
    this.panel.classList.remove('hidden');
    document.body.classList.add('dmv-exam');
    this.renderPanel();
  }

  renderPanel() {
    const E = this.exam;
    if (!E || !this.panel) return;
    const left = Math.max(0, EXAM_SECONDS - E.t);
    const steps = ['slalom', 'turn', 'lane', 'stop'];
    const names = { slalom: 'Slalom', turn: 'Inversione', lane: 'Corridoio', stop: 'STOP' };
    const at = steps.indexOf(E.stage);
    const html = `<div class="ep-head">🪪 <b>${esc(LICENSES[E.cat].name)}</b><span class="ep-time ${left < 20 ? 'warn' : ''}">${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}</span></div>
      <div class="ep-steps">${steps.map((s, i) => `<span class="${i < at ? 'ok' : i === at ? 'on' : ''}">${names[s]}</span>`).join('')}</div>
      <p class="ep-tip">${esc(E.done ? E.msg : PRACTICE_TIPS[E.stage])}</p>`;
    // Si riscrive solo quando cambia qualcosa (al massimo una volta al secondo per il tempo)
    if (html !== this.panelHtml) {
      this.panelHtml = html;
      this.panel.innerHTML = html;
    }
  }

  hidePanel() {
    if (this.panel) this.panel.classList.add('hidden');
    document.body.classList.remove('dmv-exam');
  }

  canMount(v) {
    return !!(this.exam && this.exam.v === v);
  }

  update(dt) {
    const g = this.game;
    const site = this.site;
    if (!site) return;
    // Birilli: cadono anche fuori dall'esame se ci passi sopra con un mezzo
    const drv = g.driving;
    if (drv && !g.interior && (!this.exam || this.exam.done)) {
      const hit = site.hitTest(drv);
      if (hit >= 0) {
        site.knock(hit, drv);
        this.idleT = 25;
      }
    }
    if (this.idleT > 0 && !this.exam) {
      this.idleT -= dt;
      if (this.idleT <= 0) site.resetCones();
    }
    const E = this.exam;
    if (!E || E.done || dt <= 0) return;
    E.t += dt;
    const v = E.v;
    if (g.driving !== v) { this.finish(false, 'Sei sceso dal mezzo: prova interrotta.'); return; }
    const p = v.body.position;
    const lc = L(p.x, p.z);
    const hit = site.hitTest(v);
    if (hit >= 0) { site.knock(hit, v); this.finish(false, 'Hai toccato un birillo: prova non superata.'); return; }
    if ((v.impact || 0) > 2.5 || v.fallen) { this.finish(false, 'Urto durante la prova: prova non superata.'); return; }
    if (lc.lx < YARD.x0 + 0.5 || lc.lx > YARD.x1 - 0.5 || lc.lz < YARD.z0 + 0.5 || lc.lz > YARD.z1 - 0.5) { this.finish(false, 'Sei uscito dal piazzale d\'esame.'); return; }
    if (E.t > EXAM_SECONDS) { this.finish(false, 'Tempo scaduto.'); return; }
    const C = site.course;
    if (E.stage === 'slalom') {
      // Ogni birillo dello slalom va superato dal lato opposto al precedente, restando nella corsia
      const target = C.slalom[E.idx];
      if (E.lastLz != null && E.lastLz < target && lc.lz >= target) {
        const side = Math.sign(lc.lx - OUT_X) || 1;
        if (Math.abs(lc.lx - OUT_X) > 4.5) { this.finish(false, 'Sei uscito dalla corsia dello slalom.'); return; }
        if (E.side && side === E.side) { this.finish(false, 'Slalom sbagliato: devi alternare i lati dei birilli.'); return; }
        E.side = side;
        E.idx++;
        audio.click();
        if (E.idx >= C.slalom.length) { E.stage = 'turn'; this.renderPanel(); }
      }
      if (lc.lz > C.slalom[C.slalom.length - 1] + 1 && E.stage === 'slalom') { this.finish(false, 'Slalom incompleto.'); return; }
    } else if (E.stage === 'turn') {
      if (lc.lz > TURN_Z + 1) E.turned = true;
      if (E.turned && lc.lx > (OUT_X + RET_X) / 2 + 2 && lc.lz < TURN_Z - 8) { E.stage = 'lane'; E.idx = 0; audio.click(); this.renderPanel(); }
    } else if (E.stage === 'lane') {
      const target = C.pairs[E.idx];
      if (E.lastLz != null && E.lastLz > target && lc.lz <= target) {
        if (Math.abs(lc.lx - RET_X) > C.half) { this.finish(false, 'Sei passato fuori dal corridoio di birilli.'); return; }
        E.idx++;
        audio.click();
        if (E.idx >= C.pairs.length) { E.stage = 'stop'; this.renderPanel(); }
      }
    } else if (E.stage === 'stop') {
      const s = C.stop;
      const inside = Math.abs(lc.lx - s.x) < s.hw - 0.15 && lc.lz > s.z0 && lc.lz < s.z1;
      if (inside && Math.abs(v.speed) < 0.4) {
        E.stopT += dt;
        if (E.stopT > 1.0) { this.finish(true, 'Fermo nel riquadro: prova superata!'); return; }
      } else E.stopT = 0;
      if (lc.lz < s.z0 - 4) { this.finish(false, 'Non ti sei fermato nel riquadro STOP.'); return; }
    }
    E.lastLz = lc.lz;
    this.renderPanel();
  }

  finish(pass, msg) {
    const g = this.game, E = this.exam, L = this.L;
    if (!E || E.done) return;
    E.done = true;
    E.msg = msg;
    this.renderPanel();
    const lic = LICENSES[E.cat];
    if (pass) {
      L.held[E.cat] = { day: g.day, auto: E.cat === 'AM' && E.gearbox === 'auto' };
      delete L.bookings[E.cat];
      delete L.failed[E.cat];
      L.passed++;
      g.state.syncLicenseCard();
      g.state.changeHappiness(15, `Hai preso la ${lic.name}!`);
      audio.cash();
      setTimeout(() => audio.stamp(), 500);
    } else {
      L.failed[E.cat] = g.day;
      delete L.bookings[E.cat];
      g.state.changeHappiness(-6, `Bocciato alla prova pratica della ${lic.name}`);
      audio.error();
    }
    g.autosaver.saveNow();
    const v = E.v;
    setTimeout(() => this.wrapUp(pass, msg, v), pass ? 1600 : 2200);
  }

  async wrapUp(pass, msg, v) {
    const g = this.game, site = this.site, E = this.exam;
    if (!E || g.disposed) return;
    while (g.transitioning) await new Promise((r) => setTimeout(r, 200));
    g.transitioning = true;
    await fadeTo(1, 0.7, '#000');
    if (g.disposed) return;
    if (g.driving === v) g.exitVehicle();
    g.vehicles.remove(v);
    this.exam = null;
    this.hidePanel();
    if (site) {
      site.resetCones();
      const ex = site.examiner;
      if (ex) {
        const bp = W(75.2, -47);
        ex.mesh.position.set(bp.x, 0, bp.z);
        ex.mesh.rotation.y = 0.6;
      }
      g.player.setPosition(site.exitSpot.x, 0.3, site.exitSpot.z, 0);
      g.rig.yaw = Math.PI;
    }
    await fadeTo(0, 0.7);
    g.transitioning = false;
    const lic = LICENSES[E.cat];
    const L2 = this.L;
    g.dialogs.show({
      title: pass ? `🎉 ${lic.name} conseguita!` : '✖ Prova pratica non superata',
      subtitle: esc(msg),
      body: pass
        ? `<div class="id-cards"><div class="idc lic"><div class="idc-head">🚘 <span>PATENTE DI GUIDA</span></div>
            <div class="idc-row"><span>Titolare</span><b data-notr>${esc(g.character.name)} ${esc(g.character.surname)}</b></div>
            <div class="idc-row"><span>Categorie</span><b>${esc(licenseList(L2.held))}</b></div>
            <div class="idc-row"><span>Rilasciata il</span><b data-notr>${esc(this.dateText(g.day, false))}</b></div></div></div>
            <p>L'esaminatore ti stringe la mano: «Complimenti, guidi bene! La patente è già nel tuo portafoglio.»</p>`
        : `<p>L'esaminatore scuote la testa: «Per oggi è andata così. Si eserciti e riprenoti allo sportello 1: potrà rifare l'esame da domani${this.theoryValid(E.cat) ? ', pagando solo la metà (la teoria resta valida)' : ''}.»</p>`,
    });
  }

  dispose() {
    if (this.exam && this.exam.v) {
      try { this.game.vehicles.remove(this.exam.v); } catch (e) { /* già rimosso */ }
    }
    this.exam = null;
    this.quiz = null;
    if (this.panel) { this.panel.remove(); this.panel = null; }
    document.body.classList.remove('dmv-exam');
    this.panelHtml = '';
  }
}

/* =====================================================================
   App «Patente» del telefono
   ===================================================================== */
export function licensePhoneHtml(g) {
  const L = g.state.licenses, c = g.character;
  const dmv = g.dmv;
  const date = (day, long = false) => formatDate(gameDate(c, day), long);
  let city = '';
  try { city = getCity(c.cityId).city; } catch (e) { city = ''; }
  const held = LICENSE_ORDER.filter((k) => L.held[k]);
  const heldHtml = held.length
    ? held.map((k) => `<div class="ph-row"><span class="ph-ri">${LICENSES[k].icon}</span><span class="ph-rt"><b>${esc(LICENSES[k].name)}${L.held[k].auto ? ' · cod. 78' : ''}</b><small>${L.held[k].legacy ? 'Già posseduta' : `Rilasciata il ${esc(date(L.held[k].day))}`}</small></span></div>`).join('')
    : '<p class="ph-empty">Nessuna patente: bici e monopattini si guidano senza.</p>';
  const booked = LICENSE_ORDER.filter((k) => L.bookings[k]);
  const bookedHtml = booked.length
    ? booked.map((k) => `<div class="ph-row"><span class="ph-ri">📅</span><span class="ph-rt"><b>${esc(LICENSES[k].name)}</b><small>${esc(date(L.bookings[k].day, true))} · ${esc(VEHICLE_MODELS[examModel(k, L.bookings[k].gearbox)].name)}</small></span></div>`).join('')
    : '<p class="ph-empty">Nessun esame prenotato.</p>';
  const theory = LICENSE_ORDER.filter((k) => !L.held[k] && dmv && dmv.theoryValid(k));
  return `<div class="ph-card"><b>🪪 Carta d'identità</b><small data-notr>${esc(c.name)} ${esc(c.surname)}${city ? ` · ${esc(city)}` : ''}</small></div>
    <div class="ph-sec">Patenti</div><div class="ph-list">${heldHtml}</div>
    <div class="ph-sec">Esami prenotati</div><div class="ph-list">${bookedHtml}</div>
    ${theory.length ? `<p class="ph-tip">Teoria valida: ${theory.map((k) => `<span>${esc(k)} fino al ${esc(date(L.theory[k] + THEORY_VALID_DAYS))}</span>`).join(', ')}.</p>` : ''}
    <p class="ph-tip">Esami sostenuti ${L.exams} · superati ${L.passed} · controlli ai posti di blocco ${L.checks} · sequestri ${L.seized}.</p>
    <p class="ph-tip">La Motorizzazione è appena fuori dalla circonvallazione est (🪪 sulla mappa): prenoti allo sportello 1 e il giorno dell'esame ti presenti allo sportello 3 entro le ${DMV_HOURS.lastExam}:00.</p>
    <button class="ph-btn" data-tb="app" data-s="map">🗺️ Apri la mappa</button>`;
}
