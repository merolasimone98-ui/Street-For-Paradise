// Campo di volo dell'aeroporto: piazzale aeromobili con quattro piazzole, vie di rullaggio, pista con segnaletica e luci,
// torre di controllo con il radar, hangar di manutenzione, torri faro, recinzione, pontili d'imbarco telescopici che si
// agganciano al portello, trattori di spinta, trenini dei bagagli e gli aerei che atterrano, rullano e decollano secondo
// l'orario dei voli (airtraffic.js). Dalle vetrate e dalla terrazza si vede tutto dal vivo, anche di notte.
// - Le superfici sono strati quasi complanari: gli scostamenti di profondità (polygonOffset) evitano lo sfarfallio da lontano.
// - Aerei, trattori e carrelli leggono l'ora di gioco: stessa scena per tutti gli amici della stanza.
// - Nessuna luce aggiunta: luci di pista e torri faro sono punti e pozze additive che brillano col bloom.
// Nessun uso dell'RNG della città.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { AIRPORT as A, AIRLINES, airlineOf, roofY } from './airportdata.js';
import { Path, planeState, activeSlots, secondsOf, bridgeDock, tugState, taxiLines } from './airtraffic.js';
import { Aircraft, displayPlane, glowMaterial, glowPoints, setLiveryNight, mergeColored } from './aircraft.js';
import { BM, fitText, pictogram } from './bigmat.js';
import { LightPools } from './streetkit.js';
import { PBR, PbrBatch, canvasTexture, prng } from './pbrtex.js';
import { CITY_STYLE } from './landmarks.js';
import { audio } from './audio.js';
import { tr } from './i18n.js';
import { MOBILE } from './settings.js';

const LX = (x) => x - A.x, LZ = (z) => z - A.z; // mondo → coordinate locali dell'aerostazione
const GY = -0.09; // quota del piazzale (locale: la base dell'aerostazione è a 0,14 m)
const PLANE_Y = 0.05; // quota del piazzale nel mondo
const F1 = 6; // piano degli imbarchi
/** Strato quasi complanare: k più alto = disegnato sopra. */
const over = (m, k) => { m.polygonOffset = true; m.polygonOffsetFactor = -k * 0.8; m.polygonOffsetUnits = -k * 5; return m; };
const smooth = (k) => { const c = Math.max(0, Math.min(1, k)); return c * c * (3 - 2 * c); };

/** Nastro largo 2·half lungo un percorso (coordinate del mondo → locali). */
function ribbon(path, half, s0 = 0, s1 = path.len, off = 0) {
  const pos = [], nor = [], idx = [], S = [s0];
  for (const q of path.p) if (q.s > s0 + 0.05 && q.s < s1 - 0.05) S.push(q.s);
  S.push(s1);
  S.forEach((s, i) => {
    const a = path.at(Math.max(0, s - 0.8)), b = path.at(Math.min(path.len, s + 0.8)), p = path.at(s);
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = (b.z - a.z) / l, nz = -(b.x - a.x) / l;
    for (const e of [off - half, off + half]) { pos.push(LX(p.x + nx * e), 0, LZ(p.z + nz * e)); nor.push(0, 1, 0); }
    if (i) { const r = (i - 1) * 2; idx.push(r, r + 2, r + 1, r + 1, r + 2, r + 3); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

/* ---------- Mezzi di rampa (geometrie con i colori nei vertici) ---------- */
const box = (w, h, d, x, y, z, c) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return [g, c]; };
const wheels = (list, r, w) => list.flatMap(([x, z]) => {
  const t = new THREE.CylinderGeometry(r, r, w, 16), h = new THREE.CylinderGeometry(r * 0.55, r * 0.55, w + 0.02, 10);
  for (const g of [t, h]) { g.rotateZ(Math.PI / 2); g.translate(x, r, z); }
  return [[t, 0x1a1b1d], [h, 0xaeb4ba]];
});
const YEL = 0xf2b90f, DK = 0x23262b, GLS = 0x1c2a36;
const KIT = {
  // Trattore di spinta: basso e largo, cabina di lato, gancio davanti
  tug: () => mergeColored([box(2.5, 0.75, 5.6, 0, 0.78, 0, YEL), box(2.52, 0.16, 5.62, 0, 0.62, 0, DK), box(1.15, 0.95, 1.7, -0.6, 1.62, -1.5, YEL), box(1.17, 0.5, 1.35, -0.6, 1.72, -1.45, GLS), box(1.2, 0.07, 1.8, -0.6, 2.12, -1.5, 0xf4f5f5),
    box(0.3, 0.16, 0.3, -0.6, 2.24, -1.5, 0xff8a1a), box(1.0, 0.35, 0.7, 0, 0.55, 3.0, DK), box(0.6, 0.12, 1.1, 0, 0.42, 3.5, 0x8d949a), ...wheels([[-1.05, 1.7], [1.05, 1.7], [-1.05, -1.7], [1.05, -1.7]], 0.52, 0.42)]),
  // Trattorino dei bagagli
  tractor: () => mergeColored([box(1.35, 0.62, 2.7, 0, 0.68, 0, 0xf4f5f5), box(1.37, 0.12, 2.72, 0, 0.5, 0, 0x1f6fb5), box(1.2, 0.5, 0.8, 0, 1.12, 0.85, 0xf4f5f5), box(0.5, 0.5, 0.5, 0, 1.1, -0.5, DK), box(0.5, 0.6, 0.12, 0, 1.45, -0.78, DK),
    box(1.3, 0.06, 1.7, 0, 2.05, -0.35, 0x1f6fb5), box(0.06, 0.8, 0.06, -0.58, 1.65, 0.4, DK), box(0.06, 0.8, 0.06, 0.58, 1.65, 0.4, DK), box(0.06, 0.8, 0.06, -0.58, 1.65, -1.1, DK), box(0.06, 0.8, 0.06, 0.58, 1.65, -1.1, DK),
    box(0.42, 0.62, 0.3, 0, 1.55, -0.52, 0xf2a21a), box(0.22, 0.26, 0.24, 0, 1.92, -0.5, 0xc99572), ...wheels([[-0.6, 0.9], [0.6, 0.9], [-0.6, -0.9], [0.6, -0.9]], 0.32, 0.24)]),
  // Carrello con le valigie sotto il telo
  cart: () => {
    const rn = prng(99), l = [box(1.6, 0.1, 2.5, 0, 0.52, 0, 0x8d949a), box(0.1, 0.08, 1.0, 0, 0.45, 1.7, 0x6f767c), box(1.62, 0.06, 2.52, 0, 1.95, 0, 0x1f6fb5)];
    for (const x of [-0.76, 0.76]) for (const z of [-1.2, 1.2]) l.push(box(0.05, 1.42, 0.05, x, 1.24, z, 0x8d949a));
    const cs = [0x2c2e33, 0x8a2f3a, 0x2f5d8a, 0x3f7a5a, 0xb8863a, 0x5a4a7c, 0xc9ced3];
    for (let i = 0; i < 9; i++) l.push(box(0.42 + rn() * 0.1, 0.3 + rn() * 0.26, 0.62, (i % 3 - 1) * 0.5, 0.74 + Math.floor(i / 6) * 0.42 + rn() * 0.05, (Math.floor(i / 3) % 2 ? 0.55 : -0.5) + rn() * 0.12, cs[Math.floor(rn() * cs.length)]));
    return mergeColored([...l, ...wheels([[-0.7, 0.85], [0.7, 0.85], [-0.7, -0.85], [0.7, -0.85]], 0.24, 0.16)]);
  },
  // Autocisterna del carburante
  tanker: () => {
    const t = new THREE.CylinderGeometry(1.05, 1.05, 5.6, 22);
    t.rotateX(Math.PI / 2);
    t.scale(1.08, 0.92, 1);
    t.translate(0, 1.98, -1.1);
    return mergeColored([box(2.3, 0.26, 8.2, 0, 0.85, 0, DK), [t, 0xeef1f3], box(2.32, 0.3, 5.0, 0, 1.98, -1.1, 0x2f7d4f), box(2.3, 1.9, 1.8, 0, 1.85, 3.05, 0xf4f5f5), box(2.32, 0.75, 1.0, 0, 2.2, 3.5, GLS), box(2.1, 0.75, 0.06, 0, 2.2, 3.96, GLS),
      box(0.5, 0.14, 0.2, 0, 2.9, 3.2, 0xff8a1a), box(2.2, 0.4, 0.2, 0, 0.85, 4.05, DK), ...wheels([[-1.0, 2.9], [1.0, 2.9], [-1.0, -1.6], [1.0, -1.6], [-1.0, -2.8], [1.0, -2.8]], 0.5, 0.36)]);
  },
  // Nastro caricatore per la stiva
  loader: () => {
    const b = new THREE.BoxGeometry(0.95, 0.14, 7.2);
    b.rotateX(-0.27);
    b.translate(0, 1.72, 0.5);
    const r = new THREE.BoxGeometry(0.75, 0.03, 7.1);
    r.rotateX(-0.27);
    r.translate(0, 1.81, 0.5);
    return mergeColored([box(1.5, 0.55, 4.2, 0, 0.62, -0.6, YEL), box(0.6, 0.8, 0.7, -0.6, 1.2, -1.6, DK), [b, 0xd5d9dc], [r, 0x1c1d20], box(0.12, 1.1, 0.12, 0, 1.2, 1.2, 0x8d949a), ...wheels([[-0.65, 0.8], [0.65, 0.8], [-0.65, -1.9], [0.65, -1.9]], 0.36, 0.26)]);
  },
  // Gruppo elettrogeno di terra
  gpu: () => mergeColored([box(1.5, 1.2, 2.6, 0, 1.02, 0, 0xf4f5f5), box(1.52, 0.2, 2.62, 0, 0.5, 0, 0x1f6fb5), box(1.1, 0.5, 0.04, 0, 1.15, 1.31, DK), box(0.1, 0.08, 0.9, 0, 0.42, 1.7, 0x8d949a), ...wheels([[-0.65, 0.8], [0.65, 0.8], [-0.65, -0.8], [0.65, -0.8]], 0.28, 0.2)]),
};
/** Percorso ad anello dei mezzi sulla strada di servizio davanti all'aerostazione. */
const LOOP = new Path([[A.x, A.z + 31.4], [A.x + 98, A.z + 31.4], [A.x + 107, A.z + 38], [A.x + 116, A.z + 30], [A.x + 107, A.z + 22], [A.x + 98, A.z + 28.6], [A.x - 98, A.z + 28.6], [A.x - 107, A.z + 22], [A.x - 116, A.z + 30], [A.x - 107, A.z + 38], [A.x - 98, A.z + 31.4], [A.x, A.z + 31.4]], 3.2);
const CARS = [['tractor', 0], ['cart', -3.6], ['cart', -7.0], ['cart', -10.4], ['tanker', 150], ['tractor', 268], ['cart', 264.4], ['cart', 261]];
const TUG_PARK = A.stands.map((s) => [A.x + s + 10.5, A.z + 38.5, -2.2]);

/* ---------- Pontili ---------- */
const BR = { z0: 26.35, z1: 32.7, y0: F1, y1: 4.68, rz: 34.6, rr: 1.95 }; // corridoio fisso e rotonda
const DOCK = { x: -3.3, z: 41.2, y: 3.3 }; // centro della cabina agganciata (dalla mezzeria della piazzola)
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _e = new THREE.Euler();
const mat4 = (x, y, z, ry, rx = 0) => _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, 0, 'YXZ')), _s);

class Airfield {
  constructor(airport, tools) {
    this.airport = airport;
    this.S = airport.S;
    this.world = airport.world;
    this.tools = tools;
    this.sea = !!(CITY_STYLE[airport.cityId] && CITY_STYLE[airport.cityId].sea);
    const g = this.S.layer('ground');
    g.reach = Infinity;
    g.cast = false;
    this.S.layer('field').reach = this.S.quality.reach * 1.7;
    this.S.slopeReach = 14; // i pontili sporgono dall'aerostazione
    this.mats();
    this.buildGround();
    this.buildPaint();
    this.buildLights();
    this.buildBridges();
    this.buildTower();
    this.buildHangar();
    this.buildFence();
    this.buildEquipment();
    this.buildPlanes();
    this.S.always.push((t, dt, l, night, d) => this.update(t, dt, l, night, d));
  }

  mats() {
    const S = this.S, M = this.airport.M;
    this.M = {
      turf: over(BM.turf(0x5b7343), 1), asphalt: over(BM.asphalt(0x3c3f43, { key: 'asR' }), 2), taxi: over(BM.asphalt(0x565a5d, { key: 'asT' }), 2), slab: over(BM.slab(0xb0b1ac), 3),
      white: over(new THREE.MeshStandardMaterial({ color: 0xeceae4, roughness: 0.72 }), 5), yellow: over(new THREE.MeshStandardMaterial({ color: 0xe9ae16, roughness: 0.68 }), 5), red: over(new THREE.MeshStandardMaterial({ color: 0xb8322c, roughness: 0.7 }), 5),
      alu: M.alu, aluDark: M.aluDark, steel: M.steel, frame: M.frame, black: M.black, glass: M.glass, conc: BM.concrete(0xbdbbb4, { key: 'afc' }), pole: PBR.metal(0x8f969c, { rough: 0.42 }),
      skin: S.lit(BM.alu(0xe6eaed, { key: 'jet', nx: 3, ny: 1, metal: 0.25, rough: 0.42 }), 0.16), floor: S.lit(PBR.rubber(0x3b3f45), 0.3), led: M.led, rail: M.rail,
      bellow: PBR.rubber(0x1d1f22), vc: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.15 }),
      lamp: S.glow(BM.led(0xf4f7ff, 0.4), 0.4, 3.4),
    };
    this.M.skinIn = S.lit(BM.alu(0xe6eaed, { key: 'jet', nx: 3, ny: 1, metal: 0.25, rough: 0.42 }), 0.16);
    this.M.skinIn.side = THREE.DoubleSide;
  }

  /* ---------- Terreno, piazzale, vie di rullaggio e pista ---------- */
  buildGround() {
    const S = this.S, M = this.M, L = 'ground', T = this.lines = taxiLines();
    S.flat(L, M.turf, LX(A.fence.x0), LX(A.fence.x1), 26.4, LZ(690), GY - 0.03);
    S.flat(L, M.turf, LX(A.rwyX0 - 40), LX(A.rwyX1 + 60), LZ(690), LZ(806), GY - 0.03);
    for (const p of [T.exit, T.lane, T.out]) S.add(L, M.taxi, ribbon(p, 12.5), 0, GY - 0.01, 0);
    S.flat(L, M.slab, -106, 114, 26.2, 124, GY);
    S.flat(L, M.taxi, LX(A.rwyX0 - 34), LX(A.rwyX1 + 44), LZ(A.rwyZ - 30), LZ(A.rwyZ + 30), GY - 0.012);
    S.flat(L, M.asphalt, LX(A.rwyX0), LX(A.rwyX1), LZ(A.rwyZ - A.rwyW / 2), LZ(A.rwyZ + A.rwyW / 2), GY - 0.006);
    // Città di mare: oltre la pista la scogliera scende nell'acqua
    if (this.sea) {
      const x0 = LX(A.rwyX0 - 90), x1 = LX(174), n = 150, g = new THREE.PlaneGeometry(x1 - x0, 26, n, 6), p = g.attributes.position, rn = prng(5151);
      g.rotateX(-Math.PI / 2);
      for (let i = 0; i < p.count; i++) {
        const k = (p.getZ(i) + 13) / 26, r = k > 0.05 && k < 0.98 ? rn() - 0.5 : 0;
        p.setXYZ(i, p.getX(i) + r * 3, -k * 4.4 + r * 1.5 * Math.min(1, k * 5) + (k < 0.05 ? 0.02 : 0), p.getZ(i) + r * 2);
      }
      const f = g.toNonIndexed();
      f.computeVertexNormals();
      S.add(L, new THREE.MeshStandardMaterial({ color: 0x8a867d, roughness: 0.96 }), f, (x0 + x1) / 2, GY - 0.03, LZ(819));
    }
  }

  buildPaint() {
    const S = this.S, M = this.M, L = 'ground', T = this.lines, Y = GY + 0.012;
    const q = (m, x0, x1, z0, z1) => S.flat(L, m, x0, x1, z0, z1, Y);
    // Linee gialle di rullaggio
    S.add(L, M.yellow, ribbon(T.exit, 0.2, 50), 0, Y, 0);
    S.add(L, M.yellow, ribbon(T.lane, 0.2), 0, Y, 0);
    S.add(L, M.yellow, ribbon(T.out, 0.2, 40, T.out.len - 40), 0, Y, 0);
    for (const p of T.lead) S.add(L, M.yellow, ribbon(p, 0.2, 38), 0, Y, 0);
    for (const e of [-11.6, 11.6]) for (const p of [T.exit, T.lane]) S.add(L, M.yellow, ribbon(p, 0.08, p === T.exit ? 100 : 0, p.len, e), 0, Y, 0);
    // Posizione attesa prima della pista: due linee continue e due tratteggiate
    const hx = LX(A.holdX), hz = LZ(A.rwyZ - 34);
    for (const [dz, dash] of [[0, 0], [0.7, 0], [1.4, 1], [2.1, 1]]) {
      if (!dash) q(M.yellow, hx - 12, hx + 12, hz + dz, hz + dz + 0.3);
      else for (let x = -12; x < 12; x += 1.9) q(M.yellow, hx + x, hx + x + 0.95, hz + dz, hz + dz + 0.3);
    }
    // Piazzole: stop, area di rispetto rossa, strada di servizio
    A.stands.forEach((x) => {
      q(M.yellow, x - 2.4, x + 2.4, 41.0, 41.35);
      for (const e of [-1, 1]) {
        S.add(L, M.red, ribbon(new Path([[A.x + x + e * 5, A.z + 34.4], [A.x + x + e * 20.4, A.z + 47], [A.x + x + e * 20.4, A.z + 82]], 3), 0.1), 0, Y, 0);
      }
    });
    for (const z of [27.0, 33.2]) q(M.white, -106, 114, z - 0.07, z + 0.07);
    for (let x = -104; x < 112; x += 5) q(M.white, x, x + 2.4, 30.03, 30.13);
    for (let x = -106; x < 114; x += 1.2) q(M.white, x, x + 0.6, 33.42, 33.54);
    // Pista: bordi, mezzeria, soglie, zona di contatto
    const w = A.rwyW / 2, cz = LZ(A.rwyZ), xa = LX(A.rwyX0), xb = LX(A.rwyX1);
    for (const e of [-1, 1]) q(M.white, xa + 4, xb - 4, cz + e * (w - 1.2) - 0.45, cz + e * (w - 1.2) + 0.45);
    for (let x = xb - 80; x > xa + 100; x -= 50) q(M.white, x - 30, x, cz - 0.45, cz + 0.45);
    for (const [x0, s] of [[xb - 6, -1], [xa + 6, 1]]) {
      for (let i = 0; i < 6; i++) for (const e of [-1, 1]) { const z = cz + e * (2.7 + i * 3.3); q(M.white, Math.min(x0, x0 + s * 30), Math.max(x0, x0 + s * 30), z - 0.9, z + 0.9); }
      for (const e of [-1, 1]) {
        const a = x0 + s * 96;
        q(M.white, Math.min(a, a + s * 45), Math.max(a, a + s * 45), cz + e * 9 - 3, cz + e * 9 + 3);
        for (let k = 0; k < 3; k++) { const b = a + s * 70; q(M.white, Math.min(b, b + s * 22), Math.max(b, b + s * 22), cz + e * (6.4 + k * 3.1) - 0.9, cz + e * (6.4 + k * 3.1) + 0.9); }
      }
      // Frecce gialle fuori soglia
      for (let k = 0; k < 2; k++) for (const e of [-1, 1]) {
        const g = new THREE.PlaneGeometry(1.1, 24);
        g.rotateX(-Math.PI / 2);
        S.add(L, M.yellow, g, x0 - s * (17 + k * 14), Y, cz + e * 8, 0, e * s * 0.72, 0);
      }
    }
    this.paintDecals(xa, xb, cz, Y);
  }

  /** Numeri a terra (pista e piazzole) e strisciate di gomma nella zona di contatto. */
  paintDecals(xa, xb, cz, Y) {
    const map = canvasTexture('af:decals', 1024, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      ['27', '09', '1', '2', '3', '4'].forEach((t, i) => {
        const x = (i % 4) * 256, y = Math.floor(i / 4) * 256;
        g.fillStyle = i < 2 ? '#ecebe5' : '#e9ae16';
        g.font = `600 ${i < 2 ? 210 : 220}px "Oswald", sans-serif`;
        g.fillText(t, x + 128, y + 138, 236);
      });
      // Gomma: strisce scure sfumate
      const rn = prng(808);
      for (let i = 0; i < 190; i++) {
        const y = 512 + 256 + (rn() + rn() + rn() - 1.5) * 150, x = rn() * 500, l = 160 + rn() * 420;
        const gr = g.createLinearGradient(x, 0, x + l, 0);
        gr.addColorStop(0, 'rgba(16,16,18,0)'); gr.addColorStop(0.25, `rgba(16,16,18,${0.12 + rn() * 0.2})`); gr.addColorStop(1, 'rgba(16,16,18,0)');
        g.fillStyle = gr;
        g.fillRect(x, y, l, 2 + rn() * 5);
      }
    }, { srgb: true, w: 1024, h: 1024 });
    const mt = over(new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.75, depthWrite: false }), 6);
    const pos = [], uv = [], nor = [], idx = [];
    /** u = verso «alto» della scritta sul terreno. */
    const decal = (cx, cy, cw, ch, x, z, w, h, ux, uz) => {
      const rx = -uz, rz = ux, b = pos.length / 3;
      for (const [a, c] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) {
        pos.push(x + rx * a * w / 2 + ux * c * h / 2, S.base + Y + 0.004, z + rz * a * w / 2 + uz * c * h / 2);
        nor.push(0, 1, 0);
        uv.push((cx + (a + 1) * cw / 2) / 1024, 1 - (cy + (1 - c) * ch / 2) / 1024);
      }
      idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
    };
    const S = this.S;
    decal(0, 512, 1024, 512, xb - 100, cz, 130, 26, 0, -1);
    decal(0, 0, 256, 256, xb - 50, cz, 13, 15, -1, 0);
    decal(256, 0, 256, 256, xa + 50, cz, 13, 15, 1, 0);
    A.stands.forEach((x, i) => decal(((i + 2) % 4) * 256, Math.floor((i + 2) / 4) * 256, 256, 256, x + 4.2, 80, 6, 6, 0, -1));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const m = new THREE.Mesh(geo, mt);
    m.receiveShadow = true;
    m.renderOrder = 1;
    S.layer('ground').group.add(m);
  }

  /* ---------- Luci di pista e di rullaggio ---------- */
  buildLights() {
    const S = this.S, L = [], cz = A.rwyZ, w = A.rwyW / 2 + 1.6, y = 0.45;
    const at = (x, z, c, s, k = 0, h = y) => L.push([LX(x), h, LZ(z), c, s, k]);
    for (let x = A.rwyX0; x <= A.rwyX1; x += 32) for (const e of [-1, 1]) at(x, cz + e * w, x < A.rwyX0 + 220 ? 0xffd58a : 0xfff3df, 2.3);
    for (let i = -5; i <= 5; i++) { at(A.rwyX1 + 1.5, cz + i * 4.2, 0x35ff7a, 2.3); at(A.rwyX0 - 1.5, cz + i * 4.2, 0xff3524, 2.3); }
    // Sentiero luminoso d'avvicinamento a est della soglia
    for (let k = 1; k <= 7; k++) for (let i = -2; i <= 2; i++) at(A.rwyX1 + k * 14, cz + i * 2.1, 0xfff3df, 2.2, 0, 0.9);
    for (let i = -6; i <= 6; i++) at(A.rwyX1 + 56, cz + i * 3.2, 0xfff3df, 1.3, 0, 0.9);
    // PAPI: due luci bianche e due rosse
    for (let i = 0; i < 4; i++) at(-4, cz - w - 9 - i * 4, i < 2 ? 0xffffff : 0xff3524, 2.3, 0, 0.7);
    for (const p of [this.lines.exit, this.lines.lane, this.lines.out]) {
      for (let s = 60; s < p.len - 50; s += 21) {
        const c = p.at(s), nx = Math.cos(c.h), nz = -Math.sin(c.h);
        for (const e of [-13.4, 13.4]) {
          const x = c.x + nx * e, z = c.z + nz * e;
          if (LX(x) > -106 && LX(x) < 114 && LZ(z) < 124) continue;
          if (Math.abs(z - cz) < 31) continue;
          at(x, z, 0x3d6bff, 1.8);
        }
        at(c.x, c.z, 0x2cf08a, 1.1, 0, 0.12);
      }
    }
    for (let i = -5; i <= 5; i++) at(A.holdX + i * 2.3, cz - 35.4, 0xff3524, 0.95, 0, 0.2);
    this.lampMat = glowMaterial();
    const p = glowPoints(L, this.lampMat);
    p.position.y = S.base - 0.14;
    S.layer('ground').group.add(p);
    // Corpi delle luci (cupolini) e aste dell'avvicinamento
    const poles = [];
    for (let k = 1; k <= 7; k++) poles.push(box(0.1, 0.9, 0.1, LX(A.rwyX1 + k * 14), 0.4, LZ(cz), 0xe0762a), box(0.08, 0.08, 9, LX(A.rwyX1 + k * 14), 0.84, LZ(cz), 0xe0762a));
    for (const q of L) if (q[4] > 1 && q[1] < 0.6) poles.push(box(0.16, 0.3, 0.16, q[0], 0.18, q[2], 0xd9b23a));
    const mesh = new THREE.Mesh(mergeColored(poles), this.M.vc);
    S.layer('field').group.add(mesh);
  }

  /* ---------- Pontili d'imbarco ---------- */
  buildBridges() {
    const S = this.S, M = this.M, B = BR, k = (B.y1 - B.y0) / (B.z1 - B.z0);
    const yAt = (z) => B.y0 + (z - B.z0) * k;
    /** Lastra inclinata lungo il corridoio: da z a z, quote relative al pavimento. */
    const slab = (mat, x0, x1, h0, h1, za = B.z0, zb = B.z1) => {
      const g = new THREE.BoxGeometry(x1 - x0, h1 - h0, zb - za), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + (p.getZ(i)) * k);
      g.computeVertexNormals();
      S.add('shell', mat, g, (x0 + x1) / 2, yAt((za + zb) / 2) + (h0 + h1) / 2, (za + zb) / 2);
    };
    A.stands.forEach((st, i) => {
      const x = st - 9, w = 1.25;
      slab(M.floor, x - w, x + w, -0.05, 0);
      slab(M.skin, x - w - 0.08, x + w + 0.08, -0.34, -0.05);
      slab(M.skin, x - w - 0.08, x + w + 0.08, 2.62, 2.8);
      slab(M.led, x - 0.09, x + 0.09, 2.585, 2.62, B.z0 + 0.3, B.z1 - 0.3);
      for (const e of [-1, 1]) {
        const a = Math.min(x + e * w, x + e * (w + 0.08)), b = Math.max(x + e * w, x + e * (w + 0.08));
        slab(M.skin, a, b, -0.05, 0.86);
        slab(M.skin, a, b, 2.12, 2.62);
        const g = new THREE.PlaneGeometry(B.z1 - B.z0, 1.26), p = g.attributes.position;
        for (let v = 0; v < p.count; v++) p.setY(v, p.getY(v) + p.getX(v) * -k * 1);
        g.rotateY(Math.PI / 2);
        S.add('shell', M.rail, g, x + e * (w + 0.04), yAt((B.z0 + B.z1) / 2) + 1.49, (B.z0 + B.z1) / 2);
        for (let q = 0; q <= 4; q++) { const z = B.z0 + 0.05 + ((B.z1 - B.z0 - 0.1) * q) / 4; S.box('shell', M.frame, a - 0.01, b + 0.01, yAt(z) - 0.3, yAt(z) + 2.75, z - 0.05, z + 0.05); }
        S.solid(a - 0.05, b + 0.05, B.y1 - 0.4, B.y0 + 2.9, B.z0 - 0.2, B.z1 + 0.1);
        S.cam(a - 0.02, b + 0.02, B.y1 - 0.4, B.y0 + 2.9, B.z0, B.z1);
      }
      S.slope({ x0: x - w, x1: x + w, y0: B.y1, y1: B.y0, z0: B.z1, z1: B.z0, flat: 0.12 });
      // Rotonda su pilastro
      const ry = B.y1, cz = B.rz, r = B.rr;
      S.cyl('shell', M.floor, r, r, 0.06, x, ry - 0.03, cz, { seg: 28 });
      S.cyl('shell', M.skin, r + 0.1, r + 0.1, 0.3, x, ry - 0.21, cz, { seg: 28 });
      S.cyl('shell', M.skin, r + 0.1, r + 0.1, 0.2, x, ry + 2.74, cz, { seg: 28 });
      S.cyl('shell', M.led, 0.5, 0.5, 0.03, x, ry + 2.63, cz, { seg: 20 });
      // Parete curva aperta verso il corridoio e verso il tunnel (che ruota tra −10° e 41°)
      const wall = (a0, a1) => { const g = new THREE.CylinderGeometry(r, r, 2.66, 20, 1, true, a0, a1 - a0); return g; };
      S.add('shell', M.skinIn, wall(1.36, Math.PI - 0.72), x, ry + 1.31, cz);
      S.add('shell', M.skinIn, wall(Math.PI + 0.72, Math.PI * 2 - 0.86), x, ry + 1.31, cz);
      S.cyl('shell', M.pole, 0.42, 0.5, ry - 0.3 - GY, x, (ry - 0.36 + GY) / 2, cz, { seg: 20 });
      S.cyl('shell', M.conc, 1.0, 1.1, 0.4, x, GY + 0.2, cz, { seg: 20 });
      S.solid(x - 2.05, x + 2.05, ry - 0.34, ry - 0.005, cz - r, cz + r);
      for (const e of [-1, 1]) S.solid(x + e * 1.75 - 0.1, x + e * 1.75 + 0.1, ry - 0.3, ry + 2.7, cz - r, cz + r);
      S.solid(x - 2, x + 2, ry - 0.3, ry + 2.7, cz + 1.35, cz + 1.95);
      for (const e of [-1, 1]) S.solid(Math.min(x + e * 1.2, x + e * 2), Math.max(x + e * 1.2, x + e * 2), ry - 0.3, ry + 2.7, cz - 1.95, cz - 1.6);
      S.cam(x - 2.1, x + 2.1, ry - 0.3, ry + 2.7, cz + 1.9, cz + 2.1);
      S.solid(x - 0.5, x + 0.5, GY, ry - 0.3, cz - 0.5, cz + 0.5);
      // Numero dell'uscita ben visibile dal piazzale
      S.sign((g, pw, ph) => { g.fillStyle = '#ffc72e'; g.fillRect(0, 0, pw, ph); fitText(g, String(i + 1), pw / 2, ph * 0.54, pw * 0.8, ph * 0.9, { align: 'center', color: '#15181d', weight: 700 }); }, 1.3, 1.3, x, ry + 3.6, cz + 0.35, 0, { px: 90, back: 0.16 });
      S.box('shell', M.black, x - 0.7, x + 0.7, ry + 2.84, ry + 4.3, cz + 0.2, cz + 0.34);
    });
    // Parti mobili: tunnel esterno, tunnel interno con cabina e gambe (istanze: una per uscita)
    const n = A.stands.length, tun = (w, h, l, z0, win) => {
      const b = new PbrBatch();
      b.add(M.floor, new THREE.BoxGeometry(w - 0.12, 0.04, l), 0, 0, z0 + l / 2);
      b.add(M.skin, new THREE.BoxGeometry(w, 0.2, l), 0, -0.12, z0 + l / 2);
      b.add(M.skin, new THREE.BoxGeometry(w, 0.14, l), 0, h, z0 + l / 2);
      b.add(M.led, new THREE.BoxGeometry(0.14, 0.03, l - 0.6), 0, h - 0.085, z0 + l / 2);
      for (const e of [-1, 1]) {
        b.add(M.skin, new THREE.BoxGeometry(0.07, win ? 0.9 : h, l), e * (w / 2 - 0.035), win ? 0.45 : h / 2, z0 + l / 2);
        if (win) {
          b.add(M.skin, new THREE.BoxGeometry(0.07, h - 2.0, l), e * (w / 2 - 0.035), 2 + (h - 2) / 2, z0 + l / 2);
          b.add(M.rail, new THREE.PlaneGeometry(l, 1.1), e * (w / 2 - 0.035), 1.45, z0 + l / 2, 0, Math.PI / 2, 0);
          for (let q = 0; q <= 3; q++) b.add(M.frame, new THREE.BoxGeometry(0.1, h + 0.1, 0.1), e * (w / 2), h / 2, z0 + 0.06 + ((l - 0.12) * q) / 3);
        }
      }
      return b;
    };
    const inst = (b) => {
      const g = new THREE.Group(), ms = b.build(g);
      return ms.map((m) => { const im = new THREE.InstancedMesh(m.geometry, m.material, n); im.castShadow = m.castShadow; im.receiveShadow = true; im.frustumCulled = false; S.layer('shell').group.add(im); return im; });
    };
    this.bOuter = inst(tun(2.35, 2.55, 5.6, 1.6, true));
    this.bInner = inst(tun(2.1, 2.36, 5.2, -5.2, true)); // origine all'estremità della cabina
    const cab = new PbrBatch();
    cab.add(M.floor, new THREE.BoxGeometry(2.7, 0.05, 2.7), 0, 0, 0.1);
    cab.add(M.skin, new THREE.BoxGeometry(2.8, 0.24, 2.8), 0, -0.15, 0.1);
    cab.add(M.skin, new THREE.BoxGeometry(2.8, 0.16, 2.8), 0, 2.5, 0.1);
    for (const e of [-1, 1]) cab.add(M.skin, new THREE.BoxGeometry(0.08, 2.5, 1.3), e * 1.36, 1.24, 0.82);
    for (let q = 0; q < 5; q++) { // soffietto che abbraccia il portello
      const z = 1.5 + q * 0.15, o = q % 2 ? 0.1 : 0;
      cab.add(M.bellow, new THREE.BoxGeometry(2.7 - o, 0.12, 0.13), 0, 2.44 - o / 2, z);
      for (const e of [-1, 1]) cab.add(M.bellow, new THREE.BoxGeometry(0.12, 2.5 - o, 0.13), e * (1.3 - o / 2), 1.2, z);
    }
    this.bCab = inst(cab);
    // Paratie curve della rotonda: girano con il tunnel e chiudono sempre l'apertura
    const shut = new PbrBatch();
    for (const e of [-1, 1]) shut.add(M.skinIn, new THREE.CylinderGeometry(BR.rr - 0.07, BR.rr - 0.07, 2.64, 12, 1, true, e < 0 ? -1.66 : 0.6, 1.06), 0, 1.31, 0);
    this.bShut = inst(shut);
    const leg = new PbrBatch();
    for (const e of [-1, 1]) {
      leg.add(M.pole, new THREE.BoxGeometry(0.2, 4.35, 0.32), e * 1.3, 2.25, 0);
      leg.add(M.bellow, new THREE.CylinderGeometry(0.42, 0.42, 0.3, 18), e * 0.75, 0.42, 0.26, 0, 0, Math.PI / 2);
      leg.add(M.bellow, new THREE.CylinderGeometry(0.42, 0.42, 0.3, 18), e * 0.75, 0.42, -0.26, 0, 0, Math.PI / 2);
    }
    leg.add(M.pole, new THREE.BoxGeometry(2.8, 0.3, 0.42), 0, 0.72, 0);
    leg.add(M.pole, new THREE.BoxGeometry(2.8, 0.26, 0.36), 0, 3.02, 0);
    this.bLeg = inst(leg);
    this.dock = A.stands.map(() => -1);
    A.stands.forEach((s, i) => this.placeBridge(i, 0));
  }

  /** Posa il pontile i: k = 1 agganciato al portello, 0 ritirato di lato. */
  placeBridge(i, k) {
    if (Math.abs(this.dock[i] - k) < 1e-4) return;
    this.dock[i] = k;
    const S = this.S, st = A.stands[i], px = st - 9, pz = BR.rz, y0 = S.base + BR.y1;
    // Punto d'aggancio e punto di riposo in coordinate polari dalla rotonda
    const dx = 9 + DOCK.x, dz = DOCK.z - pz, a1 = Math.atan2(dx, dz), l1 = Math.hypot(dx, dz);
    const a = -0.12 + (a1 + 0.12) * smooth(k * 1.25), l = 7.2 + (l1 - 7.2) * smooth((k - 0.35) / 0.65), yE = S.base + DOCK.y + (1 - k) * 0.25;
    const rx = Math.atan2(y0 - yE, l), ex = px + Math.sin(a) * l, ez = pz + Math.cos(a) * l;
    const set = (list, m) => { for (const q of list) { q.setMatrixAt(i, m); q.instanceMatrix.needsUpdate = true; } };
    set(this.bOuter, mat4(px, y0, pz, a, rx));
    set(this.bShut, mat4(px, y0, pz, a));
    set(this.bInner, mat4(ex, yE + 0.06, ez, a, rx));
    set(this.bCab, mat4(ex, yE, ez, a + (Math.PI / 2 - a1) * smooth(k * 1.6) + (1 - smooth(k * 1.6)) * 0.35));
    set(this.bLeg, mat4(px + Math.sin(a) * (l - 1.7), S.base + GY, pz + Math.cos(a) * (l - 1.7), a));
  }

  /* ---------- Torre di controllo ---------- */
  buildTower() {
    const S = this.S, M = this.M, L = 'shell', x = 133, z = 47;
    this.tower = { x, z };
    S.box(L, M.conc, x - 9, x + 9, GY, 6.4, z - 7, z + 7, { solid: true, cam: true });
    for (const y of [0.9, 3.9]) for (const e of [-1, 1]) S.box(L, M.aluDark, x - 8.2, x + 8.2, y, y + 1.7, z + e * 7.02 - 0.03, z + e * 7.02 + 0.03);
    S.box(L, M.alu, x - 9.3, x + 9.3, 6.3, 6.7, z - 7.3, z + 7.3);
    const shaft = new THREE.CylinderGeometry(2.5, 3.3, 27, 20);
    S.add(L, M.conc, shaft, x, 6.5 + 13.5, z);
    S.solid(x - 2.6, x + 2.6, 6, 34, z - 2.6, z + 2.6);
    for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + 0.6; S.add(L, M.led, new THREE.BoxGeometry(0.5, 23, 0.1), x + Math.sin(a) * 2.88, 20, z + Math.cos(a) * 2.88, -0.029 * Math.cos(a), a, 0); }
    // Sala controllo: collo svasato, ballatoio, vetrate inclinate, tetto
    S.cyl(L, M.alu, 4.4, 2.6, 2.6, x, 34.6, z, { seg: 8 });
    S.cyl(L, M.conc, 5.6, 5.6, 0.35, x, 36.05, z, { seg: 8 });
    const ring = new THREE.CylinderGeometry(5.45, 5.45, 0.06, 8, 1, true);
    S.add(L, M.pole, ring, x, 37.2, z);
    S.add(L, M.pole, ring.clone(), x, 36.7, z);
    S.cyl(L, M.aluDark, 4.3, 4.3, 0.9, x, 36.65, z, { seg: 8 });
    S.add(L, M.glass, new THREE.CylinderGeometry(5.0, 4.3, 2.9, 8, 1, true), x, 38.55, z);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, r = 4.65;
      S.add(L, M.frame, new THREE.BoxGeometry(0.12, 3.0, 0.12), x + Math.sin(a) * r, 38.55, z + Math.cos(a) * r, Math.cos(a) * 0.236, 0, -Math.sin(a) * 0.236);
      S.cyl(L, M.pole, 0.03, 0.03, 1.1, x + Math.sin(a) * 5.45, 36.75, z + Math.cos(a) * 5.45, { seg: 6 });
    }
    S.cyl(L, M.conc, 4.1, 4.1, 0.12, x, 37.12, z, { seg: 8 });
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; S.add(L, M.aluDark, new THREE.BoxGeometry(3.2, 0.85, 0.7), x + Math.sin(a) * 3.1, 37.55, z + Math.cos(a) * 3.1, 0, a, 0); S.add(L, M.led, new THREE.BoxGeometry(1.7, 0.42, 0.05), x + Math.sin(a) * 3.0, 38.2, z + Math.cos(a) * 3.0, -0.2, a + Math.PI, 0); }
    S.cyl(L, M.alu, 5.5, 5.2, 0.5, x, 40.25, z, { seg: 8 });
    S.cyl(L, M.led, 3.6, 3.6, 0.04, x, 39.98, z, { seg: 20 });
    S.cyl(L, M.alu, 1.6, 2.1, 0.9, x, 40.95, z, { seg: 16 });
    S.cyl(L, M.pole, 0.09, 0.12, 5.5, x + 2.6, 43.2, z, { seg: 8 });
    for (const [h, r] of [[42.6, 0.4], [44.2, 0.3], [45.4, 0.2]]) S.cyl(L, M.pole, 0.02, 0.02, r * 2, x + 2.6, h, z, { seg: 6, rz: Math.PI / 2 });
    // Radar rotante
    const g = this.radar = new THREE.Group(), dish = new PbrBatch();
    dish.add(M.pole, new THREE.CylinderGeometry(0.16, 0.2, 1.1, 12), 0, 0.55, 0);
    const c = new THREE.CylinderGeometry(3.4, 3.4, 1.15, 20, 1, true, -0.62, 1.24);
    c.translate(0, 0, -2.9);
    dish.add(Object.assign(M.alu.clone(), { side: THREE.DoubleSide }), c, 0, 1.5, 0);
    dish.add(M.pole, new THREE.BoxGeometry(0.1, 0.1, 1.1), 0, 1.2, 0.4);
    dish.build(g);
    g.position.set(x, S.base + 41.4, z);
    S.layer(L).group.add(g);
  }

  /* ---------- Hangar di manutenzione con un aereo ---------- */
  buildHangar() {
    const S = this.S, M = this.M, L = 'shell', x0 = -178, x1 = -128, z0 = 28, z1 = 73, H = 13.5, cx = (x0 + x1) / 2;
    S.box(L, M.alu, x0, x1, GY, H, z0, z0 + 0.4, { solid: true });
    for (const [a, b] of [[x0, x0 + 0.4], [x1 - 0.4, x1]]) S.box(L, M.alu, a, b, GY, H, z0, z1, { solid: true });
    // Tetto ad arco ribassato
    const R0 = 34, half = (x1 - x0) / 2 + 0.6, a = Math.asin(half / R0);
    const arc = new THREE.CylinderGeometry(R0, R0, z1 - z0 + 1.6, 26, 1, true, Math.PI / 2 - a, a * 2);
    arc.rotateX(Math.PI / 2);
    const roof = Object.assign(M.alu.clone(), { side: THREE.DoubleSide });
    const p = arc.attributes.position;
    // Il cilindro nasce attorno a Y: riporto l'arco sopra i muri
    for (let i = 0; i < p.count; i++) { const ax = p.getX(i), ay = p.getY(i); p.setXYZ(i, -ay, ax - Math.cos(a) * R0, p.getZ(i)); }
    arc.computeVertexNormals();
    S.add(L, roof, arc, cx, H, (z0 + z1) / 2);
    const s = new THREE.Shape();
    s.moveTo(-half, 0);
    for (let i = 0; i <= 20; i++) { const t = -a + (2 * a * i) / 20; s.lineTo(Math.sin(t) * R0, Math.cos(t) * R0 - Math.cos(a) * R0); }
    s.lineTo(half, 0);
    s.closePath();
    for (const z of [z0 + 0.1, z1 - 0.3]) S.add(L, M.aluDark, new THREE.ExtrudeGeometry(s, { depth: 0.25, bevelEnabled: false }), cx, H, z);
    S.box(L, M.aluDark, x0, x1, H - 1.6, H, z1 - 0.4, z1);
    S.sign((g, w, h) => { g.fillStyle = '#12305e'; g.fillRect(0, 0, w, h); pictogram(g, 'plane', h * 0.6, h / 2, h * 0.7, '#ffc72e'); fitText(g, 'PARADISE TECHNIK', h * 1.15, h * 0.54, w - h * 1.5, h * 0.62, { weight: 700 }); }, 22, 2.4, cx, H + 2.1, z1 + 0.02, 0, { px: 40 });
    // Portoni scorrevoli raccolti ai lati, pavimento lucido, capriate, luci, scaffali
    for (const e of [-1, 1]) for (let i = 0; i < 2; i++) { const a0 = e < 0 ? x0 + 0.4 : x1 - 5.4; S.box(L, M.alu, a0, a0 + 5, GY, H - 1.6, z1 - 0.35 - i * 0.35, z1 - 0.15 - i * 0.35, { solid: !i }); }
    const fl = S.lit(BM.concrete(0xc7c9c6, { key: 'hng', rough: 0.34, size: 6 }), 0.2);
    over(fl, 4);
    S.flat(L, fl, x0 + 0.4, x1 - 0.4, z0 + 0.4, z1 + 6, GY + 0.004);
    for (let z = z0 + 6; z < z1; z += 9) {
      S.box(L, M.frame, x0 + 0.4, x1 - 0.4, H - 0.1, H + 0.25, z - 0.12, z + 0.12);
      for (const e of [-15, -5, 5, 15]) S.box(L, M.led, cx + e - 2, cx + e + 2, H - 0.2, H - 0.12, z - 0.18, z + 0.18);
    }
    for (let i = 0; i < 5; i++) {
      const x = x0 + 3.4 + i * 3.2;
      S.box('field', M.frame, x, x + 2.8, GY, 3.2, z0 + 0.6, z0 + 1.5);
      const rn = S.rnd;
      for (let k = 0; k < 3; k++) for (let q = 0; q < 3; q++) S.box('field', [M.yellow, M.red, M.alu, M.skin][Math.floor(rn() * 4)], x + 0.15 + q * 0.88, x + 0.8 + q * 0.88, 0.2 + k * 1.05, 0.7 + k * 1.05 + rn() * 0.2, z0 + 1.5, z0 + 1.75);
    }
    // Ponteggio attorno alla coda
    for (const e of [-1, 1]) {
      const x = cx + e * 4.4;
      for (const zz of [34, 38]) S.cyl('field', M.yellow, 0.05, 0.05, 7.6, x, 3.8, zz, { seg: 6 });
      for (const y of [2.4, 4.8, 7.2]) S.box('field', M.yellow, x - 0.9, x + 0.9, y, y + 0.08, 33.8, 38.2);
    }
    displayPlane(S.layer(L).group, AIRLINES[0], cx, S.base + GY, 51.5, 1, 0);
    S.solid(cx - 2.2, cx + 2.2, 0.5, 6, 32, 69);
    S.solid(cx - 17.6, cx + 17.6, 2.4, 4, 47, 57);
  }

  /* ---------- Recinzione, torri faro, manica a vento ---------- */
  buildFence() {
    const S = this.S, M = this.M, L = 'field', f = A.fence, h = 2.5;
    const map = canvasTexture('af:net', 128, (g, w, k) => {
      g.clearRect(0, 0, w, k);
      g.strokeStyle = '#c3c9ce';
      g.lineWidth = 3.4;
      for (let i = -2; i < 6; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32 + 128, 128); g.moveTo(i * 32 + 128, 0); g.lineTo(i * 32, 128); g.stroke(); }
    }, { srgb: true });
    const net = new THREE.MeshStandardMaterial({ map, transparent: true, alphaTest: 0.12, roughness: 0.5, metalness: 0.5, side: THREE.DoubleSide });
    const run = (x0, z0, x1, z1) => {
      const len = Math.hypot(x1 - x0, z1 - z0), alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0), n = Math.round(len / 3);
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, ry = alongX ? 0 : Math.PI / 2;
      const g = new THREE.PlaneGeometry(len, h - 0.1);
      S.add(L, net, g, cx, GY + h / 2, cz, 0, ry, 0, { uv: [len / 0.34, h / 0.34] });
      for (const y of [h, 0.08]) S.add(L, M.pole, new THREE.BoxGeometry(len, 0.05, 0.05), cx, GY + y, cz, 0, ry, 0);
      for (let i = 0; i <= n; i++) {
        const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * i) / n;
        S.add(L, M.pole, new THREE.CylinderGeometry(0.04, 0.04, h + 0.1, 6), x, GY + h / 2, z);
        S.add(L, M.pole, new THREE.BoxGeometry(0.04, 0.5, 0.04), x + (alongX ? 0 : Math.sign(cx) * 0.16), GY + h + 0.2, z - (alongX ? 0.16 : 0), alongX ? -0.7 : 0, 0, alongX ? 0 : -Math.sign(cx) * 0.7);
      }
      for (let k = 0; k < 3; k++) { const o = 0.09 + k * 0.11; S.add(L, M.pole, new THREE.BoxGeometry(len, 0.018, 0.018), cx + (alongX ? 0 : Math.sign(cx) * o), GY + h + 0.12 + k * 0.12, cz - (alongX ? o : 0), 0, ry, 0); }
      if (alongX) S.solid(Math.min(x0, x1), Math.max(x0, x1), GY, h + 2, z0 - 0.08, z0 + 0.08);
      else S.solid(x0 - 0.08, x0 + 0.08, GY, h + 2, Math.min(z0, z1), Math.max(z0, z1));
      for (let i = 10; i < len - 5; i += 30) {
        const x = x0 + ((x1 - x0) * i) / len, z = z0 + ((z1 - z0) * i) / len, r2 = alongX ? Math.PI : Math.sign(cx) * Math.PI / 2;
        S.sign((g2, w, k) => { g2.fillStyle = '#f2c21b'; g2.fillRect(0, 0, w, k); g2.fillStyle = '#15181d'; g2.fillRect(0, k * 0.72, w, k * 0.28); fitText(g2, tr('ZONA AEROPORTUALE'), w / 2, k * 0.24, w * 0.9, k * 0.24, { align: 'center', color: '#15181d', weight: 700 }); fitText(g2, tr('Accesso vietato'), w / 2, k * 0.52, w * 0.86, k * 0.22, { align: 'center', color: '#15181d', weight: 500 }); fitText(g2, tr('Area videosorvegliata'), w / 2, k * 0.86, w * 0.86, k * 0.16, { align: 'center' }); },
          1.1, 0.72, x - (alongX ? 0 : -Math.sign(cx) * 0.06), GY + 1.6, z - (alongX ? 0.06 : 0), r2, { px: 130, key: 'fence' });
      }
    };
    run(LX(f.x0), 26.6, -84.2, 26.6);
    run(84.2, 26.6, LX(f.x1), 26.6);
    run(LX(f.x0), 26.6, LX(f.x0), LZ(f.z1));
    run(LX(f.x1), 26.6, LX(f.x1), LZ(f.z1));
    // Torri faro del piazzale
    const pools = [];
    for (const [x, z] of [[-100, 42], [100, 44], [-86, 122], [-28, 123], [28, 123], [90, 122]]) {
      const top = z > 100 ? 17 : 19;
      S.cyl('shell', M.pole, 0.11, 0.24, top, x, GY + top / 2, z, { seg: 10 });
      S.cyl('shell', M.conc, 0.5, 0.6, 0.5, x, GY + 0.25, z, { seg: 12 });
      const f2 = z > 100 ? -1 : 1;
      for (const e of [-0.9, -0.3, 0.3, 0.9]) { S.box('shell', M.black, x + e - 0.24, x + e + 0.24, GY + top - 0.1, GY + top + 0.42, z + f2 * 0.1 - 0.1, z + f2 * 0.1 + 0.1); S.add('shell', M.lamp, new THREE.PlaneGeometry(0.42, 0.44), x + e, GY + top + 0.16, z + f2 * 0.21, f2 * 0.5, f2 > 0 ? 0 : Math.PI, 0); }
      S.box('shell', M.pole, x - 1.25, x + 1.25, GY + top + 0.1, GY + top + 0.2, z - 0.05, z + 0.05);
      pools.push([x, GY + 0.02, z + f2 * 11, 19]);
    }
    // Proiettori sulla gronda dell'aerostazione, rivolti alle piazzole
    for (const x of [-84, -42, 0, 42, 84]) {
      const y = roofY(x) + 0.78;
      S.box('shell', M.pole, x - 1.5, x + 1.5, y - 0.24, y - 0.16, 30.2, 30.5);
      for (const e of [-1, 0, 1]) { S.box('shell', M.black, x + e - 0.3, x + e + 0.3, y - 0.18, y + 0.3, 30.28, 30.5); S.add('shell', M.lamp, new THREE.PlaneGeometry(0.52, 0.4), x + e, y + 0.06, 30.53, 0.6, 0, 0); }
      pools.push([x, GY + 0.02, 45, 23]);
    }
    pools.push([-153, GY + 0.02, 78, 24]);
    this.pools = new LightPools(S, 'ground', pools, { color: 0xdfe6ff, k: 0.52 });
    // Manica a vento
    const wx = LX(-60), wz = LZ(716);
    S.cyl('field', M.pole, 0.05, 0.08, 6, wx, 3, wz, { seg: 8 });
    this.sock = new THREE.Group();
    const parts = [];
    for (let i = 0; i < 5; i++) { const c = new THREE.CylinderGeometry(0.5 - i * 0.075, 0.42 - i * 0.075, 0.7, 14, 1, true); c.rotateX(Math.PI / 2); c.translate(0, 0, 0.35 + i * 0.7); parts.push([c, i % 2 ? 0xf4f5f5 : 0xf0561f]); }
    const sm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
    this.sock.add(new THREE.Mesh(mergeColored(parts), sm));
    this.sock.position.set(wx, S.base + 5.9, wz);
    S.layer('field').group.add(this.sock);
  }

  /* ---------- Mezzi e personale di rampa ---------- */
  buildEquipment() {
    const S = this.S, M = this.M, L = 'field';
    this.geo = {};
    const geo = (k) => this.geo[k] || (this.geo[k] = KIT[k]());
    const inst = (k, n) => { const m = new THREE.InstancedMesh(geo(k), M.vc, n); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; S.layer(L).group.add(m); return m; };
    // Attrezzature ferme accanto a ogni piazzola (fuori dal passaggio degli aerei)
    const loaders = inst('loader', 4), gpus = inst('gpu', 4), carts = inst('cart', 12);
    A.stands.forEach((x, i) => {
      loaders.setMatrixAt(i, mat4(x + 11.6, S.base + GY, 47.5, -2.3));
      gpus.setMatrixAt(i, mat4(x + 5.6, S.base + GY, 36.6, 1.5));
      for (let k = 0; k < 3; k++) carts.setMatrixAt(i * 3 + k, mat4(x + 14.4 + k * 1.9, S.base + GY, 39.5 + k * 0.6, 0.3));
      for (const [cx, cz] of [[x - 2.6, 35.2], [x + 2.6, 35.2], [x - 18.6, 48.5], [x + 18.6, 48.5]]) {
        S.cyl(L, M.red, 0.04, 0.17, 0.55, cx, GY + 0.3, cz, { seg: 12 });
        S.cyl(L, M.white, 0.085, 0.115, 0.13, cx, GY + 0.36, cz, { seg: 12 });
        S.box(L, M.red, cx - 0.2, cx + 0.2, GY, GY + 0.04, cz - 0.2, cz + 0.2);
      }
      for (const [px, pz, ry] of [[x + 7.4, 38.2, -2.2], [x + 12.6, 44.6, 2.6], [x - 5.2, 36.6, 2.4]]) S.person(L, px, GY, pz, ry, { look: { shirt: 0xe4ef3a, sleeves: 'long', pants: 0x26324a, hair: 0x2a1c12 }, state: 'idle', keep: i % 2 === 0 });
    });
    for (const m of [loaders, gpus, carts]) m.instanceMatrix.needsUpdate = true;
    // Mezzi in movimento sulla strada di servizio e trattori di spinta
    const count = {};
    for (const [k] of CARS) count[k] = (count[k] || 0) + 1;
    this.cars = {};
    for (const [k, n] of Object.entries(count)) this.cars[k] = inst(k, n);
    this.tugs = inst('tug', 4);
  }

  /* ---------- Aerei ---------- */
  buildPlanes() {
    const w = this.world;
    this.planes = Array.from({ length: 7 }, () => {
      const p = new Aircraft(w.root), b = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, material: w.staticMaterial });
      b.addShape(new CANNON.Box(new CANNON.Vec3(1.95, 2.05, 18.6)), new CANNON.Vec3(0, 3.87, -1));
      b.addShape(new CANNON.Box(new CANNON.Vec3(17.2, 0.3, 2.6)), new CANNON.Vec3(0, 3.1, 0.6));
      for (const s of [-1, 1]) b.addShape(new CANNON.Box(new CANNON.Vec3(1.2, 1.2, 2)), new CANNON.Vec3(s * 5.75, 1.78, 4.8));
      b.addShape(new CANNON.Box(new CANNON.Vec3(0.2, 3.2, 3)), new CANNON.Vec3(0, 8.6, -14.5));
      b.position.set(0, -600, 0);
      w.physics.addBody(b);
      w.bodies.push(b);
      p.phys = b;
      p.st = null;
      return p;
    });
    // Modelli in scala della mostra al secondo piano
    for (const q of this.airport.pedestals) {
      const y = this.S.base + q.y;
      this.S.cyl('f2', this.M.steel, 0.012, 0.03, 0.34, q.x, q.y + 0.17, q.z, { seg: 8 });
      displayPlane(this.S.layer('f2').group, q.airline, q.x, y + 0.24, q.z, 0.05, Math.PI / 2 + 0.35);
    }
    // Fumo delle gomme al tocco
    const map = canvasTexture('af:puff', 64, (g, w2, h) => { const r = g.createRadialGradient(w2 / 2, h / 2, 0, w2 / 2, h / 2, w2 / 2); r.addColorStop(0, 'rgba(235,236,240,0.9)'); r.addColorStop(0.5, 'rgba(225,226,232,0.4)'); r.addColorStop(1, 'rgba(220,222,230,0)'); g.fillStyle = r; g.fillRect(0, 0, w2, h); }, { srgb: true });
    this.puffs = [0, 1, 2, 3].map(() => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, opacity: 0, depthWrite: false })); s.visible = false; w.root.add(s); return s; });
  }

  /** Secondi dell'orario (movimento degli aerei). */
  get T() { return secondsOf(this.airport.now()); }

  update(t, dt, l, night, d) {
    const T = this.T, id = this.airport.cityId, w = this.world;
    this.lampMat.uniforms.uK.value = 0.16 + night * 0.95;
    this.lampMat.uniforms.uOn.value.set(1, t % 1.6 < 0.5 ? 1 : 0, t % 1 < 0.08 ? 1 : 0, 1);
    const px = window.innerHeight * Math.min(MOBILE ? 1.5 : 2, window.devicePixelRatio || 1) * 0.5;
    this.lampMat.uniforms.uPx.value = px;
    if (Math.abs((this._night ?? -1) - night) > 0.02) { this._night = night; setLiveryNight(night); }
    // Aerei
    const used = new Set();
    let noise = 0, tone = 0, land = null;
    for (const s of activeSlots(T)) {
      const st = planeState(s, T);
      if (!st) continue;
      const i = ((s % 7) + 7) % 7, p = this.planes[i];
      used.add(i);
      p.st = st;
      st.y += PLANE_Y;
      p.apply(st, airlineOf(id, s), t, dt, night);
      p.lightMat.uniforms.uPx.value = px;
      p.root.updateMatrixWorld();
      p.phys.position.set(st.x, st.y, st.z);
      p.phys.quaternion.set(p.root.quaternion.x, p.root.quaternion.y, p.root.quaternion.z, p.root.quaternion.w);
      p.phys.aabbNeedsUpdate = true;
      if (st.phase === 'landing' && T - s * 75 - 20 < 2.6) land = { st, u: T - s * 75 - 20 };
      // Rumore: decollo e inversione di spinta coprono il resto
      if (st.engines) {
        const dx = LX(st.x) - l.x, dz = LZ(st.z) - l.z, dist = Math.hypot(dx, dz, st.y - l.y);
        const v = Math.pow(st.thrust, 1.4) * Math.max(0, 1 - dist / (st.thrust > 0.6 ? 1500 : 520)) ** 1.7;
        if (v > noise) { noise = v; tone = st.thrust; }
      }
    }
    this.planes.forEach((p, i) => { if (!used.has(i) && p.st) { p.st = null; p.hide(); p.phys.position.set(0, -600, 0); p.phys.aabbNeedsUpdate = true; } });
    this.noise = noise;
    audio.jetNoise && audio.jetNoise(Math.min(1, noise * 1.25) * (d === 0 ? 0.42 : 1), tone);
    // Fumo al tocco: due sbuffi che restano indietro
    this.puffs.forEach((s, i) => {
      const on = !!land && land.u > (i >> 1) * 0.12;
      s.visible = on;
      if (!on) return;
      const u = land.u - (i >> 1) * 0.12, e = i % 2 ? 1 : -1;
      s.position.set(36 - (i >> 1) * 9 - u * 3, PLANE_Y + 0.7 + u * 0.9, A.rwyZ + e * 3.8);
      s.scale.setScalar(2 + u * 4.5);
      s.material.opacity = 0.75 * Math.max(0, 1 - u / 2.4);
    });
    if (d > 420) return;
    A.stands.forEach((s, i) => this.placeBridge(i, bridgeDock(i, T)));
    if (d < 320) {
      A.stands.forEach((s, i) => {
        const q = tugState(i, T, TUG_PARK[i]);
        this.tugs.setMatrixAt(i, mat4(LX(q.x), this.S.base + GY, LZ(q.z), q.h));
      });
      this.tugs.instanceMatrix.needsUpdate = true;
      const n = {};
      for (const [k, off] of CARS) {
        const s = (((T * 5.4 + off) % LOOP.len) + LOOP.len) % LOOP.len, a = LOOP.at(s), b = LOOP.at((s + LOOP.len - 1.6) % LOOP.len);
        const j = n[k] || 0;
        n[k] = j + 1;
        const h = Math.hypot(a.x - b.x, a.z - b.z) < 4 ? Math.atan2(a.x - b.x, a.z - b.z) : a.h;
        this.cars[k].setMatrixAt(j, mat4(LX(a.x), this.S.base + GY, LZ(a.z), h));
      }
      for (const m of Object.values(this.cars)) m.instanceMatrix.needsUpdate = true;
      this.sock.rotation.set(0.28 + Math.sin(t * 1.7) * 0.05, 1.9 + Math.sin(t * 0.6) * 0.16, 0);
    }
    this.radar.rotation.y = t * 1.1;
  }

  /** Aereo più interessante da seguire col binocolo (decollo e atterraggio prima di tutto). */
  star() {
    const rank = { landing: 6, takeoff: 6, climb: 5, approach: 5, push: 4, taxiout: 3, taxiin: 3, hold: 2, stand: 1 };
    let best = null;
    for (const p of this.planes) {
      if (!p.st) continue;
      if ((p.st.phase === 'climb' || p.st.phase === 'approach') && Math.hypot(p.st.x - A.x, p.st.z - A.z) > 900) continue;
      if (!best || rank[p.st.phase] > rank[best.st.phase]) best = p;
    }
    return best;
  }

  dispose() {
    for (const p of this.planes) p.dispose();
    for (const s of this.puffs) { s.removeFromParent(); s.material.dispose(); }
    this.lampMat.dispose();
    audio.jetNoise && audio.jetNoise(0, 0);
  }
}

export function buildAirfield(airport, tools) {
  return new Airfield(airport, tools);
}
