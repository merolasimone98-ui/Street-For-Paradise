// Agenti che lavorano su strada: posti di blocco (checkpoint.js) e controlli delle pattuglie (patrols.js, roadcheck.js).
// Un RoadOfficer è un Npc: se lo investi cade davvero e si rialza da solo. Da vicino è una persona completa (mani
// articolate, sguardo che ti segue, paletta, blocchetto dei verbali), da lontano un'istanza della folla leggera (folk.js),
// come i passanti.
import * as THREE from 'three';
import { Npc } from './npcs.js';
import { officerLook, officerName } from './officers.js';
import { folkOf } from './folk.js';
import { PBR, canvasTexture, softBox } from './pbrtex.js';
import { gripNode } from './hands.js';
import { PINCH_ANGLE, THUMB_AT, cardGrasp, heldPaper, slabPose } from './walletart.js';
import { paperCanvas } from './papers.js';
import { disposeObject3D } from './ui.js';
import { MOBILE } from './settings.js';

const DETAIL = MOBILE ? 24 : 36; // m: più vicino la persona completa
const SOLID = 46; // m: più vicino anche il corpo fisico
const SIGNAL = 90; // m: chi alza la paletta o ti fa cenno di passare si vede per intero già da qui
const PACE = 1.9; // passo verso il finestrino (m/s)
const RUN = 5.2; // di corsa verso l'auto quando non ti fermi
const VEST = 0xc8dc1c, HAT = { polizia: 0x1c2744, carabinieri: 0x10172b }; // gilet e berretto visti da lontano (uniforms.js)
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
  g.userData.ownLod = true; // si deve vedere anche da lontano, su ogni preset (citylod.js)
  for (const [geo, mat] of [[P.handle, P.grip], [P.rim, P.edge], [P.face, P[`disc_${force}`]], [P.back, P[`disc_${force}`]]]) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    g.add(m);
  }
  return g;
}

/* ---------- Blocchetto dei verbali (fines.js) ---------- */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const PEN = { p: [0.022, -0.035, -0.052], d: [-0.1738, -0.7448, -0.6442], tip: 0.034 }; // dove la stringono le dita (hands.js, 'pen')
/** Blocchetto rosa con la penna: { root, pen, grips }. Le mani stanno su due nodi del foglio: la penna corre lungo le righe. */
function makePad(u) {
  const root = new THREE.Group(), add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; root.add(m); return m; };
  // Davanti al petto, inclinato verso gli occhi: X = destra di chi scrive, Y = cima del foglio, Z = verso il viso
  root.position.set(0.01, 0.262, 0.315);
  root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(-1, 0, 0), V(0, 0.486, 0.874), V(0, 0.874, -0.486)));
  add(softBox(0.106, 0.196, 0.004, 0.002, 1), PBR.leather(0x1b2230, { rep: 14 }), 0, 0, -0.005);
  add(softBox(0.1, 0.186, 0.007, 0.001, 1), PBR.paper(0xd9a9b0), 0, -0.002, 0.0005);
  add(softBox(0.1, 0.016, 0.009, 0.002, 1), PBR.metal(0x8f969c, { rough: 0.4 }), 0, 0.087, 0.0014);
  const map = new THREE.CanvasTexture(paperCanvas('fine', null));
  map.colorSpace = THREE.SRGBColorSpace;
  add(new THREE.PlaneGeometry(0.098, 0.182), PBR.paper(0xe4e4e4, { map }), 0, -0.004, 0.0044).castShadow = false;
  const pen = new THREE.Group(), part = (geo, mat, y) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = true; pen.add(m); };
  part(new THREE.CylinderGeometry(0.0042, 0.0042, 0.112, 12), PBR.plastic(0x16233f, { rough: 0.35 }), 0.042);
  part(new THREE.CylinderGeometry(0.0042, 0.0009, 0.02, 12), PBR.metal(0xc4cacf, { rough: 0.25 }), -0.024);
  pen.position.set(...PEN.p);
  pen.quaternion.setFromUnitVectors(V(0, -1, 0), V(...PEN.d).normalize());
  u.holdMain.add(pen);
  // Destra: la punta della penna sul foglio; sinistra: palmo aperto sotto il blocchetto
  const L = gripNode(root, 'L', [0, 0, 0.0052], [-0.774, -0.191, 0.604], [-0.302, -0.728, -0.617], 0, { out: 0.2 });
  L.userData.grasp = { kind: 'pen', p: PEN.p, d: PEN.d, r: 0.0042, x: PEN.p[0] + PEN.d[0] * PEN.tip, y: PEN.p[1] + PEN.d[1] * PEN.tip, z: PEN.p[2] + PEN.d[2] * PEN.tip, id: 'biro' };
  const R = gripNode(root, 'R', [-0.012, -0.05, -0.0075], [-0.6, 0.75, 0], [0, 0, 1], 0, { out: 0.12 });
  R.userData.grasp = { kind: 'flat', x: 0, y: 0.0055, z: -0.033, id: 'blocco' };
  const pose = (t) => {
    const s = t * 0.4, line = Math.floor(s) % 7, k = s % 1, on = k < 0.84, w = on ? k / 0.84 : 1 - (k - 0.84) / 0.16;
    L.position.set(-0.034 + 0.068 * w, 0.03 - (line + (on ? 0 : 1 - w)) * 0.0115 + (on ? 0.0017 * Math.sin(t * 41) * Math.sin(t * 7.3) : 0), on ? 0.0052 : 0.0052 + 0.012 * Math.sin(Math.PI * w));
  };
  return { root, pen, grips: { L: { a: L, b: null, w: 0 }, R: { a: R, b: null, w: 0 }, pose } };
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
    this.tool = null; // { kind: 'pad' } blocchetto e penna · { kind: 'slip', at } foglio da lasciare nel punto `at` del mondo
    this.kit = null; // gli oggetti veri in mano: nascono solo quando la persona è completa
    this.t = rnd() * 10;
    this.far = folkOf({ ...look, cap: HAT[force] || HAT.polizia, shirt: vest ? VEST : look.shirt });
    this.visible = true;
    this.dist = 1e9;
  }

  /** Caduto e rialzato (npcs.recover): torna al suo posto. */
  afterFall() {
    if (this.onUp) this.onUp(); else this.go([this.home], this.home.facing);
  }

  /** Cadendo lascia blocchetto e penna. */
  startFall(...a) {
    if (this.tool) this.use(null);
    super.startFall(...a);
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
      if (this.tool) this.equip();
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

  /** Blocchetto dei verbali, foglio staccato da lasciare in un punto (at = Vector3) o niente (null). */
  use(kind, at = null) {
    this.unequip();
    this.tool = kind ? { kind, at } : null;
    this.act = kind === 'pad' ? 'write' : kind ? 'place' : null;
    if (kind && this.person) this.equip();
  }

  equip() {
    const u = this.mesh.userData, T = this.tool;
    if (T.kind === 'pad') {
      this.kit = makePad(u);
      u.spine.add(this.kit.root);
    } else {
      // Foglio tra pollice e indice: la mano arriva al parabrezza o al manubrio, dita verso il basso
      const dx = T.at.x - this.pos.x, dz = T.at.z - this.pos.z, d = Math.hypot(dx, dz) || 1, x = dx / d, z = dz / d, c = Math.cos(0.55), s = Math.sin(0.55);
      const root = new THREE.Group(), sheet = heldPaper('fine', false), node = gripNode(root, 'L', [0, 0.02, 0], [z, 0, -x], [-x * s, -c, -z * s], 0, { out: 0.1 });
      root.position.copy(T.at);
      node.userData.grasp = cardGrasp(0.0024);
      u.holdMain.add(sheet);
      slabPose(1, PINCH_ANGLE, THUMB_AT.x, THUMB_AT.y, 0.0004, sheet.position, sheet.quaternion);
      this.scene.add(root);
      this.kit = { root, pen: sheet, grips: { L: { a: node, b: null, w: 0 }, R: null, pose: () => {} } };
    }
    this.anim.toolGrips = this.kit.grips;
  }

  unequip() {
    const K = this.kit;
    this.kit = null;
    if (!K) return;
    if (this.anim && this.anim.toolGrips === K.grips) this.anim.toolGrips = null;
    for (const o of [K.root, K.pen]) { if (!o) continue; o.removeFromParent(); disposeObject3D(o); }
  }

  /** Il foglio è rimasto sul veicolo: la mano torna vuota. */
  letGo() { if (this.kit && this.kit.pen) this.kit.pen.visible = false; }

  setSolid(on) {
    if (on === this.solid) return;
    this.solid = on;
    if (on) { this.body.position.set(this.pos.x, this.pos.y, this.pos.z); this.physics.addBody(this.body); } else this.physics.removeBody(this.body);
  }

  /** Va a piedi lungo i punti { x, z } e alla fine si gira verso face. */
  go(points, face = null, done = null, run = false) {
    this.pose = 'auto';
    if (this.tool) this.use(null);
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
    const near = d < DETAIL || !!this.fall || this.lean > 0 || (!!this.act && d < SIGNAL);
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
      bend: this.bend > 0.02 ? this.bend : 0, nod: this.read ? 0.42 : 0, look: this.tool ? 0 : clamp(look, -0.9, 0.9),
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
    this.unequip();
    this.stick = null;
    this.drop();
  }
}
