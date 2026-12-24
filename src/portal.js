/**
 * Finestre del Grand Hotel visibili dai due lati (finestre-portale).
 *
 * L'interno dell'albergo vive lontano dalla città (INTERIOR_ORIGIN): le quattro finestre della parete d'ingresso
 * della hall e le due vetrate della facciata sono "portali". Hall e facciata sono legate da una trasformazione rigida
 * (stessa porta, stessa quota, girata se la facciata guarda verso −Z): la camera vera, portata dall'altra parte con
 * quella trasformazione, è la camera virtuale che guarda attraverso il vetro.
 * Prima della scena si disegna l'altro lato dentro le finestre inquadrate; poi le finestre scrivono solo la profondità
 * (prima di ogni altra cosa), così il muro dietro non copre l'immagine, mentre tende, telai e chi sta davanti al vetro sì.
 *  - Dalla hall (piano terra): la strada vera davanti all'albergo. Per ogni finestra la città è "fotografata" su cinque
 *    facce di un cubo (dal centro del vetro, 30 cm fuori) entrando nell'albergo, qualche faccia per fotogramma durante
 *    la dissolvenza, e rifotografata una faccia per fotogramma quando la luce del giorno cambia. Le foto si guardano con
 *    la correzione della parallasse (terreno piano + cilindro delle facciate di fronte, misurato con un raycast), così
 *    marciapiede e strada restano al loro posto anche camminando nella hall. Gli amici all'aperto (in vista, entro
 *    FRIEND_RANGE) e i loro mezzi davanti alla facciata sono disegnati dal vivo con la camera virtuale (niente piano
 *    di taglio obliquo: inclinerebbe anche il piano lontano e la camera vedrebbe gli interni a 5 km).
 *    Le foto si fanno sullo schermo con gli stessi shader del fotogramma (un render target vorrebbe altre varianti da
 *    compilare) e si copiano in texture (copyFramebufferToTexture) prima che il fotogramma vero le ricopra.
 *  - Dalla strada (entro PEEK_RANGE dalla porta): una hall semplificata (pavimento, passatoia, colonne, reception,
 *    salotto con camino, tavoli della colazione, bar, lampadari) con gli amici che sono al piano terra dell'albergo.
 * Nessuna luce aggiunta o tolta e nessuna ombra accesa o spenta: cambiano solo intensità, colori, nebbia e mappa
 * d'ambiente (nessuno shader da ricompilare). Costruito dopo la città, senza RNG.
 */
import * as THREE from 'three';
import { INTERIOR_ORIGIN } from './interiors.js';
import { SIDEWALK_H } from './world.js';
import { HOTEL } from './hotel.js';
import { mergeGeometries } from './carbody.js';
import { MOBILE } from './settings.js';

const LOBBY_Z = HOTEL.D / 2;    // parete d'ingresso della hall (coordinate locali: l'ingresso guarda verso +Z)
const PANES = [-5, 5];          // vetrate della facciata: stesse x delle finestre della hall (facciata larga 16 m)
const WIN_W = 1.6, WIN_H = 2.1, WIN_Y = 2.05;
const PEEK_RANGE = 90;          // dalla strada la hall si vede entro 90 m dalla porta
const FRIEND_RANGE = 120;       // dalla hall: amici all'aperto entro 120 m dalla porta
const LOBBY_TOP = 2.5;          // dalla strada: solo gli amici al piano terra
const EYE_OUT = 0.3;            // le foto della strada partono 30 cm fuori dal vetro (oltre davanzale e telaio)
const FACE_SIZE = MOBILE ? 256 : 384;
const SHOT_BUDGET_MS = 8;       // prime foto: più facce per fotogramma, entro 8 ms
const MAX_AGE_H = 4;            // foto rifatte comunque ogni 4 ore di gioco (il sole gira)
const PROXY_MIN = 12, PROXY_MAX = 50, PROXY_DEFAULT = 28; // raggio del cilindro delle facciate di fronte (m)
const GROUND_Y = INTERIOR_ORIGIN.y - SIDEWALK_H / 2;        // strada e marciapiede, nelle coordinate della hall
const SIGHT_EVERY = 250;        // ms tra due controlli "l'amico è in vista dalla hall?"
/** Facce fotografate (direzione e alto, nel riferimento della finestra: +Z = fuori). La faccia verso l'edificio non serve. */
const FACES = [
  [[0, 0, 1], [0, 1, 0]],
  [[1, 0, 0], [0, 1, 0]],
  [[-1, 0, 0], [0, 1, 0]],
  [[0, 1, 0], [0, 0, 1]],
  [[0, -1, 0], [0, 0, 1]],
];
const ALL_FACES = (1 << FACES.length) - 1;

/** Vista della strada dalla hall (coordinate della hall, +Z = fuori): raggio della camera → punto sul sostituto della strada → faccia. */
const VIEW_VS = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const VIEW_FS = /* glsl */ `
uniform sampler2D fF;
uniform sampler2D fR;
uniform sampler2D fL;
uniform sampler2D fU;
uniform sampler2D fD;
uniform vec3 eye;
uniform float ground;
uniform float radius;
varying vec3 vWorld;
void main() {
  vec3 o = cameraPosition;
  vec3 r = normalize(vWorld - o);
  // Sostituto della strada: terreno piano + cilindro verticale attorno al punto di ripresa (le facciate di fronte)
  float t = 1e5;
  vec2 oc = o.xz - eye.xz;
  float a = dot(r.xz, r.xz);
  if (a > 1e-6) {
    float b = dot(oc, r.xz);
    float k = dot(oc, oc) - radius * radius;
    float disc = b * b - a * k;
    if (disc > 0.0) t = (-b + sqrt(disc)) / a;
  }
  if (r.y < -1e-4) t = min(t, (ground - o.y) / r.y);
  vec3 d = o + r * t - eye;
  vec3 m = abs(d);
  vec4 c;
  if (d.z >= m.x && d.z >= m.y) c = texture2D(fF, vec2(-d.x, d.y) / m.z * 0.5 + 0.5);
  else if (m.x >= m.y) c = d.x > 0.0 ? texture2D(fR, vec2(d.z, d.y) / m.x * 0.5 + 0.5) : texture2D(fL, vec2(-d.z, d.y) / m.x * 0.5 + 0.5);
  else c = d.y > 0.0 ? texture2D(fU, vec2(d.x, d.z) / m.y * 0.5 + 0.5) : texture2D(fD, vec2(-d.x, d.z) / m.y * 0.5 + 0.5);
  gl_FragColor = vec4(c.rgb, 1.0);
}`;

/** true se l'oggetto e tutti i suoi genitori sono visibili. */
function shown(o) {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
}

export class HotelWindows {
  constructor(game) {
    this.game = game;
    this.door = (game.world && game.world.hotelDoor) || null;
    this.mode = null;
    this.disposed = false;
    this.panes = [];
    this.proxy = null;
    this.wins = null;      // finestre della hall: foto della strada (create entrando la prima volta)
    this.bound = null;     // interno dell'albergo a cui sono legate le finestre
    this.list = null;      // finestre della hall (K.portals dell'interno aperto)
    this.readyList = [];
    this.queue = [];       // facce da fotografare { w, f }
    this.shotDay = 0;
    this.shotDusk = 0;
    this.shotClock = null; // ora di gioco (giorno·24 + ora) dell'ultima serie di foto
    if (!this.door) return;
    const d = this.door;
    this.nz = d.nz < 0 ? -1 : 1;
    this.area = `i:${d.type}@${Math.round(d.x)},${Math.round(d.z)}`;
    // M: dalla hall (coordinate mondo dell'interno) alla strada; Minv: dalla strada alla hall
    const toLobby = new THREE.Matrix4().makeTranslation(-INTERIOR_ORIGIN.x, -INTERIOR_ORIGIN.y, -(INTERIOR_ORIGIN.z + LOBBY_Z));
    const turn = new THREE.Matrix4().makeRotationY(this.nz > 0 ? 0 : Math.PI);
    this.M = new THREE.Matrix4().makeTranslation(d.x, SIDEWALK_H, d.z).multiply(turn).multiply(toLobby);
    this.Minv = this.M.clone().invert();
    this.doorAt = new THREE.Vector3(d.x, SIDEWALK_H + 1.6, d.z + this.nz * 2);
    this.virt = new THREE.PerspectiveCamera();
    this.faceCam = new THREE.PerspectiveCamera(90, 1, 0.1, 2600);
    this.depthMat = new THREE.MeshBasicMaterial({ colorWrite: false });
    this.bgScene = new THREE.Scene();
    this.bgScene.matrixWorldAutoUpdate = false;
    this.ray = new THREE.Raycaster();
    this.sight = new WeakMap(); // avatar → { t, ok }: in vista dalla hall?
    this.rect = { x: 0, y: 0, w: 0, h: 0, W: 1, H: 1 };
    this._m = new THREE.Matrix4();
    this._v = new THREE.Vector3();
    this._n = new THREE.Vector3();
    this._c = new THREE.Vector3();
    this._cam = new THREE.Vector3();
    this._size = new THREE.Vector2();
    this._zero = new THREE.Vector2();
    this.hemiOf = null;
    this.hemis = [];
    this.hidden = [];
    this.lamps = this.nearLamps();
    this.passFn = () => this.pass();
    this.buildFacade();
  }

  get active() { return !!this.door && !this.disposed; }

  /** Lampioni più vicini alla porta dell'albergo (per la strada vista di notte dalla hall). */
  nearLamps() {
    const d = this.door, pts = this.game.world.lampPoints || [];
    return pts
      .map((p) => [(p.x - d.x) ** 2 + (p.z - d.z) ** 2, p])
      .filter((a) => a[0] < 70 * 70)
      .sort((a, b) => a[0] - b[0])
      .slice(0, 6)
      .map((a) => a[1]);
  }

  /* ---------- Facciata: due vetrate con telaio in bronzo e davanzale (dopo la città, senza RNG) ---------- */
  buildFacade() {
    const world = this.game.world, d = this.door, nz = this.nz;
    // Vetro scuro che di notte si accende come le altre finestre (world.windowMaterials)
    this.glowMat = new THREE.MeshStandardMaterial({ color: 0x15181c, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.08, metalness: 0.55 });
    world.windowMaterials.push(this.glowMat);
    this.paneMat = new THREE.MeshStandardMaterial({ color: 0xbcd3e0, transparent: true, opacity: 0.1, roughness: 0.03, metalness: 0.2, depthWrite: false });
    this.bronzeMat = new THREE.MeshStandardMaterial({ color: 0x5a4630, roughness: 0.4, metalness: 0.7 });
    this.sillMat = new THREE.MeshStandardMaterial({ color: 0xe6dfd2, roughness: 0.7 });
    const g = new THREE.Group();
    g.position.set(d.x, SIDEWALK_H, d.z);
    if (nz < 0) g.rotation.y = Math.PI;
    const frames = [], sills = [];
    const box = (arr, w, h, dd, x, y, z) => { const b = new THREE.BoxGeometry(w, h, dd); b.translate(x, y, z); arr.push(b); };
    const t = 0.08;
    for (const x of PANES) {
      const view = new THREE.Mesh(new THREE.PlaneGeometry(WIN_W, WIN_H), this.glowMat);
      view.position.set(x, WIN_Y, 0.035);
      view.renderOrder = -10; // con il portale attivo scrive solo la profondità, prima della facciata
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(WIN_W, WIN_H), this.paneMat);
      glass.position.set(x, WIN_Y, 0.05);
      glass.visible = false;
      g.add(view, glass);
      this.panes.push({ mesh: view, glass, rest: this.glowMat });
      // Telaio attorno all'apertura (dalla hall non copre la vista) e davanzale
      box(frames, WIN_W + 2 * t, t, 0.1, x, WIN_Y + WIN_H / 2 + t / 2, 0.05);
      box(frames, WIN_W + 2 * t, t, 0.1, x, WIN_Y - WIN_H / 2 - t / 2, 0.05);
      box(frames, t, WIN_H, 0.1, x - WIN_W / 2 - t / 2, WIN_Y, 0.05);
      box(frames, t, WIN_H, 0.1, x + WIN_W / 2 + t / 2, WIN_Y, 0.05);
      box(sills, WIN_W + 0.4, 0.07, 0.22, x, WIN_Y - WIN_H / 2 - t - 0.035, 0.11);
      // Davanzale e telaio solidi (corpo statico composto della zona)
      world.addStaticBox(d.x + x * nz, SIDEWALK_H + WIN_Y, d.z + nz * 0.11, (WIN_W + 0.4) / 2, WIN_H / 2 + t + 0.07, 0.11);
    }
    const frame = new THREE.Mesh(mergeGeometries(frames), this.bronzeMat);
    const sill = new THREE.Mesh(mergeGeometries(sills), this.sillMat);
    sill.receiveShadow = true;
    g.add(frame, sill);
    world.root.add(g);
    g.updateMatrixWorld(true);
    this.facade = g;
  }

  /* ---------- Hall semplificata vista dalla strada (nella scena, all'origine degli interni, nascosta di norma) ---------- */
  buildProxy() {
    const yc = HOTEL.FH - HOTEL.SLAB;
    const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o });
    const mats = {
      floor: std(0xe9e2d6, { roughness: 0.2, metalness: 0.02 }),
      plaster: std(0xf0e8da, { roughness: 0.95 }),
      ceiling: std(0xf6f2ea, { roughness: 1 }),
      wood: std(0x8a5c38),
      woodDark: std(0x6a4630),
      marble: std(0xf3efe8, { roughness: 0.25 }),
      marbleDark: std(0x4a4440, { roughness: 0.25 }),
      runner: std(0x9a1a2a, { roughness: 1 }),
      rug: std(0x6a3238, { roughness: 1 }),
      velvet: std(0x8a1e2c, { roughness: 0.9 }),
      velvetBlue: std(0x284275, { roughness: 0.9 }),
      linen: std(0xf4efe6, { roughness: 0.9 }),
      brass: std(0xc9a54a, { roughness: 0.3, metalness: 0.85 }),
      glow: std(0xfff3dc, { emissive: 0xffd9a0, emissiveIntensity: 1.6 }),
      ember: std(0x2a0d05, { emissive: 0xff6a20, emissiveIntensity: 1.5 }),
      dark: std(0x2a2420, { roughness: 0.9 }),
      leaf: std(0x3a7a40, { roughness: 0.9, flatShading: true }),
      pot: std(0xf2efe8, { roughness: 0.5 }),
    };
    const parts = new Map();
    const put = (key, geo, x, y, z, ry = 0) => {
      if (ry) geo.rotateY(ry);
      geo.translate(x, y, z);
      if (!parts.has(key)) parts.set(key, []);
      parts.get(key).push(geo);
    };
    const box = (key, x0, x1, y0, y1, z0, z1) => put(key, new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    const cyl = (key, r0, r1, h, x, y, z, seg = 18) => put(key, new THREE.CylinderGeometry(r0, r1, h, seg), x, y, z);

    // Pavimento, soffitto con travi, pareti (la parete d'ingresso non serve: da fuori si guarda attraverso di lei)
    box('floor', -17, 17, -0.1, 0, -14, 14);
    box('ceiling', -9, 17, yc, yc + 0.1, -14, 14);
    box('dark', -17, -9, yc, yc + 0.1, -14, 14);
    for (let z = -12; z <= 12; z += 4) box('ceiling', -9, 17, yc - 0.2, yc, z - 0.11, z + 0.11);
    for (let x = -6; x <= 14; x += 4) box('ceiling', x - 0.11, x + 0.11, yc - 0.2, yc, -14, 14);
    box('plaster', 17, 17.2, 0, yc, -14, 14);
    box('plaster', -9.2, -9, 0, yc, 1.6, 14);
    box('plaster', -9.2, -9, 0, yc, -14, -1.6);
    box('dark', -17.2, -17, 0, yc, -1.6, 1.6);
    box('plaster', -17, 17, 0, yc, -14.2, -14);
    box('runner', -1, 1, 0, 0.014, -9.15, 13.55);
    box('rug', -7.6, -3.2, 0, 0.013, 8.2, 11.8);
    // Colonne di marmo
    for (const [x, z] of [[-6, -4], [6, -4], [-6, 4], [6, 4]]) {
      box('marbleDark', x - 0.46, x + 0.46, 0, 0.1, z - 0.46, z + 0.46);
      cyl('marble', 0.3, 0.32, yc - 0.4, x, 0.1 + (yc - 0.4) / 2, z, 20);
      cyl('brass', 0.34, 0.34, 0.05, x, 0.345, z, 20);
      box('marble', x - 0.5, x + 0.5, yc - 0.3, yc, z - 0.5, z + 0.5);
    }
    // Reception con la parete di legno e l'insegna
    box('wood', -4.5, 4.5, 0.12, 1.06, -9.95, -9.25);
    box('marbleDark', -4.5, 4.5, 0, 0.12, -9.95, -9.23);
    box('marble', -4.62, 4.62, 1.06, 1.12, -10.0, -9.15);
    box('brass', -4.5, 4.5, 0.98, 1.0, -9.25, -9.234);
    box('woodDark', -6, 6, 0, yc, -14, -13.92);
    box('dark', -2.4, 2.4, 2.55, 3.35, -13.92, -13.86);
    box('glow', -2.2, 2.2, 2.9, 3.0, -13.86, -13.85);
    box('woodDark', -4.0, -1.0, 1.25, 2.4, -13.92, -13.8);
    // Salotto con camino, librerie, divani, tavolino e lampada da terra
    box('marble', -9, -8.2, 0, 1.33, 8.7, 11.3);
    box('dark', -8.92, -8.18, 0.02, 0.95, 9.4, 10.6);
    box('ember', -8.85, -8.3, 0.02, 0.08, 9.6, 10.4);
    box('woodDark', -9, -8.62, 0, 2.3, 5.9, 8.3);
    box('woodDark', -9, -8.62, 0, 2.3, 11.7, 13.85);
    const sofa = (key, x, z, ry, len) => {
      put(key, new THREE.BoxGeometry(len, 0.42, 0.86), x, 0.21, z, ry);
      const back = new THREE.BoxGeometry(len, 0.48, 0.2);
      back.translate(0, 0.66, -0.33);
      put(key, back, x, 0, z, ry);
      for (const s of [-1, 1]) {
        const arm = new THREE.BoxGeometry(0.18, 0.62, 0.86);
        arm.translate(s * (len / 2 - 0.09), 0.31, 0);
        put(key, arm, x, 0, z, ry);
      }
    };
    sofa('velvet', -5.4, 8.25, 0, 2.4);
    sofa('velvet', -5.4, 11.75, Math.PI, 2.4);
    sofa('velvetBlue', -3.25, 10.0, -Math.PI / 2, 0.95);
    box('woodDark', -6.05, -4.75, 0.38, 0.43, 9.65, 10.35);
    cyl('brass', 0.015, 0.015, 1.6, -3.4, 0.82, 12.6, 6);
    cyl('glow', 0.15, 0.22, 0.26, -3.4, 1.7, 12.6, 16);
    // Sala colazioni e bar
    for (const [x, z] of [[10.2, 4.6], [14.0, 4.6], [10.2, 9.4], [14.0, 9.4]]) cyl('linen', 0.64, 0.7, 0.78, x, 0.39, z, 28);
    box('woodDark', 13.2, 13.9, 0, 1.06, -9.4, -3.0);
    box('marbleDark', 13.08, 13.95, 1.06, 1.12, -9.45, -2.95);
    box('woodDark', 16.35, 17, 0, 0.95, -9.4, -3.0);
    // Piante all'ingresso e accanto alla reception
    for (const [x, z, s] of [[-1.95, 13.35, 1.1], [1.95, 13.35, 1.1], [-7.3, -13.25, 1.3], [7.3, -13.25, 1.3]]) {
      cyl('pot', 0.24 * s, 0.18 * s, 0.5 * s, x, 0.25 * s, z, 16);
      put('leaf', new THREE.IcosahedronGeometry(0.42 * s, 1), x, 0.92 * s, z);
    }
    // Tende ai lati delle finestre della parete d'ingresso (viste da fuori ai bordi dei vetri)
    for (const x of [-5, 5, 10.5, 14.5]) for (const sd of [-1, 1]) box('velvet', x + sd * (WIN_W / 2 + 0.09), x + sd * (WIN_W / 2 + 0.51), 0.73, 3.38, 13.86, 13.93);
    // Lampadari
    for (const [x, z, r] of [[0, -6, 0.75], [0, 2, 0.85], [-4, 10, 0.6], [12, 6, 0.65]]) {
      cyl('brass', 0.012, 0.012, 0.6, x, yc - 0.3, z, 6);
      put('glow', new THREE.SphereGeometry(r * 0.45, 16, 10), x, yc - 0.85, z);
      put('brass', new THREE.TorusGeometry(r * 0.7, 0.03, 6, 24).rotateX(Math.PI / 2), x, yc - 0.95, z);
    }
    const group = new THREE.Group();
    for (const [key, geos] of parts) group.add(new THREE.Mesh(mergeGeometries(geos), mats[key]));
    group.position.copy(INTERIOR_ORIGIN);
    group.visible = false;
    this.game.scene.add(group);
    group.updateMatrixWorld(true);
    this.proxy = group;
    this.proxyMats = Object.values(mats);
  }

  /* ---------- Finestre della hall: foto della strada ---------- */
  /** Finestre della hall (una volta): punto di ripresa, raggio delle facciate di fronte, cinque texture e materiale. */
  makeWins(list) {
    this.wins = list.map((p) => {
      p.mesh.updateWorldMatrix(true, false);
      const eyeLobby = new THREE.Vector3().setFromMatrixPosition(p.mesh.matrixWorld);
      eyeLobby.z += EYE_OUT; // nella hall +Z è fuori
      const eye = eyeLobby.clone().applyMatrix4(this.M);
      const tex = FACES.map(() => {
        const t = new THREE.FramebufferTexture(FACE_SIZE, FACE_SIZE);
        t.minFilter = THREE.LinearFilter;
        t.magFilter = THREE.LinearFilter;
        return t;
      });
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          fF: { value: tex[0] }, fR: { value: tex[1] }, fL: { value: tex[2] }, fU: { value: tex[3] }, fD: { value: tex[4] },
          eye: { value: eyeLobby },
          ground: { value: GROUND_Y },
          radius: { value: this.facingDistance(eye) },
        },
        vertexShader: VIEW_VS,
        fragmentShader: VIEW_FS,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      });
      const quad = new THREE.Mesh(p.mesh.geometry, mat); // stessa geometria della finestra (dell'interno: non si libera qui)
      quad.matrixAutoUpdate = false;
      quad.visible = false;
      this.bgScene.add(quad);
      return { eye, tex, mat, quad, mask: 0 };
    });
  }

  /** Distanza delle facciate di fronte alla finestra (raycast sui palazzi della città), per la correzione della parallasse. */
  facingDistance(eye) {
    const hits = [], ray = this.ray, cols = this.game.world.collidables || [];
    ray.far = 80;
    for (const a of [-0.5, -0.25, 0, 0.25, 0.5]) {
      for (const dy of [0, 3]) {
        this._v.set(Math.sin(a), 0, Math.cos(a) * this.nz);
        ray.set(this._c.set(eye.x, eye.y + dy, eye.z), this._v);
        const h = ray.intersectObjects(cols, false);
        if (h.length) hits.push(h[0].distance);
      }
    }
    if (!hits.length) return PROXY_DEFAULT;
    hits.sort((x, y) => x - y);
    return THREE.MathUtils.clamp(hits[Math.floor(hits.length / 2)], PROXY_MIN, PROXY_MAX);
  }

  /** Entrando nell'albergo (game.openInterior, durante la dissolvenza): finestre legate al nuovo interno, foto se servono. */
  hotelOpened() {
    if (!this.active) return;
    const g = this.game, K = g.interior && g.interior.hotel;
    if (!K || !K.portals || !K.portals.length) return;
    this.bound = g.interior;
    this.list = K.portals;
    if (!this.wins) this.makeWins(this.list);
    this.list.forEach((p, i) => {
      const w = this.wins[i];
      if (!w) return;
      p.mesh.updateWorldMatrix(true, false);
      w.quad.geometry = p.mesh.geometry;
      w.quad.matrix.copy(p.mesh.matrixWorld);
      w.quad.matrixWorldNeedsUpdate = true;
      w.quad.updateMatrixWorld(true);
    });
    if (!this.queue.length && this.stale()) this.startShots();
  }

  hotelClosed() {
    const K = this.bound && this.bound.hotel;
    if (K && K.portalDepth) { K.portalDepth.dispose(); K.portalDepth = null; }
    this.bound = null;
    this.list = null;
    if (this.wins) for (const w of this.wins) w.quad.visible = false;
  }

  clockNow() { return this.game.day * 24 + this.game.hour; }

  /** Foto da rifare? (mai fatte, luce del giorno cambiata, o troppo vecchie) */
  stale() {
    if (!this.wins) return false;
    if (this.shotClock === null) return true;
    const g = this.game, L = g.dayCycle.skyAt(g.hour);
    return Math.abs(L.day - this.shotDay) >= 0.06 || Math.abs(L.dusk - this.shotDusk) >= 0.08 || Math.abs(this.clockNow() - this.shotClock) >= MAX_AGE_H;
  }

  startShots() {
    const g = this.game, L = g.dayCycle.skyAt(g.hour);
    this.shotDay = L.day;
    this.shotDusk = L.dusk;
    this.shotClock = this.clockNow();
    if (g.fleet) g.fleet.still(g.player.feet); // auto in sosta: tutte, non solo quelle inquadrate prima di entrare
    this.queue.length = 0;
    for (const w of this.wins) for (let f = 0; f < FACES.length; f++) this.queue.push({ w, f });
  }

  /** Il fotogramma contiene un quadrato di FACE_SIZE pixel? (le foto si fanno nell'angolo in basso a sinistra) */
  canShoot() {
    this.game.renderer.getDrawingBufferSize(this._size);
    return this._size.x >= FACE_SIZE && this._size.y >= FACE_SIZE;
  }

  /** Prime foto: più facce per fotogramma (entro SHOT_BUDGET_MS); aggiornamenti: una faccia per fotogramma. */
  shoot() {
    if (!this.canShoot()) return;
    const first = this.wins.some((w) => w.mask !== ALL_FACES);
    const t0 = performance.now();
    this.beginShots();
    try {
      do {
        const { w, f } = this.queue.shift();
        this.shootFace(w, f);
      } while (first && this.queue.length && performance.now() - t0 < SHOT_BUDGET_MS);
    } finally {
      this.endShots();
    }
  }

  beginShots() {
    const r = this.game.renderer;
    r.getSize(this._size);
    this.shot = { exposure: r.toneMappingExposure, autoShadow: r.shadowMap.autoUpdate, autoClear: r.autoClear, W: this._size.x, H: this._size.y };
    // La città è ferma: le matrici sono quelle dell'ultimo fotogramma (aggiornare 15.000 oggetti costa ~4 ms a foto)
    this.game.scene.matrixWorldAutoUpdate = false;
    r.toneMappingExposure = this.enterOutdoor(this.doorAt);
    r.shadowMap.autoUpdate = false;
    r.autoClear = true;
    this.hideFriends(true);
    r.setRenderTarget(null);
    r.setScissorTest(false);
    const pr = r.getPixelRatio();
    r.setViewport(0, 0, (FACE_SIZE + 0.5) / pr, (FACE_SIZE + 0.5) / pr);
  }

  endShots() {
    const r = this.game.renderer, s = this.shot;
    r.setViewport(0, 0, s.W, s.H);
    this.hideFriends(false);
    this.leaveOutdoor();
    r.toneMappingExposure = s.exposure;
    r.shadowMap.autoUpdate = s.autoShadow;
    r.autoClear = s.autoClear;
    this.game.scene.matrixWorldAutoUpdate = true;
    this.shot = null;
  }

  /** Una faccia: la città resa sullo schermo (stessi shader del fotogramma) e copiata nella sua texture. */
  shootFace(w, f) {
    const r = this.game.renderer, cam = this.faceCam, s = this.nz;
    const [fw, up] = FACES[f];
    cam.position.copy(w.eye);
    cam.up.set(up[0] * s, up[1], up[2] * s);
    cam.lookAt(w.eye.x + fw[0] * s, w.eye.y + fw[1], w.eye.z + fw[2] * s);
    cam.updateMatrixWorld();
    r.render(this.game.scene, cam);
    r.copyFramebufferToTexture(this._zero, w.tex[f]);
    w.mask |= 1 << f;
  }

  /** Amici e loro mezzi fuori dalle foto (sono disegnati dal vivo); fuori anche il tuo personaggio. */
  hideFriends(on) {
    if (!on) {
      for (const o of this.hidden) o.visible = true;
      this.hidden.length = 0;
      return;
    }
    const hide = (o) => { if (o && o.visible) { o.visible = false; this.hidden.push(o); } };
    const rp = this.game.remotes;
    if (rp) {
      for (const av of rp.avatars.values()) {
        hide(av.mesh);
        if (av.label) hide(av.label.sprite);
        if (av.bubble) hide(av.bubble.sprite);
      }
      for (const car of rp.cars.values()) hide(car.v.mesh);
    }
    if (this.game.player.mesh) hide(this.game.player.mesh);
  }

  /** Mezzo di un amico davanti alla facciata dell'albergo (si vede dalle finestre della hall)? */
  carInFront(car) {
    const m = car.v.mesh;
    return m.visible && (m.position.z - this.door.z) * this.nz >= 0.5;
  }

  /** Amici (o loro mezzi) da disegnare dal vivo attraverso le finestre della hall? */
  friendsOutside() {
    const rp = this.game.remotes;
    if (!rp) return false;
    for (const av of rp.avatars.values()) if (av.visible && av.peek) return true;
    for (const car of rp.cars.values()) if (this.carInFront(car)) return true;
    return false;
  }

  /** Matrici degli amici e dei loro mezzi (si sono mossi in questo fotogramma; il resto della scena non serve). */
  updateFriends() {
    const rp = this.game.remotes;
    if (!rp) return;
    for (const av of rp.avatars.values()) {
      if (av.mesh) av.mesh.updateMatrixWorld();
      if (av.label) av.label.sprite.updateMatrixWorld();
      if (av.bubble) av.bubble.sprite.updateMatrixWorld();
    }
    for (const car of rp.cars.values()) car.v.mesh.updateMatrixWorld(); // dopo gli amici: un passeggero è figlio del mezzo
  }

  /** Per il passaggio dal vivo dalla hall: via i mezzi degli amici dietro la facciata (rimessi da hideFriends(false)). */
  hideBehindFacade() {
    const rp = this.game.remotes;
    if (!rp) return;
    for (const car of rp.cars.values()) {
      const m = car.v.mesh;
      if (m.visible && !this.carInFront(car)) { m.visible = false; this.hidden.push(m); }
    }
  }

  /* ---------- Stato ---------- */
  /** Paradiso, Inferno, viaggio: niente finestre-portale né foto. */
  blocked() {
    const g = this.game;
    return !this.active || !!g.paradise || !!g.inferno || !!(g.railway && g.railway.trip) || !!(g.flights && g.flights.trip) || !!(g.openUis && g.openUis.has('journey'));
  }

  /** 'in' dalla hall (piano terra dell'albergo), 'out' dalla strada vicino alla porta, null altrimenti. */
  currentMode() {
    const g = this.game;
    if (this.blocked()) return null;
    if (g.interior) {
      const K = g.interior.hotel;
      if (!K || g.interior !== this.bound || !this.list || !this.wins || !K.floorG[0].visible) return null;
      return 'in';
    }
    const c = g.camera.position, d = this.door;
    if (Math.hypot(c.x - d.x, c.z - d.z) > PEEK_RANGE) return null;
    return (c.z - d.z) * this.nz > 0.06 ? 'out' : null;
  }

  update() {
    if (!this.active) return;
    const g = this.game;
    if (this.bound && g.interior !== this.bound) this.hotelClosed(); // uscito dall'albergo (qualsiasi strada)
    this.mode = this.currentMode();
    // Dentro l'albergo: foto della strada (le prime durante la dissolvenza, poi quando la luce cambia)
    if (this.bound && !this.blocked()) {
      if (!this.queue.length && this.stale()) this.startShots();
      if (this.queue.length) this.shoot();
    }
    // Dalla hall: riflessi dell'aperto pronti per gli amici visti dal vivo
    if (this.mode === 'in') g.dayCycle.portalEnv(g.hour);
  }

  /** Zona multiplayer che si vede attraverso le finestre ('o' dalla hall, la hall dalla strada) o null. */
  peekArea() {
    if (this.mode === 'in') return 'o';
    if (this.mode === 'out') return this.area;
    return null;
  }

  /** Un amico della zona vista dalle finestre si mostra? (davanti all'albergo e in vista / al piano terra della hall) */
  peekOk(s, av = null) {
    const d = this.door;
    if (this.mode === 'in') {
      if ((s.z - d.z) * this.nz <= 0.2 || Math.hypot(s.x - d.x, s.z - d.z) >= FRIEND_RANGE) return false;
      return av ? this.inSight(av, s) : true;
    }
    if (this.mode === 'out') return s.y < LOBBY_TOP;
    return false;
  }

  /** Dalla hall: l'amico all'aperto non è nascosto da un palazzo (raycast dalla porta, ogni SIGHT_EVERY ms). */
  inSight(av, s) {
    const now = performance.now();
    let c = this.sight.get(av);
    if (c && now - c.t < SIGHT_EVERY) return c.ok;
    if (!c) { c = { t: 0, ok: false }; this.sight.set(av, c); }
    c.t = now;
    const o = this.doorAt, to = this._v.set(s.x, s.y + 1.5, s.z).sub(o);
    const dist = to.length();
    if (dist < 1) return (c.ok = true);
    this.ray.set(o, to.divideScalar(dist));
    this.ray.far = dist - 0.6;
    c.ok = this.ray.intersectObjects(this.game.world.collidables || [], false).length === 0;
    return c.ok;
  }

  /** Posizione della camera portata dall'altra parte delle finestre (targhette degli amici visti attraverso il vetro). */
  mapCamera() {
    const c = this._cam.copy(this.game.camera.position);
    if (this.mode === 'in') return c.applyMatrix4(this.M);
    if (this.mode === 'out') return c.applyMatrix4(this.Minv);
    return c;
  }

  /* ---------- Disegno ---------- */
  /** Da game.render(): la funzione del passaggio preliminare se le finestre sono inquadrate, altrimenti null. */
  prepare() {
    if (!this.active) return null;
    const g = this.game;
    const mode = (this.mode = this.currentMode());
    // Ubriaco o sotto effetto la scena passa da un render target: finestre dipinte (niente portale)
    const sober = !(g.drunkView >= 0.01 || g.tripView > 0.0125);
    let on = false;
    if (sober && mode === 'out') on = this.screenRect(this.panes);
    else if (sober && mode === 'in') {
      const ready = this.readyList;
      ready.length = 0;
      this.list.forEach((p, i) => { if (this.wins[i] && this.wins[i].mask === ALL_FACES) ready.push(p); });
      on = ready.length > 0 && this.screenRect(ready);
    }
    this.setPortals(this.panes, on && mode === 'out', this.depthMat);
    if (this.list && g.interior === this.bound) {
      const K = this.bound.hotel;
      if (!K.portalDepth) K.portalDepth = new THREE.MeshBasicMaterial({ colorWrite: false });
      this.list.forEach((p, i) => {
        const w = this.wins && this.wins[i];
        const live = on && mode === 'in' && !!w && w.mask === ALL_FACES;
        this.setPortal(p, live, K.portalDepth);
        if (w) w.quad.visible = live;
      });
    }
    if (!on) return null;
    if (mode === 'out' && !this.proxy) this.buildProxy();
    return this.passFn;
  }

  setPortals(list, on, depth) {
    for (const p of list) this.setPortal(p, on, depth);
  }

  setPortal(p, on, depth) {
    if (!p.rest && p.mesh.material !== depth) p.rest = p.mesh.material;
    const m = on ? depth : p.rest;
    if (m && p.mesh.material !== m) p.mesh.material = m;
    p.glass.visible = on;
  }

  /** Rettangolo dello schermo (pixel CSS, origine in alto a sinistra) che contiene le finestre inquadrate di fronte. */
  screenRect(list) {
    const g = this.game, cam = g.camera;
    cam.updateMatrixWorld();
    g.renderer.getSize(this._size);
    const W = this._size.x, H = this._size.y;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of list) {
      const m = p.mesh;
      if (!shown(m)) continue;
      const geo = m.geometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      const bb = geo.boundingBox;
      // Solo le finestre viste dal lato giusto (la normale del piano guarda verso la camera)
      this._c.setFromMatrixPosition(m.matrixWorld);
      this._n.set(0, 0, 1).transformDirection(m.matrixWorld);
      if (this._v.copy(cam.position).sub(this._c).dot(this._n) <= 0) continue;
      let full = false;
      for (let k = 0; k < 4; k++) {
        this._v.set(k & 1 ? bb.max.x : bb.min.x, k & 2 ? bb.max.y : bb.min.y, 0).applyMatrix4(m.matrixWorld).applyMatrix4(cam.matrixWorldInverse);
        if (this._v.z > -cam.near) { full = true; break; } // un angolo dietro la camera: tutto lo schermo
        this._v.applyMatrix4(cam.projectionMatrix);
        const sx = ((this._v.x + 1) / 2) * W, sy = ((1 - this._v.y) / 2) * H;
        if (sx < x0) x0 = sx;
        if (sx > x1) x1 = sx;
        if (sy < y0) y0 = sy;
        if (sy > y1) y1 = sy;
      }
      if (full) { x0 = 0; y0 = 0; x1 = W; y1 = H; break; }
    }
    x0 = Math.max(0, Math.floor(x0));
    y0 = Math.max(0, Math.floor(y0));
    x1 = Math.min(W, Math.ceil(x1));
    y1 = Math.min(H, Math.ceil(y1));
    if (!(x1 - x0 >= 1 && y1 - y0 >= 1)) return false;
    const R = this.rect;
    R.x = x0; R.y = y0; R.w = x1 - x0; R.h = y1 - y0; R.W = W; R.H = H;
    return true;
  }

  /**
   * Camera virtuale: la camera vera dall'altra parte delle finestre, inquadratura limitata al rettangolo delle finestre.
   * Il piano lontano resta quello della camera: la città e gli interni (a più di 5 km l'una dagli altri) non si vedono.
   */
  aimVirtual(toStreet) {
    const cam = this.game.camera, v = this.virt, R = this.rect;
    this._m.multiplyMatrices(toStreet ? this.M : this.Minv, cam.matrixWorld);
    this._m.decompose(v.position, v.quaternion, v.scale);
    v.fov = cam.fov;
    v.aspect = cam.aspect;
    v.near = cam.near;
    v.far = cam.far;
    v.zoom = cam.zoom;
    v.setViewOffset(R.W, R.H, R.x, R.y, R.w, R.h);
    v.updateMatrixWorld(true);
    return v;
  }

  /** Passaggio preliminare (dentro DrunkEffect.render, dopo la pulizia del fotogramma e prima della scena). */
  pass() {
    const g = this.game, r = g.renderer;
    const inside = this.mode === 'in';
    if (!inside && !this.proxy) return;
    const exposure = r.toneMappingExposure, autoShadow = r.shadowMap.autoUpdate, autoClear = r.autoClear;
    r.shadowMap.autoUpdate = false; // la shadow map resta quella del fotogramma
    r.autoClear = false;
    // Niente aggiornamento di tutta la scena a ogni render (~4 ms): solo gli amici, che si sono mossi
    g.scene.matrixWorldAutoUpdate = false;
    let lit = false, hemis = false, cut = false, behind = false;
    try {
      this.updateFriends();
      if (inside) {
        // 1) la strada fotografata, esattamente dentro i vetri (camera vera, un quadrilatero per finestra)
        r.render(this.bgScene, g.camera);
        // 2) gli amici all'aperto e i loro mezzi, dal vivo, con la luce dell'ora
        if (this.friendsOutside()) {
          const v = this.aimVirtual(true);
          r.toneMappingExposure = g.dayCycle.portalOutdoor(g.hour, this.doorAt, this.lamps);
          lit = true;
          this.hemisOff(true);
          hemis = true;
          this.hideBehindFacade();
          behind = true;
          this.scissor(true);
          cut = true;
          r.render(g.scene, v);
        }
      } else {
        // La hall semplificata (e gli amici al piano terra) vista dalla strada
        const v = this.aimVirtual(false);
        this.proxy.visible = true;
        r.toneMappingExposure = g.dayCycle.portalIndoor();
        lit = true;
        this.scissor(true);
        cut = true;
        r.render(g.scene, v);
      }
    } finally {
      if (cut) this.scissor(false);
      if (behind) this.hideFriends(false);
      r.clearDepth();
      if (this.proxy) this.proxy.visible = false;
      if (hemis) this.hemisOff(false);
      if (lit) g.dayCycle.portalRestore();
      r.toneMappingExposure = exposure;
      r.shadowMap.autoUpdate = autoShadow;
      r.autoClear = autoClear;
      g.scene.matrixWorldAutoUpdate = true;
    }
  }

  scissor(on) {
    const r = this.game.renderer, R = this.rect;
    if (on) {
      const by = R.H - R.y - R.h;
      r.setViewport(R.x, by, R.w, R.h);
      r.setScissor(R.x, by, R.w, R.h);
      r.setScissorTest(true);
    } else {
      r.setScissorTest(false);
      r.setViewport(0, 0, R.W, R.H);
      r.setScissor(0, 0, R.W, R.H);
    }
  }

  /** Le luci emisferiche dell'interno non hanno distanza: spente per il passaggio (intensità, non visibilità). */
  hemisOff(on) {
    const g = this.game;
    if (on) {
      if (this.hemiOf !== g.interior) {
        this.hemiOf = g.interior;
        this.hemis = [];
        if (g.interior) g.interior.group.traverse((o) => { if (o.isHemisphereLight || o.isAmbientLight) this.hemis.push([o, 0]); });
      }
      for (const h of this.hemis) { h[1] = h[0].intensity; h[0].intensity = 0; }
    } else for (const h of this.hemis) h[0].intensity = h[1];
  }

  /** Per le foto: città, cielo e mezzi parcheggiati con la luce dell'ora (le luci della hall restano, spente). */
  enterOutdoor(at) {
    const g = this.game;
    const exposure = g.dayCycle.portalOutdoor(g.hour, at, this.lamps);
    this.hemisOff(true);
    g.world.setVisible(true);
    for (const veh of g.vehicles.list) veh.mesh.visible = !veh.inGarage;
    return exposure;
  }

  leaveOutdoor() {
    const g = this.game;
    g.world.setVisible(false);
    for (const veh of g.vehicles.list) veh.mesh.visible = false;
    this.hemisOff(false);
    g.dayCycle.portalRestore();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (!this.door) return;
    const world = this.game.world;
    if (this.facade) {
      if (this.facade.parent) this.facade.parent.remove(this.facade);
      this.facade.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      const i = world.windowMaterials.indexOf(this.glowMat);
      if (i >= 0) world.windowMaterials.splice(i, 1);
      for (const m of [this.glowMat, this.paneMat, this.bronzeMat, this.sillMat]) m.dispose();
    }
    if (this.proxy) {
      this.game.scene.remove(this.proxy);
      this.proxy.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      for (const m of this.proxyMats) m.dispose();
      this.proxy = null;
    }
    if (this.wins) {
      for (const w of this.wins) {
        for (const t of w.tex) t.dispose();
        w.mat.dispose();
        this.bgScene.remove(w.quad);
      }
      this.wins = null;
    }
    this.queue.length = 0;
    this.depthMat.dispose();
  }
}
