// Aura a 0: 30 secondi tra le fiamme dell'Inferno (nessuna azione possibile), poi il salvataggio.
// - Livello Aura ≥ 2: scende il Santo/la Santa dell'ultimo livello raggiunto, con un invito alla fede e alle
//   buone azioni; si riparte dall'ultimo livello con l'Aura iniziale del livello.
// - Primo livello (0-1): scende Gesù Cristo con un brano del Vangelo (ogni volta diverso), testo a schermo e
//   voce maschile (sintesi vocale del browser, con lettura a tempo se non disponibile).
// Effetti solo emissivi/additivi (nessuna luce aggiunta a runtime), camera guidata con game.cameraOverride.
import * as THREE from 'three';
import { makePerson, HumanAnimator } from './characters.js';
import { saintForLevel } from './saints.js';
import { audio } from './audio.js';
import { fadeTo, disposeObject3D } from './ui.js';
import { tr } from './i18n.js';

export const INFERNO_SECONDS = 30;
/** Aura con cui si riparte: 50% al primo livello (come all'inizio del gioco), 20% dagli altri (inizio barra). */
export function levelStartAura(level) {
  return level <= 0 ? 50 : 20;
}

/** Brani del Vangelo pronunciati da Gesù (i 10 richiesti più altri, a rotazione). */
export const GOSPEL = [
  { ref: 'Giovanni 11,25', text: 'Io sono la risurrezione e la vita; chi crede in me, anche se muore, vivrà.' },
  { ref: 'Matteo 7,7', text: 'Chiedete e vi sarà dato; cercate e troverete; bussate e vi sarà aperto.' },
  { ref: 'Matteo 11,28', text: 'Venite a me, voi tutti che siete stanchi e oppressi, e io vi darò ristoro.' },
  { ref: 'Giovanni 14,27', text: 'Vi lascio la pace, vi do la mia pace. Non sia turbato il vostro cuore e non abbiate timore.' },
  { ref: 'Giovanni 8,12', text: 'Io sono la luce del mondo; chi segue me non camminerà nelle tenebre, ma avrà la luce della vita.' },
  { ref: 'Giovanni 13,34', text: 'Vi do un comandamento nuovo: che vi amiate gli uni gli altri. Come io ho amato voi, così amatevi anche voi gli uni gli altri.' },
  { ref: 'Luca 6,37', text: 'Non giudicate e non sarete giudicati; non condannate e non sarete condannati; perdonate e sarete perdonati.' },
  { ref: 'Marco 9,23', text: 'Tutto è possibile per chi crede.' },
  { ref: 'Matteo 17,20', text: 'Se avrete fede pari a un granello di senape, direte a questo monte: «Spostati da qui a là», ed esso si sposterà, e nulla vi sarà impossibile.' },
  { ref: 'Matteo 6,34', text: 'Non preoccupatevi dunque del domani, perché il domani si preoccuperà di se stesso. A ciascun giorno basta la sua pena.' },
  { ref: 'Giovanni 3,16', text: 'Dio infatti ha tanto amato il mondo da dare il Figlio unigenito, perché chiunque crede in lui non vada perduto, ma abbia la vita eterna.' },
  { ref: 'Luca 15,7', text: 'Ci sarà più gioia in cielo per un solo peccatore che si converte, che per novantanove giusti i quali non hanno bisogno di conversione.' },
  { ref: 'Matteo 5,9', text: 'Beati gli operatori di pace, perché saranno chiamati figli di Dio.' },
  { ref: 'Matteo 28,20', text: 'Ecco, io sono con voi tutti i giorni, fino alla fine del mondo.' },
  { ref: 'Luca 23,43', text: 'In verità io ti dico: oggi con me sarai nel paradiso.' },
  { ref: 'Giovanni 15,12', text: 'Questo è il mio comandamento: che vi amiate gli uni gli altri come io ho amato voi.' },
];

const JESUS_OPEN = [
  'Figlio mio, alzati: non sei mai stato solo.',
  'Ti ho cercato tra le fiamme, come il pastore cerca la pecora perduta.',
  'Non temere: il mio amore è più forte di ogni tuo errore.',
  'Ho sentito il tuo cuore chiamarmi, anche se non avevi parole.',
  'Prendi la mia mano: il fuoco non ha più potere su di te.',
];
const JESUS_CLOSE = [
  'Torna nel mondo e fa\' il bene: la luce è ancora tua.',
  'Va\' e d\'ora in poi non peccare più: io cammino con te.',
  'Perdona, aiuta chi soffre, prega ogni giorno: così resterai nella luce.',
  'Ricomincia con un piccolo gesto di bontà: è da lì che nasce il Paradiso.',
  'Ama il tuo prossimo come te stesso, e la tua strada sarà piena di pace.',
];

/** Texture di una fiamma (gradiente a goccia), condivisa dalle sprite dell'Inferno. */
function flameTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 92, 4, 32, 80, 60);
  gr.addColorStop(0, 'rgba(255,250,210,1)');
  gr.addColorStop(0.25, 'rgba(255,190,60,0.95)');
  gr.addColorStop(0.55, 'rgba(240,80,20,0.7)');
  gr.addColorStop(1, 'rgba(120,10,0,0)');
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(32, 4);
  g.bezierCurveTo(58, 50, 62, 90, 32, 124);
  g.bezierCurveTo(2, 90, 6, 50, 32, 4);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class InfernoScene {
  constructor(game) {
    this.game = game;
    this.t = 0;
    this.phase = 'fire';
    this.group = new THREE.Group();
    this.flames = [];
    this.embers = null;
    this.figure = null;
    this.done = false;
  }

  /** Sequenza completa: fiamme 30 s → discesa del salvatore → messaggio → ritorno. */
  async run() {
    const g = this.game;
    const st = g.state;
    if (g.dialogs.isOpen) g.dialogs.close();
    if (g.convo.isOpen) g.convo.close();
    if (g.tabMenu.isOpen) g.closeTabMenu();
    if (g.driving) g.exitVehicle();
    if (g.passenger && g.passenger.active) g.passenger.leave('silent');
    g.player.aiming = false;
    g.openUi('inferno');
    const feet = g.player.feet.clone();
    this.center = feet;
    this.facing = g.player.facing;
    g.player.setPhysicsEnabled(false);
    g.player.setPose('stand', feet, this.facing);
    g.player.workState = 'agony';
    g.rig.firstPerson = false;
    this.buildFire();
    g.scene.add(this.group);
    this.overlay = document.createElement('div');
    this.overlay.id = 'inferno-ov';
    this.overlay.innerHTML = `<div class="inf-k">${tr('Aura a zero')}</div><div class="inf-t">${tr('Sei tra le fiamme dell\'Inferno')}</div>
      <div class="inf-s">${tr('Le tue azioni ti hanno allontanato dalla luce. Non puoi fare nulla: aspetta e spera.')}</div><div class="inf-c" id="inf-c">30</div>`;
    document.body.appendChild(this.overlay);
    g.cameraOverride = (dt, cam) => this.camera(dt, cam);
    audio.hellFire(INFERNO_SECONDS);
    st.stats.infernos = (st.stats.infernos || 0) + 1;
    // Fiamme per 30 secondi (tempo reale)
    await new Promise((resolve) => { this.fireDone = resolve; });
    if (this.done) return;
    // Arriva il salvatore
    const level = st.auraLevel;
    const saint = level >= 2 ? saintForLevel(Math.min(99, level)) : null;
    this.overlay.classList.add('rescue');
    this.overlay.innerHTML = `<div class="inf-k">${tr('Una luce squarcia le fiamme')}</div><div class="inf-t">${saint ? saint.name : tr('Gesù Cristo')}</div>`;
    audio.choir(6);
    audio.stopInstrument();
    this.buildFigure(saint);
    this.phase = 'descend';
    this.descT = 0;
    await new Promise((resolve) => { this.descDone = resolve; });
    if (this.done) return;
    this.overlay.remove();
    this.overlay = null;
    // Messaggio con testo a schermo e voce (maschile per Gesù e per i Santi, femminile per le Sante)
    const msg = saint ? this.saintMessage(saint) : this.jesusMessage();
    await g.prayers.recite([msg], { heading: saint ? `${tr(saint.sex === 'f' ? 'La Santa del tuo livello' : 'Il Santo del tuo livello')} · ${tr('Livello')} ${level}` : tr('Gesù ti tende la mano') });
    if (this.done) return;
    // Ritorno: Aura iniziale del livello raggiunto
    await fadeTo(1, 0.9, '#fff');
    const start = levelStartAura(level);
    st.aura = start;
    st.auraLog.unshift({ delta: start, reason: saint ? `Salvato dalle fiamme da ${saint.name}` : 'Salvato dalle fiamme da Gesù', t: Date.now() });
    st.auraLog = st.auraLog.slice(0, 12);
    st.changeHappiness(10, 'Sei stato salvato dalle fiamme');
    this.cleanup();
    await fadeTo(0, 1.2);
    g.toast(saint
      ? `${saint.name} ti ha riportato nella luce: riparti dal Livello ${level} con ${start}% di Aura.`
      : `Gesù ti ha salvato: riparti con ${start}% di Aura. Fai il bene e resta nella luce.`, 5200);
    g.autosaver.saveNow();
  }

  jesusMessage() {
    const st = this.game.state;
    const inf = st.inferno = st.inferno || { jesus: 0, rescues: 0 };
    const i = inf.jesus || 0;
    inf.jesus = i + 1;
    inf.rescues = (inf.rescues || 0) + 1;
    const verse = GOSPEL[i % GOSPEL.length];
    const open = JESUS_OPEN[(i * 3 + Math.floor(i / GOSPEL.length)) % JESUS_OPEN.length];
    const close = JESUS_CLOSE[(i * 7 + 2) % JESUS_CLOSE.length];
    return { title: 'Gesù Cristo', voice: 'm', lines: [open, `«${verse.text}»`, `(${verse.ref})`, close] };
  }

  saintMessage(saint) {
    const st = this.game.state;
    const inf = st.inferno = st.inferno || { jesus: 0, rescues: 0 };
    inf.rescues = (inf.rescues || 0) + 1;
    const f = saint.sex === 'f';
    return {
      title: saint.name,
      voice: f ? 'f' : 'm',
      lines: [
        `Sono ${saint.name}: ${f ? 'sono scesa' : 'sono sceso'} a prenderti per mano.`,
        'Non lasciarti vincere dal buio: Dio non smette mai di cercarti.',
        saint.peace,
        'Torna alla fede e alle buone azioni: prega, perdona, aiuta chi ha bisogno.',
      ],
    };
  }

  buildFire() {
    const tex = flameTexture();
    const c = this.center;
    // Suolo rovente
    const scorchMat = new THREE.MeshBasicMaterial({ color: 0xff3a0a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const scorch = new THREE.Mesh(new THREE.CircleGeometry(4.2, 40), scorchMat);
    scorch.rotation.x = -Math.PI / 2;
    scorch.position.set(c.x, c.y + 0.03, c.z);
    this.group.add(scorch);
    this.scorch = scorch;
    // Lingue di fuoco tutt'intorno (sprite additive)
    for (let i = 0; i < 110; i++) {
      const mat = new THREE.SpriteMaterial({ map: tex, color: 0xff9a50, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const s = new THREE.Sprite(mat);
      const a = Math.random() * Math.PI * 2;
      const r = i < 24 ? 0.7 + Math.random() * 0.5 : 1.2 + Math.random() * 3.0;
      const f = { s, a, r, ph: Math.random() * 6.28, sp: 1.5 + Math.random() * 2.5, h: (i < 24 ? 1.2 : 0.9) + Math.random() * 1.5 };
      s.position.set(c.x + Math.cos(a) * r, c.y + f.h * 0.5, c.z + Math.sin(a) * r);
      s.scale.set(f.h * 0.55, f.h, 1);
      this.group.add(s);
      this.flames.push(f);
    }
    // Faville che salgono
    const n = 220;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3);
    this.emberData = [];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * 3.5;
      pos[i * 3] = c.x + Math.cos(a) * r; pos[i * 3 + 1] = c.y + Math.random() * 6; pos[i * 3 + 2] = c.z + Math.sin(a) * r;
      this.emberData.push(1 + Math.random() * 2.5);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.embers = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffb040, size: 0.09, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.group.add(this.embers);
  }

  /** Gesù (tunica bianca e manto rosso) o il Santo/la Santa (saio o manto con velo), con aureola e fascio di luce. */
  buildFigure(saint) {
    const c = this.center;
    const g = this.game;
    let look;
    if (!saint) look = { sex: 'm', skin: 0xd9a77c, hair: 0x4a2f1d, hairStyle: 'long', beard: true, shirt: 0xf4f1ea, sleeves: 'long', pants: 0xf4f1ea, shoes: 0x8a6a4a, height: 1.82 };
    else if (saint.sex === 'f') look = { sex: 'f', skin: 0xe7bc98, hair: 0x3a2618, hairStyle: 'long', shirt: 0x2b4f8e, sleeves: 'long', pants: 0xf2efe6, shoes: 0x6b4a2b, height: 1.7 };
    else look = { sex: 'm', skin: 0xd29f78, hair: 0x5a5a5a, hairStyle: 'short', beard: true, shirt: 0x6b4a2b, sleeves: 'long', pants: 0x6b4a2b, shoes: 0x3a2a1a, height: 1.78 };
    const p = makePerson(look);
    const u = p.userData;
    // Manto (Gesù: rosso; Santi: colore del saio; Sante: velo bianco)
    // Mantello sulle spalle, aperto davanti (mezzo cono dietro la schiena)
    const mantle = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.32, 1.0, 18, 1, true, Math.PI * 0.5, Math.PI),
      new THREE.MeshStandardMaterial({ color: !saint ? 0xb3122a : saint.sex === 'f' ? 0x1f3a6b : 0x4a3020, roughness: 0.8, side: THREE.DoubleSide }));
    mantle.position.set(0, -0.02, -0.01);
    u.spine.add(mantle);
    // Aureola dorata e luminosa
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.022, 10, 40), new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, toneMapped: false }));
    halo.position.set(0, 0.16, -0.12);
    u.head.add(halo);
    const facing = this.facing;
    const fx = c.x + Math.sin(facing) * 2.3, fz = c.z + Math.cos(facing) * 2.3;
    p.position.set(fx, c.y + 7, fz);
    p.rotation.y = facing + Math.PI;
    p.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.group.add(p);
    this.anim = new HumanAnimator(p);
    this.figure = p;
    this.figureBase = new THREE.Vector3(fx, c.y, fz);
    // Fascio di luce dal cielo
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff2c8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.9, 40, 32, 1, true), beamMat);
    beam.position.set(fx, c.y + 20, fz);
    this.group.add(beam);
    this.beam = beam;
    // Il giocatore guarda il salvatore e si inginocchia
    g.player.workState = 'pray';
  }

  camera(dt, cam) {
    const c = this.center;
    let pos, look;
    if (this.phase === 'fire') {
      const a = this.t * 0.18 + this.facing;
      pos = new THREE.Vector3(c.x + Math.sin(a) * 6, c.y + 2.6 + Math.sin(this.t * 0.5) * 0.4, c.z + Math.cos(a) * 6);
      look = new THREE.Vector3(c.x, c.y + 1.1, c.z);
    } else {
      // Di lato: si vedono insieme il giocatore in ginocchio e il salvatore che scende nella luce
      const b = this.figureBase;
      const mx = (c.x + b.x) / 2, mz = (c.z + b.z) / 2;
      const sx = Math.cos(this.facing), sz = -Math.sin(this.facing);
      pos = new THREE.Vector3(mx + sx * 4.6 - Math.sin(this.facing) * 1.2, c.y + 1.7, mz + sz * 4.6 - Math.cos(this.facing) * 1.2);
      look = new THREE.Vector3(mx, (this.figure ? Math.min(this.figure.position.y, c.y + 3) : c.y) + 1.2, mz);
    }
    if (!this.camPos) { this.camPos = pos.clone(); this.camLook = look.clone(); }
    const k = 1 - Math.exp(-3 * dt);
    this.camPos.lerp(pos, k);
    this.camLook.lerp(look, k);
    cam.position.copy(this.camPos);
    cam.lookAt(this.camLook);
  }

  update(dt) {
    if (this.done) return;
    this.t += dt;
    const c = this.center;
    // Fiamme: tremolio, crescita e (durante la discesa) spegnimento
    const fade = this.phase === 'fire' ? 1 : Math.max(0, 1 - (this.descT || 0) / 2.5);
    for (const f of this.flames) {
      const k = 0.75 + Math.sin(this.t * f.sp * 3 + f.ph) * 0.25;
      const h = f.h * k * fade;
      const a = f.a + Math.sin(this.t * 0.6 + f.ph) * 0.05;
      f.s.position.set(c.x + Math.cos(a) * f.r, c.y + h * 0.5, c.z + Math.sin(a) * f.r);
      f.s.scale.set(Math.max(0.01, h * 0.55), Math.max(0.01, h), 1);
      f.s.material.opacity = (0.34 + Math.sin(this.t * f.sp * 5 + f.ph) * 0.14) * fade;
    }
    if (this.scorch) this.scorch.material.opacity = (0.45 + Math.sin(this.t * 4) * 0.12) * fade;
    if (this.embers) {
      const pos = this.embers.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) + this.emberData[i] * dt;
        if (y > c.y + 7) y = c.y;
        pos.setY(i, y);
      }
      pos.needsUpdate = true;
      this.embers.material.opacity = fade;
    }
    if (this.phase === 'fire') {
      const left = Math.max(0, INFERNO_SECONDS - this.t);
      const el = this.overlay && this.overlay.querySelector('#inf-c');
      if (el) el.textContent = String(Math.ceil(left));
      if (left <= 0 && this.fireDone) { const r = this.fireDone; this.fireDone = null; r(); }
    } else if (this.phase === 'descend') {
      this.descT += dt;
      const k = Math.min(1, this.descT / 3.2);
      const e = 1 - Math.pow(1 - k, 3);
      this.figure.position.y = this.figureBase.y + 7 * (1 - e);
      this.beam.material.opacity = Math.min(0.16, this.descT * 0.1);
      if (k >= 1 && this.descDone) { const r = this.descDone; this.descDone = null; setTimeout(r, 600); }
    }
    if (this.anim) this.anim.update(dt, { speed: 0, state: this.phase === 'descend' && this.descT > 2.5 ? 'give' : 'auto' });
    if (this.figure && this.phase !== 'fire') this.figure.position.y += Math.sin(this.t * 1.6) * 0.002;
  }

  cleanup() {
    const g = this.game;
    this.done = true;
    if (this.overlay) { this.overlay.remove(); this.overlay = null; }
    g.scene.remove(this.group);
    disposeObject3D(this.group);
    g.cameraOverride = null;
    g.player.workState = null;
    g.player.setPose('auto');
    g.player.setPhysicsEnabled(true);
    const c = this.center;
    g.player.setPosition(c.x, c.y + 0.2, c.z, this.facing);
    g.rig.yaw = this.facing + Math.PI;
    audio.stopInstrument();
    g.closeUi('inferno');
  }

  /** Interruzione (nuova partita o uscita al menu). */
  abort() {
    if (this.done) return;
    if (this.fireDone) { const r = this.fireDone; this.fireDone = null; r(); }
    if (this.descDone) { const r = this.descDone; this.descDone = null; r(); }
    this.cleanup();
  }
}
