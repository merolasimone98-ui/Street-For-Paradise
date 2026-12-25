// Posti di blocco di Polizia e Carabinieri nei punti strategici della città: l'ultimo isolato prima dei viali che portano
// a piazza, stazione, aeroporto, Centro Civico, stadio, autodromo, cimitero e lungomare, le strade d'ingresso al centro e i
// quartieri. Tutto sta nella fascia di sosta tra la corsia e il marciapiede, mai sull'una o sull'altro: prima il cavalletto con
// la scritta, poi la piazzola libera in cui ti fanno accostare (segnata a terra), l'agente in piedi con la paletta sul bordo
// della corsia, il collega e infine la vettura con i lampeggianti lenti, protetta dai birilli. Birilli e cavalletto volano via
// se li urti. Chi c'è e dove lo decide patrols.js; il controllo dei documenti è in roadcheck.js.
import * as THREE from 'three';
import { showCrew } from './officers.js';
import { RoadOfficer } from './roadofficers.js';
import { footpath } from './roadcheck.js';
import { canvasTexture, PBR } from './pbrtex.js';
import { mergeGeometries } from './carbody.js';
import { CELL, HALF, GRID, URBAN_HALF, PLAZA, SPORTS_PARK, CEMETERY, RIVIERA } from './world.js';
import { AIRPORT } from './airportdata.js';
import { CIVIC } from './civicdata.js';
import { STATION } from './railway.js';
import { CIRCUIT } from './circuit.js';
import { audio } from './audio.js';

const CURB = 5.95; // m dalla mezzeria: vettura accostata al marciapiede, tutta fuori dalla corsia
export const HAND = 5.2; // agente con la paletta: nella fascia di sosta, a un passo dalla corsia
const CAR = 6.3; // m dopo il centro del posto di blocco
const BAY = { from: -16, to: -3.6, in: 4.72, out: 6.86 }; // piazzola dove ti fanno accostare
/** Birilli attorno alla vettura: lungo la corsia e poi a chiudere verso il marciapiede. */
const CONES = [[2.7, 4.84], [4.8, 4.76], [6.9, 4.76], [9, 4.82], [10.4, 5.5], [11.3, 6.4]];
const SIGN = [-19.4, 6.34];

const snap = (v) => Math.round((v + HALF) / CELL) * CELL - HALF;

/**
 * Punti strategici della città: { id, x, z, d } con (x, z) sulla mezzeria a metà isolato e d = senso di marcia controllato.
 * Dipendono solo dalla mappa, così in multiplayer li vedono tutti negli stessi posti.
 */
export function strategicSites(world) {
  const gates = [
    ['piazza', PLAZA.x, -URBAN_HALF], ['stadio', SPORTS_PARK.x, URBAN_HALF], ['stazione', -URBAN_HALF, STATION.roadZ], ['aeroporto', AIRPORT.x, URBAN_HALF],
    ['civico', CIVIC.roadX, -URBAN_HALF], ['cimitero', URBAN_HALF, CEMETERY.roadZ], ['autodromo', CIRCUIT.roadX, -URBAN_HALF],
  ];
  if (world.style && world.style.sea) gates.push(['lungomare', RIVIERA.roadX, URBAN_HALF]);
  const out = [];
  for (const [id, x, z] of gates) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    // Il viale parte dalla circonvallazione: il posto di blocco sta a metà dell'isolato prima, verso chi ci va
    const d = Math.abs(z) >= Math.abs(x) ? [0, Math.sign(z)] : [Math.sign(x), 0];
    out.push({ id, x: (d[0] ? x - d[0] * CELL * 1.5 : snap(x)), z: (d[1] ? z - d[1] * CELL * 1.5 : snap(z)), d });
  }
  // Ingressi al centro: le quattro vie più lunghe, all'altezza dell'ultimo isolato prima dei palazzi
  const mid = -HALF + Math.round(GRID / 2) * CELL, edge = HALF + CELL / 2;
  out.push(
    { id: 'nord', x: mid - CELL, z: -edge, d: [0, 1] }, { id: 'sud', x: mid + CELL, z: edge, d: [0, -1] },
    { id: 'ovest', x: -edge, z: mid + CELL, d: [1, 0] }, { id: 'est', x: edge, z: mid - CELL, d: [-1, 0] },
  );
  // Quartieri e corsi del centro: a metà isolato, uno per lato della città
  const L = (k) => k * CELL - HALF, M = (k) => L(k) + CELL / 2;
  out.push(
    { id: 'levante', x: L(9), z: M(4), d: [0, 1] }, { id: 'ponente', x: L(-2), z: M(2), d: [0, -1] },
    { id: 'mezzogiorno', x: M(1), z: L(9), d: [1, 0] }, { id: 'settentrione', x: M(5), z: L(-2), d: [-1, 0] },
    { id: 'corso', x: L(5), z: M(4), d: [0, 1] }, { id: 'viale', x: M(1), z: L(4), d: [-1, 0] },
  );
  return out;
}

/* ---------- Pezzi condivisi ---------- */
const SHARED = {};
function parts() {
  if (SHARED.cone) return SHARED;
  const own = (g) => { g.userData.shared = true; return g; }, keep = (m) => { m.userData.sharedAsset = true; return m; };
  // Birillo: base di gomma, cono arancione e due fasce bianche rifrangenti, in un solo pezzo con i colori ai vertici
  const tint = (g, hex) => {
    const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(a, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    g.deleteAttribute('uv');
    return g.index ? g.toNonIndexed() : g;
  };
  const band = (y0, y1, hex, o = 0) => { const r = (y) => 0.158 - y * 0.206; return tint(new THREE.CylinderGeometry(r(y1) + o, r(y0) + o, y1 - y0, 20, 1, true).translate(0, (y0 + y1) / 2, 0), hex); };
  const bits = [
    tint(new THREE.BoxGeometry(0.4, 0.035, 0.4).translate(0, 0.0175, 0), 0x1b1c1f), band(0.035, 0.66, 0xf2561b), band(0.24, 0.36, 0xeceff1, 0.002), band(0.45, 0.54, 0xeceff1, 0.002),
    tint(new THREE.CircleGeometry(0.0222, 20).rotateX(-Math.PI / 2).translate(0, 0.66, 0), 0xc9430f),
  ];
  // mergeGeometries unisce solo posizioni e normali: i colori si accodano a parte
  const colors = new Float32Array(bits.reduce((n, g) => n + g.attributes.color.array.length, 0));
  bits.reduce((o, g) => { colors.set(g.attributes.color.array, o); return o + g.attributes.color.array.length; }, 0);
  SHARED.cone = own(mergeGeometries(bits));
  SHARED.cone.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  SHARED.coneMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42 }));
  // Cavalletto: due pannelli a capanna, telaio in tubo
  const leg = (x, s) => new THREE.CylinderGeometry(0.013, 0.013, 1.06, 8).rotateX(s * 0.235).translate(x, 0.515, s * 0.122);
  SHARED.frame = own(mergeGeometries([leg(-0.36, 1), leg(0.36, 1), leg(-0.36, -1), leg(0.36, -1), new THREE.CylinderGeometry(0.015, 0.015, 0.76, 8).rotateZ(Math.PI / 2).translate(0, 1.025, 0)].map((g) => { g.deleteAttribute('uv'); return g.toNonIndexed(); })));
  SHARED.panel = own(new THREE.PlaneGeometry(0.7, 0.74));
  SHARED.tube = keep(PBR.metal(0xaab0b6));
  return SHARED;
}

/* ---------- Piazzola segnata a terra ---------- */
function bayMaterial() {
  if (SHARED.bay) return SHARED.bay;
  // Angoli e tratteggio di nastro bianco, un po' consumato: il resto dell'asfalto resta com'è
  const map = canvasTexture('piazzola', 512, (g, w, h, rnd) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#d9dcd6';
    const t = 9, L = 58;
    for (const [x, sx] of [[4, 1], [w - 4, -1]]) for (const [y, sy] of [[4, 1], [h - 4, -1]]) { g.fillRect(x, y, sx * L, sy * t); g.fillRect(x, y, sx * t, sy * L * 0.62); }
    for (let x = L + 26; x < w - L - 20; x += 44) for (const y of [4, h - 4 - t]) g.fillRect(x, y, 22, t);
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 260; i++) { g.globalAlpha = 0.25 + rnd() * 0.5; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 2); }
  }, { srgb: true, w: 512, h: 90 });
  SHARED.bay = new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.62, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, depthWrite: false });
  SHARED.bay.userData.sharedAsset = true;
  SHARED.bayGeo = new THREE.PlaneGeometry(BAY.to - BAY.from, BAY.out - BAY.in).rotateX(-Math.PI / 2);
  SHARED.bayGeo.userData.shared = true;
  return SHARED.bay;
}

/* ---------- Birilli e cavalletto: chi li urta li fa volare ---------- */
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _y = new THREE.Quaternion(), _p = new THREE.Vector3(), _a = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0);
class Loose {
  /** Un oggetto appoggiato in (x, z): r = raggio della base, lie = inclinazione da sdraiato, place(matrice) lo disegna. */
  constructor(x, z, turn, r, lie, place) {
    Object.assign(this, { home: { x, z, turn }, r, lie, place });
    this.reset();
  }

  reset() {
    Object.assign(this, { x: this.home.x, z: this.home.z, turn: this.home.turn, y: 0, vx: 0, vy: 0, vz: 0, tilt: 0, spin: 0, ax: 1, az: 0, loose: false, still: true });
    this.draw();
  }

  draw() {
    _q.setFromAxisAngle(_a.set(this.ax, 0, this.az), this.tilt).multiply(_y.setFromAxisAngle(UP, this.turn));
    this.place(_m.compose(_p.set(this.x, this.y + this.r * Math.abs(Math.sin(this.tilt)), this.z), _q, _one));
  }

  /** Il mezzo v (rettangolo orientato) lo tocca mentre si muove? Parte nella sua direzione, un po' di lato. */
  hit(v) {
    const s = v.speed, p = v.body.position, h = v.heading;
    if (Math.abs(s) < 0.5) return false;
    const fx = Math.sin(h), fz = Math.cos(h), dx = this.x - p.x, dz = this.z - p.z, along = dx * fx + dz * fz, side = dx * fz - dz * fx, hl = v.spec.len / 2, hw = v.spec.ride ? 0.36 : v.spec.wid / 2;
    if (Math.hypot(along - THREE.MathUtils.clamp(along, -hl, hl), side - THREE.MathUtils.clamp(side, -hw, hw)) > this.r) return false;
    const push = 0.8 + Math.abs(s) * 0.12, w = side < 0 ? -1 : 1;
    this.vx = fx * s * 0.85 + fz * w * push;
    this.vz = fz * s * 0.85 - fx * w * push;
    this.vy = 1 + Math.min(3, Math.abs(s) * 0.16);
    const k = Math.hypot(this.vx, this.vz) || 1;
    this.ax = this.vz / k;
    this.az = -this.vx / k;
    this.spin = 3 + Math.abs(s) * 0.7;
    const fresh = this.still;
    this.loose = true;
    this.still = false;
    return fresh;
  }

  update(dt) {
    if (this.still) return;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.vy -= 9.8 * dt;
    this.y += this.vy * dt;
    this.tilt += this.spin * dt;
    if (this.y <= 0) {
      this.y = 0;
      this.vy = this.vy < -1.6 ? -this.vy * 0.32 : 0;
      const drag = Math.exp(-4.2 * dt), near = Math.round(this.tilt / Math.PI) * Math.PI, rest = near + (this.tilt >= near ? 1 : -1) * this.lie;
      this.vx *= drag;
      this.vz *= drag;
      this.spin *= Math.exp(-6 * dt);
      // A terra si corica su un fianco
      this.tilt += (rest - this.tilt) * Math.min(1, dt * 9);
      if (Math.hypot(this.vx, this.vz) < 0.06 && Math.abs(rest - this.tilt) < 0.01 && !this.vy) this.still = true;
    }
    this.draw();
  }
}

/** Pannello del cavalletto: ALT e il nome della forza. */
function signMaterial(force) {
  const key = `sign_${force}`;
  if (SHARED[key]) return SHARED[key];
  const label = force === 'carabinieri' ? 'CARABINIERI' : 'POLIZIA';
  const map = canvasTexture(`cavalletto|${force}`, 256, (g, w, h) => {
    g.fillStyle = force === 'carabinieri' ? '#10172b' : '#17386f'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#eef1f3'; g.lineWidth = 7; g.strokeRect(9, 9, w - 18, h - 18);
    g.fillStyle = '#c4171f'; g.beginPath(); g.arc(w / 2, h * 0.4, w * 0.29, 0, 7); g.fill();
    g.strokeStyle = '#ffffff'; g.lineWidth = 9; g.stroke();
    g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '800 64px Arial, sans-serif'; g.fillText('ALT', w / 2, h * 0.4 + 4);
    g.font = '800 38px Arial, sans-serif';
    const k = Math.min(1, (w - 44) / g.measureText(label).width);
    g.setTransform(k, 0, 0, 1, w / 2, h * 0.84);
    g.fillText(label, 0, 0);
  }, { srgb: true, w: 256, h: 270 });
  const m = new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.1, roughness: 0.38 });
  m.userData.sharedAsset = true;
  SHARED[key] = m;
  return m;
}

/* ---------- Un posto di blocco montato ---------- */
export class Checkpoint {
  /** car = auto di pattuglia già pronta con l'equipaggio (patrols.js la presta e la riprende). */
  constructor(game, site, force, car, rnd = Math.random) {
    this.game = game;
    this.site = site;
    this.force = force;
    this.car = car;
    const [dx, dz] = site.d, rx = -dz, rz = dx; // destra rispetto al senso di marcia
    this.dir = site.d;
    this.heading = Math.atan2(dx, dz);
    const at = this.at = (along, side) => ({ x: site.x + dx * along + rx * side, z: site.z + dz * along + rz * side });
    const P = parts();
    this.group = new THREE.Group();
    game.scene.add(this.group);
    // Vettura accostata, motore spento, lampeggianti lenti
    const c = at(CAR, CURB);
    car.teleport(c.x, c.z, this.heading);
    car.body.position.y = car.body.interpolatedPosition.y = 0;
    car.isStatic = false;
    car.makeStatic();
    showCrew(car, false, false);
    car.sirenOn = true;
    if (car.lightBar) car.lightBar.slow = true;
    // Piazzola dove ti fanno accostare
    const bay = new THREE.Mesh((bayMaterial(), P.bayGeo), P.bay), mid = at((BAY.from + BAY.to) / 2, (BAY.in + BAY.out) / 2);
    bay.position.set(mid.x, 0.026, mid.z);
    bay.rotation.y = this.heading + Math.PI / 2;
    bay.receiveShadow = true;
    // Birilli attorno alla vettura
    this.cones = new THREE.InstancedMesh(P.cone, P.coneMat, CONES.length);
    this.loose = CONES.map(([a, l], k) => { const q = at(a, l); return new Loose(q.x, q.z, k * 1.3, 0.2, 1.33, (m) => { this.cones.setMatrixAt(k, m); this.cones.instanceMatrix.needsUpdate = true; }); });
    this.cones.computeBoundingSphere();
    this.cones.castShadow = this.cones.receiveShadow = true;
    // Cavalletto con la scritta, verso chi arriva
    const s = at(...SIGN), sign = new THREE.Group(), mat = signMaterial(force);
    const frame = new THREE.Mesh(P.frame, P.tube);
    for (const f of [1, -1]) {
      const p = new THREE.Mesh(P.panel, mat);
      p.rotation.set(-f * 0.235, f > 0 ? 0 : Math.PI, 0, 'YXZ');
      p.position.set(0, 0.62, f * 0.115);
      p.castShadow = true;
      sign.add(p);
    }
    frame.castShadow = true;
    sign.add(frame);
    sign.matrixAutoUpdate = false;
    this.loose.push(new Loose(s.x, s.z, this.heading + Math.PI, 0.3, 1.3, (m) => { sign.matrix.copy(m); sign.matrixWorldNeedsUpdate = true; }));
    this.group.add(bay, this.cones, sign);
    // Due agenti in piedi fuori dall'auto: quello con la paletta a un passo dalla corsia, l'altro dietro alla vettura
    const a = at(-1, HAND), b = at(2.1, 6.25);
    this.x = a.x;
    this.z = a.z;
    this.officers = [
      new RoadOfficer(game, force, { ...a, facing: this.heading + Math.PI, paddle: true, rnd }),
      new RoadOfficer(game, force, { ...b, facing: this.heading + Math.PI * 1.22, rnd }),
    ];
    for (const o of this.officers) o.onUp = () => { if (this.gone && !this.left) this.board(o); else o.go([o.home], o.home.facing); };
    this.t = 0;
    this.gone = false; // agenti di corsa verso la vettura, per l'inseguimento
    this.left = false; // vettura partita
    this.busy = false; // controllo in corso
    this.met = false; // ti ha già notato in questo passaggio
    this.order = null; // che cosa ha deciso l'agente mentre arrivi ('halt' | 'wave'), finché non sei davanti a lui
    this.why = null; // infrazioni che ti ha visto fare: [{ kind, kmh, lim }]
    this.signal = null; // 'halt' | 'wave' | null: cosa fa l'agente con la paletta mentre arrivi
  }

  /** Birilli e cavalletto contro i mezzi in movimento; quando nessuno guarda tornano al loro posto. */
  knock(dt, d) {
    if (d > 60) { if (d > 95 && !this.gone && this.loose.some((o) => o.loose)) for (const o of this.loose) o.reset(); return; }
    const g = this.game, list = g.driving ? [g.driving, ...g.police.cars] : g.police.cars;
    for (const o of this.loose) {
      for (const v of list) if (o.hit(v)) { audio.coneHit(); this.cones.frustumCulled = false; }
      o.update(dt);
    }
  }

  /** L'agente che ferma e controlla. */
  get officer() { return this.officers[0]; }

  /** Posizione del giocatore lungo il senso di marcia (along < 0: deve ancora arrivare) e di lato. */
  locate(p) {
    const dx = p.x - this.x, dz = p.z - this.z;
    return { along: dx * this.dir[0] + dz * this.dir[1], lat: dx * -this.dir[1] + dz * this.dir[0], d: Math.hypot(dx, dz) };
  }

  update(dt, p) {
    this.t += dt;
    const d = Math.hypot(p.x - this.x, p.z - this.z);
    this.officers.forEach((o, i) => {
      if (o.aboard) return;
      const own = this.busy && i === 0;
      if (!own && !o.path) o.act = i === 0 && !this.gone && this.signal && d < 75 ? this.signal : null;
      // Mentre aspettano si guardano attorno; se sei vicino ti tengono d'occhio
      o.tick(dt, Math.hypot(p.x - o.pos.x, p.z - o.pos.z), own || d < 22 ? o.eyes(p.x, p.z) : Math.sin(this.t * 0.55 + i * 2.2) * 0.45);
    });
    this.knock(dt, d);
    if (this.gone && !this.left) this.leave();
  }

  /** Controllo finito: l'agente torna al suo posto girando attorno ai mezzi (now = subito, a schermo nero). */
  resume(v = null, now = false) {
    const o = this.officer, done = () => { this.busy = false; o.raise(true); };
    this.signal = null;
    if (!now) {
      if (o.fall) done(); // si rialza e torna da solo al suo posto
      else o.go(footpath(o.pos, o.home, v ? [v, this.car] : [this.car]), o.home.facing, done);
      return;
    }
    for (const q of this.officers) {
      q.stop();
      q.fall = null;
      q.pos.set(q.home.x, this.game.police.groundY(q.home.x, q.home.z), q.home.z);
      q.facing = q.face = q.home.facing;
      Object.assign(q, { act: null, lean: 0, read: false });
    }
    done();
  }

  /** Tutti di corsa in macchina: quando sono a bordo la vettura parte (done). Chi è a terra resta indietro. */
  scramble(done) {
    if (this.gone) return;
    this.gone = true;
    this.busy = false;
    this.signal = null;
    this.depart = done;
    for (const o of this.officers) {
      o.raise(false);
      o.lean = 0;
      if (!o.fall) this.board(o);
    }
  }

  /** Un agente corre allo sportello e sale. */
  board(o) {
    const h = this.heading, p = this.car.body.position, W = this.car.spec.wid / 2 + 0.35, s = o === this.officers[0] ? 1 : -1; // conducente a sinistra, capopattuglia a destra
    o.go(footpath(o.pos, { x: p.x + Math.cos(h) * s * W, z: p.z - Math.sin(h) * s * W }, [this.car]), h, () => { o.aboard = true; o.setVisible(false); }, true);
  }

  /** Si parte quando chi è in piedi è salito (se sono tutti a terra, quando il primo si è rialzato ed è salito). */
  leave() {
    const on = this.officers.filter((o) => o.aboard).length;
    if (!on || this.officers.some((o) => !o.aboard && !o.fall)) return;
    this.left = true;
    this.car.alone = on < 2;
    showCrew(this.car, true, on > 1);
    this.depart(this.car);
  }

  setVisible(v) {
    this.group.visible = v;
    if (!this.left) this.car.mesh.visible = v;
    for (const o of this.officers) if (!o.aboard) o.setVisible(v);
  }

  dispose() {
    for (const o of this.officers) o.dispose();
    this.game.scene.remove(this.group);
    this.cones.dispose();
  }
}
