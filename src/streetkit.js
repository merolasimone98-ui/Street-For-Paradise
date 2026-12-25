// Arredo urbano dei grandi piazzali (aeroporto, stazione, Centro Civico): lampioni con luce soffusa, panchine, pensiline,
// cestini, dissuasori, fioriere, alberi, portabici, carrelli, aste con bandiere, tabelloni luminosi, stalli e mezzi in sosta.
// Tutto passa da BigSite (bigbuild.js): geometrie unite per materiale, collider nei corpi composti della città.
// - ParkedFleet: mezzi fermi (taxi in attesa, auto a noleggio, auto parcheggiate) «cotti» in quattro mesh istanziate per
//   modello, con la stessa carrozzeria dei veicoli veri; ognuno ha il suo corpo fisico e si può nascondere (quando lo
//   noleggi o sali sul taxi).
// - LightPools: pozze di luce calda sotto i lampioni (sprite additive a terra): nessuna luce in più.
// - BoardScreen: tabelloni con gli orari disegnati su canvas, aggiornati solo quando cambia il testo.
// Nessun uso dell'RNG della città.
import * as THREE from 'three';
import { buildModelMesh, SPECS } from './vehicle.js';
import { VEHICLE_MODELS } from './items.js';
import { softBox, PBR, prng, canvasTexture, coarseGeometry } from './pbrtex.js';
import { BM, panoramicGlass, frostedGlass, pictogram, fitText, shopSign, wayfinding } from './bigmat.js';
import { CROWD } from './crowd.js';
import { blossoms, treeCrown, hedgeCloud, hedgeFringe, hedgeMaterial, leafCushion } from './foliage.js';
import { tr } from './i18n.js';

/* =====================================================================
   Mezzi in sosta
   ===================================================================== */
const BAKED = new Map();
const _v = new THREE.Vector3();
const _nm = new THREE.Matrix3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const _c = new THREE.Color();

/** Modello vero di un mezzo in sosta: il taxi è una berlina gialla con l'insegna sul tetto. */
const realModel = (model) => (model === 'taxi' ? 'berlina' : model);
export const TAXI_YELLOW = 0xf2c200;

/** Unisce le mesh di un veicolo in 5 gruppi: vernice, vetri, parti metalliche, fanali e resto (colori nei vertici). */
function bakeVehicle(model) {
  if (BAKED.has(model)) return BAKED.get(model);
  const def = VEHICLE_MODELS[realModel(model)];
  const { group, layout } = buildModelMesh(realModel(model), 0xffffff, { flat: true });
  group.updateMatrixWorld(true);
  const parts = { paint: [], glass: [], metal: [], rest: [], lamp: [] };
  group.traverse((o) => {
    if (!o.isMesh || !o.visible || !o.geometry.attributes.position) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    // Minuterie dell'abitacolo: dietro i vetri scuri di un'auto ferma non si vedono
    const g = o.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    if (g.boundingSphere.radius < 0.018) return;
    const key = m.userData && m.userData.paint ? 'paint' : m.transparent ? 'glass' : m.emissive && m.emissive.getHex() && m.emissiveIntensity > 0.01 ? 'lamp' : m.metalness > 0.6 ? 'metal' : 'rest';
    parts[key].push([g, o.matrixWorld, m.color]);
  });
  const out = {};
  for (const [k, list] of Object.entries(parts)) {
    if (!list.length) continue;
    let n = 0, ni = 0;
    for (const [g] of list) { n += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), idx = new Uint32Array(ni);
    let vo = 0, io = 0;
    for (const [g, mw, c] of list) {
      const p = g.attributes.position, nn = g.attributes.normal;
      _nm.getNormalMatrix(mw);
      for (let i = 0; i < p.count; i++) {
        _v.fromBufferAttribute(p, i).applyMatrix4(mw).toArray(pos, (vo + i) * 3);
        if (nn) _v.fromBufferAttribute(nn, i).applyMatrix3(_nm).normalize().toArray(nor, (vo + i) * 3);
        c.toArray(col, (vo + i) * 3);
      }
      const cnt = g.index ? g.index.count : p.count, flip = mw.determinant() < 0;
      for (let i = 0; i < cnt; i += 3) {
        const a = g.index ? [g.index.array[i], g.index.array[i + 1], g.index.array[i + 2]] : [i, i + 1, i + 2];
        idx[io + i] = a[0] + vo; idx[io + i + 1] = a[flip ? 2 : 1] + vo; idx[io + i + 2] = a[flip ? 1 : 2] + vo;
      }
      vo += p.count;
      io += cnt;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    if (k !== 'paint' && k !== 'glass') geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.userData.shared = true;
    out[k] = geo;
  }
  group.traverse((o) => { if (o.isMesh && !o.geometry.userData.shared) o.geometry.dispose(); });
  const s = { ...SPECS[def.kind], ...(def.spec || {}) };
  const bb = new THREE.Box3().setFromBufferAttribute(out.paint.attributes.position);
  for (const g of Object.values(out)) bb.union(new THREE.Box3().setFromBufferAttribute(g.attributes.position));
  const b = { geos: out, size: bb.getSize(new THREE.Vector3()), y0: Math.min(0, bb.min.y), spec: s, roofY: layout ? layout.roofY : bb.max.y, cz: layout ? (layout.cz0 + layout.cz1) / 2 : 0 };
  BAKED.set(model, b);
  return b;
}

const FAR_CELL = { bike: 0.05, kick: 0.04, scooter: 0.06, moto: 0.06, quad: 0.07 };
const NEAR_FLEET = 24; // entro questa distanza il mezzo in sosta ha il modello completo

export class ParkedFleet {
  /**
   * list: [{ model, color, x, z, y?, ry, tag }] in coordinate locali dell'edificio (ry 0 = muso verso +Z locale).
   * Da vicino il modello completo, da lontano quello semplificato: ogni gruppo istanziato contiene solo i mezzi che servono.
   */
  constructor(S, layer, list) {
    this.S = S;
    this.list = list.map((o) => ({ ...o, on: true, near: false }));
    const mats = {
      paint: new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0.45, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.2 }),
      glass: new THREE.MeshPhysicalMaterial({ color: 0x10171f, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0, envMapIntensity: 1.5 }),
      metal: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.9, roughness: 0.28 }),
      rest: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }),
      lamp: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.15 }),
    };
    // Di notte la luce dei lampioni e delle pensiline arriva anche sulle carrozzerie (nessuna luce in più in scena)
    for (const k of ['paint', 'metal', 'rest', 'lamp']) {
      mats[k].onBeforeCompile = (sh) => {
        sh.uniforms.uFill = CROWD.uFill;
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uFill;')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * uFill * 0.55;');
      };
      mats[k].customProgramCacheKey = () => 'sk-fleet';
    }
    const byModel = new Map();
    this.list.forEach((o, i) => {
      if (!byModel.has(o.model)) byModel.set(o.model, []);
      byModel.get(o.model).push(i);
    });
    this.groups = [];
    for (const [model, ids] of byModel) {
      const b = bakeVehicle(model), n = ids.length, sets = { near: [], far: [] };
      const make = (set, geo, mat, paint = false, cast = true) => {
        const m = new THREE.InstancedMesh(geo, mat, n);
        m.castShadow = cast;
        m.receiveShadow = true;
        m.count = 0;
        if (paint) m.setColorAt(0, _c.set(0xffffff));
        S.layer(layer).group.add(m);
        sets[set].push({ m, paint });
      };
      if (!b.far) {
        b.far = {};
        const kind = VEHICLE_MODELS[realModel(model)].kind;
        for (const [k, geo] of Object.entries(b.geos)) b.far[k] = coarseGeometry(geo, FAR_CELL[kind] || 0.085);
      }
      for (const [k, geo] of Object.entries(b.geos)) make('near', geo, mats[k], k === 'paint', k !== 'glass');
      for (const [k, geo] of Object.entries(b.far)) make('far', geo, mats[k], k === 'paint', k === 'paint' || k === 'rest');
      if (model === 'taxi') {
        // Insegna luminosa sul tetto
        const map = canvasTexture('sk:taxi', 256, (g, w, h) => {
          g.fillStyle = '#ffd21f';
          g.fillRect(0, 0, w, h);
          g.fillStyle = '#141414';
          g.font = '700 58px "Oswald", sans-serif';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText('TAXI', w / 2, h / 2 + 4);
        }, { srgb: true, w: 256, h: 64 });
        const lamp = S.glow(new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.4, roughness: 0.4 }), 0.35, 1.7);
        const geo = new THREE.BoxGeometry(0.66, 0.2, 0.17);
        geo.translate(0, b.roofY + 0.11, b.cz);
        make('near', geo, lamp);
        make('far', geo, lamp);
      }
      const G = { model, ids, sets, b };
      this.groups.push(G);
      for (const id of ids) {
        const o = this.list[id];
        o.color = o.color ?? (model === 'taxi' ? TAXI_YELLOW : VEHICLE_MODELS[model].colors[0]);
        o.size = b.size;
        o.body = S.mover([[b.size.x, b.size.y, b.size.z, 0, b.size.y / 2, 0]], o.x, o.y || 0, o.z);
        o.body.quaternion.setFromEuler(0, S.wa(o.ry || 0), 0);
        o.body.aabbNeedsUpdate = true;
      }
      this.pack(G);
    }
    this.wait = 0;
    S.tick((t, dt, l) => {
      this.wait -= dt;
      if (this.wait > 0) return;
      this.wait = 0.35;
      for (const G of this.groups) {
        let ch = false;
        for (const id of G.ids) {
          const o = this.list[id], d = Math.hypot(o.x - l.x, o.z - l.z), near = d < NEAR_FLEET + (o.near ? 3 : 0);
          if (near !== o.near) { o.near = near; ch = true; }
        }
        if (ch) this.pack(G);
      }
    });
  }

  /** Riempie le istanze vicine e lontane di un modello con i mezzi presenti. */
  pack(G) {
    for (const [set, want] of [['near', true], ['far', false]]) {
      let n = 0;
      for (const id of G.ids) {
        const o = this.list[id];
        if (!o.on || o.near !== want) continue;
        _q.setFromAxisAngle(UP, o.ry || 0);
        _m.compose(_v.set(o.x, this.S.base + (o.y || 0) - G.b.y0, o.z), _q, _s.setScalar(1));
        for (const { m, paint } of G.sets[set]) { m.setMatrixAt(n, _m); if (paint) m.setColorAt(n, _c.set(o.color)); }
        n++;
      }
      for (const { m, paint } of G.sets[set]) { m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; if (paint) m.instanceColor.needsUpdate = true; if (n) m.computeBoundingSphere(); }
    }
  }

  /** Mostra o toglie un mezzo (con il suo corpo fisico). */
  set(i, on) {
    const o = this.list[i];
    if (!o || o.on === on) return;
    o.on = on;
    o.body.collisionResponse = on;
    this.pack(this.groups.find((G) => G.ids.includes(i)));
  }
}

/* =====================================================================
   Luce a terra
   ===================================================================== */
export class LightPools {
  /** Pozze di luce sotto i lampioni: un'unica mesh additiva, accesa con la notte. */
  constructor(S, layer, list, { color = 0xffd7a0, k = 0.34 } = {}) {
    const n = list.length;
    if (!n) return;
    const pos = new Float32Array(n * 12), uv = new Float32Array(n * 8), idx = [];
    list.forEach(([x, y, z, r], i) => {
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], j) => {
        pos.set([x + a * r, S.base + y + 0.03, z + b * r], (i * 4 + j) * 3);
        uv.set([(a + 1) / 2, (b + 1) / 2], (i * 4 + j) * 2);
      });
      idx.push(i * 4, i * 4 + 2, i * 4 + 1, i * 4, i * 4 + 3, i * 4 + 2);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const map = canvasTexture('sk:pool', 128, (g, w, h) => {
      g.fillStyle = '#000';
      g.fillRect(0, 0, w, h);
      const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.35, 'rgba(255,255,255,0.55)');
      gr.addColorStop(0.7, 'rgba(255,255,255,0.14)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    }, { srgb: true });
    this.mat = new THREE.MeshBasicMaterial({ color, map, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.visible = false;
    this.mesh.renderOrder = 1;
    S.layer(layer).group.add(this.mesh);
    S.tick((t, dt, l, night) => {
      const o = night * k;
      if (Math.abs(o - this.mat.opacity) < 0.004) return;
      this.mat.opacity = o;
      this.mesh.visible = o > 0.01;
    });
  }
}

/* =====================================================================
   Tabelloni luminosi
   ===================================================================== */
export class BoardScreen {
  /**
   * Schermo su canvas condiviso da più pannelli. draw(g, w, h) disegna; key() = firma del contenuto: si ridisegna solo
   * quando cambia (controllata ogni `every` secondi, solo se il giocatore è abbastanza vicino).
   */
  constructor(S, w, h, { key, draw, every = 1, reach = 120 }) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    this.c = c;
    this.g = c.getContext('2d');
    this.S = S;
    this.key = key;
    this.draw = draw;
    this.sig = null;
    this.tex = new THREE.CanvasTexture(c);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    this.tex.userData.sign = true;
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false });
    this.wait = 0;
    S.tick((t, dt, l, night, d) => {
      this.wait -= dt;
      if (this.wait > 0 || d > reach) return;
      this.wait = every;
      this.refresh();
    });
  }

  refresh() {
    const k = this.key();
    if (k === this.sig) return;
    this.sig = k;
    this.draw(this.g, this.c.width, this.c.height);
    this.tex.needsUpdate = true;
  }

  /** Pannello di w × h metri in (x, y, z), rivolto verso ry; two = anche sul retro (a `two` metri). */
  panel(layer, w, h, x, y, z, ry = 0, two = 0) {
    const S = this.S;
    for (const [e, on] of [[0, true], [Math.PI, two > 0]]) {
      if (!on) continue;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.mat);
      const r = ry + e, o = two / 2;
      m.position.set(x + Math.sin(r) * o, S.base + y, z + Math.cos(r) * o);
      m.rotation.y = r;
      S.layer(layer).group.add(m);
    }
  }
}

/* =====================================================================
   Arredi
   ===================================================================== */
/** Materiali dell'arredo urbano (ogni piazzale registra la propria luce). */
export function streetMats(S) {
  return {
    pole: PBR.metal(0x3a3f46, { rough: 0.45 }),
    steel: PBR.metal(0xc4c9ce, { rough: 0.32 }),
    wood: PBR.wood(0x9a6b42, { rough: 0.62 }),
    conc: BM.concrete(0xc9c6be, { key: 'skc', size: 3 }),
    dark: BM.paint(0x23262b, { rough: 0.5 }),
    green: BM.paint(0x2f6b4a, { rough: 0.5 }),
    white: BM.paint(0xcfcfc8, { rough: 0.62 }), // non oltre: al sole i bianchi puri accendono il bloom
    line: new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.62, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    lineY: new THREE.MeshStandardMaterial({ color: 0xf0b81a, roughness: 0.62, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    lineB: new THREE.MeshStandardMaterial({ color: 0x2b64b8, roughness: 0.62, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    soil: new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 1 }),
    grass: new THREE.MeshStandardMaterial({ color: 0x557f3c, roughness: 1 }),
    leaf: new THREE.MeshStandardMaterial({ color: 0x4b7a38, roughness: 0.88 }),
    leaf2: new THREE.MeshStandardMaterial({ color: 0x5f8d3f, roughness: 0.88 }),
    trunk: new THREE.MeshStandardMaterial({ color: 0x5b4433, roughness: 1 }),
    glass: panoramicGlass({ tint: 0xcfe3e8, opacity: 0.12 }),
    lamp: S.glow(BM.led(0xffe2b4, 0.35), 0.35, 2.6),
    flowers: [0xd9455b, 0xf2c94c, 0xf6f3ee, 0x9a62b8, 0xe8803a].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, side: THREE.DoubleSide })),
  };
}

export const Street = {
  /** Lampione LED: palo rastremato, 1 o 2 bracci, testa luminosa e luce soffusa a terra. ry = verso del braccio. */
  lamp(S, L, M, x, y, z, { h = 7.5, ry = 0, arms = 1, pools = null, r = 7 } = {}) {
    S.cyl(L, M.conc, 0.26, 0.3, 0.3, x, y + 0.15, z, { seg: 14 });
    S.cyl(L, M.pole, 0.055, 0.1, h, x, y + h / 2, z, { seg: 12 });
    for (let i = 0; i < arms; i++) {
      const a = ry + i * Math.PI, dx = Math.sin(a), dz = Math.cos(a);
      S.add(L, M.pole, new THREE.CylinderGeometry(0.035, 0.045, 1.5, 8), x + dx * 0.72, y + h + 0.08, z + dz * 0.72, Math.cos(a) * (Math.PI / 2 - 0.12), 0, -Math.sin(a) * (Math.PI / 2 - 0.12));
      S.add(L, M.pole, softBox(0.34, 0.07, 0.78, 0.03, 2), x + dx * 1.55, y + h + 0.18, z + dz * 1.55, 0, a, 0);
      S.add(L, M.lamp, new THREE.BoxGeometry(0.26, 0.02, 0.62), x + dx * 1.55, y + h + 0.135, z + dz * 1.55, 0, a, 0);
      S.lamp(x + dx * 1.55, y + h - 0.3, z + dz * 1.55, -3, 9);
      if (pools) pools.push([x + dx * 1.55, y, z + dz * 1.55, r]);
    }
    S.solid(x - 0.14, x + 0.14, y, y + h, z - 0.14, z + 0.14);
  },

  /** Lanterna bassa con il diffusore satinato: luce soffusa a terra e sulle facciate. */
  lantern(S, L, M, x, y, z, { h = 3.3, pools = null, r = 5 } = {}) {
    S.cyl(L, M.conc, 0.2, 0.23, 0.16, x, y + 0.08, z, { seg: 16 });
    S.cyl(L, M.pole, 0.05, 0.065, h, x, y + h / 2, z, { seg: 12 });
    for (const [r0, r1, dy, dh] of [[0.13, 0.08, 0, 0.1], [0.2, 0.2, 0.74, 0.035], [0.06, 0.19, 0.81, 0.11]]) S.cyl(L, M.pole, r0, r1, dh, x, y + h + dy, z, { seg: 20 });
    S.cyl(L, M.lamp, 0.085, 0.085, 0.56, x, y + h + 0.38, z, { seg: 14 });
    S.cyl(L, M.shade || (M.shade = frostedGlass(0xfff1da, 0.4)), 0.17, 0.15, 0.66, x, y + h + 0.39, z, { seg: 20, open: true });
    S.lamp(x, y + h - 0.1, z, -2, 6);
    if (pools) pools.push([x, y, z, r]);
    S.solid(x - 0.1, x + 0.1, y, y + h, z - 0.1, z + 0.1);
  },

  /** Panchina moderna (cemento e doghe) con [E] per sedersi: facing 0 = si guarda verso +Z. */
  bench(S, L, M, x, y, z, facing, { len = 1.9, prefix, place = 'site', back = true } = {}) {
    const c = Math.cos(facing), s = Math.sin(facing);
    const at = (dx, dy, dz, geo, mat, rx = 0) => {
      geo.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, facing, 0, 'YXZ')));
      S.add(L, mat, geo, x + dx * c + dz * s, y + dy, z - dx * s + dz * c);
    };
    for (const e of [-1, 1]) at(e * (len / 2 - 0.28), 0.2, 0, softBox(0.16, 0.4, 0.44, 0.02, 1), M.conc);
    for (let i = 0; i < 4; i++) at(0, 0.44, -0.18 + i * 0.12, softBox(len, 0.045, 0.1, 0.012, 1), M.wood);
    if (back) {
      for (let i = 0; i < 3; i++) at(0, 0.62 + i * 0.13, -0.27 - i * 0.03, softBox(len, 0.1, 0.035, 0.012, 1), M.wood, -0.22);
      for (const e of [-1, 1]) at(e * (len / 2 - 0.28), 0.62, -0.26, new THREE.BoxGeometry(0.05, 0.6, 0.03), M.pole, -0.22);
    }
    S.solidY(x, y + 0.23, z, len, 0.46, 0.5, facing);
    if (back) S.solidY(x - 0.3 * s, y + 0.5, z - 0.3 * c, len, 0.95, 0.1, facing);
    const b = S.world.addBench(prefix || S.id, S.wx(x), S.base + y, S.base + y + 0.47, S.wz(z), S.wa(facing), len, place);
    b.local = { x, y, z, facing };
    return b;
  },

  /** Cestino per la raccolta: corpo a doghe d'acciaio, coperchio e bocchetta. */
  bin(S, L, M, x, y, z) {
    S.cyl(L, M.dark, 0.21, 0.19, 0.78, x, y + 0.45, z, { seg: 20 });
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; S.add(L, M.steel, new THREE.BoxGeometry(0.028, 0.74, 0.012), x + Math.sin(a) * 0.216, y + 0.46, z + Math.cos(a) * 0.216, 0, a, 0); }
    S.cyl(L, M.steel, 0.225, 0.225, 0.03, x, y + 0.86, z, { seg: 20 });
    S.cyl(L, M.dark, 0.1, 0.1, 0.034, x, y + 0.866, z, { seg: 16 });
    S.solid(x - 0.2, x + 0.2, y, y + 0.88, z - 0.2, z + 0.2);
  },

  /** Isola ecologica a tre bocche (carta, plastica, altro). */
  recycle(S, L, M, x, y, z, ry = 0) {
    const c = Math.cos(ry), s = Math.sin(ry);
    [M.lineB, M.lineY, M.green].forEach((m, i) => {
      const dx = (i - 1) * 0.42;
      S.soft(L, M.steel, 0.4, 0.92, 0.42, x + dx * c, y + 0.48, z - dx * s, 0.03, ry);
      S.soft(L, m, 0.32, 0.16, 0.44, x + dx * c, y + 0.78, z - dx * s, 0.02, ry);
    });
    S.solidY(x, y + 0.48, z, 1.3, 0.96, 0.44, ry);
  },

  /** Fila di dissuasori d'acciaio tra due punti. */
  bollards(S, L, M, x0, z0, x1, z1, y, step = 1.9) {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / step));
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * i) / n;
      S.cyl(L, M.steel, 0.075, 0.075, 0.86, x, y + 0.43, z, { seg: 14 });
      S.cyl(L, M.lamp, 0.078, 0.078, 0.03, x, y + 0.74, z, { seg: 14 });
      S.add(L, M.steel, new THREE.SphereGeometry(0.075, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), x, y + 0.86, z);
      S.solid(x - 0.08, x + 0.08, y, y + 0.92, z - 0.08, z + 0.08);
    }
  },

  /** Fioriera lunga con siepe e fiori. */
  planter(S, L, M, x, y, z, w, d, { flowers = true, hedge = 0.5 } = {}) {
    S.soft(L, M.conc, w, 0.5, d, x, y + 0.25, z, 0.04);
    S.box(L, M.soil, x - w / 2 + 0.08, x + w / 2 - 0.08, y + 0.48, y + 0.51, z - d / 2 + 0.08, z + d / 2 - 0.08);
    const n = Math.max(1, Math.round(Math.max(w, d) / 0.55)), rn = prng(Math.round(Math.abs(x * 31 + z * 17)) + 5), ax = w >= d, hh = 0.2 + hedge * 0.5;
    S.add(L, S.leaves(), hedgeCloud(rn, Math.max(w, d) - 0.26, hh, Math.min(w, d) - 0.26, S.quality.density * 0.6), x, y + 0.5, z, 0, ax ? 0 : Math.PI / 2, 0, { uv: 'keep' });
    if (flowers) Street.flowers(S, L, M, Array.from({ length: n * 5 }, () => {
      const u = (rn() - 0.5) * (Math.max(w, d) - 0.36), v = (rn() - 0.5) * (Math.min(w, d) - 0.36);
      return [x + (ax ? u : v), y + 0.52 + hh + rn() * 0.03, z + (ax ? v : u), 0.05 + rn() * 0.02, Math.floor(rn() * 5), (rn() - 0.5) * 0.9, (rn() - 0.5) * 0.9];
    }));
    S.solid(x - w / 2, x + w / 2, y, y + 0.5 + hedge * 0.9, z - d / 2, z + d / 2);
  },

  /** Fiori sparsi: list = [[x, y, z, raggio, colore 0-4, verso x, verso z], …], corolle vere con il bottone giallo (arancio sul giallo). */
  flowers(S, L, M, list) {
    for (let c = 0; c < 5; c++) {
      const f = list.filter((q) => q[4] === c).map(([x, y, z, r, , ox, oz]) => [x, y, z, r, ox, oz]);
      if (!f.length) continue;
      const g = blossoms(f);
      S.add(L, M.flowers[c], g.petals, 0, 0, 0, 0, 0, 0, { uv: 'keep' });
      S.add(L, M.flowers[c === 1 ? 4 : 1], g.hearts, 0, 0, 0, 0, 0, 0, { uv: 'keep' });
    }
  },

  /** Aiuola bombata di raggio r e altezza h: cuscino di foglie con n fiori di due colori. */
  flowerBed(S, L, M, x, y, z, r, h, n, seed) {
    const rn = prng(seed), c0 = Math.floor(rn() * 5), c1 = (c0 + 1 + Math.floor(rn() * 4)) % 5;
    S.add(L, S.leaves(), leafCushion(rn, r, h, S.quality.density), x, y, z, 0, 0, 0, { uv: 'keep' });
    Street.flowers(S, L, M, Array.from({ length: n }, (_, i) => {
      const a = i * 2.39996 + rn() * 0.4, q = Math.sqrt((i + 0.6) / n) * 0.96, up = Math.sqrt(1 - q * q * 0.94);
      return [x + Math.cos(a) * r * q, y + h * up + 0.035, z + Math.sin(a) * r * q, 0.05 + rn() * 0.02, i % 3 ? c0 : c1, Math.cos(a) * q * 0.8, Math.sin(a) * q * 0.8];
    }));
  },

  /** Albero di città: tronco con due rami e chioma a grappoli di foglie; collider del tronco. */
  tree(S, L, M, x, y, z, { h = 6, r = 1.9, grate = true } = {}) {
    const rn = S.rnd, th = h * 0.45;
    if (grate) { S.box(L, M.pole, x - 0.7, x + 0.7, y - 0.005, y + 0.012, z - 0.7, z + 0.7); S.cyl(L, M.soil, 0.42, 0.42, 0.02, x, y + 0.012, z, { seg: 16 }); }
    S.cyl(L, M.trunk, 0.1, 0.17, th + 0.4, x, y + (th + 0.4) / 2, z, { seg: 9 });
    for (let i = 0; i < 3; i++) {
      const a = rn() * 6.28, l = h * 0.26;
      S.add(L, M.trunk, new THREE.CylinderGeometry(0.035, 0.07, l, 6), x + Math.sin(a) * l * 0.28, y + th + l * 0.4, z + Math.cos(a) * l * 0.28, Math.cos(a) * 0.6, 0, -Math.sin(a) * 0.6);
    }
    S.add(L, S.leaves(), treeCrown(Math.floor(rn() * 3), S.quality.density).scale(r, (h - th) / 1.8, r), x, y + th, z, 0, rn() * 6.28, 0, { uv: 'keep' });
    S.solid(x - 0.2, x + 0.2, y, y + th + 0.6, z - 0.2, z + 0.2);
  },

  /**
   * Pensilina: tetto in vetro e acciaio su montanti a V, seduta, parete di fondo in vetro. ry 0 = aperta verso +Z.
   */
  shelter(S, L, M, x, y, z, ry, { len = 6, depth = 2.2, h = 2.6, seat = true, prefix, wall = true } = {}) {
    const c = Math.cos(ry), s = Math.sin(ry), P = (dx, dz) => [x + dx * c + dz * s, z - dx * s + dz * c];
    const at = (dx, dy, dz, geo, mat, rx = 0) => {
      geo.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')));
      const [px, pz] = P(dx, dz);
      S.add(L, mat, geo, px, y + dy, pz);
    };
    const n = Math.max(1, Math.round(len / 3));
    for (let i = 0; i <= n; i++) {
      const dx = -len / 2 + 0.15 + ((len - 0.3) * i) / n;
      at(dx, h / 2, -depth / 2 + 0.12, new THREE.BoxGeometry(0.09, h, 0.12), M.pole);
      at(dx, h + 0.05, 0.1, new THREE.BoxGeometry(0.07, 0.12, depth), M.pole, 0.05);
      const [px, pz] = P(dx, -depth / 2 + 0.12);
      S.solid(px - 0.08, px + 0.08, y, y + h, pz - 0.08, pz + 0.08);
    }
    at(0, h + 0.16, 0.1, new THREE.BoxGeometry(len + 0.3, 0.045, depth + 0.35), M.white, 0.05);
    at(0, h + 0.1, 0.1 + depth / 2 + 0.12, new THREE.BoxGeometry(len + 0.3, 0.16, 0.05), M.pole, 0.05);
    at(0, h + 0.05, 0.2, new THREE.BoxGeometry(len - 0.5, 0.03, 0.12), M.lamp, 0.05);
    if (wall) {
      at(0, h * 0.5 + 0.1, -depth / 2 + 0.08, new THREE.PlaneGeometry(len - 0.2, h - 0.5), M.glass);
      const [ax, az] = P(0, -depth / 2 + 0.08);
      S.solidY(ax, y + h / 2, az, len, h, 0.08, ry);
    }
    const [lx, lz] = P(0, 0.3);
    S.lamp(lx, y + h - 0.2, lz, -2, 6);
    if (seat) { const [bx, bz] = P(0, -depth / 2 + 0.55); return Street.bench(S, L, M, bx, y, bz, ry, { len: Math.min(len - 1, 3.6), prefix, back: false }); }
    return null;
  },

  /** Rastrelliera per bici ad archi. */
  bikes(S, L, M, x, y, z, n = 6, ry = 0) {
    const c = Math.cos(ry), s = Math.sin(ry);
    for (let i = 0; i < n; i++) {
      const dx = (i - (n - 1) / 2) * 0.8, px = x + dx * c, pz = z - dx * s;
      const g = new THREE.TorusGeometry(0.36, 0.025, 8, 14, Math.PI);
      g.rotateY(Math.PI / 2 + ry);
      S.add(L, M.steel, g, px, y + 0.44, pz);
      for (const e of [-1, 1]) S.cyl(L, M.steel, 0.025, 0.025, 0.44, px + e * 0.36 * s, y + 0.22, pz + e * 0.36 * c, { seg: 8 });
    }
    S.solidY(x, y + 0.4, z, n * 0.8, 0.8, 0.7, ry);
  },

  /** Fila di carrelli portabagagli incastrati nella loro stazione. */
  trolleys(S, L, M, x, y, z, n = 7, ry = 0) {
    const c = Math.cos(ry), s = Math.sin(ry);
    const at = (dx, dy, dz, geo, mat, rx = 0) => {
      geo.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')));
      S.add(L, mat, geo, x + dx * c + dz * s, y + dy, z - dx * s + dz * c);
    };
    for (let i = 0; i < n; i++) {
      const dz = i * 0.26;
      at(0, 0.2, dz, new THREE.BoxGeometry(0.5, 0.03, 0.74), M.steel);
      for (const e of [-1, 1]) {
        at(e * 0.24, 0.6, dz - 0.34, new THREE.CylinderGeometry(0.014, 0.014, 0.82, 8), M.steel, -0.14);
        for (const f of [-1, 1]) { const w = new THREE.CylinderGeometry(0.07, 0.07, 0.035, 12); w.rotateZ(Math.PI / 2); at(e * 0.22, 0.07, dz + f * 0.28, w, M.dark); }
      }
      at(0, 1.0, dz - 0.4, new THREE.CylinderGeometry(0.02, 0.02, 0.5, 8).rotateZ(Math.PI / 2), M.dark);
      at(0, 0.72, dz - 0.36, new THREE.BoxGeometry(0.42, 0.2, 0.02), M.lineB, -0.14);
      at(0, 0.36, dz - 0.32, new THREE.BoxGeometry(0.44, 0.26, 0.012), M.steel, -0.14);
    }
    const len = 0.74 + (n - 1) * 0.26;
    for (const e of [-1, 1]) at(e * 0.36, 0.5, (n - 1) * 0.13, new THREE.CylinderGeometry(0.02, 0.02, len + 0.5, 8), M.lineY, Math.PI / 2);
    const mz = (n - 1) * 0.13;
    S.solidY(x + mz * s, y + 0.5, z + mz * c, 0.8, 1, len + 0.2, ry);
  },

  /** Asta con bandiera. colors: tre fasce verticali. */
  flag(S, L, M, x, y, z, colors, h = 9) {
    S.cyl(L, M.conc, 0.3, 0.34, 0.24, x, y + 0.12, z, { seg: 14 });
    S.cyl(L, M.steel, 0.045, 0.075, h, x, y + h / 2, z, { seg: 10 });
    S.add(L, M.steel, new THREE.SphereGeometry(0.09, 12, 8), x, y + h + 0.05, z);
    colors.forEach((c, i) => {
      const g = new THREE.PlaneGeometry(0.62, 1.1, 4, 1), p = g.attributes.position;
      for (let v = 0; v < p.count; v++) p.setZ(v, Math.sin((i + p.getX(v) / 0.62 + 0.5) * 2.1) * 0.12);
      g.computeVertexNormals();
      const m = M[`flag${c}`] || (M[`flag${c}`] = new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, side: THREE.DoubleSide }));
      S.add(L, m, g, x + 0.36 + i * 0.62, y + h - 0.7, z);
    });
    S.solid(x - 0.12, x + 0.12, y, y + 3, z - 0.12, z + 0.12);
  },

  /** Stalli di sosta: n posti larghi w e profondi d lungo X a partire da x0; muso verso `dir` (±1 lungo Z). */
  bays(S, L, mat, x0, z, n, w, d, y, { closed = 1 } = {}) {
    for (let i = 0; i <= n; i++) S.box(L, mat, x0 + i * w - 0.06, x0 + i * w + 0.06, y, y + 0.006, z - d / 2, z + d / 2);
    if (closed) S.box(L, mat, x0, x0 + n * w, y, y + 0.006, z + closed * (d / 2 - 0.06), z + closed * (d / 2 + 0.06));
  },

  /** Cordolo rettangolare di un'aiuola con prato. */
  bed(S, L, M, x0, x1, z0, z1, y, h = 0.16) {
    S.box(L, M.conc, x0, x1, y, y + h, z0, z0 + 0.18); S.box(L, M.conc, x0, x1, y, y + h, z1 - 0.18, z1);
    S.box(L, M.conc, x0, x0 + 0.18, y, y + h, z0, z1); S.box(L, M.conc, x1 - 0.18, x1, y, y + h, z0, z1);
    S.box(L, M.grass, x0 + 0.18, x1 - 0.18, y, y + h - 0.02, z0 + 0.18, z1 - 0.18);
    S.solid(x0, x1, y, y + h, z0, z1);
  },
};

/** Totem luminoso alto con pittogramma e scritta. */
export function totem(S, L, K, M, x, z, icon, text, bg, fg, sub = '') {
  S.soft(L, M.black, 1.0, 3.3, 0.24, x, 1.66, z, 0.04);
  S.box(L, K.conc, x - 0.6, x + 0.6, 0, 0.1, z - 0.24, z + 0.24);
  S.solid(x - 0.5, x + 0.5, 0, 3.3, z - 0.14, z + 0.14);
  const draw = (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    pictogram(g, icon, w / 2, h * 0.24, w * 0.66, fg);
    fitText(g, tr(text), w / 2, h * 0.55, w * 0.86, h * 0.14, { align: 'center', color: fg, weight: 700 });
    if (sub) {
      // Sottotitolo su più righe
      const words = tr(sub).split(' '), rows = [''];
      for (const q of words) { if ((rows[rows.length - 1] + q).length > 13 && rows[rows.length - 1]) rows.push(''); rows[rows.length - 1] += (rows[rows.length - 1] ? ' ' : '') + q; }
      rows.forEach((r, i) => fitText(g, r, w / 2, h * (0.7 + i * 0.075), w * 0.84, h * 0.06, { align: 'center', color: fg, weight: 500 }));
    }
  };
  for (const e of [-1, 1]) S.sign(draw, 0.9, 3.0, x, 1.74, z + e * 0.125, e > 0 ? 0 : Math.PI, { px: 120, key: `totem:${icon}:${text}` });
}

/** Strato di vernice o asfalto quasi complanare al terreno: k più alto = disegnato sopra (niente sfarfallio da lontano). */
export const flatPaint = (m, k) => { m.polygonOffset = true; m.polygonOffsetFactor = -k * 0.8; m.polygonOffsetUnits = -k * 5; return m; };

/** Scritta dipinta a terra: ry = verso in cui punta la parte alta delle lettere (0 = +Z). color: 'y', 'w' o 'b'. */
export function groundText(S, layer, text, x, z, w, h, ry, y, color = 'w') {
  const map = canvasTexture(`sk:gt:${text}:${color}`, 256, (g, cw, ch) => {
    g.clearRect(0, 0, cw, ch);
    fitText(g, text, cw / 2, ch * 0.54, cw * 0.96, ch * 0.92, { align: 'center', color: { y: '#f0b319', w: '#eeece6', b: '#2a62b5' }[color], weight: 700 });
  }, { srgb: true, w: 512, h: 256 });
  const g = new THREE.PlaneGeometry(w, h);
  g.rotateX(-Math.PI / 2);
  g.rotateY(ry + Math.PI);
  const m = new THREE.Mesh(g, flatPaint(new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.7, depthWrite: false }), 6));
  m.position.set(x, S.base + y + 0.008, z);
  m.receiveShadow = true;
  m.renderOrder = 1;
  S.layer(layer).group.add(m);
}

/**
 * Chiosco dell'autonoleggio aperto verso +Z (z = filo del bancone): bacheca delle chiavi, listino, impiegato vero.
 * board(g, w, h) disegna il listino. → { x, z, clerk } punto davanti al bancone e addetto.
 */
export function rentalKiosk(S, L, K, M, { x, z, y = 0, accent = 0x1f6fb5, name, board }) {
  const x0 = x - 4.5, x1 = x + 4.5, zb = z - 5.4, H = 3.15, acc = BM.paint(accent, { rough: 0.35, coat: 0.6 });
  S.box(L, K.conc, x0 - 0.06, x1 + 0.06, y - 0.16, y + 0.004, zb - 0.06, z + 0.04); // basamento: il retro sporge sul parcheggio
  S.box(L, M.floor2, x0, x1, y, y + 0.03, zb, z);
  S.box(L, M.wallDark, x0, x1, y, y + H, zb, zb + 0.16);
  for (const e of [x0, x1 - 0.14]) {
    S.box(L, M.white, e, e + 0.14, y, y + 1.0, zb, z);
    S.add(L, M.glass, new THREE.PlaneGeometry(5.2, H - 1.0), e + 0.07, y + 1.0 + (H - 1) / 2, z - 2.7, 0, Math.PI / 2, 0);
    for (const q of [zb + 0.08, z - 2.7, z - 0.05]) S.box(L, M.frame, e, e + 0.14, y + 1.0, y + H, q - 0.05, q + 0.05);
  }
  // Bancone con piano di pietra e porta a vetri del personale
  S.soft(L, acc, 6.0, 1.02, 0.6, x - 1.42, y + 0.53, z - 0.36, 0.04);
  S.soft(L, M.top, 6.15, 0.05, 0.78, x - 1.42, y + 1.07, z - 0.34, 0.02);
  S.box(L, M.led, x - 4.3, x + 1.5, y + 0.1, y + 0.13, z - 0.06, z - 0.045);
  S.box(L, M.frame, x + 1.62, x + 1.74, y, y + H, z - 0.1, z);
  S.add(L, M.glass, new THREE.PlaneGeometry(2.6, H - 0.1), x + 3.05, y + H / 2, z - 0.05);
  S.box(L, M.steel, x + 2.0, x + 2.06, y + 0.95, y + 1.25, z - 0.03, z + 0.03);
  // Tetto con la gronda illuminata e l'insegna
  S.soft(L, K.white, 10.3, 0.3, 7.4, x, y + H + 0.15, z - 2.3, 0.05);
  S.box(L, M.led, x - 4.6, x + 4.6, y + H - 0.04, y + H, z + 0.7, z + 0.82);
  S.box(L, M.led, x - 3.4, x + 3.4, y + H - 0.05, y + H, z - 2.4, z - 2.2);
  S.box(L, M.black, x - 3.9, x + 3.9, y + H + 0.36, y + H + 1.32, z + 0.62, z + 0.76);
  const css = `#${accent.toString(16).padStart(6, '0')}`;
  for (const e of [1, -1]) S.sign(shopSign(name, { bg: css, icon: 'car', sub: 'Autonoleggio · Rent a car' }), 7.6, 0.84, x, y + H + 0.84, z + 0.69 + e * 0.08, e > 0 ? 0 : Math.PI, { px: 90, key: `rent:${name}` });
  // Bacheca delle chiavi e listino
  S.box(L, M.black, x + 0.6, x + 3.9, y + 1.0, y + 2.3, zb + 0.16, zb + 0.22);
  const tags = [K.lineB, K.lineY, K.green, K.white];
  for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) {
    const kx = x + 0.88 + i * 0.4, ky = y + 1.2 + j * 0.3;
    S.box(L, M.steel, kx - 0.012, kx + 0.012, ky + 0.06, ky + 0.085, zb + 0.22, zb + 0.27);
    if ((i * 5 + j * 3) % 7) { S.box(L, tags[(i + j) % 4], kx - 0.035, kx + 0.035, ky - 0.08, ky, zb + 0.225, zb + 0.245); S.box(L, M.steel, kx - 0.012, kx + 0.012, ky, ky + 0.06, zb + 0.228, zb + 0.24); }
  }
  if (board) { S.box(L, M.black, x - 3.95, x + 0.15, y + 1.18, y + 2.62, zb + 0.16, zb + 0.2); S.sign(board, 4, 1.36, x - 1.9, y + 1.9, zb + 0.212, 0, { px: 200 }); }
  // Postazione: schermo, tastiera, stampante, vaso
  S.soft(L, M.black, 0.52, 0.34, 0.035, x - 1.0, y + 1.36, z - 0.46, 0.01, Math.PI - 0.2);
  S.box(L, M.steel, x - 1.05, x - 0.95, y + 1.09, y + 1.24, z - 0.5, z - 0.44);
  S.soft(L, M.black, 0.42, 0.02, 0.15, x - 1.75, y + 1.1, z - 0.52, 0.008);
  S.soft(L, M.white, 0.4, 0.22, 0.34, x - 3.6, y + 1.2, z - 0.4, 0.03);
  S.plant(L, x1 - 0.7, zb + 0.8, y, { pot: M.pot, leaf: M.leaf, trunk: M.trunk, h: 1.7, solid: false });
  const clerk = S.worker(L, { shirt: accent, sleeves: 'short', pants: 0x23262b }, x - 1.7, y, z - 1.25, 0);
  S.solid(x0, x1, y, y + H + 0.3, zb, z - 0.02);
  S.cam(x0 - 0.4, x1 + 0.4, y + 2.6, y + H + 0.3, zb - 0.4, z + 1.2);
  S.lamp(x, y + 2.3, z + 1.3, y - 2, y + 5, 0.35);
  return { x: x - 1.7, z: z + 0.75, clerk };
}

/** Pensilina con pannelli fotovoltaici sopra una fila di stalli: colonne al centro, luci a LED sotto. */
export function solarCanopy(S, L, K, M, x0, x1, z0, z1, h = 3.1) {
  const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, tilt = 0.07, y = h + 0.34;
  const map = canvasTexture('sk:pv', 256, (g, cw, ch) => {
    g.fillStyle = '#101d38';
    g.fillRect(0, 0, cw, ch);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 10; j++) {
      g.fillStyle = (i + j) % 2 ? '#13244a' : '#16294f';
      g.fillRect((i * cw) / 6 + 1.5, (j * ch) / 10 + 1.5, cw / 6 - 3, ch / 10 - 3);
      g.fillStyle = 'rgba(190,205,225,0.35)';
      for (const q of [0.33, 0.66]) g.fillRect((i * cw) / 6, ((j + q) * ch) / 10, cw / 6, 0.8);
    }
    g.strokeStyle = '#c3cbd3';
    g.lineWidth = 7;
    g.strokeRect(0, 0, cw, ch);
  }, { srgb: true, w: 256, h: 420 });
  const pv = S.world._pv || (S.world._pv = new THREE.MeshPhysicalMaterial({ map, roughness: 0.22, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.1 }));
  const top = new THREE.PlaneGeometry(w, d);
  top.rotateX(-Math.PI / 2 + tilt);
  S.add(L, pv, top, cx, y + 0.05, cz, 0, 0, 0, { uv: [w / 1.05, d / 1.7] });
  S.add(L, K.white, new THREE.BoxGeometry(w, 0.05, d), cx, y, cz, tilt, 0, 0);
  for (const e of [-1, 1]) S.add(L, K.pole, new THREE.BoxGeometry(w + 0.1, 0.16, 0.06), cx, y - e * Math.sin(tilt) * d * 0.5 - 0.03, cz + e * d * 0.5, tilt, 0, 0);
  const n = Math.max(2, Math.round(w / 8.85));
  for (let i = 0; i <= n; i++) {
    const x = x0 + 0.5 + ((w - 1) * i) / n, zc = cz + d * 0.3;
    S.cyl(L, K.steel, 0.1, 0.13, h - 0.1, x, (h - 0.1) / 2, zc, { seg: 14 });
    S.add(L, K.steel, new THREE.BoxGeometry(0.12, 0.16, d - 0.4), x, y - 0.12, cz, tilt, 0, 0);
    S.solid(x - 0.13, x + 0.13, -0.1, h, zc - 0.13, zc + 0.13);
  }
  for (const e of [-1, 1]) S.add(L, M.led, new THREE.BoxGeometry(w - 1, 0.035, 0.1), cx, y - 0.05 - e * Math.sin(tilt) * 1.5, cz + e * 1.5, tilt, 0, 0);
  for (let i = 0; i < Math.round(w / 12); i++) S.lamp(x0 + 6 + i * 12, h - 0.9, cz, -2, 6, 0.22); // debole: la copertura bianca è vicina e brucerebbe
  S.cam(x0, x1, h + 0.1, h + 0.7, z0, z1);
}

/** Siepe squadrata: parete di foglie appena irregolare, foglie che sporgono dagli spigoli, collider. */
export function hedge(S, L, M, x0, x1, z0, z1, y, h = 0.9) {
  const w = x1 - x0, d = z1 - z0, g = new THREE.BoxGeometry(w, h, d, Math.max(1, Math.round(w / 0.5)), 3, Math.max(1, Math.round(d / 0.4))), p = g.attributes.position, rn = S.rnd;
  const off = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(2)},${p.getY(i).toFixed(2)},${p.getZ(i).toFixed(2)}`;
    if (!off.has(k)) off.set(k, [(rn() - 0.5) * 0.07, (rn() - 0.5) * 0.05, (rn() - 0.5) * 0.07]);
    const o = off.get(k);
    p.setXYZ(i, p.getX(i) + o[0], p.getY(i) + (p.getY(i) > -h / 2 + 0.01 ? o[1] : 0), p.getZ(i) + o[2]);
  }
  g.computeVertexNormals();
  S.add(L, S._hedge || (S._hedge = hedgeMaterial()), g, (x0 + x1) / 2, y + h / 2, (z0 + z1) / 2);
  S.add(L, S.leaves(), hedgeFringe(prng(Math.round(Math.abs(x0 * 13 + z0 * 29)) + 3), w, h, d, S.quality.density), (x0 + x1) / 2, y, (z0 + z1) / 2, 0, 0, 0, { uv: 'keep' });
  S.solid(x0, x1, y, y + h, z0, z1);
}

/** Autobus navetta fermo alla fermata: cassa bianca e colorata, fascia di vetri, indicatore luminoso. ry 0 = muso verso +Z. */
export function shuttleBus(S, L, M, x, y, z, ry, { color = 0x1f6fb5, line = 'CENTRO' } = {}) {
  const c = Math.cos(ry), s = Math.sin(ry);
  const at = (mat, geo, dx, dy, dz, rx = 0) => {
    geo.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')));
    S.add(L, mat, geo, x + dx * c + dz * s, y + dy, z - dx * s + dz * c);
  };
  const W = 2.5, H = 2.95, D = 11.6, body = BM.paint(0xf4f6f7, { rough: 0.3, coat: 0.8 }), band = BM.paint(color, { rough: 0.3, coat: 0.8 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0f161e, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0, envMapIntensity: 1.3 });
  at(body, softBox(W, H - 0.35, D, 0.16, 3), 0, 0.35 + (H - 0.35) / 2, 0);
  at(band, softBox(W + 0.02, 0.62, D - 0.1, 0.05, 2), 0, 0.72, 0);
  at(M.dark, new THREE.BoxGeometry(W - 0.2, 0.3, D - 0.5), 0, 0.28, 0);
  for (const e of [-1, 1]) {
    at(glass, new THREE.BoxGeometry(0.02, 1.15, D - 0.9), e * (W / 2 + 0.004), 1.95, -0.1);
    for (let i = 0; i < 7; i++) at(M.dark, new THREE.BoxGeometry(0.03, 1.2, 0.06), e * (W / 2 + 0.006), 1.95, -5.0 + i * 1.6);
    for (const dz of [-3.4, 3.5]) {
      const w = new THREE.CylinderGeometry(0.48, 0.48, 0.3, 24), h = new THREE.CylinderGeometry(0.27, 0.27, 0.31, 16), a = new THREE.CylinderGeometry(0.6, 0.6, 0.04, 24, 1, false);
      for (const g of [w, h, a]) g.rotateZ(Math.PI / 2);
      at(M.dark, a, e * (W / 2 + 0.002), 0.5, dz);
      at(PBR.rubber(0x17181a), w, e * (W / 2 - 0.12), 0.48, dz);
      at(M.steel, h, e * (W / 2 - 0.12), 0.48, dz);
    }
    at(M.lamp, new THREE.BoxGeometry(0.42, 0.16, 0.03), e * 0.86, 0.78, D / 2 + 0.005);
    at(PBR.plastic(0xc4251f, { rough: 0.25 }), new THREE.BoxGeometry(0.16, 0.5, 0.03), e * 1.02, 1.0, -D / 2 - 0.005);
    at(M.dark, softBox(0.14, 0.34, 0.2, 0.03, 2), e * (W / 2 + 0.2), 2.25, D / 2 + 0.1);
  }
  // Porte sul lato destro (verso il marciapiede), parabrezza, lunotto, tetto con il condizionatore
  for (const dz of [4.6, 0.3, -4.6]) { at(glass, new THREE.BoxGeometry(0.03, 2.05, 1.2), -(W / 2 + 0.006), 1.45, dz); at(M.steel, new THREE.BoxGeometry(0.035, 2.05, 0.03), -(W / 2 + 0.008), 1.45, dz); }
  at(glass, new THREE.BoxGeometry(W - 0.24, 1.35, 0.03), 0, 1.78, D / 2 + 0.005);
  at(glass, new THREE.BoxGeometry(W - 0.5, 0.95, 0.03), 0, 2.0, -D / 2 - 0.005);
  at(body, softBox(1.7, 0.24, 2.6, 0.08, 2), 0, H + 0.1, -2.2);
  S.sign((g, w, h) => { g.fillStyle = '#0c0e11'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffb52e'; g.font = `600 ${h * 0.74}px "Oswald", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(line, w / 2, h * 0.55, w * 0.92); }, 1.7, 0.3, x + (D / 2 + 0.03) * s, y + 2.66, z + (D / 2 + 0.03) * c, ry, { px: 160 });
  S.solidY(x, y + H / 2, z, W, H, D, ry);
}

/** Freccia di corsia dipinta a terra che punta verso `ry` (0 = +Z). */
export function laneArrow(S, L, mat, x, z, y, ry = 0, len = 3) {
  const s = new THREE.Shape();
  s.moveTo(-0.12, -len / 2); s.lineTo(0.12, -len / 2); s.lineTo(0.12, len / 2 - 1); s.lineTo(0.42, len / 2 - 1); s.lineTo(0, len / 2);
  s.lineTo(-0.42, len / 2 - 1); s.lineTo(-0.12, len / 2 - 1); s.closePath();
  const g = new THREE.ShapeGeometry(s);
  g.rotateX(Math.PI / 2);
  g.scale(1, -1, 1);
  // Verso della faccia: in alto
  const ix = g.index.array;
  for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
  g.computeVertexNormals();
  const nn = g.attributes.normal;
  if (nn.getY(0) < 0) { for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } g.computeVertexNormals(); }
  S.add(L, mat, g, x, y, z, 0, ry, 0);
}

/** Cassa automatica del parcheggio sotto una piccola tettoia. */
export function payStation(S, L, K, M, x, z) {
  S.soft(L, K.lineB, 0.8, 1.75, 0.55, x, 0.9, z, 0.04);
  S.soft(L, M.black, 0.62, 0.5, 0.03, x, 1.38, z + 0.28, 0.01);
  S.sign((g, w, h) => { g.fillStyle = '#0a2342'; g.fillRect(0, 0, w, h); fitText(g, tr('Inserire il biglietto'), w / 2, h * 0.3, w * 0.9, h * 0.2, { align: 'center', color: '#bfe0ff' }); fitText(g, '€ 0,00', w / 2, h * 0.66, w * 0.9, h * 0.36, { align: 'center', weight: 700 }); }, 0.54, 0.4, x, 1.4, z + 0.299, 0, { px: 260 });
  S.box(L, K.steel, x - 0.24, x + 0.24, 0.92, 1.02, z + 0.27, z + 0.29);
  S.box(L, M.black, x - 0.18, x + 0.18, 0.72, 0.78, z + 0.27, z + 0.292);
  S.box(L, K.steel, x - 0.9, x + 0.9, 2.3, 2.38, z - 0.5, z + 0.8);
  for (const e of [-1, 1]) S.box(L, K.steel, x + e * 0.82 - 0.04, x + e * 0.82 + 0.04, 0, 2.3, z - 0.4, z - 0.32);
  S.sign(wayfinding([{ icon: 'parking', text: 'Cassa automatica' }], { bg: '#1c5fb8', ic: '#ffffff' }), 1.8, 0.34, x, 2.55, z + 0.81, 0, { px: 150 });
  S.box(L, M.black, x - 0.9, x + 0.9, 2.38, 2.73, z + 0.72, z + 0.8);
  S.solid(x - 0.42, x + 0.42, 0, 1.8, z - 0.3, z + 0.3);
}

/** Colonnina di ricarica per auto elettriche. */
export function charger(S, L, K, M, x, z) {
  S.soft(L, K.white, 0.4, 1.6, 0.3, x, 0.82, z, 0.05);
  S.soft(L, K.green, 0.41, 0.16, 0.31, x, 1.5, z, 0.03);
  S.box(L, M.black, x - 0.13, x + 0.13, 1.08, 1.32, z - 0.158, z - 0.15);
  S.box(L, K.lamp, x - 0.16, x + 0.16, 1.4, 1.42, z - 0.16, z - 0.15);
  const t = new THREE.TorusGeometry(0.28, 0.018, 8, 18, Math.PI * 1.1);
  t.rotateZ(Math.PI * 0.95);
  S.add(L, M.black, t, x + 0.12, 0.86, z - 0.2);
  S.add(L, M.black, softBox(0.07, 0.16, 0.08, 0.02, 1), x + 0.24, 1.06, z - 0.12);
  S.solid(x - 0.2, x + 0.2, 0, 1.65, z - 0.16, z + 0.16);
}
