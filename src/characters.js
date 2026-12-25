// Personaggi umani procedurali con anatomia curata (busto modellato, articolazioni, mani con dita) + animatore.
import * as THREE from 'three';
import { DetailBatch, paintTone } from './vehicle.js';
import { HandRig, gripNode } from './hands.js';
import { PINCH_ANGLE, THUMB_AT, cardGrasp, heldPaper, isPaper, slabGoal, slabPose } from './walletart.js';
import { heldSuitcase } from './storageart.js';
import { TOOL_FIT, isTool, makeTool } from './tools.js';
import { OFFICER_OF, dressOfficer } from './uniforms.js';

export const BASE_HEIGHT = 1.79; // altezza del modello prima della scala
export const CLOTH_MAX = 0.62; // luminanza massima dei tessuti: al sole camicie e scarpe bianche non bruciano nel bloom
const HIP_Y = 0.95;

/**
 * Misure dello scheletro (unità del modello, prima della scala), usate dalla cinematica inversa della guida
 * e dal posto di guida delle auto (vehicle.js): anche, spalle (le donne le hanno più strette), arti, occhi.
 * foreArm arriva al palmo (avambraccio + mano), crown = sommità del capo (capelli compresi) sopra il pivot della testa.
 */
export const SKELETON = {
  hipY: HIP_Y, spineY: 0.08, shoulderY: 0.405, shoulderX: 0.21, shoulderXf: 0.185, headY: 0.55,
  thighX: 0.09, thighXf: 0.088, thighY: -0.02, thigh: 0.45, shin: 0.41, upperArm: 0.29, foreArm: 0.335,
  eyeY: 0.126, eyeZ: 0.09, crown: 0.25,
};

/**
 * Mano che impugna l'oggetto. Il modello guarda verso +Z: il lato −X (nodi «L») è la destra anatomica.
 * La destra (holdL, alias holdMain) è la mano principale: oggetti, attrezzi, cibo, bevande, telefono e pistola.
 * In sella (moto, scooter, bici, quad) la destra resta sull'acceleratore: il telefono passa alla sinistra (holdR).
 * La valigia sta sempre nella sinistra (holdR, alias holdOff).
 */
export function holdNodeFor(person, kind, ride = false) {
  const u = person.userData;
  return ride && kind === 'phone' ? u.holdR : u.holdL;
}

const smooth01 = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
// Rialzata da pancia in giù: alla fine il bacino è avanzato di tanto (unità del modello) verso dove guardava la testa
const PRONE_STEP = 0.115;

/**
 * Radice del modello (la linea dei piedi) dalla posizione del bacino nel mondo: quando il corpo è inclinato
 * (sbalzato da un investimento, a terra, mentre si rialza) a guidare la scena è il bacino, non i piedi.
 * yaw/pitch/roll = rotazione del modello (Eulero 'YXZ'), hipH = altezza del bacino sopra la radice (m, già scalata).
 */
export function rootFromHips(out, hx, hy, hz, yaw, pitch, hipH, roll = 0) {
  const sp = Math.sin(pitch), cp = Math.cos(pitch), sr = Math.sin(roll), cr = Math.cos(roll);
  const sf = Math.sin(yaw), cf = Math.cos(yaw);
  out.x = hx - hipH * (-sr * cf + cr * sp * sf);
  out.y = hy - hipH * (cr * cp);
  out.z = hz - hipH * (sr * sf + cr * sp * cf);
  return out;
}

/**
 * Altezza del bacino da terra in metri per un'altezza h dell'animatore (unità del modello): 0,12 m sdraiato
 * (schiena o pancia a terra), 0,95 × scala in piedi. Durante la rialzata il corpo si posa sul valore reale
 * dell'animazione, così i piedi restano sempre sul terreno.
 */
export function hipLift(h, scale = 1) {
  return 0.12 + ((h - 0.12) * (0.95 * scale - 0.12)) / 0.83;
}

/**
 * Curva della rialzata da terra (k 0 → 1). A pancia in giù (prone): a carponi, in ginocchio, un piede avanti e in
 * piedi; sulla schiena: seduto, accovacciato e in piedi. Restituisce in out: h = altezza del bacino (unità del
 * modello, per l'animatore), p = inclinazione del corpo (rad), s = avanzamento del bacino lungo la direzione del
 * corpo (unità del modello), y = altezza del bacino da terra in metri (scale = scala del personaggio), a/b/c = fasi.
 */
export function riseCurve(out, k, prone, scale = 1) {
  const a = smooth01(k / 0.35), b = smooth01((k - 0.35) / 0.4), c = smooth01((k - 0.75) / 0.25);
  const low = prone ? 0.5 : 0.12, mid = prone ? 0.52 : 0.58;
  const h = 0.12 + (low - 0.12) * a + (mid - low) * b + (0.95 - mid) * c;
  out.h = h;
  out.p = prone ? (Math.PI / 2) * (1 - 0.28 * a) * (1 - b) : (-Math.PI / 2) * (1 - 0.65 * a) * (1 - b);
  out.s = prone ? -0.2 * a + 0.08 * b + (PRONE_STEP + 0.12) * c : 0.285 * smooth01(k / 0.75) + 0.165 * c;
  out.y = hipLift(h, scale);
  out.a = a; out.b = b; out.c = c;
  return out;
}

// Sguardo che segue la visuale: peso per stato dell'animatore (0 = la testa resta nella posa) e quota del busto
const GAZE_STATES = { auto: 1, sit: 0.85, drive: 0.65, ride: 0.45, smoke: 0.6, give: 0.3 };
const GAZE_SPINE = { auto: 0.28, sit: 0.22, smoke: 0.2, give: 0.15 };
const GAZE_YAW = 1.25; // testa + busto: circa 72° verso ciascun lato
const GAZE_UP = -0.5, GAZE_DOWN = 0.42;

const IK = [0, 0, 0];
const SIDES = [['L', -1], ['R', 1]];
/**
 * Cinematica inversa a due segmenti per i pivot dell'animatore (Eulero XYZ): rotazione X e Z del primo segmento
 * e X del secondo perché l'estremo arrivi in (dx, dy, dz), nel riferimento del genitore e nelle unità delle
 * lunghezze. bend: +1 ginocchio (si piega all'indietro), −1 gomito (verso l'alto/avanti).
 */
function solveLimb(dx, dy, dz, l1, l2, bend) {
  let len = Math.hypot(dx, dy, dz);
  if (len < 1e-5) { dx = 0; dy = -1; dz = 0; len = 1; }
  const lo = 0.35 * (l1 + l2), hi = l1 + l2 - 0.002;
  if (len > hi || len < lo) {
    const k = Math.min(hi, Math.max(lo, len)) / len;
    dx *= k; dy *= k; dz *= k; len *= k;
  }
  const cb = THREE.MathUtils.clamp((len * len - l1 * l1 - l2 * l2) / (2 * l1 * l2), -1, 1);
  const b = bend * Math.acos(cb);
  const reach = l1 + l2 * cb; // estensione dell'arto lungo il primo segmento
  const c = Math.asin(THREE.MathUtils.clamp(dx / reach, -1, 1));
  const u = -Math.cos(c) * reach, w = -l2 * Math.sin(b);
  const a = Math.atan2(dz, dy) - Math.atan2(w, u);
  IK[0] = Math.atan2(Math.sin(a), Math.cos(a));
  IK[1] = c;
  IK[2] = b;
  return IK;
}

/**
 * Posa al volante (vedi Vehicle.driverPose): schiena appoggiata allo schienale reclinato (rec), caviglie sui pedali,
 * mani sul volante o sulla leva del cambio. Bersagli in unità del modello nel riferimento del bacino:
 * legL/legR caviglie, armL/armR palmi; footL/footR punta del piede alzata (rad), rollL/rollR rotazione dell'avambraccio.
 */
function driveTargets(t, d, female) {
  const S = SKELETON;
  const rec = d.rec || 0, cr = Math.cos(rec), sr = Math.sin(rec);
  t.spineX = -rec;
  t.headX = 0.04 + 0.85 * rec;
  const hx = female ? S.thighXf : S.thighX, sx0 = female ? S.shoulderXf : S.shoulderX;
  for (const [side, sx] of SIDES) {
    const p = d['leg' + side];
    solveLimb(p[0] - sx * hx, p[1] - S.thighY, p[2], S.thigh, S.shin, 1);
    t['thigh' + side] = IK[0];
    t['leg' + side + 'z'] = IK[1];
    t['shin' + side] = IK[2];
    t['foot' + side] = -(IK[0] + IK[2]) - (d['foot' + side] ?? 0.5);
    // Mano: il bersaglio passa nel riferimento del busto reclinato (rotazione inversa di quella della schiena)
    const q = d['arm' + side];
    const ty = q[1] - S.spineY, tz = q[2];
    solveLimb(q[0] - sx * sx0, ty * cr - tz * sr - S.shoulderY, ty * sr + tz * cr, S.upperArm, S.foreArm, -1);
    t['arm' + side + 'x'] = IK[0];
    t['arm' + side + 'z'] = IK[1];
    t['fore' + side] = IK[2];
    t['hand' + side] = 0.12;
  }
  t.foreLy = d.rollL ?? -1.2;
  t.foreRy = d.rollR ?? 1.2;
}

/**
 * Chino sulla valigia a terra o su un cassetto (stato 'stoop'): b = { y, l, r, hl, hr, ul, ur, lean, yaw, roll, head } =
 * altezza del bacino, per ogni piede (l destro, r sinistro) avanzamento rispetto alle anche, angolo (0 = pianta a terra,
 * 1,5 = dita puntate, in ginocchio) e rialzo durante un passo, poi busto in avanti, ruotato e di lato, e testa. Le gambe
 * seguono con la cinematica inversa: i piedi restano piantati.
 */
function stoopTargets(t, b) {
  const S = SKELETON;
  t.hipsY = b.y;
  t.spineX = b.lean;
  t.spineY = b.yaw;
  t.spineZ = b.roll;
  t.headX = b.head;
  for (const [side] of SIDES) {
    // Caviglia a 7 cm da terra con il piede piatto; alzando il tallone sale ruotando attorno alle dita
    const L = side === 'L', h = L ? b.hl : b.hr, ankle = 0.115 * Math.sin(h) + 0.07 * Math.cos(h) + (L ? b.ul : b.ur);
    solveLimb(0, ankle - b.y - S.thighY, L ? b.l : b.r, S.thigh, S.shin, 1);
    t['thigh' + side] = IK[0];
    t['shin' + side] = IK[2];
    t['foot' + side] = h - IK[0] - IK[2];
    // Braccia che pendono dal busto inclinato (di norma le guida storage.js con la cinematica inversa)
    t['arm' + side + 'x'] = -b.lean * 0.9 - 0.12;
    t['fore' + side] = -0.35;
  }
}

/**
 * Si rialza da terra (stato 'rise', k 0 → 1, vedi riseCurve): bacino, busto e testa seguono la curva; piedi e palmi
 * restano puntati sul terreno con la cinematica inversa mentre il corpo si solleva, poi le braccia si staccano e
 * tornano lungo i fianchi. prone = a pancia in giù (a carponi, in ginocchio, un piede avanti e su).
 */
const _rise = {};
function riseTargets(t, k, prone, female) {
  const S = SKELETON;
  const { h, p, s, a, b, c } = riseCurve(_rise, k, prone);
  const sp = Math.sin(p), cp = Math.cos(p);
  t.hipsY = h;
  if (prone) {
    t.spineX = (0.25 * a - 0.2 * Math.sin(Math.PI * a)) * (1 - b) + 0.45 * b * (1 - c);
    t.headX = -0.35 * a * (1 - b) - 0.2 * b * (1 - c);
  } else {
    t.spineX = 0.3 * a * (1 - b) + 0.5 * b * (1 - c);
    t.headX = 0.25 * a * (1 - b) + 0.1 * b * (1 - c);
  }
  // Gambe: caviglie sul terreno (F avanti lungo il corpo, U in alto dal suolo, tot = angolo del piede nel mondo).
  // A pancia in giù le ginocchia toccano terra e il collo del piede è appoggiato; poi un piede alla volta va avanti.
  const kneelF = s - (Math.sqrt(Math.max(0, 0.2025 - (h - 0.06) * (h - 0.06))) + 0.43);
  for (const [side] of SIDES) {
    let F, U, tot;
    if (prone) {
      const u = side === 'L' ? smooth01((k - 0.42) / 0.25) : c;
      const lift = side === 'L' ? 0.15 : 0.12;
      F = kneelF + (PRONE_STEP - kneelF) * u;
      U = 0.09 - 0.02 * u + lift * Math.sin(Math.PI * u);
      tot = 2.5 * (1 - u);
    } else {
      const fa = smooth01(k / 0.3);
      F = 0.88 - 0.43 * fa;
      U = 0.09 - 0.02 * fa + 0.04 * Math.sin(Math.PI * fa);
      tot = -1.2 * (1 - fa);
    }
    const fr = F - s, ur = U - h;
    const yb = fr * sp + ur * cp, zb = fr * cp - ur * sp;
    solveLimb(0, yb - S.thighY, zb, S.thigh, S.shin, 1);
    t['thigh' + side] = IK[0];
    t['leg' + side + 'z'] = IK[1];
    t['shin' + side] = IK[2];
    t['foot' + side] = tot - (p + IK[0] + IK[2]);
  }
  // Mani: palmi a terra finché il busto non si solleva (bersaglio nel riferimento del busto), poi libere
  const free = smooth01((k - 0.4) / 0.2);
  const sx0 = female ? S.shoulderXf : S.shoulderX;
  const HF = prone ? 0.33 : 0.12, HL = prone ? 0.3 : 0.26;
  const fr = HF - s, ur = 0.035 - h;
  const ty = fr * sp + ur * cp - S.spineY, tz = fr * cp - ur * sp;
  const cs = Math.cos(t.spineX), ss = Math.sin(t.spineX);
  const y2 = ty * cs + tz * ss, z2 = -ty * ss + tz * cs;
  for (const [side, sx] of SIDES) {
    solveLimb(sx * HL - sx * sx0, y2 - S.shoulderY, z2, S.upperArm, S.foreArm, -1);
    const fx = prone ? (side === 'L' ? -0.6 : -0.3) : -0.9;
    const fz = prone ? (side === 'L' ? -0.2 : 0.35) : sx * 0.15;
    const ff = prone ? (side === 'L' ? -0.5 : -0.6) : -0.5;
    const ax = fx * (1 - c), az = fz + (sx * 0.07 - fz) * c, af = ff + (-0.14 - ff) * c;
    t['arm' + side + 'x'] = IK[0] + (ax - IK[0]) * free;
    t['arm' + side + 'z'] = IK[1] + (az - IK[1]) * free;
    t['fore' + side] = IK[2] + (af - IK[2]) * free;
    t['hand' + side] = 0.2 * (1 - free) + 0.05 * free;
  }
}

/**
 * Seduto alla scrivania (aula computer): bacino sulla sedia, piedi a terra e mani su tastiera e mouse con la
 * cinematica inversa (stessi bersagli di driveTargets, nel riferimento del bacino e in unità del modello) più il
 * picchiettio delle dita. d: { rec, legL, legR, armL, armR, footL, footR, rollL, rollR, keys, mouse, headX }:
 * armR = mano sinistra (lato +X) sulla tastiera, armL = mano destra sul mouse; keys/mouse 0..1 = quanto si muovono.
 */
const DESK_DEFAULT = {
  rec: -0.08, legL: [-0.11, -0.43, 0.4], legR: [0.11, -0.43, 0.4], armL: [-0.3, 0.27, 0.52], armR: [0.12, 0.29, 0.55],
  footL: 0, footR: 0, rollL: -1.4, rollR: 1.4, keys: 0.5, mouse: 0.5, headX: 0.2,
};
const _desk = { legL: null, legR: null, armL: [0, 0, 0], armR: [0, 0, 0] };
function deskTargets(t, d, female, time, phase) {
  const k = d.keys ?? 0, m = d.mouse ?? 0;
  const q = _desk;
  q.rec = d.rec ?? 0;
  q.footL = d.footL ?? 0;
  q.footR = d.footR ?? 0;
  q.rollL = d.rollL;
  q.rollR = d.rollR;
  q.legL = d.legL;
  q.legR = d.legR;
  const tap = Math.max(0, Math.sin(time * 13 + phase)) * Math.max(0, Math.sin(time * 2.3 + phase * 0.7));
  q.armR[0] = d.armR[0] + Math.sin(time * 1.7 + phase) * 0.018 * k;
  q.armR[1] = d.armR[1] + tap * 0.016 * k;
  q.armR[2] = d.armR[2] + Math.sin(time * 1.1 + phase) * 0.01 * k;
  q.armL[0] = d.armL[0] + Math.sin(time * 0.9 + phase) * 0.02 * m;
  q.armL[1] = d.armL[1] + Math.max(0, Math.sin(time * 3.1 + phase)) ** 8 * 0.008 * m;
  q.armL[2] = d.armL[2] + Math.sin(time * 0.63 + phase * 1.3) * 0.016 * m;
  driveTargets(t, q, female);
  t.headX = d.headX ?? 0.18;
}

/**
 * Mira con la pistola verso il centro dello schermo: braccio armato (lato −X) teso lungo la linea di tiro, con la mano
 * ruotata (pollice in alto, canna in avanti), l'altra mano sotto l'impugnatura; il tiro segue l'inclinazione della camera.
 */
function aimTargets(t, pitch, female) {
  const S = SKELETON;
  const p = THREE.MathUtils.clamp(pitch || 0, -0.9, 1.0);
  const sx0 = female ? S.shoulderXf : S.shoulderX;
  t.spineY = -0.1; t.spineX = 0.04;
  t.headY = 0.1; t.headX = 0.75 * p;
  const a = -Math.PI / 2 + p, c = 0.16; // c compensa la torsione del busto: canna parallela allo sguardo
  t.armLx = a; t.armLz = c; t.foreL = -0.05; t.handL = 0; t.foreLy = -Math.PI / 2;
  // Impugnatura (nel riferimento del busto) raggiunta dalla mano d'appoggio
  const reach = S.upperArm + S.foreArm - 0.012;
  const dx = Math.sin(c), dy = -Math.cos(c) * Math.cos(a), dz = -Math.cos(c) * Math.sin(a);
  const hx = -sx0 + dx * reach + 0.035, hy = S.shoulderY + dy * reach - 0.035, hz = dz * reach - 0.03;
  solveLimb(hx - sx0, hy - S.shoulderY, hz, S.upperArm, S.foreArm, -1);
  t.armRx = IK[0]; t.armRz = IK[1]; t.foreR = IK[2]; t.handR = 0.12; t.foreRy = Math.PI / 2;
}

const mat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...opts });

// Geometrie condivise tra tutti i personaggi (molti in scena)
const GEO = {};
function geo(key, make) {
  if (!GEO[key]) {
    GEO[key] = make();
    GEO[key].userData.shared = true;
  }
  return GEO[key];
}

/** Solido di rotazione da un profilo [raggio, y] (y crescente). */
function lathe(profile, seg = 18) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg);
}

/** Segmento di arto affusolato (cilindro con raggi diversi) lungo -Y dal pivot, con giuntura sferica. */
function taperedLimb(parent, rTop, rBottom, length, material, key, joint = true) {
  const m = new THREE.Mesh(geo(key, () => {
    const g = new THREE.CylinderGeometry(rTop, rBottom, length, 12, 1);
    g.translate(0, -length / 2, 0);
    return g;
  }), material);
  m.castShadow = true;
  parent.add(m);
  if (joint) {
    const j = new THREE.Mesh(geo(key + 'J', () => new THREE.SphereGeometry(rTop * 1.02, 12, 10)), material);
    j.castShadow = true;
    parent.add(j);
  }
  return m;
}

/**
 * Crea una persona con i piedi a y = 0, rivolta verso +Z.
 * Opzioni: height, skin, hair, hairStyle ('short'|'long'|'buzz'|'bun'|'curly'|'bald'|'halfup'), shirt, pants, shoes,
 * sex, child, sleeves ('short'|'long'), cap, bracelet, ring, glasses, beard (true | 'goatee': barba corta con il
 * pizzetto un po' più lungo), pantsFit ('skinny' = pantaloni aderenti), uniform ('police'|'carabinieri'|'waiter'|
 * 'mechanic'|null; per gli agenti vest = gilet dei posti di blocco, bareHead = senza berretto: uniforms.js).
 * 'halfup' = capelli corti semi-raccolti (ciocca alta legata in un piccolo chignon, elastico, qualche ciocca libera).
 */
export function makePerson(opts = {}) {
  const {
    height = 1.75, skin = 0xd29f78, hair = 0x2e1f15, shirt = 0x3a5a8a, pants = 0x2b2b33, shoes = 0x1b1b1d,
    sex = 'm', child = false, sleeves = 'short', cap = null, bracelet = null, ring = null, glasses = null,
    beard = false, uniform = null, pantsFit = null,
  } = opts;
  const hairStyle = opts.hairStyle || (sex === 'f' ? 'long' : 'short');
  const f = sex === 'f';

  // Pelle: leggero "sheen" rossastro che imita la luce diffusa sotto la superficie (meno effetto plastica)
  const mSkin = new THREE.MeshPhysicalMaterial({ color: skin, roughness: 0.55, metalness: 0, sheen: 0.35, sheenRoughness: 0.6, sheenColor: new THREE.Color(0xff9a7a) });
  const mShirt = mat(shirt, { roughness: 0.92 });
  const mPants = mat(pants, { roughness: 0.88 });
  const mShoe = mat(shoes, { roughness: 0.5 });
  for (const m of [mShirt, mPants, mShoe]) paintTone(m.color, m.color, CLOTH_MAX);
  const mSole = mat(0x2a2522, { roughness: 0.9 });
  const mHair = mat(hair, { roughness: 0.72 });
  const mIris = new THREE.MeshStandardMaterial({ color: 0x3b2a1c, roughness: 0.15 });
  const mPupil = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.1 });
  const mWhite = mat(0xf4f1ea, { roughness: 0.35 });
  const mLip = mat(new THREE.Color(skin).multiplyScalar(0.74).getHex(), { roughness: 0.5 });
  const mBelt = mat(0x1d1712, { roughness: 0.5 });

  const g = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = HIP_Y;
  g.add(hips);

  // Bacino (pantaloni): profilo arrotondato, più largo nelle donne
  const pelvis = new THREE.Mesh(geo('pelvis' + sex, () => lathe(f
    ? [[0.0, -0.11], [0.12, -0.1], [0.17, -0.04], [0.175, 0.02], [0.155, 0.08], [0.0, 0.09]]
    : [[0.0, -0.1], [0.12, -0.09], [0.155, -0.03], [0.16, 0.03], [0.15, 0.08], [0.0, 0.09]])), mPants);
  pelvis.scale.z = 0.7;
  pelvis.castShadow = true;
  hips.add(pelvis);
  const belt = new THREE.Mesh(geo('belt' + sex, () => new THREE.CylinderGeometry(f ? 0.158 : 0.153, f ? 0.158 : 0.153, 0.035, 18, 1, true)), OFFICER_OF[uniform] ? mat(0xe6e9ea, { roughness: 0.42 }) : mBelt);
  belt.scale.z = 0.72;
  belt.position.y = 0.075;
  hips.add(belt);

  // Busto: vita stretta, torace pieno, spalle
  const spine = new THREE.Group();
  spine.position.y = 0.08;
  hips.add(spine);
  const torso = new THREE.Mesh(geo('torso' + sex, () => lathe(f
    ? [[0.0, -0.02], [0.145, -0.01], [0.125, 0.1], [0.13, 0.18], [0.15, 0.26], [0.152, 0.31], [0.145, 0.37], [0.12, 0.43], [0.07, 0.46], [0.0, 0.465]]
    : [[0.0, -0.02], [0.148, -0.01], [0.14, 0.1], [0.155, 0.2], [0.17, 0.3], [0.17, 0.37], [0.15, 0.43], [0.08, 0.465], [0.0, 0.47]])), mShirt);
  torso.scale.z = f ? 0.66 : 0.62;
  torso.castShadow = true;
  spine.add(torso);
  for (const sx of [-1, 1]) {
    const delt = new THREE.Mesh(geo('delt', () => new THREE.SphereGeometry(0.068, 14, 10)), mShirt);
    delt.scale.set(1, 0.85, 0.95);
    delt.position.set(sx * (f ? 0.17 : 0.195), 0.41, 0);
    delt.castShadow = true;
    spine.add(delt);
  }
  // Colletto
  const collar = new THREE.Mesh(geo('collar', () => new THREE.TorusGeometry(0.058, 0.014, 6, 16)), mShirt);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.46;
  spine.add(collar);
  if (uniform === 'waiter') {
    const apron = new THREE.Mesh(geo('apron', () => new THREE.BoxGeometry(0.3, 0.5, 0.02)), mat(0xf4f4f2, { roughness: 1 }));
    apron.position.set(0, -0.12, 0.115);
    spine.add(apron);
  }
  if (uniform === 'mechanic') {
    // Tuta da meccanico: taschino, toppa dell'officina e bande riflettenti
    const patch = new THREE.Mesh(geo('mechPatch', () => new THREE.BoxGeometry(0.09, 0.05, 0.01)), mat(0xf0b43c, { roughness: 0.6 }));
    patch.position.set(0.075, 0.33, 0.106);
    const pocket = new THREE.Mesh(geo('mechPocket', () => new THREE.BoxGeometry(0.08, 0.07, 0.01)), mat(0x1f3550, { roughness: 0.9 }));
    pocket.position.set(-0.075, 0.3, 0.106);
    const stripe = new THREE.Mesh(geo('mechStripe' + sex, () => new THREE.CylinderGeometry(f ? 0.1355 : 0.1565, f ? 0.132 : 0.153, 0.025, 24, 1, true)), mat(0xd8dde2, { metalness: 0.6, roughness: 0.3 }));
    stripe.scale.z = torso.scale.z; // aderente al busto
    stripe.position.y = 0.18;
    spine.add(patch, pocket, stripe);
  }

  // Collo e testa
  const neck = new THREE.Mesh(geo('neck', () => new THREE.CylinderGeometry(0.044, 0.054, 0.1, 12)), mSkin);
  neck.position.y = 0.5;
  spine.add(neck);
  const head = new THREE.Group();
  head.position.y = 0.55;
  spine.add(head);
  const skull = new THREE.Mesh(geo('skull', () => new THREE.SphereGeometry(0.1, 28, 20)), mSkin);
  skull.scale.set(0.88, 1.1, 1.0);
  skull.position.y = 0.115;
  skull.castShadow = true;
  head.add(skull);
  const jaw = new THREE.Mesh(geo('jaw' + sex, () => new THREE.SphereGeometry(f ? 0.064 : 0.07, 18, 14)), mSkin);
  jaw.scale.set(1.0, 0.78, 1.0);
  jaw.position.set(0, 0.048, 0.024);
  head.add(jaw);
  for (const sx of [-1, 1]) {
    // Zigomi: appena accennati, si fondono con il viso
    const cheek = new THREE.Mesh(geo('cheek', () => new THREE.SphereGeometry(0.03, 14, 12)), mSkin);
    cheek.scale.set(1.05, 0.95, 0.62);
    cheek.position.set(sx * 0.041, 0.083, 0.0675);
    cheek.rotation.y = sx * 0.42;
    head.add(cheek);
  }
  const nose = new THREE.Mesh(geo('nose', () => {
    const n = new THREE.ConeGeometry(0.017, 0.05, 10);
    n.rotateX(Math.PI / 2);
    return n;
  }), mSkin);
  nose.position.set(0, 0.098, 0.106);
  head.add(nose);
  const nostrils = new THREE.Mesh(geo('nostrils', () => new THREE.SphereGeometry(0.014, 10, 8)), mSkin);
  nostrils.scale.set(1.5, 0.7, 0.9);
  nostrils.position.set(0, 0.082, 0.112);
  head.add(nostrils);
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(geo('ear', () => new THREE.SphereGeometry(0.024, 10, 8)), mSkin);
    ear.scale.set(0.45, 1, 0.8);
    ear.position.set(sx * 0.088, 0.11, -0.005);
    head.add(ear);
    const white = new THREE.Mesh(geo('eyeW', () => new THREE.SphereGeometry(0.0145, 12, 10)), mWhite);
    white.position.set(sx * 0.033, 0.126, 0.0862);
    white.scale.z = 0.6;
    head.add(white);
    const iris = new THREE.Mesh(geo('iris', () => new THREE.CircleGeometry(0.0072, 14)), mIris);
    iris.position.set(sx * 0.033, 0.126, 0.0953);
    head.add(iris);
    const pupil = new THREE.Mesh(geo('pupil', () => new THREE.CircleGeometry(0.0033, 10)), mPupil);
    pupil.position.set(sx * 0.033, 0.126, 0.0957);
    head.add(pupil);
    const lid = new THREE.Mesh(geo('lid', () => new THREE.SphereGeometry(0.0155, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.35)), mSkin);
    lid.position.set(sx * 0.033, 0.1275, 0.0852);
    lid.scale.z = 0.72;
    lid.rotation.x = 0.35;
    head.add(lid);
    const brow = new THREE.Mesh(geo('brow', () => new THREE.BoxGeometry(0.032, 0.006, 0.012)), mHair);
    brow.position.set(sx * 0.034, 0.15, 0.09);
    brow.rotation.z = sx * -0.14;
    head.add(brow);
  }
  const upperLip = new THREE.Mesh(geo('lipU', () => new THREE.CapsuleGeometry(0.0045, 0.026, 2, 6)), mLip);
  upperLip.rotation.z = Math.PI / 2;
  upperLip.position.set(0, 0.06, 0.088);
  head.add(upperLip);
  const lowerLip = new THREE.Mesh(geo('lipL', () => new THREE.CapsuleGeometry(0.0055, 0.022, 2, 6)), mLip);
  lowerLip.rotation.z = Math.PI / 2;
  lowerLip.position.set(0, 0.051, 0.085);
  head.add(lowerLip);
  let mouth = null;
  if (opts.hands) {
    // Interno della bocca: compare tra le labbra solo quando si apre (mangiando e bevendo)
    upperLip.position.z = f ? 0.0895 : 0.0925;
    lowerLip.position.z = f ? 0.087 : 0.0915;
    mouth = new THREE.Mesh(geo('mouth', () => new THREE.SphereGeometry(0.0125, 14, 10)), mat(0x35090c, { roughness: 0.45 }));
    mouth.position.set(0, 0.0555, f ? 0.0865 : 0.0915);
    mouth.scale.set(1, 0.05, 0.3);
    mouth.visible = false;
    head.add(mouth);
  }

  // Capelli
  if (hairStyle !== 'bald') {
    const top = new THREE.Mesh(geo('hairTop', () => new THREE.SphereGeometry(0.106, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.55)), mHair);
    top.scale.set(0.93, hairStyle === 'buzz' ? 1.0 : 1.12, 1.05);
    top.position.set(0, 0.128, -0.008);
    top.rotation.x = -0.2;
    head.add(top);
    if (hairStyle !== 'buzz') {
      const back = new THREE.Mesh(geo('hairBack', () => new THREE.SphereGeometry(0.1, 16, 12, 0, Math.PI * 2, Math.PI * 0.4, Math.PI * 0.35)), mHair);
      back.scale.set(0.94, 1.05, 1.0);
      back.position.set(0, 0.11, -0.012);
      head.add(back);
    }
    if (hairStyle === 'long') {
      const long = new THREE.Mesh(geo('hairLong', () => new THREE.CapsuleGeometry(0.09, 0.2, 4, 12)), mHair);
      long.scale.set(1.04, 1, 0.5);
      long.position.set(0, -0.01, -0.062);
      head.add(long);
      for (const sx of [-1, 1]) {
        const side = new THREE.Mesh(geo('hairSide', () => new THREE.CapsuleGeometry(0.03, 0.16, 3, 8)), mHair);
        side.position.set(sx * 0.082, 0.02, 0.0);
        head.add(side);
      }
    } else if (hairStyle === 'bun') {
      const bun = new THREE.Mesh(geo('bun', () => new THREE.SphereGeometry(0.046, 14, 10)), mHair);
      bun.position.set(0, 0.21, -0.075);
      head.add(bun);
    } else if (hairStyle === 'curly') {
      for (let i = 0; i < 9; i++) {
        const c = new THREE.Mesh(geo('curl', () => new THREE.SphereGeometry(0.038, 10, 8)), mHair);
        const a = (i / 9) * Math.PI * 2;
        c.position.set(Math.cos(a) * 0.072, 0.195 + Math.sin(a * 3) * 0.012, Math.sin(a) * 0.072 - 0.015);
        head.add(c);
      }
    } else if (hairStyle === 'halfup') {
      // Semi-raccolto: la ciocca alta tirata indietro in un piccolo chignon sulla nuca, elastico scuro, codino
      const knot = new THREE.Mesh(geo('hairKnot', () => new THREE.SphereGeometry(0.032, 14, 10)), mHair);
      knot.scale.set(1.0, 0.85, 1.08);
      knot.position.set(0, 0.2, -0.1);
      head.add(knot);
      const tie = new THREE.Mesh(geo('hairTie', () => new THREE.TorusGeometry(0.019, 0.0055, 6, 14)), mat(0x0e0e10, { roughness: 0.6 }));
      tie.position.set(0, 0.19, -0.087);
      tie.rotation.x = 0.64;
      head.add(tie);
      const tuft = new THREE.Mesh(geo('hairTuft', () => new THREE.ConeGeometry(0.021, 0.05, 8)), mHair);
      tuft.position.set(0, 0.184, -0.126);
      tuft.rotation.x = -2.09;
      head.add(tuft);
      // Qualche ciocca libera: sulle tempie e una sulla fronte
      const strand = (key, pts, r) => new THREE.Mesh(geo(key, () => new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z))), 10, r, 5, false)), mHair);
      for (const sx of [-1, 1]) {
        head.add(strand('strand' + sx, [[sx * 0.068, 0.185, 0.07], [sx * 0.083, 0.15, 0.062], [sx * 0.086, 0.115, 0.058], [sx * 0.081, 0.09, 0.063]], 0.0042));
      }
      head.add(strand('strandF', [[-0.012, 0.215, 0.083], [-0.027, 0.188, 0.097], [-0.036, 0.16, 0.099], [-0.04, 0.148, 0.097]], 0.0038));
    }
  }
  if (beard) {
    const b = new THREE.Mesh(geo('beard', () => new THREE.SphereGeometry(0.074, 16, 12, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55)), mHair);
    b.position.set(0, 0.075, 0.018);
    head.add(b);
    if (beard === 'goatee') {
      // Barba corta e pizzetto un po' più lungo sotto il mento, con la mosca sotto il labbro
      b.scale.set(1.01, 0.97, 1.0);
      const goatee = new THREE.Mesh(geo('goatee', () => new THREE.SphereGeometry(0.03, 14, 12)), mHair);
      goatee.scale.set(0.74, 1.5, 0.8);
      goatee.position.set(0, 0.009, 0.07);
      goatee.rotation.x = 0.18;
      head.add(goatee);
      const patch = new THREE.Mesh(geo('soulPatch', () => new THREE.SphereGeometry(0.012, 10, 8)), mHair);
      patch.scale.set(0.62, 0.62, 0.4);
      patch.position.set(0, 0.039, 0.089);
      head.add(patch);
    }
    const mustache = new THREE.Mesh(geo('mustache', () => new THREE.CapsuleGeometry(0.007, 0.034, 2, 6)), mHair);
    mustache.rotation.z = Math.PI / 2;
    mustache.position.set(0, 0.07, 0.093);
    head.add(mustache);
  }
  if (cap) {
    const capMat = mat(cap, { roughness: 0.7 });
    paintTone(capMat.color, capMat.color, CLOTH_MAX);
    const dome = new THREE.Mesh(geo('capDome', () => new THREE.SphereGeometry(0.112, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)), capMat);
    dome.scale.set(0.95, 0.85, 1.05);
    dome.position.y = 0.155;
    head.add(dome);
    const visor = new THREE.Mesh(geo('capVisor', () => new THREE.CylinderGeometry(0.09, 0.09, 0.012, 20, 1, false, -Math.PI / 2, Math.PI)), capMat);
    visor.position.set(0, 0.155, 0.06);
    visor.rotation.x = 0.12;
    head.add(visor);
  }
  if (glasses) {
    const gm = new THREE.MeshStandardMaterial({ color: 0x111111, metalness: 0.6, roughness: 0.15 });
    for (const sx of [-1, 1]) {
      const lens = new THREE.Mesh(geo('lens', () => new THREE.CylinderGeometry(0.022, 0.022, 0.006, 16)), gm);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(sx * 0.034, 0.127, 0.1);
      head.add(lens);
    }
    const bridge = new THREE.Mesh(geo('bridge', () => new THREE.BoxGeometry(0.11, 0.006, 0.006)), gm);
    bridge.position.set(0, 0.131, 0.1);
    head.add(bridge);
  }

  // Braccia: spalla -> gomito -> polso -> mano con dita
  const arms = {};
  let mHand = null;
  const longSleeve = sleeves === 'long';
  for (const [side, sx] of [['L', -1], ['R', 1]]) {
    const upper = new THREE.Group();
    upper.position.set(sx * (f ? 0.185 : 0.21), 0.405, 0);
    spine.add(upper);
    taperedLimb(upper, f ? 0.044 : 0.05, f ? 0.037 : 0.042, 0.28, mShirt, 'upperArm' + sex);
    if (!longSleeve) {
      // Manica corta: il braccio nudo esce dalla manica
      const bare = new THREE.Mesh(geo('bareArm' + sex, () => {
        const c = new THREE.CylinderGeometry(f ? 0.036 : 0.041, f ? 0.034 : 0.039, 0.13, 10);
        c.translate(0, -0.215, 0);
        return c;
      }), mSkin);
      upper.add(bare);
    }
    const fore = new THREE.Group();
    fore.position.y = -0.29;
    upper.add(fore);
    if (opts.hands && !longSleeve) {
      // Avambraccio nudo affusolato fino al polso: la mano articolata si piega senza spigoli
      const k = f ? 0.9 : 1, m = new THREE.Mesh(geo('foreArmH' + sex, () => lathe([[0, -0.2685], [0.0125, -0.2665], [0.0195, -0.2605], [0.0232, -0.251], [0.0238, -0.238], [0.0255, -0.2], [0.0308, -0.14], [0.037, -0.085], [0.0405, -0.04], [0.04, 0]].map(([r, y]) => [r * k, y]), 16)), mSkin);
      m.castShadow = true;
      fore.add(m);
      const elbow = new THREE.Mesh(geo('foreArm' + sex + 'J', () => new THREE.SphereGeometry((f ? 0.036 : 0.04) * 1.02, 12, 10)), mSkin);
      elbow.castShadow = true;
      fore.add(elbow);
    } else taperedLimb(fore, f ? 0.036 : 0.04, f ? 0.027 : 0.031, 0.25, longSleeve ? mShirt : mSkin, 'foreArm' + sex);
    if (opts.hands && longSleeve) {
      // Polso nudo che esce dal polsino
      const wrist = new THREE.Mesh(geo('wristH', () => new THREE.SphereGeometry(0.0232, 14, 10)), mSkin);
      wrist.position.y = -0.2485;
      fore.add(wrist);
      const cuff = new THREE.Mesh(geo('cuffH' + sex, () => new THREE.TorusGeometry(f ? 0.0262 : 0.0298, 0.0034, 8, 22)), mShirt);
      cuff.rotation.x = Math.PI / 2;
      cuff.position.y = -0.2475;
      fore.add(cuff);
    }
    const hand = new THREE.Group();
    hand.position.y = -0.26;
    fore.add(hand);
    let rig = null;
    if (opts.hands) {
      // Giocatore e amici: mano con le dita articolate, che si chiudono attorno a ciò che tiene (hands.js)
      if (!mHand) { mHand = mSkin.clone(); mHand.vertexColors = true; }
      rig = new HandRig(side, mHand);
      hand.add(rig.mesh);
    } else {
      const palm = new THREE.Mesh(geo('palm', () => new THREE.BoxGeometry(0.062, 0.075, 0.028)), mSkin);
      palm.position.y = -0.04;
      palm.castShadow = true;
      hand.add(palm);
      const fingers = new THREE.Mesh(geo('fingers', () => {
        const fg = new THREE.CapsuleGeometry(0.014, 0.05, 2, 8);
        return fg;
      }), mSkin);
      fingers.scale.set(2.0, 1, 0.95);
      fingers.position.set(0, -0.098, 0.006);
      fingers.rotation.x = 0.25;
      hand.add(fingers);
      const thumb = new THREE.Mesh(geo('thumb', () => new THREE.CapsuleGeometry(0.0115, 0.032, 2, 6)), mSkin);
      thumb.position.set(-sx * 0.036, -0.045, 0.014);
      thumb.rotation.z = sx * 0.55;
      hand.add(thumb);
    }
    if (side === 'L' && bracelet) {
      const b = new THREE.Mesh(geo('bracelet', () => new THREE.TorusGeometry(0.034, 0.007, 8, 18)), mat(bracelet.color, { metalness: bracelet.metal ? 0.95 : 0, roughness: bracelet.metal ? 0.2 : 0.7 }));
      b.rotation.x = Math.PI / 2;
      b.position.y = -0.235;
      if (opts.hands && !longSleeve) b.scale.setScalar(f ? 0.78 : 0.86); // attorno al polso affusolato
      fore.add(b);
    }
    if (side === 'R' && ring) {
      const r = new THREE.Mesh(geo('ring', () => new THREE.TorusGeometry(0.011, 0.0035, 6, 12)), mat(ring.color, { metalness: ring.metal ? 0.95 : 0, roughness: 0.2 }));
      r.rotation.x = Math.PI / 2;
      r.position.set(0.016, -0.088, 0.006);
      hand.add(r);
      if (rig) { rig.ring = r; rig.bake(); }
    }
    const hold = new THREE.Group();
    hold.position.set(0, -0.08, 0.02);
    hand.add(hold);
    arms[side] = { upper, fore, hand, hold, rig };
  }

  // Gambe: anca -> ginocchio -> caviglia, coscia e polpaccio modellati
  const legs = {};
  for (const [side, sx] of [['L', -1], ['R', 1]]) {
    const thigh = new THREE.Group();
    thigh.position.set(sx * (f ? 0.088 : 0.09), -0.02, 0);
    hips.add(thigh);
    const thighMesh = taperedLimb(thigh, f ? 0.082 : 0.08, f ? 0.056 : 0.058, 0.45, mPants, 'thigh' + sex);
    if (pantsFit === 'skinny') thighMesh.scale.set(0.86, 1, 0.86); // pantaloni aderenti
    const shin = new THREE.Group();
    shin.position.y = -0.45;
    thigh.add(shin);
    const calf = new THREE.Mesh(geo('calf' + sex, () => {
      const l = lathe([[0.05, -0.43], [0.052, -0.36], [0.06, -0.22], [0.064, -0.13], [0.058, -0.04], [0.056, 0.0]], 12);
      return l;
    }), mPants);
    calf.castShadow = true;
    shin.add(calf);
    const knee = new THREE.Mesh(geo('knee' + sex, () => new THREE.SphereGeometry(0.058, 12, 10)), mPants);
    shin.add(knee);
    if (pantsFit === 'skinny') {
      calf.scale.set(0.84, 1, 0.84);
      knee.scale.set(0.86, 0.9, 0.86);
    }
    const foot = new THREE.Group();
    foot.position.y = -0.41; // anca 0.95 = 0.02 + 0.45 + 0.41 + suola: piedi esattamente a terra
    shin.add(foot);
    const shoe = new THREE.Mesh(geo('shoe', () => new THREE.CapsuleGeometry(0.048, 0.15, 4, 10)), mShoe);
    shoe.rotation.x = Math.PI / 2;
    shoe.scale.set(1.05, 1, 0.72);
    shoe.position.set(0, -0.03, 0.05);
    shoe.castShadow = true;
    foot.add(shoe);
    const sole = new THREE.Mesh(geo('sole', () => new THREE.BoxGeometry(0.1, 0.018, 0.26)), mSole);
    sole.position.set(0, -0.063, 0.05);
    foot.add(sole);
    legs[side] = { thigh, shin, foot };
  }

  if (OFFICER_OF[uniform]) dressOfficer({ hips, spine, head, legs }, uniform, f ? 'f' : 'm', opts);

  const scale = height / (child ? BASE_HEIGHT * 0.94 : BASE_HEIGHT);
  if (child) head.scale.setScalar(1.22);
  g.scale.setScalar(scale);
  g.userData = {
    hips, spine, head, torso: spine, pelvis,
    armL: arms.L.upper, armR: arms.R.upper, foreArmL: arms.L.fore, foreArmR: arms.R.fore,
    handL: arms.L.hand, handR: arms.R.hand, holdR: arms.R.hold, holdL: arms.L.hold,
    // Mano principale (destra anatomica, lato −X) e mano libera (sinistra: valigia, telefono in sella)
    holdMain: arms.L.hold, holdOff: arms.R.hold,
    // Dita articolate (solo con opts.hands) e parti della bocca che si muovono mangiando
    handRigs: arms.L.rig ? { L: arms.L.rig, R: arms.R.rig } : null,
    face: { jaw, upperLip, lowerLip, mouth, y: [jaw.position.y, upperLip.position.y, lowerLip.position.y] },
    legL: legs.L.thigh, legR: legs.R.thigh, shinL: legs.L.shin, shinR: legs.R.shin,
    footL: legs.L.foot, footR: legs.R.foot, neck,
    hipHeight: HIP_Y * scale, scale, female: f,
  };
  return g;
}

/**
 * Casco da moto (coordinate della testa: centro del cranio a y ≈ 0.12, viso verso +Z).
 * type: 'integrale' | 'adventure' | 'cross' | 'modulare' | 'jet'. Calotta lucida (clearcoat) con la finestra per gli
 * occhi (con la visiera chiara o nel jet si vede il viso), grafiche, guarnizione e meccanismo della visiera, prese
 * d'aria, imbottitura e guanciali, spoiler, frontino, occhiali o cinturino a seconda del modello.
 * I dettagli sono uniti per materiale (poche draw call anche con tanti piloti in gara).
 */
export function makeHelmet(type = 'integrale', color = 0x1b1d22, accent = 0xc53030) {
  const g = new THREE.Group();
  g.name = 'helmet';
  const shell = new THREE.MeshPhysicalMaterial({ color, roughness: 0.3, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.05 });
  const acc = new THREE.MeshPhysicalMaterial({ color: accent, roughness: 0.34, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.07 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.85 });
  const fabric = new THREE.MeshStandardMaterial({ color: 0x2a2c31, roughness: 1 });
  const silver = new THREE.MeshStandardMaterial({ color: 0xc9ced4, metalness: 0.9, roughness: 0.28 });
  const smoke = new THREE.MeshPhysicalMaterial({ color: 0x0e1218, roughness: 0.04, metalness: 0.3, transparent: true, opacity: 0.82, clearcoat: 1 });
  const clear = new THREE.MeshPhysicalMaterial({ color: 0xcfe0ea, roughness: 0.03, transparent: true, opacity: 0.28, clearcoat: 1, depthWrite: false });
  const open = type === 'jet';
  const full = type === 'integrale' || type === 'adventure' || type === 'modulare';
  const B = new DetailBatch();
  const put = (m, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => B.add(m, geo, x, y, z, rx, ry, rz);
  // In SphereGeometry phi = π/2 punta verso +Z (il viso): finestra, visiera e mentoniera sono centrate lì.
  const FRONT = Math.PI / 2;
  const W0 = Math.PI * 0.32, W1 = open ? Math.PI * 0.62 : Math.PI * 0.52; // finestra: dalla fronte al mento (jet aperto)
  const WS = Math.PI * 0.33; // metà larghezza della finestra
  const bottom = Math.PI * (open ? 0.62 : 0.7);
  const dome = (r, seg, ph0, phL, th0, thL) => {
    const s = new THREE.SphereGeometry(r, seg, Math.max(2, Math.round(seg * thL / Math.PI)), ph0, phL, th0, thL);
    s.scale(0.95, 1, 1.08);
    return s;
  };
  // Calotta: cupola, fianchi e nuca attorno alla finestra, fascia sotto la finestra (caschi chiusi)
  put(shell, dome(0.142, 40, 0, Math.PI * 2, 0, W0), 0, 0.12, 0);
  put(shell, dome(0.142, 40, FRONT + WS, Math.PI * 2 - 2 * WS, W0, bottom - W0), 0, 0.12, 0);
  if (!open) put(shell, dome(0.142, 20, FRONT - WS, 2 * WS, W1, Math.PI * 0.08), 0, 0.12, 0);
  const nape = new THREE.SphereGeometry(0.14, 28, 12, FRONT + Math.PI - Math.PI * 0.45, Math.PI * 0.9, Math.PI * 0.45, Math.PI * 0.4);
  nape.scale(0.95, 1.05, 1.05);
  put(shell, nape, 0, 0.12, 0);
  // Calotta interna in polistirolo rivestito: dall'interno (finestra, collo) non si vede il cielo attraverso il guscio
  const liner = new THREE.MeshStandardMaterial({ color: 0x1d1f23, roughness: 1, side: THREE.BackSide });
  put(liner, dome(0.1405, 24, 0, Math.PI * 2, 0, W0), 0, 0.12, 0);
  put(liner, dome(0.1405, 24, FRONT + WS, Math.PI * 2 - 2 * WS, W0, bottom - W0), 0, 0.12, 0);
  // Grafiche: fascia centrale del colore d'accento e due filetti argento
  const band = (r, tube, tilt) => {
    const t = new THREE.TorusGeometry(r, tube, 6, 48, Math.PI);
    t.rotateY(Math.PI / 2);
    t.rotateZ(tilt);
    t.scale(0.95, 1, 1.08);
    return t;
  };
  put(acc, band(0.1435, 0.009, 0), 0, 0.12, 0);
  for (const s of [-1, 1]) put(silver, band(0.1432, 0.0028, s * 0.13), 0, 0.12, 0);
  // Bordo in gomma e imbottitura che si vede dal collo
  const ring = (r, tube, sy) => {
    const t = new THREE.TorusGeometry(r, tube, 10, 40);
    t.scale(1, sy, 1);
    t.rotateX(Math.PI / 2);
    return t;
  };
  put(rubber, ring(0.12, 0.012, 1.12), 0, open ? 0.06 : 0, 0);
  put(fabric, ring(0.106, 0.016, 1.1), 0, (open ? 0.06 : 0) + 0.014, 0);
  // Imbottitura interna lungo i bordi della finestra (si vede attraverso la visiera chiara e nel jet)
  const lining = (th) => {
    const s = new THREE.SphereGeometry(0.128, 24, 1, FRONT - WS, 2 * WS, th, Math.PI * 0.03);
    s.scale(0.95, 1, 1.08);
    return s;
  };
  put(fabric, lining(W0), 0, 0.12, 0);
  if (!open) put(fabric, lining(W1 - Math.PI * 0.03), 0, 0.12, 0);
  for (const sx of [-1, 1]) {
    const cheek = new THREE.SphereGeometry(0.036, 12, 10);
    cheek.scale(0.7, 1.15, 1);
    put(fabric, cheek, sx * 0.082, open ? 0.075 : 0.07, 0.07);
  }
  if (full) {
    // Mentoniera con la presa d'aria, visiera con guarnizione, linguetta a strappo e meccanismo laterale
    const chin = new THREE.SphereGeometry(0.115, 26, 12, FRONT - Math.PI * 0.38, Math.PI * 0.76, Math.PI * 0.55, Math.PI * 0.4);
    chin.scale(1, 1, 1.25);
    put(type === 'modulare' ? acc : shell, chin, 0, 0.11, 0.015);
    for (let i = 0; i < 3; i++) put(rubber, new THREE.BoxGeometry(0.046 - i * 0.008, 0.0045, 0.007), 0, 0.036 + i * 0.01, 0.129 + i * 0.0085, -0.87, 0, 0);
    put(silver, new THREE.BoxGeometry(0.05, 0.003, 0.004), 0, 0.068, 0.151, -1.11, 0, 0);
    const visor = new THREE.SphereGeometry(0.146, 30, 10, FRONT - WS, 2 * WS, W0, Math.PI * 0.2);
    visor.scale(0.96, 1, 1.1);
    put(type === 'modulare' ? clear : smoke, visor, 0, 0.115, 0);
    for (const th of [W0 - 0.01, W0 + Math.PI * 0.2 - 0.02]) {
      const seal = new THREE.SphereGeometry(0.1475, 30, 1, FRONT - WS - 0.04, 2 * WS + 0.08, th, 0.03);
      seal.scale(0.96, 1, 1.1);
      put(rubber, seal, 0, 0.115, 0);
    }
    put(rubber, new THREE.BoxGeometry(0.01, 0.022, 0.01), 0.119, 0.152, 0.082, 0, 0.55, 0);
    for (const sx of [-1, 1]) {
      put(rubber, new THREE.CylinderGeometry(0.029, 0.029, 0.009, 20), sx * 0.124, 0.146, 0.058, 0, 0, Math.PI / 2);
      put(type === 'modulare' ? silver : acc, new THREE.CylinderGeometry(0.012, 0.012, 0.012, 14), sx * 0.128, 0.146, 0.058, 0, 0, Math.PI / 2);
    }
    // Prese d'aria sulla fronte
    for (const sx of [-1, 1]) put(rubber, new THREE.BoxGeometry(0.022, 0.009, 0.036), sx * 0.032, 0.249, 0.062, 0.42, 0, 0);
  }
  if (type === 'integrale') {
    // Spoiler posteriore ed estrattori d'aria sulla nuca
    put(acc, new THREE.BoxGeometry(0.11, 0.016, 0.05), 0, 0.226, -0.117, -0.78, 0, 0);
    for (const sx of [-1, 1]) put(rubber, new THREE.BoxGeometry(0.03, 0.01, 0.022), sx * 0.036, 0.17, -0.143, -1.17, 0, 0);
  }
  if (type === 'modulare') {
    // Mentoniera apribile: cerniere e pulsante di sgancio rosso
    for (const sx of [-1, 1]) put(rubber, new THREE.CylinderGeometry(0.02, 0.02, 0.012, 14), sx * 0.137, 0.09, 0.02, 0, 0, Math.PI / 2);
    put(new THREE.MeshStandardMaterial({ color: 0xc8202a, roughness: 0.4 }), new THREE.CylinderGeometry(0.009, 0.009, 0.007, 12), 0.03, 0.03, 0.114, -0.75, 0, 0);
  }
  if (type === 'adventure' || type === 'cross') {
    // Frontino parasole (con le prese d'aria sull'adventure)
    put(acc, new THREE.BoxGeometry(0.2, 0.012, 0.13), 0, 0.245, 0.11, -0.28, 0, 0);
    if (type === 'adventure') for (const sx of [-1, 1]) put(rubber, new THREE.BoxGeometry(0.03, 0.004, 0.05), sx * 0.05, 0.2535, 0.118, -0.28, 0, 0);
  }
  if (type === 'cross') {
    // Mentoniera lunga con le feritoie, occhiali con lente fumé, montatura, spugna, elastico e fibbia
    const chin = new THREE.ConeGeometry(0.075, 0.16, 18, 1, true);
    chin.rotateX(Math.PI / 2);
    put(acc, chin, 0, 0.055, 0.14);
    for (let i = 0; i < 3; i++) {
      const z = 0.12 + i * 0.022;
      put(rubber, new THREE.BoxGeometry(0.03, 0.004, 0.012), 0, 0.057 + 0.075 * (0.22 - z) / 0.16, z, 0.44, 0, 0);
    }
    put(fabric, new THREE.BoxGeometry(0.172, 0.06, 0.016), 0, 0.13, 0.11);
    put(rubber, new THREE.BoxGeometry(0.18, 0.066, 0.02), 0, 0.13, 0.12);
    put(smoke, new THREE.BoxGeometry(0.16, 0.048, 0.012), 0, 0.13, 0.131);
    const strap = new THREE.TorusGeometry(0.143, 0.012, 6, 36);
    strap.rotateX(Math.PI / 2);
    put(rubber, strap, 0, 0.13, 0);
    put(silver, new THREE.BoxGeometry(0.03, 0.022, 0.008), 0, 0.13, -0.157);
  }
  if (type === 'jet') {
    // Visierina chiara con i bottoni, cinturino che pende sotto il mento con l'anello a D
    const visor = new THREE.SphereGeometry(0.15, 24, 10, FRONT - Math.PI * 0.36, Math.PI * 0.72, Math.PI * 0.3, Math.PI * 0.27);
    put(clear, visor, 0, 0.115, 0);
    for (const sx of [-1, 1]) {
      put(acc, new THREE.CylinderGeometry(0.014, 0.014, 0.01, 12), sx * 0.14, 0.15, 0.05, 0, 0, Math.PI / 2);
      put(rubber, new THREE.BoxGeometry(0.006, 0.09, 0.016), sx * 0.085, 0.02, 0.03, -0.35, 0, sx * 0.28);
    }
    put(silver, new THREE.TorusGeometry(0.011, 0.003, 6, 14), 0.025, -0.022, 0.07, 0, 0.4, 0);
  }
  B.build(g);
  return g;
}

/* Oggetti di makeHeldItem nel pugno delle mani articolate: gli oggetti nascono con il davanti verso +Z e il manico in
   (0, −0.02, 0.02); il pugno stringe un manico lungo l'asse del pollice (±X del nodo di presa). r = raggio del manico,
   tilt = di traverso nel palmo (punta in basso), drop = polso che lascia pendere l'oggetto, y = quota del manico. */
const HELD_FIT = {
  ...TOOL_FIT,
  suitcase: { r: 0.0135, y: -0.035, hang: 0.3 }, // hang: pende dritta anche con il braccio scostato dal fianco
};
const _hf = new THREE.Vector3(), _hq = new THREE.Quaternion();
/** Mette un oggetto nella mano giusta e restituisce la presa delle dita (null = mani semplici o a riposo). */
export function mountHeld(person, kind, item, ride = false) {
  const u = person.userData, hold = kind === 'suitcase' ? u.holdR : holdNodeFor(person, kind, ride), base = kind.split(':')[0];
  hold.add(item);
  const food = item.userData.eat;
  if (food) return food.grasp;
  if (!u.handRigs) {
    if (base === 'phone') { item.rotation.y = Math.PI; item.position.set(0, -0.008, -0.03); } // schermo dalla parte del palmo
    return null;
  }
  const m = hold === u.holdL ? 1 : -1, F = HELD_FIT[base];
  if (base === 'phone') {
    // Telefono nel palmo, schermo verso di te
    item.rotation.y = Math.PI;
    item.position.set(0, 0.004, -0.0205);
    return { kind: 'phone', id: 'phone' };
  }
  if (base === 'pistol') {
    item.position.set(0, -0.02, -0.0165);
    return { kind: 'pistol', y: -0.0105, z: -0.0475, r: 0.0155, id: 'pistol' };
  }
  if (isPaper(base === 'card' ? kind : base)) {
    // Tessera, banconote, biglietto: pollice sul fronte, dita distese dietro
    slabPose(m, PINCH_ANGLE, THUMB_AT.x, THUMB_AT.y, 0.0004, item.position, item.quaternion);
    return { ...cardGrasp(0.0024), id: 'paper' };
  }
  if (base === 'keys' || base === 'hotelkey') {
    // Stretta tra pollice e indice, il resto pende dal pugno
    item.rotation.y = (m * Math.PI) / 2;
    item.position.set(m * 0.012, -0.012, -0.052);
    return { kind: 'pick', p: [0.024, -0.034, -0.052], d: [0.96, -0.25, -0.1], r: 0.004, id: base };
  }
  if (base === 'cigarette') {
    // Tra indice e medio, filtro dalla parte del palmo
    item.position.set(m * 0.0155, -0.043, -0.062);
    return { kind: 'vee', id: 'cigarette' };
  }
  if (!F) return null;
  const tilt = F.tilt || 0;
  item.rotation.set(0, (m * Math.PI) / 2, -m * tilt, 'ZYX');
  if (F.hang) item.quaternion.premultiply(_hq.setFromAxisAngle(_hf.set(1, 0, 0), -m * F.hang));
  // Il punto (0, y, z) dell'oggetto finisce al centro del pugno (0, −0.014, −0.03 − r)
  item.position.set(0, -0.014, -0.03 - F.r).sub(_hf.set(0, F.y ?? -0.02, 0.02).applyQuaternion(item.quaternion));
  return { kind: 'cyl', y: -0.014, z: -0.03 - F.r, r: F.r, t: -Math.tan(tilt), drop: F.drop || 0, id: base };
}

/** Oggetto da tenere in mano: attrezzi, armi, telefono e chiavi (tools.js), valigia, sigaretta. Cibi: buildHeldFood. */
/** own = oggetto del giocatore (documenti e biglietto con i suoi dati), altrimenti di un amico o di un passante. */
export function makeHeldItem(kind, own = false) {
  if (isPaper(kind)) return heldPaper(kind, own);
  if (isTool(kind)) return makeTool(kind);
  if (kind === 'suitcase') return heldSuitcase(); // trolley da cabina impugnato per la maniglia (storageart.js)
  const g = new THREE.Group();
  if (kind === 'cigarette') {
    // Filtro all'origine, brace verso +Z
    const along = (r, l, m, z) => {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 12), m);
      c.position.z = z + l / 2;
      c.rotation.x = Math.PI / 2;
      c.castShadow = true;
      g.add(c);
    };
    along(0.0039, 0.024, mat(0xc98d4b, { roughness: 0.85 }), 0);
    along(0.0038, 0.05, mat(0xf4f2ec, { roughness: 0.9 }), 0.024);
    along(0.0036, 0.006, mat(0x77736d, { roughness: 1 }), 0.074);
    along(0.0034, 0.003, mat(0x541a08, { roughness: 1, emissive: 0xff5a14, emissiveIntensity: 2.2 }), 0.0795);
  }
  return g;
}

/* =====================================================================
   Animatore: idle (spostamento del peso), camminata, corsa, salto, seduto, sdraiato, telefono, in sella, pasto
   ===================================================================== */
const POSE_KEYS = ['hipsY', 'hipsYaw', 'hipsRoll', 'spineX', 'spineY', 'spineZ', 'headX', 'headY', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR',
  'armLx', 'armRx', 'armLz', 'armRz', 'foreL', 'foreR', 'handL', 'handR', 'legLz', 'legRz', 'foreLy', 'foreRy'];

/* =====================================================================
   Mangiare e bere: cinematica inversa completa del braccio (posizione e orientamento della mano) dopo la posa.
   ===================================================================== */
const UPPER_L = SKELETON.upperArm, FORE_L = 0.26;
const _S = new THREE.Vector3(), _W = new THREE.Vector3(), _E = new THREE.Vector3(), _ax = new THREE.Vector3(), _pl = new THREE.Vector3();
const _yu = new THREE.Vector3(), _zu = new THREE.Vector3(), _xu = new THREE.Vector3(), _fw = new THREE.Vector3(), _tg = new THREE.Vector3();
const _bm = new THREE.Matrix4(), _qu = new THREE.Quaternion(), _qf = new THREE.Quaternion(), _qh = new THREE.Quaternion(), _qt = new THREE.Quaternion(), _qr = new THREE.Quaternion(), _qi = new THREE.Quaternion();
const X_AXIS = new THREE.Vector3(1, 0, 0), Y_AXIS = new THREE.Vector3(0, 1, 0);
/**
 * Porta il nodo di presa della mano in s.H con orientamento s.Q (spazio del busto): spalla e gomito con due segmenti,
 * gomito ruotato di s.s attorno alla linea spalla-polso, torsione all'avambraccio e il resto al polso, entro limiti
 * naturali. Se il polso non basta, il punto s.p (spazio della presa: la punta del cibo) resta comunque al suo posto.
 * out = { a, f, h } quaternioni di braccio, avambraccio e mano; ritorna { pos, quat } veri del nodo di presa in out.
 */
function solveArm(u, side, s, out) {
  const sx = side === 'L' ? -1 : 1, up = u['arm' + side], hold = u['hold' + side].position;
  _S.copy(up.position);
  _tg.copy(s.p).applyQuaternion(s.Q).add(s.H); // punto da tenere fermo
  out.quat.copy(s.Q);
  for (let it = 0; it < 3; it++) {
    out.pos.copy(_tg).sub(_W.copy(s.p).applyQuaternion(out.quat));
    _W.copy(out.pos).sub(_E.copy(hold).applyQuaternion(out.quat)); // polso
    _ax.copy(_W).sub(_S);
    const l = THREE.MathUtils.clamp(_ax.length(), 0.13, UPPER_L + FORE_L - 0.004);
    _ax.normalize();
    const a = (UPPER_L * UPPER_L - FORE_L * FORE_L + l * l) / (2 * l), h = Math.sqrt(Math.max(0, UPPER_L * UPPER_L - a * a));
    _pl.set(sx * 0.45, -1, -0.25);
    _pl.addScaledVector(_ax, -_pl.dot(_ax)).normalize().applyAxisAngle(_ax, s.s);
    _E.copy(_S).addScaledVector(_ax, a).addScaledVector(_pl, h);
    _W.copy(_S).addScaledVector(_ax, l);
    _yu.copy(_S).sub(_E).normalize();
    _fw.copy(_W).sub(_E).normalize();
    _zu.copy(_fw).addScaledVector(_yu, -_fw.dot(_yu));
    if (_zu.lengthSq() < 1e-8) _zu.set(0, 0, 1).addScaledVector(_yu, -_yu.z);
    _zu.normalize();
    _xu.crossVectors(_yu, _zu);
    out.a.setFromRotationMatrix(_bm.makeBasis(_xu, _yu, _zu));
    _qt.setFromAxisAngle(X_AXIS, -Math.acos(THREE.MathUtils.clamp(-_yu.dot(_fw), -1, 1))); // piega del gomito
    _qf.copy(out.a).multiply(_qt);
    // Torsione dell'avambraccio (0 = pollice in alto) e resto al polso
    _qr.copy(_qi.copy(_qf).invert()).multiply(out.quat);
    _qr.premultiply(_qi.setFromAxisAngle(Y_AXIS, (-sx * Math.PI) / 2));
    let tw = 2 * Math.atan2(_qr.y, _qr.w);
    tw = Math.atan2(Math.sin(tw), Math.cos(tw));
    tw = THREE.MathUtils.clamp(tw, -1.9, 1.9);
    _qr.premultiply(_qi.setFromAxisAngle(Y_AXIS, -tw));
    if (_qr.w < 0) _qr.set(-_qr.x, -_qr.y, -_qr.z, -_qr.w);
    const v = Math.hypot(_qr.x, _qr.y, _qr.z) || 1e-9, ang = 2 * Math.atan2(v, _qr.w);
    _ax.set((_qr.x / v) * ang, (_qr.y / v) * ang, (_qr.z / v) * ang);
    const fx = THREE.MathUtils.clamp(_ax.x, -1.1, 1.15), fy = THREE.MathUtils.clamp(_ax.y, -0.2, 0.2), fz = THREE.MathUtils.clamp(_ax.z, -0.55, 0.55);
    const cut = Math.abs(fx - _ax.x) + Math.abs(fy - _ax.y) + Math.abs(fz - _ax.z) > 1e-4;
    const n = Math.hypot(fx, fy, fz);
    out.h.setFromAxisAngle(n > 1e-6 ? _ax.set(fx / n, fy / n, fz / n) : X_AXIS, n);
    out.f.copy(_qt).multiply(_qi.setFromAxisAngle(Y_AXIS, (sx * Math.PI) / 2 + tw));
    out.quat.copy(out.a).multiply(out.f).multiply(out.h);
    out.pos.copy(_W).add(_E.copy(hold).applyQuaternion(out.quat));
    if (!cut) break;
  }
  return out;
}
const armSlot = () => ({ a: new THREE.Quaternion(), f: new THREE.Quaternion(), h: new THREE.Quaternion(), pos: new THREE.Vector3(), quat: new THREE.Quaternion() });
const handGoal = () => ({ H: new THREE.Vector3(), Q: new THREE.Quaternion(), p: new THREE.Vector3(), s: 0 });
/** Palmo contro palmo davanti al petto (spazio del busto): y, z = centro dei palmi, up = inclinazione delle dita verso l'alto, s = gomito. */
const JOIN = { pray: { y: 0.255, z: 0.25, up: 1.12, s: 0.25 }, clap: { y: 0.27, z: 0.33, up: 0.62, s: 0.1 } };
// Punto tra le labbra nello spazio della testa
const MOUTH = new THREE.Vector3(0, 0.0555, 0.0945);
const _mp = new THREE.Vector3();

// Avambracci a riposo delle mani articolate: pollice in avanti, palmo verso la coscia (non all'indietro)
const REST_TWIST = 1.12;
const TWIST_STATES = new Set(['auto', 'sit', 'lie', 'phone', 'jump', 'give', 'call', 'shield', 'startle', 'tumble', 'sprawl', 'rise', 'smoke', 'stoop']);
const HALT_WRIST = 0.46; // «Alt»: il polso si piega di lato, così la paletta alzata resta dritta
const AIM_REACH = 0.54; // dal collo all'impugnatura della pistola puntata
const ARM_REACH = 0.52; // dalla spalla al polso con il gomito appena piegato
const _gi = new THREE.Matrix4(), _gm = new THREE.Matrix4(), _gp = new THREE.Vector3(), _gs = new THREE.Vector3();
/** Posizione e orientamento di un'impugnatura nello spazio di _gi (inversa della matrice del busto). */
function gripFrame(node, pos, quat) {
  node.updateWorldMatrix(true, false);
  _gm.multiplyMatrices(_gi, node.matrixWorld).decompose(pos, quat, _gs);
}
const _pq = new THREE.Quaternion();
export const SHOW_ELBOW = { s: -0.6 };
/** Orientamento di una mano: z = dorso, y = verso il polso (contrario delle dita), resi perpendicolari. */
function handBasis(Q, z, y) {
  z.normalize();
  y.addScaledVector(z, -y.dot(z)).normalize();
  return Q.setFromRotationMatrix(_bm.makeBasis(_xu.crossVectors(y, z), y, z));
}
/** Presa delle dita: aperta mentre la mano passa dal volante alla leva. */
const gripGrasp = (at) => (at ? (at.b && at.w > 0.18 && at.w < 0.75 ? null : (at.b && at.w >= 0.75 ? at.b : at.a).userData.grasp) : null);
const HANDLE = { kind: 'cyl', y: -0.014, z: -0.0435, r: 0.0135, id: 'suitcase' };
const FLAT = { kind: 'flat', id: 'flat' }, FIST = { kind: 'fist', id: 'fist' };

export class HumanAnimator {
  constructor(person) {
    this.p = person;
    this.u = person.userData;
    this.phase = Math.random() * 10;
    this.time = Math.random() * 10;
    this.cur = {};
    this.tgt = {};
    this.vel = {};
    for (const k of POSE_KEYS) { this.cur[k] = 0; this.tgt[k] = 0; this.vel[k] = 0; }
    this.cur.hipsY = this.tgt.hipsY = 0.95;
    this.female = !!person.userData.female;
    this.sSpeed = 0; // velocità filtrata: passaggi fluidi tra fermo, camminata e corsa
    this.airT = 0;
    // Sguardo (testa e un po' di busto) che segue la visuale con una molla lenta: y = imbardata, x = beccheggio
    this.gaze = { y: 0, x: 0, vy: 0, vx: 0, spine: 0 };
    // Locomozione: accelerazione filtrata (busto avanti allo scatto, indietro all'arresto) e piega nelle curve
    this.accel = 0;
    this.prevSpeed = 0;
    this.prevYaw = null;
    this.turn = 0;
    // Pasto: peso della cinematica inversa delle braccia (0 → 1), soluzioni delle due mani e movimento della bocca
    this.eat = null;
    this.offer = 0; // braccio che porge ciò che hai in mano (0-1) e spostamento di lato (offerX: finestrino)
    this.offerX = 0;
    this.eatW = 0;
    this.face = { headX: 0, spineX: 0, spineY: 0, spineZ: 0, jaw: 0, pucker: 0, look: 1 };
    this.ik = null;
    this.join = null; // mani giunte ('pray') o applauso ('clap') delle mani articolate
    this.joinW = 0;
    this.lap = { L: 0, R: 0 };
    /** Telefono o sigaretta nella destra: 'phone' | 'smoke' e il loro peso. */
    this.show = null;
    this.showW = 0;
    this.smokeT = 0;
    this.smokeK = 0;
    /** Mani sulle impugnature del mezzo (volante, leva, manopole): peso e nodi gripNode. */
    this.gripW = { L: 0, R: 0 };
    this.gripAt = { L: null, R: null };
    this.aimW = 0; this.aimP = 0; // pistola a due mani: peso e inclinazione della mira
    this.toolGrips = null; // mani su uno strumento o sul blocchetto dei verbali: { L: { a: nodo }, R: { a: nodo }, pose(tempo) } (HeldInstrument, roadofficers.js)
    this.jaw = 0;
    this.pucker = 0;
    /** Presa delle dita degli oggetti in mano: { L, R } (vedi mountHeld), null = a riposo. */
    this.grasp = { L: null, R: null };
    this.drop = { L: 0, R: 0 }; // polso che lascia pendere un attrezzo lungo (grasp.drop)
  }

  /**
   * @param {number} dt
   * @param {{ speed?: number, grounded?: boolean, state?: string, look?: number }} s
   *   state: 'auto' (idle/walk/run in base alla velocità) | 'sit' | 'lie' | 'phone' | 'ride' | 'jump'
   *   drive: bersagli della guida (Vehicle.driverPose) per lo stato 'drive'; aimPitch: inclinazione della mira;
   *   grip: 'pistol' = avambraccio ruotato con la pistola in mano (pollice in alto, canna in avanti); 'show' = banconote,
   *   biglietto o documento tenuti davanti a sé
   *   gaze: { yaw, pitch } direzione della visuale rispetto al corpo (rad, yaw > 0 verso la sinistra del personaggio,
   *   pitch > 0 verso il basso): la testa la segue lentamente entro i limiti del collo; raw = valori già pronti (amici)
   *   Cadute: 'tumble' = sbalzato in aria (investito, caduto di sella), 'sprawl' = a terra scomposto, 'rise' = si
   *   rialza (rise 0 → 1); prone = a pancia in giù (altrimenti sulla schiena)
   *   push: { L, R, lean, wrist } nello stato 'auto' = mani sui punti [x, y, z] dello spazio del busto (cinematica
   *   inversa: maniglione e sponda della barella, fianco del paziente), lean = busto in avanti
   *   grips: { L: { a, b, w }, R } = impugnature vere del mezzo (Vehicle.handGrips) negli stati 'drive' e 'ride'
   *   eat: { rig, i, t } = pasto in corso (rig = userData.eat di handfood.js, boccone i, fase t): dopo la posa le mani
   *   portano il cibo alla bocca con la cinematica inversa, in piedi, camminando, seduti o in auto
   *   stoop: { y, l, r, hl, hr, ul, ur, lean, yaw, roll, head } nello stato 'stoop' (vedi stoopTargets): valigia aperta e cassetti
   */
  update(dt, { speed = 0, grounded = true, state = 'auto', look = 0, lean = 0, pedal = null, phone = false, steer = 0, luggage = false, carry = false, drive = null, aimPitch = 0, grip = null, desk = null, rideStyle = null, kick = null, signal = 0, gaze = null, prone = false, rise = 0, push = null, eat = null, offer = 0, offerX = 0, bend = 0, nod = 0, read = false, grips = null, stoop = null } = {}) {
    this.time += dt;
    // Velocità filtrata (niente scatti quando un NPC si ferma o riparte) e tempo in aria (salti brevi più morbidi)
    this.sSpeed += (speed - this.sSpeed) * (1 - Math.exp(-9 * dt));
    speed = this.sSpeed;
    this.airT = grounded ? 0 : this.airT + dt;
    if (!grounded && this.airT < 0.12 && state === 'auto') grounded = true;
    if (dt > 0) {
      // Accelerazione (scatto > 0, arresto < 0) e velocità di rotazione del corpo, filtrate: slancio, frenata, curve
      const acc = THREE.MathUtils.clamp((speed - this.prevSpeed) / dt, -30, 30);
      this.accel += (acc - this.accel) * (1 - Math.exp(-6 * dt));
      this.prevSpeed = speed;
      const yaw = this.p.rotation.y;
      let w = 0;
      if (this.prevYaw != null) {
        const d = Math.atan2(Math.sin(yaw - this.prevYaw), Math.cos(yaw - this.prevYaw));
        if (Math.abs(d) < 0.5) w = d / dt; // rotazioni istantanee (teletrasporti, cambi di posa) ignorate
      }
      this.prevYaw = yaw;
      // Piega verso l'interno della curva come la forza centripeta (v·ω), limitata a pochi gradi
      const bank = state === 'auto' && grounded ? -THREE.MathUtils.clamp(Math.atan2(speed * w, 9.8) * 0.55, -0.16, 0.16) : 0;
      this.turn += (bank - this.turn) * (1 - Math.exp(-7 * dt));
    }
    const t = this.tgt;
    for (const k of POSE_KEYS) t[k] = 0;
    t.hipsY = 0.95;
    t.armLz = -0.07;
    t.armRz = 0.07;
    t.foreL = t.foreR = -0.14;
    t.handL = t.handR = 0.05;
    t.headY = look;
    let rate = 12;
    const rigs = this.u.handRigs;
    if (rigs && TWIST_STATES.has(state)) { t.foreLy = -REST_TWIST; t.foreRy = REST_TWIST; }

    if (state === 'sit') {
      t.thighL = t.thighR = -1.5;
      t.shinL = t.shinR = 1.45;
      t.armLx = t.armRx = -0.45;
      t.foreL = t.foreR = -0.9;
      t.spineX = 0.05;
      t.headX = 0.12 + Math.sin(this.time * 0.6) * 0.04;
      t.headY += Math.sin(this.time * 0.25) * 0.15;
    } else if (state === 'type') {
      // Al computer (aula del quiz): seduto alla scrivania, piedi a terra, mani su tastiera e mouse
      deskTargets(t, desk || DESK_DEFAULT, this.female, this.time, this.phase);
      t.headY = look * 0.8;
      rate = 14;
    } else if (state === 'lie') {
      t.armLz = -0.12; t.armRz = 0.12;
      // Anche appena estese: polpacci e talloni appoggiati come la schiena (il busto è più spesso delle gambe)
      t.thighL = t.thighR = 0.045;
      t.headY = 0.2;
      rate = 5;
    } else if (state === 'drive' && drive) {
      // Al volante con la cinematica inversa: caviglie sui pedali, mani sulla corona (o sulla leva), schiena sullo schienale
      driveTargets(t, drive, this.female);
      t.headY = look * 0.6;
      const L = drive.lean;
      if (L) { // si sporge verso il vano portaoggetti o il finestrino (glovebox.js)
        t.spineX += L.x * L.k; t.spineY += L.y * L.k; t.spineZ += L.z * L.k;
        t.headX += L.hx * L.k; t.headY += L.hy * L.k;
      }
      rate = 16;
    } else if (state === 'drive') {
      // Al volante: seduto con le gambe in avanti verso i pedali, schiena appoggiata, mani sul volante che segue lo sterzo
      t.thighL = t.thighR = -1.42;
      t.shinL = t.shinR = 1.02;
      t.footL = t.footR = -0.25;
      t.spineX = -0.06;
      t.armLx = -1.02 + steer * 0.16;
      t.armRx = -1.02 - steer * 0.16;
      t.armLz = 0.16; t.armRz = -0.16;
      t.foreL = t.foreR = -0.62;
      t.headX = 0.04;
      t.headY = look * 0.6;
      rate = 10;
    } else if (state === 'stow') {
      // Solleva il bagaglio sulla cappelliera: braccia alzate davanti, busto dritto, sguardo in alto
      t.armLx = t.armRx = -2.55;
      t.armLz = 0.22; t.armRz = -0.22;
      t.foreL = t.foreR = -0.45;
      t.handL = t.handR = 0.2;
      t.spineX = -0.06;
      t.headX = -0.32;
      rate = 7;
    } else if (state === 'ride') {
      t.thighL = t.thighR = -1.25;
      t.shinL = t.shinR = 1.35;
      t.armLx = t.armRx = -1.05;
      t.foreL = t.foreR = -0.35;
      t.spineX = 0.35 + Math.abs(lean) * 0.35;
      t.headX = -0.25 - Math.abs(lean) * 0.2;
      t.armLz = -0.12; t.armRz = 0.12;
      // Piega stile MotoGP: il busto si sporge verso l'interno della curva, mani salde sul manubrio
      t.hipsRoll = lean * 0.35;
      t.spineZ = lean * 0.55;
      t.foreL = -0.35 - Math.max(0, -lean) * 0.4;
      t.foreR = -0.35 - Math.max(0, lean) * 0.4;
      rate = 10;
      if (pedal !== null) {
        // Bicicletta: le gambe spingono sui pedali (pedivelle opposte, piedi che seguono il pedale)
        // Fase del pedale sinistro: a = 0 in basso, π/2 dietro, π in alto, 3π/2 davanti (come la guarnitura).
        // Coscia più alzata con il piede in alto-avanti, ginocchio più piegato con il pedale in alto.
        const a = pedal;
        t.thighL = -0.95 + Math.sin(a + Math.PI / 4) * 0.42;
        t.thighR = -0.95 + Math.sin(a + Math.PI + Math.PI / 4) * 0.42;
        t.shinL = 1.15 - Math.cos(a) * 0.42;
        t.shinR = 1.15 - Math.cos(a + Math.PI) * 0.42;
        t.footL = -0.25 + Math.sin(a + 0.6) * 0.22;
        t.footR = -0.25 + Math.sin(a + Math.PI + 0.6) * 0.22;
        t.hipsRoll += Math.sin(a) * 0.04;
        t.spineX = 0.42 + Math.abs(lean) * 0.2;
        rate = 26; // segue la pedalata senza ritardo
      }
      if (rideStyle === 'stand') {
        // Monopattino: in piedi sulla pedana (piede sinistro avanti), ginocchia morbide, mani sul manubrio alto
        t.hipsY = 0.93;
        t.thighL = -0.16; t.shinL = 0.26; t.footL = -0.1;
        t.thighR = 0.12; t.shinR = 0.2; t.footR = 0.06;
        t.spineX = 0.1 + Math.abs(lean) * 0.15;
        t.headX = -0.04;
        t.armLx = t.armRx = -0.58;
        t.armLz = -0.1; t.armRz = 0.1;
        t.foreL = t.foreR = -0.62;
        t.hipsRoll = lean * 0.5;
        t.spineZ = lean * 0.3;
        rate = 12;
        if (kick !== null) {
          // Spinta con il piede destro: la gamba va dietro e sfiora l'asfalto, quella d'appoggio si piega
          const push = 0.5 - 0.5 * Math.cos(kick);
          t.hipsY = 0.93 - push * 0.08;
          t.thighL = -0.2 - push * 0.24; t.shinL = 0.3 + push * 0.44;
          t.thighR = 0.1 + push * 0.55; t.shinR = 0.18 + Math.max(0, Math.sin(kick)) * 0.3;
          t.footR = 0.32 * push;
          t.spineX = 0.16 + push * 0.14;
          rate = 22;
        }
      } else if (rideStyle === 'pillion') {
        // Passeggero dietro al pilota: busto più dritto, mani sui fianchi di chi guida, piedi sulle pedane posteriori
        t.thighL = t.thighR = -1.18;
        t.shinL = t.shinR = 1.62;
        t.footL = t.footR = -0.15;
        t.legLz = -0.1; t.legRz = 0.1;
        t.spineX = 0.16 + Math.abs(lean) * 0.12;
        t.headX = -0.06;
        t.armLx = t.armRx = -0.62;
        t.armLz = -0.36; t.armRz = 0.36;
        t.foreL = t.foreR = -1.12;
        t.handL = t.handR = 0.1;
        t.hipsRoll = lean * 0.3;
        t.spineZ = lean * 0.25;
      } else if (rideStyle === 'quad') {
        // Quad: seduto dritto a gambe larghe con i piedi sulle pedane, mani larghe sul manubrio
        t.thighL = t.thighR = -1.28;
        t.shinL = t.shinR = 1.3;
        t.legLz = -0.22; t.legRz = 0.22;
        t.spineX = 0.16;
        t.headX = -0.06;
        t.armLx = t.armRx = -0.98;
        t.armLz = -0.32; t.armRz = 0.32;
        t.foreL = t.foreR = -0.42;
        t.hipsRoll = 0;
        t.spineZ = 0;
      }
      if (signal) {
        // Bici e monopattino: braccio teso di lato per segnalare la svolta (Z braccio sinistro, C braccio destro)
        if (signal < 0) { t.armRx = -0.08; t.armRz = 1.42; t.foreR = -0.05; t.handR = 0; }
        else { t.armLx = -0.08; t.armLz = -1.42; t.foreL = -0.05; t.handL = 0; }
      }
      if (grips && rideStyle !== 'pillion') {
        // Il busto si china quanto serve per arrivare alle manopole (secondo il mezzo e la statura), lo sguardo resta avanti
        const more = this.reachLean(grips, t, phone || signal < 0 ? 'R' : signal ? 'L' : null) - t.spineX;
        if (more > 0) { t.spineX += more; t.headX -= more * 0.75; }
      }
    } else if (state === 'under') {
      // Sdraiato sotto l'auto (la posa 'lie' ruota il corpo a pancia in su): braccia alzate che lavorano
      t.armLx = -1.45 + Math.sin(this.time * 9) * 0.12;
      t.armRx = -1.55 + Math.sin(this.time * 13) * 0.2;
      t.foreL = -0.5; t.foreR = -0.35 + Math.sin(this.time * 11) * 0.25;
      t.armLz = 0.15; t.armRz = -0.15;
      t.thighL = -0.5; t.shinL = 0.9;
      rate = 8;
    } else if (state === 'tinker' || state === 'hood') {
      // Accovacciato alla portiera (scasso) o chino sul cofano/bagagliaio: mani che armeggiano
      const hood = state === 'hood';
      t.hipsY = hood ? 0.93 : 0.66;
      t.thighL = t.thighR = hood ? -0.12 : -1.15;
      t.shinL = t.shinR = hood ? 0.12 : 1.75;
      t.footL = t.footR = hood ? 0 : -0.55;
      t.spineX = hood ? 0.85 : 0.35;
      t.headX = hood ? 0.1 : 0.05;
      // La destra lavora con l'attrezzo, la sinistra tiene fermo
      t.armRx = -1.15 + Math.sin(this.time * 7) * 0.08;
      t.armLx = -1.05 + Math.sin(this.time * 12) * 0.16;
      t.foreR = -0.55;
      t.foreL = -0.7 + Math.sin(this.time * 15) * 0.3;
      t.handL = Math.sin(this.time * 18) * 0.35;
      t.armRz = -0.25; t.armLz = 0.2;
      rate = 10;
    } else if (state === 'stoop' && stoop) {
      stoopTargets(t, stoop);
      rate = 26; // il movimento è già dolce: le gambe devono restare sotto il bacino, senza far scivolare i piedi
    } else if (state === 'pray') {
      // In ginocchio davanti all'altare, busto chino, mani giunte davanti al petto
      t.hipsY = 0.5;
      t.thighL = t.thighR = -0.12;
      t.shinL = t.shinR = 1.55;
      t.footL = t.footR = 0.55;
      t.spineX = 0.32 + Math.sin(this.time * 0.8) * 0.02;
      t.headX = 0.45;
      t.armLx = t.armRx = -0.62;
      t.armLz = 0.32; t.armRz = -0.32;
      t.foreL = t.foreR = -1.65;
      t.handL = t.handR = 0.25;
      rate = 6;
    } else if (state === 'reach') {
      // Benzinaio: allunga la destra verso la colonnina per prendere (o riagganciare) la pistola dell'erogatore
      t.armLx = -1.2; t.armLz = -0.12; t.foreL = -0.3; t.handL = 0.15;
      t.armRz = 0.1; t.foreR = -0.2;
      t.spineX = 0.1; t.headX = 0.18;
      rate = 8;
    } else if (state === 'nozzle') {
      // Benzinaio: pistola nel bocchettone, braccio destro teso verso il serbatoio, mano sinistra sul fianco
      t.armLx = -0.72; t.armLz = -0.06; t.foreL = -0.28; t.handL = 0.2;
      t.armRx = 0.1; t.armRz = 0.55; t.foreR = -1.7; t.handR = 0.3;
      t.spineX = 0.16; t.headX = 0.3 + Math.sin(this.time * 0.7) * 0.03;
      t.hipsRoll = -0.03; t.thighR = -0.05; t.thighL = 0.04;
      rate = 8;
    } else if (state === 'tumble') {
      // Sbalzato in aria (investito o caduto di sella): braccia e gambe che annaspano, testa che si ritrae
      const w = this.time * 11;
      t.armLx = -1.5 + Math.sin(w) * 0.45; t.armRx = -1.2 + Math.sin(w + 2.1) * 0.45;
      t.armLz = -0.95 + Math.sin(w * 0.7) * 0.3; t.armRz = 1.05 + Math.sin(w * 0.8 + 1) * 0.3;
      t.foreL = -0.55 + Math.sin(w + 1) * 0.3; t.foreR = -0.8 + Math.sin(w + 3) * 0.3;
      t.thighL = -0.75 + Math.sin(w * 0.9) * 0.35; t.thighR = -0.3 + Math.sin(w * 0.9 + 2.4) * 0.35;
      t.shinL = 0.85; t.shinR = 1.15;
      t.legLz = -0.15; t.legRz = 0.15;
      t.footL = t.footR = 0.4;
      t.spineX = -0.22; t.headX = -0.35;
      rate = 16;
    } else if (state === 'sprawl') {
      // A terra scomposto dopo la caduta: a pancia in giù (testa girata di lato) o sulla schiena
      if (prone) {
        t.armLz = -1.25; t.armLx = -0.16; t.foreL = -0.15;
        t.armRz = 0.72; t.armRx = -0.12; t.foreR = -0.2;
        t.thighL = -0.06; t.shinL = 0.3; t.legLz = -0.22;
        t.thighR = -0.06; t.shinR = 0.08; t.legRz = 0.1;
        t.footL = t.footR = 0.6;
        t.headY = 0.85; t.headX = -0.12;
      } else {
        t.armLz = -0.85; t.armLx = 0.15; t.foreL = -0.25;
        t.armRz = 1.2; t.armRx = 0.12; t.foreR = -0.35;
        t.thighL = -0.3; t.shinL = 0.75; t.legLz = -0.12;
        t.thighR = 0.08; t.shinR = 0.06; t.legRz = 0.1;
        t.footL = t.footR = 0.3;
        t.headY = 0.35;
      }
      t.handL = t.handR = 0.2;
      // Bacino all'altezza «sdraiato» della rialzata: la posa a terra passa a 'rise' senza sobbalzi
      t.hipsY = 0.12;
      rate = 6;
    } else if (state === 'rise') {
      // Si rialza: a carponi e in ginocchio (a pancia in giù) o seduto e accovacciato (sulla schiena)
      riseTargets(t, rise, prone, this.female);
      // Morbida all'inizio (dalla posa a terra), poi rigida: le articolazioni seguono la curva senza ritardo
      rate = 14 + 30 * Math.min(1, rise / 0.1);
    } else if (!grounded || state === 'jump') {
      t.thighL = -0.95; t.thighR = -0.25;
      t.shinL = 1.25; t.shinR = 0.55;
      t.armLx = -0.5; t.armRx = 0.35;
      t.armLz = -0.35; t.armRz = 0.35;
      t.foreL = t.foreR = -0.6;
      t.spineX = 0.1;
      rate = 9;
    } else {
      // Locomozione: blend continuo idle -> camminata -> corsa -> scatto, con slancio allo scatto, frenata all'arresto
      // e piega verso l'interno quando cambi direzione; tutto il corpo partecipa (bacino, busto, spalle, braccia, gambe, piedi, testa)
      const walkK = Math.min(1, speed / 1.2);
      const runK = THREE.MathUtils.clamp((speed - 3.6) / 3, 0, 1);
      this.phase += dt * (speed * (2.3 - runK * 0.55) + (speed > 0.05 ? 1.1 : 0));
      const p = this.phase;
      const A = (0.44 + runK * 0.45) * walkK;
      const K = (0.6 + runK * 0.85) * walkK;
      const go = THREE.MathUtils.clamp(this.accel / 10, 0, 1); // scatto: busto avanti, braccia che spingono
      const stop = THREE.MathUtils.clamp(-this.accel / 12, 0, 1) * Math.min(1, speed / 0.6 + 0.35); // arresto: busto indietro, ginocchia morbide
      t.thighL = -Math.sin(p) * A - runK * 0.12;
      t.thighR = Math.sin(p) * A - runK * 0.12;
      // Ginocchio: si piega nella fase di volo e assorbe l'appoggio (di più quando freni)
      t.shinL = Math.max(0, Math.cos(p)) * K + Math.max(0, Math.sin(p - 0.4)) * 0.12 * walkK + 0.06 * walkK + runK * 0.25 + stop * 0.2;
      t.shinR = Math.max(0, -Math.cos(p)) * K + Math.max(0, -Math.sin(p - 0.4)) * 0.12 * walkK + 0.06 * walkK + runK * 0.25 + stop * 0.2;
      // Piede: tallone all'appoggio, rullata e spinta di punta con la gamba dietro, punta alzata in volo
      t.footL = -t.thighL * 0.3 - Math.max(0, Math.cos(p + 0.6)) * 0.25 * walkK + Math.max(0, -Math.sin(p)) * Math.max(0, -Math.cos(p)) * 0.5 * walkK;
      t.footR = -t.thighR * 0.3 - Math.max(0, -Math.cos(p + 0.6)) * 0.25 * walkK + Math.max(0, Math.sin(p)) * Math.max(0, Math.cos(p)) * 0.5 * walkK;
      // Braccia opposte alle gambe con un filo di ritardo (spalla, poi gomito); gomiti più chiusi nella corsa
      const pa = p - 0.18;
      t.armLx = Math.sin(pa) * A * 0.85 - go * 0.12;
      t.armRx = -Math.sin(pa) * A * 0.85 - go * 0.12;
      t.foreL = -0.22 - runK * 1.15 - Math.max(0, -Math.sin(pa - 0.5)) * 0.3 * walkK - go * 0.22;
      t.foreR = -0.22 - runK * 1.15 - Math.max(0, Math.sin(pa - 0.5)) * 0.3 * walkK - go * 0.22;
      t.armLz = -0.08 - runK * 0.08 - stop * 0.12;
      t.armRz = 0.08 + runK * 0.08 + stop * 0.12;
      // Bacino e spalle ruotano in senso opposto; il bacino oscilla di lato (più marcato nelle donne)
      t.hipsYaw = Math.sin(p) * (this.female ? 0.13 : 0.09) * walkK;
      t.hipsRoll = Math.cos(p) * (this.female ? 0.06 : 0.035) * walkK;
      t.spineY = -t.hipsYaw * 1.6;
      t.spineZ = -t.hipsRoll * 0.6;
      // Busto in avanti nella corsa e allo scatto, all'indietro quando ti fermi di colpo
      t.spineX = 0.03 + runK * 0.22 + go * 0.2 - stop * 0.16;
      // Cambio di direzione: tutto il corpo si piega verso l'interno della curva
      t.hipsRoll += this.turn * 0.35;
      t.spineZ += this.turn * 0.65;
      t.headY += t.hipsYaw * 0.5; // la testa resta stabile
      // Testa: compensa l'inclinazione del busto (sguardo avanti) e annuisce appena a ogni passo
      t.headX = Math.sin(p * 2) * 0.018 * walkK - (t.spineX - 0.03) * 0.45;
      // Bacino: nella camminata più alto a metà appoggio (gambe incrociate), nella corsa più basso all'appoggio
      t.hipsY = 0.95 - (Math.abs(Math.sin(p)) * 0.024 * (1 - runK) + Math.abs(Math.cos(p)) * 0.052 * runK) * walkK - runK * 0.03 - stop * 0.035;
      // Da fermo: respiro e spostamento del peso
      const idle = 1 - walkK;
      const shift = Math.sin(this.time * 0.45);
      t.hipsRoll += shift * 0.035 * idle;
      t.spineZ -= shift * 0.025 * idle;
      t.thighL += shift * 0.03 * idle;
      t.thighR -= shift * 0.03 * idle;
      t.spineX += Math.sin(this.time * 1.7) * 0.015 * idle;
      t.armLz -= Math.sin(this.time * 1.7) * 0.02 * idle;
      t.armRz += Math.sin(this.time * 1.7) * 0.02 * idle;
      // Da fermo la testa si guarda intorno (poco se è il giocatore a guidarla con la visuale)
      t.headY += Math.sin(this.time * 0.35) * 0.25 * idle * (gaze ? 0.3 : 1);
      t.headX += Math.sin(this.time * 0.5) * 0.04 * idle;
      rate = 16;
    }
    const inHand = this.grasp.L ? this.grasp.L.id : null;
    if (state === 'phone' || (state === 'sit' && inHand === 'phone')) {
      // Telefono nella destra davanti al viso (anche da seduti), sguardo sullo schermo
      t.armLx = -1.15;
      t.armLz = -0.25;
      t.foreL = -1.35;
      t.headX = 0.35;
      t.headY = 0;
      if (rigs) { t.foreLy = -2.85; t.handL = 0.28; } // palmo verso il viso, telefono adagiato sulle dita
    }
    if (phone && (state === 'drive' || state === 'ride')) {
      // Telefono alla guida, alzato accanto al viso (ben visibile anche da dietro), sguardo sulla strada:
      // in auto lo tiene la destra (la sinistra resta sul volante), in sella la sinistra (la destra resta sull'acceleratore).
      // phone === 'front' (prima persona nell'abitacolo): davanti al petto, dentro la visuale.
      if (state === 'drive') {
        if (phone === 'front') { t.armLx = -1.05 - (drive ? drive.rec || 0 : 0); t.armLz = -0.12; t.foreL = -1.2; t.handL = 0.15; }
        else { t.armLx = -1.32; t.armLz = -0.3; t.foreL = -1.4; t.handL = 0.25; }
        t.foreLy = rigs ? -2.85 : 0;
        t.headX = 0.12;
        t.headY = -0.18;
      } else {
        if (phone === 'front') { t.armRx = -1.05; t.armRz = 0.12; t.foreR = -1.2; t.handR = 0.15; }
        else { t.armRx = -1.32; t.armRz = 0.3; t.foreR = -1.4; t.handR = 0.25; }
        t.foreRy = rigs ? 2.85 : 0;
        t.headX += 0.12;
        t.headY = 0.18;
      }
    }
    if (carry && state === 'auto') {
      // Porta qualcosa davanti a sé con la destra (la pistola dell'erogatore): avambraccio piegato, oscilla poco
      t.armLx = -0.4 + t.armLx * 0.2;
      t.armLz = -0.14;
      t.foreL = -1.05;
      t.handL = 0.1;
    }
    if (luggage && (state === 'auto' || state === 'phone')) {
      // Bagaglio a mano nella sinistra: braccio teso e un po' scostato dal fianco, oscilla poco;
      // il busto si inclina dall'altra parte per bilanciare il peso
      t.armRx *= 0.25;
      t.armRz = 0.2;
      t.foreR = -0.05;
      t.handR = 0;
      t.spineZ += 0.05;
      if (rigs) { t.foreRy = Math.PI / 2; t.armRz = 0.25; } // il trolley resta parallelo al passo
    }
    if (push && state === 'auto') {
      // Mani su una presa (maniglione o sponda della barella, il fianco del paziente): punti nello spazio del busto
      // risolti con la cinematica inversa del braccio; il busto si piega appena in avanti, le gambe camminano
      if (push.L) armIK(t, 'L', push.L[0], push.L[1], push.L[2], this.female, push.wrist || 0);
      if (push.R) armIK(t, 'R', push.R[0], push.R[1], push.R[2], this.female, push.wrist || 0);
      t.spineX += push.lean || 0;
      rate = Math.max(rate, 16);
    }
    // Pistola in mano (anche senza mirare): avambraccio ruotato, pollice in alto e canna lungo le dita
    if (grip === 'pistol') t.foreLy = -Math.PI / 2;
    if (grip === 'show' && state === 'auto' && speed < 4) {
      // Banconote, biglietto, documento: tenuti davanti a sé all'altezza del petto, sguardo che ci cade sopra
      t.armLx = -0.42 + t.armLx * 0.15; t.armLz = 0.05; t.foreL = -1.5; t.foreLy = -1.75; t.handL = 0.12;
      t.headX += 0.14;
    }
    if (state === 'aim') {
      // Pistola puntata a due mani verso il centro dello schermo (segue l'inclinazione della mira)
      aimTargets(t, aimPitch, this.female);
      rate = 18;
    }
    if (state === 'call') {
      // Telefonata (testimone che chiama il 112): telefono all'orecchio con la destra, la sinistra gesticola appena
      t.armLx = -1.32; t.armLz = -0.3; t.foreL = -1.4; t.handL = 0.25; t.foreLy = 0;
      t.armRx = -0.3 + Math.sin(this.time * 2.1) * 0.12; t.armRz = 0.12;
      t.foreR = -0.75 + Math.sin(this.time * 2.1 + 1.1) * 0.18;
      t.headX = 0.06; t.headY = 0.1;
      rate = 12;
    }
    if (state === 'shield') {
      // Abbagliato dai fari: si copre gli occhi con il braccio destro e gira la testa
      t.armLx = -1.75; t.armLz = -0.35; t.foreL = -1.5; t.handL = 0.3;
      t.headX = 0.25; t.headY = -0.45;
      rate = 14;
    }
    if (state === 'startle') {
      // Spaventato dal clacson: sobbalzo, braccia aperte, sguardo verso il rumore
      t.armLz = -0.55; t.armRz = 0.55; t.armLx = -0.4; t.armRx = -0.4;
      t.foreL = t.foreR = -0.8;
      t.spineX = -0.12; t.hipsY = 0.97;
      rate = 18;
    }
    if (state === 'give') {
      // Porge le chiavi / i soldi con la destra
      t.armLx = -1.15; t.armLz = -0.1; t.foreL = -0.25; t.handL = 0.2;
      t.headX = 0.15;
    }
    if (nod) t.headX += nod; // testa china su ciò che legge
    if (bend > 0) {
      // Chino verso il finestrino di un'auto: busto in avanti, testa alta, ginocchia appena flesse, la sinistra avanti
      const give = state === 'give';
      t.spineX += bend;
      t.headX -= bend * 0.55;
      t.hipsY -= 0.03 * bend;
      t.thighL -= 0.2 * bend; t.thighR -= 0.2 * bend; t.shinL += 0.36 * bend; t.shinR += 0.36 * bend; t.footL -= 0.16 * bend; t.footR -= 0.16 * bend;
      t.armRx = -bend * 1.15; t.foreR = -0.75; t.armRz = -0.12;
      if (give) { t.armLx -= bend * 1.45; t.foreL = -0.18; } else { t.armLx = -bend * 0.85; t.foreL = -0.3; }
      rate = 7;
    }
    if (state === 'smoke' || (state === 'sit' && inHand === 'cigarette')) {
      // Sigaretta: la mano va alla bocca a intervalli (applyShow), poi si abbassa
      this.smokeT += dt;
      const k = this.smokeK = Math.max(0, Math.sin(this.smokeT * 1.4));
      if (rigs) { t.armLx = -0.42; t.armLz = -0.12; t.foreL = -0.95; t.foreLy = -1.3; } else { t.armLx = -0.5 - k * 1.5; t.armLz = -0.2 - k * 0.25; t.foreL = -0.9 - k * 1.2; t.handL = k * 0.3; }
      t.headX = -k * 0.15;
      rate = 9;
    } else if (state === 'agony') {
      // Tra le fiamme: in ginocchio, braccia a proteggere il viso, busto che oscilla
      const w = Math.sin(this.time * 3.2);
      t.hipsY = 0.55;
      t.thighL = t.thighR = -0.1;
      t.shinL = t.shinR = 1.5;
      t.footL = t.footR = 0.5;
      t.spineX = 0.35 + w * 0.08;
      t.spineZ = Math.sin(this.time * 1.7) * 0.12;
      t.armLx = t.armRx = -2.2;
      t.armLz = 0.45; t.armRz = -0.45;
      t.foreL = t.foreR = -1.7;
      t.headX = 0.5;
      rate = 8;
    } else if (state === 'cheer') {
      // Esultanza: braccia al cielo che sventolano
      const w = Math.sin(this.time * 6);
      t.armLx = t.armRx = -2.75 + w * 0.2;
      t.armLz = -0.35 - w * 0.1; t.armRz = 0.35 + w * 0.1;
      t.foreL = t.foreR = -0.3;
      t.headX = -0.2;
      rate = 10;
    } else if (state === 'trophy') {
      // Coppa alzata al cielo con tutte e due le mani, con piccoli slanci di gioia
      const w = Math.sin(this.time * 4.5);
      t.armLx = t.armRx = -2.9 + w * 0.05;
      t.armLz = 0.13; t.armRz = -0.13;
      t.foreL = t.foreR = -0.18;
      t.spineX = -0.06;
      t.headX = -0.3;
      t.hipsY = 0.95 + Math.max(0, w) * 0.02;
      rate = 9;
    } else if (state === 'clap') {
      const k = Math.sin(this.time * 14);
      t.armLx = t.armRx = -1.15;
      t.armLz = 0.32 + k * 0.18; t.armRz = -0.32 - k * 0.18;
      t.foreL = t.foreR = -1.05;
      rate = 16;
    } else if (state === 'flag') {
      // Commissario al traguardo: bandiera a scacchi sventolata sopra la testa (braccio destro a otto),
      // mano sinistra sul fianco, busto che accompagna il movimento
      const w = Math.sin(this.time * 9.5);
      t.armLx = -2.55 + Math.cos(this.time * 9.5) * 0.25;
      t.armLz = -0.55 - w * 0.5;
      t.foreL = -0.35 - w * 0.15;
      t.handL = 0.1;
      t.armRx = -0.25; t.armRz = 0.5; t.foreR = -1.4;
      t.spineZ = -w * 0.06;
      t.headX = -0.05;
      rate = 14;
    } else if (state === 'halt') {
      // «Alt»: paletta tenuta alta davanti a sé, l'altro braccio indica dove accostare (roadofficers.js)
      const w = Math.sin(this.time * 3.4);
      t.armLx = -2.08 + w * 0.04; t.armLz = -0.36;
      t.foreL = -0.16; t.foreLy = -1.5;
      t.handL = 0.42;
      t.armRx = -0.42; t.armRz = 1.08 + w * 0.1; t.foreR = -0.14;
      t.spineY = 0.06;
      rate = 9;
    } else if (state === 'wave') {
      // «Prosegua»: il braccio accompagna le auto con un gesto largo
      const w = Math.sin(this.time * 4.2);
      t.armLx = -1.05 + w * 0.12; t.armLz = -0.42 + w * 0.42;
      t.foreL = -0.72 - w * 0.34; t.foreLy = -1.1;
      t.spineY = -0.05 + w * 0.05;
      rate = 10;
    } else if (state === 'write') {
      // Verbale: blocchetto nella sinistra davanti al petto, la destra scrive e ogni tanto lo sguardo va al veicolo (roadofficers.js)
      const up = Math.max(0, Math.sin(this.time * 0.9) - 0.8) * 5;
      t.armLx = -0.6; t.armLz = 0.05; t.foreL = -1.5;
      t.armRx = -0.55; t.armRz = -0.02; t.foreR = -1.5;
      t.headX = 0.5 - up * 0.32; t.headY = 0.05 + up * 0.16;
      t.spineX = 0.04;
      rate = 8;
    } else if (state === 'place') {
      // Allunga la destra e lascia il foglio sul parabrezza o sul manubrio: il busto si china quanto serve
      t.armLx = -1.15; t.foreL = -0.3;
      t.armRx = 0.1; t.armRz = 0.16; t.foreR = -0.35;
      t.spineX = this.toolGrips ? this.reachLean(this.toolGrips, t, 'R') : 0.25;
      t.headX = 0.12;
      rate = 6;
    } else if (state === 'shoot') {
      // Tiro a canestro: palla sopra la testa, gomiti piegati
      t.armLx = t.armRx = -2.5;
      t.armLz = -0.15; t.armRz = 0.15;
      t.foreL = t.foreR = -1.05;
      t.thighL = t.thighR = -0.25; t.shinL = t.shinR = 0.45; t.hipsY = 0.9;
      t.headX = -0.25;
      rate = 14;
    } else if (state === 'dance') {
      danceTargets(t, this.time);
      rate = 9;
    } else if (state && state.startsWith('play_')) {
      playTargets(t, state.slice(5), this.time, this.female);
      rate = 14;
    }

    // Sguardo: la testa (e un po' il busto) ruota verso la direzione della visuale, con calma e senza scatti,
    // entro i limiti del collo; con la visuale quasi alle spalle torna dritta. Nessun effetto nelle pose guidate.
    const G = this.gaze;
    let gy = 0, gx = 0;
    if (gaze && gaze.raw) {
      gy = THREE.MathUtils.clamp(gaze.yaw || 0, -GAZE_YAW, GAZE_YAW);
      gx = THREE.MathUtils.clamp(gaze.pitch || 0, GAZE_UP, GAZE_DOWN);
    } else if (gaze && GAZE_STATES[state]) {
      // Correndo la testa gira meno; alla guida e in sella resta più vicina alla strada
      const lim = GAZE_YAW * (state === 'drive' ? 0.75 : state === 'ride' ? 0.6 : 1) * (1 - THREE.MathUtils.clamp((speed - 2.5) / 4, 0, 1) * 0.45);
      const d = gaze.yaw || 0, ad = Math.abs(d);
      const fade = ad <= 2.2 ? 1 : ad >= 2.9 ? 0 : 1 - (ad - 2.2) / 0.7;
      const wgt = GAZE_STATES[state];
      gy = Math.sign(d) * Math.min(ad, lim) * fade * wgt;
      gx = THREE.MathUtils.clamp(gaze.pitch || 0, GAZE_UP, GAZE_DOWN) * wgt;
    }
    // Pasto: la testa va incontro al cibo e lo sguardo segue meno la visuale
    this.eat = eat;
    this.offer = offer;
    this.offerX = offerX;
    this.eatW = THREE.MathUtils.clamp(this.eatW + (eat ? dt / 0.42 : -dt / 0.36), 0, 1);
    const fc = this.face;
    if (eat) {
      fc.spineY = fc.spineZ = 0;
      eat.rig.head(eat.i, eat.t, fc);
      const ew = smooth01(this.eatW);
      t.headX = THREE.MathUtils.lerp(t.headX, 0.02, ew * 0.6) + fc.headX * ew;
      t.spineX += fc.spineX * ew;
      t.spineY += fc.spineY * ew;
      t.spineZ += fc.spineZ * ew;
      t.headY *= 1 - 0.7 * ew;
      gy *= 1 + (fc.look - 1) * ew;
      gx *= 1 + (fc.look - 1) * ew;
      rate = Math.max(rate, 12);
    } else { fc.jaw = fc.pucker = 0; }
    const jk = 1 - Math.exp(-26 * dt);
    this.jaw += (fc.jaw - this.jaw) * jk;
    this.pucker += (fc.pucker - this.pucker) * jk;
    // Mani salde su volante, leva e manopole; quella col telefono o tesa per segnalare la svolta resta libera
    const ride = state === 'ride', playing = state && (state === 'write' || state === 'place' || state.startsWith('play_')) ? this.toolGrips : null;
    if (playing) playing.pose(this.time);
    const aiming = state === 'aim' && !!rigs;
    this.aimW = THREE.MathUtils.clamp(this.aimW + (aiming ? dt / 0.22 : -dt / 0.25), 0, 1);
    if (aiming) this.aimP = THREE.MathUtils.clamp(aimPitch || 0, -0.9, 1);
    for (const side of ['L', 'R']) {
      const at = playing ? playing[side] : aiming && side === 'R' ? this.aimHold() : grips && (state === 'drive' || (ride && rideStyle !== 'pillion')) && !((phone && side === (ride ? 'R' : 'L')) || (read && side === 'L')) && !(ride && signal && (signal < 0) === (side === 'R')) ? grips[side] : null;
      this.gripAt[side] = at;
      this.gripW[side] = THREE.MathUtils.clamp(this.gripW[side] + (at ? dt / 0.3 : -dt / 0.22), 0, 1);
    }
    if (rigs) {
      // Dita: attorno al cibo, al volante, al manubrio, alla valigia o a ciò che la mano tiene
      const g = this.grasp, GA = this.gripAt, open = state === 'pray' || state === 'clap' ? FLAT : state === 'trophy' || state === 'cheer' ? FIST : null;
      rigs.L.grasp((eat && eat.rig.grasp) || (playing && gripGrasp(GA.L)) || g.L || gripGrasp(GA.L) || open);
      rigs.R.grasp((eat && eat.rig.two && eat.rig.offGrasp) || (playing && gripGrasp(GA.R)) || (g.R && (luggage || g.R.id !== 'suitcase') ? g.R : null) || gripGrasp(GA.R) || open);
      rigs.L.update(dt, playing ? 12 : 5); // dita svelte sullo strumento
      rigs.R.update(dt, playing ? 12 : 5);
      for (const side of ['L', 'R']) this.drop[side] += (((TWIST_STATES.has(state) && !eat && g[side] && g[side].drop) || (state === 'halt' && side === 'L' ? HALT_WRIST : 0) || 0) - this.drop[side]) * (1 - Math.exp(-8 * dt));
      const join = eat || !JOIN[state] ? null : state;
      if (join) this.join = join;
      this.joinW = THREE.MathUtils.clamp(this.joinW + (join ? dt / 0.45 : -dt / 0.35), 0, 1);
      // Telefono davanti agli occhi, sigaretta alle labbra
      const show = inHand === 'phone' && (state === 'phone' || state === 'sit') ? 'phone' : inHand === 'cigarette' && (state === 'smoke' || state === 'sit') ? 'smoke'
        : inHand === 'paper' && ((state === 'auto' && speed < 4) || state === 'sit' || (read && (state === 'drive' || state === 'ride'))) ? 'paper' : state === 'call' ? 'call' : null;
      if (show) this.show = show;
      if (show !== 'smoke' && state !== 'smoke') this.smokeT = 0;
      this.showW = THREE.MathUtils.clamp(this.showW + (show ? dt / 0.45 : -dt / 0.35), 0, 1);
      // Da seduti le mani libere si posano sulle cosce
      const sit = state === 'sit', lap = this.lap;
      lap.L = THREE.MathUtils.clamp(lap.L + (sit && !eat && !g.L && !phone ? dt / 0.5 : -dt / 0.3), 0, 1);
      lap.R = THREE.MathUtils.clamp(lap.R + (sit && !(eat && eat.rig.two) && !g.R && !luggage ? dt / 0.5 : -dt / 0.3), 0, 1);
    } else if (state === 'call' || state === 'phone' || this.showW > 0) {
      // Passante al telefono: anche senza dita articolate lo tiene contro l'orecchio o davanti agli occhi
      const on = state === 'call' || state === 'phone';
      if (on) this.show = state;
      this.showW = THREE.MathUtils.clamp(this.showW + (on ? dt / 0.45 : -dt / 0.35), 0, 1);
    }
    G.spine += ((GAZE_SPINE[state] || 0) - G.spine) * (1 - Math.exp(-5 * dt));
    const gk = 4.2; // molla lenta: circa un secondo per girare la testa del tutto
    const gs = Math.max(1, Math.ceil((dt * gk) / 0.5)), gh = dt / gs;
    for (let i = 0; i < gs; i++) {
      G.vy += (-gk * gk * (G.y - gy) - 2 * gk * G.vy) * gh;
      G.y += G.vy * gh;
      G.vx += (-gk * gk * (G.x - gx) - 2 * gk * G.vx) * gh;
      G.x += G.vx * gh;
    }

    // Molla smorzata criticamente: le pose si raggiungono con accelerazione e frenata naturali
    // (nessuno scatto quando cambia lo stato), stabile anche con dt variabile.
    const w = rate * 1.6; // abbastanza rigida da non smorzare l'ampiezza della corsa
    const steps = Math.max(1, Math.ceil((dt * w) / 0.7));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      for (const key of POSE_KEYS) {
        const x = this.cur[key] - t[key];
        const v = this.vel[key];
        const a = -w * w * x - 2 * w * v;
        const nv = v + a * h;
        this.vel[key] = nv;
        this.cur[key] += nv * h;
      }
    }
    this.apply();
    if (this.aimW > 0) this.applyAim();
    if (this.gripW.L > 0) this.applyGrip('L');
    if (this.gripW.R > 0) this.applyGrip('R');
    if (this.lap.L > 0) this.applyLap('L');
    if (this.lap.R > 0) this.applyLap('R');
    if (this.showW > 0) this.applyShow();
    if (this.eatW > 0) this.applyEat();
    else if (this.joinW > 0) this.applyJoin();
    this.applyFace();
  }

  /** Mani che portano il cibo alla bocca: soluzione della cinematica inversa sopra la posa, con peso eatW. */
  applyEat() {
    const u = this.u, e = this.eat, w = smooth01(this.eatW);
    const K = this.solver();
    if (e) {
      _mp.copy(MOUTH).multiply(u.head.scale).applyQuaternion(u.head.quaternion).add(u.head.position);
      e.rig.arms(e.i, e.t, _mp, K, (s) => solveArm(u, 'R', s, K.R));
      solveArm(u, 'L', K.main, K.L);
      K.two = !!e.rig.two;
    }
    this.blendArm('L', K.L, w);
    if (K.two) this.blendArm('R', K.R, w);
  }

  /** Soluzioni delle braccia (una per uso, così ogni posa sfuma da sola) e obiettivi delle due mani. */
  solver() { return (this.ik ||= { L: armSlot(), R: armSlot(), lap: { L: armSlot(), R: armSlot() }, join: { L: armSlot(), R: armSlot() }, grip: { L: armSlot(), R: armSlot() }, show: armSlot(), aim: armSlot(), main: handGoal(), off: handGoal() }); }

  /** Sovrappone alla posa la soluzione di un braccio. */
  blendArm(side, q, w) {
    const u = this.u;
    u['arm' + side].quaternion.slerp(q.a, w);
    u['foreArm' + side].quaternion.slerp(q.f, w);
    u['hand' + side].quaternion.slerp(q.h, w);
    this.ikDirty = true;
  }

  /** Inclinazione del busto con cui le mani arrivano alle manopole restando con i gomiti morbidi (skip = mano libera). */
  reachLean(grips, t, skip) {
    const u = this.u, sn = Math.sin(t.spineZ), cs = Math.cos(t.spineZ);
    let need = 0;
    u.hips.updateWorldMatrix(true, false);
    _gi.copy(u.hips.matrixWorld).invert();
    for (const side of ['L', 'R']) {
      if (!grips[side] || side === skip) continue;
      const node = grips[side].a, G = node.userData.grasp, hold = u['hold' + side].position, S = u['arm' + side].position;
      gripFrame(node, _tg, _qh);
      _tg.sub(_mp.set(hold.x, hold.y + G.y, hold.z + G.z).applyQuaternion(_qh)); // polso
      const bx = S.x * cs - S.y * sn, by = S.x * sn + S.y * cs, wy = _tg.y - u.spine.position.y, wz = _tg.z - u.spine.position.z;
      const K = ((bx - _tg.x) ** 2 + wy * wy + wz * wz + by * by - ARM_REACH * ARM_REACH) / (2 * by);
      need = Math.max(need, Math.atan2(wz, wy) - Math.acos(THREE.MathUtils.clamp(K / Math.max(1e-6, Math.hypot(wy, wz)), -1, 1)));
    }
    return Math.min(need, 1.1);
  }

  /** Mira: la destra porta la pistola davanti al viso, canna parallela allo sguardo, con i gomiti appena piegati. */
  applyAim() {
    const u = this.u, K = this.solver(), g = K.main, p = this.aimP;
    _qh.copy(u.hips.quaternion).multiply(u.spine.quaternion).invert(); // dal corpo al busto
    _fw.set(0, -Math.sin(p), Math.cos(p)).applyQuaternion(_qh);
    _xu.set(0, Math.cos(p), Math.sin(p)).applyQuaternion(_qh); // pollice in alto
    _yu.copy(_fw).negate();
    g.Q.setFromRotationMatrix(_bm.makeBasis(_xu, _yu, _zu.crossVectors(_xu, _yu)));
    g.p.set(0, -0.0105, -0.0475); // centro dell'impugnatura
    _mp.set(-0.05, 0, 0).applyQuaternion(_qh).addScaledVector(_fw, AIM_REACH).addScaledVector(_xu, 0.115);
    _mp.y += u.armL.position.y;
    g.H.copy(_mp).sub(_mp.copy(g.p).applyQuaternion(g.Q));
    g.s = -0.35;
    solveArm(u, 'L', g, K.aim);
    this.blendArm('L', K.aim, smooth01(this.aimW));
  }

  /** Presa della mano sinistra attorno alla destra che impugna la pistola: palmo sul fianco, pollice in avanti. */
  aimHold() {
    return (this.aimGrip ||= { a: gripNode(this.u.handL, 'R', [-0.014, -0.08 - 0.018, 0.02 - 0.0475], [0.82, -0.57, 0], [0, 0.12, 1], 0.03, { out: 0.35 }), b: null, w: 0 });
  }

  /** Mano stretta su volante, leva o manopola: il nodo gripNode del mezzo portato nello spazio del busto. */
  applyGrip(side) {
    const u = this.u, K = this.solver(), at = this.gripAt[side];
    if (at) {
      const g = side === 'L' ? K.main : K.off, n = at.b && at.w >= 0.5 ? at.b : at.a, G = n.userData.grasp;
      u.spine.updateWorldMatrix(true, false);
      _gi.copy(u.spine.matrixWorld).invert();
      gripFrame(at.a, _tg, g.Q);
      if (at.b && at.w > 0) {
        // Dal volante alla leva: la mano si stacca verso di sé e si posa sull'altra impugnatura
        const k = smooth01(at.w);
        gripFrame(at.b, _gp, _qh);
        _tg.lerp(_gp, k);
        _tg.z -= 0.05 * Math.sin(Math.PI * k);
        _tg.y += 0.02 * Math.sin(Math.PI * k);
        g.Q.slerp(_qh, k);
      }
      g.p.set(G.x || 0, G.y, G.z);
      g.H.copy(_tg).sub(_mp.copy(g.p).applyQuaternion(g.Q));
      g.s = (side === 'L' ? -1 : 1) * n.userData.out;
      solveArm(u, side, g, K.grip[side]);
    }
    this.blendArm(side, K.grip[side], smooth01(this.gripW[side]));
  }

  /** Destra davanti al viso: telefono con lo schermo verso gli occhi o all'orecchio, documenti, sigaretta alle labbra a ogni boccata. */
  applyShow() {
    const u = this.u, K = this.solver(), g = K.main;
    let w = smooth01(this.showW);
    if (this.show === 'smoke') {
      w *= smooth01(this.smokeK * 1.35);
      _mp.copy(MOUTH).multiply(u.head.scale).applyQuaternion(u.head.quaternion).add(u.head.position);
      handBasis(g.Q, _zu.set(-0.42, 0.12, 0.9), _yu.set(-0.62, -0.78, 0)); // palmo verso il viso, dita in alto e verso il centro
      g.p.set(0.0155, -0.043, -0.058);
      g.s = 0.15;
    } else if (this.show === 'call') {
      // Telefonata: schermo contro l'orecchio destro, il microfono verso la bocca, gomito giù
      _qh.copy(u.head.quaternion);
      _mp.set(-0.118, 0.078, 0.022).multiply(u.head.scale).applyQuaternion(_qh).add(u.head.position);
      handBasis(g.Q, _zu.set(-1, 0.05, 0.2).applyQuaternion(_qh), _yu.set(0.1, -0.86, 0.5).applyQuaternion(_qh));
      g.p.set(0, -0.016, -0.04);
      g.s = 0.3;
    } else if (this.show === 'paper') {
      // Documento, banconote o biglietto: davanti al petto, inclinato verso gli occhi ma visibile anche a chi hai vicino
      const o = smooth01(this.offer);
      _mp.set(-0.1 + 0.02 * o + this.offerX * o, 0.285 + (0.05 + Math.abs(this.offerX) * 0.55) * o, 0.335 + 0.2 * o - Math.abs(this.offerX) * 0.25 * o);
      _zu.set(-0.02, 0.665, 0.1).sub(_mp).normalize();
      _zu.z -= 0.45 * (1 - o);
      _zu.normalize();
      _yu.set(0, 0.4, 1).addScaledVector(_zu, -(0.4 * _zu.y + _zu.z)).normalize();
      slabGoal(g, 1, PINCH_ANGLE, THUMB_AT, _mp, _pq.setFromRotationMatrix(_bm.makeBasis(_xu.crossVectors(_yu, _zu), _yu, _zu)), SHOW_ELBOW.s);
      solveArm(u, 'L', g, K.show);
      this.blendArm('L', K.show, w);
      return;
    } else {
      _mp.set(-0.085, 0.415, 0.33);
      handBasis(g.Q, _zu.copy(_mp).sub(_yu.set(0, 0.665, 0.1)), _yu.set(-0.3, -0.95, 0)); // schermo verso gli occhi
      g.p.set(0, -0.016, -0.04);
      g.s = 0.1;
    }
    g.H.copy(_mp).sub(_tg.copy(g.p).applyQuaternion(g.Q));
    solveArm(u, 'L', g, K.show);
    this.blendArm('L', K.show, w);
  }

  /** Mano posata sulla coscia (da seduti), dita verso il ginocchio e un po' in dentro. */
  applyLap(side) {
    const u = this.u, K = this.solver(), g = side === 'L' ? K.main : K.off, m = side === 'L' ? 1 : -1, leg = u['leg' + side];
    _qr.copy(u.spine.quaternion).invert();
    _qh.copy(_qr).multiply(leg.quaternion); // coscia nello spazio del busto
    _zu.set(0, 0, 1).applyQuaternion(_qh); // dorso della coscia
    _yu.set(-m * 0.3, 1, 0).normalize().applyQuaternion(_qh); // verso l'anca (contrario delle dita)
    _xu.crossVectors(_yu, _zu);
    g.Q.setFromRotationMatrix(_bm.makeBasis(_xu, _yu, _zu));
    g.p.set(0, 0.02, -0.034);
    _mp.set(m * 0.004, -0.245, 0.07).applyQuaternion(leg.quaternion).add(leg.position).sub(u.spine.position).applyQuaternion(_qr);
    g.H.copy(_mp).sub(_mp.copy(g.p).applyQuaternion(g.Q));
    g.s = 0.3 * m;
    solveArm(u, side, g, K.lap[side]);
    this.blendArm(side, K.lap[side], smooth01(this.lap[side]));
  }

  /** Mani giunte in preghiera e applauso: palmo contro palmo. */
  applyJoin() {
    const K = this.solver(), J = JOIN[this.join], c = Math.cos(J.up), s = Math.sin(J.up);
    const gap = this.join === 'clap' ? 0.062 * (1 - Math.sin(this.time * 14)) : 0;
    for (const side of ['L', 'R']) {
      const m = side === 'L' ? 1 : -1, g = side === 'L' ? K.main : K.off, up = this.join === 'clap' ? m * 0.16 : 0;
      const cy = Math.cos(J.up + up), sy = Math.sin(J.up + up);
      // Z della mano verso l'esterno, dita (−Y) in alto e in avanti
      g.Q.setFromRotationMatrix(_bm.makeBasis(_xu.set(0, m * cy, -m * sy), _yu.set(0, -sy, -cy), _zu.set(-m, 0, 0)));
      g.p.set(0, 0.005, -0.0335);
      g.H.set(-m * gap, J.y + gap * 0.1 * s, J.z - gap * 0.15 * c).sub(_mp.copy(g.p).applyQuaternion(g.Q));
      g.s = J.s * m;
      solveArm(this.u, side, g, K.join[side]);
      this.blendArm(side, K.join[side], smooth01(this.joinW));
    }
  }

  /** Mandibola e labbra: bocca aperta davanti al boccone, masticazione, labbra strette sulla cannuccia. */
  applyFace() {
    const F = this.u.face, m = this.jaw, p = this.pucker;
    if (!F || (m < 0.002 && p < 0.002 && !this.faceOn)) return;
    this.faceOn = m >= 0.002 || p >= 0.002;
    F.jaw.position.y = F.y[0] - 0.0105 * m;
    F.jaw.rotation.x = 0.1 * m;
    F.upperLip.position.y = F.y[1] + 0.0022 * m;
    F.lowerLip.position.y = F.y[2] - 0.0155 * m;
    F.upperLip.scale.set(1 + 0.3 * p, 1 - 0.45 * p, 1 + 0.5 * p);
    F.lowerLip.scale.set(1 + 0.3 * p, 1 - 0.45 * p, 1 + 0.5 * p);
    if (F.mouth) {
      F.mouth.visible = m > 0.06;
      F.mouth.position.y = (F.upperLip.position.y + F.lowerLip.position.y) / 2;
      F.mouth.scale.set(1 + 0.15 * m, Math.max(0.05, (F.upperLip.position.y - F.lowerLip.position.y - 0.006) / 0.025), 0.3);
    }
  }

  apply() {
    const c = this.cur, u = this.u, G = this.gaze;
    if (this.ikDirty) {
      // La cinematica inversa scrive tutti e tre gli assi: le pose normali usano solo quelli qui sotto
      this.ikDirty = false;
      u.armL.rotation.y = u.armR.rotation.y = 0;
      u.foreArmL.rotation.z = u.foreArmR.rotation.z = 0;
      u.handL.rotation.y = u.handR.rotation.y = u.handL.rotation.z = u.handR.rotation.z = 0;
    }
    u.hips.position.y = c.hipsY;
    u.hips.rotation.y = c.hipsYaw;
    u.hips.rotation.z = c.hipsRoll;
    // Sguardo: quota del busto (solo a piedi e seduti) e il resto alla testa
    u.spine.rotation.x = c.spineX + G.x * G.spine * 0.5;
    u.spine.rotation.y = c.spineY + G.y * G.spine;
    u.spine.rotation.z = c.spineZ;
    u.head.rotation.x = c.headX + G.x * (1 - G.spine * 0.5);
    u.head.rotation.y = c.headY + G.y * (1 - G.spine);
    u.legL.rotation.x = c.thighL;
    u.legR.rotation.x = c.thighR;
    u.legL.rotation.z = c.legLz; // gambe divaricate (violoncello, arpa)
    u.legR.rotation.z = c.legRz;
    u.shinL.rotation.x = c.shinL;
    u.shinR.rotation.x = c.shinR;
    u.footL.rotation.x = c.footL;
    u.footR.rotation.x = c.footR;
    u.armL.rotation.x = c.armLx;
    u.armR.rotation.x = c.armRx;
    u.armL.rotation.z = c.armLz;
    u.armR.rotation.z = c.armRz;
    u.foreArmL.rotation.x = c.foreL;
    u.foreArmR.rotation.x = c.foreR;
    u.foreArmL.rotation.y = c.foreLy; // prono-supinazione: pistola e mani sul volante
    u.foreArmR.rotation.y = c.foreRy;
    u.handL.rotation.x = c.handL;
    u.handR.rotation.x = c.handR;
    u.handL.rotation.z = -this.drop.L;
    u.handR.rotation.z = this.drop.R;
  }
}

/**
 * Balletto classico (lezione di 15 s): sequenza di 8 figure da ~0,6 s ripetuta — plié in seconda, relevé con
 * braccia in corona, arabesque a destra e a sinistra, port de bras, attitude, développé e saluto (révérence).
 */
function danceTargets(t, time) {
  const beat = Math.floor(time / 0.62) % 8;
  const sway = Math.sin(time * 2.2);
  t.headY = sway * 0.15;
  switch (beat) {
    case 0: // plié in seconda posizione
      t.hipsY = 0.8; t.thighL = -0.55; t.thighR = -0.55; t.shinL = 0.95; t.shinR = 0.95;
      t.armLz = -1.35; t.armRz = 1.35; t.foreL = t.foreR = -0.2; t.armLx = t.armRx = -0.15;
      break;
    case 1: // relevé, braccia in corona
      t.hipsY = 1.0; t.footL = t.footR = 0.5;
      t.armLx = t.armRx = -2.75; t.armLz = -0.3; t.armRz = 0.3; t.foreL = t.foreR = -0.55; t.headX = -0.15;
      break;
    case 2: // arabesque sulla sinistra
      t.thighR = 1.05; t.shinR = 0.05; t.footR = 0.45; t.spineX = 0.32; t.thighL = -0.05;
      t.armLx = -1.75; t.armLz = -0.15; t.armRz = 1.3; t.armRx = 0.2; t.foreL = t.foreR = -0.1;
      break;
    case 3: // port de bras: busto che si piega di lato
      t.spineZ = 0.32 * Math.sign(sway || 1); t.armLx = -2.6; t.armRz = 1.2; t.armLz = -0.5; t.foreL = -0.4;
      break;
    case 4: // arabesque sulla destra
      t.thighL = 1.05; t.shinL = 0.05; t.footL = 0.45; t.spineX = 0.32; t.thighR = -0.05;
      t.armRx = -1.75; t.armRz = 0.15; t.armLz = -1.3; t.armLx = 0.2; t.foreL = t.foreR = -0.1;
      break;
    case 5: // attitude: gamba piegata davanti, braccia aperte
      t.thighL = -1.1; t.shinL = 1.3; t.footL = 0.5; t.footR = 0.4; t.hipsY = 1.0;
      t.armLz = -1.2; t.armRz = 1.2; t.armLx = t.armRx = -0.9; t.foreL = t.foreR = -0.45;
      break;
    case 6: // développé laterale
      t.thighR = -1.35; t.shinR = 0.1; t.hipsRoll = -0.12;
      t.armLx = t.armRx = -2.6; t.armLz = -0.45; t.armRz = 0.45; t.foreL = t.foreR = -0.4;
      break;
    default: // révérence
      t.thighR = 0.35; t.shinR = 0.7; t.thighL = -0.35; t.shinL = 0.6; t.hipsY = 0.86; t.spineX = 0.25; t.headX = 0.35;
      t.armLz = -0.9; t.armRz = 0.9; t.armLx = t.armRx = 0.25; t.foreL = t.foreR = -0.2;
  }
}

/* =====================================================================
   Musicisti: pose con cinematica inversa. Le mani raggiungono punti precisi dello strumento (impugnature
   in coordinate dello strumento) e arts.js monta lo strumento sul busto con la stessa matrice: mani e
   strumento restano a contatto per qualsiasi corporatura. Assi del busto: +X = lato sinistro del personaggio
   (braccio 'R'), −X = lato destro (braccio 'L'), +Z = davanti.
   ===================================================================== */
const _hl = new THREE.Vector3();
const _hr = new THREE.Vector3();
const _iq = new THREE.Quaternion();
const _ie = new THREE.Euler();

/**
 * IK analitica del braccio (spalla con rotazioni X/Z, gomito sull'asse X): porta il punto di presa della mano
 * in (x, y, z) dello spazio del busto. `wrist` piega il polso (il gomito si adatta per tenere la presa ferma).
 */
export function armIK(t, side, x, y, z, female = false, wrist = 0) {
  const sx = side === 'L' ? -1 : 1;
  const px = x - sx * (female ? 0.185 : 0.21), py = y - 0.405, pz = z;
  const L1 = 0.29;
  // Avambraccio + mano come un unico segmento dal gomito al punto di presa
  const ey = -0.26 - 0.07 * Math.cos(wrist) - 0.015 * Math.sin(wrist);
  const ez = -0.07 * Math.sin(wrist) + 0.015 * Math.cos(wrist);
  const L2 = Math.hypot(ey, ez), beta = Math.atan2(-ez, -ey);
  const r = Math.hypot(px, py, pz);
  const k = Math.max(-1, Math.min(1, (r * r - L1 * L1 - L2 * L2) / (2 * L1 * L2)));
  const fore = -Math.acos(k) - beta;
  const hy = Math.min(-1e-3, -L1 - L2 * Math.cos(beta + fore)), hz = -L2 * Math.sin(beta + fore);
  const c = Math.asin(Math.max(-1, Math.min(1, -px / hy)));
  let a = Math.atan2(pz, py) - Math.atan2(hz, hy * Math.cos(c));
  if (a > Math.PI / 2) a -= Math.PI * 2;
  if (a < -Math.PI * 1.5) a += Math.PI * 2;
  t[`arm${side}x`] = a;
  t[`arm${side}z`] = c;
  t[`fore${side}`] = fore;
  t[`hand${side}`] = wrist;
}

/**
 * Strumenti del laboratorio musicale.
 * - Portati: `mount` = origine dello strumento nello spazio del busto (`p`), asse X dello strumento e
 *   suggerimento per l'asse Z (davanti/tavola). `mouth`/`chin` = punto dello strumento portato alla bocca o sotto
 *   il mento (l'origine si ricava dalla testa nella posa `head`). `body` = montato sul bacino (non segue il busto).
 *   Impugnature `L`/`R` in coordinate dello strumento; `bow` = punto di contatto dell'arco, `stroke` = [centro,
 *   ampiezza, periodo] della corsa della mano dell'arco.
 * - Fissi (`fixed`: pianoforte, batteria, arpa): mani in coordinate del corpo, lo strumento è nella sala.
 */
export const MUSIC_RIGS = {
  piano: { seated: true, fixed: true, lean: 0.1, head: [0.3, 0] },
  drums: { seated: true, fixed: true, lean: 0.05, head: [0.1, 0] },
  harp: { seated: true, fixed: true, lean: 0.06, head: [0.18, 0.22], knees: 0.2 },
  guitar: { mount: { p: [-0.06, 0.11, 0.2], x: [0.86, 0.42, 0.28], z: [-0.25, 0.1, 1] }, L: [0.06, 0, 0.075], R: [0.47, -0.035, -0.005], head: [0.32, 0.35], lean: 0.06 },
  eguitar: { mount: { p: [-0.05, 0.03, 0.18], x: [0.86, 0.36, 0.3], z: [-0.25, 0.1, 1] }, L: [0.02, 0, 0.045], R: [0.44, -0.03, -0.005], head: [0.26, 0.3], lean: 0.08 },
  bass: { mount: { p: [-0.06, 0.05, 0.18], x: [0.86, 0.34, 0.3], z: [-0.25, 0.1, 1] }, L: [-0.02, 0.01, 0.045], R: [0.6, -0.03, -0.005], head: [0.25, 0.25], lean: 0.06 },
  violin: { chin: [-0.16, 0.05, 0.045], mount: { x: [0.5, 0.1, 0.86], z: [-0.4, 0.92, 0.05] }, R: [0.27, -0.005, -0.015], bow: [-0.01, 0, 0.05], stroke: [0.32, 0.17, 1.64], head: [0.32, 0.5] },
  cello: { seated: true, body: true, knees: 0.38, mount: { p: [0.05, 0.12, 0.26], x: [0.25, 0.94, -0.22], z: [-0.05, 0.25, 1] }, R: [0.5, -0.03, -0.01], bow: [-0.07, 0, 0.135], stroke: [0.26, 0.13, 2.0], head: [0.18, 0.3], lean: 0.12 },
  sax: { mouth: [0.62, 0, -0.115], mount: { x: [0.3, 1, -0.12], z: [-0.35, 0, 1] }, L: [0.19, 0, 0.05], R: [0.33, 0, 0.045], head: [0.1, 0] },
  trumpet: { mouth: [0, 0, 0], mount: { x: [0, -0.12, 1], z: [-1, 0, 0] }, L: [0.24, 0.075, 0], R: [0.27, 0, -0.05], head: [0.04, 0], lean: -0.05 },
  flute: { mouth: [0, 0.02, -0.012], mount: { x: [-1, -0.25, 0.3], z: [-0.3, 0, -1] }, L: [0.37, -0.015, 0], R: [0.12, -0.015, 0], head: [0.06, -0.1] },
  accordion: { seated: true, mount: { p: [0, 0.14, 0.25], x: [1, 0, 0.05], z: [0, 0, 1] }, L: [-0.27, 0.02, 0.06], R: [0.25, 0, 0], head: [0.15, 0.1], lean: 0.04 },
};

const RIG_CACHE = Object.create(null);
/** Matrice di montaggio di uno strumento portato: origine, rotazione e assi nello spazio del busto (o del corpo). */
export function rigFrame(kind) {
  if (!Object.prototype.hasOwnProperty.call(MUSIC_RIGS, kind)) return null;
  if (RIG_CACHE[kind]) return RIG_CACHE[kind];
  const r = MUSIC_RIGS[kind];
  if (!r || !r.mount) return null;
  const X = new THREE.Vector3(...r.mount.x).normalize();
  const Z = new THREE.Vector3(...r.mount.z);
  Z.addScaledVector(X, -Z.dot(X)).normalize();
  const Y = new THREE.Vector3().crossVectors(Z, X);
  const quat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
  let pos;
  if (r.mouth || r.chin) {
    // Imboccatura alle labbra (o mentoniera sotto il lato sinistro della mascella) con la testa nella posa del rig
    const [hx, hy] = r.head || [0, 0];
    pos = (r.mouth ? new THREE.Vector3(0, 0.055, 0.1) : new THREE.Vector3(0.045, 0, 0.04)).applyEuler(new THREE.Euler(hx, hy, 0));
    pos.y += 0.55;
    pos.sub(new THREE.Vector3(...(r.mouth || r.chin)).applyQuaternion(quat));
  } else pos = new THREE.Vector3(...r.mount.p);
  // L'arco scorre verso il lato destro del musicista (−X del busto)
  return (RIG_CACHE[kind] = { pos, quat, X, Y, Z, bowSign: Y.x > 0 ? -1 : 1 });
}

/** Punto dello strumento (coordinate locali) nello spazio di montaggio. */
export function rigPoint(F, x, y, z, out = new THREE.Vector3()) {
  return out.set(x, y, z).applyQuaternion(F.quat).add(F.pos);
}

/** Apertura del mantice della fisarmonica (metri, positivo = aperto) al tempo dell'animatore. */
export function accordionOpen(time) {
  return 0.045 * Math.sin(time * 2.6);
}

/** Distanza fra il punto di contatto e la mano dell'arco (violino, violoncello) al tempo dell'animatore. */
export function bowTravel(kind, time) {
  const s = MUSIC_RIGS[kind].stroke;
  return s[0] + s[1] * Math.sin((time * Math.PI * 2) / s[2]);
}

/** Passaggio rapido ma non istantaneo da −1 a 1 (cambi d'accordo). */
const flip = (v) => THREE.MathUtils.clamp(v * 5, -1, 1);
/**
 * Dove stanno le mani su uno strumento portato, nelle sue coordinate, al tempo dell'animatore: L = destra anatomica
 * (pennata, arco, tasti), R = sinistra (manico, mantice). Serve alla posa e ai nodi di presa di instruments.js.
 */
export function playPoints(kind, time, L, R) {
  const r = MUSIC_RIGS[kind], s = Math.sin;
  R.set(...r.R);
  if (r.bow) L.set(r.bow[0], r.bow[1] + rigFrame(kind).bowSign * bowTravel(kind, time), r.bow[2] + 0.03); else L.set(...r.L);
  if (kind === 'guitar') {
    L.y += Math.cos(time * Math.PI * 2) * 0.05; // pennata giù e su
    R.x += 0.02 * flip(s(time * Math.PI / 2)); // cambio d'accordo
  } else if (kind === 'eguitar') {
    L.y += s(time * Math.PI * 8) * 0.025;
    R.x += 0.01 + 0.02 * flip(s(time * Math.PI / 2));
  } else if (kind === 'bass') {
    L.y += s(time * Math.PI * 5) * 0.018;
    R.x += s(time * 0.8) * 0.04;
  } else if (kind === 'accordion') R.x += accordionOpen(time); // la mano sinistra segue il mantice
}

/** Pose degli strumenti del laboratorio musicale: le mani seguono in IK i punti dello strumento. */
function playTargets(t, kind, time, female) {
  if (!Object.prototype.hasOwnProperty.call(MUSIC_RIGS, kind)) kind = 'guitar';
  const r = MUSIC_RIGS[kind];
  const s = Math.sin;
  if (r.seated) {
    t.thighL = t.thighR = -1.5;
    t.shinL = t.shinR = 1.45;
    if (r.knees) { t.legLz = -r.knees; t.legRz = r.knees; }
  }
  t.spineX = r.lean || 0;
  t.headX = r.head ? r.head[0] : 0;
  t.headY = r.head ? r.head[1] : 0;
  const L = _hl, R = _hr;
  let wl = 0.1, wr = 0.1;
  if (r.fixed) {
    // Strumenti della sala: mani in coordinate del corpo (origine sul busto, senza la sua rotazione)
    if (kind === 'piano') {
      // mano destra (braccio L) negli acuti, sinistra (braccio R) nei bassi; dita che premono i tasti
      L.set(-0.2 + s(time * 1.3) * 0.1, 0.15 + Math.max(0, s(time * 13)) * 0.015, 0.38);
      R.set(0.21 + s(time * 0.9 + 1) * 0.09, 0.15 + Math.max(0, s(time * 11 + 1)) * 0.015, 0.37);
      wl = 0.3 + s(time * 13) * 0.15;
      wr = 0.3 + s(time * 11 + 1) * 0.15;
      t.spineZ = s(time * 0.9) * 0.04;
      t.headY = s(time * 0.6) * 0.12;
    } else if (kind === 'drums') {
      const beat = time * (110 / 60);
      const fill = Math.floor(beat / 4) % 4 === 3 && beat % 4 >= 2;
      if (fill) {
        // rullata sui tom da sinistra a destra
        const k = ((beat % 4) - 2) / 2;
        L.set(0.12 - k * 0.5, 0.16 + Math.abs(s(beat * Math.PI * 2)) * 0.1, 0.36 + s(k * Math.PI) * 0.05);
        R.set(0.22 - k * 0.5, 0.16 + Math.abs(s(beat * Math.PI * 2 + Math.PI / 2)) * 0.1, 0.33 + s(k * Math.PI) * 0.05);
      } else {
        // destra (braccio L) sul ride a ottavi, sinistra (braccio R) sul rullante al 2 e al 4
        L.set(-0.3, 0.26 + Math.abs(s(beat * Math.PI)) * 0.07, 0.38);
        R.set(0.13, 0.09 + Math.abs(Math.cos(beat * Math.PI / 2)) * 0.13, 0.36);
      }
      wl = wr = 0.35;
      t.footL = Math.max(0, 1 - Math.abs(s(beat * Math.PI / 2)) * 3) * 0.35; // cassa sull'1 e sul 3
      t.headX += Math.abs(s(beat * Math.PI)) * 0.05;
    } else {
      // arpa: le mani pizzicano le corde ai due lati della tavola armonica (piano delle corde a x = −0,17)
      const k = time * 2.4;
      R.set(-0.09 + s(k * 1.3) * 0.015, 0.3 + s(k) * 0.1, 0.36 + s(k * 0.7) * 0.025);
      L.set(-0.26 - s(k * 1.1 + 1) * 0.015, 0.36 + s(k + 2) * 0.09, 0.34 + s(k * 0.8 + 1) * 0.025);
      wl = wr = 0.25;
      t.spineY = 0.12;
    }
  } else {
    const F = rigFrame(kind);
    playPoints(kind, time, L, R);
    switch (kind) {
      case 'guitar':
        wl = 0.3; wr = 0.5;
        t.thighL = Math.max(0, s(time * 4)) * -0.08;
        break;
      case 'eguitar':
        wl = 0.35; wr = 0.5;
        t.headX += Math.abs(s(time * 3.4)) * 0.12;
        t.thighL = Math.max(0, s(time * 3.4)) * -0.12;
        break;
      case 'bass':
        wl = 0.25; wr = 0.5;
        t.spineZ = s(time * 1.7) * 0.04;
        break;
      case 'violin': wr = 0.45 + s(time * 7) * 0.12; t.spineZ = s(time * 1.3) * 0.05; break;
      case 'cello': wr = 0.4 + s(time * 6) * 0.12; break;
      case 'sax':
        wl = 0.25 + s(time * 9) * 0.15; wr = 0.25 + s(time * 7 + 1) * 0.15;
        t.spineZ = s(time * 1.1) * 0.05;
        t.thighR = Math.max(0, s(time * 2.2)) * -0.08;
        break;
      case 'trumpet': wl = 0.15 + s(time * 10) * 0.12; t.spineX += s(time * 0.7) * 0.03; break;
      case 'flute':
        wl = 0.1 + s(time * 9) * 0.12; wr = 0.1 + s(time * 11 + 1) * 0.12;
        t.spineZ = s(time * 0.9) * 0.05;
        break;
      case 'accordion':
        wl = 0.2 + s(time * 8) * 0.12;
        t.spineZ = s(time * 1.3) * 0.04;
        break;
      default: break;
    }
    if (r.bow) wl = 0.2;
    rigPoint(F, R.x, R.y, R.z, R);
    rigPoint(F, L.x, L.y, L.z, L);
  }
  if (r.fixed || r.body) {
    // Dallo spazio del corpo a quello del busto: le mani restano sullo strumento anche se il busto si piega
    _iq.setFromEuler(_ie.set(t.spineX, t.spineY, t.spineZ)).invert();
    L.applyQuaternion(_iq);
    R.applyQuaternion(_iq);
  }
  armIK(t, 'L', L.x, L.y, L.z, female, wl);
  armIK(t, 'R', R.x, R.y, R.z, female, wr);
}

/** Aspetto casuale per gli NPC. */
export function randomLook(rng = Math.random) {
  const skins = [0xf3d3b8, 0xe7bc98, 0xd29f78, 0xb7835b, 0x8d5a3b, 0x6b4129, 0x4a2c1c];
  const hairs = [0x1b1410, 0x2e1f15, 0x4a2f1d, 0x6b4a2b, 0xa8763e, 0xd8b27a, 0x9a9a9a, 0x2a2a2a];
  const shirts = [0xeeeeea, 0x1d1e22, 0x7b7f86, 0x1f2f55, 0x9cc3e6, 0x9a2224, 0x4b5a35, 0xc9a26b, 0x6b3f75, 0x2f6f6a, 0xd97a2b];
  const pants = [0x2d3d5c, 0x1c1d22, 0x9c8a66, 0x6c6f75, 0x55593e, 0x3a2f28];
  const shoes = [0xf0f0ee, 0x1a1a1c, 0x4a2f1c, 0x5a3a24];
  const pick = (a) => a[Math.floor(rng() * a.length)];
  const sex = rng() < 0.5 ? 'm' : 'f';
  const styles = sex === 'f' ? ['long', 'long', 'bun', 'curly', 'short'] : ['short', 'short', 'buzz', 'curly', 'bald'];
  return {
    sex,
    skin: pick(skins),
    hair: pick(hairs),
    hairStyle: pick(styles),
    shirt: pick(shirts),
    pants: pick(pants),
    shoes: pick(shoes),
    sleeves: rng() < 0.5 ? 'long' : 'short',
    height: sex === 'f' ? 1.58 + rng() * 0.16 : 1.68 + rng() * 0.18,
    beard: sex === 'm' && rng() < 0.3,
    cap: rng() < 0.15 ? pick(shirts) : null,
    glasses: rng() < 0.15,
  };
}
