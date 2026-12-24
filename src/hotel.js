// Grand Hotel delle città lontane da casa: hall con reception, salotto con camino, bar e sala colazioni; tre piani
// di camere (18 suite numerate 101-306) con corridoi moquettati, scale a due rampe praticabili e due ascensori
// funzionanti (chiamata al piano, pulsantiera in cabina, porte automatiche con fotocellula, display del piano, corsa
// con accelerazione e frenata). La camera prenotata alla reception si apre solo impugnando la chiave ed è arredata
// per intero: bagno con doccia e vasca, salotto con divano e TV, camera con letto matrimoniale, scrivania e finestra
// sulla città. Prenotazioni, notti, chiave e check-out sono in journey.js (RailwayService).
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { Batch, canvasTex } from './railway.js';
import { makePerson, HumanAnimator, randomLook } from './characters.js';
import { ChestOfDrawers, CHEST, Suitcase, CASE } from './storageart.js';
import { disposeObject3D } from './ui.js';
import { tr } from './i18n.js';
import { audio } from './audio.js';

const makeCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ease = (t) => t * t * (3 - 2 * t);

/* =====================================================================
   Pianta (coordinate locali dell'interno: pavimento della hall a y = 0, ingresso sul lato +Z)
   ===================================================================== */
export const HOTEL = { W: 34, D: 28, FH: 4, FLOORS: 4, SLAB: 0.3 };
const { W, D, FH, FLOORS, SLAB } = HOTEL;
const TOP = FH * FLOORS; // soffitto dell'ultimo piano
const COR = 1.6; // mezza larghezza del corridoio dei piani
const CW = 1.9; // filo interno delle camere (muro del corridoio tra 1,6 e 1,9)
const ROOM_X = [-9, -9 + 26 / 3, -9 + 52 / 3, 17];
const DOOR_U = 5.4; // centro della porta dal muro ovest della camera
const DOOR_W = 1.0;
const DOOR_H = 2.3;
const ROOM_V = 12.1; // profondità della camera (dal corridoio alla facciata)
const ceilY = (f) => (f === FLOORS - 1 ? TOP : (f + 1) * FH - SLAB);
/** Scala a due rampe con pianerottolo intermedio (16 alzate da 12,5 cm per piano). */
const ST = { xW: -15.2, xS0: -13.2, xS1: -13.0, xE: -11.0, zL: -3.4, zH: -7.6, zN: -9.6, rise: 0.125, tread: 0.28, n: 15 };
/** Due ascensori affiancati sul lato sud-ovest, porte sul corridoio. */
const LIFT = { cx: [-15.2, -12.2], z0: 1.9, z1: 4.7, open: 1.2, doorH: 2.4, vmax: 2.2, acc: 1.1, doorT: 1.1 };
const PANEL_X = -13.7;
/** Masse piene a tutta altezza (vano scala e locali di servizio). */
const MASSES = [
  [-17, -15.2, -14, -COR],
  [-11, -9, -14, -COR],
  [-15.2, -11, -14, ST.zN],
  [-17, -9, LIFT.z1, 14],
];

/** Le 18 camere: piano 1-3, lato nord (s = −1, numeri x01-x03) e sud (s = +1, numeri x04-x06). */
export const HOTEL_ROOMS = [];
for (let f = 1; f < FLOORS; f++) {
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const xa = ROOM_X[i], xb = ROOM_X[i + 1];
      HOTEL_ROOMS.push({ number: String(f * 100 + (s < 0 ? 1 : 4) + i), f, s, i, xa, xb, doorX: xa + 0.1 + DOOR_U });
    }
  }
}
export const hotelRoom = (number) => HOTEL_ROOMS.find((r) => r.number === String(number)) || null;
export const floorName = (f) => (f === 0 ? 'Piano terra · Hall' : `Piano ${f}`);

/* =====================================================================
   Fisica: corpi statici composti per zona (pochi corpi anche con centinaia di box)
   ===================================================================== */
class Phys {
  constructor(I) {
    this.I = I;
    this.O = I.group.position;
    this.bodies = new Map();
  }

  body(key) {
    let b = this.bodies.get(key);
    if (!b) {
      b = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: this.I.staticMaterial });
      b.position.set(this.O.x, this.O.y, this.O.z);
      this.bodies.set(key, b);
    }
    return b;
  }

  /** Box per estremi (coordinate locali). */
  box(key, x0, x1, y0, y1, z0, z1) {
    const xa = Math.min(x0, x1), xb = Math.max(x0, x1), za = Math.min(z0, z1), zb = Math.max(z0, z1);
    this.body(key).addShape(new CANNON.Box(new CANNON.Vec3((xb - xa) / 2, (y1 - y0) / 2, (zb - za) / 2)),
      new CANNON.Vec3((xa + xb) / 2, (y0 + y1) / 2, (za + zb) / 2));
  }

  /** Corpo singolo che si può spostare o disattivare (porte). Coordinate locali del centro. */
  single(w, h, d, x, y, z) {
    const b = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: this.I.staticMaterial });
    b.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)));
    b.position.set(this.O.x + x, this.O.y + y, this.O.z + z);
    this.I.physics.addBody(b);
    this.I.bodies.push(b);
    return b;
  }

  finish() {
    for (const b of this.bodies.values()) {
      this.I.physics.addBody(b);
      this.I.bodies.push(b);
    }
    this.bodies.clear();
  }
}

/* =====================================================================
   Texture procedurali
   ===================================================================== */
function noise(g, w, h, base, amount, rng) {
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  const img = g.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rng() - 0.5) * amount;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
}

function veins(g, w, h, rng, n, rgb, a0, a1, step = 40) {
  for (let k = 0; k < n; k++) {
    g.strokeStyle = `rgba(${rgb},${(a0 + rng() * (a1 - a0)).toFixed(3)})`;
    g.lineWidth = 0.6 + rng() * 1.8;
    g.beginPath();
    let x = rng() * w, y = rng() * h;
    g.moveTo(x, y);
    for (let i = 0; i < 9; i++) { x += (rng() - 0.35) * step * 1.6; y += (rng() - 0.5) * step; g.lineTo(x, y); }
    g.stroke();
  }
}

function speckle(g, w, h, rng, n, color) {
  g.fillStyle = color;
  for (let i = 0; i < n; i++) g.fillRect(rng() * w, rng() * h, 1 + rng() * 1.5, 1 + rng() * 1.5);
}

function diamond(g, x, y, r) {
  g.beginPath();
  g.moveTo(x, y - r); g.lineTo(x + r * 0.7, y); g.lineTo(x, y + r); g.lineTo(x - r * 0.7, y);
  g.closePath();
  g.fill();
}

/** Motivo damascato stilizzato (rombo con quattro petali). */
function fleur(g, x, y, r) {
  diamond(g, x, y, r);
  for (const [dx, dy] of [[0, -1.5], [0, 1.5], [-1.2, 0], [1.2, 0]]) {
    g.beginPath();
    g.ellipse(x + dx * r, y + dy * r, r * 0.38, r * 0.55, 0, 0, TAU);
    g.fill();
  }
}

function medallion(g, x, y, r) {
  g.strokeStyle = 'rgba(190,150,70,0.95)';
  g.lineWidth = 3;
  g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
  g.lineWidth = 1.5;
  g.beginPath(); g.arc(x, y, r * 0.72, 0, TAU); g.stroke();
  g.fillStyle = 'rgba(190,150,70,0.9)';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    diamond(g, x + Math.cos(a) * r * 0.86, y + Math.sin(a) * r * 0.86, 4);
  }
  fleur(g, x, y, r * 0.28);
}

function frameShade(g, w, h) {
  const grd = g.createLinearGradient(0, 0, 0, h);
  grd.addColorStop(0, 'rgba(255,255,255,0.08)');
  grd.addColorStop(1, 'rgba(0,0,0,0.18)');
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
}

/** Vista sulla città dalle finestre: cielo, profilo lontano e palazzi vicini (finestre accese di notte). */
function cityViewTexture(rng, hour) {
  const night = hour < 6 || hour >= 20.5;
  const dusk = !night && (hour >= 18.5 || hour < 7.5);
  return canvasTex(makeCanvas, 1024, 512, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h * 0.75);
    if (night) { sky.addColorStop(0, '#070b22'); sky.addColorStop(1, '#27314f'); }
    else if (dusk) { sky.addColorStop(0, '#34477e'); sky.addColorStop(0.6, '#c9849a'); sky.addColorStop(1, '#f4b072'); }
    else { sky.addColorStop(0, '#5f97cf'); sky.addColorStop(1, '#d4e6f2'); }
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    if (night) speckle(g, w, h * 0.45, rng, 140, 'rgba(255,255,255,0.8)');
    else {
      g.fillStyle = 'rgba(255,255,255,0.55)';
      for (let i = 0; i < 7; i++) {
        const cx = rng() * w, cy = 40 + rng() * 120;
        for (let k = 0; k < 5; k++) { g.beginPath(); g.ellipse(cx + k * 26, cy + (k % 2) * 6, 40, 14, 0, 0, TAU); g.fill(); }
      }
    }
    const drawRow = (base, minH, maxH, color, win) => {
      let x = -40;
      while (x < w + 40) {
        const bw = 30 + rng() * 70, bh = minH + rng() * (maxH - minH);
        const y = h - base - bh;
        for (const ox of [0, -w, w]) {
          g.fillStyle = color;
          g.fillRect(x + ox, y, bw, bh + base);
          if (win) {
            for (let wy = y + 8; wy < h - base - 6; wy += 13) {
              for (let wx = x + 5; wx < x + bw - 8; wx += 11) {
                const lit = night ? rng() < 0.42 : dusk ? rng() < 0.18 : false;
                g.fillStyle = lit ? (rng() < 0.7 ? '#ffd889' : '#fff1c9') : night ? '#1d2440' : dusk ? 'rgba(255,210,170,0.35)' : 'rgba(205,225,240,0.55)';
                g.fillRect(wx + ox, wy, 6, 8);
              }
            }
          }
        }
        x += bw + 2 + rng() * 10;
      }
    };
    drawRow(150, 40, 170, night ? '#141a32' : dusk ? '#5b4a68' : '#a8b8c8', false);
    drawRow(70, 60, 230, night ? '#0e1226' : dusk ? '#3a2e44' : '#7b8796', true);
    drawRow(0, 40, 160, night ? '#090c1a' : dusk ? '#2a2131' : '#5e6874', true);
    g.fillStyle = night ? '#05060c' : '#3a4048';
    g.fillRect(0, h - 22, w, 22);
  });
}

function artTexture(rng, kind) {
  return canvasTex(makeCanvas, 256, 320, (g, w, h) => {
    if (kind === 0) {
      // Paesaggio marino al tramonto
      const sky = g.createLinearGradient(0, 0, 0, h * 0.55);
      sky.addColorStop(0, '#2f5e8e'); sky.addColorStop(1, '#f1b77a');
      g.fillStyle = sky; g.fillRect(0, 0, w, h * 0.55);
      g.fillStyle = '#f7d48a'; g.beginPath(); g.arc(w * 0.62, h * 0.46, 22, 0, TAU); g.fill();
      g.fillStyle = '#5a7c8e'; g.fillRect(0, h * 0.55, w, h * 0.45);
      for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(255,220,160,${0.1 + rng() * 0.3})`; g.fillRect(w * 0.45 + rng() * w * 0.35, h * 0.56 + rng() * h * 0.3, 10 + rng() * 20, 2); }
      g.fillStyle = '#3c4a3a';
      g.beginPath(); g.moveTo(0, h * 0.58); g.quadraticCurveTo(w * 0.25, h * 0.4, w * 0.45, h * 0.57); g.lineTo(0, h * 0.62); g.fill();
    } else if (kind === 1) {
      // Campi di colore (astratto)
      g.fillStyle = '#3a1e24'; g.fillRect(0, 0, w, h);
      const cols = [['#b8452f', '#d98a3a'], ['#2e4f6e', '#7c9bb4'], ['#6d6a2c', '#c4b25a']][Math.floor(rng() * 3)];
      g.fillStyle = cols[0]; g.fillRect(22, 24, w - 44, h * 0.45);
      g.fillStyle = cols[1]; g.fillRect(22, h * 0.45 + 40, w - 44, h * 0.42);
      for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(255,255,255,${rng() * 0.05})`; g.fillRect(rng() * w, rng() * h, 3, 3); }
    } else {
      // Natura morta: vaso di fiori
      g.fillStyle = '#ede3cf'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#8a6a4a'; g.fillRect(0, h * 0.78, w, h * 0.22);
      g.fillStyle = '#2f5f7e';
      g.beginPath(); g.ellipse(w / 2, h * 0.68, 38, 52, 0, 0, TAU); g.fill();
      g.strokeStyle = '#3f6b2f'; g.lineWidth = 3;
      for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(w / 2, h * 0.6); g.lineTo(w / 2 + (rng() - 0.5) * 140, h * 0.18 + rng() * 80); g.stroke(); }
      for (let i = 0; i < 14; i++) {
        g.fillStyle = ['#c8243a', '#f2c14e', '#f4f1ea', '#d96a9a'][Math.floor(rng() * 4)];
        g.beginPath(); g.arc(w / 2 + (rng() - 0.5) * 150, h * 0.15 + rng() * 110, 9 + rng() * 9, 0, TAU); g.fill();
      }
    }
    frameShade(g, w, h);
  });
}

function hotelTextures(rng, hour) {
  const T = {};
  // Marmo della hall: lastre 1×1 m a scacchiera crema/beige, venature, fughe e tasselli neri (la tela copre 2×2 m)
  T.marbleFloor = canvasTex(makeCanvas, 512, 512, (g, w, h) => {
    const tones = ['#efe6d6', '#d9cbb2'];
    for (let r = 0; r < 2; r++) for (let c = 0; c < 2; c++) { g.fillStyle = tones[(r + c) % 2]; g.fillRect(c * 256, r * 256, 256, 256); }
    speckle(g, w, h, rng, 900, 'rgba(110,95,80,0.10)');
    veins(g, w, h, rng, 22, '120,104,86', 0.08, 0.22, 46);
    g.fillStyle = 'rgba(70,60,50,0.55)';
    for (const p of [0, 255]) { g.fillRect(0, p, w, 2); g.fillRect(p, 0, 2, h); }
    g.fillStyle = '#2b2622';
    for (const x of [0, 256, 512]) for (const y of [0, 256, 512]) {
      g.save(); g.translate(x, y); g.rotate(Math.PI / 4); g.fillRect(-13, -13, 26, 26); g.restore();
    }
  }, [W / 2, D / 2]);
  T.marble = canvasTex(makeCanvas, 256, 256, (g, w, h) => {
    noise(g, w, h, '#ece5d8', 8, rng);
    veins(g, w, h, rng, 12, '125,110,95', 0.08, 0.2, 30);
  });
  T.plaster = canvasTex(makeCanvas, 256, 256, (g, w, h) => noise(g, w, h, '#efe6d6', 10, rng));
  T.wallpaper = canvasTex(makeCanvas, 256, 512, (g, w, h) => {
    g.fillStyle = '#e8dcc2'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#dccdac';
    for (let x = 0; x < w; x += 64) g.fillRect(x + 20, 0, 24, h);
    g.fillStyle = 'rgba(170,140,90,0.45)';
    for (let x = 0; x < w; x += 64) { g.fillRect(x + 20, 0, 1, h); g.fillRect(x + 43, 0, 1, h); }
    g.fillStyle = 'rgba(176,146,96,0.4)';
    for (let y = 0; y < h; y += 96) for (let x = 0; x < w; x += 64) fleur(g, x + 32, y + ((x / 64) % 2) * 48 + 24, 7);
    speckle(g, w, h, rng, 600, 'rgba(120,100,70,0.08)');
  });
  T.carpet = canvasTex(makeCanvas, 512, 256, (g, w, h) => {
    g.fillStyle = '#6a1420'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#2a0b10'; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10);
    g.fillStyle = '#b08a3e'; g.fillRect(0, 10, w, 7); g.fillRect(0, h - 17, w, 7);
    for (let x = 0; x < w; x += 16) { g.fillRect(x + 4, 24, 7, 4); g.fillRect(x + 4, h - 28, 7, 4); }
    for (let x = 64; x < w; x += 128) medallion(g, x, h / 2, 34);
    g.fillStyle = 'rgba(176,138,62,0.75)';
    for (let x = 0; x <= w; x += 128) diamond(g, x, h / 2, 11);
    speckle(g, w, h, rng, 2600, 'rgba(0,0,0,0.12)');
  });
  T.runner = canvasTex(makeCanvas, 128, 256, (g, w, h) => {
    g.fillStyle = '#7a1622'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#3a0c12'; g.fillRect(0, 0, 9, h); g.fillRect(w - 9, 0, 9, h);
    g.fillStyle = '#b8913f'; g.fillRect(9, 0, 6, h); g.fillRect(w - 15, 0, 6, h);
    g.fillStyle = 'rgba(184,145,63,0.85)';
    for (let y = 32; y < h; y += 64) diamond(g, w / 2, y, 14);
    speckle(g, w, h, rng, 700, 'rgba(0,0,0,0.12)');
  });
  T.door = canvasTex(makeCanvas, 256, 512, (g, w, h) => {
    g.fillStyle = '#5b3a24'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(0,0,0,0.09)';
    for (let i = 0; i < 70; i++) {
      const x = rng() * w;
      g.lineWidth = 0.5 + rng();
      g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 6, h * 0.3, x - 6, h * 0.7, x + 3, h); g.stroke();
    }
    for (const [y, ph] of [[40, 190], [272, 200]]) {
      g.strokeStyle = 'rgba(0,0,0,0.38)'; g.lineWidth = 7; g.strokeRect(32, y, w - 64, ph);
      g.strokeStyle = 'rgba(255,215,170,0.14)'; g.lineWidth = 2; g.strokeRect(40, y + 8, w - 80, ph - 16);
    }
  });
  T.rug = canvasTex(makeCanvas, 256, 256, (g, w, h) => {
    g.fillStyle = '#1f2a44'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#7d1d27'; g.fillRect(22, 22, w - 44, h - 44);
    g.strokeStyle = '#c9a04f'; g.lineWidth = 3; g.strokeRect(16, 16, w - 32, h - 32); g.strokeRect(28, 28, w - 56, h - 56);
    g.fillStyle = 'rgba(201,160,79,0.85)';
    for (let i = 0; i < 12; i++) { diamond(g, 22 + i * 19.5, 11, 5); diamond(g, 22 + i * 19.5, h - 11, 5); }
    medallion(g, w / 2, h / 2, 52);
    g.fillStyle = 'rgba(31,42,68,0.9)';
    for (const [x, y] of [[50, 50], [w - 50, 50], [50, h - 50], [w - 50, h - 50]]) diamond(g, x, y, 14);
    speckle(g, w, h, rng, 1500, 'rgba(0,0,0,0.12)');
  });
  T.fire = canvasTex(makeCanvas, 128, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 9; i++) {
      const x = w * (0.25 + rng() * 0.5), y = h * (0.55 + rng() * 0.3), r = 20 + rng() * 26;
      const grd = g.createRadialGradient(x, y, 0, x, y - r, r * 2.2);
      grd.addColorStop(0, 'rgba(255,240,180,0.9)');
      grd.addColorStop(0.35, 'rgba(255,150,40,0.55)');
      grd.addColorStop(1, 'rgba(200,40,0,0)');
      g.fillStyle = grd;
      g.beginPath(); g.ellipse(x, y - r * 0.8, r * 0.7, r * 2, 0, 0, TAU); g.fill();
    }
  });
  T.view = cityViewTexture(rng, hour);
  T.art = [0, 1, 2].map((k) => artTexture(rng, k));
  // Targhette d'ottone dei numeri di camera (atlante 6×3)
  T.plaques = canvasTex(makeCanvas, 768, 240, (g) => {
    HOTEL_ROOMS.forEach((r, k) => {
      const x = (k % 6) * 128, y = Math.floor(k / 6) * 80;
      const grd = g.createLinearGradient(x, y, x, y + 80);
      grd.addColorStop(0, '#e6c873'); grd.addColorStop(0.5, '#c9a646'); grd.addColorStop(1, '#9c7a2c');
      g.fillStyle = grd; g.fillRect(x, y, 128, 80);
      g.strokeStyle = 'rgba(70,50,10,0.7)'; g.lineWidth = 4; g.strokeRect(x + 6, y + 6, 116, 68);
      g.fillStyle = '#3a2a0c'; g.font = '700 44px Georgia, "Times New Roman", serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(r.number, x + 64, y + 42);
    });
  });
  T.plaques.wrapS = T.plaques.wrapT = THREE.ClampToEdgeWrapping;
  // Quadranti degli orologi della reception
  T.clock = canvasTex(makeCanvas, 128, 128, (g, w) => {
    g.fillStyle = '#f7f2e6'; g.beginPath(); g.arc(64, 64, 62, 0, TAU); g.fill();
    g.strokeStyle = '#2a2420'; g.lineWidth = 3; g.beginPath(); g.arc(64, 64, 58, 0, TAU); g.stroke();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      g.lineWidth = i % 3 ? 2 : 4;
      g.beginPath(); g.moveTo(64 + Math.sin(a) * 46, 64 - Math.cos(a) * 46); g.lineTo(64 + Math.sin(a) * 54, 64 - Math.cos(a) * 54); g.stroke();
    }
    g.fillStyle = '#2a2420'; g.beginPath(); g.arc(w / 2, 64, 3, 0, TAU); g.fill();
  });
  return T;
}

/** Display del piano (sopra le porte e in cabina): cifra ambra e freccia di direzione. */
function liftTexture(f, dir) {
  const c = makeCanvas(128, 64);
  const g = c.getContext('2d');
  g.fillStyle = '#07080a'; g.fillRect(0, 0, 128, 64);
  g.fillStyle = '#ffb02e'; g.shadowColor = '#ff9a10'; g.shadowBlur = 10;
  g.font = '700 46px "Oswald", "Impact", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(f), 50, 34);
  if (dir) {
    g.beginPath();
    if (dir > 0) { g.moveTo(96, 16); g.lineTo(112, 38); g.lineTo(80, 38); } else { g.moveTo(96, 48); g.lineTo(112, 26); g.lineTo(80, 26); }
    g.closePath(); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Insegna nella lingua scelta: la tela segue le proporzioni del pannello (niente testo stirato o tagliato). */
function labelTexture(text, fg = '#f0d58a', bg = 'rgba(34,22,14,0.96)', aspect = 4) {
  const ch = aspect * 128 > 1100 || aspect < 2.5 ? 128 : 192;
  const cw = Math.min(2048, Math.max(128, Math.round(ch * aspect)));
  const c = makeCanvas(cw, ch);
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, cw, ch);
  const s = tr(text);
  let size = Math.round(ch * 0.52);
  const setFont = () => { g.font = `600 ${size}px "Oswald", "Impact", sans-serif`; };
  setFont();
  while (g.measureText(s).width > cw - ch * 0.34 && size > 12) { size -= 2; setFont(); }
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (ch > 128) { g.shadowColor = fg; g.shadowBlur = 14; }
  g.fillText(s, cw / 2, ch * 0.53);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function hotelMaterials(T) {
  const glow = (color, emissive, k = 1.4) => new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: k, roughness: 0.6 });
  return {
    marble: std(0xffffff, { map: T.marble, roughness: 0.22 }),
    marbleDark: std(0x3a3532, { map: T.marble, roughness: 0.2 }),
    stone: std(0xf2ece2, { map: T.marble, roughness: 0.38 }),
    plaster: std(0xffffff, { map: T.plaster, roughness: 0.95 }),
    ceiling: std(0xf6f2ea, { roughness: 1 }),
    wallpaper: std(0xffffff, { map: T.wallpaper, roughness: 0.85 }),
    carpet: std(0xffffff, { map: T.carpet, roughness: 1 }),
    runner: std(0xffffff, { map: T.runner, roughness: 1 }),
    door: std(0xffffff, { map: T.door, roughness: 0.5 }),
    rug: std(0xffffff, { map: T.rug, roughness: 1 }),
    concrete: std(0x8d8983, { roughness: 1 }),
    wood: std(0x6b4630, { roughness: 0.5 }),
    woodDark: std(0x3b2619, { roughness: 0.45 }),
    woodLight: std(0xa57a52, { roughness: 0.55 }),
    panel: std(0xf1ece2, { roughness: 0.55 }),
    trim: std(0x4a3324, { roughness: 0.5 }),
    brass: std(0xc9a646, { metalness: 0.9, roughness: 0.28 }),
    chrome: std(0xe1e5ea, { metalness: 1, roughness: 0.14 }),
    steel: std(0xaab1b8, { metalness: 0.85, roughness: 0.32 }),
    granite: std(0x2b2a2c, { roughness: 0.25, metalness: 0.1 }),
    dark: std(0x1c1d20, { roughness: 0.5 }),
    black: std(0x0d0d0f, { roughness: 0.35 }),
    velvet: std(0x7a1f2b, { roughness: 0.92 }),
    velvetBlue: std(0x243a5a, { roughness: 0.92 }),
    velvetLight: std(0x93303d, { roughness: 0.95 }),
    velvetBlueLight: std(0x34507a, { roughness: 0.95 }),
    pastry: std(0xc98a3e, { roughness: 0.75 }),
    leather: std(0x4a2a1c, { roughness: 0.55 }),
    fabric: std(0xd9ccb2, { roughness: 1 }),
    linen: std(0xf7f4ee, { roughness: 1 }),
    leaf: std(0x3e6b3a, { roughness: 0.9, flatShading: true }),
    leafDark: std(0x2c5230, { roughness: 0.9, flatShading: true }),
    pot: std(0x7a4b32, { roughness: 0.9 }),
    potWhite: std(0xe9e4da, { roughness: 0.5 }),
    books: [0x7a1f2b, 0x243a5a, 0x2f5a3a, 0x8a6a2a, 0x3a2a4a, 0xb8a27a].map((c) => std(c, { roughness: 0.8 })),
    bottles: [0x2f6b3a, 0x7a3a1a, 0xd8c070, 0x9fc5d8, 0x5a1a2a].map((c) => std(c, { roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.85 })),
    glow: glow(0xfff1d6, 0xffd9a0, 1.5),
    glowSoft: glow(0xfff6e8, 0xffe7c2, 0.8),
    glowGreen: glow(0x2f7a3a, 0x3cff7a, 0.9),
    screen: glow(0x0c1830, 0x1f4f8f, 0.9),
    crystal: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2dc, emissiveIntensity: 0.55, metalness: 0.2, roughness: 0.05, transparent: true, opacity: 0.85 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xdcecef, roughness: 0.04, metalness: 0, ior: 1.5, transparent: true, opacity: 0.2, depthWrite: false }),
    mirror: std(0xe4ebef, { metalness: 0.9, roughness: 0.1, emissive: 0x6a7276, emissiveIntensity: 0.45, envMapIntensity: 1.6 }),
    clock: std(0xffffff, { map: T.clock, roughness: 0.5 }),
    view: new THREE.MeshBasicMaterial({ map: T.view, toneMapped: false }),
    // Vetro delle finestre-portale (si vede solo quando la finestra mostra la strada vera)
    pane: new THREE.MeshStandardMaterial({ color: 0xbcd3e0, transparent: true, opacity: 0.08, roughness: 0.03, metalness: 0.2, depthWrite: false }),
    plaque: std(0xffffff, { map: T.plaques, metalness: 0.6, roughness: 0.35 }),
    art: T.art.map((t) => std(0xffffff, { map: t, roughness: 0.85 })),
    fire: new THREE.MeshBasicMaterial({ map: T.fire, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide }),
    ember: glow(0x3a1004, 0xff5a10, 1.6),
    exitGreen: glow(0x0f6a2a, 0x22ff66, 1.0),
    red: std(0xb3121f, { roughness: 0.4, metalness: 0.2 }),
  };
}

/** Rimappa le UV di una PlaneGeometry su un rettangolo della texture (atlanti e viste). */
function uvRect(geo, u0, v0, u1, v1) {
  const a = geo.attributes.uv;
  for (let i = 0; i < a.count; i++) a.setXY(i, u0 + a.getX(i) * (u1 - u0), v0 + a.getY(i) * (v1 - v0));
  return geo;
}

/** Piano con uno spicchio della vista sulla città proporzionato alla finestra (t = scostamento orizzontale). */
function viewGeo(w, h, t) {
  const span = (w / h) * 0.45; // la tela è 2:1 e se ne mostra il 90% in altezza
  return uvRect(new THREE.PlaneGeometry(w, h), t, 0.05, t + span, 0.95);
}

/** Generatore pseudo-casuale deterministico (mulberry32) per gli arredi della suite. */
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
   Costruzione dell'edificio
   ===================================================================== */
/**
 * Costruisce il Grand Hotel nell'interno I. I gruppi dei piani (floorG) si mostrano solo vicino al piano del
 * giocatore (HotelService); scale, vani e ascensori restano sempre visibili. Ritorna le misure per Interior.
 */
export function buildHotel(I, ctx = {}) {
  const O = I.group.position;
  const rng = I.rng;
  const T = hotelTextures(rng, ctx.hour ?? 12);
  const M = hotelMaterials(T);
  const P = new Phys(I);
  const shellG = new THREE.Group();
  const floorG = [];
  for (let f = 0; f < FLOORS; f++) floorG.push(new THREE.Group());
  I.group.add(shellG, ...floorG);
  const batches = new Map();
  const B = (key) => {
    let b = batches.get(String(key));
    if (!b) batches.set(String(key), (b = new Batch()));
    return b;
  };
  const parentOf = (key) => {
    const k = String(key).replace(/^w/, '');
    return k === 'S' ? shellG : floorG[Number(k)];
  };
  const camGeo = new THREE.BoxGeometry(1, 1, 1);
  const camMat = new THREE.MeshBasicMaterial({ visible: false });
  const K = {
    floorG, shellG, M, cabs: [], landing: [], doors: [], lights: [], liftTex: [], callLamps: [], svc: null,
    hour: ctx.hour ?? 12,
    portals: [], // finestre della hall sulla strada (portal.js: dalla hall si vede la città vera)
  };
  const H = {
    I, O, rng, T, M, P, K, shellG, floorG, B,
    /** Box per estremi (coordinate locali) nel gruppo del piano (key = numero) o sempre visibile (key = 'S'). */
    box(key, mat, x0, x1, y0, y1, z0, z1, uv = null) {
      const xa = Math.min(x0, x1), xb = Math.max(x0, x1), za = Math.min(z0, z1), zb = Math.max(z0, z1);
      B(key).box(mat, xb - xa, y1 - y0, zb - za, (xa + xb) / 2, (y0 + y1) / 2, (za + zb) / 2, 0, uv);
    },
    /** Muro: visibile, ferma la camera e ha il suo corpo fisico. per = periodo della texture [u, v] in metri. */
    wall(key, mat, x0, x1, y0, y1, z0, z1, per = null) {
      const len = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0));
      H.box('w' + key, mat, x0, x1, y0, y1, z0, z1, per ? [len / per[0], (y1 - y0) / per[1]] : null);
      P.box('p' + key, x0, x1, y0, y1, z0, z1);
    },
    /** Solo corpo fisico (mobili, banconi). */
    solid(key, x0, x1, y0, y1, z0, z1) { P.box('p' + key, x0, x1, y0, y1, z0, z1); },
    plane(key, mat, x0, x1, z0, z1, y, per = null, down = false) {
      const w = Math.abs(x1 - x0), d = Math.abs(z1 - z0);
      B(key).add(mat, new THREE.PlaneGeometry(w, d), (x0 + x1) / 2, y, (z0 + z1) / 2, down ? Math.PI / 2 : -Math.PI / 2, 0, 0, per ? [w / per[0], d / per[1]] : null);
    },
    vplane(key, mat, w, h, x, y, z, ry = 0, geo = null) { B(key).add(mat, geo || new THREE.PlaneGeometry(w, h), x, y, z, 0, ry, 0); },
    cyl(key, mat, rt, rb, h, seg, x, y, z, rx = 0, ry = 0, rz = 0) { B(key).cyl(mat, rt, rb, h, seg, x, y, z, rx, ry, rz); },
    add(key, mat, geo, x, y, z, rx = 0, ry = 0, rz = 0) { B(key).add(mat, geo, x, y, z, rx, ry, rz); },
    /** Volume invisibile che ferma solo la camera. */
    camBox(parent, x0, x1, y0, y1, z0, z1) {
      const m = new THREE.Mesh(camGeo, camMat);
      m.scale.set(Math.abs(x1 - x0), y1 - y0, Math.abs(z1 - z0));
      m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      m.visible = false;
      parent.add(m);
      I.collidables.push(m);
      return m;
    },
    sign(key, text, w, h, x, y, z, ry = 0, fg, bg) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: labelTexture(text, fg, bg, w / h), toneMapped: false }));
      m.position.set(x, y, z);
      m.rotation.y = ry;
      parentOf(key).add(m);
      return m;
    },
    /** Punto [E] con quota (si attiva solo sullo stesso piano). */
    interact(f, x, z, label, data, radius = 1.6, action = 'hotel') {
      const it = { x: O.x + x, z: O.z + z, y: O.y + f * FH, label, action, data, radius };
      I.interactables.push(it);
      return it;
    },
    /** Personaggio in piedi (fermo, si guarda intorno) su un piano qualsiasi. */
    npcAt(f, opts, x, z, ry) {
      const p = makePerson({ ...randomLook(rng), height: 1.64 + rng() * 0.18, ...opts });
      p.position.set(x, f * FH, z);
      p.rotation.y = ry;
      p.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      floorG[f].add(p);
      P.box('p' + f, x - 0.3, x + 0.3, f * FH, f * FH + 1.8, z - 0.3, z + 0.3);
      const anim = new HumanAnimator(p);
      const phase = rng() * 10;
      I.animators.push((t, dt) => { if (floorG[f].visible) anim.update(dt, { speed: 0, look: Math.sin(t * 0.4 + phase) * 0.4 }); });
      return p;
    },
    /** Quadro con cornice dorata sul muro (ry = direzione della normale verso la stanza). */
    painting(key, x, y, z, ry, w, h, k) {
      const nx = Math.sin(ry), nz = Math.cos(ry);
      H.add(key, M.brass, new THREE.BoxGeometry(w + 0.12, h + 0.12, 0.04), x + nx * 0.02, y, z + nz * 0.02, 0, ry, 0);
      H.vplane(key, M.art[((k % 3) + 3) % 3], w, h, x + nx * 0.042, y, z + nz * 0.042, ry);
    },
    /** Applique d'ottone con paralume luminoso. */
    sconce(key, x, y, z, ry) {
      const nx = Math.sin(ry), nz = Math.cos(ry);
      H.add(key, M.brass, new THREE.BoxGeometry(0.1, 0.2, 0.02), x + nx * 0.01, y, z + nz * 0.01, 0, ry, 0);
      H.add(key, M.brass, new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6), x + nx * 0.09, y - 0.02, z + nz * 0.09, 0, ry + Math.PI / 2, Math.PI / 2);
      H.cyl(key, M.glowSoft, 0.06, 0.085, 0.16, 14, x + nx * 0.17, y + 0.06, z + nz * 0.17);
    },
    /** Pianta in vaso (con corpo fisico). */
    plant(key, x, y, z, s = 1, white = false) {
      H.cyl(key, white ? M.potWhite : M.pot, 0.24 * s, 0.18 * s, 0.5 * s, 16, x, y + 0.25 * s, z);
      H.add(key, M.leaf, new THREE.IcosahedronGeometry(0.42 * s, 1), x, y + 0.92 * s, z);
      H.add(key, M.leafDark, new THREE.IcosahedronGeometry(0.3 * s, 1), x + 0.12 * s, y + 1.25 * s, z - 0.05 * s);
      P.box('p' + key, x - 0.25 * s, x + 0.25 * s, y, y + 0.95 * s, z - 0.25 * s, z + 0.25 * s);
    },
    /**
     * Finestra con vista sulla città: telaio, montante, traverso, davanzale, tende e bastone (ry = normale verso
     * l'interno). portal = finestra della hall sulla strada: vista dipinta finché non la si guarda, poi portal.js
     * ci mostra la città vera davanti all'hotel (e gli amici che sono fuori).
     */
    window(key, x, y, z, w, h, ry, t = 0, portal = false) {
      const nx = Math.sin(ry), nz = Math.cos(ry), tx = Math.cos(ry), tz = -Math.sin(ry);
      if (portal) {
        const view = new THREE.Mesh(viewGeo(w, h, t), M.view);
        view.position.set(x + nx * 0.004, y, z + nz * 0.004);
        view.rotation.y = ry;
        view.renderOrder = -10; // con il portale attivo scrive solo la profondità, prima del muro dietro
        parentOf(key).add(view);
        const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), M.pane);
        glass.position.set(x + nx * 0.014, y, z + nz * 0.014);
        glass.rotation.y = ry;
        glass.visible = false;
        parentOf(key).add(glass);
        K.portals.push({ mesh: view, glass, shown: false });
      } else H.vplane(key, M.view, w, h, x + nx * 0.004, y, z + nz * 0.004, ry, viewGeo(w, h, t));
      const fr = 0.07, at = (a, b, c) => [x + tx * a + nx * c, y + b, z + tz * a + nz * c];
      const bar = (bw, bh, a, b, d = 0.08, mat = M.panel) => { const [px, py, pz] = at(a, b, d / 2); H.add(key, mat, new THREE.BoxGeometry(bw, bh, d), px, py, pz, 0, ry, 0); };
      bar(w + 2 * fr, fr, 0, h / 2 + fr / 2);
      bar(w + 2 * fr, fr, 0, -h / 2 - fr / 2);
      bar(fr, h, -w / 2 - fr / 2, 0);
      bar(fr, h, w / 2 + fr / 2, 0);
      bar(0.045, h, 0, 0, 0.05);
      bar(w, 0.045, 0, h * 0.18, 0.05);
      bar(w + 0.3, 0.05, 0, -h / 2 - fr - 0.025, 0.22, M.marble);
      for (const sd of [-1, 1]) bar(0.42, h + 0.55, sd * (w / 2 + 0.3), 0.1, 0.07, M.velvet);
      const [rx, ry2, rz] = at(0, h / 2 + 0.32, 0.12);
      H.add(key, M.brass, new THREE.CylinderGeometry(0.018, 0.018, w + 1.1, 8), rx, ry2, rz, 0, ry, Math.PI / 2);
    },
  };

  buildShell(H);
  buildStairs(H);
  buildLifts(H);
  buildLobby(H);
  for (let f = 1; f < FLOORS; f++) buildFloor(H, f);
  buildRoomDoors(H);

  // Luci: 8 sempre presenti (spostate e regolate a seconda del piano: il numero di luci non cambia mai)
  for (let i = 0; i < 8; i++) {
    const l = new THREE.PointLight(0xffe2b8, 0, 16, 2);
    I.group.add(l);
    K.lights.push(l);
  }
  K.lights[6].intensity = 7;
  K.lights[6].color.setHex(0xfff0dc);
  K.lights[7].intensity = 3.5;
  K.lights[7].color.setHex(0xf4f6ff);
  K.lights[7].distance = 5;
  I.ambient(0xfff1dc, 0x4a3c30, 0.55);
  placeLights(K, 0, null);

  for (const [key, b] of batches) {
    const meshes = b.build(parentOf(key), false);
    if (key[0] === 'w') for (const m of meshes) I.collidables.push(m);
  }
  P.finish();
  I.hotel = K;
  return { w: W, d: D, h: TOP };
}

/* ---------- Struttura sempre visibile: masse, vani ascensore, ripostiglio, balaustra ---------- */
function buildShell(H) {
  const { M } = H;
  for (const [x0, x1, z0, z1] of MASSES) H.wall('S', M.plaster, x0, x1, 0, TOP, z0, z1, [2, 2]);
  // Spina tra le due rampe
  H.wall('S', M.plaster, ST.xS0, ST.xS1, 0, TOP, ST.zH, ST.zL, [2, 2]);
  // Pareti dei vani ascensore e fronte sul corridoio con le due aperture (architravi a ogni piano)
  for (const [x0, x1] of [[-17, -16.5], [-13.9, -13.5], [-10.9, -9]]) H.wall('S', M.concrete, x0, x1, 0, TOP, LIFT.z0, LIFT.z1, [2, 2]);
  for (const [x0, x1] of [[-17, -15.8], [-14.6, -12.8], [-11.6, -9]]) H.wall('S', M.plaster, x0, x1, 0, TOP, COR, CW, [2, 2]);
  for (let f = 0; f < FLOORS; f++) {
    const top = f === FLOORS - 1 ? TOP : (f + 1) * FH;
    for (const cx of LIFT.cx) H.wall('S', M.plaster, cx - LIFT.open / 2, cx + LIFT.open / 2, f * FH + LIFT.doorH, top, COR, CW);
  }
  // Ripostiglio sotto la seconda rampa del piano terra (chiuso, con porta di servizio)
  H.wall('S', M.plaster, ST.xW, ST.xS0, 0, 3.5, ST.zL - 0.1, ST.zL, [2, 2]);
  H.vplane('S', M.door, 0.8, 2.05, (ST.xW + ST.xS0) / 2, 1.03, ST.zL + 0.004, 0);
  H.box('S', M.brass, -13.95, -13.87, 1.0, 1.04, ST.zL, ST.zL + 0.04);
  // Bordo delle solette verso il vano scala
  for (let f = 1; f < FLOORS; f++) H.box('S', M.stone, ST.xW, ST.xE, f * FH - SLAB, f * FH, ST.zL - 0.012, ST.zL);
  // Ultimo piano: balaustra sul vuoto della rampa sottostante
  const yb = (FLOORS - 1) * FH;
  H.box('S', M.woodDark, ST.xS1, ST.xE, yb + 0.98, yb + 1.06, ST.zL - 0.06, ST.zL + 0.04);
  H.box('S', M.woodDark, ST.xS1, ST.xE, yb + 0.04, yb + 0.12, ST.zL - 0.04, ST.zL + 0.02);
  for (let x = ST.xS1 + 0.1; x < ST.xE - 0.05; x += 0.12) H.cyl('S', M.brass, 0.012, 0.012, 0.86, 6, x, yb + 0.55, ST.zL - 0.01);
  H.solid('S', ST.xS1, ST.xE, yb, yb + 1.35, ST.zL - 0.07, ST.zL + 0.05);
}

/* ---------- Scale a due rampe (pietra con passatoia rossa e bastoni d'ottone) ---------- */
function buildStairs(H) {
  const { M } = H;
  const tanA = ST.rise / ST.tread;
  const ang = Math.atan(tanA);
  const run = ST.n * ST.tread;
  const slope = run / Math.cos(ang);
  const step = (pk, x0, x1, top, zN, zS, dir) => {
    H.box('S', M.stone, x0, x1, top - 0.35, top, zN, zS);
    H.P.box(pk, x0, x1, top - 0.35, top, zN, zS);
    const zr = dir > 0 ? zS : zN; // alzata rivolta verso chi sale
    const r0 = x0 + 0.38, r1 = x1 - 0.38;
    H.box('S', M.runner, r0, r1, top, top + 0.008, zN, zS);
    H.box('S', M.runner, r0, r1, top - ST.rise, top, zr, zr + dir * 0.008);
    H.cyl('S', M.brass, 0.009, 0.009, r1 - r0 + 0.1, 6, (r0 + r1) / 2, top - ST.rise + 0.02, zr + dir * 0.026, 0, 0, Math.PI / 2);
  };
  const rail = (x, yMid, zMid, rx, side) => {
    H.add('S', M.woodDark, new THREE.BoxGeometry(0.06, 0.06, slope), x, yMid, zMid, rx, 0, 0);
    for (const t of [-1.5, 0, 1.5]) {
      const yy = yMid + (rx > 0 ? -t : t) * tanA;
      H.box('S', M.brass, x + side * 0.03 - 0.035, x + side * 0.03 + 0.035, yy - 0.07, yy - 0.035, zMid + t - 0.015, zMid + t + 0.015);
    }
  };
  for (let f = 0; f < FLOORS - 1; f++) {
    const y0 = f * FH, pk = 'st' + f;
    // Rampa A (lato est): sale verso nord fino al pianerottolo intermedio
    for (let k = 0; k < ST.n; k++) {
      const zS = ST.zL - k * ST.tread;
      step(pk, ST.xS1, ST.xE, y0 + (k + 1) * ST.rise, zS - ST.tread, zS, 1);
    }
    // Pianerottolo intermedio con tappeto, corrimano, applique e quadro
    H.box('S', M.stone, ST.xW, ST.xE, y0 + 2 - 0.35, y0 + 2, ST.zN, ST.zH, [2, 1]);
    H.P.box(pk, ST.xW, ST.xE, y0 + 2 - 0.35, y0 + 2, ST.zN, ST.zH);
    H.plane('S', M.rug, -14.7, -11.5, ST.zN + 0.3, ST.zH - 0.25, y0 + 2.006);
    H.box('S', M.woodDark, ST.xW, ST.xE, y0 + 2.87, y0 + 2.93, ST.zN, ST.zN + 0.08);
    H.sconce('S', -14.6, y0 + 3.3, ST.zN, 0);
    H.sconce('S', -11.6, y0 + 3.3, ST.zN, 0);
    H.painting('S', -13.1, y0 + 3.55, ST.zN, 0, 1.0, 0.75, f);
    // Rampa B (lato ovest): sale verso sud fino al piano superiore
    for (let k = 0; k < ST.n; k++) {
      const zN = ST.zH + k * ST.tread;
      step(pk, ST.xW, ST.xS0, y0 + 2 + (k + 1) * ST.rise, zN, zN + ST.tread, -1);
    }
    // Intradosso intonacato sotto le rampe (appena sotto gli spigoli dei gradini)
    H.add('S', M.ceiling, new THREE.BoxGeometry(ST.xE - ST.xS1, 0.06, slope), (ST.xS1 + ST.xE) / 2, y0 - 0.35 + (run / 2) * tanA - 0.035, ST.zL - run / 2, ang, 0, 0);
    H.add('S', M.ceiling, new THREE.BoxGeometry(ST.xS0 - ST.xW, 0.06, slope), (ST.xW + ST.xS0) / 2, y0 + 1.65 + (run / 2) * tanA - 0.035, ST.zH + run / 2, -ang, 0, 0);
    // Corrimano di legno su entrambi i muri
    const yA = y0 + ST.rise + (run / 2) * tanA + 0.9, zA = ST.zL - run / 2;
    const yB = y0 + 2 + ST.rise + (run / 2) * tanA + 0.9, zB = ST.zH + run / 2;
    rail(ST.xS1 + 0.07, yA, zA, ang, -1);
    rail(ST.xE - 0.07, yA, zA, ang, 1);
    rail(ST.xW + 0.07, yB, zB, -ang, -1);
    rail(ST.xS0 - 0.07, yB, zB, -ang, 1);
  }
}

/* ---------- Ascensori: cabine, porte di piano, display, pulsantiere ---------- */
function buildLifts(H) {
  const { M, K, O, I } = H;
  for (let f = 0; f < FLOORS; f++) K.liftTex.push([-1, 0, 1].map((dir) => liftTexture(f, dir)));
  // Le texture dei display non assegnate restano agganciate a una mesh invisibile (liberate con l'interno)
  const holder = new THREE.Mesh(new THREE.BufferGeometry(), K.liftTex.flat().map((t) => new THREE.MeshBasicMaterial({ map: t })));
  holder.visible = false;
  H.shellG.add(holder);
  const leafGeo = new THREE.BoxGeometry(0.6, LIFT.doorH, 0.04);
  const dispGeo = new THREE.PlaneGeometry(0.34, 0.17);
  const btnGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.012, 14);
  for (let f = 0; f < FLOORS; f++) K.landing.push([]);
  LIFT.cx.forEach((cx, c) => {
    const startFloor = c === 0 ? 0 : 2;
    // ---------- Cabina (gruppo che sale e scende) ----------
    const g = new THREE.Group();
    const cb = new Batch();
    const zf = 2.05, zb = 4.55;
    cb.box(M.granite, 2.3, 0.13, 2.5, cx, -0.055, 3.3);
    cb.box(M.ceiling, 2.3, 0.08, 2.5, cx, 2.54, 3.3);
    cb.add(M.glowSoft, new THREE.PlaneGeometry(1.5, 1.7), cx, 2.495, 3.3, Math.PI / 2, 0, 0);
    cb.box(M.wood, 2.3, 2.5, 0.05, cx, 1.25, zb + 0.025);
    cb.add(M.mirror, new THREE.PlaneGeometry(1.9, 1.15), cx, 1.62, zb - 0.002, 0, Math.PI, 0);
    cb.box(M.brass, 1.96, 0.04, 0.03, cx, 2.215, zb - 0.01);
    cb.box(M.brass, 1.96, 0.04, 0.03, cx, 1.025, zb - 0.01);
    for (const sx of [-1, 1]) {
      cb.box(M.steel, 0.05, 2.5, 2.5, cx + sx * 1.175, 1.25, 3.3);
      cb.box(M.wood, 0.02, 0.85, 2.4, cx + sx * 1.14, 0.5, 3.3);
      cb.cyl(M.brass, 0.02, 0.02, 2.2, 8, cx + sx * 1.07, 0.92, 3.3, Math.PI / 2, 0, 0);
      cb.box(M.steel, 0.55, 2.5, 0.05, cx + sx * 0.875, 1.25, zf);
    }
    cb.cyl(M.brass, 0.02, 0.02, 2.0, 8, cx, 0.92, zb - 0.08, 0, 0, Math.PI / 2);
    cb.box(M.steel, 1.2, 0.1, 0.05, cx, 2.45, zf);
    cb.box(M.chrome, 1.3, 0.012, 0.12, cx, 0.006, 1.99);
    // Pulsantiera sulla parete destra: piastra, apri/chiudi, allarme
    cb.box(M.chrome, 0.012, 0.66, 0.42, cx + 1.142, 1.25, 2.55);
    cb.cyl(M.dark, 0.02, 0.02, 0.012, 12, cx + 1.13, 1.0, 2.47, 0, 0, Math.PI / 2);
    cb.cyl(M.dark, 0.02, 0.02, 0.012, 12, cx + 1.13, 1.0, 2.63, 0, 0, Math.PI / 2);
    cb.cyl(M.red, 0.022, 0.022, 0.012, 12, cx + 1.13, 1.5, 2.55, 0, 0, Math.PI / 2);
    cb.build(g, false);
    const btnMats = [];
    for (let fl = 0; fl < FLOORS; fl++) {
      const mat = new THREE.MeshStandardMaterial({ color: 0xd9d4c8, emissive: 0xffb02e, emissiveIntensity: 0, metalness: 0.6, roughness: 0.3 });
      const b = new THREE.Mesh(btnGeo, mat);
      b.rotation.z = Math.PI / 2;
      b.position.set(cx + 1.13, 1.12 + fl * 0.09, 2.55);
      g.add(b);
      btnMats.push(mat);
    }
    const dispMat = new THREE.MeshBasicMaterial({ map: K.liftTex[startFloor][1], toneMapped: false });
    const disp = new THREE.Mesh(dispGeo, dispMat);
    disp.position.set(cx - 0.875, 2.2, zf + 0.03);
    g.add(disp);
    const doorL = new THREE.Mesh(leafGeo, M.steel);
    const doorR = new THREE.Mesh(leafGeo, M.steel);
    doorL.position.set(cx - 0.3, LIFT.doorH / 2, 1.99);
    doorR.position.set(cx + 0.3, LIFT.doorH / 2, 1.99);
    g.add(doorL, doorR);
    g.position.y = startFloor * FH;
    I.group.add(g);
    // Pareti della cabina come corpo statico che segue la cabina (il pavimento è la soletta del piano)
    const body = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: I.staticMaterial });
    const addS = (w, h, d, x, y, z) => body.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)), new CANNON.Vec3(x - cx, y, z - 3.3));
    for (const sx of [-1, 1]) {
      addS(0.55, 2.5, 0.1, cx + sx * 0.875, 1.25, zf);
      addS(0.1, 2.5, 2.5, cx + sx * 1.175, 1.25, 3.3);
    }
    addS(2.3, 2.5, 0.1, cx, 1.25, zb + 0.05);
    body.position.set(O.x + cx, O.y + startFloor * FH, O.z + 3.3);
    I.physics.addBody(body);
    I.bodies.push(body);
    const cab = {
      c, cx, y: startFloor * FH, floor: startFloor, target: null, state: 'idle', door: 0, timer: 0, v: 0,
      group: g, doorL, doorR, dispMat, btnMats, body, shown: '', panelIt: null,
    };
    cab.panelIt = H.interact(startFloor, cx, 3.3, () => (K.svc && K.svc.inCab(cab) ? 'usare la pulsantiera dell\'ascensore' : null), { kind: 'panel', c }, 1.75);
    K.cabs.push(cab);
    // ---------- Porte di piano, portale d'ottone, soglia, display ----------
    for (let f = 0; f < FLOORS; f++) {
      const y0 = f * FH;
      const l = new THREE.Mesh(leafGeo, M.steel);
      const r = new THREE.Mesh(leafGeo, M.steel);
      l.position.set(cx - 0.3, y0 + LIFT.doorH / 2, 1.72);
      r.position.set(cx + 0.3, y0 + LIFT.doorH / 2, 1.72);
      H.floorG[f].add(l, r);
      H.box(f, M.brass, cx - 0.72, cx - 0.6, y0, y0 + 2.52, COR - 0.03, COR + 0.005);
      H.box(f, M.brass, cx + 0.6, cx + 0.72, y0, y0 + 2.52, COR - 0.03, COR + 0.005);
      H.box(f, M.brass, cx - 0.72, cx + 0.72, y0 + 2.4, y0 + 2.52, COR - 0.03, COR + 0.005);
      H.box(f, M.chrome, cx - 0.6, cx + 0.6, y0, y0 + 0.012, COR, CW);
      const dm = new THREE.MeshBasicMaterial({ map: K.liftTex[startFloor][1], toneMapped: false });
      const d = new THREE.Mesh(dispGeo, dm);
      d.position.set(cx, y0 + 2.72, COR - 0.035);
      d.rotation.y = Math.PI;
      H.floorG[f].add(d);
      const lb = H.P.single(LIFT.open, LIFT.doorH, 0.3, cx, y0 + LIFT.doorH / 2, 1.75);
      const cam = H.camBox(H.floorG[f], cx - 0.6, cx + 0.6, y0, y0 + LIFT.doorH, COR, CW);
      K.landing[f][c] = { l, r, dm, body: lb, cam, open: 0 };
    }
  });
  // Pulsante di chiamata a ogni piano (si accende finché la cabina non arriva) e insegna
  for (let f = 0; f < FLOORS; f++) {
    const y0 = f * FH;
    H.box(f, M.brass, PANEL_X - 0.07, PANEL_X + 0.07, y0 + 1.0, y0 + 1.3, COR - 0.015, COR);
    const lamp = new THREE.MeshStandardMaterial({ color: 0xe8e2d4, emissive: 0xffb02e, emissiveIntensity: 0, metalness: 0.5, roughness: 0.3 });
    const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.014, 16), lamp);
    btn.rotation.x = Math.PI / 2;
    btn.position.set(PANEL_X, y0 + 1.15, COR - 0.02);
    H.floorG[f].add(btn);
    K.callLamps.push(lamp);
    H.sign(f, 'ASCENSORI', 1.1, 0.27, PANEL_X, y0 + 2.72, COR - 0.03, Math.PI);
    H.interact(f, PANEL_X, 1.0, 'chiamare l\'ascensore', { kind: 'call', f }, 1.25);
  }
}

/* ---------- Arredi riutilizzabili ---------- */
/** Divano (o poltrona se corto) rivolto verso ry (0 = +Z), con cuscini e piedini d'ottone. */
function sofa(H, key, mat, cushion, x, y, z, ry, len = 2.3, depth = 0.92) {
  const c = Math.cos(ry), s = Math.sin(ry);
  const part = (m, w, h, d, px, py, pz) => H.add(key, m, new THREE.BoxGeometry(w, h, d), x + px * c + pz * s, y + py, z - px * s + pz * c, 0, ry, 0);
  part(mat, len, 0.34, depth, 0, 0.23, 0);
  part(mat, len, 0.5, 0.22, 0, 0.65, -depth / 2 + 0.11);
  part(mat, 0.2, 0.26, depth, -len / 2 + 0.1, 0.53, 0);
  part(mat, 0.2, 0.26, depth, len / 2 - 0.1, 0.53, 0);
  const n = len > 1.4 ? 2 : 1, cw = (len - 0.4) / n;
  for (let i = 0; i < n; i++) {
    const px = -len / 2 + 0.2 + cw * (i + 0.5);
    part(cushion, cw - 0.03, 0.12, depth - 0.3, px, 0.46, 0.06);
    part(cushion, cw - 0.06, 0.36, 0.12, px, 0.72, -depth / 2 + 0.28);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const px = sx * (len / 2 - 0.08), pz = sz * (depth / 2 - 0.08);
    H.cyl(key, H.M.brass, 0.02, 0.016, 0.06, 6, x + px * c + pz * s, y + 0.03, z - px * s + pz * c);
  }
  const ax = Math.abs(c) > 0.5 ? len : depth, az = Math.abs(c) > 0.5 ? depth : len;
  H.P.box('p' + key, x - ax / 2, x + ax / 2, y, y + 0.85, z - az / 2, z + az / 2);
}

/** Sedia imbottita rivolta verso ry. */
function chair(H, key, x, z, ry, y = 0) {
  const { M } = H;
  const c = Math.cos(ry), s = Math.sin(ry);
  const part = (m, w, h, d, px, py, pz) => H.add(key, m, new THREE.BoxGeometry(w, h, d), x + px * c + pz * s, y + py, z - px * s + pz * c, 0, ry, 0);
  part(M.velvet, 0.46, 0.07, 0.46, 0, 0.47, 0);
  part(M.woodDark, 0.46, 0.5, 0.05, 0, 0.75, -0.21);
  part(M.velvet, 0.38, 0.36, 0.02, 0, 0.76, -0.18);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) part(M.woodDark, 0.04, 0.44, 0.04, sx * 0.2, 0.22, sz * 0.2);
  H.P.box('p' + key, x - 0.26, x + 0.26, y, y + 0.95, z - 0.26, z + 0.26);
}

/** Ospite seduto (animato solo quando il suo piano è visibile). */
function npcSit(H, f, opts, x, z, ry, seatY) {
  const p = makePerson({ ...randomLook(H.rng), height: 1.6 + H.rng() * 0.2, ...opts });
  p.position.set(x, f * FH + seatY - p.userData.hipHeight + 0.05, z);
  p.rotation.y = ry;
  p.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  H.floorG[f].add(p);
  const anim = new HumanAnimator(p);
  const phase = H.rng() * 10;
  H.I.animators.push((t, dt) => { if (H.floorG[f].visible) anim.update(dt, { speed: 0, state: 'sit', look: Math.sin(t * 0.3 + phase) * 0.25 }); });
  return p;
}

/** Libreria contro un muro parallelo a Z (aperta verso +X), piena di libri. */
function bookcase(H, key, x0, x1, z0, z1, hgt) {
  const { M, rng } = H;
  H.box(key, M.woodDark, x0, x1, 0, 0.08, z0, z1);
  H.box(key, M.woodDark, x0, x1, hgt - 0.05, hgt, z0, z1);
  H.box(key, M.woodDark, x0, x1, 0, hgt, z0, z0 + 0.04);
  H.box(key, M.woodDark, x0, x1, 0, hgt, z1 - 0.04, z1);
  H.box(key, M.wood, x0, x0 + 0.02, 0, hgt, z0, z1);
  const shelf = (hgt - 0.13) / 5;
  for (let k = 0; k < 5; k++) {
    const y = 0.08 + k * shelf;
    if (k > 0) H.box(key, M.woodDark, x0, x1, y - 0.02, y, z0, z1);
    let z = z0 + 0.06;
    while (z < z1 - 0.12) {
      if (rng() < 0.07) { z += 0.14; continue; }
      const bw = 0.03 + rng() * 0.04, bh = Math.min(shelf - 0.06, 0.2 + rng() * 0.12);
      H.box(key, M.books[Math.floor(rng() * M.books.length)], x0 + 0.04, x1 - 0.03 - rng() * 0.05, y, y + bh, z, z + bw);
      z += bw + 0.004;
    }
  }
  H.solid(key, x0, x1, 0, hgt, z0, z1);
}

/** Zoccolatura a riquadri con cimasa e battiscopa (alongX: muro parallelo a X in z = c; n = verso la stanza). */
function wainscot(H, key, alongX, c, a, b, y0, n, hgt = 0.9) {
  const { M } = H;
  if (b - a < 0.05) return;
  const t = 0.025;
  if (alongX) {
    H.box(key, M.panel, a, b, y0, y0 + hgt, c, c + n * t);
    H.box(key, M.trim, a, b, y0 + hgt, y0 + hgt + 0.05, c, c + n * 0.045);
    H.box(key, M.trim, a, b, y0, y0 + 0.13, c, c + n * 0.035);
    for (let x = a + 0.6; x < b - 0.3; x += 1.2) H.box(key, M.trim, x - 0.012, x + 0.012, y0 + 0.22, y0 + hgt - 0.1, c + n * t, c + n * (t + 0.008));
  } else {
    H.box(key, M.panel, c, c + n * t, y0, y0 + hgt, a, b);
    H.box(key, M.trim, c, c + n * 0.045, y0 + hgt, y0 + hgt + 0.05, a, b);
    H.box(key, M.trim, c, c + n * 0.035, y0, y0 + 0.13, a, b);
    for (let z = a + 0.6; z < b - 0.3; z += 1.2) H.box(key, M.trim, c + n * t, c + n * (t + 0.008), y0 + 0.22, y0 + hgt - 0.1, z - 0.012, z + 0.012);
  }
}

/** Lampadario d'ottone a otto bracci con gocce di cristallo (y = attacco al soffitto). */
function chandelier(H, key, x, y, z, r) {
  const { M } = H;
  H.cyl(key, M.brass, 0.1, 0.1, 0.03, 16, x, y - 0.015, z);
  H.cyl(key, M.brass, 0.012, 0.012, 0.55, 6, x, y - 0.3, z);
  H.cyl(key, M.brass, 0.05, 0.13, 0.12, 14, x, y - 0.62, z);
  H.add(key, M.brass, new THREE.TorusGeometry(r, 0.022, 6, 36), x, y - 0.82, z, Math.PI / 2, 0, 0);
  H.add(key, M.brass, new THREE.TorusGeometry(r * 0.55, 0.018, 6, 28), x, y - 0.72, z, Math.PI / 2, 0, 0);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU, cx = x + Math.cos(a) * r, cz = z + Math.sin(a) * r;
    H.cyl(key, M.brass, 0.03, 0.02, 0.04, 8, cx, y - 0.8, cz);
    H.cyl(key, M.panel, 0.016, 0.016, 0.1, 6, cx, y - 0.73, cz);
    H.add(key, M.glow, new THREE.SphereGeometry(0.035, 8, 6), cx, y - 0.66, cz);
    H.add(key, M.brass, new THREE.BoxGeometry(r, 0.014, 0.014), x + (Math.cos(a) * r) / 2, y - 0.72, z + (Math.sin(a) * r) / 2, 0, -a, 0);
  }
  for (let i = 0; i < 16; i++) {
    const a = ((i + 0.5) / 16) * TAU;
    H.add(key, M.crystal, new THREE.OctahedronGeometry(0.03, 0), x + Math.cos(a) * r * 0.97, y - 0.9, z + Math.sin(a) * r * 0.97);
  }
  H.cyl(key, M.crystal, 0.16, 0.0, 0.32, 10, x, y - 1.02, z);
}

/** Consolle con specchio e fiori in fondo al corridoio (lato ovest, x = −17). */
function westConsole(H, f) {
  const { M, rng } = H;
  const y0 = f * FH;
  H.box(f, M.woodDark, -17, -16.6, y0 + 0.8, y0 + 0.86, -0.75, 0.75);
  H.box(f, M.wood, -17, -16.64, y0 + 0.68, y0 + 0.8, -0.7, 0.7);
  for (const sz of [-1, 1]) H.cyl(f, M.brass, 0.018, 0.012, 0.7, 6, -16.68, y0 + 0.35, sz * 0.64);
  H.box(f, M.brass, -16.99, -16.95, y0 + 1.15, y0 + 2.35, -0.6, 0.6);
  H.vplane(f, M.mirror, 1.08, 1.08, -16.947, y0 + 1.75, 0, Math.PI / 2);
  H.cyl(f, M.potWhite, 0.09, 0.07, 0.3, 14, -16.8, y0 + 1.01, 0.3);
  for (let i = 0; i < 7; i++) H.add(f, i % 2 ? M.books[0] : M.linen, new THREE.IcosahedronGeometry(0.06, 0), -16.8 + (rng() - 0.5) * 0.16, y0 + 1.25 + rng() * 0.15, 0.3 + (rng() - 0.5) * 0.18);
  H.solid(f, -17, -16.6, y0, y0 + 0.86, -0.75, 0.75);
}

/* ---------- Luci (8 sempre presenti, regolate a seconda del piano) ---------- */
const LIGHTS0 = [
  [0, 2.95, -7.0, 16, 0xffe2b8], // reception
  [-5.4, 3.0, 10.0, 12, 0xffd2a4], // salotto con camino
  [12.6, 2.9, -6.2, 10, 0xffc88a], // bar
  [12.0, 3.0, 7.0, 13, 0xfff0dc], // sala colazioni
  [0, 3.1, 4.0, 15, 0xffe8c8], // centro della hall
  [-13.0, 3.0, 0, 8, 0xfff0dc], // atrio degli ascensori
];

function placeLights(K, f, suite) {
  const L = K.lights;
  if (f === 0) {
    LIGHTS0.forEach(([x, y, z, k, c], i) => { L[i].position.set(x, y, z); L[i].intensity = k; L[i].color.setHex(c); });
    return;
  }
  [-13, -3, 5, 13].forEach((x, i) => { L[i].position.set(x, f * FH + 3.05, 0); L[i].intensity = 9; L[i].color.setHex(0xffe2b8); });
  for (let i = 0; i < 2; i++) {
    const p = suite && suite.room.f === f ? suite.lights[i] : null;
    const l = L[4 + i];
    if (p) { l.position.set(p[0], p[1], p[2]); l.intensity = p[3]; l.color.setHex(0xffe6c4); } else l.intensity = 0;
  }
}

/* ---------- Hall (piano terra) ---------- */
function buildLobby(H) {
  const { I, M, T, K, rng } = H;
  const yc = ceilY(0);
  const g0 = H.floorG[0];
  I.room({ w: W, d: D, h: TOP, floorMat: std(0xffffff, { map: T.marbleFloor, roughness: 0.18, metalness: 0.02 }), wallMat: M.plaster, trim: 0x4a3324 });

  // Soffitto a cassettoni con cornice e lampadari
  H.plane(0, M.ceiling, -9, 17, -14, 14, yc - 0.005, null, true);
  H.plane(0, M.ceiling, -17, -9, -COR, COR, yc - 0.005, null, true);
  H.plane(0, M.ceiling, ST.xW, ST.xE, ST.zL, -COR, yc - 0.005, null, true);
  for (let z = -12; z <= 12; z += 4) H.box(0, M.ceiling, -9, 17, yc - 0.2, yc, z - 0.11, z + 0.11);
  for (let x = -6; x <= 14; x += 4) H.box(0, M.ceiling, x - 0.11, x + 0.11, yc - 0.2, yc, -14, 14);
  for (const z of [-13.94, 13.94]) H.box(0, M.ceiling, -9, 17, yc - 0.16, yc, z - 0.06, z + 0.06);
  H.box(0, M.ceiling, 16.88, 17, yc - 0.16, yc, -14, 14);
  for (const [x, z, r] of [[0, -6, 0.75], [0, 2, 0.85], [-4, 10, 0.6], [12, 6, 0.65]]) chandelier(H, 0, x, yc, z, r);

  // Passatoia rossa dall'ingresso alla reception e colonne di marmo
  H.plane(0, M.runner, -1.0, 1.0, -9.15, 13.55, 0.014, [2, 4]);
  for (const [x, z] of [[-6, -4], [6, -4], [-6, 4], [6, 4]]) {
    H.box(0, M.marbleDark, x - 0.46, x + 0.46, 0, 0.1, z - 0.46, z + 0.46);
    H.cyl(0, M.marbleDark, 0.4, 0.42, 0.22, 24, x, 0.21, z);
    H.cyl(0, M.brass, 0.34, 0.34, 0.05, 24, x, 0.345, z);
    H.cyl(0, M.marble, 0.3, 0.32, yc - 0.86, 24, x, 0.37 + (yc - 0.86) / 2, z);
    H.cyl(0, M.brass, 0.34, 0.34, 0.05, 24, x, yc - 0.465, z);
    H.cyl(0, M.marble, 0.46, 0.32, 0.25, 24, x, yc - 0.315, z);
    H.box(0, M.marble, x - 0.5, x + 0.5, yc - 0.19, yc, z - 0.5, z + 0.5);
    H.solid(0, x - 0.42, x + 0.42, 0, yc, z - 0.42, z + 0.42);
    H.camBox(g0, x - 0.3, x + 0.3, 0, yc, z - 0.3, z + 0.3);
  }

  // ---------- Reception ----------
  const dz0 = -9.95, dz1 = -9.25;
  H.box(0, M.wood, -4.5, 4.5, 0.12, 1.06, dz0, dz1);
  H.box(0, M.marbleDark, -4.5, 4.5, 0, 0.12, dz0, dz1 + 0.02);
  H.box(0, M.marble, -4.62, 4.62, 1.06, 1.12, dz0 - 0.05, dz1 + 0.1);
  for (let x = -4.2; x <= 4.21; x += 0.6) H.box(0, M.brass, x - 0.018, x + 0.018, 0.16, 0.96, dz1, dz1 + 0.014);
  H.box(0, M.brass, -4.5, 4.5, 0.98, 1.0, dz1, dz1 + 0.016);
  H.solid(0, -4.62, 4.62, 0, 1.12, dz0 - 0.05, dz1 + 0.1);
  H.box(0, M.woodDark, -4.3, 4.3, 0.72, 0.76, dz0 - 0.5, dz0);
  H.solid(0, -4.3, 4.3, 0, 0.76, dz0 - 0.5, dz0);
  for (const x of [-1.6, 1.6]) {
    H.box(0, M.black, x - 0.26, x + 0.26, 1.24, 1.56, dz0 + 0.04, dz0 + 0.08);
    H.vplane(0, M.screen, 0.48, 0.28, x, 1.4, dz0 + 0.035, Math.PI);
    H.box(0, M.black, x - 0.03, x + 0.03, 1.12, 1.24, dz0 + 0.05, dz0 + 0.08);
    H.box(0, M.black, x - 0.12, x + 0.12, 1.12, 1.13, dz0, dz0 + 0.14);
  }
  // Campanello, registro degli ospiti, lampada da banco e fiori
  H.cyl(0, M.brass, 0.06, 0.065, 0.015, 16, 0.4, 1.128, dz1 - 0.12);
  H.add(0, M.brass, new THREE.SphereGeometry(0.055, 16, 8, 0, TAU, 0, Math.PI / 2), 0.4, 1.135, dz1 - 0.12);
  H.cyl(0, M.brass, 0.008, 0.008, 0.03, 6, 0.4, 1.2, dz1 - 0.12);
  H.box(0, M.leather, -0.7, -0.3, 1.12, 1.15, dz1 - 0.34, dz1 - 0.06);
  H.box(0, M.linen, -0.68, -0.32, 1.15, 1.16, dz1 - 0.32, dz1 - 0.08);
  H.cyl(0, M.brass, 0.07, 0.08, 0.02, 14, -3.6, 1.13, dz1 - 0.25);
  H.cyl(0, M.brass, 0.01, 0.01, 0.3, 6, -3.6, 1.28, dz1 - 0.25);
  H.add(0, M.glowGreen, new THREE.SphereGeometry(0.11, 16, 8, 0, TAU, 0, Math.PI / 2), -3.6, 1.38, dz1 - 0.25);
  H.cyl(0, M.glass, 0.06, 0.05, 0.25, 12, 3.7, 1.245, dz1 - 0.2);
  for (let i = 0; i < 7; i++) H.add(0, i % 2 ? M.books[0] : M.linen, new THREE.IcosahedronGeometry(0.05, 0), 3.7 + (rng() - 0.5) * 0.18, 1.42 + rng() * 0.14, dz1 - 0.2 + (rng() - 0.5) * 0.18);
  // Parete di fondo: doghe di legno, insegna, casellario delle chiavi e orologi del mondo
  H.box(0, M.woodDark, -6, 6, 0, yc, -14, -13.92);
  for (let x = -5.7; x <= 5.71; x += 0.38) H.box(0, M.wood, x - 0.13, x + 0.13, 0.14, yc - 0.24, -13.92, -13.885);
  H.sign(0, 'GRAND HOTEL ★★★★', 4.8, 0.8, 0, 2.95, -13.86, 0, '#f0d58a', 'rgba(22,15,10,0.96)');
  H.box(0, M.woodDark, -4.0, -1.0, 1.25, 2.4, -13.885, -13.8);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) {
    const x = -3.75 + c * 0.5, y = 1.45 + r * 0.36;
    H.box(0, M.black, x - 0.21, x + 0.21, y - 0.15, y + 0.15, -13.8, -13.795);
    H.cyl(0, M.brass, 0.007, 0.007, 0.05, 6, x, y + 0.08, -13.77, Math.PI / 2, 0, 0);
    if (rng() < 0.62) {
      H.box(0, M.brass, x - 0.01, x + 0.01, y - 0.03, y + 0.08, -13.76, -13.75);
      H.cyl(0, M.velvet, 0.022, 0.022, 0.09, 8, x, y - 0.08, -13.755);
    }
  }
  const hour = K.hour;
  [['ROMA', 0], ['LONDON', -1], ['NEW YORK', -6], ['TOKYO', 8]].forEach(([name, off], i) => {
    const x = 1.6 + i * 1.05, y = 2.05;
    H.cyl(0, M.brass, 0.26, 0.26, 0.04, 28, x, y, -13.865, Math.PI / 2, 0, 0);
    H.add(0, M.clock, new THREE.CircleGeometry(0.22, 32), x, y, -13.843);
    const hh = (((hour + off) % 12) + 12) % 12, mm = (hour % 1) * 60;
    const ah = (hh / 12) * TAU, am = (mm / 60) * TAU;
    H.add(0, M.black, new THREE.BoxGeometry(0.014, 0.11, 0.006), x + Math.sin(ah) * 0.05, y + Math.cos(ah) * 0.05, -13.838, 0, 0, -ah);
    H.add(0, M.black, new THREE.BoxGeometry(0.01, 0.16, 0.006), x + Math.sin(am) * 0.075, y + Math.cos(am) * 0.075, -13.835, 0, 0, -am);
    H.sign(0, name, 0.72, 0.16, x, y - 0.38, -13.88, 0);
  });
  for (const x of [-0.85, 2.45]) H.npcAt(0, { shirt: 0x1d2a44, pants: 0x1a1d24, sleeves: 'long' }, x, -10.6, 0);
  H.interact(0, 0, -8.3, 'parlare con la reception (camere e notti)', {}, 2.4, 'hoteldesk');
  H.plant(0, -7.3, 0, -13.25, 1.3);
  H.plant(0, 7.3, 0, -13.25, 1.3);

  // ---------- Salotto con camino (parete ovest) ----------
  const fx = -9;
  H.box(0, M.marble, fx, -8.2, 0, 1.25, 8.8, 9.4);
  H.box(0, M.marble, fx, -8.2, 0, 1.25, 10.6, 11.2);
  H.box(0, M.marble, fx, -8.2, 0.95, 1.25, 9.4, 10.6);
  H.box(0, M.black, fx, -8.92, 0, 0.95, 9.4, 10.6);
  H.box(0, M.black, -8.92, -8.2, 0, 0.02, 9.4, 10.6);
  H.box(0, M.black, -8.92, -8.22, 0.02, 0.95, 9.4, 9.42);
  H.box(0, M.black, -8.92, -8.22, 0.02, 0.95, 10.58, 10.6);
  H.box(0, M.marbleDark, fx, -8.1, 1.25, 1.33, 8.7, 11.3);
  H.box(0, M.marbleDark, -8.2, -7.7, 0, 0.04, 8.9, 11.1);
  H.box(0, M.plaster, fx, -8.75, 1.33, yc - 0.16, 9.0, 11.0, [1, 1]);
  H.box(0, M.brass, -8.75, -8.72, 1.6, 2.75, 9.35, 10.65);
  H.vplane(0, M.mirror, 1.18, 1.03, -8.715, 2.175, 10, Math.PI / 2);
  for (const dz of [-0.12, 0.12]) H.cyl(0, M.woodDark, 0.07, 0.07, 0.8, 10, -8.55, 0.12, 10 + dz, Math.PI / 2, 0, 0);
  H.box(0, M.ember, -8.85, -8.3, 0.02, 0.06, 9.6, 10.4);
  H.solid(0, fx, -8.1, 0, 1.33, 8.7, 11.3);
  const fireGeo = new THREE.PlaneGeometry(0.85, 0.72);
  fireGeo.translate(0, 0.36, 0);
  const fires = [-0.55, 0.55].map((a) => {
    const m = new THREE.Mesh(fireGeo, M.fire);
    m.position.set(-8.55, 0.08, 10);
    m.rotation.y = Math.PI / 2 + a;
    m.renderOrder = 2;
    g0.add(m);
    return m;
  });
  I.animators.push((t) => {
    if (!g0.visible) return;
    fires.forEach((m, i) => m.scale.set(1 + Math.sin(t * 7.3 + i) * 0.06, 1 + Math.sin(t * 9.1 + i * 2) * 0.12 + Math.sin(t * 23 + i) * 0.05, 1));
    M.fire.opacity = 0.82 + Math.sin(t * 13) * 0.1;
    M.ember.emissiveIntensity = 1.4 + Math.sin(t * 5.3) * 0.3;
  });
  bookcase(H, 0, -9, -8.62, 5.9, 8.3, 2.3);
  bookcase(H, 0, -9, -8.62, 11.7, 13.85, 2.3);
  H.plane(0, M.rug, -7.6, -3.2, 8.2, 11.8, 0.013);
  sofa(H, 0, M.velvet, M.velvetLight, -5.4, 0, 8.25, 0, 2.4);
  sofa(H, 0, M.velvet, M.velvetLight, -5.4, 0, 11.75, Math.PI, 2.4);
  sofa(H, 0, M.velvetBlue, M.velvetBlueLight, -3.25, 0, 10.0, -Math.PI / 2, 0.95, 0.88);
  H.box(0, M.woodDark, -6.05, -4.75, 0.38, 0.43, 9.65, 10.35);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) H.cyl(0, M.brass, 0.018, 0.018, 0.38, 6, -5.4 + sx * 0.58, 0.19, 10 + sz * 0.28);
  H.box(0, M.books[1], -5.75, -5.35, 0.43, 0.47, 9.85, 10.15);
  H.box(0, M.books[0], -5.72, -5.38, 0.47, 0.5, 9.88, 10.12);
  H.cyl(0, M.potWhite, 0.07, 0.05, 0.2, 12, -4.95, 0.53, 10.05);
  H.solid(0, -6.05, -4.75, 0, 0.43, 9.65, 10.35);
  // Tavolino con lampada e lampada da terra
  H.cyl(0, M.woodDark, 0.25, 0.25, 0.04, 16, -3.55, 0.58, 8.1);
  H.cyl(0, M.brass, 0.02, 0.02, 0.56, 6, -3.55, 0.28, 8.1);
  H.cyl(0, M.brass, 0.05, 0.06, 0.3, 10, -3.55, 0.75, 8.1);
  H.cyl(0, M.glowSoft, 0.12, 0.17, 0.2, 16, -3.55, 0.98, 8.1);
  H.solid(0, -3.8, -3.3, 0, 0.6, 7.85, 8.35);
  H.cyl(0, M.brass, 0.16, 0.18, 0.03, 16, -3.4, 0.015, 12.6);
  H.cyl(0, M.brass, 0.015, 0.015, 1.6, 6, -3.4, 0.82, 12.6);
  H.cyl(0, M.glowSoft, 0.15, 0.22, 0.26, 16, -3.4, 1.7, 12.6);
  H.solid(0, -3.6, -3.2, 0, 1.8, 12.4, 12.8);
  npcSit(H, 0, {}, -6.0, 8.32, 0, 0.5);
  npcSit(H, 0, {}, -4.8, 11.68, Math.PI, 0.5);

  // ---------- Bar (angolo nord-est) ----------
  const bx0 = 13.2, bx1 = 13.9, bz0 = -9.4, bz1 = -3.0;
  H.box(0, M.woodDark, bx0, bx1, 0.1, 1.06, bz0, bz1);
  H.box(0, M.marbleDark, bx0, bx1, 0, 0.1, bz0, bz1);
  H.box(0, M.marbleDark, bx0 - 0.12, bx1 + 0.05, 1.06, 1.12, bz0 - 0.05, bz1 + 0.05);
  for (let z = bz0 + 0.4; z < bz1 - 0.2; z += 0.8) H.box(0, M.brass, bx0 - 0.012, bx0, 0.14, 0.96, z - 0.02, z + 0.02);
  H.cyl(0, M.brass, 0.025, 0.025, bz1 - bz0, 10, bx0 - 0.18, 0.2, (bz0 + bz1) / 2, Math.PI / 2, 0, 0);
  H.solid(0, bx0 - 0.12, bx1 + 0.05, 0, 1.12, bz0 - 0.05, bz1 + 0.05);
  for (const [z0, z1] of [[bz0, bz0 + 0.12], [bz1 - 0.12, bz1]]) {
    H.box(0, M.woodDark, bx1, 16.35, 0, 1.06, z0, z1);
    H.box(0, M.marbleDark, bx1, 16.35, 1.06, 1.1, z0 - 0.02, z1 + 0.02);
    H.solid(0, bx1, 16.35, 0, 1.1, z0, z1);
  }
  H.box(0, M.woodDark, 16.35, 17, 0, 0.95, bz0, bz1);
  H.box(0, M.marbleDark, 16.3, 17, 0.95, 1.0, bz0, bz1);
  H.vplane(0, M.mirror, bz1 - bz0 - 0.4, 1.3, 16.985, 1.85, (bz0 + bz1) / 2, -Math.PI / 2);
  for (const y of [1.35, 1.8, 2.25]) {
    H.box(0, M.chrome, 16.55, 17, y - 0.012, y, bz0 + 0.2, bz1 - 0.2);
    for (let z = bz0 + 0.32; z < bz1 - 0.3; z += 0.17) {
      const bh = 0.24 + rng() * 0.1, m = M.bottles[Math.floor(rng() * M.bottles.length)];
      H.cyl(0, m, 0.035, 0.038, bh, 10, 16.78, y + bh / 2, z);
      H.cyl(0, m, 0.012, 0.016, 0.09, 8, 16.78, y + bh + 0.045, z);
    }
  }
  H.solid(0, 16.3, 17, 0, 2.6, bz0, bz1);
  for (let z = bz0 + 0.6; z < bz1; z += 0.9) H.cyl(0, M.glass, 0.035, 0.03, 0.12, 10, bx0 + 0.25, 1.18, z);
  for (const z of [-7.7, -6.3]) {
    H.box(0, M.chrome, 13.55, 13.75, 1.12, 1.16, z - 0.1, z + 0.1);
    H.cyl(0, M.chrome, 0.03, 0.04, 0.3, 10, 13.65, 1.31, z);
    H.cyl(0, M.chrome, 0.012, 0.012, 0.12, 6, 13.58, 1.42, z, 0, 0, Math.PI / 2);
    H.cyl(0, M.black, 0.015, 0.015, 0.12, 6, 13.65, 1.52, z);
  }
  H.sign(0, 'BAR', 1.4, 0.4, 16.97, 2.95, (bz0 + bz1) / 2, -Math.PI / 2);
  for (let i = 0; i < 5; i++) {
    const z = bz0 + 0.8 + i * 1.15;
    H.cyl(0, M.chrome, 0.2, 0.22, 0.03, 16, 12.75, 0.015, z);
    H.cyl(0, M.chrome, 0.025, 0.025, 0.72, 8, 12.75, 0.39, z);
    H.add(0, M.chrome, new THREE.TorusGeometry(0.16, 0.012, 6, 20), 12.75, 0.32, z, Math.PI / 2, 0, 0);
    H.cyl(0, M.leather, 0.2, 0.18, 0.09, 18, 12.75, 0.8, z);
    H.solid(0, 12.55, 12.95, 0, 0.85, z - 0.2, z + 0.2);
  }
  for (const z of [-8.0, -6.2, -4.4]) {
    H.cyl(0, M.black, 0.006, 0.006, yc - 2.75, 4, 13.55, (yc + 2.75) / 2, z);
    H.cyl(0, M.brass, 0.05, 0.08, 0.06, 12, 13.55, 2.75, z);
    H.add(0, M.glow, new THREE.SphereGeometry(0.11, 14, 10), 13.55, 2.62, z);
  }
  H.npcAt(0, { shirt: 0xf2f2ee, pants: 0x1a1a1d, uniform: 'waiter' }, 15.0, -6.2, -Math.PI / 2);
  H.interact(0, 12.3, -6.2, 'ordinare al bar dell\'hotel', {}, 1.6, 'bar');

  // ---------- Sala colazioni (angolo sud-est) ----------
  [[10.2, 4.6], [14.0, 4.6], [10.2, 9.4], [14.0, 9.4]].forEach(([x, z]) => {
    H.cyl(0, M.linen, 0.64, 0.64, 0.03, 28, x, 0.765, z);
    H.cyl(0, M.linen, 0.64, 0.7, 0.55, 28, x, 0.48, z);
    H.cyl(0, M.woodDark, 0.28, 0.32, 0.05, 16, x, 0.025, z);
    for (let k = 0; k < 3; k++) {
      const a = 0.5 + k * 2.1;
      const px = x + Math.sin(a) * 0.42, pz = z + Math.cos(a) * 0.42;
      H.cyl(0, M.linen, 0.12, 0.1, 0.015, 18, px, 0.79, pz);
      H.cyl(0, M.potWhite, 0.035, 0.03, 0.07, 10, px + Math.cos(a) * 0.16, 0.815, pz - Math.sin(a) * 0.16);
      chair(H, 0, x + Math.sin(a) * 0.98, z + Math.cos(a) * 0.98, a + Math.PI);
    }
    H.cyl(0, M.glass, 0.04, 0.035, 0.18, 10, x, 0.87, z);
    H.add(0, M.books[3], new THREE.IcosahedronGeometry(0.05, 0), x, 0.99, z);
    H.solid(0, x - 0.66, x + 0.66, 0, 0.8, z - 0.66, z + 0.66);
  });
  npcSit(H, 0, {}, 10.2 + Math.sin(0.5) * 0.98, 4.6 + Math.cos(0.5) * 0.98, 0.5 + Math.PI, 0.5);
  npcSit(H, 0, {}, 14.0 + Math.sin(2.6) * 0.98, 9.4 + Math.cos(2.6) * 0.98, 2.6 + Math.PI, 0.5);
  H.box(0, M.woodDark, 16.15, 16.95, 0, 0.86, 3.0, 11.0);
  H.box(0, M.linen, 16.08, 16.97, 0.86, 0.9, 2.95, 11.05);
  H.box(0, M.linen, 16.07, 16.09, 0.5, 0.9, 2.95, 11.05);
  for (const z of [3.6, 4.5, 5.4]) {
    H.box(0, M.chrome, 16.25, 16.8, 0.9, 1.0, z - 0.3, z + 0.3);
    H.add(0, M.chrome, new THREE.SphereGeometry(0.24, 16, 8, 0, TAU, 0, Math.PI / 2), 16.52, 1.0, z);
  }
  for (const [z, m] of [[6.6, M.bottles[2]], [7.15, M.bottles[1]]]) {
    H.cyl(0, M.glass, 0.1, 0.1, 0.36, 14, 16.55, 1.08, z);
    H.cyl(0, m, 0.09, 0.09, 0.26, 14, 16.55, 1.04, z);
    H.cyl(0, M.chrome, 0.1, 0.1, 0.04, 14, 16.55, 1.28, z);
  }
  for (const z of [8.0, 8.65]) {
    H.cyl(0, M.woodLight, 0.2, 0.15, 0.08, 14, 16.52, 0.94, z);
    for (let i = 0; i < 5; i++) H.add(0, M.pastry, new THREE.SphereGeometry(0.05, 8, 6), 16.52 + (rng() - 0.5) * 0.2, 1.0, z + (rng() - 0.5) * 0.2);
  }
  H.box(0, M.black, 16.3, 16.85, 0.9, 1.45, 9.6, 10.3);
  H.box(0, M.chrome, 16.28, 16.3, 1.0, 1.4, 9.65, 10.25);
  H.add(0, M.potWhite, new THREE.SphereGeometry(0.2, 16, 8, 0, TAU, Math.PI / 2, Math.PI / 2), 16.52, 1.1, 10.72);
  for (let i = 0; i < 6; i++) H.add(0, [M.books[3], M.bottles[2], M.red][i % 3], new THREE.SphereGeometry(0.055, 8, 6), 16.52 + (rng() - 0.5) * 0.18, 1.08, 10.72 + (rng() - 0.5) * 0.18);
  H.solid(0, 16.07, 17, 0, 1.3, 2.95, 11.05);
  H.sign(0, 'SALA COLAZIONI', 2.2, 0.36, 16.97, 2.95, 7.0, -Math.PI / 2);
  H.npcAt(0, { shirt: 0xf2f2ee, pants: 0x1a1a1d, uniform: 'waiter' }, 15.55, 7.0, -Math.PI / 2);

  // ---------- Ingresso: carrello portabagagli, facchino, piante, portaombrelli ----------
  const tx = 3.4, tz = 12.3;
  H.box(0, M.velvet, tx - 0.55, tx + 0.55, 0.2, 0.24, tz - 0.32, tz + 0.32);
  H.box(0, M.brass, tx - 0.57, tx + 0.57, 0.16, 0.2, tz - 0.34, tz + 0.34);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) H.cyl(0, M.black, 0.07, 0.07, 0.04, 12, tx + sx * 0.45, 0.07, tz + sz * 0.26, 0, 0, Math.PI / 2);
  for (const sx of [-1, 1]) H.cyl(0, M.brass, 0.018, 0.018, 1.6, 8, tx + sx * 0.52, 1.0, tz);
  H.cyl(0, M.brass, 0.018, 0.018, 1.06, 8, tx, 1.8, tz, 0, 0, Math.PI / 2);
  H.box(0, M.leather, tx - 0.42, tx + 0.12, 0.24, 0.84, tz - 0.2, tz + 0.05);
  H.box(0, M.velvetBlue, tx + 0.15, tx + 0.48, 0.24, 0.64, tz - 0.22, tz + 0.2);
  H.box(0, M.fabric, tx - 0.3, tx + 0.3, 0.84, 1.06, tz - 0.15, tz + 0.1);
  H.solid(0, tx - 0.58, tx + 0.58, 0, 1.85, tz - 0.36, tz + 0.36);
  H.npcAt(0, { shirt: 0x8a1c24, pants: 0x1a1a1d, cap: 0x8a1c24, sleeves: 'long' }, 2.3, 12.5, Math.PI);
  H.plant(0, -1.95, 0, 13.35, 1.1, true);
  H.plant(0, 1.95, 0, 13.35, 1.1, true);
  H.cyl(0, M.brass, 0.13, 0.12, 0.55, 16, -3.0, 0.275, 13.5);
  H.solid(0, -3.15, -2.85, 0, 0.55, 13.35, 13.65);

  // Finestre con vista sulla città, zoccolatura e applique
  for (const x of [-5, 5, 10.5, 14.5]) H.window(0, x, 2.05, 14, 1.6, 2.1, Math.PI, 0.1 + x * 0.037, true);
  for (const z of [-0.5, 12.6]) H.window(0, 17, 2.05, z, 1.6, 2.1, -Math.PI / 2, 0.4 + z * 0.03);
  H.window(0, 9.0, 2.05, -14, 1.6, 2.1, 0, 0.72);
  wainscot(H, 0, true, -14, -9, -6, 0, 1);
  wainscot(H, 0, true, -14, 6, 17, 0, 1);
  wainscot(H, 0, false, -9, -14, -COR, 0, 1);
  wainscot(H, 0, false, -9, COR, 5.85, 0, 1);
  wainscot(H, 0, true, 14, -9, -0.95, 0, -1);
  wainscot(H, 0, true, 14, 0.95, 17, 0, -1);
  wainscot(H, 0, false, 17, -14, -9.45, 0, -1);
  wainscot(H, 0, false, 17, -2.95, 2.9, 0, -1);
  wainscot(H, 0, false, 17, 11.1, 14, 0, -1);
  wainscot(H, 0, true, -COR, -17, ST.xW, 0, 1);
  wainscot(H, 0, true, -COR, ST.xE, -9, 0, 1);
  for (const [a, b] of [[-17, -15.92], [-14.48, -12.92], [-11.48, -9]]) wainscot(H, 0, true, COR, a, b, 0, -1);
  wainscot(H, 0, false, -17, -COR, COR, 0, 1);
  for (const z of [-12, -8, -4.6, 3.2]) H.sconce(0, -9, 2.3, z, Math.PI / 2);
  for (const x of [-2.6, 2.6, 7.8, 12.6]) H.sconce(0, x, 2.3, 14, Math.PI);
  for (const x of [-7.6, 11.6, 15.4]) H.sconce(0, x, 2.3, -14, 0);
  H.sconce(0, 17, 2.3, -12, -Math.PI / 2);
  H.sconce(0, 17, 2.3, 1.6, -Math.PI / 2);
  westConsole(H, 0);
  H.sign(0, 'ASCENSORI · SCALE', 2.2, 0.36, -9.12, 3.2, 0, Math.PI / 2);
  for (const z of [-1.0, 1.0]) H.cyl(0, M.chrome, 0.004, 0.004, yc - 3.38, 4, -9.12, (yc + 3.38) / 2, z);
}

/* ---------- Piani delle camere (1-3) ---------- */
function buildFloor(H, f) {
  const { M } = H;
  const y0 = f * FH, yc = ceilY(f);
  const g = H.floorG[f];
  // Soletta: corpo fisico e volume per la camera (anche sotto le camere: si entra in quella prenotata)
  for (const [x0, x1, z0, z1] of [[-9, 17, -14, 14], [-17, -9, -COR, COR], [ST.xW, ST.xE, ST.zL, -COR]]) {
    H.solid(f, x0, x1, y0 - SLAB, y0, z0, z1);
    H.camBox(g, x0, x1, y0 - SLAB, y0, z0, z1);
  }
  H.solid(f, -16.5, -10.9, y0 - SLAB, y0, LIFT.z0, LIFT.z1);
  // Moquette, pietra del pianerottolo, soffitti e cornici
  H.plane(f, M.carpet, -17, 17, -COR, COR, y0 + 0.012, [6.4, 3.2]);
  H.plane(f, M.stone, ST.xW, ST.xE, ST.zL, -COR, y0 + 0.012, [2, 2]);
  H.plane(f, M.ceiling, -17, 17, -COR, COR, yc - 0.005, null, true);
  H.plane(f, M.ceiling, ST.xW, ST.xE, ST.zL, -COR, yc - 0.005, null, true);
  H.box(f, M.ceiling, -17, 17, yc - 0.1, yc, COR, COR - 0.08);
  H.box(f, M.ceiling, -17, ST.xW, yc - 0.1, yc, -COR, -COR + 0.08);
  H.box(f, M.ceiling, ST.xE, 17, yc - 0.1, yc, -COR, -COR + 0.08);
  // Muri del corridoio con le porte delle camere, zoccolatura, stipiti, targhette
  const per = [0.7, 1.4];
  for (const s of [-1, 1]) {
    const rooms = HOTEL_ROOMS.filter((r) => r.f === f && r.s === s);
    const z0 = s * COR, z1 = s * CW;
    let x = -9;
    for (const r of rooms) {
      const a = r.doorX - DOOR_W / 2, b = r.doorX + DOOR_W / 2;
      H.wall(f, M.wallpaper, x, a, y0, yc, z0, z1, per);
      H.wall(f, M.wallpaper, a, b, y0 + DOOR_H, yc, z0, z1, per);
      x = b;
    }
    H.wall(f, M.wallpaper, x, 17, y0, yc, z0, z1, per);
    let xa = -9;
    for (const r of rooms) { wainscot(H, f, true, z0, xa, r.doorX - 0.62, y0, -s); xa = r.doorX + 0.62; }
    wainscot(H, f, true, z0, xa, 16.95, y0, -s);
    for (const r of rooms) {
      const zf = s * COR, k = HOTEL_ROOMS.indexOf(r);
      H.box(f, M.woodDark, r.doorX - 0.62, r.doorX - 0.5, y0, y0 + DOOR_H + 0.1, zf, zf - s * 0.035);
      H.box(f, M.woodDark, r.doorX + 0.5, r.doorX + 0.62, y0, y0 + DOOR_H + 0.1, zf, zf - s * 0.035);
      H.box(f, M.woodDark, r.doorX - 0.66, r.doorX + 0.66, y0 + DOOR_H, y0 + DOOR_H + 0.14, zf, zf - s * 0.04);
      H.box(f, M.wood, r.doorX - 0.5, r.doorX - 0.48, y0, y0 + DOOR_H, s * COR, s * CW);
      H.box(f, M.wood, r.doorX + 0.48, r.doorX + 0.5, y0, y0 + DOOR_H, s * COR, s * CW);
      H.box(f, M.wood, r.doorX - 0.5, r.doorX + 0.5, y0 + DOOR_H - 0.02, y0 + DOOR_H, s * COR, s * CW);
      H.box(f, M.chrome, r.doorX - 0.5, r.doorX + 0.5, y0, y0 + 0.014, s * COR, s * CW);
      const col = k % 6, row = Math.floor(k / 6);
      H.vplane(f, M.plaque, 0.2, 0.125, r.doorX + 0.85, y0 + 1.6, s * (COR - 0.006), s > 0 ? Math.PI : 0,
        uvRect(new THREE.PlaneGeometry(0.2, 0.125), col / 6, 1 - (row + 1) / 3, (col + 1) / 6, 1 - row / 3));
      H.interact(f, r.doorX, s * 1.0, () => (H.K.svc ? H.K.svc.doorLabel(r) : null), { kind: 'door', room: r.number }, 1.1);
    }
    for (const x of [-7.2, 0.9, 9.6, 16.2]) H.sconce(f, x, y0 + 2.0, s * COR, s > 0 ? Math.PI : 0);
    [-5.6, 3.0, 11.7].forEach((x, i) => H.painting(f, x, y0 + 1.75, s * COR, s > 0 ? Math.PI : 0, 0.9, 0.7, i + f + (s > 0 ? 1 : 0)));
  }
  // Parte ovest: rivestimenti delle masse e del fronte degli ascensori, consolle con specchio
  const skin = (x0, x1, ya, yb, z0, z1) => H.box(f, M.wallpaper, x0, x1, ya, yb, z0, z1, [Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0)) / per[0], (yb - ya) / per[1]]);
  skin(-17, ST.xW, y0, yc, -COR, -COR + 0.012);
  skin(ST.xE, -9, y0, yc, -COR, -COR + 0.012);
  for (const [a, b] of [[-17, -15.8], [-14.6, -12.8], [-11.6, -9]]) skin(a, b, y0, yc, COR - 0.012, COR);
  for (const cx of LIFT.cx) skin(cx - 0.6, cx + 0.6, y0 + LIFT.doorH, yc, COR - 0.012, COR);
  skin(-17, -16.988, y0, yc, -COR, COR);
  wainscot(H, f, true, -COR, -17, ST.xW, y0, 1);
  wainscot(H, f, true, -COR, ST.xE, -9, y0, 1);
  for (const [a, b] of [[-17, -15.92], [-14.48, -12.92], [-11.48, -9]]) wainscot(H, f, true, COR, a, b, y0, -1);
  wainscot(H, f, false, -16.988, -COR, COR, y0, 1);
  westConsole(H, f);
  // Fondo est: finestra sulla città
  skin(16.988, 17, y0, yc, -COR, -0.75);
  skin(16.988, 17, y0, yc, 0.75, COR);
  skin(16.988, 17, y0, y0 + 1.0, -0.75, 0.75);
  skin(16.988, 17, y0 + 2.9, yc, -0.75, 0.75);
  H.window(f, 16.988, y0 + 1.95, 0, 1.5, 1.9, -Math.PI / 2, 0.15 + f * 0.21);
  wainscot(H, f, false, 16.988, -COR, -0.95, y0, -1);
  wainscot(H, f, false, 16.988, 0.95, COR, y0, -1);
  // Plafoniere, insegne, estintore
  for (const x of [-13, -8, -3, 1, 5, 9, 13]) {
    H.cyl(f, M.brass, 0.2, 0.2, 0.03, 20, x, yc - 0.015, 0);
    H.add(f, M.glowSoft, new THREE.SphereGeometry(0.17, 16, 8, 0, TAU, 0, Math.PI / 2), x, yc - 0.03, 0, Math.PI, 0, 0);
  }
  H.sign(f, `PIANO ${f}`, 1.2, 0.3, -10.0, y0 + 2.4, -COR + 0.02, 0);
  H.sign(f, 'USCITA DI SICUREZZA', 1.3, 0.3, (ST.xW + ST.xE) / 2, yc - 0.32, -COR - 0.05, 0, '#ffffff', 'rgba(16,120,52,0.96)');
  for (const dx of [-0.5, 0.5]) H.cyl(f, M.chrome, 0.004, 0.004, 0.17, 4, (ST.xW + ST.xE) / 2 + dx, yc - 0.085, -COR - 0.05);
  H.cyl(f, M.red, 0.08, 0.08, 0.5, 14, -16.3, y0 + 0.55, -COR + 0.12);
  H.cyl(f, M.black, 0.03, 0.03, 0.1, 8, -16.3, y0 + 0.85, -COR + 0.12);
  H.solid(f, -16.4, -16.2, y0, y0 + 0.9, -COR, -COR + 0.22);
  // Secondo piano: carrello delle pulizie e cameriera ai piani
  if (f === 2) {
    H.box(f, M.panel, 9.2, 10.4, y0 + 0.16, y0 + 1.0, -1.58, -1.08);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) H.cyl(f, M.black, 0.06, 0.06, 0.04, 10, 9.8 + sx * 0.5, y0 + 0.06, -1.33 + sz * 0.2, 0, 0, Math.PI / 2);
    for (let i = 0; i < 3; i++) H.box(f, [M.linen, M.fabric, M.linen][i], 9.3, 9.75, y0 + 1.0 + i * 0.09, y0 + 1.08 + i * 0.09, -1.5, -1.15);
    H.box(f, M.velvetBlue, 9.85, 10.35, y0 + 1.0, y0 + 1.35, -1.55, -1.1);
    H.solid(f, 9.15, 10.45, y0, y0 + 1.36, -1.6, -1.03);
    H.npcAt(f, { shirt: 0x2e4a5a, pants: 0x2e4a5a, sex: 'f', sleeves: 'short' }, 8.6, -1.1, Math.PI / 2);
  }
}

/* ---------- Porte delle camere (istanziate: un solo draw call) ---------- */
const _m4 = new THREE.Matrix4(), _q4 = new THREE.Quaternion(), _p4 = new THREE.Vector3(), _s4 = new THREE.Vector3(1, 1, 1), _e4 = new THREE.Euler();

function buildRoomDoors(H) {
  const { M, K } = H;
  const pw = DOOR_W - 0.04, ph = DOOR_H - 0.03;
  const panelGeo = new THREE.BoxGeometry(pw, ph, 0.05);
  panelGeo.translate(pw / 2 + 0.02, ph / 2 + 0.01, 0);
  const hb = new Batch();
  for (const sz of [-1, 1]) {
    hb.box(M.brass, 0.13, 0.024, 0.024, 0.83, 1.02, sz * 0.06);
    hb.cyl(M.brass, 0.032, 0.032, 0.012, 14, 0.9, 1.02, sz * 0.031, Math.PI / 2, 0, 0);
    hb.box(M.brass, 0.045, 0.1, 0.008, 0.9, 0.88, sz * 0.03);
    hb.cyl(M.brass, 0.008, 0.008, 0.01, 8, 0.5, 1.55, sz * 0.03, Math.PI / 2, 0, 0);
  }
  const handleGeo = hb.merge()[0][1];
  const n = HOTEL_ROOMS.length;
  const panels = new THREE.InstancedMesh(panelGeo, M.door, n);
  const handles = new THREE.InstancedMesh(handleGeo, M.brass, n);
  panels.frustumCulled = handles.frustumCulled = false;
  panels.receiveShadow = true;
  H.I.group.add(panels, handles);
  K.doorMeshes = { panels, handles };
  HOTEL_ROOMS.forEach((r, i) => {
    const y0 = r.f * FH, hz = r.s * 1.75;
    const body = H.P.single(pw, ph, 0.06, r.doorX, y0 + DOOR_H / 2, hz);
    const cam = H.camBox(H.floorG[r.f], r.doorX - 0.5, r.doorX + 0.5, y0, y0 + DOOR_H, hz - 0.03, hz + 0.03);
    const d = { room: r, i, hx: r.doorX - DOOR_W / 2, hz, y0, open: 0, want: 0, t: 0, body, cam };
    K.doors.push(d);
    poseDoor(K, d, H.O);
  });
}

/** Aggiorna istanze, corpo fisico (attivo solo da ferma) e collider della camera di una porta di camera. */
function poseDoor(K, d, O) {
  const a = -d.room.s * ease(d.open) * 1.6;
  _q4.setFromEuler(_e4.set(0, a, 0));
  _p4.set(d.hx, d.y0, d.hz);
  _m4.compose(_p4, _q4, _s4);
  const { panels, handles } = K.doorMeshes;
  panels.setMatrixAt(d.i, _m4);
  handles.setMatrixAt(d.i, _m4);
  panels.instanceMatrix.needsUpdate = true;
  handles.instanceMatrix.needsUpdate = true;
  const half = (DOOR_W - 0.04) / 2 + 0.02;
  d.body.collisionResponse = d.open < 0.001 || d.open > 0.999;
  d.body.position.set(O.x + d.hx + Math.cos(a) * half, O.y + d.y0 + DOOR_H / 2, O.z + d.hz - Math.sin(a) * half);
  d.body.quaternion.setFromEuler(0, a, 0);
  d.body.aabbNeedsUpdate = true;
  d.cam.layers.set(d.open < 0.02 ? 0 : 5);
}

/* =====================================================================
   Suite prenotata: costruita solo per la camera dell'ospite (e smontata al check-out)
   ===================================================================== */
const SUITE_PALETTES = [
  { floor: [154, 106, 60], paint: 0xece3d2, accent: 0x6f8a7a, sofa: 0x2f5d62, sofaL: 0x3b7076, throw: 0x7a1f2b, curtain: 0x5d4636, head: 0xcbb89a },
  { floor: [140, 131, 120], paint: 0xe6e6e2, accent: 0x2d3e5c, sofa: 0x6b6f74, sofaL: 0x80858b, throw: 0xc89b2c, curtain: 0x3a4350, head: 0x9aa0a8 },
  { floor: [94, 59, 38], paint: 0xeee0cf, accent: 0x2e5a45, sofa: 0x1f5a46, sofaL: 0x2a6e57, throw: 0xd99a8e, curtain: 0x6a2a35, head: 0xd8c3a0 },
];

/** Parquet a listoni sfalsati, ripetibile senza giunzioni. */
function parquetTexture(rgb, rng) {
  return canvasTex(makeCanvas, 512, 512, (g, w, h) => {
    const rows = 8, rh = h / rows;
    for (let r = 0; r < rows; r++) {
      const off = rng() * w;
      const planks = [];
      let x = 0;
      while (x < w - 1) { const len = Math.min(150 + rng() * 210, w - x); planks.push([x, len]); x += len; }
      for (const [x0, len] of planks) {
        const k = 1 + (rng() - 0.5) * 0.22;
        const col = `rgb(${Math.round(rgb[0] * k)},${Math.round(rgb[1] * k)},${Math.round(rgb[2] * k)})`;
        const grain = Array.from({ length: 5 }, () => [4 + rng() * (rh - 8), (rng() - 0.5) * 6, (rng() - 0.5) * 6]);
        for (const dx of [0, -w]) {
          const px = x0 + off + dx;
          g.fillStyle = col;
          g.fillRect(px, r * rh, len, rh);
          g.strokeStyle = 'rgba(40,24,12,0.16)';
          g.lineWidth = 1;
          for (const [gy, a, b] of grain) {
            g.beginPath();
            g.moveTo(px, r * rh + gy);
            g.bezierCurveTo(px + len * 0.3, r * rh + gy + a, px + len * 0.7, r * rh + gy + b, px + len, r * rh + gy);
            g.stroke();
          }
          g.fillStyle = 'rgba(20,12,6,0.5)';
          g.fillRect(px, r * rh, 2, rh);
        }
      }
      g.fillStyle = 'rgba(20,12,6,0.45)';
      g.fillRect(0, r * rh, w, 2);
    }
  });
}

/** Piastrelle di marmo chiaro 4×4 con fughe (bagno). */
function bathTileTexture(rng) {
  return canvasTex(makeCanvas, 256, 256, (g, w, h) => {
    const n = 4, s = w / n;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const v = 226 + Math.floor((rng() - 0.5) * 12);
        g.fillStyle = `rgb(${v},${v - 3},${v - 9})`;
        g.fillRect(i * s, j * s, s, s);
        g.strokeStyle = 'rgba(150,138,124,0.22)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(i * s + rng() * s, j * s);
        g.bezierCurveTo(i * s + rng() * s, j * s + s * 0.4, i * s + rng() * s, j * s + s * 0.6, i * s + rng() * s, j * s + s);
        g.stroke();
      }
    }
    g.fillStyle = 'rgba(170,160,148,0.95)';
    for (let k = 0; k <= n; k++) {
      g.fillRect(k * s - 1, 0, 2, h);
      g.fillRect(0, k * s - 1, w, 2);
    }
  });
}

/** Schermata di benvenuto della TV della camera. */
function tvTexture(room) {
  const c = makeCanvas(512, 288);
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 512, 288);
  grd.addColorStop(0, '#0c1a33');
  grd.addColorStop(1, '#2a1030');
  g.fillStyle = grd;
  g.fillRect(0, 0, 512, 288);
  g.textAlign = 'center';
  g.fillStyle = '#f0d58a';
  g.font = '600 40px "Oswald", "Impact", sans-serif';
  g.fillText('GRAND HOTEL ★★★★', 256, 84);
  g.fillStyle = '#f4efe6';
  g.font = '26px Georgia, serif';
  g.fillText(tr('Benvenuto nella tua camera'), 256, 142);
  g.fillStyle = '#f0d58a';
  g.font = '700 70px Georgia, serif';
  g.fillText(room.number, 256, 220);
  g.fillStyle = 'rgba(255,255,255,0.14)';
  g.fillRect(0, 252, 512, 36);
  g.fillStyle = '#dfe6f0';
  g.font = '17px sans-serif';
  g.fillText(tr('Wi-Fi gratuito · Colazione 7-10 · Check-out ore 12'), 256, 276);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Costruisce la suite della camera prenotata nel gruppo del suo piano: ingresso con armadio, bagno con doccia,
 * vasca, sanitari sospesi e doppio lavabo, salotto con divano, TV, tavolo da pranzo e minibar, camera con letto
 * matrimoniale, comodini, scrivania, poltrona e grande finestra sulla città. Ritorna l'oggetto da passare a removeSuite.
 */
export function buildSuite(I, K, room) {
  const O = I.group.position;
  const M = K.M;
  const r = room, s = r.s, y0 = r.f * FH;
  const Hc = ceilY(r.f) - y0;
  const U = r.xb - r.xa - 0.2, V = ROOM_V;
  const num = Number(r.number);
  const rng = mulberry(num * 7919 + 13);
  const pal = SUITE_PALETTES[num % SUITE_PALETTES.length];
  // Materiali propri della suite (liberati con la suite); gli altri sono quelli dell'hotel
  const T = { parquet: parquetTexture(pal.floor, rng), tiles: bathTileTexture(rng), tv: tvTexture(r) };
  const SM = {
    floor: std(0xffffff, { map: T.parquet, roughness: 0.42 }),
    tiles: std(0xffffff, { map: T.tiles, roughness: 0.16 }),
    paint: std(pal.paint, { roughness: 0.92 }),
    accent: std(pal.accent, { roughness: 0.9 }),
    sofa: std(pal.sofa, { roughness: 0.95 }),
    sofaL: std(pal.sofaL, { roughness: 0.97 }),
    throw: std(pal.throw, { roughness: 1 }),
    curtain: std(pal.curtain, { roughness: 0.95 }),
    head: std(pal.head, { roughness: 0.98 }),
    porcelain: std(0xf7f7f5, { roughness: 0.1 }),
    water: new THREE.MeshStandardMaterial({ color: 0x9fd0dc, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.6, depthWrite: false }),
    tv: new THREE.MeshBasicMaterial({ map: T.tv, toneMapped: false }),
  };
  const mats = Object.values(SM);
  const g = new THREE.Group();
  K.floorG[r.f].add(g);
  const b = new Batch(), bw = new Batch();
  const body = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: I.staticMaterial });
  body.position.set(O.x, O.y, O.z);
  const cams = [], its = [];
  const solid = (x0, x1, ya, yb, z0, z1) => {
    const xa = Math.min(x0, x1), xb = Math.max(x0, x1), za = Math.min(z0, z1), zb = Math.max(z0, z1);
    body.addShape(new CANNON.Box(new CANNON.Vec3((xb - xa) / 2, (yb - ya) / 2, (zb - za) / 2)), new CANNON.Vec3((xa + xb) / 2, (ya + yb) / 2, (za + zb) / 2));
  };
  // Adattatore con la stessa interfaccia di H (coordinate locali dell'interno) per riusare divani e sedie
  const SH = {
    M, rng,
    box(key, mat, x0, x1, ya, yb, z0, z1, uv = null) {
      const xa = Math.min(x0, x1), xb = Math.max(x0, x1), za = Math.min(z0, z1), zb = Math.max(z0, z1);
      (key === 'w' ? bw : b).box(mat, xb - xa, yb - ya, zb - za, (xa + xb) / 2, (ya + yb) / 2, (za + zb) / 2, 0, uv);
    },
    add(key, mat, geo, x, y, z, rx = 0, ry = 0, rz = 0) { b.add(mat, geo, x, y, z, rx, ry, rz); },
    cyl(key, mat, rt, rb, h, seg, x, y, z, rx = 0, ry = 0, rz = 0) { b.cyl(mat, rt, rb, h, seg, x, y, z, rx, ry, rz); },
    solid(key, x0, x1, ya, yb, z0, z1) { solid(x0, x1, ya, yb, z0, z1); },
    P: { box: (key, x0, x1, ya, yb, z0, z1) => solid(x0, x1, ya, yb, z0, z1) },
  };
  // Coordinate della camera: u lungo X (0 = muro ovest), v dal corridoio verso la facciata, h dal pavimento
  const X = (u) => r.xa + 0.1 + u;
  const Z = (v) => s * (CW + v);
  const Y = (h) => y0 + h;
  const RY = { pu: Math.PI / 2, nu: -Math.PI / 2, pv: s > 0 ? 0 : Math.PI, nv: s > 0 ? Math.PI : 0 };
  const ub = (mat, u0, u1, h0, h1, v0, v1, uv = null) => SH.box(0, mat, X(u0), X(u1), Y(h0), Y(h1), Z(v0), Z(v1), uv);
  const us = (u0, u1, h0, h1, v0, v1) => solid(X(u0), X(u1), Y(h0), Y(h1), Z(v0), Z(v1));
  const uw = (mat, u0, u1, h0, h1, v0, v1) => { SH.box('w', mat, X(u0), X(u1), Y(h0), Y(h1), Z(v0), Z(v1)); us(u0, u1, h0, h1, v0, v1); };
  const up = (mat, u0, u1, v0, v1, h, per = null, down = false) => {
    const w = Math.abs(u1 - u0), d = Math.abs(v1 - v0);
    b.add(mat, new THREE.PlaneGeometry(w, d), (X(u0) + X(u1)) / 2, Y(h), (Z(v0) + Z(v1)) / 2, down ? Math.PI / 2 : -Math.PI / 2, 0, 0, per ? [w / per[0], d / per[1]] : null);
  };
  const uvp = (mat, w, h, u, hh, v, ry, geo = null) => b.add(mat, geo || new THREE.PlaneGeometry(w, h), X(u), Y(hh), Z(v), 0, ry, 0);
  const ucyl = (mat, rt, rb, h, seg, u, hh, v, rx = 0, ry = 0, rz = 0) => b.cyl(mat, rt, rb, h, seg, X(u), Y(hh), Z(v), rx, ry, rz);
  const uadd = (mat, geo, u, hh, v, rx = 0, ry = 0, rz = 0) => b.add(mat, geo, X(u), Y(hh), Z(v), rx, ry, rz);
  const painting = (u, h, v, ry, w, hh, k) => {
    const nx = Math.sin(ry), nz = Math.cos(ry);
    b.add(M.brass, new THREE.BoxGeometry(w + 0.12, hh + 0.12, 0.04), X(u) + nx * 0.02, Y(h), Z(v) + nz * 0.02, 0, ry, 0);
    b.add(M.art[((k % 3) + 3) % 3], new THREE.PlaneGeometry(w, hh), X(u) + nx * 0.042, Y(h), Z(v) + nz * 0.042, 0, ry, 0);
  };
  const lamp = (u, v, base, k = 1) => {
    ucyl(M.brass, 0.07 * k, 0.08 * k, 0.02, 12, u, base + 0.01, v);
    ucyl(M.brass, 0.012, 0.012, 0.3 * k, 6, u, base + 0.17 * k, v);
    ucyl(M.glowSoft, 0.1 * k, 0.14 * k, 0.2 * k, 16, u, base + 0.4 * k, v);
  };
  const ceilingLight = (u, v, rad) => {
    ucyl(M.brass, rad + 0.03, rad + 0.03, 0.02, 24, u, Hc - 0.01, v);
    ucyl(M.glowSoft, rad, rad, 0.02, 24, u, Hc - 0.025, v);
  };

  // ---------- Muri, pavimenti, soffitto ----------
  uw(SM.paint, -0.1, 0, 0, Hc, 0, 7.32);
  uw(SM.accent, -0.1, 0, 0, Hc, 7.32, V);
  uw(SM.paint, U, U + 0.1, 0, Hc, 0, V);
  ub(SM.paint, 0, 4.9, 0, Hc, 0, 0.015);
  ub(SM.paint, 5.9, U, 0, Hc, 0, 0.015);
  ub(SM.paint, 4.9, 5.9, DOOR_H, Hc, 0, 0.015);
  ub(M.woodDark, 4.78, 4.9, 0, DOOR_H + 0.1, 0.015, 0.05);
  ub(M.woodDark, 5.9, 6.02, 0, DOOR_H + 0.1, 0.015, 0.05);
  ub(M.woodDark, 4.74, 6.06, DOOR_H, DOOR_H + 0.14, 0.015, 0.055);
  const wu0 = 2.4, wu1 = 6.8, wh0 = 0.45, wh1 = 3.05, wv = V - 0.015;
  ub(SM.paint, 0, wu0, 0, Hc, wv, V);
  ub(SM.paint, wu1, U, 0, Hc, wv, V);
  ub(SM.paint, wu0, wu1, 0, wh0, wv, V);
  ub(SM.paint, wu0, wu1, wh1, Hc, wv, V);
  up(SM.floor, 3.42, U, 0, 4.52, 0.012, [1.6, 1.6]);
  up(SM.floor, 0, U, 4.52, V, 0.012, [1.6, 1.6]);
  up(M.ceiling, 0, U, 0, V, Hc - 0.005, null, true);
  // Battiscopa e cornice
  ub(M.woodDark, 0, 0.015, 0, 0.1, 4.52, V);
  ub(M.woodDark, U - 0.015, U, 0, 0.1, 0, V);
  ub(M.woodDark, 3.42, 4.78, 0, 0.1, 0.015, 0.03);
  ub(M.woodDark, 6.02, U, 0, 0.1, 0.015, 0.03);
  ub(M.woodDark, 0, U, 0, 0.1, V - 0.03, wv);
  ub(M.ceiling, 0, U, Hc - 0.09, Hc, 0.015, 0.07);
  ub(M.ceiling, 0, U, Hc - 0.09, Hc, V - 0.07, wv);
  ub(M.ceiling, 0, 0.06, Hc - 0.09, Hc, 0, V);
  ub(M.ceiling, U - 0.06, U, Hc - 0.09, Hc, 0, V);

  // ---------- Grande finestra sulla città con tende ----------
  uvp(M.view, wu1 - wu0, wh1 - wh0, (wu0 + wu1) / 2, (wh0 + wh1) / 2, V - 0.006, RY.nv, viewGeo(wu1 - wu0, wh1 - wh0, (num % 7) * 0.09));
  const fr = 0.07;
  ub(M.panel, wu0 - fr, wu1 + fr, wh1, wh1 + fr, wv - 0.08, wv);
  ub(M.panel, wu0 - fr, wu1 + fr, wh0 - fr, wh0, wv - 0.08, wv);
  ub(M.panel, wu0 - fr, wu0, wh0, wh1, wv - 0.08, wv);
  ub(M.panel, wu1, wu1 + fr, wh0, wh1, wv - 0.08, wv);
  for (const mu of [wu0 + (wu1 - wu0) / 3, wu0 + (2 * (wu1 - wu0)) / 3]) ub(M.panel, mu - 0.03, mu + 0.03, wh0, wh1, wv - 0.06, wv);
  ub(M.panel, wu0, wu1, 2.5, 2.55, wv - 0.05, wv);
  ub(M.marble, wu0 - 0.2, wu1 + 0.2, wh0 - fr - 0.05, wh0 - fr, wv - 0.3, wv);
  for (const c0 of [wu0 - 0.65, wu1 + 0.08]) {
    for (let k = 0; k < 4; k++) {
      const a = c0 + k * 0.14;
      ub(SM.curtain, a, a + 0.15, 0.04, 3.2, V - 0.2 + (k % 2) * 0.05, V - 0.12 + (k % 2) * 0.05);
    }
  }
  ucyl(M.brass, 0.018, 0.018, wu1 - wu0 + 1.5, 8, (wu0 + wu1) / 2, 3.28, V - 0.15, 0, 0, Math.PI / 2);
  for (const eu of [wu0 - 0.75, wu1 + 0.75]) uadd(M.brass, new THREE.SphereGeometry(0.035, 10, 8), eu, 3.28, V - 0.15);

  // ---------- Bagno: pareti, piastrelle, doccia, vasca, sanitari, doppio lavabo ----------
  uw(SM.paint, 3.3, 3.42, 0, Hc, 0, 1.3);
  uw(SM.paint, 3.3, 3.42, 0, Hc, 2.2, 4.52);
  uw(SM.paint, 3.3, 3.42, 2.2, Hc, 1.3, 2.2);
  uw(SM.paint, 0, 3.3, 0, Hc, 4.4, 4.52);
  ub(M.woodDark, 3.42, 3.46, 0, 2.28, 1.22, 1.3);
  ub(M.woodDark, 3.42, 3.46, 0, 2.28, 2.2, 2.28);
  ub(M.woodDark, 3.42, 3.46, 2.2, 2.28, 1.22, 2.28);
  ub(M.wood, 3.47, 3.51, 0.03, 2.22, 0.3, 1.24);
  ub(M.black, 3.48, 3.52, 2.27, 2.31, 0.2, 2.35);
  ub(M.black, 3.51, 3.53, 0.9, 1.3, 1.12, 1.15);
  const th = 2.4;
  up(SM.tiles, 0, 3.3, 0, 4.4, 0.012, [1.2, 1.2]);
  ub(SM.tiles, 0, 0.012, 0, th, 0, 4.4, [4.4 / 1.2, th / 1.2]);
  ub(SM.tiles, 0.012, 3.3, 0, th, 0.015, 0.027, [3.29 / 1.2, th / 1.2]);
  ub(SM.tiles, 3.288, 3.3, 0, th, 0.027, 1.3, [1.27 / 1.2, th / 1.2]);
  ub(SM.tiles, 3.288, 3.3, 0, th, 2.2, 4.4, [2.2 / 1.2, th / 1.2]);
  ub(SM.tiles, 0.012, 3.288, 0, th, 4.388, 4.4, [3.28 / 1.2, th / 1.2]);
  ub(M.chrome, 0.012, 3.288, th, th + 0.015, 0.027, 0.035);
  ub(M.chrome, 0.012, 3.288, th, th + 0.015, 4.38, 4.388);
  ceilingLight(1.65, 2.2, 0.18);
  // Doccia nell'angolo (piatto, vetri, soffione a pioggia, miscelatore)
  ub(SM.porcelain, 0.012, 1.25, 0, 0.06, 0.027, 1.25);
  ucyl(M.chrome, 0.05, 0.05, 0.004, 14, 0.62, 0.062, 0.64);
  ub(M.glass, 1.24, 1.25, 0.06, 2.1, 0.027, 0.66);
  ub(M.glass, 0.012, 1.25, 0.06, 2.1, 1.24, 1.25);
  ub(M.chrome, 1.235, 1.256, 0.06, 2.1, 0.64, 0.67);
  ub(M.chrome, 0.012, 1.256, 2.08, 2.1, 1.235, 1.256);
  ucyl(M.chrome, 0.012, 0.012, 0.36, 8, 0.19, 2.12, 0.64, 0, 0, Math.PI / 2);
  ucyl(M.chrome, 0.14, 0.14, 0.015, 24, 0.38, 2.1, 0.64);
  ucyl(M.chrome, 0.035, 0.035, 0.06, 12, 0.042, 1.1, 0.64, 0, 0, Math.PI / 2);
  ucyl(M.chrome, 0.01, 0.01, 0.62, 6, 0.03, 1.42, 0.64);
  us(1.23, 1.26, 0, 2.1, 0.027, 0.67);
  us(0.012, 1.26, 0, 2.1, 1.23, 1.26);
  // Vasca da bagno lungo il muro ovest
  const tu0 = 0.012, tu1 = 0.85, tv0 = 2.55, tv1 = 4.388, tH = 0.58;
  ub(SM.porcelain, tu0, tu1, 0, 0.1, tv0, tv1);
  ub(SM.porcelain, tu0, tu0 + 0.08, 0.1, tH, tv0, tv1);
  ub(SM.porcelain, tu1 - 0.08, tu1, 0.1, tH, tv0, tv1);
  ub(SM.porcelain, tu0 + 0.08, tu1 - 0.08, 0.1, tH, tv0, tv0 + 0.08);
  ub(SM.porcelain, tu0 + 0.08, tu1 - 0.08, 0.1, tH, tv1 - 0.08, tv1);
  up(SM.water, tu0 + 0.08, tu1 - 0.08, tv0 + 0.08, tv1 - 0.08, 0.44);
  ucyl(M.chrome, 0.018, 0.018, 0.16, 8, 0.43, 0.72, tv1 - 0.08, Math.PI / 2, 0, 0);
  ucyl(M.chrome, 0.025, 0.025, 0.12, 10, 0.43, 0.65, tv1 - 0.02);
  for (const du of [0.3, 0.56]) ucyl(M.chrome, 0.022, 0.022, 0.03, 10, du, 0.68, tv1 - 0.03, Math.PI / 2, 0, 0);
  up(M.linen, tu1 + 0.05, tu1 + 0.6, 3.1, 3.9, 0.016);
  us(tu0, tu1, 0, tH, tv0, tv1);
  // Sanitari sospesi sulla parete verso il salotto
  const bv = 4.388;
  const wcU = 1.55;
  ub(SM.porcelain, wcU - 0.18, wcU + 0.18, 0.24, 0.42, bv - 0.2, bv);
  ucyl(SM.porcelain, 0.2, 0.16, 0.18, 22, wcU, 0.33, bv - 0.36);
  ucyl(SM.porcelain, 0.205, 0.205, 0.03, 22, wcU, 0.435, bv - 0.36);
  ub(M.chrome, wcU - 0.12, wcU + 0.12, 1.0, 1.15, bv - 0.012, bv);
  us(wcU - 0.21, wcU + 0.21, 0, 0.45, bv - 0.58, bv);
  const bdU = 2.4;
  ub(SM.porcelain, bdU - 0.17, bdU + 0.17, 0.24, 0.4, bv - 0.2, bv);
  ucyl(SM.porcelain, 0.18, 0.15, 0.16, 22, bdU, 0.32, bv - 0.34);
  ucyl(M.chrome, 0.015, 0.015, 0.1, 8, bdU, 0.45, bv - 0.18);
  us(bdU - 0.19, bdU + 0.19, 0, 0.42, bv - 0.53, bv);
  ucyl(M.chrome, 0.012, 0.012, 0.16, 8, 1.98, 0.72, bv - 0.06, 0, 0, Math.PI / 2);
  ucyl(M.linen, 0.055, 0.055, 0.11, 14, 1.98, 0.72, bv - 0.07, 0, 0, Math.PI / 2);
  // Doppio lavabo sospeso con specchio retroilluminato
  const va0 = 1.45, va1 = 3.15, vt = 0.027, vd = 0.55;
  ub(M.woodDark, va0, va1, 0.3, 0.82, vt, vt + vd - 0.03);
  ub(M.marble, va0 - 0.02, va1 + 0.02, 0.82, 0.86, vt, vt + vd);
  ub(M.chrome, va0 + 0.2, va1 - 0.2, 0.69, 0.705, vt + vd - 0.03, vt + vd - 0.02);
  for (const bu of [va0 + 0.45, va1 - 0.45]) {
    ucyl(SM.porcelain, 0.2, 0.16, 0.12, 24, bu, 0.92, vt + 0.3);
    ucyl(M.chrome, 0.025, 0.025, 0.005, 10, bu, 0.982, vt + 0.3);
    ucyl(M.chrome, 0.018, 0.02, 0.3, 10, bu, 1.01, vt + 0.07);
    ucyl(M.chrome, 0.012, 0.012, 0.14, 8, bu, 1.15, vt + 0.14, Math.PI / 2, 0, 0);
  }
  ub(M.dark, va0, va1, 1.1, 2.1, vt, vt + 0.02);
  uvp(M.mirror, va1 - va0 - 0.04, 0.96, (va0 + va1) / 2, 1.6, vt + 0.021, RY.pv);
  ub(M.glowSoft, va0 + 0.05, va1 - 0.05, 2.12, 2.15, vt, vt + 0.03);
  ucyl(M.chrome, 0.05, 0.05, 0.008, 14, 3.2, 0.78, vt + 0.33, 0, 0, Math.PI / 2);
  ub(M.linen, 3.17, 3.23, 0.5, 0.8, vt + 0.2, vt + 0.46);
  us(va0, va1, 0.3, 0.86, vt, vt + vd);
  // Scaldasalviette con asciugamani
  ucyl(M.chrome, 0.012, 0.012, 1.0, 8, 3.2, 1.28, 3.1, Math.PI / 2, 0, 0);
  ucyl(M.chrome, 0.012, 0.012, 1.0, 8, 3.2, 0.9, 3.1, Math.PI / 2, 0, 0);
  ub(M.linen, 3.16, 3.24, 0.72, 1.29, 2.66, 3.04);
  ub(M.linen, 3.16, 3.24, 0.8, 1.29, 3.16, 3.52);

  // ---------- Ingresso: armadio, consolle con specchio, portavaligie, porta-tessera ----------
  const au = U - 0.62;
  ub(M.woodLight, au, U, 0, 2.5, 0.25, 2.45);
  ub(M.wood, au - 0.02, au, 0.05, 2.45, 0.27, 1.34);
  ub(M.wood, au - 0.02, au, 0.05, 2.45, 1.36, 2.43);
  uvp(M.mirror, 0.82, 1.7, au - 0.022, 1.3, 1.895, RY.nu);
  ub(M.brass, au - 0.05, au - 0.02, 0.9, 1.3, 1.28, 1.3);
  ub(M.brass, au - 0.05, au - 0.02, 0.9, 1.3, 1.4, 1.42);
  us(au - 0.02, U, 0, 2.5, 0.25, 2.45);
  ub(M.woodDark, 3.42, 3.8, 0.82, 0.86, 2.5, 3.9);
  ub(M.woodDark, 3.42, 3.76, 0.62, 0.82, 2.55, 3.85);
  for (const lv of [2.56, 3.84]) ucyl(M.brass, 0.015, 0.012, 0.62, 6, 3.74, 0.31, lv);
  ub(M.brass, 3.42, 3.45, 1.25, 2.25, 2.75, 3.65);
  uvp(M.mirror, 0.84, 0.94, 3.452, 1.75, 3.2, RY.pu);
  lamp(3.6, 2.75, 0.86);
  ucyl(M.potWhite, 0.06, 0.05, 0.2, 12, 3.6, 0.96, 3.62);
  for (let k = 0; k < 6; k++) uadd(k % 2 ? M.books[2] : M.linen, new THREE.IcosahedronGeometry(0.05, 0), 3.6 + (rng() - 0.5) * 0.12, 1.12 + rng() * 0.12, 3.62 + (rng() - 0.5) * 0.14);
  us(3.42, 3.8, 0, 0.86, 2.5, 3.9);
  ub(M.woodDark, 7.9, 8.4, 0.44, 0.48, 2.8, 3.7);
  for (const lu of [7.95, 8.35]) for (const lv of [2.85, 3.65]) ucyl(M.woodDark, 0.015, 0.015, 0.44, 6, lu, 0.22, lv);
  for (const lv of [2.95, 3.25, 3.55]) ub(M.leather, 7.9, 8.4, 0.48, 0.49, lv - 0.03, lv + 0.03);
  us(7.9, 8.4, 0, 0.49, 2.8, 3.7);
  ub(M.dark, 6.22, 6.38, 1.1, 1.26, 0.015, 0.035);
  ub(M.glowGreen, 6.27, 6.33, 1.22, 1.235, 0.035, 0.04);
  ub(M.panel, 6.5, 6.6, 1.15, 1.25, 0.015, 0.03);
  ceilingLight(4.4, 1.3, 0.1);
  ceilingLight(6.6, 1.3, 0.1);

  // ---------- Salotto: TV, divano, tavolino, tappeto, tavolo da pranzo, minibar ----------
  ub(M.woodDark, 0.6, 2.9, 0.12, 0.55, 4.52, 4.97);
  ub(M.wood, 0.58, 2.92, 0.55, 0.58, 4.52, 4.99);
  for (const lu of [0.7, 2.8]) ub(M.brass, lu - 0.02, lu + 0.02, 0, 0.12, 4.6, 4.9);
  ub(M.brass, 0.75, 2.75, 0.33, 0.345, 4.97, 4.98);
  ub(M.black, 1.0, 2.5, 1.0, 1.86, 4.52, 4.56);
  uvp(SM.tv, 1.44, 0.8, 1.75, 1.43, 4.562, RY.pv);
  ub(M.black, 1.2, 2.3, 0.58, 0.64, 4.6, 4.7);
  ucyl(M.potWhite, 0.07, 0.05, 0.25, 12, 0.85, 0.705, 4.75);
  ub(M.books[2], 2.4, 2.75, 0.58, 0.62, 4.6, 4.85);
  us(0.58, 2.92, 0, 0.58, 4.52, 4.99);
  up(M.rug, 0.4, 3.1, 4.95, 7.12, 0.016);
  sofa(SH, 0, SM.sofa, SM.sofaL, X(1.75), Y(0), Z(6.6), RY.nv, 2.3, 0.92);
  for (const pu of [0.95, 2.55]) uadd(SM.throw, new THREE.BoxGeometry(0.42, 0.4, 0.12), pu, 0.76, 6.68, 0, RY.nv, pu < 1.75 ? 0.12 : -0.12);
  ub(M.marble, 1.15, 2.35, 0.38, 0.42, 5.3, 5.9);
  ub(M.woodDark, 1.2, 2.3, 0.08, 0.1, 5.35, 5.85);
  for (const lu of [1.19, 2.31]) for (const lv of [5.34, 5.86]) ucyl(M.brass, 0.015, 0.015, 0.38, 6, lu, 0.19, lv);
  ub(M.books[4], 1.4, 1.75, 0.42, 0.46, 5.45, 5.7);
  ucyl(M.potWhite, 0.12, 0.07, 0.07, 16, 2.05, 0.455, 5.6);
  us(1.15, 2.35, 0, 0.42, 5.3, 5.9);
  ucyl(M.woodDark, 0.5, 0.5, 0.04, 28, 4.4, 0.76, 5.3);
  ucyl(M.woodDark, 0.05, 0.07, 0.72, 10, 4.4, 0.38, 5.3);
  ucyl(M.woodDark, 0.25, 0.28, 0.04, 18, 4.4, 0.02, 5.3);
  ucyl(M.potWhite, 0.14, 0.08, 0.07, 16, 4.4, 0.815, 5.3);
  for (let k = 0; k < 4; k++) uadd([M.red, M.books[3], M.leaf][k % 3], new THREE.SphereGeometry(0.045, 10, 8), 4.4 + Math.cos(k * 1.6) * 0.06, 0.86, 5.3 + Math.sin(k * 1.6) * 0.06);
  us(3.9, 4.9, 0, 0.78, 4.8, 5.8);
  chair(SH, 0, X(4.4), Z(4.55), RY.pv, y0);
  chair(SH, 0, X(4.4), Z(6.05), RY.nv, y0);
  ucyl(M.black, 0.005, 0.005, Hc - 2.0, 4, 4.4, (Hc + 2.0) / 2, 5.3);
  ucyl(M.brass, 0.05, 0.22, 0.18, 18, 4.4, 1.93, 5.3);
  uadd(M.glow, new THREE.SphereGeometry(0.07, 12, 8), 4.4, 1.86, 5.3);
  ub(M.woodDark, 8.0, U, 0, 0.88, 4.2, 5.8);
  ub(M.marbleDark, 7.98, U, 0.88, 0.92, 4.18, 5.82);
  ub(M.dark, 7.985, 8.0, 0.1, 0.7, 4.3, 4.9);
  ub(M.chrome, 7.97, 7.985, 0.5, 0.62, 4.83, 4.85);
  ub(M.black, 8.1, 8.4, 0.92, 1.2, 4.35, 4.6);
  ub(M.chrome, 8.08, 8.1, 1.05, 1.15, 4.42, 4.53);
  for (const gv of [4.95, 5.08, 5.21]) ucyl(M.glass, 0.03, 0.025, 0.1, 10, 8.2, 0.97, gv);
  ucyl(M.bottles[0], 0.035, 0.035, 0.28, 10, 8.25, 1.06, 5.45);
  ucyl(M.bottles[0], 0.012, 0.016, 0.08, 8, 8.25, 1.24, 5.45);
  ucyl(M.chrome, 0.09, 0.07, 0.18, 14, 8.2, 1.01, 5.65);
  us(7.98, U, 0, 0.92, 4.18, 5.82);
  painting(U, 1.75, 5.0, RY.nu, 1.0, 0.75, num);
  ucyl(M.brass, 0.14, 0.16, 0.03, 16, 0.3, 0.015, 6.9);
  ucyl(M.brass, 0.012, 0.012, 1.55, 6, 0.3, 0.8, 6.9);
  ucyl(M.glowSoft, 0.14, 0.2, 0.26, 16, 0.3, 1.66, 6.9);
  us(0.15, 0.45, 0, 1.8, 6.75, 7.05);
  ceilingLight(1.75, 5.8, 0.22);

  // ---------- Parete divisoria con varco verso la camera ----------
  uw(SM.paint, 0, 5.6, 0, Hc, 7.2, 7.32);
  uw(SM.paint, 8.0, U, 0, Hc, 7.2, 7.32);
  uw(SM.paint, 5.6, 8.0, 2.6, Hc, 7.2, 7.32);
  for (const [v0, v1] of [[7.16, 7.2], [7.32, 7.36]]) {
    ub(M.woodDark, 5.52, 5.6, 0, 2.66, v0, v1);
    ub(M.woodDark, 8.0, 8.08, 0, 2.66, v0, v1);
    ub(M.woodDark, 5.52, 8.08, 2.6, 2.68, v0, v1);
  }

  // ---------- Camera da letto ----------
  const bv0 = 8.75, bv1 = 10.65, bvC = (bv0 + bv1) / 2;
  ub(M.woodDark, 0.012, 0.1, 0, 1.42, bv0 - 0.3, bv1 + 0.3);
  const ch = (bv1 - bv0 + 0.56) / 6;
  for (let k = 0; k < 6; k++) { const a = bv0 - 0.28 + k * ch; ub(SM.head, 0.1, 0.17, 0.45, 1.34, a + 0.015, a + ch - 0.015); }
  ub(M.woodDark, 0.12, 2.25, 0.08, 0.36, bv0, bv1);
  for (const lu of [0.2, 2.17]) for (const lv of [bv0 + 0.08, bv1 - 0.08]) ub(M.brass, lu - 0.03, lu + 0.03, 0, 0.08, lv - 0.03, lv + 0.03);
  ub(M.linen, 0.16, 2.2, 0.36, 0.6, bv0 + 0.04, bv1 - 0.04);
  ub(M.linen, 0.75, 2.24, 0.42, 0.66, bv0 - 0.01, bv1 + 0.01);
  ub(M.linen, 0.72, 0.8, 0.6, 0.68, bv0 - 0.01, bv1 + 0.01);
  ub(SM.throw, 1.7, 2.1, 0.62, 0.675, bv0 - 0.03, bv1 + 0.03);
  ub(SM.throw, 2.1, 2.27, 0.3, 0.675, bv0 - 0.03, bv1 + 0.03);
  for (const pv of [bvC - 0.46, bvC + 0.46]) uadd(M.linen, new THREE.BoxGeometry(0.42, 0.17, 0.78), 0.42, 0.7, pv, 0, 0, 0.32);
  for (const pv of [bvC - 0.27, bvC + 0.27]) uadd(SM.throw, new THREE.BoxGeometry(0.13, 0.36, 0.5), 0.66, 0.8, pv, 0, 0, 0.22);
  us(0.012, 2.27, 0, 0.62, bv0 - 0.3, bv1 + 0.3);
  painting(0.012, 2.05, bvC, RY.pu, 1.4, 0.8, num + 1);
  for (const [n0, n1] of [[7.95, 8.4], [11.0, 11.45]]) {
    const nc = (n0 + n1) / 2;
    ub(M.woodDark, 0.05, 0.5, 0.1, 0.55, n0, n1);
    ub(M.wood, 0.04, 0.52, 0.55, 0.58, n0 - 0.01, n1 + 0.01);
    ub(M.brass, 0.5, 0.515, 0.36, 0.38, nc - 0.08, nc + 0.08);
    for (const lu of [0.09, 0.46]) for (const lv of [n0 + 0.04, n1 - 0.04]) ucyl(M.brass, 0.012, 0.012, 0.1, 6, lu, 0.05, lv);
    lamp(0.27, nc, 0.58);
    us(0.04, 0.52, 0, 0.58, n0 - 0.01, n1 + 0.01);
  }
  ub(M.black, 0.15, 0.32, 0.58, 0.62, 8.05, 8.22);
  ub(M.books[1], 0.12, 0.4, 0.58, 0.61, 11.08, 11.3);
  ub(SM.sofaL, 2.45, 2.9, 0.36, 0.47, 9.0, 10.4);
  ub(M.woodDark, 2.47, 2.88, 0.3, 0.36, 9.02, 10.38);
  for (const lu of [2.5, 2.85]) for (const lv of [9.05, 10.35]) ucyl(M.brass, 0.015, 0.015, 0.3, 6, lu, 0.15, lv);
  us(2.45, 2.9, 0, 0.47, 9.0, 10.4);
  up(M.rug, 2.3, 5.4, 8.4, 11.0, 0.016);
  // Scrivania con sedia, lampada e specchio
  const du = U - 0.6;
  ub(M.wood, du, U, 0.72, 0.76, 8.1, 9.5);
  ub(M.woodDark, du + 0.05, U, 0.55, 0.72, 8.15, 8.6);
  ub(M.brass, du + 0.03, du + 0.05, 0.62, 0.64, 8.3, 8.45);
  for (const lv of [8.14, 9.46]) ucyl(M.woodDark, 0.02, 0.02, 0.72, 6, du + 0.05, 0.36, lv);
  lamp(U - 0.2, 9.3, 0.76, 0.8);
  ub(M.linen, du + 0.12, du + 0.38, 0.76, 0.768, 8.72, 9.06);
  ucyl(M.brass, 0.005, 0.005, 0.14, 6, du + 0.44, 0.772, 8.88, Math.PI / 2, 0, 0);
  ub(M.leather, du + 0.1, du + 0.4, 0.76, 0.775, 9.12, 9.32);
  ub(M.brass, U - 0.03, U, 1.2, 2.2, 8.35, 9.25);
  uvp(M.mirror, 0.84, 0.94, U - 0.032, 1.7, 8.8, RY.nu);
  us(du, U, 0, 0.76, 8.1, 9.5);
  chair(SH, 0, X(U - 0.95), Z(8.8), RY.pu, y0);
  // Poltrona, lampada da terra e pianta
  sofa(SH, 0, SM.sofa, SM.sofaL, X(U - 0.45), Y(0), Z(11.2), RY.nu, 0.95, 0.88);
  ucyl(M.brass, 0.14, 0.16, 0.03, 16, U - 0.3, 0.015, 11.85);
  ucyl(M.brass, 0.012, 0.012, 1.55, 6, U - 0.3, 0.8, 11.85);
  ucyl(M.glowSoft, 0.14, 0.2, 0.26, 16, U - 0.3, 1.66, 11.85);
  us(U - 0.45, U - 0.15, 0, 1.8, 11.7, 12.0);
  ucyl(M.pot, 0.22, 0.17, 0.45, 16, 0.42, 0.225, 11.75);
  uadd(M.leaf, new THREE.IcosahedronGeometry(0.38, 1), 0.42, 0.85, 11.75);
  uadd(M.leafDark, new THREE.IcosahedronGeometry(0.27, 1), 0.52, 1.15, 11.7);
  us(0.2, 0.64, 0, 0.9, 11.53, 11.97);
  ceilingLight(4.4, 9.9, 0.25);

  // Cassettiera della camera da letto, contro la parete del salotto: tre cassetti per le tue cose
  const chest = new ChestOfDrawers('hotel');
  chest.root.position.set(X(3.7), y0, Z(7.57));
  chest.root.rotation.y = RY.pv;
  g.add(chest.root);
  us(3.7 - CHEST.W / 2, 3.7 + CHEST.W / 2, 0, CHEST.H, 7.33, 7.33 + CHEST.D);

  // ---------- Fisica, collider della camera, interazioni ----------
  const wallMeshes = bw.build(g, false);
  for (const m of wallMeshes) { I.collidables.push(m); cams.push(m); }
  b.build(g, false);
  I.physics.addBody(body);
  I.bodies.push(body);
  const it = (u, v, label, action, data, radius) => {
    const o = { x: O.x + X(u), z: O.z + Z(v), y: O.y + y0, label, action, data, radius };
    I.interactables.push(o);
    its.push(o);
    return o;
  };
  // Valigia sul portavaligie dell'ingresso (sdraiata, cerniera verso il muro): visibile quando la lasci in camera
  const bagArt = new Suitcase(), bag = bagArt.root;
  bag.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  bag.userData.case = bagArt;
  bag.position.set(X(8.15), Y(0.49 + CASE.FOOT), Z(3.25));
  bag.rotation.y = Math.PI / 2;
  bag.visible = false;
  g.add(bag);
  const suite = {
    room: r, group: g, body, cams, its, mats, bag, chest, tvMat: SM.tv, tvOn: true,
    chestUnit: { art: chest, x: O.x + X(3.7), y: O.y + y0, z: O.z + Z(7.57), rotY: RY.pv },
    // Luci della suite (coordinate locali): salotto e camera da letto
    lights: [[X(4.0), y0 + Hc - 0.55, Z(5.6), 8], [X(4.4), y0 + Hc - 0.55, Z(9.9), 8]],
  };
  it(3.5, 9.7, `dormire (camera ${r.number})`, 'sleep', { lie: new THREE.Vector3(O.x + X(2.1), O.y + y0 + 0.76, O.z + Z(bvC)), facing: Math.PI / 2, w: 1.9 }, 1.5);
  it(5.4, 0.75, () => (K.svc ? K.svc.innerLabel(r) : null), 'hotel', { kind: 'inner', room: r.number }, 1.0);
  it(3.0, 5.4, () => (suite.tvOn ? 'spegnere la TV' : 'accendere la TV'), 'hotel', { kind: 'tv', room: r.number }, 1.2);
  it(7.45, 3.25, () => (K.svc ? K.svc.bagLabel(r) : null), 'hotel', { kind: 'bag', room: r.number }, 1.0).alt = () => (K.svc ? K.svc.bagAlt(r) : null);
  it(3.7, 8.35, () => (K.svc && K.svc.ownRoom(r) ? 'aprire i cassetti' : null), 'hotel', { kind: 'drawers', room: r.number }, 1.0);
  return suite;
}

/** Smonta la suite: corpo fisico, collider, interazioni, mesh e materiali propri (non quelli dell'hotel). */
export function removeSuite(I, suite) {
  if (!suite) return;
  I.physics.removeBody(suite.body);
  const kb = I.bodies.indexOf(suite.body);
  if (kb >= 0) I.bodies.splice(kb, 1);
  for (const m of suite.cams) { const k = I.collidables.indexOf(m); if (k >= 0) I.collidables.splice(k, 1); }
  for (const o of suite.its) { const k = I.interactables.indexOf(o); if (k >= 0) I.interactables.splice(k, 1); }
  for (const o of [suite.bag, suite.chest && suite.chest.root]) if (o) { suite.group.remove(o); disposeObject3D(o); }
  if (suite.group.parent) suite.group.parent.remove(suite.group);
  suite.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  for (const m of suite.mats) { if (m.map) m.map.dispose(); m.dispose(); }
}

/* =====================================================================
   Servizio dell'hotel: ascensori, porte delle camere con chiave, suite prenotata, luci e piani visibili
   ===================================================================== */
export class HotelService {
  constructor(game, interior) {
    this.game = game;
    this.I = interior;
    this.K = interior.hotel;
    this.O = interior.group.position;
    this.K.svc = this;
    this.riding = null;
    this.rideOff = { x: 0, z: 0 };
    this.suite = null;
    this.booked = null;
    this.lightKey = '';
    this.roomT = 0;
    this.knockT = 0;
    this.hum = 0;
    this.calls = new Set();
    this.disposed = false;
    this.camFn = (dt, camera) => this.rideCamera(camera);
    this.refreshRoom(false);
  }

  /** Piedi del giocatore in coordinate locali dell'interno. */
  local() {
    const f = this.game.player.feet;
    return { x: f.x - this.O.x, y: f.y - this.O.y, z: f.z - this.O.z };
  }

  doorOf(room) {
    return this.K.doors.find((d) => d.room === room) || null;
  }

  insideRoom(r, p = this.local()) {
    if (Math.abs(p.y - r.f * FH) > 1.5) return false;
    const v = r.s * p.z - CW;
    return p.x > r.xa && p.x < r.xb && v > -0.15 && v < ROOM_V;
  }

  /** Costruisce (o smonta) la suite quando cambia la prenotazione; mai con l'ospite dentro la camera. */
  refreshRoom(compile = true) {
    if (this.disposed) return;
    const rs = this.game.railway;
    const stay = rs && rs.hotelStay ? rs.hotelStay() : null;
    const room = stay ? hotelRoom(stay.room) : null;
    if (room === this.booked) return;
    if (this.suite && this.insideRoom(this.suite.room)) return;
    if (this.booked) {
      const d = this.doorOf(this.booked);
      if (d && (d.open > 0 || d.want > 0)) { d.want = 0; d.open = 0; poseDoor(this.K, d, this.O); }
    }
    if (this.suite) { removeSuite(this.I, this.suite); this.suite = null; }
    this.booked = room;
    if (room) {
      this.suite = buildSuite(this.I, this.K, room);
      this.syncBag();
      if (compile && this.game.renderer) this.game.renderer.compile(this.game.scene, this.game.camera);
    }
    this.lightKey = '';
  }

  /** Sei dentro la camera che hai prenotato (la suite costruita). */
  inOwnSuite() {
    const h = this.game.state.hotel;
    return !!(this.suite && h && h.room === this.suite.room.number && this.insideRoom(this.suite.room));
  }

  /** La camera r è quella che hai prenotato. */
  ownRoom(r) {
    const h = this.game.state.hotel;
    return !!(r && this.suite && this.suite.room === r && h && h.room === r.number);
  }

  /** Portavaligie della suite: [E] lascia la valigia o la apre lì dov'è (solo nella tua camera). */
  bagLabel(r) {
    const st = this.game.state;
    if (!this.ownRoom(r)) return null;
    if (st.hotel.bag) return 'aprire la valigia';
    return st.has('valigia') ? 'lasciare la valigia sul portavaligie' : null;
  }

  /** Portavaligie: [F] riprende la valigia. */
  bagAlt(r) {
    if (!this.ownRoom(r) || !this.game.state.hotel.bag) return null;
    return { label: 'riprendere la valigia dal portavaligie', act: () => this.game.toggleLuggage('hotel') };
  }

  /** Valigia sul portavaligie quando l'hai lasciata in camera (state.hotel.bag). */
  syncBag() {
    if (!this.suite || !this.suite.bag) return;
    const h = this.game.state.hotel;
    this.suite.bag.visible = !!(h && h.bag && h.room === this.suite.room.number);
  }

  /* ---------- Ascensori ---------- */
  inCab(c, p = this.local()) {
    if (c.state === 'moving') return false;
    return Math.abs(p.x - c.cx) < 1.2 && p.z > 2.0 && p.z < 4.7 && Math.abs(p.y - c.y) < 0.8;
  }

  inDoorway(c, p = this.local()) {
    return Math.abs(p.x - c.cx) < 0.75 && p.z > 1.1 && p.z < 2.4 && Math.abs(p.y - c.y) < 0.8;
  }

  interact(it) {
    if (this.disposed || this.riding) return;
    const d = it.data || {};
    if (d.kind === 'call') this.callLift(d.f);
    else if (d.kind === 'panel') {
      const c = this.K.cabs[d.c];
      if (c && this.inCab(c)) this.openPanel(c);
    } else if (d.kind === 'door' || d.kind === 'inner') {
      const r = hotelRoom(d.room);
      const door = r && this.doorOf(r);
      if (door) this.roomDoor(door, d.kind === 'inner');
    } else if (d.kind === 'bag') {
      if (this.bagLabel(hotelRoom(d.room))) this.game.useLuggage('hotel');
    } else if (d.kind === 'drawers') {
      this.game.openDrawers();
    } else if (d.kind === 'tv' && this.suite) {
      this.suite.tvOn = !this.suite.tvOn;
      this.suite.tvMat.color.setHex(this.suite.tvOn ? 0xffffff : 0x050505);
      audio.click();
    }
  }

  callLift(f) {
    audio.click();
    const here = this.K.cabs.find((c) => c.floor === f && c.state !== 'moving' && c.target == null);
    if (here) { this.holdOpen(here); return; }
    if (!this.calls.has(f)) {
      this.calls.add(f);
      const lamp = this.K.callLamps[f];
      if (lamp) lamp.emissiveIntensity = 1.6;
    }
    this.game.toast('Ascensore chiamato: arriva tra poco.');
  }

  clearCall(f) {
    this.calls.delete(f);
    const lamp = this.K.callLamps[f];
    if (lamp) lamp.emissiveIntensity = 0;
  }

  holdOpen(c) {
    if (c.state === 'moving') return;
    if (c.state === 'open') { c.timer = 0; return; }
    if (c.state !== 'opening') { c.state = 'opening'; audio.liftDoor(); }
  }

  /** Assegna le chiamate ai piani alla cabina libera più vicina (mai a quella in cui c'è il giocatore). */
  dispatch(p) {
    for (const f of this.calls) {
      if (this.K.cabs.some((c) => c.target === f)) continue;
      const at = this.K.cabs.find((c) => c.state !== 'moving' && c.target == null && c.floor === f && this.riding !== c);
      if (at) { this.clearCall(f); this.holdOpen(at); continue; }
      let best = null, bd = Infinity;
      for (const c of this.K.cabs) {
        if (c.target != null || this.riding === c || c.state === 'moving') continue;
        if (this.inCab(c, p) || this.inDoorway(c, p)) continue;
        const dd = Math.abs(c.floor - f);
        if (dd < bd) { bd = dd; best = c; }
      }
      if (best) {
        best.target = f;
        if (best.state === 'idle') best.state = 'moving';
        else { best.state = 'closing'; audio.liftDoor(); }
      }
    }
  }

  updateLifts(dt, p) {
    this.dispatch(p);
    for (const c of this.K.cabs) {
      const ds = dt / LIFT.doorT;
      switch (c.state) {
        case 'opening':
          c.door = Math.min(1, c.door + ds);
          if (c.door >= 1) { c.state = 'open'; c.timer = 0; }
          break;
        case 'open':
          c.timer += dt;
          if (this.inDoorway(c, p)) c.timer = 0;
          if (c.timer > 5) { c.state = 'closing'; audio.liftDoor(); }
          break;
        case 'closing':
          if (this.riding !== c && this.inDoorway(c, p)) { c.state = 'opening'; break; }
          c.door = Math.max(0, c.door - ds);
          if (c.door <= 0) {
            if (c.target != null && c.target !== c.floor) { c.state = 'moving'; c.v = 0; } else { c.state = 'idle'; c.target = null; }
          }
          break;
        case 'moving':
          this.moveCab(c, dt);
          break;
        default:
          if (c.target != null) {
            if (c.target === c.floor) { c.target = null; this.holdOpen(c); } else { c.state = 'moving'; c.v = 0; }
          }
      }
      this.poseCab(c);
    }
  }

  /** Corsa con accelerazione e frenata (profilo trapezoidale). */
  moveCab(c, dt) {
    const ty = c.target * FH;
    const dist = Math.abs(ty - c.y);
    const vStop = Math.sqrt(2 * LIFT.acc * dist);
    c.v = Math.max(0.15, Math.min(LIFT.vmax, c.v + LIFT.acc * dt, vStop));
    const step = c.v * dt;
    if (step >= dist) {
      c.y = ty;
      c.v = 0;
      c.floor = c.target;
      c.target = null;
      this.clearCall(c.floor);
      c.btnMats[c.floor].emissiveIntensity = 0;
      audio.liftDing();
      audio.liftDoor();
      c.state = 'opening';
    } else c.y += Math.sign(ty - c.y) * step;
  }

  poseCab(c) {
    const O = this.O;
    c.group.position.y = c.y;
    c.body.position.y = O.y + c.y;
    c.body.aabbNeedsUpdate = true;
    if (c.panelIt) c.panelIt.y = O.y + c.y;
    const e = ease(c.door);
    c.doorL.position.x = c.cx - 0.3 - e * 0.58;
    c.doorR.position.x = c.cx + 0.3 + e * 0.58;
    for (let f = 0; f < FLOORS; f++) {
      const L = this.K.landing[f][c.c];
      const open = c.state !== 'moving' && f === c.floor ? c.door : 0;
      if (L.ready && Math.abs(open - L.open) < 1e-4) continue;
      L.ready = true;
      L.open = open;
      const le = ease(open);
      L.l.position.x = c.cx - 0.3 - le * 0.58;
      L.r.position.x = c.cx + 0.3 + le * 0.58;
      L.body.collisionResponse = open < 0.6;
      L.cam.layers.set(open > 0.05 ? 5 : 0);
    }
    const fl = clamp(Math.round(c.y / FH), 0, FLOORS - 1);
    const dir = c.state === 'moving' && c.target != null ? (c.target * FH > c.y ? 1 : -1) : 0;
    const key = fl + ':' + dir;
    if (key !== c.shown) {
      c.shown = key;
      const tex = this.K.liftTex[fl][dir + 1];
      c.dispMat.map = tex;
      for (let f = 0; f < FLOORS; f++) this.K.landing[f][c.c].dm.map = tex;
    }
  }

  /** Pulsantiera in cabina: piani 0-3 (anche con i tasti numerici) e apertura porte. */
  openPanel(c) {
    const dl = this.game.dialogs;
    const btns = [3, 2, 1, 0].map((f) => {
      const here = c.floor === f;
      const lbl = f === 0 ? 'Hall · reception' : `Camere ${f}01-${f}06`;
      return `<button class="lift-btn${here ? ' here' : ''}" data-act="go" data-f="${f}"><b>${f}</b><span>${lbl}</span></button>`;
    }).join('');
    const go = (f) => { dl.close(); this.startRide(c, f); };
    dl.show({
      title: '🛗 Ascensore',
      subtitle: 'Scegli il piano (tasti 0-3)',
      body: `<div class="lift-panel"><div class="lift-screen">${floorName(c.floor)}</div><div class="lift-grid">${btns}</div>
        <button class="lift-btn open" data-act="open"><b>◀▶</b><span>Apri le porte</span></button></div>`,
      handlers: {
        go: (ds) => go(Number(ds.f)),
        open: () => { dl.close(); this.holdOpen(c); },
      },
      keyHandler: (e) => {
        if (e.key >= '0' && e.key <= '3') { e.preventDefault(); go(Number(e.key)); }
      },
    });
  }

  startRide(c, f) {
    const g = this.game;
    if (this.disposed || this.riding || !this.inCab(c)) return;
    audio.click();
    if (f === c.floor) { this.holdOpen(c); return; }
    c.target = f;
    c.btnMats[f].emissiveIntensity = 1.4;
    if (c.door > 0) { c.state = 'closing'; audio.liftDoor(); } else { c.state = 'moving'; c.v = 0; }
    this.riding = c;
    const p = this.local();
    this.rideOff.x = clamp(p.x, c.cx - 0.8, c.cx + 0.8);
    this.rideOff.z = clamp(p.z, 2.6, 4.1);
    const pl = g.player;
    pl.setPhysicsEnabled(false);
    pl.setPose('stand', new THREE.Vector3(this.O.x + this.rideOff.x, this.O.y + c.y + 0.012, this.O.z + this.rideOff.z), Math.PI);
    g.rig.firstPerson = false;
    g.cameraOverride = this.camFn;
  }

  rideCamera(camera) {
    const c = this.riding;
    if (!c) return;
    const O = this.O;
    camera.position.set(O.x + c.cx + 0.95, O.y + c.y + 2.3, O.z + 4.4);
    camera.lookAt(O.x + c.cx - 0.15, O.y + c.y + 1.15, O.z + 2.2);
  }

  /** Arrivo al piano: il giocatore torna libero davanti alle porte che si aprono. */
  release() {
    const c = this.riding;
    if (!c) return;
    this.riding = null;
    const g = this.game, pl = g.player;
    if (g.cameraOverride === this.camFn) g.cameraOverride = null;
    pl.setPose('auto');
    pl.setPhysicsEnabled(true);
    pl.setPosition(this.O.x + this.rideOff.x, this.O.y + c.y + 0.02, this.O.z + this.rideOff.z, Math.PI);
    g.rig.yaw = 0;
    g.toast(floorName(c.floor));
  }

  /* ---------- Porte delle camere ---------- */
  doorLabel(r) {
    const d = this.doorOf(r);
    if (!d) return null;
    if (d.want > 0) return `chiudere la porta della camera ${r.number}`;
    if (this.booked === r) return `aprire la camera ${r.number} (chiave)`;
    return `bussare alla camera ${r.number}`;
  }

  innerLabel(r) {
    const d = this.doorOf(r);
    return d && d.want > 0 ? 'chiudere la porta' : 'aprire la porta';
  }

  roomDoor(d, inside) {
    const g = this.game, st = g.state, r = d.room;
    if (d.want > 0) { d.want = 0; audio.door(); return; }
    if (!inside) {
      if (this.booked !== r) {
        const h = st.hotel;
        if (h && h.room === r.number && st.has('chiave_hotel')) { audio.error(); g.toast('Il soggiorno è finito: la chiave non apre più la camera. Riconsegnala alla reception.'); return; }
        this.knock();
        return;
      }
      if (!st.has('chiave_hotel')) { audio.error(); g.toast(`Ti serve la chiave della camera ${r.number}: chiedila alla reception.`); return; }
      if (st.equipped !== 'chiave_hotel') { audio.error(); g.toast('Impugna la chiave della camera dall\'inventario (TAB) per aprire la porta.'); return; }
      audio.keyTurn();
      g.toast(`🔑 Clic! La camera ${r.number} è aperta.`);
    } else audio.door();
    d.want = 1;
    d.t = 0;
  }

  /** Il giocatore è nello spazio spazzato dall'anta (non la si richiude addosso a lui). */
  inSweep(d, p) {
    if (Math.abs(p.y - d.y0) > 1.5) return false;
    const v = d.room.s * p.z;
    return p.x > d.hx - 0.5 && p.x < d.hx + 1.5 && v > 1.1 && v < 3.2;
  }

  updateDoors(dt, p) {
    for (const d of this.K.doors) {
      if (d.want > 0) {
        d.t += dt;
        const far = Math.abs(p.y - d.y0) > 1.5 || Math.hypot(p.x - (d.hx + 0.5), p.z - d.hz) > 3.2;
        if (far && d.t > 8) d.want = 0;
      }
      if (d.open === d.want) continue;
      if (d.want < d.open && this.inSweep(d, p)) continue;
      const step = dt / 0.9;
      d.open = d.want > d.open ? Math.min(d.want, d.open + step) : Math.max(d.want, d.open - step);
      if (d.open === 0) audio.door();
      poseDoor(this.K, d, this.O);
    }
  }

  knock() {
    if (this.knockT > 0) return;
    this.knockT = 2.5;
    audio.knock();
    const replies = ['Nessuno risponde.', '«Chi è? Non disturbare, grazie!»', '«Un attimo!»… Poi più nulla.', '«Il servizio in camera? No grazie, siamo a posto!»'];
    const msg = replies[Math.floor(Math.random() * replies.length)];
    setTimeout(() => { if (!this.disposed) this.game.toast(msg); }, 1100);
  }

  update(dt) {
    if (this.disposed) return;
    const K = this.K;
    const p = this.local();
    const pf = p.y / FH;
    for (let f = 0; f < FLOORS; f++) K.floorG[f].visible = pf > f - 0.6 && pf < f + 0.9;
    const fl = clamp(Math.floor(pf + 0.25), 0, FLOORS - 1);
    if (this.knockT > 0) this.knockT -= dt;
    this.roomT -= dt;
    if (this.roomT <= 0) { this.roomT = 1; this.refreshRoom(); }
    const key = fl + ':' + (this.suite ? this.suite.room.number : '');
    if (key !== this.lightKey) { this.lightKey = key; placeLights(K, fl, this.suite); }
    // Luce che segue il giocatore nel vano scala e luce della cabina più vicina
    K.lights[6].position.set(-13.1, clamp(p.y + 2.4, 2.4, TOP - 0.6), -6.0);
    let near = this.riding, nd = Infinity;
    if (!near) for (const c of K.cabs) { const dd = Math.abs(c.cx - p.x) + Math.abs(c.y - p.y) * 2; if (dd < nd) { nd = dd; near = c; } }
    if (near) K.lights[7].position.set(near.cx, near.y + 2.25, 3.3);
    if (dt > 0) {
      this.updateLifts(dt, p);
      if (this.riding) {
        const c = this.riding;
        const pl = this.game.player;
        if (pl.posePosition) pl.posePosition.y = this.O.y + c.y + 0.012;
        if ((c.state === 'opening' && c.door > 0.55) || c.state === 'open') this.release();
      }
      this.updateDoors(dt, p);
    }
    let hum = this.riding && this.riding.state === 'moving' ? 1 : 0;
    if (!hum) for (const c of K.cabs) if (c.state === 'moving' && Math.abs(c.cx - p.x) < 6 && Math.abs(c.y - p.y) < 8) hum = 0.25;
    if (dt === 0) hum = 0;
    if (hum !== this.hum) { this.hum = hum; audio.liftHum(hum); }
    if (fl === 0) K.lights[1].intensity = 12 + Math.sin(this.I.time * 9.7) * 1.2 + Math.sin(this.I.time * 23.1) * 0.6;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    audio.liftHum(0);
    const g = this.game;
    if (this.riding) {
      this.riding = null;
      g.player.setPose('auto');
      g.player.setPhysicsEnabled(true);
    }
    if (g.cameraOverride === this.camFn) g.cameraOverride = null;
    if (this.K) this.K.svc = null;
  }
}
