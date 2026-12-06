// Input di gioco: tastiera, movimento del mouse (Pointer Lock) e rotella.

// CTRL sinistro (stoppie) incluso: si blocca la scorciatoia del browser Ctrl+S mentre si frena
const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'Tab', 'ControlLeft', 'KeyH', 'KeyT', 'KeyR']);
// Campi in cui si scrive (chat e pannello multiplayer): i tasti restano al campo e non muovono il personaggio
const TEXT_TYPES = new Set(['text', 'search', 'email', 'number', 'password', 'tel', 'url']);
export function isTypingTarget(t) {
  if (!t || !t.tagName) return false;
  if (t.isContentEditable) return true;
  if (t.tagName === 'TEXTAREA') return !t.readOnly && !t.disabled;
  if (t.tagName === 'INPUT') return TEXT_TYPES.has(String(t.type || 'text').toLowerCase()) && !t.readOnly && !t.disabled;
  return false;
}

export class Input {
  constructor() {
    this.keys = new Set();
    this.pressed = new Set();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
    this.enabled = true;

    this._down = (e) => {
      if (!this.enabled || isTypingTarget(e.target)) return;
      if (GAME_KEYS.has(e.code) || (e.ctrlKey && document.pointerLockElement)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
    };
    this._up = (e) => { this.keys.delete(e.code); };
    this._move = (e) => {
      if (!this.enabled || !document.pointerLockElement) return;
      // Alcuni browser generano picchi anomali al momento del lock: li scartiamo.
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    };
    this._wheel = (e) => {
      if (!this.enabled || !document.pointerLockElement) return;
      this.wheel += Math.sign(e.deltaY);
    };
    this._blur = () => this.reset();
    this.mouseDown = false;
    this.rightDown = false;
    this._mdown = (e) => {
      if (!this.enabled || !document.pointerLockElement) return;
      if (e.button === 0) {
        this.mouseDown = true;
        this.pressed.add('Mouse0');
      } else if (e.button === 2) {
        this.rightDown = true;
        this.pressed.add('Mouse2');
      }
    };
    this._mup = (e) => {
      if (e.button === 0) this.mouseDown = false;
      if (e.button === 2) this.rightDown = false;
    };
    // Il tasto destro serve per mirare: niente menu contestuale del browser durante il gioco
    this._ctx = (e) => { if (document.pointerLockElement) e.preventDefault(); };
  }

  attach() {
    window.addEventListener('keydown', this._down);
    window.addEventListener('keyup', this._up);
    window.addEventListener('mousemove', this._move);
    window.addEventListener('wheel', this._wheel, { passive: true });
    window.addEventListener('blur', this._blur);
    window.addEventListener('mousedown', this._mdown);
    window.addEventListener('mouseup', this._mup);
    window.addEventListener('contextmenu', this._ctx);
  }

  detach() {
    window.removeEventListener('contextmenu', this._ctx);
    window.removeEventListener('mousedown', this._mdown);
    window.removeEventListener('mouseup', this._mup);
    window.removeEventListener('keydown', this._down);
    window.removeEventListener('keyup', this._up);
    window.removeEventListener('mousemove', this._move);
    window.removeEventListener('wheel', this._wheel);
    window.removeEventListener('blur', this._blur);
    this.reset();
  }

  reset() {
    this.mouseDown = false;
    this.rightDown = false;
    this.keys.clear();
    this.pressed.clear();
    this.mouseDX = this.mouseDY = this.wheel = 0;
  }

  down(...codes) {
    return codes.some((c) => this.keys.has(c));
  }

  /** true una sola volta per pressione */
  consumePressed(code) {
    if (this.pressed.has(code)) {
      this.pressed.delete(code);
      return true;
    }
    return false;
  }

  consumeMouse() {
    const r = { dx: this.mouseDX, dy: this.mouseDY, wheel: this.wheel };
    this.mouseDX = this.mouseDY = this.wheel = 0;
    return r;
  }

  /** Da chiamare a fine frame: scarta le pressioni non consumate. */
  endFrame() {
    this.pressed.clear();
  }
}
