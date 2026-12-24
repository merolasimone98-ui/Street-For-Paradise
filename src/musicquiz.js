// Quiz di Tecnologia Musicale del Laboratorio Musicale. Nel laboratorio un professore (di cui non si dice il nome) si
// avvicina con calma e invita al quiz con gli altri studenti; accettando, la classe di 17 studenti lo segue nell'aula
// computer ('quizroom', quizroom.js). Il professore assegna il PC numerato, ci si siede (la sedia scorre e si accosta
// alla scrivania), in prima persona si tiene premuto E per accendere il computer (accensione realistica: POST del
// BIOS, logo, benvenuto, desktop con il cursore e tante icone), si apre QUIZ TEC: Nome e Cognome, 10 domande, conto
// alla rovescia di 25 minuti in alto a destra e consegna automatica allo scadere. Poi tutti si alzano e tornano al
// laboratorio; al banchetto il professore verifica il nome e mostra la correzione (esito delle 10 domande e voto).
// Voto 7-10: +5 Aura e € 500. Il quiz si ripete dal giorno di gioco successivo. Salvataggio: state.school; la classe in
// corso vive in game.quizSession (non salvata: un test rimasto aperto viene ritirato e corretto alla visita seguente).
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { makePerson, HumanAnimator, randomLook, SKELETON } from './characters.js';
import { GROUPS } from './playerstate.js';
import { audio } from './audio.js';
import { tr } from './i18n.js';
import { formatMoney, seededRandom } from './birthdata.js';
import { disposeObject3D } from './ui.js';
import { friendSlots } from './slots.js';
import { formatDate } from './calendar.js';
import {
  STATIONS, TEACHER_SEAT, DOOR_IN, DOOR_SILL, ROOM_SPAWN, TEACH_SPOT, PATROLS, LAB_QUIZ, QDOOR, QROOM, DESK_TOP,
  SEAT_TOP, KNEE, CHAIR_BACK, PULL, SIDE_STEP, STAND_LZ, CROSS_Z, pathToSeat, pathToDoor, seatPoint, DESK_ICONS,
  drawWallpaper, drawDesktop, drawTaskbar, drawQuizWindow,
} from './quizroom.js';

/* =====================================================================
   Domande (testi esatti) e regole
   Chiave delle risposte: 1A · 2D · 3C · 4A · 5B · 6B · 7A · 8A · 9B · 10C
   ===================================================================== */
export const QUIZ_TEC = [
  { q: "Quale parametro fisico di un'onda sonora determina principalmente l'altezza percepita di una nota?", a: ["La frequenza dell'onda", "L'ampiezza dell'onda", "La fase iniziale dell'onda", "La lunghezza d'onda nell'acqua"], ok: 0 },
  { q: 'In quale unità di misura si esprime comunemente la frequenza di un suono?', a: ['Volt', 'Millisecondi', 'Decibel', 'Hertz'], ok: 3 },
  { q: 'Quale caratteristica del suono ci permette di distinguere un violino e un clarinetto che suonano la stessa nota allo stesso volume?', a: ['La durata', "L'intensità", 'Il timbro', 'La velocità di propagazione'], ok: 2 },
  { q: 'Quale tra queste è una funzione tipica del protocollo MIDI?', a: ['Trasmettere messaggi di nota e controllo', "Convertire l'aria in corrente elettrica", "Registrare forme d'onda audio", 'Amplificare il segnale del microfono'], ok: 0 },
  { q: "A cosa serve principalmente un'interfaccia audio collegata al computer?", a: ['Creare spartiti da immagini', 'Convertire segnali audio e analogici', 'Sostituire la tastiera del computer', 'Stampare partiture su carta'], ok: 1 },
  { q: "Quale trasduttore converte le onde sonore dell'aria in un segnale elettrico?", a: ['Il diffusore acustico', 'Il microfono', 'Il metronomo digitale', 'Il cavo bilanciato'], ok: 1 },
  { q: 'Quale delle seguenti sigle indica le quattro fasi di un inviluppo sonoro?', a: ['ADSR', 'BPM', 'MIDI', 'EQ'], ok: 0 },
  { q: 'Qual è la funzione principale di un software di notazione musicale come MuseScore o Sibelius?', a: ['Scrivere e impaginare spartiti', 'Saldare connettori sui cavi', 'Applicare riverberi e compressioni', "Misurare l'umidità della stanza"], ok: 0 },
  { q: "Che cosa indica il valore di 'velocity' in un messaggio MIDI di nota?", a: ["La velocità del suono nell'aria", 'La velocità con cui si preme il tasto', 'La lunghezza del cavo USB', 'Il numero di campioni al secondo'], ok: 1 },
  { q: "Quale effetto audio si usa per simulare l'ambiente acustico di una stanza o di una sala?", a: ['Il generatore di click', 'Il filtro passa-alto', 'Il riverbero', "Il traspositore d'ottava"], ok: 2 },
];
export const QUIZ_MINUTES = 25;
export const QUIZ_AURA = 5;
export const QUIZ_PRIZE = 500;
export const PASS_GRADE = 7;

/** Il professore: pantaloni neri skinny, barba corta scura con il pizzetto più lungo, capelli raccolti a metà, pelle olivastra. */
export const TEACHER_LOOK = {
  sex: 'm', height: 1.8, skin: 0xa8714c, hair: 0x15100c, hairStyle: 'halfup', beard: 'goatee',
  shirt: 0x34495e, sleeves: 'long', pants: 0x101013, pantsFit: 'skinny', shoes: 0x1b1b1d, glasses: null, cap: null,
};

/** Voto = numero di risposte esatte (0-10). */
export function gradeOf(answers) {
  let n = 0;
  QUIZ_TEC.forEach((q, i) => { if (answers && answers[i] === q.ok) n++; });
  return n;
}

const STUDENTS = 17;
const HOLD_SECONDS = 1.1;
const STUDENT_SPEED = 1.15;
const TEACHER_SPEED = 0.95;
const PATROL_SPEED = 0.8;
const LETTERS = ['A', 'B', 'C', 'D'];
/** Durate delle tappe per sedersi (fianco della sedia, accanto, davanti alla seduta, giù, avanti) e per alzarsi. */
const SIT_STAGES = [0.9, 0.55, 0.6, 0.95, 0.75];
const STAND_STAGES = [0.6, 0.85, 0.6, 0.55, 0.85];
const REST_LZ = -CHAIR_BACK; // sedia accostata alla scrivania
const PULLED_LZ = -(CHAIR_BACK + PULL); // sedia scostata per sedersi
const SAT_LZ = -PULL; // bacino sulla sedia scostata
const FEET_IN = 0.4; // piedi sotto la scrivania
const SEAT_HIP_Y = SEAT_TOP + 0.02;
const ANKLE = 0.07; // caviglia sopra il pavimento (unità del modello)
const HD = QROOM.d / 2;
/** Il professore si siede dal lato della porta. */
const TSEAT = { ...TEACHER_SEAT, side: -1 };
const HOME = LAB_QUIZ.home;
const BANCHETTO_FRONT = [2.75, 6.2];
const DOOR_WAIT = [9.25, 7.55];
const EXIT_LANE = [[9.7, 8.3], [8.2, 8.2], [2.6, 8.2], [0.5, 8.4], LAB_QUIZ.exit];
const TEACHER_BACK = [[9.7, 8.3], [7.4, 7.9], [5.0, 7.0], [HOME.x, HOME.z]];
const CLASS_WAIT = [2.3, 5.2];
const DESK_SPOT = [1.3, 4.9];
/** Zona davanti all'ingresso del laboratorio dove il professore viene incontro al giocatore. */
const ZONE = { x0: -9.5, x1: 4.6, z0: 2.2, z1: 8.9 };
const FACE = '👨🏽‍🏫';

const TEXT = {
  invite: "Ciao, benvenuto nel Laboratorio Musicale! Insegno Tecnologia Musicale qui al liceo. Tra poco faccio un quiz nell'aula computer con questi ragazzi: suono, MIDI, software musicali… Ti va di unirti a noi?",
  again: "Allora, ci hai ripensato? Il quiz di Tecnologia Musicale è ancora aperto: c'è un posto anche per te.",
  accept: "Perfetto! Seguimi, l'aula computer è qui accanto. Ragazzi, andiamo!",
  decline: 'Nessun problema. Fai pure un giro del laboratorio: se cambi idea, sono al banchetto.',
  come: 'Allora, vieni? Gli altri sono già in aula.',
  comeIn: "Vieni, l'aula è qui accanto: entra pure, ti aspettiamo!",
  enter: 'Entrate pure e prendete posto, ognuno al proprio computer.',
  start: 'Accendete i computer e aprite QUIZ TEC sul desktop. Avete venticinque minuti. Buon lavoro!',
  five: 'Mancano cinque minuti!',
  one: 'Ultimo minuto, ragazzi!',
  end: 'Bene, tempo! Avete consegnato tutti. Spegnete i computer e seguitemi: torniamo al laboratorio. La correzione ve la do al banchetto.',
  back: 'Eccoci! Passa dal banchetto quando vuoi: ho già il tuo compito.',
  collected: "Ah, eccoti! Il tuo compito l'ho ritirato io: passa dal banchetto per la correzione.",
  done: "Per oggi il quiz l'abbiamo fatto. Torna domani: ne preparo uno nuovo!",
  quit: 'Peccato! Se cambi idea, sono al banchetto: il quiz è ancora aperto.',
  leaveEarly: 'Te ne vai già? Il quiz sta per cominciare.',
  noLeave: 'Dove vai? Prima finisci il quiz, poi torniamo tutti insieme al laboratorio.',
  follow: 'Andiamo, la classe ci aspetta al laboratorio.',
  empty: "L'aula è libera: il quiz si fa con me, partendo dal laboratorio.",
  ask: "Allora, com'è andata? Ricordami nome e cognome, così cerco il tuo compito.",
  silence: 'Silenzio, si lavora! Se hai un dubbio rileggi bene la domanda.',
};
const PATROL_LINES = ['Non copiate, mi raccomando.', 'Leggete bene tutte le risposte prima di scegliere.'];
const COMMENTS = [
  [10, 'Eccellente! Punteggio pieno.'], [9, 'Ottimo lavoro!'], [8, 'Molto bene!'], [7, 'Bene, promosso!'],
  [6, 'Quasi: ti è mancato poco.'], [0, 'Insufficiente: ripassa la teoria e riprova.'],
];
const NAME_RE = /^[\p{L}][\p{L}' -]{1,23}$/u;

/* =====================================================================
   Utilità
   ===================================================================== */
const clamp01 = (k) => (k < 0 ? 0 : k > 1 ? 1 : k);
const smooth = (k) => { k = clamp01(k); return k * k * (3 - 2 * k); };
const win = (k, a, b) => clamp01((k - a) / (b - a));
const lerp = (a, b, k) => a + (b - a) * k;
function angDiff(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
const lerpAngle = (a, b, t) => a + angDiff(a, b) * t;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Nome confrontabile: senza accenti, minuscolo, spazi singoli. */
function normName(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^\p{L}' -]/gu, '').replace(/\s+/g, ' ').trim();
}
function pathLen(path) {
  let s = 0;
  for (let i = 1; i < path.length; i++) s += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  return s;
}
function fmtClock(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
const pick = (a) => a[Math.floor(Math.random() * a.length)];

/* =====================================================================
   Classe del giorno: aspetto dei 17 studenti, PC del giocatore, posti e ordine di entrata
   ===================================================================== */
function makeRoster(day, seed) {
  const rng = seededRandom((Math.imul(day + 1, 2654435761) ^ (seed >>> 0) ^ 0x5c1007) >>> 0);
  const looks = [];
  for (let k = 0; k < STUDENTS; k++) {
    const l = randomLook(rng);
    l.cap = null;
    if (l.hair === 0x9a9a9a) l.hair = 0x2e1f15; // niente capelli grigi a scuola
    if (l.hairStyle === 'bald') l.hairStyle = 'buzz';
    l.beard = l.sex === 'm' && rng() < 0.1;
    l.height = l.sex === 'f' ? 1.57 + rng() * 0.15 : 1.66 + rng() * 0.18;
    looks.push(l);
  }
  const seat = 1 + Math.floor(rng() * STATIONS.length);
  const others = STATIONS.filter((s) => s.n !== seat);
  for (let i = others.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [others[i], others[j]] = [others[j], others[i]];
  }
  // Entra per primo chi va più lontano (nessuno resta bloccato nei corridoi); in laboratorio aspetta più vicino alla porta
  others.sort((a, b) => pathLen(pathToSeat(b)) - pathLen(pathToSeat(a)));
  const door = LAB_QUIZ.doorFront;
  const gather = LAB_QUIZ.gather.slice().sort((a, b) => Math.hypot(a[0] - door[0], a[1] - door[1]) - Math.hypot(b[0] - door[0], b[1] - door[1]));
  return { seat, looks, seats: others.map((s) => s.n), gather };
}

/* =====================================================================
   Personaggi che camminano (professore e studenti): animatore proprio e corpo cinematico che spinge il giocatore
   ===================================================================== */
class Walker {
  constructor(q, look, x, z, f, speed) {
    this.q = q;
    this.p = makePerson(look);
    this.p.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    q.I.group.add(this.p);
    this.u = this.p.userData;
    this.anim = new HumanAnimator(this.p);
    this.pos = new THREE.Vector3(x, 0, z);
    this.facing = f;
    this.faceTo = null;
    this.walkSpeed = speed;
    this.speed = 0;
    this.path = null;
    this.seg = 0;
    this.onArrive = null;
    this.wait = 0;
    this.ignorePlayer = false;
    this.motion = null;
    this.state = 'auto';
    this.desk = null;
    this.look = 0;
    this.lookAt = null; // { x, z } oppure funzione che lo restituisce (coordinate dell'interno)
    this.lookT = Math.random() * 3;
    this.idleLook = 0;
    this.visible = true;
    this.last = null;
    this.body = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC });
    this.body.addShape(new CANNON.Sphere(0.26), new CANNON.Vec3(0, 0.3, 0));
    this.body.addShape(new CANNON.Sphere(0.26), new CANNON.Vec3(0, 1.2, 0));
    this.body.collisionFilterGroup = GROUPS.NPC;
    this.body.collisionFilterMask = GROUPS.PLAYER;
    q.I.physics.addBody(this.body);
    this.inWorld = true;
    this.place(0);
  }

  get s() { return this.u.scale; }
  get hipH() { return this.u.hipHeight; }

  go(path, onArrive = null, face = null) {
    this.motion = null;
    this.path = path.map((p) => [p[0], p[1]]);
    this.seg = 0;
    this.onArrive = onArrive;
    this.faceTo = face;
    this.wait = 0;
    this.state = 'auto';
    this.desk = null;
  }

  stop(face = null) {
    this.path = null;
    this.onArrive = null;
    if (face != null) this.faceTo = face;
  }

  show(x, z, f) {
    this.pos.set(x, 0, z);
    this.facing = f;
    this.visible = true;
    this.p.visible = true;
    this.last = null;
    if (!this.inWorld) {
      this.q.I.physics.addBody(this.body);
      this.inWorld = true;
    }
    this.place(0);
  }

  hide() {
    this.visible = false;
    this.p.visible = false;
    this.path = null;
    this.onArrive = null;
    this.motion = null;
    this.speed = 0;
    if (this.inWorld) {
      this.q.I.physics.removeBody(this.body);
      this.inWorld = false;
    }
  }

  /* Interfaccia per SeatMotion: in piedi (passi) o seduti (cinematica inversa della scrivania) */
  stand(x, z, facing, speed) {
    this.pos.set(x, 0, z);
    this.facing = facing;
    this.speed = speed;
    this.state = 'auto';
    this.desk = null;
  }

  sitPose(x, y, z, facing, desk) {
    this.pos.set(x, y, z);
    this.facing = facing;
    this.speed = 0;
    this.state = 'type';
    this.desk = desk;
  }

  sound(dur) {
    this.q.chairSound(this.pos, dur);
  }

  /** Cammina lungo il percorso: rallenta all'arrivo, aspetta se qualcuno gli sbarra la strada (al massimo 2 s). */
  walk(dt) {
    let tg = this.path[this.seg];
    let dx = tg[0] - this.pos.x, dz = tg[1] - this.pos.z;
    let d = Math.hypot(dx, dz);
    if (d > 1e-3 && this.q.blockedAhead(this, dx / d, dz / d)) {
      this.wait += dt;
      if (this.wait < 2) {
        this.speed *= Math.exp(-12 * dt);
        if (this.speed < 0.05) this.speed = 0;
        return;
      }
    } else this.wait = 0;
    let remain = d;
    for (let k = this.seg + 1; k < this.path.length; k++) remain += Math.hypot(this.path[k][0] - this.path[k - 1][0], this.path[k][1] - this.path[k - 1][1]);
    const want = this.walkSpeed * Math.min(1, 0.35 + remain / 0.7);
    this.speed += (want - this.speed) * (1 - Math.exp(-6 * dt));
    if (d > 1e-3) this.facing = lerpAngle(this.facing, Math.atan2(dx, dz), 1 - Math.exp(-8 * dt));
    let step = this.speed * dt;
    while (this.path) {
      tg = this.path[this.seg];
      dx = tg[0] - this.pos.x;
      dz = tg[1] - this.pos.z;
      d = Math.hypot(dx, dz);
      if (d > step) {
        this.pos.x += (dx / d) * step;
        this.pos.z += (dz / d) * step;
        break;
      }
      this.pos.x = tg[0];
      this.pos.z = tg[1];
      step -= d;
      this.seg++;
      if (this.seg >= this.path.length) {
        this.path = null;
        const cb = this.onArrive;
        this.onArrive = null;
        if (cb) cb();
        break;
      }
    }
  }

  update(dt) {
    if (!this.visible) return;
    if (this.motion) {
      this.motion.update(dt);
      if (this.motion && this.motion.done) this.motion = null;
    } else if (this.path) this.walk(dt);
    else {
      this.speed *= Math.exp(-12 * dt);
      if (this.speed < 0.03) this.speed = 0;
      if (this.faceTo != null) this.facing = lerpAngle(this.facing, this.faceTo, 1 - Math.exp(-5 * dt));
    }
    // Testa: guarda chi gli parla (o un punto), altrimenti qualche occhiata qua e là
    let look = 0;
    const tgt = typeof this.lookAt === 'function' ? this.lookAt() : this.lookAt;
    if (tgt) {
      look = THREE.MathUtils.clamp(angDiff(this.facing, Math.atan2(tgt.x - this.pos.x, tgt.z - this.pos.z)), -0.9, 0.9);
    } else if (!this.path && !this.motion) {
      this.lookT -= dt;
      if (this.lookT <= 0) {
        this.lookT = 1.8 + Math.random() * 4;
        this.idleLook = Math.random() < 0.45 ? 0 : (Math.random() - 0.5) * 1.1;
      }
      look = this.idleLook;
    }
    this.look += (look - this.look) * (1 - Math.exp(-4 * dt));
    this.anim.update(dt, { speed: this.speed, state: this.state, look: this.look, desk: this.desk });
    this.place(dt);
  }

  /** Mesh e corpo cinematico nello stesso punto (velocità dal movimento: spinge chi urta). */
  place(dt) {
    this.p.position.copy(this.pos);
    this.p.rotation.y = this.facing;
    if (!this.inWorld) return;
    const O = this.q.O, b = this.body;
    const x = O.x + this.pos.x, z = O.z + this.pos.z;
    if (dt > 0 && this.last) b.velocity.set((x - this.last.x) / dt, 0, (z - this.last.z) / dt);
    else b.velocity.set(0, 0, 0);
    if (!this.last) this.last = { x, z };
    this.last.x = x;
    this.last.z = z;
    b.position.set(x, O.y, z);
    b.aabbNeedsUpdate = true;
  }

  dispose() {
    if (this.inWorld) this.q.I.physics.removeBody(this.body);
    this.inWorld = false;
    this.q.I.group.remove(this.p);
    disposeObject3D(this.p);
  }
}

/* =====================================================================
   Sedersi e alzarsi alla postazione (studenti, professore e giocatore)
   Riferimento della seduta: lx = +X del personaggio (il suo fianco sinistro), lz verso la scrivania.
   Sedersi: dal punto dietro la sedia (A) di lato (S) scostando la sedia, accanto alla seduta (M), davanti alla seduta
   rivolti alla scrivania (F), giù sulla sedia scostata e infine avanti con la sedia fino alla scrivania (piedi sotto il
   piano, mani su tastiera e mouse). Alzarsi: lo stesso al contrario, con la sedia che torna accostata.
   ===================================================================== */
const _w0 = new THREE.Vector3();
const _w1 = new THREE.Vector3();
const _wp = new THREE.Vector3();

/** Mani: lungo i fianchi (arms 0) → sinistra sulla tastiera e destra sul mouse (arms 1); unità del modello dal bacino. */
function deskHands(d, s, hipY, hipLz, arms) {
  const kx = 0.12 / s, ky = (DESK_TOP + 0.045 - hipY) / s, kz = (KNEE + 0.17 - hipLz) / s;
  const mx = -0.3 / s, my = (DESK_TOP + 0.03 - hipY) / s, mz = (KNEE + 0.14 - hipLz) / s;
  d.armR[0] = lerp(0.24, kx, arms);
  d.armR[1] = lerp(-0.12, ky, arms);
  d.armR[2] = lerp(0.05, kz, arms);
  d.armL[0] = lerp(-0.24, mx, arms);
  d.armL[1] = lerp(-0.12, my, arms);
  d.armL[2] = lerp(0.05, mz, arms);
  d.rollL = -0.3 - 1.1 * arms;
  d.rollR = 0.3 + 1.1 * arms;
}

class SeatMotion {
  /**
   * @param {object} seat  postazione (STATIONS o TSEAT)
   * @param {object} who   { s, hipH, facing, stand(x, z, facing, speed), sitPose(x, y, z, facing, desk), sound(dur) }
   * @param {boolean} sitting  true = si siede, false = si alza
   * @param {(lz:number)=>void} chair  sposta la sedia lungo l'asse della seduta
   * @param {null|(()=>void)} onDone
   * @param {null|number[]} from  [lx, lz] da cui parte l'avvicinamento al punto dietro la sedia (solo sedersi)
   */
  constructor(seat, who, sitting, chair, onDone, from = null) {
    this.seat = seat;
    this.who = who;
    this.sitting = sitting;
    this.chair = chair;
    this.onDone = onDone;
    this.aLz = -Math.hypot(seat.ax - seat.x, seat.az - seat.z);
    this.from = sitting ? from : null;
    const base = sitting ? SIT_STAGES : STAND_STAGES;
    this.off = this.from ? 1 : 0;
    this.stages = this.from ? [Math.max(0.3, Math.hypot(this.from[0], this.from[1] - this.aLz) / 1.1), ...base] : base.slice();
    this.i = 0;
    this.t = 0;
    this.done = false;
    this.facing = who.facing;
    this.played = 0;
    this.desk = {
      rec: 0, legL: [-0.11, -0.88, 0], legR: [0.11, -0.88, 0], armL: [-0.24, -0.12, 0.05], armR: [0.24, -0.12, 0.05],
      footL: 0, footR: 0, rollL: -0.3, rollR: 0.3, keys: 0, mouse: 0, headX: 0.05,
    };
  }

  update(dt) {
    if (this.done) return;
    this.t += dt;
    while (this.t >= this.stages[this.i]) {
      if (this.i === this.stages.length - 1) {
        this.frame(this.i, 1, dt);
        this.done = true;
        if (this.onDone) this.onDone();
        return;
      }
      this.t -= this.stages[this.i];
      this.i++;
    }
    const k = this.t / this.stages[this.i];
    // Rotelle della sedia: quando la si scosta e quando la si accosta
    const st = this.i - this.off;
    if (st === 0 && k >= (this.sitting ? 0.3 : 0) && !(this.played & 1)) { this.played |= 1; this.who.sound(0.55); }
    if (st === 4 && k >= (this.sitting ? 0 : 0.2) && !(this.played & 2)) { this.played |= 2; this.who.sound(this.sitting ? 0.7 : 0.6); }
    this.frame(this.i, k, dt);
  }

  frame(i, k, dt) {
    const sd = this.seat.side || 1;
    const A = [0, this.aLz], S = [sd * SIDE_STEP, -0.4], M = [sd * 0.5, -0.05], F = [0, STAND_LZ];
    if (this.off && i === 0) {
      this.walk(this.from, A, k, dt, null, 1);
      if (this.chair) this.chair(REST_LZ);
      return;
    }
    i -= this.off;
    let chair;
    if (this.sitting) {
      if (i === 0) {
        this.walk(A, S, k, dt, null, 1);
        chair = lerp(REST_LZ, PULLED_LZ, smooth(win(k, 0.3, 1)));
      } else if (i === 1) {
        this.walk(S, M, k, dt, null, 1);
        chair = PULLED_LZ;
      } else if (i === 2) {
        this.walk(M, F, k, dt, this.seat.f, 0.6);
        chair = PULLED_LZ;
      } else if (i === 3) {
        // Giù sulla sedia: prima indietro col bacino, poi in basso (busto in avanti per l'equilibrio)
        this.sitFrame(lerp(STAND_LZ, SAT_LZ, smooth(win(k, 0, 0.75))), smooth(win(k, 0.12, 1)), STAND_LZ, 0, 0.32 * Math.sin(Math.PI * k));
        chair = PULLED_LZ;
      } else {
        // Avanti con la sedia: piedi sotto la scrivania, mani su tastiera e mouse
        const e = smooth(k);
        this.sitFrame(lerp(SAT_LZ, 0, e), 1, lerp(STAND_LZ, FEET_IN, e), smooth(win(k, 0.55, 1)), 0);
        chair = lerp(PULLED_LZ, REST_LZ, e);
      }
    } else if (i === 0) {
      const e = smooth(k);
      this.sitFrame(lerp(0, SAT_LZ, e), 1, lerp(FEET_IN, STAND_LZ, e), 1 - smooth(win(k, 0, 0.6)), 0);
      chair = lerp(REST_LZ, PULLED_LZ, e);
    } else if (i === 1) {
      // In piedi: bacino in avanti sopra i piedi, poi su
      this.sitFrame(lerp(SAT_LZ, STAND_LZ, smooth(win(k, 0, 0.8))), 1 - smooth(win(k, 0.15, 1)), STAND_LZ, 0, 0.32 * Math.sin(Math.PI * k));
      chair = PULLED_LZ;
    } else if (i === 2) {
      seatPoint(this.seat, F[0], 0, F[1], _w0);
      seatPoint(this.seat, S[0], 0, S[1], _w1);
      this.walk(F, M, k, dt, Math.atan2(_w1.x - _w0.x, _w1.z - _w0.z), 0.6);
      chair = PULLED_LZ;
    } else if (i === 3) {
      this.walk(M, S, k, dt, null, 1);
      chair = PULLED_LZ;
    } else {
      this.walk(S, A, k, dt, null, 1);
      chair = lerp(PULLED_LZ, REST_LZ, smooth(win(k, 0.2, 1)));
    }
    if (this.chair) this.chair(chair);
  }

  walk(P0, P1, k, dt, face, animScale) {
    const e = smooth(k);
    const seat = this.seat;
    const p = seatPoint(seat, lerp(P0[0], P1[0], e), 0, lerp(P0[1], P1[1], e), _wp);
    const dist = Math.hypot(P1[0] - P0[0], P1[1] - P0[1]);
    const speed = (dist / this.stages[this.i]) * 6 * k * (1 - k) * animScale;
    let target = face;
    if (target == null) {
      seatPoint(seat, P0[0], 0, P0[1], _w0);
      seatPoint(seat, P1[0], 0, P1[1], _w1);
      target = dist > 1e-3 ? Math.atan2(_w1.x - _w0.x, _w1.z - _w0.z) : this.facing;
    }
    this.facing = lerpAngle(this.facing, target, dt > 0 ? 1 - Math.exp(-9 * dt) : 0);
    this.who.stand(p.x, p.z, this.facing, speed);
  }

  /** Seduti o a metà: bacino (lz e altezza secondo sit), piedi piantati in feetLz, mani, busto in avanti (lean). */
  sitFrame(hipLz, sit, feetLz, arms, lean) {
    const who = this.who, s = who.s, d = this.desk;
    const rootY = (SEAT_HIP_Y - who.hipH) * sit;
    const hipY = rootY + who.hipH;
    const ay = ANKLE - rootY / s - SKELETON.hipY;
    const az = (feetLz - hipLz) / s;
    d.legL[0] = -0.11; d.legL[1] = ay; d.legL[2] = az;
    d.legR[0] = 0.11; d.legR[1] = ay; d.legR[2] = az;
    deskHands(d, s, hipY, hipLz, arms);
    d.rec = -0.08 * sit - lean;
    d.headX = 0.05 + 0.13 * sit;
    this.facing = this.seat.f;
    const p = seatPoint(this.seat, 0, 0, hipLz, _wp);
    who.sitPose(p.x, rootY, p.z, this.seat.f, d);
  }
}

/* =====================================================================
   Schermo del PC del giocatore (canvas 640 × 360): accensione, desktop, QUIZ TEC, spegnimento
   ===================================================================== */
function spinner(g, cx, cy, r, t, s) {
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const ph = (((t * 9 - i) % 8) + 8) % 8;
    g.fillStyle = `rgba(255,255,255,${0.18 + 0.82 * Math.max(0, 1 - ph / 4)})`;
    g.beginPath();
    g.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 2.6 * s, 0, Math.PI * 2);
    g.fill();
  }
}

function drawSplash(g, W, H, t) {
  const s = W / 640;
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, '#0b1a2e');
  gr.addColorStop(1, '#173556');
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
  g.textAlign = 'center';
  g.fillStyle = '#5fd0ff';
  g.font = `700 ${Math.round(54 * s)}px Oswald, Impact, sans-serif`;
  g.fillText('♪', W / 2, H * 0.43);
  g.fillStyle = '#ffffff';
  g.font = `600 ${Math.round(24 * s)}px Inter, "Segoe UI", sans-serif`;
  g.fillText('Paradise OS', W / 2, H * 0.57);
  g.textAlign = 'left';
  spinner(g, W / 2, H * 0.74, 13 * s, t, s);
}

function drawBoot(g, W, H, t, n, midi) {
  const s = W / 640;
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  if (t < 0.6) {
    // Retroilluminazione appena accesa
    g.fillStyle = `rgba(40,46,56,${0.25 + 0.25 * (t / 0.6)})`;
    g.fillRect(0, 0, W, H);
    return;
  }
  if (t < 2.6) {
    const k = (t - 0.6) / 2;
    g.fillStyle = '#0a5fb4';
    g.fillRect(18 * s, 16 * s, 156 * s, 34 * s);
    g.fillStyle = '#fff';
    g.font = `800 ${Math.round(18 * s)}px Oswald, Impact, sans-serif`;
    g.fillText('PARADISE', 32 * s, 41 * s);
    g.font = `${Math.round(10.5 * s)}px "Roboto Mono", Consolas, monospace`;
    g.fillStyle = '#c8d0d8';
    const mem = Math.min(16384, Math.floor(k * 3.2 * 16384 / 1024) * 1024);
    const lines = [
      'Paradise BIOS v4.12  (C) Paradise Systems',
      'CPU: Paradise Core i5 @ 3.40 GHz',
      `${tr('Memoria')}: ${mem} MB ${mem >= 16384 ? 'OK' : ''}`,
      `${tr('Disco SSD')} 512 GB ... OK`,
      `${tr('Interfaccia audio USB')} ... OK`,
      `${tr(midi ? 'Tastiera MIDI USB' : 'Cuffie USB')} ... OK`,
      `${tr('Postazione')} ${n} · ${tr('Aula di Tecnologia Musicale')}`,
    ];
    const show = Math.min(lines.length, Math.floor(k * (lines.length + 2)));
    for (let i = 0; i < show; i++) g.fillText(lines[i], 18 * s, (76 + i * 17) * s);
    g.fillStyle = '#7f8a96';
    g.fillText(tr('CANC = Setup · F12 = Menu di avvio'), 18 * s, H - 16 * s);
    return;
  }
  if (t < 4.8) {
    drawSplash(g, W, H, t);
    return;
  }
  // Benvenuto
  drawWallpaper(g, W, H);
  g.fillStyle = 'rgba(6,14,26,0.55)';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#2f9fd8';
  g.beginPath();
  g.arc(W / 2, H * 0.38, 34 * s, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.font = `${Math.round(34 * s)}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
  g.fillText('🎧', W / 2, H * 0.38 + 12 * s);
  g.font = `600 ${Math.round(20 * s)}px Inter, "Segoe UI", sans-serif`;
  g.fillText(tr('Benvenuto'), W / 2, H * 0.6);
  g.font = `500 ${Math.round(12 * s)}px Inter, "Segoe UI", sans-serif`;
  g.fillStyle = '#cfe2f3';
  g.fillText(`${tr('Studente')} · PC ${n}`, W / 2, H * 0.67);
  g.textAlign = 'left';
  spinner(g, W / 2, H * 0.8, 10 * s, t, s);
}

function drawShutdown(g, W, H, t) {
  const s = W / 640;
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, '#0b1a2e');
  gr.addColorStop(1, '#14304d');
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
  spinner(g, W / 2, H * 0.45, 13 * s, t, s);
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.font = `500 ${Math.round(16 * s)}px Inter, "Segoe UI", sans-serif`;
  g.fillText(tr('Arresto in corso…'), W / 2, H * 0.62);
  g.textAlign = 'left';
}

function drawCursor(g, x, y, s) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(0, 17);
  g.lineTo(4.5, 13);
  g.lineTo(7.5, 19.5);
  g.lineTo(10.5, 18);
  g.lineTo(7.5, 11.8);
  g.lineTo(13, 11.8);
  g.closePath();
  g.fillStyle = '#ffffff';
  g.fill();
  g.lineWidth = 1.4;
  g.strokeStyle = '#111';
  g.stroke();
  g.restore();
}

function drawPopup(g, W, H, title, text) {
  const s = W / 640;
  const w = 300 * s, h = 120 * s, x = (W - w) / 2, y = (H - h) / 2 - 10 * s;
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.fillRect(x + 4 * s, y + 5 * s, w, h);
  g.fillStyle = '#f4f7fb';
  g.fillRect(x, y, w, h);
  g.fillStyle = '#5a6b7d';
  g.fillRect(x, y, w, 22 * s);
  g.fillStyle = '#fff';
  g.font = `700 ${Math.round(11 * s)}px Inter, "Segoe UI", sans-serif`;
  g.fillText(title, x + 9 * s, y + 15 * s);
  g.fillStyle = '#1d2530';
  g.font = `500 ${Math.round(10.5 * s)}px Inter, "Segoe UI", sans-serif`;
  const words = String(text).split(' ');
  let line = '', yy = y + 44 * s;
  for (const wd of words) {
    const test = line ? `${line} ${wd}` : wd;
    if (g.measureText(test).width > w - 24 * s && line) {
      g.fillText(line, x + 12 * s, yy);
      line = wd;
      yy += 14 * s;
    } else line = test;
  }
  if (line) g.fillText(line, x + 12 * s, yy);
}

/** Schermata di avvio comune ai PC degli studenti (logo e rotellina). */
function studentBootMaterial() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 288;
  drawSplash(c.getContext('2d'), 512, 288, 0.35);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: 0xe6e6e6 });
}

/** Segnaposto «PC n» sopra la postazione assegnata (sempre visibile, ondeggia piano). */
function markerSprite(n) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 160;
  const g = c.getContext('2d');
  const r = 18, x = 18, y = 10, w = 220, h = 92;
  g.beginPath();
  g.moveTo(x + r, y);
  g.lineTo(x + w - r, y);
  g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r);
  g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r);
  g.quadraticCurveTo(x, y, x + r, y);
  g.closePath();
  g.fillStyle = 'rgba(8,28,40,0.9)';
  g.fill();
  g.lineWidth = 6;
  g.strokeStyle = '#3fe0ff';
  g.stroke();
  g.fillStyle = '#ffffff';
  g.font = '700 58px Oswald, Impact, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(`PC ${n}`, 128, 58);
  g.fillStyle = '#3fe0ff';
  g.beginPath();
  g.moveTo(104, 112);
  g.lineTo(152, 112);
  g.lineTo(128, 150);
  g.closePath();
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, toneMapped: false }));
  sp.scale.set(0.5, 0.3125, 1);
  sp.renderOrder = 20;
  return sp;
}

const _c = new THREE.Vector3();
const _t = new THREE.Vector3();
const _q0 = new THREE.Quaternion();
const _q1 = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _up = new THREE.Vector3(0, 1, 0);
const _eye = new THREE.Vector3();
const _cp = new THREE.Vector3();

/* =====================================================================
   Servizio del quiz: uno per interno ('music' = laboratorio, 'quizroom' = aula computer)
   ===================================================================== */
export class MusicQuiz {
  constructor(game, interior, kind) {
    this.game = game;
    this.I = interior;
    this.kind = kind;
    this.O = interior.toWorld(0, 0, 0);
    this.disposed = false;
    this.walkers = [];
    this.students = [];
    this.teacher = null;
    this.timers = [];
    this.t = 0;
    /** Sequenza del giocatore in corso (sedersi/alzarsi): nessuna interazione. */
    this.busy = false;
    /** Giocatore seduto alla sua postazione. */
    this.seated = false;
    /** Prima persona al PC (camera sugli occhi). */
    this.fpActive = false;
    this.motion = null;
    this.mode = null;
    this.session = null;
    this.subLeft = 0;
    this.dlgOpen = false;
    this.lastChair = -1;
    this.overlayOpen = false;
    this.school = game.state.school;
    this.buildSubtitles();
    if (kind === 'quizroom') this.initClass();
    else this.initLab();
  }

  /* ---------- Utilità comuni ---------- */
  addWalker(look, x, z, f, speed) {
    const w = new Walker(this, look, x, z, f, speed);
    this.walkers.push(w);
    return w;
  }

  later(sec, fn) {
    this.timers.push({ t: sec, fn });
  }

  runTimers(dt) {
    if (!this.timers.length) return;
    const due = [];
    for (const tm of this.timers) {
      tm.t -= dt;
      if (tm.t <= 0) due.push(tm);
    }
    if (!due.length) return;
    this.timers = this.timers.filter((tm) => tm.t > 0);
    for (const tm of due) {
      if (this.disposed) return;
      tm.fn();
    }
  }

  toWorld(v) {
    v.x += this.O.x;
    v.y += this.O.y;
    v.z += this.O.z;
    return v;
  }

  /** Piedi del giocatore nelle coordinate dell'interno (null se guida). */
  playerLocal() {
    const g = this.game;
    if (g.driving || !g.interior) return null;
    const f = g.player.feet;
    return { x: f.x - this.O.x, z: f.z - this.O.z };
  }

  /** Il professore guarda il giocatore quando è vicino. */
  playerLook(maxD = 5) {
    return () => {
      const p = this.playerLocal();
      if (!p || !this.teacher) return null;
      return Math.hypot(p.x - this.teacher.pos.x, p.z - this.teacher.pos.z) < maxD ? p : null;
    };
  }

  /** Qualcuno subito davanti nella direzione di marcia: il giocatore o un altro che cammina. */
  blockedAhead(w, dx, dz) {
    const ahead = (x, z, r) => {
      const rx = x - w.pos.x, rz = z - w.pos.z;
      const d = Math.hypot(rx, rz);
      return d < r && rx * dx + rz * dz > 0.2 * d;
    };
    if (!w.ignorePlayer && this.game.player.bodyInWorld) {
      const p = this.playerLocal();
      if (p && ahead(p.x, p.z, 0.85)) return true;
    }
    for (const o of this.walkers) if (o !== w && o.visible && o.path && ahead(o.pos.x, o.pos.z, 0.7)) return true;
    return false;
  }

  chairSound(pos, dur) {
    if (this.t - this.lastChair < 0.12) return;
    const p = this.playerLocal();
    const d = p ? Math.hypot(pos.x - p.x, pos.z - p.z) : 5;
    const gain = 0.06 / (1 + d * d * 0.18);
    if (gain < 0.004) return;
    this.lastChair = this.t;
    audio.chairRoll(dur, gain);
  }

  /* ---------- Sottotitoli del professore ---------- */
  buildSubtitles() {
    let el = document.getElementById('quiz-sub');
    if (!el) {
      el = document.createElement('div');
      el.id = 'quiz-sub';
      document.body.appendChild(el);
    }
    el.className = 'hidden';
    el.innerHTML = '<span class="qs-who">Professore</span><span class="qs-text"></span>';
    this.subEl = el;
    this.subText = el.querySelector('.qs-text');
  }

  say(text) {
    if (this.disposed || !text) return;
    this.subText.textContent = text;
    this.subEl.classList.remove('hidden');
    this.subLeft = Math.min(9, Math.max(3, 2.4 + text.length * 0.055));
    audio.voice(false, Math.min(22, 5 + Math.round(text.length / 10)));
  }

  /* ---------- Dialoghi ---------- */
  dialog(opts) {
    const g = this.game;
    if (this.disposed) return;
    this.dlgOpen = true;
    const onClose = opts.onClose;
    g.dialogs.show({
      ...opts,
      onClose: () => {
        this.dlgOpen = false;
        if (onClose && !this.disposed) onClose();
      },
    });
  }

  talkHtml(text) {
    return `<div class="qz-talk"><div class="qz-face" aria-hidden="true">${FACE}</div><p class="qz-say">${esc(text)}</p></div>`;
  }

  /* =====================================================================
     Laboratorio Musicale: invito, classe che va in aula, ritorno, correzione
     ===================================================================== */
  initLab() {
    const g = this.game, sc = this.school;
    this.labDoor = this.I.labQuiz ? this.I.labQuiz.door : null;
    this.crew = g.arts && g.arts.crew ? g.arts.crew : null;
    this.teacher = this.addWalker(TEACHER_LOOK, HOME.x, HOME.z, HOME.f, TEACHER_SPEED);
    this.teacher.faceTo = HOME.f;
    this.teacher.lookAt = this.playerLook(5);
    this.approach = null;
    const ses = g.quizSession;
    if (ses && ses.phase === 'back') {
      this.startBack(ses);
      return;
    }
    if (ses) {
      g.quizSession = null;
      if (ses.phase === 'quit') this.later(1.0, () => this.say(TEXT.quit));
    }
    // Test rimasto aperto (partita salvata o interrotta durante il quiz): il professore l'ha ritirato
    if (sc.pending && sc.pending.inProgress) {
      sc.pending.inProgress = false;
      sc.pending.grade = gradeOf(sc.pending.answers);
      this.mode = 'correction';
      this.later(1.2, () => this.say(TEXT.collected));
      return;
    }
    if (sc.pending) {
      this.mode = 'correction';
      return;
    }
    if (sc.day === g.day) {
      this.mode = 'done';
      return;
    }
    this.openInvite(g.quizDeclinedDay === g.day ? 'idle' : 'wait');
  }

  /** Quiz disponibile: la classe aspetta in gruppo e il professore (se non hai già detto no) ti viene incontro. */
  openInvite(phase) {
    const g = this.game;
    this.mode = 'invite';
    this.roster = makeRoster(g.day, g.seed || 0);
    this.spawnGather();
    this.approach = { phase, t: 0, out: 0 };
  }

  spawnGather() {
    const R = this.roster;
    this.students = R.looks.map((look, k) => {
      const [x, z] = R.gather[k];
      const f = Math.atan2(6.2 - x, 6.85 - z) + (Math.random() - 0.5) * 0.7;
      const w = this.addWalker(look, x, z, f, STUDENT_SPEED);
      w.faceTo = f;
      return { w, k, phase: 'gather' };
    });
  }

  /** Percorso del professore fino al banchetto (girando attorno al piano, mai attraverso). */
  homeRoute(x, z) {
    if (x >= 3.9) return [[HOME.x, HOME.z]];
    return z < 6.2 ? [[2.85, 4.95], [4.15, 5.05], [HOME.x, HOME.z]] : [[2.85, 7.45], [4.1, 7.35], [HOME.x, HOME.z]];
  }

  teacherHome() {
    const T = this.teacher;
    T.ignorePlayer = false;
    T.walkSpeed = TEACHER_SPEED;
    T.go(this.homeRoute(T.pos.x, T.pos.z), () => { T.faceTo = HOME.f; }, null);
    T.lookAt = this.playerLook(5);
  }

  updateApproach(dt) {
    const g = this.game, ap = this.approach, T = this.teacher;
    if (!ap || ap.phase === 'idle' || ap.phase === 'talk') return;
    const pl = this.playerLocal();
    const inZone = !!(pl && pl.x > ZONE.x0 && pl.x < ZONE.x1 && pl.z > ZONE.z0 && pl.z < ZONE.z1 && g.player.bodyInWorld);
    const free = g.blockingUis() === 0 && !g.transitioning && !g.dialogs.isOpen && !g.convo.isOpen;
    ap.t += dt;
    if (ap.phase === 'wait') {
      if (ap.t >= 1.0 && inZone && free) {
        ap.phase = 'route';
        ap.t = 0;
        ap.out = 0;
        const route = pl.x < 3.9 ? (pl.z < 6.2 ? [[4.15, 5.05], [2.85, 4.95]] : [[4.1, 7.35], [2.85, 7.45]]) : [];
        T.ignorePlayer = true;
        T.lookAt = this.playerLook(30);
        if (route.length) T.go(route, () => { ap.phase = 'follow'; });
        else ap.phase = 'follow';
      }
      return;
    }
    // Strada facendo: rinuncia dopo 25 s o se ti allontani dalla zona per 2,5 s
    ap.out = inZone ? 0 : ap.out + dt;
    if (ap.t > 25 || ap.out > 2.5) {
      ap.phase = 'idle';
      this.teacherHome();
      return;
    }
    if (ap.phase === 'follow' && pl) {
      const dx = pl.x - T.pos.x, dz = pl.z - T.pos.z, d = Math.hypot(dx, dz);
      if (d <= 1.35) {
        T.stop(Math.atan2(dx, dz));
        if (free && !this.dlgOpen) {
          ap.phase = 'talk';
          this.invite(false);
        }
      } else {
        // Si avvicina con calma, fermandosi a poco più di un metro
        T.walkSpeed = 0.8;
        const tx = pl.x - (dx / d) * 1.3, tz = pl.z - (dz / d) * 1.3;
        if (!T.path) T.go([[tx, tz]], null);
        else {
          T.path = [[tx, tz]];
          T.seg = 0;
        }
      }
    }
  }

  invite(again) {
    const g = this.game;
    if (this.disposed || this.dlgOpen || g.dialogs.isOpen) return;
    const T = this.teacher;
    this.approach = { phase: 'talk' };
    T.stop();
    const p = this.playerLocal();
    if (p) T.faceTo = Math.atan2(p.x - T.pos.x, p.z - T.pos.z);
    T.lookAt = this.playerLook(30);
    audio.voice(false, 16);
    let chosen = false;
    this.dialog({
      title: 'Professore di Tecnologia Musicale',
      subtitle: 'Laboratorio Musicale · Liceo Musicale',
      body: `${this.talkHtml(again ? TEXT.again : TEXT.invite)}
        <ul class="qz-facts"><li><span>📝</span><span>10 domande di Tecnologia Musicale</span></li><li><span>⏱</span><span>25 minuti di tempo</span></li><li><span>⭐</span><span>Con 7 o più risposte esatte: +5 Aura e ${formatMoney(QUIZ_PRIZE)}</span></li></ul>
        <div class="dlg-buttons"><button class="btn-solid" data-act="yes">Sì, partecipo volentieri</button><button class="btn-ghost" data-act="no">No, grazie, magari più tardi</button></div>`,
      handlers: {
        yes: () => { chosen = true; g.dialogs.close(); this.accept(); },
        no: () => { chosen = true; g.dialogs.close(); this.decline(); },
      },
      onClose: () => { if (!chosen) this.decline(); },
    });
  }

  decline() {
    const g = this.game;
    g.quizDeclinedDay = g.day;
    this.approach = { phase: 'idle' };
    this.say(TEXT.decline);
    this.later(1.4, () => this.teacherHome());
  }

  accept() {
    const g = this.game;
    if (this.mode !== 'invite' || !this.roster) return;
    const T = this.teacher;
    this.approach = null;
    // Multiplayer: se il PC che ti tocca l'ha già un amico, prendi quello di uno studente (che oggi resta a casa)
    const busy = this.friendPcs();
    if (busy.has(this.roster.seat)) {
      const k = this.roster.seats.findIndex((n) => !busy.has(n));
      if (k >= 0) {
        const seats = this.roster.seats.slice();
        const mine = seats[k];
        seats[k] = this.roster.seat;
        this.roster = { ...this.roster, seat: mine, seats };
      }
    }
    g.quizSession = {
      day: g.day, phase: 'walk', seat: this.roster.seat, roster: this.roster, labDoor: g.currentDoor, entered: 0, toClass: false,
    };
    this.mode = 'walk';
    if (this.crew) this.crew.hold = true;
    this.say(TEXT.accept);
    const route = [];
    if (T.pos.x < 3.95) route.push([2.8, 4.9]);
    route.push([4.3, 4.75], [8.2, 4.75], [8.45, 7.6], DOOR_WAIT);
    T.ignorePlayer = false;
    T.walkSpeed = TEACHER_SPEED;
    T.lookAt = null;
    T.go(route, () => { T.faceTo = -Math.PI / 2; T.lookAt = this.playerLook(9); });
    this.walkT = 0;
    this.remindT = 25;
    this.students.forEach((st, k) => {
      st.phase = 'queue';
      st.leaveAt = 4 + k * 0.85;
    });
  }

  updateWalkToClass(dt) {
    const g = this.game, ses = g.quizSession;
    if (!ses) return;
    this.walkT += dt;
    for (const st of this.students) {
      if (st.phase !== 'queue' || this.walkT < st.leaveAt) continue;
      st.phase = 'going';
      const gz = st.w.pos.z;
      st.w.go([[8.35, Math.min(8.2, Math.max(7.2, gz))], LAB_QUIZ.doorFront, LAB_QUIZ.doorSill], () => {
        st.phase = 'in';
        st.w.hide();
        ses.entered++;
        if (ses.entered === 1) audio.door();
      });
    }
    this.remindT -= dt;
    if (this.remindT <= 0) {
      this.remindT = 25;
      if (ses.entered >= 3 && !g.dialogs.isOpen) this.say(TEXT.come);
    }
  }

  /** In aula con il professore: la pseudo-porta 'quizroom' (stessa posizione della porta del laboratorio). */
  enterClass() {
    const g = this.game, ses = g.quizSession;
    if (!ses || g.transitioning || this.disposed) return;
    ses.toClass = true;
    const door = { ...ses.labDoor, type: 'quizroom', name: 'Aula di Tecnologia Musicale', parentDoor: ses.labDoor };
    g.switchInterior(door, ROOM_SPAWN).then((ok) => { if (!ok) ses.toClass = false; });
  }

  /** Ritorno dall'aula: il professore e la classe escono dalla porta dell'aula; gli studenti lasciano il laboratorio. */
  startBack(ses) {
    const g = this.game;
    g.quizSession = null;
    this.mode = 'correction';
    if (this.crew) this.crew.hold = true;
    this.parade = true;
    const T = this.teacher;
    T.hide();
    const sill = LAB_QUIZ.doorSill;
    this.students = ses.roster.looks.map((look, k) => {
      const w = this.addWalker(look, sill[0], sill[1], Math.PI, STUDENT_SPEED);
      w.hide();
      return { w, k, phase: 'wait', at: 1.0 + k * 0.6 };
    });
    this.backT = 0;
    this.later(0.25, () => {
      T.show(sill[0], sill[1], Math.PI);
      T.lookAt = null;
      T.go(TEACHER_BACK, () => { T.faceTo = HOME.f; T.lookAt = this.playerLook(5); });
      audio.door();
    });
    this.later(1.6, () => this.say(TEXT.back));
  }

  updateBack(dt) {
    this.backT += dt;
    const sill = LAB_QUIZ.doorSill;
    let left = 0;
    for (const st of this.students) {
      if (st.phase === 'wait') {
        left++;
        if (this.backT >= st.at) {
          st.phase = 'out';
          st.w.show(sill[0], sill[1], Math.PI);
          st.w.go(EXIT_LANE, () => { st.phase = 'gone'; st.w.hide(); });
        }
      } else if (st.phase === 'out') left++;
    }
    if (!left) {
      this.parade = false;
      if (this.crew) this.crew.hold = false;
    }
  }

  updateLab(dt) {
    if (this.mode === 'invite') this.updateApproach(dt);
    else if (this.mode === 'walk') this.updateWalkToClass(dt);
    if (this.parade) this.updateBack(dt);
    // Porta dell'aula computer: si apre quando qualcuno ci passa
    const D = this.labDoor;
    if (D) {
      const P = LAB_QUIZ.door;
      let open = false;
      for (const w of this.walkers) if (w.visible && Math.hypot(w.pos.x - P.x, w.pos.z - P.z) < 1.6) open = true;
      D.a += ((open ? D.open : 0) - D.a) * (1 - Math.exp(-7 * dt));
      D.pivot.rotation.y = D.a;
    }
  }

  considerLab(p, consider) {
    const F = LAB_QUIZ.doorFront;
    const dD = Math.hypot(p.x - F[0], p.z - F[1]);
    // La classe è già in aula e il professore aspetta accanto alla porta: entrare ha la precedenza
    if (this.mode === 'walk' && dD < 1.7) {
      consider(dD - 2, "entrare nell'aula computer", () => this.enterClass());
      return;
    }
    const T = this.teacher;
    const dT = T && T.visible ? Math.hypot(p.x - T.pos.x, p.z - T.pos.z) : 99;
    const dB = Math.hypot(p.x - BANCHETTO_FRONT[0], p.z - BANCHETTO_FRONT[1]);
    if (dT < 2.2 || dB < 1.5) {
      const d = Math.min(dT, dB + 0.2);
      const label = this.mode === 'correction' ? "chiedere al professore com'è andata" : 'parlare con il professore';
      consider(d, label, () => this.talkLab());
    }
    if (dD < 1.7) {
      consider(dD + 0.2, "aprire la porta dell'aula computer", () => {
        audio.error();
        this.game.toast("L'aula computer è chiusa a chiave: ci si entra con il professore per il quiz.", 3000);
      });
    }
  }

  talkLab() {
    const g = this.game;
    if (this.dlgOpen || g.dialogs.isOpen) return;
    if (this.mode === 'invite') {
      this.invite(g.quizDeclinedDay === g.day || !!this.invitedOnce);
      this.invitedOnce = true;
    } else if (this.mode === 'walk') this.say(TEXT.comeIn);
    else if (this.mode === 'correction') this.correction();
    else this.doneDialog();
  }

  /* ---------- Correzione al banchetto ---------- */
  correction() {
    const g = this.game, rec = this.school.pending;
    if (!rec) {
      this.doneDialog();
      return;
    }
    if (rec.inProgress) {
      rec.inProgress = false;
      rec.grade = gradeOf(rec.answers);
    }
    const T = this.teacher;
    const p = this.playerLocal();
    if (T && p && !T.path) T.faceTo = Math.atan2(p.x - T.pos.x, p.z - T.pos.z);
    audio.voice(false, 12);
    const check = (force = false) => {
      const input = document.getElementById('qz-name');
      const typed = input ? input.value.trim().replace(/\s+/g, ' ') : '';
      const warn = document.getElementById('qz-warn');
      if (!force && normName(typed) !== normName(rec.name)) {
        audio.error();
        if (warn) {
          warn.classList.remove('hidden');
          warn.textContent = typed
            ? `Il professore sfoglia i compiti: «Non trovo nessun compito a nome ${typed}. Sul foglio c'è scritto ${rec.name}: sei tu?»`
            : 'Scrivi il nome e il cognome che hai inserito nel quiz.';
        }
        const me = document.getElementById('qz-me');
        if (me && typed) me.classList.remove('hidden');
        return;
      }
      this.grading(rec);
    };
    this.dialog({
      title: 'Professore di Tecnologia Musicale',
      subtitle: 'Correzione del quiz · QUIZ TEC',
      body: `${this.talkHtml(TEXT.ask)}
        <label class="qz-field"><span>Nome e Cognome</span><input id="qz-name" type="text" maxlength="48" autocomplete="off" spellcheck="false" value="${esc(rec.name)}"></label>
        <p class="warn qz-warn hidden" id="qz-warn"></p>
        <div class="dlg-buttons"><button class="btn-solid" data-act="find">Ecco il mio nome</button><button class="btn-ghost hidden" id="qz-me" data-act="me">Sì, sono io</button></div>`,
      handlers: { find: () => check(false), me: () => check(true) },
      keyHandler: (e) => {
        if (e.code === 'Enter' || e.code === 'NumpadEnter') {
          e.preventDefault();
          check(false);
        }
      },
    });
    if (!g.touch || !g.touch.active) {
      setTimeout(() => {
        const input = document.getElementById('qz-name');
        if (input && !this.disposed) input.focus();
      }, 60);
    }
  }

  grading(rec) {
    const g = this.game;
    this.dialog({
      title: 'Professore di Tecnologia Musicale',
      subtitle: 'Correzione del quiz · QUIZ TEC',
      body: `${this.talkHtml("Vediamo un po'…")}<div class="qz-wait"><i></i><i></i><i></i></div>`,
      locked: true,
    });
    audio.click();
    this.later(0.55, () => audio.click());
    this.later(1.2, () => {
      if (!g.dialogs.isOpen || !this.dlgOpen) return;
      this.applyResult(rec);
      this.showSheet(rec, true);
    });
  }

  /** Esito applicato una volta sola: voto, premi (7-10: +5 Aura esatta e € 500), statistiche, salvataggio. */
  applyResult(rec) {
    const g = this.game, st = g.state, sc = this.school;
    if (sc.pending !== rec) return;
    sc.pending = null;
    rec.grade = gradeOf(rec.answers);
    rec.passed = rec.grade >= PASS_GRADE;
    rec.inProgress = false;
    sc.last = rec;
    sc.count = (sc.count || 0) + 1;
    if (rec.passed) sc.passed = (sc.passed || 0) + 1;
    sc.best = Math.max(sc.best || 0, rec.grade);
    if (rec.passed) {
      st.changeAura(QUIZ_AURA, 'Quiz di Tecnologia Musicale superato', true);
      st.cash += QUIZ_PRIZE;
      st.changeHappiness(4, 'Quiz di Tecnologia Musicale superato');
      audio.cash();
    } else {
      st.changeHappiness(-2, 'Quiz di Tecnologia Musicale non superato');
    }
    this.mode = 'done';
    g.autosaver.saveNow();
  }

  sheetHtml(rec) {
    const grade = gradeOf(rec.answers);
    const passed = grade >= PASS_GRADE;
    const rows = QUIZ_TEC.map((q, i) => {
      const a = rec.answers ? rec.answers[i] : -1;
      const ok = a === q.ok;
      const cls = a == null || a < 0 ? 'na' : ok ? 'ok' : 'ko';
      const mine = cls === 'na'
        ? '<p class="qz-ans"><em>Nessuna risposta</em></p>'
        : `<p class="qz-ans"><span>La tua risposta:</span> <b data-notr>${LETTERS[a]}.</b> <span>${esc(q.a[a])}</span></p>`;
      const right = ok ? '' : `<p class="qz-right"><span>Risposta corretta:</span> <b data-notr>${LETTERS[q.ok]}.</b> <span>${esc(q.a[q.ok])}</span></p>`;
      return `<li class="${cls}"><span class="qz-mark" data-notr>${cls === 'na' ? '–' : ok ? '✔' : '✘'}</span><div class="qz-row"><p class="qz-q"><b data-notr>${i + 1}.</b> <span>${esc(q.q)}</span></p>${mine}${right}</div></li>`;
    }).join('');
    const comment = COMMENTS.find(([min]) => grade >= min)[1];
    const reward = passed
      ? `<div class="qz-reward ok"><b data-notr>+${QUIZ_AURA}</b> <span>Aura</span> · <b data-notr>+${formatMoney(QUIZ_PRIZE)}</b></div>`
      : `<div class="qz-reward ko"><span>Per il premio servono almeno ${PASS_GRADE} risposte esatte. Riprova domani!</span></div>`;
    return `<div class="qz-sheet">
        <div class="qz-sheet-head">
          <div class="qz-sheet-title"><b>QUIZ TEC</b><span>Verifica di Tecnologia Musicale</span>
            <span class="qz-who"><span>Studente:</span> <b data-notr>${esc(rec.name)}</b></span><span class="qz-date">${esc(rec.date || '')}</span></div>
          <div class="qz-grade ${passed ? 'ok' : 'ko'}"><small>Voto</small><b data-notr>${grade}</b><small data-notr>/10</small></div>
        </div>
        <ol class="qz-rows">${rows}</ol>
        <p class="qz-comment">${esc(comment)}</p>
        ${reward}
      </div>`;
  }

  showSheet(rec, fresh) {
    const g = this.game;
    const passed = gradeOf(rec.answers) >= PASS_GRADE;
    this.dialog({
      title: 'Professore di Tecnologia Musicale',
      subtitle: fresh ? 'Correzione del quiz · QUIZ TEC' : 'Ultima correzione · QUIZ TEC',
      wide: true,
      body: `${this.sheetHtml(rec)}<div class="dlg-buttons"><button class="btn-solid" data-act="ok">Grazie, prof!</button></div>`,
      handlers: { ok: () => g.dialogs.close() },
      onClose: () => {
        if (!fresh) return;
        this.say(passed ? 'Complimenti, davvero un bel compito!' : 'Non ti abbattere: ripassa un po\' e domani riprova.');
        // Giorno nuovo durante la visita: il quiz di oggi è di nuovo disponibile
        if (this.school.day !== g.day && this.mode === 'done' && !this.students.length) this.openInvite('idle');
      },
    });
    if (fresh) {
      g.dialogs.refreshWallet();
      if (passed) g.toast(`Quiz superato con ${gradeOf(rec.answers)}/10: +${QUIZ_AURA} Aura e ${formatMoney(QUIZ_PRIZE)}!`, 3600);
    }
  }

  doneDialog() {
    const g = this.game, sc = this.school;
    this.dialog({
      title: 'Professore di Tecnologia Musicale',
      subtitle: 'Laboratorio Musicale · Liceo Musicale',
      body: `${this.talkHtml(TEXT.done)}
        ${sc.last ? `<p class="qz-best"><span>Il tuo miglior voto:</span> <b data-notr>${sc.best}/10</b> · <span>Quiz svolti:</span> <b data-notr>${sc.count}</b> · <span>Superati:</span> <b data-notr>${sc.passed}</b></p>` : ''}
        <div class="dlg-buttons">${sc.last ? '<button class="btn-solid" data-act="review">Rivedi l\'ultima correzione</button>' : ''}<button class="btn-ghost" data-act="bye">Arrivederci, prof!</button></div>`,
      handlers: {
        review: () => { g.dialogs.close(); if (sc.last && Array.isArray(sc.last.answers)) this.showSheet(sc.last, false); },
        bye: () => g.dialogs.close(),
      },
    });
  }

  /* =====================================================================
     Aula computer: classe, professore, posto del giocatore, PC e QUIZ TEC
     ===================================================================== */
  initClass() {
    const g = this.game;
    this.R = this.I.quizRoom || null;
    this.door = g.currentDoor;
    const ses = g.quizSession;
    this.parentDoor = (this.door && this.door.parentDoor) || (ses && ses.labDoor) || null;
    this.pc = {
      on: false, view: 'off', bootT: 0, shutT: 0, app: false, min: false, stage: 'login', q: 0,
      left: QUIZ_MINUTES * 60, started: false, popup: null, cur: { x: 0.62, y: 0.55 },
    };
    this.holdT = 0;
    this.reachK = 0;
    this.typeT = 0;
    this.clickT = 0;
    this.scrDirty = true;
    this.scrAcc = 0;
    this.lastSec = -1;
    this.cls = { t: 0, started: false, remind: 24, spawnT: 0.3, next: 0, keyT: 0.5, humT: 0, chatT: 35 };
    this.ended = false;
    this.submitted = false;
    this.leaving = false;
    this.freeT = 0;
    if (!this.R) return;
    this.makeScreens();
    this.buildPcUi();
    if (!ses || ses.day !== g.day || (ses.phase !== 'walk' && ses.phase !== 'class')) {
      if (ses) g.quizSession = null;
      this.session = null;
      return;
    }
    this.session = ses;
    ses.phase = 'class';
    this.roster = ses.roster;
    this.mySeat = STATIONS[ses.seat - 1];
    this.teacher = this.addWalker(TEACHER_LOOK, TEACH_SPOT[0], TEACH_SPOT[1], Math.PI, TEACHER_SPEED);
    this.teacher.faceTo = Math.PI;
    this.teacher.lookAt = this.playerLook(9);
    this.tc = { state: 'intro', t: 0, n: 0, after: null, patrolAt: 60 };
    this.students = this.roster.looks.map((look, k) => {
      const seat = STATIONS[this.roster.seats[k] - 1];
      const w = this.addWalker(look, DOOR_SILL[0], DOOR_SILL[1], Math.PI, STUDENT_SPEED);
      const st = {
        w, k, seat, phase: 'hidden', pc: 'off', pcT: 0, bootAt: 1 + Math.random() * 2, quizAt: 2 + Math.random() * 6,
        v: k % 3, nextV: 15 + Math.random() * 25, act: 'mouse', actT: Math.random() * 3, doneAt: 0, offAt: 0,
      };
      if (k < ses.entered) this.placeSeated(st);
      else w.hide();
      return st;
    });
    this.cls.next = Math.min(ses.entered, STUDENTS);
    this.marker = markerSprite(this.mySeat.n);
    this.I.group.add(this.marker);
    this.later(0.8, () => this.say(TEXT.enter));
    this.later(4.6, () => this.say(`Tu siediti al PC numero ${this.mySeat.n}: è quello con il numero sulla targhetta. Per accenderlo tieni premuto il pulsante.`));
  }

  makeScreens() {
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 360;
    this.scrG = c.getContext('2d');
    this.scrTex = new THREE.CanvasTexture(c);
    this.scrTex.colorSpace = THREE.SRGBColorSpace;
    this.scrMat = new THREE.MeshBasicMaterial({ map: this.scrTex, toneMapped: false, color: 0xe6e6e6 });
    this.bootMat = studentBootMaterial();
  }

  setChair(seat, lz) {
    const p = seatPoint(seat, 0, 0, lz, _cp);
    if (seat === TSEAT) this.R.teacherChair.set(p.x, p.z, seat.f);
    else this.R.chairs.set(seat.n - 1, p.x, p.z, seat.f);
  }

  /**
   * Multiplayer: numeri dei PC dell'aula tenuti dagli amici ("pc:<n>"), sia in laboratorio con il professore sia già
   * in aula (stessa porta del laboratorio).
   */
  friendPcs() {
    const g = this.game, out = new Set();
    const d = g.currentDoor;
    if (!d) return out;
    const lab = d.parentDoor || d;
    const at = `${Math.round(lab.x)},${Math.round(lab.z)}`;
    for (const area of [`i:music@${at}`, `i:quizroom@${at}`]) {
      for (const sl of friendSlots(g, 'pc:', area).keys()) {
        const n = parseInt(sl.slice(3), 10);
        if (n >= 1 && n <= STATIONS.length) out.add(n);
      }
    }
    return out;
  }

  /** Studente che oggi non viene: il suo PC l'ha preso un amico della stanza. */
  absentStudent(st) {
    if (st.phase === 'seated') {
      this.setStudentScreen(st, this.R.M.scrOff);
      this.setLed(st.seat.n, false);
      st.pc = 'off';
    }
    st.w.hide();
    st.phase = 'gone';
  }

  setStudentScreen(st, mat) {
    this.R.screens[st.seat.n - 1].material = mat;
  }

  setLed(n, on) {
    this.R.leds[n - 1].material = on ? this.R.M.ledOn : this.R.M.ledOff;
  }

  /** Studente già seduto al suo posto con il computer acceso (era entrato in aula prima del giocatore). */
  placeSeated(st) {
    const w = st.w, seat = st.seat;
    w.show(seat.ax, seat.az, seat.f);
    const m = new SeatMotion(seat, w, true, (lz) => this.setChair(seat, lz), null);
    m.frame(m.stages.length - 1, 1, 0);
    w.motion = null;
    st.phase = 'seated';
    st.pc = 'desk';
    st.pcT = 0;
    this.setStudentScreen(st, this.R.scr.desk);
    this.setLed(seat.n, true);
  }

  studentSit(st) {
    if (this.ended) {
      this.studentLeave(st);
      return;
    }
    st.phase = 'sitting';
    st.w.motion = new SeatMotion(st.seat, st.w, true, (lz) => this.setChair(st.seat, lz), () => {
      st.phase = 'seated';
      st.pcT = 0;
    });
  }

  studentStand(st) {
    st.phase = 'standing';
    st.w.lookAt = null;
    st.w.motion = new SeatMotion(st.seat, st.w, false, (lz) => this.setChair(st.seat, lz), () => this.studentLeave(st));
  }

  studentLeave(st) {
    st.phase = 'leave';
    st.w.go(pathToDoor(st.seat), () => { st.phase = 'gone'; st.w.hide(); });
  }

  /** Fine del quiz mentre lo studente stava ancora andando al posto: torna indietro per la stessa strada. */
  studentTurnBack(st) {
    const w = st.w, path = pathToSeat(st.seat);
    const back = [];
    for (let i = Math.min(w.seg, path.length) - 1; i >= 0; i--) back.push(path[i]);
    back.push(DOOR_SILL);
    st.phase = 'leave';
    w.go(back, () => { st.phase = 'gone'; w.hide(); });
  }

  updateStudent(st, dt) {
    if (st.phase !== 'seated') return;
    const w = st.w, cls = this.cls, R = this.R;
    st.pcT += dt;
    if (st.pc === 'off' && !this.ended && st.pcT > st.bootAt) {
      st.pc = 'boot';
      st.pcT = 0;
      this.setStudentScreen(st, this.bootMat);
      this.setLed(st.seat.n, true);
    } else if (st.pc === 'boot' && st.pcT > 4.5) {
      st.pc = 'desk';
      st.pcT = 0;
      this.setStudentScreen(st, R.scr.desk);
    } else if (st.pc === 'desk' && cls.started && !this.ended && st.pcT > st.quizAt) {
      st.pc = 'quiz';
      st.pcT = 0;
      this.setStudentScreen(st, R.scr.quiz[st.v]);
    } else if (st.pc === 'quiz' && st.pcT > st.nextV) {
      st.pcT = 0;
      st.v = (st.v + 1 + Math.floor(Math.random() * 2)) % 3;
      st.nextV = 15 + Math.random() * 25;
      this.setStudentScreen(st, R.scr.quiz[st.v]);
    }
    // Mani: digita, usa il mouse o si ferma a pensare
    st.actT -= dt;
    if (st.actT <= 0) {
      st.actT = 1 + Math.random() * 4;
      st.act = pick(['type', 'mouse', 'mouse', 'think']);
    }
    const d = w.desk;
    if (d) {
      const k = 1 - Math.exp(-6 * dt);
      const on = st.pc === 'quiz' || st.pc === 'desk';
      d.keys += ((on && st.act === 'type' ? 0.9 : 0.06) - d.keys) * k;
      d.mouse += ((on && st.act === 'mouse' ? 0.8 : 0.05) - d.mouse) * k;
      d.headX += ((st.act === 'think' ? 0.05 : 0.18) - d.headX) * k;
    }
    // Fine del quiz: test consegnato, computer spento, ci si alza
    if (this.ended) {
      if (st.pc !== 'done' && st.pc !== 'off' && cls.t >= st.doneAt) {
        st.pc = 'done';
        this.setStudentScreen(st, R.scr.done);
      }
      if (cls.t >= st.offAt) {
        st.pc = 'off';
        this.setStudentScreen(st, R.M.scrOff);
        this.setLed(st.seat.n, false);
        this.studentStand(st);
      }
    }
  }

  /* ---------- Professore in aula ---------- */
  teacherSit() {
    const T = this.teacher, tc = this.tc;
    tc.state = 'sitting';
    T.lookAt = null;
    T.motion = new SeatMotion(TSEAT, T, true, (lz) => this.setChair(TSEAT, lz), () => {
      tc.state = 'desk';
      tc.t = 0;
      tc.patrolAt = 45 + Math.random() * 30;
      if (tc.after === 'end') {
        tc.after = null;
        this.teacherEnd();
      }
    });
  }

  teacherStand(next) {
    const T = this.teacher, tc = this.tc;
    tc.state = 'standing';
    T.motion = new SeatMotion(TSEAT, T, false, (lz) => this.setChair(TSEAT, lz), () => next());
  }

  teacherPatrol() {
    const T = this.teacher, tc = this.tc;
    tc.state = 'patrol';
    tc.n++;
    T.walkSpeed = PATROL_SPEED;
    T.lookAt = () => this.nearestStudent(T);
    T.go(PATROLS[tc.n % PATROLS.length], () => {
      T.walkSpeed = TEACHER_SPEED;
      if (this.ended) this.teacherEnd();
      else this.teacherSit();
    });
    if (Math.random() < 0.6) {
      this.later(4 + Math.random() * 6, () => { if (!this.ended && tc.state === 'patrol') this.say(pick(PATROL_LINES)); });
    }
  }

  nearestStudent(T) {
    let best = null, bd = 2.6;
    for (const st of this.students) {
      if (st.phase !== 'seated') continue;
      const d = Math.hypot(st.w.pos.x - T.pos.x, st.w.pos.z - T.pos.z);
      if (d < bd) { bd = d; best = st.w.pos; }
    }
    return best;
  }

  /** Percorso sicuro (lungo i corridoi) dalla posizione del professore a un punto davanti alla cattedra. */
  classRoute(T, target) {
    const out = [];
    if (T.pos.z < 2.9) {
      out.push([T.pos.x, CROSS_Z]);
      if (T.pos.x < 1.5) out.push([1.8, CROSS_Z]);
    } else if (T.pos.x < 1.2 && T.pos.z > 4.0) out.push([1.3, 4.95]);
    out.push(target);
    return out;
  }

  /** Fine del quiz: il professore si alza (se seduto) e aspetta la classe accanto alla porta. */
  teacherEnd() {
    const T = this.teacher, tc = this.tc;
    const go = () => {
      tc.state = 'door';
      T.walkSpeed = TEACHER_SPEED;
      T.lookAt = this.playerLook(9);
      T.go(this.classRoute(T, CLASS_WAIT), () => { T.faceTo = Math.PI; });
    };
    if (tc.state === 'desk') this.teacherStand(go);
    else if (tc.state === 'sitting') tc.after = 'end';
    else if (tc.state === 'standing') T.motion.onDone = go;
    else if (tc.state !== 'door') go();
  }

  updateTeacherClass(dt) {
    const T = this.teacher, tc = this.tc;
    if (!T) return;
    tc.t += dt;
    if (tc.state === 'intro' && this.cls.started && tc.t > 8) {
      tc.state = 'toDesk';
      T.lookAt = null;
      T.go(this.classRoute(T, DESK_SPOT).concat([[TSEAT.ax, TSEAT.az]]), () => this.teacherSit());
    } else if (tc.state === 'desk' && !this.ended && tc.t > tc.patrolAt) {
      this.teacherStand(() => this.teacherPatrol());
    }
  }

  /* ---------- Il giocatore si siede / si alza ---------- */
  playerWho() {
    const pl = this.game.player, u = pl.mesh.userData, O = this.O, v = this._v || (this._v = new THREE.Vector3());
    return {
      s: u.scale,
      hipH: u.hipHeight,
      facing: pl.facing,
      stand: (x, z, facing, speed) => {
        pl.workState = null;
        pl.deskPose = null;
        pl.poseSpeed = speed;
        pl.setPose('stand', v.set(O.x + x, O.y, O.z + z), facing);
      },
      sitPose: (x, y, z, facing, desk) => {
        pl.poseSpeed = 0;
        pl.workState = 'type';
        pl.deskPose = desk;
        pl.setPose('sit', v.set(O.x + x, O.y + y, O.z + z), facing);
      },
      sound: (dur) => audio.chairRoll(dur, 0.07),
    };
  }

  sitPlayer() {
    const g = this.game, pl = g.player, seat = this.mySeat;
    if (!seat || this.seated || this.motion || g.transitioning || g.driving || this.ended) return;
    const f = pl.feet;
    const dx = f.x - this.O.x - seat.x, dz = f.z - this.O.z - seat.z;
    const c = Math.cos(seat.f), s = Math.sin(seat.f);
    const from = [dx * c - dz * s, dx * s + dz * c];
    pl.aiming = false;
    pl.setPhysicsEnabled(false);
    this.busy = true;
    g.hud.hidePrompt();
    this.motion = new SeatMotion(seat, this.playerWho(), true, (lz) => this.setChair(seat, lz), () => this.playerSeated(), from);
  }

  playerSeated() {
    const g = this.game, seat = this.mySeat;
    this.motion = null;
    this.busy = false;
    this.seated = true;
    this.pDesk = g.player.deskPose;
    this.prevFP = g.rig.firstPerson;
    this.fpActive = true;
    g.rig.firstPerson = true;
    g.rig.yaw = seat.f + Math.PI;
    g.rig.pitch = 0.12;
    g.rig.yawLimit = { center: seat.f + Math.PI, range: 1.45 };
    if (!this.pc.on && !this.holdHint) {
      this.holdHint = true;
      g.toast('Tieni premuto E per accendere il computer.', 2800);
    }
  }

  requestStand() {
    const g = this.game;
    if (!this.seated || this.motion) return;
    const rec = this.school.pending;
    if (this.session && rec && rec.inProgress) {
      g.toast('Durante la verifica non ci si alza: consegna prima il test.', 2800);
      return;
    }
    if (this.ended || this.submitted) return;
    this.standPlayer();
  }

  standPlayer() {
    const g = this.game, seat = this.mySeat;
    if (!this.seated || this.motion) return;
    this.closeOverlay(true);
    this.seated = false;
    this.fpActive = false;
    this.holdT = 0;
    g.hud.setProgress(null);
    g.rig.yawLimit = null;
    g.rig.firstPerson = !!this.prevFP;
    this.busy = true;
    const who = this.playerWho();
    who.facing = seat.f;
    this.motion = new SeatMotion(seat, who, false, (lz) => this.setChair(seat, lz), () => this.playerStood());
  }

  playerStood() {
    const g = this.game, pl = g.player, seat = this.mySeat;
    this.motion = null;
    this.busy = false;
    this.pDesk = null;
    pl.workState = null;
    pl.deskPose = null;
    pl.poseSpeed = 0;
    const facing = pl.facing;
    pl.setPose('auto');
    pl.setPhysicsEnabled(true);
    pl.setPosition(this.O.x + seat.ax, this.O.y, this.O.z + seat.az, facing);
    // Chi giocava in prima persona ci torna appena in piedi
    if (this.prevFP) g.rig.firstPerson = true;
  }

  /** Occhi del giocatore seduto (prima persona al PC). */
  eyeWorld() {
    const pl = this.game.player, u = pl.mesh.userData;
    pl.mesh.updateMatrixWorld(true);
    return u.head.localToWorld(_eye.set(0, SKELETON.eyeY, SKELETON.eyeZ));
  }

  /** Seduti: mani su tastiera e mouse (si muovono quando scrivi o clicchi), braccio verso il pulsante tenendo premuto E. */
  updateSeatedPose(dt) {
    const d = this.pDesk;
    if (!d || !this.seated || this.motion) return;
    const s = this.game.player.mesh.userData.scale;
    this.reachK += ((this.holdT > 0 ? 1 : 0) - this.reachK) * (1 - Math.exp(-8 * dt));
    deskHands(d, s, SEAT_HIP_Y, 0, 1);
    if (this.reachK > 0.002) {
      const r = this.reachK;
      d.armR[0] = lerp(d.armR[0], 0.45 / s, r);
      d.armR[1] = lerp(d.armR[1], (0.36 - SEAT_HIP_Y) / s, r);
      d.armR[2] = lerp(d.armR[2], (KNEE + 0.1) / s, r);
    }
    d.rec = -0.08 - 0.32 * this.reachK;
    const k = 1 - Math.exp(-10 * dt);
    this.typeT -= dt;
    this.clickT -= dt;
    d.keys += ((this.typeT > 0 ? 0.9 : 0.04) - d.keys) * k;
    d.mouse += ((this.clickT > 0 ? 0.9 : 0.06) - d.mouse) * k;
  }

  considerClass(p, consider) {
    const ses = this.session;
    if (ses && ses.phase === 'class' && this.mySeat && !this.ended && !this.seated && !this.motion) {
      const s = this.mySeat;
      const d = Math.hypot(p.x - s.ax, p.z - s.az);
      if (d < 1.0) consider(d - 0.3, `sederti al PC ${s.n}`, () => this.sitPlayer());
    }
    const T = this.teacher;
    if (T && T.visible) {
      const d = Math.hypot(p.x - T.pos.x, p.z - T.pos.z);
      if (d < 1.8) consider(d + 0.1, 'parlare con il professore', () => this.teacherTalkClass());
    }
  }

  teacherTalkClass() {
    if (!this.session) this.say(TEXT.empty);
    else if (this.ended) this.say(TEXT.follow);
    else if (this.school.pending && this.school.pending.inProgress) this.say(TEXT.silence);
    else this.say(`Il tuo posto è il PC ${this.mySeat.n}. Siediti e tieni premuto il pulsante per accenderlo.`);
  }

  /** Seduti al PC: [E] accende (tenendo premuto) o usa il computer, [F] ci si alza. */
  considerSeated(consider, setF) {
    if (!this.seated || this.motion || this.kind !== 'quizroom') return;
    // Tenendo premuto E si vede solo la barra dell'accensione (nessun prompt sovrapposto)
    if (this.holdT > 0) return;
    const pc = this.pc;
    if (!pc.on && !this.ended) consider(0, 'accendere il PC (tieni premuto)', () => {});
    else if (pc.view === 'os') consider(0, 'usare il PC', () => this.openOverlay());
    // Durante la verifica non ci si alza (si consegna dal PC): niente [F] finché il test è aperto
    const rec = this.school.pending;
    if (!this.ended && !this.submitted && !(this.session && rec && rec.inProgress)) setF('alzarti dal PC', () => this.requestStand());
  }

  exitLabel() {
    if (this.kind !== 'quizroom') return null;
    const ses = this.session;
    if (!ses) return 'tornare al laboratorio';
    if (ses.phase === 'end' || this.ended) return 'tornare al laboratorio con la classe';
    if (this.school.pending && this.school.pending.inProgress) return "uscire dall'aula";
    return "uscire dall'aula (rinunci al quiz)";
  }

  requestExit() {
    const g = this.game, ses = this.session;
    if (g.transitioning || this.leaving || this.dlgOpen) return;
    if (!ses || this.ended) {
      this.leaveToLab();
      return;
    }
    if (this.school.pending && this.school.pending.inProgress) {
      g.toast('Prima il quiz, poi si torna al laboratorio.', 2600);
      this.say(TEXT.noLeave);
      return;
    }
    this.dialog({
      title: 'Professore di Tecnologia Musicale',
      subtitle: 'Aula di Tecnologia Musicale',
      body: `${this.talkHtml(TEXT.leaveEarly)}<div class="dlg-buttons"><button class="btn-solid" data-act="stay">Resto e faccio il quiz</button><button class="btn-ghost" data-act="quit">Rinuncio al quiz</button></div>`,
      handlers: {
        stay: () => g.dialogs.close(),
        quit: () => { g.dialogs.close(); this.renounce(); },
      },
    });
  }

  renounce() {
    const g = this.game;
    g.quizDeclinedDay = g.day;
    if (this.session) this.session.phase = 'quit';
    this.leaveToLab();
  }

  /** Si torna al laboratorio (accanto alla porta dell'aula) insieme alla classe. */
  leaveToLab() {
    const g = this.game;
    if (this.leaving || g.transitioning) return;
    this.leaving = true;
    if (this.session && this.session.phase !== 'quit') this.session.phase = 'back';
    const door = this.parentDoor;
    if (!door) {
      // Nessun laboratorio da cui si è entrati (caso limite): si esce in strada
      g.exitBuilding();
      return;
    }
    g.switchInterior(door, LAB_QUIZ.back).then((ok) => { if (!ok && !this.disposed) this.leaving = false; });
  }

  /* ---------- PC del giocatore: accensione, schermo 3D, spegnimento ---------- */
  powerOn() {
    const pc = this.pc;
    pc.on = true;
    pc.view = 'boot';
    pc.bootT = 0;
    audio.pcPower();
    this.setLed(this.mySeat.n, true);
    this.R.screens[this.mySeat.n - 1].material = this.scrMat;
    this.scrDirty = true;
    this.drawScreen();
  }

  shutdownPc() {
    const pc = this.pc;
    if (!pc.on) return;
    pc.view = 'shutdown';
    pc.shutT = 0;
    pc.app = false;
    audio.osShutdown();
    this.scrDirty = true;
  }

  drawScreen() {
    const g = this.scrG, W = 640, H = 360, pc = this.pc, s = W / 640;
    const clock = this.game.clockText();
    if (pc.view === 'boot') drawBoot(g, W, H, pc.bootT, this.mySeat.n, [2, 5, 7, 11, 14, 17].includes(this.mySeat.n));
    else if (pc.view === 'shutdown') drawShutdown(g, W, H, pc.shutT);
    else if (pc.view === 'os') {
      if (pc.app && !pc.min) {
        drawWallpaper(g, W, H);
        const rec = this.school.pending;
        const running = !!(rec && rec.inProgress && pc.started);
        drawQuizWindow(g, W, H, {
          view: pc.stage, q: pc.q, answers: rec ? rec.answers : [], timer: running ? fmtClock(pc.left) : '',
          late: running && pc.left <= 300, name: `${this.loginFirst || ''} ${this.loginLast || ''}`.trim(),
        }, QUIZ_TEC);
        drawTaskbar(g, W, H, clock, 'QUIZ TEC');
      } else {
        drawDesktop(g, W, H, clock);
        if (pc.app) drawTaskbar(g, W, H, clock, 'QUIZ TEC');
      }
      if (pc.popup) drawPopup(g, W, H, `${pc.popup.icon} ${tr(pc.popup.name)}`, tr(pc.popup.text));
      drawCursor(g, pc.cur.x * W, pc.cur.y * H, s);
    }
    this.scrTex.needsUpdate = true;
  }

  updatePc(dt) {
    const pc = this.pc, g = this.game;
    // Tenere premuto E per accendere: barra di avanzamento e braccio verso il pulsante del computer
    if (this.seated && !this.motion && !pc.on && !this.ended) {
      const holding = g.blockingUis() === 0 && g.input.enabled && g.input.keys.has('KeyE') && !g.paused;
      if (holding) {
        this.holdT += dt;
        g.hud.setProgress(Math.min(1, this.holdT / HOLD_SECONDS), 'Accensione del PC…');
        if (this.holdT >= HOLD_SECONDS) {
          this.holdT = 0;
          g.hud.setProgress(null);
          this.powerOn();
        }
      } else if (this.holdT > 0) {
        this.holdT = 0;
        g.hud.setProgress(null);
      }
    }
    if (pc.view === 'boot') {
      const t0 = pc.bootT;
      pc.bootT += dt;
      if (t0 < 0.6 && pc.bootT >= 0.6) audio.pcBeep();
      if (t0 < 4.8 && pc.bootT >= 4.8) audio.osChime();
      if (pc.bootT >= 6) {
        pc.view = 'os';
        if (this.seated && !this.motion && g.blockingUis() === 0 && !g.transitioning) this.openOverlay();
      }
      this.scrDirty = true;
    } else if (pc.view === 'shutdown') {
      pc.shutT += dt;
      if (pc.shutT >= 2.2) {
        pc.view = 'off';
        pc.on = false;
        this.R.screens[this.mySeat.n - 1].material = this.R.M.scrOff;
        this.setLed(this.mySeat.n, false);
      }
      this.scrDirty = true;
    }
    // Conto alla rovescia di 25 minuti (si ferma solo in pausa); allo scadere il test si consegna da solo
    const rec = this.school.pending;
    if (rec && rec.inProgress && pc.started) {
      const before = pc.left;
      pc.left -= dt;
      if (before > 300 && pc.left <= 300) this.say(TEXT.five);
      if (before > 60 && pc.left <= 60) this.say(TEXT.one);
      if (pc.left <= 0) {
        pc.left = 0;
        this.finishQuiz(true);
      }
      const sec = Math.ceil(pc.left);
      if (sec !== this.lastSec) {
        this.lastSec = sec;
        this.updateTimerUi();
        this.scrDirty = true;
      }
    }
    this.scrAcc += dt;
    if (pc.view !== 'off' && ((this.scrDirty && this.scrAcc > 1 / 15) || this.scrAcc > 1)) {
      this.scrAcc = 0;
      this.scrDirty = false;
      this.drawScreen();
    }
  }

  /* ---------- Finestra del PC (sovrapposta al monitor, prima persona) ---------- */
  buildPcUi() {
    const old = document.getElementById('pc-ui');
    if (old) old.remove();
    const root = document.createElement('div');
    root.id = 'pc-ui';
    root.className = 'hidden';
    const icons = DESK_ICONS.map((ic) => `<button class="pc-ico${ic.main ? ' main' : ''}" data-act="icon" data-id="${ic.id}"><span class="pc-ico-img" style="--c:${ic.color}">${ic.icon}</span><span class="pc-ico-name">${esc(ic.name)}</span></button>`).join('');
    root.innerHTML = `
      <div class="pc-stage">
        <div class="pc-frame">
          <div class="pc-screen">
            <div class="pc-wall" aria-hidden="true"><span>LICEO MUSICALE</span></div>
            <div class="pc-icons">${icons}</div>
            <section class="pc-win hidden">
              <header class="pc-bar"><span class="pc-bar-ico">📝</span><b>QUIZ TEC</b><span class="pc-bar-sub">Tecnologia Musicale</span><span class="pc-timer hidden" data-notr></span><button class="pc-min" data-act="min" title="Riduci a icona">—</button></header>
              <div class="pc-body"></div>
            </section>
            <div class="pc-pop hidden"></div>
            <footer class="pc-task"><span class="pc-start">♪</span><button class="pc-chip hidden" data-act="chip">📝 QUIZ TEC</button><span class="pc-clock" data-notr></span></footer>
          </div>
          <div class="pc-brand"><span>PARADISE</span><i></i></div>
        </div>
        <button class="pc-leave" data-act="leave">⤺ Allontanati dallo schermo <kbd>Esc</kbd></button>
      </div>`;
    document.body.appendChild(root);
    this.root = root;
    this.el = {
      screen: root.querySelector('.pc-screen'),
      win: root.querySelector('.pc-win'),
      timer: root.querySelector('.pc-timer'),
      body: root.querySelector('.pc-body'),
      pop: root.querySelector('.pc-pop'),
      chip: root.querySelector('.pc-chip'),
      clock: root.querySelector('.pc-clock'),
    };
    let pill = document.getElementById('quiz-timer');
    if (!pill) {
      pill = document.createElement('div');
      pill.id = 'quiz-timer';
      document.body.appendChild(pill);
    }
    pill.className = 'hidden';
    pill.innerHTML = '<span>QUIZ TEC</span><b data-notr></b>';
    this.pill = pill;
    this.pillTime = pill.querySelector('b');
    this._onPcClick = (e) => this.onPcClick(e);
    this._onPcMove = (e) => {
      const r = this.el.screen.getBoundingClientRect();
      if (!r.width) return;
      this.pc.cur.x = clamp01((e.clientX - r.left) / r.width);
      this.pc.cur.y = clamp01((e.clientY - r.top) / r.height);
      this.scrDirty = true;
    };
    this._onPcInput = (e) => {
      if (e.target.id === 'pcq-first') this.loginFirst = e.target.value;
      if (e.target.id === 'pcq-last') this.loginLast = e.target.value;
      this.typeT = 0.45;
      this.scrDirty = true;
    };
    this._onPcKey = (e) => this.onPcKey(e);
    root.addEventListener('click', this._onPcClick);
    root.addEventListener('pointermove', this._onPcMove);
    root.addEventListener('input', this._onPcInput);
    window.addEventListener('keydown', this._onPcKey);
  }

  openOverlay() {
    const g = this.game, pc = this.pc;
    if (this.overlayOpen || !this.seated || this.disposed || !this.root || pc.view !== 'os') return;
    if (g.blockingUis() > 0) return;
    this.overlayOpen = true;
    g.openUi('pc');
    g.hud.hidePrompt();
    this.root.classList.remove('hidden');
    this.renderPc(true);
    this.ensureCamOverride();
    audio.mouseClick();
    if (pc.app && !pc.min && pc.stage === 'login') this.focusLogin();
  }

  closeOverlay(immediate = false) {
    const g = this.game;
    if (!this.overlayOpen) return;
    this.overlayOpen = false;
    if (this.root) {
      const a = document.activeElement;
      if (a && this.root.contains(a)) a.blur();
      this.root.classList.add('hidden');
    }
    g.closeUi('pc');
    this.updateTimerUi();
    if (immediate && this.camOv) {
      this.camOv.k = 0;
      this.camOv.fov = null;
      if (g.cameraOverride === this.camOv) g.cameraOverride = null;
    }
  }

  focusLogin() {
    if (this.game.touch && this.game.touch.active) return;
    setTimeout(() => {
      if (this.disposed || !this.overlayOpen) return;
      const a = this.root.querySelector('#pcq-first'), b = this.root.querySelector('#pcq-last');
      const t = a && !a.value ? a : b && !b.value ? b : a;
      if (t) t.focus();
    }, 60);
  }

  ensureCamOverride() {
    const g = this.game;
    if (!this.camOv) {
      const ov = (dt, cam) => this.camZoom(dt, cam);
      ov.k = 0;
      ov.fov = null;
      this.camOv = ov;
    }
    g.cameraOverride = this.camOv;
  }

  /** Con la finestra del PC aperta la camera si avvicina al monitor (teleobiettivo), poi torna sugli occhi. */
  camZoom(dt, cam) {
    const ov = this.camOv, g = this.game;
    const want = this.overlayOpen && this.seated ? 1 : 0;
    ov.k += (want - ov.k) * (1 - Math.exp(-7 * dt));
    if (!want && ov.k < 0.01) {
      ov.k = 0;
      ov.fov = null;
      if (g.cameraOverride === ov) g.cameraOverride = null;
      return;
    }
    const st = this.mySeat;
    const e = smooth(ov.k);
    this.toWorld(seatPoint(st, 0, DESK_TOP + 0.343, KNEE + 0.4385, _c));
    const fov = 30;
    const D = 0.296 / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2) * 0.86);
    _t.set(_c.x - st.fx * D, _c.y, _c.z - st.fz * D);
    _q0.copy(cam.quaternion);
    _m.lookAt(_t, _c, _up);
    _q1.setFromRotationMatrix(_m);
    cam.position.lerp(_t, e);
    cam.quaternion.slerpQuaternions(_q0, _q1, e);
    ov.fov = lerp(g.settings.fov, fov, e);
  }

  appHtml() {
    const pc = this.pc, sc = this.school, ch = this.game.character, n = QUIZ_TEC.length;
    if (pc.stage === 'login') {
      // Come sul PC della scuola: il nome dello studente è già scritto (si può correggere)
      if (this.loginFirst == null) this.loginFirst = ch.name || '';
      if (this.loginLast == null) this.loginLast = ch.surname || '';
      return `<div class="pcq-login">
          <div class="pcq-logo"><span>📝</span><b>QUIZ TEC</b></div>
          <p class="pcq-lead">Verifica di Tecnologia Musicale · Liceo Musicale</p>
          <p class="pcq-ask">Inserisci Nome e Cognome</p>
          <div class="pcq-fields">
            <label><span>Nome</span><input id="pcq-first" type="text" maxlength="24" autocomplete="off" spellcheck="false" value="${esc(this.loginFirst)}"></label>
            <label><span>Cognome</span><input id="pcq-last" type="text" maxlength="24" autocomplete="off" spellcheck="false" value="${esc(this.loginLast)}"></label>
          </div>
          <p class="pcq-err hidden"></p>
          <ul class="pcq-rules"><li>10 domande a risposta multipla</li><li>25 minuti: allo scadere il test si consegna da solo</li><li>Puoi cambiare le risposte fino alla consegna</li></ul>
          <button class="pcq-btn pcq-go" data-act="start">Inizia il test</button>
        </div>`;
    }
    if (pc.stage === 'done') {
      return `<div class="pcq-done"><div class="pcq-check">✔</div><h4>Test consegnato</h4><p>Le risposte sono state inviate al professore.</p><p>Attendi le sue indicazioni.</p></div>`;
    }
    const rec = sc.pending;
    const ans = rec ? rec.answers : [];
    const q = QUIZ_TEC[pc.q];
    const answered = ans.filter((a) => a >= 0).length;
    const confirm = pc.stage === 'confirm'
      ? `<div class="pcq-modal"><div class="pcq-card"><h4>Consegnare il test?</h4><p>Hai risposto a ${answered} domande su ${n}.</p><p>Dopo la consegna non potrai più modificare le risposte.</p><div class="pcq-row"><button class="pcq-btn" data-act="back">Torna al test</button><button class="pcq-btn pcq-go" data-act="confirm">Sì, consegna</button></div></div></div>`
      : '';
    return `<div class="pcq-quiz">
        <div class="pcq-head"><span>Domanda ${pc.q + 1} di ${n}</span><span class="pcq-count">Risposte date: ${answered}/${n}</span></div>
        <div class="pcq-prog"><i style="width:${((pc.q + 1) / n) * 100}%"></i></div>
        <p class="pcq-q">${esc(q.q)}</p>
        <div class="pcq-opts">${q.a.map((a, i) => `<button class="pcq-opt${ans[pc.q] === i ? ' on' : ''}" data-act="ans" data-i="${i}"><b data-notr>${LETTERS[i]}</b><span>${esc(a)}</span></button>`).join('')}</div>
        <div class="pcq-nav">
          <button class="pcq-btn" data-act="prev"${pc.q === 0 ? ' disabled' : ''}><i>◀</i> <span>Precedente</span></button>
          <div class="pcq-pal" data-notr>${QUIZ_TEC.map((_, i) => `<button class="pcq-dot${ans[i] >= 0 ? ' done' : ''}${i === pc.q ? ' cur' : ''}" data-act="goq" data-q="${i}">${i + 1}</button>`).join('')}</div>
          ${pc.q < n - 1 ? '<button class="pcq-btn" data-act="next"><span>Successiva</span> <i>▶</i></button>' : '<button class="pcq-btn pcq-go" data-act="submit">Consegna il test</button>'}
        </div>
        <div class="pcq-foot"><button class="pcq-submit" data-act="submit">Consegna subito</button></div>
        ${confirm}
      </div>`;
  }

  /** Disegna la finestra: desktop, QUIZ TEC (accesso, domanda, conferma, consegnato), popup e barra delle applicazioni. */
  renderPc(force = false) {
    const pc = this.pc, el = this.el;
    if (!el) return;
    const showWin = pc.app && !pc.min;
    el.win.classList.toggle('hidden', !showWin);
    el.chip.classList.toggle('hidden', !pc.app);
    el.chip.classList.toggle('on', showWin);
    if (pc.popup) {
      el.pop.innerHTML = `<div class="pc-pop-card"><header><span>${pc.popup.icon}</span><b>${esc(pc.popup.name)}</b></header><p>${esc(pc.popup.text)}</p><button class="pcq-btn pcq-go" data-act="popok">OK</button></div>`;
    }
    el.pop.classList.toggle('hidden', !pc.popup);
    const key = `${pc.stage}|${pc.q}|${this.answersKey()}`;
    if (showWin && (force || key !== this.renderedKey)) {
      this.renderedKey = key;
      el.body.innerHTML = this.appHtml();
    }
    el.clock.textContent = this.game.clockText();
    this.updateTimerUi();
    this.scrDirty = true;
  }

  answersKey() {
    const rec = this.school.pending;
    return rec && rec.answers ? rec.answers.join(',') : '';
  }

  updateTimerUi() {
    const pc = this.pc;
    if (!pc || !this.el) return;
    const rec = this.school.pending;
    const running = !!(rec && rec.inProgress && pc.started);
    const txt = `⏱ ${fmtClock(pc.left)}`;
    const late = running && pc.left <= 300, last = running && pc.left <= 60;
    const t = this.el.timer;
    t.classList.toggle('hidden', !running);
    if (t.textContent !== txt) t.textContent = txt;
    t.classList.toggle('late', late && !last);
    t.classList.toggle('last', last);
    this.pill.classList.toggle('hidden', !running || this.overlayOpen);
    if (this.pillTime.textContent !== txt) this.pillTime.textContent = txt;
    this.pill.classList.toggle('late', late && !last);
    this.pill.classList.toggle('last', last);
    if (this.el.clock) this.el.clock.textContent = this.game.clockText();
  }

  onPcClick(e) {
    const b = e.target.closest('[data-act]');
    if (!b || !this.overlayOpen || this.disposed) return;
    const pc = this.pc, act = b.dataset.act;
    audio.mouseClick();
    this.clickT = 0.5;
    switch (act) {
      case 'leave': this.closeOverlay(); break;
      case 'icon': this.openIcon(b.dataset.id); break;
      case 'min': pc.min = true; this.renderPc(); break;
      case 'chip': pc.min = !pc.min; this.renderPc(true); if (!pc.min && pc.stage === 'login') this.focusLogin(); break;
      case 'start': this.startQuiz(); break;
      case 'ans': this.answer(+b.dataset.i); break;
      case 'prev': this.goQ(pc.q - 1); break;
      case 'next': this.nextQ(); break;
      case 'goq': this.goQ(+b.dataset.q); break;
      case 'submit': this.askSubmit(); break;
      case 'back': pc.stage = 'quiz'; this.renderPc(true); break;
      case 'confirm': this.finishQuiz(false); break;
      case 'popok': pc.popup = null; this.renderPc(); break;
      default: break;
    }
    this.scrDirty = true;
  }

  openIcon(id) {
    const pc = this.pc;
    if (id === 'quiztec') {
      pc.app = true;
      pc.min = false;
      pc.popup = null;
      this.renderPc(true);
      if (pc.stage === 'login') this.focusLogin();
      return;
    }
    const ic = DESK_ICONS.find((i) => i.id === id);
    if (!ic) return;
    const texts = {
      web: 'Accesso a Internet disattivato dal professore durante la verifica.',
      trash: 'Il cestino è vuoto.',
      pc: 'Disco locale (C:): 214 GB liberi su 512 GB. Le cartelle sono bloccate durante la verifica.',
    };
    pc.popup = { icon: ic.icon, name: ic.name, text: texts[id] || 'Programma bloccato durante la verifica: oggi si usa solo QUIZ TEC.' };
    audio.pcBeep();
    this.renderPc();
  }

  startQuiz() {
    const g = this.game, pc = this.pc, sc = this.school;
    if (pc.stage !== 'login' || !this.session || this.ended) return;
    const a = this.root.querySelector('#pcq-first'), b = this.root.querySelector('#pcq-last');
    const first = (a ? a.value : this.loginFirst || '').trim().replace(/\s+/g, ' ');
    const last = (b ? b.value : this.loginLast || '').trim().replace(/\s+/g, ' ');
    if (!NAME_RE.test(first) || !NAME_RE.test(last)) {
      const err = this.root.querySelector('.pcq-err');
      if (err) {
        err.textContent = 'Scrivi il nome e il cognome (solo lettere, almeno 2).';
        err.classList.remove('hidden');
      }
      audio.error();
      return;
    }
    const name = `${first} ${last}`;
    this.loginFirst = first;
    this.loginLast = last;
    sc.name = name;
    sc.day = g.day;
    sc.pending = {
      name, answers: QUIZ_TEC.map(() => -1), grade: 0, day: g.day, date: formatDate(g.today()), inProgress: true,
    };
    pc.stage = 'quiz';
    pc.q = 0;
    pc.left = QUIZ_MINUTES * 60;
    pc.started = true;
    this.lastSec = -1;
    if (document.activeElement && this.root.contains(document.activeElement)) document.activeElement.blur();
    audio.confirm();
    g.autosaver.saveNow();
    this.renderPc(true);
  }

  answer(i) {
    const pc = this.pc, rec = this.school.pending;
    if (pc.stage !== 'quiz' || !rec || !rec.inProgress || i < 0 || i > 3) return;
    rec.answers[pc.q] = i;
    this.clickT = 0.5;
    this.renderPc();
  }

  goQ(q) {
    const pc = this.pc;
    if (pc.stage !== 'quiz') return;
    const n = Math.max(0, Math.min(QUIZ_TEC.length - 1, q));
    if (n === pc.q) return;
    pc.q = n;
    this.renderPc();
  }

  nextQ() {
    const pc = this.pc;
    if (pc.stage !== 'quiz') return;
    if (pc.q < QUIZ_TEC.length - 1) this.goQ(pc.q + 1);
    else this.askSubmit();
  }

  askSubmit() {
    const pc = this.pc;
    if (pc.stage !== 'quiz') return;
    pc.stage = 'confirm';
    this.renderPc(true);
  }

  /** Consegna (anche automatica allo scadere): il test passa al professore, poi la classe spegne e si va. */
  finishQuiz(timeout) {
    const g = this.game, pc = this.pc, rec = this.school.pending;
    if (!rec || !rec.inProgress || this.ended || this.submitted) return;
    this.submitted = true;
    rec.inProgress = false;
    rec.grade = gradeOf(rec.answers);
    pc.stage = 'done';
    pc.app = true;
    pc.min = false;
    pc.popup = null;
    audio.confirm();
    if (timeout) g.toast('Tempo scaduto! Il test è stato consegnato automaticamente.', 3600);
    g.autosaver.saveNow();
    this.renderPc(true);
    this.updateTimerUi();
    this.later(2.2, () => {
      this.closeOverlay();
      this.endStage();
    });
  }

  onPcKey(e) {
    if (!this.overlayOpen || this.disposed) return;
    if (this.game.dialogs.isOpen) return;
    const pc = this.pc;
    const typing = e.target && e.target.tagName === 'INPUT';
    if (e.code === 'Escape') {
      e.preventDefault();
      if (pc.popup) {
        pc.popup = null;
        this.renderPc();
      } else if (pc.stage === 'confirm' && pc.app && !pc.min) {
        pc.stage = 'quiz';
        this.renderPc(true);
      } else this.closeOverlay();
      return;
    }
    if (!e.repeat) {
      audio.keyClick(0.035);
      this.typeT = 0.45;
    }
    if (e.code === 'Tab' && typing) {
      e.preventDefault();
      const a = this.root.querySelector('#pcq-first'), b = this.root.querySelector('#pcq-last');
      const next = e.target === a ? b : a;
      if (next) next.focus();
      return;
    }
    const enter = e.code === 'Enter' || e.code === 'NumpadEnter';
    if (typing) {
      if (enter) {
        e.preventDefault();
        this.startQuiz();
      }
      return;
    }
    if (pc.popup) {
      if (enter) {
        e.preventDefault();
        pc.popup = null;
        this.renderPc();
      }
      return;
    }
    if (!pc.app || pc.min) return;
    if (pc.stage === 'login' && enter) {
      e.preventDefault();
      this.startQuiz();
    } else if (pc.stage === 'quiz') {
      const map = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3, KeyA: 0, KeyB: 1, KeyC: 2, KeyD: 3 };
      if (e.code in map) {
        e.preventDefault();
        this.answer(map[e.code]);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        this.goQ(pc.q - 1);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        this.goQ(pc.q + 1);
      } else if (enter) {
        e.preventDefault();
        this.nextQ();
      }
    } else if (pc.stage === 'confirm' && enter) {
      e.preventDefault();
      this.finishQuiz(false);
    }
  }

  /* ---------- Fine del quiz: si spegne, ci si alza, si torna al laboratorio ---------- */
  endStage() {
    const ses = this.session;
    if (!ses || this.disposed) return;
    ses.phase = 'end';
    this.ended = true;
    this.say(TEXT.end);
    const cls = this.cls;
    const seated = this.students.filter((st) => st.phase === 'seated' || st.phase === 'sitting');
    seated.sort((a, b) => pathLen(pathToDoor(a.seat)) - pathLen(pathToDoor(b.seat)));
    seated.forEach((st, j) => {
      st.doneAt = cls.t + 0.3 + Math.random() * 1.2;
      st.offAt = cls.t + 3.2 + j * 0.6 + Math.random() * 0.3;
    });
    for (const st of this.students) {
      if (st.phase === 'walk') this.studentTurnBack(st);
      else if (st.phase === 'hidden') st.phase = 'gone';
    }
    cls.next = this.students.length;
    this.later(1.0, () => this.shutdownPc());
    this.later(3.0, () => { if (this.seated) this.standPlayer(); });
    this.teacherEnd();
  }

  updateClass(dt) {
    const g = this.game, cls = this.cls;
    if (this.R) this.R.update(g.hour);
    if (!this.R) return;
    this.updatePc(dt);
    this.updateSeatedPose(dt);
    const ses = this.session;
    if (ses) {
      cls.t += dt;
      // Entrano gli studenti, uno ogni 0,75 s
      if (cls.next < this.students.length && !this.ended) {
        cls.spawnT -= dt;
        if (cls.spawnT <= 0) {
          cls.spawnT = 0.75;
          const st = this.students[cls.next++];
          if (st.phase === 'hidden') {
            st.w.show(DOOR_SILL[0], DOOR_SILL[1], Math.PI);
            st.phase = 'walk';
            st.w.go(pathToSeat(st.seat), () => this.studentSit(st));
          }
        }
      }
      for (const st of this.students) this.updateStudent(st, dt);
      this.updateTeacherClass(dt);
      // Multiplayer: lo studente che ha il PC di un amico oggi è assente (nessuno si siede addosso a un altro)
      cls.mpT = (cls.mpT || 0) - dt;
      if (cls.mpT <= 0) {
        cls.mpT = 0.5;
        const busy = this.friendPcs();
        if (busy.size) {
          for (const st of this.students) if (busy.has(st.seat.n) && (st.phase === 'hidden' || st.phase === 'seated')) this.absentStudent(st);
        }
      }
      // Tutti seduti (o dopo 30 s): si parte
      if (!cls.started && !this.ended && cls.t > 7) {
        const all = this.students.every((st) => st.phase === 'seated' || st.phase === 'gone');
        if (all || cls.t > 30) {
          cls.started = true;
          this.say(TEXT.start);
        }
      }
      // Promemoria per il giocatore che non si è ancora seduto
      const rec = this.school.pending;
      if (!this.ended && !this.seated && !this.motion && !(rec && rec.inProgress)) {
        cls.remind -= dt;
        if (cls.remind <= 0) {
          cls.remind = 30;
          this.say(`Dai, il PC ${this.mySeat.n} ti aspetta!`);
        }
      }
      // Ticchettio delle tastiere della classe (più forte vicino)
      cls.keyT -= dt;
      if (cls.keyT <= 0) {
        cls.keyT = 0.08 + Math.random() * 0.32;
        const typers = this.students.filter((st) => st.phase === 'seated' && st.act === 'type' && (st.pc === 'quiz' || st.pc === 'desk'));
        if (typers.length) {
          const st = pick(typers), p = this.playerLocal();
          const dx = p ? st.w.pos.x - p.x : 3, dz = p ? st.w.pos.z - p.z : 3, d = Math.hypot(dx, dz) || 1;
          const yaw = g.rig.yaw;
          const pan = THREE.MathUtils.clamp(((dx * Math.cos(yaw) - dz * Math.sin(yaw)) / d) * 0.7, -0.8, 0.8);
          audio.keyClick(0.045 / (1 + d * d * 0.12), pan);
        }
      }
      // Fine: quando tutti sono usciti e il giocatore è in piedi, si torna al laboratorio
      if (this.ended && !this.leaving) {
        const gone = this.students.every((st) => st.phase === 'gone');
        const free = !this.seated && !this.motion && g.blockingUis() === 0 && !g.transitioning;
        if (gone && free) {
          this.freeT += dt;
          if (this.freeT > 1.2) this.leaveToLab();
        } else this.freeT = 0;
      }
      // Segnaposto sopra il PC assegnato
      if (this.marker) {
        const show = !this.ended && !this.seated && !this.motion;
        this.marker.visible = show;
        if (show) {
          this.toWorld(seatPoint(this.mySeat, 0, DESK_TOP + 0.95 + Math.sin(this.t * 3) * 0.04, KNEE + 0.45, this.marker.position));
          this.marker.position.sub(this.O);
        }
      }
    }
    // Ronzio dei computer accesi
    cls.humT -= dt;
    if (cls.humT <= 0) {
      cls.humT = 0.5;
      let on = this.pc.on ? 1 : 0;
      for (const st of this.students) if (st.pc !== 'off') on++;
      audio.setPcHum(on / STATIONS.length);
    }
    // Porta dell'aula: si apre quando qualcuno passa
    const D = this.R.door;
    if (D) {
      let open = false;
      for (const w of this.walkers) if (w.visible && Math.hypot(w.pos.x - QDOOR.x, w.pos.z - HD) < 1.5) open = true;
      D.a += ((open ? D.open : 0) - D.a) * (1 - Math.exp(-7 * dt));
      D.pivot.rotation.y = D.a;
    }
  }

  /* =====================================================================
     Ciclo, prompt e pulizia
     ===================================================================== */
  update(dt) {
    if (this.disposed) return;
    this.t += dt;
    this.runTimers(dt);
    if (this.disposed) return;
    // Multiplayer: il PC assegnato è un posto distinto ("pc:<n>") dal sì al professore finché sei in aula
    const g = this.game, qs = g.quizSession;
    const want = qs && qs.day === g.day && (qs.phase === 'walk' || qs.phase === 'class' || qs.phase === 'end') ? `pc:${qs.seat}` : null;
    if (want) g.mpSlot = want;
    else if (g.mpSlot && g.mpSlot.startsWith('pc:')) g.mpSlot = null;
    if (this.subLeft > 0) {
      this.subLeft -= dt;
      if (this.subLeft <= 0) this.subEl.classList.add('hidden');
    }
    this.subEl.classList.toggle('qs-off', !!(this.game.escMenu && this.game.escMenu.isOpen));
    if (this.kind === 'quizroom') this.updateClass(dt);
    else this.updateLab(dt);
    // Il giocatore si siede o si alza: la camera resta dietro di lui
    if (this.motion) {
      this.motion.update(dt);
      const g = this.game;
      if (this.motion) g.rig.yaw = lerpAngle(g.rig.yaw, g.player.facing + Math.PI, 1 - Math.exp(-4 * dt));
    }
    for (const w of this.walkers) w.update(dt);
  }

  /** Punti [E] del quiz nell'interno corrente (laboratorio o aula). */
  consider(feet, consider) {
    if (this.disposed || this.busy) return;
    const p = { x: feet.x - this.O.x, z: feet.z - this.O.z };
    if (this.kind === 'quizroom') this.considerClass(p, consider);
    else this.considerLab(p, consider);
  }

  dispose() {
    if (this.disposed) return;
    const g = this.game;
    this.closeOverlay(true);
    this.disposed = true;
    if (g.mpSlot && g.mpSlot.startsWith('pc:')) g.mpSlot = null;
    if (this.camOv && g.cameraOverride === this.camOv) g.cameraOverride = null;
    if (this.dlgOpen && g.dialogs.isOpen) {
      g.dialogs.onClose = null;
      g.dialogs.close();
    }
    this.dlgOpen = false;
    if (this._onPcKey) window.removeEventListener('keydown', this._onPcKey);
    if (this.root) {
      this.root.removeEventListener('click', this._onPcClick);
      this.root.removeEventListener('pointermove', this._onPcMove);
      this.root.removeEventListener('input', this._onPcInput);
      this.root.remove();
      this.root = null;
    }
    if (this.pill) {
      this.pill.remove();
      this.pill = null;
    }
    if (this.subEl) this.subEl.remove();
    for (const w of this.walkers) w.dispose();
    this.walkers.length = 0;
    this.students.length = 0;
    this.teacher = null;
    // Giocatore seduto o a metà sequenza: torna normale (posa e fisica le sistema il gioco uscendo dall'interno)
    const pl = g.player;
    if (pl && (this.seated || this.motion)) {
      pl.workState = null;
      pl.deskPose = null;
      pl.poseSpeed = 0;
      if (this.fpActive) g.rig.firstPerson = !!this.prevFP;
    }
    this.seated = false;
    this.fpActive = false;
    this.motion = null;
    this.busy = false;
    if (g.rig) g.rig.yawLimit = null;
    if (this.holdT > 0) g.hud.setProgress(null);
    audio.setPcHum(0);
    if (this.crew) this.crew.hold = false;
    if (this.marker) {
      this.I.group.remove(this.marker);
      this.marker.material.map.dispose();
      this.marker.material.dispose();
      this.marker = null;
    }
    if (this.R) {
      for (let i = 0; i < this.R.screens.length; i++) this.R.screens[i].material = this.R.M.scrOff;
    }
    if (this.scrMat) {
      this.scrTex.dispose();
      this.scrMat.dispose();
      this.scrMat = null;
    }
    if (this.bootMat) {
      this.bootMat.map.dispose();
      this.bootMat.dispose();
      this.bootMat = null;
    }
    // Classe in corso: resta solo se si passa tra laboratorio e aula insieme al professore
    const ses = g.quizSession;
    if (ses) {
      if (this.kind === 'music' && ses.phase === 'walk' && !ses.toClass) g.quizSession = null;
      if (this.kind === 'quizroom' && ses.phase !== 'back' && ses.phase !== 'quit') g.quizSession = null;
    }
    this.timers.length = 0;
  }
}
