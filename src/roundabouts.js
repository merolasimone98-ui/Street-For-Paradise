// Rotatorie del centro: cinque incroci che avevano il semaforo diventano rotatorie compatte, percorse in senso
// antiorario con la precedenza a chi è già sull'anello. Ognuna ha un'opera diversa sull'isola centrale rialzata:
// il monumento simbolo della città in miniatura, una fontana, una scultura moderna, la statua in bronzo di un
// personaggio legato alla città e una colonna con la Vittoria dorata (targhe in bronzo con i nomi).
// Segnaletica: anello sormontabile in cubetti di porfido, denti di squalo sulle linee di dare precedenza, triangolo
// DARE PRECEDENZA sulla corsia d'ingresso, isole spartitraffico rialzate con il segnale di passaggio obbligatorio,
// zebrature, cartelli DARE PRECEDENZA + ROTATORIA a ogni ingresso; le strisce pedonali dei bracci sono arretrate
// (world.js) per lasciare spazio a un'auto ferma tra le strisce e l'anello.
// Costruite dopo la città senza usare il suo generatore: disposizione e salvataggi non cambiano.
// ringPath (traffico e taxi) e ringAim (volanti) fanno girare i mezzi attorno all'isola.
import * as THREE from 'three';
import { buildMonumentModel, CITY_STYLE } from './landmarks.js';
import { makeFountain } from './sacred.js';
import { makePerson } from './characters.js';
import { gravesFor, isSaintGrave } from './famousgraves.js';
import { tr } from './i18n.js';

const TAU = Math.PI * 2;
/** Angoli dei quattro bracci (angolo = atan2(z, x)): est, sud, ovest, nord. */
const ARM_ANGLES = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
const KERB = 0.12; // altezza del marciapiede (SIDEWALK_H di world.js)
const PAINT_Y = 0.024;

/** Misure della rotatoria in metri dal centro dell'incrocio (i bracci della strada sono larghi 14 m). */
export const RB = {
  island: 3.3, // isola centrale (muretto alto 45 cm)
  apron: 4.3, // anello sormontabile in cubetti di porfido
  lane: 6.4, // traiettoria dei mezzi sull'anello
  outer: 8.6, // bordo esterno dell'anello: linea di dare precedenza
  hold: 10.9, // centro di un'auto ferma al dare precedenza (muso sulla linea)
  zebra: 15.1, // centro delle strisce pedonali dei bracci
  reach: 27.5, // fine della zebratura davanti alle isole spartitraffico
};

/** Direzione del braccio (verso l'esterno) e lato d'ingresso (a destra di chi entra) per l'angolo th. */
function armAxes(th) {
  const a = [Math.round(Math.cos(th)), Math.round(Math.sin(th))];
  return { a, e: [a[1], -a[0]] };
}

/** Il punto (x, z) è il centro di una rotatoria? */
export function isRingCenter(spots, x, z) {
  return spots.some((c) => Math.abs(c.x - x) < 0.5 && Math.abs(c.z - z) < 0.5);
}

/**
 * Traiettoria sull'anello (punti [x, z]) per chi arriva lungo din e riparte lungo dout (direzioni [dx, dz] degli
 * assi), sulla corsia a destra a distanza laneOff dalla mezzeria: dal punto d'attesa del dare precedenza
 * (RB.hold prima del centro) al punto simmetrico sul braccio d'uscita. Senso antiorario sulla mappa
 * (angolo decrescente): la svolta a destra è una curva sola, le altre girano attorno all'isola.
 */
export function ringPath(cx, cz, din, dout, laneOff) {
  const rin = [-din[1], din[0]], rout = [-dout[1], dout[0]];
  const E = [cx - din[0] * RB.hold + rin[0] * laneOff, cz - din[1] * RB.hold + rin[1] * laneOff];
  const X = [cx + dout[0] * RB.hold + rout[0] * laneOff, cz + dout[1] * RB.hold + rout[1] * laneOff];
  const aE = Math.atan2(E[1] - cz, E[0] - cx), aX = Math.atan2(X[1] - cz, X[0] - cx);
  let sweep = (((aE - aX) % TAU) + TAU) % TAU;
  if (sweep < 0.2) sweep += TAU;
  const pts = [E];
  const bez = (p0, p1, p2, p3, n) => {
    for (let k = 1; k <= n; k++) {
      const t = k / n, u = 1 - t;
      const b0 = u * u * u, b1 = 3 * u * u * t, b2 = 3 * u * t * t, b3 = t * t * t;
      pts.push([b0 * p0[0] + b1 * p1[0] + b2 * p2[0] + b3 * p3[0], b0 * p0[1] + b1 * p1[1] + b2 * p2[1] + b3 * p3[1]]);
    }
  };
  if (sweep < 1.6) {
    // Svolta a destra: una curva larga, senza girare attorno all'isola
    const k = 5.2;
    bez(E, [E[0] + din[0] * k, E[1] + din[1] * k], [X[0] - dout[0] * k, X[1] - dout[1] * k], X, 8);
    return pts;
  }
  const R = RB.lane;
  const P = (a) => [cx + Math.cos(a) * R, cz + Math.sin(a) * R];
  const T = (a) => [Math.sin(a), -Math.cos(a)]; // direzione di marcia sull'anello (angolo decrescente)
  const a1 = aE - 0.55, arc = sweep - 1.1, a2 = a1 - arc;
  const P1 = P(a1), T1 = T(a1), P2 = P(a2), T2 = T(a2);
  // Ingresso: dritti sulla corsia, poi a destra sull'anello
  bez(E, [E[0] + din[0] * 3.2, E[1] + din[1] * 3.2], [P1[0] - T1[0] * 2.4, P1[1] - T1[1] * 2.4], P1, 6);
  const n = Math.max(2, Math.ceil(arc / 0.22));
  for (let k = 1; k <= n; k++) pts.push(P(a1 - (arc * k) / n));
  // Uscita: dall'anello alla corsia di destra del braccio d'uscita
  bez(P2, [P2[0] + T2[0] * 2.4, P2[1] + T2[1] * 2.4], [X[0] - dout[0] * 3.2, X[1] - dout[1] * 3.2], X, 6);
  return pts;
}

/** Distanza dall'origine del segmento (ax, az) → (bx, bz). */
function segDist(ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az;
  const l2 = vx * vx + vz * vz || 1;
  const t = Math.max(0, Math.min(1, -(ax * vx + az * vz) / l2));
  return Math.hypot(ax + vx * t, az + vz * t);
}

/**
 * Volanti (guida fisica): punto da puntare per girare attorno all'isola centrale in senso antiorario.
 * goal è il prossimo punto della strada: il centro della rotatoria mentre ci si avvicina, poi l'incrocio dopo
 * (o il bersaglio). Con direct l'auto punta dritta al bersaglio e gira attorno all'isola solo se la linea
 * la attraversa. Ritorna null se nessuna rotatoria è coinvolta.
 */
export function ringAim(spots, x, z, heading, goal, direct = false) {
  for (const c of spots) {
    const dx = x - c.x, dz = z - c.z;
    const r = Math.hypot(dx, dz);
    if (r > 26) continue;
    const ang = Math.atan2(dz, dx);
    const orbit = (lead) => ({ x: c.x + Math.cos(ang - lead) * RB.lane, z: c.z + Math.sin(ang - lead) * RB.lane });
    const gx = goal.x - c.x, gz = goal.z - c.z;
    if (direct) return segDist(dx, dz, gx, gz) < RB.island + 1.6 ? orbit(0.8) : null;
    // Verso il centro della rotatoria: si entra tenendo l'isola a sinistra
    if (Math.hypot(gx, gz) < 1) return orbit(r > RB.outer + 1 ? 0.75 : 0.8);
    const away = Math.sin(heading) * dx + Math.cos(heading) * dz > 0;
    if (r > RB.outer && away) return null; // già uscito: prosegue verso il prossimo incrocio
    if (r > RB.outer + 1.5) return orbit(0.75);
    // Sull'anello: si esce sul braccio più vicino alla direzione di goal, sulla corsia di destra
    const dout = Math.abs(gx) > Math.abs(gz) ? [Math.sign(gx), 0] : [0, Math.sign(gz)];
    const X = { x: c.x + dout[0] * 14 - dout[1] * 3, z: c.z + dout[1] * 14 + dout[0] * 3 };
    const aX = Math.atan2(X.z - c.z, X.x - c.x);
    const rem = (((ang - aX) % TAU) + TAU) % TAU;
    return rem < 0.75 ? X : orbit(0.8);
  }
  return null;
}

/* ---------- Costruzione ---------- */

/** Unisce parti statiche con lo stesso materiale in una sola mesh (poche draw call). */
class Merge {
  constructor() {
    this.map = new Map();
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler();
    this.p = new THREE.Vector3();
    this.s = new THREE.Vector3();
  }

  /** Copia trasformata della geometria; se owned la geometria originale (nuova, non condivisa) viene liberata. */
  addMatrix(mat, geo, matrix, owned = true) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (owned) geo.dispose();
    if (!g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(matrix);
    if (!this.map.has(mat)) this.map.set(mat, []);
    this.map.get(mat).push(g);
  }

  add(mat, geo, x, y, z, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    this.e.set(rx, ry, rz, 'YXZ');
    this.q.setFromEuler(this.e);
    this.m.compose(this.p.set(x, y, z), this.q, this.s.set(sx, sy, sz));
    this.addMatrix(mat, geo, this.m);
  }

  /** Tutte le mesh visibili di un oggetto (geometrie condivise: copiate, mai liberate) con il materiale mat. */
  addObject(obj, mat) {
    obj.updateMatrixWorld(true);
    obj.traverseVisible((o) => {
      if (o.isMesh) this.addMatrix(mat, o.geometry, o.matrixWorld, false);
    });
  }

  build(group, shadows = true) {
    for (const [mat, list] of this.map) {
      let n = 0;
      for (const x of list) n += x.attributes.position.count;
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
      let o = 0;
      for (const x of list) {
        pos.set(x.attributes.position.array, o * 3);
        nor.set(x.attributes.normal.array, o * 3);
        o += x.attributes.position.count;
        x.dispose();
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = shadows;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    this.map.clear();
    return group;
  }
}

/** Segnaletica orizzontale: triangoli e quadrilateri piatti sull'asfalto (normale verso l'alto). */
class Paint {
  constructor(y) {
    this.y = y;
    this.pos = [];
  }

  tri(a, b, c) {
    // Ordine dei vertici con la faccia rivolta verso l'alto
    if ((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) <= 0) [b, c] = [c, b];
    const y = this.y;
    this.pos.push(a[0], y, a[1], b[0], y, b[1], c[0], y, c[1]);
  }

  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }

  /** Striscia larga w lungo il segmento p0 → p1. */
  strip(p0, p1, w) {
    const dx = p1[0] - p0[0], dz = p1[1] - p0[1];
    const l = Math.hypot(dx, dz) || 1;
    const nx = (-dz / l) * (w / 2), nz = (dx / l) * (w / 2);
    this.quad([p0[0] + nx, p0[1] + nz], [p1[0] + nx, p1[1] + nz], [p1[0] - nx, p1[1] - nz], [p0[0] - nx, p0[1] - nz]);
  }

  /** Arco di corona circolare tra i raggi r0 e r1, dagli angoli a0 ad a1. */
  arc(r0, r1, a0, a1, seg) {
    for (let k = 0; k < seg; k++) {
      const u = a0 + ((a1 - a0) * k) / seg, v = a0 + ((a1 - a0) * (k + 1)) / seg;
      this.quad([Math.cos(u) * r0, Math.sin(u) * r0], [Math.cos(u) * r1, Math.sin(u) * r1], [Math.cos(v) * r1, Math.sin(v) * r1], [Math.cos(v) * r0, Math.sin(v) * r0]);
    }
  }

  build() {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(this.pos);
    const nor = new Float32Array(pos.length);
    for (let i = 1; i < nor.length; i += 3) nor[i] = 1;
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.computeBoundingSphere();
    return geo;
  }
}

function canvasTexture(tools, w, h, draw) {
  const c = tools.makeCanvas(w, h);
  draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Targa in bronzo con titolo e sottotitolo incisi (testi già tradotti). */
function plaqueTexture(tools, title, sub) {
  return canvasTexture(tools, 512, 192, (g) => {
    const grd = g.createLinearGradient(0, 0, 0, 192);
    grd.addColorStop(0, '#9c7a43');
    grd.addColorStop(0.5, '#7a5a2c');
    grd.addColorStop(1, '#5e4420');
    g.fillStyle = grd;
    g.fillRect(0, 0, 512, 192);
    g.strokeStyle = '#c9a866';
    g.lineWidth = 6;
    g.strokeRect(10, 10, 492, 172);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const line = (text, size, weight, y) => {
      let s = size;
      do {
        g.font = `${weight} ${s}px Georgia, 'Times New Roman', serif`;
        s -= 2;
      } while (g.measureText(text).width > 464 && s > 14);
      g.fillStyle = 'rgba(30,20,8,0.75)';
      g.fillText(text, 257, y + 2);
      g.fillStyle = '#f1dca6';
      g.fillText(text, 256, y);
    };
    line(title, 50, 700, sub ? 76 : 96);
    if (sub) line(sub, 32, 500, 136);
  });
}

/** Cubetti di porfido (anello sormontabile): rossi nelle città calde, grigi altrove. */
function cobbleTexture(tools, warm) {
  const r = tools.seededRandom(0xc0bb1e);
  const tones = warm ? ['#8a5a4a', '#7d4f42', '#956857', '#6f4639'] : ['#8b8d90', '#7a7c80', '#999b9e', '#6e7074'];
  const t = canvasTexture(tools, 256, 256, (g) => {
    g.fillStyle = warm ? '#5a4a3e' : '#4f5154';
    g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 16; y++) {
      for (let x = -1; x < 16; x++) {
        g.fillStyle = tones[Math.floor(r() * tones.length)];
        g.fillRect(x * 16 + (y % 2) * 8 + 1, y * 16 + 1, 14, 14);
      }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(4, 4);
  return t;
}

function materials(world, tools, warm) {
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, ...o });
  return {
    stone: std(warm ? 0xe2d6bd : 0xbdbab3, { roughness: 0.78 }),
    stone2: std(warm ? 0xd4c4a3 : 0xa9a6a0, { roughness: 0.72 }),
    granite: std(0x77767a, { roughness: 0.55 }),
    marble: std(0xf1ede4, { roughness: 0.38 }),
    grass: std(0x4f8a3c, { roughness: 1 }),
    hedge: std(0x2f5f2a, { roughness: 0.95, flatShading: true }),
    bronze: std(0x6e5232, { metalness: 0.85, roughness: 0.38 }),
    gold: std(0xd9b04a, { metalness: 1, roughness: 0.22 }),
    steel: std(0xdfe3e8, { metalness: 1, roughness: 0.16 }),
    corten: std(0x8b4a2b, { metalness: 0.35, roughness: 0.82 }),
    housing: std(0x2a2d31, { metalness: 0.6, roughness: 0.45 }),
    lamp: world.lampHeadMat || std(0xffffff, { emissive: 0xffd9a0, emissiveIntensity: 0 }),
    apron: std(0xffffff, { map: cobbleTexture(tools, warm), roughness: 0.88, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    paint: std(0xe9e4d6, { roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    pave: std(0xa8a49c, { roughness: 0.9 }),
    curb: std(0x8f8d89, { roughness: 0.7 }),
    pole: std(0x8a9096, { metalness: 0.7, roughness: 0.4 }),
    back: std(0x8a8f96, { metalness: 0.4, roughness: 0.6 }),
  };
}

function plaque(g, tex, w, x, y, z, ry) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, (w * 192) / 512), new THREE.MeshStandardMaterial({ map: tex, metalness: 0.55, roughness: 0.45 }));
  m.position.set(x, y, z);
  m.rotation.y = ry;
  g.add(m);
  return m;
}

/** Faretti a terra attorno all'opera (lenti dei lampioni: si accendono di notte). */
function uplights(ctx, r, n) {
  for (let k = 0; k < n; k++) {
    const a = (k / n) * TAU + Math.PI / 4;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    ctx.merge.add(ctx.M.housing, new THREE.CylinderGeometry(0.15, 0.17, 0.07, 14), x, 0.47, z);
    ctx.merge.add(ctx.M.lamp, new THREE.CircleGeometry(0.11, 14), x, 0.506, z, 0, -Math.PI / 2);
  }
}

/** Siepe di bosso attorno all'aiuola. */
function hedge(ctx, r) {
  ctx.merge.add(ctx.M.hedge, new THREE.TorusGeometry(r, 0.18, 6, 48), 0, 0.5, 0, 0, Math.PI / 2, 0, 1, 1, 0.75);
}

const FLOWER_COLORS = [0xd63a3a, 0xf2c94c, 0xf7f4ee, 0x9b59b6, 0xff8fb1, 0xf39c12];

/** Fiori sparsi nell'aiuola tra i raggi r0 e r1 (accept esclude la base dell'opera). */
function flowerBed(ctx, r0, r1, accept = null) {
  const { rng, c } = ctx;
  for (let k = 0; k < 120; k++) {
    const a = rng() * TAU, r = Math.sqrt(r0 * r0 + rng() * (r1 * r1 - r0 * r0));
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (accept && !accept(x, z)) continue;
    ctx.flowers.push([c.x + x, 0.47 + rng() * 0.05, c.z + z, FLOWER_COLORS[Math.floor(rng() * FLOWER_COLORS.length)], 0.7 + rng() * 0.6]);
  }
}

/** Pose delle statue: oratore (braccio teso, mano al petto) o Vittoria (corona alzata). */
function posePerson(p, kind) {
  const u = p.userData;
  if (kind === 'victory') {
    u.armR.rotation.x = -2.85;
    u.armR.rotation.z = 0.25;
    u.foreArmR.rotation.x = -0.15;
    u.armL.rotation.x = -0.25;
    u.armL.rotation.z = -0.35;
    u.foreArmL.rotation.x = -0.6;
    u.legL.rotation.x = -0.2;
    u.shinL.rotation.x = 0.35;
    u.head.rotation.x = -0.25;
  } else {
    u.armR.rotation.x = -1.75;
    u.armR.rotation.z = 0.2;
    u.foreArmR.rotation.x = -0.25;
    u.armL.rotation.x = -0.55;
    u.armL.rotation.z = 0.25;
    u.foreArmL.rotation.x = -1.55;
    u.legL.rotation.x = -0.15;
    u.shinL.rotation.x = 0.25;
    u.footL.rotation.x = -0.08;
    u.head.rotation.x = -0.1;
  }
}

function disposeMaterials(obj) {
  const seen = new Set();
  obj.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (m && !seen.has(m)) { seen.add(m); m.dispose(); }
    }
  });
}

const FEMALE_ROLE = /(trice|essa)\b|First lady/i;
const FEMALE_NAMES = ['Umm Kulthum', 'Lilian Ngoyi', 'Irena Sendler'];

/** Opere al centro dell'isola: ognuna aggiunge le sue parti e ritorna titolo, altezza e collisioni. */
const PIECES = {
  /** Il monumento simbolo della città in miniatura su un basamento a due gradini. */
  monument(ctx) {
    const { merge, M, g, city, style, tools } = ctx;
    merge.add(M.stone, new THREE.BoxGeometry(3.6, 0.36, 3.6), 0, 0.63, 0);
    merge.add(M.stone2, new THREE.BoxGeometry(3.1, 0.5, 3.1), 0, 1.06, 0);
    const base = 1.31;
    const model = buildMonumentModel(city.id, 2.9, 5.2);
    model.position.y = base;
    g.add(model);
    const h = model.userData.height || 4;
    const title = tr(style.label || city.city);
    const tex = plaqueTexture(tools, title, tr(city.city));
    plaque(g, tex, 1.3, 0, 1.06, 1.552, 0);
    plaque(g, tex, 1.3, 0, 1.06, -1.552, Math.PI);
    uplights(ctx, 2.45, 4);
    flowerBed(ctx, 2.6, 3.05, (x, z) => Math.max(Math.abs(x), Math.abs(z)) > 1.9);
    return { title, top: base + h, colliders: [{ hx: 1.8, hz: 1.8, y0: 0.45, y1: base }, { hx: 1.45, hz: 1.45, y0: base, y1: base + h }] };
  },

  /** Fontana a due catini con zampilli animati (la vasca è l'isola). */
  fountain(ctx) {
    const f = makeFountain(3.0);
    ctx.g.add(f.group);
    ctx.updaters.push((t) => f.update(t));
    return { title: tr('Fontana'), top: 3.2, colliders: [{ hx: 0.4, hz: 0.4, y0: 0.55, y1: 2.8 }] };
  },

  /** Scultura moderna su una base di granito: anelli d'acciaio, sfera di bronzo e oro o torre di lastre Corten. */
  sculpture(ctx) {
    const { merge, M, tools } = ctx;
    merge.add(M.granite, new THREE.CylinderGeometry(1.2, 1.32, 0.7, 36), 0, 0.8, 0);
    const b = 1.15;
    let top, title, sub;
    if (ctx.variant === 0) {
      title = 'Armonia';
      sub = 'Scultura in acciaio';
      for (const [ry, rz] of [[0, 0], [Math.PI / 3, 0.35], [-Math.PI / 3, -0.35]]) {
        merge.add(M.steel, new THREE.TorusGeometry(1.3, 0.09, 12, 56), 0, b + 1.42, 0, ry, 0, rz);
      }
      merge.add(M.steel, new THREE.SphereGeometry(0.22, 18, 12), 0, b + 1.42, 0);
      top = b + 2.8;
    } else if (ctx.variant === 1) {
      title = 'Rinascita';
      sub = 'Bronzo e oro';
      merge.add(M.bronze, new THREE.SphereGeometry(1.2, 40, 28), 0, b + 1.25, 0);
      merge.add(M.gold, new THREE.TorusGeometry(1.215, 0.05, 8, 64), 0, b + 1.25, 0, 0.5, Math.PI / 2 - 0.45, 0);
      merge.add(M.gold, new THREE.TorusGeometry(1.215, 0.035, 8, 64), 0, b + 1.25, 0, -0.9, 0.3, 0);
      top = b + 2.45;
    } else {
      title = 'Equilibrio';
      sub = 'Acciaio Corten';
      for (let k = 0; k < 13; k++) merge.add(M.corten, new THREE.BoxGeometry(1.9, 0.2, 0.5), 0, b + 0.12 + k * 0.27, 0, k * 0.24);
      top = b + 3.6;
    }
    // Leggio di pietra con la targa, rivolto a sud
    merge.add(M.stone, new THREE.BoxGeometry(1.0, 0.8, 0.3), 0, 0.85, 2.2);
    plaque(ctx.g, plaqueTexture(tools, `«${tr(title)}»`, tr(sub)), 0.9, 0, 1.0, 2.352, 0);
    uplights(ctx, 1.7, 3);
    flowerBed(ctx, 1.55, 2.6, (x, z) => Math.hypot(x, z - 2.2) > 0.75);
    hedge(ctx, 2.88);
    return { title: tr(title), top, colliders: [{ hx: 1.2, hz: 1.2, y0: 0.45, y1: top }, { z: 2.2, hx: 0.5, hz: 0.15, y0: 0.45, y1: 1.25 }] };
  },

  /** Statua in bronzo di un personaggio legato alla città (o monumento ai caduti) su un piedistallo. */
  statue(ctx) {
    const { merge, M, g, tools, city } = ctx;
    const graves = gravesFor(city.id);
    const who = graves.find((gr) => !isSaintGrave(gr)) || graves[0] || null;
    merge.add(M.stone, new THREE.BoxGeometry(1.9, 0.3, 1.9), 0, 0.6, 0);
    merge.add(M.stone2, new THREE.BoxGeometry(1.5, 1.5, 1.5), 0, 1.5, 0);
    merge.add(M.stone, new THREE.BoxGeometry(1.72, 0.18, 1.72), 0, 2.34, 0);
    const top = 2.43;
    const female = !!who && (FEMALE_ROLE.test(who.role) || FEMALE_NAMES.includes(who.name) || /^Santa /.test(who.name));
    const person = makePerson({ height: 2.3, sex: female ? 'f' : 'm' });
    posePerson(person, 'orator');
    person.position.set(0, top, 0);
    merge.addObject(person, M.bronze);
    disposeMaterials(person);
    const title = who ? tr(who.name) : tr('Ai Caduti');
    const sub = who ? tr(who.years) : tr('Monumento ai Caduti');
    const tex = plaqueTexture(tools, title.toUpperCase(), sub);
    plaque(g, tex, 1.2, 0, 1.55, 0.752, 0);
    plaque(g, tex, 1.2, 0, 1.55, -0.752, Math.PI);
    uplights(ctx, 1.5, 3);
    flowerBed(ctx, 1.4, 2.6);
    hedge(ctx, 2.88);
    return { title, top: top + 2.3, colliders: [{ hx: 0.95, hz: 0.95, y0: 0.45, y1: top }, { hx: 0.45, hz: 0.35, y0: top, y1: top + 2.3 }] };
  },

  /** Colonna di marmo con la Vittoria dorata che alza la corona d'alloro. */
  column(ctx) {
    const { merge, M, g, tools, city } = ctx;
    merge.add(M.stone, new THREE.BoxGeometry(2.3, 0.35, 2.3), 0, 0.625, 0);
    merge.add(M.stone2, new THREE.BoxGeometry(1.8, 1.2, 1.8), 0, 1.4, 0);
    merge.add(M.stone, new THREE.BoxGeometry(2.0, 0.16, 2.0), 0, 2.08, 0);
    const y0 = 2.16;
    merge.add(M.marble, new THREE.CylinderGeometry(0.52, 0.58, 0.3, 28), 0, y0 + 0.15, 0);
    merge.add(M.marble, new THREE.CylinderGeometry(0.4, 0.47, 6, 24), 0, y0 + 3.3, 0);
    merge.add(M.marble, new THREE.CylinderGeometry(0.6, 0.41, 0.35, 24), 0, y0 + 6.475, 0);
    merge.add(M.marble, new THREE.BoxGeometry(1.2, 0.22, 1.2), 0, y0 + 6.76, 0);
    const top = y0 + 6.87;
    const fig = makePerson({ height: 1.75, sex: 'f' });
    posePerson(fig, 'victory');
    fig.position.set(0, top, 0);
    fig.updateMatrixWorld(true);
    const hand = fig.userData.handR.getWorldPosition(new THREE.Vector3());
    merge.addObject(fig, M.gold);
    disposeMaterials(fig);
    merge.add(M.gold, new THREE.TorusGeometry(0.2, 0.045, 6, 20), hand.x, hand.y + 0.16, hand.z);
    const title = tr(city.city).toUpperCase();
    const tex = plaqueTexture(tools, title, tr('Colonna della Vittoria'));
    plaque(g, tex, 1.3, 0, 1.4, 0.902, 0);
    plaque(g, tex, 1.3, 0, 1.4, -0.902, Math.PI);
    uplights(ctx, 1.6, 4);
    flowerBed(ctx, 1.5, 2.6, (x, z) => Math.max(Math.abs(x), Math.abs(z)) > 1.25);
    hedge(ctx, 2.88);
    return { title: tr('Colonna della Vittoria'), top: top + 2.0, colliders: [{ hx: 1.15, hz: 1.15, y0: 0.45, y1: y0 }, { hx: 0.5, hz: 0.5, y0, y1: top + 1.8 }] };
  },
};

/** Muretto, bordo e prato dell'isola centrale (la fontana ha la sua vasca). */
function islandBed(ctx) {
  const { merge, M } = ctx;
  merge.add(M.stone, new THREE.CylinderGeometry(RB.island, RB.island + 0.04, 0.45, 56, 1, true), 0, 0.225, 0);
  merge.add(M.stone, new THREE.RingGeometry(RB.island - 0.24, RB.island + 0.05, 56), 0, 0.452, 0, 0, -Math.PI / 2);
  merge.add(M.grass, new THREE.CircleGeometry(RB.island - 0.22, 48), 0, 0.44, 0, 0, -Math.PI / 2);
}

/** Segnaletica orizzontale di una rotatoria (coordinate locali, uguale per tutte). */
function paintGeometry() {
  const P = new Paint(PAINT_Y);
  for (const th of ARM_ANGLES) {
    const { a, e } = armAxes(th);
    const at = (s, l) => [a[0] * s + e[0] * l, a[1] * s + e[1] * l];
    // Denti di squalo sulla linea di dare precedenza: punta verso chi arriva
    for (let l = 0.6; l <= 5.45; l += 0.6) {
      const p = at(Math.sqrt(RB.outer * RB.outer - l * l), l);
      const n = [p[0] / RB.outer, p[1] / RB.outer], t = [-n[1], n[0]];
      const b = [p[0] + n[0] * 0.08, p[1] + n[1] * 0.08];
      P.tri([b[0] + t[0] * 0.22, b[1] + t[1] * 0.22], [b[0] - t[0] * 0.22, b[1] - t[1] * 0.22], [b[0] + n[0] * 0.58, b[1] + n[1] * 0.58]);
    }
    // Bordo esterno dell'anello nell'angolo tra questo ingresso e l'uscita del braccio successivo
    P.arc(RB.outer - 0.07, RB.outer + 0.07, th - 0.862, th - 0.733, 3);
    // Triangolo DARE PRECEDENZA sulla corsia d'ingresso (punta verso chi arriva)
    P.tri(at(19.0, 2.8), at(19.0, 4.0), at(21.6, 3.4));
    // Zebratura davanti all'isola spartitraffico: contorno e strisce oblique
    const S0 = 21.9, S1 = RB.reach, W0 = 0.6;
    const hw = (s) => (W0 * (S1 - s)) / (S1 - S0);
    P.strip(at(S0, W0), at(S1, 0), 0.12);
    P.strip(at(S0, -W0), at(S1, 0), 0.12);
    for (let s = S0 + 0.5; s < S1 - 1.2; s += 1.0) P.strip(at(s, -hw(s) + 0.08), at(s + 0.6, hw(s + 0.6) - 0.08), 0.14);
  }
  return P.build();
}

/** Isola spartitraffico: tra l'anello e le strisce (inner) e oltre le strisce, con il muso arrotondato. */
function splitterGeometry(inner) {
  const sh = new THREE.Shape();
  if (inner) {
    sh.moveTo(13.3, -1.05);
    sh.lineTo(13.3, 1.05);
    sh.lineTo(10.5, 1.2);
    sh.absarc(10.5, 0, 1.2, Math.PI / 2, (3 * Math.PI) / 2, false);
    sh.lineTo(13.3, -1.05);
  } else {
    sh.moveTo(16.9, -1.0);
    sh.lineTo(16.9, 1.0);
    sh.lineTo(21.1, 0.5);
    sh.absarc(21.1, 0, 0.5, Math.PI / 2, -Math.PI / 2, true);
    sh.lineTo(16.9, -1.0);
  }
  const geo = new THREE.ExtrudeGeometry(sh, { depth: KERB, bevelEnabled: false, curveSegments: 10 });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/** Segnali verticali: canvas 128 × 128 trasparente fuori dalla sagoma. */
function signTextures(tools) {
  const yieldTex = canvasTexture(tools, 128, 128, (g) => {
    g.fillStyle = '#c8102e';
    g.beginPath(); g.moveTo(4, 10); g.lineTo(124, 10); g.lineTo(64, 120); g.closePath(); g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath(); g.moveTo(24, 22); g.lineTo(104, 22); g.lineTo(64, 96); g.closePath(); g.fill();
  });
  // Rotatoria: disco blu con tre frecce bianche che girano in senso antiorario
  const roundTex = canvasTexture(tools, 128, 128, (g) => {
    g.fillStyle = '#1f4fb0';
    g.beginPath(); g.arc(64, 64, 62, 0, TAU); g.fill();
    g.strokeStyle = g.fillStyle = '#ffffff';
    g.lineWidth = 11;
    for (let k = 0; k < 3; k++) {
      const a0 = -Math.PI / 2 + (k * TAU) / 3 + 0.95, a1 = a0 - 1.25;
      g.beginPath(); g.arc(64, 64, 34, a0, a1, true); g.stroke();
      const px = 64 + Math.cos(a1) * 34, py = 64 + Math.sin(a1) * 34;
      const tx = Math.sin(a1), ty = -Math.cos(a1), nx = Math.cos(a1), ny = Math.sin(a1);
      g.beginPath();
      g.moveTo(px + tx * 15, py + ty * 15);
      g.lineTo(px + nx * 13 - tx * 2, py + ny * 13 - ty * 2);
      g.lineTo(px - nx * 13 - tx * 2, py - ny * 13 - ty * 2);
      g.closePath(); g.fill();
    }
  });
  // Passaggio obbligatorio a destra: freccia bianca in basso a destra
  const keepTex = canvasTexture(tools, 128, 128, (g) => {
    g.fillStyle = '#1f4fb0';
    g.beginPath(); g.arc(64, 64, 62, 0, TAU); g.fill();
    g.save();
    g.translate(64, 64);
    g.rotate(-Math.PI / 4);
    g.fillStyle = '#ffffff';
    g.fillRect(-7, -36, 14, 50);
    g.beginPath(); g.moveTo(0, 40); g.lineTo(-22, 10); g.lineTo(22, 10); g.closePath(); g.fill();
    g.restore();
  });
  return { yieldTex, roundTex, keepTex };
}

function signs(world, root, M, tools, spots) {
  const posts = [], plates = [], keeps = [];
  for (const c of spots) {
    for (const th of ARM_ANGLES) {
      const { a, e } = armAxes(th);
      const face = Math.atan2(a[0], a[1]); // il cartello guarda chi arriva lungo il braccio
      // DARE PRECEDENZA + ROTATORIA sul marciapiede a destra di chi entra, accanto alla linea
      const x = c.x + a[0] * 9.9 + e[0] * 7.6, z = c.z + a[1] * 9.9 + e[1] * 7.6;
      posts.push([x, KERB, z, face, 2.6]);
      plates.push([x, KERB, z, face]);
      world.addStaticBox(x, KERB + 1.3, z, 0.06, 1.3, 0.06);
      // Passaggio obbligatorio a destra sul muso dell'isola spartitraffico
      const kx = c.x + a[0] * 20.9, kz = c.z + a[1] * 20.9;
      posts.push([kx, KERB, kz, face, 1.25]);
      keeps.push([kx, KERB, kz, face]);
      world.addStaticBox(kx, KERB + 0.62, kz, 0.06, 0.62, 0.06);
    }
  }
  const { yieldTex, roundTex, keepTex } = signTextures(tools);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const yAxis = new THREE.Vector3(0, 1, 0);
  const inst = (geo, mat, list, shadow = false) => {
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach(([x, y, z, rot, h = 1], i) => {
      q.setFromAxisAngle(yAxis, rot);
      m4.compose(p.set(x, y, z), q, s.set(1, geo === poleGeo ? h : 1, 1));
      im.setMatrixAt(i, m4);
    });
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = shadow;
    im.computeBoundingSphere();
    root.add(im);
    return im;
  };
  const poleGeo = new THREE.CylinderGeometry(0.04, 0.04, 1, 8);
  poleGeo.translate(0, 0.5, 0);
  inst(poleGeo, M.pole, posts, true);
  const plateMat = (map) => new THREE.MeshStandardMaterial({ map, transparent: true, alphaTest: 0.5, roughness: 0.5 });
  const tri = new THREE.PlaneGeometry(0.9, 0.9);
  tri.translate(0, 2.25, 0.05);
  inst(tri, plateMat(yieldTex), plates);
  const disk = new THREE.CircleGeometry(0.3, 28);
  disk.translate(0, 1.6, 0.05);
  inst(disk, plateMat(roundTex), plates);
  const keep = new THREE.CircleGeometry(0.27, 28);
  keep.translate(0, 1.0, 0.05);
  inst(keep, plateMat(keepTex), keeps);
  // Retro grigio dei cartelli
  const triBack = new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.42, 0.38), new THREE.Vector2(0, -0.39), new THREE.Vector2(0.42, 0.38)]));
  triBack.rotateY(Math.PI);
  triBack.translate(0, 2.25, 0.04);
  inst(triBack, M.back, plates);
  const diskBack = new THREE.CircleGeometry(0.3, 28);
  diskBack.rotateY(Math.PI);
  diskBack.translate(0, 1.6, 0.04);
  inst(diskBack, M.back, plates);
  const keepBack = new THREE.CircleGeometry(0.27, 28);
  keepBack.rotateY(Math.PI);
  keepBack.translate(0, 1.0, 0.04);
  inst(keepBack, M.back, keeps);
}

/**
 * @param {object} world  mondo della città (root, addStaticBox, lampPoints, mapData, city, seed, lampHeadMat)
 * @param {object} tools  makeCanvas, seededRandom
 * @param {Array<{i:number,j:number,x:number,z:number}>} spots  centri delle rotatorie (ROUNDABOUT_SPOTS di world.js)
 */
export function buildRoundabouts(world, tools, spots) {
  const city = world.city;
  const style = CITY_STYLE[city.id] || {};
  const warm = !!style.warm;
  const rng = tools.seededRandom(((world.seed || 1) ^ 0x40b0a7) >>> 0);
  let hash = 7;
  for (const ch of city.id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  // La prima rotatoria (sul viale della piazza) ha sempre il monumento; le altre opere cambiano ordine per città
  const others = ['fountain', 'sculpture', 'statue', 'column'];
  const kinds = spots.map((_, n) => (n === 0 ? 'monument' : others[(n - 1 + hash) % others.length]));
  const M = materials(world, tools, warm);
  const root = new THREE.Group();
  root.name = 'roundabouts';
  world.root.add(root);
  if (!world.mapData.roundabouts) world.mapData.roundabouts = [];
  const updaters = [];
  const flowers = [];
  const list = [];
  const oct = RB.island * Math.cos(Math.PI / 8); // ottagono di due box ruotati di 45°: vertici sul cerchio dell'isola
  spots.forEach((c, n) => {
    const kind = kinds[n];
    const g = new THREE.Group();
    g.position.set(c.x, 0, c.z);
    root.add(g);
    const merge = new Merge();
    const ctx = { world, tools, city, style, M, merge, g, updaters, flowers, rng, c, variant: (hash >>> 3) % 3 };
    const islandH = kind === 'fountain' ? 0.55 : 0.45;
    if (kind !== 'fountain') islandBed(ctx);
    const piece = PIECES[kind](ctx);
    merge.build(g);
    for (const rot of [0, Math.PI / 4]) world.addStaticBox(c.x, islandH / 2, c.z, oct, islandH / 2, oct, rot);
    for (const b of piece.colliders) world.addStaticBox(c.x + (b.x || 0), (b.y0 + b.y1) / 2, c.z + (b.z || 0), b.hx, (b.y1 - b.y0) / 2, b.hz);
    // Di notte un lampione "virtuale" sopra l'isola illumina l'opera quando sei vicino (luci a numero costante)
    world.lampPoints.push(new THREE.Vector3(c.x, Math.min(10, piece.top + 1.5), c.z));
    world.mapData.roundabouts.push({ x: c.x, z: c.z, r: RB.island, ring: RB.outer });
    list.push({ i: c.i, j: c.j, x: c.x, z: c.z, kind, title: piece.title });
  });
  // Anelli sormontabili in cubetti (una sola mesh istanziata)
  const apronGeo = new THREE.RingGeometry(RB.island + 0.02, RB.apron, 64, 1);
  apronGeo.rotateX(-Math.PI / 2);
  const aprons = new THREE.InstancedMesh(apronGeo, M.apron, spots.length);
  const m4 = new THREE.Matrix4();
  spots.forEach((c, i) => aprons.setMatrixAt(i, m4.makeTranslation(c.x, 0.016, c.z)));
  aprons.receiveShadow = true;
  aprons.computeBoundingSphere();
  root.add(aprons);
  // Segnaletica orizzontale
  const paint = new THREE.InstancedMesh(paintGeometry(), M.paint, spots.length);
  spots.forEach((c, i) => paint.setMatrixAt(i, m4.makeTranslation(c.x, 0, c.z)));
  paint.receiveShadow = true;
  paint.computeBoundingSphere();
  root.add(paint);
  // Isole spartitraffico rialzate (cordolo + pavimentazione) con le loro collisioni
  const q = new THREE.Quaternion(), yAxis = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  for (const inner of [true, false]) {
    const im = new THREE.InstancedMesh(splitterGeometry(inner), [M.pave, M.curb], spots.length * 4);
    let k = 0;
    for (const c of spots) {
      for (const th of ARM_ANGLES) {
        q.setFromAxisAngle(yAxis, -th);
        im.setMatrixAt(k++, m4.compose(p.set(c.x, 0, c.z), q, one));
      }
    }
    im.castShadow = im.receiveShadow = true;
    im.computeBoundingSphere();
    root.add(im);
  }
  for (const c of spots) {
    for (const th of ARM_ANGLES) {
      const { a } = armAxes(th);
      const box = (s0, s1, hw) => {
        const sc = (s0 + s1) / 2, hs = (s1 - s0) / 2;
        world.addStaticBox(c.x + a[0] * sc, KERB / 2, c.z + a[1] * sc, a[0] ? hs : hw, KERB / 2, a[0] ? hw : hs);
      };
      box(9.3, 13.3, 1.1);
      box(16.9, 19.4, 0.92);
      box(19.4, 21.6, 0.6);
    }
  }
  signs(world, root, M, tools, spots);
  // Fiori delle aiuole (una sola mesh istanziata)
  if (flowers.length) {
    const fl = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.08, 0), new THREE.MeshStandardMaterial({ roughness: 0.6, flatShading: true }), flowers.length);
    const col = new THREE.Color(), sc = new THREE.Vector3();
    flowers.forEach(([x, y, z, color, size], i) => {
      fl.setMatrixAt(i, m4.compose(p.set(x, y, z), q.identity(), sc.set(size, size * 0.7, size)));
      fl.setColorAt(i, col.set(color));
    });
    fl.instanceMatrix.needsUpdate = true;
    if (fl.instanceColor) fl.instanceColor.needsUpdate = true;
    fl.computeBoundingSphere();
    root.add(fl);
  }
  return {
    list,
    update(t) {
      for (const u of updaters) u(t);
    },
  };
}
