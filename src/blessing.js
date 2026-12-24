// Benedizione pasquale della casa. Dalla Domenica delle Palme al Lunedì dell'Angelo (dalle 9 alle 19) il parroco
// passa per le case della parrocchia: se sei vicino a casa suona il campanello e arriva l'avviso sul telefono;
// se sei dentro suona il campanello. Se acconsenti entra, recita la preghiera di benedizione (testo completo a
// schermo + voce maschile), asperge le stanze con l'acqua santa e lascia un ramoscello d'ulivo benedetto con il
// crocifisso sulla parete. +5 Aura esatta, una sola volta l'anno; se rifiuti ripassa il giorno dopo.
import * as THREE from 'three';
import { makePerson, HumanAnimator } from './characters.js';
import { easterDate } from './calendar.js';
import { audio } from './audio.js';
import { fadeTo } from './ui.js';
import { PENALTIES } from './items.js';
import { SceneBase } from './sportscenes.js';
import { addBlessingSigns } from './interiors.js';
import { localFirstName } from './names.js';
import { SIDEWALK_H } from './world.js';

/** Preghiera di benedizione della casa (voce maschile del parroco). */
export const BLESSING_PRAYER = {
  title: 'Benedizione della casa',
  voice: 'm',
  quiet: true,
  lines: [
    'Pace a questa casa e a quanti vi abitano.',
    'Nel nome del Padre e del Figlio e dello Spirito Santo.',
    'Signore Gesù Cristo, che sei entrato nella casa di Zaccheo',
    'portando la salvezza e la gioia,',
    'visita con la tua presenza questa casa nel tempo della Pasqua.',
    'Benedici chi vi abita, chi vi entra e chi vi lavora:',
    'custodiscili nella pace, nella salute e nella concordia.',
    'Allontana da queste mura ogni male e ogni divisione,',
    'e rendi questa casa accogliente verso i poveri e chi soffre.',
    'Quest\'acqua benedetta ci ricordi il nostro Battesimo',
    'e Cristo, nostro Salvatore, morto e risorto.',
    'La benedizione di Dio onnipotente, Padre, Figlio e Spirito Santo,',
    'discenda su questa casa e vi rimanga sempre.',
    'Amen.',
  ],
};

/** Giorni dalla Pasqua dell'anno della data (negativo = prima di Pasqua). */
function daysFromEaster(date) {
  const e = easterDate(date.getFullYear());
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((d - e) / 86400000);
}

/** Abiti e oggetti del parroco: talare nera, collarino, stola bianca pasquale, aspersorio e secchiello. */
function makePriest() {
  const p = makePerson({ sex: 'm', shirt: 0x141518, pants: 0x141518, shoes: 0x0e0e10, sleeves: 'long', hair: 0x8a8580, hairStyle: 'short', height: 1.74, skin: 0xe7bc98, glasses: Math.random() < 0.5 });
  const u = p.userData;
  const black = new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.85, side: THREE.DoubleSide });
  const white = new THREE.MeshStandardMaterial({ color: 0xf6f2e6, roughness: 0.7 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd6a73a, metalness: 0.85, roughness: 0.3 });
  const silver = new THREE.MeshStandardMaterial({ color: 0xd7dbe0, metalness: 0.95, roughness: 0.22 });
  // Talare: gonna lunga fino alle caviglie (segue il bacino)
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.31, 0.88, 20, 1, true), black);
  skirt.scale.z = 0.78;
  skirt.position.y = -0.4;
  skirt.castShadow = true;
  u.hips.add(skirt);
  // Collarino bianco
  const tab = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.022, 0.01), white);
  tab.position.set(0, 0.468, 0.062);
  u.spine.add(tab);
  // Stola bianca con croci dorate
  for (const s of [-1, 1]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.62, 0.012), white);
    band.position.set(s * 0.065, 0.13, 0.112);
    band.rotation.z = s * 0.07;
    u.spine.add(band);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.06, 0.004), gold);
    crossV.position.set(s * 0.07, -0.1, 0.12);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.012, 0.004), gold);
    crossH.position.set(s * 0.07, -0.09, 0.12);
    u.spine.add(crossV, crossH);
    const fringe = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.03, 0.014), gold);
    fringe.position.set(s * 0.075, -0.17, 0.112);
    u.spine.add(fringe);
  }
  // Aspersorio (manico e sfera forata) nella mano destra
  const asp = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.24, 8), silver);
  handle.position.y = 0.1;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 10), silver);
  ball.position.y = 0.245;
  asp.add(handle, ball);
  const tip = new THREE.Object3D();
  tip.position.y = 0.26;
  asp.add(tip);
  u.holdMain.add(asp);
  // Secchiello dell'acqua santa nella mano sinistra
  const bucket = new THREE.Group();
  const pail = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.11, 16), silver);
  pail.position.y = -0.13;
  const water = new THREE.Mesh(new THREE.CircleGeometry(0.055, 16), new THREE.MeshStandardMaterial({ color: 0xbfe0ff, roughness: 0.05, metalness: 0.1 }));
  water.rotation.x = -Math.PI / 2;
  water.position.y = -0.08;
  const bail = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.005, 6, 18, Math.PI), silver);
  bail.position.y = -0.08;
  bucket.add(pail, water, bail);
  u.handR.add(bucket);
  p.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return { p, tip };
}

/** Texture rotonda per le gocce d'acqua santa. */
let dropTex = null;
function dropTexture() {
  if (dropTex) return dropTex;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(16, 16, 1, 16, 16, 15);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.4, 'rgba(210,235,255,0.85)');
  gr.addColorStop(1, 'rgba(180,215,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 32, 32);
  dropTex = new THREE.CanvasTexture(c);
  dropTex.colorSpace = THREE.SRGBColorSpace;
  dropTex.userData.sharedAsset = true;
  return dropTex;
}

/* =====================================================================
   Scena in casa: il parroco entra, benedice, asperge e saluta
   ===================================================================== */
class BlessingScene extends SceneBase {
  constructor(game, interior, { priestName, year }) {
    super(game, interior);
    this.year = year;
    this.priestName = priestName;
    const { d } = interior.size;
    this.door = { x: 0, z: d / 2 - 0.7 };
    this.stop = { x: 0.45, z: 1.15 };
    this.me = { x: 0.45, z: -0.75 };
    // Il giocatore resta fermo davanti al parroco (senza fisica)
    game.player.setPhysicsEnabled(false);
    game.player.setPose('stand', this.W(this.me.x, 0, this.me.z), 0);
    game.player.workState = null;
    const pr = makePriest();
    this.tip = pr.tip;
    pr.p.position.copy(this.W(this.door.x, 0, this.door.z));
    pr.p.rotation.y = Math.PI;
    game.scene.add(pr.p);
    this.priest = { p: pr.p, anim: new HumanAnimator(pr.p), speed: 0, state: 'auto' };
    this.animators.push(this.priest);
    this.phase = 'enter';
    this.phaseT = 0;
    this.flick = 0;
    this.sprinkleT = 3;
    this.dirs = [Math.PI, Math.PI + 0.9, Math.PI - 0.9, -Math.PI / 2, Math.PI / 2, Math.PI];
    this.dirIndex = 0;
    this.wantYaw = Math.PI;
    // Gocce: pool di particelle con trasparenza per vertice (una draw call)
    this.N = 220;
    this.drops = Array.from({ length: this.N }, () => ({ life: 0, x: 0, y: -9, z: 0, vx: 0, vy: 0, vz: 0 }));
    this.dPos = new Float32Array(this.N * 3);
    this.dCol = new Float32Array(this.N * 4);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.dPos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.dCol, 4));
    this.dropGeo = geo;
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.045, map: dropTexture(), vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true }));
    pts.frustumCulled = false;
    this.root.add(pts);
    this.setCamera(this.W(2.35, 1.72, 0.15), this.W(0.25, 1.2, 0.3), true);
  }

  /** Aspersione: un ventaglio di gocce dall'aspersorio nella direzione in cui guarda il parroco. */
  sprinkle() {
    this.flick = 0.45;
    audio.sprinkle();
    const tip = new THREE.Vector3();
    this.tip.getWorldPosition(tip);
    this.root.worldToLocal(tip);
    const yaw = this.priest.p.rotation.y;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    let n = 0;
    for (const dr of this.drops) {
      if (dr.life > 0) continue;
      const side = (Math.random() - 0.5) * 1.6;
      const sp = 2 + Math.random() * 1.8;
      dr.x = tip.x; dr.y = tip.y + 0.15; dr.z = tip.z;
      dr.vx = fx * sp + -fz * side;
      dr.vz = fz * sp + fx * side;
      dr.vy = 1 + Math.random() * 1.6;
      dr.life = 1.4;
      if (++n >= 34) break;
    }
  }

  update(dt) {
    super.update(dt);
    const g = this.game;
    this.phaseT += dt;
    const pr = this.priest;
    const walk = (from, to, dur) => {
      const k = Math.min(1, this.phaseT / dur);
      pr.p.position.copy(this.W(from.x + (to.x - from.x) * k, 0, from.z + (to.z - from.z) * k));
      pr.speed = k < 1 ? 1.15 : 0;
      pr.p.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
      return k >= 1;
    };
    if (this.phase === 'enter') {
      if (walk(this.door, this.stop, 2.4)) { this.phase = 'greet'; this.phaseT = 0; pr.state = 'give'; g.toast(`${this.priestName}: «Pace a questa casa!»`, 2600); }
    } else if (this.phase === 'greet') {
      pr.p.rotation.y += (Math.PI - pr.p.rotation.y) * Math.min(1, dt * 5);
      if (this.phaseT > 1.6) { pr.state = 'auto'; this.phase = 'pray'; this.phaseT = 0; this.startPrayer(); }
    } else if (this.phase === 'pray') {
      // Durante la preghiera il parroco si volta verso le stanze e asperge
      this.sprinkleT -= dt;
      if (this.sprinkleT <= 0) {
        this.sprinkleT = 2.8;
        this.wantYaw = this.dirs[this.dirIndex++ % this.dirs.length];
        this.pendingSprinkle = 0.55;
      }
      if (this.pendingSprinkle > 0) {
        this.pendingSprinkle -= dt;
        if (this.pendingSprinkle <= 0) this.sprinkle();
      }
      pr.p.rotation.y += (this.wantYaw - pr.p.rotation.y) * Math.min(1, dt * 3);
    } else if (this.phase === 'thanks') {
      pr.p.rotation.y += (Math.PI - pr.p.rotation.y) * Math.min(1, dt * 4);
      if (this.phaseT > 2.6) { this.phase = 'leave'; this.phaseT = 0; pr.state = 'auto'; }
    } else if (this.phase === 'leave') {
      if (walk(this.stop, this.door, 2.2)) { this.phase = 'gone'; this.finish(this.result); }
    }
    // Colpo di polso con l'aspersorio
    if (this.flick > 0) {
      this.flick -= dt;
      const k = Math.sin((1 - this.flick / 0.45) * Math.PI);
      const u = pr.p.userData;
      u.armL.rotation.x = -0.9 - k * 1.1; // braccio destro (lato −X)
      u.foreArmL.rotation.x = -0.6 + k * 0.5;
    }
    // Gocce: volo balistico, poi un piccolo luccichio a terra
    for (let i = 0; i < this.N; i++) {
      const dr = this.drops[i];
      if (dr.life > 0) {
        dr.life -= dt;
        if (dr.y > 0.02) {
          dr.vy -= 9.8 * dt;
          dr.x += dr.vx * dt; dr.y += dr.vy * dt; dr.z += dr.vz * dt;
          if (dr.y < 0.02) { dr.y = 0.02; dr.life = Math.min(dr.life, 0.35); }
        }
      }
      this.dPos[i * 3] = dr.x; this.dPos[i * 3 + 1] = dr.life > 0 ? dr.y : -50; this.dPos[i * 3 + 2] = dr.z;
      const a = dr.life > 0 ? Math.min(1, dr.life * 2.5) * 0.9 : 0;
      this.dCol[i * 4] = 0.85; this.dCol[i * 4 + 1] = 0.94; this.dCol[i * 4 + 2] = 1; this.dCol[i * 4 + 3] = a;
    }
    this.dropGeo.attributes.position.needsUpdate = true;
    this.dropGeo.attributes.color.needsUpdate = true;
    // Camera: inquadratura di tre quarti, leggermente mobile
    const t = this.t;
    this.setCamera(this.W(2.35 + Math.sin(t * 0.12) * 0.25, 1.7, 0.15 + Math.sin(t * 0.09) * 0.35), this.W(0.25, 1.22, 0.3));
  }

  async startPrayer() {
    const g = this.game;
    const ok = await g.prayers.recite([BLESSING_PRAYER], { heading: `Benedizione pasquale · ${this.year}`, low: true });
    if (this.done) return;
    this.result = ok;
    this.phase = 'thanks';
    this.phaseT = 0;
    this.priest.state = 'give';
    if (ok) {
      this.wantYaw = Math.PI;
      this.sprinkle();
      g.toast(`${this.priestName}: «Buona Pasqua! Che il Signore Risorto custodisca questa casa.»`, 3200);
    } else {
      g.toast(`${this.priestName}: «Va bene, ripasserò un'altra volta. Buona Pasqua!»`, 3000);
    }
  }
}

/* =====================================================================
   Servizio: finestra pasquale, campanello, parroco alla porta, scena e ricompensa
   ===================================================================== */
export class BlessingService {
  constructor(game) {
    this.game = game;
    this.checkT = 2;
    this.outdoor = null; // parroco davanti alla porta di casa
    this.scene = null;
    this.rangInside = false;
    this.priestName = `Don ${localFirstName('m')}`;
  }

  /** Dalla Domenica delle Palme al Lunedì dell'Angelo, dalle 9 alle 19. */
  inWindow() {
    const g = this.game;
    const diff = daysFromEaster(g.today());
    return diff >= -7 && diff <= 1 && g.hour >= 9 && g.hour < 19;
  }

  year() { return this.game.today().getFullYear(); }

  homeDoor() {
    return this.game.world.doors.find((d) => d.type === 'home') || null;
  }

  available() {
    const g = this.game;
    const st = g.state;
    return !!this.homeDoor() && !g.abroad && this.inWindow() && st.blessing.year !== this.year() && st.blessing.declinedDay !== g.day;
  }

  update(dt) {
    const g = this.game;
    if (this.scene) { this.scene.update(dt); return; }
    if (this.outdoor) {
      this.outdoor.anim.update(dt, { speed: 0, state: 'auto', look: Math.sin(g.elapsed * 0.6) * 0.3 });
    }
    this.checkT -= dt;
    if (this.checkT > 0) return;
    this.checkT = 1.2;
    if (g.transitioning || g.paradise || g.inferno || g.disposed) return;
    if (!this.available()) { this.removeOutdoor(); this.rangInside = false; return; }
    const st = g.state;
    const door = this.homeDoor();
    // Avviso della parrocchia sul telefono, una volta al giorno durante la settimana
    if (st.blessing.noticeDay !== g.day) {
      st.blessing.noticeDay = g.day;
      g.notify('Parrocchia', `Settimana di Pasqua: ${this.priestName} passa per la benedizione delle case (9:00-19:00). Fatti trovare a casa!`);
    }
    if (g.interior) {
      this.removeOutdoor();
      if (g.currentDoor === door && !this.rangInside && g.blockingUis() === 0 && !g.drinking && !g.action) {
        this.rangInside = true;
        this.ringInside();
      }
      return;
    }
    this.rangInside = false;
    const ex = g.world.doorExitSpot(door);
    const f = g.player.feet;
    const dist = Math.hypot(f.x - ex.x, f.z - ex.z);
    if (dist < 45 && !this.outdoor) {
      this.spawnOutdoor(door, ex);
      audio.doorbell();
      g.notify('Parrocchia', `${this.priestName} è davanti alla porta di casa tua per la benedizione pasquale.`);
    } else if (dist > 95) this.removeOutdoor();
  }

  /** Il parroco aspetta davanti alla porta di casa: [E] per parlargli. */
  spawnOutdoor(door, ex) {
    const g = this.game;
    const pr = makePriest();
    const x = ex.x + 0.9, z = ex.z;
    pr.p.position.set(x, SIDEWALK_H, z);
    pr.p.rotation.y = ex.facing + Math.PI;
    g.scene.add(pr.p);
    this.outdoor = { p: pr.p, anim: new HumanAnimator(pr.p), spot: { kind: 'priest', x, z, r: 2.4, label: `parlare con ${this.priestName} (benedizione pasquale)`, act: () => this.askAtDoor() } };
    g.world.spots.push(this.outdoor.spot);
  }

  removeOutdoor() {
    if (!this.outdoor) return;
    const g = this.game;
    g.scene.remove(this.outdoor.p);
    const i = g.world.spots.indexOf(this.outdoor.spot);
    if (i >= 0) g.world.spots.splice(i, 1);
    this.outdoor.p.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); } });
    this.outdoor = null;
  }

  ask(text, onYes) {
    const g = this.game;
    g.dialogs.show({
      title: '✝ Benedizione pasquale della casa',
      subtitle: text,
      body: `<div class="dlg-buttons"><button class="btn-solid" data-act="yes">Sì, entri pure</button><button class="btn-ghost" data-act="no">No, grazie</button></div>`,
      handlers: {
        yes: () => { g.dialogs.close(); onYes(); },
        no: () => { g.dialogs.close(); this.decline(); },
      },
    });
  }

  askAtDoor() {
    const g = this.game;
    audio.voice(false, 8);
    this.ask(`${this.priestName}: «Buongiorno! Sono il parroco. In questi giorni di Pasqua passo a benedire le case della parrocchia. Posso entrare a benedire la tua casa?»`, async () => {
      const door = this.homeDoor();
      this.removeOutdoor();
      await g.enterBuilding(door);
      if (g.interior && g.currentDoor === door) this.start();
    });
  }

  ringInside() {
    audio.doorbell();
    setTimeout(() => {
      if (this.game.disposed || this.scene || !this.game.interior) return;
      this.ask(`Din-don! Suonano alla porta: è ${this.priestName}, il parroco, per la benedizione pasquale della casa. Lo fai entrare?`, () => this.start());
    }, 1300);
  }

  decline() {
    const g = this.game;
    g.state.blessing.declinedDay = g.day;
    g.toast(`${this.priestName}: «Nessun problema, ripasso domani se Dio vuole. Buona Pasqua!»`, 3000);
    this.removeOutdoor();
  }

  /** Avvia la scena in casa (il giocatore è già nell'interno della casa principale). */
  async start() {
    const g = this.game;
    if (this.scene || !g.interior) return;
    g.openUi('scene');
    g.hud.hidePrompt();
    await fadeTo(1, 0.3, '#000');
    if (g.disposed || !g.interior) { g.closeUi('scene'); return; }
    audio.door();
    const scene = new BlessingScene(g, g.interior, { priestName: this.priestName, year: this.year() });
    this.scene = scene;
    await fadeTo(0, 0.4);
    const ok = await scene.play();
    if (g.disposed) return;
    await fadeTo(1, 0.35, '#000');
    scene.dispose();
    this.scene = null;
    if (ok) {
      const st = g.state;
      st.blessing.year = this.year();
      st.blessing.count++;
      st.changeAura(PENALTIES.blessingAura, 'Benedizione pasquale della casa', true);
      st.changeHappiness(5, 'La casa è stata benedetta');
      st.stats.prayers++;
      if (g.interior) addBlessingSigns(g.interior, g.interior.size, g.interior.ctx.familyId);
      audio.churchBells(1);
    } else if (ok === false) {
      g.state.blessing.declinedDay = g.day;
    }
    // Rimette il giocatore in piedi con la fisica
    const p = g.player;
    p.setPose('auto');
    p.setPhysicsEnabled(true);
    const pos = g.interior ? g.interior.toWorld(0.45, 0, -0.75) : null;
    if (pos) p.setPosition(pos.x, 0.05, pos.z, Math.PI);
    g.cameraOverride = null;
    g.rig.yaw = 0;
    g.rig.pitch = 0.3;
    await fadeTo(0, 0.45);
    g.closeUi('scene');
    if (ok) g.toast(`La casa è benedetta! Ramoscello d'ulivo e crocifisso sulla parete · +${PENALTIES.blessingAura} Aura`, 4200);
    g.autosaver.saveNow();
  }

  dispose() {
    if (this.scene) { this.scene.abort(); this.scene.dispose(); this.scene = null; }
    this.removeOutdoor();
  }
}
