// Fianchi, retro e absidi dei monumenti visitabili. landmarks.js dà le masse, churchfront.js la facciata: qui gli altri lati
// ricevono la stessa pelle e gli stessi pezzi (frontkit.js). Gotici: contrafforti con le guglie, finestroni, abside poligonale;
// Firenze: marmi, tribune con le semicupole e campanile di Giotto; romaniche e barocche: logge, archetti, lesene, coppi;
// classiche: ordine gigante con il portico laterale; ortodosse: bifore e abside; San Basilio, moschee e chiesa di basalto.
// Le absidi hanno muri, tetto e collider propri. Due livelli: 'lati' da lontano, 'lati-d' (parti minute) solo da vicino.
import * as THREE from 'three';
import { BM } from './bigmat.js';
import { opening } from './classic.js';
import { stoneTone, stoneUv } from './monumentskin.js';
import { Side, falda, sorted } from './frontkit.js';

const PI = Math.PI, HALF = PI / 2;
const LAYERS = ['shell', 'lati', 'lati-d'];
const lato = (S, M, x, z, ry) => new Side(S, M, x, z, ry, LAYERS);
/** I due fianchi di un corpo largo 2·hw: fn(lato, X, e) con X(z) = ascissa sul muro della quota z della piazza. */
const flanks = (S, M, hw, fn) => { for (const e of [-1, 1]) fn(lato(S, M, e * hw, 0, -e * HALF), (z) => e * z, e); };
/** Pelle sottile del muro (gable = timpano in cima), dello stesso materiale della facciata. */
function skin(W, a, b, y0, y1, gable = 0, mat = W.M.wall) {
  const [x0, x1] = sorted(a, b), p = [[x0, y0], [x1, y0], [x1, y1]];
  if (gable) p.push([(x0 + x1) / 2, y1 + gable]);
  W.wall([...p, [x0, y1]], 0.03, mat, -0.03);
}
/** Zoccolo a due gradini, con il suo collider. */
const plinth = (W, a, b, h = 1.1, d = 0.28) => { const [x0, x1] = sorted(a, b); W.solid(x0, x1, 0, h, -d, 0.3, false); W.K.box(W.M.trim, x0, x1, 0, h, -d, 0); W.K.box(W.M.trim, x0, x1, h, h + 0.18, -d * 0.55, 0); };

/* =====================================================================
   Absidi
   ===================================================================== */
/** Volume a fette di un'abside per la telecamera (i corpi fisici sono i muri veri, uno per faccia): half(d) = mezza larghezza a distanza d dal muro; verso t0 (0 = −z, ±π/2 = ±x). */
function slices(S, x, z, t0, R, h, half, n = 7) {
  const s = Math.round(Math.sin(t0)), c = Math.round(Math.cos(t0));
  for (let i = 0; i < n; i++) {
    const d0 = (R * i) / n, d1 = (R * (i + 1)) / n, q = half((d0 + d1) / 2), e = c ? [x - q, x + q, 0, h, z - d1, z - d0] : [...sorted(x + s * d0, x + s * d1), 0, h, z - q, z + q];
    S.cam(...e);
  }
}

/** Abside tonda addossata in (x, z): muro, zoccolo, cornice e tetto a cono, oppure semicupola (dome = schiacciamento). at(t, r) = lato sul muro. */
function roundApse(S, M, { x = 0, z, t0 = 0, R, h, hr = 5, dome = 0, roof = M.lead, wall = M.wall }) {
  const at = (t, r = R + 0.04) => lato(S, M, x + Math.sin(t0 + t) * r, z - Math.cos(t0 + t) * r, -(t0 + t));
  const tube = (L, mat, r0, r1, hh, y, uv) => S.add(L, mat, new THREE.CylinderGeometry(r0, r1, hh, 40, 1, !!uv, HALF, PI), x, y, z, 0, -t0, 0, uv ? { uv } : undefined);
  tube('shell', wall, R + 0.04, R + 0.04, h, h / 2, [PI * R, h]);
  tube('lati', M.trim, R + 0.24, R + 0.34, 1.1, 0.55); tube('lati', M.trim, R + 0.55, R + 0.18, 0.55, h - 0.28); tube('lati', M.trim, R + 0.7, R + 0.7, 0.2, h + 0.1);
  if (dome) S.add('shell', roof, new THREE.SphereGeometry(R + 0.35, 40, 12, PI, PI, 0, HALF), x, h + 0.2, z, 0, -t0, 0, { sy: dome });
  else S.add('shell', roof, new THREE.ConeGeometry(R + 0.8, hr, 40, 1, true, HALF, PI), x, h + 0.2 + hr / 2, z, 0, -t0, 0, { uv: [PI * R * 1.05, Math.hypot(R, hr)] });
  const m = 12, w = 2 * (R + 0.15) * Math.tan(HALF / m) + 0.05;
  for (let i = 0; i < m; i++) at(-HALF + ((i + 0.5) * PI) / m, R).solid(-w / 2, w / 2, 0, h, -0.15, 2);
  slices(S, x, z, t0, R, h, (d) => Math.sqrt(R * R - d * d));
  return at;
}

/**
 * Abside poligonale: n facce su mezzo giro di raggio R, alte h, con il tetto a spicchi (hr) o la semicupola a spicchi
 * (dome). face(lato, larghezza, i) veste ogni faccia, corner(lato) ogni spigolo.
 */
function polyApse(S, M, { x = 0, z, t0 = 0, R, h, n = 5, hr = 7, dome = 0, roof = M.lead, wall = M.wall, face, corner }) {
  const a = PI / n, V = Array.from({ length: n + 1 }, (_, i) => [Math.sin(-HALF + i * a) * R, Math.cos(-HALF + i * a) * R]), q = R * Math.cos(a / 2), fw = 2 * R * Math.sin(a / 2);
  const sh = new THREE.ExtrudeGeometry(new THREE.Shape(V.map(([u, d]) => new THREE.Vector2(u, d))), { depth: h, bevelEnabled: false }).rotateX(-HALF);
  S.add('shell', wall, stoneUv(sh), x, 0, z, 0, -t0, 0, { uv: 'keep' });
  const at = (t, r) => lato(S, M, x + Math.sin(t0 + t) * r, z - Math.cos(t0 + t) * r, -(t0 + t));
  for (let i = 0; i < n; i++) { const W = at(-HALF + (i + 0.5) * a, q); W.solid(-fw / 2 - 0.05, fw / 2 + 0.05, 0, h, -0.2, 2); face(W, fw, i); }
  if (corner) for (let i = 0; i <= n; i++) corner(at(-HALF + i * a, R), i);
  if (dome) { const g = new THREE.SphereGeometry(R + 0.5, n, 10, PI, PI, 0, HALF).toNonIndexed(); g.scale(1, dome, 1); g.computeVertexNormals(); S.add('shell', roof, g, x, h, z, 0, -t0, 0); }
  else {
    const k = (R + 0.6) / R, pos = [], uv = [], sl = Math.hypot(q, hr);
    for (let i = 0; i < n; i++) { const [p, r] = [V[i], V[i + 1]]; pos.push(r[0] * k, h, -r[1] * k, p[0] * k, h, -p[1] * k, 0, h + hr, 0); uv.push(fw / 2, 0, -fw / 2, 0, 0, sl); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
    S.add('shell', roof, g, x, 0, z, 0, -t0, 0, { uv: 'keep' });
  }
  slices(S, x, z, t0, q, h, (d) => {
    const i = V.findIndex((v, j) => j < n && v[1] <= d && V[j + 1][1] >= d), [u0, d0] = V[i], [u1, d1] = V[i + 1];
    return Math.abs(u0 + ((u1 - u0) * (d - d0)) / (d1 - d0));
  });
  return at;
}

/* =====================================================================
   Gotico
   ===================================================================== */
/** Coronamento a traforo (falconatura): un muretto di archetti acuti con le cuspidi. */
function crest(W, a, b, y, z = -0.5, h = 1.8) {
  const [x0, x1] = sorted(a, b), n = Math.max(2, Math.round((x1 - x0) / 1.25)), s = (x1 - x0) / n, t = W.M.trim;
  W.K.wall(t, x0, x1, y, y + h, z, 0.2, Array.from({ length: n }, (_, i) => ({ cx: x0 + s * (i + 0.5), y: y + 0.2, w: s * 0.62, h: h * 0.7, kind: 'pointed' })), 5);
  for (let i = 0; i <= n; i++) W.D.P(t, new THREE.ConeGeometry(0.17, 0.8, 4), x0 + s * i, y + h + 0.36, z + 0.1);
}
/** Specchiatura di archetti ciechi (n archi) tra a e b. */
function blind(W, a, b, y0, y1, n, kind = 'pointed', d = 0.2) {
  const [x0, x1] = sorted(a, b), s = (x1 - x0) / n;
  W.K.wall(W.M.trim, x0, x1, y0, y1, -d, d, Array.from({ length: n }, (_, i) => ({ cx: x0 + s * (i + 0.5), y: y0 + 0.25, w: s * 0.72, h: y1 - y0 - 0.65, kind })), 8);
}
/** Contrafforte con il suo collider e la guglia in cima. */
function spur(W, x, w, levels, pin = 0, o = {}) {
  W.buttress(x, w, levels, o); W.solid(x - w / 2, x + w / 2, 0, Math.min(14, levels[0][0]), -levels[0][1], 0);
  const [y, d] = levels[levels.length - 1]; if (pin) W.pinnacle(x, y, -d / 2, w * 0.78, pin, W.M.trim, { stat: !!o.stat });
}

function goticoLati(S, M, p) {
  const twin = !!p.twin, one = !!p.single, big = !twin && !one, hw = big ? 28 : 17, top = 30, lights = one ? 2 : 3;
  const lv = big ? [[12, 2.6], [21, 2.1], [30.6, 1.5]] : one ? [[11, 1.9], [22, 1.4], [28.6, 0.9]] : [[12, 2.2], [21, 1.7], [30.4, 1.2]], bw = big ? 1.8 : 1.5, z0 = -47, z1 = twin ? 14.5 : 23, last = twin ? 12 : 20;
  flanks(S, M, hw, (W, X, e) => {
    const ends = sorted(X(z0), X(z1)); skin(W, ...ends, 0, top); plinth(W, ...ends);
    W.course(...ends, 7, { d: 0.34, dent: !one }); W.course(...ends, top - 0.5, { d: 0.62, h: 0.6, dent: true }); W.corbels(...ends, top - 0.6, { w: 0.92 });
    if (!one) crest(W, ...ends, top + 0.1);
    for (let z = -44; z <= last; z += 8) {
      spur(W, X(z), bw, lv, one ? 0 : big ? 9 : 7, { stat: big, panel: !one });
      const c = z + 4; if (c > last - 2) continue;
      W.window({ cx: X(c), y: 8.4, w: one ? 2.6 : 3.7, h: one ? 13 : 16.6, lights, i: Math.round(c / 8) + 9 }); if (!one) blind(W, X(c) - 2.9, X(c) + 2.9, 1.3, 6.9, 4);
    }
    if (big) { // archi rampanti e guglie a metà della falda
      const G = lato(S, M, 0, 0, 0);
      for (let z = -44; z <= 12; z += 8) {
        G.pinnacle(e * 14, 36.6, z, 1.3, 9.6, M.trim, { stat: true });
        const q = new THREE.Shape(); q.moveTo(e * 27.6, 31); q.lineTo(e * 27.6, 32.6); q.lineTo(e * 14, 41); q.lineTo(e * 14, 39.6); q.quadraticCurveTo(e * 21, 38.4, e * 26.4, 31); q.closePath();
        S.add('lati', M.trim, new THREE.ExtrudeGeometry(q, { depth: 0.44, bevelEnabled: false, curveSegments: 10 }), 0, 0, z - 0.22);
      }
    }
    // Torri della facciata: fianco esterno come il davanti, bifore anche dentro e dietro
    if (twin) {
      const T = lato(S, M, e * 17.5, 20, -e * HALF); plinth(T, -5.5, 5.5);
      for (const s of [-1, 1]) spur(T, s * 4.7, 1.5, [[14, 1.5], [28, 1.15], [45, 0.8], [64, 0.6]]);
      for (const [y, h] of [[16, 9.6], [30.4, 11.6], [47.4, 12.6]]) T.window({ cx: 0, y, w: 3, h }); for (const y of [44.6, 62.4]) T.corbels(-3.8, 3.8, y, { w: 0.8 });
      lato(S, M, e * 12, 14.5, 0).window({ cx: 0, y: 47.4, w: 3.2, h: 12.6 }); lato(S, M, e * 6.5, 20, e * HALF).window({ cx: 0, y: 47.4, w: 3.2, h: 12.6 });
    }
    if (one) { const T = lato(S, M, e * 5.5, 20, -e * HALF); for (const s of [-1, 1]) T.window({ cx: s * 1.9, y: 52.4, w: 1.9, h: 7.6, lights: 2 }); if (e > 0) { const B = lato(S, M, 0, 14.5, 0); for (const s of [-1, 1]) B.window({ cx: s * 1.9, y: 52.4, w: 1.9, h: 7.6, lights: 2 }); } }
  });
  // Retro: timpano con le foglie rampanti, oculo e abside a cinque facce
  const R = lato(S, M, 0, z0, 0), r = big ? 13 : 10.4;
  skin(R, -hw, hw, 0, top, 14); plinth(R, -hw, hw); R.rake(0, top, hw * 2, 14, -0.3, 1.1, 0.42, M.trim, { crock: one ? 0 : big ? 20 : 12, steps: 2 }); R.rose(0, 37.4, big ? 2.4 : 1.9);
  for (const e of [-1, 1]) { spur(R, e * (hw - 0.9), bw, lv, one ? 0 : big ? 9 : 7, { panel: !one }); R.window({ cx: e * (big ? 20.4 : 13.4), y: 8.4, w: big ? 3.4 : 2, h: big ? 14.6 : 11, lights: big ? 3 : 2 }); }
  polyApse(S, M, { z: z0, R: r, h: 24, hr: 8.6, roof: BM.alu(p.roof || 0x6c7176, { size: 3.2, nx: 4, ny: 2, rough: 0.55, metal: 0.25, env: 0.6, key: 'tetto' }), face: (W, w, i) => {
    plinth(W, -w / 2, w / 2); W.course(-w / 2, w / 2, 7, { d: 0.3 }); W.window({ cx: 0, y: 8, w: Math.min(3.4, w * 0.44), h: 13, lights, i }); W.course(-w / 2, w / 2, 23.4, { d: 0.6, h: 0.6, dent: true }); if (!one) crest(W, -w / 2, w / 2, 24, -0.45, 1.5);
  }, corner: (W) => {
    W.buttress(0, 1.4, [[10, 1.9], [18, 1.4], [24.6, 0.9]], { panel: !one }); if (!one) W.pinnacle(0, 24.6, -0.45, 1.1, 7); W.solid(-0.7, 0.7, 0, 10, -1.9, 0);
  } });
  if (big) { // tiburio: due giri di guglie attorno alla lanterna della Madonnina
    const G = lato(S, M, 0, 0, 0);
    for (let k = 0; k < 8; k++) { const a = (k * PI) / 4, c = Math.cos(a), s = Math.sin(a); G.pinnacle(s * 7, 42.4, -16 + c * 7, 1.3, 11, M.trim, { stat: true }); G.pinnacle(s * 4.9, 58, -16 + c * 4.9, 0.9, 8); }
    for (const [y, r1] of [[44.4, 6.9], [59, 5.2], [70.6, 4.2]]) G.K.P(M.trim, new THREE.CylinderGeometry(r1, r1 - 0.3, 0.7, 8), 0, y, -16);
  }
}

/* =====================================================================
   Firenze
   ===================================================================== */
function firenzeLati(S, M) {
  const { trim, wall } = M, tiles = BM.coppi(stoneTone(0xb4583d)), verde = BM.marble(0x47634f, 0x9fb5a6, { size: 1.6, n: 1, rough: 0.3, key: 'verdef' }), rosa = BM.marble(0xc99a90, 0xf0dcd4, { size: 1.6, n: 1, rough: 0.3, key: 'rosaf' }), G = lato(S, M, 0, 0, 0);
  /** Finestrone con la ghimberga di marmo. */
  const gabled = (W, cx, y, w, h, gw, gh, lights = 2) => { W.window({ cx, y, w, h, lights }); W.wimperg({ cx, kind: 'pointed', half: w / 2 + 0.36, top: y + h + 0.36, spring: y + h + 0.36 - 0.8367 * (w + 0.72), depth: 0.3 }, gw, gh); };
  const MM = { ...M, tiles, wood: verde };
  flanks(S, M, 17, (W, X, e) => {
    const ends = sorted(X(-23), X(38)); skin(W, ...ends, 0, 26); plinth(W, ...ends, 1.2);
    for (const z of [-14, 0, 14, 28.6]) { gabled(W, X(z), 6.4, 2.5, 11.4, 5.4, 4.8); W.rose(X(z), 22.6, 0.8); }
    for (const z of [-21.4, -7, 7, 21.2, 36.8]) { spur(W, X(z), 1.7, [[14, 1.1], [26, 0.85]], 0, { panel: false }); for (const y of [3, 8.6, 13, 19.4]) W.K.box(verde, X(z) - 0.9, X(z) + 0.9, y, y + 0.22, y < 14 ? -1.16 : -0.91, 0); W.niche(X(z), 9.4, 1.9, { z: -1.1, kind: 'pointed' }); }
    W.corbels(...ends, 25, { w: 0.9 }); W.course(...ends, 25.1, { d: 0.95, h: 0.8, dent: true }); W.K.balustrade(trim, ...ends, 26, -0.6, { h: 1.1, step: 0.8, post: 7 });
    falda(S, MM, e * 17.2, 25.98, 0, 35.14, -24, 37.4, 'lati');
  });
  // Tribune: cinque facce e mezza cupola di coppi su tre lati del coro
  for (const [x, z, t0] of [[-28, -36, -HALF], [28, -36, HALF], [0, -49, 0]]) polyApse(S, M, { x, z, t0, R: 12, h: 17, dome: 0.66, roof: tiles, face: (W, w, i) => {
    plinth(W, -w / 2, w / 2, 1.2); gabled(W, 0, 4.6, 1.9, 7.6, 4, 3.4); W.corbels(-w / 2, w / 2, 16, { w: 0.86 }); W.course(-w / 2, w / 2, 16.1, { d: 0.8, h: 0.8, dent: true }); W.K.balustrade(trim, -w / 2, w / 2, 17, -0.5, { h: 1, step: 0.8, post: 4 }); void i;
  }, corner: (W) => { W.buttress(0, 1.3, [[17, 0.8]], { panel: false }); W.solid(-0.65, 0.65, 0, 10, -0.8, 0); for (const y of [3, 8.6, 13]) W.K.box(verde, -0.68, 0.68, y, y + 0.22, -0.86, 0); } });
  for (const e of [-1, 1]) for (const [x, z, ry] of [[20, -49, 0], [22.5, -23, PI]]) { const W = lato(S, M, e * x, z, ry), w = ry ? 5.5 : 8; skin(W, -w, w, 0, 22); plinth(W, -w, w, 1.2); if (ry) W.window({ cx: 0, y: 6, w: 1.8, h: 9, lights: 2 }); else W.window({ cx: e * 2, y: 6, w: 2, h: 9.6, lights: 2 }); }
  for (const e of [-1, 1]) skin(lato(S, M, e * 28, -36, -e * HALF), -13, 13, 17, 22);
  G.K.band(trim, -28, 28, -49, -23, 21.2, [[0.2, 0.3], [0.5, 0.25], [0.75, 0.3]]);
  // Tamburo: specchiature, occhi con la cornice e spigoli di pietra
  for (let k = 0; k < 8; k++) {
    const a = ((k + 0.5) * PI) / 4, W = lato(S, M, Math.sin(a) * 18.5, -36 + Math.cos(a) * 18.5, a + PI); skin(W, -7.6, 7.6, 22, 34); W.rose(0, 28, 2.1, trim, { frame: true }); W.course(-7.8, 7.8, 33.3, { d: 0.9, h: 0.8, dent: true }); W.corbels(-7.4, 7.4, 33.2, { w: 0.92 });
    for (const s of [-1, 1]) W.K.box(trim, s * 7.5 - 0.6, s * 7.5 + 0.6, 22, 33.4, -0.3, 0.2);
  }
  // Campanile di Giotto: spigoli ottagonali, nicchie con le statue, due piani di bifore, la trifora e il ballatoio
  for (let k = 0; k < 4; k++) {
    const a = k * HALF, W = lato(S, M, 26 - Math.sin(a) * 6, 32 - Math.cos(a) * 6, a); skin(W, -6, 6, 0, 82); W.solid(-6.9, 6.9, 0, 12, -0.9, 0); plinth(W, -6.6, 6.6, 1.2);
    for (const y of [7.4, 14, 28, 44, 60, 78.6]) { W.course(-6.4, 6.4, y, { d: 0.5, dent: y > 20 }); W.K.box(verde, -6.2, 6.2, y - 0.5, y - 0.2, -0.08, 0); W.K.box(rosa, -6.2, 6.2, y + 0.4, y + 0.62, -0.08, 0); }
    for (let i = 0; i < 4; i++) { const x = -3.75 + i * 2.5; W.niche(x, 16.4, 2.7, { kind: 'pointed' }); W.K.box(rosa, x - 0.8, x + 0.8, 2.4, 6.2, -0.1, 0); W.K.box(trim, x - 0.6, x + 0.6, 2.7, 5.9, -0.18, 0); }
    for (const y of [30, 46]) for (const s of [-1, 1]) gabled(W, s * 2.4, y, 1.8, 8.6, 3.6, 3.2); gabled(W, 0, 62, 4.8, 12.6, 8.4, 3.4, 3); W.corbels(-6, 6, 81.8, { w: 0.92 }); W.K.balustrade(trim, -6.6, 6.6, 83.45, -0.6, { h: 1.3, step: 0.7, post: 4 });
    const g = new THREE.CylinderGeometry(1.25, 1.25, 82, 8); G.K.P(trim, g, 26 + (k % 2 ? 6 : -6), 41, 32 + (k > 1 ? 6 : -6), 0, PI / 8, 0); for (const y of [7.6, 14.2, 28.2, 44.2, 60.2, 78.8]) G.K.P(verde, new THREE.CylinderGeometry(1.4, 1.4, 0.5, 8), 26 + (k % 2 ? 6 : -6), y, 32 + (k > 1 ? 6 : -6), 0, PI / 8, 0);
  }
}

/* =====================================================================
   Romaniche e barocche (corpo 34 × 64 m, gronda a 22, colmo a 31, abside di raggio 14)
   ===================================================================== */
function basilicaLati(S, M, p) {
  const bar = p.towers === false, { trim, wall } = M, tiles = BM.coppi(stoneTone(p.roof || 0xa85c40)), MM = { ...M, tiles, wood: trim }, z0 = -40, z1 = bar ? 23.4 : 16.4, n = bar ? 7 : 6, s = (z1 - z0) / n;
  flanks(S, M, 17, (W, X, e) => {
    const { K, D } = W, ends = sorted(X(z0), X(z1)); skin(W, ...ends, 0, 22); plinth(W, ...ends, 0.9);
    for (let i = 0; i <= n; i++) {
      const x = X(z0 + s * i + (i === 0 ? 0.7 : i === n ? -0.7 : 0)), c = X(z0 + s * (i + 0.5));
      if (bar) for (const o of [-0.62, 0.62]) K.pilaster(trim, x + (i && i < n ? o : 0), 1, 20.2, -0.03, { w: 0.95, d: 0.32 });
      else { K.box(trim, x - 0.7, x + 0.7, 0, 14.9, -0.62, 0); W.solid(x - 0.7, x + 0.7, 0, 12, -0.62, 0); }
      if (i === n) break;
      if (bar) {
        W.window({ cx: c, y: 4.6, w: 1.9, h: 3.4, kind: 'segment', lights: 1 }); K.pediment(trim, c, 8.5, 3.6, 0.9, -0.45, 0.45, i % 2 === 0);
        W.window({ cx: c, y: 12, w: 2.2, h: 5, kind: 'round', lights: 1 }); K.box(trim, c - 2, c + 2, 17.5, 17.8, -0.4, 0); D.P(trim, new THREE.TorusGeometry(0.5, 0.13, 8, 20), c, 18.5, -0.14);
      } else { // arcone cieco con la monofora in fondo
        K.wall(wall, c - s / 2 + 0.5, c + s / 2 - 0.5, 0.9, 14.9, -0.5, 0.5, [{ cx: c, y: 0.95, w: s - 2.6, h: 12.6, kind: 'round' }], 18); K.archBand(trim, c, 0.95, s - 2.6, 12.6, 'round', 0.42, -0.62, 0.62);
        W.window({ cx: c, y: 4.4, w: 1.5, h: 5.2, kind: 'round', lights: 1 });
      }
    }
    if (bar) { W.course(...ends, 20.2, { d: 0.3, h: 0.7 }); W.course(...ends, 21, { d: 0.85, h: 0.7, dent: true }); }
    else { W.course(...ends, 14.9, { d: 0.7, h: 0.4 }); W.arcade(...ends, 15.6, 3.7, 26, { d: 0.55, back: wall }); W.corbels(...ends, 21.2, { w: 0.95 }); W.course(...ends, 21.3, { d: 0.6, h: 0.6, dent: true }); }
    falda(S, MM, e * 17.7, 21.76, 0, 31.13, -40.5, 24, 'lati');
    if (!bar) { // campanili: gli altri lati come il davanti
      const h = e > 0 ? 34 : 30, side = [[e * 25.5, 21, -e * HALF], [e * 21, 16.5, 0], [e * 16.5, 21, e * HALF]];
      side.forEach(([x, z, ry], q) => {
        const T = lato(S, M, x, z, ry), low = q === 0 ? 0 : 24; skin(T, -4.5, 4.5, low && q === 2 ? 22 : 0, h); if (!q) plinth(T, -4.5, 4.5, 0.9);
        for (const y of [h - 8.6, h - 15.8]) if (q < 2 || y > 24) T.window({ cx: 0, y, w: 2.2, h: 4.6, kind: 'round', lights: 2 });
        if (!q) T.window({ cx: 0, y: 4.4, w: 1.1, h: 4, kind: 'round', lights: 0 });
        for (const y of [9.9, h - 17.4, h - 10.2]) if (q < 2 || y > 23) T.course(-4.6, 4.6, y, { d: 0.2 });
        T.corbels(-4.2, 4.2, h - 1.7, { w: 0.92 }); T.course(-4.6, 4.6, h - 0.38, { d: 0.34 });
      });
    }
  });
  const R = lato(S, M, 0, z0, 0); skin(R, -17, 17, 0, 22, 9); plinth(R, -17, 17, 0.9); R.rake(0, 22, 34, 9, -0.2, 0.8, 0.36, trim, { steps: 2 }); R.rose(0, 26.4, 1.2);
  for (const e of [-1, 1]) R.K.box(trim, e * 16.2 - 0.8, e * 16.2 + 0.8, 0, 21.4, -0.4, 0);
  const at = roundApse(S, M, { z: z0, R: 14, h: 18, hr: 6.6, roof: tiles });
  for (let i = 0; i <= 8; i++) { const W = at(-HALF + (i * PI) / 8); if (bar) W.K.pilaster(trim, 0, 1, 17.4, 0, { w: 1, d: 0.32 }); else W.K.box(trim, -0.45, 0.45, 0, 16.8, -0.42, 0.2); }
  for (let i = 0; i < 8; i++) { const W = at(-HALF + ((i + 0.5) * PI) / 8); if (i % 2 === 0 || bar) W.window({ cx: 0, y: 6.2, w: 1.5, h: 5.4, kind: bar ? 'segment' : 'round', lights: 1, i }); if (bar) W.K.pediment(trim, 0, 12.1, 3, 0.8, -0.4, 0.45, i % 2 === 0); }
  if (!bar) for (let i = 0; i < 46; i++) { const W = at(-HALF + ((i + 0.5) * PI) / 46, 14.05); W.D.archBand(trim, 0, 16.2, 0.66, 1, 'round', 0.16, -0.26, 0.26, 6); }
}

/* =====================================================================
   Classiche e San Pietro
   ===================================================================== */
/** Lato classico su podio: ordine gigante di lesene, due file di finestre, portico di quattro colonne con il timpano. */
function ordine(W, a, b, { porch = true } = {}) {
  const { K, D, M } = W, t = M.trim, [x0, x1] = sorted(a, b), c = (x0 + x1) / 2, n = 7, s = (x1 - x0 - 1.8) / n, at = (i) => x0 + 0.9 + s * i;
  skin(W, x0, x1, 0, 24); W.solid(x0, x1, 0, 3.9, -0.6, 0.3, false); K.box(t, x0, x1, 0, 0.7, -0.62, 0); K.box(M.wall, x0, x1, 0.7, 3.5, -0.4, 0); K.box(t, x0, x1, 3.5, 3.9, -0.62, 0);
  for (let i = 0; i <= n; i++) { K.pilaster(t, at(i), 3.9, 20.9, -0.03, { w: 1.7, d: 0.4 }); if (i === n) break; const x = at(i + 0.5), mid = i > 1 && i < 5;
    W.window({ cx: x, y: 6, w: 2.2, h: 5, kind: 'flat', lights: 1 }); if (!mid || !porch) K.pediment(t, x, 11.5, 3.6, 0.9, -0.5, 0.5, i % 2 === 1); W.window({ cx: x, y: 14.6, w: 2, h: 4, kind: 'round', lights: 1 }); W.window({ cx: x, y: 1.2, w: 1.5, h: 1.6, kind: 'flat', lights: 1, sill: false, z: -0.4, t: 0.2, d: 0.16 }); }
  K.box(t, x0, x1, 20.9, 22.2, -0.5, 0); W.course(x0, x1, 22.2, { z: -0.5, d: 0.75, h: 0.8, dent: true }); K.balustrade(t, x0, x1, 24, -0.35, { h: 1.2, step: 0.75, post: 6 });
  if (!porch) return;
  const w = s * 3 + 2.2, z = -3.4; K.box(M.wall, c - w / 2, c + w / 2, 0, 3.5, z, 0); K.box(t, c - w / 2 - 0.2, c + w / 2 + 0.2, 3.5, 3.9, z - 0.2, 0); K.box(t, c - w / 2 - 0.2, c + w / 2 + 0.2, 0, 0.7, z - 0.2, 0); W.solid(c - w / 2 - 0.2, c + w / 2 + 0.2, 0, 3.9, z - 0.2, 0);
  for (let i = 0; i < 4; i++) K.column(t, c + (i - 1.5) * s, 3.9, z + 1.25, { r: 0.92, h: 17, order: 'corinthian', cap: t, seg: 26 });
  K.box(t, c - w / 2, c + w / 2, 20.9, 22.2, z + 0.2, 0); D.dentils(t, c - w / 2, c + w / 2, 22, z + 0.2, { s: 0.26, h: 0.3, d: 0.3, gap: 0.24 }); K.box(t, c - w / 2 - 0.7, c + w / 2 + 0.7, 22.3, 22.8, z - 0.5, 0); K.pediment(t, c, 22.8, w + 1.4, 4.2, z - 0.2, -z + 0.2); W.rake(c, 22.8, w + 1.4, 4.2, z / 2 - 0.1, -z + 1, 0.34, t);
}
function classicaLati(S, M) {
  flanks(S, M, 22, (W, X) => ordine(W, X(-28), X(16)));
  ordine(lato(S, M, 0, -28, 0), -22, 22);
  for (const e of [-1, 1]) { const W = lato(S, M, e * 20.6, 16, PI); skin(W, -1.4, 1.4, 0, 24); W.K.pilaster(M.trim, 0, 3.9, 20.9, -0.03, { w: 1.7, d: 0.4 }); }
}
/** San Pietro: ordine gigante di Michelangelo su tutto il perimetro, finestre con timpano, nicchie e attico. */
function sanPietroLati(S, M) {
  const t = M.trim, lungo = (W, a, b, n) => {
    const { K, D } = W, [x0, x1] = sorted(a, b), s = (x1 - x0 - 3) / n, at = (i) => x0 + 1.5 + s * i; skin(W, x0, x1, 0, 38); plinth(W, x0, x1, 1.6, 0.5);
    for (let i = 0; i <= n; i++) {
      K.pilaster(t, at(i), 1.6, 31.9, -0.03, { w: 2.5, d: 0.7 }); W.solid(at(i) - 1.3, at(i) + 1.3, 0, 10, -0.8, 0); if (i === n) break; const c = at(i + 0.5), w = Math.min(3, s * 0.36);
      W.window({ cx: c, y: 17.4, w, h: 6.4, kind: 'flat', lights: 2 }); K.pediment(t, c, 24.4, w + 2, 1.4, -0.7, 0.7, i % 2 === 0); K.balustrade(t, c - w / 2 - 0.8, c + w / 2 + 0.8, 16, -0.9, { h: 1 }); K.box(t, c - w / 2 - 1, c + w / 2 + 1, 15.6, 16, -1.1, 0);
      if (i % 2) W.niche(c, 5.4, 4.2); else { W.window({ cx: c, y: 5, w, h: 5.4, kind: 'round', lights: 2 }); K.pediment(t, c, 11, w + 1.8, 1.2, -0.6, 0.6); } W.window({ cx: c, y: 28.2, w: w * 0.7, h: 1.9, kind: 'flat', lights: 1, sill: false });
    }
    K.box(t, x0, x1, 32, 34, -0.95, 0); D.dentils(t, x0, x1, 34, -0.95, { s: 0.42, h: 0.4, d: 0.36, gap: 0.36 }); K.band(t, x0, x1, -0.95, 0, 34.4, [[0.4, 0.34], [0.85, 0.26]]); W.course(x0, x1, 37.3, { d: 0.5, h: 0.7 }); K.balustrade(t, x0, x1, 38, -0.2, { h: 1.3, step: 0.9, post: 6 });
  };
  flanks(S, M, 40, (W, X) => lungo(W, X(-84), X(-32), 5)); lungo(lato(S, M, 0, -84, 0), -40, 40, 7);
  for (const e of [-1, 1]) {
    const W = lato(S, M, e * 48, -28, -e * HALF), { K } = W; skin(W, -4, 4, 0, 46); plinth(W, -4, 4, 1.6, 0.5); for (const s of [-1, 1]) K.pilaster(t, s * 2.7, 1.6, 31.9, -0.03, { w: 2.2, d: 0.6 });
    W.portal({ cx: 0, w: 2, h: 5, kind: 'round', rings: 1, t: 0.4, dz: 0.3 }); W.window({ cx: 0, y: 14.4, w: 2, h: 5.4, kind: 'flat', lights: 2 }); K.pediment(t, 0, 20.4, 3.6, 1.1, -0.6, 0.6); W.window({ cx: 0, y: 41.2, w: 2, h: 2.6, kind: 'flat', lights: 1, sill: false }); W.course(-4, 4, 45.4, { d: 0.5, h: 0.6 });
    const B = lato(S, M, e * 44, -32, 0); skin(B, -4, 4, 0, 46); B.K.pilaster(t, e * 2.4, 1.6, 31.9, -0.03, { w: 2.2, d: 0.6 }); B.course(-4, 4, 45.4, { d: 0.5, h: 0.6 });
  }
}

/* =====================================================================
   Ortodosse, San Basilio, moschee, chiesa di basalto
   ===================================================================== */
function bizantinaLati(S, M, p) {
  const kiev = !!p.onion, t = M.trim, red = kiev ? M.gold : BM.ashlar(0xb5634a, { size: 1.5, nx: 5, ny: 16, rough: 0.88, key: 'mattoni' });
  /** Bifora sotto l'arco di mattoni. */
  const bifora = (W, x, y, w, h) => { W.window({ cx: x, y, w, h, kind: 'round', lights: 1 }); W.K.archBand(red, x, y, w + 0.8, h + 0.4, 'round', 0.34, -0.36, 0.36); };
  const strips = (W, a, b) => { if (!kiev) for (let i = 0; i < 5; i++) W.K.box(red, a, b, 1.6 + i * 1.7, 2 + i * 1.7, -0.08, 0); };
  const testata = (W, apse) => {
    skin(W, -15, 15, 0, 24, 7.2); plinth(W, -15, 15, 0.9); strips(W, -15, 15); for (const e of [-1, 1]) { W.K.pilaster(t, e * 14.2, 0.9, 23.4, -0.03, { w: 1.5, d: 0.4 }); if (!apse) W.K.pilaster(t, e * 5, 0.9, 23.4, -0.03, { w: 1.1, d: 0.3 }); }
    for (const x of apse ? [-11.4, 11.4] : [-9.6, 0, 9.6]) { bifora(W, x, 4.6, 1.7, 5); bifora(W, x, 14.2, 2.2, 6.2); }
    W.course(-15, 15, 23.4, { d: 0.6, h: 0.6, dent: true }); W.corbels(-14.9, 14.9, 23.2, { w: 0.86 }); W.rose(0, 26.7, 1.3); W.rake(0, 24, 30, 7.2, -0.15, 0.9, 0.36, t, { steps: 2 }); W.cross(0, 31.9, 0, 2.2, M.gold);
  };
  const ala = (W, a, b) => { const [x0, x1] = sorted(a, b), n = 3, s = (x1 - x0) / n; skin(W, x0, x1, 0, 24); plinth(W, x0, x1, 0.9); strips(W, x0, x1); for (let i = 0; i < n; i++) { const c = x0 + s * (i + 0.5); bifora(W, c, 4.6, 1.5, 4.6); bifora(W, c, 14, 1.6, 5.6); } for (const x of [x0 + 0.6, x1 - 0.6]) W.K.pilaster(t, x, 0.9, 23.4, -0.03, { w: 1.1, d: 0.3 }); W.course(x0, x1, 23.4, { d: 0.6, h: 0.6, dent: true }); W.corbels(x0, x1, 23.2, { w: 0.86 }); };
  for (const e of [-1, 1]) {
    testata(lato(S, M, e * 32, -6, -e * HALF), false); const N = lato(S, M, e * 15, 0, -e * HALF); ala(N, e * 9, e * 26); ala(N, e * -38, e * -21); ala(lato(S, M, e * 23.5, 9, PI), -8.5, 8.5); ala(lato(S, M, e * 23.5, -21, 0), -8.5, 8.5);
  }
  testata(lato(S, M, 0, -38, 0), true);
  const at = roundApse(S, M, { z: -38, R: 8, h: 15, dome: 0.8, roof: M.lead });
  for (let i = 0; i < 5; i++) { const W = at(-HALF + ((i + 0.5) * PI) / 5); W.window({ cx: 0, y: 5.4, w: 1.5, h: 5.6, kind: 'round', lights: 1, i }); W.K.archBand(red, 0, 5.4, 2.3, 6, 'round', 0.32, -0.36, 0.5); }
  for (let i = 0; i <= 5; i++) at(-HALF + (i * PI) / 5).K.P(t, new THREE.CylinderGeometry(0.26, 0.26, 13.6, 12), 0, 7.6, -0.2);
  for (let i = 0; i < 28; i++) at(-HALF + ((i + 0.5) * PI) / 28, 8.05).D.archBand(t, 0, 13.3, 0.6, 1, 'round', 0.15, -0.24, 0.24, 6);
  if (p.tower) for (let k = 0; k < 4; k++) { // campanile accanto alla chiesa
    const a = k * HALF, W = lato(S, M, 40 - Math.sin(a) * 5, 18 - Math.cos(a) * 5, a); skin(W, -5, 5, 0, 46); plinth(W, -5, 5, 0.9); for (const [y, w, h] of [[6, 1.6, 5], [17.6, 1.9, 6], [33.4, 3, 8.4]]) bifora(W, 0, y, w, h);
    for (const y of [14.6, 29.6, 45.4]) W.course(-5, 5, y, { d: 0.6, h: 0.6, dent: true }); for (const e of [-1, 1]) { W.K.pilaster(t, e * 4.2, 0.9, 14.6, -0.03, { w: 1.1, d: 0.3 }); W.K.pilaster(t, e * 4.2, 15.4, 29.6, -0.03, { w: 1, d: 0.26 }); W.K.pilaster(t, e * 4.2, 30.4, 45.4, -0.03, { w: 0.9, d: 0.22 }); }
  }
}

/** San Basilio: la stessa parete della hall (lesene, finestre incorniciate, kokoshnik) sui lati corti e sul retro. */
function basilioLati(S, M) {
  const verde = BM.alu(0x2f7d57, { size: 2, nx: 4, ny: 4, rough: 0.46, metal: 0.3, key: 'tetto' }), t = M.trim, tint = [verde, M.gold, M.wall, t];
  const parete = (W, a, b, n) => {
    const { K } = W, s = (b - a) / n; plinth(W, a, b, 0.9);
    for (let i = 0; i < n; i++) {
      const x = a + s * (i + 0.5); K.pilaster(t, x - s / 2 + 0.35, 0.9, 13.6, 0, { w: 0.6, d: 0.24 }); W.window({ cx: x, y: 4.4, w: 1.6, h: 4.6, kind: 'round', lights: 1 }); K.pediment(t, x, 9.5, 2.9, 0.95, -0.4, 0.4);
      const g = (r, m, z) => K.P(m, new THREE.ExtrudeGeometry(opening(x, 14.6, r * 2, r * 1.22, 'round', THREE.Shape), { depth: 0.4, bevelEnabled: false, curveSegments: 12 }), 0, 0, z); g(2.3, t, -0.5); g(1.75, tint[i % 4], -0.62); g(1.1, M.wall, -0.72); K.P(t, new THREE.ConeGeometry(0.5, 1, 4), x, 17.7, -0.3, 0, PI / 4, 0);
    }
    W.course(a, b, 13.8, { d: 0.5, h: 0.6, dent: true });
  };
  flanks(S, M, 55, (W, X) => parete(W, ...sorted(X(-13), X(13)), 5)); parete(lato(S, M, 0, -13, 0), -55, 55, 22);
}

/** Moschea: tre file di finestre, contrafforti snelli, cornici e merli su fianchi e retro. */
function moscheaLati(S, M) {
  const t = M.trim, parete = (W, a, b, n) => {
    const { K } = W, s = (b - a) / n; plinth(W, a, b, 1);
    for (let i = 0; i < n; i++) { const x = a + s * (i + 0.5); W.window({ cx: x, y: 3, w: 2, h: 3.6, kind: 'flat', lights: 2 }); K.archBand(t, x, 5.4, 2.8, 2.6, 'pointed', 0.26, -0.3, 0.3); for (const y of [12.6, 21.6]) W.window({ cx: x, y, w: 2, h: 4, kind: 'pointed', lights: 0 }); }
    for (let i = 0; i <= n; i += 2) { const x = Math.min(b - 0.7, Math.max(a + 0.7, a + s * i)); W.buttress(x, 1.4, [[11, 1.3], [20, 0.95], [28.6, 0.6]], { panel: false }); W.solid(x - 0.7, x + 0.7, 0, 11, -1.3, 0); }
    W.course(a, b, 10.4, { d: 0.3 }); W.course(a, b, 20.2, { d: 0.3 }); W.course(a, b, 28.8, { d: 0.6, h: 0.7, dent: true }); for (let i = 0, m = Math.round((b - a) / 1.48); i < m; i++) K.P(t, new THREE.ConeGeometry(0.5, 1.4, 4), a + ((b - a) * (i + 0.5)) / m, 30.7, 0.5, 0, PI / 4, 0);
  };
  flanks(S, M, 40, (W, X) => parete(W, ...sorted(X(-32), X(32)), 8)); parete(lato(S, M, 0, -32, 0), -40, 40, 10);
}

/** Hallgrímskirkja: navata tra costoloni di cemento, finestre altissime e il presbiterio tondo. */
function basaltoLati(S, M) {
  flanks(S, M, 11, (W, X) => {
    for (let z = -48; z <= -12; z += 6) { spur(W, X(z), 1, [[9, 1.7], [16, 1.2], [21.6, 0.7]], 0, { panel: false }); W.K.P(M.trim, new THREE.ConeGeometry(0.7, 2.2, 4), X(z), 22.7, -0.35, 0, PI / 4, 0); if (z < -12) W.window({ cx: X(z + 3), y: 3.4, w: 1.6, h: 13.4, lights: 2, t: 0.3 }); }
    W.course(...sorted(X(-50), X(-10)), 19.4, { d: 0.4, h: 0.5 }); plinth(W, X(-50), X(-10), 0.8, 0.2);
  });
  const R = lato(S, M, 0, -50, 0); R.rake(0, 20, 22, 10, -0.15, 0.7, 0.4, M.trim); const at = roundApse(S, M, { z: -50, R: 9, h: 17, hr: 8, roof: M.trim });
  for (let i = 0; i < 7; i++) at(-HALF + ((i + 0.5) * PI) / 7).window({ cx: 0, y: 3.4, w: 1.4, h: 11.6, lights: 0, t: 0.3, sill: false }); for (let i = 0; i <= 7; i++) { const W = at(-HALF + (i * PI) / 7); W.K.box(M.trim, -0.35, 0.35, 0, 17, -0.6, 0.2); W.K.P(M.trim, new THREE.ConeGeometry(0.6, 2, 4), 0, 18.6, -0.2, 0, PI / 4, 0); }
}

/** Tipo di monumento → vestizione e pianta delle masse (x0, x1, z0, z1): da lì si misura la distanza per le parti minute. */
const LATI = {
  gothic: [goticoLati, -28, 28, -60, 20], florence: [firenzeLati, -40, 40, -61, 38], basilica: [basilicaLati, -25, 25, -54, 24], pantheon: [classicaLati, -25, 25, -31, 16], stpeter: [sanPietroLati, -48, 48, -84, -26],
  byzantine: [bizantinaLati, -32, 45, -46, 24], domes: [basilioLati, -55, 55, -13, 10], mosque: [moscheaLati, -40, 40, -32, 30], hallgrim: [basaltoLati, -11, 11, -59, -8],
};

/** Veste fianchi, retro e absidi del monumento (coordinate della piazza), con i materiali M della sua facciata. */
export function dressSides(S, style, M, k = 1) {
  const l = LATI[style.landmark]; if (!l) return;
  const [f, x0, x1, z0, z1] = l;
  S.layer('lati').reach = Math.max(300, S.quality.reach * 1.8);
  S.zone('lati-d', { x0, x1, z0, z1, reach: 60 * k, cast: S.quality.tier !== 'low' }); S.layer('lati-d').reach = 400;
  f(S, M, style.p || {});
}
