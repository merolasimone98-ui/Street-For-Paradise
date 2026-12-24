// Tomba di famiglia del cimitero: mamma e papà e, accanto, nonna e nonno, in un piccolo recinto di pietra con la siepe.
// buildFamilyPlot(world, root, { x, z, surname }) → { parents, grand, update(t, night) }. Ogni tomba ha:
//   px, py, pz, facing      dove ci si inginocchia (davanti ai cuscini)
//   setPortraits([d, u])    foto ovali in ceramica: canvas della donna e dell'uomo (senza foto resta un cammeo)
//   setFlowers([a, b])      mazzi nei due vasi di bronzo (gruppi 3D, oppure null per toglierli)
// Marmo bianco per i genitori, pietra più antica per i nonni, bronzo, lumini accesi. Misure in metri rispetto al centro
// della tomba dei genitori: +x verso est, +z verso il viale. Costruita dopo la città, senza usare l'RNG del mondo; il
// file fa parte della catena di world.js: niente import dal mondo o dal gioco.
import * as THREE from 'three';
import { BM } from './bigmat.js';
import { PBR, PbrBatch, prng, rod, softBox } from './pbrtex.js';
import { hedgeCloud, leafCloud, leafMaterial, onEllipsoid } from './foliage.js';
import { tr } from './i18n.js';

const TAU = Math.PI * 2;
const P = 0.07; // piano del lastricato
const GX = 5.8; // distanza tra le due tombe
/** Confini del recinto (relativi al centro della tomba dei genitori). */
export const PLOT = { x0: -3.1, x1: GX + 3.1, z0: -2.2, z1: 2.55 };
const S = 0.93; // mezza distanza tra le due persone della stessa tomba

/** Pietra con la testa ad arco ribassato (w × h, rise = altezza dell'arco), spessa d, centrata in z. */
function archStone(w, h, rise, d) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, h - rise);
  s.absellipse(0, h - rise, w / 2, rise, 0, Math.PI, false);
  s.lineTo(-w / 2, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 0.03, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelOffset: -0.015, bevelSegments: 3, curveSegments: 26 });
  g.translate(0, 0, -(d - 0.03) / 2);
  return g;
}

/** Stele unica dei nonni: spalle basse e un colmo a campana che accoglie la croce. */
function bellStone(w, h, d) {
  const s = new THREE.Shape(), a = w / 2;
  s.moveTo(-a, 0);
  s.lineTo(a, 0);
  s.lineTo(a, h * 0.66);
  s.quadraticCurveTo(a, h * 0.76, a - 0.2, h * 0.77);
  s.lineTo(0.92, h * 0.79);
  s.bezierCurveTo(0.55, h * 0.8, 0.52, h, 0, h);
  s.bezierCurveTo(-0.52, h, -0.55, h * 0.8, -0.92, h * 0.79);
  s.lineTo(-a + 0.2, h * 0.77);
  s.quadraticCurveTo(-a, h * 0.76, -a, h * 0.66);
  s.lineTo(-a, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 0.04, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelOffset: -0.02, bevelSegments: 3, curveSegments: 18 });
  g.translate(0, 0, -(d - 0.04) / 2);
  return g;
}

/** Ceramica ovale leggermente bombata; cell 0 | 1 = metà del disegno con le due foto. */
function ovalGeometry(rx, ry, cell) {
  const a = 0.6, g = new THREE.SphereGeometry(1, 44, 7, 0, TAU, 0, a), k = Math.sin(a), c = Math.cos(a);
  g.rotateX(Math.PI / 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / k, y = p.getY(i) / k, z = (p.getZ(i) - c) / (1 - c);
    p.setXYZ(i, x * rx, y * ry, z * 0.014);
    uv.setXY(i, (cell + 0.5 + x * 0.5) / 2, 0.5 + y * 0.5);
  }
  g.computeVertexNormals();
  return g;
}

/** Cornice ovale di bronzo. */
function ovalFrame(rx, ry, r) {
  const pts = Array.from({ length: 28 }, (_, i) => new THREE.Vector3(Math.cos((i / 28) * TAU) * rx, Math.sin((i / 28) * TAU) * ry, 0));
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 72, r, 8, true);
}

const lathe = (pts, seg = 22) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);

/** Iscrizioni in lettere di bronzo: due metà affiancate { title, family, quote }. */
function inscription(halves, { ink, light }) {
  const W = 512, H = 300, cv = document.createElement('canvas');
  cv.width = W * 2;
  cv.height = H;
  const g = cv.getContext('2d');
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  halves.forEach((t, i) => {
    const cx = W * (i + 0.5);
    const line = (text, y, font, size, max) => {
      let s = size;
      do g.font = font.replace('$', s); while (g.measureText(text).width > max && (s -= 2) > 14);
      g.fillStyle = light;
      g.fillText(text, cx + 1.6, y + 2.2);
      g.fillStyle = ink;
      g.fillText(text, cx, y);
    };
    line(String(t.title).toUpperCase(), 62, '600 $px Georgia, serif', 80, 450);
    g.strokeStyle = ink;
    g.fillStyle = ink;
    g.lineWidth = 2.5;
    for (const e of [-1, 1]) { g.beginPath(); g.moveTo(cx + e * 18, 116); g.lineTo(cx + e * 130, 116); g.stroke(); }
    g.save(); g.translate(cx, 116); g.rotate(Math.PI / 4); g.fillRect(-6, -6, 12, 12); g.restore();
    line(t.family, 166, '500 $px Georgia, serif', 46, 470);
    line(t.quote, 234, 'italic $px Georgia, serif', 38, 480);
  });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.42, metalness: 0.35, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false });
}

/** Piano con le UV di una metà dell'iscrizione. */
function halfPlane(w, h, cell) {
  const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, (cell + uv.getX(i)) / 2);
  return g;
}

/** Le due foto ovali su un solo canvas: finché non arrivano gli scatti si vede un cammeo in rilievo. */
class Portraits {
  constructor(sepia) {
    this.sepia = sepia;
    this.cv = document.createElement('canvas');
    this.cv.width = 512;
    this.cv.height = 324;
    this.tex = new THREE.CanvasTexture(this.cv);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    this.mat = new THREE.MeshPhysicalMaterial({ map: this.tex, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06 });
    this.draw(null);
  }

  draw(shots) {
    const g = this.cv.getContext('2d', { willReadFrequently: true });
    for (let i = 0; i < 2; i++) {
      const x0 = i * 256, img = shots && shots[i];
      if (img) {
        g.drawImage(img, x0, 0, 256, 324);
      } else {
        const bg = g.createRadialGradient(x0 + 128, 140, 20, x0 + 128, 160, 210);
        bg.addColorStop(0, this.sepia ? '#d9c6a2' : '#c6d3dc');
        bg.addColorStop(1, this.sepia ? '#a58c62' : '#8798a6');
        g.fillStyle = bg;
        g.fillRect(x0, 0, 256, 324);
        g.fillStyle = this.sepia ? '#f1e6cf' : '#eef2f4';
        g.beginPath(); g.ellipse(x0 + 128, 132, 46, 60, 0, 0, TAU); g.fill();
        if (i === 0) { g.beginPath(); g.ellipse(x0 + 128, 100, 58, 48, 0, Math.PI, TAU); g.fill(); }
        g.beginPath(); g.ellipse(x0 + 128, 318, 104, 116, 0, Math.PI, TAU); g.fill();
      }
      if (this.sepia && img) {
        const d = g.getImageData(x0, 0, 256, 324), a = d.data;
        for (let k = 0; k < a.length; k += 4) {
          const l = (a[k] * 0.3 + a[k + 1] * 0.59 + a[k + 2] * 0.11) * 0.92 + 14;
          a[k] = Math.min(255, l * 1.07 + 12); a[k + 1] = Math.min(255, l * 0.93 + 6); a[k + 2] = l * 0.72;
        }
        g.putImageData(d, x0, 0);
      }
      // Bordo sfumato, come nelle ceramiche d'epoca
      const v = g.createRadialGradient(x0 + 128, 162, 96, x0 + 128, 162, 176);
      v.addColorStop(0, 'rgba(0,0,0,0)');
      v.addColorStop(1, this.sepia ? 'rgba(70,48,20,0.55)' : 'rgba(20,28,38,0.42)');
      g.fillStyle = v;
      g.fillRect(x0, 0, 256, 324);
    }
    this.tex.needsUpdate = true;
  }
}

export function buildFamilyPlot(world, root, { x, z, surname = '' }) {
  const rn = prng(4127), group = new THREE.Group(), b = new PbrBatch(), leaves = [], blooms = [];
  group.position.set(x, 0, z);
  root.add(group);
  const M = {
    white: BM.marble(0xdcd7cc, 0x8f897e, { key: 'tombaw', n: 1, joint: 0, rough: 0.34, strength: 0.75, coat: 0.25, coatRough: 0.34 }), // lucidatura morbida: a specchio le lanterne farebbero macchie bianche sugli spigoli
    old: BM.marble(0xb7ad99, 0x6c6250, { key: 'tombao', n: 1, joint: 0, rough: 0.6, strength: 1.25, coat: 0 }),
    pave: BM.pavers(0xb3a995, { key: 'tombap', nx: 3, ny: 5 }),
    curb: BM.concrete(0xc2b8a4, { key: 'tombac', rough: 0.88 }),
    bronze: PBR.metal(0x9a7440, { rough: 0.36 }),
    aged: PBR.metal(0x6a624a, { rough: 0.52 }),
    dark: PBR.metal(0x2b2a28, { rough: 0.5 }),
    soil: new THREE.MeshStandardMaterial({ color: 0x3b2b1f, roughness: 1 }),
    cushion: PBR.fabric(0x6a1a2b),
    flame: new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xff7a24, emissiveIntensity: 1.7, roughness: 0.25 }),
    pane: new THREE.MeshStandardMaterial({ color: 0xffe9c4, emissive: 0xffb45c, emissiveIntensity: 0.25, roughness: 0.35 }),
  };
  const fixed = (cx, cy, cz, w, h, d) => world.addStaticBox(x + cx, cy, z + cz, w / 2, h / 2, d / 2);
  const cam = (cx, cy, cz, w, h, d) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d));
    m.position.set(cx, cy, cz);
    m.visible = false;
    group.add(m);
    world.collidables.push(m);
  };

  /* ---------- Recinto: lastricato, cordoli, siepe, pilastrini con lanterna ---------- */
  const cx = (PLOT.x0 + PLOT.x1) / 2, cz = (PLOT.z0 + PLOT.z1) / 2, W = PLOT.x1 - PLOT.x0, D = PLOT.z1 - PLOT.z0;
  b.add(M.pave, new THREE.BoxGeometry(W, 0.12, D), cx, P - 0.06, cz);
  fixed(cx, P - 0.1, cz, W, 0.2, D);
  b.add(M.curb, softBox(W, 0.2, 0.2, 0.02), cx, P + 0.1, PLOT.z0 + 0.1);
  for (const e of [PLOT.x0 + 0.1, PLOT.x1 - 0.1]) {
    b.add(M.curb, softBox(0.2, 0.2, D - 0.5, 0.02), e, P + 0.1, cz - 0.15);
    fixed(e, P + 0.1, cz - 0.15, 0.2, 0.2, D - 0.5);
  }
  leaves.push(hedgeCloud(rn, W - 0.5, 0.82, 0.4, 0.8).translate(cx, P + 0.04, PLOT.z0 + 0.42));
  b.add(M.soil, new THREE.BoxGeometry(W - 0.4, 0.06, 0.44), cx, P + 0.03, PLOT.z0 + 0.42);
  fixed(cx, 0.45, PLOT.z0 + 0.32, W, 0.9, 0.62);
  const lampAt = [];
  for (const e of [PLOT.x0 + 0.24, PLOT.x1 - 0.24]) {
    const pz = PLOT.z1 - 0.24;
    b.add(M.curb, softBox(0.48, 0.16, 0.48, 0.02), e, P + 0.08, pz);
    b.add(M.old, softBox(0.36, 0.9, 0.36, 0.015), e, P + 0.6, pz);
    b.add(M.curb, softBox(0.46, 0.08, 0.46, 0.02), e, P + 1.08, pz);
    // Lanterna: base, quattro montanti, vetro caldo, tettuccio a piramide con pomolo
    b.add(M.dark, softBox(0.22, 0.035, 0.22, 0.008), e, P + 1.14, pz);
    b.add(M.pane, new THREE.BoxGeometry(0.15, 0.24, 0.15), e, P + 1.275, pz);
    for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.add(M.dark, rod(0.009, 0.25, 6), e + a * 0.088, P + 1.275, pz + c * 0.088);
    b.add(M.dark, new THREE.ConeGeometry(0.17, 0.12, 4, 1), e, P + 1.46, pz, 0, Math.PI / 4);
    b.add(M.dark, new THREE.SphereGeometry(0.018, 10, 8), e, P + 1.53, pz);
    fixed(e, P + 0.75, pz, 0.46, 1.5, 0.46);
    lampAt.push(e);
    // Luce di lanterna: debole, altrimenti il riflesso sul marmo lucido brucia di bianco
    world.lampPoints.push(Object.assign(new THREE.Vector3(x + e, P + 3.7, z + pz + 1.5), { k: 0.55 })); // più in alto della lanterna: a mezzo metro dal marmo farebbe una macchia bianca
  }
  // Targa della famiglia sul pilastrino d'ingresso
  const family = surname ? tr(`Famiglia ${surname}`) : tr('Famiglia');
  {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 160;
    const g = cv.getContext('2d');
    g.fillStyle = '#6d5128'; g.fillRect(0, 0, 256, 160);
    g.strokeStyle = '#d7b369'; g.lineWidth = 4; g.strokeRect(9, 9, 238, 142);
    g.fillStyle = '#f0d79a'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '600 30px Georgia, serif'; g.fillText('✝', 128, 40);
    let s = 40;
    const words = family.split(' '), two = words.length > 1 ? [words[0], words.slice(1).join(' ')] : [family];
    do g.font = `600 ${s}px Georgia, serif`; while (Math.max(...two.map((t) => g.measureText(t).width)) > 214 && (s -= 2) > 12);
    two.forEach((t, i) => g.fillText(t, 128, two.length > 1 ? 80 + i * 40 : 100));
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    b.add(new THREE.MeshStandardMaterial({ map: tex, metalness: 0.55, roughness: 0.4 }), new THREE.BoxGeometry(0.28, 0.18, 0.012), lampAt[0], P + 0.78, PLOT.z1 - 0.055, 0, 0, 0, { uv: 'keep' });
  }

  /* ---------- Fioriera tra le due tombe: cipressino e viole ---------- */
  {
    const px = GX / 2, pz = -0.75, s = 1.02;
    b.add(M.old, softBox(s, 0.42, s, 0.03), px, P + 0.21, pz);
    b.add(M.curb, softBox(s + 0.08, 0.07, s + 0.08, 0.02), px, P + 0.44, pz);
    b.add(M.soil, new THREE.BoxGeometry(s - 0.14, 0.02, s - 0.14), px, P + 0.485, pz);
    b.add(M.soil, rod(0.03, 0.3, 8), px, P + 0.6, pz);
    leaves.push(leafCloud(rn, 620, () => {
      // Chioma a fiamma: stretta in cima
      const t = Math.pow(rn(), 0.8), a = rn() * TAU, r = 0.33 * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.84)) ** 0.7 * (1 - t * 0.35) * (0.8 + rn() * 0.25);
      return { p: [px + Math.cos(a) * r, P + 0.66 + t * 1.72, pz + Math.sin(a) * r], o: [Math.cos(a), 0.9, Math.sin(a)] };
    }, { l: 0.1, w: 0.042, droop: -0.1, hang: -0.5, cores: [[px, P + 1.2, pz, 0.24, 0.62, 0.24], [px, P + 1.85, pz, 0.13, 0.42, 0.13]] }));
    leaves.push(leafCloud(rn, 150, () => onEllipsoid(rn, px, P + 0.5, pz, 0.45, 0.09, 0.45, 0.5), { l: 0.07, w: 0.035 }));
    for (let i = 0; i < 34; i++) {
      const a = i * 2.39996, r = 0.44 * Math.sqrt((i + 6) / 40);
      blooms.push([px + Math.cos(a) * r, P + 0.585 + rn() * 0.03, pz + Math.sin(a) * r, i % 3, 0.8 + rn() * 0.4]);
    }
    fixed(px, P + 0.24, pz, s + 0.06, 0.48, s + 0.06);
    fixed(px, P + 1.4, pz, 0.4, 1.9, 0.4);
  }

  /* ---------- Le due tombe ---------- */
  const lamp = (u, y, v, metal) => {
    b.add(metal, lathe([[0, 0], [0.066, 0], [0.066, 0.014], [0.046, 0.026], [0.05, 0.04], [0, 0.04]], 16), u, y, v);
    b.add(M.flame, lathe([[0, 0], [0.036, 0], [0.043, 0.05], [0.04, 0.115], [0, 0.115]], 16), u, y + 0.04, v);
    for (let i = 0; i < 4; i++) b.add(metal, rod(0.0045, 0.12, 5), u + Math.cos(i * 1.5708 + 0.785) * 0.049, y + 0.098, v + Math.sin(i * 1.5708 + 0.785) * 0.049);
    b.add(metal, lathe([[0.062, 0], [0.058, 0.014], [0.026, 0.042], [0.014, 0.05], [0, 0.052]], 16), u, y + 0.155, v);
    b.add(metal, new THREE.BoxGeometry(0.01, 0.06, 0.01), u, y + 0.232, v);
    b.add(metal, new THREE.BoxGeometry(0.034, 0.01, 0.01), u, y + 0.238, v);
  };
  const vase = (u, y, v, metal) => {
    b.add(metal, lathe([[0, 0], [0.062, 0], [0.064, 0.012], [0.036, 0.034], [0.03, 0.058], [0.052, 0.12], [0.066, 0.19], [0.058, 0.245], [0.07, 0.272], [0.064, 0.274], [0.05, 0.246], [0, 0.236]], 20), u, y, v);
    const h = new THREE.Group();
    h.position.set(u, y + 0.24, v);
    group.add(h);
    return h;
  };
  const build = (id, ox, stone, metal, ink, texts, sepia) => {
    const old = id === 'grand';
    b.add(stone, softBox(4.2, 0.17, 3, 0.02), ox, P + 0.085, 0);
    b.add(stone, softBox(3.84, 0.13, 2.66, 0.02), ox, P + 0.235, -0.02);
    const top = P + 0.3, sy = top + 0.16; // piano dei gradini e della lastra
    if (old) {
      // Lastra unica con la corona d'alloro in bronzo
      b.add(stone, softBox(3.6, 0.17, 1.96, 0.035), ox, top + 0.085, 0.24, 0.02);
      const ring = new THREE.TorusGeometry(0.25, 0.012, 8, 40);
      b.add(metal, ring, ox, sy + 0.022, 0.42, Math.PI / 2 + 0.02);
      for (let i = 0; i < 30; i++) {
        const a = (i / 30) * TAU, leaf = new THREE.SphereGeometry(1, 8, 5);
        leaf.scale(0.05, 0.006, 0.017);
        b.add(metal, leaf, ox + Math.cos(a) * (0.25 + (i % 2 ? 0.022 : -0.02)), sy + 0.026, 0.42 + Math.sin(a) * (0.25 + (i % 2 ? 0.022 : -0.02)), 0, -a + Math.PI / 2 + (i % 2 ? 0.5 : -0.5), 0);
      }
    } else {
      for (const e of [-S, S]) {
        b.add(stone, softBox(1.64, 0.17, 1.96, 0.035), ox + e, top + 0.085, 0.24, 0.02);
        b.add(metal, softBox(0.05, 0.016, 0.92, 0.006), ox + e, sy + 0.014, 0.42, 0.02);
        b.add(metal, softBox(0.44, 0.016, 0.05, 0.006), ox + e, sy + 0.02, 0.16, 0.02);
      }
    }
    b.add(stone, softBox(3.72, 0.2, 0.46, 0.025), ox, top + 0.1, -1.1);
    const hy = top + 0.2; // piede delle lapidi
    const face = -1.0; // faccia davanti delle lapidi
    if (old) {
      b.add(stone, bellStone(3.46, 2.0, 0.22), ox, hy, face - 0.11);
      // Croce in rilievo nel colmo
      b.add(metal, softBox(0.075, 0.86, 0.03, 0.01), ox, hy + 1.38, face + 0.012);
      b.add(metal, softBox(0.46, 0.075, 0.03, 0.01), ox, hy + 1.56, face + 0.012);
      // Edera che sale sul fianco
      leaves.push(leafCloud(rn, 190, () => {
        const t = rn() ** 1.3, on = rn() < 0.72;
        return on ? { p: [ox - 1.73 + rn() ** 2 * (0.3 - t * 0.2) * (t < 0.12 ? 2.4 : 1), hy + t * 1.36, face + 0.02], o: [-0.15, 0.25, 1] } : { p: [ox - 1.74, hy + t * 1.36, face - 0.2 * rn()], o: [-1, 0.25, 0.2] };
      }, { l: 0.075, w: 0.06, droop: 0.15, hang: 0.5 }));
    } else {
      for (const e of [-S, S]) b.add(stone, archStone(1.52, 1.76, 0.3, 0.2), ox + e, hy, face - 0.1);
      b.add(metal, softBox(0.085, 2.06, 0.085, 0.014), ox, hy + 1.03, face - 0.1);
      b.add(metal, softBox(0.6, 0.085, 0.085, 0.014), ox, hy + 1.9 - 0.12, face - 0.1);
      for (const [a, c] of [[0, 2.09], [-0.31, 1.78], [0.31, 1.78]]) b.add(metal, new THREE.SphereGeometry(0.052, 14, 10), ox + a, hy + c, face - 0.1);
    }
    // Iscrizioni e foto in ceramica
    const words = inscription(texts, ink), photos = new Portraits(sepia), oy = hy + (old ? 1.24 : 1.35);
    const text = new THREE.Group(), tg = [], pg = [];
    for (const [i, e] of [[0, -S], [1, S]]) {
      const u = ox + e * (old ? 1.12 : 1);
      tg.push([halfPlane(1.24, 0.727, i), u, hy + (old ? 0.62 : 0.72), face + 0.004]);
      pg.push([ovalGeometry(0.128, 0.166, i), u, oy, face + 0.006]);
      b.add(metal, ovalFrame(0.134, 0.172, 0.0115), u, oy, face + 0.008);
      b.add(metal, new THREE.CylinderGeometry(0.02, 0.026, 0.02, 10), u, oy + 0.19, face + 0.01, Math.PI / 2);
    }
    for (const [g, u, y, v] of tg) { const m = new THREE.Mesh(g, words); m.position.set(u, y, v); m.receiveShadow = true; text.add(m); }
    for (const [g, u, y, v] of pg) { const m = new THREE.Mesh(g, photos.mat); m.position.set(u, y, v); text.add(m); }
    group.add(text);
    const vases = [-S, S].map((e) => vase(ox + e * 0.42, sy + 0.012, -0.5, metal));
    for (const e of [-S, S]) lamp(ox + e, sy - 0.006, 1.02, metal);
    // Cuscini per inginocchiarsi su un gradino basso di pietra
    b.add(M.curb, softBox(2.6, 0.05, 0.5, 0.02), ox, P + 0.025, 2.0);
    for (let i = -1; i <= 1; i++) b.add(M.cushion, softBox(0.7, 0.07, 0.36, 0.034, 5), ox + i * 0.78, P + 0.08, 2.0);
    fixed(ox, P + 0.23, 0, 4.2, 0.46, 3);
    fixed(ox, hy + (old ? 0.8 : 0.9), face - 0.1, 3.5, old ? 1.6 : 1.8, 0.24);
    cam(ox, hy + 0.85, face - 0.1, 3.4, 1.7, 0.24);
    let on = null;
    return {
      px: x + ox, py: P, pz: z + 2.0, facing: Math.PI,
      setPortraits: (shots) => photos.draw(shots),
      /** Mette nei vasi i due mazzi (chi li crea ne resta il proprietario); null = vasi vuoti. Ritorna quelli tolti. */
      setFlowers(two) {
        const was = on;
        vases.forEach((v, i) => { v.clear(); if (two && two[i]) v.add(two[i]); });
        on = two || null;
        return was;
      },
    };
  };
  const parents = build('parents', 0, M.white, M.bronze, { ink: '#4a3617', light: 'rgba(255,255,255,0.7)' }, [
    { title: tr('Mamma'), family, quote: tr('Vi porto nel cuore') }, { title: tr('Papà'), family, quote: tr('Vi porto nel cuore') },
  ], false);
  const grand = build('grand', GX, M.old, M.aged, { ink: '#2e2415', light: 'rgba(255,250,235,0.45)' }, [
    { title: tr('Nonna'), family, quote: tr('Le vostre storie vivono con me') }, { title: tr('Nonno'), family, quote: tr('Le vostre storie vivono con me') },
  ], true);

  for (const m of b.build(group)) if (m.material === M.pane || m.material === M.flame) m.castShadow = false;
  const leafMat = leafMaterial(0xc4d2b4);
  for (const g of leaves) { const m = new THREE.Mesh(g, leafMat); m.castShadow = m.receiveShadow = true; group.add(m); }
  // Viole della fioriera (istanze: petali schiacciati con il centro giallo)
  {
    const g = new THREE.SphereGeometry(0.024, 9, 6);
    g.scale(1, 0.42, 1);
    const im = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 0.75 }), blooms.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
    blooms.forEach(([bx, by, bz, k, s], i) => {
      m4.compose(new THREE.Vector3(bx, by, bz), q.setFromEuler(e.set((rn() - 0.5) * 0.9, 0, (rn() - 0.5) * 0.9)), new THREE.Vector3(s, s, s));
      im.setMatrixAt(i, m4);
      im.setColorAt(i, col.setHex([0x7b4aa8, 0xe9d9f2, 0xd9a93a][k]));
    });
    im.castShadow = true;
    group.add(im);
  }

  return {
    parents, grand,
    update(t, night = 0) {
      M.flame.emissiveIntensity = 1.6 + Math.sin(t * 9) * 0.25 + Math.sin(t * 5.3) * 0.15;
      M.pane.emissiveIntensity = 0.22 + night * 2.1;
    },
  };
}
