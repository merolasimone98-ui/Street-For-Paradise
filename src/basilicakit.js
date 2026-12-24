// Materiali e arredi delle basiliche: marmi intarsiati, altari laterali con la pala, altare maggiore con baldacchino, ciborio
// o polittico dorato, cori di legno, confessionali, pulpiti, lampadari a corona, candelabri votivi, banchi, iconostasi,
// mihrab e minbar. Ogni pezzo riceve un kit di classic.js già spostato e girato: il muro è a z = 0 e la sala dal lato −Z.
// Pitture, icone e vetrate stanno in tre atlanti (una texture e una draw call per tipo): cell() sceglie il riquadro.
import * as THREE from 'three';
import { PBR, softBox, rod, pillowGeometry } from './pbrtex.js';
import { BM } from './bigmat.js';
import { opening } from './classic.js';
import { artTexture, stainedWindow, clearWindow, roseWindow, painting, PAINTINGS, icon, iznik, statue, STATUE_SET } from './sacredart.js';

const TAU = Math.PI * 2;
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });

/* =====================================================================
   Pavimenti intarsiati
   ===================================================================== */
/** Disegni di marmo a intarsio: 'duomo' (stelle e tondi neri, rossi e bianchi), 'rota' (dischi di porfido), 'lastre'. */
function inlay(kind, a, b, c) {
  const S = kind === 'lastre' ? 4 : 6;
  const map = artTexture(`floor:${kind}:${a}${b}${c}`, 1024, 1024, (g, w, h, rnd) => {
    const u = w / 12, vein = (n, col) => { g.strokeStyle = col; g.lineWidth = 1.2; for (let i = 0; i < n; i++) { let x = rnd() * w, y = rnd() * h, t = rnd() * TAU; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 14; k++) { t += (rnd() - 0.5) * 0.9; x += Math.cos(t) * 16; y += Math.sin(t) * 16; g.lineTo(x, y); } g.stroke(); } };
    g.fillStyle = a; g.fillRect(0, 0, w, h);
    const disc = (x, y, r, col) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
    const star = (x, y, r, n, col, k = 0.45, rot = 0) => { g.fillStyle = col; g.beginPath(); for (let i = 0; i < n * 2; i++) { const q = (i / (n * 2)) * TAU + rot, d = i % 2 ? r * k : r; g.lineTo(x + Math.cos(q) * d, y + Math.sin(q) * d); } g.fill(); };
    if (kind === 'duomo') {
      for (const [ox, oy] of [[0, 0], [12, 0], [0, 12], [12, 12], [6, 6]]) {
        const x = ox * u, y = oy * u;
        disc(x, y, u * 4.1, b); disc(x, y, u * 3.75, a); star(x, y, u * 3.6, 8, c, 0.52); star(x, y, u * 2.5, 8, b, 0.5, TAU / 16); disc(x, y, u * 1.05, a); star(x, y, u * 0.95, 8, c, 0.4);
        for (let i = 0; i < 16; i++) { const q = (i / 16) * TAU; disc(x + Math.cos(q) * u * 3.92, y + Math.sin(q) * u * 3.92, u * 0.12, a); }
      }
      for (const [ox, oy] of [[6, 0], [0, 6], [12, 6], [6, 12]]) { const x = ox * u, y = oy * u; star(x, y, u * 1.75, 4, b, 0.42, Math.PI / 4); disc(x, y, u * 0.62, c); disc(x, y, u * 0.34, a); }
    } else if (kind === 'rota') {
      g.fillStyle = c; g.fillRect(0, 0, w, u * 0.9); g.fillRect(0, 0, u * 0.9, h);
      g.fillStyle = b; g.fillRect(0, u * 0.28, w, u * 0.34); g.fillRect(u * 0.28, 0, u * 0.34, h);
      const x = u * 6.45, y = u * 6.45; disc(x, y, u * 4.6, c); disc(x, y, u * 4.2, a); disc(x, y, u * 3.2, b); disc(x, y, u * 2.8, a); disc(x, y, u * 2.1, c);
      for (const [p, q] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { disc(x + p * u * 4.3, y + q * u * 4.3, u * 0.9, b); disc(x + p * u * 4.3, y + q * u * 4.3, u * 0.55, a); }
      disc(u * 0.45, u * 0.45, u * 0.7, a); disc(u * 0.45, u * 0.45, u * 0.4, c);
    } else {
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { g.fillStyle = [a, a, b, a, c][Math.floor(rnd() * 5)]; g.globalAlpha = 0.55; g.fillRect(i * u * 3, j * u * 3, u * 3, u * 3); g.globalAlpha = 1; }
    }
    vein(60, 'rgba(120,112,104,0.25)'); vein(30, 'rgba(255,255,255,0.22)');
    g.strokeStyle = 'rgba(60,52,46,0.45)'; g.lineWidth = 2; const m = kind === 'lastre' ? 4 : 6; for (let i = 0; i <= m; i++) { g.beginPath(); g.moveTo((i * w) / m, 0); g.lineTo((i * w) / m, h); g.moveTo(0, (i * h) / m); g.lineTo(w, (i * h) / m); g.stroke(); }
  }, { repeat: true });
  map.repeat.set(1 / S, 1 / S);
  return new THREE.MeshPhysicalMaterial({ map, roughness: 0.24, clearcoat: 0.55, clearcoatRoughness: 0.08 });
}

/** Tappeto di preghiera della moschea: file di nicchie su fondo rosso. */
function prayerCarpet() {
  const map = artTexture('floor:tappeto', 512, 768, (g, w, h, rnd) => {
    g.fillStyle = '#7c1a22'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#c9a24a'; g.fillRect(0, 0, w, 12); g.fillRect(0, h - 40, w, 8); g.fillRect(0, h - 14, w, 5);
    for (let i = 0; i < 2; i++) { const x = (i + 0.5) * (w / 2), q = w * 0.2; g.strokeStyle = '#d6b45c'; g.lineWidth = 7; g.beginPath(); g.moveTo(x - q, h - 70); g.lineTo(x - q, h * 0.38); g.quadraticCurveTo(x - q, h * 0.2, x, h * 0.08); g.quadraticCurveTo(x + q, h * 0.2, x + q, h * 0.38); g.lineTo(x + q, h - 70); g.closePath(); g.stroke(); g.fillStyle = '#5d1219'; g.fill(); g.fillStyle = '#d6b45c'; g.beginPath(); g.moveTo(x, h * 0.2); g.quadraticCurveTo(x + 30, h * 0.27, x, h * 0.36); g.quadraticCurveTo(x - 30, h * 0.27, x, h * 0.2); g.fill(); for (let k = 0; k < 12; k++) { g.fillStyle = k % 2 ? '#2d5a86' : '#c9a24a'; g.beginPath(); g.arc(x + (k % 4 - 1.5) * 26, h * (0.5 + Math.floor(k / 4) * 0.12), 6, 0, TAU); g.fill(); } }
    for (let i = 0; i < 9000; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.1)' : 'rgba(255,220,180,0.07)'; g.fillRect(rnd() * w, rnd() * h, 2, 3); }
  }, { repeat: true });
  map.repeat.set(1 / 1.5, 1 / 1.35);
  return new THREE.MeshStandardMaterial({ map, roughness: 0.96 });
}

/* =====================================================================
   Materiali
   ===================================================================== */
/** Materiali della chiesa. L = stile (LOOKS di basilica.js); half = texture a metà risoluzione (smartphone e preset Basso). */
export function churchMats(L, half) {
  const k = half ? 0.5 : 1, M = {};
  M.wall = L.wallKind === 'plaster' ? BM.plaster(L.wall, { rough: 0.9, key: 'chw' }) : BM.ashlar(L.wall, { size: 3.2, nx: 2, ny: 5, key: 'chw', rough: 0.84 });
  M.stone = L.stoneKind === 'marble' ? BM.marble(L.stone, 0x9a8f84, { size: 3, n: 2, key: 'chs', rough: 0.34, strength: 0.7 }) : L.stoneKind === 'plaster' ? BM.plaster(L.stone, { rough: 0.7, key: 'chs' }) : BM.ashlar(L.stone, { size: 2.6, nx: 2, ny: 5, key: 'chs', rough: 0.72 });
  M.rib = BM.plaster(L.rib || L.stone, { rough: 0.8, key: 'chr' });
  M.vault = BM.plaster(L.vault, { rough: 0.93, key: 'chv' });
  M.floor = L.floor === 'tappeto' ? prayerCarpet() : L.floor === 'legno' ? BM.panelWood(0x8a6a48, { size: 2.4, nx: 6, ny: 1, key: 'chf', rough: 0.4 }) : inlay(...L.floor);
  M.white = BM.marble(0xefeae0, 0xa8a097, { size: 2.4, n: 1, key: 'chm', rough: 0.2 });
  M.red = BM.marble(0x8c3a33, 0xe0c0ae, { size: 1.8, n: 1, key: 'chmr', rough: 0.16 });
  M.green = BM.marble(0x2e4d40, 0xbfd2c4, { size: 1.8, n: 1, key: 'chmg', rough: 0.16 });
  M.dark = BM.marble(0x2a282b, 0xb0a698, { size: 1.8, n: 1, key: 'chmd', rough: 0.16 });
  M.yellow = BM.marble(0xc99f56, 0x7a4a24, { size: 1.8, n: 1, key: 'chmy', rough: 0.18 });
  M.gold = PBR.brass(0xe2b24c, { rough: 0.26 });
  M.bronze = PBR.metal(0x6a4726, { rough: 0.4, rep: 2 });
  M.silver = PBR.metal(0xd2d6da, { rough: 0.2, rep: 3 });
  M.iron = PBR.metal(0x2c2d30, { rough: 0.55 });
  M.wood = BM.panelWood(L.wood || 0x5c3a22, { size: 1.6, nx: 1, ny: 1, key: 'chwood', rough: 0.46, coat: 0.3 });
  M.woodDark = BM.panelWood(0x3c2616, { size: 1.6, nx: 1, ny: 1, key: 'chwoodd', rough: 0.5, coat: 0.25 });
  M.velvet = PBR.fabric(0x7d1622, { sheen: 1, rep: 8 });
  M.cloth = PBR.fabric(0xf6f2e8, { rep: 14 });
  M.wax = std(0xf6efdc, { roughness: 0.45 });
  M.black = std(0x100d0b, { roughness: 0.9 });
  M.flame = new THREE.MeshStandardMaterial({ color: 0x2a1404, emissive: 0xffa03c, emissiveIntensity: 3.2 });
  M.bulb = new THREE.MeshStandardMaterial({ color: 0x33291a, emissive: 0xffd49a, emissiveIntensity: 1.9 });
  M.statue = BM.marble(0xe9e3d7, 0xb6aca0, { size: 2, n: 1, key: 'chst', rough: 0.42, joint: 0, strength: 0.5 });
  M.leaf = std(0x3f6a34, { roughness: 0.8 });
  M.flower = std(0xf4f0e6, { roughness: 0.8 });
  // Pale d'altare (4 × 2 riquadri)
  const pw = 440 * k, ph = 640 * k;
  const pale = artTexture(`pale${k}`, pw * 4, ph * 2, (g, w, h, rnd) => { for (let i = 0; i < 8; i++) { g.save(); g.beginPath(); g.rect((i % 4) * pw, Math.floor(i / 4) * ph, pw, ph); g.clip(); g.translate((i % 4) * pw, Math.floor(i / 4) * ph); painting(g, pw, ph, rnd, i < 7 ? PAINTINGS[i] : 'santo', i); g.restore(); } });
  M.paint = new THREE.MeshPhysicalMaterial({ map: pale, roughness: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.3, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: pale, emissiveIntensity: 0.1 });
  M.paint.userData.cells = [4, 2];
  if (L.icons) {
    const iw = 300 * k, ih = 420 * k, tex = artTexture(`icone${k}`, iw * 4, ih * 3, (g, w, h, rnd) => { for (let i = 0; i < 12; i++) { g.save(); g.beginPath(); g.rect((i % 4) * iw, Math.floor(i / 4) * ih, iw, ih); g.clip(); g.translate((i % 4) * iw, Math.floor(i / 4) * ih); icon(g, iw, ih, rnd, i); g.restore(); } });
    M.icon = new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.42, metalness: 0.25, clearcoat: 0.5, clearcoatRoughness: 0.2, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.12 });
    M.icon.userData.cells = [4, 3];
  }
  if (L.tiles) { const t = artTexture('iznik', 512 * k, 512 * k, iznik, { repeat: true }); t.repeat.set(1 / 0.9, 1 / 0.9); M.tiles = new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.2, clearcoat: 0.8, clearcoatRoughness: 0.06 }); }
  // Vetrate: quattro finestroni istoriati in fila, oppure vetro chiaro legato a piombo
  const st = L.glass === 'istoriate', gw = (st ? 440 : 300) * k, gh = (st ? 1320 : 600) * k, gn = st ? 4 : 1;
  M.glassTex = artTexture(`vetri:${L.glass}:${L.tone || ''}:${L.lights || 3}${k}`, gw * gn, gh, (g, w, h, rnd) => { for (let i = 0; i < gn; i++) { g.save(); g.beginPath(); g.rect(i * gw, 0, gw, gh); g.clip(); g.translate(i * gw, 0); if (st) stainedWindow(g, gw, gh, rnd, { lights: L.lights || 3, k: i }); else clearWindow(g, gw, gh, rnd, { tone: L.tone, nx: 6 }); g.restore(); } });
  M.glass = new THREE.MeshStandardMaterial({ color: 0x050505, emissive: 0xffffff, emissiveMap: M.glassTex, emissiveIntensity: 1.2, roughness: 0.35, side: THREE.DoubleSide });
  M.glass.userData.cells = [gn, 1];
  if (L.rose) {
    M.roseTex = artTexture(`rosone${k}`, 1024 * k, 1024 * k, roseWindow);
    M.rose = new THREE.MeshStandardMaterial({ color: 0x050505, emissive: 0xffffff, emissiveMap: M.roseTex, emissiveIntensity: 1.2, roughness: 0.35, side: THREE.DoubleSide });
  }
  return M;
}

/* =====================================================================
   Pannelli con immagine: pale, icone, vetri
   ===================================================================== */
/** UV di una sagoma (coordinate locali x, y) nel riquadro i dell'atlante del materiale, vista dal lato −Z. */
export function cell(geo, mat, i, x0, x1, y0, y1) {
  const [nx, ny] = mat.userData.cells || [1, 1], p = geo.attributes.position, uv = new Float32Array(p.count * 2), cx = i % nx, cy = Math.floor(i / nx) % ny;
  for (let q = 0; q < p.count; q++) { uv[q * 2] = (cx + 0.002 + 0.996 * (1 - (p.getX(q) - x0) / (x1 - x0))) / nx; uv[q * 2 + 1] = 1 - (cy + 0.998 - 0.996 * ((p.getY(q) - y0) / (y1 - y0))) / ny; }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}
/** Immagine a filo di z in un'apertura (cx, y, w, h, kind). */
export function picture(K, mat, i, cx, y, w, h, kind, z) {
  const g = new THREE.ShapeGeometry(opening(cx, y, w, h, kind, THREE.Shape), 16);
  K.P(mat, cell(g, mat, i, cx - w / 2, cx + w / 2, y, y + h), 0, 0, z, 0, 0, 0, { uv: 'keep' });
}

/** Colonnine e trafori di pietra davanti alla vetrata istoriata (stesse posizioni del disegno). */
export function tracery(K, mat, cx, y, w, h, z, lights = 3) {
  const m = w * 0.034, lw = (w - m * (lights + 1)) / lights, yL = Math.min(h * 0.36, w * 0.84), t = Math.max(0.05, w * 0.03);
  for (let i = 1; i < lights; i++) { const x = cx - w / 2 + m / 2 + i * (lw + m), top = y + h - yL * 0.98; K.box(mat, x - t / 2, x + t / 2, y, top, z - t * 1.3, z + t * 0.6); }
  const ring = (x, yy, r) => K.P(mat, new THREE.TorusGeometry(r, t * 0.55, 6, 22), x, yy, z - t * 0.3);
  ring(cx, y + h - yL * 0.42, w * 0.215);
  for (const e of [-1, 1]) ring(cx + e * w * 0.235, y + h - yL * 0.79, w * 0.118);
  for (let i = 1; i < 4; i++) { const yy = y + ((h - yL) * i) / 4; K.box(mat, cx - w / 2, cx + w / 2, yy - 0.018, yy + 0.018, z - 0.02, z + 0.02); }
}

/** Statua alta h con lo zoccolo in y; i = figura di STATUE_SET; ry = direzione dello sguardo (0 = verso −Z della sala). */
export function putStatue(K, mat, i, x, y, z, h, ry = 0, lite = false) {
  const g = statue(i, { ...STATUE_SET[i % STATUE_SET.length], ...(lite ? { lite: true } : {}) });
  g.scale(h, h, h);
  K.P(mat, g, x, y + h * 0.035, z, 0, Math.PI + ry, 0);
}

/* =====================================================================
   Altari
   ===================================================================== */
export function candlestick(K, M, x, y, z, h = 0.6, lit = true) {
  const p = [[0.09, 0], [0.095, 0.02], [0.05, 0.05], [0.022, 0.1], [0.034, 0.3], [0.016, 0.42], [0.028, 0.72], [0.018, 0.86], [0.05, 0.94], [0.052, 0.97], [0, 0.975]].map(([a, b]) => new THREE.Vector2(a * (h / 0.6), b * h));
  K.P(M.gold, new THREE.LatheGeometry(p, 12), x, y, z);
  K.P(M.wax, new THREE.CylinderGeometry(0.018, 0.02, 0.24, 8), x, y + h + 0.1, z);
  if (lit) K.P(M.flame, new THREE.SphereGeometry(0.016, 6, 6), x, y + h + 0.25, z, 0, 0, 0, { sy: 2.2 });
}

const TWIST = (r, h, turns, seg = 14, rows = 46) => {
  const g = new THREE.CylinderGeometry(r, r, h, seg, rows, true), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const t = p.getY(i) / h + 0.5, a = t * turns * TAU, k = 0.92 - 0.12 * t; p.setX(i, p.getX(i) * k + Math.cos(a) * r * 0.34); p.setZ(i, p.getZ(i) * k + Math.sin(a) * r * 0.34); }
  g.computeVertexNormals();
  return g;
};

/** Mensa di marmo con paliotto intarsiato, tovaglia e candelieri; fronte verso −Z. */
export function mensa(K, M, w = 3, y = 0, { d = 0.95, front = null } = {}) {
  K.box(M.white, -w / 2 + 0.1, w / 2 - 0.1, y, y + 0.1, -d / 2 + 0.05, d / 2 - 0.05);
  K.P(M.white, softBox(w - 0.3, 0.82, d - 0.22, 0.02), 0, y + 0.51, 0);
  K.box(front || M.red, -w / 2 + 0.42, w / 2 - 0.42, y + 0.2, y + 0.82, -d / 2 + 0.085, -d / 2 + 0.13);
  K.P(M.gold, new THREE.TorusGeometry(0.21, 0.016, 8, 26), 0, y + 0.51, -d / 2 + 0.08);
  K.box(M.gold, -0.016, 0.016, y + 0.36, y + 0.66, -d / 2 + 0.066, -d / 2 + 0.09); K.box(M.gold, -0.1, 0.1, y + 0.53, y + 0.56, -d / 2 + 0.066, -d / 2 + 0.09);
  K.P(M.white, softBox(w, 0.1, d, 0.02), 0, y + 0.96, 0);
  K.P(M.cloth, softBox(w + 0.03, 0.02, d + 0.03, 0.008), 0, y + 1.018, 0);
  for (const e of [-1, 1]) K.box(M.cloth, e * (w / 2 + 0.008) - 0.008, e * (w / 2 + 0.008) + 0.008, y + 0.55, y + 1.02, -d / 2 + 0.12, d / 2 - 0.12);
}

/** Altare laterale contro il muro: gradino, mensa, due colonne corinzie, trabeazione, timpano e pala (o statua in nicchia). */
export function sideAltar(K, M, { w = 3, h = 6, art = 0, stat = -1, col = null, twist = false, round = false, plain = false } = {}) {
  const cx = w / 2 - 0.3, y0 = 1.42, ch = h * 0.58, top = y0 + ch, pw = w * 0.5, py = 1.5, ph = top - py - 0.18, marble = col || M.red;
  K.box(M.dark, -w / 2 - 0.3, w / 2 + 0.3, 0, 0.15, -1.75, 0);
  K.box(M.white, -w / 2 - 0.08, w / 2 + 0.08, 0.15, 0.28, -0.72, 0);
  mensa(K.at(0, 0.15, -0.62), M, w * 0.72, 0, { d: 0.78, front: marble });
  for (const e of [-1, 1]) {
    K.box(M.white, e * cx - 0.29, e * cx + 0.29, 0.28, y0 - 0.1, -0.62, 0); K.box(marble, e * cx - 0.18, e * cx + 0.18, 0.5, y0 - 0.26, -0.635, -0.6); K.box(M.white, e * cx - 0.33, e * cx + 0.33, y0 - 0.1, y0, -0.66, 0);
    if (twist) { K.P(marble, TWIST(0.17, ch - 0.5, 3), e * cx, y0 + ch / 2 - 0.02, -0.34); K.P(M.gold, new THREE.CylinderGeometry(0.24, 0.17, 0.3, 14), e * cx, top - 0.15, -0.34); K.P(M.white, new THREE.CylinderGeometry(0.19, 0.25, 0.2, 14), e * cx, y0 + 0.1, -0.34); } else K.column(marble, e * cx, y0, -0.34, { r: 0.17, h: ch, order: plain ? 'ionic' : 'corinthian', cap: plain ? M.white : M.gold, base: M.white, seg: 16 });
    K.box(M.white, e * (cx - 0.02) - 0.2, e * (cx - 0.02) + 0.2, y0, top, -0.08, 0);
    K.box(M.white, e * cx - 0.3, e * cx + 0.3, top, top + 0.42, -0.6, 0);
  }
  K.box(M.white, -w / 2, w / 2, top, top + 0.42, -0.24, 0);
  K.box(marble, -w / 2 + 0.62, w / 2 - 0.62, top + 0.1, top + 0.32, -0.255, -0.2);
  K.dentils(M.white, -w / 2 - 0.02, w / 2 + 0.02, top + 0.42, -0.6, { s: 0.07, h: 0.08, d: 0.07, gap: 0.07 });
  const q = K.band(M.white, -w / 2, w / 2, -0.62, 0, top + 0.5, [[0.08, 0.07], [0.15, 0.08]]);
  K.pediment(M.white, 0, q + 0.1, w + 0.3, w * 0.3, 0, 0.5, round);
  K.P(M.gold, new THREE.IcosahedronGeometry(0.13, 1), 0, q + 0.12 + w * 0.12, -0.36, 0, 0, 0, { sz: 0.5 });
  for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; K.P(M.gold, new THREE.ConeGeometry(0.018, i % 2 ? 0.16 : 0.24, 4), Math.cos(a) * 0.24, q + 0.12 + w * 0.12 + Math.sin(a) * 0.24, -0.33, 0, 0, a - Math.PI / 2); }
  if (stat >= 0) {
    K.box(M.dark, -pw / 2, pw / 2, py, py + ph - pw / 2, -0.03, 0.0); K.P(M.dark, new THREE.CircleGeometry(pw / 2, 22, 0, Math.PI), 0, py + ph - pw / 2, -0.03, 0, Math.PI, 0);
    putStatue(K, M.statue, stat, 0, py + 0.02, -0.34, Math.min(ph * 0.8, 2.1)); K.box(M.white, -0.42, 0.42, py - 0.16, py + 0.03, -0.62, 0);
  } else picture(K, M.paint, art, 0, py, pw, ph, 'round', -0.05);
  K.surround(M.gold, 0, py, pw, ph, 'round', 0.075, 0, 0.12, 0.075);
  K.surround(marble, 0, py - 0.02, pw + 0.15, ph + 0.09, 'round', 0.1, 0, 0.07, 0.12);
  for (const e of [-1, 1]) for (let i = 0; i < 2; i++) candlestick(K, M, e * (w * 0.14 + i * w * 0.13), 1.18, -0.56, 0.46 - i * 0.05);
  const x = new THREE.BoxGeometry(0.03, 0.42, 0.03); K.P(M.gold, x, 0, 1.4, -0.5); K.P(M.gold, new THREE.BoxGeometry(0.24, 0.03, 0.03), 0, 1.48, -0.5);
  for (const e of [-1, 1]) vase(K, M, e * w * 0.31, 1.18, -0.76, 0.7);
}

/** Vaso con fiori bianchi. */
export function vase(K, M, x, y, z, k = 1) {
  K.P(M.gold, new THREE.LatheGeometry([[0.05, 0], [0.06, 0.02], [0.035, 0.05], [0.09, 0.14], [0.085, 0.22], [0.06, 0.27], [0.075, 0.3]].map(([a, b]) => new THREE.Vector2(a * k, b * k)), 12), x, y, z);
  for (let i = 0; i < 13; i++) { const a = i * 2.4, r = 0.05 + (i % 5) * 0.026, yy = 0.4 + ((i * 7) % 6) * 0.03; K.P(i % 4 === 3 ? M.leaf : M.flower, new THREE.IcosahedronGeometry((i % 4 === 3 ? 0.05 : 0.04) * k, 0), x + Math.cos(a) * r * k, y + yy * k, z + Math.sin(a) * r * k); }
}

/** Baldacchino di bronzo con quattro colonne tortili, drappi con le nappe e volute che reggono il globo con la croce. */
export function baldachin(K, M, { w = 4.6, h = 9.5 } = {}) {
  const c = w / 2, ph = 1.25, ch = h * 0.52, top = ph + ch, B = M.bronze, G = M.gold;
  for (const e of [-1, 1]) for (const f of [-1, 1]) {
    K.box(M.white, e * c - 0.52, e * c + 0.52, 0, ph - 0.12, f * c - 0.52, f * c + 0.52); K.box(M.yellow, e * c - 0.36, e * c + 0.36, 0.25, ph - 0.32, f * c - 0.535, f * c + 0.535); K.box(M.white, e * c - 0.58, e * c + 0.58, ph - 0.12, ph, f * c - 0.58, f * c + 0.58);
    K.P(B, TWIST(0.3, ch - 1.0, 2.6, 18, 60), e * c, ph + 0.35 + (ch - 1.0) / 2, f * c);
    for (let i = 0; i < 9; i++) { const t = i / 9, a = t * 2.6 * TAU; K.P(G, new THREE.IcosahedronGeometry(0.075, 0), e * c + Math.cos(a + 0.6) * 0.36, ph + 0.5 + t * (ch - 1.3), f * c + Math.sin(a + 0.6) * 0.36); }
    K.P(G, new THREE.CylinderGeometry(0.34, 0.42, 0.35, 18), e * c, ph + 0.17, f * c); K.P(G, new THREE.CylinderGeometry(0.5, 0.32, 0.6, 14), e * c, top - 0.36, f * c); K.P(B, softBox(1.05, 0.14, 1.05, 0.03), e * c, top + 0.0, f * c);
    K.box(B, e * c - 0.42, e * c + 0.42, top + 0.06, top + 0.8, f * c - 0.42, f * c + 0.42); K.P(G, new THREE.TorusGeometry(0.22, 0.03, 6, 20), e * c, top + 0.42, f * c - 0.44 * 1);
    putStatue(K, G, 7, e * c, top + 0.92, f * c, 1.7, f < 0 ? 0 : Math.PI);
    // Volute dal capitello al globo
    const cv = new THREE.CatmullRomCurve3([[1, 0.95], [0.86, 1.7], [0.5, 2.05], [0.34, 2.7], [0.12, 3.15]].map(([q, y]) => new THREE.Vector3(e * c * q, top + y * (h / 9.5), f * c * q)));
    K.P(B, new THREE.TubeGeometry(cv, 26, 0.13, 8)); K.P(G, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cv.points.map((p) => p.clone().add(new THREE.Vector3(0, 0.12, 0)))), 26, 0.045, 6));
  }
  for (const f of [-1, 1]) for (const ax of [0, 1]) {
    const S = K.at(0, 0, 0, ax ? Math.PI / 2 : 0);
    S.box(B, -c + 0.4, c - 0.4, top + 0.5, top + 0.8, f * c - 0.16, f * c + 0.16); S.box(G, -c - 0.5, c + 0.5, top + 0.8, top + 0.9, f * c - 0.24, f * c + 0.24);
    const n = Math.round((w - 1) / 0.42); for (let i = 0; i < n; i++) { const x = -c + 0.5 + ((i + 0.5) * (w - 1)) / n; S.P(i % 2 ? M.velvet : B, softBox(0.36, 0.52, 0.05, 0.02), x, top + 0.26, f * c); S.P(G, new THREE.SphereGeometry(0.05, 8, 6), x, top - 0.04, f * c, 0, 0, 0, { sy: 1.6 }); }
  }
  const gy = top + 3.25 * (h / 9.5);
  K.P(B, softBox(w - 0.3, 0.12, w - 0.3, 0.03), 0, top + 0.88, 0); K.P(M.velvet, new THREE.BoxGeometry(w - 0.9, 0.04, w - 0.9), 0, top + 0.8, 0);
  for (let i = 0; i < 20; i++) { const a = (i / 20) * TAU; K.P(G, new THREE.ConeGeometry(0.03, i % 2 ? 0.55 : 0.8, 4), Math.cos(a) * 0.62, top + 0.77, Math.sin(a) * 0.62, 0, -a, Math.PI / 2); }
  K.P(G, new THREE.SphereGeometry(0.36, 22, 16), 0, gy + 0.3, 0); K.box(G, -0.05, 0.05, gy + 0.62, gy + 1.7, -0.05, 0.05); K.box(G, -0.34, 0.34, gy + 1.22, gy + 1.32, -0.05, 0.05);
}

/** Ciborio romanico: quattro colonne, architravi con l'iscrizione, due gallerie ottagonali di colonnine e tetto a piramide. */
export function ciborium(K, M, { w = 3.4, h = 7 } = {}) {
  const c = w / 2, ch = h * 0.46;
  for (const e of [-1, 1]) for (const f of [-1, 1]) K.column(e * f > 0 ? M.red : M.dark, e * c, 0, f * c, { r: 0.2, h: ch, order: 'corinthian', cap: M.white, base: M.white, seg: 18 });
  K.box(M.white, -c - 0.32, c + 0.32, ch, ch + 0.5, -c - 0.32, c + 0.32); K.box(M.gold, -c - 0.335, c + 0.335, ch + 0.12, ch + 0.36, -c - 0.335, c + 0.335);
  let y = K.band(M.white, -c, c, -c, c, ch + 0.5, [[0.4, 0.08], [0.48, 0.08]]);
  for (const [r, hh] of [[c * 0.95, h * 0.14], [c * 0.62, h * 0.11]]) {
    const oct = (rr, t, yy, m) => { const g = new THREE.CylinderGeometry(rr, rr, t, 8); g.rotateY(Math.PI / 8); K.P(m, g, 0, yy + t / 2, 0); };
    oct(r + 0.1, 0.08, y, M.white);
    for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; K.P(M.white, new THREE.CylinderGeometry(0.035, 0.04, hh, 8), Math.cos(a) * r * 0.9, y + 0.08 + hh / 2, Math.sin(a) * r * 0.9); }
    oct(r + 0.12, 0.12, y + 0.08 + hh, M.white); y += hh + 0.2;
  }
  const roof = new THREE.ConeGeometry(c * 0.74, h * 0.16, 8); roof.rotateY(Math.PI / 8); K.P(M.white, roof, 0, y + h * 0.08, 0); K.P(M.gold, new THREE.SphereGeometry(0.1, 12, 10), 0, y + h * 0.17, 0); K.box(M.gold, -0.02, 0.02, y + h * 0.18, y + h * 0.18 + 0.5, -0.02, 0.02); K.box(M.gold, -0.13, 0.13, y + h * 0.18 + 0.26, y + h * 0.18 + 0.3, -0.02, 0.02);
}

/** Polittico gotico dorato: tavole dipinte sotto ghimberghe, pinnacoli e predella. */
export function polyptych(K, M, { w = 5.6, h = 5.4 } = {}) {
  const widths = [0.9, 0.95, 1.5, 0.95, 0.9], k = w / 5.6; let x = (-widths.reduce((a, b) => a + b, 0) * k) / 2 - 0.12 * k;
  K.box(M.gold, -w / 2, w / 2, 0, 0.62, -0.26, 0.26); K.box(M.velvet, -w / 2 + 0.15, w / 2 - 0.15, 0.14, 0.48, -0.275, -0.24);
  const heights = [0.56, 0.66, 0.84, 0.66, 0.56], arts = [3, 1, 0, 6, 7];
  const pin = (px, y0, y1) => { K.box(M.gold, px - 0.06, px + 0.06, 0.62, y0, -0.16, 0.16); K.P(M.gold, new THREE.ConeGeometry(0.09, y1 - y0, 4), px, (y0 + y1) / 2, 0, 0, Math.PI / 4, 0); K.P(M.gold, new THREE.SphereGeometry(0.045, 8, 6), px, y1, 0); };
  pin(x + 0.06 * k, h * 0.5, h * 0.68);
  widths.forEach((q, i) => {
    const pw = q * k, cx = x + 0.12 * k + pw / 2, ph = (h - 0.62) * heights[i];
    picture(K, M.paint, arts[i], cx, 0.7, pw - 0.1, ph - 0.1, 'pointed', -0.02);
    K.surround(M.gold, cx, 0.7, pw - 0.1, ph - 0.1, 'pointed', 0.07, 0.02, 0.12, 0.07);
    const g = new THREE.Shape([[cx - pw / 2, 0.62 + ph * 0.72], [cx, 0.62 + ph * 1.24], [cx + pw / 2, 0.62 + ph * 0.72]].map(([a, b]) => new THREE.Vector2(a, b))); K.P(M.gold, new THREE.ExtrudeGeometry(g, { depth: 0.1, bevelEnabled: false }), 0, 0, 0.0);
    K.P(M.gold, new THREE.TorusGeometry(pw * 0.1, 0.02, 6, 16), cx, 0.62 + ph * 1.04, -0.03);
    for (let j = 0; j < 7; j++) for (const e of [-1, 1]) K.P(M.gold, new THREE.IcosahedronGeometry(0.045, 0), cx + (e * pw * (1 - j / 7)) / 2, 0.62 + ph * (0.74 + 0.5 * (j / 7)), 0.03);
    x += pw + 0.12 * k; pin(x + 0.06 * k, 0.62 + ph * 0.9, 0.62 + ph * 1.14);
  });
}

/** Tempietto dorato (tabernacolo) con otto colonnine, cupolino e angeli. */
export function tempietto(K, M, { r = 1.1, h = 3.6 } = {}) {
  const drum = (a, b, y, hh, m) => K.P(m, new THREE.CylinderGeometry(a, b, hh, 28), 0, y + hh / 2, 0);
  drum(r * 1.15, r * 1.2, 0, 0.18, M.gold); drum(r * 0.62, r * 0.62, 0.18, h * 0.42, M.bronze);
  for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * TAU; K.column(M.gold, Math.cos(a) * r, 0.18, Math.sin(a) * r, { r: 0.07, h: h * 0.42, order: 'corinthian', seg: 10 }); if (i % 2) putStatue(K, M.gold, 7 + i, Math.cos(a) * r, 0.18 + h * 0.53, Math.sin(a) * r, 0.62, -a - Math.PI / 2, true); }
  drum(r * 1.12, r * 1.08, 0.18 + h * 0.42, 0.24, M.gold); drum(r * 1.22, r * 1.16, 0.42 + h * 0.42, 0.08, M.gold);
  K.P(M.gold, new THREE.SphereGeometry(r * 0.9, 26, 12, 0, TAU, 0, Math.PI / 2), 0, 0.5 + h * 0.42, 0, 0, 0, 0, { sy: 1.15 });
  K.P(M.gold, new THREE.SphereGeometry(0.1, 10, 8), 0, 0.55 + h * 0.42 + r * 1.04, 0); K.box(M.gold, -0.02, 0.02, h * 0.42 + r + 0.6, h * 0.42 + r + 1.15, -0.02, 0.02); K.box(M.gold, -0.14, 0.14, h * 0.42 + r + 0.9, h * 0.42 + r + 0.94, -0.02, 0.02);
}

/* =====================================================================
   Arredi di legno
   ===================================================================== */
/** Banco con inginocchiatoio; seduta alta 0,5 m, si guarda verso −Z (come i banchi delle altre chiese). */
export function pew(K, M, x, z, w) {
  K.P(M.wood, softBox(w, 0.045, 0.42, 0.012, 2), x, 0.478, z - 0.01); K.P(M.wood, softBox(w, 0.46, 0.035, 0.012, 2), x, 0.76, z + 0.235, 0.12);
  K.P(M.wood, softBox(w + 0.04, 0.05, 0.13, 0.015, 2), x, 1.0, z + 0.25); K.P(M.velvet, softBox(w - 0.2, 0.05, 0.16, 0.02, 2), x, 0.2, z + 0.55); K.box(M.wood, x - w / 2 + 0.06, x + w / 2 - 0.06, 0.13, 0.17, z + 0.48, z + 0.62);
  for (const e of [-1, 1]) { const q = x + e * (w / 2 - 0.03), s = new THREE.Shape([[0.24, 0], [0.24, 0.62], [0.12, 0.7], [-0.16, 0.76], [-0.2, 1.04], [-0.32, 1.06], [-0.32, 0]].map(([a, b]) => new THREE.Vector2(a, b))), g = new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false }); K.P(M.wood, g, q - 0.025, 0, z, 0, Math.PI / 2, 0); K.P(M.gold, new THREE.TorusGeometry(0.05, 0.008, 6, 14), q + e * 0.03, 0.42, z + 0.03, 0, Math.PI / 2, 0); }
}

/** Confessionale di legno intagliato a tre scomparti con tende di velluto. */
export function confessional(K, M, w = 2.7) {
  const h = 2.75, d = 1.15;
  K.box(M.woodDark, -w / 2, w / 2, 0, 0.14, -d, 0); K.box(M.woodDark, -w / 2, w / 2, 0.14, h, -0.08, 0);
  for (const x of [-w / 2 + 0.05, -w * 0.18, w * 0.18, w / 2 - 0.05]) { K.box(M.wood, x - 0.05, x + 0.05, 0.14, h, -d, -0.02); K.P(M.wood, TWIST(0.045, h - 0.7, 5, 8, 30), x, 0.5 + (h - 0.7) / 2, -d - 0.05); K.P(M.gold, new THREE.CylinderGeometry(0.075, 0.05, 0.12, 10), x, h - 0.14, -d - 0.05); K.P(M.wood, softBox(0.16, 0.34, 0.16, 0.01, 1), x, 0.3, -d - 0.04); }
  K.box(M.wood, -w / 2 + 0.1, w / 2 - 0.1, 0.14, 0.86, -d * 0.98, -d * 0.93); for (const e of [-1, 0, 1]) K.box(M.woodDark, e * w * 0.33 - 0.24, e * w * 0.33 + 0.24, 0.28, 0.74, -d * 1.0, -d * 0.96);
  // Tende e buio dentro, grata con la croce
  K.box(M.black, -w / 2 + 0.1, w / 2 - 0.1, 0.86, h - 0.1, -0.12, -0.08);
  const drape = (x, ww) => { K.box(M.velvet, x - ww / 2, x + ww / 2, 0.86, h - 0.19, -d * 0.9 + 0.02, -d * 0.9 + 0.04); for (let i = 0; i < 7; i++) K.P(M.velvet, new THREE.CylinderGeometry(0.035, 0.045, h - 1.05, 7), x - ww / 2 + ((i + 0.5) * ww) / 7, 0.86 + (h - 1.05) / 2, -d * 0.9 + (i % 2) * 0.03); };
  drape(-w * 0.33, w * 0.26); drape(w * 0.33, w * 0.26);
  K.box(M.woodDark, -w * 0.13, w * 0.13, 0.86, 1.1, -d * 0.96, -d * 0.9);
  let y = K.band(M.wood, -w / 2, w / 2, -d, 0, h, [[0.04, 0.08], [0.1, 0.06], [0.16, 0.08]]);
  K.pediment(M.wood, 0, y + 0.1, w * 0.5, 0.42, -d + 0.2, 0.3, true); y += 0.52;
  K.box(M.gold, -0.02, 0.02, y, y + 0.42, -d + 0.02, -d + 0.06); K.box(M.gold, -0.12, 0.12, y + 0.24, y + 0.28, -d + 0.02, -d + 0.06);
}

/** Stalli del coro lungo un muro (n posti) con schienale alto, archetti e cornice intagliata. */
export function stalls(K, M, len, n) {
  const s = len / n, h = 3;
  K.box(M.woodDark, -len / 2, len / 2, 0, 0.16, -1.05, 0); K.box(M.wood, -len / 2, len / 2, 0.16, h, -0.07, 0); K.box(M.wood, -len / 2, len / 2, 0.52, 0.58, -0.5, -0.07);
  for (let i = 0; i <= n; i++) { const x = -len / 2 + i * s; K.box(M.wood, x - 0.03, x + 0.03, 0.16, 1.02, -0.56, 0); K.P(M.wood, new THREE.SphereGeometry(0.055, 8, 6), x, 1.05, -0.52); K.box(M.wood, x - 0.035, x + 0.035, 1.02, h, -0.13, 0); }
  for (let i = 0; i < n; i++) { const x = -len / 2 + (i + 0.5) * s; K.surround(M.woodDark, x, 1.2, s * 0.62, 1.5, 'round', 0.05, -0.07, 0.03); K.P(M.gold, new THREE.IcosahedronGeometry(0.05, 0), x, 1.95, -0.09, 0, 0, 0, { sz: 0.4 }); }
  K.band(M.wood, -len / 2, len / 2, -0.4, 0, h, [[0, 0.07], [0.07, 0.07], [0.13, 0.09]]);
  K.dentils(M.wood, -len / 2, len / 2, h - 0.1, -0.13, { s: 0.06, h: 0.1, d: 0.2, gap: 0.1 });
}

/** Pulpito poligonale su colonne con dossale e scaletta (contro un pilastro, fronte verso −Z). */
export function pulpit(K, M, mat = M.white, legs = M.red) {
  const oct = (r, h, y, m, r2 = r) => { const g = new THREE.CylinderGeometry(r, r2, h, 8); g.rotateY(Math.PI / 8); K.P(m, g, 0, y + h / 2, -0.95); };
  for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; K.column(legs, Math.cos(a) * 0.55, 0, -0.95 + Math.sin(a) * 0.55, { r: 0.085, h: 2.1, order: 'corinthian', cap: M.gold, base: M.white, seg: 10 }); }
  oct(0.95, 0.2, 2.1, mat, 0.7); oct(0.88, 1.0, 2.3, mat); oct(0.98, 0.1, 3.3, mat); oct(0.97, 0.05, 2.3, M.gold);
  for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * TAU; K.P(M.gold, softBox(0.4, 0.62, 0.03, 0.01, 1), Math.sin(a) * 0.83, 2.8, -0.95 + Math.cos(a) * 0.83, 0, a, 0); }
  K.box(mat, -0.75, 0.75, 3.4, 5.3, -0.14, 0); oct(1.15, 0.18, 5.3, mat); oct(0.7, 0.35, 5.48, mat, 1.0); K.P(M.gold, new THREE.SphereGeometry(0.14, 12, 10), 0, 5.95, -0.95); K.P(M.gold, new THREE.IcosahedronGeometry(0.12, 0), 0, 5.2, -0.95);
  for (let i = 0; i < 10; i++) K.box(mat, 0.75 + i * 0.27, 1.05 + i * 0.27, 0, 2.3 - i * 0.23, -0.95, -0.12);
  K.P(M.gold, rod(0.022, 3.6, 8), 2.1, 2.1, -0.95, 0, 0, 0.86);
}

/* =====================================================================
   Luci e piccoli oggetti
   ===================================================================== */
/** Lampadario a corona: anello d'ottone con candele, bracci e catena fino alla volta (top). */
export function chandelier(K, M, x, y, z, { r = 1.3, n = 16, top = y + 8, tiers = 2 } = {}) {
  for (let t = 0; t < tiers; t++) {
    const q = r * (1 - t * 0.42), yy = y + t * 0.75, m = Math.max(6, Math.round(n * (1 - t * 0.42)));
    K.P(M.gold, new THREE.TorusGeometry(q, 0.045, 8, 40), x, yy, z, Math.PI / 2); K.P(M.gold, new THREE.CylinderGeometry(q + 0.02, q + 0.02, 0.12, 40, 1, true), x, yy + 0.1, z);
    for (let i = 0; i < m; i++) { const a = (i / m) * TAU, px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q; K.P(M.gold, new THREE.CylinderGeometry(0.055, 0.03, 0.05, 8), px, yy + 0.16, pz); K.P(M.wax, new THREE.CylinderGeometry(0.018, 0.018, 0.17, 7), px, yy + 0.27, pz); K.P(M.bulb, new THREE.SphereGeometry(0.026, 7, 6), px, yy + 0.39, pz, 0, 0, 0, { sy: 1.7 }); }
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU, cv = new THREE.QuadraticBezierCurve3(new THREE.Vector3(Math.cos(a) * q, yy, Math.sin(a) * q), new THREE.Vector3(Math.cos(a) * q * 0.55, yy - 0.28, Math.sin(a) * q * 0.55), new THREE.Vector3(0, yy + 0.05, 0)); K.P(M.gold, new THREE.TubeGeometry(cv, 10, 0.022, 6), x, 0, z); }
  }
  K.P(M.gold, new THREE.SphereGeometry(0.17, 16, 12), x, y - 0.02, z); K.P(M.gold, new THREE.SphereGeometry(0.09, 12, 10), x, y - 0.26, z);
  K.P(M.gold, rod(0.03, tiers * 0.75 + 0.9, 8), x, y + (tiers * 0.75 + 0.9) / 2, z);
  for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.4, cv = new THREE.LineCurve3(new THREE.Vector3(x + Math.cos(a) * r, y, z + Math.sin(a) * r), new THREE.Vector3(x, y + tiers * 0.75 + 1.5, z)); K.P(M.iron, new THREE.TubeGeometry(cv, 1, 0.01, 5)); }
  K.P(M.iron, rod(0.016, top - y - tiers * 0.75 - 1.5, 6), x, (top + y + tiers * 0.75 + 1.5) / 2, z);
}

/** Acquasantiera: conchiglia di marmo su balaustro con l'acqua. */
export function stoup(K, M, x, z) {
  K.P(M.white, new THREE.LatheGeometry([[0.26, 0], [0.27, 0.06], [0.15, 0.12], [0.09, 0.3], [0.13, 0.55], [0.08, 0.74], [0.14, 0.82], [0.36, 0.95], [0.4, 1.02], [0.36, 1.03], [0.3, 0.97], [0, 0.95]].map(([a, b]) => new THREE.Vector2(a, b)), 26), x, 0, z);
  K.P(M.water || (M.water = new THREE.MeshPhysicalMaterial({ color: 0x9fc2cc, roughness: 0.04, clearcoat: 1, transparent: true, opacity: 0.65 })), new THREE.CircleGeometry(0.33, 24), x, 1.0, z, -Math.PI / 2);
}

/** Tomba a parete: sarcofago su mensole con la figura giacente e lo stemma. */
export function wallTomb(K, M, i = 0) {
  const w = 2.5;
  K.box(M.dark, -w / 2, w / 2, 0, 0.5, -0.75, 0); K.P(M.white, softBox(w - 0.2, 0.75, 0.72, 0.04, 2), 0, 1.0, -0.4); K.box(M.red, -w / 2 + 0.35, w / 2 - 0.35, 0.8, 1.2, -0.775, -0.74); K.P(M.white, softBox(w, 0.12, 0.82, 0.03, 2), 0, 1.44, -0.41);
  const g = statue(i, { ...STATUE_SET[[5, 2, 9][i % 3]], pose: 'pray', attr: null }); g.scale(1.75, 1.75, 1.75); K.P(M.statue, g, -0.86, 1.68, -0.4, -Math.PI / 2, 0, -Math.PI / 2);
  K.P(M.white, pillowGeometry(0.5, 0.16, 0.5, 0.05), 0.68, 1.56, -0.4);
  K.surround(M.white, 0, 0.5, w - 0.1, 3.3, 'round', 0.2, 0, 0.22, 0.4); K.box(M.dark, -w / 2 + 0.1, w / 2 - 0.1, 1.5, 2.5, -0.03, 0);
  const s = new THREE.Shape(); s.moveTo(-0.22, 0.28); s.lineTo(0.22, 0.28); s.quadraticCurveTo(0.24, -0.12, 0, -0.32); s.quadraticCurveTo(-0.24, -0.12, -0.22, 0.28); K.P(M.gold, new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false }), 0, 3.0, -0.1);
}

/** Bacheca di legno con i fogli degli avvisi. */
export function noticeBoard(K, M, x, y = 0.9, w = 1.5) {
  K.box(M.wood, x - w / 2, x + w / 2, y, y + 1.3, -0.07, 0); K.box(M.velvet, x - w / 2 + 0.06, x + w / 2 - 0.06, y + 0.06, y + 1.24, -0.08, -0.06);
  for (let i = 0; i < 6; i++) K.P(M.cloth, softBox(0.21, 0.297, 0.004, 0.001, 1), x - w * 0.31 + (i % 3) * w * 0.31, y + 0.4 + Math.floor(i / 3) * 0.48, -0.085, 0, 0, ((i * 13) % 5 - 2) * 0.012);
}

/* =====================================================================
   Oriente: iconostasi, mihrab, minbar
   ===================================================================== */
/** Iconostasi dorata larga w: porte regali, icone in due ordini, colonnine e la croce in cima. */
export function iconostasis(K, M, w = 12, h = 6.4) {
  const n = Math.max(5, Math.round(w / 1.55)) | 1, s = w / n, mid = (n - 1) / 2; let k = 2;
  K.box(M.white, -w / 2, w / 2, 0, 0.95, -0.24, 0.1); K.band(M.green, -w / 2, w / 2, -0.24, 0.1, 0.95, [[0.04, 0.07]]);
  K.box(M.wood, -w / 2, w / 2, 1.02, h, -0.04, 0.06);
  for (let i = 0; i <= n; i++) { const x = -w / 2 + i * s; K.P(M.gold, TWIST(0.06, 2.6, 4, 10, 30), x, 2.42, -0.2); K.P(M.gold, new THREE.CylinderGeometry(0.11, 0.07, 0.18, 10), x, 3.8, -0.2); K.P(M.gold, new THREE.CylinderGeometry(0.045, 0.05, 1.45, 10), x, 4.85, -0.16); }
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (i + 0.5) * s;
    if (i === mid) { // porte regali
      for (const e of [-1, 1]) { K.box(M.gold, x + (e > 0 ? 0.02 : -s / 2 + 0.1), x + (e > 0 ? s / 2 - 0.1 : -0.02), 0.05, 3.2, -0.3, -0.24); for (let j = 0; j < 3; j++) picture(K, M.icon, 6 + j + (e > 0 ? 3 : 0), x + e * s * 0.23, 0.35 + j * 0.9, s * 0.3, 0.72, 'round', -0.31); }
      picture(K, M.icon, 0, x, 4.15, s * 0.7, 1.35, 'round', -0.09); K.surround(M.gold, x, 4.15, s * 0.7, 1.35, 'round', 0.07, -0.04, 0.12);
    } else {
      const q = i === mid + 1 ? 0 : i === mid - 1 ? 1 : k++;
      picture(K, M.icon, q, x, 1.25, s * 0.72, 2.3, 'round', -0.07); K.surround(M.gold, x, 1.25, s * 0.72, 2.3, 'round', 0.08, -0.04, 0.12);
      picture(K, M.icon, 2 + ((i * 5) % 10), x, 4.2, s * 0.62, 1.2, 'round', -0.07); K.surround(M.gold, x, 4.2, s * 0.62, 1.2, 'round', 0.06, -0.04, 0.1);
      K.P(M.gold, rod(0.012, 0.5, 6), x, 3.95, -0.34); K.P(M.red, new THREE.SphereGeometry(0.06, 10, 8), x, 3.62, -0.34); K.P(M.flame, new THREE.SphereGeometry(0.018, 6, 6), x, 3.72, -0.34);
    }
  }
  K.band(M.gold, -w / 2, w / 2, -0.2, 0.06, 3.88, [[0.06, 0.08], [0.12, 0.08]]); const y = K.band(M.gold, -w / 2, w / 2, -0.2, 0.06, 5.6, [[0.06, 0.1], [0.14, 0.12]]);
  for (let i = 0; i < n; i++) { const x = -w / 2 + (i + 0.5) * s; K.P(M.gold, new THREE.SphereGeometry(s * 0.26, 14, 8, 0, TAU, 0, Math.PI / 2), x, y, -0.08, 0, 0, 0, { sz: 0.35, sy: i === mid ? 1.8 : 1 }); }
  K.box(M.gold, -0.045, 0.045, y + s * 0.4, y + s * 0.4 + 1.5, -0.12, -0.05); K.box(M.gold, -0.4, 0.4, y + s * 0.4 + 0.92, y + s * 0.4 + 1.0, -0.12, -0.05); K.P(M.gold, new THREE.BoxGeometry(0.4, 0.07, 0.07), 0, y + s * 0.4 + 0.42, -0.085, 0, 0, 0.35);
}

/** Mihrab: nicchia di marmo e maioliche con le muqarnas e la cornice di calligrafia dorata. */
export function mihrab(K, M, w = 2.4, h = 5.2) {
  K.box(M.white, -w / 2 - 0.55, w / 2 + 0.55, 0, h + 0.9, -0.22, 0); K.box(M.tiles, -w / 2 - 0.34, w / 2 + 0.34, 0.1, h + 0.7, -0.24, -0.2); K.surround(M.gold, 0, 0.1, w, h - 0.3, 'pointed', 0.09, -0.24, 0.06);
  picture(K, M.black, 0, 0, 0.1, w, h - 0.3, 'pointed', -0.245);
  for (let i = 0; i < 9; i++) { const a = Math.PI * ((i + 0.5) / 9); K.P(i % 2 ? M.white : M.green, new THREE.CylinderGeometry(w * 0.09, w * 0.09, h * 0.52, 10), -Math.cos(a) * w * 0.4, 0.1 + h * 0.26, -0.25 + Math.sin(a) * 0.06); }
  for (let j = 0; j < 5; j++) { const m = 8 - j, r = w * 0.4 * (1 - j / 5.4); for (let i = 0; i < m; i++) { const a = Math.PI * ((i + 0.5) / m); K.P(j % 2 ? M.gold : M.white, new THREE.SphereGeometry(w * 0.075, 8, 6, 0, TAU, 0, Math.PI / 2), -Math.cos(a) * r, h * 0.56 + j * h * 0.075, -0.27, Math.PI, 0, 0); } }
  const y = K.band(M.white, -w / 2 - 0.55, w / 2 + 0.55, -0.22, 0, h + 0.9, [[0.06, 0.1], [0.13, 0.12]]); for (let i = 0; i < 9; i++) K.P(M.gold, new THREE.ConeGeometry(0.16, 0.5, 4), (i - 4) * (w + 1) / 9, y + 0.25, -0.1, 0, Math.PI / 4, 0, { sz: 0.4 });
  for (const e of [-1, 1]) { K.P(M.gold, new THREE.LatheGeometry([[0.24, 0], [0.26, 0.05], [0.1, 0.14], [0.05, 0.3], [0.1, 0.7], [0.05, 1.1], [0.15, 1.24], [0.16, 1.3], [0, 1.31]].map(([a, b]) => new THREE.Vector2(a, b)), 18), e * (w / 2 + 1.1), 0, -0.6); K.P(M.wax, new THREE.CylinderGeometry(0.09, 0.09, 1.0, 14), e * (w / 2 + 1.1), 1.8, -0.6); K.P(M.flame, new THREE.SphereGeometry(0.03, 8, 6), e * (w / 2 + 1.1), 2.36, -0.6, 0, 0, 0, { sy: 2 }); }
}

/** Minbar: scala di marmo traforato con il baldacchino a cono (parallela al muro, sale verso +X). */
export function minbar(K, M) {
  const n = 13, L = 4.2, H = 3; for (let i = 0; i < n; i++) K.box(M.white, -L / 2 + (i * L) / n, L / 2 + 0.9, (i * H) / n, ((i + 1) * H) / n, -1.05, -0.15);
  const s = new THREE.Shape([[-L / 2, 0], [L / 2 + 0.95, 0], [L / 2 + 0.95, H + 0.9], [L / 2, H + 0.9], [-L / 2, 0.9]].map(([a, b]) => new THREE.Vector2(a, b))); K.P(M.white, new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: false }), 0, 0, -1.12);
  for (let i = 0; i < 6; i++) for (let j = 0; j <= i; j++) K.P(M.tiles, new THREE.CylinderGeometry(0.17, 0.17, 0.02, 6), -L / 2 + 0.75 + i * 0.66, 0.42 + j * 0.44, -1.13, Math.PI / 2);
  for (const x of [L / 2 + 0.02, L / 2 + 0.86]) for (const z of [-1.05, -0.2]) K.P(M.white, new THREE.CylinderGeometry(0.045, 0.045, 1.6, 8), x, H + 1.7, z); K.box(M.white, L / 2 - 0.08, L / 2 + 0.96, H + 2.5, H + 2.66, -1.15, -0.1); K.P(M.tiles, new THREE.ConeGeometry(0.56, 1.9, 8), L / 2 + 0.44, H + 3.6, -0.62); K.P(M.gold, new THREE.SphereGeometry(0.07, 10, 8), L / 2 + 0.44, H + 4.6, -0.62);
  K.box(M.wood, -L / 2 - 0.08, -L / 2, 0, 2.3, -1.1, -0.95); K.box(M.wood, -L / 2 - 0.08, -L / 2, 0, 2.3, -0.25, -0.1); K.box(M.gold, -L / 2 - 0.1, -L / 2 + 0.02, 2.3, 2.6, -1.14, -0.06);
}

/* =====================================================================
   Candele votive
   ===================================================================== */
/** Candelabro votivo a gradoni: le candele accese si aggiungono con light() (false quando è pieno). */
export class VotiveRack {
  constructor(parent, M, x, y, z, ry, { rows = 4, cols = 11, lit = 17, seed = 3 } = {}) {
    this.group = new THREE.Group(); this.group.position.set(x, y, z); this.group.rotation.y = ry; parent.add(this.group);
    const n = rows * cols, m = new THREE.Matrix4(); this.slots = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) this.slots.push([(c - (cols - 1) / 2) * 0.125, 0.83 + r * 0.11, 0.26 - r * 0.15]);
    // Ordine sparso ma fisso: accese qua e là
    this.order = this.slots.map((_, i) => i).sort((a, b) => ((a * 37 + seed * 11) % 101) - ((b * 37 + seed * 11) % 101));
    const cup = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.03, 0.026, 0.05, 10), M.red, n); this.slots.forEach(([a, b, c], i) => cup.setMatrixAt(i, m.makeTranslation(a, b + 0.025, c)));
    this.wax = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.021, 0.022, 0.1, 8), M.wax, n); this.fire = new THREE.InstancedMesh(new THREE.SphereGeometry(0.012, 6, 6), M.flame, n);
    this.wax.count = this.fire.count = 0; this.n = 0; this.group.add(cup, this.wax, this.fire);
    for (const q of [cup, this.wax, this.fire]) { q.frustumCulled = false; q.castShadow = false; }
    for (let i = 0; i < lit; i++) this.light();
  }

  light() {
    if (this.n >= this.order.length) return false;
    const [a, b, c] = this.slots[this.order[this.n]], h = 0.75 + ((this.n * 7) % 5) * 0.09, m = new THREE.Matrix4();
    this.wax.setMatrixAt(this.n, m.makeScale(1, h, 1).setPosition(a, b + 0.05 * h + 0.02, c)); this.fire.setMatrixAt(this.n, m.makeScale(1, 2.1, 1).setPosition(a, b + 0.1 * h + 0.045, c));
    this.n++; this.wax.count = this.fire.count = this.n; this.wax.instanceMatrix.needsUpdate = this.fire.instanceMatrix.needsUpdate = true;
    return true;
  }
}
/** Struttura in ferro del candelabro votivo (parte fissa, nel kit): fronte verso −Z, come VotiveRack girato di π. */
export function rackFrame(K, M, w = 1.6) {
  for (let r = 0; r < 4; r++) K.box(M.iron, -w / 2, w / 2, 0.79 + r * 0.11, 0.83 + r * 0.11, -0.33 + r * 0.15, -0.19 + r * 0.15);
  for (const e of [-1, 1]) { K.box(M.iron, e * (w / 2 - 0.03) - 0.02, e * (w / 2 - 0.03) + 0.02, 0, 0.82, -0.3, -0.26); K.box(M.iron, e * (w / 2 - 0.03) - 0.02, e * (w / 2 - 0.03) + 0.02, 0, 1.2, 0.24, 0.28); }
  K.box(M.iron, -w / 2, w / 2, 0.4, 0.43, -0.29, 0.27); K.P(M.woodDark, softBox(0.42, 0.3, 0.26, 0.01, 1), w / 2 + 0.34, 0.95, 0); K.box(M.gold, w / 2 + 0.26, w / 2 + 0.42, 1.1, 1.112, -0.02, 0.02); K.box(M.iron, w / 2 + 0.31, w / 2 + 0.37, 0, 0.8, -0.03, 0.03);
}
