// Interni 3D accessibili (casa, ospedale, minimarket, officina, banca, locale) con collider Cannon-es.
// Ogni interno viene costruito al momento dell'ingresso in una zona remota della mappa e distrutto all'uscita.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { makePerson, HumanAnimator, randomLook, makeHelmet, makeHeldItem } from './characters.js';
import { HELMETS } from './items.js';
import { buildVehicleMesh } from './vehicle.js';
import { makeCrucifix, makeMadonna, frescoTexture, makeOliveBranch } from './sacred.js';
import { disposeObject3D } from './ui.js';
import { seededRandom } from './birthdata.js';
import { tr } from './i18n.js';
import { buildSportsHall, buildStadium } from './sportscenes.js';
import { buildDanceSchool, buildMusicLab } from './arts.js';
import { buildQuizRoom, buildLabQuizCorner } from './quizroom.js';
import { QUIZ_TEC } from './musicquiz.js';
import { buildPastry, buildFlorist, buildTobacco } from './townshops.js';
import { buildSansevero } from './naples.js';
import { buildBasilica } from './basilica.js';
import { buildCarriage } from './carriage.js';
import { buildAirCabin } from './aircabin.js';
import { buildHotel } from './hotel.js';
import { buildShowroom } from './showroom.js';
import { buildDmvInterior } from './dmv.js';
import { buildPostOffice } from './postoffice.js';
import { PBR, softBox, pillowGeometry } from './pbrtex.js';
import { ChestOfDrawers, CHEST } from './storageart.js';
import { officerLook } from './uniforms.js';

export const INTERIOR_ORIGIN = new THREE.Vector3(4000, 0, 4000);
/** Garage di casa: 4 box affiancati, muso verso la serranda (+Z). */
export const GARAGE_LAYOUT = { w: 18, d: 14, h: 4.4, bays: [-6.75, -2.25, 2.25, 6.75], bayZ: -1.8 };
const DOOR_W = 1.8;
const DOOR_H = 2.6;

/* =====================================================================
   Texture procedurali (usate sia come map sia come bumpMap per un look PBR)
   ===================================================================== */
function canvasTex(size, draw, repeatX = 1, repeatY = 1) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.anisotropy = 8;
  return t;
}

const shade = (hex, l) => new THREE.Color(hex).offsetHSL(0, 0, l).getStyle();

function noiseFill(g, size, base, amount, rng) {
  g.fillStyle = new THREE.Color(base).getStyle();
  g.fillRect(0, 0, size, size);
  const img = g.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rng() - 0.5) * amount;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
}

const TEX = {
  wood(base, rng, rx, ry) {
    return canvasTex(512, (g, S) => {
      const rows = 8;
      const h = S / rows;
      for (let r = 0; r < rows; r++) {
        let x = -rng() * 200;
        while (x < S) {
          const len = 160 + rng() * 220;
          g.fillStyle = shade(base, (rng() - 0.5) * 0.12);
          g.fillRect(x, r * h, len, h);
          g.strokeStyle = 'rgba(0,0,0,0.08)';
          for (let k = 0; k < 6; k++) {
            g.beginPath();
            const y = r * h + rng() * h;
            g.moveTo(x, y);
            g.bezierCurveTo(x + len * 0.3, y + 3, x + len * 0.6, y - 3, x + len, y);
            g.stroke();
          }
          g.fillStyle = 'rgba(0,0,0,0.35)';
          g.fillRect(x, r * h, 2, h);
          x += len;
        }
        g.fillStyle = 'rgba(0,0,0,0.4)';
        g.fillRect(0, r * h, S, 2);
      }
    }, rx, ry);
  },
  tiles(base, grout, rng, n, rx, ry) {
    return canvasTex(512, (g, S) => {
      g.fillStyle = grout;
      g.fillRect(0, 0, S, S);
      const t = S / n;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        g.fillStyle = shade(typeof base === 'function' ? base(x, y) : base, (rng() - 0.5) * 0.05);
        g.fillRect(x * t + 2, y * t + 2, t - 4, t - 4);
      }
    }, rx, ry);
  },
  marble(rng, rx, ry) {
    return canvasTex(512, (g, S) => {
      noiseFill(g, S, 0xeae6df, 10, rng);
      for (let k = 0; k < 18; k++) {
        g.strokeStyle = `rgba(120,115,110,${0.08 + rng() * 0.15})`;
        g.lineWidth = 1 + rng() * 2;
        g.beginPath();
        let x = rng() * S, y = 0;
        g.moveTo(x, y);
        while (y < S) { x += (rng() - 0.5) * 60; y += 20 + rng() * 30; g.lineTo(x, y); }
        g.stroke();
      }
      g.strokeStyle = 'rgba(0,0,0,0.15)';
      g.strokeRect(0, 0, S, S);
    }, rx, ry);
  },
  concrete(base, rng, rx, ry, stains = 0) {
    return canvasTex(512, (g, S) => {
      noiseFill(g, S, base, 22, rng);
      for (let i = 0; i < stains; i++) {
        const r = 20 + rng() * 70;
        const x = rng() * S, y = rng() * S;
        const grd = g.createRadialGradient(x, y, 0, x, y, r);
        grd.addColorStop(0, 'rgba(20,18,15,0.45)');
        grd.addColorStop(1, 'rgba(20,18,15,0)');
        g.fillStyle = grd;
        g.fillRect(x - r, y - r, r * 2, r * 2);
      }
      g.strokeStyle = 'rgba(0,0,0,0.12)';
      g.lineWidth = 2;
      g.strokeRect(0, 0, S, S);
    }, rx, ry);
  },
  plaster(base, rng, rx = 2, ry = 1) {
    return canvasTex(256, (g, S) => noiseFill(g, S, base, 9, rng), rx, ry);
  },
  brick(rng, rx, ry) {
    return canvasTex(512, (g, S) => {
      g.fillStyle = '#5b4a40';
      g.fillRect(0, 0, S, S);
      const bh = 32, bw = 96;
      for (let y = 0; y < S; y += bh) {
        for (let x = (y / bh) % 2 ? -bw / 2 : 0; x < S; x += bw) {
          g.fillStyle = shade(0x8a4a36, (rng() - 0.5) * 0.12);
          g.fillRect(x + 3, y + 3, bw - 6, bh - 6);
        }
      }
    }, rx, ry);
  },
};

function signTexture(text, color, bg = 'rgba(8,8,12,0.92)', w = 1024, h = 256) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.fillStyle = color;
  g.shadowColor = color;
  g.shadowBlur = 24;
  g.font = `600 ${Math.floor(h * 0.5)}px "Oswald", "Impact", sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const label = tr(text); // insegne nella lingua scelta (al momento in cui entri nell'edificio)
  g.font = `600 ${Math.floor(h * 0.5 * Math.min(1, 14 / Math.max(14, label.length * 0.9)))}px "Oswald", "Impact", sans-serif`;
  g.fillText(label, w / 2, h / 2 + 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const std = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, ...opts });

/* =====================================================================
   Interior
   ===================================================================== */
export class Interior {
  /**
   * @param {{ scene: THREE.Scene, physics: CANNON.World, staticMaterial: CANNON.Material,
   *           door: object, ctx: { familyId: string, city: object, seed: number } }} opts
   */
  constructor({ scene, physics, staticMaterial, door, ctx }) {
    this.scene = scene;
    this.physics = physics;
    this.staticMaterial = staticMaterial;
    this.door = door;
    this.ctx = ctx;
    // Case degli amici (multiplayer): ogni casella ha il suo arredo (le altre porte non cambiano: slot assente = 0)
    this.rng = seededRandom((ctx.seed ^ door.type.length * 7919 ^ (door.slot ?? 0) * 104729) >>> 0);
    this.group = new THREE.Group();
    this.group.position.copy(INTERIOR_ORIGIN);
    this.bodies = [];
    this.collidables = [];
    this.animators = [];
    this.interactables = [];
    this.seats = [];
    this.kitchen = null;
    this.time = 0;

    const builder = BUILDERS[door.type] || BUILDERS.home;
    this.size = builder(this, ctx);
    scene.add(this.group);
    this.group.updateMatrixWorld(true);
  }

  /** Punto di comparsa (coordinate mondo) rivolto verso l'interno (spawnLocal se il costruttore lo sposta). */
  get spawn() {
    const s = this.spawnLocal;
    if (s) return { x: INTERIOR_ORIGIN.x + s.x, z: INTERIOR_ORIGIN.z + s.z, facing: s.facing ?? Math.PI };
    return { x: INTERIOR_ORIGIN.x, z: INTERIOR_ORIGIN.z + this.size.d / 2 - 3.2, facing: Math.PI };
  }

  /** Punto della porta d'uscita (coordinate mondo; exitLocal se la porta non è al centro della parete). */
  get exitPoint() {
    const e = this.exitLocal;
    if (e) return { x: INTERIOR_ORIGIN.x + e.x, z: INTERIOR_ORIGIN.z + e.z };
    return { x: INTERIOR_ORIGIN.x, z: INTERIOR_ORIGIN.z + this.size.d / 2 - 0.6 };
  }

  /** Converte coordinate locali dell'interno in coordinate mondo. */
  toWorld(x, y, z) {
    return new THREE.Vector3(INTERIOR_ORIGIN.x + x, INTERIOR_ORIGIN.y + y, INTERIOR_ORIGIN.z + z);
  }

  /** Punto di interazione [E] in coordinate locali. */
  interact(x, z, label, action, data = {}, radius = 1.7) {
    this.interactables.push({ x: INTERIOR_ORIGIN.x + x, z: INTERIOR_ORIGIN.z + z, label, action, data, radius });
  }

  /**
   * Valigia (bagaglio a mano) in piedi accanto alla porta di casa: [E] per aprirla o lasciarla, [F] per prenderla.
   * Si vede solo a casa tua e quando non la porti (game.syncLuggage aggiorna `luggageMesh.visible`).
   */
  luggageCorner(x, z, rotY, ix, iz) {
    const bag = makeHeldItem('suitcase');
    bag.position.y = 0.597; // le ruote toccano il pavimento
    const holder = new THREE.Group();
    holder.add(bag);
    holder.position.set(x, 0, z);
    holder.rotation.y = rotY;
    holder.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    holder.userData.case = bag.userData.case;
    holder.userData.yaw = Math.atan2(x - ix, z - iz); // verso in cui guardi quando la apri
    this.group.add(holder);
    this.luggageMesh = holder;
    this.interact(ix, iz, 'aprire la valigia', 'luggage', {}, 1.25);
  }

  /**
   * Cassettiera con tre cassetti che si aprono davvero (storage.js): mobile di storageart.js nello stile della casa, un
   * collider unico, azione 'drawers' solo a casa tua. rotY = verso in cui guarda il fronte.
   */
  chest(x, z, rotY, style) {
    const art = new ChestOfDrawers(style), r = CHEST.D / 2 + 0.55;
    art.root.position.set(x, 0, z);
    art.root.rotation.y = rotY;
    this.group.add(art.root);
    this.addBody(CHEST.W, CHEST.H, CHEST.D, x, CHEST.H / 2, z, rotY);
    this.chestUnit = { art, x: INTERIOR_ORIGIN.x + x, y: INTERIOR_ORIGIN.y, z: INTERIOR_ORIGIN.z + z, rotY };
    this.interact(x + Math.sin(rotY) * r, z + Math.cos(rotY) * r, 'aprire i cassetti', 'drawers', {}, 1.0);
    return art;
  }

  /**
   * Armadio dei vestiti: zoccolo scuro, corpo, cornice, due ante (specchio su quella destra) con le maniglie
   * vicino alla fuga centrale, un collider unico. Il punto [E] è davanti alle ante (azione 'wardrobe': la scelta
   * dei vestiti, disponibile solo a casa tua). rotY = verso in cui guardano le ante.
   */
  wardrobe(x, z, rotY = 0, { w = 1.4, color = 0x6b4a32, metal = 0x9a8f80 } = {}) {
    const D = 0.6, H = 2.15;
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    const wood = std(color, { roughness: 0.55 });
    const dark = std(new THREE.Color(color).multiplyScalar(0.55).getHex(), { roughness: 0.7 });
    const grip = std(metal, { metalness: 0.85, roughness: 0.3 });
    const glass = std(0xdfe6ea, { metalness: 1, roughness: 0.04 });
    const part = (geo, mat, px, py, pz, shadow = false) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(px, py, pz);
      m.castShadow = shadow;
      m.receiveShadow = true;
      g.add(m);
      return m;
    };
    part(new THREE.BoxGeometry(w - 0.06, 0.08, D - 0.08), dark, 0, 0.04, -0.02);
    part(new THREE.BoxGeometry(w, H - 0.13, D), wood, 0, 0.08 + (H - 0.13) / 2, 0, true);
    part(new THREE.BoxGeometry(w + 0.06, 0.05, D + 0.04), wood, 0, H - 0.025, 0.01);
    const dw = w / 2 - 0.03, dh = H - 0.27;
    for (const s of [-1, 1]) {
      part(new THREE.BoxGeometry(dw, dh, 0.025), wood, s * (w / 4), 0.14 + dh / 2, D / 2 + 0.0125);
      part(new THREE.BoxGeometry(0.022, 0.3, 0.025), grip, s * 0.06, 1.1, D / 2 + 0.04);
    }
    part(new THREE.PlaneGeometry(dw - 0.16, dh - 0.4), glass, w / 4, 0.14 + dh / 2, D / 2 + 0.026);
    this.group.add(g);
    this.addBody(w, H, D, x, H / 2, z, rotY);
    const fx = Math.sin(rotY), fz = Math.cos(rotY);
    this.interact(x + fx * (D / 2 + 0.6), z + fz * (D / 2 + 0.6), 'aprire l\'armadio (vestiti)', 'wardrobe', {}, 1.2);
    return g;
  }

  /* ---------- Helper di costruzione (coordinate locali) ---------- */
  addBody(w, h, d, x, y, z, rotY = 0) {
    const body = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: this.staticMaterial });
    body.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)));
    body.position.set(INTERIOR_ORIGIN.x + x, INTERIOR_ORIGIN.y + y, INTERIOR_ORIGIN.z + z);
    if (rotY) body.quaternion.setFromEuler(0, rotY, 0);
    this.physics.addBody(body);
    this.bodies.push(body);
    return body;
  }

  /** Box visivo; solid = collider fisico; wall = blocca anche la camera. */
  box(w, h, d, mat, x, y, z, { rotY = 0, solid = false, wall = false, shadow = false } = {}) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof mat === 'number' ? std(mat) : mat);
    m.position.set(x, y, z);
    m.rotation.y = rotY;
    m.castShadow = shadow;
    m.receiveShadow = true;
    this.group.add(m);
    if (solid || wall) this.addBody(w, h, d, x, y, z, rotY);
    if (wall) this.collidables.push(m);
    return m;
  }

  mesh(geo, mat, x, y, z, rotY = 0) {
    const m = new THREE.Mesh(geo, typeof mat === 'number' ? std(mat) : mat);
    m.position.set(x, y, z);
    m.rotation.y = rotY;
    m.receiveShadow = true;
    this.group.add(m);
    return m;
  }

  ambient(sky, ground, intensity) {
    this.group.add(new THREE.HemisphereLight(sky, ground, intensity));
  }

  light(x, y, z, color, intensity, { fixture = 'panel', distance = 0, shadow = false } = {}) {
    const l = new THREE.PointLight(color, intensity, distance, 2);
    l.position.set(x, y, z);
    if (shadow) {
      l.castShadow = true;
      l.shadow.mapSize.set(1024, 1024);
      // Profondità normalizzata su near-far: con far = 500 (predefinito) un bias di 0,002 valeva un metro e le ombre
      // vicine sparivano. Così sono 4 cm, più la correzione lungo la normale per le superfici radenti
      const far = distance || 60;
      l.shadow.camera.near = 0.12; // chi passa proprio sotto la lampada non perde un pezzo d'ombra
      l.shadow.camera.far = far;
      l.shadow.bias = -0.04 / far;
      l.shadow.normalBias = 0.025;
      l.shadow.radius = 4;
    }
    this.group.add(l);
    const emi = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: color, emissiveIntensity: 1.6 });
    if (fixture === 'panel') this.box(1.4, 0.05, 0.45, emi, x, y + 0.17, z);
    else if (fixture === 'bulb') {
      this.mesh(new THREE.SphereGeometry(0.08, 12, 8), emi, x, y, z);
      this.box(0.015, 0.4, 0.015, 0x222222, x, y + 0.24, z);
    } else if (fixture === 'pendant') {
      const shadeMesh = this.mesh(new THREE.ConeGeometry(0.3, 0.3, 20, 1, true), std(0x1d1d1f, { side: THREE.DoubleSide, metalness: 0.5, roughness: 0.4 }), x, y + 0.1, z);
      shadeMesh.castShadow = false;
      this.mesh(new THREE.SphereGeometry(0.07, 12, 8), emi, x, y - 0.02, z);
      this.box(0.015, 0.6, 0.015, 0x222222, x, y + 0.55, z);
    }
    return l;
  }

  /** Calendario da parete (mese corrente illustrato, domeniche e feste in rosso). */
  calendar(x, y, z, rotY = 0) {
    const tex = (() => {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 320;
      const g = c.getContext('2d');
      g.fillStyle = '#fbf8f1'; g.fillRect(0, 0, 256, 320);
      g.fillStyle = '#3a5a8a'; g.fillRect(0, 0, 256, 110);
      g.fillStyle = '#d9c59a'; g.beginPath(); g.arc(128, 60, 34, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fbf8f1'; g.fillRect(124, 36, 8, 50); g.fillRect(108, 50, 40, 8);
      g.fillStyle = '#b3122a'; g.font = '600 22px Oswald, sans-serif'; g.textAlign = 'center'; g.fillText('CALENDARIO', 128, 136);
      for (let i = 0; i < 35; i++) {
        const col = i % 7, row = Math.floor(i / 7);
        g.fillStyle = col === 6 || i === 14 || i === 25 ? '#c0182b' : '#333';
        g.font = '14px Inter, sans-serif';
        g.fillText(String(i + 1 > 31 ? '' : i + 1), 22 + col * 35, 170 + row * 30);
      }
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })();
    const m = this.mesh(new THREE.PlaneGeometry(0.42, 0.52), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }), x, y, z, rotY);
    m.castShadow = false;
    const nail = this.mesh(new THREE.SphereGeometry(0.012, 6, 6), std(0x777777, { metalness: 0.8 }), x, y + 0.28, z);
    nail.castShadow = false;
    return m;
  }

  /**
   * Porta interna tra due ambienti (casa ↔ garage) su una parete laterale. (x, z) è il centro della porta
   * sul muro, side = +1 parete destra (+X) / −1 parete sinistra (−X). Crea il [E] e il punto d'arrivo.
   */
  innerDoor(x, z, side, label, action, signText) {
    const wood = std(0x5a3e2b, { roughness: 0.55 });
    const frame = std(0xe9e4da, { roughness: 0.5 });
    const rotY = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    this.box(0.08, 2.2, 1.18, frame, x - side * 0.02, 1.1, z);
    this.box(0.06, 2.08, 1.0, wood, x - side * 0.05, 1.04, z);
    this.box(0.05, 0.05, 0.16, std(0xc9a646, { metalness: 0.9, roughness: 0.25 }), x - side * 0.1, 1.0, z - 0.36);
    this.sign(signText, '#f0b43c', 0.9, 0.22, x - side * 0.09, 2.36, z, rotY);
    this.interact(x - side * 0.8, z, label, action, {}, 1.2);
    this.innerDoorSpawn = { ...this.toWorld(x - side * 1.4, 0, z), facing: side > 0 ? -Math.PI / 2 : Math.PI / 2 };
  }

  sign(text, color, w, h, x, y, z, rotY = 0, bg) {
    const mat = new THREE.MeshBasicMaterial({ map: signTexture(text, color, bg), toneMapped: false });
    return this.mesh(new THREE.PlaneGeometry(w, h), mat, x, y, z, rotY);
  }

  npc(opts, x, z, rotY = 0) {
    const base = randomLook(this.rng);
    const p = makePerson({ ...base, height: 1.66 + this.rng() * 0.18, ...opts });
    p.position.set(x, 0, z);
    p.rotation.y = rotY;
    p.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.group.add(p);
    this.addBody(0.6, 1.8, 0.6, x, 0.9, z);
    const anim = new HumanAnimator(p);
    const phase = this.rng() * 10;
    this.animators.push((t, dt) => anim.update(dt, { speed: 0, look: Math.sin(t * 0.4 + phase) * 0.4 }));
    return p;
  }

  /** NPC seduto (panche, sale d'attesa): animatore in posa 'sit', nessun collider proprio (c'è già quello della seduta). */
  npcSit(opts, x, z, rotY, seatY) {
    const base = randomLook(this.rng);
    const p = makePerson({ ...base, height: 1.6 + this.rng() * 0.2, ...opts });
    p.position.set(x, seatY - p.userData.hipHeight + 0.05, z);
    p.rotation.y = rotY;
    p.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.group.add(p);
    const anim = new HumanAnimator(p);
    const phase = this.rng() * 10;
    this.animators.push((t, dt) => anim.update(dt, { speed: 0, state: 'sit', look: Math.sin(t * 0.3 + phase) * 0.25 }));
    return p;
  }

  randomSkin() {
    return [0xf3d3b8, 0xe7bc98, 0xd29f78, 0xb7835b, 0x8d5a3b, 0x6b4129][Math.floor(this.rng() * 6)];
  }

  /** Stanza chiusa con apertura d'uscita sul lato +Z (x = 0). */
  room({ w, d, h, floorMat, wallMat, ceilMat = std(0xf2f0ea, { roughness: 1 }), trim = 0x3a3733 }) {
    const T = 0.3;
    const floor = this.mesh(new THREE.PlaneGeometry(w, d), floorMat, 0, 0.01, 0);
    floor.rotation.x = -Math.PI / 2;
    this.box(w + T * 2, h, T, wallMat, 0, h / 2, -d / 2 - T / 2, { wall: true });
    this.box(T, h, d, wallMat, -w / 2 - T / 2, h / 2, 0, { wall: true });
    this.box(T, h, d, wallMat, w / 2 + T / 2, h / 2, 0, { wall: true });
    const segW = (w - DOOR_W) / 2;
    this.box(segW, h, T, wallMat, -(DOOR_W / 2 + segW / 2), h / 2, d / 2 + T / 2, { wall: true });
    this.box(segW, h, T, wallMat, DOOR_W / 2 + segW / 2, h / 2, d / 2 + T / 2, { wall: true });
    this.box(DOOR_W, h - DOOR_H, T, wallMat, 0, DOOR_H + (h - DOOR_H) / 2, d / 2 + T / 2, { wall: true });
    // Porta d'uscita (chiusa: il collider impedisce di uscire nel vuoto)
    const doorMat = std(0x4a3324, { roughness: 0.55 });
    this.box(DOOR_W - 0.1, DOOR_H - 0.05, 0.08, doorMat, 0, DOOR_H / 2, d / 2 + 0.02, { solid: true });
    this.box(0.08, 0.04, 0.12, std(0xc9b27a, { metalness: 0.9, roughness: 0.25 }), 0.6, 1.1, d / 2 - 0.05);
    const frame = std(trim, { roughness: 0.5 });
    this.box(0.1, DOOR_H, 0.12, frame, -DOOR_W / 2, DOOR_H / 2, d / 2 - 0.02);
    this.box(0.1, DOOR_H, 0.12, frame, DOOR_W / 2, DOOR_H / 2, d / 2 - 0.02);
    this.box(DOOR_W + 0.1, 0.1, 0.12, frame, 0, DOOR_H, d / 2 - 0.02);
    // Soffitto e battiscopa
    this.box(w, 0.1, d, ceilMat, 0, h + 0.05, 0, { wall: true });
    const base = std(trim, { roughness: 0.6 });
    this.box(w, 0.12, 0.02, base, 0, 0.06, -d / 2 + 0.01);
    this.box(0.02, 0.12, d, base, -w / 2 + 0.01, 0.06, 0);
    this.box(0.02, 0.12, d, base, w / 2 - 0.01, 0.06, 0);
    // Indicatore luminoso d'uscita
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xf0b43c, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending });
    const ring = this.mesh(new THREE.RingGeometry(0.45, 0.6, 40), ringMat, 0, 0.03, d / 2 - 0.9);
    ring.rotation.x = -Math.PI / 2;
    this.animators.push((t) => { ringMat.opacity = 0.35 + Math.sin(t * 3) * 0.2; });
    this.sign('USCITA', '#7dff9a', 0.9, 0.25, 0, DOOR_H + 0.3, d / 2 - 0.01, Math.PI);
  }

  window(x, y, z, w, h, rotY, sky = 0xcfe2f2) {
    const g = new THREE.Group();
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: sky, toneMapped: false }));
    g.add(glass);
    const fm = std(0xf3f3ef, { roughness: 0.4 });
    for (const [bw, bh, bx, by] of [[w + 0.16, 0.08, 0, h / 2 + 0.04], [w + 0.16, 0.08, 0, -h / 2 - 0.04], [0.08, h, -w / 2 - 0.04, 0], [0.08, h, w / 2 + 0.04, 0], [0.04, h, 0, 0]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.08), fm);
      b.position.set(bx, by, 0.02);
      g.add(b);
    }
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    this.group.add(g);
  }

  sofa(x, z, rotY, color, len = 2.2) {
    const m = std(color, { roughness: 0.95 });
    const g = new THREE.Group();
    const parts = [[len, 0.42, 0.9, 0, 0.21, 0], [len, 0.5, 0.22, 0, 0.62, -0.34], [0.2, 0.3, 0.9, -len / 2 + 0.1, 0.55, 0], [0.2, 0.3, 0.9, len / 2 - 0.1, 0.55, 0]];
    for (const [w, h, d, px, py, pz] of parts) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(px, py, pz);
      b.castShadow = true;
      g.add(b);
    }
    for (let i = 0; i < 2; i++) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(len / 2 - 0.25, 0.12, 0.7), std(new THREE.Color(color).offsetHSL(0, 0, 0.06).getHex(), { roughness: 1 }));
      c.position.set((i - 0.5) * (len / 2 - 0.15), 0.48, 0.05);
      g.add(c);
    }
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    this.group.add(g);
    const sw = Math.abs(Math.sin(rotY)) > 0.5;
    this.addBody(sw ? 0.9 : len, 0.9, sw ? len : 0.9, x, 0.45, z);
  }

  table(x, z, w, d, mat, h = 0.76, solid = true) {
    const m = typeof mat === 'number' ? std(mat, { roughness: 0.5 }) : mat;
    this.box(w, 0.05, d, m, x, h, z, { shadow: true });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.box(0.05, h, 0.05, m, x + sx * (w / 2 - 0.07), h / 2, z + sz * (d / 2 - 0.07));
    if (solid) this.addBody(w, h, d, x, h / 2, z);
  }

  chair(x, z, rotY, color) {
    const m = std(color, { roughness: 0.7 });
    const g = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.05, 0.45), m);
    seat.position.y = 0.46;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.05), m);
    back.position.set(0, 0.7, -0.2);
    g.add(seat, back);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.46, 0.04), m);
      leg.position.set(sx * 0.19, 0.23, sz * 0.19);
      g.add(leg);
    }
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    this.group.add(g);
    this.addBody(0.45, 0.9, 0.45, x, 0.45, z);
  }

  plant(x, z, s = 1) {
    this.box(0.4 * s, 0.45 * s, 0.4 * s, std(0x7a4b32, { roughness: 0.9 }), x, 0.225 * s, z, { solid: true });
    const leaves = this.mesh(new THREE.IcosahedronGeometry(0.45 * s, 1), std(0x3e7a3a, { flatShading: true, roughness: 0.9 }), x, 0.9 * s, z);
    leaves.castShadow = true;
  }

  update(dt) {
    this.time += dt;
    for (const a of this.animators) a(this.time, dt);
  }

  dispose() {
    for (const b of this.bodies) this.physics.removeBody(b);
    this.bodies.length = 0;
    this.scene.remove(this.group);
    disposeObject3D(this.group);
  }
}

/* =====================================================================
   Costruttori dei singoli interni
   ===================================================================== */
/**
 * Arredi e decorazioni in più per le case: quadri, libreria, lampada da terra, tappeto d'ingresso,
 * orologio da parete, mensola con soprammobili, piante e scarpiera. Il livello (tier) cambia colori e quantità.
 */
/**
 * Segni della benedizione pasquale: piccolo crocifisso benedetto con il ramoscello d'ulivo infilato dietro,
 * sopra il letto (sulla parete laterale nelle case più povere). Usato dalla casa benedetta e a fine benedizione.
 */
export function addBlessingSigns(I, size, tier) {
  if (I.blessingSigns) return;
  const { w, d } = size;
  const g = new THREE.Group();
  const cross = makeCrucifix(0.46, { wood: 0x4a2f1c, body: 0xe9dcc4 });
  g.add(cross);
  const olive = makeOliveBranch(0.4);
  olive.position.set(0.05, 0.12, -0.015);
  olive.rotation.z = -0.55;
  g.add(olive);
  const olive2 = makeOliveBranch(0.3);
  olive2.position.set(-0.04, 0.16, -0.02);
  olive2.rotation.z = 0.6;
  g.add(olive2);
  if (tier === 'poor') {
    g.position.set(w / 2 - 0.05, 1.55, d / 2 - 2.6);
    g.rotation.y = -Math.PI / 2;
  } else {
    g.position.set(w / 2 - 1.4, 1.5, -d / 2 + 0.06);
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
  I.group.add(g);
  I.blessingSigns = g;
}

function decorateHome(I, w, d, h, tier, clockX = 1.2) {
  const rng = I.rng;
  const poor = tier === 'poor';
  const frameMat = std(tier === 'rich' ? 0xc9a646 : 0x2b2522, { metalness: tier === 'rich' ? 0.8 : 0, roughness: 0.4 });
  // Quadri (tele con macchie di colore astratte)
  const art = (x, y, z, rotY, fw, fh) => {
    const tex = canvasTex(128, (g, s) => {
      g.fillStyle = `hsl(${Math.floor(rng() * 360)},35%,${60 + Math.floor(rng() * 20)}%)`;
      g.fillRect(0, 0, s, s);
      for (let i = 0; i < 6; i++) {
        g.fillStyle = `hsla(${Math.floor(rng() * 360)},55%,${35 + Math.floor(rng() * 35)}%,0.85)`;
        g.beginPath();
        g.arc(rng() * s, rng() * s, 10 + rng() * 40, 0, Math.PI * 2);
        g.fill();
      }
    });
    const nx = Math.sin(rotY), nz = Math.cos(rotY);
    const fr = I.box(fw + 0.08, fh + 0.08, 0.04, frameMat, x, y, z, { rotY });
    fr.castShadow = false;
    I.mesh(new THREE.PlaneGeometry(fw, fh), std(0xffffff, { map: tex, roughness: 0.7 }), x + nx * 0.025, y, z + nz * 0.025, rotY);
  };
  art(-1.2, 1.75, -d / 2 + 0.03, 0, 0.9, 0.65);
  if (!poor) art(w / 2 - 0.03, 1.7, tier === 'rich' ? 2.2 : 0.8, -Math.PI / 2, 0.7, 0.9);
  // Libreria con libri colorati (parete sinistra, verso l'ingresso)
  if (!poor) {
    const bx = -w / 2 + 0.22, bz = d / 2 - 1.6;
    I.box(0.4, 1.9, 1.1, std(0x5a3e2b, { roughness: 0.6 }), bx, 0.95, bz, { solid: true, shadow: true });
    for (let shelf = 0; shelf < 4; shelf++) {
      let z = bz - 0.48;
      while (z < bz + 0.45) {
        const t = 0.04 + rng() * 0.05, bh = 0.22 + rng() * 0.12;
        I.box(0.26, bh, t, std([0x8a2b2b, 0x2b4a8a, 0x2f6b3f, 0xc9a646, 0x6b46c1, 0xe9e4da][Math.floor(rng() * 6)], { roughness: 0.7 }), bx + 0.06, 0.2 + shelf * 0.45 + bh / 2, z + t / 2);
        z += t + 0.012;
      }
    }
  }
  // Lampada da terra accanto al divano (solo emissione, nessuna luce in più)
  if (!poor) {
    const lx = -w / 2 + 3.4, lz = 2.2;
    I.box(0.04, 1.5, 0.04, std(0x2b2b2e, { metalness: 0.7 }), lx, 0.75, lz);
    I.mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.3, 20, 1, true), new THREE.MeshStandardMaterial({ color: 0xf3e6cc, emissive: 0xffd9a0, emissiveIntensity: 0.6, side: THREE.DoubleSide }), lx, 1.55, lz);
    I.mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.03, 20), std(0x2b2b2e), lx, 0.015, lz);
  }
  // Tappeto d'ingresso e scarpiera
  const mat = I.mesh(new THREE.PlaneGeometry(1.6, 0.9), std(poor ? 0x5b4f40 : 0x7a3b2b, { roughness: 1 }), 0, 0.012, d / 2 - 1.1);
  mat.rotation.x = -Math.PI / 2;
  I.box(0.9, 0.5, 0.35, std(poor ? 0x6e6151 : 0xe9e4da, { roughness: 0.6 }), w / 2 - 1.7, 0.25, d / 2 - 0.25, { solid: true });
  // Orologio da parete
  const clockTex = canvasTex(128, (g, s) => {
    g.fillStyle = '#f4f1ea'; g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 2, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#222'; g.lineWidth = 6; g.stroke();
    g.fillStyle = '#222';
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.fillRect(s / 2 + Math.sin(a) * 50 - 2, s / 2 - Math.cos(a) * 50 - 2, 4, 4); }
    g.lineWidth = 5; g.beginPath(); g.moveTo(s / 2, s / 2); g.lineTo(s / 2 + 20, s / 2 - 26); g.moveTo(s / 2, s / 2); g.lineTo(s / 2 - 34, s / 2 + 6); g.stroke();
  });
  I.mesh(new THREE.CircleGeometry(0.2, 32), std(0xffffff, { map: clockTex, roughness: 0.5 }), clockX, 2.1, -d / 2 + 0.02);
  // Mensola con soprammobili sopra il divano e piante per tutte le case tranne la più povera
  if (!poor) {
    I.box(1.4, 0.04, 0.22, std(0x6b4a32), -w / 2 + 0.13, 1.85, 0.6, { rotY: Math.PI / 2 });
    for (let i = 0; i < 4; i++) {
      I.mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.12 + rng() * 0.12, 12), std([0x2f6b3f, 0xc9a646, 0x8a2b2b, 0x2b4a8a][i], { roughness: 0.4 }), -w / 2 + 0.13, 1.95, 0.1 + i * 0.33);
    }
    if (tier !== 'rich') I.plant(w / 2 - 0.5, -d / 2 + 2.8, 1.0);
    I.plant(-w / 2 + 0.5, -d / 2 + 2.9, 0.8);
  } else {
    I.mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.25, 12), std(0x7a4b32), w / 2 - 0.5, 0.125, -d / 2 + 3.0);
  }
}

const BUILDERS = {
  /* ---------------- SPORT, DANZA E MUSICA (sportscenes.js / arts.js) ---------------- */
  sports: (I, ctx) => buildSportsHall(I, ctx),
  stadium: (I, ctx) => buildStadium(I, ctx),
  dance: (I) => buildDanceSchool(I),
  music: (I) => {
    const size = buildMusicLab(I);
    buildLabQuizCorner(I); // banchetto del professore di Tecnologia Musicale e porta dell'aula computer
    return size;
  },
  quizroom: (I) => buildQuizRoom(I, QUIZ_TEC),
  pastry: (I) => buildPastry(I),
  florist: (I) => buildFlorist(I),
  tobacco: (I) => buildTobacco(I),
  sansevero: (I) => buildSansevero(I),
  basilica: (I, ctx) => buildBasilica(I, ctx), // monumenti con il biglietto: Duomo, San Pietro, chiese bizantine, moschee (basilica.js)
  /* ---------------- TRENO E ALBERGO (carriage.js) ---------------- */
  carriage: (I, ctx) => buildCarriage(I, ctx),
  aircabin: (I, ctx) => buildAirCabin(I, ctx), // voli dall'aeroporto (flights.js)
  hotel: (I, ctx) => buildHotel(I, ctx),
  /* ---------------- CONCESSIONARI A PIÙ PIANI (showroom.js) ---------------- */
  garage: (I, ctx) => buildShowroom(I, 'garage', ctx),
  motodealer: (I, ctx) => buildShowroom(I, 'motodealer', ctx),
  bikeshop: (I, ctx) => buildShowroom(I, 'bikeshop', ctx),
  /* ---------------- MOTORIZZAZIONE CIVILE (dmv.js) ---------------- */
  dmv: (I, ctx) => buildDmvInterior(I, ctx, { std, TEX }),
  /* ---------------- POSTE ITALIANE (postoffice.js, servizio in post.js) ---------------- */
  post: (I) => buildPostOffice(I),
  /* ---------------- CASA DI UN AMICO (multiplayer): la casa di famiglia del suo salvataggio ---------------- */
  mphome: (I, ctx) => BUILDERS.home(I, { ...ctx, familyId: I.door.familyId || ctx.familyId, blessed: false }),
  /* ---------------- CASA / APPARTAMENTO ---------------- */
  home(I, ctx) {
    const tier = ctx.familyId;
    const rng = I.rng;
    const w = tier === 'rich' ? 12 : 10, d = tier === 'rich' ? 11 : 9, h = tier === 'rich' ? 3.3 : 2.9;
    const wallColor = { rich: 0xefe9dd, middle: 0xe7dcc6, worker: 0xd6c7a7, poor: 0x9b917c }[tier] || 0xe7dcc6;
    let floorMat;
    if (tier === 'rich') floorMat = std(0xffffff, { map: TEX.wood(0xb88a5c, rng, 2, 2), roughness: 0.45 });
    else if (tier === 'middle') floorMat = std(0xffffff, { map: TEX.wood(0x9c7650, rng, 2, 2), roughness: 0.6 });
    else if (tier === 'worker') floorMat = std(0xffffff, { map: TEX.tiles(0xcbbf9f, '#8d8470', rng, 8, 2, 2), roughness: 0.5 });
    else floorMat = std(0xffffff, { map: TEX.concrete(0x77716a, rng, 2, 2, 10), roughness: 0.95 });
    floorMat.bumpMap = floorMat.map;
    floorMat.bumpScale = 0.6;
    const wallTex = TEX.plaster(wallColor, rng, 3, 1);
    const wallMat = std(0xffffff, { map: wallTex, bumpMap: wallTex, bumpScale: 0.4, roughness: 0.95 });
    I.room({ w, d, h, floorMat, wallMat });

    const warm = 0xffe2b8;
    I.ambient(0xfff4e6, 0x6b5a48, tier === 'poor' ? 0.25 : 0.45);
    if (tier === 'poor') {
      const bulb = I.light(-1, h - 0.45, 0, 0xffd08a, 9, { fixture: 'bulb', shadow: true });
      I.animators.push((t) => { bulb.intensity = Math.sin(t * 13) > 0.97 ? 3 : 9; });
    } else {
      I.light(-w / 4, h - 0.6, 0, warm, tier === 'rich' ? 18 : 13, { fixture: 'pendant', shadow: true });
      I.light(w / 4, h - 0.6, -d / 4, warm, tier === 'rich' ? 14 : 10, { fixture: 'pendant' });
    }

    // Finestre
    const sky = 0xcfe2f2;
    I.window(w / 2 - 0.02, 1.6, -1.5, tier === 'rich' ? 2.6 : 1.3, 1.3, -Math.PI / 2, sky);
    if (tier !== 'poor') I.window(-w / 2 + 0.02, 1.6, -d / 4, 1.3, 1.3, Math.PI / 2, sky);

    // Soggiorno: divano rivolto verso la TV sulla parete sinistra
    const sofaColor = { rich: 0xd8c8ad, middle: 0x5e7189, worker: 0x7a5d48, poor: 0x4d4436 }[tier] || 0x5e7189;
    if (tier !== 'poor') {
      I.sofa(-w / 2 + 3.4, 0.6, -Math.PI / 2, sofaColor, tier === 'rich' ? 2.8 : 2.2);
      I.table(-w / 2 + 2.1, 0.6, 0.6, 1.1, 0x5a3e2b, 0.42);
      const rug = I.mesh(new THREE.PlaneGeometry(2.6, 2.0), std(tier === 'rich' ? 0x8a3b3b : 0x5d6e52, { roughness: 1 }), -w / 2 + 2.3, 0.015, 0.6);
      rug.rotation.x = -Math.PI / 2;
    } else {
      I.box(1.5, 0.2, 2.0, std(0x8c8270, { roughness: 1 }), -w / 2 + 1.2, 0.1, 1.2, { solid: true });
      I.box(1.3, 0.12, 0.5, std(0xb7ad98, { roughness: 1 }), -w / 2 + 1.2, 0.26, 0.4);
    }
    // TV
    I.box(0.45, 0.55, 1.8, std(0x2b2522, { roughness: 0.5 }), -w / 2 + 0.3, 0.275, 0.6, { solid: true });
    const tvMat = new THREE.MeshStandardMaterial({ color: 0x050608, emissive: 0x6fa8ff, emissiveIntensity: 0.6, roughness: 0.2 });
    const tv = I.box(0.06, 0.75, 1.3, tvMat, -w / 2 + 0.3, 0.98, 0.6);
    I.animators.push((t) => {
      tvMat.emissive.setHSL((t * 0.05) % 1, 0.5, 0.5);
      tvMat.emissiveIntensity = 0.45 + Math.sin(t * 9) * 0.08;
    });
    tv.castShadow = false;

    // Cucina lungo la parete di fondo
    const counterMat = std(tier === 'rich' ? 0xf4f2ee : tier === 'poor' ? 0x8a8170 : 0xd9d2c3, { roughness: 0.35 });
    const topMat = tier === 'rich' ? std(0xffffff, { map: TEX.marble(rng, 1, 1), roughness: 0.15 }) : std(0x4a4540, { roughness: 0.4 });
    I.box(3.6, 0.88, 0.65, counterMat, -w / 2 + 2.1, 0.44, -d / 2 + 0.33, { solid: true, shadow: true });
    I.box(3.66, 0.05, 0.7, topMat, -w / 2 + 2.1, 0.905, -d / 2 + 0.35);
    I.box(3.6, 0.7, 0.35, counterMat, -w / 2 + 2.1, 1.95, -d / 2 + 0.18);
    I.box(0.6, 0.02, 0.4, std(0x9aa3aa, { metalness: 0.9, roughness: 0.2 }), -w / 2 + 1.4, 0.935, -d / 2 + 0.35);
    I.box(0.85, 1.9, 0.7, std(0xe6e8ea, { metalness: 0.4, roughness: 0.3 }), -w / 2 + 4.4, 0.95, -d / 2 + 0.36, { solid: true, shadow: true });

    // Zona notte
    if (tier !== 'poor') {
      const bx = w / 2 - 1.4, bz = -d / 2 + 1.25;
      I.box(1.6, 0.4, 2.1, std(0x6b4a32, { roughness: 0.6 }), bx, 0.2, bz, { solid: true });
      I.box(1.55, 0.2, 2.0, std(0xf1eee6, { roughness: 1 }), bx, 0.5, bz);
      I.box(1.56, 0.12, 1.3, std(tier === 'rich' ? 0x2f4a6b : 0x8d6a4f, { roughness: 1 }), bx, 0.62, bz + 0.35);
      I.box(1.6, 0.9, 0.1, std(0x5a3e2b), bx, 0.65, -d / 2 + 0.1);
      I.box(0.5, 0.5, 0.45, std(0x5a3e2b), bx - 1.15, 0.25, -d / 2 + 0.35, { solid: true });
      I.light(bx - 1.15, 0.75, -d / 2 + 0.35, 0xffd39a, 2.5, { fixture: 'bulb' });
      I.interact(bx - 1.25, bz + 0.5, 'dormire fino al mattino', 'sleep', { lie: I.toWorld(bx, 0.74, bz + 0.98), facing: 0, w: 1.6 }, 1.6);
    } else {
      I.interact(-w / 2 + 2.3, 1.2, 'dormire fino al mattino', 'sleep', { lie: I.toWorld(-w / 2 + 1.2, 0.34, 2.15), facing: 0 }, 1.6);
    }
    // Valigia per i viaggi, accanto alla porta d'ingresso
    I.luggageCorner(-1.55, d / 2 - 0.3, Math.PI / 2, -1.55, d / 2 - 1.0);
    // Armadio dei vestiti sulla parete di fondo, tra la cucina e la zona notte
    const wardW = tier === 'rich' ? 1.8 : 1.4;
    I.wardrobe(0.85, -d / 2 + 0.31, 0, {
      w: wardW,
      color: { rich: 0xeae4d8, middle: 0x6b4a32, worker: 0x8c6a4a, poor: 0x7a6a55 }[tier] || 0x6b4a32,
      metal: tier === 'rich' ? 0xc9a646 : 0x9a8f80,
    });
    // Cassettiera per le tue cose, contro la parete di destra
    I.chest(w / 2 - 0.25, tier === 'rich' ? -1.7 : 0, -Math.PI / 2, tier);
    // Calendario da parete
    I.calendar(-w / 2 + 0.03, 1.65, -d / 2 + 2.0, Math.PI / 2);
    I.interact(-w / 2 + 1.0, -d / 2 + 2.0, 'guardare il calendario', 'calendar', {}, 1.2);
    // Tavolo da pranzo
    I.table(w / 2 - 2.2, d / 2 - 3.0, 1.4, 0.9, tier === 'poor' ? 0x6e5c47 : 0x8a6a4c);
    I.chair(w / 2 - 2.7, d / 2 - 2.25, Math.PI, 0x5a3e2b);
    I.chair(w / 2 - 1.7, d / 2 - 2.25, Math.PI, 0x5a3e2b);
    if (tier === 'rich') {
      I.plant(w / 2 - 0.5, d / 2 - 0.6, 1.3);
      I.plant(-w / 2 + 0.5, d / 2 - 0.6, 1.1);
      I.box(0.4, 2.2, 1.8, std(0x4e3626), w / 2 - 0.25, 1.1, 0.6, { solid: true });
    }
    if (tier === 'poor') {
      for (let i = 0; i < 6; i++) {
        const stain = I.mesh(new THREE.CircleGeometry(0.2 + rng() * 0.5, 16), new THREE.MeshBasicMaterial({ color: 0x3e392f, transparent: true, opacity: 0.35 }), -w / 2 + 0.6 + rng() * (w - 1.2), 0.6 + rng() * 1.8, -d / 2 + 0.012);
        stain.castShadow = false;
      }
    }
    decorateHome(I, w, d, h, tier, 0.85 + wardW / 2 + 0.35);
    // Casa benedetta a Pasqua: crocifisso con il ramoscello d'ulivo (solo nella casa principale)
    if (ctx.blessed && I.door.type === 'home') addBlessingSigns(I, { w, d, h }, tier);
    // Porta interna verso il garage (solo nella casa principale: il garage è accanto alla sua porta)
    if (I.door.type === 'home') I.innerDoor(w / 2, d / 2 - 1.9, 1, 'andare in garage (porta interna)', 'togarage', 'GARAGE');
    return { w, d, h };
  },

  /* ---------------- OSPEDALE ---------------- */
  hospital(I, ctx) {
    const rng = I.rng;
    const w = 18, d = 14, h = 4.2;
    const floorTex = TEX.tiles(0xe8ecea, '#b9c0bd', rng, 6, 4, 3);
    const floorMat = std(0xffffff, { map: floorTex, bumpMap: floorTex, bumpScale: 0.5, roughness: 0.18, metalness: 0.05 });
    const wallTex = TEX.plaster(0xe3ece8, rng, 3, 1);
    const wallMat = std(0xffffff, { map: wallTex, roughness: 0.9 });
    I.room({ w, d, h, floorMat, wallMat, trim: 0x6a8f86 });
    I.ambient(0xf3fbff, 0x9aa5a0, 0.55);
    for (const [x, z] of [[-5, -2], [0, -3], [5, -2], [0, 2.5]]) I.light(x, h - 0.25, z, 0xf2f8ff, 16, { fixture: 'panel', shadow: x === 0 && z === -3 });

    // Fascia colorata sulle pareti
    I.box(w, 0.25, 0.02, std(0x3f8f80), 0, 1.0, -d / 2 + 0.012);
    // Accettazione
    const deskMat = std(0xf5f5f2, { roughness: 0.3 });
    I.box(6, 1.1, 0.8, deskMat, 0, 0.55, -3, { solid: true, shadow: true });
    I.box(0.8, 1.1, 2.4, deskMat, 3.4, 0.55, -3.8, { solid: true, shadow: true });
    I.box(6.1, 0.05, 0.95, std(0x3f8f80, { roughness: 0.3 }), 0, 1.13, -3);
    I.box(0.5, 0.35, 0.05, std(0x111111), -1.2, 1.35, -3.3);
    I.npc({ skin: I.randomSkin(), shirt: 0xe6f0ee, pants: 0xe6f0ee, hair: 0x2a2018, sex: 'f' }, -0.5, -4.2, 0);
    I.interact(-0.5, -2.1, 'parlare con l\'accettazione (visita · conto)', 'hospital', {}, 1.8);
    I.npc({ skin: I.randomSkin(), shirt: 0x3f8f80, pants: 0x3f8f80, hair: 0x1a1410, sex: 'm' }, 1.6, -4.4, -0.3);
    I.sign('ACCETTAZIONE', '#9df5dc', 4, 0.6, 0, 3.2, -d / 2 + 0.02, 0);
    I.sign('PRONTO SOCCORSO  →', '#ff6b6b', 3.6, 0.5, w / 2 - 0.02, 2.8, -3, -Math.PI / 2);
    // Porta interna verso i reparti
    I.box(2.4, 2.6, 0.1, std(0xc9d6d2, { metalness: 0.3, roughness: 0.3 }), -6, 1.3, -d / 2 + 0.05);
    I.box(0.6, 0.6, 0.02, new THREE.MeshBasicMaterial({ color: 0xbfe8ff }), -6.6, 1.8, -d / 2 + 0.11);
    I.box(0.6, 0.6, 0.02, new THREE.MeshBasicMaterial({ color: 0xbfe8ff }), -5.4, 1.8, -d / 2 + 0.11);

    // Sala d'attesa: file di sedie blu
    const seatMat = std(0x2f5d8a, { roughness: 0.5 });
    const frame = std(0x9aa1a6, { metalness: 0.8, roughness: 0.3 });
    for (let r = 0; r < 3; r++) {
      const z = 0 + r * 1.6;
      const x0 = -w / 2 + 2.2;
      I.box(4.2, 0.06, 0.08, frame, x0 + 2, 0.4, z);
      for (let i = 0; i < 6; i++) {
        I.box(0.55, 0.06, 0.5, seatMat, x0 + i * 0.7 + 0.25, 0.46, z);
        I.box(0.55, 0.5, 0.06, seatMat, x0 + i * 0.7 + 0.25, 0.72, z - 0.25);
      }
      I.addBody(4.3, 0.95, 0.6, x0 + 2, 0.47, z);
    }
    I.npc({ skin: I.randomSkin(), shirt: 0x9a5a3a, pants: 0x2b2b33, hair: 0x2a2018, sex: 'm' }, -w / 2 + 5.5, 4.6, Math.PI);
    // Distributore, piante, barella
    I.box(0.9, 1.9, 0.8, std(0x2a2d31), w / 2 - 0.8, 0.95, 2.5, { solid: true, shadow: true });
    I.box(0.05, 1.3, 0.6, new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0x9fd8ff, emissiveIntensity: 1.1 }), w / 2 - 1.27, 1.15, 2.5);
    I.plant(w / 2 - 0.7, -d / 2 + 0.7, 1.3);
    I.plant(-w / 2 + 0.7, -d / 2 + 0.7, 1.3);
    // Stanza di ricovero: letto, monitor, flebo e tenda (dove arrivi in barella)
    const bx = 6.4, bz = 4.9;
    I.box(2.1, 0.5, 1.0, std(0xdfe6e4, { metalness: 0.3, roughness: 0.4 }), bx, 0.25, bz, { solid: true, shadow: true });
    // Materasso con il lenzuolo di cotone e cuscino imbottito (tessuto PBR): la testa ci affonda appena
    I.mesh(softBox(2.0, 0.16, 0.92, 0.035, 3), PBR.fabric(0xf6f8f7, { rep: 26 }), bx, 0.58, bz).castShadow = true;
    I.mesh(pillowGeometry(0.58, 0.04, 0.4, 0.018, 0.5, 5), PBR.fabric(0xf4f6ff, { rough: 0.86, rep: 26 }), bx + 0.68, 0.68, bz).castShadow = true;
    I.box(0.06, 0.8, 1.0, frame, bx + 1.05, 0.65, bz);
    const monitor = new THREE.MeshStandardMaterial({ color: 0x050a08, emissive: 0x3dff8a, emissiveIntensity: 0.9 });
    I.box(0.45, 0.32, 0.05, std(0x1b1d20), bx + 1.15, 1.45, bz - 0.75);
    const screen = I.box(0.4, 0.26, 0.01, monitor, bx + 1.15, 1.45, bz - 0.72);
    screen.castShadow = false;
    I.animators.push((t) => { monitor.emissiveIntensity = 0.6 + (Math.sin(t * 7.5) > 0.92 ? 0.8 : 0); });
    I.box(0.03, 1.8, 0.03, frame, bx - 0.9, 0.9, bz - 0.7);
    I.box(0.14, 0.22, 0.06, std(0xd8f0ff, { transparent: true, opacity: 0.7 }), bx - 0.9, 1.7, bz - 0.7);
    const curtain = std(0x9fd1c4, { roughness: 1, side: THREE.DoubleSide });
    const cur = I.mesh(new THREE.PlaneGeometry(2.6, 2.2), curtain, bx - 0.1, 1.15, bz - 1.4);
    cur.castShadow = false;
    I.box(2.8, 0.03, 0.03, frame, bx - 0.1, 2.28, bz - 1.4);
    I.sign('RICOVERO', '#9df5dc', 1.6, 0.35, bx, 2.6, d / 2 - 0.02, Math.PI);
    // Coordinate (locali) usate dalla sequenza della barella
    // bed: centro, lunghezza e piano del materasso, mezza larghezza del telaio, verso della posa sdraiata (testa a +X)
    I.ward = {
      bed: { x: bx, z: bz, len: 2.0, top: 0.66, halfW: 0.5, facing: -Math.PI / 2 },
      entrance: { x: 0, z: d / 2 - 1.6 }, side: { x: bx - 1.6, z: bz + 0.1 }, doctor: { x: bx, z: bz - 1.0 },
    };
    return { w, d, h };
  },

  /* ---------------- MINIMARKET ---------------- */
  market(I, ctx) {
    const rng = I.rng;
    const w = 14, d = 13, h = 3.6;
    const floorTex = TEX.tiles((x, y) => ((x + y) % 2 ? 0xe8e4dc : 0xb9b3a8), '#8f8a80', rng, 8, 3, 3);
    const floorMat = std(0xffffff, { map: floorTex, bumpMap: floorTex, bumpScale: 0.4, roughness: 0.3 });
    const wallMat = std(0xffffff, { map: TEX.plaster(0xeef0ea, rng, 3, 1), roughness: 0.9 });
    I.room({ w, d, h, floorMat, wallMat, trim: 0x2e7d4f });
    I.ambient(0xf6fff8, 0x8a9088, 0.55);
    for (const x of [-4, 0, 4]) for (const z of [-3, 1.5]) I.light(x, h - 0.2, z, 0xf4fbff, 9, { fixture: 'panel', shadow: x === 0 && z === -3 });
    I.box(w, 0.6, 0.02, std(0x2e7d4f), 0, h - 0.3, -d / 2 + 0.012);
    I.sign('MINIMARKET · APERTO 24H', '#7dff9a', 5, 0.5, 0, h - 0.3, -d / 2 + 0.03, 0, 'rgba(20,60,40,0.95)');

    // Scaffali con prodotti
    const shelfMat = std(0xdcdcd8, { metalness: 0.5, roughness: 0.4 });
    const shelfXs = [-4.6, -1.6, 1.4];
    const len = 6;
    const z0 = -4.2, z1 = z0 + len;
    const prodColors = [0xd62828, 0xf77f00, 0xfcbf49, 0x2a9d8f, 0x264653, 0xe9c46a, 0x8ecae6, 0x6a4c93, 0xffffff, 0x3a86ff];
    const items = [];
    for (const sx of shelfXs) {
      I.box(0.9, 1.9, len, shelfMat, sx, 0.95, (z0 + z1) / 2, { solid: true, shadow: true });
      for (let lvl = 0; lvl < 4; lvl++) {
        const y = 0.25 + lvl * 0.45;
        I.box(1.2, 0.03, len, shelfMat, sx, y, (z0 + z1) / 2);
        for (const side of [-1, 1]) {
          let z = z0 + 0.15;
          while (z < z1 - 0.15) {
            const bw = 0.12 + rng() * 0.12;
            const bh = 0.15 + rng() * 0.2;
            items.push([sx + side * 0.48, y + 0.015 + bh / 2, z + bw / 2, bw, bh, prodColors[Math.floor(rng() * prodColors.length)]]);
            z += bw + 0.03;
          }
        }
      }
    }
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const inst = new THREE.InstancedMesh(geo, std(0xffffff, { roughness: 0.5 }), items.length);
    const m4 = new THREE.Matrix4();
    const col = new THREE.Color();
    items.forEach(([x, y, z, bw, bh, c], i) => {
      m4.makeScale(0.2, bh, bw).setPosition(x, y, z);
      inst.setMatrixAt(i, m4);
      inst.setColorAt(i, col.set(c));
    });
    I.group.add(inst);

    // Frigoriferi sul fondo
    I.box(w - 2, 2.2, 0.8, std(0x2c3238, { metalness: 0.5, roughness: 0.4 }), 0, 1.1, -d / 2 + 0.45, { solid: true });
    const fridgeGlass = new THREE.MeshStandardMaterial({ color: 0x0b1620, emissive: 0xbfe6ff, emissiveIntensity: 0.9, roughness: 0.05, metalness: 0.2 });
    for (let i = 0; i < 6; i++) I.box(1.8, 1.8, 0.02, fridgeGlass, -5 + i * 2, 1.15, -d / 2 + 0.86);
    // Cassa
    I.box(2.6, 1.0, 0.8, std(0x2e7d4f, { roughness: 0.4 }), 4.6, 0.5, 2.6, { solid: true, shadow: true });
    I.box(2.7, 0.05, 0.9, std(0x1f1f22, { roughness: 0.3 }), 4.6, 1.03, 2.6);
    I.box(0.4, 0.3, 0.35, std(0x1f1f22), 4.2, 1.2, 2.6);
    I.box(0.35, 0.22, 0.02, new THREE.MeshBasicMaterial({ color: 0x7dff9a }), 4.2, 1.27, 2.79);
    I.npc({ skin: I.randomSkin(), shirt: 0x2e7d4f, pants: 0x22262e, hair: 0x1b1410, sex: rng() < 0.5 ? 'm' : 'f' }, 4.6, 1.6, 0);
    I.interact(4.6, 3.6, 'fare acquisti alla cassa', 'shop', { shop: 'market' }, 1.8);
    // Cestini
    for (let i = 0; i < 3; i++) I.box(0.5, 0.35, 0.35, std(0xd62828, { roughness: 0.6 }), 6.2, 0.18 + i * 0.3, 4.6, { solid: i === 0 });
    return { w, d, h };
  },

  /* ---------------- OFFICINA MECCANICA ---------------- */
  workshop(I, ctx) {
    const rng = I.rng;
    const w = 24, d = 20, h = 7;
    const floorTex = TEX.concrete(0x7d7a74, rng, 4, 4, 30);
    const floorMat = std(0xffffff, { map: floorTex, bumpMap: floorTex, bumpScale: 1, roughness: 0.8 });
    const wallTex = TEX.concrete(0xa9a59c, rng, 4, 1, 6);
    const wallMat = std(0xffffff, { map: wallTex, bumpMap: wallTex, bumpScale: 0.5, roughness: 0.9 });
    I.room({ w, d, h, floorMat, wallMat, ceilMat: std(0x4a4d52, { roughness: 1 }), trim: 0x3a2a12 });
    I.ambient(0xf2f6ff, 0x55524c, 0.5);
    for (const x of [-6, 6]) for (const z of [-4, 4]) I.light(x, h - 0.5, z, 0xf4f8ff, 26, { fixture: 'panel', shadow: x === -6 && z === -4 });
    I.sign('OFFICINA MECCANICA', '#ffb347', 7, 0.8, 0, h - 1.1, -d / 2 + 0.02, 0, 'rgba(28,18,6,0.95)');

    // Quattro baie di lavoro con serranda sul retro (da lì entrano ed escono le auto dei clienti)
    const yellow = std(0xf0b43c, { roughness: 0.6 });
    const shutter = std(0x9aa3ab, { metalness: 0.7, roughness: 0.35 });
    I.bays = [];
    I.shutters = [];
    for (const bx of [-9, -3, 3, 9]) {
      for (const sx of [-1.6, 1.6]) I.box(0.1, 0.01, 6.4, yellow, bx + sx, 0.015, -3.2);
      I.box(3.3, 0.01, 0.1, yellow, bx, 0.015, -6.4);
      const sh = I.box(4.6, 4.2, 0.1, shutter, bx, 2.1, -d / 2 + 0.1);
      I.box(4.8, 0.3, 0.2, std(0x2b2e33), bx, 4.35, -d / 2 + 0.12);
      for (let i = 0; i < 12; i++) I.box(4.6, 0.02, 0.12, std(0x7b838b, { metalness: 0.6 }), bx, 0.2 + i * 0.34, -d / 2 + 0.16);
      I.shutters.push(sh);
      I.bays.push({ x: I.toWorld(bx, 0, 0).x, z: I.toWorld(0, 0, -3.2).z, local: { x: bx, z: -3.2 }, heading: 0 });
    }
    // Ponte sollevatore tra le due baie di destra, colonnine; numeri delle postazioni a terra
    const liftMat = std(0xd9a62b, { metalness: 0.5, roughness: 0.4 });
    for (const sz of [-5.8, -0.6]) I.box(0.35, 2.8, 0.35, liftMat, 5.9, 1.4, sz, { solid: true, shadow: true });
    [-9, -3, 3, 9].forEach((bx, i) => {
      const num = canvasTex(128, (g, s) => {
        g.clearRect(0, 0, s, s);
        g.fillStyle = '#f0b43c';
        g.font = '700 96px "Oswald", "Impact", sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(String(i + 1), s / 2, s / 2 + 6);
      });
      const n = I.mesh(new THREE.PlaneGeometry(0.9, 0.9), std(0xffffff, { map: num, transparent: true, depthWrite: false, roughness: 0.6 }), bx, 0.018, 0.6);
      n.rotation.x = -Math.PI / 2;
    });
    // Banco attrezzi con pannello portautensili
    const red = std(0x8a2b2b, { metalness: 0.4, roughness: 0.5 });
    I.box(0.8, 0.95, 5, red, -w / 2 + 0.6, 0.475, -1, { solid: true, shadow: true });
    I.box(0.06, 1.8, 5, std(0x3a3d40, { metalness: 0.5 }), -w / 2 + 0.05, 2.0, -1);
    const steel = std(0xbfc4c9, { metalness: 0.9, roughness: 0.2 });
    for (let i = 0; i < 10; i++) I.box(0.04, 0.32, 0.05, steel, -w / 2 + 0.12, 1.9 + (i % 2) * 0.4, -3.2 + i * 0.48);
    // Cassettiera rossa su ruote, fusti d'olio, pile di pneumatici
    I.box(1.2, 1.1, 0.6, red, 0, 0.55, -8.6, { solid: true, shadow: true });
    for (let i = 0; i < 5; i++) I.box(1.15, 0.02, 0.02, steel, 0, 0.25 + i * 0.2, -8.29);
    const drum = std(0x1f4f8a, { metalness: 0.5, roughness: 0.4 });
    for (const [x, z] of [[w / 2 - 0.8, -8.8], [w / 2 - 1.7, -8.8], [w / 2 - 0.8, -7.9]]) {
      I.mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 18), drum, x, 0.45, z).castShadow = true;
      I.addBody(0.6, 0.9, 0.6, x, 0.45, z);
    }
    // Pile di pneumatici tra la prima e la seconda baia (fuori dal percorso delle auto)
    const tire = std(0x151515, { roughness: 0.9 });
    for (let s = 0; s < 2; s++) for (let i = 0; i < 4; i++) {
      I.mesh(new THREE.TorusGeometry(0.32, 0.13, 10, 20), tire, -6.45 + s * 0.9, 0.13 + i * 0.26, -8.7).rotation.x = Math.PI / 2;
    }
    I.addBody(1.9, 1.1, 0.9, -6.0, 0.55, -8.7);
    // Accettazione con computer dell'officina
    const desk = std(0x5a3e2b, { roughness: 0.55 });
    I.box(3.2, 1.0, 0.8, desk, 8.6, 0.5, 6.2, { solid: true, shadow: true });
    I.box(0.6, 0.38, 0.04, std(0x111214, { metalness: 0.4, roughness: 0.3 }), 8.6, 1.3, 6.0);
    const scr = new THREE.MeshStandardMaterial({ color: 0x0a1a2a, emissive: 0x3fa9ff, emissiveIntensity: 0.9 });
    I.box(0.54, 0.32, 0.01, scr, 8.6, 1.3, 6.03);
    I.box(0.45, 0.02, 0.16, std(0x2a2a2a), 8.6, 1.01, 6.35);
    I.interact(8.6, 7.3, 'usare il computer dell\'officina', 'workpc', {}, 1.5);
    // Capofficina (assunzioni e turni) e meccanico (riparazioni a pagamento)
    I.box(2.4, 0.78, 1.0, desk, -8.6, 0.39, 6.2, { solid: true });
    I.npc({ skin: I.randomSkin(), shirt: 0xe9e2d0, pants: 0x2b2e33, sleeves: 'long', sex: 'm', hair: 0x9a9a9a, glasses: true }, -8.6, 5.3, 0);
    I.interact(-8.6, 7.3, 'parlare con il capofficina (lavoro)', 'workjob', {}, 1.5);
    I.npc({ skin: I.randomSkin(), shirt: 0x2b4f7e, pants: 0x2b4f7e, sleeves: 'long', sex: 'm', uniform: 'mechanic', hair: 0x1b1410 }, -3.2, 3.2, 0.3);
    I.interact(-3.2, 4.4, 'parlare con il meccanico (riparazioni)', 'mechanic', {}, 1.5);
    I.calendar(w / 2 - 0.03, 1.7, 2.5, -Math.PI / 2);
    I.interact(w / 2 - 1.1, 2.5, 'guardare il calendario', 'calendar', {}, 1.2);
    // Punti di riferimento per i clienti
    I.counterSpot = I.toWorld(6.6, 0, 6.8);
    I.backSpot = I.toWorld(0, 0, -8);
    return { w, d, h };
  },

  /* ---------------- BANCA ---------------- */
  bank(I, ctx) {
    const rng = I.rng;
    const w = 16, d = 14, h = 5;
    const floorTex = TEX.marble(rng, 4, 4);
    const floorMat = std(0xffffff, { map: floorTex, roughness: 0.12, metalness: 0.05 });
    const wallMat = std(0xffffff, { map: TEX.plaster(0xdccfb8, rng, 3, 1), roughness: 0.85 });
    I.room({ w, d, h, floorMat, wallMat, ceilMat: std(0xf4efe4, { roughness: 1 }), trim: 0x6b5232 });
    I.ambient(0xfff6e6, 0x7a6a52, 0.5);
    for (const [x, z] of [[-4, -1], [4, -1], [0, 3]]) I.light(x, h - 0.9, z, 0xffe2b0, 22, { fixture: 'pendant', shadow: x === -4 });
    // Colonne
    const colMat = std(0xffffff, { map: TEX.marble(rng, 1, 2), roughness: 0.2 });
    for (const [x, z] of [[-5, 1], [5, 1], [-5, 4.5], [5, 4.5]]) {
      I.mesh(new THREE.CylinderGeometry(0.35, 0.4, h, 20), colMat, x, h / 2, z).castShadow = true;
      I.addBody(0.8, h, 0.8, x, h / 2, z);
    }
    // Bancone con vetri
    const woodMat = std(0xffffff, { map: TEX.wood(0x5a3a24, rng, 2, 1), roughness: 0.4 });
    I.box(11, 1.15, 0.8, woodMat, 0, 0.575, -2.6, { solid: true, shadow: true });
    I.box(11.1, 0.05, 0.9, std(0x1f1a16, { roughness: 0.2 }), 0, 1.17, -2.6);
    const glass = new THREE.MeshPhysicalMaterial({ color: 0xdfefff, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.18, depthWrite: false });
    I.box(11, 1.1, 0.03, glass, 0, 1.75, -2.6, { solid: true });
    for (let i = -2; i <= 2; i++) I.box(0.05, 1.1, 0.06, std(0xc9a35a, { metalness: 0.9, roughness: 0.25 }), i * 2.6, 1.75, -2.6);
    for (const x of [-3.6, 0, 3.6]) I.npc({ skin: I.randomSkin(), shirt: 0x26303d, pants: 0x1e232b, hair: 0x2a2018, sex: rng() < 0.5 ? 'm' : 'f' }, x, -3.5, 0);
    // Caveau
    const steel = std(0xb9bec4, { metalness: 0.95, roughness: 0.25 });
    const vault = I.mesh(new THREE.CylinderGeometry(1.4, 1.4, 0.35, 40), steel, 0, 2.0, -d / 2 + 0.2);
    vault.rotation.x = Math.PI / 2;
    const wheel = I.mesh(new THREE.TorusGeometry(0.45, 0.06, 10, 30), steel, 0, 2.0, -d / 2 + 0.42);
    I.animators.push((t) => { wheel.rotation.z = Math.sin(t * 0.3) * 0.2; });
    I.sign(`BANCA CENTRALE DI ${ctx.city.city.toUpperCase()}`, '#f0c860', 6, 0.55, 0, h - 0.7, -d / 2 + 0.03, 0, 'rgba(30,22,12,0.95)');
    // Attesa
    I.sofa(-5.5, 3, Math.PI / 2, 0x4a2f2a, 2.4);
    I.sofa(5.5, 3, -Math.PI / 2, 0x4a2f2a, 2.4);
    I.plant(-w / 2 + 0.7, -d / 2 + 0.7, 1.4);
    I.plant(w / 2 - 0.7, -d / 2 + 0.7, 1.4);
    I.box(1.2, 1.1, 0.6, std(0x2a2d31, { metalness: 0.5 }), w / 2 - 0.5, 0.55, -0.5, { solid: true, rotY: -Math.PI / 2 });
    I.box(0.02, 0.4, 0.5, new THREE.MeshBasicMaterial({ color: 0x7fd0ff }), w / 2 - 0.82, 0.85, -0.5);
    I.interact(0, -1.6, 'andare allo sportello', 'bank', {}, 1.8);
    I.interact(w / 2 - 1.5, -0.5, 'usare il bancomat', 'atm', {}, 1.3);
    return { w, d, h };
  },

  /* ---------------- LOCALE / BAR ---------------- */
  bar(I, ctx) {
    const rng = I.rng;
    const w = 13, d = 11, h = 3.4;
    const floorTex = TEX.wood(0x4a3020, rng, 2, 2);
    const floorMat = std(0xffffff, { map: floorTex, bumpMap: floorTex, bumpScale: 0.6, roughness: 0.55 });
    const brick = TEX.brick(rng, 4, 1.5);
    const wallMat = std(0xffffff, { map: brick, bumpMap: brick, bumpScale: 1.2, roughness: 0.95 });
    I.room({ w, d, h, floorMat, wallMat, ceilMat: std(0x1d1a18, { roughness: 1 }), trim: 0x1d1a18 });
    I.ambient(0xffd8b0, 0x2a1a14, 0.25);
    for (const x of [-3.5, 0, 3.5]) I.light(x, h - 0.7, -2.2, 0xffc27a, 7, { fixture: 'pendant', shadow: x === 0 });
    const neonLight = I.light(w / 2 - 0.6, 2.4, 1, 0xff4fa0, 10, { fixture: 'none' });
    I.light(-w / 2 + 0.8, 2.2, 3, 0x4fd8ff, 6, { fixture: 'none' });
    const neon = I.sign('PARADISE', '#ff6fae', 3.2, 0.8, w / 2 - 0.03, 2.3, 1, -Math.PI / 2, 'rgba(0,0,0,0)');
    neon.material.transparent = true;
    I.animators.push((t) => {
      const flick = Math.sin(t * 17) > 0.96 ? 0.3 : 1;
      neonLight.intensity = 10 * flick;
      neon.material.opacity = flick;
    });
    // Bancone
    const wood = std(0xffffff, { map: TEX.wood(0x3a2418, rng, 2, 1), roughness: 0.35 });
    I.box(7, 1.1, 0.7, wood, -1.5, 0.55, -2.8, { solid: true, shadow: true });
    I.box(7.1, 0.06, 0.85, std(0x1a120c, { roughness: 0.15 }), -1.5, 1.13, -2.8);
    // Scaffale bottiglie retroilluminato
    I.box(7, 2, 0.35, std(0x1a120c), -1.5, 1.9, -d / 2 + 0.2);
    I.box(7, 1.8, 0.02, new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffb347, emissiveIntensity: 0.6 }), -1.5, 1.9, -d / 2 + 0.38);
    const bottleColors = [0x2e7d32, 0x8d6e63, 0xffc107, 0x80deea, 0xc62828, 0xeeeeee];
    for (let lvl = 0; lvl < 3; lvl++) {
      I.box(7, 0.03, 0.35, std(0x2a1d14), -1.5, 1.2 + lvl * 0.6, -d / 2 + 0.55);
      for (let i = 0; i < 22; i++) {
        const b = I.mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.32, 10), new THREE.MeshPhysicalMaterial({ color: bottleColors[Math.floor(rng() * bottleColors.length)], roughness: 0.08, transmission: 0, transparent: true, opacity: 0.85 }), -4.7 + i * 0.3, 1.38 + lvl * 0.6, -d / 2 + 0.55);
        b.castShadow = false;
      }
    }
    // Sgabelli
    const chrome = std(0xc9ced3, { metalness: 0.9, roughness: 0.2 });
    for (let i = 0; i < 6; i++) {
      const x = -4.5 + i * 1.1;
      I.mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.75, 8), chrome, x, 0.375, -2.1);
      I.mesh(new THREE.CylinderGeometry(0.22, 0.2, 0.08, 16), std(0x8a1c2b, { roughness: 0.5 }), x, 0.78, -2.1);
      I.addBody(0.45, 0.82, 0.45, x, 0.41, -2.1);
    }
    // Tavolini
    for (const [x, z] of [[-4.2, 1.6], [-2.2, 3.6], [2.4, 2.2], [4.8, -1.2]]) {
      I.mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.05, 24), std(0x1d1410, { roughness: 0.3 }), x, 0.74, z);
      I.mesh(new THREE.CylinderGeometry(0.06, 0.25, 0.72, 10), chrome, x, 0.36, z);
      I.addBody(1, 0.78, 1, x, 0.39, z);
      I.chair(x - 0.8, z, Math.PI / 2, 0x3a2418);
      I.chair(x + 0.8, z, -Math.PI / 2, 0x3a2418);
      const candle = new THREE.PointLight(0xffa040, 1.2, 3, 2);
      candle.position.set(x, 0.9, z);
      I.group.add(candle);
      I.mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.1, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffa040, emissiveIntensity: 2 }), x, 0.82, z);
    }
    // Jukebox
    I.box(1, 1.7, 0.7, std(0x6a1b2a, { roughness: 0.3, metalness: 0.4 }), -w / 2 + 0.6, 0.85, 4.2, { solid: true });
    const juke = I.box(0.02, 0.9, 0.5, new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffb347, emissiveIntensity: 1.2 }), -w / 2 + 1.11, 1.1, 4.2);
    I.animators.push((t) => { juke.material.emissive.setHSL((t * 0.1) % 1, 0.9, 0.55); });
    I.npc({ skin: I.randomSkin(), shirt: 0x111111, pants: 0x1a1a1a, hair: 0x1b1410, sex: rng() < 0.5 ? 'm' : 'f' }, -1.5, -3.7, 0);
    I.interact(1.6, -1.8, 'ordinare da bere al bancone', 'bar', {}, 1.6);
    I.calendar(w / 2 - 0.03, 1.6, 3.6, -Math.PI / 2);
    I.interact(w / 2 - 1.0, 3.6, 'guardare il calendario', 'calendar', {}, 1.3);
    I.npc({ skin: I.randomSkin(), shirt: 0x5a2d82, pants: 0x22262e, hair: 0x2a2018, sex: 'f' }, -2.6, -1.6, Math.PI);
    I.npc({ skin: I.randomSkin(), shirt: 0x2d6a4f, pants: 0x22262e, hair: 0x1b1410, sex: 'm' }, 2.2, 1.4, 0.4);
    return { w, d, h };
  },

  /* ---------------- RISTORANTE / TRATTORIA ---------------- */
  restaurant(I, ctx) {
    return buildDiner(I, ctx, 'restaurant');
  },

  /* ---------------- PIZZERIA ---------------- */
  pizzeria(I, ctx) {
    return buildDiner(I, ctx, 'pizzeria');
  },

  /* ---------------- FARMACIA ---------------- */
  pharmacy(I) {
    const rng = I.rng;
    const w = 12, d = 11, h = 3.4;
    const floorTex = TEX.tiles(0xf2f4f3, '#c9d0cc', rng, 8, 3, 3);
    I.room({ w, d, h, floorMat: std(0xffffff, { map: floorTex, bumpMap: floorTex, bumpScale: 0.4, roughness: 0.15 }), wallMat: std(0xffffff, { map: TEX.plaster(0xf4f8f5, rng, 3, 1), roughness: 0.9 }), trim: 0x2e8b57 });
    I.ambient(0xf4fff8, 0x9aa5a0, 0.55);
    for (const [x, z] of [[-3, -1.5], [3, -1.5], [0, 2.5]]) I.light(x, h - 0.2, z, 0xf6fff9, 11, { fixture: 'panel', shadow: x === 0 });
    // Scaffali a parete con confezioni colorate
    const shelfMat = std(0xffffff, { roughness: 0.4 });
    const items = [];
    for (const side of [-1, 1]) {
      I.box(0.5, 2.3, 7, shelfMat, side * (w / 2 - 0.25), 1.15, -0.5, { solid: true, shadow: true });
      for (let lvl = 0; lvl < 5; lvl++) {
        for (let z = -3.8; z < 2.8; z += 0.22) {
          if (rng() < 0.15) continue;
          items.push([side * (w / 2 - 0.55), 0.35 + lvl * 0.42, z, [0x2e8b57, 0xffffff, 0x3a7bd5, 0xe74c3c, 0xf1c40f, 0x9b59b6][Math.floor(rng() * 6)]]);
        }
      }
    }
    const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 0.2, 0.16), std(0xffffff, { roughness: 0.5 }), items.length);
    const m4 = new THREE.Matrix4();
    const col = new THREE.Color();
    items.forEach(([x, y, z, c], i) => { m4.makeTranslation(x, y, z); inst.setMatrixAt(i, m4); inst.setColorAt(i, col.set(c)); });
    I.group.add(inst);
    // Banco con farmacista
    I.box(6, 1.05, 0.8, std(0x2e8b57, { roughness: 0.35 }), 0, 0.525, -2.6, { solid: true, shadow: true });
    I.box(6.1, 0.05, 0.9, std(0xf4f4f4, { roughness: 0.2 }), 0, 1.07, -2.6);
    I.box(0.4, 0.3, 0.3, std(0x1f1f22), -1.5, 1.25, -2.6);
    I.npc({ shirt: 0xf8f8f8, pants: 0x2b2f38, sleeves: 'long', glasses: true }, 0.4, -3.5, 0);
    I.sign('✚ FARMACIA', '#5dff8a', 3.2, 0.7, 0, h - 0.6, -d / 2 + 0.03, 0, 'rgba(6,30,14,0.95)');
    I.plant(w / 2 - 0.9, d / 2 - 0.9, 1.1);
    I.interact(0.4, -1.4, 'parlare con il farmacista', 'shop', { shop: 'pharmacy' }, 1.8);
    return { w, d, h };
  },

  /* ---------------- ARMERIA ---------------- */
  weapons(I) {
    const rng = I.rng;
    const w = 12, d = 10, h = 3.4;
    const floorTex = TEX.wood(0x3d2a1e, rng, 2, 2);
    const wallTex = TEX.concrete(0x6f6a62, rng, 3, 1, 4);
    I.room({ w, d, h, floorMat: std(0xffffff, { map: floorTex, bumpMap: floorTex, bumpScale: 0.6, roughness: 0.6 }), wallMat: std(0xffffff, { map: wallTex, bumpMap: wallTex, bumpScale: 0.6, roughness: 0.9 }), ceilMat: std(0x2a2826), trim: 0x1d1b19 });
    I.ambient(0xffe6c8, 0x2a2420, 0.3);
    for (const x of [-3, 0, 3]) I.light(x, h - 0.6, -1.5, 0xffe2b8, 9, { fixture: 'pendant', shadow: x === 0 });
    // Bancone vetrina
    const glass = new THREE.MeshPhysicalMaterial({ color: 0xdfefff, roughness: 0.05, transparent: true, opacity: 0.25, depthWrite: false });
    I.box(7, 0.7, 0.8, std(0x2a2522, { roughness: 0.4 }), 0, 0.35, -2.2, { solid: true, shadow: true });
    I.box(7, 0.35, 0.8, glass, 0, 0.88, -2.2, { solid: true });
    for (let i = 0; i < 6; i++) I.box(0.5, 0.05, 0.18, std(0x1c1d20, { metalness: 0.7, roughness: 0.35 }), -2.8 + i * 1.1, 0.75, -2.2);
    // Rastrelliera a parete (sagome)
    const steel = std(0x1c1d20, { metalness: 0.75, roughness: 0.35 });
    const woodStock = std(0x6b4423, { roughness: 0.5 });
    I.box(8, 2, 0.08, std(0x3a2f26), 0, 1.9, -d / 2 + 0.05);
    for (let i = 0; i < 7; i++) {
      I.box(1.2, 0.07, 0.05, steel, -3.2 + i * 1.05, 2.4, -d / 2 + 0.12).rotation.z = 0.08;
      I.box(0.35, 0.12, 0.05, woodStock, -3.7 + i * 1.05, 2.36, -d / 2 + 0.12);
      I.box(0.5, 0.05, 0.05, steel, -3.2 + i * 1.05, 1.6, -d / 2 + 0.12);
    }
    // Armadietto attrezzi aperto con il cacciavite speciale
    I.box(1.2, 2, 0.6, std(0x55606b, { metalness: 0.6, roughness: 0.4 }), w / 2 - 0.7, 1, 1.5, { solid: true, shadow: true });
    const doorL = I.box(0.04, 1.9, 0.6, std(0x5f6b77, { metalness: 0.6, roughness: 0.4 }), w / 2 - 1.35, 1, 1.9);
    doorL.rotation.y = -0.9;
    I.box(0.25, 0.04, 0.04, std(0xd69e2e), w / 2 - 0.75, 1.2, 1.25);
    I.box(0.12, 0.012, 0.012, std(0xc9ced3, { metalness: 0.95 }), w / 2 - 0.56, 1.2, 1.25);
    I.npc({ shirt: 0x4b5a35, pants: 0x2b2b2e, beard: true, sex: 'm', sleeves: 'long' }, 0.5, -3.1, 0);
    I.sign('ARMERIA · PORTO D\'ARMI OBBLIGATORIO', '#ff9a4a', 4.6, 0.45, 0, h - 0.4, -d / 2 + 0.03, 0, 'rgba(24,14,8,0.95)');
    I.interact(0.5, -1.2, 'parlare con l\'armaiolo', 'shop', { shop: 'weapons' }, 1.8);
    I.interact(w / 2 - 1.6, 1.5, 'aprire l\'armadietto attrezzi', 'shop', { shop: 'weapons' }, 1.4);
    return { w, d, h };
  },

  /* ---------------- BOUTIQUE ABBIGLIAMENTO ---------------- */
  clothing(I) {
    const rng = I.rng;
    const w = 16, d = 12, h = 3.6;
    const floorTex = TEX.wood(0xc9a77c, rng, 3, 2);
    I.room({ w, d, h, floorMat: std(0xffffff, { map: floorTex, bumpMap: floorTex, bumpScale: 0.5, roughness: 0.35 }), wallMat: std(0xffffff, { map: TEX.plaster(0xf3eee8, rng, 3, 1), roughness: 0.9 }), trim: 0xb89870 });
    I.ambient(0xfff6ee, 0x8a7a6a, 0.5);
    for (const x of [-5, 0, 5]) for (const z of [-2.5, 1.5]) I.light(x, h - 0.2, z, 0xfff3e2, 6, { fixture: 'panel', shadow: x === 0 && z === -2.5 });
    const chrome = std(0xd0d4d8, { metalness: 0.95, roughness: 0.2 });
    const colors = [0xeeeeea, 0x1d1e22, 0x9a2224, 0x1f2f55, 0x9cc3e6, 0x4b5a35, 0x2a1c16, 0xd97a2b];
    // Stender con capi appesi
    for (const [rx, rz] of [[-5, -2], [-5, 1.5], [5, -2], [5, 1.5]]) {
      I.box(2.4, 0.04, 0.04, chrome, rx, 1.65, rz);
      I.box(0.04, 1.65, 0.04, chrome, rx - 1.2, 0.825, rz);
      I.box(0.04, 1.65, 0.04, chrome, rx + 1.2, 0.825, rz);
      for (let i = 0; i < 9; i++) {
        const shirt = I.box(0.05, 0.75, 0.55, std(colors[Math.floor(rng() * colors.length)], { roughness: 1 }), rx - 1.0 + i * 0.25, 1.25, rz);
        shirt.rotation.y = Math.PI / 2 + (rng() - 0.5) * 0.2;
      }
      I.addBody(2.5, 1.8, 0.7, rx, 0.9, rz);
    }
    // Scaffale scarpe e accessori
    I.box(4, 1.8, 0.45, std(0xb89870, { roughness: 0.5 }), 0, 0.9, -d / 2 + 0.25, { solid: true });
    for (let lvl = 0; lvl < 3; lvl++) for (let i = 0; i < 8; i++) {
      I.box(0.3, 0.12, 0.25, std([0xf0f0ee, 0x1a1a1c, 0x4a2f1c, 0x5a3a24][(i + lvl) % 4], { roughness: 0.5 }), -1.75 + i * 0.5, 0.5 + lvl * 0.55, -d / 2 + 0.35);
    }
    // Manichini
    for (const [mx, mz, c] of [[-2, -3.5, 0x2a1c16], [2, -3.5, 0x9cc3e6]]) {
      const m = makePerson({ height: 1.8, skin: 0xe9e5df, hair: 0xe9e5df, hairStyle: 'bald', shirt: c, sleeves: 'long', pants: 0x1c1d22, shoes: 0x1a1a1c });
      m.position.set(mx, 0.1, mz);
      m.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      I.group.add(m);
      I.box(0.6, 0.1, 0.6, std(0xd0d4d8, { metalness: 0.8 }), mx, 0.05, mz, { solid: true });
    }
    // Specchio e camerino
    const mirror = I.box(1.2, 2.2, 0.04, new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.02 }), -w / 2 + 0.05, 1.3, 3.2);
    mirror.rotation.y = Math.PI / 2;
    I.box(0.08, 2.4, 1.5, std(0x8a3b5a, { roughness: 1 }), -w / 2 + 1.6, 1.2, 4.3);
    // Cassa
    I.box(2.4, 1.0, 0.8, std(0xf3eee8, { roughness: 0.3 }), w / 2 - 2, 0.5, 3.6, { solid: true, shadow: true });
    I.npc({ shirt: 0x1d1e22, pants: 0x1d1e22, sex: 'f', hairStyle: 'bun', sleeves: 'long' }, w / 2 - 2, 4.4, Math.PI);
    I.sign('BOUTIQUE · NUOVA COLLEZIONE', '#3a2a4a', 4.4, 0.5, 0, h - 0.4, -d / 2 + 0.03, 0, 'rgba(250,246,240,0.95)');
    I.interact(w / 2 - 2, 2.6, 'comprare vestiti e accessori', 'shop', { shop: 'clothing' }, 1.8);
    return { w, d, h };
  },

  /* ---------------- CHIESA / CATTEDRALE / CHIESA DI QUARTIERE ---------------- */
  church(I, ctx = {}) {
    const rng = I.rng;
    const variant = ctx.variant || 'church';
    const dims = { church: [16, 24, 9], cathedral: [22, 34, 14], chapel: [12, 18, 7] }[variant];
    const [w, d, h] = dims;
    const floorTex = TEX.marble(rng, 4, 6);
    const stoneTex = TEX.concrete(variant === 'cathedral' ? 0xe6dccb : 0xd9cfbd, rng, 4, 2, 2);
    I.room({ w, d, h, floorMat: std(0xffffff, { map: floorTex, roughness: 0.2 }), wallMat: std(0xffffff, { map: stoneTex, bumpMap: stoneTex, bumpScale: 0.8, roughness: 0.9 }), ceilMat: std(variant === 'cathedral' ? 0x2a3a5a : 0x3a2e26, { roughness: 1 }), trim: 0x6b5232 });
    I.ambient(0xfff0d8, 0x5a4a3a, 0.35);
    const lightsZ = [];
    for (let z = -d / 2 + 4; z < d / 2 - 2; z += 7) lightsZ.push(z);
    lightsZ.forEach((z, i) => I.light(0, h - 1.5, z, 0xffdcae, variant === 'cathedral' ? 40 : 26, { fixture: 'pendant', shadow: i === 0 }));
    // Vetrate colorate
    const stainColors = [0x3a5bd9, 0xd93a5b, 0xd9b23a, 0x3ad98f, 0x9b3ad9];
    const nWin = Math.max(2, Math.floor((d - 8) / 5));
    for (const side of [-1, 1]) {
      for (let i = 0; i < nWin; i++) {
        const c = stainColors[(i + (side > 0 ? 2 : 0)) % stainColors.length];
        const win = I.mesh(new THREE.PlaneGeometry(1.4, Math.min(3.6, h * 0.42)), new THREE.MeshBasicMaterial({ color: c, toneMapped: false }), side * (w / 2 - 0.02), h * 0.55, -d / 2 + 6 + i * 5);
        win.rotation.y = -side * Math.PI / 2;
      }
    }
    if (variant === 'cathedral') {
      // Colonnato della navata centrale
      const colMat = std(0xffffff, { map: TEX.marble(rng, 1, 3), roughness: 0.25 });
      for (let z = -d / 2 + 7; z < d / 2 - 4; z += 5) {
        for (const sx of [-1, 1]) {
          I.mesh(new THREE.CylinderGeometry(0.45, 0.55, h, 18), colMat, sx * (w / 2 - 4.5), h / 2, z).castShadow = true;
          I.addBody(1, h, 1, sx * (w / 2 - 4.5), h / 2, z);
        }
      }
      const rose = I.mesh(new THREE.CircleGeometry(2.4, 32), new THREE.MeshBasicMaterial({ color: 0x6a5acd, toneMapped: false }), 0, h - 3.5, -d / 2 + 0.03);
      rose.castShadow = false;
    }
    // Panche
    const pewMat = std(0x5a3a24, { roughness: 0.55 });
    const pewW = variant === 'chapel' ? 3.6 : 4.6;
    const pewX = variant === 'chapel' ? 2.6 : 3.6;
    // Panche con posti a sedere: i fedeli (NPC) occupano alcuni posti, gli altri sono liberi per te
    I.pews = [];
    for (let z = -d / 2 + 8; z < d / 2 - 5; z += 2) {
      for (const sx of [-1, 1]) {
        const x = sx * pewX;
        I.box(pewW, 0.08, 0.5, pewMat, x, 0.46, z);
        I.box(pewW, 0.6, 0.08, pewMat, x, 0.8, z + 0.25);
        I.box(0.08, 0.46, 0.5, pewMat, x - pewW / 2 + 0.05, 0.23, z);
        I.box(0.08, 0.46, 0.5, pewMat, x + pewW / 2 - 0.05, 0.23, z);
        I.addBody(pewW, 1.1, 0.6, x, 0.55, z + 0.05);
        const seats = [];
        for (let k = 0; k < Math.floor(pewW / 0.75); k++) seats.push({ x: x - pewW / 2 + 0.45 + k * 0.75, taken: false });
        const pew = { x, z, seats, aisleX: sx < 0 ? x + pewW / 2 + 0.45 : x - pewW / 2 - 0.45 };
        I.pews.push(pew);
        I.interact(pew.aisleX, z + 0.1, 'sederti nel banco (Messa)', 'pew', { pew }, 0.9);
      }
    }
    // Fedeli seduti tra i banchi: 6-11 nei giorni feriali, chiesa piena la domenica e nei giorni festivi
    const seatsTotal = I.pews.reduce((n, p) => n + p.seats.length, 0);
    const faithful = ctx.festive
      ? Math.min(seatsTotal - 8, Math.round(seatsTotal * (0.55 + rng() * 0.15)))
      : 6 + Math.floor(rng() * 6);
    for (let n = 0; n < faithful; n++) {
      const pew = I.pews[Math.floor(rng() * I.pews.length)];
      const free = pew.seats.filter((s) => !s.taken);
      if (!free.length) continue;
      const seat = free[Math.floor(rng() * free.length)];
      seat.taken = true;
      I.npcSit({ sex: rng() < 0.55 ? 'f' : 'm', sleeves: 'long' }, seat.x, pew.z, Math.PI, 0.5);
    }
    // Qualcuno in piedi in fondo e vicino alle candele (nei giorni di festa anche lungo le navate laterali)
    I.npc({ sex: 'f', sleeves: 'long', shirt: 0x2f3b55 }, -(w / 2 - 2.2), d / 2 - 4, Math.PI);
    if (ctx.festive) {
      const standX = w / 2 - 0.9;
      for (let z = -d / 2 + 9; z < d / 2 - 5; z += 3.2) {
        for (const sx of [-1, 1]) {
          if (sx < 0 && Math.abs(z) < 1.6) continue; // davanti al confessionale resta libero
          I.npc({ sex: rng() < 0.5 ? 'f' : 'm', sleeves: 'long' }, sx * standX, z, Math.PI);
        }
      }
    }
    // Cassetta delle offerte vicino all'ingresso (+1 Aura per offerta, massimo 5 al giorno)
    const boxX = -(w / 2 - 1.6), boxZ = d / 2 - 2.2;
    I.box(0.5, 1.0, 0.4, std(0x4a3020, { roughness: 0.5 }), boxX, 0.5, boxZ, { solid: true, shadow: true });
    I.box(0.52, 0.06, 0.42, std(0xd6a73a, { metalness: 0.9, roughness: 0.25 }), boxX, 1.03, boxZ);
    I.box(0.16, 0.012, 0.03, std(0x111111), boxX, 1.065, boxZ);
    I.sign('OFFERTE', '#ffd98a', 0.6, 0.16, boxX, 1.25, boxZ + 0.21, 0, 'rgba(30,22,12,0.95)');
    I.interact(boxX, boxZ - 0.7, 'fare un\'offerta in chiesa (+1 Aura)', 'offering', {}, 1.2);
    // Presbiterio, altare e croce
    I.box(Math.min(10, w - 2), 0.4, 4, std(0xe8e0d0, { roughness: 0.3 }), 0, 0.2, -d / 2 + 2.2, { solid: true });
    I.box(2.6, 1.0, 1.0, std(0xf4efe4, { roughness: 0.3 }), 0, 0.9, -d / 2 + 2.4, { solid: true, shadow: true });
    I.box(2.8, 0.05, 1.1, std(0xffffff, { roughness: 0.9 }), 0, 1.42, -d / 2 + 2.4);
    const gold = std(0xd6a73a, { metalness: 0.95, roughness: 0.25 });
    // Grande crocifisso al centro, sopra l'altare (appeso alla parete di fondo) e croce d'altare sulla mensa
    const bigCross = makeCrucifix(Math.min(4.2, h - 2.4));
    bigCross.position.set(0, Math.max(1.9, h - 2.2 - Math.min(4.2, h - 2.4)), -d / 2 + 0.25);
    I.group.add(bigCross);
    const altarCross = makeCrucifix(0.7, { wood: 0xc9a646, body: 0xf1e2c0 });
    altarCross.position.set(0, 1.45, -d / 2 + 2.2);
    I.group.add(altarCross);
    for (const sx of [-0.9, 0.9]) {
      I.mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.4, 10), gold, sx, 1.65, -d / 2 + 2.4);
      I.mesh(new THREE.ConeGeometry(0.018, 0.05, 6), new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffa040, emissiveIntensity: 2.2 }), sx, 1.88, -d / 2 + 2.4);
    }
    // Statua della Madonna nell'angolo a destra dell'altare, su un piedistallo con fiori
    const presW = Math.min(10, w - 2);
    const mx = presW / 2 - 0.8, mz = -d / 2 + 1.0;
    I.box(0.9, 0.6, 0.9, std(0xe9e2d2, { roughness: 0.4 }), mx, 0.7, mz, { solid: true, shadow: true });
    const madonna = makeMadonna(variant === 'cathedral' ? 2.0 : 1.6);
    madonna.position.set(mx, 1.0, mz);
    madonna.rotation.y = -0.35;
    I.group.add(madonna);
    for (const [fx, fz] of [[-0.32, 0.32], [0.32, 0.32]]) {
      I.mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.16, 10), std(0xc9a646, { metalness: 0.8, roughness: 0.3 }), mx + fx, 1.08, mz + fz);
      I.mesh(new THREE.IcosahedronGeometry(0.11, 0), std(fx < 0 ? 0xf4f1ea : 0x5d8de0, { roughness: 0.8 }), mx + fx, 1.22, mz + fz);
    }
    const madonnaGlow = madonna.userData.glowMat;
    I.animators.push((t) => { if (madonnaGlow) madonnaGlow.emissiveIntensity = 0.9 + Math.sin(t * 1.5) * 0.2; });
    // Affreschi sul soffitto lungo la navata, con cornici dorate
    const nFresco = Math.max(2, Math.floor((d - 6) / 7));
    const fw = Math.min(w - 4, 8);
    for (let i = 0; i < nFresco; i++) {
      const z = -d / 2 + 4 + i * ((d - 8) / Math.max(1, nFresco - 1));
      const fresco = I.mesh(new THREE.PlaneGeometry(fw, Math.min(6, (d - 8) / nFresco + 1)), std(0xffffff, { map: frescoTexture(i + (variant === 'cathedral' ? 1 : 0)), roughness: 0.85 }), 0, h - 0.04, z);
      fresco.rotation.x = Math.PI / 2;
      fresco.castShadow = false;
      I.box(fw + 0.4, 0.12, 0.2, gold, 0, h - 0.08, z - Math.min(6, (d - 8) / nFresco + 1) / 2);
      I.box(fw + 0.4, 0.12, 0.2, gold, 0, h - 0.08, z + Math.min(6, (d - 8) / nFresco + 1) / 2);
    }
    // Piante ornamentali ai lati del presbiterio
    I.plant(-(presW / 2 - 0.5), -d / 2 + 4.6, 1.0);
    // Candelabro votivo con candele tremolanti
    const flames = [];
    const cxv = Math.min(4.5, w / 2 - 1.6);
    I.box(1.4, 0.9, 0.5, std(0x3a2e26), cxv, 0.45, -d / 2 + 4.2, { solid: true });
    const flameMat = new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffa040, emissiveIntensity: 2.2 });
    for (let i = 0; i < 9; i++) {
      const cx = cxv - 0.55 + (i % 5) * 0.27, cz = -d / 2 + 4.05 + Math.floor(i / 5) * 0.25;
      I.mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.14, 8), std(0xf8f4e8), cx, 0.97, cz);
      flames.push(I.mesh(new THREE.ConeGeometry(0.018, 0.05, 6), flameMat, cx, 1.07, cz));
    }
    const candleLight = new THREE.PointLight(0xffa040, 3, 6, 2);
    candleLight.position.set(cxv, 1.3, -d / 2 + 4.2);
    I.group.add(candleLight);
    // Zona delle candele votive del giocatore: ripiano davanti al candelabro con posti liberi
    I.box(1.4, 0.05, 0.3, std(0x2a201a), cxv, 0.92, -d / 2 + 4.62);
    const slots = [];
    for (let i = 0; i < 12; i++) slots.push({ x: cxv - 0.6 + (i % 6) * 0.24, z: -d / 2 + 4.55 + Math.floor(i / 6) * 0.12, used: false });
    I.lightCandle = () => {
      const s = slots.find((q) => !q.used);
      if (!s) return false;
      s.used = true;
      I.mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.1, 8), std(0xfaf6ea), s.x, 0.99, s.z);
      flames.push(I.mesh(new THREE.ConeGeometry(0.016, 0.045, 6), flameMat, s.x, 1.065, s.z));
      return true;
    };
    I.animators.push((t) => {
      candleLight.intensity = 2.6 + Math.min(4, flames.length * 0.12) + Math.sin(t * 13) * 0.4 + Math.sin(t * 7.3) * 0.3;
      flames.forEach((f, i) => { f.scale.y = 1 + Math.sin(t * 15 + i) * 0.2; });
    });
    // Confessionale in legno con grata
    const conf = std(0x4a3020, { roughness: 0.6 });
    const cfx = -(w / 2 - 1.0), cfz = 0;
    I.box(1.6, 2.4, 1.1, conf, cfx, 1.2, cfz, { solid: true, shadow: true });
    I.box(1.7, 0.15, 1.2, conf, cfx, 2.47, cfz);
    I.box(0.02, 0.5, 0.4, std(0x1a1008), cfx + 0.81, 1.5, cfz);
    I.box(0.05, 1.8, 0.7, std(0x6b1f2a, { roughness: 1 }), cfx + 0.82, 1.0, cfz + 0.25);
    // Sacerdote
    I.npc({ shirt: 0x111111, pants: 0x111111, sleeves: 'long', sex: 'm', hair: 0x9a9a9a }, -1.6, -d / 2 + 3.4, 0.3);
    I.sign(variant === 'cathedral' ? 'CATTEDRALE DI SANTA MARIA' : variant === 'chapel' ? 'CHIESA DI SAN FRANCESCO' : 'CHIESA DI SAN MICHELE', '#ffd98a', 4.4, 0.5, 0, h - 0.6, d / 2 - 0.02, Math.PI, 'rgba(30,22,12,0.95)');
    I.calendar(w / 2 - 0.03, 1.7, d / 2 - 2.2, -Math.PI / 2);
    I.interact(0, -d / 2 + 4.6, 'inginocchiarti e pregare davanti all\'altare', 'pray', { x: 0, z: -d / 2 + 4.6 }, 2.0);
    I.interact(0, -d / 2 + 6.4, 'contemplare la luce (Paradiso)', 'paradise', {}, 1.3);
    I.interact(cxv, -d / 2 + 5.3, 'accendere una candela votiva', 'candle', {}, 1.5);
    I.interact(cfx + 1.6, cfz, 'confessarti', 'confess', {}, 1.5);
    // Preghiera davanti alla Madonna (Ave Maria) e al grande Crocifisso (Padre Nostro): +3 Aura, 2 volte al giorno
    I.interact(mx - 0.4, mz + 1.5, 'pregare davanti alla Madonna', 'statue', { kind: 'madonna', x: mx - 0.4, z: mz + 1.25, facing: Math.PI - 0.3 }, 1.1);
    I.interact(-1.5, -d / 2 + 4.4, 'pregare davanti al Crocifisso', 'statue', { kind: 'crucifix', x: -1.1, z: -d / 2 + 4.2, facing: Math.PI }, 1.0);
    I.interact(w / 2 - 1.1, d / 2 - 2.2, 'guardare il calendario liturgico', 'calendar', {}, 1.4);
    return { w, d, h };
  },

  // Cattedrale della città: stesso costruttore delle basiliche (basilica.js), in uno stile diverso dal monumento
  cathedral: (I, ctx) => buildBasilica(I, ctx),

  chapel(I, ctx) {
    return BUILDERS.church(I, { ...ctx, variant: 'chapel' });
  },

  /**
   * Casa acquistabile nei quartieri: ogni casa ha un interno diverso (stile scelto dall'identificativo
   * della casa, quindi sempre lo stesso per la stessa casa): classico, loft, rustico, famiglia, design.
   */
  house(I, ctx) {
    const id = String(ctx.houseId || '');
    let hsh = 7;
    for (let i = 0; i < id.length; i++) hsh = (hsh * 31 + id.charCodeAt(i)) >>> 0;
    const villa = ctx.houseTier === 'rich';
    const variants = villa ? ['design', 'loft', 'classic', 'rustic'] : ['classic', 'loft', 'rustic', 'family'];
    const variant = variants[hsh % variants.length];
    if (variant === 'classic') return BUILDERS.home(I, { ...ctx, familyId: villa ? 'rich' : 'middle' });
    return buildHouseVariant(I, variant, hsh);
  },

  /* ---------------- SALONE DI BELLEZZA / BARBIERE ---------------- */
  barber(I) {
    const rng = I.rng;
    const w = 11, d = 9, h = 3.2;
    const floorTex = TEX.tiles((x, y) => ((x + y) % 2 ? 0xf2f0ea : 0x1d1d20), '#555', rng, 10, 3, 3);
    I.room({ w, d, h, floorMat: std(0xffffff, { map: floorTex, roughness: 0.25 }), wallMat: std(0xffffff, { map: TEX.plaster(0xf1e3e8, rng, 3, 1), roughness: 0.9 }), trim: 0x2b2b2e });
    I.ambient(0xfff4f6, 0x6b5a60, 0.5);
    for (const x of [-2.5, 2.5]) I.light(x, h - 0.2, -1.5, 0xfff6ee, 12, { fixture: 'panel', shadow: x < 0 });
    I.sign('BARBIERE · SALONE DI BELLEZZA', '#ff9ad5', 4.6, 0.45, 0, h - 0.45, -d / 2 + 0.03, 0, 'rgba(30,10,24,0.95)');
    // Palo del barbiere (strisce che ruotano)
    const pole = canvasTex(64, (g, s) => {
      for (let y = -s; y < s * 2; y += 16) { g.fillStyle = (y / 16) % 2 ? '#c8102e' : '#ffffff'; g.beginPath(); g.moveTo(0, y); g.lineTo(s, y + s / 2); g.lineTo(s, y + s / 2 + 16); g.lineTo(0, y + 16); g.closePath(); g.fill(); }
    }, 1, 2);
    const poleMesh = I.mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.1, 16), new THREE.MeshStandardMaterial({ map: pole, roughness: 0.3 }), w / 2 - 0.4, 1.7, d / 2 - 1.2);
    I.animators.push((t) => { pole.offset.y = (t * 0.4) % 1; });
    void poleMesh;
    // Due postazioni: specchio, mensola, poltrona girevole
    const mirrorMat = new THREE.MeshStandardMaterial({ color: 0xbfd2dd, metalness: 0.95, roughness: 0.04 });
    I.seats = [];
    for (const [i, x] of [[0, -2.2], [1, 2.2]]) {
      I.box(1.6, 1.2, 0.04, mirrorMat, x, 1.6, -d / 2 + 0.05);
      I.box(1.8, 0.06, 0.4, std(0x2b2b2e, { metalness: 0.5 }), x, 0.95, -d / 2 + 0.22, { solid: true });
      for (let k = 0; k < 4; k++) I.box(0.07, 0.18, 0.07, std([0xff9ad5, 0x7fd0ff, 0xffd27a, 0x8fe08a][k]), x - 0.6 + k * 0.4, 1.07, -d / 2 + 0.22);
      const cz = -d / 2 + 1.5;
      I.box(0.12, 0.45, 0.12, std(0x9aa0a6, { metalness: 0.9, roughness: 0.2 }), x, 0.22, cz);
      I.box(0.7, 0.12, 0.65, std(0x8a1f2f, { roughness: 0.5 }), x, 0.5, cz);
      I.box(0.7, 0.75, 0.1, std(0x8a1f2f, { roughness: 0.5 }), x, 0.92, cz + 0.32);
      I.addBody(0.7, 1.0, 0.75, x, 0.5, cz);
      const seat = { index: i, seat: I.toWorld(x, 0.56, cz), facing: Math.PI };
      I.seats.push(seat);
      I.interact(x, cz + 1.0, 'sederti sulla poltrona (taglio, colore, barba)', 'barber', { seat }, 1.2);
    }
    // Barbiere e cliente in attesa sul divanetto
    I.npc({ shirt: 0x1d1d20, pants: 0x1d1d20, sex: 'm', beard: true, hairStyle: 'buzz', sleeves: 'short' }, -0.9, -d / 2 + 2.3, Math.PI * 0.85);
    I.sofa(w / 2 - 1.2, 1.6, -Math.PI / 2, 0x2b2b2e, 2.0);
    I.npcSit({ sex: 'f' }, w / 2 - 1.2, 1.6, -Math.PI / 2, 0.5);
    I.plant(-w / 2 + 0.6, d / 2 - 0.7, 1.0);
    return { w, d, h };
  },

  /* ---------------- NEGOZIO DI CASCHI ---------------- */
  helmets(I) {
    const rng = I.rng;
    const w = 12, d = 10, h = 3.4;
    const floorTex = TEX.concrete(0x5a5d62, rng, 3, 3, 4);
    const wallTex = TEX.plaster(0x2c2f35, rng, 3, 1);
    I.room({ w, d, h, floorMat: std(0xffffff, { map: floorTex, roughness: 0.35, metalness: 0.05 }), wallMat: std(0xffffff, { map: wallTex, roughness: 0.85 }), ceilMat: std(0x1c1d20), trim: 0xffd24a });
    I.ambient(0xfff4e0, 0x2a2c30, 0.45);
    for (const x of [-3.5, 0, 3.5]) I.light(x, h - 0.25, -1.2, 0xfff1dc, 10, { fixture: 'panel', shadow: x === 0 });
    I.sign('CASCHI · MOTO STORE', '#ffd24a', 4.4, 0.45, 0, h - 0.42, -d / 2 + 0.03, 0, 'rgba(20,16,6,0.95)');
    // Pareti espositive: mensole illuminate con i caschi in vendita (tutti i modelli, più colori)
    const shelfMat = std(0x1a1b1e, { metalness: 0.4, roughness: 0.4 });
    const ledMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff0cc, emissiveIntensity: 1.6 });
    const types = Object.values(HELMETS);
    const palette = [[0xc53030, 0x1b1d22], [0x1b1d22, 0xf2c200], [0xe8e4da, 0x2b6cb0], [0x2f855a, 0xf2efe6], [0x6b46c1, 0xffffff]];
    const place = (x, y, z, rotY, k) => {
      const t = types[k % types.length];
      const col = k < types.length ? [t.color, t.accent] : palette[k % palette.length];
      const helm = makeHelmet(t.type, col[0], col[1]);
      helm.scale.setScalar(1.6);
      helm.position.set(x, y - 0.12 * 1.6 + 0.03, z);
      helm.rotation.y = rotY;
      I.group.add(helm);
    };
    // Parete di fondo: 3 mensole × 5 caschi
    for (let row = 0; row < 3; row++) {
      const y = 0.9 + row * 0.62;
      I.box(7.2, 0.04, 0.42, shelfMat, 0, y, -d / 2 + 0.24);
      I.box(7.2, 0.015, 0.02, ledMat, 0, y - 0.03, -d / 2 + 0.44);
      for (let i = 0; i < 5; i++) place(-2.9 + i * 1.45, y + 0.02, -d / 2 + 0.26, 0.25 - i * 0.12, row * 5 + i);
    }
    I.addBody(7.2, 2.4, 0.5, 0, 1.2, -d / 2 + 0.25);
    // Pareti laterali: due mensole per lato
    for (const sx of [-1, 1]) {
      for (let row = 0; row < 2; row++) {
        const y = 1.1 + row * 0.7;
        I.box(0.42, 0.04, 4.2, shelfMat, sx * (w / 2 - 0.24), y, -0.6);
        for (let i = 0; i < 3; i++) place(sx * (w / 2 - 0.26), y + 0.02, -2.0 + i * 1.4, -sx * Math.PI / 2, 3 + row * 3 + i + (sx > 0 ? 7 : 0));
      }
      I.addBody(0.5, 2.0, 4.2, sx * (w / 2 - 0.25), 1.0, -0.6);
    }
    // Moto in esposizione su pedana rotante (la Ninja H2R)
    const deck = I.mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.12, 40), std(0x111214, { metalness: 0.6, roughness: 0.25 }), 2.6, 0.06, 1.4);
    deck.castShadow = false;
    I.addBody(3.0, 1.2, 3.0, 2.6, 0.6, 1.4);
    const bike = buildVehicleMesh('moto', 0x1b1d20, 'hyper').group;
    bike.position.set(2.6, 0.12, 1.4);
    I.group.add(bike);
    I.animators.push((t) => { bike.rotation.y = t * 0.35; });
    // Bancone e commesso
    I.box(3.2, 1.0, 0.7, std(0x23252a, { roughness: 0.4 }), -2.6, 0.5, 0.2, { solid: true, shadow: true });
    I.box(3.3, 0.05, 0.8, std(0xffd24a, { roughness: 0.35 }), -2.6, 1.02, 0.2);
    place(-3.6, 1.05, 0.2, 0.6, 0);
    I.npc({ shirt: 0xffd24a, pants: 0x1d1d20, sex: rng() < 0.5 ? 'f' : 'm', sleeves: 'short' }, -2.6, -0.5, 0);
    I.interact(-2.6, 1.3, 'parlare con il commesso (caschi)', 'shop', { shop: 'helmets' }, 1.8);
    I.plant(w / 2 - 0.7, d / 2 - 0.8, 1.0);
    return { w, d, h };
  },

  /* ---------------- GARAGE DI CASA ---------------- */
  homegarage(I) {
    const rng = I.rng;
    const { w, d, h, bays, bayZ } = GARAGE_LAYOUT;
    const floorTex = TEX.concrete(0x80848a, rng, 3, 3, 6);
    const floorMat = std(0xffffff, { map: floorTex, bumpMap: floorTex, bumpScale: 0.35, roughness: 0.32, metalness: 0.05 });
    const floor = I.mesh(new THREE.PlaneGeometry(w, d), floorMat, 0, 0.01, 0);
    floor.rotation.x = -Math.PI / 2;
    const wallTex = TEX.concrete(0xc9c6bf, rng, 4, 1, 2);
    const wallMat = std(0xffffff, { map: wallTex, bumpMap: wallTex, bumpScale: 0.4, roughness: 0.9 });
    const T = 0.3;
    I.box(w + T * 2, h, T, wallMat, 0, h / 2, -d / 2 - T / 2, { wall: true });
    I.box(T, h, d, wallMat, -w / 2 - T / 2, h / 2, 0, { wall: true });
    I.box(T, h, d, wallMat, w / 2 + T / 2, h / 2, 0, { wall: true });
    I.box(w, 0.1, d, std(0x55595e, { roughness: 1 }), 0, h + 0.05, 0, { wall: true });
    // Fascia gialla e grigia alla base delle pareti
    I.box(w, 0.9, 0.02, std(0x5d6168, { roughness: 0.6 }), 0, 0.45, -d / 2 + 0.012);
    // Serranda avvolgibile (doghe orizzontali) con collider: si attraversa solo in auto o premendo E
    const slats = canvasTex(256, (g, s) => {
      g.fillStyle = '#9aa3ab'; g.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 16) {
        g.fillStyle = '#7c858d'; g.fillRect(0, y, s, 3);
        g.fillStyle = '#b4bcc3'; g.fillRect(0, y + 3, s, 2);
      }
    }, 3, 3);
    const shutterMat = std(0xffffff, { map: slats, bumpMap: slats, bumpScale: 0.6, metalness: 0.6, roughness: 0.4 });
    I.box(w, h, 0.16, shutterMat, 0, h / 2, d / 2 + 0.08, { solid: true, wall: true });
    // Linea gialla e nera davanti alla serranda
    const stripe = canvasTex(128, (g, s) => {
      g.fillStyle = '#1a1a1a'; g.fillRect(0, 0, s, s);
      g.fillStyle = '#f0b43c';
      for (let x = -s; x < s * 2; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 16, 0); g.lineTo(x + 16 + s, s); g.lineTo(x + s, s); g.closePath(); g.fill(); }
    }, 20, 1);
    const hazard = I.mesh(new THREE.PlaneGeometry(w, 0.35), std(0xffffff, { map: stripe, roughness: 0.6 }), 0, 0.015, d / 2 - 0.35);
    hazard.rotation.x = -Math.PI / 2;
    // Box numerati: linee bianche a terra
    const lineMat = std(0xf2f2ee, { roughness: 0.6 });
    for (let i = 0; i <= bays.length; i++) {
      const x = -w / 2 + i * (w / bays.length);
      const l = I.mesh(new THREE.PlaneGeometry(0.12, 5.6), lineMat, x, 0.014, bayZ);
      l.rotation.x = -Math.PI / 2;
    }
    bays.forEach((bx, i) => {
      const num = canvasTex(128, (g, s) => {
        g.clearRect(0, 0, s, s);
        g.fillStyle = '#f2f2ee';
        g.font = '700 96px "Oswald", "Impact", sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(String(i + 1), s / 2, s / 2 + 6);
      });
      const n = I.mesh(new THREE.PlaneGeometry(0.9, 0.9), std(0xffffff, { map: num, transparent: true, depthWrite: false, roughness: 0.6 }), bx, 0.016, bayZ + 2.2);
      n.rotation.x = -Math.PI / 2;
    });
    // Luci
    I.ambient(0xe9f2ff, 0x5a5650, 0.5);
    for (const x of [-6, 0, 6]) I.light(x, h - 0.3, -1, 0xf2f6ff, 16, { fixture: 'panel', shadow: x === 0 });
    I.sign('GARAGE', '#f0b43c', 3, 0.6, 0, h - 0.7, -d / 2 + 0.17, 0);
    I.sign('SERRANDA · GUIDA IN AVANTI PER USCIRE', '#7dff9a', 4.6, 0.35, 0, h - 0.4, d / 2 - 0.01, Math.PI);
    // Banco da lavoro, pannello attrezzi e computer del tuning sulla parete di fondo
    const metal = std(0x8a2b2b, { metalness: 0.4, roughness: 0.5 });
    I.box(4, 0.9, 0.8, metal, -4.5, 0.45, -d / 2 + 0.55, { solid: true, shadow: true });
    I.box(4.1, 0.05, 0.85, std(0x3a2c22, { roughness: 0.7 }), -4.5, 0.925, -d / 2 + 0.55);
    I.box(4, 1.4, 0.05, std(0x3a3d40, { metalness: 0.5 }), -4.5, 1.9, -d / 2 + 0.17);
    for (let i = 0; i < 10; i++) I.box(0.05, 0.25 + (i % 3) * 0.08, 0.04, std(0xbfc4c9, { metalness: 0.9, roughness: 0.2 }), -6.2 + i * 0.38, 1.95, -d / 2 + 0.22);
    I.box(0.6, 0.4, 0.05, new THREE.MeshStandardMaterial({ color: 0x050608, emissive: 0x4fa3ff, emissiveIntensity: 0.9 }), -3.2, 1.2, -d / 2 + 0.4);
    I.box(0.08, 0.3, 0.08, std(0x222222), -3.2, 1.0, -d / 2 + 0.45);
    I.interact(-3.6, -d / 2 + 1.6, 'aprire l\'officina tuning (vernice, cerchi, motore…)', 'tuning', {}, 1.6);
    // Pneumatici impilati e scaffale
    const tire = std(0x151515, { roughness: 0.9 });
    for (let s = 0; s < 2; s++) for (let i = 0; i < 4; i++) {
      I.mesh(new THREE.TorusGeometry(0.3, 0.13, 10, 20), tire, w / 2 - 0.8 - s * 0.9, 0.13 + i * 0.26, -d / 2 + 0.8).rotation.x = Math.PI / 2;
    }
    I.addBody(1.9, 1.1, 0.8, w / 2 - 1.25, 0.55, -d / 2 + 0.8);
    const shelf = std(0x6f7479, { metalness: 0.6, roughness: 0.4 });
    I.box(0.5, 2.2, 2.4, shelf, w / 2 - 0.3, 1.1, -d / 2 + 3.4, { solid: true });
    for (let k = 0; k < 4; k++) for (let j = 0; j < 3; j++) {
      I.box(0.35, 0.25, 0.4, std([0xd62828, 0x2a9d8f, 0xf77f00, 0x3a86ff][(k + j) % 4], { roughness: 0.6 }), w / 2 - 0.3, 0.35 + k * 0.5, -d / 2 + 2.6 + j * 0.8);
    }
    // Indicatore luminoso dell'uscita a piedi
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xf0b43c, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending });
    const ring = I.mesh(new THREE.RingGeometry(0.45, 0.6, 40), ringMat, 0, 0.03, d / 2 - 0.9);
    ring.rotation.x = -Math.PI / 2;
    I.animators.push((t) => { ringMat.opacity = 0.35 + Math.sin(t * 3) * 0.2; });
    // Porta interna verso casa (parete sinistra, vicino alla serranda)
    I.innerDoor(-w / 2, d / 2 - 2.2, -1, 'entrare in casa (porta interna)', 'tohouse', 'CASA');
    return { w, d, h };
  },

  /* ---------------- STAZIONE DI POLIZIA ---------------- */
  police(I) {
    const rng = I.rng;
    const w = 16, d = 12, h = 3.4;
    const floorTex = TEX.tiles(0xb9bcc0, '#8a8d91', rng, 8, 3, 3);
    I.room({ w, d, h, floorMat: std(0xffffff, { map: floorTex, bumpMap: floorTex, bumpScale: 0.4, roughness: 0.4 }), wallMat: std(0xffffff, { map: TEX.plaster(0xd6dde6, rng, 3, 1), roughness: 0.9 }), trim: 0x1b2a4a });
    I.ambient(0xeef4ff, 0x7a808a, 0.5);
    for (const x of [-4, 0, 4]) I.light(x, h - 0.2, -1, 0xeef6ff, 10, { fixture: 'panel', shadow: x === 0 });
    I.box(5, 1.15, 0.9, std(0x1b2a4a, { roughness: 0.4 }), 0, 0.575, -2, { solid: true, shadow: true });
    I.box(5.1, 0.05, 1.0, std(0xe9e9e9, { roughness: 0.3 }), 0, 1.17, -2);
    I.npc(officerLook('polizia', () => 0.35), 0.3, -3, 0);
    I.sign('POLIZIA · ACCETTAZIONE DENUNCE', '#8fc0ff', 4.2, 0.45, 0, h - 0.4, -d / 2 + 0.03, 0, 'rgba(10,20,50,0.95)');
    // Celle
    const bars = std(0x4a4f57, { metalness: 0.8, roughness: 0.35 });
    for (let i = 0; i < 14; i++) I.box(0.05, h, 0.05, bars, -w / 2 + 0.4 + i * 0.3, h / 2, -d / 2 + 3.2);
    I.addBody(4.4, h, 0.2, -w / 2 + 2.35, h / 2, -d / 2 + 3.2);
    I.box(1.9, 0.4, 0.8, std(0x6b6f75), -w / 2 + 1.2, 0.2, -d / 2 + 1, { solid: true });
    // Panche d'attesa e bacheca
    for (const x of [3.5, 5.5]) {
      I.box(1.8, 0.08, 0.5, std(0x5a6270, { metalness: 0.5 }), x, 0.46, 3.5);
      I.addBody(1.8, 0.9, 0.5, x, 0.45, 3.5);
    }
    const posters = I.mesh(new THREE.PlaneGeometry(2.4, 1.2), std(0xf1ead8, { roughness: 1 }), w / 2 - 0.02, 1.7, 0);
    posters.rotation.y = -Math.PI / 2;
    I.interact(0.3, -1.0, 'parlare con l\'agente', 'police', {}, 1.8);
    return { w, d, h };
  },
};

/** Letto matrimoniale con comodino e lampada; registra il punto [E] "dormire". */
function houseBed(I, bx, bz, frameColor, quiltColor, rotY = 0) {
  const g = new THREE.Group();
  const parts = [
    [1.6, 0.4, 2.1, 0, 0.2, 0, std(frameColor, { roughness: 0.6 })],
    [1.55, 0.2, 2.0, 0, 0.5, 0, std(0xf1eee6, { roughness: 1 })],
    [1.56, 0.12, 1.3, 0, 0.62, 0.35, std(quiltColor, { roughness: 1 })],
    [1.6, 0.9, 0.1, 0, 0.65, -1.0, std(frameColor, { roughness: 0.6 })],
    [0.5, 0.14, 0.35, -0.38, 0.66, -0.75, std(0xffffff, { roughness: 1 })],
    [0.5, 0.14, 0.35, 0.38, 0.66, -0.75, std(0xffffff, { roughness: 1 })],
  ];
  for (const [w, h, d, x, y, z, m] of parts) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    b.castShadow = true;
    g.add(b);
  }
  g.position.set(bx, 0, bz);
  g.rotation.y = rotY;
  I.group.add(g);
  const sw = Math.abs(Math.sin(rotY)) > 0.5;
  I.addBody(sw ? 2.1 : 1.6, 0.6, sw ? 1.6 : 2.1, bx, 0.3, bz);
  const fx = Math.sin(rotY), fz = Math.cos(rotY);
  I.interact(bx + fx * 1.0 + fz * 1.2, bz + fz * 1.0 - fx * 1.2, 'dormire fino al mattino', 'sleep', { lie: I.toWorld(bx + fx * 0.45, 0.74, bz + fz * 0.45), facing: rotY, w: 1.6 }, 1.6);
}

/** Interni alternativi delle case in vendita: loft, rustico, famiglia, design. */
function buildHouseVariant(I, variant, hsh) {
  const rng = I.rng;
  const pick = (arr, k = 0) => arr[(hsh >>> k) % arr.length];
  let w, d, h, floorMat, wallMat;
  if (variant === 'loft') {
    w = 13; d = 11; h = 3.8;
    const ft = TEX.concrete(0x8c8a86, rng, 3, 3, 4);
    floorMat = std(0xffffff, { map: ft, bumpMap: ft, bumpScale: 0.3, roughness: 0.35 });
    const bt = TEX.brick(rng, 3, 1.2);
    wallMat = std(0xffffff, { map: bt, bumpMap: bt, bumpScale: 0.8, roughness: 0.9 });
  } else if (variant === 'rustic') {
    w = 11; d = 10; h = 3.2;
    const ft = TEX.wood(0x6b4a30, rng, 2, 2);
    floorMat = std(0xffffff, { map: ft, bumpMap: ft, bumpScale: 0.6, roughness: 0.7 });
    const pt = TEX.plaster(pick([0xe9d6b4, 0xdcc7a1, 0xefe0c4]), rng, 3, 1);
    wallMat = std(0xffffff, { map: pt, bumpMap: pt, bumpScale: 0.6, roughness: 0.95 });
  } else if (variant === 'family') {
    w = 12; d = 10; h = 3.0;
    const ft = TEX.tiles(pick([0xd8cbb0, 0xc9d3d8, 0xe2d9c8]), '#8d8470', rng, 8, 2, 2);
    floorMat = std(0xffffff, { map: ft, bumpMap: ft, bumpScale: 0.3, roughness: 0.45 });
    const pt = TEX.plaster(pick([0xe7efe4, 0xf1e6d6, 0xe3e8f1]), rng, 3, 1);
    wallMat = std(0xffffff, { map: pt, roughness: 0.92 });
  } else {
    // design (villette)
    w = 14; d = 12; h = 4.2;
    const ft = TEX.marble(rng, 3, 3);
    floorMat = std(0xffffff, { map: ft, roughness: 0.12, metalness: 0.05 });
    const pt = TEX.plaster(0xf6f5f1, rng, 3, 1);
    wallMat = std(0xffffff, { map: pt, roughness: 0.85 });
  }
  I.room({ w, d, h, floorMat, wallMat, trim: variant === 'design' ? 0x1d1d1f : variant === 'rustic' ? 0x4a3324 : 0x3a3733 });
  const warm = 0xffe2b8;
  I.ambient(0xfff4e6, 0x6b5a48, variant === 'design' ? 0.55 : 0.45);
  const sky = 0xcfe2f2;

  if (variant === 'loft') {
    // Vetrata a nastro, lampade industriali, isola cucina, divano a L, letto su pedana, libreria
    I.window(w / 2 - 0.02, 1.9, -1.2, 4.2, 2.2, -Math.PI / 2, sky);
    I.window(-w / 2 + 0.02, 1.9, -1.5, 3.2, 2.2, Math.PI / 2, sky);
    I.light(-2.5, h - 0.7, 0.5, warm, 16, { fixture: 'pendant', shadow: true });
    I.light(2.5, h - 0.7, -2, warm, 12, { fixture: 'pendant' });
    const sofa = pick([0x3b3f46, 0x7a5d48, 0x2f4a6b], 3);
    I.sofa(-w / 2 + 2.6, 1.4, -Math.PI / 2, sofa, 2.6);
    I.sofa(-w / 2 + 4.3, 2.9, Math.PI, sofa, 2.0);
    I.table(-w / 2 + 3.6, 1.4, 1.2, 0.7, 0x1d1d1f, 0.4);
    I.box(0.4, 1.0, 2.2, std(0x1d1d1f, { roughness: 0.5 }), -w / 2 + 0.25, 0.5, 1.4, { solid: true });
    const tvMat = new THREE.MeshStandardMaterial({ color: 0x050608, emissive: 0x6fa8ff, emissiveIntensity: 0.5, roughness: 0.2 });
    I.box(0.06, 0.9, 1.6, tvMat, -w / 2 + 0.3, 1.5, 1.4);
    I.animators.push((t) => { tvMat.emissive.setHSL((t * 0.04) % 1, 0.5, 0.5); });
    // Isola e cucina lineare in acciaio
    const steel = std(0xc9ced3, { metalness: 0.85, roughness: 0.25 });
    I.box(4.2, 0.9, 0.65, steel, 1.0, 0.45, -d / 2 + 0.33, { solid: true, shadow: true });
    I.box(2.2, 0.95, 1.0, std(0x2b2b2e, { roughness: 0.4 }), 1.0, 0.475, -d / 2 + 2.3, { solid: true, shadow: true });
    I.box(2.3, 0.05, 1.1, std(0xffffff, { map: TEX.marble(rng, 1, 1), roughness: 0.15 }), 1.0, 0.975, -d / 2 + 2.3);
    for (const x of [0.4, 1.6]) I.chair(x, -d / 2 + 3.2, Math.PI, 0x1d1d1f);
    // Pedana con letto e libreria
    I.box(3.6, 0.25, 3.2, std(0x5a3e2b, { roughness: 0.6 }), w / 2 - 2.0, 0.125, -d / 2 + 1.8, { solid: true });
    houseBed(I, w / 2 - 2.0, -d / 2 + 1.7, 0x2b2b2e, pick([0x8a3b3b, 0x2f4a6b, 0xd8c8ad], 5));
    I.box(2.6, 2.2, 0.4, std(0x5a3e2b), w / 2 - 1.5, 1.1, d / 2 - 1.2, { solid: true });
    for (let i = 0; i < 18; i++) I.box(0.06, 0.28, 0.22, std([0xb3122a, 0x2f4a6b, 0xd6a73a, 0x2f855a][i % 4]), w / 2 - 2.6 + (i % 9) * 0.25, 0.65 + Math.floor(i / 9) * 0.6, d / 2 - 1.2);
    I.plant(-w / 2 + 0.6, d / 2 - 0.7, 1.4);
    I.plant(w / 2 - 0.6, -d / 2 + 3.9, 1.1);
    I.wardrobe(-3.2, -d / 2 + 0.31, 0, { w: 1.6, color: 0x2b2b2e, metal: 0xc9ced3 });
    I.chest(w / 2 - 0.25, 2.2, -Math.PI / 2, 'loft');
  } else if (variant === 'rustic') {
    // Travi a vista, camino acceso, tavolo in legno massello, credenza
    for (let i = -2; i <= 2; i++) I.box(0.25, 0.25, d, std(0x4a3324, { roughness: 0.8 }), i * 2.2, h - 0.15, 0);
    I.window(w / 2 - 0.02, 1.6, -1.5, 1.2, 1.3, -Math.PI / 2, sky);
    I.window(-w / 2 + 0.02, 1.6, 1.5, 1.2, 1.3, Math.PI / 2, sky);
    const stone = std(0x9c968a, { roughness: 1, flatShading: true });
    I.box(2.4, 1.4, 0.8, stone, -1.5, 0.7, -d / 2 + 0.4, { solid: true, shadow: true });
    I.box(1.4, 0.8, 0.3, std(0x140d08, { roughness: 1 }), -1.5, 0.55, -d / 2 + 0.66);
    I.box(2.6, 0.15, 0.95, std(0x5a3e2b), -1.5, 1.45, -d / 2 + 0.45);
    I.box(1.0, h - 1.5, 0.6, stone, -1.5, 1.5 + (h - 1.5) / 2, -d / 2 + 0.3);
    const fireMat = new THREE.MeshStandardMaterial({ color: 0x2a0a00, emissive: 0xff7a1a, emissiveIntensity: 1.6 });
    const fire = I.box(0.9, 0.4, 0.15, fireMat, -1.5, 0.35, -d / 2 + 0.6);
    fire.castShadow = false;
    const fl = I.light(-1.5, 0.8, -d / 2 + 1.2, 0xff9a4a, 6, { fixture: 'none' });
    I.animators.push((t) => {
      const k = 0.75 + Math.sin(t * 9) * 0.12 + Math.sin(t * 23) * 0.08;
      fl.intensity = 6 * k;
      fireMat.emissiveIntensity = 1.6 * k;
    });
    I.light(1.5, h - 0.6, 0.5, warm, 11, { fixture: 'bulb', shadow: true });
    I.sofa(-1.5, -d / 2 + 3.2, Math.PI, pick([0x7a5d48, 0x6b2f2f, 0x4a5a3a], 2), 2.2);
    const rug = I.mesh(new THREE.PlaneGeometry(2.8, 1.8), std(0x8a3b3b, { roughness: 1 }), -1.5, 0.015, -d / 2 + 2.0);
    rug.rotation.x = -Math.PI / 2;
    I.table(2.4, 1.4, 1.8, 1.0, 0x6b4a30);
    for (const [x, z, r] of [[1.8, 0.7, 0], [3.0, 0.7, 0], [1.8, 2.1, Math.PI], [3.0, 2.1, Math.PI]]) I.chair(x, z, r, 0x5a3e2b);
    I.box(2.0, 1.0, 0.55, std(0x6b4a30, { roughness: 0.6 }), w / 2 - 1.2, 0.5, d / 2 - 2.4, { solid: true });
    houseBed(I, w / 2 - 1.3, -d / 2 + 1.3, 0x6b4a30, pick([0x8d6a4f, 0x4a5a3a, 0x8a3b3b], 4));
    I.wardrobe(1.5, -d / 2 + 0.31, 0, { w: 1.6, color: 0x5a3e2b });
    I.chest(w / 2 - 0.25, 0.3, -Math.PI / 2, 'rustic');
  } else if (variant === 'family') {
    // Parete divisoria con passaggio: zona giorno e cameretta con due letti singoli
    const px = 1.6;
    I.box(0.15, h, d / 2 - 1.2, wallMat, px, h / 2, -d / 2 + (d / 2 - 1.2) / 2, { wall: true });
    I.box(0.15, h, 1.6, wallMat, px, h / 2, d / 2 - 0.8 - 1.4, { wall: true });
    I.window(w / 2 - 0.02, 1.6, -1.5, 1.6, 1.3, -Math.PI / 2, sky);
    I.window(-w / 2 + 0.02, 1.6, -2, 1.6, 1.3, Math.PI / 2, sky);
    I.light(-2.5, h - 0.6, 0, warm, 13, { fixture: 'pendant', shadow: true });
    I.light(w / 2 - 2.2, h - 0.6, -1.5, 0xfff0d8, 9, { fixture: 'pendant' });
    I.sofa(-w / 2 + 3.2, 1.4, -Math.PI / 2, pick([0x5e7189, 0x9a5a3a, 0x4a6b5a], 2), 2.2);
    I.box(0.45, 0.55, 1.8, std(0x2b2522), -w / 2 + 0.3, 0.275, 1.4, { solid: true });
    const tvMat = new THREE.MeshStandardMaterial({ color: 0x050608, emissive: 0x6fa8ff, emissiveIntensity: 0.55, roughness: 0.2 });
    I.box(0.06, 0.75, 1.3, tvMat, -w / 2 + 0.3, 0.98, 1.4);
    I.animators.push((t) => { tvMat.emissive.setHSL((t * 0.06) % 1, 0.5, 0.5); });
    const counter = std(pick([0xe2e8f0, 0xd9d2c3, 0x9cc3e6], 1), { roughness: 0.35 });
    I.box(3.4, 0.88, 0.65, counter, -w / 2 + 2.0, 0.44, -d / 2 + 0.33, { solid: true, shadow: true });
    I.box(3.46, 0.05, 0.7, std(0x4a4540, { roughness: 0.4 }), -w / 2 + 2.0, 0.905, -d / 2 + 0.35);
    I.table(-1.0, -1.0, 1.6, 0.9, 0x8a6a4c);
    for (const [x, z, r] of [[-1.5, -0.25, Math.PI], [-0.5, -0.25, Math.PI], [-1.5, -1.75, 0], [-0.5, -1.75, 0]]) I.chair(x, z, r, 0x5a3e2b);
    // Cameretta: letto dei genitori + due letti singoli colorati e giocattoli
    houseBed(I, w / 2 - 1.3, -d / 2 + 1.3, 0x6b4a32, 0x2f4a6b);
    I.wardrobe(2.75, -d / 2 + 0.31, 0, { w: 1.4, color: 0xe9e4da, metal: 0xb9bec4 });
    I.chest(w / 2 - 0.25, 0.4, -Math.PI / 2, 'family');
    for (const [x, c] of [[px + 0.9, 0xd62828], [px + 0.9, 0x3a86ff]].slice(0, 2)) {
      const z = c === 0xd62828 ? d / 2 - 1.4 : d / 2 - 2.6;
      I.box(1.9, 0.35, 0.9, std(0xf2f2f2, { roughness: 0.6 }), x + 0.6, 0.175, z, { solid: true });
      I.box(1.8, 0.12, 0.85, std(c, { roughness: 1 }), x + 0.6, 0.41, z);
    }
    for (let i = 0; i < 5; i++) I.box(0.22, 0.22, 0.22, std([0xf77f00, 0x2a9d8f, 0xfcbf49, 0x6a4c93, 0xd62828][i], { roughness: 0.6 }), w / 2 - 0.6 - i * 0.3, 0.11, d / 2 - 0.5);
    I.plant(-w / 2 + 0.5, d / 2 - 0.6, 1.0);
  } else {
    // Design: doppia altezza, pianoforte, biliardo, scala sospesa, opere d'arte
    I.window(w / 2 - 0.02, 2.1, -1, 5.5, 3.0, -Math.PI / 2, sky);
    I.window(-w / 2 + 0.02, 2.1, -1, 5.5, 3.0, Math.PI / 2, sky);
    for (const [x, z] of [[-3, -2], [3, -2], [0, 2]]) I.light(x, h - 0.8, z, 0xfff6e8, 15, { fixture: 'pendant', shadow: x === 0 });
    const sofa = pick([0xd8c8ad, 0xf2f2f2, 0x1d1d1f], 2);
    I.sofa(-w / 2 + 3.0, 1.5, -Math.PI / 2, sofa, 3.0);
    I.sofa(-w / 2 + 5.2, 3.4, Math.PI, sofa, 2.4);
    I.table(-w / 2 + 4.2, 1.5, 1.4, 0.8, std(0xffffff, { map: TEX.marble(rng, 1, 1), roughness: 0.15 }), 0.4);
    // Pianoforte a coda
    const black = std(0x0c0c0e, { roughness: 0.15, metalness: 0.2 });
    I.box(1.5, 0.35, 2.0, black, w / 2 - 2.2, 0.95, d / 2 - 2.4, { shadow: true });
    I.box(1.5, 0.12, 0.25, std(0xf4f4f0), w / 2 - 2.2, 0.85, d / 2 - 3.5);
    for (const [x, z] of [[-0.6, -0.8], [0.6, -0.8], [0, 0.8]]) I.box(0.1, 0.8, 0.1, black, w / 2 - 2.2 + x, 0.4, d / 2 - 2.4 + z);
    I.addBody(1.5, 1.2, 2.0, w / 2 - 2.2, 0.6, d / 2 - 2.4);
    // Tavolo da biliardo
    I.box(2.6, 0.75, 1.4, std(0x3a2416, { roughness: 0.5 }), 1.0, 0.375, -0.6, { solid: true, shadow: true });
    I.box(2.4, 0.04, 1.2, std(0x1f6b3a, { roughness: 1 }), 1.0, 0.77, -0.6);
    // Quadri luminosi
    for (const [x, c] of [[-2.5, 0xd6a73a], [0.5, 0x2f6fb0], [3.5, 0xb3122a]]) {
      I.box(1.6, 1.1, 0.04, std(c, { roughness: 0.4 }), x, 2.4, -d / 2 + 0.03);
      I.box(1.7, 1.2, 0.03, std(0x111111), x, 2.4, -d / 2 + 0.015);
    }
    const kitchen = std(0xf4f2ee, { roughness: 0.3 });
    I.box(4.0, 0.9, 0.65, kitchen, -w / 2 + 2.3, 0.45, -d / 2 + 0.33, { solid: true, shadow: true });
    I.box(4.06, 0.05, 0.7, std(0x111111, { roughness: 0.15 }), -w / 2 + 2.3, 0.925, -d / 2 + 0.35);
    houseBed(I, w / 2 - 1.4, -d / 2 + 1.4, 0x1d1d1f, pick([0xd8c8ad, 0x2f4a6b], 6));
    I.wardrobe(2.0, -d / 2 + 0.31, 0, { w: 1.3, color: 0xf4f2ee, metal: 0x1d1d1f });
    I.chest(-0.6, -d / 2 + 0.25, 0, 'design');
    I.plant(-w / 2 + 0.6, d / 2 - 0.6, 1.5);
    I.plant(w / 2 - 0.6, -d / 2 + 3.2, 1.3);
  }
  // Decorazioni comuni: quadri sulla parete d'ingresso, orologio, tappeto e lampada a sospensione decorativa
  for (const [x, c] of [[-w / 2 + 1.8, 0x2b4a8a], [w / 2 - 1.8, 0x8a2b2b]]) {
    I.box(1.0, 0.75, 0.04, std(0x2b2522, { roughness: 0.4 }), x, 1.75, d / 2 - 0.03);
    I.mesh(new THREE.PlaneGeometry(0.88, 0.63), std(c, { roughness: 0.7 }), x, 1.75, d / 2 - 0.055, Math.PI);
    I.mesh(new THREE.CircleGeometry(0.18, 20), std(0xe9c46a, { roughness: 0.6 }), x + 0.15, 1.8, d / 2 - 0.06, Math.PI);
  }
  const entryRug = I.mesh(new THREE.PlaneGeometry(1.6, 1.0), std(pick([0x7a3b2b, 0x2f4a6b, 0x4a5d3a], 3), { roughness: 1 }), 0, 0.012, d / 2 - 1.2);
  entryRug.rotation.x = -Math.PI / 2;
  I.mesh(new THREE.CircleGeometry(0.2, 28), std(0xf4f1ea, { roughness: 0.5 }), 0, h - 0.7, -d / 2 + 0.02);
  I.mesh(new THREE.TorusGeometry(0.2, 0.015, 6, 28), std(0x222222), 0, h - 0.7, -d / 2 + 0.03);
  // Calendario e punto [E] in tutte le varianti
  I.calendar(-w / 2 + 0.03, 1.65, -d / 2 + 1.6, Math.PI / 2);
  I.interact(-w / 2 + 1.0, -d / 2 + 1.6, 'guardare il calendario', 'calendar', {}, 1.2);
  return { w, d, h };
}

/** Ristorante/pizzeria: tavoli con sedie (posti a sedere interattivi), cucina e decorazioni. */
function buildDiner(I, ctx, kind) {
  const rng = I.rng;
  const pizza = kind === 'pizzeria';
  const w = 16, d = 14, h = 3.6;
  const floorTex = pizza ? TEX.tiles((x, y) => ((x + y) % 2 ? 0xd9cdb4 : 0x9b3b2b), '#6b5a48', rng, 10, 3, 3) : TEX.wood(0x6b4a30, rng, 3, 2);
  const wallTex = pizza ? TEX.brick(rng, 4, 1.5) : TEX.plaster(0xead9bd, rng, 3, 1);
  I.room({
    w, d, h,
    floorMat: std(0xffffff, { map: floorTex, bumpMap: floorTex, bumpScale: 0.5, roughness: pizza ? 0.4 : 0.5 }),
    wallMat: std(0xffffff, { map: wallTex, bumpMap: pizza ? wallTex : null, bumpScale: 1, roughness: 0.9 }),
    ceilMat: std(pizza ? 0x2b231d : 0x4a3a2c, { roughness: 1 }),
    trim: 0x3a2618,
  });
  I.ambient(0xffe6c8, 0x3a2a1e, 0.35);
  // Boiserie
  if (!pizza) for (const side of [-1, 1]) I.box(0.04, 1.0, d, std(0x5a3a24, { roughness: 0.5 }), side * (w / 2 - 0.02), 0.5, 0);
  // Cucina sul fondo: passe con luce calda
  I.box(6, 1.1, 0.7, std(0x3a2618, { roughness: 0.4 }), -3.5, 0.55, -d / 2 + 0.6, { solid: true });
  I.box(6, 1.1, 0.04, new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffc078, emissiveIntensity: 0.5 }), -3.5, 2.0, -d / 2 + 0.05);
  I.box(1.2, 2.3, 0.08, std(0x8a6a4a), 2.2, 1.15, -d / 2 + 0.06);
  I.sign(pizza ? 'PIZZERIA VESUVIO · FORNO A LEGNA' : 'TRATTORIA DEL PORTO · CUCINA CASALINGA', '#ffd27a', 4.6, 0.5, 4.5, h - 0.5, -d / 2 + 0.03, 0, 'rgba(30,14,8,0.95)');
  I.kitchen = I.toWorld(2.2, 0, -d / 2 + 0.8);
  if (pizza) {
    // Forno a legna con brace
    const oven = I.mesh(new THREE.SphereGeometry(1.3, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), std(0x8a4a2a, { roughness: 0.9 }), w / 2 - 2, 1.1, -d / 2 + 1.6);
    oven.castShadow = true;
    I.box(2.8, 1.1, 2.8, std(0x7a6a5a, { roughness: 1 }), w / 2 - 2, 0.55, -d / 2 + 1.6, { solid: true });
    const mouth = I.mesh(new THREE.CircleGeometry(0.42, 20, 0, Math.PI), new THREE.MeshBasicMaterial({ color: 0xff7a1a, toneMapped: false }), w / 2 - 2, 1.12, -d / 2 + 2.92);
    const fire = new THREE.PointLight(0xff7a2a, 9, 8, 2);
    fire.position.set(w / 2 - 2, 1.4, -d / 2 + 3.3);
    I.group.add(fire);
    I.animators.push((t) => {
      fire.intensity = 8 + Math.sin(t * 9) * 1.5 + Math.sin(t * 23) * 0.8;
      mouth.material.color.setHSL(0.07 + Math.sin(t * 6) * 0.01, 1, 0.5);
    });
    I.npc({ shirt: 0xf6f6f2, pants: 0x2b2b2e, sex: 'm', uniform: 'waiter' }, w / 2 - 2, -d / 2 + 3.6, Math.PI * 0.95);
  } else {
    // Bancone bar con macchina del caffè e bottiglie
    I.box(0.7, 1.1, 3.4, std(0x3a2618, { roughness: 0.35 }), w / 2 - 0.9, 0.55, -2.5, { solid: true, shadow: true });
    I.box(0.4, 0.45, 0.5, std(0xc9ced3, { metalness: 0.95, roughness: 0.2 }), w / 2 - 0.9, 1.33, -3.4);
    for (let i = 0; i < 10; i++) I.mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.32, 8), std([0x2e7d32, 0x7b241c, 0xf4d03f][i % 3], { roughness: 0.1 }), w / 2 - 0.25, 1.9 + (i % 2) * 0.45, -3.8 + Math.floor(i / 2) * 0.35);
  }
  for (const [x, z] of [[-5, -2.5], [0, -2.5], [5, -2.5], [-5, 1], [0, 1], [5, 1]]) I.light(x, h - 0.65, z, 0xffd6a0, pizza ? 5 : 6, { fixture: 'pendant', shadow: x === 0 && z === 1 });

  // Tavoli: il giocatore si siede sul lato +Z (guardando verso il fondo)
  // Tovaglia a quadretti bianco-rossi (trattoria e pizzeria), con l'orlo che ricade sui bordi del tavolo
  const checks = canvasTex(256, (g, s) => {
    const n = 8, q = s / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      g.fillStyle = (x + y) % 2 ? '#f7f3ec' : '#c0392b';
      g.fillRect(x * q, y * q, q, q);
    }
    // Trama del tessuto: righe sottili più chiare dove i quadri si incrociano
    g.globalAlpha = 0.18;
    g.fillStyle = '#ffffff';
    for (let i = 0; i < s; i += 4) { g.fillRect(i, 0, 1, s); g.fillRect(0, i, s, 1); }
    g.globalAlpha = 1;
  }, 1, 1);
  const clothMat = std(0xffffff, { map: checks, roughness: 0.95 });
  const silver = std(0xd6dade, { metalness: 0.95, roughness: 0.18 });
  const porcelain = std(0xffffff, { roughness: 0.15 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xe8f4ff, roughness: 0.02, transparent: true, opacity: 0.35, ior: 1.5 });
  const napkinMat = std(0xf2ede2, { roughness: 1 });
  /**
   * Coperto del commensale seduto in (tx + ax·0.8, tz + az·0.8) e rivolto verso il centro del tavolo: piatto,
   * forchetta e tovagliolo a sinistra, coltello e cucchiaio a destra, bicchiere in alto a destra.
   */
  const placeSetting = (tx, tz, ax, az, plate = true) => {
    const px = tx + ax * 0.32, pz = tz + az * 0.32;
    const rx = az, rz = -ax; // destra del commensale
    // lat > 0 verso la sua destra, dep > 0 verso il centro del tavolo
    const at = (lat, dep) => [px + rx * lat - ax * dep, pz + rz * lat - az * dep];
    const flat = (wd, ln, mat, lat, dep, y) => { const [x, z] = at(lat, dep); return ax ? I.box(ln, 0.006, wd, mat, x, y, z) : I.box(wd, 0.006, ln, mat, x, y, z); };
    // Sul posto del giocatore il piatto lo porta il cameriere (niente piatto doppio)
    if (plate) I.mesh(new THREE.CylinderGeometry(0.15, 0.11, 0.018, 24), porcelain, px, 0.808, pz).castShadow = false;
    const fork = flat(0.018, 0.19, silver, -0.2, 0, 0.803);
    const knife = flat(0.016, 0.21, silver, 0.2, 0, 0.803);
    const spoon = flat(0.02, 0.17, silver, 0.25, 0, 0.803);
    for (const c of [fork, knife, spoon]) c.castShadow = false;
    const [nx, nz] = at(-0.29, -0.02);
    I.box(0.1, 0.01, 0.1, napkinMat, nx, 0.805, nz).castShadow = false;
    const [gx, gz] = at(0.17, 0.17);
    I.mesh(new THREE.CylinderGeometry(0.035, 0.028, 0.11, 12), glassMat, gx, 0.855, gz).castShadow = false;
  };
  const seatDiner = (tx, tz, dir) => {
    // dir = −1: seduto sul lato −Z guardando +Z; +1: lato +Z guardando −Z
    const diner = makePerson({ ...randomLook(rng) });
    diner.position.set(tx, 0.5 - diner.userData.hipHeight, tz + dir * 0.8);
    diner.rotation.y = dir < 0 ? 0 : Math.PI;
    diner.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    I.group.add(diner);
    const anim = new HumanAnimator(diner);
    const ph = rng() * 10;
    I.animators.push((t, dt) => anim.update(dt, { state: 'sit', look: Math.sin(t * 0.3 + ph) * 0.3 }));
  };
  const tables = [[-4.6, -2.6], [-4.6, 0.6], [-4.6, 3.6], [4.6, -2.0], [4.6, 1.0], [4.6, 4.0]];
  tables.forEach(([tx, tz], idx) => {
    I.table(tx, tz, 1.1, 1.1, 0x4a3020, 0.76);
    I.box(1.2, 0.02, 1.2, clothMat, tx, 0.79, tz);
    for (const [hx, hz, hw, hd] of [[0, 0.6, 1.22, 0.02], [0, -0.6, 1.22, 0.02], [0.6, 0, 0.02, 1.22], [-0.6, 0, 0.02, 1.22]]) {
      I.box(hw, 0.16, hd, clothMat, tx + hx, 0.71, tz + hz).castShadow = false;
    }
    // Ampolle di olio e aceto, saliera
    I.mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.14, 8), std(0xd4b54a, { roughness: 0.1 }), tx + 0.06, 0.87, tz);
    I.mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.14, 8), std(0x5a1a14, { roughness: 0.1 }), tx - 0.06, 0.87, tz);
    I.chair(tx, tz + 0.8, Math.PI, 0x5a3a24);
    I.chair(tx, tz - 0.8, 0, 0x5a3a24);
    // Metà dei tavoli è occupata da coppie di clienti (due NPC seduti l'uno di fronte all'altro)
    if (idx % 2 === 1) {
      placeSetting(tx, tz, 0, -1);
      placeSetting(tx, tz, 0, 1);
      seatDiner(tx, tz, -1);
      seatDiner(tx, tz, 1);
      return;
    }
    // Tavolo libero per il giocatore e gli amici: 4 posti distinti (+Z, +X, −Z, −X: il vicino a destra è il posto
    // successivo). Il cameriere arriva dal corridoio centrale; al posto verso il muro passa dietro la sedia.
    const tableNo = I.seats.length / 4;
    const ad = tx < 0 ? 1 : -1; // verso il corridoio centrale
    I.chair(tx + 0.8, tz, -Math.PI / 2, 0x5a3a24);
    I.chair(tx - 0.8, tz, Math.PI / 2, 0x5a3a24);
    [[0, 1], [1, 0], [0, -1], [-1, 0]].forEach(([ax, az], seatNo) => {
      placeSetting(tx, tz, ax, az, false);
      const wall = ax === -ad;
      let spot, via = null;
      if (az) spot = [tx + ad * 0.75, tz + az * 1.3];
      else if (!wall) spot = [tx + ad * 1.5, tz + 0.55];
      else { via = I.toWorld(tx - ad * 1.35, 0, tz + 1.45); spot = [tx - ad * 1.35, tz + 0.45]; }
      I.seats.push({
        tableNo, seatNo,
        seat: I.toWorld(tx + ax * 0.8, 0.5, tz + az * 0.8),
        facing: Math.atan2(-ax, -az),
        table: I.toWorld(tx, 0.8, tz),
        plate: I.toWorld(tx + ax * 0.32, 0.81, tz + az * 0.32),
        toward: { x: ax, z: az },
        right: { x: az, z: -ax },
        waiterSpot: I.toWorld(spot[0], 0, spot[1]),
        waiterVia: via,
      });
    });
    I.interact(tx, tz, 'sederti al tavolo', 'seat', { table: tableNo }, 1.65);
  });
  I.plant(-w / 2 + 0.7, d / 2 - 0.8, 1.2);
  I.plant(w / 2 - 0.7, d / 2 - 0.8, 1.2);
  I.calendar(-w / 2 + 0.03, 1.7, 4.2, Math.PI / 2);
  I.interact(-w / 2 + 1.0, 4.2, 'guardare il calendario', 'calendar', {}, 1.2);
  return { w, d, h };
}
