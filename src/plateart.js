// Targhe dei veicoli: disegno (una texture per targa, in cache), portatarga nero avvitato alla carrozzeria, targa in
// lamiera montata sul mezzo, targa da tenere in mano o nel cruscotto e immagine per le finestre del gioco.
// Qui c'è solo la grafica: chi ha la targa e dove si trova lo decide plates.js (game.plates).
// Grafica di fantasia: fondo bianco, bande blu con una stella, caratteri a rilievo. Nessuna luce aggiunta: di sera la
// luce targa è un'emissione debole. Importato da vehicle.js e carbody.js: non importa il mondo né il gioco.
import * as THREE from 'three';
import { VEHICLE_MODELS } from './items.js';
import { requiredLicense, plateFor } from './licenses.js';
import { PBR, canvasTexture, pbrDetail } from './pbrtex.js';

/** Misure in metri e pixel per millimetro: auto (una riga), moto e quad (due righe), ciclomotori (due righe da tre). */
export const PLATES = {
  car: { w: 0.46, h: 0.1, r: 0.008, px: 1 },
  moto: { w: 0.165, h: 0.15, r: 0.01, px: 1.3 },
  moped: { w: 0.136, h: 0.116, r: 0.009, px: 1.4 },
};
const HOLDER = 0.008, SHEET = 0.0022; // spessore di portatarga e lamiera (m)
const WHITE = 0.72; // il bianco al sole resta sotto la soglia del bloom

/** Formato della targa di un modello (null: bici e monopattini non ne hanno). */
export function plateStyle(model) {
  const d = VEHICLE_MODELS[model];
  if (!d || d.kind === 'bike' || d.kind === 'kick') return null;
  if (requiredLicense(model) === 'AM') return 'moped';
  return d.kind === 'scooter' || d.kind === 'moto' || d.kind === 'quad' ? 'moto' : 'car';
}

/* ---------- Disegno ---------- */
function rounded(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Caratteri stampati a rilievo: bordo chiaro in alto, ombra in basso, inchiostro nero. (cx, cy) = centro, size = altezza. */
function stamped(g, text, cx, cy, size, max, p, gap = 0) {
  g.font = `500 ${size * p}px Oswald, "Arial Narrow", Impact, sans-serif`;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  const parts = [...text], wide = parts.map((c) => (c === ' ' ? size * p * 0.34 : g.measureText(c).width)), full = wide.reduce((a, b) => a + b, 0) + gap * p * (parts.length - 1);
  const k = Math.min(1, (max * p) / full), base = cy * p + size * p * 0.405;
  const pass = (dx, dy, color) => {
    g.fillStyle = color;
    let x = cx * p - (full * k) / 2;
    parts.forEach((c, i) => {
      g.save();
      g.translate(x + dx, base + dy);
      g.scale(k, 1);
      g.fillText(c, 0, 0);
      g.restore();
      x += (wide[i] + gap * p) * k;
    });
  };
  pass(-0.9 * p, -0.9 * p, 'rgba(255,255,255,0.95)');
  pass(0.9 * p, 1.1 * p, 'rgba(70,76,82,0.5)');
  pass(0, 0, '#14171b');
}

/** Banda blu con stella e lettera (o cerchio giallo con l'anno, a destra). */
function band(g, x, y, w, h, p, year) {
  const q = g.createLinearGradient(0, y * p, 0, (y + h) * p);
  q.addColorStop(0, '#2c5bb4'); q.addColorStop(1, '#1b428f');
  g.fillStyle = q;
  g.fillRect(x * p, y * p, w * p, h * p);
  const cx = (x + w / 2) * p, r = Math.min(w * 0.3, h * 0.2) * p;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (year) {
    g.strokeStyle = '#f2c531';
    g.lineWidth = 1.5 * p;
    g.beginPath(); g.arc(cx, (y + h * 0.36) * p, r, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#f2c531';
    g.font = `500 ${r * 1.15}px Oswald, "Arial Narrow", sans-serif`;
    g.fillText(year, cx, (y + h * 0.37) * p);
    return;
  }
  g.fillStyle = '#f2c531';
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, k = i % 2 ? 0.42 : 1;
    g.lineTo(cx + Math.cos(a) * r * k, (y + h * 0.33) * p + Math.sin(a) * r * k);
  }
  g.closePath();
  g.fill();
  g.fillStyle = '#ffffff';
  g.font = `500 ${h * 0.3 * p}px Oswald, "Arial Narrow", sans-serif`;
  g.fillText('I', cx, (y + h * 0.74) * p);
}

function drawPlate(g, w, h, rnd, text, style) {
  const S = PLATES[style], p = S.px, W = S.w * 1000, H = S.h * 1000;
  const base = g.createLinearGradient(0, 0, w * 0.2, h);
  base.addColorStop(0, '#f6f7f6'); base.addColorStop(0.6, '#eceeec'); base.addColorStop(1, '#dfe2df');
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  const year = String(22 + (text.charCodeAt(0) + text.charCodeAt(text.length - 1)) % 5);
  if (style === 'car') {
    band(g, 0, 0, 40, H, p);
    band(g, W - 40, 0, 40, H, p, year);
    stamped(g, text, W / 2, H / 2, 76, W - 104, p, 5);
  } else if (style === 'moto') {
    // «AB 12345»: lettere sopra tra le due bande, cifre sotto a tutta larghezza
    const [a, b] = text.split(' ');
    band(g, 0, 0, 25, H * 0.5, p);
    band(g, W - 25, 0, 25, H * 0.5, p, year);
    stamped(g, a, W / 2, H * 0.28, 62, W - 62, p, 6);
    stamped(g, b || '', W / 2, H * 0.735, 62, W - 18, p, 3);
  } else {
    stamped(g, text.slice(0, 3), W / 2, H * 0.29, 49, W - 26, p, 7);
    stamped(g, text.slice(3), W / 2, H * 0.73, 49, W - 26, p, 7);
  }
  // Bordo rialzato della lamiera, viti e un velo di polvere in basso
  rounded(g, 2.2 * p, 2.2 * p, w - 4.4 * p, h - 4.4 * p, (S.r * 1000 - 2) * p);
  g.lineWidth = 1.6 * p; g.strokeStyle = 'rgba(255,255,255,0.85)'; g.stroke();
  rounded(g, 3.4 * p, 3.6 * p, w - 6.8 * p, h - 7 * p, (S.r * 1000 - 3) * p);
  g.lineWidth = 0.9 * p; g.strokeStyle = 'rgba(70,76,82,0.4)'; g.stroke();
  for (const x of style === 'car' ? [W * 0.16, W * 0.84] : [W * 0.5]) {
    const y = style === 'car' ? 9 : 6.5;
    g.beginPath(); g.arc(x * p, y * p, 3.2 * p, 0, Math.PI * 2); g.fillStyle = '#8d9398'; g.fill();
    g.beginPath(); g.arc((x - 0.6) * p, (y - 0.7) * p, 1.7 * p, 0, Math.PI * 2); g.fillStyle = '#c9ced2'; g.fill();
  }
  const dust = g.createLinearGradient(0, h * 0.45, 0, h);
  dust.addColorStop(0, 'rgba(96,84,66,0)'); dust.addColorStop(1, 'rgba(96,84,66,0.14)');
  g.fillStyle = dust;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 46; i++) {
    g.fillStyle = `rgba(80,72,60,${0.05 + rnd() * 0.12})`;
    g.fillRect(rnd() * w, h * (0.35 + 0.65 * Math.sqrt(rnd())), 1 + rnd() * 1.4, 1);
  }
}

/** Texture della targa: la stessa per la targa montata, in mano e nel cruscotto. */
export function plateTexture(text, style) {
  const S = PLATES[style], w = Math.round(S.w * 1000 * S.px), h = Math.round(S.h * 1000 * S.px);
  const t = canvasTexture(`targa|${style}|${text}`, w, (g, W, H, rnd) => drawPlate(g, W, H, rnd, text, style), { srgb: true, w, h });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = pbrDetail().aniso;
  return t;
}

/** La targa come immagine, per le finestre (agenzia, officina, verbali): '' se il mezzo non ne ha. */
const SHOTS = new Map();
export function plateImage(model, uid) {
  const style = plateStyle(model), text = style ? plateFor(model, uid) : '';
  if (!text) return '';
  const key = `${style}|${text}`;
  if (!SHOTS.has(key)) {
    if (SHOTS.size > 40) SHOTS.clear();
    SHOTS.set(key, plateTexture(text, style).image.toDataURL('image/png'));
  }
  return `<img class="plate-shot ${style}" src="${SHOTS.get(key)}" alt="${text}" data-notr>`;
}

/* ---------- Modelli ---------- */
const SHEETS = new Map();
/** Lamiera con gli angoli tondi, fronte +Z: il disegno sta sul fronte, bordo e retro prendono il bianco del margine. */
function sheet(style) {
  let g = SHEETS.get(style);
  if (g) return g;
  const { w, h, r } = PLATES[style], x = w / 2, y = h / 2, s = new THREE.Shape();
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2, false);
  s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
  g = new THREE.ExtrudeGeometry(s, { depth: SHEET, bevelEnabled: false, curveSegments: 4 });
  g.translate(0, 0, -SHEET / 2);
  const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
  for (let i = 0; i < P.count; i++) {
    if (N.getZ(i) > 0.5) U.setXY(i, P.getX(i) / w + 0.5, P.getY(i) / h + 0.5); else U.setXY(i, 0.5, 0.03);
  }
  SHEETS.set(style, g);
  return g;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
const matrixOf = (at, out) => _m.compose(_p.set(at.x, at.y, at.z).addScaledVector(_n.set(0, 0, 1).applyQuaternion(_q.setFromEuler(_e.set(at.rx || 0, at.ry || 0, 0))), out), _q, _s);
const _n = new THREE.Vector3();

/**
 * Portatarga nella carrozzeria: D = DetailBatch, mat = plastica nera, at = { x, y, z, rx, ry } del centro (ry = π per il
 * retro, rx > 0 = inclinata verso l'alto), arm = [x, y, z] da cui parte la staffa di sostegno. Ritorna at con lo stile:
 * va in userData.plateMounts della mesh del portatarga (plateMesh la segue anche quando la carrozzeria si ammacca).
 */
export function plateMount(D, mat, style, at, arm = null) {
  const { w, h } = PLATES[style];
  D.add(mat, new THREE.BoxGeometry(w + 0.014, h + 0.014, HOLDER), at.x, at.y, at.z, at.rx || 0, at.ry || 0, 0);
  if (arm) {
    // Staffa dal codone (o dal parafango) alla metà alta del portatarga
    const top = new THREE.Vector3(0, h * 0.28, -HOLDER).applyEuler(_e.set(at.rx || 0, at.ry || 0, 0)).add(_p.set(at.x, at.y, at.z)), from = new THREE.Vector3(...arm);
    const len = Math.hypot(top.y - from.y, top.z - from.z), mid = top.clone().add(from).multiplyScalar(0.5);
    D.add(mat, new THREE.BoxGeometry(0.05, 0.014, len + 0.02), mid.x, mid.y, mid.z, Math.atan2(-(from.y - top.y), from.z - top.z), 0, 0);
  }
  return { style, ...at };
}

/** Portatarga di un modello costruito: [{ holder (mesh a cui agganciare la targa), at }]. */
function mountsOf(root) {
  const out = [];
  root.traverse((o) => { if (o.userData.plateMounts) for (const at of o.userData.plateMounts) out.push({ holder: o, at }); });
  return out;
}

/** Targhe lisce, senza testo: mezzi istanziati visti da lontano (fleet.js, streetkit.js). */
export function plainPlates(root) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.6 });
  for (const { holder, at } of mountsOf(root)) {
    const { w, h } = PLATES[at.style], g = new THREE.BoxGeometry(w, h, SHEET);
    g.applyMatrix4(matrixOf(at, HOLDER / 2 + SHEET / 2));
    holder.add(new THREE.Mesh(g, mat));
  }
}

/**
 * Targa vera di un veicolo: una mesh sola per davanti e dietro, agganciata al portatarga. null se il modello non ha un
 * portatarga (bici, mezzi da gara, carrozzerie da file). Il materiale è del veicolo, la texture è condivisa.
 */
export class PlateMesh {
  static of(root) {
    const list = mountsOf(root);
    return list.length ? new PlateMesh(list) : null;
  }

  constructor(list) {
    const style = list[0].at.style, src = sheet(style), n = src.attributes.position.count, k = list.length;
    this.style = style;
    const pos = new Float32Array(n * k * 3), nor = new Float32Array(n * k * 3), uv = new Float32Array(n * k * 2), v = new THREE.Vector3(), rot = new THREE.Matrix3();
    list.forEach(({ at }, j) => {
      const m = matrixOf(at, HOLDER / 2 + SHEET / 2 + 0.0002);
      rot.getNormalMatrix(m);
      for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(src.attributes.position, i).applyMatrix4(m).toArray(pos, (j * n + i) * 3);
        v.fromBufferAttribute(src.attributes.normal, i).applyMatrix3(rot).normalize().toArray(nor, (j * n + i) * 3);
        uv[(j * n + i) * 2] = src.attributes.uv.getX(i);
        uv[(j * n + i) * 2 + 1] = src.attributes.uv.getY(i);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.mat = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.05, emissive: 0xffffff, emissiveIntensity: 0 });
    this.mat.color.setScalar(WHITE);
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.receiveShadow = true;
    this.mesh.userData.noDeform = true;
    this.text = '';
    list[0].holder.add(this.mesh);
  }

  /** Testo della targa ('' = portatarga vuoto). */
  set(text) {
    this.mesh.visible = !!text;
    if (!text || text === this.text) return;
    const fresh = !this.mat.map;
    this.text = text;
    this.mat.map = this.mat.emissiveMap = plateTexture(text, this.style);
    if (fresh) this.mat.needsUpdate = true;
  }

  /** Luce targa: accesa con i fari (0 spenta). */
  light(on) { this.mat.emissiveIntensity = on ? 0.16 : 0; }
}

/** Targa sciolta in lamiera (fronte +Z, centro nell'origine): in mano, nel cruscotto, sul banco. */
export function looseplate(text, style) {
  const g = new THREE.Group(), front = new THREE.MeshStandardMaterial({ map: plateTexture(text, style), roughness: 0.38, metalness: 0.05 });
  front.color.setScalar(WHITE + 0.1);
  const face = new THREE.Mesh(sheet(style), front), back = new THREE.Mesh(sheet(style), PBR.metal(0xb4babf, { rough: 0.42 }));
  face.userData.sharedAsset = back.userData.sharedAsset = true; // la geometria è di tutte le targhe
  back.position.z = -SHEET;
  back.scale.z = 0.6;
  face.castShadow = back.castShadow = face.receiveShadow = back.receiveShadow = true;
  g.add(face, back);
  return g;
}

/* Targa del giocatore da mostrare in mano: { text, style } scritto da plates.js */
let own = null;
export const setOwnPlate = (p) => { own = p; };
/** Targa in mano (walletart.js la mette tra pollice e dita): mine = quella del giocatore. */
export const heldPlate = (mine) => looseplate(mine && own ? own.text : 'SP 246 AR', mine && own ? own.style : 'car');
export const heldPlateSize = (mine) => PLATES[mine && own ? own.style : 'car'];
