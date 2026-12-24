// Auto di pattuglia di Polizia e Carabinieri: livrea a tutta carrozzeria, barra dei lampeggianti a LED, lampi nella
// calandra, targhe di servizio e chiarore blu sull'asfalto.
// - La livrea è un solo atlante su canvas (fianchi, vista dall'alto, muso e coda) usato come `map` della vernice a due
//   strati dell'auto (MeshPhysicalMaterial con trasparente lucido): cielo, palazzi e lampioni ci si riflettono sopra
//   grazie all'environment map della scena. Le UV si calcolano triangolo per triangolo dalla posizione sull'auto, quindi
//   la grafica segue la forma dei pannelli e resta al suo posto anche con le ammaccature.
// - I lampeggianti sono blu a doppia fila: due gruppi di LED che si alternano, con emissione oltre il bianco (di sera il
//   bloom li fa brillare) e un alone additivo per i preset senza bloom. Nessuna luce aggiunta alla scena.
// - Grafica di fantasia: nessuno stemma, numero o contrassegno reale.
// Questo file è importato da vehicle.js: non deve importare characters.js né moduli che lo importano (l'equipaggio a
// bordo e le divise sono in officers.js).
// Coordinate dell'auto (carbody.js): muso verso +Z, sinistra = +X, suolo a y = 0.
import * as THREE from 'three';
import { DetailBatch, mergeGeometries } from './carbody.js';
import { canvasTexture, pbrDetail } from './pbrtex.js';
import { MOBILE } from './settings.js';

/** Quanto è buio (0 giorno – 1 notte): lo aggiorna il gioco, regola gli aloni blu di tutte le pattuglie. */
export const BEACON = { night: 0 };

/** Le due forze: modello del mezzo (items.js), nome, sigla sulla targa. */
export const FORCES = {
  polizia: { id: 'polizia', model: 'polizia', name: 'Polizia', label: 'POLIZIA', plate: 'POLIZIA', car: 'Volante della Polizia', officer: 'Agente' },
  carabinieri: { id: 'carabinieri', model: 'carabinieri', name: 'Carabinieri', label: 'CARABINIERI', plate: 'CC', car: 'Gazzella dei Carabinieri', officer: 'Carabiniere' },
};

/** Forza a cui appartiene un modello di veicolo (null se non è un mezzo di pattuglia). */
export const forceOf = (model) => (FORCES[model] ? model : null);

/* =====================================================================
   Atlante della livrea
   ===================================================================== */
const PX = 360; // pixel per metro sull'atlante da 2048
const LEN = 5.2; // lunghezza coperta (m)
const Y0 = 0.15; // quota più bassa dei fianchi
const HS = 1.5; // altezza coperta dei fianchi
const WT = 1.95; // larghezza coperta dall'alto
const HF = 0.7; // altezza coperta di muso e coda
const TOP = HS * 2; // prima riga della vista dall'alto
const END = HS * 2 + WT; // prima riga di muso e coda
const SIZE = 2048;
const FONT = '"Arial Black", "Helvetica Neue", Arial, sans-serif';

const clamp = THREE.MathUtils.clamp;

/** Punto dell'atlante (pixel su 2048) per un punto dell'auto visto da un lato: 'L' | 'R' | 'T' | 'F' | 'B'. */
function atlasPoint(face, x, y, z, out) {
  const e = 1.5; // mezzo pixel di margine tra una vista e l'altra
  if (face === 'L' || face === 'R') {
    out[0] = clamp(face === 'L' ? LEN / 2 - z : z + LEN / 2, 0, LEN) * PX;
    out[1] = clamp((Y0 + HS - y) * PX, e, HS * PX - e) + (face === 'R' ? HS * PX : 0);
  } else if (face === 'T') {
    out[0] = clamp(z + LEN / 2, 0, LEN) * PX;
    out[1] = TOP * PX + clamp((WT / 2 - x) * PX, e, WT * PX - e);
  } else {
    out[0] = (face === 'F' ? 0 : WT * PX + 40) + clamp((face === 'F' ? x : -x) + WT / 2, 0, WT) * PX;
    out[1] = END * PX + clamp((Y0 + HF - y) * PX, e, HF * PX - e);
  }
  return out;
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3();
const _uv = [0, 0];

/** Assegna a ogni triangolo di un pannello verniciato la zona giusta dell'atlante (dalla sua normale e posizione). */
function liveryUV(mesh, toCar) {
  const g = mesh.geometry, p = g.attributes.position, idx = g.index;
  const uv = new Float32Array(p.count * 2);
  const n = idx ? idx.count : p.count;
  const at = (i, v) => v.fromBufferAttribute(p, idx ? idx.getX(i) : i).applyMatrix4(toCar);
  for (let i = 0; i + 2 < n; i += 3) {
    at(i, _a); at(i + 1, _b); at(i + 2, _c);
    _n.subVectors(_b, _a).cross(_uvEdge.subVectors(_c, _a)).normalize();
    const ax = Math.abs(_n.x), az = Math.abs(_n.z);
    const face = ax > 0.55 ? (_n.x > 0 ? 'L' : 'R') : az > 0.75 ? (_n.z > 0 ? 'F' : 'B') : 'T';
    for (const [k, v] of [[0, _a], [1, _b], [2, _c]]) {
      atlasPoint(face, v.x, v.y, v.z, _uv);
      const j = (idx ? idx.getX(i + k) : i + k) * 2;
      uv[j] = _uv[0] / SIZE;
      uv[j + 1] = 1 - _uv[1] / SIZE;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
const _uvEdge = new THREE.Vector3();

/** Pennello sull'atlante in metri: forme e scritte si danno nelle coordinate dell'auto. */
class Painter {
  constructor(g) {
    this.g = g;
  }

  /** Poligono di punti [z, y] su un fianco (o su tutti e due). */
  side(points, color, faces = ['L', 'R']) {
    for (const f of faces) this.poly(points.map(([z, y]) => atlasPoint(f, 0, y, z, [0, 0])), color);
  }

  /** Poligono di punti [x, z] visto dall'alto. */
  top(points, color) {
    this.poly(points.map(([x, z]) => atlasPoint('T', x, 0, z, [0, 0])), color);
  }

  /** Poligono di punti [x, y] sul muso ('F') o sulla coda ('B'). */
  end(face, points, color) {
    this.poly(points.map(([x, y]) => atlasPoint(face, x, y, 0, [0, 0])), color);
  }

  poly(pts, color) {
    const g = this.g;
    g.fillStyle = color;
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fill();
  }

  /** Scritta larga `w` e alta `h` metri con il centro in (px, py) dell'atlante, ruotata di `rot`. */
  text(str, px, py, w, h, color, { rot = 0, italic = false, weight = 900, stroke = null } = {}) {
    const g = this.g;
    g.save();
    g.translate(px, py);
    g.rotate(rot);
    g.font = `${italic ? 'italic ' : ''}${weight} 200px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    const m = g.measureText(str), up = m.actualBoundingBoxAscent || 145, wide = m.width || 200;
    g.scale((w * PX) / wide, (h * PX) / up);
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = 16; g.lineJoin = 'round'; g.strokeText(str, 0, up / 2); }
    g.fillStyle = color;
    g.fillText(str, 0, up / 2);
    g.restore();
  }

  sideText(str, z, y, w, h, color, opt) {
    for (const f of ['L', 'R']) { const [px, py] = atlasPoint(f, 0, y, z, [0, 0]); this.text(str, px, py, w, h, color, opt); }
  }

  /** Scritta sul cofano o sul tetto: si legge stando davanti all'auto ('front') o dietro ('rear'). */
  topText(str, z, w, h, color, from = 'front') {
    const [px, py] = atlasPoint('T', 0, 0, z, [0, 0]);
    this.text(str, px, py, w, h, color, { rot: from === 'front' ? -Math.PI / 2 : Math.PI / 2 });
  }

  endText(face, str, y, w, h, color) {
    const [px, py] = atlasPoint(face, 0, y, 0, [0, 0]);
    this.text(str, px, py, w, h, color);
  }

  /** Distintivo di fantasia sui parafanghi: stella a cinque punte (Polizia) o fiamma (Carabinieri) in un tondo. */
  badge(kind, z, y, r, ring, fill, ink) {
    const g = this.g;
    for (const f of ['L', 'R']) {
      const [px, py] = atlasPoint(f, 0, y, z, [0, 0]);
      g.save();
      g.translate(px, py);
      g.scale(r * PX, r * PX);
      g.fillStyle = ring; g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill();
      g.fillStyle = fill; g.beginPath(); g.arc(0, 0, 0.84, 0, Math.PI * 2); g.fill();
      g.fillStyle = ink;
      g.beginPath();
      if (kind === 'star') {
        for (let i = 0; i < 10; i++) {
          const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? 0.27 : 0.68;
          g.lineTo(Math.cos(a) * q, Math.sin(a) * q);
        }
      } else {
        g.moveTo(0, -0.72);
        g.bezierCurveTo(0.1, -0.36, 0.5, -0.24, 0.4, 0.18);
        g.bezierCurveTo(0.34, 0.5, 0.12, 0.6, 0, 0.62);
        g.bezierCurveTo(-0.12, 0.6, -0.36, 0.48, -0.4, 0.16);
        g.bezierCurveTo(-0.44, -0.1, -0.2, -0.16, -0.18, -0.36);
        g.bezierCurveTo(-0.06, -0.22, 0.02, -0.4, 0, -0.72);
      }
      g.closePath();
      g.fill();
      g.restore();
    }
  }
}

/** Azzurro con la fascia bianca che si apre verso la coda, tetto e cofano bianchi. */
function paintPolizia(P, o) {
  const { k, r, front, rear, wb, archR, cz0, cz1, roofF, roofR, gFront, gRear, W } = o;
  const door = 2 * (wb - archR) - 0.14, over = r + archR + 0.1; // spazio tra le ruote e quota sopra il passaruota
  const BLUE = '#1465b4', DEEP = '#0f4f92', WHITE = '#f3f6f8', RED = '#8c1f3f';
  P.g.fillStyle = BLUE;
  P.g.fillRect(0, 0, SIZE, SIZE);
  // Fascia bianca: sottile sul parafango anteriore, piena sulle portiere e sulla coda
  P.side([[front + 0.1, 0.66 * k], [cz1 + 0.05, 0.745 * k], [cz0, 0.84 * k], [rear - 0.1, 0.94 * k], [rear - 0.1, 0.545 * k], [cz0, 0.47 * k], [cz1 - 0.05, 0.505 * k], [front + 0.1, 0.63 * k]], WHITE);
  // Filetto cremisi e filetto bianco sotto la fascia
  P.side([[wb - archR + 0.02, 0.475 * k], [-wb + archR - 0.02, 0.432 * k], [-wb + archR - 0.02, 0.404 * k], [wb - archR + 0.02, 0.452 * k]], RED);
  P.side([[wb - archR + 0.02, 0.43 * k], [-wb + archR - 0.02, 0.378 * k], [-wb + archR - 0.02, 0.33 * k], [wb - archR + 0.02, 0.4 * k]], WHITE);
  P.sideText('POLIZIA', 0, 0.632 * k, Math.min(1.66, door), 0.205 * k, DEEP);
  P.sideText('112', -wb, over, 0.3, 0.1, DEEP);
  P.badge('star', wb, over + 0.015, 0.1, '#d9b45a', DEEP, WHITE);
  // Dall'alto: cofano con il cuneo bianco, tetto bianco con la sigla dell'equipaggio, baule con la scritta
  const hw = W / 2;
  P.top([[-hw * 0.62, gFront + 0.12], [hw * 0.62, gFront + 0.12], [hw * 0.4, front + 0.1], [-hw * 0.4, front + 0.1]], WHITE);
  P.topText('POLIZIA', (gFront + front) / 2 + 0.06, 0.92, 0.2, DEEP, 'front');
  P.top([[-hw, roofR - 0.25], [hw, roofR - 0.25], [hw, roofF + 0.2], [-hw, roofF + 0.2]], WHITE);
  P.topText('P 27', (roofF + roofR) / 2 - 0.35, 1.0, 0.34, DEEP, 'rear');
  P.top([[-hw * 0.7, gRear - 0.06], [hw * 0.7, gRear - 0.06], [hw * 0.7, rear - 0.2], [-hw * 0.7, rear - 0.2]], WHITE);
  P.topText('POLIZIA', (gRear + rear) / 2 - 0.03, 0.9, 0.17, DEEP, 'rear');
  P.end('B', [[-hw, 0.94 * k], [hw, 0.94 * k], [hw, 0.545 * k], [-hw, 0.545 * k]], WHITE);
  P.endText('B', 'POLIZIA', 0.6 * k, 0.74, 0.115 * k, DEEP);
}

/** Blu notte con il tetto bianco e la saetta rossa lungo la fiancata. */
function paintCarabinieri(P, o) {
  const { k, r, front, rear, wb, archR, cz1, roofF, roofR, gFront, gRear, W, roofY } = o;
  const door = 2 * (wb - archR) - 0.14, over = r + archR + 0.1;
  const NAVY = '#0c1d40', RED = '#d3131b', WHITE = '#f4f6f7';
  P.g.fillStyle = NAVY;
  P.g.fillRect(0, 0, SIZE, SIZE);
  // Saetta: due tratti sfalsati uniti da uno zig-zag dietro la ruota anteriore, con il filetto bianco sopra e sotto
  const zk = cz1 - 0.42, step = 0.085 * k, th = 0.062 * k;
  const bolt = (dy0, dy1) => [
    [front + 0.1, 0.71 * k + dy1], [zk - 0.12, 0.765 * k + dy1], [zk + 0.02, 0.765 * k + step + dy1], [rear - 0.1, 0.8 * k + step + dy1],
    [rear - 0.1, 0.8 * k + step + dy0], [zk + 0.16, 0.765 * k + step + dy0], [zk + 0.02, 0.765 * k + dy0], [front + 0.1, 0.71 * k + dy0],
  ];
  P.side(bolt(-0.02 * k, th + 0.02 * k), WHITE);
  P.side(bolt(0, th), RED);
  P.sideText('CARABINIERI', 0, 0.6 * k, Math.min(1.95, door), 0.155 * k, WHITE);
  P.side([[wb - archR + 0.02, 0.42 * k], [-wb + archR - 0.02, 0.42 * k], [-wb + archR - 0.02, 0.395 * k], [wb - archR + 0.02, 0.395 * k]], WHITE);
  P.sideText('112', -wb, over, 0.32, 0.105, WHITE);
  P.badge('flame', wb, over + 0.01, 0.1, WHITE, RED, '#ffe9c9');
  // Il bordo del tetto prende la prima riga della vista di lato
  for (const f of ['L', 'R']) {
    const [, py] = atlasPoint(f, 0, 9, 0, [0, 0]);
    P.g.fillStyle = roofY > Y0 + HS ? WHITE : NAVY;
    P.g.fillRect(0, py - 2, SIZE, 4);
  }
  const hw = W / 2;
  P.top([[-hw, roofR - 0.25], [hw, roofR - 0.25], [hw, roofF + 0.2], [-hw, roofF + 0.2]], WHITE);
  P.topText('CC 112', (roofF + roofR) / 2 - 0.35, 1.2, 0.3, NAVY, 'rear');
  // Cofano: scritta e due frecce rosse ai lati
  P.topText('CARABINIERI', (gFront + front) / 2 + 0.04, 1.12, 0.17, WHITE, 'front');
  for (const s of [-1, 1]) P.top([[s * hw * 0.98, gFront + 0.1], [s * hw * 0.86, gFront + 0.1], [s * hw * 0.62, front + 0.1], [s * hw * 0.74, front + 0.1]], RED);
  P.end('B', [[-hw, 0.8 * k + step + th], [hw, 0.8 * k + step + th], [hw, 0.8 * k + step], [-hw, 0.8 * k + step]], RED);
  P.endText('B', 'CARABINIERI', 0.585 * k, 0.86, 0.1 * k, WHITE);
}

/** Texture della livrea di una forza per la forma di quell'auto (una sola volta per tutti i mezzi uguali). */
function liveryTexture(force, layout, kind) {
  const g = pbrDetail();
  const size = MOBILE || !g.bump ? SIZE / 2 : SIZE;
  const t = canvasTexture(`livrea|${force}|${kind}|${size}`, size, (c) => {
    c.scale(size / SIZE, size / SIZE);
    (force === 'carabinieri' ? paintCarabinieri : paintPolizia)(new Painter(c), layout);
  }, { srgb: true });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  if (t.anisotropy !== g.aniso) { t.anisotropy = g.aniso; t.needsUpdate = true; }
  return t;
}

/** Targa di servizio: sigla rossa e numero nero su fondo bianco. */
function plateTexture(force, n) {
  return canvasTexture(`targa-servizio|${force}|${n}`, 256, (g, w, h) => {
    g.fillStyle = '#f4f4ef'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#9aa0a6'; g.lineWidth = 3; g.strokeRect(2, 2, w - 4, h - 4);
    g.textBaseline = 'middle'; g.textAlign = 'left';
    const tag = FORCES[force].plate;
    g.fillStyle = '#c8161d'; g.font = `700 ${tag.length > 3 ? 27 : 40}px Arial, sans-serif`;
    g.fillText(tag, 14, h / 2 + 2);
    const x = 14 + g.measureText(tag).width + 12;
    g.fillStyle = '#14161a'; g.font = '700 38px Arial, sans-serif';
    g.fillText(`${'BDFHK'[n % 5]}${2400 + n * 137}`, x, h / 2 + 2);
  }, { srgb: true, w: 256, h: 61 });
}

/* =====================================================================
   Lampeggianti
   ===================================================================== */
/** Moduli LED della lente: sotto le file di LED, sopra il chiarore uniforme della calotta. */
const ledColor = () => canvasTexture('led-blu', 128, (g, w, h) => {
  g.fillStyle = '#0a1e7a'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#05103f';
  for (let i = 0; i < 2; i++) g.fillRect(i * 64 + 4, h / 2 + 8, 56, h / 2 - 16);
  g.fillStyle = '#7f93d8';
  for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) { g.beginPath(); g.arc(i * 64 + 14 + j * 18, h * 0.75, 5, 0, Math.PI * 2); g.fill(); }
}, { srgb: true });
const ledGlow = () => canvasTexture('led-blu-luce', 128, (g, w, h) => {
  g.fillStyle = '#3b3b3b'; g.fillRect(0, 0, w, h / 2);
  g.fillStyle = '#2a2a2a'; g.fillRect(0, h / 2, w, h / 2);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) {
    const x = i * 64 + 14 + j * 18, r = g.createRadialGradient(x, h * 0.75, 1, x, h * 0.75, 15);
    r.addColorStop(0, '#ffffff'); r.addColorStop(0.4, '#c8c8c8'); r.addColorStop(1, 'rgba(60,60,60,0)');
    g.fillStyle = r; g.fillRect(x - 16, h / 2, 32, h / 2);
  }
}, { srgb: true });
const haloTex = () => canvasTexture('alone-blu', 128, (g, w, h) => {
  const r = g.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2);
  r.addColorStop(0, 'rgba(190,215,255,1)'); r.addColorStop(0.16, 'rgba(90,140,255,0.55)'); r.addColorStop(0.5, 'rgba(30,70,255,0.13)'); r.addColorStop(1, 'rgba(0,20,120,0)');
  g.fillStyle = r; g.fillRect(0, 0, w, h);
}, { srgb: true });

/** Settore della barra (vista dall'alto: x lungo la barra, z la profondità), con gli angoli esterni arrotondati. */
function barSegment(x0, x1, depth, height, round) {
  const s = new THREE.Shape(), hz = depth / 2, r = round;
  if (r > 0) { // estremità destra arrotondata
    s.moveTo(x0, -hz); s.lineTo(x1 - r, -hz); s.quadraticCurveTo(x1, -hz, x1, -hz + r); s.lineTo(x1, hz - r); s.quadraticCurveTo(x1, hz, x1 - r, hz); s.lineTo(x0, hz);
  } else { s.moveTo(x0, -hz); s.lineTo(x1, -hz); s.lineTo(x1, hz); s.lineTo(x0, hz); }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: height - 0.016, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2, curveSegments: 5 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0.008, 0);
  return g;
}

/** UV della lente: fianchi con le file di LED (un modulo ogni 13 cm), calotta con il chiarore uniforme. */
function ledUV(geo) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = new Float32Array(p.count * 2);
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox;
  for (let i = 0; i < p.count; i++) {
    const up = Math.abs(n.getY(i)) > 0.6;
    const along = Math.abs(n.getZ(i)) >= Math.abs(n.getX(i)) ? p.getX(i) : p.getZ(i);
    uv[i * 2] = along / 0.13;
    uv[i * 2 + 1] = up ? 0.75 : 0.5 * ((p.getY(i) - min.y) / Math.max(1e-4, max.y - min.y));
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/** Unisce più geometrie con le loro UV (mergeGeometries di carbody.js tiene solo posizioni e normali). */
function mergeUV(geos) {
  let n = 0;
  for (const g of geos) n += g.attributes.position.count;
  const uv = new Float32Array(n * 2);
  let o = 0;
  for (const g of geos) { uv.set(g.attributes.uv.array.subarray(0, g.attributes.position.count * 2), o); o += g.attributes.position.count * 2; }
  const out = mergeGeometries(geos);
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

const GLOW_R = 7.5; // raggio del chiarore blu sull'asfalto (m)
/** Chiarore dei lampeggianti a terra: due macchie blu ai lati dell'auto (sfumate, additive). */
function groundGlow() {
  const m = new THREE.ShaderMaterial({
    uniforms: { uA: { value: 0 }, uB: { value: 0 } },
    vertexShader: 'varying vec2 vP; void main() { vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uA; uniform float uB; varying vec2 vP;
      void main() {
        float r = length(vP);
        float edge = smoothstep(1.0, 0.15, r);
        float a = exp(-dot(vP - vec2(0.24, 0.0), vP - vec2(0.24, 0.0)) * 5.0) * uA;
        float b = exp(-dot(vP + vec2(0.24, 0.0), vP + vec2(0.24, 0.0)) * 5.0) * uB;
        gl_FragColor = vec4(vec3(0.06, 0.2, 1.0) * (a + b) * edge, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(GLOW_R * 2, GLOW_R * 2).rotateX(-Math.PI / 2), m);
  mesh.position.y = 0.05;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.userData.noDeform = true;
  mesh.visible = false;
  return mesh;
}

const FAST = 0.92; // inseguimento e alt: periodo dei due gruppi di tre lampi
const SLOW = 1.5; // posto di blocco fermo: alternanza lenta

/** Livello (0-1) di un gruppo di LED all'istante t: tre lampi secchi (veloce) o un'accensione morbida (lento). */
function flash(t, slow) {
  if (slow) return Math.pow(Math.max(0, Math.sin((t / SLOW) * Math.PI * 2)), 0.35);
  const u = ((t % FAST) + FAST) % FAST;
  return u < FAST / 2 && u % 0.15 < 0.08 ? 1 : 0;
}

/**
 * Barra a LED blu e lampi nella calandra di un'auto. update(dt, acceso): cambia solo emissione e aloni.
 * slow = true: lampeggio lento da posto di blocco.
 */
export class LightBar {
  constructor(vehicle) {
    const o = vehicle.layout, host = vehicle.cabin, k = o.k;
    this.t = Math.random() * 2;
    this.a = 0;
    this.b = 0;
    this.slow = false;
    this.lit = false;
    const lens = () => new THREE.MeshStandardMaterial({ map: ledColor(), emissiveMap: ledGlow(), emissive: 0x2456ff, emissiveIntensity: 0, roughness: 0.07, metalness: 0.05, envMapIntensity: 1.5 });
    this.matA = lens();
    this.matB = lens();
    const y = o.roofY + 0.055, z = o.roofF - Math.min(0.42, (o.roofF - o.roofR) * 0.34);
    const inner = 0.17, outer = 0.6, depth = 0.27, hgt = 0.088;
    // Lenti (sinistra = +X) e lampi nella calandra e nel lunotto, uniti per lato
    const grille = (s) => [
      ledUV(new THREE.BoxGeometry(0.12, 0.035, 0.02)).translate(s * o.W * 0.15, 0.55 * k, o.front + 0.088),
      ledUV(new THREE.BoxGeometry(0.2, 0.03, 0.02)).translate(s * 0.34, o.glassBase + 0.05, o.gRear + 0.05),
    ];
    const side = (s) => {
      const g = ledUV(barSegment(inner, outer, depth, hgt, 0.1));
      if (s < 0) { g.scale(-1, 1, 1); flipWinding(g); }
      return g.translate(0, y, z);
    };
    for (const [s, mat] of [[1, this.matA], [-1, this.matB]]) {
      const m = new THREE.Mesh(mergeUV([side(s), ...grille(s)]), mat);
      m.castShadow = true;
      m.userData.noDeform = true;
      host.add(m);
    }
    // Telaio nero, modulo centrale, piedini e antenne
    const D = new DetailBatch();
    const black = new THREE.MeshStandardMaterial({ color: 0x0d0e11, roughness: 0.42, metalness: 0.15 });
    D.add(black, new THREE.BoxGeometry(outer * 2 - 0.1, 0.022, depth - 0.04), 0, y - 0.008, z);
    D.add(black, barSegment(-inner + 0.008, inner - 0.008, depth, hgt - 0.006, 0), 0, y, z);
    for (const s of [-1, 1]) {
      D.add(black, new THREE.BoxGeometry(0.07, 0.05, depth * 0.7), s * 0.46, y - 0.03, z);
      D.add(black, new THREE.CylinderGeometry(0.003, 0.006, 0.62, 6), s * 0.28, o.roofY + 0.31, o.roofR + 0.12, -0.18, 0, s * -0.05);
      D.add(black, new THREE.CylinderGeometry(0.018, 0.024, 0.03, 10), s * 0.28, o.roofY + 0.025, o.roofR + 0.16);
    }
    D.build(host, { noDeform: true });
    // Aloni: visibili anche da lontano e senza bloom
    this.halos = [1, -1].map((s) => {
      const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex(), color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      h.position.set(s * 0.4, y + 0.05, z);
      h.visible = false;
      h.userData.noDeform = true;
      host.add(h);
      return h;
    });
    this.glow = groundGlow();
    vehicle.mesh.add(this.glow);
  }

  update(dt, on) {
    if (!on && !this.lit) return;
    this.t += dt;
    const night = BEACON.night;
    const wantA = on ? flash(this.t, this.slow) : 0, wantB = on ? flash(this.t + (this.slow ? SLOW : FAST) / 2, this.slow) : 0;
    // Accensione immediata, spegnimento in pochi centesimi (persistenza dei LED)
    const fall = dt > 0 ? Math.exp(-dt * 26) : 1;
    this.a = Math.max(wantA, this.a * fall);
    this.b = Math.max(wantB, this.b * fall);
    this.lit = on || this.a > 0.01 || this.b > 0.01;
    if (!this.lit) { this.a = 0; this.b = 0; }
    const power = 8 + 6 * night;
    this.matA.emissiveIntensity = this.a * power;
    this.matB.emissiveIntensity = this.b * power;
    const ho = 0.35 + 0.65 * night, size = 1.2 + 2.2 * night;
    [this.a, this.b].forEach((v, i) => {
      const h = this.halos[i];
      h.visible = v > 0.02;
      h.material.opacity = v * ho;
      h.scale.setScalar(size * (0.8 + 0.2 * v));
    });
    const g = 0.02 + night * 0.26;
    this.glow.visible = this.lit && night > 0.12 && (this.a > 0.02 || this.b > 0.02);
    this.glow.material.uniforms.uA.value = this.a * g;
    this.glow.material.uniforms.uB.value = this.b * g;
  }
}

/** Inverte il verso dei triangoli di una geometria specchiata. */
function flipWinding(g) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i + 2 < p.count; i += 3) {
    for (const at of [p, n, uv]) {
      const s = at.itemSize, a = at.array, i1 = (i + 1) * s, i2 = (i + 2) * s;
      for (let k = 0; k < s; k++) { const t = a[i1 + k]; a[i1 + k] = a[i2 + k]; a[i2 + k] = t; }
    }
  }
}

/**
 * Trasforma un'auto in una pattuglia: livrea sulla vernice, targhe di servizio, barra dei lampeggianti. Ritorna la
 * LightBar (Vehicle.sync la aggiorna con sirenOn). Con una carrozzeria da file (.glb) restano barra e aloni.
 */
export function dressPatrol(vehicle, force) {
  const { layout, cabin } = vehicle;
  if (!layout) return null;
  cabin.updateMatrixWorld(true);
  const inv = cabin.matrixWorld.clone().invert(), m = new THREE.Matrix4();
  const paints = new Set();
  cabin.traverse((o) => {
    if (!o.isMesh || !o.material || !o.material.userData || !o.material.userData.paint) return;
    liveryUV(o, m.multiplyMatrices(inv, o.matrixWorld));
    paints.add(o.material);
  });
  const tex = liveryTexture(force, layout, vehicle.kind);
  for (const p of paints) {
    // Vernice pastello (non metallizzata) sotto il trasparente lucido: i bianchi restano bianchi, i riflessi netti
    p.map = tex;
    p.color.setScalar(0.62); // i bianchi al sole restano sotto la soglia del bloom
    p.metalness = 0.06;
    p.roughness = 0.42;
    p.envMapIntensity = 1.15;
    p.userData.paint = false; // la livrea non si rivernicia
    p.userData.livery = force;
    p.needsUpdate = true;
  }
  let h = 0;
  for (let i = 0; i < vehicle.uid.length; i++) h = (h * 31 + vehicle.uid.charCodeAt(i)) >>> 0;
  const pm = new THREE.MeshStandardMaterial({ map: plateTexture(force, h % 6), roughness: 0.45 });
  for (const [z, ry] of [[layout.front + 0.1115, 0], [layout.rear - 0.1115, Math.PI]]) {
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.1), pm);
    pl.position.set(0, 0.36, z);
    pl.rotation.y = ry;
    pl.userData.noDeform = true;
    cabin.add(pl);
  }
  return new LightBar(vehicle);
}
