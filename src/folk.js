// Passanti visti da qualche metro in su: gente animata a centinaia in pochissime draw call.
// Ogni tipo di corpo (sesso e capigliatura) viene costruito con characters.js, messo in moto dall'animatore vero e
// «cotto» fotogramma per fotogramma in una texture (camminata, corsa, fermo, telefono in mano, telefonata). Il vertex
// shader legge da lì la posa e la interpola: ogni passante ha la sua fase, la sua statura, i suoi colori (pelle, capelli,
// camicia, pantaloni, scarpe, barba, maniche, cappellino, occhiali) ed è un'istanza sola. Due versioni: media (con l'ombra) e lontana.
// I fotogrammi seguono la stessa fase del passo di characters.js: il passaggio alla persona vera, da vicino, non si nota.
// Serve WebGL2 (texelFetch, gl_VertexID): senza, FolkCrowd.supported è false e npcs.js disegna le persone intere come prima.
import * as THREE from 'three';
import { makePerson, HumanAnimator, BASE_HEIGHT, CLOTH_MAX } from './characters.js';
import { paintTone } from './vehicle.js';
import { bakePose, clusters, simplified, dropPerson } from './crowd.js';
import { MOBILE } from './settings.js';

const SLOT = { SKIN: 0, HAIR: 1, SHIRT: 2, PANTS: 3, SHOES: 4, FIXED: 5, BEARD: 6, SLEEVE: 7, CAP: 8, GLASSES: 9 };
/** Colori segnaposto (scuri: paintTone non li tocca): durante la cottura dicono a quale parte del corpo appartiene ogni mesh. */
const MARK = { skin: 0xf01020, hair: 0x10f020, shirt: 0x2010f0, pants: 0x907010, shoes: 0x107060, cap: 0xe010f0 };
const TYPES = ['m-short', 'm-curly', 'm-bald', 'f-long', 'f-bun', 'f-curly', 'f-short'];
const WALK = MOBILE ? 8 : 12, RUN = MOBILE ? 8 : 10;
/** Primo fotogramma e numero di fotogrammi di ogni animazione. */
const CLIP = { walk: [0, WALK], run: [WALK, RUN], idle: [WALK + RUN, 2], phone: [WALK + RUN + 2, 2], call: [WALK + RUN + 4, 2] };
const FRAMES = WALK + RUN + 6;
const WALK_SPEED = 1.35, RUN_SPEED = 4.4; // m/s delle due andature cotte
const MAX = MOBILE ? 32 : 64; // istanze per tipo e versione
const NEAR = MOBILE ? 24 : 46; // m: sotto questa distanza la versione media
const FATTEN = 0.007; // m: la versione lontana si gonfia di quanto braccia e gambe si assottigliano semplificandole
const FADE = 14; // m: gli ultimi metri prima della distanza massima, in dissolvenza
const TAU = Math.PI * 2;
const _s = new THREE.Sphere(new THREE.Vector3(), 3), _f = new THREE.Frustum(), _m = new THREE.Matrix4(), _c = new THREE.Color();

/** Fase del passo al secondo per una velocità (stessa formula dell'animatore di characters.js). */
export function gaitRate(speed) {
  const run = Math.min(1, Math.max(0, (speed - 3.6) / 3));
  return speed * (2.3 - run * 0.55) + (speed > 0.05 ? 1.1 : 0);
}

/* =====================================================================
   Cottura
   ===================================================================== */
const BAKED = new Map(); // tipo → [versione media, versione lontana] (una volta sola, per tutte le partite)

function markSlots(person, sex) {
  const U = person.userData, lip = new THREE.Color(MARK.skin).multiplyScalar(0.74).getHex();
  const under = (o, ...nodes) => { for (let p = o; p; p = p.parent) if (nodes.includes(p)) return true; return false; };
  person.traverse((o) => {
    if (!o.isMesh || !o.material.color) return;
    const hex = o.material.color.getHex();
    let slot = SLOT.FIXED, shade = 1;
    if (hex === MARK.skin) slot = under(o, U.armL, U.armR) && !under(o, U.handL, U.handR) ? SLOT.SLEEVE : SLOT.SKIN;
    else if (hex === lip) { slot = SLOT.SKIN; shade = 0.74; } else if (hex === MARK.hair) slot = sex === 'm' && under(o, U.head) && o.position.y < 0.09 ? SLOT.BEARD : SLOT.HAIR;
    else if (hex === MARK.shirt) slot = SLOT.SHIRT;
    else if (hex === MARK.pants) slot = SLOT.PANTS;
    else if (hex === MARK.shoes) slot = SLOT.SHOES;
    else if (hex === MARK.cap) slot = SLOT.CAP;
    else if (hex === 0x111111 && o.material.metalness > 0.5) { slot = SLOT.GLASSES; shade = 0.006; } else { const c = o.material.color; shade = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722; }
    // bakePose salva la radice: nel canale rosso resta il numero della parte, nel verde la tinta
    o.userData.bake = new THREE.Color((slot / 255) ** 2, shade, 0);
  });
}

function bakeType(type) {
  const done = BAKED.get(type);
  if (done) return done;
  const [sex, hairStyle] = type.split('-');
  const person = makePerson({ ...MARK, sex, hairStyle, sleeves: 'short', beard: sex === 'm', glasses: true, height: BASE_HEIGHT });
  markSlots(person, sex);
  const anim = new HumanAnimator(person), frames = [];
  let C = null;
  const snap = () => {
    const raw = bakePose(person, !C);
    C = C || [clusters(raw, false, { size: 1.35, drop: 0.0085 }), clusters(raw, true, { size: 1.5, drop: 0.03 })];
    frames.push(C.map((c) => simplified(raw, c)));
  };
  // Andature: quattro cicli interi perché le molle vadano a regime, poi un ciclo a fotogrammi regolari dalla fase zero
  const cycle = (speed, n) => {
    const dt = TAU / gaitRate(speed) / (n * 5), st = { speed, state: 'auto', grounded: true, look: 0 };
    anim.phase = 0;
    for (let i = 0; i < n * 20; i++) anim.update(dt, st);
    for (let i = 0; i < n; i++) { snap(); for (let k = 0; k < 5; k++) anim.update(dt, st); }
  };
  const still = (state) => {
    const st = { speed: 0, state, grounded: true, look: 0 };
    for (let i = 0; i < 70; i++) anim.update(1 / 30, st);
    snap();
    for (let i = 0; i < 42; i++) anim.update(1 / 30, st);
    snap();
  };
  cycle(WALK_SPEED, WALK);
  cycle(RUN_SPEED, RUN);
  for (const s of ['auto', 'phone', 'call']) still(s);
  dropPerson(person);
  const half = THREE.DataUtils.toHalfFloat;
  const out = [0, 1].map((level) => {
    const n = C[level].n, W = Math.min(n, 2048), rows = Math.ceil(n / W), data = new Uint16Array(W * rows * FRAMES * 2 * 4);
    frames.forEach((F, f) => {
      const { pos, nor } = F[level], fat = level ? FATTEN / 127 : 0;
      let a = f * 2 * rows * W * 4, b = a + rows * W * 4;
      for (let i = 0; i < n * 3; i += 3) {
        for (let e = 0; e < 3; e++) data[a++] = half(pos[i + e] + nor[i + e] * fat);
        a++;
        data[b++] = half(nor[i] / 127); data[b++] = half(nor[i + 1] / 127); data[b++] = half(nor[i + 2] / 127); b++;
      }
    });
    const tex = new THREE.DataTexture(data, W, rows * FRAMES * 2, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.minFilter = tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.userData.sharedAsset = true;
    tex.needsUpdate = true;
    const first = frames[0][level], slot = new Uint8Array(n * 2);
    for (let i = 0; i < n; i++) { slot[i * 2] = first.col[i * 3]; slot[i * 2 + 1] = first.col[i * 3 + 1]; }
    return { tex, size: new THREE.Vector2(W, rows), slot, pos: first.pos, idx: C[level].idx };
  });
  BAKED.set(type, out);
  return out;
}

/* =====================================================================
   Shader
   ===================================================================== */
const PARS = `#include <common>
attribute vec2 aSlot;
attribute vec4 iPos;
attribute vec4 iAnim;
attribute vec4 iSkin;
attribute vec4 iHair;
attribute vec4 iShirt;
attribute vec4 iPants;
attribute vec4 iShoes;
attribute vec4 iCap;
uniform highp sampler2D uVat;
uniform vec2 uSize;
vec3 folkTex(int f, int k) { int w = int(uSize.x), h = int(uSize.y); return texelFetch(uVat, ivec2(gl_VertexID % w, (f * 2 + k) * h + gl_VertexID / w), 0).xyz; }
vec3 folkTurn(vec3 v) { float c = cos(iPos.w), s = sin(iPos.w); return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z); }`;
const POSE = `
  int fA = int(iAnim.x + 0.5), fB = int(iAnim.y + 0.5), slot = int(aSlot.x * 255.0 + 0.5);
  vec3 folkP = mix(folkTex(fA, 0), folkTex(fB, 0), iAnim.z);
  if ((slot == ${SLOT.CAP} && iShirt.w < 0.5) || (slot == ${SLOT.GLASSES} && iPants.w < 0.5)) folkP = vec3(0.0, 1.5, 0.0);`;
const PLACE = '\n  vec3 transformed = iPos.xyz + folkTurn(folkP * iAnim.w);';

function folkMaterial(B) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uVat = { value: B.tex };
    sh.uniforms.uSize = { value: B.size };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `${PARS}\nvarying vec3 vTint;\nvarying vec2 vFolk;`)
      .replace('#include <beginnormal_vertex>', `\n  vec3 objectNormal = folkTurn(normalize(mix(folkTex(fA, 1), folkTex(fB, 1), iAnim.z)));`)
      .replace('#include <begin_vertex>', PLACE)
      .replace('#include <color_vertex>', `${POSE}
  vec3 tc = slot == ${SLOT.SKIN} ? iSkin.rgb : slot == ${SLOT.HAIR} ? iHair.rgb : slot == ${SLOT.SHIRT} ? iShirt.rgb : slot == ${SLOT.PANTS} ? iPants.rgb
    : slot == ${SLOT.SHOES} ? iShoes.rgb : slot == ${SLOT.BEARD} ? mix(iSkin.rgb, iHair.rgb, iSkin.w) : slot == ${SLOT.SLEEVE} ? mix(iSkin.rgb, iShirt.rgb, iHair.w)
    : slot == ${SLOT.CAP} ? iCap.rgb : vec3(1.0);
  vTint = tc * tc * aSlot.y * aSlot.y;
  vFolk = vec2(slot == ${SLOT.SKIN} ? 0.55 : slot == ${SLOT.SHOES} ? 0.5 : slot == ${SLOT.HAIR} || slot == ${SLOT.BEARD} ? 0.72 : slot == ${SLOT.GLASSES} ? 0.16 : 0.9, iShoes.w);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTint;\nvarying vec2 vFolk;')
      .replace('#include <color_fragment>', `diffuseColor.rgb *= vTint;
  if (vFolk.y < 0.99 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > vFolk.y) discard;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFolk.x;');
  };
  m.customProgramCacheKey = () => 'sfp-folk';
  return m;
}

function folkDepth(B) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uVat = { value: B.tex };
    sh.uniforms.uSize = { value: B.size };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', PARS).replace('#include <begin_vertex>', POSE + PLACE);
  };
  m.customProgramCacheKey = () => 'sfp-folk-depth';
  return m;
}

/* =====================================================================
   Aspetto di un passante
   ===================================================================== */
/** Tipo di corpo, colori e statura di un aspetto di characters.js (randomLook), pronti per l'istanza. */
export function folkOf(look) {
  const f = look.sex === 'f', st = look.hairStyle;
  const type = f ? (st === 'bun' || st === 'curly' || st === 'short' ? `f-${st}` : 'f-long') : st === 'curly' || st === 'bald' ? `m-${st}` : 'm-short';
  const bytes = new Uint8Array(24);
  const put = (at, hex, w, cloth = true) => {
    if (cloth) paintTone(hex, _c, CLOTH_MAX); else _c.set(hex);
    bytes[at] = Math.round(255 * Math.sqrt(_c.r));
    bytes[at + 1] = Math.round(255 * Math.sqrt(_c.g));
    bytes[at + 2] = Math.round(255 * Math.sqrt(_c.b));
    bytes[at + 3] = w ? 255 : 0;
  };
  put(0, look.skin, look.beard, false);
  put(4, look.hair, look.sleeves === 'long', false);
  put(8, look.shirt, look.cap != null);
  put(12, look.pants, !!look.glasses);
  put(16, look.shoes, true);
  put(20, look.cap ?? 0, false);
  return { type, bytes, scale: (look.height || BASE_HEIGHT) / BASE_HEIGHT };
}

/* =====================================================================
   Disegno
   ===================================================================== */
export class FolkCrowd {
  /** Il dispositivo può disegnare la folla leggera? */
  static supported(renderer) { return !!renderer.capabilities.isWebGL2; }

  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'folk';
    this.group.userData.ownLod = true; // citylod.js: distanza e dettaglio si decidono qui
    parent.add(this.group);
    this.sets = {};
    this.cam = new THREE.Vector3();
    this.reach = 120;
    for (const t of TYPES) this.sets[t] = bakeType(t).map((B, level) => this.makeSet(B, level));
  }

  makeSet(B, level) {
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(B.pos, 3));
    geo.setAttribute('aSlot', new THREE.BufferAttribute(B.slot, 2, true));
    geo.setIndex(new THREE.BufferAttribute(B.idx, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    geo.instanceCount = 0;
    const at = (name) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(name, a);
      return a;
    };
    const pos = at('iPos'), anim = at('iAnim');
    const cols = new THREE.InstancedInterleavedBuffer(new Uint8Array(MAX * 24), 24, 1);
    cols.setUsage(THREE.DynamicDrawUsage);
    ['iSkin', 'iHair', 'iShirt', 'iPants', 'iShoes', 'iCap'].forEach((name, k) => geo.setAttribute(name, new THREE.InterleavedBufferAttribute(cols, 4, k * 4, true)));
    const mesh = new THREE.Mesh(geo, folkMaterial(B));
    mesh.customDepthMaterial = folkDepth(B);
    mesh.frustumCulled = false;
    mesh.castShadow = level === 0;
    mesh.receiveShadow = true;
    mesh.visible = false;
    mesh.raycast = () => {}; // i proiettili trovano le persone vere (npcs.js le mostra dove si mira)
    this.group.add(mesh);
    return { mesh, geo, pos, anim, cols, n: 0 };
  }

  begin(camera, reach) {
    for (const t of TYPES) for (const S of this.sets[t]) S.n = 0;
    camera.updateMatrixWorld();
    _f.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.cam.copy(camera.position);
    this.reach = reach;
  }

  /** Aggiunge un passante: F = folkOf(look), clip = animazione, phase = fase del passo o respiro (rad). */
  put(F, x, y, z, yaw, clip, phase) {
    const d = Math.hypot(x - this.cam.x, z - this.cam.z);
    if (d > this.reach) return false;
    _s.center.set(x, y + 0.9, z);
    if (d > 16 && !_f.intersectsSphere(_s)) return false;
    const S = this.sets[F.type][d < NEAR ? 0 : 1];
    if (S.n >= MAX) return false;
    const i = S.n++, k = i * 4, [base, n] = CLIP[clip];
    let t = (phase / TAU) % 1;
    if (t < 0) t += 1;
    let a, b, u;
    if (n > 2) { t *= n; a = Math.floor(t) % n; b = (a + 1) % n; u = t - Math.floor(t); } else { a = 0; b = 1; u = 0.5 - 0.5 * Math.cos(t * TAU); }
    const P = S.pos.array, A = S.anim.array;
    P[k] = x; P[k + 1] = y; P[k + 2] = z; P[k + 3] = yaw;
    A[k] = base + a; A[k + 1] = base + b; A[k + 2] = u; A[k + 3] = F.scale;
    S.cols.array.set(F.bytes, i * 24);
    S.cols.array[i * 24 + 19] = Math.round(255 * Math.min(1, Math.max(0, (this.reach - d) / FADE)));
    return true;
  }

  end() {
    this.count = 0;
    for (const t of TYPES) for (const S of this.sets[t]) {
      S.geo.instanceCount = S.n;
      S.mesh.visible = S.n > 0;
      this.count += S.n;
      if (S.n) S.pos.needsUpdate = S.anim.needsUpdate = S.cols.needsUpdate = true;
    }
  }

  dispose() {
    if (this.group.parent) this.group.parent.remove(this.group);
    for (const t of TYPES) for (const S of this.sets[t]) {
      S.geo.dispose();
      S.mesh.material.dispose();
      S.mesh.customDepthMaterial.dispose();
    }
    this.sets = {};
  }
}
