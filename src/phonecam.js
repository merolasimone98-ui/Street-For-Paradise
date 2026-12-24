// Fotocamera del telefono (game.phonecam): si apre dall'app PassaMano per fotografare un tuo veicolo da mettere in vendita.
// Non è un'immagine finta: cammini davvero attorno al veicolo con il telefono in mano, in prima persona, e lo scatto è un
// ritaglio del fotogramma appena disegnato (stessa pipeline grafica del gioco), salvato come JPEG piccolo nell'annuncio.
// Il mirino controlla che il veicolo sia tutto dentro, abbastanza grande e senza niente davanti; dà anche un voto alla foto
// (inquadratura, tre quarti, luce) da cui dipende quanto in fretta scrivono gli acquirenti.
// Finestra 'photo': non blocca i passi e tiene il Pointer Lock (NON_BLOCKING_UI, KEEP_LOCK_UI in game.js), HUD nascosto.
// Comandi: clic o SPAZIO scatta, rotellina zoom, F o ESC torna all'annuncio. Touch: joystick, trascinamento, pulsanti.
import * as THREE from 'three';
import { obstacleDist } from './npcs.js';
import { audio } from './audio.js';

export const PHOTO_MAX = 3; // foto per annuncio
const W = 320, H = 240; // px salvati
const JPEG = 0.72;
const ZOOM = [0.6, 3]; // dal grandangolo al 3x
const BASE_FOV = 50; // campo visivo verticale dell'intera finestra a 1x
const FAR = 16; // m: oltre il veicolo è troppo lontano anche con lo zoom
const NEAR = 1.6;
const CHECK = 0.12; // s tra un controllo dell'inquadratura e l'altro
const COOL = 0.55; // s tra due scatti
const VIEWS = { front: 'davanti', side: 'di lato', rear: 'da dietro' };

const clamp = THREE.MathUtils.clamp;
const _p = new THREE.Vector3(), _c = new THREE.Vector3(), _f = new THREE.Vector3();

/** Misure del veicolo per l'inquadratura: scatola attorno alla carrozzeria (m). */
function boxOf(v) {
  const s = v.spec, ride = !!s.ride;
  return { x: s.wid / 2, z: s.len / 2, y: v.layout && v.layout.roofY ? v.layout.roofY : ride ? 1.12 : v.kind === 'suv' ? 1.78 : 1.48 };
}

export class PhoneCamera {
  constructor(game) {
    this.game = game;
    this.v = null; // veicolo da fotografare
    this.shots = []; // foto fatte in questa sessione e già nell'annuncio: [{ src, q, view }]
    this.zoom = 1;
    this.state = { ok: false, hint: '', q: 0, view: 'side' };
    this.checkT = 0;
    this.coolT = 0;
    this.onDone = null;
    this.el = null;
    this._down = (e) => this.key(e);
    // Senza Pointer Lock (rifiutato dal browser) si guarda trascinando
    this._move = (e) => {
      const g = this.game;
      if (g.locked || g.touch.active || !(e.buttons & 1)) return;
      g.input.mouseDX += e.movementX;
      g.input.mouseDY += e.movementY;
    };
  }

  get active() { return !!this.v; }
  /** Campo visivo da dare alla camera del gioco (null = quello delle impostazioni). */
  get fov() { return this.v ? THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(BASE_FOV / 2)) / this.zoom)) : null; }
  /** Modalità notte: di sera il telefono schiarisce la scena. */
  night(k) { return this.v ? 1 + 1.5 * k : 1; }

  /** Perché adesso non si può fotografare v (testo) oppure null. */
  whyNot(v) {
    const g = this.game;
    if (g.driving || g.player.pose !== 'auto' || g.passenger.active || g.taxiRide.active) return 'Scendi e resta in piedi: per la foto devi girare attorno al veicolo.';
    if (g.meal.active || g.action || g.convo.isOpen || g.transitioning) return 'Hai le mani occupate: riprova tra un momento.';
    if (v.inGarage && !g.garage.inside) return 'Il veicolo è nel garage: entra dalla serranda e apri lì la fotocamera.';
    if (!v.inGarage && g.interior) return 'Sei al chiuso: esci e avvicinati al veicolo.';
    const p = v.body.position, f = g.player.feet;
    if (Math.hypot(p.x - f.x, p.z - f.z) > 25) return 'Il veicolo è lontano: avvicinati e riapri la fotocamera.';
    return null;
  }

  /** Apre la fotocamera su v; shots = foto già nell'annuncio; onDone(foto) alla chiusura. */
  open(v, shots, onDone) {
    const g = this.game;
    if (this.v || this.whyNot(v)) return false;
    this.v = v;
    this.shots = shots.slice(0, PHOTO_MAX);
    this.onDone = onDone;
    this.zoom = 1;
    this.checkT = 0;
    this.coolT = 0.3;
    this.wasFP = g.rig.firstPerson;
    this.build();
    g.openUis.add('photo'); // prima di riporre il telefono: il mouse resta al gioco senza passare dall'invito a cliccare
    g.tabMenu.closePhone(true);
    g.openUi('photo');
    g.el.ctp.classList.add('hidden');
    g.player.phone = true; // cammini piano, con il telefono davanti a te: gli amici lo vedono in mano
    g.player.updateHeld(g.state.equipped);
    g.player.unseen = true;
    // Si guarda subito verso il veicolo
    const p = v.body.position, f = g.player.feet;
    g.rig.yaw = Math.atan2(p.x - f.x, p.z - f.z) + Math.PI;
    g.rig.pitch = 0.18;
    g.rig.firstPerson = true;
    g.rig.fpBlend = 1;
    window.addEventListener('keydown', this._down, true);
    window.addEventListener('pointermove', this._move);
    if (!g.locked) g.requestLock();
    this.check();
    this.paint();
    return true;
  }

  /** Torna all'annuncio (il telefono si riapre da solo) oppure, con quiet, chiude e basta (caduta, scena, viaggio). */
  close(quiet = false) {
    const g = this.game, shots = this.shots, done = this.onDone;
    if (!this.v) return;
    this.v = null;
    this.onDone = null;
    window.removeEventListener('keydown', this._down, true);
    window.removeEventListener('pointermove', this._move);
    if (this.el) { this.el.remove(); this.el = null; }
    g.rig.firstPerson = this.wasFP;
    if (!this.wasFP) g.rig.fpBlend = 0;
    g.player.unseen = false;
    g.player.phone = false;
    g.player.updateHeld(g.state.equipped);
    if (!quiet) g.tabMenu.openPhone(true);
    g.closeUi('photo');
    if (done) done(shots, quiet);
  }

  key(e) {
    if (!this.v) return;
    if (e.code === 'Escape' || e.code === 'KeyF' || e.code === 'Tab' || e.code === 'Backspace') {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) this.close();
    } else if (e.code === 'Space') {
      // Prima del gioco: con il telefono in mano lo spazio scatta, non fa saltare
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) this.shoot();
    } else if (e.code === 'Equal' || e.code === 'NumpadAdd') this.zoomBy(1.25);
    else if (e.code === 'Minus' || e.code === 'NumpadSubtract') this.zoomBy(0.8);
  }

  zoomBy(k) {
    this.zoom = clamp(this.zoom * k, ZOOM[0], ZOOM[1]);
    this.checkT = 0;
    this.paintZoom();
  }

  /* ---------- Schermo del telefono ---------- */
  build() {
    const el = document.createElement('div');
    el.id = 'photo-ui';
    el.innerHTML = `<div class="pc-phone">
        <div class="pc-side pc-left"><div class="pc-strip"></div><small class="pc-count" data-notr></small></div>
        <div class="pc-view"><i class="pc-c a"></i><i class="pc-c b"></i><i class="pc-c c"></i><i class="pc-c d"></i><b class="pc-hint" role="status"></b><span class="pc-zoomv" data-notr></span><u class="pc-flash"></u></div>
        <div class="pc-side pc-right">
          <button type="button" class="pc-btn" data-pc="close" aria-label="Torna all'annuncio">✕</button>
          <button type="button" class="pc-shot" data-pc="shoot" aria-label="Scatta"><i></i></button>
          <div class="pc-zoom"><button type="button" class="pc-btn" data-pc="out" aria-label="Riduci lo zoom">−</button><button type="button" class="pc-btn" data-pc="in" aria-label="Aumenta lo zoom">+</button></div>
        </div>
      </div>
      <p class="pc-keys kb-only"><kbd>Clic</kbd> <span>scatta</span> <kbd>Rotellina</kbd> <span>zoom</span> <kbd>W A S D</kbd> <span>gira attorno</span> <kbd>F</kbd> <span>torna all'annuncio</span></p>`;
    document.body.appendChild(el);
    this.el = el;
    this.view = el.querySelector('.pc-view');
    // Pulsanti: al tocco (pointerdown), così si scatta anche mentre l'altro pollice cammina
    el.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('[data-pc]');
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      const a = b.dataset.pc;
      if (a === 'shoot') this.shoot(); else if (a === 'in') this.zoomBy(1.25); else if (a === 'out') this.zoomBy(0.8);
    });
    // La chiusura al rilascio: il telefono che si riapre non deve ricevere lo stesso tocco
    el.addEventListener('click', (e) => { if (e.target.closest('[data-pc="close"]')) this.close(); });
  }

  paint() {
    if (!this.el) return;
    const s = this.state, full = this.shots.length >= PHOTO_MAX;
    this.el.querySelector('.pc-strip').innerHTML = Array.from({ length: PHOTO_MAX }, (_, i) => (this.shots[i] ? `<img src="${this.shots[i].src}" alt="">` : '<i></i>')).join('');
    this.el.querySelector('.pc-count').textContent = `${this.shots.length}/${PHOTO_MAX}`;
    this.el.classList.toggle('ready', s.ok && !full);
    this.el.classList.toggle('full', full);
    const hint = this.el.querySelector('.pc-hint'), text = full ? 'Hai le tre foto: torna all\'annuncio' : s.hint;
    if (hint.textContent !== text) hint.textContent = text;
    this.paintZoom();
  }

  paintZoom() {
    if (this.el) this.el.querySelector('.pc-zoomv').textContent = `${this.zoom.toFixed(1).replace('.', ',')}×`;
  }

  /* ---------- Inquadratura ---------- */
  /** Mirino in frazioni della tela: { x, y, w, h } (0-1). */
  frame() {
    const r = this.view.getBoundingClientRect(), c = this.game.canvas.getBoundingClientRect();
    return { x: (r.left - c.left) / c.width, y: (r.top - c.top) / c.height, w: r.width / c.width, h: r.height / c.height };
  }

  /** Il veicolo è tutto nel mirino, abbastanza grande e senza ostacoli? Aggiorna stato, suggerimento e voto. */
  check() {
    const g = this.game, v = this.v, cam = g.camera, s = this.state, F = this.frame(), B = boxOf(v);
    v.mesh.updateMatrixWorld(true);
    cam.updateMatrixWorld(true);
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9, behind = false;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const sy of [0.02, 1]) {
      _p.set(sx * B.x, sy * B.y, sz * B.z);
      v.mesh.localToWorld(_p).project(cam);
      if (_p.z > 1) behind = true;
      // Da coordinate dello schermo a coordinate del mirino (−1…1)
      const u = (((_p.x + 1) / 2 - F.x) / F.w) * 2 - 1, w = (((1 - _p.y) / 2 - F.y) / F.h) * 2 - 1;
      x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, w); y1 = Math.max(y1, w);
    }
    v.mesh.localToWorld(_c.set(0, B.y * 0.5, 0));
    const d = _c.distanceTo(cam.position), fill = Math.max((x1 - x0) / 2, (y1 - y0) / 2);
    // Da che parte lo stai guardando
    _f.set(0, 0, 1).applyQuaternion(v.mesh.quaternion);
    const ang = Math.acos(clamp((_f.x * (cam.position.x - _c.x) + _f.z * (cam.position.z - _c.z)) / (Math.hypot(cam.position.x - _c.x, cam.position.z - _c.z) || 1), -1, 1));
    s.view = ang < 1.13 ? 'front' : ang > 2.01 ? 'rear' : 'side';
    s.ok = false;
    s.q = 0;
    if (behind || x1 < -1 || x0 > 1 || y1 < -1 || y0 > 1) s.hint = `Inquadra ${v.name}`;
    else if (d > FAR) s.hint = 'Avvicinati al veicolo';
    else if (x0 < -1.03 || x1 > 1.03 || y0 < -1.03 || y1 > 1.03) s.hint = d < NEAR + B.z ? 'Fai qualche passo indietro' : this.zoom > 0.75 ? 'Riduci lo zoom o allontanati: deve starci tutto' : 'Inquadralo tutto, dal muso alla coda';
    else if (fill < 0.4) s.hint = this.zoom < 2 && d > 9 ? 'Avvicinati o usa lo zoom' : 'Avvicinati: si vede troppo piccolo';
    else if (this.blocked(B)) s.hint = 'C\'è qualcosa davanti: spostati di lato';
    else {
      // Voto: riempie il mirino, è centrato, è visto di tre quarti, c'è luce
      const size = clamp(1 - Math.abs(fill - 0.78) / 0.5, 0, 1), mid = clamp(1 - Math.hypot(x0 + x1, y0 + y1) / 2 / 0.6, 0, 1);
      const three = Math.max(0, Math.sin(2 * ang) ** 2), dark = g.interior ? 0 : g.lastNight || 0;
      s.q = clamp(0.34 * size + 0.2 * mid + 0.3 * three + 0.16 * (1 - dark), 0.05, 1);
      s.ok = true;
      const other = ['front', 'rear', 'side'].find((k) => !this.shots.some((p) => p.view === k));
      s.hint = s.q > 0.78 ? 'Perfetta così: scatta!' : dark > 0.6 ? 'Buona, ma di giorno verrebbe meglio'
        : this.shots.length && this.shots.some((p) => p.view === s.view) && other ? `Buona. Prova anche ${VIEWS[other]}` : three < 0.35 ? 'Buona. Di tre quarti viene meglio' : 'Buona inquadratura: scatta';
    }
  }

  /** Muri, pali, persone o altri mezzi tra te e il veicolo? */
  blocked(B) {
    const g = this.game, v = this.v, c = g.camera.position;
    let hit = 0;
    const pts = [[0, B.y * 0.55, 0], [0, B.y * 0.45, B.z * 0.8], [0, B.y * 0.45, -B.z * 0.8], [B.x * 0.7, B.y * 0.6, 0], [-B.x * 0.7, B.y * 0.6, 0]];
    for (const [x, y, z] of pts) {
      v.mesh.localToWorld(_p.set(x, y, z));
      if (obstacleDist(g.physics, c.x, c.y, c.z, _p.x, _p.y, _p.z, v.body) < c.distanceTo(_p) - 0.05) hit++;
    }
    return hit >= 2;
  }

  /* ---------- Scatto ---------- */
  shoot() {
    const g = this.game;
    if (!this.v || this.coolT > 0) return;
    if (this.shots.length >= PHOTO_MAX) { audio.error(); return; }
    this.check();
    if (!this.state.ok) { audio.error(); this.shake(); this.paint(); return; }
    this.coolT = COOL;
    const src = this.capture();
    if (!src) { g.toast('La foto non è riuscita: riprova.', 2200); return; }
    this.shots.push({ src, q: Math.round(this.state.q * 100) / 100, view: this.state.view });
    audio.phoneShutter();
    const f = this.el.querySelector('.pc-flash');
    f.classList.remove('on');
    void f.offsetWidth; // riparte l'animazione del lampo
    f.classList.add('on');
    this.check();
    this.paint();
    if (this.shots.length === PHOTO_MAX) setTimeout(() => { if (this.v && this.shots.length === PHOTO_MAX) this.close(); }, 900);
  }

  shake() {
    const h = this.el.querySelector('.pc-hint');
    h.classList.remove('no');
    void h.offsetWidth;
    h.classList.add('no');
  }

  /** Disegna un fotogramma e ne ritaglia il mirino nello stesso istante (la tela WebGL poi si svuota). */
  capture() {
    const g = this.game, F = this.frame(), nav = g.nav, was = [nav.arrows && nav.arrows.visible, nav.beacon && nav.beacon.visible];
    if (nav.arrows) nav.arrows.visible = false; // le frecce del navigatore non esistono nel mondo vero
    if (nav.beacon) nav.beacon.visible = false;
    try {
      g.render();
      const cv = g.renderer.domElement, out = document.createElement('canvas');
      out.width = W;
      out.height = H;
      const ctx = out.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(cv, F.x * cv.width, F.y * cv.height, F.w * cv.width, F.h * cv.height, 0, 0, W, H);
      return out.toDataURL('image/jpeg', JPEG);
    } catch (e) {
      console.warn('[PhoneCamera] foto', e);
      return null;
    } finally {
      if (nav.arrows) nav.arrows.visible = was[0];
      if (nav.beacon) nav.beacon.visible = was[1];
    }
  }

  /* ---------- Ogni fotogramma ---------- */
  /** Prima della camera: la rotellina è lo zoom, con lo zoom il mouse va più piano. */
  look(mouse) {
    if (!this.v) return;
    const g = this.game;
    g.rig.allowFirstPerson = g.rig.firstPerson = true;
    g.rig.fpBlend = 1;
    if (mouse.wheel) this.zoomBy(mouse.wheel < 0 ? 1.12 : 1 / 1.12);
    mouse.wheel = 0;
    const k = Math.min(1, 1 / this.zoom);
    mouse.dx *= k;
    mouse.dy *= k;
  }

  update(dt) {
    if (!this.v) return;
    const g = this.game, v = this.v;
    // Caduta, scena, arresto, partenza o veicolo sparito: si rimette via il telefono
    if (g.transitioning || g.knockdown || g.driving || g.player.pose !== 'auto' || g.paradise || g.inferno || g.blockingUis() || !g.vehicles.list.includes(v)) { this.close(true); return; }
    this.coolT -= dt;
    if (g.input.consumePressed('Mouse0')) this.shoot();
    if (!this.v) return;
    if ((this.checkT -= dt) <= 0) {
      this.checkT = CHECK;
      this.check();
      this.paint();
    }
  }

  dispose() {
    if (this.v) { this.onDone = null; this.close(true); }
  }
}
