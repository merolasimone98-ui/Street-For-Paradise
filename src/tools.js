// Attrezzi, armi, telefono e chiavi da tenere in mano, a grandezza naturale e in PBR.
// - makeTool(kind): modello con il centro del manico in (0, −0.02, 0.02) e il davanti verso +Z, come si aspetta mountHeld di
//   characters.js; TOOL_FIT dice alle dita quanto è grosso il manico e come sta di traverso nel pugno.
// - layTool(kind): lo stesso oggetto appoggiato su un fianco, lungo X (cassetti e valigia, props.js).
// Le parti sono unite per materiale (PbrBatch: poche draw call), le texture sono condivise e nessuna luce viene aggiunta:
// il fascio della torcia è la SpotLight dei fari (game.updateHeadlights), qui si accende solo la parabola (torchGlow).
import * as THREE from 'three';
import { PBR, PbrBatch, canvasTexture, pbrDetail, rod, softBox } from './pbrtex.js';

const V2 = (x, y) => new THREE.Vector2(x, y);
const lerp = THREE.MathUtils.lerp, ease = THREE.MathUtils.smoothstep;
const KEEP = { uv: 'keep' };

/**
 * Presa nel pugno: r = raggio del manico, tilt = di quanto è di traverso nel palmo (rad, la punta verso il basso),
 * drop = polso piegato verso il mignolo, così l'oggetto pende un po' in avanti invece di restare orizzontale.
 */
export const TOOL_FIT = {
  screwdriver: { r: 0.0158, tilt: 0.24, drop: 0.12 }, knife: { r: 0.0118, tilt: 0.24, drop: 0.12 }, flashlight: { r: 0.0132, tilt: 0.12, drop: 0.05 },
  wrench: { r: 0.0088, tilt: 0.2, drop: 0.12 }, bat: { r: 0.0146, tilt: 0.36, drop: 0.46 }, chainsaw: { r: 0.0148 },
};

/* ---------------------------------------------------------------------------------------------------------------
   Geometrie
   --------------------------------------------------------------------------------------------------------------- */
/** UV in metri con U lungo Z: venature e spazzolature corrono per il lungo dell'attrezzo. */
function lengthwise(geo) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), end = Math.abs(n.getZ(i)) > Math.max(ax, ay);
    uv[i * 2] = end ? p.getX(i) : p.getZ(i);
    uv[i * 2 + 1] = end || ax > ay ? p.getY(i) : p.getX(i);
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/** Normali morbide tra le facce che formano un angolo minore di deg, spigoli netti tra le altre. */
function crease(geo, deg = 34) {
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, n = p.count, F = new Float32Array(n), min = Math.cos((deg * Math.PI) / 180);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), at = new Map(), key = new Array(n);
  for (let f = 0; f < n; f += 3) {
    a.fromBufferAttribute(p, f); b.fromBufferAttribute(p, f + 1).sub(a); c.fromBufferAttribute(p, f + 2).sub(a);
    b.cross(c);
    F[f] = b.x; F[f + 1] = b.y; F[f + 2] = b.z;
    for (let k = f; k < f + 3; k++) {
      key[k] = `${Math.round(p.getX(k) * 2e5)},${Math.round(p.getY(k) * 2e5)},${Math.round(p.getZ(k) * 2e5)}`;
      if (!at.has(key[k])) at.set(key[k], []);
      at.get(key[k]).push(f);
    }
  }
  const N = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const f = i - (i % 3), l = Math.hypot(F[f], F[f + 1], F[f + 2]) || 1;
    let x = 0, y = 0, z = 0;
    for (const o of at.get(key[i])) {
      const m = Math.hypot(F[o], F[o + 1], F[o + 2]) || 1;
      if ((F[f] * F[o] + F[f + 1] * F[o + 1] + F[f + 2] * F[o + 2]) / (l * m) >= min) { x += F[o]; y += F[o + 1]; z += F[o + 2]; }
    }
    const m = Math.hypot(x, y, z) || 1;
    N[i * 3] = x / m; N[i * 3 + 1] = y / m; N[i * 3 + 2] = z / m;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  return g;
}

/** Pezzo tornito attorno a Z: punti [z, raggio] dal dietro al davanti. U lungo Z, V lungo la circonferenza (in metri). */
function turned(pts, seg = 28) {
  const g = new THREE.LatheGeometry(pts.map(([z, r]) => V2(r, z)), seg), uv = g.attributes.uv, p = g.attributes.position;
  const rm = pts.reduce((s, [, r]) => s + r, 0) / pts.length;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getY(i), uv.getX(i) * Math.PI * 2 * rm);
  return g.rotateX(Math.PI / 2);
}

/** Manico tornito con n scanalature: punti [z, raggio, profondità 0-1 della scanalatura]. */
function fluted(pts, n, seg = 60, depth = 0.15) {
  const pos = [], idx = [];
  for (const [z, r, k = 0] of pts) {
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2, rr = r * (1 - depth * k * Math.pow(Math.max(0, Math.cos(a * n)), 1.4));
      pos.push(Math.cos(a) * rr, Math.sin(a) * rr, z);
    }
  }
  for (let j = 0; j < pts.length - 1; j++) {
    for (let i = 0; i < seg; i++) {
      const a = j * seg + i, b = j * seg + ((i + 1) % seg);
      idx.push(a, b, b + seg, a, b + seg, a + seg);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return lengthwise(g);
}

/** Sagoma chiusa e morbida dai punti [z, y]. */
const outline = (pts, n = 72, tension = 0.5) => new THREE.Shape(new THREE.CatmullRomCurve3(pts.map(([z, y]) => new THREE.Vector3(z, y, 0)), true, 'catmullrom', tension).getPoints(n).slice(0, -1).map((p) => V2(p.x, p.y)));
/** Sagoma ad angoli arrotondati dai punti [z, y, raggio]. */
function rounded(pts, Cls = THREE.Shape) {
  const s = new Cls(), n = pts.length;
  pts.forEach(([x, y, r = 0], i) => {
    const [px, py] = pts[(i + n - 1) % n], [nx, ny] = pts[(i + 1) % n];
    const lp = Math.hypot(px - x, py - y), ln = Math.hypot(nx - x, ny - y), k = Math.min(r, lp / 2, ln / 2);
    const ax = x + ((px - x) / lp) * k, ay = y + ((py - y) / lp) * k;
    if (i) s.lineTo(ax, ay); else s.moveTo(ax, ay);
    if (k > 0) s.quadraticCurveTo(x, y, x + ((nx - x) / ln) * k, y + ((ny - y) / ln) * k);
  });
  s.closePath();
  return s;
}
/** Lastra con la sagoma nel piano (Z, Y), spessa t lungo X e centrata in X, spigoli smussati di b (grow = sagoma allargata). */
function plate(shape, t, b = 0.001, { grow = 0, seg = 3, curve = 10, deg = 34 } = {}) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(1e-5, t - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: grow - b, bevelSegments: seg, curveSegments: curve });
  g.rotateY(-Math.PI / 2);
  g.translate(Math.max(1e-5, t - 2 * b) / 2, 0, 0);
  return lengthwise(crease(g, deg));
}
/** Tubo lungo i punti [x, y, z]. */
const tube = (pts, r, seg = 36, rs = 14) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.5), seg, r, rs, false);
/** Blocchetto smussato economico (denti, tacche, feritoie). */
const chip = (w, h, d, r) => softBox(w, h, d, r, 1);
/** Cilindro lungo X (perni, viti, tappi). */
const pin = (r, l, seg = 16) => rod(r, l, seg).rotateZ(Math.PI / 2);

/** Zigrinatura a rombi delle parti da stringere: una maglia ogni ripetizione. */
function knurlMap() {
  return canvasTexture('tool:knurl', 64, (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = Math.abs((((x + y) / w) % 1) * 2 - 1), v = Math.abs((((x - y + h) / h) % 1) * 2 - 1), k = 40 + 200 * Math.min(1, Math.min(u, v) * 2.4);
        img.data.set([k, k, k, 255], (y * w + x) * 4);
      }
    }
    g.putImageData(img, 0, 0);
  });
}
function knurled(color, { rough = 0.4, metal = 1, bump = 1.6 } = {}) {
  const o = { color, metalness: metal, roughness: rough };
  if (pbrDetail().bump) { o.bumpMap = knurlMap(); o.bumpScale = bump; }
  return new THREE.MeshStandardMaterial(o);
}
/** UV in maglie di s metri per la zigrinatura. */
function mesh(geo, s) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / s, uv.getY(i) / s);
  return geo;
}

/* ---------------------------------------------------------------------------------------------------------------
   Modelli: centro del manico nell'origine, asse lungo Z, davanti verso +Z
   --------------------------------------------------------------------------------------------------------------- */
const TOOLS = {
  /** Cacciavite a taglio: impugnatura ambrata a sei scanalature con gli inserti di gomma, stelo cromato e punta brunita. */
  screwdriver(b) {
    const amber = new THREE.MeshPhysicalMaterial({ color: 0xd98a12, roughness: 0.26, clearcoat: 0.9, clearcoatRoughness: 0.1 });
    const rubber = PBR.rubber(0x18191c, { rep: 46, bump: 0.5 }), steel = PBR.metal(0xcdd3d8, { rough: 0.18, rep: 12, bump: 0.12 }), dark = PBR.metal(0x3a3e44, { rough: 0.4, rep: 14, bump: 0.2 });
    b.add(amber, fluted([[-0.056, 0], [-0.0558, 0.0075], [-0.0545, 0.0118], [-0.052, 0.0142], [-0.0475, 0.0156, 0.15], [-0.042, 0.0163, 0.8], [-0.034, 0.0166, 1], [-0.01, 0.0162, 1], [0.012, 0.0156, 1], [0.026, 0.0152, 0.9],
      [0.033, 0.0142, 0.25], [0.037, 0.0125], [0.041, 0.0112], [0.046, 0.0112], [0.0495, 0.0118], [0.052, 0.0112], [0.0535, 0.0085], [0.0538, 0]], 6), 0, 0, 0, 0, 0, 0, KEEP);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      b.add(rubber, new THREE.CapsuleGeometry(0.0029, 0.052, 4, 10).rotateX(Math.PI / 2), Math.cos(a) * 0.0126, Math.sin(a) * 0.0126, -0.006);
    }
    b.add(rubber, turned([[0.0385, 0.0118], [0.039, 0.0124], [0.0425, 0.0124], [0.043, 0.0118]], 28), 0, 0, 0, 0, 0, 0, KEEP);
    b.add(steel, new THREE.CylinderGeometry(0.0062, 0.0062, 0.009, 6).rotateX(Math.PI / 2), 0, 0, 0.0575);
    b.add(steel, turned([[0.05, 0.0034], [0.168, 0.0034]], 20), 0, 0, 0, 0, 0, 0, KEEP);
    // Punta: il tondo si appiattisce e si allarga, poi il taglio dritto
    const tip = new THREE.CylinderGeometry(0.0034, 0.0034, 0.024, 20, 8).rotateX(Math.PI / 2), p = tip.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = ease(p.getZ(i), -0.012, 0.006);
      p.setX(i, p.getX(i) * lerp(1, 0.17, k));
      p.setY(i, p.getY(i) * lerp(1, 1.12, k));
    }
    b.add(dark, lengthwise(crease(tip, 40)), 0, 0, 0.18, 0, 0, 0, KEEP);
  },

  /** Coltello da caccia a lama fissa: drop point in acciaio, codolo a vista, guancette di noce e tre perni d'ottone. */
  knife(b) {
    const satin = PBR.metal(0xc9cfd4, { rough: 0.3, rep: 9, bump: 0.3 }), edge = PBR.metal(0xe4e8ec, { rough: 0.12, rep: 9, bump: 0.06 });
    const wood = PBR.wood(0xb58c66, { rough: 0.46, rep: 5, bump: 0.3, varnish: 0.45 }), brass = PBR.brass(0xcfa552, { rough: 0.24 });
    const grip = outline([[-0.057, 0.004], [-0.0535, 0.0112], [-0.038, 0.0122], [-0.012, 0.0112], [0.018, 0.0122], [0.05, 0.0122], [0.05, -0.0098], [0.041, -0.0128], [0.028, -0.0098], [0.01, -0.0126], [-0.012, -0.0112], [-0.032, -0.0126], [-0.0475, -0.0158], [-0.0575, -0.0088]], 90, 0.45);
    b.add(satin, plate(grip, 0.0042, 0.0004, { grow: 0.0004, seg: 1 }), 0, 0, 0, 0, 0, 0, KEEP);
    b.add(wood, plate(grip, 0.0186, 0.0046, { seg: 5, deg: 40 }), 0, 0, 0, 0, 0, 0, KEEP);
    for (const [z, y] of [[-0.03, 0.0002], [0.003, 0.0002], [0.036, 0.0008]]) b.add(brass, pin(0.0027, 0.0189, 18), 0, y, z);
    for (const s of [-1, 1]) b.add(brass, new THREE.TorusGeometry(0.0031, 0.0009, 8, 20).rotateY(Math.PI / 2), s * 0.0091, -0.0055, -0.0475);
    b.add(PBR.plastic(0x0b0b0c, { rough: 0.9 }), pin(0.0027, 0.0187, 14), 0, -0.0055, -0.0475);
    b.add(satin, plate(rounded([[0.0505, 0.0155, 0.002], [0.0575, 0.0145, 0.002], [0.0575, -0.0165, 0.002], [0.0505, -0.0205, 0.003]]), 0.0142, 0.0016), 0, 0, 0, 0, 0, 0, KEEP);
    // Lama: dorso, piatto e bisello affilato, più sottile verso la punta
    const N = 34, Z0 = 0.0565, L = 0.13, S = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, tip = Math.max(0, (t - 0.52) / 0.48);
      const top = lerp(0.0122, -0.0012, Math.pow(tip, 1.9)), low = lerp(-0.0142, -0.0014, Math.pow(Math.max(0, (t - 0.56) / 0.44), 2.3));
      S.push({ z: Z0 + L * t, top, low, mid: lerp(low, top, lerp(0.56, 0.5, tip)), w: lerp(0.0021, 0.0004, Math.pow(t, 1.6)) });
    }
    const flat = [], bevel = [];
    const quad = (out, a, c, d, e) => out.push(...a, ...c, ...d, ...a, ...d, ...e);
    for (let i = 0; i < N; i++) {
      const A = S[i], B = S[i + 1];
      for (const s of [1, -1]) {
        const P = [[s * A.w, A.top, A.z], [s * A.w, A.mid, A.z], [s * B.w, B.mid, B.z], [s * B.w, B.top, B.z]], Q = [P[1], [0, A.low, A.z], [0, B.low, B.z], P[2]];
        if (s > 0) { quad(flat, ...P); quad(bevel, ...Q); } else { quad(flat, P[3], P[2], P[1], P[0]); quad(bevel, Q[3], Q[2], Q[1], Q[0]); }
      }
      quad(flat, [A.w, A.top, A.z], [B.w, B.top, B.z], [-B.w, B.top, B.z], [-A.w, A.top, A.z]);
    }
    for (const [m, list] of [[satin, flat], [edge, bevel]]) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
      b.add(m, lengthwise(crease(g, 16)), 0, 0, 0, 0, 0, 0, KEEP);
    }
  },

  /** Mazza da baseball di frassino: pomolo, impugnatura nastrata, fusto affusolato con il marchio a fuoco. */
  bat(b) {
    const ash = PBR.wood(0xeedcbc, { rough: 0.4, rep: 1.3, bump: 0.25, varnish: 0.55 }), grip = PBR.leather(0x1b1b1e, { rough: 0.72, rep: 16, bump: 0.5 });
    b.add(ash, turned([[-0.0885, 0], [-0.0882, 0.012], [-0.0868, 0.0198], [-0.0835, 0.0236], [-0.079, 0.0246], [-0.0745, 0.0232], [-0.069, 0.0186], [-0.062, 0.015], [-0.052, 0.0133], [-0.02, 0.0126], [0.08, 0.0126], [0.165, 0.0131], [0.23, 0.0145],
      [0.3, 0.0175], [0.37, 0.0216], [0.43, 0.0256], [0.5, 0.0296], [0.57, 0.0322], [0.64, 0.0332], [0.7, 0.0331], [0.732, 0.0318], [0.746, 0.0288], [0.752, 0.0245], [0.7525, 0.019], [0.7485, 0.0105], [0.747, 0]], 36), 0, 0, 0, 0, 0, 0, KEEP);
    // Nastro: spire sovrapposte, ognuna un gradino sopra la precedente
    const tape = [[-0.0595, 0.0132], [-0.0593, 0.0146]];
    for (let z = -0.0593; z < 0.158; z += 0.0128) tape.push([z + 0.0004, 0.0143], [z + 0.0118, 0.0149], [z + 0.0126, 0.0147]);
    tape.push([tape[tape.length - 1][0] + 0.0004, 0.0131]);
    b.add(grip, lengthwise(crease(turned(tape, 24), 30)), 0, 0, 0, 0, 0, 0, KEEP);
    b.add(PBR.paper(0x8c1d1d, { rough: 0.6 }), turned([[0.159, 0.0131], [0.1592, 0.0141], [0.1665, 0.0141], [0.1667, 0.0132]], 24), 0, 0, 0, 0, 0, 0, KEEP);
    // Marchio a fuoco sul fusto, leggibile dal lato +X
    const map = canvasTexture('tool:bat', 512, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.strokeStyle = g.fillStyle = '#4a2a12';
      g.lineWidth = 7;
      g.beginPath(); g.ellipse(w / 2, h / 2, w * 0.46, h * 0.44, 0, 0, Math.PI * 2); g.stroke();
      g.lineWidth = 2.5;
      g.beginPath(); g.ellipse(w / 2, h / 2, w * 0.435, h * 0.385, 0, 0, Math.PI * 2); g.stroke();
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '700 74px Oswald, sans-serif'; g.fillText('PARADISE', w / 2, h * 0.47);
      g.font = '500 26px Oswald, sans-serif'; g.fillText('SLUGGER · 33', w / 2, h * 0.76);
      g.font = '500 22px Oswald, sans-serif'; g.fillText('★', w / 2, h * 0.18);
    }, { srgb: true, w: 512, h: 200 });
    const pos = [], nor = [], uv = [], idx = [], NZ = 10, NA = 12, z0 = 0.545, z1 = 0.7, sweep = 1.75, r = (z) => lerp(0.0316, 0.0332, ease(z, 0.545, 0.62)) + 0.00025;
    for (let j = 0; j <= NZ; j++) {
      for (let i = 0; i <= NA; i++) {
        const z = lerp(z0, z1, j / NZ), a = (i / NA - 0.5) * sweep;
        pos.push(Math.cos(a) * r(z), Math.sin(a) * r(z), z); nor.push(Math.cos(a), Math.sin(a), 0); uv.push(1 - j / NZ, i / NA);
        if (j < NZ && i < NA) { const k = j * (NA + 1) + i; idx.push(k, k + 1, k + NA + 2, k, k + NA + 2, k + NA + 1); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    b.add(new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), g, 0, 0, 0, 0, 0, 0, KEEP);
  },

  /** Torcia tattica d'alluminio anodizzato: corpo zigrinato, alette, parabola cromata con il LED e corona d'urto. */
  flashlight(b, g) {
    const black = PBR.metal(0x23252a, { rough: 0.36, rep: 10, bump: 0.15 }), grip = knurled(0x23252a, { rough: 0.42 }), rubber = PBR.rubber(0x131416, { rep: 40 });
    const mirror = new THREE.MeshStandardMaterial({ color: 0xf2f4f6, metalness: 1, roughness: 0.07, side: THREE.DoubleSide });
    const steel = PBR.metal(0x9fa6ad, { rough: 0.22, rep: 12, bump: 0.1 });
    b.add(rubber, turned([[-0.0635, 0], [-0.0633, 0.0045], [-0.062, 0.0068], [-0.059, 0.0076], [-0.056, 0.0078]], 24), 0, 0, 0, 0, 0, 0, KEEP);
    b.add(black, lengthwise(crease(turned([[-0.0585, 0.0078], [-0.0605, 0.0092], [-0.0605, 0.0118], [-0.0585, 0.0132], [-0.053, 0.0134], [-0.0522, 0.0127], [-0.0506, 0.0127], [-0.0498, 0.0134], [-0.0455, 0.0134], [-0.0447, 0.0126]], 36), 30)), 0, 0, 0, 0, 0, 0, KEEP);
    b.add(grip, mesh(turned([[-0.0447, 0.0126], [-0.044, 0.0131], [0.03, 0.0131], [0.0307, 0.0126]], 36), 0.0034), 0, 0, 0, 0, 0, 0, KEEP);
    // Alette di raffreddamento, collare esagonale con il pulsante laterale e testa svasata
    const fins = [[0.0307, 0.0126]];
    for (let i = 0; i < 4; i++) { const z = 0.0325 + i * 0.0042; fins.push([z, 0.0126], [z + 0.0003, 0.0146], [z + 0.0023, 0.0146], [z + 0.0026, 0.0126]); }
    fins.push([0.0495, 0.0132], [0.051, 0.0142], [0.066, 0.0187], [0.0885, 0.019], [0.0905, 0.0183], [0.0905, 0.0166], [0.0875, 0.0163]);
    b.add(black, lengthwise(crease(turned(fins, 40), 30)), 0, 0, 0, 0, 0, 0, KEEP);
    for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * Math.PI * 2; b.add(steel, chip(0.0024, 0.0058, 0.0036, 0.0008), Math.cos(a) * 0.0176, Math.sin(a) * 0.0176, 0.0912, 0, 0, a); }
    b.add(rubber, new THREE.SphereGeometry(0.0046, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0, 0.0141, 0.0502, 0.3, 0, 0, { sy: 0.4 });
    // Anello per il laccetto in coda
    b.add(steel, new THREE.TorusGeometry(0.0042, 0.0008, 8, 20).rotateY(Math.PI / 2), 0, -0.0158, -0.0545);
    b.add(mirror, turned([[0.0665, 0.0026], [0.0672, 0.0052], [0.071, 0.0096], [0.078, 0.0137], [0.0875, 0.0163]], 36), 0, 0, 0, 0, 0, 0, KEEP);
    const led = new THREE.MeshStandardMaterial({ color: 0xe8d44a, roughness: 0.4, emissive: 0xfff0c8, emissiveIntensity: 0 });
    b.add(led, new THREE.CylinderGeometry(0.0028, 0.0028, 0.0016, 16).rotateX(Math.PI / 2), 0, 0, 0.0668);
    b.add(PBR.clear(0xe9f1f8, { opacity: 0.22, rough: 0.04 }), new THREE.CircleGeometry(0.0163, 36), 0, 0, 0.0868);
    // Alone della parabola accesa
    const glow = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xfff2d2, emissiveIntensity: 0, transparent: true, opacity: 0, depthWrite: false, roughness: 1 });
    b.add(glow, new THREE.CircleGeometry(0.0158, 32), 0, 0, 0.0855);
    g.userData.torch = { led, glow };
  },

  /** Chiave combinata cromata: forchetta inclinata di 15° davanti, anello poligonale dietro, stelo a doppio T. */
  wrench(b) {
    const chrome = PBR.metal(0xd7dce0, { rough: 0.17, rep: 8, bump: 0.12 }), satin = PBR.metal(0xaab1b7, { rough: 0.38, rep: 8, bump: 0.3 });
    const Z0 = -0.058, Z1 = 0.128, ring = new THREE.Shape(), hole = new THREE.Path();
    ring.absarc(Z0, 0, 0.0136, 0, Math.PI * 2);
    for (let i = 0; i <= 24; i++) { const a = (i / 24) * Math.PI * 2, r = i % 2 ? 0.0083 : 0.0093; if (i) hole.lineTo(Z0 + Math.cos(a) * r, Math.sin(a) * r); else hole.moveTo(Z0 + r, 0); }
    ring.holes.push(hole);
    b.add(chrome, plate(ring, 0.0112, 0.0014, { curve: 24 }), 0, 0, 0, 0, 0, 0, KEEP);
    // Forchetta: disco con il vano a fianchi paralleli
    const jaw = new THREE.Shape(), ang = 0.26, R = 0.0192, w = 0.0086, a0 = Math.asin(w / R), at = (x, y) => [Z1 + x * Math.cos(ang) - y * Math.sin(ang), x * Math.sin(ang) + y * Math.cos(ang)];
    for (let i = 0; i <= 40; i++) { const a = a0 + (i / 40) * (Math.PI * 2 - 2 * a0), [x, y] = at(Math.cos(a) * R, Math.sin(a) * R * 0.94); if (i) jaw.lineTo(x, y); else jaw.moveTo(x, y); }
    for (const [x, y] of [[-0.0005, -w], [-0.0045, -w * 0.72], [-0.0062, 0], [-0.0045, w * 0.72], [-0.0005, w]]) jaw.lineTo(...at(x, y));
    jaw.closePath();
    b.add(chrome, plate(jaw, 0.0082, 0.0012), 0, 0, 0, 0, 0, 0, KEEP);
    const shank = rounded([[Z0 + 0.008, 0.0062], [Z0 + 0.024, 0.0068, 0.02], [Z1 - 0.03, 0.0076, 0.02], [Z1 - 0.01, 0.0118], [Z1 - 0.01, -0.0118], [Z1 - 0.03, -0.0076, 0.02], [Z0 + 0.024, -0.0068, 0.02], [Z0 + 0.008, -0.0062]]);
    b.add(chrome, plate(shank, 0.0064, 0.0014), 0, 0, 0, 0, 0, 0, KEEP);
    for (const s of [-1, 1]) b.add(satin, plate(rounded([[Z0 + 0.026, 0.0034, 0.003], [Z1 - 0.034, 0.0042, 0.004], [Z1 - 0.034, -0.0042, 0.004], [Z0 + 0.026, -0.0034, 0.003]]), 0.0006, 0.0002, { seg: 1 }), s * 0.0032, 0, 0, 0, 0, 0, KEEP);
  },

  /** Motosega da potatura (manico in alto): carter arancione, avviamento con le feritoie, barra d'acciaio e catena a denti. */
  chainsaw(b) {
    const orange = new THREE.MeshPhysicalMaterial({ color: 0xe2560f, roughness: 0.36, clearcoat: 0.5, clearcoatRoughness: 0.25 }), black = PBR.plastic(0x1d1e21, { rough: 0.5, rep: 16, bump: 0.3 });
    const rubber = PBR.rubber(0x141517, { rep: 34, bump: 0.6 }), alu = PBR.metal(0x8d9399, { rough: 0.46, rep: 8, bump: 0.4 }), steel = PBR.metal(0xc6ccd1, { rough: 0.24, rep: 5, bump: 0.3 }), chain = PBR.metal(0x5b6066, { rough: 0.36, rep: 20, bump: 0.2 });
    // Basamento di magnesio, serbatoi e carter con la gobba del filtro
    b.add(black, plate(rounded([[-0.13, -0.176, 0.012], [-0.134, -0.12, 0.012], [0.112, -0.118, 0.01], [0.118, -0.172, 0.014]]), 0.094, 0.006), 0, 0, 0.005, 0, 0, 0, KEEP);
    b.add(orange, plate(rounded([[-0.128, -0.134, 0.01], [-0.12, -0.075, 0.03], [-0.07, -0.05, 0.03], [0.03, -0.047, 0.04], [0.1, -0.075, 0.03], [0.116, -0.134, 0.012]]), 0.086, 0.012, { seg: 5, deg: 40 }), 0, 0, 0.005, 0, 0, 0, KEEP);
    b.add(alu, plate(rounded([[0.03, -0.165, 0.01], [0.03, -0.09, 0.01], [0.128, -0.1, 0.014], [0.132, -0.16, 0.012]]), 0.07, 0.004), 0, 0, 0, 0, 0, 0, KEEP);
    // Avviamento a strappo sul fianco sinistro: disco, feritoie, vite, maniglia della corda
    b.add(orange, new THREE.CylinderGeometry(0.041, 0.047, 0.014, 40).rotateZ(-Math.PI / 2), 0.05, -0.112, -0.03);
    b.add(black, new THREE.CylinderGeometry(0.012, 0.013, 0.006, 24).rotateZ(-Math.PI / 2), 0.0585, -0.112, -0.03);
    for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; b.add(black, chip(0.0022, 0.0205, 0.0044, 0.001), 0.0565, -0.112 + Math.sin(a) * 0.0262, -0.03 + Math.cos(a) * 0.0262, -a + Math.PI / 2); }
    b.add(alu, pin(0.0042, 0.002, 6), 0.0622, -0.112, -0.03);
    b.add(black, new THREE.CapsuleGeometry(0.0062, 0.03, 5, 14).rotateX(Math.PI / 2 - 0.3), 0.052, -0.064, 0.044);
    for (const z of [-0.088, 0.078]) { b.add(black, pin(0.0135, 0.012, 24), 0.05, -0.15, z); b.add(orange, softBox(0.003, 0.018, 0.0036, 0.001), 0.0565, -0.15, z, 0.4); }
    // Copricatena sul lato della barra con i due dadi, marmitta davanti
    b.add(black, plate(rounded([[-0.015, -0.158, 0.012], [-0.012, -0.092, 0.014], [0.098, -0.088, 0.016], [0.122, -0.108, 0.01], [0.122, -0.152, 0.012]]), 0.02, 0.004), -0.053, 0, 0, 0, 0, 0, KEEP);
    for (const z of [0.052, 0.082]) b.add(steel, new THREE.CylinderGeometry(0.006, 0.006, 0.007, 6).rotateZ(Math.PI / 2), -0.0655, -0.123, z);
    b.add(alu, softBox(0.05, 0.044, 0.018, 0.005), 0.012, -0.128, 0.136);
    for (let i = 0; i < 4; i++) b.add(black, chip(0.03, 0.0026, 0.002, 0.0008), 0.014, -0.114 - i * 0.008, 0.1452);
    b.add(alu, new THREE.CylinderGeometry(0.0055, 0.0065, 0.012, 16).rotateX(1.2), 0.03, -0.144, 0.147);
    // Barra: piastra d'acciaio con la punta tonda, guida scura e la catena che le gira attorno
    const X = -0.047, Y = -0.123, B0 = 0.1, B1 = 0.4, H = 0.0285;
    const bar = new THREE.Shape();
    bar.moveTo(B0, -H * 0.86); bar.lineTo(B1, -H); bar.absarc(B1, 0, H, -Math.PI / 2, Math.PI / 2); bar.lineTo(B0, H * 0.86); bar.closePath();
    b.add(steel, plate(bar, 0.0046, 0.0006, { seg: 1, curve: 24 }), X, Y, 0, 0, 0, 0, KEEP);
    b.add(chain, plate(bar, 0.002, 0.0003, { seg: 1, curve: 24, grow: 0.0014 }), X, Y, 0, 0, 0, 0, KEEP);
    for (const s of [-1, 1]) { b.add(chain, pin(0.0062, 0.0006, 20), X + s * 0.0025, Y, B1); b.add(black, softBox(0.0006, 0.013, 0.1, 0.0002), X + s * 0.0024, Y, 0.235); }
    const len = B1 - B0, top = Math.hypot(len, H * 0.14), arc = Math.PI * H, total = top * 2 + arc, links = Math.round(total / 0.0094);
    for (let i = 0; i < links; i++) {
      let s = (i / links) * total, z, y, a;
      if (s < top) { const k = s / top; z = lerp(B0, B1, k); y = lerp(H * 0.86, H, k); a = Math.PI / 2; }
      else if (s < top + arc) { a = Math.PI / 2 - (s - top) / H; z = B1 + Math.cos(a) * H; y = Math.sin(a) * H; }
      else { const k = (s - top - arc) / top; z = lerp(B1, B0, k); y = -lerp(H, H * 0.86, k); a = -Math.PI / 2; }
      const cut = i % 4 === 0, out = cut ? 0.0052 : 0.0034;
      // Maglia: tangente alla barra; ogni quattro un dente più alto e largo, con il limitatore davanti
      b.add(chain, chip(cut ? 0.0072 : 0.0062, cut ? 0.0082 : 0.0058, 0.0078, 0.0012), X + (cut ? (i % 8 ? 0.0006 : -0.0006) : 0), Y + y + Math.sin(a) * out, z + Math.cos(a) * out, Math.PI / 2 - a);
      if (cut) b.add(steel, chip(0.0086, 0.0012, 0.0062, 0.0004), X + (i % 8 ? 0.0006 : -0.0006), Y + y + Math.sin(a) * (out + 0.0044), z + Math.cos(a) * (out + 0.0044), Math.PI / 2 - a + 0.12);
    }
    // Manico in alto con grilletto e sicura, impugnatura tubolare a sinistra, paramano
    b.add(rubber, tube([[0, -0.082, -0.122], [0, -0.03, -0.116], [0, -0.003, -0.086], [0, 0, -0.04], [0, 0, 0.03], [0, -0.004, 0.072], [0, -0.028, 0.096], [0, -0.074, 0.098]], 0.0148, 60, 18));
    b.add(orange, softBox(0.009, 0.02, 0.03, 0.004), 0, -0.0165, 0.046, 0.25);
    b.add(black, softBox(0.011, 0.008, 0.044, 0.003), 0, 0.0142, 0.004);
    b.add(rubber, tube([[0.03, -0.058, 0.094], [0.066, -0.05, 0.09], [0.085, -0.074, 0.086], [0.086, -0.118, 0.08], [0.074, -0.158, 0.074], [0.04, -0.17, 0.072]], 0.0088, 44, 14));
    const guard = rounded([[-0.05, -0.1, 0.003], [-0.039, -0.1, 0.003], [-0.036, -0.034, 0.012], [0.036, -0.034, 0.012], [0.039, -0.1, 0.003], [0.05, -0.1, 0.003], [0.054, 0.02, 0.02], [0.036, 0.037, 0.02], [-0.036, 0.037, 0.02], [-0.054, 0.02, 0.02]]);
    b.add(black, crease(new THREE.ExtrudeGeometry(guard, { depth: 0.0035, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.0015, bevelOffset: -0.0015, bevelSegments: 2, curveSegments: 8 })), 0.003, 0, 0.128, 0.2);
  },

  /** Semiautomatica 9 mm: coordinate da armaiolo (canna verso −Y, sopra +Z, fianco sinistro +X), girate da makeTool nel pugno. */
  pistol(b, g) {
    const slide = PBR.metal(0x3a3d43, { rough: 0.38, rep: 12, bump: 0.18 }), poly = PBR.plastic(0x1a1b1e, { rough: 0.62, rep: 26, bump: 0.35 }), steel = PBR.metal(0xaab0b6, { rough: 0.2, rep: 12, bump: 0.1 });
    const groove = PBR.metal(0x17181b, { rough: 0.6, rep: 12 }), white = PBR.plastic(0xf2f2ea, { rough: 0.4 }), grip = knurled(0x141517, { rough: 0.85, metal: 0, bump: 2.2 });
    // Il profilo è nel piano (avanti, su): avanti = −Y, su = +Z
    const side = (geo) => geo.applyMatrix4(new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1));
    // Carrello con il taglio della finestra d'espulsione, tacche di presa e volata
    b.add(slide, side(plate(rounded([[-0.0465, 0.0325, 0.001], [-0.0465, 0.058, 0.004], [-0.043, 0.0625, 0.003], [0.136, 0.0625, 0.003], [0.1405, 0.057, 0.004], [0.1405, 0.0325, 0.002]]), 0.0256, 0.0036, { seg: 4, deg: 40 })));
    for (let i = 0; i < 7; i++) b.add(groove, chip(0.0262, 0.0016, 0.0215, 0.0005), 0, 0.0405 - i * 0.0042, 0.0465, 0.12);
    for (let i = 0; i < 4; i++) b.add(groove, chip(0.0262, 0.0016, 0.0175, 0.0005), 0, -0.1165 - i * 0.0042, 0.0465, 0.12);
    b.add(groove, chip(0.0165, 0.0325, 0.0135, 0.0008), -0.0052, -0.036, 0.0566);
    b.add(steel, softBox(0.0152, 0.031, 0.013, 0.0014), -0.0052, -0.036, 0.0561);
    b.add(steel, rod(0.0068, 0.004, 24), 0, -0.1405, 0.05);
    b.add(groove, rod(0.0047, 0.0046, 20), 0, -0.1406, 0.05);
    b.add(steel, rod(0.0032, 0.003, 16), 0, -0.1405, 0.038);
    // Mire con i tre punti bianchi
    b.add(groove, chip(0.0042, 0.0072, 0.0062, 0.0008), 0, -0.1315, 0.0648);
    for (const s of [-1, 1]) { b.add(groove, chip(0.0074, 0.0074, 0.0068, 0.0008), s * 0.006, 0.0375, 0.0651); b.add(white, new THREE.SphereGeometry(0.0011, 8, 6), s * 0.0052, 0.0412, 0.066); }
    b.add(white, new THREE.SphereGeometry(0.0012, 8, 6), 0, -0.1279, 0.0658);
    // Fusto in polimero con ponticello e impugnatura in un pezzo solo
    const frame = rounded([[-0.0462, 0.0325, 0.001], [0.1115, 0.0325, 0.001], [0.1125, 0.0145, 0.003], [0.062, 0.0128, 0.003], [0.0592, -0.0025, 0.004], [0.054, -0.0118, 0.005], [0.019, -0.0118, 0.004], [0.0134, -0.0165, 0.005],
      [-0.0066, -0.0868, 0.003], [-0.0108, -0.0888, 0.003], [-0.0408, -0.0832, 0.004], [-0.0228, -0.0145, 0.014], [-0.0285, 0.0035, 0.01], [-0.0468, 0.0145, 0.004], [-0.0486, 0.0212, 0.003], [-0.0462, 0.0262, 0.003]]);
    frame.holes.push(rounded([[0.0186, -0.0064, 0.003], [0.0492, -0.0064, 0.007], [0.0545, 0.0122, 0.003], [0.0232, 0.0128, 0.004], [0.0162, 0.002, 0.004]], THREE.Path));
    b.add(poly, side(plate(frame, 0.0238, 0.003, { seg: 4, deg: 40 })));
    for (let i = 0; i < 3; i++) b.add(groove, chip(0.0166, 0.0052, 0.004, 0.0006), 0, -0.077 - i * 0.0102, 0.0144);
    // Guancette zigrinate, dorso e fondello del caricatore
    for (const s of [-1, 1]) b.add(grip, mesh(lengthwise(softBox(0.0024, 0.0265, 0.066, 0.0011)), 0.0028), s * 0.0116, 0.0115, -0.0375, 0.28, 0, 0, KEEP);
    b.add(slide, softBox(0.0262, 0.0395, 0.0078, 0.0024), 0, 0.0236, -0.0892, 0.17);
    // Grilletto con la sicura, leve sul fianco sinistro e pulsante del caricatore
    b.add(poly, side(plate(rounded([[0.0305, 0.013, 0.001], [0.0365, 0.013, 0.001], [0.0335, 0.004, 0.006], [0.037, -0.0048, 0.001], [0.0325, -0.0042, 0.001], [0.0285, 0.004, 0.006]]), 0.0064, 0.0009)));
    b.add(steel, side(plate(rounded([[0.0318, 0.0085, 0.0005], [0.0344, 0.0085, 0.0005], [0.0348, -0.0032, 0.0005], [0.0326, -0.0026, 0.0005]]), 0.0022, 0.0003, { seg: 1, grow: 0.0008 })));
    b.add(slide, chip(0.002, 0.029, 0.0042, 0.0009), 0.0125, -0.014, 0.0265);
    b.add(slide, chip(0.0022, 0.009, 0.0036, 0.0009), 0.0125, -0.052, 0.0245);
    b.add(slide, chip(0.0024, 0.0068, 0.0062, 0.0011), 0.0124, -0.0105, -0.0065);
    const muzzle = new THREE.Object3D();
    muzzle.name = 'muzzle';
    muzzle.position.set(0, -0.15, 0.05);
    g.add(muzzle);
  },

  /** Telefono: cornice di titanio, vetro davanti e dietro, isola con tre obiettivi, schermo acceso sulla schermata iniziale. */
  phone(b) {
    const W = 0.07, H = 0.1445, box = (w, h, r) => rounded([[-w / 2, -h / 2, r], [w / 2, -h / 2, r], [w / 2, h / 2, r], [-w / 2, h / 2, r]]);
    const face = (w, h, r, t, bev) => { const g = new THREE.ExtrudeGeometry(box(w, h, r), { depth: t - 2 * bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelOffset: -bev, bevelSegments: 3, curveSegments: 12 }); g.translate(0, 0, -(t - 2 * bev) / 2); return crease(g, 36); };
    const frame = PBR.metal(0x8f8a84, { rough: 0.3, rep: 14, bump: 0.12 }), back = new THREE.MeshPhysicalMaterial({ color: 0x2a3340, roughness: 0.34, clearcoat: 0.6, clearcoatRoughness: 0.3 });
    const gloss = new THREE.MeshPhysicalMaterial({ color: 0x050607, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.04 });
    b.add(frame, face(W, H, 0.0125, 0.0079, 0.0012));
    b.add(gloss, face(W - 0.0018, H - 0.0018, 0.0117, 0.0012, 0.0005), 0, 0, 0.0036);
    b.add(back, face(W - 0.0018, H - 0.0018, 0.0117, 0.0012, 0.0005), 0, 0, -0.0036);
    const map = canvasTexture('tool:phone', 256, (g, w, h) => {
      const sky = g.createLinearGradient(0, 0, w * 0.3, h);
      sky.addColorStop(0, '#1b1446'); sky.addColorStop(0.45, '#8a2f7c'); sky.addColorStop(0.75, '#f0733f'); sky.addColorStop(1, '#ffc25a');
      g.fillStyle = sky; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,226,150,0.9)'; g.beginPath(); g.arc(w * 0.66, h * 0.72, w * 0.13, 0, 7); g.fill();
      g.fillStyle = '#17112e';
      for (const [x, y, s] of [[0.1, 0.99, 1], [0.86, 1.02, 1.25]]) { // palme in controluce
        g.save(); g.translate(w * x, h * y); g.scale(s, s);
        g.fillRect(-2.5, -96, 5, 96);
        for (let i = 0; i < 9; i++) { g.save(); g.translate(0, -96); g.rotate(-Math.PI / 2 + (i - 4) * 0.42); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(26, -11, 48, 9); g.quadraticCurveTo(24, -1, 0, 0); g.fill(); g.restore(); }
        g.restore();
      }
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      g.font = '600 17px Inter, sans-serif'; g.fillText('20:26', 44, 27);
      g.fillRect(w - 52, 15, 26, 11);
      g.fillStyle = '#000'; g.beginPath(); g.roundRect(w / 2 - 34, 10, 68, 20, 10); g.fill();
      const cols = ['#2f80ed', '#27ae60', '#f2994a', '#eb5757', '#f0b43c', '#9b51e0', '#ff5fb4', '#56ccf2', '#e8e8ea', '#34383f', '#219653', '#bb6bd9'];
      const icon = (x, y, s, c) => {
        g.fillStyle = c; g.beginPath(); g.roundRect(x, y, s, s, s * 0.24); g.fill();
        g.fillStyle = c === '#e8e8ea' ? '#34383f' : 'rgba(255,255,255,0.92)'; g.beginPath(); g.arc(x + s / 2, y + s / 2, s * 0.21, 0, 7); g.fill();
      };
      for (let i = 0; i < 12; i++) icon(20 + (i % 4) * 58, 74 + Math.floor(i / 4) * 66, 42, cols[i]);
      g.fillStyle = 'rgba(255,255,255,0.28)'; g.beginPath(); g.roundRect(10, h - 70, w - 20, 60, 22); g.fill();
      for (let i = 0; i < 4; i++) icon(20 + i * 58, h - 61, 42, cols[(i * 5 + 1) % 12]);
    }, { srgb: true, w: 256, h: 536 });
    const lit = new THREE.ShapeGeometry(box(W - 0.0052, H - 0.0052, 0.01), 12), p = lit.attributes.position, uv = lit.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (W - 0.0052) + 0.5, p.getY(i) / (H - 0.0052) + 0.5);
    b.add(new THREE.MeshStandardMaterial({ color: 0x050607, roughness: 0.08, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.85 }), lit, 0, 0, 0.00432, 0, 0, 0, KEEP);
    // Isola degli obiettivi in alto (a sinistra guardando il retro), tasti sulla cornice
    b.add(back, softBox(0.034, 0.035, 0.0024, 0.0011, 3), 0.0145, 0.0515, -0.0048);
    for (const [x, y] of [[0.0225, 0.0595], [0.0225, 0.0435], [0.0075, 0.0515]]) {
      b.add(frame, new THREE.CylinderGeometry(0.0068, 0.0068, 0.0018, 28).rotateX(Math.PI / 2), x, y, -0.0062);
      b.add(gloss, new THREE.CylinderGeometry(0.0057, 0.0057, 0.0021, 28).rotateX(Math.PI / 2), x, y, -0.0062);
    }
    b.add(PBR.plastic(0xfff3cf, { rough: 0.3 }), new THREE.CylinderGeometry(0.0019, 0.0019, 0.0006, 14).rotateX(Math.PI / 2), 0.0075, 0.0632, -0.0061);
    b.add(frame, chip(0.0012, 0.017, 0.0026, 0.0006), -W / 2 - 0.0002, 0.022, 0);
    for (const y of [0.016, 0.031]) b.add(frame, chip(0.0012, 0.0105, 0.0026, 0.0006), W / 2 + 0.0002, y, 0);
  },

  /** Chiavi dell'auto: la chiave seghettata tra pollice e indice, sotto pende il telecomando con i pulsanti. */
  keys(b) {
    const steel = PBR.metal(0xcfd4d9, { rough: 0.2, rep: 14, bump: 0.12 }), shell = new THREE.MeshPhysicalMaterial({ color: 0x121316, roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.2 }), soft = PBR.rubber(0x34383f, { rep: 40 });
    const Z = -0.01, head = new THREE.Shape(), hole = new THREE.Path(), blade = [[Z + 0.0115, 0.0042], [Z + 0.052, 0.0042], [Z + 0.056, 0.0008], [Z + 0.053, -0.0022]];
    for (let i = 0; i < 7; i++) blade.push([Z + 0.0505 - i * 0.0052, i % 2 ? -0.0042 : -0.0016]);
    blade.push([Z + 0.0115, -0.0042]);
    head.absarc(Z, 0, 0.0125, 0, Math.PI * 2);
    hole.absarc(Z - 0.0068, 0, 0.0028, 0, Math.PI * 2);
    head.holes.push(hole);
    b.add(steel, plate(rounded(blade.map(([z, y]) => [z, y, 0.0006])), 0.0021, 0.0003, { seg: 1 }), 0, 0, 0, 0, 0, 0, KEEP);
    b.add(steel, plate(head, 0.0026, 0.0006, { seg: 2, curve: 20 }), 0, 0, 0, 0, 0, 0, KEEP);
    b.add(steel, new THREE.TorusGeometry(0.0125, 0.0011, 10, 36), 0, -0.0112, Z - 0.0068);
    b.add(steel, new THREE.TorusGeometry(0.0118, 0.0009, 10, 36), 0, -0.0114, Z - 0.0058, 0.07);
    // Telecomando appeso all'anello, girato di sbieco (ry)
    const ry = 0.6, c = Math.cos(ry), n = Math.sin(ry), hang = (m, geo, x, y, z) => b.add(m, geo, x * c + z * n, y - 0.0562, Z - 0.0068 - x * n + z * c, 0, ry, 0);
    hang(shell, softBox(0.034, 0.062, 0.0125, 0.0058, 4), 0, 0, 0);
    hang(steel, softBox(0.0347, 0.0036, 0.0085, 0.0014), 0, 0.0215, 0);
    for (let i = 0; i < 3; i++) hang(soft, softBox(0.0215, 0.0105, 0.0022, 0.001), 0, 0.0095 - i * 0.0134, 0.0061);
  },

  /** Chiave d'albergo d'ottone con il pesante portachiavi laccato e la targhetta. */
  hotelkey(b) {
    const brass = PBR.brass(0xd0a94e, { rough: 0.22 }), lacquer = new THREE.MeshPhysicalMaterial({ color: 0x6e1622, roughness: 0.3, clearcoat: 0.85, clearcoatRoughness: 0.12 });
    b.add(brass, turned([[-0.012, 0.0032], [0.012, 0.0032], [0.013, 0.0046], [0.0165, 0.0046], [0.0175, 0.0032], [0.05, 0.0031], [0.0508, 0.0024], [0.051, 0]], 20), 0, 0, 0, 0, 0, 0, KEEP);
    // Testa traforata a tre lobi e mappa a pettine
    for (const [y, z] of [[0.0075, -0.0215], [-0.0075, -0.0215], [0, -0.032]]) b.add(brass, new THREE.TorusGeometry(0.0072, 0.0021, 10, 26).rotateY(Math.PI / 2), 0, y, z);
    b.add(brass, plate(rounded([[0.033, -0.002], [0.033, -0.0155, 0.0008], [0.0365, -0.0155, 0.0004], [0.0365, -0.0095, 0.0004], [0.0395, -0.0095, 0.0004], [0.0395, -0.0155, 0.0004], [0.0465, -0.0155, 0.0008], [0.0465, -0.002]]), 0.0034, 0.0004, { seg: 1 }), 0, 0, 0, 0, 0, 0, KEEP);
    // Anellini e portachiavi a pera che pende
    b.add(brass, new THREE.TorusGeometry(0.0075, 0.0009, 8, 26), 0, -0.0062, -0.0385, 0, 0.5);
    b.add(brass, new THREE.TorusGeometry(0.0042, 0.0008, 8, 20).rotateY(Math.PI / 2), 0, -0.0155, -0.0395);
    const fob = (pts) => new THREE.LatheGeometry(pts.map(([r, y]) => V2(r, y)), 36);
    b.add(brass, fob([[0, -0.0275], [0.0062, -0.0272], [0.0085, -0.0255], [0.0078, -0.0225], [0.0036, -0.0205], [0.0028, -0.0185], [0, -0.0183]]), 0, 0, -0.0395);
    b.add(lacquer, fob([[0, -0.0775], [0.0085, -0.0768], [0.0152, -0.0722], [0.0172, -0.0655], [0.0165, -0.0568], [0.0128, -0.0428], [0.0092, -0.0335], [0.0078, -0.0272], [0, -0.0272]]), 0, 0, -0.0395);
    b.add(brass, new THREE.TorusGeometry(0.0169, 0.0012, 10, 40).rotateX(Math.PI / 2), 0, -0.0628, -0.0395);
  },
};
/* ---------------------------------------------------------------------------------------------------------------
   Uso: in mano e appoggiati
   --------------------------------------------------------------------------------------------------------------- */
export const isTool = (kind) => Object.hasOwn(TOOLS, kind);
/** Attrezzo pronto per la mano (mountHeld). userData.torch = materiali da accendere della torcia. */
export function makeTool(kind) {
  const out = new THREE.Group(), g = new THREE.Group(), b = new PbrBatch();
  out.add(g);
  g.position.set(0, -0.02, 0.02);
  if (kind === 'pistol') { g.rotation.y = Math.PI / 2; g.position.set(0, 0, -0.03); }
  if (kind === 'phone') g.rotation.z = Math.PI; // il lato alto dello schermo verso la punta delle dita
  TOOLS[kind](b, g);
  b.build(g);
  if (g.userData.torch) out.userData.torch = g.userData.torch;
  return out;
}

/** Torcia accesa (k 0-1): solo intensità dei materiali, nessuno shader nuovo. */
export function torchGlow(tool, k) {
  const t = tool && tool.userData.torch;
  if (!t || t.k === k) return;
  t.k = k;
  t.led.emissiveIntensity = 6 * k;
  t.glow.emissiveIntensity = 3.2 * k;
  t.glow.opacity = 0.92 * k;
}

// Come si posa ogni attrezzo: asse dell'attrezzo rivolto in alto e inclinazione naturale (rad, davanti in basso)
const LAY = { screwdriver: ['y', 0.09], knife: ['x', 0], bat: ['x', -0.011], flashlight: ['y', -0.043], chainsaw: ['y', 0], pistol: ['x', 0] };
export const canLay = (kind) => Object.hasOwn(LAY, kind);
const _m = new THREE.Matrix4(), _x = new THREE.Vector3(1, 0, 0), _y = new THREE.Vector3(0, 1, 0), _z = new THREE.Vector3(0, 0, 1);
/** Lo stesso attrezzo appoggiato sul piano: lato lungo su X, davanti verso +X. */
export function layTool(kind) {
  const out = new THREE.Group(), g = makeTool(kind), [up, dip] = LAY[kind];
  out.add(g);
  // Colonne = dove finiscono X, Y e Z dell'attrezzo (la pistola ha la canna verso −Y)
  if (kind === 'pistol') { g.children[0].rotation.set(0, 0, 0); _m.makeBasis(_y, _x.clone().negate(), _z); }
  else if (up === 'x') _m.makeBasis(_y, _z, _x);
  else _m.makeBasis(_z.clone().negate(), _y, _x);
  g.quaternion.setFromRotationMatrix(_m);
  if (dip) g.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(_z, -dip));
  return out;
}
