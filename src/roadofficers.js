// Agenti che lavorano su strada: posti di blocco (checkpoint.js) e controlli delle pattuglie (patrols.js, roadcheck.js).
// Un RoadOfficer è un Npc: se lo investi cade davvero e si rialza da solo. Da vicino è una persona completa (mani
// articolate, sguardo che ti segue, paletta), da lontano un'istanza della folla leggera (folk.js), come i passanti.
import * as THREE from 'three';
import { Npc } from './npcs.js';
import { officerLook, officerName } from './officers.js';
import { folkOf } from './folk.js';
import { canvasTexture } from './pbrtex.js';
import { MOBILE } from './settings.js';

const DETAIL = MOBILE ? 24 : 36; // m: più vicino la persona completa
const SOLID = 46; // m: più vicino anche il corpo fisico
const PACE = 1.9; // passo verso il finestrino (m/s)
const RUN = 5.2; // di corsa verso l'auto quando non ti fermi
const VEST = { polizia: 0xd8e23a, carabinieri: 0xf07a1c }; // colore del gilet visto da lontano
const R = 0.0135; // raggio del manico della paletta

const turn = (from, to, k) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;
const clamp = THREE.MathUtils.clamp;

/* ---------- Paletta ---------- */
const SHARED = {};
function paddleParts(force) {
  if (!SHARED.handle) {
    const own = (g) => { g.userData.shared = true; return g; }, keep = (m) => { m.userData.sharedAsset = true; return m; };
    SHARED.handle = own(new THREE.LatheGeometry([[0, -0.062], [0.0125, -0.062], [0.0145, -0.054], [0.0128, -0.02], [0.0135, 0.02], [0.0128, 0.052], [0.0098, 0.075], [0.0098, 0.135], [0, 0.135]].map(([x, y]) => new THREE.Vector2(x, y)), 14).rotateX(Math.PI / 2));
    SHARED.rim = own(new THREE.CylinderGeometry(0.076, 0.076, 0.012, 32).translate(0, 0, 0.198));
    SHARED.face = own(new THREE.CircleGeometry(0.0745, 32).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0.0064, 0.198));
    SHARED.back = own(new THREE.CircleGeometry(0.0745, 32).rotateX(Math.PI / 2).translate(0, -0.0064, 0.198));
    SHARED.grip = keep(new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.55 }));
    SHARED.edge = keep(new THREE.MeshStandardMaterial({ color: 0xe9ecee, roughness: 0.4 }));
  }
  const key = `disc_${force}`;
  if (!SHARED[key]) {
    // Disco rosso rifrangente con il bordo bianco e il nome della forza
    const label = force === 'carabinieri' ? 'CARABINIERI' : 'POLIZIA';
    const map = canvasTexture(`paletta|${force}`, 256, (g, w) => {
      const c = w / 2;
      g.fillStyle = '#f4f5f6'; g.fillRect(0, 0, w, w);
      g.fillStyle = '#c4171f'; g.beginPath(); g.arc(c, c, w * 0.37, 0, 7); g.fill();
      g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '800 40px Arial, sans-serif';
      const k = Math.min(1, (w * 0.64) / g.measureText(label).width);
      g.setTransform(k, 0, 0, 1, c, c);
      g.fillText(label, 0, 2);
    }, { srgb: true });
    SHARED[key] = new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.14, roughness: 0.34 });
    SHARED[key].userData.sharedAsset = true;
  }
  return SHARED;
}

/** Paletta: manico lungo Z (il disco dalla parte del pollice), facce del disco lungo Y. */
export function makePaddle(force) {
  const P = paddleParts(force), g = new THREE.Group();
  for (const [geo, mat] of [[P.handle, P.grip], [P.rim, P.edge], [P.face, P[`disc_${force}`]], [P.back, P[`disc_${force}`]]]) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    g.add(m);
  }
  return g;
}

/* ---------- Agente ---------- */
export class RoadOfficer extends Npc {
  /** @param {{ x, z, y, facing, paddle, vest, rnd }} at  posto e direzione in cui lavora; paddle = ha la paletta */
  constructor(game, force, { x, z, y = null, facing = 0, paddle = false, vest = true, rnd = Math.random } = {}) {
    const look = officerLook(force, rnd, { vest, hands: true });
    super(game.scene, game.physics, look, { x, y: y ?? game.police.groundY(x, z), z, facing, name: officerName(force), lazy: true });
    this.game = game;
    this.force = force;
    this.officer = true; // investirlo o colpirlo è un reato grave (game.runOverCrime)
    this.female = look.sex === 'f';
    this.home = { x, z, facing };
    this.face = facing; // dove si gira da fermo
    this.paddle = paddle;
    this.stick = null;
    this.act = null; // stato dell'animatore ('halt', 'wave', 'give'…), null = in piedi
    this.lean = 0; // quanto si china verso il finestrino
    this.bend = 0;
    this.read = false; // sta leggendo il documento che gli hai dato
    this.pace = PACE;
    this.onUp = null; // che cosa fa appena si rialza da una caduta (di norma torna al suo posto)
    this.aboard = false; // salito in macchina
    this.t = rnd() * 10;
    this.far = folkOf(vest ? { ...look, shirt: VEST[force] || VEST.polizia } : look);
    this.visible = true;
    this.dist = 1e9;
  }

  /** Caduto e rialzato (npcs.recover): torna al suo posto. */
  afterFall() {
    if (this.onUp) this.onUp(); else this.go([this.home], this.home.facing);
  }

  /** Persona completa in scena oppure istanza lontana. */
  show(on) {
    if (on === this.full) return;
    this.full = on;
    if (!on) { if (this.person) this.scene.remove(this.person); return; }
    const fresh = !this.person;
    this.scene.add(this.mesh);
    if (fresh) {
      this.mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      if (this.paddle) { this.stick = makePaddle(this.force); this.stick.rotation.y = Math.PI / 2; this.stick.position.set(0, -0.014, -0.03 - R); this.mesh.userData.holdMain.add(this.stick); }
      this.raise(this.paddle);
    }
    this.mesh.visible = this.visible;
    this.sync();
  }

  /** Paletta in mano (true) o alla cintura, con le mani libere per i documenti. */
  raise(on) {
    if (!this.stick) return;
    this.stick.visible = on;
    this.anim.grasp.L = on ? { kind: 'cyl', y: -0.014, z: -0.03 - R, r: R, t: 0, drop: 0, id: 'paletta' } : null;
  }

  setSolid(on) {
    if (on === this.solid) return;
    this.solid = on;
    if (on) { this.body.position.set(this.pos.x, this.pos.y, this.pos.z); this.physics.addBody(this.body); } else this.physics.removeBody(this.body);
  }

  /** Va a piedi lungo i punti { x, z } e alla fine si gira verso face. */
  go(points, face = null, done = null, run = false) {
    this.pose = 'auto';
    this.act = null;
    this.walkTo(points.map((p) => ({ x: p.x, y: this.game.police.groundY(p.x, p.z), z: p.z })), run ? RUN : PACE, () => {
      if (face !== null) this.face = face;
      if (done) done();
    });
  }

  /** Un fotogramma: d = distanza dal giocatore, look = sguardo (rad verso la sua sinistra). */
  tick(dt, d, look = 0) {
    this.dist = d;
    this.t += dt;
    const near = d < DETAIL || !!this.fall || this.lean > 0;
    this.show(near && this.visible);
    this.setSolid(d < SOLID && this.visible);
    if (this.fall) { this.updateFall(dt, true); return; }
    this.update(dt, false);
    const moving = this.speed > 0.2;
    if (!this.path) this.facing = turn(this.facing, this.face, Math.min(1, dt * 7));
    this.bend += ((moving ? 0 : this.lean) - this.bend) * Math.min(1, dt * 5);
    if (!this.full) return;
    this.sync();
    this.anim.update(dt, {
      speed: this.speed, grounded: true, state: moving ? 'auto' : this.act || 'stand',
      bend: this.bend > 0.02 ? this.bend : 0, nod: this.read ? 0.42 : 0, look: clamp(look, -0.9, 0.9),
    });
  }

  /** Direzione dello sguardo verso il punto (x, z), relativa al corpo. */
  eyes(x, z) {
    const a = Math.atan2(x - this.pos.x, z - this.pos.z) - this.facing;
    return clamp(Math.atan2(Math.sin(a), Math.cos(a)), -0.9, 0.9);
  }

  /** Da lontano: un'istanza della folla (chiamata da passersby.js mentre disegna i passanti). */
  drawFar(folk) {
    if (this.full || this.fall || !this.visible) return;
    folk.put(this.far, this.pos.x, this.pos.y, this.pos.z, this.facing, this.speed > 0.25 ? (this.speed > 3.2 ? 'run' : 'walk') : 'idle', this.t * (this.speed > 0.25 ? 0.9 : 0.12));
  }

  setVisible(v) {
    this.visible = v;
    if (this.person) this.person.visible = v;
    if (!v) this.setSolid(false);
  }

  dispose() {
    this.setSolid(false);
    this.stick = null;
    this.drop();
  }
}
