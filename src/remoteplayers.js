// Multiplayer: gli amici nella stessa città. Avatar animati (fermo, camminata, corsa, salto, preghiera…), veicoli condivisi
// (ruote che girano, piega, impennata, stoppie, fari e abbaglianti, clacson e motore), targhetta «Nome • Aura Lv. N»,
// fumetti della chat e puntini sulla minimappa. Ogni pacchetto (15 Hz) entra in un buffer: si mostra lo stato di 150 ms fa,
// interpolato (lerp/slerp) a ogni fotogramma. Le mesh hanno corpi Cannon-es cinematici nello stesso punto (urti con gli amici).
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { makePerson, makeHeldItem, makeHelmet, HumanAnimator, holdNodeFor } from './characters.js';
import { lookFromOutfit, PLAYER_RADIUS } from './player.js';
import { Vehicle, DEFAULT_TUNE } from './vehicle.js';
import { VEHICLE_MODELS, HELMETS, RACE_HELMET } from './items.js';
import { GROUPS } from './playerstate.js';
import { audio } from './audio.js';
import { tr, getLanguage } from './i18n.js';
import { onSettingsChange } from './settings.js';
import { disposeObject3D } from './ui.js';
import { HeldInstrument, isMusicKind } from './instruments.js';
import { multiplayer, MP_SEND_HZ, MP_PARKED_MAX } from './multiplayer.js';
import { passengerSeats, cleanPs, seatPerson } from './passenger.js';

const INTERP_DELAY = 150; // ms nel passato: quasi sempre ci sono due pacchetti tra cui interpolare
const EXTRAP_MAX = 200; // ms di estrapolazione se un pacchetto tarda
const SNAP_DIST = 15; // salto più lungo (teletrasporto, ospedale, prigione): niente interpolazione
const LABEL_RANGE = 90;
const BUBBLE_MS = 6000;
const ENGINE_RANGE = 40;
const HORN_RANGE = 90;
const PARKED_EVERY = 5; // s: la lista dei mezzi parcheggiati si ripete (la riceve anche chi entra dopo)
const PROFILE_EVERY = 1; // s
/** Colore di ogni giocatore (targhetta, chat, minimappa): l'host è oro, gli ospiti seguono l'ordine di arrivo. */
export const MP_COLORS = ['#f0b43c', '#4fd1c5', '#b794f4', '#68d391', '#fc8181', '#63b3ed', '#f6e05e', '#ed64a6'];

// Stati dell'animatore ammessi dalla rete (più 'play_<strumento>' delle lezioni di musica)
const ANIM_STATES = new Set(['auto', 'sit', 'lie', 'ride', 'drive', 'stow', 'under', 'tinker', 'hood', 'give', 'pray', 'jump', 'phone', 'aim', 'drink',
  'smoke', 'cheer', 'clap', 'shoot', 'dance', 'shield', 'startle', 'agony', 'type']);
const HELD_KINDS = new Set(['phone', 'screwdriver', 'knife', 'bat', 'pistol', 'chainsaw', 'keys', 'wrench', 'cash', 'flashlight', 'hotelkey', 'ticket']);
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
    kk: v.kk ? 1 : 0,
    np: v.np ? 1 : 0, // niente passeggeri (mezzo da gara o d'esame)
  };
}

function cleanState(s) {
  if (!s || typeof s !== 'object') return null;
  const w = typeof s.w === 'string' && s.w.length <= 48 ? s.w : '';
  const a = typeof s.a === 'string' && s.a.length <= 64 ? s.a : 'x';
  const x = num(s.x, 9000), y = num(s.y, 600), z = num(s.z, 9000);
  if (s.hid || x == null || y == null || z == null) return { w, a, hid: true };
  const an = typeof s.an === 'string' ? s.an : 'auto';
  return {
    w, a, hid: false, x, y, z,
    f: num(s.f, 1000) ?? 0,
    an: ANIM_STATES.has(an) || (/^play_[a-z]{2,16}$/.test(an) && isMusicKind(an.slice(5))) ? an : 'auto',
    sp: clamp(num(s.sp, 100) ?? 0, 0, 12),
    g: s.g !== 0,
    dk: clamp(num(s.dk, 100) ?? 0, 0, 30),
    po: POSE_FROM[s.po] || 'auto',
    hk: HELD_KINDS.has(s.hk) ? s.hk : null,
    hl: typeof s.hl === 'string' && (Object.prototype.hasOwnProperty.call(HELMETS, s.hl) || s.hl === 'casco_gara') ? s.hl : null,
    ph: s.ph === 1, // telefono in mano alla guida
    lg: s.lg === 1, // bagaglio a mano nella sinistra
    v: cleanVehicle(s.v),
    ps: s.v ? null : cleanPs(s.ps), // passeggero sul mezzo di un amico: { d: guidatore, u: mezzo, s: posto }
  };
}

function cleanParked(p) {
  const v = cleanVehicle(p);
  if (!v) return null;
  const x = num(p.x, 9000), y = num(p.y, 600), z = num(p.z, 9000);
  if (x == null || y == null || z == null) return null;
  return { ...v, x, y, z, h: num(p.h, 100) ?? 0 };
}

/** Pacchetto del buffer già ripulito (una volta sola). */
function cleaned(entry) {
  if (entry.c === undefined) entry.c = cleanState(entry.s);
  return entry.c;
}

function blend(A, B, k) {
  if (!A || !B) return B || A;
  if (A.hid || B.hid || A.w !== B.w || A.a !== B.a || Math.hypot(B.x - A.x, B.z - A.z) > SNAP_DIST) return k < 0.5 ? A : B;
  const base = k < 0.5 ? A : B;
  const s = { ...base, x: lerp(A.x, B.x, k), y: lerp(A.y, B.y, k), z: lerp(A.z, B.z, k), f: lerpAngle(A.f, B.f, k), sp: lerp(A.sp, B.sp, k) };
  if (A.v && B.v && A.v.u === B.v.u) {
    s.v = {
      ...base.v, sp: lerp(A.v.sp, B.v.sp, k), st: lerp(A.v.st, B.v.st, k), ln: lerp(A.v.ln, B.v.ln, k),
      wh: lerp(A.v.wh, B.v.wh, k), so: lerp(A.v.so, B.v.so, k),
    };
  }
  return s;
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
    this.mesh = mesh;
    this.anim = new HumanAnimator(mesh);
    this.height = opts.height || 1.76;
    const held = this.held, helmet = this.helmet;
    this.held = this.helmet = undefined; // forza il ridisegno sul nuovo modello
    this.setHeld(held || null);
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

  setHeld(kind) {
    if (this.held === kind) return;
    if (this.heldMesh) {
      if (this.heldMesh.parent) this.heldMesh.parent.remove(this.heldMesh);
      disposeObject3D(this.heldMesh);
      this.heldMesh = null;
    }
    this.held = kind;
    if (kind) {
      this.heldMesh = makeHeldItem(kind);
      holdNodeFor(this.mesh, kind).add(this.heldMesh); // pistola nella mano del lato −X, come per il giocatore
    }
  }

  /** Bagaglio a mano dell'amico (mano sinistra), visibile solo a piedi. */
  setLuggage(on) {
    on = !!on;
    if (!!this.luggage === on) return;
    this.luggage = on;
    const hold = this.mesh.userData.holdL;
    if (this.luggageMesh) { hold.remove(this.luggageMesh); disposeObject3D(this.luggageMesh); this.luggageMesh = null; }
    if (on) { this.luggageMesh = makeHeldItem('suitcase'); hold.add(this.luggageMesh); }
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

  hide() {
    if (this.carKey) this.leaveCar();
    this.leaveSeat();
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
    if (s.v) {
      this.leaveSeat();
      this.updateDriving(s, dt);
    } else if (!(s.ps && this.updatePassenger(s, dt))) {
      this.leaveSeat();
      this.updateOnFoot(s, dt);
    }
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
      m.rotation.set(-Math.PI / 2, 0, 0, 'YXZ');
      m.rotation.y = s.f;
    } else m.rotation.set(0, s.f, 0);
    const ik = s.an.startsWith('play_') ? s.an.slice(5) : null;
    this.setInstrument(isMusicKind(ik) ? ik : null);
    this.setHeld(this.instrKind ? null : s.hk);
    this.setLuggage(!this.instrKind && s.lg && (s.po === 'auto' || s.po === 'stand') && s.hk !== 'pistol');
    this.anim.update(dt, { speed: s.sp, grounded: s.g, state: s.an, drinkT: s.dk, lean: 0, pedal: null, luggage: s.lg && s.po === 'auto' && s.hk !== 'pistol', grip: s.hk === 'pistol' ? 'pistol' : null });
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
    car.world = s.w;
    car.np = !!s.v.np;
    car.seen = nowMs();
    rp.updateCarLook(car, s.v);
    rp.syncHealth(car, s.v.hp);
    const v = car.v;
    car.pose = { x: s.x, y: s.y, z: s.z, h: s.f, sp: s.v.sp, st: s.v.st, ln: s.v.ln, wh: s.v.wh, so: s.v.so, fa: s.v.fa, bl: s.v.bl || 0 };
    v.applyRemotePose(car.pose, dt);
    v.setLights(Math.floor(s.v.li / 2), s.v.li % 2 === 1);
    v.mesh.visible = true;
    this.setBody(false);
    this.setHeld(s.ph ? 'phone' : null);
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
        rideStyle: v.rideStyle, kick: s.v.kk ? this.kickPhase : null, signal: arm,
      });
    } else {
      // Auto: seduto al posto di guida (sedile regolato su di lui), figlio della scocca dell'auto
      const fit = v.fitDriver(m);
      if (m.parent !== v.cabin) {
        v.cabin.add(m);
        m.rotation.set(0, 0, 0);
      }
      if (fit) { v.seatDriver(fit); m.position.copy(fit.meshPos); }
      m.visible = true;
      v.setCabinReveal(s.ph ? 1 : 0); // con il telefono in mano i vetri si schiariscono (come per il giocatore)
      this.anim.update(dt, { speed: 0, grounded: true, state: 'drive', look: clamp(-s.v.st * 0.5, -0.4, 0.4), steer: s.v.st, phone: s.ph, drive: v.driverPose(fit) });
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
    audio.remoteHornStop(id);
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
      accent: sv.ac, number: sv.n, tune: sv.tu, health: sv.hp,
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
    const key = `${sv.c}|${JSON.stringify(sv.tu)}`;
    if (key === car.look) return;
    car.look = key;
    const v = car.v;
    v.color = sv.c;
    v.tune = { ...DEFAULT_TUNE, ...sv.tu };
    v.applyTune();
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
    if (a === 'x' || (!v && pl.pose === 'hidden')) { st.hid = 1; return st; }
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
      if (v.kicking) st.v.kk = 1;
      if (v.accent != null) st.v.ac = v.accent;
      if (v.number != null) st.v.n = v.number;
      if (v.parkedOrigin) st.v.o = [r2(v.parkedOrigin.x), r2(v.parkedOrigin.z)];
      if (v.owner === 'race' || v.owner === 'exam') st.v.np = 1; // in gara o all'esame niente passeggeri
      return st;
    }
    const f = pl.feet;
    const ai = pl.animInput || {};
    Object.assign(st, {
      x: r2(f.x), y: r2(f.y), z: r2(f.z), f: r3(pl.facing), po: POSE_TO[pl.pose] || 'a',
      an: ai.state || 'auto', sp: r2(ai.speed || 0), g: ai.grounded === false ? 0 : 1, dk: r2(ai.drinkT || 0),
      hk: pl.heldKind || null, hl: pl.helmetId || null, lg: pl.luggage ? 1 : 0,
    });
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
      out.push(o);
      if (out.length >= MP_PARKED_MAX) break;
    }
    return out;
  }

  sendLocal(dt) {
    const g = this.game;
    const period = 1 / MP_SEND_HZ;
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
    if (!this.avatars.size && !this.cars.size) return;
    const now = nowMs();
    const renderT = now - INTERP_DELAY;
    const myWorld = g.worldKey;
    const myArea = g.mpArea();
    // Finestre del Grand Hotel: dalla hall si vedono gli amici all'aperto, dalla strada quelli al piano terra della hall
    const portal = g.portal && g.portal.active ? g.portal : null;
    const peek = portal ? portal.peekArea() : null;
    for (const av of this.avatars.values()) {
      const rec = multiplayer.peers.get(av.id);
      const s = rec ? sampleAt(rec, renderT) : null;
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
      audio.engineUpdate(id, sp, car.v.spec.maxSpeed, throttle, null, Math.max(0, 1 - d / ENGINE_RANGE) * 0.8);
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
  }
}
