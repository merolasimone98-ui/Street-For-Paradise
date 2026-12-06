// Napoli: quartiere popolare con il murales di Maradona (festoni azzurri, panni stesi, altarino con lumini)
// e interno della Cappella Sansevero con il Cristo Velato al centro, statue nelle nicchie, pavimento a labirinto
// e affresco sul soffitto; inginocchiatoio per recitare «Anima di Cristo» (game.prayAnimaChristi).
import * as THREE from 'three';
import { makePerson } from './characters.js';
import { frescoTexture } from './sacred.js';
import { HALF, CELL, GRID, BLOCK, SIDEWALK_H } from './world.js';

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });

/* =====================================================================
   Murales di Maradona (ritratto stilizzato dipinto su una facciata)
   ===================================================================== */
function muralTexture(makeCanvas) {
  const c = makeCanvas(1024, 1024);
  const g = c.getContext('2d');
  // Muro intonacato con il cielo azzurro dipinto
  const sky = g.createLinearGradient(0, 0, 0, 1024);
  sky.addColorStop(0, '#5bb6e8'); sky.addColorStop(0.6, '#9ed8f2'); sky.addColorStop(1, '#e7f4fa');
  g.fillStyle = sky; g.fillRect(0, 0, 1024, 1024);
  // Raggi di luce dietro la figura
  g.save();
  g.translate(512, 420);
  for (let i = 0; i < 18; i++) {
    g.rotate(Math.PI / 9);
    g.fillStyle = i % 2 ? 'rgba(255,255,255,0.22)' : 'rgba(255,230,140,0.18)';
    g.beginPath(); g.moveTo(0, 0); g.lineTo(-60, -700); g.lineTo(60, -700); g.closePath(); g.fill();
  }
  g.restore();
  // Maglia azzurra con il numero 10
  g.fillStyle = '#1b8fd6';
  g.beginPath(); g.moveTo(250, 1024); g.lineTo(280, 690); g.quadraticCurveTo(512, 600, 744, 690); g.lineTo(774, 1024); g.closePath(); g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath(); g.moveTo(450, 640); g.lineTo(512, 720); g.lineTo(574, 640); g.closePath(); g.fill();
  g.font = '700 170px Georgia, serif'; g.textAlign = 'center';
  g.fillText('10', 512, 900);
  // Collo e volto
  g.fillStyle = '#c8916a';
  g.fillRect(470, 560, 84, 100);
  g.beginPath(); g.ellipse(512, 470, 125, 150, 0, 0, Math.PI * 2); g.fill();
  // Capelli ricci folti
  g.fillStyle = '#1a120c';
  for (let i = 0; i < 46; i++) {
    const a = Math.PI + (i / 45) * Math.PI;
    const r = 150 + ((i * 17) % 3) * 12;
    g.beginPath(); g.arc(512 + Math.cos(a) * r * 0.95, 430 + Math.sin(a) * r * 0.8, 42, 0, Math.PI * 2); g.fill();
  }
  for (const sx of [-1, 1]) { g.beginPath(); g.arc(512 + sx * 128, 470, 40, 0, Math.PI * 2); g.fill(); }
  // Barba corta, sopracciglia, occhi e sorriso
  g.fillStyle = 'rgba(26,18,12,0.75)';
  g.beginPath(); g.ellipse(512, 560, 100, 58, 0, 0, Math.PI); g.fill();
  g.fillStyle = '#1a120c';
  for (const sx of [-1, 1]) {
    g.fillRect(512 + sx * 52 - 34, 420, 68, 12);
    g.beginPath(); g.ellipse(512 + sx * 50, 458, 16, 10, 0, 0, Math.PI * 2); g.fill();
  }
  g.strokeStyle = '#7a2a1a'; g.lineWidth = 9;
  g.beginPath(); g.arc(512, 528, 42, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
  // Aureola e scritte
  g.strokeStyle = '#ffd24a'; g.lineWidth = 16;
  g.beginPath(); g.ellipse(512, 270, 170, 42, 0, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#ffffff';
  g.strokeStyle = '#0b3d6e'; g.lineWidth = 10;
  g.font = '700 118px Georgia, serif';
  g.strokeText('D10S', 512, 150); g.fillText('D10S', 512, 150);
  g.font = 'italic 700 64px Georgia, serif';
  g.fillStyle = '#0b3d6e';
  g.fillText('Napoli ti ama', 512, 1000);
  // Stelle
  g.fillStyle = '#ffd24a';
  for (const [x, y] of [[150, 160], [880, 190], [120, 520], [910, 560], [200, 780], [830, 800]]) {
    g.beginPath();
    for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2 - Math.PI / 2; const r = k % 2 ? 14 : 34; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
    g.closePath(); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * Sceglie una facciata di un palazzo popolare (sud, sul marciapiede) lontana dalle porte e ci dipinge il murales.
 * Aggiunge festoni azzurri e bianchi, panni stesi, un altarino con lumini e la targa «Largo Maradona».
 */
export function buildMaradonaQuarter(world, { signTexture, makeCanvas }) {
  const home = world.mapData.home || world.homeAnchor || { x: 0, z: 0 };
  let best = null, bestD = Infinity;
  for (const b of world.mapData.buildings) {
    if (b.district !== 'poor' && b.district !== 'worker') continue;
    if (b.w < 12) continue;
    const row = Math.floor((b.z + HALF) / CELL), col = Math.floor((b.x + HALF) / CELL);
    if (row < 0 || row >= GRID || col < 0 || col >= GRID) continue;
    const edge = -HALF + row * CELL + CELL / 2 + BLOCK / 2;
    const face = b.z + b.d / 2;
    if (edge - face < 1 || edge - face > 7.5) continue;
    if (world.doors.some((d) => Math.hypot(d.x - b.x, d.z - face) < 16)) continue;
    if (world.atms.some((a) => Math.hypot(a.mx - b.x, a.mz - face) < 6)) continue;
    const dd = Math.hypot(b.x - home.x, face - home.z);
    if (dd > 40 && dd < bestD) { bestD = dd; best = { x: b.x, face, w: b.w, edge }; }
  }
  if (!best) return null;
  const root = new THREE.Group();
  world.root.add(root);
  const mw = Math.min(best.w - 1.5, 12), mh = mw * 0.95;
  const mural = new THREE.Mesh(new THREE.PlaneGeometry(mw, mh), new THREE.MeshStandardMaterial({ map: muralTexture(makeCanvas), roughness: 0.9 }));
  mural.position.set(best.x, SIDEWALK_H + 0.4 + mh / 2, best.face + 0.06);
  root.add(mural);
  // Altarino con foto, fiori e lumini (emissivi)
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.1, 0.45), std(0x6b4a2b));
  shelf.position.set(best.x + mw / 2 - 1.4, SIDEWALK_H + 1.1, best.face + 0.25);
  root.add(shelf);
  const candleMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xff9a3a, emissiveIntensity: 1.6 });
  for (let i = 0; i < 6; i++) {
    const cnd = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.12, 8), candleMat);
    cnd.position.set(best.x + mw / 2 - 2.3 + i * 0.36, SIDEWALK_H + 1.21, best.face + 0.28);
    root.add(cnd);
  }
  for (let i = 0; i < 4; i++) {
    const fl = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), std([0x1b8fd6, 0xffffff, 0xc8102e, 0xffd24a][i]));
    fl.position.set(best.x + mw / 2 - 2.2 + i * 0.55, SIDEWALK_H + 1.3, best.face + 0.2);
    root.add(fl);
  }
  world.addStaticBox(best.x + mw / 2 - 1.4, SIDEWALK_H + 0.55, best.face + 0.25, 1.1, 0.55, 0.25);
  // Targa «Largo Maradona»
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.7), new THREE.MeshBasicMaterial({ map: signTexture('LARGO MARADONA', '#ffffff', 'rgba(11,61,110,0.96)'), toneMapped: false }));
  plate.position.set(best.x - mw / 2 - 1.2, SIDEWALK_H + 3.2, best.face + 0.06);
  root.add(plate);
  // Festoni azzurri e bianchi sopra il marciapiede
  const flagGeo = new THREE.BufferGeometry();
  const verts = [], cols = [];
  const cA = new THREE.Color(0x1b8fd6), cB = new THREE.Color(0xffffff);
  for (let s = 0; s < 6; s++) {
    const xA = best.x - mw / 2 + (s * mw) / 5, xB = xA + 2.5 * (s % 2 ? -1 : 1);
    const a = new THREE.Vector3(xA, SIDEWALK_H + 6.5, best.face + 0.1), b = new THREE.Vector3(xB, SIDEWALK_H + 5.6, best.edge - 0.4);
    for (let k = 0; k < 12; k++) {
      const p = a.clone().lerp(b, k / 12), q = a.clone().lerp(b, (k + 0.7) / 12);
      const sag = Math.sin((k / 12) * Math.PI) * 0.5, sag2 = Math.sin(((k + 0.7) / 12) * Math.PI) * 0.5;
      p.y -= sag; q.y -= sag2;
      const m = p.clone().lerp(q, 0.5);
      m.y -= 0.35;
      verts.push(p.x, p.y, p.z, q.x, q.y, q.z, m.x, m.y, m.z);
      const cc = k % 2 ? cA : cB;
      for (let v = 0; v < 3; v++) cols.push(cc.r, cc.g, cc.b);
    }
  }
  flagGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  flagGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  flagGeo.computeVertexNormals();
  root.add(new THREE.Mesh(flagGeo, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 })));
  // Panni stesi su un filo accanto al murales
  const clothCols = [0xffffff, 0xc8102e, 0x1b8fd6, 0xf0c020, 0xf4c2d0, 0x3fa34d];
  for (let i = 0; i < 7; i++) {
    const cl = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.75), std(clothCols[i % clothCols.length], { side: THREE.DoubleSide }));
    cl.position.set(best.x - mw / 2 + 0.6 + i * 0.75, SIDEWALK_H + mh + 1.2, best.face + 0.7);
    cl.rotation.z = (i % 2 ? 0.06 : -0.05);
    root.add(cl);
  }
  const wire = new THREE.Mesh(new THREE.BoxGeometry(mw, 0.02, 0.02), std(0x333333));
  wire.position.set(best.x, SIDEWALK_H + mh + 1.6, best.face + 0.7);
  root.add(wire);
  world.mapData.landmarks = world.mapData.landmarks || [];
  world.mapData.landmarks.push({ x: best.x, z: best.face + 3, type: 'mural', name: 'Largo Maradona' });
  return { x: best.x, z: best.face + 2.6, facing: Math.PI, label: 'ammirare il murales di Maradona' };
}

/* =====================================================================
   Cristo Velato: corpo disteso sotto un velo di marmo (geometria procedurale)
   ===================================================================== */
export function makeVeiledChrist() {
  const g = new THREE.Group();
  const marble = new THREE.MeshPhysicalMaterial({ color: 0xf3efe8, roughness: 0.26, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.35, sheen: 0.4, sheenColor: new THREE.Color(0xffffff) });
  const darker = new THREE.MeshPhysicalMaterial({ color: 0xe2ddd3, roughness: 0.35, clearcoat: 0.2 });
  // Basamento e materasso di marmo
  const bed = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.55, 1.0), darker);
  bed.position.y = 0.275;
  const mattress = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.16, 0.9), marble);
  mattress.position.y = 0.63;
  g.add(bed, mattress);
  const top = 0.71;
  // Profilo del corpo (unione di ellissoidi): cuscino, testa, busto, bacino, gambe e piedi rivolti in alto
  const parts = [
    [-0.84, 0.0, 0.04, 0.17, 0.09, 0.3],
    [-0.76, 0.0, 0.17, 0.12, 0.12, 0.1],
    [-0.42, 0.0, 0.07, 0.32, 0.13, 0.21],
    [-0.04, 0.0, 0.06, 0.17, 0.1, 0.17],
    [0.42, 0.08, 0.05, 0.42, 0.075, 0.075],
    [0.42, -0.08, 0.05, 0.42, 0.075, 0.075],
    [0.86, 0.08, 0.1, 0.05, 0.12, 0.05],
    [0.86, -0.08, 0.1, 0.05, 0.12, 0.05],
    [-0.3, 0.17, 0.08, 0.28, 0.05, 0.06],
    [-0.3, -0.17, 0.08, 0.28, 0.05, 0.06],
  ];
  const NX = 140, NZ = 56, LX = 2.05, LZ = 0.98;
  const H = new Float32Array((NX + 1) * (NZ + 1));
  const body = new Float32Array((NX + 1) * (NZ + 1));
  for (let j = 0; j <= NZ; j++) {
    for (let i = 0; i <= NX; i++) {
      const x = -LX / 2 + (i / NX) * LX, z = -LZ / 2 + (j / NZ) * LZ;
      let h = 0;
      for (const [cx, cz, cy, rx, ry, rz] of parts) {
        const d = ((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2;
        if (d < 1) h = Math.max(h, cy + ry * Math.sqrt(1 - d));
      }
      body[j * (NX + 1) + i] = h;
      H[j * (NX + 1) + i] = h;
    }
  }
  // Il velo si appoggia sul corpo e scende morbido (sfocatura che resta sopra al corpo)
  for (let pass = 0; pass < 6; pass++) {
    const copy = H.slice();
    for (let j = 1; j < NZ; j++) for (let i = 1; i < NX; i++) {
      const k = j * (NX + 1) + i;
      const avg = (copy[k - 1] + copy[k + 1] + copy[k - NX - 1] + copy[k + NX + 1] + copy[k] * 2) / 6;
      H[k] = Math.max(body[k] + 0.008, avg);
    }
  }
  const geo = new THREE.PlaneGeometry(LX, LZ, NX, NZ);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let v = 0; v < pos.count; v++) {
    const x = pos.getX(v), z = pos.getZ(v);
    const i = Math.round(((x + LX / 2) / LX) * NX), j = Math.round(((z + LZ / 2) / LZ) * NZ);
    let h = H[j * (NX + 1) + i];
    // Pieghe del velo e bordi che ricadono oltre il materasso
    const fold = Math.sin(x * 38 + Math.sin(z * 9) * 2) * 0.005 + Math.sin(z * 55 + x * 6) * 0.003;
    h += h > 0.02 ? fold : fold * 0.4;
    const over = Math.abs(z) - 0.43;
    if (over > 0) h -= over * 2.4;
    pos.setY(v, top + h + 0.004);
  }
  geo.computeVertexNormals();
  const veil = new THREE.Mesh(geo, marble);
  veil.castShadow = veil.receiveShadow = true;
  g.add(veil);
  // Corona di spine e tenaglie ai piedi
  const crown = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.018, 6, 20), darker);
  crown.rotation.x = Math.PI / 2;
  crown.position.set(0.98, top + 0.02, 0.3);
  const pincers = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.02, 0.05), darker);
  pincers.position.set(0.9, top + 0.02, -0.33);
  pincers.rotation.y = 0.4;
  g.add(crown, pincers);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

/** Statua di marmo bianco (figura umana con materiale unico). */
function marbleStatue(opts) {
  const p = makePerson({ sleeves: 'long', ...opts });
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xf1ede4, roughness: 0.3, clearcoat: 0.3 });
  p.traverse((o) => { if (o.isMesh) o.material = mat; });
  return p;
}

/* =====================================================================
   Interno della Cappella Sansevero
   ===================================================================== */
export function buildSansevero(I) {
  const w = 10, d = 18, h = 8;
  // Pavimento a labirinto (bianco e nero) e pareti in pietra calda
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#e9e2d2'; g.fillRect(0, 0, 512, 512);
  g.strokeStyle = '#8a7a64'; g.lineWidth = 5;
  for (let k = 0; k < 8; k++) {
    const m = 20 + k * 30;
    g.beginPath();
    g.moveTo(m, m + (k % 2 ? 40 : 0)); g.lineTo(512 - m, m); g.lineTo(512 - m, 512 - m); g.lineTo(m, 512 - m); g.lineTo(m, m + 60);
    g.stroke();
  }
  const floorTex = new THREE.CanvasTexture(c);
  floorTex.colorSpace = THREE.SRGBColorSpace;
  floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.repeat.set(2, 3);
  I.room({ w, d, h, floorMat: new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.3 }), wallMat: std(0xd9c7a6, { roughness: 0.85 }), ceilMat: std(0xe8dcc2), trim: 0x8a6a3a });
  I.ambient(0xfff1dc, 0x5a4a36, 0.55);
  for (const z of [-5, 1, 6]) I.light(0, h - 0.3, z, 0xffe6c0, 22, { fixture: 'bulb', shadow: z === 1, distance: 16 });
  // Affresco sul soffitto
  const fresco = I.mesh(new THREE.PlaneGeometry(w - 1, d - 2), new THREE.MeshStandardMaterial({ map: frescoTexture(3, 512), roughness: 0.9 }), 0, h - 0.06, 0);
  fresco.rotation.x = Math.PI / 2;
  // Nicchie con statue di marmo e cornici dorate lungo le pareti
  const gold = std(0xc9a646, { metalness: 0.85, roughness: 0.3 });
  const niche = std(0xb8a27c, { roughness: 0.9 });
  [-5, -1.5, 2, 5.5].forEach((z, i) => {
    for (const s of [-1, 1]) {
      const x = s * (w / 2 - 0.35);
      I.box(0.3, 3.4, 1.6, niche, x, 2.3, z);
      I.box(0.34, 0.12, 1.8, gold, x, 4.05, z);
      I.box(0.34, 0.5, 1.8, std(0xcfc0a2), x, 0.25, z, { solid: true });
      const st = marbleStatue({ sex: (i + (s > 0 ? 1 : 0)) % 2 ? 'f' : 'm', height: 1.75, hairStyle: 'long' });
      st.position.set(x - s * 0.1, 0.5, z);
      st.rotation.y = -s * Math.PI / 2;
      I.group.add(st);
    }
  });
  // Altare maggiore in fondo con la pala marmorea
  I.box(3.4, 1.1, 1.0, std(0xf1ede4, { roughness: 0.3 }), 0, 0.55, -d / 2 + 1.0, { solid: true, shadow: true });
  I.box(4.2, 4.2, 0.3, std(0xe9e2d2, { roughness: 0.4 }), 0, 3.3, -d / 2 + 0.2);
  I.box(4.4, 0.2, 0.4, gold, 0, 5.5, -d / 2 + 0.25);
  const glory = I.mesh(new THREE.CircleGeometry(1.0, 32), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffd27a, emissiveIntensity: 0.6 }), 0, 3.6, -d / 2 + 0.36);
  void glory;
  // Il Cristo Velato al centro, protetto da un cordone
  const cz = -1.2;
  const christ = makeVeiledChrist();
  christ.position.set(0, 0, cz);
  I.group.add(christ);
  I.addBody(2.3, 1.0, 1.0, 0, 0.5, cz);
  const ropeMat = std(0x8a1f2f, { roughness: 0.7 });
  const postMat = std(0xc9a646, { metalness: 0.9, roughness: 0.3 });
  const corners = [[-1.7, cz - 1.1], [1.7, cz - 1.1], [1.7, cz + 1.1], [-1.7, cz + 1.1]];
  for (const [x, z] of corners) {
    I.mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.95, 10), postMat, x, 0.48, z);
    I.mesh(new THREE.SphereGeometry(0.06, 10, 8), postMat, x, 0.98, z);
  }
  for (let k = 0; k < 4; k++) {
    const [ax, az] = corners[k], [bx, bz] = corners[(k + 1) % 4];
    const len = Math.hypot(bx - ax, bz - az);
    const rope = I.mesh(new THREE.CylinderGeometry(0.02, 0.02, len, 6), ropeMat, (ax + bx) / 2, 0.85, (az + bz) / 2);
    rope.rotation.z = Math.PI / 2;
    rope.rotation.y = Math.atan2(bz - az, bx - ax) * -1;
  }
  I.addBody(3.4, 1.0, 2.2, 0, 0.5, cz);
  // Inginocchiatoio e targa
  I.box(1.2, 0.18, 0.4, std(0x5a3e2b), 0, 0.09, cz + 2.2);
  I.box(1.2, 0.8, 0.12, std(0x5a3e2b), 0, 0.5, cz + 1.95);
  I.box(0.06, 1.1, 0.06, std(0xc9a646, { metalness: 0.9, roughness: 0.3 }), -2.4, 0.55, cz + 1.3);
  I.sign('CRISTO VELATO · GIUSEPPE SANMARTINO, 1753', '#f6e7b0', 2.4, 0.26, -2.4, 1.2, cz + 1.34, 0, 'rgba(30,24,14,0.95)');
  I.sign('CAPPELLA SANSEVERO', '#f6e7b0', 4.2, 0.55, 0, h - 1.0, d / 2 - 0.05, Math.PI, 'rgba(30,24,14,0.95)');
  // Custode e visitatori
  I.npc({ shirt: 0x1d2a44, pants: 0x1d2a44, sleeves: 'long' }, w / 2 - 1.2, d / 2 - 2.5, -Math.PI / 2);
  I.npc({ sex: 'f', shirt: 0xc8102e }, -2.6, cz + 2.4, Math.PI * 0.85);
  I.npc({ sex: 'm', shirt: 0x3a5a8a }, 2.7, cz - 2.0, -Math.PI * 0.2);
  I.interact(0, cz + 2.7, 'inginocchiarti davanti al Cristo Velato («Anima di Cristo»)', 'animacristi', { x: 0, z: cz + 2.45 }, 1.5);
  return { w, d, h };
}
