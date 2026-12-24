// Posti di blocco di Polizia e Carabinieri nei punti strategici della città: l'ultimo isolato prima dei viali che portano
// a piazza, stazione, aeroporto, Centro Civico, stadio, autodromo, cimitero e lungomare, più le strade d'ingresso al centro.
// Ogni posto ha la vettura accostata con i lampeggianti lenti, una fila di birilli, il cavalletto con la scritta e due
// agenti in gilet ad alta visibilità (roadofficers.js), uno con la paletta. Chi c'è e dove lo decide patrols.js; il
// controllo dei documenti è in roadcheck.js.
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

const CURB = 5.95; // m dalla mezzeria: vettura accostata al marciapiede, fuori dalla corsia
export const HAND = 4.9; // agente con la paletta, sul bordo della corsia
const CONES = 5;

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
    const c = at(4.2, CURB);
    car.teleport(c.x, c.z, this.heading);
    car.body.position.y = car.body.interpolatedPosition.y = 0;
    car.isStatic = false;
    car.makeStatic();
    showCrew(car, false, false);
    car.sirenOn = true;
    if (car.lightBar) car.lightBar.slow = true;
    // Birilli a imbuto prima della vettura
    this.cones = new THREE.InstancedMesh(P.cone, P.coneMat, CONES);
    const m = new THREE.Matrix4();
    for (let k = 0; k < CONES; k++) { const q = at(-6.5 - k * 3.2, CURB - 0.2 - k * 0.24); m.makeRotationY(k * 1.3).setPosition(q.x, 0, q.z); this.cones.setMatrixAt(k, m); }
    this.cones.computeBoundingSphere();
    this.cones.castShadow = this.cones.receiveShadow = true;
    // Cavalletto con la scritta, verso chi arriva
    const s = at(-3.6, CURB + 0.25), sign = new THREE.Group(), mat = signMaterial(force);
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
    sign.position.set(s.x, 0, s.z);
    sign.rotation.y = this.heading + Math.PI;
    this.group.add(this.cones, sign);
    // Due agenti: quello con la paletta sul bordo della corsia, l'altro accanto alla vettura
    const a = at(-1.2, HAND), b = at(1.3, CURB + 1.5);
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
    this.signal = null; // 'halt' | 'wave' | null: cosa fa l'agente con la paletta mentre arrivi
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
