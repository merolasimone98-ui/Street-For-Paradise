// Cibi e bevande in mano (mano destra, holdMain): modelli procedurali PBR in proporzioni reali e il «rig» del pasto
// che l'animatore (characters.js) usa per portare il cibo alla bocca con la cinematica inversa del braccio.
// - Morsi: il cibo è tagliato da due piani a V (clippingPlanes con clipIntersection): la tacca del morso avanza
//   verso la mano e dal taglio si vedono le facce interne con il colore della mollica o del ripieno, illuminate come
//   la superficie del morso (shader con gl_FrontFacing). Liquidi: piano orizzontale nel mondo, così il livello resta
//   in bolla anche con il bicchiere inclinato. Contenitori a due mani: il contenuto cala e i bocconi spariscono.
// - Texture da canvas condivise (canvasTexture di pbrtex.js, mai liberate); materiali e geometrie propri di ogni
//   oggetto (liberati con disposeObject3D). Con «Dettagli dei materiali» spento (preset Basso) niente bumpMap.
// - Assi del cibo («spazio naturale»): +Y = sopra, +Z = verso la bocca (cibi presi con le dita) oppure
//   +Y = verso la bocca (bevande, piadine arrotolate, spiedini tenuti nel pugno). L'aggancio alla mano li ruota.
import * as THREE from 'three';
import { canvasTexture, pbrDetail, prng } from './pbrtex.js';

const TAU = Math.PI * 2;

/* ---------------------------------------------------------------------------------------------------------------
   Rumore deterministico (forme organiche: pane, fritti, carne)
   --------------------------------------------------------------------------------------------------------------- */
function hash3(x, y, z, s) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 2147483647) + Math.imul(s | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise3(x, y, z, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const L = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => hash3(xi + dx, yi + dy, zi + dz, s);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v), L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v), w) * 2 - 1;
}

/* ---------------------------------------------------------------------------------------------------------------
   Texture (canvas): mappe di dettaglio quasi bianche moltiplicate per il colore del materiale, mappe a colori
   (pizza, mela, panino al sesamo, carte e etichette senza scritte) e mappe d'altezza in scala di grigi
   --------------------------------------------------------------------------------------------------------------- */
function blobs(g, w, h, rnd, n, r0, r1, rgb, a0) {
  for (let i = 0; i < n; i++) {
    const x = rnd() * w, y = rnd() * h, r = r0 + rnd() * (r1 - r0), a = a0 * (0.4 + rnd() * 0.6);
    for (const ox of [-w, 0, w]) {
      for (const oy of [-h, 0, h]) {
        const cx = x + ox, cy = y + oy;
        if (cx + r < 0 || cx - r > w || cy + r < 0 || cy - r > h) continue;
        const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r);
        gr.addColorStop(0, `rgba(${rgb},${a})`);
        gr.addColorStop(1, `rgba(${rgb},0)`);
        g.fillStyle = gr;
        g.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
    }
  }
}
function dots(g, w, h, rnd, n, r0, r1, rgb, a, sx = 1, sy = 1) {
  for (let i = 0; i < n; i++) {
    const x = rnd() * w, y = rnd() * h, r = r0 + rnd() * (r1 - r0);
    g.fillStyle = `rgba(${rgb},${a * (0.5 + rnd() * 0.5)})`;
    g.beginPath();
    g.ellipse(x, y, r * sx, r * sy, rnd() * Math.PI, 0, TAU);
    g.fill();
  }
}
const fill = (g, w, h, c) => { g.fillStyle = c; g.fillRect(0, 0, w, h); };

const DETAIL = {
  crust(g, w, h, rnd) {
    fill(g, w, h, '#ffffff');
    blobs(g, w, h, rnd, 34, 10, 34, '120,62,22', 0.3);
    blobs(g, w, h, rnd, 26, 5, 14, '255,247,232', 0.45);
    dots(g, w, h, rnd, 420, 0.5, 1.4, '70,38,14', 0.45);
    dots(g, w, h, rnd, 160, 0.6, 1.6, '255,250,240', 0.6);
  },
  fried(g, w, h, rnd) {
    fill(g, w, h, '#ffffff');
    blobs(g, w, h, rnd, 30, 8, 22, '150,80,20', 0.28);
    dots(g, w, h, rnd, 900, 0.7, 2.2, '120,62,18', 0.5);
    dots(g, w, h, rnd, 360, 0.8, 2.4, '255,236,180', 0.65);
  },
  pastry(g, w, h, rnd) {
    fill(g, w, h, '#ffffff');
    for (let y = 0; y < h; y += 2) {
      g.fillStyle = `rgba(${rnd() < 0.5 ? '130,70,25' : '255,240,210'},${0.08 + rnd() * 0.22})`;
      g.fillRect(0, y, w, 1 + rnd() * 2);
    }
    blobs(g, w, h, rnd, 18, 8, 24, '140,72,22', 0.25);
    dots(g, w, h, rnd, 200, 0.5, 1.5, '120,60,18', 0.4);
  },
  meat(g, w, h, rnd) {
    fill(g, w, h, '#ffffff');
    for (let i = 0; i < 90; i++) {
      g.strokeStyle = `rgba(${rnd() < 0.6 ? '90,40,20' : '255,225,200'},${0.12 + rnd() * 0.2})`;
      g.lineWidth = 0.6 + rnd() * 1.6;
      const y = rnd() * h;
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(w * 0.3, y + (rnd() - 0.5) * 12, w * 0.7, y + (rnd() - 0.5) * 12, w, y);
      g.stroke();
    }
    blobs(g, w, h, rnd, 22, 4, 12, '35,18,8', 0.55);
  },
  grill(g, w, h, rnd) {
    DETAIL.meat(g, w, h, rnd);
    for (let i = 0; i < 4; i++) {
      const x = (i + 0.5) * (w / 4);
      const gr = g.createLinearGradient(x - 7, 0, x + 7, 0);
      gr.addColorStop(0, 'rgba(30,14,6,0)');
      gr.addColorStop(0.5, 'rgba(30,14,6,0.75)');
      gr.addColorStop(1, 'rgba(30,14,6,0)');
      g.fillStyle = gr;
      g.fillRect(x - 7, 0, 14, h);
    }
  },
  tortilla(g, w, h, rnd) {
    fill(g, w, h, '#ffffff');
    blobs(g, w, h, rnd, 50, 3, 10, '130,72,24', 0.55);
    dots(g, w, h, rnd, 140, 0.6, 2, '90,48,16', 0.5);
  },
  skin(g, w, h, rnd) {
    fill(g, w, h, '#ffffff');
    blobs(g, w, h, rnd, 40, 6, 20, '90,40,20', 0.18);
    for (let i = 0; i < 40; i++) {
      g.fillStyle = `rgba(255,235,215,${0.1 + rnd() * 0.15})`;
      g.fillRect(rnd() * w, rnd() * h, 6 + rnd() * 20, 1);
    }
  },
  cream(g, w, h, rnd) {
    fill(g, w, h, '#ffffff');
    blobs(g, w, h, rnd, 30, 6, 18, '200,190,170', 0.15);
  },
  sugar(g, w, h, rnd) {
    g.clearRect(0, 0, w, h);
    dots(g, w, h, rnd, 1500, 0.5, 1.4, '255,255,255', 1);
    blobs(g, w, h, rnd, 26, 6, 16, '255,255,255', 0.85);
  },
  leaf(g, w, h, rnd) {
    fill(g, w, h, '#ffffff');
    g.strokeStyle = 'rgba(235,255,215,0.55)';
    for (let i = 0; i < 14; i++) {
      g.lineWidth = 1 + rnd() * 1.5;
      const x = rnd() * w;
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x + (rnd() - 0.5) * 30, h); g.stroke();
    }
    blobs(g, w, h, rnd, 30, 6, 18, '40,80,20', 0.22);
  },
  rice(g, w, h, rnd) {
    fill(g, w, h, '#f4f1ea');
    dots(g, w, h, rnd, 700, 1.4, 2.2, '255,255,255', 0.9, 1.9, 0.75);
    dots(g, w, h, rnd, 300, 0.6, 1.2, '190,180,165', 0.5, 1.6, 0.7);
  },
};

/** Ripieni misti: tavolozze dei pezzetti (sezione di piadine, kebab, burrito, taco, gyros). */
const MIXES = {
  kebab: ['#7a4426', '#8f5530', '#5f8f2f', '#c9321e', '#f1ead6', '#e9e2d0'],
  burrito: ['#f3efe4', '#5a3322', '#7a4426', '#c9321e', '#f0c64a', '#5f8f2f'],
  gyros: ['#8a5230', '#e8c060', '#c9321e', '#f4f1e6', '#7a4426'],
  falafel: ['#6f5a2a', '#5f8f2f', '#c9321e', '#efe6cf', '#a08a3a'],
  piadina: ['#e39d98', '#f5f1e4', '#4f7f2a', '#e7a3a0'],
  taco: ['#7a3e22', '#f2efe6', '#3f7a2a', '#c9321e', '#8d4a28'],
  mince: ['#6b3b22', '#7d4a2c', '#5a2f1a', '#8a5a3a'],
  nutella: ['#4a2614', '#55301b', '#3d1e10'],
  cream: ['#f6ead0', '#f1e0b8', '#fbf4e2'],
  rice: ['#e8c25a', '#d9a43c', '#7a3a1e', '#f0d27a'],
  granola: ['#b5874e', '#d4a868', '#8a5a2e', '#e8c890', '#5a3a1e'],
  redbean: ['#5a1e1a', '#6a2a22', '#4a1612'],
};
function MIXES_DRAW() {
  const out = {};
  for (const [k, pal] of Object.entries(MIXES)) {
    out['mix_' + k] = (g, w, h, rnd) => {
      fill(g, w, h, pal[0]);
      for (let i = 0; i < 260; i++) {
        g.fillStyle = pal[(rnd() * pal.length) | 0];
        const x = rnd() * w, y = rnd() * h, r = 3 + rnd() * 9;
        g.beginPath();
        g.ellipse(x, y, r, r * (0.4 + rnd() * 0.6), rnd() * Math.PI, 0, TAU);
        g.fill();
      }
      blobs(g, w, h, rnd, 30, 6, 16, '0,0,0', 0.18);
    };
  }
  return out;
}

const COLOR = {
  bunSeed(g, w, h, rnd) {
    fill(g, w, h, '#c98a3e');
    blobs(g, w, h, rnd, 30, 10, 30, '150,88,30', 0.45);
    blobs(g, w, h, rnd, 20, 8, 22, '230,170,90', 0.35);
    dots(g, w, h, rnd, 150, 1.6, 2.4, '246,230,190', 1, 1.8, 0.8);
    dots(g, w, h, rnd, 60, 1.6, 2.2, '200,160,100', 0.9, 1.8, 0.8);
  },
  margherita(g, w, h, rnd) {
    fill(g, w, h, '#b5301c');
    blobs(g, w, h, rnd, 40, 6, 20, '140,28,14', 0.5);
    blobs(g, w, h, rnd, 26, 4, 12, '214,92,36', 0.45);
    blobs(g, w, h, rnd, 16, 14, 28, '246,236,212', 1);
    blobs(g, w, h, rnd, 16, 8, 16, '250,242,222', 1);
    blobs(g, w, h, rnd, 24, 2, 6, '196,128,48', 0.65);
    dots(g, w, h, rnd, 6, 5, 7, '40,104,32', 0.95, 1.6, 0.85);
    dots(g, w, h, rnd, 60, 0.8, 1.6, '120,150,60', 0.6);
  },
  bianca(g, w, h, rnd) {
    fill(g, w, h, '#d8a456');
    blobs(g, w, h, rnd, 30, 10, 26, '236,196,120', 0.5);
    for (let i = 0; i < 26; i++) {
      const x = rnd() * w, y = rnd() * h, r = 4 + rnd() * 5;
      const gr = g.createRadialGradient(x, y, r * 0.2, x, y, r);
      gr.addColorStop(0, 'rgba(150,90,30,0.6)'); gr.addColorStop(0.8, 'rgba(250,215,140,0.6)'); gr.addColorStop(1, 'rgba(250,215,140,0)');
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    g.strokeStyle = 'rgba(48,80,32,0.9)';
    g.lineWidth = 1.2;
    for (let i = 0; i < 40; i++) {
      const x = rnd() * w, y = rnd() * h, a = rnd() * Math.PI;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 6, y + Math.sin(a) * 6); g.stroke();
    }
  },
  langos(g, w, h, rnd) {
    fill(g, w, h, '#f2ecdc');
    blobs(g, w, h, rnd, 20, 8, 20, '255,255,250', 0.8);
    g.lineWidth = 1.4;
    for (let i = 0; i < 160; i++) {
      g.strokeStyle = `rgba(${rnd() < 0.5 ? '240,200,90' : '226,178,70'},0.95)`;
      const x = rnd() * w, y = rnd() * h, a = rnd() * Math.PI;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 3, y + 2, x + Math.cos(a) * 8, y + Math.sin(a) * 8); g.stroke();
    }
  },
  apple(g, w, h, rnd) {
    fill(g, w, h, '#b8141e');
    for (let i = 0; i < 70; i++) {
      g.fillStyle = `rgba(${rnd() < 0.5 ? '236,180,60' : '150,10,20'},${0.15 + rnd() * 0.25})`;
      g.fillRect(rnd() * w, 0, 1 + rnd() * 4, h);
    }
    blobs(g, w, h, rnd, 12, 14, 30, '226,140,40', 0.35);
    dots(g, w, h, rnd, 220, 0.5, 1.2, '246,214,150', 0.8);
  },
  corn(g, w, h, rnd) {
    fill(g, w, h, '#c89a1a');
    const nx = 16, ny = 32;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const x = (i + 0.5 + (j % 2) * 0.5) * (w / nx), y = (j + 0.5) * (h / ny);
        const gr = g.createRadialGradient(x - 1, y - 1, 0, x, y, w / nx * 0.55);
        gr.addColorStop(0, '#fff2a8'); gr.addColorStop(0.6, '#f2c632'); gr.addColorStop(1, '#b98612');
        g.fillStyle = gr;
        g.beginPath(); g.ellipse(x, y, w / nx * 0.46, h / ny * 0.44, 0, 0, TAU); g.fill();
      }
    }
  },
  // Ripieni misti (sezione di piadine, kebab, burrito, taco): pezzetti dei colori della ricetta
  ...MIXES_DRAW(),
  kraft(g, w, h, rnd) {
    fill(g, w, h, '#b98d5e');
    for (let i = 0; i < 260; i++) {
      g.strokeStyle = `rgba(${rnd() < 0.5 ? '120,84,50' : '214,180,140'},${0.15 + rnd() * 0.2})`;
      g.lineWidth = 0.6;
      const x = rnd() * w, y = rnd() * h, a = rnd() * Math.PI;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 8, y + Math.sin(a) * 8); g.stroke();
    }
    blobs(g, w, h, rnd, 6, 10, 20, '150,100,50', 0.25);
  },
};

const HEIGHT = {
  hcrust(g, w, h, rnd) {
    fill(g, w, h, '#808080');
    blobs(g, w, h, rnd, 50, 6, 20, '255,255,255', 0.35);
    blobs(g, w, h, rnd, 40, 4, 14, '0,0,0', 0.3);
    dots(g, w, h, rnd, 300, 0.5, 1.3, '30,30,30', 0.6);
  },
  hfried(g, w, h, rnd) {
    fill(g, w, h, '#707070');
    for (let i = 0; i < 700; i++) {
      const x = rnd() * w, y = rnd() * h, r = 0.8 + rnd() * 2.4;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  },
  hpastry(g, w, h, rnd) {
    for (let y = 0; y < h; y++) {
      const v = 128 + Math.sin(y * 0.9 + Math.sin(y * 0.13) * 3) * 70 + (rnd() - 0.5) * 30;
      g.fillStyle = `rgb(${v | 0},${v | 0},${v | 0})`;
      g.fillRect(0, y, w, 1);
    }
  },
  hfoil(g, w, h, rnd) {
    fill(g, w, h, '#808080');
    for (let i = 0; i < 70; i++) {
      const x = rnd() * w, y = rnd() * h, a = rnd() * Math.PI, l = 20 + rnd() * 60;
      g.strokeStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '0,0,0'},${0.3 + rnd() * 0.4})`;
      g.lineWidth = 1 + rnd() * 2;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    blobs(g, w, h, rnd, 30, 8, 26, '255,255,255', 0.25);
  },
  hwaffle(g, w, h) {
    fill(g, w, h, '#ffffff');
    const n = 6, c = w / n;
    g.fillStyle = '#202020';
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) g.fillRect(i * c + c * 0.16, j * c + c * 0.16, c * 0.68, c * 0.68);
  },
  hridge(g, w, h) {
    for (let x = 0; x < w; x++) {
      const v = 128 + Math.cos((x / w) * TAU * 8) * 120;
      g.fillStyle = `rgb(${v | 0},${v | 0},${v | 0})`;
      g.fillRect(x, 0, 1, h);
    }
  },
  hcorn(g, w, h) {
    fill(g, w, h, '#000000');
    const nx = 16, ny = 32;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const x = (i + 0.5 + (j % 2) * 0.5) * (w / nx), y = (j + 0.5) * (h / ny);
        const gr = g.createRadialGradient(x, y, 0, x, y, w / nx * 0.5);
        gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#202020');
        g.fillStyle = gr;
        g.beginPath(); g.ellipse(x, y, w / nx * 0.46, h / ny * 0.44, 0, 0, TAU); g.fill();
      }
    }
  },
  hwrap(g, w, h, rnd) {
    fill(g, w, h, '#808080');
    for (let i = 0; i < 40; i++) {
      const y = rnd() * h;
      g.strokeStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '0,0,0'},${0.2 + rnd() * 0.3})`;
      g.lineWidth = 1 + rnd() * 3;
      g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + 8, w * 0.6, y - 8, w, y + (rnd() - 0.5) * 6); g.stroke();
    }
  },
};

function detailMap(kind) { return canvasTexture(`hf:d:${kind}`, 128, DETAIL[kind], { srgb: true }); }
function colorMap(kind) { return canvasTexture(`hf:c:${kind}`, kind === 'corn' ? 128 : 256, COLOR[kind], { srgb: true }); }
function heightTex(kind) { return canvasTexture(`hf:h:${kind}`, 128, HEIGHT[kind]); }

/** Carta da cibo: quadretti o righe nel colore dato, oppure bianca (nessuna scritta né marchio). */
function paperMap(pattern, hex) {
  return canvasTexture(`hf:p:${pattern}:${hex}`, 128, (g, w, h, rnd) => {
    fill(g, w, h, '#f6f1e6');
    g.fillStyle = `#${hex}`;
    if (pattern === 'check') {
      const n = 8, c = w / n;
      g.globalAlpha = 0.85;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if ((i + j) % 2 === 0) g.fillRect(i * c, j * c, c, c);
      g.globalAlpha = 1;
    } else if (pattern === 'stripe') {
      for (let i = 0; i < 8; i += 2) g.fillRect((i * w) / 8, 0, w / 8, h);
    } else if (pattern === 'band') {
      g.fillRect(0, h * 0.62, w, h * 0.16);
    }
    for (let i = 0; i < 200; i++) {
      g.fillStyle = `rgba(150,130,100,${0.05 + rnd() * 0.08})`;
      g.fillRect(rnd() * w, rnd() * h, 1, 1);
    }
  }, { srgb: true });
}

/** Etichetta di bottiglia o lattina: fascia colorata con onda e disco (senza testo). */
function labelMap(hex, hex2) {
  return canvasTexture(`hf:l:${hex}:${hex2}`, 128, (g, w, h) => {
    fill(g, w, h, `#${hex}`);
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, 'rgba(255,255,255,0.18)'); gr.addColorStop(0.5, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.2)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = `#${hex2}`;
    g.beginPath();
    g.moveTo(0, h * 0.62);
    for (let x = 0; x <= w; x += 4) g.lineTo(x, h * 0.62 + Math.sin((x / w) * TAU * 2) * h * 0.06);
    g.lineTo(w, h); g.lineTo(0, h); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath(); g.arc(w * 0.25, h * 0.34, h * 0.14, 0, TAU); g.fill();
    g.beginPath(); g.arc(w * 0.75, h * 0.34, h * 0.14, 0, TAU); g.fill();
    g.fillStyle = `#${hex2}`;
    g.beginPath(); g.arc(w * 0.25, h * 0.34, h * 0.08, 0, TAU); g.fill();
    g.beginPath(); g.arc(w * 0.75, h * 0.34, h * 0.08, 0, TAU); g.fill();
  }, { srgb: true });
}

/* ---------------------------------------------------------------------------------------------------------------
   Materiali
   --------------------------------------------------------------------------------------------------------------- */
/**
 * Materiale del cibo (MeshPhysical: lucido dell'olio e delle glasse con clearcoat, pane e dolci con un velo di sheen).
 * detail = mappa di dettaglio moltiplicata per il colore; height = rilievo (solo con «Dettagli dei materiali»).
 */
function fm(color, { detail = null, map = null, height = null, bump = 1, rough = 0.7, cc = 0, ccr = 0.35, sheen = 0, metal = 0,
  opacity = 1, side = THREE.FrontSide, alphaMap = null, vc = false } = {}) {
  const o = { color: new THREE.Color(color), roughness: rough, metalness: metal, side };
  if (vc) o.vertexColors = true;
  if (map) o.map = map;
  else if (detail) o.map = detailMap(detail);
  if (height && pbrDetail().bump) { o.bumpMap = heightTex(height); o.bumpScale = bump; }
  if (cc) { o.clearcoat = cc; o.clearcoatRoughness = ccr; }
  if (sheen) { o.sheen = sheen; o.sheenRoughness = 0.6; o.sheenColor = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.4); }
  if (opacity < 1) { o.transparent = true; o.opacity = opacity; o.depthWrite = false; }
  if (alphaMap) { o.alphaMap = alphaMap; o.transparent = true; o.depthWrite = false; }
  return new THREE.MeshPhysicalMaterial(o);
}

const MAT = {
  bread: (c = 0xc68a46, sheen = 0.35) => fm(c, { detail: 'crust', height: 'hcrust', bump: 1.2, rough: 0.78, sheen }),
  seeded: () => fm(0xffffff, { map: colorMap('bunSeed'), height: 'hcrust', bump: 0.8, rough: 0.6, cc: 0.25, ccr: 0.5 }),
  fried: (c = 0xc98a3a) => fm(c, { detail: 'fried', height: 'hfried', bump: 1.6, rough: 0.55, cc: 0.3, ccr: 0.45 }),
  pastry: (c = 0xd59a48, cc = 0.45) => fm(c, { detail: 'pastry', height: 'hpastry', bump: 0.8, rough: 0.5, cc, ccr: 0.3 }),
  meat: (c = 0x7a3a1e, grill = false) => fm(c, { detail: grill ? 'grill' : 'meat', height: 'hcrust', bump: 0.8, rough: 0.5, cc: 0.35, ccr: 0.35 }),
  sausage: (c = 0xa4502c) => fm(c, { detail: 'skin', height: 'hcrust', bump: 0.3, rough: 0.38, cc: 0.6, ccr: 0.25 }),
  tortilla: (c = 0xe9d3a0) => fm(c, { detail: 'tortilla', height: 'hcrust', bump: 0.5, rough: 0.8, sheen: 0.2 }),
  cheese: (c = 0xf2c84b) => fm(c, { detail: 'cream', rough: 0.42, cc: 0.4, ccr: 0.3 }),
  cream: (c = 0xfaf4e6) => fm(c, { detail: 'cream', rough: 0.5, sheen: 0.4 }),
  sauce: (c) => fm(c, { rough: 0.22, cc: 0.7, ccr: 0.15 }),
  glaze: (c) => fm(c, { rough: 0.25, cc: 0.9, ccr: 0.1 }),
  leaf: (c = 0x4f8a2a) => fm(c, { detail: 'leaf', rough: 0.45, cc: 0.35, ccr: 0.3, side: THREE.DoubleSide }),
  veg: (c) => fm(c, { rough: 0.4, cc: 0.4, ccr: 0.25 }),
  rice: () => fm(0xffffff, { detail: 'rice', rough: 0.55, sheen: 0.3 }),
  paper: (pattern = 'plain', hex = 'c53030') => fm(0xffffff, { map: paperMap(pattern, hex), height: 'hwrap', bump: 0.4, rough: 0.9, side: THREE.DoubleSide }),
  kraft: () => fm(0xffffff, { map: colorMap('kraft'), height: 'hwrap', bump: 0.5, rough: 0.92, side: THREE.DoubleSide }),
  foil: () => fm(0xd6dade, { height: 'hfoil', bump: 2.2, rough: 0.28, metal: 1, side: THREE.DoubleSide }),
  wood: (c = 0xd9b98a) => fm(c, { detail: 'skin', rough: 0.7 }),
  steel: () => fm(0xd2d6da, { rough: 0.22, metal: 1 }),
  plastic: (c, rough = 0.38) => fm(c, { rough, cc: 0.2, ccr: 0.4 }),
  glass: (c = 0xeef6fb, opacity = 0.28) => fm(c, { rough: 0.04, cc: 1, ccr: 0.03, opacity, side: THREE.DoubleSide }),
  liquid: (c, opacity = 0.86) => fm(c, { rough: 0.08, cc: 0.6, ccr: 0.05, opacity }),
  sugar: () => fm(0xffffff, { map: detailMap('sugar'), rough: 0.9, alphaMap: detailMap('sugar') }),
};

/* ---------------------------------------------------------------------------------------------------------------
   Taglio del morso e livello dei liquidi (clippingPlanes: serve renderer.localClippingEnabled, acceso in main.js)
   --------------------------------------------------------------------------------------------------------------- */
const NPL = 4; // piani per oggetto: numero fisso (cambiarlo ricompilerebbe gli shader)
const DOWN = new THREE.Vector3(0, -1, 0);
const OFF_N = new THREE.Vector3(0, 0, -1);
const _v = new THREE.Vector3(), _a = new THREE.Vector3();

/**
 * Facce interne viste attraverso il taglio. Il frammento arriva dalla parete in fondo, ma si disegna come se fosse sul
 * piano di taglio: lo shader trova il punto in cui il raggio della camera esce dalla parte tolta e da lì prende normale
 * e trama della sezione (coordinate del frame del cibo, 5 cm per ripetizione): niente mappe stirate e la luce è quella
 * di una superficie vera. La profondità resta quella della parete in fondo: davanti alla crosta intera vince la crosta.
 */
function cutCompile(shader) {
  shader.uniforms.uInside = { value: this.userData.cutInside };
  shader.uniforms.uInsideMap = { value: this.userData.cutInsideMap || 0 };
  shader.uniforms.uToFood = this.userData.cutToFood;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform vec3 uInside;\nuniform float uInsideMap;\nuniform mat4 uToFood;')
    .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
vec3 cutN = vec3(0.0);
vec2 cutUv = vec2(0.0);
vec3 cutU = vec3(0.0), cutV = vec3(0.0);
bool cutOn = false;
#if NUM_CLIPPING_PLANES > 0
if (!gl_FrontFacing) {
  vec3 cutP = -vClipPosition;
  #if UNION_CLIPPING_PLANES > 0
  float cutT = 0.0;
  for (int i = 0; i < UNION_CLIPPING_PLANES; i++) {
    float dn = dot(cutP, clippingPlanes[i].xyz), t = -clippingPlanes[i].w / dn;
    if (dn > 1e-7 && t > cutT) { cutT = t; cutN = -clippingPlanes[i].xyz; }
  }
  cutOn = cutT > 0.0 && cutT < 1.0;
  #else
  float cutT = 1.0;
  for (int i = 0; i < NUM_CLIPPING_PLANES; i++) {
    float dn = dot(cutP, clippingPlanes[i].xyz), t = -clippingPlanes[i].w / dn;
    if (dn > 1e-7 && t < cutT) { cutT = t; cutN = -clippingPlanes[i].xyz; }
  }
  cutOn = cutT > 0.0 && cutT < 1.0;
  #endif
  if (cutOn) {
    cutP *= cutT;
    vec3 q = (uToFood * vec4(cutP, 1.0)).xyz, nf = abs(mat3(uToFood) * cutN);
    vec3 ax = vec3(uToFood[0].x, uToFood[1].x, uToFood[2].x), ay = vec3(uToFood[0].y, uToFood[1].y, uToFood[2].y), az = vec3(uToFood[0].z, uToFood[1].z, uToFood[2].z);
    if (nf.y > max(nf.x, nf.z)) { cutUv = q.xz; cutU = ax; cutV = az; }
    else if (nf.z > nf.x) { cutUv = q.xy; cutU = ax; cutV = ay; }
    else { cutUv = q.zy; cutU = az; cutV = ay; }
    cutUv *= uInsideMap > 1.0 ? uInsideMap : 20.0;
  }
}
#endif`)
    .replace('#include <color_fragment>', `#include <color_fragment>
if (!gl_FrontFacing) {
  diffuseColor.rgb = uInside;
  #ifdef USE_MAP
  vec3 cutTex = texture2D(map, cutOn ? cutUv : vMapUv * 1.9).rgb;
  diffuseColor.rgb *= mix(vec3(0.8 + 0.2 * cutTex.g), cutTex, min(uInsideMap, 1.0));
  #endif
}`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (cutOn) {
  normal = normalize(cutN);
  #ifdef USE_MAP
  float cutH = texture2D(map, cutUv).g;
  normal = normalize(normal - (normalize(cutU) * (texture2D(map, cutUv + vec2(0.012, 0.0)).g - cutH) + normalize(cutV) * (texture2D(map, cutUv + vec2(0.0, 0.012)).g - cutH)) * 0.9);
  #endif
}`)
    .replace('#include <clearcoat_normal_fragment_begin>', `#include <clearcoat_normal_fragment_begin>
#ifdef USE_CLEARCOAT
if (cutOn) clearcoatNormal = normal;
#endif`)
    // La faccia del morso non riceve l'ombra della parete in fondo, da cui arriva il suo frammento
    .replace('#include <lights_fragment_begin>', 'bool cutShadow = receiveShadow && gl_FrontFacing;\n' + THREE.ShaderChunk.lights_fragment_begin.replace(/\breceiveShadow\b/g, 'cutShadow'));
}
function cutKey() { return 'sfp-handfood-cut'; }

/** Parte riempita di un disco tagliato da una corda (d = posizione della corda tra −1 e 1). */
function segFrac(d) {
  if (d <= -1) return 0;
  if (d >= 1) return 1;
  return (d * Math.sqrt(1 - d * d) + Math.asin(d) + Math.PI / 2) / Math.PI;
}

/**
 * Piani di taglio di un oggetto, nello spazio del suo frame (gruppo del cibo o del contenitore).
 * - notch(): tacca del morso ad arco (4 tangenti, si toglie solo ciò che sta oltre tutti i piani);
 * - shave(): con union = true ogni piano toglie il suo semispazio (la mela mangiata tutt'intorno);
 * - setLevel(): liquido. Il livello è orizzontale nel mondo e conserva il volume anche col bicchiere inclinato.
 */
export class Cutter {
  constructor(frame, union = false) {
    this.frame = frame;
    this.union = union;
    this.local = Array.from({ length: NPL }, () => new THREE.Plane(OFF_N.clone(), 50));
    this.planes = Array.from({ length: NPL }, () => new THREE.Plane(OFF_N.clone(), 50));
    this.level = null; // { f, y0, y1, r0, r1 }: cavità del liquido nello spazio del frame
    this.follow = null; // schiuma o ghiaccio: segue il livello di un altro Cutter più offset (m)
    this.offset = 0;
    this.band = false; // schiuma: con follow resta solo la fascia tra il livello seguito e il livello + offset (union)
    this.yL = -1e9;
    this.toFood = { value: new THREE.Matrix4() }; // spazio della camera → spazio del frame (trama della sezione)
  }

  off() {
    this.level = null;
    for (const p of this.local) { p.normal.copy(OFF_N); p.constant = 50; }
  }

  /** Tacca ad arco con l'apice in z = apexZ (asse del morso +Z, laterale X), raggio R. */
  notch(apexZ, R = 0.03, cx = 0) {
    this.level = null;
    const xs = [-0.8, -0.32, 0.32, 0.8];
    for (let i = 0; i < NPL; i++) {
      const x0 = xs[i] * R, q = Math.sqrt(R * R - x0 * x0), s = x0 / q, n = Math.sqrt(1 + s * s);
      const g0 = apexZ + R - q;
      this.local[i].normal.set(s / n, 0, -1 / n);
      this.local[i].constant = (g0 - s * (x0 + cx)) / n;
    }
  }

  /** Taglio dritto: si toglie tutto ciò che sta oltre z (spiedini: ogni morso si porta via i pezzi interi). */
  straight(z) {
    this.level = null;
    for (const p of this.local) { p.normal.copy(OFF_N); p.constant = z; }
  }

  /** Riempimento solido (riso, crema, gelato): resta ciò che sta sotto la quota y del frame, superficie piatta. */
  flatY(y) {
    this.level = null;
    for (const p of this.local) { p.normal.copy(DOWN); p.constant = y; }
  }

  /** Piano i (modalità union): toglie tutto ciò che sta oltre depth nella direzione dir. */
  shave(i, dir, depth) {
    this.local[i].normal.copy(dir).negate();
    this.local[i].constant = depth;
  }

  /** Liquido: frazione f della cavità tra y0 e y1 (raggi r0 sul fondo e r1 in alto). */
  setLevel(f, y0, y1, r0, r1) {
    this.level = { f: THREE.MathUtils.clamp(f, 0, 1), y0, y1, r0, r1 };
  }

  /** Quota del livello nel mondo per il riempimento f (volume conservato anche inclinando il bicchiere). */
  levelY() {
    const L = this.level, m = this.frame.matrixWorld, e = m.elements;
    _a.set(e[4], e[5], e[6]);
    const sc = _a.length() || 1;
    _a.divideScalar(sc);
    const c = THREE.MathUtils.clamp(_a.y, -1, 1), s = Math.sqrt(Math.max(0, 1 - c * c));
    _v.set(0, L.y0, 0).applyMatrix4(m);
    const by = _v.y, H = (L.y1 - L.y0) * sc, r0 = L.r0 * sc, r1 = L.r1 * sc;
    if (L.f <= 0.002) return -1e9;
    if (L.f >= 0.998 && c > 0.999) return by + H + 0.01;
    const dr = r1 - r0;
    const vol = (h) => r0 * r0 * h + (r0 * dr * h * h) / H + (dr * dr * h * h * h) / (3 * H * H);
    const target = L.f * vol(H);
    let lo = 0, hi = H;
    for (let i = 0; i < 22; i++) { const mid = (lo + hi) / 2; if (vol(mid) < target) lo = mid; else hi = mid; }
    const h = (lo + hi) / 2, rh = r0 + (dr * h) / H;
    // Il piano resta tra le pareti: il volume sopra l'asse compensa quello sotto
    if (c > 0.02 && rh * s <= Math.min(h, H - h) * c) return by + h * c;
    // Altrimenti fette lungo l'asse e ricerca della quota (il liquido scorre verso il bordo o lascia scoperto il fondo)
    const N = 16;
    const zs = [], rs = [];
    let wsum = 0;
    for (let i = 0; i < N; i++) { const z = ((i + 0.5) / N) * H; const r = r0 + (dr * z) / H; zs.push(z); rs.push(r); wsum += r * r; }
    const frac = (y) => {
      let acc = 0;
      for (let i = 0; i < N; i++) {
        const hz = by + zs[i] * c, spread = rs[i] * s;
        acc += rs[i] * rs[i] * (spread > 1e-5 ? segFrac((y - hz) / spread) : y >= hz ? 1 : 0);
      }
      return acc / wsum;
    };
    const ya = by + Math.min(0, H * c) - r1 * s - 0.01, yb = by + Math.max(0, H * c) + r1 * s + 0.01;
    lo = ya; hi = yb;
    for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; if (frac(mid) < L.f) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }

  /** Piani nel mondo, aggiornati prima di disegnare (anche per le ombre del fotogramma dopo). */
  update() {
    const f = this.frame;
    if (this.follow || this.level) {
      if (this.follow) {
        this.follow.update();
        const sc = _a.setFromMatrixColumn(f.matrixWorld, 1).length() || 1;
        this.yL = this.follow.yL + this.offset * sc;
      } else this.yL = this.levelY();
      for (const p of this.planes) { p.normal.copy(DOWN); p.constant = this.yL; }
      if (this.band && this.follow) for (let i = 1; i < NPL; i++) { this.planes[i].normal.set(0, 1, 0); this.planes[i].constant = -this.follow.yL; }
      return;
    }
    for (let i = 0; i < NPL; i++) this.planes[i].copy(this.local[i]).applyMatrix4(f.matrixWorld);
  }

  /** Rende il materiale tagliabile: inside = colore dell'interno (insideMap 1 = la sezione mostra i colori della mappa,
   *  per i ripieni misti di piadine, kebab e burrito); 'thin' = superfici sottili (foglie), solo il taglio. */
  apply(material, inside, insideMap = 0) {
    material.side = THREE.DoubleSide;
    material.clippingPlanes = this.planes;
    material.clipIntersection = !this.union;
    material.clipShadows = true;
    if (inside === 'thin') return material; // foglie e carta: solo il taglio, il retro resta il retro
    material.userData.cutInsideMap = insideMap;
    material.userData.cutInside = new THREE.Color(inside);
    material.userData.cutToFood = this.toFood;
    material.onBeforeCompile = cutCompile;
    material.customProgramCacheKey = cutKey;
    return material;
  }

  /** La mesh aggiorna i piani prima di essere disegnata. */
  hook(mesh) {
    mesh.onBeforeRender = (renderer, scene, camera) => {
      this.update();
      this.toFood.value.copy(this.frame.matrixWorld).invert().multiply(camera.matrixWorld);
    };
    return mesh;
  }
}

/* ---------------------------------------------------------------------------------------------------------------
   Geometrie
   --------------------------------------------------------------------------------------------------------------- */
function uvScale(geo, su, sv = su) {
  const uv = geo.attributes.uv;
  if (!uv) return geo;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return geo;
}

/** Normali lisce anche sulle cuciture (vertici doppi con la stessa posizione): nessuna riga dove la sfera si chiude. */
function smooth(geo) {
  geo.computeVertexNormals();
  const p = geo.attributes.position, n = geo.attributes.normal, same = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) * 2e4)}_${Math.round(p.getY(i) * 2e4)}_${Math.round(p.getZ(i) * 2e4)}`;
    const a = same.get(k);
    if (a) a.push(i); else same.set(k, [i]);
  }
  for (const a of same.values()) {
    if (a.length < 2) continue;
    let x = 0, y = 0, z = 0;
    for (const i of a) { x += n.getX(i); y += n.getY(i); z += n.getZ(i); }
    const l = Math.hypot(x, y, z) || 1;
    for (const i of a) n.setXYZ(i, x / l, y / l, z / l);
  }
  n.needsUpdate = true;
  return geo;
}

/** Bozze con rumore lungo la direzione radiale (dal centro dell'ingombro): forme mai perfette e senza crepe nelle
 *  cuciture, perché lo spostamento dipende solo dalla posizione. w(x, y, z) = peso 0-1. */
function lumpy(geo, amp, freq, seed = 1, w = null) {
  geo.computeBoundingBox();
  const bb = geo.boundingBox, c = bb.getCenter(new THREE.Vector3()), h = bb.getSize(new THREE.Vector3()).multiplyScalar(0.5).addScalar(1e-4);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = w ? w(x, y, z) : 1;
    if (k <= 0) continue;
    const d = (noise3(x * freq, y * freq, z * freq, seed) * amp + noise3(x * freq * 2.7, y * freq * 2.7, z * freq * 2.7, seed + 7) * amp * 0.35) * k;
    _a.set((x - c.x) / h.x, (y - c.y) / h.y, (z - c.z) / h.z);
    const l = _a.length() || 1;
    p.setXYZ(i, x + (_a.x / l) * d, y + (_a.y / l) * d, z + (_a.z / l) * d);
  }
  return smooth(geo);
}

/** Schiaccia la parte sotto y0 (fondo del pane appoggiato sulla teglia). */
function flatBottom(geo, k = 0.45, y0 = 0) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < y0) p.setY(i, y0 + (y - y0) * k); }
  return smooth(geo);
}

/** Ellissoide (w, h, d = diametri lungo X, Y, Z) con «squadratura» (0 = ellissoide, 1 = quasi un mattone). */
function ellipsoid(w, h, d, { square = 0, ws = 28, hs = 18, axis = 'y' } = {}) {
  const geo = new THREE.SphereGeometry(0.5, ws, hs);
  if (axis === 'z') geo.rotateX(Math.PI / 2); // poli alle estremità: meridiani lungo la lunghezza (pani lunghi, salsicce)
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i) * 2, y = p.getY(i) * 2, z = p.getZ(i) * 2;
    if (square > 0) {
      const e = 1 - square * 0.7;
      x = Math.sign(x) * Math.pow(Math.abs(x), e); y = Math.sign(y) * Math.pow(Math.abs(y), e); z = Math.sign(z) * Math.pow(Math.abs(z), e);
    }
    p.setXYZ(i, (x * w) / 2, (y * h) / 2, (z * d) / 2);
  }
  return smooth(geo);
}

/** Profilo ruotato attorno a Y: pts = [[raggio, y], …] dal basso verso l'alto. */
function lathe(pts, seg = 28) {
  return new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y)), seg);
}

/** Forma piatta estrusa lungo Y (spessore depth), con bordo arrotondato. Il contorno è nel piano XZ. */
function slab(shape, depth, bevel = 0.004, curveSegments = 18) {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.0005, depth - bevel * 2), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.9,
    bevelSegments: 3, curveSegments,
  });
  geo.rotateX(Math.PI / 2); // contorno (x, y) → (x, z); spessore verso −Y
  geo.translate(0, depth / 2 - bevel, 0);
  return smooth(geo);
}

/** Tubo con raggio variabile lungo una curva (pts Vector3); radius(t) con t 0..1. */
function tube(pts, radius, tSeg = 40, rSeg = 14, closed = false) {
  const curve = new THREE.CatmullRomCurve3(pts, closed);
  const frames = curve.computeFrenetFrames(tSeg, closed);
  const pos = [], nor = [], uv = [], idx = [];
  const P = new THREE.Vector3(), N = new THREE.Vector3();
  for (let i = 0; i <= tSeg; i++) {
    const t = i / tSeg;
    curve.getPointAt(t, P);
    const r = radius(t);
    const nn = frames.normals[i], bb = frames.binormals[i];
    for (let j = 0; j <= rSeg; j++) {
      const a = (j / rSeg) * TAU;
      N.copy(nn).multiplyScalar(Math.cos(a)).addScaledVector(bb, Math.sin(a)).normalize();
      pos.push(P.x + N.x * r, P.y + N.y * r, P.z + N.z * r);
      nor.push(N.x, N.y, N.z);
      uv.push(j / rSeg, t * 4);
    }
  }
  for (let i = 0; i < tSeg; i++) {
    for (let j = 0; j < rSeg; j++) {
      const a = i * (rSeg + 1) + j, b = a + rSeg + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1); // facce verso l'esterno
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return smooth(geo);
}

/** Contorno di un cerchio, di una mezzaluna o di uno spicchio nel piano (x, y): diventa (x, z) con slab(). */
function circleShape(r, n = 40) { const s = new THREE.Shape(); s.absarc(0, 0, r, 0, TAU, false); return s; }
function halfMoon(r, n = 24, crimp = 0) {
  const s = new THREE.Shape();
  for (let i = 0; i <= n; i++) {
    const a = Math.PI * (i / n);
    const rr = r * (1 + (crimp && i % 2 ? crimp : 0));
    const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
    if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
  }
  s.lineTo(-r, 0);
  s.closePath();
  return s;
}

/* ---------------------------------------------------------------------------------------------------------------
   Prese della mano, nello spazio del nodo di presa (holdL della destra, holdR della sinistra): dita verso −Y che si
   piegano verso −Z (il palmo), pollice verso +X nella destra e verso −X nella sinistra.
   q porta gli assi naturali del cibo nello spazio della presa (colonne = immagini di X, Y, Z naturali); at(f) è la
   posizione dell'origine del cibo; grasp(f) è la forma che prendono le dita (graspPose di hands.js).
   --------------------------------------------------------------------------------------------------------------- */
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
function basisQ(cx, cy, cz) {
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V3(...cx), V3(...cy), V3(...cz)));
}
const PALM_Z = -0.034; // superficie del palmo
const CLAMP_Y = 0.022; // mezzeria di un cibo stretto tra le dita (sopra) e il pollice (sotto)
const CLAMP_Z = -0.083; // fin dove arrivano le punte delle dita
const SIP_A = 1.1; // lato della bocca di un bicchiere: tra il polso e l'incavo del palmo
// Posata tenuta come una penna: passa sull'incavo tra pollice e indice ed esce tra i polpastrelli
const PEN_P = [0.022, -0.035, -0.052], PEN_D = [-0.1738, -0.7448, -0.6442], PEN_U = [0.194, -0.6672, 0.7191];
const PEN_X = [0.965, 0, -0.2607];
const GRIP = {
  // Di costa contro il palmo, dita sopra e pollice sotto, il lato del morso dalla parte opposta (tranci, panini, dolci)
  clamp: {
    q: basisQ([1, 0, 0], [0, -1, 0], [0, 0, -1]), at: (f) => V3(-(f.x0 || 0), CLAMP_Y + f.yc, PALM_Z + f.zmin),
    grasp: (f) => ({ kind: 'clamp', y0: CLAMP_Y - f.h / 2, y1: CLAMP_Y + f.h / 2, z: CLAMP_Z }),
  },
  // Nel cavo della mano (mele)
  ball: {
    q: basisQ([1, 0, 0], [0, -1, 0], [0, 0, -1]), at: (f) => V3(0, 0.004 + f.yc, PALM_Z + 0.002 + f.zmin),
    grasp: (f) => ({ kind: 'ball', y: 0.004, z: PALM_Z + 0.002 - f.r, r: f.r }),
  },
  // Nel pugno, il lato del morso oltre il pollice (hot dog, piadine arrotolate, coni, spiedini, pannocchie)
  fist: {
    q: basisQ([0, 0, 1], [0, -1, 0], [1, 0, 0]), at: (f) => V3(-f.zg, f.yc - 0.014, PALM_Z + 0.002 - f.r),
    grasp: (f) => ({ kind: 'cyl', y: -0.014, z: PALM_Z + 0.002 - f.r, r: f.r }),
  },
  // Bicchiere nel pugno: bordo dalla parte del pollice
  glass: {
    q: basisQ([0, Math.sin(SIP_A), Math.cos(SIP_A)], [1, 0, 0], [0, Math.cos(SIP_A), -Math.sin(SIP_A)]), at: (f) => V3(-f.yg, -0.014, PALM_Z + 0.002 - f.r),
    grasp: (f) => ({ kind: 'cyl', y: -0.014, z: PALM_Z + 0.002 - f.r, r: f.r }),
  },
  tool: {
    q: basisQ(PEN_X, PEN_U, PEN_D), at: (f) => V3(...PEN_P).addScaledVector(V3(...PEN_D), -f.zg),
    grasp: (f) => ({ kind: 'pen', p: PEN_P, d: PEN_D, r: f.r }),
  },
  // Tra i polpastrelli: patatine, pezzetti di pane, la coda dell'aringa (origine del cibo tra le dita)
  pinch: {
    q: basisQ(PEN_X, PEN_U, PEN_D), at: (f) => V3(PEN_P[0], PEN_P[1] - 0.008, PEN_P[2] - 0.007).addScaledVector(V3(...PEN_D), -(f.zg || 0)),
    grasp: (f) => ({ kind: 'pick', p: [PEN_P[0], PEN_P[1] - 0.008, PEN_P[2] - 0.007], d: PEN_D, r: f.r ?? 0.004 }),
  },
  // Mano sinistra: vaschetta o piatto sul palmo aperto, oppure bicchiere o cono nel pugno (pollice verso −X)
  tray: { q: basisQ([-1, 0, 0], [0, 0, -1], [0, -1, 0]), at: (f) => V3(0, 0.012 + (f.zg || 0), PALM_Z + (f.y0 || 0)), grasp: () => ({ kind: 'flat' }) },
  cup: {
    q: basisQ([0, 0, -1], [-1, 0, 0], [0, 1, 0]), at: (f) => V3(f.yg, -0.014, PALM_Z + 0.002 - f.r),
    grasp: (f) => ({ kind: 'cyl', y: -0.014, z: PALM_Z + 0.002 - f.r, r: f.r }),
  },
};

/** Cibo nella sua presa: root (aggiunto al nodo di presa) → mount (presa) → food (spazio naturale). */
function shell() {
  const root = new THREE.Group();
  root.name = 'handfood';
  const mount = new THREE.Group();
  const food = new THREE.Group();
  root.add(mount);
  mount.add(food);
  return { root, mount, food, grip: 'clamp', grasp: null };
}
/** Misure del cibo dove lo stringono le dita: bordo posteriore e spessore nei primi centimetri. */
function holdBox(food, x0 = 0) {
  food.updateMatrixWorld(true);
  const inv = food.matrixWorld.clone().invert(), M = new THREE.Matrix4(), P = V3(0, 0, 0), ys = [], zs = [];
  food.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    const p = o.geometry.attributes.position;
    M.multiplyMatrices(inv, o.matrixWorld);
    for (let i = 0; i < p.count; i++) {
      P.fromBufferAttribute(p, i).applyMatrix4(M);
      if (Math.abs(P.x - x0) < 0.024) { ys.push(P.y); zs.push(P.z); }
    }
  });
  const zmin = Math.min(...zs), y = [];
  zs.forEach((z, i) => { if (z < zmin + 0.05) y.push(ys[i]); });
  y.sort((a, b) => a - b);
  const lo = y[Math.floor(y.length * 0.03)], hi = y[Math.min(y.length - 1, Math.floor(y.length * 0.97))];
  return { x0, zmin, yc: (lo + hi) / 2, h: hi - lo };
}
/** Mette il cibo nella mano. 'palm' e 'front' = la mano stringe il bordo opposto al morso, misurato sul modello. */
function place(S, grip, f = {}) {
  if (grip === 'palm' || grip === 'front') { grip = 'clamp'; f = holdBox(S.food, f.x0); }
  const G = GRIP[grip];
  S.grip = grip;
  S.grasp = G.grasp(f);
  S.mount.quaternion.copy(G.q);
  S.mount.position.copy(G.at(f));
}
/** Punto naturale → spazio della presa. */
function toHold(S, v) { return v.applyQuaternion(S.mount.quaternion).add(S.mount.position); }

function mesh(geo, mat, parent, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** Ingombro di un gruppo nel suo spazio (matrici locali dei figli: il gruppo può non essere ancora nella scena). */
const _m4 = new THREE.Matrix4(), _bx = new THREE.Box3();
function localBox(group) {
  const box = new THREE.Box3();
  group.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    o.geometry.computeBoundingBox();
    _m4.identity();
    for (let p = o; p && p !== group; p = p.parent) { p.updateMatrix(); _m4.premultiply(p.matrix); }
    box.union(_bx.copy(o.geometry.boundingBox).applyMatrix4(_m4));
  });
  return box;
}

/** Il morso taglia la mesh: interno = colore della sezione ('thin' = superfici sottili, solo il taglio). */
function cuttable(cut, m, inside, insideMap = 0) {
  for (const mt of [].concat(m.material)) {
    if (mt.userData.cutDone) continue;
    cut.apply(mt, inside, insideMap);
    mt.userData.cutDone = true;
  }
  cut.hook(m);
  return m;
}

/** Unisce geometrie con gli stessi attributi in una sola (pezzetti di un ripieno: una sola draw call). */
function mergeGeos(list) {
  const flat = list.map((g) => (g.index ? g.toNonIndexed() : g));
  let count = 0;
  for (const g of flat) count += g.attributes.position.count;
  const out = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
    const arr = new Float32Array(count * size);
    let o = 0;
    for (const g of flat) {
      const a = g.attributes[name], n = g.attributes.position.count * size;
      if (a) arr.set(a.array.subarray(0, n), o);
      o += n;
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  for (const g of new Set([...list, ...flat])) g.dispose();
  return out;
}

/* ---------------------------------------------------------------------------------------------------------------
   Pezzi riusabili: cupole di pane, fette, foglie, grumi, salse, fette tonde, zucchero a velo, carta
   --------------------------------------------------------------------------------------------------------------- */

/** Metà di un pane (cupola ellittica rx × rz alta h, verso l'alto o verso il basso) con la faccia di mollica. */
function breadHalf(parent, { rx, rz, h, y, down = false, mat, crumb, seed = 1, flat = 0.5, z = 0 }) {
  const geo = new THREE.SphereGeometry(1, 34, 12, 0, TAU, 0, Math.PI / 2);
  geo.scale(rx, h, rz);
  lumpy(geo, Math.min(rx, rz) * 0.05, 55, seed, (x, yy) => Math.min(1, Math.abs(yy) / (h * 0.3)));
  if (down) {
    geo.rotateX(Math.PI);
    flatBottom(geo, flat, -h * 0.6);
  }
  const shellM = mesh(geo, mat, parent, 0, y, z);
  const disc = new THREE.CircleGeometry(1, 40);
  disc.rotateX(down ? -Math.PI / 2 : Math.PI / 2);
  disc.scale(rx * 0.985, 1, rz * 0.985);
  const face = mesh(disc, crumb, parent, 0, y + (down ? -0.0005 : 0.0005), z, false);
  return [shellM, face];
}

/** Fetta ondulata ellittica (prosciutto, formaggio, carne, foglia): spessore t, bordo che ondeggia e ricade. */
function sheet(parent, { rx, rz, t, y, mat, wave = 0.002, ruffle = 0, seed = 3, square = 0, z = 0, droop = 0 }) {
  // Anelli interni piatti: solo il bordo ondeggia, così la fetta non entra nel pane che ha sopra
  const h = t / 2, geo = lathe([[0.0001, -h], [0.5, -h], [0.8, -h], [0.92, -h], [1, -h], [1, h], [0.92, h], [0.8, h], [0.5, h], [0.0001, h]], 56);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), zz = p.getZ(i);
    const yy = p.getY(i), r = Math.hypot(x, zz);
    let a = Math.atan2(zz, x), box = 1;
    if (square && r > 0.01) {
      // Quadrato con gli angoli smussati (sottiletta)
      box = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
      const s = 1 + (Math.min(1 / box, 1.32) - 1) * square;
      x *= s; zz *= s;
    }
    a = Math.atan2(zz, x);
    const edge = THREE.MathUtils.smoothstep(r, 0.88, 1);
    const w = noise3(x * 3, 0, zz * 3, seed) * wave + Math.sin(a * 7 + seed) * wave * 0.5;
    const rf = ruffle ? (noise3(Math.cos(a) * 4, Math.sin(a) * 4, 0, seed + 5) * 0.5 + 0.5) * ruffle : 0;
    p.setXYZ(i, x * rx * (1 + rf), yy + w * edge - droop * edge * edge * (square ? 1 / box : 1), zz * rz * (1 + rf));
  }
  return mesh(smooth(geo), mat, parent, 0, y, z);
}

/** Lattuga: foglia sottilissima molto increspata sul bordo. */
function lettuce(parent, { rx, rz, y, seed = 9, z = 0 }) {
  return sheet(parent, { rx: rx * 1.15, rz: rz * 1.12, t: 0.0016, y, mat: MAT.leaf(0x6fae3a), wave: 0.006, ruffle: 0.12, seed, z });
}

/** Pezzetti (carne, verdura, fritto, salsa) sparsi in un'ellisse (rx, rz) attorno a (x, y, z): una sola mesh. rim = parte lungo il bordo. */
function lumps(parent, { n, r, rx, rz, y, mat, seed = 5, squash = 0.7, x = 0, z = 0, tilt = 0.5, shadow = null, rim = 0 }) {
  const rnd = prng(seed * 7919), geos = [];
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), Sc = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const edge = i < n * rim, a = edge ? ((i + rnd() * 0.8) / (n * rim)) * TAU : rnd() * TAU, d = edge ? 0.93 + rnd() * 0.12 : Math.sqrt(rnd()), rr = r * (0.7 + rnd() * 0.6);
    const geo = lumpy(new THREE.IcosahedronGeometry(rr, rr < 0.005 ? 1 : 2), rr * 0.22, 0.9 / rr, seed + i);
    Sc.set(1, squash, 1 + rnd() * 0.4);
    E.set((rnd() - 0.5) * tilt, rnd() * TAU, (rnd() - 0.5) * tilt);
    P.set(x + Math.cos(a) * d * rx, y + rnd() * r * 0.3, z + Math.sin(a) * d * rz);
    geo.applyMatrix4(M.compose(P, Q.setFromEuler(E), Sc));
    geos.push(geo);
  }
  return mesh(mergeGeos(geos), mat, parent, 0, 0, 0, shadow ?? r > 0.006);
}

/** Fette tonde in fila (pomodoro, salame, cetriolo) lungo z. */
function rounds(parent, { n, r, t, y, z0, z1, mat, seed = 4, x = 0, tilt = 0.08 }) {
  const rnd = prng(seed * 104729), out = [];
  for (let i = 0; i < n; i++) {
    const geo = new THREE.CylinderGeometry(r, r * 0.98, t, 24, 1);
    const m = mesh(smooth(geo), mat, parent, x + (rnd() - 0.5) * r * 0.4, y, n === 1 ? (z0 + z1) / 2 : z0 + ((z1 - z0) * i) / (n - 1), false);
    m.rotation.set((rnd() - 0.5) * tilt, rnd() * TAU, (rnd() - 0.5) * tilt);
    out.push(m);
  }
  return out;
}

/** Salsa a zig-zag sopra il cibo (senape, ketchup, maionese). */
function zigzag(parent, { z0, z1, y, amp, n = 7, r = 0.0024, mat, x = 0 }) {
  const pts = [];
  for (let i = 0; i <= n * 4; i++) {
    const t = i / (n * 4);
    pts.push(V3(x + Math.sin(t * n * Math.PI) * amp, y + Math.sin(t * 37) * 0.0008, z0 + (z1 - z0) * t));
  }
  return mesh(tube(pts, (t) => r * (0.75 + 0.25 * Math.sin(t * 23)) * Math.min(1, t * 12, (1 - t) * 12 + 0.3), 90, 7), mat, parent, 0, 0, 0, false);
}

/** Velo di zucchero a velo (o cocco) sopra una superficie: copia appena più grande della geometria. */
function dust(parent, geo, at, s = 1.015) {
  const g = geo.clone();
  g.scale(s, s, s);
  return mesh(g, MAT.sugar(), parent, at.x, at.y, at.z, false);
}

/**
 * Carta a vaschetta sotto il fondo di un cibo piatto (trancio, portafoglio, lángos): fondo largo w, bordi alti h
 * ripiegati verso l'alto, lunga l lungo z; taper restringe la carta verso il morso (spicchi).
 */
function paperTray(parent, { w, l, h, taper = 0, mat, y = 0, z = 0, seed = 4 }) {
  const geo = new THREE.PlaneGeometry(1, 1, 30, 6);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) * 2, v = p.getY(i) + 0.5;
    const hw = (w / 2) * (1 - taper * v), s = u * (hw + h);
    let X = s, Y = 0;
    if (Math.abs(s) > hw) { X = Math.sign(s) * hw; Y = Math.abs(s) - hw; }
    const zz = v * l, n = noise3(X * 70, Y * 70, zz * 70, seed) * 0.0022;
    p.setXYZ(i, X + (Y > 0 ? Math.sign(X) * n : 0), Y + (Y > 0 ? Math.abs(n) * 0.5 : Math.abs(n) * 0.15), zz);
  }
  geo.computeVertexNormals();
  return mesh(geo, mat, parent, 0, y, z);
}

/* ---------------------------------------------------------------------------------------------------------------
   Forme piatte: contorni nel piano (x, y) che con slab() diventano (x, z); z = 0 lato della mano, z = l morso
   --------------------------------------------------------------------------------------------------------------- */
function roundRect(w, l, r) {
  const s = new THREE.Shape(), x0 = -w / 2, x1 = w / 2;
  r = Math.min(r, w / 2, l / 2);
  s.moveTo(x0 + r, 0);
  s.lineTo(x1 - r, 0); s.quadraticCurveTo(x1, 0, x1, r);
  s.lineTo(x1, l - r); s.quadraticCurveTo(x1, l, x1 - r, l);
  s.lineTo(x0 + r, l); s.quadraticCurveTo(x0, l, x0, l - r);
  s.lineTo(x0, r); s.quadraticCurveTo(x0, 0, x0 + r, 0);
  return s;
}
function ovalShape(w, l, n = 40) {
  const s = new THREE.Shape();
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU, x = (Math.cos(a) * w) / 2, y = l / 2 + (Math.sin(a) * l) / 2;
    if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
  }
  return s;
}
/** Spicchio con la punta verso il morso (pizza, torta, pastiera): raggio l, apertura ang, arco in z ≈ 0. */
function wedgeShape(l, ang, round = 0.004) {
  const s = new THREE.Shape(), n = 18;
  s.moveTo(Math.sin(-ang / 2) * l, l - Math.cos(-ang / 2) * l);
  for (let i = 1; i <= n; i++) {
    const a = -ang / 2 + (ang * i) / n;
    s.lineTo(Math.sin(a) * l, l - Math.cos(a) * l);
  }
  s.lineTo(round, l - round * 1.5);
  s.quadraticCurveTo(0, l, -round, l - round * 1.5);
  s.closePath();
  return s;
}
/** Triangolo (tramezzino) con la punta verso il morso. */
function triShape(w, l, r = 0.006) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + r, 0);
  s.lineTo(w / 2 - r, 0);
  s.quadraticCurveTo(w / 2, 0, w / 2 - r * 0.6, r * 1.2);
  s.lineTo(r * 0.7, l - r * 1.4);
  s.quadraticCurveTo(0, l, -r * 0.7, l - r * 1.4);
  s.lineTo(-w / 2 + r * 0.6, r * 1.2);
  s.quadraticCurveTo(-w / 2, 0, -w / 2 + r, 0);
  return s;
}
const SHAPES = {
  rect: (o) => roundRect(o.w, o.l, o.r ?? 0.01),
  disk: (o) => ovalShape(o.w, o.w),
  oval: (o) => ovalShape(o.w, o.l),
  wedge: (o) => wedgeShape(o.l, o.ang ?? 0.75),
  tri: (o) => triShape(o.w, o.l),
  half: (o) => halfMoon(o.l, 30, o.crimp || 0), // lato dritto verso la mano, arco verso il morso
};
/** Larghezza massima della forma (spicchi: corda dell'arco; mezzelune: diametro). */
function shapeWidth(o) {
  const l = o.l ?? o.w ?? 0.1;
  if (o.shape === 'wedge') return 2 * l * Math.sin((o.ang ?? 0.75) / 2);
  if (o.shape === 'half') return l * 2;
  return o.w ?? l;
}
/** Bordo posteriore (lato della mano) della forma, per il cornicione: punti (x, z). */
function backEdge(o) {
  if (o.shape === 'wedge') {
    const l = o.l, ang = o.ang ?? 0.75, pts = [];
    for (let i = 0; i <= 12; i++) { const a = -ang / 2 + (ang * i) / 12; pts.push([Math.sin(a) * l * 0.95, l - Math.cos(a) * l * 0.95]); }
    return pts;
  }
  if (o.shape === 'disk') { // lángos: cornicione tutto attorno
    const r = (o.w / 2) * 0.93, pts = [];
    for (let i = 0; i < 28; i++) { const a = (i / 28) * TAU; pts.push([Math.sin(a) * r, o.w / 2 - Math.cos(a) * r]); }
    return pts;
  }
  const w = shapeWidth(o) * 0.45;
  return [[-w, 0.004], [0, 0.004], [w, 0.004]];
}

/**
 * Lastra con tre materiali [sopra, sotto, bordo]: i triangoli delle facce piane si dividono secondo la normale,
 * le UV di sopra e sotto coprono il cibo da un capo all'altro (la mappa della pizza sta tutta sul trancio).
 */
function slab3(shape, depth, bevel, sideRepeat = 8) {
  const src = slab(shape, depth, bevel, 22);
  const pos = src.attributes.position, nor = src.attributes.normal, uv = src.attributes.uv;
  const capGroup = src.groups[0], tris = { top: [], bot: [], side: [] };
  src.computeBoundingBox();
  const bb = src.boundingBox, sx = bb.max.x - bb.min.x, sz = bb.max.z - bb.min.z;
  for (let t = 0; t < pos.count / 3; t++) {
    const i0 = t * 3;
    if (i0 < capGroup.start || i0 >= capGroup.start + capGroup.count) { tris.side.push(t); continue; }
    const ny = nor.getY(i0) + nor.getY(i0 + 1) + nor.getY(i0 + 2);
    (ny > 0 ? tris.top : tris.bot).push(t);
  }
  const order = [...tris.top, ...tris.bot, ...tris.side], caps = tris.top.length + tris.bot.length;
  const P = new Float32Array(pos.count * 3), N = new Float32Array(pos.count * 3), U = new Float32Array(pos.count * 2);
  let w = 0;
  order.forEach((t, k) => {
    for (let j = 0; j < 3; j++) {
      const i = t * 3 + j;
      P[w * 3] = pos.getX(i); P[w * 3 + 1] = pos.getY(i); P[w * 3 + 2] = pos.getZ(i);
      N[w * 3] = nor.getX(i); N[w * 3 + 1] = nor.getY(i); N[w * 3 + 2] = nor.getZ(i);
      if (k >= caps) { U[w * 2] = uv.getX(i) * sideRepeat; U[w * 2 + 1] = uv.getY(i) * sideRepeat; }
      else { U[w * 2] = (pos.getX(i) - bb.min.x) / sx; U[w * 2 + 1] = (pos.getZ(i) - bb.min.z) / sz; }
      w++;
    }
  });
  src.dispose();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  geo.addGroup(0, tris.top.length * 3, 0);
  geo.addGroup(tris.top.length * 3, tris.bot.length * 3, 1);
  geo.addGroup(caps * 3, tris.side.length * 3, 2);
  return geo;
}

/* ---------------------------------------------------------------------------------------------------------------
   Rig del morso: la tacca avanza dal lato del morso (z = len) verso la mano; tip() è il punto da portare alla bocca
   --------------------------------------------------------------------------------------------------------------- */
/** Bordo della mano nello spazio della presa (punta delle dita, lato del pollice): clear = spazio davanti alla bocca,
 *  hold = quanto cibo resta comunque nella mano. */
const HAND_EDGE = {
  clamp: { at: V3(0, CLAMP_Y, CLAMP_Z), clear: 0.02, hold: 0.02 },
  fist: { at: V3(0.044, -0.014, PALM_Z), clear: 0.026, hold: 0.03 },
};
const _qi = new THREE.Quaternion();

function biteRig(S, cut, o) {
  const { len, W, yc, bites = 4, cycle = 2.4, R0 = 0.026, minZ = len * 0.16, mode = 'bite' } = o;
  const step = (len - minZ) / bites;
  const R = (i) => THREE.MathUtils.lerp(R0, Math.max(R0, W * 0.7), Math.pow(i / bites, 0.7));
  // Morsi un po' a destra e un po' a sinistra; cxAt(z) = centro del cibo curvo (cornetto, churro) alla quota z
  const jit = (i) => ((i % 3) - 1) * (o.jitter ?? 0.16) * R(i);
  const mid = (z) => (o.cxAt ? o.cxAt(z) : 0);
  const tipZ = (k) => len - step * k - step * 0.35;
  // Tra un morso e l'altro il cibo scivola nella mano (verso la punta delle dita o fuori dal pugno): le dita restano
  // sempre a qualche centimetro dalla bocca, anche quando ne è rimasto poco
  const base = S.mount.position.clone(), dirZ = V3(0, 0, 1).applyQuaternion(S.mount.quaternion);
  const edge = HAND_EDGE[S.grip];
  let zEdge = 0, maxSlide = 0;
  if (edge) {
    _qi.copy(S.mount.quaternion).invert();
    zEdge = edge.at.clone().sub(base).applyQuaternion(_qi).z;
    maxSlide = Math.max(0, zEdge - edge.hold - (o.zNear ?? localBox(S.food).min.z));
  }
  const slideFor = (k) => (edge ? THREE.MathUtils.clamp(zEdge + edge.clear - tipZ(THREE.MathUtils.clamp(k, 0, bites - 1)), 0, maxSlide) : 0);
  const put = () => S.mount.position.copy(base).addScaledVector(dirZ, slide);
  let shown = -1, slide = 0, target = 0, wait = 0;
  return {
    mode, cycle, bites, grip: S.grip, grasp: S.grasp, q: S.mount.quaternion, len,
    /** Punto della bocca per il morso numero i (0 = il primo), nello spazio della presa. */
    tip(out, i) {
      const k = THREE.MathUtils.clamp(i, 0, bites - 1), z = tipZ(k);
      out.set(jit(k + 1) + mid(z), yc + (o.tipY || 0), z).applyQuaternion(S.mount.quaternion).add(base);
      return out.addScaledVector(dirZ, slideFor(k));
    },
    setProgress(k) {
      const i = THREE.MathUtils.clamp(Math.round(k * bites), 0, bites);
      if (i === shown) return;
      target = slideFor(i);
      if (shown < 0) { slide = target; put(); } // primo aggiornamento (anche a pasto iniziato): nessuna scivolata
      else wait = o.slideDelay ?? 0.35; // la mano sposta il cibo solo dopo averlo allontanato dalla bocca
      shown = i;
      // stay: pezzi che restano in mano finito il cibo (stecco, torsolo della pannocchia)
      if (o.stay) for (const c of S.food.children) c.visible = i < bites || o.stay.includes(c);
      else S.food.visible = i < bites;
      if (o.onBite) o.onBite(i);
      if (i === 0) cut.off();
      else if (o.flat) cut.straight(len - step * i); // spiedini: il taglio cade tra un pezzo e l'altro
      else cut.notch(len - step * i, R(i), jit(i) + mid(len - step * i));
    },
    update(dt) {
      if (slide === target) return;
      if (wait > 0) { wait -= dt; return; }
      slide += (target - slide) * Math.min(1, dt * 6);
      if (Math.abs(target - slide) < 2e-4) slide = target;
      put();
    },
  };
}

/** Pane: crosta con il velo dello sheen e mollica opaca. */
function breadMats(p) {
  const crust = p.seeded ? MAT.seeded() : MAT.bread(p.bread ?? 0xc98a46, p.sheen ?? 0.35);
  const crumb = fm(p.crumb ?? 0xf1dfb8, { detail: 'cream', height: 'hcrust', bump: 0.6, rough: 0.92 });
  return { crust, crumb, inside: p.crumb ?? 0xf1dfb8 };
}

/* ---------------------------------------------------------------------------------------------------------------
   Ripieni a strati (panini, hamburger): ogni voce aggiunge il suo strato tra le due metà del pane, centrato in 0
   --------------------------------------------------------------------------------------------------------------- */
/** Pezzetti lungo il bordo su un letto dello stesso ripieno: il morso mostra sempre una sezione piena. */
const bedded = (o, t, l) => [sheet(o.g, { rx: o.rx * 0.9, rz: o.rz * 0.9, t, y: o.y, mat: l.mat, wave: 0.001, seed: o.seed }), lumps(o.g, l)];
const LAYERS = {
  ham: { t: 0.006, inside: 0xe7a8a2, add: (o) => sheet(o.g, { rx: o.rx * 1.06, rz: o.rz * 1.04, t: 0.0035, y: o.y, mat: MAT.meat(0xe39d98), wave: 0.003, ruffle: 0.05, seed: o.seed }) },
  speck: { t: 0.005, inside: 0xa8463a, add: (o) => sheet(o.g, { rx: o.rx * 1.05, rz: o.rz * 1.03, t: 0.003, y: o.y, mat: MAT.meat(0x9a3a2e), wave: 0.003, ruffle: 0.06, seed: o.seed }) },
  jamon: { t: 0.005, inside: 0xb3333a, add: (o) => sheet(o.g, { rx: o.rx * 1.05, rz: o.rz, t: 0.0025, y: o.y, mat: MAT.meat(0xa8262a), wave: 0.0035, ruffle: 0.07, seed: o.seed }) },
  salami: { t: 0.004, inside: 0xb5404a, add: (o) => rounds(o.g, { n: 4, r: Math.min(o.rx, 0.03), t: 0.0022, y: o.y, z0: o.z0 + 0.03, z1: o.z1 - 0.03, mat: fm(0xa8323a, { detail: 'meat', rough: 0.45, cc: 0.3 }), seed: o.seed }) },
  cheese: { t: 0.0035, inside: 0xf4da84, add: (o) => sheet(o.g, { rx: o.rx * 0.98, rz: o.rz * 0.98, t: 0.0028, y: o.y, mat: MAT.cheese(0xf2d26b), wave: 0.001, seed: o.seed }) },
  cheddar: { t: 0.003, inside: 0xf3b04c, add: (o) => sheet(o.g, { rx: o.rx * 0.96, rz: o.rz * 0.96, t: 0.0024, y: o.y, mat: MAT.cheese(0xf0a23a), wave: 0.0008, square: 1, droop: 0.008, seed: o.seed }) },
  mozz: { t: 0.006, inside: 0xfbf8ef, add: (o) => lumps(o.g, { n: 13, r: 0.011, rx: o.rx, rz: o.rz * 0.95, y: o.y, mat: MAT.cream(0xf8f4ea), squash: 0.45, tilt: 0.2, seed: o.seed, rim: 0.7 }) },
  lettuce: { t: 0.004, inside: 'thin', add: (o) => lettuce(o.g, { rx: o.rx, rz: o.rz, y: o.y, seed: o.seed }) },
  rocket: { t: 0.003, inside: 'thin', add: (o) => sheet(o.g, { rx: o.rx * 1.08, rz: o.rz * 1.05, t: 0.0014, y: o.y, mat: MAT.leaf(0x3f7a26), wave: 0.004, ruffle: 0.16, seed: o.seed }) },
  tomato: { t: 0.006, inside: 0xe0503a, add: (o) => rounds(o.g, { n: Math.max(1, Math.round((o.z1 - o.z0) / 0.05)), r: Math.min(o.rx * 0.9, 0.032), t: 0.005, y: o.y, z0: o.z0 + 0.025, z1: o.z1 - 0.025, mat: MAT.veg(0xd9382a), seed: o.seed }) },
  onion: { t: 0.003, inside: 0xf6f1e8, add: (o) => lumps(o.g, { n: 9, r: 0.005, rx: o.rx * 0.8, rz: o.rz * 0.8, y: o.y, mat: MAT.veg(0xf3eee4), squash: 0.4, tilt: 0.3, seed: o.seed }) },
  pickle: { t: 0.003, inside: 0xa7b45a, add: (o) => rounds(o.g, { n: 3, r: 0.012, t: 0.0025, y: o.y, z0: o.z0 + 0.03, z1: o.z1 - 0.03, x: o.rx * 0.2, mat: MAT.veg(0x7a8a2a), seed: o.seed }) },
  patty: { t: 0.017, inside: 0x7a4430, add: (o) => sheet(o.g, { rx: o.rx * 1.05, rz: o.rz * 1.05, t: 0.015, y: o.y, mat: MAT.meat(0x5a2e1a), wave: 0.0015, seed: o.seed }) },
  pork: { t: 0.012, inside: 0xe2c2a8, add: (o) => [sheet(o.g, { rx: o.rx * 1.02, rz: o.rz, t: 0.006, y: o.y - 0.003, mat: MAT.meat(0xd8b49a), wave: 0.003, ruffle: 0.04, seed: o.seed }), sheet(o.g, { rx: o.rx * 1.04, rz: o.rz * 0.98, t: 0.005, y: o.y + 0.003, mat: MAT.meat(0xc99a78, true), wave: 0.003, ruffle: 0.05, seed: o.seed + 1 })] },
  crackling: { t: 0.006, inside: 0xd9b07a, add: (o) => lumps(o.g, { n: 7, r: 0.007, rx: o.rx * 0.9, rz: o.rz * 0.85, y: o.y, mat: MAT.fried(0x9a5a22), squash: 0.5, seed: o.seed }) },
  sausage: { t: 0.012, inside: 0xc9907a, add: (o) => bedded(o, 0.0095, { n: 26, r: 0.0085, rx: o.rx * 0.98, rz: o.rz * 0.97, y: o.y, mat: MAT.meat(0x9a5a3a), squash: 0.75, seed: o.seed, rim: 0.7 }) },
  greens: { t: 0.006, inside: 'thin', add: (o) => [sheet(o.g, { rx: o.rx * 0.99, rz: o.rz * 0.99, t: 0.0024, y: o.y, mat: MAT.leaf(0x2f5a1e), wave: 0.004, ruffle: 0.12, seed: o.seed }), lumps(o.g, { n: 20, r: 0.0062, rx: o.rx, rz: o.rz, y: o.y, mat: MAT.leaf(0x3a6a24), squash: 0.35, tilt: 0.6, seed: o.seed, rim: 0.85 })] },
  tripe: { t: 0.013, inside: 0x9a7a62, add: (o) => bedded(o, 0.0105, { n: 26, r: 0.0095, rx: o.rx * 0.98, rz: o.rz * 0.98, y: o.y, mat: fm(0x8a6a52, { detail: 'meat', height: 'hfried', bump: 1.2, rough: 0.4, cc: 0.5 }), squash: 0.6, seed: o.seed, rim: 0.7 }) },
  salsaVerde: { t: 0.003, inside: 0x5a8a2a, add: (o) => sheet(o.g, { rx: o.rx * 1.01, rz: o.rz * 1.01, t: 0.0032, y: o.y, mat: MAT.sauce(0x4f7a22), wave: 0.003, ruffle: 0.06, seed: o.seed }) },
  fish: { t: 0.014, inside: 0xf4eee0, add: (o) => sheet(o.g, { rx: o.rx * 0.95, rz: o.rz * 1.08, t: 0.012, y: o.y, mat: MAT.fried(0xd09a4a), wave: 0.002, seed: o.seed }) },
  herring: { t: 0.008, inside: 0xe8ddd0, add: (o) => sheet(o.g, { rx: o.rx * 0.7, rz: o.rz * 1.02, t: 0.007, y: o.y, mat: fm(0xb9b3a6, { detail: 'skin', rough: 0.3, cc: 0.6, ccr: 0.2 }), wave: 0.0015, seed: o.seed }) },
  panelle: { t: 0.012, inside: 0xf2dc8a, add: (o) => [0, 1, 2].map((i) => { const m = mesh(smooth(new THREE.BoxGeometry(o.rx * 1.7, 0.005, (o.z1 - o.z0) * 0.32, 2, 1, 2)), MAT.fried(0xe8c86a), o.g, 0, o.y - 0.004 + i * 0.004, o.z0 + (o.z1 - o.z0) * (0.2 + i * 0.3)); m.rotation.y = (i - 1) * 0.15; return m; }) },
  vada: { t: 0.024, inside: 0xe8c45a, add: (o) => { const geo = lumpy(new THREE.SphereGeometry(Math.min(o.rx, o.rz) * 0.82, 26, 16), 0.0025, 70, o.seed); geo.scale(1, 0.55, 1); return mesh(geo, MAT.fried(0xd99a3a), o.g, 0, o.y, 0); } },
  chutney: { t: 0.002, inside: 0x5a9a3a, add: (o) => sheet(o.g, { rx: o.rx * 0.92, rz: o.rz * 0.92, t: 0.002, y: o.y, mat: MAT.sauce(0x4f8a2a), wave: 0.001, seed: o.seed }) },
  cream: { t: 0.03, inside: 0xfffbf2, add: (o) => { const geo = ellipsoid(o.rx * 2.05, 0.034, o.rz * 2.0); lumpy(geo, 0.0015, 90, o.seed); return mesh(geo, MAT.cream(0xfffaf0), o.g, 0, o.y, 0); } },
  curry: { t: 0.02, inside: 0xb8551e, add: (o) => [sheet(o.g, { rx: o.rx * 0.9, rz: o.rz * 0.9, t: 0.016, y: o.y, mat: MAT.sauce(0xb8551e), wave: 0.002, seed: o.seed }), lumps(o.g, { n: 8, r: 0.009, rx: o.rx * 0.55, rz: o.rz * 0.55, y: o.y, mat: MAT.meat(0x8a4a22), squash: 0.75, seed: o.seed + 2, rim: 0.4 })] },
  mince: { t: 0.016, inside: 0x7d4a2c, add: (o) => bedded(o, 0.013, { n: 34, r: 0.0085, rx: o.rx * 0.98, rz: o.rz * 0.98, y: o.y, mat: MAT.meat(0x6b3b22), squash: 0.85, seed: o.seed, rim: 0.7 }) },
  pepper: { t: 0.004, inside: 0xd84a2e, add: (o) => lumps(o.g, { n: 6, r: 0.008, rx: o.rx * 0.8, rz: o.rz * 0.8, y: o.y, mat: MAT.veg(0xc9321e), squash: 0.35, tilt: 0.3, seed: o.seed }) },
  egg: { t: 0.008, inside: 0xf2c53a, add: (o) => rounds(o.g, { n: 2, r: Math.min(o.rx * 0.8, 0.02), t: 0.006, y: o.y, z0: o.z0 + 0.03, z1: o.z1 - 0.03, mat: fm(0xfaf6ea, { rough: 0.35, cc: 0.3 }), seed: o.seed }) },
  tuna: { t: 0.008, inside: 0xd4b496, add: (o) => lumps(o.g, { n: 10, r: 0.007, rx: o.rx * 0.8, rz: o.rz * 0.8, y: o.y, mat: fm(0xc9a98a, { detail: 'meat', rough: 0.6 }), squash: 0.6, seed: o.seed }) },
  mayo: { t: 0.002, inside: 0xf6efd2, add: (o) => sheet(o.g, { rx: o.rx * 0.92, rz: o.rz * 0.92, t: 0.0018, y: o.y, mat: MAT.sauce(0xf6efd2), wave: 0.001, seed: o.seed }) },
};

/** Impila gli strati dalla quota y0 in un gruppo centrato in zc: restituisce la quota d'arrivo. */
function stackLayers(g, cut, list, y0, { rx, rz, zc }, seed = 1) {
  const lg = new THREE.Group();
  lg.position.z = zc;
  g.add(lg);
  let y = y0;
  list.forEach((k, i) => {
    const L = LAYERS[k];
    if (!L) return;
    const made = L.add({ g: lg, rx, rz, z0: -rz, z1: rz, y: y + L.t / 2, seed: seed + i * 13 });
    for (const m of [].concat(made)) cuttable(cut, m, L.inside);
    y += L.t;
  });
  return y;
}

/* ---------------------------------------------------------------------------------------------------------------
   A. Cibi da mordere (frame naturale: z = 0 lato della mano, z = len morso)
   --------------------------------------------------------------------------------------------------------------- */

/** Panini (rosetta, ciabatta, filone, panuozzo, bun tondi): due metà di pane con gli strati in mezzo. */
function buildRoll(p) {
  const S = shell(), cut = new Cutter(S.food);
  const len = p.len ?? 0.15, W = p.W ?? 0.08, hT = p.hTop ?? 0.03, hB = p.hBot ?? 0.02;
  const { crust, crumb, inside } = breadMats(p);
  const rx = W / 2, rz = len / 2, zc = len / 2;
  breadHalf(S.food, { rx, rz, h: hB, y: hB, down: true, mat: crust, crumb, seed: p.seed || 2, z: zc }).forEach((m) => cuttable(cut, m, inside));
  const top = stackLayers(S.food, cut, p.fill || [], hB, { rx: rx * 0.92, rz: rz * 0.92, zc }, p.seed || 1);
  let upperMat = crust;
  if (p.wet) {
    // Lampredotto: la metà di sopra bagnata nel brodo, più scura e lucida
    upperMat = MAT.bread(new THREE.Color(p.bread ?? 0xc98a46).multiplyScalar(0.68).getHex(), 0.15);
    upperMat.roughness = 0.34;
    upperMat.clearcoat = 0.5;
    upperMat.clearcoatRoughness = 0.3;
  }
  const upper = breadHalf(S.food, { rx, rz, h: hT, y: top + 0.0015, mat: upperMat, crumb, seed: (p.seed || 2) + 5, z: zc });
  upper.forEach((m) => cuttable(cut, m, inside));
  if (p.dusted) cuttable(cut, dust(S.food, upper[0].geometry, upper[0].position, 1.012), 'thin');
  const bb = localBox(S.food);
  place(S, 'palm', { zg: len * 0.28, y0: bb.min.y });
  S.root.userData.eat = biteRig(S, cut, { len, W, yc: (bb.min.y + bb.max.y) * 0.5, bites: p.bites ?? 5, cycle: p.cycle ?? 2.5, minZ: len * 0.18 });
  return S.root;
}

/** Hamburger: pane al sesamo, carne, cheddar, pomodoro e lattuga, il dietro nella carta. */
function buildBurger(p) {
  const S = shell(), cut = new Cutter(S.food);
  const D = p.D ?? 0.105, r = D / 2, zc = r, inside = 0xf3e2bc;
  const crumb = fm(0xf3e2bc, { detail: 'cream', height: 'hcrust', bump: 0.6, rough: 0.92 });
  breadHalf(S.food, { rx: r, rz: r, h: 0.02, y: 0.02, down: true, mat: MAT.bread(0xc98a3e, 0.3), crumb, seed: 4, flat: 0.3, z: zc }).forEach((m) => cuttable(cut, m, inside));
  const top = stackLayers(S.food, cut, p.fill || ['patty', 'cheddar', 'tomato', 'lettuce'], 0.02, { rx: r * 0.95, rz: r * 0.95, zc }, 7);
  breadHalf(S.food, { rx: r * 1.01, rz: r * 1.01, h: 0.045, y: top + 0.001, mat: MAT.seeded(), crumb, seed: 8, z: zc }).forEach((m) => cuttable(cut, m, inside));
  // Carta dell'hamburger: avvolge il dietro (lato della mano) fino a metà altezza, bordo stropicciato
  const wrap = new THREE.CylinderGeometry(r * 1.06, r * 1.0, 0.05, 40, 4, true, Math.PI * 0.62, Math.PI * 0.76);
  const wp = wrap.attributes.position;
  for (let i = 0; i < wp.count; i++) {
    const x = wp.getX(i), y = wp.getY(i), z = wp.getZ(i), a = Math.atan2(z, x);
    if (y > 0.02) wp.setY(i, y + Math.sin(a * 9) * 0.003 + noise3(x * 90, 0, z * 90, 3) * 0.003);
    const k = 1 + noise3(x * 60, y * 60, z * 60, 5) * 0.03;
    wp.setX(i, x * k); wp.setZ(i, z * k);
  }
  mesh(smooth(wrap), MAT.paper('band', 'c53030'), S.food, 0, 0.022, zc);
  const bb = localBox(S.food);
  place(S, 'palm', { zg: r * 0.95, y0: bb.min.y });
  S.root.userData.eat = biteRig(S, cut, { len: D, W: D, yc: (bb.min.y + bb.max.y) * 0.5, bites: p.bites ?? 5, cycle: 2.6, minZ: D * 0.3, R0: 0.03 });
  return S.root;
}

/** Metà di un pane lungo diviso dall'alto (hot dog, pita da kebab), incernierata sul fondo: a = apertura. */
function bunHalf(parent, { rx, ry, rz, side, a, mat, crumb, zc, seed }) {
  const geo = new THREE.SphereGeometry(1, 22, 16, side > 0 ? Math.PI / 2 : -Math.PI / 2, Math.PI);
  geo.scale(rx, ry, rz);
  lumpy(geo, 0.0012, 60, seed, (x) => Math.min(1, Math.abs(x) / (rx * 0.3)));
  const g = new THREE.Group();
  g.position.set(0, 0, zc);
  g.rotation.z = -side * a;
  parent.add(g);
  const m = mesh(geo, mat, g, 0, ry, 0);
  const face = new THREE.Shape();
  face.absellipse(0, 0, rz * 0.985, ry * 0.985, 0, TAU, false);
  const fg = new THREE.ShapeGeometry(face, 28);
  fg.rotateY(side > 0 ? -Math.PI / 2 : Math.PI / 2);
  const f = mesh(fg, crumb, g, side * 0.0003, ry, 0, false);
  return [m, f];
}

/** Hot dog e salsicce nel pane (bratwurst, pølse, choripán, boerewors, snag nella fetta di pane). */
function buildHotdog(p) {
  const S = shell(), cut = new Cutter(S.food);
  const sl = p.sLen ?? 0.19, bl = p.bLen ?? 0.17, sr = p.sR ?? 0.011;
  const len = Math.max(sl, bl), zc = len / 2;
  const { crust, crumb, inside } = breadMats({ bread: p.bread ?? 0xd99a52, crumb: p.crumb ?? 0xf3e4c4, sheen: 0.45 });
  const brx = p.bW ?? 0.022, bry = p.bH ?? 0.021;
  if (p.slice) {
    // Snag: fetta di pane bianco piegata a V attorno alla salsiccia
    for (const s of [-1, 1]) {
      const geo = moulded(roundRect(0.056, bl, 0.012), 0.0095, { bevel: 0.002, sideRep: 6, warp: (x, h) => h + ((x + 0.028) / 0.056) ** 2 * 0.007 });
      geo.translate(0.028, -0.0048, -bl / 2);
      const g = new THREE.Group();
      g.position.set(0, 0.003, zc);
      g.rotation.z = s > 0 ? Math.PI / 2 - 0.42 : Math.PI / 2 + 0.42;
      g.scale.y = -s;
      S.food.add(g);
      const m = mesh(lumpy(geo, 0.0008, 60, 5 + s), [crumb, crumb, crust], g);
      cuttable(cut, m, inside);
    }
  } else {
    for (const s of [-1, 1]) bunHalf(S.food, { rx: brx, ry: bry, rz: bl / 2, side: s, a: p.open ?? 0.28, mat: crust, crumb, zc, seed: 3 + s }).forEach((m) => cuttable(cut, m, inside));
  }
  // Salsiccia: capsula leggermente arcuata (aperta a libro per il choripán)
  const sg = new THREE.CapsuleGeometry(sr, sl - sr * 2, 8, 16);
  sg.rotateX(Math.PI / 2);
  const sp = sg.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const z = sp.getZ(i) / (sl / 2);
    sp.setY(i, sp.getY(i) + (1 - z * z) * (p.bend ?? 0.004));
    if (p.butterfly) { sp.setX(i, sp.getX(i) * 1.7); sp.setY(i, sp.getY(i) * 0.62); }
  }
  const sy = p.slice ? 0.031 : bry * 1.25;
  const sm = mesh(smooth(sg), MAT.sausage(p.sCol ?? 0xa4502c), S.food, 0, sy, zc);
  if (p.grill) sm.material.map = detailMap('grill');
  cuttable(cut, sm, p.sIn ?? 0xd68a6a);
  const yTop = sy + sr * (p.butterfly ? 0.6 : 0.95);
  (p.sauces || []).forEach((s, i) => {
    if (s === 'onions' || s === 'relish' || s === 'chimichurri' || s === 'pickles') {
      const mat = s === 'onions' ? MAT.fried(0xb57a3a) : s === 'relish' ? MAT.sauce(0xc0402a) : s === 'pickles' ? MAT.veg(0x7a8a2a) : MAT.sauce(0x3f6a1e);
      cuttable(cut, lumps(S.food, { n: 12, r: s === 'onions' ? 0.0045 : 0.004, rx: 0.012, rz: sl * 0.42, y: yTop + 0.002, mat, squash: 0.45, tilt: 0.3, seed: 31 + i, z: zc }), 'thin');
      return;
    }
    const col = { mustard: 0xd9a51e, ketchup: 0xb8241a, mayo: 0xf4ecd0, remoulade: 0xe8d27a, curry: 0xc0582a }[s] ?? 0xd9a51e;
    cuttable(cut, zigzag(S.food, { z0: zc - sl * 0.42, z1: zc + sl * 0.42, y: yTop + 0.0015 + i * 0.0018, amp: 0.008, n: 6 + i, mat: MAT.sauce(col), x: (i - 0.5) * 0.002 }), col);
  });
  const bb = localBox(S.food);
  place(S, 'fist', { zg: zc - bl * 0.18, yc: (bb.min.y + bb.max.y) * 0.5, r: (bb.max.x - bb.min.x) * 0.5 });
  S.root.userData.eat = biteRig(S, cut, { len, W: brx * 2.4, yc: sy, bites: p.bites ?? 5, cycle: 2.4, minZ: zc - bl * 0.12, R0: 0.022 });
  return S.root;
}

/** Piadine arrotolate (burrito, dürüm, shawarma, falafel, pita gyros): sfoglia, ripieno, carta o stagnola. */
function buildWrap(p) {
  const S = shell(), cut = new Cutter(S.food);
  const len = p.len ?? 0.19, r0 = p.r ?? 0.03, r1 = p.rTop ?? r0;
  const N = 18, prof = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    let r = r0 + (r1 - r0) * t;
    if (t < 0.12) r *= Math.sqrt(Math.max(0.02, t / 0.12)) * 0.6 + 0.4 * (t / 0.12);
    prof.push([r * (1 + Math.sin(t * 19) * 0.012), t * len]);
  }
  const body = lathe(prof, 30);
  lumpy(body, r0 * 0.03, 40, p.seed || 11);
  body.rotateX(Math.PI / 2); // asse lungo z: fondo chiuso in z = 0, bocca in z = len
  const tortilla = MAT.tortilla(p.wrapCol ?? 0xe9d3a0);
  if (p.pita) { tortilla.map = detailMap('crust'); tortilla.roughness = 0.75; }
  cuttable(cut, mesh(body, tortilla, S.food, 0, r0, 0), p.wrapIn ?? 0xf2e6c4);
  // Ripieno interno (la sezione del morso mostra i pezzetti) e ripieno che affiora alla bocca
  const mix = fm(0xffffff, { map: colorMap('mix_' + (p.mix || 'kebab')), rough: 0.55, cc: 0.25, ccr: 0.4 });
  const core = new THREE.CylinderGeometry(r1 * 0.9, r0 * 0.86, len * 0.94, 26, 1);
  core.rotateX(Math.PI / 2);
  cuttable(cut, mesh(core, mix, S.food, 0, r0, len * 0.5, false), 0xffffff, 1);
  const capG = ellipsoid(r1 * 1.8, r1 * 1.8, r1 * 0.7);
  lumpy(capG, r1 * 0.1, 30, 4);
  cuttable(cut, mesh(capG, mix, S.food, 0, r0, len - r1 * 0.12), 0xffffff, 1);
  // Pezzi che escono dalla bocca della piadina: carne, verdura, patatine, polpette, salsa
  if (p.fries) {
    const fg = [];
    for (let i = 0; i < 7; i++) {
      const g = new THREE.BoxGeometry(0.006, 0.006, 0.05);
      g.applyMatrix4(new THREE.Matrix4().compose(V3((i % 3 - 1) * r1 * 0.45 + Math.sin(i) * 0.004, r0 + ((i % 2) - 0.5) * r1 * 0.6, len + 0.004),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(i * 2.1) * 0.35, Math.cos(i * 1.7) * 0.35, 0)), V3(1, 1, 1)));
      fg.push(g);
    }
    cuttable(cut, mesh(mergeGeos(fg), MAT.fried(0xe8b44a), S.food), 0xf6e2a0);
  }
  if (p.balls) cuttable(cut, lumps(S.food, { n: 3, r: 0.012, rx: r1 * 0.5, rz: 0.004, y: r0 - 0.004, mat: MAT.fried(0x6f4a1e), squash: 0.9, seed: 41, z: len - 0.004 }), 0x7a8a3a);
  cuttable(cut, lumps(S.food, { n: 5, r: 0.007, rx: r1 * 0.6, rz: 0.004, y: r0 - 0.005, mat: MAT.meat(p.meatCol ?? 0x8a5230, true), squash: 0.7, seed: 42, z: len }), 0xa06a42);
  if (p.leaf !== false) cuttable(cut, lumps(S.food, { n: 3, r: 0.009, rx: r1 * 0.55, rz: 0.003, y: r0 + r1 * 0.2, mat: MAT.leaf(0x6fae3a), squash: 0.2, tilt: 0.6, seed: 43, z: len + 0.002 }), 'thin');
  if (p.sauce) cuttable(cut, lumps(S.food, { n: 3, r: 0.008, rx: r1 * 0.4, rz: 0.003, y: r0 + r1 * 0.1, mat: MAT.sauce(p.sauce), squash: 0.5, seed: 44, z: len + 0.003 }), p.sauce);
  // Carta o stagnola fino a metà, bordo tagliato in obliquo e stropicciato
  const wl = len * (p.wrapTo ?? 0.55), wr = r0 * 1.06;
  const wg = new THREE.CylinderGeometry((r0 + ((r1 - r0) * wl) / len) * 1.085, wr, wl, 32, 6, true);
  const wp = wg.attributes.position;
  for (let i = 0; i < wp.count; i++) {
    const x = wp.getX(i), y = wp.getY(i), z = wp.getZ(i), a = Math.atan2(z, x), t = (y + wl / 2) / wl;
    const k = 1 + noise3(x * 70, y * 70, z * 70, 9) * (p.foil ? 0.06 : 0.03);
    wp.setX(i, x * k); wp.setZ(i, z * k);
    if (t > 0.99) wp.setY(i, y + Math.cos(a) * wl * 0.16 + noise3(a * 3, 0, 0, 2) * 0.004);
  }
  wg.rotateX(Math.PI / 2);
  mesh(smooth(wg), p.foil ? MAT.foil() : MAT.paper(p.paper || 'plain', p.paperCol || 'c53030'), S.food, 0, r0, wl / 2 - 0.004);
  place(S, 'fist', { zg: wl * 0.45, yc: r0, r: wr });
  S.root.userData.eat = biteRig(S, cut, { len: len + 0.01, W: r1 * 2, yc: r0, bites: p.bites ?? 5, cycle: 2.5, minZ: wl + 0.012, R0: 0.024 });
  return S.root;
}

/** Pane farcito a tasca (döner nel pane, ćevapi nella lepinja): due metà aperte e ripieno abbondante. */
function buildPocket(p) {
  const S = shell(), cut = new Cutter(S.food);
  const len = p.len ?? 0.17, rx = p.W ?? 0.036, ry = p.H ?? 0.03, zc = len / 2;
  const { crust, crumb, inside } = breadMats({ bread: p.bread ?? 0xd8a65e, crumb: 0xf4e6c8, sheen: 0.3 });
  for (const s of [-1, 1]) bunHalf(S.food, { rx, ry, rz: len / 2, side: s, a: p.open ?? 0.42, mat: crust, crumb, zc, seed: 5 + s }).forEach((m) => cuttable(cut, m, inside));
  const fy = ry * 1.25;
  if (p.cevapi) {
    const cg = [];
    for (let i = 0; i < 5; i++) {
      const g = new THREE.CapsuleGeometry(0.0085, 0.05, 6, 12);
      g.rotateX(Math.PI / 2);
      lumpy(g, 0.0008, 120, 50 + i);
      g.translate(((i % 3) - 1) * 0.011, fy + (i > 2 ? 0.012 : 0), zc + (i % 2 ? 0.035 : -0.03) + i * 0.004);
      cg.push(g);
    }
    cuttable(cut, mesh(mergeGeos(cg), MAT.meat(0x6a3a22, true), S.food), 0x8a5a3a);
  } else {
    cuttable(cut, lumps(S.food, { n: 16, r: 0.009, rx: rx * 0.55, rz: len * 0.38, y: fy, mat: MAT.meat(p.meatCol ?? 0x8a5230, true), squash: 0.55, seed: 61, z: zc }), 0xa06a42);
  }
  if (p.cevapi) {
    // Ćevapi: cipolla tritata e un cucchiaio di kajmak, la carne resta in vista
    cuttable(cut, lumps(S.food, { n: 26, r: 0.003, rx: rx * 0.42, rz: len * 0.27, y: fy + 0.0135, mat: MAT.veg(0xf6f1e8), squash: 0.6, tilt: 0.6, seed: 64, z: zc }), 'thin');
    cuttable(cut, lumps(S.food, { n: 4, r: 0.0085, rx: rx * 0.22, rz: len * 0.1, y: fy + 0.0175, mat: MAT.cream(0xf8f1de), squash: 0.6, seed: 65, z: zc + len * 0.1 }), 0xf8f2e2);
  } else {
    const lt = lettuce(S.food, { rx: rx * 0.7, rz: len * 0.45, y: fy + 0.014, seed: 62, z: zc });
    lt.rotation.z = 0.2;
    cuttable(cut, lt, 'thin');
    cuttable(cut, lumps(S.food, { n: 7, r: 0.007, rx: rx * 0.5, rz: len * 0.4, y: fy + 0.016, mat: MAT.veg(0xd9382a), squash: 0.6, seed: 63, z: zc }), 0xe0503a);
    cuttable(cut, lumps(S.food, { n: 10, r: 0.0045, rx: rx * 0.55, rz: len * 0.42, y: fy + 0.02, mat: MAT.veg(0xe6d8f0), squash: 0.4, tilt: 0.3, seed: 64, z: zc }), 'thin');
  }
  if (p.sauce) cuttable(cut, zigzag(S.food, { z0: zc - len * 0.38, z1: zc + len * 0.38, y: fy + 0.024, amp: 0.012, n: 5, r: 0.003, mat: MAT.sauce(p.sauce) }), p.sauce);
  const bb = localBox(S.food);
  place(S, 'fist', { zg: zc - len * 0.2, yc: (bb.min.y + bb.max.y) * 0.5, r: (bb.max.x - bb.min.x) * 0.5 });
  S.root.userData.eat = biteRig(S, cut, { len, W: rx * 2.6, yc: fy, bites: p.bites ?? 5, cycle: 2.5, minZ: zc - len * 0.1, R0: 0.026 });
  return S.root;
}

/** Materiale della faccia di sopra di un cibo piatto (topH cambia il rilievo: squame del taiyaki). */
function flatTop(p) {
  if (p.topMap) return fm(0xffffff, { map: colorMap(p.topMap), height: p.topH || 'hcrust', bump: p.topBump ?? 0.6, rough: p.topRough ?? 0.5, cc: p.topCc ?? 0.35, ccr: 0.3 });
  const m = flatTopBase(p);
  if (p.topH && pbrDetail().bump) { m.bumpMap = heightTex(p.topH); m.bumpScale = p.topBump ?? 1.5; }
  return m;
}
function flatTopBase(p) {
  switch (p.top) {
    case 'pastry': return MAT.pastry(p.col ?? 0xd59a48);
    case 'fried': return MAT.fried(p.col ?? 0xd9a44a);
    case 'glaze': return MAT.glaze(p.col ?? 0x6a3a1e);
    case 'waffle': return fm(p.col ?? 0xd4a25a, { detail: 'crust', height: 'hwaffle', bump: 3, rough: 0.6, sheen: 0.3 });
    case 'cream': return MAT.cream(p.col ?? 0xfaf2e0);
    case 'tortilla': return MAT.tortilla(p.col ?? 0xe8c47a);
    case 'cheese': return MAT.cheese(p.col ?? 0xf2c84b);
    default: return MAT.bread(p.col ?? 0xd9a456, 0.3);
  }
}

/** Cibi piatti (tranci, focacce, piadine piegate, torte, dolci): lastra con sopra, sotto e bordo diversi. */
function buildFlat(p) {
  const S = shell(), cut = new Cutter(S.food);
  const t = p.t ?? 0.018;
  const geo = slab3(SHAPES[p.shape || 'rect'](p), t, Math.min(t * 0.3, p.bevel ?? 0.005), p.sideRep ?? 10);
  if (p.puff) lumpy(geo, p.puff, 70, p.seed || 3);
  if (p.dome) {
    // Bombatura (piadina piegata, panzerotto, tramezzino): il centro più alto dei bordi
    geo.computeBoundingBox();
    const bb = geo.boundingBox, cx = (bb.max.x + bb.min.x) / 2, cz = (bb.max.z + bb.min.z) / 2, hx = (bb.max.x - bb.min.x) / 2, hz = (bb.max.z - bb.min.z) / 2;
    const gp = geo.attributes.position;
    for (let i = 0; i < gp.count; i++) {
      const u = (gp.getX(i) - cx) / hx, v = (gp.getZ(i) - cz) / hz, k = Math.max(0, 1 - u * u * 0.8 - v * v * 0.8);
      gp.setY(i, gp.getY(i) * (1 + p.dome * k));
    }
    smooth(geo);
  }
  const top = flatTop(p);
  const side = p.sideMap ? fm(0xffffff, { map: colorMap(p.sideMap), rough: 0.55, cc: 0.2 })
    : p.sideMix ? fm(0xffffff, { map: colorMap('mix_' + p.sideMix), rough: 0.6 })
    : p.sideTop || ['waffle', 'glaze', 'tortilla', 'pastry', 'fried', 'cheese'].includes(p.top) ? top
    : MAT.bread(p.sideCol ?? p.col ?? 0xc98a46, 0.25);
  const bottom = p.botTop || ['tortilla', 'waffle', 'fried'].includes(p.top) ? top : MAT.bread(p.botCol ?? 0xb97a3a, 0.2);
  const m = mesh(geo, [top, bottom, side], S.food, 0, t / 2, 0);
  cuttable(cut, m, p.inside ?? 0xf1dfb8, p.insideMap ?? 0);
  const len = p.l ?? p.w ?? 0.1, wide = shapeWidth(p);
  // Cornicione, zucchero a velo, condimento sopra, carta attorno al fondo
  if (p.rim) {
    const pts = backEdge(p).map(([x, z]) => V3(x, t * 0.78, z + t * 0.4));
    const ring = p.shape === 'disk', rim = tube(pts, (u) => t * 0.5 * (ring ? 1 + 0.12 * Math.sin(u * 40) : Math.min(1, 0.55 + Math.sin(u * Math.PI) * 0.6)), ring ? 90 : 40, 12, ring);
    lumpy(rim, 0.0012, 80, 6);
    cuttable(cut, mesh(rim, MAT.bread(p.rimCol ?? 0xc98a3e, 0.25), S.food), 0xf1dfb8);
  }
  if (p.dusted) cuttable(cut, dust(S.food, geo, m.position, 1.004), 'thin');
  if (p.topping) {
    const tp = p.topping;
    const mat = tp.glaze ? MAT.glaze(tp.col) : tp.cream ? MAT.cream(tp.col) : tp.leaf ? MAT.leaf(tp.col) : MAT.veg(tp.col);
    cuttable(cut, lumps(S.food, { n: tp.n ?? 8, r: tp.r ?? 0.006, rx: wide * 0.32, rz: len * 0.32, y: t * (1 + (p.dome || 0) * 0.6) + 0.001, mat, squash: tp.squash ?? 0.4, tilt: 0.3, seed: 71, z: len * 0.5 }), tp.inside ?? 'thin');
  }
  if (p.paperBack) {
    // Carta sotto il fondo con i bordi rialzati: tiene in mano tranci, portafoglio e lángos senza ungersi
    const pl = len * 0.44;
    paperTray(S.food, { w: wide * 1.06, l: pl, h: t * 1.25, taper: p.shape === 'wedge' ? 0.42 : 0, mat: MAT.paper(p.paperBack, p.paperCol || 'c53030'), y: -0.0008, z: -0.006 });
  }
  const bb = localBox(S.food);
  place(S, 'palm', { zg: len * (p.grip ?? 0.22), y0: bb.min.y });
  S.root.userData.eat = biteRig(S, cut, { len, W: wide, yc: t * 0.5, bites: p.bites ?? 4, cycle: p.cycle ?? 2.4, minZ: len * (p.keep ?? 0.16), R0: p.R0 ?? 0.027 });
  return S.root;
}

/** Crêpe a cono (Nutella, galette): sfoglia sottile piegata, ripieno alla bocca, cono di carta. */
function buildCone(p) {
  const S = shell(), cut = new Cutter(S.food);
  const len = p.len ?? 0.16, rT = p.r ?? 0.042;
  const prof = [];
  for (let i = 0; i <= 12; i++) { const t = i / 12; prof.push([0.003 + rT * Math.pow(t, 0.85), t * len]); }
  const body = lathe(prof, 32);
  lumpy(body, 0.0012, 45, 21);
  body.rotateX(Math.PI / 2);
  const crepe = MAT.tortilla(p.col ?? 0xe0b070), dough = p.doughIn ?? 0xf0d6a0;
  const bm = cuttable(cut, mesh(body, crepe, S.food, 0, rT, 0), dough);
  // Sfoglie arrotolate: coni uno dentro l'altro, pasta e ripieno alternati (si vedono nel morso)
  const fillMat = () => (p.mixFill ? fm(0xffffff, { map: colorMap('mix_' + p.mixFill), rough: 0.5, cc: 0.2 }) : MAT.glaze(p.fill ?? 0x4a2614));
  [0.89, 0.74, 0.65, 0.46, 0.36].forEach((k, i) => {
    const g = lathe(prof.filter((_, j) => j % 3 === 0).map(([r, y]) => [r * k, y * 0.99]), 24), full = i % 2 === 0;
    g.rotateX(Math.PI / 2);
    cuttable(cut, mesh(g, full ? fillMat() : crepe, S.food, 0, rT, 0, false), full ? p.fillIn ?? 0x4a2614 : dough, full && p.mixFill ? 1 : 0);
  });
  // Piega della crêpe: un lembo esterno su metà del giro, sfalsato
  const flap = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r * 1.035, y)), 18, 0, Math.PI * 0.9);
  lumpy(flap, 0.0012, 50, 22);
  flap.rotateX(Math.PI / 2);
  const fl = mesh(flap, crepe, S.food, 0, rT, -0.002);
  fl.rotation.z = 0.5;
  fl.scale.set(1, 1, 0.96);
  cuttable(cut, fl, 'thin');
  const capG = ellipsoid(rT * 1.8, rT * 1.8, rT * 0.55);
  lumpy(capG, rT * 0.06, 40, 7);
  cuttable(cut, mesh(capG, fillMat(), S.food, 0, rT, len - rT * 0.15), p.fillIn ?? 0x4a2614, p.mixFill ? 1 : 0);
  if (p.dusted) cuttable(cut, dust(S.food, body, bm.position, 1.01), 'thin');
  // Cono di carta a righe attorno alla punta
  const pp = [];
  for (let i = 0; i <= 8; i++) { const t = i / 8; pp.push([0.004 + rT * 0.67 * Math.pow(t, 0.85), t * len * 0.55]); }
  const paper = lathe(pp, 28);
  paper.rotateX(Math.PI / 2);
  mesh(paper, MAT.paper('stripe', p.paperCol || '2a6fb3'), S.food, 0, rT, -0.003);
  place(S, 'fist', { zg: len * 0.3, yc: rT, r: rT * 0.42 });
  S.root.userData.eat = biteRig(S, cut, { len, W: rT * 2, yc: rT, bites: p.bites ?? 4, cycle: 2.3, minZ: len * 0.52, R0: 0.026 });
  return S.root;
}

/** Taco: tortilla di mais piegata a U con carne, cipolla, coriandolo, salsa e lime. */
function buildTaco(p) {
  const S = shell(), cut = new Cutter(S.food);
  const R = p.R ?? 0.072, bend = 0.028, len = R * 2;
  // Disco a corone (si piega senza triangoli che attraversano la U): x = traverso, y = lungo il taco
  const geo = new THREE.RingGeometry(0.0006, R, 48, 14);
  const gp = geo.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), y = gp.getY(i), th = x / (bend * 1.25);
    gp.setXYZ(i, Math.sin(th) * bend, bend - Math.cos(th) * bend, y + R);
  }
  lumpy(geo, 0.0008, 90, 13);
  cuttable(cut, mesh(geo, MAT.tortilla(p.col ?? 0xe8c06a), S.food, 0, 0.0014, 0), 'thin');
  // Ripieno che riempie la U, pezzi di carne, cipolla, coriandolo e salsa sopra
  const coreG = ellipsoid(bend * 1.45, bend * 1.05, R * 1.55);
  lumpy(coreG, 0.002, 60, 14);
  cuttable(cut, mesh(coreG, fm(0xffffff, { map: colorMap('mix_taco'), rough: 0.55, cc: 0.25 }), S.food, 0, bend * 0.62, R), 0xffffff, 1);
  const fy = bend * 1.02;
  cuttable(cut, lumps(S.food, { n: 14, r: 0.0075, rx: bend * 0.5, rz: R * 0.72, y: fy, mat: MAT.meat(p.meatCol ?? 0x7a3e22, true), squash: 0.7, seed: 81, z: R }), 0x8d4a28);
  cuttable(cut, lumps(S.food, { n: 12, r: 0.0035, rx: bend * 0.5, rz: R * 0.72, y: fy + 0.006, mat: MAT.veg(0xf2efe6), squash: 0.8, seed: 82, z: R }), 'thin');
  cuttable(cut, lumps(S.food, { n: 14, r: 0.003, rx: bend * 0.55, rz: R * 0.75, y: fy + 0.009, mat: MAT.leaf(0x3f7a2a), squash: 0.2, tilt: 0.4, seed: 83, z: R }), 'thin');
  cuttable(cut, lumps(S.food, { n: 5, r: 0.006, rx: bend * 0.4, rz: R * 0.6, y: fy + 0.01, mat: MAT.sauce(0xc9321e), squash: 0.4, tilt: 0.2, seed: 84, z: R }), 0xc9321e);
  const lime = mesh(new THREE.SphereGeometry(0.011, 16, 10, 0, Math.PI), MAT.veg(0x6a9a2a), S.food, 0.01, fy + 0.008, R * 0.45);
  lime.rotation.set(0.4, 0.3, 0);
  cuttable(cut, lime, 0xb8d870);
  const bb = localBox(S.food);
  place(S, 'fist', { zg: R * 0.62, yc: (bb.min.y + bb.max.y) * 0.5, r: (bb.max.x - bb.min.x) * 0.5 });
  S.root.userData.eat = biteRig(S, cut, { len, W: bend * 2, yc: fy, bites: p.bites ?? 4, cycle: 2.3, minZ: R * 0.5, R0: 0.024 });
  return S.root;
}

/* ---------------------------------------------------------------------------------------------------------------
   Altre mappe: squame del taiyaki, crema bruciata della pastel de nata, estremità del sausage roll, mais grigliato,
   ripieni di ricotta, ragù e supplì
   --------------------------------------------------------------------------------------------------------------- */
function mixDrawer(pal, n = 220) {
  return (g, w, h, rnd) => {
    fill(g, w, h, pal[0]);
    for (let i = 0; i < n; i++) {
      g.fillStyle = pal[(rnd() * pal.length) | 0];
      const x = rnd() * w, y = rnd() * h, r = 2 + rnd() * 7;
      g.beginPath();
      g.ellipse(x, y, r, r * (0.4 + rnd() * 0.6), rnd() * Math.PI, 0, TAU);
      g.fill();
    }
    blobs(g, w, h, rnd, 24, 6, 16, '0,0,0', 0.12);
  };
}
COLOR.mix_ricotta = mixDrawer(['#f6ecd6', '#f1e2c4', '#fbf4e4', '#e8902e', '#f6ecd6', '#f3e6cc'], 140);
COLOR.mix_ragu = mixDrawer(['#8a3a1e', '#a04a26', '#6a2a14', '#4f8a2a', '#c06030']);
COLOR.mix_suppli = mixDrawer(['#d0602e', '#c8502a', '#e07a4a', '#b84422', '#f2e6d0']);
COLOR.nata = (g, w, h, rnd) => {
  fill(g, w, h, '#f1c452');
  blobs(g, w, h, rnd, 20, 12, 34, '252,220,128', 0.55);
  blobs(g, w, h, rnd, 30, 8, 26, '120,56,16', 0.72);
  blobs(g, w, h, rnd, 16, 4, 12, '48,20,6', 0.85);
  dots(g, w, h, rnd, 140, 0.8, 2, '90,40,12', 0.5);
};
COLOR.logEnd = (g, w, h, rnd) => {
  const cx = w / 2, cy = h / 2;
  const gr = g.createRadialGradient(cx, cy, 0, cx, cy, w / 2);
  gr.addColorStop(0, '#b4705a'); gr.addColorStop(0.66, '#a8664e'); gr.addColorStop(0.72, '#e4bc7c');
  gr.addColorStop(0.92, '#f0d49c'); gr.addColorStop(1, '#c88a40');
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 220; i++) {
    const a = rnd() * TAU, d = Math.sqrt(rnd()) * w * 0.31;
    g.fillStyle = rnd() < 0.5 ? 'rgba(220,170,140,0.55)' : 'rgba(110,50,30,0.5)';
    g.beginPath(); g.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 1 + rnd() * 2.5, 0, TAU); g.fill();
  }
  g.lineWidth = 1.2;
  for (let k = 0; k < 7; k++) {
    g.strokeStyle = `rgba(150,92,34,${0.25 + rnd() * 0.2})`;
    g.beginPath(); g.arc(cx, cy, (w / 2) * (0.74 + k * 0.035), 0, TAU); g.stroke();
  }
};
COLOR.cornGrill = (g, w, h, rnd) => {
  COLOR.corn(g, w, h, rnd);
  blobs(g, w, h, rnd, 26, 8, 22, '70,34,8', 0.7);
  blobs(g, w, h, rnd, 14, 4, 10, '24,12,2', 0.8);
};
HEIGHT.hscale = (g, w, h) => {
  fill(g, w, h, '#505050');
  const c = w / 8;
  for (let j = -1; j <= 11; j++) {
    for (let i = -1; i <= 8; i++) {
      const x = (i + (j % 2 ? 0.5 : 0)) * c, y = j * c * 0.8;
      const gr = g.createRadialGradient(x, y - c * 0.15, c * 0.1, x, y, c * 0.62);
      gr.addColorStop(0, 'rgba(255,255,255,0.85)');
      gr.addColorStop(0.75, 'rgba(200,200,200,0.5)');
      gr.addColorStop(1, 'rgba(0,0,0,0.65)');
      g.fillStyle = gr;
      g.beginPath(); g.arc(x, y, c * 0.62, 0, Math.PI); g.closePath(); g.fill();
    }
  }
};

/** Losanga con le punte (pastizzi) e pesce (taiyaki, testa verso il morso). */
SHAPES.diamond = (o) => {
  const s = new THREE.Shape(), n = 26, w = o.w, l = o.l;
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = (w / 2) * Math.pow(Math.sin(Math.PI * t), 0.8);
    if (i === 0) s.moveTo(x, t * l); else s.lineTo(x, t * l);
  }
  for (let i = n - 1; i >= 1; i--) { const t = i / n; s.lineTo(-(w / 2) * Math.pow(Math.sin(Math.PI * t), 0.8), t * l); }
  s.closePath();
  return s;
};
SHAPES.fish = (o) => { // solo il corpo: la coda è un pezzo a parte (tailShape)
  const s = new THREE.Shape(), z0 = o.l * 0.22;
  s.absellipse(0, (o.l + z0) / 2, o.w / 2, (o.l - z0) / 2, 0, TAU, false);
  return s;
};
/** Coda del taiyaki: attaccatura larga a z = l, ventaglio con l'incavo a z = 0. */
function tailShape(w, l) {
  const s = new THREE.Shape(), a = w * 0.24;
  s.moveTo(a, l);
  s.quadraticCurveTo(a * 0.9, l * 0.55, w * 0.42, l * 0.22);
  s.quadraticCurveTo(w * 0.56, l * 0.04, w * 0.4, 0);
  s.quadraticCurveTo(w * 0.16, l * 0.02, 0, l * 0.24);
  s.quadraticCurveTo(-w * 0.16, l * 0.02, -w * 0.4, 0);
  s.quadraticCurveTo(-w * 0.56, l * 0.04, -w * 0.42, l * 0.22);
  s.quadraticCurveTo(-a * 0.9, l * 0.55, -a, l);
  s.closePath();
  return s;
}

/* ---------------------------------------------------------------------------------------------------------------
   Aiuti per questa parte: tubo con il raggio che dipende anche dall'angolo, veli lungo le normali, granelle
   --------------------------------------------------------------------------------------------------------------- */
/** Come tube(), ma radius(t, a) riceve anche l'angolo attorno alla curva (spirali, scanalature). */
function tubeA(pts, radius, tSeg = 60, rSeg = 20) {
  const curve = new THREE.CatmullRomCurve3(pts);
  const frames = curve.computeFrenetFrames(tSeg, false);
  const pos = [], uv = [], idx = [];
  const P = new THREE.Vector3(), N = new THREE.Vector3();
  for (let i = 0; i <= tSeg; i++) {
    const t = i / tSeg;
    curve.getPointAt(t, P);
    for (let j = 0; j <= rSeg; j++) {
      const a = (j / rSeg) * TAU, r = radius(t, a);
      N.copy(frames.normals[i]).multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i], Math.sin(a)).normalize();
      pos.push(P.x + N.x * r, P.y + N.y * r, P.z + N.z * r);
      uv.push(j / rSeg, t * 4);
    }
  }
  for (let i = 0; i < tSeg; i++) {
    for (let j = 0; j < rSeg; j++) {
      const a = i * (rSeg + 1) + j, b = a + rSeg + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1); // facce verso l'esterno
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return smooth(geo);
}

/**
 * Velo sopra una superficie (zucchero, cannella, spezie, maionese): copia della geometria spostata lungo le normali.
 * keep(x, y, z, nx, ny, nz) sceglie i vertici coperti (un triangolo resta se lo sono tutti e tre).
 */
function coat(parent, geo, at, { d = 0.0006, mat = MAT.sugar(), keep = null } = {}) {
  const src = geo.index ? geo.toNonIndexed() : geo;
  const p = src.attributes.position, n = src.attributes.normal, u = src.attributes.uv;
  const P = [], N = [], U = [];
  for (let t = 0; t < p.count; t += 3) {
    let ok = true;
    if (keep) for (let j = 0; j < 3 && ok; j++) ok = keep(p.getX(t + j), p.getY(t + j), p.getZ(t + j), n.getX(t + j), n.getY(t + j), n.getZ(t + j));
    if (!ok) continue;
    for (let j = 0; j < 3; j++) {
      const i = t + j;
      P.push(p.getX(i) + n.getX(i) * d, p.getY(i) + n.getY(i) * d, p.getZ(i) + n.getZ(i) * d);
      N.push(n.getX(i), n.getY(i), n.getZ(i));
      U.push(u ? u.getX(i) * 3 : 0, u ? u.getY(i) * 3 : 0);
    }
  }
  if (src !== geo) src.dispose();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  return mesh(g, mat, parent, at.x, at.y, at.z, false);
}
/** Spezie o zucchero colorati: la mappa dello zucchero a velo nel colore dato. */
function spiceMat(c, opacity = 1) {
  const m = MAT.sugar();
  m.color.set(c);
  m.opacity = opacity;
  return m;
}

/** Granella (zucchero in granella, sale grosso, formaggio sbriciolato): at(rnd, P) mette ogni pezzetto (false = salta). */
function sprinkle(parent, { n, r, at, mat, seed = 9, squash = 0.8, box = false, shadow = false }) {
  const rnd = prng(seed * 6151), geos = [];
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), Sc = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const rr = r * (0.6 + rnd() * 0.8);
    if (at(rnd, P) === false) continue;
    const g = box ? new THREE.BoxGeometry(rr * 1.6, rr * 1.3, rr * 1.5) : new THREE.IcosahedronGeometry(rr, 0);
    E.set(rnd() * TAU, rnd() * TAU, rnd() * TAU);
    Sc.set(1, squash, 1);
    g.applyMatrix4(M.compose(P, Q.setFromEuler(E), Sc));
    geos.push(g);
  }
  if (!geos.length) geos.push(new THREE.IcosahedronGeometry(0.0001, 0));
  return mesh(mergeGeos(geos), mat, parent, 0, 0, 0, shadow);
}

/** UV piane viste dall'alto (crema della pastel de nata): la mappa copre il disco di raggio R. */
function planarUV(geo, R) {
  const p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (2 * R) + 0.5, p.getZ(i) / (2 * R) + 0.5);
  return geo;
}

/** Profilo ruotato attorno all'asse del morso (z): pts [raggio, z] dalla mano verso il morso. */
function latheZ(pts, seg = 44) {
  const g = lathe(pts, seg);
  g.rotateX(Math.PI / 2);
  return g;
}

/* ---------------------------------------------------------------------------------------------------------------
   Tondi e ovali (arancine, supplì, pirozhki, bignè, babà)
   --------------------------------------------------------------------------------------------------------------- */
/** Profili (raggio relativo per t da 0, lato della mano, a 1, lato del morso). */
const PROFILES = {
  pear: (t) => (t < 0.42 ? Math.sqrt(Math.max(0, 1 - ((0.42 - t) / 0.42) ** 2)) : Math.pow(Math.max(0, 1 - ((t - 0.42) / 0.58) ** 1.8), 0.72)),
  ball: (t) => Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)),
  egg: (t) => Math.pow(Math.max(0, 1 - Math.abs(2 * t - 1) ** 2.6), 1 / 2.6),
};
function profilePts(fn, R, len, n = 32) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = 0.5 - 0.5 * Math.cos((i / n) * Math.PI); // punti più fitti verso le estremità
    pts.push([R * fn(t), t * len]);
  }
  return pts;
}

function buildBall(p) {
  const S = shell(), cut = new Cutter(S.food);
  const len = p.len ?? 0.08, R = p.R ?? len * 0.4, sq = p.squash ?? 1;
  const pts = p.prof ? p.prof.map(([r, z]) => [r * R, z * len]) : profilePts(PROFILES[p.shape || 'ball'], R, len);
  const floorY = -R * sq * 0.5;
  // k < 1: copia più piccola dentro la prima (ripieni)
  const mk = (k) => {
    const g = latheZ(pts.map(([r, z]) => [r * k, len / 2 + (z - len / 2) * k]), 44);
    if (sq !== 1) g.scale(1, sq, 1);
    if (p.flat) flatBottom(g, p.flat, floorY * k);
    return g;
  };
  const geo = mk(1);
  if (p.lump) lumpy(geo, p.lump, (p.lumpF ?? 0.9) / R, p.seed || 3);
  const body = cuttable(cut, mesh(geo, p.mat ? p.mat() : MAT.fried(p.col ?? 0xd9963a), S.food), p.inside ?? 0xf0d890);
  for (const c of [p.core, p.heart]) {
    if (!c) continue;
    const mat = c.map ? fm(0xffffff, { map: colorMap(c.map), rough: c.rough ?? 0.6, cc: c.cc ?? 0.2, ccr: 0.4 })
      : fm(c.col, { detail: 'cream', rough: c.rough ?? 0.5, cc: c.cc ?? 0.3, ccr: 0.3 });
    cuttable(cut, mesh(mk(c.k), mat, S.food, 0, 0, 0, false), c.map ? 0xffffff : c.col, c.map ? 1 : 0);
  }
  if (p.peas) {
    // Piselli nel ragù dell'arancina: si vedono nella sezione del morso
    cuttable(cut, sprinkle(S.food, { n: 9, r: 0.0034, mat: MAT.veg(0x5f9a2e), seed: 12, squash: 1, at: (rnd, P) => {
      const a = rnd() * TAU, d = Math.sqrt(rnd()) * R * 0.32;
      P.set(Math.cos(a) * d, Math.sin(a) * d * sq, len * (0.32 + rnd() * 0.3));
    } }), 0x86b84a);
  }
  if (p.seam) {
    // Cucitura del pirozhok: cordone pizzicato lungo la cima
    const prof = PROFILES[p.shape || 'ball'], sp = [];
    for (let i = 0; i <= 10; i++) { const t = 0.14 + (i / 10) * 0.72; sp.push(V3(Math.sin(t * 9) * 0.0012, R * prof(t) * sq * 0.96, t * len)); }
    cuttable(cut, mesh(tube(sp, (t) => 0.0034 * (0.65 + 0.35 * Math.abs(Math.sin(t * Math.PI * 9))) * Math.min(1, t * 8, (1 - t) * 8), 60, 10), body.material, S.food), p.inside ?? 0xf0d890);
  }
  if (p.glaze) {
    // Glassa sulla cima (bignè): calotta appena più grande del bignè, il bordo cola in gocce lungo la superficie
    const Rg = R * 1.035, cap = p.glaze.cap ?? 1.05;
    const gc = new THREE.SphereGeometry(Rg, 40, 14, 0, TAU, 0, cap);
    const gp = gc.attributes.position;
    for (let i = 0; i < gp.count; i++) {
      const x = gp.getX(i), y = gp.getY(i), z = gp.getZ(i), th = Math.acos(THREE.MathUtils.clamp(y / Rg, -1, 1));
      if (th < cap * 0.55) continue;
      const a = Math.atan2(z, x), k = (th - cap * 0.55) / (cap * 0.45);
      const th2 = th + k * Math.max(0, Math.sin(a * 5 + 1) + Math.sin(a * 8) * 0.5) * 0.22, s = Math.sin(th2) * Rg;
      gp.setXYZ(i, Math.cos(a) * s, Math.cos(th2) * Rg, Math.sin(a) * s);
    }
    if (sq !== 1) gc.scale(1, sq, 1);
    lumpy(gc, R * 0.02, 0.8 / R, 17);
    cuttable(cut, mesh(gc, MAT.glaze(p.glaze.col), S.food, 0, 0, len / 2), p.glaze.col);
  }
  if (p.dusted) cuttable(cut, coat(S.food, geo, body.position, { keep: (x, y, z, nx, ny) => ny > -0.1 }), 'thin');
  const bb = localBox(S.food), yc = (bb.min.y + bb.max.y) / 2;
  if (p.grip === 'palm') place(S, 'palm', { zg: len * (p.at ?? 0.3), y0: bb.min.y });
  else if (p.grip === 'fist') place(S, 'fist', { zg: len * (p.at ?? 0.25), yc, r: R * sq });
  else place(S, 'front', { yc, zmin: bb.min.z });
  S.root.userData.eat = biteRig(S, cut, { len, W: R * 2, yc, bites: p.bites ?? 3, cycle: p.cycle ?? 2.3, minZ: len * (p.keep ?? 0.25), R0: p.R0 ?? Math.min(0.026, R * 1.1) });
  return S.root;
}

/* ---------------------------------------------------------------------------------------------------------------
   Tortine (meat pie australiana, pastel de nata)
   --------------------------------------------------------------------------------------------------------------- */
function buildPie(p) {
  const S = shell(), cut = new Cutter(S.food);
  const R = p.R ?? 0.05, H = p.H ?? 0.034, zc = R * 1.03;
  const pastry = p.flaky
    ? fm(p.col ?? 0xd99a48, { detail: 'pastry', height: 'hpastry', bump: 1.6, rough: 0.48, cc: 0.35, ccr: 0.35 })
    : MAT.pastry(p.col ?? 0xc98a3e, 0.4);
  // Guscio aperto: fondo, parete svasata, bordo arrotondato e labbro interno (dentro c'è il ripieno)
  const prof = [[0.0001, 0], [R * 0.62, 0], [R * 0.8, 0.0015], [R * 0.9, H * 0.12], [R * 0.96, H * 0.5], [R * 1.0, H * 0.86],
    [R * 0.995, H * 0.97], [R * 0.95, H], [R * 0.9, H * 0.97], [R * 0.88, H * 0.88]];
  const sg = lathe(prof, 56);
  if (p.flaky) uvScale(sg, 6, 3);
  lumpy(sg, 0.0007, 90, 5);
  cuttable(cut, mesh(sg, pastry, S.food, 0, 0, zc), p.shellIn ?? 0xe8c48a);
  // Ripieno chiuso, appena più stretto del guscio, con la cima bombata
  const top = p.open ? H * 0.9 : H * 0.84, dome = p.dome ?? 0.003;
  const fp = [[0.0001, 0.002], [R * 0.82, 0.003], [R * 0.89, H * 0.3], [R * 0.89, top - 0.003], [R * 0.86, top], [R * 0.5, top + dome], [0.0001, top + dome * 1.2]];
  const fg = planarUV(lathe(fp, 48), R * 0.9);
  const filling = p.open ? fm(0xffffff, { map: colorMap('nata'), rough: 0.35, cc: 0.4, ccr: 0.3 }) : p.mix ? fm(0xffffff, { map: colorMap('mix_' + p.mix), rough: 0.4, cc: 0.5, ccr: 0.25 }) : MAT.sauce(p.fillCol ?? 0x6a3a1e);
  const fillM = cuttable(cut, mesh(fg, filling, S.food, 0, 0, zc, false), p.open ? 0xf2c95a : p.mix ? 0xffffff : p.fillCol ?? 0x6a3a1e, p.mix && !p.open ? 1 : 0);
  if (p.open && p.cinnamon) cuttable(cut, coat(S.food, fg, fillM.position, { d: 0.0004, mat: spiceMat(0x7a4a26, 0.85), keep: (x, y, z, nx, ny) => ny > 0.6 }), 'thin');
  if (!p.open) {
    // Coperchio di sfoglia bombato con il bordo pizzicato e la salsa al pomodoro
    const lh = p.lidH ?? 0.008, ang = 0.75, sy = lh / (1 - Math.cos(ang));
    const lid = new THREE.SphereGeometry(1, 48, 10, 0, TAU, 0, ang);
    lid.scale((R * 0.97) / Math.sin(ang), sy, (R * 0.97) / Math.sin(ang));
    lid.translate(0, H * 0.9 - sy * Math.cos(ang), 0);
    lumpy(lid, 0.0008, 80, 9);
    cuttable(cut, mesh(lid, pastry, S.food, 0, 0, zc), p.shellIn ?? 0xe8c48a);
    const rim = new THREE.TorusGeometry(R * 0.95, 0.0045, 10, 96);
    rim.rotateX(Math.PI / 2);
    const rp = rim.attributes.position;
    for (let i = 0; i < rp.count; i++) {
      const x = rp.getX(i), z = rp.getZ(i), a = Math.atan2(z, x), k = 1 - 0.035 * Math.abs(Math.sin(a * 24));
      rp.setXYZ(i, x * k, rp.getY(i), z * k);
    }
    cuttable(cut, mesh(smooth(rim), pastry, S.food, 0, H * 0.93, zc), p.shellIn ?? 0xe8c48a);
    if (p.sauce) cuttable(cut, lumps(S.food, { n: 4, r: 0.009, rx: R * 0.18, rz: R * 0.18, y: H * 0.9 + lh, mat: MAT.sauce(p.sauce), squash: 0.35, tilt: 0.2, seed: 31, z: zc }), p.sauce);
    // Sacchetto di carta attorno al dietro
    const bag = new THREE.CylinderGeometry(R * 1.07, R * 1.02, H * 1.15, 40, 3, true, Math.PI * 0.6, Math.PI * 0.8);
    const bp = bag.attributes.position;
    for (let i = 0; i < bp.count; i++) {
      const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i), k = 1 + noise3(x * 60, y * 60, z * 60, 4) * 0.03;
      bp.setXYZ(i, x * k, y + (y > 0 ? noise3(x * 90, 0, z * 90, 6) * 0.003 : 0), z * k);
    }
    mesh(smooth(bag), MAT.kraft(), S.food, 0, H * 0.5, zc);
  }
  const bb = localBox(S.food);
  place(S, 'palm', { zg: R * 0.7, y0: bb.min.y });
  S.root.userData.eat = biteRig(S, cut, { len: R * 2.06, W: R * 2, yc: H * 0.5, bites: p.bites ?? 3, cycle: 2.3, minZ: R * 0.45, R0: 0.027 });
  return S.root;
}

/* ---------------------------------------------------------------------------------------------------------------
   Sausage roll, girella alla cannella, sfogliatella
   --------------------------------------------------------------------------------------------------------------- */
function buildLog(p) {
  const S = shell(), cut = new Cutter(S.food);
  const len = p.len ?? 0.12, w = p.w ?? 0.044, h = p.h ?? 0.032;
  const flatten = (y) => (y < h * 0.3 ? h * 0.3 - (h * 0.3 - y) * 0.45 : y);
  const mkLog = (k, kl) => {
    const g = new THREE.CylinderGeometry(0.5, 0.5, 1, 44, 60, false);
    g.rotateX(Math.PI / 2);
    g.scale(w * k, h * k, len * kl);
    g.translate(0, h / 2, len / 2);
    const gp = g.attributes.position;
    for (let i = 0; i < gp.count; i++) gp.setY(i, flatten(gp.getY(i)));
    return g;
  };
  const geo = mkLog(1, 1);
  const gp = geo.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    // Tagli diagonali sulla sfoglia
    const x = gp.getX(i), y = gp.getY(i), z = gp.getZ(i), top = (y - h * 0.62) / (h * 0.38);
    if (top <= 0 || z < 0.008 || z > len - 0.008) continue;
    const s = (((z + x * 0.7) / 0.024) % 1 + 1) % 1;
    gp.setY(i, y - Math.exp(-(((s - 0.5) / 0.07) ** 2)) * 0.0028 * top);
  }
  lumpy(geo, 0.0008, 90, 7);
  const pastry = fm(p.col ?? 0xd8953e, { detail: 'pastry', height: 'hpastry', bump: 1.2, rough: 0.45, cc: 0.45, ccr: 0.3 });
  const ends = fm(0xffffff, { map: colorMap(p.ends || 'logEnd'), rough: 0.55 });
  const body = cuttable(cut, mesh(geo, [pastry, ends, ends], S.food), 0xecd098), k = p.coreK ?? 0.74;
  const core = p.mix ? fm(0xffffff, { map: colorMap('mix_' + p.mix), rough: 0.5, cc: 0.3, ccr: 0.35 }) : MAT.meat(0xb06a50);
  cuttable(cut, mesh(mkLog(k, 0.97), core, S.food, 0, 0, 0, false), p.mix ? 0xffffff : 0xc0806a, p.mix ? 1 : 0);
  if (p.dusted) cuttable(cut, coat(S.food, geo, body.position, { keep: (x, y, z, nx, ny) => ny > 0.35 }), 'thin');
  const bb = localBox(S.food);
  place(S, 'palm', { zg: len * 0.3, y0: bb.min.y });
  S.root.userData.eat = biteRig(S, cut, { len, W: w, yc: h * 0.5, bites: p.bites ?? 4, cycle: 2.4, minZ: len * 0.2, R0: 0.026 });
  return S.root;
}

/** Kanelbulle: pasta alla cannella avvolta a chiocciola, sciroppo lucido e granella di zucchero. */
function buildSwirl(p) {
  const S = shell(), cut = new Cutter(S.food);
  const R = p.R ?? 0.044, H = p.H ?? 0.034, turns = p.turns ?? 2.4, zc = R;
  const r0 = 0.006, r1 = R - H * 0.42, N = 120, pts = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, a = t * turns * TAU, rr = r0 + (r1 - r0) * t;
    pts.push(V3(Math.cos(a) * rr, H * (0.5 - 0.08 * t), zc + Math.sin(a) * rr));
  }
  const ss = THREE.MathUtils.smoothstep;
  const rad = (t) => Math.max(0.0005, H * 0.5 * (0.62 + 0.38 * Math.min(1, t * 6)) * ss(t, 0, 0.04) * (1 - ss(t, 0.9, 1) * 0.92));
  const geo = tube(pts, rad, 260, 18);
  flatBottom(geo, 0.3, H * 0.12);
  const dough = fm(p.col ?? 0xc8873c, { detail: 'crust', height: 'hcrust', bump: 0.7, rough: 0.42, cc: 0.4, ccr: 0.3, sheen: 0.2 });
  cuttable(cut, mesh(geo, dough, S.food), 0xeed6a6);
  // Granella di zucchero sulla cima della chiocciola
  cuttable(cut, sprinkle(S.food, { n: 30, r: 0.0022, mat: fm(0xfbfbf6, { rough: 0.35, cc: 0.3 }), seed: 8, box: true, at: (rnd, P) => {
    const a = rnd() * TAU, d = Math.sqrt(rnd()) * (r1 - 0.004), t = THREE.MathUtils.clamp((d - r0) / (r1 - r0), 0, 1);
    P.set(Math.cos(a) * d, H * (0.5 - 0.08 * t) + rad(t) * 0.9, zc + Math.sin(a) * d);
  } }), 'thin');
  const bb = localBox(S.food);
  place(S, 'palm', { zg: R * 0.6, y0: bb.min.y });
  S.root.userData.eat = biteRig(S, cut, { len: R * 2, W: R * 2, yc: H * 0.5, bites: p.bites ?? 4, cycle: 2.4, minZ: R * 0.4, R0: 0.026 });
  return S.root;
}

/** Sfogliatella riccia: conchiglia di sfoglia sottilissima a strati, ripieno di ricotta e semola, zucchero a velo. */
function buildShell(p) {
  const S = shell(), cut = new Cutter(S.food);
  const len = p.len ?? 0.105, W = p.W ?? 0.082, T = p.T ?? 0.036;
  const mk = (k) => {
    const g = new THREE.SphereGeometry(0.5, 72, 40);
    g.rotateX(Math.PI / 2); // poli lungo z
    const gp = g.attributes.position;
    for (let i = 0; i < gp.count; i++) {
      let x = gp.getX(i), y = gp.getY(i);
      const t = gp.getZ(i) + 0.5, f = 0.35 + 0.65 * Math.sqrt(t);
      if (k === 1) {
        const ph = Math.atan2(y, x), rib = 1 + 0.03 * Math.abs(Math.sin(ph * 22 + t * 3));
        x *= rib; y *= rib;
      }
      gp.setXYZ(i, x * W * f * k, y * T * f * k + T * 0.5, len / 2 + (t - 0.5) * len * k);
    }
    return flatBottom(g, 0.5, T * 0.22);
  };
  const geo = mk(1);
  uvScale(geo, 10, 1);
  const mat = fm(p.col ?? 0xd8954a, { detail: 'pastry', height: 'hridge', bump: 1.4, rough: 0.5, cc: 0.3, ccr: 0.35 });
  const body = cuttable(cut, mesh(geo, mat, S.food), 0xf0d8a0);
  cuttable(cut, mesh(mk(0.72), fm(0xffffff, { map: colorMap('mix_ricotta'), rough: 0.7 }), S.food, 0, 0, 0, false), 0xffffff, 1);
  cuttable(cut, coat(S.food, geo, body.position, { keep: (x, y, z, nx, ny) => ny > 0.25 }), 'thin');
  const bb = localBox(S.food);
  place(S, 'palm', { zg: len * 0.25, y0: bb.min.y });
  S.root.userData.eat = biteRig(S, cut, { len, W, yc: T * 0.5, bites: p.bites ?? 4, cycle: 2.4, minZ: len * 0.2, R0: 0.026 });
  return S.root;
}

/* ---------------------------------------------------------------------------------------------------------------
   Cornetto, simit, zeppola, pretzel e kürtőskalács
   --------------------------------------------------------------------------------------------------------------- */
const SM = THREE.MathUtils.smoothstep, CL = THREE.MathUtils.clamp;
const C3 = (hex) => new THREE.Color(hex);
const _c = new THREE.Color();

/** Colori per vertice (spazio lineare): paint(x, y, z, nx, ny, nz, i, out) scrive il colore del vertice i in out. */
function paintVerts(geo, paint) {
  const p = geo.attributes.position, n = geo.attributes.normal, col = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    paint(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), i, c);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

/** Anello (simit, zeppola) attorno a Y: θ lungo l'anello, a attorno al cordone, radius(θ, a), lift(θ) = altezza. */
function ringGeo(Rr, radius, seg = 120, rSeg = 24, lift = null) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const th = (i / seg) * TAU, c = Math.cos(th), s = Math.sin(th), y0 = lift ? lift(th) : 0;
    for (let j = 0; j <= rSeg; j++) {
      const a = (j / rSeg) * TAU, r = radius(th, a), d = Rr + Math.cos(a) * r;
      pos.push(d * c, y0 + Math.sin(a) * r, d * s);
      uv.push(i / seg, j / rSeg);
    }
  }
  for (let i = 0; i < seg; i++) {
    for (let j = 0; j < rSeg; j++) {
      const a = i * (rSeg + 1) + j, b = a + rSeg + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1); // facce verso l'esterno
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return smooth(geo);
}

/** Semi appoggiati sulla superficie (sesamo): place(rnd, P, N) dà punto e normale (false = salta). Una sola mesh. */
function surfaceSeeds(parent, { n, size = 0.0028, place, mat, seed = 3 }) {
  const rnd = prng(seed * 7919), geos = [];
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion();
  const P = new THREE.Vector3(), N = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), Sc = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    if (place(rnd, P, N) === false) continue;
    const s = size * (0.8 + rnd() * 0.4);
    const g = new THREE.IcosahedronGeometry(1, 0);
    const gp = g.attributes.position, gn = g.attributes.normal;
    for (let k = 0; k < gp.count; k++) gn.setXYZ(k, gp.getX(k), gp.getY(k), gp.getZ(k)); // normali lisce da ellissoide
    Q.setFromUnitVectors(Y, N.normalize()).multiply(Q2.setFromAxisAngle(Y, rnd() * TAU));
    P.addScaledVector(N, s * 0.12);
    g.applyMatrix4(M.compose(P, Q, Sc.set(s * 0.55, s * 0.28, s)));
    geos.push(g);
  }
  if (!geos.length) geos.push(new THREE.IcosahedronGeometry(0.0001, 0));
  return mesh(mergeGeos(geos), mat, parent, 0, 0, 0, false);
}

/** Semi di sesamo negli stessi punti nella mappa del colore e in quella del rilievo (generatore fisso, stesse chiamate). */
function sesame(g, w, h, height) {
  const rnd = prng(4242), k = w / 256;
  for (let i = 0; i < 620; i++) {
    const x = rnd() * w, y = rnd() * h, l = (5 + rnd() * 1.5) * k, a = rnd() * Math.PI, tone = rnd();
    if (height) {
      const gr = g.createRadialGradient(x, y, 0, x, y, l);
      gr.addColorStop(0, 'rgba(255,255,255,0.95)');
      gr.addColorStop(1, 'rgba(255,255,255,0.05)');
      g.fillStyle = gr;
    } else g.fillStyle = tone < 0.55 ? '#ecd29a' : tone < 0.85 ? '#d6ac6c' : '#a8703a';
    g.beginPath();
    g.ellipse(x, y, l, l * 0.55, a, 0, TAU);
    g.fill();
  }
}
COLOR.simit = (g, w, h, rnd) => {
  fill(g, w, h, '#7a3814');
  blobs(g, w, h, rnd, 30, 10, 30, '150,78,30', 0.45);
  blobs(g, w, h, rnd, 20, 6, 18, '58,24,8', 0.5);
  sesame(g, w, h, false);
};
HEIGHT.hsesame = (g, w, h) => {
  fill(g, w, h, '#5a5a5a');
  sesame(g, w, h, true);
};

/** Cornetto: mezzaluna di sfoglia arrotolata (rilievi degli strati), punte più cotte, crema dentro e zucchero a velo. */
function buildCrescent(p) {
  const S = shell(), cut = new Cutter(S.food);
  const len = p.len ?? 0.13, R = p.R ?? 0.027, bend = p.bend ?? 0.03, sq = p.squash ?? 0.72;
  const bow = (z) => bend * Math.sin(Math.PI * CL(z / len, 0, 1));
  const zg = len * 0.24;
  // Centro della mezzaluna alla quota z (la pancia si allontana dal palmo), zero nel punto di presa
  const cxAt = (z) => -(bow(z) - bow(zg));
  const pts = [];
  for (let i = 0; i <= 24; i++) { const z = (i / 24) * len; pts.push(V3(cxAt(z), 0, z)); }
  const env = (t) => { const s = Math.sin(Math.PI * CL(t, 0, 1)); return Math.pow(s, 0.55) * (0.45 + 0.55 * s); };
  const groove = (t, a) => Math.pow(Math.abs(Math.sin(5 * Math.PI * t + 0.45 * Math.sin(a))), 0.6);
  const geo = tubeA(pts, (t, a) => Math.max(0.0004, R * env(t) * (1 + 0.14 * groove(t, a))), 150, 30);
  geo.scale(1, sq, 1);
  flatBottom(geo, 0.4, -R * sq * 0.55);
  const uv = geo.attributes.uv, top = C3(0xb0662a), bot = C3(0xdca456), light = C3(0xe8bc6a), dark = C3(0x7a3e14);
  paintVerts(geo, (x, y, z, nx, ny, nz, i, c) => {
    const t = uv.getY(i) / 4, g = groove(t, uv.getX(i) * TAU);
    c.copy(bot).lerp(top, SM(ny, -0.35, 0.6));
    c.lerp(light, (1 - g) * 0.55);
    c.lerp(dark, (1 - SM(env(t), 0.25, 0.7)) * 0.45 * SM(ny, -0.2, 0.5));
    c.multiplyScalar(0.92 + 0.08 * noise3(x * 140, y * 140, z * 140, 3));
  });
  uvScale(geo, 3, 1);
  const mat = fm(0xffffff, { vc: true, detail: 'pastry', height: 'hpastry', bump: 1, rough: 0.42, cc: 0.5, ccr: 0.3 });
  const body = cuttable(cut, mesh(geo, mat, S.food), p.inside ?? 0xf3dca0);
  if (p.cream !== false) {
    const core = tubeA(pts, (t) => R * env(t) * 0.42 * SM(t, 0.1, 0.3) * (1 - SM(t, 0.7, 0.9)) + 0.0003, 60, 14);
    core.scale(1, sq, 1);
    smooth(core);
    cuttable(cut, mesh(core, fm(p.creamCol ?? 0xf6d06a, { detail: 'cream', rough: 0.35, cc: 0.35, ccr: 0.3 }), S.food, 0, 0, 0, false), p.creamIn ?? 0xf8d878);
  }
  if (p.sugar !== false) {
    cuttable(cut, coat(S.food, geo, body.position, { keep: (x, y, z, nx, ny) => ny > 0.4 && noise3(x * 80, y * 80, z * 80, 5) > -0.25 }), 'thin');
  }
  const bb = localBox(S.food);
  place(S, 'palm', { zg, y0: bb.min.y });
  S.root.userData.eat = biteRig(S, cut, { len, W: R * 2, yc: (bb.min.y + bb.max.y) / 2, bites: p.bites ?? 4, cycle: 2.4, minZ: len * 0.2, R0: 0.024, cxAt });
  return S.root;
}

/** Simit: anello di pane intrecciato a due capi, passato nel pekmez e coperto di sesamo. */
function buildSimit(p) {
  const S = shell(), cut = new Cutter(S.food);
  const Rr = p.Rr ?? 0.06, r0 = p.r ?? 0.0105, k = 9, sq = 0.85, zc = Rr + r0 * 1.06;
  const rad = (th, a) => r0 * (0.84 + 0.22 * Math.pow(Math.abs(Math.cos(a - k * th)), 0.7));
  const geo = ringGeo(Rr, rad, 200, 28);
  geo.scale(1, sq, 1);
  flatBottom(geo, 0.4, -r0 * sq * 0.6);
  uvScale(geo, 6, 1);
  const crust = fm(0xffffff, { map: colorMap('simit'), height: 'hsesame', bump: 1.2, rough: 0.55, cc: 0.25, ccr: 0.45 });
  cuttable(cut, mesh(geo, crust, S.food, 0, 0, zc), p.inside ?? 0xf0dcb0);
  // Semi in rilievo sulla metà di sopra, più fitti sulle creste dell'intreccio
  const seedMat = fm(0xe8cf98, { detail: 'skin', rough: 0.5, cc: 0.3, ccr: 0.4, sheen: 0.3 });
  cuttable(cut, surfaceSeeds(S.food, { n: 170, size: 0.0028, mat: seedMat, seed: 21, place: (rnd, P, N) => {
    const th = rnd() * TAU, a = Math.PI * (0.12 + rnd() * 0.76), crest = Math.abs(Math.cos(a - k * th));
    if (rnd() > 0.25 + crest) return false;
    const r = rad(th, a), d = Rr + Math.cos(a) * r;
    P.set(d * Math.cos(th), Math.sin(a) * r * sq, zc + d * Math.sin(th));
    N.set(Math.cos(a) * Math.cos(th), Math.sin(a) / sq, Math.cos(a) * Math.sin(th));
    return true;
  } }), 0xf4e6c0);
  const bb = localBox(S.food), len = bb.max.z;
  place(S, 'palm', { zg: 0.02, y0: bb.min.y });
  S.root.userData.eat = biteRig(S, cut, { len, W: 0.06, yc: (bb.min.y + bb.max.y) / 2, bites: p.bites ?? 5, cycle: 2.4, minZ: len * 0.2, R0: 0.026 });
  return S.root;
}

/** Zeppola di San Giuseppe: anello di pasta choux rigato, crema pasticcera a rosa, amarena nello sciroppo, zucchero. */
function buildZeppola(p) {
  const S = shell(), cut = new Cutter(S.food);
  const Rr = 0.03, r0 = 0.0135, zc = Rr + r0 * 1.08;
  const geo = ringGeo(Rr, (th, a) => r0 * (1 + 0.075 * Math.cos(10 * a + 3 * th)), 120, 40);
  flatBottom(geo, 0.4, -r0 * 0.55);
  uvScale(geo, 4, 1);
  const dough = fm(p.col ?? 0xd08a3a, { detail: 'fried', height: 'hfried', bump: 1.2, rough: 0.5, cc: 0.35, ccr: 0.4 });
  const ring = cuttable(cut, mesh(geo, dough, S.food, 0, 0, zc), 0xf2d8a0);
  // Rosa di crema: cupola con le righe a spirale della sac à poche, la base nascosta nel cordone
  const Rc = 0.022, hc = 0.82, base = r0 * 0.35;
  const cg = new THREE.SphereGeometry(Rc, 64, 20, 0, TAU, 0, Math.PI / 2);
  const cp = cg.attributes.position;
  for (let i = 0; i < cp.count; i++) {
    const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i), th = Math.acos(CL(y / Rc, -1, 1)), ph = Math.atan2(z, x);
    const k = 1 + 0.06 * Math.cos(8 * ph + 10 * th) * SM(th, 0, 0.5);
    cp.setXYZ(i, x * k, y * k * hc, z * k);
  }
  smooth(cg);
  cuttable(cut, mesh(cg, fm(0xf4c23e, { detail: 'cream', rough: 0.3, cc: 0.45, ccr: 0.25 }), S.food, 0, base, zc), 0xf6cc50);
  // Sciroppo che segue la curva della crema e amarena lucida
  const topY = base + Rc * hc;
  const syrup = ellipsoid(0.017, 0.0026, 0.015, { ws: 24, hs: 10 });
  const yp = syrup.attributes.position;
  for (let i = 0; i < yp.count; i++) { const x = yp.getX(i), z = yp.getZ(i); yp.setY(i, yp.getY(i) - ((x * x + z * z) * hc) / (2 * Rc)); }
  lumpy(syrup, 0.001, 140, 13);
  cuttable(cut, mesh(syrup, MAT.glaze(0x4a0410), S.food, 0.002, topY + 0.0004, zc), 0x5a0812);
  cuttable(cut, mesh(new THREE.SphereGeometry(0.0085, 24, 16), MAT.glaze(0x5a0612), S.food, 0.003, topY + 0.0058, zc - 0.002), 0x7a0a18);
  cuttable(cut, coat(S.food, geo, ring.position, { keep: (x, y, z, nx, ny) => ny > 0.2 && noise3(x * 90, y * 90, z * 90, 7) > -0.2 }), 'thin');
  const bb = localBox(S.food);
  place(S, 'palm', { zg: r0 + 0.008, y0: bb.min.y });
  S.root.userData.eat = biteRig(S, cut, { len: bb.max.z, W: 0.088, yc: (bb.min.y + bb.max.y) / 2, bites: p.bites ?? 3, cycle: 2.3, minZ: bb.max.z * 0.25, R0: 0.026 });
  return S.root;
}

/** Brezel e pretzel: pancia spessa con il taglio chiaro, braccia sottili incrociate e premute sulla pancia, sale grosso. */
function buildPretzel(p) {
  const S = shell(), cut = new Cutter(S.food);
  const rB = p.rB ?? 0.0155, rA = p.rA ?? 0.0068, sc = p.size ?? 1;
  // Percorso nel piano (u di lato, w dalla pancia verso le asole): estremità, incrocio, asola, pancia e ritorno
  const half = [[0.03, 0.012], [0.018, 0.034], [0, 0.052], [-0.022, 0.074], [-0.046, 0.092], [-0.068, 0.084], [-0.076, 0.058], [-0.066, 0.028], [-0.044, 0.008]];
  const uw = [...half, [0, -0.004], ...half.slice().reverse().map(([u, w]) => [-u, w])];
  const cum = [0];
  for (let i = 1; i < uw.length; i++) cum.push(cum[i - 1] + Math.hypot(uw[i][0] - uw[i - 1][0], uw[i][1] - uw[i - 1][1]));
  const tot = cum[cum.length - 1];
  const bell = (t) => Math.exp(-(((t - 0.5) / 0.1) ** 4));
  const thick = (t) => rA + (rB - rA) * bell(t);
  const radius = (t) => thick(t) * sc * Math.sqrt(Math.min(1, t / 0.025, (1 - t) / 0.025));
  const last = uw.length - 1;
  const pts = uw.map(([u, w], i) => {
    let y = thick(cum[i] / tot) * 0.86;
    if (i === 0 || i === last) y = rB * 1.3; // estremità premute sopra la pancia
    if (i === 1 || i === last - 1) y += 0.002;
    if (i === 2) y += 0.0065; // all'incrocio un braccio passa sopra l'altro
    if (i === last - 2) y -= 0.0008;
    return V3(u * sc, y * sc, (0.108 - w) * sc);
  });
  const geo = tube(pts, radius, 240, 18);
  flatBottom(geo, 0.35, 0);
  // Taglio della pancia (Ausbund): solco poco profondo lungo la cima, dove la crosta si è aperta in forno
  const uv = geo.attributes.uv, pp = geo.attributes.position, nn = geo.attributes.normal, split = new Float32Array(pp.count);
  for (let i = 0; i < pp.count; i++) {
    const x = pp.getX(i), y = pp.getY(i), z = pp.getZ(i), ny = nn.getY(i);
    const w = SM(bell(uv.getY(i) / 4), 0.5, 0.8) * SM(ny, 0.88 + noise3(x * 40, 0, z * 40, 9) * 0.04, 0.97);
    split[i] = w;
    if (w > 0) pp.setXYZ(i, x - nn.getX(i) * w * 0.0012, y - ny * w * 0.0012, z - nn.getZ(i) * w * 0.0012);
  }
  smooth(geo);
  const lye = C3(0x6a3010), lye2 = C3(0x9a5420), crumbC = C3(0xe8c482), crumbD = C3(0xb8823e);
  paintVerts(geo, (x, y, z, nx, ny, nz, i, c) => {
    c.copy(lye).lerp(lye2, (noise3(x * 70, y * 70, z * 70, 2) * 0.5 + 0.5) * 0.7 + SM(-ny, 0.2, 0.9) * 0.3);
    const w = split[i];
    if (w > 0) c.lerp(_c.copy(crumbD).lerp(crumbC, SM(w, 0.3, 1)), SM(w, 0.05, 0.6));
  });
  uvScale(geo, 1, 2.2);
  const mat = fm(0xffffff, { vc: true, detail: 'crust', height: 'hcrust', bump: 0.6, rough: 0.35, cc: 0.55, ccr: 0.25 });
  cuttable(cut, mesh(geo, mat, S.food), p.inside ?? 0xf0dcb0);
  if (p.salt !== false) {
    // Sale grosso sulle parti in alto, quasi mai dentro il taglio
    const curve = new THREE.CatmullRomCurve3(pts), T = new THREE.Vector3(), Sd = new THREE.Vector3();
    cuttable(cut, sprinkle(S.food, { n: 52, r: 0.0021, mat: fm(0xfafafa, { rough: 0.25, cc: 0.3, ccr: 0.2 }), seed: 17, box: true, at: (rnd, P) => {
      const t = 0.05 + rnd() * 0.9, b = bell(t), side = (rnd() - 0.5) * 1.8;
      if (rnd() > 0.35 + b || (b > 0.6 && Math.abs(side) < 0.4)) return false;
      const r = radius(t);
      curve.getPointAt(t, P);
      curve.getTangentAt(t, T);
      Sd.set(-T.z, 0, T.x).normalize();
      P.addScaledVector(Sd, Math.sin(side) * r);
      P.y += Math.cos(side) * r * 0.96;
      return true;
    } }), 'thin');
  }
  const bb = localBox(S.food), len = bb.max.z;
  place(S, 'palm', { zg: 0.03 * sc, y0: bb.min.y });
  S.root.userData.eat = biteRig(S, cut, { len, W: 0.07 * sc, yc: (bb.min.y + bb.max.y) / 2, bites: p.bites ?? 4, cycle: 2.4, minZ: len * 0.22, R0: 0.026 });
  return S.root;
}

/** Profilo chiuso di un tubo cavo [raggio, z] con i bordi arrotondati (rOut = raggio esterno, parete wall, lunghezza L):
 *  dall'interno all'esterno sul bordo z = 0, fuori fino a z = L, di nuovo dentro e giù lungo la parete interna. */
function hollowProfile(rOut, wall, L, { nOut = 100, nIn = 12, e = wall / 2 } = {}) {
  const prof = [], ri = (z) => rOut(z) - wall;
  const rim = (z, zr, from, to) => {
    const rc = (ri(z) + rOut(z)) / 2;
    for (let k = 0; k <= 4; k++) { const a = from + (to - from) * (k / 4); prof.push([rc + (Math.cos(a) * wall) / 2, zr + Math.sin(a) * e]); }
  };
  rim(0, e, Math.PI, TAU);
  for (let k = 1; k < nOut; k++) { const z = e + (L - 2 * e) * (k / nOut); prof.push([rOut(z), z]); }
  rim(L, L - e, 0, Math.PI);
  for (let k = 1; k < nIn; k++) { const z = L - e - (L - 2 * e) * (k / nIn); prof.push([ri(z), z]); }
  prof.push(prof[0].slice());
  return prof;
}

/** Kürtőskalács: spirale di pasta cotta allo spiedo, zucchero caramellato e cannella, dentro cavo e chiaro. */
function buildChimney(p) {
  const S = shell(), cut = new Cutter(S.food);
  const L = p.len ?? 0.16, r1 = 0.034, r2 = 0.031, wall = 0.0075, pitch = 0.021, e = 0.0022;
  const rOut = (z) => r1 + (r2 - r1) * (z / L);
  const geo = latheZ(hollowProfile(rOut, wall, L, { nOut: 150, e }), 128);
  // Solchi a elica tra un giro e l'altro della striscia di pasta
  const crease = (x, y, z) => {
    const s = (((z / pitch - Math.atan2(y, x) / TAU) % 1) + 1) % 1;
    return 1 - Math.pow(Math.sin(Math.PI * s), 0.5);
  };
  const gp = geo.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), y = gp.getY(i), z = gp.getZ(i), outer = SM(Math.hypot(x, y), rOut(z) - wall * 0.35, rOut(z) - 0.0005);
    if (outer <= 0) continue;
    const k = 1 - outer * (0.075 * crease(x, y, z) - 0.004 * noise3(x * 120, y * 120, z * 120, 4));
    gp.setXY(i, x * k, y * k);
  }
  smooth(geo);
  const amber = C3(0xa8601e), gold = C3(0xd89a40), pale = C3(0xf0d6a2), seam = C3(0xe0b878);
  paintVerts(geo, (x, y, z, nx, ny, nz, i, c) => {
    const outer = SM(Math.hypot(x, y), rOut(z) - wall * 0.6, rOut(z) - wall * 0.2);
    c.copy(gold).lerp(amber, 0.55 + 0.45 * noise3(x * 90, y * 90, z * 90, 6));
    c.lerp(seam, crease(x, y, z) * 0.35);
    c.lerp(pale, 1 - outer);
  });
  uvScale(geo, 4, 3);
  const mat = fm(0xffffff, { vc: true, detail: 'crust', height: 'hcrust', bump: 0.5, rough: 0.32, cc: 0.65, ccr: 0.2 });
  const body = cuttable(cut, mesh(geo, mat, S.food), 0xf2dcae);
  cuttable(cut, coat(S.food, geo, body.position, { d: 0.0005, mat: spiceMat(p.dust ?? 0x9a6030, 0.92), keep: (x, y, z, nx, ny) => (x * nx + y * ny) / Math.max(1e-6, Math.hypot(x, y)) > 0.4 && noise3(x * 70, y * 70, z * 70, 8) > -0.35 }), 'thin');
  // Manicotto di carta da forno dove si tiene
  const sl = new THREE.CylinderGeometry(r1 * 1.07, r1 * 1.06, 0.055, 48, 4, true);
  sl.rotateX(Math.PI / 2);
  const sp = sl.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i), y = sp.getY(i), k = 1 + noise3(x * 70, y * 70, sp.getZ(i) * 70, 5) * 0.025;
    sp.setXY(i, x * k, y * k);
  }
  const sleeve = mesh(smooth(sl), MAT.kraft(), S.food, 0, 0, 0.0275);
  place(S, 'fist', { zg: 0.03, yc: 0, r: r1 * 1.07 });
  S.root.userData.eat = biteRig(S, cut, { len: L, W: r1 * 2, yc: 0, tipY: r1 - wall * 0.5, bites: p.bites ?? 4, cycle: 2.4, minZ: 0.06, R0: 0.026, stay: [sleeve] });
  return S.root;
}

/* ---------------------------------------------------------------------------------------------------------------
   Cannolo, churro, corn dog, elote, spiedini, mela e aringa
   --------------------------------------------------------------------------------------------------------------- */
/** Stecco di legno (o bambù) lungo z, con la punta in z = len. */
function stickGeo(r, len, tip = 0.012) {
  return smooth(latheZ([[0.0001, 0], [r * 0.85, 0.0004], [r, 0.0015], [r, len - tip], [r * 0.35, len - tip * 0.25], [0.0001, len]], 10));
}
/** Punto a caso sulla superficie di una geometria (un vertice, appena fuori lungo la normale). */
function onSurface(geo, d = 0.0004) {
  const p = geo.attributes.position, n = geo.attributes.normal;
  return (rnd, P) => {
    const i = Math.floor(rnd() * p.count);
    P.set(p.getX(i) + n.getX(i) * d, p.getY(i) + n.getY(i) * d, p.getZ(i) + n.getZ(i) * d);
  };
}
/** Riga di salsa a zig-zag che segue un cilindro lungo z di raggio R (numero o funzione di z; amp = angolo dalla cima,
 *  in radianti). */
function wrapZigzag(parent, { z0, z1, R, amp, n = 6, r = 0.002, mat, phase = 0 }) {
  const pts = [];
  for (let i = 0; i <= n * 6; i++) {
    const t = i / (n * 6), z = z0 + (z1 - z0) * t, a = Math.sin(t * n * Math.PI + phase) * amp;
    const rr = (typeof R === 'function' ? R(z) : R) + r * 0.4;
    pts.push(V3(Math.sin(a) * rr, Math.cos(a) * rr, z));
  }
  return mesh(tube(pts, (t) => r * (0.75 + 0.25 * Math.sin(t * 29)) * Math.min(1, t * 14, (1 - t) * 14 + 0.25), 120, 7), mat, parent, 0, 0, 0, false);
}

/** Cannolo siciliano: cialda fritta a bolle con i bordi svasati e la cucitura, ricotta che sporge alle estremità con
 *  pistacchio, scorza d'arancia candita e una ciliegina, zucchero a velo. */
function buildCannolo(p) {
  const S = shell(), cut = new Cutter(S.food);
  const L = p.len ?? 0.12, wall = 0.0018, rMid = p.R ?? 0.0145, out = 0.006;
  const rOut = (z) => rMid + 0.0042 * Math.pow(Math.abs((2 * z) / L - 1), 4);
  const geo = latheZ(hollowProfile(rOut, wall, L, { nOut: 90 }), 72);
  const gp = geo.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), y = gp.getY(i), z = gp.getZ(i), r = Math.hypot(x, y);
    const outer = SM(r, rOut(z) - wall * 0.6, rOut(z) - 0.0002);
    if (outer <= 0) continue;
    const seam = Math.exp(-(((Math.atan2(y, x) + Math.PI / 2) / 0.1) ** 2)); // sfoglia sovrapposta, sotto
    const k = 1 + outer * (0.045 * Math.max(0, noise3(x * 260, y * 260, z * 260, 11)) + 0.06 * seam);
    gp.setXY(i, x * k, y * k);
  }
  smooth(geo);
  uvScale(geo, 3, 4);
  const crisp = cuttable(cut, mesh(geo, MAT.fried(p.col ?? 0xb8742e), S.food), 0xe8c48a);
  // Ricotta: riempie la cialda e sporge un po' da ogni lato, a cupola irregolare come uscita dalla sac à poche
  const ri = (z) => rOut(z) - wall - 0.0003;
  const prof = [[0.0001, -out]];
  for (let k = 1; k <= 6; k++) { const a = (k / 6) * (Math.PI / 2); prof.push([ri(0) * Math.sin(a), -out * Math.cos(a)]); }
  for (let k = 1; k < 40; k++) { const z = (L * k) / 40; prof.push([ri(z), z]); }
  for (let k = 0; k < 6; k++) { const a = (k / 6) * (Math.PI / 2); prof.push([ri(L) * Math.cos(a), L + out * Math.sin(a)]); }
  prof.push([0.0001, L + out]);
  const cg = lumpy(latheZ(prof, 48), 0.0012, 300, 5, (x, y, z) => SM(Math.abs(z - L / 2), L / 2 - 0.001, L / 2 + 0.003));
  uvScale(cg, 2, 3);
  cuttable(cut, mesh(cg, fm(0xffffff, { map: colorMap('mix_ricotta'), rough: 0.55, sheen: 0.35 }), S.food), 0xf6eedc, 1);
  const domeAt = (rnd, P) => {
    const far = rnd() < 0.5, R = ri(far ? L : 0), rr = R * 0.85 * Math.sqrt(rnd()), ph = rnd() * TAU;
    const h = out * Math.sqrt(Math.max(0, 1 - (rr / R) ** 2));
    P.set(Math.cos(ph) * rr, Math.sin(ph) * rr, far ? L + h : -h);
  };
  cuttable(cut, sprinkle(S.food, { n: 46, r: 0.0015, mat: fm(0x7a9a32, { rough: 0.7 }), seed: 31, at: domeAt }), 'thin');
  cuttable(cut, sprinkle(S.food, { n: 16, r: 0.0021, mat: MAT.glaze(0xe0781e), seed: 37, box: true, at: domeAt }), 'thin');
  if (p.cherry !== false) {
    const cherry = new THREE.SphereGeometry(0.0052, 18, 12);
    cuttable(cut, mesh(cherry, MAT.glaze(0xb0101e), S.food, 0, 0.0015, L + out - 0.0016), 0xc8203a);
    cuttable(cut, mesh(cherry.clone(), MAT.glaze(0xb0101e), S.food, 0, 0.0015, -out + 0.0016), 0xc8203a);
  }
  cuttable(cut, coat(S.food, geo, crisp.position, { keep: (x, y, z, nx, ny) => ny > 0.25 && x * nx + y * ny > 0 && noise3(x * 90, y * 90, z * 90, 2) > -0.3 }), 'thin');
  const zg = L * 0.32;
  place(S, 'fist', { zg, yc: 0, r: rOut(zg) });
  S.root.userData.eat = biteRig(S, cut, { len: L + out, W: 0.03, yc: 0, bites: p.bites ?? 4, cycle: 2.4, minZ: L * 0.3, R0: 0.022 });
  return S.root;
}

/** Churro: stella a otto punte estrusa e fritta, zucchero (o zucchero e cannella), punta intinta nella cioccolata. */
function buildChurro(p) {
  const S = shell(), cut = new Cutter(S.food);
  const L = p.len ?? 0.15, r0 = p.r ?? 0.0085, bend = p.bend ?? 0.012, zg = L * 0.2;
  const cx = (z) => bend * Math.sin((Math.PI * z) / L), cxAt = (z) => cx(z) - cx(zg);
  const pts = [];
  for (let i = 0; i <= 16; i++) { const z = (i / 16) * L; pts.push(V3(cxAt(z), 0, z)); }
  const star = (t, a) => Math.pow(Math.abs(Math.cos(4 * (a + t * 0.7))), 0.5);
  const geo = tubeA(pts, (t, a) => Math.max(0.0003, r0 * (0.8 + 0.22 * star(t, a)) * Math.sqrt(Math.min(1, t / 0.035, (1 - t) / 0.035))), 150, 64);
  const uv = geo.attributes.uv, gold = C3(0xd89a48), deep = C3(0xa8642a), pale = C3(0xecc888);
  paintVerts(geo, (x, y, z, nx, ny, nz, i, c) => {
    const s = star(uv.getY(i) / 4, uv.getX(i) * TAU);
    c.copy(pale).lerp(gold, SM(s, 0.2, 0.7)).lerp(deep, SM(s, 0.8, 1) * 0.6);
    c.multiplyScalar(0.9 + 0.1 * noise3(x * 120, y * 120, z * 120, 4));
  });
  uvScale(geo, 2, 1.5);
  const dough = fm(0xffffff, { vc: true, detail: 'fried', height: 'hfried', bump: 1, rough: 0.5, cc: 0.3, ccr: 0.4 });
  const body = cuttable(cut, mesh(geo, dough, S.food), 0xf0d4a0);
  const choc = p.choc !== false, zc = L * 0.7;
  cuttable(cut, coat(S.food, geo, body.position, { mat: spiceMat(p.cinnamon ? 0xc8945a : 0xf6efe2, 0.9),
    keep: (x, y, z) => (!choc || z < zc + 0.004) && noise3(x * 90, y * 90, z * 90, 3) > -0.45 }), 'thin');
  if (choc) {
    cuttable(cut, coat(S.food, geo, body.position, { d: 0.0011, mat: fm(0x3a1a0c, { rough: 0.18, cc: 0.7, ccr: 0.1 }),
      keep: (x, y, z) => z > zc + noise3(x * 140, y * 140, 0, 8) * 0.006 }), 0x2a1208);
  }
  place(S, 'fist', { zg, yc: 0, r: r0 * 0.95 });
  S.root.userData.eat = biteRig(S, cut, { len: L, W: r0 * 2, yc: 0, bites: p.bites ?? 4, cycle: 2.3, minZ: L * 0.16, R0: 0.02, cxAt });
  return S.root;
}

/** Corn dog coreano: stecco, pastella fritta irregolare con würstel e mozzarella dentro, zucchero, ketchup e senape. */
function buildCorndog(p) {
  const S = shell(), cut = new Cutter(S.food);
  const z0 = 0.09, z1 = p.len ?? 0.25, R = p.R ?? 0.019, sR = 0.0028;
  const stick = mesh(stickGeo(sR, z1 - 0.06), MAT.wood(0xd8b88a), S.food);
  const zA = z0 + R * 0.9, zB = z1 - R * 0.8;
  const rAt = (z) => R * (0.93 + 0.07 * SM(z, zA, zA + 0.03)) * (1 + 0.025 * Math.sin(z * 90));
  const prof = [];
  for (let k = 0; k <= 8; k++) { const a = (k / 8) * (Math.PI / 2); prof.push([rAt(zA) * Math.sin(a), z0 + R * 0.9 * (1 - Math.cos(a))]); }
  for (let k = 1; k < 30; k++) { const z = zA + ((zB - zA) * k) / 30; prof.push([rAt(z), z]); }
  for (let k = 0; k <= 8; k++) { const a = (k / 8) * (Math.PI / 2); prof.push([rAt(zB) * Math.cos(a), zB + R * 0.8 * Math.sin(a)]); }
  const geo = lumpy(latheZ(prof, 48), 0.0011, 220, 6);
  uvScale(geo, 3, 4);
  const batter = cuttable(cut, mesh(geo, MAT.fried(p.col ?? 0xd89a38), S.food), 0xf2d49a);
  const core = (a, b, r, mat, inside) => {
    const g = latheZ([[0.0001, a], [r * 0.7, a + 0.0015], [r, a + 0.005], [r, b - 0.005], [r * 0.7, b - 0.0015], [0.0001, b]], 24);
    return cuttable(cut, mesh(smooth(g), mat, S.food, 0, 0, 0, false), inside);
  };
  core(z0 + 0.012, z0 + 0.085, 0.0095, MAT.sausage(0xb8583a), 0xd4886a);
  if (p.cheese !== false) core(z0 + 0.088, z1 - 0.012, 0.0108, MAT.cheese(0xf8f2e0), 0xfaf6ea);
  cuttable(cut, coat(S.food, geo, batter.position, { keep: (x, y, z) => noise3(x * 80, y * 80, z * 80, 9) > -0.2 }), 'thin');
  cuttable(cut, wrapZigzag(S.food, { z0: z0 + 0.025, z1: z1 - 0.02, R: rAt, amp: 0.75, n: 6, r: 0.0021, mat: MAT.sauce(0xb0180e) }), 0xa0140c);
  cuttable(cut, wrapZigzag(S.food, { z0: z0 + 0.03, z1: z1 - 0.024, R: rAt, amp: 0.6, n: 5, r: 0.0016, mat: MAT.sauce(0xe0a818), phase: 1.6 }), 0xd09810);
  place(S, 'fist', { zg: 0.045, yc: 0, r: sR });
  S.root.userData.eat = biteRig(S, cut, { len: z1, W: R * 2, yc: 0, bites: p.bites ?? 4, cycle: 2.4, minZ: z0 + 0.02, R0: 0.026, stay: [stick] });
  return S.root;
}

/** Elote: pannocchia grigliata sullo stecco, maionese, cotija sbriciolato e peperoncino; il tutolo resta in mano. */
function buildElote(p) {
  const S = shell(), cut = new Cutter(S.food);
  const z0 = 0.085, z1 = 0.255, R = 0.022, rc = 0.0125, sR = 0.003, Lc = z1 - z0;
  const stick = mesh(stickGeo(sR, z0 + 0.05), MAT.wood(0xd8b88a), S.food);
  const cobG = latheZ([[0.0001, z0 - 0.004], [rc * 0.9, z0 - 0.003], [rc, z0 + 0.004], [rc * 0.85, z1 - 0.01], [rc * 0.5, z1 - 0.002], [0.0001, z1 + 0.001]], 24);
  const cob = mesh(smooth(cobG), fm(0xe6d8a8, { detail: 'skin', rough: 0.8, sheen: 0.2 }), S.food, 0, 0, 0, false);
  const rK = (t) => R * (1 - 0.22 * SM(t, 0.55, 1)) * (0.93 + 0.07 * SM(t, 0, 0.08));
  const prof = [];
  for (let k = 0; k <= 80; k++) {
    const t = k / 80;
    prof.push([Math.max(0.0001, rK(t) * Math.sqrt(Math.min(1, t / 0.02, (1 - t) / 0.06))), z0 + t * Lc]);
  }
  const geo = smooth(latheZ(prof, 64));
  const kern = cuttable(cut, mesh(geo, fm(0xffffff, { map: colorMap('cornGrill'), height: 'hcorn', bump: 2, rough: 0.35, cc: 0.4, ccr: 0.3 }), S.food), 0xf2d060);
  const inside = (z) => z > z0 + 0.008 && z < z1 - 0.005;
  cuttable(cut, coat(S.food, geo, kern.position, { d: 0.0009, mat: fm(0xf6f0dc, { rough: 0.3, cc: 0.5, ccr: 0.2, sheen: 0.2 }),
    keep: (x, y, z) => inside(z) && noise3(x * 60, y * 60, z * 60, 12) > -0.5 }), 'thin');
  cuttable(cut, sprinkle(S.food, { n: 140, r: 0.0019, mat: fm(0xf6f2e6, { rough: 0.75, sheen: 0.2 }), seed: 41, squash: 0.7, at: (rnd, P) => {
    const t = 0.06 + rnd() * 0.86, ph = rnd() * TAU, r = rK(t) + 0.0012;
    P.set(Math.cos(ph) * r, Math.sin(ph) * r, z0 + t * Lc);
  } }), 'thin');
  cuttable(cut, coat(S.food, geo, kern.position, { d: 0.0013, mat: spiceMat(0xb8401a, 0.85),
    keep: (x, y, z, nx, ny) => inside(z) && ny > 0.2 && noise3(x * 70, y * 70, z * 70, 14) > -0.1 }), 'thin');
  place(S, 'fist', { zg: 0.04, yc: 0, r: sR });
  S.root.userData.eat = biteRig(S, cut, { len: z1, W: R * 2, yc: 0, bites: p.bites ?? 5, cycle: 2.4, minZ: z0 + 0.012, R0: 0.03, stay: [stick, cob] });
  return S.root;
}

/* Spiedini: gruppi uguali di pezzi (il taglio dritto di ogni morso cade tra un gruppo e l'altro, i pezzi se ne vanno
   interi). l = ingombro lungo lo stecco; m = materiale; mats: chiave → [materiale, colore dell'interno]. */
const SKEWERS = {
  arrosticini: { stick: 'wood', sR: 0.0018, start: 0.11, gap: 0.0015, groups: 4, perBite: 1,
    group: [{ kind: 'cube', s: 0.0115, l: 0.0115, m: 'lean' }, { kind: 'cube', s: 0.01, l: 0.0085, m: 'fat' }, { kind: 'cube', s: 0.0115, l: 0.0115, m: 'lean' }],
    mats: { lean: [() => MAT.meat(0x6e3018, true), 0xb07a5e], fat: [() => MAT.meat(0xcaa070, true), 0xf0e2c6] } },
  souvlaki: { stick: 'wood', sR: 0.0024, start: 0.08, gap: 0.0015, groups: 5, perBite: 1,
    group: [{ kind: 'chunk', s: 0.024, l: 0.022, m: 'pork' }],
    mats: { pork: [() => MAT.meat(0xa8683a, true), 0xe8d0b6] }, herbs: ['pork', 0x4e5c24] },
  shashlik: { stick: 'steel', sR: 0.0035, start: 0.1, gap: 0.0015, groups: 4, perBite: 1,
    group: [{ kind: 'onion', s: 0.034, l: 0.006, m: 'onion' }, { kind: 'chunk', s: 0.034, l: 0.03, m: 'meat' }],
    mats: { meat: [() => MAT.meat(0x7a3a1e, true), 0xb88060], onion: [() => fm(0xe8dcc0, { detail: 'grill', rough: 0.35, cc: 0.4, ccr: 0.3 }), 0xf4f0e2] } },
  yakitori: { stick: 'wood', sR: 0.0017, start: 0.075, gap: 0.001, groups: 3, perBite: 1,
    group: [{ kind: 'negi', r: 0.0085, w: 0.024, l: 0.017, m: 'negi' }, { kind: 'chunk', s: 0.022, l: 0.02, m: 'chicken' }],
    mats: { chicken: [() => fm(0x8a4018, { detail: 'grill', height: 'hcrust', bump: 0.5, rough: 0.22, cc: 0.9, ccr: 0.1 }), 0xf0dcc0],
      negi: [() => fm(0xd6dca2, { detail: 'grill', rough: 0.35, cc: 0.55, ccr: 0.2 }), 0xeef2d6] } },
  suya: { stick: 'wood', sR: 0.002, start: 0.08, gap: 0.0015, groups: 10, perBite: 2,
    group: [{ kind: 'fold', s: 0.038, t: 0.0055, l: 0.0115, m: 'beef' }],
    mats: { beef: [() => MAT.meat(0x5a2210, true), 0x8a4a2e] }, spice: ['beef', 0x8a2c12] },
};

function skewerPiece(d, rnd, k) {
  const seed = 1 + Math.floor(rnd() * 97);
  let g, soft = true;
  if (d.kind === 'cube') g = lumpy(ellipsoid(d.s, d.s * 0.9, d.l, { square: 0.8, ws: 14, hs: 10 }), d.s * 0.05, 4 / d.s, seed);
  else if (d.kind === 'chunk') g = lumpy(ellipsoid(d.s, d.s * 0.82, d.l, { square: 0.5, ws: 16, hs: 12 }), d.s * 0.09, 3 / d.s, seed);
  else if (d.kind === 'fold') {
    g = lumpy(ellipsoid(d.s, d.s * 0.78, d.t, { square: 0.6, ws: 14, hs: 10 }), 0.0012, 160, seed);
    g.rotateX((k % 2 ? 1 : -1) * 0.2); // fettine ripiegate a fisarmonica
  } else if (d.kind === 'negi') {
    g = new THREE.CylinderGeometry(d.r, d.r, d.w, 16, 1);
    g.rotateZ(Math.PI / 2);
    soft = false;
  } else {
    g = new THREE.CylinderGeometry(d.s / 2, d.s * 0.47, d.l, 18, 1);
    g.rotateX(Math.PI / 2);
    soft = false;
  }
  g.rotateX((rnd() - 0.5) * 0.1);
  g.rotateY((rnd() - 0.5) * 0.1);
  g.rotateZ(rnd() * TAU);
  // Il pezzo resta dentro il suo posto lungo lo stecco (l): il taglio dritto del morso cade sempre nello spazio libero
  g.computeBoundingBox();
  const bb = g.boundingBox, ext = bb.max.z - bb.min.z;
  g.translate(0, 0, -(bb.min.z + bb.max.z) / 2);
  if (ext > d.l) {
    g.scale(1, 1, d.l / ext);
    if (soft) smooth(g); else g.computeVertexNormals();
  }
  return g;
}

/** Spiedo di metallo dello shashlik: lama piatta con la punta e anello per la presa. */
function steelSkewer(len) {
  const blade = new THREE.BoxGeometry(0.0068, 0.0016, len - 0.024, 1, 1, 12);
  blade.translate(0, 0, 0.024 + (len - 0.024) / 2);
  const bp = blade.attributes.position;
  for (let i = 0; i < bp.count; i++) bp.setX(i, bp.getX(i) * (1 - SM(bp.getZ(i), len - 0.016, len) * 0.92));
  blade.computeVertexNormals();
  const ring = new THREE.TorusGeometry(0.0115, 0.0018, 8, 28);
  ring.rotateX(Math.PI / 2);
  ring.translate(0, 0, 0.0135);
  return mergeGeos([blade, ring]);
}

function buildSkewer(p) {
  const S = shell(), cut = new Cutter(S.food), R = SKEWERS[p.recipe] || SKEWERS.souvlaki;
  const rnd = prng(p.seed ?? 7), G = R.group.reduce((a, d) => a + d.l + R.gap, 0);
  const parts = new Map();
  for (let gi = 0; gi < R.groups; gi++) {
    let z = R.start + gi * G + R.gap / 2;
    R.group.forEach((d, j) => {
      const g = skewerPiece(d, rnd, gi * R.group.length + j);
      g.translate((rnd() - 0.5) * 0.002, (rnd() - 0.5) * 0.002, z + d.l / 2);
      z += d.l + R.gap;
      if (!parts.has(d.m)) parts.set(d.m, []);
      parts.get(d.m).push(g);
    });
  }
  const len = R.start + R.groups * G, meshes = {};
  for (const [key, list] of parts) {
    const [mk, inside] = R.mats[key];
    meshes[key] = cuttable(cut, mesh(mergeGeos(list), mk(), S.food), inside);
  }
  if (R.spice) {
    const m = meshes[R.spice[0]];
    cuttable(cut, coat(S.food, m.geometry, m.position, { d: 0.0004, mat: spiceMat(R.spice[1], 0.95), keep: (x, y, z) => noise3(x * 120, y * 120, z * 120, 6) > -0.5 }), 'thin');
  }
  if (R.herbs) {
    const m = meshes[R.herbs[0]];
    cuttable(cut, sprinkle(S.food, { n: 70, r: 0.0009, mat: fm(R.herbs[1], { rough: 0.6 }), seed: 53, squash: 0.3, at: onSurface(m.geometry, 0.0005) }), 'thin');
  }
  const sLen = len + 0.012;
  const stick = R.stick === 'steel' ? mesh(steelSkewer(sLen), MAT.steel(), S.food) : mesh(stickGeo(R.sR, sLen), MAT.wood(0xd4b07a), S.food);
  place(S, 'fist', { zg: R.stick === 'steel' ? 0.05 : 0.045, yc: 0, r: R.sR });
  S.root.userData.eat = biteRig(S, cut, { len, W: 0.04, yc: 0, bites: R.groups / R.perBite, cycle: p.cycle ?? 2.3, minZ: R.start, flat: true, jitter: 0, stay: [stick] });
  return S.root;
}

/** Mela: buccia lucida con le striature, picciolo e foglia; i morsi scavano la polpa tutt'intorno e tra un morso e
 *  l'altro la mano la gira. */
function buildApple(p) {
  const S = shell();
  const Ra = 0.04, H = 0.076, db = 0.008, dt = 0.016, n = 72;
  const prof = [];
  for (let i = 0; i <= n; i++) {
    const th = (i / n) * Math.PI;
    prof.push([Ra * Math.sin(th) * (1 - 0.06 * Math.cos(th)),
      (H / 2) * (1 - Math.cos(th)) + db * Math.exp(-((th / 0.4) ** 2)) - dt * Math.exp(-(((Math.PI - th) / 0.5) ** 2))]);
  }
  const geo = lathe(prof, 96);
  const gp = geo.attributes.position;
  for (let i = 0; i < gp.count; i++) { // cinque lobi appena accennati verso il fondo
    const x = gp.getX(i), y = gp.getY(i), z = gp.getZ(i), k = 1 + 0.02 * Math.cos(5 * Math.atan2(z, x)) * (1 - SM(y, 0.01, 0.045));
    gp.setXYZ(i, x * k, y, z * k);
  }
  smooth(geo);
  geo.computeBoundingBox();
  const ycA = (geo.boundingBox.min.y + geo.boundingBox.max.y) / 2, topY = prof[n][1];
  const orig = gp.array.slice(), flesh = new Float32Array(gp.count);
  geo.setAttribute('flesh', new THREE.BufferAttribute(flesh, 1));
  const mat = fm(0xffffff, { map: colorMap('apple'), rough: 0.3, cc: 0.65, ccr: 0.22 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uFlesh = { value: new THREE.Color(0xf4ecd0) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float flesh;\nvarying float vFlesh;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlesh = flesh;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uFlesh;\nvarying float vFlesh;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, uFlesh, vFlesh);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.45, vFlesh);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= 1.0 - 0.7 * vFlesh;\n#endif');
  };
  mat.customProgramCacheKey = () => 'sfp-apple-flesh';
  const spin = new THREE.Group();
  spin.position.set(0, ycA, Ra);
  S.food.add(spin);
  const apple = mesh(geo, mat, spin, 0, -ycA, 0);
  const stem = tube([V3(0, topY - 0.001, 0), V3(0.0008, topY + 0.008, 0.0004), V3(0.0024, topY + 0.016, 0.001)], (t) => 0.0014 - t * 0.0004, 12, 8);
  mesh(stem, fm(0x5a3a1e, { detail: 'skin', rough: 0.7 }), spin, 0, -ycA, 0);
  if (p.leaf !== false) {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.quadraticCurveTo(0.018, 0.015, 0, 0.044);
    s.quadraticCurveTo(-0.018, 0.015, 0, 0);
    const lg = new THREE.ShapeGeometry(s, 10), lp = lg.attributes.position, luv = lg.attributes.uv;
    for (let i = 0; i < lp.count; i++) {
      const x = lp.getX(i), y = lp.getY(i);
      lp.setZ(i, 7 * y * y - 9 * x * x);
      luv.setXY(i, x / 0.03 + 0.5, y / 0.044);
    }
    smooth(lg);
    const leaf = mesh(lg, MAT.leaf(0x4f8a2a), spin, 0.0018, topY + 0.012 - ycA, 0.0008, false);
    leaf.rotation.set(-1.0, 0.6, -0.9);
  }
  // Raggio della mela all'altezza y (lato, dove il profilo sale)
  const rAt = (y) => {
    for (let i = 8; i < n - 8; i++) {
      const [r0, y0] = prof[i], [r1, y1] = prof[i + 1];
      if (y >= y0 && y <= y1) return r0 + ((r1 - r0) * (y - y0)) / Math.max(1e-6, y1 - y0);
    }
    return Ra;
  };
  const bites = p.bites ?? 6, Rb = 0.021, depth = 0.012;
  const TH = Array.from({ length: bites }, (_, i) => i * (TAU / bites) + ((i % 2) - 0.5) * 0.12);
  const DY = [0.004, -0.003, 0.005, -0.002, 0.003, -0.004];
  const C = TH.map((th, i) => {
    const y = ycA + DY[i % DY.length], d = rAt(y) + Rb - depth;
    return V3(Math.sin(th) * d, y, Math.cos(th) * d);
  });
  const dent = (count) => {
    const P = V3(0, 0, 0), D = V3(0, 0, 0), up = V3(0, 1, 0), e2 = V3(0, 0, 0);
    for (let v = 0; v < gp.count; v++) {
      P.set(orig[v * 3], orig[v * 3 + 1], orig[v * 3 + 2]);
      const x0 = P.x, y0 = P.y, z0 = P.z;
      for (let j = 0; j < count; j++) {
        D.subVectors(P, C[j]);
        const l = D.length();
        if (l >= Rb * 1.04) continue;
        e2.set(Math.cos(TH[j]), 0, -Math.sin(TH[j])); // asse laterale del morso j
        const scal = 1 + 0.035 * Math.sin(7 * Math.atan2(D.dot(e2), D.dot(up)));
        if (l < Rb * scal) P.copy(C[j]).addScaledVector(D, (Rb * scal) / Math.max(l, 1e-6));
      }
      gp.setXYZ(v, P.x, P.y, P.z);
      flesh[v] = SM(Math.hypot(P.x - x0, P.y - y0, P.z - z0), 0.0003, 0.0012);
    }
    gp.needsUpdate = true;
    geo.attributes.flesh.needsUpdate = true;
    smooth(geo);
    geo.computeBoundingSphere();
  };
  place(S, 'ball', { yc: ycA, zmin: 0, r: Ra });
  let shown = -1, target = 0, wait = 0;
  S.root.userData.eat = {
    mode: 'apple', cycle: p.cycle ?? 2.3, bites, grip: S.grip, grasp: S.grasp, q: S.mount.quaternion, len: Ra * 2,
    tip(out, i) {
      const k = THREE.MathUtils.clamp(i, 0, bites - 1), y = ycA + DY[k % DY.length];
      return toHold(S, out.set(0, y, Ra + rAt(y) * 0.9));
    },
    setProgress(k) {
      const i = THREE.MathUtils.clamp(Math.round(k * bites), 0, bites);
      if (i === shown) return;
      dent(i);
      apple.visible = S.food.visible = i < bites;
      target = -TH[Math.min(i, bites - 1)];
      if (shown < 0) spin.rotation.y = target;
      else wait = 0.4; // la mela si gira solo dopo essersi allontanata dalla bocca
      shown = i;
    },
    update(dt) {
      if (spin.rotation.y === target) return;
      if (wait > 0) { wait -= dt; return; }
      spin.rotation.y += (target - spin.rotation.y) * Math.min(1, dt * 5);
      if (Math.abs(target - spin.rotation.y) < 1e-3) spin.rotation.y = target;
    },
  };
  return S.root;
}

/** Haring: aringa cruda olandese pulita (i due filetti uniti alla coda, pelle argentata fuori), cipolla tritata;
 *  si tiene per la coda e si cala in bocca dall'alto. */
function buildHaring(p) {
  const S = shell(), cut = new Cutter(S.food);
  const L = 0.15, hwM = 0.0175, htM = 0.0062;
  const hw = (t) => hwM * (0.24 + 0.76 * SM(t, 0.02, 0.55)), ht = (t) => htM * (0.4 + 0.6 * SM(t, 0.02, 0.45));
  const cap = (t) => Math.sqrt(Math.max(0, Math.min(1, t / 0.02, (1 - t) / 0.05)));
  const pts = [];
  for (let i = 0; i <= 12; i++) pts.push(V3(0, 0, (i / 12) * L));
  const geo = tubeA(pts, (t, a) => Math.max(0.0002, cap(t) / Math.sqrt(Math.sin(a) ** 2 / hw(t) ** 2 + Math.cos(a) ** 2 / ht(t) ** 2)), 90, 32);
  const uv = geo.attributes.uv, silver = C3(0xc8ced4), dark = C3(0x34404c), belly = C3(0xe6e8ea), meat = C3(0xd89888);
  paintVerts(geo, (x, y, z, nx, ny, nz, i, c) => {
    const t = uv.getY(i) / 4, s = x / Math.max(1e-4, hw(t));
    c.copy(silver).lerp(belly, SM(-s, 0, 0.8)).lerp(dark, SM(s, 0.35, 0.95) * 0.85).lerp(meat, SM(-s, 0.75, 1) * 0.5);
    c.lerp(meat, SM(t, 0.95, 1) * 0.75); // la testa è tagliata: si vede la carne
    c.multiplyScalar(0.88 + 0.12 * noise3(x * 300, y * 300, z * 80, 2));
  });
  uvScale(geo, 6, 3);
  const skin = fm(0xffffff, { vc: true, detail: 'skin', height: 'hscale', bump: 0.6, rough: 0.28, cc: 0.6, ccr: 0.2, metal: 0.35 });
  cuttable(cut, mesh(geo, skin, S.food), 0xe0a898);
  const fs = new THREE.Shape();
  fs.moveTo(-0.0035, 0.002);
  fs.lineTo(0.0035, 0.002);
  fs.quadraticCurveTo(0.012, -0.012, 0.021, -0.031);
  fs.quadraticCurveTo(0.008, -0.022, 0, -0.019);
  fs.quadraticCurveTo(-0.008, -0.022, -0.021, -0.031);
  fs.quadraticCurveTo(-0.012, -0.012, -0.0035, 0.002);
  const fg = new THREE.ShapeGeometry(fs, 10);
  fg.rotateX(Math.PI / 2); // forma (x, y) → (x, 0, y): la pinna si apre verso −z, nel piano della larghezza
  const fin = mesh(fg, fm(0x8a929c, { rough: 0.35, cc: 0.5, metal: 0.2, side: THREE.DoubleSide }), S.food, 0, 0, 0.004);
  cuttable(cut, sprinkle(S.food, { n: 40, r: 0.0022, mat: fm(0xf2eee2, { rough: 0.3, cc: 0.5, ccr: 0.15, sheen: 0.2 }), seed: 61, box: true, at: (rnd, P) => {
    const t = 0.25 + rnd() * 0.7, w = hw(t), x = (rnd() - 0.5) * 1.4 * w;
    P.set(x, ht(t) * Math.sqrt(Math.max(0, 1 - (x / w) ** 2)) * 0.95 + 0.0008, t * L);
  } }), 'thin');
  place(S, 'pinch', { zg: 0.004, r: 0.0042 });
  S.root.userData.eat = biteRig(S, cut, { len: L, W: hwM * 2, yc: 0, bites: p.bites ?? 3, cycle: 2.6, minZ: 0.045, R0: 0.022, mode: 'haring', stay: [fin] });
  return S.root;
}

/* ---------------------------------------------------------------------------------------------------------------
   C. Piatti da mangiare con due mani. La sinistra tiene vaschetta, ciotola, cono o sacchetto; la destra la posata
   (forchetta, cucchiaio, bacchette, stuzzicadenti) oppure le dita. Ogni boccone è un pezzo vero che passa dal
   contenitore alla posata e poi alla bocca; riso, zuppe e creme si abbassano a ogni cucchiaiata.
   --------------------------------------------------------------------------------------------------------------- */


/* Mappe dei piatti in vaschetta ------------------------------------------------------------------------------- */
COLOR.curry = (g, w, h, rnd) => {
  fill(g, w, h, '#a2321a');
  blobs(g, w, h, rnd, 26, 6, 18, '190,66,28', 0.5);
  blobs(g, w, h, rnd, 14, 4, 10, '112,28,12', 0.45);
  dots(g, w, h, rnd, 280, 0.6, 1.7, '228,160,44', 0.75);
  dots(g, w, h, rnd, 50, 1, 2.6, '255,214,160', 0.3);
};
COLOR.beans = (g, w, h, rnd) => {
  fill(g, w, h, '#b8401c');
  for (let i = 0; i < 150; i++) {
    const x = rnd() * w, y = rnd() * h, a = rnd() * Math.PI;
    g.fillStyle = rnd() < 0.5 ? '#de7a3a' : '#cc662c';
    g.beginPath(); g.ellipse(x, y, 7, 4.6, a, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,226,186,0.5)';
    g.beginPath(); g.ellipse(x - 1.6, y - 1.2, 2.4, 1.2, a, 0, TAU); g.fill();
  }
  blobs(g, w, h, rnd, 18, 6, 14, '140,36,14', 0.3);
};
COLOR.broth = (g, w, h, rnd) => {
  fill(g, w, h, '#e6d0a6');
  blobs(g, w, h, rnd, 20, 10, 30, '210,180,132', 0.4);
  for (let i = 0; i < 90; i++) {
    const x = rnd() * w, y = rnd() * h, r = 1.5 + rnd() * 6;
    g.fillStyle = 'rgba(236,186,84,0.35)'; g.strokeStyle = 'rgba(196,146,58,0.55)'; g.lineWidth = 1;
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.stroke();
  }
};
COLOR.goulash = (g, w, h, rnd) => {
  fill(g, w, h, '#8a2a12');
  blobs(g, w, h, rnd, 24, 8, 24, '168,58,24', 0.45);
  for (let i = 0; i < 70; i++) {
    const x = rnd() * w, y = rnd() * h, r = 1.5 + rnd() * 7;
    g.fillStyle = 'rgba(234,118,38,0.45)';
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }
  dots(g, w, h, rnd, 120, 0.6, 1.4, '58,14,6', 0.5);
};
COLOR.acai = (g, w, h, rnd) => {
  fill(g, w, h, '#3c1236');
  blobs(g, w, h, rnd, 26, 8, 26, '90,32,82', 0.5);
  blobs(g, w, h, rnd, 18, 4, 12, '28,6,26', 0.5);
  dots(g, w, h, rnd, 120, 0.6, 1.5, '156,88,146', 0.35);
};
COLOR.granita = (g, w, h, rnd) => {
  fill(g, w, h, '#efe282');
  dots(g, w, h, rnd, 900, 0.6, 2, '255,255,236', 0.55);
  dots(g, w, h, rnd, 300, 0.5, 1.4, '208,190,84', 0.45);
};
COLOR.tiramisu = (g, w, h, rnd) => {
  // Strati dal basso: savoiardi, mascarpone, savoiardi, mascarpone, cacao (v = altezza)
  const bands = [[0, 0.27, '#7e4e2a'], [0.27, 0.53, '#f3e6c6'], [0.53, 0.74, '#8a5830'], [0.74, 0.97, '#f5e9ca'], [0.97, 1, '#4a2a16']];
  for (const [a, b, c] of bands) { g.fillStyle = c; g.fillRect(0, (1 - b) * h, w, (b - a) * h + 1); }
  blobs(g, w, h, rnd, 30, 3, 9, '90,56,30', 0.18);
};
COLOR.kimbap = (g, w, h, rnd) => {
  const cx = w / 2, cy = h / 2, R = w / 2;
  fill(g, w, h, '#18221a');
  g.save();
  g.beginPath(); g.arc(cx, cy, R * 0.9, 0, TAU); g.clip();
  fill(g, w, h, '#f3efe6');
  dots(g, w, h, rnd, 520, 1.2, 2.4, '255,255,252', 0.9, 1.8, 0.8);
  dots(g, w, h, rnd, 220, 0.6, 1.2, '186,176,156', 0.45, 1.6, 0.7);
  const bits = [['#f2c62a', 0, 0, 0.17, 0.12], ['#e8742a', -0.22, -0.16, 0.13, 0.06], ['#2f6a1e', 0.22, -0.14, 0.13, 0.06],
    ['#f6d65a', -0.2, 0.18, 0.14, 0.07], ['#e8808c', 0.2, 0.2, 0.12, 0.07], ['#6a3a22', 0, -0.32, 0.12, 0.05]];
  for (const [c, x, y, rw, rh] of bits) {
    g.fillStyle = c;
    g.beginPath(); g.ellipse(cx + x * R, cy + y * R, rw * R, rh * R, rnd() * 0.6 - 0.3, 0, TAU); g.fill();
  }
  g.restore();
};
COLOR.chashu = (g, w, h, rnd) => {
  const cx = w / 2, cy = h / 2;
  fill(g, w, h, '#5e2c14');
  for (let k = 0; k < 6; k++) {
    const r = (w / 2) * (0.9 - k * 0.14);
    g.fillStyle = k % 2 ? '#efdcc2' : '#c47e62';
    g.beginPath();
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * TAU, rr = r * (1 + Math.sin(a * 3 + k * 1.7) * 0.07);
      if (i) g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); else g.moveTo(cx + rr, cy);
    }
    g.fill();
  }
  blobs(g, w, h, rnd, 12, 4, 10, '90,40,20', 0.25);
};
COLOR.eggHalf = (g, w, h) => {
  fill(g, w, h, '#f7f2e8');
  const gr = g.createRadialGradient(w / 2, h * 0.52, 0, w / 2, h * 0.52, w * 0.31);
  gr.addColorStop(0, '#ee8410'); gr.addColorStop(0.72, '#f2a42a'); gr.addColorStop(1, 'rgba(242,196,96,0)');
  g.fillStyle = gr;
  g.beginPath(); g.ellipse(w / 2, h * 0.52, w * 0.31, h * 0.3, 0, 0, TAU); g.fill();
};
COLOR.zeppoline = (g, w, h, rnd) => {
  fill(g, w, h, '#d49e3e');
  blobs(g, w, h, rnd, 30, 4, 14, '158,98,28', 0.45);
  blobs(g, w, h, rnd, 20, 3, 10, '250,214,130', 0.4);
  dots(g, w, h, rnd, 140, 1, 3, '38,68,28', 0.85);
};
COLOR.mix_bhaji = mixDrawer(['#c24c1c', '#d45c28', '#b2401a', '#e07838', '#5a8a2a', '#c24c1c'], 180);
COLOR.mix_jollof = mixDrawer(['#cc4c26', '#de662e', '#c0421c', '#ee8a40', '#e8ae6c'], 320);
COLOR.mix_koshari = mixDrawer(['#ece2cc', '#8a5a2e', '#e6c268', '#c6943a', '#b62e1c', '#5a3418'], 260);
COLOR.mix_pasta = mixDrawer(['#e49c48', '#c44e1c', '#eebe5e', '#d48838', '#f4dc9c', '#a43e18'], 200);

/* Contenitori -------------------------------------------------------------------------------------------------- */
/**
 * Contorno di un rettangolo arrotondato (2·hw lungo x, 2·hl lungo z, raggio r) percorso con l'angolo crescente da +X
 * verso +Z: con le righe che salgono le facce guardano fuori. samples = [segmento, frazione], arc = lunghezze.
 */
function rrPath(hw, hl, r, nC = 6, step = 0.012) {
  r = Math.min(r, hw * 0.98, hl * 0.98);
  const sx = hw - r, sz = hl - r, A = (Math.PI / 2) * r;
  const segs = [2 * sz, A, 2 * sx, A, 2 * sz, A, 2 * sx, A], samples = [], arc = [];
  let s = 0;
  segs.forEach((L, i) => {
    const n = i % 2 ? nC : Math.max(1, Math.ceil(L / step));
    for (let k = 0; k < n; k++) { samples.push([i, k / n]); arc.push(s + (L * k) / n); }
    s += L;
  });
  samples.push([0, 0]); arc.push(s); // la cucitura chiude il giro con le UV continue
  const pt = (i, f, d, out) => {
    const R = r + d;
    switch (i) {
      case 0: return out.set(sx + R, 0, -sz + 2 * sz * f);
      case 2: return out.set(sx - 2 * sx * f, 0, sz + R);
      case 4: return out.set(-sx - R, 0, sz - 2 * sz * f);
      case 6: return out.set(-sx + 2 * sx * f, 0, -sz - R);
      default: {
        const cx = i === 1 || i === 7 ? sx : -sx, cz = i === 1 || i === 3 ? sz : -sz, a = ((i - 1) / 2 + f) * (Math.PI / 2);
        return out.set(cx + Math.cos(a) * R, 0, cz + Math.sin(a) * R);
      }
    }
  };
  return { samples, arc, P: s, pt };
}
function gridGeo(pos, uv, rows, cols) {
  const idx = [];
  for (let j = 0; j < rows; j++) for (let k = 0; k < cols - 1; k++) {
    const a = j * cols + k;
    idx.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return smooth(g);
}
/**
 * Vaschetta a pareti svasate (cartone, polpa, legno, plastica): fondo e pareti sottili, origine al centro del fondo,
 * lunghezza lungo z. crumple = carta stropicciata (sacchetti).
 */
function trayGeo({ w, l, h, r = 0.012, flare = 0.008, nH = 5, nB = 4, crumple = 0, seed = 3 }) {
  const path = rrPath(w / 2, l / 2, r), P = new THREE.Vector3(), cols = path.samples.length;
  const pos = [], uv = [];
  for (let j = 0; j <= nH; j++) {
    const t = j / nH, y = h * t;
    path.samples.forEach(([i, f], k) => {
      path.pt(i, f, flare * t, P);
      let yy = y, dd = 0;
      if (crumple) {
        dd = noise3(P.x * 50, y * 50, P.z * 50, seed) * crumple * (0.3 + t);
        if (j === nH) yy += noise3(P.x * 30, 0, P.z * 30, seed + 4) * crumple * 3;
      }
      const l2 = Math.hypot(P.x, P.z) || 1;
      pos.push(P.x + (P.x / l2) * dd, yy, P.z + (P.z / l2) * dd);
      uv.push(path.arc[k] / 0.07, y / 0.07);
    });
  }
  const wall = gridGeo(pos, uv, nH, cols);
  const bp = [], bu = [];
  for (let m = 0; m <= nB; m++) {
    const s = m / nB;
    path.samples.forEach(([i, f]) => {
      path.pt(i, f, 0, P);
      bp.push(P.x * s, 0, P.z * s);
      bu.push((P.x * s) / 0.07, (P.z * s) / 0.07);
    });
  }
  return mergeGeos([wall, gridGeo(bp, bu, nB, cols)]);
}
/** Bordo arrotolato della vaschetta (cordoncino lungo il contorno in alto). */
function trayRim({ w, l, h, r = 0.012, flare = 0.008 }, rr = 0.0009) {
  const path = rrPath(w / 2, l / 2, r, 5, 0.01), P = new THREE.Vector3(), pts = [];
  path.samples.slice(0, -1).forEach(([i, f]) => pts.push(path.pt(i, f, flare + rr * 0.3, P).clone().setY(h)));
  return tube(pts, () => rr, pts.length * 2, 6, true);
}
/** Vaschetta completa: pareti, fondo e bordo nel gruppo del contenitore. */
function addTray(parent, o, mat, rimMat = mat) {
  const m = mesh(trayGeo(o), mat, parent);
  if (o.rim !== 0) mesh(trayRim(o, o.rim ?? 0.0009), rimMat, parent, 0, 0, 0, false);
  return m;
}
/** Contenitore tondo sottile: profilo [[r, y]] dal centro del fondo al bordo, più il bordo arrotolato. */
function addBowl(parent, prof, mat, rr = 0.0012, seg = 44) {
  const m = mesh(smooth(lathe(prof, seg)), mat, parent);
  const [R, H] = prof[prof.length - 1];
  const rim = new THREE.TorusGeometry(R + rr * 0.2, rr, 6, seg + 4);
  rim.rotateX(Math.PI / 2);
  mesh(rim, mat, parent, 0, H, 0, false);
  return m;
}
/** Raggio interno di un profilo [[r, y]] alla quota y (interpolato). */
function radiusAt(prof, y) {
  for (let i = 1; i < prof.length; i++) {
    const [r0, y0] = prof[i - 1], [r1, y1] = prof[i];
    if (y <= y1 || i === prof.length - 1) return y1 > y0 ? THREE.MathUtils.lerp(r0, r1, CL((y - y0) / (y1 - y0), 0, 1)) : r1;
  }
  return prof[prof.length - 1][0];
}
/** Profilo di un bicchiere o di una ciotola dritta: fondo rB, bocca rT, alta H (fondo con lo spigolo arrotondato). */
function cupProfile(rB, rT, H, round = 0.004) {
  const p = [[0, 0], [rB - round, 0], [rB - round * 0.3, round * 0.25], [rB, round]];
  for (let i = 1; i <= 6; i++) { const t = i / 6; p.push([rB + (rT - rB) * t, round + (H - round) * t]); }
  return p;
}
/** Cono di carta con la punta in basso: la bocca sale dietro (phi0) e il lembo di carta si sovrappone sul fianco. */
function addCone(parent, { rT, H, mat, slant = 0.2, phi0 = Math.PI, seg = 40 }) {
  const prof = [];
  for (let i = 0; i <= 10; i++) { const t = i / 10; prof.push([0.0008 + (rT - 0.0008) * t, H * t]); }
  const skew = (g, k = 1) => {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      p.setY(i, p.getY(i) * (1 + slant * Math.max(0, Math.cos(Math.atan2(x, z) - phi0))) * k);
    }
    return smooth(g);
  };
  const m = mesh(skew(lathe(prof, seg)), mat, parent);
  const flap = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r * 1.03 + 0.0004, y)), 14, phi0 + 0.6, 1.5);
  mesh(skew(flap, 0.985), mat, parent, 0, 0, 0, false);
  return { mesh: m, rAt: (y) => 0.0008 + (rT - 0.0008) * CL(y / H, 0, 1) };
}

/** Il cibo dentro il cono si appoggia alla carta senza bucarla: i vertici oltre la parete rientrano (geometrie proprie). */
function fitCone(F, obj, cone, H) {
  F.updateMatrixWorld(true);
  const inv = F.matrixWorld.clone().invert(), M = new THREE.Matrix4();
  obj.traverse((o) => {
    if (!o.isMesh) return;
    M.multiplyMatrices(inv, o.matrixWorld);
    const g = o.geometry.clone().applyMatrix4(M), p = g.attributes.position;
    let hit = false;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y > H) continue;
      const r = Math.hypot(p.getX(i), p.getZ(i)), k = Math.max(0.001, cone.rAt(y) - 0.0014) / Math.max(1e-6, r);
      if (k < 1) { p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); hit = true; }
    }
    if (!hit) return;
    g.applyMatrix4(M.invert());
    o.geometry = smooth(g);
  });
  return obj;
}

/* Posate ------------------------------------------------------------------------------------------------------- */
/** Forchetta estrusa lungo z (manico da z = 0, n rebbi verso z = len): la testa sale verso le punte (+Y = lato del
 *  cibo). yAt(z) = quota della linea media. */
function forkGeo(len, n = 4, hwHead = 0.0115, hwHandle = 0.0062, t = 0.0018, { lift = 0.06, endLift = 0.02 } = {}) {
  const yN = len * 0.6, yH = len * 0.74, yT = len * 0.8;
  const tw = (2 * hwHead) / (n + 0.6 * (n - 1)), gw = tw * 0.6;
  const hwEnd = hwHandle * 1.1, hwNeck = Math.max(hwHandle * 0.55, Math.min(hwHead * 0.5, tw));
  const R = [];
  for (let i = 1; i <= 6; i++) { const a = -Math.PI / 2 + (i / 6) * (Math.PI / 2); R.push([Math.cos(a) * hwEnd, hwEnd + Math.sin(a) * hwEnd]); }
  for (let i = 1; i <= 8; i++) { const k = i / 8; R.push([THREE.MathUtils.lerp(hwEnd, hwNeck, SM(k, 0, 1)), hwEnd + (yN - hwEnd) * k]); }
  for (let i = 1; i <= 6; i++) { const k = i / 6; R.push([hwNeck + (hwHead - hwNeck) * SM(k, 0, 1), yN + (yH - yN) * k]); }
  R.push([hwHead, yT]);
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  for (const [x, y] of R) s.lineTo(x, y);
  for (let k = 0; k < n; k++) {
    const xr = hwHead - k * (tw + gw), xl = xr - tw, top = len - tw / 2;
    s.lineTo(xr, top);
    s.absarc((xr + xl) / 2, top, tw / 2, 0, Math.PI, false);
    if (k < n - 1) { s.lineTo(xl, yT + gw / 2); s.absarc(xl - gw / 2, yT + gw / 2, gw / 2, 0, -Math.PI, true); }
  }
  for (let i = R.length - 1; i >= 0; i--) s.lineTo(-R[i][0], R[i][1]);
  const geo = new THREE.ExtrudeGeometry(s, { depth: t * 0.6, bevelEnabled: true, bevelThickness: t * 0.2, bevelSize: Math.min(t * 0.3, gw * 0.28), bevelSegments: 2, curveSegments: 5 });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, t * 0.3, 0);
  const yAt = (z) => { const u = z / len; return lift * len * Math.max(0, (u - 0.55) / 0.45) ** 2 + endLift * len * Math.max(0, (0.22 - u) / 0.22) ** 2; };
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + yAt(p.getZ(i)));
  geo.computeVertexNormals();
  return { geo, yAt };
}
/** Cucchiaio: manico estruso e coppa a mezzo ellissoide con il bordo nel piano del manico (zB = centro della coppa). */
function spoonGeo(len, { bw = 0.036, bl = 0.05, bd = 0.011, hw = 0.0062, t = 0.0022, lift = 0.035 } = {}) {
  const zB = len - bl * 0.5, yN = len - bl * 0.92, hwEnd = hw * 1.3, hwNeck = hw * 0.62;
  const R = [];
  for (let i = 1; i <= 6; i++) { const a = -Math.PI / 2 + (i / 6) * (Math.PI / 2); R.push([Math.cos(a) * hwEnd, hwEnd + Math.sin(a) * hwEnd]); }
  for (let i = 1; i <= 10; i++) { const k = i / 10; R.push([THREE.MathUtils.lerp(hwEnd, hwNeck, SM(k, 0, 1)), hwEnd + (yN - hwEnd) * k]); }
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  for (const [x, y] of R) s.lineTo(x, y);
  for (let i = R.length - 1; i >= 0; i--) s.lineTo(-R[i][0], R[i][1]);
  const handle = new THREE.ExtrudeGeometry(s, { depth: t * 0.6, bevelEnabled: true, bevelThickness: t * 0.2, bevelSize: t * 0.3, bevelSegments: 2, curveSegments: 4 });
  handle.rotateX(Math.PI / 2);
  handle.translate(0, t * 0.3, 0);
  const yAt = (z) => lift * len * Math.max(0, (0.62 - z / len) / 0.62) ** 2;
  const p = handle.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + yAt(p.getZ(i)));
  handle.computeVertexNormals();
  const bowl = new THREE.SphereGeometry(1, 28, 12, 0, TAU, Math.PI / 2, Math.PI / 2);
  const b = bowl.attributes.position;
  for (let i = 0; i < b.count; i++) {
    const x = b.getX(i), y = b.getY(i), z = b.getZ(i), k = 1 - 0.2 * Math.max(0, -z); // più stretta verso il manico
    b.setXYZ(i, x * (bw / 2) * k, y * bd, z * (bl / 2) + zB);
  }
  smooth(bowl);
  return { geo: mergeGeos([handle, bowl]), zB, bd, bl, bw, yAt };
}
function chopstickGeo(len = 0.215) {
  return smooth(latheZ([[0.0001, 0], [0.0034, 0.0005], [0.0036, 0.004], [0.0028, len * 0.45], [0.0015, len - 0.0006], [0.0001, len]], 8));
}
function toothpickGeo(len = 0.065) {
  return smooth(latheZ([[0.0001, 0], [0.0011, 0.007], [0.0011, len - 0.007], [0.0001, len]], 8));
}
const STEEL_DS = () => fm(0xd2d6da, { rough: 0.2, metal: 1, side: THREE.DoubleSide });
const UTENSIL = {
  fork: () => ({ mode: 'fork', len: 0.19, ...forkGeo(0.19, 4, 0.0118, 0.0062, 0.0019), mat: MAT.steel() }),
  pfork: () => ({ mode: 'fork', len: 0.16, ...forkGeo(0.16, 4, 0.0112, 0.0058, 0.0024, { lift: 0.05 }), mat: MAT.plastic(0xf3f3ef, 0.45) }),
  bfork: () => ({ mode: 'fork', len: 0.16, ...forkGeo(0.16, 4, 0.0112, 0.0058, 0.0024, { lift: 0.05 }), mat: MAT.plastic(0x1c1c1f, 0.4) }),
  pieker: () => ({ mode: 'fork', len: 0.085, ...forkGeo(0.085, 2, 0.0042, 0.0034, 0.0016, { lift: 0.02, endLift: 0 }), mat: MAT.plastic(0xd8261e, 0.35) }),
  wfork: () => ({ mode: 'fork', len: 0.09, ...forkGeo(0.09, 2, 0.0068, 0.0046, 0.0019, { lift: 0, endLift: 0 }), mat: MAT.wood(0xe6cc9a) }),
  spoon: () => ({ mode: 'spoon', len: 0.165, ...spoonGeo(0.165), mat: STEEL_DS() }),
  pspoon: () => ({ mode: 'spoon', len: 0.15, ...spoonGeo(0.15, { bw: 0.033, bl: 0.045, bd: 0.009, hw: 0.0058, t: 0.0026, lift: 0.02 }), mat: fm(0xf4f4f0, { rough: 0.42, cc: 0.2, side: THREE.DoubleSide }) }),
  sticks: () => ({ mode: 'sticks', len: 0.215, geo: chopstickGeo(0.215), mat: MAT.wood(0xdcc092) }),
  pick: () => ({ mode: 'toothpick', len: 0.065, geo: toothpickGeo(0.065), mat: MAT.wood(0xe8d0a0) }),
  hand: () => ({ mode: 'pick', len: 0 }),
};
/** Come sta il boccone sulla posata (rotazione del pezzo nel frame dell'ancora: il suo Y lungo i rebbi o fuori dalle
 *  dita; per il cucchiaio resta dritto nella coppa, per le bacchette di traverso). */
const HOLD = {
  fork: [Math.PI / 2, 0, 0], toothpick: [Math.PI / 2, 0, 0], pick: [Math.PI / 2, 0, 0], spoon: [0, 0, 0], sticks: [0, 0, Math.PI / 2],
};

/* Pezzi -------------------------------------------------------------------------------------------------------- */
/** Patatina: bastoncino squadrato con gli spigoli tondi, un po' curvo, lungo Y e centrato. */
function fryGeo(rnd, s = 0.0085, len = 0.07) {
  const g = new THREE.BoxGeometry(1, 1, 1, 3, 9, 3);
  const p = g.attributes.position, rr = s * 0.28, hx = s / 2 - rr, hy = len / 2 - rr;
  const bend = (rnd() - 0.5) * len * 0.12, sx = 0.9 + rnd() * 0.2, sz = 0.9 + rnd() * 0.2;
  const D = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * s * sx, y = p.getY(i) * len, z = p.getZ(i) * s * sz;
    const cx = CL(x, -hx, hx), cy = CL(y, -hy, hy), cz = CL(z, -hx, hx);
    D.set(x - cx, y - cy, z - cz);
    const l = D.length();
    if (l > 1e-7) D.multiplyScalar(rr / l);
    const yy = cy + D.y;
    p.setXYZ(i, cx + D.x + Math.sin((yy / len + 0.5) * Math.PI) * bend, yy, cz + D.z);
  }
  return lumpy(g, s * 0.05, 240, (rnd() * 1000) | 0);
}
/** Mazzetto di 2-3 patatine quasi parallele (un boccone): una sola geometria lungo Y. */
function fryBundle(rnd, n = 3, s = 0.0085, len = 0.07) {
  const geos = [], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), one = V3(1, 1, 1);
  for (let i = 0; i < n; i++) {
    const g = fryGeo(rnd, s, len * (0.8 + rnd() * 0.35));
    E.set((rnd() - 0.5) * 0.25, rnd() * TAU, (rnd() - 0.5) * 0.25);
    g.applyMatrix4(M.compose(V3((rnd() - 0.5) * s * 1.7, (rnd() - 0.5) * len * 0.14, (rnd() - 0.5) * s * 1.7), Q.setFromEuler(E), one));
    geos.push(g);
  }
  return mergeGeos(geos);
}
/** Tanti pezzetti in un volume (fondo del cono, mucchio di patatine): make(rnd) dà la geometria, at(rnd, P) il posto. */
function heap(n, make, at, seed = 5) {
  const rnd = prng(seed * 9091), geos = [], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), one = V3(1, 1, 1);
  for (let i = 0; i < n; i++) {
    const g = make(rnd);
    at(rnd, P);
    E.set((rnd() - 0.5) * 2.4, rnd() * TAU, (rnd() - 0.5) * 2.4);
    g.applyMatrix4(M.compose(P, Q.setFromEuler(E), one));
    geos.push(g);
  }
  return mergeGeos(geos);
}
/** Pallina bitorzoluta (takoyaki, polpette, pão de queijo, frittelle). */
function ballGeo(r, seed = 1, lump = 0.06, squash = 1) {
  const g = new THREE.IcosahedronGeometry(r, 3);
  g.scale(1, squash, 1);
  return lumpy(g, r * lump, 2.2 / r, seed);
}
/** Pezzo bitorzoluto (boccone di pesce, di patata, di carne). */
function chunkGeo(w, h, d, seed = 1, amp = 0.12) {
  return lumpy(ellipsoid(w, h, d, { square: 0.35, ws: 20, hs: 14 }), Math.min(w, h, d) * amp, 3 / Math.min(w, h, d), seed);
}
/** Cubetto con gli spigoli tondi (patate, carne della zuppa). */
function cubeGeo(s, seed = 1) {
  return lumpy(ellipsoid(s, s * 0.9, s * 1.05, { square: 0.75, ws: 16, hs: 12 }), s * 0.05, 4 / s, seed);
}
/** Fetta tonda col bordo arrotondato (salsiccia, banana, platano): asse Y, centrata. */
function discGeo(r, t, seg = 26) {
  const g = lathe([[0, 0], [r * 0.88, 0], [r * 0.97, t * 0.12], [r, t * 0.5], [r * 0.97, t * 0.88], [r * 0.88, t], [0, t]], seg);
  g.translate(0, -t / 2, 0);
  return smooth(g);
}
/** Grumo di cibo nel cucchiaio o sulla forchetta (riso, purè, crema): mucchietto schiacciato. */
function scoopGeo(r, h, seed = 3) {
  const g = ellipsoid(r * 2, h * 2, r * 2.5, { ws: 18, hs: 10 });
  flatBottom(g, 0.35, 0);
  return lumpy(g, r * 0.1, 2.5 / r, seed);
}
/** Ciuffo di cipollotto (anellini verdi). */
function negiGeo(n, R, y, seed = 7) {
  return heap(n, (rnd) => { const g = new THREE.TorusGeometry(0.0026 + rnd() * 0.001, 0.0007, 4, 9); g.scale(1, 1, 0.6); return g; },
    (rnd, P) => { const a = rnd() * TAU, d = Math.sqrt(rnd()) * R; P.set(Math.cos(a) * d, y, Math.sin(a) * d); }, seed);
}

/* Rig dei piatti a due mani ------------------------------------------------------------------------------------ */
/** Punto locale di o portato nello spazio di root (matrici locali: funziona anche fuori dalla scena). */
function posIn(o, root, out) {
  for (let p = o; p && p !== root; p = p.parent) { p.updateMatrix(); out.applyMatrix4(p.matrix); }
  return out;
}
/** Ingombro delle mesh di o nello spazio di root, visibili o no. */
const _bb = new THREE.Box3(), _bm = new THREE.Matrix4();
function boxIn(o, root) {
  const box = new THREE.Box3();
  o.traverse((c) => {
    if (!c.isMesh) return;
    c.geometry.computeBoundingBox();
    _bm.identity();
    for (let p = c; p && p !== root; p = p.parent) { p.updateMatrix(); _bm.premultiply(p.matrix); }
    box.union(_bb.copy(c.geometry.boundingBox).applyMatrix4(_bm));
  });
  return box;
}

/** Il ciuffo pende verso il basso nel mondo, qualunque sia l'inclinazione della posata (lato x = quello delle bacchette). */
const _hq = new THREE.Quaternion(), _hx = new THREE.Vector3(), _hy = new THREE.Vector3(), _hz = new THREE.Vector3(), _hp = new THREE.Vector3(), _hm = new THREE.Matrix4();
function hangDown(m, anchor) {
  anchor.updateWorldMatrix(true, false);
  anchor.matrixWorld.decompose(_hp, _hq, _hz);
  _hy.set(0, 1, 0).applyQuaternion(_hq.invert());
  _hx.set(1, 0, 0).addScaledVector(_hy, -_hy.x);
  if (_hx.lengthSq() < 1e-4) _hx.set(0, 0, 1).addScaledVector(_hy, -_hy.z);
  _hx.normalize();
  _hz.crossVectors(_hx, _hy);
  m.quaternion.setFromRotationMatrix(_hm.makeBasis(_hx, _hy, _hz));
}

/**
 * Kit di un piatto: S = destra (posata o dita, ancora del boccone), C = sinistra (contenitore). I passi (steps) sono i
 * bocconi in ordine: piece = cosa sparisce dal contenitore, morsel = cosa compare sulla posata, dipAt = dove la posata
 * prende il boccone (spazio del contenitore), grab/tip = punti della posata (presa e bocca, spazio della posata).
 * I riempimenti (fills) si abbassano con i bocconi (own = passi che li consumano, null = tutti); counters ricevono il
 * numero di bocconi presi.
 */
class DishKit {
  constructor(util, p = {}) {
    this.p = p;
    this.S = shell();
    this.C = shell();
    this.anchor = new THREE.Group();
    this.S.food.add(this.anchor);
    this.steps = [];
    this.fills = [];
    this.counters = [];
    this.ticks = []; // movimenti continui (palline che salgono nel sacchetto): fn(dt)
    this.rnd = prng((p.seed || 7) * 31337);
    const U = (this.U = UTENSIL[util]());
    this.mode = U.mode;
    const S = this.S, L = U.len;
    if (U.mode === 'fork') {
      mesh(U.geo, U.mat, S.food);
      this.anchor.position.set(0, U.yAt(L * 0.9) + 0.0015, L * 0.9);
      place(S, 'tool', { zg: L - CL(L * 0.5, 0.05, 0.092), r: 0.0032 });
    } else if (U.mode === 'spoon') {
      mesh(U.geo, U.mat, S.food);
      this.anchor.position.set(0, -U.bd * 0.45, U.zB);
      place(S, 'tool', { zg: L - CL(L * 0.52, 0.05, 0.09), r: 0.0032 });
    } else if (U.mode === 'toothpick') {
      mesh(U.geo, U.mat, S.food, 0, 0, 0, false);
      this.anchor.position.set(0, 0, L - 0.009);
      place(S, 'pinch', { zg: 0.012, r: 0.0012 });
    } else if (U.mode === 'sticks') {
      const a = mesh(U.geo, U.mat, S.food, 0.0075, 0.0006, 0), b = mesh(U.geo, U.mat, S.food, -0.0075, -0.0006, 0);
      const spread = (w) => { const tipX = Math.max(0.0016, w / 2 + 0.0012), ang = Math.atan2(0.0075 - tipX, L); a.rotation.y = -ang; b.rotation.y = ang; };
      spread(0.003);
      this.counters.push((c, st) => spread(st ? st.w : 0.003));
      this.anchor.position.set(0, 0, L - 0.012);
      place(S, 'tool', { zg: L - 0.118, r: 0.0062 });
    } else place(S, 'pinch', { zg: 0 });
  }

  /** Contenitore nella sinistra: 'tray' sul palmo ({ zg, y0 }) o 'cup' nel pugno ({ yg, r }). */
  hold(grip, f = {}) { place(this.C, grip, f); }

  /** Punto che va in bocca per un boccone con centro c e ingombro bb (spazio dell'ancora) → spazio della posata. */
  tipFor(c, bb) {
    const U = this.U;
    if (this.mode === 'spoon') return V3(0, U.bd * 0.8, U.bl * 0.28).add(this.anchor.position);
    const z = bb ? bb.max.z : c.z + 0.01;
    return V3(c.x, c.y, this.mode === 'sticks' ? Math.max(z, U.len - this.anchor.position.z) + 0.002 : z).add(this.anchor.position);
  }

  /** Mette m sulla posata (rotazione rot nel frame dell'ancora, centro in at o nel punto di presa). */
  mountMorsel(m, rot = null, at = null) {
    const r = rot || HOLD[this.mode];
    m.rotation.set(r[0], r[1], r[2]);
    m.position.set(0, 0, 0);
    m.visible = true;
    this.anchor.add(m);
    const b0 = boxIn(m, this.anchor), c = b0.getCenter(new THREE.Vector3()), size = b0.getSize(new THREE.Vector3());
    const offs = at ? V3(...at) : this.mode === 'pick' ? V3(0, 0, size.z * 0.3) : V3(0, 0, 0);
    m.position.copy(offs).sub(c);
    m.visible = false;
    return { offs, bb: boxIn(m, this.anchor) };
  }

  /** Registra il passo successivo nei riempimenti che ne dipendono. */
  own(fills) { for (const f of [].concat(fills || [])) if (f && Array.isArray(f.own)) f.own.push(this.steps.length); }

  /** Boccone da un pezzo del contenitore (anche un galleggiante: la presa lo segue mentre cala). extra = aggiunta sul
   *  boccone (salsa, maionese), nello spazio del pezzo; with = altri oggetti che spariscono insieme; hang = ciuffo che
   *  pende dalla posata (spaghetti: origine nel punto di presa, sempre verso il basso). */
  piece(obj, o = {}) {
    const m = o.hang || obj.clone();
    if (o.extra) m.add(o.extra);
    if (o.hang) { this.anchor.add(m); m.visible = false; }
    const { offs, bb } = o.hang ? { offs: V3(0, 0, 0), bb: new THREE.Box3(V3(-0.003, -0.004, -0.006), V3(0.003, 0.006, 0.006)) } : this.mountMorsel(m, o.rot, o.at);
    const c = localBox(obj).getCenter(new THREE.Vector3()), dipY = o.dipY ?? 0.002, root = this.C.food;
    this.own(o.fills);
    this.steps.push({
      piece: o.with ? [obj, ...[].concat(o.with)] : obj, morsel: m, w: o.w ?? bb.max.x - bb.min.x, hang: !!o.hang, front: bb.max.z,
      dipAt: (out) => { posIn(obj, root, out.copy(c)); out.y += dipY; return out; },
      grab: offs.clone().add(this.anchor.position), tip: this.tipFor(offs, bb),
    });
    return m;
  }

  /** Boccone di un riempimento: morsel costruito dalla ricetta nel frame dell'ancora; with = pezzo preso insieme (la
   *  posata va da lui e sparisce dal contenitore). */
  scoop(fill, morsel, { x = 0, z = 0, with: obj = null, dipY = -0.003, w = 0.026, fills = null } = {}) {
    morsel.visible = true;
    this.anchor.add(morsel);
    const bb = boxIn(morsel, this.anchor), c = bb.getCenter(new THREE.Vector3());
    morsel.visible = false;
    this.own(fills ? [fill, ...[].concat(fills)] : fill);
    const root = this.C.food, oc = obj ? localBox(obj).getCenter(new THREE.Vector3()) : null;
    this.steps.push({
      piece: obj, morsel, w, front: bb.max.z,
      dipAt: obj ? (out) => posIn(obj, root, out.copy(oc)) : (out) => { fill.at(x, z, out); out.y += dipY; return out; },
      grab: c.clone().add(this.anchor.position), tip: this.tipFor(c, bb),
    });
    return morsel;
  }

  /** Riempimento: own = [] perché lo consumino solo i passi che lo nominano, null perché calino con tutti. */
  addFill(f, own = null) { f.own = own; this.fills.push(f); return f; }

  /** Pezzo grande mangiato a bocconi da un capo (frame del pezzo, da z1 verso z0): ogni step(i) aggiunge un boccone
   *  costruito da make(i); cut = Cutter del frame, che toglie la parte già mangiata. */
  slab(frame, cut, { z0, z1, n, y = 0, make, rot = null }) {
    const K = this, f = K.addFill({ set(fr, eaten) { if (eaten <= 0) cut.off(); else cut.straight(z1 - ((z1 - z0) * eaten) / n); frame.visible = eaten < n; } }, []);
    return {
      step(i, fills = null) {
        const local = V3(0, y, z1 - ((z1 - z0) * (i + 0.5)) / n), m = make(i);
        const { offs, bb } = K.mountMorsel(m, rot);
        K.own(fills ? [f, ...[].concat(fills)] : f);
        K.steps.push({ piece: null, morsel: m, w: bb.max.x - bb.min.x, front: bb.max.z, dipAt: (out) => posIn(frame, K.C.food, out.copy(local)), grab: offs.clone().add(K.anchor.position), tip: K.tipFor(offs, bb) });
      },
    };
  }

  /** Rig finale (userData.eat della mano destra): off = contenitore da montare nella sinistra. */
  rig(cycle = 2.4) {
    const K = this, { S, C, steps } = K, bites = steps.length;
    let n = -1, picked = false;
    const refresh = () => {
      const c = Math.max(0, n) + (picked ? 1 : 0);
      steps.forEach((st, j) => {
        if (st.piece) for (const o of [].concat(st.piece)) o.visible = j >= c;
        if (st.morsel) st.morsel.visible = picked && j === n;
      });
      for (const f of K.fills) {
        if (f.own) { let e = 0; for (const j of f.own) if (j < c) e++; f.set(1 - e / Math.max(1, f.own.length), e); }
        else f.set(1 - c / bites, c);
      }
      for (const fn of K.counters) fn(c, picked ? steps[n] : null);
    };
    const at = (i) => steps[THREE.MathUtils.clamp(i, 0, bites - 1)];
    const rig = {
      mode: K.mode, two: true, grip: S.grip, grasp: S.grasp, q: S.mount.quaternion, cycle: Math.max(1.85, Math.min(cycle, 16.5 / bites)), bites, len: K.U.len,
      off: C.root, offGrip: C.grip, offGrasp: C.grasp, offQ: C.mount.quaternion,
      /** Punto da portare alla bocca (spazio della presa destra). */
      tip(out, i) { return toHold(S, out.copy(at(i).tip)); },
      /** Punto della posata che va sul boccone da prendere (spazio della presa destra). */
      grab(out, i) { return toHold(S, out.copy(at(i).grab)); },
      /** Dove sta il boccone i nel contenitore (spazio della presa sinistra). */
      dip(out, i) { at(i).dipAt(out); return toHold(C, out); },
      /** Ciuffo che pende dalla posata (spaghetti): si risucchia. */
      hangs(i) { return at(i).hang; },
      /** Di quanto la posata (o le dita) spinge il boccone oltre le labbra: i pezzi lunghi entrano quasi tutti. */
      depth(i) { const st = at(i); return st.hang ? 0.004 : K.mode === 'pick' ? CL(st.front - 0.004, 0.012, 0.05) : CL(st.front * 1.3, 0.012, 0.022); },
      /** Il boccone passa sulla posata (true) o viene mangiato (false). */
      setMorsel(on) {
        on = !!on && n >= 0 && n < bites;
        if (on === picked) return;
        picked = on;
        if (on && steps[n].morsel) steps[n].morsel.scale.y = steps[n].sy0 ??= steps[n].morsel.scale.y;
        refresh();
      },
      /** Spaghetti risucchiati: il ciuffo si accorcia (k 0..1); gli altri bocconi non cambiano. */
      slurp(k) { const st = picked && steps[n]; if (st && st.hang) st.morsel.scale.y = Math.max(0.03, 1 - k); },
      setProgress(k) {
        const i = THREE.MathUtils.clamp(Math.round(k * bites), 0, bites);
        if (i === n) return;
        n = i;
        if (n >= bites) picked = false;
        refresh();
      },
      update(dt) {
        for (const fn of K.ticks) fn(dt);
        if (picked && steps[n].hang) hangDown(steps[n].morsel, K.anchor);
      },
    };
    rig.setProgress(0);
    S.root.userData.eat = rig;
    C.root.name = 'handfood-off';
    return S.root;
  }
}

/**
 * Superficie che cala in un contenitore tondo (zuppa, brodo, salsa): disco al livello y(fr) largo come la parete; i
 * galleggianti (floaters) scendono e si stringono con lei. curve < 1 = cala soprattutto alla fine.
 */
function surfaceFill(K, { y0, y1, rAt, mat, floaters = [], seg = 40, curve = 1, own = null }) {
  const R1 = rAt(y1), disc = new THREE.CircleGeometry(1, seg).rotateX(-Math.PI / 2);
  const m = mesh(disc, mat, K.C.food, 0, y1, 0, false);
  m.scale.set(R1, 1, R1);
  const fl = floaters.map((o) => ({ o, x: o.position.x, z: o.position.z, dy: o.position.y - y1 }));
  const f = {
    y: y1, s: 1, mesh: m,
    set(fr) {
      const k = Math.pow(CL(fr, 0, 1), curve);
      f.y = THREE.MathUtils.lerp(y0, y1, k);
      f.s = rAt(f.y) / R1;
      m.position.y = f.y;
      m.scale.set(R1 * f.s, 1, R1 * f.s);
      for (const q of fl) q.o.position.set(q.x * f.s, f.y + q.dy, q.z * f.s);
    },
    at(x, z, out) { return out.set(x * f.s, f.y, z * f.s); },
  };
  return K.addFill(f, own);
}
/**
 * Mucchio che si abbassa e si restringe (riso, purè, frittura in fondo al cono): mesh con la base in y = base, scala
 * (s, sy, s); hAt(x, z) = altezza del mucchio intero sopra la base.
 */
function moundFill(K, m, { base = 0, sMin = 0.55, hMin = 0.25, floaters = [], hAt = () => 0, own = null, hide = true }) {
  m.position.y = base;
  const fl = floaters.map((o) => ({ o, x: o.position.x, y: o.position.y - base, z: o.position.z }));
  const f = {
    s: 1, sy: 1, mesh: m,
    set(fr) {
      fr = CL(fr, 0, 1);
      f.s = THREE.MathUtils.lerp(sMin, 1, fr);
      f.sy = THREE.MathUtils.lerp(hMin, 1, fr);
      m.scale.set(f.s, f.sy, f.s);
      if (hide) m.visible = fr > 0.001;
      for (const q of fl) q.o.position.set(q.x * f.s, base + q.y * f.sy, q.z * f.s);
    },
    at(x, z, out) { return out.set(x * f.s, base + hAt(x, z) * f.sy, z * f.s); },
  };
  return K.addFill(f, own);
}
/**
 * Riempimento solido in un bicchiere (tiramisù, granita, skyr): la cavità piena (profilo chiuso) tagliata in piano mentre
 * cala; layers(y) = colore della sezione alla quota y; i galleggianti scendono con lei.
 */
function cupFill(K, prof, mat, { y0, y1, layers, curve = 1, insideMap = 0, floaters = [], own = null }) {
  const cut = new Cutter(K.C.food), geo = smooth(lathe(prof, 40));
  let H = 0;
  for (const [, y] of prof) H = Math.max(H, y);
  const p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, uv.getX(i), p.getY(i) / H); // u continua lungo il giro: nessuna cucitura
  const m = cuttable(cut, mesh(geo, mat, K.C.food, 0, 0, 0, false), layers(y1), insideMap);
  const R1 = Math.max(1e-4, radiusAt(prof, y1));
  const fl = floaters.map((o) => ({ o, x: o.position.x, z: o.position.z, dy: o.position.y - y1 }));
  const f = {
    y: y1, s: 1, mesh: m,
    set(fr) {
      fr = CL(fr, 0, 1);
      f.y = THREE.MathUtils.lerp(y0, y1, Math.pow(fr, curve));
      f.s = radiusAt(prof, f.y) / R1;
      if (fr >= 0.999) cut.off(); else cut.flatY(f.y);
      m.visible = fr > 0.001;
      mat.userData.cutInside?.set(layers(f.y));
      for (const q of fl) q.o.position.set(q.x * f.s, f.y + q.dy, q.z * f.s);
    },
    at(x, z, out) { return out.set(x * f.s, f.y, z * f.s); },
  };
  return K.addFill(f, own);
}

/* Bocconi da posata ------------------------------------------------------------------------------------------- */
/** Liquido nella coppa del cucchiaio (frame dell'ancora: centro della coppa). */
function spoonLiquid(K, mat) {
  const U = K.U, g = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2);
  g.scale((U.bw / 2) * 0.88, 1, (U.bl / 2) * 0.86);
  const m = new THREE.Mesh(g, mat);
  m.position.set(0, U.bd * 0.33, 0.001);
  return m;
}
/** Grumo (riso, crema, purè) sulla posata: sul cucchiaio nella coppa, sulla forchetta appoggiato sui rebbi. */
function lumpMorsel(K, geo, mat, extra = []) {
  const g = new THREE.Group(), m = new THREE.Mesh(geo, mat);
  m.position.set(0, K.mode === 'spoon' ? K.U.bd * 0.32 : 0.004, 0);
  g.add(m);
  for (const e of extra) g.add(e);
  return g;
}
/** Posti in griglia (cols colonne) dentro w × l, con un po' di disordine. */
function grid(n, cols, w, l, rnd, j = 0.18) {
  const rows = Math.ceil(n / cols), out = [];
  for (let i = 0; i < n; i++) {
    const c = i % cols, r = Math.floor(i / cols);
    out.push([(cols === 1 ? 0 : (c / (cols - 1) - 0.5) * w) + ((rnd() - 0.5) * j * w) / cols, (rows === 1 ? 0 : (r / (rows - 1) - 0.5) * l) + ((rnd() - 0.5) * j * l) / rows]);
  }
  return out;
}
/** Piatto di carta (bordo ondulato) o di acciaio (flutes = 0): ritorna il raggio del fondo piatto. */
function plateGeo(R, h = 0.0135, flutes = 44) {
  const g = lathe([[0, 0], [R * 0.62, 0], [R * 0.7, h * 0.15], [R * 0.86, h * 0.66], [R * 0.95, h * 0.93], [R, h]], 72);
  if (flutes) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z);
      if (r > R * 0.66) p.setY(i, p.getY(i) + Math.sin(Math.atan2(x, z) * flutes) * 0.0006 * SM(r, R * 0.66, R * 0.8));
    }
  }
  return smooth(g);
}
function addPlate(K, R = 0.1, mat = MAT.paper('plain'), flutes = 44, h = 0.0135) {
  mesh(plateGeo(R, h, flutes), mat, K.C.food);
  const rim = new THREE.TorusGeometry(R, 0.001, 5, 96).rotateX(Math.PI / 2);
  mesh(rim, mat, K.C.food, 0, h, 0, false);
  K.hold('tray', { zg: 0.01 });
  return R * 0.62;
}

/* Ricette in vaschetta e nel piatto -------------------------------------------------------------------------- */
const DS = THREE.DoubleSide;
function group(parent, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}
/** Ciuffo di salsa con la punta (panna acida, senape, maionese): base di raggio r, alto h. */
function dollopGeo(r, h, seed = 3) {
  const g = lathe([[0.0001, 0], [r * 0.9, 0], [r, h * 0.18], [r * 0.86, h * 0.55], [r * 0.5, h * 0.84], [r * 0.16, h], [0.0001, h * 1.04]], 28);
  return lumpy(g, r * 0.05, 1.6 / r, seed);
}
/** Cupola (riso, purè, crema): dal bordo (raggio R, quota y0) al centro (quota y1), faccia verso l'alto. */
function domeGeo(R, y0, y1, seed = 3, lump = 0.0015, freq = 160) {
  const pts = [];
  for (let i = 10; i >= 0; i--) { const t = i / 10; pts.push([R * t, y1 - (y1 - y0) * t * t]); }
  return lumpy(lathe(pts, 40), lump, freq, seed);
}
const domeAt = (R, y0, y1) => (x, z) => { const t = Math.min(1, Math.hypot(x, z) / R); return y1 - (y1 - y0) * t * t; };
/** Ricciolo di salsa sulla cima di una sfera di raggio R (maionese dei takoyaki). */
function capSquiggle(R, rnd, r = 0.001, amp = 0.0062) {
  const pts = [], ph = rnd() * TAU;
  for (let k = 0; k <= 24; k++) {
    const t = k / 24, x = Math.sin(t * 3 * Math.PI + ph) * amp, z = (t - 0.5) * R * 1.45;
    pts.push(V3(x, Math.sqrt(Math.max(0, R * R - x * x - z * z)) + r * 0.6, z));
  }
  return tube(pts, (t) => r * Math.min(1, t * 10, (1 - t) * 10 + 0.3), 60, 6);
}
/** Fiocchi di katsuobushi arricciati sopra una sfera di raggio R. */
function bonitoGeo(R, seed) {
  return heap(9, (r) => {
    const g = new THREE.PlaneGeometry(0.007 + r() * 0.004, 0.0045 + r() * 0.003, 4, 2), p = g.attributes.position, c = (r() - 0.5) * 140;
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getX(i) * p.getX(i) * c);
    g.computeVertexNormals();
    return g;
  }, (r, P) => { const a = r() * TAU, d = Math.sqrt(r()) * R * 0.6; P.set(Math.cos(a) * d, Math.sqrt(R * R - d * d) + 0.0022, Math.sin(a) * d); }, seed);
}
/** Gonfia una forma estrusa al centro (ravioli, pierogi): y × (1 + k) vicino al centro del contorno di raggio R. */
function puff(geo, R, k = 0.7) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const d = (p.getX(i) ** 2 + p.getZ(i) ** 2) / (R * R);
    p.setY(i, p.getY(i) * (1 + k * Math.max(0, 1 - d)));
  }
  return smooth(geo);
}
const ROT0 = [0, 0, 0], SIDE = [0, 0, Math.PI / 2];

/** Currywurst: fette di salsiccia nella salsa al curry con la polvere di curry e patatine, forchettina rossa. */
function currywurst(p) {
  const K = new DishKit('pieker', p), F = K.C.food, rnd = K.rnd;
  addTray(F, { w: 0.1, l: 0.17, h: 0.032, r: 0.012, flare: 0.01 }, fm(0xf6f4ef, { height: 'hwrap', bump: 0.25, rough: 0.8, side: DS }));
  K.hold('tray', { zg: 0.005 });
  const sauce = fm(0xffffff, { map: colorMap('curry'), rough: 0.26, cc: 0.75, ccr: 0.14 });
  const meat = fm(0xffffff, { vc: true, rough: 0.42, cc: 0.45, ccr: 0.3 }), powder = spiceMat(0xb0581a, 0.9);
  sheet(F, { rx: 0.034, rz: 0.04, t: 0.0018, y: 0.0012, mat: sauce, wave: 0.0005, seed: 4, z: 0.04 });
  const sliceGeo = paintVerts(discGeo(0.0125, 0.011, 24), (x, y, z, nx, ny, nz, i, c) => c.set(Math.hypot(x, z) > 0.0113 ? 0x7e3618 : 0xd98a72));
  const slices = grid(6, 2, 0.03, 0.05, rnd).map(([x, z], i) => {
    const g = group(F, x, 0.0072 + (i % 3) * 0.0012, z + 0.04);
    g.rotation.set((rnd() - 0.5) * 0.5, rnd() * TAU, (rnd() - 0.5) * 0.5);
    mesh(sliceGeo, meat, g);
    mesh(lumpy(ellipsoid(0.026, 0.0055, 0.026, { ws: 18, hs: 8 }), 0.0011, 150, 20 + i), sauce, g, 0, 0.0058, 0, false);
    sprinkle(g, { n: 26, r: 0.00055, mat: powder, seed: 30 + i, at: (r, P) => { const a = r() * TAU, d = Math.sqrt(r()) * 0.011; P.set(Math.cos(a) * d, 0.0088, Math.sin(a) * d); } });
    return g;
  });
  const fry = MAT.fried(0xe8b44e);
  const fries = [0, 1, 2, 3].map((i) => {
    const m = mesh(fryBundle(rnd, 3, 0.0085, 0.07), fry, F, (i % 2 ? -0.02 : 0.02) + (rnd() - 0.5) * 0.006, 0.006 + (i > 1 ? 0.009 : 0), -0.045 + (rnd() - 0.5) * 0.01);
    m.rotation.set(Math.PI / 2 + (rnd() - 0.5) * 0.3, 0, (rnd() - 0.5) * 0.4);
    return m;
  });
  for (const [k, i] of [['s', 0], ['f', 3], ['s', 1], ['s', 2], ['f', 2], ['s', 3], ['f', 1], ['s', 4], ['f', 0], ['s', 5]]) {
    if (k === 's') K.piece(slices[i]); else K.piece(fries[i], { rot: SIDE });
  }
  return K.rig(2.3);
}

/** Takoyaki: sei palline di polpo nella barchetta di legno, salsa, maionese, alga e katsuobushi; stuzzicadenti. */
function takoyaki(p) {
  const K = new DishKit('pick', p), F = K.C.food, rnd = K.rnd, R = 0.0175;
  addTray(F, { w: 0.085, l: 0.15, h: 0.02, r: 0.006, flare: 0.008, nH: 3 }, fm(0xe0bf8a, { detail: 'skin', rough: 0.72, side: DS }));
  K.hold('tray', { zg: 0.005 });
  const dough = MAT.fried(0xb8733a), sauce = MAT.glaze(0x5a2a10), mayo = MAT.sauce(0xf5efd8), nori = fm(0x3d6e24, { rough: 0.8 }), bonito = fm(0xeec4a4, { rough: 0.8, sheen: 0.4, side: DS });
  const balls = grid(6, 2, 0.036, 0.088, rnd, 0.1).map(([x, z], i) => {
    const g = group(F, x, R * 0.92, z), geo = ballGeo(R, 11 + i, 0.045, 0.92);
    mesh(geo, dough, g);
    coat(g, geo, V3(0, 0, 0), { d: 0.0006, mat: sauce, keep: (x, y) => y > -0.003 });
    mesh(capSquiggle(R * 0.95, rnd), mayo, g, 0, 0, 0, false);
    sprinkle(g, { n: 16, r: 0.0007, squash: 0.25, mat: nori, seed: 3 + i, at: (r, P) => { const a = r() * TAU, d = Math.sqrt(r()) * R * 0.75; P.set(Math.cos(a) * d, Math.sqrt(R * R - d * d) * 0.92 + 0.001, Math.sin(a) * d); } });
    mesh(bonitoGeo(R * 0.92, 40 + i), bonito, g, 0, 0, 0, false);
    g.rotation.y = rnd() * TAU;
    return g;
  });
  for (const i of [5, 4, 3, 2, 1, 0]) K.piece(balls[i]);
  return K.rig(2.1);
}

/** Fish & chips: filetto in pastella mangiato a bocconi e patatine spesse, forchettina di legno. */
function fishchips(p) {
  const K = new DishKit('wfork', p), F = K.C.food, rnd = K.rnd;
  addTray(F, { w: 0.11, l: 0.19, h: 0.045, r: 0.008, flare: 0.012 }, MAT.paper('check', '1d4f9c'));
  K.hold('tray', { zg: 0.005 });
  const frame = group(F, 0.026, 0.0115, 0), cut = new Cutter(frame);
  frame.rotation.y = 0.06;
  const fg = lumpy(ellipsoid(0.048, 0.027, 0.165, { square: 0.25, ws: 28, hs: 16, axis: 'z' }), 0.0028, 95, 5);
  flatBottom(fg, 0.5, -0.006);
  cuttable(cut, mesh(fg, MAT.fried(0xd6a044), frame), 0xf6f1e6);
  const flesh = fm(0xffffff, { vc: true, height: 'hfried', bump: 1.2, rough: 0.55, cc: 0.25, ccr: 0.4 });
  const sl = K.slab(frame, cut, {
    z0: -0.082, z1: 0.082, n: 4, y: 0.004, rot: ROT0,
    make: (i) => new THREE.Mesh(paintVerts(chunkGeo(0.034, 0.024, 0.03, 60 + i, 0.1), (x, y, z, nx, ny, nz, j, c) => c.set(Math.abs(nz) > 0.72 ? 0xfbf7ee : 0xd6a044)), flesh),
  });
  const fry = MAT.fried(0xe6b450);
  const chips = [0, 1, 2, 3].map((i) => {
    const m = mesh(fryBundle(rnd, 3, 0.011, 0.085), fry, F, -0.026 + (i % 2 ? -0.012 : 0.012), 0.0075 + (i > 1 ? 0.011 : 0), (rnd() - 0.5) * 0.04);
    m.rotation.set(Math.PI / 2 + (rnd() - 0.5) * 0.25, 0, (rnd() - 0.5) * 0.5);
    return m;
  });
  for (let i = 0; i < 4; i++) { sl.step(i); K.piece(chips[3 - i], { rot: SIDE }); }
  return K.rig(2.3);
}

/** Jacket potato: patata al forno aperta con fagioli, formaggio e burro nella scatola di cartone col coperchio aperto. */
function jacket(p) {
  const K = new DishKit('pfork', p), F = K.C.food;
  const B = { w: 0.12, l: 0.15, h: 0.034, r: 0.014, flare: 0.006 };
  addTray(F, B, MAT.kraft());
  const hinge = group(F, 0, B.h, B.l / 2 + B.flare), lid = mesh(trayGeo(B), MAT.kraft(), hinge, 0, B.h, -B.l / 2 - B.flare);
  lid.rotation.x = Math.PI;
  hinge.rotation.x = 1.9;
  K.hold('tray', { zg: 0.005 });
  const frame = group(F, 0, 0.022, -0.004), cut = new Cutter(frame);
  const pg = lumpy(ellipsoid(0.072, 0.05, 0.112, { axis: 'z', ws: 28, hs: 18 }), 0.0025, 70, 8);
  flatBottom(pg, 0.6, -0.012);
  cuttable(cut, mesh(pg, fm(0x8a5a30, { detail: 'skin', height: 'hcrust', bump: 1, rough: 0.72 }), frame), 0xf3e3b4);
  cuttable(cut, mesh(lumpy(ellipsoid(0.05, 0.016, 0.092, { axis: 'z', ws: 22, hs: 10 }), 0.0018, 160, 9), fm(0xf4e6bc, { rough: 0.7, sheen: 0.3 }), frame, 0, 0.02, 0), 0xf3e3b4);
  cuttable(cut, mesh(lumpy(ellipsoid(0.042, 0.016, 0.08, { axis: 'z', ws: 24, hs: 10 }), 0.0022, 220, 10), fm(0xffffff, { map: colorMap('beans'), rough: 0.28, cc: 0.6, ccr: 0.2 }), frame, 0, 0.029, 0), 0xb8401c);
  cuttable(cut, sprinkle(frame, { n: 60, r: 0.0016, box: true, squash: 0.5, mat: MAT.cheese(0xf2c34a), seed: 12, at: (r, P) => { P.set((r() - 0.5) * 0.04, 0.0365 + r() * 0.003, (r() - 0.5) * 0.075); } }), 'thin');
  cuttable(cut, mesh(cubeGeo(0.012, 3), fm(0xf8e48a, { rough: 0.3, cc: 0.6, ccr: 0.2 }), frame, 0.005, 0.039, -0.02), 0xf8e48a);
  const potato = fm(0xf4e4b6, { rough: 0.7, sheen: 0.3 }), beans = fm(0xffffff, { map: colorMap('beans'), rough: 0.28, cc: 0.6, ccr: 0.2 });
  const sl = K.slab(frame, cut, {
    z0: -0.056, z1: 0.056, n: 7, y: 0.02, rot: ROT0,
    make: (i) => {
      const g = new THREE.Group();
      mesh(chunkGeo(0.03, 0.02, 0.026, 70 + i), potato, g);
      mesh(lumpy(ellipsoid(0.024, 0.009, 0.02, { ws: 14, hs: 8 }), 0.0012, 300, 80 + i), beans, g, 0, 0.011, 0, false);
      return g;
    },
  });
  for (let i = 0; i < 7; i++) sl.step(i);
  return K.rig(2.3);
}

/** Raclette: patate tagliate a metà con il formaggio fuso che cola, pepe, cetriolini e cipolline. */
function raclette(p) {
  const K = new DishKit('wfork', p), F = K.C.food, rnd = K.rnd;
  addTray(F, { w: 0.1, l: 0.16, h: 0.024, r: 0.012, flare: 0.01, nH: 4 }, MAT.paper('plain'));
  K.hold('tray', { zg: 0.005 });
  const skin = fm(0xc09a5e, { detail: 'skin', height: 'hcrust', bump: 0.6, rough: 0.6 }), flesh = fm(0xf0d68a, { rough: 0.55, cc: 0.2 });
  const cheese = fm(0xf2c04a, { detail: 'cream', rough: 0.25, cc: 0.8, ccr: 0.12 }), pepper = spiceMat(0x3a2a1a, 0.9);
  const cap = new THREE.CircleGeometry(0.5, 24).rotateX(-Math.PI / 2).scale(0.045, 1, 0.051);
  const pots = grid(4, 2, 0.046, 0.064, rnd, 0.06).map(([x, z], i) => {
    const g = group(F, x, 0.032, z + 0.014), hg = new THREE.SphereGeometry(0.5, 22, 10, 0, TAU, Math.PI / 2, Math.PI / 2);
    hg.scale(0.046, 0.064, 0.052);
    g.rotation.set((rnd() - 0.5) * 0.2, rnd() * TAU, (rnd() - 0.5) * 0.2);
    mesh(lumpy(hg, 0.0012, 90, 5 + i), skin, g);
    mesh(cap, flesh, g, 0, 0.0005, 0, false);
    sheet(g, { rx: 0.026, rz: 0.029, t: 0.0045, y: 0.0035, mat: cheese, wave: 0.0012, seed: 9 + i, droop: 0.012 });
    sprinkle(g, { n: 18, r: 0.0005, squash: 0.5, mat: pepper, seed: 20 + i, at: (r, P) => { const a = r() * TAU, d = Math.sqrt(r()) * 0.02; P.set(Math.cos(a) * d, 0.0068, Math.sin(a) * d); } });
    return g;
  });
  const gherkin = fm(0x4e6a26, { height: 'hcrust', bump: 1.5, rough: 0.38, cc: 0.5, ccr: 0.25 }), onion = fm(0xf3efe0, { rough: 0.3, cc: 0.6, ccr: 0.2 });
  const cor = [[0.024, -0.054], [-0.022, -0.07]].map(([x, z], i) => {
    const m = mesh(lumpy(new THREE.CapsuleGeometry(0.0055, 0.026, 6, 12), 0.0006, 600, 30 + i), gherkin, F, x, 0.006, z);
    m.rotation.set(0, (rnd() - 0.5) * 0.3, Math.PI / 2);
    return m;
  });
  const oni = [[-0.026, -0.055], [0.022, -0.069]].map(([x, z], i) => mesh(ballGeo(0.0085, 40 + i, 0.03, 0.9), onion, F, x, 0.0078, z));
  K.piece(pots[3]); K.piece(cor[0], { rot: SIDE }); K.piece(pots[2]); K.piece(oni[0]);
  K.piece(pots[1]); K.piece(cor[1], { rot: SIDE }); K.piece(pots[0]); K.piece(oni[1]);
  return K.rig(2.3);
}

/** Kimbap: otto fette nella vaschetta nera, appoggiate come tessere del domino; bacchette. */
function kimbap(p) {
  const K = new DishKit('sticks', p), F = K.C.food, rnd = K.rnd;
  addTray(F, { w: 0.062, l: 0.19, h: 0.016, r: 0.008, flare: 0.005, nH: 3 }, fm(0x18181b, { rough: 0.3, cc: 0.5, ccr: 0.2, side: DS }));
  K.hold('tray', { zg: 0.005 });
  const nori = fm(0x1d2a1c, { detail: 'leaf', rough: 0.55, cc: 0.3, ccr: 0.4 }), face = fm(0xffffff, { map: colorMap('kimbap'), rough: 0.6 });
  const geo = new THREE.CylinderGeometry(0.0155, 0.0155, 0.0115, 30, 1), slices = [];
  for (let i = 0; i < 8; i++) {
    const m = mesh(geo, [nori, face, face], F, (rnd() - 0.5) * 0.003, 0.017, -0.077 + i * 0.022);
    m.rotation.set(Math.PI / 2 - 0.32, 0, (rnd() - 0.5) * 0.1);
    slices.push(m);
  }
  for (let i = 7; i >= 0; i--) K.piece(slices[i]);
  return K.rig(2.3);
}

/** Pasto pronto: pasta al forno nella vaschetta nera, mangiata a forchettate dal bordo. */
function pastoPronto(p) {
  const K = new DishKit('pfork', p), F = K.C.food, rnd = K.rnd;
  addTray(F, { w: 0.12, l: 0.17, h: 0.036, r: 0.016, flare: 0.007 }, fm(0x141417, { rough: 0.28, cc: 0.6, ccr: 0.15, side: DS }));
  K.hold('tray', { zg: 0.005 });
  const frame = group(F, 0, 0.016, 0), cut = new Cutter(frame);
  const g = slab(roundRect(0.11, 0.158, 0.016), 0.028, 0.004);
  g.translate(0, 0, -0.079);
  uvScale(g, 9);
  lumpy(g, 0.0012, 200, 3, (x, y) => (y > 0.008 ? 1 : 0));
  cuttable(cut, mesh(g, fm(0xffffff, { map: colorMap('mix_pasta'), height: 'hcrust', bump: 0.8, rough: 0.45, cc: 0.35, ccr: 0.3 }), frame), 0xffffff, 1);
  const penneGeo = new THREE.CylinderGeometry(0.0046, 0.0046, 0.024, 12, 1, true), pp = penneGeo.attributes.position;
  for (let i = 0; i < pp.count; i++) pp.setY(i, pp.getY(i) + pp.getX(i) * 0.5);
  penneGeo.computeVertexNormals();
  const penne = fm(0xe8a050, { detail: 'cream', rough: 0.4, cc: 0.4, side: DS }), sauce = fm(0xc4501e, { rough: 0.3, cc: 0.6, ccr: 0.2 });
  const sl = K.slab(frame, cut, {
    z0: -0.079, z1: 0.079, n: 7, y: 0.006, rot: ROT0,
    make: (i) => {
      const m = new THREE.Group();
      for (let k = 0; k < 3; k++) mesh(penneGeo, penne, m, (rnd() - 0.5) * 0.004, 0.0015 * k, (k - 1) * 0.0095, false).rotation.set(0, (rnd() - 0.5) * 0.5, Math.PI / 2);
      mesh(lumpy(ellipsoid(0.022, 0.006, 0.026, { ws: 14, hs: 8 }), 0.001, 300, 90 + i), sauce, m, 0, 0.0055, 0, false);
      return m;
    },
  });
  for (let i = 0; i < 7; i++) sl.step(i);
  return K.rig(2.3);
}

/** Mici romeni: sei mezzi mici alla griglia con la senape (un po' su ogni boccone) e una fetta di pane. */
function mici(p) {
  const K = new DishKit('pfork', p), F = K.C.food, rnd = K.rnd;
  addPlate(K, 0.11);
  const meat = MAT.meat(0x6b3518, true), mustard = MAT.sauce(0xd9a614);
  const geo = lumpy(new THREE.CapsuleGeometry(0.0105, 0.034, 6, 14), 0.0007, 300, 5), blob = dollopGeo(0.006, 0.004, 7), pieces = [];
  for (let i = 0; i < 6; i++) {
    const m = mesh(geo, meat, F, -0.036 + Math.floor(i / 2) * 0.022 + (rnd() - 0.5) * 0.002, 0.0112, (i % 2 ? 1 : -1) * 0.029 + (rnd() - 0.5) * 0.004);
    m.rotation.set(Math.PI / 2, 0, (rnd() - 0.5) * 0.3);
    pieces.push(m);
  }
  mesh(dollopGeo(0.014, 0.012, 4), mustard, F, 0.044, 0.0006, 0.028);
  const bg = slab(roundRect(0.035, 0.03, 0.01), 0.011, 0.003);
  bg.translate(0, 0, -0.015);
  const bread = mesh(bg, fm(0xf1deb6, { detail: 'crust', height: 'hcrust', bump: 0.8, rough: 0.8 }), F, 0.04, 0.006, -0.026);
  bread.rotation.y = 0.4;
  for (let i = 0; i < 6; i++) {
    const ex = new THREE.Mesh(blob, mustard);
    ex.position.set(0, 0.025, 0.007);
    ex.rotation.x = 0.9;
    K.piece(pieces[5 - i], { rot: SIDE, extra: ex });
  }
  return K.rig(2.3);
}

/** Pierogi: sei mezzelune ripiene con la cipolla fritta, la panna acida in mezzo e l'aneto. */
function pierogi(p) {
  const K = new DishKit('pfork', p), F = K.C.food, rnd = K.rnd;
  addPlate(K, 0.098);
  const dough = fm(0xf1e2bc, { detail: 'tortilla', rough: 0.38, cc: 0.45, ccr: 0.25 }), onion = MAT.fried(0xa8641e);
  const g0 = slab(halfMoon(0.032, 28, 0.05), 0.012, 0.005, 24);
  g0.translate(0, 0, -0.016);
  puff(lumpy(g0, 0.0007, 180, 3), 0.032, 0.6);
  const pieces = [];
  for (let i = 0; i < 6; i++) { // due file a scaglie, bordo pizzicato in avanti
    const col = i % 2, row = i >> 1, g = group(F, (col ? 0.032 : -0.032) + (rnd() - 0.5) * 0.004, 0.0088, -0.036 + row * 0.026 + col * 0.005);
    g.rotation.set(0.3, (col ? -0.12 : 0.12) + (rnd() - 0.5) * 0.16, 0);
    mesh(g0, dough, g);
    lumps(g, { n: 5, r: 0.0028, rx: 0.012, rz: 0.006, y: 0.009, mat: onion, seed: 30 + i, squash: 0.5, shadow: false });
    pieces.push(g);
  }
  mesh(dollopGeo(0.016, 0.014, 4), MAT.cream(0xf8f6ee), F, 0, 0.0012, 0.052);
  sprinkle(F, { n: 18, r: 0.0012, squash: 0.4, mat: MAT.leaf(0x4a7a2a), seed: 9, at: (r, P) => { P.set((r() - 0.5) * 0.02, 0.014 + r() * 0.002, 0.052 + (r() - 0.5) * 0.02); } });
  for (let i = 5; i >= 0; i--) K.piece(pieces[i]);
  return K.rig(2.3);
}

/** Draniki: frittelle di patate croccanti tagliate a metà con la smetana e l'aneto. */
function draniki(p) {
  const K = new DishKit('pfork', p), F = K.C.food, rnd = K.rnd;
  addPlate(K, 0.1);
  const g0 = slab(halfMoon(0.035, 30), 0.0085, 0.0034, 24);
  g0.translate(0, 0, -0.0165);
  lumpy(g0, 0.0014, 150, 4);
  paintVerts(g0, (x, y, z, nx, ny, nz, i, c) => c.set(Math.abs(ny) > 0.6 ? 0xc88a32 : nz < -0.8 ? 0xe2c486 : 0x8a4e16));
  const mat = fm(0xffffff, { vc: true, detail: 'fried', height: 'hfried', bump: 1.4, rough: 0.5, cc: 0.35, ccr: 0.4 }), pieces = [];
  for (let i = 0; i < 6; i++) { // tre frittelle tonde appoggiate una sull'altra, già divise a metà
    const k = i >> 1, a = (k / 3) * TAU + 0.5, turn = a * 1.7 + (i % 2) * Math.PI, d = 0.0168;
    const g = group(F, Math.cos(a) * 0.034 + Math.sin(turn) * d, 0.0052 + k * 0.0026, Math.sin(a) * 0.034 + Math.cos(turn) * d);
    g.rotation.y = turn;
    mesh(g0, mat, g);
    pieces.push(g);
  }
  mesh(dollopGeo(0.017, 0.013, 6), MAT.cream(0xfaf8f0), F, 0, 0.0085, 0);
  sprinkle(F, { n: 16, r: 0.0011, squash: 0.4, mat: MAT.leaf(0x4a7a2a), seed: 5, at: (r, P) => { P.set((r() - 0.5) * 0.022, 0.0203 + r() * 0.002, (r() - 0.5) * 0.022); } });
  for (let i = 0; i < 6; i++) K.piece(pieces[i]);
  return K.rig(2.3);
}

/** Bliny: frittelline piegate a triangolo con la smetana e un cucchiaino di uova di salmone. */
function bliny(p) {
  const K = new DishKit('pfork', p), F = K.C.food, rnd = K.rnd;
  addPlate(K, 0.1);
  const leafG = (y, turn, l) => slab(wedgeShape(l, 1.32, 0.005), 0.0034, 0.0015, 18).rotateY(turn).translate(0, y, -0.033);
  const g0 = lumpy(mergeGeos([leafG(-0.0016, 0.05, 0.058), leafG(0.0018, -0.05, 0.056)]), 0.0006, 160, 6);
  const mat = fm(0xe3ac5a, { detail: 'tortilla', height: 'hcrust', bump: 0.4, rough: 0.55, sheen: 0.25 }), pieces = [];
  for (let i = 0; i < 6; i++) { // rosetta: punta al centro, ogni crespella appoggiata sulla vicina
    const a = (i / 6) * TAU + 0.5, g = group(F, Math.cos(a) * 0.031, 0.0068, Math.sin(a) * 0.031);
    g.rotation.set(0, -a - Math.PI / 2, 0.13);
    mesh(g0, mat, g);
    pieces.push(g);
  }
  mesh(dollopGeo(0.016, 0.012, 8), MAT.cream(0xfbf8f0), F, 0, 0.0088, 0);
  sprinkle(F, { n: 22, r: 0.0019, squash: 1, mat: fm(0xf06a1a, { rough: 0.12, cc: 1, ccr: 0.05, opacity: 0.92 }), seed: 4, at: (r, P) => { const a = r() * TAU, d = Math.sqrt(r()) * 0.007; P.set(Math.cos(a) * d, 0.0198 + r() * 0.002, Math.sin(a) * d); } });
  for (let i = 0; i < 6; i++) K.piece(pieces[i]);
  return K.rig(2.3);
}

/** Pav bhaji: verdure speziate nel piatto d'acciaio con burro, cipolla e coriandolo; pezzi di pav imburrati per
 *  raccoglierle con le mani. */
function pavbhaji(p) {
  const K = new DishKit('hand', p), F = K.C.food, rnd = K.rnd;
  addPlate(K, 0.12, fm(0xcfd4d8, { rough: 0.22, metal: 1, side: DS }), 0, 0.012);
  const G = group(F, -0.034, 0, 0.004), bhMat = fm(0xffffff, { map: colorMap('mix_bhaji'), rough: 0.32, cc: 0.55, ccr: 0.2 });
  const top = (d) => 0.024 - 12.5 * d * d, mound = mesh(domeGeo(0.04, 0.004, 0.024, 6, 0.0018, 160), bhMat, G);
  const butter = mesh(cubeGeo(0.011, 4), fm(0xf8e48a, { rough: 0.25, cc: 0.7, ccr: 0.15 }), G, 0.002, 0.027, 0);
  const onion = sprinkle(G, { n: 16, r: 0.0026, box: true, squash: 0.7, mat: fm(0xe8d2dc, { rough: 0.35, cc: 0.4 }), seed: 7, at: (r, P) => { const a = r() * TAU, d = Math.sqrt(r()) * 0.022; P.set(Math.cos(a) * d, top(d) + 0.0012, Math.sin(a) * d); } });
  const cori = sprinkle(G, { n: 30, r: 0.0013, squash: 0.3, mat: MAT.leaf(0x3f7a24), seed: 8, at: (r, P) => { const a = r() * TAU, d = Math.sqrt(r()) * 0.03; P.set(Math.cos(a) * d, top(d) + 0.0008, Math.sin(a) * d); } });
  mound.add(onion, cori);
  moundFill(K, mound, { sMin: 0.45, hMin: 0.3, floaters: [butter] });
  const bun = fm(0xd9a24e, { detail: 'crust', height: 'hcrust', bump: 0.8, rough: 0.42, cc: 0.45, ccr: 0.3 });
  const dome = new THREE.SphereGeometry(0.5, 20, 10, 0, TAU, 0, Math.PI / 2);
  dome.scale(0.034, 0.03, 0.03);
  lumpy(dome, 0.0007, 140, 3);
  const base = new THREE.CircleGeometry(0.5, 20).rotateX(Math.PI / 2).scale(0.034, 1, 0.03), crumb = fm(0xf0d8a0, { rough: 0.75 });
  const bh = domeGeo(0.013, 0, 0.006, 9, 0.0008, 400), pavs = grid(6, 2, 0.032, 0.06, rnd).map(([x, z], i) => {
    const g = group(F, x + 0.036, 0.003 + (i % 2) * 0.006, z);
    g.rotation.set((rnd() - 0.5) * 0.25, rnd() * TAU, (i % 2 ? -0.25 : 0.1));
    mesh(dome, bun, g);
    mesh(base, crumb, g, 0, 0, 0, false);
    return g;
  });
  for (let i = 5; i >= 0; i--) {
    const ex = new THREE.Mesh(bh, bhMat);
    ex.rotation.x = Math.PI;
    K.piece(pavs[i], { extra: ex, rot: ROT0 });
  }
  return K.rig(2.1);
}

/* Ricette in ciotola, bicchiere, cono e sacchetto -------------------------------------------------------------- */
/** Cavità piena fino a y1: profilo chiuso dal centro del fondo al centro della superficie (bombata di dome). */
function cavity(prof, y1, { t = 0.0008, dome = 0 } = {}) {
  const out = [[0, t]];
  for (const [r, y] of prof) { if (y >= y1) break; if (r > t) out.push([r - t, Math.max(t, y)]); }
  const R = radiusAt(prof, y1) - t;
  out.push([R, y1]);
  if (dome) out.push([R * 0.8, y1 + dome * 0.42], [R * 0.45, y1 + dome * 0.86]);
  out.push([0.0001, y1 + dome]);
  return out;
}
/** Posti sparsi in un cerchio (semi di girasole): distanze regolari, senza sovrapposizioni. */
function sunflower(n, R, turn = 0) {
  const out = [];
  for (let i = 0; i < n; i++) { const a = i * 2.39996 + turn, d = R * Math.sqrt((i + 0.5) / n); out.push([Math.cos(a) * d, Math.sin(a) * d]); }
  return out;
}
/** Fili di pasta adagiati sul brodo: n tubi ondulati lungo z (lunghi l, su una striscia larga w) con una gobba. */
function noodleGeo(rnd, { n = 8, l = 0.07, w = 0.022, hump = 0.005, r = 0.0012 } = {}) {
  const geos = [];
  for (let i = 0; i < n; i++) {
    const x0 = ((i + 0.5) / n - 0.5) * w, ph = rnd() * TAU, amp = 0.0022 + rnd() * 0.002, lift = (rnd() - 0.3) * 0.003, len = l * (0.8 + rnd() * 0.3), pts = [];
    for (let k = 0; k <= 7; k++) { const t = k / 7; pts.push(V3(x0 + Math.sin(t * 7 + ph) * amp, Math.sin(Math.PI * t) * hump + lift - 0.002, (t - 0.5) * len)); }
    geos.push(tube(pts, () => r, 26, 6));
  }
  return mergeGeos(geos);
}
/** Ciuffo di fili che pende dalle bacchette: ogni filo sale, passa sopra la presa (origine) e ricade. */
function noodleHang(rnd, { n = 9, drop = 0.055, r = 0.0012 } = {}) {
  const geos = [], j = (k) => (rnd() - 0.5) * k;
  for (let i = 0; i < n; i++) {
    const x = j(0.004), d1 = drop * (0.7 + rnd() * 0.5), d2 = drop * (0.6 + rnd() * 0.5), sp = 0.002 + rnd() * 0.005, top = 0.004 + rnd() * 0.006;
    geos.push(tube([
      V3(x + j(0.008), -d1, -sp + j(0.008)), V3(x + j(0.006), -d1 * 0.55, -sp + j(0.005)), V3(x, -0.002, -sp * 0.7), V3(x, top, 0),
      V3(x, -0.002, sp * 0.7), V3(x + j(0.006), -d2 * 0.55, sp + j(0.005)), V3(x + j(0.008), -d2, sp + j(0.008)),
    ], () => r, 36, 6));
  }
  return mergeGeos(geos);
}

/** Ramen: brodo che cala, spaghetti che pendono dalle bacchette, chashu, uova marinate, menma, nori e cipollotto. */
function ramen(p) {
  const K = new DishKit('sticks', p), F = K.C.food, rnd = K.rnd, Y1 = 0.058;
  const outer = [[0.0001, 0.003], [0.027, 0.003], [0.0285, 0], [0.0325, 0.0005], [0.033, 0.0075], [0.047, 0.0125], [0.067, 0.03], [0.0795, 0.052],
    [0.0822, 0.062], [0.0823, 0.0625], [0.0836, 0.0675], [0.0838, 0.068], [0.0845, 0.0715], [0.0848, 0.0745], [0.0836, 0.0756]];
  const inner = [[0.0001, 0.0105], [0.02, 0.0108], [0.042, 0.015], [0.0625, 0.031], [0.0755, 0.052], [0.0812, 0.0712], [0.0822, 0.0748]];
  const bowl = paintVerts(smooth(lathe([...outer, ...inner.slice().reverse()], 56)), (x, y, z, nx, ny, nz, i, c) => {
    c.set(ny > 0.5 || nx * x + nz * z < 0 ? 0xf3ece0 : y > 0.0622 && y < 0.0678 ? 0xb3261a : 0x15181f);
  });
  mesh(bowl, fm(0xffffff, { vc: true, rough: 0.16, cc: 1, ccr: 0.06 }), F);
  K.hold('tray', {});
  const noodle = fm(0xf0d48a, { rough: 0.38, cc: 0.5, ccr: 0.2 });
  const nests = [[0.02, 0.024, -0.5], [-0.024, 0.012, 0.3], [0.002, -0.026, 1.4]].map(([x, z, ry]) => {
    const m = mesh(noodleGeo(rnd), noodle, F, x, Y1 + 0.001, z, false);
    m.rotation.y = ry;
    return m;
  });
  const porkFace = fm(0xffffff, { map: colorMap('chashu'), rough: 0.42, cc: 0.35, ccr: 0.3 });
  const slices = [[0.036, -0.014, 0.2], [0.03, 0.008, 0.34]].map(([x, z, t], i) => {
    const m = mesh(planarUV(discGeo(0.0235, 0.005, 30), 0.0235), porkFace, F, x, Y1 + 0.0035 + i * 0.003, z, false);
    m.rotation.set(-0.1, i * 1.3, t);
    return m;
  });
  const eggG = new THREE.SphereGeometry(0.5, 24, 10, 0, TAU, Math.PI / 2, Math.PI / 2).scale(0.036, 0.036, 0.045);
  const eggF = new THREE.CircleGeometry(0.5, 28).rotateX(-Math.PI / 2).scale(0.036, 1, 0.045);
  const white = fm(0xd9b184, { rough: 0.35, cc: 0.4 }), yolk = fm(0xffffff, { map: colorMap('eggHalf'), rough: 0.25, cc: 0.7, ccr: 0.12 });
  const eggs = [[-0.038, -0.02, 0.4], [-0.016, -0.046, 1.5]].map(([x, z, ry]) => {
    const g = group(F, x, Y1 + 0.006, z);
    g.rotation.set(0.08, ry, 0.1);
    mesh(eggG, white, g, 0, 0, 0, false);
    mesh(eggF, yolk, g, 0, 0, 0, false);
    return g;
  });
  const menma = mesh(heap(5, (r) => new THREE.BoxGeometry(0.0075, 0.0028, 0.034 + r() * 0.008), (r, P) => P.set((r() - 0.5) * 0.012, r() * 0.004, (r() - 0.5) * 0.006), 12),
    fm(0xb98a4a, { height: 'hridge', bump: 0.8, rough: 0.5, cc: 0.3 }), F, -0.044, Y1 + 0.002, 0.026, false);
  const nori = mesh(new THREE.BoxGeometry(0.046, 0.06, 0.0005), fm(0x16241a, { detail: 'leaf', rough: 0.6, cc: 0.25 }), F, 0.014, Y1 + 0.018, 0.066);
  nori.rotation.set(0.24, 0.2, 0.08);
  const negi = mesh(negiGeo(26, 0.026, 0, 5), fm(0x6fae3a, { rough: 0.45, cc: 0.3 }), F, 0.004, Y1 + 0.0042, 0.006, false);
  surfaceFill(K, {
    y0: 0.017, y1: Y1, rAt: (y) => radiusAt(inner, y), curve: 0.6, mat: fm(0xffffff, { map: colorMap('broth'), rough: 0.06, cc: 1, ccr: 0.02 }),
    floaters: [...nests, ...slices, ...eggs, menma, negi],
  });
  const slurp = (nest) => K.piece(nest, { hang: new THREE.Mesh(noodleHang(rnd), noodle), w: 0.006 });
  slurp(nests[0]);
  K.piece(slices[1]);
  slurp(nests[1]);
  K.piece(eggs[0]);
  K.piece(menma, { with: nori });
  K.piece(slices[0]);
  slurp(nests[2]);
  K.piece(eggs[1], { with: negi });
  return K.rig(2.5);
}

/** Zuppa con pezzi che galleggiano (gulasch): ogni cucchiaiata si porta via il suo pezzo. */
function gulyas(p) {
  const K = new DishKit('pspoon', p), F = K.C.food, rnd = K.rnd, prof = cupProfile(0.042, 0.062, 0.06, 0.006), Y1 = 0.05;
  addBowl(F, prof, MAT.paper('band', 'b8281e'));
  K.hold('tray', {});
  const soup = fm(0xffffff, { map: colorMap('goulash'), rough: 0.1, cc: 1, ccr: 0.04 });
  const beef = MAT.meat(0x5e2a14), potato = fm(0xe4bc5e, { rough: 0.5, cc: 0.4, ccr: 0.25 }), carrot = fm(0xe2701c, { rough: 0.4, cc: 0.5, ccr: 0.2 });
  const kinds = [beef, potato, beef, carrot, beef, potato, beef, potato];
  const bits = sunflower(8, 0.044, 0.7).map(([x, z], i) => {
    const m = mesh(cubeGeo(0.0165 - (kinds[i] === carrot ? 0.003 : 0), 11 + i), kinds[i], F, x, Y1 + 0.0005 + rnd() * 0.002, z, false);
    m.rotation.set(rnd(), rnd() * TAU, rnd());
    return m;
  });
  const herb = sprinkle(F, { n: 26, r: 0.0013, squash: 0.3, mat: MAT.leaf(0x3f7a24), seed: 6, at: (r, P) => { const a = r() * TAU, d = Math.sqrt(r()) * 0.046; P.set(Math.cos(a) * d, 0, Math.sin(a) * d); } });
  herb.position.y = Y1 + 0.0008;
  const fill = surfaceFill(K, { y0: 0.007, y1: Y1, rAt: (y) => radiusAt(prof, y) - 0.0005, mat: soup, curve: 0.8, floaters: [...bits, herb] });
  for (const b of bits) {
    const m = new THREE.Group(), c = b.clone();
    c.position.set(0, K.U.bd * 0.35, 0.001);
    c.scale.setScalar(0.92);
    m.add(spoonLiquid(K, soup), c);
    K.scoop(fill, m, { with: b });
  }
  return K.rig(2.4);
}

/** Jollof: riso rosso che cala, pollo alla brace e platano fritto. */
function jollof(p) {
  const K = new DishKit('pfork', p), F = K.C.food, rnd = K.rnd, R = 0.0605, y0 = 0.024, y1 = 0.048;
  const prof = [[0, 0], [0.04, 0], [0.046, 0.003], [0.058, 0.02], [0.067, 0.036], [0.071, 0.045]];
  addBowl(F, prof, fm(0xf6f6f3, { rough: 0.8, sheen: 0.15, side: DS }), 0.0016);
  K.hold('tray', {});
  const rice = fm(0xffffff, { map: colorMap('mix_jollof'), height: 'hcrust', bump: 1.2, rough: 0.5, cc: 0.25, ccr: 0.4 });
  const at = domeAt(R, y0, y1), mound = mesh(domeGeo(R, y0, y1, 5, 0.0018, 210), rice, F);
  const chickenM = MAT.meat(0x8a4a1e, true), plantainM = fm(0xffffff, { vc: true, detail: 'fried', rough: 0.4, cc: 0.5, ccr: 0.25 });
  const chicken = [[0.026, -0.016], [0.018, 0.022]].map(([x, z], i) => {
    const m = mesh(chunkGeo(0.034, 0.02, 0.028, 31 + i, 0.14), chickenM, F, x, at(x, z) + 0.006, z);
    m.rotation.set(0.1, rnd() * TAU, 0.25);
    return m;
  });
  const pg = paintVerts(discGeo(0.0125, 0.007, 22).scale(1.55, 1, 1), (x, y, z, nx, ny, nz, i, c) => c.set(Math.hypot(x / 1.55, z) > 0.0105 ? 0x7a3c12 : 0xe2a232));
  const plantain = [[-0.028, 0.012], [-0.022, -0.02]].map(([x, z], i) => {
    const m = mesh(pg, plantainM, F, x, at(x, z) + 0.003, z);
    m.rotation.set(0.12, i * 1.9 + 0.4, -0.3);
    return m;
  });
  const fill = moundFill(K, mound, { sMin: 0.45, hMin: 0.28, hAt: at, own: [], floaters: [...chicken, ...plantain] });
  const lump = (i) => K.scoop(fill, lumpMorsel(K, scoopGeo(0.0115, 0.009, 50 + i), rice), { x: [0.002, -0.006, 0.004, -0.002][i], z: [0.034, -0.03, 0.002, 0.01][i] });
  lump(0); K.piece(chicken[1]); lump(1); K.piece(plantain[0]); lump(2); K.piece(chicken[0]); lump(3); K.piece(plantain[1]);
  return K.rig(2.3);
}

/** Koshari: riso, lenticchie e pasta con la salsa di pomodoro, ceci e cipolla fritta croccante. */
function koshari(p) {
  const K = new DishKit('pspoon', p), F = K.C.food, R = 0.056, y0 = 0.026, y1 = 0.052, prof = cupProfile(0.044, 0.06, 0.044, 0.008);
  addBowl(F, prof, fm(0xf4f4f1, { rough: 0.45, cc: 0.3, side: DS }), 0.0016);
  K.hold('tray', {});
  const mix = fm(0xffffff, { map: colorMap('mix_koshari'), height: 'hcrust', bump: 1.3, rough: 0.55 }), at = domeAt(R, y0, y1);
  const mound = mesh(domeGeo(R, y0, y1, 7, 0.002, 190), mix, F);
  const sauce = MAT.sauce(0xb02414), onionM = MAT.fried(0x6a3410), pea = fm(0xe0b45e, { rough: 0.45, cc: 0.35 });
  const red = mesh(domeGeo(0.031, at(0.031, 0) + 0.0006, y1 + 0.0016, 9, 0.0014, 220), sauce, F, 0, 0, 0, false);
  const peas = heap(9, (r) => ballGeo(0.0043 + r() * 0.0008, (r() * 99) | 0, 0.08), (r, P) => { const a = r() * TAU, d = Math.sqrt(r()) * 0.04; P.set(Math.cos(a) * d, at(d, 0) + 0.0028, Math.sin(a) * d); }, 4);
  const curl = (r) => { const pts = [], a0 = r() * TAU, rr = 0.005 + r() * 0.004; for (let k = 0; k <= 6; k++) pts.push(V3(Math.cos(a0 + k * 0.55) * rr, k * 0.0006, Math.sin(a0 + k * 0.55) * rr)); return tube(pts, (t) => 0.0011 * Math.min(1, t * 8 + 0.2, (1 - t) * 8 + 0.2), 16, 5); };
  const onions = heap(16, curl, (r, P) => { const a = r() * TAU, d = Math.sqrt(r()) * 0.024; P.set(Math.cos(a) * d, at(d, 0) + 0.004 + r() * 0.002, Math.sin(a) * d); }, 8);
  mound.add(red, mesh(peas, pea, F, 0, 0, 0, false), mesh(onions, onionM, F, 0, 0, 0, false));
  const fill = moundFill(K, mound, { sMin: 0.5, hMin: 0.25, hAt: at });
  const onion1 = heap(3, curl, (r, P) => P.set((r() - 0.5) * 0.008, 0, (r() - 0.5) * 0.012), 3), pea1 = ballGeo(0.0045, 5, 0.08);
  sunflower(8, 0.04, 0.4).forEach(([x, z], i) => {
    const bit = new THREE.Mesh(i % 2 ? onion1 : pea1, i % 2 ? onionM : pea);
    bit.position.set(0.002, K.U.bd * 0.32 + 0.0085, 0.003);
    K.scoop(fill, lumpMorsel(K, scoopGeo(0.0125, 0.0085, 60 + i), i % 3 === 1 ? sauce : mix, [bit]), { x, z });
  });
  return K.rig(2.4);
}

/** Açaí: crema viola densa con granola, banana, fragole e miele. */
function acai(p) {
  const K = new DishKit('pspoon', p), F = K.C.food, R = 0.054, y0 = 0.034, y1 = 0.048, prof = cupProfile(0.04, 0.0585, 0.046, 0.009);
  addBowl(F, prof, MAT.kraft(), 0.0014);
  K.hold('tray', {});
  const cream = fm(0xffffff, { map: colorMap('acai'), rough: 0.3, cc: 0.55, ccr: 0.25 }), at = domeAt(R, y0, y1);
  const mound = mesh(domeGeo(R, y0, y1, 11, 0.0016, 110), cream, F);
  const oat = fm(0xc89a56, { height: 'hcrust', bump: 1, rough: 0.8 }), honey = MAT.glaze(0xd98a14);
  const gr = sprinkle(F, { n: 70, r: 0.0024, box: true, squash: 0.6, mat: oat, seed: 5, at: (r, P) => { const x = (r() - 0.5) * 0.09, z = 0.006 + r() * 0.03; if (Math.hypot(x, z) > 0.046) return false; P.set(x, at(x, z) + 0.0012 + r() * 0.002, z); return true; } });
  const drizzle = [];
  for (let k = 0; k <= 30; k++) { const t = k / 30, x = Math.sin(t * 17) * 0.024, z = (t - 0.5) * 0.07; drizzle.push(V3(x, at(x, z) + 0.0038, z)); }
  mound.add(gr, mesh(tube(drizzle, (t) => 0.0009 * Math.min(1, t * 12 + 0.1, (1 - t) * 12 + 0.1), 90, 6), honey, F, 0, 0, 0, false));
  const bananaM = fm(0xffffff, { vc: true, rough: 0.5, cc: 0.3 }), berryM = fm(0xffffff, { vc: true, rough: 0.3, cc: 0.6, ccr: 0.15 });
  const bananaG = paintVerts(discGeo(0.0115, 0.005, 24), (x, y, z, nx, ny, nz, i, c) => c.set(Math.hypot(x, z) < 0.004 ? 0xe6d08a : 0xf6ecc6));
  const berryG = paintVerts(discGeo(0.0105, 0.0045, 22).scale(0.85, 1, 1.15), (x, y, z, nx, ny, nz, i, c) => c.set(Math.hypot(x, z) < 0.0045 ? 0xf2b8a8 : 0xc81e26));
  const tops = [[-0.03, -0.014, 0], [-0.012, -0.022, 0], [0.008, -0.024, 0], [0.026, -0.018, 0], [-0.02, -0.036, 1], [0.014, -0.039, 1]].map(([x, z, b], i) => {
    const m = mesh(b ? berryG : bananaG, b ? berryM : bananaM, F, x, at(x, z) + 0.003, z, false);
    m.rotation.set(-0.35, i * 1.1, 0.12);
    return m;
  });
  const fill = moundFill(K, mound, { sMin: 0.62, hMin: 0.22, hAt: at, floaters: tops });
  const spots = [[0.01, 0.026], null, null, [-0.02, 0.018], null, null, [0.02, 0.006], null, null];
  let t = 0;
  spots.forEach((s, i) => {
    const top = s ? new THREE.Mesh(heap(7, () => new THREE.BoxGeometry(0.0036, 0.003, 0.0042), (r, P) => P.set((r() - 0.5) * 0.014, r() * 0.002, (r() - 0.5) * 0.018), 9 + i), oat) : tops[t++].clone();
    top.position.set(0, K.U.bd * 0.32 + 0.0078, 0.001);
    top.rotation.set(0.15, i, 0);
    K.scoop(fill, lumpMorsel(K, scoopGeo(0.0125, 0.0075, 70 + i), cream, [top]), s ? { x: s[0], z: s[1] } : { with: tops[t - 1] });
  });
  return K.rig(2.4);
}

/** Bicchiere o vasetto mangiato col cucchiaio (skyr, tiramisù, granita): riempimento solido che cala a strati. */
function spoonCup(p, { util, prof, cup, mat, y1, dome = 0.002, layers, insideMap = 0, n = 6, tops = [], y0 = 0.006, lump, grip }) {
  const K = new DishKit(util, p), F = K.C.food;
  cup(K, F);
  K.hold('cup', grip || { yg: prof[prof.length - 1][1] * 0.48, r: radiusAt(prof, prof[prof.length - 1][1] * 0.48) });
  const topsM = tops.map((o) => { F.add(o); o.castShadow = false; return o; });
  const fill = cupFill(K, cavity(prof, y1, { dome }), mat, { y0, y1: y1 + dome * 0.5, layers, insideMap, floaters: topsM });
  for (let i = 0; i < n; i++) {
    const o = topsM[i], extra = [];
    if (o) { const c = o.clone(); c.position.set(0, K.U.bd * 0.32 + 0.0088, 0.002); extra.push(c); }
    K.scoop(fill, lumpMorsel(K, scoopGeo(0.0122, 0.008, 80 + i), lump(i), extra), o ? { with: o } : { x: Math.cos(i * 2.4) * 0.012, z: Math.sin(i * 2.4) * 0.012 });
  }
  return K.rig(2.2);
}
function skyr(p) {
  const prof = cupProfile(0.033, 0.041, 0.064, 0.005), white = MAT.cream(0xfbf9f3), berry = fm(0x2a3266, { detail: 'skin', rough: 0.45, sheen: 0.6 });
  const tops = sunflower(6, 0.024, 1).map(([x, z], i) => { const m = new THREE.Mesh(ballGeo(0.0058, 7 + i, 0.03, 0.88), berry); m.position.set(x, 0.0545, z); return m; });
  return spoonCup(p, { util: 'pspoon', prof, y1: 0.05, mat: MAT.cream(0xfbf9f3), layers: () => 0xf7f4ec, tops, lump: () => white, cup: (K, F) => addBowl(F, prof, MAT.paper('band', '2a5ab0'), 0.0014) });
}
function tiramisu(p) {
  const prof = cupProfile(0.03, 0.039, 0.066, 0.004), H = 0.056, cream = MAT.cream(0xf6ecd2), sponge = fm(0x8a5a32, { detail: 'crust', height: 'hcrust', rough: 0.85 });
  const layers = (y) => { const v = y / H; return v < 0.27 ? 0x7e4e2a : v < 0.53 ? 0xf3e6c6 : v < 0.74 ? 0x8a5830 : v < 0.97 ? 0xf5e9ca : 0x4a2a16; };
  return spoonCup(p, {
    util: 'pspoon', prof, y1: H - 0.001, dome: 0.001, layers, n: 6, mat: fm(0xffffff, { map: colorMap('tiramisu'), rough: 0.7, sheen: 0.2 }),
    lump: (i) => (i % 2 ? sponge : cream), cup: (K, F) => addBowl(F, prof, clearMat(0xf6fafc, 0.13, 0.1), 0.0012),
  });
}
function granita(p) {
  const prof = cupProfile(0.029, 0.039, 0.082, 0.004), ice = fm(0xf4ea9a, { map: colorMap('granita'), height: 'hcrust', bump: 0.9, rough: 0.35, cc: 0.4, ccr: 0.35 });
  return spoonCup(p, {
    util: 'pspoon', prof, y1: 0.068, dome: 0.009, layers: () => 0xf6efb0, insideMap: 0, n: 6, lump: () => ice,
    mat: fm(0xffffff, { map: colorMap('granita'), height: 'hcrust', bump: 0.9, rough: 0.35, cc: 0.4, ccr: 0.35 }),
    cup: (K, F) => {
      addBowl(F, prof, clearMat(0xf6fafc, 0.13, 0.1), 0.0012);
      const peel = tube([V3(0.012, 0.073, 0.02), V3(0.02, 0.083, 0.024), V3(0.027, 0.088, 0.02), V3(0.03, 0.081, 0.012)], (t) => 0.0024 * Math.min(1, t * 6 + 0.2, (1 - t) * 6 + 0.2), 26, 6);
      mesh(peel, fm(0xf2cf2a, { detail: 'skin', rough: 0.4, cc: 0.4 }), F, 0, 0, 0, false);
    },
  });
}

/** Tteokbokki: gnocchi di riso e fogli di pesce nella salsa rossa piccante; stuzzicadenti. */
function tteokbokki(p) {
  const K = new DishKit('pick', p), F = K.C.food, rnd = K.rnd, prof = cupProfile(0.036, 0.047, 0.056, 0.004), Y1 = 0.044;
  addBowl(F, prof, MAT.paper('stripe', 'd8302a'));
  K.hold('cup', { yg: 0.024, r: radiusAt(prof, 0.024) });
  const sauce = fm(0xc02a12, { detail: 'cream', rough: 0.14, cc: 1, ccr: 0.05 }), rice = fm(0xe8876a, { rough: 0.2, cc: 0.9, ccr: 0.08 }), fish = fm(0xcf8a4a, { detail: 'cream', rough: 0.35, cc: 0.6, ccr: 0.15 });
  const cake = lumpy(new THREE.CapsuleGeometry(0.0066, 0.025, 6, 14), 0.0004, 300, 3), fold = slab(triShape(0.032, 0.03, 0.004), 0.0055, 0.0018, 10);
  fold.translate(0, 0, -0.014);
  lumpy(fold, 0.0011, 240, 5);
  const seats = [[0.012, 0.018, 1], [-0.02, 0.004, 0], [0.018, -0.012, 0], [-0.006, -0.024, 1], [-0.012, 0.024, 0], [0.004, 0.0, 0], [0.026, 0.008, 0]];
  const bits = seats.map(([x, z, f], i) => {
    const m = mesh(f ? fold : cake, f ? fish : rice, F, x, Y1 + 0.003 + (i % 3) * 0.0022, z, false);
    if (f) m.rotation.set(0.25, rnd() * TAU, 0.2); else m.rotation.set(Math.PI / 2 - 0.1, 0, rnd() * TAU);
    return m;
  });
  const top = mesh(heap(18, () => new THREE.IcosahedronGeometry(0.0009, 0), (r, P) => { const a = r() * TAU, d = Math.sqrt(r()) * 0.03; P.set(Math.cos(a) * d, 0, Math.sin(a) * d); }, 6), fm(0xf3e2b8, { rough: 0.5 }), F, 0, Y1 + 0.0008, 0, false);
  surfaceFill(K, { y0: 0.006, y1: Y1, rAt: (y) => radiusAt(prof, y) - 0.0005, mat: sauce, curve: 0.8, floaters: [...bits, top] });
  for (const i of [6, 0, 5, 1, 3, 2, 4]) K.piece(bits[i], seats[i][2] ? { rot: [Math.PI / 2, Math.PI / 2, 0] } : {});
  return K.rig(2.1);
}

/** Palline glassate nel bicchiere di carta (loukoumades al miele con cannella e noci). */
function loukoumades(p) {
  const K = new DishKit('pick', p), F = K.C.food, rnd = K.rnd, prof = cupProfile(0.036, 0.046, 0.05, 0.004), R = 0.0162;
  addBowl(F, prof, MAT.kraft());
  K.hold('cup', { yg: 0.022, r: radiusAt(prof, 0.022) });
  const gold = fm(0xcf8a34, { detail: 'fried', height: 'hfried', bump: 0.6, rough: 0.22, cc: 1, ccr: 0.08 }), nut = fm(0x9a6a3a, { height: 'hcrust', rough: 0.75 }), cin = spiceMat(0x8a4a1e, 0.9);
  const seat = [[0, 0.018, 0.062], [0.017, -0.009, 0.058], [-0.017, -0.008, 0.06], [0.0195, 0.0185, 0.0452], [-0.0198, 0.0182, 0.0448], [0, -0.0262, 0.0435], [0.014, 0.006, 0.024], [-0.014, -0.004, 0.022]];
  const balls = seat.map(([x, z, y], i) => {
    const g = group(F, x, y, z), geo = ballGeo(R * (0.94 + rnd() * 0.1), 21 + i, 0.05);
    mesh(geo, gold, g);
    sprinkle(g, { n: 5, r: 0.0022, box: true, squash: 0.7, mat: nut, seed: 3 + i, at: (r, P) => { const a = r() * TAU, d = Math.sqrt(r()) * R * 0.6; P.set(Math.cos(a) * d, Math.sqrt(R * R - d * d) + 0.0006, Math.sin(a) * d); } });
    sprinkle(g, { n: 16, r: 0.0005, mat: cin, seed: 13 + i, at: (r, P) => { const a = r() * TAU, d = Math.sqrt(r()) * R * 0.8; P.set(Math.cos(a) * d, Math.sqrt(R * R - d * d) + 0.0003, Math.sin(a) * d); } });
    g.rotation.y = rnd() * TAU;
    return g;
  });
  for (const b of balls) K.piece(b);
  return K.rig(2);
}

/** Patatine nel cono di carta a quadretti (con la maionese per le frites belghe): mazzetti presi con le dita. */
function friesCone(p, mayo) {
  const K = new DishKit('hand', p), F = K.C.food, rnd = K.rnd, H = 0.13, rT = 0.044;
  const cone = addCone(F, { rT, H, mat: MAT.paper('check', mayo ? '1d3f8c' : 'c53030') });
  K.hold('cup', { yg: 0.05, r: cone.rAt(0.05) });
  const fry = MAT.fried(mayo ? 0xe2ac48 : 0xeab94e), s = mayo ? 0.0098 : 0.0082, len = 0.064;
  const low = mesh(heap(18, (r) => fryGeo(r, s, 0.05 + r() * 0.012), (r, P) => { const y = 0.068 + r() * 0.036, a = r() * TAU, d = Math.sqrt(r()) * (cone.rAt(y) - 0.012); P.set(Math.cos(a) * d, y, Math.sin(a) * d); }, 7), fry, F, 0, 0, 0, false);
  fitCone(F, low, cone, H);
  moundFill(K, low, { sMin: 0.5, hMin: 0.5 });
  const white = MAT.sauce(0xf7f0d6);
  if (mayo) { const d = mesh(dollopGeo(0.022, 0.016, 5), white, F, 0.006, 0.136, 0.004, false); d.rotation.set(0.12, 0, -0.1); moundFill(K, d, { base: 0.136, sMin: 0.4, hMin: 0.3 }); }
  const bundles = sunflower(8, 0.03, 0.5).map(([x, z], i) => {
    const m = mesh(fryBundle(rnd, 3, s, len), fry, F, x, 0.132 + (i % 3) * 0.006 - Math.hypot(x, z) * 0.25, z);
    m.rotation.set(z * 9 + (rnd() - 0.5) * 0.2, rnd() * TAU, -x * 9 + (rnd() - 0.5) * 0.2, 'XZY');
    return fitCone(F, m, cone, H);
  });
  const tip = lumpy(ellipsoid(0.013, 0.02, 0.013, { ws: 14, hs: 10 }), 0.0012, 260, 4);
  for (const i of [6, 2, 7, 5, 1, 4, 3, 0]) {
    const o = {};
    if (mayo) { o.extra = new THREE.Mesh(tip, white); o.extra.position.set(0, len * 0.46, 0); }
    K.piece(bundles[i], o);
  }
  return K.rig(2);
}

const strawPaper = () => fm(0xe8d08a, { height: 'hwrap', bump: 0.6, rough: 0.92, side: DS });
/** Cuoppo napoletano: crocchè, arancinette e zeppoline di pasta cresciuta con le alghe nel cono di carta paglia. */
function cuoppo(p) {
  const K = new DishKit('hand', p), F = K.C.food, rnd = K.rnd, H = 0.125;
  const cone = addCone(F, { rT: 0.05, H, mat: strawPaper(), slant: 0.24 });
  K.hold('cup', { yg: 0.046, r: cone.rAt(0.046) });
  const crumb = MAT.fried(0xc07a2c), dough = fm(0xffffff, { map: colorMap('zeppoline'), height: 'hfried', bump: 1, rough: 0.5, cc: 0.4, ccr: 0.35 });
  const low = mesh(heap(12, (r) => ballGeo(0.0125 + r() * 0.003, (r() * 90) | 0, 0.12), (r, P) => { const y = 0.062 + r() * 0.036, a = r() * TAU, d = Math.sqrt(r()) * Math.max(0.002, cone.rAt(y) - 0.016); P.set(Math.cos(a) * d, y, Math.sin(a) * d); }, 3), dough, F, 0, 0, 0, false);
  fitCone(F, low, cone, H);
  moundFill(K, low, { sMin: 0.5, hMin: 0.5 });
  const croc = lumpy(new THREE.CapsuleGeometry(0.0118, 0.03, 8, 18), 0.0009, 260, 4), ball = ballGeo(0.0185, 9, 0.035);
  const seats = [['c', 0.004, 0.131, 0.02], ['a', -0.022, 0.126, 0.004], ['z', 0.024, 0.123, 0.002], ['c', -0.006, 0.133, -0.018], ['z', 0.002, 0.121, 0.0], ['a', 0.016, 0.108, -0.012], ['z', -0.012, 0.106, 0.012]];
  const bits = seats.map(([k, x, y, z], i) => {
    const m = mesh(k === 'c' ? croc : k === 'a' ? ball : ballGeo(0.0145, 40 + i, 0.16, 0.9), k === 'z' ? dough : crumb, F, x, y, z);
    if (k === 'c') m.rotation.set(0.5 * Math.sign(z), rnd(), 0.35); else m.rotation.set(rnd() * 3, rnd() * 6, rnd() * 3);
    return fitCone(F, m, cone, H);
  });
  for (const b of bits) K.piece(b, b === bits[0] || b === bits[3] ? {} : { rot: ROT0 });
  return K.rig(2.1);
}
/** Gambero fritto (C con la coda) e alice infarinata, lunghi Y perché escano dalle dita verso la bocca. */
function shrimpGeo() {
  const pts = [];
  for (let i = 0; i <= 8; i++) { const a = -1.9 + (i / 8) * 3.5; pts.push(V3(Math.cos(a) * 0.0115 - 0.004, Math.sin(a) * 0.0135, 0)); }
  const body = lumpy(tube(pts, (t) => 0.0062 * Math.min(1, t * 9 + 0.05) * (1 - 0.6 * t), 34, 11), 0.0008, 330, 5);
  const fins = [-0.35, 0.35].map((a) => ellipsoid(0.0055, 0.013, 0.0016, { ws: 10, hs: 8 }).rotateZ(1.15 + a).translate(-0.0165, 0.0142, 0));
  return { body, tail: mergeGeos(fins) };
}
function scartosso(p) {
  const K = new DishKit('hand', p), F = K.C.food, rnd = K.rnd, H = 0.125;
  const cone = addCone(F, { rT: 0.05, H, mat: strawPaper(), slant: 0.24 });
  K.hold('cup', { yg: 0.046, r: cone.rAt(0.046) });
  const flour = MAT.fried(0xe0b45c), pink = MAT.fried(0xe2975a), shell = fm(0xd84a1e, { rough: 0.35, cc: 0.6 });
  const ringG = (s) => lumpy(new THREE.TorusGeometry(0.0125, 0.0052, 10, 24), 0.0012, 300, s);
  const low = mesh(heap(12, (r) => (r() < 0.5 ? ringG((r() * 50) | 0) : lumpy(ellipsoid(0.01, 0.036, 0.009, { ws: 12, hs: 9 }), 0.001, 260, 3)), (r, P) => { const y = 0.064 + r() * 0.036, a = r() * TAU, d = Math.sqrt(r()) * Math.max(0.002, cone.rAt(y) - 0.017); P.set(Math.cos(a) * d, y, Math.sin(a) * d); }, 5), flour, F, 0, 0, 0, false);
  fitCone(F, low, cone, H);
  moundFill(K, low, { sMin: 0.5, hMin: 0.5 });
  const sg = shrimpGeo(), fishBody = mergeGeos([lumpy(ellipsoid(0.0115, 0.046, 0.0085, { ws: 16, hs: 14 }), 0.0009, 260, 8), lumpy(ellipsoid(0.013, 0.011, 0.002, { ws: 12, hs: 8 }), 0.0006, 300, 9).translate(0, -0.0265, 0)]);
  const make = {
    r: (i) => { const g = new THREE.Group(); mesh(ringG(30 + i), flour, g); return g; },
    s: () => { const g = new THREE.Group(); mesh(sg.body, pink, g); mesh(sg.tail, shell, g, 0, 0, 0, false); return g; },
    a: () => { const g = new THREE.Group(); mesh(fishBody, flour, g); return g; },
  };
  const seats = [['r', 0.02, 0.128, 0.014], ['s', -0.016, 0.131, 0.014], ['a', 0.004, 0.137, -0.018], ['r', -0.022, 0.124, -0.012], ['s', 0.02, 0.12, -0.01], ['r', 0, 0.117, 0.006], ['a', -0.006, 0.11, 0.002]];
  const bits = seats.map(([k, x, y, z], i) => {
    const g = make[k](i);
    F.add(g);
    g.position.set(x, y, z);
    if (k === 'a') g.rotation.set(z * 12, rnd() * 3, -x * 12 + 0.2); else g.rotation.set(1.1 + rnd() * 0.8, rnd() * 6, rnd() * 0.8);
    return fitCone(F, g, cone, H);
  });
  const lemon = group(F, -0.034, 0.134, 0.012);
  mesh(slab(halfMoon(0.017, 20), 0.007, 0.001, 20), fm(0xf4dc4a, { detail: 'skin', rough: 0.35, cc: 0.5 }), lemon);
  lemon.rotation.set(1.3, 0.3, 0.5);
  for (const b of bits) K.piece(b);
  return K.rig(2.1);
}

/** Sacchetto di carta con le palline calde (puff-puff, pão de queijo): prese una a una, le altre salgono. */
function ballBag(p, { paper, ball, r = 0.018, n = 6 }) {
  const K = new DishKit('hand', p), F = K.C.food, rnd = K.rnd;
  addTray(F, { w: 0.056, l: 0.084, h: 0.104, r: 0.013, flare: 0.005, nH: 9, crumple: 0.0026, seed: 6, rim: 0 }, paper);
  K.hold('cup', { yg: 0.05, r: 0.03 });
  const slots = [[0, 0.101, 0.004], [0.004, 0.083, -0.021], [-0.003, 0.081, 0.023], [0.002, 0.056, 0.002], [0, 0.04, -0.024], [0, 0.038, 0.024]];
  const balls = [];
  for (let i = 0; i < n; i++) {
    const g = group(F, ...slots[i]);
    ball(g, i, r * (0.95 + rnd() * 0.1));
    g.rotation.set(rnd() * 0.8, rnd() * TAU, rnd() * 0.8);
    balls.push(g);
  }
  // Presa una pallina, quelle sotto salgono verso la bocca del sacchetto
  const goal = balls.map((b) => b.position.clone());
  K.counters.push((c) => { for (let j = c; j < n; j++) goal[j].set(...slots[j - c]); });
  K.ticks.push((dt) => { for (let j = 0; j < n; j++) balls[j].position.lerp(goal[j], 1 - Math.exp(-dt * 6)); });
  for (const b of balls) K.piece(b, { rot: ROT0 });
  return K.rig(2);
}
function puffpuff(p) {
  const gold = fm(0xb8742c, { detail: 'fried', height: 'hfried', bump: 0.5, rough: 0.42, cc: 0.35, ccr: 0.35 }), sugar = MAT.sugar();
  return ballBag(p, {
    paper: fm(0xf3efe6, { height: 'hwrap', bump: 0.8, rough: 0.88, side: DS }), r: 0.0185,
    ball: (g, i, r) => { const geo = ballGeo(r, 5 + i, 0.03); mesh(geo, gold, g); sprinkle(g, { n: 40, r: 0.0005, mat: sugar, seed: 3 + i, at: (q, P) => { P.set(q() - 0.5, q() - 0.5, q() - 0.5).normalize().multiplyScalar(r * 1.01); } }); },
  });
}
function paodequeijo(p) {
  const crust = fm(0xffffff, { vc: true, detail: 'crust', height: 'hcrust', bump: 1.2, rough: 0.55, cc: 0.2 });
  return ballBag(p, {
    paper: MAT.kraft(), r: 0.0185,
    ball: (g, i, r) => {
      const geo = ballGeo(r, 25 + i, 0.05, 0.9);
      mesh(paintVerts(geo, (x, y, z, nx, ny, nz, j, c) => { const k = CL(0.55 + y / (r * 1.6) + noise3(x * 190, y * 190, z * 190, 4 + i) * 0.5, 0, 1); c.set(0xf2dc9c).lerp(_c.set(0xb8742a), k * 0.85); }), crust, g);
    },
  });
}

/** Pani puri: gusci croccanti pieni di patate e ceci con l'acqua speziata, nella ciotolina di foglie. */
function panipuri(p) {
  const K = new DishKit('hand', p), F = K.C.food, rnd = K.rnd, R = 0.0185;
  const leafG = lathe([[0, 0], [0.03, 0], [0.042, 0.005], [0.05, 0.016], [0.056, 0.03]], 60), lp = leafG.attributes.position;
  for (let i = 0; i < lp.count; i++) {
    const x = lp.getX(i), z = lp.getZ(i), r = Math.hypot(x, z), a = Math.atan2(z, x), k = SM(r, 0.028, 0.056);
    lp.setXYZ(i, x * (1 + Math.sin(a * 6 + 0.7) * 0.05 * k), lp.getY(i) + Math.sin(a * 6) * 0.0035 * k, z * (1 + Math.sin(a * 6 + 0.7) * 0.05 * k));
  }
  mesh(smooth(uvScale(leafG, 3, 2)), fm(0x7c7a34, { detail: 'leaf', height: 'hridge', bump: 0.7, rough: 0.6, cc: 0.2, side: DS }), F);
  K.hold('tray', {});
  const shellG = lumpy(new THREE.SphereGeometry(R, 24, 14, 0, TAU, 0.68, Math.PI - 0.68), 0.0009, 180, 4), crisp = fm(0xd89c48, { detail: 'fried', height: 'hfried', bump: 0.8, rough: 0.42, cc: 0.45, ccr: 0.3, side: DS });
  const fillG = domeGeo(R * 0.6, R * 0.72, R * 0.9, 6, 0.0012, 330), mash = fm(0xe0c072, { height: 'hcrust', bump: 1.2, rough: 0.6, cc: 0.3 });
  const water = fm(0x5e7a1e, { rough: 0.08, cc: 1, ccr: 0.04, opacity: 0.75 }), waterG = new THREE.CircleGeometry(R * 0.62, 22).rotateX(-Math.PI / 2);
  const puris = [], herb = MAT.leaf(0x3f7a24);
  for (let i = 0; i < 6; i++) {
    const a = (i / 5) * TAU, c = i === 5, g = group(F, c ? 0 : Math.cos(a) * 0.0325, c ? 0.034 : 0.02, c ? 0 : Math.sin(a) * 0.0325);
    mesh(shellG, crisp, g);
    mesh(fillG, mash, g, 0, 0, 0, false);
    mesh(waterG, water, g, 0, R * 0.765, 0, false);
    sprinkle(g, { n: 6, r: 0.0013, squash: 0.4, mat: herb, seed: 4 + i, at: (r, P) => { P.set((r() - 0.5) * 0.014, R * 0.92, (r() - 0.5) * 0.014); } });
    g.rotation.set((rnd() - 0.5) * 0.3, rnd() * TAU, (rnd() - 0.5) * 0.3);
    puris.push(g);
  }
  for (let i = 5; i >= 0; i--) K.piece(puris[i], { rot: [Math.PI, 0, 0] });
  return K.rig(2.1);
}

const BOX_RECIPES = {
  currywurst, takoyaki, fishchips, jacket, raclette, kimbap, pasto_pronto: pastoPronto, mici, pierogi, draniki, bliny, pavbhaji,
  ramen, gulyas, jollof, koshari, acai, skyr, tiramisu, granita, tteokbokki, loukoumades,
  fries: (p) => friesCone(p, false), frites_mayo: (p) => friesCone(p, true), cuoppo, scartosso, puffpuff, paodequeijo, panipuri,
};
function buildBox({ recipe, seed = 7 }) { return BOX_RECIPES[recipe]({ seed }); }

/* ---------------------------------------------------------------------------------------------------------------
   D. Bevande. Frame naturale: asse lungo +Y, la bocca beve dal lato +Z del bordo. Il liquido è la cavità piena tagliata
   dal piano del livello, che resta orizzontale anche inclinando il bicchiere e cala a ogni sorso; il bicchiere si
   inclina quanto basta perché il liquido arrivi al bordo (tiltAt).
   --------------------------------------------------------------------------------------------------------------- */
/** Vetro e plastica trasparente: i riflessi restano pieni anche dove il materiale è quasi invisibile. */
function glassCompile(shader) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
float glassSpec = dot(totalSpecular, vec3(0.3333));
#ifdef USE_CLEARCOAT
glassSpec += dot(clearcoatSpecularDirect + clearcoatSpecularIndirect, vec3(0.3333));
#endif
diffuseColor.a = clamp(diffuseColor.a + glassSpec * 0.9, 0.0, 1.0);
#include <opaque_fragment>`);
}
function glassKey() { return 'sfp-handfood-glass'; }
function clearMat(tint = 0xf4fafd, opacity = 0.14, rough = 0.04) {
  // Il vetro non diffonde: colore scuro e quasi invisibile, si vedono solo i riflessi (aggiunti all'opacità)
  const c = new THREE.Color(tint).multiplyScalar(0.55).getHex();
  const m = fm(c, { rough, cc: 1, ccr: 0.03, opacity, side: THREE.DoubleSide });
  m.forceSinglePass = true;
  m.onBeforeCompile = glassCompile;
  m.customProgramCacheKey = glassKey;
  return m;
}

const citrus = (rind, pith, flesh, streak) => (g, w, h, rnd) => {
  const cx = w / 2, cy = h / 2, R = w / 2, N = 9;
  fill(g, w, h, rind);
  g.fillStyle = pith;
  g.beginPath(); g.arc(cx, cy, R * 0.93, 0, TAU); g.fill();
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * TAU + 0.05, a1 = ((i + 1) / N) * TAU - 0.05, am = (a0 + a1) / 2;
    g.fillStyle = flesh;
    g.beginPath();
    g.moveTo(cx + Math.cos(am) * R * 0.1, cy + Math.sin(am) * R * 0.1);
    g.lineTo(cx + Math.cos(a0) * R * 0.76, cy + Math.sin(a0) * R * 0.76);
    g.quadraticCurveTo(cx + Math.cos(am) * R * 0.94, cy + Math.sin(am) * R * 0.94, cx + Math.cos(a1) * R * 0.76, cy + Math.sin(a1) * R * 0.76);
    g.closePath(); g.fill();
    g.strokeStyle = streak; g.lineWidth = 1.4;
    for (let k = 0; k < 7; k++) {
      const a = a0 + (a1 - a0) * (0.15 + rnd() * 0.7), r0 = 0.25 + rnd() * 0.25, r1 = r0 + 0.12 + rnd() * 0.25;
      g.beginPath(); g.moveTo(cx + Math.cos(a) * R * r0, cy + Math.sin(a) * R * r0); g.lineTo(cx + Math.cos(a) * R * Math.min(0.82, r1), cy + Math.sin(a) * R * Math.min(0.82, r1)); g.stroke();
    }
  }
};
COLOR.lemon = citrus('#f0cc22', '#fbf5d6', '#f5e05e', 'rgba(255,250,200,0.6)');
COLOR.orange = citrus('#ee8418', '#fbe8c0', '#f69c2c', 'rgba(255,214,140,0.6)');
COLOR.lime = citrus('#4f8a22', '#eaf2ca', '#aed252', 'rgba(232,248,180,0.6)');
COLOR.crema = (g, w, h, rnd) => {
  fill(g, w, h, '#b87a3c');
  blobs(g, w, h, rnd, 30, 6, 22, '214,158,92', 0.45);
  blobs(g, w, h, rnd, 22, 4, 14, '120,66,26', 0.35);
  dots(g, w, h, rnd, 160, 0.6, 1.6, '240,204,150', 0.4);
};
const RIND = { lemon: 0xf0cc22, orange: 0xee8418, lime: 0x4f8a22 };

/** Fetta di agrume (asse Y). */
function wheel(parent, kind, r = 0.021, t = 0.0034) {
  const face = fm(0xffffff, { map: colorMap(kind), rough: 0.3, cc: 0.7, ccr: 0.15 });
  return mesh(new THREE.CylinderGeometry(r, r, t, 32), [fm(RIND[kind], { rough: 0.4, cc: 0.4 }), face, face], parent, 0, 0, 0, false);
}
/** Fetta infilata sul bordo del bicchiere all'angolo a (0 = +X, verso +Z), in piedi nella direzione del raggio. */
function rimWheel(parent, kind, R, H, a, r = 0.021) {
  const m = wheel(parent, kind, r);
  m.quaternion.setFromUnitVectors(V3(0, 1, 0), V3(-Math.sin(a), 0, Math.cos(a)));
  m.position.set(Math.cos(a) * R, H + r * 0.32, Math.sin(a) * R);
  return m;
}
/** Fogliolina con la nervatura piegata, lunga l lungo +Y. */
function leafletGeo(l, w) {
  const g = new THREE.PlaneGeometry(1, 1, 4, 6), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) + 0.5, half = w * 0.5 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.8), x = p.getX(i) * 2 * half;
    p.setXYZ(i, x, t * l, Math.abs(x) * 0.45 + Math.sin(t * 2.6) * l * 0.16);
  }
  g.computeVertexNormals();
  return g;
}
/** Ciuffo di menta (origine alla base del rametto). */
function mint(parent, x, y, z, s = 1) {
  const geos = [], M = new THREE.Matrix4(), Q = new THREE.Quaternion();
  for (let i = 0; i < 8; i++) {
    const up = Math.floor(i / 2), a = up * 1.45 + (i % 2) * Math.PI, tilt = 1.15 - up * 0.22, l = (0.021 - up * 0.0022) * s;
    Q.setFromEuler(new THREE.Euler(0, a, 0)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, 0, 0)));
    geos.push(leafletGeo(l, l * 0.62).applyMatrix4(M.compose(V3(0, (0.006 + up * 0.0055) * s, 0), Q, V3(1, 1, 1))));
  }
  geos.push(tube([V3(0, -0.014 * s, 0), V3(0.0008, 0.004 * s, 0), V3(0, 0.024 * s, 0)], () => 0.0009 * s, 6, 5));
  return mesh(mergeGeos(geos), MAT.leaf(0x3c8a2c), parent, x, y, z, false);
}

/** Prova del livello di una cavità { y0, y1, r0, r1 }: quota y(f) da dritto e inclinazione tilt(f, H, R) alla quale il
 *  liquido arriva al bordo (alto H, raggio R). */
function levelProbe(cav) {
  const frame = { matrixWorld: new THREE.Matrix4() }, c = new Cutter(frame);
  const at = (f, th) => { frame.matrixWorld.makeRotationX(th); c.setLevel(f, cav.y0, cav.y1, cav.r0, cav.r1); return c.levelY(); };
  return {
    y: (f) => at(f, 0),
    tilt(f, H, R) {
      let lo = 0, hi = 2.3;
      for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (at(f, m) >= H * Math.cos(m) - R * Math.sin(m)) hi = m; else lo = m; }
      return hi;
    },
  };
}

/**
 * Rig del sorso: bites = sorsi; setProgress(k) con k continuo 0..1 abbassa il liquido; tiltAt(k) = inclinazione; tip() =
 * bordo (o cima della cannuccia) da portare alle labbra.
 */
function sipRig(S, o) {
  const { H, R, cav, fill = 0.86, sips = 3, mode = 'sip', cycle = 2.2, cut = null, onLevel = null, maxTilt = 1.6, rest = 0.02 } = o;
  const tip = o.tip || V3(0, H, R), lv = levelProbe(cav), N = 12, tilts = [];
  for (let i = 0; i <= N; i++) tilts.push(mode === 'straw' ? 0.2 : Math.min(maxTilt, lv.tilt(Math.max(rest, fill * (1 - i / N)), H, R) + 0.05));
  let shown = -1;
  const rig = {
    mode, cycle, bites: sips, grip: 'glass', grasp: S.grasp, q: S.mount.quaternion, len: H, drink: true,
    tip(out) { return toHold(S, out.copy(tip)); },
    tiltAt(k) { const x = CL(k, 0, 1) * N, i = Math.min(N - 1, Math.floor(x)); return THREE.MathUtils.lerp(tilts[i], tilts[i + 1], x - i); },
    setProgress(k) {
      k = CL(k, 0, 1);
      if (Math.abs(k - shown) < 5e-5) return;
      shown = k;
      const f = Math.max(rest, fill * (1 - k));
      if (cut) cut.setLevel(f, cav.y0, cav.y1, cav.r0, cav.r1);
      if (onLevel) onLevel(lv.y(f), k);
    },
    update() {},
  };
  rig.setProgress(0);
  S.root.userData.eat = rig;
  return S.root;
}

/** Parti di un liquido trasparente: prima il retro (superficie e pareti lontane), poi il davanti, sempre nello stesso
 *  ordine: con un solo passaggio i triangoli si mescolerebbero a caso. */
function backCompile(shader) {
  cutCompile.call(this, shader);
  shader.fragmentShader = shader.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (gl_FrontFacing) discard;');
}
function backKey() { return 'sfp-handfood-back'; }

/** Liquido: cavità piena (profilo interno [[r, y]] dal fondo al bordo) tagliata dal livello. */
function liquidIn(F, inner, color, opacity) {
  const cut = new Cutter(F), prof = [];
  for (const [r, y] of inner) prof.push([Math.max(0.0001, r - 0.0003), y + 0.0002]);
  prof.push([0.0001, prof[prof.length - 1][1]]);
  const geo = smooth(lathe(prof, 40)), c = new THREE.Color(color), solid = opacity >= 0.97;
  const make = (o) => {
    const m = fm(color, { rough: 0.05, cc: 0.9, ccr: 0.03, opacity: o });
    m.emissive.copy(c).multiplyScalar(0.16); // luce che attraversa la bevanda
    return m;
  };
  const inside = c.clone().lerp(new THREE.Color(0xffffff), 0.05).getHex(), main = cuttable(cut, mesh(geo, make(solid ? 1 : opacity), F, 0, 0, 0, opacity > 0.6), inside);
  main.renderOrder = solid ? 0 : 1.2;
  if (!solid) {
    main.material.side = THREE.FrontSide;
    const back = cuttable(cut, mesh(geo, make(Math.min(1, opacity + 0.06)), F, 0, 0, 0, false), inside);
    back.material.onBeforeCompile = backCompile;
    back.material.customProgramCacheKey = backKey;
    back.material.forceSinglePass = true;
    back.renderOrder = 1;
  }
  return { cut, mesh: main, inner };
}

/** Schiuma o crema di spessore h sopra il liquido: fascia lungo la parete e disco in cima, orizzontale nel mondo e
 *  largo quanto il bicchiere a quella quota (anche inclinato). */
const _ax = new THREE.Vector3(), _ay = new THREE.Vector3(), _az = new THREE.Vector3(), _ao = new THREE.Vector3();
function foamIn(F, inner, liq, color, h, rough = 0.75) {
  const cut = new Cutter(F, true), prof = [];
  cut.follow = liq.cut; cut.offset = h; cut.band = true;
  for (const [r, y] of inner) prof.push([Math.max(0.0001, r - 0.0002), y + 0.0004]);
  prof.push([0.0001, prof[prof.length - 1][1]]);
  const mat = () => fm(color, { detail: 'cream', height: 'hcrust', bump: 0.6, rough, sheen: 0.25 });
  cuttable(cut, mesh(smooth(lathe(prof, 40)), mat(), F, 0, 0, 0, false), color);
  // Disco: tagliato solo da fondo e bordo del bicchiere (quando l'ellisse è molto allungata)
  const y0 = inner[0][1] + 0.0006, y1 = topOf(inner) + 0.0002, lid = new Cutter(F, true);
  lid.shave(0, V3(0, 1, 0), y1);
  lid.shave(1, V3(0, -1, 0), -y0);
  const RB = 0.02, top = cuttable(lid, mesh(planarUV(new THREE.CircleGeometry(RB, 40).rotateX(-Math.PI / 2), RB), mat(), F, 0, inner[0][1] + 0.02, 0, false), 'thin');
  top.frustumCulled = false;
  top.onBeforeRender = () => {
    cut.update();
    lid.update();
    const m = F.matrixWorld;
    _ay.setFromMatrixColumn(m, 1);
    const sc = _ay.length() || 1;
    _ay.divideScalar(sc);
    _ao.setFromMatrixPosition(m);
    const c = Math.max(0.12, _ay.y), H = CL((cut.yL - _ao.y) / (c * sc), y0, y1), r = ((radiusAt(inner, H) - 0.0004) * sc) / RB;
    _ax.set(_ay.x, 0, _ay.z); // direzione dell'inclinazione: lì il disco si allunga
    if (_ax.lengthSq() < 1e-6) _ax.set(1, 0, 0);
    _ax.normalize();
    _az.set(-_ax.z, 0, _ax.x);
    _ao.addScaledVector(_ay, H * sc);
    top.matrixWorld.set((_ax.x * r) / c, 0, _az.x * r, _ao.x, 0, r, 0, _ao.y, (_ax.z * r) / c, 0, _az.z * r, _ao.z, 0, 0, 0, 1);
  };
  return cut;
}
/** Cubetti di ghiaccio: galleggiano per un terzo e, quando il liquido finisce, restano ammucchiati sul fondo. */
function iceIn(F, n, s, y0, R, tint, seed = 5, fill = null) {
  const rnd = prng(seed * 733), col = new THREE.Color(0xf6fcff).lerp(new THREE.Color(tint), 0.25);
  const mat = fm(col.getHex(), { rough: 0.12, cc: 1, ccr: 0.05, opacity: 0.55 }), list = [];
  mat.depthWrite = true;
  for (let i = 0; i < n; i++) {
    const sz = s * (0.88 + rnd() * 0.24), a = i * 2.2 + rnd() * 0.6, d = n === 1 ? 0 : Math.min(R - sz * 0.72, sz * 0.62), layer = Math.floor(i / (n > 3 ? 3 : n));
    const m = mesh(lumpy(ellipsoid(sz, sz * 0.92, sz, { square: 0.95, ws: 16, hs: 12 }), sz * 0.03, 2.4 / sz, seed + i), mat, F, Math.cos(a) * d, 0, Math.sin(a) * d, false);
    m.rotation.set((rnd() - 0.5) * 0.7, rnd() * TAU, (rnd() - 0.5) * 0.7);
    list.push({ m, sz, floor: y0 + sz * (0.5 + layer * 0.72), dy: -layer * sz * 0.86 + sz * (0.02 + rnd() * 0.12) });
  }
  return (y) => { for (const q of list) q.m.position.y = Math.max(q.floor, y + q.dy); };
}
/** Bollicine dentro il liquido (si fermano al livello). */
function bubblesIn(F, liq, inner, y0, y1, seed = 4, n = 70) {
  const b = sprinkle(F, { n, r: 0.0007, squash: 1, mat: fm(0xffffff, { rough: 0.1, opacity: 0.5 }), seed, at: (r, P) => { const y = y0 + r() * (y1 - y0), a = r() * TAU, d = (radiusAt(inner, y) - 0.0016) * (r() < 0.6 ? 1 : Math.sqrt(r())); P.set(Math.cos(a) * d, y, Math.sin(a) * d); } });
  return cuttable(liq.cut, b, 'thin');
}
/** Cannuccia di carta a righe tra due punti, piegata verso la bocca. */
function straw(F, a, b, hex = 'c53030', r = 0.0031, bend = 0.02) {
  const d = b.clone().sub(a), knee = a.clone().addScaledVector(d, 0.78), top = b.clone().add(V3(0, -0.004, bend));
  const g = tube([a, a.clone().addScaledVector(d, 0.4), knee, knee.clone().lerp(top, 0.45).add(V3(0, 0.003, -bend * 0.12)), top], () => r, 34, 12);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + uv.getY(i) * 1.5, uv.getY(i) * 3); // righe a spirale
  mesh(g, hex ? MAT.paper('stripe', hex) : fm(0x1c1c1f, { rough: 0.35, cc: 0.3, side: DS }), F, 0, 0, 0, false);
  return top;
}
/** Guscio chiuso di un bicchiere spesso: profilo esterno dal centro del fondo al bordo e interno a ritroso. */
const shellOf = (outer, inner, seg = 48) => smooth(lathe([...outer, ...inner.slice().reverse()], seg));
const topOf = (inner) => inner[inner.length - 1][1];

/* Bicchieri: ogni voce dà { outer, inner, H, R, cav, yg, rg } --------------------------------------------------- */
const GLASSES = {
  tumbler: { outer: [[0, 0], [0.033, 0], [0.0352, 0.0015], [0.0365, 0.02], [0.0412, 0.0872], [0.0408, 0.0884]], inner: [[0, 0.0115], [0.031, 0.0115], [0.0335, 0.014], [0.0343, 0.022], [0.0392, 0.0872], [0.0398, 0.0884]], cav: { y0: 0.0115, y1: 0.0872, r0: 0.0328, r1: 0.0392 }, yg: 0.042, rg: 0.0382 },
  highball: { outer: [[0, 0], [0.0275, 0], [0.0292, 0.0015], [0.0296, 0.02], [0.034, 0.1445], [0.0337, 0.1455]], inner: [[0, 0.0105], [0.026, 0.0105], [0.0276, 0.013], [0.0322, 0.1445], [0.0327, 0.1455]], cav: { y0: 0.0105, y1: 0.1445, r0: 0.0272, r1: 0.0322 }, yg: 0.062, rg: 0.0316 },
  wine: {
    outer: [[0, 0], [0.034, 0], [0.0346, 0.0012], [0.03, 0.0028], [0.012, 0.0058], [0.0045, 0.012], [0.0036, 0.03], [0.0034, 0.058], [0.0042, 0.077], [0.009, 0.0862], [0.022, 0.095], [0.034, 0.108], [0.0405, 0.126], [0.0415, 0.142], [0.039, 0.165], [0.0345, 0.19], [0.0325, 0.2045], [0.0321, 0.2052]],
    inner: [[0, 0.0885], [0.012, 0.0915], [0.0235, 0.0988], [0.0335, 0.111], [0.0393, 0.127], [0.0403, 0.142], [0.0378, 0.165], [0.0333, 0.19], [0.0314, 0.2045], [0.0315, 0.2052]],
    cav: { y0: 0.0935, y1: 0.2045, r0: 0.0345, r1: 0.0345 }, yg: 0.066, rg: 0.012,
  },
  balloon: {
    outer: [[0, 0], [0.036, 0], [0.0366, 0.0012], [0.031, 0.0028], [0.012, 0.0058], [0.0048, 0.012], [0.0039, 0.03], [0.0038, 0.052], [0.0046, 0.068], [0.011, 0.0765], [0.028, 0.0855], [0.0415, 0.1], [0.0478, 0.119], [0.0482, 0.137], [0.045, 0.16], [0.0405, 0.1795], [0.04, 0.1802]],
    inner: [[0, 0.079], [0.015, 0.0818], [0.029, 0.0898], [0.0405, 0.103], [0.0464, 0.12], [0.0468, 0.137], [0.0437, 0.16], [0.0393, 0.1795], [0.0394, 0.1802]],
    cav: { y0: 0.0835, y1: 0.1795, r0: 0.041, r1: 0.041 }, yg: 0.058, rg: 0.012,
  },
  beer: {
    outer: [[0, 0], [0.028, 0], [0.0298, 0.0015], [0.0288, 0.012], [0.0282, 0.03], [0.031, 0.075], [0.0372, 0.125], [0.0388, 0.148], [0.0378, 0.1595], [0.0373, 0.1606]],
    inner: [[0, 0.0115], [0.024, 0.0115], [0.0258, 0.014], [0.0262, 0.03], [0.029, 0.075], [0.0352, 0.125], [0.0368, 0.148], [0.0359, 0.1595], [0.0363, 0.1606]],
    cav: { y0: 0.0115, y1: 0.1595, r0: 0.025, r1: 0.0362 }, yg: 0.064, rg: 0.03,
  },
  shot: { outer: [[0, 0], [0.0185, 0], [0.0196, 0.001], [0.02, 0.012], [0.0245, 0.0595], [0.0241, 0.0603]], inner: [[0, 0.0115], [0.0165, 0.0115], [0.0178, 0.0135], [0.0226, 0.0595], [0.0231, 0.0603]], cav: { y0: 0.0115, y1: 0.0595, r0: 0.0176, r1: 0.0226 }, yg: 0.026, rg: 0.0216 },
  tulip: {
    outer: [[0, 0], [0.0195, 0], [0.0208, 0.0012], [0.0214, 0.004], [0.0212, 0.009], [0.0232, 0.02], [0.0238, 0.03], [0.0206, 0.05], [0.0196, 0.0585], [0.0214, 0.07], [0.0262, 0.0825], [0.0258, 0.0832]],
    inner: [[0, 0.0055], [0.0185, 0.0056], [0.02, 0.01], [0.022, 0.0202], [0.0226, 0.03], [0.0194, 0.05], [0.0184, 0.0585], [0.0202, 0.07], [0.025, 0.0825], [0.0253, 0.0832]],
    cav: { y0: 0.0055, y1: 0.0825, r0: 0.0208, r1: 0.0212 }, yg: 0.05, rg: 0.021,
  },
};
/** Bicchiere di plastica trasparente da asporto (parete sottile). */
const CLEAR = cupProfile(0.029, 0.0435, 0.114, 0.003);

/**
 * Bevanda in un bicchiere di vetro o di plastica: d = { v (bicchiere), c (colore), o (opacità), fill, ice [n, lato],
 * bubbles, foam [colore, spessore], deco(F, G) (guarnizioni), straw, sips, mode }.
 */
function buildGlass(d) {
  const S = shell(), F = S.food, plastic = d.v === 'clear';
  const G = plastic ? { inner: CLEAR, H: 0.114, R: 0.0435, cav: { y0: 0.0008, y1: 0.113, r0: 0.0285, r1: 0.0432 }, yg: 0.05, rg: 0.0352 } : { ...GLASSES[d.v], H: topOf(GLASSES[d.v].inner) };
  if (!plastic) G.R = (G.inner[G.inner.length - 1][0] + G.outer[G.outer.length - 1][0]) / 2;
  const fillF = d.fill ?? 0.84, lv = levelProbe(G.cav), liq = liquidIn(F, G.inner, d.c, d.o ?? 0.88);
  const y0 = G.inner[0][1], yFull = lv.y(fillF), moves = [];
  if (d.bubbles) bubblesIn(F, liq, G.inner, y0 + 0.003, yFull, 4, d.bubbles);
  let foam = null;
  if (d.foam) foam = foamIn(F, G.inner, liq, d.foam[0], d.foam[1]);
  if (d.ice) moves.push(iceIn(F, d.ice[0], d.ice[1], y0, radiusAt(G.inner, yFull), d.c, d.seed || 5));
  const wall = plastic ? mesh(smooth(lathe(CLEAR, 44)), clearMat(0xf6fafc, 0.13, 0.12), F) : mesh(shellOf(G.outer, G.inner), clearMat(0xf0f7fa, d.v === 'wine' || d.v === 'balloon' ? 0.1 : 0.14), F);
  wall.renderOrder = 2;
  if (plastic) { const rim = mesh(new THREE.TorusGeometry(0.044, 0.0014, 6, 48).rotateX(Math.PI / 2), clearMat(0xf6fafc, 0.3, 0.12), F, 0, 0.114, 0, false); rim.renderOrder = 2; }
  let tip = null;
  if (d.lid) {
    const lid = mesh(smooth(lathe([[0.0452, 0.111], [0.0462, 0.1125], [0.0462, 0.1165], [0.0425, 0.1185], [0.039, 0.127], [0.028, 0.1365], [0.015, 0.1405], [0.0085, 0.141]], 44)), clearMat(0xf6fafc, 0.14, 0.12), F, 0, 0, 0, false);
    lid.renderOrder = 3;
  }
  if (d.straw) tip = straw(F, V3(-0.004, y0 + 0.004, -0.016), V3(0, G.H + (d.lid ? 0.062 : 0.05), 0.004), d.straw === 'black' ? null : d.straw);
  if (d.deco) { const f = d.deco(F, G, { yFull, y0, liq }); if (f) moves.push(f); }
  place(S, 'glass', { yg: G.yg, r: G.rg });
  return sipRig(S, {
    H: G.H, R: G.R, cav: G.cav, fill: fillF, sips: d.sips || 3, cycle: d.cycle || (d.mode === 'shot' ? 1.9 : 2.2), cut: liq.cut, tip,
    mode: d.straw ? 'straw' : d.mode || 'sip', maxTilt: d.mode === 'shot' ? 1.75 : 1.6, rest: d.ice ? 0.05 : 0.012,
    onLevel: (y, k) => { for (const f of moves) f(y, k); if (foam) foam.offset = d.foam[1] * (1 - 0.72 * k); },
  });
}

/** Tazza opaca (ceramica, terracotta, rame) con il suo liquido: outer/inner come i bicchieri. */
function buildMug(d) {
  const S = shell(), F = S.food, { outer, inner } = d, H = topOf(inner), R = (outer[outer.length - 1][0] + inner[inner.length - 1][0]) / 2;
  const cav = { y0: inner[0][1], y1: H, r0: d.r0, r1: d.r1 };
  mesh(shellOf(outer, inner, 44), d.mat(), F);
  if (d.handle) mesh(tube(d.handle.map((p) => V3(...p)), (t) => 0.0026 + 0.0008 * Math.abs(t - 0.5), 26, 10), d.mat(), F);
  const liq = liquidIn(F, inner, d.c, 1), foam = d.foam ? foamIn(F, inner, liq, d.foam[0], d.foam[1], 0.55) : null;
  if (d.deco) d.deco(F, { H, R, liq });
  place(S, 'glass', { yg: d.yg, r: d.rg });
  return sipRig(S, { H, R, cav, fill: d.fill ?? 0.8, sips: d.sips || 2, cut: liq.cut, rest: 0.01, onLevel: (y, k) => { if (foam) foam.offset = d.foam[1] * (1 - 0.6 * k); } });
}

/** Bicchiere di carta da asporto con coperchio (tè, café crème): fascia di cartone e beccuccio. */
function buildToGo({ paper, sleeve = null, lid = 0xf6f6f4, sips = 3 }) {
  const S = shell(), F = S.food, prof = cupProfile(0.0275, 0.04, 0.098, 0.003);
  mesh(smooth(lathe(prof, 44)), paper(), F);
  if (sleeve) {
    const band = [];
    for (let i = 0; i <= 3; i++) { const y = 0.032 + i * 0.0125; band.push([radiusAt(prof, y) + 0.0009, y]); }
    mesh(smooth(lathe(band, 44)), sleeve(), F, 0, 0, 0, false);
  }
  const plastic = fm(lid, { rough: 0.32, cc: 0.35, ccr: 0.3 });
  mesh(smooth(lathe([[0.0404, 0.0955], [0.0422, 0.0962], [0.0426, 0.099], [0.0418, 0.1022], [0.0398, 0.1035], [0.0388, 0.1045], [0.0382, 0.1122], [0.037, 0.1138], [0.0352, 0.1134], [0.0342, 0.1112], [0.02, 0.1106], [0.0001, 0.1106]], 48)), plastic, F, 0, 0, 0, true);
  const hole = mesh(new THREE.CircleGeometry(1, 18).rotateX(-Math.PI / 2).scale(0.0055, 1, 0.0022), fm(0x1a0f08, { rough: 0.6 }), F, 0, 0.11395, 0.0362, false);
  hole.rotation.x = 0.05;
  place(S, 'glass', { yg: 0.05, r: radiusAt(prof, 0.05) + 0.001 });
  return sipRig(S, { H: 0.1138, R: 0.0372, cav: { y0: 0.002, y1: 0.111, r0: 0.027, r1: 0.039 }, fill: 0.8, sips, cut: null, maxTilt: 1.45 });
}

/** Bottiglietta di plastica (acqua naturale, zobo): liquido visibile e fascia dell'etichetta. */
function buildBottle({ c, o = 0.3, label = ['2a7ac8', 'f4f8fc'], sips = 3, pet = 0xdceefa }) {
  const S = shell(), F = S.food;
  const outer = [[0, 0.0035], [0.012, 0.004], [0.022, 0.0018], [0.0275, 0], [0.0312, 0.003], [0.0322, 0.01], [0.0322, 0.028], [0.0307, 0.0315], [0.0322, 0.035], [0.0322, 0.044], [0.0307, 0.0475], [0.0322, 0.051], [0.0322, 0.062], [0.0317, 0.064],
    [0.0317, 0.114], [0.0322, 0.116], [0.0322, 0.13], [0.0306, 0.144], [0.0252, 0.159], [0.0178, 0.173], [0.013, 0.1825], [0.0126, 0.186], [0.0158, 0.187], [0.0158, 0.1892], [0.0126, 0.1902], [0.0122, 0.2045], [0.0114, 0.2055]];
  const inner = outer.filter(([, y]) => y <= 0.186 || y > 0.19).map(([r, y], i) => [Math.max(0, r - 0.0007), i ? y : 0.0042]);
  const liq = liquidIn(F, inner, c, o);
  const pm = mesh(smooth(lathe(outer, 48)), clearMat(pet, 0.12, 0.08), F);
  pm.renderOrder = 2;
  mesh(lathe([[0.0321, 0.066], [0.0323, 0.0665], [0.0323, 0.1115], [0.0321, 0.112]], 48), fm(0xffffff, { map: labelMap(...label), rough: 0.35, cc: 0.4, ccr: 0.2, side: DS }), F, 0, 0, 0, false);
  mesh(new THREE.TorusGeometry(0.0138, 0.0012, 6, 28).rotateX(Math.PI / 2), fm(parseInt(label[0], 16), { rough: 0.4 }), F, 0, 0.1855, 0, false);
  place(S, 'glass', { yg: 0.082, r: 0.0325 });
  return sipRig(S, { H: 0.2055, R: 0.0114, cav: { y0: 0.004, y1: 0.18, r0: 0.0312, r1: 0.029 }, fill: 0.93, sips, cut: liq.cut, tip: V3(0, 0.2045, 0.004), maxTilt: 1.78, cycle: 2.3 });
}

/** Lattina: corpo stampato e lucido, coperchio di alluminio con la linguetta aperta. */
function buildCan({ label = ['b3122a', 'f6f2ea'], sips = 3 }) {
  const S = shell(), F = S.food, alu = fm(0xd4d8dc, { rough: 0.28, metal: 1 });
  mesh(smooth(lathe([[0, 0.006], [0.018, 0.0052], [0.0242, 0.001], [0.0258, 0.001], [0.0275, 0.004], [0.0322, 0.0125]], 48)), alu, F);
  mesh(lathe([[0.0322, 0.0125], [0.033, 0.0155], [0.033, 0.0985], [0.0326, 0.1005], [0.0288, 0.1095]], 48), fm(0xffffff, { map: labelMap(...label), rough: 0.24, metal: 0.55, cc: 0.7, ccr: 0.12 }), F);
  mesh(smooth(lathe([[0.0288, 0.1095], [0.0274, 0.1115], [0.0274, 0.1148], [0.0266, 0.1156], [0.0257, 0.1148], [0.0247, 0.1118], [0.02, 0.1122], [0.0001, 0.1122]], 48)), alu, F, 0, 0, 0, false);
  mesh(new THREE.CircleGeometry(1, 22).rotateX(-Math.PI / 2).scale(0.0082, 1, 0.0062), fm(0x120606, { rough: 0.5 }), F, 0, 0.11235, 0.0148, false);
  const tab = slab(roundRect(0.012, 0.02, 0.005), 0.0012, 0.0004, 6);
  const tm = mesh(tab, alu, F, 0, 0.1136, -0.0125, false);
  tm.rotation.x = -0.1;
  place(S, 'glass', { yg: 0.055, r: 0.0332 });
  return sipRig(S, { H: 0.1155, R: 0.0266, cav: { y0: 0.004, y1: 0.108, r0: 0.032, r1: 0.032 }, fill: 0.9, sips, cut: null, maxTilt: 1.65 });
}

/** Mate: zucca lucidata con la ghiera d'alpaca, erba e bombilla. */
function buildMate() {
  const S = shell(), F = S.food, silver = fm(0xd8d6cf, { rough: 0.24, metal: 1 });
  const gourd = lumpy(lathe([[0, 0.004], [0.014, 0.0045], [0.028, 0.012], [0.0365, 0.028], [0.0378, 0.044], [0.0342, 0.061], [0.0288, 0.0735], [0.0282, 0.0775]], 44), 0.0006, 90, 3);
  mesh(gourd, fm(0x5e3218, { detail: 'skin', height: 'hcrust', bump: 0.35, rough: 0.34, cc: 0.7, ccr: 0.15 }), F);
  mesh(smooth(lathe([[0.0285, 0.0705], [0.03, 0.0712], [0.0304, 0.0785], [0.0296, 0.0808], [0.0276, 0.0808], [0.0268, 0.079], [0.0266, 0.073]], 44)), silver, F, 0, 0, 0, false);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.5; mesh(ellipsoid(0.007, 0.009, 0.007, { ws: 12, hs: 8 }), silver, F, Math.cos(a) * 0.016, 0.0035, Math.sin(a) * 0.016); }
  mesh(domeGeo(0.0268, 0.0735, 0.0768, 4, 0.0012, 420), fm(0x66742c, { detail: 'crust', height: 'hcrust', bump: 1.6, rough: 0.75 }), F, 0, 0, 0, false);
  const pts = [V3(-0.004, 0.05, -0.016), V3(-0.003, 0.09, -0.01), V3(-0.001, 0.13, 0.0), V3(0, 0.158, 0.012), V3(0, 0.172, 0.026)];
  mesh(tube(pts, (t) => 0.0027 + (t > 0.9 ? 0.0009 : 0), 40, 12), silver, F);
  mesh(new THREE.TorusGeometry(0.0032, 0.0011, 6, 14).rotateX(Math.PI / 2 - 0.35), fm(0xd2a94a, { rough: 0.25, metal: 1 }), F, -0.0008, 0.128, -0.0006, false);
  place(S, 'glass', { yg: 0.034, r: 0.0372 });
  return sipRig(S, { H: 0.08, R: 0.028, cav: { y0: 0.01, y1: 0.076, r0: 0.03, r1: 0.028 }, fill: 0.7, sips: 3, cut: null, tip: V3(0, 0.172, 0.0265), mode: 'straw' });
}

/* Guarnizioni ricorrenti */
const floatWheel = (kind, r = 0.02, tilt = 0.35) => (F, G, { yFull, y0 }) => {
  const m = wheel(F, kind, r);
  m.rotation.set(tilt, 0.4, 0.2);
  m.position.set(0.004, yFull + 0.002, -0.004);
  return (y) => { m.position.y = Math.max(y0 + 0.006, y + 0.002); };
};
const mojitoDeco = (F, G, { yFull, y0 }) => {
  const limeM = fm(0xffffff, { map: colorMap('lime'), rough: 0.3, cc: 0.7 }), wedge = slab(halfMoon(0.0135, 16), 0.009, 0.0012, 16), bits = [];
  for (let i = 0; i < 3; i++) { const m = mesh(planarUV(wedge.clone(), 0.0135), limeM, F, Math.cos(i * 2.1) * 0.011, y0 + 0.018 + i * 0.026, Math.sin(i * 2.1) * 0.011, false); m.rotation.set(i * 1.3, i * 2, 0.6 - i); bits.push([m, m.position.y]); }
  const sprig = mint(F, -0.012, yFull + 0.012, -0.014, 1.25), low = mint(F, 0.006, y0 + 0.03, 0.004, 0.9);
  low.rotation.set(0.9, 0.4, 0.6);
  return (y) => { sprig.position.y = Math.max(y0 + 0.05, y + 0.012); for (const [m, h] of bits) m.position.y = Math.min(h, Math.max(y0 + 0.008, y - 0.006)); };
};
/** Scorza d'agrume a nastro ritorto: fuori colorata, dentro bianca. */
function peelGeo(R, w = 0.009, turns = 1.15) {
  const g = new THREE.PlaneGeometry(1, 1, 40, 4), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getX(i) + 0.5, a = t * turns * TAU, half = w * 0.5 * Math.min(1, t * 9 + 0.12, (1 - t) * 9 + 0.12), v = p.getY(i) * 2 * half, r = R * (1 - 0.18 * t);
    p.setXYZ(i, Math.cos(a) * r, (t - 0.5) * 0.026 + v, Math.sin(a) * r);
  }
  g.computeVertexNormals();
  return g;
}
const peelDeco = (kind) => (F, G) => {
  const g = group(F, Math.cos(3.9) * G.R * 0.92, G.H + 0.004, Math.sin(3.9) * G.R * 0.92), geo = peelGeo(0.0095);
  g.rotation.set(0.5, 0.6, 1.1);
  const rind = fm(RIND[kind], { detail: 'skin', rough: 0.4, cc: 0.4, side: THREE.BackSide }), pith = fm(0xf8f0d8, { rough: 0.8 });
  mesh(geo, rind, g, 0, 0, 0, false);
  mesh(geo, pith, g, 0, 0, 0, false);
};
const rimDeco = (kind, a = 3.9) => (F, G) => void rimWheel(F, kind, G.R, G.H, a);
const both = (...fns) => (F, G, c) => { const out = fns.map((f) => f(F, G, c)).filter(Boolean); return out.length ? (y, k) => out.forEach((f) => f(y, k)) : null; };
const saltRim = (F, G) => void sprinkle(F, { n: 160, r: 0.0008, box: true, mat: fm(0xffffff, { rough: 0.6 }), seed: 3, at: (r, P) => { const a = r() * TAU; P.set(Math.cos(a) * (G.R + 0.0004), G.H - r() * 0.004, Math.sin(a) * (G.R + 0.0004)); } });

/* Tazze */
const ESPRESSO = { outer: [[0, 0.002], [0.0135, 0.002], [0.014, 0], [0.0165, 0], [0.0172, 0.003], [0.0225, 0.01], [0.0275, 0.025], [0.0305, 0.048], [0.0308, 0.0515], [0.0301, 0.0525]], inner: [[0, 0.0065], [0.012, 0.0068], [0.0195, 0.0115], [0.0252, 0.026], [0.0284, 0.0485], [0.029, 0.0525]] };
const KULHAD = { outer: [[0, 0], [0.021, 0], [0.0225, 0.0015], [0.0235, 0.012], [0.0285, 0.04], [0.0318, 0.066], [0.0338, 0.074], [0.0334, 0.0765]], inner: [[0, 0.006], [0.019, 0.006], [0.0205, 0.012], [0.0255, 0.04], [0.0288, 0.066], [0.0308, 0.0735], [0.0312, 0.0765]] };
const COPPER = { outer: [[0, 0], [0.026, 0], [0.0285, 0.0018], [0.0318, 0.02], [0.0335, 0.045], [0.0335, 0.075], [0.0342, 0.0825], [0.0336, 0.0838]], inner: [[0, 0.0025], [0.025, 0.0025], [0.0272, 0.005], [0.0305, 0.021], [0.0322, 0.045], [0.0322, 0.075], [0.0328, 0.0825], [0.033, 0.0838]] };

/** Tacche bianche dei millilitri sul misurino dello sciroppo. */
const doseMarks = (F, G) => {
  for (let i = 0; i < 4; i++) {
    const y = 0.02 + i * 0.0085;
    const m = mesh(new THREE.TorusGeometry(radiusAt(G.outer, y) + 0.0002, 0.0004, 4, 14, i % 2 ? 0.9 : 0.55).rotateX(Math.PI / 2), fm(0xffffff, { rough: 0.6 }), F, 0, y, 0, false);
    m.rotation.y = -0.6;
  }
};

const DRINK_RECIPES = {
  dose_sciroppo: () => buildGlass({ v: 'shot', c: 0x7a1f3c, o: 0.92, fill: 0.5, sips: 1, cycle: 2.5, deco: doseMarks }),
  // Bar «Paradise»
  acqua_bar: () => buildGlass({ v: 'highball', c: 0xe6f2fa, o: 0.34, fill: 0.8, ice: [4, 0.026], bubbles: 90, deco: rimDeco('lemon') }),
  cola_bar: () => buildGlass({ v: 'highball', c: 0x35160a, o: 0.96, fill: 0.8, ice: [4, 0.026], bubbles: 60, foam: [0xb98a5a, 0.0035], deco: rimDeco('lemon') }),
  succo: () => buildGlass({ v: 'highball', c: 0xff9a1f, o: 1, fill: 0.84, foam: [0xffc05e, 0.003], deco: rimDeco('orange') }),
  virgin_mojito: () => buildGlass({ v: 'highball', c: 0xd4ecb0, o: 0.42, fill: 0.84, ice: [6, 0.021], bubbles: 60, deco: mojitoDeco, straw: 'black' }),
  mojito: () => buildGlass({ v: 'highball', c: 0xdcefc6, o: 0.38, fill: 0.84, ice: [6, 0.021], bubbles: 50, deco: both(mojitoDeco, rimDeco('lime', 4.6)) }),
  crodino: () => buildGlass({ v: 'tumbler', c: 0xff6a12, o: 0.86, fill: 0.74, ice: [3, 0.027], bubbles: 60, deco: rimDeco('orange') }),
  birra_bar: () => buildGlass({ v: 'beer', c: 0xf0a818, o: 0.86, fill: 0.8, bubbles: 110, foam: [0xfffaf0, 0.024] }),
  vino_bar: () => buildGlass({ v: 'wine', c: 0x52060f, o: 0.95, fill: 0.36 }),
  spritz: () => buildGlass({ v: 'balloon', c: 0xff5a10, o: 0.84, fill: 0.68, ice: [5, 0.027], bubbles: 80, deco: floatWheel('orange', 0.023, 1.15), straw: 'black' }),
  negroni: () => buildGlass({ v: 'tumbler', c: 0xb80f1a, o: 0.88, fill: 0.6, ice: [1, 0.043], deco: peelDeco('orange') }),
  whisky: () => buildGlass({ v: 'tumbler', c: 0xc46a10, o: 0.8, fill: 0.36, ice: [2, 0.031], sips: 3 }),
  vodka: () => buildGlass({ v: 'shot', c: 0xeef6fc, o: 0.3, fill: 0.84, sips: 1, mode: 'shot' }),
  tequila: () => buildGlass({ v: 'shot', c: 0xf0d886, o: 0.5, fill: 0.84, sips: 1, mode: 'shot', deco: both(saltRim, (F, G) => { const m = wheel(F, 'lime', 0.0135, 0.004); m.quaternion.setFromUnitVectors(V3(0, 1, 0), V3(0.77, 0, -0.64)); m.position.set(-G.R * 0.7, G.H + 0.004, -G.R * 0.78); }) }),
  // Strada
  limonata: () => buildGlass({ v: 'clear', c: 0xf4e88a, o: 0.66, fill: 0.86, ice: [5, 0.027], lid: true, straw: 'e2b21c', deco: (F, G, c) => { const a = floatWheel('lemon', 0.022, 1.2)(F, G, c), m = wheel(F, 'lemon', 0.022); m.rotation.set(1.45, 0.3, 0.5); m.position.set(-0.014, 0.045, 0.022); mint(F, 0.014, c.yFull - 0.004, -0.012, 1); return a; } }),
  matcha: () => buildGlass({ v: 'clear', c: 0x86b052, o: 1, fill: 0.84, ice: [4, 0.027], lid: true, straw: '3a6a2a', foam: [0xb4cf84, 0.004] }),
  horchata: () => buildGlass({ v: 'clear', c: 0xf0e4ca, o: 0.99, fill: 0.86, ice: [4, 0.027], lid: true, straw: 'b8743a', deco: (F, G, { yFull }) => { const m = sprinkle(F, { n: 46, r: 0.0007, squash: 0.4, mat: fm(0x8a4e22, { rough: 0.8 }), seed: 4, at: (r, P) => { const a = r() * TAU, d = Math.sqrt(r()) * 0.034; P.set(Math.cos(a) * d, 0, Math.sin(a) * d); } }); m.position.y = yFull + 0.0004; return (y) => { m.position.y = y + 0.0004; }; } }),
  caldo_cana: () => buildGlass({ v: 'clear', c: 0xc6cc6a, o: 0.86, fill: 0.84, ice: [4, 0.026], straw: '3a8a3a', deco: rimDeco('lime', 3.9) }),
  karkade: () => buildGlass({ v: 'highball', c: 0x8c0a2a, o: 0.92, fill: 0.82, ice: [4, 0.026], deco: (F, G) => void mint(F, -0.018, G.H - 0.012, -0.018, 1.1) }),
  rooibos: () => buildGlass({ v: 'clear', c: 0xb8420c, o: 0.86, fill: 0.85, ice: [5, 0.027], lid: true, straw: 'b3541e', deco: floatWheel('lemon', 0.022, 1.2) }),
  schorle: () => buildGlass({ v: 'highball', c: 0xecb83a, o: 0.7, fill: 0.86, bubbles: 110, foam: [0xf8ecc0, 0.0025], deco: rimDeco('lemon') }),
  kvas: () => buildGlass({ v: 'clear', c: 0x5e300e, o: 0.95, fill: 0.8, bubbles: 60, foam: [0xe8d2a6, 0.014] }),
  cay: () => buildGlass({ v: 'tulip', c: 0xa82008, o: 0.9, fill: 0.86, sips: 2 }),
  bicerin: () => buildGlass({ v: 'tumbler', c: 0x34160a, o: 1, fill: 0.62, foam: [0xfff4de, 0.016], sips: 2 }),
  tea: () => buildToGo({ paper: () => MAT.paper('plain'), lid: 0xf8f8f6 }),
  cafe_creme: () => buildToGo({ paper: () => MAT.paper('plain'), sleeve: () => MAT.kraft(), lid: 0x1b1a1c }),
  soda: () => buildCan({}),
  acqua: () => buildBottle({ c: 0xd6ecf8, o: 0.3 }),
  zobo: () => buildBottle({ c: 0x6a0826, o: 0.95, label: ['7a1e3a', 'f2c22a'], pet: 0xf4f8fa }),
  mate: () => buildMate(),
  caffe: () => buildMug({ ...ESPRESSO, r0: 0.018, r1: 0.0288, c: 0x3a1c0c, fill: 0.62, foam: [0xb87a3c, 0.0025], yg: 0.026, rg: 0.0285, mat: () => fm(0xfaf8f4, { rough: 0.14, cc: 0.9, ccr: 0.05 }), handle: [[-0.026, 0.041, -0.004], [-0.04, 0.042, -0.006], [-0.044, 0.03, -0.0065], [-0.036, 0.018, -0.0055], [-0.0245, 0.0165, -0.004]] }),
  chai: () => buildMug({ ...KULHAD, r0: 0.0195, r1: 0.0308, c: 0xc08a56, fill: 0.84, foam: [0xdcb284, 0.003], yg: 0.036, rg: 0.0285, mat: () => fm(0xb0623a, { detail: 'crust', height: 'hcrust', bump: 0.7, rough: 0.86 }) }),
  ayran: () => buildMug({ ...COPPER, r0: 0.0275, r1: 0.0322, c: 0xf6f4ec, fill: 0.84, foam: [0xfffefa, 0.01], sips: 3, yg: 0.04, rg: 0.0338, mat: () => fm(0xe6a274, { height: 'hfoil', bump: 0.8, rough: 0.34, metal: 0.9 }) }),
};

/* ---------------------------------------------------------------------------------------------------------------
   E. Cibi modellati dal contorno: solidi con la faccia di sopra e di sotto suddivise (gonfi, pizzicati, a strati).
   --------------------------------------------------------------------------------------------------------------- */
/** Contorno di una Shape: punti [x, z, nx, nz] con la normale verso l'interno; i lati lunghi si dividono ogni step. */
function outlineOf(shape, step = 0.005) {
  const pts = [], out = [];
  for (const p of shape.getPoints(8)) {
    const q = pts[pts.length - 1];
    if (!q || Math.hypot(p.x - q[0], p.y - q[1]) > 4e-5) pts.push([p.x, p.y]);
  }
  const e = pts[pts.length - 1];
  if (Math.hypot(pts[0][0] - e[0], pts[0][1] - e[1]) < 4e-5) pts.pop();
  let area = 0;
  pts.forEach((p, i) => { const n = pts[(i + 1) % pts.length]; area += p[0] * n[1] - n[0] * p[1]; });
  if (area > 0) pts.reverse(); // stesso verso di lathe(): facce verso l'esterno
  pts.forEach((p, i) => {
    const n = pts[(i + 1) % pts.length], k = Math.max(1, Math.round(Math.hypot(n[0] - p[0], n[1] - p[1]) / step));
    for (let j = 0; j < k; j++) out.push([p[0] + ((n[0] - p[0]) * j) / k, p[1] + ((n[1] - p[1]) * j) / k]);
  });
  const M = out.length;
  return out.map((p, i) => {
    const a = out[(i + M - 1) % M], b = out[(i + 1) % M], tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1, nx = tz / l, nz = -tx / l;
    // miter: negli spigoli il contorno rientrato deve andare più in dentro, o il ripieno buca la pasta
    const ex = b[0] - p[0], ez = b[1] - p[1], el = Math.hypot(ex, ez) || 1, c = (nx * ez - nz * ex) / el;
    return [p[0], p[1], nx, nz, 1 / Math.max(0.3, Math.abs(c))];
  });
}

/**
 * Solido dal contorno di una forma: base alla quota y, spessore t, spigoli smussati, facce con anelli interni che si
 * possono deformare con warp(x, quota, z, distanza dal bordo, fianco) → nuova quota. Gruppi [sopra, sotto, fianco] con
 * le UV delle facce da 0 a 1 su tutto il cibo. inset = contorno rientrato (ripieni), k = contorno scalato dal centro,
 * rough = bordo irregolare (solo in orizzontale: gli strati vicini non si attraversano).
 */
function moulded(shape, t, { y = 0, bevel = 0.003, inset = 0, k = 1, warp = null, step = 0.005, sideRep = 8, capRep = 1, rough = 0, roughF = 150, inner = [0.86, 0.68, 0.46, 0.22] } = {}) {
  const src = outlineOf(shape, step), M = src.length;
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, per = 0;
  for (const [x, z] of src) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, ol = src.map(([x, z, nx, nz, mt]) => [cx + (x - cx) * k + nx * inset * (inset > 0 ? mt : 1), cz + (z - cz) * k + nz * inset * (inset > 0 ? mt : 1), nx, nz]);
  const run = ol.map(([x, z], i) => { const p = ol[(i + M - 1) % M]; if (i) per += Math.hypot(x - p[0], z - p[1]); return per; });
  per += Math.hypot(ol[0][0] - ol[M - 1][0], ol[0][1] - ol[M - 1][1]);
  const b = Math.min(bevel, t * 0.48);
  // Righe dal centro del fondo al bordo e al centro della cima: [f, d, quota] (f = 1: distanza d dal contorno)
  const caps = [...inner].reverse(), bottom = [[0, 0, 0], ...caps.map((f) => [f, 0, 0]), [1, b, 0], [1, b * 0.3, b * 0.3]];
  const side = [[1, b * 0.3, b * 0.3], [1, 0, b], ...(t - 2 * b > 0.004 ? [[1, 0, t / 2]] : []), [1, 0, t - b], [1, b * 0.3, t - b * 0.3]];
  const top = [[1, b * 0.3, t - b * 0.3], [1, b, t], ...inner.map((f) => [f, 0, t]), [0, 0, t]];
  const pos = [], uv = [], idx = [], groups = [];
  const dist = (x, z) => { let d = 1e9; for (const o of ol) d = Math.min(d, (o[0] - x) ** 2 + (o[1] - z) ** 2); return Math.sqrt(d); };
  const part = (rows, isSide, mat) => {
    const base = pos.length / 3, start = idx.length;
    for (const [f, d, h] of rows) {
      for (let j = 0; j <= M; j++) {
        const o = ol[j % M];
        const w = f === 1 ? d + (rough ? noise3(o[0] * roughF, (y + h) * roughF, o[1] * roughF, 8) * rough : 0) : b;
        let x = o[0] + o[2] * w, z = o[1] + o[3] * w;
        if (f !== 1) { x = cx + (x - cx) * f; z = cz + (z - cz) * f; }
        const e = f === 1 ? d : warp ? dist(x, z) : 0;
        pos.push(x, y + (warp ? warp(x, h, z, e, isSide) : h), z);
        if (isSide) uv.push(((j === M ? per : run[j]) / per) * sideRep, (h / per) * sideRep * 1.5);
        else uv.push(((x - x0) / (x1 - x0)) * capRep, ((z - z0) / (z1 - z0)) * capRep);
      }
    }
    for (let r = 0; r < rows.length - 1; r++) {
      for (let j = 0; j < M; j++) {
        const a = base + r * (M + 1) + j, c = a + M + 1; // a = riga sotto, c = riga sopra; j segue il contorno
        idx.push(a, a + 1, c, c, a + 1, c + 1);
      }
    }
    groups.push([start, idx.length - start, mat]);
  };
  part(top, false, 0);
  part(bottom, false, 1);
  part(side, true, 2);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  for (const g of groups) geo.addGroup(...g);
  return smooth(geo);
}

/** Deformazioni pronte: gonfio al centro (k) e bordo pizzicato (edge = spessore al bordo, w = larghezza), crimp = pieghe. */
function pillowWarp({ dome = 0.4, edge = 1, w = 0.012, crimp = 0, crimpF = 700, R = 0.045, mid = 0 }) {
  return (x, h, z, e) => {
    const s = THREE.MathUtils.smoothstep(e, 0, w), d = Math.min(1, e / R), f = THREE.MathUtils.lerp(edge, 1, s) * (1 + dome * d * (2 - d));
    const c = crimp && e < w * 0.8 ? 1 + crimp * Math.sin((x + z * 0.7) * crimpF) * (1 - e / (w * 0.8)) : 1;
    return mid + (h - mid) * f * c;
  };
}

/** Quarto di pizza piegata: punta nella mano (z = 0), arco verso il morso. */
SHAPES.quarter = (o) => {
  const s = new THREE.Shape(), a = o.ang ?? 1.05, r = 0.007;
  s.moveTo(-r * 0.6, r * 0.5);
  for (let i = 0; i <= 20; i++) { const t = -a / 2 + (a * i) / 20; s.lineTo(Math.sin(t) * o.l, Math.cos(t) * o.l); }
  s.lineTo(r * 0.6, r * 0.5);
  s.quadraticCurveTo(0, -r * 0.2, -r * 0.6, r * 0.5);
  return s;
};

COLOR.mix_apple = mixDrawer(['#e6bc62', '#d9a344', '#f2d68a', '#5a2a16', '#cc9038', '#f6e4ba'], 150);
COLOR.mix_grano = mixDrawer(['#f0cf7e', '#f6dfa0', '#e8bf62', '#fbf0cc', '#e8902e', '#f3d68c'], 220);
COLOR.mix_spinach = mixDrawer(['#efe6c8', '#4f7a2a', '#3f6a22', '#f6f0da', '#6a9040'], 200);
COLOR.mix_frittatina = mixDrawer(['#f4e2b0', '#e8cc82', '#5f9a2e', '#f8edcc', '#dcb060', '#d08a80'], 200);
COLOR.mix_panz = mixDrawer(['#fbf4e4', '#c8341e', '#f8efd8', '#d84a2a', '#fdf8ec'], 130);
COLOR.mix_marg = mixDrawer(['#c8341e', '#d84a2a', '#fbf4e4', '#b82a18', '#d8401f', '#f6ead0'], 130);
COLOR.mix_tonno = mixDrawer(['#dcb890', '#c89c70', '#f4e8c6', '#f2c64a', '#e8d2ae', '#8aa846'], 220);
COLOR.mix_fungo = mixDrawer(['#f2c04a', '#f6d474', '#8a5a34', '#eeb23c', '#b98a58'], 160);
COLOR.portafoglio = (g, w, h, rnd) => {
  fill(g, w, h, '#ecc684');
  blobs(g, w, h, rnd, 26, 14, 40, '206,142,66', 0.55);
  blobs(g, w, h, rnd, 26, 5, 16, '92,48,16', 0.8);
  blobs(g, w, h, rnd, 20, 3, 9, '30,14,6', 0.9);
  dots(g, w, h, rnd, 260, 0.6, 1.8, '255,246,220', 0.6);
};
COLOR.croque = (g, w, h, rnd) => {
  fill(g, w, h, '#f2cc66');
  blobs(g, w, h, rnd, 26, 12, 34, '250,230,150', 0.6);
  blobs(g, w, h, rnd, 34, 7, 24, '168,92,26', 0.65);
  blobs(g, w, h, rnd, 18, 3, 10, '92,40,10', 0.75);
};
COLOR.seadas = (g, w, h, rnd) => {
  fill(g, w, h, '#dc9f45');
  blobs(g, w, h, rnd, 34, 10, 30, '172,96,30', 0.45);
  dots(g, w, h, rnd, 260, 0.8, 2.6, '120,62,18', 0.4);
  g.beginPath(); // miele: pozza al centro con le colature
  for (let i = 0; i <= 80; i++) { const a = (i / 80) * TAU, r = 0.3 + Math.sin(a * 3 + 1) * 0.035 + Math.max(0, Math.sin(a * 7 + 2)) ** 6 * 0.11; g.lineTo(w * (0.5 + Math.cos(a) * r), h * (0.5 + Math.sin(a) * r)); }
  g.fillStyle = 'rgba(206,112,8,0.62)';
  g.fill();
  g.strokeStyle = 'rgba(150,72,4,0.55)'; g.lineWidth = 2.5; g.stroke();
  blobs(g, w, h, rnd, 8, 10, 26, '255,206,90', 0.3);
};
COLOR.toast = (g, w, h, rnd) => {
  fill(g, w, h, '#d9a050');
  blobs(g, w, h, rnd, 30, 14, 40, '160,98,36', 0.5);
  blobs(g, w, h, rnd, 26, 8, 22, '244,214,150', 0.45);
  dots(g, w, h, rnd, 320, 0.6, 1.7, '120,70,24', 0.35);
};
COLOR.karjala = (g, w, h, rnd) => {
  fill(g, w, h, '#8a5a34');
  blobs(g, w, h, rnd, 40, 5, 16, '60,34,16', 0.5);
  dots(g, w, h, rnd, 400, 0.6, 1.8, '196,150,100', 0.4);
  g.save();
  g.beginPath();
  for (let i = 0; i <= 90; i++) { const a = (i / 90) * TAU, r = 0.33 + Math.sin(a * 26) * 0.013 + rnd() * 0.006; g.lineTo(w * (0.5 + Math.cos(a) * r * 1.04), h * (0.5 + Math.sin(a) * r * 1.18)); }
  g.clip();
  fill(g, w, h, '#f3e2b4');
  for (let i = 0; i < 900; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(255,250,232,0.7)' : 'rgba(212,176,110,0.5)'; g.beginPath(); g.ellipse(rnd() * w, rnd() * h, 3.4, 1.5, rnd() * 3.2, 0, TAU); g.fill(); }
  blobs(g, w, h, rnd, 14, 8, 24, '196,120,40', 0.5);
  blobs(g, w, h, rnd, 6, 14, 30, '255,226,110', 0.55);
  g.restore();
};
COLOR.strudelEnd = (g, w, h, rnd) => {
  COLOR.mix_apple(g, w, h, rnd);
  g.lineCap = 'round';
  for (let k = 0; k < 5; k++) {
    g.strokeStyle = k > 2 ? '#c98a3e' : 'rgba(240,214,160,0.95)';
    g.lineWidth = k > 2 ? 9 : 5;
    g.beginPath(); g.ellipse(w / 2, h / 2, w * (0.2 + k * 0.066), h * (0.18 + k * 0.07), 0.3, 0.5 * k, 0.5 * k + 5.4); g.stroke();
  }
};

/** Fragola (punta verso l'alto o coricata) con i semini e il ciuffo. */
function strawberry(parent, x, y, z, s = 1, rot = [0, 0, 0]) {
  const g = group(parent, x, y, z), prof = [[0.0001, 0], [0.0045, 0.0008], [0.0092, 0.005], [0.0098, 0.009], [0.0078, 0.0155], [0.004, 0.021], [0.0001, 0.0232]];
  const geo = smooth(lathe(prof, 20));
  mesh(geo, fm(0xd21e22, { detail: 'skin', rough: 0.28, cc: 0.7, ccr: 0.15 }), g);
  const rAt = (yy) => radiusAt(prof, yy);
  sprinkle(g, { n: 34, r: 0.00055, squash: 1.4, mat: fm(0xf2d060, { rough: 0.5 }), seed: 6, at: (r, P) => { const yy = 0.003 + r() * 0.017, a = r() * TAU; P.set(Math.cos(a) * rAt(yy), yy, Math.sin(a) * rAt(yy)); } });
  const leaves = [];
  for (let i = 0; i < 6; i++) leaves.push(leafletGeo(0.0085, 0.0042).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(1.75, (i / 6) * TAU, 0, 'YXZ'))));
  mesh(mergeGeos(leaves), MAT.leaf(0x3f8a2a), g, 0, 0.0006, 0, false);
  g.scale.setScalar(s);
  g.rotation.set(...rot);
  return g;
}
/** Tutte le mesh di un gruppo già montato entrano nel taglio del morso. */
function cutGroup(cut, g, inside = 'thin') { g.traverse((o) => { if (o.isMesh) cuttable(cut, o, inside); }); return g; }
/** Ciuffo di panna montata a spirale. */
function rosetteGeo(r, h, seed = 2) {
  const pts = [];
  for (let i = 0; i <= 60; i++) { const t = i / 60, a = t * 3.1 * TAU, rr = r * 0.62 * (1 - t) ** 0.8; pts.push(V3(Math.cos(a) * rr, r * 0.32 + (h - r * 0.5) * t, Math.sin(a) * rr)); }
  return lumpy(tube(pts, (t) => r * 0.42 * (1 - 0.72 * t) + 0.0003, 110, 9), r * 0.03, 2 / r, seed);
}

/**
 * Cibi a strati o farciti: p.coat = guscio esterno (pasta fritta, cioccolato, sfoglia) con lo spessore d; p.layers =
 * strati dal basso { t, mat(), inside, map (sezione con la trama), out (contorno allargato) }; warp comune a tutti;
 * deco(F, cut, H, p) aggiunge guarnizioni; paperBack = carta sotto.
 */
function buildStack(p) {
  const S = shell(), F = S.food, cut = new Cutter(F), shape = SHAPES[p.shape || 'rect'](p), len = p.l ?? p.w, wide = shapeWidth(p);
  const warp = p.pillow ? pillowWarp(p.pillow) : null, d = p.coat ? p.coat.d ?? 0.003 : 0;
  const make = (o) => {
    const geo = moulded(o.shape || shape, o.t, { y: o.y, bevel: o.bevel ?? 0.0016, inset: o.inset, k: o.k ?? 1, rough: o.rough, roughF: o.roughF, sideRep: p.sideRep ?? 8, capRep: o.capRep ?? 1, step: p.step ?? 0.005, warp: warp ? (x, h, z, e) => warp(x, h + o.y, z, e + (o.inset || 0) * (p.coat ? 0.4 : 1)) - o.y : null });
    if (o.z) geo.translate(0, 0, o.z);
    // Strati: gobbe solo sulla faccia di sopra (ultimo strato); il guscio è irregolare dappertutto
    return o.lump ? lumpy(geo, o.lump, o.lumpF ?? 90, o.seed ?? 3, o.topOnly ? (x, yy) => THREE.MathUtils.smoothstep(yy, o.y + o.t * 0.4, o.y + o.t * 0.95) : null) : geo;
  };
  let y = d;
  const sum = p.layers.reduce((a, L) => a + L.t, 0), H = sum + d * 2;
  if (p.coat) {
    const c = p.coat, geo = make({ t: H, y: 0, inset: 0, bevel: c.bevel ?? Math.min(0.009, H * 0.4), lump: c.lump, lumpF: c.lumpF, seed: c.seed, capRep: c.capRep });
    const m = cuttable(cut, mesh(geo, c.mat(), F), c.inside);
    if (p.dusted) cuttable(cut, coat(F, geo, m.position, { keep: (x, yy, z, nx, ny) => ny > 0.2 }), 'thin');
  }
  p.layers.forEach((L, i) => {
    // Tra uno strato e l'altro resta un filo d'aria: due facce sulla stessa quota sfarfallerebbero nella sezione
    const geo = make({ t: L.t - 0.0004, y: y + 0.0002, shape: L.shape ? SHAPES[L.shape](L) : null, z: L.z, inset: (L.shape ? 0 : d * (p.coat?.side ?? 1)) - (L.out || 0), bevel: L.bevel ?? Math.min(0.0025, L.t * 0.4), rough: L.lump, roughF: L.lumpF, lump: L.bumpy, topOnly: true, seed: 11 + i * 7, capRep: L.capRep });
    const m = cuttable(cut, mesh(geo, L.mat(), F, 0, 0, 0, !p.coat), L.inside, L.map ? 1 : 0);
    if (p.dusted && !p.coat && i === p.layers.length - 1) cuttable(cut, coat(F, geo, m.position, { keep: (x, yy, z, nx, ny) => ny > 0.4 }), 'thin');
    y += L.t;
  });
  if (p.deco) p.deco(F, cut, H, p);
  if (p.paperBack) paperTray(F, { w: wide * (p.paperW ?? 1.06), l: len * (p.paperL ?? 0.44), h: H * 1.2, taper: p.paperTaper ?? 0, mat: MAT.paper(p.paperBack, p.paperCol || 'c53030'), y: -0.0008, z: -0.006 });
  const bb = localBox(F);
  place(S, 'palm', { zg: len * (p.grip ?? 0.24), y0: bb.min.y });
  S.root.userData.eat = biteRig(S, cut, { len, W: wide, yc: H * 0.5, bites: p.bites ?? 4, cycle: p.cycle ?? 2.4, minZ: len * (p.keep ?? 0.16), R0: p.R0 ?? 0.027 });
  return S.root;
}

/**
 * Lastra a griglia (cialda, focaccia, barretta): top/bot(u, v) = quota relativa 0..1 delle due facce, contorno da
 * rettangolo (k = 0) a ellisse (k = 1). Materiali [sopra, sotto].
 */
function gridSlab(w, l, t, { nx = 40, nz = 52, k = 0.25, top, bot = () => 1, capRep = 1 }) {
  const pos = [], uv = [], idx = [], groups = [];
  for (const s of [1, -1]) {
    const base = pos.length / 3, start = idx.length;
    for (let j = 0; j <= nz; j++) {
      for (let i = 0; i <= nx; i++) {
        // punti più fitti verso il bordo, dove la faccia scende
        const u = Math.sin(((i / nx) * 2 - 1) * Math.PI * 0.5) * 0.35 + ((i / nx) * 2 - 1) * 0.65, v = Math.sin(((j / nz) * 2 - 1) * Math.PI * 0.5) * 0.35 + ((j / nz) * 2 - 1) * 0.65;
        const x = u * Math.sqrt(1 - (k * v * v) / 2), z = v * Math.sqrt(1 - (k * u * u) / 2), m = Math.max(Math.abs(u), Math.abs(v)), edge = Math.sqrt(Math.max(0, 1 - m ** 14));
        pos.push((x * w) / 2, t / 2 + s * (t / 2) * edge * (s > 0 ? top(u, v) : bot(u, v)), l / 2 + (z * l) / 2);
        uv.push(((u + 1) / 2) * capRep, ((v + 1) / 2) * capRep);
      }
    }
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const a = base + j * (nx + 1) + i, b = a + nx + 1;
        if (s > 0) idx.push(a, b, a + 1, a + 1, b, b + 1); else idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    groups.push([start, idx.length - start, s > 0 ? 0 : 1]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  for (const g of groups) geo.addGroup(...g);
  return smooth(geo);
}
function buildGrid(p) {
  const S = shell(), F = S.food, cut = new Cutter(F), geo = gridSlab(p.w, p.l, p.t, p);
  if (p.lump) lumpy(geo, p.lump, p.lumpF ?? 120, 5);
  const m = cuttable(cut, mesh(geo, p.mats(), F), p.inside, p.insideMap ?? 0);
  if (p.dusted) cuttable(cut, coat(F, geo, m.position, { keep: (x, y, z, nx, ny) => ny > 0.4 }), 'thin');
  if (p.deco) p.deco(F, cut, p.t, p);
  if (p.paperBack) paperTray(F, { w: p.w * 1.05, l: p.l * 0.44, h: p.t * 1.2, mat: MAT.paper(p.paperBack, p.paperCol || 'c53030'), y: -0.0008, z: -0.006 });
  const bb = localBox(F);
  place(S, 'palm', { zg: p.l * (p.grip ?? 0.24), y0: bb.min.y });
  S.root.userData.eat = biteRig(S, cut, { len: p.l, W: p.w, yc: p.t * 0.5, bites: p.bites ?? 4, cycle: p.cycle ?? 2.4, minZ: p.l * (p.keep ?? 0.18), R0: 0.027 });
  return S.root;
}

/** Incarto della barretta: manica di pellicola argentata aperta con lo strappo a zig-zag, chiusa dietro a fascia. */
function sleeveGeo(w, h, l, tail = 0.014, seed = 4) {
  const pos = [], uv = [], idx = [], N = 44, rows = 16;
  for (let r = 0; r <= rows; r++) {
    const t = r / rows;
    for (let j = 0; j <= N; j++) {
      const a = (j / N) * TAU, c = Math.cos(a), s = Math.sin(a), z0 = -tail + t * (l + tail), open = THREE.MathUtils.smoothstep(z0, -tail * 0.55, tail * 0.35);
      const e = 0.42, sx = Math.sign(c) * Math.abs(c) ** e, sy = Math.sign(s) * Math.abs(s) ** e; // rettangolo dagli angoli tondi
      const x = (w / 2) * sx * (1 + 0.05 * (1 - open)), y = (h / 2) * sy * Math.max(0.06, open), n = noise3(x * 120, y * 120, z0 * 120, seed);
      const z = z0 + (r === rows ? (Math.abs(((j * 3) / N) % 1 - 0.5) - 0.25) * 0.012 : 0);
      pos.push(x + sx * n * 0.0006 * open, y + sy * n * 0.0007 * open, z);
      uv.push((j / N) * 4, t * 2);
    }
  }
  for (let r = 0; r < rows; r++) for (let j = 0; j < N; j++) { const a = r * (N + 1) + j, b = a + N + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return smooth(geo);
}

/** Anelli di calamaro fritti nel bocadillo: alcuni sporgono dal pane. */
LAYERS.calamari = { t: 0.014, inside: 0xf6f0e2, add: (o) => {
  const rnd = prng(o.seed * 77), geos = [], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), n = 9;
  for (let i = 0; i < n; i++) {
    const g = lumpy(new THREE.TorusGeometry(0.0135 + rnd() * 0.004, 0.0052, 9, 22), 0.0011, 300, i + 3);
    E.set(Math.PI / 2 + (rnd() - 0.5) * 0.7, rnd() * TAU, 0);
    g.applyMatrix4(M.compose(V3((rnd() - 0.5) * o.rx * 1.15, o.y + (rnd() - 0.5) * 0.004, o.z0 + ((o.z1 - o.z0) * (i + 0.5)) / n), Q.setFromEuler(E), V3(1, 1, 1)));
    geos.push(g);
  }
  return mesh(mergeGeos(geos), MAT.fried(0xe4b04e), o.g);
} };

/* Materiali dei cibi modellati */
const white = (c = 0xf6eed8) => fm(c, { detail: 'cream', height: 'hcrust', bump: 0.5, rough: 0.85, sheen: 0.25 });
const sponge = (c = 0xf2d28c) => fm(c, { detail: 'crust', height: 'hcrust', bump: 1.1, rough: 0.9 });
const mixMat = (k, rough = 0.55, cc = 0.25) => fm(0xffffff, { map: colorMap('mix_' + k), rough, cc, ccr: 0.35 });
const mapMat = (k, o = {}) => fm(0xffffff, { map: colorMap(k), height: 'hcrust', bump: 0.6, rough: 0.6, ...o });
const flaky = (c = 0xdca048) => fm(c, { detail: 'pastry', height: 'hpastry', bump: 1.5, rough: 0.46, cc: 0.4, ccr: 0.32 });

/** Retro ad arco di una fetta (glassa della torta, crosta della pastiera): parete curva attorno alla punta in z = l. */
function wedgeBack(l, ang, H, d, y = 0, seg = 24) {
  const g = new THREE.LatheGeometry([[l - 0.0006, 0], [l + d * 0.7, 0], [l + d, d * 0.4], [l + d, H - d * 0.5], [l + d * 0.6, H], [l - 0.0006, H], [l - 0.0006, 0]].map(([r, h]) => new THREE.Vector2(r, h)), seg, Math.PI - ang / 2, ang);
  g.translate(0, y, l);
  return smooth(g);
}

/* ---------------------------------------------------------------------------------------------------------------
   F. Elenco dei cibi da mordere (id del piatto o dell'inventario → modello)
   --------------------------------------------------------------------------------------------------------------- */
/** Fetta di torta della festa: pan di Spagna, fragole e crema, panna attorno, fragola e codette in cima. */
function cakeSlice() {
  const l = 0.1, ang = 0.64;
  return buildStack({
    shape: 'wedge', l, ang, bites: 5, grip: 0.2, paperBack: 'plain', paperTaper: 0.42, paperL: 0.5,
    layers: [
      { t: 0.014, mat: () => sponge(), inside: 0xf6dc9c }, { t: 0.0045, mat: () => MAT.sauce(0xd8404a), inside: 0xd8404a, out: 0.0004, lump: 0.0006 },
      { t: 0.013, mat: () => sponge(), inside: 0xf6dc9c }, { t: 0.0065, mat: () => white(0xfff2d6), inside: 0xfff2d6, out: 0.0004, lump: 0.0006 },
      { t: 0.012, mat: () => sponge(), inside: 0xf6dc9c }, { t: 0.005, mat: () => MAT.cream(0xfffaf4), inside: 0xfffaf4, out: 0.0006 },
    ],
    deco(F, cut, H) {
      const cream = MAT.cream(0xfffaf4);
      cuttable(cut, mesh(wedgeBack(l, ang, H, 0.0045), cream, F), 0xfffaf4);
      const ros = rosetteGeo(0.0095, 0.012);
      for (const [x, z] of [[-0.02, 0.012], [0, 0.009], [0.02, 0.012]]) cuttable(cut, mesh(ros, cream, F, x, H - 0.0006, z), 0xfffaf4);
      cutGroup(cut, strawberry(F, 0, H + 0.0055, 0.036, 1.05, [Math.PI + 0.25, 0.4, 0.2]), 0xf2888a);
      const cols = [0xe23b4e, 0x2f8fd8, 0xf2c22a, 0x3fae5a];
      cols.forEach((c, i) => cuttable(cut, sprinkle(F, { n: 9, r: 0.0009, squash: 2.6, mat: fm(c, { rough: 0.35, cc: 0.5 }), seed: 20 + i, at: (r, P) => { const z = 0.02 + r() * 0.068, hw = (l - z) * Math.tan(ang / 2) * 0.85; P.set((r() - 0.5) * 2 * hw, H + 0.0004, z); } }), 'thin'));
    },
  });
}
/** Pastiera: frolla, ripieno di grano e ricotta, strisce incrociate e zucchero a velo. */
function pastieraSlice() {
  const l = 0.1, ang = 0.66, crust = () => fm(0xc98a3a, { detail: 'crust', height: 'hcrust', bump: 0.9, rough: 0.6, cc: 0.25, ccr: 0.4 });
  return buildStack({
    shape: 'wedge', l, ang, bites: 4, paperBack: 'plain', paperTaper: 0.42, paperL: 0.5,
    layers: [{ t: 0.0055, mat: crust, inside: 0xe2b468 }, { t: 0.025, mat: () => mixMat('grano', 0.45, 0.35), inside: 0xffffff, map: true }, { t: 0.0014, mat: () => fm(0xdb9a3e, { detail: 'crust', rough: 0.38, cc: 0.5, ccr: 0.25 }), inside: 0xe8b050 }],
    deco(F, cut, H) {
      const c = crust();
      cuttable(cut, mesh(lumpy(wedgeBack(l, ang, H + 0.002, 0.0055), 0.0008, 120, 4), c, F), 0xe2b468);
      const hw = (z) => (l - z) * Math.tan(ang / 2), strips = [];
      const strip = (x0, z0, x1, z1) => { const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz), g = slab(roundRect(0.0088, L, 0.002), 0.0036, 0.0014, 6).translate(0, 0, 0).rotateY(Math.atan2(dx, dz)); g.translate(x0, H + 0.0008, z0); strips.push(g); };
      strip(-hw(0.012) * 0.95, 0.012, hw(0.046) * 0.92, 0.046);
      strip(-hw(0.044) * 0.95, 0.044, hw(0.075) * 0.9, 0.075);
      strip(hw(0.014) * 0.95, 0.014, -hw(0.06) * 0.9, 0.06);
      const m = cuttable(cut, mesh(lumpy(mergeGeos(strips), 0.0004, 200, 8), c, F), 0xe2b468);
      cuttable(cut, coat(F, m.geometry, m.position, { keep: (x, y, z, nx, ny) => ny > 0.5 }), 'thin');
      cuttable(cut, sprinkle(F, { n: 60, r: 0.0007, squash: 0.5, mat: MAT.sugar(), seed: 5, at: (r, P) => { const z = 0.008 + r() * 0.08; P.set((r() - 0.5) * 1.8 * hw(z), H + 0.0004, z); } }), 'thin');
    },
  });
}
/** Lamington: cubo di pan di Spagna con marmellata, bagnato nel cioccolato e rotolato nel cocco. */
function lamington() {
  const w = 0.052, l = 0.064;
  return buildStack({
    shape: 'rect', w, l, r: 0.004, bites: 3, keep: 0.22, grip: 0.3, coat: { d: 0.0016, mat: () => fm(0x4a2616, { detail: 'crust', height: 'hcrust', bump: 0.8, rough: 0.5, cc: 0.3, ccr: 0.4 }), inside: 0x4a2616, bevel: 0.004, lump: 0.0005 },
    layers: [{ t: 0.0175, mat: () => sponge(), inside: 0xf6e0a6 }, { t: 0.0035, mat: () => MAT.sauce(0xb8283a), inside: 0xc23246 }, { t: 0.0165, mat: () => sponge(), inside: 0xf6e0a6 }],
    deco(F, cut, H) {
      cuttable(cut, sprinkle(F, { n: 340, r: 0.0011, box: true, mat: fm(0xfbf8f0, { rough: 0.7, sheen: 0.3 }), seed: 7, at: (r, P) => {
        const s = r(), u = r(), v = r();
        if (s < 0.36) P.set((u - 0.5) * w * 0.96, H + 0.0003, v * l);
        else if (s < 0.54) P.set((u - 0.5) * w * 0.96, 0.002 + v * (H - 0.004), l + 0.0003);
        else if (s < 0.7) P.set((u - 0.5) * w * 0.96, 0.002 + v * (H - 0.004), -0.0003);
        else P.set((s < 0.85 ? 1 : -1) * (w / 2 + 0.0003), 0.002 + u * (H - 0.004), v * l);
      } }), 'thin');
    },
  });
}
/** Pizza a portafoglio: margherita piegata in quattro, cornicione doppio verso il morso, la punta nella carta. */
function foldedPizza() {
  const l = 0.122, ang = 1.08, dough = () => mapMat('portafoglio', { rough: 0.7, bump: 0.8 });
  const o = { shape: 'quarter', l, ang };
  return buildStack({
    ...o, bites: 5, grip: 0.3, keep: 0.26, cycle: 2.4, sideRep: 6, pillow: { dome: 0.16, edge: 0.94, w: 0.01, R: 0.05 },
    layers: [
      { t: 0.0058, mat: dough, inside: 0xf6e6c0, lump: 0.0007 }, { t: 0.0036, mat: () => mixMat('marg', 0.32, 0.6), inside: 0xffffff, map: true, out: -0.001, lump: 0.0006 }, { t: 0.0042, mat: dough, inside: 0xf6e6c0, out: -0.0006, lump: 0.0006 },
      { t: 0.0042, mat: dough, inside: 0xf6e6c0, out: -0.0012, lump: 0.0006 }, { t: 0.0036, mat: () => mixMat('marg', 0.32, 0.6), inside: 0xffffff, map: true, out: -0.0016, lump: 0.0006 }, { t: 0.0058, mat: dough, inside: 0xf6e6c0, out: -0.0008, lump: 0.0008 },
    ],
    deco(F, cut, H) {
      const arc = (y, r, k) => { const pts = []; for (let i = 0; i <= 14; i++) { const a = -ang / 2 + (ang * i) / 14; pts.push(V3(Math.sin(a) * l * k, y + Math.sin(i * 1.9) * 0.0007, Math.cos(a) * l * k)); } return lumpy(tube(pts, (t) => r * (0.8 + 0.2 * Math.sin(t * 17)) * Math.min(1, t * 9 + 0.35, (1 - t) * 9 + 0.35), 60, 12), 0.0011, 110, 6); };
      for (const [y, r, k] of [[0.0058, 0.0086, 0.985], [H * 0.8, 0.0084, 0.968]]) cuttable(cut, mesh(uvScale(arc(y, r, k), 2, 2), dough(), F), 0xf8ecce);
      cuttable(cut, lumps(F, { n: 5, r: 0.0052, rx: 0.044, rz: 0.004, y: H * 0.42, mat: MAT.sauce(0xc42c18), squash: 0.45, seed: 12, z: l * 0.955, shadow: false }), 0xc42c18);
      cuttable(cut, lumps(F, { n: 4, r: 0.006, rx: 0.036, rz: 0.004, y: H * 0.45, mat: MAT.cream(0xfbf4e2), squash: 0.5, seed: 14, z: l * 0.95, shadow: false }), 0xfbf4e2);
      cuttable(cut, mesh(leafletGeo(0.02, 0.012).rotateX(1.35).translate(0.018, H * 0.5, l * 0.93), MAT.leaf(0x3f7a26), F, 0, 0, 0, false), 'thin');
    },
    paperBack: 'plain', paperL: 0.5, paperW: 0.5, paperTaper: -1.1,
  });
}
/** Cialda di Liegi: alveoli veri sulle due facce, zucchero perlato caramellato. */
function buildWaffle(p) {
  const cell = (u, n, w) => { const f = (((u + 1) / 2) * n) % 1, d = Math.min(f, 1 - f); return THREE.MathUtils.smoothstep(d, w * 0.5, w * 0.5 + 0.14); };
  const face = (deep) => (u, v) => { const m = Math.max(Math.abs(u), Math.abs(v)); return 1 - deep * cell(u, p.cx, 0.34) * cell(v, p.cz, 0.34) * (1 - THREE.MathUtils.smoothstep(m, 0.86, 0.95)); };
  return buildGrid({
    ...p, nx: p.nx || 54, nz: p.nz || 70, top: face(p.deep), bot: face(p.deep), inside: p.inside ?? 0xf6dc98,
    mats: () => { const m = () => fm(p.col, { detail: 'crust', height: 'hcrust', bump: 0.6, rough: 0.42, cc: 0.4, ccr: 0.3, sheen: 0.15 }); return [m(), m()]; },
  });
}
/** Focaccia: fossette con l'olio, sale grosso e rosmarino. */
function focacciaSlab() {
  const dips = [], rnd = prng(8123);
  for (let j = 0; j < 5; j++) for (let i = 0; i < 4; i++) dips.push([-0.72 + i * 0.48 + (rnd() - 0.5) * 0.16 + (j % 2) * 0.1, -0.76 + j * 0.38 + (rnd() - 0.5) * 0.12, 0.09 + rnd() * 0.04]);
  const top = (u, v) => { let h = 1; for (const [a, b, r] of dips) h -= 0.62 * Math.exp(-((u - a) ** 2 + ((v - b) * 1.25) ** 2) / (r * r)); return h; };
  return buildGrid({
    w: 0.092, l: 0.118, t: 0.024, k: 0.08, nx: 46, nz: 58, top, inside: 0xf6ead0, bites: 5, paperBack: 'plain', lump: 0.0006,
    mats: () => [fm(0xffffff, { map: colorMap('bianca'), height: 'hcrust', bump: 0.7, rough: 0.42, cc: 0.4, ccr: 0.28 }), MAT.bread(0xb97a34, 0.2)],
    deco(F, cut) {
      const hAt = (x, z) => 0.012 + 0.012 * top(x / 0.046, (z - 0.059) / 0.059);
      cuttable(cut, sprinkle(F, { n: 40, r: 0.0011, box: true, mat: fm(0xfdfdfb, { rough: 0.25, cc: 0.5 }), seed: 5, at: (r, P) => { const x = (r() - 0.5) * 0.08, z = 0.008 + r() * 0.1; P.set(x, hAt(x, z) + 0.0005, z); } }), 'thin');
      const twig = [];
      for (let i = 0; i < 16; i++) { const x = (rnd() - 0.5) * 0.07, z = 0.012 + rnd() * 0.094; twig.push(new THREE.CapsuleGeometry(0.0006, 0.007, 3, 6).rotateX(Math.PI / 2).rotateY(rnd() * 6).translate(x, hAt(x, z) + 0.0009, z)); }
      cuttable(cut, mesh(mergeGeos(twig), MAT.leaf(0x3f5a2c), F, 0, 0, 0, false), 'thin');
    },
  });
}
/** Barretta ai cereali nell'incarto aperto a metà. */
function cerealBar() {
  const w = 0.036, l = 0.115, t = 0.017;
  return buildGrid({
    w, l, t, k: 0.12, nx: 26, nz: 70, bites: 4, keep: 0.42, grip: 0.3, inside: 0xc9a263, lump: 0.0011, lumpF: 260,
    top: (u, v) => 0.86 + 0.14 * noise3(u * 7, 1, v * 20, 6), bot: () => 1,
    mats: () => [mixMat('granola', 0.45, 0.45), MAT.glaze(0x4a2614)],
    deco(F, cut) {
      cuttable(cut, mesh(gridSlab(w * 0.95, l * 0.98, t * 0.9, { nx: 12, nz: 20, k: 0.12, top: () => 0.9 }).translate(0, t * 0.05, l * 0.01), [mixMat('granola'), mixMat('granola')], F, 0, 0, 0, false), 0xffffff, 1);
      const nut = (c, seed, r) => cuttable(cut, sprinkle(F, { n: 9, r, mat: fm(c, { detail: 'crust', rough: 0.45, cc: 0.4 }), seed, squash: 0.7, at: (rnd, P) => { P.set((rnd() - 0.5) * w * 0.8, t * 0.96, 0.05 + rnd() * 0.06); } }), c);
      nut(0xd8a864, 3, 0.0034); nut(0x4a2412, 4, 0.0026); nut(0xb0263a, 5, 0.0026);
      mesh(sleeveGeo(w + 0.004, t + 0.004, 0.052), MAT.foil(), F, 0, t / 2, 0);
      const lab = mesh(sleeveGeo(w + 0.0046, t + 0.0046, 0.03, -0.006, 9), fm(0xffffff, { map: labelMap('e2582a', 'fbe8c0'), rough: 0.35, cc: 0.4, ccr: 0.2, side: DS }), F, 0, t / 2, 0, false);
      lab.castShadow = false;
    },
  });
}
/** Karjalanpiirakka: barchetta di segale pizzicata con il riso cremoso. */
function ryePastry() {
  const top = (u, v) => { const r = Math.min(1, Math.hypot(u, v)), a = Math.atan2(v, u), rim = Math.exp(-(((r - 0.76) / 0.12) ** 2)); return 0.5 + 0.12 * (1 - r) + rim * (0.36 + 0.1 * Math.sin(a * 26)); };
  return buildGrid({
    w: 0.074, l: 0.122, t: 0.02, k: 1, nx: 52, nz: 60, top, inside: 0xf2e2b8, bites: 4, lump: 0.0005,
    mats: () => [mapMat('karjala', { rough: 0.5, cc: 0.3, bump: 0.5 }), fm(0x7a4e2c, { detail: 'crust', height: 'hcrust', rough: 0.7 })],
    deco: (F, cut) => void cuttable(cut, lumps(F, { n: 9, r: 0.0042, rx: 0.014, rz: 0.03, y: 0.0165, mat: fm(0xf6d65a, { detail: 'cream', rough: 0.35, cc: 0.5 }), squash: 0.5, seed: 8, z: 0.061, shadow: false }), 0xf6d65a),
  });
}
/** Mezzelune e fagottini chiusi: pasta fuori, ripieno dentro, bordo pizzicato. */
const pocket = (o) => buildStack({
  bites: 4, keep: 0.2, ...o,
  pillow: { dome: 0.5, edge: 0.34, w: 0.013, crimp: 0.12, R: 0.035, ...o.pillow },
  coat: { d: 0.0032, inside: 0xf3dfae, bevel: 0.0045, lump: 0.0009, side: 3.4, ...o.coat },
});

/**
 * Compressa o capsula tra i polpastrelli: un solo boccone che si manda giù senza masticare (mode 'pill').
 * caps = [colore, colore] delle due metà di una capsula; altrimenti compressa di colore col, raggio r e spessore h.
 */
function buildPill({ caps = null, col = 0xf6f5f0, r = 0.0062, h = 0.0044 }) {
  const S = shell(), cut = new Cutter(S.food), gloss = (c) => fm(c, { rough: 0.3, cc: 0.65, ccr: 0.16 });
  let len = r * 2;
  if (caps) {
    // Due metà di gelatina infilate l'una nell'altra: il cappuccio è appena più largo
    const q = 0.0036, Q = q * 1.06;
    len = 0.019;
    const dome = (k, z, s) => [0, 1, 2, 3, 4, 5, 6].map((i) => { const a = (i / 6) * Math.PI / 2; return [k * Math.sin(a), z - s * k * Math.cos(a)]; });
    mesh(latheZ([...dome(q, q, 1), [q, len * 0.6]], 26), gloss(caps[0]), S.food);
    mesh(latheZ([[q, len * 0.47], [Q, len * 0.472], ...dome(Q, len - Q, -1).reverse()], 26), gloss(caps[1]), S.food);
  } else {
    const tab = lathe([[0, -h / 2], [r * 0.8, -h / 2], [r * 0.95, -h * 0.4], [r, -h * 0.24], [r, h * 0.24], [r * 0.95, h * 0.4], [r * 0.8, h / 2], [0, h / 2]], 36);
    mesh(tab, fm(col, { rough: 0.62, cc: 0.12, ccr: 0.5 }), S.food, 0, 0, r);
    mesh(new THREE.BoxGeometry(r * 1.56, 0.0002, 0.0005), fm(0x8f8a80, { rough: 0.9 }), S.food, 0, h / 2, r, false); // linea di rottura
  }
  place(S, 'pinch', { zg: len * 0.3, r: caps ? 0.0036 : h / 2 });
  S.root.userData.eat = biteRig(S, cut, { len, W: caps ? 0.0072 : r * 2, yc: 0, bites: 1, cycle: 2.7, minZ: 0, R0: 0.004, mode: 'pill' });
  return S.root;
}

const BITE_RECIPES = {
  // Medicinali che si mandano giù (dose_<id dell'oggetto>, vedi MealService.medicine)
  dose_paracetamolo: () => buildPill({}),
  dose_ibuprofene: () => buildPill({ caps: [0xf0a13c, 0xd8452a] }),
  dose_vitamine: () => buildPill({ col: 0xf2932a, r: 0.0072, h: 0.0052 }),
  // Inventario
  panino: () => buildRoll({ len: 0.145, W: 0.085, hTop: 0.032, hBot: 0.02, bread: 0xd0984e, fill: ['ham', 'cheese', 'lettuce'], bites: 5 }),
  pizza_trancio: () => buildFlat({ shape: 'wedge', l: 0.155, ang: 0.62, t: 0.0095, topMap: 'margherita', topRough: 0.38, topCc: 0.55, topBump: 0.8, col: 0xd9a456, sideCol: 0xd9a050, botCol: 0xb9782e, inside: 0xf2e0b8, rim: true, rimCol: 0xcb9040, paperBack: 'check', bites: 5,
    topping: { col: 0x3f7a26, leaf: true, n: 3, r: 0.0065, squash: 0.2 } }),
  mela: () => buildApple({}),
  barretta: cerealBar,
  sfogliatella: () => buildShell({}),
  baba: () => buildBall({ prof: [[0.001, 0], [0.7, 0], [0.8, 0.02], [0.82, 0.1], [0.83, 0.3], [0.85, 0.48], [0.95, 0.56], [1.0, 0.64], [0.97, 0.76], [0.85, 0.87], [0.62, 0.95], [0.32, 0.99], [0.001, 1]], R: 0.028, len: 0.075, mat: () => fm(0xb8742a, { detail: 'crust', height: 'hcrust', bump: 0.8, rough: 0.25, cc: 0.8, ccr: 0.15 }), inside: 0xe8b860, grip: 'fist', at: 0.25, bites: 3, keep: 0.3 }),
  cannolo: () => buildCannolo({ len: 0.13 }),
  cornetto: () => buildCrescent({ cream: true, creamCol: 0xf2d27a, creamIn: 0xf6dc8e, sugar: true }),
  zeppola: () => buildZeppola({}),
  bigne: () => buildBall({ len: 0.052, R: 0.027, squash: 0.88, flat: 0.4, lump: 0.0016, mat: () => fm(0xcd8f42, { detail: 'crust', height: 'hcrust', bump: 0.9, rough: 0.55, sheen: 0.2 }), inside: 0xeec888, core: { k: 0.76, col: 0x6a3a1e }, glaze: { col: 0x3e2010 }, grip: 'palm', at: 0.36, bites: 2, keep: 0.3 }),
  pastiera: pastieraSlice,
  torta_festa: cakeSlice,
  // Strada: pani e panini
  panuozzo: () => buildRoll({ len: 0.2, W: 0.085, hTop: 0.022, hBot: 0.016, bread: 0xd6a55e, fill: ['sausage', 'greens', 'mozz'], bites: 6, seed: 6 }),
  balik: () => buildRoll({ len: 0.19, W: 0.08, bread: 0xd29a50, fill: ['lettuce', 'fish', 'onion', 'tomato'], bites: 5, seed: 7 }),
  lampredotto: () => buildRoll({ len: 0.12, W: 0.105, bread: 0xcf9850, fill: ['tripe', 'salsaVerde'], wet: true, bites: 4, seed: 8 }),
  panelle: () => buildRoll({ len: 0.115, W: 0.11, seeded: true, fill: ['panelle'], bites: 4, seed: 9 }),
  porchetta: () => buildRoll({ len: 0.14, W: 0.09, bread: 0xcc9046, fill: ['pork', 'crackling'], bites: 5, seed: 10 }),
  panino_speck: () => buildRoll({ len: 0.13, W: 0.088, bread: 0x7a5230, crumb: 0xb08a5c, fill: ['speck', 'cheese', 'pickle'], bites: 5, seed: 11 }),
  bocadillo: () => buildRoll({ len: 0.2, W: 0.065, hTop: 0.025, hBot: 0.018, bread: 0xd29a4a, fill: ['calamari'], bites: 6, seed: 12 }),
  bifana: () => buildRoll({ len: 0.115, W: 0.1, bread: 0xd6a254, fill: ['pork'], bites: 4, seed: 13 }),
  vetkoek: () => buildRoll({ len: 0.105, W: 0.1, bread: 0xb8742e, crumb: 0xf4e2b8, fill: ['mince'], sheen: 0.1, bites: 4, seed: 14 }),
  maritozzo: () => buildRoll({ len: 0.11, W: 0.075, hTop: 0.035, hBot: 0.022, bread: 0xb8692a, crumb: 0xf8e6ae, fill: ['cream'], dusted: true, bites: 4, seed: 15 }),
  vadapav: () => buildRoll({ len: 0.085, W: 0.085, hTop: 0.026, hBot: 0.016, bread: 0xd9a050, fill: ['chutney', 'vada'], bites: 4, seed: 16 }),
  bunnychow: () => buildRoll({ len: 0.11, W: 0.1, hTop: 0.02, hBot: 0.05, bread: 0xb8742e, crumb: 0xf6ead0, fill: ['curry'], bites: 5, seed: 17 }),
  burger: () => buildBurger({}),
  hotdog: () => buildHotdog({ sauces: ['mustard', 'onions'] }),
  bratwurst: () => buildHotdog({ sLen: 0.2, bLen: 0.13, sR: 0.0125, sCol: 0xb8713a, sIn: 0xe2b896, grill: true, sauces: ['mustard'], bread: 0xd29a50 }),
  polse: () => buildHotdog({ sLen: 0.2, sR: 0.0105, sCol: 0xb03a24, sauces: ['remoulade', 'mustard', 'onions'] }),
  choripan: () => buildHotdog({ sLen: 0.165, bLen: 0.165, sR: 0.013, butterfly: true, grill: true, sCol: 0x9a3e22, sIn: 0xb8584a, sauces: ['chimichurri'], open: 0.36, bW: 0.027, bread: 0xd6a35a }),
  boerewors: () => buildHotdog({ sLen: 0.195, sR: 0.0125, sCol: 0x6f3a20, sIn: 0x9a6040, grill: true, sauces: ['relish'], bread: 0xd8a458 }),
  snag: () => buildHotdog({ sLen: 0.17, bLen: 0.115, sR: 0.0125, slice: true, sCol: 0x9a4a28, sauces: ['onions', 'ketchup'], crumb: 0xf8f0dc }),
  burrito: () => buildWrap({ len: 0.185, r: 0.034, mix: 'burrito', foil: true, wrapTo: 0.56, seed: 12 }),
  durum: () => buildWrap({ len: 0.2, r: 0.028, mix: 'kebab', paper: 'stripe', paperCol: 'c53030', sauce: 0xf4efe0, seed: 13 }),
  shawarma: () => buildWrap({ len: 0.19, r: 0.027, mix: 'kebab', paper: 'plain', meatCol: 0xb87a3e, sauce: 0xefe2c2, seed: 14 }),
  falafel: () => buildWrap({ len: 0.165, r: 0.03, rTop: 0.038, pita: true, mix: 'falafel', balls: true, wrapCol: 0xe2c088, paper: 'plain', sauce: 0xf2ead2, seed: 15 }),
  gyros: () => buildWrap({ len: 0.17, r: 0.026, rTop: 0.042, pita: true, mix: 'gyros', fries: true, wrapCol: 0xe6c68e, paper: 'check', paperCol: '1d4f9c', sauce: 0xfbf8f0, seed: 16 }),
  doner: () => buildPocket({ sauce: 0xf6f2e6 }),
  cevapi: () => buildPocket({ cevapi: true, bread: 0xd9ac68, len: 0.16 }),
  taco: () => buildTaco({}),
  // Strada: focacce, piadine, sfoglie e fagottini
  portafoglio: foldedPizza,
  focaccia: focacciaSlab,
  piadina: () => buildStack({
    shape: 'half', l: 0.092, bites: 5, keep: 0.2, pillow: { dome: 0.55, edge: 0.8, w: 0.02, R: 0.05 }, sideRep: 12, paperBack: 'plain', paperW: 0.62, paperL: 0.4,
    layers: [{ t: 0.0034, mat: () => MAT.tortilla(0xe9cd98), inside: 0xf6e8c8, lump: 0.0008 }, { t: 0.004, mat: () => MAT.meat(0xd98a80), inside: 0xe2968c, out: 0.0012, lump: 0.0014, lumpF: 130 }, { t: 0.0045, mat: () => MAT.cream(0xfbf7ec), inside: 0xfbf7ec, out: -0.002, lump: 0.001 }, { t: 0.0026, mat: () => MAT.leaf(0x4f8a2a), inside: 0x5f9a34, out: 0.0024, lump: 0.0026, lumpF: 260 }, { t: 0.0034, mat: () => MAT.tortilla(0xe9cd98), inside: 0xf6e8c8, lump: 0.0009 }],
  }),
  croque: () => buildStack({
    shape: 'rect', w: 0.088, l: 0.1, r: 0.012, bites: 5, paperBack: 'plain',
    layers: [{ t: 0.0125, mat: () => mapMat('toast'), inside: 0xf8ecca, bevel: 0.0035 }, { t: 0.0034, mat: () => MAT.meat(0xe39d98), inside: 0xe7a8a2, out: 0.0012, lump: 0.0012 }, { t: 0.0032, mat: () => MAT.cheese(0xf2cc58), inside: 0xf6dc84, out: 0.0008, lump: 0.0008 }, { t: 0.0125, mat: () => mapMat('toast'), inside: 0xf8ecca, bevel: 0.0035 }, { t: 0.0045, mat: () => mapMat('croque', { rough: 0.34, cc: 0.55, ccr: 0.25, bump: 0.9 }), inside: 0xf8e2a0, out: 0.0012, lump: 0.0016, bumpy: 0.0012 }],
  }),
  tramezzino: () => buildStack({
    shape: 'tri', w: 0.112, l: 0.082, r: 0.004, bites: 4, pillow: { dome: 0.42, edge: 0.9, w: 0.012, R: 0.026 }, paperBack: 'plain', paperTaper: 0.5,
    layers: [{ t: 0.0095, mat: () => white(0xf8f0dc), inside: 0xfbf6e8, bevel: 0.0014 }, { t: 0.016, mat: () => mixMat('tonno', 0.5, 0.35), inside: 0xffffff, map: true, out: -0.0006, lump: 0.0014 }, { t: 0.0095, mat: () => white(0xf8f0dc), inside: 0xfbf6e8, bevel: 0.0014 }],
  }),
  quesadilla: () => buildStack({
    shape: 'wedge', l: 0.112, ang: 1.05, bites: 5, sideRep: 10, paperBack: 'plain', paperTaper: 0.42,
    layers: [{ t: 0.0028, mat: () => MAT.tortilla(0xe6be74), inside: 0xf4e0b0, lump: 0.0008 }, { t: 0.0066, mat: () => mixMat('fungo', 0.3, 0.55), inside: 0xffffff, map: true, out: 0.0012, lump: 0.0016 }, { t: 0.0028, mat: () => MAT.tortilla(0xe6be74), inside: 0xf4e0b0, lump: 0.001 }],
  }),
  langos: () => buildFlat({ shape: 'disk', w: 0.13, t: 0.014, topMap: 'langos', topRough: 0.42, topCc: 0.4, sideTop: false, sideCol: 0xc98a36, botCol: 0xb87a2c, inside: 0xf6e8c4, puff: 0.0014, rim: true, rimCol: 0xcf9038, paperBack: 'plain', bites: 5, topping: { col: 0xf6dc84, n: 54, r: 0.0027, squash: 0.55 } }),
  frittatina: () => pocket({ shape: 'disk', w: 0.076, layers: [{ t: 0.0255, mat: () => mixMat('frittatina'), inside: 0xffffff, map: true }], coat: { mat: () => MAT.fried(0xc8842e), inside: 0xd9a04a, bevel: 0.007, lump: 0.0011, lumpF: 180, side: 1 }, pillow: { dome: 0.08, edge: 1, crimp: 0 }, bites: 4, paperBack: 'plain' }),
  panzerotto: () => pocket({ shape: 'half', l: 0.082, layers: [{ t: 0.0145, mat: () => mixMat('panz', 0.3, 0.6), inside: 0xffffff, map: true }], coat: { mat: () => MAT.fried(0xd89a44) }, bites: 5 }),
  empanada: () => pocket({ shape: 'half', l: 0.062, layers: [{ t: 0.0135, mat: () => mixMat('mince'), inside: 0xffffff, map: true }], coat: { mat: () => mapMat('toast', { rough: 0.45, cc: 0.35, ccr: 0.3 }), d: 0.003 }, pillow: { crimp: 0.3, crimpF: 420, w: 0.011 }, bites: 4 }),
  pastel: () => pocket({ shape: 'rect', w: 0.088, l: 0.13, r: 0.004, layers: [{ t: 0.0125, mat: () => mixMat('mince'), inside: 0xffffff, map: true }], coat: { mat: () => MAT.fried(0xe0a84c), d: 0.0022, lump: 0.0016, lumpF: 150 }, pillow: { dome: 0.35, edge: 0.24, w: 0.014, crimp: 0.18, crimpF: 1100 }, bites: 5, paperBack: 'plain' }),
  seadas: () => pocket({ shape: 'disk', w: 0.094, layers: [{ t: 0.0085, mat: () => MAT.cream(0xfbf2da), inside: 0xfdf6e2 }], coat: { mat: () => mapMat('seadas', { rough: 0.2, cc: 1, ccr: 0.07, bump: 0.7 }), inside: 0xf0d79a, d: 0.0026 }, pillow: { dome: 0.4, edge: 0.4, w: 0.011, crimp: 0.22, crimpF: 620 }, bites: 4 }),
  barbagiuan: () => pocket({ shape: 'rect', w: 0.052, l: 0.058, r: 0.004, layers: [{ t: 0.0115, mat: () => mixMat('spinach'), inside: 0xffffff, map: true }], coat: { mat: () => MAT.fried(0xd8983e), d: 0.0022, lump: 0.0011, lumpF: 170 }, pillow: { dome: 0.7, edge: 0.3, w: 0.01, R: 0.022, crimp: 0.2, crimpF: 900 }, bites: 2, keep: 0.3, grip: 0.34 }),
  taiyaki: () => {
    const skin = () => fm(0xcb8a3a, { detail: 'crust', height: 'hscale', bump: 2.4, rough: 0.46, cc: 0.3, ccr: 0.35 });
    return pocket({ shape: 'fish', w: 0.084, l: 0.132, layers: [{ t: 0.0145, mat: () => mixMat('redbean'), inside: 0xffffff, map: true, shape: 'oval', w: 0.058, l: 0.074, z: 0.045 }], coat: { mat: skin, inside: 0xf0d090, d: 0.0036, side: 2.6, lump: 0.0004, capRep: 1.4 }, pillow: { dome: 0.35, edge: 0.6, w: 0.01, crimp: 0 }, bites: 5,
      deco(F, cut, H) {
        const eye = fm(0x3a2010, { rough: 0.35 }), tail = moulded(tailShape(0.07, 0.044), H * 0.82, { y: H * 0.09, bevel: 0.004, warp: (x, h) => H * 0.41 + (h - H * 0.41) * (0.86 + 0.14 * Math.cos(x * 620)) });
        for (const s of [-1, 1]) cuttable(cut, mesh(ellipsoid(0.0062, 0.0028, 0.0062, { ws: 12, hs: 8 }), eye, F, s * 0.017, H * 1.13, 0.104, false), 'thin');
        cuttable(cut, mesh(tail, skin(), F), 0xf0d090);
      } });
  },
  pastizzi: () => pocket({ shape: 'diamond', w: 0.062, l: 0.112, layers: [{ t: 0.0145, mat: () => mixMat('ricotta', 0.6, 0.2), inside: 0xffffff, map: true }], coat: { mat: () => uvPastry(0xd9983c), d: 0.004, inside: 0xf0d090, lump: 0.0012, lumpF: 130, side: 1.6 }, pillow: { dome: 0.55, edge: 0.5, w: 0.012, crimp: 0.14, crimpF: 1500 }, bites: 4, paperBack: 'plain' }),
  byrek: () => buildStack({
    shape: 'wedge', l: 0.12, ang: 0.8, bites: 5, sideRep: 10, paperBack: 'plain', paperTaper: 0.42, pillow: { dome: 0.12, edge: 0.96, w: 0.01 },
    layers: [{ t: 0.0045, mat: () => flaky(0xc88a34), inside: 0xeccb88, lump: 0.0007 }, { t: 0.0065, mat: () => mixMat('spinach', 0.6), inside: 0xffffff, map: true, out: -0.0008, lump: 0.001 }, { t: 0.0035, mat: () => flaky(0xe2b466), inside: 0xf0d8a0, lump: 0.0008 }, { t: 0.0065, mat: () => mixMat('mince', 0.55), inside: 0xffffff, map: true, out: -0.0008, lump: 0.001 }, { t: 0.006, mat: () => uvPastry(0xd09038), inside: 0xf0d8a0, lump: 0.0012 }],
  }),
  karjalanpiirakka: ryePastry,
  strudel: () => buildLog({ len: 0.112, w: 0.062, h: 0.038, col: 0xd09544, ends: 'strudelEnd', mix: 'apple', coreK: 0.8, dusted: true, bites: 4 }),
  sausage_roll: () => buildLog({}),
  meatpie: () => buildPie({ mix: 'mince', sauce: 0xb8241a }),
  pastel_nata: () => buildPie({ R: 0.035, H: 0.025, flaky: true, open: true, cinnamon: true, bites: 3 }),
  crepe_nutella: () => buildCone({ fill: 0x4a2614, fillIn: 0x4a2614, dusted: true, paperCol: 'c53030' }),
  galette: () => buildCone({ col: 0xa87844, doughIn: 0xc4a074, mixFill: 'fungo', fillIn: 0xffffff, paperCol: '2a6fb3' }),
  gaufre: () => buildWaffle({ w: 0.086, l: 0.118, t: 0.025, k: 0.5, cx: 4, cz: 6, deep: 0.66, col: 0xd2933e, bites: 5, paperBack: 'plain', lump: 0.0006,
    deco: (F, cut, H) => void cuttable(cut, sprinkle(F, { n: 34, r: 0.0022, mat: fm(0xfff4dc, { rough: 0.2, cc: 0.9, ccr: 0.1 }), seed: 8, squash: 0.8, at: (r, P) => { P.set((r() - 0.5) * 0.07, H * (0.72 + r() * 0.24), 0.012 + r() * 0.094); } }), 0xfff4dc) }),
  stroopwafel: () => buildWaffle({ w: 0.088, l: 0.088, t: 0.0088, k: 1, cx: 12, cz: 12, nx: 60, nz: 60, deep: 0.2, col: 0xc07a30, inside: 0xd9a04e, bites: 4,
    deco: (F, cut, H) => void cuttable(cut, mesh(lumpy(moulded(SHAPES.disk({ w: 0.0878 }), 0.0022, { y: H * 0.5 - 0.0011, bevel: 0.0008, inner: [0.6, 0.3] }).translate(0, 0, 0.0001), 0.0004, 300, 4), MAT.glaze(0x8a4212), F, 0, 0, 0, false), 0x8a4212) }),
  hotteok: () => pocket({ shape: 'disk', w: 0.092, layers: [{ t: 0.0042, mat: () => MAT.glaze(0x5a2c10), inside: 0x6a3614 }], coat: { mat: () => { const m = mapMat('toast', { rough: 0.32, cc: 0.5, ccr: 0.25 }); m.color.set(0xe6bd88); return m; }, d: 0.0042, inside: 0xf4e2b4, bevel: 0.006, side: 2.4 }, pillow: { dome: 0.3, edge: 0.7, w: 0.014, crimp: 0 }, bites: 4, paperBack: 'plain' }),
  alfajor: () => buildStack({
    shape: 'disk', w: 0.06, bites: 3, keep: 0.26, grip: 0.34,
    layers: [{ t: 0.0072, mat: () => sponge(0xeccf94), inside: 0xf2e0b0, bevel: 0.0028 }, { t: 0.0085, mat: () => MAT.glaze(0xa65c22), inside: 0xb0682c, out: -0.0012, bevel: 0.002 }, { t: 0.0072, mat: () => sponge(0xeccf94), inside: 0xf2e0b0, bevel: 0.0028 }],
    deco: (F, cut) => void cuttable(cut, sprinkle(F, { n: 190, r: 0.0009, box: true, mat: fm(0xfbf8f0, { rough: 0.7 }), seed: 6, at: (r, P) => { const a = r() * TAU; P.set(Math.sin(a) * 0.0292, 0.0072 + r() * 0.0085, 0.03 + Math.cos(a) * 0.0292); } }), 'thin'),
  }),
  lamington,
  arancina: () => buildBall({ len: 0.096, R: 0.037, shape: 'pear', lump: 0.0012, lumpF: 3, col: 0xc98430, inside: 0xeac868, core: { k: 0.9, map: 'mix_rice' }, heart: { k: 0.5, map: 'mix_ragu' }, peas: true, grip: 'fist', at: 0.3, bites: 4, keep: 0.26 }),
  suppli: () => buildBall({ len: 0.09, R: 0.021, shape: 'egg', lump: 0.001, lumpF: 3, col: 0xb8712a, inside: 0xd9803a, core: { k: 0.9, map: 'mix_suppli' }, heart: { k: 0.42, col: 0xfbf6e6 }, grip: 'fist', at: 0.28, bites: 3, keep: 0.28 }),
  pirozhki: () => buildBall({ len: 0.118, R: 0.031, squash: 0.82, shape: 'egg', flat: 0.5, lump: 0.0011, mat: () => MAT.bread(0xc8873a, 0.35), inside: 0xf2dfae, core: { k: 0.72, map: 'mix_mince' }, seam: true, grip: 'palm', at: 0.28, bites: 4, keep: 0.22 }),
  kanelbulle: () => buildSwirl({}),
  simit: () => buildSimit({}),
  pretzel: () => buildPretzel({}),
  brezel: () => buildPretzel({}),
  kurtoskalacs: () => buildChimney({}),
  churros: () => buildChurro({}),
  corndog: () => buildCorndog({}),
  elote: () => buildElote({}),
  haring: () => buildHaring({}),
};
for (const id of ['arrosticini', 'souvlaki', 'shashlik', 'yakitori', 'suya']) BITE_RECIPES[id] = () => buildSkewer({ recipe: id });
/** Sfoglia con le pieghe ripetute sulle facce modellate dal contorno (UV da 0 a 1). */
function uvPastry(c) {
  const m = flaky(c);
  for (const k of ['map', 'bumpMap']) if (m[k]) { m[k] = m[k].clone(); m[k].repeat.set(3, 3); m[k].needsUpdate = true; m[k].userData = { sharedAsset: false }; }
  return m;
}

/* ---------------------------------------------------------------------------------------------------------------
   Prodotti tipici, caseificio (localgoods.js, airshops.js)
   --------------------------------------------------------------------------------------------------------------- */
/** Salame affettato: magro rosso con i lardelli chiari. */
COLOR.mix_salame = (g, w, h, rnd) => {
  g.fillStyle = '#8e2a26'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 420; i++) { g.fillStyle = ['rgba(120,28,26,0.5)', 'rgba(168,58,48,0.45)', 'rgba(98,22,22,0.45)'][i % 3]; g.beginPath(); g.ellipse(rnd() * w, rnd() * h, 4 + rnd() * 10, 3 + rnd() * 7, rnd() * 3, 0, 7); g.fill(); }
  for (let i = 0; i < 130; i++) { g.fillStyle = i % 4 ? '#f2ddd0' : '#e6c2b2'; g.beginPath(); g.ellipse(rnd() * w, rnd() * h, 2 + rnd() * 6, 1.6 + rnd() * 4, rnd() * 3, 0, 7); g.fill(); }
};
/** Pasta di un formaggio stagionato: paglierino, con le scaglie e i cristalli bianchi. */
COLOR.grana = (g, w, h, rnd) => {
  g.fillStyle = '#edd28c'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 700; i++) { const x = rnd() * w, y = rnd() * h, a = rnd() * 3; g.strokeStyle = i % 2 ? 'rgba(255,240,190,0.4)' : 'rgba(196,150,70,0.3)'; g.lineWidth = 0.7 + rnd() * 1.4; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 10, y + Math.sin(a) * 10); g.stroke(); }
  for (let i = 0; i < 90; i++) { g.fillStyle = 'rgba(255,252,236,0.9)'; g.beginPath(); g.arc(rnd() * w, rnd() * h, 0.6 + rnd() * 1.3, 0, 7); g.fill(); }
};
const coatLayer = (mat, inside, t, o = {}) => ({ t, mat, inside, ...o });
/** Dolcetto rotondo da forno con le gocce di cioccolato. */
function goodCookie() {
  return buildStack({
    shape: 'disk', w: 0.062, bites: 3, keep: 0.26, grip: 0.34, layers: [coatLayer(() => fm(0xcf9a52, { detail: 'crust', height: 'hcrust', bump: 1.2, rough: 0.82 }), 0xe6c08a, 0.0115, { bevel: 0.0046, lump: 0.0011 })],
    deco: (F, cut, H) => void cuttable(cut, sprinkle(F, { n: 24, r: 0.0027, squash: 0.6, mat: MAT.glaze(0x3a1c10), seed: 8, at: (r, P) => { const a = r() * TAU, d = Math.sqrt(0.05 + r() * 0.95) * 0.025; P.set(Math.sin(a) * d, H - 0.0004, 0.031 + Math.cos(a) * d); } }), 0x3a1c10),
  });
}
/** Cioccolatino con la granella e il ripieno alla nocciola. */
function goodPraline() {
  return buildStack({
    w: 0.034, l: 0.036, r: 0.008, bites: 2, keep: 0.24, grip: 0.4, cycle: 2.3,
    coat: { d: 0.0024, mat: () => MAT.glaze(0x3b1c10), inside: 0x3b1c10, bevel: 0.0042 },
    layers: [coatLayer(() => MAT.cream(0xb07a45), 0xb98a55, 0.0155)],
    deco(F, cut, H) {
      const wave = []; for (let i = 0; i <= 14; i++) wave.push(V3(Math.sin(i * 1.35) * 0.0085, H + 0.0006, 0.006 + i * 0.0017));
      cuttable(cut, mesh(tube(wave, () => 0.0009, 60, 8), MAT.glaze(0xe9d2a4), F, 0, 0, 0, false), 0xe9d2a4);
    },
  });
}
/** Fetta di dolce della tradizione: pasta morbida, marmellata, copertura e zucchero a velo. */
function goodCake() {
  return buildStack({
    shape: 'wedge', l: 0.1, ang: 0.6, bites: 4, grip: 0.2, paperBack: 'plain', paperTaper: 0.42, paperL: 0.5, dusted: true,
    layers: [coatLayer(() => sponge(0xc98f4e), 0xe8bd7a, 0.016), coatLayer(() => MAT.sauce(0xb0481c), 0xb0481c, 0.004, { out: 0.0004, lump: 0.0005 }), coatLayer(() => sponge(0xc98f4e), 0xe8bd7a, 0.016), coatLayer(() => fm(0x9a5a28, { detail: 'crust', height: 'hcrust', bump: 0.9, rough: 0.6 }), 0x9a5a28, 0.0035, { out: 0.0006 })],
    deco: (F, cut, H) => void cuttable(cut, sprinkle(F, { n: 10, r: 0.0042, squash: 0.45, mat: fm(0xe2bd86, { detail: 'crust', rough: 0.6 }), seed: 31, at: (r, P) => { const z = 0.018 + r() * 0.06; P.set((r() - 0.5) * (0.1 - z) * 0.5, H + 0.001, z); } }), 0xf4e2bc),
  });
}
/** Fettine di salame, appena sfalsate. */
function goodSalami() {
  const cut = () => mixMat('salame', 0.42, 0.35);
  return buildStack({
    shape: 'disk', w: 0.07, bites: 3, keep: 0.22, grip: 0.3,
    layers: [0, 1, 2, 3].map((i) => coatLayer(cut, 0xffffff, 0.0026, { map: true, bevel: 0.0005, shape: 'disk', w: 0.068 - i * 0.002, z: 0.001 + i * 0.0022 })),
  });
}
/** Crostino con burro e filetti di pesce sott'olio. */
function goodFish() {
  return buildStack({
    w: 0.052, l: 0.092, r: 0.014, bites: 4, keep: 0.2, layers: [coatLayer(() => MAT.bread(0xb9793a, 0.3), 0xf0dcae, 0.0105, { bevel: 0.003, lump: 0.0007 }), coatLayer(() => MAT.cream(0xfbf0cc), 0xfbf0cc, 0.0022, { out: -0.002 })],
    deco(F, cut, H) {
      for (const [x, r] of [[-0.012, 0.12], [0.011, -0.1]]) {
        const pts = []; for (let i = 0; i <= 8; i++) pts.push(V3(x + Math.sin(i * 0.5 + r * 9) * 0.0022, H + 0.0035 + Math.sin(i * 0.8) * 0.0006, 0.009 + i * 0.0092));
        cuttable(cut, mesh(tube(pts, (t) => 0.0062 * Math.pow(Math.sin(Math.PI * (0.08 + t * 0.84)), 0.45), 40, 12), fm(0xb9805e, { detail: 'skin', rough: 0.28, cc: 0.7, ccr: 0.15 }), F), 0xd9a584);
      }
      cuttable(cut, sprinkle(F, { n: 14, r: 0.0012, squash: 0.4, mat: MAT.leaf(0x4a7a2a), seed: 15, at: (r, P) => { P.set((r() - 0.5) * 0.034, H + 0.0092, 0.014 + r() * 0.066); } }), 'thin');
    },
  });
}
/** Scaglia di parmigiano con la crosta. */
function goodGrana() {
  return buildStack({
    shape: 'tri', w: 0.044, l: 0.085, bites: 4, keep: 0.22, grip: 0.22, layers: [coatLayer(() => fm(0xffffff, { map: colorMap('grana'), height: 'hcrust', bump: 1.5, rough: 0.7 }), 0xf0dba0, 0.026, { bevel: 0.0022, lump: 0.0016 })],
    deco: (F, cut, H) => void cuttable(cut, mesh(new THREE.BoxGeometry(0.0425, H * 0.98, 0.0046), fm(0xb98638, { detail: 'crust', rough: 0.75 }), F, 0, H / 2, 0.001), 0xc99a4c),
  });
}
Object.assign(BITE_RECIPES, {
  gd_snack: () => buildSimit({ Rr: 0.0225, r: 0.0088 }),
  gd_biscotto: goodCookie, gd_ciocco: goodPraline, gd_torta: goodCake, gd_salume: goodSalami, gd_pesce: goodFish, parmigiano: goodGrana,
  gd_caramella: () => buildBall({ len: 0.021, R: 0.0098, squash: 0.92, mat: () => fm(0xd24468, { rough: 0.16, cc: 1, ccr: 0.05 }), inside: 0xf6b8c8, bites: 1, cycle: 2.6, at: 0.4, keep: 0.05 }),
  gd_frutta: () => buildBall({ shape: 'egg', len: 0.036, R: 0.0125, squash: 0.86, lump: 0.0009, mat: () => fm(0x7a4a24, { detail: 'skin', height: 'hcrust', bump: 0.8, rough: 0.5, cc: 0.3 }), inside: 0xf2e2bc, bites: 2, keep: 0.2 }),
  mozzarella: () => buildBall({ len: 0.074, R: 0.036, squash: 0.86, flat: 0.45, lump: 0.0007, mat: () => fm(0xfbfaf4, { detail: 'cream', rough: 0.26, cc: 0.85, ccr: 0.16, sheen: 0.3 }), inside: 0xfefdf8, grip: 'palm', at: 0.32, bites: 5, keep: 0.18 }),
  burrata: () => buildBall({ prof: [[0.001, 0], [0.62, 0.02], [0.92, 0.16], [1, 0.36], [0.95, 0.56], [0.72, 0.73], [0.36, 0.82], [0.24, 0.86], [0.4, 0.93], [0.44, 0.97], [0.2, 1], [0.001, 1]], len: 0.09, R: 0.036, squash: 0.9, flat: 0.45, lump: 0.0011, mat: () => fm(0xfdfcf6, { detail: 'cream', rough: 0.3, cc: 0.8, ccr: 0.18 }), inside: 0xfffef6, core: { k: 0.72, col: 0xfffdf2, rough: 0.2, cc: 0.9 }, grip: 'palm', at: 0.3, bites: 5, keep: 0.18 }),
  provola: () => buildBall({ prof: [[0.001, 0], [0.55, 0.01], [0.88, 0.12], [1, 0.32], [0.96, 0.5], [0.74, 0.66], [0.4, 0.76], [0.3, 0.8], [0.44, 0.87], [0.46, 0.93], [0.26, 0.99], [0.001, 1]], len: 0.096, R: 0.035, lump: 0.0006, mat: () => fm(0xc98a3c, { detail: 'skin', rough: 0.36, cc: 0.6, ccr: 0.25 }), inside: 0xf6ecc6, grip: 'palm', at: 0.3, bites: 5, keep: 0.18 }),
  caciocavallo: () => buildBall({ prof: [[0.001, 0], [0.5, 0.01], [0.85, 0.1], [1, 0.3], [0.97, 0.5], [0.76, 0.66], [0.4, 0.76], [0.28, 0.8], [0.4, 0.86], [0.42, 0.92], [0.24, 0.99], [0.001, 1]], len: 0.1, R: 0.034, lump: 0.0007, mat: () => fm(0xe6c36c, { detail: 'skin', rough: 0.42, cc: 0.5, ccr: 0.3 }), inside: 0xf8ecbe, grip: 'palm', at: 0.3, bites: 5, keep: 0.18 }),
});

/* ===============================================================================================================
   Il pasto: a che punto è il cibo e dove vanno mani, testa e bocca. Tutto dipende solo dal boccone i (0, 1, 2…) e
   dalla fase t (0 → 1, un giro completo: avvicinare, mordere, masticare; t < 0 = fermi con il cibo in mano), così il
   giocatore e gli amici in multiplayer vedono lo stesso gesto. Spazio del busto (nodo spine di characters.js):
   +X sinistra del personaggio, +Z davanti. Pose cercate con un calcolo dei costi di polso, gomito e avambraccio.
   =============================================================================================================== */
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const win = (t, a, b) => ease((t - a) / (b - a));
const bump = (t, a, b) => (t <= a || t >= b ? 0 : Math.sin(((t - a) / (b - a)) * Math.PI));

/** Momento in cui il boccone è mangiato (o il sorso bevuto). */
const hitOf = (rig, i) => (rig.two ? (rig.hangs(i) ? 0.69 : 0.56) : rig.mode === 'straw' ? 0.7 : rig.mode === 'shot' ? 0.5 : rig.drink ? 0.62 : 0.36);
/** Quanto si è bevuto in questo sorso (0 → 1). */
const sipOf = (rig, t) => (rig.mode === 'straw' ? win(t, 0.3, 0.7) : rig.mode === 'shot' ? win(t, 0.32, 0.5) : win(t, 0.3, 0.62));

/** Stato del cibo al boccone i e alla fase t: morsi, livello della bevanda, boccone sulla posata. */
export function eatSync(rig, i, t) {
  const hit = hitOf(rig, i), n = rig.bites;
  if (rig.drink) { rig.setProgress((i + (t < 0 ? 0 : sipOf(rig, t))) / n); return; }
  const done = t >= hit;
  if (rig.two) {
    rig.setMorsel(!done && t >= 0.25);
    if (rig.hangs(i)) rig.slurp(win(t, 0.5, 0.68));
  }
  rig.setProgress((i + (done ? 1 : 0)) / n);
}

/* Fotogrammi chiave: [posizione della mano, direzione D del cibo (il lato che va in bocca), alto U del cibo, gomito] */
const P_CLAMP = { rest: [[-0.1, 0.235, 0.3], [0.32, 0.45, -0.83], [0.24, 0.82, 0.53], 0.45], bite: [null, [0.27, 0.11, -0.95], [0.18, 0.97, 0.16], -0.25] };
const EAT_KEYS = {
  clamp: P_CLAMP, ball: P_CLAMP,
  fist: { rest: [[-0.13, 0.19, 0.3], [0.16, 0.93, -0.33], [0.47, 0.22, 0.86], 0], bite: [null, [0.1, 0.04, -0.99], [0.3, 0.95, 0.05], -0.12] },
  pinch: { rest: [[-0.11, 0.27, 0.3], [0.9, -0.42, 0.1], [0.25, 0.7, 0.67], -0.32], bite: [null, [0.55, -0.56, -0.62], [0.55, 0.8, -0.23], 0.06] },
  glass: { rest: [[-0.13, 0.2, 0.3], [0.29, 0, -0.96], [0, 1, 0], -0.27] },
  pill: { rest: [[-0.11, 0.27, 0.3], [0.9, -0.42, 0.1], [0.25, 0.7, 0.67], -0.32], bite: [null, [0.4, 0.22, -0.89], [0.07, 0.96, 0.27], -0.2] },
  mouth: [null, [0.4, 0.22, -0.89], [0.07, 0.96, 0.27], -0.2], dip: [null, [0.66, -0.72, 0.22], [0.49, 0.62, 0.61], -0.56],
  hover: [[-0.11, 0.27, 0.3], [0.9, -0.42, 0.1], [0.25, 0.7, 0.67], -0.32],
  tray: [[0.075, 0.125, 0.275], [-0.35, 0, 0.94], [0, 1, 0], -0.42], cup: [[0.075, 0.15, 0.275], [0.41, 0, -0.91], [0, 1, 0], -0.15],
};
const _hU = new THREE.Vector3(), _hD = new THREE.Vector3(), _hR = new THREE.Vector3(), _hM = new THREE.Matrix4(), _hI = new THREE.Quaternion();
/** Orientamento della mano perché il cibo guardi verso D con l'alto verso U (q = presa del cibo). */
function handQ(out, q, D, U) {
  _hD.fromArray(D).normalize();
  _hR.crossVectors(_hU.fromArray(U), _hD).normalize();
  _hU.crossVectors(_hD, _hR);
  return out.setFromRotationMatrix(_hM.makeBasis(_hR, _hU, _hD)).multiply(_hI.copy(q).invert());
}
const _q0 = new THREE.Quaternion(), _q1 = new THREE.Quaternion(), _h0 = new THREE.Vector3(), _h1 = new THREE.Vector3(), _tp = new THREE.Vector3(), _gp = new THREE.Vector3(), _w = new THREE.Vector3();
const poseSlot = () => ({ H: new THREE.Vector3(), Q: new THREE.Quaternion(), p: new THREE.Vector3(), s: 0 });
/** Spazio per il risultato di eatArms (una volta per animatore). */
export const eatSlots = () => ({ main: poseSlot(), off: poseSlot() });

/** Testa, busto e bocca: { headX, spineX, jaw (0 chiusa → 1 aperta), pucker (labbra in fuori), look (peso dello sguardo) }. */
function eatHead(rig, i, t, out) {
  out.headX = out.spineX = out.jaw = out.pucker = 0;
  out.look = 0.45;
  if (t < 0) return out;
  const chew = (a, b, n, k = 0.3) => (t <= a || t >= b ? 0 : k * (0.5 - 0.5 * Math.cos(((t - a) / (b - a)) * n * Math.PI * 2)) * (1 - win(t, b - 0.12, b)));
  if (rig.drink) {
    if (rig.mode === 'straw') {
      const a = win(t, 0.04, 0.28) * (1 - win(t, 0.74, 0.92));
      out.headX = 0.16 * a; out.spineX = 0.03 * a; out.pucker = win(t, 0.18, 0.28) * (1 - win(t, 0.7, 0.76)); out.look = 0.45 - 0.3 * a;
      return out;
    }
    const shot = rig.mode === 'shot', a = shot ? win(t, 0.26, 0.42) * (1 - win(t, 0.55, 0.76)) : win(t, 0.18, 0.36) * (1 - win(t, 0.62, 0.8));
    const th = rig.tiltAt((i + sipOf(rig, t)) / rig.bites);
    out.headX = shot ? -0.52 * a : -(0.05 + 0.24 * THREE.MathUtils.clamp(th - 0.45, 0, 1.2)) * a;
    out.spineX = shot ? -0.07 * a : -0.02 * a;
    out.jaw = 0.34 * (shot ? win(t, 0.18, 0.28) * (1 - win(t, 0.5, 0.58)) : win(t, 0.16, 0.26) * (1 - win(t, 0.62, 0.7)));
    out.look = 0.45 - 0.35 * a;
    return out;
  }
  if (rig.two) {
    const hang = rig.hangs(i), hit = hitOf(rig, i), dip = win(t, 0.02, 0.2) * (1 - win(t, 0.26, 0.42)), up = win(t, 0.3, 0.48) * (1 - win(t, hit + 0.02, hit + 0.16));
    out.headX = 0.26 * dip + (hang ? 0.2 : 0.07) * up; out.spineX = 0.05 * dip + 0.04 * up;
    out.jaw = Math.max((hang ? 0.45 : rig.mode === 'pick' ? 0.6 : 0.75) * win(t, 0.4, 0.5) * (1 - win(t, hit - 0.03, hit + 0.01)), chew(hit + 0.04, 0.98, hang ? 2 : 3));
    if (hang) out.pucker = 0.6 * win(t, 0.5, 0.55) * (1 - win(t, hit, hit + 0.03));
    out.look = 0.4 - 0.3 * Math.max(dip, up);
    return out;
  }
  const a = win(t, 0.04, 0.28) * (1 - win(t, 0.38, 0.52));
  if (rig.mode === 'pill') { // in bocca, poi la testa va appena indietro e si manda giù
    out.headX = 0.1 * a - 0.2 * bump(t, 0.46, 0.86);
    out.jaw = 0.5 * win(t, 0.14, 0.27) * (1 - win(t, 0.36, 0.44));
    out.look = 0.45 - 0.35 * Math.max(a, bump(t, 0.46, 0.86));
    return out;
  }
  if (rig.mode === 'haring') out.headX = -0.46 * a;
  else { out.headX = 0.1 * a - 0.07 * bump(t, 0.35, 0.45); out.spineX = 0.03 * a; }
  out.jaw = Math.max(win(t, 0.14, 0.27) * (1 - win(t, 0.325, 0.37)), chew(0.42, 0.98, Math.max(3, Math.round(rig.cycle * 1.9))));
  out.look = 0.45 - 0.35 * a;
  return out;
}

/** Mano destra tra due pose: H0/Q0 a riposo, H1/Q1 alla bocca, k = avanzamento, con un arco in fuori e in alto. */
function blendMain(o, k, s0, s1, tip, arc = 0.035) {
  o.H.lerpVectors(_h0, _h1, k);
  const b = Math.sin(Math.PI * k);
  o.H.z += arc * b; o.H.x -= 0.012 * b;
  o.Q.copy(_q0).slerp(_q1, k);
  o.p.copy(tip);
  o.s = s0 + (s1 - s0) * k;
}
const setKey = (key, q, H, Q) => { if (key[0]) H.fromArray(key[0]); return handQ(Q, q, key[1], key[2]); };

/**
 * Mani: scrive in o.main (destra) e, con i cibi da due mani, in o.off (sinistra) posizione H e orientamento Q del nodo
 * di presa nello spazio del busto, il punto p (spazio della presa) che deve restare al suo posto e la rotazione s del
 * gomito. mouth = bocca; solveOff(o.off) risolve la sinistra e restituisce { pos, quat } veri del suo nodo di presa.
 */
function eatArms(rig, i, t, mouth, o, solveOff) {
  const m = o.main;
  if (rig.drink) {
    const K = EAT_KEYS.glass, straw = rig.mode === 'straw', shot = rig.mode === 'shot';
    const a = t < 0 ? 0 : straw ? win(t, 0, 0.28) * (1 - win(t, 0.74, 0.94)) : shot ? win(t, 0, 0.3) * (1 - win(t, 0.54, 0.74)) : win(t, 0, 0.26) * (1 - win(t, 0.66, 0.88));
    const k = (i + (t < 0 ? 0 : sipOf(rig, t))) / rig.bites, full = rig.tiltAt(k);
    // Il bordo tocca le labbra quasi dritto, poi si inclina fino a far arrivare il liquido alla bocca
    const tilt = straw ? 0.2 : shot ? Math.max(full, 0.3) + 0.5 * win(t, 0.32, 0.5) : full;
    const lift = straw ? 1 : shot ? win(t, 0.2, 0.34) * (1 - win(t, 0.5, 0.6)) : win(t, 0.2, 0.33) * (1 - win(t, 0.61, 0.72));
    const th = straw ? tilt : tilt * (0.42 + 0.58 * lift), c = Math.cos(th), s = Math.sin(th), sy = -0.199, cy = 0.98;
    const D = [sy * c, -s, -c * cy], U = [s * sy, c, -s * cy], roll = straw ? 0.05 : 0.1;
    // Asse laterale U × D: un filo di inclinazione di lato segue la mano
    const X = [U[1] * D[2] - U[2] * D[1], U[2] * D[0] - U[0] * D[2], U[0] * D[1] - U[1] * D[0]];
    for (let j = 0; j < 3; j++) U[j] = U[j] * Math.cos(roll) + X[j] * Math.sin(roll);
    setKey(K.rest, rig.q, _h0, _q0);
    handQ(_q1, rig.q, D, U);
    rig.tip(_tp, i);
    _h1.copy(mouth).sub(_w.copy(_tp).applyQuaternion(_q1));
    _h1.y -= straw ? 0 : 0.004; _h1.z += straw ? 0.004 : 0.006;
    blendMain(m, a, K.rest[3], straw ? -1 : THREE.MathUtils.lerp(-0.85, -0.2, THREE.MathUtils.clamp((th - 0.4) / 1.1, 0, 1)), _tp, 0.05);
    return;
  }
  if (rig.two) {
    const L = o.off, KL = EAT_KEYS[rig.offGrip === 'cup' ? 'cup' : 'tray'], hit = hitOf(rig, i);
    L.H.fromArray(KL[0]);
    handQ(L.Q, rig.offQ, KL[1], KL[2]);
    L.p.set(0, 0, 0);
    L.s = KL[3];
    const near = t < 0 ? 0 : win(t, 0.3, 0.5) * (1 - win(t, hit + 0.02, hit + 0.2));
    L.H.y += 0.05 * near; // il piatto accompagna il boccone verso la bocca
    const H = solveOff(L);
    // Riposo → nel piatto → alla bocca → riposo
    setKey(EAT_KEYS.hover, rig.q, _h0, _q0);
    const down = t < 0 ? 0 : win(t, 0.02, 0.22) * (1 - win(t, 0.28, 0.5));
    const up = t < 0 ? 0 : win(t, 0.28, 0.5) * (1 - win(t, hit + 0.03, hit + 0.22));
    if (up <= 0 || t < 0.29) {
      setKey(EAT_KEYS.dip, rig.q, _h1, _q1);
      rig.grab(_gp, i);
      rig.dip(_tp, i);
      _h1.copy(H.pos).add(_tp.applyQuaternion(H.quat)).sub(_w.copy(_gp).applyQuaternion(_q1));
      _h1.y += 0.012 * bump(t, 0.24, 0.3) + 0.03 * (1 - down);
      blendMain(m, down, EAT_KEYS.hover[3], EAT_KEYS.dip[3], _gp, 0.01);
      return;
    }
    rig.tip(_tp, i);
    if (t < 0.5) { // dal piatto alla bocca
      setKey(EAT_KEYS.dip, rig.q, _h0, _q0);
      rig.grab(_gp, i);
      rig.dip(_w, i);
      _h0.copy(H.pos).add(_w.applyQuaternion(H.quat));
      _h0.sub(_w.copy(_gp).applyQuaternion(_q0));
    }
    setKey(EAT_KEYS.mouth, rig.q, _h1, _q1);
    const inside = rig.depth(i) * win(t, 0.48, 0.55) - 0.012 * (1 - win(t, 0.44, 0.52));
    _h1.copy(mouth).sub(_w.copy(_tp).applyQuaternion(_q1)).addScaledVector(_w.set(0.4, 0.22, -0.89), inside);
    blendMain(m, up, t < 0.5 ? EAT_KEYS.dip[3] : EAT_KEYS.hover[3], EAT_KEYS.mouth[3], _tp, t < 0.5 ? 0.04 : 0.03);
    return;
  }
  const K = EAT_KEYS[rig.mode === 'pill' ? 'pill' : rig.grip] || P_CLAMP, k = t < 0 ? 0 : win(t, 0, 0.29) * (1 - win(t, 0.39, 0.6));
  setKey(K.rest, rig.q, _h0, _q0);
  setKey(K.bite, rig.q, _h1, _q1);
  rig.tip(_tp, i);
  // Il cibo entra di poco tra i denti, poi la mano lo stacca con un piccolo strappo
  const tug = bump(t, 0.345, 0.46);
  _h1.copy(mouth).sub(_w.copy(_tp).applyQuaternion(_q1));
  _h1.x += 0.004 * tug; _h1.y -= 0.012 * tug; _h1.z += 0.014 * tug;
  blendMain(m, k, K.rest[3], K.bite[3], _tp);
}

/** Cibi e bevande che si tengono in mano (id del piatto di strada, dell'oggetto dell'inventario o della bevanda del bar). */
export const hasHandFood = (id) => !!(BITE_RECIPES[id] || BOX_RECIPES[id] || DRINK_RECIPES[id]);
/** Come si mangia: two = servono due mani (contenitore e posata), drink = si beve. */
export const handFoodInfo = (id) => ({ known: hasHandFood(id), two: !!BOX_RECIPES[id], drink: !!DRINK_RECIPES[id] });

/**
 * Cibo in mano: nodo da appendere alla presa destra; userData.eat = regia del pasto (mode, bites, cycle in secondi,
 * grasp della destra, off / offGrasp per la sinistra, head(i, t, out), arms(i, t, bocca, out, solveOff), hit(i)).
 * Un id sconosciuto diventa un bicchiere (drink) o una frittella del colore indicato.
 */
export function buildHeldFood(id, { drink = false, color = 0xd9a441 } = {}) {
  let root;
  if (BITE_RECIPES[id]) root = BITE_RECIPES[id]();
  else if (DRINK_RECIPES[id]) root = DRINK_RECIPES[id]();
  else if (BOX_RECIPES[id]) root = buildBox({ recipe: id });
  else if (drink) root = buildGlass({ v: 'highball', c: color, o: 0.9, fill: 0.82, ice: [4, 0.026] });
  else root = buildBall({ len: 0.09, R: 0.034, shape: 'egg', squash: 0.8, lump: 0.0014, col: color, inside: 0xf0dcae, bites: 4 });
  const rig = root.userData.eat;
  rig.id = id;
  rig.hangs ||= () => false;
  rig.hit = (i) => hitOf(rig, i);
  rig.head = (i, t, out) => eatHead(rig, i, t, out);
  rig.arms = (i, t, mouth, out, solveOff) => eatArms(rig, i, t, mouth, out, solveOff);
  return root;
}
