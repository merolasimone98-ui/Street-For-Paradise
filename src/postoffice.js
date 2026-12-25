// Ufficio postale «Poste Italiane»: la facciata sulla strada (vetrine, cassetta rossa delle lettere, orari, insegna a
// bandiera) e l'interno con tre sportelli, il casellario della corrispondenza, gli scaffali dei pacchi, la sala d'attesa,
// il distributore dei numeri e il totem per pagare a qualsiasi ora. Grafica di fantasia, nessun marchio reale.
// Solo disegno: il servizio di gioco è in post.js. Lo importa anche world.js, quindi qui non si importa niente che
// dipenda dal mondo. Coordinate dell'interno: ingresso a +Z, sportelli verso −Z.
import * as THREE from 'three';
import { PBR, PbrBatch, softBox, pillowGeometry, rod, boxUv, canvasTexture, prng } from './pbrtex.js';
import { BM, fitText, rr, panoramicGlass, frostedGlass } from './bigmat.js';
import { makePerson, HumanAnimator } from './characters.js';
import { pottedPlant, leafMaterial } from './foliage.js';
import { tr, getLanguage } from './i18n.js';

/** Orario degli sportelli (domeniche e festivi chiuso; il totem funziona sempre). */
export const POST_HOURS = [8, 20];
/** Centro dei tre sportelli lungo il bancone. */
export const POST_DESKS = [-4.7, 0, 4.7];

const BLUE = '#17366f', NAVY = '#0f2247', YELLOW = '#e9bb1c', H = Math.PI / 2;
const W = 15, D = 12, TOP = 3.7;
const CZ = -D / 2 + 3.2; // mezzeria del bancone
const FLOOR = 0.28; // pedana degli impiegati: seduti, guardano negli occhi chi sta in piedi
export const POST_STAND = CZ + 1.08; // dove sta chi è allo sportello

/** Busta stilizzata centrata in (x, y), larga s. */
function envelope(g, x, y, s, color, line) {
  const w = s, h = s * 0.66;
  g.fillStyle = color;
  rr(g, x - w / 2, y - h / 2, w, h, s * 0.05);
  g.fill();
  g.strokeStyle = line;
  g.lineWidth = s * 0.055;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(x - w * 0.44, y - h * 0.38);
  g.lineTo(x, y + h * 0.1);
  g.lineTo(x + w * 0.44, y - h * 0.38);
  g.stroke();
}

/** Pacco stilizzato. */
function parcel(g, x, y, s, color, line) {
  g.fillStyle = color;
  rr(g, x - s / 2, y - s * 0.42, s, s * 0.84, s * 0.05);
  g.fill();
  g.fillStyle = line;
  g.fillRect(x - s * 0.09, y - s * 0.42, s * 0.18, s * 0.84);
  g.fillRect(x - s * 0.5, y - s * 0.13, s, s * 0.05);
}

const art = (key, w, h, draw) => canvasTexture(`post:${key}|${getLanguage()}`, 0, draw, { srgb: true, w, h });

/** Ore scritte come sull'orario appeso. */
const hoursText = () => `${POST_HOURS[0]}:00 – ${POST_HOURS[1]}:00`;

/* =====================================================================
   Facciata
   ===================================================================== */
/** Vetrofania delle vetrine: a sinistra i servizi, a destra gli orari. */
const windowArt = (k) => art(`vetrina${k}`, 512, 512, (g, w, h) => {
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#5d6873');
  bg.addColorStop(1, '#2b323a');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  // La sala vista attraverso il vetro: lampade, bancone, casellario
  g.fillStyle = 'rgba(255,246,220,0.55)';
  for (let i = 0; i < 3; i++) g.fillRect(40 + i * 160, 34, 112, 12);
  g.fillStyle = '#7a6544';
  g.fillRect(60, 120, w - 120, 150);
  g.fillStyle = '#d8d0ba';
  for (let r = 0; r < 5; r++) for (let c = 0; c < 13; c++) if ((r * 7 + c * 5 + k) % 4) g.fillRect(68 + c * 29, 128 + r * 28, 20, 15);
  g.fillStyle = BLUE;
  g.fillRect(0, 300, w, 120);
  g.fillStyle = YELLOW;
  g.fillRect(0, 318, w, 12);
  // Pellicola sul vetro
  g.fillStyle = 'rgba(15,34,71,0.93)';
  g.fillRect(0, h - 176, w, 176);
  g.fillStyle = YELLOW;
  g.fillRect(0, h - 184, w, 8);
  if (k === 0) {
    envelope(g, 92, h - 88, 104, '#f2efe6', BLUE);
    parcel(g, 214, h - 88, 92, '#c99a5e', '#8a6236');
    fitText(g, tr('Lettere, pacchi,'), 280, h - 116, 214, 40, { color: '#f2efe6' });
    fitText(g, tr('pagamenti'), 280, h - 66, 214, 40, { color: YELLOW });
  } else {
    fitText(g, tr('Orario degli sportelli'), w / 2, h - 134, w - 50, 34, { color: '#f2efe6', align: 'center', weight: 500 });
    fitText(g, hoursText(), w / 2, h - 86, w - 50, 54, { color: YELLOW, align: 'center' });
    fitText(g, tr('Domeniche e festivi chiuso'), w / 2, h - 36, w - 50, 26, { color: '#cfd8e6', align: 'center', weight: 500 });
  }
});

/** Facciata: porta e insegna le mette già il mondo (buildShopFront); qui tutto il resto. x = centro della porta, bw = palazzo. */
export function dressPostFront(world, x, face, bw, y0) {
  const group = new THREE.Group(), b = new PbrBatch();
  const frame = PBR.plastic(0x17366f, { rough: 0.34, clear: 0.4 }), trim = PBR.plastic(0xd9ae1e, { rough: 0.4 }), red = PBR.plastic(0xb3141b, { rough: 0.3, clear: 0.7 }), black = PBR.plastic(0x15171a, { rough: 0.6 }), steel = PBR.metal(0xb9bfc4), white = PBR.plastic(0xd9d8d2, { rough: 0.45 });
  const Z = face;
  const ww = Math.min(2.5, bw / 2 - 2.5), wh = 2;
  if (ww >= 1.2) {
    const cy = y0 + 0.62 + wh / 2;
    for (const k of [0, 1]) {
      const cx = x + (k ? 1 : -1) * (2.3 + ww / 2), map = windowArt(k);
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), new THREE.MeshPhysicalMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.3, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03 }));
      pane.position.set(cx, cy, Z + 0.05);
      pane.receiveShadow = true;
      group.add(pane);
      for (const e of [-1, 1]) {
        b.add(frame, softBox(ww + 0.2, 0.1, 0.16, 0.012, 1), cx, cy + e * (wh / 2 + 0.05), Z + 0.08);
        b.add(frame, softBox(0.1, wh, 0.16, 0.012, 1), cx + e * (ww / 2 + 0.05), cy, Z + 0.08);
      }
      b.add(steel, new THREE.BoxGeometry(ww + 0.26, 0.035, 0.22), cx, cy - wh / 2 - 0.115, Z + 0.11);
      b.add(trim, new THREE.BoxGeometry(ww + 0.2, 0.05, 0.02), cx, cy + wh / 2 + 0.05, Z + 0.17);
    }
  }
  // Cassetta delle lettere: smalto rosso, tetto spiovente, due buche con lo sportellino, targhetta
  const bx = x - 1.66, by = y0 + 1.3;
  b.add(red, softBox(0.62, 0.66, 0.25, 0.022, 2), bx, by, Z + 0.135);
  b.add(red, softBox(0.67, 0.045, 0.32, 0.014, 2), bx, by + 0.352, Z + 0.16, 0.12);
  b.add(red, new THREE.BoxGeometry(0.012, 0.6, 0.012), bx, by - 0.01, Z + 0.262);
  for (const e of [-1, 1]) {
    b.add(black, softBox(0.23, 0.035, 0.02, 0.008, 1), bx + e * 0.15, by + 0.2, Z + 0.258);
    b.add(red, softBox(0.25, 0.05, 0.025, 0.01, 2), bx + e * 0.15, by + 0.235, Z + 0.27, -0.5);
    b.add(steel, rod(0.012, 0.012, 14), bx + e * 0.255, by - 0.12, Z + 0.264, H);
  }
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.2), new THREE.MeshStandardMaterial({
    roughness: 0.5, map: art('buca', 512, 197, (g, w, h) => {
      g.fillStyle = '#dcdad2'; g.fillRect(0, 0, w, h);
      envelope(g, 62, h * 0.5, 78, '#c8161d', '#dcdad2');
      fitText(g, tr('Lettere'), 124, h * 0.36, 370, 62, { color: '#a01118' });
      fitText(g, `${tr('Ritiro')} 10:00 · 17:00`, 124, h * 0.74, 370, 36, { color: '#2a2c30', weight: 500 });
    }),
  }));
  label.position.set(bx, by - 0.09, Z + 0.2625);
  group.add(label);
  b.add(white, softBox(0.7, 0.72, 0.02, 0.01, 1), bx, by, Z + 0.012);
  world.addStaticBox(bx, by, Z + 0.15, 0.32, 0.36, 0.15);
  // Insegna a bandiera con la busta, a due facce
  const blade = art('bandiera', 256, 256, (g, w) => {
    g.fillStyle = YELLOW; g.fillRect(0, 0, w, w);
    g.strokeStyle = BLUE; g.lineWidth = 14; g.strokeRect(7, 7, w - 14, w - 14);
    envelope(g, w / 2, w / 2, 158, BLUE, YELLOW);
  });
  const bm = new THREE.MeshStandardMaterial({ map: blade, emissive: 0xffffff, emissiveMap: blade, emissiveIntensity: 0.28, roughness: 0.4 });
  const side = Math.min(bw / 2 - 0.4, 3.05), panel = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.72, 0.72), [bm, bm, frame, frame, frame, frame]);
  panel.position.set(x + side, y0 + 3.7, Z + 0.62);
  panel.castShadow = true;
  group.add(panel);
  b.add(steel, new THREE.BoxGeometry(0.035, 0.035, 1), x + side, y0 + 4.09, Z + 0.5);
  b.add(steel, new THREE.BoxGeometry(0.16, 0.16, 0.03), x + side, y0 + 4.09, Z + 0.015);
  b.build(group);
  world.root.add(group);
  return group;
}

/* =====================================================================
   Interno
   ===================================================================== */
/** Impiegato seduto: guarda chi arriva, batte sulla tastiera, porge i fogli. */
class Clerk {
  constructor(I, look, x, z) {
    const p = this.person = makePerson({ hands: true, ...look });
    this.x = x;
    this.z = z;
    p.position.set(x, FLOOR + 0.52 - p.userData.hipHeight + 0.05, z);
    p.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    I.group.add(p);
    this.anim = new HumanAnimator(p);
    this.busy = 2 + Math.abs(x);
    this.gesture = null;
  }

  act(state, t) { this.gesture = { state, t }; }

  /** serving = sta parlando con te: ti guarda e fa solo i gesti che gli chiedi. */
  update(dt, at, serving) {
    let look = Math.atan2(at.x - this.x, at.z - this.z);
    if (Math.abs(look) > 1.5 || Math.hypot(at.x - this.x, at.z - this.z) > 7) look = 0;
    if (this.gesture && (this.gesture.t -= dt) <= 0) this.gesture = null;
    if (!this.gesture && !serving && (this.busy -= dt) <= 0) { this.act('type', 3 + Math.random() * 5); this.busy = 9 + Math.random() * 14; }
    this.anim.update(dt, { speed: 0, state: this.gesture ? this.gesture.state : 'sit', look: this.gesture && !serving ? 0 : THREE.MathUtils.clamp(look, -0.9, 0.9) });
  }
}

/** Tabellone dei numeri: si ridisegna solo quando cambia la chiamata. */
class Board {
  constructor(I, x, y, z) {
    const c = this.c = document.createElement('canvas');
    c.width = 512;
    c.height = 192;
    this.tex = new THREE.CanvasTexture(c);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshStandardMaterial({ color: 0x050607, roughness: 0.25, emissive: 0xffffff, emissiveMap: this.tex, emissiveIntensity: 0.95 });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.76, 0.66), mat);
    m.position.set(x, y, z);
    I.group.add(m);
  }

  set(num, desk) {
    const g = this.c.getContext('2d'), { width: w, height: h } = this.c;
    g.fillStyle = '#06080c';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#7f8a99';
    g.textBaseline = 'middle';
    fitText(g, tr('Numero'), 26, 38, 220, 30, { color: '#8e99a8', weight: 500 });
    fitText(g, tr('Sportello'), 316, 38, 180, 30, { color: '#8e99a8', weight: 500 });
    fitText(g, num, 26, 122, 250, 112, { color: '#ffb62e' });
    fitText(g, String(desk), 316, 122, 120, 112, { color: '#ffb62e' });
    g.fillStyle = '#2a313c';
    g.fillRect(288, 26, 3, h - 52);
    this.tex.needsUpdate = true;
  }
}

export function buildPostOffice(I) {
  const rnd = prng(4417), G = I.group, b = new PbrBatch(), K = { uv: 'keep' };
  const M = {
    floor: BM.terrazzo(0xc9c7c0, 'postF'), wall: BM.plaster(0xd9dcdc, { key: 'postW' }), ceil: BM.ceiling(0xcbccc8, { key: 'postC' }),
    blue: PBR.plastic(0x17366f, { rough: 0.36, clear: 0.35 }), yellow: PBR.plastic(0xcfa21a, { rough: 0.42 }), top: PBR.plastic(0xc9c8c2, { rough: 0.24, clear: 0.3 }), dark: PBR.plastic(0x1d2126, { rough: 0.55 }),
    steel: PBR.metal(0xb7bdc2), wood: PBR.wood(0xc79b66, { rough: 0.5, rep: 0.7 }), oak: PBR.wood(0xd9b988, { rough: 0.46, rep: 0.8 }), paper: PBR.paper(0xd8d5ca), rubber: PBR.rubber(0x202225), seat: PBR.plastic(0x1f4b93, { rough: 0.4 }),
    red: PBR.plastic(0xb3141b, { rough: 0.32, clear: 0.5 }), soil: BM.paint(0x2c211a, { rough: 0.95 }), stem: BM.paint(0x6b5a3c, { rough: 0.8 }), sack: PBR.fabric(0xb9a987, { rough: 0.95, rep: 9 }), black: PBR.plastic(0x101215, { rough: 0.35 }), glass: panoramicGlass({ tint: 0xcfe0e6, opacity: 0.1, reflect: 0.28 }), frost: frostedGlass(0xd7e2e8, 0.5),
  };
  M.floor.roughness = 0.5;
  if (M.floor.clearcoat) { M.floor.clearcoat = 0.22; M.floor.clearcoatRoughness = 0.32; }
  I.room({ w: W, d: D, h: TOP, floorMat: M.floor, wallMat: M.wall, ceilMat: M.ceil, trim: 0x17366f });
  for (const m of G.children) if (m.isMesh && (m.material === M.floor || m.material === M.wall || m.material === M.ceil)) boxUv(m.geometry); // disegni in metri
  I.ambient(0xf7f4ec, 0x8c887e, 0.95);
  for (const [x, z] of [[-4.6, -0.6], [4.6, -0.6], [0, 2.9]]) I.light(x, 2.4, z, 0xfff3df, 8.5, { fixture: 'none', shadow: x === 0 }); // lontane dal soffitto: niente macchie bruciate
  const led = BM.led(0xfff4e2, 1.05);
  for (const x of [-5.4, -1.8, 1.8, 5.4]) for (const z of [-4.6, -0.8, 2.8]) b.add(led, new THREE.BoxGeometry(1.18, 0.02, 0.58), x, TOP - 0.006, z);
  const box = (m, w, h, d, x, y, z, r = 0, ry = 0) => b.add(m, r ? softBox(w, h, d, r, 2) : new THREE.BoxGeometry(w, h, d), x, y, z, 0, ry);
  const plate = (tex, w, h, x, y, z, ry = 0, o = {}) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, ...(o.lit ? { emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: o.lit } : {}) }));
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.receiveShadow = true;
    G.add(m);
    return m;
  };

  /* ---------- Bancone con tre sportelli ---------- */
  const LX = W / 2 - 0.02;
  box(M.dark, LX * 2, 0.1, 0.56, 0, 0.05, CZ);
  box(M.blue, LX * 2, 0.92, 0.62, 0, 0.56, CZ);
  box(M.yellow, LX * 2, 0.11, 0.014, 0, 0.86, CZ + 0.316);
  box(M.top, LX * 2, 0.045, 0.82, 0, 1.043, CZ + 0.03, 0.016);
  I.addBody(LX * 2, 1.07, 0.8, 0, 0.535, CZ);
  I.addBody(LX * 2, 1.4, 0.06, 0, 1.75, CZ + 0.02);
  box(M.dark, LX * 2, FLOOR, 2.75, 0, FLOOR / 2, CZ - 0.31 - 1.375); // pedana degli impiegati
  const beam = art('fascia', 2048, 96, (g, w, h) => { g.fillStyle = NAVY; g.fillRect(0, 0, w, h); g.fillStyle = YELLOW; g.fillRect(0, h - 10, w, 10); });
  box(M.blue, LX * 2, 0.5, 0.34, 0, 2.83, CZ + 0.02);
  plate(beam, LX * 2, 0.5, 0, 2.83, CZ + 0.195, 0);
  const SERVICES = ['Multe e pagamenti', 'Multe e pagamenti', 'Pacchi e lettere'];
  POST_DESKS.forEach((x, i) => {
    // Vetro con la fessura in basso, montanti e divisori
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 1.34), M.glass);
    pane.position.set(x, 1.9, CZ + 0.02);
    pane.renderOrder = 2;
    G.add(pane);
    box(M.steel, 4.6, 0.025, 0.035, x, 1.235, CZ + 0.02);
    for (const e of [-1, 1]) box(M.steel, 0.04, 1.54, 0.05, x + e * 2.3, 1.82, CZ + 0.02);
    if (i) { // divisorio satinato tra uno sportello e l'altro
      const sx = x - 2.35, fr = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.8), M.frost);
      fr.position.set(sx, 1.47, CZ + 0.62);
      fr.rotation.y = H;
      G.add(fr);
      box(M.steel, 0.03, 0.03, 0.6, sx, 1.88, CZ + 0.62);
      box(M.steel, 0.03, 1.9, 0.03, sx, 0.95, CZ + 0.9);
      I.addBody(0.08, 1.9, 0.6, sx, 0.95, CZ + 0.62);
    }
    // Numero dello sportello
    const sign = art(`sportello${i}`, 640, 112, (g, w, h) => {
      g.fillStyle = NAVY; g.fillRect(0, 0, w, h);
      g.fillStyle = YELLOW; g.beginPath(); g.arc(h / 2 + 6, h / 2, h * 0.4, 0, 7); g.fill();
      fitText(g, String(i + 1), h / 2 + 6, h / 2 + 4, h, 74, { color: NAVY, align: 'center', weight: 700 });
      fitText(g, tr(SERVICES[i]), h + 26, h / 2 + 3, w - h - 44, 50, { color: '#eef1f6', weight: 500 });
    });
    plate(sign, 2.5, 0.4375, x, 2.84, CZ + 0.2, 0, { lit: 0.35 });
    // Lato cliente: lettore delle carte, penna con la catenella, moduli
    b.add(M.black, softBox(0.085, 0.028, 0.17, 0.01, 2), x + 0.62, 1.1, CZ + 0.24, 0.5, -0.25);
    b.add(M.steel, softBox(0.06, 0.004, 0.05, 0.002, 1), x + 0.608, 1.125, CZ + 0.205, 0.5, -0.25);
    b.add(M.dark, rod(0.02, 0.05, 16), x - 0.74, 1.09, CZ + 0.27);
    b.add(M.blue, rod(0.005, 0.14, 8), x - 0.735, 1.15, CZ + 0.27, 0.25, 0, 0.18);
    for (let k = 0; k < 3; k++) box(M.paper, 0.15, 0.006, 0.21, x - 1.15 + k * 0.01, 1.07 + k * 0.006, CZ + 0.22 - k * 0.006, 0, 0.1 + k * 0.05);
    // Lato impiegato: monitor, tastiera, timbro e tampone, stampante
    b.add(M.black, softBox(0.52, 0.32, 0.03, 0.01, 2), x + 0.98, 1.36, CZ - 0.16, -0.06, Math.PI - 0.55);
    b.add(M.black, rod(0.018, 0.16, 12), x + 0.98, 1.14, CZ - 0.18);
    box(M.black, 0.42, 0.016, 0.14, x, 1.078, CZ - 0.22, 0.005);
    b.add(M.wood, new THREE.LatheGeometry([[0, 0], [0.026, 0], [0.026, 0.016], [0.011, 0.028], [0.012, 0.06], [0.019, 0.078], [0.012, 0.095], [0, 0.098]].map(([r, y]) => new THREE.Vector2(r, y)), 18), x - 0.46, 1.066, CZ - 0.12);
    box(M.dark, 0.13, 0.018, 0.09, x - 0.62, 1.075, CZ - 0.13, 0.006);
    box(M.dark, 0.46, 0.28, 0.4, x - 1.35, 1.205, CZ - 0.12, 0.02);
    box(M.paper, 0.24, 0.004, 0.1, x - 1.35, 1.24, CZ + 0.1, 0, 0);
    if (i === 2) { // bilancia dei pacchi con un pacco sopra
      box(M.steel, 0.42, 0.05, 0.36, x - 1.75, 1.09, CZ + 0.14, 0.012);
      box(M.black, 0.14, 0.08, 0.04, x - 1.75, 1.13, CZ + 0.345, 0.008);
    }
    // Sedia girevole
    box(M.rubber, 0.46, 0.08, 0.44, x, FLOOR + 0.46, CZ - 0.86, 0.03);
    b.add(M.rubber, softBox(0.44, 0.5, 0.06, 0.03, 2), x, FLOOR + 0.82, CZ - 1.11, 0.1);
    b.add(M.steel, rod(0.025, 0.36, 12), x, FLOOR + 0.24, CZ - 0.86);
    b.add(M.dark, new THREE.CylinderGeometry(0.05, 0.25, 0.05, 5), x, FLOOR + 0.045, CZ - 0.86);
  });

  /* ---------- Dietro il bancone ---------- */
  const BZ = -D / 2;
  box(M.blue, W - 0.04, 0.16, 0.012, 0, 2.62, BZ + 0.012);
  box(M.yellow, W - 0.04, 0.035, 0.014, 0, 2.52, BZ + 0.013);
  // Casellario: celle di legno con la corrispondenza da smistare
  const cw = 5.2, ch = 1.55, nx = 16, ny = 6, cy0 = FLOOR + 0.78, cz = BZ + 0.2;
  box(M.oak, cw + 0.08, 0.72, 0.4, 0, FLOOR + 0.36, cz + 0.01);
  for (let k = 0; k < 6; k++) { box(M.wood, cw / 6 - 0.03, 0.6, 0.014, -cw / 2 + (k + 0.5) * (cw / 6), FLOOR + 0.36, cz + 0.217); box(M.steel, 0.1, 0.012, 0.02, -cw / 2 + (k + 0.5) * (cw / 6), FLOOR + 0.6, cz + 0.235); }
  box(M.dark, cw, ch, 0.01, 0, cy0 + ch / 2, BZ + 0.014);
  for (let i = 0; i <= nx; i++) box(M.oak, 0.016, ch, 0.32, -cw / 2 + (i * cw) / nx, cy0 + ch / 2, cz - 0.02);
  for (let j = 0; j <= ny; j++) box(M.oak, cw + 0.016, 0.016, 0.32, 0, cy0 + (j * ch) / ny, cz - 0.02);
  const letters = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const n = Math.floor(rnd() * 4.2);
    for (let k = 0; k < n; k++) letters.push([-cw / 2 + ((i + 0.5) * cw) / nx + (rnd() - 0.5) * 0.05, cy0 + (j * ch) / ny + 0.016 + k * 0.022 + 0.008, cz + 0.02 + rnd() * 0.09, (rnd() - 0.5) * 0.16]);
  }
  const env = new THREE.InstancedMesh(new THREE.BoxGeometry(0.24, 0.012, 0.17), PBR.paper(0xffffff), letters.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), col = new THREE.Color();
  letters.forEach(([x, y, z, a], i) => { env.setMatrixAt(i, m4.compose(v.set(x, y, z), q.setFromAxisAngle(up, a), s)); env.setColorAt(i, col.setHex([0xcfccc1, 0xc9b98e, 0xd6d3ca, 0xb8c3d1, 0xb98f5e][Math.floor(rnd() * 5)])); });
  env.receiveShadow = true;
  G.add(env);
  // Scaffali dei pacchi ai due lati
  const kraft = art('cartone', 256, 256, (g, w, h, r) => {
    g.fillStyle = '#b98a55'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '90,58,28' : '226,184,128'},${0.05 + r() * 0.09})`; g.fillRect(r() * w, r() * h, 1 + r() * 16, 1); }
    g.fillStyle = 'rgba(214,180,128,0.85)'; g.fillRect(w * 0.44, 0, w * 0.12, h);
    g.strokeStyle = 'rgba(110,74,38,0.5)'; g.strokeRect(w * 0.44, -2, w * 0.12, h + 4);
    g.fillStyle = '#d6d3ca'; g.fillRect(w * 0.6, h * 0.56, w * 0.32, h * 0.26);
    g.fillStyle = '#2a2c30'; for (let i = 0; i < 16; i++) g.fillRect(w * 0.63 + i * 4.6, h * 0.6, 1 + r() * 3, h * 0.08);
    g.fillStyle = '#6b6f76'; for (let i = 0; i < 3; i++) g.fillRect(w * 0.63, h * (0.71 + i * 0.03), w * (0.24 - i * 0.05), 2);
  });
  const boxes = [];
  for (const e of [-1, 1]) {
    const x0 = e < 0 ? -7.2 : 3.5, x1 = e < 0 ? -3.4 : 6; // a destra resta il posto per la porta di servizio
    for (const x of [x0, (x0 + x1) / 2, x1]) for (const z of [BZ + 0.08, BZ + 0.56]) box(M.steel, 0.04, 2.1, 0.04, x, FLOOR + 1.05, z);
    for (let k = 0; k < 4; k++) {
      const y = FLOOR + 0.16 + k * 0.56;
      box(M.steel, x1 - x0 + 0.04, 0.03, 0.52, (x0 + x1) / 2, y, BZ + 0.32);
      for (let x = x0 + 0.1; x < x1 - 0.25;) {
        const w = 0.24 + rnd() * 0.36, h = 0.14 + rnd() * 0.28, dd = 0.24 + rnd() * 0.18;
        if (x + w > x1 - 0.06) break;
        if (rnd() < 0.82) boxes.push([x + w / 2, y + 0.015 + h / 2, BZ + 0.33, w, h, dd, (rnd() - 0.5) * 0.12]);
        x += w + 0.03 + rnd() * 0.1;
      }
    }
  }
  boxes.push([POST_DESKS[2] - 1.75, 1.115 + 0.11, CZ + 0.14, 0.34, 0.22, 0.28, 0.15], [6.2, FLOOR + 0.17, CZ - 1.7, 0.5, 0.34, 0.42, 0.3], [6.3, FLOOR + 0.46, CZ - 1.72, 0.36, 0.24, 0.3, -0.2]);
  const crates = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ map: kraft, roughness: 0.88 }), boxes.length);
  boxes.forEach(([x, y, z, w, h, dd, a], i) => { crates.setMatrixAt(i, m4.compose(v.set(x, y, z), q.setFromAxisAngle(up, a), s.set(w, h, dd))); const t = 0.82 + rnd() * 0.18; crates.setColorAt(i, col.setRGB(t, t * (0.97 + rnd() * 0.03), t)); });
  s.set(1, 1, 1);
  crates.castShadow = crates.receiveShadow = true;
  G.add(crates);
  // Sacchi di iuta della posta in partenza e porta di servizio
  for (const [x, z, k] of [[-6.6, CZ - 1.35, 1], [-6.05, CZ - 1.7, 0.86]]) {
    b.add(M.sack, new THREE.LatheGeometry([[0, 0], [0.24, 0.01], [0.3, 0.12], [0.31, 0.34], [0.25, 0.56], [0.1, 0.66], [0.08, 0.7], [0.13, 0.76], [0.11, 0.78], [0, 0.77]].map(([r, y]) => new THREE.Vector2(r * k, y * k)), 22), x, FLOOR, z, 0, x);
    b.add(M.wood, new THREE.TorusGeometry(0.085 * k, 0.012, 8, 20), x, FLOOR + 0.69 * k, z, H);
  }
  box(M.blue, 0.94, 2.06, 0.05, 6.72, FLOOR + 1.03, BZ + 0.03, 0.01);
  for (const e of [-1, 1]) box(M.steel, 0.06, 2.14, 0.08, 6.72 + e * 0.5, FLOOR + 1.07, BZ + 0.04);
  box(M.steel, 1.06, 0.06, 0.08, 6.72, FLOOR + 2.13, BZ + 0.04);
  box(M.steel, 0.14, 0.03, 0.05, 6.4, FLOOR + 1.02, BZ + 0.08, 0.008);

  /* ---------- Sala ---------- */
  // Sedute su barra: due file rivolte agli sportelli
  for (const z of [0.95, 2.55]) {
    const x0 = -6.55, n = 5;
    box(M.steel, n * 0.6, 0.05, 0.07, x0 + n * 0.3, 0.36, z);
    for (const x of [x0 + 0.45, x0 + n * 0.6 - 0.45]) { box(M.steel, 0.06, 0.34, 0.06, x, 0.18, z); box(M.steel, 0.08, 0.03, 0.5, x, 0.016, z, 0.008); }
    for (let i = 0; i < n; i++) {
      const x = x0 + 0.3 + i * 0.6;
      b.add(M.seat, softBox(0.5, 0.05, 0.46, 0.022, 2), x, 0.43, z, -0.04);
      b.add(M.seat, softBox(0.5, 0.46, 0.045, 0.02, 2), x, 0.7, z + 0.245, 0.16);
    }
    I.addBody(n * 0.6, 0.95, 0.58, x0 + n * 0.3, 0.475, z + 0.05);
  }
  I.npcSit({ sex: 'f', skin: I.randomSkin(), glasses: true }, -6.25, 0.93, Math.PI, 0.46);
  I.npcSit({ sex: 'm', skin: I.randomSkin() }, -4.45, 2.53, Math.PI, 0.46);
  // Scrittoio alto con le penne alla catenella e i moduli, bacheca sopra
  box(M.oak, 0.46, 0.05, 2.5, W / 2 - 0.24, 1.04, 0.7, 0.012);
  box(M.blue, 0.05, 1, 2.3, W / 2 - 0.06, 0.52, 0.7);
  for (const z of [-0.4, 1.8]) box(M.steel, 0.4, 1.02, 0.04, W / 2 - 0.24, 0.51, z);
  I.addBody(0.48, 1.07, 2.5, W / 2 - 0.24, 0.535, 0.7);
  for (const z of [0, 0.75, 1.5]) {
    b.add(M.dark, rod(0.022, 0.03, 16), W / 2 - 0.13, 1.08, z);
    b.add(M.blue, rod(0.005, 0.14, 8), W / 2 - 0.15, 1.14, z, 0, 0, 0.3);
    box(M.paper, 0.21, 0.012, 0.15, W / 2 - 0.31, 1.071, z + 0.18, 0, 0.1);
  }
  plate(art('avviso', 640, 460, (g, w, h) => {
    g.fillStyle = '#d5d6d2'; g.fillRect(0, 0, w, h);
    g.fillStyle = BLUE; g.fillRect(0, 0, w, 96); g.fillStyle = YELLOW; g.fillRect(0, 96, w, 8);
    fitText(g, tr('Hai preso una multa?'), 30, 51, w - 60, 54, { color: '#eef1f6' });
    const rows = [['5', tr('Entro 5 giorni paghi il 30% in meno.')], ['15', tr('Entro 15 giorni paghi l\'importo intero.')], ['+', tr('Dopo, l\'importo aumenta della metà.')]];
    rows.forEach(([n, t], i) => {
      const y = 170 + i * 100;
      g.fillStyle = i === 2 ? '#a01118' : BLUE; g.beginPath(); g.arc(74, y, 38, 0, 7); g.fill();
      fitText(g, n, 74, y + 3, 60, 46, { color: '#eef1f6', align: 'center' });
      fitText(g, t, 134, y + 2, w - 160, 36, { color: '#22262c', weight: 500 });
    });
  }), 1.6, 1.15, W / 2 - 0.024, 1.95, 0.7, -H);
  box(M.steel, 0.02, 1.21, 1.66, W / 2 - 0.011, 1.95, 0.7);
  // Orari accanto all'ingresso
  plate(art('orari', 420, 420, (g, w, h) => {
    g.fillStyle = BLUE; g.fillRect(0, 0, w, h); g.fillStyle = YELLOW; g.fillRect(0, h - 14, w, 14);
    envelope(g, w / 2, 84, 116, '#eef1f6', BLUE);
    fitText(g, tr('Orario degli sportelli'), w / 2, 176, w - 40, 34, { color: '#cfd8e6', align: 'center', weight: 500 });
    fitText(g, hoursText(), w / 2, 238, w - 40, 62, { color: YELLOW, align: 'center' });
    fitText(g, tr('Domeniche e festivi chiuso'), w / 2, 302, w - 40, 28, { color: '#eef1f6', align: 'center', weight: 500 });
    fitText(g, tr('Totem sempre aperto'), w / 2, 352, w - 40, 28, { color: '#cfd8e6', align: 'center', weight: 500 });
  }), 0.9, 0.9, -2.2, 1.75, D / 2 - 0.012, Math.PI);
  // Totem per pagare con la carta, a ogni ora
  const TX = W / 2 - 0.34, TZ = 3.75;
  box(M.blue, 0.5, 1.5, 0.72, TX, 0.75, TZ, 0.03);
  box(M.dark, 0.54, 0.08, 0.78, TX, 0.04, TZ, 0.01);
  b.add(M.yellow, softBox(0.52, 0.3, 0.74, 0.03, 2), TX, 1.66, TZ);
  b.add(M.black, softBox(0.03, 0.44, 0.54, 0.012, 2), TX - 0.277, 1.2, TZ, 0, 0, -0.12);
  box(M.steel, 0.012, 0.09, 0.2, TX - 0.253, 0.86, TZ - 0.14);
  box(M.black, 0.014, 0.012, 0.09, TX - 0.256, 0.86, TZ - 0.14);
  box(M.steel, 0.012, 0.12, 0.14, TX - 0.253, 0.86, TZ + 0.15);
  I.addBody(0.54, 1.8, 0.78, TX, 0.9, TZ);
  const screen = plate(art('totem', 512, 400, (g, w, h) => {
    g.fillStyle = NAVY; g.fillRect(0, 0, w, h);
    g.fillStyle = YELLOW; g.fillRect(0, 0, w, 70);
    fitText(g, tr('Totem automatico'), 24, 38, w - 48, 40, { color: NAVY });
    envelope(g, w / 2, 178, 170, '#eef1f6', NAVY);
    fitText(g, tr('Multe e pagamenti'), w / 2, 284, w - 50, 44, { color: '#eef1f6', align: 'center' });
    fitText(g, tr('Solo carta, 24 ore su 24'), w / 2, 344, w - 50, 34, { color: YELLOW, align: 'center', weight: 500 });
  }), 0.48, 0.375, TX - 0.295, 1.2, TZ, 0, { lit: 0.7 });
  screen.rotation.set(0, -H, 0);
  screen.rotateX(-0.12);
  // Distributore dei numeri
  const NX = 2.35, NZ = 3.5;
  box(M.steel, 0.34, 0.02, 0.34, NX, 0.01, NZ, 0.006);
  b.add(M.steel, rod(0.035, 1, 16), NX, 0.52, NZ);
  box(M.red, 0.3, 0.4, 0.2, NX, 1.2, NZ, 0.03);
  box(M.paper, 0.07, 0.1, 0.004, NX, 1.05, NZ + 0.106);
  I.addBody(0.32, 1.4, 0.24, NX, 0.7, NZ);
  plate(art('numeri', 200, 200, (g, w, h) => {
    g.fillStyle = '#b3141b'; g.fillRect(0, 0, w, h);
    fitText(g, tr('Prendi il numero'), w / 2, 44, w - 20, 30, { color: '#eee9e0', align: 'center' });
    g.fillStyle = '#eee9e0'; rr(g, 56, 74, 88, 104, 8); g.fill();
    fitText(g, 'A', w / 2, 128, 80, 84, { color: '#b3141b', align: 'center' });
  }), 0.22, 0.22, NX, 1.27, NZ + 0.1025);
  // Espositore girevole delle cartoline
  const rack = new THREE.Group(), rb = new PbrBatch();
  rb.add(M.steel, rod(0.018, 1.6, 12), 0, 0.82, 0);
  rb.add(M.steel, new THREE.CylinderGeometry(0.2, 0.24, 0.03, 28), 0, 0.02, 0);
  const cards = new THREE.InstancedMesh(new THREE.BoxGeometry(0.15, 0.105, 0.004), new THREE.MeshStandardMaterial({ roughness: 0.42, map: art('cartolina', 128, 90, (g, w, h) => { const k = g.createLinearGradient(0, 0, 0, h); k.addColorStop(0, '#dfe7ee'); k.addColorStop(0.55, '#c9c3a8'); k.addColorStop(1, '#8f8f86'); g.fillStyle = k; g.fillRect(0, 0, w, h); g.fillStyle = '#6d6f73'; g.beginPath(); g.moveTo(0, 60); g.lineTo(40, 34); g.lineTo(76, 58); g.lineTo(104, 42); g.lineTo(w, 60); g.lineTo(w, h); g.lineTo(0, h); g.fill(); g.strokeStyle = '#eceae2'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6); }) }), 48);
  for (let i = 0; i < 48; i++) {
    const a = (i % 8) * (Math.PI / 4), y = 0.72 + Math.floor(i / 8) * 0.145;
    cards.setMatrixAt(i, m4.compose(v.set(Math.sin(a) * 0.17, y, Math.cos(a) * 0.17), q.setFromEuler(new THREE.Euler(-0.18, a, 0, 'YXZ')), s));
    cards.setColorAt(i, col.setHSL((i * 0.137) % 1, 0.42, 0.62));
    if (i < 8) for (let k = 0; k < 6; k++) rb.add(M.steel, new THREE.BoxGeometry(0.15, 0.006, 0.02), Math.sin(a) * 0.18, 0.66 + k * 0.145, Math.cos(a) * 0.18, 0, a);
  }
  rb.build(rack);
  rack.add(cards);
  rack.position.set(-6.6, 0, 4.7);
  G.add(rack);
  I.addBody(0.46, 1.6, 0.46, -6.6, 0.8, 4.7);
  // Manifesti sulla parete sinistra
  const poster = (k, title, sub, draw, bg, fg) => art(`manifesto${k}`, 420, 560, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    draw(g, w, h);
    fitText(g, title, w / 2, h - 118, w - 48, 58, { color: fg, align: 'center' });
    fitText(g, sub, w / 2, h - 58, w - 48, 32, { color: fg, align: 'center', weight: 500 });
  });
  const posters = [
    poster(0, tr('Scrivi a chi ami'), tr('Una lettera arriva sempre'), (g, w) => { envelope(g, w / 2, 210, 270, '#dcdad2', '#a01118'); g.fillStyle = '#a01118'; g.beginPath(); g.moveTo(w / 2, 262); g.bezierCurveTo(w / 2 - 74, 210, w / 2 - 40, 158, w / 2, 192); g.bezierCurveTo(w / 2 + 40, 158, w / 2 + 74, 210, w / 2, 262); g.fill(); }, '#a01118', '#e8e4da'),
    poster(1, tr('Pacchi in tutto il mondo'), tr('Dal lunedì al sabato'), (g, w) => { g.strokeStyle = '#cfa21a'; g.lineWidth = 7; g.beginPath(); g.arc(w / 2, 210, 132, 0, 7); g.stroke(); for (const r of [44, 92]) { g.beginPath(); g.ellipse(w / 2, 210, r, 132, 0, 0, 7); g.stroke(); } for (const y of [146, 210, 274]) { g.beginPath(); const c = Math.sqrt(132 * 132 - (y - 210) * (y - 210)); g.moveTo(w / 2 - c, y); g.lineTo(w / 2 + c, y); g.stroke(); } parcel(g, w / 2, 226, 118, '#c99a5e', '#8a6236'); }, NAVY, '#e4e8ef'),
  ];
  posters.forEach((t, i) => { const z = -0.2 + i * 1.7; plate(t, 0.84, 1.12, -W / 2 + 0.03, 1.8, z, H); box(M.steel, 0.024, 1.2, 0.92, -W / 2 + 0.013, 1.8, z); });
  const leaf = leafMaterial();
  for (const [x, z, h, kind] of [[-W / 2 + 0.62, 3.62, 1.95, 'kentia'], [W / 2 - 0.62, 5.3, 1.8, 'ficus'], [-2.75, 0.5, 1.05, 'sansevieria']]) {
    const p = pottedPlant(kind, rnd, h - 0.36), pot = kind === 'sansevieria' ? 0.19 : 0.25;
    b.add(M.dark, new THREE.CylinderGeometry(pot, pot * 0.8, 0.42, 26), x, 0.21, z);
    b.add(M.soil, new THREE.CylinderGeometry(pot * 0.93, pot * 0.93, 0.01, 22), x, 0.422, z);
    const m = new THREE.Mesh(p.leaves, leaf);
    m.position.set(x, 0.42, z);
    m.castShadow = m.receiveShadow = true;
    G.add(m);
    if (p.stems) b.add(M.stem, p.stems, x, 0.42, z);
    I.addBody(pot * 1.7, 1, pot * 1.7, x, 0.5, z);
  }
  b.build(G);

  /* ---------- Persone, tabellone e punti d'uso ---------- */
  const looks = [
    { sex: 'f', shirt: 0x2c4f8f, pants: 0x20262f, sleeves: 'long', hairStyle: 'bun', skin: 0xe7bc98, height: 1.66 },
    { sex: 'm', shirt: 0x2c4f8f, pants: 0x20262f, sleeves: 'long', glasses: true, skin: 0xd29f78, height: 1.76 },
    { sex: 'f', shirt: 0x2c4f8f, pants: 0x20262f, sleeves: 'long', skin: 0xb7835b, height: 1.7 },
  ];
  const clerks = POST_DESKS.map((x, i) => new Clerk(I, looks[i], x, CZ - 0.84));
  const board = new Board(I, 0, 3.36, CZ + 0.2);
  box(M.dark, 1.86, 0.02, 0.1, 0, 3.7, CZ + 0.16);
  I.post = { clerks, board, shutters: [], desks: POST_DESKS.map((x) => ({ x, z: POST_STAND })), totem: { x: TX - 0.95, z: TZ }, ticket: { x: NX, z: NZ + 0.8 } };
  // Tendine abbassate dietro i vetri quando gli sportelli sono chiusi
  const blind = new THREE.MeshStandardMaterial({ color: 0x9fa9b5, roughness: 0.85, side: THREE.DoubleSide });
  for (const x of POST_DESKS) {
    const g = new THREE.PlaneGeometry(4.46, 1.42, 1, 44), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, (Math.floor(i / 2) % 2) * 0.03);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, blind);
    m.position.set(x, 1.86, CZ - 0.05);
    m.visible = false;
    G.add(m);
    I.post.shutters.push(m);
  }
  POST_DESKS.forEach((x, i) => I.interact(x, POST_STAND, 'chiedere allo sportello', 'post', { desk: i }, 1.35));
  I.interact(TX - 0.95, TZ, 'pagare al totem con la carta', 'post', { totem: true }, 1.15);
  I.interact(NX, NZ + 0.75, 'prendere il numero', 'post', { ticket: true }, 0.95);
  I.animators.push((t) => { rack.rotation.y = Math.sin(t * 0.12) * 1.6; });
  return { w: W, d: D, h: TOP };
}
