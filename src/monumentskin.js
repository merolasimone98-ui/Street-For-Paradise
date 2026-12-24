// Pelle PBR dei monumenti cittadini: landmarks.js costruisce le masse con colori piatti, qui ogni colore diventa un
// materiale vero (conci di pietra, mattoni, tegole, lastre di metallo, vetro scuro) con rilievo, ruvidezza e trama in metri.
// Le texture sono condivise per colore; con il preset Basso restano solo le mappe di colore (pbrDetail).
import * as THREE from 'three';
import { PBR } from './pbrtex.js';
import { BM } from './bigmat.js';
import { floodlit } from './floodlight.js';

const hsl = { h: 0, s: 0, l: 0 };
const T = new THREE.Color();

/** Pietre chiare senza sovraesposizione: marmo e intonaco veri riflettono il 50-65% della luce, mai il 90% dei colori piatti. */
export function stoneTone(c) {
  const v = Math.max((c >> 16) & 255, (c >> 8) & 255, c & 255) / 255;
  if (v <= 0.6) return c;
  const k = (0.6 + (v - 0.6) * 0.58) / v;
  return T.setRGB((((c >> 16) & 255) / 255) * k, (((c >> 8) & 255) / 255) * k, ((c & 255) / 255) * k, THREE.LinearSRGBColorSpace).getHex(THREE.LinearSRGBColorSpace);
}

/** Materiale adatto a un colore piatto: vetri, metalli, lastre dei tetti, tegole, mattoni, marmo o pietra. */
function skinOf(m) {
  if (m.map || m.transparent || m.vertexColors || !m.isMeshStandardMaterial) return null;
  const c = m.color.getHex(), rough = m.roughness, metal = m.metalness;
  m.color.getHSL(hsl, THREE.SRGBColorSpace);
  if (m.emissiveIntensity > 0 && m.emissive.getHex() !== 0) return new THREE.MeshPhysicalMaterial({ color: c, emissive: m.emissive.clone(), emissiveIntensity: m.emissiveIntensity, roughness: Math.min(rough, 0.16), metalness: metal, clearcoat: metal > 0.5 ? 0 : 0.8, clearcoatRoughness: 0.08 });
  if (metal >= 0.6) return PBR.metal(c, { rough, rep: 0.5 });
  if (hsl.l < 0.24 && hsl.s < 0.35 && !(metal >= 0.2 && rough >= 0.5)) return new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.14, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05 }); // finestre scure
  if (metal >= 0.2) return BM.alu(c, { size: 3.2, nx: 4, ny: 2, rough: Math.max(0.5, rough), metal: Math.min(metal, 0.4), env: 0.65, key: 'tetto' }); // rame, zinco, piombo e ardesia in lastre
  const warm = hsl.h < 0.075 || hsl.h > 0.96;
  if (warm && hsl.s > 0.24 && hsl.l < 0.56) {
    return m.flatShading || hsl.l > 0.46
      ? BM.ashlar(c, { size: 2.4, nx: 8, ny: 8, rough: 0.82, key: 'tegole' })
      : BM.ashlar(c, { size: 1.5, nx: 5, ny: 16, rough: 0.9, key: 'mattoni' });
  }
  const cold = hsl.h > 0.5 && hsl.h < 0.9;
  if ((warm || (cold && hsl.l > 0.5)) && hsl.s > 0.28) return BM.plaster(stoneTone(c), { rough: 0.9, key: 'intof' }); // facciate dipinte
  if (cold && hsl.s > 0.18) return BM.alu(c, { size: 3.2, nx: 4, ny: 2, rough: 0.55, metal: 0.25, env: 0.65, key: 'tetto' }); // tetti blu
  if (hsl.h > 0.2 && hsl.h < 0.5 && hsl.s > 0.25) return BM.plaster(stoneTone(c), { rough: 0.94, key: 'verde' });
  if (rough < 0.62 && hsl.l > 0.72) return BM.marble(stoneTone(c), 0x8f877c, { size: 3.2, n: 2, rough: 0.3, key: 'marmof', strength: 0.55 });
  return BM.ashlar(stoneTone(c), { size: 4, nx: 3, ny: 7, rough: Math.max(0.76, rough), key: 'conci' });
}

const VA = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], VN = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], E1 = new THREE.Vector3(), E2 = new THREE.Vector3(), FN = new THREE.Vector3(), AV = new THREE.Vector3();
/**
 * UV in metri, triangolo per triangolo: sulle facce piane i corsi seguono la faccia (anche inclinata o ruotata), sulle parti
 * curve (torri, tamburi, cupole) l'angolo diventa arco, così i conci girano attorno al muro senza strisce né salti.
 */
export function stoneUv(geo) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i += 3) {
    for (let k = 0; k < 3; k++) { VA[k].fromBufferAttribute(p, i + k); VN[k].fromBufferAttribute(n, i + k); }
    FN.crossVectors(E1.subVectors(VA[1], VA[0]), E2.subVectors(VA[2], VA[0]));
    if (FN.lengthSq() < 1e-12) FN.copy(VN[0]); else FN.normalize();
    AV.copy(VN[0]).add(VN[1]).add(VN[2]).normalize();
    if (FN.dot(AV) < 0) FN.negate();
    const flat = VN.every((v) => v.dot(FN) > 0.9994), up = Math.abs(flat ? FN.y : AV.y);
    if (up > 0.86) { for (let k = 0; k < 3; k++) { uv[(i + k) * 2] = VA[k].x; uv[(i + k) * 2 + 1] = VA[k].z; } continue; }
    if (flat) {
      const l = Math.hypot(FN.x, FN.z), tx = FN.z / l, tz = -FN.x / l;
      for (let k = 0; k < 3; k++) { uv[(i + k) * 2] = VA[k].x * tx + VA[k].z * tz; uv[(i + k) * 2 + 1] = VA[k].y / l; }
      continue;
    }
    // Curva: raggio stimato dal lato che gira, corretto lungo il raggio per coni e cupole
    const a = VN.map((v) => (Math.hypot(v.x, v.z) > 1e-4 ? Math.atan2(v.x, v.z) : null)), base = a.find((v) => v !== null) ?? 0;
    for (let k = 0; k < 3; k++) { if (a[k] === null) a[k] = base; while (a[k] - base > Math.PI) a[k] -= Math.PI * 2; while (a[k] - base < -Math.PI) a[k] += Math.PI * 2; }
    let bi = 0, bj = 1, best = -1;
    for (const [q, r] of [[0, 1], [1, 2], [2, 0]]) { const d = Math.abs(a[q] - a[r]); if (d > best) { best = d; bi = q; bj = r; } }
    const o = 3 - bi - bj, chord = Math.hypot(VA[bi].x - VA[bj].x, VA[bi].z - VA[bj].z), sl = Math.max(0.35, Math.hypot(AV.x, AV.z));
    if (best < 1e-3) { const ax = Math.abs(AV.x) > Math.abs(AV.z); for (let k = 0; k < 3; k++) { uv[(i + k) * 2] = ax ? VA[k].z : VA[k].x; uv[(i + k) * 2 + 1] = VA[k].y / sl; } continue; }
    const R = [0, 0, 0]; R[bi] = R[bj] = chord / best;
    const near = Math.abs(a[o] - a[bi]) < Math.abs(a[o] - a[bj]) ? bi : bj; R[o] = Math.max(0, R[bi] + (VA[o].x - VA[near].x) * Math.sin(a[near]) + (VA[o].z - VA[near].z) * Math.cos(a[near]));
    for (let k = 0; k < 3; k++) { uv[(i + k) * 2] = a[k] * R[k]; uv[(i + k) * 2 + 1] = VA[k].y / sl; }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/** Veste il monumento (non lo scenario): un materiale nuovo per ogni colore, UV proiettate in metri. */
export function skinMonument(root) {
  const seen = new Map();
  root.traverse((o) => {
    if (!o.isMesh || o.userData.ghost || !o.visible || Array.isArray(o.material)) return;
    if (!seen.has(o.material)) {
      const s = skinOf(o.material);
      if (s) { s.flatShading = !!o.material.flatShading; s.side = o.material.side; floodlit(s); }
      seen.set(o.material, s);
    }
    const s = seen.get(o.material);
    if (!s) return;
    o.material = s;
    if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
    // Le parti scalate (anelli, cupole schiacciate) si ricostruiscono a grandezza vera: i conci restano della misura giusta
    if (!o.children.length && (o.scale.x !== 1 || o.scale.y !== 1 || o.scale.z !== 1)) { o.geometry = o.geometry.clone().scale(o.scale.x, o.scale.y, o.scale.z); o.scale.set(1, 1, 1); o.updateMatrix(); }
    if (o.geometry.index) o.geometry = o.geometry.toNonIndexed();
    stoneUv(o.geometry);
  });
  for (const [old, s] of seen) if (s) old.dispose();
  return root;
}
