// Controlli touch per smartphone e tablet: joystick virtuale, trascinamento per la telecamera e pulsanti dei tasti.
// Non cambia nulla per tastiera e mouse: i comandi touch scrivono negli stessi tasti di Input (keys/pressed) e nel
// movimento del mouse (mouseDX/mouseDY), quindi la logica del gioco resta una sola. L'interfaccia compare solo
// durante il gioco (niente dialoghi, mappa o scene) e solo se l'ultimo comando usato è stato un tocco: su un PC con
// schermo touch basta premere un tasto o muovere il mouse per nasconderla.

import { isTypingTarget } from './input.js';
import { loadSettings } from './settings.js';
import { multiplayer } from './multiplayer.js';

/** Dispositivo con schermo touch (smartphone, tablet, PC con schermo touch). */
export function isTouchDevice() {
  return typeof window !== 'undefined' && ('ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0);
}

/** Schermo touch come comando principale (niente mouse): l'interfaccia touch è attiva già all'avvio. */
function touchFirst() {
  if (!isTouchDevice()) return false;
  try { return window.matchMedia('(hover: none), (pointer: coarse)').matches; } catch (e) { return true; }
}

/** App installata a schermo intero: prova a bloccare l'orizzontale (i browser normali rifiutano, si ignora). */
function lockLandscape() {
  try {
    const o = screen.orientation;
    if (o && o.lock) o.lock('landscape').catch(() => {});
  } catch (e) { /* non supportato (iPhone, browser normale) */ }
}

const STICK_R = 58; // raggio utile del joystick (px)
const DEAD = 0.32; // zona morta delle direzioni
const RUN = 0.9; // oltre questa spinta si corre (SHIFT)
const LOOK_GAIN = 1.35; // pixel di trascinamento → movimento del mouse

/**
 * Pulsanti per modalità: [codice, etichetta, classi]. Il codice speciale 'stoppie' tiene CTRL + S,
 * 'tab' e 'pause' aprono inventario e mappa come TAB ed ESC.
 */
const BTN = {
  jump: ['Space', 'SALTA', 'tc-big'],
  interact: ['KeyE', 'E', 'tc-key'],
  vehicle: ['KeyF', 'F', 'tc-key'],
  gas: ['KeyW', 'GAS', 'tc-pedal tc-gas'],
  brake: ['KeyS', 'FRENO', 'tc-pedal tc-brake'],
  horn: ['KeyH', '📯', 'tc-small'],
  lights: ['KeyT', '💡', 'tc-small'],
  view: ['KeyV', '👁', 'tc-small'], // prima persona e ritorno
  wheelie: ['ShiftLeft', 'IMPENNA', 'tc-small tc-wide'],
  handbrake: ['ShiftLeft', 'FRENO A MANO', 'tc-small tc-wide tc-hb'],
  stoppie: ['stoppie', 'STOPPIE', 'tc-small tc-wide'],
  gearUp: ['KeyE', 'M+', 'tc-small'],
  gearDown: ['KeyQ', 'M−', 'tc-small'],
  exit: ['KeyF', 'F', 'tc-small'],
  left: ['KeyA', '◀', 'tc-steer-btn'],
  right: ['KeyD', '▶', 'tc-steer-btn'],
  glove: ['KeyO', '🗂️', 'tc-small'], // vano nel cruscotto: certificato di assicurazione
  // Frecce: Z sinistra, X quattro frecce, C destra (in bici e monopattino: braccio teso)
  blinkL: ['KeyZ', '⬅', 'tc-small tc-blink-btn'],
  hazard: ['KeyX', '⚠', 'tc-small tc-blink-btn'],
  blinkR: ['KeyC', '➡', 'tc-small tc-blink-btn'],
  // Pistola in mano a piedi: MIRA è un interruttore (come il tasto destro tenuto), SPARA è il tasto sinistro
  aim: ['act:aim', 'MIRA', 'tc-small tc-wide tc-aim'],
  fire: ['Mouse0', 'SPARA', 'tc-key tc-wide tc-fire'],
};

export class TouchControls {
  constructor(game) {
    this.game = game;
    this.input = game.input;
    this.supported = isTouchDevice();
    this.active = touchFirst();
    if (this.active) lockLandscape();
    this.visible = false;
    this.mode = '';
    this.held = new Map(); // codice → numero di fonti che lo tengono premuto
    this.stick = null; // { id, x0, y0, x, y, keys:Set }
    this.look = null; // { id, x, y }
    this.aimOn = false; // mira della pistola accesa con MIRA
    this.disposed = false;
    if (!this.supported) return;
    document.body.classList.toggle('touch-play', this.active);
    this.build();
    // Un tasto vero spegne i comandi touch, ma non mentre scrivi in un campo (tastiera del telefono: chat, «Cerca…»)
    this._onKey = (e) => { if (e.isTrusted && this.active && !isTypingTarget(e.target)) this.setActive(false); };
    this._onPointer = (e) => {
      if (e.pointerType === 'touch' || e.pointerType === 'pen') {
        if (!this.active) this.setActive(true);
        // Un campo di testo rimasto attivo (chat, codice stanza) non deve bloccare i comandi: toccando il gioco perde il fuoco
        const t = e.target;
        const onGame = t && t.closest && (t.closest('#touch-ui') || t.id === 'game-canvas');
        if (onGame && isTypingTarget(document.activeElement)) document.activeElement.blur();
        // Avviso «Clicca per iniziare/riprendere»: con un tocco si gioca subito (senza Pointer Lock)
        const g = this.game;
        if (g.el && !g.el.ctp.classList.contains('hidden') && !g.disposed) g.requestLock();
      }
      else if (e.pointerType === 'mouse' && this.active) this.setActive(false);
    };
    this._onMouseMove = (e) => { if (this.active && document.pointerLockElement && (e.movementX || e.movementY)) this.setActive(false); };
    window.addEventListener('keydown', this._onKey, true);
    window.addEventListener('pointerdown', this._onPointer, true);
    window.addEventListener('mousemove', this._onMouseMove, true);
  }

  /* ---------------- Interfaccia ---------------- */
  build() {
    const root = document.createElement('div');
    root.id = 'touch-ui';
    root.className = 'hidden';
    root.setAttribute('aria-hidden', 'true');
    root.innerHTML = `
      <div class="tc-zone tc-zone-left"></div>
      <div class="tc-zone tc-zone-right"></div>
      <div class="tc-stick-base"><div class="tc-stick-knob"></div></div>
      <div class="tc-stick-hint"><span></span></div>
      <div class="tc-top">
        <button type="button" class="tc-btn tc-round" data-act="tab" aria-label="Inventario">🎒</button>
        <button type="button" class="tc-btn tc-round hidden" data-act="chat" aria-label="Chat">💬</button>
        <button type="button" class="tc-btn tc-round" data-act="pause" aria-label="Pausa">⏸</button>
      </div>
      <div class="tc-right"></div>
      <div class="tc-extra"></div>
      <div class="tc-steer hidden"></div>
      <div class="tc-blink hidden"></div>
      <div class="tc-rotate"><span>📱↻</span><b>Ruota il telefono in orizzontale</b></div>`;
    document.body.appendChild(root);
    this.root = root;
    this.zoneL = root.querySelector('.tc-zone-left');
    this.zoneR = root.querySelector('.tc-zone-right');
    this.base = root.querySelector('.tc-stick-base');
    this.knob = root.querySelector('.tc-stick-knob');
    this.hint = root.querySelector('.tc-stick-hint');
    this.right = root.querySelector('.tc-right');
    this.extra = root.querySelector('.tc-extra');
    this.steer = root.querySelector('.tc-steer');
    this.blink = root.querySelector('.tc-blink');
    this.chatBtn = root.querySelector('[data-act="chat"]');

    // Joystick: compare dove appoggi il pollice nella metà sinistra
    this.zoneL.addEventListener('pointerdown', (e) => {
      if (this.stick || !this.touchLike(e)) return;
      e.preventDefault();
      try { this.zoneL.setPointerCapture(e.pointerId); } catch (err) { /* puntatore già rilasciato */ }
      this.stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, keys: new Set() };
      this.base.style.left = `${e.clientX}px`;
      this.base.style.top = `${e.clientY}px`;
      this.base.classList.add('on');
      this.hint.classList.add('off');
      this.moveStick(e.clientX, e.clientY);
    });
    this.zoneL.addEventListener('pointermove', (e) => { if (this.stick && e.pointerId === this.stick.id) this.moveStick(e.clientX, e.clientY); });
    const endStick = (e) => { if (this.stick && e.pointerId === this.stick.id) this.releaseStick(); };
    this.zoneL.addEventListener('pointerup', endStick);
    this.zoneL.addEventListener('pointercancel', endStick);

    // Telecamera: trascina nella metà destra (fuori dai pulsanti)
    this.zoneR.addEventListener('pointerdown', (e) => {
      if (this.look || !this.touchLike(e)) return;
      e.preventDefault();
      try { this.zoneR.setPointerCapture(e.pointerId); } catch (err) { /* puntatore già rilasciato */ }
      this.look = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    this.zoneR.addEventListener('pointermove', (e) => {
      const L = this.look;
      if (!L || e.pointerId !== L.id) return;
      const dx = e.clientX - L.x, dy = e.clientY - L.y;
      L.x = e.clientX;
      L.y = e.clientY;
      if (this.input.enabled && Math.abs(dx) < 300 && Math.abs(dy) < 300) {
        // Sensibilità della visuale (Impostazioni › Telefono)
        const gain = LOOK_GAIN * (loadSettings().touchLook || 1);
        this.input.mouseDX += dx * gain;
        this.input.mouseDY += dy * gain;
      }
    });
    const endLook = (e) => { if (this.look && e.pointerId === this.look.id) this.look = null; };
    this.zoneR.addEventListener('pointerup', endLook);
    this.zoneR.addEventListener('pointercancel', endLook);

    // Pulsanti (anche quelli creati dopo): premuto finché il dito resta giù
    root.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('.tc-btn');
      if (!b || !this.touchLike(e)) return;
      // Chat: si apre al «click» (gesto completo), così la tastiera del telefono compare anche su iPhone
      if (b.dataset.act === 'chat') { b.classList.add('down'); return; }
      e.preventDefault();
      e.stopPropagation();
      try { b.setPointerCapture(e.pointerId); } catch (err) { /* già rilasciato */ }
      b.classList.add('down');
      if (b.dataset.act) this.action(b.dataset.act);
      else if (b.dataset.code) { b._pid = e.pointerId; this.press(b.dataset.code); }
    });
    const up = (e) => {
      const b = e.target.closest && e.target.closest('.tc-btn');
      if (!b) return;
      b.classList.remove('down');
      if (b.dataset.code && b._pid === e.pointerId) { b._pid = null; this.release(b.dataset.code); }
    };
    root.addEventListener('pointerup', up);
    root.addEventListener('pointercancel', up);
    root.addEventListener('contextmenu', (e) => e.preventDefault());
    root.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('[data-act="chat"]');
      if (!b) return;
      b.classList.remove('down');
      this.game.toggleChat();
    });
  }

  touchLike(e) {
    return e.pointerType !== 'mouse' || this.active;
  }

  /** Pulsanti della modalità (a piedi, in auto, in moto/bici, con il cambio manuale). */
  layout(mode) {
    this.mode = mode;
    // kind: foot | car | ride; sub: moto (moto e motorini), bike (bici e monopattini), quad, car, race (monoposto da gara: niente freno a mano)
    const [kind, manual, sub] = mode.split(':');
    const right = sub === 'photo' ? [] : kind === 'foot' ? ['interact', 'vehicle', 'jump'] : ['brake', 'gas']; // fotocamera: solo joystick e visuale
    const extra = [];
    if (kind === 'foot' && sub === 'pistol') extra.push('aim', 'fire');
    if (kind !== 'foot') {
      extra.push('exit', 'horn', 'lights', 'view');
      if (sub === 'moto') extra.push('wheelie', 'stoppie');
      else if (sub === 'bike') extra.push('wheelie');
      else if (sub === 'car' || sub === 'quad') extra.push('handbrake'); // SHIFT sinistro: derapata
      if (sub === 'car') extra.push('glove');
      if (manual === 'm') extra.push('gearDown', 'gearUp');
    }
    // Frecce sopra lo sterzo (bici e monopattini: braccio teso a sinistra o a destra, niente quattro frecce)
    const blink = kind === 'foot' ? [] : sub === 'bike' ? ['blinkL', 'blinkR'] : ['blinkL', 'hazard', 'blinkR'];
    const html = (k) => {
      const [code, label, cls] = BTN[k];
      const attr = code.startsWith('act:') ? `data-act="${code.slice(4)}"` : `data-code="${code}"`;
      return `<button type="button" class="tc-btn ${cls}" ${attr} data-k="${k}">${label}</button>`;
    };
    this.releaseAll();
    this.right.className = `tc-right tc-${kind}`;
    this.right.innerHTML = right.map(html).join('');
    this.extra.innerHTML = extra.map(html).join('');
    this.extra.classList.toggle('hidden', !extra.length);
    this.extra.classList.toggle('tc-extra-foot', kind === 'foot'); // MIRA e SPARA accanto a E, F e SALTA
    // Alla guida lo sterzo è a pulsanti a sinistra (◀ ▶); il joystick resta solo a piedi
    this.steer.innerHTML = kind === 'foot' ? '' : ['left', 'right'].map(html).join('');
    this.steer.classList.toggle('hidden', kind === 'foot');
    this.blink.innerHTML = blink.map(html).join('');
    this.blink.classList.toggle('hidden', !blink.length);
    this.root.classList.toggle('tc-driving', kind !== 'foot');
    document.body.classList.toggle('touch-drive', kind !== 'foot'); // HUD della guida spostato tra sterzo e pedali
  }

  /* ---------------- Tasti ---------------- */
  press(code) {
    if (code === 'stoppie') { this.press('ControlLeft'); this.press('KeyS'); return; }
    const n = this.held.get(code) || 0;
    this.held.set(code, n + 1);
    if (!this.input.enabled) return;
    if (n === 0) this.input.pressed.add(code);
    this.input.keys.add(code);
    if (code === 'Mouse0') this.input.mouseDown = true; // SPARA = tasto sinistro del mouse
  }

  release(code) {
    if (code === 'stoppie') { this.release('ControlLeft'); this.release('KeyS'); return; }
    const n = (this.held.get(code) || 0) - 1;
    if (n > 0) { this.held.set(code, n); return; }
    this.held.delete(code);
    this.input.keys.delete(code);
    if (code === 'Mouse0') this.input.mouseDown = false;
  }

  releaseAll() {
    for (const code of this.held.keys()) this.input.keys.delete(code);
    if (this.held.has('Mouse0')) this.input.mouseDown = false;
    this.held.clear();
    if (this.aimOn) { this.aimOn = false; this.input.rightDown = false; }
    if (this.stick) { this.stick.keys.clear(); this.stick = null; }
    this.look = null;
    if (this.root) {
      this.base.classList.remove('on');
      this.hint.classList.remove('off');
      this.root.querySelectorAll('.tc-btn.down').forEach((b) => { b.classList.remove('down'); b._pid = null; });
    }
  }

  /** TAB (inventario) e pausa (mappa con il pulsante PAUSA, come ESC). */
  action(act) {
    const g = this.game;
    if (act === 'tab') {
      // Direttamente al gioco (non un tasto TAB simulato, che campi di testo o finestre potrebbero intercettare)
      g.toggleInventory();
    } else if (act === 'aim') {
      // MIRA: tocca per mirare (camera sulla spalla e mirino), tocca di nuovo per smettere
      this.aimOn = !this.aimOn;
      this.input.rightDown = this.aimOn && this.input.enabled;
    } else if (act === 'pause') {
      if (g.tabMenu && g.tabMenu.phoneOpen) g.tabMenu.closePhone();
      else if (g.tabMenu && g.tabMenu.isOpen) g.closeTabMenu();
      else if (g.escMenu && g.escMenu.isOpen) g.resume();
      else g.openMap();
    }
  }

  moveStick(x, y) {
    const S = this.stick;
    let dx = x - S.x0, dy = y - S.y0;
    const d = Math.hypot(dx, dy);
    // Sensibilità di movimento (Impostazioni › Telefono): più alta = basta spostare meno il dito (anche per correre)
    const R = STICK_R / Math.max(0.5, Math.min(2, loadSettings().touchMove || 1));
    if (d > STICK_R) { dx *= STICK_R / d; dy *= STICK_R / d; }
    this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const nx = Math.max(-1, Math.min(1, dx / R)), ny = Math.max(-1, Math.min(1, dy / R)), mag = Math.min(1, d / R);
    const want = new Set();
    if (this.mode.startsWith('foot')) {
      if (ny < -DEAD) want.add('KeyW');
      if (ny > DEAD) want.add('KeyS');
      if (nx < -DEAD) want.add('KeyA');
      if (nx > DEAD) want.add('KeyD');
      if (mag > RUN && want.size) want.add('ShiftLeft');
    } else {
      // Alla guida il joystick sterza (gas e freno sono i pedali a destra)
      if (nx < -0.22) want.add('KeyA');
      if (nx > 0.22) want.add('KeyD');
    }
    for (const k of S.keys) if (!want.has(k)) { S.keys.delete(k); this.release(k); }
    for (const k of want) if (!S.keys.has(k)) { S.keys.add(k); this.press(k); }
  }

  releaseStick() {
    const S = this.stick;
    if (!S) return;
    for (const k of S.keys) this.release(k);
    this.stick = null;
    this.knob.style.transform = '';
    this.base.classList.remove('on');
    this.hint.classList.remove('off');
  }

  /* ---------------- Stato ---------------- */
  setActive(on) {
    this.active = !!on;
    // body.touch-play: HUD compatto e niente selezioni finché il touch è il comando in uso (anche con i dialoghi aperti)
    document.body.classList.toggle('touch-play', this.active);
    if (this.active) lockLandscape();
    if (!this.active) {
      document.body.classList.remove('touch-drive');
      this.mode = ''; // al prossimo tocco si ricostruiscono i pulsanti
      this.releaseAll();
      this.show(false);
    }
  }

  show(on) {
    if (on === this.visible || !this.root) return;
    this.visible = on;
    this.root.classList.toggle('hidden', !on);
    if (!on) { this.releaseAll(); document.body.classList.remove('touch-panel'); }
  }

  /** Ogni fotogramma: mostra o nasconde l'interfaccia e sceglie i pulsanti giusti. */
  update() {
    if (!this.supported || this.disposed) return;
    const g = this.game;
    const hud = document.getElementById('hud');
    const v = g.driving;
    const racing = g.openUis && g.openUis.has('race');
    const hudOn = hud && !hud.classList.contains('hidden') && (hud.style.visibility !== 'hidden' || (racing && v) || g.phonecam.active);
    const show = this.active && !g.disposed && hudOn && g.blockingUis() === 0 && !g.transitioning && !g.paradise;
    this.show(!!show);
    if (!show) return;
    const kind = v ? (v.spec && v.spec.ride ? 'ride' : 'car') : 'foot';
    const pistol = !v && g.player && g.player.heldKind === 'pistol';
    const sub = !v ? (g.phonecam.active ? 'photo' : pistol ? 'pistol' : '') : v.motorTwoWheel ? 'moto' : v.kind === 'bike' || v.kind === 'kick' ? 'bike' : v.kind === 'quad' ? 'quad' : v.race ? 'race' : 'car';
    const mode = `${kind}:${v && v.manual ? 'm' : 'a'}:${sub}`;
    if (mode !== this.mode) this.layout(mode);
    // Mira accesa: vale come il tasto destro tenuto premuto (Input.reset lo azzera aprendo una finestra)
    if (this.aimOn && this.input.enabled) this.input.rightDown = true;
    const aimBtn = this.extra.querySelector('[data-act="aim"]');
    if (aimBtn) aimBtn.classList.toggle('on', this.aimOn);
    // Inventario o telefono aperti: restano i pulsanti, le zone lasciano i tocchi alle finestre
    const panel = g.tabMenu && (g.tabMenu.isOpen || g.tabMenu.phoneOpen);
    this.root.classList.toggle('tc-panel', !!panel);
    document.body.classList.toggle('touch-panel', !!panel);
    // 💬 solo con una stanza multiplayer attiva
    const inRoom = !!multiplayer.inRoom;
    if (this.chatBtn.classList.contains('hidden') === inRoom) this.chatBtn.classList.toggle('hidden', !inRoom);
  }

  dispose() {
    this.disposed = true;
    if (!this.supported) return;
    this.releaseAll();
    document.body.classList.remove('touch-play', 'touch-drive', 'touch-panel');
    window.removeEventListener('keydown', this._onKey, true);
    window.removeEventListener('pointerdown', this._onPointer, true);
    window.removeEventListener('mousemove', this._onMouseMove, true);
    if (this.root) this.root.remove();
    this.root = null;
  }
}
