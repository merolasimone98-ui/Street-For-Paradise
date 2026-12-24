// Architettura classica e gotica in pezzi veri: muri con aperture (arco a tutto sesto, acuto, ribassato, architravato),
// mostre e davanzali, cornici sagomate con dentelli, lesene, colonne con base, entasi e capitello (tuscanico, ionico,
// corinzio), pilastri a fascio, balaustre, timpani, volte a botte con cassettoni e volte a crociera con i costoloni.
// Il kit non crea mesh: ogni pezzo passa da put(materiale, geometria, x, y, z, rx, ry, rz, opzioni), così lo stesso codice
// serve ai grandi edifici in città (BigSite.add) e agli interni delle basiliche (PbrBatch.add), uniti per materiale.
// Convenzione: la faccia in vista dei muri guarda verso −Z; C.at(x, y, z, ry) dà lo stesso kit spostato e girato.
import * as THREE from 'three';
import { softBox } from './pbrtex.js';

/** Contorno di un'apertura larga w e alta h (fino in cima) con la base in y: 'round', 'pointed', 'segment', 'flat'. */
export function opening(cx, y, w, h, kind = 'round', Cls = THREE.Path) {
  const p = new Cls(), r = w / 2;
  p.moveTo(cx - r, y);
  p.lineTo(cx + r, y);
  if (kind === 'flat') { p.lineTo(cx + r, y + h); p.lineTo(cx - r, y + h); }
  else if (kind === 'pointed') {
    const R = w * 0.95, o = R - r, a = Math.acos(o / R), s = y + h - Math.sqrt(R * R - o * o);
    p.lineTo(cx + r, s);
    p.absarc(cx + r - R, s, R, 0, a, false);
    p.absarc(cx - r + R, s, R, Math.PI - a, Math.PI, false);
  } else if (kind === 'segment') {
    const q = w * 0.18, R = (r * r + q * q) / (2 * q), a = Math.asin(r / R), s = y + h - q;
    p.lineTo(cx + r, s);
    p.absarc(cx, s + q - R, R, Math.PI / 2 - a, Math.PI / 2 + a, false);
  } else {
    p.lineTo(cx + r, y + h - r);
    p.absarc(cx, y + h - r, r, 0, Math.PI, false);
  }
  p.closePath();
  return p;
}

const extrude = (shape, depth, seg = 14) => new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: seg });
/** Profilo di una volta: quota (0-1) a distanza u (−1..1) dall'asse. */
export function vaultProfile(kind, u) {
  const a = Math.min(1, Math.abs(u));
  if (kind !== 'pointed') return Math.sqrt(Math.max(0, 1 - a * a));
  // Arco acuto: raggio 1,9 volte la mezza luce (come le aperture 'pointed')
  const R = 1.9, o = R - 1, top = Math.sqrt(R * R - o * o);
  return Math.sqrt(Math.max(0, R * R - (a + o) * (a + o))) / top;
}

export function classic(put, matrix = null) {
  const T = new THREE.Matrix4(), E = new THREE.Euler(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
  const P = (mat, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, opts = undefined) => {
    if (!matrix) { put(mat, geo, x, y, z, rx, ry, rz, opts); return; }
    // La scala va applicata prima di spostare il pezzo (put la applicherebbe attorno all'origine)
    if (opts && (opts.sx || opts.sy || opts.sz)) { geo.scale(opts.sx || 1, opts.sy || 1, opts.sz || 1); opts = { ...opts, sx: 1, sy: 1, sz: 1 }; }
    geo.applyMatrix4(T.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), ONE)).applyMatrix4(matrix);
    put(mat, geo, 0, 0, 0, 0, 0, 0, opts);
  };
  const box = (mat, x0, x1, y0, y1, z0, z1) => P(mat, new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const C = {
    P, box,
    at(x, y, z, ry = 0) {
      const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), ONE);
      return classic(put, matrix ? matrix.clone().multiply(m) : m);
    },

    /** Muro da x0 a x1 e da y0 a y1, dalla faccia z verso +Z per d metri, con aperture [{ cx, y, w, h, kind }]. */
    wall(mat, x0, x1, y0, y1, z, d, holes = [], seg = 16) {
      const s = new THREE.Shape();
      s.moveTo(x0, y0); s.lineTo(x1, y0); s.lineTo(x1, y1); s.lineTo(x0, y1); s.closePath();
      for (const o of holes) s.holes.push(opening(o.cx, o.y, o.w, o.h, o.kind));
      P(mat, extrude(s, d, seg), 0, 0, z);
    },

    /** Mostra attorno a un'apertura, larga t, sporgente d dalla faccia z; foot = quanto scende sotto la base. */
    surround(mat, cx, y, w, h, kind, t, z, d, foot = 0.02) {
      const s = opening(cx, y - foot, w + t * 2, h + t + foot, kind, THREE.Shape);
      s.holes.push(opening(cx, y, w, h, kind));
      P(mat, extrude(s, d), 0, 0, z - d);
    },

    /** Solo la parte in curva dell'arco (ghiera): spessore t, profondità d a partire da z. */
    archBand(mat, cx, y, w, h, kind, t, z, d, seg = 18) {
      const inner = opening(cx, y, w, h, kind, THREE.Shape).getPoints(seg), outer = opening(cx, y, w + t * 2, h + t, kind, THREE.Shape).getPoints(seg);
      const spring = kind === 'pointed' ? y + h - Math.sqrt((w * 0.95) ** 2 - (w * 0.45) ** 2) : y + h - w / 2;
      const up = (l) => l.filter((p) => p.y >= spring - 1e-4);
      const a = up(outer), b = up(inner).reverse();
      if (a.length < 3 || b.length < 3) return;
      const s = new THREE.Shape([...a, ...b]);
      P(mat, extrude(s, d), 0, 0, z);
    },

    /** Fascia sagomata attorno a un blocco (x0..x1, z0..z1): gradini [[sporgenza, altezza], …] dal basso; ritorna la cima. */
    band(mat, x0, x1, z0, z1, y, steps) {
      let q = y;
      for (const [o, h] of steps) { box(mat, x0 - o, x1 + o, q, q + h, z0 - o, z1 + o); q += h; }
      return q;
    },

    /** Dentelli in fila sotto una cornice, sporgenti d verso −Z dalla faccia z. */
    dentils(mat, x0, x1, y, z, { s = 0.16, h = 0.18, d = 0.14, gap = 0.16 } = {}) {
      const n = Math.max(1, Math.round((x1 - x0) / (s + gap))), k = (x1 - x0) / n;
      for (let i = 0; i < n; i++) P(mat, new THREE.BoxGeometry(s, h, d), x0 + k * (i + 0.5), y + h / 2, z - d / 2);
    },

    /** Lesena con base e capitello, sporgente d dalla faccia z verso −Z. */
    pilaster(mat, x, y0, y1, z, { w = 0.7, d = 0.16, cap = mat } = {}) {
      const run = (m, k, a, b) => box(m, x - w / 2 - k, x + w / 2 + k, a, b, z - d - k, z);
      run(mat, 0, y0 + 0.36, y1 - 0.4);
      run(cap, 0.09, y0, y0 + 0.18); run(cap, 0.05, y0 + 0.18, y0 + 0.29); run(cap, 0.025, y0 + 0.29, y0 + 0.36);
      run(cap, 0.02, y1 - 0.4, y1 - 0.34); run(cap, 0.05, y1 - 0.34, y1 - 0.14); run(cap, 0.1, y1 - 0.14, y1);
    },

    /** Davanzale su due mensole. */
    sill(mat, cx, y, w, z, d = 0.22) {
      box(mat, cx - w / 2 - 0.16, cx + w / 2 + 0.16, y - 0.14, y, z - d, z + 0.1);
      for (const e of [-1, 1]) box(mat, cx + e * (w / 2 - 0.05) - 0.09, cx + e * (w / 2 - 0.05) + 0.09, y - 0.42, y - 0.14, z - d * 0.7, z);
    },

    /** Timpano triangolare (o ad arco ribassato, round) con cornice e campo incassato. */
    pediment(mat, cx, y, w, h, z, d = 0.26, round = false) {
      const tri = (W, HH, Cls) => {
        const s = new Cls();
        s.moveTo(cx - W / 2, y);
        s.lineTo(cx + W / 2, y);
        if (round) { const R = ((W / 2) ** 2 + HH * HH) / (2 * HH), a = Math.asin(W / 2 / R); s.absarc(cx, y + HH - R, R, Math.PI / 2 - a, Math.PI / 2 + a, false); } else s.lineTo(cx, y + HH);
        s.closePath();
        return s;
      };
      const t = Math.min(0.16, h * 0.24), k = 1 - (t * 2.6) / h, out = tri(w, h, THREE.Shape), hole = new THREE.Path();
      const pts = tri(w * k, h * k, THREE.Shape).getPoints(12).map((p) => new THREE.Vector2(p.x, p.y + t));
      hole.setFromPoints(pts);
      out.holes.push(hole);
      P(mat, extrude(out, d), 0, 0, z - d);
      P(mat, extrude(tri(w * 0.98, h * 0.98, THREE.Shape), d * 0.45), 0, 0, z - d * 0.45);
      box(mat, cx - w / 2 - 0.08, cx + w / 2 + 0.08, y - 0.13, y, z - d - 0.05, z);
    },

    /** Colonna: base attica, fusto con entasi (e scanalature), capitello secondo l'ordine. y = piano d'appoggio. */
    column(mat, x, y, z, { r = 0.4, h = 6, order = 'tuscan', flutes = 0, cap = mat, base = cap, seg = 28 } = {}) {
      const bh = r * 0.95, ch = order === 'corinthian' ? r * 2.3 : order === 'ionic' ? r * 1.1 : r * 0.95;
      P(base, softBox(r * 2.75, r * 0.32, r * 2.75, 0.02, 2), x, y + r * 0.16, z);
      const lathe = (pts, n = seg) => new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a * r, b * r)), n);
      P(base, lathe([[0, 0.32], [1.3, 0.32], [1.37, 0.4], [1.37, 0.5], [1.28, 0.58], [1.14, 0.62], [1.12, 0.72], [1.2, 0.76], [1.22, 0.83], [1.16, 0.9], [1.04, 0.95]]), x, y, z);
      const sh = h - bh - ch, n = flutes ? flutes * 6 : seg, g = new THREE.CylinderGeometry(1, 1, sh, n, 10, true), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const t = Math.max(0, p.getY(i) / sh + 0.5), a = Math.atan2(p.getZ(i), p.getX(i));
        let q = r * (1 - 0.15 * Math.pow(t, 1.7));
        if (flutes && t > 0.02 && t < 0.98) q *= 1 - 0.055 * Math.pow(Math.abs(Math.sin((a * flutes) / 2)), 0.7);
        p.setX(i, Math.cos(a) * q); p.setZ(i, Math.sin(a) * q);
      }
      g.computeVertexNormals();
      P(mat, g, x, y + bh + sh / 2, z);
      const top = y + h - ch, ab = (w, hh, yy) => P(cap, softBox(w, hh, w, 0.02, 2), x, yy, z);
      if (order === 'corinthian') {
        P(cap, lathe([[0.86, 0], [0.92, 0.06], [0.86, 0.12], [0.84, 0.5], [0.9, 1.2], [1.06, 1.75], [1.3, 2.02], [0, 2.03]]), x, top, z);
        // Due giri di foglie d'acanto e le volute agli angoli
        for (const [m, y0, lh, rr, off] of [[8, 0.1, 0.95, 0.86, 0], [8, 0.62, 1.05, 0.9, Math.PI / 8]]) for (let i = 0; i < m; i++) {
          const a = (i / m) * Math.PI * 2 + off, lf = new THREE.PlaneGeometry(0.62 * r, lh * r, 4, 5), q = lf.attributes.position;
          for (let j = 0; j < q.count; j++) {
            const t = q.getY(j) / (lh * r) + 0.5, u = q.getX(j) / (0.31 * r);
            q.setXYZ(j, q.getX(j) * (1 - 0.45 * t * t), (t - Math.max(0, t - 0.78) * 1.1) * lh * r, (0.05 + 0.34 * t * t * t - 0.1 * u * u) * r);
          }
          lf.computeVertexNormals();
          const back = lf.clone();
          back.index.array.reverse();
          for (const s of [lf, back]) { if (s === back) s.computeVertexNormals(); P(cap, s, x + Math.sin(a) * rr * r, top + y0 * r, z + Math.cos(a) * rr * r, 0, a, 0); }
        }
        for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i * Math.PI) / 2, v = new THREE.TorusGeometry(0.2 * r, 0.09 * r, 8, 14); P(cap, v, x + Math.cos(a) * 1.28 * r, top + 1.8 * r, z + Math.sin(a) * 1.28 * r, 0, -a, 0); }
        ab(r * 2.7, r * 0.26, top + ch - r * 0.13);
      } else if (order === 'ionic') {
        P(cap, lathe([[0.85, 0], [0.92, 0.06], [0.88, 0.12], [1.08, 0.44], [1.12, 0.56], [0, 0.57]]), x, top, z);
        for (const e of [-1, 1]) for (const f of [-1, 1]) { const v = new THREE.CylinderGeometry(0.36 * r, 0.36 * r, 0.3 * r, 18); P(cap, v, x + e * 1.05 * r, top + 0.5 * r, z + f * 0.86 * r, Math.PI / 2); P(cap, new THREE.TorusGeometry(0.24 * r, 0.06 * r, 8, 18), x + e * 1.05 * r, top + 0.5 * r, z + f * 1.02 * r); }
        ab(r * 2.5, r * 0.24, top + ch - r * 0.12);
      } else {
        P(cap, lathe([[0.85, 0], [0.96, 0.05], [0.96, 0.12], [0.87, 0.17], [0.87, 0.4], [0.98, 0.46], [1.14, 0.62], [1.18, 0.7], [0, 0.71]]), x, top, z);
        ab(r * 2.5, r * 0.26, top + ch - r * 0.13);
      }
    },

    /** Pilastro a fascio gotico: nucleo, semicolonne che salgono fino all'imposta della volta, base e anelli. */
    pier(mat, x, y, z, { r = 1.1, h = 14, n = 8, cap = mat, rings = 1 } = {}) {
      const core = new THREE.CylinderGeometry(r * 0.8, r * 0.8, h, 8, 1);
      core.rotateY(Math.PI / 8);
      P(mat, core, x, y + h / 2, z);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, big = i % 2 === 0, q = big ? r * 0.27 : r * 0.17, d = r * (big ? 0.86 : 0.84);
        P(mat, new THREE.CylinderGeometry(q, q, h, 12, 1, true), x + Math.cos(a) * d, y + h / 2, z + Math.sin(a) * d);
      }
      const drum = (yy, hh, k) => { const g = new THREE.CylinderGeometry(r * k, r * k, hh, 8); g.rotateY(Math.PI / 8); P(cap, g, x, yy + hh / 2, z); };
      drum(y, 0.42, 1.42); drum(y + 0.42, 0.2, 1.32); drum(y + 0.62, 0.14, 1.24);
      for (let k = 1; k <= rings; k++) drum(y + (h * k) / (rings + 1), 0.16, 1.18);
      drum(y + h - 0.5, 0.14, 1.2); drum(y + h - 0.36, 0.36, 1.34);
    },

    /** Balaustra tra x0 e x1 con pilastrini ogni tanto; y = piano. */
    balustrade(mat, x0, x1, y, z, { h = 0.95, step = 0.27, post = 3 } = {}) {
      const n = Math.max(1, Math.round((x1 - x0) / post)), k = (x1 - x0) / n, bh = h - 0.3;
      box(mat, x0, x1, y, y + 0.13, z - 0.13, z + 0.13);
      box(mat, x0 - 0.02, x1 + 0.02, y + h - 0.13, y + h, z - 0.16, z + 0.16);
      const pts = [[0.055, 0], [0.075, 0.04], [0.05, 0.1], [0.085, 0.3], [0.05, 0.62], [0.045, 0.78], [0.07, 0.9], [0.055, 1]].map(([a, b]) => new THREE.Vector2(a, b * (bh + 0.04)));
      for (let i = 0; i <= n; i++) box(mat, x0 + k * i - 0.15, x0 + k * i + 0.15, y, y + h - 0.06, z - 0.15, z + 0.15);
      for (let i = 0; i < n; i++) {
        const m = Math.max(1, Math.round((k - 0.4) / step)), a = x0 + k * i + 0.2, s = (k - 0.4) / m;
        for (let j = 0; j < m; j++) P(mat, new THREE.LatheGeometry(pts, 8), a + s * (j + 0.5), y + 0.13, z);
      }
    },

    /**
     * Volta a botte lungo Z (da z0 a z1, luce w, imposta in y, alta rise) vista da sotto; costoloni e, con coffers = [giri,
     * passo], i cassettoni in rilievo nel materiale rib.
     */
    barrel(mat, rib, cx, y, w, rise, z0, z1, { kind = 'round', seg = 28, coffers = null, ribs = [], t = 0.16, tw = 0.5 } = {}) {
      const len = z1 - z0, pos = [], idx = [], at = (k, off = 0) => {
        const a = Math.PI * (k / seg), u = -Math.cos(a), v = kind === 'pointed' ? vaultProfile('pointed', u) : Math.sin(a);
        return [cx + (u * w) / 2 * (1 - off / (w / 2)), y + v * (rise - off)];
      };
      for (let k = 0; k <= seg; k++) for (const z of [z0, z1]) { const [a, b] = at(k); pos.push(a, b, z); }
      for (let k = 0; k < seg; k++) { const i = k * 2; idx.push(i, i + 2, i + 1, i + 1, i + 2, i + 3); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      P(mat, g);
      const strip = (k0, k1, a, b, dep) => {
        // Listello che segue la curva tra i passi k0 e k1, da z = a a z = b, spesso dep verso il basso
        const s = new THREE.Shape(), o = [], n = [];
        for (let k = k0; k <= k1 + 1e-6; k += Math.min(1, k1 - k0)) { o.push(at(k)); n.push(at(k, dep)); }
        s.setFromPoints([...o, ...n.reverse()].map(([p, q]) => new THREE.Vector2(p, q)));
        P(rib, extrude(s, b - a), 0, 0, a);
      };
      for (const z of ribs) strip(0, seg, z - tw / 2, z + tw / 2, t);
      if (coffers) {
        const [rings, step] = coffers, m = Math.max(1, Math.round(len / step));
        for (let i = 0; i <= m; i++) { const z = z0 + (len * i) / m; strip(1, seg - 1, Math.max(z0, z - 0.14), Math.min(z1, z + 0.14), 0.13); }
        for (let i = 0; i <= rings; i++) { const k = 1 + ((seg - 2) * i) / rings; strip(k - 0.28, k + 0.28, z0, z1, 0.13); }
      }
    },

    /** Volta a crociera sopra una campata (cx ± w/2, cz ± l/2): vele e costoloni diagonali; imposta in y, alta rise. */
    groin(mat, rib, cx, cz, y, w, l, rise, { kind = 'pointed', n = 12, t = 0.17, boss = rib } = {}) {
      const pos = [], idx = [], f = (a) => vaultProfile(kind, a), N = n * 2;
      for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
        const u = i / n - 1, v = j / n - 1;
        pos.push(cx + (u * w) / 2, y + Math.max(f(u), f(v)) * rise, cz + (v * l) / 2);
      }
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
        const a = i * (N + 1) + j, b = a + 1, c = a + N + 1, d = c + 1;
        if ((i < n) === (j < n)) idx.push(a, d, b, a, c, d); else idx.push(a, c, b, b, c, d);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
      g.setIndex(idx);
      let q = g.toNonIndexed(); // vele con lo spigolo netto sulle diagonali: la luce stacca ogni vela
      q.computeVertexNormals();
      q = smoothBySide(q, cx, cz, w, l);
      if (q.attributes.normal.getY(0) > 0) { flip(q); }
      P(mat, q);
      for (const e of [-1, 1]) {
        const pts = [];
        for (let k = 0; k <= 24; k++) { const u = k / 12 - 1; pts.push(new THREE.Vector3(cx + (u * w) / 2, y + f(u) * rise - 0.03, cz + (e * u * l) / 2)); }
        P(rib, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, t, 6));
      }
      P(boss, new THREE.CylinderGeometry(t * 2.1, t * 1.5, 0.3, 14), cx, y + rise - 0.16, cz);
    },
  };
  return C;
}

/** Normali morbide dentro ogni vela della crociera (le quattro vele restano separate dalle diagonali). */
function smoothBySide(g, cx, cz, w, l) {
  const p = g.attributes.position, nrm = g.attributes.normal, map = new Map();
  const side = (i) => {
    const t = i - (i % 3), mx = (p.getX(t) + p.getX(t + 1) + p.getX(t + 2)) / 3, mz = (p.getZ(t) + p.getZ(t + 1) + p.getZ(t + 2)) / 3;
    const u = ((mx - cx) * 2) / w, v = ((mz - cz) * 2) / l;
    return Math.abs(u) > Math.abs(v) ? (u > 0 ? 0 : 1) : (v > 0 ? 2 : 3);
  };
  const key = (i) => `${side(i)}|${p.getX(i).toFixed(2)}|${p.getZ(i).toFixed(2)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i), a = map.get(k) || [0, 0, 0]; a[0] += nrm.getX(i); a[1] += nrm.getY(i); a[2] += nrm.getZ(i); map.set(k, a); }
  for (let i = 0; i < p.count; i++) { const a = map.get(key(i)), q = Math.hypot(...a) || 1; nrm.setXYZ(i, a[0] / q, a[1] / q, a[2] / q); }
  return g;
}

/** Gira il verso dei triangoli e delle normali di una geometria senza indice. */
function flip(g) {
  for (const name of Object.keys(g.attributes)) {
    const a = g.attributes[name], s = a.itemSize;
    for (let i = 0; i < a.count; i += 3) for (let k = 0; k < s; k++) { const q = a.array[(i + 1) * s + k]; a.array[(i + 1) * s + k] = a.array[(i + 2) * s + k]; a.array[(i + 2) * s + k] = q; }
  }
  const n = g.attributes.normal;
  for (let i = 0; i < n.array.length; i++) n.array[i] = -n.array[i];
}
