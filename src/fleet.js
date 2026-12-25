// Veicoli istanziati: il traffico lontano e le auto in sosta lungo i marciapiedi, disegnati in poche draw call.
// Un veicolo vero (vehicle.js) è fatto di oltre cento mesh: qui la stessa carrozzeria (con il pilota, sulle due ruote) si
// «cuoce» in un'unica geometria per modello, con colore, ruvidità, metallo e tipo di superficie nei vertici, e si
// disegna con InstancedMesh in tre dettagli:
//   0 = da vicino, 1 = fino a LOD_FAR metri, 2 = lontano (qualche centinaio di triangoli).
// Il materiale è PBR come quello dei veicoli veri: vernice con trasparente lucido che riflette la mappa d'ambiente, vetri
// scuri, cromature, gomme. Ogni istanza ha la sua vernice, i fari, gli stop, le frecce e le ruote che girano (nello shader).
// Di notte una pozza di luce sull'asfalto segue i fari di ogni mezzo del traffico (una sola draw call, nessuna luce in più).
// La selezione (dettaglio, dentro o fuori dall'inquadratura) si fa qui a ogni fotogramma, dopo la camera.
import * as THREE from 'three';
import { buildModelMesh, SPECS, paintTone } from './vehicle.js';
import { VEHICLE_MODELS } from './items.js';
import { makePerson, HumanAnimator } from './characters.js';
import { canvasTexture } from './pbrtex.js';
import { CROWD } from './crowd.js';
import { MOBILE } from './settings.js';

/** Categorie di superficie (nel terzo valore di aMat). */
const FIXED = 0, PAINT = 1, GLASS = 2, HEAD = 3, TAIL = 4, LEFT = 5, RIGHT = 6, SHIRT = 7;
const LOD_HERO = MOBILE ? 20 : 26; // sotto questa distanza il dettaglio pieno
const LOD_FAR = MOBILE ? 48 : 68; // oltre questa distanza la versione leggera
const MAX = 96; // istanze per modello e dettaglio
/** Lato delle celle in cui si fondono i vertici (m), per dettaglio: auto, due ruote. */
const CELLS = { car: [0.012, 0.045, 0.13], ride: [0.012, 0.03, 0.075] };
/** Pilota delle due ruote: giubbotto a colori (iTint), jeans e guanti scuri uguali per tutti. */
export const RIDER = { sex: 'm', skin: 0xd29f78, hair: 0x1b1410, hairStyle: 'short', shirt: 0x31f0c7, pants: 0x2b3446, shoes: 0x17181b, sleeves: 'long', height: 1.76, cap: 0x15161a, glasses: false, beard: false };

const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3(), _m = new THREE.Matrix4(), _w = new THREE.Vector3();
const _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _one = new THREE.Vector3(1, 1, 1);
const _s = new THREE.Sphere(), _f = new THREE.Frustum(), _c = new THREE.Color();

const specOf = (model) => { const d = VEHICLE_MODELS[model]; return { ...SPECS[d.kind], ...(d.spec || {}) }; };

/* =====================================================================
   Cottura
   ===================================================================== */
/** Pezzi di un modello nelle coordinate del veicolo: [{ pos, nor, idx, cat, color, rough, metal, hub, r }]. */
function partsOf(model) {
  const s = specOf(model), built = buildModelMesh(model, 0xffffff, { flat: true }), root = built.group, ride = !!s.ride;
  let rider = null;
  if (ride) {
    rider = makePerson(RIDER);
    rider.position.set(0, s.seatY - rider.userData.hipHeight, s.seatZ);
    root.add(rider);
    root.updateMatrixWorld(true);
    const anim = new HumanAnimator(rider), G = root.userData.grips;
    const grips = G ? { L: { a: G.L, b: null, w: 0 }, R: { a: G.R, b: null, w: 0 } } : null;
    for (let i = 0; i < 40; i++) anim.update(1 / 30, { speed: 0, state: 'ride', lean: 0, grips });
  }
  root.updateMatrixWorld(true);
  const wheelOf = new Map();
  for (const w of built.wheels) w.node.traverse((o) => wheelOf.set(o, w));
  const out = [];
  root.traverseVisible((o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material, g = o.geometry;
    if (m.blending === THREE.AdditiveBlending) return;
    if (!g.boundingSphere) g.computeBoundingSphere();
    _s.copy(g.boundingSphere).applyMatrix4(o.matrixWorld);
    if (_s.radius < 0.012) return;
    // Interni: dietro i vetri scuri non si vedono; restano pianale e passaruota (chiudono la scocca da sotto)
    if (o.userData.noDeform && !(_s.radius > 0.22 && _s.center.y < 0.62)) return;
    let cat = FIXED;
    if (m === built.lights.head) cat = HEAD;
    else if (m === built.lights.tail) cat = TAIL;
    else if (built.blink && m === built.blink.L) cat = LEFT;
    else if (built.blink && m === built.blink.R) cat = RIGHT;
    else if (m.userData.paint) cat = PAINT;
    else if (m.userData.glass || m.transparent) cat = GLASS;
    else if (rider && m.color && m.color.getHex() === RIDER.shirt) cat = SHIRT;
    const p = g.attributes.position, nn = g.attributes.normal, n = p.count, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
    _nm.getNormalMatrix(o.matrixWorld);
    for (let i = 0; i < n; i++) {
      _v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).toArray(pos, i * 3);
      if (nn) _n.fromBufferAttribute(nn, i).applyMatrix3(_nm).normalize().toArray(nor, i * 3); else nor[i * 3 + 1] = 1;
    }
    const cnt = g.index ? g.index.count : n, flip = o.matrixWorld.determinant() < 0, idx = new Uint32Array(cnt);
    for (let i = 0; i < cnt; i += 3) {
      const a = g.index ? g.index.array[i] : i, b = g.index ? g.index.array[i + 1] : i + 1, c = g.index ? g.index.array[i + 2] : i + 2;
      idx[i] = a; idx[i + 1] = flip ? c : b; idx[i + 2] = flip ? b : c;
    }
    const w = wheelOf.get(o);
    let hub = null;
    if (w) { w.node.getWorldPosition(_w); hub = [_w.x, _w.y, _w.z, w.front === false ? 1 : 2]; }
    const bake = m.userData.bake || m.color || _c.set(0x888888);
    out.push({ pos, nor, idx, cat, color: [bake.r, bake.g, bake.b], rough: cat === GLASS ? 0.06 : m.roughness ?? 0.6, metal: cat === GLASS ? 0 : m.metalness ?? 0, hub, r: _s.radius });
  });
  if (rider) {
    rider.traverse((o) => { if (o.isMesh) { if (!o.geometry.userData.shared) o.geometry.dispose(); for (const m of [].concat(o.material)) if (!(m.userData && m.userData.sharedAsset)) m.dispose(); } });
    root.remove(rider);
  }
  root.traverse((o) => { if (o.isMesh && !o.geometry.userData.shared && !o.geometry.userData.sharedAsset) o.geometry.dispose(); });
  return out;
}

/** Unisce i pezzi fondendo i vertici vicini (celle di lato `cell`, spigoli netti); min = pezzi più piccoli esclusi. */
function weld(parts, cell, min) {
  const pos = [], nor = [], col = [], mat = [], hub = [], idx = [];
  for (const P of parts) {
    if (P.r < min) continue;
    const n = P.pos.length / 3, k = Math.min(cell, Math.max(0.006, P.r * 0.45)), cells = new Map(), verts = new Map(), map = new Uint32Array(n), cp = [], vs = [];
    for (let i = 0; i < n; i++) {
      const x = P.pos[i * 3], y = P.pos[i * 3 + 1], z = P.pos[i * 3 + 2];
      const key = ((Math.round(x / k) + 1024) * 2048 + Math.round(y / k) + 512) * 2048 + Math.round(z / k) + 1024;
      let q = cells.get(key);
      if (q === undefined) { q = cp.length; cells.set(key, q); cp.push([0, 0, 0, 0]); }
      const w = cp[q];
      w[0] += x; w[1] += y; w[2] += z; w[3]++;
      const a = P.nor[i * 3], b = P.nor[i * 3 + 1], c = P.nor[i * 3 + 2], ax = Math.abs(a), ay = Math.abs(b), az = Math.abs(c);
      const f = ax >= ay && ax >= az ? (a > 0 ? 0 : 1) : ay >= az ? (b > 0 ? 2 : 3) : c > 0 ? 4 : 5, kv = q * 6 + f;
      let v = verts.get(kv);
      if (v === undefined) { v = vs.length; verts.set(kv, v); vs.push([q, 0, 0, 0]); }
      vs[v][1] += a; vs[v][2] += b; vs[v][3] += c;
      map[i] = v;
    }
    const base = pos.length / 3, seen = new Set(), used = idx.length;
    for (let i = 0; i < P.idx.length; i += 3) {
      const a = map[P.idx[i]], b = map[P.idx[i + 1]], c = map[P.idx[i + 2]], qa = vs[a][0], qb = vs[b][0], qc = vs[c][0];
      if (qa === qb || qb === qc || qa === qc) continue;
      const key = Math.min(a, b, c) * 4194304 + Math.max(a, b, c) * 2 + (a + b + c) / 1e6;
      if (seen.has(key)) continue;
      seen.add(key);
      idx.push(a + base, b + base, c + base);
    }
    if (idx.length === used) continue;
    for (const u of vs) {
      const w = cp[u[0]], l = Math.hypot(u[1], u[2], u[3]) || 1;
      pos.push(w[0] / w[3], w[1] / w[3], w[2] / w[3]);
      nor.push(u[1] / l, u[2] / l, u[3] / l);
      col.push(Math.sqrt(P.color[0]), Math.sqrt(P.color[1]), Math.sqrt(P.color[2]));
      mat.push(P.rough, P.metal, P.cat);
      if (P.hub) hub.push(...P.hub); else hub.push(0, 0, 0, 0);
    }
  }
  const g = new THREE.BufferGeometry(), nv = pos.length / 3;
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(nor, (x) => Math.round(x * 127)), 3, true));
  g.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from(col, (x) => Math.round(Math.min(1, x) * 255)), 3, true));
  g.setAttribute('aMat', new THREE.Float32BufferAttribute(mat, 3));
  g.setAttribute('aHub', new THREE.Float32BufferAttribute(hub, 4));
  g.setIndex(nv > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.8, 0), 3);
  return g;
}

/* =====================================================================
   Materiale
   ===================================================================== */
function fleetMaterial(rich) {
  const o = { color: 0xffffff, vertexColors: true, roughness: 1, metalness: 1, envMapIntensity: 1.25 };
  const m = rich ? new THREE.MeshPhysicalMaterial({ ...o, clearcoat: 1, clearcoatRoughness: 0.04 }) : new THREE.MeshStandardMaterial(o);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFill = CROWD.uFill;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec3 aMat;
attribute vec4 aHub;
attribute vec3 iPaint;
attribute vec3 iTint;
attribute vec4 iLamp;
attribute vec2 iWheel;
varying vec3 vSurf;
varying vec3 vGlow;
vec3 fleetRoll(vec3 v, float s, float c) { return vec3(v.x, c * v.y - s * v.z, s * v.y + c * v.z); }
vec3 fleetTurn(vec3 v, float s, float c) { return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z); }`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
  float wS = sin(iWheel.x), wC = cos(iWheel.x), tS = sin(iWheel.y), tC = cos(iWheel.y);
  if (aHub.w > 0.5) { objectNormal = fleetRoll(objectNormal, wS, wC); if (aHub.w > 1.5) objectNormal = fleetTurn(objectNormal, tS, tC); }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  if (aHub.w > 0.5) { vec3 wP = fleetRoll(transformed - aHub.xyz, wS, wC); if (aHub.w > 1.5) wP = fleetTurn(wP, tS, tC); transformed = aHub.xyz + wP; }`)
      .replace('#include <color_vertex>', `#include <color_vertex>
  vColor *= vColor;
  float cat = floor(aMat.z + 0.5);
  if (cat == 1.0) vColor = iPaint; else if (cat == 7.0) vColor = iTint;
  vSurf = vec3(aMat.xy, cat == 1.0 || cat == 2.0 ? 1.0 : 0.0);
  vGlow = cat == 3.0 ? vec3(1.0, 0.888, 0.672) * iLamp.x : cat == 4.0 ? vec3(1.0, 0.0103, 0.0103) * iLamp.y : cat == 5.0 ? vec3(1.0, 0.195, 0.0) * iLamp.z : cat == 6.0 ? vec3(1.0, 0.195, 0.0) * iLamp.w : vec3(0.0);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uFill;\nvarying vec3 vSurf;\nvarying vec3 vGlow;')
      .replace('#include <roughnessmap_fragment>', rich ? 'float roughnessFactor = vSurf.x;' : 'float roughnessFactor = mix(vSurf.x, min(vSurf.x, 0.2), vSurf.z);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vGlow + diffuseColor.rgb * uFill * 0.35;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\n  material.clearcoat *= vSurf.z;\n#endif');
  };
  m.customProgramCacheKey = () => `sfp-fleet-${rich ? 1 : 0}`;
  return m;
}

/** Fascio dei fari sull'asfalto (due macchie allungate davanti al muso). */
function beamMaterial() {
  const map = canvasTexture('fleet:beam', 128, (g, w, h) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'lighter';
    for (const x of [0.36, 0.64]) {
      const G = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      G.addColorStop(0, 'rgba(255,255,255,0.75)');
      G.addColorStop(0.3, 'rgba(255,255,255,0.42)');
      G.addColorStop(0.65, 'rgba(255,255,255,0.12)');
      G.addColorStop(1, 'rgba(255,255,255,0)');
      g.save();
      g.translate(w * x, h * 0.6);
      g.scale(w * 0.34, h * 0.4);
      g.fillStyle = G;
      g.beginPath();
      g.arc(0, 0, 1, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  }, { srgb: true });
  return new THREE.MeshBasicMaterial({ map, color: 0xffe2b0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
}

/* =====================================================================
   Flotta
   ===================================================================== */
const BAKED = new Map(); // modello → [geometria per dettaglio], condivise tra le partite
/** Geometrie di un modello nei tre dettagli (le auto in sosta usano anche il dettaglio 0). */
function bakedLevel(model, level) {
  const key = `${model}|${level}`;
  let g = BAKED.get(key);
  if (!g) {
    let parts = BAKED.get(model);
    if (!parts) { parts = partsOf(model); BAKED.set(model, parts); }
    const ride = !!specOf(model).ride;
    g = weld(parts, CELLS[ride ? 'ride' : 'car'][level], level === 0 ? 0.014 : level === 1 ? 0.03 : ride ? 0.05 : 0.09);
    BAKED.set(key, g);
  }
  return g;
}

export class Fleet {
  /**
   * scene: scena della città; parked: auto in sosta decorative [{ model, color, x, z, rot }] (world.parkedDecor);
   * rich: vernice con trasparente lucido (preset Medio e Ultra).
   */
  constructor(scene, parked = [], rich = true) {
    this.scene = scene;
    this.rich = rich;
    this.group = new THREE.Group();
    this.group.name = 'fleet';
    this.group.userData.ownLod = true;
    scene.add(this.group);
    this.mat = fleetMaterial(rich);
    this.sets = new Map(); // `${modello}|${dettaglio}` → InstancedMesh con i suoi attributi
    this.night = 0;
    this.cam = new THREE.Vector3();
    this.cull = false;
    this.hits = 0;
    const beamGeo = new THREE.PlaneGeometry(6.4, 11);
    beamGeo.rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0.045, 5.2);
    this.beams = new THREE.InstancedMesh(beamGeo, beamMaterial(), MAX);
    this.beams.frustumCulled = false;
    this.beams.renderOrder = 2;
    this.beams.count = 0;
    this.beams.visible = false;
    this.group.add(this.beams);
    this.parked = parked.map((o) => {
      const s = specOf(o.model);
      return { ...o, m: new THREE.Matrix4().compose(_v.set(o.x, 0, o.z), _q.setFromAxisAngle(_w.set(0, 1, 0), o.rot), _one).clone(), paint: paintTone(o.color), r: s.len * 0.6 };
    });
  }

  /** Prepara in anticipo le geometrie dei modelli (durante il caricamento, non alla prima comparsa in strada). */
  warm(models) {
    for (const m of new Set(models)) { this.set(m, 1); this.set(m, 2); }
    for (const m of new Set(this.parked.map((p) => p.model))) for (let l = 0; l < 3; l++) this.set(m, l);
  }

  set(model, level) {
    const key = `${model}|${level}`;
    let S = this.sets.get(key);
    if (S) return S;
    const base = bakedLevel(model, level), geo = new THREE.BufferGeometry();
    for (const k of Object.keys(base.attributes)) geo.setAttribute(k, base.attributes[k]);
    geo.setIndex(base.index);
    geo.boundingSphere = base.boundingSphere;
    const at = (name, size) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(name, a);
      return a;
    };
    const mesh = new THREE.InstancedMesh(geo, this.mat, MAX);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); // per i proiettili (raycast sulle istanze)
    mesh.castShadow = level < 2;
    mesh.receiveShadow = true;
    mesh.count = 0;
    mesh.visible = false;
    S = { mesh, n: 0, refs: [], paint: at('iPaint', 3), tint: at('iTint', 3), lamp: at('iLamp', 4), wheel: at('iWheel', 2) };
    mesh.userData.fleet = S;
    this.group.add(mesh);
    this.sets.set(key, S);
    return S;
  }

  /** Preset grafico: cambia materiale solo se serve (la geometria resta). */
  setRich(rich) {
    if (rich === this.rich) return;
    this.rich = rich;
    this.mat.dispose();
    this.mat = fleetMaterial(rich);
    for (const S of this.sets.values()) S.mesh.material = this.mat;
  }

  /** Inizio del fotogramma: cam = camera (null = nessuna esclusione, per le viste dalle finestre), pos = punto di vista. */
  begin(cam, pos, night) {
    for (const S of this.sets.values()) { S.n = 0; S.refs.length = 0; }
    this.night = night;
    this.nBeam = 0;
    this.cull = !!cam;
    if (cam) {
      cam.updateMatrixWorld();
      _f.setFromProjectionMatrix(_m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      this.cam.copy(cam.position);
    } else this.cam.copy(pos);
  }

  /** Aggiunge un'istanza: m = matrice nel mondo, r = raggio, hero = può usare il dettaglio 0. Ritorna true se disegnata. */
  put(model, m, r, paint, lamp, wheel, tint, ref, hero = false) {
    const e = m.elements, d = Math.hypot(e[12] - this.cam.x, e[14] - this.cam.z);
    if (this.cull && d > 34 && !_f.intersectsSphere(_s.set(_v.set(e[12], e[13] + 0.8, e[14]), r))) return false;
    const S = this.set(model, hero && d < LOD_HERO ? 0 : d < LOD_FAR ? 1 : 2), i = S.n;
    if (i >= MAX) return false;
    S.n++;
    S.refs[i] = ref;
    m.toArray(S.mesh.instanceMatrix.array, i * 16);
    paint.toArray(S.paint.array, i * 3);
    if (tint) tint.toArray(S.tint.array, i * 3);
    const L = S.lamp.array, k = i * 4;
    L[k] = lamp ? lamp[0] : 0.05; L[k + 1] = lamp ? lamp[1] : 0.06; L[k + 2] = lamp ? lamp[2] : 0.25; L[k + 3] = lamp ? lamp[3] : 0.25;
    S.wheel.array[i * 2] = wheel ? wheel[0] : 0;
    S.wheel.array[i * 2 + 1] = wheel ? wheel[1] : 0;
    return true;
  }

  /** Luce dei fari sull'asfalto per un mezzo in marcia (di notte). */
  beam(x, z, heading, k = 1) {
    if (this.night < 0.25 || this.nBeam >= MAX || k <= 0) return;
    if (this.cull && !_f.intersectsSphere(_s.set(_v.set(x + Math.sin(heading) * 5, 0.2, z + Math.cos(heading) * 5), 6))) return;
    if (Math.hypot(x - this.cam.x, z - this.cam.z) > 190) return;
    _m.compose(_v.set(x, 0, z), _q.setFromEuler(_e.set(0, heading, 0)), _one);
    _m.toArray(this.beams.instanceMatrix.array, this.nBeam++ * 16);
  }

  end() {
    for (const p of this.parked) this.put(p.model, p.m, p.r, p.paint, null, null, null, p, true);
    for (const S of this.sets.values()) {
      const M = S.mesh;
      M.visible = S.n > 0;
      M.count = S.n;
      if (!S.n) continue;
      M.instanceMatrix.needsUpdate = S.paint.needsUpdate = S.tint.needsUpdate = S.lamp.needsUpdate = S.wheel.needsUpdate = true;
    }
    const b = this.beams;
    b.count = this.nBeam;
    b.visible = this.nBeam > 0;
    if (b.visible) { b.instanceMatrix.needsUpdate = true; b.material.opacity = 0.62 * Math.min(1, (this.night - 0.2) * 1.4); }
  }

  /** Solo le auto in sosta attorno a pos, senza inquadratura (foto dalle finestre del Grand Hotel). */
  still(pos) {
    this.begin(null, pos, 0);
    this.end();
  }

  /** Mesh colpibili dai proiettili; ref = ciò che è stato passato a put() per quell'istanza. */
  meshes() { return [...this.sets.values()].filter((S) => S.n > 0).map((S) => S.mesh); }
  static refOf(hit) { const S = hit.object && hit.object.userData.fleet; return S && hit.instanceId != null ? S.refs[hit.instanceId] || null : null; }

  setVisible(v) { this.group.visible = v; }

  dispose() {
    this.scene.remove(this.group);
    for (const S of this.sets.values()) { S.mesh.geometry.dispose(); S.mesh.dispose(); }
    this.sets.clear();
    this.beams.geometry.dispose();
    this.beams.material.dispose();
    this.beams.dispose();
    this.mat.dispose();
  }
}

/** Matrice di un mezzo su strada: posizione, direzione, piega (moto) nelle coordinate del veicolo. */
export function roadMatrix(out, x, y, z, heading, lean = 0) {
  return out.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(0, heading, lean)), _one);
}
