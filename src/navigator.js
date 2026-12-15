// Navigatore GPS. Dalla mappa (ESC) scegli un luogo (o un punto qualsiasi) e premi «Navigatore»: il percorso sulle
// strade della città (gridRoute di taxi.js: il più breve, sulla corsia di destra, con incroci e rotatorie) compare sulla
// minimappa e sulla mappa grande, una fila di frecce luminose scorre sull'asfalto davanti a te verso la meta e il
// riquadro GPS indica la prossima svolta con la distanza e quanta strada manca. Se esci dal percorso si ricalcola da
// solo; arrivato a destinazione (o entrando nell'edificio scelto) si spegne. Negli interni, in viaggio e nelle scene
// le frecce spariscono.
// Nessuna luce aggiunta: frecce, colonna e anello della meta sono mesh additive senza ombre (effetti, come le insegne).
import * as THREE from 'three';
import { gridRoute } from './taxi.js';
import { URBAN_HALF, ROUNDABOUT_SPOTS } from './world.js';
import { RB } from './roundabouts.js';
import { audio } from './audio.js';
import { getLocale } from './i18n.js';
import { $ } from './ui.js';

/** Colore del percorso (frecce, minimappa, mappa grande). */
export const NAV_COLOR = '#ff5fb4';
const ARROWS = 18; // frecce visibili sull'asfalto
const SPACING = 5.5; // m tra due frecce
const FIRST = 3.5; // m: la prima freccia davanti a te
const FLOW = 4.2; // m/s: le frecce scorrono verso la meta
const OFF_ROUTE = 18; // m dalla strada del percorso (alla guida) prima di ricalcolare
const OFF_ROUTE_FOOT = 13; // a piedi
const ARRIVE = 11; // m dalla meta
const REROUTE_GAP = 1.5; // s minimi tra due ricalcoli
const TRACK_MOVE = 25; // m: una meta che si muove (un amico) fa ricalcolare oltre questa distanza
const BEAM_H = 30; // altezza della colonna di luce sulla meta

const wrap = (a) => {
  a = (a + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
};
const heading = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);

/** Distanza leggibile: «80 m», «450 m», «1,2 km». */
export function navDistance(m) {
  if (m < 1000) return `${Math.max(10, Math.round(m / 10) * 10)} m`;
  let num;
  try { num = (m / 1000).toLocaleString(getLocale(), { maximumFractionDigits: 1 }); } catch (e) { num = (m / 1000).toFixed(1); }
  return `${num} km`;
}

/** Freccia piatta (chevron) appoggiata a terra, con la punta verso +Z locale. */
function chevronGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.95);
  s.lineTo(1.2, 0.25);
  s.lineTo(1.2, 0.9);
  s.lineTo(0, -0.25);
  s.lineTo(-1.2, 0.9);
  s.lineTo(-1.2, 0.25);
  s.closePath();
  const g = new THREE.ShapeGeometry(s);
  g.rotateX(-Math.PI / 2); // (x, y) → (x, 0, -y): la punta (y = −0,95) va a +Z
  return g;
}

/** Sfumatura verticale della colonna di luce (opaca alla base, trasparente in cima). */
function beamTexture() {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 128);
  grd.addColorStop(0, 'rgba(255,255,255,0)');
  grd.addColorStop(0.55, 'rgba(255,255,255,0.35)');
  grd.addColorStop(1, 'rgba(255,255,255,1)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 4, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function ringAt(p) {
  return ROUNDABOUT_SPOTS.find((c) => Math.hypot(p.x - c.x, p.z - c.z) < RB.zebra + 2) || null;
}

export class NavService {
  constructor(game) {
    this.game = game;
    this.target = null; // { x, z, name, type, door, track }
    this.path = null; // { pts, cum, len } di gridRoute
    this.s = 0; // metri già percorsi lungo il percorso
    this.seg = 1;
    this.turns = [];
    this.offT = 0;
    this.rerouteT = 0;
    this.flow = 0;
    this.time = 0;
    this.shown = false;
    this.el = { box: $('hud-gps'), arrow: document.querySelector('#gps-arrow svg'), dist: $('gps-dist'), text: $('gps-text'), dest: $('gps-dest') };
    this.last = {};
    this.build();
  }

  build() {
    const color = new THREE.Color(NAV_COLOR);
    this.arrowMat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.92, depthWrite: false, blending: THREE.AdditiveBlending,
      toneMapped: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    this.arrows = new THREE.InstancedMesh(chevronGeometry(), this.arrowMat, ARROWS);
    this.arrows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < ARROWS; i++) this.arrows.setColorAt(i, color);
    this.arrows.frustumCulled = false;
    this.arrows.renderOrder = 3;
    this.arrows.visible = false;
    this.arrows.count = 0;
    this.game.scene.add(this.arrows);
    this.baseColor = color;
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._c = new THREE.Color();
    this._up = new THREE.Vector3(0, 1, 0);

    // Meta: colonna di luce e anello a terra che pulsa
    this.beacon = new THREE.Group();
    this.beamMat = new THREE.MeshBasicMaterial({
      color, map: beamTexture(), transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending,
      toneMapped: false, side: THREE.DoubleSide,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, BEAM_H, 24, 1, true), this.beamMat);
    beam.position.y = BEAM_H / 2;
    this.ringMat = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(1.5, 2.1, 48), this.ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.06;
    this.beacon.add(beam, this.ring);
    this.beacon.visible = false;
    this.beacon.renderOrder = 3;
    this.game.scene.add(this.beacon);
  }

  get active() {
    return !!this.target;
  }

  /** Stessa meta (stessa porta o stesso punto)? */
  isTarget(t) {
    if (!this.target || !t) return false;
    if (t.key && this.target.key) return t.key === this.target.key;
    return Math.hypot(t.x - this.target.x, t.z - this.target.z) < 1;
  }

  /**
   * Attiva il navigatore verso t = { x, z, name, type, door?, key?, track? } (track() → { x, z } per una meta che si
   * muove, come un amico). Ritorna false se sei già lì.
   */
  setTarget(t, { quiet = false } = {}) {
    const from = this.game.mapPosition();
    if (Math.hypot(from.x - t.x, from.z - t.z) < ARRIVE && !this.game.interior) {
      if (!quiet) this.game.toast(`Sei già qui: ${t.name}`, 2200);
      return false;
    }
    this.target = { ...t };
    this.route();
    if (!quiet) {
      this.game.toast(`📍 Navigatore attivo: ${t.name} (${navDistance(this.path ? this.path.len : 0)})`, 2600);
      audio.confirm();
    }
    this.last = {};
    return true;
  }

  clear(silent = false) {
    if (!this.target) return;
    this.target = null;
    this.path = null;
    this.turns = [];
    this.arrows.visible = false;
    this.beacon.visible = false;
    this.showBox(false);
    if (!silent) this.game.toast('Navigatore spento.', 1800);
  }

  /** Punto della meta per il percorso: davanti alla porta, sul marciapiede (la strada più vicina la sceglie gridRoute). */
  goal() {
    const t = this.target;
    if (t.track) {
      const p = t.track();
      if (p) { t.x = p.x; t.z = p.z; }
    }
    if (t.door) return { x: t.door.x, z: t.door.z + (t.door.nz || 0) * 3 };
    return { x: t.x, z: t.z };
  }

  /** (Ri)calcola il percorso dalla tua posizione. */
  route() {
    const from = this.game.mapPosition();
    const to = this.goal();
    this.path = gridRoute(from, to);
    this.routeGoal = { ...to };
    this.s = 0;
    this.seg = 1;
    this.offT = 0;
    this.rerouteT = REROUTE_GAP;
    this.computeTurns();
    this.project(from);
    // Distanza dalla strada al momento del calcolo (es. in mezzo a un parco): non conta come «fuori percorso»
    this.offBase = this.offDist;
  }

  /** Svolte del percorso: angolo agli incroci e, per le rotatorie, tra l'ingresso e l'uscita dall'anello. */
  computeTurns() {
    const { pts, cum } = this.path;
    const turns = [];
    let i = 1;
    while (i < pts.length - 1) {
      const ring = ringAt(pts[i]);
      if (ring) {
        let j = i;
        while (j + 1 < pts.length - 1 && ringAt(pts[j + 1]) === ring) j++;
        const d = wrap(heading(pts[j], pts[j + 1]) - heading(pts[i - 1], pts[i]));
        turns.push({ s: cum[i], d, ring: true });
        i = j + 1;
        continue;
      }
      const d = wrap(heading(pts[i], pts[i + 1]) - heading(pts[i - 1], pts[i]));
      if (Math.abs(d) > 0.5) turns.push({ s: cum[i], d, ring: false });
      i++;
    }
    this.turns = turns;
  }

  /** Proietta la posizione sul percorso (vicino al tratto precedente): aggiorna s e la distanza dalla strada. */
  project(p) {
    const { pts, cum } = this.path;
    let best = Infinity, bestS = this.s, bestSeg = this.seg;
    const from = Math.max(1, this.seg - 2), to = Math.min(pts.length - 1, this.seg + 6);
    const scan = (a, b) => {
      for (let i = a; i <= b; i++) {
        const A = pts[i - 1], B = pts[i];
        const dx = B.x - A.x, dz = B.z - A.z;
        const L2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((p.x - A.x) * dx + (p.z - A.z) * dz) / L2));
        const qx = A.x + dx * t, qz = A.z + dz * t;
        const d = Math.hypot(p.x - qx, p.z - qz);
        if (d < best) { best = d; bestS = cum[i - 1] + Math.sqrt(L2) * t; bestSeg = i; }
      }
    };
    scan(from, to);
    if (best > 25) scan(1, pts.length - 1); // lontano dal tratto atteso: cerca su tutto il percorso
    this.s = bestS;
    this.seg = bestSeg;
    this.offDist = best;
  }

  /** Punto del percorso alla distanza s (con direzione). */
  sample(s) {
    const { pts, cum, len } = this.path;
    s = Math.max(0, Math.min(len, s));
    let i = Math.max(1, this.seg - 1);
    while (i > 1 && cum[i - 1] > s) i--;
    while (i < cum.length - 1 && cum[i] < s) i++;
    const a = pts[i - 1], b = pts[i];
    const seg = cum[i] - cum[i - 1] || 1;
    const t = (s - cum[i - 1]) / seg;
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, h: Math.atan2(b.x - a.x, b.z - a.z) };
  }

  groundY(x, z) {
    if (Math.abs(x) < URBAN_HALF && Math.abs(z) < URBAN_HALF) return 0;
    return Math.max(0, this.game.world.getHeight(x, z));
  }

  /** Visibile solo all'aperto in città, con l'HUD e fuori dalle scene. */
  canShow() {
    const g = this.game;
    const hud = g.hud.root;
    return g.mpArea() === 'o' && !hud.classList.contains('hidden') && hud.style.visibility !== 'hidden' && !g.racing.session;
  }

  update(dt) {
    if (!this.target) return;
    const g = this.game;
    this.time += dt;
    this.rerouteT -= dt;
    // Entrato nell'edificio scelto: sei arrivato
    if (this.target.door && g.interior && g.currentDoor === this.target.door) { this.arrive(); return; }
    const show = this.canShow();
    if (!show) {
      this.arrows.visible = false;
      this.beacon.visible = false;
      this.showBox(false);
      return;
    }
    const pos = g.mapPosition();
    // Meta che si muove (un amico): ricalcolo quando si è spostata
    if (this.target.track && this.rerouteT <= 0) {
      const now = this.goal();
      if (Math.hypot(now.x - this.routeGoal.x, now.z - this.routeGoal.z) > TRACK_MOVE) this.route();
    }
    if (!this.path) this.route();
    this.project(pos);
    // Arrivo: vicino alla meta (o in fondo al percorso e a due passi)
    const goal = this.goal();
    const dGoal = Math.hypot(pos.x - goal.x, pos.z - goal.z);
    const left = Math.max(0, this.path.len - this.s);
    if (dGoal < ARRIVE || (left < 6 && dGoal < 22)) { this.arrive(); return; }
    // Fuori percorso: ricalcola dopo un attimo (la distanza iniziale dalla strada si riduce mentre ti avvicini)
    this.offBase = Math.min(this.offBase, this.offDist);
    const limit = (g.driving ? OFF_ROUTE : OFF_ROUTE_FOOT) + this.offBase;
    if (this.offDist > limit) {
      this.offT += dt;
      if (this.offT > 0.8 && this.rerouteT <= 0) {
        this.route();
        this.rerouting = 1.6;
      }
    } else this.offT = 0;
    if (this.rerouting > 0) this.rerouting -= dt;
    this.placeArrows(dt);
    this.placeBeacon(goal);
    this.updateBox(left);
  }

  arrive() {
    const name = this.target.name;
    this.clear(true);
    this.game.toast(`🏁 Sei arrivato: ${name}`, 2600);
    audio.cabinDing();
  }

  placeArrows(dt) {
    this.flow = (this.flow + dt * FLOW) % SPACING;
    const len = this.path.len;
    let n = 0;
    for (let i = 0; i < ARROWS; i++) {
      const s = this.s + FIRST + i * SPACING + this.flow;
      if (s > len - 0.5) break;
      const q = this.sample(s);
      // Dissolvenza: la prima freccia nasce, le ultime si spengono verso la fine della fila
      const k = i * SPACING + this.flow;
      let a = Math.min(1, k / 4);
      const tail = (ARROWS - 1) * SPACING - k;
      if (tail < 12) a *= Math.max(0, tail / 12);
      if (len - s < 8) a *= Math.max(0, (len - s) / 8);
      if (a <= 0.02) continue;
      this._p.set(q.x, this.groundY(q.x, q.z) + 0.05, q.z);
      this._q.setFromAxisAngle(this._up, q.h);
      const sc = 0.85 + 0.15 * a;
      this._s.set(sc, 1, sc);
      this._m.compose(this._p, this._q, this._s);
      this.arrows.setMatrixAt(n, this._m);
      this._c.copy(this.baseColor).multiplyScalar(a);
      this.arrows.setColorAt(n, this._c);
      n++;
    }
    this.arrows.count = n;
    this.arrows.instanceMatrix.needsUpdate = true;
    if (this.arrows.instanceColor) this.arrows.instanceColor.needsUpdate = true;
    this.arrows.visible = n > 0;
  }

  placeBeacon(goal) {
    const t = this.target;
    const x = t.door ? t.door.x + (t.door.nx || 0) * 1.6 : goal.x;
    const z = t.door ? t.door.z + (t.door.nz || 0) * 1.6 : goal.z;
    this.beacon.position.set(x, this.groundY(x, z) + (t.door ? 0.12 : 0), z);
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 3);
    this.beamMat.opacity = 0.38 + 0.2 * pulse;
    this.ringMat.opacity = 0.45 + 0.35 * pulse;
    this.ring.scale.setScalar(0.9 + 0.2 * pulse);
    this.beacon.visible = true;
  }

  /** Prossima manovra: { d: angolo, ring, at: metri } oppure null (dritto fino alla meta). */
  nextTurn() {
    for (const t of this.turns) if (t.s > this.s + 2) return { ...t, at: t.s - this.s };
    return null;
  }

  updateBox(left) {
    const t = this.nextTurn();
    let rot = 0, text, dist, cls = '';
    if (this.rerouting > 0) {
      text = 'Ricalcolo del percorso…';
      dist = navDistance(left);
      cls = 'reroute';
    } else if (t && t.at < 600) {
      const ad = Math.abs(t.d);
      rot = ad > 2.6 ? 180 : t.d > 0.35 ? -90 : t.d < -0.35 ? 90 : 0;
      if (t.ring) {
        cls = 'ring';
        text = ad > 2.6 ? 'Alla rotatoria torna indietro' : t.d > 0.35 ? 'Alla rotatoria gira a sinistra' : t.d < -0.35 ? 'Alla rotatoria gira a destra' : 'Alla rotatoria prosegui dritto';
      } else text = ad > 2.6 ? 'Fai inversione' : t.d > 0 ? 'Svolta a sinistra' : 'Svolta a destra';
      dist = navDistance(t.at);
    } else {
      text = 'Prosegui fino alla meta';
      dist = navDistance(left);
    }
    const dest = `${this.target.name} · ${navDistance(left)}`;
    this.showBox(true);
    const L = this.last;
    if (L.text !== text) { L.text = text; this.el.text.textContent = text; }
    if (L.dist !== dist) { L.dist = dist; this.el.dist.textContent = dist; }
    if (L.dest !== dest) { L.dest = dest; this.el.dest.textContent = dest; }
    if (L.rot !== rot) { L.rot = rot; this.el.arrow.style.transform = `rotate(${rot}deg)`; }
    if (L.cls !== cls) { L.cls = cls; this.el.box.dataset.mode = cls; }
  }

  showBox(on) {
    if (this.shown === on || !this.el.box) return;
    this.shown = on;
    this.el.box.classList.toggle('hidden', !on);
  }

  /** Tratto ancora da percorrere (per minimappa e mappa grande): [[x, z], …] dalla tua posizione alla meta. */
  remaining() {
    if (!this.path) return null;
    const { pts, cum } = this.path;
    const here = this.sample(this.s);
    const out = [[here.x, here.z]];
    for (let i = 0; i < pts.length; i++) if (cum[i] > this.s) out.push([pts[i].x, pts[i].z]);
    return out;
  }

  /** Per l'HUD: percorso e meta (null se il navigatore è spento o sei al chiuso). */
  hudInfo() {
    if (!this.target || !this.path || this.game.interior) return null;
    const g = this.goal();
    return { route: this.remaining(), dest: { x: g.x, z: g.z } };
  }

  dispose() {
    this.clear(true);
    for (const o of [this.arrows, this.beacon]) {
      this.game.scene.remove(o);
      o.traverse((m) => {
        if (m.geometry) m.geometry.dispose();
        if (m.material) {
          if (m.material.map) m.material.map.dispose();
          m.material.dispose();
        }
      });
    }
  }
}
