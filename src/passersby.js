// I passanti dei marciapiedi: giro dell'isolato (si tiene la destra), attraversamenti sulle strisce quando il semaforo lo
// permette o la strada è libera, soste col telefono, chiacchiere davanti ai palazzi, qualcuno che corre.
// Attorno a te ce ne sono tanti quanti ne regge il preset grafico (CROWD_TIERS di graphics-quality.js): ricompaiono fuori
// dalla tua vista e chi resta lontano torna da un'altra parte. Vicino a te sono persone vere (makePerson e corpo fisico),
// più in là istanze leggere dello stesso aspetto (folk.js). I 52 passanti di sempre girano per tutta la città come prima.
import * as THREE from 'three';
import { BLOCK, GRID, CELL, HALF, RINGS, SIDEWALK_H, isSignalized, isRoundabout } from './world.js';
import { randomLook, makeHeldItem, mountHeld } from './characters.js';
import { FolkCrowd, folkOf, gaitRate } from './folk.js';
import { MOBILE } from './settings.js';
import { disposeObject3D } from './ui.js';

const Y = SIDEWALK_H;
const INNER = BLOCK / 2 - 3.3, OUTER = BLOCK / 2 - 2.4, MIDDLE = BLOCK / 2 - 2.9; // corsie del marciapiede (dal centro dell'isolato)
const WALL = BLOCK / 2 - 4.5; // chi si ferma a chiacchierare sta contro le facciate
const KERB = BLOCK / 2 - 0.65, STEP_DOWN = BLOCK / 2 + 0.5, ZEBRA = BLOCK / 2 - 2; // attesa, primo passo sull'asfalto, mezzeria delle strisce
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const MIN = -RINGS, MAX = GRID + RINGS - 1; // isolati della città (centro e quartieri)
const RED = 17; // s di rosso di ogni asse (LIGHT_GREEN + LIGHT_YELLOW di world.js)
const BODY_IN = 42, BODY_OUT = 50; // m: corpo fisico solo per chi può toccarti
const OLD_NEAR = MOBILE ? 55 : 75; // senza folla leggera (niente WebGL2) si torna alla distanza di sempre
const EVENT_FULL = 85; // m: chi cade o telefona alla polizia è sempre una persona vera
const FLEE_SPEED = 5.4, JOG_SPEED = 4.1;
const blockCenter = (i) => -HALF + i * CELL + CELL / 2;
const blockOf = (v) => Math.min(MAX, Math.max(MIN, Math.round((v + HALF - CELL / 2) / CELL)));
const central = (i) => i >= 0 && i < GRID;
const rnd = Math.random;
const between = (a, b) => a + rnd() * (b - a);

export class Passersby {
  /** npcs = NpcManager: crea le persone (create), conosce i muri (free) e tiene l'elenco `pedestrians`. */
  constructor(npcs) {
    this.npcs = npcs;
    this.game = null;
    this.folk = null;
    this.people = 0; // quanti ne vogliamo attorno a te
    this.full = OLD_NEAR;
    this.reach = OLD_NEAR;
    this.fullNow = OLD_NEAR; // si stringe da sola quando attorno a te c'è troppa gente
    this.count = 0; // quanti ce ne sono (senza contare i 52 che girano tutta la città)
    this.pool = [];
    this.lanes = new Map(); // isolato e verso → corsia libera da ostacoli
    this.road = []; // chi è sulla carreggiata (per il traffico)
    this.t = 0;
    this.me = { pos: null, speed: 0, facing: 0 }; // il giocatore a piedi, per chi deve girargli attorno
  }

  /** La partita è pronta: folla leggera se il dispositivo la regge. */
  join(game) {
    this.game = game;
    if (FolkCrowd.supported(game.renderer)) {
      this.folk = new FolkCrowd(game.world.root);
      for (const n of this.npcs.pedestrians) n.folk = folkOf(n.look);
    }
  }

  setCrowd({ people, full, reach }) {
    if (!this.folk) return; // persone intere fino a OLD_NEAR, nessuno in più
    this.people = people;
    this.full = this.fullNow = full;
    this.reach = reach;
  }

  /* ---------- Percorsi ---------- */
  /** Corsia dell'isolato (r, c) nel verso dir: chi si incrocia tiene la destra; dove c'è un ostacolo si passa al centro. */
  laneOf(r, c, dir) {
    const key = `${r}|${c}|${dir}`;
    let lane = this.lanes.get(key);
    if (lane) return lane;
    lane = dir > 0 ? INNER : OUTER;
    const cx = blockCenter(c), cz = blockCenter(r);
    for (let k = 0; k < 4; k++) {
      const a = CORNERS[k], b = CORNERS[(k + 1) % 4];
      if (!this.npcs.free(cx + a[0] * lane, cz + a[1] * lane, cx + b[0] * lane, cz + b[1] * lane)) { lane = MIDDLE; break; }
    }
    this.lanes.set(key, lane);
    return lane;
  }

  /** Mette il passante sul giro dell'isolato (r, c): dir = verso, idx = angolo verso cui cammina. */
  setLoop(n, r, c, dir, idx) {
    n.block = [r, c];
    n.dir = dir;
    n.idx = (idx + 4) % 4;
    n.lane = this.laneOf(r, c, dir);
  }

  corner(n, k = n.idx, out = new THREE.Vector3()) {
    const [r, c] = n.block, [sx, sz] = CORNERS[(k + 4) % 4];
    return out.set(blockCenter(c) + sx * n.lane, Y, blockCenter(r) + sz * n.lane);
  }

  /** Cammina fino all'angolo, poi decide se girare o attraversare. */
  leg(n) {
    n.walkTo([this.corner(n)], n.fleeT > 0 ? FLEE_SPEED : n.baseSpeed, () => {
      if (!(n.fleeT > 0) && rnd() < this.crossOdds(n) && this.tryCross(n)) return;
      n.idx = (n.idx + n.dir + 4) % 4;
      this.leg(n);
    });
  }

  /**
   * Quanto è probabile che attraversi invece di girare l'angolo: chi percorre la tua strada tende a tirare dritto e chi ci
   * arriva di traverso a imboccarla, così la via in cui ti trovi resta animata.
   */
  crossOdds(n) {
    if (!n.extra || !this.near) return 0.36;
    const [sx, sz] = this.near.streets, alongZ = CORNERS[n.idx][0] === CORNERS[(n.idx - n.dir + 4) % 4][0];
    const onX = sx !== null && Math.abs(n.pos.x - sx) < 14, onZ = sz !== null && Math.abs(n.pos.z - sz) < 14;
    if (!onX && !onZ) return 0.36;
    return (alongZ ? onX : onZ) ? 0.78 : 0.12;
  }

  /** All'angolo: un attraversamento possibile (dritto davanti, più spesso, o di lato)? Solo sulle strisce, mai alle rotatorie. */
  tryCross(n) {
    const [r, c] = n.block, [sx, sz] = CORNERS[n.idx], prev = CORNERS[(n.idx - n.dir + 4) % 4];
    const i = c + (sx > 0 ? 1 : 0), j = r + (sz > 0 ? 1 : 0);
    if (isRoundabout(i, j)) return false;
    const list = [];
    if (central(r) && i >= 0 && i <= GRID) list.push([0, r, c + sx]); // si cammina lungo X, oltre la strada nord-sud
    if (central(c) && j >= 0 && j <= GRID) list.push([1, r + sz, c]); // lungo Z, oltre la strada est-ovest
    if (!list.length) return false;
    const straight = prev[0] !== sx ? 0 : 1;
    let w = list.find((o) => o[0] === straight);
    if (!w || (list.length > 1 && rnd() < 0.2)) w = list.find((o) => o !== w) || w;
    // Sulle strisce si tiene la destra; al cordolo ognuno ha il suo posto (due affiancati, poi in fila)
    const go = w[0] === 0 ? sx : sz, right = w[0] === 0 ? go * sz : -go * sx;
    const taken = new Set();
    for (const o of this.npcs.pedestrians) if (o !== n && o.cross && !o.cross.on && o.cross.i === i && o.cross.j === j && o.cross.axis === w[0] && o.cross.go === go && o.cross.right === right) taken.add(o.cross.spot);
    let spot = 0;
    while (taken.has(spot) && spot < 7) spot++;
    if (spot > 6) return false; // c'è già la coda: si tira dritto
    const line = ZEBRA + right * (spot % 2 ? 0.62 : 0.14) + (right < 0 ? -0.02 : 0), cx = blockCenter(c), cz = blockCenter(r), kerb = KERB - Math.floor(spot / 2) * 0.62;
    // Punti dell'attraversamento: a = distanza dal centro dell'isolato lungo la direzione di marcia
    const at = (a, y) => (w[0] === 0 ? new THREE.Vector3(cx + sx * a, y, cz + sz * line) : new THREE.Vector3(cx + sx * line, y, cz + sz * a));
    n.cross = { axis: w[0], i, j, go, right, spot, to: [w[1], w[2]], corner: [sx, sz], at, far: at(CELL, Y), on: false, wait: false, t: 0, check: 0, speed: Math.max(1.6, n.baseSpeed * 1.22) };
    n.walkTo([at(kerb, Y)], n.baseSpeed, () => { if (n.cross) n.cross.wait = true; });
    return true;
  }

  /** Via libera? Al semaforo si parte solo con il rosso per le auto e il tempo per arrivare di là; altrove si guarda la strada. */
  canGo(n) {
    const X = n.cross, g = this.game, tr = g && g.traffic;
    const near = X.at(BLOCK / 2 + 3.6, 0), far = X.at(CELL - BLOCK / 2 - 3.6, 0);
    if (isSignalized(X.i, X.j) && g) {
      const since = g.world.redSince(X.axis, g.elapsed);
      if (since < 0.5 || since > RED - (CELL - BLOCK + 1.4) / X.speed - 0.4) return false;
      return !tr || (tr.clearFor(near.x, near.z, 1.1) && tr.clearFor(far.x, far.z, 1.6));
    }
    // Dopo una lunga attesa ci si fa avanti: le auto si fermano davanti alle strisce
    const k = X.t > 9 ? 0.5 : 1;
    return !tr || (tr.clearFor(near.x, near.z, 3.6 * k) && tr.clearFor(far.x, far.z, 5.2 * k));
  }

  updateCross(n, dt) {
    const X = n.cross;
    if (!X.wait) return;
    X.t += dt;
    n.lookTarget = X.far;
    if ((X.check -= dt) > 0) return;
    X.check = 0.3;
    if (this.canGo(n)) {
      X.wait = false;
      X.on = true;
      n.lookTarget = null;
      const end = CELL - KERB;
      n.walkTo([X.at(STEP_DOWN, 0), X.at(CELL - STEP_DOWN, 0), X.at(end, Y)], X.speed, () => {
        const [sx, sz] = X.corner, k = CORNERS.findIndex((o) => (X.axis === 0 ? o[0] === -sx && o[1] === sz : o[0] === sx && o[1] === -sz));
        n.cross = null;
        // Di là: spesso si tira dritto, altrimenti si gira
        const on = CORNERS[(k + 1) % 4], ahead = X.axis === 0 ? on[0] === sx : on[1] === sz;
        const dir = (rnd() < 0.62) === ahead ? 1 : -1;
        this.setLoop(n, X.to[0], X.to[1], dir, k + dir);
        this.leg(n);
      });
    } else if (X.t > 36) { // troppo traffico: continua dalla sua parte
      this.dropCross(n);
      n.idx = (n.idx + n.dir + 4) % 4;
      this.leg(n);
    }
  }

  dropCross(n) {
    n.cross = null;
    n.lookTarget = null;
  }

  /* ---------- Soste ---------- */
  /** Si ferma: 'phone' (telefono in mano), 'look' (si guarda attorno) o 'chat' (parla con mate). */
  rest(n, kind, seconds, mate = null) {
    n.pause = { kind, t: seconds, mate, item: null };
    if (n.path) { n.savedPath = { path: n.path, idx: n.pathIdx, cb: n.onArrive }; n.path = null; }
    if (kind === 'phone') n.pose = 'phone';
    n.lookTarget = mate ? mate.pos : kind === 'look' ? { x: n.pos.x + between(-6, 6), z: n.pos.z + between(-6, 6) } : null;
  }

  wake(n) {
    const P = n.pause;
    if (!P) return;
    n.pause = null;
    if (n.pose === 'phone') n.pose = 'auto';
    this.pocket(P);
    n.lookTarget = null;
    n.nextRest = between(25, 110);
    if (P.kind === 'chat') {
      if (P.mate && P.mate.pause && P.mate.pause.mate === n) P.mate.pause.t = Math.min(P.mate.pause.t, 0.6);
      n.savedPath = null;
      if (!n.fall) this.rejoin(n);
    }
  }

  pocket(P) {
    if (!P.item) return;
    if (P.item.parent) P.item.parent.remove(P.item);
    disposeObject3D(P.item);
    P.item = null;
  }

  /** Riprende il giro dell'isolato dal punto più vicino, allontanandosi da (x, z) se indicato. */
  rejoin(n, x = null, z = null) {
    this.dropCross(n);
    const r = blockOf(n.pos.z), c = blockOf(n.pos.x), cx = blockCenter(c), cz = blockCenter(r);
    const dx = n.pos.x - cx, dz = n.pos.z - cz;
    // Lato più vicino: 0 = nord, 1 = est, 2 = sud, 3 = ovest (tra l'angolo k e il successivo)
    const side = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 1 : 3) : dz > 0 ? 2 : 0;
    const a = CORNERS[side], b = CORNERS[(side + 1) % 4];
    let dir = n.dir || 1;
    if (x != null) dir = Math.hypot(cx + b[0] * MIDDLE - x, cz + b[1] * MIDDLE - z) >= Math.hypot(cx + a[0] * MIDDLE - x, cz + a[1] * MIDDLE - z) ? 1 : -1;
    this.setLoop(n, r, c, dir, dir > 0 ? side + 1 : side);
    const L = n.lane, cl = (v) => Math.min(L, Math.max(-L, v));
    const px = side === 1 ? L : side === 3 ? -L : cl(dx), pz = side === 0 ? -L : side === 2 ? L : cl(dz);
    n.walkTo([{ x: cx + px, y: Y, z: cz + pz }], n.fleeT > 0 ? FLEE_SPEED : Math.min(2.2, n.baseSpeed * 1.4), () => this.leg(n));
  }

  /** Spavento: di corsa lungo il marciapiede, lontano da (x, z). Chi è a metà strada finisce di attraversare di corsa. */
  flee(n, x, z) {
    if (n.pause) this.wake(n);
    n.savedPath = null;
    if (n.cross && n.cross.on) { n.walkSpeed = FLEE_SPEED; return; }
    this.rejoin(n, x, z);
  }

  calm(n) {
    if (n.path) n.walkSpeed = n.cross && n.cross.on ? n.cross.speed : n.baseSpeed;
  }

  /* ---------- Quanti e dove ---------- */
  /** Le strade in cui ti trovi (una, o due agli incroci): coordinate della mezzeria nord-sud (x) ed est-ovest (z), o null. */
  streets(p) {
    const line = (v) => { const l = Math.round((v + HALF) / CELL) * CELL - HALF; return Math.abs(v - l) < 15 ? l : null; };
    return [line(p.x), line(p.z)];
  }

  /** Il punto (x, z) è su uno dei due marciapiedi della tua strada? */
  onMyStreet(x, z) {
    const [sx, sz] = this.near.streets;
    return (sx !== null && Math.abs(x - sx) < 14) || (sz !== null && Math.abs(z - sz) < 14);
  }

  /** Marciapiedi attorno a te con il loro peso: molta più gente nella tua strada, meno nei quartieri e lontano. */
  sidesNear(p) {
    const B = this.near;
    if (B && B.reach === this.reach && Math.hypot(B.x - p.x, B.z - p.z) < 14) return B;
    const list = [], R = this.reach + 16;
    this.near = { x: p.x, z: p.z, reach: this.reach, list, streets: this.streets(p), share: 0, total: 0 };
    let weight = 0;
    const r0 = blockOf(p.z - R), r1 = blockOf(p.z + R), c0 = blockOf(p.x - R), c1 = blockOf(p.x + R);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const d = Math.hypot(blockCenter(c) - p.x, blockCenter(r) - p.z);
      if (d > R + BLOCK * 0.6) continue;
      const w = central(r) && central(c) ? 1 : 0.42;
      weight += w * (d < R - BLOCK / 2 ? 1 : 0.5);
      for (let side = 0; side < 4; side++) {
        const a = CORNERS[side], b = CORNERS[(side + 1) % 4], x = blockCenter(c) + ((a[0] + b[0]) / 2) * MIDDLE, z = blockCenter(r) + ((a[1] + b[1]) / 2) * MIDDLE;
        this.near.total += w * (this.onMyStreet(x, z) ? 9 : 1) * (1 - 0.6 * Math.min(1, Math.hypot(x - p.x, z - p.z) / R));
        list.push({ r, c, side, upTo: this.near.total });
      }
    }
    // Quanti isolati stanno in un cerchio di raggio R: vicino ai confini della città la gente è di meno
    const all = (Math.PI * R * R) / (CELL * CELL);
    this.near.share = Math.min(1, weight / (all * 0.86));
    return this.near;
  }

  /** Quanti passanti attorno a te: meno nei quartieri e a notte fonda, nessuno fuori città. */
  target(p) {
    const h = this.game ? this.game.hour : 12;
    const night = h < 0.5 || h >= 6.5 ? 1 : h < 1.5 ? 1 - 0.45 * (h - 0.5) : h > 5.5 ? 0.55 + 0.45 * (h - 5.5) : 0.55;
    return Math.round(this.people * this.sidesNear(p).share * night);
  }

  /** Un passante in più in un punto che non vedi (first = riempimento iniziale, ovunque). Ritorna quanti ne sono comparsi. */
  spawn(p, first) {
    const { list, total } = this.sidesNear(p), tr = this.game && this.game.traffic;
    for (let tries = 0; list.length && tries < (first ? 24 : 6); tries++) {
      const pick = rnd() * total, B = list.find((o) => o.upTo >= pick) || list[list.length - 1], { side } = B;
      const dir = rnd() < 0.5 ? -1 : 1, a = CORNERS[side], b = CORNERS[(side + 1) % 4], t = between(0.06, 0.94);
      const chat = rnd() < 0.13, lane = chat ? WALL : this.laneOf(B.r, B.c, dir);
      const x = blockCenter(B.c) + (a[0] + (b[0] - a[0]) * t) * lane, z = blockCenter(B.r) + (a[1] + (b[1] - a[1]) * t) * lane;
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < (first ? 9 : 42) || d > this.reach + 14) continue;
      if (!first && d < this.reach - 6 && tr && !tr.hidden(x, z)) continue;
      if (this.crowdedAt(x, z)) continue;
      if (chat) {
        // Due che parlano contro la facciata, uno di fronte all'altro
        const ux = Math.sign(b[0] - a[0]), uz = Math.sign(b[1] - a[1]), x2 = x + ux * 1.05, z2 = z + uz * 1.05;
        if (t > 0.85 || t < 0.12 || !this.npcs.free(x - ux * 0.6, z - uz * 0.6, x2 + ux * 0.6, z2 + uz * 0.6, 0.3)) continue;
        const n = this.wakeOne(x, z, Math.atan2(ux, uz)), m = this.wakeOne(x2, z2, Math.atan2(-ux, -uz)), T = between(20, 75);
        for (const o of [n, m]) { o.dir = rnd() < 0.5 ? 1 : -1; o.block = [B.r, B.c]; }
        this.rest(n, 'chat', T, m);
        this.rest(m, 'chat', T, n);
        return 2;
      }
      const n = this.wakeOne(x, z, Math.atan2((b[0] - a[0]) * dir, (b[1] - a[1]) * dir));
      this.setLoop(n, B.r, B.c, dir, dir > 0 ? side + 1 : side);
      this.leg(n);
      n.speed = n.baseSpeed;
      return 1;
    }
    return 0;
  }

  crowdedAt(x, z) {
    for (const o of this.npcs.pedestrians) if (Math.abs(o.pos.x - x) < 2.4 && Math.abs(o.pos.z - z) < 2.4) return true;
    return false;
  }

  /** Una persona nuova (aspetto e nome diversi) messa in (x, z); il modello vero nasce solo se ti avvicini. */
  wakeOne(x, z, facing) {
    const look = randomLook(rnd), h = this.game ? this.game.hour : 12;
    const jog = h > 6 && h < 21 && rnd() < 0.05;
    if (jog) { look.sleeves = 'short'; look.shoes = 0xf0f0ee; look.glasses = false; }
    let n = this.pool.pop();
    if (n) n.reuse(look, x, Y, z, facing); else n = this.npcs.create(look, x, z, facing);
    n.folk = folkOf(look);
    n.kind = 'pedestrian';
    n.extra = true;
    n.baseSpeed = jog ? JOG_SPEED : between(1.1, 1.7);
    n.talkedDay = -1;
    n.gait = rnd() * 6;
    n.nextRest = jog ? 1e9 : between(8, 120);
    n.cross = n.pause = null;
    n.dist = 1e9;
    this.npcs.pedestrians.push(n);
    this.count++;
    return n;
  }

  /** Esce di scena: torna nella riserva, pronto a ricomparire altrove con un altro aspetto. */
  retire(n) {
    const L = this.npcs.pedestrians, k = L.indexOf(n);
    if (k >= 0) { L[k] = L[L.length - 1]; L.pop(); }
    if (n.pause) this.pocket(n.pause);
    n.pause = n.cross = null;
    this.show(n, false);
    this.solid(n, false);
    n.drop();
    this.pool.push(n);
    this.count--;
  }

  busy(n) { return !!(n.inConversation || n.calling || n.fall || n.downT > 0); }

  stream(p) {
    const want = this.target(p), out = this.reach + 30;
    for (const n of this.npcs.pedestrians) {
      if (!n.extra || this.busy(n)) continue;
      const d = Math.hypot(n.pos.x - p.x, n.pos.z - p.z);
      if (d > out) { this.retire(n); break; }
    }
    // Ce ne sono troppi (impostazioni, notte fonda, prestazioni): se ne va qualcuno che non vedi
    if (this.count > want + 2 && this.t > (this.trimAt || 0)) {
      this.trimAt = this.t + 0.25;
      const tr = this.game && this.game.traffic;
      const n = this.npcs.pedestrians.find((o) => o.extra && !this.busy(o) && o.dist > 38 && (o.dist > this.reach || !tr || tr.hidden(o.pos.x, o.pos.z)));
      if (n) this.retire(n);
    }
    // Chi cammina dove non puoi vederlo, in un'altra strada, si sposta poco alla volta verso la tua
    if (this.t > (this.churnAt || 0) && this.count) {
      this.churnAt = this.t + 0.12;
      const n = this.npcs.pedestrians[Math.floor(rnd() * this.npcs.pedestrians.length)], tr = this.game && this.game.traffic;
      if (n.extra && !this.busy(n) && n.dist > 44 && this.near && !this.onMyStreet(n.pos.x, n.pos.z) && (n.dist > this.reach || !tr || tr.hidden(n.pos.x, n.pos.z))) this.retire(n);
    }
    // Riempimento: subito all'inizio e dopo uno spostamento improvviso, poi un paio per fotogramma
    const jump = !this.last || Math.hypot(this.last.x - p.x, this.last.z - p.z) > 60;
    this.last = { x: p.x, z: p.z };
    if (jump) for (const n of this.npcs.pedestrians.slice()) if (n.extra && !this.busy(n) && Math.hypot(n.pos.x - p.x, n.pos.z - p.z) > out) this.retire(n);
    if (jump) for (let k = 0; k < want * 2 && this.count < want; k++) this.spawn(p, true);
    else if (this.count < want) this.spawn(p, false);
  }

  /* ---------- Persone vere vicino a te ---------- */
  show(n, on) {
    if (n.full === on) return;
    n.full = on;
    if (on) {
      n.scene.add(n.mesh);
      n.mesh.visible = true;
      n.sync();
      // Le articolazioni raggiungono la posa del passo prima di essere viste; la fase è quella dell'istanza leggera
      const st = { speed: n.speed, grounded: true, state: n.pose };
      for (let k = 0; k < 4; k++) n.animator.update(0.06, st);
      n.animator.phase = n.gait || 0;
      n.animator.update(1e-3, st);
    } else if (n.hasModel) {
      n.gait = n.animator.phase;
      n.mesh.visible = false;
      n.scene.remove(n.mesh);
      if (n.pause) this.pocket(n.pause);
    }
  }

  solid(n, on) {
    if (n.solid === on) return;
    n.solid = on;
    if (on) n.physics.addBody(n.body); else n.physics.removeBody(n.body);
  }

  /** Chi cammina vicino a te non attraversa gli altri, te o un'auto sul marciapiede: scarta di lato o si accoda a chi va piano. */
  avoid(n, dt, feet) {
    n.dodgeT = (n.dodgeT ?? rnd() * 0.3) - dt;
    if (n.slowT > 0) { n.slowT -= dt; if (n.slowT <= 0) this.calm(n); }
    if (n.dodgeT > 0 || !n.path || n.fleeT > 0 || (n.cross && n.cross.on)) return;
    n.dodgeT = 0.28;
    const fx = Math.sin(n.facing), fz = Math.cos(n.facing);
    // Un mezzo o un ostacolo proprio davanti
    if (n.dist < 30 && n.speed > 0.4 && !this.npcs.free(n.pos.x, n.pos.z, n.pos.x + fx * 1.7, n.pos.z + fz * 1.7, 0.2)) {
      this.dodge(n, fx, fz, 1.5, 1, [1.4, -1.4, 2.4, -2.4]);
      return;
    }
    this.me.pos = feet;
    const others = this.game && this.game.market ? this.game.market.people() : [];
    for (const o of this.npcs.pedestrians.concat(this.game && this.game.driving ? others : [...others, this.me])) {
      if (o === n) continue;
      const dx = o.pos.x - n.pos.x, dz = o.pos.z - n.pos.z;
      if (Math.abs(dx) > 2.2 || Math.abs(dz) > 2.2) continue;
      const f = dx * fx + dz * fz, l = dx * fz - dz * fx; // davanti, a sinistra (+)
      if (f < 0.15 || f > 1.9 || Math.abs(l) > 0.52) continue;
      if (o.speed > 0.4 && Math.cos(o.facing - n.facing) > 0.6 && o.speed > n.baseSpeed - 0.22) { n.walkSpeed = Math.max(0.5, o.speed * 0.92); n.slowT = 1.1; return; }
      const side = l >= 0 ? -1 : 1, off = 0.8 - Math.abs(l) * 0.4;
      this.dodge(n, fx, fz, f + 0.25, 1.1, [side * off, -side * off]);
      return;
    }
  }

  /** Passa di lato: il primo scarto libero (metri verso sinistra) che resta sul marciapiede; se non c'è rallenta. */
  dodge(n, fx, fz, ahead, pause, sides) {
    for (const s of sides) {
      const x = n.pos.x + fx * ahead + fz * s, z = n.pos.z + fz * ahead - fx * s;
      const m = Math.max(Math.abs(x - blockCenter(blockOf(x))), Math.abs(z - blockCenter(blockOf(z))));
      if (m > BLOCK / 2 - 0.9 || !this.npcs.free(n.pos.x, n.pos.z, x, z, 0.25)) continue;
      n.path.splice(n.pathIdx, 0, new THREE.Vector3(x, n.pos.y, z));
      n.dodgeT = pause;
      return;
    }
    n.walkSpeed = 0.5;
    n.slowT = 0.7;
  }

  /* ---------- Aggiornamento ---------- */
  update(dt, feet) {
    this.t += dt;
    if (this.folk) this.stream(feet);
    const full = this.fullNow;
    let real3d = 0;
    this.road.length = 0;
    for (const n of this.npcs.pedestrians) {
      const d = n.dist = Math.hypot(n.pos.x - feet.x, n.pos.z - feet.z);
      if (n.fleeT > 0) {
        n.fleeT -= dt;
        if (n.fleeT <= 0) this.calm(n); // si calma e torna a camminare
      }
      if (n.reactT > 0) n.reactT -= dt;
      const reacting = n.reactT > 0 && !(n.fleeT > 0);
      // Ti nota: se gli sei addosso si ferma un momento, poi ti gira attorno
      if (d < 1.4) n.metT = (n.metT || 0) + dt; else if (d > 3.5) n.metT = 0;
      const still = (d < 1.4 && n.metT < 1.6 && !(n.fleeT > 0) && !(n.cross && n.cross.on)) || n.inConversation || reacting;
      if (n.pause) {
        n.pause.t -= dt;
        if (n.pause.t <= 0 || n.fall || n.inConversation || (reacting && n.pause.kind !== 'chat')) this.wake(n);
      } else if (n.extra && !n.cross && !(n.fleeT > 0) && n.path && !still && (n.nextRest -= dt) <= 0) {
        // Una sosta a metà strada: telefono o un'occhiata in giro (mai a ridosso dell'angolo)
        const to = n.path[n.path.length - 1], far = Math.hypot(to.x - n.pos.x, to.z - n.pos.z);
        if (far > 5 && far < 33) this.rest(n, rnd() < 0.65 ? 'phone' : 'look', between(5, 16)); else n.nextRest = 1.5;
      }
      if (still) {
        if (n.path) { n.savedPath = { path: n.path, idx: n.pathIdx, cb: n.onArrive }; n.path = null; }
        n.lookTarget = reacting && n.reactLook ? n.reactLook : feet;
        n.held = true;
      } else {
        if (n.held) { n.held = false; n.lookTarget = n.pause && n.pause.mate ? n.pause.mate.pos : null; }
        if (!n.path && n.savedPath && !n.pause) { n.path = n.savedPath.path; n.pathIdx = n.savedPath.idx; n.onArrive = n.savedPath.cb; n.savedPath = null; n.lookTarget = null; }
      }
      if (n.cross && !still && !n.fall) this.updateCross(n, dt);
      const real = d < (n.full ? full + 4 : full) || ((n.fall || n.calling || n.inConversation) && d < EVENT_FULL);
      this.show(n, real);
      this.solid(n, d < (n.solid ? BODY_OUT : BODY_IN) || (!!n.fall && d < EVENT_FULL));
      if (real && n.pause && n.pause.kind === 'phone' && !n.pause.item) { n.pause.item = makeHeldItem('phone'); mountHeld(n.mesh, 'phone', n.pause.item); }
      if (real) real3d++;
      if (d < 50 && !still) this.avoid(n, dt, feet);
      n.update(dt, real);
      if (!real) n.gait = (n.gait || 0) + dt * (n.speed > 0.05 ? gaitRate(n.speed) : 0.9);
      // Sulla carreggiata (attraversa, scappa o è a terra): le auto si fermano, anche per chi sta per arrivare davanti a loro
      const out = Math.max(Math.abs(n.pos.x - blockCenter(blockOf(n.pos.x))), Math.abs(n.pos.z - blockCenter(blockOf(n.pos.z)))) > BLOCK / 2;
      if (out && d < 300) {
        this.road.push({ x: n.pos.x, z: n.pos.z });
        if (n.path && n.speed > 0.4) {
          const to = n.path[n.pathIdx], q = Math.hypot(to.x - n.pos.x, to.z - n.pos.z) || 1;
          for (const a of [1.3, 2.6]) if (q > a) this.road.push({ x: n.pos.x + ((to.x - n.pos.x) / q) * a, z: n.pos.z + ((to.z - n.pos.z) / q) * a });
        }
      }
    }
    // Persone complete: solo cinque o sei alla volta (con i preset più leggeri di meno), le altre restano istanze
    if (this.folk) this.fullNow = real3d > this.full * 0.28 ? Math.max(6, full - dt * 8) : Math.min(this.full, full + dt * 2);
  }

  /** Folla leggera: tutti quelli troppo lontani per essere persone vere (game.js, dopo la camera). */
  draw(camera) {
    const F = this.folk;
    if (!F) return;
    F.begin(camera, this.reach);
    for (const n of this.npcs.pedestrians) {
      if (n.full || n.fall || !n.folk) continue;
      const moving = n.speed > 0.25;
      F.put(n.folk, n.pos.x, n.pos.y, n.pos.z, n.facing, moving ? (n.speed > 3.2 ? 'run' : 'walk') : n.pose === 'phone' ? 'phone' : n.calling ? 'call' : 'idle', n.gait || 0);
    }
    if (this.game && this.game.patrols) this.game.patrols.drawFar(F); // agenti lontani di posti di blocco e pattuglie
    if (this.game && this.game.market) this.game.market.drawFar(F); // chi viene a comprare un tuo veicolo
    F.end();
  }

  /** Passante colpito dal raggio (origine, direzione) tra quelli disegnati leggeri: { npc, distance, point } o null. */
  rayHit(origin, dir, max) {
    let best = null, bd = max;
    const h = Math.hypot(dir.x, dir.z) || 1e-6;
    for (const n of this.npcs.pedestrians) {
      if (n.full || n.fall) continue;
      const dx = n.pos.x - origin.x, dz = n.pos.z - origin.z;
      const along = (dx * dir.x + dz * dir.z) / h, lat = Math.abs(dx * dir.z - dz * dir.x) / h;
      if (along < 0 || lat > 0.27) continue;
      const t = along / h, y = origin.y + dir.y * t - n.pos.y;
      if (t < bd && y > 0 && y < (n.look.height || 1.75) + 0.03) { bd = t; best = n; }
    }
    return best && { npc: best, distance: bd, point: new THREE.Vector3(origin.x + dir.x * bd, origin.y + dir.y * bd, origin.z + dir.z * bd) };
  }

  setVisible(v) {
    if (this.folk) this.folk.group.visible = v;
    if (!v) for (const n of this.npcs.pedestrians) this.show(n, false);
  }

  dispose() {
    if (this.folk) this.folk.dispose();
    this.folk = null;
    for (const n of this.npcs.pedestrians) if (n.pause) this.pocket(n.pause);
    for (const n of this.pool) n.dispose();
    this.pool = [];
  }
}
