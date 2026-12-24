// Portafoglio: oggetto dell'inventario che si apre davvero tra le mani del personaggio. La sinistra lo tiene aperto, la
// destra sfila le banconote, la carta d'identità, la tessera sanitaria, la patente o la carta di credito (cinematica
// inversa in characters.js, modelli e immagini in walletart.js). Nel pannello accanto si sceglie cosa tirare fuori;
// chiuso il portafoglio, documento o contanti restano nella mano destra e i contanti si danno alle persone con [E].
// In macchina, in sella o in altre pose resta il solo pannello: si prende e si ripone senza gesto.
import * as THREE from 'three';
import { itemInfo } from './items.js';
import { makePerson, HumanAnimator } from './characters.js';
import { lookFromOutfit } from './player.js';
import {
  CARD, CARD_ITEMS, CARD_TYPES, CASH_OFF, CASH_TOP, HALF, NOTES, NOTE_VALUES, PINCH_ANGLE, THUMB_AT, WalletModel, cardCanvas, cardGrasp, cardOfItem, isPaper,
  noteCanvas, setLocalOwner, slabGoal, slabPose, slotTop, slotZ,
} from './walletart.js';
import { gameDate } from './calendar.js';
import { setPaper } from './papers.js';
import { LICENSE_ORDER } from './licenses.js';
import { formatMoney, getCity } from './birthdata.js';
import { audio } from './audio.js';
import { disposeObject3D } from './ui.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const dmy = (d) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
const later = (d, years) => new Date(d.getFullYear() + years, d.getMonth(), d.getDate());
function hashOf(str) {
  let h = 2166136261;
  for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

/* ---------------------------------------------------------------------------------------------------------------
   Fotografie: il personaggio vero, ripreso davanti a un fondale (fototessera dei documenti, foto ricordo)
   --------------------------------------------------------------------------------------------------------------- */
const SHOTS = new Map(); // chiave → canvas | promessa
/**
 * Fotografa i personaggi (people = [{ look, x, z, ry }]) e ritorna una promessa con il canvas w × h. Gli shader si
 * preparano prima (compileAsync), poi lo scatto usa per un istante un angolo dello schermo di gioco, ridisegnato
 * subito dopo dal fotogramma successivo.
 */
export function photograph(renderer, key, people, { w, h, bg, eye, look, fov }) {
  if (SHOTS.has(key)) return Promise.resolve(SHOTS.get(key));
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(fov, w / h, 0.05, 30);
  scene.background = new THREE.Color(bg);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xa9a49c, 2.3));
  const sun = new THREE.DirectionalLight(0xfff4e6, 2.1);
  sun.position.set(-1.6, 3.2, 3.4);
  scene.add(sun);
  for (const p of people) {
    const m = makePerson(p.look), a = new HumanAnimator(m);
    for (let i = 0; i < 12; i++) a.update(0.05, { speed: 0, grounded: true, state: 'auto' });
    m.position.set(p.x || 0, 0, p.z || 0);
    m.rotation.y = p.ry || 0;
    scene.add(m);
  }
  scene.updateMatrixWorld(true);
  cam.position.set(...eye);
  cam.lookAt(...look);
  const shoot = () => {
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    const R = renderer, el = R.domElement, pr = R.getPixelRatio(), view = new THREE.Vector4(), cut = new THREE.Vector4();
    const k = Math.min(1, el.width / w, el.height / h), pw = Math.floor(w * k), ph = Math.floor(h * k);
    const was = { ex: R.toneMappingExposure, st: R.getScissorTest(), rt: R.getRenderTarget() };
    R.getViewport(view); R.getScissor(cut);
    try {
      R.setRenderTarget(null);
      R.toneMappingExposure = 1;
      R.setViewport(0, 0, pw / pr, ph / pr);
      R.setScissor(0, 0, pw / pr, ph / pr);
      R.setScissorTest(true);
      R.render(scene, cam);
      out.getContext('2d').drawImage(el, 0, el.height - ph, pw, ph, 0, 0, w, h);
    } finally {
      R.toneMappingExposure = was.ex;
      R.setScissorTest(was.st);
      R.setViewport(view);
      R.setScissor(cut);
      R.setRenderTarget(was.rt);
      disposeObject3D(scene);
    }
    SHOTS.set(key, out);
    if (SHOTS.size > 10) SHOTS.delete(SHOTS.keys().next().value);
    return out;
  };
  const ready = typeof renderer.compileAsync === 'function' ? renderer.compileAsync(scene, cam).catch(() => null) : Promise.resolve();
  return ready.then(shoot).catch(() => null);
}

/* ---------------------------------------------------------------------------------------------------------------
   Regia delle mani: compatibile con il «pasto» dell'animatore (HumanAnimator: eat = { rig, i, t })
   --------------------------------------------------------------------------------------------------------------- */
const LEFT_A = 0.98, LEFT_Q = { x: -HALF.w + 0.021, y: -0.017, z: 0.0024 }; // dita e pollice della sinistra sull'anta sinistra
const RIGHT_AT = V(HALF.w - 0.02, -0.013, 0.0086); // pollice della destra sul bordo dell'anta destra
const PULL = 0.052; // quanto si sfila una tessera prima di portarla davanti agli occhi
const EYE = V(0, 0.672, 0.1); // occhi nello spazio del busto
const AT = V(0.03, 0.335, 0.335); // piega del portafoglio aperto davanti al petto
const NOTE_IN = 0.0115, NOTE_DOWN = 0.0035;
const ELBOW = { side: -0.45, slot: -0.6, show: -0.85 }; // gomito destro in fuori: la mano arriva di lato, dita orizzontali
const _p = V(), _ax = V(0, 0, 1), _q = new THREE.Quaternion(), _hp = V(), _hq = new THREE.Quaternion(), _tp = V(), _m = new THREE.Matrix4(), _x = V(), _y = V(), _z = V(), _e = new THREE.Euler();
/** Orientamento di un oggetto piatto in P con il fronte verso gli occhi e l'alto lontano dal busto; roll = inclinazione nel piano. */
function facing(P, out, roll = 0) {
  _z.copy(EYE).sub(P).normalize();
  _y.set(0, 0.25, 1).addScaledVector(_z, -(0.25 * _z.y + _z.z)).normalize();
  _x.crossVectors(_y, _z);
  out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
  if (roll) out.multiply(_q.setFromAxisAngle(_ax, roll));
  return out;
}
const goalSlot = () => ({ H: V(), Q: new THREE.Quaternion(), p: V(), s: 0 });
/** Braccia a riposo lungo i fianchi e mano nella tasca posteriore sinistra. */
const REST = { H: V(-0.27, -0.13, 0.05), Q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, 0, 1), V(0, 1, 0), V(-1, 0, 0))) };
const POCKET = { H: V(0.245, -0.07, -0.06), Q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, 0, -1), V(0, 1, 0), V(1, 0, 0))) };

class WalletRig {
  constructor(model) {
    this.model = model;
    this.id = 'wallet';
    this.two = true;
    this.bites = 1;
    this.off = model.root;
    this.offGrasp = cardGrasp(0.0074);
    this.grasp = null;
    this.raise = 0; // 0 = nella tasca, 1 = davanti al petto
    this.open = 0;
    this.steps = [];
    this.at = 'rest';
    this.step = null;
    this.t = 0;
    this.W = { pos: V(), quat: new THREE.Quaternion() }; // portafoglio vero nello spazio del busto (dopo i limiti del polso)
    this.a = goalSlot(); this.b = goalSlot();
    slabPose(-1, LEFT_A, LEFT_Q.x, LEFT_Q.y, LEFT_Q.z, model.root.position, model.root.quaternion);
    this.hold = { pos: model.root.position.clone(), quat: model.root.quaternion.clone() };
  }

  get busy() { return !!this.step || this.steps.length > 0; }

  /** Accoda un movimento della destra: verso la posa `to` in `dur` secondi; start ed end sono azioni facoltative. */
  go(to, dur, { start = null, end = null } = {}) { this.steps.push({ to, dur, start, end }); }

  update(dt) {
    if (!this.step && this.steps.length) {
      this.step = this.steps.shift();
      this.t = 0;
      if (this.step.start) this.step.start();
    }
    if (this.step) {
      this.t = Math.min(1, this.t + dt / this.step.dur);
      if (this.t >= 1) { const s = this.step; this.at = s.to; this.step = null; if (s.end) s.end(); }
    }
    const tight = /^(show|out)/.test(this.at) && !(this.step && !/^(show|out)/.test(this.step.to));
    this.grasp = this.at === 'rest' && !(this.step && this.step.to !== 'rest') ? null : cardGrasp(tight ? 0.001 : 0.0112);
  }

  head(i, t, out) {
    const k = ease(this.raise);
    out.headX = 0.42 * k; out.spineX = 0.03 * k; out.jaw = out.pucker = 0;
    out.look = 1 - 0.85 * k;
    return out;
  }

  /** Posa della destra: bersaglio della cinematica inversa scritto in out. */
  goal(name, out) {
    if (name === 'rest') { out.H.copy(REST.H); out.Q.copy(REST.Q); out.p.set(0, 0, 0); out.s = 0; return out; }
    const W = this.W;
    if (name === 'show') {
      _tp.set(0.086, 0.116, 0.05).applyQuaternion(W.quat).add(W.pos); // punto del pollice
      facing(_tp, _hq, 0.04);
      slabGoal(out, 1, PINCH_ANGLE, THUMB_AT, _p.copy(_tp).sub(_z.set(THUMB_AT.x, THUMB_AT.y, 0).applyQuaternion(_hq)), _hq, ELBOW.show);
      return out;
    }
    const [kind, key] = name.split(':'), R = this.model.right;
    _hq.copy(W.quat).multiply(R.quaternion);
    if (kind === 'side') _tp.copy(RIGHT_AT);
    else if (key === 'cash') _tp.set(NOTES[this.note || 50][0] / 2000 + CASH_OFF - NOTE_IN, CASH_TOP - NOTE_DOWN, -0.0016);
    else { const k = Number(key); _tp.set(HALF.w / 2 + 0.0005 + THUMB_AT.x, slotTop(k) - CARD.h / 2000 + THUMB_AT.y, slotZ(k) + 0.0006); }
    if (kind === 'out') _tp.y += PULL;
    _tp.applyQuaternion(R.quaternion).add(R.position).applyQuaternion(W.quat).add(W.pos);
    slabGoal(out, 1, PINCH_ANGLE, THUMB_AT, _p.copy(_tp).sub(_z.set(THUMB_AT.x, THUMB_AT.y, 0).applyQuaternion(_hq)), _hq, kind === 'side' ? ELBOW.side : ELBOW.slot);
    return out;
  }

  arms(i, t, mouth, o, solveOff) {
    const L = o.off, k = ease(this.raise), arc = Math.sin(Math.PI * k);
    // Sinistra: dalla tasca posteriore al petto
    slabGoal(L, -1, LEFT_A, LEFT_Q, AT, facing(AT, _hq, 0), -0.05);
    L.H.lerpVectors(POCKET.H, _hp.copy(L.H), k);
    L.H.x += 0.07 * arc; L.H.z += 0.05 * arc;
    L.Q.copy(_hq.copy(POCKET.Q).slerp(L.Q, k));
    L.p.multiplyScalar(k);
    const H = solveOff(L), W = this.W;
    W.quat.copy(H.quat).multiply(this.hold.quat);
    W.pos.copy(this.hold.pos).applyQuaternion(H.quat).add(H.pos);
    // Destra: movimento in corso tra due pose, con un piccolo arco verso chi guarda
    const m = o.main;
    this.goal(this.at, this.a);
    if (!this.step) { m.H.copy(this.a.H); m.Q.copy(this.a.Q); m.p.copy(this.a.p); m.s = this.a.s; return; }
    this.goal(this.step.to, this.b);
    const e = ease(this.t), out = Math.sin(Math.PI * e) * (this.at === 'show' || this.step.to === 'show' ? 0.02 : /^out|^grab/.test(this.at) && /^out|^grab/.test(this.step.to) ? 0 : 0.035);
    m.H.lerpVectors(this.a.H, this.b.H, e).addScaledVector(_z.set(0, 0, 1).applyQuaternion(W.quat), out);
    m.Q.copy(this.a.Q).slerp(this.b.Q, e);
    m.p.lerpVectors(this.a.p, this.b.p, e);
    m.s = this.a.s + (this.b.s - this.a.s) * e;
  }
}

/* ---------------------------------------------------------------------------------------------------------------
   Servizio
   --------------------------------------------------------------------------------------------------------------- */
const CARD_NAME = { id: 'Carta d\'identità', license: 'Patente di guida', health: 'Tessera sanitaria', bank: 'Carta di credito' };
const EMPTY = {
  license: 'Nessuna patente: gli esami si prenotano in Motorizzazione.',
  bank: 'Nessuna carta: apri un conto in banca per averla.',
};

export class WalletService {
  constructor(game) {
    this.game = game;
    this.isOpen = false;
    this.rig = null; // regia delle mani (null = solo pannello)
    this.model = null;
    this.hand = 0; // contanti in mano (fanno parte di state.cash)
    this.lastCash = game.state.cash;
    this.view = 0; // inquadratura ravvicinata: 0 = camera di gioco, 1 = sul portafoglio
    this.leaving = 0;
    this.back = {}; // tessere girate sul retro
    this.pin = false;
    this.photo = null;
    this.memory = null;
    this.address = null;
    this.el = document.createElement('div');
    this.el.id = 'wallet-ui';
    this.el.className = 'hidden';
    document.body.appendChild(this.el);
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-wl]');
      if (b && !b.disabled) this.onAction(b.dataset.wl, b.dataset);
    });
    this._key = (e) => {
      if (!this.isOpen || !(e.code === 'Escape' || e.code === 'Tab')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) this.close();
    };
    window.addEventListener('keydown', this._key, true);
    this._camera = (dt, camera) => this.frame(dt, camera);
    this.owner();
    this.syncPassport(false);
  }

  /* ---------- Dati del titolare ---------- */
  /** Dati stampati su documenti e carte; `key` cambia solo quando cambia qualcosa. */
  owner() {
    const g = this.game, c = g.character, st = g.state, bd = c.birthday || { day: 1, month: 0 };
    let city = null;
    try { city = getCity(c.cityId); } catch (e) { city = g.homeCity || g.city; }
    const born = new Date(c.birthYear || new Date().getFullYear() - 18, bd.month || 0, bd.day || 1), h = hashOf(`${c.name}|${c.surname}|${c.birthYear}`);
    const L = 'ABCDEFGHJKLMNPRSTVWXYZ', issued = new Date(born.getFullYear() + 15, born.getMonth(), born.getDate() + 20 + (h % 200)), held = st.licenses.held;
    if (this.address === null && !g.abroad) this.address = g.homeDistrictName();
    const cats = LICENSE_ORDER.filter((k) => held[k]).map((k) => { const d = gameDate(c, Math.max(1, held[k].day || 1)); return { cat: k, from: dmy(d), to: dmy(later(d, 10)), auto: !!held[k].auto }; });
    const first = LICENSE_ORDER.filter((k) => held[k]).map((k) => Math.max(1, held[k].day || 1)).sort((a, b) => a - b)[0] || 1, lic = gameDate(c, first);
    const o = {
      name: c.name, surname: c.surname, sex: c.sex === 'f' ? 'f' : 'm', born: dmy(born), city: city ? city.city : '', country: city ? city.country : '', code: city ? city.code : '',
      height: `${(c.height || (c.sex === 'f' ? 1.66 : 1.78)).toFixed(2).replace('.', ',')} m`, address: this.address || (city ? city.city : ''),
      idNo: `CA${String(h % 100000).padStart(5, '0')}${L[(h >>> 17) % L.length]}${L[(h >>> 23) % L.length]}`,
      issued: st.docs.id.from ? dmy(gameDate(c, st.docs.id.from)) : dmy(issued), expires: dmy(gameDate(c, st.docs.id.to)),
      cats, licNo: `SFP${String((h >>> 3) % 10000000).padStart(7, '0')}${L[(h >>> 11) % L.length]}`, licFrom: dmy(lic), licTo: dmy(later(lic, 10)),
      healthNo: `80 ${String((h >>> 5) % 10000).padStart(4, '0')} ${String((h >>> 9) % 10000).padStart(4, '0')} ${String((h >>> 14) % 1000).padStart(3, '0')}`,
      healthTo: dmy(gameDate(c, st.docs.health.to)),
      bank: st.bank.account ? { last: String(1000 + ((h >>> 7) % 9000)), to: `${pad(born.getMonth() + 1)}/${String(born.getFullYear() + 23).slice(-2)}` } : null,
      photo: this.photo,
    };
    o.key = JSON.stringify([o.name, o.surname, o.sex, o.address, o.cats, !!o.bank, st.docs.id.to, st.docs.health.to, this.photo ? this.photoKey : 0]);
    if (!this._owner || this._owner.key !== o.key) { this._owner = o; setLocalOwner(o); }
    return this._owner;
  }

  /** Dati stampati sul passaporto (papers.js), se il Comune te l'ha rilasciato. */
  syncPassport(shoot = true) {
    const g = this.game, d = g.state.docs.passport, o = this.owner(), h = hashOf(`P|${o.idNo}`);
    if (shoot) this.takePhotos();
    setPaper('passport', d ? {
      ...o, key: `${o.key}|P${d.from}|${d.to}`, no: `YP${String(h % 10000000).padStart(7, '0')}`, code: 'SFP',
      issued: dmy(gameDate(g.character, d.from)), expires: dmy(gameDate(g.character, d.to)),
    } : null);
  }

  /** Fototessera e foto ricordo con mamma e papà: si scattano la prima volta che servono. */
  takePhotos() {
    const g = this.game, c = g.character, R = g.renderer, look = { ...lookFromOutfit(c, g.state.outfit), cap: null, glasses: false, hands: false }, tall = (look.height || 1.75) / 1.79;
    const key = `id|${JSON.stringify([look.sex, look.skin, look.hair, look.hairStyle, look.beard, look.shirt, look.height])}`;
    if (this.photoKey !== key) {
      this.photoKey = key;
      const y = 1.6 * tall;
      photograph(R, key, [{ look }], { w: 256, h: 324, bg: 0xdce4ea, eye: [0, y + 0.03, 1.55 * tall], look: [0, y, 0], fov: 21 }).then((img) => {
        if (!img || g.disposed || this.photoKey !== key) return;
        this.photo = img;
        this.owner();
        if (g.state.docs.passport) this.syncPassport(false);
        if (this.isOpen) { this.refreshCards(); this.paint(); }
      });
    }
    if (this.memory || this.memoryAsked) return;
    this.memoryAsked = true;
    const P = c.parents || {}, who = (p, sex, shirt, x, z) => ({ look: { height: (p && p.height) || (sex === 'f' ? 1.66 : 1.78), skin: p ? p.skin : c.skin, hair: p ? p.hair : c.hair, hairStyle: (p && p.hairStyle) || (sex === 'f' ? 'long' : 'short'), sex, shirt, sleeves: 'long', pants: 0x2c2c38 }, x, z, ry: -x * 0.5 });
    const kid = { look: { height: 1.12, skin: c.skin, hair: c.hair, hairStyle: c.sex === 'f' ? 'long' : 'short', sex: c.sex, shirt: 0xf2c14e, pants: 0x3f6fb5, child: true }, x: 0, z: 0.34 };
    photograph(R, `mem|${c.name}|${c.surname}|${c.skin}`, [who(P.mother, 'f', 0xc0607a, -0.27, 0), who(P.father, 'm', 0x3f6b8c, 0.27, -0.04), kid], { w: 560, h: 357, bg: 0xf0d9b4, eye: [0, 1.36, 2.5], look: [0, 1.33, 0], fov: 25 }).then((img) => {
      if (!img || g.disposed) return;
      // Stampa da album: tinta calda e bordo bianco
      const x = img.getContext('2d');
      x.fillStyle = 'rgba(214,150,70,0.16)'; x.fillRect(0, 0, img.width, img.height);
      x.strokeStyle = '#f6f1e6'; x.lineWidth = 22; x.strokeRect(0, 0, img.width, img.height);
      this.memory = img;
      if (this.model) this.model.setPhoto(img);
    });
  }

  /* ---------- Stato ---------- */
  /** Tessera in mano: 'id' | 'license' | 'health' | 'bank' | null. */
  get card() { return cardOfItem(this.game.state.equipped); }
  /** Contanti in mano (0 se non ne hai). */
  get cash() { return this.game.state.equipped === 'contanti' ? this.hand : 0; }
  /** La camera è alla distanza degli occhi: testa e collo si nascondono. */
  get closeup() { return !!this.rig && this.near; }
  has(type) { return this.game.state.has(CARD_ITEMS[type]); }

  /** Motivo per cui adesso non si può aprire ('' = si può). */
  whyNot() {
    const g = this.game, pl = g.player;
    if (g.meal.active) return 'Hai le mani occupate: finisci prima di mangiare.';
    if (g.transitioning || g.action || g.knockdown || g.paradise || g.inferno) return 'Finisci prima quello che stai facendo.';
    if (g.driving && (g.driving.owner === 'race' || g.driving.owner === 'exam')) return 'Durante la prova il portafoglio resta in tasca.';
    if (g.cameraOverride && g.cameraOverride !== this._camera) return 'Finisci prima quello che stai facendo.';
    if (pl.workState === 'type') return 'Finisci prima quello che stai facendo.';
    return '';
  }

  /** Il gesto si vede: in piedi o seduto, con le mani libere. */
  get handsFree() {
    const g = this.game, pl = g.player;
    return !!pl.mesh.userData.handRigs && (pl.pose === 'auto' || pl.pose === 'sit') && !pl.workState && !pl.poseState && !g.driving && !g.passenger.active
      && !(g.taxi && (g.taxi.riding || g.taxi.state === 'boarded')) && !g.taxiRide.active && (pl.pose === 'sit' || pl.grounded);
  }

  open() {
    const g = this.game, pl = g.player;
    if (this.isOpen) return true;
    const why = this.whyNot();
    if (why) { g.toast(why, 2200); return false; }
    if (g.tabMenu.phoneOpen) g.tabMenu.closePhone(true);
    if (g.tabMenu.isOpen) g.closeTabMenu();
    if (this.leaving) this.finish();
    this.isOpen = true;
    this.back = {};
    this.pin = false;
    this.takePhotos();
    g.openUi('wallet');
    pl.aiming = false;
    this.el.classList.toggle('flat', !this.handsFree);
    this.build();
    this.el.classList.remove('hidden');
    if (this.handsFree) this.startRig();
    audio.leather();
    return true;
  }

  startRig() {
    const g = this.game, pl = g.player, c = g.character, o = this.owner();
    this.model = new WalletModel({ seed: hashOf(`${c.name}${c.surname}`) % 97, initials: `${(c.name || ' ')[0]}.${(c.surname || ' ')[0]}.`, photo: this.memory });
    this.model.root.userData.keep = true; // setHeld non la tocca
    this.model.setCards(this.inside(), o);
    this.model.setCash(g.state.cash - this.cash);
    this.model.setOpen(0);
    this.model.root.visible = false;
    pl.parkLuggage(true);
    this.rig = new WalletRig(this.model);
    // In mano resta solo ciò che viene dal portafoglio: un attrezzo o un'arma torna a posto alla chiusura
    const kind = this.wanted();
    pl.forcedHeld = kind;
    pl.setHeld(kind);
    this.have = kind;
    this.rig.at = kind ? 'show' : 'rest';
    if (!kind) this.rig.go('side', 0.5);
    pl.mesh.userData.holdOff.add(this.model.root);
    this.t = 0;
    this.baseFov = g.settings.fov;
    g.cameraOverride = this._camera;
  }

  /** Tipo di oggetto in mano secondo lo stato ('card:id', 'cash:70' o null). */
  wanted() {
    const t = this.card;
    if (t && this.has(t)) return `card:${t}`;
    return this.cash > 0 ? `cash:${this.cash}` : null;
  }

  inside() { return Object.fromEntries(CARD_TYPES.map((t) => [t, this.has(t) && this.have !== `card:${t}` && !(this.have === undefined && this.card === t)])); }

  close(now = false) {
    if (!this.isOpen) return;
    const g = this.game;
    this.isOpen = false;
    this.el.classList.add('hidden');
    if (this.rig) { this.settle(); this.leaving = 1; }
    g.closeUi('wallet');
    audio.leather();
    if (now || !this.rig) this.finish();
    const st = g.state;
    if (st.equipped === 'contanti' && this.hand > 0) g.toast(`Hai ${formatMoney(this.hand)} in mano: avvicinati a una persona per darglieli.`, 3000);
    else if (this.card) g.toast(`${CARD_NAME[this.card]} in mano: per riporla riapri il portafoglio.`, 2600);
  }

  /** Porta subito la scena allo stato scelto (chiusura durante un gesto). */
  settle() {
    const r = this.rig, kind = this.wanted();
    r.steps.length = 0;
    if (this.have !== kind) { this.take(kind); this.flipNow(); }
    if (r.step) r.step = null;
    r.at = kind ? 'show' : r.at === 'rest' ? 'rest' : 'side';
    if (!kind) r.go('rest', 0.34);
  }

  /** Fine: portafoglio in tasca, camera e mani di nuovo al gioco. */
  finish() {
    const g = this.game, pl = g.player;
    this.leaving = 0;
    this.view = 0;
    if (g.cameraOverride === this._camera) g.cameraOverride = null;
    if (!this.rig) return;
    if (pl.eat && pl.eat.rig === this.rig) pl.eat = null;
    this.rig = null;
    this.model.dispose();
    this.model = null;
    this.have = undefined;
    pl.forcedHeld = undefined;
    pl.updateHeld(g.state.equipped);
    pl.parkLuggage(false);
  }

  update(dt) {
    const g = this.game, st = g.state, pl = g.player;
    // I contanti in mano si spendono per primi; un altro oggetto impugnato li rimette nel portafoglio
    if (this.hand > 0) {
      if (st.cash < this.lastCash) this.hand = Math.max(0, this.hand - (this.lastCash - st.cash));
      if (st.equipped !== 'contanti') this.hand = 0;
      this.hand = Math.min(this.hand, Math.max(0, Math.floor(st.cash)));
      if (this.hand !== pl.cashInHand) {
        pl.cashInHand = this.hand;
        if (st.equipped === 'contanti') { if (!this.hand) st.equipped = null; if (!this.rig) pl.updateHeld(st.equipped); }
      }
    }
    this.lastCash = st.cash;
    this.updateHanding(dt);
    if (!this.isOpen && !this.leaving) return;
    if (this.isOpen && (g.knockdown || g.transitioning || g.paradise || g.inferno || (this.rig && !this.handsFree))) { this.close(true); return; }
    const r = this.rig;
    if (!r) return;
    this.t += dt;
    if (this.leaving) {
      this.leaving = Math.max(0, this.leaving - dt / 0.62);
      r.open = Math.max(0, r.open - dt / 0.26);
      r.raise = Math.max(0, r.raise - dt / 0.6);
      if (this.leaving <= 0 || g.knockdown || g.transitioning) { this.finish(); return; }
    } else {
      if (this.t > 0.26) r.raise = Math.min(1, r.raise + dt / 0.62);
      if (this.t > 0.6) r.open = Math.min(1, r.open + dt / 0.42);
    }
    this.model.root.visible = r.raise > 0.02;
    this.model.setOpen(ease(r.open));
    r.update(dt);
    if (this.isOpen && !r.busy && r.open >= 1) this.gesture();
    this.updateFlip(dt);
    if (pl.heldMesh && pl.heldMesh.userData.fan) {
      const k = r.at === 'show' ? 1 - (r.step ? ease(r.t) : 0) : r.step && r.step.to === 'show' ? ease(r.t) : 0;
      pl.heldMesh.userData.fan(this.leaving ? 1 : k);
    }
    pl.eat = this.leaving && r.raise < 0.35 ? null : { rig: r, i: 0, t: 0 };
  }

  /** Se ciò che hai in mano non è ciò che hai scelto, la destra lo ripone e sfila quello giusto. */
  gesture() {
    const r = this.rig, want = this.wanted();
    if (want === this.have) return;
    const slot = (kind) => (kind.startsWith('cash') ? 'cash' : String(CARD_TYPES.indexOf(kind.slice(5))));
    const noteOf = (kind) => { const a = Number(kind.slice(5)); return NOTE_VALUES.find((v) => v <= a) || 5; };
    if (this.have) {
      const k = slot(this.have);
      if (k === 'cash') r.note = noteOf(this.have);
      r.go(`out:${k}`, 0.3);
      r.go(`grab:${k}`, 0.24, { end: () => { this.take(null); audio.paper(); } });
      if (!want) { r.go('side', 0.3); return; }
    }
    const k = slot(want);
    r.go(`grab:${k}`, this.have ? 0.24 : 0.34, { start: () => { if (k === 'cash') r.note = noteOf(want); }, end: () => { this.take(want); audio.paper(); } });
    r.go(`out:${k}`, 0.3);
    r.go('show', 0.34);
  }

  /** Cambia davvero l'oggetto: dalla tasca alla mano o viceversa. */
  take(kind) {
    const pl = this.game.player;
    this.have = kind;
    pl.forcedHeld = kind;
    pl.setHeld(kind);
    this.flip = 0;
    this.flipTo = 0;
    if (kind && pl.heldMesh) this.flipBase = pl.heldMesh.quaternion.clone();
    this.model.setCards(this.inside(), this.owner());
    this.model.setCash(this.game.state.cash - (kind && kind.startsWith('cash') ? Number(kind.slice(5)) : 0));
  }

  /** Fronte e retro della tessera in mano. */
  updateFlip(dt) {
    const t = this.card, m = this.game.player.heldMesh;
    if (!t || !m || this.have !== `card:${t}` || !this.flipBase) return;
    this.flipTo = this.back[t] ? 1 : 0;
    if (this.flip === this.flipTo || (this.rig && this.rig.at !== 'show')) return;
    this.flip += Math.sign(this.flipTo - this.flip) * Math.min(Math.abs(this.flipTo - this.flip), dt / 0.42);
    m.quaternion.copy(this.flipBase).multiply(_q.setFromEuler(_e.set(0, Math.PI * ease(this.flip), 0)));
  }

  flipNow() {
    const t = this.card, m = this.game.player.heldMesh;
    if (!t || !m || !this.flipBase) return;
    this.flip = this.back[t] ? 1 : 0;
    m.quaternion.copy(this.flipBase).multiply(_q.setFromEuler(_e.set(0, Math.PI * this.flip, 0)));
  }

  /** Dopo la fototessera le tessere si ridisegnano. */
  refreshCards() {
    if (!this.model) return;
    this.model.setCards(this.inside(), this.owner());
    if (this.card && this.have === `card:${this.card}`) { const pl = this.game.player; pl.heldKind = null; pl.setHeld(this.have); this.flipBase = pl.heldMesh.quaternion.clone(); this.flipNow(); }
  }

  /* ---------- Inquadratura ---------- */
  frame(dt, camera) {
    const g = this.game, u = g.player.mesh.userData, r = this.rig;
    if (!r) return;
    const go = this.isOpen && this.t > 0.18;
    this.view = THREE.MathUtils.clamp(this.view + (go ? dt / 0.75 : -dt / 0.5), 0, 1);
    const k = ease(this.view), panel = this.isOpen ? this.el.firstElementChild : null;
    if (panel) this.share = THREE.MathUtils.clamp(panel.offsetWidth / window.innerWidth, 0, 0.6);
    const pf = this.share || 0.34, aspect = camera.aspect, head = u.head.scale.y || 1;
    // Occhi un po' arretrati; il portafoglio sta nella parte libera dello schermo, la tessera in mano sopra di lui
    const eye = _p.set(0.0, 0.69 * head, 0.055), at = _hp.copy(AT);
    facing(AT, _hq, 0);
    at.add(_tp.set(0.006, 0.036, 0.012).applyQuaternion(_hq));
    const d = eye.distanceTo(at), wide = Math.max(0.24 / 0.86 / (1 - pf), 0.255 * aspect), fov = THREE.MathUtils.clamp(2 * Math.atan(wide / (2 * d * aspect)) * THREE.MathUtils.RAD2DEG, 24, 62);
    at.add(_tp.set((pf / 2) * 2 * d * Math.tan((fov * THREE.MathUtils.DEG2RAD) / 2) * aspect, 0, 0).applyQuaternion(_hq));
    u.spine.updateWorldMatrix(true, false);
    u.spine.localToWorld(eye);
    u.spine.localToWorld(at);
    _m.lookAt(eye, at, _y.set(0, 1, 0));
    _hq.setFromRotationMatrix(_m);
    camera.position.lerp(eye, k);
    camera.quaternion.slerp(_hq, k);
    this.near = camera.position.distanceTo(eye) < 0.34;
    this._camera.fov = THREE.MathUtils.lerp(g.settings.fov, fov, k);
  }

  /* ---------- Azioni ---------- */
  onAction(a, d) {
    const g = this.game, st = g.state;
    if (a === 'close') { this.close(); return; }
    if (a === 'note') {
      const v = Number(d.v), had = this.cash;
      if (st.cash - had < v) { audio.error(); return; }
      this.hand = had + v;
      st.equipped = 'contanti';
      if (!this.rig) audio.paper();
    } else if (a === 'putcash') { this.hand = 0; if (st.equipped === 'contanti') st.equipped = null; if (!this.rig) audio.paper(); }
    else if (a === 'card') {
      if (!this.has(d.t)) return;
      const out = this.card === d.t;
      this.hand = 0;
      this.pin = false;
      st.equipped = out ? null : CARD_ITEMS[d.t];
      this.back = {};
      if (!this.rig) audio.paper();
    } else if (a === 'flip') { if (this.card) { this.back[this.card] = !this.back[this.card]; audio.paper(); } }
    else if (a === 'pin') { this.pin = !this.pin; audio.click(); }
    g.player.cashInHand = this.cash;
    if (!this.rig) g.player.updateHeld(st.equipped);
    this.sync();
  }

  /** Porge i contanti che hai in mano a una persona vicina: il braccio si allunga e, quando li prende, sono suoi. */
  give(npc) {
    if (!this.cash || this.handing) return;
    this.handing = { npc, t: 0 };
  }

  updateHanding(dt) {
    const h = this.handing, g = this.game, pl = g.player, st = g.state;
    if (!h) { if (pl.offer) pl.offer = Math.max(0, pl.offer - dt / 0.3); return; }
    const p = h.npc.pos, f = pl.feet, d = Math.hypot(p.x - f.x, p.z - f.z), amount = this.cash;
    if (!amount || d > 3.2 || pl.pose !== 'auto' || g.knockdown || g.driving || this.isOpen) { this.handing = null; return; }
    if (pl.speed < 0.4) { const a = Math.atan2(p.x - f.x, p.z - f.z) - pl.facing; pl.facing += Math.atan2(Math.sin(a), Math.cos(a)) * Math.min(1, dt * 9); }
    h.t += dt / 0.42;
    pl.offer = Math.min(1, h.t);
    if (h.t < 1.25) return;
    this.handing = null;
    if (!st.pay(amount)) return;
    this.hand = 0;
    this.lastCash = st.cash;
    pl.cashInHand = 0;
    st.equipped = null;
    pl.updateHeld(null);
    audio.cash();
    g.onDonate(h.npc, { kind: 'money', amount });
  }

  /* ---------- Pannello ---------- */
  build() {
    const cards = CARD_TYPES.map((t) => `
      <div class="wl-card" data-type="${t}">
        <button class="wl-face" data-wl="card" data-t="${t}"><canvas></canvas><span class="wl-none"></span></button>
        <div class="wl-acts"><button data-wl="card" data-t="${t}">Riponi</button><button data-wl="flip">Gira</button>${t === 'bank' ? '<button data-wl="pin">Mostra PIN</button>' : ''}</div>
      </div>`).join('');
    this.el.innerHTML = `<div class="wl-panel" role="dialog" aria-label="Portafoglio">
      <div class="wl-head"><b>Portafoglio</b><button class="wl-x" data-wl="close" aria-label="Chiudi">✕</button></div>
      <div class="wl-body">
        <div class="wl-money"><div class="wl-total"><span>Contanti</span><b></b></div><div class="wl-inhand"></div></div>
        <div class="wl-notes">${[...NOTE_VALUES].reverse().map((v) => `<button data-wl="note" data-v="${v}"><canvas></canvas><b data-notr>€ ${v}</b></button>`).join('')}</div>
        <div class="wl-stack">${cards}</div>
      </div>
      <p class="wl-tip">${this.handsFree ? 'Tocca una banconota o una tessera per tirarla fuori: resta nella mano destra quando chiudi.' : 'Adesso hai le mani occupate: quello che scegli lo avrai in mano appena saranno libere.'}</p>
    </div>`;
    this.el.querySelectorAll('.wl-notes button').forEach((b) => {
      const src = noteCanvas(Number(b.dataset.v)), c = b.querySelector('canvas');
      c.width = src.width / 2; c.height = src.height / 2;
      c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    });
    this.painted = {};
    this.sync();
  }

  /** Aggiorna testi e classi senza ricostruire il pannello (le transizioni restano fluide). */
  sync() {
    if (!this.isOpen) return;
    const st = this.game.state, E = (s) => this.el.querySelector(s), hand = this.cash, left = st.cash - hand;
    E('.wl-total b').textContent = formatMoney(left);
    const ih = E('.wl-inhand');
    ih.classList.toggle('on', hand > 0);
    ih.innerHTML = hand > 0 ? `<span>In mano</span><b>${formatMoney(hand)}</b><button data-wl="putcash">Rimetti a posto</button>` : (st.bank.account ? `<span>Conto in banca</span><b>${formatMoney(st.bank.balance)}</b>` : '');
    this.el.querySelectorAll('.wl-notes button').forEach((b) => { b.disabled = left < Number(b.dataset.v); });
    this.el.querySelectorAll('.wl-card').forEach((el) => {
      const t = el.dataset.type, has = this.has(t), on = has && this.card === t;
      el.classList.toggle('on', on);
      el.classList.toggle('none', !has);
      el.querySelector('.wl-none').textContent = has ? '' : EMPTY[t] || '';
      const pin = el.querySelector('[data-wl="pin"]');
      if (pin) pin.innerHTML = this.pin && st.bank.pin ? `PIN <b data-notr>${esc(st.bank.pin)}</b>` : 'Mostra PIN';
    });
    this.paint();
  }

  paint() {
    this.el.querySelectorAll('.wl-card').forEach((el) => {
      const t = el.dataset.type;
      if (!this.has(t)) return;
      const o = this.owner(), back = !!this.back[t], key = `${o.key}|${back}`;
      if (this.painted[t] === key) return;
      this.painted[t] = key;
      paintCard(el.querySelector('canvas'), t, o, back);
    });
  }

  /** Documenti veri per le altre finestre (reception dei saloni, posto di blocco, Motorizzazione): li disegna paintDocs. */
  docsHtml(types) {
    return `<div class="doc-cards">${types.map((t) => (this.has(t) ? `<canvas data-doc="${t}" role="img" aria-label="${CARD_NAME[t]}"></canvas>` : `<p class="doc-none">${EMPTY[t] || ''}</p>`)).join('')}</div>`;
  }

  /** Disegna i documenti di docsHtml dentro root (dopo la fototessera, di nuovo). */
  paintDocs(root) {
    this.takePhotos();
    const draw = () => root.querySelectorAll('canvas[data-doc]').forEach((c) => paintCard(c, c.dataset.doc, this.owner(), false));
    draw();
    if (!this.photo) setTimeout(draw, 900);
  }

  /** Oggetto del portafoglio che hai in mano, per l'inventario ('' = niente). */
  handLabel() {
    if (this.cash) return `${itemInfo('contanti').name}: ${formatMoney(this.cash)}`;
    return this.card ? CARD_NAME[this.card] : '';
  }

  dispose() {
    window.removeEventListener('keydown', this._key, true);
    if (this.rig) this.finish();
    this.isOpen = false;
    this.el.remove();
    setLocalOwner(null);
  }
}

/**
 * Portafoglio aperto tra le mani di un amico (multiplayer, chiamata da remoteplayers.js): stesso gesto del giocatore, con
 * le tessere senza i suoi dati. Ritorna l'ingresso `eat` dell'animatore oppure null.
 */
export function friendWallet(av, on, kind, dt) {
  let w = av.walletFx;
  if (!w) {
    if (!on || !av.mesh.userData.handRigs) return null;
    const model = new WalletModel({ seed: hashOf(String(av.id)) % 97 });
    model.setCards({ id: true, license: true, health: true, bank: true }, null);
    model.setCash(85);
    model.root.visible = false;
    w = av.walletFx = { model, rig: new WalletRig(model) };
    av.mesh.userData.holdOff.add(model.root);
  }
  const r = w.rig, to = isPaper(kind) ? 'show' : 'side';
  r.raise = THREE.MathUtils.clamp(r.raise + (on ? dt / 0.62 : -dt / 0.5), 0, 1);
  r.open = THREE.MathUtils.clamp(r.open + (on && r.raise > 0.55 ? dt / 0.42 : on ? 0 : -dt / 0.26), 0, 1);
  if (!on && r.raise <= 0) { dropFriendWallet(av); return null; }
  if (on && !r.busy && r.at !== to) r.go(to, 0.45);
  w.model.root.visible = r.raise > 0.02;
  w.model.setOpen(ease(r.open));
  r.update(dt);
  return !on && r.raise < 0.35 ? null : { rig: r, i: 0, t: 0 };
}
export function dropFriendWallet(av) {
  if (av.walletFx) av.walletFx.model.dispose();
  av.walletFx = null;
}

function paintCard(c, type, owner, back) {
  const src = cardCanvas(type, owner, back);
  c.width = src.width; c.height = src.height;
  c.getContext('2d').drawImage(src, 0, 0);
}
