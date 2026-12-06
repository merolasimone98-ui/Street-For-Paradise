// Scene 3D dello sport: interni del Centro Polisportivo e dello Stadio, gara di nuoto (10 corsie), gara di tiro a
// canestro, ingresso in campo in stile TV e premiazione sul podio con medaglie. Ogni scena ha play() → Promise,
// update(dt), abort() e dispose(); la camera è guidata tramite game.cameraOverride.
import * as THREE from 'three';
import { makePerson, HumanAnimator, randomLook } from './characters.js';
import { lookFromOutfit } from './player.js';
import { audio } from './audio.js';
import { tr } from './i18n.js';
import { disposeObject3D } from './ui.js';

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0, ...o });
const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;
const rand = (a, b) => a + Math.random() * (b - a);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hexStr = (c) => `#${(c >>> 0).toString(16).padStart(6, '0')}`;

function canvasTexture(w, h, draw, rx = 1, ry = 1, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 8;
  return t;
}

/** Porta d'uscita sul lato +Z (stessa resa di Interior.room) per gli interni senza stanza chiusa. */
function exitDoor(I, d, wallMat) {
  const W = 1.8, H = 2.6;
  I.box(W - 0.1, H - 0.05, 0.08, std(0x4a3324, { roughness: 0.55 }), 0, H / 2, d / 2 + 0.02, { solid: true });
  const frame = std(0x2b2e33, { roughness: 0.5 });
  I.box(0.1, H, 0.12, frame, -W / 2, H / 2, d / 2 - 0.02);
  I.box(0.1, H, 0.12, frame, W / 2, H / 2, d / 2 - 0.02);
  I.box(W + 0.1, 0.1, 0.12, frame, 0, H, d / 2 - 0.02);
  I.box(12, 6, 0.3, wallMat, 0, 3, d / 2 + 0.17, { wall: true });
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xf0b43c, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending });
  const ring = I.mesh(new THREE.RingGeometry(0.45, 0.6, 40), ringMat, 0, 0.03, d / 2 - 0.9);
  ring.rotation.x = -Math.PI / 2;
  I.animators.push((t) => { ringMat.opacity = 0.35 + Math.sin(t * 3) * 0.2; });
  I.sign('USCITA', '#7dff9a', 0.9, 0.25, 0, H + 0.3, d / 2 - 0.01, Math.PI);
}

/** Podio a 3 gradini (1° al centro, 2° a +X, 3° a −X visti dal pubblico che guarda verso −Z). */
function buildPodium(I, x, z) {
  const mats = { 1: std(0xf2f2ee, { roughness: 0.4 }), 2: std(0xe4e6ea, { roughness: 0.4 }), 3: std(0xe4e6ea, { roughness: 0.4 }) };
  const steps = [{ n: 1, dx: 0, h: 0.9 }, { n: 2, dx: 1.3, h: 0.6 }, { n: 3, dx: -1.3, h: 0.4 }];
  for (const s of steps) {
    I.box(1.3, s.h, 1.2, mats[s.n], x + s.dx, s.h / 2, z, { solid: true });
    const col = s.n === 1 ? 'rgba(212,165,42,0.98)' : s.n === 2 ? 'rgba(150,160,172,0.98)' : 'rgba(176,115,58,0.98)';
    I.sign(String(s.n), '#ffffff', 0.42, 0.42, x + s.dx, s.h * 0.55, z + 0.61, 0, col);
  }
  I.box(4.6, 0.04, 2.4, std(0xb3122a, { roughness: 0.9 }), x, 0.02, z + 0.3);
  I.sign('PREMIAZIONI', '#ffd24a', 3.2, 0.55, x, 3.1, z - 0.9, 0, 'rgba(16,22,40,0.95)');
  I.podium = {
    x, z,
    steps: steps.map((s) => ({ n: s.n, x: x + s.dx, y: s.h, z })),
  };
}

/** Pubblico in piedi o seduto: istanze semplici (busto + testa) con colori di squadra; un solo draw call. */
function crowd(I, spots, colors, scale = 1) {
  const n = spots.length;
  if (!n) return null;
  const body = new THREE.CylinderGeometry(0.2 * scale, 0.24 * scale, 0.62 * scale, 6);
  body.translate(0, 0.31 * scale, 0);
  const head = new THREE.SphereGeometry(0.13 * scale, 8, 6);
  head.translate(0, 0.78 * scale, 0);
  const merged = mergeTwo(body, head);
  const mesh = new THREE.InstancedMesh(merged, std(0xffffff, { roughness: 0.85 }), n);
  const m = new THREE.Matrix4();
  const col = new THREE.Color();
  const base = [];
  spots.forEach((s, i) => {
    m.makeRotationY(s.ry || 0);
    m.setPosition(s.x, s.y, s.z);
    mesh.setMatrixAt(i, m);
    col.setHex(colors[Math.floor(Math.random() * colors.length)]);
    col.multiplyScalar(0.75 + Math.random() * 0.35);
    mesh.setColorAt(i, col);
    base.push({ ...s, ph: Math.random() * 6.28 });
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  I.group.add(mesh);
  const q = { mesh, base, excite: 0 };
  let frame = 0;
  I.animators.push((t) => {
    if (++frame % 2) return; // metà dei fotogrammi: basta per il saltellio del pubblico
    const amp = 0.03 + q.excite * 0.22;
    for (let i = 0; i < base.length; i++) {
      const s = base[i];
      m.makeRotationY(s.ry || 0);
      m.setPosition(s.x, s.y + Math.max(0, Math.sin(t * (4 + q.excite * 4) + s.ph)) * amp, s.z);
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
    q.excite = Math.max(0, q.excite - 0.004);
  });
  return q;
}

function mergeTwo(a, b) {
  const pos = [], nor = [], idx = [];
  let off = 0;
  for (const g of [a, b]) {
    const gi = g.index ? g : g.toNonIndexed();
    const p = gi.attributes.position.array, n = gi.attributes.normal.array;
    for (let i = 0; i < p.length; i++) { pos.push(p[i]); nor.push(n[i]); }
    if (gi.index) for (const k of gi.index.array) idx.push(k + off);
    else for (let k = 0; k < p.length / 3; k++) idx.push(k + off);
    off += p.length / 3;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setIndex(idx);
  return out;
}

/* =====================================================================
   INTERNO: Centro Polisportivo
   ===================================================================== */
export function buildSportsHall(I, ctx) {
  const w = 66, d = 52, h = 12;
  const rng = I.rng;
  const floorTex = canvasTexture(256, 256, (g, s) => {
    g.fillStyle = '#c9ccd0'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 1200; i++) { g.fillStyle = `rgba(0,0,0,${rng() * 0.05})`; g.fillRect(rng() * s, rng() * s, 2, 2); }
    g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = 2;
    for (let x = 0; x <= s; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, s); g.stroke(); g.beginPath(); g.moveTo(0, x); g.lineTo(s, x); g.stroke(); }
  }, w / 4, d / 4);
  const wallMat = std(0xe6e9ee, { roughness: 0.9 });
  I.room({ w, d, h, floorMat: std(0xffffff, { map: floorTex, roughness: 0.55 }), wallMat, ceilMat: std(0xd8dce2, { roughness: 1 }), trim: 0x2b3a55 });
  I.ambient(0xf4f8ff, 0x7d8a99, 0.9);
  for (const x of [-22, 0, 22]) for (const z of [-14, 8]) I.light(x, h - 0.4, z, 0xf6f9ff, 60, { fixture: 'panel', distance: 40, shadow: x === 0 && z === -14 });
  // Travi del tetto
  for (let x = -w / 2 + 6; x < w / 2; x += 11) I.box(0.4, 0.8, d, std(0x9aa3ad, { metalness: 0.6, roughness: 0.4 }), x, h - 0.5, 0);
  I.sign('CENTRO POLISPORTIVO', '#ffd24a', 9, 1.2, 0, h - 2.4, -d / 2 + 0.05, 0, 'rgba(16,22,40,0.95)');
  // Striscione con i pittogrammi degli sport
  const banner = canvasTexture(1024, 160, (g, W, H) => {
    g.fillStyle = '#123a6b'; g.fillRect(0, 0, W, H);
    const items = [['🏊', 'NUOTO'], ['🎾', 'TENNIS'], ['⚽', 'CALCETTO'], ['🏀', 'BASKET'], ['🏐', 'PALLAVOLO'], ['🤺', 'SCHERMA']];
    items.forEach(([ic, n], i) => {
      const x = (i + 0.5) * (W / items.length);
      g.font = '64px serif'; g.textAlign = 'center'; g.fillText(ic, x, 78);
      g.fillStyle = '#ffd24a'; g.font = '700 26px Oswald, Inter, sans-serif'; g.fillText(tr(n), x, 134); g.fillStyle = '#fff';
    });
  });
  I.mesh(new THREE.PlaneGeometry(16, 2.5), new THREE.MeshBasicMaterial({ map: banner, toneMapped: false }), w / 2 - 0.05, 6.8, -4, -Math.PI / 2);

  /* ---------- Piscina olimpionica: 10 corsie da 2,5 m, vasca da 25 m (partenza verso +Z) ---------- */
  const P = { x0: -31, lanes: 10, laneW: 2.5, z0: 6, z1: -19 };
  const poolW = P.lanes * P.laneW, poolL = P.z0 - P.z1;
  const pcx = P.x0 + poolW / 2, pcz = (P.z0 + P.z1) / 2;
  const waterTex = canvasTexture(256, 256, (g, s) => {
    g.fillStyle = '#2aa7d6'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 60; i++) {
      g.strokeStyle = `rgba(255,255,255,${0.05 + rng() * 0.12})`; g.lineWidth = 2 + rng() * 3;
      g.beginPath();
      const x = rng() * s, y = rng() * s;
      g.ellipse(x, y, 10 + rng() * 26, 6 + rng() * 12, rng() * 3, 0, Math.PI * 2);
      g.stroke();
    }
  }, poolW / 5, poolL / 5);
  const water = I.mesh(new THREE.PlaneGeometry(poolW, poolL), new THREE.MeshStandardMaterial({ color: 0x9fdcf2, map: waterTex, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.93 }), pcx, 0.035, pcz);
  water.rotation.x = -Math.PI / 2;
  I.animators.push((t) => { waterTex.offset.set(Math.sin(t * 0.3) * 0.05, t * 0.02); });
  // Bordo vasca e linee di fondo
  const edge = std(0xf4f4f0, { roughness: 0.5 });
  I.box(poolW + 1.2, 0.12, 0.6, edge, pcx, 0.06, P.z0 + 0.3);
  I.box(poolW + 1.2, 0.12, 0.6, edge, pcx, 0.06, P.z1 - 0.3);
  I.box(0.6, 0.12, poolL, edge, P.x0 - 0.3, 0.06, pcz);
  I.box(0.6, 0.12, poolL, edge, P.x0 + poolW + 0.3, 0.06, pcz);
  // La vasca non si attraversa a piedi
  I.addBody(poolW, 1.2, poolL, pcx, 0.6, pcz);
  const ropeCols = [0xd8202a, 0x2b62c4, 0xf0c020, 0x2b62c4];
  for (let i = 1; i < P.lanes; i++) {
    const x = P.x0 + i * P.laneW;
    const ropeTex = canvasTexture(64, 16, (g, W, H) => { for (let k = 0; k < 4; k++) { g.fillStyle = hexStr(ropeCols[k]); g.fillRect((k * W) / 4, 0, W / 4, H); } }, poolL / 1.2, 1);
    const rope = I.mesh(new THREE.CylinderGeometry(0.06, 0.06, poolL, 8), new THREE.MeshStandardMaterial({ map: ropeTex, roughness: 0.4 }), x, 0.06, pcz);
    rope.rotation.x = Math.PI / 2;
    ropeTex.rotation = Math.PI / 2;
  }
  // Blocchi di partenza numerati
  const blockMat = std(0xe8eaee, { roughness: 0.4 }), blockTop = std(0x2b62c4, { roughness: 0.6 });
  for (let i = 0; i < P.lanes; i++) {
    const x = P.x0 + (i + 0.5) * P.laneW;
    I.box(0.55, 0.5, 0.55, blockMat, x, 0.25, P.z0 + 0.45, { solid: true });
    I.box(0.6, 0.06, 0.62, blockTop, x, 0.53, P.z0 + 0.45);
    I.sign(String(i + 1), '#ffffff', 0.32, 0.32, x, 0.3, P.z0 + 0.74, 0, 'rgba(20,40,90,0.95)');
  }
  // Bandierine del dorso e tabellone
  for (const z of [P.z0 - 5, P.z1 + 5]) {
    const flags = canvasTexture(256, 32, (g, W, H) => { for (let k = 0; k < 16; k++) { g.fillStyle = ['#d8202a', '#ffffff', '#2b62c4'][k % 3]; g.beginPath(); g.moveTo(k * 16, 0); g.lineTo(k * 16 + 16, 0); g.lineTo(k * 16 + 8, H); g.fill(); } }, 4, 1);
    I.mesh(new THREE.PlaneGeometry(poolW + 1, 0.4), new THREE.MeshBasicMaterial({ map: flags, transparent: true, side: THREE.DoubleSide }), pcx, 1.9, z);
  }
  I.sign('PISCINA OLIMPIONICA · 10 CORSIE', '#7fd0ff', 7, 0.9, pcx, 5, -d / 2 + 0.06, 0, 'rgba(8,24,40,0.95)');
  I.pool = { ...P, lanesX: Array.from({ length: P.lanes }, (_, i) => P.x0 + (i + 0.5) * P.laneW), judge: { x: P.x0 + poolW + 1.4, z: P.z0 + 1.6 } };
  I.interact(P.x0 + poolW + 1.2, P.z0 + 2.4, 'torneo di nuoto (piscina)', 'sport', { sports: ['nuoto'] }, 2);

  /* ---------- Campo polivalente (basket + calcetto) in parquet ---------- */
  const C = { cx: 14, cz: -5, w: 15, l: 28 };
  const wood = canvasTexture(512, 512, (g, s) => {
    for (let y = 0; y < s; y += 16) {
      const k = 0.85 + rng() * 0.2;
      g.fillStyle = `rgb(${Math.round(206 * k)},${Math.round(150 * k)},${Math.round(92 * k)})`;
      g.fillRect(0, y, s, 15);
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect((y * 37) % s, y, 2, 15);
    }
  }, 4, 7);
  const court = I.mesh(new THREE.PlaneGeometry(C.w + 3, C.l + 3), new THREE.MeshStandardMaterial({ map: wood, roughness: 0.35 }), C.cx, 0.02, C.cz);
  court.rotation.x = -Math.PI / 2;
  const lines = canvasTexture(512, 1024, (g, W, H) => {
    const sx = W / (C.w + 3), sz = H / (C.l + 3);
    g.clearRect(0, 0, W, H);
    g.strokeStyle = '#ffffff'; g.lineWidth = 5;
    g.strokeRect(1.5 * sx, 1.5 * sz, C.w * sx, C.l * sz);
    g.beginPath(); g.moveTo(1.5 * sx, H / 2); g.lineTo(W - 1.5 * sx, H / 2); g.stroke();
    g.beginPath(); g.arc(W / 2, H / 2, 1.8 * sx, 0, Math.PI * 2); g.stroke();
    for (const side of [-1, 1]) {
      const by = side < 0 ? 1.5 * sz : H - 1.5 * sz;
      g.strokeStyle = '#ffffff';
      g.beginPath(); g.arc(W / 2, by + side * -1.575 * sz, 6.75 * sx, side < 0 ? 0.12 : Math.PI + 0.12, side < 0 ? Math.PI - 0.12 : 2 * Math.PI - 0.12); g.stroke();
      g.fillStyle = 'rgba(180,40,40,0.55)';
      g.fillRect(W / 2 - 2.45 * sx, side < 0 ? by : by - 5.8 * sz, 4.9 * sx, 5.8 * sz);
      g.strokeStyle = '#f0c020';
      g.beginPath(); g.arc(W / 2, by, 6 * sx, side < 0 ? 0 : Math.PI, side < 0 ? Math.PI : 2 * Math.PI); g.stroke();
    }
  }, 1, 1);
  const linesMesh = I.mesh(new THREE.PlaneGeometry(C.w + 3, C.l + 3), new THREE.MeshStandardMaterial({ map: lines, transparent: true, roughness: 0.35 }), C.cx, 0.025, C.cz);
  linesMesh.rotation.x = -Math.PI / 2;
  // Canestri alle due estremità (+ porte da calcetto sotto)
  const hoops = [];
  for (const side of [-1, 1]) {
    const hz = C.cz + side * (C.l / 2 - 1.2);
    const rot = side < 0 ? 0 : Math.PI;
    I.box(0.18, 3.6, 0.18, std(0x2b2e33, { metalness: 0.7, roughness: 0.3 }), C.cx, 1.8, hz + side * 1.0, { solid: true });
    I.box(0.12, 0.12, 1.0, std(0x2b2e33, { metalness: 0.7 }), C.cx, 3.5, hz + side * 0.55);
    const board = I.box(1.8, 1.05, 0.05, new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transmission: 0.6, transparent: true, opacity: 0.55 }), C.cx, 3.45, hz + side * 0.05);
    board.rotation.y = rot;
    I.box(0.59, 0.45, 0.06, std(0xffffff), C.cx, 3.3, hz + side * 0.03).material.transparent = false;
    const rim = I.mesh(new THREE.TorusGeometry(0.23, 0.02, 8, 24), std(0xff6a1a, { metalness: 0.4, roughness: 0.4 }), C.cx, 3.05, hz - side * 0.25);
    rim.rotation.x = Math.PI / 2;
    const net = I.mesh(new THREE.CylinderGeometry(0.23, 0.15, 0.42, 12, 3, true), new THREE.MeshStandardMaterial({ color: 0xffffff, wireframe: true }), C.cx, 2.83, hz - side * 0.25);
    hoops.push({ side, x: C.cx, y: 3.05, z: hz - side * 0.25, net });
    // Porta da calcetto
    const gz = C.cz + side * (C.l / 2 + 0.4);
    const post = std(0xf4f4f4, { roughness: 0.4 });
    I.box(0.1, 2, 0.1, post, C.cx - 1.5, 1, gz);
    I.box(0.1, 2, 0.1, post, C.cx + 1.5, 1, gz);
    I.box(3.1, 0.1, 0.1, post, C.cx, 2, gz);
    void rot;
  }
  I.court = { cx: C.cx, cz: C.cz, hoop: hoops[0], hoops };
  I.interact(C.cx - C.w / 2 - 1.2, C.cz, 'tornei di basket e calcetto (campo)', 'sport', { sports: ['basket', 'calcetto'] }, 2);
  // Tribuna con spettatori lungo la parete est
  const bleachMat = std(0x3d5a8a, { roughness: 0.7 });
  // Gradoni: il più alto contro la parete
  const rowX = (r) => w / 2 - 1.2 - (3 - r) * 2;
  for (let r = 0; r < 4; r++) I.box(2, 0.45 * (r + 1), C.l, bleachMat, rowX(r), 0.225 * (r + 1), C.cz, { solid: true });
  const spect = [];
  for (let r = 0; r < 4; r++) for (let k = 0; k < 18; k++) {
    if (rng() < 0.4) continue;
    spect.push({ x: rowX(r), y: 0.45 * (r + 1), z: C.cz - C.l / 2 + 1 + k * 1.5, ry: -Math.PI / 2 });
  }
  I.hallCrowd = crowd(I, spect, [0x2b62c4, 0xd8202a, 0xf0c020, 0xffffff, 0x2a2a2e, 0x3fa34d]);
  // Altri sport: rete da pallavolo, pedane da scherma e campo da tennis (sullo sfondo)
  const netPostMat = std(0x9aa3ad, { metalness: 0.7, roughness: 0.3 });
  I.box(0.1, 2.5, 0.1, netPostMat, -1, 1.25, -21, { solid: true });
  I.box(0.1, 2.5, 0.1, netPostMat, -1, 1.25, -12, { solid: true });
  const vnet = I.mesh(new THREE.PlaneGeometry(9, 1), new THREE.MeshStandardMaterial({ color: 0x1d1d22, wireframe: true }), -1, 1.95, -16.5, Math.PI / 2);
  void vnet;
  I.sign('PALLAVOLO', '#ffffff', 2.4, 0.4, -1, 3.0, -16.5, Math.PI / 2, 'rgba(180,40,40,0.95)');
  for (let k = 0; k < 2; k++) {
    I.box(14, 0.05, 1.6, std(0x8d939c, { metalness: 0.6, roughness: 0.35 }), -8, 0.03, -23 + k * 2.4);
  }
  I.sign('SCHERMA', '#ffffff', 2.2, 0.4, -8, 2.6, -d / 2 + 0.06, 0, 'rgba(40,40,46,0.95)');
  I.interact(-8, -20.5, 'tornei di scherma, tennis e pallavolo', 'sport', { sports: ['scherma', 'tennis', 'pallavolo'] }, 2.2);
  I.sign('TENNIS · PALLAVOLO · SCHERMA →', '#ffd24a', 4.4, 0.45, -1, 2.6, -10.2, 0, 'rgba(16,22,40,0.95)');

  /* ---------- Segreteria e podio vicino all'ingresso ---------- */
  const deskX = -6, deskZ = d / 2 - 6;
  I.box(4, 1.1, 0.8, std(0x1d3557, { roughness: 0.5 }), deskX, 0.55, deskZ, { solid: true });
  I.box(4.2, 0.06, 1.0, std(0xf2f2ee, { roughness: 0.3 }), deskX, 1.13, deskZ);
  I.sign('SEGRETERIA TORNEI', '#ffd24a', 3, 0.45, deskX, 2.4, deskZ - 0.6, 0, 'rgba(16,22,40,0.95)');
  I.npc({ shirt: 0x1d3557, sex: rng() < 0.5 ? 'f' : 'm' }, deskX, deskZ - 1.1, 0);
  I.interact(deskX, deskZ + 1.0, 'segreteria tornei (iscrizioni e allenamenti)', 'sportsdesk', {}, 1.8);
  I.calendar(deskX - 2.6, 1.7, deskZ - 0.36);
  buildPodium(I, 6, d / 2 - 9);
  I.sportsReturn = { ...I.toWorld(deskX, 0, deskZ + 2.2), facing: Math.PI };
  // Piante e panchine
  for (const x of [-w / 2 + 1.2, w / 2 - 1.2]) I.plant(x, d / 2 - 1.2, 1.2);
  I.tvSet = { from: { x: C.cx, z: C.cz + C.l / 2 + 1 }, line: { x: C.cx, z: C.cz + 3 }, axis: 'x', spacing: 1.0, cam: { x: C.cx, z: C.cz + 12 } };
  return { w, d, h };
}

/* =====================================================================
   INTERNO: Stadio da calcio (all'aperto, tribune, pubblico, riflettori)
   ===================================================================== */
export function buildStadium(I, ctx) {
  const w = 170, d = 124, h = 40;
  const st = ctx.stadium || { name: 'Stadio', teams: [{ c1: 0x2b62c4, c2: 0xffffff }, { c1: 0xd8202a, c2: 0xffffff }] };
  const rng = I.rng;
  // Cielo (sfera con gradiente serale) e luci
  const skyTex = canvasTexture(16, 256, (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#0b1830'); gr.addColorStop(0.45, '#27466e'); gr.addColorStop(0.62, '#f2a35e'); gr.addColorStop(1, '#3a2a28');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(260, 24, 16), new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, depthWrite: false, fog: false }));
  sky.position.y = -40;
  I.group.add(sky);
  I.ambient(0xdfe8ff, 0x3a4a2a, 1.0);
  const sun = new THREE.DirectionalLight(0xfff2dd, 2.2);
  sun.position.set(40, 80, 30);
  I.group.add(sun);
  // Prato con strisce e linee
  const grass = canvasTexture(1024, 680, (g, W, H) => {
    for (let i = 0; i < 20; i++) { g.fillStyle = i % 2 ? '#3f8f40' : '#367f37'; g.fillRect((i * W) / 20, 0, W / 20 + 1, H); }
    for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(0,0,0,${rng() * 0.05})`; g.fillRect(rng() * W, rng() * H, 2, 2); }
    const sx = W / 112, sz = H / 76;
    const X = (x) => (x + 56) * sx, Z = (z) => (z + 38) * sz;
    g.strokeStyle = '#ffffff'; g.lineWidth = 3;
    g.strokeRect(X(-50), Z(-32), 100 * sx, 64 * sz);
    g.beginPath(); g.moveTo(X(0), Z(-32)); g.lineTo(X(0), Z(32)); g.stroke();
    g.beginPath(); g.arc(X(0), Z(0), 9.15 * sx, 0, Math.PI * 2); g.stroke();
    for (const s of [-1, 1]) {
      g.strokeRect(s < 0 ? X(-50) : X(50 - 16.5), Z(-20.15), 16.5 * sx, 40.3 * sz);
      g.strokeRect(s < 0 ? X(-50) : X(50 - 5.5), Z(-9.15), 5.5 * sx, 18.3 * sz);
      g.beginPath(); g.arc(X(s * 39), Z(0), 9.15 * sx, s < 0 ? -0.93 : Math.PI - 0.93, s < 0 ? 0.93 : Math.PI + 0.93); g.stroke();
    }
  });
  const pitch = I.mesh(new THREE.PlaneGeometry(112, 76), new THREE.MeshStandardMaterial({ map: grass, roughness: 0.95 }), 0, 0.01, -6);
  pitch.rotation.x = -Math.PI / 2;
  const apron = I.mesh(new THREE.PlaneGeometry(w, d), std(0x2d6b33, { roughness: 1 }), 0, 0.0, 0);
  apron.rotation.x = -Math.PI / 2;
  // Porte
  const postMat = std(0xffffff, { roughness: 0.35 });
  for (const s of [-1, 1]) {
    const gx = s * 50;
    I.box(0.12, 2.44, 0.12, postMat, gx, 1.22, -6 - 3.66, { solid: true });
    I.box(0.12, 2.44, 0.12, postMat, gx, 1.22, -6 + 3.66, { solid: true });
    I.box(0.12, 0.12, 7.44, postMat, gx, 2.44, -6);
    const net = I.mesh(new THREE.BoxGeometry(2, 2.4, 7.3), new THREE.MeshStandardMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.6 }), gx + s * 1, 1.2, -6);
    void net;
  }
  // Tribune a gradoni sui 4 lati (con collider del muretto) e tunnel degli spogliatoi a sud
  const concrete = std(0x8d9096, { roughness: 0.9 });
  const seatCols = [0x2b62c4, 0xd8d8d8];
  const rows = 12, step = 2.2, rise = 1.25;
  const edgeX = 60, edgeZN = -46, edgeZS = 36; // bordo interno delle tribune
  const spots = [];
  const sideRow = (r, axis, sign) => {
    const y = (r + 1) * rise;
    const seat = std(seatCols[r % 2] === 0x2b62c4 ? st.teams[0].c1 : 0xd8d8d8, { roughness: 0.6 });
    if (axis === 'x') {
      const x = sign * (edgeX + r * step + step / 2);
      I.box(step, y, edgeZS - edgeZN + 2 * (r + 1) * step, concrete, x, y / 2, (edgeZN + edgeZS) / 2);
      I.box(step * 0.9, 0.12, edgeZS - edgeZN + 2 * r * step, seat, x, y + 0.06, (edgeZN + edgeZS) / 2);
      for (let z = edgeZN + 2; z < edgeZS - 2; z += 1.0) if (rng() < 0.86) spots.push({ x, y: y + 0.1, z: z + rng() * 0.3, ry: sign > 0 ? -Math.PI / 2 : Math.PI / 2 });
    } else {
      const z = sign < 0 ? edgeZN - r * step - step / 2 : edgeZS + r * step + step / 2;
      const len = 2 * (edgeX + r * step);
      if (sign > 0) {
        // Tunnel al centro della tribuna sud (x ∈ [-4, 4])
        const half = (len / 2 - 4) / 2;
        for (const sx of [-1, 1]) {
          I.box(len / 2 - 4, y, step, concrete, sx * (4 + half), y / 2, z);
          I.box(len / 2 - 4, 0.12, step * 0.9, seat, sx * (4 + half), y + 0.06, z);
        }
      } else {
        I.box(len, y, step, concrete, 0, y / 2, z);
        I.box(len, 0.12, step * 0.9, seat, 0, y + 0.06, z);
      }
      for (let x = -len / 2 + 2; x < len / 2 - 2; x += 1.0) {
        if (sign > 0 && Math.abs(x) < 5) continue;
        if (rng() < 0.86) spots.push({ x: x + rng() * 0.3, y: y + 0.1, z, ry: sign < 0 ? 0 : Math.PI });
      }
    }
  };
  for (let r = 0; r < rows; r++) { sideRow(r, 'x', -1); sideRow(r, 'x', 1); sideRow(r, 'z', -1); sideRow(r, 'z', 1); }
  // Muretto perimetrale (collider) con cartelloni pubblicitari
  const adTex = canvasTexture(1024, 64, (g, W, H) => {
    const ads = ['STREET FOR PARADISE', 'SFP SPORT', st.name.toUpperCase(), 'FORZA ' + st.teams[0].name.toUpperCase()];
    ads.forEach((a, i) => {
      g.fillStyle = ['#0b2a5b', '#b3122a', '#123a2b', '#2b2b30'][i]; g.fillRect((i * W) / 4, 0, W / 4, H);
      g.fillStyle = '#fff'; g.font = '700 26px Oswald, Inter, sans-serif'; g.textAlign = 'center'; g.fillText(a, ((i + 0.5) * W) / 4, 42);
    });
  }, 6, 1);
  const adMat = new THREE.MeshStandardMaterial({ map: adTex, emissive: 0xffffff, emissiveMap: adTex, emissiveIntensity: 0.5, roughness: 0.6 });
  I.box(2 * edgeX, 1.1, 0.3, adMat, 0, 0.55, edgeZN + 0.2, { solid: true });
  I.box(0.3, 1.1, edgeZS - edgeZN, adMat, -edgeX + 0.2, 0.55, (edgeZN + edgeZS) / 2, { solid: true });
  I.box(0.3, 1.1, edgeZS - edgeZN, adMat, edgeX - 0.2, 0.55, (edgeZN + edgeZS) / 2, { solid: true });
  for (const sx of [-1, 1]) I.box(edgeX - 5, 1.1, 0.3, adMat, sx * (5 + (edgeX - 5) / 2), 0.55, edgeZS - 0.2, { solid: true });
  // Tunnel: pareti e copertura fino all'uscita
  const tunnelMat = std(0x55595f, { roughness: 0.8 });
  for (const sx of [-1, 1]) I.box(0.4, 4, d / 2 - edgeZS, tunnelMat, sx * 4.2, 2, (edgeZS + d / 2) / 2, { wall: true });
  I.box(8.8, 0.4, d / 2 - edgeZS - 4, tunnelMat, 0, 4.2, (edgeZS + 4 + d / 2) / 2);
  I.light(0, 3.6, d / 2 - 8, 0xfff2dd, 14, { fixture: 'panel', distance: 18 });
  I.light(0, 3.6, edgeZS + 8, 0xfff2dd, 14, { fixture: 'panel', distance: 18 });
  exitDoor(I, d, tunnelMat);
  // Pubblico
  I.stadiumCrowd = crowd(I, spots, [st.teams[0].c1, st.teams[0].c2, st.teams[0].c1, 0x2a2a2e, 0xd8d8d8, st.teams[1].c1], 1.15);
  // Torri faro
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6dd, emissiveIntensity: 2.4 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const tx = sx * (edgeX + rows * step + 6), tz = sz < 0 ? edgeZN - rows * step - 6 : edgeZS + rows * step + 6;
    I.box(1.2, 42, 1.2, std(0x6b7078, { metalness: 0.7, roughness: 0.4 }), tx, 21, tz);
    const panel = I.box(8, 4, 0.5, lampMat, tx, 43, tz);
    panel.lookAt(I.group.position.x, 0, I.group.position.z - 6);
    const l = new THREE.PointLight(0xfff6e8, 900, 220, 1.6);
    l.position.set(tx * 0.8, 38, tz * 0.8);
    I.group.add(l);
  }
  // Tabellone luminoso sulla tribuna nord
  const sbCanvas = document.createElement('canvas');
  sbCanvas.width = 1024; sbCanvas.height = 384;
  const sbTex = new THREE.CanvasTexture(sbCanvas);
  sbTex.colorSpace = THREE.SRGBColorSpace;
  const drawBoard = (title, sub) => {
    const g = sbCanvas.getContext('2d');
    g.fillStyle = '#05070b'; g.fillRect(0, 0, 1024, 384);
    g.fillStyle = '#ffd24a'; g.font = '700 66px Oswald, Inter, sans-serif'; g.textAlign = 'center';
    g.fillText(title, 512, 150);
    g.fillStyle = '#ffffff'; g.font = '500 44px Inter, sans-serif';
    g.fillText(sub, 512, 250);
    sbTex.needsUpdate = true;
  };
  drawBoard(st.name.toUpperCase(), tr('Benvenuti allo stadio'));
  const boardMesh = I.mesh(new THREE.PlaneGeometry(26, 9.75), new THREE.MeshBasicMaterial({ map: sbTex, toneMapped: false }), 0, rows * rise + 8, edgeZN - rows * step - 1);
  void boardMesh;
  I.scoreboard = drawBoard;
  // Insegna con il nome dello stadio sopra il tunnel
  I.sign(st.name.toUpperCase(), '#ffffff', 16, 1.8, 0, rows * rise * 0.55, edgeZS + 0.4, Math.PI, 'rgba(16,22,40,0.95)');
  // Segreteria tornei nel tunnel e podio sul prato davanti al tunnel
  I.box(2.4, 1.0, 0.7, std(0x1d3557), 2.6, 0.5, d / 2 - 9, { solid: true });
  I.npc({ shirt: 0xf0b43c, pants: 0x1d1d22 }, 3.2, d / 2 - 9.8, -Math.PI / 2);
  I.sign('SEGRETERIA TORNEI', '#ffd24a', 2.6, 0.4, 3.9, 2.6, d / 2 - 9, -Math.PI / 2, 'rgba(16,22,40,0.95)');
  I.interact(1.2, d / 2 - 9, 'segreteria tornei di calcio', 'sportsdesk', {}, 1.8);
  I.sportsReturn = { ...I.toWorld(0, 0, d / 2 - 12), facing: Math.PI };
  buildPodium(I, 14, 29);
  I.tvSet = { from: { x: 0, z: edgeZS + 4 }, line: { x: 0, z: 22 }, axis: 'x', spacing: 1.1, cam: { x: 0, z: 34 } };
  return { w, d, h };
}

/* =====================================================================
   Utilità comuni alle scene
   ===================================================================== */
export class SceneBase {
  constructor(game, interior) {
    this.game = game;
    this.I = interior;
    this.root = new THREE.Group();
    interior.group.add(this.root);
    this.t = 0;
    this.done = false;
    this.animators = [];
    this.overlay = null;
    this.camPos = new THREE.Vector3();
    this.camLook = new THREE.Vector3();
    this.camInit = false;
    this.wantPos = new THREE.Vector3();
    this.wantLook = new THREE.Vector3();
    game.cameraOverride = (dt, cam) => this.applyCamera(dt, cam);
    this.keys = (e) => this.onKey(e);
    window.addEventListener('keydown', this.keys, true);
  }

  /** Posizione locale dell'interno → mondo. */
  W(x, y, z) { return this.I.toWorld(x, y, z); }

  person(opts, x, z, ry = 0) {
    const p = makePerson(opts);
    p.position.copy(this.W(x, 0, z));
    p.rotation.y = ry;
    p.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.game.scene.add(p);
    const anim = new HumanAnimator(p);
    const a = { p, anim, speed: 0, state: 'auto' };
    this.animators.push(a);
    return a;
  }

  setCamera(pos, look, snap = false) {
    this.wantPos.copy(pos);
    this.wantLook.copy(look);
    if (snap || !this.camInit) { this.camPos.copy(pos); this.camLook.copy(look); this.camInit = true; }
  }

  applyCamera(dt, cam) {
    const k = 1 - Math.exp(-4 * dt);
    this.camPos.lerp(this.wantPos, k);
    this.camLook.lerp(this.wantLook, k);
    cam.position.copy(this.camPos);
    cam.lookAt(this.camLook);
  }

  hud(html, cls = '') {
    if (!this.overlay) {
      this.overlay = document.createElement('div');
      this.overlay.className = `sport-hud ${cls}`;
      document.body.appendChild(this.overlay);
    }
    this.overlay.innerHTML = html;
    return this.overlay;
  }

  onKey() {}

  play() {
    return new Promise((resolve) => { this.resolve = resolve; });
  }

  finish(value) {
    if (this.done) return;
    this.done = true;
    if (this.resolve) this.resolve(value);
  }

  abort() { this.finish(null); }

  update(dt) {
    this.t += dt;
    for (const a of this.animators) a.anim.update(dt, { speed: a.speed, state: a.state });
  }

  dispose() {
    window.removeEventListener('keydown', this.keys, true);
    if (this.game.cameraOverride) this.game.cameraOverride = null;
    for (const a of this.animators) { this.game.scene.remove(a.p); disposeObject3D(a.p); }
    this.animators.length = 0;
    this.I.group.remove(this.root);
    disposeObject3D(this.root);
    if (this.overlay) { this.overlay.remove(); this.overlay = null; }
  }
}

/** Coriandoli colorati (istanze), usati in premiazione e all'ingresso in campo. */
class Confetti {
  constructor(parent, center, colors, n = 260, area = 8) {
    const geo = new THREE.PlaneGeometry(0.08, 0.12);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), n);
    this.p = [];
    const col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      this.p.push({ x: center.x + rand(-area, area), y: center.y + rand(2, 9), z: center.z + rand(-area, area), vy: rand(0.6, 1.4), r: rand(0, 6), s: rand(2, 6) });
      col.setHex(colors[i % colors.length]);
      this.mesh.setColorAt(i, col);
    }
    this.center = center;
    this.area = area;
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler();
    this.one = new THREE.Vector3(1, 1, 1);
    this.v = new THREE.Vector3();
    parent.add(this.mesh);
  }

  update(dt, t) {
    for (let i = 0; i < this.p.length; i++) {
      const c = this.p[i];
      c.y -= c.vy * dt;
      if (c.y < this.center.y) c.y = this.center.y + rand(6, 9);
      this.e.set(t * c.s + c.r, t * c.s * 0.7, 0);
      this.q.setFromEuler(this.e);
      this.v.set(c.x + Math.sin(t + c.r) * 0.4, c.y, c.z);
      this.m.compose(this.v, this.q, this.one);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Medaglia con nastro (oro/argento/bronzo) appesa al petto di un personaggio. */
function makeMedal(place) {
  const g = new THREE.Group();
  const metal = [0xd4a52a, 0xc0c6cc, 0xb0733a][place - 1];
  const ribbon = std([0x1d4ea0, 0x1d4ea0, 0x1d4ea0][place - 1], { roughness: 0.8 });
  for (const s of [-1, 1]) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.25, 0.01), ribbon);
    r.position.set(s * 0.055, 0.39, 0.13);
    r.rotation.z = s * 0.28;
    g.add(r);
  }
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.012, 24), new THREE.MeshStandardMaterial({ color: metal, metalness: 0.95, roughness: 0.25 }));
  disc.rotation.x = Math.PI / 2;
  disc.position.set(0, 0.26, 0.15);
  g.add(disc);
  return g;
}

function speak(text) {
  try {
    const s = window.speechSynthesis;
    if (!s) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'it-IT';
    u.rate = 1.05;
    const v = s.getVoices().find((x) => /^it/i.test(x.lang));
    if (v) u.voice = v;
    s.speak(u);
  } catch (e) { /* voce non disponibile */ }
}

/** Costume da gara per il personaggio del giocatore. */
export function playerLook(game, over = {}) {
  const look = lookFromOutfit(game.character, game.state.outfit);
  return { ...look, ...over };
}

/* =====================================================================
   NUOTO: 50 m stile libero (andata e ritorno in vasca da 25 m), 10 corsie
   ===================================================================== */
export class SwimRace extends SceneBase {
  constructor(game, interior, { skill, names }) {
    super(game, interior);
    const P = interior.pool;
    this.P = P;
    this.skill = skill;
    this.phase = 'ready';
    this.count = 0;
    this.lastTap = -1;
    this.pace = 0;
    this.taps = 0;
    const meLane = 4;
    this.swimmers = [];
    const caps = [0xd8202a, 0x2b62c4, 0xf0c020, 0x3fa34d, 0xffffff, 0x111111, 0xff7a1a, 0x9b4dca, 0x16b6a8, 0xe84a8a];
    let k = 0;
    for (let lane = 0; lane < 10; lane++) {
      const me = lane === meLane;
      const base = me ? playerLook(game) : randomLook();
      const look = { ...base, shirt: base.skin, sleeves: 'short', pants: me ? 0x111a33 : [0x111a33, 0x1d1d22, 0x7a1e2e, 0x0b4a2a][lane % 4], shoes: base.skin, cap: null, glasses: null, hairStyle: 'buzz', beard: false };
      if (!me) look.height = 1.68 + Math.random() * 0.22;
      const person = makePerson(look);
      person.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      // Cuffia da nuoto colorata (una per corsia) e occhialini
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.128, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), std(caps[lane], { roughness: 0.35 }));
      cap.position.set(0, 0.1, -0.005);
      cap.scale.set(1.04, 1.1, 1.08);
      person.userData.head.add(cap);
      const goggles = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.035, 0.03), std(0x111111, { roughness: 0.2, metalness: 0.5 }));
      goggles.position.set(0, 0.09, 0.115);
      person.userData.head.add(goggles);
      const cont = new THREE.Group();
      cont.add(person);
      this.root.add(cont);
      const x = P.lanesX[lane];
      const sw = {
        lane, me, name: me ? (game.character.name || 'Tu') : names[k++], person, cont, x, z: P.z0 + 0.45, y: 0.55, dir: -1, state: 'block',
        speed: 0, base: me ? 0 : 2.0 + skill * 1.25 + rand(-0.12, 0.12), phase: rand(0, 6), t: 0, time: null, legs: 0,
        u: person.userData,
      };
      this.swimmers.push(sw);
      this.placeSwimmer(sw);
    }
    this.me = this.swimmers[meLane];
    // Giudice di gara a bordo vasca
    this.judge = this.person({ shirt: 0xffffff, pants: 0x1d2a44, shoes: 0xffffff, sex: Math.random() < 0.5 ? 'm' : 'f' }, P.judge.x, P.judge.z, -Math.PI / 2);
    // Il giocatore è sostituito dal nuotatore con il suo aspetto
    game.player.setPhysicsEnabled(false);
    game.player.setPose('hidden', this.W(this.me.x, 0, P.z0 + 2), Math.PI);
    this.drawHud();
    this.setCamera(this.W(this.me.x + 7, 4.2, P.z0 + 5), this.W(this.me.x - 2, 0.3, P.z0 - 4), true);
  }

  placeSwimmer(sw) {
    sw.cont.position.set(sw.x, sw.y, sw.z);
    sw.cont.rotation.set(0, sw.dir < 0 ? Math.PI : 0, 0);
  }

  onKey(e) {
    if (e.code !== 'Space' && e.code !== 'Enter') return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat || e.code !== 'Space') return;
    if (this.phase === 'ready') { this.phase = 'count'; this.count = 0; return; }
    if (this.phase !== 'race' || this.me.time != null) return;
    const now = this.t;
    if (this.lastTap >= 0) {
      const inst = 1 / Math.max(0.06, now - this.lastTap);
      this.pace += (Math.min(12, inst) - this.pace) * 0.35;
    } else this.pace = 3;
    this.lastTap = now;
    this.taps++;
  }

  drawHud() {
    const order = [...this.swimmers].sort((a, b) => this.progress(b) - this.progress(a));
    const rows = this.swimmers.map((s) => {
      const p = clamp(this.progress(s) / 50, 0, 1);
      const pos = order.indexOf(s) + 1;
      return `<div class="sw-row ${s.me ? 'me' : ''}"><span>${s.lane + 1}</span><i><u style="width:${(p * 100).toFixed(1)}%"></u></i><b>${s.time != null ? `${s.time.toFixed(2)} s` : `${pos}°`}</b></div>`;
    }).join('');
    const msg = this.phase === 'ready' ? `<div class="sp-big">${tr('Premi SPAZIO quando sei pronto')}</div>`
      : this.phase === 'count' ? `<div class="sp-big count">${esc(this.countLabel || '')}</div>` : '';
    const meter = this.phase === 'race' && this.me.time == null
      ? `<div class="sp-meter"><span>${tr('Premi SPAZIO velocemente!')}</span><i><u style="width:${clamp(this.me.speed / 3.35, 0, 1) * 100}%"></u></i><b>${this.me.speed.toFixed(1)} m/s</b></div>` : '';
    this.hud(`<div class="sp-title">${tr('50 m stile libero')} · ${tr('Corsia')} ${this.me.lane + 1} · ${this.phase === 'race' || this.phase === 'end' ? `${Math.max(0, this.raceT || 0).toFixed(2)} s` : ''}</div>
      <div class="sw-list">${rows}</div>${msg}${meter}`, 'swim');
  }

  /** Metri percorsi (0..50). */
  progress(s) {
    const L = this.P.z0 - this.P.z1;
    if (s.time != null) return 50 + (100 - s.time);
    if (s.dir < 0) return clamp(this.P.z0 - s.z, 0, L);
    return L + clamp(s.z - this.P.z1, 0, L);
  }

  update(dt) {
    super.update(dt);
    const P = this.P;
    if (this.phase === 'count') {
      this.count += dt;
      const n = 3 - Math.floor(this.count);
      const label = n > 0 ? String(n) : tr('VIA!');
      if (label !== this.countLabel) {
        this.countLabel = label;
        if (n > 0) { audio.beep(620); speak(['uno', 'due', 'tre'][n - 1]); }
        else { audio.whistle(0.9); speak('via!'); this.judge.state = 'give'; }
      }
      if (this.count >= 3) { this.phase = 'race'; this.raceT = 0; for (const s of this.swimmers) { s.state = 'dive'; s.t = 0; } audio.splash(1); }
    } else if (this.phase === 'race' || this.phase === 'end') {
      this.raceT += dt;
      if (this.raceT > 1.5) this.judge.state = 'auto';
      // Ritmo del giocatore: scende se smette di premere
      if (this.t - this.lastTap > 0.3) this.pace *= Math.exp(-2.2 * dt);
      // Curva progressiva: se il giocatore conduce, i bot accelerano (fino a +5%, pieno nella vasca di ritorno)
      if (this.me.time == null) {
        const best = Math.max(...this.swimmers.filter((s) => !s.me).map((s) => this.progress(s)));
        const lead = this.progress(this.me) - best;
        const target = clamp(lead / 6, 0, 1) * 0.05 * (this.raceT > 8 ? 1 : 0.5);
        this.surge = (this.surge || 0) + (target - (this.surge || 0)) * Math.min(1, dt * 0.8);
      }
      for (const s of this.swimmers) this.stepSwimmer(s, dt);
      if (this.phase === 'race' && this.me.time != null) { this.phase = 'end'; this.endT = 0; audio.cheer(); }
      if (this.phase === 'end') {
        this.endT += dt;
        const left = this.swimmers.filter((s) => s.time == null);
        if (!left.length || this.endT > 6) this.complete();
      }
    }
    // Camera: di lato e in alto sulla corsia del giocatore
    const m = this.me;
    const look = m.state === 'block' ? this.W(m.x - 3, 0.3, P.z0 - 6) : this.W(m.x - 1.5, 0, m.z + m.dir * 3);
    this.setCamera(this.W(m.x + 8, 4.6, m.z - m.dir * 4.5), look);
    if (this.hudT === undefined || (this.hudT += dt) > 0.1) { this.hudT = 0; this.drawHud(); }
  }

  stepSwimmer(s, dt) {
    const P = this.P;
    const u = s.u;
    s.t += dt;
    if (s.time != null) {
      // Arrivato: si aggrappa al bordo e respira
      s.phase += dt * 1.5;
      u.armL.rotation.x = -2.6; u.armR.rotation.x = -2.6;
      return;
    }
    if (s.state === 'dive') {
      const k = clamp(s.t / 0.65, 0, 1);
      s.person.rotation.x = k * Math.PI / 2;
      s.person.position.set(0, -0.07 * k, -0.95 * k);
      s.y = lerp(0.55, 0, k) + Math.sin(k * Math.PI) * 0.45;
      s.z -= (s.me ? 4.6 : 4.4 + this.skill * 0.4) * dt;
      u.armL.rotation.x = u.armR.rotation.x = -2.9;
      if (k >= 1) { s.state = 'swim'; s.y = 0; audio.splash(0.6); }
      this.placeSwimmer(s);
      return;
    }
    if (s.state === 'turn') {
      const k = clamp(s.t / 0.55, 0, 1);
      s.cont.rotation.y = (s.dir < 0 ? Math.PI : 0) + k * Math.PI;
      if (k >= 1) { s.dir = 1; s.state = 'swim'; s.z = P.z1 + 1.3; this.placeSwimmer(s); if (s.me) audio.splash(0.5); }
      return;
    }
    // Velocità
    if (s.me) s.speed = clamp(0.35 + this.pace * 0.36, 0.35, 3.35);
    else s.speed = s.base * (1 + Math.sin(this.raceT * 0.9 + s.lane) * 0.04) * (this.raceT < 2 ? 1.08 : 1) * (1 + (this.surge || 0));
    s.z += s.dir * s.speed * dt;
    // Bracciata a stile libero, gambe a battuta, respirazione ogni 3 bracciate
    s.phase += dt * (1.4 + s.speed * 1.7);
    u.armL.rotation.x = -s.phase;
    u.armR.rotation.x = -s.phase - Math.PI;
    u.armL.rotation.z = -0.12; u.armR.rotation.z = 0.12;
    u.foreArmL.rotation.x = -0.2; u.foreArmR.rotation.x = -0.2;
    u.legL.rotation.x = Math.sin(s.phase * 3) * 0.28;
    u.legR.rotation.x = -Math.sin(s.phase * 3) * 0.28;
    u.shinL.rotation.x = 0.1; u.shinR.rotation.x = 0.1;
    u.head.rotation.y = Math.max(0, Math.sin(s.phase / 1.5)) * 0.9 - 0.1;
    s.cont.rotation.z = Math.sin(s.phase) * 0.22;
    if (s.dir < 0 && s.z <= P.z1 + 1.3) { s.state = 'turn'; s.t = 0; }
    if (s.dir > 0 && s.z >= P.z0 - 1.1) {
      s.time = this.raceT;
      s.z = P.z0 - 1.1;
      if (s.me) audio.splash(0.8);
    }
    this.placeSwimmer(s);
    s.cont.rotation.z = Math.sin(s.phase) * 0.22;
  }

  complete() {
    if (this.completed) return;
    this.completed = true;
    // Chi non è ancora arrivato: tempo stimato in base alla distanza che manca
    for (const s of this.swimmers) {
      if (s.time != null) continue;
      const left = 50 - this.progress(s);
      s.time = this.raceT + left / Math.max(0.5, s.speed || s.base);
    }
    const order = [...this.swimmers].sort((a, b) => a.time - b.time);
    const place = order.indexOf(this.me) + 1;
    const table = order.map((s, i) => ({ rank: i + 1, name: `${s.name} (${tr('corsia')} ${s.lane + 1})`, value: `${s.time.toFixed(2)} s`, player: s.me }));
    const podium = order.slice(0, 3).map((s) => ({ name: s.name, player: s.me }));
    setTimeout(() => this.finish({ place, table, podium }), 600);
  }
}

/* =====================================================================
   BASKET: gara di tiro, 3 tiri da 5 posizioni (indicatore da fermare al centro)
   ===================================================================== */
export class BasketContest extends SceneBase {
  constructor(game, interior, { skill, names }) {
    super(game, interior);
    const C = interior.court;
    this.hoop = C.hoop;
    this.skill = skill;
    const R = 5.8;
    this.spots = [-70, -35, 0, 35, 70].map((deg) => {
      const a = THREE.MathUtils.degToRad(deg);
      return { x: this.hoop.x + Math.sin(a) * R, z: this.hoop.z + Math.cos(a) * R };
    });
    this.bots = names.map((n) => ({ name: n, pts: 0, p: clamp(0.28 + skill * 0.55 + rand(-0.07, 0.07), 0.1, 0.95) }));
    this.me = { name: game.character.name || 'Tu', pts: 0 };
    this.spot = 0;
    this.shot = 0;
    this.phase = 'aim';
    this.meter = 0;
    this.meterDir = 1;
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.12, 18, 14), new THREE.MeshStandardMaterial({
      color: 0xe2702a, roughness: 0.75,
      map: canvasTexture(128, 64, (g, W, H) => { g.fillStyle = '#e2702a'; g.fillRect(0, 0, W, H); g.strokeStyle = '#2a1a10'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.moveTo(W / 2, 0); g.lineTo(W / 2, H); g.stroke(); g.beginPath(); g.ellipse(W / 4, H / 2, 10, H / 2, 0, 0, Math.PI * 2); g.ellipse((3 * W) / 4, H / 2, 10, H / 2, 0, 0, Math.PI * 2); g.stroke(); }),
    }));
    this.ball.castShadow = true;
    this.root.add(this.ball);
    this.lastMsg = '';
    game.player.setPhysicsEnabled(false);
    this.placePlayer();
    this.render();
  }

  placePlayer() {
    const s = this.spots[this.spot];
    const facing = Math.atan2(this.hoop.x - s.x, this.hoop.z - s.z);
    this.facing = facing;
    const g = this.game;
    g.player.setPose('stand', this.W(s.x, 0, s.z), facing);
    g.player.workState = null;
    this.holdBall();
    const back = this.W(s.x - Math.sin(facing) * 3.2, 2.6, s.z - Math.cos(facing) * 3.2);
    this.setCamera(back, this.W(this.hoop.x, 2.6, this.hoop.z), true);
  }

  holdBall() {
    const s = this.spots[this.spot];
    const p = this.W(s.x + Math.sin(this.facing) * 0.35, 1.15, s.z + Math.cos(this.facing) * 0.35);
    this.ball.position.copy(p);
    this.ball.position.sub(this.I.group.position);
  }

  onKey(e) {
    if (e.code !== 'Space') return;
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat) this.release();
  }

  release() {
    if (this.phase !== 'aim') return;
    const q = Math.abs(this.meter - 0.5);
    let make, label;
    if (q < 0.03) { make = true; label = tr('Ciuff! Canestro perfetto'); }
    else if (q < 0.07) { make = Math.random() < 0.55; label = make ? tr('Canestro sul ferro!') : tr('Ferro!'); }
    else { make = false; label = q > 0.25 ? tr('Air ball!') : tr('Sbagliato!'); }
    this.result = { make, label, off: make ? 0 : (q > 0.25 ? 0.9 : 0.32) * (this.meter < 0.5 ? -1 : 1) };
    this.phase = 'shot';
    this.shotT = 0;
    this.game.player.workState = 'shoot';
    const s = this.spots[this.spot];
    this.from = new THREE.Vector3(s.x + Math.sin(this.facing) * 0.25, 2.35, s.z + Math.cos(this.facing) * 0.25);
    const side = new THREE.Vector3(Math.cos(this.facing), 0, -Math.sin(this.facing));
    this.to = new THREE.Vector3(this.hoop.x, this.hoop.y + 0.05, this.hoop.z).addScaledVector(side, this.result.off);
    if (!make && Math.abs(this.result.off) < 0.5) this.to.y += 0.03;
    audio.swoosh();
  }

  render() {
    const all = [{ ...this.me, me: true }, ...this.bots].sort((a, b) => b.pts - a.pts);
    const rows = all.map((p) => `<div class="bk-row ${p.me ? 'me' : ''}"><b>${esc(p.name)}</b><span>${p.pts}</span></div>`).join('');
    const pos = this.meter * 100;
    this.hud(`<div class="sp-title">${tr('Gara di tiro')} · ${tr('Posizione')} ${Math.min(5, this.spot + 1)}/5 · ${tr('Tiro')} ${Math.min(3, this.shot + 1)}/3</div>
      <div class="bk-list">${rows}</div>
      ${this.phase === 'aim' ? `<div class="bk-meter"><i class="z1"></i><i class="z2"></i><u style="left:${pos.toFixed(1)}%"></u></div><div class="bk-help">${tr('Clicca o premi SPAZIO quando l\'indicatore è al centro')}</div>` : ''}
      ${this.lastMsg ? `<div class="sp-msg">${esc(this.lastMsg)}</div>` : ''}`, 'basket');
    const meterEl = this.overlay.querySelector('.bk-meter');
    if (meterEl) meterEl.onpointerdown = () => this.release();
  }

  update(dt) {
    super.update(dt);
    if (this.phase === 'aim') {
      const sp = 1.0 + this.spot * 0.13 + this.skill * 0.3;
      this.meter += this.meterDir * sp * dt;
      if (this.meter > 1) { this.meter = 1; this.meterDir = -1; }
      if (this.meter < 0) { this.meter = 0; this.meterDir = 1; }
      const u = this.overlay && this.overlay.querySelector('.bk-meter u');
      if (u) u.style.left = `${(this.meter * 100).toFixed(1)}%`;
    } else if (this.phase === 'shot') {
      this.shotT += dt;
      const T = 1.05;
      const k = Math.min(1, this.shotT / T);
      const p = new THREE.Vector3().lerpVectors(this.from, this.to, k);
      p.y += Math.sin(k * Math.PI) * 1.6;
      this.ball.position.copy(this.W(p.x, p.y, p.z)).sub(this.I.group.position);
      this.ball.rotation.x -= dt * 8;
      if (k >= 1) {
        this.phase = 'after';
        this.afterT = 0;
        this.vel = new THREE.Vector3(0, -2.2, 0);
        if (this.result.make) {
          this.me.pts++;
          audio.swish();
          this.hallCheer();
        } else {
          audio.rim();
          const out = new THREE.Vector3(this.to.x - this.hoop.x, 0, this.to.z - this.hoop.z);
          if (out.lengthSq() < 0.01) out.set(Math.cos(this.facing), 0, -Math.sin(this.facing));
          out.normalize();
          this.vel.set(out.x * 2.2, 1.6, out.z * 2.2 + 1.2);
        }
        this.lastMsg = this.result.label;
        this.render();
      }
    } else if (this.phase === 'after') {
      this.afterT += dt;
      this.vel.y -= 9.8 * dt;
      this.ball.position.addScaledVector(this.vel, dt);
      if (this.ball.position.y < 0.12) { this.ball.position.y = 0.12; this.vel.y = Math.abs(this.vel.y) * 0.6; this.vel.x *= 0.8; this.vel.z *= 0.8; if (Math.abs(this.vel.y) > 0.6) audio.ballBounce(0.5); }
      if (this.result.make && this.afterT < 0.5) this.hoop.net.scale.y = 1 + Math.sin(this.afterT * 30) * 0.12;
      if (this.afterT > 1.4) this.next();
    }
  }

  hallCheer() {
    if (this.I.hallCrowd) this.I.hallCrowd.excite = 1;
    audio.cheer();
  }

  next() {
    this.hoop.net.scale.y = 1;
    this.game.player.workState = null;
    this.shot++;
    if (this.shot >= 3) {
      // Turno dei bot da questa posizione: risultati sul tabellone
      // Curva progressiva: se il giocatore è in testa i bot alzano la concentrazione (fino a +8%)
      const lead = this.me.pts - Math.max(...this.bots.map((b) => b.pts));
      const boost = lead > 0 ? Math.min(0.08, lead * 0.03) : 0;
      for (const b of this.bots) for (let i = 0; i < 3; i++) if (Math.random() < Math.min(0.97, b.p + boost)) b.pts++;
      this.shot = 0;
      this.spot++;
      if (this.spot >= 5) { this.complete(); return; }
      this.placePlayer();
    }
    this.lastMsg = '';
    this.phase = 'aim';
    this.meter = 0;
    this.meterDir = 1;
    this.holdBall();
    this.render();
  }

  complete() {
    this.phase = 'done';
    const all = [{ ...this.me, me: true, tie: Math.random() }, ...this.bots.map((b) => ({ ...b, tie: Math.random() }))];
    all.sort((a, b) => b.pts - a.pts || b.tie - a.tie);
    const place = all.findIndex((p) => p.me) + 1;
    const table = all.map((p, i) => ({ rank: i + 1, name: p.name, value: `${p.pts}/15`, player: !!p.me }));
    const podium = all.slice(0, 3).map((p) => ({ name: p.name, player: !!p.me }));
    this.render();
    setTimeout(() => this.finish({ place, table, podium }), 700);
  }
}

/* =====================================================================
   INGRESSO IN CAMPO IN STILE TV (calcio e calcetto)
   ===================================================================== */
export class TvIntro extends SceneBase {
  constructor(game, interior, { sport, round, home, away, stadium, city, players }) {
    super(game, interior);
    const S = interior.tvSet;
    this.S = S;
    this.dur = 11;
    this.home = home;
    this.away = away;
    game.player.setPhysicsEnabled(false);
    game.player.setPose('hidden', this.W(S.from.x, 0, S.from.z + 6), 0);
    const mk = (kit, gk, i, side) => {
      const look = randomLook();
      const shirt = gk ? (side < 0 ? 0x2fd06a : 0xff8c1a) : kit.c1;
      return this.person({ ...look, sex: 'm', shirt, sleeves: 'short', pants: gk ? 0x111111 : kit.c2, shoes: 0x111111, cap: null, glasses: null, height: 1.72 + Math.random() * 0.16 }, S.from.x + side * 0.9, S.from.z + 1 + i * 1.15, Math.PI);
    };
    this.walkers = [];
    for (let i = 0; i < players; i++) {
      for (const [kit, side] of [[home, -1], [away, 1]]) {
        const a = mk(kit, i === 0, i, side);
        const spot = { x: S.line.x + side * (1.6 + i * S.spacing), z: S.line.z };
        a.path = [{ x: S.from.x + side * 0.9, z: S.line.z + 4 }, spot];
        a.delay = i * 0.42;
        this.walkers.push(a);
      }
    }
    // Arbitro al centro
    const ref = this.person({ ...randomLook(), sex: 'm', shirt: 0x111111, pants: 0x111111, shoes: 0x111111 }, S.from.x, S.from.z, Math.PI);
    ref.path = [{ x: S.line.x, z: S.line.z + 4 }, { x: S.line.x, z: S.line.z }];
    ref.delay = 0;
    this.walkers.push(ref);
    this.confetti = new Confetti(this.root, new THREE.Vector3(S.line.x, 0.05, S.line.z), [home.c1, home.c2, away.c1, away.c2, 0xffd24a], 320, 14);
    // Sovraimpressione TV
    const kicker = sport === 'calcio' ? tr('TORNEO DI CALCIO') : tr('TORNEO DI CALCETTO');
    this.hud(`<div class="tv-bug"><b>● ${tr('DIRETTA')}</b><span>SFP SPORT</span></div>
      <div class="tv-score"><i style="background:${hexStr(home.c1)}"></i>${esc(home.name)} <b>0 - 0</b> ${esc(away.name)}<i style="background:${hexStr(away.c1)}"></i></div>
      <div class="tv-third">
        <div class="tv-k">${kicker} · ${esc(tr(round))}</div>
        <div class="tv-teams"><span style="--c:${hexStr(home.c1)}">${esc(home.name)}</span><em>vs</em><span style="--c:${hexStr(away.c1)}">${esc(away.name)}</span></div>
        <div class="tv-place">${esc(stadium)} · ${esc(city)}</div>
      </div>
      <div class="tv-skip">${tr('SPAZIO per saltare')}</div>`, 'tv');
    if (interior.scoreboard) interior.scoreboard(`${home.name.toUpperCase()}  0 - 0  ${away.name.toUpperCase()}`, tr(round));
    const crowdQ = interior.stadiumCrowd || interior.hallCrowd;
    if (crowdQ) crowdQ.excite = 1;
    audio.stadiumCrowd(this.dur);
    audio.fanfare();
    this.setCamera(this.W(S.line.x + 30, 22, S.line.z + 40), this.W(S.line.x, 0, S.line.z), true);
  }

  onKey(e) {
    if (e.code !== 'Space' && e.code !== 'Enter') return;
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat && this.t > 0.8) this.finish(true);
  }

  update(dt) {
    super.update(dt);
    const S = this.S;
    const crowdQ = this.I.stadiumCrowd || this.I.hallCrowd;
    if (crowdQ) crowdQ.excite = Math.max(crowdQ.excite, 0.8);
    for (const a of this.walkers) {
      if (this.t < a.delay) continue;
      const tgt = a.path[0];
      if (!tgt) { a.speed = 0; a.p.rotation.y += (0 - a.p.rotation.y) * Math.min(1, dt * 4); continue; }
      const w = this.W(tgt.x, 0, tgt.z);
      const dx = w.x - a.p.position.x, dz = w.z - a.p.position.z;
      const d = Math.hypot(dx, dz);
      const sp = 2.3;
      if (d < 0.1) { a.path.shift(); continue; }
      const step = Math.min(d, sp * dt);
      a.p.position.x += (dx / d) * step;
      a.p.position.z += (dz / d) * step;
      a.p.rotation.y = Math.atan2(dx, dz);
      a.speed = sp;
    }
    this.confetti.update(dt, this.t);
    // Camera: panoramica dall'alto → carrellata frontale → lungo la fila
    const t = this.t;
    if (t < 4) {
      const a = t * 0.25;
      this.setCamera(this.W(S.line.x + Math.sin(a) * 40, 20 - t * 2, S.line.z + Math.cos(a) * 40), this.W(S.line.x, 0, S.line.z));
    } else if (t < 7.5) {
      this.setCamera(this.W(S.line.x + 2, 1.7, S.line.z + 9), this.W(S.line.x, 1.2, S.line.z + 2));
    } else {
      const k = (t - 7.5) / 3.5;
      this.setCamera(this.W(S.line.x - 12 + k * 24, 1.8, S.line.z + 4.2), this.W(S.line.x - 12 + k * 24, 1.4, S.line.z));
    }
    if (this.t >= this.dur) this.finish(true);
  }

  dispose() {
    super.dispose();
    if (this.I.scoreboard) this.I.scoreboard(tr('Benvenuti allo stadio'), '');
  }
}

/* =====================================================================
   PREMIAZIONE SUL PODIO: il giudice consegna le medaglie (3° → 2° → 1°)
   ===================================================================== */
export class PodiumCeremony extends SceneBase {
  constructor(game, interior, { podium, place, team }) {
    super(game, interior);
    const P = interior.podium;
    this.P = P;
    this.place = place;
    this.medals = [];
    this.athletes = [];
    const g = game;
    // Atleti sui gradini (il giocatore usa il proprio personaggio)
    podium.forEach((who, i) => {
      const n = i + 1;
      const s = P.steps.find((x) => x.n === n);
      if (who.player) {
        g.player.setPhysicsEnabled(false);
        g.player.setPose('stand', this.W(s.x, s.y, s.z), 0);
        g.player.workState = null;
        this.athletes.push({ n, player: true, spine: g.player.mesh.userData.spine, holder: g.player });
      } else {
        const look = randomLook();
        const kit = team && who.c1 != null ? { shirt: who.c1, pants: who.c2 } : { shirt: [0x1d4ea0, 0xd8202a, 0x2a2a2e, 0x3fa34d][i], pants: 0x1d1d22 };
        const a = this.person({ ...look, ...kit, sleeves: 'long', cap: null, glasses: null }, s.x, s.z, 0);
        a.p.position.y = this.I.group.position.y + s.y;
        this.athletes.push({ n, a, spine: a.p.userData.spine });
      }
    });
    if (place > 3) {
      g.player.setPhysicsEnabled(false);
      g.player.setPose('stand', this.W(P.x + 3.4, 0, P.z + 1.4), -0.4);
      g.player.workState = 'clap';
    }
    // Giudice
    this.judge = this.person({ shirt: 0x1d2a44, pants: 0x1d2a44, shoes: 0x111111, sleeves: 'long', sex: Math.random() < 0.5 ? 'm' : 'f' }, P.x - 4, P.z + 2.2, Math.PI / 2);
    this.queue = [3, 2, 1].filter((n) => this.athletes.some((a) => a.n === n));
    this.jPhase = 'walk';
    this.target = this.queue.shift();
    this.confetti = null;
    audio.fanfare();
    const crowdQ = interior.stadiumCrowd || interior.hallCrowd;
    if (crowdQ) crowdQ.excite = 1;
    this.hud(`<div class="sp-title">${tr('Premiazione')}</div><div class="tv-skip">${tr('SPAZIO per saltare')}</div>`, 'cer');
    this.setCamera(this.W(P.x + 1.5, 2.2, P.z + 7.5), this.W(P.x, 1.4, P.z), true);
  }

  onKey(e) {
    if (e.code !== 'Space' && e.code !== 'Enter') return;
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat && this.t > 1) this.skip();
  }

  skip() {
    for (const n of [this.target, ...this.queue]) if (n) this.giveMedal(n);
    this.queue = [];
    this.target = null;
    this.finish(true);
  }

  stepPos(n) {
    const s = this.P.steps.find((x) => x.n === n);
    return { x: s.x, z: s.z + 1.0 };
  }

  giveMedal(n) {
    const ath = this.athletes.find((a) => a.n === n);
    if (!ath || ath.medal) return;
    const m = makeMedal(n);
    ath.spine.add(m);
    ath.medal = m;
    this.medals.push({ m, spine: ath.spine });
    audio.medal(n);
  }

  update(dt) {
    super.update(dt);
    const j = this.judge;
    if (this.target) {
      const tp = this.stepPos(this.target);
      const w = this.W(tp.x, 0, tp.z);
      const dx = w.x - j.p.position.x, dz = w.z - j.p.position.z;
      const d = Math.hypot(dx, dz);
      if (this.jPhase === 'walk') {
        if (d > 0.08) {
          const st = Math.min(d, 1.5 * dt);
          j.p.position.x += (dx / d) * st;
          j.p.position.z += (dz / d) * st;
          j.p.rotation.y = Math.atan2(dx, dz);
          j.speed = 1.5;
        } else {
          j.speed = 0;
          j.p.rotation.y = Math.PI;
          j.state = 'give';
          this.jPhase = 'give';
          this.giveT = 0;
        }
      } else if (this.jPhase === 'give') {
        this.giveT += dt;
        if (this.giveT > 0.6 && !this.athletes.find((a) => a.n === this.target).medal) this.giveMedal(this.target);
        if (this.giveT > 1.3) {
          j.state = 'auto';
          this.target = this.queue.shift() || null;
          this.jPhase = 'walk';
          if (!this.target) { this.celebrateT = 0; this.startCelebration(); }
        }
      }
    } else if (this.celebrateT != null) {
      this.celebrateT += dt;
      // Il giudice si fa da parte e applaude
      const w = this.W(this.P.x - 3.4, 0, this.P.z + 1.6);
      const dx = w.x - j.p.position.x, dz = w.z - j.p.position.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.1) { j.p.position.x += (dx / d) * Math.min(d, 1.5 * dt); j.p.position.z += (dz / d) * Math.min(d, 1.5 * dt); j.p.rotation.y = Math.atan2(dx, dz); j.speed = 1.5; }
      else { j.speed = 0; j.state = 'clap'; j.p.rotation.y = 0.6; }
      if (this.confetti) this.confetti.update(dt, this.t);
      if (this.celebrateT > 5) this.finish(true);
    }
    // Camera: inquadratura del podio che ruota lentamente
    const a = Math.sin(this.t * 0.25) * 0.5;
    const P = this.P;
    this.setCamera(this.W(P.x + Math.sin(a) * 7.5, 2.3, P.z + Math.cos(a) * 7.5), this.W(P.x, 1.5, P.z));
  }

  startCelebration() {
    for (const at of this.athletes) {
      if (at.player) this.game.player.workState = 'cheer';
      else at.a.state = 'cheer';
    }
    this.confetti = new Confetti(this.root, new THREE.Vector3(this.P.x, 0.05, this.P.z), [0xffd24a, 0xffffff, 0xd8202a, 0x2b62c4, 0x3fa34d], 260, 4);
    audio.fanfare();
    audio.cheer();
  }

  dispose() {
    for (const { m, spine } of this.medals) { spine.remove(m); disposeObject3D(m); }
    this.medals.length = 0;
    this.game.player.workState = null;
    super.dispose();
  }
}
