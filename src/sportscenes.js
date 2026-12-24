// Scene 3D dello sport: interni del Centro Polisportivo e dello Stadio, gara di nuoto (10 corsie), gara di tiro a
// canestro, ingresso in campo in stile TV e premiazione sul podio con medaglie. Ogni scena ha play() → Promise,
// update(dt), abort() e dispose(); la camera è guidata tramite game.cameraOverride.
import * as THREE from 'three';
import { makePerson, HumanAnimator, randomLook } from './characters.js';
import { lookFromOutfit } from './player.js';
import { audio } from './audio.js';
import { tr } from './i18n.js';
import { disposeObject3D } from './ui.js';
import * as CANNON from 'cannon-es';
import { Batch } from './railway.js';
import { friendsHere, beats } from './slots.js';
import { multiplayer } from './multiplayer.js';
import { PodiumCrowd, PodiumLights, Glints, makeCup, trophyMetal } from './podiumfx.js';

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
   INTERNO: Stadio da calcio (all'aperto): prato rigato con la segnatura completa, porte con la rete, tribune a
   gradoni con sedili e scalinate, parapetto in vetro, coperture con travature, fascia LED e riflettori, torri
   faro a traliccio, due maxischermi, cartelloni LED che scorrono, panchine e tunnel gonfiabile dei giocatori
   ===================================================================== */
const STAND = { rows: 12, step: 2.2, rise: 1.25, edgeX: 60, edgeZN: -46, edgeZS: 36, roofIn: 6, roofY: 21.5 };
// Scalinate tra i settori (posizione lungo la fila): tribune lunghe (z), curva nord e tribuna sud (x)
const AISLES = { side: [-40, -26, -12, 2, 16, 30], north: [-56, -42, -28, -14, 0, 14, 28, 42, 56], south: [-54, -40, -26, -12, 12, 26, 40, 54] };
const TUNNEL_HW = 4.4; // mezza larghezza del tunnel degli spogliatoi (muri compresi)
const ROOF_T = 0.8;

function roundRectPath(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Luminanza approssimata di un colore 0xRRGGBB (0..1). */
const lum = (c) => (((c >> 16) & 255) * 0.299 + ((c >> 8) & 255) * 0.587 + (c & 255) * 0.114) / 255;

/** Ruota (prima inclinazione rx, poi direzione ry) e sposta una geometria: per oggetti orientati in diagonale. */
function placeGeo(geo, x, y, z, ry = 0, rx = 0) {
  if (rx) geo.rotateX(rx);
  if (ry) geo.rotateY(ry);
  geo.translate(x, y, z);
  return geo;
}

/** Quadrilatero da 4 vertici (in senso antiorario visto dal lato anteriore). */
function quadGeo(a, b, c, d) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.computeVertexNormals();
  return geo;
}

/** Testo su una tela grande quanto il pannello (niente lettere stirate), adattato alla larghezza. */
function stadiumSignTexture(text, w, h, color = '#ffffff', bg = 'rgba(16,22,40,0.96)') {
  const H = 128, W = Math.round((H * w) / h);
  return canvasTexture(W, H, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
    const label = tr(text);
    let px = 74;
    g.font = `700 ${px}px Oswald, Impact, sans-serif`;
    while (g.measureText(label).width > W * 0.9 && px > 20) { px -= 3; g.font = `700 ${px}px Oswald, Impact, sans-serif`; }
    g.fillText(label, W / 2, H / 2 + 3);
  });
}

/** Texture e materiali dello stadio, nei colori delle squadre. */
function stadiumMaterials(st) {
  const home = st.teams[0], away = st.teams[1] || st.teams[0];
  const seatTex = canvasTexture(64, 64, (g) => {
    g.clearRect(0, 0, 64, 64);
    g.fillStyle = '#ffffff'; roundRectPath(g, 9, 3, 46, 31, 9); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(11, 27, 42, 6);
    g.fillStyle = '#e6e6e6'; roundRectPath(g, 6, 36, 52, 9, 4); g.fill();
    g.fillStyle = '#6a6a6a'; g.fillRect(28, 45, 8, 19);
  });
  const netTex = canvasTexture(128, 128, (g) => {
    g.clearRect(0, 0, 128, 128);
    g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 3;
    for (let i = 0; i < 8; i++) {
      const p = i * 16 + 8;
      g.beginPath(); g.moveTo(p, 0); g.lineTo(p, 128); g.stroke();
      g.beginPath(); g.moveTo(0, p); g.lineTo(128, p); g.stroke();
    }
  });
  const trussTex = canvasTexture(256, 256, (g) => {
    g.fillStyle = '#c9cdd3'; g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#b8bdc4'; for (let y = 32; y < 256; y += 64) g.fillRect(0, y, 256, 6);
    g.strokeStyle = '#5d636c'; g.lineWidth = 9;
    g.beginPath(); g.moveTo(0, 18); g.lineTo(256, 18); g.moveTo(0, 238); g.lineTo(256, 238); g.stroke();
    g.lineWidth = 6;
    g.beginPath(); g.moveTo(0, 18); g.lineTo(128, 238); g.lineTo(256, 18); g.moveTo(0, 18); g.lineTo(0, 238); g.moveTo(128, 18); g.lineTo(128, 238); g.stroke();
  });
  const latticeTex = canvasTexture(64, 256, (g) => {
    g.clearRect(0, 0, 64, 256);
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 7, 256); g.fillRect(57, 0, 7, 256);
    for (let y = 0; y < 256; y += 64) g.fillRect(0, y, 64, 5);
    g.strokeStyle = '#ffffff'; g.lineWidth = 4;
    for (let y = 0; y < 256; y += 64) { g.beginPath(); g.moveTo(5, y + 3); g.lineTo(59, y + 61); g.moveTo(59, y + 3); g.lineTo(5, y + 61); g.stroke(); }
  });
  const lampTex = canvasTexture(256, 128, (g) => {
    g.fillStyle = '#16191e'; g.fillRect(0, 0, 256, 128);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 8; i++) {
      const x = 16 + i * 32, y = 16 + j * 32;
      const gr = g.createRadialGradient(x, y, 1, x, y, 14);
      gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.55, '#fff3d0'); gr.addColorStop(1, '#3a3428');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, 13, 0, Math.PI * 2); g.fill();
    }
  });
  // Cartelloni LED a bordo campo (scorrono): 6 pubblicità da 5 m in 30 m
  const ads = ['STREET FOR PARADISE', 'SFP SPORT', st.name.toUpperCase(), `${tr('FORZA')} ${home.name.toUpperCase()}`, 'SFP TV', away.name.toUpperCase()];
  const adBg = ['#0b2a5b', '#b3122a', '#123a2b', hexStr(home.c1), '#2b2b30', hexStr(away.c1)];
  const adTex = canvasTexture(2048, 64, (g, W, H) => {
    ads.forEach((a, i) => {
      const x0 = (i * W) / 6, cw = W / 6;
      g.fillStyle = adBg[i]; g.fillRect(x0, 0, cw, H);
      g.fillStyle = lum(parseInt(adBg[i].slice(1), 16)) > 0.6 ? '#111111' : '#ffffff';
      let px = 30;
      g.font = `700 ${px}px Oswald, Inter, sans-serif`;
      while (g.measureText(a).width > cw * 0.9 && px > 12) { px -= 2; g.font = `700 ${px}px Oswald, Inter, sans-serif`; }
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(a, x0 + cw / 2, H / 2 + 2);
    });
    g.fillStyle = 'rgba(0,0,0,0.3)';
    for (let x = 0; x < W; x += 4) g.fillRect(x, 0, 1, H);
    for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1);
  });
  // Fascia LED tra i due anelli delle tribune: colori di casa, nome della squadra e dello stadio
  const band = lum(home.c1) < 0.12 ? home.c2 : home.c1;
  const bandTex = canvasTexture(2048, 64, (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, W, 0);
    gr.addColorStop(0, hexStr(band)); gr.addColorStop(0.5, '#05070b'); gr.addColorStop(1, hexStr(band));
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.fillStyle = '#ffffff'; g.font = '700 34px Oswald, Inter, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const words = [home.name.toUpperCase(), '★', st.name.toUpperCase(), '★'];
    words.forEach((t, i) => g.fillText(t, ((i + 0.5) * W) / 4, H / 2 + 2));
    g.fillStyle = 'rgba(0,0,0,0.35)';
    for (let x = 0; x < W; x += 4) g.fillRect(x, 0, 1, H);
    for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1);
  });
  const c2 = lum(home.c2) > 0.92 ? 0xe9ebee : home.c2;
  return {
    seatTex, adTex, bandTex,
    concrete: std(0x8d9096, { roughness: 0.92 }),
    step: std(0xa9acb2, { roughness: 0.88 }),
    nosing: std(0xf2c230, { roughness: 0.6 }),
    back: std(0x7b7f86, { roughness: 0.9 }),
    seat1: new THREE.MeshStandardMaterial({ color: home.c1, map: seatTex, alphaTest: 0.5, roughness: 0.5 }),
    seat2: new THREE.MeshStandardMaterial({ color: c2, map: seatTex, alphaTest: 0.5, roughness: 0.5 }),
    glass: new THREE.MeshStandardMaterial({ color: 0xbfd8e6, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide }),
    steel: std(0x8a9098, { metalness: 0.7, roughness: 0.4 }),
    dark: std(0x23272d, { metalness: 0.5, roughness: 0.5 }),
    roof: new THREE.MeshStandardMaterial({ color: 0xdfe3e8, map: trussTex, roughness: 0.75, metalness: 0.2 }),
    ledRoof: new THREE.MeshStandardMaterial({ color: band, emissive: band, emissiveIntensity: 1.2, roughness: 0.4 }),
    roofLamp: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3da, emissiveIntensity: 2.6 }),
    lamps: new THREE.MeshStandardMaterial({ color: 0xffffff, map: lampTex, emissive: 0xffffff, emissiveMap: lampTex, emissiveIntensity: 2.2, roughness: 0.4 }),
    lattice: new THREE.MeshStandardMaterial({ color: 0x9aa1a9, map: latticeTex, alphaTest: 0.5, side: THREE.DoubleSide, metalness: 0.6, roughness: 0.45 }),
    white: std(0xffffff, { roughness: 0.35 }),
    net: new THREE.MeshStandardMaterial({ color: 0xffffff, map: netTex, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9 }),
    flag: std(home.c1, { roughness: 0.7, side: THREE.DoubleSide }),
    ads: new THREE.MeshStandardMaterial({ color: 0xffffff, map: adTex, emissive: 0xffffff, emissiveMap: adTex, emissiveIntensity: 0.55, roughness: 0.6 }),
    band: new THREE.MeshStandardMaterial({ color: 0xffffff, map: bandTex, emissive: 0xffffff, emissiveMap: bandTex, emissiveIntensity: 0.7, roughness: 0.5 }),
    perspex: new THREE.MeshStandardMaterial({ color: 0xcfe3f0, transparent: true, opacity: 0.3, roughness: 0.08, depthWrite: false, side: THREE.DoubleSide }),
    benchHome: std(home.c1, { roughness: 0.45 }),
    benchAway: std(away.c1, { roughness: 0.45 }),
    inflatable: std(home.c1, { roughness: 0.45, side: THREE.DoubleSide }),
    inflatable2: std(c2, { roughness: 0.4 }),
  };
}

/** Prato con le strisce del taglio (5 m) e un leggero motivo a scacchi, segnatura completa e aree tecniche. */
function stadiumGrass() {
  const W = 2048, H = 1400; // 120 × 82 m (x −60..60, z −46..36)
  return canvasTexture(W, H, (g) => {
    const ppm = W / 120;
    const X = (x) => ((x + 60) / 120) * W, Z = (z) => ((z + 46) / 82) * H;
    for (let i = 0; i < 24; i++) {
      for (let j = 0; j < 11; j++) {
        const base = i % 2 ? [62, 142, 64] : [52, 124, 54];
        const k = j % 2 ? 1.035 : 0.975;
        g.fillStyle = `rgb(${Math.round(base[0] * k)},${Math.round(base[1] * k)},${Math.round(base[2] * k)})`;
        g.fillRect(X(-60 + i * 5), Z(-46 + j * 8), 5 * ppm + 1, 8 * ppm + 1);
      }
    }
    for (let i = 0; i < 26000; i++) {
      g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.04)';
      g.fillRect(Math.random() * W, Math.random() * H, 2, 2);
    }
    g.strokeStyle = 'rgba(255,255,255,0.95)';
    g.fillStyle = 'rgba(255,255,255,0.95)';
    g.lineWidth = 3;
    const cz = -6;
    const arc = (x, z, r, a0, a1) => { g.beginPath(); g.arc(X(x), Z(z), r * ppm, a0, a1); g.stroke(); };
    const spot = (x, z) => { g.beginPath(); g.arc(X(x), Z(z), 0.2 * ppm, 0, Math.PI * 2); g.fill(); };
    const rect = (x0, z0, x1, z1) => g.strokeRect(X(Math.min(x0, x1)), Z(Math.min(z0, z1)), Math.abs(x1 - x0) * ppm, Math.abs(z1 - z0) * ppm);
    rect(-50, cz - 32, 50, cz + 32);
    g.beginPath(); g.moveTo(X(0), Z(cz - 32)); g.lineTo(X(0), Z(cz + 32)); g.stroke();
    arc(0, cz, 9.15, 0, Math.PI * 2);
    spot(0, cz);
    for (const s of [-1, 1]) {
      const gx = s * 50;
      rect(gx, cz - 20.16, gx - s * 16.5, cz + 20.16);
      rect(gx, cz - 9.16, gx - s * 5.5, cz + 9.16);
      spot(s * 39, cz);
      if (s > 0) arc(39, cz, 9.15, Math.PI - 0.927, Math.PI + 0.927);
      else arc(-39, cz, 9.15, -0.927, 0.927);
      // Archi d'angolo (1 m)
      if (s > 0) { arc(50, cz - 32, 1, Math.PI / 2, Math.PI); arc(50, cz + 32, 1, Math.PI, Math.PI * 1.5); }
      else { arc(-50, cz - 32, 1, 0, Math.PI / 2); arc(-50, cz + 32, 1, Math.PI * 1.5, Math.PI * 2); }
    }
    // Aree tecniche tratteggiate davanti alle panchine
    g.setLineDash([12, 9]);
    g.lineWidth = 2.5;
    for (const s of [-1, 1]) {
      const xa = s * 5.5, xb = s * 14.5;
      g.beginPath();
      g.moveTo(X(xa), Z(32.4)); g.lineTo(X(xa), Z(27)); g.lineTo(X(xb), Z(27)); g.lineTo(X(xb), Z(32.4));
      g.stroke();
    }
    g.setLineDash([]);
  });
}

export function buildStadium(I, ctx) {
  const w = 170, d = 124, h = 40;
  const st = ctx.stadium || { name: 'Stadio', teams: [{ name: 'Casa', c1: 0x2b62c4, c2: 0xffffff }, { name: 'Ospiti', c1: 0xd8202a, c2: 0xffffff }] };
  const home = st.teams[0];
  const rng = I.rng;
  const { rows, step, rise, edgeX, edgeZN, edgeZS, roofIn, roofY } = STAND;
  // Cielo (sfera con gradiente serale) e luci: ambiente, sole, 4 torri faro e 2 luci nel tunnel (sempre le stesse)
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

  const M = stadiumMaterials(st);
  const B = new Batch();
  // Tutti i collider nuovi dello stadio in un solo corpo statico composto
  const body = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: I.staticMaterial });
  const solid = (bw, bh, bd, x, y, z) => body.addShape(new CANNON.Box(new CANNON.Vec3(bw / 2, bh / 2, bd / 2)), new CANNON.Vec3(x, y, z));

  // Prato rigato fino ai cartelloni (120 × 82 m) e piazzale sotto le tribune
  const pitch = I.mesh(new THREE.PlaneGeometry(120, 82), new THREE.MeshStandardMaterial({ map: stadiumGrass(), roughness: 0.92 }), 0, 0.01, -5);
  pitch.rotation.x = -Math.PI / 2;
  const apron = I.mesh(new THREE.PlaneGeometry(w + 40, d + 40), std(0x5b5f64, { roughness: 1 }), 0, -0.02, -5);
  apron.rotation.x = -Math.PI / 2;

  // Porte: pali e traversa, telaio, rete (fondo, tetto e fianchi) che ferma anche il giocatore
  for (const s of [-1, 1]) {
    const gx = s * 50, cz = -6, hw = 3.66, gh = 2.44, depth = 2.0;
    for (const pz of [cz - hw - 0.06, cz + hw + 0.06]) {
      B.cyl(M.white, 0.06, 0.06, gh, 12, gx, gh / 2, pz);
      solid(0.14, gh, 0.14, gx, gh / 2, pz);
      B.cyl(M.steel, 0.025, 0.025, gh, 6, gx + s * depth, gh / 2, pz);
      B.cyl(M.steel, 0.025, 0.025, depth, 6, gx + s * depth / 2, gh - 0.02, pz, 0, 0, Math.PI / 2);
    }
    B.cyl(M.white, 0.06, 0.06, 2 * hw + 0.24, 12, gx, gh, cz, Math.PI / 2, 0, 0);
    B.cyl(M.steel, 0.025, 0.025, 2 * hw, 6, gx + s * depth, gh - 0.03, cz, Math.PI / 2, 0, 0);
    B.add(M.net, new THREE.PlaneGeometry(2 * hw, gh), gx + s * depth, gh / 2, cz, 0, Math.PI / 2, 0, [2 * hw, gh]);
    B.add(M.net, new THREE.PlaneGeometry(depth, 2 * hw), gx + s * depth / 2, gh, cz, -Math.PI / 2, 0, 0, [depth, 2 * hw]);
    for (const pz of [cz - hw, cz + hw]) B.add(M.net, new THREE.PlaneGeometry(depth, gh), gx + s * depth / 2, gh / 2, pz, 0, 0, 0, [depth, gh]);
    solid(0.1, gh, 2 * hw + 0.2, gx + s * (depth + 0.05), gh / 2, cz);
    for (const pz of [cz - hw - 0.05, cz + hw + 0.05]) solid(depth, gh, 0.1, gx + s * depth / 2, gh / 2, pz);
  }
  // Bandierine del calcio d'angolo
  for (const fx of [-50, 50]) for (const fz of [-38, 26]) {
    B.cyl(M.white, 0.022, 0.022, 1.6, 6, fx, 0.8, fz);
    B.add(M.flag, new THREE.PlaneGeometry(0.45, 0.32), fx - Math.sign(fx) * 0.24, 1.42, fz);
  }

  // Tribune a gradoni sui 4 lati: sedili (strisce di schienali nei colori di casa), scalinate con i bordi gialli,
  // pubblico (non sulle scalinate) e, a sud, il tunnel degli spogliatoi che passa sotto le file più alte
  const spots = [];
  const nearAisle = (v, list) => list.some((a) => Math.abs(v - a) < 0.75);
  const segments = (a, b, list, gaps = []) => {
    const cuts = [...list.map((c) => [c - 0.6, c + 0.6]), ...gaps].filter(([u, v]) => v > a && u < b).sort((p, q) => p[0] - q[0]);
    const out = [];
    let cur = a;
    for (const [u, v] of cuts) { if (u > cur + 0.3) out.push([cur, u]); cur = Math.max(cur, v); }
    if (b > cur + 0.3) out.push([cur, b]);
    return out;
  };
  for (const s of [-1, 1]) for (let r = 0; r < rows; r++) {
    // Tribune lunghe (ovest/est), girano anche negli angoli
    const y = (r + 1) * rise;
    const xc = s * (edgeX + r * step + step / 2);
    const z0 = edgeZN - (r + 1) * step, z1 = edgeZS + (r + 1) * step;
    B.box(M.concrete, step, y, z1 - z0, xc, y / 2, (z0 + z1) / 2);
    const seat = r < 6 ? M.seat1 : M.seat2;
    for (const [a, b] of segments(z0 + 0.4, z1 - 0.4, AISLES.side)) {
      B.add(seat, new THREE.PlaneGeometry(b - a, 0.75), xc + s * 0.35, y + 0.375, (a + b) / 2, 0, s > 0 ? -Math.PI / 2 : Math.PI / 2, 0, [(b - a) / 0.55, 1]);
    }
    for (const az of AISLES.side) {
      B.box(M.step, step / 2, rise / 2, 1.2, xc + (s * step) / 4, y + rise / 4, az);
      B.box(M.nosing, 0.06, 0.025, 1.2, xc - s * (step / 2 - 0.03), y + 0.012, az);
      B.box(M.nosing, 0.06, 0.025, 1.2, xc + s * 0.03, y + rise / 2 + 0.012, az);
    }
    for (let z = edgeZN + 2; z < edgeZS - 2; z += 1.0) {
      const zz = z + rng() * 0.3;
      if (rng() < 0.86 && !nearAisle(zz, AISLES.side)) spots.push({ x: xc, y: y + 0.1, z: zz, ry: s > 0 ? -Math.PI / 2 : Math.PI / 2 });
    }
  }
  for (const s of [-1, 1]) for (let r = 0; r < rows; r++) {
    // Curva nord (s = −1) e tribuna sud con il tunnel (s = +1)
    const y = (r + 1) * rise;
    const zc = s < 0 ? edgeZN - r * step - step / 2 : edgeZS + r * step + step / 2;
    const half = edgeX + r * step;
    const aisles = s < 0 ? AISLES.north : AISLES.south;
    const open = s > 0 && y < 4.8; // le prime file lasciano il tunnel scoperto, le altre ci passano sopra
    if (s > 0) {
      for (const sx of [-1, 1]) B.box(M.concrete, half - TUNNEL_HW, y, step, sx * (TUNNEL_HW + (half - TUNNEL_HW) / 2), y / 2, zc);
      if (!open) B.box(M.concrete, 2 * TUNNEL_HW, y - 4.6, step, 0, 4.6 + (y - 4.6) / 2, zc);
    } else B.box(M.concrete, 2 * half, y, step, 0, y / 2, zc);
    const seat = r < 6 ? M.seat1 : M.seat2;
    const gaps = open ? [[-TUNNEL_HW - 0.1, TUNNEL_HW + 0.1]] : [];
    for (const [a, b] of segments(-half + 0.4, half - 0.4, aisles, gaps)) {
      B.add(seat, new THREE.PlaneGeometry(b - a, 0.75), (a + b) / 2, y + 0.375, zc + s * 0.35, 0, s < 0 ? 0 : Math.PI, 0, [(b - a) / 0.55, 1]);
    }
    for (const ax of aisles) {
      if (Math.abs(ax) > half - 0.6) continue;
      B.box(M.step, 1.2, rise / 2, step / 2, ax, y + rise / 4, zc + (s * step) / 4);
      B.box(M.nosing, 1.2, 0.025, 0.06, ax, y + 0.012, zc - s * (step / 2 - 0.03));
      B.box(M.nosing, 1.2, 0.025, 0.06, ax, y + rise / 2 + 0.012, zc + s * 0.03);
    }
    for (let x = -half + 2; x < half - 2; x += 1.0) {
      const xx = x + rng() * 0.3;
      if (open && Math.abs(xx) < TUNNEL_HW + 0.6) continue;
      if (rng() < 0.86 && !nearAisle(xx, aisles)) spots.push({ x: xx, y: y + 0.1, z: zc, ry: s < 0 ? 0 : Math.PI });
    }
  }
  // Parapetto in vetro con corrimano davanti alla prima fila
  const glassY = rise + 0.425;
  for (const s of [-1, 1]) {
    B.add(M.glass, new THREE.PlaneGeometry(edgeZS - edgeZN, 0.85), s * (edgeX + 0.07), glassY, (edgeZN + edgeZS) / 2, 0, Math.PI / 2, 0);
    B.cyl(M.steel, 0.035, 0.035, edgeZS - edgeZN, 6, s * (edgeX + 0.07), rise + 0.87, (edgeZN + edgeZS) / 2, Math.PI / 2, 0, 0);
  }
  B.add(M.glass, new THREE.PlaneGeometry(2 * edgeX, 0.85), 0, glassY, edgeZN - 0.07);
  B.cyl(M.steel, 0.035, 0.035, 2 * edgeX, 6, 0, rise + 0.87, edgeZN - 0.07, 0, 0, Math.PI / 2);
  for (const sx of [-1, 1]) {
    const len = edgeX - TUNNEL_HW, cx = sx * (TUNNEL_HW + len / 2);
    B.add(M.glass, new THREE.PlaneGeometry(len, 0.85), cx, glassY, edgeZS + 0.07);
    B.cyl(M.steel, 0.035, 0.035, len, 6, cx, rise + 0.87, edgeZS + 0.07, 0, 0, Math.PI / 2);
  }
  // Fascia LED tra il primo e il secondo anello (alzata della 7ª fila)
  const bandY = 6.5 * rise, bandH = 1.1, rIn = 6 * step;
  for (const s of [-1, 1]) {
    const len = edgeZS - edgeZN + 2 * rIn;
    B.add(M.band, new THREE.PlaneGeometry(len, bandH), s * (edgeX + rIn - 0.03), bandY, (edgeZN + edgeZS) / 2, 0, s > 0 ? -Math.PI / 2 : Math.PI / 2, 0, [len / 24, 1]);
  }
  for (const s of [-1, 1]) {
    const len = 2 * (edgeX + rIn);
    B.add(M.band, new THREE.PlaneGeometry(len, bandH), 0, bandY, s < 0 ? edgeZN - rIn + 0.03 : edgeZS + rIn - 0.03, 0, s < 0 ? 0 : Math.PI, 0, [len / 24, 1]);
  }
  // Muri di fondo e coperture con travature, fascia LED sul bordo e riflettori sotto la gronda
  const outer = rows * step; // profondità delle tribune
  const wallH = roofY - ROOF_T / 2 - rows * rise, wallY = rows * rise + wallH / 2;
  const zA = edgeZN - outer, zB = edgeZS + outer;
  for (const s of [-1, 1]) {
    B.box(M.back, 0.4, wallH, zB - zA, s * (edgeX + outer + 0.2), wallY, (zA + zB) / 2);
    const x0 = edgeX + roofIn, x1 = edgeX + outer + 1;
    B.box(M.roof, x1 - x0, ROOF_T, zB - zA + 2, s * (x0 + x1) / 2, roofY, (zA + zB) / 2, 0, [(x1 - x0) / 6, (zB - zA + 2) / 6]);
    const ez0 = edgeZN - roofIn, ez1 = edgeZS + roofIn;
    B.box(M.ledRoof, 0.3, 1.2, ez1 - ez0, s * (x0 - 0.15), roofY - 0.2, (ez0 + ez1) / 2);
    for (let z = ez0 + 3; z < ez1 - 2; z += 7) B.box(M.roofLamp, 0.7, 0.3, 1.3, s * (x0 + 1.4), roofY - ROOF_T / 2 - 0.15, z);
  }
  for (const s of [-1, 1]) {
    const zIn = s < 0 ? edgeZN - roofIn : edgeZS + roofIn, zOut = s < 0 ? zA - 1 : zB + 1;
    const xr = edgeX + roofIn;
    B.box(M.back, 2 * (edgeX + outer + 0.4), wallH, 0.4, 0, wallY, s < 0 ? zA - 0.2 : zB + 0.2);
    B.box(M.roof, 2 * xr, ROOF_T, Math.abs(zOut - zIn), 0, roofY, (zIn + zOut) / 2, 0, [(2 * xr) / 6, Math.abs(zOut - zIn) / 6]);
    B.box(M.ledRoof, 2 * xr + 0.3, 1.2, 0.3, 0, roofY - 0.2, zIn - s * 0.15);
    for (let x = -xr + 3; x < xr - 2; x += 7) B.box(M.roofLamp, 1.3, 0.3, 0.7, x, roofY - ROOF_T / 2 - 0.15, zIn + s * 1.4);
  }
  // Torri faro a traliccio negli angoli con la griglia di lampade (le 4 luci di sempre)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const tx = sx * (edgeX + outer + 6), tz = sz < 0 ? zA - 6 : zB + 6;
    const mast = new THREE.CylinderGeometry(0.75, 1.7, 42, 4, 1, true);
    mast.rotateY(Math.PI / 4);
    B.add(M.lattice, mast, tx, 21, tz, 0, 0, 0, [4, 10]);
    B.box(M.steel, 0.3, 42, 0.3, tx, 21, tz);
    const yaw = Math.atan2(-tx, -5 - tz);
    B.add(M.dark, placeGeo(new THREE.BoxGeometry(10.4, 6.2, 0.6), tx, 43.5, tz, yaw, 0.35));
    B.add(M.lamps, placeGeo(new THREE.PlaneGeometry(9.8, 5.6).translate(0, 0, 0.31), tx, 43.5, tz, yaw, 0.35));
    B.add(M.steel, placeGeo(new THREE.BoxGeometry(10.8, 0.15, 2.4), tx, 40, tz, yaw));
    const l = new THREE.PointLight(0xfff6e8, 900, 220, 1.6);
    l.position.set(tx * 0.8, 38, tz * 0.8);
    I.group.add(l);
  }
  // Cartelloni LED a bordo campo (scorrono) che chiudono il campo, con l'apertura del tunnel a sud
  const board = (len, x, z, alongZ) => {
    if (alongZ) B.box(M.ads, 0.3, 1.1, len, x, 0.55, z, 0, [len / 30, 1]);
    else B.box(M.ads, len, 1.1, 0.3, x, 0.55, z, 0, [len / 30, 1]);
    solid(alongZ ? 0.3 : len, 1.1, alongZ ? len : 0.3, x, 0.55, z);
  };
  board(2 * edgeX, 0, edgeZN + 0.2, false);
  board(edgeZS - edgeZN, -edgeX + 0.2, (edgeZN + edgeZS) / 2, true);
  board(edgeZS - edgeZN, edgeX - 0.2, (edgeZN + edgeZS) / 2, true);
  for (const sx of [-1, 1]) board(edgeX - TUNNEL_HW, sx * (TUNNEL_HW + (edgeX - TUNNEL_HW) / 2), edgeZS - 0.2, false);
  I.animators.push((t) => {
    M.adTex.offset.x = (t * 0.035) % 1;
    M.bandTex.offset.x = (-t * 0.02) % 1;
  });
  // Panchine delle due squadre (casa a ovest del tunnel, ospiti a est) con guscio trasparente
  const dugout = (xc, seatMat) => {
    const z0 = 32.4, z1 = edgeZS - 0.36, dz = z1 - z0, zc = (z0 + z1) / 2, wd = 7;
    B.box(M.step, wd, 0.12, dz, xc, 0.06, zc);
    B.box(M.step, wd, 0.3, dz / 2, xc, 0.27, zc + dz / 4);
    for (let row = 0; row < 2; row++) for (let i = 0; i < 9; i++) {
      const x = xc - wd / 2 + 0.55 + (i * (wd - 1.1)) / 8;
      const base = row ? 0.42 : 0.12;
      const zz = row ? z1 - 0.55 : z0 + dz * 0.38;
      B.box(seatMat, 0.48, 0.08, 0.44, x, base + 0.42, zz);
      B.box(seatMat, 0.48, 0.55, 0.07, x, base + 0.75, zz + 0.24);
      B.box(M.dark, 0.06, 0.4, 0.06, x, base + 0.2, zz);
    }
    B.box(M.dark, wd, 2.3, 0.08, xc, 1.15, z1 - 0.04);
    for (const sx of [-1, 1]) {
      const ex = xc + (sx * wd) / 2;
      B.box(M.steel, 0.07, 2.3, 0.07, ex, 1.15, z1 - 0.1);
      B.box(M.steel, 0.07, 1.7, 0.07, ex, 0.85, z0 + 0.05);
      B.add(M.perspex, quadGeo([ex, 0.1, z1], [ex, 0.1, z0], [ex, 1.7, z0], [ex, 2.3, z1]));
    }
    B.add(M.perspex, quadGeo([xc - wd / 2, 2.3, z1], [xc + wd / 2, 2.3, z1], [xc + wd / 2, 1.7, z0], [xc - wd / 2, 1.7, z0]));
    B.box(M.steel, wd, 0.06, 0.06, xc, 1.7, z0 + 0.05);
    solid(wd, 2.3, dz, xc, 1.15, zc);
  };
  dugout(-10, M.benchHome);
  dugout(10, M.benchAway);
  // Tunnel gonfiabile dei giocatori, dall'uscita degli spogliatoi verso il campo
  const tubeLen = 4.1, tubeZ = edgeZS - tubeLen / 2;
  const tube = new THREE.CylinderGeometry(3.3, 3.3, tubeLen, 22, 1, true, -Math.PI / 2, Math.PI);
  tube.rotateX(-Math.PI / 2);
  tube.scale(1, 0.85, 1);
  B.add(M.inflatable, tube, 0, 0, tubeZ);
  for (let k = 0; k < 4; k++) {
    const ring = new THREE.TorusGeometry(3.3, 0.17, 8, 22, Math.PI);
    ring.scale(1, 0.85, 1);
    B.add(M.inflatable2, ring, 0, 0, edgeZS - tubeLen + 0.15 + k * ((tubeLen - 0.3) / 3));
  }
  for (const sx of [-1, 1]) solid(0.3, 2.6, tubeLen, sx * 3.35, 1.3, tubeZ);
  // Tunnel degli spogliatoi: muri, soletta, architrave con il nome dello stadio, luci e uscita
  const tunnelMat = std(0x55595f, { roughness: 0.8 });
  for (const sx of [-1, 1]) I.box(0.4, 4.4, d / 2 - edgeZS, tunnelMat, sx * 4.2, 2.2, (edgeZS + d / 2) / 2, { wall: true });
  B.box(tunnelMat, 2 * TUNNEL_HW, 0.4, d / 2 - edgeZS, 0, 4.4, (edgeZS + d / 2) / 2);
  B.box(M.concrete, 2 * TUNNEL_HW, 1.6, 0.5, 0, 5.4, edgeZS + 0.25);
  I.mesh(new THREE.PlaneGeometry(8.4, 1.3), new THREE.MeshBasicMaterial({ map: stadiumSignTexture(st.name.toUpperCase(), 8.4, 1.3), toneMapped: false }), 0, 5.4, edgeZS - 0.02, Math.PI);
  I.light(0, 3.6, d / 2 - 8, 0xfff2dd, 14, { fixture: 'panel', distance: 18 });
  I.light(0, 3.6, edgeZS + 8, 0xfff2dd, 14, { fixture: 'panel', distance: 18 });
  // Postazione TV sul tetto del tunnel (dove le prime file sono aperte): pedana, parapetti in vetro,
  // due telecamere su colonna con gli operatori (fuori dalla portata del giocatore: niente collider)
  const deckY = 4.6, deckZ0 = edgeZS + 0.5, deckZ1 = edgeZS + 3 * step, deckL = deckZ1 - deckZ0, deckZc = (deckZ0 + deckZ1) / 2;
  B.box(M.dark, 2 * TUNNEL_HW - 0.1, 0.06, deckL, 0, deckY + 0.03, deckZc);
  for (const sx of [-1, 1]) {
    B.add(M.glass, new THREE.PlaneGeometry(deckL, 0.95), sx * (TUNNEL_HW - 0.08), deckY + 0.52, deckZc, 0, Math.PI / 2, 0);
    B.cyl(M.steel, 0.035, 0.035, deckL, 6, sx * (TUNNEL_HW - 0.08), deckY + 1.0, deckZc, Math.PI / 2, 0, 0);
  }
  for (const sx of [-1, 1]) {
    const cx = sx * 2.2, cz = edgeZS + 2.0;
    B.cyl(M.dark, 0.34, 0.38, 0.14, 14, cx, deckY + 0.13, cz);
    B.cyl(M.steel, 0.06, 0.08, 1.15, 8, cx, deckY + 0.78, cz);
    B.box(M.dark, 0.34, 0.36, 0.62, cx, deckY + 1.5, cz);
    B.cyl(M.dark, 0.12, 0.1, 0.42, 14, cx, deckY + 1.52, cz - 0.5, Math.PI / 2, 0, 0);
    B.cyl(M.glass, 0.085, 0.085, 0.02, 14, cx, deckY + 1.52, cz - 0.72, Math.PI / 2, 0, 0);
    B.box(M.steel, 0.24, 0.17, 0.12, cx, deckY + 1.75, cz + 0.24);
    B.box(M.steel, 0.5, 0.03, 0.03, cx, deckY + 1.32, cz + 0.42);
    const op = makePerson({ ...randomLook(), shirt: 0x1d1d22, pants: 0x2a2a2e, shoes: 0x111111, sleeves: 'long', cap: 0x1d1d22, glasses: null, height: 1.74 });
    op.position.set(cx + sx * 0.1, deckY + 0.06, cz + 0.85);
    op.rotation.y = Math.PI;
    op.traverse((m) => { if (m.isMesh) m.castShadow = true; });
    I.group.add(op);
    const opAnim = new HumanAnimator(op);
    const ph = sx * 1.7;
    I.animators.push((t, dt) => opAnim.update(dt, { speed: 0, look: Math.sin(t * 0.3 + ph) * 0.25 }));
  }
  exitDoor(I, d, tunnelMat);
  // Pubblico
  I.stadiumCrowd = crowd(I, spots, [home.c1, home.c2, home.c1, 0x2a2a2e, 0xd8d8d8, (st.teams[1] || home).c1], 1.15);

  // Maxischermi appesi alle coperture nord e sud (stessa immagine: punteggio e messaggi)
  const sbCanvas = document.createElement('canvas');
  sbCanvas.width = 1024; sbCanvas.height = 384;
  const sbTex = new THREE.CanvasTexture(sbCanvas);
  sbTex.colorSpace = THREE.SRGBColorSpace;
  sbTex.anisotropy = 4;
  const away = st.teams[1] || home;
  const drawBoard = (title, sub) => {
    const g = sbCanvas.getContext('2d');
    g.fillStyle = '#04060a'; g.fillRect(0, 0, 1024, 384);
    g.fillStyle = hexStr(home.c1); g.fillRect(0, 0, 1024, 16);
    g.fillStyle = hexStr(away.c1); g.fillRect(0, 368, 1024, 16);
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    const fit = (txt, px, weight, fam, maxW) => {
      g.font = `${weight} ${px}px ${fam}`;
      while (g.measureText(txt).width > maxW && px > 18) { px -= 2; g.font = `${weight} ${px}px ${fam}`; }
    };
    g.fillStyle = '#ffd24a'; fit(title, 70, 700, 'Oswald, Inter, sans-serif', 960);
    g.fillText(title, 512, 160);
    g.fillStyle = '#ffffff'; fit(sub, 46, 500, 'Inter, sans-serif', 940);
    g.fillText(sub, 512, 262);
    g.fillStyle = 'rgba(0,0,0,0.3)';
    for (let x = 0; x < 1024; x += 4) g.fillRect(x, 0, 1, 384);
    for (let y = 0; y < 384; y += 4) g.fillRect(0, y, 1024, 1);
    sbTex.needsUpdate = true;
  };
  drawBoard(st.name.toUpperCase(), tr('Benvenuti allo stadio'));
  const screenMat = new THREE.MeshBasicMaterial({ map: sbTex, toneMapped: false });
  for (const s of [-1, 1]) {
    const z = s < 0 ? edgeZN - roofIn + 0.7 : edgeZS + roofIn - 0.7;
    const sy = roofY - ROOF_T / 2 - 4.15;
    I.mesh(new THREE.PlaneGeometry(20, 7.5), screenMat, 0, sy, z, s < 0 ? 0 : Math.PI);
    B.box(M.dark, 20.8, 8.3, 0.4, 0, sy, z + s * 0.32); // telaio dietro lo schermo
  }
  I.scoreboard = drawBoard;

  // Unione delle geometrie (poche draw call) e corpo fisico composto
  for (const [m, geo] of B.merge()) {
    const mesh = new THREE.Mesh(geo, m);
    mesh.receiveShadow = !m.transparent;
    I.group.add(mesh);
  }
  const o = I.toWorld(0, 0, 0);
  body.position.set(o.x, o.y, o.z);
  I.physics.addBody(body);
  I.bodies.push(body);

  // Segreteria tornei nel tunnel e podio sul prato (lontano dalle panchine)
  I.box(2.4, 1.0, 0.7, std(0x1d3557), 2.6, 0.5, d / 2 - 9, { solid: true });
  I.npc({ shirt: 0xf0b43c, pants: 0x1d1d22 }, 3.2, d / 2 - 9.8, -Math.PI / 2);
  I.sign('SEGRETERIA TORNEI', '#ffd24a', 2.6, 0.4, 3.9, 2.6, d / 2 - 9, -Math.PI / 2, 'rgba(16,22,40,0.95)');
  I.interact(1.2, d / 2 - 9, 'segreteria tornei di calcio', 'sportsdesk', {}, 1.8);
  I.sportsReturn = { ...I.toWorld(0, 0, d / 2 - 12), facing: Math.PI };
  buildPodium(I, 24, 29);
  I.tvSet = { from: { x: 0, z: edgeZS + 4 }, line: { x: 0, z: 22 }, axis: 'x', spacing: 1.1, cam: { x: 0, z: 34 }, orbit: { r: 28, y: 16, dy: 1.75 } };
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
  // Nastro di raso (riflesso «sheen») che scende dal collo e converge sulla medaglia
  const ribbon = new THREE.MeshPhysicalMaterial({ color: 0x1d4ea0, roughness: 0.5, sheen: 1, sheenRoughness: 0.3, sheenColor: new THREE.Color(0x9ec0ff) });
  for (const s of [-1, 1]) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.25, 0.01), ribbon);
    r.position.set(s * 0.055, 0.39, 0.13);
    r.rotation.z = -s * 0.28;
    g.add(r);
  }
  // Disco di metallo vero (riflette l'ambiente e le luci del podio) con bordo rialzato e occhiello
  const metal = trophyMetal(place);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.01, 32), metal);
  disc.rotation.x = Math.PI / 2;
  disc.position.set(0, 0.26, 0.15);
  g.add(disc);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.054, 0.0045, 8, 40), metal);
  rim.position.copy(disc.position);
  g.add(rim);
  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0028, 6, 16), metal);
  loop.position.set(0, 0.322, 0.15);
  g.add(loop);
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
/** Colore della cuffia per corsia (0-9). */
export const SWIM_CAPS = [0xd8202a, 0x2b62c4, 0xf0c020, 0x3fa34d, 0xffffff, 0x111111, 0xff7a1a, 0x9b4dca, 0x16b6a8, 0xe84a8a];
/** Ordine in cui si assegnano le corsie libere: prima le centrali. */
export const LANE_ORDER = [4, 5, 3, 6, 2, 7, 1, 8, 0, 9];

/** Nuotatore: costume, cuffia della corsia e occhialini, dentro un contenitore (posizione e verso in vasca). */
export function makeSwimmer(base, lane, me = false) {
  const look = { ...base, shirt: base.skin, sleeves: 'short', pants: me ? 0x111a33 : [0x111a33, 0x1d1d22, 0x7a1e2e, 0x0b4a2a][lane % 4], shoes: base.skin, cap: null, glasses: null, hairStyle: 'buzz', beard: false };
  const person = makePerson(look);
  person.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  // Cuffia da nuoto colorata (una per corsia) e occhialini
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.128, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), std(SWIM_CAPS[lane % 10], { roughness: 0.35 }));
  cap.position.set(0, 0.1, -0.005);
  cap.scale.set(1.04, 1.1, 1.08);
  person.userData.head.add(cap);
  const goggles = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.035, 0.03), std(0x111111, { roughness: 0.2, metalness: 0.5 }));
  goggles.position.set(0, 0.09, 0.115);
  person.userData.head.add(goggles);
  const cont = new THREE.Group();
  cont.add(person);
  return { person, cont, u: person.userData };
}

/** Bracciata a stile libero (gambe a battuta, respirazione ogni 3 bracciate) nella fase `phase`. */
export function swimStroke(u, phase) {
  u.armL.rotation.x = -phase;
  u.armR.rotation.x = -phase - Math.PI;
  u.armL.rotation.z = -0.12; u.armR.rotation.z = 0.12;
  u.foreArmL.rotation.x = -0.2; u.foreArmR.rotation.x = -0.2;
  u.legL.rotation.x = Math.sin(phase * 3) * 0.28;
  u.legR.rotation.x = -Math.sin(phase * 3) * 0.28;
  u.shinL.rotation.x = 0.1; u.shinR.rotation.x = 0.1;
  u.head.rotation.y = Math.max(0, Math.sin(phase / 1.5)) * 0.9 - 0.1;
}

/** Posizione in vasca dai metri percorsi (0-50): andata verso −Z, virata, ritorno verso +Z. */
export function swimSpot(P, p) {
  const L = P.z0 - P.z1;
  return p > L ? { z: P.z1 + Math.min(L, p - L), dir: 1 } : { z: P.z0 - Math.max(0, p), dir: -1 };
}

/** Corsie occupate dagli amici che nuotano nella stessa piscina. */
export function friendLanes(game) {
  const lanes = new Set();
  for (const f of friendsHere(game)) if (f.s.sg && f.s.sg.k === 'sw') lanes.add(f.s.sg.l);
  return lanes;
}

/**
 * true se l'amico `f` (con il suo `sg`) ha la precedenza su di te per lo stesso posto di gara: chi è in sfida vince
 * su chi si allena o fa il torneo da solo; a parità decide l'ordine della stanza (l'host, poi gli ospiti).
 */
function yieldsTo(f, inDuel) {
  const du = !!f.s.sg.du;
  if (du !== inDuel) return du;
  return beats(f.id, multiplayer.selfId);
}

export class SwimRace extends SceneBase {
  /**
   * lane = corsia del giocatore; avoid = corsie degli amici che stanno nuotando (lì niente bot); duel = DuelService
   * della sfida in corso: solo tu e l'amico (nella corsia rivalLane), partenza quando siete pronti tutti e due,
   * tempi scambiati e classifica uguale per entrambi.
   */
  constructor(game, interior, { skill, names, lane = 4, avoid = [], duel = null, rivalLane = 5 }) {
    super(game, interior);
    const P = interior.pool;
    this.P = P;
    this.skill = skill;
    this.duel = duel;
    this.phase = 'ready';
    this.count = 0;
    this.lastTap = -1;
    this.pace = 0;
    this.taps = 0;
    this.escT = 0;
    this.flashT = 0;
    this.ready = false;
    this.lanesT = 0;
    this.swimmers = [];
    const busy = new Set(avoid);
    let k = 0;
    for (let ln = 0; ln < 10; ln++) {
      const me = ln === lane;
      if (!me && (duel || busy.has(ln))) continue; // corsia di un amico o sfida a due: niente bot
      const base = me ? playerLook(game) : { ...randomLook(), height: 1.68 + Math.random() * 0.22 };
      const m = makeSwimmer(base, ln, me);
      this.root.add(m.cont);
      const sw = {
        lane: ln, me, name: me ? (game.character.name || 'Tu') : (names[k++] || '—'), person: m.person, cont: m.cont, x: P.lanesX[ln], z: P.z0 + 0.45, y: 0.55, dir: -1, state: 'block',
        speed: 0, base: me ? 0 : 2.0 + skill * 1.25 + rand(-0.12, 0.12), phase: rand(0, 6), t: 0, time: null, legs: 0,
        u: m.u,
      };
      this.swimmers.push(sw);
      this.placeSwimmer(sw);
    }
    this.me = this.swimmers.find((s) => s.me);
    // Sfida: l'amico nuota nella sua corsia (lo disegna SportsFriends dal suo stato): qui servono metri e tempo
    this.rival = duel ? { lane: rivalLane, remote: true, me: false, name: duel.rivalName, time: null } : null;
    // Giudice di gara a bordo vasca
    this.judge = this.person({ shirt: 0xffffff, pants: 0x1d2a44, shoes: 0xffffff, sex: Math.random() < 0.5 ? 'm' : 'f' }, P.judge.x, P.judge.z, -Math.PI / 2);
    // Il giocatore è sostituito dal nuotatore con il suo aspetto
    game.player.setPhysicsEnabled(false);
    game.player.setPose('hidden', this.W(this.me.x, 0, P.z0 + 2), Math.PI);
    this.sendState();
    this.drawHud();
    this.setCamera(this.W(this.me.x + 7, 4.2, P.z0 + 5), this.W(this.me.x - 2, 0.3, P.z0 - 4), true);
  }

  /** Tutti i nuotatori della classifica (in sfida anche l'amico). */
  all() {
    return this.rival ? [...this.swimmers, this.rival] : this.swimmers;
  }

  placeSwimmer(sw) {
    sw.cont.position.set(sw.x, sw.y, sw.z);
    sw.cont.rotation.set(0, sw.dir < 0 ? Math.PI : 0, 0);
  }

  onKey(e) {
    if (this.duel && e.code === 'Escape') {
      // Sfida: ESC due volte = ritiro (vince l'amico)
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat || this.completed) return;
      if (this.escT > 0) { this.quitDuel(); return; }
      this.escT = 2;
      this.flash = tr('Premi di nuovo ESC per ritirarti');
      this.flashT = 1.8;
      this.drawHud();
      return;
    }
    if (e.code !== 'Space' && e.code !== 'Enter') return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat || e.code !== 'Space') return;
    this.tap();
  }

  /** SPAZIO o tocco sullo schermo: pronto sul blocco, poi bracciate. */
  tap() {
    if (this.phase === 'ready') { this.setReady(); return; }
    if (this.phase !== 'race' || this.me.time != null) return;
    const now = this.t;
    if (this.lastTap >= 0) {
      const inst = 1 / Math.max(0.06, now - this.lastTap);
      this.pace += (Math.min(12, inst) - this.pace) * 0.35;
    } else this.pace = 3;
    this.lastTap = now;
    this.taps++;
  }

  /** Pronto sul blocco: da solo parte il conto alla rovescia, in sfida si aspetta anche l'amico. */
  setReady() {
    if (this.ready) return;
    this.ready = true;
    if (this.duel) this.duel.ready();
    else { this.phase = 'count'; this.count = 0; }
    this.drawHud();
  }

  quitDuel() {
    if (this.completed) return;
    this.completed = true;
    this.duel.forfeit();
    this.finish({ duel: { quit: true } });
  }

  drawHud() {
    const all = this.all();
    const order = [...all].sort((a, b) => this.progress(b) - this.progress(a));
    const rows = all.map((s) => {
      const p = clamp(this.progress(s) / 50, 0, 1);
      const pos = order.indexOf(s) + 1;
      const right = s.time != null ? (Number.isFinite(s.time) ? `${s.time.toFixed(2)} s` : tr('ritirato')) : `${pos}°`;
      return `<div class="sw-row ${s.me ? 'me' : ''}${s.remote ? ' rival' : ''}"><span>${s.lane + 1}</span><i><u style="width:${(p * 100).toFixed(1)}%"></u></i><b>${right}</b></div>`;
    }).join('');
    let msg = '';
    if (this.phase === 'ready') {
      msg = this.ready && this.duel
        ? `<div class="sp-big wait">${tr('In attesa dell\'avversario…')}</div>`
        : `<div class="sp-big">${tr('Premi SPAZIO quando sei pronto')}</div>`;
    } else if (this.phase === 'count') msg = `<div class="sp-big count">${esc(this.countLabel || '')}</div>`;
    else if (this.phase === 'end' && this.duel && this.rival.time == null) msg = `<div class="sp-msg">${tr('In attesa dell\'avversario…')}</div>`;
    const meter = this.phase === 'race' && this.me.time == null
      ? `<div class="sp-meter"><span>${tr('Premi SPAZIO velocemente!')}</span><i><u style="width:${clamp(this.me.speed / 3.35, 0, 1) * 100}%"></u></i><b>${this.me.speed.toFixed(1)} m/s</b></div>` : '';
    const vs = this.duel ? ` · ⚔️ <em data-notr>${esc(this.duel.rivalName)}</em>` : '';
    const flash = this.flashT > 0 && this.flash ? `<div class="sp-msg">${esc(this.flash)}</div>` : '';
    const help = this.duel && !this.completed ? `<div class="tv-skip">${tr('ESC ×2 = ritirati')}</div>` : '';
    this.hud(`<div class="sp-title">${tr('50 m stile libero')} · ${tr('Corsia')} ${this.me.lane + 1}${vs}${this.phase === 'race' || this.phase === 'end' ? ` · ${Math.max(0, this.raceT || 0).toFixed(2)} s` : ''}</div>
      <div class="sw-list">${rows}</div>${msg}${meter}${flash}${help}`, 'swim');
    // Comandi touch: un tocco sul riquadro vale come SPAZIO
    if (!this.overlay.dataset.tap) {
      this.overlay.dataset.tap = '1';
      this.overlay.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') this.tap(); });
    }
  }

  /** Metri percorsi (0..50); chi è arrivato sta sopra, in ordine di tempo (chi si ritira in fondo). */
  progress(s) {
    if (s.remote) {
      if (s.time != null) return Number.isFinite(s.time) ? 50 + (100 - s.time) : -1;
      const sg = this.duel.rivalSport('sw');
      return sg ? sg.p : 0;
    }
    const L = this.P.z0 - this.P.z1;
    if (s.time != null) return 50 + (100 - s.time);
    if (s.dir < 0) return clamp(this.P.z0 - s.z, 0, L);
    return L + clamp(s.z - this.P.z1, 0, L);
  }

  update(dt) {
    super.update(dt);
    const P = this.P;
    if (this.escT > 0) this.escT -= dt;
    if (this.flashT > 0) this.flashT -= dt;
    if (this.duel && !this.completed) this.updateDuel();
    if ((this.lanesT -= dt) <= 0) { this.lanesT = 0.5; this.yieldLanes(); }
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
      const bots = this.swimmers.filter((s) => !s.me);
      if (this.me.time == null && bots.length) {
        const best = Math.max(...bots.map((s) => this.progress(s)));
        const lead = this.progress(this.me) - best;
        const target = clamp(lead / 6, 0, 1) * 0.05 * (this.raceT > 8 ? 1 : 0.5);
        this.surge = (this.surge || 0) + (target - (this.surge || 0)) * Math.min(1, dt * 0.8);
      }
      for (const s of this.swimmers) this.stepSwimmer(s, dt);
      if (this.phase === 'race' && this.me.time != null) {
        this.phase = 'end';
        this.endT = 0;
        audio.cheer();
        if (this.duel) this.duel.result(Math.round(this.me.time * 100) / 100);
      }
      if (this.phase === 'end' && !this.completed) {
        this.endT += dt;
        if (this.duel) {
          if (this.rival.time != null || this.endT > 45) this.complete();
        } else {
          const left = this.swimmers.filter((s) => s.time == null);
          if (!left.length || this.endT > 6) this.complete();
        }
      }
    }
    // Camera: di lato e in alto sulla corsia del giocatore
    const m = this.me;
    const look = m.state === 'block' ? this.W(m.x - 3, 0.3, P.z0 - 6) : this.W(m.x - 1.5, 0, m.z + m.dir * 3);
    this.setCamera(this.W(m.x + 8, 4.6, m.z - m.dir * 4.5), look);
    if (this.hudT === undefined || (this.hudT += dt) > 0.1) { this.hudT = 0; this.drawHud(); }
    if (!this.completed) this.sendState();
  }

  /** Sfida: partenza quando siete pronti tutti e due, tempo dell'amico dalla rete, ritiro o uscita = vittoria. */
  updateDuel() {
    const d = this.duel, rv = this.rival;
    const live = d.rivalSport('sw');
    if (live) rv.lane = live.l;
    if (this.phase === 'ready') {
      if (this.t > 20 && !this.ready) this.setReady(); // dopo 20 s sul blocco si è pronti comunque
      if (this.ready && d.rivalReady) { this.phase = 'count'; this.count = 0; }
    }
    if (rv.time == null) {
      if (d.rivalValue != null) rv.time = d.rivalValue;
      else {
        const sg = d.rivalSport('sw');
        if (sg && sg.st === 'f' && sg.t > 0) rv.time = sg.t;
      }
    }
    if (d.rivalGone && rv.time == null) {
      rv.time = Infinity; // si è ritirato o ha lasciato il centro sportivo
      this.complete();
    }
  }

  /**
   * Una corsia appena presa da un amico: il bot che c'era esce dalla gara (niente nuotatori sovrapposti). Se l'amico
   * è proprio nella tua corsia e ha la precedenza, prima del via passi tu alla prima corsia libera.
   */
  yieldLanes() {
    const friends = friendsHere(this.game).filter((f) => f.s.sg && f.s.sg.k === 'sw');
    if (!friends.length) return;
    const lanes = new Set(friends.map((f) => f.s.sg.l));
    if ((this.phase === 'ready' || this.phase === 'count') && friends.some((f) => f.s.sg.l === this.me.lane && yieldsTo(f, !!this.duel))) {
      if (this.rival) lanes.add(this.rival.lane);
      this.changeLane(lanes);
    }
    this.swimmers = this.swimmers.filter((s) => {
      if (s.me || !lanes.has(s.lane)) return true;
      this.root.remove(s.cont);
      disposeObject3D(s.cont);
      return false;
    });
  }

  /** Passi alla prima corsia libera (dagli amici): il tuo nuotatore cambia cuffia e il bot di quella corsia esce. */
  changeLane(lanes) {
    const free = LANE_ORDER.find((l) => l !== this.me.lane && !lanes.has(l));
    if (free == null) return;
    const me = this.me;
    this.swimmers = this.swimmers.filter((s) => {
      if (s.me || s.lane !== free) return true;
      this.root.remove(s.cont);
      disposeObject3D(s.cont);
      return false;
    });
    this.root.remove(me.cont);
    disposeObject3D(me.cont);
    const m = makeSwimmer(playerLook(this.game), free, true);
    this.root.add(m.cont);
    Object.assign(me, { lane: free, person: m.person, cont: m.cont, u: m.u, x: this.P.lanesX[free] });
    this.placeSwimmer(me);
    this.game.player.setPose('hidden', this.W(me.x, 0, this.P.z0 + 2), Math.PI);
    this.flash = `${tr('Corsia occupata da un amico')} · ${tr('Corsia')} ${free + 1}`;
    this.flashT = 2.4;
    this.sendState();
    this.drawHud();
  }

  /** Stato inviato agli amici: corsia, metri, fase e tempo finale. */
  sendState() {
    const m = this.me;
    const st = m.time != null ? 'f' : (this.phase === 'ready' || this.phase === 'count' ? 'b' : ({ dive: 'd', swim: 's', turn: 't' }[m.state] || 's'));
    this.game.mpSport = {
      k: 'sw', l: m.lane, p: Math.round(clamp(this.progress(m), 0, 50) * 10) / 10, st,
      t: m.time != null ? Math.round(m.time * 100) / 100 : 0, du: this.duel ? 1 : 0,
    };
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
    swimStroke(u, s.phase);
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
    if (this.duel) {
      const me = this.me, rv = this.rival;
      const forfeit = rv.time === Infinity;
      if (rv.time == null) {
        // L'amico è ancora in acqua dopo 45 s: tempo stimato dai metri che mancano
        const left = 50 - this.progress(rv);
        rv.time = Math.round((this.raceT + left / 1.2) * 100) / 100;
      }
      this.drawHud();
      setTimeout(() => this.finish({ duel: { my: me.time, rival: forfeit ? null : rv.time, forfeit } }), 700);
      return;
    }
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

  dispose() {
    if (this.game.mpSport && this.game.mpSport.k === 'sw') this.game.mpSport = null;
    super.dispose();
  }
}

/* =====================================================================
   BASKET: gara di tiro, 3 tiri da 5 posizioni (indicatore da fermare al centro)
   ===================================================================== */
/**
 * Le 5 postazioni di tiro attorno a un canestro, verso il centro del campo: anello 0 a 5,8 m, anello 1 più lontano
 * e sfalsato (così due giocatori allo stesso canestro non si sovrappongono mai).
 */
export function basketSpots(hoop, ring = 0) {
  const R = ring ? [7.2, 7.2, 8.2, 7.2, 7.2] : [5.8, 5.8, 5.8, 5.8, 5.8];
  const A = ring ? [-52.5, -17.5, 0, 17.5, 52.5] : [-70, -35, 0, 35, 70];
  const dz = -(hoop.side || -1);
  return A.map((deg, i) => {
    const a = THREE.MathUtils.degToRad(deg);
    return { x: hoop.x + Math.sin(a) * R[i], z: hoop.z + dz * Math.cos(a) * R[i] };
  });
}

/** Postazioni di tiro [canestro, anello] nell'ordine in cui si assegnano (4 giocatori insieme, mai sovrapposti). */
export const HOOP_SLOTS = [[0, 0], [1, 0], [0, 1], [1, 1]];

/** Postazioni «canestro:anello» occupate dagli amici che tirano nella stessa sala. */
export function friendHoops(game) {
  const used = new Set();
  for (const f of friendsHere(game)) if (f.s.sg && f.s.sg.k === 'bk') used.add(`${f.s.sg.h}:${f.s.sg.r}`);
  return used;
}

/** Pallone da basket con gli spicchi. */
export function makeBasketBall() {
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.12, 18, 14), new THREE.MeshStandardMaterial({
    color: 0xe2702a, roughness: 0.75,
    map: canvasTexture(128, 64, (g, W, H) => { g.fillStyle = '#e2702a'; g.fillRect(0, 0, W, H); g.strokeStyle = '#2a1a10'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.moveTo(W / 2, 0); g.lineTo(W / 2, H); g.stroke(); g.beginPath(); g.ellipse(W / 4, H / 2, 10, H / 2, 0, 0, Math.PI * 2); g.ellipse((3 * W) / 4, H / 2, 10, H / 2, 0, 0, Math.PI * 2); g.stroke(); }),
  }));
  ball.castShadow = true;
  return ball;
}

export class BasketContest extends SceneBase {
  /**
   * hoop = canestro 0/1, ring = anello delle postazioni 0/1 (scelti liberi dagli amici); duel = DuelService della
   * sfida: niente bot, 15 tiri a testa, punti dell'amico in diretta dalla rete.
   */
  constructor(game, interior, { skill, names, hoop = 0, ring = 0, duel = null }) {
    super(game, interior);
    const C = interior.court;
    this.hoopNo = C.hoops && C.hoops[hoop] ? hoop : 0;
    this.hoop = (C.hoops && C.hoops[this.hoopNo]) || C.hoop;
    this.ring = ring ? 1 : 0;
    this.duel = duel;
    this.skill = skill;
    this.spots = basketSpots(this.hoop, this.ring);
    this.bots = (duel ? [] : names).map((n) => ({ name: n, pts: 0, p: clamp(0.28 + skill * 0.55 + rand(-0.07, 0.07), 0.1, 0.95) }));
    this.me = { name: game.character.name || 'Tu', pts: 0 };
    this.spot = 0;
    this.shot = 0;
    this.shots = 0; // tiri fatti: quando cambia, gli amici vedono partire il tuo pallone
    this.made = 0;
    this.off = 0;
    this.phase = 'aim';
    this.meter = 0;
    this.meterDir = 1;
    this.escT = 0;
    this.rpT = 0;
    this.lastRp = 0;
    this.hoopT = 0.5;
    this.ball = makeBasketBall();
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
    if (this.duel && e.code === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat || this.phase === 'done') return;
      if (this.escT > 0) { this.quitDuel(); return; }
      this.escT = 2;
      this.lastMsg = tr('Premi di nuovo ESC per ritirarti');
      this.render();
      return;
    }
    if (e.code !== 'Space') return;
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat) this.release();
  }

  quitDuel() {
    if (this.phase === 'done') return;
    this.phase = 'done';
    this.duel.forfeit();
    this.finish({ duel: { quit: true } });
  }

  /** Punti dell'amico nella sfida: il risultato finale se è arrivato, altrimenti quelli in diretta. */
  rivalPts() {
    const v = this.duel.rivalValue;
    if (v != null) return v;
    const sg = this.duel.rivalSport('bk');
    return sg ? sg.p : this.lastRp;
  }

  release() {
    if (this.phase !== 'aim') return;
    const q = Math.abs(this.meter - 0.5);
    let make, label;
    if (q < 0.03) { make = true; label = tr('Ciuff! Canestro perfetto'); }
    else if (q < 0.07) { make = Math.random() < 0.55; label = make ? tr('Canestro sul ferro!') : tr('Ferro!'); }
    else { make = false; label = q > 0.25 ? tr('Air ball!') : tr('Sbagliato!'); }
    this.result = { make, label, off: make ? 0 : (q > 0.25 ? 0.9 : 0.32) * (this.meter < 0.5 ? -1 : 1) };
    this.shots++;
    this.made = make ? 1 : 0;
    this.off = this.result.off;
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
    const all = [{ ...this.me, me: true }, ...this.bots];
    if (this.duel) all.push({ name: this.duel.rivalName, pts: this.rivalPts(), rival: true });
    all.sort((a, b) => b.pts - a.pts);
    const rows = all.map((p) => `<div class="bk-row ${p.me ? 'me' : ''}${p.rival ? ' rival' : ''}"><b data-notr>${esc(p.name)}</b><span>${p.pts}</span></div>`).join('');
    const pos = this.meter * 100;
    const vs = this.duel ? ` · ⚔️ ${tr('Sfida')}` : '';
    this.hud(`<div class="sp-title">${tr('Gara di tiro')}${vs} · ${tr('Posizione')} ${Math.min(5, this.spot + 1)}/5 · ${tr('Tiro')} ${Math.min(3, this.shot + 1)}/3</div>
      <div class="bk-list">${rows}</div>
      ${this.phase === 'aim' ? `<div class="bk-meter"><i class="z1"></i><i class="z2"></i><u style="left:${pos.toFixed(1)}%"></u></div><div class="bk-help">${tr('Clicca o premi SPAZIO quando l\'indicatore è al centro')}</div>` : ''}
      ${this.lastMsg ? `<div class="sp-msg">${esc(this.lastMsg)}</div>` : ''}
      ${this.duel && this.phase !== 'done' ? `<div class="tv-skip">${tr('ESC ×2 = ritirati')}</div>` : ''}`, 'basket');
    const meterEl = this.overlay.querySelector('.bk-meter');
    if (meterEl) meterEl.onpointerdown = () => this.release();
  }

  /**
   * Un amico con la precedenza tira dalle tue stesse postazioni (stesso canestro e anello): passi alle postazioni
   * libere, alla stessa posizione della serie. Si cambia solo mentre prendi la mira, mai a pallone in volo.
   */
  yieldHoop() {
    const mine = `${this.hoopNo}:${this.ring}`;
    const used = new Set();
    let clash = false;
    for (const f of friendsHere(this.game)) {
      const sg = f.s.sg;
      if (!sg || sg.k !== 'bk') continue;
      const key = `${sg.h}:${sg.r}`;
      used.add(key);
      if (key === mine && yieldsTo(f, !!this.duel)) clash = true;
    }
    if (!clash) return;
    const free = HOOP_SLOTS.find(([h, r]) => !used.has(`${h}:${r}`));
    if (!free) return;
    const C = this.I.court;
    this.hoop.net.scale.y = 1;
    this.hoopNo = C.hoops && C.hoops[free[0]] ? free[0] : 0;
    this.hoop = (C.hoops && C.hoops[this.hoopNo]) || C.hoop;
    this.ring = free[1];
    this.spots = basketSpots(this.hoop, this.ring);
    this.placePlayer();
    this.lastMsg = tr('Postazione occupata da un amico: cambi canestro');
    this.render();
  }

  update(dt) {
    super.update(dt);
    if (this.escT > 0) this.escT -= dt;
    if (this.phase === 'aim' && (this.hoopT -= dt) <= 0) { this.hoopT = 0.5; this.yieldHoop(); }
    if (this.duel && this.phase !== 'done') {
      // Punti dell'amico in diretta; se si ritira o lascia il centro la sfida finisce subito
      if ((this.rpT += dt) > 0.3) {
        this.rpT = 0;
        const p = this.rivalPts();
        if (p !== this.lastRp) { this.lastRp = p; this.render(); }
      }
      if (this.duel.rivalGone && this.phase !== 'wait') { this.finishDuel(); return; }
    }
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
          // Il pallone rimbalza verso il centro del campo (canestro 0 → +Z, canestro 1 → −Z)
          this.vel.set(out.x * 2.2, 1.6, out.z * 2.2 - (this.hoop.side || -1) * 1.2);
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
    } else if (this.phase === 'wait') {
      // Hai finito i tuoi 15 tiri: si aspetta il risultato dell'amico
      this.waitT += dt;
      if (this.duel.rivalValue != null || this.duel.rivalGone || this.waitT > 120) this.finishDuel();
    }
    this.sendState();
  }

  /** Stato inviato agli amici: canestro, postazione, punti e ultimo tiro (lo vedono partire e cadere). */
  sendState() {
    if (this.phase === 'done') return;
    this.game.mpSport = {
      k: 'bk', h: this.hoopNo, r: this.ring, s: Math.min(4, this.spot), p: this.me.pts, n: Math.min(15, this.spot * 3 + this.shot),
      b: this.shots, m: this.made, o: Math.round(this.off * 100) / 100, du: this.duel ? 1 : 0,
    };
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
      if (this.bots.length) {
        const lead = this.me.pts - Math.max(...this.bots.map((b) => b.pts));
        const boost = lead > 0 ? Math.min(0.08, lead * 0.03) : 0;
        for (const b of this.bots) for (let i = 0; i < 3; i++) if (Math.random() < Math.min(0.97, b.p + boost)) b.pts++;
      }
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

  /** Sfida finita: classifica a due con i punti di tutti e due (o vittoria a tavolino se l'amico si è ritirato). */
  finishDuel() {
    if (this.phase === 'done') return;
    this.phase = 'done';
    const d = this.duel;
    const forfeit = d.rivalValue == null && d.rivalGone;
    const rival = forfeit ? null : (d.rivalValue != null ? d.rivalValue : this.rivalPts());
    this.lastMsg = '';
    this.render();
    setTimeout(() => this.finish({ duel: { my: this.me.pts, rival, forfeit } }), 700);
  }

  complete() {
    if (this.duel) {
      if (this.phase === 'wait' || this.phase === 'done') return;
      this.phase = 'wait';
      this.waitT = 0;
      this.duel.result(this.me.pts);
      this.lastMsg = tr('In attesa dell\'avversario…');
      this.render();
      return;
    }
    this.phase = 'done';
    const all = [{ ...this.me, me: true, tie: Math.random() }, ...this.bots.map((b) => ({ ...b, tie: Math.random() }))];
    all.sort((a, b) => b.pts - a.pts || b.tie - a.tie);
    const place = all.findIndex((p) => p.me) + 1;
    const table = all.map((p, i) => ({ rank: i + 1, name: p.name, value: `${p.pts}/15`, player: !!p.me }));
    const podium = all.slice(0, 3).map((p) => ({ name: p.name, player: !!p.me }));
    this.render();
    setTimeout(() => this.finish({ place, table, podium }), 700);
  }

  dispose() {
    if (this.game.mpSport && this.game.mpSport.k === 'bk') this.game.mpSport = null;
    this.hoop.net.scale.y = 1;
    super.dispose();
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
      <div class="tv-score" data-notr><i style="background:${hexStr(home.c1)}"></i>${esc(home.name)} <b>0 - 0</b> ${esc(away.name)}<i style="background:${hexStr(away.c1)}"></i></div>
      <div class="tv-third">
        <div class="tv-k">${kicker} · ${esc(tr(round))}</div>
        <div class="tv-teams"><span data-notr style="--c:${hexStr(home.c1)}">${esc(home.name)}</span><em>vs</em><span data-notr style="--c:${hexStr(away.c1)}">${esc(away.name)}</span></div>
        <div class="tv-place">${esc(stadium)} · ${esc(city)}</div>
      </div>
      <div class="tv-skip">${tr('SPAZIO per saltare')}</div>`, 'tv');
    if (interior.scoreboard) interior.scoreboard(`${home.name.toUpperCase()}  0 - 0  ${away.name.toUpperCase()}`, tr(round));
    const crowdQ = interior.stadiumCrowd || interior.hallCrowd;
    if (crowdQ) crowdQ.excite = 1;
    audio.stadiumCrowd(this.dur);
    audio.fanfare();
    // Panoramica iniziale: sopra il campo (stadio, sotto le coperture) o dall'alto (centro polisportivo)
    const O = S.orbit;
    this.setCamera(O ? this.W(S.line.x, O.y, S.line.z + O.r) : this.W(S.line.x + 30, 22, S.line.z + 40), this.W(S.line.x, 0, S.line.z), true);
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
      const O = S.orbit || { r: 40, y: 20, dy: 2 };
      this.setCamera(this.W(S.line.x + Math.sin(a) * O.r, O.y - t * O.dy, S.line.z + Math.cos(a) * O.r), this.W(S.line.x, 0, S.line.z));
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
const _cupA = new THREE.Vector3(), _cupB = new THREE.Vector3(), _cupC = new THREE.Vector3();
/** Interpolazione tra due angoli lungo il verso più breve. */
function lerpAngle(a, b, k) {
  const d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return a + d * k;
}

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
    // Folla di tifosi attorno al podio, luci di scena, coppa del torneo (la porta il giudice) e luccichii sul metallo
    const champ = podium[0] || {};
    this.champName = champ.name || (champ.player && g.character ? g.character.name : '') || '';
    this.colors = team && champ.c1 != null ? [champ.c1, champ.c2 ?? 0xffffff] : null;
    const night = Number(g.world && g.world.night) || 0;
    this.fans = new PodiumCrowd(this, P, this.colors);
    this.lights = new PodiumLights(this.root, P, interior.hallCrowd ? 1 : 0.5 + 0.5 * night);
    this.glints = new Glints();
    this.cup = this.makeCupObject();
    this.cupT = null;
    this.cupFrom = new THREE.Vector3();
    if (this.cup) {
      g.scene.add(this.cup);
      for (const [x, y, z, s] of this.cup.userData.glints || []) this.glints.add(this.cup, x, y, z, s);
      this.updateCup(0);
    }
    audio.fanfare();
    audio.applause(3, 0.04);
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
    this.onMedal(m, n);
  }

  /** Testo del banner del vincitore (il Gran Premio ha il suo). */
  get winText() { return 'vince il torneo'; }

  /** Coppa del primo classificato: la porta il giudice e la consegna subito dopo la medaglia d'oro. */
  makeCupObject() { return makeCup(); }

  /** Medaglia (o trofeo) appena consegnata: luccichio sul metallo, esultanza e applausi; luce piena sul campione. */
  onMedal(m, n, at = [0.024, 0.276, 0.164]) {
    if (m && this.glints) this.glints.add(m, at[0], at[1], at[2], n === 1 ? 0.1 : 0.075);
    if (this.fans) this.fans.cheer(n === 1 ? 2 : 1.3);
    audio.applause(n === 1 ? 3.5 : 2.2, 0.045);
    if (n === 1 && this.lights) this.lights.champion();
  }

  update(dt) {
    super.update(dt);
    if (this.fans) this.fans.update(dt, this.t);
    if (this.lights) this.lights.update(dt, this.t);
    if (this.glints) this.glints.update(this.t);
    this.updateCup(dt);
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
        if (this.target === 1 && this.giveT > 0.95 && this.cupT == null) this.handCup();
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
    // Camera: inquadratura del podio che ruota lentamente (più stretta e più alta quando il campione alza la coppa)
    const a = Math.sin(this.t * 0.25) * 0.5;
    const P = this.P;
    const close = this.cupT != null ? 1 : 0;
    const r = 7.5 - close * 1.1;
    this.setCamera(this.W(P.x + Math.sin(a) * r, 2.3 + close * 0.2, P.z + Math.cos(a) * r), this.W(P.x, 1.5 + close * 0.6, P.z));
  }

  /** Il giudice consegna la coppa: il campione la alza al cielo, la folla fa festa con il coro «Cam-pio-ne!». */
  handCup() {
    const champ = this.athletes.find((a) => a.n === 1);
    if (!this.cup || !champ) {
      if (this.cup) this.cup.visible = false;
      this.cupT = 1;
      return;
    }
    this.cupT = 0;
    this.cupChamp = champ;
    this.cupFrom.copy(this.cup.position);
    this.cupYaw0 = this.cup.rotation.y;
    if (champ.player) this.game.player.workState = 'trophy';
    else champ.a.state = 'trophy';
    if (this.fans) this.fans.celebrate();
    if (this.lights) this.lights.champion();
    audio.crowdChant(3);
    audio.applause(6, 0.05);
    audio.fanWhistle(0.7);
    audio.fanWhistle(2.3);
  }

  /** Posa della coppa: in mano al giudice (per un manico) e, dopo la consegna, sollevata dalle mani del campione. */
  updateCup(dt) {
    const cup = this.cup;
    if (!cup || !cup.visible) return;
    const grip = cup.userData.grip || 0.37;
    if (this.cupT == null) {
      const j = this.judge.p, hand = j.userData.handL;
      if (!hand) return;
      hand.updateWorldMatrix(true, false);
      _cupA.set(0, -0.07, 0).applyMatrix4(hand.matrixWorld);
      // Il manico vicino in mano (presa in alto, la coppa pende), appena fuori dal fianco sinistro del giudice
      const ox = -Math.cos(j.rotation.y), oz = Math.sin(j.rotation.y);
      cup.position.set(_cupA.x + ox * 0.17, _cupA.y - grip - 0.05, _cupA.z + oz * 0.17);
      cup.rotation.set(0, Math.atan2(-oz, ox), 0);
      return;
    }
    const yaw = this.champCupPose(_cupB, grip);
    if (this.cupT < 1) {
      this.cupT = Math.min(1, this.cupT + dt / 0.6);
      const k = this.cupT * this.cupT * (3 - 2 * this.cupT);
      cup.position.lerpVectors(this.cupFrom, _cupB, k);
      cup.position.y += Math.sin(Math.PI * k) * 0.25;
      cup.rotation.set(0, lerpAngle(this.cupYaw0, yaw, k), 0);
    } else {
      cup.position.copy(_cupB);
      cup.rotation.set(0, yaw, 0);
    }
  }

  /** Punto della coppa tra le mani alzate del campione (manici nelle mani); ritorna l'orientamento. */
  champCupPose(out, grip) {
    const c = this.cupChamp;
    const person = c.player ? this.game.player.mesh : c.a.p;
    const u = person.userData;
    if (!u.handL || !u.handR) {
      out.copy(person.position);
      out.y += 2.1 - grip;
      return person.rotation.y;
    }
    u.handL.updateWorldMatrix(true, false);
    u.handR.updateWorldMatrix(true, false);
    _cupA.set(0, -0.07, 0.01).applyMatrix4(u.handL.matrixWorld);
    _cupC.set(0, -0.07, 0.01).applyMatrix4(u.handR.matrixWorld);
    out.addVectors(_cupA, _cupC).multiplyScalar(0.5);
    out.y -= grip - 0.06; // le mani stringono la curva bassa dei manici: la base resta sopra la testa
    const dx = _cupC.x - _cupA.x, dz = _cupC.z - _cupA.z;
    return Math.hypot(dx, dz) > 0.02 ? Math.atan2(-dz, dx) : person.rotation.y;
  }

  startCelebration() {
    const champ = this.athletes.find((a) => a.n === 1);
    if (champ && this.cup && this.cupT == null) this.handCup();
    for (const at of this.athletes) {
      const st = at === champ && this.cup && this.cup.visible ? 'trophy' : 'cheer';
      if (at.player) this.game.player.workState = st;
      else at.a.state = st;
    }
    if (this.fans) this.fans.celebrate();
    const cols = this.colors ? [this.colors[0], this.colors[1], 0xffd24a, 0xffffff] : [0xffd24a, 0xffffff, 0xd8202a, 0x2b62c4, 0x3fa34d];
    this.confetti = new Confetti(this.root, new THREE.Vector3(this.P.x, 0.05, this.P.z), cols, 260, 4);
    audio.fanfare();
    audio.cheer();
    // Banner del vincitore sotto il titolo
    if (this.overlay && this.champName && !this.overlay.querySelector('.sp-champ')) {
      const b = document.createElement('div');
      b.className = 'sp-champ';
      b.innerHTML = `<span class="spc-cup">🏆</span><b data-notr>${esc(this.champName)}</b><span>${tr(this.winText)}</span>`;
      this.overlay.appendChild(b);
    }
  }

  dispose() {
    if (this.glints) { this.glints.dispose(); this.glints = null; }
    for (const { m, spine } of this.medals) { spine.remove(m); disposeObject3D(m); }
    this.medals.length = 0;
    if (this.cup) { this.game.scene.remove(this.cup); disposeObject3D(this.cup); this.cup = null; }
    if (this.fans) { this.fans.dispose(); this.fans = null; }
    if (this.lights) { this.lights.dispose(); this.lights = null; }
    this.game.player.workState = null;
    super.dispose();
  }
}
