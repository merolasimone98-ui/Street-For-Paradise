// Giocatore (corpo fisico Cannon + modello umano animato) e camera in terza persona.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { makePerson, makeHeldItem, makeHelmet, HumanAnimator } from './characters.js';
import { holdItem, releaseHeld, placeLuggage } from './meal.js';
import { CLOTHES, ITEMS, HELMETS, RACE_HELMET } from './items.js';
import { GROUPS } from './playerstate.js';
import { disposeObject3D } from './ui.js';
import { isPaper } from './walletart.js';

export const PLAYER_RADIUS = 0.42;

function lerpAngle(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/** Oggetti che si tengono davanti a sé per mostrarli: banconote, biglietto del treno, documenti e carte. */
export const isShown = (kind) => !!kind && isPaper(kind);

/** Converte outfit (id dei vestiti) + personaggio in opzioni per makePerson. */
export function lookFromOutfit(character, outfit, uniform = null) {
  const c = (id, fallback) => (id && CLOTHES[id] ? CLOTHES[id] : fallback);
  const shirt = c(outfit.shirt, { color: 0x7b7f86, sleeves: 'short' });
  if (uniform === 'mechanic') {
    // Tuta intera blu da meccanico (sopra i vestiti) e scarpe antinfortunistiche
    return {
      height: character.height || (character.sex === 'f' ? 1.66 : 1.78), skin: character.skin, hair: character.hair,
      sex: character.sex, hairStyle: character.hairStyle || (character.sex === 'f' ? 'long' : 'short'),
      shirt: 0x2b4f7e, sleeves: 'long', pants: 0x2b4f7e, shoes: 0x2a2a2a, cap: null, glasses: false, uniform: 'mechanic', beard: !!character.beard,
      hands: true,
    };
  }
  return {
    height: character.height || (character.sex === 'f' ? 1.66 : 1.78),
    skin: character.skin,
    hair: character.hair,
    sex: character.sex,
    hairStyle: character.hairStyle || (character.sex === 'f' ? 'long' : 'short'),
    shirt: shirt.color,
    sleeves: shirt.sleeves || 'short',
    pants: c(outfit.pants, { color: 0x2d3d5c }).color,
    shoes: c(outfit.shoes, { color: 0xf0f0ee }).color,
    cap: outfit.cap && CLOTHES[outfit.cap] ? CLOTHES[outfit.cap].color : null,
    bracelet: outfit.bracelet && CLOTHES[outfit.bracelet] ? CLOTHES[outfit.bracelet] : null,
    ring: outfit.ring && CLOTHES[outfit.ring] ? CLOTHES[outfit.ring] : null,
    glasses: !!(outfit.glasses && CLOTHES[outfit.glasses]),
    beard: !!character.beard, // dal barbiere
    hands: true, // giocatore e amici: mani con le dita articolate e bocca che si apre
  };
}

export class Player {
  constructor(scene, physics, character, outfit) {
    this.scene = scene;
    this.physics = physics;
    this.character = character;
    this.stats = character.stats;
    this.material = new CANNON.Material('player');
    this.body = new CANNON.Body({ mass: 70, material: this.material, fixedRotation: true, linearDamping: 0, allowSleep: false });
    this.body.addShape(new CANNON.Sphere(PLAYER_RADIUS));
    this.body.collisionFilterGroup = GROUPS.PLAYER;
    this.body.collisionFilterMask = GROUPS.WORLD | GROUPS.NPC | GROUPS.VEHICLE;
    physics.addBody(this.body);
    this.bodyInWorld = true;

    this.mesh = null;
    this.setOutfit(outfit);

    this.facing = 0;
    this.grounded = false;
    this.speed = 0;
    this.running = false;
    this.pose = 'auto'; // 'auto' | 'sit' | 'lie' | 'ride' | 'drive' | 'stand' | 'hidden'
    this.phone = false;
    this.heldKind = null;
    this.luggage = false; // bagaglio a mano nella mano sinistra
    this.luggageMesh = null;
    this.rideSteer = 0; // sterzo dell'auto guidata (posa 'drive'): le mani seguono il volante
    this.rideStyle = null; // 'stand' (monopattino) | 'quad' | null
    this.kickPhase = null; // monopattino a spinta: fase della spinta con il piede (null = non spinge)
    this.signal = 0; // bici e monopattino: −1 braccio sinistro teso, 1 destro (svolta)
    this.poseState = null; // stato dell'animatore imposto da una scena (es. 'stow' sul treno, 'stoop' sulla valigia)
    this.stoop = null; // posa 'stoop': altezza del bacino, piedi e busto (storage.js)
    this.luggageAway = false; // la valigia è aperta a terra: non si disegna in mano
    this.phoneFront = false; // prima persona al volante: il telefono si tiene davanti al petto
    this.prevVy = 0;
    this.onLand = null; // callback(velocitàImpatto)
    this.ray = new CANNON.RaycastResult();
    this._from = new CANNON.Vec3();
    this._to = new CANNON.Vec3();
    this.posePosition = null; // posizione forzata quando seduto/sdraiato/in sella
  }

  /** Divisa da lavoro sopra i vestiti ('mechanic') oppure null per tornare ai propri abiti. */
  setUniform(uniform) {
    if (this.uniform === uniform) return;
    this.uniform = uniform;
    this.setOutfit(this.outfit);
  }

  setOutfit(outfit) {
    this.outfit = outfit;
    const look = lookFromOutfit(this.character, outfit, this.uniform || null);
    const old = this.mesh;
    this.mesh = makePerson(look);
    this.mesh.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
    this.animator = new HumanAnimator(this.mesh);
    this.scene.add(this.mesh);
    if (old) {
      this.mesh.position.copy(old.position);
      this.mesh.rotation.copy(old.rotation);
      this.scene.remove(old);
      disposeObject3D(old);
    }
    const held = this.heldKind;
    this.heldKind = null;
    this.heldMesh = null; // era nel vecchio modello (già liberato)
    this.held = null;
    this.setHeld(held);
    const bag = this.luggage;
    this.luggage = false;
    this.luggageMesh = null;
    const down = this.luggageDown;
    this.luggageDown = false;
    this.setLuggage(bag);
    this.parkLuggage(down);
    const helmet = this.helmetId;
    this.helmetId = null;
    this.showHelmet(helmet);
  }

  /** Casco in testa (id da HELMETS) oppure null per toglierlo. Il guscio copre i capelli. */
  showHelmet(id) {
    if ((this.helmetId || null) === (id || null)) return;
    const head = this.mesh.userData.head;
    const old = head.getObjectByName('helmet');
    if (old) { head.remove(old); disposeObject3D(old); }
    this.helmetId = id || null;
    const h = id ? HELMETS[id] || (id === 'casco_gara' ? RACE_HELMET : null) : null; // casco_gara: Autodromo
    if (h) head.add(makeHelmet(h.type, h.color, h.accent));
  }

  /**
   * Oggetto in mano: 'phone' ha la precedenza sull'oggetto equipaggiato e durante un pasto resta il cibo (setMeal).
   * Tutto va nella mano destra (principale); in sella il telefono passa alla sinistra, perché la destra resta
   * sull'acceleratore. I cibi da due mani mettono il contenitore nella sinistra.
   */
  setHeld(kind) {
    if (this.mealKind && kind !== 'phone') kind = this.mealKind;
    else if (this.forcedHeld !== undefined) kind = this.forcedHeld; // portafoglio aperto: ciò che ne esce (o niente)
    const ride = kind === 'phone' && this.pose === 'ride';
    if (this.heldKind === kind && !!this.heldRide === ride) return;
    // Solo l'oggetto impugnato: la valigia nella mano sinistra resta dov'è
    releaseHeld(this.held, this.animator);
    this.held = null;
    this.heldMesh = null;
    const u = this.mesh.userData;
    for (const hold of [u.holdL, u.holdR]) {
      for (const c of hold.children.slice()) {
        if (c === this.luggageMesh || c.userData.keep) continue;
        hold.remove(c);
        disposeObject3D(c);
      }
    }
    this.heldKind = kind;
    this.heldRide = ride;
    if (kind) {
      this.held = holdItem(this.mesh, this.animator, kind, ride, true);
      this.heldMesh = this.held.mesh;
    }
  }

  /** Pasto in corso (meal.js): 'hf:<id>' tiene il cibo in mano finché non si chiude con null. */
  setMeal(kind) {
    this.mealKind = kind;
    if (kind) this.setHeld(kind);
  }

  /** Regia del cibo che hai in mano (userData.eat di handfood.js) oppure null. */
  get heldRig() { return this.held ? this.held.rig : null; }

  updateHeld(equippedId) {
    // La sigaretta accesa e il cacciavite nella serratura restano in mano fino alla fine del gesto (che richiama updateHeld)
    if (this.workState === 'smoke' || this.workState === 'tinker') return;
    let kind = this.phone ? 'phone' : (equippedId && ITEMS[equippedId] && ITEMS[equippedId].hold) || null;
    if (kind === 'cash') kind = this.cashInHand > 0 ? `cash:${this.cashInHand}` : null; // contanti presi dal portafoglio (wallet.js)
    this.setHeld(kind);
  }

  /** Bagaglio a mano nella mano sinistra (si vede a piedi; seduti, in auto o in sella resta accanto/nel bagagliaio):
   *  la destra resta libera per telefono, cibo e oggetti. */
  setLuggage(on) {
    on = !!on;
    if (this.luggage === on && (!on || this.luggageMesh)) return;
    this.luggage = on;
    this.luggageDown = false;
    this.animator.grasp.R = null;
    if (this.luggageMesh) { this.luggageMesh.removeFromParent(); disposeObject3D(this.luggageMesh); this.luggageMesh = null; }
    if (on) {
      this.luggageMesh = makeHeldItem('suitcase');
      placeLuggage(this.mesh, this.animator, this.luggageMesh, false);
    }
  }

  /** Posa la valigia a terra accanto al piede sinistro (servono due mani per mangiare) o la riprende in mano. */
  parkLuggage(down) {
    down = !!(down && this.luggageMesh);
    if (!!this.luggageDown === down) return;
    this.luggageDown = down;
    if (this.luggageMesh) placeLuggage(this.mesh, this.animator, this.luggageMesh, down);
  }

  setPosition(x, y, z, facing = 0) {
    this.body.position.set(x, y + PLAYER_RADIUS + 0.05, z);
    this.body.previousPosition.copy(this.body.position);
    this.body.interpolatedPosition.copy(this.body.position);
    this.body.velocity.set(0, 0, 0);
    this.facing = facing;
    this.prevVy = 0;
    this.syncMesh();
  }

  /** Toglie o rimette il corpo fisico (es. alla guida di un veicolo). */
  setPhysicsEnabled(on) {
    if (on && !this.bodyInWorld) { this.physics.addBody(this.body); this.bodyInWorld = true; }
    if (!on && this.bodyInWorld) { this.physics.removeBody(this.body); this.bodyInWorld = false; }
  }

  get feet() {
    if (this.posePosition) return this.posePosition.clone();
    const p = this.body.interpolatedPosition;
    return new THREE.Vector3(p.x, p.y - PLAYER_RADIUS, p.z);
  }

  /**
   * Movimento a piedi. canRun dipende dalla stamina.
   * @returns {boolean} true se sta correndo
   */
  update(dt, input, camYaw, canRun) {
    if (this.pose !== 'auto') {
      this.body.velocity.set(0, 0, 0);
      this.running = false;
      this.speed = 0;
      return false;
    }
    const p = this.body.position;
    this._from.set(p.x, p.y, p.z);
    this._to.set(p.x, p.y - PLAYER_RADIUS - 0.22, p.z);
    this.ray.reset();
    this.physics.raycastClosest(this._from, this._to, { collisionFilterMask: GROUPS.WORLD | GROUPS.VEHICLE, skipBackfaces: true }, this.ray);
    const wasGrounded = this.grounded;
    this.grounded = this.ray.hasHit;
    if (!wasGrounded && this.grounded && this.onLand) this.onLand(-this.prevVy);
    this.prevVy = this.body.velocity.y;

    const f = (input.down('KeyW', 'ArrowUp') ? 1 : 0) - (input.down('KeyS', 'ArrowDown') ? 1 : 0);
    const s = (input.down('KeyD', 'ArrowRight') ? 1 : 0) - (input.down('KeyA', 'ArrowLeft') ? 1 : 0);
    const wantsRun = input.down('ShiftLeft', 'ShiftRight');
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
    const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    let dx = fx * f + rx * s;
    let dz = fz * f + rz * s;
    const len = Math.hypot(dx, dz);
    const moving = len > 0.001;
    this.running = moving && wantsRun && canRun && !this.phone && !this.mealPace;
    const agility = 0.88 + (this.stats.riflessi / 100) * 0.25;
    const maxSpeed = (this.running ? 6.8 : this.phone ? 1.6 : this.mealPace || 2.6) * agility; // mangiando si cammina piano
    let tx = 0, tz = 0;
    if (moving) {
      dx /= len; dz /= len;
      tx = dx * maxSpeed; tz = dz * maxSpeed;
    }
    const v = this.body.velocity;
    const k = 1 - Math.exp(-(this.grounded ? 10 : 2.2) * dt);
    v.x += (tx - v.x) * k;
    v.z += (tz - v.z) * k;
    if (input.consumePressed('Space') && this.grounded && !this.phone && !this.mealPace) {
      v.y = 5.4 + (this.stats.resistenza / 100) * 1.1;
      this.grounded = false;
    }
    if (moving) this.facing = lerpAngle(this.facing, Math.atan2(dx, dz), 1 - Math.exp(-10 * dt));
    this.speed = Math.hypot(v.x, v.z);
    return this.running;
  }

  syncMesh() {
    if (this.posePosition) {
      this.mesh.position.copy(this.posePosition);
    } else {
      const p = this.body.interpolatedPosition;
      this.mesh.position.set(p.x, p.y - PLAYER_RADIUS, p.z);
    }
    if ((this.pose === 'ride' || this.pose === 'drive') && this.rideQuat) {
      // In sella (o al volante) il corpo segue piega, impennata e rotazione del mezzo
      this.mesh.quaternion.copy(this.rideQuat);
    } else if (this.pose !== 'lie') {
      this.mesh.rotation.set(0, this.facing, 0);
    }
  }

  animate(dt) {
    this.mesh.visible = this.pose !== 'hidden' && !this.unseen; // unseen: stai guardando nella fotocamera del telefono
    // La valigia resta nella sinistra anche con la pistola in pugno; si posa solo mentre prendi la mira a due mani
    // (luggageAway: è aperta davanti a te, la disegna storage.js)
    if (this.luggageMesh) this.luggageMesh.visible = (this.pose === 'auto' || this.pose === 'stand') && !this.aiming && !this.luggageAway;
    this.syncMesh();
    let state = 'auto';
    // Seduto: al computer dell'aula del quiz (workState 'type') mani su tastiera e mouse con la cinematica inversa
    if (this.pose === 'sit') state = this.workState === 'type' ? 'type' : 'sit';
    else if (this.pose === 'lie') state = this.workState === 'under' ? 'under' : this.fallState || 'lie'; // caduta: 'tumble' | 'sprawl' | 'rise
    else if (this.pose === 'ride') state = 'ride';
    else if (this.pose === 'drive') state = 'drive';
    else if (this.poseState) state = this.poseState; // es. 'stow' (bagaglio sulla cappelliera del treno)
    else if (this.workState) state = this.workState; // 'tinker' | 'hood' | 'give'
    else if (this.aiming) state = 'aim';
    else if (this.phone) state = 'phone';
    // Con il telefono le gambe continuano a camminare, la mano destra lo tiene davanti al viso.
    // In sella il telefono passa alla sinistra: rimetti l'oggetto nella mano giusta se la posa è cambiata.
    if (this.heldKind === 'phone' && !!this.heldRide !== (this.pose === 'ride')) this.setHeld('phone');
    // animInput: lo stesso stato viene inviato agli amici in multiplayer (remoteplayers.js)
    this.animInput = {
      // poseSpeed: passi in una posa guidata (es. 'stand' mentre ti accomodi alla postazione del PC)
      speed: this.pose === 'auto' && !this.workState ? this.speed : this.pose === 'stand' ? this.poseSpeed || 0 : 0,
      grounded: this.grounded || this.pose !== 'auto',
      state, lean: this.rideLean || 0,
      pedal: this.pose === 'ride' && this.pedalPhase != null ? this.pedalPhase : null,
      // In sella: posa del mezzo ('stand' monopattino, 'quad'), spinta con il piede e braccio teso per svoltare
      rideStyle: this.pose === 'ride' ? this.rideStyle || null : null,
      kick: this.pose === 'ride' && this.kickPhase != null ? this.kickPhase : null,
      signal: this.pose === 'ride' ? this.signal || 0 : 0,
      phone: this.phone && (this.pose === 'ride' || this.pose === 'drive') ? (this.phoneFront ? 'front' : true) : false,
      steer: this.pose === 'drive' ? this.rideSteer : 0,
      luggage: !!this.luggageMesh && !this.luggageDown && !this.luggageAway && (this.pose === 'auto' || this.pose === 'stand') && !this.aiming,
      stoop: this.stoop || null, // chino sulla valigia o su un cassetto (storage.js)
      // Al volante: bersagli della cinematica inversa (Vehicle.driverPose); mira: inclinazione della camera
      drive: this.pose === 'drive' ? this.drivePose || null : null,
      aimPitch: this.aimPitch || 0,
      grip: this.heldKind === 'pistol' ? 'pistol' : isShown(this.heldKind) ? 'show' : null,
      desk: this.pose === 'sit' && this.workState === 'type' ? this.deskPose || null : null,
      // Sguardo: direzione della visuale rispetto al corpo (game.updateGaze); null = la testa segue solo la posa
      gaze: this.gaze && this.gaze.on ? this.gaze : null,
      // Caduta (game.updateKnockdown): a pancia in giù e avanzamento della rialzata
      prone: this.pose === 'lie' && !!this.fallProne,
      rise: this.fallRise || 0,
      eat: this.eat || null, // pasto in corso: { rig, i, t } (meal.js)
      offer: this.offer || 0, // braccio che porge ciò che hai in mano (wallet.js)
      offerX: this.offerX || 0, read: !!this.readPaper, // foglio letto o porto dal finestrino, seduti in auto o in sella (insurance.js)
      grips: this.pose === 'ride' || this.pose === 'drive' ? this.handGrips || null : null, // mani su volante o manubrio
    };
    this.animator.update(dt, this.animInput);
  }

  /** Imposta una posa statica (seduto/sdraiato/in sella) in una posizione precisa. */
  setPose(pose, position = null, facing = null) {
    this.pose = pose;
    // Una nuova posa chiude la caduta in corso (game.bikeCrash la riapre subito dopo la posa 'lie')
    this.fallState = null;
    this.fallRise = 0;
    this.posePosition = position ? position.clone() : null;
    if (facing !== null) this.facing = facing;
    if (pose === 'lie' && position) {
      this.mesh.rotation.set(-Math.PI / 2, 0, 0, 'YXZ');
      this.mesh.rotation.y = this.facing;
    }
  }

  dispose() {
    this.setPhysicsEnabled(false);
    this.scene.remove(this.mesh);
  }
}

export class CameraRig {
  constructor(camera, collidables) {
    this.camera = camera;
    this.collidables = collidables;
    this.yaw = 0;
    this.pitch = 0.22;
    this.targetDist = 4.8;
    this.dist = 4.8;
    this.maxDist = 10;
    this.minDist = 2.2;
    this.sensitivity = 0.0024;
    this.invertY = false;
    this.height = 1.55;
    this.firstPerson = false;
    this.allowFirstPerson = true;
    this.fpBlend = 0;
    /** { center, range }: la visuale non si gira oltre ±range attorno a center (null = libera). */
    this.yawLimit = null;
    this.raycaster = new THREE.Raycaster();
    this._target = new THREE.Vector3();
    this._dir = new THREE.Vector3();
  }

  /**
   * @param {number} eyeHeight altezza degli occhi del personaggio (per la prima persona)
   */
  update(dt, mouse, focus, eyeHeight = 1.62) {
    this.yaw -= mouse.dx * this.sensitivity;
    // Visuale limitata attorno a una direzione (seduti al PC: si guarda lo schermo e un po' ai lati)
    if (this.yawLimit) {
      let d = (this.yaw - this.yawLimit.center) % (Math.PI * 2);
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      const r = this.yawLimit.range;
      if (d > r) this.yaw -= d - r;
      else if (d < -r) this.yaw -= d + r;
    }
    this.pitch += mouse.dy * this.sensitivity * (this.invertY ? -1 : 1);

    // Rotellina: avanti fino in fondo = prima persona, indietro = torna in terza persona
    if (mouse.wheel < 0 && this.targetDist <= this.minDist + 0.01 && this.allowFirstPerson) this.firstPerson = true;
    else if (mouse.wheel > 0 && this.firstPerson) { this.firstPerson = false; this.targetDist = this.minDist; this.dist = 0.4; }
    else if (!this.firstPerson) this.targetDist = THREE.MathUtils.clamp(this.targetDist + mouse.wheel * 0.6, this.minDist, this.maxDist);
    if (!this.allowFirstPerson) this.firstPerson = false;

    this.pitch = THREE.MathUtils.clamp(this.pitch, this.firstPerson ? -1.3 : -0.45, this.firstPerson ? 1.3 : 1.15);
    const cp = Math.cos(this.pitch);
    this._dir.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp).normalize();

    // Transizione fluida tra le due viste
    this.fpBlend = this.fpBlend ?? 0;
    this.fpBlend += ((this.firstPerson ? 1 : 0) - this.fpBlend) * (1 - Math.exp(-10 * dt));
    if (this.fpBlend > 0.02) {
      const eye = this._target.set(focus.x, focus.y + eyeHeight, focus.z);
      const third = Math.max(0.0, (1 - this.fpBlend) * this.minDist);
      this.camera.position.copy(eye).addScaledVector(this._dir, third + 0.02);
      this._look = this._look || new THREE.Vector3();
      this._look.copy(eye).addScaledVector(this._dir, -10);
      this.camera.lookAt(this._look);
      this.dist = third;
      return;
    }

    this._target.set(focus.x, focus.y + this.height, focus.z);
    // Mira (tasto destro con la pistola): camera ravvicinata sopra la spalla destra
    this.aimBlend = this.aimBlend ?? 0;
    this.aimBlend += ((this.aim ? 1 : 0) - this.aimBlend) * (1 - Math.exp(-14 * dt));
    if (this.aimBlend > 0.01) {
      const k = this.aimBlend;
      this._target.x += Math.cos(this.yaw) * 0.55 * k;
      this._target.z -= Math.sin(this.yaw) * 0.55 * k;
      this._target.y += 0.12 * k;
    }

    let wanted = this.targetDist + (1.5 - this.targetDist) * this.aimBlend;
    this.raycaster.set(this._target, this._dir);
    this.raycaster.far = wanted + 0.3;
    const hits = this.raycaster.intersectObjects(this.collidables, false);
    if (hits.length) wanted = Math.min(wanted, Math.max(0.7, hits[0].distance - 0.35));

    // Avvicinamento rapido (niente compenetrazioni), allontanamento lento (niente tremolii)
    const rate = wanted < this.dist ? 22 : 3.5;
    this.dist += (wanted - this.dist) * (1 - Math.exp(-rate * dt));
    if (this.dist > wanted) this.dist = Math.max(wanted, this.dist - 40 * dt);
    this.camera.position.copy(this._target).addScaledVector(this._dir, this.dist);
    if (this.camera.position.y < 0.35) this.camera.position.y = 0.35;
    this.camera.lookAt(this._target);
  }
}
