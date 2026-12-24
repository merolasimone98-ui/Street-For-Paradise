// Folla leggera delle grandi strutture (aeroporto, stazione, Comune, Agenzia Assicurativa, basiliche).
// Una persona di characters.js è fatta di una sessantina di mesh: qui le persone vengono messe in posa dall'animatore
// vero, «cotte» in un'unica geometria con i colori nei vertici e disegnate tutte insieme (una draw call per gruppo).
// - CrowdBatch: gente ferma (seduta, in coda, dietro i banconi). Uno shader leggero le dà vita: respiro, peso che si
//   sposta, testa che si gira piano, ognuno con la sua fase.
// - WalkCycle + Walker: passanti con il trolley. Il ciclo del passo è cotto in pochi fotogrammi, interpolati nel vertex
//   shader e fatti avanzare con la strada percorsa (i piedi non scivolano): una draw call per persona.
// - Staff: chi lavora agli sportelli. Da lontano è cotto; quando ti avvicini diventa una persona vera che ti segue
//   con lo sguardo e gesticola.
// Nessun uso dell'RNG della città: ogni gruppo ha un generatore proprio (prng).
import * as THREE from 'three';
import { makePerson, randomLook, HumanAnimator } from './characters.js';
import { prng } from './pbrtex.js';
import { MOBILE } from './settings.js';

/** Tempo e luce interna comuni a tutta la folla: li aggiorna BigSite.update. */
export const CROWD = { uT: { value: 0 }, uFill: { value: 0 } };

const HERO_DIST = 9; // sotto questa distanza chi è allo sportello diventa una persona animata
const ZONE = 34; // lato dei gruppi di persone (m)
const HERO_MAX = 4; // quante persone animate al massimo nello stesso momento
const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _nm = new THREE.Matrix3();
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _one = new THREE.Vector3(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);

/* =====================================================================
   Materiali
   ===================================================================== */
const TURN = 'vec3 crowdTurn(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z); }';

function crowdBase() {
  return new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.78, metalness: 0 });
}

/** Colori nei vertici codificati con la radice (8 bit senza bande) e luce interna di sera. */
function commonShader(shader) {
  shader.uniforms.uT = CROWD.uT;
  shader.uniforms.uFill = CROWD.uFill;
  shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n  vColor *= vColor;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float uFill;')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vColor * uFill;');
}

let stillMat = null;
/** Materiale della gente ferma (unico per tutti i gruppi). */
function stillMaterial() {
  if (stillMat) return stillMat;
  const m = crowdBase();
  m.onBeforeCompile = (sh) => {
    commonShader(sh);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec2 aSway;\nattribute vec4 aHead;\nuniform float uT;\n${TURN}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
  float hA = aHead.w * 0.62 * sin(uT * 0.37 + aSway.x) * sin(uT * 0.19 + aSway.x * 2.3);
  if (aHead.w > 0.5) objectNormal = crowdTurn(objectNormal, hA);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  if (aHead.w > 0.5) transformed = aHead.xyz + crowdTurn(transformed - aHead.xyz, hA);
  transformed.x += (sin(uT * 0.71 + aSway.x) * 0.011 + sin(uT * 1.63 + aSway.x * 2.7) * 0.002) * aSway.y;
  transformed.z += sin(uT * 0.53 + aSway.x * 1.7) * 0.009 * aSway.y;
  transformed.y += sin(uT * 1.55 + aSway.x) * 0.0028 * aSway.y;`);
  };
  m.customProgramCacheKey = () => 'sfp-crowd-still';
  m.userData.sharedAsset = true;
  stillMat = m;
  return m;
}

/** Materiale di un passante: ognuno ha la propria interpolazione uK (stesso programma per tutti). */
function walkMaterial() {
  const m = crowdBase();
  m.userData.uK = { value: 0 };
  m.onBeforeCompile = (sh) => {
    commonShader(sh);
    sh.uniforms.uK = m.userData.uK;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 pB;\nattribute vec3 nB;\nuniform float uK;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  objectNormal = normalize(mix(normal, nB, uK));')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed = mix(position, pB, uK);');
  };
  m.customProgramCacheKey = () => 'sfp-crowd-walk';
  return m;
}

/* =====================================================================
   Cottura di una persona in posa
   ===================================================================== */
/** Mesh visibili di una persona (le pupille, invisibili a distanza, si saltano). */
function partsOf(person) {
  const out = [];
  const head = person.userData.head;
  person.traverseVisible((o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position || (o.material && o.material.transparent)) return;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    if (o.geometry.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis() < 0.0045) return;
    let h = false;
    for (let p = o; p && p !== person; p = p.parent) if (p === head) { h = true; break; }
    out.push({ mesh: o, head: h });
  });
  return out;
}

const GONE = 0xffffffff; // vertice di una parte tolta (clusters, drop)

/** Vertici, normali, colori e indici di una persona nella posa attuale, nelle coordinate della persona (piedi a y = 0). */
export function bakePose(person, withColor = true) {
  person.position.set(0, 0, 0);
  person.rotation.set(0, 0, 0);
  person.updateMatrixWorld(true);
  const parts = partsOf(person);
  let n = 0, ni = 0;
  for (const { mesh } of parts) {
    const g = mesh.geometry;
    n += g.attributes.position.count;
    ni += g.index ? g.index.count : g.attributes.position.count;
  }
  const pos = new Float32Array(n * 3), nor = new Int8Array(n * 3);
  const col = withColor ? new Uint8Array(n * 3) : null, head = withColor ? new Uint8Array(n) : null;
  const idx = withColor ? new Uint32Array(ni) : null;
  const part = withColor ? new Uint8Array(n) : null, cells = [];
  let vo = 0, io = 0;
  for (const { mesh, head: isHead } of parts) {
    if (part) part.fill(cells.length, vo, vo + mesh.geometry.attributes.position.count);
    cells.push({ r: mesh.geometry.boundingSphere.radius * mesh.matrixWorld.getMaxScaleOnAxis(), head: isHead });
    const g = mesh.geometry, p = g.attributes.position, nn = g.attributes.normal;
    _nm.getNormalMatrix(mesh.matrixWorld);
    const c = mesh.userData.bake || (mesh.material.userData && mesh.material.userData.bake) || mesh.material.color || null;
    const r = c ? Math.round(255 * Math.sqrt(Math.min(1, Math.max(0, c.r)))) : 200;
    const gr = c ? Math.round(255 * Math.sqrt(Math.min(1, Math.max(0, c.g)))) : 200;
    const b = c ? Math.round(255 * Math.sqrt(Math.min(1, Math.max(0, c.b)))) : 200;
    for (let i = 0; i < p.count; i++) {
      const k = (vo + i) * 3;
      _v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
      pos[k] = _v.x; pos[k + 1] = _v.y; pos[k + 2] = _v.z;
      if (nn) {
        _v.fromBufferAttribute(nn, i).applyMatrix3(_nm).normalize();
        nor[k] = Math.round(_v.x * 127); nor[k + 1] = Math.round(_v.y * 127); nor[k + 2] = Math.round(_v.z * 127);
      } else nor[k + 1] = 127;
      if (withColor) { col[k] = r; col[k + 1] = gr; col[k + 2] = b; head[vo + i] = isHead ? 1 : 0; }
    }
    if (withColor) {
      const flip = mesh.matrixWorld.determinant() < 0;
      const cnt = g.index ? g.index.count : p.count;
      for (let i = 0; i < cnt; i++) idx[io + i] = (g.index ? g.index.array[i] : i) + vo;
      if (flip) for (let i = 0; i + 2 < cnt; i += 3) { const t = idx[io + i + 1]; idx[io + i + 1] = idx[io + i + 2]; idx[io + i + 2] = t; }
      io += cnt;
    }
    vo += p.count;
  }
  const pivot = new THREE.Vector3();
  if (person.userData.head) person.userData.head.getWorldPosition(pivot);
  return { n, pos, nor, col, head, idx, pivot, part, cells };
}

/**
 * Semplificazione: in ogni parte del corpo i vertici vicini si fondono in uno (celle grandi sul busto, piccole su viso,
 * mani e dettagli). far = versione per chi è lontano (circa un sesto dei triangoli); size ingrandisce le celle, drop toglie
 * le parti più piccole di quel raggio (occhi, labbra, dita: invisibili da lontano). → { map, n, idx }.
 */
export function clusters(b, far = false, { size = 1, drop = 0 } = {}) {
  const map = new Uint32Array(b.n), seen = new Map();
  const cells = b.cells.map(({ r, head }) => (r < drop ? 0 : size * (far ? Math.min(head ? 0.036 : 0.062, Math.max(0.016, r * 0.42)) : Math.min(head ? 0.0165 : 0.034, Math.max(0.0075, r * 0.2)))));
  let m = 0;
  for (let i = 0; i < b.n; i++) {
    const c = cells[b.part[i]], k = i * 3;
    if (!c) { map[i] = GONE; continue; }
    const x = Math.round(b.pos[k] / c) + 512, y = Math.round(b.pos[k + 1] / c) + 256, z = Math.round(b.pos[k + 2] / c) + 512;
    const key = (((x * 2048) + y) * 2048 + z) * 256 + b.part[i];
    let id = seen.get(key);
    if (id === undefined) { id = m++; seen.set(key, id); }
    map[i] = id;
  }
  const idx = [];
  for (let i = 0; i < b.idx.length; i += 3) {
    const p = map[b.idx[i]], q = map[b.idx[i + 1]], r = map[b.idx[i + 2]];
    if (p !== GONE && p !== q && q !== r && p !== r) idx.push(p, q, r);
  }
  return { map, n: m, idx: new Uint32Array(idx) };
}

/** Applica una semplificazione a un fotogramma cotto (gli stessi vertici si fondono in tutti i fotogrammi). */
export function simplified(b, C) {
  const pos = new Float32Array(C.n * 3), sum = new Float32Array(C.n * 3), w = new Uint16Array(C.n);
  const col = b.col ? new Uint8Array(C.n * 3) : null, head = b.head ? new Uint8Array(C.n) : null;
  for (let i = 0; i < b.n; i++) {
    const j = C.map[i], a = j * 3, k = i * 3;
    if (j === GONE) continue;
    for (let e = 0; e < 3; e++) { pos[a + e] += b.pos[k + e]; sum[a + e] += b.nor[k + e]; }
    if (col && !w[j]) { col[a] = b.col[k]; col[a + 1] = b.col[k + 1]; col[a + 2] = b.col[k + 2]; head[j] = b.head[i]; }
    w[j]++;
  }
  const nor = new Int8Array(C.n * 3);
  for (let j = 0; j < C.n; j++) {
    const a = j * 3, l = Math.hypot(sum[a], sum[a + 1], sum[a + 2]) || 1;
    for (let e = 0; e < 3; e++) { pos[a + e] /= w[j]; nor[a + e] = Math.round((sum[a + e] / l) * 127); }
  }
  return { n: C.n, pos, nor, col, head, idx: b.idx ? C.idx : null, pivot: b.pivot };
}

/** Libera materiali e geometrie proprie di una persona usata solo per la cottura (quelle condivise restano). */
export function dropPerson(person) {
  person.traverse((o) => {
    if (!o.isMesh) return;
    if (!o.geometry.userData.shared && !o.userData.sharedAsset) o.geometry.dispose();
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (!(m.userData && m.userData.sharedAsset)) m.dispose();
  });
}

/** Persona nello stato richiesto dell'animatore, assestata (molle a riposo). */
function posed(look, state = 'auto', opts = {}) {
  const person = makePerson(look);
  const anim = new HumanAnimator(person);
  if (opts.phase != null) { anim.phase = opts.phase; anim.time = opts.phase; }
  for (let i = 0; i < 90; i++) anim.update(1 / 45, { speed: 0, state, look: opts.look || 0, ...(opts.anim || {}) });
  return person;
}

/**
 * Persona già in posa «cotta» in una sola mesh (equipaggio di un'auto): coordinate della persona, piedi a y = 0. La testa si
 * gira piano da sola; sway = quanto si muove il busto (poco per chi è seduto al volante). La persona passata viene liberata.
 */
export function bakedFigure(person, { phase = 0, sway = 0.25, far = false } = {}) {
  const raw = bakePose(person), b = simplified(raw, clusters(raw, far)), n = b.n;
  dropPerson(person);
  const sw = new Float32Array(n * 2), hd = new Float32Array(n * 4), hip = (person.userData.hipHeight || 0.9) * 0.9;
  for (let i = 0; i < n; i++) {
    sw[i * 2] = phase * 1.7;
    sw[i * 2 + 1] = Math.max(0, b.pos[i * 3 + 1] - hip) * sway;
    hd.set([b.pivot.x, b.pivot.y, b.pivot.z, b.head[i]], i * 4);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(b.pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(b.nor, 3, true));
  geo.setAttribute('color', new THREE.BufferAttribute(b.col, 3, true));
  geo.setAttribute('aSway', new THREE.BufferAttribute(sw, 2));
  geo.setAttribute('aHead', new THREE.BufferAttribute(hd, 4));
  geo.setIndex(new THREE.BufferAttribute(b.idx, 1));
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, stillMaterial());
  mesh.castShadow = false; // sta dentro l'abitacolo
  mesh.receiveShadow = true;
  mesh.userData.noDeform = true;
  return mesh;
}

/* =====================================================================
   Gente ferma
   ===================================================================== */
export class CrowdBatch {
  /** seed: generatore proprio (stessa gente per lo stesso luogo); density 0-1 = quanta gente tenere (preset grafico). */
  constructor(seed = 1, density = 1, two = !MOBILE) {
    this.rnd = prng(seed);
    this.density = density;
    this.two = two; // due versioni: dettagliata da vicino, leggera da lontano
    this.items = [];
    this.zones = [];
  }

  /** Aspetto casuale con eventuali tratti fissi. */
  look(fixed = {}) {
    const l = randomLook(this.rnd);
    return { ...l, height: 1.58 + this.rnd() * 0.28, ...fixed };
  }

  /**
   * Persona in piedi: state = stato dell'animatore ('auto' | 'phone' | 'call' | 'give'…). keep: sempre presente
   * (chi lavora agli sportelli), altrimenti può sparire con una densità bassa. Ritorna false se non c'è.
   */
  stand(x, y, z, ry, { look = {}, state = 'auto', keep = false } = {}) {
    const l = this.look(look), phase = this.rnd() * 10, on = this.rnd() < this.density;
    if (!keep && !on) return false;
    this.items.push({ look: l, state, x, y, z, ry, sit: 0, phase });
    return true;
  }

  /** Persona seduta: y = quota della seduta. */
  sit(x, y, z, ry, { look = {}, keep = false } = {}) {
    const l = this.look(look), phase = this.rnd() * 10, on = this.rnd() < this.density;
    if (!keep && !on) return false;
    this.items.push({ look: l, state: 'sit', x, y, z, ry, sit: 1, phase });
    return true;
  }

  /** Unisce tutti in una sola mesh (null se il gruppo è vuoto). */
  build(parent) {
    // Un gruppo ogni ZONE metri: chi è fuori dall'inquadratura (o dalle ombre) non si disegna
    const zones = new Map();
    for (const it of this.items) {
      const k = `${Math.round(it.x / ZONE)},${Math.round(it.z / ZONE)}`;
      if (!zones.has(k)) zones.set(k, []);
      zones.get(k).push(it);
    }
    this.items.length = 0;
    const two = this.two;
    for (const items of zones.values()) {
      const near = [], far = [];
      for (const it of items) {
        const person = posed(it.look, it.state, { phase: it.phase });
        const lift = it.sit ? 0.05 - person.userData.hipHeight : 0;
        const raw = bakePose(person);
        dropPerson(person);
        if (two) near.push({ it, lift, b: simplified(raw, clusters(raw)) });
        far.push({ it, lift, b: simplified(raw, clusters(raw, two)) });
      }
      const lo = this.zoneMesh(parent, far, !two), hi = two ? this.zoneMesh(parent, near, true) : null;
      if (hi) hi.visible = false;
      this.zones.push({ lo, hi, c: lo.geometry.boundingSphere.center, r: lo.geometry.boundingSphere.radius });
    }
    return this.zones[0] ? this.zones[0].lo : null;
  }

  /** Vicino al giocatore si disegna la versione dettagliata (con l'ombra), lontano quella leggera. */
  /** Mostra o nasconde tutta la folla del livello (edificio chiuso). */
  show(on) {
    this.hidden = !on;
    for (const z of this.zones) { z.lo.visible = on; if (z.hi) z.hi.visible = false; }
  }

  lod(p) {
    if (this.hidden) return;
    for (const z of this.zones) {
      if (!z.hi) continue;
      const near = Math.abs(p.y - z.c.y) < 5 && Math.hypot(p.x - z.c.x, p.z - z.c.z) - z.r < 7;
      if (z.hi.visible !== near) { z.hi.visible = near; z.lo.visible = !near; }
    }
  }

  zoneMesh(parent, baked, shadow) {
    let n = 0, ni = 0;
    for (const { b } of baked) { n += b.n; ni += b.idx.length; }
    const pos = new Float32Array(n * 3), nor = new Int8Array(n * 3), col = new Uint8Array(n * 3);
    const sway = new Float32Array(n * 2), head = new Float32Array(n * 4), idx = new Uint32Array(ni);
    let vo = 0, io = 0;
    for (const { it, b, lift } of baked) {
      _q.setFromAxisAngle(UP, it.ry);
      _m.compose(_v.set(it.x, it.y + lift, it.z), _q, _one);
      const pv = b.pivot.clone().applyMatrix4(_m);
      const base = it.sit ? it.y : it.y + 0.1;
      const c = Math.cos(it.ry), s = Math.sin(it.ry);
      for (let i = 0; i < b.n; i++) {
        const k = (vo + i) * 3;
        _v.set(b.pos[i * 3], b.pos[i * 3 + 1], b.pos[i * 3 + 2]).applyMatrix4(_m);
        pos[k] = _v.x; pos[k + 1] = _v.y; pos[k + 2] = _v.z;
        const nx = b.nor[i * 3], nz = b.nor[i * 3 + 2];
        nor[k] = Math.round(c * nx + s * nz); nor[k + 1] = b.nor[i * 3 + 1]; nor[k + 2] = Math.round(-s * nx + c * nz);
        sway[(vo + i) * 2] = it.phase * 1.7;
        sway[(vo + i) * 2 + 1] = Math.max(0, _v.y - base) * (it.sit ? 0.55 : 1);
        const h = (vo + i) * 4;
        head[h] = pv.x; head[h + 1] = pv.y; head[h + 2] = pv.z; head[h + 3] = b.head[i];
      }
      col.set(b.col, vo * 3);
      for (let i = 0; i < b.idx.length; i++) idx[io + i] = b.idx[i] + vo;
      vo += b.n;
      io += b.idx.length;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
    geo.setAttribute('aSway', new THREE.BufferAttribute(sway, 2));
    geo.setAttribute('aHead', new THREE.BufferAttribute(head, 4));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, stillMaterial());
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.userData.crowd = baked.length;
    parent.add(mesh);
    return mesh;
  }
}

/* =====================================================================
   Passanti
   ===================================================================== */
/** Trolley tirato dalla mano sinistra (x > 0), inclinato, con la maniglia che arriva alla mano. */
function trolleyGeometry(color) {
  const geos = [];
  const add = (geo, x, y, z, rx, c) => {
    _q.setFromEuler(new THREE.Euler(rx, 0, 0));
    geo.applyMatrix4(_m2.compose(_v.set(x, y, z), _q, _one));
    geos.push([geo, new THREE.Color(c)]);
  };
  // Asse del trolley: dalle ruote a terra (dietro) fino alla mano, inclinato di T; at(s) = punto a s metri dalle ruote
  const T = 0.72, X = 0.27;
  const at = (s) => [0.04 + Math.cos(T) * s, -0.62 + Math.sin(T) * s];
  const on = (geo, dx, s, c) => add(geo, X + dx, ...at(s), T, c);
  on(new THREE.BoxGeometry(0.34, 0.5, 0.2), 0, 0.33, color);
  for (const s of [0.17, 0.33, 0.49]) on(new THREE.BoxGeometry(0.352, 0.02, 0.206), 0, s, 0x15161a);
  for (const dx of [-0.1, 0.1]) on(new THREE.CylinderGeometry(0.007, 0.007, 0.36, 6), dx, 0.75, 0xb9bec4);
  on(new THREE.BoxGeometry(0.22, 0.028, 0.03), 0, 0.93, 0x17181b);
  for (const dx of [-0.13, 0.13]) {
    const w = new THREE.CylinderGeometry(0.04, 0.04, 0.03, 12);
    w.rotateZ(Math.PI / 2);
    add(w, X + dx, 0.04, -0.62, 0, 0x101012);
  }
  return geos;
}

/** Aggiunge parti rigide (il trolley) in coda a un fotogramma cotto. */
function appendParts(b, geos) {
  let n = 0, ni = 0;
  for (const [g] of geos) { n += g.attributes.position.count; ni += g.index.count; }
  const pos = new Float32Array(b.pos.length + n * 3), nor = new Int8Array(b.nor.length + n * 3);
  pos.set(b.pos); nor.set(b.nor);
  const col = b.col ? new Uint8Array(b.col.length + n * 3) : null, idx = b.idx ? new Uint32Array(b.idx.length + ni) : null;
  if (col) { col.set(b.col); idx.set(b.idx); }
  let vo = b.n, io = b.idx ? b.idx.length : 0;
  for (const [g, c] of geos) {
    const p = g.attributes.position, nn = g.attributes.normal;
    pos.set(p.array, vo * 3);
    for (let i = 0; i < p.count * 3; i++) nor[vo * 3 + i] = Math.round(nn.array[i] * 127);
    if (col) {
      for (let i = 0; i < p.count; i++) {
        col[(vo + i) * 3] = Math.round(255 * Math.sqrt(c.r));
        col[(vo + i) * 3 + 1] = Math.round(255 * Math.sqrt(c.g));
        col[(vo + i) * 3 + 2] = Math.round(255 * Math.sqrt(c.b));
      }
      for (let i = 0; i < g.index.count; i++) idx[io + i] = g.index.array[i] + vo;
      io += g.index.count;
    }
    vo += p.count;
  }
  return { n: vo, pos, nor, col, idx, pivot: b.pivot };
}

/** Ciclo del passo di un aspetto: N fotogrammi + la posa da fermo, con gli attributi condivisi tra i fotogrammi vicini. */
export class WalkCycle {
  constructor(look, { speed = 1.25, frames = 10, trolley = null } = {}) {
    const person = makePerson(look);
    const anim = new HumanAnimator(person);
    const st = { speed, state: 'auto', grounded: true, look: 0, luggage: trolley != null };
    for (let i = 0; i < 160; i++) anim.update(1 / 50, st);
    // Fase del passo in characters.js: speed · 2,3 + 1,1 rad/s
    const T = (Math.PI * 2) / (speed * 2.3 + 1.1);
    const geos = trolley != null ? () => trolleyGeometry(trolley) : null;
    const baked = [];
    let C = null;
    for (let i = 0; i < frames; i++) {
      const raw = bakePose(person, i === 0);
      C = C || clusters(raw);
      let b = simplified(raw, C);
      if (geos) b = appendParts(b, geos());
      baked.push(b);
      for (let k = 0; k < 4; k++) anim.update(T / frames / 4, st);
    }
    // Da fermo: due respiri interpolati
    const idle = { speed: 0, state: 'auto', grounded: true, look: 0, luggage: trolley != null };
    for (let i = 0; i < 120; i++) anim.update(1 / 50, idle);
    let s0 = simplified(bakePose(person, false), C);
    for (let i = 0; i < 70; i++) anim.update(1 / 50, idle);
    let s1 = simplified(bakePose(person, false), C);
    if (geos) { s0 = appendParts(s0, geos()); s1 = appendParts(s1, geos()); }
    dropPerson(person);
    const col = new THREE.BufferAttribute(baked[0].col, 3, true), idx = new THREE.BufferAttribute(baked[0].idx, 1);
    const P = baked.map((b) => new THREE.BufferAttribute(b.pos, 3)), Nn = baked.map((b) => new THREE.BufferAttribute(b.nor, 3, true));
    const make = (pa, na, pb, nb) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', pa);
      g.setAttribute('normal', na);
      g.setAttribute('pB', pb);
      g.setAttribute('nB', nb);
      g.setAttribute('color', col);
      g.setIndex(idx);
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.3);
      return g;
    };
    this.frames = P.map((_, i) => make(P[i], Nn[i], P[(i + 1) % frames], Nn[(i + 1) % frames]));
    const a0 = new THREE.BufferAttribute(s0.pos, 3), a1 = new THREE.BufferAttribute(s1.pos, 3);
    this.idle = make(a0, new THREE.BufferAttribute(s0.nor, 3, true), a1, new THREE.BufferAttribute(s1.nor, 3, true));
    this.stride = speed * T;
    this.speed = speed;
  }

  dispose() {
    for (const g of this.frames) g.dispose();
    this.idle.dispose();
  }
}

/**
 * Passante su un percorso chiuso di punti { x, y, z, wait?, belt?, face? }: `wait` = quanto si ferma arrivato lì (s),
 * `belt` = il tratto verso il punto si percorre fermi sulla scala mobile a quella velocità, `face` = verso dove guarda
 * mentre aspetta. Si ferma anche se il giocatore gli taglia la strada.
 */
export class Walker {
  constructor(parent, cycle, route, start = 0, seed = 1) {
    this.cycle = cycle;
    this.route = route;
    this.mat = walkMaterial();
    this.mesh = new THREE.Mesh(cycle.frames[0], this.mat);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    parent.add(this.mesh);
    this.rnd = prng(seed);
    this.i = Math.floor(start) % route.length;
    this.t = 0;
    this.hold = 0;
    this.block = 0;
    this.dist = this.rnd() * 2;
    this.time = this.rnd() * 9;
    const p = route[this.i];
    this.pos = new THREE.Vector3(p.x, p.y, p.z);
    this.yaw = 0;
    this.moving = 0;
    this.speed = cycle.speed * (0.9 + this.rnd() * 0.2);
    this.place();
  }

  /** L'animazione avanza sempre; focus = posizione del giocatore nelle coordinate del gruppo (per non passargli attraverso). */
  update(dt, focus) {
    this.time += dt;
    const next = this.route[(this.i + 1) % this.route.length];
    const dx = next.x - this.pos.x, dy = next.y - this.pos.y, dz = next.z - this.pos.z;
    const d = Math.hypot(dx, dy, dz), flat = Math.hypot(dx, dz);
    let want = 0;
    if (this.hold > 0) this.hold -= dt;
    else {
      const v = next.belt || this.speed;
      // Qualcuno davanti: ci si ferma (al massimo qualche secondo, poi si prosegue)
      let stop = false;
      if (focus && !next.belt && Math.abs(focus.y - this.pos.y) < 1.5) {
        const fx = focus.x - this.pos.x, fz = focus.z - this.pos.z, fd = Math.hypot(fx, fz);
        stop = fd < 1.15 && fx * dx + fz * dz > 0 && this.block < 5;
      }
      this.block = stop ? this.block + dt : Math.max(0, this.block - dt * 0.5);
      if (!stop) {
        const step = Math.min(d, v * dt);
        if (d > 1e-4) this.pos.addScaledVector(_v.set(dx, dy, dz), step / d);
        want = next.belt ? 0 : 1;
        if (want) this.dist += step;
        if (d - step < 0.02) {
          this.i = (this.i + 1) % this.route.length;
          if (next.wait) this.hold = next.wait * (0.7 + this.rnd() * 0.6);
        }
      }
      if (flat > 0.05) this.want = Math.atan2(dx, dz);
    }
    if (this.hold > 0 && this.route[this.i].face != null) this.want = this.route[this.i].face;
    if (this.want != null) {
      let a = (this.want - this.yaw) % (Math.PI * 2);
      if (a > Math.PI) a -= Math.PI * 2; else if (a < -Math.PI) a += Math.PI * 2;
      this.yaw += a * (1 - Math.exp(-7 * dt));
    }
    this.moving = want;
    this.place();
  }

  place() {
    const c = this.cycle;
    if (this.moving) {
      const f = ((this.dist / c.stride) % 1 + 1) % 1 * c.frames.length;
      const i = Math.floor(f) % c.frames.length;
      this.mesh.geometry = c.frames[i];
      this.mat.userData.uK.value = f - Math.floor(f);
    } else {
      this.mesh.geometry = c.idle;
      this.mat.userData.uK.value = 0.5 + 0.5 * Math.sin(this.time * 1.4);
    }
    this.mesh.position.copy(this.pos);
    this.mesh.rotation.y = this.yaw;
  }

  dispose() {
    if (this.mesh.parent) this.mesh.parent.remove(this.mesh);
    this.mat.dispose();
  }
}

/* =====================================================================
   Personale agli sportelli
   ===================================================================== */
export class Staff {
  /** Ogni addetto ha la sua mesh cotta e, da vicino, la persona vera (creata al primo avvicinamento). */
  constructor(parent, look, x, y, z, ry, { state = 'auto', seat = null } = {}) {
    this.parent = parent;
    this.look = look;
    this.state = state;
    this.x = x; this.y = y; this.z = z; this.ry = ry;
    this.seat = seat;
    this.gesture = null; // { state, t }: gesto da fare (dare un documento, indicare…)
    const cb = new CrowdBatch(1 + Math.abs(Math.round(x * 31 + z * 17 + y * 7)), 1, false);
    if (seat != null) cb.items.push({ look, state: 'sit', x, y: seat, z, ry, sit: 1, phase: (x * 1.7 + z) % 10 });
    else cb.items.push({ look, state, x, y, z, ry, sit: 0, phase: (x * 1.7 + z) % 10 });
    this.baked = cb.build(parent);
    this.person = null;
    this.anim = null;
    this.live = false;
  }

  /** Distanza dal giocatore (coordinate del gruppo), infinita se su un altro piano. */
  distTo(p) {
    return Math.abs(p.y - this.y) > 2.4 ? Infinity : Math.hypot(p.x - this.x, p.z - this.z);
  }

  /** Addetto presente o fuori servizio (sportello chiuso). */
  show(on) {
    if (on === !this.hidden) return;
    this.hidden = !on;
    this.setLive(false);
    this.baked.visible = on;
  }

  setLive(on) {
    if (this.hidden) on = false;
    if (on === this.live) return;
    this.live = on;
    if (on && !this.person) {
      const p = makePerson({ hands: true, ...this.look });
      p.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      p.position.set(this.x, this.seat != null ? this.seat - p.userData.hipHeight + 0.05 : this.y, this.z);
      p.rotation.y = this.ry;
      this.parent.add(p);
      this.person = p;
      this.anim = new HumanAnimator(p);
      // Di sera lo stesso leggero riempimento della folla: gli interni sono illuminati dai soffitti
      const ms = new Set();
      p.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) if (m.emissive && !m.emissive.getHex() && !(m.userData && m.userData.sharedAsset)) ms.add(m); });
      this.fill = [...ms];
      for (const m of this.fill) { m.emissive.copy(m.color); if (m.map) m.emissiveMap = m.map; m.emissiveIntensity = 0; }
    }
    if (this.person) this.person.visible = on;
    this.baked.visible = !on && !this.hidden;
  }

  update(dt, focus) {
    if (!this.live || !this.anim) return;
    if (this.fill.length && this.fill[0].emissiveIntensity !== CROWD.uFill.value) for (const m of this.fill) m.emissiveIntensity = CROWD.uFill.value;
    let look = Math.atan2(focus.x - this.x, focus.z - this.z) - this.ry;
    look = ((look + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    if (Math.abs(look) > 1.7) look = 0;
    let st = this.seat != null ? 'sit' : this.state;
    if (this.gesture) {
      this.gesture.t -= dt;
      if (this.gesture.t <= 0) this.gesture = null; else st = this.gesture.state;
    }
    this.anim.update(dt, { speed: 0, state: st, look: Math.max(-0.95, Math.min(0.95, look)) });
  }

  /** Gesto breve (stato dell'animatore) per `t` secondi. */
  act(state, t = 1.6) {
    this.gesture = { state, t };
  }

  dispose() {
    if (this.person) { this.parent.remove(this.person); dropPerson(this.person); this.person = null; }
  }
}

/** Tiene vive solo le persone più vicine al giocatore. */
export function updateStaff(list, dt, focus, on = true) {
  const near = on ? list.filter((s) => !s.hidden).map((s) => [s.distTo(focus), s]).filter((e) => e[0] < HERO_DIST).sort((a, b) => a[0] - b[0]).slice(0, HERO_MAX) : [];
  for (const s of list) {
    const live = near.some((e) => e[1] === s);
    s.setLive(live);
    if (live) s.update(dt, focus);
  }
}
