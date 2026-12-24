// Confezioni 3D dei prodotti tipici, profumi e ricordi venduti nell'aeroporto (localgoods.js), a grandezza naturale e in PBR.
// goodModel(id) ritorna un gruppo in piedi (base a y = 0, fronte verso +Z): lo usano gli espositori dei negozi (airshops.js),
// la valigia e i cassetti (props.js). Grafica di fantasia: nessun marchio reale.
import * as THREE from 'three';
import { PBR, PbrBatch, canvasTexture, coarseGeometry, pillowGeometry, rod, softBox } from './pbrtex.js';
import { getCity } from './birthdata.js';
import { GOOD_KINDS, localGood } from './localgoods.js';
import { buildMonumentModel } from './landmarks.js';
import { mergeColored } from './aircraft.js';
import { tr } from './i18n.js';

const lathe = (pts, seg = 40) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
const hash = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

/** Colori delle etichette: [fondo, scritte, accento]. */
const TONES = [
  ['#f4ead6', '#5a1f1a', '#b5432e'], ['#1f3a2c', '#f2e2b4', '#d9a83c'], ['#7d1a26', '#fbeccb', '#e2b75a'], ['#17324f', '#f6f0e0', '#e0a43a'],
  ['#e9b22c', '#3a1f0f', '#a52a1c'], ['#f7f4ec', '#1c4a5a', '#2f8f8a'], ['#2b211c', '#f0d9a8', '#c98f3a'], ['#dfe8dc', '#2f4a2c', '#7a9a3a'],
];
const toneOf = (id) => TONES[hash(id) % TONES.length];

function fit(g, text, x, y, max, size, font = 'Georgia, "Times New Roman", serif', weight = 700) {
  let s = size;
  do { g.font = `${weight} ${s}px ${font}`; s -= 1; } while (s > 6 && g.measureText(text).width > max);
  g.fillText(text, x, y);
}

/** Etichetta: cornice, nome su una o due righe, città, fregio. */
function label(g, x, y, w, h, name, city, [bg, ink, acc], round = false) {
  g.save();
  g.fillStyle = bg; g.fillRect(x, y, w, h);
  g.strokeStyle = acc; g.lineWidth = Math.max(1.5, h * 0.018);
  g.strokeRect(x + h * 0.045, y + h * 0.045, w - h * 0.09, h - h * 0.09);
  g.lineWidth = Math.max(1, h * 0.007);
  g.strokeRect(x + h * 0.075, y + h * 0.075, w - h * 0.15, h - h * 0.15);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const cx = x + w / 2, words = name.split(' '), two = name.length > 11 && words.length > 1, mid = Math.ceil(words.length / 2);
  // Fregio: rosetta con due rami
  g.fillStyle = acc;
  g.beginPath(); g.arc(cx, y + h * 0.2, h * 0.055, 0, 7); g.fill();
  for (const s of [-1, 1]) for (let i = 1; i < 5; i++) { g.beginPath(); g.ellipse(cx + s * h * (0.075 + i * 0.058), y + h * (0.2 + 0.004 * i * i), h * 0.03, h * 0.014, s * 0.5, 0, 7); g.fill(); }
  g.fillStyle = ink;
  if (two) { fit(g, words.slice(0, mid).join(' '), cx, y + h * 0.42, w * 0.78, h * 0.2); fit(g, words.slice(mid).join(' '), cx, y + h * 0.62, w * 0.78, h * 0.2); }
  else fit(g, name, cx, y + h * 0.52, w * 0.78, h * 0.26);
  g.fillStyle = acc; g.fillRect(cx - w * 0.16, y + h * 0.745, w * 0.32, Math.max(1, h * 0.008));
  g.fillStyle = ink; fit(g, tr(city).toUpperCase(), cx, y + h * 0.83, w * 0.66, h * 0.085, 'Oswald, sans-serif', 500);
  g.restore();
  void round;
}

const labelTex = (id, name, city, w = 384, h = 256, tone = toneOf(id)) => canvasTexture(`good:${id}:${tr(city)}`, w, (g) => label(g, 0, 0, w, h, name, city, tone), { srgb: true, w, h });
const flatLabel = (b, map, w, h, x, y, z, rx = 0, ry = 0) => b.add(PBR.paper(0xffffff, { map, rough: 0.55, bump: 0.05 }), new THREE.PlaneGeometry(w, h), x, y, z, rx, ry, 0, { uv: 'keep' });
const wrap = (b, map, r, h, y, sweep = 2.6) => b.add(PBR.paper(0xffffff, { map, rough: 0.55, bump: 0.05 }), new THREE.CylinderGeometry(r, r, h, 30, 1, true, -sweep / 2, sweep), 0, y, 0, 0, 0, 0, { uv: 'keep' });
const glassOf = (c, o) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.03, transparent: true, opacity: o, envMapIntensity: 1.3 });

/** Bottiglia tornita: [corpo r, altezza corpo, collo r, altezza totale]. */
function bottle(b, [R, hb, rn, H], glass, liquid, cap, capH = 0.045) {
  const s = R * 0.72;
  b.add(glass, lathe([[0, 0], [R * 0.86, 0], [R, 0.006], [R, hb], [R * 0.93, hb + s * 0.35], [R * 0.62, hb + s * 0.95], [rn * 1.08, hb + s * 1.5], [rn, hb + s * 1.9], [rn, H - 0.012], [rn * 1.18, H - 0.01], [rn * 1.18, H], [0, H]]));
  if (liquid) b.add(liquid, lathe([[0, 0.006], [R * 0.9, 0.006], [R * 0.93, 0.012], [R * 0.93, hb], [R * 0.56, hb + s * 0.95], [rn * 0.85, hb + s * 1.7], [0, hb + s * 1.7]], 28));
  b.add(cap, lathe([[rn * 1.24, H - capH], [rn * 1.24, H + 0.002], [rn * 1.05, H + 0.004], [0, H + 0.004]], 26));
}

const PACKS = {
  bag(b, id, name, city, tone, hue) {
    const g = pillowGeometry(0.15, 0.052, 0.21, 0.012, 0.5, 4);
    g.rotateX(Math.PI / 2);
    b.add(PBR.plastic(hue, { rough: 0.3, clear: 0.6 }), g, 0, 0.105, 0);
    for (const y of [0.004, 0.206]) b.add(PBR.metal(0xd9dcdf, { rough: 0.35, rep: 14 }), softBox(0.15, 0.012, 0.004, 0.0015), 0, y, 0);
    flatLabel(b, labelTex(id, name, city, 384, 256, tone), 0.112, 0.082, 0, 0.112, 0.0388);
  },
  box(b, id, name, city, tone, hue) {
    b.add(PBR.paper(hue, { rough: 0.45, bump: 0.05 }), softBox(0.2, 0.13, 0.06, 0.003), 0, 0.065, 0);
    flatLabel(b, labelTex(id, name, city, 384, 256, tone), 0.18, 0.112, 0, 0.066, 0.0305);
    b.add(PBR.fabric(0xc9a24a, { rep: 60 }), softBox(0.201, 0.007, 0.0612, 0.001), 0, 0.128, 0);
  },
  flat(b, id, name, city, tone, hue) {
    b.add(PBR.paper(hue, { rough: 0.4, bump: 0.05 }), softBox(0.19, 0.12, 0.028, 0.003), 0, 0.06, 0, -0.16);
    flatLabel(b, labelTex(id, name, city, 384, 256, tone), 0.172, 0.104, 0, 0.063, 0.0148, -0.16);
    // Leggio dell'espositore
    b.add(PBR.clear(0xeef4f6, { opacity: 0.35 }), softBox(0.15, 0.004, 0.05, 0.001), 0, 0.002, -0.012);
  },
  cake(b, id, name, city, tone, hue) {
    b.add(PBR.paper(hue, { rough: 0.45, bump: 0.05 }), softBox(0.21, 0.17, 0.21, 0.004), 0, 0.085, 0);
    flatLabel(b, labelTex(id, name, city, 384, 256, tone), 0.165, 0.11, 0, 0.088, 0.1055);
    const rib = PBR.fabric(0xb8273a, { rep: 60 });
    b.add(rib, softBox(0.018, 0.0015, 0.213, 0.0006), 0, 0.1706, 0);
    b.add(rib, softBox(0.213, 0.0015, 0.018, 0.0006), 0, 0.1712, 0);
    for (const s of [-1, 1]) { const t = new THREE.TorusGeometry(0.022, 0.0042, 8, 22); t.scale(1, 0.62, 1.6); b.add(rib, t, s * 0.021, 0.186, 0, 0, s * 0.4, s * 0.3); }
    b.add(rib, softBox(0.016, 0.013, 0.016, 0.004), 0, 0.179, 0);
  },
  tin(b, id, name, city, tone, hue) {
    b.add(PBR.metal(hue, { rough: 0.32, rep: 8 }), lathe([[0, 0], [0.044, 0], [0.046, 0.002], [0.046, 0.108], [0, 0.108]]));
    b.add(PBR.metal(0xd8b45a, { rough: 0.25, rep: 8 }), lathe([[0.0475, 0.1], [0.0475, 0.118], [0.046, 0.121], [0.012, 0.122], [0.01, 0.13], [0, 0.131]]));
    wrap(b, labelTex(id, name, city, 384, 256, tone), 0.0463, 0.08, 0.052);
  },
  jar(b, id, name, city, tone, hue) {
    b.add(new THREE.MeshPhysicalMaterial({ color: hue, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.04 }), lathe([[0, 0.003], [0.035, 0.003], [0.0365, 0.008], [0.0365, 0.076], [0.031, 0.084], [0, 0.084]]));
    b.add(glassOf(0xeef6f4, 0.24), lathe([[0, 0], [0.036, 0], [0.0385, 0.004], [0.0385, 0.08], [0.0325, 0.091], [0.0325, 0.1], [0, 0.1]]));
    b.add(PBR.metal(0xd7b55f, { rough: 0.3, rep: 8 }), lathe([[0.0355, 0.092], [0.0355, 0.106], [0.034, 0.1085], [0, 0.109]]));
    wrap(b, labelTex(id, name, city, 384, 256, tone), 0.0389, 0.052, 0.043, 2.9);
  },
  oil(b, id, name, city, tone) {
    bottle(b, [0.034, 0.16, 0.0125, 0.27], glassOf(0x2f4a1a, 0.62), PBR.plastic(0x9a9a1c, { rough: 0.12, clear: 1 }), PBR.metal(0xc9a24a, { rough: 0.3 }), 0.03);
    wrap(b, labelTex(id, name, city, 384, 256, tone), 0.0344, 0.075, 0.08, 2.9);
  },
  wine(b, id, name, city, tone) {
    const dark = new THREE.MeshPhysicalMaterial({ color: 0x0e1a10, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.2 });
    bottle(b, [0.0375, 0.185, 0.0138, 0.3], dark, null, PBR.metal(parseInt(tone[2].slice(1), 16), { rough: 0.35 }), 0.062);
    wrap(b, labelTex(id, name, city, 384, 256, tone), 0.0379, 0.08, 0.1, 2.7);
  },
  liquor(b, id, name, city, tone, hue) {
    b.add(glassOf(0xf4fafa, 0.26), softBox(0.082, 0.17, 0.052, 0.012), 0, 0.085, 0);
    b.add(new THREE.MeshPhysicalMaterial({ color: hue, roughness: 0.06, transparent: true, opacity: 0.8, clearcoat: 1 }), softBox(0.074, 0.138, 0.044, 0.01), 0, 0.076, 0);
    b.add(glassOf(0xf4fafa, 0.3), lathe([[0.026, 0.168], [0.014, 0.18], [0.0135, 0.21], [0, 0.21]], 26));
    b.add(PBR.wood(0x6b4527), lathe([[0, 0.205], [0.0185, 0.205], [0.0195, 0.209], [0.0195, 0.228], [0.017, 0.232], [0, 0.232]], 26));
    flatLabel(b, labelTex(id, name, city, 384, 256, tone), 0.07, 0.075, 0, 0.076, 0.0265);
  },
  beer(b, id, name, city, tone) {
    const amber = new THREE.MeshPhysicalMaterial({ color: 0x4a220a, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03, transparent: true, opacity: 0.93 });
    bottle(b, [0.0305, 0.125, 0.0125, 0.23], amber, null, PBR.metal(parseInt(tone[2].slice(1), 16), { rough: 0.3 }), 0.007);
    wrap(b, labelTex(id, name, city, 384, 256, tone), 0.0309, 0.06, 0.07, 2.9);
  },
  soda(b, id, name, city, tone, hue) {
    const al = PBR.metal(0xd5d9dc, { rough: 0.24, rep: 8 });
    b.add(PBR.metal(hue, { rough: 0.28, rep: 8 }), lathe([[0.0265, 0.006], [0.033, 0.014], [0.033, 0.108], [0.0275, 0.119]]));
    b.add(al, lathe([[0, 0.004], [0.022, 0.003], [0.0262, 0], [0.0268, 0.007]]));
    b.add(al, lathe([[0.0278, 0.1185], [0.0285, 0.122], [0.0262, 0.1225], [0.0245, 0.119], [0, 0.119]]));
    b.add(al, softBox(0.012, 0.0015, 0.021, 0.0006), 0, 0.1202, 0.003);
    wrap(b, labelTex(id, name, city, 384, 256, tone), 0.0333, 0.078, 0.06, 2.9);
  },
  can(b, id, name, city, tone) {
    const g = softBox(0.112, 0.026, 0.072, 0.012);
    b.add(PBR.metal(0xd8c489, { rough: 0.3, rep: 8 }), g, 0, 0.013, 0);
    b.add(PBR.metal(0xc9ced2, { rough: 0.28 }), softBox(0.018, 0.0018, 0.013, 0.0007), 0.036, 0.0272, 0);
    flatLabel(b, labelTex(id, name, city, 384, 256, tone), 0.088, 0.054, -0.004, 0.0266, 0, -Math.PI / 2);
  },
  salami(b, id, name, city, tone, hue) {
    const skin = PBR.paper(0xe4dace, { rough: 0.85, rep: 14, bump: 0.7 }), cord = PBR.fabric(0xb08a55, { rep: 60 }), L = 0.21, R = 0.031;
    const body = lathe([[0, -L / 2], [R * 0.42, -L / 2 + 0.003], [R * 0.8, -L / 2 + 0.013], [R, -L / 2 + 0.036], [R * 1.03, 0], [R, L / 2 - 0.036], [R * 0.8, L / 2 - 0.013], [R * 0.42, L / 2 - 0.003], [0, L / 2]], 30);
    body.rotateZ(Math.PI / 2);
    b.add(skin, body, 0, R * 1.02, 0);
    for (let i = -3; i <= 3; i++) b.add(cord, new THREE.TorusGeometry(R * (1.045 - Math.abs(i) * 0.012), 0.0013, 6, 32), i * 0.026, R * 1.02, 0, 0, Math.PI / 2, 0);
    for (const a of [0.8, 2.4, 4]) b.add(cord, rod(0.0012, L * 0.9, 6), 0, R * 1.02 + Math.cos(a) * R * 1.03, Math.sin(a) * R * 1.03, 0, 0, Math.PI / 2);
    // Fetta tagliata davanti e cartellino
    const cut = PBR.vinyl(hue, { rough: 0.5 }), slice = new THREE.CylinderGeometry(R * 0.95, R * 0.95, 0.005, 30);
    for (let i = 0; i < 3; i++) b.add(cut, slice.clone(), -0.055 + i * 0.03, 0.004 + i * 0.0045, 0.055, 0.12 * i, 0, 0.05);
    flatLabel(b, labelTex(id, name, city, 384, 256, tone), 0.07, 0.044, 0.02, R * 1.02, R * 1.06 + 0.002, 0);
  },
  wedge(b, id, name, city, tone) {
    // Spicchio di forma: la crosta con l'etichetta guarda avanti, la punta indietro
    const sh = new THREE.Shape(), R = 0.13, a = 0.52, zc = -0.085;
    sh.moveTo(0, 0); sh.lineTo(Math.cos(-a) * R, Math.sin(-a) * R); sh.absarc(0, 0, R, -a, a, false); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.07, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.0015, bevelSegments: 2, curveSegments: 18 });
    g.rotateX(-Math.PI / 2); g.rotateY(-Math.PI / 2);
    b.add(PBR.plastic(0xf0d48c, { rough: 0.5 }), g, 0, 0.002, zc);
    b.add(PBR.leather(0xb8863a, { rough: 0.7 }), new THREE.CylinderGeometry(R + 0.0027, R + 0.0027, 0.073, 22, 1, true, -a - 0.012, a * 2 + 0.024), 0, 0.0375, zc);
    b.add(PBR.paper(0xffffff, { map: labelTex(id, name, city, 384, 256, tone), rough: 0.55, bump: 0.05 }), new THREE.CylinderGeometry(R + 0.0034, R + 0.0034, 0.056, 14, 1, true, -0.32, 0.64), 0, 0.0375, zc, 0, 0, 0, { uv: 'keep' });
  },
  pasta(b, id, name, city, tone, hue) {
    const g = pillowGeometry(0.11, 0.055, 0.2, 0.012, 0.3, 4);
    g.rotateX(Math.PI / 2);
    b.add(PBR.plastic(0xe9c46a, { rough: 0.4 }), g, 0, 0.1, 0);
    b.add(PBR.clear(0xffffff, { opacity: 0.22, rough: 0.1 }), softBox(0.113, 0.2, 0.058, 0.014), 0, 0.1, 0);
    b.add(PBR.paper(hue, { rough: 0.5 }), softBox(0.114, 0.045, 0.045, 0.004), 0, 0.207, 0);
    flatLabel(b, labelTex(id, name, city, 384, 256, tone), 0.094, 0.066, 0, 0.1, 0.037);
  },
  coffee(b, id, name, city, tone, hue) {
    b.add(PBR.metal(hue, { rough: 0.36, rep: 10, bump: 0.6 }), softBox(0.092, 0.17, 0.062, 0.008), 0, 0.085, 0);
    b.add(PBR.metal(hue, { rough: 0.36, rep: 10, bump: 0.6 }), softBox(0.09, 0.018, 0.016, 0.004), 0, 0.177, 0);
    b.add(PBR.metal(0xd8b45a, { rough: 0.3 }), softBox(0.094, 0.004, 0.02, 0.001), 0, 0.186, 0);
    flatLabel(b, labelTex(id, name, city, 384, 256, tone), 0.082, 0.072, 0, 0.088, 0.0316);
  },
};
/** Colore della confezione o del contenuto secondo il tipo. */
const HUES = {
  snack: [0xc8482c, 0xe0a22a, 0x2f7a4a], biscotti: [0xb8902f, 0x7d1a26, 0x24506e], cioccolato: [0x4a2414, 0x2b1a12, 0x6b1f2a], torta: [0xf2e2c4, 0xdfe9ef, 0xf3d6da], caramelle: [0xc23a55, 0x2f7d8a, 0xe2a13a],
  frutta: [0x7a5a2a, 0x8a3a24, 0x5a6a2a], salume: [0xa83a34, 0x9a2f30, 0xb5503c], formaggio: [0xf0d48c], pesce: [0x9aa8b0], conserva: [0xa8281c, 0xd98a1c, 0x5f7a24, 0x7a2030], olio: [0x9a9a1c], te: [0x1f4a3a, 0x7d2a24, 0x1f3f63],
  caffe: [0x3a2016, 0x7a1a1a, 0x1c1c1e], pasta: [0x1f4f8a, 0x2f7a3a, 0xa8281c], spezie: [0xb5432a, 0xc98a1c, 0x7a3a5a], vino: [0x4a0a14], liquore: [0xd9a03a, 0xe9d24a, 0x8a3a14, 0xf2f2ee], birra: [0x4a220a], bibita: [0xd2622a, 0x2a7ab0, 0x3a8a4a],
};

/* ---------- Profumeria ---------- */
const PERFUME = {
  profumo_fiori(b) {
    b.add(glassOf(0xfbeaf0, 0.3), softBox(0.066, 0.078, 0.03, 0.008), 0, 0.039, 0);
    b.add(new THREE.MeshPhysicalMaterial({ color: 0xf0a8bc, roughness: 0.05, transparent: true, opacity: 0.75, clearcoat: 1 }), softBox(0.056, 0.058, 0.021, 0.005), 0, 0.034, 0);
    b.add(PBR.metal(0xe0b264, { rough: 0.2 }), lathe([[0, 0.076], [0.011, 0.076], [0.011, 0.086], [0, 0.086]], 26));
    b.add(PBR.plastic(0xf6d7e0, { rough: 0.15, clear: 1 }), new THREE.IcosahedronGeometry(0.019, 1), 0, 0.102, 0);
    tag(b, 'profumo_fiori', 'Fiori di Paradiso', 'Eau de Parfum', 0.05, 0.028, 0.035, 0.0155, ['#fff7f4', '#8c3a54', '#d9a45a']);
  },
  profumo_agrumi(b) {
    b.add(glassOf(0xf0fbf4, 0.28), lathe([[0, 0], [0.029, 0], [0.031, 0.003], [0.031, 0.092], [0.026, 0.099], [0, 0.099]], 44));
    b.add(new THREE.MeshPhysicalMaterial({ color: 0xc9df6a, roughness: 0.05, transparent: true, opacity: 0.7, clearcoat: 1 }), lathe([[0, 0.006], [0.0265, 0.006], [0.0275, 0.01], [0.0275, 0.078], [0, 0.078]], 40));
    b.add(PBR.metal(0xcfd5d8, { rough: 0.22 }), lathe([[0, 0.097], [0.0185, 0.097], [0.0185, 0.129], [0.017, 0.131], [0, 0.131]], 36));
    const map = labelTex('profumo_agrumi', 'Agrumi di Costa', 'Acqua di Colonia', 384, 256, ['#fbfbf2', '#2f5a34', '#d3a12a']);
    wrap(b, map, 0.0313, 0.042, 0.047, 2.4);
  },
  profumo_legni(b) {
    b.add(glassOf(0x2a1a10, 0.8), softBox(0.054, 0.09, 0.034, 0.004), 0, 0.045, 0);
    b.add(PBR.metal(0x1a1a1c, { rough: 0.25 }), softBox(0.03, 0.012, 0.024, 0.002), 0, 0.096, 0);
    b.add(PBR.wood(0x5a3a22), softBox(0.036, 0.032, 0.028, 0.003), 0, 0.118, 0);
    tag(b, 'profumo_legni', 'Legni d\'Oriente', 'Eau de Parfum', 0.044, 0.036, 0.045, 0.0175, ['#14110f', '#e2c07a', '#c9973f']);
  },
  crema_mani(b) {
    const g = new THREE.CylinderGeometry(0.021, 0.021, 0.09, 30, 12), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = Math.max(0, (p.getY(i) + 0.045) / 0.09); p.setZ(i, p.getZ(i) * (1 - 0.92 * k ** 1.6)); p.setX(i, p.getX(i) * (1 + 0.28 * k)); }
    g.computeVertexNormals();
    b.add(PBR.plastic(0xf5efe4, { rough: 0.32, clear: 0.5 }), g, 0, 0.072, 0);
    b.add(PBR.plastic(0x9cbf9a, { rough: 0.35 }), lathe([[0, 0], [0.0205, 0], [0.0215, 0.002], [0.0215, 0.028], [0, 0.028]], 34));
    tag(b, 'crema_mani', 'Crema mani', 'Karitè e mandorla', 0.034, 0.034, 0.066, 0.0195, ['#f7f3ea', '#4a6a48', '#9cbf9a'], -0.16);
  },
  rossetto(b) {
    const gold = PBR.metal(0xd9ab55, { rough: 0.18 });
    b.add(PBR.plastic(0x17171a, { rough: 0.2, clear: 1 }), lathe([[0, 0], [0.0098, 0], [0.0102, 0.001], [0.0102, 0.034], [0, 0.034]], 32));
    b.add(gold, lathe([[0.0088, 0.034], [0.0088, 0.048], [0.0072, 0.049], [0, 0.049]], 32));
    const g = new THREE.CylinderGeometry(0.0062, 0.0062, 0.018, 26, 4), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.008) p.setY(i, 0.009 - (p.getX(i) + 0.0062) * 0.62);
    g.computeVertexNormals();
    b.add(new THREE.MeshPhysicalMaterial({ color: 0xb01530, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.2 }), g, 0, 0.058, 0);
    // Cappuccio appoggiato accanto
    b.add(PBR.plastic(0x17171a, { rough: 0.2, clear: 1 }), lathe([[0, 0], [0.0104, 0], [0.0104, 0.038], [0.0096, 0.04], [0, 0.04]], 32), 0.026, 0, 0.004);
    b.add(gold, lathe([[0.0106, 0.002], [0.0106, 0.006]], 32), 0.026, 0, 0.004);
  },
};
function tag(b, id, name, sub, w, h, y, z, tone, rx = 0) {
  const map = canvasTexture(`good:${id}:${tr(sub)}`, 320, (g, W, H) => {
    g.fillStyle = tone[0]; g.fillRect(0, 0, W, H);
    g.strokeStyle = tone[2]; g.lineWidth = 5; g.strokeRect(9, 9, W - 18, H - 18);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = tone[1];
    const words = tr(name).split(' ');
    if (h / w > 0.7) { fit(g, words[0], W / 2, H * 0.3, W * 0.8, H * 0.2); fit(g, words.slice(1).join(' '), W / 2, H * 0.52, W * 0.8, H * 0.2); } else fit(g, tr(name), W / 2, H * 0.42, W * 0.84, H * 0.3);
    fit(g, tr(sub), W / 2, H * 0.78, W * 0.7, H * 0.12, 'Inter, sans-serif', 500);
  }, { srgb: true, w: 320, h: Math.round((320 * h) / w) });
  flatLabel(b, map, w, h, 0, y, z, rx);
}

/* ---------- Tabacchi ed edicola ---------- */
/** Altre copertine da esporre in edicola (solo sugli scaffali): titolo, sottotitolo, colori e disegno. */
const COVERS = {
  rivista_b: ['MOTORI', 'Le auto dell\'anno', ['#c9d3da', '#8fa1ad', '#2a3138'], (g, w, h) => {
    g.fillStyle = '#c1272d'; g.beginPath(); g.moveTo(w * 0.06, h * 0.68); g.bezierCurveTo(w * 0.1, h * 0.54, w * 0.3, h * 0.56, w * 0.4, h * 0.45); g.bezierCurveTo(w * 0.55, h * 0.38, w * 0.72, h * 0.42, w * 0.8, h * 0.54); g.bezierCurveTo(w * 0.95, h * 0.56, w * 0.96, h * 0.6, w * 0.95, h * 0.69); g.closePath(); g.fill();
    g.fillStyle = '#1b242c'; g.beginPath(); g.moveTo(w * 0.36, h * 0.54); g.lineTo(w * 0.45, h * 0.455); g.lineTo(w * 0.7, h * 0.455); g.lineTo(w * 0.77, h * 0.54); g.closePath(); g.fill();
    for (const x of [0.24, 0.78]) { g.fillStyle = '#15181c'; g.beginPath(); g.arc(w * x, h * 0.69, w * 0.095, 0, 7); g.fill(); g.fillStyle = '#aeb6bd'; g.beginPath(); g.arc(w * x, h * 0.69, w * 0.055, 0, 7); g.fill(); }
  }],
  rivista_c: ['LA CUCINA', 'Trenta ricette per tutti', ['#f8f1e2', '#f1dfbd', '#d9b27a'], (g, w, h) => {
    g.fillStyle = '#fff'; g.beginPath(); g.arc(w * 0.5, h * 0.52, w * 0.38, 0, 7); g.fill();
    g.fillStyle = '#e8b75a'; g.beginPath(); g.arc(w * 0.5, h * 0.52, w * 0.28, 0, 7); g.fill();
    g.strokeStyle = '#f7dc93'; g.lineWidth = w * 0.022; for (let i = 0; i < 15; i++) { g.beginPath(); g.arc(w * (0.5 + Math.cos(i * 2.4) * 0.1), h * 0.52 + Math.sin(i * 2.4) * w * 0.1, w * (0.06 + (i % 4) * 0.025), i, i + 3.6); g.stroke(); }
    for (let i = 0; i < 7; i++) { g.fillStyle = i % 2 ? '#c0392b' : '#3f8f3a'; g.beginPath(); g.arc(w * (0.5 + Math.cos(i * 1.9) * 0.17), h * 0.52 + Math.sin(i * 1.9) * w * 0.17, w * 0.036, 0, 7); g.fill(); }
  }],
  rivista_d: ['CAMPIONI', 'Il calcio che conta', ['#1f7a3d', '#166332', '#0d3f20'], (g, w, h) => {
    g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = w * 0.014; g.strokeRect(w * 0.1, h * 0.26, w * 0.8, h * 0.56); g.beginPath(); g.arc(w * 0.5, h * 0.54, w * 0.2, 0, 7); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(w * 0.5, h * 0.54, w * 0.17, 0, 7); g.fill();
    g.fillStyle = '#15181c'; for (let i = 0; i < 6; i++) { const a = i * 1.257, r = i ? w * 0.125 : 0; g.beginPath(); for (let k = 0; k < 5; k++) g.lineTo(w * 0.5 + Math.cos(a) * r + Math.cos(k * 1.257 + a) * w * 0.045, h * 0.54 + Math.sin(a) * r + Math.sin(k * 1.257 + a) * w * 0.045); g.closePath(); g.fill(); }
  }],
  rivista_e: ['ENIGMI', 'Parole crociate e rebus', ['#fdf6c9', '#f7e36b', '#efc62d'], (g, w, h) => {
    const n = 8, s = (w * 0.76) / n; let r = 5;
    for (let i = 0; i < n * n; i++) { r = (r * 73 + 41) % 251; g.fillStyle = r % 4 ? '#fff' : '#17181c'; g.fillRect(w * 0.12 + (i % n) * s, h * 0.27 + Math.floor(i / n) * s, s - 2, s - 2); }
  }],
};
const cover = (id) => (b) => {
  const [title, sub, tone, art] = COVERS[id];
  const map = canvasTexture(`good:${id}:${tr(sub)}`, 300, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    tone.forEach((c, i) => gr.addColorStop(i / 2, c));
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    art(g, w, h);
    g.fillStyle = '#c1272d'; g.fillRect(0, 0, w, h * 0.19);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; fit(g, tr(title), w / 2, h * 0.105, w * 0.9, h * 0.15, 'Oswald, sans-serif');
    g.fillStyle = 'rgba(14,16,22,0.82)'; g.fillRect(0, h * 0.87, w, h * 0.13);
    g.fillStyle = '#ffe2a8'; fit(g, tr(sub), w / 2, h * 0.937, w * 0.84, h * 0.055, 'Oswald, sans-serif', 500);
  }, { srgb: true, w: 300, h: 400 });
  b.add(PBR.paper(0xf2efe8, { rough: 0.6 }), softBox(0.21, 0.28, 0.006, 0.0008), 0, 0.14, 0);
  flatLabel(b, map, 0.21, 0.28, 0, 0.14, 0.0032);
};
/** Pacchetti di sigarette di fantasia sullo scaffale del tabaccaio, con l'avvertenza sulla salute. */
const PACKETS = { sig_a: ['#b3202a', '#f4efe6'], sig_b: ['#1f3f7a', '#e9edf5'], sig_c: ['#1d1f24', '#d9b25a'], sig_d: ['#e9e5da', '#2f6b4a'], sig_e: ['#c98a2b', '#3a1f12'] };
const packet = (id) => (b) => {
  const [bg, fg] = PACKETS[id];
  const map = canvasTexture(`good:${id}:${tr('Il fumo uccide')}`, 160, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = fg; g.beginPath(); g.moveTo(w * 0.5, h * 0.05); g.lineTo(w * 0.74, h * 0.2); g.lineTo(w * 0.5, h * 0.35); g.lineTo(w * 0.26, h * 0.2); g.closePath(); g.fill();
    g.textAlign = 'center'; g.textBaseline = 'middle'; fit(g, 'PARADISO', w / 2, h * 0.43, w * 0.84, h * 0.09, 'Oswald, sans-serif');
    g.fillStyle = '#f7f7f4'; g.fillRect(0, h * 0.52, w, h * 0.48);
    g.strokeStyle = '#111'; g.lineWidth = w * 0.05; g.strokeRect(w * 0.025, h * 0.535, w * 0.95, h * 0.45);
    g.fillStyle = '#111'; const t = tr('Il fumo uccide').split(' ');
    fit(g, t.slice(0, Math.ceil(t.length / 2)).join(' '), w / 2, h * 0.68, w * 0.8, h * 0.13); fit(g, t.slice(Math.ceil(t.length / 2)).join(' '), w / 2, h * 0.84, w * 0.8, h * 0.13);
  }, { srgb: true, w: 160, h: 256 });
  b.add(PBR.paper(new THREE.Color(bg).getHex(), { rough: 0.42 }), new THREE.BoxGeometry(0.055, 0.088, 0.022), 0, 0.044, 0);
  flatLabel(b, map, 0.055, 0.088, 0, 0.044, 0.0113);
};
const NEWSSTAND = {
  ...Object.fromEntries(Object.keys(PACKETS).map((id) => [id, packet(id)])),
  ...Object.fromEntries(Object.keys(COVERS).map((id) => [id, cover(id)])),
  rivista(b) {
    const map = canvasTexture(`good:rivista:${tr('Viaggi, motori e città')}`, 360, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#f39a4a'); gr.addColorStop(0.45, '#d9567a'); gr.addColorStop(1, '#3a2a63');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffe2a8'; g.beginPath(); g.arc(w * 0.66, h * 0.5, w * 0.17, 0, 7); g.fill();
      g.fillStyle = '#1c1638';
      for (let i = 0; i < 14; i++) { const x = (i / 14) * w, k = 0.12 + ((i * 37) % 11) / 38; g.fillRect(x, h * (0.86 - k), w / 14 - 3, h * k); }
      g.fillRect(0, h * 0.84, w, h * 0.16);
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; fit(g, 'PARADISE', w / 2, h * 0.12, w * 0.9, h * 0.17, 'Oswald, sans-serif');
      g.fillStyle = '#ffe2a8'; fit(g, tr('Viaggi, motori e città'), w / 2, h * 0.92, w * 0.84, h * 0.055, 'Oswald, sans-serif', 500);
    }, { srgb: true, w: 360, h: 480 });
    b.add(PBR.paper(0xf2efe8, { rough: 0.6 }), softBox(0.21, 0.28, 0.006, 0.0008), 0, 0.14, 0);
    flatLabel(b, map, 0.21, 0.28, 0, 0.14, 0.0032);
  },
  mentine(b) {
    b.add(PBR.metal(0x2f8f6a, { rough: 0.3, rep: 10 }), softBox(0.09, 0.056, 0.019, 0.006), 0, 0.028, 0);
    tag(b, 'mentine', 'Mentine', 'Menta forte', 0.074, 0.04, 0.028, 0.0098, ['#f4fbf7', '#14573d', '#2f8f6a']);
  },
};

/* ---------- Ricordi della città ---------- */
/** Vista stilizzata della città per calamita e cartolina: cielo al tramonto, sagoma dei palazzi, nome. */
function skyline(g, w, h, id, name, post) {
  const seed = hash(id), cols = [['#fbb35a', '#e2607a', '#4a3a78'], ['#8fd0ee', '#f7e3b8', '#e7a35c'], ['#7fb8e6', '#cfe9f4', '#f6e8c4'], ['#f6c56a', '#ef8a5a', '#8a3a5a']][seed % 4];
  const gr = g.createLinearGradient(0, 0, 0, h * 0.8);
  cols.forEach((c, i) => gr.addColorStop(i / 2, c));
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,246,214,0.95)'; g.beginPath(); g.arc(w * (0.25 + (seed % 5) * 0.12), h * 0.34, h * 0.1, 0, 7); g.fill();
  let s = seed;
  const r = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  for (const [c, lo, hi, base] of [['rgba(70,60,110,0.55)', 0.12, 0.34, 0.74], ['#241f3d', 0.06, 0.24, 0.8]]) {
    g.fillStyle = c;
    for (let x = 0; x < w;) { const bw = w * (0.035 + r() * 0.05), bh = h * (lo + r() * (hi - lo)); g.fillRect(x, h * base - bh, bw + 1, bh + h * 0.3); if (r() < 0.25) { g.beginPath(); g.moveTo(x, h * base - bh); g.lineTo(x + bw / 2, h * base - bh - bw * 0.8); g.lineTo(x + bw, h * base - bh); g.fill(); } x += bw; }
  }
  g.fillStyle = '#ffe08a';
  for (let i = 0; i < 90; i++) g.fillRect(r() * w, h * (0.66 + r() * 0.12), 2, 3);
  g.fillStyle = 'rgba(16,14,30,0.86)'; g.fillRect(0, h * 0.79, w, h * 0.21);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffffff';
  fit(g, post ? tr(`Saluti da ${name}`) : tr(name), w / 2, h * 0.9, w * 0.9, h * 0.15, post ? 'Georgia, serif' : 'Oswald, sans-serif', 700);
}
const SOUVENIR = {
  post(b, id, city) {
    const map = canvasTexture(`good:post:${city.id}:${tr(city.city)}`, 420, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.save(); g.translate(12, 12); skyline(g, w - 24, h - 24, city.id, city.city, true); g.restore(); }, { srgb: true, w: 420, h: 300 });
    b.add(PBR.paper(0xf6f4ee, { rough: 0.55 }), softBox(0.148, 0.105, 0.0012, 0.0004), 0, 0.0525, 0);
    flatLabel(b, map, 0.148, 0.105, 0, 0.0525, 0.0008);
  },
  mag(b, id, city) {
    const map = canvasTexture(`good:mag:${city.id}:${tr(city.city)}`, 320, (g, w, h) => skyline(g, w, h, city.id, city.city, false), { srgb: true, w: 320, h: 230 });
    b.add(PBR.plastic(0xfaf7ef, { rough: 0.3, clear: 0.8 }), softBox(0.076, 0.055, 0.007, 0.003), 0, 0.0275, 0);
    flatLabel(b, map, 0.07, 0.049, 0, 0.0275, 0.0037);
    b.add(PBR.rubber(0x1b1b1d), softBox(0.05, 0.03, 0.002, 0.0005), 0, 0.0275, -0.0045);
  },
};
const MINI = new Map();
/** Miniatura del monumento in metallo brunito su un piedistallo di legno, con la targhetta. */
function miniature(city) {
  if (!MINI.has(city.id)) {
    const src = buildMonumentModel(city.id, 0.105, 0.15), list = [], box = new THREE.Box3();
    src.updateMatrixWorld(true);
    src.traverse((o) => {
      if (!o.isMesh || !o.geometry.attributes.normal) return;
      const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      list.push([g, 0xffffff]);
    });
    let geo = mergeColored(list);
    if (!geo.index) { const n = geo.attributes.position.count, ix = new Uint32Array(n); for (let i = 0; i < n; i++) ix[i] = i; geo.setIndex(new THREE.BufferAttribute(ix, 1)); }
    if (geo.index.count > 24000) geo = coarseGeometry(geo, 0.0016);
    geo.deleteAttribute('color');
    geo.computeBoundingBox();
    box.copy(geo.boundingBox);
    geo.translate(-(box.min.x + box.max.x) / 2, 0.022 - box.min.y, -(box.min.z + box.max.z) / 2);
    geo.userData.shared = true;
    MINI.set(city.id, { geo, w: box.max.x - box.min.x, d: box.max.z - box.min.z });
    src.traverse((o) => { if (o.isMesh && !o.geometry.userData.shared) o.geometry.dispose(); });
  }
  const { geo, w, d } = MINI.get(city.id), b = new PbrBatch(), g = new THREE.Group();
  const W = Math.max(0.07, w + 0.018), D = Math.max(0.05, d + 0.018);
  b.add(PBR.wood(0x4a2c1a, { rough: 0.35 }), softBox(W, 0.02, D, 0.003), 0, 0.011, 0);
  const map = canvasTexture(`good:mini:${city.id}:${tr(city.city)}`, 256, (c, cw, ch) => {
    const gr = c.createLinearGradient(0, 0, cw, ch); gr.addColorStop(0, '#f0d58a'); gr.addColorStop(0.5, '#caa04a'); gr.addColorStop(1, '#ecd08a');
    c.fillStyle = gr; c.fillRect(0, 0, cw, ch); c.fillStyle = '#3a2410'; c.textAlign = 'center'; c.textBaseline = 'middle'; fit(c, tr(city.city).toUpperCase(), cw / 2, ch * 0.54, cw * 0.88, ch * 0.7);
  }, { srgb: true, w: 256, h: 56 });
  flatLabel(b, map, W * 0.6, 0.0125, 0, 0.011, D / 2 + 0.0006);
  b.build(g);
  const m = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ color: 0xb98a4a, metalness: 0.95, roughness: 0.36, clearcoat: 0.3, envMapIntensity: 1.1 }));
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  return g;
}

/** Oggetti con un modello in questo file. */
export const hasGoodModel = (id) => !!(PERFUME[id] || NEWSSTAND[id] || localGood(id));

/** Modello in piedi di un prodotto (base a y = 0, fronte verso +Z). */
export function goodModel(id) {
  const g = new THREE.Group(), b = new PbrBatch(), fn = PERFUME[id] || NEWSSTAND[id];
  if (fn) { fn(b); b.build(g); return g; }
  const L = localGood(id), city = getCity(L.city);
  if (L.sort === 'mini') return miniature(city);
  if (L.sort) { SOUVENIR[L.sort](b, id, city); b.build(g); return g; }
  const list = HUES[L.good.kind];
  PACKS[GOOD_KINDS[L.good.kind].pack](b, id, L.good.name, city.city, toneOf(id), list[hash(id) % list.length]);
  b.build(g);
  return g;
}
