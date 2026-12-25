// Valigia e cassetti. La valigia si apre davvero: il personaggio si inginocchia, la posa a terra davanti a sé, alza il
// coperchio e con la mano destra mette e toglie gli oggetti dell'inventario; lo stesso alla cassettiera di casa o della
// camera d'albergo, dove apre un cassetto alla volta. Nel pannello accanto si sceglie cosa spostare.
// - StorageService (game.storage): finestra 'store', regole (cosa entra in valigia, litri), spostamenti tra gli elenchi di
//   pile di playerstate.js (state.luggage, state.drawers).
// - Stage: la scena 3D (posa 'stoop' del corpo, cinematica inversa delle mani, oggetti disposti nel vano, inquadratura).
// Senza spazio a terra o con le mani occupate (in auto, in sella, seduti) resta il solo pannello.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { ITEMS, itemInfo } from './items.js';
import { GROUPS } from './playerstate.js';
import { CASE, CASE_ROOM, CHEST, DRAWER_ROOM, Suitcase } from './storageart.js';
import { itemModel } from './props.js';
import { attachListSearch, forgetSearch, searchHasFocus } from './listsearch.js';
import { audio } from './audio.js';
import { disposeObject3D } from './ui.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { clamp, lerp } = THREE.MathUtils;
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function hashOf(str) {
  let h = 2166136261;
  for (const ch of String(str)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

/* ---------------------------------------------------------------------------------------------------------------
   Regole: cosa si può riporre e quanto occupa in valigia
   --------------------------------------------------------------------------------------------------------------- */
/** Capienza della valigia (bagaglio a mano), in litri. */
export const CASE_LITRES = 30;
const LITRES = {
  mela: 0.3, barretta: 0.1, acqua: 0.6, caffe: 0.4, pasto_pronto: 1.5, torta_festa: 5, kit_pronto_soccorso: 3, torcia: 0.4, cacciavite: 0.3,
  coltello: 0.4, pistola: 1, fondina: 0.6, sacco_a_pelo: 8, tenda: 10, coperta: 5, candela: 0.2, sigarette: 0.1, medaglia_oro: 0.2, medaglia_argento: 0.2, medaglia_bronzo: 0.2,
};
const LITRES_CAT = { cibo: 0.6, medicinali: 0.3, illegali: 0.1, attrezzi: 0.5, armi: 0.6 };
const LONG = 'Troppo lunga: in valigia non ci sta.', BIG = 'Troppo grande: in valigia non ci sta.';
const CASE_NO = { motosega: LONG, mazza: LONG, trofeo_oro: BIG, trofeo_argento: BIG, trofeo_bronzo: BIG, tanica: 'La benzina in valigia è pericolosa: portala a mano.' };
/** Oggetti che restano sempre con te. */
const NEVER = new Set(['telefono', 'portafoglio', 'contanti', 'valigia', 'chiave_hotel', 'biglietto_treno', 'biglietto_aereo', 'carta_imbarco', 'biglietto_visita', 'passaporto', 'cert_residenza', 'cert_famiglia', 'cert_nascita', 'polizza', 'targa', 'multa']);

/** L'oggetto si può riporre (in un cassetto o, se ci sta, in valigia). */
export function storable(id) { const it = ITEMS[id]; return !!it && !NEVER.has(id) && !it.inWallet; }

/** Litri occupati da un pezzo. */
export function litresOf(id) {
  const it = ITEMS[id] || {};
  return LITRES[id] ?? (it.helmet ? 12 : it.flower ? 2 : LITRES_CAT[it.cat] ?? 0.5);
}
export const litresIn = (list) => list.reduce((s, it) => s + litresOf(it.id) * it.qty, 0);

/* ---------------------------------------------------------------------------------------------------------------
   Disposizione degli oggetti nel vano: file dal lato vicino a quello lontano, da destra a sinistra
   --------------------------------------------------------------------------------------------------------------- */
const GAP = 0.011;
/** Ingombro di una pila: `m` copie affiancate sul lato corto (o sul lungo, se così ci stanno meglio). */
function blockOf(s, m, area, n) {
  const { x: sx, y: sy, z: sz } = s.size, fair = (area.w * area.d * 1.7) / n;
  const k = Math.min(1, area.h / sy, (area.w * 0.94) / sx, (area.d * 0.94) / sz, Math.sqrt(fair / (sx * sz)));
  const x = sx * k, z = sz * k, side = m * z + (m - 1) * 0.004, long = m * x + (m - 1) * 0.004;
  const across = side <= area.d * 0.92 || side <= long; // copie in profondità
  return { s, m, k, x, z, across, w: across ? x : long, d: across ? side : z };
}

/** Prova a disporre i blocchi con la scala comune k: file [{ d, items: [{ b, w, d, turn }] }] oppure null se non ci stanno. */
function shelves(blocks, k, area) {
  const rows = [];
  let row = null, depth = 0;
  for (const b of blocks) {
    let w = b.w * k + GAP, d = b.d * k + GAP, turn = false;
    const fits = (a, c) => a <= area.w + GAP && c <= area.d + GAP;
    if (!row || row.w + w > area.w + GAP) {
      // Girato di un quarto entra nello spazio rimasto della fila?
      if (row && row.w + d <= area.w + GAP && w <= row.d * 1.05) turn = true;
      else {
        if (row) depth += row.d;
        row = null;
        if (!fits(w, d)) { if (!fits(d, w)) return null; turn = true; }
      }
    }
    if (turn) [w, d] = [d, w];
    if (!row) { row = { w: 0, d: 0, items: [] }; rows.push(row); }
    row.items.push({ b, w, d, turn });
    row.w += w;
    row.d = Math.max(row.d, d);
    if (depth + row.d > area.d + GAP) return null;
  }
  return rows;
}

/**
 * Posti di tutte le pile: stacks = [{ id, qty, size }] → Map id → { scale, spots: [{ x, y, z, ry }], base, x, z, w, d } nello spazio
 * del vano (area = { w, d, h, z }). Le misure restano vere finché c'è posto, poi si rimpicciolisce tutto insieme (out.k).
 */
export function arrange(stacks, area) {
  const out = new Map(), n = stacks.length;
  out.k = 1;
  if (!n) return out;
  let best = null;
  for (const cap of [3, 2, 1]) {
    const blocks = stacks.map((s) => blockOf(s, Math.min(cap, s.qty), area, n)), sorted = blocks.slice().sort((a, b) => b.d - a.d);
    for (let k = 1; k > 0.2; k *= 0.94) {
      const inOrder = shelves(blocks, k, area), rows = inOrder || (k < 0.82 ? shelves(sorted, k, area) : null);
      if (rows) { best = { rows, k }; break; }
    }
    if (best && (best.k >= 0.74 || cap === 1)) break;
  }
  if (!best) return out;
  out.k = best.k;
  const { rows, k } = best, freeD = Math.max(0, area.d - rows.reduce((s, r) => s + r.d, 0) + GAP) / (rows.length + 1);
  let z = area.z - area.d / 2 + freeD;
  for (const r of rows) {
    const freeW = Math.min(0.12, Math.max(0, area.w - r.w + GAP) / (r.items.length + 1)), used = r.w - GAP + freeW * (r.items.length - 1);
    let x = -used / 2;
    for (const it of r.items) {
      const w = it.w - GAP, d = it.d - GAP;
      out.set(it.b.s.id, seat(it.b, it.turn, k, x + w / 2, z + r.d / 2 - GAP / 2, w, d, area));
      x += w + freeW;
    }
    z += r.d + freeD;
  }
  return out;
}

/** Cose piatte che si impilano una sull'altra, finché restano sotto il bordo del vano. */
const FLAT = new Set(['coperta', 'cerotti', 'paracetamolo', 'ibuprofene', 'kit_pronto_soccorso', 'sigarette', 'pasto_pronto']);
function pile(a, s, area) {
  const h = s.size.y * a.scale, n = FLAT.has(s.id) ? Math.min(s.qty, a.base * Math.min(4, Math.floor((area.h + 0.006) / h))) : 0;
  for (let i = a.spots.length; i < n; i++) {
    const under = a.spots[i - a.base], j = ((hashOf(s.id + i) % 100) / 100 - 0.5);
    a.spots.push({ x: under.x + j * 0.008, y: Math.floor(i / a.base) * h, z: under.z - j * 0.006, ry: a.spots[i % a.base].ry + j * 0.09 });
  }
  return a;
}

/** Copie del blocco b attorno al centro (cx, cz), appena storte come le lascia una mano. */
function seat(b, turn, k, cx, cz, w, d, area) {
  const tilt = ((hashOf(b.s.id) % 100) / 100 - 0.5) * 0.12, step = (b.across ? b.z : b.x) * k + 0.004, alongX = b.across === turn, spots = [];
  for (let i = 0; i < b.m; i++) {
    const o = (i - (b.m - 1) / 2) * step;
    spots.push({ x: cx + (alongX ? o : 0), y: 0, z: cz + (alongX ? 0 : o), ry: (turn ? Math.PI / 2 : 0) + tilt * (b.m > 1 ? 0.4 : 1) });
  }
  return pile({ scale: b.k * k, spots, base: b.m, x: cx, z: cz, w, d }, b.s, area);
}

/**
 * Disposizione aggiornata senza spostare ciò che c'è già: chi esce lascia il vuoto, le pile nuove (o quella `grow`, a cui
 * si è aggiunto un pezzo) prendono il primo posto libero più comodo. Ritorna null se bisogna risistemare tutto.
 */
function relayout(old, stacks, area, grow) {
  if (!old || old.k < 0.9) return null;
  const out = new Map(), n = stacks.length;
  out.k = old.k;
  for (const s of stacks) {
    const a = old.get(s.id);
    if (a) out.set(s.id, a.spots.length > s.qty ? { ...a, spots: a.spots.slice(0, s.qty), base: Math.min(a.base, s.qty) } : a);
  }
  for (const s of stacks) {
    const a = out.get(s.id);
    if (a && s.id !== grow) continue;
    if (a) {
      const more = pile({ ...a, spots: a.spots.slice() }, s, area); // prima di tutto sopra la pila che c'è già
      if (more.spots.length > a.spots.length) { out.set(s.id, more); continue; }
    }
    let found = null;
    for (let m = Math.min(3, s.qty); m > (a ? a.base : 0) && !found; m--) found = freeSpot(out, blockOf(s, m, area, n), area, a);
    if (found) out.set(s.id, found); else if (!a) return null;
  }
  return out;
}

/** Primo posto libero per il blocco b: vicino al bordo e a destra, o vicino a dov'era la pila `near`. */
function freeSpot(out, b, area, near) {
  const others = [...out.values()].filter((a) => a !== near), S = 0.01;
  let best = null, cost = Infinity;
  for (const turn of [false, true]) {
    const w = turn ? b.d : b.w, d = turn ? b.w : b.d, hx = (area.w - w) / 2, hz = (area.d - d) / 2;
    if (hx < 0 || hz < 0) continue;
    for (let z = -hz; z <= hz + 1e-6; z += S) {
      for (let x = -hx; x <= hx + 1e-6; x += S) {
        const cz = area.z + z, c = near ? Math.hypot(x - near.x, cz - near.z) : (z + hz) + (x + hx) * 0.4 + (turn ? 0.05 : 0);
        if (c >= cost || others.some((a) => Math.abs(a.x - x) < (a.w + w) / 2 + GAP * 0.7 && Math.abs(a.z - cz) < (a.d + d) / 2 + GAP * 0.7)) continue;
        cost = c;
        best = seat(b, turn, 1, x, cz, w, d, area);
      }
    }
  }
  return best;
}

/* ---------------------------------------------------------------------------------------------------------------
   Movimenti: valori con accelerazione e frenata dolci, mani che passano da una presa all'altra
   --------------------------------------------------------------------------------------------------------------- */
class Tween {
  constructor(v = 0) { this.v = this.a = this.b = v; this.t = 1; this.dur = 1; this.wait = 0; }
  go(to, dur, wait = 0) { this.a = this.v; this.b = to; this.t = 0; this.dur = Math.max(0.001, dur); this.wait = wait; return this; }
  set(v) { this.v = this.a = this.b = v; this.t = 1; this.wait = 0; return this; }
  update(dt) {
    if (this.wait > 0) { this.wait -= dt; if (this.wait > 0) return this.v; dt = -this.wait; this.wait = 0; }
    if (this.t < 1) { this.t = Math.min(1, this.t + dt / this.dur); this.v = lerp(this.a, this.b, ease(this.t)); }
    return this.v;
  }
}

const _m = new THREE.Matrix4(), _x = V(), _y = V(), _z = V(), _p = V(), _p2 = V(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _s = V(), _e = new THREE.Euler(), UP = V(0, 1, 0);
/** Orientamento della mano: palm = verso del palmo, fingers = verso delle dita (spazio della scena: +X sinistra, +Z avanti). */
function handQuat(out, palm, fingers) {
  _z.copy(palm).normalize().negate();
  _y.copy(fingers).negate();
  _y.addScaledVector(_z, -_y.dot(_z)).normalize();
  _x.crossVectors(_y, _z);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}
/** Obiettivo di una mano: P = punto da afferrare, Q = orientamento, p = lo stesso punto nella mano, s = gomito in fuori. */
const goal = () => ({ P: V(), Q: new THREE.Quaternion(), p: V(), s: 0 });
/** Presa attorno a un oggetto di raggio r: centro davanti al palmo. */
const gripAt = (r, kind = 'ball') => ({ kind, y: -0.014, z: -0.03 - r, r, id: `store:${kind}:${Math.round(r * 2000)}` });

/** Una mano: posa attuale (funzione che scrive un obiettivo) e movimenti in coda, con un piccolo arco verso l'alto. */
class Track {
  constructor(fn) { this.at = fn; this.steps = []; this.step = null; this.t = 0; this.a = goal(); this.b = goal(); this.grasp = null; }
  get busy() { return !!this.step || this.steps.length > 0; }
  /** Va alla posa fn in dur secondi; grasp = presa delle dita all'arrivo (hold = tenuta per tutto il tragitto). */
  go(fn, dur, { arc = 0.03, grasp = null, hold = false, wait = 0, start = null, end = null } = {}) { this.steps.push({ fn, dur, arc, grasp, hold, wait, start, end }); return this; }
  /** Annulla i movimenti in coda (le azioni di fine non partono). */
  clear() { this.steps.length = 0; if (this.step) { this.freeze(); this.step = null; } return this; }
  /** La posa attuale diventa quella in cui la mano si trova adesso. */
  freeze() { const g = goal(); this.write(g); this.at = (o) => { o.P.copy(g.P); o.Q.copy(g.Q); o.p.copy(g.p); o.s = g.s; }; }
  update(dt) {
    let left = dt;
    while (left > 0) {
      if (!this.step) {
        if (!this.steps.length) return;
        this.step = this.steps.shift();
        this.t = 0;
        if (this.step.start) this.step.start();
      }
      const s = this.step;
      if (s.wait > 0) { const w = Math.min(s.wait, left); s.wait -= w; left -= w; if (s.wait > 0) return; }
      const need = (1 - this.t) * s.dur;
      if (left < need) { this.t += left / s.dur; if (s.hold || this.t > 0.55) this.grasp = s.grasp; else if (this.t > 0.08) this.grasp = null; return; }
      left -= need;
      this.at = s.fn;
      this.grasp = s.grasp;
      this.step = null;
      if (s.end) s.end();
    }
  }
  write(o) {
    this.at(this.a);
    const s = this.step;
    if (!s || this.t <= 0) { o.P.copy(this.a.P); o.Q.copy(this.a.Q); o.p.copy(this.a.p); o.s = this.a.s; return o; }
    s.fn(this.b);
    const e = ease(this.t);
    o.P.lerpVectors(this.a.P, this.b.P, e);
    o.P.y += s.arc * Math.sin(Math.PI * e);
    o.Q.copy(this.a.Q).slerp(this.b.Q, e);
    o.p.lerpVectors(this.a.p, this.b.p, e);
    o.s = lerp(this.a.s, this.b.s, e);
    return o;
  }
}

/**
 * Posture secondo l'altezza del vano: dist = anche dall'origine della scena, foot = caviglie rispetto alle anche, y = altezza
 * del bacino, heel = piede (0 = pianta a terra, 1,5 = in ginocchio sulle punte), lean = busto in avanti, eye = occhi sopra
 * il fondo del vano.
 */
const POSES = {
  floor: { dist: 0.57, foot: -0.13, y: 0.42, heel: 1.5, lean: 1.05, eye: 0.7 },
  rack: { dist: 0.6, foot: -0.02, y: 0.82, heel: 0, lean: 0.95, eye: 0.68 },
  corner: { dist: 0.57, foot: -0.13, y: 0.72, heel: 0.35, lean: 0.75, eye: 0.7 },
  bag: { dist: 0.64, foot: -0.04, y: 0.76, heel: 0.25, lean: 0.5, eye: 0.74 },
  drawer0: { dist: 0.64, foot: -0.04, y: 0.86, heel: 0, lean: 0.72, eye: 0.74 },
  drawer1: { dist: 0.75, foot: 0.04, y: 0.72, heel: 0, lean: 1.05, eye: 0.7 },
  drawer2: { dist: 0.75, foot: -0.13, y: 0.42, heel: 1.5, lean: 0.95, eye: 0.68 },
};
const REACH = 0.53; // dalla spalla al polso con il gomito appena piegato
const WRIST = V(0, 0.08, -0.02); // polso rispetto al punto di presa della mano (hold)

/**
 * Come si afferra ogni tipo di maniglia dei cassetti (spazio della scena, destra; la sinistra è speculare).
 * p = punto della mano che va sulla maniglia (senza: al centro della presa di raggio r); press = si richiude spingendo il
 * frontale con i polpastrelli, non la maniglia.
 */
const PULLS = {
  bar: { palm: V(0, -0.9, -0.42), fingers: V(0.12, -0.42, 0.9), r: 0.0085, kind: 'cyl' },
  knob: { palm: V(0.16, -0.92, 0.3), fingers: V(0.42, -0.25, 0.86), r: 0.0145, kind: 'ball' },
  ring: { palm: V(0, -0.86, -0.5), fingers: V(0.1, -0.5, 0.86), r: 0.006, kind: 'cyl', press: true },
  cup: { palm: V(0, 0.996, 0.087), fingers: V(0.04, -0.087, 0.996), p: V(0, -0.0317, -0.0699), grasp: { kind: 'hook', a: 0.35, b: 1.6, id: 'store:hook' }, press: true },
  groove: { palm: V(0, -0.98, -0.2), fingers: V(0.12, -0.2, 0.97), r: 0.012, kind: 'cyl' },
};
const PULL_OUT = CHEST.D / 2, DRAWER_Z = 0.0195, DRAWER_FLOOR = 0.0152, DRAWER_RIM = 0.203;
/** Vani utili visti dal personaggio (z = centro della zona raggiungibile: il fondo del cassetto resta sotto il mobile). */
const AREAS = {
  case: { w: CASE_ROOM.w - 0.02, d: CASE_ROOM.d - 0.02, h: CASE_ROOM.h, z: 0 },
  chest: { w: DRAWER_ROOM.w - 0.03, d: 0.275, h: DRAWER_ROOM.h - 0.005, z: -0.042 },
};
const HANDLE_AT = V(CASE.L / 2 + 0.025, CASE.T / 2, 0); // maniglia della valigia sdraiata
const CARRY = { P: V(0.444, 0.55, 0.018), Q: new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI / 2) }; // valigia portata a mano, dal corpo
const GRIP_REL = handQuat(new THREE.Quaternion(), V(-0.2955, 0.9553, 0), V(-0.9553, -0.2955, 0)); // mano sinistra rispetto alla valigia, come quando la porti
const RIM = gripAt(0.012, 'cyl'), PINCH = { kind: 'pick', p: [0.024, -0.05, -0.05], d: [0.96, -0.25, -0.1], r: 0.004, id: 'store:pinch' }, LID = gripAt(0.017, 'cyl');
const HANDLE_GRASP = { kind: 'cyl', y: -0.014, z: -0.0435, r: 0.0135, id: 'suitcase' };
const LID_FREE = 1.12; // oltre questo angolo il coperchio finisce di aprirsi da solo
const _m2 = new THREE.Matrix4(), _qs = new THREE.Quaternion(), _v = V(), _w = V(), QI = new THREE.Quaternion();
/** Obiettivo di una mano dallo spazio della scena a quello del busto (_m2, con la sua rotazione in _qs). */
function toSpine(G, o) {
  o.Q.copy(_qs).multiply(G.Q);
  o.p.copy(G.p);
  o.H.copy(G.P).applyMatrix4(_m2).sub(_v.copy(G.p).applyQuaternion(o.Q));
  o.s = G.s;
}

/* ---------------------------------------------------------------------------------------------------------------
   Scena: corpo, mani, valigia o cassettiera, oggetti nel vano, inquadratura
   --------------------------------------------------------------------------------------------------------------- */
/**
 * Spazio della scena (F): origine a terra al centro della valigia (o sotto il fronte della cassettiera), +Z = davanti al
 * personaggio, +X = la sua sinistra. place = { kind: 'case' | 'chest', at, unit }, spot = { pos, yaw, base, max } dove si
 * apre (base = altezza del piano, max = apertura massima del coperchio).
 */
class Stage {
  constructor(svc, place, spot) {
    const g = svc.game, pl = g.player;
    this.svc = svc; this.g = g; this.pl = pl; this.u = pl.mesh.userData;
    this.place = place; this.kind = place.kind; this.spot = spot;
    this.scale = this.u.scale || 1;
    this.F = new THREE.Matrix4().makeRotationY(spot.yaw).setPosition(spot.pos);
    this.Fi = this.F.clone().invert();
    this.qF = new THREE.Quaternion().setFromAxisAngle(UP, spot.yaw);
    this.area = AREAS[this.kind];
    this.t = 0;
    this.view = 0;
    this.ready = false; // vano aperto e mani libere: si possono eseguire i gesti
    this.closing = false;
    this.done = false;
    this.seq = [];
    this.jobs = []; // oggetti da spostare a mano
    this.ground = pl.feet.y;
    // Corpo: dalla posa from alla posa to con s 0 → 1; piedi piantati a terra (si spostano solo con un passo)
    const st = this.standing(this.poseFor(0));
    this.from = st; this.to = st; this.s = new Tween(1);
    this.lean = 0; this.yaw = 0; this.roll = 0;
    this.main = new Track((o) => this.side(o, -1));
    this.off = new Track((o) => this.side(o, 1));
    this.Gm = goal(); this.Go = goal();
    this.lid = new Tween(0);
    this.path = new Tween(1); // valigia: 0 = in mano (o in piedi nell'angolo), 1 = sdraiata
    this.k = [new Tween(0), new Tween(0), new Tween(0)];
    this.drawer = 0;
    this.holding = -1; // cassetto di cui le mani tengono la maniglia
    this._camera = (dt, camera) => this.frame(dt, camera);
  }

  /* ---------- Interfaccia dell'animatore (come un pasto: { rig, i, t }) ---------- */
  get id() { return 'store'; }
  get two() { return true; }
  get bites() { return 1; }
  get grasp() { return this.main.grasp; }
  get offGrasp() { return this.off.grasp; }

  head(i, t, out) {
    out.jaw = out.pucker = 0;
    out.look = 0;
    out.spineX = 0;
    out.headX = 0.6 * this.headDown();
    return out;
  }

  /** Testa china verso il vano, tanto meno quanto più è già piegato il busto. */
  headDown() { return clamp(1.42 - this.lean, 0, 0.62) * this.bend(); }
  bend() { return clamp((this.lean - 0.05) / 0.6, 0, 1); }

  arms(i, t, mouth, o, solveOff) {
    const u = this.u;
    u.spine.updateWorldMatrix(true, false);
    _m2.copy(u.spine.matrixWorld).invert().multiply(this.F).decompose(_p, _qs, _s);
    this.main.write(this.Gm);
    this.off.write(this.Go);
    toSpine(this.Gm, o.main);
    toSpine(this.Go, o.off);
    solveOff(o.off);
    this.carryHeld();
  }

  /* ---------- Misure ---------- */
  /** Origine del vano (centro del fondo) nello spazio della scena. */
  origin(out, i = this.drawer, open = null) {
    if (this.kind === 'case') return out.set(0, this.spot.base + CASE_ROOM.y, 0);
    const d = this.place.unit.art.drawers[i];
    return out.set(0, d.y + DRAWER_FLOOR, PULL_OUT - DRAWER_Z - CHEST.TRAVEL * (open ?? d.k));
  }

  poseFor(i) {
    if (this.kind === 'chest') return this.fit(POSES[`drawer${i}`]);
    return this.fit(POSES[this.spot.base > 0.2 ? 'rack' : 'floor']);
  }

  /** Posa adattata alla statura: caviglie in coordinate della scena. */
  fit(p) {
    const s = this.scale, dist = p.dist * (0.55 + 0.45 * s);
    return { dist, y: p.y, lean: p.lean, eye: p.eye, zl: -dist + p.foot * s, zr: -dist + p.foot * s, hl: p.heel, hr: p.heel };
  }

  /** In piedi con le caviglie dove stanno nella posa p. */
  standing(p) { return { dist: -p.zl, y: 0.95, lean: 0, eye: p.eye, zl: p.zl, zr: p.zl, hl: 0, hr: 0 }; }

  bodyTo(p, dur, wait = 0) {
    this.from = this.bodyNow();
    this.to = p;
    this.s.set(0).go(1, dur, wait);
  }

  bodyNow() {
    const a = this.from, b = this.to, k = this.s.v, o = { lift: [0, 0] };
    for (const key of ['dist', 'y', 'lean', 'eye']) o[key] = lerp(a[key], b[key], k);
    // Un piede alla volta quando la posa chiede un passo o di puntare le dita a terra (in ginocchio)
    const t = this.s.t < 1 && this.s.wait <= 0 ? this.s.t : k;
    ['l', 'r'].forEach((f, i) => {
      const z0 = a['z' + f], h0 = a['h' + f], dz = b['z' + f] - z0, dh = b['h' + f] - h0, step = Math.abs(dz) > 0.03 || Math.abs(dh) > 0.2;
      const x = clamp((t - (i ? 0.42 : 0)) / 0.58, 0, 1), e = step ? ease(x) : k;
      o['z' + f] = z0 + dz * e;
      o['h' + f] = h0 + dh * e;
      o.lift[i] = step ? Math.sin(Math.PI * x) * Math.min(0.06, Math.abs(dz) * 0.4 + Math.abs(dh) * 0.03) : 0;
    });
    return o;
  }

  /* ---------- Pose delle mani ---------- */
  /** Punto rispetto alle anche (unità del modello) nello spazio della scena. */
  hip(out, x, y, z) { const s = this.scale, b = this.b || this.bodyNow(); return out.set(x * s, this.dy + (b.y + y) * s, z * s - b.dist); }
  get dy() { return this.ground - this.spot.pos.y; }

  /** Braccia lungo i fianchi in piedi, mani verso le cosce da chino. */
  side(o, sx) {
    const k = this.bend();
    this.hip(o.P, sx * (0.265 + 0.02 * k), -0.13 + 0.1 * k, 0.05 + 0.2 * k);
    handQuat(o.Q, _p2.set(-sx, -0.5 * k, 0), _s.set(0, -1 + 0.4 * k, 0.12 + 0.8 * k));
    o.p.set(0, 0, 0);
    o.s = 0;
  }

  /** Tasca destra: da qui escono e qui spariscono gli oggetti. */
  pocket(o) {
    this.hip(o.P, -0.245, 0.02, -0.02);
    handQuat(o.Q, _p2.set(1, -0.1, 0.1), _s.set(0.05, -1, 0.1));
    o.p.set(0, -0.014, -0.05);
    o.s = -0.35;
  }

  /** Mano posata sul bordo vicino del vano. */
  rim(o, sx) {
    const c = this.kind === 'case';
    this.origin(o.P);
    o.P.x += sx * (c ? 0.18 : 0.235);
    o.P.y += (c ? 0.134 : DRAWER_RIM) - 0.012;
    o.P.z -= c ? 0.187 : 0.2085;
    handQuat(o.Q, _p2.set(-sx * 0.12, -0.96, -0.2), _s.set(-sx * 0.22, -0.4, 0.88));
    o.p.set(0, -0.022, -0.042);
    o.s = sx * 0.18;
  }

  /** Maniglia del cassetto i (sx = −1 destra, +1 sinistra se le maniglie sono due). */
  pull(o, i, sx) {
    const { art } = this.place.unit, d = art.drawers[i], h = PULLS[art.pullKind] || PULLS.bar;
    o.P.set(sx * Math.abs(d.pull.x), d.y + d.pull.y, PULL_OUT - d.pull.z - CHEST.TRAVEL * d.k);
    handQuat(o.Q, _p2.set(-sx * h.palm.x, h.palm.y, h.palm.z), _s.set(-sx * h.fingers.x, h.fingers.y, h.fingers.z));
    if (h.p) o.p.copy(h.p); else o.p.set(0, -0.014, -0.03 - h.r);
    o.s = sx * 0.3;
  }

  /** Per chiudere: polpastrelli sul bordo alto del frontale (x = quanto di lato). */
  push(o, i, sx, x) {
    const d = this.place.unit.art.drawers[i];
    o.P.set(sx * x, d.y + 0.198, -0.004 - CHEST.TRAVEL * d.k);
    handQuat(o.Q, _p2.set(-sx * 0.08, -0.93, -0.36), _s.set(-sx * 0.12, -0.36, 0.93));
    o.p.set(0, -0.0715, -0.0487);
    o.s = sx * 0.3;
  }

  /** Coperchio della valigia: la destra lo tiene per il fianco, vicino allo spigolo davanti, e gira con lui. */
  lidGrip(o) {
    const a = CASE.OPEN * this.lid.v, r = -0.27, y = 0.016, e = -0.62 + a * 0.72;
    o.P.set(-CASE.L / 2 + 0.006, this.spot.base + CASE.SEAM + y * Math.cos(a) - r * Math.sin(a), CASE.W / 2 - 0.004 + y * Math.sin(a) + r * Math.cos(a));
    handQuat(o.Q, _p2.set(1, -0.28, 0.05), _s.set(0.12, Math.sin(e), Math.cos(e)));
    o.p.set(0, -0.03, -0.034);
    o.s = -0.3;
  }

  /** Sinistra sulla maniglia della valigia, dovunque si trovi. */
  caseGrip(o) {
    const c = this.casePose();
    o.P.copy(HANDLE_AT).multiplyScalar(c.k).applyQuaternion(c.Q).add(c.P);
    o.Q.copy(c.Q).multiply(GRIP_REL);
    o.p.set(0, HANDLE_GRASP.y, HANDLE_GRASP.z);
    o.s = 0.1;
  }

  /** Destra sul cursore della cerniera, x lungo il bordo davanti. */
  zipAt(o, x) {
    o.P.set(x, this.spot.base + CASE.SEAM - 0.004, -CASE.W / 2 - 0.008);
    handQuat(o.Q, _p2.set(0.2, -0.62, 0.72), _s.set(0.3, -0.76, -0.45));
    o.p.set(0.02, -0.05, -0.05);
    o.s = -0.25;
  }

  /** Mano sopra un oggetto: x, z e ry nel vano, sz e top = misure già scalate. */
  cell(o, x, z, ry, size, k, up = 0) {
    const { r, y } = gripOf(size, k);
    this.origin(o.P);
    o.P.x += x; o.P.y += y + up; o.P.z += z;
    const dx = o.P.x + 0.21, dz = o.P.z + (this.b ? this.b.dist : 0.6), a = clamp(Math.atan2(dx, dz) * 0.7, -0.5, 0.75);
    handQuat(o.Q, _p2.set(0.06, -0.93, -0.36), _s.set(Math.sin(a) * 0.72, -0.62, Math.cos(a) * 0.72));
    o.p.set(0, -0.022, -0.03 - r);
    o.s = -0.22;
  }

  /* ---------- Sequenza ---------- */
  step(dur, { start = null, run = null, end = null, must = false } = {}) { this.seq.push({ dur: Math.max(0.0001, dur), start, run, end, must, t: 0, on: false }); }

  tick(dt) {
    let left = dt;
    while (this.seq.length) {
      const s = this.seq[0];
      if (!s.on) { s.on = true; if (s.start) s.start(); }
      const need = (1 - s.t) * s.dur;
      if (left < need) { s.t += left / s.dur; if (s.run) s.run(s.t); return; }
      left -= need;
      s.t = 1;
      if (s.run) s.run(1);
      if (s.end) s.end();
      this.seq.shift();
    }
  }

  /** Avvio: qualche passo fino al posto giusto, poi il gesto per aprire. */
  begin() {
    const pl = this.pl, from = pl.feet, f0 = pl.facing, to = V(0, 0, -this.from.dist).applyMatrix4(this.F);
    to.y = this.ground;
    const d = Math.hypot(to.x - from.x, to.z - from.z), turn = wrap(this.spot.yaw - f0), dur = Math.max(d / 1.5, Math.abs(turn) / 5);
    pl.setPhysicsEnabled(false);
    pl.setPose('stand', from, f0);
    if (dur > 0.05) {
      const way = d > 0.5 ? wrap(Math.atan2(to.x - from.x, to.z - from.z) - f0) : 0;
      this.step(dur, {
        run: (t) => {
          const e = d > 0.5 ? clamp((t - 0.55) / 0.45, 0, 1) : t;
          pl.posePosition.lerpVectors(from, to, d > 0.5 ? t : ease(t));
          pl.facing = f0 + (d > 0.5 ? way * ease(t / 0.25) + wrap(this.spot.yaw - f0 - way) * ease(e) : turn * ease(e));
          pl.poseSpeed = t < 0.92 ? d / dur : 0;
        },
      });
    }
    this.step(0, {
      end: () => {
        pl.poseSpeed = 0;
        pl.poseState = 'stoop';
        this.down = true;
        this.apply();
        pl.syncMesh(); // mani e valigia si leggono dal corpo già arrivato al suo posto
        if (this.kind === 'case') this.openCase();
        else {
          if (pl.luggageMesh && !pl.luggageDown) this.layBag();
          this.openDrawer(this.drawer, true);
        }
      },
    });
  }

  /** Valigia chiusa: a terra davanti a sé (dalla mano o dall'angolo di casa) oppure già sul portavaligie. */
  openCase() {
    const P = this.poseFor(0), at = this.place.at;
    this.step(0, { end: () => this.showCase() });
    if (at === 'hotel') {
      this.path.set(1);
      this.step(0.46, { start: () => { this.bodyTo(P, 0.5); this.off.go((o) => this.rim(o, 1), 0.46, { grasp: RIM }); this.main.go((o) => this.zipAt(o, 0.12), 0.44, { grasp: PINCH }); } });
    } else {
      this.path.set(0);
      if (at === 'home') {
        // In piedi nell'angolo: ci si china, la sinistra prende la maniglia e la corica
        this.step(0.44, { start: () => { this.bodyTo({ ...this.fit(POSES.corner), zl: P.zl, zr: P.zr, dist: P.dist }, 0.46); this.off.go((o) => this.caseGrip(o), 0.4, { grasp: HANDLE_GRASP }); } });
      } else {
        // Dalla mano: la presa sulla maniglia non si interrompe mai, la destra parte da dove si trova
        this.step(0, { end: () => this.holdCase() });
      }
      this.step(0.7, {
        // Prima si piegano le gambe, poi la valigia si corica: la maniglia resta sempre a portata di braccio
        start: () => { this.bodyTo(P, 0.56); this.path.go(1, 0.54, 0.14); this.main.go((o) => this.zipAt(o, 0.12), 0.36, { wait: 0.34, grasp: PINCH }); },
        end: () => audio.caseDown(),
      });
    }
    this.step(0.3, { start: () => { audio.zip(true); this.main.go((o) => this.zipAt(o, -0.2), 0.28, { arc: 0, grasp: PINCH, hold: true }); if (at !== 'hotel') this.off.go((o) => this.rim(o, 1), 0.34, { wait: 0.06, grasp: RIM }); } });
    this.step(0.13, { start: () => this.main.go((o) => this.lidGrip(o), 0.13, { arc: 0, grasp: LID }) });
    this.step(0.52, { start: () => { this.lid.go(this.spot.max, 0.56); audio.lid(true); }, run: () => this.letGo() });
    this.step(0, { end: () => { this.letGo(true); this.ready = true; } });
  }

  /** Alla cassettiera con la valigia in mano: la si posa in piedi accanto alla gamba sinistra. */
  layBag() {
    const f = this.from;
    this.step(0, { must: true, end: () => { this.path.set(0); this.showCase(); this.holdCase(); } });
    this.step(0.42, {
      must: true,
      start: () => { this.bodyTo({ ...this.fit(POSES.bag), zl: f.zl, zr: f.zr, dist: f.dist }, 0.4); this.path.go(1, 0.4); },
      end: () => audio.caseDown(),
    });
  }

  /** La mano sinistra è già sulla maniglia della valigia, la destra parte da dove si trova. */
  holdCase() {
    this.main.at = this.handNow('L');
    this.off.at = (o) => this.caseGrip(o);
    this.off.grasp = HANDLE_GRASP;
    this.pl.animator.eatW = 1;
  }

  /** Posa in cui la mano si trova in questo momento: scende e avanza con le anche (side = lato dell'animatore: 'L' è la destra). */
  handNow(side) {
    const n = this.u['hold' + side], G = goal(), b0 = this.bodyNow();
    this.pl.mesh.updateWorldMatrix(true, false);
    n.updateWorldMatrix(true, false);
    _m2.multiplyMatrices(this.Fi, n.matrixWorld).decompose(G.P, G.Q, _s);
    return (o) => {
      const b = this.b || b0;
      o.P.set(G.P.x, G.P.y + (b.y - b0.y) * this.scale, G.P.z - (b.dist - b0.dist));
      o.Q.copy(G.Q); o.p.set(0, 0, 0); o.s = 0;
    };
  }

  /** Il coperchio finisce la corsa da solo: la mano lo lascia. */
  letGo(now = false) {
    if (this.free || (!now && CASE.OPEN * this.lid.v < LID_FREE)) return;
    this.free = true;
    this.main.go((o) => this.rim(o, -1), 0.36, { grasp: RIM });
  }

  openDrawer(i, first = false) {
    const { two, grasp } = this.handle(i);
    this.step(first ? 0.5 : 0.36, {
      start: () => {
        this.drawer = this.holding = i;
        this.bodyTo(this.poseFor(i), first ? 0.52 : 0.44);
        this.main.go((o) => this.pull(o, i, -1), first ? 0.46 : 0.34, { grasp });
        this.off.go(two ? (o) => this.pull(o, i, 1) : (o) => this.side(o, 1), first ? 0.46 : 0.34, { grasp: two ? grasp : null });
        this.fill(i);
      },
    });
    this.step(0.46, { start: () => { this.k[i].go(1, 0.46); audio.drawer(true); } });
    this.step(0, { end: () => { this.toRims(0.3); this.ready = true; } });
  }

  /** Maniglia del cassetto i: a due mani se sono due, presa delle dita, come si richiude. */
  handle(i) {
    const { art } = this.place.unit, h = PULLS[art.pullKind] || PULLS.bar;
    return { two: Math.abs(art.drawers[i].pull.x) > 0.02, grasp: h.grasp || gripAt(h.r, h.kind), press: !!h.press };
  }

  toRims(dur) {
    this.holding = -1;
    this.main.go((o) => this.rim(o, -1), dur, { grasp: RIM });
    this.off.go((o) => this.rim(o, 1), dur + 0.04, { grasp: RIM });
  }

  /** Chiude il cassetto aperto (le mani tornano sulla maniglia, o sul frontale, e spingono). */
  shutDrawer() {
    const i = this.drawer, K = this.k[i], { two, grasp, press } = this.handle(i), hold = press ? null : grasp;
    const at = (sx) => (press ? (o) => this.push(o, i, sx, two ? 0.17 : 0.06) : (o) => this.pull(o, i, sx));
    this.ready = false;
    this.holding = -1;
    if (K.v < 0.02 && K.t >= 1) return;
    if (K.b === 0) { this.step((1 - K.t) * K.dur, { end: () => this.empty(i) }); return; } // si sta già chiudendo
    this.step(0.2, {
      start: () => {
        this.main.go(at(-1), 0.2, { arc: 0.05, grasp: hold });
        this.off.go(two ? at(1) : (o) => this.side(o, 1), 0.2, { arc: 0.05, grasp: two ? hold : null });
      },
    });
    this.step(0.3, { start: () => { this.k[i].go(0, 0.3); audio.drawer(false); } });
    this.step(0, { end: () => this.empty(i) });
  }

  /** Passa a un altro cassetto. */
  switchTo(i) {
    if (this.closing) return;
    if (!this.down) { this.drawer = i; return; } // ancora in cammino: si aprirà quello
    this.settle();
    this.seq = this.seq.filter((s) => s.must || (s.on && !s.end)); // un'apertura appena iniziata finisce, poi si richiude
    this.shutDrawer();
    this.openDrawer(i);
  }

  /** Chiude tutto e si rialza; take = la valigia appena chiusa resta in mano (dall'angolo o dal portavaligie). */
  end(take = false) {
    if (this.closing) return;
    this.closing = true;
    this.settle();
    this.ready = false;
    const st = this.standing(this.kind === 'chest' ? this.to : this.poseFor(0)), up = () => { this.bodyTo(st, 0.5, 0.03); };
    if (!this.down) { this.seq.length = 0; this.done = true; return; } // ancora in cammino: basta fermarsi
    this.seq.length = 0;
    if (this.kind === 'chest') {
      this.shutDrawer();
      if (this.case) {
        // Riprende la valigia posata accanto e si rialza con lei
        this.keep = true;
        this.step(0.34, { start: () => { this.bodyTo({ ...this.fit(POSES.bag), zl: st.zl, zr: st.zr, dist: st.dist }, 0.34); this.main.go((o) => this.side(o, -1), 0.4, {}); this.off.go((o) => this.caseGrip(o), 0.32, { grasp: HANDLE_GRASP }); } });
        this.step(0.44, { start: () => { this.caseFrom = this.carried(st); up(); this.path.go(0, 0.42); } });
      } else this.step(0.46, { start: () => { up(); this.sides(0.4); } });
    } else {
      const at = this.place.at, hand = this.keep = at === 'hand' || take; // la sinistra non lascia più la maniglia
      if (this.lid.v > 0.02) {
        this.step(0.2, { start: () => { this.main.clear().go((o) => this.lidGrip(o), 0.2, { grasp: LID }); if (at !== 'hotel' || take) this.off.clear().go((o) => this.caseGrip(o), 0.26, { grasp: HANDLE_GRASP }); } });
        this.step(0.36, { start: () => { this.lid.go(0, 0.36); audio.lid(false); }, end: () => audio.zip(false) });
      } else if (at !== 'hotel' || take) this.off.clear().go((o) => this.caseGrip(o), 0.16, { grasp: HANDLE_GRASP });
      if (take) this.caseFrom = this.carried();
      this.step(0.52, {
        start: () => {
          up();
          if (at !== 'hotel' || take) this.path.go(0, 0.5);
          this.main.clear().go((o) => this.side(o, -1), 0.4, {});
          if (!hand) this.off.go((o) => this.side(o, 1), 0.36, { wait: at === 'home' ? 0.3 : 0 });
        },
      });
    }
    this.step(0, { end: () => { this.done = true; } });
  }

  sides(dur) {
    this.main.go((o) => this.side(o, -1), dur, {});
    this.off.go((o) => this.side(o, 1), dur, {});
  }

  /* ---------- Valigia ---------- */
  /** Trasformazione della valigia in mano (o in piedi nell'angolo) nello spazio della scena, da un oggetto del gioco. */
  fromNode(node) {
    node.updateWorldMatrix(true, false);
    const o = { P: V(), Q: new THREE.Quaternion(), k: 1 };
    _m2.multiplyMatrices(this.Fi, node.matrixWorld).decompose(o.P, o.Q, _s);
    o.k = _s.x;
    return o;
  }

  /** Dove torna la valigia ripresa in mano: accanto alla gamba sinistra, in piedi. */
  carried(st = this.standing(this.poseFor(0))) {
    const s = this.scale;
    return { P: V(CARRY.P.x * s, this.dy + CARRY.P.y * s, CARRY.P.z * s - st.dist), Q: CARRY.Q.clone(), k: s };
  }

  /** La valigia della scena prende il posto di quella in mano, nell'angolo o sul portavaligie. */
  showCase() {
    const g = this.g, pl = this.pl, at = this.place.at;
    this.case = new Suitcase();
    this.case.root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    if (this.kind === 'chest' || at === 'hand') this.caseFrom = pl.luggageMesh ? this.fromNode(pl.luggageMesh.userData.case.root) : this.carried();
    else if (at === 'home') this.caseFrom = this.fromNode(this.place.node.userData.case.root);
    pl.luggageAway = true;
    if (this.place.node) this.place.node.visible = false;
    g.scene.add(this.case.root);
    if (this.kind === 'chest') {
      const { k } = this.caseFrom, s = this.scale;
      this.caseTo = { P: V(0.4 * s, this.dy + (CASE.L / 2 + 0.037) * k, -this.from.dist - 0.05), Q: CARRY.Q, k };
      this.moveCase();
      return;
    }
    this.box = { group: this.case.content, i: 0, props: new Map() };
    this.dirty = true;
    this.moveCase();
    // Corpo fisico della valigia aperta (il personaggio è fermo davanti)
    const b = this.body = new CANNON.Body({ type: CANNON.Body.STATIC, collisionFilterGroup: GROUPS.WORLD, collisionFilterMask: GROUPS.NPC | GROUPS.VEHICLE });
    b.addShape(new CANNON.Box(new CANNON.Vec3(CASE.L / 2, CASE.T / 2, CASE.W / 2)));
    const c = _v.set(0, this.spot.base + CASE.T / 2, 0).applyMatrix4(this.F);
    b.position.set(c.x, c.y, c.z);
    b.quaternion.setFromEuler(0, this.spot.yaw, 0);
    g.physics.addBody(b);
  }

  /** Percorso della valigia: scivola davanti al personaggio e si corica con le ruote sempre appoggiate a terra. */
  casePose() {
    const c = (this.cp ||= { P: V(), Q: new THREE.Quaternion(), k: 1 }), A = this.caseFrom, B = this.caseTo, e = this.path.v;
    if (B) { c.P.lerpVectors(A.P, B.P, e); c.Q.copy(A.Q).slerp(B.Q, e); c.k = lerp(A.k, B.k, e); return c; } // in piedi accanto alla cassettiera
    if (!A || e >= 1) { c.P.set(0, this.spot.base, 0); c.Q.identity(); c.k = 1; return c; }
    const up = (q) => _w.set(1, 0, 0).applyQuaternion(q).y, foot = CASE.L / 2 + 0.037;
    c.Q.copy(A.Q).slerp(QI, e);
    c.k = lerp(A.k, 1, e);
    c.P.set(lerp(A.P.x, 0, ease((e - 0.2) / 0.8)), lerp(A.P.y - foot * up(A.Q) * A.k, this.spot.base, e) + foot * Math.max(0, up(c.Q)) * c.k, lerp(A.P.z, 0, ease(Math.min(1, e * 1.3))));
    return c;
  }

  moveCase() {
    const c = this.casePose(), r = this.case.root;
    r.position.copy(c.P).applyMatrix4(this.F);
    r.quaternion.copy(this.qF).multiply(c.Q);
    r.scale.setScalar(c.k);
  }

  /* ---------- Fotogramma ---------- */
  update(dt) {
    this.t += dt;
    this.tick(dt);
    if (this.done) return;
    this.s.update(dt);
    this.path.update(dt);
    this.lid.update(dt);
    for (const k of this.k) k.update(dt);
    this.b = this.bodyNow();
    this.main.update(dt);
    this.off.update(dt);
    if (this.case) { this.moveCase(); this.case.setOpen(this.lid.v); }
    if (this.kind === 'chest') this.k.forEach((k, i) => { const { art } = this.place.unit; art.setOpen(i, k.v); art.swing(i, dt, this.holding === i && !!this.main.grasp); });
    if (this.down) { this.reach(dt); this.apply(); }
    this.build(dt);
    this.glide(dt);
    this.work();
    this.pl.eat = this.down && !(this.closing && !this.keep && this.seq.length <= 1 && this.s.v > 0.7) ? { rig: this, i: 0, t: 0 } : null;
  }

  /** Busto inclinato e ruotato quanto basta perché le mani arrivino dove devono. */
  reach(dt) {
    const b = this.b, k = 1 - Math.exp(-11 * dt), s = this.scale;
    this.main.write(this.Gm);
    this.off.write(this.Go);
    const x = this.Gm.P.x / s, low = clamp((b.lean - 0.3) / 0.5, 0, 1), turn = this.job ? low : 0;
    this.yaw += (clamp((x + 0.16) * 1.1, -0.12, 0.42) * turn - this.yaw) * k;
    this.roll += (-clamp((x + 0.16) * 0.55, -0.06, 0.2) * turn - this.roll) * k;
    let need = b.lean;
    if (low > 0 || this.path.v < 1) for (const [G, sx] of [[this.Gm, -1], [this.Go, 1]]) need = Math.max(need, this.leanFor(G, sx));
    this.lean += (Math.min(need, 1.42) - this.lean) * k;
  }

  /** Inclinazione minima con cui la spalla sx arriva al polso dell'obiettivo G. */
  leanFor(G, sx) {
    const s = this.scale, b = this.b;
    _v.copy(WRIST).sub(G.p).applyQuaternion(G.Q).multiplyScalar(s).add(G.P); // polso
    const X = _v.x / s, Y = (_v.y - this.dy) / s - b.y - 0.08, Z = (_v.z + b.dist) / s;
    _w.set(sx * 0.21, 0.405, 0).applyEuler(_e.set(0, this.yaw, this.roll));
    const t = Math.hypot(Y, Z), v = Math.hypot(_w.y, _w.z), c = ((X - _w.x) ** 2 + t * t + v * v - REACH * REACH) / (2 * t * v || 1);
    return Math.atan2(Z, Y) - Math.atan2(_w.z, _w.y) - Math.acos(clamp(c, -1, 1));
  }

  /** Scrive la posa sul giocatore. */
  apply() {
    const pl = this.pl, b = this.b || this.bodyNow(), s = this.scale;
    pl.posePosition.set(0, 0, -b.dist).applyMatrix4(this.F);
    pl.posePosition.y = this.ground;
    pl.facing = this.spot.yaw;
    // Nell'animatore il lato 'L' è la destra del personaggio, l'ordine dei piedi non cambia nulla
    pl.stoop = { y: b.y, l: (b.zl + b.dist) / s, r: (b.zr + b.dist) / s, ul: b.lift[0], ur: b.lift[1], hl: b.hl, hr: b.hr, lean: this.lean, yaw: this.yaw, roll: this.roll, head: this.headDown() };
  }

  /* ---------- Oggetti nel vano ---------- */
  /** Il cassetto i si riempie prima di aprirsi. */
  fill(i) {
    if (this.box) this.empty(this.box.i);
    this.box = { group: this.place.unit.art.drawers[i].content, i, props: new Map() };
    this.box.group.rotation.y = Math.PI; // lo spazio del vano guarda come il personaggio
    this.dirty = true;
  }

  empty(i) {
    if (!this.box || (this.kind === 'chest' && this.box.i !== i)) return;
    for (const list of this.box.props.values()) list.forEach((p) => this.drop(p));
    this.box.props.clear();
    this.box = null;
    this.spots = null;
  }

  model(id) {
    const node = itemModel(id, this.area.h);
    node.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    SIZES.set(id + this.kind, node.userData.size);
    return { id, node, size: node.userData.size, x: 0, y: 0, z: 0, ry: 0, k: 1, grow: 1, to: null, held: false };
  }

  /** Costruisce i modelli che mancano (pochi millisecondi per fotogramma) e assegna a ognuno il suo posto. */
  build() {
    const box = this.box;
    if (!box || !this.dirty) return;
    const t0 = performance.now(), late = () => performance.now() - t0 > 6, items = this.svc.list(box.i), seen = this.ready || this.lid.v > 0.05 || this.k[box.i].v > 0.05;
    const spare = (this.spare ||= new Map());
    for (const it of items) {
      if (SIZES.has(it.id + this.kind)) continue;
      spare.set(it.id, this.model(it.id));
      if (late()) return;
    }
    const stacks = items.map((it) => ({ id: it.id, qty: it.qty, size: SIZES.get(it.id + this.kind) })), key = this.svc.boxKey(box.i);
    this.spots = relayout(this.spots || this.svc.layouts.get(key), stacks, this.area, this.grow) || arrange(stacks, this.area);
    this.svc.layouts.set(key, this.spots);
    this.grow = null;
    for (const [id, a] of this.spots) {
      const list = box.props.get(id) || [], want = Math.max(0, a.spots.length - this.jobs.concat(this.job || []).filter((j) => j.dir === 'in' && j.id === id && !j.landed).length);
      box.props.set(id, list);
      while (list.length > Math.max(want, 0) && list.length > a.spots.length) this.vanish(list.pop());
      while (list.length < want) {
        const p = spare.get(id) || this.model(id), sp = a.spots[list.length];
        spare.delete(id);
        Object.assign(p, sp, { k: a.scale, y: sp.y + (seen ? 0.05 : 0), grow: seen ? 0.55 : 1 });
        box.group.add(p.node);
        list.push(p);
        if (late()) { this.settleSpots(); return; }
      }
    }
    for (const [id, list] of box.props) if (!this.spots.has(id)) { list.splice(0).forEach((p) => this.vanish(p)); box.props.delete(id); }
    this.settleSpots();
    this.dirty = false;
  }

  settleSpots() {
    for (const [id, a] of this.spots) (this.box.props.get(id) || []).forEach((p, i) => { p.to = { ...(a.spots[i] || a.spots[a.spots.length - 1]), k: a.scale }; });
  }

  /** Un oggetto tolto senza passare dalla mano si dissolve. */
  vanish(p) { (this.fading ||= []).push(p); }

  /** Gli oggetti scivolano verso il loro posto quando la disposizione cambia. */
  glide(dt) {
    const k = 1 - Math.exp(-9 * dt), place = (p) => { p.node.position.set(p.x, p.y, p.z); p.node.rotation.y = p.ry; p.node.scale.setScalar(Math.max(0.001, p.k * p.grow)); };
    if (this.box) {
      for (const list of this.box.props.values()) {
        for (const p of list) {
          if (p.to && !p.held && !p.wait) { p.x += (p.to.x - p.x) * k; p.z += (p.to.z - p.z) * k; p.k += (p.to.k - p.k) * k; p.ry += wrap(p.to.ry - p.ry) * k; p.y += (p.to.y - p.y) * k; }
          p.grow = Math.min(1, p.grow + dt * 4);
          if (!p.held) place(p);
        }
      }
    }
    if (this.fading) this.fading = this.fading.filter((p) => { p.grow -= dt * 5; place(p); if (p.grow > 0.05) return true; this.drop(p); return false; });
  }

  drop(p) { p.node.removeFromParent(); disposeObject3D(p.node); }

  /** Un oggetto è passato da un elenco all'altro (i dati sono già aggiornati): la mano lo prende o lo ripone davvero. */
  moved(dir, id) {
    this.dirty = true;
    if (dir === 'in') this.grow = id;
    if (!this.box) return;
    const busy = this.jobs.length + (this.job ? 1 : 0);
    if (dir === 'out') {
      const p = (this.box.props.get(id) || []).pop();
      if (!p) return;
      if (busy >= 2) this.vanish(p); else this.jobs.push({ dir, id, prop: p });
    } else if (busy < 2) this.jobs.push({ dir, id });
  }

  /** Gesto successivo: con altri in attesa la mano va più svelta. */
  work() {
    if (!this.ready || this.job || !this.box || !this.jobs.length || this.main.busy && !this.resting) return;
    const j = this.job = this.jobs.shift(), v = 1 + 0.5 * this.jobs.length;
    this.main.clear();
    this.resting = false;
    if (j.dir === 'out') {
      const p = j.prop, g = gripOf(p.size, p.k), grasp = gripAt(g.r, g.kind);
      this.main.go((o) => this.cell(o, p.x0 ?? p.x, p.z0 ?? p.z, p.ry, p.size, p.k, p.y0 ?? p.y), 0.34 / v, { arc: 0.04, grasp, end: () => { p.x0 = p.x; p.y0 = p.y; p.z0 = p.z; p.held = true; this.held = p; audio.itemUp(p.id); } })
        .go((o) => this.pocket(o), 0.46 / v, { arc: 0.13, grasp, hold: true, end: () => { this.held = null; this.drop(p); this.finishJob(); } });
      return;
    }
    const spare = this.spare && this.spare.get(j.id), p = j.prop = spare || this.model(j.id);
    if (spare) this.spare.delete(j.id);
    if (this.dirty) this.build();
    const spot = () => { const a = this.spots && this.spots.get(j.id), n = (this.box.props.get(j.id) || []).length; return a ? { ...(a.spots[n] || a.spots[a.spots.length - 1]), k: a.scale } : { x: 0, y: 0, z: this.area.z, ry: 0, k: 1 }; };
    const s0 = spot();
    p.k = s0.k; p.ry = s0.ry; p.held = true;
    p.node.visible = false;
    p.node.rotation.y = p.ry;
    this.box.group.add(p.node);
    const g = gripOf(p.size, p.k), grasp = gripAt(g.r, g.kind);
    this.main.go((o) => this.pocket(o), 0.28 / v, { end: () => { p.node.visible = true; this.held = p; } })
      .go((o) => { const s = spot(); p.k = s.k; p.ry = s.ry; this.cell(o, s.x, s.z, s.ry, p.size, s.k, s.y); }, 0.52 / v, {
        arc: 0.13, grasp, hold: true,
        end: () => {
          const a = this.spots && this.spots.get(j.id), list = this.box.props.get(j.id) || [], s = spot();
          this.held = null;
          p.held = false;
          Object.assign(p, { x: s.x, y: s.y + 0.004, z: s.z, ry: s.ry, k: s.k, grow: 1 });
          j.landed = true;
          audio.itemDown(p.id);
          if (a && list.length < a.spots.length) { list.push(p); this.box.props.set(j.id, list); } else this.drop(p);
          this.dirty = true;
          this.finishJob();
        },
      });
  }

  finishJob() {
    this.job = null;
    if (this.jobs.length) return;
    this.resting = true;
    this.main.go((o) => this.rim(o, -1), 0.32, { arc: 0.05, grasp: RIM });
  }

  /** L'oggetto in mano segue il punto di presa e, verso la tasca, esce di scena. */
  carryHeld() {
    const p = this.held;
    if (!p) return;
    this.pocket(this.Gp ||= goal());
    p.grow = clamp(this.Gm.P.distanceTo(this.Gp.P) / 0.2, 0.3, 1);
    this.origin(_w);
    p.x = this.Gm.P.x - _w.x; p.y = this.Gm.P.y - _w.y - gripOf(p.size, p.k).y * p.grow; p.z = this.Gm.P.z - _w.z;
    p.node.position.set(p.x, p.y, p.z);
    p.node.rotation.y = p.ry;
    p.node.scale.setScalar(p.k * p.grow);
  }

  /** Gesti in corso conclusi all'istante: resta la disposizione dei dati. */
  settle() {
    for (const j of [this.job, ...this.jobs]) if (j && j.prop) this.drop(j.prop);
    this.job = this.held = null;
    this.jobs.length = 0;
    this.main.clear();
    this.dirty = true;
  }

  /* ---------- Inquadratura: dagli occhi, il vano nella parte libera dello schermo ---------- */
  frame(dt, camera) {
    if (this.done) return;
    const open = this.down && !this.closing, svc = this.svc, share = svc.share, w = window.innerWidth, h = window.innerHeight;
    this.view = clamp(this.view + (open ? dt / 0.8 : -dt / 0.5), 0, 1);
    const k = ease(this.view), P = this.poseFor(this.drawer), chest = this.kind === 'chest';
    const at = this.origin(_v, this.drawer, 1);
    at.y += 0.045; at.z += this.area.z * 0.8;
    if (!this.look) { this.look = at.clone(); this.up = P.eye; }
    const m = 1 - Math.exp(-6 * dt);
    this.look.lerp(at, m);
    this.up += (P.eye * (0.6 + 0.4 * this.scale) - this.up) * m;
    const aspect = camera.aspect, wide = (chest ? 0.93 : 0.66) / (1 - share), tall = chest ? 0.5 : 0.56, d = this.up - 0.045;
    const fov = clamp(2 * Math.atan(Math.max(tall / 2, wide / 2 / aspect) / d) * THREE.MathUtils.RAD2DEG, 28, 76);
    const eye = _w.copy(this.look);
    eye.y += d; eye.z -= 0.055;
    eye.applyMatrix4(this.F);
    const target = _p.copy(this.look).applyMatrix4(this.F);
    _m.lookAt(eye, target, _p2.set(0, 0, 1).applyQuaternion(this.qF));
    _q2.setFromRotationMatrix(_m);
    camera.position.lerp(eye, k);
    camera.quaternion.slerp(_q2, k);
    this.near = camera.position.distanceTo(eye) < 0.42;
    this.g.dayCycle.setCloseShadows(this.near && open ? 4 : null); // si vede solo ciò che hai davanti: ombre nitide
    this._camera.fov = lerp(this.g.settings.fov, fov, k);
    // Il pannello copre un lato: l'immagine si sposta di lato senza storcere la prospettiva
    if (k > 0) camera.setViewOffset(w, h, (share / 2) * w * k, 0, w, h); else camera.clearViewOffset();
  }

  /* ---------- Fine ---------- */
  /** Mani rispetto al corpo per gli amici in multiplayer: posizione, orientamento e raggio della presa (mm, 0 = aperta). */
  handsWire() {
    const out = [], { mesh } = this.pl;
    mesh.updateWorldMatrix(true, false);
    _m2.copy(mesh.matrixWorld).invert();
    for (const [node, T] of [[this.u.holdMain, this.main], [this.u.holdOff, this.off]]) {
      node.updateWorldMatrix(true, false);
      _m.multiplyMatrices(_m2, node.matrixWorld).decompose(_p, _q, _s);
      out.push(..._p.toArray().map(r3), ..._q.toArray().map(r3), T.grasp ? Math.round((T.grasp.r || 0.012) * 1000) : 0);
    }
    return out;
  }

  finish() {
    const g = this.g, pl = this.pl;
    this.done = true;
    if (g.cameraOverride === this._camera) g.cameraOverride = null;
    g.camera.clearViewOffset();
    g.dayCycle.setCloseShadows(null);
    if (pl.eat && pl.eat.rig === this) pl.eat = null;
    this.settle();
    for (const p of [...(this.fading || []), ...(this.spare ? this.spare.values() : [])]) this.drop(p);
    if (this.box) this.empty(this.box.i);
    if (this.kind === 'chest') this.place.unit.art.reset();
    if (this.case) { this.case.root.removeFromParent(); disposeObject3D(this.case.root); this.case = null; }
    if (this.body) { g.physics.removeBody(this.body); this.body = null; }
    pl.luggageAway = false;
    pl.stoop = null;
    pl.poseSpeed = 0;
    if (pl.poseState === 'stoop') pl.poseState = null;
    if (pl.pose === 'stand') {
      const p = pl.feet;
      pl.setPose('auto');
      pl.setPosition(p.x, this.ground - 0.045, p.z, pl.facing);
      pl.setPhysicsEnabled(true);
    }
  }
}

/** Misure dei modelli già costruiti (id + tipo di vano) e presa per ognuno. */
const SIZES = new Map();
function gripOf(size, k) {
  const x = size.x * k, y = size.y * k, z = size.z * k, long = x > 1.7 * z, r = clamp((long ? Math.min(z, y * 1.3) : Math.min(z, x)) / 2, 0.009, 0.044);
  return { r, y: Math.max(y - r, Math.min(r, y * 0.5)), kind: long || r < 0.014 ? 'cyl' : 'ball' };
}

/* ---------------------------------------------------------------------------------------------------------------
   Servizio
   --------------------------------------------------------------------------------------------------------------- */
const HINT = { case: 'Tocca un oggetto per metterlo in valigia o toglierlo.', chest: 'Tocca un oggetto per riporlo nel cassetto o riprenderlo.' };
const TABS = ['Primo cassetto', 'Secondo cassetto', 'Terzo cassetto'];
const LAY = 0.7; // distanza dalle anche al centro della valigia quando sei ancora in piedi

export class StorageService {
  constructor(game) {
    this.game = game;
    this.isOpen = false;
    this.place = null;
    this.stage = null;
    this.drawer = 0;
    this.all = false; // sposta tutta la pila invece di un pezzo alla volta
    this.layouts = new Map(); // dove hai lasciato gli oggetti in ogni vano (solo per questa partita)
    this.share = 0.32; // parte dello schermo coperta dal pannello
    this.el = document.createElement('div');
    this.el.id = 'store-ui';
    this.el.className = 'hidden';
    document.body.appendChild(this.el);
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-st]');
      if (b && !b.disabled) this.onAction(b.dataset.st, b.dataset);
    });
    this._key = (e) => {
      if (!this.isOpen || !(e.code === 'Escape' || e.code === 'Tab')) return;
      const f = document.activeElement;
      if (e.code === 'Escape' && searchHasFocus(this.el) && f.value) return; // prima cancella la ricerca
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) this.close();
    };
    window.addEventListener('keydown', this._key, true);
  }

  /** Quanto è ravvicinata l'inquadratura (0-1) e se la camera è alla distanza degli occhi. */
  get view() { return this.stage ? this.stage.view : 0; }
  get closeup() { return !!(this.stage && this.stage.near); }
  /** La scena è in corso (anche mentre ti rialzi): nessun'altra interazione. */
  get busy() { return !!this.stage; }

  /** Motivo per cui adesso non si può aprire ('' = si può). */
  whyNot() {
    const g = this.game, pl = g.player;
    if (g.meal.active) return 'Hai le mani occupate: finisci prima di mangiare.';
    if (this.isOpen || this.stage || g.transitioning || g.action || g.knockdown || g.paradise || g.inferno || g.cameraOverride || g.wallet.leaving || pl.workState) return 'Finisci prima quello che stai facendo.';
    if (g.driving && (g.driving.owner === 'race' || g.driving.owner === 'exam')) return 'Durante la prova la valigia resta chiusa.';
    return '';
  }

  /* ---------- Contenuto ---------- */
  /** Elenco di pile aperto adesso (i = cassetto). */
  list(i = this.drawer) { const st = this.game.state; return this.place.kind === 'case' ? st.luggage : st.drawersOf(this.place.key)[i]; }
  boxKey(i) { return this.place.kind === 'case' ? 'case' : `${this.place.key}:${i}`; }

  /** «Dentro: 4 oggetti · 12 di 30 litri» per la descrizione della valigia nell'inventario. */
  caseSummary() {
    const l = this.game.state.luggage, n = l.reduce((s, it) => s + it.qty, 0);
    return n ? `Dentro: ${n} ${n === 1 ? 'oggetto' : 'oggetti'} · ${litresText(litresIn(l))} di ${CASE_LITRES} litri` : 'È vuota: puoi metterci dentro i tuoi oggetti.';
  }

  /** Sposta un oggetto; ritorna quanti pezzi (0 = non si può, con il motivo nella riga in fondo). */
  move(dir, id, qty, quiet = false) {
    const st = this.game.state, box = this.list();
    let n = qty;
    if (dir === 'in' && this.place.kind === 'case') {
      if (CASE_NO[id]) { if (!quiet) this.tip(CASE_NO[id], true); return 0; }
      n = Math.min(n, Math.floor((CASE_LITRES - litresIn(box) + 1e-6) / litresOf(id)));
      if (n <= 0) { if (!quiet) this.tip('La valigia è piena: togli qualcosa.', true); return 0; }
    }
    const done = dir === 'in' ? st.moveItems(st.inventory, box, id, n) : st.moveItems(box, st.inventory, id, n);
    if (done) {
      if (this.stage) this.stage.moved(dir, id); else if (!quiet) (dir === 'in' ? audio.itemDown(id) : audio.itemUp(id));
      if (!quiet && done < qty && dir === 'in') this.tip('Ci sta solo una parte: la valigia è piena.', true);
    }
    return done;
  }

  onAction(a, d) {
    const st = this.game.state;
    if (a === 'close') { this.close(); return; }
    if (a === 'carry') { this.close(false, true); return; }
    if (a === 'mode') { this.all = d.m === 'all'; audio.click(); this.sync(); return; }
    if (a === 'drawer') {
      const i = Number(d.i);
      if (i === this.drawer) return;
      this.drawer = i;
      if (this.stage) this.stage.switchTo(i); else audio.drawer(true);
      this.sync(true);
      return;
    }
    if (a === 'in' || a === 'out') {
      const from = a === 'in' ? st.inventory : this.list(), it = from.find((x) => x.id === d.id);
      if (!it) return;
      if (!this.move(a, d.id, this.all ? it.qty : 1)) { audio.error(); return; }
    } else if (a === 'fill') {
      let left = false, n = 0;
      for (const it of st.inventory.filter((x) => storable(x.id))) { const q = it.qty, k = this.move('in', it.id, q, true); n += k; if (k < q) left = true; }
      if (!n) { this.tip('Qui non ci sta altro: il resto rimane con te.', true); audio.error(); return; }
      if (left) this.tip('Il resto non ci sta e rimane con te.', true);
      if (!this.stage) audio.itemDown();
    } else if (a === 'empty') {
      for (const it of this.list().slice()) this.move('out', it.id, it.qty, true);
      if (!this.stage) audio.itemUp();
    }
    this.sync();
  }

  /* ---------- Apertura e chiusura ---------- */
  /**
   * place = { kind: 'case', at: 'hand' | 'home' | 'hotel', node } (node = la valigia nell'angolo o sul portavaligie) oppure
   * { kind: 'chest', key, unit } (unit = { art, x, y, z, rotY } di Interior.chest).
   */
  open(place) {
    const g = this.game, pl = g.player, why = this.whyNot();
    if (why) { g.toast(why, 2200); return false; }
    if (g.tabMenu.phoneOpen) g.tabMenu.closePhone(true);
    if (g.tabMenu.isOpen) g.closeTabMenu();
    this.place = place;
    this.isOpen = true;
    // Si apre il primo cassetto con qualcosa dentro (o quello in alto)
    this.drawer = place.kind === 'chest' ? Math.max(0, g.state.drawersOf(place.key).findIndex((x) => x.length)) : 0;
    g.openUi('store');
    pl.aiming = false;
    const spot = g.wallet.handsFree && pl.pose === 'auto' ? this.spotFor(place) : null;
    this.el.classList.toggle('flat', !spot);
    this.build();
    this.el.classList.remove('hidden');
    this.share = clamp(this.el.firstElementChild.offsetWidth / window.innerWidth, 0.2, 0.55);
    if (spot) {
      pl.forcedHeld = null;
      pl.setHeld(null);
      this.stage = new Stage(this, place, spot);
      this.stage.drawer = this.drawer;
      this.stage.from = this.stage.to = this.stage.standing(this.stage.poseFor(this.drawer));
      g.cameraOverride = this.stage._camera;
      this.stage.begin();
    } else if (place.kind === 'case') audio.zip(true); else audio.drawer(true);
    return true;
  }

  /** take = la valigia posata resta in mano. */
  close(now = false, take = false) {
    if (!this.isOpen) return;
    const g = this.game;
    this.isOpen = false;
    this.el.classList.add('hidden');
    clearTimeout(this.tipT);
    forgetSearch('store');
    g.closeUi('store');
    if (take) g.toggleLuggage(this.place.at);
    if (!this.stage) { if (this.place.kind === 'case') audio.zip(false); else audio.drawer(false); this.done(); return; }
    this.stage.end(take);
    if (now) this.done();
  }

  /** Scena finita: mani, valigia e camera di nuovo al gioco. */
  done() {
    const g = this.game, pl = g.player;
    if (this.stage) {
      this.stage.finish();
      this.stage = null;
      pl.forcedHeld = undefined;
      pl.updateHeld(g.state.equipped);
    }
    g.syncLuggage();
    this.place = null;
  }

  update(dt) {
    const g = this.game, s = this.stage;
    if (!s && !this.isOpen) return;
    if (g.knockdown || g.transitioning || g.paradise || g.inferno || g.action || (s && s.pl.pose !== 'stand')) { if (this.isOpen) this.close(true); else this.done(); return; }
    if (!s) return;
    s.update(dt);
    if (s.done) this.done();
  }

  dispose() {
    window.removeEventListener('keydown', this._key, true);
    clearTimeout(this.tipT);
    if (this.stage) { this.stage.finish(); this.stage = null; }
    this.isOpen = false;
    this.el.remove();
  }

  /* ---------- Dove si apre ---------- */
  spotFor(place) {
    const pl = this.game.player;
    if (place.kind === 'chest') {
      const { x, y, z, rotY } = place.unit, f = CHEST.D / 2;
      return { pos: V(x + Math.sin(rotY) * f, y, z + Math.cos(rotY) * f), yaw: rotY + Math.PI, base: 0, max: 0 };
    }
    if (place.at === 'hotel') {
      const p = place.node.getWorldPosition(V()), dir = V(0, 0, 1).applyQuaternion(place.node.getWorldQuaternion(new THREE.Quaternion())), y = pl.feet.y;
      return { pos: V(p.x, y, p.z), yaw: Math.atan2(dir.x, dir.z), base: p.y - y, max: 0.77 };
    }
    if (place.at === 'home') {
      // Angolo della valigia: la si corica lì dove sta, con il coperchio contro la parete
      const p = place.node.getWorldPosition(V());
      return this.rest({ pos: V(p.x, pl.feet.y, p.z), yaw: place.node.userData.yaw || 0, base: 0, max: 0.77 }, place.node);
    }
    return this.groundSpot();
  }

  /**
   * Altezza a cui poggiano i piedini della valigia: asfalto, tappeti e pavimentazioni disegnate stanno fino a qualche
   * centimetro sopra il piano fisico (raggi solo sulle mesh che passano sotto la valigia).
   */
  rest(spot, skip = null) {
    const g = this.game, { x, y, z } = spot.pos, area = new THREE.Box3(V(x - 0.36, y - 0.05, z - 0.36), V(x + 0.36, y + 0.08, z + 0.36)), b = new THREE.Box3(), list = [];
    const visit = (o) => {
      if (!o.visible || o === skip) return;
      if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o.material && !o.material.transparent) {
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        if (b.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld).intersectsBox(area)) list.push(o);
      }
      for (const c of o.children) visit(c);
    };
    visit(g.interior ? g.interior.group : g.world.root);
    const ray = new THREE.Raycaster(V(), V(0, -1, 0), 0, 0.14), s = Math.sin(spot.yaw), c = Math.cos(spot.yaw);
    let rise = 0;
    for (const [dx, dz] of [[0, 0], [-0.24, -0.17], [0.24, -0.17], [-0.24, 0.17], [0.24, 0.17]]) {
      ray.ray.origin.set(x + s * dz + c * dx, y + 0.07, z + c * dz - s * dx);
      const h = ray.intersectObjects(list, false)[0];
      if (h) rise = Math.max(rise, h.point.y - y);
    }
    spot.base = rise + CASE.FOOT;
    return spot;
  }

  /** Spazio libero e in piano davanti al personaggio (prima la direzione in cui guarda, poi le altre), o null. */
  groundSpot() {
    const g = this.game, pl = g.player, f = pl.feet, res = new CANNON.RaycastResult(), A = new CANNON.Vec3(), B = new CANNON.Vec3();
    const mask = { collisionFilterMask: GROUPS.WORLD | GROUPS.VEHICLE | GROUPS.NPC, skipBackfaces: true }, floor = { collisionFilterMask: GROUPS.WORLD, skipBackfaces: true };
    const hit = (ax, ay, az, bx, by, bz, o) => { A.set(ax, ay, az); B.set(bx, by, bz); res.reset(); g.physics.raycastClosest(A, B, o, res); return res.hasHit; };
    const dist = LAY * (0.55 + 0.45 * (pl.mesh.userData.scale || 1));
    for (const n of [0, 1, -1, 2, -2, 3, -3, 4]) {
      const yaw = pl.facing + (n * Math.PI) / 4, s = Math.sin(yaw), c = Math.cos(yaw), at = (x, z) => [f.x + s * z + c * x, f.z + c * z - s * x];
      let ok = true, sum = 0, lo = 1e9, hi = -1e9;
      const y = [];
      for (const [x, z] of [[0, dist], [-0.29, dist - 0.2], [0.29, dist - 0.2], [-0.29, dist + 0.21], [0.29, dist + 0.21]]) {
        const [px, pz] = at(x, z);
        if (!hit(px, f.y + 0.9, pz, px, f.y - 0.5, pz, floor)) { ok = false; break; }
        const h = res.hitPointWorld.y;
        y.push(h); sum += h; lo = Math.min(lo, h); hi = Math.max(hi, h);
      }
      if (!ok || hi - lo > 0.07 || Math.abs(sum / y.length - f.y) > 0.12) continue;
      // Niente ostacoli tra il personaggio e il bordo lontano, né dove si alza il coperchio
      for (const [x, h] of [[0, 0.16], [-0.27, 0.16], [0.27, 0.16], [0, 0.45], [-0.24, 0.45], [0.24, 0.45]]) {
        const [ax, az] = at(x, 0.12), [bx, bz] = at(x, dist + 0.42);
        if (hit(ax, f.y + h, az, bx, f.y + h, bz, mask)) { ok = false; break; }
      }
      if (!ok) continue;
      const [ax, az] = at(-0.36, dist), [bx, bz] = at(0.36, dist);
      if (hit(ax, f.y + 0.16, az, bx, f.y + 0.16, bz, mask) || hit(bx, f.y + 0.16, bz, ax, f.y + 0.16, az, mask)) continue;
      const [px, pz] = at(0, dist);
      return this.rest({ pos: V(px, hi, pz), yaw, base: 0, max: 1 });
    }
    return null;
  }

  /* ---------- Pannello ---------- */
  build() {
    const c = this.place.kind === 'case', title = c ? 'Valigia' : 'Cassettiera';
    this.el.innerHTML = `<div class="wl-panel st-panel" role="dialog" aria-label="${title}">
      <div class="wl-head"><b>${title}</b><button class="wl-x" data-st="close" aria-label="Chiudi">✕</button></div>
      ${c ? '<div class="st-room"><div class="st-bar"><i></i></div><span></span></div>'
    : `<div class="st-chest">${TABS.map((t, i) => `<button data-st="drawer" data-i="${i}"><span>${t}</span><b data-notr></b></button>`).join('')}</div>`}
      <div class="wl-body"></div>
      <div class="st-foot">
        <div class="st-mode"><button data-st="mode" data-m="one">Uno alla volta</button><button data-st="mode" data-m="all">Tutta la pila</button></div>
        ${c && this.place.at !== 'hand' ? '<button class="st-take" data-st="carry">Prendi la valigia</button>' : ''}
      </div>
      <p class="wl-tip" role="status"></p>
    </div>`;
    this.tip();
    this.sync(true);
  }

  /** Riga in fondo: spiegazione, oppure per qualche secondo il motivo di un rifiuto. */
  tip(text = '', warn = false) {
    const p = this.el.querySelector('.wl-tip');
    if (!p) return;
    clearTimeout(this.tipT);
    p.textContent = text || HINT[this.place.kind];
    p.classList.toggle('warn', warn);
    if (text) this.tipT = setTimeout(() => { if (this.isOpen) this.tip(); }, 3200);
  }

  /** Riga di oggetti: a = 'in' (da riporre) | 'out' (da riprendere). */
  tiles(list, a) {
    const st = this.game.state, c = this.place.kind === 'case';
    return list.map((it) => {
      const info = itemInfo(it.id), no = a === 'in' && c && CASE_NO[it.id], worn = a === 'in' && (st.equipped === it.id || st.helmet === it.id);
      return `<button class="inv-tile ${worn ? 'worn' : ''} ${no ? 'st-no' : ''}" data-st="${a}" data-id="${it.id}"${no ? ` title="${no}"` : ''}>
        <span class="t-ico">${info.icon || '📦'}</span><span class="t-name">${esc(info.name)}</span>${it.qty > 1 ? `<span class="t-qty">x${it.qty}</span>` : ''}
      </button>`;
    }).join('');
  }

  /** Ridisegna gli elenchi (la posizione dello scorrimento e la ricerca restano). */
  sync(top = false) {
    if (!this.isOpen) return;
    const st = this.game.state, c = this.place.kind === 'case', E = (s) => this.el.querySelector(s), box = this.list(), mine = st.inventory.filter((it) => storable(it.id)), body = E('.wl-body');
    const y = body.scrollTop, focus = searchHasFocus(this.el);
    body.innerHTML = `
      <div class="list-title st-h"><span>${c ? 'Nella valigia' : 'Nel cassetto'}</span>${box.length ? '<button data-st="empty">Svuota</button>' : ''}</div>
      <div class="inv-tiles">${this.tiles(box, 'out') || `<p class="muted">${c ? 'La valigia è vuota.' : 'Il cassetto è vuoto.'}</p>`}</div>
      <div class="list-title st-h"><span>Con te</span>${mine.length ? '<button data-st="fill">Metti tutto</button>' : ''}</div>
      <div class="inv-tiles">${this.tiles(mine, 'in') || '<p class="muted">Non hai altro da riporre.</p>'}</div>`;
    attachListSearch(body, { key: 'store', min: 12, placeholder: 'Cerca un oggetto…', focus });
    body.scrollTop = top ? 0 : y;
    this.el.querySelectorAll('[data-st="mode"]').forEach((b) => b.classList.toggle('on', (b.dataset.m === 'all') === this.all));
    if (c) {
      const l = litresIn(box);
      E('.st-bar i').style.width = `${Math.min(100, (l / CASE_LITRES) * 100)}%`;
      E('.st-room span').textContent = `${litresText(l)} di ${CASE_LITRES} litri`;
    } else {
      this.el.querySelectorAll('[data-st="drawer"]').forEach((b, i) => {
        const n = this.list(i).reduce((s, it) => s + it.qty, 0);
        b.classList.toggle('on', i === this.drawer);
        b.querySelector('b').textContent = n || '';
      });
    }
  }
}

/** Litri senza decimali: un oggetto piccolo conta almeno 1. */
const litresText = (l) => (l > 0 ? Math.max(1, Math.round(l)) : 0);

/* ---------------------------------------------------------------------------------------------------------------
   Amici in multiplayer (remoteplayers.js): chi si china si vede con la valigia o il cassetto aperti e le mani al lavoro
   --------------------------------------------------------------------------------------------------------------- */
const r3 = (v) => Math.round(v * 1000) / 1000;
const STOOP = ['y', 'l', 'r', 'ul', 'ur', 'hl', 'hr', 'lean', 'yaw', 'roll', 'head'];
const STOOP_LIM = [[0.3, 1], [-0.6, 0.6], [-0.6, 0.6], [0, 0.2], [0, 0.2], [0, 1.6], [0, 1.6], [0, 1.5], [-0.6, 0.6], [-0.6, 0.6], [-0.3, 0.8]];
/**
 * Stato da inviare: sq = posa 'stoop' (valori di STOOP), sh = le due mani (Stage.handsWire), sc = valigia [x, y, z,
 * imbardata, inclinazione, apertura], sd = apertura dei tre cassetti. Il contenuto resta privato.
 */
export function storeState(svc) {
  const s = svc.stage, p = svc.game.player.stoop;
  if (!s || !p) return null;
  const out = { sq: STOOP.map((k) => r3(p[k])), sh: s.handsWire() };
  if (s.kind === 'chest') out.sd = s.k.map((k) => r3(k.v));
  if (s.case) {
    const c = s.case.root, x = _v.set(1, 0, 0).applyQuaternion(s.cp.Q);
    out.sc = [c.position.x, c.position.y, c.position.z, s.spot.yaw, Math.asin(clamp(x.y, -1, 1)), s.lid.v].map(r3);
  }
  return out;
}

const num = (v, a, b) => (Number.isFinite(v) ? clamp(v, a, b) : 0);
const HAND_N = 8; // valori per mano in sh: x, y, z, quaternione, raggio della presa
/** Ripulisce i campi ricevuti dalla rete. */
export function cleanStore(s) {
  const out = { sq: null, sh: null, sc: null, sd: null };
  if (Array.isArray(s.sq) && s.sq.length === STOOP.length) out.sq = s.sq.map((v, i) => num(v, STOOP_LIM[i][0], STOOP_LIM[i][1]));
  if (Array.isArray(s.sh) && s.sh.length === HAND_N * 2) out.sh = s.sh.map((v, i) => (i % HAND_N < 3 ? num(v, -2, 2) : i % HAND_N < 7 ? num(v, -1, 1) : num(v, 0, 60)));
  if (Array.isArray(s.sc) && s.sc.length === 6) out.sc = [num(s.sc[0], -9999, 9999), num(s.sc[1], -9999, 9999), num(s.sc[2], -9999, 9999), num(s.sc[3], -7, 7), num(s.sc[4], -1.6, 1.6), num(s.sc[5], 0, 1)];
  if (Array.isArray(s.sd) && s.sd.length === 3) out.sd = s.sd.map((v) => num(v, 0, 1));
  return out;
}
/** Tra due pacchetti: posa, mani, valigia e cassetti interpolati in s (stato già mescolato da remoteplayers.js). */
export function blendStore(s, A, B, k) {
  for (const f of ['sq', 'sc', 'sd']) if (A[f] && B[f]) s[f] = A[f].map((v, i) => lerp(v, B[f][i], k));
  if (A.sh && B.sh) {
    s.sh = A.sh.map((v, i) => (i % HAND_N === 7 ? (k < 0.5 ? v : B.sh[i]) : lerp(v, B.sh[i], k)));
    for (let h = 3; h < HAND_N * 2; h += HAND_N) {
      _q.fromArray(A.sh, h);
      _q2.fromArray(B.sh, h);
      _q.slerp(_q2, k).toArray(s.sh, h);
    }
  }
}
export const stoopOf = (sq) => (sq ? Object.fromEntries(STOOP.map((k, i) => [k, sq[i]])) : null);

/** Mani di un amico chino, con la stessa interfaccia di un pasto ({ rig, i, t } dell'animatore). */
class FriendHands {
  constructor(mesh) { this.mesh = mesh; this.v = null; this.bow = 0; this.main = null; this.off = null; }
  get id() { return 'store'; }
  get two() { return true; }
  get bites() { return 1; }
  get grasp() { return this.main; }
  get offGrasp() { return this.off; }

  set(sh, sq) {
    this.v = sh;
    this.bow = sq[STOOP.length - 1];
    const grip = (r, old) => (r > 0 ? (old && old.mm === r ? old : { ...gripAt(r / 1000, 'cyl'), mm: r }) : null);
    this.main = grip(sh[HAND_N - 1], this.main);
    this.off = grip(sh[HAND_N * 2 - 1], this.off);
    return this;
  }

  head(i, t, out) { out.jaw = out.pucker = out.look = out.spineX = 0; out.headX = 0.6 * this.bow; return out; }

  arms(i, t, mouth, o, solveOff) {
    const { spine } = this.mesh.userData;
    spine.updateWorldMatrix(true, false);
    _m2.copy(spine.matrixWorld).invert().multiply(this.mesh.matrixWorld).decompose(_p, _qs, _s);
    [o.main, o.off].forEach((g, h) => {
      g.H.fromArray(this.v, h * HAND_N).applyMatrix4(_m2);
      g.Q.fromArray(this.v, h * HAND_N + 3).normalize().premultiply(_qs);
      g.p.set(0, 0, 0);
      g.s = h ? 0.2 : -0.2;
    });
    solveOff(o.off);
  }
}
export function friendHands(av, s) {
  if (!s.sq || !s.sh) return null;
  if (!av.storeRig || av.storeRig.mesh !== av.mesh) av.storeRig = new FriendHands(av.mesh);
  return { rig: av.storeRig.set(s.sh, s.sq), i: 0, t: 0 };
}

/** Cassetti che un amico tiene aperti nello stesso interno (unit = cassettiera che vedi tu; la tua scena ha la precedenza). */
export function friendDrawers(av, svc, unit, sd, dt = 0) {
  const old = av.chestFx, mine = (u) => !!(u && svc && svc.stage && svc.stage.place.unit === u);
  if (old && (!sd || old !== unit)) { if (!mine(old)) old.art.reset(); av.chestFx = null; }
  if (!sd || !unit || mine(unit)) return;
  av.chestFx = unit;
  sd.forEach((v, i) => { unit.art.setOpen(i, v); unit.art.swing(i, dt); });
}

/** Mostra (o toglie, con sc = null) la valigia aperta di un amico. */
export function friendCase(av, scene, sc, dt = 1) {
  if (!sc) {
    if (av.caseFx) { av.caseFx.root.removeFromParent(); disposeObject3D(av.caseFx.root); av.caseFx = null; }
    return;
  }
  if (!av.caseFx) {
    av.caseFx = new Suitcase();
    av.caseFx.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    av.caseLid = sc[5];
    scene.add(av.caseFx.root);
  }
  const r = av.caseFx.root;
  r.position.set(sc[0], sc[1], sc[2]);
  r.quaternion.setFromAxisAngle(UP, sc[3]).multiply(_q2.setFromAxisAngle(_v.set(0, 0, 1), sc[4]));
  av.caseLid += (sc[5] - av.caseLid) * Math.min(1, dt * 12);
  av.caseFx.setOpen(av.caseLid < 0.004 ? 0 : av.caseLid);
}
