// Il bigliettino della multa sul veicolo (fines.js): un foglio rosa steso sul parabrezza sotto il tergicristallo delle auto,
// oppure appeso al manubrio di moto, scooter, quad, bici e monopattini; sulle sportive, che hanno i semimanubri dentro la
// carena, sul serbatoio con un pezzo di nastro. È lo stesso disegno che si legge nella finestra (papers.js, 'fine').
// Segue la carrozzeria: sta sulla scocca sospesa o sul manubrio che gira.
// putSlip(v, dati, lato) lo mette (lato −1 = destra del veicolo, +1 = sinistra), dropSlip(v) lo toglie; slipSpot e standSpot
// dicono dov'è e da dove ci si arriva con la mano, slipOn(v) su che cosa sta: 'glass' | 'bar' | 'tank'.
import * as THREE from 'three';
import { paperCanvas } from './papers.js';
import { PBR, pbrDetail } from './pbrtex.js';

const W = 0.1, H = 0.2; // m: il foglio
const FOLD = 0.22; // quanta parte del foglio passa davanti al manubrio
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** Striscia di carta: rows = punti dal fondo del foglio alla cima [{ c, n }], ex = verso in cui si legge, tilt = storto di poco. */
function sheet(rows, ex, canvas) {
  const pos = [], nor = [], uv = [], idx = [];
  let len = 0;
  const at = rows.map((r, i) => (i ? (len += r.c.distanceTo(rows[i - 1].c)) : 0));
  rows.forEach((r, i) => {
    for (const s of [-1, 1]) {
      const p = r.c.clone().addScaledVector(ex, s * W / 2);
      pos.push(p.x, p.y, p.z);
      nor.push(r.n.x, r.n.y, r.n.z);
      uv.push(s < 0 ? 0 : 1, at[i] / len);
    }
    if (i) { const o = i * 2; idx.push(o - 2, o - 1, o + 1, o - 2, o + 1, o); }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = pbrDetail().aniso;
  const front = new THREE.Mesh(geo, PBR.paper(0xe2e2e2, { map, rough: 0.8 })), back = new THREE.Mesh(geo, PBR.paper(0xd9bfc2, { rough: 0.86 }));
  back.material.side = THREE.BackSide;
  const g = new THREE.Group();
  for (const m of [front, back]) { m.castShadow = m === front; m.receiveShadow = true; g.add(m); }
  return g;
}

/* ---------- Auto: sul vetro, con il bordo basso sotto la spazzola ---------- */
const _ray = new THREE.Raycaster();
/** Parabrezza di una carrozzeria da file: si cerca il vetro dall'alto, dal muso verso il tetto (una volta per lato). */
function fileGlass(v, side) {
  const s = v.spec, memo = (v.fileGlass = v.fileGlass || {});
  if (memo[side]) return memo[side];
  let glass = null;
  if (v.glb) v.glb.shell.traverse((o) => { if (!glass && o.isMesh && o.material.transparent) glass = o; });
  const x = side * 0.32, hits = [];
  if (glass) {
    v.mesh.updateWorldMatrix(true, true);
    const down = V(0, -1, 0).transformDirection(v.mesh.matrixWorld);
    for (let z = s.len / 2; z > -0.6 && (!hits.length || hits[0].z - z < 0.62); z -= 0.03) {
      _ray.set(V(x, 3, z).applyMatrix4(v.mesh.matrixWorld), down);
      _ray.far = 4;
      const h = _ray.intersectObject(glass, false)[0];
      if (h) hits.push(v.mesh.worldToLocal(h.point.clone()));
    }
  }
  const a = hits[0], b = hits[hits.length - 1];
  return (memo[side] = hits.length > 5
    ? { parent: v.mesh, base: a, up: b.clone().sub(a).setX(0).normalize(), glass }
    : { parent: v.mesh, base: V(x, s.h * 0.68, s.len * 0.2), up: V(0, 0.62, -0.78).normalize(), glass: null });
}

function glassFrame(v, side) {
  const L = v.layout;
  if (!L || !v.shell) return fileGlass(v, side); // carrozzeria da file (models.js)
  const rise = L.roofY - 0.04 - L.glassBase, up = V(0, rise, -L.C.ws).normalize();
  return { parent: v.shell, base: V(side * Math.min(0.34, L.W / 2 - 0.42), L.glassBase, L.gFront), up, glass: v.shell.children.find((o) => o.isMesh && o.material && o.material.userData && o.material.userData.glass) || null };
}

function onGlass(v, canvas, side) {
  const F = glassFrame(v, side), ex = V(1, 0, 0), n = V(0, -F.up.z, F.up.y), a = side * 0.05, rows = [];
  // Un po' storto, come lo lascia chi ha fretta
  const u = F.up.clone().multiplyScalar(Math.cos(a)).addScaledVector(ex, Math.sin(a)), x = ex.clone().multiplyScalar(Math.cos(a)).addScaledVector(F.up, -Math.sin(a));
  // Altezza vera del vetro (smussi e curvature della carrozzeria)
  const skin = (p) => {
    if (!F.glass) return 0.012;
    F.glass.updateWorldMatrix(true, false);
    const o = p.clone().addScaledVector(n, 0.3).applyMatrix4(F.parent.matrixWorld), d = n.clone().transformDirection(F.parent.matrixWorld).negate();
    _ray.set(o, d);
    _ray.far = 0.6;
    const hit = _ray.intersectObject(F.glass, false)[0];
    return hit ? 0.3 - hit.distance : 0;
  };
  const N = 9, at = (t) => F.base.clone().addScaledVector(u, 0.085 + t * H), lift = [skin(at(0)), skin(at(1))];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    rows.push({ c: at(t).addScaledVector(n, lift[0] + (lift[1] - lift[0]) * t + 0.0035 + 0.011 * t ** 3), n: n.clone().addScaledVector(u, -0.16 * t * t).normalize() });
  }
  return { parent: F.parent, mesh: sheet(rows, x, canvas) };
}

/* ---------- Due ruote: a cavallo del manubrio, accanto a una manopola ---------- */
function barFrame(v, side) {
  const G = v.grips;
  if (!G || !G.L || !G.R) return null;
  const hand = side < 0 ? G.L : G.R, other = side < 0 ? G.R : G.L; // L = mano destra (−X), vedi hands.js
  const bar = (n) => { const r = (n.userData.grasp && n.userData.grasp.r) || 0.016; return { p: V(0, -0.014, -0.03 - r).applyQuaternion(n.quaternion).add(n.position), r }; };
  const A = bar(hand), B = bar(other), dir = B.p.clone().sub(A.p).normalize();
  return { parent: hand.parent, c: A.p.addScaledVector(dir, 0.115), r: A.r + 0.002, ex: dir.multiplyScalar(-Math.sign(dir.x) || -1) };
}

function onBar(v, canvas, side) {
  const F = barFrame(v, side);
  if (!F) return null;
  const rows = [], long = H * (1 - FOLD) - F.r * 1.5, short = H * FOLD - F.r * 1.5, R = F.r + 0.0012, add = (y, z, ny, nz) => rows.push({ c: F.c.clone().add(V(0, y, z)), n: V(0, ny, nz).normalize() });
  for (let i = 0; i <= 6; i++) { const t = 1 - i / 6; add(-t * long, -R - 0.02 * t * t, -0.2 * t, -1); } // davanti a chi guida
  for (let i = 1; i <= 7; i++) { const a = Math.PI * (i / 7); add(Math.sin(a) * R, -Math.cos(a) * R, Math.sin(a), -Math.cos(a)); }
  for (let i = 1; i <= 3; i++) { const t = i / 3; add(-t * short, R + 0.006 * t, 0, 1); }
  return { parent: F.parent, mesh: sheet(rows, F.ex, canvas) };
}

/* ---------- Sportive: steso sul serbatoio, davanti a chi guida ---------- */
const tankOf = (v) => (v.mesh.userData.tank && v.mesh.userData.tank.parent ? v.mesh.userData.tank : null);
export const slipOn = (v) => (!v.spec.ride ? 'glass' : tankOf(v) ? 'tank' : 'bar');

function tankFrame(v) {
  const t = tankOf(v), up = V(0, 0, -1).applyQuaternion(t.quaternion), fwd = V(0, 1, 0).applyQuaternion(t.quaternion);
  return { parent: t.parent, c: t.position.clone().addScaledVector(up, 0.17 * t.scale.z + 0.003), up, fwd };
}

function onTank(v, canvas, side) {
  const F = tankFrame(v), a = side * 0.09, c = Math.cos(a), s = Math.sin(a), x = V(-1, 0, 0), u = F.fwd.clone().multiplyScalar(c).addScaledVector(x, s), ex = x.multiplyScalar(c).addScaledVector(F.fwd, -s), rows = [];
  // Il bordo basso si solleva appena; quello alto è fermato dal nastro
  for (let i = 0; i <= 8; i++) { const t = i / 8, k = (1 - t) ** 3; rows.push({ c: F.c.clone().addScaledVector(u, (t - 0.5) * H).addScaledVector(F.up, 0.014 * k), n: F.up.clone().addScaledVector(u, 0.18 * k).normalize() }); }
  const mesh = sheet(rows, ex, canvas), tape = new THREE.Mesh(new THREE.PlaneGeometry(0.062, 0.02), PBR.paper(0xcdbb8c, { rough: 0.6 }));
  tape.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(ex, u, F.up));
  tape.position.copy(F.c).addScaledVector(u, H / 2).addScaledVector(F.up, 0.0012);
  tape.receiveShadow = true;
  mesh.add(tape);
  return { parent: F.parent, mesh };
}

/** Mette il foglio sul veicolo; data = dati di papers.js (null = foglio di un amico, senza i suoi dati). */
export function putSlip(v, data, side = -1) {
  dropSlip(v);
  const canvas = paperCanvas('fine', data), on = slipOn(v), S = (on === 'glass' ? onGlass : on === 'tank' ? onTank : onBar)(v, canvas, side);
  if (!S) return null;
  S.mesh.name = 'multa';
  S.parent.add(S.mesh);
  v.fineSheet = { mesh: S.mesh, side, on };
  return S.mesh;
}

export function dropSlip(v) {
  if (!v.fineSheet) return;
  const m = v.fineSheet.mesh;
  m.removeFromParent();
  for (const c of m.children) { c.geometry.dispose(); if (c.material.map && !c.material.map.userData.sharedAsset) c.material.map.dispose(); c.material.dispose(); }
  v.fineSheet = null;
}

/** Punto del foglio nel mondo (anche prima di metterlo). */
export function slipSpot(v, side = v.fineSheet ? v.fineSheet.side : -1, out = V()) {
  const on = slipOn(v), F = on === 'glass' ? glassFrame(v, side) : on === 'tank' ? tankFrame(v) : barFrame(v, side);
  if (!F) return out.copy(v.body.position).setY(1);
  F.parent.updateWorldMatrix(true, false);
  return (on === 'glass' ? out.copy(F.base).addScaledVector(F.up, 0.18) : out.copy(F.c)).applyMatrix4(F.parent.matrixWorld);
}

/** Dove sta in piedi chi lo mette o lo prende, e verso dove guarda. */
export function standSpot(v, side = -1) {
  const p = slipSpot(v, side), h = v.heading, b = v.body.position, w = v.spec.wid / 2 + (v.spec.ride ? 0.36 : 0.34);
  // Accanto alla fiancata, all'altezza del foglio
  const f = (p.x - b.x) * Math.sin(h) + (p.z - b.z) * Math.cos(h) + (v.spec.ride ? 0 : 0.12);
  const x = b.x + Math.sin(h) * f + Math.cos(h) * side * w, z = b.z + Math.cos(h) * f - Math.sin(h) * side * w;
  return { x, z, face: Math.atan2(p.x - x, p.z - z) };
}
