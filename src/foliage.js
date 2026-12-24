// Fogliame delle grandi strutture: foglie vere (lama piegata con la nervatura), non palle di verde.
// - leafMaterial(): un solo materiale per tutte le piante di un sito, foglia disegnata su canvas, visibile dalle due facce.
//   Le normali seguono la chioma, così il volume resta morbido e le foglie viste da dietro non diventano nere.
// - leafCloud(rn, n, place, opts): n foglie posate da place(i) → { p: [x, y, z], o: [verso x, y, z] }.
// - pottedPlant(kind, rn, h): piante in vaso 'ficus', 'kentia', 'sansevieria' → { leaves, stems }, base sul bordo del vaso.
// - hedgeCloud(rn, w, h, d): siepe squadrata.
// - treeCrown(v): chioma di un albero di città (tre varianti già pronte da scalare); cypressCrown(v): cipresso di 8 m.
// - leafCushion(rn, r, h) e blossoms(list): aiuola bombata e corolle a cinque petali.
// - hedgeMaterial() e hedgeFringe(rn, w, h, d): siepe lunga: parete di foglie con rilievo e foglie che sporgono dagli spigoli.
import * as THREE from 'three';
import { canvasTexture, pbrDetail, prng } from './pbrtex.js';

const UP = new THREE.Vector3(0, 1, 0);

// Un solo disegno per foglie e nuclei: la foglia in basso a sinistra (LEAF_U × LEAF_V), la parete di foglie in ombra nel resto (da WALL in su)
const LEAF_U = 0.125, LEAF_V = 0.25, WALL = 0.25;

/** Foglia: verde più chiaro al centro, nervature, bordo scuro (u = larghezza, v = lunghezza); accanto, il fitto delle chiome. */
function leafMap() {
  return canvasTexture('foliage-leaf', 512, (g, W, H) => {
    g.fillStyle = '#35602e';
    g.fillRect(0, 0, W, H);
    g.save();
    g.beginPath(); g.rect(W * WALL, 0, W * (1 - WALL), H * (1 - WALL)); g.clip();
    g.translate(W * WALL, 0);
    wallOfLeaves(false)(g, W * (1 - WALL), H * (1 - WALL));
    g.fillStyle = 'rgba(12,28,10,0.4)';
    g.fillRect(0, 0, W, H);
    g.restore();
    const w = W * LEAF_U, h = H * LEAF_V;
    g.translate(0, H - h);
    const lg = g.createLinearGradient(0, 0, w, 0);
    lg.addColorStop(0, '#2f5a2c'); lg.addColorStop(0.42, '#4f8a43'); lg.addColorStop(0.5, '#79a95e'); lg.addColorStop(0.58, '#4a843f'); lg.addColorStop(1, '#2a5228');
    g.fillStyle = lg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(186,214,140,0.5)';
    g.lineWidth = 1;
    for (let y = 0; y < h * 1.2; y += h / 11) for (const e of [-1, 1]) { g.beginPath(); g.moveTo(w / 2, y + h * 0.16); g.lineTo(w / 2 + (e * w) / 2, y); g.stroke(); }
    g.fillStyle = 'rgba(214,232,168,0.75)';
    g.fillRect(w / 2 - 1.2, 0, 2.4, h);
    // Punta appena più chiara
    const tg = g.createLinearGradient(0, 0, 0, h);
    tg.addColorStop(0, 'rgba(196,220,130,0.32)'); tg.addColorStop(0.4, 'rgba(196,220,130,0)');
    g.fillStyle = tg;
    g.fillRect(0, 0, w, h);
    g.setTransform(1, 0, 0, 1, 0, 0);
  }, { srgb: true });
}

/** Materiale delle foglie. color = tinta che moltiplica il disegno. */
export function leafMaterial(color = 0xffffff, rough = 0.78) {
  const m = new THREE.MeshStandardMaterial({ color, map: leafMap(), roughness: rough, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.75 });
  m.onBeforeCompile = (sh) => {
    // Niente inversione della normale sul retro: la chioma si illumina come un volume
    const chunk = THREE.ShaderChunk.normal_fragment_begin.replace(/float faceDirection = [^;]+;/, 'float faceDirection = 1.0;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', chunk);
  };
  m.customProgramCacheKey = () => 'sfp-leaf';
  return m;
}

/** Parete di foglie fitte (1,1 m per lato, si ripete senza giunte): dal buio di sotto alle foglie chiare di sopra. */
function wallOfLeaves(grey) {
  return (g, w, h) => {
    const rn = prng(7071), N = 1500;
    g.fillStyle = grey ? '#050505' : '#263f1c';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < N; i++) {
      const t = i / N, x = rn() * w, y = rn() * h, a = 1.57 + (rn() - 0.5) * 2.5, l = w * (0.03 + rn() * 0.018), b = l * (0.24 + rn() * 0.08), v = rn();
      const k = grey ? Math.round(40 + 200 * t) : 0, c = grey ? `rgb(${k},${k},${k})` : `rgb(${Math.round(42 + 56 * t + v * 20)},${Math.round(76 + 78 * t + v * 22)},${Math.round(34 + 38 * t + v * 10)})`;
      for (const ox of [0, -w, w]) for (const oy of [0, -h, h]) {
        if (x + ox < -l || x + ox > w + l || y + oy < -l || y + oy > h + l) continue;
        g.save();
        g.translate(x + ox, y + oy);
        g.rotate(a);
        g.fillStyle = c;
        g.beginPath(); g.moveTo(-l / 2, 0); g.quadraticCurveTo(0, -b * 1.5, l / 2, 0); g.quadraticCurveTo(0, b * 1.5, -l / 2, 0); g.fill();
        g.strokeStyle = grey ? `rgba(255,255,255,${0.25 * t})` : `rgba(190,216,150,${0.12 + 0.3 * t})`;
        g.lineWidth = 1;
        g.beginPath(); g.moveTo(-l * 0.42, 0); g.lineTo(l * 0.42, 0); g.stroke();
        g.restore();
      }
    }
  };
}

/** Materiale delle siepi squadrate lunghe (UV in metri). */
export function hedgeMaterial() {
  const d = pbrDetail();
  const set = (key, grey) => { const t = canvasTexture(key, 512, wallOfLeaves(grey), { srgb: !grey }); t.repeat.set(1 / 1.1, 1 / 1.1); if (t.anisotropy !== d.aniso) { t.anisotropy = d.aniso; t.needsUpdate = true; } return t; };
  const m = new THREE.MeshStandardMaterial({ map: set('foliage-hedge', false), roughness: 0.86, metalness: 0, envMapIntensity: 0.6 });
  if (d.bump) { m.bumpMap = set('foliage-hedge-h', true); m.bumpScale = 2.2; }
  return m;
}

/** Accumula lame e nastri in una sola geometria. */
class Leaves {
  constructor() { this.p = []; this.n = []; this.u = []; this.i = []; }

  /** Vertice di foglia: (u, v) da 0 a 1 sulla foglia; con wall = true sulla parete di foglie. */
  vert(p, n, u, v, wall = false) {
    this.p.push(p.x, p.y, p.z);
    this.n.push(n.x, n.y, n.z);
    if (wall) this.u.push(WALL + u * (1 - WALL), WALL + v * (1 - WALL)); else this.u.push(u * LEAF_U, v * LEAF_V);
    return this.p.length / 3 - 1;
  }

  /** Lama piegata: base b, direzione d, lunghezza l, larghezza w, normale di luce no, droop = quanto la punta cade. */
  blade(b, d, l, w, no, droop = 0.2, fold = 0.18, u0 = 0, u1 = 1) {
    const side = new THREE.Vector3().crossVectors(d, no);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    const top = new THREE.Vector3().crossVectors(side, d).normalize();
    const at = (t, s, lift) => b.clone().addScaledVector(d, l * t).addScaledVector(side, s * w * 0.5).addScaledVector(top, lift * w).addScaledVector(UP, -droop * l * t * t);
    const a = this.vert(b, no, 0.5, 0), L = this.vert(at(0.42, -1, fold), no, u0, 0.42), M = this.vert(at(0.42, 0, 0), no, 0.5, 0.42), R = this.vert(at(0.42, 1, fold), no, u1, 0.42), T = this.vert(at(1, 0, 0), no, 0.5, 1);
    this.i.push(a, R, M, a, M, L, M, R, T, M, T, L);
  }

  /** Nastro lungo (foglia di palma, sansevieria): punti della nervatura e larghezza a ogni punto. */
  strip(pts, widths, side, no, fold = 0.12) {
    let prev = null;
    pts.forEach((p, k) => {
      const t = k / (pts.length - 1), w = widths[k], n = no.clone();
      const row = [this.vert(p.clone().addScaledVector(side, -w / 2).addScaledVector(n, fold * w), n, 0, t), this.vert(p, n, 0.5, t), this.vert(p.clone().addScaledVector(side, w / 2).addScaledVector(n, fold * w), n, 1, t)];
      if (prev) for (const j of [0, 1]) this.i.push(prev[j], prev[j + 1], row[j + 1], prev[j], row[j + 1], row[j]);
      prev = row;
    });
  }

  /** Nucleo che riempie la chioma: icosaedro schiacciato, ogni faccia con un ritaglio diverso della parete di foglie (size = metri per unità). */
  core(cx, cy, cz, rx, ry, rz, rn, detail = 1, size = 1) {
    const g = new THREE.IcosahedronGeometry(1, detail), a = g.attributes.position, base = this.p.length / 3, v = new THREE.Vector3(), memo = new Map();
    const cut = Math.min(0.25, 0.3 * Math.max(rx, ry, rz) * size);
    for (let i = 0; i < a.count; i++) {
      v.fromBufferAttribute(a, i);
      const key = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
      if (!memo.has(key)) memo.set(key, 0.86 + rn() * 0.26);
      const q = memo.get(key), n = v.clone().normalize(), f = Math.floor(i / 3), t = f * 2.399 + (i % 3) * 2.0944;
      this.vert(new THREE.Vector3(cx + v.x * rx * q, cy + v.y * ry * q, cz + v.z * rz * q), n, 0.5 + 0.23 * Math.cos(f * 1.7) + Math.cos(t) * cut, 0.5 + 0.23 * Math.sin(f * 2.3) + Math.sin(t) * cut, true);
      this.i.push(base + i);
    }
    g.dispose();
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setIndex(this.i);
    return g;
  }
}

/** Gambi sottili a tre facce lungo una lista di punti. */
function stemInto(pos, idx, pts, r0, r1) {
  const seg = 5, dir = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  const base = pos.length / 3;
  pts.forEach((p, k) => {
    dir.subVectors(pts[Math.min(pts.length - 1, k + 1)], pts[Math.max(0, k - 1)]).normalize();
    a.crossVectors(dir, Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : UP).normalize();
    b.crossVectors(dir, a);
    const r = r0 + ((r1 - r0) * k) / (pts.length - 1);
    for (let s = 0; s < seg; s++) { const t = (s / seg) * Math.PI * 2; pos.push(p.x + (a.x * Math.cos(t) + b.x * Math.sin(t)) * r, p.y + (a.y * Math.cos(t) + b.y * Math.sin(t)) * r, p.z + (a.z * Math.cos(t) + b.z * Math.sin(t)) * r); }
    if (k) for (let s = 0; s < seg; s++) { const q = base + (k - 1) * seg, n = (s + 1) % seg; idx.push(q + s, q + seg + s, q + n, q + n, q + seg + s, q + seg + n); }
  });
}
function stemGeometry(list) {
  const pos = [], idx = [];
  for (const [pts, r0, r1] of list) stemInto(pos, idx, pts, r0, r1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Nuvola di foglie: place(i) dà punto e verso; le foglie pendono un poco verso il basso. */
export function leafCloud(rn, n, place, { l = 0.16, w = 0.07, droop = 0.25, hang = 0.35, cores = [], size = 1 } = {}) {
  const L = new Leaves();
  for (const [x, y, z, a, b, c] of cores) L.core(x, y, z, a, b, c, rn, 1, size);
  for (let i = 0; i < n; i++) {
    const { p, o } = place(i), out = new THREE.Vector3(...o).normalize();
    const d = out.clone().add(new THREE.Vector3((rn() - 0.5) * 1.3, (rn() - 0.5) * 1.1 - hang, (rn() - 0.5) * 1.3)).normalize();
    const no = out.clone().multiplyScalar(0.8).add(UP.clone().multiplyScalar(0.45)).normalize(), k = 0.72 + rn() * 0.56;
    L.blade(new THREE.Vector3(...p), d, l * k, w * k, no, droop);
  }
  return L.geometry();
}

/** Punto a caso sull'ellissoide (più vicino alla superficie che al centro). */
export function onEllipsoid(rn, cx, cy, cz, rx, ry, rz, inner = 0.72) {
  const u = rn() * 2 - 1, a = rn() * Math.PI * 2, s = Math.sqrt(1 - u * u), k = inner + (1 - inner) * rn(), o = [Math.cos(a) * s, u, Math.sin(a) * s];
  return { p: [cx + o[0] * rx * k, cy + o[1] * ry * k, cz + o[2] * rz * k], o: [o[0] / rx, o[1] / ry, o[2] / rz] };
}

/** Pianta in vaso: base a y = 0 (terriccio), altezza h. */
export function pottedPlant(kind, rn, h, dense = 1) {
  if (kind === 'sansevieria') {
    const L = new Leaves(), n = Math.round(20 * dense) + 4;
    for (let i = 0; i < n; i++) {
      const a = i * 2.399, r = 0.03 + 0.14 * Math.sqrt(i / n), t = 0.1 + r * 1.3, l = h * (1 - (i / n) * 0.5) * (0.85 + rn() * 0.2), wd = 0.055 + rn() * 0.02;
      const out = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), side = new THREE.Vector3(Math.cos(a + 0.5), 0, -Math.sin(a + 0.5)), pts = [];
      for (let k = 0; k <= 4; k++) { const q = k / 4; pts.push(new THREE.Vector3(out.x * (r + t * l * q * q), l * q, out.z * (r + t * l * q * q))); }
      L.strip(pts, [wd * 0.7, wd, wd, wd * 0.72, 0.004], side, out.clone().multiplyScalar(0.8).addScaledVector(UP, 0.5).normalize());
    }
    return { leaves: L.geometry(), stems: null };
  }
  if (kind === 'kentia') {
    const L = new Leaves(), stems = [], n = 10;
    for (let i = 0; i < n; i++) {
      const a = i * 2.399 + rn() * 0.3, k = i / n, reach = h * (0.2 + 0.4 * k + rn() * 0.05), rise = h * (1.02 - 0.42 * k * k), pts = [];
      const o = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), side = new THREE.Vector3(o.z, 0, -o.x);
      for (let q = 0; q <= 9; q++) { const t = q / 9; pts.push(new THREE.Vector3(o.x * (0.05 + reach * t ** 1.7), rise * (1.32 * t - 0.42 * t ** 3.2) + 0.02, o.z * (0.05 + reach * t ** 1.7))); }
      stems.push([pts, 0.013, 0.003]);
      const m = Math.round(15 * dense) + 3;
      for (let j = 0; j < m; j++) {
        const t = 0.4 + (0.6 * j) / m, f = t * 9, q = Math.min(8, Math.floor(f)), p = pts[q].clone().lerp(pts[q + 1], f - q), dir = pts[q + 1].clone().sub(pts[q]).normalize();
        const len = h * 0.23 * Math.sin(Math.PI * (0.16 + 0.74 * ((t - 0.4) / 0.6))) + 0.05;
        for (const e of [-1, 1]) {
          const d = side.clone().multiplyScalar(e * 0.8).addScaledVector(dir, 0.62).normalize();
          L.blade(p, d, len, 0.034 + h * 0.009, side.clone().multiplyScalar(e * 0.2).addScaledVector(UP, 1).addScaledVector(o, 0.25).normalize(), 0.42 + rn() * 0.2, 0.2);
        }
      }
      L.blade(pts[9], pts[9].clone().sub(pts[8]).normalize(), 0.14, 0.03, UP, 0.4);
    }
    return { leaves: L.geometry(), stems: stemGeometry(stems) };
  }
  // Ficus: tre fusti intrecciati e chioma a uovo
  const ry = Math.min(0.62, h * 0.32), rx = ry * 0.86, cy = h - ry, stems = [];
  for (let i = 0; i < 3; i++) {
    const pts = [], a0 = i * 2.09;
    for (let k = 0; k <= 8; k++) { const t = k / 8, a = a0 + t * 5.4; pts.push(new THREE.Vector3(Math.sin(a) * 0.038, t * (cy - ry * 0.35), Math.cos(a) * 0.038)); }
    stems.push([pts, 0.024, 0.017]);
    const top = pts[8], b = a0 + 1.2;
    stems.push([[top, new THREE.Vector3(Math.sin(b) * rx * 0.4, cy, Math.cos(b) * rx * 0.4), new THREE.Vector3(Math.sin(b) * rx * 0.72, cy + ry * 0.42, Math.cos(b) * rx * 0.72)], 0.013, 0.005]);
  }
  const n = Math.round(230 * dense);
  const leaves = leafCloud(rn, n, () => onEllipsoid(rn, 0, cy, 0, rx, ry, rx, 0.55), { l: 0.15, w: 0.068, cores: [[0, cy, 0, rx * 0.62, ry * 0.66, rx * 0.62]] });
  return { leaves, stems: stemGeometry(stems) };
}

const CROWNS = new Map();
/** Chioma di un albero di città: grappoli di foglie attorno a nuclei scuri. Raggio 1, altezza 1,8, base in y = 0 (una copia da scalare). */
export function treeCrown(v, dense = 1) {
  const key = `${v % 3}|${dense}`;
  if (!CROWNS.has(key)) {
    const rn = prng(911 + (v % 3) * 37), N = 11, C = [];
    for (let i = 0; i < N; i++) {
      const a = i * 2.399 + v, k = i / (N - 1), R = 0.72 * Math.sin(Math.PI * (0.18 + k * 0.74)), q = 0.4 + rn() * 0.14;
      C.push([Math.sin(a) * R, 0.36 + k * 1.1, Math.cos(a) * R, q, q * 0.8, q]);
    }
    const hidden = (p, j) => C.some((c, i) => i !== j && ((p[0] - c[0]) / c[3]) ** 2 + ((p[1] - c[1]) / c[4]) ** 2 + ((p[2] - c[2]) / c[5]) ** 2 < 0.7);
    CROWNS.set(key, leafCloud(rn, Math.round(980 * dense), () => {
      for (let t = 0; ; t++) { const j = Math.floor(rn() * N), e = onEllipsoid(rn, ...C[j], 0.9); if (t > 6 || !hidden(e.p, j)) return e; }
    }, { l: 0.17, w: 0.1, droop: 0.2, hang: 0.25, size: 2, cores: C.map((c) => [c[0], c[1], c[2], c[3] * 0.88, c[4] * 0.88, c[5] * 0.88]) }));
  }
  return CROWNS.get(key).clone();
}

/** Cipresso: chioma a fiamma con i ciuffi rivolti in su, alta 8 m e larga 1,7, base in y = 0. */
export function cypressCrown(v, dense = 1) {
  const rn = prng(1637 + v * 53), H = 8, R = 0.84, lean = v * 1.9;
  const at = (t) => R * Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.85)) ** 0.7 * (1 - t * 0.38);
  const cores = [0.1, 0.24, 0.39, 0.54, 0.69, 0.83].map((t, i) => [Math.sin(lean + i * 2.4) * 0.05, t * H, Math.cos(lean + i * 2.4) * 0.05, at(t) * 0.84, H * 0.135, at(t) * 0.84]);
  return leafCloud(rn, Math.round(760 * dense) + 60, () => {
    const t = Math.pow(rn(), 0.86), a = rn() * Math.PI * 2, r = at(t) * (0.8 + rn() * 0.2) * (1 + 0.1 * Math.sin(a * 3 + t * 9 + lean));
    return { p: [Math.cos(a) * r, t * H * 0.97, Math.sin(a) * r], o: [Math.cos(a), 0.9, Math.sin(a)] };
  }, { l: 0.44, w: 0.15, droop: -0.12, hang: -0.8, size: 1.6, cores });
}

/** Aiuola bombata: cuscino di foglie di raggio r e altezza h, base in y = 0. */
export function leafCushion(rn, r, h, dense = 1) {
  return leafCloud(rn, Math.round((60 + 330 * r * r) * dense) + 24, () => {
    const a = rn() * Math.PI * 2, q = Math.sqrt(rn()), y = Math.sqrt(1 - q * q * 0.94);
    return { p: [Math.cos(a) * r * q, h * y * (0.84 + rn() * 0.2), Math.sin(a) * r * q], o: [Math.cos(a) * q, 0.9 * y + 0.3, Math.sin(a) * q] };
  }, { l: 0.13, w: 0.066, droop: 0.15, hang: 0.1, cores: [[0, h * 0.1, 0, r * 0.92, h * 0.72, r * 0.92]] });
}

/**
 * Fiori: list = [[x, y, z, raggio, verso x, verso z], …] → { petals, hearts }: corolle a cinque petali piegate a coppa e
 * bottoni centrali, una geometria sola per tutti (il verso inclina il fiore dove guarda la chioma).
 */
export function blossoms(list) {
  const P = { p: [], n: [], i: [] }, H = { p: [], n: [], i: [] }, up = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), v = new THREE.Vector3(), n = new THREE.Vector3();
  const put = (o, x, y, z, r, t, k, lift, lean) => { // punto a distanza k·r e altezza lift·r nel piano del fiore
    v.copy(a).multiplyScalar(Math.cos(t)).addScaledVector(b, Math.sin(t));
    n.copy(up).addScaledVector(v, lean).normalize();
    o.p.push(x + v.x * k * r + up.x * lift * r, y + v.y * k * r + up.y * lift * r, z + v.z * k * r + up.z * lift * r);
    o.n.push(n.x, n.y, n.z);
    return o.p.length / 3 - 1;
  };
  list.forEach(([x, y, z, r, ox = 0, oz = 0], j) => {
    up.set(ox, 1, oz).normalize();
    a.set(0, 0, 1).cross(up).normalize();
    b.crossVectors(up, a);
    for (let k = 0; k < 5; k++) {
      const t = j * 1.7 + k * Math.PI * 0.4, c = put(P, x, y, z, r, t, 0.05, 0, 0), l = put(P, x, y, z, r, t - 0.52, 0.72, 0.2, -0.3), e = put(P, x, y, z, r, t, 1, 0.26, 0.2), q = put(P, x, y, z, r, t + 0.52, 0.72, 0.2, -0.3);
      P.i.push(c, e, l, c, q, e);
    }
    const top = put(H, x, y, z, r, 0, 0, 0.26, 0), ring = [0, 1, 2, 3, 4].map((k) => put(H, x, y, z, r, k * Math.PI * 0.4, 0.24, 0.06, 0.9));
    for (let k = 0; k < 5; k++) H.i.push(top, ring[(k + 1) % 5], ring[k]);
  });
  const make = (o) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((o.p.length / 3) * 2), 2));
    g.setIndex(o.i);
    return g;
  };
  return { petals: make(P), hearts: make(H) };
}

/** Foglie che sporgono dagli spigoli alti e dalle facce di una siepe lunga w × h × d (base in y = 0, centrata in x e z). */
export function hedgeFringe(rn, w, h, d, dense = 1) {
  const long = w >= d, W = long ? w : d, D = long ? d : w, n = Math.round(W * 34 * dense);
  const at = (u, y, v, o) => (long ? { p: [u, y, v], o } : { p: [v, y, u], o: [o[2], o[1], o[0]] });
  return leafCloud(rn, n, () => {
    const u = (rn() - 0.5) * W, e = rn() < 0.5 ? -1 : 1, q = rn();
    if (q < 0.5) return at(u, h * (0.97 + rn() * 0.04), e * D * (0.44 + rn() * 0.07), [(rn() - 0.5) * 0.8, 0.9, e * 0.8]);
    if (q < 0.72) return at(u, h, (rn() - 0.5) * D, [(rn() - 0.5) * 0.9, 1, (rn() - 0.5) * 0.9]);
    if (q < 0.95) return at(u, h * (0.12 + rn() * 0.85), e * D * 0.5, [(rn() - 0.5) * 0.8, 0.3, e]);
    return at(e * W * 0.5, h * (0.15 + rn() * 0.84), (rn() - 0.5) * D, [e, 0.3, (rn() - 0.5) * 0.8]);
  }, { l: 0.085, w: 0.046, droop: 0.12, hang: 0.05 });
}

/** Siepe squadrata w × h × d con la base in y = 0, centrata in x e z. */
export function hedgeCloud(rn, w, h, d, dense = 1) {
  const cores = [], m = Math.max(1, Math.round(w / 0.42));
  for (let i = 0; i < m; i++) cores.push([-w / 2 + (w * (i + 0.5)) / m, h * 0.46, 0, (w / m) * 0.66, h * 0.5, d * 0.5]);
  const top = w * d, front = w * h, side = d * h, tot = top + 2 * front + 2 * side, n = Math.round(tot * 150 * dense);
  return leafCloud(rn, n, () => {
    let q = rn() * tot;
    const a = rn() - 0.5, b = rn();
    if ((q -= top) < 0) return { p: [a * w, h * 0.96, (b - 0.5) * d], o: [0, 1, 0] };
    if ((q -= 2 * front) < 0) { const e = rn() < 0.5 ? -1 : 1; return { p: [a * w, b * h, e * d * 0.48], o: [0, 0.15, e] }; }
    const e = rn() < 0.5 ? -1 : 1;
    return { p: [e * w * 0.49, b * h, a * d], o: [e, 0.15, 0] };
  }, { l: 0.085, w: 0.045, droop: 0.1, hang: 0.05, cores });
}
