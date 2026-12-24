// Kit delle grandi strutture visitabili «dal vivo»: aeroporto, Comune e Agenzia Assicurativa sono edifici veri dentro la
// città, senza porte di caricamento. Le vetrate sono trasparenti da entrambi i lati, i piani si raggiungono con scale,
// scale mobili e ascensori funzionanti e di sera l'interno si illumina.
// - BigSite: un edificio con il suo sistema di coordinate (flip = girato di 180°), geometrie unite per materiale e per
//   livello (poche draw call), collider nei corpi composti della città (world.addStaticBox), volumi per la telecamera,
//   insegne in atlante, folla cotta (crowd.js), personale agli sportelli, luci serali con i lampioni vicini della città
//   (world.lampPoints con il proprio piano: nessuna luce aggiunta) e riempimento emissivo dei materiali interni.
// - Slope: rampe (scale e scale mobili). Sopra una rampa il giocatore segue esattamente il piano dei gradini e la scala
//   mobile lo trasporta (SiteService, evento preStep della fisica).
// - Escalator, Lift, AutoDoor: parti che si muovono.
// - SiteService (game.sites): aggiorna gli edifici vicini, apre le porte automatiche, gestisce ascensori e rampe.
// Nessun uso dell'RNG della città: tutto si costruisce dopo di lei.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { PbrBatch, PBR, softBox, prng } from './pbrtex.js';
import { BM, SignAtlas, panoramicGlass, fitText } from './bigmat.js';
import { CROWD, CrowdBatch, Staff, Walker, WalkCycle, updateStaff } from './crowd.js';
import { graphicsOf } from './graphics-quality.js';
import { leafMaterial, pottedPlant, hedgeCloud } from './foliage.js';
import { loadSettings, MOBILE } from './settings.js';
import { PLAYER_RADIUS } from './player.js';
import { audio } from './audio.js';
import { tr } from './i18n.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (k) => k * k * (3 - 2 * k);
const CAM_MAT = new THREE.MeshBasicMaterial();
CAM_MAT.userData.sharedAsset = true;
const CAM_GEO = new THREE.BoxGeometry(1, 1, 1);
CAM_GEO.userData.shared = true;
const GRAVITY = 20; // come in game.js
const LIT_DAY = 0.62; // quota del riempimento interno di giorno
export const BELT = 0.55; // velocità delle scale mobili (m/s in orizzontale)

/** Quanta folla tenere secondo il preset grafico (e lo smartphone). */
export function siteDetail() {
  const t = graphicsOf(loadSettings()).tier;
  const density = { low: 0.4, medium: 0.75, ultra: 1 }[t] ?? 0.75;
  return { tier: t, density: MOBILE ? Math.min(0.45, density) : density, reach: { low: 95, medium: 150, ultra: 215 }[t] ?? 150, walkers: MOBILE || t === 'low' ? 3 : t === 'medium' ? 6 : 9 };
}

/* =====================================================================
   Edificio
   ===================================================================== */
export class BigSite {
  /**
   * @param {object} world  mondo della città
   * @param {{ id: string, x: number, z: number, flip?: boolean, base?: number, seed?: number, bounds: object }} o
   *   x, z = origine nel mondo; flip = girato di 180° (le coordinate locali restano le stesse); base = quota del piano
   *   terra; bounds = { x0, x1, z0, z1 } pianta locale (per capire quanto è lontano il giocatore)
   */
  constructor(world, o) {
    this.world = world;
    this.id = o.id;
    this.ox = o.x;
    this.oz = o.z;
    this.sg = o.flip ? -1 : 1;
    this.flip = !!o.flip;
    this.base = o.base || 0;
    this.bounds = o.bounds;
    this.root = new THREE.Group();
    this.root.position.set(o.x, 0, o.z);
    if (o.flip) this.root.rotation.y = Math.PI;
    this.root.userData.ownLod = true; // livelli di dettaglio propri: citylod.js non lo tocca
    world.root.add(this.root);
    this.root.updateMatrixWorld(true);
    this.layers = new Map();
    this.rnd = prng(o.seed || 1);
    this.quality = siteDetail();
    this.signs = new SignAtlas(MOBILE ? 1024 : 2048);
    this.crowds = new Map(); // livello → CrowdBatch
    this.staff = [];
    this.walkers = [];
    this.cycles = [];
    this.slopes = [];
    this.lifts = [];
    this.doors = [];
    this.escalators = [];
    this.glows = [];
    this.lits = [];
    this.ticks = [];
    this.always = []; // aggiornamenti che servono anche da lontano (aerei in volo)
    this.services = []; // fn(game, dt): attività di gioco del luogo (servizio al tavolo, sportelli)
    this.slopeReach = 3; // quanto possono sporgere le rampe dalla pianta
    this.night = -1;
    this.near = true;
    this.local = new THREE.Vector3();
    world.sites = world.sites || [];
    world.sites.push(this);
  }

  /* ---------- Coordinate ---------- */
  wx(x) { return this.ox + this.sg * x; }
  wz(z) { return this.oz + this.sg * z; }
  wa(a) { return this.flip ? a + Math.PI : a; }
  /** Punto del mondo → coordinate locali (y dal piano terra dell'edificio). */
  toLocal(p, out = this.local) {
    return out.set((p.x - this.ox) * this.sg, p.y - this.base, (p.z - this.oz) * this.sg);
  }

  /* ---------- Geometria ---------- */
  /** Livello di dettaglio: 'shell' sempre visibile; gli altri solo quando il giocatore è vicino (reach metri). */
  layer(name) {
    let l = this.layers.get(name);
    if (!l) {
      const group = new THREE.Group();
      this.root.add(group);
      l = { group, batch: new PbrBatch(), reach: name === 'shell' ? Infinity : this.quality.reach, cast: true };
      this.layers.set(name, l);
    }
    return l;
  }

  add(layer, mat, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, opts) {
    this.layer(layer).batch.add(mat, geo, x, this.base + y, z, rx, ry, rz, opts);
  }

  /** Livello di una zona sola (un negozio): si disegna entro reach metri dalla zona, su quel piano o quasi. */
  zone(name, { x0, x1, z0, z1, y = 0, reach = 40, cast = false }) {
    const l = this.layer(name), t = this.quality.tier;
    l.zone = { x0, x1, z0, z1, y };
    l.near = reach * (MOBILE || t === 'low' ? 0.55 : t === 'medium' ? 0.85 : 1);
    l.cast = cast;
    return name;
  }

  /** Scatola per estremi. solid = collider, cam = ostacolo per la telecamera. */
  box(layer, mat, x0, x1, y0, y1, z0, z1, { solid = false, cam = false } = {}) {
    if (mat) this.add(layer, mat, new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    if (solid) this.solid(x0, x1, y0, y1, z0, z1);
    if (cam) this.cam(x0, x1, y0, y1, z0, z1);
  }

  /** Superficie orizzontale vista dall'alto (pavimentazioni, strisce a terra). */
  flat(layer, mat, x0, x1, z0, z1, y = 0) {
    const g = new THREE.PlaneGeometry(Math.abs(x1 - x0), Math.abs(z1 - z0));
    g.rotateX(-Math.PI / 2);
    this.add(layer, mat, g, (x0 + x1) / 2, y, (z0 + z1) / 2);
  }

  /** Scatola con gli spigoli morbidi (banconi, cuscini, sedute). */
  soft(layer, mat, w, h, d, x, y, z, r = 0.02, ry = 0, rx = 0, rz = 0) {
    this.add(layer, mat, softBox(w, h, d, r, 2), x, y, z, rx, ry, rz);
  }

  cyl(layer, mat, r0, r1, h, x, y, z, { seg = 18, rx = 0, ry = 0, rz = 0, open = false } = {}) {
    this.add(layer, mat, new THREE.CylinderGeometry(r0, r1, h, seg, 1, open), x, y, z, rx, ry, rz);
  }

  solid(x0, x1, y0, y1, z0, z1) {
    const hx = Math.abs(x1 - x0) / 2, hy = Math.abs(y1 - y0) / 2, hz = Math.abs(z1 - z0) / 2;
    this.world.addStaticBox(this.wx((x0 + x1) / 2), this.base + (y0 + y1) / 2, this.wz((z0 + z1) / 2), hx, hy, hz);
  }

  /** Scatola fisica ruotata attorno a Y (arredi in diagonale). */
  solidY(cx, cy, cz, w, h, d, ry) {
    this.world.addStaticBox(this.wx(cx), this.base + cy, this.wz(cz), w / 2, h / 2, d / 2, this.wa(ry));
  }

  /** Volume invisibile che ferma la telecamera in terza persona. */
  cam(x0, x1, y0, y1, z0, z1) {
    const m = new THREE.Mesh(CAM_GEO, CAM_MAT);
    m.position.set(this.wx((x0 + x1) / 2), this.base + (y0 + y1) / 2, this.wz((z0 + z1) / 2));
    m.scale.set(Math.abs(x1 - x0) || 0.01, Math.abs(y1 - y0) || 0.01, Math.abs(z1 - z0) || 0.01);
    m.updateMatrixWorld(true);
    m.userData.sharedAsset = true;
    this.world.collidables.push(m);
    return m;
  }

  /** Corpo fisico per le rampe inclinate (asse Z): scatola ruotata attorno a X. */
  rampBox(cx, cy, cz, hx, hy, hz, rx) {
    if (!this.rampBody) {
      const b = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: this.world.staticMaterial });
      b.position.set(this.ox, this.base, this.oz);
      if (this.flip) b.quaternion.setFromEuler(0, Math.PI, 0);
      this.rampBody = b;
    }
    this.rampBody.addShape(new CANNON.Box(new CANNON.Vec3(hx, hy, hz)), new CANNON.Vec3(cx, cy, cz), new CANNON.Quaternion().setFromEuler(rx, 0, 0));
  }

  /** Corpo che si può spostare o disattivare (porte, cabine). Centro in coordinate locali. */
  mover(shapes, x, y, z) {
    const b = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: this.world.staticMaterial });
    for (const [w, h, d, ox, oy, oz] of shapes) b.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)), new CANNON.Vec3(ox, oy, oz));
    b.position.set(this.wx(x), this.base + y, this.wz(z));
    if (this.flip) b.quaternion.setFromEuler(0, Math.PI, 0);
    this.world.physics.addBody(b);
    this.world.bodies.push(b);
    return b;
  }

  /* ---------- Luci ---------- */
  /** Materiale luminoso: intensità di giorno e di notte. */
  glow(mat, day = 1.1, night = 2.2) {
    this.glows.push({ m: mat, day, night });
    mat.emissiveIntensity = day;
    return mat;
  }

  /**
   * Materiale di un interno: riempimento di luce calda (i soffitti illuminati), leggero di giorno e pieno di sera, e
   * meno riflessi azzurri del cielo rispetto alle superfici all'aperto.
   */
  lit(mat, k = 0.3, color = 0xffe7c4) {
    mat.envMapIntensity = (mat.envMapIntensity ?? 1) * 0.5;
    mat.emissive = new THREE.Color(color);
    if (mat.map) mat.emissiveMap = mat.map;
    else mat.emissive.multiply(mat.color);
    mat.emissiveIntensity = k * LIT_DAY;
    this.lits.push({ m: mat, k });
    return mat;
  }

  /** Punto luce del piano: i lampioni «reali» della città (sei in tutto) si spostano qui quando sei vicino, sul tuo piano. */
  lamp(x, y, z, y0 = -2, y1 = 60, k = 1) {
    const p = new THREE.Vector3(this.wx(x), this.base + y, this.wz(z));
    p.y0 = this.base + y0;
    p.y1 = this.base + y1;
    if (k !== 1) p.k = k;
    this.world.lampPoints.push(p);
  }

  /* ---------- Insegne ---------- */
  /** Insegna w × h metri centrata in (x, y, z) e rivolta verso ry; px = pixel per metro. */
  sign(draw, w, h, x, y, z, ry = 0, { px = 150, key = null, back = false } = {}) {
    const k = MOBILE ? 0.5 : 1;
    const r = this.signs.area(w * px * k, h * px * k, (g, pw, ph) => { draw(g, pw, ph); }, key);
    this.signs.quad(r, w, h, x, this.base + y, z, ry);
    if (back) this.signs.quad(r, w, h, x - Math.sin(ry) * back, this.base + y, z - Math.cos(ry) * back, ry + Math.PI);
    return r;
  }

  /** Scritta semplice su fondo pieno. */
  text(text, w, h, x, y, z, ry = 0, { bg = '#15181d', fg = '#ffffff', px = 150, back = false, font, weight = 600, raw = false } = {}) {
    this.sign((g, pw, ph) => {
      g.fillStyle = bg;
      g.fillRect(0, 0, pw, ph);
      fitText(g, raw ? text : tr(text), pw / 2, ph * 0.53, pw * 0.92, ph * 0.64, { align: 'center', color: fg, weight, ...(font ? { font } : {}) });
    }, w, h, x, y, z, ry, { px, back });
  }

  /* ---------- Interazioni e folla ---------- */
  /** Punto [E]: label testo o funzione, act(game). Vale solo sul suo piano. */
  spot(x, y, z, r, label, act, extra = {}) {
    const sp = { kind: 'site', site: this.id, x: this.wx(x), y: this.base + y, z: this.wz(z), r, label, act, ...extra };
    this.world.spots.push(sp);
    return sp;
  }

  crowd(layer) {
    let c = this.crowds.get(layer);
    if (!c) { c = new CrowdBatch(7 + this.crowds.size * 131 + this.id.length * 17, this.quality.density); this.crowds.set(layer, c); }
    return c;
  }

  /** Persona ferma in piedi (cotta nella folla del livello): state = stato dell'animatore. */
  person(layer, x, y, z, ry, opts = {}) {
    return this.crowd(layer).stand(x, this.base + y, z, ry, opts);
  }

  /** Addetto allo sportello (persona vera da vicino). look: aspetto; seat = quota della seduta se è seduto. */
  worker(layer, look, x, y, z, ry, opts = {}) {
    const st = new Staff(this.layer(layer).group, { ...this.crowd(layer).look({}), ...look }, x, this.base + y, z, ry, opts.seat != null ? { ...opts, seat: this.base + opts.seat } : opts);
    st.y = this.base + y;
    this.staff.push(st);
    return st;
  }

  /** Passanti su un percorso chiuso di punti locali: trolley true = tutti con la valigia, false = uno su due, null = nessuno. */
  walker(layer, route, start = 0, { trolley = true } = {}) {
    if (this.walkers.length >= this.quality.walkers) return null;
    const n = this.walkers.length, kinds = this.quality.walkers > 5 ? 5 : 3;
    if (!this.cycles[n % kinds]) {
      const colors = [0x2f5d8a, 0x8a2f3a, 0x2c2e33, 0x3f7a5a, 0xb8863a];
      this.cycles[n % kinds] = new WalkCycle(this.crowd(layer).look({ sleeves: 'long' }), { trolley: trolley !== null && (trolley || n % 2) ? colors[n % kinds] : null, frames: MOBILE ? 8 : 10 });
    }
    const w = new Walker(this.layer(layer).group, this.cycles[n % kinds], route.map((p) => ({ ...p, y: this.base + p.y })), start, 11 + n * 37);
    this.walkers.push(w);
    return w;
  }

  /** Persone ferme dei livelli indicati: presenti o tutte a casa (edificio chiuso). */
  setPeople(layers, on) { for (const n of layers) { const c = this.crowds.get(n); if (c) c.show(on); } }

  /** Aggiornamento periodico proprio dell'edificio: fn(t, dt, focusLocale, notte). */
  tick(fn) { this.ticks.push(fn); }

  /* ---------- Fine della costruzione ---------- */
  finish() {
    for (const [, l] of this.layers) {
      l.batch.build(l.group, { cast: l.cast, receive: true });
    }
    this.signMeshes = this.signs.build(this.layer('shell').group);
    for (const [name, c] of this.crowds) c.build(this.layer(name).group);
    if (this.rampBody) {
      this.world.physics.addBody(this.rampBody);
      this.world.bodies.push(this.rampBody);
    }
    this.root.updateMatrixWorld(true);
  }

  /** Distanza (m) dalla pianta dell'edificio; 0 = dentro. */
  distance(l) {
    const b = this.bounds;
    return Math.hypot(Math.max(0, b.x0 - l.x, l.x - b.x1), Math.max(0, b.z0 - l.z, l.z - b.z1));
  }

  inside(l = this.local) {
    const b = this.bounds;
    return l.x > b.x0 && l.x < b.x1 && l.z > b.z0 && l.z < b.z1;
  }

  /** t = tempo, focus = giocatore (mondo), night 0-1, openers = altre persone vicine (amici) in coordinate del mondo. */
  update(t, dt, focus, night, openers) {
    const l = this.toLocal(focus);
    const d = this.dist = this.distance(l);
    this.near = d < this.quality.reach;
    for (const [, ly] of this.layers) {
      let v = d < ly.reach;
      if (ly.zone) {
        const z = ly.zone;
        ly.gap = Math.abs(l.y - z.y) > 7 ? Infinity : Math.hypot(Math.max(0, z.x0 - l.x, l.x - z.x1), Math.max(0, z.z0 - l.z, l.z - z.z1));
        v = v && ly.gap < ly.near;
      }
      if (ly.group.visible !== v) ly.group.visible = v;
    }
    if (Math.abs(night - this.night) > 0.008) {
      this.night = night;
      for (const g of this.glows) g.m.emissiveIntensity = g.day + (g.night - g.day) * night;
      for (const g of this.lits) g.m.emissiveIntensity = g.k * (LIT_DAY + (1 - LIT_DAY) * night);
    }
    for (const fn of this.always) fn(t, dt, l, night, d);
    if (d > 260) return;
    const wp = this._wp || (this._wp = []);
    wp.length = 0;
    if (d < 90) {
      wp.push(l);
      for (const o of openers || []) wp.push(this.toLocal(o, new THREE.Vector3()));
      for (const w of this.walkers) wp.push({ x: w.pos.x, y: w.pos.y - this.base, z: w.pos.z });
    }
    for (const x of this.doors) x.update(dt, wp);
    for (const x of this.lifts) x.update(dt, l);
    if (d < 70) for (const x of this.escalators) x.update(t);
    const fw = this._fw || (this._fw = new THREE.Vector3());
    fw.set(l.x, l.y + this.base, l.z);
    if (this.near && dt > 0) for (const w of this.walkers) w.update(dt, fw);
    updateStaff(this.staff, dt, fw, d < 12);
    if (this.near) for (const [, c] of this.crowds) c.lod(fw);
    for (const fn of this.ticks) fn(t, dt, l, night, d);
  }

  dispose() {
    for (const w of this.walkers) w.dispose();
    for (const c of this.cycles) if (c) c.dispose();
    for (const s of this.staff) s.dispose();
  }

  /* =====================================================================
     Elementi ricorrenti
     ===================================================================== */
  /**
   * Facciata a vetri con montanti e traversi. axis 'x' = corre lungo X alla quota z = at (o 'z'); da a0 a a1; gaps =
   * [[da, a, altezza]] aperture per le porte. solid = collider, cam = ferma la telecamera.
   */
  glassWall(layer, { axis = 'x', at, a0, a1, y0, y1, bay = 3, rows = [], glass, frame, depth = 0.16, post = 0.08, gaps = [], solid = true, cam = true }) {
    const P = (g, a, y, r = 0) => (axis === 'x' ? this.add(layer, g[0], g[1], a, y, at, 0, r, 0) : this.add(layer, g[0], g[1], at, y, a, 0, r + Math.PI / 2, 0));
    const pane = (b0, b1, c0, c1) => { if (b1 - b0 > 0.02 && c1 - c0 > 0.02) P([glass, new THREE.PlaneGeometry(b1 - b0, c1 - c0)], (b0 + b1) / 2, (c0 + c1) / 2); };
    const bar = (b0, b1, c0, c1, dp = depth) => this.box(layer, frame, ...(axis === 'x' ? [b0, b1, c0, c1, at - dp / 2, at + dp / 2] : [at - dp / 2, at + dp / 2, c0, c1, b0, b1]));
    const block = (b0, b1, c0, c1) => {
      if (b1 - b0 < 0.02 || c1 - c0 < 0.02) return;
      const e = axis === 'x' ? [b0, b1, c0, c1, at - 0.09, at + 0.09] : [at - 0.09, at + 0.09, c0, c1, b0, b1];
      if (solid) this.solid(...e);
      if (cam) this.cam(...e);
    };
    const gs = [...gaps].sort((p, q) => p[0] - q[0]);
    let c = a0;
    for (const [g0, g1, gh] of gs) {
      pane(c, g0, y0, y1); block(c, g0, y0, y1);
      pane(g0, g1, y0 + gh, y1); block(g0, g1, y0 + gh, y1);
      bar(g0 - post, g0, y0, y0 + gh); bar(g1, g1 + post, y0, y0 + gh); bar(g0 - post, g1 + post, y0 + gh, y0 + gh + 0.14);
      c = g1;
    }
    pane(c, a1, y0, y1); block(c, a1, y0, y1);
    const n = Math.max(1, Math.round((a1 - a0) / bay));
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      const g = gs.find((q) => a > q[0] - 0.05 && a < q[1] + 0.05);
      bar(a - post / 2, a + post / 2, g ? y0 + g[2] : y0, y1);
    }
    for (const r of [y0 + 0.06, ...rows, y1 - 0.06]) {
      let b = a0;
      for (const [g0, g1, gh] of gs) if (r < y0 + gh) { bar(b, g0, r - 0.045, r + 0.045, depth * 0.8); b = g1; }
      bar(b, a1, r - 0.045, r + 0.045, depth * 0.8);
    }
  }

  /** Parapetto di vetro con corrimano d'acciaio lungo un asse. */
  rail(layer, x0, z0, x1, z1, y, { glass, steel, h = 1.08, solid = true } = {}) {
    const ax = Math.abs(x1 - x0) > Math.abs(z1 - z0), len = ax ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, ry = ax ? 0 : Math.PI / 2;
    this.add(layer, glass, new THREE.PlaneGeometry(len, h - 0.1), cx, y + (h - 0.1) / 2 + 0.06, cz, 0, ry, 0);
    this.add(layer, steel, new THREE.CylinderGeometry(0.028, 0.028, len, 10), cx, y + h, cz, 0, ry, Math.PI / 2);
    this.box(layer, steel, ...(ax ? [Math.min(x0, x1), Math.max(x0, x1), y - 0.02, y + 0.1, cz - 0.035, cz + 0.035] : [cx - 0.035, cx + 0.035, y - 0.02, y + 0.1, Math.min(z0, z1), Math.max(z0, z1)]));
    const n = Math.max(1, Math.round(len / 2.4));
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      this.add(layer, steel, new THREE.BoxGeometry(0.03, h, 0.05), x0 + (x1 - x0) * k, y + h / 2, z0 + (z1 - z0) * k, 0, ry, 0);
    }
    if (solid) this.solid(...(ax ? [Math.min(x0, x1), Math.max(x0, x1), y, y + 1.45, cz - 0.06, cz + 0.06] : [cx - 0.06, cx + 0.06, y, y + 1.45, Math.min(z0, z1), Math.max(z0, z1)]));
  }

  /** Colonna tonda con collare. */
  column(layer, mat, x, z, y0, y1, r, { collar = null, solid = true, seg = 22 } = {}) {
    this.cyl(layer, mat, r, r, y1 - y0, x, (y0 + y1) / 2, z, { seg, open: true });
    if (collar) for (const y of [y0 + 0.09, y1 - 0.09]) this.cyl(layer, collar, r + 0.05, r + 0.05, 0.18, x, y, z, { seg });
    if (solid) this.solid(x - r * 0.86, x + r * 0.86, y0, y1, z - r * 0.86, z + r * 0.86);
  }

  /**
   * Scala dritta che sale lungo Z da (z0, y0) a (z1, y1): gradini di pietra con toppa luminosa, fianchi chiusi, parapetti
   * di vetro e corrimano. Il giocatore segue il piano dei gradini (slope).
   */
  stairs(layer, { x0, x1, z0, z1, y0, y1, mat, side, glass, steel, led = null, rails = [1, 1], n = null }) {
    const dir = Math.sign(z1 - z0), H = y1 - y0, run = Math.abs(z1 - z0), N = n || Math.round(H / 0.1667), rise = H / N, tread = run / N;
    for (let k = 0; k < N; k++) {
      const za = z0 + dir * k * tread, top = y0 + (k + 1) * rise;
      this.box(layer, mat, x0, x1, top - 0.07, top, za, za + dir * (tread + 0.02));
      this.box(layer, side, x0, x1, top - rise - 0.02, top - 0.07, za + dir * 0.02, za + dir * 0.05);
      if (led) this.box(layer, led, x0 + 0.25, x1 - 0.25, top - 0.088, top - 0.074, za + dir * 0.012, za + dir * 0.02);
    }
    this.stringer(layer, side, x0, x1, z0, z1, y0, y1, 0.06, 0.5);
    this.slope({ x0, x1, y0, y1, z0, z1, belt: 0 });
    rails.forEach((on, i) => { if (on) this.slopeRail(layer, i ? x1 : x0, z0, z1, y0, y1, glass, steel); });
    this.slopeCam(x0, x1, z0, z1, y0, y1);
  }

  /** Fianco inferiore di una rampa: solido obliquo sotto il piano dei gradini, tagliato alla quota di partenza. */
  stringer(layer, mat, x0, x1, z0, z1, y0, y1, over = 0, under = 0.6, flat = 0) {
    const dir = Math.sign(z1 - z0), k = (y1 - y0) / Math.abs(z1 - z0), run = Math.abs(z1 - z0);
    const s = new THREE.Shape();
    // Profilo nel piano (corsa, quota), poi estruso in larghezza
    s.moveTo(-flat, y0 - over);
    s.lineTo(0, y0 - over);
    s.lineTo(run, y1 - over);
    s.lineTo(run + flat, y1 - over);
    s.lineTo(run + flat, y1 - Math.min(0.55, under));
    s.lineTo(run, y1 - under - 0.05);
    const cut = Math.min(run, (under + 0.05 - 0.32) / k);
    s.lineTo(Math.max(0, cut), y0 - 0.32);
    s.lineTo(-flat, y0 - 0.32);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: Math.abs(x1 - x0), bevelEnabled: false });
    // corsa → ±Z, estrusione → X
    g.rotateY(-Math.PI / 2);
    if (dir < 0) { g.scale(1, 1, -1); flipWinding(g); }
    this.add(layer, mat, g, Math.max(x0, x1), 0, z0);
  }

  /** Chiusura sotto il tratto basso di una rampa (dove non si passa in piedi): pannello triangolare e collider. */
  understair(layer, mat, x0, x1, z0, z1, y0, y1, { under = 0.9, clear = 2.25, skip = null } = {}) {
    const dir = Math.sign(z1 - z0), k = (y1 - y0) / Math.abs(z1 - z0);
    const a = Math.max(0, (under - 0.3) / k), c = Math.min(Math.abs(z1 - z0), (clear + under) / k);
    const s = new THREE.Shape();
    s.moveTo(a, y0);
    s.lineTo(c, y0);
    s.lineTo(c, y0 + c * k - under + 0.04);
    s.lineTo(a, y0 + a * k - under + 0.04);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: Math.abs(x1 - x0), bevelEnabled: false });
    g.rotateY(-Math.PI / 2);
    if (dir < 0) { g.scale(1, 1, -1); flipWinding(g); }
    this.add(layer, mat, g, Math.max(x0, x1), 0, z0);
    const za = z0 + dir * a, zb = z0 + dir * c;
    for (let i = 0; i < 4; i++) {
      const p0 = za + ((zb - za) * i) / 4, p1 = za + ((zb - za) * (i + 1)) / 4, h = Math.max(0.3, (a + ((c - a) * (i + 1)) / 4) * k - under);
      // skip = fascia centrale dove passa una scala più bassa: lì niente collider
      for (const [a0, a1] of skip ? [[x0, skip[0]], [skip[1], x1]] : [[x0, x1]]) this.solid(a0, a1, y0, y0 + h, Math.min(p0, p1), Math.max(p0, p1));
    }
  }

  /** Parapetto obliquo di vetro con corrimano e collider. */
  slopeRail(layer, x, z0, z1, y0, y1, glass, steel, { h = 0.98, rubber = null } = {}) {
    const run = z1 - z0, H = y1 - y0, L = Math.hypot(run, H), a = Math.atan2(H, Math.abs(run)), s = Math.sign(run);
    const rx = -a * s, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
    const pane = new THREE.PlaneGeometry(Math.abs(run), h - 0.12);
    const p = pane.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + (p.getX(i) / Math.abs(run)) * H);
    pane.rotateY(s > 0 ? -Math.PI / 2 : Math.PI / 2);
    if (glass) this.add(layer, glass, pane, x, cy + h / 2 + 0.02, cz);
    this.add(layer, rubber || steel, new THREE.CylinderGeometry(0.03, 0.03, L, 10), x, cy + h, cz, rx + Math.PI / 2, 0, 0);
    if (steel) this.add(layer, steel, new THREE.BoxGeometry(0.05, 0.09, L), x, cy + 0.02, cz, rx, 0, 0);
    this.rampBox(x, cy + 0.7, cz, 0.05, 0.72, L / 2, rx);
  }

  /** Volume per la telecamera sotto una rampa (una scala di scatole). */
  slopeCam(x0, x1, z0, z1, y0, y1, parts = 5) {
    for (let i = 0; i < parts; i++) {
      const za = z0 + ((z1 - z0) * i) / parts, zb = z0 + ((z1 - z0) * (i + 1)) / parts, y = y0 + ((y1 - y0) * i) / parts;
      this.cam(x0, x1, Math.max(y0, y - 0.7), y + 0.05, Math.min(za, zb), Math.max(za, zb));
    }
  }

  /**
   * Rampa percorribile: fascia x0-x1 da z0 (quota y0) a z1 (quota y1) con `flat` metri in piano a ogni capo; belt =
   * velocità del nastro lungo il verso di salita (negativa = scende). Collider appena sotto il piano.
   */
  slope({ x0, x1, y0, y1, z0, z1, belt = 0, flat = 0 }) {
    const dir = Math.sign(z1 - z0), run = Math.abs(z1 - z0), H = y1 - y0, L = Math.hypot(run, H), a = Math.atan2(H, run);
    const s = { x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0, z1, y0, y1, dir, run, k: H / run, belt, flat };
    this.slopes.push(s);
    // La faccia superiore del collider sta d metri sotto il piano dei gradini: abbastanza da non toccare mai la sfera del
    // giocatore quando i piedi seguono il piano (la sfera su un piano inclinato tocca più avanti del suo punto più basso)
    const T = 0.3, d = PLAYER_RADIUS * (1 / Math.cos(a) - 1) + 0.025;
    const cy = (y0 + y1) / 2 - d - (T / 2) / Math.cos(a), cz = (z0 + z1) / 2;
    this.rampBox((x0 + x1) / 2, cy, cz, Math.abs(x1 - x0) / 2, T / 2, L / 2, -a * dir);
    return s;
  }

  /** Quota del piano della rampa sotto il punto locale (null se il punto è fuori). */
  static slopeY(s, x, z) {
    if (x < s.x0 || x > s.x1) return null;
    const p = (z - s.z0) * s.dir;
    if (p < -s.flat || p > s.run + s.flat) return null;
    return s.y0 + clamp(p, 0, s.run) * s.k;
  }

  /** File di sedute su trave (sala d'attesa): n posti, facing 0 = guardano verso +Z. bench = ci si può sedere. */
  seats(layer, x, z, facing, n, y, { pad, metal, prefix, place = 'site', pitch = 0.6, arms = true }) {
    const c = Math.cos(facing), s = Math.sin(facing), len = n * pitch;
    const at = (dx, dy, dz, geo, mat, rx = 0) => {
      const e = new THREE.Euler(rx, facing, 0, 'YXZ'), q = new THREE.Quaternion().setFromEuler(e);
      geo.applyQuaternion(q);
      this.add(layer, mat, geo, x + dx * c + dz * s, y + dy, z - dx * s + dz * c);
    };
    for (let i = 0; i < n; i++) {
      const dx = (i - (n - 1) / 2) * pitch;
      at(dx, 0.43, 0.02, softBox(pitch - 0.05, 0.07, 0.48, 0.025, 2), pad, -0.06);
      at(dx, 0.72, -0.27, softBox(pitch - 0.05, 0.5, 0.06, 0.025, 2), pad, -0.2);
    }
    at(0, 0.34, 0, new THREE.BoxGeometry(len, 0.06, 0.09), metal);
    const legs = Math.max(2, Math.round(len / 1.8) + 1);
    for (let i = 0; i < legs; i++) {
      const dx = -len / 2 + 0.25 + ((len - 0.5) * i) / (legs - 1);
      at(dx, 0.17, 0, new THREE.BoxGeometry(0.05, 0.3, 0.06), metal);
      at(dx, 0.02, 0, new THREE.BoxGeometry(0.06, 0.03, 0.56), metal);
    }
    if (arms) for (let i = 0; i <= n; i++) at((i - n / 2) * pitch, 0.6, 0.02, new THREE.BoxGeometry(0.03, 0.025, 0.36), metal);
    this.solidY(x - 0.02 * s, y + 0.24, z - 0.02 * c, len, 0.48, 0.5, facing);
    this.solidY(x - 0.3 * s, y + 0.5, z - 0.3 * c, len, 1, 0.12, facing);
    const b = this.world.addBench(prefix || this.id, this.wx(x), this.base + y, this.base + y + 0.47, this.wz(z), this.wa(facing), len, place);
    b.local = { x, y, z, facing };
    return b;
  }

  /** Mette un viaggiatore seduto al posto i di una fila (il posto risulta occupato). */
  sitOn(layer, b, i, look = {}) {
    const L = b.local, off = b.seats[i].off, c = Math.cos(L.facing), s = Math.sin(L.facing);
    if (this.crowd(layer).sit(L.x + off * c, this.base + L.y + 0.47, L.z - off * s, L.facing, { look })) b.seats[i].npc = true;
  }

  /** Lampadario/faretto a disco incassato (emissivo) con il suo punto luce facoltativo. */
  downlight(layer, led, x, y, z, r = 0.14) {
    this.cyl(layer, led, r, r, 0.02, x, y, z, { seg: 14 });
  }

  /** Pianta in vaso grande (fioriera con alberello o cespuglio). */
  plant(layer, x, z, y, { pot, trunk, h = 2.2, r = 0.42, solid = true, kind = null }) {
    const rn = this.rnd, ph = 0.62;
    // Vaso con il bordo ripiegato e il terriccio
    const pts = [[r * 0.72, 0], [r * 0.78, 0.02], [r * 0.98, ph - 0.05], [r, ph], [r * 0.9, ph], [r * 0.88, ph - 0.07]].map(([a, b]) => new THREE.Vector2(a, b));
    this.add(layer, pot, new THREE.LatheGeometry(pts, 28), x, y, z);
    this.cyl(layer, this.soil(), r * 0.88, r * 0.88, 0.02, x, y + ph - 0.07, z, { seg: 20 });
    const p = pottedPlant(kind || (h <= 1.4 ? 'sansevieria' : rn() < 0.55 ? 'kentia' : 'ficus'), rn, h - ph + 0.1, this.quality.density), a = rn() * 6;
    this.add(layer, this.leaves(), p.leaves, x, y + ph - 0.07, z, 0, a, 0, { uv: 'keep' });
    if (p.stems) this.add(layer, trunk, p.stems, x, y + ph - 0.07, z, 0, a);
    if (solid) this.solid(x - r * 0.8, x + r * 0.8, y, y + 0.9, z - r * 0.8, z + r * 0.8);
  }

  /** Siepe squadrata di foglie vere, base in y. */
  hedge(layer, x0, x1, z0, z1, y, h, { solid = false } = {}) {
    const w = x1 - x0, d = z1 - z0, turn = d > w;
    this.add(layer, this.leaves(), hedgeCloud(this.rnd, turn ? d : w, h, turn ? w : d, this.quality.density), (x0 + x1) / 2, y, (z0 + z1) / 2, 0, turn ? Math.PI / 2 : 0, 0, { uv: 'keep' });
    if (solid) this.solid(x0, x1, y, y + h, z0, z1);
  }

  /** Materiali comuni delle piante del sito. */
  leaves() { return this._leaves || (this._leaves = leafMaterial()); }
  soil() { return this._soil || (this._soil = new THREE.MeshStandardMaterial({ color: 0x3b2c20, roughness: 1 })); }
}

/** Inverte il verso dei triangoli (dopo una riflessione). */
function flipWinding(g) {
  if (g.index) {
    const a = g.index.array;
    for (let i = 0; i < a.length; i += 3) { const t = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t; }
  } else {
    for (const k of ['position', 'normal', 'uv']) {
      const at = g.attributes[k];
      if (!at) continue;
      const n = at.itemSize, a = at.array;
      for (let i = 0; i < at.count; i += 3) for (let c = 0; c < n; c++) { const p = (i + 1) * n + c, q = (i + 2) * n + c, t = a[p]; a[p] = a[q]; a[q] = t; }
    }
  }
  g.computeVertexNormals();
}

/* =====================================================================
   Scala mobile
   ===================================================================== */
const STEP_D = 0.4; // passo dei gradini lungo il nastro
const ESC_FLAT = 0.95; // tratto in piano a ogni capo
const ESC_W = 1.12; // larghezza utile

export class Escalator {
  /**
   * Scala mobile lungo Z: dal basso (z0, y0) all'alto (z1, y1), centrata in x. up = true sale, false scende.
   * mats: { steel, dark, rubber, glass, tread, yellow, led }
   */
  constructor(S, layer, { x, z0, z1, y0, y1, up = true, mats }) {
    this.S = S;
    this.x = x; this.z0 = z0; this.z1 = z1; this.y0 = y0; this.y1 = y1;
    this.dir = Math.sign(z1 - z0);
    this.run = Math.abs(z1 - z0);
    this.up = up;
    const H = y1 - y0, hw = ESC_W / 2, L = Math.hypot(this.run, H);
    this.L = L;
    S.stringer(layer, mats.steel, x - hw - 0.3, x + hw + 0.3, z0, z1, y0, y1, 0.02, 0.92, ESC_FLAT);
    for (const s of [-1, 1]) {
      const xr = x + s * (hw + 0.1);
      // Zoccolo d'acciaio accanto ai gradini e parapetto di vetro con il corrimano di gomma
      this.band(layer, mats.dark, xr - 0.1, xr + 0.12, -0.02, 0.1);
      this.band(layer, mats.glass, xr, xr, 0.1, 0.9, true);
      this.band(layer, mats.rubber, xr - 0.04, xr + 0.04, 0.9, 0.965);
      if (mats.led) this.band(layer, mats.led, xr - 0.012, xr + 0.012, 0.872, 0.9);
      // Testate tonde del corrimano
      for (const [z, y, e] of [[z0 - this.dir * ESC_FLAT, y0, -1], [z1 + this.dir * ESC_FLAT, y1, 1]]) {
        const t = new THREE.TorusGeometry(0.4, 0.036, 8, 14, Math.PI);
        t.rotateZ(-Math.PI / 2);
        t.rotateY(e * this.dir > 0 ? -Math.PI / 2 : Math.PI / 2);
        S.add(layer, mats.rubber, t, xr, y + 0.53, z);
      }
      // Collider dei fianchi: due tratti in piano e quello inclinato
      const a = Math.atan2(H, this.run);
      S.rampBox(xr, (y0 + y1) / 2 + 0.62, (z0 + z1) / 2, 0.07, 0.66, L / 2, -a * this.dir);
      for (const [z, y, e] of [[z0, y0, -1], [z1, y1, 1]]) {
        const zb = z + e * this.dir * ESC_FLAT;
        S.solid(xr - 0.07, xr + 0.07, y, y + 1.3, Math.min(z, zb), Math.max(z, zb));
      }
    }
    // Pettini gialli e piastre d'acciaio ai due capi
    for (const [z, y, e] of [[z0, y0, -1], [z1, y1, 1]]) {
      const za = z + e * this.dir * ESC_FLAT, zb = za + e * this.dir * 0.9;
      S.box(layer, mats.steel, x - hw - 0.3, x + hw + 0.3, y - 0.01, y + 0.012, Math.min(za, zb), Math.max(za, zb));
      S.box(layer, mats.yellow, x - hw, x + hw, y + 0.004, y + 0.018, Math.min(za, za - e * this.dir * 0.05), Math.max(za, za - e * this.dir * 0.05));
    }
    S.slope({ x0: x - hw, x1: x + hw, y0, y1, z0, z1, belt: up ? BELT : -BELT, flat: ESC_FLAT });
    // Piano d'arrivo in alto (il solaio comincia dopo la piastra)
    const zt = z1 + this.dir * ESC_FLAT;
    S.solid(x - hw - 0.3, x + hw + 0.3, y1 - 0.4, y1 - 0.03, Math.min(z1, zt), Math.max(z1, zt));
    S.slopeCam(x - hw - 0.3, x + hw + 0.3, z0, z1, y0, y1);
    // Gradini: un'istanza ciascuno, fatti scorrere lungo il nastro
    this.path = ESC_FLAT * 2 + L;
    this.n = Math.ceil(this.path / STEP_D);
    const g = new THREE.BoxGeometry(ESC_W - 0.02, 0.05, STEP_D + 0.02);
    const riser = new THREE.BoxGeometry(ESC_W - 0.02, 0.21, 0.03);
    riser.translate(0, -0.12, -this.dir * STEP_D * 0.5);
    this.steps = new THREE.InstancedMesh(mergeTwo(g, riser), mats.tread, this.n);
    this.steps.frustumCulled = false;
    this.steps.receiveShadow = true;
    const lip = new THREE.BoxGeometry(ESC_W - 0.02, 0.006, 0.03);
    lip.translate(0, 0.026, -this.dir * (STEP_D * 0.5 - 0.02));
    this.lips = new THREE.InstancedMesh(lip, mats.yellow, this.n);
    this.lips.frustumCulled = false;
    S.layer(layer).group.add(this.steps, this.lips);
    this.m = new THREE.Matrix4();
    this.phase = 0;
    S.escalators.push(this);
    this.update(0);
  }

  /** Fascia che segue il profilo (piano, salita, piano): scatola per tratto, o lastra di vetro. */
  band(layer, mat, x0, x1, lo, hi, pane = false) {
    const S = this.S, d = this.dir, za = this.z0 - d * ESC_FLAT, zb = this.z1 + d * ESC_FLAT;
    const pts = [[0, this.y0], [ESC_FLAT, this.y0], [ESC_FLAT + this.run, this.y1], [this.run + ESC_FLAT * 2, this.y1]];
    const s = new THREE.Shape();
    pts.forEach(([p, y], i) => (i ? s.lineTo(p, y + lo) : s.moveTo(p, y + lo)));
    for (let i = pts.length - 1; i >= 0; i--) s.lineTo(pts[i][0], pts[i][1] + hi);
    s.closePath();
    const g = pane ? new THREE.ShapeGeometry(s) : new THREE.ExtrudeGeometry(s, { depth: Math.max(0.002, x1 - x0), bevelEnabled: false });
    g.rotateY(-Math.PI / 2);
    if (d < 0) { g.scale(1, 1, -1); flipWinding(g); }
    S.add(layer, mat, g, x1, 0, za);
    void zb;
  }

  /** Avanzamento lungo il nastro → [corsa orizzontale, quota]. */
  at(p) {
    if (p <= ESC_FLAT) return [p, this.y0];
    if (p >= ESC_FLAT + this.L) return [ESC_FLAT + this.run + (p - ESC_FLAT - this.L), this.y1];
    const k = (p - ESC_FLAT) / this.L;
    return [ESC_FLAT + k * this.run, this.y0 + k * (this.y1 - this.y0)];
  }

  update(t) {
    // Velocità lungo il nastro uguale al trasporto del giocatore (BELT è la componente orizzontale)
    const v = BELT * (this.L / this.run), wrap = this.n * STEP_D;
    this.phase = ((t * v) % STEP_D) * (this.up ? 1 : -1);
    const za = this.z0 - this.dir * ESC_FLAT;
    for (let i = 0; i < this.n; i++) {
      let p = i * STEP_D + this.phase;
      p = ((p % wrap) + wrap) % wrap;
      const [r, y] = this.at(Math.min(p, this.path));
      this.m.makeTranslation(this.x, this.S.base + y - 0.02, za + this.dir * r);
      this.steps.setMatrixAt(i, this.m);
      this.lips.setMatrixAt(i, this.m);
    }
    this.steps.instanceMatrix.needsUpdate = true;
    this.lips.instanceMatrix.needsUpdate = true;
  }
}

function mergeTwo(a, b) {
  const pa = a.attributes.position, pb = b.attributes.position;
  const g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'uv']) {
    const x = a.attributes[k], y = b.attributes[k], o = new Float32Array(x.array.length + y.array.length);
    o.set(x.array); o.set(y.array, x.array.length);
    g.setAttribute(k, new THREE.BufferAttribute(o, x.itemSize));
  }
  const ia = a.index.array, ib = b.index.array, idx = new Uint16Array(ia.length + ib.length);
  idx.set(ia);
  for (let i = 0; i < ib.length; i++) idx[ia.length + i] = ib[i] + pa.count;
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  void pb;
  return g;
}

/* =====================================================================
   Porte automatiche
   ===================================================================== */
export class AutoDoor {
  /** Due ante di vetro che scorrono lungo X in una parete a quota z. w = luce totale. */
  constructor(S, layer, { x, z, y = 0, w = 2.8, h = 2.7, mats, reach = 3.2, locked = null }) {
    this.S = S;
    this.x = x; this.y = y; this.z = z; this.w = w;
    this.reach = reach;
    this.open = 0;
    this.locked = locked; // funzione → true se la porta resta chiusa
    this.leaves = [];
    const lw = w / 2;
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(lw - 0.08, h - 0.12), mats.glass);
      pane.position.y = h / 2;
      const b = new PbrBatch();
      b.add(mats.steel, new THREE.BoxGeometry(lw, 0.07, 0.05), 0, 0.035, 0);
      b.add(mats.steel, new THREE.BoxGeometry(lw, 0.07, 0.05), 0, h - 0.035, 0);
      for (const e of [-1, 1]) b.add(mats.steel, new THREE.BoxGeometry(0.05, h, 0.05), e * (lw / 2 - 0.025), h / 2, 0);
      b.build(g);
      g.add(pane);
      g.position.set(x + (s * lw) / 2, S.base + y, z);
      S.layer(layer).group.add(g);
      this.leaves.push({ g, s });
    }
    this.body = S.mover([[w, h, 0.14, 0, h / 2, 0]], x, y, z);
    S.doors.push(this);
  }

  update(dt, people) {
    let want = 0;
    if (!(this.locked && this.locked())) {
      for (const p of people) {
        if (Math.abs(p.y - this.y) < 1.6 && Math.abs(p.x - this.x) < this.w / 2 + 0.7 && Math.abs(p.z - this.z) < this.reach) { want = 1; break; }
      }
    }
    if (want === this.open) return;
    if (want && this.open === 0 && dt > 0 && this.S.dist < 14) audio.doorSlide && audio.doorSlide(0.5);
    this.open = clamp(this.open + Math.sign(want - this.open) * dt * 1.9, 0, 1);
    const off = ease(this.open) * (this.w / 2 - 0.08);
    for (const l of this.leaves) l.g.position.x = this.x + l.s * (this.w / 4 + off);
    this.body.collisionResponse = this.open < 0.4;
  }
}

/* =====================================================================
   Ascensore panoramico
   ===================================================================== */
const CAB = { w: 2.1, d: 1.9, h: 2.5, open: 1.24, doorH: 2.2, vmax: 2.2, acc: 1.2, doorT: 1.0 };

export class Lift {
  /**
   * Ascensore con vano di vetro centrato in (x, z), porte verso +Z (side = 1) o −Z (−1). floors = quote dei piani,
   * names = nomi dei piani, mats = { steel, dark, glass, led, floor }.
   */
  constructor(S, layer, { x, z, side = 1, floors, names, mats, top }) {
    this.S = S;
    this.x = x; this.z = z; this.side = side;
    this.floors = floors; this.names = names;
    this.floor = 0; this.y = floors[0]; this.v = 0;
    this.state = 'idle'; this.door = 0; this.timer = 0; this.target = null;
    this.calls = new Set();
    this.rider = false;
    const W = CAB.w / 2 + 0.12, D = CAB.d / 2 + 0.12, T = top ?? floors[floors.length - 1] + 3.4;
    const zf = z + side * D, zb = z - side * D;
    this.zf = zf;
    // Vano: montanti e traversi d'acciaio, tre lati di vetro, collider
    for (const sx of [-1, 1]) for (const zz of [zf, zb]) S.box(layer, mats.steel, x + sx * W - 0.05, x + sx * W + 0.05, floors[0] - 0.05, T, zz - 0.05, zz + 0.05);
    for (let y = floors[0] + 3; y < T; y += 3) {
      for (const sx of [-1, 1]) S.box(layer, mats.steel, x + sx * W - 0.03, x + sx * W + 0.03, y - 0.04, y + 0.04, Math.min(zf, zb), Math.max(zf, zb));
      S.box(layer, mats.steel, x - W, x + W, y - 0.04, y + 0.04, zb - 0.03, zb + 0.03);
    }
    for (const sx of [-1, 1]) {
      S.add(layer, mats.glass, new THREE.PlaneGeometry(D * 2, T - floors[0]), x + sx * W, (T + floors[0]) / 2, z, 0, Math.PI / 2, 0);
      S.solid(x + sx * W - 0.05, x + sx * W + 0.05, floors[0], T, Math.min(zf, zb), Math.max(zf, zb));
    }
    S.add(layer, mats.glass, new THREE.PlaneGeometry(W * 2, T - floors[0]), x, (T + floors[0]) / 2, zb);
    S.solid(x - W, x + W, floors[0], T, zb - 0.05, zb + 0.05);
    S.box(layer, mats.steel, x - W - 0.06, x + W + 0.06, T - 0.14, T, Math.min(zf, zb) - 0.06, Math.max(zf, zb) + 0.06);
    // Fronte: ai lati e sopra le porte pannelli d'acciaio, a ogni piano le porte di piano con il display
    const ho = CAB.open / 2;
    this.landing = [];
    this.lampMats = [];
    floors.forEach((y, f) => {
      const yt = f < floors.length - 1 ? floors[f + 1] : T;
      for (const sx of [-1, 1]) {
        const a = x + sx * ho, b = x + sx * W;
        S.box(layer, mats.glass === mats.front ? mats.steel : mats.front || mats.steel, Math.min(a, b), Math.max(a, b), y, y + CAB.doorH + 0.12, zf - 0.03, zf + 0.03);
        S.solid(Math.min(a, b), Math.max(a, b), y, yt, zf - 0.05, zf + 0.05);
      }
      S.box(layer, mats.dark, x - W, x + W, y + CAB.doorH, y + CAB.doorH + 0.42, zf - 0.04, zf + 0.04);
      S.add(layer, mats.glass, new THREE.PlaneGeometry(W * 2, yt - y - CAB.doorH - 0.42), x, (yt + y + CAB.doorH + 0.42) / 2, zf);
      S.solid(x - ho, x + ho, y + CAB.doorH, yt, zf - 0.05, zf + 0.05);
      const leaves = [];
      for (const s of [-1, 1]) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(ho, CAB.doorH, 0.035), mats.front || mats.steel);
        m.position.set(x + (s * ho) / 2, S.base + y + CAB.doorH / 2, zf - side * 0.0);
        m.castShadow = m.receiveShadow = true;
        S.layer(layer).group.add(m);
        leaves.push(m);
      }
      const body = S.mover([[CAB.open, CAB.doorH, 0.12, 0, CAB.doorH / 2, 0]], x, y, zf);
      // Display del piano (canvas condiviso) e pulsante di chiamata
      const lamp = new THREE.MeshStandardMaterial({ color: 0x20242a, emissive: 0xffb020, emissiveIntensity: 0.25, roughness: 0.4 });
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 16), lamp);
      btn.rotation.x = Math.PI / 2;
      btn.position.set(x + side * (W + 0.02) * 1, S.base + y + 1.12, zf + side * 0.065);
      S.layer(layer).group.add(btn);
      S.box(layer, mats.dark, x + side * (W + 0.02) - 0.07, x + side * (W + 0.02) + 0.07, y + 0.98, y + 1.28, Math.min(zf + side * 0.03, zf + side * 0.055), Math.max(zf + side * 0.03, zf + side * 0.055));
      this.lampMats.push(lamp);
      this.landing.push({ leaves, body, y });
      S.spot(x + side * 0.4, y, zf + side * 0.95, 1.15, () => (this.rider ? null : this.floor === f && this.state !== 'moving' ? 'aprire le porte dell\'ascensore' : 'chiamare l\'ascensore'), (g) => this.call(f, g));
    });
    // Display dei piani: una sola texture per tutte le porte
    const c = document.createElement('canvas');
    c.width = 192; c.height = 64;
    this.dispC = c;
    this.disp = new THREE.CanvasTexture(c);
    this.disp.colorSpace = THREE.SRGBColorSpace;
    const dm = new THREE.MeshBasicMaterial({ map: this.disp, toneMapped: false });
    floors.forEach((y) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.24), dm);
      m.position.set(x, S.base + y + CAB.doorH + 0.21, zf + side * 0.045);
      if (side < 0) m.rotation.y = Math.PI;
      S.layer(layer).group.add(m);
    });
    // Cabina
    const cab = this.cab = new THREE.Group();
    const b = new PbrBatch();
    b.add(mats.floor, new THREE.BoxGeometry(CAB.w, 0.1, CAB.d), 0, -0.05, 0);
    b.add(mats.steel, new THREE.BoxGeometry(CAB.w, 0.12, CAB.d), 0, CAB.h + 0.06, 0);
    b.add(mats.led, new THREE.BoxGeometry(CAB.w - 0.5, 0.02, CAB.d - 0.5), 0, CAB.h - 0.012, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(mats.steel, new THREE.BoxGeometry(0.06, CAB.h, 0.06), sx * (CAB.w / 2 - 0.03), CAB.h / 2, sz * (CAB.d / 2 - 0.03));
    for (const sx of [-1, 1]) {
      b.add(mats.glass, new THREE.PlaneGeometry(CAB.d - 0.12, CAB.h), sx * (CAB.w / 2 - 0.02), CAB.h / 2, 0, 0, Math.PI / 2, 0);
      b.add(mats.steel, new THREE.CylinderGeometry(0.02, 0.02, CAB.d - 0.3, 10), sx * (CAB.w / 2 - 0.08), 0.95, 0, Math.PI / 2, 0, 0);
      b.add(mats.steel, new THREE.BoxGeometry(0.02, 0.3, CAB.d - 0.12), sx * (CAB.w / 2 - 0.02), 0.15, 0);
    }
    b.add(mats.glass, new THREE.PlaneGeometry(CAB.w - 0.12, CAB.h), 0, CAB.h / 2, -side * (CAB.d / 2 - 0.02));
    b.add(mats.steel, new THREE.CylinderGeometry(0.02, 0.02, CAB.w - 0.3, 10), 0, 0.95, -side * (CAB.d / 2 - 0.08), 0, 0, Math.PI / 2);
    for (const sx of [-1, 1]) b.add(mats.steel, new THREE.BoxGeometry((CAB.w - CAB.open) / 2, CAB.h, 0.05), sx * (CAB.w / 2 + CAB.open / 2) / 2, CAB.h / 2, side * (CAB.d / 2 - 0.02));
    b.add(mats.dark, new THREE.BoxGeometry(0.03, 0.62, 0.26), CAB.w / 2 - 0.09, 1.3, side * 0.45);
    b.build(cab);
    cab.position.set(x, S.base + this.y, z);
    S.layer(layer).group.add(cab);
    this.cabDoors = [-1, 1].map((s) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(ho, CAB.doorH, 0.03), mats.front || mats.steel);
      m.position.set((s * ho) / 2, CAB.doorH / 2, side * (CAB.d / 2 + 0.03));
      cab.add(m);
      return m;
    });
    this.body = S.mover([[CAB.w, 0.2, CAB.d + 0.24, 0, -0.1, 0]], x, this.y, z);
    // Dentro la cabina: pulsantiera
    this.panel = S.spot(x, this.y, z, 0.95, () => (this.rider || this.state === 'moving' ? null : 'scegliere il piano'), (g) => this.openPanel(g));
    S.lifts.push(this);
    this.pose();
    this.show();
  }

  /** Il giocatore è dentro la cabina ferma? (coordinate locali) */
  inCab(p) {
    return this.state !== 'moving' && Math.abs(p.x - this.x) < CAB.w / 2 && Math.abs(p.z - this.z) < CAB.d / 2 && Math.abs(p.y - this.y) < 0.8;
  }

  inDoorway(p) {
    return Math.abs(p.x - this.x) < 0.95 && Math.abs(p.z - this.zf) < 0.95 && Math.abs(p.y - this.y) < 0.8;
  }

  call(f, g) {
    audio.click();
    if (this.floor === f && this.state !== 'moving' && this.target == null) { this.holdOpen(); return; }
    this.calls.add(f);
    this.lampMats[f].emissiveIntensity = 2;
    g.toast('Ascensore chiamato: arriva tra poco.');
  }

  holdOpen() {
    if (this.state === 'moving') return;
    if (this.state === 'open') { this.timer = 0; return; }
    if (this.state !== 'opening') { this.state = 'opening'; if (this.S.dist < 25) audio.liftDoor(); }
  }

  openPanel(g) {
    const dl = g.dialogs, n = this.floors.length;
    const btns = [];
    for (let f = n - 1; f >= 0; f--) btns.push(`<button class="lift-btn${this.floor === f ? ' here' : ''}" data-act="go" data-f="${f}"><b>${f === 0 ? 'T' : f}</b><span>${this.names[f]}</span></button>`);
    const go = (f) => { dl.close(); this.ride(f, g); };
    dl.show({
      title: '🛗 Ascensore',
      subtitle: `Scegli il piano (tasti 0-${n - 1})`,
      body: `<div class="lift-panel"><div class="lift-screen">${this.names[this.floor]}</div><div class="lift-grid">${btns.join('')}</div>
        <button class="lift-btn open" data-act="open"><b>◀▶</b><span>Apri le porte</span></button></div>`,
      handlers: { go: (d) => go(Number(d.f)), open: () => { dl.close(); this.holdOpen(); } },
      keyHandler: (e) => {
        const k = Number(e.key);
        if (e.key >= '0' && e.key <= '9' && k < n) { e.preventDefault(); go(k); }
      },
    });
  }

  /** Il giocatore parte per il piano f: in piedi nella cabina, con la vista sull'atrio. */
  ride(f, g) {
    if (this.rider || !this.inCab(this.S.toLocal(g.player.feet, new THREE.Vector3()))) return;
    audio.click();
    if (f === this.floor) { this.holdOpen(); return; }
    this.target = f;
    if (this.door > 0) { this.state = 'closing'; audio.liftDoor(); } else { this.state = 'moving'; this.v = 0; }
    this.rider = true;
    this.game = g;
    const p = this.S.toLocal(g.player.feet, new THREE.Vector3());
    this.off = { x: clamp(p.x, this.x - 0.6, this.x + 0.6), z: clamp(p.z, this.z - 0.5, this.z + 0.5) };
    const pl = g.player;
    pl.setPhysicsEnabled(false);
    pl.setPose('stand', new THREE.Vector3(this.S.wx(this.off.x), this.S.base + this.y + 0.012, this.S.wz(this.off.z)), this.S.wa(this.side > 0 ? Math.PI : 0));
    g.rig.firstPerson = false;
    this.cam = (dt, camera) => {
      // Dall'angolo delle porte verso il fondo di vetro: si vede l'atrio che scende
      const S = this.S, y = S.base + this.y;
      camera.position.set(S.wx(this.x + 0.85), y + 2.25, S.wz(this.z + this.side * 0.8));
      camera.lookAt(S.wx(this.x - 0.5), y + 1.0, S.wz(this.z - this.side * 1.6));
    };
    g.cameraOverride = this.cam;
  }

  release() {
    const g = this.game;
    this.rider = false;
    if (!g) return;
    if (g.cameraOverride === this.cam) g.cameraOverride = null;
    const S = this.S, f = S.wa(this.side > 0 ? 0 : Math.PI);
    g.player.setPose('auto');
    g.player.setPhysicsEnabled(true);
    g.player.setPosition(S.wx(this.off.x), S.base + this.y + 0.02, S.wz(this.off.z), f);
    g.rig.yaw = f + Math.PI;
    g.toast(this.names[this.floor]);
    audio.liftHum(0);
  }

  update(dt, p) {
    const inD = this.inDoorway(p) || this.inCab(p);
    if (this.target == null && !this.rider && this.state !== 'moving' && this.calls.size) {
      for (const f of this.calls) {
        if (f === this.floor) { this.calls.delete(f); this.lampMats[f].emissiveIntensity = 0.25; this.holdOpen(); continue; }
        if (inD) break;
        this.target = f;
        this.state = this.door > 0 ? 'closing' : 'moving';
        this.v = 0;
        break;
      }
    }
    const ds = dt / CAB.doorT;
    switch (this.state) {
      case 'opening':
        this.door = Math.min(1, this.door + ds);
        if (this.door >= 1) { this.state = 'open'; this.timer = 0; }
        break;
      case 'open':
        this.timer += dt;
        if (inD) this.timer = 0;
        if (this.timer > 5) { this.state = 'closing'; if (this.S.dist < 20) audio.liftDoor(); }
        break;
      case 'closing':
        if (!this.rider && this.inDoorway(p)) { this.state = 'opening'; break; }
        this.door = Math.max(0, this.door - ds);
        if (this.door <= 0) {
          if (this.target != null && this.target !== this.floor) { this.state = 'moving'; this.v = 0; } else { this.state = 'idle'; this.target = null; }
        }
        break;
      case 'moving': {
        const ty = this.floors[this.target], dist = Math.abs(ty - this.y);
        this.v = Math.max(0.15, Math.min(CAB.vmax, this.v + CAB.acc * dt, Math.sqrt(2 * CAB.acc * dist)));
        const step = this.v * dt;
        if (step >= dist) {
          this.y = ty; this.v = 0; this.floor = this.target; this.target = null;
          this.calls.delete(this.floor);
          this.lampMats[this.floor].emissiveIntensity = 0.25;
          if (this.S.dist < 25) { audio.liftDing(); audio.liftDoor(); }
          this.state = 'opening';
        } else this.y += Math.sign(ty - this.y) * step;
        break;
      }
      default:
        // Vicino alla porta di piano la cabina ferma si apre da sola
        if (this.inDoorway(p) && this.S.dist < 1) this.holdOpen();
    }
    this.pose();
    if (this.rider) {
      const pl = this.game.player;
      if (pl.posePosition) pl.posePosition.y = this.S.base + this.y + 0.012;
      if ((this.state === 'opening' && this.door > 0.55) || this.state === 'open') this.release();
    }
    const hum = dt > 0 && this.state === 'moving' && this.rider ? 1 : 0;
    if (hum !== this.hum) { this.hum = hum; audio.liftHum(hum); }
  }

  pose() {
    const S = this.S, key = `${this.y.toFixed(3)}|${this.door.toFixed(3)}`;
    if (key === this.key) return;
    this.key = key;
    this.cab.position.y = S.base + this.y;
    this.body.position.y = S.base + this.y;
    this.body.aabbNeedsUpdate = true;
    this.panel.y = S.base + this.y;
    const ho = CAB.open / 2, e = ease(this.door) * (ho - 0.03);
    this.cabDoors.forEach((m, i) => { const s = i ? 1 : -1; m.position.x = s * (ho / 2 + e); });
    this.landing.forEach((L, f) => {
      const o = this.state !== 'moving' && f === this.floor ? e : 0;
      L.leaves.forEach((m, i) => { const s = i ? 1 : -1; m.position.x = this.x + s * (ho / 2 + o); });
      L.body.collisionResponse = o < ho * 0.6;
    });
    this.show();
  }

  /** Display: piano e freccia della direzione. */
  show() {
    const f = this.floors.reduce((b, y, i) => (Math.abs(y - this.y) < Math.abs(this.floors[b] - this.y) ? i : b), 0);
    const dir = this.state === 'moving' && this.target != null ? Math.sign(this.floors[this.target] - this.y) : 0;
    const k = `${f}|${dir}`;
    if (k === this.shown) return;
    this.shown = k;
    const g = this.dispC.getContext('2d');
    g.fillStyle = '#0b0d10';
    g.fillRect(0, 0, 192, 64);
    g.fillStyle = '#ffb63c';
    g.font = '700 46px "Oswald", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(f === 0 ? 'T' : String(f), 70, 35);
    if (dir) {
      g.beginPath();
      const y0 = dir > 0 ? 46 : 18, y1 = dir > 0 ? 16 : 48;
      g.moveTo(112, y0); g.lineTo(148, y0); g.lineTo(130, y1);
      g.closePath();
      g.fill();
    }
    this.disp.needsUpdate = true;
  }

  /** Smontaggio durante la corsa (partita chiusa, arresto…). */
  abort() {
    if (!this.rider) return;
    this.rider = false;
    audio.liftHum(0);
    const g = this.game;
    if (g && g.cameraOverride === this.cam) g.cameraOverride = null;
  }
}

/* =====================================================================
   Servizio di gioco
   ===================================================================== */
export class SiteService {
  constructor(game) {
    this.game = game;
    this.sites = (game.world && game.world.sites) || [];
    this.t = 0;
    this.on = null; // rampa su cui si trova il giocatore
    this.pre = () => this.preStep();
    game.physics.addEventListener('preStep', this.pre);
    this._l = new THREE.Vector3();
  }

  /** Edificio in cui si trova il giocatore (o null). */
  current() {
    return this.sites.find((s) => s.dist === 0) || null;
  }

  get riding() {
    return this.sites.some((s) => s.lifts.some((l) => l.rider));
  }

  update(dt) {
    const g = this.game;
    if (g.interior || !g.world.root.visible) return;
    this.t += dt;
    CROWD.uT.value = this.t;
    const night = g.lastNight || 0;
    CROWD.uFill.value = night * 0.2;
    const focus = g.driving ? g.mapPosition() : g.player.feet;
    const f = this._f || (this._f = new THREE.Vector3());
    f.set(focus.x, focus.y != null ? focus.y : 0, focus.z);
    const friends = g.remotes && g.remotes.outdoorFeet ? g.remotes.outdoorFeet() : null;
    for (const s of this.sites) {
      s.update(this.t, dt, f, night, friends);
      for (const fn of s.services) fn(g, dt);
    }
  }

  /** Sulle rampe il giocatore segue il piano dei gradini; la scala mobile lo porta. Dopo il solutore, prima dell'integrazione. */
  preStep() {
    const g = this.game, pl = g.player;
    this.on = null;
    if (!pl || !pl.bodyInWorld || pl.pose !== 'auto' || g.interior || g.driving) return;
    const b = pl.body;
    for (const S of this.sites) {
      if (!S.slopes.length || S.dist > S.slopeReach) continue;
      const l = S.toLocal(b.position, this._l), feet = l.y - PLAYER_RADIUS;
      for (const s of S.slopes) {
        let y = BigSite.slopeY(s, l.x, l.z);
        if (y == null) continue;
        const p = (l.z - s.z0) * s.dir, inc = p >= 0 && p <= s.run;
        // In cima la sfera scavalca lo spigolo del solaio invece di sbatterci
        let k = s.k;
        const e = s.run - p;
        if (e >= 0 && e < PLAYER_RADIUS * 0.96) {
          const q = Math.sqrt(PLAYER_RADIUS * PLAYER_RADIUS - e * e), r = s.y1 - PLAYER_RADIUS + q;
          if (r > y) { y = r; k = Math.min(k, e / q); }
        }
        const d = feet - y;
        if (d > 0.34 || d < -0.55 || b.velocity.y > 3) continue;
        const dt = 1 / 60, vz = b.velocity.z * S.sg * s.dir; // velocità verso l'alto della rampa
        b.position.z += s.belt * s.dir * S.sg * dt;
        b.force.y += b.mass * GRAVITY;
        b.velocity.y = (inc ? (vz + s.belt) * k : 0) + clamp((0.006 - d) * 14, -3, 3);
        this.on = s;
        return;
      }
    }
  }

  dispose() {
    this.game.physics.removeEventListener('preStep', this.pre);
    for (const s of this.sites) {
      for (const l of s.lifts) l.abort();
      s.dispose();
    }
    this.sites = [];
  }
}

/** Insieme di materiali comuni dei grandi edifici moderni (ognuno registra le proprie luci). */
export function modernMats(S, { floor = 0xd6d5d0, accent = 0x1f6fb5, tint = 0xbfd6dc } = {}) {
  const M = {
    floor: S.lit(BM.terrazzo(floor), 0.24),
    floor2: S.lit(BM.terrazzo(0xc9c2b4, 'terrazzo2'), 0.24),
    carpet: S.lit(BM.carpet(0x7a828c), 0.26),
    wall: S.lit(BM.plaster(0xf1efe9), 0.34),
    wallDark: S.lit(BM.panelWood(0x7d5835), 0.3),
    slats: S.lit(BM.slats(0xc0935f), 0.34),
    concrete: S.lit(BM.concrete(0xc3c1bb), 0.26),
    ceiling: S.lit(BM.ceiling(0xf3f3f0), 0.4),
    alu: BM.alu(0xd9dee2),
    aluDark: BM.alu(0x3a4048, { key: 'aluD' }),
    glass: panoramicGlass({ tint }),
    rail: panoramicGlass({ tint: 0xd8ebea, opacity: 0.16, reflect: 1.1 }),
    steel: PBR.metal(0xc9ced3, { rough: 0.3 }),
    chrome: PBR.chrome(0xe9edf0, { rough: 0.14 }),
    frame: BM.paint(0x2b3036, { rough: 0.42, metal: 0.65 }),
    white: BM.paint(0xf4f5f5, { rough: 0.35, coat: 0.4 }),
    black: BM.paint(0x17191d, { rough: 0.38, coat: 0.5 }),
    accent: BM.paint(accent, { rough: 0.35, coat: 0.5 }),
    rubber: PBR.rubber(0x141416),
    tread: PBR.metal(0x767c82, { rough: 0.46, rep: 9 }),
    yellow: BM.paint(0xf2c21b, { rough: 0.5 }),
    leather: PBR.leather(0x23262b),
    led: S.glow(BM.led(0xfff0da, 1.05), 1.05, 2.1),
    ledCool: S.glow(BM.led(0xdcebff, 1), 1, 1.9),
    pot: BM.paint(0xe9e7e1, { rough: 0.55 }),
    leaf: new THREE.MeshStandardMaterial({ color: 0x3f7a3c, roughness: 0.82 }),
    trunk: PBR.wood(0x6b4a30),
    top: BM.marble(0xf2f0ea, 0xa8a6a1, { key: 'top', n: 1, joint: 0 }),
  };
  M.lift = { steel: M.steel, dark: M.black, glass: M.rail, led: M.led, floor: M.floor2, front: BM.paint(0xb9c0c6, { rough: 0.28, metal: 0.9 }) };
  M.esc = { steel: M.steel, dark: M.black, rubber: M.rubber, glass: M.rail, tread: M.tread, yellow: M.yellow, led: M.led };
  return M;
}
