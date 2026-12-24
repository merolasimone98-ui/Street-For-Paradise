// Arredo dei negozi nelle grandi strutture (aeroporto): scaffali, vetrine, banchi, tavolini e i prodotti esposti.
// - Goods: i prodotti sugli scaffali sono i modelli veri degli oggetti (goodsart.js, props.js), copiati con InstancedMesh:
//   un solo materiale per tutte le parti senza disegno (colore, ruvidezza e metallo stanno nei vertici) e uno per ogni
//   etichetta. Si costruiscono un tipo alla volta quando ti avvicini e si disegnano solo da vicino.
// - unit(S, layer, x, y, z, ry): riferimento di un mobile (u lungo il fronte, v verso chi guarda) con cui si montano i pezzi.
import * as THREE from 'three';
import { PBR, softBox, coarseGeometry } from './pbrtex.js';
import { BM, panoramicGlass } from './bigmat.js';
import { itemModel } from './props.js';
import { goodModel, hasGoodModel } from './goodsart.js';
import { buildHeldFood, handFoodInfo } from './handfood.js';

/* ---------------------------------------------------------------------------------------------------------------
   Prodotti a istanze
   --------------------------------------------------------------------------------------------------------------- */
/** Materiale unico delle parti senza disegno: aRmc = ruvidezza, metallo e lucido di ogni vertice. */
function goodsMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.1, emissive: 0xffffff, envMapIntensity: 0.75 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aRmc;\nvarying vec3 vRmc;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRmc = aRmc;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRmc;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRmc.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRmc.y;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vColor;')
      .replace('#include <lights_physical_fragment>', THREE.ShaderChunk.lights_physical_fragment.replace('material.clearcoat = clearcoat;', 'material.clearcoat = clearcoat * vRmc.z;'));
  };
  m.customProgramCacheKey = () => 'sfp-goods';
  return m;
}

/** Triangoli di un solo materiale (gruppo gi) di una geometria, nel riferimento del modello. */
function partOf(geo, gi, matrix) {
  const g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'uv', 'color']) if (geo.attributes[k]) g.setAttribute(k, geo.attributes[k].clone());
  const n = geo.attributes.position.count;
  let ix = geo.index ? Array.from(geo.index.array) : Array.from({ length: n }, (_, i) => i);
  if (gi >= 0) { const q = []; for (const p of geo.groups) if (p.materialIndex === gi) for (let i = p.start; i < Math.min(ix.length, p.start + p.count); i++) q.push(ix[i]); ix = q; }
  g.setIndex(ix);
  if (!g.attributes.normal) g.computeVertexNormals();
  g.applyMatrix4(matrix);
  return g;
}

/** Triangoli di un prodotto da vicino, e di tutti i pezzi lontani dello stesso tipo messi insieme. */
const NEAR_TRIS = { low: 380, medium: 760, ultra: 1300 }, FAR_TRIS = { low: 9000, medium: 16000, ultra: 26000 };
const NEAR_M = 3.6; // entro questa distanza i pezzi hanno il modello dettagliato

/** Copia alleggerita fino a circa `max` triangoli (unisce i vertici vicini, tiene spigoli e disegno). */
function slim(geo, max) {
  if (geo.index.count / 3 <= max * 1.2) return geo.clone();
  geo.computeBoundingBox();
  const s = geo.boundingBox.getSize(new THREE.Vector3());
  let cell = Math.max(s.x, s.y, s.z) / 90, g = null;
  for (let k = 0; k < 18; k++) {
    if (g) g.dispose();
    g = coarseGeometry(geo, cell, true);
    if (g.index.count / 3 <= max) break;
    cell *= 1.2;
  }
  return g;
}

const PIXELS = new WeakMap();
/** Colori della texture letti sui vertici: i cibi esposti diventano un pezzo solo, senza immagini da collegare. */
function bakeMap(geo, m) {
  const t = m.map, img = t && t.image, uv = geo.attributes.uv;
  if (!img || !uv || !img.getContext) return false;
  let px = PIXELS.get(img);
  if (!px) { px = { w: img.width, h: img.height, d: img.getContext('2d').getImageData(0, 0, img.width, img.height).data }; PIXELS.set(img, px); }
  const n = uv.count, col = new Float32Array(n * 3), c = new THREE.Color(), v = new THREE.Vector2(), old = geo.attributes.color;
  if (t.matrixAutoUpdate) t.updateMatrix();
  for (let i = 0; i < n; i++) {
    v.set(uv.getX(i), uv.getY(i)).applyMatrix3(t.matrix);
    const x = Math.floor((v.x - Math.floor(v.x)) * px.w), y = Math.floor((1 - (v.y - Math.floor(v.y))) * px.h);
    let r = 0, g = 0, b = 0;
    for (const [a, e] of [[0, 0], [2, 0], [0, 2], [2, 2]]) { const q = (((y + e) % px.h) * px.w + ((x + a) % px.w)) * 4; r += px.d[q]; g += px.d[q + 1]; b += px.d[q + 2]; }
    c.setRGB(r / 1020, g / 1020, b / 1020, THREE.SRGBColorSpace);
    if (old && m.vertexColors) { c.r *= old.getX(i); c.g *= old.getY(i); c.b *= old.getZ(i); }
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return true;
}

function mergePlain(list) {
  let nv = 0, ni = 0;
  for (const [g] of list) { nv += g.attributes.position.count; ni += g.index.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), rmc = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  let v = 0, k = 0;
  for (const [g, m] of list) {
    const n = g.attributes.position.count, c = m.color || new THREE.Color(1, 1, 1), vc = (m.vertexColors || m.map) && g.attributes.color;
    pos.set(g.attributes.position.array.subarray(0, n * 3), v * 3);
    nor.set(g.attributes.normal.array.subarray(0, n * 3), v * 3);
    for (let i = 0; i < n; i++) {
      const j = (v + i) * 3;
      col[j] = c.r * (vc ? vc.getX(i) : 1); col[j + 1] = c.g * (vc ? vc.getY(i) : 1); col[j + 2] = c.b * (vc ? vc.getZ(i) : 1);
      rmc[j] = m.roughness ?? 0.6; rmc[j + 1] = m.metalness ?? 0; rmc[j + 2] = m.clearcoat || 0;
    }
    const a = g.index.array;
    for (let i = 0; i < a.length; i++) idx[k++] = a[i] + v;
    v += n;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setAttribute('aRmc', new THREE.BufferAttribute(rmc, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

/** Modello di un prodotto per l'esposizione: confezione in piedi, oppure il cibo com'è nel piatto. */
export function displayModel(id) {
  if (id.startsWith('hf:')) { // piatto senza oggetto d'inventario
    const food = buildHeldFood(id.slice(3)), e = food.userData.eat, g = new THREE.Group(), part = e.off || food;
    part.quaternion.copy(e.off ? e.offQ : e.q).invert();
    part.position.set(0, 0, 0);
    e.setProgress(0); e.update(0.016);
    g.add(part);
    g.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(g, true), c = b.getCenter(new THREE.Vector3());
    part.position.set(-c.x, -b.min.y, -c.z);
    return g;
  }
  if (id.startsWith('hang:')) { // formaggio appeso: il nodo in alto a y = 0
    const m = itemModel(id.slice(5)), g = new THREE.Group(), t = new THREE.Group();
    t.rotation.z = -Math.PI / 2;
    t.add(m);
    g.add(t);
    g.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(g, true), c = b.getCenter(new THREE.Vector3());
    t.position.set(-c.x, -b.max.y, -c.z);
    return g;
  }
  return hasGoodModel(id) ? goodModel(id) : itemModel(id);
}

/** Materiale da esposizione di una parte con disegno o trasparente: niente piani di taglio, luce dell'interno. */
function shown(S, m) {
  const c = m.clone();
  c.clippingPlanes = null;
  c.clipIntersection = false;
  c.clipShadows = false;
  if (m.userData && m.userData.cutInside) c.side = THREE.FrontSide;
  c.userData = {};
  if (!m.transparent) S.lit(c, 0.3);
  return c;
}

export class Goods {
  /** layer = livello di zona (BigSite.zone): i prodotti si costruiscono quando ti avvicini e si vedono solo da vicino. */
  constructor(S, layer) {
    this.S = S;
    this.layer = layer;
    this.sets = new Map(); // id → [x, y, z, giro, scala, inclinazione]
    this.types = []; // tipi costruiti: { list, M (matrici), near: [mesh], far: [mesh] }
    this.queue = null;
    this.half = S.quality.density < 0.5; // smartphone e preset Basso: metà dei pezzi
    this.n = 0;
    this.at = new THREE.Vector3(1e9, 0, 0);
    S.tick(() => this.step());
  }

  /** Un pezzo: base in (x, y, z) locale, fronte verso ry, inclinato di rx (negativo = appoggiato all'indietro). */
  put(id, x, y, z, ry = 0, s = 1, keep = false, rx = 0) {
    if (this.half && !keep && this.n++ % 2) return;
    if (!this.sets.has(id)) this.sets.set(id, []);
    this.sets.get(id).push([x, y, z, ry, s, rx]);
  }

  step() {
    const l = this.S.layer(this.layer);
    if (l.gap == null || l.gap > l.near + 10) return;
    if (!this.queue) this.queue = [...this.sets.keys()];
    if (this.queue.length) {
      const id = this.queue.shift();
      this.build(id, this.sets.get(id), l.group);
    }
    if (l.gap > l.near) return;
    if (this.at.distanceToSquared(this.S.local) > 0.36) { this.at.copy(this.S.local); for (const t of this.types) this.share(t); }
  }

  /** Divide i pezzi tra modello dettagliato (vicini) e leggero (lontani). */
  share(t) {
    const p = this.S.local, r2 = NEAR_M * NEAR_M;
    let a = 0, b = 0;
    t.list.forEach(([x, y, z, , k], i) => {
      const dx = x - p.x, dy = y - p.y - 1.2, dz = z - p.z, near = dx * dx + dy * dy + dz * dz < r2 * Math.max(1, k * k);
      const ms = near ? t.near : t.far, j = near ? a++ : b++;
      for (const m of ms) m.instanceMatrix.array.set(t.M.subarray(i * 16, i * 16 + 16), j * 16);
    });
    for (const [ms, n] of [[t.near, a], [t.far, b]]) for (const m of ms) { m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; }
  }

  build(id, list, group) {
    const S = this.S, model = displayModel(id), src = [], info = id.startsWith('hf:') ? handFoodInfo(id.slice(3)) : handFoodInfo(id);
    const bake = info.known && !info.drink && id !== 'barretta'; // cibi: colori nei vertici; confezioni: etichette vere
    model.updateMatrixWorld(true);
    model.traverse((o) => {
      if (!o.isMesh || !o.visible || !o.geometry.attributes.position) return;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      ms.forEach((m, i) => {
        const g = partOf(o.geometry, ms.length > 1 ? i : -1, o.matrixWorld);
        if (!g.index.count) return;
        const plain = !m.transparent && !m.alphaMap && (!m.map || bake);
        if (!m.map && (plain || (!m.bumpMap && !m.normalMap && !m.roughnessMap))) g.deleteAttribute('uv');
        src.push({ g, m, plain });
      });
    });
    if (!S.goodsMat) { S.goodsMat = goodsMaterial(); S.lits.push({ m: S.goodsMat, k: 0.3 }); S.goodsMat.emissiveIntensity = 0.3; }
    const tier = S.quality.tier, tot = src.reduce((t, e) => t + e.g.index.count / 3, 0), seen = new Map();
    const M = new Float32Array(list.length * 16), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), k = new THREE.Vector3(), e = new THREE.Euler();
    list.forEach(([x, y, z, ry, s, rx], i) => m4.compose(p.set(x, S.base + y, z), q.setFromEuler(e.set(rx, ry, 0, 'YXZ')), k.setScalar(s)).toArray(M, i * 16));
    const level = (max) => {
      const plain = [], parts = [];
      for (const { g, m, plain: one } of src) {
        const c = slim(g, tot > max ? Math.max(24, (max * g.index.count) / 3 / tot) : 1e9);
        if (one) { if (m.map && !bakeMap(c, m)) continue; plain.push([c, m]); } else {
          if (!seen.has(m)) seen.set(m, shown(S, m));
          parts.push([c, seen.get(m)]);
        }
      }
      if (plain.length) parts.unshift([mergePlain(plain), S.goodsMat]);
      return parts.map(([geo, mat]) => {
        const im = new THREE.InstancedMesh(geo, mat, list.length);
        im.instanceMatrix.array.set(M);
        im.computeBoundingSphere(); // sfera di tutti i pezzi: vale per ogni divisione vicino/lontano
        im.receiveShadow = true;
        group.add(im);
        im.updateMatrixWorld(true);
        return im;
      });
    };
    const near = (NEAR_TRIS[tier] || 760) * (bake ? 2.2 : 1), far = Math.min(near * 0.5, Math.max(70, (FAR_TRIS[tier] || 16000) / list.length));
    const t = { list, M, near: level(near), far: level(far) };
    this.types.push(t);
    this.share(t);
    for (const { g } of src) g.dispose();
    // Geometrie del modello singolo: quelle condivise restano
    model.traverse((o) => { if (o.isMesh && !(o.geometry.userData && o.geometry.userData.shared)) o.geometry.dispose(); });
  }
}

/* ---------------------------------------------------------------------------------------------------------------
   Mobili
   --------------------------------------------------------------------------------------------------------------- */
/** Riferimento di un mobile: u lungo il fronte (positivo a destra di chi lo guarda), v verso chi guarda. */
export function unit(S, L, x, y, z, ry) {
  const c = Math.cos(ry), s = Math.sin(ry);
  const P = (u, v) => [x + u * c + v * s, z - u * s + v * c];
  const geo = (mat, g, u, h, v, rx = 0, turn = 0, rz = 0) => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, turn, rz)), t = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), e = new THREE.Euler().setFromQuaternion(t.multiply(q));
    const [a, b] = P(u, v);
    S.add(L, mat, g, a, y + h, b, e.x, e.y, e.z);
  };
  return {
    S, L, x, y, z, ry, P, geo,
    box: (mat, w, h, d, u, yc, v, r = 0) => geo(mat, r ? softBox(w, h, d, r, 2) : new THREE.BoxGeometry(w, h, d), u, yc, v),
    cyl: (mat, r0, r1, h, u, yc, v, seg = 18, rx = 0, rz = 0) => geo(mat, new THREE.CylinderGeometry(r0, r1, h, seg), u, yc, v, rx, 0, rz),
    solid: (w, h, d, u, yc, v) => { const [a, b] = P(u, v); S.solidY(a, y + yc, b, w, h, d, ry); },
    put: (G, id, u, h, v, turn = 0, k = 1, keep = false, rx = 0) => { const [a, b] = P(u, v); G.put(id, a, y + h, b, ry + turn, k, keep, rx); },
    sign: (draw, w, h, u, yc, v, o) => { const [a, b] = P(u, v); S.sign(draw, w, h, a, y + yc, b, ry, o); },
    spot: (u, v, r, label, act, extra) => { const [a, b] = P(u, v); return S.spot(a, y, b, r, label, act, extra); },
    worker: (look, u, v, opts) => { const [a, b] = P(u, v); return S.worker(L, look, a, y, b, ry, opts); },
    sub: (u, h, v, turn = 0) => { const [a, b] = P(u, v); return unit(S, L, a, y + h, b, ry + turn); },
  };
}

/** Larghezza di un prodotto sullo scaffale (m). */
const WIDTH = { bag: 0.175, box: 0.225, flat: 0.215, cake: 0.24, tin: 0.115, jar: 0.1, oil: 0.092, wine: 0.1, liquor: 0.105, beer: 0.085, soda: 0.085, can: 0.14, salami: 0.25, wedge: 0.17, pasta: 0.135, coffee: 0.115 };
export const packWidth = (pack) => WIDTH[pack] || 0.14;

/**
 * Fila di prodotti lungo u, da u0 a u1: ids = [[id, larghezza]…] a blocchi affiancati, rows = file in profondità (passo dp).
 */
export function fillRow(F, G, ids, u0, u1, h, v, { rows = 1, dp = 0.11, k = 1, jitter = 0.03, rx = 0, turn = 0 } = {}) {
  const tot = u1 - u0, each = tot / ids.length, rnd = F.S.rnd;
  ids.forEach(([id, w], i) => {
    const a = u0 + each * i, n = Math.max(1, Math.floor((each - 0.03) / (w * k)));
    for (let r = 0; r < rows; r++) for (let j = 0; j < n; j++) F.put(G, id, a + each * ((j + 0.5) / n), h, v - r * dp, turn + (rnd() - 0.5) * jitter * 2, k, false, rx);
  });
}

/** Scaffale a parete: fondo, ripiani, montanti e luce sotto ogni ripiano. levels = quote dei ripiani. */
export function shelfWall(F, w, { levels, depth = 0.38, mat, back, side, led = null, base = 0.32, top = null }) {
  const h = top ?? levels[levels.length - 1] + 0.42;
  F.box(back || mat, w, h, 0.03, 0, h / 2, 0.015);
  if (base) F.box(side || mat, w, base, depth, 0, base / 2, depth / 2);
  F.box(side || mat, w, 0.06, depth + 0.02, 0, h, depth / 2);
  for (const y of levels) {
    F.box(mat, w - 0.04, 0.025, depth - 0.02, 0, y - 0.0125, depth / 2, 0.004);
    F.box(side || mat, w - 0.04, 0.035, 0.012, 0, y - 0.018, depth);
    if (led) F.box(led, w - 0.12, 0.008, 0.02, 0, y - 0.03, depth - 0.05);
  }
  if (led) F.box(led, w - 0.12, 0.01, 0.03, 0, h - 0.04, depth - 0.05);
  const n = Math.max(1, Math.round(w / 1.5));
  for (let i = 0; i <= n; i++) F.box(side || mat, 0.035, h, depth, -w / 2 + (w * i) / n, h / 2, depth / 2);
  F.solid(w, h, depth, 0, h / 2, depth / 2);
}

/** Gondola a due facce: ritorna le due facce come mobili (u lungo la gondola). */
export function gondola(F, w, { levels = [0.42, 0.82, 1.22], depth = 0.34, mat, side, led = null, cap = null }) {
  const h = levels[levels.length - 1] + 0.4;
  F.box(side, w, 0.16, depth * 2, 0, 0.08, 0);
  F.box(mat, w - 0.06, h - 0.1, 0.03, 0, h / 2 + 0.05, 0);
  for (const e of [-1, 1]) F.box(side, 0.04, h, depth * 2, e * (w / 2 - 0.02), h / 2, 0, 0.008);
  F.box(cap || side, w, 0.05, depth * 1.4, 0, h, 0, 0.012);
  levels.forEach((y, i) => {
    const d = depth * (1 - i * 0.12);
    F.box(mat, w - 0.08, 0.024, d * 2, 0, y - 0.012, 0, 0.004);
    if (led && i) for (const e of [-1, 1]) F.box(led, w - 0.2, 0.008, 0.018, 0, y - 0.028, e * (d - 0.04));
  });
  F.solid(w, h, depth * 2, 0, h / 2, 0);
  const face = (turn) => { const f = F.sub(0, 0, 0, turn); f.levels = levels.map((y, i) => [y, depth * (1 - i * 0.12)]); return f; };
  return [face(0), face(Math.PI)];
}

/** Bancone: corpo, zoccolo con luce, piano. */
export function counter(F, w, { h = 1.04, d = 0.7, body, top, led = null, kick = null, slats = null }) {
  F.box(body, w, h - 0.13, d - 0.06, 0, 0.09 + (h - 0.13) / 2, 0, 0.02);
  if (kick) F.box(kick, w - 0.04, 0.1, d - 0.16, 0, 0.05, 0);
  if (slats) F.box(slats, w - 0.02, h - 0.2, 0.03, 0, 0.12 + (h - 0.2) / 2, d / 2 - 0.02);
  F.box(top, w + 0.08, 0.045, d + 0.08, 0, h - 0.022, 0, 0.014);
  if (led) F.box(led, w - 0.1, 0.02, 0.012, 0, h - 0.075, d / 2 - 0.004);
  F.solid(w, h, d, 0, h / 2, 0);
}

/**
 * Vetrina refrigerata: base, vetro frontale inclinato, piano, ripiani di vetro e luce interna. Il fondo è aperto verso chi
 * serve. Ritorna le quote dei ripiani [[y, v]…].
 */
/** Vetro chiaro di vetrine e frigoriferi: pochi riflessi, si vedono i prodotti. */
export const clearGlass = (S) => S.caseGlass || (S.caseGlass = panoramicGlass({ tint: 0xe6efee, opacity: 0.045, reflect: 0.3 }));

export function glassCase(F, w, { h = 1.32, d = 0.86, base = 0.5, body, steel, led, top, shelves = 1, slats = null }) {
  const S = F.S, glass = clearGlass(S);
  F.box(body, w, base - 0.1, d - 0.06, 0, 0.1 + (base - 0.1) / 2, 0, 0.02);
  F.box(steel, w - 0.03, 0.1, d - 0.14, 0, 0.05, 0);
  if (slats) F.box(slats, w - 0.02, base - 0.14, 0.02, 0, 0.12 + (base - 0.14) / 2, d / 2 - 0.028);
  F.box(steel, w, 0.03, d - 0.02, 0, base + 0.015, 0, 0.006);
  F.box(top, w + 0.02, 0.035, d * 0.52, 0, h, -d * 0.2, 0.01);
  if (led) F.box(led, w - 0.1, 0.018, 0.03, 0, h - 0.03, 0.02);
  // Vetro frontale: dal bordo della vasca al piano, appena inclinato
  const v0 = d / 2 - 0.03, v1 = d * 0.06, hh = h - base - 0.03, L = Math.hypot(hh, v0 - v1), a = Math.atan2(v0 - v1, hh);
  F.geo(glass, new THREE.PlaneGeometry(w - 0.02, L), 0, base + 0.03 + hh / 2, (v0 + v1) / 2, -a);
  for (const e of [-1, 1]) {
    const sh = new THREE.Shape();
    sh.moveTo(-d / 2 + 0.04, base + 0.03); sh.lineTo(v0, base + 0.03); sh.lineTo(v1, h - 0.01); sh.lineTo(-d / 2 + 0.04, h - 0.01); sh.closePath();
    F.geo(glass, new THREE.ShapeGeometry(sh).rotateY(-Math.PI / 2), e * (w / 2 - 0.012), 0, 0);
  }
  for (const e of [-1, 1]) F.box(steel, 0.024, hh, 0.024, e * (w / 2 - 0.014), base + 0.03 + hh / 2, -d / 2 + 0.05);
  // Fondo: due ante scorrevoli bianche con la maniglia incassata
  const back = S.caseBack || (S.caseBack = S.lit(BM.paint(0xf1efe9, { rough: 0.5 }), 0.4)), by = base + 0.03 + hh / 2;
  F.box(back, w - 0.05, hh, 0.014, 0, by, -d / 2 + 0.05);
  for (const e of [-1, 1]) { F.box(back, w / 2 - 0.05, hh - 0.05, 0.012, (e * w) / 4, by, -d / 2 + (e > 0 ? 0.036 : 0.022)); F.box(steel, 0.02, 0.18, 0.008, e * (w / 2 - 0.14), by, -d / 2 + (e > 0 ? 0.028 : 0.014)); }
  const out = [[base + 0.032, 0.06]];
  for (let i = 1; i <= shelves; i++) {
    const y = base + (hh * i) / (shelves + 1) + 0.03, dd = d * (0.62 - 0.13 * i);
    F.box(glass, w - 0.08, 0.012, dd, 0, y, -d / 2 + 0.08 + dd / 2);
    if (led) F.box(led, w - 0.14, 0.008, 0.014, 0, y - 0.012, -d / 2 + 0.08 + dd - 0.02);
    out.push([y + 0.007, -d / 2 + 0.08 + dd / 2]);
  }
  F.solid(w, h, d, 0, h / 2, 0);
  return out;
}

/** Vassoio d'acciaio o di legno sotto i prodotti. */
export const tray = (F, mat, w, d, u, h, v) => { F.box(mat, w, 0.012, d, u, h + 0.006, v, 0.004); };

/** Sedia da bar o da ristorante con il suo posto a sedere. facing = dove guarda chi è seduto. */
export function chair(S, L, M, x, z, y, facing, { pad, wood = null, prefix = 'ac', place = 'airport', seat = true, solid = true } = {}) {
  const F = unit(S, L, x, y, z, facing), leg = wood || M.steel;
  F.box(pad, 0.44, 0.055, 0.43, 0, 0.455, 0, 0.022);
  F.geo(pad, softBox(0.42, 0.36, 0.045, 0.02, 2), 0, 0.72, -0.215, -0.12);
  for (const e of [-1, 1]) {
    F.geo(leg, new THREE.CylinderGeometry(0.014, 0.012, 0.92, 8), e * 0.19, 0.45, -0.2, -0.1);
    F.cyl(leg, 0.014, 0.011, 0.44, e * 0.18, 0.22, 0.17, 8);
  }
  if (solid) F.solid(0.42, 0.9, 0.42, 0, 0.45, 0);
  if (!seat) return null;
  const b = S.world.addBench(prefix, S.wx(x), S.base + y, S.base + y + 0.48, S.wz(z), S.wa(facing), 0.6, place);
  b.local = { x, y, z, facing };
  return b;
}

/** Tavolino tondo con n sedie attorno. Ritorna le sedie (posti). */
export function cafeTable(S, L, M, x, z, y, { n = 2, r = 0.36, top, pad, turn = 0, wood = null, prefix = 'ac', h = 0.74 } = {}) {
  const F = unit(S, L, x, y, z, 0), out = [];
  F.cyl(top, r, r, 0.03, 0, h, 0, 36);
  F.cyl(M.steel, r * 0.97, r * 0.97, 0.012, 0, h - 0.02, 0, 36);
  F.cyl(M.black, 0.03, 0.03, h - 0.04, 0, h / 2, 0, 12);
  F.cyl(M.black, r * 0.6, r * 0.66, 0.022, 0, 0.011, 0, 28);
  S.solid(x - r * 0.6, x + r * 0.6, y, y + h, z - r * 0.6, z + r * 0.6);
  for (let i = 0; i < n; i++) {
    const a = turn + (i * Math.PI * 2) / n;
    out.push(chair(S, L, M, x + Math.sin(a) * (r + 0.36), z + Math.cos(a) * (r + 0.36), y, a + Math.PI, { pad, wood, prefix }));
  }
  return out;
}

/** Sgabello alto. */
export function stool(S, L, M, x, z, y, { pad }) {
  const F = unit(S, L, x, y, z, 0);
  F.cyl(pad, 0.18, 0.17, 0.06, 0, 0.75, 0, 24);
  F.cyl(M.steel, 0.022, 0.022, 0.72, 0, 0.37, 0, 12);
  F.cyl(M.steel, 0.19, 0.21, 0.018, 0, 0.009, 0, 26);
  F.geo(M.steel, new THREE.TorusGeometry(0.14, 0.011, 8, 24), 0, 0.28, 0, Math.PI / 2);
  S.solid(x - 0.15, x + 0.15, y, y + 0.76, z - 0.15, z + 0.15);
}

/** Macchina del caffè a tre gruppi, macinacaffè e tazze in caldo. */
export function espresso(F, M, u, h, v, { body = null } = {}) {
  const C = M.chrome, B = body || PBR.metal(0xc9ced2, { rough: 0.24 }), K = M.black;
  F.box(B, 1.02, 0.2, 0.5, u, h + 0.38, v - 0.02, 0.03);
  F.box(K, 0.98, 0.26, 0.1, u, h + 0.2, v - 0.2, 0.01);
  F.box(B, 1.02, 0.07, 0.52, u, h + 0.05, v, 0.015);
  F.box(K, 0.96, 0.01, 0.34, u, h + 0.09, v + 0.06);
  for (let i = -1; i <= 1; i++) {
    F.cyl(C, 0.036, 0.042, 0.07, u + i * 0.3, h + 0.255, v + 0.1, 20);
    F.cyl(C, 0.034, 0.03, 0.03, u + i * 0.3, h + 0.205, v + 0.1, 20);
    F.geo(K, new THREE.CylinderGeometry(0.013, 0.017, 0.14, 12), u + i * 0.3, h + 0.2, v + 0.2, Math.PI / 2 - 0.12);
    F.cyl(C, 0.007, 0.005, 0.03, u + i * 0.3, h + 0.18, v + 0.1, 8);
  }
  for (const e of [-0.46, 0.46]) { F.cyl(C, 0.006, 0.006, 0.17, u + e, h + 0.2, v + 0.16, 8, 0.2); F.cyl(K, 0.02, 0.02, 0.03, u + e, h + 0.39, v + 0.26, 14, Math.PI / 2); }
  for (let i = 0; i < 9; i++) for (const w of [0, 1]) F.cyl(M.white, 0.03, 0.022, 0.05, u - 0.4 + i * 0.1, h + 0.505, v - 0.14 + w * 0.12, 14);
  // Macinacaffè
  F.box(K, 0.17, 0.3, 0.22, u + 0.74, h + 0.15, v - 0.02, 0.03);
  F.cyl(M.rail, 0.085, 0.05, 0.16, u + 0.74, h + 0.38, v - 0.02, 20);
  F.cyl(PBR.leather(0x3b2012, { rough: 0.6 }), 0.07, 0.047, 0.1, u + 0.74, h + 0.36, v - 0.02, 20);
  F.cyl(C, 0.03, 0.03, 0.05, u + 0.74, h + 0.2, v + 0.13, 16);
}

/** Cassa con schermo e lettore di carte. */
export function till(F, M, u, h, v) {
  F.box(M.black, 0.36, 0.09, 0.34, u, h + 0.045, v, 0.015);
  F.geo(M.black, softBox(0.34, 0.24, 0.025, 0.01, 2), u, h + 0.27, v - 0.02, 0.25 + Math.PI);
  F.cyl(M.steel, 0.02, 0.03, 0.12, u, h + 0.14, v - 0.03, 12);
  F.box(M.black, 0.08, 0.03, 0.15, u - 0.34, h + 0.03, v + 0.14, 0.01);
}

/** Lampada a sospensione. */
export function pendant(S, L, M, x, y, z, top, { shade, r = 0.17, h = 0.2, led }) {
  S.cyl(L, M.black, 0.006, 0.006, Math.max(0.05, top - y - h), x, (top + y + h) / 2, z, { seg: 6 });
  S.add(L, shade, new THREE.CylinderGeometry(r * 0.34, r, h, 28, 1, true), x, y + h / 2, z);
  S.add(L, shade, new THREE.CylinderGeometry(r * 0.32, r * 0.98, h * 0.98, 28, 1, true).scale(-1, 1, 1), x, y + h / 2, z);
  S.cyl(L, led, r * 0.8, r * 0.8, 0.012, x, y + 0.03, z, { seg: 24 });
}

/** Cassetta di legno con i prodotti (inclinata verso chi guarda). */
export function crate(F, wood, w, d, u, h, v, tilt = 0.24) {
  const g = (sx, sy, sz, a, b, c) => { const q = new THREE.BoxGeometry(sx, sy, sz); q.translate(a, b, c); F.geo(wood, q, u, h, v, tilt); };
  g(w, 0.014, d, 0, 0.007, 0);
  for (const e of [-1, 1]) { g(w, 0.075, 0.014, 0, 0.045, (e * d) / 2); g(0.014, 0.09, d, (e * w) / 2, 0.05, 0); }
}

export const shopMats = {
  wood: (S, c = 0x9a6d42, k = 0.32) => S.lit(BM.panelWood(c, { nx: 1, ny: 1, size: 1.4, rough: 0.5, coat: 0.2, key: 'shopw' }), k),
  gloss: (S, c, k = 0.32) => S.lit(BM.paint(c, { rough: 0.25, coat: 0.8 }), k),
};
