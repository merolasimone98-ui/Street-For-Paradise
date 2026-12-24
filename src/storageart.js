// Valigia e cassettiera: modelli 3D PBR procedurali, solo geometria (nessuna logica: vedi storage.js).
// - Valigia: trolley da cabina a guscio rigido con nervature, cerniera, lucchetto, maniglie, quattro ruote; si apre in due
//   metà con la fodera, le cinghie e la tasca a rete. È lo stesso modello in mano, in casa, in hotel e sul treno.
// - Cassettiera: tre cassetti veri (fondo, sponde, frontale, maniglie) che scorrono; stile diverso per ogni casa e per l'hotel.
// Non importa characters.js (che usa la valigia per makeHeldItem).
import * as THREE from 'three';
import { PBR, PbrBatch, canvasTexture, heightMap, pbrDetail, rod, softBox } from './pbrtex.js';

const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/* ---------------------------------------------------------------------------------------------------------------
   Gusci: contorno a rettangolo stondato e anelli impilati (bordi arrotondati, pareti, fondi)
   --------------------------------------------------------------------------------------------------------------- */
/** Contorno in senso orario visto dall'alto, con la normale: hx × hz = metà misure, r = raggio degli angoli. */
function outline(hx, hz, r, n) {
  const out = [];
  r = Math.max(0.0005, Math.min(r, hx, hz));
  for (let c = 0; c < 4; c++) {
    const sx = c === 0 || c === 3 ? 1 : -1, sz = c < 2 ? 1 : -1;
    for (let k = 0; k <= n; k++) {
      const a = (c + k / n) * (Math.PI / 2), nx = Math.cos(a), nz = Math.sin(a);
      out.push([sx * (hx - r) + nx * r, sz * (hz - r) + nz * r, nx, nz]);
    }
  }
  return out;
}

/**
 * Superficie per anelli: strips = [{ rings: [[rientro, y, peso della normale del contorno, normale verticale], …],
 * cap: true = l'ultimo anello è chiuso }]. Il verso dei triangoli segue le normali.
 */
function loft(L, W, rc, strips, n = 7) {
  const pos = [], nor = [], idx = [];
  const tri = (a, b, c) => {
    const P = (i, k) => pos[i * 3 + k], ux = P(b, 0) - P(a, 0), uy = P(b, 1) - P(a, 1), uz = P(b, 2) - P(a, 2);
    const vx = P(c, 0) - P(a, 0), vy = P(c, 1) - P(a, 1), vz = P(c, 2) - P(a, 2);
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    let d = 0;
    for (const i of [a, b, c]) d += nx * nor[i * 3] + ny * nor[i * 3 + 1] + nz * nor[i * 3 + 2];
    if (d >= 0) idx.push(a, b, c); else idx.push(a, c, b);
  };
  for (const { rings, cap } of strips) {
    let prev = -1, count = 0;
    for (const [inset, y, no, nv] of rings) {
      const base = pos.length / 3, pts = outline(L / 2 - inset, W / 2 - inset, rc - inset, n);
      count = pts.length;
      const l = Math.hypot(no, nv) || 1;
      for (const [x, z, nx, nz] of pts) { pos.push(x, y, z); nor.push((nx * no) / l, nv / l, (nz * no) / l); }
      if (prev >= 0) for (let i = 0; i < count; i++) { const j = (i + 1) % count; tri(prev + i, prev + j, base + j); tri(prev + i, base + j, base + i); }
      prev = base;
    }
    if (cap) {
      const [, y, , nv] = rings[rings.length - 1], c = pos.length / 3;
      pos.push(0, y, 0); nor.push(0, Math.sign(nv), 0);
      for (let i = 0; i < count; i++) tri(prev + i, prev + ((i + 1) % count), c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

/** Quarto di giro da una faccia piana (rientro r) alla parete (rientro 0): anelli per loft. */
const roundEdge = (r, y, dir, seg = 5, base = 0) => Array.from({ length: seg + 1 }, (_, k) => {
  const a = (k / seg) * (Math.PI / 2);
  return [base + r * (1 - Math.sin(a)), y - dir * r * (1 - Math.cos(a)), Math.sin(a), dir * Math.cos(a)];
});

/** Grande faccia nervata: scanalature lungo X che sfumano verso i bordi. up = +1 sopra, −1 sotto. */
function ribbedFace(L, W, rc, y, up, ribs, h) {
  const hx = L / 2, hz = W / 2, pitch = (W - 0.03) / ribs, nz = ribs * 10, US = [-1, -0.965, -0.93, -0.9, -0.87, -0.83, 0, 0.83, 0.87, 0.9, 0.93, 0.965, 1];
  const X = (z) => { const o = Math.abs(z) - (hz - rc); return o <= 0 ? hx : hx - rc + Math.sqrt(Math.max(0, rc * rc - o * o)); };
  const H = (x, z) => {
    const side = smooth((hz - 0.012 - Math.abs(z)) / 0.008) * smooth((X(z) - 0.012 - Math.abs(x)) / 0.026);
    return h * side * smooth(0.5 - 1.15 * Math.cos((2 * Math.PI * (z + (ribs % 2 ? pitch / 2 : 0))) / pitch) + 0.1);
  };
  const pos = [], nor = [], idx = [], e = 0.0006, cols = US.length;
  for (let j = 0; j <= nz; j++) {
    const z = -hz + (W * j) / nz, xm = X(z);
    for (const u of US) {
      const x = u * xm, k = H(x, z), dx = (H(x + e, z) - H(x - e, z)) / (2 * e), dz = (H(x, z + e) - H(x, z - e)) / (2 * e), l = Math.hypot(dx, 1, dz);
      pos.push(x, y + up * k, z); nor.push(-dx / l, up / l, -dz / l);
    }
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < cols - 1; i++) {
    const a = j * cols + i, b = a + 1, c = a + cols + 1, d = a + cols;
    if (up > 0) idx.push(a, d, b, b, d, c); else idx.push(a, b, d, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

/** Tubo morbido lungo una curva per punti. */
const tube = (pts, r, seg = 24, rad = 10) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, r, rad, false);

/* ---------------------------------------------------------------------------------------------------------------
   Valigia
   --------------------------------------------------------------------------------------------------------------- */
/** Misure (m), valigia sdraiata: L = dalle ruote alla maniglia (X), W = larghezza (Z, cerniera verso +Z), T = spessore (Y), FOOT = piedini sotto il guscio. */
export const CASE = { L: 0.5, W: 0.38, T: 0.22, H1: 0.135, SEAM: 0.147, RC: 0.05, OPEN: 1.95, FOOT: 0.013 };
/** Vano della metà inferiore: larghezza, profondità, altezza utili e quota del fondo. */
export const CASE_ROOM = { w: 0.448, d: 0.328, h: 0.128, y: 0.009 };

/** Rete della tasca: maglie a rombo su fondo trasparente. */
function netTexture() {
  return canvasTexture('case:net', 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,1)';
    g.lineWidth = 5;
    for (const d of [-1, 0, 1]) {
      g.beginPath(); g.moveTo(d * w, 0); g.lineTo((d + 1) * w, h); g.stroke();
      g.beginPath(); g.moveTo((d + 1) * w, 0); g.lineTo(d * w, h); g.stroke();
    }
  }, { srgb: true });
}

function shellMaterial(color) {
  const d = pbrDetail(), o = { color, roughness: 0.36, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.22 };
  if (d.bump) { o.bumpMap = heightMap('plastic', 26); o.bumpScale = 0.25; }
  return new THREE.MeshPhysicalMaterial(o);
}

/**
 * Trolley da cabina. root = valigia sdraiata: base a y = 0, lato lungo su X (maniglia a +X), cerniera a +Z, si apre verso
 * +Z. setOpen(0-1) alza il coperchio; content = gruppo degli oggetti sul fondo della metà inferiore.
 */
export class Suitcase {
  constructor({ color = 0x24405f } = {}) {
    const { L, W, T, H1, SEAM, RC } = CASE, t = 0.0035, re = 0.026, H2 = T - SEAM;
    this.root = new THREE.Group();
    this.root.name = 'suitcase';
    const M = {
      shell: shellMaterial(color), trim: PBR.plastic(0x17191d, { rough: 0.5, rep: 16, bump: 0.2 }), band: PBR.webbing(0x15171b, { rep: 40 }),
      alu: PBR.metal(0xc3c8cd, { rough: 0.3 }), rubber: PBR.rubber(0x1b1c1f), hub: PBR.plastic(0x8d949b, { rough: 0.35 }), tag: PBR.leather(0x7a4a2a),
    };
    M.band.side = THREE.DoubleSide;
    const base = new PbrBatch(), lid = new PbrBatch();
    // Metà inferiore (13,5 cm) e coperchio (7 cm): fondo nervato, spigoli tondi, pareti, bordo
    const half = (b, H) => {
      b.add(M.shell, ribbedFace(L - 2 * re, W - 2 * re, RC - re, 0, -1, 8, 0.0032));
      b.add(M.shell, loft(L, W, RC, [{ rings: [[re + 0.012, 0.0005, 0, -1], ...roundEdge(re, 0, -1, 6), [0, H, 1, 0]] }, { rings: [[0, H, 0, 1], [t, H, 0, 1]] }], 8));
    };
    half(base, H1);
    half(lid, H2);
    // Cerniera lampo: metà sulla base, metà sul coperchio, con il filo dei dentini
    const zip = (b, y0, y1) => b.add(M.band, loft(L, W, RC, [{ rings: [[0.0022, y0, 1, 0], [0.0022, y1, 1, 0]] }], 8));
    zip(base, H1, H1 + 0.006);
    zip(lid, H2, H2 + 0.006);
    base.add(M.trim, loft(L, W, RC, [{ rings: [[0.0008, H1 + 0.0036, 0.6, -1], [0.0004, H1 + 0.0048, 1, 0], [0.0008, H1 + 0.006, 0.6, 1]] }], 8));
    // Maniglia in alto, manico telescopico rientrato, maniglia laterale
    const y = T / 2, hx = L / 2;
    base.add(M.trim, tube([[hx - 0.001, y, -0.067], [hx + 0.011, y, -0.066], [hx + 0.0225, y, -0.055], [hx + 0.025, y, -0.036], [hx + 0.025, y, 0], [hx + 0.025, y, 0.036], [hx + 0.0225, y, 0.055], [hx + 0.011, y, 0.066], [hx - 0.001, y, 0.067]], 0.0082, 36), 0, 0, 0, 0, 0, 0);
    base.add(M.rubber, new THREE.CapsuleGeometry(0.0122, 0.066, 6, 16), hx + 0.025, y, 0, Math.PI / 2);
    for (let k = -3; k <= 3; k++) base.add(M.trim, new THREE.TorusGeometry(0.0121, 0.0009, 6, 18), hx + 0.025, y, k * 0.0095);
    for (const s of [-1, 1]) base.add(M.trim, softBox(0.008, 0.03, 0.026, 0.0035), hx + 0.001, y, s * 0.067);
    base.add(M.trim, softBox(0.007, 0.046, 0.19, 0.003), hx + 0.0005, 0.045, 0);
    base.add(M.trim, softBox(0.014, 0.025, 0.146, 0.006), hx + 0.006, 0.045, 0);
    base.add(M.alu, softBox(0.004, 0.011, 0.034, 0.0018), hx + 0.0125, 0.045, 0);
    base.add(M.trim, tube([[-0.075, 0.07, -W / 2 + 0.001], [-0.073, 0.07, -W / 2 - 0.009], [-0.056, 0.07, -W / 2 - 0.0175], [0, 0.07, -W / 2 - 0.0185], [0.056, 0.07, -W / 2 - 0.0175], [0.073, 0.07, -W / 2 - 0.009], [0.075, 0.07, -W / 2 + 0.001]], 0.0066, 30), 0, 0, 0);
    for (const s of [-1, 1]) base.add(M.trim, softBox(0.026, 0.024, 0.007, 0.003), s * 0.074, 0.07, -W / 2 - 0.0005);
    // Lucchetto a combinazione con i due cursori della cerniera
    const lx = 0.13, lz = -W / 2 - 0.004;
    base.add(M.trim, softBox(0.064, 0.027, 0.013, 0.004), lx, H1 - 0.004, lz);
    base.add(M.alu, softBox(0.056, 0.0035, 0.002, 0.0009), lx, H1 + 0.0045, lz - 0.0065);
    for (let k = 0; k < 3; k++) {
      base.add(M.hub, rod(0.0046, 0.0062, 14), lx - 0.012 + k * 0.0105, H1 - 0.0075, lz - 0.0048, 0, 0, Math.PI / 2);
      base.add(M.alu, rod(0.0048, 0.001, 14), lx - 0.012 + k * 0.0105 + 0.0044, H1 - 0.0075, lz - 0.0048, 0, 0, Math.PI / 2);
    }
    for (const s of [-1, 1]) base.add(M.alu, softBox(0.0062, 0.0026, 0.026, 0.0012), lx + 0.02 + s * 0.0052, H1 + 0.0064, lz - 0.008, 0.25);
    // Etichetta di pelle con il nome
    base.add(M.tag, softBox(0.0036, 0.05, 0.032, 0.0015), hx + 0.0022, 0.108, 0.114);
    base.add(M.alu, softBox(0.0012, 0.026, 0.02, 0.0005), hx + 0.0043, 0.104, 0.114);
    // Quattro ruote doppie: due sulla base, due sul coperchio
    const wheel = (b, py) => {
      for (const s of [-1, 1]) {
        const z = s * 0.142;
        b.add(M.trim, softBox(0.014, 0.044, 0.056, 0.005), -hx - 0.002, py, z);
        b.add(M.trim, softBox(0.016, 0.02, 0.008, 0.003), -hx - 0.013, py, z);
        for (const k of [-1, 1]) {
          b.add(M.rubber, new THREE.CylinderGeometry(0.0182, 0.0182, 0.0105, 22), -hx - 0.0188, py, z + k * 0.0112, Math.PI / 2);
          b.add(M.hub, rod(0.0105, 0.0125, 18), -hx - 0.0188, py, z + k * 0.0112, Math.PI / 2);
        }
      }
    };
    wheel(base, 0.04);
    wheel(lid, 0.034);
    // Piedini di gomma sotto il guscio (sporgono di FOOT): sdraiata non tocca terra con il fondo
    for (const x of [-0.185, 0.185]) for (const z of [-0.125, 0.125]) base.add(M.rubber, new THREE.CylinderGeometry(0.0135, 0.0115, CASE.FOOT + 0.003, 18), x, 0.0015 - CASE.FOOT / 2, z);
    base.build(this.root);
    // Il coperchio si costruisce con la faccia nervata in basso e si capovolge: perno sulla cerniera
    this.lid = new THREE.Group();
    this.lid.position.set(0, SEAM, W / 2 - 0.004);
    const flip = new THREE.Group();
    flip.rotation.x = Math.PI;
    flip.position.set(0, H2, -(W / 2 - 0.004));
    lid.build(flip);
    this.lid.add(flip);
    this.root.add(this.lid);
    this.content = new THREE.Group();
    this.content.position.y = CASE_ROOM.y;
    this.root.add(this.content);
    this.k = 0;
    this.inner = null; // fodera, cinghie e rete: si costruiscono alla prima apertura
  }

  /** Interno: fodera delle due metà, cinghie con la fibbia, tasca a rete con la sua cerniera. */
  buildInside() {
    const { L, W, T, H1, SEAM, RC } = CASE, t = 0.0035, H2 = T - SEAM, hz = W / 2;
    const lining = PBR.fabric(0xb8ad9b, { rep: 26, bump: 0.35, sheen: 0.35 }), dark = PBR.fabric(0x2c3340, { rep: 26, bump: 0.35 }), lidLining = PBR.fabric(0xa69c8b, { rep: 26, bump: 0.35, sheen: 0.35 });
    const strap = PBR.webbing(0x20242c, { rep: 40 }), plastic = PBR.plastic(0x15171a, { rough: 0.4 }), alu = PBR.metal(0xc3c8cd, { rough: 0.3 });
    const base = new PbrBatch(), lid = new PbrBatch(), rf = 0.022;
    const tray = (b, m, H, floor) => b.add(m, loft(L, W, RC, [{ rings: [[t, H, -1, 0], [t, floor + rf, -1, 0], ...Array.from({ length: 6 }, (_, k) => { const a = (k / 5) * (Math.PI / 2); return [t + rf * (1 - Math.cos(a)), floor + rf * (1 - Math.sin(a)), -Math.cos(a), Math.sin(a)]; })], cap: true }], 8));
    tray(base, lining, H1 - 0.0005, 0.007);
    base.add(dark, loft(L, W, RC, [{ rings: [[t + 0.0008, H1 - 0.0004, -1, 0], [t + 0.0012, H1 - 0.016, -1, 0]] }], 8)); // bordino
    tray(lid, lidLining, H2 - 0.0005, 0.005);
    lid.add(dark, loft(L, W, RC, [{ rings: [[t + 0.0008, H2 - 0.0004, -1, 0], [t + 0.0012, H2 - 0.012, -1, 0]] }], 8));
    // Cinghie elastiche lungo la parete della cerniera e quella davanti, con la fibbia
    for (const x of [-0.1, 0.1]) {
      base.add(strap, softBox(0.024, 0.092, 0.0016, 0.0006), x, 0.066, hz - t - 0.0024);
      base.add(strap, softBox(0.024, 0.06, 0.0016, 0.0006), x, 0.05, -hz + t + 0.0024);
      base.add(plastic, softBox(0.036, 0.028, 0.0068, 0.0025), x, 0.098, hz - t - 0.0048);
      base.add(alu, softBox(0.02, 0.003, 0.0076, 0.001), x, 0.09, hz - t - 0.0052);
      base.add(plastic, softBox(0.03, 0.03, 0.006, 0.0025), x, 0.074, -hz + t + 0.0046);
    }
    this.inner = [...base.build(this.root, { cast: false })];
    // Tasca a rete del coperchio: la rete tesa da un bordo all'altro, bordo in fettuccia e cerniera
    const flip = this.lid.children[0];
    const edge = [{ rings: [[0.006, H2 - 0.012, 0, 1], [0.02, H2 - 0.012, 0, 1]] }];
    lid.add(strap, loft(L, W, RC, edge, 8));
    lid.add(strap, softBox(L - 0.05, 0.0014, 0.015, 0.0005), 0, H2 - 0.0116, 0.09);
    lid.add(alu, softBox(L - 0.07, 0.0012, 0.0024, 0.0005), 0, H2 - 0.0106, 0.09);
    lid.add(alu, softBox(0.028, 0.0026, 0.0062, 0.001), 0.17, H2 - 0.0096, 0.093);
    this.inner.push(...lid.build(flip, { cast: false }));
    const net = netTexture().clone();
    net.repeat.set(95, 95);
    net.userData.sharedAsset = false;
    net.needsUpdate = true;
    const netMat = new THREE.MeshStandardMaterial({ color: 0x343b47, map: net, transparent: true, roughness: 0.8, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false });
    const sheet = loft(L, W, RC, [{ rings: [[0.016, H2 - 0.0125, 0, 1]], cap: true }], 8);
    const P = sheet.attributes.position, uv = new Float32Array(P.count * 2);
    for (let i = 0; i < P.count; i++) { uv[i * 2] = P.getX(i); uv[i * 2 + 1] = P.getZ(i); }
    sheet.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const mesh = new THREE.Mesh(sheet, netMat);
    mesh.receiveShadow = true;
    flip.add(mesh);
    this.inner.push(mesh);
  }

  /** Apertura del coperchio: 0 chiusa, 1 aperta (un po' oltre la verticale). */
  setOpen(k) {
    if (k > 0 && !this.inner) this.buildInside();
    this.k = k;
    this.lid.rotation.x = CASE.OPEN * k;
    if (this.inner) for (const m of this.inner) m.visible = k > 0.001;
    this.content.visible = k > 0.001;
  }
}

/**
 * Valigia chiusa da tenere in mano per la maniglia (makeHeldItem 'suitcase'): appesa sotto l'origine, ruote a
 * y = −0,597, larghezza su Z. userData.case = la Suitcase sdraiata al suo interno.
 */
export function heldSuitcase() {
  const g = new THREE.Group(), c = new Suitcase();
  c.root.rotation.z = Math.PI / 2;
  c.root.position.set(CASE.T / 2, -0.31, 0.02);
  g.add(c.root);
  g.userData.case = c;
  return g;
}

/* ---------------------------------------------------------------------------------------------------------------
   Cassettiera
   --------------------------------------------------------------------------------------------------------------- */
/** Misure (m): fronte verso +Z, base a y = 0; TRAVEL = corsa di un cassetto; STAND = distanza delle anche dal fronte. */
export const CHEST = { W: 0.92, D: 0.48, H: 0.82, DRAWERS: 3, TRAVEL: 0.33, STAND: 0.64 };
/** Vano utile di un cassetto. */
export const DRAWER_ROOM = { w: 0.8, d: 0.375, h: 0.14 };
const BASE = 0.1, PITCH = (CHEST.H - 0.03 - BASE - 0.02) / 3;

/** Marmo lucido con venature morbide. */
function marble(color, vein) {
  const map = canvasTexture(`chest:marble:${color.toString(16)}`, 256, (g, w, h, rnd) => {
    g.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      let x = rnd() * w, y = rnd() * h, a = rnd() * 6.28;
      g.strokeStyle = vein;
      g.globalAlpha = 0.05 + rnd() * 0.2;
      g.lineWidth = 0.6 + rnd() * 3.4;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 9; k++) { a += (rnd() - 0.5) * 0.9; x += Math.cos(a) * 22; y += Math.sin(a) * 22; g.lineTo(x, y); }
      g.stroke();
    }
    g.globalAlpha = 1;
  }, { srgb: true });
  return new THREE.MeshPhysicalMaterial({ map, roughness: 0.16, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.08 });
}

/** Rumore periodico a celle nx × ny (valori 0-1, interpolazione morbida): x e y in 0-1. */
function lattice(rnd, nx, ny) {
  const v = Float32Array.from({ length: nx * ny }, () => rnd());
  return (x, y) => {
    x *= nx; y *= ny;
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const i = ((x0 % nx) + nx) % nx, j = (((y0 % ny) + ny) % ny) * nx, i1 = (i + 1) % nx, j1 = (((y0 + 1) % ny + ny) % ny) * nx;
    const a = v[j + i] + (v[j + i1] - v[j + i]) * sx, b = v[j1 + i] + (v[j1 + i1] - v[j1 + i]) * sx;
    return a + (b - a) * sy;
  };
}

/**
 * Impiallacciatura di legno: fibre sottili lungo U, fiamma ampia e poco contrastata, pori scuri. color = tinta media (sRGB),
 * flame = quanto si vede la fiamma, rep = ripetizioni per metro.
 */
function veneer(color, { rough = 0.55, varnish = 0, flame = 0.5, rep = 1.35, bump = 0.4 } = {}) {
  const S = 384, hex = color.toString(16).padStart(6, '0'), key = `chest:wood:${hex}:${flame}`, d = pbrDetail(), cr = (color >> 16) & 255, cg = (color >> 8) & 255, cb = color & 255;
  const draw = (height) => (g, w, h, rnd) => {
    const img = g.createImageData(w, h), D = img.data, warp = lattice(rnd, 3, 5), tone = lattice(rnd, 2, 9), fib = lattice(rnd, 7, 190), fine = lattice(rnd, 22, 384), blot = lattice(rnd, 5, 6);
    for (let y = 0; y < h; y++) {
      const v = y / h;
      for (let x = 0; x < w; x++) {
        const u = x / w, a = (v * 9 + (warp(u, v) - 0.5) * 3.2) * Math.PI * 2, ring = Math.pow(0.5 + 0.5 * Math.sin(a), 2.2), f = fib(u, v), q = fine(u, v), i = (y * w + x) * 4;
        if (height) D[i] = D[i + 1] = D[i + 2] = 70 + 90 * f + 70 * q - 26 * ring * flame;
        else {
          const k = 1.05 - 0.17 * flame * ring + 0.1 * (tone(u, v) - 0.5) + 0.13 * (f - 0.5) + 0.08 * (q - 0.5) + 0.06 * (blot(u, v) - 0.5);
          D[i] = cr * k; D[i + 1] = cg * (k - 0.02 * ring * flame); D[i + 2] = cb * (k - 0.05 * ring * flame);
        }
        D[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    for (let n = 0; n < 900; n++) {
      const x = rnd() * w, y = rnd() * h, l = 5 + rnd() * 16;
      g.fillStyle = height ? 'rgba(20,20,20,0.5)' : `rgba(30,16,6,${0.08 + rnd() * 0.2})`;
      g.fillRect(x, y, l, 0.8);
      if (x + l > w) g.fillRect(x - w, y, l, 0.8);
    }
  };
  const variant = (t) => { const c = t.clone(); c.repeat.set(rep, rep); c.anisotropy = d.aniso; c.needsUpdate = true; c.userData.sharedAsset = false; return c; };
  const o = { map: variant(canvasTexture(`${key}:c`, S, draw(false), { srgb: true })), roughness: rough, metalness: 0 };
  if (d.bump) { o.bumpMap = variant(canvasTexture(`${key}:h`, S, draw(true))); o.bumpScale = bump; }
  if (varnish) { o.clearcoat = varnish; o.clearcoatRoughness = 0.28; }
  return new THREE.MeshPhysicalMaterial(o);
}

/** Laccatura coprente: satinata o lucida a specchio. */
function lacquer(color, gloss = 0) {
  const d = pbrDetail(), o = { color, roughness: 0.42 - 0.3 * gloss, metalness: 0, clearcoat: 0.25 + 0.75 * gloss, clearcoatRoughness: 0.3 - 0.26 * gloss };
  if (d.bump && !gloss) { o.bumpMap = heightMap('plastic', 9); o.bumpScale = 0.14; }
  return new THREE.MeshPhysicalMaterial(o);
}

/** Stili: legni, metalli, piedi e maniglie secondo la casa (ceto della famiglia, variante delle case in vendita) e l'hotel. */
const CHEST_STYLES = {
  rich: () => ({ body: lacquer(0xe8dfcc), top: marble(0xe9e6df, '#8d8577'), inner: veneer(0xcda777), metal: PBR.brass(0xcf9f45, { rough: 0.24 }), legs: 'turned', panel: true, pull: 'ring' }),
  middle: () => ({ body: veneer(0x85583a, { varnish: 0.3, rough: 0.48, flame: 0.8 }), inner: veneer(0xd3b48a), metal: PBR.metal(0xb9b4aa, { rough: 0.32 }), legs: 'taper', pull: 'bar' }),
  worker: () => ({ body: veneer(0xc79a66, { varnish: 0.1, flame: 0.7 }), inner: veneer(0xdcc49a), knob: veneer(0x6b4529, { rep: 9 }), legs: 'plinth', pull: 'knob' }),
  poor: () => ({ body: veneer(0x9db0a5, { rough: 0.85, bump: 0.8, flame: 0.4 }), inner: veneer(0xc4aa80, { rough: 0.85 }), knob: lacquer(0xe6e2d8), legs: 'plinth', pull: 'knob' }),
  loft: () => ({ body: veneer(0xa8764b, { rough: 0.66, bump: 0.7, flame: 1 }), inner: veneer(0xc9a473), metal: PBR.metal(0x26272b, { rough: 0.5 }), legs: 'frame', pull: 'bar' }),
  rustic: () => ({ body: veneer(0x6e482b, { rough: 0.74, bump: 1, flame: 1, rep: 1.1 }), inner: veneer(0xae8657, { rough: 0.78 }), metal: PBR.metal(0x3a3633, { rough: 0.6 }), legs: 'block', panel: true, pull: 'ring' }),
  family: () => ({ body: lacquer(0xf0eee8), inner: veneer(0xe0c79d), knob: veneer(0xc99f6b, { rep: 9 }), feet: veneer(0xc99f6b), legs: 'taper', panel: true, pull: 'knob' }),
  design: () => ({ body: lacquer(0xf3f3f1, 1), inner: lacquer(0xd9d9d6), metal: PBR.metal(0x9aa0a6, { rough: 0.3 }), legs: 'plinth', pull: 'groove' }),
  hotel: () => ({ body: veneer(0x573624, { varnish: 0.55, rough: 0.42, flame: 0.8 }), top: marble(0x2b2622, '#b99f78'), inner: veneer(0xc59a68), metal: PBR.brass(0xc99a44, { rough: 0.22 }), legs: 'plinth', panel: true, pull: 'cup' }),
};

/** Anelli dei cassetti: raggio, distanza del bordo dal perno, angolo quando la mano li tira e quando toccano il legno. */
const RING = { r: 0.0225, l: 0.045, up: 1.25, rest: -0.1 };
/**
 * Maniglia sul frontale (cy = centro del fronte, z = faccia, h = altezza): ritorna il punto da afferrare. Gli anelli stanno
 * in un gruppo a parte (swing) che gira sul perno.
 */
function addPull(b, S, cy, z, h) {
  const m = S.metal || S.knob;
  if (S.pull === 'bar') {
    b.add(m, rod(0.0062, 0.2, 14), 0, cy + 0.012, z + 0.032, 0, 0, Math.PI / 2);
    for (const s of [-1, 1]) b.add(m, rod(0.005, 0.03, 12), s * 0.078, cy + 0.012, z + 0.016, Math.PI / 2);
    return [0, cy + 0.012, z + 0.032];
  }
  if (S.pull === 'cup') {
    // Coppetta d'ottone: mezza calotta aperta in basso, con la bocca bordata e la placca
    const dome = m.clone(); // si vede anche l'interno, dove entrano le dita
    dome.side = THREE.DoubleSide;
    b.add(dome, new THREE.SphereGeometry(0.056, 32, 16, 0, Math.PI, 0, Math.PI / 2), 0, cy, z, 0, 0, 0, { sx: 1, sy: 0.68, sz: 0.6 });
    b.add(m, new THREE.TorusGeometry(0.056, 0.0022, 8, 32, Math.PI).rotateX(Math.PI / 2), 0, cy, z, 0, 0, 0, { sz: 0.6 });
    for (const s of [-1, 1]) b.add(m, softBox(0.018, 0.018, 0.003, 0.0012), s * 0.06, cy + 0.008, z + 0.001);
    return [0, cy + 0.018, z + 0.012]; // le punte delle dita stanno dentro la coppetta
  }
  if (S.pull === 'ring') {
    const q = new PbrBatch(), y = cy + 0.016, p = [-0.16, y - RING.l * Math.cos(RING.up), z + 0.008 + RING.l * Math.sin(RING.up)];
    p.swing = new THREE.Group();
    p.swing.position.set(0, y, z + 0.008);
    for (const s of [-1, 1]) {
      b.add(m, rod(0.017, 0.004, 24), s * 0.16, y, z + 0.002, Math.PI / 2);
      b.add(m, new THREE.SphereGeometry(0.0075, 14, 10), s * 0.16, y, z + 0.008);
      q.add(m, new THREE.TorusGeometry(RING.r, 0.003, 10, 32), s * 0.16, -RING.r, 0);
    }
    q.build(p.swing);
    return p;
  }
  if (S.pull === 'knob') {
    const prof = [[0, 0], [0.011, 0], [0.0095, 0.008], [0.0125, 0.013], [0.0185, 0.019], [0.0195, 0.0245], [0.016, 0.0295], [0.008, 0.032], [0, 0.0326]].map(([r, y]) => new THREE.Vector2(r, y));
    for (const s of [-1, 1]) b.add(m, new THREE.LatheGeometry(prof, 26), s * 0.17, cy + 0.004, z, Math.PI / 2);
    return [-0.17, cy + 0.004, z + 0.017];
  }
  return [0, cy + h / 2 - 0.008, z + 0.002]; // gola: si apre dal bordo alto
}

/**
 * Cassettiera a tre cassetti. root = mobile (fronte verso +Z); drawers[i] (0 = in alto) = { group, content, pull, y } con
 * content = gruppo degli oggetti (origine al centro del fondo) e pull = punto della maniglia nello spazio del cassetto.
 * setOpen(i, 0-1) fa scorrere il cassetto; swing(i, dt, held) muove gli anelli delle maniglie.
 */
export class ChestOfDrawers {
  constructor(style = 'middle') {
    const S = (CHEST_STYLES[style] || CHEST_STYLES.middle)(), { W, D, H } = CHEST, side = 0.022, zf = D / 2, metal = S.metal || PBR.metal(0xb7bcc1);
    this.root = new THREE.Group();
    this.root.name = 'chest';
    this.pullKind = S.pull; // tipo di maniglia: decide come la mano la afferra (PULLS in storage.js)
    const b = new PbrBatch(), top = S.top || S.body, mid = BASE + (H - 0.03 - BASE) / 2, ch = H - 0.03 - BASE;
    // Struttura: fianchi, fondo, schiena, traverse tra i cassetti, piano sporgente
    for (const s of [-1, 1]) b.add(S.body, softBox(side, ch, D, 0.0025), s * (W / 2 - side / 2), mid, 0);
    b.add(S.body, softBox(W - 2 * side, 0.02, D - 0.004, 0.002), 0, BASE + 0.01, 0);
    b.add(S.inner, softBox(W - 2 * side, ch - 0.02, 0.008, 0.001), 0, mid + 0.01, -zf + 0.006);
    for (let i = 1; i < 3; i++) b.add(S.body, softBox(W - 2 * side, 0.012, 0.05, 0.001), 0, BASE + 0.02 + PITCH * i, zf - 0.028);
    b.add(S.body, softBox(W - 2 * side, 0.012, D - 0.02, 0.001), 0, H - 0.036, -0.004);
    b.add(top, softBox(W + 0.028, 0.03, D + 0.022, S.top ? 0.006 : 0.004, 4), 0, H - 0.015, 0.005);
    // Piedi
    const feet = S.feet || S.body;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = sx * (W / 2 - 0.05), z = sz * (D / 2 - 0.05);
      if (S.legs === 'turned') {
        const prof = [[0, 0], [0.013, 0], [0.0165, 0.012], [0.0135, 0.022], [0.012, 0.03], [0.0225, 0.05], [0.0275, 0.066], [0.0245, 0.08], [0.018, 0.086], [0.025, 0.093], [0.025, BASE + 0.002]].map(([r, y]) => new THREE.Vector2(r, y));
        b.add(feet, new THREE.LatheGeometry(prof, 22), x, 0, z);
      } else if (S.legs === 'taper') b.add(feet, new THREE.CylinderGeometry(0.021, 0.0125, BASE + 0.012, 18), x + sx * 0.008, BASE / 2, z + sz * 0.008, sz * 0.14, 0, -sx * 0.14);
      else if (S.legs === 'block') b.add(feet, softBox(0.07, BASE + 0.004, 0.07, 0.006), sx * (W / 2 - 0.036), BASE / 2, sz * (D / 2 - 0.036));
      else if (S.legs === 'frame') {
        b.add(metal, softBox(0.024, BASE + 0.006, 0.024, 0.002), sx * (W / 2 - 0.013), BASE / 2, sz * (D / 2 - 0.013));
      }
    }
    if (S.legs === 'frame') for (const s of [-1, 1]) b.add(metal, softBox(0.022, 0.022, D - 0.03, 0.002), s * (W / 2 - 0.013), 0.012, 0);
    if (S.legs === 'plinth') b.add(style === 'design' ? metal : S.body, softBox(W - 0.05, BASE + 0.004, D - 0.07, 0.003), 0, BASE / 2, -0.02);
    b.build(this.root);

    const fw = W - 2 * side - 0.006, fh = PITCH - 0.005, bw = fw - 0.02, depth = 0.4, zb = zf - 0.022;
    this.drawers = Array.from({ length: 3 }, (_, i) => {
      const g = new THREE.Group(), y0 = BASE + 0.02 + (2 - i) * PITCH + 0.0025, q = new PbrBatch(), cy = fh / 2, sh = 0.158;
      g.position.y = y0;
      // Frontale con l'eventuale cornice, sponde ad incastro, fondo e guide d'acciaio
      const low = S.pull === 'groove' ? 0.014 : 0;
      q.add(S.body, softBox(fw, fh - low, 0.02, 0.0028), 0, cy - low / 2, zf - 0.012);
      if (S.panel) {
        for (const s of [-1, 1]) {
          q.add(S.body, softBox(fw, 0.034, 0.007, 0.0024), 0, cy + s * (fh / 2 - 0.017), zf + 0.0005);
          q.add(S.body, softBox(0.04, fh, 0.007, 0.0024), s * (fw / 2 - 0.02), cy, zf + 0.0005);
        }
      }
      for (const s of [-1, 1]) {
        q.add(S.inner, softBox(0.012, sh, depth, 0.0018), s * (bw / 2 - 0.006), 0.006 + sh / 2, zb - depth / 2);
        q.add(metal, softBox(0.005, 0.02, depth - 0.02, 0.0008), s * (bw / 2 + 0.0035), 0.07, zb - depth / 2);
      }
      q.add(S.inner, softBox(bw - 0.022, sh - 0.012, 0.012, 0.0018), 0, 0.006 + sh / 2 - 0.004, zb - depth + 0.006);
      q.add(S.inner, softBox(bw - 0.022, sh - 0.012, 0.01, 0.0018), 0, 0.006 + sh / 2 - 0.004, zb - 0.004);
      q.add(S.inner, softBox(bw - 0.022, 0.006, depth - 0.02, 0.0008), 0, 0.012, zb - depth / 2);
      const p = addPull(q, S, cy, S.panel ? zf - 0.0015 : zf - 0.002, fh);
      q.build(g);
      const content = new THREE.Group();
      content.position.set(0, 0.0152, zb - 0.0095 - (depth - 0.022) / 2);
      g.add(content);
      if (p.swing) g.add(p.swing);
      this.root.add(g);
      return { group: g, content, y: y0, k: 0, pull: new THREE.Vector3(...p), ring: p.swing ? { node: p.swing, a: 0, w: 0, v: 0, k: 0 } : null };
    });
  }

  setOpen(i, k) {
    const d = this.drawers[i];
    d.k = k;
    d.group.position.z = CHEST.TRAVEL * k;
  }

  /** Anelli: la mano li solleva (held); lasciati oscillano come pendoli, spinti anche dalle frenate del cassetto. */
  swing(i, dt, held = false) {
    const d = this.drawers[i], R = d.ring;
    if (!R || dt <= 0) return;
    const v = ((d.k - R.k) * CHEST.TRAVEL) / dt, acc = THREE.MathUtils.clamp((v - R.v) / dt, -12, 12), n = Math.ceil(dt * 120), h = dt / n;
    R.k = d.k; R.v = v;
    for (let j = 0; j < n; j++) {
      if (held) { R.a += (RING.up - R.a) * (1 - Math.exp(-22 * h)); R.w = 0; continue; }
      R.w += (-(9.81 * Math.sin(R.a) + acc * Math.cos(R.a)) / 0.034 - 6 * R.w) * h;
      R.a = Math.min(1.5, R.a + R.w * h);
      if (R.a < RING.rest) { R.a = RING.rest; R.w *= -0.25; }
    }
    R.node.rotation.x = -R.a;
  }

  /** Tutto chiuso e fermo. */
  reset() {
    this.drawers.forEach((d, i) => {
      this.setOpen(i, 0);
      if (d.ring) { Object.assign(d.ring, { a: 0, w: 0, v: 0, k: 0 }); d.ring.node.rotation.x = 0; }
    });
  }
}
