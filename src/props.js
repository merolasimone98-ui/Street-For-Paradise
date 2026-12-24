// Oggetti dell'inventario in 3D, a grandezza naturale, per quando li riponi in valigia o nei cassetti (storage.js).
// Il cibo è quello di handfood.js, attrezzi e armi quelli di tools.js, i caschi quelli di makeHelmet; qui ci sono
// i modelli PBR di tutto il resto: medicinali con la scatola stampata, coperta, tenda, sacco a pelo, fiori, candele, medaglie…
// itemModel(id) ritorna un gruppo appoggiato a terra (base a y = 0, centrato in X e Z, lato lungo su X); userData.size = misure.
import * as THREE from 'three';
import { PBR, PbrBatch, canvasTexture, prng, rod, softBox } from './pbrtex.js';
import { HELMETS, ITEMS } from './items.js';
import { makeHeldItem, makeHelmet } from './characters.js';
import { buildHeldFood, handFoodInfo } from './handfood.js';
import { foodIdOf } from './meal.js';
import { makeCup, trophyMetal } from './podiumfx.js';
import { canLay, layTool } from './tools.js';
import { getLanguage, tr } from './i18n.js';
import { goodModel, hasGoodModel } from './goodsart.js';

const V2 = (r, y) => new THREE.Vector2(r, y);
const lathe = (pts, seg = 32) => new THREE.LatheGeometry(pts.map(([r, y]) => V2(r, y)), seg);

/* ---------------------------------------------------------------------------------------------------------------
   Confezioni stampate
   --------------------------------------------------------------------------------------------------------------- */
/** Testo che si rimpicciolisce per stare nella larghezza data. */
function fit(g, text, x, y, max, size, font = 'Oswald, sans-serif', weight = 600) {
  let s = size;
  do { g.font = `${weight} ${s}px ${font}`; s -= 1; } while (s > 6 && g.measureText(text).width > max);
  g.fillText(text, x, y);
}

/**
 * Scatola di cartoncino w × h × d con la grafica su un'unica texture: fronte (0, 0, w, h), fianco a destra (d × h), coperchio
 * sotto (w × d). draw(g, F, S, T) disegna le tre facce ([x, y, larghezza, altezza] in pixel). Il fronte guarda +Z.
 */
function carton(key, w, h, d, draw, px = 2600) {
  const W = Math.round((w + d) * px), H = Math.round((h + d) * px), fw = Math.round(w * px), fh = Math.round(h * px);
  const map = canvasTexture(`prop:${key}:${getLanguage()}`, W, (g) => draw(g, [0, 0, fw, fh], [fw, 0, W - fw, fh], [0, fh, fw, H - fh]), { srgb: true, w: W, h: H });
  const geo = new THREE.BoxGeometry(w, h, d), uv = geo.attributes.uv, R = { f: [0, 0, fw, fh], s: [fw, 0, W, fh], t: [0, fh, fw, H] };
  ['s', 's', 't', 't', 'f', 'f'].forEach((k, face) => {
    const [x0, y0, x1, y1] = R[k];
    for (let i = 0; i < 4; i++) {
      const n = face * 4 + i, u = uv.getX(n), v = uv.getY(n);
      uv.setXY(n, (x0 + 1 + (x1 - x0 - 2) * u) / W, 1 - (y1 - 1 - (y1 - y0 - 2) * v) / H);
    }
  });
  return { geo, mat: PBR.paper(0xffffff, { map, rough: 0.52, bump: 0.05 }) };
}

/** Astuccio di un farmaco: fascia colorata, nome, dosaggio e simbolo. */
function drugBox(g, F, S, T, { name, sub, a, b, n }) {
  g.fillStyle = '#fbfbf8'; g.fillRect(F[0], F[1], F[2] + S[2], F[3] + T[3]);
  const [x, y, w, h] = F;
  g.fillStyle = a; g.fillRect(x, y + h * 0.72, w, h * 0.28);
  g.fillStyle = b; g.beginPath(); g.moveTo(x + w * 0.62, y + h * 0.72); g.lineTo(x + w * 0.8, y + h * 0.28); g.lineTo(x + w, y + h * 0.28); g.lineTo(x + w, y + h * 0.72); g.fill();
  g.fillStyle = a; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  fit(g, name, x + w * 0.05, y + h * 0.4, w * 0.72, h * 0.3);
  g.fillStyle = '#3a3f46'; fit(g, sub, x + w * 0.05, y + h * 0.61, w * 0.55, h * 0.15, 'Inter, sans-serif', 500);
  g.fillStyle = '#fff'; fit(g, n, x + w * 0.05, y + h * 0.92, w * 0.6, h * 0.16, 'Inter, sans-serif', 600);
  for (const [sx, sy, sw, sh] of [S, T]) {
    g.fillStyle = a; g.fillRect(sx, sy, sw, sh * 0.24);
    g.fillStyle = '#4a4f57';
    for (let i = 0; i < 4; i++) g.fillRect(sx + sw * 0.12, sy + sh * (0.4 + i * 0.12), sw * (i % 2 ? 0.55 : 0.74), Math.max(1, sh * 0.03));
  }
}

/** Blister d'alluminio con le compresse sporgente dalla scatola. */
function blister(b, x, y, z, colors, round = true) {
  const foil = PBR.metal(0xd2d6da, { rough: 0.38, rep: 12 });
  b.add(foil, softBox(0.1, 0.0009, 0.042, 0.0004), x, y, z);
  const mats = colors.map((c) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.12 }));
  for (let i = 0; i < 10; i++) {
    const px = x - 0.038 + (i % 5) * 0.019, pz = z - 0.0098 + Math.floor(i / 5) * 0.0196;
    b.add(mats[i % mats.length], round ? new THREE.SphereGeometry(0.0062, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2) : new THREE.CapsuleGeometry(0.0036, 0.008, 4, 10).rotateX(Math.PI / 2), px, y + (round ? 0.0004 : 0.0024), pz, 0, 0, 0, round ? { sy: 0.7 } : {});
  }
}

/** Etichetta avvolta attorno a una bottiglia (raggio r, altezza h). */
function wrapLabel(b, key, r, h, y, draw, sweep = Math.PI * 1.5) {
  const W = 420, H = Math.round((W * h) / (r * sweep));
  const map = canvasTexture(`prop:${key}:${getLanguage()}`, W, draw, { srgb: true, w: W, h: H });
  b.add(PBR.paper(0xffffff, { map, rough: 0.6, bump: 0.05 }), new THREE.CylinderGeometry(r, r, h, 40, 1, true, -sweep / 2, sweep), 0, y, 0, 0, 0, 0, { uv: 'keep' });
}

/** Bustina trasparente con la chiusura a pressione, sdraiata: w × d; il contenuto sta tra i due fogli. */
function zipBag(b, w, d, h, strip = 0xd23b3b) {
  const film = PBR.clear(0xf2f6f8, { opacity: 0.26, rough: 0.16 });
  const sheet = new THREE.PlaneGeometry(w, d, 14, 12).rotateX(-Math.PI / 2), P = sheet.attributes.position, rnd = prng(911);
  for (let i = 0; i < P.count; i++) {
    const kx = 1 - Math.pow((2 * P.getX(i)) / w, 4), kz = 1 - Math.pow((2 * P.getZ(i)) / d, 4);
    P.setY(i, 0.001 + h * Math.pow(Math.max(0, kx * kz), 0.6) + (rnd() - 0.5) * 0.0012 * kx * kz);
  }
  sheet.computeVertexNormals();
  b.add(film, sheet, 0, 0, 0);
  b.add(film, softBox(w, 0.0006, d, 0.0002), 0, 0.0004, 0);
  b.add(PBR.plastic(strip, { rough: 0.3 }), softBox(0.0022, 0.0022, d, 0.0008), -w / 2 + 0.008, 0.002, 0);
  b.add(film, softBox(0.012, 0.0008, d, 0.0002), -w / 2 - 0.004, 0.002, 0);
}

/* ---------------------------------------------------------------------------------------------------------------
   Tessuti arrotolati e piegati
   --------------------------------------------------------------------------------------------------------------- */
/** Sacca cilindrica sdraiata lungo X: grinze lungo il corpo, capi arrotondati e increspati dalla coulisse. */
function sack(R, L, seed, pleats = 13) {
  const nu = 40, nv = 56, pos = [], idx = [], rnd = prng(seed), ph = Array.from({ length: 6 }, () => rnd() * 6.28);
  for (let i = 0; i <= nu; i++) {
    const s = i / nu, x = (s - 0.5) * L, e = Math.min(s, 1 - s) * L, k = Math.min(1, e / (R * 0.62)), body = Math.sqrt(Math.max(0, 1 - (1 - k) * (1 - k)));
    for (let j = 0; j <= nv; j++) {
      const a = (j / nv) * Math.PI * 2, end = 1 - k;
      const wr = 0.012 * Math.sin(3 * a + 5 * s * 6.28 + ph[0]) + 0.008 * Math.sin(5 * a - 9 * s * 6.28 + ph[1]) + 0.006 * Math.sin(2 * a + 17 * s * 6.28 + ph[2]);
      const r = R * Math.max(0.1, body) * (1 + wr * (1 - end) + 0.075 * end * Math.sin(pleats * a + ph[3]));
      pos.push(x, Math.cos(a) * r, Math.sin(a) * r);
    }
  }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Giuntura a 0/360°: stessa normale sui due lati
  const n = g.attributes.normal;
  for (let i = 0; i <= nu; i++) {
    const a = i * (nv + 1), b = a + nv, x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1;
    n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l);
  }
  return g;
}

/** Fascia attorno a un cilindro lungo X. */
const bandX = (r, w) => new THREE.CylinderGeometry(r, r, w, 44, 1, true).rotateZ(Math.PI / 2);

/* ---------------------------------------------------------------------------------------------------------------
   Fiori
   --------------------------------------------------------------------------------------------------------------- */
/** Petalo: lamina curva lunga l (lungo +Y), larga w; cup = concavità, bend = quanto si apre all'indietro. */
function petal(l, w, cup = 0.3, bend = 0.4, tip = 0.6) {
  const nu = 4, nv = 6, pos = [], idx = [];
  for (let j = 0; j <= nv; j++) {
    const t = j / nv, ww = w * Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + t * (1 - 0.12 * tip))), 0.75) * 0.5, y = l * t * (1 - 0.18 * bend * t), z = bend * l * 0.55 * t * t;
    for (let i = 0; i <= nu; i++) { const s = (i / nu) * 2 - 1; pos.push(s * ww, y, z - cup * ww * (s * s) * -1 - cup * ww); }
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const petalMat = (color, rough = 0.62) => new THREE.MeshPhysicalMaterial({ color, roughness: rough, side: THREE.DoubleSide, sheen: 0.5, sheenRoughness: 0.5, sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.5) });

/** Corolle: funzioni che aggiungono un fiore con il centro nell'origine e l'asse +Y. */
const BLOOM = {
  margherite: (put, M, rnd) => {
    for (let i = 0; i < 14; i++) put(M.a, petal(0.026, 0.0092, 0.25, 0.22), 0, 0.001, 0, 1.32 + rnd() * 0.16, (i / 14) * Math.PI * 2 + rnd() * 0.1);
    put(M.b, new THREE.SphereGeometry(0.0088, 16, 9, 0, Math.PI * 2, 0, Math.PI / 2), 0, 0.001, 0, 0, 0, 0.75);
  },
  crisantemi: (put, M, rnd) => {
    for (const [n, l, w, tilt, y] of [[18, 0.03, 0.0074, 1.42, 0], [17, 0.027, 0.007, 1.08, 0.003], [14, 0.023, 0.0066, 0.74, 0.005], [10, 0.018, 0.006, 0.4, 0.007], [6, 0.013, 0.005, 0.12, 0.008]]) {
      for (let i = 0; i < n; i++) put(rnd() < 0.24 ? M.b : M.a, petal(l * (0.92 + rnd() * 0.14), w, 0.7, -0.35), 0, y, 0, tilt + (rnd() - 0.5) * 0.12, (i / n) * Math.PI * 2 + tilt * 3);
    }
  },
  gigli: (put, M, rnd) => {
    for (let i = 0; i < 6; i++) put(M.a, petal(0.056, i % 2 ? 0.024 : 0.019, 0.5, 0.95, 1), 0, 0, 0, 0.5, (i / 6) * Math.PI * 2);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4;
      put(M.leaf, rod(0.0007, 0.034, 5), Math.cos(a) * 0.006, 0.018, Math.sin(a) * 0.006, 0, 0, 1, Math.sin(a) * 0.3, -Math.cos(a) * 0.3);
      put(M.b, new THREE.CapsuleGeometry(0.0013, 0.005, 3, 6), Math.cos(a) * 0.011, 0.034 + rnd() * 0.003, Math.sin(a) * 0.011, 1.3, a);
    }
  },
  mazzo_rose: (put, M, rnd) => {
    put(M.a, new THREE.SphereGeometry(0.0105, 14, 10), 0, 0.017, 0, 0, 0, 1.25);
    for (const [n, l, w, tilt, y, bend] of [[3, 0.026, 0.023, 0.06, 0.004, -0.12], [4, 0.028, 0.026, 0.2, 0.003, -0.02], [5, 0.029, 0.029, 0.42, 0.001, 0.22], [6, 0.028, 0.03, 0.72, 0, 0.55]]) {
      for (let i = 0; i < n; i++) put(M.a, petal(l, w, 0.85, bend, 0.35), 0, y, 0, tilt, (i / n) * Math.PI * 2 + tilt * 5 + rnd() * 0.2);
    }
    for (let i = 0; i < 5; i++) put(M.leaf, petal(0.017, 0.005, 0.2, 0.6, 1), 0, 0, 0, 1.25, (i / 5) * Math.PI * 2);
  },
};
const FLOWERS = {
  margherite: { s: 1.45, a: 0xfbfaf4, b: 0xf0b323, n: 10, spread: 0.054, paper: 0xd8c39a, ribbon: 0x5b9a4b },
  crisantemi: { s: 1.2, a: 0xc9628f, b: 0xe9a9c6, n: 7, spread: 0.054, paper: 0xf3ece2, ribbon: 0xa24a77 },
  gigli: { s: 1.05, a: 0xfcfbf6, b: 0xb5601f, n: 6, spread: 0.052, paper: 0xdfe6df, ribbon: 0xf5f1e4 },
  mazzo_rose: { s: 1.12, a: 0x9c0a18, b: 0x9c0a18, n: 12, spread: 0.056, paper: 0x2c2a2b, ribbon: 0xb01e2c },
};

/** Mazzo sdraiato lungo X: corolle verso +X, carta a cono con l'orlo mosso, gambi e nastro. */
function bouquet(kind) {
  const F = FLOWERS[kind], g = new THREE.Group(), b = new PbrBatch(), rnd = prng(kind.length * 131 + 7), S = F.s;
  const M = { a: petalMat(F.a), b: petalMat(F.b), leaf: petalMat(0x3f6d33, 0.7), stem: PBR.plastic(0x4c7a38, { rough: 0.65 }) };
  const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), m = new THREE.Matrix4(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const tie = new THREE.Vector3(-0.07, 0, 0);
  for (let i = 0; i < F.n; i++) {
    const a = i * 2.39996, r = F.spread * Math.sqrt((i + 0.35) / F.n), hy = Math.cos(a) * r, hz = Math.sin(a) * r, hx = 0.125 - r * 0.55 + rnd() * 0.012;
    const head = new THREE.Vector3(hx, hy, hz), from = tie.clone().add(new THREE.Vector3(0, -hy * 0.12, -hz * 0.12));
    dir.copy(head).sub(from).normalize();
    // Gambo dal nastro al fiore e la parte che esce sotto
    const len = head.distanceTo(from), foot = 0.075 + rnd() * 0.02;
    m.compose(from.clone().addScaledVector(dir, (len - foot) / 2), q.setFromUnitVectors(up, dir), one);
    b.add(M.stem, rod(0.0018, len + foot, 6).applyMatrix4(m));
    dir.lerp(new THREE.Vector3(1, hy * 6, hz * 6).normalize(), 0.6).normalize();
    q.setFromUnitVectors(up, dir);
    BLOOM[kind]((mat, geo, x, y, z, tilt = 0, yaw = 0, sy = 1, rx = 0, rz = 0) => {
      geo.scale(S, S * sy, S);
      e.set(tilt + rx, yaw, rz, 'YXZ');
      geo.applyMatrix4(m.makeRotationFromEuler(e)).translate(x * S, y * S, z * S).applyMatrix4(m.compose(head, q, one));
      b.add(mat, geo);
    }, M, rnd);
    if (i % 2 === 0) {
      p.lerpVectors(from, head, 0.88);
      const leaf = petal(0.046, 0.016, 0.25, 0.5, 1);
      leaf.applyMatrix4(m.makeRotationFromEuler(e.set(0.75, rnd() * 6.28, 0, 'YXZ'))).applyMatrix4(m.compose(p, q, one));
      b.add(M.leaf, leaf);
    }
  }
  // Carta: cono aperto con l'orlo ondulato, più lungo dietro
  const nu = 48, nv = 7, pos = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const t = j / nv, a = (i / nu) * Math.PI * 2, wave = Math.sin(a * 7) * 0.006 * t * t + Math.sin(a * 3 + 1) * 0.005 * t, r = 0.0135 + (F.spread + 0.01 - 0.0135) * Math.pow(t, 0.85) + wave;
    pos.push(-0.105 + 0.172 * t + (Math.cos(a) < 0 ? 0.02 * -Math.cos(a) * t : 0) + Math.sin(a * 5) * 0.004 * t, Math.cos(a) * r, Math.sin(a) * r);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, c = a + nu + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
  const wrap = new THREE.BufferGeometry();
  wrap.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  wrap.setIndex(idx);
  wrap.computeVertexNormals();
  const paper = PBR.paper(F.paper, { rough: 0.74, rep: 7, bump: 0.3 });
  paper.side = THREE.DoubleSide;
  b.add(paper, wrap);
  const satin = new THREE.MeshPhysicalMaterial({ color: F.ribbon, roughness: 0.34, sheen: 1, sheenRoughness: 0.3, sheenColor: new THREE.Color(0xffffff), side: THREE.DoubleSide });
  b.add(satin, bandX(0.0168, 0.017), -0.082);
  for (const s of [-1, 1]) {
    b.add(satin, new THREE.TorusGeometry(0.012, 0.0032, 6, 20), -0.082, 0.017, s * 0.013, 0, 0, 0, { sx: 0.7, sy: 0.6, sz: 2.2 });
    b.add(satin, softBox(0.046, 0.0009, 0.009, 0.0003), -0.106, 0.0165, s * 0.01, 0, s * 0.35, 0.12);
  }
  b.build(g);
  return g;
}

/** Mazzo sistemato in un vaso (origine all'imboccatura, gambi verso il basso); withered = fiori appassiti che pendono. */
export function vaseFlowers(kind, { withered = false, seed = 1 } = {}) {
  const F = FLOWERS[kind] || FLOWERS.margherite, bloom = BLOOM[kind] || BLOOM.margherite, g = new THREE.Group(), b = new PbrBatch(), rnd = prng(kind.length * 53 + seed * 17), s = F.s * (withered ? 1.05 : 1.3);
  const dry = (c, k = 0.72) => (withered ? new THREE.Color(c).lerp(new THREE.Color(0x6e4f2c), k).getHex() : c);
  const M = { a: petalMat(dry(F.a)), b: petalMat(dry(F.b)), leaf: petalMat(dry(0x3f6d33, 0.6), 0.7), stem: PBR.plastic(dry(0x4c7a38, 0.55), { rough: 0.65 }) };
  const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), e = new THREE.Euler(), m = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < F.n; i++) {
    const a = i * 2.39996 + seed, k = Math.sqrt((i + 0.4) / F.n), out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), r = 0.02 + (withered ? 0.17 : 0.135) * k, y = (withered ? 0.2 : 0.31) - 0.13 * k * k + rnd() * 0.02;
    const foot = out.clone().multiplyScalar(0.018).setY(-0.17), mid = out.clone().multiplyScalar(0.03 + r * 0.3).setY(y * (withered ? 0.95 : 0.55)), head = out.clone().multiplyScalar(r).setY(y);
    const curve = new THREE.QuadraticBezierCurve3(foot, mid, head);
    b.add(M.stem, new THREE.TubeGeometry(curve, 9, 0.0021, 6));
    const dir = withered ? out.clone().multiplyScalar(0.9).setY(-0.35).normalize() : out.clone().multiplyScalar(0.75 * k).setY(1).normalize();
    q.setFromUnitVectors(up, dir);
    bloom((mat, geo, x, y0, z, tilt = 0, yaw = 0, sy = 1, rx = 0, rz = 0) => {
      geo.scale(s, s * sy, s);
      e.set(tilt + rx, yaw, rz, 'YXZ');
      geo.applyMatrix4(m.makeRotationFromEuler(e)).translate(x * s, y0 * s, z * s).applyMatrix4(m.compose(head, q, one));
      b.add(mat, geo);
    }, M, rnd);
    for (const t of i % 2 ? [0.62] : [0.55, 0.78]) {
      const leaf = petal(0.06, 0.02, 0.25, 0.5, 1), at = curve.getPoint(t);
      leaf.applyMatrix4(m.makeRotationFromEuler(e.set(withered ? 1.7 : 0.8, a + rnd() * 2, 0, 'YXZ'))).translate(at.x, at.y, at.z);
      b.add(M.leaf, leaf);
    }
  }
  b.build(g);
  return g;
}

/* ---------------------------------------------------------------------------------------------------------------
   Ricette: una funzione per oggetto, b = PbrBatch da riempire (oppure ritorna direttamente un gruppo)
   --------------------------------------------------------------------------------------------------------------- */
const nameOf = (id) => tr(ITEMS[id].name).toUpperCase();
const pillBox = (id, sub, a, bb, n, colors, round) => (b) => {
  const c = carton(id, 0.112, 0.052, 0.021, (g, F, S, T) => drugBox(g, F, S, T, { name: nameOf(id), sub, a, b: bb, n }));
  b.add(c.mat, c.geo, 0, 0.0105, 0, -Math.PI / 2, 0, 0, { uv: 'keep' });
  blister(b, 0.034, 0.0008 + 0.0045, 0.008, colors, round);
};

/** Medaglia sdraiata con il nastro ripiegato: place = 1 oro, 2 argento, 3 bronzo. */
const medal = (place) => (b) => {
  // Sdraiata a faccia in su rifletterebbe solo il cielo (l'oro diventa verde): meno specchio e più colore proprio
  const metal = Object.assign(trophyMetal(place), { metalness: 0.62, roughness: 0.32, envMapIntensity: 1 }), x = 0.052;
  b.add(metal, lathe([[0, 0], [0.032, 0], [0.0345, 0.001], [0.035, 0.0028], [0.0338, 0.0042], [0.0316, 0.0044], [0.0304, 0.0033], [0, 0.0033]], 48), x, 0.0012, 0);
  // Rilievi: corona d'alloro e stella
  for (let i = 0; i < 18; i++) {
    const a = 0.55 + (i / 17) * (Math.PI * 2 - 1.1);
    b.add(metal, new THREE.SphereGeometry(0.0032, 10, 6), x + Math.cos(a) * 0.0245, 0.0046, Math.sin(a) * 0.0245, 0, -a + 0.6, 0, { sx: 0.5, sy: 0.32, sz: 1.25 });
  }
  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2, r = i % 2 ? 0.0062 : 0.0145; if (i) star.lineTo(Math.cos(a) * r, Math.sin(a) * r); else star.moveTo(r, 0); }
  b.add(metal, new THREE.ExtrudeGeometry(star, { depth: 0.0007, bevelEnabled: true, bevelThickness: 0.0008, bevelSize: 0.0009, bevelSegments: 2 }), x, 0.0042, 0, -Math.PI / 2);
  b.add(metal, new THREE.TorusGeometry(0.0062, 0.0013, 8, 20), x - 0.0385, 0.0032, 0, Math.PI / 2 - 0.2);
  // Nastro di raso a tre bande: due capi che si aprono e un'ansa in fondo
  const satin = (c) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.4, sheen: 1, sheenRoughness: 0.35, sheenColor: new THREE.Color(0xffffff) });
  const red = satin(0xa31523), white = satin(0xf3efe4), blue = satin(0x1e4f9c);
  for (const s of [-1, 1]) for (const [m, o] of [[blue, -0.0066], [white, 0], [red, 0.0066]]) {
    b.add(m, softBox(0.128, 0.0011, 0.0068, 0.0004), -0.05 - Math.sin(s * 0.17) * o, 0.0022 + (s + 1) * 0.0008, s * 0.0135 + Math.cos(0.17) * o, 0, s * 0.17, 0);
  }
  for (const [m, o] of [[blue, -0.0066], [white, 0], [red, 0.0066]]) b.add(m, softBox(0.0068, 0.0011, 0.05, 0.0004), -0.112 + o, 0.0046, 0);
};

/** Coppa in miniatura del podio, nel metallo del piazzamento. */
const trophy = (place) => () => {
  const c = makeCup();
  if (place > 1) {
    const m = trophyMetal(place);
    m.side = THREE.DoubleSide;
    let gold = null;
    c.traverse((o) => { if (o.isMesh && o.material.metalness > 0.9) { gold = o.material; o.material = m; } });
    if (gold) gold.dispose();
  }
  return c;
};

const RECIPES = {
  cerotti: (b) => {
    const c = carton('cerotti', 0.098, 0.064, 0.026, (g, F, S, T) => {
      g.fillStyle = '#1f8a5b'; g.fillRect(0, 0, F[2] + S[2], F[3] + T[3]);
      const [x, y, w, h] = F;
      g.fillStyle = '#f7f4ec'; g.beginPath(); g.arc(x + w * 0.72, y + h * 0.56, h * 0.62, 0, 7); g.fill();
      for (const [px, py, r] of [[0.7, 0.42, -0.35], [0.76, 0.7, 0.3]]) {
        g.save(); g.translate(x + w * px, y + h * py); g.rotate(r);
        g.fillStyle = '#dda878'; g.beginPath(); g.roundRect(-w * 0.17, -h * 0.095, w * 0.34, h * 0.19, h * 0.095); g.fill();
        g.fillStyle = '#f3d3b0'; g.fillRect(-w * 0.055, -h * 0.095, w * 0.11, h * 0.19);
        g.restore();
      }
      g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      fit(g, nameOf('cerotti'), x + w * 0.06, y + h * 0.32, w * 0.42, h * 0.24);
      fit(g, '20 pz', x + w * 0.06, y + h * 0.52, w * 0.3, h * 0.13, 'Inter, sans-serif', 500);
      g.fillStyle = '#e23b3b'; g.fillRect(x + w * 0.1, y + h * 0.66, w * 0.05, h * 0.22); g.fillRect(x + w * 0.0733, y + h * 0.734, w * 0.1033, h * 0.0733);
    });
    b.add(c.mat, c.geo, 0, 0.013, 0, -Math.PI / 2, 0, 0, { uv: 'keep' });
  },
  paracetamolo: pillBox('paracetamolo', '500 mg', '#1f5fae', '#9cc6ea', '20 cpr', [0xf6f5f0], true),
  ibuprofene: pillBox('ibuprofene', '400 mg', '#c2461c', '#f2b28c', '12 cps', [0xd8452a, 0xf0a13c], false),
  sciroppo: (b) => {
    const amber = new THREE.MeshPhysicalMaterial({ color: 0x5a2a0c, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.04, transparent: true, opacity: 0.86 });
    b.add(amber, lathe([[0, 0], [0.024, 0], [0.0268, 0.003], [0.0268, 0.076], [0.0245, 0.085], [0.0125, 0.094], [0.0115, 0.104], [0, 0.104]], 40), 0, 0, 0);
    b.add(PBR.plastic(0xf5f5f2, { rough: 0.4 }), lathe([[0, 0.101], [0.0142, 0.101], [0.0142, 0.119], [0.013, 0.1205], [0, 0.1205]], 30), 0, 0, 0);
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; b.add(PBR_RIB, rod(0.0007, 0.015, 5), Math.cos(a) * 0.0143, 0.1105, Math.sin(a) * 0.0143); }
    wrapLabel(b, 'sciroppo', 0.02705, 0.05, 0.041, (g, w, h) => {
      g.fillStyle = '#f7f2e4'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#8c2f5a'; g.fillRect(0, h * 0.7, w, h * 0.3); g.fillRect(0, 0, w, h * 0.06);
      g.textAlign = 'center'; g.textBaseline = 'alphabetic'; fit(g, nameOf('sciroppo'), w / 2, h * 0.42, w * 0.62, h * 0.24);
      g.fillStyle = '#4a4440'; fit(g, '150 ml', w / 2, h * 0.6, w * 0.4, h * 0.12, 'Inter, sans-serif', 500);
    });
  },
  vitamine: (b) => {
    b.add(PBR.plastic(0xf08a1d, { rough: 0.32 }), lathe([[0, 0], [0.029, 0], [0.0315, 0.0025], [0.0315, 0.074], [0.0285, 0.081], [0.0235, 0.084], [0, 0.084]], 44));
    b.add(PBR.plastic(0xf6f6f3, { rough: 0.4 }), lathe([[0, 0.082], [0.0262, 0.082], [0.0262, 0.101], [0.0248, 0.1028], [0, 0.1028]], 40));
    for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2; b.add(PBR_RIB, rod(0.0008, 0.017, 5), Math.cos(a) * 0.0263, 0.0915, Math.sin(a) * 0.0263); }
    wrapLabel(b, 'vitamine', 0.0318, 0.052, 0.04, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, w, h);
      gr.addColorStop(0, '#fff3c8'); gr.addColorStop(1, '#ffd36a');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = '#2f7d3b'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; fit(g, nameOf('vitamine'), w / 2, h * 0.44, w * 0.6, h * 0.28);
      for (let i = 0; i < 5; i++) { g.fillStyle = ['#f28c1c', '#d8342a', '#f3b81f', '#78a832', '#f28c1c'][i]; g.beginPath(); g.arc(w * (0.34 + i * 0.08), h * 0.68, h * 0.1, 0, 7); g.fill(); }
    });
  },
  kit_pronto_soccorso: (b) => {
    const red = PBR.fabric(0xa3141b, { rep: 30, bump: 0.4, sheen: 0.12 }), white = PBR.plastic(0xf6f4ee, { rough: 0.5 }), web = PBR.webbing(0x1b1c20), alu = PBR.metal(0xc3c8cd);
    b.add(red, softBox(0.235, 0.072, 0.165, 0.022, 6), 0, 0.036, 0);
    b.add(web, softBox(0.238, 0.0072, 0.168, 0.0034), 0, 0.038, 0);
    b.add(alu, softBox(0.232, 0.0016, 0.1692, 0.0006), 0, 0.038, 0);
    b.add(white, new THREE.CylinderGeometry(0.041, 0.041, 0.0022, 44), 0.02, 0.0722, 0);
    b.add(red, softBox(0.05, 0.0024, 0.016, 0.0006), 0.02, 0.0736, 0);
    b.add(red, softBox(0.016, 0.0024, 0.05, 0.0006), 0.02, 0.0736, 0);
    b.add(web, softBox(0.024, 0.0018, 0.12, 0.0006), -0.07, 0.0732, 0);
    for (const s of [-1, 1]) b.add(alu, softBox(0.03, 0.003, 0.006, 0.0012), -0.07, 0.0745, s * 0.058);
    b.add(alu, softBox(0.02, 0.0028, 0.007, 0.0012), 0.08, 0.038, 0.087, 0, 0.3);
  },
  fondina: (b) => {
    // Sagoma della pistola in cuoio con cucitura, passante e bottone
    const L = PBR.leather(0x5c3520), D = PBR.leather(0x3e2415), brass = PBR.brass(0xc49a4a), thread = PBR.fabric(0xe5d6b2, { rep: 60 });
    const pts = [[-0.085, -0.028], [-0.082, 0.026], [-0.03, 0.03], [0.0, 0.034], [0.03, 0.062], [0.066, 0.064], [0.078, 0.04], [0.06, 0.012], [0.082, -0.02], [0.076, -0.036], [0.0, -0.036], [-0.076, -0.036]];
    const s = new THREE.Shape(new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0)), true, 'catmullrom', 0.35).getPoints(80).map((p) => V2(p.x, p.y)));
    b.add(L, new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.0045, bevelSize: 0.004, bevelSegments: 4 }), 0, 0.0045, 0, -Math.PI / 2);
    const seam = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x * 0.92, 0.0296, -y * 0.86)), true, 'catmullrom', 0.35);
    for (let i = 0; i < 64; i++) { const p = seam.getPointAt(i / 64), t = seam.getTangentAt(i / 64); b.add(thread, new THREE.CapsuleGeometry(0.0006, 0.0034, 3, 6).rotateZ(Math.PI / 2), p.x, 0.0292, p.z, 0, -Math.atan2(t.z, t.x)); }
    b.add(D, softBox(0.05, 0.004, 0.062, 0.0018), -0.012, 0.0318, 0.004);
    b.add(D, softBox(0.018, 0.0036, 0.07, 0.0016), 0.052, 0.0312, -0.034, 0, 0.5);
    b.add(brass, new THREE.SphereGeometry(0.0062, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0.043, 0.0325, -0.018, 0, 0, 0, { sy: 0.55 });
  },
  sacco_a_pelo: (b) => {
    const nylon = PBR.fabric(0x1a5068, { rep: 46, bump: 0.3, rough: 0.6, sheen: 0.25 }), web = PBR.webbing(0x17191c), or = PBR.fabric(0xd4752a, { rep: 46, rough: 0.6 }), lock = PBR.plastic(0x1b1c1f, { rough: 0.4 });
    b.add(nylon, sack(0.086, 0.31, 21), 0, 0.086, 0);
    for (const x of [-0.075, 0.075]) { b.add(web, bandX(0.0884, 0.02), x, 0.086, 0); b.add(lock, softBox(0.03, 0.009, 0.026, 0.003), x, 0.086 + 0.0905, 0.02, 0.22); }
    b.add(or, softBox(0.075, 0.0016, 0.05, 0.0005), 0, 0.1712, 0.004, 0.04);
    b.add(lock, softBox(0.016, 0.012, 0.012, 0.004), 0.158, 0.09, 0);
    b.add(web, new THREE.TorusGeometry(0.012, 0.0016, 6, 20), 0.168, 0.086, 0, 0, Math.PI / 2);
  },
  tenda: (b) => {
    const cloth = PBR.fabric(0x4c5b30, { rep: 46, bump: 0.35, rough: 0.7, sheen: 0.2 }), web = PBR.webbing(0x1a1c1e), patch = PBR.fabric(0xe9e2cd, { rep: 50 }), lock = PBR.plastic(0x1b1c1f, { rough: 0.4 }), alu = PBR.metal(0xc3c8cd);
    b.add(cloth, sack(0.066, 0.44, 5, 11), 0, 0.066, 0);
    for (const x of [-0.12, 0.12]) { b.add(web, bandX(0.0684, 0.022), x, 0.066, 0); b.add(lock, softBox(0.03, 0.009, 0.026, 0.003), x, 0.132, 0.022, 0.32); }
    b.add(web, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-0.12, 0.134, 0], [-0.08, 0.15, 0], [0, 0.158, 0], [0.08, 0.15, 0], [0.12, 0.134, 0]].map((p) => new THREE.Vector3(...p))), 26, 0.0052, 8), 0, -0.012, 0.002);
    b.add(patch, softBox(0.07, 0.0014, 0.042, 0.0005), 0, 0.1282, 0.03, 0.48);
    b.add(cloth, new THREE.ConeGeometry(0.016, 0.02, 3), 0, 0.1296, 0.031, 0.48 - Math.PI / 2, 0, 0, { sz: 0.08 });
    b.add(alu, rod(0.004, 0.018, 12), 0.222, 0.066, 0.008, 0, 0, Math.PI / 2); // punta di un paletto
  },
  coperta: (b) => {
    const map = canvasTexture('prop:plaid', 256, (g, w, h, rnd) => {
      g.fillStyle = '#8d2a26'; g.fillRect(0, 0, w, h);
      const bands = [[0, 58, '#23324a', 0.78], [70, 8, '#e8dcc0', 0.6], [128, 46, '#1f2b3f', 0.7], [186, 6, '#d8a53c', 0.75], [206, 22, '#5d1a18', 0.7]];
      for (const [p, s, c, a] of bands) { g.fillStyle = c; g.globalAlpha = a; g.fillRect(p, 0, s, h); g.globalAlpha = a * 0.62; g.fillRect(0, p, w, s); }
      g.globalAlpha = 1;
      for (let i = 0; i < 9000; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.07)'; g.fillRect(rnd() * w, rnd() * h, 2, 1); }
    }, { srgb: true });
    const wool = PBR.fabric(0xffffff, { rep: 34, bump: 0.8, sheen: 0.12 }), m = map.clone();
    m.repeat.set(7, 7); m.needsUpdate = true; m.userData.sharedAsset = false;
    wool.map = m;
    const lay = [[0.31, 0.225, 0], [0.306, 0.222, 0.001], [0.309, 0.22, -0.001], [0.304, 0.218, 0.002]];
    lay.forEach(([w, d, o], i) => b.add(wool, softBox(w, 0.0205, d, 0.0098, 4), o, 0.0103 + i * 0.0192, o));
    for (let i = 0; i < 30; i++) b.add(wool, new THREE.CapsuleGeometry(0.0017, 0.017, 3, 6), -0.142 + i * 0.0098, 0.058, 0.115, 1.5 + (i % 3) * 0.1, 0, (i % 2) * 0.16 - 0.08); // frangia
  },
  candela: (b) => {
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x9c0b13, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.05, emissive: 0x3a0204, emissiveIntensity: 0.6 });
    const wax = new THREE.MeshPhysicalMaterial({ color: 0xf6efdc, roughness: 0.46, sheen: 0.4, sheenColor: new THREE.Color(0xfff2d0), clearcoat: 0.2 });
    b.add(glass, lathe([[0, 0], [0.024, 0], [0.0262, 0.0022], [0.0295, 0.066], [0.0302, 0.0685], [0.029, 0.069], [0.0281, 0.0665], [0.025, 0.005], [0, 0.004]], 44));
    b.add(wax, lathe([[0, 0.005], [0.0247, 0.005], [0.0272, 0.052], [0.02, 0.0508], [0.006, 0.0515], [0, 0.052]], 36));
    b.add(PBR.fabric(0x2a2522), rod(0.0009, 0.013, 6), 0, 0.057, 0, 0.12);
    b.add(PBR.brass(0xd2a43f), new THREE.TorusGeometry(0.0299, 0.0011, 8, 40), 0, 0.0686, 0, Math.PI / 2);
  },
  sigarette: (b) => {
    const c = carton('sigarette', 0.055, 0.086, 0.022, (g, F, S, T) => {
      g.fillStyle = '#7d1420'; g.fillRect(0, 0, F[2] + S[2], F[3] + T[3]);
      const [x, y, w, h] = F;
      g.fillStyle = '#efe6d2'; g.beginPath(); g.moveTo(x, y + h * 0.2); g.lineTo(x + w / 2, y + h * 0.36); g.lineTo(x + w, y + h * 0.2); g.lineTo(x + w, y + h * 0.6); g.lineTo(x, y + h * 0.6); g.fill();
      g.fillStyle = '#c9a24a'; g.fillRect(x, y + h * 0.265, w, h * 0.006);
      g.fillStyle = '#7d1420'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; fit(g, 'PARADISE', x + w / 2, y + h * 0.5, w * 0.8, h * 0.12);
      g.fillStyle = '#fff'; g.fillRect(x + w * 0.04, y + h * 0.63, w * 0.92, h * 0.34);
      g.strokeStyle = '#111'; g.lineWidth = w * 0.025; g.strokeRect(x + w * 0.05, y + h * 0.637, w * 0.9, h * 0.326);
      g.fillStyle = '#111';
      const words = tr('Il fumo uccide').toUpperCase().split(' '), mid = Math.ceil(words.length / 2);
      fit(g, words.slice(0, mid).join(' '), x + w / 2, y + h * 0.78, w * 0.8, h * 0.1, 'Inter, sans-serif', 800);
      fit(g, words.slice(mid).join(' '), x + w / 2, y + h * 0.91, w * 0.8, h * 0.1, 'Inter, sans-serif', 800);
      g.fillStyle = '#fff'; g.fillRect(S[0] + S[2] * 0.12, S[1] + S[3] * 0.6, S[2] * 0.76, S[3] * 0.34);
    }, 3600);
    c.mat.roughness = 0.4;
    const film = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.03, depthWrite: false });
    b.add(c.mat, c.geo, 0, 0.0112, 0, -Math.PI / 2, 0, Math.PI / 2, { uv: 'keep' });
    b.add(film, softBox(0.0866, 0.0228, 0.0556, 0.0006), 0, 0.0112, 0);
    b.add(PBR.paper(0x4a0b12), softBox(0.0004, 0.0222, 0.0553, 0.0001), 0.0192, 0.0113, 0); // taglio del coperchio
  },
  medaglia_oro: medal(1), medaglia_argento: medal(2), medaglia_bronzo: medal(3),
  trofeo_oro: trophy(1), trofeo_argento: trophy(2), trofeo_bronzo: trophy(3),
  tanica: (b) => {
    const red = PBR.plastic(0xb4231c, { rough: 0.45, rep: 14, bump: 0.2 }), black = PBR.plastic(0x17181a, { rough: 0.5 });
    b.add(red, softBox(0.27, 0.23, 0.13, 0.026, 5), 0, 0.115, 0);
    for (const s of [-1, 1]) for (const r of [-0.72, 0.72]) b.add(red, softBox(0.24, 0.016, 0.006, 0.003), 0, 0.105, s * 0.0655, 0, 0, r);
    for (const x of [-0.066, 0.052]) b.add(red, softBox(0.024, 0.05, 0.034, 0.009), x, 0.25, 0);
    b.add(red, softBox(0.146, 0.022, 0.034, 0.01), -0.007, 0.272, 0);
    b.add(black, lathe([[0, 0], [0.026, 0], [0.026, 0.02], [0.0235, 0.0235], [0, 0.0235]], 30), 0.1, 0.228, 0);
    for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; b.add(black, rod(0.0014, 0.018, 5), 0.1 + Math.cos(a) * 0.026, 0.239, Math.sin(a) * 0.026); }
    b.add(PBR.paper(0xf4c21d), softBox(0.06, 0.05, 0.0012, 0.0004), 0, 0.12, 0.0688);
    b.add(black, new THREE.ConeGeometry(0.009, 0.022, 12), 0, 0.122, 0.0696, 0, 0, 0, { sz: 0.08 });
  },
  erba: (b) => {
    zipBag(b, 0.1, 0.075, 0.02);
    const bud = [0x5d7a2e, 0x486327, 0x728c42].map((c) => PBR.fabric(c, { rep: 90, bump: 1, sheen: 0.15 })), hair = PBR.fabric(0xa65a22, { rep: 90, sheen: 0.1 }), rnd = prng(77);
    const up = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3(), q = new THREE.Quaternion(), m = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), at = new THREE.Vector3();
    for (let i = 0; i < 6; i++) {
      // Infiorescenza: cuore allungato coperto di brattee a punta, con i pistilli arancioni
      const x = -0.02 + (i % 3) * 0.0245, z = (i < 3 ? -1 : 1) * 0.015 + rnd() * 0.004, yaw = rnd() * 3.14, cy = Math.cos(yaw), sy = Math.sin(yaw), y = 0.0086;
      b.add(bud[1], new THREE.SphereGeometry(0.006, 10, 8), x, y, z, 0, yaw, 0, { sx: 1.7 });
      for (let k = 0; k < 46; k++) {
        const t = (k + 0.5) / 46, h = 1 - 2 * t, a = k * 2.39996, w = Math.sqrt(1 - h * h);
        n.set(h * 0.6, Math.cos(a) * w, Math.sin(a) * w).normalize();
        const lx = h * 0.0102, r = 0.0056 * w;
        at.set(x + lx * cy + Math.sin(a) * r * sy, y + Math.cos(a) * r, z - lx * sy + Math.sin(a) * r * cy);
        n.set(n.x * cy + n.z * sy, n.y, -n.x * sy + n.z * cy);
        m.compose(at, q.setFromUnitVectors(up, n), one);
        b.add(k % 9 === 4 ? hair : bud[k % 3], k % 9 === 4 ? new THREE.CapsuleGeometry(0.0003, 0.0052, 2, 4).applyMatrix4(m) : new THREE.ConeGeometry(0.0019, 0.0064 + rnd() * 0.002, 5).translate(0, 0.0012, 0).applyMatrix4(m));
      }
    }
  },
  hashish: (b) => {
    const foil = PBR.metal(0xd6d9dc, { rough: 0.3, rep: 18, bump: 0.9 });
    b.add(PBR.leather(0x4a2f18, { rough: 0.7, rep: 26, bump: 0.8 }), softBox(0.056, 0.013, 0.036, 0.003), 0.004, 0.0078, 0);
    b.add(foil, softBox(0.034, 0.0148, 0.0386, 0.002), -0.014, 0.0076, 0);
    b.add(foil, softBox(0.072, 0.0009, 0.056, 0.0003), 0, 0.0006, 0, 0, 0.12);
    for (const [x, r] of [[0.005, 0.5], [-0.004, 0.22]]) b.add(foil, softBox(0.02, 0.0009, 0.04, 0.0003), x, 0.013, 0, 0, 0, r);
  },
  pillole: (b) => {
    zipBag(b, 0.082, 0.062, 0.013, 0x2b62c9);
    const rnd = prng(31), mats = [0xe85a9a, 0x59b6e8, 0xf4d34a, 0x8bd06a].map((c) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.45, clearcoat: 0.3 }));
    for (let i = 0; i < 14; i++) b.add(mats[i % 4], new THREE.CylinderGeometry(0.0046, 0.0046, 0.0036, 18), -0.02 + (i % 5) * 0.0112 + rnd() * 0.002, 0.0036 + (i % 2) * 0.003, -0.016 + Math.floor(i / 5) * 0.0145 + rnd() * 0.003, rnd() * 0.5, 0, rnd() * 0.5);
  },
  funghi: (b) => {
    zipBag(b, 0.1, 0.08, 0.02, 0x3c8f4c);
    const cap = PBR.leather(0x9a6b35, { rough: 0.6, rep: 26 }), stem = PBR.fabric(0xd9cba6, { rep: 70 }), rnd = prng(8);
    for (let i = 0; i < 7; i++) {
      const x = -0.024 + (i % 4) * 0.018, z = (i < 4 ? -0.017 : 0.014) + rnd() * 0.005, a = rnd() * 6.28, r = 0.0075 + rnd() * 0.003;
      b.add(cap, new THREE.SphereGeometry(r, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), x + Math.cos(a) * 0.009, 0.0078, z - Math.sin(a) * 0.009, 0, a, -1.35, { sy: 0.85 });
      b.add(stem, new THREE.CylinderGeometry(0.0021, 0.0028, 0.021, 8), x, 0.0068, z, 0, a, -1.45);
    }
  },
  polvere: (b) => {
    zipBag(b, 0.07, 0.05, 0.011, 0xe6e6e6);
    b.add(PBR.paper(0xfbfbf9, { rough: 1, rep: 30, bump: 0.5 }), new THREE.SphereGeometry(0.02, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0.004, 0.0012, 0, 0, 0, 0, { sx: 1.2, sy: 0.36, sz: 0.9 });
  },
  acido: (b) => {
    const map = canvasTexture('prop:blotter', 128, (g, w, h) => {
      g.fillStyle = '#efe4ff'; g.fillRect(0, 0, w, h);
      for (let k = 7; k > 0; k--) { g.fillStyle = ['#7c3aed', '#f59e0b', '#ec4899', '#22c55e'][k % 4]; g.beginPath(); for (let i = 0; i <= 60; i++) { const a = (i / 60) * 6.283, r = k * 9 * (1 + 0.16 * Math.sin(a * 6)); g.lineTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r); } g.fill(); }
      g.strokeStyle = 'rgba(40,20,60,0.75)'; g.setLineDash([3, 3]); g.lineWidth = 1.2;
      for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo((w * i) / 4, 0); g.lineTo((w * i) / 4, h); g.moveTo(0, (h * i) / 4); g.lineTo(w, (h * i) / 4); g.stroke(); }
    }, { srgb: true });
    b.add(PBR.metal(0xd6d9dc, { rough: 0.3, rep: 18, bump: 0.9 }), softBox(0.056, 0.0009, 0.05, 0.0003), 0, 0.0006, 0, 0, 0.1);
    b.add(PBR.paper(0xffffff, { map }), new THREE.PlaneGeometry(0.034, 0.034).rotateX(-Math.PI / 2), 0.002, 0.0016, 0, 0, 0, 0, { uv: 'keep' });
  },
};
for (const k of Object.keys(FLOWERS)) RECIPES[k] = () => bouquet(k);
let PBR_RIB = null; // zigrinatura dei tappi: un solo materiale bianco per modello

/* ---------------------------------------------------------------------------------------------------------------
   Modello di un oggetto, appoggiato
   --------------------------------------------------------------------------------------------------------------- */
const _b = new THREE.Box3(), _s = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion(), _m4 = new THREE.Matrix4();
/** Rotazione che porta l'asse ax (0-2) del modello su X e l'asse ay su Y. */
function axesQuat(ax, ay) {
  const e = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)], z = new THREE.Vector3().crossVectors(e[ax], e[ay]);
  return new THREE.Quaternion().setFromRotationMatrix(_m4.makeBasis(e[ax], e[ay], z).transpose());
}

function build(id) {
  const it = ITEMS[id] || {};
  if (hasGoodModel(id)) return { node: goodModel(id), upright: true }; // prodotti tipici, profumi, edicola: la confezione
  if (it.cat === 'cibo') {
    // Piatto o bicchiere com'è sul tavolo; per ciò che si mangia con due mani si ripone il contenitore
    const fid = foodIdOf(id), food = buildHeldFood(fid, { drink: handFoodInfo(fid).drink }), e = food.userData.eat, g = new THREE.Group();
    const part = e.off || food;
    part.quaternion.copy(e.off ? e.offQ : e.q).invert();
    part.position.set(0, 0, 0);
    e.setProgress(0);
    e.update(0.016);
    g.add(part);
    return { node: g, upright: true };
  }
  if (it.helmet) { const h = HELMETS[id]; return { node: makeHelmet(h.type, h.color, h.accent), upright: true }; }
  if (RECIPES[id]) {
    PBR_RIB = null;
    const g = new THREE.Group(), b = new PbrBatch();
    if (id === 'sciroppo' || id === 'vitamine') PBR_RIB = PBR.plastic(0xecece8, { rough: 0.45 });
    const own = RECIPES[id](b);
    if (own) return { node: own, upright: id.startsWith('trofeo') };
    b.build(g);
    return { node: g, upright: true };
  }
  if (canLay(it.hold)) return { node: layTool(it.hold), upright: true };
  if (it.hold) return { node: makeHeldItem(it.hold), upright: false };
  // Oggetto senza modello: scatola di cartone con il nastro
  const g = new THREE.Group(), b = new PbrBatch();
  b.add(PBR.paper(0xb58a5a, { rough: 0.9, bump: 0.4 }), softBox(0.14, 0.08, 0.1, 0.002), 0, 0.04, 0);
  b.add(PBR.plastic(0xd9c08a, { rough: 0.3 }), softBox(0.1405, 0.0805, 0.022, 0.0015), 0, 0.0402, 0);
  b.build(g);
  return { node: g, upright: true };
}

/**
 * Modello di un oggetto dell'inventario appoggiato sul piano: base a y = 0, centro in X e Z, lato lungo su X. Chi è più alto
 * di maxH si corica (la misura più piccola in verticale). userData.size = Vector3 delle misure, in metri.
 */
export function itemModel(id, maxH = 1) {
  const { node, upright } = build(id), out = new THREE.Group(), turn = new THREE.Group();
  turn.add(node);
  out.add(turn);
  const measure = () => { out.updateMatrixWorld(true); _b.setFromObject(out, true); _b.getSize(_s); };
  out.position.set(0, 0, 0);
  measure();
  if (!upright || _s.y > maxH) {
    // Asse più corto in verticale, più lungo lungo X
    const d = [_s.x, _s.y, _s.z], ay = d.indexOf(Math.min(...d)), rest = [0, 1, 2].filter((k) => k !== ay), ax = d[rest[0]] >= d[rest[1]] ? rest[0] : rest[1];
    turn.quaternion.copy(axesQuat(ax, ay));
    measure();
  } else if (_s.z > _s.x * 1.02) { turn.quaternion.copy(_q.setFromAxisAngle(_c.set(0, 1, 0), Math.PI / 2)); measure(); }
  _b.getCenter(_c);
  turn.position.set(-_c.x, -_b.min.y, -_c.z);
  out.userData.size = _s.clone();
  out.traverse((o) => { if (o.isMesh) o.receiveShadow = true; });
  return out;
}
