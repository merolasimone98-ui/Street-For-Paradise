// Dettagli lontani: i pezzi che da dove si guarda occuperebbero appena un paio di pixel (maniglie, cartelli, tazzine,
// viti dei veicoli…) non si disegnano. Nelle viste ampie sono oltre metà delle chiamate di disegno e non si vedono.
// Si usa solo il livello (layers) delle mesh, mai `visible`: il resto del gioco non se ne accorge.
// - Pezzi fermi della città: riuniti in celle di CELL metri, ordinati per grandezza; cambiando distanza si accendono o si
//   spengono solo quelli tra la vecchia e la nuova soglia.
// - Gruppi che si muovono (veicoli, persone): stessa regola, con la distanza dal centro del gruppo.
// I sottoalberi con userData.ownLod (aeroporto, stazione, centro civico: bigbuild.js) si regolano da soli.
import * as THREE from 'three';
import { MOBILE } from './settings.js';

const CELL = 32;
const NEAR = 16; // m: più vicino di così si disegna sempre tutto
const R_MAX = 3.4; // m: i pezzi più grandi si vedono da ogni punto della mappa
/** Raggio/distanza sotto cui un pezzo non si disegna (0,0015 ≈ 3 pixel di diametro a 1080p). */
const SMALL = { low: 0.0026, medium: 0.0017, ultra: 0.0013 };

const _s = new THREE.Sphere(), _p = new THREE.Vector3();

/** Gruppo di mesh vicine tra loro, dalla più grande alla più piccola; le prime `cut` si disegnano. */
class Pack {
  constructor(x, z) { this.x = x; this.y = 0; this.z = z; this.rad = 0; this.list = []; this.cut = 0; this.r = null; }

  seal() {
    this.list.sort((a, b) => b.r - a.r);
    this.r = new Float32Array(this.list.map((e) => e.r));
    this.list = this.list.map((e) => e.o);
    this.cut = this.list.length;
    return this;
  }

  /** Accende le mesh con raggio ≥ min. */
  show(min) {
    const { list, r } = this, n = list.length;
    while (this.cut < n && r[this.cut] >= min) list[this.cut++].layers.enable(0);
    while (this.cut > 0 && r[this.cut - 1] < min) list[--this.cut].layers.disable(0);
  }
}

/** Mesh regolabili di un sottoalbero con centro e raggio nel mondo. */
function collect(o, fn) {
  if (o.userData.ownLod) return;
  if (o.isMesh && o.frustumCulled && !o.isSkinnedMesh && o.geometry && o.geometry.attributes.position) {
    if (o.isInstancedMesh) { if (!o.boundingSphere) o.computeBoundingSphere(); _s.copy(o.boundingSphere); } else {
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      _s.copy(o.geometry.boundingSphere);
    }
    _s.applyMatrix4(o.matrixWorld);
    if (_s.radius > 0 && _s.radius < R_MAX) fn(o, _s.center, _s.radius);
  }
  for (const c of o.children) collect(c, fn);
}

export class CityLod {
  constructor(scene, root) {
    this.scene = scene;
    this.root = root;
    this.cells = null; // celle della città (al primo aggiornamento, a mondo finito)
    this.moving = new Map(); // gruppo della scena → Pack
    this.turn = 0;
    this.t = 0;
    this.last = new THREE.Vector3(1e9, 0, 0);
    this.lastFov = 0;
    this.k = SMALL.medium;
  }

  /** Preset grafico: 'low' | 'medium' | 'ultra'. */
  setTier(tier) {
    this.k = (SMALL[tier] || SMALL.medium) * (MOBILE ? 1.3 : 1);
    this.last.x = 1e9;
  }

  build() {
    this.root.updateMatrixWorld(true);
    const cells = new Map();
    collect(this.root, (o, c, r) => {
      const i = Math.floor(c.x / CELL), j = Math.floor(c.z / CELL), key = i * 4096 + j;
      let p = cells.get(key);
      if (!p) { cells.set(key, p = new Pack((i + 0.5) * CELL, (j + 0.5) * CELL)); p.rad = CELL * 0.71; }
      p.list.push({ o, r });
    });
    this.cells = [...cells.values()].map((p) => p.seal());
  }

  /** Mesh di un gruppo mobile; `old` si riaccende tutto prima di rifare l'elenco (pezzi aggiunti o sostituiti). */
  pack(g, old) {
    if (old) old.show(0);
    g.updateMatrixWorld(true);
    _p.setFromMatrixPosition(g.matrixWorld);
    const p = new Pack(_p.x, _p.z), x = _p.x, y = _p.y, z = _p.z;
    collect(g, (o, c, r) => {
      p.list.push({ o, r });
      p.rad = Math.max(p.rad, Math.hypot(c.x - x, c.y - y, c.z - z));
    });
    return p.seal();
  }

  /** Dopo che la camera è al suo posto. Negli interni la città resta com'era davanti alla porta (rest() per chi si muove). */
  update(dt, cam) {
    const moved = cam.position.distanceToSquared(this.last);
    this.t -= dt;
    if (moved < 16 && this.t > 0 && Math.abs(cam.fov - this.lastFov) < this.lastFov * 0.12) return;
    this.t = 0.4;
    this.last.copy(cam.position);
    this.lastFov = cam.fov;
    const k = this.k * (cam.fov / 60), { x, z } = cam.position;
    if (!this.cells) this.build();
    for (const p of this.cells) {
      const d = Math.hypot(p.x - x, p.z - z) - p.rad;
      p.show(d < NEAR ? 0 : d * k);
    }
    const kids = this.scene.children, seen = this.moving;
    for (const g of kids) {
      if (g === this.root || g.isLight || !(g.children.length || g.isMesh) || g.userData.ownLod) continue;
      let p = seen.get(g);
      if (!p) seen.set(g, p = this.pack(g, null));
      const e = g.matrixWorld.elements, d = Math.hypot(e[12] - x, e[14] - z) - p.rad;
      p.show(d < NEAR ? 0 : d * k);
    }
    // Un gruppo alla volta si ricontrolla: guidatori saliti, pezzi del tuning, modelli caricati dopo
    const g = kids[this.turn++ % kids.length];
    if (seen.has(g)) seen.set(g, this.pack(g, seen.get(g)));
    // Chi lascia la scena (o passa in un'altra) torna intero
    for (const [o, p] of seen) if (o.parent !== this.scene) { p.show(0); seen.delete(o); }
  }

  /** Negli interni e nelle altre scene i gruppi mobili (persone, veicoli, amici) tornano interi; uscendo si riparte da capo. */
  rest() {
    if (!this.moving.size) return;
    for (const p of this.moving.values()) p.show(0);
    this.moving.clear();
    this.last.x = 1e9;
  }

  dispose() {
    this.moving.clear();
    this.cells = null;
  }
}
