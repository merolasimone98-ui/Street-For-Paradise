// Scuola di Danza (balletto di 15 s, +1 Aura, max 3 lezioni a settimana) e Laboratorio Musicale: sala da concerto
// di 24 × 18 m con palco, sipario di velluto, americana con i fari, impianto audio, amplificatori, cabine di prova con
// pannelli fonoassorbenti, diffusori e leggii, platea, salottino e bancone del noleggio. 12 strumenti (pianoforte a
// coda, chitarra acustica ed elettrica, basso, batteria, violino, violoncello, arpa, sassofono, tromba, flauto traverso,
// fisarmonica): noleggio € 50, lezione di 10 s con il suono dello strumento, +1 Aura, max 3 a settimana e 1 al giorno.
// Musicisti NPC entrano dalle porte degli artisti, suonano 15 s (posa, strumento in mano e suono dedicato) ed escono.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { audio } from './audio.js';
import { formatMoney } from './birthdata.js';
import { onCityPrices } from './items.js';
import { tr } from './i18n.js';
import { fadeTo, disposeObject3D } from './ui.js';
import { SceneBase } from './sportscenes.js';
import { randomLook, makePerson, HumanAnimator } from './characters.js';
import { weekKey } from './sports.js';
import { GROUPS } from './playerstate.js';
import { Batch } from './railway.js';
import { friendSlots, slotHolder } from './slots.js';
import { HeldInstrument, makeInstrument, makeBow, buildGrandPiano, buildDrumKit, buildHarp, rod, mat as imat } from './instruments.js';

export const DANCE_PER_WEEK = 3;
export const DANCE_SECONDS = 15;
export const MUSIC_PER_WEEK = 3;
export const MUSIC_SECONDS = 10;
export let MUSIC_RENT = 50; // a Napoli; adeguato al prestigio della città
onCityPrices((price) => { MUSIC_RENT = price(50); });
/** Musicisti NPC: durata dell'esecuzione (s), quanti al massimo insieme, passo (m/s). */
export const NPC_PLAY_SECONDS = 15;
const NPC_MAX = 2;
const WALK = 1.3;
const SETTLE = 0.8;
const RISE = 0.7;

/** Laboratorio: sala 24 × 18 m alta 5,6 m; palco sul fondo (x ±8, z da −9 a −5, alto 50 cm) con tre scalette. */
export const LAB = { w: 24, d: 18, h: 5.6, stageH: 0.5, stageX: 8, stageZ1: -5 };
const STEP_ZONES = [[-1.4, 1.4], [-7.95, -6.65], [6.65, 7.95]];
const STEP_RISE = 0.125;
const STEP_RUN = 0.3;
const STEP_Z1 = -4.1;

/** Altezza del pavimento del laboratorio in (x, z): palco, gradini delle scalette o pavimento. */
export function labFloorY(x, z) {
  if (Math.abs(x) <= LAB.stageX && z <= LAB.stageZ1) return LAB.stageH;
  if (z > LAB.stageZ1 && z <= STEP_Z1) {
    for (const [a, b] of STEP_ZONES) {
      if (x >= a && x <= b) return Math.min(3, Math.max(0, Math.ceil((STEP_Z1 - z) / STEP_RUN - 1e-6))) * STEP_RISE;
    }
  }
  return 0;
}

const BL = -10.2;
const BR = 10.2;
/**
 * Postazioni del laboratorio (coordinate locali): (x, z) = piedi del musicista, f = direzione in cui guarda,
 * seat = altezza della seduta sul pavimento della postazione, stage = sul palco. door/via/ap = percorso dei musicisti
 * NPC dalla porta degli artisti al punto d'avvicinamento; at = punto [E] (e di ritorno dopo la lezione).
 */
export const INSTRUMENTS = {
  piano: { name: 'Pianoforte a coda', icon: '🎹', x: -6.9, z: -6.9, f: Math.PI / 2, seat: 0.5, stage: true, door: 'L', via: [[-8, -3.7], [-7.3, -3.95], [-7.3, -5.65], [-7.35, -5.95]], ap: [-7.4, -6.3], at: [-6.5, -5.55] },
  guitar: { name: 'Chitarra acustica', icon: '🎸', x: BL, z: -3.3, f: Math.PI / 2, door: 'L', via: [[-8, -2.7]], ap: [-9.65, -2.7], at: [-8.95, -3.3] },
  eguitar: { name: 'Chitarra elettrica', icon: '🎸', x: -2.7, z: -6.05, f: 0, stage: true, door: 'L', via: [[-8, -3.7], [-7.3, -3.95], [-7.3, -5.65], [-2.7, -5.65]], ap: [-2.7, -5.8], at: [-2.7, -5.35] },
  bass: { name: 'Basso elettrico', icon: '🎸', x: 2.7, z: -6.05, f: 0, stage: true, door: 'R', via: [[8, -3.7], [7.3, -3.95], [7.3, -5.65], [2.7, -5.65]], ap: [2.7, -5.8], at: [2.7, -5.35] },
  drums: { name: 'Batteria', icon: '🥁', x: 0, z: -7.6, f: 0, seat: 0.55, stage: true, door: 'L', via: [[-8, -3.7], [-7.3, -3.95], [-7.3, -5.65], [-1.2, -5.65], [-1.2, -8.25]], ap: [-0.35, -8.25], at: [0, -5.5] },
  violin: { name: 'Violino', icon: '🎻', x: BL, z: -0.6, f: Math.PI / 2, door: 'L', via: [[-8, 0]], ap: [-9.65, 0], at: [-8.95, -0.6] },
  cello: { name: 'Violoncello', icon: '🎻', x: BL, z: 2.1, f: Math.PI / 2, seat: 0.48, door: 'L', via: [[-8, 2.7]], ap: [-9.65, 2.7], at: [-8.95, 2.1] },
  harp: { name: 'Arpa', icon: '🎼', x: 6.9, z: -6.9, f: -Math.PI / 2, seat: 0.55, stage: true, door: 'R', via: [[8, -3.7], [7.3, -3.95], [7.3, -5.65], [7.45, -5.95]], ap: [7.5, -6.35], at: [6.4, -5.55] },
  sax: { name: 'Sassofono', icon: '🎷', x: BR, z: -3.3, f: -Math.PI / 2, door: 'R', via: [[8, -3.9]], ap: [9.65, -3.9], at: [8.95, -3.3] },
  trumpet: { name: 'Tromba', icon: '🎺', x: BR, z: -0.6, f: -Math.PI / 2, door: 'R', via: [[8, -1.2]], ap: [9.65, -1.2], at: [8.95, -0.6] },
  flute: { name: 'Flauto traverso', icon: '🪈', x: BR, z: 2.1, f: -Math.PI / 2, door: 'R', via: [[8, 1.5]], ap: [9.65, 1.5], at: [8.95, 2.1] },
  accordion: { name: 'Fisarmonica', icon: '🪗', x: BL, z: 4.8, f: Math.PI / 2, seat: 0.48, door: 'L', via: [[-8, 5.4]], ap: [-9.65, 5.4], at: [-8.95, 4.8] },
};
const isKind = (k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(INSTRUMENTS, k);

/** Porte degli artisti (pareti laterali): comparsa dietro il muro, soglia e corridoio. */
const DOORS = {
  L: { x: -12, z: 7.6, spawn: [-12.6, 7.6], e: [-10.85, 7.6], c: [-8, 7.6] },
  R: { x: 12, z: 7.9, spawn: [12.6, 7.9], e: [10.85, 7.9], c: [8, 7.9] },
};

/** Cabine di prova lungo le pareti (lato −1 = sinistra, +1 = destra). */
const BOOTHS = [
  { side: -1, z: -3.3, kind: 'guitar', rug: 0 }, { side: -1, z: -0.6, kind: 'violin', rug: 1 },
  { side: -1, z: 2.1, kind: 'cello', rug: 2 }, { side: -1, z: 4.8, kind: 'accordion', rug: 3 },
  { side: 1, z: -3.3, kind: 'sax', rug: 1 }, { side: 1, z: -0.6, kind: 'trumpet', rug: 0 }, { side: 1, z: 2.1, kind: 'flute', rug: 3 },
];

/**
 * Strumento a riposo sul suo supporto, accanto al musicista (coordinate della postazione): posizione e assi X/Z
 * dello strumento (stessi assi di instruments.js).
 */
const REST = {
  guitar: { p: [0.8, 0.44, 0.1], x: [0, 0.993, -0.12], z: [0, 0.12, 0.993], stand: 'guitar' },
  eguitar: { p: [0.8, 0.41, 0.1], x: [0, 0.993, -0.12], z: [0, 0.12, 0.993], stand: 'guitar' },
  bass: { p: [0.8, 0.43, 0.1], x: [0, 0.993, -0.12], z: [0, 0.12, 0.993], stand: 'guitar' },
  violin: { p: [0.78, 0.75, 0.045], x: [0, 0, 1], z: [0, 1, 0], stand: 'case' },
  cello: { p: [0.8, 0.72, 0], x: [0, 0.97, -0.24], z: [0, 0.24, 0.97], stand: 'cello' },
  sax: { p: [0.8, 0.28, 0.1], x: [0, 1, 0], z: [0, 0, 1], stand: 'sax' },
  trumpet: { p: [0.8, 0.96, 0.1], x: [0, -1, 0], z: [0, 0, 1], stand: 'peg' },
  flute: { p: [0.78, 0.712, -0.16], x: [0, 0, 1], z: [-1, 0, 0], stand: 'table' },
  accordion: { p: [0.8, 0.71, 0.1], x: [0, 0, 1], z: [-1, 0, 0], stand: 'stool' },
};

/** Inquadrature della lezione (coordinate della postazione): telecamera e punto guardato. */
const LESSON_CAMS = {
  stand: { cam: [-0.7, 1.6, 2.45], look: [0.05, 1.2, 0.15] },
  seat: { cam: [-0.75, 1.4, 2.35], look: [0.05, 0.92, 0.2] },
  stage: { cam: [-0.9, 1.65, 2.75], look: [0.05, 1.15, 0.15] },
  piano: { cam: [-2.2, 1.95, 0.25], look: [0, 0.85, 0.35] },
  drums: { cam: [1.3, 1.7, 2.7], look: [0, 0.85, 0.5] },
  harp: { cam: [2.4, 1.4, 0.9], look: [-0.17, 1.05, 0.35] },
};
function lessonCam(kind) {
  if (kind === 'piano' || kind === 'drums' || kind === 'harp') return LESSON_CAMS[kind];
  if (kind === 'eguitar' || kind === 'bass') return LESSON_CAMS.stage;
  return INSTRUMENTS[kind].seat ? LESSON_CAMS.seat : LESSON_CAMS.stand;
}

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o });

function woodFloor(rng, rx, ry) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  for (let y = 0; y < 256; y += 16) {
    const k = 0.85 + rng() * 0.2;
    g.fillStyle = `rgb(${Math.round(176 * k)},${Math.round(124 * k)},${Math.round(78 * k)})`;
    g.fillRect(0, y, 256, 15);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect((y * 53) % 256, y, 2, 15);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  return t;
}

/* =====================================================================
   Interni
   ===================================================================== */
export function buildDanceSchool(I) {
  const w = 14, d = 11, h = 3.8;
  const rng = I.rng;
  I.room({ w, d, h, floorMat: std(0xffffff, { map: woodFloor(rng, 4, 3), roughness: 0.35 }), wallMat: std(0xf3e6ee, { roughness: 0.9 }), trim: 0x6a3a5a });
  I.ambient(0xfff4fa, 0x6b5a60, 0.7);
  for (const x of [-4, 0, 4]) I.light(x, h - 0.2, -1, 0xfff4ec, 16, { fixture: 'panel', shadow: x === 0 });
  // Parete a specchio e sbarre da danza
  I.box(w - 0.6, 2.4, 0.04, new THREE.MeshStandardMaterial({ color: 0xc8d6e0, metalness: 0.98, roughness: 0.03 }), 0, 1.5, -d / 2 + 0.04);
  const barre = std(0xc9a26a, { roughness: 0.35 });
  for (const z of [-d / 2 + 0.35]) I.box(w - 1.2, 0.05, 0.05, barre, 0, 1.05, z);
  for (const x of [-w / 2 + 0.3, w / 2 - 0.3]) I.box(0.05, 0.05, d - 3, barre, x, 1.05, -0.5);
  I.sign('SCUOLA DI DANZA', '#ff9ad5', 4.2, 0.55, 0, h - 0.4, -d / 2 + 0.07, 0, 'rgba(40,12,30,0.95)');
  // Insegnante e allieve sulla panca
  I.npc({ sex: 'f', shirt: 0x1d1d22, pants: 0x1d1d22, sleeves: 'long', hairStyle: 'bun' }, -3.6, -2.6, 0.4);
  I.box(3, 0.45, 0.5, std(0x5a3e2b), w / 2 - 0.7, 0.225, 2, { solid: true, rotY: Math.PI / 2 });
  I.npcSit({ sex: 'f', shirt: 0xff9ad5, pants: 0x1d1d22 }, w / 2 - 0.75, 1.4, -Math.PI / 2, 0.45);
  I.npcSit({ sex: 'f', shirt: 0xd9b8ff, pants: 0x1d1d22 }, w / 2 - 0.75, 2.6, -Math.PI / 2, 0.45);
  I.plant(-w / 2 + 0.6, d / 2 - 0.7, 1.0);
  I.interact(0, 0.8, `lezione di danza classica (${DANCE_SECONDS} s · +1 Aura · max ${DANCE_PER_WEEK} a settimana)`, 'dance', {}, 2.0);
  I.danceSpot = { x: 0, z: -0.4 };
  return { w, d, h };
}

/* ---------- Utilità del laboratorio ---------- */
const stationFloor = (st) => (st.stage ? LAB.stageH : 0);

/** Da coordinate di un riferimento F = { x, y, z, f } (rotazione f attorno a Y) a coordinate del laboratorio. */
function framePoint(F, lx, ly, lz, out = null) {
  const c = Math.cos(F.f || 0), s = Math.sin(F.f || 0);
  const x = F.x + lx * c + lz * s, y = (F.y || 0) + ly, z = F.z - lx * s + lz * c;
  if (Array.isArray(out)) {
    out[0] = x; out[1] = y; out[2] = z;
    return out;
  }
  return out ? out.set(x, y, z) : new THREE.Vector3(x, y, z);
}
const FP = (F, x, y, z) => framePoint(F, x, y, z, []);

/** Riferimento di una postazione (piedi del musicista, sul pavimento o sul palco). */
const stationFrame = (st) => ({ x: st.x, y: stationFloor(st), z: st.z, f: st.f });

const _pe = new THREE.Euler(0, 0, 0, 'YXZ');
const _pm = new THREE.Matrix4();
/** Geometria nel riferimento F: prima inclinata (rx, rz) e girata (ry) su se stessa, poi spostata in (lx, ly, lz). */
function put(b, material, geo, F, lx = 0, ly = 0, lz = 0, rx = 0, ry = 0, rz = 0) {
  if (rx || ry || rz) geo.applyMatrix4(_pm.makeRotationFromEuler(_pe.set(rx, ry, rz, 'YXZ')));
  geo.translate(lx, ly, lz);
  if (F.f) geo.rotateY(F.f);
  geo.translate(F.x, F.y || 0, F.z);
  b.add(material, geo);
}
const putBox = (b, material, F, w, h, d, x, y, z, ry = 0) => put(b, material, new THREE.BoxGeometry(w, h, d), F, x, y, z, 0, ry, 0);

const _oq = new THREE.Quaternion();
const _ov = new THREE.Vector3();
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);
/** Porta l'asse `from` della geometria sulla direzione dir e la sposta in p. */
function orientGeo(geo, p, dir, from = AXIS_Z) {
  _oq.setFromUnitVectors(from, _ov.copy(dir).normalize());
  geo.applyQuaternion(_oq);
  geo.translate(p.x, p.y, p.z);
  return geo;
}

function canvasTex(w, h, draw, repeat = null) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

/** Pannelli fonoassorbenti in tessuto: trama fine e cuciture fra i pannelli. */
function fabricTex() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#3b3d45';
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) {
      g.fillStyle = y % 4 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.06)';
      g.fillRect(0, y, w, 1);
    }
    g.fillStyle = 'rgba(0,0,0,0.035)';
    for (let x = 0; x < w; x += 3) g.fillRect(x, 0, 1, h);
    g.fillStyle = 'rgba(10,10,14,0.75)';
    for (let x = 0; x < w; x += 64) g.fillRect(x, 0, 3, h);
    g.fillRect(0, h - 3, w, 3);
    g.fillStyle = 'rgba(255,255,255,0.07)';
    for (let x = 3; x < w; x += 64) g.fillRect(x, 0, 1, h);
  }, [6, 1.6]);
}

/** Tela delle casse e degli amplificatori. */
function grilleTex() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#121215';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.06)';
    for (let y = 0; y < h; y += 4) for (let x = (y / 4) % 2 ? 2 : 0; x < w; x += 4) g.fillRect(x, y, 2, 2);
  }, [3, 3]);
}

/** Zona tratteggiata gialla e nera davanti alle porte degli artisti. */
function hatchTex() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#d9a514';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#141414';
    g.lineWidth = 14;
    for (let i = -h; i < w + h; i += 36) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + h, h);
      g.stroke();
    }
  }, [2, 2]);
}

/** Insegna luminosa con le proporzioni del pannello (testo tradotto quando si entra). */
function labSign(I, text, color, w, h, x, y, z, rotY, bg) {
  const W = 1024, H = Math.max(64, Math.round((W * h) / w));
  const tex = canvasTex(W, H, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = color;
    g.globalAlpha = 0.6;
    g.lineWidth = Math.max(2, H * 0.035);
    g.strokeRect(H * 0.09, H * 0.09, W - H * 0.18, H - H * 0.18);
    g.globalAlpha = 1;
    const label = tr(text);
    let size = Math.floor(H * 0.6);
    const font = () => `600 ${size}px "Oswald", "Impact", sans-serif`;
    g.font = font();
    while (size > 10 && g.measureText(label).width > W - H * 0.7) {
      size -= 2;
      g.font = font();
    }
    g.fillStyle = color;
    g.shadowColor = color;
    g.shadowBlur = H * 0.12;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, W / 2, H / 2 + H * 0.03);
  });
  return I.mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }), x, y, z, rotY);
}

/** Locandina dei concerti (testi tradotti quando si entra). */
function posterTex(title, sub, bg, accent, glyph) {
  return canvasTex(256, 360, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, bg[0]);
    gr.addColorStop(1, bg[1]);
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = accent;
    g.lineWidth = 6;
    g.strokeRect(12, 12, w - 24, h - 24);
    g.fillStyle = accent;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = 'bold 150px serif';
    g.fillText(glyph, w / 2, 135);
    const T = tr(title);
    let size = 36;
    g.font = `600 ${size}px "Oswald", "Impact", sans-serif`;
    while (size > 16 && g.measureText(T).width > w - 40) {
      size -= 2;
      g.font = `600 ${size}px "Oswald", "Impact", sans-serif`;
    }
    g.fillStyle = '#ffffff';
    g.fillText(T, w / 2, 262);
    const S = tr(sub);
    size = 20;
    g.font = `500 ${size}px Inter, "Segoe UI", sans-serif`;
    while (size > 11 && g.measureText(S).width > w - 40) {
      size -= 1;
      g.font = `500 ${size}px Inter, "Segoe UI", sans-serif`;
    }
    g.fillStyle = accent;
    g.fillText(S, w / 2, 304);
  });
}

function labMaterials(rng) {
  const noShadow = (m) => {
    m.userData.noShadow = true;
    return m;
  };
  const glow = (color, intensity = 2.2) => noShadow(new THREE.MeshStandardMaterial({ color: 0x1a140c, emissive: color, emissiveIntensity: intensity }));
  return {
    floor: std(0xffffff, { map: woodFloor(rng, 7, 5), roughness: 0.42 }),
    wall: std(0xffffff, { map: fabricTex(), roughness: 0.95 }),
    ceil: std(0x1d1e23, { roughness: 0.95 }),
    deck: std(0x8a7360, { map: woodFloor(rng, 5, 1.4), roughness: 0.4 }),
    black: std(0x111114, { roughness: 0.7 }),
    led: glow(0xffb347),
    ledBlue: glow(0x5fc4ff, 2),
    glow: noShadow(new THREE.MeshStandardMaterial({ color: 0xfff4dc, emissive: 0xffe2b0, emissiveIntensity: 1.6 })),
    velvet: new THREE.MeshPhysicalMaterial({ color: 0x5a0912, roughness: 0.82, sheen: 1, sheenColor: new THREE.Color(0xff6b7a), sheenRoughness: 0.42 }),
    gold: std(0xc9a24a, { metalness: 0.9, roughness: 0.3 }),
    truss: std(0xc4c8cd, { metalness: 0.9, roughness: 0.32 }),
    metal: std(0x1c1c20, { metalness: 0.6, roughness: 0.45 }),
    chrome: std(0xd8dce1, { metalness: 0.95, roughness: 0.2 }),
    walnut: std(0x4a2f1d, { roughness: 0.45 }),
    oak: std(0xb88a5a, { roughness: 0.5 }),
    fabricWarm: std(0x7a3b2c, { roughness: 0.95 }),
    fabricBlue: std(0x2c3e5a, { roughness: 0.95 }),
    grille: std(0xffffff, { map: grilleTex(), roughness: 0.9 }),
    tolex: std(0x161618, { roughness: 0.6 }),
    seatRed: std(0x8a1622, { roughness: 0.85 }),
    rubber: std(0x0d0d0f, { roughness: 0.9 }),
    velvetBlue: std(0x1f3a8a, { roughness: 0.9 }),
    rugs: [std(0x6b1f2a, { roughness: 1 }), std(0x24405f, { roughness: 1 }), std(0x4a5a2c, { roughness: 1 }), std(0x5a3a6b, { roughness: 1 })],
    cloud: noShadow(std(0xb9b2a6, { roughness: 1 })),
    hatch: std(0xffffff, { map: hatchTex(), roughness: 0.8 }),
    void: std(0x050506, { roughness: 1 }),
    door: std(0x3b2a1e, { roughness: 0.55 }),
    shade: noShadow(std(0xf1e4c8, { roughness: 0.8, emissive: 0xffd9a0, emissiveIntensity: 0.35, side: THREE.DoubleSide })),
  };
}

export function buildMusicLab(I) {
  const { w, d, h } = LAB;
  const rng = I.rng;
  const M = labMaterials(rng);
  I.room({ w, d, h, floorMat: M.floor, wallMat: M.wall, ceilMat: M.ceil, trim: 0x1a120c });
  I.ambient(0xfff1e2, 0x2b241f, 0.6);
  // Luci: due sul palco, una centrale (con ombre, sotto le nuvole acustiche) e una per lato sulle cabine
  I.light(-4, 5.0, -5.4, 0xffd6a0, 45, { fixture: 'none' });
  I.light(4, 5.0, -5.4, 0xffd6a0, 45, { fixture: 'none' });
  I.light(0, 4.6, 0.9, 0xfff0dc, 60, { fixture: 'none', shadow: true });
  I.light(-9.9, 4.9, 0.7, 0xffe2bc, 32, { fixture: 'none' });
  I.light(9.9, 4.9, -0.6, 0xffe2bc, 32, { fixture: 'none' });

  const B = new Batch();
  // Tutti i collider fissi del laboratorio in un solo corpo statico composto
  const body = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: I.staticMaterial });
  const solid = (hx, hy, hz, x, y, z, ry = 0) => {
    const q = new CANNON.Quaternion();
    if (ry) q.setFromEuler(0, ry, 0);
    body.addShape(new CANNON.Box(new CANNON.Vec3(hx, hy, hz)), new CANNON.Vec3(x, y, z), q);
  };
  // Volumi invisibili per la telecamera (non attraversa palco e pareti delle cabine)
  const camBlock = (bw, bh, bd, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), M.black);
    m.position.set(x, y, z);
    m.visible = false;
    I.group.add(m);
    I.collidables.push(m);
  };
  const ctx = { I, B, M, solid, camBlock, rng };
  I.lab = { rest: {}, busy: new Set(), doors: [] };
  buildStage(ctx);
  buildStageGear(ctx);
  buildBooths(ctx);
  buildHall(ctx);
  buildArtistDoors(ctx);
  buildStations(ctx);
  for (const [m, geo] of B.merge()) {
    const mesh = new THREE.Mesh(geo, m);
    mesh.receiveShadow = !m.transparent;
    mesh.castShadow = !m.transparent && !m.userData.noShadow;
    I.group.add(mesh);
  }
  const o = I.toWorld(0, 0, 0);
  body.position.set(o.x, o.y, o.z);
  I.physics.addBody(body);
  I.bodies.push(body);
  return { w, d, h };
}

/** Palco con scalette illuminate, sipario di velluto, mantovana con frangia dorata e insegna. */
function buildStage({ I, B, M, solid, camBlock }) {
  const SH = LAB.stageH;
  B.box(M.deck, 16, 0.04, 4, 0, SH - 0.02, -7);
  B.box(M.black, 16, SH - 0.04, 4, 0, (SH - 0.04) / 2, -7);
  B.box(M.led, 16, 0.02, 0.02, 0, SH - 0.035, -4.995);
  solid(8, SH / 2, 2, 0, SH / 2, -7);
  camBlock(16, SH, 4, 0, SH / 2, -7);
  for (const [x0, x1] of STEP_ZONES) {
    const cx = (x0 + x1) / 2, sw = x1 - x0;
    for (let k = 1; k <= 3; k++) {
      const top = SH - k * STEP_RISE;
      const zc = LAB.stageZ1 + (k - 0.5) * STEP_RUN;
      B.box(M.deck, sw, 0.03, STEP_RUN, cx, top - 0.015, zc);
      B.box(M.black, sw, top - 0.03, STEP_RUN, cx, (top - 0.03) / 2, zc);
      B.box(M.led, sw - 0.1, 0.015, 0.015, cx, top - 0.025, zc + STEP_RUN / 2 - 0.006);
      solid(sw / 2, top / 2, STEP_RUN / 2, cx, top / 2, zc);
    }
  }
  // Sipario di fondo con le pieghe
  const cg = new THREE.PlaneGeometry(15.8, 4.45, 180, 1);
  const pa = cg.attributes.position;
  for (let i = 0; i < pa.count; i++) {
    const x = pa.getX(i);
    pa.setZ(i, Math.sin(x * 5.4) * 0.07 + Math.sin(x * 1.9 + 0.7) * 0.03);
  }
  cg.computeVertexNormals();
  B.add(M.velvet, cg, 0, SH + 2.225, -8.78);
  // Mantovana con frangia e insegna
  const vg = new THREE.PlaneGeometry(16.4, 0.72, 240, 2);
  const pv = vg.attributes.position;
  for (let i = 0; i < pv.count; i++) {
    const x = pv.getX(i), y = pv.getY(i);
    pv.setZ(i, Math.sin(x * 9) * 0.035 * (0.7 + (0.36 - y)));
  }
  vg.computeVertexNormals();
  B.add(M.velvet, vg, 0, 5.2, -8.62);
  B.box(M.gold, 16.4, 0.035, 0.06, 0, 4.84, -8.58);
  labSign(I, 'LABORATORIO MUSICALE', '#ffd27a', 5.4, 0.56, 0, 5.2, -8.5, 0, 'rgba(18,10,6,0.96)');
  // Quinte laterali
  for (const sx of [-1, 1]) {
    const lg = new THREE.PlaneGeometry(1.1, 4.45, 24, 1);
    const pl = lg.attributes.position;
    for (let i = 0; i < pl.count; i++) pl.setZ(i, Math.sin(pl.getX(i) * 11) * 0.05);
    lg.computeVertexNormals();
    B.add(M.velvet, lg, sx * 7.5, SH + 2.225, -8.3);
  }
}

/** Americana con i fari colorati, impianto audio, spie, amplificatori, aste dei microfoni e cavi. */
function buildStageGear({ B, M, solid }) {
  const SH = LAB.stageH;
  const TY0 = 4.55, TY1 = 4.85, TZ0 = -6.15, TZ1 = -5.85, TX = 7.6;
  for (const y of [TY0, TY1]) for (const z of [TZ0, TZ1]) rod(B, M.truss, 0.024, [-TX, y, z], [TX, y, z], 8);
  for (let i = 0; i < 38; i++) {
    const x0 = -TX + i * 0.4, x1 = x0 + 0.4;
    rod(B, M.truss, 0.009, [x0, TY0, TZ0], [x1, TY1, TZ0], 4);
    rod(B, M.truss, 0.009, [x0, TY0, TZ1], [x1, TY1, TZ1], 4);
    rod(B, M.truss, 0.009, [x0, TY0, TZ0], [x1, TY0, TZ1], 4);
    rod(B, M.truss, 0.009, [x0, TY1, TZ0], [x1, TY1, TZ1], 4);
  }
  for (const x of [-5.5, 0, 5.5]) rod(B, M.metal, 0.006, [x, TY1, -6], [x, LAB.h, -6], 4);
  // Fari PAR: corpo nero, lente colorata e fascio luminoso tenue (solo effetto, nessuna luce in più)
  const colors = [0xffb45c, 0xff4fa8, 0x58d4ff];
  const lens = colors.map((c) => {
    const m = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, emissive: c, emissiveIntensity: 3 });
    m.userData.noShadow = true;
    return m;
  });
  const beam = colors.map((c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  [-6.3, -4.5, -2.7, -0.9, 0.9, 2.7, 4.5, 6.3].forEach((x, i) => {
    const can = new THREE.Vector3(x, 4.36, -6.0);
    const tgt = new THREE.Vector3(x * 0.75, SH, -6.9 + (i % 2) * 0.8);
    const dir = tgt.clone().sub(can).normalize();
    rod(B, M.metal, 0.008, [x, TY0, -6.0], [x, 4.42, -6.0], 4);
    rod(B, M.black, 0.1, [can.x - dir.x * 0.16, can.y - dir.y * 0.16, can.z - dir.z * 0.16], [can.x + dir.x * 0.14, can.y + dir.y * 0.14, can.z + dir.z * 0.14], 14, 0.115);
    B.add(lens[i % 3], orientGeo(new THREE.CircleGeometry(0.1, 18), can.clone().addScaledVector(dir, 0.142), dir));
    const len = can.distanceTo(tgt);
    const cone = new THREE.ConeGeometry(0.75, len, 24, 1, true);
    cone.translate(0, -len / 2, 0); // apice nel faro, base sul palco
    B.add(beam[i % 3], orientGeo(cone, can, dir.clone().negate(), AXIS_Y));
  });
  // Impianto audio ai lati del palco, rivolto verso la platea
  for (const sx of [-1, 1]) {
    const F = { x: sx * 9.3, y: 0, z: -7.0, f: -sx * 0.32 };
    putBox(B, M.tolex, F, 1.0, 0.62, 0.8, 0, 0.31, 0);
    putBox(B, M.grille, F, 0.9, 0.52, 0.01, 0, 0.31, 0.401);
    for (const y of [1.05, 1.91]) {
      putBox(B, M.tolex, F, 0.66, 0.86, 0.52, 0, y, -0.05);
      putBox(B, M.grille, F, 0.58, 0.76, 0.01, 0, y, 0.211);
    }
    putBox(B, M.gold, F, 0.16, 0.035, 0.005, 0, 2.27, 0.215);
    const c = framePoint(F, 0, 0, 0);
    solid(0.55, 1.2, 0.45, c.x, 1.2, c.z, F.f);
  }
  // Spie (monitor a cuneo) rivolte verso i musicisti
  const wedge = new THREE.Shape();
  wedge.moveTo(-0.22, 0);
  wedge.lineTo(0.22, 0);
  wedge.lineTo(0.22, 0.38);
  wedge.lineTo(0.05, 0.38);
  wedge.lineTo(-0.22, 0.12);
  wedge.lineTo(-0.22, 0);
  for (const x of [-4.6, 4.6]) {
    const wg = new THREE.ExtrudeGeometry(wedge, { depth: 0.62, bevelEnabled: false });
    wg.translate(0, 0, -0.31);
    wg.rotateY(-Math.PI / 2);
    B.add(M.tolex, wg, x, SH, -5.22);
    B.add(M.grille, new THREE.PlaneGeometry(0.56, 0.3), x, SH + 0.253, -5.308, Math.atan2(0.27, 0.26), Math.PI, 0);
    solid(0.31, 0.19, 0.22, x, SH + 0.19, -5.22);
  }
  // Testata e cassa 4×12 della chitarra elettrica, cassa e testata del basso
  const amp = (F, cab) => {
    putBox(B, M.tolex, F, cab[0], cab[1], cab[2], 0, cab[1] / 2, 0);
    putBox(B, M.grille, F, cab[0] - 0.08, cab[1] - 0.08, 0.01, 0, cab[1] / 2, cab[2] / 2 + 0.001);
    putBox(B, M.tolex, F, cab[0] - 0.02, 0.26, cab[2] - 0.08, 0, cab[1] + 0.13, -0.03);
    putBox(B, M.gold, F, cab[0] - 0.16, 0.06, 0.01, 0, cab[1] + 0.13, cab[2] / 2 - 0.035);
    for (let k = 0; k < 6; k++) put(B, M.chrome, new THREE.CylinderGeometry(0.012, 0.012, 0.02, 10), F, -0.2 + k * 0.08, cab[1] + 0.13, cab[2] / 2 - 0.02, Math.PI / 2);
    const c = framePoint(F, 0, 0, 0);
    solid(cab[0] / 2, (cab[1] + 0.26) / 2, cab[2] / 2, c.x, F.y + (cab[1] + 0.26) / 2, c.z, F.f);
  };
  amp({ x: -2.7, y: SH, z: -7.05, f: 0.12 }, [0.76, 0.76, 0.36]);
  amp({ x: 2.7, y: SH, z: -7.05, f: -0.12 }, [0.64, 1.05, 0.48]);
  // Aste dei microfoni accanto ai musicisti (lato destro), con la giraffa verso la bocca
  const mic = (bx, bz, tx, tz) => {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      rod(B, M.metal, 0.008, [bx, SH + 0.32, bz], [bx + Math.cos(a) * 0.26, SH + 0.01, bz + Math.sin(a) * 0.26], 5);
    }
    rod(B, M.metal, 0.011, [bx, SH + 0.32, bz], [bx, SH + 1.42, bz], 6);
    rod(B, M.metal, 0.008, [bx, SH + 1.42, bz], [tx, SH + 1.5, tz], 5);
    rod(B, M.black, 0.016, [tx, SH + 1.5, tz], [tx + (tx > bx ? 0.08 : -0.08) * 0.6, SH + 1.55, tz + 0.06], 10, 0.02);
    B.add(M.chrome, new THREE.SphereGeometry(0.024, 12, 8), tx + (tx > bx ? 0.05 : -0.05), SH + 1.56, tz + 0.05);
    solid(0.12, 0.6, 0.12, bx, SH + 0.6, bz);
  };
  mic(-3.25, -6.0, -2.8, -5.86);
  mic(2.15, -6.0, 2.6, -5.86);
  // Cavi sul palco dagli amplificatori ai musicisti
  const cable = (pts) => {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, SH + 0.007, z)));
    B.add(M.rubber, new THREE.TubeGeometry(curve, 40, 0.007, 5, false));
  };
  cable([[-2.55, -6.85], [-2.15, -6.55], [-2.3, -6.25], [-2.62, -6.2]]);
  cable([[-3.25, -6.0], [-3.6, -6.4], [-3.4, -7.4], [-3.9, -8.4]]);
  cable([[2.85, -6.8], [3.15, -6.5], [3.0, -6.25], [2.78, -6.2]]);
  cable([[2.15, -6.0], [1.75, -6.4], [1.6, -7.3], [1.9, -8.4]]);
  cable([[-4.6, -5.45], [-4.9, -6.0], [-4.4, -7.9], [-4.6, -8.5]]);
  cable([[4.6, -5.45], [4.9, -6.0], [4.4, -7.9], [4.6, -8.5]]);
}

/** Cabine di prova: pareti divisorie con pannelli in tessuto, trave con insegna e luce, diffusori e tappeti. */
function buildBooths({ I, B, M, solid, camBlock }) {
  const walls = { '-1': new Set(), 1: new Set() };
  for (const b of BOOTHS) for (const dz of [-1.35, 1.35]) walls[b.side].add(Math.round((b.z + dz) * 100) / 100);
  for (const side of [-1, 1]) {
    for (const pz of walls[side]) {
      const x = side * 10.7;
      B.box(M.walnut, 2.6, 2.6, 0.1, x, 1.3, pz);
      B.box(side < 0 ? M.fabricWarm : M.fabricBlue, 2.2, 2.0, 0.12, x, 1.35, pz);
      B.box(M.walnut, 2.64, 0.05, 0.14, x, 2.625, pz);
      solid(1.3, 1.3, 0.05, x, 1.3, pz);
      camBlock(2.6, 2.6, 0.1, x, 1.3, pz);
    }
  }
  for (const bth of BOOTHS) {
    const st = INSTRUMENTS[bth.kind];
    const sx = bth.side;
    B.box(M.walnut, 0.16, 0.32, 2.8, sx * 9.45, 2.76, bth.z);
    B.box(M.led, 0.04, 0.015, 2.6, sx * 9.42, 2.595, bth.z);
    labSign(I, st.name.toUpperCase(), '#ffd9a0', 2.1, 0.24, sx * 9.365, 2.76, bth.z, -sx * Math.PI / 2, 'rgba(16,10,6,0.96)');
    // Diffusore a listelli di profondità diverse sulla parete di fondo
    B.box(M.walnut, 0.03, 1.9, 2.0, sx * 11.985, 1.5, bth.z);
    for (let i = 0; i < 13; i++) {
      const dep = 0.04 + ((i * 7) % 5) * 0.028;
      B.box(M.oak, dep, 1.8, 0.07, sx * (11.97 - dep / 2), 1.5, bth.z - 0.9 + i * 0.15);
    }
    B.box(M.rugs[bth.rug], 2.0, 0.012, 2.3, sx * 10.65, 0.006, bth.z);
  }
}

/** Poltroncina da teatro (riferimento F, guarda verso +Z locale). */
function theaterSeat(B, M, F) {
  putBox(B, M.seatRed, F, 0.5, 0.09, 0.46, 0, 0.44, 0.02);
  put(B, M.seatRed, new THREE.BoxGeometry(0.5, 0.52, 0.08), F, 0, 0.76, -0.22, -0.12);
  put(B, M.walnut, new THREE.BoxGeometry(0.52, 0.56, 0.02), F, 0, 0.76, -0.27, -0.12);
  for (const s of [-1, 1]) {
    putBox(B, M.metal, F, 0.04, 0.62, 0.5, s * 0.28, 0.31, -0.02);
    putBox(B, M.walnut, F, 0.06, 0.04, 0.42, s * 0.28, 0.64, 0);
  }
}

/** Platea, salottino, bancone del noleggio, locandine, boiserie, nuvole acustiche e lampade a sospensione. */
function buildHall({ I, B, M, solid, rng }) {
  const { h } = LAB;
  // Platea: tre file di poltroncine con il corridoio centrale
  for (const rz of [-1.5, -0.3, 0.9]) {
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 7; k++) theaterSeat(B, M, { x: sx * (1.6 + k * 0.7), y: 0, z: rz, f: Math.PI });
      solid(2.4, 0.45, 0.3, sx * 3.7, 0.45, rz);
    }
  }
  // Salottino vicino all'ingresso
  B.box(M.rugs[1], 3.0, 0.012, 2.4, -5.2, 0.006, 6.5);
  I.sofa(-5.2, 7.35, Math.PI, 0x6b2a2a, 2.4);
  I.table(-5.2, 6.1, 1.1, 0.6, M.walnut, 0.42);
  B.add(M.metal, new THREE.CylinderGeometry(0.16, 0.18, 0.03, 20), -7.0, 0.015, 7.5);
  rod(B, M.metal, 0.012, [-7.0, 0.03, 7.5], [-7.0, 1.55, 7.5], 8);
  B.add(M.shade, new THREE.CylinderGeometry(0.17, 0.24, 0.3, 20, 1, true), -7.0, 1.62, 7.5);
  B.add(M.glow, new THREE.SphereGeometry(0.06, 12, 8), -7.0, 1.58, 7.5);
  solid(0.18, 0.8, 0.18, -7.0, 0.8, 7.5);
  I.plant(-3.3, 7.7, 1.1);
  // Bancone del noleggio con l'insegnante e chitarre appese alla parete
  B.box(M.walnut, 0.62, 1.02, 2.6, 10.4, 0.51, 5.9);
  B.box(M.oak, 0.74, 0.05, 2.7, 10.38, 1.045, 5.9);
  B.box(M.led, 0.02, 0.02, 2.5, 10.07, 0.95, 5.9);
  solid(0.31, 0.51, 1.3, 10.4, 0.51, 5.9);
  I.npc({ shirt: 0x6b4a2b, sex: rng() < 0.5 ? 'm' : 'f', glasses: true }, 11.25, 5.9, -Math.PI / 2);
  const wallQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0)));
  [['guitar', 4.9, 0.06], ['eguitar', 5.9, 0.035], ['bass', 6.9, 0.035]].forEach(([kind, z, back]) => {
    const g = makeInstrument(kind);
    g.quaternion.copy(wallQ);
    g.position.set(11.99 - back - 0.04, 1.95, z);
    g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    I.group.add(g);
    B.box(M.metal, 0.05, 0.03, 0.08, 11.97, 2.47, z);
  });
  labSign(I, `NOLEGGIO STRUMENTI · ${formatMoney(MUSIC_RENT)}`, '#ffd27a', 2.6, 0.36, 11.97, 3.25, 5.9, -Math.PI / 2, 'rgba(20,14,8,0.95)');
  I.interact(9.35, 5.9, `noleggia uno strumento (${formatMoney(MUSIC_RENT)} · lezione di ${MUSIC_SECONDS} s · +1 Aura)`, 'music', {}, 1.6);
  // Locandine dei concerti sulla parete d'ingresso
  const posters = [
    [-4.6, 'SERATA JAZZ', 'ogni venerdì', ['#1b2a4a', '#0b1020'], '#ffd27a', '♫'],
    [-3.0, "CONCERTO D'ARCHI", 'violino, violoncello e arpa', ['#4a1b22', '#16080b'], '#f2c46b', '♪'],
    [3.0, 'ROCK NIGHT', 'chitarre, basso e batteria', ['#141414', '#3a0d0d'], '#ff5a4f', '♬'],
    [4.6, 'OPEN MIC', 'sabato sera', ['#103a33', '#06140f'], '#7fffd4', '♩'],
    [6.2, 'LEZIONI DI MUSICA', '12 strumenti', ['#3a2a10', '#120c04'], '#ffd27a', '♫'],
  ];
  for (const [x, title, sub, bg, accent, glyph] of posters) {
    B.box(M.black, 0.68, 0.93, 0.02, x, 1.95, 8.99);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.87), new THREE.MeshStandardMaterial({ map: posterTex(title, sub, bg, accent, glyph), roughness: 0.7 }));
    m.position.set(x, 1.95, 8.975);
    m.rotation.y = Math.PI;
    I.group.add(m);
  }
  // Boiserie e lesene sulla parete d'ingresso, cornice in alto lungo tutte le pareti
  for (const s of [-1, 1]) {
    B.box(M.walnut, 10.9, 1.1, 0.04, s * 6.55, 0.55, 8.98);
    B.box(M.oak, 10.9, 0.05, 0.06, s * 6.55, 1.12, 8.97);
    for (const x of [2.2, 8.0, 11.4]) B.box(M.walnut, 0.3, h, 0.1, s * x, h / 2, 8.95);
  }
  B.box(M.walnut, LAB.w, 0.14, 0.12, 0, h - 0.07, 8.94);
  B.box(M.walnut, LAB.w, 0.14, 0.12, 0, h - 0.07, -8.94);
  for (const s of [-1, 1]) B.box(M.walnut, 0.12, 0.14, LAB.d, s * 11.94, h - 0.07, 0);
  // Trappole per i bassi negli angoli di fondo
  for (const s of [-1, 1]) B.box(s < 0 ? M.fabricWarm : M.fabricBlue, 0.6, h, 0.6, s * 11.75, h / 2, -8.75, Math.PI / 4);
  // Nuvole acustiche sospese e lampade a globo
  for (const cx of [-4.2, 0, 4.2]) {
    for (const cz of [-1.0, 2.8]) {
      B.box(M.cloud, 2.8, 0.08, 1.8, cx, 4.95, cz);
      for (const s of [-1, 1]) rod(B, M.metal, 0.004, [cx + s * 1.2, 4.99, cz], [cx + s * 1.2, h, cz], 3);
    }
  }
  for (const px of [-6, -2, 2, 6]) {
    for (const pz of [0.9, 5.0]) {
      B.add(M.glow, new THREE.SphereGeometry(0.16, 16, 10), px, 4.2, pz);
      B.add(M.gold, new THREE.CylinderGeometry(0.05, 0.07, 0.06, 12), px, 4.38, pz);
      rod(B, M.metal, 0.005, [px, 4.41, pz], [px, h, pz], 3);
    }
  }
}

/** Porte degli artisti: vano scuro, cornice, anta che si apre al passaggio dei musicisti, insegna e zona libera. */
function buildArtistDoors({ I, B, M, solid }) {
  for (const key of ['L', 'R']) {
    const D = DOORS[key];
    const sx = Math.sign(D.x);
    const ry = -sx * Math.PI / 2;
    B.add(M.void, new THREE.PlaneGeometry(1.0, 2.2), D.x - sx * 0.025, 1.1, D.z, 0, ry, 0);
    B.box(M.walnut, 0.08, 2.3, 0.1, D.x - sx * 0.04, 1.15, D.z - 0.55);
    B.box(M.walnut, 0.08, 2.3, 0.1, D.x - sx * 0.04, 1.15, D.z + 0.55);
    B.box(M.walnut, 0.08, 0.1, 1.2, D.x - sx * 0.04, 2.3, D.z);
    const pivot = new THREE.Group();
    pivot.position.set(D.x - sx * 0.05, 0, D.z - 0.5);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.045, 2.16, 0.98), M.door);
    leaf.position.set(0, 1.09, 0.49);
    leaf.castShadow = true;
    leaf.receiveShadow = true;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), M.gold);
    knob.position.set(-sx * 0.04, 1.0, 0.86);
    pivot.add(leaf, knob);
    I.group.add(pivot);
    I.lab.doors.push({ x: D.e[0], z: D.z, pivot, open: -sx * 1.5, a: 0 });
    labSign(I, 'INGRESSO ARTISTI', '#9fd8ff', 1.3, 0.24, D.x - sx * 0.035, 2.58, D.z, ry, 'rgba(10,14,20,0.95)');
    B.add(M.hatch, new THREE.PlaneGeometry(1.1, 1.2), D.x - sx * 0.6, 0.012, D.z, -Math.PI / 2, 0, 0);
    solid(0.5, 0.6, 0.55, D.x - sx * 0.55, 0.6, D.z);
  }
}

/** Strumenti fissi sul palco, supporti con gli strumenti a riposo, leggii, sedie e punti [E] delle postazioni. */
function buildStations(ctx) {
  const { I } = ctx;
  for (const [kind, st] of Object.entries(INSTRUMENTS)) {
    const F = stationFrame(st);
    if (kind === 'piano' || kind === 'drums' || kind === 'harp') {
      const fx = kind === 'piano' ? buildGrandPiano() : kind === 'drums' ? buildDrumKit() : buildHarp();
      fx.group.position.set(F.x, F.y, F.z);
      fx.group.rotation.y = F.f;
      I.group.add(fx.group);
      for (const [hx, hy, hz, cx, cy, cz] of fx.solids) {
        const c = framePoint(F, cx, cy, cz);
        ctx.solid(hx, hy, hz, c.x, c.y, c.z, F.f);
      }
    } else {
      buildRest(ctx, kind, F);
      if (!st.stage) buildDesk(ctx, F, !!st.seat);
      if (st.seat) buildChair(ctx, F, st.seat);
    }
    I.interact(st.at[0], st.at[1], () => stationLabel(I, kind), 'music', { i: kind }, st.stage ? 1.15 : 1.25);
  }
}

function stationLabel(I, kind) {
  const st = INSTRUMENTS[kind];
  return I.lab && I.lab.busy.has(kind) ? `${st.name} · in uso` : `${st.name} · noleggia e suona (${formatMoney(MUSIC_RENT)})`;
}

/** Strumento a riposo (si nasconde mentre qualcuno lo suona) e il suo supporto. */
function buildRest(ctx, kind, F) {
  const { I, B, M, solid } = ctx;
  const R = REST[kind];
  const X = new THREE.Vector3(...R.x).normalize();
  const Z = new THREE.Vector3(...R.z);
  Z.addScaledVector(X, -Z.dot(X)).normalize();
  const Y = new THREE.Vector3().crossVectors(Z, X);
  const basis = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
  const holder = new THREE.Group();
  holder.position.set(F.x, F.y, F.z);
  holder.rotation.y = F.f;
  const rest = new THREE.Group();
  const inst = makeInstrument(kind);
  inst.quaternion.copy(basis);
  inst.position.set(R.p[0], R.p[1], R.p[2]);
  rest.add(inst);
  const [sx, , sz] = R.p;
  if (kind === 'violin') {
    const bow = makeBow(false);
    bow.quaternion.copy(basis);
    bow.position.set(sx - 0.115, 0.732, sz - 0.12);
    rest.add(bow);
  } else if (kind === 'cello') {
    const bow = makeBow(true);
    bow.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)));
    bow.position.set(sx - 0.07, 1.1, sz - 0.17);
    rest.add(bow);
  }
  rest.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  holder.add(rest);
  I.group.add(holder);
  I.lab.rest[kind] = rest;
  const P = (x, y, z) => FP(F, sx + x, y, sz + z);
  const tripod = (y, r, z0 = 0, x0 = 0) => {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
      rod(B, M.metal, 0.008, P(x0, y, z0), P(x0 + Math.cos(a) * r, 0.01, z0 + Math.sin(a) * r), 5);
    }
  };
  const table = () => {
    putBox(B, M.walnut, F, 0.44, 0.03, 0.94, sx, 0.685, 0.15);
    for (const a of [-1, 1]) for (const b of [-1, 1]) putBox(B, M.walnut, F, 0.035, 0.67, 0.035, sx + a * 0.19, 0.335, 0.15 + b * 0.43);
    const c = framePoint(F, sx, 0, 0.15);
    solid(0.22, 0.35, 0.47, c.x, F.y + 0.35, c.z, F.f);
  };
  const c0 = framePoint(F, sx, 0, sz);
  switch (R.stand) {
    case 'guitar':
      tripod(0.14, 0.24, -0.11);
      rod(B, M.metal, 0.01, P(0, 0.14, -0.11), P(0, 0.84, -0.08), 6);
      putBox(B, M.rubber, F, 0.09, 0.035, 0.04, sx, 0.84, sz - 0.055);
      for (const s of [-1, 1]) {
        rod(B, M.metal, 0.008, P(0, 0.14, -0.11), P(s * 0.12, 0.09, 0.03), 5);
        putBox(B, M.rubber, F, 0.04, 0.035, 0.07, sx + s * 0.12, 0.1, sz + 0.03);
      }
      solid(0.18, 0.45, 0.16, c0.x, F.y + 0.45, c0.z, F.f);
      break;
    case 'case':
      table();
      putBox(B, M.black, F, 0.3, 0.02, 0.84, sx, 0.71, 0.15);
      for (const s of [-1, 1]) putBox(B, M.black, F, 0.015, 0.08, 0.84, sx + s * 0.1425, 0.76, 0.15);
      for (const s of [-1, 1]) putBox(B, M.black, F, 0.3, 0.08, 0.015, sx, 0.76, 0.15 + s * 0.4125);
      putBox(B, M.velvetBlue, F, 0.27, 0.006, 0.81, sx, 0.722, 0.15);
      put(B, M.black, new THREE.BoxGeometry(0.3, 0.015, 0.84), F, sx + 0.165, 0.87, 0.15, 0, 0, Math.PI / 2 - 0.25);
      put(B, M.velvetBlue, new THREE.BoxGeometry(0.27, 0.004, 0.81), F, sx + 0.155, 0.87, 0.15, 0, 0, Math.PI / 2 - 0.25);
      break;
    case 'cello':
      putBox(B, M.metal, F, 0.34, 0.025, 0.5, sx, 0.0125, sz);
      putBox(B, M.rubber, F, 0.3, 0.04, 0.05, sx, 0.25, sz + 0.13);
      rod(B, M.metal, 0.009, P(0, 0.03, 0.12), P(0, 0.23, 0.13), 5);
      rod(B, M.metal, 0.012, P(0, 0.025, -0.2), P(0, 1.12, -0.13), 6);
      putBox(B, M.rubber, F, 0.09, 0.035, 0.05, sx, 1.134, sz - 0.1);
      solid(0.2, 0.6, 0.27, c0.x, F.y + 0.6, c0.z, F.f);
      break;
    case 'sax':
      tripod(0.12, 0.2, -0.05);
      put(B, M.rubber, new THREE.CylinderGeometry(0.055, 0.04, 0.04, 14), F, sx - 0.044, 0.12, sz + 0.015);
      rod(B, M.metal, 0.008, P(0, 0.12, -0.05), P(-0.044, 0.1, 0.015), 5);
      rod(B, M.metal, 0.009, P(0, 0.12, -0.05), P(0, 0.62, -0.08), 6);
      putBox(B, M.rubber, F, 0.08, 0.03, 0.03, sx, 0.62, sz - 0.07);
      solid(0.16, 0.45, 0.16, c0.x, F.y + 0.45, c0.z, F.f);
      break;
    case 'peg':
      tripod(0.08, 0.17, -0.02, -0.024);
      rod(B, M.metal, 0.008, P(-0.024, 0.08, -0.02), P(-0.024, 0.43, -0.02), 6);
      put(B, M.rubber, new THREE.CylinderGeometry(0.02, 0.05, 0.1, 14), F, sx - 0.024, 0.48, sz - 0.02);
      solid(0.13, 0.5, 0.13, c0.x, F.y + 0.5, c0.z, F.f);
      break;
    case 'table':
      table();
      break;
    default: {
      // sgabello della fisarmonica
      put(B, M.seatRed, new THREE.CylinderGeometry(0.18, 0.18, 0.05, 20), F, sx, 0.475, sz);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        rod(B, M.metal, 0.012, P(Math.cos(a) * 0.12, 0.45, Math.sin(a) * 0.12), P(Math.cos(a) * 0.16, 0, Math.sin(a) * 0.16), 6);
      }
      solid(0.18, 0.45, 0.18, c0.x, F.y + 0.45, c0.z, F.f);
    }
  }
}

/** Leggio con lo spartito, davanti e a sinistra del musicista (rivolto verso di lui). */
function buildDesk({ B, M, solid }, F, seated) {
  const lx = 0.3, lz = 0.75;
  const top = seated ? 0.98 : 1.18;
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.3;
    rod(B, M.metal, 0.007, FP(F, lx, 0.3, lz), FP(F, lx + Math.cos(a) * 0.25, 0.01, lz + Math.sin(a) * 0.25), 5);
  }
  rod(B, M.metal, 0.009, FP(F, lx, 0.3, lz), FP(F, lx, top - 0.12, lz), 6);
  const yaw = Math.atan2(-lx, -lz);
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  put(B, M.metal, new THREE.BoxGeometry(0.5, 0.34, 0.012), F, lx, top, lz, -0.42, yaw);
  put(B, imat('sheet'), new THREE.BoxGeometry(0.44, 0.3, 0.002), F, lx + fx * 0.008, top + 0.004, lz + fz * 0.008, -0.42, yaw);
  put(B, M.metal, new THREE.BoxGeometry(0.5, 0.012, 0.05), F, lx + fx * 0.06, top - 0.15, lz + fz * 0.06, 0, yaw);
  const c = framePoint(F, lx, 0, lz);
  solid(0.13, 0.5, 0.13, c.x, F.y + 0.5, c.z);
}

/** Sedia del musicista (violoncello, fisarmonica): seduta imbottita all'altezza `seatTop`. */
function buildChair({ B, M, solid }, F, seatTop) {
  putBox(B, M.walnut, F, 0.46, 0.04, 0.44, 0, seatTop - 0.03, -0.02);
  putBox(B, M.seatRed, F, 0.44, 0.03, 0.4, 0, seatTop + 0.005, -0.02);
  putBox(B, M.walnut, F, 0.44, 0.36, 0.03, 0, seatTop + 0.34, -0.25);
  for (const a of [-1, 1]) {
    putBox(B, M.walnut, F, 0.035, seatTop - 0.05, 0.035, a * 0.2, (seatTop - 0.05) / 2, 0.17);
    putBox(B, M.walnut, F, 0.035, seatTop + 0.5, 0.035, a * 0.2, (seatTop + 0.5) / 2, -0.22);
  }
  const c = framePoint(F, 0, 0, -0.02);
  solid(0.23, 0.45, 0.23, c.x, F.y + 0.45, c.z, F.f);
}

/* =====================================================================
   Gestione degli interni (lezioni)
   ===================================================================== */
export class ArtsStudio {
  constructor(game, interior, kind) {
    this.game = game;
    this.interior = interior;
    this.kind = kind; // 'dance' | 'music'
    this.scene3d = null;
    this.busy = false;
    this.disposed = false;
    this.lessonKind = null; // strumento della lezione in corso (i musicisti NPC non lo scelgono)
    this.crew = kind === 'music' && interior.lab ? new LabCrew(this) : null;
  }

  week() {
    const g = this.game;
    return weekKey(g.day, g.today());
  }

  /** Conteggio settimanale (si azzera ogni lunedì). */
  slot(key) {
    const a = this.game.state.arts;
    const wk = this.week();
    if (!a[key] || a[key].week !== wk) a[key] = { week: wk, n: 0, day: -1 };
    return a[key];
  }

  /* ---------- Danza ---------- */
  danceDesk() {
    const g = this.game;
    const s = this.slot('dance');
    const left = DANCE_PER_WEEK - s.n;
    g.dialogs.show({
      title: 'Scuola di Danza',
      subtitle: `Lezione di danza classica di ${DANCE_SECONDS} secondi con l'insegnante: +1 Aura. Lezioni questa settimana: ${s.n}/${DANCE_PER_WEEK}.`,
      body: left > 0
        ? '<div class="dlg-buttons"><button class="btn-solid" data-act="go">Partecipa alla lezione</button></div>'
        : '<p class="warn">Hai già frequentato 3 lezioni questa settimana. Torna lunedì!</p>',
      handlers: { go: () => { g.dialogs.close(); this.dance(); } },
    });
  }

  async dance() {
    const g = this.game;
    if (this.busy) return;
    const s = this.slot('dance');
    if (s.n >= DANCE_PER_WEEK) return;
    // Multiplayer: tre posti nella sala (al centro e quelli delle due allieve), uno per amico ("dn:<posto>")
    const held = friendSlots(g, 'dn:');
    const spot = [0, 1, 2].find((i) => !held.has(`dn:${i}`));
    if (spot == null) { g.toast('I posti della lezione sono tutti occupati dagli amici: aspetta la prossima.', 2800); return; }
    this.busy = true;
    this.danceSpot = spot;
    g.mpSlot = `dn:${spot}`;
    g.openUi('sport');
    await fadeTo(1, 0.35, '#000');
    const lesson = new DanceLesson(g, this.interior, spot);
    await fadeTo(0, 0.4);
    this.scene3d = lesson;
    const ok = await lesson.play();
    lesson.dispose();
    this.scene3d = null;
    if (this.disposed) return;
    if (ok) {
      s.n++;
      g.state.stats.danceLessons = (g.state.stats.danceLessons || 0) + 1;
      g.state.changeAura(1, 'Lezione di danza', true);
      g.state.changeHappiness(3, 'Lezione di danza');
      audio.confirm();
      g.toast(`Brava/o! Lezione di danza completata: +1 Aura (${s.n}/${DANCE_PER_WEEK} questa settimana).`, 3400);
    }
    this.end();
  }

  /* ---------- Musica ---------- */
  /** Bancone (tutti gli strumenti) o postazione `pre` (solo quello strumento). */
  musicDesk(pre = null) {
    const g = this.game;
    const st = g.state;
    const s = this.slot('music');
    const lab = this.interior.lab;
    // In uso: un musicista NPC o un amico della stanza sta suonando quello strumento ("mu:<strumento>")
    const busy = (k) => !!(lab && lab.busy.has(k)) || !!slotHolder(g, `mu:${k}`);
    const focus = isKind(pre) ? pre : null;
    const busyMsg = '<p class="warn">Un musicista sta suonando questo strumento: aspetta che finisca o scegline un altro.</p>';
    const render = (msg = '') => {
      let body;
      if (s.n >= MUSIC_PER_WEEK) body = '<p class="warn">Hai già fatto 3 lezioni questa settimana. Torna lunedì!</p>';
      else if (s.day === g.day) body = '<p class="warn">Oggi hai già fatto lezione: massimo una al giorno. Torna domani!</p>';
      else if (focus) {
        body = busy(focus)
          ? busyMsg
          : `${g.dialogs.payToggleHtml()}<div class="dlg-buttons"><button class="btn-solid" data-act="rent" data-i="${focus}">Noleggia e suona · ${formatMoney(MUSIC_RENT)}</button></div>`;
      } else {
        body = `${g.dialogs.payToggleHtml()}<div class="instr-grid">${Object.entries(INSTRUMENTS).map(([id, ins]) => {
          const b = busy(id);
          return `<button class="diff-card" data-act="rent" data-i="${id}"${b ? ' disabled' : ''}><b><i class="ico">${ins.icon}</i>${ins.name}</b><span>${b ? 'In uso' : `${formatMoney(MUSIC_RENT)} · ${MUSIC_SECONDS} s`}</span></button>`;
        }).join('')}</div>`;
      }
      g.dialogs.show({
        title: focus ? INSTRUMENTS[focus].name : 'Laboratorio Musicale',
        subtitle: `Noleggia uno strumento per la lezione (${formatMoney(MUSIC_RENT)}): +1 Aura. Lezioni questa settimana: ${s.n}/${MUSIC_PER_WEEK} · massimo 1 al giorno.`,
        body: msg + body,
        wide: !focus,
        handlers: {
          pay: (d) => { g.dialogs.payMethod = d.m; render(); },
          rent: (d) => {
            const kind = d.i;
            if (!isKind(kind) || this.busy) return;
            if (busy(kind)) { render(busyMsg); return; }
            if (s.n >= MUSIC_PER_WEEK || s.day === g.day) { render(); return; }
            if (!st.payWith(MUSIC_RENT, g.dialogs.payMethod)) { render('<p class="warn">Fondi insufficienti.</p>'); return; }
            audio.cash();
            g.dialogs.close();
            this.music(kind);
          },
        },
      });
    };
    render();
  }

  async music(kind) {
    const g = this.game;
    if (this.busy || !isKind(kind)) return;
    const s = this.slot('music');
    const ins = INSTRUMENTS[kind];
    this.busy = true;
    this.lessonKind = kind;
    g.mpSlot = `mu:${kind}`;
    g.openUi('sport');
    await fadeTo(1, 0.35, '#000');
    if (this.disposed) return;
    const lesson = new MusicLesson(g, this.interior, kind);
    await fadeTo(0, 0.4);
    this.scene3d = lesson;
    const ok = await lesson.play();
    lesson.dispose();
    this.scene3d = null;
    this.lessonKind = null;
    if (this.disposed) return;
    // La lezione si conta anche se interrotta: lo strumento è stato noleggiato
    s.n++;
    s.day = g.day;
    g.state.stats.musicLessons = (g.state.stats.musicLessons || 0) + 1;
    g.state.changeAura(1, `Lezione di ${ins.name.toLowerCase()}`, true);
    g.state.changeHappiness(3, 'Lezione di musica');
    audio.confirm();
    g.toast(`${ok ? 'Bravissimo!' : 'Lezione conclusa.'} ${ins.name}: +1 Aura (${s.n}/${MUSIC_PER_WEEK} questa settimana).`, 3400);
    this.end(kind);
  }

  /** Fine lezione: si torna in piedi (danza: al centro; musica: davanti alla postazione, rivolti verso lo strumento). */
  end(kind = null) {
    const g = this.game;
    const p = g.player;
    p.workState = null;
    p.setPose('auto');
    p.setPhysicsEnabled(true);
    if (g.mpSlot && /^(dn|mu):/.test(g.mpSlot)) g.mpSlot = null;
    if (this.kind === 'dance' || !isKind(kind)) {
      // Danza: ognuno torna in piedi davanti al suo posto (al centro o di lato, se ballava con gli amici)
      const dx = [0, -1.2, 1.2][this.danceSpot || 0];
      const sp = this.kind === 'dance' ? this.interior.toWorld(dx, 0, 1.6) : this.interior.toWorld(8.6, 0, 5.9);
      p.setPosition(sp.x, sp.y + 0.05, sp.z, Math.PI);
      g.rig.yaw = 0;
    } else {
      const st = INSTRUMENTS[kind];
      const facing = Math.atan2(st.x - st.at[0], st.z - st.at[1]);
      const sp = this.interior.toWorld(st.at[0], labFloorY(st.at[0], st.at[1]), st.at[1]);
      p.setPosition(sp.x, sp.y + 0.05, sp.z, facing);
      g.rig.yaw = facing - Math.PI;
    }
    g.rig.pitch = 0.25;
    g.cameraOverride = null;
    this.busy = false;
    g.closeUi('sport');
    g.autosaver.saveNow();
  }

  update(dt) {
    if (this.scene3d) this.scene3d.update(dt);
    if (this.crew) this.crew.update(dt);
  }

  /** Dopo la posa del giocatore: lo strumento (archetto, bacchette, mantice) segue le mani dello stesso fotogramma. */
  afterAnimate() {
    if (this.scene3d && this.scene3d.afterAnimate) this.scene3d.afterAnimate();
  }

  dispose() {
    this.disposed = true;
    if (this.scene3d) { this.scene3d.abort(); this.scene3d.dispose(); this.scene3d = null; }
    if (this.crew) { this.crew.dispose(); this.crew = null; }
    this.lessonKind = null;
    if (this.game.mpSlot && /^(dn|mu):/.test(this.game.mpSlot)) this.game.mpSlot = null;
    this.game.cameraOverride = null;
    if (this.busy) { this.busy = false; this.game.closeUi('sport'); }
  }
}

/* =====================================================================
   Lezione di danza: il giocatore balla con l'insegnante e due allieve davanti allo specchio
   ===================================================================== */
class DanceLesson extends SceneBase {
  /** `spot`: 0 al centro (da solo), 1 e 2 i posti delle allieve, presi quando balli con gli amici. */
  constructor(game, interior, spot = 0) {
    super(game, interior);
    const S = interior.danceSpot;
    this.S = S;
    this.spot = spot;
    this.spots = [[S.x, S.z], [S.x - 2, S.z + 0.5], [S.x + 2, S.z + 0.5]];
    const [px, pz] = this.spots[spot];
    game.player.setPhysicsEnabled(false);
    game.player.setPose('stand', this.W(px, 0, pz), Math.PI);
    game.player.workState = 'dance';
    game.player.animator.time = 0;
    game.rig.firstPerson = false;
    const mk = (x, z, shirt) => {
      const a = this.person({ ...randomLook(), sex: 'f', shirt, pants: 0x1d1d22, shoes: 0xf2d6dc, sleeves: 'long', hairStyle: 'bun', cap: null, glasses: null }, x, z, Math.PI);
      a.state = 'dance';
      a.anim.time = 0;
      a.base = Math.PI;
      return a;
    };
    this.dancers = [mk(S.x, S.z - 2.2, 0x1d1d22), mk(S.x - 2, S.z + 0.5, 0xff9ad5), mk(S.x + 2, S.z + 0.5, 0xd9b8ff)];
    this.syncDancers();
    audio.danceMusic(DANCE_SECONDS);
    this.setCamera(this.W(S.x + 4, 2.2, S.z + 4.5), this.W(S.x, 1.1, S.z - 0.5), true);
    this.drawHud();
  }

  /** Le allieve lasciano il posto a te e agli amici che ballano con te (nessuno si sovrappone). */
  syncDancers() {
    const held = friendSlots(this.game, 'dn:');
    for (let i = 1; i <= 2; i++) this.dancers[i].p.visible = i !== this.spot && !held.has(`dn:${i}`);
  }

  drawHud() {
    const k = Math.min(1, this.t / DANCE_SECONDS);
    this.hud(`<div class="sp-title">${tr('Lezione di danza classica')}</div>
      <div class="sp-meter"><span>${tr('Segui l\'insegnante')}</span><i><u style="width:${(k * 100).toFixed(1)}%"></u></i><b>${Math.max(0, DANCE_SECONDS - this.t).toFixed(0)} s</b></div>`, 'dance');
  }

  update(dt) {
    super.update(dt);
    // Piroetta durante il relevé (figura 1 di 8): giro completo
    const time = this.game.player.animator.time;
    const beatLen = 0.62;
    const beat = Math.floor(time / beatLen) % 8;
    const spin = beat === 1 ? ((time % beatLen) / beatLen) * Math.PI * 2 : 0;
    this.game.player.facing = Math.PI + spin;
    for (const a of this.dancers) a.p.rotation.y = a.base + spin;
    const ang = this.t * 0.35;
    const S = this.S;
    this.setCamera(this.W(S.x + Math.sin(ang) * 5, 2.1, S.z + Math.cos(ang) * 5), this.W(S.x, 1.0, S.z - 0.6));
    if ((this.hudT = (this.hudT || 0) + dt) > 0.2) { this.hudT = 0; this.drawHud(); }
    if ((this.mpT = (this.mpT || 0) + dt) > 0.5) { this.mpT = 0; this.syncDancers(); }
    if (this.t >= DANCE_SECONDS) this.finish(true);
  }

  dispose() {
    this.game.player.workState = null;
    super.dispose();
  }
}

/* =====================================================================
   Lezione di musica: 10 s alla postazione dello strumento noleggiato, con la posa, lo strumento in mano e il suo suono
   ===================================================================== */
class MusicLesson extends SceneBase {
  constructor(game, interior, kind) {
    super(game, interior);
    const st = INSTRUMENTS[kind];
    this.kind = kind;
    this.st = st;
    this.lab = interior.lab || null;
    this.closed = false;
    const p = game.player;
    const u = p.mesh.userData;
    p.setPhysicsEnabled(false);
    const floor = stationFloor(st);
    const y = st.seat ? floor + st.seat + 0.02 - u.hipHeight : floor;
    p.setPose('stand', this.W(st.x, y, st.z), st.f);
    p.workState = `play_${kind}`;
    p.animator.time = 0;
    game.rig.firstPerson = false;
    // Mani libere: telefono, attrezzi e valigia si nascondono durante la lezione
    this.hiddenHolds = [u.holdR, u.holdL].filter((o) => o && o.visible);
    for (const o of this.hiddenHolds) o.visible = false;
    this.held = new HeldInstrument(p.mesh, kind);
    this.rest = this.lab ? this.lab.rest[kind] || null : null;
    if (this.rest) this.rest.visible = false;
    if (this.lab) this.lab.busy.add(kind);
    audio.instrument(kind, MUSIC_SECONDS);
    this.view = lessonCam(kind);
    this.placeCamera(true);
    this.drawHud();
  }

  /** Telecamera sulla postazione con un lento movimento laterale. */
  placeCamera(snap = false) {
    const v = this.view;
    const sway = Math.sin(this.t * 0.35) * 0.2;
    const c = Math.cos(sway), s = Math.sin(sway);
    const [cx, cy, cz] = v.cam;
    const F = stationFrame(this.st);
    const a = framePoint(F, cx * c + cz * s, cy, -cx * s + cz * c);
    const b = framePoint(F, v.look[0], v.look[1], v.look[2]);
    this.setCamera(this.W(a.x, a.y, a.z), this.W(b.x, b.y, b.z), snap);
  }

  drawHud() {
    const k = Math.min(1, this.t / MUSIC_SECONDS);
    this.hud(`<div class="sp-title">${this.st.icon} ${tr('Lezione di')} ${tr(this.st.name)}</div>
      <div class="sp-meter"><span>${tr('Ascolta e suona')}</span><i><u style="width:${(k * 100).toFixed(1)}%"></u></i><b>${Math.max(0, MUSIC_SECONDS - this.t).toFixed(0)} s</b></div>`, 'music');
  }

  update(dt) {
    super.update(dt);
    this.placeCamera();
    if ((this.hudT = (this.hudT || 0) + dt) > 0.2) { this.hudT = 0; this.drawHud(); }
    if (this.t >= MUSIC_SECONDS) this.finish(true);
  }

  afterAnimate() {
    if (this.held) this.held.update(this.game.player.animator);
  }

  dispose() {
    if (this.closed) return;
    this.closed = true;
    if (this.held) { this.held.dispose(); this.held = null; }
    for (const o of this.hiddenHolds) o.visible = true;
    if (this.rest) this.rest.visible = true;
    if (this.lab) this.lab.busy.delete(this.kind);
    this.game.player.workState = null;
    audio.stopInstrument();
    super.dispose();
  }
}

/* =====================================================================
   Musicisti NPC: entrano dalla porta degli artisti, raggiungono una postazione libera, suonano 15 s ed escono
   ===================================================================== */
const _v = new THREE.Vector3();
const _r = new THREE.Vector3();

function lerpAngle(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/** Un amico (multiplayer) visibile vicino al punto (x, z) del mondo. */
function remoteNear(game, x, z, r) {
  const rp = game.remotes;
  if (!rp || !rp.avatars || !rp.avatars.size) return false;
  for (const av of rp.avatars.values()) if (av.visible && Math.hypot(av.pos.x - x, av.pos.z - z) < r) return true;
  return false;
}

class LabCrew {
  constructor(studio) {
    this.studio = studio;
    this.game = studio.game;
    this.I = studio.interior;
    this.lab = this.I.lab;
    this.O = this.I.toWorld(0, 0, 0);
    this.list = [];
    this.timer = 2.5 + Math.random() * 2;
    this.paused = false;
    this.lastNow = 0;
  }

  /** Postazione libera: nessuno la usa, il giocatore e gli amici non ci sono sopra. */
  canUse(kind) {
    const st = INSTRUMENTS[kind];
    if (this.lab.busy.has(kind) || this.studio.lessonKind === kind) return false;
    const pl = this.game.player;
    if (pl.bodyInWorld) {
      const f = pl.feet;
      if (Math.hypot(f.x - this.O.x - st.x, f.z - this.O.z - st.z) < 1.2) return false;
    }
    return !remoteNear(this.game, this.O.x + st.x, this.O.z + st.z, 1.0);
  }

  update(dt) {
    // Pausa (o scheda nascosta): il suono già programmato si ferma e riparte per il tempo che resta
    const paused = !!this.game.paused;
    const now = performance.now();
    const resumed = this.lastNow > 0 && now - this.lastNow > 600;
    this.lastNow = now;
    if (paused !== this.paused) {
      this.paused = paused;
      for (const m of this.list) {
        if (paused) m.muteAudio();
        else m.restartAudio();
      }
    } else if (resumed && !paused) for (const m of this.list) m.restartAudio();
    if (paused || dt <= 0) return;
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 7 + Math.random() * 9;
      const max = this.studio.lessonKind ? 1 : NPC_MAX;
      // hold: il professore di Tecnologia Musicale accompagna la classe (nessun nuovo musicista sul percorso)
      if (this.list.length < max && !this.hold) {
        const free = Object.keys(INSTRUMENTS).filter((k) => this.canUse(k));
        if (free.length) this.list.push(new LabMusician(this, free[Math.floor(Math.random() * free.length)]));
      }
    }
    for (const m of this.list) m.update(dt);
    for (let i = this.list.length - 1; i >= 0; i--) {
      if (this.list[i].done) {
        this.list[i].dispose();
        this.list.splice(i, 1);
      }
    }
    // Le porte degli artisti si aprono quando passa un musicista
    for (const door of this.lab.doors) {
      const open = this.list.some((m) => Math.hypot(m.pos.x - door.x, m.pos.z - door.z) < 2.2);
      door.a += ((open ? door.open : 0) - door.a) * (1 - Math.exp(-7 * dt));
      door.pivot.rotation.y = door.a;
    }
  }

  dispose() {
    for (const m of this.list) m.dispose();
    this.list.length = 0;
  }
}

class LabMusician {
  constructor(crew, kind) {
    this.crew = crew;
    this.game = crew.game;
    this.I = crew.I;
    this.lab = crew.lab;
    this.kind = kind;
    this.st = INSTRUMENTS[kind];
    this.p = makePerson({ ...randomLook(), height: 1.62 + Math.random() * 0.24, hands: true }); // dita vere sullo strumento
    this.p.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.I.group.add(this.p);
    this.u = this.p.userData;
    this.anim = new HumanAnimator(this.p);
    const D = DOORS[this.st.door];
    this.path = [D.spawn, D.e, D.c, ...this.st.via, this.st.ap];
    this.back = null;
    this.pos = new THREE.Vector3(D.spawn[0], 0, D.spawn[1]);
    this.from = new THREE.Vector3();
    this.fromFacing = 0;
    this.facing = Math.atan2(D.e[0] - D.spawn[0], D.e[1] - D.spawn[1]);
    this.phase = 'in';
    this.seg = 1;
    this.t = 0;
    this.wait = 0;
    this.speed = 0;
    this.held = null;
    this.hidRest = false;
    this.bus = null;
    this.audioT = 0;
    this.playLeft = 0;
    this.done = false;
    this.last = null;
    this.lab.busy.add(kind);
    this.holdsBusy = true;
    // Corpo cinematico (gambe e busto): spinge il giocatore, non tocca il resto
    this.body = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC });
    this.body.addShape(new CANNON.Sphere(0.28), new CANNON.Vec3(0, 0.3, 0));
    this.body.addShape(new CANNON.Sphere(0.28), new CANNON.Vec3(0, 1.25, 0));
    this.body.collisionFilterGroup = GROUPS.NPC;
    this.body.collisionFilterMask = GROUPS.PLAYER;
    this.I.physics.addBody(this.body);
    this.place(0);
  }

  /** Piedi del musicista alla postazione (seduto: il bacino sulla seduta). */
  stationRoot(out) {
    const st = this.st;
    out.set(st.x, stationFloor(st), st.z);
    if (st.seat) out.y += st.seat + 0.02 - this.u.hipHeight;
    return out;
  }

  /** Giocatore libero (non seduto, non in lezione) in coordinate del laboratorio, oppure null. */
  playerLab() {
    const pl = this.game.player;
    if (!pl.bodyInWorld) return null;
    const f = pl.feet;
    return { x: f.x - this.crew.O.x, z: f.z - this.crew.O.z };
  }

  /** Qualcuno subito davanti nella direzione di marcia: il giocatore o un altro musicista che cammina. */
  blockedAhead(dx, dz) {
    const ahead = (x, z, r) => {
      const rx = x - this.pos.x, rz = z - this.pos.z;
      const d = Math.hypot(rx, rz);
      return d < r && rx * dx + rz * dz > 0.15 * d;
    };
    const p = this.playerLab();
    if (p && ahead(p.x, p.z, 0.8)) return true;
    for (const m of this.crew.list) {
      if (m !== this && (m.phase === 'in' || m.phase === 'out' || m.phase === 'wait') && ahead(m.pos.x, m.pos.z, 0.75)) return true;
    }
    return false;
  }

  stationTaken() {
    const st = this.st;
    const p = this.playerLab();
    if (p && Math.hypot(p.x - st.x, p.z - st.z) < 0.9) return true;
    return remoteNear(this.game, this.crew.O.x + st.x, this.crew.O.z + st.z, 0.9);
  }

  turnTo(angle, dt, rate) {
    this.facing = lerpAngle(this.facing, angle, 1 - Math.exp(-rate * dt));
  }

  /** Cammina verso il prossimo punto del percorso; true all'arrivo in fondo. Se il giocatore sbarra la strada aspetta un poco. */
  walk(dt, path) {
    const tg = path[this.seg];
    const dx = tg[0] - this.pos.x, dz = tg[1] - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > 1e-4 && this.blockedAhead(dx / d, dz / d)) {
      this.wait += dt;
      if (this.wait < 2.5) {
        this.speed = 0;
        return false;
      }
    } else this.wait = 0;
    this.speed = WALK;
    if (d > 1e-4) this.turnTo(Math.atan2(dx, dz), dt, 9);
    const step = WALK * dt;
    if (d <= step) {
      this.pos.x = tg[0];
      this.pos.z = tg[1];
      this.seg++;
      return this.seg >= path.length;
    }
    this.pos.x += (dx / d) * step;
    this.pos.z += (dz / d) * step;
    return false;
  }

  update(dt) {
    this.t += dt;
    const st = this.st;
    const play = `play_${this.kind}`;
    let state = 'auto';
    let walking = false;
    switch (this.phase) {
      case 'in':
        walking = true;
        if (this.walk(dt, this.path)) {
          this.phase = 'wait';
          this.t = 0;
          this.speed = 0;
        }
        break;
      case 'wait':
        // Al punto d'avvicinamento: si siede appena la postazione è libera (dopo 4 s rinuncia ed esce)
        walking = true;
        this.speed = 0;
        this.turnTo(Math.atan2(st.x - this.pos.x, st.z - this.pos.z), dt, 6);
        if (!this.stationTaken()) {
          this.phase = 'settle';
          this.t = 0;
          this.from.copy(this.pos);
          this.fromFacing = this.facing;
        } else if (this.t > 4) this.leave();
        break;
      case 'settle': {
        const k = Math.min(1, this.t / SETTLE);
        const e = k * k * (3 - 2 * k);
        this.pos.lerpVectors(this.from, this.stationRoot(_v), e);
        this.facing = lerpAngle(this.fromFacing, st.f, e);
        state = play;
        if (k >= 0.5 && !this.held) this.takeInstrument();
        if (k >= 1) this.startPlaying();
        break;
      }
      case 'play':
        state = play;
        this.playLeft -= dt;
        if ((this.audioT -= dt) <= 0) {
          this.audioT = 0.1;
          this.updateAudio();
        }
        // Fine dei 15 s (o un amico vuole suonare proprio qui)
        if (this.playLeft <= 0 || remoteNear(this.game, this.crew.O.x + st.x, this.crew.O.z + st.z, 0.6)) this.stopPlaying();
        break;
      case 'rise': {
        const k = Math.min(1, this.t / RISE);
        const e = k * k * (3 - 2 * k);
        this.pos.lerpVectors(this.stationRoot(_v), this.from, e);
        state = k < 0.45 ? play : 'auto';
        if (k >= 0.45 && this.held) this.putBack();
        if (k >= 1) this.leave();
        break;
      }
      default:
        walking = true;
        if (this.walk(dt, this.back)) this.done = true;
    }
    if (walking) this.pos.y += (labFloorY(this.pos.x, this.pos.z) - this.pos.y) * (1 - Math.exp(-14 * dt));
    this.anim.update(dt, { speed: walking ? this.speed : 0, grounded: true, state });
    if (this.held) this.held.update(this.anim);
    this.place(dt);
  }

  takeInstrument() {
    this.held = new HeldInstrument(this.p, this.kind);
    const rest = this.lab.rest[this.kind];
    if (rest && rest.visible) {
      rest.visible = false;
      this.hidRest = true;
    }
  }

  putBack() {
    if (this.held) {
      this.held.dispose();
      this.held = null;
    }
    const rest = this.lab.rest[this.kind];
    if (rest && this.hidRest) rest.visible = true;
    this.hidRest = false;
  }

  startPlaying() {
    this.phase = 'play';
    this.t = 0;
    this.playLeft = NPC_PLAY_SECONDS;
    this.anim.time = 0;
    this.startAudio(NPC_PLAY_SECONDS);
  }

  startAudio(seconds) {
    this.bus = audio.musicianBus();
    if (!this.bus) return;
    audio.instrument(this.kind, seconds, this.bus);
    this.audioT = 0.1;
    this.updateAudio();
  }

  stopPlaying() {
    this.muteAudio();
    this.phase = 'rise';
    this.t = 0;
  }

  muteAudio() {
    if (this.bus) {
      audio.releaseBus(this.bus);
      this.bus = null;
    }
  }

  /** Dopo una pausa il brano riparte (con la posa a tempo) per i secondi che restano. */
  restartAudio() {
    this.muteAudio();
    if (this.phase === 'play' && this.playLeft > 0.8) {
      this.anim.time = 0;
      this.startAudio(this.playLeft);
    }
  }

  /** Volume secondo la distanza dalla telecamera (più basso durante la lezione del giocatore) e posizione stereo. */
  updateAudio() {
    if (!this.bus) return;
    const cam = this.game.camera;
    const O = this.crew.O;
    _v.set(O.x + this.pos.x, O.y + this.pos.y + 1.1, O.z + this.pos.z);
    const d = cam.position.distanceTo(_v);
    let gain = Math.min(1, 1.8 / Math.max(1.8, d));
    if (this.crew.studio.lessonKind) gain *= 0.18;
    _v.sub(cam.position).normalize();
    _r.set(1, 0, 0).applyQuaternion(cam.quaternion);
    audio.setBusGain(this.bus, gain, THREE.MathUtils.clamp(_v.dot(_r), -1, 1) * 0.75);
  }

  /** Riparte verso la porta (la postazione torna libera). */
  leave() {
    if (this.holdsBusy) {
      this.lab.busy.delete(this.kind);
      this.holdsBusy = false;
    }
    this.back = this.path.slice().reverse();
    this.seg = 1;
    this.phase = 'out';
    this.t = 0;
    this.wait = 0;
  }

  /** Mesh e corpo cinematico nello stesso punto (velocità dal movimento: spinge chi urta). */
  place(dt) {
    this.p.position.copy(this.pos);
    this.p.rotation.y = this.facing;
    const O = this.crew.O, b = this.body;
    const x = O.x + this.pos.x, y = O.y + this.pos.y, z = O.z + this.pos.z;
    if (dt > 0 && this.last) b.velocity.set((x - this.last.x) / dt, 0, (z - this.last.z) / dt);
    else b.velocity.set(0, 0, 0);
    if (!this.last) this.last = { x, z };
    this.last.x = x;
    this.last.z = z;
    b.position.set(x, y, z);
    b.aabbNeedsUpdate = true;
  }

  dispose() {
    this.muteAudio();
    this.putBack();
    if (this.holdsBusy) {
      this.lab.busy.delete(this.kind);
      this.holdsBusy = false;
    }
    this.I.physics.removeBody(this.body);
    this.I.group.remove(this.p);
    disposeObject3D(this.p);
  }
}
