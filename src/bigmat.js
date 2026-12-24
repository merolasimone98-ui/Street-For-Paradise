// Materiali PBR e insegne delle grandi strutture (aeroporto, stazione, Comune, Agenzia Assicurativa, basiliche):
// pavimenti lucidi, marmi e pietre con venature e giunti, cemento, pannelli d'alluminio, doghe di legno, moquette e
// il vetro panoramico, trasparente da entrambi i lati, con i riflessi di Fresnel del cielo.
// - Texture procedurali da canvas in cache (canvasTexture di pbrtex.js): una ripetizione copre SIZE metri e le UV dei
//   pezzi sono già in metri (PbrBatch), quindi la grana ha la stessa scala ovunque.
// - Con «Dettagli dei materiali» spento (preset Basso) restano solo le mappe di colore.
// - SignAtlas: tutte le insegne di un edificio in una o due texture e una draw call; di sera brillano col bloom
//   (map.userData.sign: graphics-quality.js le alza oltre il bianco).
// Nessun uso dell'RNG della città.
import * as THREE from 'three';
import { canvasTexture, pbrDetail, prng, variant } from './pbrtex.js';
import { tr } from './i18n.js';

/** Colore esadecimale come stringa CSS, più chiaro o più scuro (k) e con la sua trasparenza. */
const css = (c, k = 1, a = 1) => {
  const f = (v) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgba(${f((c >> 16) & 255)},${f((c >> 8) & 255)},${f(c & 255)},${a})`;
};

/** Copia di una texture con le ripetizioni date (immagine condivisa, liberata solo a fine partita da releaseTextures). */
const rep = (tex, key, u, v = u) => variant(tex, key, u, v, pbrDetail().aniso);

/* =====================================================================
   Disegni delle superfici (colore e altezza con lo stesso generatore)
   ===================================================================== */
function speckle(g, w, h, rnd, n, r, colors) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[Math.floor(rnd() * colors.length)];
    const s = r * (0.4 + rnd());
    g.beginPath();
    g.ellipse(rnd() * w, rnd() * h, s, s * (0.5 + rnd() * 0.5), rnd() * 3, 0, 7);
    g.fill();
  }
}

/** Venature di marmo: spezzate morbide che attraversano la lastra. */
function veins(g, w, h, rnd, n, color, width) {
  g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    let x = rnd() * w, y = rnd() * h, a = rnd() * 6.28;
    const len = 18 + rnd() * 34, lw = width * (0.3 + rnd());
    for (let k = 0; k < len; k++) {
      const nx = x + Math.cos(a) * w * 0.022, ny = y + Math.sin(a) * w * 0.022;
      g.strokeStyle = color(0.1 + 0.5 * Math.sin((k / len) * Math.PI) * rnd());
      g.lineWidth = lw * (0.5 + rnd() * 0.9);
      for (const ox of [0, -w, w]) for (const oy of [0, -h, h]) {
        if (Math.min(x, nx) + ox > w + 8 || Math.max(x, nx) + ox < -8 || Math.min(y, ny) + oy > h + 8 || Math.max(y, ny) + oy < -8) continue;
        g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(nx + ox, ny + oy); g.stroke();
      }
      x = nx; y = ny;
      a += (rnd() - 0.5) * 0.7;
    }
  }
}

function clouds(g, w, h, rnd, n, color, r0, r1) {
  for (let i = 0; i < n; i++) {
    const x = rnd() * w, y = rnd() * h, r = r0 + rnd() * (r1 - r0);
    for (const ox of [0, -w, w]) for (const oy of [0, -h, h]) {
      if (x + ox < -r || x + ox > w + r || y + oy < -r || y + oy > h + r) continue;
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      gr.addColorStop(0, color(0.05 + 0.09 * ((i * 7919) % 10) / 10));
      gr.addColorStop(1, color(0));
      g.fillStyle = gr;
      g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    }
  }
}

function jointsGrid(g, w, h, nx, ny, lw, style, brick = false) {
  g.strokeStyle = style;
  g.lineWidth = lw;
  for (let j = 0; j <= ny; j++) { g.beginPath(); g.moveTo(0, (j * h) / ny); g.lineTo(w, (j * h) / ny); g.stroke(); }
  for (let j = 0; j < ny; j++) {
    const off = brick && j % 2 ? w / nx / 2 : 0;
    for (let i = 0; i <= nx; i++) {
      const x = (i * w) / nx + off;
      g.beginPath(); g.moveTo(x, (j * h) / ny); g.lineTo(x, ((j + 1) * h) / ny); g.stroke();
    }
  }
}

/**
 * Superficie con giunti: { size m coperti, nx, ny lastre, color, draw(g,w,h,rnd) decorazione, joint, rough, bump }.
 * Ritorna il materiale (MeshStandardMaterial o Physical con clearcoat).
 */
function surface(key, o) {
  const S = o.px || 512, d = pbrDetail();
  const map = canvasTexture(`bm:${key}:c`, S, (g, w, h, rnd) => {
    g.fillStyle = css(o.color);
    g.fillRect(0, 0, w, h);
    // Leggere differenze di tono tra una lastra e l'altra
    const nx = o.nx || 1, ny = o.ny || 1;
    if (o.tone) {
      for (let j = 0; j < ny; j++) for (let i = -1; i < nx; i++) {
        const off = o.brick && j % 2 ? 0.5 : 0;
        g.fillStyle = rnd() < 0.5 ? `rgba(255,255,255,${rnd() * o.tone})` : `rgba(0,0,0,${rnd() * o.tone})`;
        g.fillRect(((i + off) * w) / nx, (j * h) / ny, w / nx, h / ny);
      }
    }
    if (o.draw) o.draw(g, w, h, rnd);
    if (o.joint) jointsGrid(g, w, h, nx, ny, o.joint * (S / 512), o.jointColor || 'rgba(60,58,54,0.55)', o.brick);
  }, { srgb: true });
  const u = 1 / o.size, v = 1 / (o.sizeV || o.size);
  const p = {
    color: 0xffffff, map: rep(map, `bm:${key}:c`, u, v), roughness: o.rough ?? 0.5, metalness: o.metal || 0,
    envMapIntensity: o.env ?? 1,
  };
  if (d.bump) {
    if (o.roughMap !== false) {
      // Ruvidezza: lastre lucide, giunti opachi, velature d'uso
      const rm = canvasTexture(`bm:${key}:r`, 256, (g, w, h, rnd) => {
        g.fillStyle = '#b4b4b4';
        g.fillRect(0, 0, w, h);
        clouds(g, w, h, rnd, 26, (a) => `rgba(255,255,255,${a * 2.4})`, 20, 70);
        clouds(g, w, h, rnd, 18, (a) => `rgba(70,70,70,${a * 2.2})`, 16, 60);
        if (o.joint) jointsGrid(g, w, h, o.nx || 1, o.ny || 1, o.joint * 0.7, '#ffffff', o.brick);
      });
      p.roughnessMap = rep(rm, `bm:${key}:r`, u, v);
      p.roughness = Math.min(1, (o.rough ?? 0.5) * 1.35);
    }
    if (o.bump) {
      const bm = canvasTexture(`bm:${key}:h`, 256, (g, w, h, rnd) => {
        g.fillStyle = '#c8c8c8';
        g.fillRect(0, 0, w, h);
        if (o.height) o.height(g, w, h, rnd);
        if (o.joint) jointsGrid(g, w, h, o.nx || 1, o.ny || 1, o.joint * 0.9, '#202020', o.brick);
      });
      p.bumpMap = rep(bm, `bm:${key}:h`, u, v);
      p.bumpScale = o.bump;
    }
  }
  if (o.coat) { p.clearcoat = o.coat; p.clearcoatRoughness = o.coatRough ?? 0.12; return new THREE.MeshPhysicalMaterial(p); }
  return new THREE.MeshStandardMaterial(p);
}

const grain = (k = 26) => (g, w, h, rnd) => {
  const im = g.getImageData(0, 0, w, h);
  for (let i = 0; i < im.data.length; i += 4) {
    const v = (rnd() - 0.5) * k;
    im.data[i] += v; im.data[i + 1] += v; im.data[i + 2] += v;
  }
  g.putImageData(im, 0, 0);
};

/** Fabbrica dei materiali delle grandi strutture. */
export const BM = {
  /** Terrazzo alla veneziana levigato in lastre da 1,2 m (hall dell'aeroporto, stazione). */
  terrazzo: (color = 0xd6d5d0, key = 'terrazzo') => surface(`${key}:${color.toString(16)}`, {
    size: 2.4, nx: 2, ny: 2, color, tone: 0.035, joint: 2, jointColor: 'rgba(90,88,84,0.6)', rough: 0.2, bump: 0.25, coat: 0.45, coatRough: 0.08, px: 512,
    draw: (g, w, h, rnd) => {
      speckle(g, w, h, rnd, 1500, 2.6, ['rgba(120,116,108,0.35)', 'rgba(80,78,76,0.28)', 'rgba(255,255,255,0.6)', 'rgba(170,150,120,0.35)']);
      clouds(g, w, h, rnd, 14, (a) => `rgba(120,115,105,${a})`, 60, 160);
    },
  }),
  /** Marmo venato lucido in lastre (basiliche, Comune). */
  marble: (color = 0xece8df, vein = 0x8d8a86, { size = 2.4, n = 2, key = 'marble', rough = 0.16, joint = 1.6, strength = 1, coat = 0.55, coatRough = 0.07 } = {}) => surface(`${key}:${color.toString(16)}:${vein.toString(16)}:${n}`, {
    size, nx: n, ny: n, color, tone: 0.05, joint, jointColor: css(vein, 0.7, 0.55), rough, bump: 0.18, coat, coatRough, px: 1024,
    draw: (g, w, h, rnd) => {
      clouds(g, w, h, rnd, 26, (a) => css(vein, 1, a * 1.3 * strength), 80, 260);
      veins(g, w, h, rnd, 26, (a) => css(vein, 0.95, a * 0.6 * strength), 3.2);
      veins(g, w, h, rnd, 14, (a) => css(vein, 0.6, a * 0.7 * strength), 1.2);
      veins(g, w, h, rnd, 10, (a) => `rgba(255,255,255,${a})`, 3.4);
    },
  }),
  /** Pavimento a scacchi di marmo (due colori alternati). */
  checker: (a = 0xe9e4d8, b = 0x3b3a3c, { size = 2, key = 'checker' } = {}) => surface(`${key}:${a.toString(16)}:${b.toString(16)}`, {
    size, nx: 4, ny: 4, color: a, joint: 1.4, jointColor: 'rgba(40,38,36,0.7)', rough: 0.17, bump: 0.12, coat: 0.55, coatRough: 0.07, px: 1024,
    draw: (g, w, h, rnd) => {
      const s = w / 4;
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if ((i + j) % 2) { g.fillStyle = css(b, 0.9 + rnd() * 0.2); g.fillRect(i * s, j * s, s, s); }
      veins(g, w, h, rnd, 34, (k) => `rgba(150,146,140,${k * 0.6})`, 1.8);
      clouds(g, w, h, rnd, 20, (k) => `rgba(130,120,105,${k * 0.8})`, 60, 170);
    },
  }),
  /** Pietra in conci (facciate storiche, muri delle chiese). */
  ashlar: (color = 0xd8ccb4, { size = 3, nx = 3, ny = 6, rough = 0.86, key = 'ashlar' } = {}) => surface(`${key}:${color.toString(16)}:${nx}:${ny}`, {
    size, nx, ny, brick: true, color, tone: 0.09, joint: 3, jointColor: css(color, 0.62, 0.7), rough, bump: 0.9, px: 512, env: 0.6,
    draw: (g, w, h, rnd) => { clouds(g, w, h, rnd, 30, (a) => css(color, 0.55, a * 1.2), 30, 120); speckle(g, w, h, rnd, 500, 1.6, [css(color, 0.7, 0.3), 'rgba(255,255,255,0.18)']); grain(18)(g, w, h, rnd); },
    height: (g, w, h, rnd) => { clouds(g, w, h, rnd, 30, (a) => `rgba(90,90,90,${a * 2})`, 8, 40); grain(50)(g, w, h, rnd); },
  }),
  /** Manto di coppi: file di tegole curve che si accavallano (u lungo la gronda, v in salita verso il colmo). */
  coppi: (color = 0xa9603f, { size = 1.8, nx = 8, ny = 5, key = 'coppi' } = {}) => surface(`${key}:${color.toString(16)}`, {
    size, color, rough: 0.88, bump: 6, env: 0.5,
    draw: (g, w, h, rnd) => {
      const cw = w / nx, rh = h / ny;
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
        g.fillStyle = css(color, 0.76 + rnd() * 0.44); g.fillRect(i * cw, j * rh, cw + 1, rh + 1);
        if (rnd() < 0.16) { g.fillStyle = 'rgba(92,100,66,0.24)'; g.fillRect(i * cw, j * rh, cw + 1, rh + 1); } // muschio
      }
      clouds(g, w, h, rnd, 16, (a) => css(color, 0.4, a), 24, 90);
      for (let i = 0; i < nx; i++) {
        const gr = g.createLinearGradient(i * cw, 0, (i + 1) * cw, 0);
        for (const [t, c] of [[0, 'rgba(20,8,4,0.66)'], [0.17, 'rgba(20,8,4,0.16)'], [0.45, 'rgba(255,236,214,0.16)'], [0.83, 'rgba(20,8,4,0.16)'], [1, 'rgba(20,8,4,0.66)']]) gr.addColorStop(t, c);
        g.fillStyle = gr; g.fillRect(i * cw, 0, cw, h);
      }
      g.strokeStyle = 'rgba(24,10,6,0.62)'; g.lineWidth = h * 0.013;
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { g.beginPath(); g.ellipse((i + 0.5) * cw, (j + 0.86) * rh, cw * 0.43, rh * 0.12, 0, 0, Math.PI); g.stroke(); }
      grain(16)(g, w, h, rnd);
    },
    height: (g, w, h) => {
      const cw = w / nx, rh = h / ny;
      for (let i = 0; i < nx; i++) { const gr = g.createLinearGradient(i * cw, 0, (i + 1) * cw, 0); for (const [t, c] of [[0, '#141414'], [0.2, '#8a8a8a'], [0.5, '#f4f4f4'], [0.8, '#8a8a8a'], [1, '#141414']]) gr.addColorStop(t, c); g.fillStyle = gr; g.fillRect(i * cw, 0, cw, h); }
      for (let j = 0; j < ny; j++) { const gr = g.createLinearGradient(0, j * rh, 0, (j + 1) * rh); gr.addColorStop(0, 'rgba(0,0,0,0.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, j * rh, w, rh); }
    },
  }),
  /** Intonaco o stucco liscio. */
  plaster: (color = 0xf0ece2, { rough = 0.92, key = 'plaster', size = 4 } = {}) => surface(`${key}:${color.toString(16)}`, {
    size, color, rough, bump: 0.18, px: 256, env: 0.55,
    draw: (g, w, h, rnd) => { clouds(g, w, h, rnd, 18, (a) => css(color, 0.78, a * 0.9), 30, 90); grain(8)(g, w, h, rnd); },
    height: (g, w, h, rnd) => grain(40)(g, w, h, rnd),
  }),
  /** Cemento a vista con i segni dei casseri e i fori dei tiranti. */
  concrete: (color = 0xb9b8b3, { size = 4.8, key = 'concrete', rough = 0.82 } = {}) => surface(`${key}:${color.toString(16)}`, {
    size, nx: 4, ny: 2, color, tone: 0.05, joint: 2, jointColor: css(color, 0.66, 0.6), rough, bump: 0.45, px: 512, env: 0.7,
    draw: (g, w, h, rnd) => {
      clouds(g, w, h, rnd, 34, (a) => css(color, 0.6, a * 1.1), 30, 130);
      grain(16)(g, w, h, rnd);
      for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) for (const [a, b] of [[0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]]) {
        g.fillStyle = css(color, 0.45, 0.8);
        g.beginPath(); g.arc(((i + a) * w) / 4, ((j + b) * h) / 2, 3.4, 0, 7); g.fill();
      }
    },
    height: (g, w, h, rnd) => grain(36)(g, w, h, rnd),
  }),
  /** Pannelli compositi d'alluminio (facciate moderne). */
  alu: (color = 0xd7dce0, { size = 3, nx = 2, ny = 4, rough = 0.36, metal = 0.55, env = 1.15, key = 'alu' } = {}) => surface(`${key}:${color.toString(16)}:${nx}:${ny}`, {
    size, nx, ny, color, tone: 0.03, joint: 3, jointColor: 'rgba(30,32,36,0.75)', rough, metal, bump: 0.4, px: 512, env,
  }),
  /** Doghe di legno (controsoffitti e rivestimenti): passo 12 cm con la fuga scura. */
  slats: (color = 0xb98a58, { size = 1.2, n = 10, vertical = false, key = 'slats', rough = 0.55 } = {}) => {
    const draw = (asH) => (g, w, h, rnd) => {
      g.fillStyle = asH ? '#101010' : css(color, 0.16);
      g.fillRect(0, 0, w, h);
      const s = h / n;
      for (let i = 0; i < n; i++) {
        const k = 0.86 + rnd() * 0.24;
        g.fillStyle = asH ? '#dcdcdc' : css(color, k);
        if (vertical) g.fillRect(i * s + s * 0.14, 0, s * 0.72, h); else g.fillRect(0, i * s + s * 0.14, w, s * 0.72);
        if (asH) continue;
        for (let f = 0; f < 16; f++) {
          g.strokeStyle = css(color, 0.55 + rnd() * 0.5, 0.16);
          g.lineWidth = 0.6 + rnd();
          const o = i * s + s * (0.16 + rnd() * 0.68);
          g.beginPath();
          if (vertical) { g.moveTo(o, 0); g.bezierCurveTo(o + 2, h * 0.3, o - 2, h * 0.6, o, h); } else { g.moveTo(0, o); g.bezierCurveTo(w * 0.3, o + 2, w * 0.6, o - 2, w, o); }
          g.stroke();
        }
      }
    };
    const k = `bm:${key}:${color.toString(16)}:${n}:${vertical ? 1 : 0}`;
    const d = pbrDetail();
    const p = { map: rep(canvasTexture(`${k}:c`, 512, draw(false), { srgb: true }), `${k}:c`, 1 / size), roughness: rough, envMapIntensity: 0.7 };
    if (d.bump) { p.bumpMap = rep(canvasTexture(`${k}:h`, 256, draw(true)), `${k}:h`, 1 / size); p.bumpScale = 1.2; }
    return new THREE.MeshStandardMaterial(p);
  },
  /** Moquette a quadrotti (sale d'imbarco, uffici). */
  carpet: (color = 0x3c4654, { size = 2, key = 'carpet' } = {}) => surface(`${key}:${color.toString(16)}`, {
    size, nx: 4, ny: 4, color, tone: 0.09, rough: 0.98, bump: 0.5, px: 256, env: 0.35, roughMap: false,
    draw: (g, w, h, rnd) => { speckle(g, w, h, rnd, 700, 1.5, [css(color, 1.5, 0.35), css(color, 0.5, 0.4)]); grain(26)(g, w, h, rnd); },
    height: (g, w, h, rnd) => grain(120)(g, w, h, rnd),
  }),
  /** Lastricato esterno (marciapiedi, piazzali pedonali). */
  pavers: (color = 0xb7b2a8, { size = 2.4, nx = 4, ny = 8, key = 'pavers' } = {}) => surface(`${key}:${color.toString(16)}:${nx}`, {
    size, nx, ny, brick: true, color, tone: 0.1, joint: 3, jointColor: css(color, 0.55, 0.8), rough: 0.84, bump: 0.7, px: 512, env: 0.7,
    draw: (g, w, h, rnd) => { clouds(g, w, h, rnd, 26, (a) => css(color, 0.55, a * 1.1), 20, 90); grain(22)(g, w, h, rnd); },
    height: (g, w, h, rnd) => grain(46)(g, w, h, rnd),
  }),
  /** Legno in pannelli grandi (boiserie, banconi). */
  panelWood: (color = 0x8c6239, { size = 2.4, nx = 2, ny = 2, rough = 0.42, key = 'pwood', coat = 0.35 } = {}) => surface(`${key}:${color.toString(16)}:${nx}:${ny}`, {
    size, nx, ny, color, tone: 0.06, joint: 1.6, jointColor: css(color, 0.35, 0.8), rough, bump: 0.25, coat, coatRough: 0.3, px: 512,
    draw: (g, w, h, rnd) => {
      for (let i = 0; i < 420; i++) {
        const y = rnd() * h, a = 0.06 + rnd() * 0.16;
        g.strokeStyle = css(color, rnd() < 0.6 ? 0.62 : 1.25, a);
        g.lineWidth = 0.5 + rnd() * 1.8;
        const o = (rnd() - 0.5) * 16;
        g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * 0.33, y + o, w * 0.66, y - o, w, y); g.stroke();
      }
    },
  }),
  /** Soffitto a cassettoni metallici microforati (bianco, chiaro). */
  ceiling: (color = 0xf1f2f0, { size = 1.2, key = 'ceil' } = {}) => surface(`${key}:${color.toString(16)}`, {
    size, nx: 2, ny: 2, color, joint: 3, jointColor: 'rgba(120,122,124,0.6)', rough: 0.8, bump: 0.3, px: 256, env: 0.45, roughMap: false,
    draw: (g, w, h) => { g.fillStyle = 'rgba(90,92,95,0.22)'; for (let y = 6; y < h; y += 10) for (let x = 6; x < w; x += 10) { g.beginPath(); g.arc(x, y, 1.5, 0, 7); g.fill(); } },
  }),
  /** Piazzale aeroportuale: lastroni di calcestruzzo da 7,5 m con giunti sigillati e macchie d'olio. */
  slab: (color = 0xa9aaa6, { size = 15, key = 'slab' } = {}) => surface(`${key}:${color.toString(16)}`, {
    size, nx: 2, ny: 2, color, tone: 0.07, joint: 2.6, jointColor: 'rgba(38,38,40,0.75)', rough: 0.88, bump: 0.5, px: 512, env: 0.45,
    draw: (g, w, h, rnd) => {
      clouds(g, w, h, rnd, 30, (a) => `rgba(50,48,44,${a * 0.9})`, 18, 90);
      clouds(g, w, h, rnd, 12, (a) => `rgba(255,255,255,${a})`, 30, 120);
      grain(20)(g, w, h, rnd);
      for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(20,20,22,${0.05 + rnd() * 0.12})`; g.beginPath(); g.ellipse(rnd() * w, rnd() * h, 3 + rnd() * 9, 2 + rnd() * 6, rnd() * 3, 0, 7); g.fill(); }
    },
    height: (g, w, h, rnd) => grain(40)(g, w, h, rnd),
  }),
  /** Asfalto (strade di servizio, vie di rullaggio, pista, parcheggi). */
  asphalt: (color = 0x44474b, { size = 9, key = 'asph' } = {}) => surface(`${key}:${color.toString(16)}`, {
    size, color, rough: 0.92, bump: 0.55, px: 512, env: 0.35,
    draw: (g, w, h, rnd) => {
      clouds(g, w, h, rnd, 26, (a) => `rgba(10,10,12,${a})`, 24, 120);
      clouds(g, w, h, rnd, 16, (a) => `rgba(190,190,186,${a * 0.6})`, 20, 90);
      speckle(g, w, h, rnd, 2600, 1.1, ['rgba(180,180,176,0.34)', 'rgba(20,20,22,0.5)', 'rgba(120,118,112,0.35)']);
      grain(24)(g, w, h, rnd);
    },
    height: (g, w, h, rnd) => { speckle(g, w, h, rnd, 1800, 1.2, ['#f4f4f4', '#707070']); grain(44)(g, w, h, rnd); },
  }),
  /** Prato rasato (campo di volo, aiuole). */
  turf: (color = 0x40702f, { size = 14, key = 'turf' } = {}) => surface(`${key}:${color.toString(16)}`, {
    size, color, rough: 1, px: 512, env: 0.25, roughMap: false,
    draw: (g, w, h, rnd) => {
      clouds(g, w, h, rnd, 40, (a) => `rgba(150,160,70,${a * 1.2})`, 16, 90);
      clouds(g, w, h, rnd, 34, (a) => `rgba(18,44,16,${a * 1.5})`, 14, 80);
      speckle(g, w, h, rnd, 5200, 1.5, ['rgba(140,175,84,0.3)', 'rgba(26,58,22,0.42)', 'rgba(96,130,56,0.35)']);
    },
  }),
  /** Vernice, plastica, laminato: superficie liscia senza disegno. */
  paint: (color, { rough = 0.4, metal = 0, coat = 0 } = {}) => (coat
    ? new THREE.MeshPhysicalMaterial({ color, roughness: rough, metalness: metal, clearcoat: coat, clearcoatRoughness: 0.12 })
    : new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal })),
  /** Luce: strisce LED, plafoniere, lampade (l'intensità la regola BigSite.glow, il bloom la fa brillare). */
  led: (color = 0xfff1dc, k = 1.25) => new THREE.MeshStandardMaterial({ color: 0x111111, emissive: color, emissiveIntensity: k, roughness: 0.6 }),
};

/* =====================================================================
   Vetro panoramico
   ===================================================================== */
/**
 * Vetro architettonico trasparente da entrambi i lati: si vede attraverso (opacity = velatura della lastra) e, più lo
 * si guarda di taglio, più riflette il cielo (Fresnel dell'environment map, non smorzato dalla trasparenza).
 * Niente `transmission`: costerebbe un disegno in più di tutta la scena.
 */
export function panoramicGlass({ tint = 0xbfd6dc, opacity = 0.13, rough = 0.04, reflect = 1.35 } = {}) {
  const m = new THREE.MeshPhysicalMaterial({
    color: tint, roughness: rough, metalness: 0, ior: 1.52, specularIntensity: 1, transparent: true, opacity,
    side: THREE.DoubleSide, depthWrite: false, premultipliedAlpha: true, envMapIntensity: 1.1,
  });
  m.forceSinglePass = true;
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <opaque_fragment>', `float gA = diffuseColor.a;
  vec3 gS = totalSpecular * ${reflect.toFixed(2)};
  outgoingLight = totalDiffuse * gA + gS + totalEmissiveRadiance;
  diffuseColor.a = clamp(gA + max(max(gS.r, gS.g), gS.b) * 0.42, 0.0, 0.94);
  #include <opaque_fragment>`)
      .replace('#include <fog_fragment>', `#ifdef USE_FOG
    #ifdef FOG_EXP2
      float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
    #else
      float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
    #endif
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor * gl_FragColor.a, fogFactor );
  #endif`)
      .replace('#include <premultiplied_alpha_fragment>', '');
  };
  m.customProgramCacheKey = () => `sfp-glass-${reflect.toFixed(2)}`;
  return m;
}

/** Vetro satinato (parapetti opachi, pareti dei bagni, sala VIP). */
export function frostedGlass(tint = 0xdfe9ec, opacity = 0.62) {
  return new THREE.MeshPhysicalMaterial({ color: tint, roughness: 0.55, metalness: 0, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, clearcoat: 0.4, clearcoatRoughness: 0.5 });
}

/* =====================================================================
   Pittogrammi e insegne
   ===================================================================== */
/** Pittogramma dentro un quadrato di lato s centrato in (cx, cy). */
export function pictogram(g, kind, cx, cy, s, color) {
  const u = s / 24;
  g.save();
  g.translate(cx - s / 2, cy - s / 2);
  g.scale(u, u);
  g.fillStyle = color;
  g.strokeStyle = color;
  g.lineWidth = 2.2;
  g.lineCap = g.lineJoin = 'round';
  const P = (d) => g.fill(new Path2D(d));
  const L = (d) => g.stroke(new Path2D(d));
  const planePath = 'M12 1.6c-.9 0-1.6 1-1.6 2.6v5L2 14.2v2.2l8.4-2.6v5.1l-2.6 1.9v1.6L12 21.2l4.2 1.2v-1.6l-2.6-1.9v-5.1l8.4 2.6v-2.2l-8.4-5v-5c0-1.600-.7-2.600-1.600-2.600z';
  switch (kind) {
    case 'plane': P(planePath); break;
    case 'depart': g.save(); g.translate(12, 11); g.rotate(1.05); g.translate(-12, -12); P(planePath); g.restore(); g.fillRect(2, 21.4, 20, 1.8); break;
    case 'arrive': g.save(); g.translate(12, 11); g.rotate(2.05); g.translate(-12, -12); P(planePath); g.restore(); g.fillRect(2, 21.4, 20, 1.8); break;
    case 'bag': P('M9 3h6a1.500 1.500 0 0 1 1.500 1.500V7H19a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h2.500V4.500A1.500 1.500 0 0 1 9 3zm.5 2v2h5V5z'); break;
    case 'ticket': P('M2 7h20v3.400a1.800 1.800 0 0 0 0 3.200V17H2v-3.400a1.800 1.800 0 0 0 0-3.200zm12.500 1.600v1.600h1.300V8.600zm0 3v1.600h1.300v-1.600zm0 2.900v1.500h1.300v-1.500z'); break;
    case 'taxi': P('M10 3h4l.7 2.500H17a2 2 0 0 1 1.900 1.400L20.400 11A2.500 2.500 0 0 1 22 13.300V19h-2.200v1.600a1.200 1.200 0 0 1-2.400 0V19H6.600v1.600a1.200 1.200 0 0 1-2.400 0V19H2v-5.700A2.500 2.500 0 0 1 3.600 11l1.500-4.100A2 2 0 0 1 7 5.500h2.300zM6.600 7.500 5.400 11h13.200l-1.200-3.500zM6 13.400a1.400 1.400 0 1 0 0 2.800 1.400 1.400 0 0 0 0-2.800zm12 0a1.400 1.400 0 1 0 0 2.800 1.400 1.400 0 0 0 0-2.800z'); break;
    case 'car': P('M7 5.500h10a2 2 0 0 1 1.900 1.400L20.400 11A2.500 2.500 0 0 1 22 13.300V19h-2.200v1.600a1.200 1.200 0 0 1-2.400 0V19H6.600v1.600a1.200 1.200 0 0 1-2.400 0V19H2v-5.700A2.500 2.500 0 0 1 3.600 11l1.500-4.100A2 2 0 0 1 7 5.500zm-.4 2L5.400 11h13.200l-1.200-3.500zM6 13.400a1.400 1.400 0 1 0 0 2.800 1.400 1.400 0 0 0 0-2.800zm12 0a1.400 1.400 0 1 0 0 2.800 1.400 1.400 0 0 0 0-2.800z'); break;
    case 'bus': P('M6 3h12a3 3 0 0 1 3 3v12h-2v2a1 1 0 0 1-2.500 0v-2h-9v2A1 1 0 0 1 5 20v-2H3V6a3 3 0 0 1 3-3zm-.8 3v6h13.600V6zM6.500 14a1.300 1.300 0 1 0 0 2.600 1.300 1.300 0 0 0 0-2.600zm11 0a1.300 1.300 0 1 0 0 2.600 1.300 1.300 0 0 0 0-2.600z'); break;
    case 'train': P('M7 2.500h10a3 3 0 0 1 3 3V16a3 3 0 0 1-2.500 3l2 3h-2.300l-1.700-2.500H8.500L6.800 22H4.500l2-3A3 3 0 0 1 4 16V5.500a3 3 0 0 1 3-3zM6 6v5h5V6zm7 0v5h5V6zM8 13.500a1.400 1.400 0 1 0 0 2.800 1.400 1.400 0 0 0 0-2.800zm8 0a1.400 1.400 0 1 0 0 2.800 1.400 1.400 0 0 0 0-2.800z'); break;
    case 'lift': g.strokeRect(3.500, 2.500, 17, 19); P('M12 5.500l3.600 4.500H8.400z'); P('M12 18.500l3.600-4.500H8.400z'); break;
    case 'escal': L('M3 20h4.500L17 7h4'); g.beginPath(); g.arc(9.200, 5.200, 2.200, 0, 7); g.fill(); L('M9.200 8.500v5.500'); break;
    case 'stairs': L('M3 21h4.500v-4.500H12V12h4.500V7.500H21V3'); break;
    case 'wc': g.beginPath(); g.arc(6.500, 4.500, 2.200, 0, 7); g.arc(17.500, 4.500, 2.200, 0, 7); g.fill(); P('M4 8h5v7H8v7H5v-7H4z'); P('M15.700 8h3.600l2.200 7.500h-2V22h-4v-6.500h-2z'); L('M12 3v18'); break;
    case 'food': P('M5 2h1.600v6H8V2h1.600v6H11V2h1.200v7a3 3 0 0 1-2.400 2.900V22H7.400V11.900A3 3 0 0 1 5 9z'); P('M16.500 2c2 1 3 4 3 7.500 0 2-.6 3.300-1.500 3.800V22h-2.300V2z'); break;
    case 'coffee': P('M3 8h14v6a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5z'); L('M17.500 9.500h1.500a2.500 2.500 0 0 1 0 5h-1.800'); L('M7 2.500v3M10.500 2.500v3M14 2.500v3'); g.fillRect(3, 20.500, 15, 1.700); break;
    case 'shop': P('M7 8V6a5 5 0 0 1 10 0v2h3l1.200 14H2.800L4 8zm2 0h6V6a3 3 0 0 0-6 0z'); break;
    case 'info': g.beginPath(); g.arc(12, 12, 10.500, 0, 7); g.lineWidth = 2; g.stroke(); g.beginPath(); g.arc(12, 6.800, 1.700, 0, 7); g.fill(); g.fillRect(10.700, 10, 2.600, 8.200); break;
    case 'security': P('M12 1.500 21 5v6c0 5.500-3.700 9.800-9 11.500C6.700 20.800 3 16.500 3 11V5zm-1.200 14.300 6.300-6.500-1.600-1.600-4.700 4.900-2.300-2.300-1.600 1.600z'); break;
    case 'passport': P('M5 1.500h12a2 2 0 0 1 2 2v17a2 2 0 0 1-2 2H5zm7 4.500a4.200 4.200 0 1 0 0 8.400A4.200 4.200 0 0 0 12 6zM8 17v1.700h8V17z'); break;
    case 'parking': g.fillRect(2, 2, 20, 20); g.fillStyle = '#ffffff'; g.font = '700 17px "Oswald", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('P', 12, 13); break;
    case 'exit': P('M3 2h11v3H6v14h8v3H3z'); P('M14 7l7 5-7 5v-3.500H9v-3h5z'); break;
    case 'left': L('M20 12H4M10 5.500 3.500 12l6.500 6.500'); break;
    case 'right': L('M4 12h16M14 5.500l6.500 6.500-6.500 6.500'); break;
    case 'up': L('M12 20V4M5.500 10 12 3.500 18.500 10'); break;
    case 'down': L('M12 4v16M5.500 14l6.500 6.500 6.500-6.500'); break;
    case 'doc': P('M5 1.500h9.500L20 7v15.500H5zm3 9V12h9v-1.500zm0 3.500v1.500h9V14zm0 3.500V19h6v-1.500z'); break;
    case 'health': P('M9.500 2h5v7.500H22v5h-7.500V22h-5v-7.500H2v-5h7.500z'); break;
    case 'shield': P('M12 1.500 21 5v6c0 5.500-3.700 9.800-9 11.500C6.700 20.800 3 16.500 3 11V5z'); break;
    case 'crown': P('M3 7l4.500 4L12 4l4.500 7L21 7l-1.800 12H4.800z'); break;
    case 'star': P('M12 2l3 6.700 7.200.8-5.400 4.900 1.500 7.200L12 17.900 5.700 21.600l1.500-7.200L1.800 9.500 9 8.700z'); break;
    default: g.beginPath(); g.arc(12, 12, 5, 0, 7); g.fill();
  }
  g.restore();
}

/** Rettangolo con angoli arrotondati (tracciato). */
export function rr(g, x, y, w, h, r) {
  const k = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + k, y);
  g.arcTo(x + w, y, x + w, y + h, k);
  g.arcTo(x + w, y + h, x, y + h, k);
  g.arcTo(x, y + h, x, y, k);
  g.arcTo(x, y, x + w, y, k);
  g.closePath();
}

/** Testo su una riga, rimpicciolito se non ci sta. */
export function fitText(g, text, x, y, max, size, { weight = 600, font = '"Oswald", "Arial Narrow", sans-serif', align = 'left', color = '#fff', base = 'middle' } = {}) {
  let s = size;
  g.textAlign = align;
  g.textBaseline = base;
  g.fillStyle = color;
  do { g.font = `${weight} ${s}px ${font}`; if (g.measureText(text).width <= max || s < 8) break; s *= 0.94; } while (s > 8);
  g.fillText(text, x, y);
  return Math.min(max, g.measureText(text).width);
}

export class SignAtlas {
  constructor(size = 2048) {
    this.size = size;
    this.pages = [];
    this.cache = new Map();
  }

  page() {
    const c = document.createElement('canvas');
    c.width = c.height = this.size;
    const g = c.getContext('2d');
    g.fillStyle = '#0c0e12';
    g.fillRect(0, 0, this.size, this.size);
    const p = { c, g, x: 0, y: 0, rowH: 0, pos: [], uv: [], nor: [], idx: [] };
    this.pages.push(p);
    return p;
  }

  /** Riserva w × h pixel e li disegna: draw(g, w, h). key = riusa la stessa insegna. */
  area(w, h, draw, key = null) {
    if (key && this.cache.has(key)) return this.cache.get(key);
    w = Math.min(this.size, Math.ceil(w));
    h = Math.min(this.size, Math.ceil(h));
    let p = this.pages[this.pages.length - 1] || this.page();
    if (p.x + w > this.size) { p.x = 0; p.y += p.rowH + 2; p.rowH = 0; }
    if (p.y + h > this.size) p = this.page();
    const r = { p, x: p.x, y: p.y, w, h };
    p.g.save();
    p.g.beginPath();
    p.g.rect(r.x, r.y, w, h);
    p.g.clip();
    p.g.translate(r.x, r.y);
    draw(p.g, w, h);
    p.g.restore();
    p.x += w + 2;
    p.rowH = Math.max(p.rowH, h);
    if (key) this.cache.set(key, r);
    return r;
  }

  /** Pannello di w × h metri centrato in (x, y, z), rivolto verso ry (0 = verso +Z). */
  quad(r, w, h, x, y, z, ry = 0) {
    const p = r.p, n = p.pos.length / 3, S = this.size;
    const c = Math.cos(ry), s = Math.sin(ry), e = 0.5;
    const u0 = (r.x + e) / S, u1 = (r.x + r.w - e) / S, v1 = 1 - (r.y + e) / S, v0 = 1 - (r.y + r.h - e) / S;
    for (const [dx, dy, u, v] of [[-w / 2, -h / 2, u0, v0], [w / 2, -h / 2, u1, v0], [w / 2, h / 2, u1, v1], [-w / 2, h / 2, u0, v1]]) {
      p.pos.push(x + dx * c, y + dy, z - dx * s);
      p.uv.push(u, v);
      p.nor.push(s, 0, c);
    }
    p.idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    return this;
  }

  /** Mesh delle insegne (una per pagina). */
  build(parent) {
    const out = [];
    for (const p of this.pages) {
      if (!p.idx.length) continue;
      const t = new THREE.CanvasTexture(p.c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      t.userData.sign = true; // insegna luminosa: di sera brilla col bloom (graphics-quality.js)
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(p.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(p.nor, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(p.uv, 2));
      geo.setIndex(p.idx);
      geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
      parent.add(m);
      out.push(m);
    }
    return out;
  }
}

/**
 * Insegna direzionale: segmenti { icon, text, sub?, arrow? } affiancati su fondo scuro (pittogrammi gialli, testo
 * bianco), come negli aeroporti veri. Ritorna la funzione di disegno per SignAtlas.area.
 */
export function wayfinding(items, { bg = '#15181d', fg = '#ffffff', ic = '#ffc72e' } = {}) {
  return (g, w, h) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    const cell = w / items.length;
    items.forEach((it, i) => {
      const x = i * cell, s = h * 0.6, pad = h * 0.18;
      let l = x + pad, r = x + cell - pad;
      if (it.arrow === 'left' || it.arrow === 'up' || it.arrow === 'down') { pictogram(g, it.arrow, l + s * 0.4, h / 2, s * 0.8, ic); l += s * 0.95; }
      if (it.arrow === 'right') { pictogram(g, 'right', r - s * 0.4, h / 2, s * 0.8, ic); r -= s * 0.95; }
      if (it.badge) {
        g.fillStyle = ic; rr(g, l, h / 2 - s / 2, s * (it.badge.length > 2 ? 1.7 : 1.15), s, s * 0.14); g.fill();
        fitText(g, it.badge, l + s * (it.badge.length > 2 ? 0.85 : 0.575), h / 2 + h * 0.02, s * 1.5, s * 0.72, { align: 'center', color: '#15181d', weight: 700 });
        l += s * (it.badge.length > 2 ? 1.95 : 1.4);
      }
      if (it.icon) { pictogram(g, it.icon, l + s / 2, h / 2, s, ic); l += s * 1.25; }
      if (it.text) {
        if (it.sub) {
          fitText(g, tr(it.text), l, h * 0.36, r - l, h * 0.38, { color: fg });
          fitText(g, tr(it.sub), l, h * 0.74, r - l, h * 0.23, { color: 'rgba(255,255,255,0.72)', weight: 500, font: '"Inter", sans-serif' });
        } else fitText(g, tr(it.text), l, h / 2 + h * 0.02, r - l, h * 0.42, { color: fg });
      }
      if (i) { g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(x, h * 0.2, 2, h * 0.6); }
    });
  };
}

/** Insegna di un negozio: nome grande nel suo colore, sottotitolo facoltativo, filo luminoso attorno. */
export function shopSign(text, { bg = '#101216', fg = '#ffffff', sub = '', icon = null, ic = null, font, weight = 600 } = {}) {
  return (g, w, h) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    let l = h * 0.3;
    const align = icon ? 'left' : 'center';
    if (icon) { pictogram(g, icon, l + h * 0.28, h / 2, h * 0.56, ic || fg); l += h * 0.8; }
    const cx = icon ? l : w / 2, max = icon ? w - l - h * 0.3 : w - h * 0.6;
    const o = { color: fg, align, weight, ...(font ? { font } : {}) };
    if (sub) {
      fitText(g, tr(text), cx, h * 0.4, max, h * 0.46, o);
      fitText(g, tr(sub), cx, h * 0.76, max, h * 0.19, { ...o, weight: 500, font: '"Inter", sans-serif' });
    } else fitText(g, tr(text), cx, h * 0.53, max, h * 0.56, o);
  };
}

/** Generatore deterministico per gli arredi di un luogo. */
export const siteRng = (seed) => prng(seed);
