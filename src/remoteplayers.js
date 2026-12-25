// Multiplayer: gli amici nella stessa città. Avatar animati (fermo, camminata, corsa, salto, preghiera…), veicoli condivisi
// (ruote che girano, piega, impennata, stoppie, fari e abbaglianti, clacson e motore), targhetta «Nome • Aura Lv. N»,
// fumetti della chat e puntini sulla minimappa. Ogni pacchetto (15 Hz fino a 8 giocatori, 12 Hz fino a 14, 10 Hz fino a 20)
// entra in un buffer: si mostra lo stato di 150-220 ms fa (multiplayer.interpDelay), interpolato (lerp/slerp) a ogni
// fotogramma. Le mesh hanno corpi Cannon-es cinematici nello stesso punto (urti con gli amici). Anche i taxi chiamati dagli
// amici (`tx`), con i passeggeri seduti ognuno al suo posto (`tr`), e lo stato di gare e posti condivisi (`sg`, `sl`).
// Gli amici lontani (oltre FAR_ANIM m) aggiornano l'animazione 10 volte al secondo: con 20 giocatori resta tutto fluido.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { makePerson, makeHeldItem, makeHelmet, HumanAnimator } from './characters.js';
import { lookFromOutfit, isShown, PLAYER_RADIUS } from './player.js';
import { holdItem, releaseHeld, placeLuggage, friendMeal, isFoodKind } from './meal.js';
import { hasHandFood } from './handfood.js';
import { friendWallet, dropFriendWallet } from './wallet.js';
import { storeState, cleanStore, blendStore, stoopOf, friendHands, friendCase, friendDrawers } from './storage.js';
import { Vehicle, DEFAULT_TUNE } from './vehicle.js';
import { VEHICLE_MODELS, HELMETS, RACE_HELMET } from './items.js';
import { plateFor } from './licenses.js';
import { GROUPS } from './playerstate.js';
import { audio } from './audio.js';
import { tr, getLanguage } from './i18n.js';
import { onSettingsChange } from './settings.js';
import { disposeObject3D } from './ui.js';
import { HeldInstrument, isMusicKind } from './instruments.js';
import { multiplayer, MP_PARKED_MAX } from './multiplayer.js';
import { passengerSeats, cleanPs, seatPerson } from './passenger.js';
import { cleanSlot, cleanSport, cleanRide, cleanTaxi } from './slots.js';
import { dressTaxi, animateTaxiDriver } from './taxi.js';
import { putSlip, dropSlip } from './slip.js';

const EXTRAP_MAX = 200; // ms di estrapolazione se un pacchetto tarda
const SNAP_DIST = 15; // salto più lungo (teletrasporto, ospedale, prigione): niente interpolazione
const LABEL_RANGE = 90;
const BUBBLE_MS = 6000;
const ENGINE_RANGE = 40;
const HORN_RANGE = 90;
const PARKED_EVERY = 5; // s: la lista dei mezzi parcheggiati si ripete (la riceve anche chi entra dopo)
const PROFILE_EVERY = 1; // s
const FAR_ANIM = 70; // m: oltre, l'animazione degli amici si aggiorna a 10 Hz
const FAR_ANIM_DT = 0.1;
const TAXI_STALE_MS = 2500; // taxi di un amico senza aggiornamenti: sparisce
/** Colore di ogni giocatore (targhetta, chat, minimappa): l'host è oro, gli ospiti seguono l'ordine di arrivo (fino a 20). */
export const MP_COLORS = ['#f0b43c', '#4fd1c5', '#b794f4', '#68d391', '#fc8181', '#63b3ed', '#f6e05e', '#ed64a6', '#f6ad55', '#a3e635',
  '#22d3ee', '#818cf8', '#fb7185', '#34d399', '#c084fc', '#fdba74', '#5eead4', '#e879f9', '#93c5fd', '#d9f99d'];

// Stati dell'animatore ammessi dalla rete (più 'play_<strumento>' delle lezioni di musica)
const ANIM_STATES = new Set(['auto', 'sit', 'lie', 'ride', 'drive', 'stow', 'under', 'tinker', 'hood', 'give', 'pray', 'jump', 'phone', 'aim',
  'smoke', 'cheer', 'trophy', 'clap', 'shoot', 'dance', 'shield', 'startle', 'agony', 'type', 'tumble', 'sprawl', 'rise', 'stoop']);
const HELD_KINDS = new Set(['cigarette', 'phone', 'screwdriver', 'knife', 'bat', 'pistol', 'chainsaw', 'keys', 'wrench', 'cash', 'flashlight', 'hotelkey', 'ticket', 'boarding', 'passport', 'policy', 'cert', 'plate', 'fine', 'visit']);
/** Oggetto in mano ricevuto dalla rete: uno di quelli noti, una tessera o i contanti del portafoglio, o un cibo di handfood.js ('hf:<id>'). */
const cleanHeld = (k) => (HELD_KINDS.has(k) || (typeof k === 'string' && /^(card:(id|license|health|bank)|cash:\d{1,6})$/.test(k)) || (isFoodKind(k) && /^hf:[a-z0-9_]{1,24}$/.test(k) && hasHandFood(k.slice(3))) ? k : null);
/** Pasto in corso: [boccone, fase del gesto (−1 = fermo, 0 → 1)]. */
const cleanMeal = (m) => (Array.isArray(m) && Number.isInteger(m[0]) && m[0] >= 0 && m[0] < 40 && num(m[1], 1) != null ? [m[0], m[1]] : null);
const POSE_FROM = { a: 'auto', s: 'sit', l: 'lie', t: 'stand' };
const POSE_TO = { auto: 'a', sit: 's', lie: 'l', stand: 't' };

const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const num = (v, lim) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= lim ? v : null);
const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const colorInt = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? (v >>> 0) & 0xffffff : d);
const safeUid = (v) => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v) ? v : null);
const nowMs = () => performance.now();

export function colorFor(id) {
  if (id === 'h') return MP_COLORS[0];
  const n = parseInt(String(id).replace(/\D/g, ''), 10);
  return MP_COLORS[1 + ((Number.isFinite(n) && n > 0 ? n : 1) - 1) % (MP_COLORS.length - 1)];
}

function lerpAngle(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/* ---------- Pacchetti ricevuti: solo campi noti e valori sensati ---------- */
function cleanTune(t) {
  const o = t && typeof t === 'object' ? t : {};
  return {
    ...DEFAULT_TUNE,
    rims: o.rims == null ? null : colorInt(o.rims, null),
    lowered: !!o.lowered,
    neon: o.neon == null ? null : colorInt(o.neon, null),
    tint: !!o.tint,
  };
}

/** Parte visibile del tuning (vernice a parte): cerchi, assetto, neon, vetri oscurati. */
function tuneVisual(t) {
  const o = t || {};
  return { rims: o.rims ?? null, lowered: !!o.lowered, neon: o.neon ?? null, tint: !!o.tint };
}

function cleanVehicle(v) {
  if (!v || typeof v !== 'object' || typeof v.m !== 'string' || !Object.prototype.hasOwnProperty.call(VEHICLE_MODELS, v.m)) return null;
  const u = safeUid(v.u);
  if (!u) return null;
  const def = VEHICLE_MODELS[v.m];
  const o = Array.isArray(v.o) && num(v.o[0], 9000) != null && num(v.o[1], 9000) != null ? [v.o[0], v.o[1]] : null;
  return {
    u, m: v.m, c: colorInt(v.c, def.colors ? def.colors[0] : 0x888888),
    sp: clamp(num(v.sp, 500) ?? 0, -60, 150),
    st: clamp(num(v.st, 10) ?? 0, -1, 1),
    ln: clamp(num(v.ln, 10) ?? 0, -1.2, 1.2),
    wh: clamp(num(v.wh, 10) ?? 0, 0, 1.6),
    so: clamp(num(v.so, 10) ?? 0, 0, 1.2),
    li: clamp(Math.round(num(v.li, 10) ?? 0), 0, 5),
    hp: clamp(num(v.hp, 1000) ?? 100, 0, 100),
    fa: !!v.fa,
    tu: cleanTune(v.tu),
    ac: v.ac == null ? null : colorInt(v.ac, null),
    n: v.n == null ? null : clamp(Math.round(num(v.n, 1000) ?? 0), 0, 99),
    o,
    // Frecce (0, −1, 1, 2 = quattro frecce) e spinta con il piede sul monopattino
    bl: v.bl === -1 || v.bl === 1 || v.bl === 2 ? v.bl : 0,
    // Freno a mano tirato e gomme che strisciano (0..1): ruote posteriori ferme e fumo
    hb: clamp(num(v.hb, 10) ?? 0, 0, 1),
    sk: clamp(num(v.sk, 10) ?? 0, 0, 1),
    bu: clamp(num(v.bu, 10) ?? 0, 0, 1),
    kk: v.kk ? 1 : 0,
    np: v.np ? 1 : 0, // niente passeggeri (mezzo da gara o d'esame)
    nt: v.nt ? 1 : 0, // senza targa montata
  };
}

function cleanState(s) {
  if (!s || typeof s !== 'object') return null;
  const w = typeof s.w === 'string' && s.w.length <= 48 ? s.w : '';
  const a = typeof s.a === 'string' && s.a.length <= 64 ? s.a : 'x';
  const x = num(s.x, 9000), y = num(s.y, 600), z = num(s.z, 9000);
  // Posto occupato, gara in corso e taxi chiamato arrivano anche quando l'amico è nascosto (in vasca, nel taxi…)
  const sl = cleanSlot(s.sl), sg = cleanSport(s.sg), tx = cleanTaxi(s.tx);
  if (s.hid || x == null || y == null || z == null) return { w, a, hid: true, sl, sg, tx };
  const an = typeof s.an === 'string' ? s.an : 'auto';
  return {
    w, a, hid: false, x, y, z,
    f: num(s.f, 1000) ?? 0,
    an: ANIM_STATES.has(an) || (/^play_[a-z]{2,16}$/.test(an) && isMusicKind(an.slice(5))) ? an : 'auto',
    sp: clamp(num(s.sp, 100) ?? 0, 0, 12),
    g: s.g !== 0,
    ef: cleanMeal(s.ef),
    wl: s.wl === 1, // portafoglio aperto tra le mani
    of: clamp(num(s.of, 2) ?? 0, 0, 1), // braccio che porge i contanti
    po: POSE_FROM[s.po] || 'auto',
    hk: cleanHeld(s.hk),
    hl: typeof s.hl === 'string' && (Object.prototype.hasOwnProperty.call(HELMETS, s.hl) || s.hl === 'casco_gara') ? s.hl : null,
    ph: s.ph === 1, // telefono in mano alla guida
    lg: s.lg === 1, // bagaglio a mano nella sinistra
    ...cleanStore(s), // chino sulla valigia aperta o su un cassetto (sq, sh, sc, sd)
    // Sguardo (testa che segue la visuale dell'amico), già filtrato da chi lo invia
    hy: clamp(num(s.hy, 10) ?? 0, -1.3, 1.3),
    hx: clamp(num(s.hx, 10) ?? 0, -0.6, 0.6),
    // Sdraiato: inclinazione del corpo (caduta, letto), a pancia in giù e avanzamento della rialzata
    lp: s.lp == null ? null : clamp(num(s.lp, 10) ?? -Math.PI / 2, -1.6, 1.6),
    pn: s.pn === 1 ? 1 : 0,
    rk: clamp(num(s.rk, 10) ?? 0, 0, 1),
    v: cleanVehicle(s.v),
    ps: s.v ? null : cleanPs(s.ps), // passeggero sul mezzo di un amico: { d: guidatore, u: mezzo, s: posto }
    tr: s.v ? null : cleanRide(s.tr), // seduto in un taxi: { d: chi l'ha chiamato, s: posto }
    sl, sg, tx,
  };
}

function cleanParked(p) {
  const v = cleanVehicle(p);
  if (!v) return null;
  const x = num(p.x, 9000), y = num(p.y, 600), z = num(p.z, 9000);
  if (x == null || y == null || z == null) return null;
  return { ...v, x, y, z, h: num(p.h, 100) ?? 0, mu: p.mu === 1 || p.mu === -1 ? p.mu : 0 }; // mu = multa sul veicolo (lato)
}

/** Pacchetto del buffer già ripulito (una volta sola). */
function cleaned(entry) {
  if (entry.c === undefined) entry.c = cleanState(entry.s);
  return entry.c;
}

/** Taxi e gara dell'amico interpolati anche quando lui è nascosto (seduto nel taxi, in vasca). */
function blendExtras(s, A, B, k) {
  const ta = A.tx, tb = B.tx;
  if (ta && tb && Math.hypot(tb.x - ta.x, tb.z - ta.z) < SNAP_DIST * 2) {
    s.tx = { ...(k < 0.5 ? ta : tb), x: lerp(ta.x, tb.x, k), y: lerp(ta.y, tb.y, k), z: lerp(ta.z, tb.z, k), h: lerpAngle(ta.h, tb.h, k), sp: lerp(ta.sp, tb.sp, k), st: lerp(ta.st, tb.st, k) };
  }
  const ga = A.sg, gb = B.sg;
  if (ga && gb && ga.k === gb.k) {
    if (ga.k === 'sw' && ga.l === gb.l && Math.abs(gb.p - ga.p) < 8) s.sg = { ...(k < 0.5 ? ga : gb), p: lerp(ga.p, gb.p, k) };
    else if (ga.k === 'tn') s.sg = { ...(k < 0.5 ? ga : gb), x: lerp(ga.x, gb.x, k), z: lerp(ga.z, gb.z, k) };
  }
  return s;
}

function blend(A, B, k) {
  if (!A || !B) return B || A;
  if (A.hid || B.hid || A.w !== B.w || A.a !== B.a || Math.hypot(B.x - A.x, B.z - A.z) > SNAP_DIST) {
    const pick = k < 0.5 ? A : B;
    return A.w === B.w && A.a === B.a ? blendExtras({ ...pick }, A, B, k) : pick;
  }
  const base = k < 0.5 ? A : B;
  const s = { ...base, x: lerp(A.x, B.x, k), y: lerp(A.y, B.y, k), z: lerp(A.z, B.z, k), f: lerpAngle(A.f, B.f, k), sp: lerp(A.sp, B.sp, k) };
  // Caduta dell'amico: inclinazione e rialzata senza scatti
  if (A.lp != null && B.lp != null) { s.lp = lerp(A.lp, B.lp, k); s.rk = lerp(A.rk, B.rk, k); }
  blendStore(s, A, B, k);
  if (A.v && B.v && A.v.u === B.v.u) {
    s.v = {
      ...base.v, sp: lerp(A.v.sp, B.v.sp, k), st: lerp(A.v.st, B.v.st, k), ln: lerp(A.v.ln, B.v.ln, k),
      wh: lerp(A.v.wh, B.v.wh, k), so: lerp(A.v.so, B.v.so, k),
    };
  }
  return blendExtras(s, A, B, k);
}

function extrapolate(A, B, ta, tb, ahead) {
  if (!A || !B || A.hid || B.hid || A.w !== B.w || A.a !== B.a || ahead <= 0 || tb <= ta) return B;
  const dx = B.x - A.x, dz = B.z - A.z;
  if (Math.hypot(dx, dz) > SNAP_DIST) return B;
  const k = ahead / (tb - ta);
  return { ...B, x: B.x + dx * k, y: B.y + (B.y - A.y) * k, z: B.z + dz * k };
}

/** Stato interpolato di un amico all'istante renderT (ms, orologio locale). */
function sampleAt(rec, renderT) {
  const buf = rec.buffer;
  if (!buf.length) return null;
  while (buf.length > 2 && buf[1].t <= renderT) buf.shift();
  const A = cleaned(buf[0]);
  if (buf.length === 1 || renderT <= buf[0].t) return A;
  const B = cleaned(buf[1]);
  if (renderT >= buf[1].t) return extrapolate(A, B, buf[0].t, buf[1].t, Math.min(renderT - buf[1].t, EXTRAP_MAX));
  return blend(A, B, (renderT - buf[0].t) / (buf[1].t - buf[0].t));
}

/* ---------- Targhette e fumetti: sprite con testo disegnato su canvas ---------- */
function makeTextSprite(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
  sprite.center.set(0.5, 0); // ancorato in basso, sopra la testa
  sprite.renderOrder = 998;
  sprite.visible = false;
  sprite.frustumCulled = false;
  return { canvas, ctx: canvas.getContext('2d'), tex, sprite, aspect: w / h };
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function wrapLines(g, text, maxW, maxLines) {
  const words = text.split(' ');
  const lines = [];
  let cur = '';
  for (const wd of words) {
    const next = cur ? `${cur} ${wd}` : wd;
    if (g.measureText(next).width <= maxW || !cur) cur = next;
    else { lines.push(cur); cur = wd; }
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  // Parole lunghissime o testo che avanza: si taglia con i puntini
  return lines.slice(0, maxLines).map((l, i, arr) => {
    let s = l;
    const last = i === arr.length - 1 && lines.join(' ').length < text.length;
    if (last) s += '…';
    while (g.measureText(s).width > maxW && s.length > 2) s = `${s.slice(0, -2)}…`;
    return s;
  });
}

/* =====================================================================
   Avatar di un amico
   ===================================================================== */
class RemoteAvatar {
  constructor(rp, rec) {
    this.rp = rp;
    this.id = rec.id;
    this.color = colorFor(rec.id);
    this.name = rec.name;
    this.lvl = rec.lvl;
    this.host = !!rec.host;
    this.lookKey = null;
    this.mesh = null;
    this.anim = null;
    this.held = null;
    this.helmet = null;
    this.instr = null; // strumento del laboratorio musicale in mano (HeldInstrument)
    this.instrKind = null;
    this.height = 1.76;
    this.carKey = null; // mezzo guidato in questo momento
    this.seatV = null; // mezzo su cui siede come passeggero (di un altro amico o tuo)
    this.seatNo = 0; // posto (1-3) sul mezzo
    this.visible = false;
    this.sample = null; // ultimo stato interpolato (gare, posti, taxi)
    this.camDist = 0; // distanza dalla camera (animazione a frequenza ridotta da lontano)
    this.animAcc = 0;
    this.horn = null; // clacson che sta suonando ('car' | 'moto' | 'scooter' | 'bike')
    this.pos = new THREE.Vector3(0, -500, 0);
    this.obstacle = { body: { position: this.pos }, spec: { len: 0.8 } }; // per il traffico (si ferma davanti)
    this.lastTarget = null;
    this._anchor = new THREE.Vector3();
    this._seat = new THREE.Vector3();
    // Corpo cinematico (a piedi): il giocatore non attraversa gli amici, le auto li urtano
    this.body = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, allowSleep: false });
    this.body.addShape(new CANNON.Sphere(PLAYER_RADIUS));
    this.body.collisionFilterGroup = GROUPS.NPC;
    this.body.collisionFilterMask = GROUPS.PLAYER | GROUPS.VEHICLE;
    this.bodyInWorld = false;
    this.label = makeTextSprite(512, 112);
    this.bubble = makeTextSprite(512, 224);
    this.bubbleUntil = 0;
    rp.scene.add(this.label.sprite, this.bubble.sprite);
    this.buildMesh(rec.look);
    this.drawLabel();
  }

  /** Modello umano dall'aspetto ricevuto (sesso, altezza, pelle, capelli, barba, vestiti, tuta da meccanico). */
  buildMesh(look) {
    const key = JSON.stringify(look || null);
    if (this.mesh && key === this.lookKey) return;
    this.lookKey = key;
    const l = look || { c: { height: 1.76, sex: 'm', skin: 0xd29f78, hair: 0x2e1f15, hairStyle: null, beard: false }, o: {}, u: null };
    const opts = lookFromOutfit(l.c, l.o || {}, l.u || null);
    const mesh = makePerson(opts);
    mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    mesh.userData.mpAvatar = true; // seduto su un mezzo: non si libera con il mezzo (Vehicle.dispose)
    const old = this.mesh;
    if (old) {
      mesh.position.copy(old.position);
      mesh.quaternion.copy(old.quaternion);
      mesh.visible = old.visible;
      (old.parent || this.rp.scene).add(mesh);
      if (old.parent) old.parent.remove(old);
      disposeObject3D(old);
    } else {
      mesh.visible = false;
      this.rp.scene.add(mesh);
    }
    dropFriendWallet(this); // era tra le mani del vecchio modello
    this.mesh = mesh;
    this.anim = new HumanAnimator(mesh);
    this.height = opts.height || 1.76;
    const held = this.held, helmet = this.helmet, bag = this.luggage;
    this.held = this.helmet = undefined; // forza il ridisegno sul nuovo modello
    this.heldItem = this.luggageMesh = null; // erano sul modello appena liberato
    this.luggage = this.luggageDown = false;
    this.setHeld(held || null);
    this.setLuggage(bag);
    this.setHelmet(helmet || null);
    const ik = this.instrKind;
    this.instr = null; // il vecchio era sul modello appena liberato
    this.instrKind = null;
    this.setInstrument(ik);
  }

  /** Strumento del laboratorio musicale (stato 'play_<strumento>') sul modello attuale; null = nessuno. */
  setInstrument(kind) {
    if (this.instrKind === kind) return;
    if (this.instr) { this.instr.dispose(); this.instr = null; }
    this.instrKind = kind;
    if (kind) this.instr = new HeldInstrument(this.mesh, kind);
  }

  refreshProfile(rec) {
    this.buildMesh(rec.look);
    if (rec.name !== this.name || rec.lvl !== this.lvl || !!rec.host !== this.host) {
      this.name = rec.name;
      this.lvl = rec.lvl;
      this.host = !!rec.host;
      this.drawLabel();
    }
  }

  /** Oggetto in mano all'amico: nella destra come per il giocatore (in sella il telefono va nella sinistra). */
  setHeld(kind, ride = false) {
    ride = !!ride && kind === 'phone';
    if (this.held === kind && !!this.heldRide === ride) return;
    releaseHeld(this.heldItem, this.anim);
    this.heldItem = kind ? holdItem(this.mesh, this.anim, kind, ride) : null;
    this.held = kind;
    this.heldRide = ride;
    this.meal = null;
  }

  /** Regia del cibo che l'amico ha in mano (handfood.js) oppure null. */
  get heldRig() { return this.heldItem ? this.heldItem.rig : null; }

  /** Bagaglio a mano dell'amico (mano sinistra, o a terra mentre mangia con due mani), visibile solo a piedi. */
  setLuggage(on, down = false) {
    on = !!on;
    if (!!this.luggage !== on) {
      this.luggage = on;
      this.luggageDown = null;
      this.anim.grasp.R = null;
      if (this.luggageMesh) { this.luggageMesh.removeFromParent(); disposeObject3D(this.luggageMesh); this.luggageMesh = null; }
      if (on) this.luggageMesh = makeHeldItem('suitcase');
    }
    if (on && this.luggageDown !== !!down) {
      this.luggageDown = !!down;
      placeLuggage(this.mesh, this.anim, this.luggageMesh, this.luggageDown);
    }
  }

  setHelmet(id) {
    if (this.helmet === id) return;
    const head = this.mesh.userData.head;
    const old = head.getObjectByName('helmet');
    if (old) { head.remove(old); disposeObject3D(old); }
    this.helmet = id;
    const h = id ? HELMETS[id] || (id === 'casco_gara' ? RACE_HELMET : null) : null;
    if (h) head.add(makeHelmet(h.type, h.color, h.accent));
  }

  /** Targhetta: «★ Nome • Aura Lv. 12» (stella per l'host), con il colore del giocatore. */
  drawLabel() {
    const { ctx: g, canvas, tex } = this.label;
    const W = canvas.width, H = canvas.height;
    g.clearRect(0, 0, W, H);
    const name = `${this.host ? '★ ' : ''}${this.name}`;
    const lvl = ` • ${tr(`Aura Lv. ${this.lvl}`)}`;
    let size = 44;
    const font = (s) => `600 ${s}px Inter, "Segoe UI", sans-serif`;
    g.font = font(size);
    while (size > 22 && g.measureText(name + lvl).width > W - 70) { size -= 2; g.font = font(size); }
    const wName = g.measureText(name).width, wLvl = g.measureText(lvl).width;
    const boxW = Math.min(W - 8, wName + wLvl + 52);
    const x0 = (W - boxW) / 2;
    g.fillStyle = 'rgba(12,14,18,0.62)';
    roundRect(g, x0, 18, boxW, H - 30, 22);
    g.fill();
    g.fillStyle = this.color;
    roundRect(g, x0 + 10, 30, 8, H - 54, 4);
    g.fill();
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    const tx = x0 + 30, ty = 18 + (H - 30) / 2 + 1;
    g.lineWidth = 5;
    g.strokeStyle = 'rgba(0,0,0,0.55)';
    g.strokeText(name, tx, ty);
    g.fillStyle = '#ffffff';
    g.fillText(name, tx, ty);
    g.strokeText(lvl, tx + wName, ty);
    g.fillStyle = '#f0c766';
    g.fillText(lvl, tx + wName, ty);
    tex.needsUpdate = true;
  }

  /** Fumetto della chat sopra la testa per qualche secondo. */
  say(text) {
    const { ctx: g, canvas, tex } = this.bubble;
    const W = canvas.width, H = canvas.height;
    g.clearRect(0, 0, W, H);
    g.font = '500 34px Inter, "Segoe UI", sans-serif';
    const lines = wrapLines(g, String(text), W - 64, 3);
    const lh = 42;
    const boxH = lines.length * lh + 30;
    const boxW = Math.min(W - 8, Math.max(...lines.map((l) => g.measureText(l).width)) + 48);
    const x0 = (W - boxW) / 2, y0 = H - boxH - 22;
    g.fillStyle = 'rgba(255,255,255,0.94)';
    roundRect(g, x0, y0, boxW, boxH, 20);
    g.fill();
    // Codina del fumetto
    g.beginPath();
    g.moveTo(W / 2 - 14, y0 + boxH - 1);
    g.lineTo(W / 2, H - 4);
    g.lineTo(W / 2 + 14, y0 + boxH - 1);
    g.closePath();
    g.fill();
    g.strokeStyle = this.color;
    g.lineWidth = 4;
    roundRect(g, x0, y0, boxW, boxH, 20);
    g.stroke();
    g.fillStyle = '#16181c';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    lines.forEach((l, i) => g.fillText(l, W / 2, y0 + 15 + lh / 2 + i * lh));
    tex.needsUpdate = true;
    this.bubbleUntil = nowMs() + BUBBLE_MS;
  }

  /** Corpo cinematico a piedi: velocità dal movimento (spinge chi urta), posizione identica alla mesh. */
  setBody(on, x = 0, y = 0, z = 0, dt = 0) {
    const b = this.body;
    if (!on) {
      if (this.bodyInWorld) { this.rp.physics.removeBody(b); this.bodyInWorld = false; }
      this.lastTarget = null;
      return;
    }
    if (!this.bodyInWorld) { this.rp.physics.addBody(b); this.bodyInWorld = true; }
    const lt = this.lastTarget;
    if (lt && dt > 0) {
      const vx = (x - lt.x) / dt, vz = (z - lt.z) / dt;
      const ok = Math.abs(vx) < 25 && Math.abs(vz) < 25;
      b.velocity.set(ok ? vx : 0, 0, ok ? vz : 0);
    } else b.velocity.set(0, 0, 0);
    this.lastTarget = { x, z };
    b.position.set(x, y, z);
    b.previousPosition.copy(b.position);
    b.interpolatedPosition.copy(b.position);
    b.aabbNeedsUpdate = true;
  }

  /** La mesh torna nella scena (era seduta in un'auto) e il mezzo resta parcheggiato dov'è. */
  leaveCar() {
    const car = this.carKey ? this.rp.cars.get(this.carKey) : null;
    this.carKey = null;
    if (car) {
      car.driven = false;
      if (car.pose) car.v.applyRemotePose({ ...car.pose, sp: 0, st: 0, ln: 0, wh: 0, so: 0 }, 0);
      car.v.setLights(0, false);
    }
    if (this.mesh.parent !== this.rp.scene) {
      this.rp.scene.add(this.mesh);
      this.mesh.rotation.set(0, 0, 0);
    }
  }

  /** Giù dal mezzo su cui era passeggero: il modello torna nella scena. */
  leaveSeat() {
    if (!this.seatV) return;
    this.seatV = null;
    this.seatNo = 0;
    if (this.mesh.parent !== this.rp.scene) {
      this.rp.scene.add(this.mesh);
      this.mesh.rotation.set(0, 0, 0);
    }
  }

  /** Valigia aperta davanti all'amico e cassetti che tiene aperti nel tuo stesso interno (s = null: via). */
  setStore(s, dt = 0) {
    const g = this.rp.game;
    friendCase(this, this.rp.scene, s && s.sc, dt);
    friendDrawers(this, g.storage, g.interior && g.interior.chestUnit, s && s.sd, dt);
  }

  hide() {
    if (this.carKey) this.leaveCar();
    this.leaveSeat();
    this.setStore(null);
    this.visible = false;
    this.mesh.visible = false;
    this.setBody(false);
    this.label.sprite.visible = false;
    this.bubble.sprite.visible = false;
  }

  /** Posa del fotogramma: s = stato interpolato, visible = stessa città e stessa zona (all'aperto o stesso edificio). */
  update(s, visible, dt) {
    if (!visible || !s) { this.hide(); return; }
    this.visible = true;
    this.setHelmet(s.hl);
    this.setStore(s.an === 'stoop' && !s.v ? s : null, dt);
    if (s.v) {
      this.leaveSeat();
      this.updateDriving(s, dt);
      return;
    }
    if (s.tr && this.updateTaxiRider(s, dt)) return;
    if (s.ps && this.updatePassenger(s, dt)) return;
    this.leaveSeat();
    this.updateOnFoot(s, dt);
  }

  /**
   * Seduto in un taxi: il tuo (se lo hai chiamato tu) o quello di un altro amico, al posto indicato (1 davanti,
   * 2 e 3 dietro). false se il taxi non si vede: allora si mostra a piedi nel punto ricevuto.
   */
  updateTaxiRider(s, dt) {
    const rp = this.rp, g = rp.game;
    let v = null;
    if (s.tr.d === multiplayer.selfId) {
      const own = g.taxi && g.taxi.car;
      if (own && own.mesh.visible && !g.interior) v = own;
    } else {
      const t = rp.taxis.get(s.tr.d);
      if (t && t.v.mesh.visible) v = t.v;
    }
    if (!v) return false;
    if (this.carKey) this.leaveCar();
    this.setInstrument(null);
    this.setBody(false);
    this.setLuggage(false);
    this.setHeld(s.ph ? 'phone' : null);
    if (!seatPerson(v, this.mesh, this.anim, s.tr.s, dt, s.ph)) return false;
    this.seatV = v;
    this.seatNo = s.tr.s;
    this.pos.copy(v.mesh.position);
    return true;
  }

  /**
   * Passeggero: seduto sul mezzo del guidatore indicato (il tuo, se lo stai guidando, o quello di un altro amico).
   * false se il mezzo non si vede o non ha quel posto: allora si mostra a piedi nel punto ricevuto.
   */
  updatePassenger(s, dt) {
    const rp = this.rp, g = rp.game;
    let v = null, np = false;
    if (s.ps.d === multiplayer.selfId) {
      if (g.driving && g.driving.uid === s.ps.u && !g.interior) v = g.driving;
    } else {
      const car = rp.cars.get(`${s.ps.d}:${s.ps.u}`);
      if (car && car.driven && car.v.mesh.visible) { v = car.v; np = !!car.np; }
    }
    if (!v || s.ps.s > passengerSeats(v, np)) return false;
    if (this.carKey) this.leaveCar();
    this.setInstrument(null);
    this.setBody(false);
    this.setLuggage(false);
    this.setHeld(s.ph ? 'phone' : null);
    if (!seatPerson(v, this.mesh, this.anim, s.ps.s, dt, s.ph)) return false;
    this.seatV = v;
    this.seatNo = s.ps.s;
    this.pos.copy(v.mesh.position);
    return true;
  }

  updateOnFoot(s, dt) {
    if (this.carKey) this.leaveCar();
    const m = this.mesh;
    if (m.parent !== this.rp.scene) this.rp.scene.add(m);
    m.visible = true;
    m.position.set(s.x, s.y, s.z);
    if (s.po === 'lie') {
      // Sdraiato (letto) o in caduta: inclinazione inviata dall'amico (a pancia in giù, mentre si rialza)
      m.rotation.set(s.lp ?? -Math.PI / 2, 0, 0, 'YXZ');
      m.rotation.y = s.f;
    } else m.rotation.set(0, s.f, 0);
    const ik = s.an.startsWith('play_') ? s.an.slice(5) : null;
    this.setInstrument(isMusicKind(ik) ? ik : null);
    this.setHeld(this.instrKind ? null : s.hk);
    const rig = this.heldRig, two = !!(rig && rig.two) || s.wl;
    this.setLuggage(!this.instrKind && s.lg && (s.po === 'auto' || s.po === 'stand') && s.an !== 'aim', two);
    // Da lontano l'animazione si aggiorna 10 volte al secondo (con il tempo accumulato): 20 amici restano leggeri
    this.animAcc += dt;
    if (this.camDist < FAR_ANIM || this.animAcc >= FAR_ANIM_DT) {
      const wallet = friendWallet(this, s.wl && !this.instrKind && this.camDist < FAR_ANIM, s.hk, this.animAcc);
      this.anim.update(this.animAcc, {
        speed: s.sp, grounded: s.g, state: s.an, lean: 0, pedal: null, offer: s.of, stoop: stoopOf(s.sq),
        eat: wallet || (s.an === 'stoop' ? friendHands(this, s) : friendMeal(this, s.ef, this.animAcc)),
        luggage: s.lg && !two && s.po === 'auto' && s.an !== 'aim', grip: s.hk === 'pistol' ? 'pistol' : isShown(s.hk) ? 'show' : null,
        prone: !!s.pn, rise: s.rk || 0,
        gaze: { raw: true, yaw: s.hy, pitch: s.hx },
      });
      this.animAcc = 0;
    }
    if (this.instr) this.instr.update(this.anim);
    this.pos.set(s.x, s.y, s.z);
    // Sdraiato o seduto non serve il corpo (letto, panchina, banco); in piedi sì
    this.setBody(s.po === 'auto' || s.po === 'stand', s.x, s.y + PLAYER_RADIUS, s.z, dt);
  }

  updateDriving(s, dt) {
    this.setInstrument(null);
    const rp = this.rp;
    const car = rp.carFor(this.id, s.v, s);
    if (this.carKey && this.carKey !== car.key) this.leaveCar();
    this.carKey = car.key;
    car.driven = true;
    dropSlip(car.v);
    car.world = s.w;
    car.np = !!s.v.np;
    car.seen = nowMs();
    rp.updateCarLook(car, s.v);
    rp.syncHealth(car, s.v.hp);
    const v = car.v;
    car.pose = { x: s.x, y: s.y, z: s.z, h: s.f, sp: s.v.sp, st: s.v.st, ln: s.v.ln, wh: s.v.wh, so: s.v.so, fa: s.v.fa, bl: s.v.bl || 0, hb: s.v.hb || 0, sk: s.v.sk || 0, bu: s.v.bu || 0 };
    v.applyRemotePose(car.pose, dt);
    v.setLights(Math.floor(s.v.li / 2), s.v.li % 2 === 1);
    v.mesh.visible = true;
    this.setBody(false);
    this.setHeld(s.ph ? 'phone' : v.spec.ride ? null : s.ef ? s.hk : null, !!v.spec.ride);
    this.setLuggage(false);
    const m = this.mesh;
    if (v.driverDummy) {
      // Monoposto: il pilota con il casco fa parte del modello del mezzo
      if (m.parent !== rp.scene) rp.scene.add(m);
      m.visible = false;
    } else if (v.spec.ride) {
      // In sella: il pilota segue piega e impennata del mezzo (come placeRider del giocatore)
      if (m.parent !== rp.scene) rp.scene.add(m);
      m.visible = true;
      v.mesh.updateMatrixWorld(true);
      m.position.copy(v.mesh.localToWorld(v.riderLocal(m.userData.hipHeight, this._seat)));
      m.quaternion.copy(v.mesh.quaternion);
      // Monopattino: la spinta con il piede la anima ogni client (fase propria, solo «sta spingendo» arriva dalla rete)
      this.kickPhase = s.v.kk ? ((this.kickPhase || 0) + dt * (Math.PI * 2) / 0.9) % (Math.PI * 2) : 0;
      const arm = (v.kind === 'bike' || v.kind === 'kick') && (s.v.bl === -1 || s.v.bl === 1) ? s.v.bl : 0;
      this.anim.update(dt, {
        speed: 0, grounded: true, state: 'ride', lean: s.v.ln, pedal: v.crank ? v.pedalPhase : null, phone: s.ph,
        rideStyle: v.rideStyle, kick: s.v.kk ? this.kickPhase : null, signal: arm, grips: v.handGrips(),
        gaze: { raw: true, yaw: s.hy, pitch: s.hx },
      });
    } else {
      // Auto: seduto al posto di guida (sedile regolato su di lui), figlio della scocca dell'auto
      const fit = v.fitDriver(m);
      if (m.parent !== v.cabin) {
        v.cabin.add(m);
        m.rotation.set(0, 0, 0);
      }
      if (fit) { v.seatDriver(fit); m.position.copy(fit.meshPos); }
      m.visible = v.hasCabin;
      v.setCabinReveal(s.ph || s.ef ? 1 : 0); // con il telefono o il cibo in mano i vetri si schiariscono (come per il giocatore)
      this.anim.update(dt, {
        speed: 0, grounded: true, state: 'drive', look: clamp(-s.v.st * 0.5, -0.4, 0.4), steer: s.v.st, phone: s.ph, drive: v.driverPose(fit), grips: v.handGrips(), eat: friendMeal(this, s.ef, dt),
        gaze: { raw: true, yaw: s.hy, pitch: s.hx },
      });
    }
    this.pos.set(s.x, s.y, s.z);
  }

  /** Targhetta e fumetto sopra la testa (sempre leggibili: la dimensione cresce con la distanza). */
  updateLabel(cam, now) {
    const anchor = this._anchor;
    const car = this.carKey ? this.rp.cars.get(this.carKey) : null;
    if (this.mesh.visible) {
      this.mesh.userData.head.getWorldPosition(anchor);
      anchor.y += 0.42;
    } else if (car) {
      anchor.copy(car.v.mesh.position);
      anchor.y += 1.5;
    } else {
      anchor.copy(this.pos);
      anchor.y += this.height + 0.4;
    }
    const d = anchor.distanceTo(cam);
    const show = d < LABEL_RANGE;
    const k = clamp(d / 11, 0.6, 3.6);
    const L = this.label.sprite;
    L.visible = show;
    if (!show) { this.bubble.sprite.visible = false; return; }
    const lw = 1.9 * k, lh = lw / this.label.aspect;
    // Passeggeri: targhette impilate sopra quella del guidatore (teste vicine nello stesso mezzo)
    if (this.seatV && this.seatNo) anchor.y += this.seatNo * lh * 1.05;
    L.position.copy(anchor);
    L.scale.set(lw, lh, 1);
    L.material.opacity = d > LABEL_RANGE - 15 ? (LABEL_RANGE - d) / 15 : 1;
    const B = this.bubble.sprite;
    const left = this.bubbleUntil - now;
    B.visible = left > 0;
    if (left > 0) {
      const bw = 2.3 * k;
      B.position.copy(anchor);
      B.position.y += lh * 0.92;
      B.scale.set(bw, bw / this.bubble.aspect, 1);
      B.material.opacity = Math.min(1, left / 600) * L.material.opacity;
    }
  }

  dispose() {
    if (this.carKey) this.leaveCar();
    dropFriendWallet(this);
    this.setStore(null);
    this.setInstrument(null);
    this.setBody(false);
    audio.remoteHornStop(this.id);
    const scene = this.rp.scene;
    if (this.mesh.parent) this.mesh.parent.remove(this.mesh);
    disposeObject3D(this.mesh);
    for (const t of [this.label, this.bubble]) {
      scene.remove(t.sprite);
      t.sprite.material.dispose();
      t.tex.dispose();
    }
  }
}

/* =====================================================================
   Gestore degli amici nella partita in corso (uno per Game)
   ===================================================================== */
export class RemotePlayers {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.physics = game.physics;
    this.avatars = new Map(); // id → RemoteAvatar
    this.cars = new Map(); // 'id:uid' → { key, id, uid, model, v, world, driven, seen, look, pose, prevSp }
    this.taxis = new Map(); // id di chi l'ha chiamato → { id, v, driver, pose, state, seen, prevSp }
    this.engines = new Set();
    this.obstacleList = [];
    this.sendT = 0;
    this.profT = 0;
    this.pkT = 0;
    this.pkAge = 0;
    this.pkHash = '';
    this.lang = getLanguage();
    this.disposed = false;
    this.unsubs = [
      multiplayer.on('roster', () => this.syncRoster()),
      multiplayer.on('chat', (m) => this.onChat(m)),
      multiplayer.on('horn', (h) => this.onHorn(h)),
      multiplayer.on('parked', (p) => this.onParked(p)),
      onSettingsChange(() => this.onSettingsChanged()),
    ];
    this.syncRoster();
  }

  /** Avatar creati e rimossi seguendo la stanza: chi esce sparisce subito (mesh, targhetta, mezzi, clacson). */
  syncRoster() {
    if (this.disposed) return;
    const peers = multiplayer.inRoom ? multiplayer.peers : new Map();
    for (const id of [...this.avatars.keys()]) if (!peers.has(id)) this.removePeer(id);
    for (const [id, rec] of peers) {
      const av = this.avatars.get(id);
      if (av) av.refreshProfile(rec);
      else this.avatars.set(id, new RemoteAvatar(this, rec));
    }
    // Rientrati nella stanza: la lista dei mezzi parcheggiati riparte subito
    if (peers.size) this.pkAge = PARKED_EVERY;
  }

  removePeer(id) {
    const av = this.avatars.get(id);
    if (av) { av.dispose(); this.avatars.delete(id); }
    for (const [key, car] of [...this.cars]) if (car.id === id) this.removeCar(key);
    this.removeTaxi(id);
    audio.remoteHornStop(id);
  }

  /* ---------- Taxi chiamati dagli amici (stato `tx`) ---------- */
  makeTaxi(id, tx) {
    const v = new Vehicle(this.scene, this.physics, {
      model: 'berlina', color: 0xf2c200, x: tx.x, z: tx.z, heading: tx.h, owner: 'remote', uid: `mptaxi_${String(id).replace(/[^A-Za-z0-9_]/g, '_')}`,
    });
    v.setKinematic();
    v.remote = true;
    v.body.collisionFilterMask = GROUPS.PLAYER | GROUPS.NPC | GROUPS.VEHICLE;
    if (v.cockpit) v.updateCockpit(false);
    const driver = dressTaxi(v);
    const t = { id, v, driver, pose: null, state: tx, seen: nowMs(), prevSp: 0 };
    this.taxis.set(id, t);
    return t;
  }

  removeTaxi(id) {
    const t = this.taxis.get(id);
    if (!t) return;
    for (const av of this.avatars.values()) if (av.seatV === t.v) av.leaveSeat();
    const key = `taxi:${id}`;
    if (this.engines.has(key)) { audio.engineStop(`mp:${key}`, true); this.engines.delete(key); }
    if (t.driver) { t.driver.mesh.removeFromParent(); disposeObject3D(t.driver.mesh); }
    t.v.dispose();
    this.taxis.delete(id);
  }

  /** Posa dei taxi degli amici (solo all'aperto nella stessa città); spariscono quando l'amico non lo ha più. */
  updateTaxis(dt, myWorld, outdoors, seeOut) {
    const now = nowMs();
    for (const av of this.avatars.values()) {
      const s = av.sample;
      const tx = s && s.w === myWorld ? s.tx : null;
      if (!tx) continue;
      let t = this.taxis.get(av.id);
      if (!t) t = this.makeTaxi(av.id, tx);
      t.seen = now;
      t.state = tx;
      t.pose = { x: tx.x, y: tx.y, z: tx.z, h: tx.h, sp: tx.sp, st: tx.st, ln: 0, wh: 0, so: 0, fa: 0, bl: 0 };
    }
    for (const [id, t] of [...this.taxis]) {
      if (now - t.seen > TAXI_STALE_MS || !this.avatars.has(id)) { this.removeTaxi(id); continue; }
      const show = (outdoors || seeOut) && !!t.pose;
      t.v.mesh.visible = show;
      this.setCarBody(t, show && outdoors);
      if (!show) continue;
      t.v.applyRemotePose(t.pose, dt);
      t.v.setLights(Math.floor((t.state.li || 0) / 2), (t.state.li || 0) % 2 === 1);
      animateTaxiDriver(t.driver, t.v, dt);
      if (outdoors) this.obstacleList.push(t.v);
    }
  }

  onSettingsChanged() {
    const l = getLanguage();
    if (l === this.lang || this.disposed) return;
    this.lang = l;
    for (const av of this.avatars.values()) av.drawLabel();
  }

  onChat(m) {
    if (this.disposed || !m || m.sys || !m.id || m.id === multiplayer.selfId) return;
    const av = this.avatars.get(m.id);
    if (av) av.say(m.text);
  }

  onHorn({ id, on, k }) {
    if (this.disposed) return;
    const av = this.avatars.get(id);
    if (!on || !av) {
      if (av) av.horn = null;
      audio.remoteHornStop(id);
      return;
    }
    if (av.horn) return;
    av.horn = k === 'bike' || k === 'scooter' || k === 'moto' ? k : 'car';
    // I passanti vicini all'amico sobbalzano come per il tuo clacson
    if (av.visible && !this.game.interior) this.game.npcs.startle(av.pos.x, av.pos.z, av.horn === 'bike' ? 12 : 24);
  }

  /* ---------- Mezzi degli amici ---------- */
  carFor(id, sv, s) {
    const key = `${id}:${sv.u}`;
    let car = this.cars.get(key);
    if (car && car.model !== sv.m) { this.removeCar(key); car = null; }
    if (!car) car = this.makeCar(key, id, sv, s.w, s.x, s.y, s.z, s.f);
    return car;
  }

  makeCar(key, id, sv, world, x, y, z, h) {
    // Al massimo MP_PARKED_MAX mezzi per amico: il più vecchio non guidato sparisce
    const mine = [...this.cars.values()].filter((c) => c.id === id && !c.driven);
    if (mine.length >= MP_PARKED_MAX) this.removeCar(mine.sort((a, b) => a.seen - b.seen)[0].key);
    const v = new Vehicle(this.scene, this.physics, {
      model: sv.m, color: sv.c, x, z, heading: h, owner: 'remote', uid: `mp_${key.replace(/[^A-Za-z0-9_]/g, '_')}`,
      accent: sv.ac, number: sv.n, tune: sv.tu, health: sv.hp, plate: plateFor(sv.m, sv.u),
    });
    v.setKinematic();
    v.remote = true;
    v.body.collisionFilterMask = GROUPS.PLAYER | GROUPS.NPC | GROUPS.VEHICLE;
    if (v.cockpit) v.updateCockpit(false);
    // Preso da un parcheggio della città: la copia locale parcheggiata lì sparisce (niente doppioni)
    if (sv.o) this.game.vehicles.removeParkedAt(sv.m, sv.o[0], sv.o[1]);
    const car = { key, id, uid: sv.u, model: sv.m, v, world, driven: false, seen: nowMs(), look: '', pose: null, prevSp: 0 };
    car.pose = { x, y, z, h, sp: 0, st: 0, ln: 0, wh: 0, so: 0, fa: sv.fa };
    v.applyRemotePose(car.pose, 0);
    this.cars.set(key, car);
    this.updateCarLook(car, sv);
    return car;
  }

  /** Vernice e tuning visibile; vetri più chiari per vedere l'amico al volante (tranne quelli oscurati). */
  updateCarLook(car, sv) {
    const key = `${sv.c}|${sv.nt}|${JSON.stringify(sv.tu)}`;
    if (key === car.look) return;
    car.look = key;
    const v = car.v;
    v.color = sv.c;
    v.tune = { ...DEFAULT_TUNE, ...sv.tu };
    v.applyTune();
    v.setPlate(!sv.nt);
    if (!v.tune.tint) {
      v.mesh.traverse((o) => {
        if (o.isMesh && o.material && o.material.userData && o.material.userData.glass) o.material.opacity = 0.55;
      });
    }
  }

  /** Danni del mezzo: ammaccature e fumo progressivi, riparazione all'officina. */
  syncHealth(car, hp) {
    const v = car.v;
    if (hp < v.health - 0.5) v.applyDamage(v.health - hp);
    else if (hp > v.health + 5) {
      v.repair();
      if (hp < 100) v.applyDeformation(100 - hp, true);
      v.health = hp;
    }
    v.broken = v.health <= 0;
  }

  removeCar(key) {
    const car = this.cars.get(key);
    if (!car) return;
    for (const av of this.avatars.values()) {
      if (av.carKey === key) av.leaveCar();
      if (av.seatV === car.v) av.leaveSeat();
    }
    if (this.engines.has(key)) { audio.engineStop(`mp:${key}`, true); this.engines.delete(key); }
    car.v.dispose();
    this.cars.delete(key);
  }

  /** Lista dei mezzi parcheggiati di un amico (nella sua città): compaiono, si aggiornano o spariscono. */
  onParked({ id, w, list }) {
    if (this.disposed || !this.avatars.has(id)) return;
    const keep = new Set();
    if (w === this.game.worldKey) {
      for (const raw of list) {
        const p = cleanParked(raw);
        if (!p) continue;
        const key = `${id}:${p.u}`;
        keep.add(key);
        let car = this.cars.get(key);
        if (car && car.driven) continue; // lo sta guidando: comanda lo stato in tempo reale
        if (car && car.model !== p.m) { this.removeCar(key); car = null; }
        if (!car) car = this.makeCar(key, id, p, w, p.x, p.y, p.z, p.h);
        car.world = w;
        car.seen = nowMs();
        this.updateCarLook(car, p);
        this.syncHealth(car, p.hp);
        car.pose = { x: p.x, y: p.y, z: p.z, h: p.h, sp: 0, st: 0, ln: 0, wh: 0, so: 0, fa: p.fa };
        car.v.applyRemotePose(car.pose, 0);
        car.v.setLights(0, false);
        if (!p.mu) dropSlip(car.v); else if (!car.v.fineSheet) putSlip(car.v, null, p.mu);
      }
    }
    for (const [key, car] of [...this.cars]) if (car.id === id && !car.driven && !keep.has(key)) this.removeCar(key);
  }

  setCarBody(car, on) {
    const v = car.v;
    if (on && !v.bodyInWorld) { this.physics.addBody(v.body); v.bodyInWorld = true; }
    else if (!on && v.bodyInWorld) { this.physics.removeBody(v.body); v.bodyInWorld = false; }
  }

  /* ---------- Il tuo stato verso gli amici (15 Hz), profilo e mezzi parcheggiati ---------- */
  localState() {
    const g = this.game;
    const a = g.mpArea();
    const st = { w: g.worldKey, a };
    const pl = g.player;
    const v = g.driving;
    if (a === 'x') { st.hid = 1; return st; }
    // Sguardo: dove guarda la tua testa (valori già filtrati dall'animatore), solo se si discosta dalla posa
    const gz = pl.animator && pl.animator.gaze;
    if (gz && (Math.abs(gz.y) > 0.01 || Math.abs(gz.x) > 0.01)) { st.hy = r2(gz.y); st.hx = r2(gz.x); }
    // Posto occupato (ristorante, panchina, PC…), gara in corso e taxi chiamato: anche da nascosti
    if (g.mpSlot) st.sl = g.mpSlot;
    if (g.mpSport) st.sg = g.mpSport;
    const tx = g.taxi ? g.taxi.wire() : null;
    if (tx) st.tx = tx;
    // Seduto in un taxi (il tuo, posto 3, o quello di un amico): gli amici ti vedono al tuo posto
    const tr = !v ? (g.taxi && g.taxi.seatWire()) || (g.taxiRide && g.taxiRide.wire()) : null;
    if (tr) {
      Object.assign(st, {
        x: r2(tr.x), y: r2(tr.y), z: r2(tr.z), f: r3(tr.h), po: 'a', an: 'sit', sp: 0, g: 1,
        hl: null, ph: pl.phone ? 1 : 0, tr: { d: tr.d, s: tr.s },
      });
      return st;
    }
    if (!v && pl.pose === 'hidden') { st.hid = 1; return st; }
    // Al ristorante: conto ancora da pagare (per chi vuole offrire a tutto il tavolo) e piatto in tavola
    if (g.restaurant) {
      const rb = g.restaurant.unpaid();
      if (rb > 0) st.rb = Math.round(rb * 100) / 100;
      const rd = g.restaurant.dishOnTable();
      if (rd) st.rd = rd;
    }
    // Passeggero sul mezzo di un amico: posto e posizione del sedile (per minimappa e targhetta)
    const ps = g.passenger ? g.passenger.wire() : null;
    if (ps && !v) {
      const f = pl.feet;
      Object.assign(st, {
        x: r2(f.x), y: r2(f.y), z: r2(f.z), f: r3(pl.facing), po: 'a', an: 'sit', sp: 0, g: 1,
        hl: pl.helmetId || null, ph: pl.phone ? 1 : 0, ps,
      });
      return st;
    }
    if (v) {
      const p = v.body.interpolatedPosition;
      Object.assign(st, { x: r2(p.x), y: r2(p.y), z: r2(p.z), f: r3(v.heading), hl: pl.helmetId || null, ph: pl.phone ? 1 : 0 });
      st.v = {
        u: v.uid, m: v.model, c: v.color, sp: r2(v.speed), st: r2(v.steer || 0), ln: r3(v.lean || 0),
        wh: r3(v.wheelie || 0), so: r3(v.stoppie || 0), li: Math.max(0, v.lightLevel), hp: Math.round(v.health),
        fa: v.fallen ? 1 : 0, tu: tuneVisual(v.tune),
      };
      if (v.indicator) st.v.bl = v.indicator;
      if (v.hbK > 0.02) st.v.hb = r2(v.hbK);
      if (v.skid > 0.05) st.v.sk = r2(v.skid);
      if (v.burnK > 0.05) st.v.bu = r2(v.burnK);
      if (v.kicking) st.v.kk = 1;
      if (v.plateText && !v.plated) st.v.nt = 1; // targa ancora da montare
      if (v.accent != null) st.v.ac = v.accent;
      if (v.number != null) st.v.n = v.number;
      if (v.parkedOrigin) st.v.o = [r2(v.parkedOrigin.x), r2(v.parkedOrigin.z)];
      if (v.owner === 'race' || v.owner === 'exam') st.v.np = 1; // in gara o all'esame niente passeggeri
      if (pl.eat) { st.hk = pl.heldKind; st.ef = [pl.eat.i, r2(pl.eat.t)]; } // mangia al volante
      return st;
    }
    const f = pl.feet;
    const ai = pl.animInput || {};
    Object.assign(st, {
      x: r2(f.x), y: r2(f.y), z: r2(f.z), f: r3(pl.facing), po: POSE_TO[pl.pose] || 'a',
      an: ai.state || 'auto', sp: r2(ai.speed || 0), g: ai.grounded === false ? 0 : 1,
      hk: pl.heldKind || null, hl: pl.helmetId || null, lg: pl.luggage ? 1 : 0,
    });
    if (g.wallet.rig) st.wl = 1; // portafoglio aperto: gli amici vedono lo stesso gesto (tessere senza dati)
    else if (pl.eat) st.ef = [pl.eat.i, r2(pl.eat.t)]; // pasto: boccone e fase del gesto (il cibo è in hk)
    if (pl.offer > 0.02) st.of = r2(pl.offer);
    // Chino sulla valigia aperta o su un cassetto: posa, mani, valigia e cassetti (mai il contenuto)
    const so = storeState(g.storage);
    if (so) Object.assign(st, so);
    if (pl.luggageAway) st.lg = 0; // è aperta (o posata) davanti a te, non in mano
    // Sdraiato: inclinazione del corpo; durante una caduta anche a pancia in giù e avanzamento della rialzata
    if (pl.pose === 'lie') {
      st.lp = r2(pl.mesh.rotation.x);
      if (pl.fallState) { st.pn = pl.fallProne ? 1 : 0; st.rk = r2(pl.fallRise || 0); }
    }
    return st;
  }

  parkedList() {
    const g = this.game;
    const out = [];
    for (const v of g.vehicles.list) {
      if (v === g.driving || (v.owner !== 'player' && v.owner !== 'stolen') || v.inGarage || !v.bodyInWorld) continue;
      const p = v.body.position;
      const o = {
        u: v.uid, m: v.model, c: v.color, x: r2(p.x), y: r2(p.y), z: r2(p.z), h: r3(v.heading),
        hp: Math.round(v.health), fa: v.fallen ? 1 : 0, tu: tuneVisual(v.tune),
      };
      if (v.parkedOrigin) o.o = [r2(v.parkedOrigin.x), r2(v.parkedOrigin.z)];
      if (v.plateText && !v.plated) o.nt = 1;
      if (v.fineSheet) o.mu = v.fineSheet.side < 0 ? -1 : 1; // gli amici vedono il foglio, non che cosa c'è scritto
      out.push(o);
      if (out.length >= MP_PARKED_MAX) break;
    }
    return out;
  }

  sendLocal(dt) {
    const g = this.game;
    const period = 1 / multiplayer.sendHz; // 15 Hz fino a 8 giocatori, poi 12 e 10 Hz
    this.sendT += dt;
    if (this.sendT >= period) {
      this.sendT = Math.min(this.sendT - period, period);
      multiplayer.sendState(this.localState());
    }
    this.profT -= dt;
    if (this.profT <= 0) {
      this.profT = PROFILE_EVERY;
      // Nome del personaggio, città natale e famiglia: nomi diversi per i nuovi personaggi e casa di ognuno in città
      const ch = g.character;
      multiplayer.setProfile({
        look: g.mpLook(), lvl: g.state.auraLevel,
        cn: `${ch.name || ''} ${ch.surname || ''}`.trim(), hc: g.homeCity.id, fam: g.family.id,
      });
    }
    this.pkT -= dt;
    if (this.pkT <= 0) {
      this.pkT = 1;
      const list = this.parkedList();
      const hash = JSON.stringify(list);
      this.pkAge++;
      if (hash !== this.pkHash || this.pkAge >= PARKED_EVERY) {
        this.pkHash = hash;
        this.pkAge = 0;
        multiplayer.sendParked(g.worldKey, list);
      }
    }
  }

  /* ---------- Ogni fotogramma (prima del passo della fisica) ---------- */
  update(dt) {
    if (this.disposed) return;
    const g = this.game;
    if (multiplayer.inRoom) this.sendLocal(dt);
    this.obstacleList.length = 0;
    if (!this.avatars.size && !this.cars.size && !this.taxis.size) return;
    const now = nowMs();
    const renderT = now - multiplayer.interpDelay;
    const myWorld = g.worldKey;
    const myArea = g.mpArea();
    const camPos = g.camera.position;
    // Finestre del Grand Hotel: dalla hall si vedono gli amici all'aperto, dalla strada quelli al piano terra della hall
    const portal = g.portal && g.portal.active ? g.portal : null;
    const peek = portal ? portal.peekArea() : null;
    for (const av of this.avatars.values()) {
      const rec = multiplayer.peers.get(av.id);
      const s = rec ? sampleAt(rec, renderT) : null;
      av.sample = s;
      av.camDist = s && !s.hid ? Math.hypot(s.x - camPos.x, s.z - camPos.z) : 0;
      const same = !!(s && !s.hid && myArea !== 'x' && s.w === myWorld);
      const here = same && s.a === myArea;
      av.peek = !!(same && !here && peek && s.a === peek && portal.peekOk(s, av));
      av.update(s, here || av.peek, dt);
      if (av.peek) av.setBody(false); // visto attraverso il vetro: nessun corpo nella tua fisica
    }
    // Mezzi lasciati dagli amici: visibili (e solidi) solo all'aperto nella stessa città (dalla hall: solo visti)
    const outdoors = myArea === 'o';
    for (const car of this.cars.values()) {
      const show = (outdoors || peek === 'o') && car.world === myWorld;
      car.v.mesh.visible = show;
      this.setCarBody(car, show && outdoors);
      if (show && outdoors) this.obstacleList.push(car.v);
    }
    for (const av of this.avatars.values()) if (av.visible && !av.peek && !av.carKey && !av.seatV && outdoors) this.obstacleList.push(av.obstacle);
    // Taxi chiamati dagli amici; poi gli amici seduti dentro (la loro posa dipende dal taxi appena posato)
    this.updateTaxis(dt, myWorld, outdoors, peek === 'o');
    for (const av of this.avatars.values()) {
      const s = av.sample;
      if (av.visible && s && s.tr && s.tr.d !== multiplayer.selfId) av.update(s, true, 0);
    }
    this.updateOnBoard();
    const listener = g.driving ? g.driving.body.position : g.player.feet;
    this.updateEngines(listener);
    this.updateHorns(listener);
    const cam = g.camera.position;
    const peekCam = peek ? portal.mapCamera() : null;
    for (const av of this.avatars.values()) if (av.visible) av.updateLabel(av.peek && peekCam ? peekCam : cam, now);
  }

  /** Amici saliti sul mezzo che stai guidando: un avviso quando salgono e quando scendono. */
  updateOnBoard() {
    const g = this.game;
    const now = new Set();
    for (const av of this.avatars.values()) if (av.seatV && g.driving && av.seatV === g.driving) now.add(av.id);
    const before = this.onBoard || new Set();
    for (const id of now) if (!before.has(id)) g.toast(`${this.avatars.get(id).name} è salito sul tuo mezzo.`, 2600);
    for (const id of before) {
      const av = this.avatars.get(id);
      if (!now.has(id) && av) g.toast(`${av.name} è sceso dal tuo mezzo.`, 2400);
    }
    this.onBoard = now;
    // Amici saliti sul taxi che hai chiamato tu
    const taxi = g.taxi && g.taxi.car;
    const inTaxi = new Set();
    if (taxi) for (const av of this.avatars.values()) if (av.seatV === taxi) inTaxi.add(av.id);
    const wasIn = this.inTaxi || new Set();
    for (const id of inTaxi) if (!wasIn.has(id)) g.toast(`${this.avatars.get(id).name} è salito sul tuo taxi.`, 2600);
    for (const id of wasIn) {
      const av = this.avatars.get(id);
      if (!inTaxi.has(id) && av && taxi) g.toast(`${av.name} è sceso dal taxi.`, 2200);
    }
    this.inTaxi = inTaxi;
  }

  /** Motori dei due mezzi guidati più vicini (le bici non hanno motore). */
  updateEngines(listener) {
    const near = [];
    for (const car of this.cars.values()) {
      if (!car.driven || !car.v.mesh.visible || (car.v.def.sound || car.v.kind) === 'bike' || car.v.broken) continue;
      const p = car.v.body.position;
      const d = Math.hypot(p.x - listener.x, p.z - listener.z);
      if (d < ENGINE_RANGE) near.push({ car, d });
    }
    // Anche i taxi degli amici hanno il motore acceso (chiave 'taxi:id')
    for (const t of this.taxis.values()) {
      if (!t.v.mesh.visible) continue;
      const p = t.v.body.position;
      const d = Math.hypot(p.x - listener.x, p.z - listener.z);
      if (d < ENGINE_RANGE) {
        t.key = `taxi:${t.id}`;
        near.push({ car: t, d });
      }
    }
    near.sort((a, b) => a.d - b.d);
    const top = near.slice(0, 2);
    const keep = new Set(top.map((o) => o.car.key));
    for (const key of [...this.engines]) if (!keep.has(key)) { audio.engineStop(`mp:${key}`, true); this.engines.delete(key); }
    for (const { car, d } of top) {
      const id = `mp:${car.key}`;
      if (!this.engines.has(car.key)) { audio.engineStart(id, car.v.def.sound || car.v.kind); this.engines.add(car.key); }
      const sp = Math.abs(car.v.speed);
      const throttle = sp > car.prevSp + 0.01 || (sp > 1 && sp < car.v.spec.maxSpeed * 0.95 && Math.abs(sp - car.prevSp) <= 0.01);
      car.prevSp = sp;
      const burn = car.v.burnK > 0.05; // sgommata dell'amico: motore su di giri anche da fermo
      audio.engineUpdate(id, sp, car.v.spec.maxSpeed, throttle || burn, burn ? 0.4 + 0.5 * car.v.burnK : null, Math.max(0, 1 - d / ENGINE_RANGE) * 0.8);
    }
  }

  /** Clacson degli amici: volume in base alla distanza (non si sente da un'altra zona o città). */
  updateHorns(listener) {
    for (const av of this.avatars.values()) {
      if (!av.horn) continue;
      const d = av.visible ? Math.hypot(av.pos.x - listener.x, av.pos.z - listener.z) : Infinity;
      audio.remoteHorn(av.id, av.horn, d < HORN_RANGE ? (1 - d / HORN_RANGE) * 0.9 : 0);
    }
  }

  /** Ostacoli per il traffico NPC (mezzi e amici a piedi): le auto rallentano e si fermano. */
  obstacles() {
    return this.obstacleList;
  }

  /** Mezzi degli amici per il fumo dei motori danneggiati. */
  vehicleList() {
    const out = [];
    for (const car of this.cars.values()) if (car.v.mesh.visible) out.push(car.v);
    return out;
  }

  /** Amici nella tua città per minimappa e mappa (dentro un edificio: davanti alla porta). */
  friendDots() {
    const out = [];
    const myWorld = this.game.worldKey;
    for (const av of this.avatars.values()) {
      const rec = multiplayer.peers.get(av.id);
      const last = rec && rec.last;
      if (!last || last.hid || last.w !== myWorld || typeof last.a !== 'string') continue;
      let x = null, z = null;
      if (last.a === 'o') {
        if (av.visible) { x = av.pos.x; z = av.pos.z; } else { x = num(last.x, 9000); z = num(last.z, 9000); }
      } else if (last.a.startsWith('i:')) {
        const m = last.a.match(/@(-?\d+),(-?\d+)$/);
        if (m) { x = Number(m[1]); z = Number(m[2]); }
      }
      if (x == null || z == null) continue;
      out.push({ id: av.id, x, z, color: av.color, name: av.name });
    }
    return out;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const u of this.unsubs) u();
    for (const key of [...this.engines]) audio.engineStop(`mp:${key}`, true);
    this.engines.clear();
    for (const id of [...this.avatars.keys()]) this.removePeer(id);
    for (const key of [...this.cars.keys()]) this.removeCar(key);
    for (const id of [...this.taxis.keys()]) this.removeTaxi(id);
  }
}
