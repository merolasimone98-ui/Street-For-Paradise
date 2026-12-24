// Ospedale: ricovero in barella (paramedici che spingono la barella fino alla stanza), medico che ti visita,
// ringraziamento ai medici e conto da pagare all'accettazione prima di poter uscire.
// Se non puoi pagare interviene la polizia: una notte in prigione, −10 Aura e multa di € 900 (debito).
// Barella PBR (alluminio spazzolato, cromo, materasso in vinile, lenzuolo e federa di cotone, gomma, cinghie di nylon,
// flebo e bombola d'ossigeno): il paziente sta tutto sul materasso e centrato secondo la sua altezza (lieOnMattress),
// i paramedici tengono il maniglione e la sponda con le mani (opzione `push` dell'animatore, cinematica inversa del
// braccio) lungo un percorso curvo senza scatti; all'arrivo la barella si accosta al letto, la sponda si abbassa e i
// paramedici fanno passare il paziente sul letto. Barella e paramedici restano nella stanza, con i loro collider,
// finché esci dall'ospedale.
import * as THREE from 'three';
import { makePerson, HumanAnimator, randomLook } from './characters.js';
import { INTERIOR_ORIGIN } from './interiors.js';
import { SERVICE_PRICES } from './items.js';
import { formatMoney } from './birthdata.js';
import { keepName } from './names.js';
import { audio } from './audio.js';
import { fadeTo, disposeObject3D } from './ui.js';
import { PBR, PbrBatch, softBox, pillowGeometry, rod, bellows } from './pbrtex.js';

const clamp = THREE.MathUtils.clamp;

/**
 * Misure della barella in coordinate locali: testa verso +Z (senso di marcia), piedi e maniglione verso −Z.
 * top = piano del lenzuolo su cui poggia la schiena, len = lunghezza del materasso, halfW = mezza larghezza con le sponde.
 */
export const STRETCHER = {
  len: 2.0,
  top: 0.8655,
  railX: 0.355,
  railY: 1.04,
  halfW: 0.375,
  grip: { x: 0.165, y: 1.0, z: -1.13 },
  wheelR: 0.075,
};

/** Posa 'lie' (multipli della scala): pianta dei piedi → sommità della testa, schiena sotto la linea dei piedi, talloni. */
const BODY_LEN = 1.85, BODY_BACK = 0.12, BODY_HEEL = 0.03;

/**
 * Corpo sdraiato tutto sul materasso: la testa a `gap` dalla testata (10 cm se c'è posto, meno per chi è molto alto),
 * la schiena appoggiata sul piano `top`. Ritorna la distanza della radice (piedi) dal bordo della testata e la sua altezza.
 */
export function lieOnMattress(len, top, scale) {
  const gap = clamp((len - (BODY_LEN + BODY_HEEL) * scale) / 2, 0.01, 0.1);
  return { along: gap + BODY_LEN * scale, y: top + BODY_BACK * scale - 0.005 };
}

/** Avanzamento 0..1 con partenza e arrivo dolci: velocità a trapezio (accelera per `a`, frena per `b`). */
function travel(t, a = 0.14, b = 0.22) {
  t = clamp(t, 0, 1);
  const v = 1 / (1 - a / 2 - b / 2);
  if (t < a) return (v * t * t) / (2 * a);
  if (t > 1 - b) { const r = 1 - t; return 1 - (v * r * r) / (2 * b); }
  return v * (t - a / 2);
}
/** Derivata di travel (velocità relativa, 1 = media). */
function travelRate(t, a = 0.14, b = 0.22) {
  t = clamp(t, 0, 1);
  const v = 1 / (1 - a / 2 - b / 2);
  if (t < a) return (v * t) / a;
  if (t > 1 - b) return (v * (1 - t)) / b;
  return v;
}
const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const angLerp = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

const RIDE_SPEED = 1.1; // m/s medi lungo il percorso
const RAIL_TIME = 0.8; // sponda che si abbassa, paramedica che si avvicina
const SLIDE_TIME = 1.7; // passaggio dalla barella al letto
const RAIL_DROP = 0.3;

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _q = new THREE.Vector3();
const _h = new THREE.Vector3();

export class HospitalCare {
  constructor(game) {
    this.game = game;
    this.scene = null; // oggetti della sequenza (barella, paramedici, medico)
    this.seq = null; // sequenza in corso (barella → letto → visita)
    this.parked = null; // a sequenza finita: barella e persone ferme nella stanza finché esci
    this.people = [];
    this.blocks = []; // collider temporanei (barella parcheggiata, paramedici, medico)
  }

  get door() {
    return this.game.world.doors.find((d) => d.type === 'hospital') || null;
  }

  get inside() {
    const g = this.game;
    return !!(g.interior && g.currentDoor && g.currentDoor.type === 'hospital');
  }

  /** Barella da trasporto PBR. userData.wheels = ruote che girano, userData.rail = sponda del lato del letto (+X). */
  makeStretcher() {
    const grp = new THREE.Group();
    const M = {
      alu: PBR.metal(0xc3c9ce, { rough: 0.32, rep: 5 }),
      dark: PBR.metal(0x3b3e42, { rough: 0.42, rep: 8, bump: 0.2 }),
      chrome: PBR.chrome(),
      shell: PBR.plastic(0xe1e5e8, { rough: 0.45 }),
      vinyl: PBR.vinyl(0x1f3b58, { rough: 0.45 }),
      sheet: PBR.fabric(0xf2f4f1, { rep: 26 }),
      pillow: PBR.fabric(0xf8fafc, { rough: 0.86, rep: 26 }),
      rubber: PBR.rubber(0x1b1c1e),
      bumper: PBR.rubber(0x2f7d8f, { rough: 0.62 }),
      foam: PBR.rubber(0x222428, { rough: 0.92, rep: 40, bump: 0.6 }),
      strap: PBR.webbing(0x16181b),
      paint: new THREE.MeshPhysicalMaterial({ color: 0xf3f3ef, roughness: 0.32, metalness: 0.1, clearcoat: 0.5, clearcoatRoughness: 0.25 }),
      bag: PBR.clear(0xf4fbff, { opacity: 0.3 }),
      fluid: PBR.clear(0xe2eef5, { opacity: 0.5, rough: 0.05 }),
      label: PBR.paper(0xfafaf5),
    };
    const S = STRETCHER;
    const B = new PbrBatch();

    // Base: longheroni, traverse, carter, colonne cromate con soffietti e supporti del piano
    for (const x of [-0.24, 0.24]) B.add(M.alu, softBox(0.04, 0.035, 1.68, 0.008), x, 0.17, 0);
    for (const z of [-0.82, 0.82]) B.add(M.alu, softBox(0.52, 0.035, 0.045, 0.008), 0, 0.17, z);
    B.add(M.shell, softBox(0.44, 0.09, 1.25, 0.03, 3), 0, 0.215, 0);
    for (const z of [-0.42, 0.42]) {
      B.add(M.chrome, rod(0.03, 0.5, 20), 0, 0.5, z);
      B.add(M.rubber, bellows(0.033, 0.046, 0.24, 8, 20), 0, 0.26, z);
      B.add(M.alu, softBox(0.6, 0.03, 0.07, 0.008), 0, 0.735, z);
    }

    // Ruote piroettanti: perno, piastra girevole, forcella e asse; gomma e mozzo girano a parte
    const wheels = [];
    const tyre = [[0.033, -0.021], [0.064, -0.021], [0.071, -0.018], [0.075, -0.01], [0.075, 0.01], [0.071, 0.018], [0.064, 0.021], [0.033, 0.021]]
      .map(([r, y]) => new THREE.Vector2(r, y));
    for (const x of [-0.24, 0.24]) {
      for (const z of [-0.82, 0.82]) {
        B.add(M.dark, rod(0.011, 0.018, 10), x, 0.1435, z);
        B.add(M.alu, softBox(0.072, 0.01, 0.056, 0.003), x, 0.1295, z);
        for (const fx of [-0.031, 0.031]) B.add(M.alu, softBox(0.005, 0.066, 0.046, 0.002), x + fx, 0.0915, z);
        B.add(M.dark, rod(0.006, 0.072, 8), x, S.wheelR, z, 0, 0, Math.PI / 2);
        const wg = new THREE.Group();
        wg.position.set(x, S.wheelR, z);
        const wb = new PbrBatch();
        wb.add(M.rubber, new THREE.LatheGeometry(tyre, 28), 0, 0, 0, 0, 0, Math.PI / 2);
        wb.add(M.chrome, new THREE.CylinderGeometry(0.034, 0.034, 0.037, 20), 0, 0, 0, 0, 0, Math.PI / 2);
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2;
          wb.add(M.dark, rod(0.0045, 0.041, 6), 0, Math.cos(a) * 0.019, Math.sin(a) * 0.019, 0, 0, Math.PI / 2);
        }
        wb.build(wg);
        grp.add(wg);
        wheels.push(wg);
      }
    }

    // Piano: telaio in alluminio, pannello, paracolpi agli angoli
    for (const x of [-0.315, 0.315]) B.add(M.alu, softBox(0.035, 0.045, 2.02, 0.008), x, 0.765, 0);
    for (const z of [-0.995, 0.995]) B.add(M.alu, softBox(0.665, 0.045, 0.035, 0.008), 0, 0.765, z);
    B.add(M.shell, softBox(0.6, 0.014, 1.96, 0.004), 0, 0.775, 0);
    for (const x of [-0.305, 0.305]) for (const z of [-1.0, 1.0]) B.add(M.bumper, new THREE.CylinderGeometry(0.045, 0.045, 0.034, 20), x, 0.765, z);

    // Materasso in vinile, lenzuolo con gli angoli e cuscino sottile alla testa
    B.add(M.vinyl, softBox(0.64, 0.08, S.len, 0.03, 3), 0, 0.822, 0);
    B.add(M.sheet, softBox(0.648, 0.046, S.len - 0.008, 0.028, 3), 0, S.top - 0.023, 0);
    B.add(M.pillow, pillowGeometry(0.5, 0.03, 0.36, 0.013, 0.65, 5), 0, S.top + 0.011, S.len / 2 - 0.215);

    // Cinghie di sicurezza slacciate che pendono dai lati, con fibbia e linguetta
    for (const z of [0.3, -0.4]) {
      for (const side of [-1, 1]) {
        B.add(M.strap, softBox(0.056, 0.003, 0.048, 0.001), side * 0.308, S.top + 0.0015, z);
        B.add(M.strap, softBox(0.003, 0.27, 0.048, 0.001), side * 0.337, S.top - 0.135, z);
      }
      B.add(M.chrome, softBox(0.01, 0.042, 0.058, 0.003), 0.338, S.top - 0.285, z);
      B.add(M.chrome, softBox(0.005, 0.036, 0.03, 0.002), -0.338, S.top - 0.283, z);
    }

    // Sponde ribaltabili (tubi cromati che scorrono nelle guide del telaio): quella del lato del letto si abbassa
    const railTubes = (batch, side) => {
      const x = side * S.railX;
      batch.add(M.chrome, rod(0.011, 1.2, 12), x, S.railY, -0.02, Math.PI / 2, 0, 0);
      batch.add(M.chrome, rod(0.009, 1.2, 12), x, 0.955, -0.02, Math.PI / 2, 0, 0);
      for (const z of [-0.62, 0.58]) {
        batch.add(M.chrome, rod(0.011, 0.27, 12), x, 0.905, z);
        batch.add(M.chrome, new THREE.SphereGeometry(0.011, 10, 8), x, S.railY, z);
      }
    };
    for (const side of [-1, 1]) for (const z of [-0.62, 0.58]) B.add(M.alu, softBox(0.03, 0.03, 0.05, 0.006), side * 0.347, 0.77, z);
    railTubes(B, -1);
    const rail = new THREE.Group();
    const RB = new PbrBatch();
    railTubes(RB, 1);
    RB.build(rail);
    grp.add(rail);

    // Maniglione ai piedi: montanti inclinati, barra cromata e impugnature in gomma
    for (const x of [-0.24, 0.24]) {
      B.add(M.chrome, rod(0.014, 0.252, 12), x, 0.894, -1.0625, -0.566, 0, 0);
      B.add(M.chrome, new THREE.SphereGeometry(0.016, 12, 10), x, S.grip.y, S.grip.z);
    }
    B.add(M.chrome, rod(0.016, 0.48, 14), 0, S.grip.y, S.grip.z, 0, 0, Math.PI / 2);
    for (const x of [-S.grip.x, S.grip.x]) B.add(M.foam, rod(0.022, 0.13, 16), x, S.grip.y, S.grip.z, 0, 0, Math.PI / 2);

    // Asta della flebo alla testata (lato −X): sacca con soluzione ed etichetta, camera di gocciolamento, deflussore
    const ix = -0.375, iz = 0.985, hx = ix - 0.08;
    B.add(M.alu, softBox(0.05, 0.03, 0.04, 0.008), -0.345, 0.765, iz);
    B.add(M.dark, rod(0.018, 0.08, 14), ix, 0.79, iz);
    B.add(M.chrome, rod(0.0105, 1.08, 10), ix, 1.34, iz);
    B.add(M.chrome, rod(0.0055, 0.16, 8), ix, 1.87, iz, 0, 0, Math.PI / 2);
    for (const dx of [-0.08, 0.08]) {
      B.add(M.chrome, new THREE.SphereGeometry(0.008, 8, 6), ix + dx, 1.87, iz);
      B.add(M.chrome, rod(0.004, 0.035, 6), ix + dx, 1.852, iz);
    }
    B.add(M.bag, softBox(0.105, 0.16, 0.024, 0.01), hx, 1.755, iz);
    B.add(M.fluid, softBox(0.094, 0.1, 0.016, 0.007), hx, 1.732, iz);
    B.add(M.label, softBox(0.06, 0.045, 0.002, 0.001), hx, 1.78, iz + 0.0135);
    B.add(M.bag, rod(0.0075, 0.045, 10), hx, 1.652, iz);
    const line = new THREE.CatmullRomCurve3([
      new THREE.Vector3(hx, 1.63, iz), new THREE.Vector3(hx - 0.005, 1.45, iz + 0.01), new THREE.Vector3(hx + 0.02, 1.26, iz + 0.015),
      new THREE.Vector3(ix - 0.03, 1.21, iz + 0.01), new THREE.Vector3(ix - 0.012, 1.3, iz),
    ]);
    B.add(M.bag, new THREE.TubeGeometry(line, 40, 0.0028, 6, false), 0, 0, 0);
    B.add(M.shell, rod(0.015, 0.022, 12), ix, 1.3, iz);

    // Bombola d'ossigeno sul carter, fissata con due fasce, con valvola e volantino
    const o2 = [[0, -0.215], [0.035, -0.213], [0.047, -0.205], [0.05, -0.19], [0.05, 0.14], [0.047, 0.166], [0.038, 0.185], [0.02, 0.198], [0.013, 0.2]]
      .map(([r, y]) => new THREE.Vector2(r, y));
    B.add(M.paint, new THREE.LatheGeometry(o2, 24), 0.12, 0.312, -0.02, Math.PI / 2, 0, 0);
    B.add(M.chrome, rod(0.012, 0.05, 12), 0.12, 0.312, 0.2, Math.PI / 2, 0, 0);
    B.add(M.dark, rod(0.021, 0.012, 16), 0.12, 0.312, 0.228, Math.PI / 2, 0, 0);
    for (const z of [-0.12, 0.06]) B.add(M.strap, new THREE.CylinderGeometry(0.0525, 0.0525, 0.03, 24, 1, true), 0.12, 0.312, z, Math.PI / 2, 0, 0);

    B.build(grp);
    grp.userData.wheels = wheels;
    grp.userData.rail = rail;
    return grp;
  }

  person(look) {
    const mesh = makePerson({ ...randomLook(), ...look });
    mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    return { mesh, anim: new HumanAnimator(mesh) };
  }

  /**
   * Ricovero. reason: 'faint' | 'drunk' | 'visit' | 'cliff'. bill: conto da pagare. Ritorna una Promise.
   * Se il giocatore non è già in ospedale, lo schermo deve essere già nero (dissolvenza fatta dal chiamante).
   */
  async admit({ reason, bill, title, sub }) {
    const g = this.game;
    const door = this.door;
    if (!door) return;
    g.transitioning = true;
    // Tessera sanitaria scaduta: le cure si pagano per intero (si rinnova gratis in Comune)
    if (bill > 0 && !g.state.docValid('health', g.day)) {
      bill = Math.round((bill * 1.5) / 10) * 10;
      g.notify('Ospedale', 'Tessera sanitaria scaduta: paghi le cure per intero (+50%). Rinnovala gratis in Comune.', '💚');
    }
    if (g.driving) g.exitVehicle();
    if (g.passenger && g.passenger.active) g.passenger.leave('silent');
    if (g.convo.isOpen) g.convo.close();
    g.player.aiming = false;
    g.police.clear(true);
    g.patrols.reset();
    if (g.interior && !this.inside) g.leaveInteriorImmediate();
    g.leaveSeat();
    if (!g.interior) g.openInterior(door);
    const ward = g.interior.ward;
    const O = INTERIOR_ORIGIN;
    const W = (x, z) => new THREE.Vector3(O.x + x, O.y, O.z + z);
    // Scena: barella all'ingresso, due paramedici, medico accanto al letto
    this.cleanup();
    this.scene = new THREE.Group();
    g.scene.add(this.scene);
    const stretcher = this.makeStretcher();
    this.scene.add(stretcher);
    const medic1 = this.person({ shirt: 0xf26b1d, pants: 0x2b2f36, sleeves: 'short', sex: 'm' });
    const medic2 = this.person({ shirt: 0xf26b1d, pants: 0x2b2f36, sleeves: 'short', sex: 'f' });
    const doctor = this.person({ shirt: 0xf4f7f8, pants: 0x9fd1c4, sleeves: 'long', glasses: true });
    this.scene.add(medic1.mesh, medic2.mesh, doctor.mesh);
    doctor.mesh.position.copy(W(ward.doctor.x, ward.doctor.z));
    doctor.mesh.rotation.y = 0;
    this.people = [medic1, medic2, doctor];
    // Percorso: dall'ingresso al reparto con una curva dolce, poi la barella si accosta al letto, parallela,
    // dal lato della parete (testa verso la testiera)
    const bed = ward.bed;
    const e = ward.entrance;
    const lane = bed.z + bed.halfW + 0.1 + STRETCHER.halfW;
    const curve = new THREE.CatmullRomCurve3([
      W(e.x - 0.2, e.z - 0.25), W(e.x + 0.6, e.z - 0.85), W(e.x + 2.2, e.z - 0.65), W(e.x + 3.9, lane - 0.28), W(bed.x - 1.2, lane), W(bed.x, lane),
    ], false, 'centripetal');
    const length = curve.getLength();
    const sc = g.player.mesh.userData.scale || 1;
    const onBed = lieOnMattress(bed.len, bed.top, sc);
    const head = _h.set(-Math.sin(bed.facing), 0, -Math.cos(bed.facing));
    const bedRoot = W(bed.x, bed.z).addScaledVector(head, bed.len / 2 - onBed.along);
    bedRoot.y = O.y + onBed.y;
    // Distanza del paramedico dal maniglione: braccia comode (gomiti un po' piegati) secondo la sua statura
    const s1 = medic1.mesh.userData.scale || 1;
    const drop = 1.435 * s1 - STRETCHER.grip.y, reach = 0.62 * s1 * 0.88;
    const reach1 = Math.sqrt(Math.max(0.04, reach * reach - drop * drop)) + 0.03;
    this.seq = {
      t: 0, dur: Math.max(5.5, length / RIDE_SPEED), curve, length, stretcher, medic1, medic2, doctor,
      phase: 'ride', resolve: null, sc, onStretcher: lieOnMattress(STRETCHER.len, STRETCHER.top, sc),
      bedRoot, bedFacing: bed.facing, dist: 0, heading: 0, reach1, hold1: true,
      lat2: 0.78, z2: 0.35, turn2: 0, hold2: true, from: null, root: new THREE.Vector3(), facing: 0,
    };
    g.player.setPhysicsEnabled(false);
    g.rig.firstPerson = false;
    g.rig.yaw = Math.PI * 0.75;
    g.rig.pitch = 0.55;
    g.rig.targetDist = g.rig.dist = 4.2;
    this.place(0);
    audio.stretcher(this.seq.dur);
    audio.heartMonitor(true);
    await fadeTo(0, 0.8);
    g.toast(title || 'Ti portano in barella al reparto…', 3000);
    await new Promise((resolve) => { this.seq.resolve = resolve; });
    if (g.disposed || !this.seq) return;
    // Sul letto: il medico ti visita
    const st = g.state;
    const s = this.seq;
    s.phase = 'visit';
    s.t = 0;
    g.player.setPose('lie', s.bedRoot, s.bedFacing);
    await g.showCaption('Ospedale', sub || 'Il medico ti visita e ti cura', `Conto delle cure: ${formatMoney(bill)}. Paga all'accettazione prima di uscire.`, 3400);
    if (g.disposed || this.seq !== s) return;
    st.heal(st.maxHealth);
    st.stamina = st.maxStamina;
    st.hospitalBill += bill;
    // In piedi accanto al letto: ringrazia i medici
    g.player.setPose('auto');
    g.player.setPhysicsEnabled(true);
    const side = W(ward.side.x, ward.side.z);
    g.player.setPosition(side.x, 0, side.z, Math.PI * 0.5);
    g.player.workState = 'give';
    audio.voice(g.character.sex === 'f', 9);
    g.toast(`${keepName(g.character.name)}: «Grazie dottori, mi avete rimesso in piedi!»`, 3200);
    setTimeout(() => { if (!g.disposed) g.player.workState = null; }, 1600);
    audio.heartMonitor(false);
    s.phase = 'done';
    s.t = 0;
    this.park();
    this.parked = s;
    this.seq = null;
    g.autosaver.saveNow();
    g.transitioning = false;
  }

  /** Barella, paramedici e paziente lungo il percorso (k = 0..1 della lunghezza). */
  place(k) {
    const s = this.seq;
    const st = s.stretcher;
    const p = s.curve.getPointAt(k, _v);
    const tan = s.curve.getTangentAt(k, _w);
    const h = Math.atan2(tan.x, tan.z);
    s.heading = h;
    st.position.copy(p);
    st.rotation.y = h;
    // Le ruote girano della strada fatta
    const d = k * s.length;
    const roll = (d - s.dist) / STRETCHER.wheelR;
    s.dist = d;
    for (const w of st.userData.wheels) w.rotation.x += roll;
    st.updateMatrixWorld(true);
    this.placeCrew();
    this.lieOnStretcher();
  }

  /** Paziente sdraiato sulla barella, centrato e appoggiato sul lenzuolo, con la testa sul cuscino. */
  lieOnStretcher() {
    const s = this.seq;
    const lie = s.onStretcher;
    s.stretcher.localToWorld(s.root.set(0, lie.y, STRETCHER.len / 2 - lie.along));
    s.facing = s.heading + Math.PI;
    this.game.player.setPose('lie', s.root, s.facing);
  }

  /** Paramedici: uno dietro il maniglione, l'altra sul fianco della barella (lato −X, verso la parete all'arrivo). */
  placeCrew() {
    const s = this.seq;
    const st = s.stretcher;
    const m1 = s.medic1.mesh, m2 = s.medic2.mesh;
    st.localToWorld(m1.position.set(0, 0, STRETCHER.grip.z - s.reach1));
    m1.rotation.y = s.heading;
    st.localToWorld(m2.position.set(-s.lat2, 0, s.z2));
    m2.rotation.y = s.heading + s.turn2;
    m1.updateMatrixWorld(true);
    m2.updateMatrixWorld(true);
  }

  /** Punto del mondo nello spazio del busto di una persona (bersaglio della cinematica del braccio). */
  torsoPoint(person, world) {
    const v = person.mesh.userData.spine.worldToLocal(_q.copy(world));
    return [v.x, v.y, v.z];
  }

  /** Punto della barella (coordinate locali) nello spazio del busto. */
  gripPoint(person, x, y, z) {
    return this.torsoPoint(person, this.seq.stretcher.localToWorld(_w.set(x, y, z)));
  }

  /** Mani del primo paramedico sulle impugnature del maniglione. */
  handlePush(lean = 0.08) {
    const G = STRETCHER.grip;
    const m = this.seq.medic1;
    return { L: this.gripPoint(m, -G.x, G.y, G.z), R: this.gripPoint(m, G.x, G.y, G.z), lean };
  }

  /** Sguardo verso un punto del mondo, rispetto al corpo (opzione gaze dell'animatore). */
  gazeAt(person, world) {
    const m = person.mesh;
    const loc = m.worldToLocal(_q.copy(world));
    return { yaw: Math.atan2(loc.x, loc.z), pitch: Math.atan2(1.68 - loc.y, Math.max(0.2, Math.hypot(loc.x, loc.z))) };
  }

  headOf(mesh, out) {
    return mesh.userData.head.getWorldPosition(out);
  }

  update(dt) {
    const s = this.seq || this.parked;
    if (!s) return;
    const g = this.game;
    if (s === this.parked && !this.inside) { this.cleanup(); return; }
    const R = STRETCHER;
    if (s.phase === 'ride') {
      s.t += dt;
      const u = Math.min(1, s.t / s.dur);
      this.place(travel(u));
      const speed = (s.length * travelRate(u)) / s.dur;
      s.medic1.anim.update(dt, { speed, state: 'auto', push: this.handlePush(0.08 + 0.04 * Math.min(1, speed)) });
      s.medic2.anim.update(dt, { speed, state: 'auto', push: { R: this.gripPoint(s.medic2, -R.railX, R.railY, s.z2 + 0.1), lean: 0.03 } });
      s.doctor.anim.update(dt, { speed: 0, state: 'auto', gaze: this.gazeAt(s.doctor, this.headOf(g.player.mesh, _h)) });
      if (u >= 1) { s.phase = 'rail'; s.t = 0; }
    } else if (s.phase === 'rail') {
      // La sponda dal lato del letto scende nelle guide; la paramedica lascia la sponda, si gira e si avvicina
      s.t += dt;
      const k = smooth(s.t / RAIL_TIME);
      s.stretcher.userData.rail.position.y = -RAIL_DROP * smooth(s.t / (RAIL_TIME * 0.75));
      const lat0 = s.lat2, z0 = s.z2;
      s.lat2 = 0.78 - 0.16 * k;
      s.z2 = 0.35 - 0.13 * k;
      s.turn2 = (Math.PI / 2) * k;
      this.placeCrew();
      this.lieOnStretcher();
      const step = Math.hypot(s.lat2 - lat0, s.z2 - z0) / Math.max(dt, 1e-3);
      s.medic1.anim.update(dt, { speed: 0, state: 'auto', push: this.handlePush(0.06) });
      s.medic2.anim.update(dt, { speed: step, state: 'auto', gaze: this.gazeAt(s.medic2, this.headOf(g.player.mesh, _h)) });
      s.doctor.anim.update(dt, { speed: 0, state: 'auto', gaze: this.gazeAt(s.doctor, this.headOf(g.player.mesh, _h)) });
      if (s.t >= RAIL_TIME) {
        s.phase = 'slide';
        s.t = 0;
        s.from = { root: s.root.clone(), facing: s.facing };
        audio.stretcher(0.6);
      }
    } else if (s.phase === 'slide') {
      // «Al mio tre»: il paziente passa sul letto con un piccolo sollevamento; la paramedica lo accompagna con le mani
      s.t += dt;
      const u = Math.min(1, s.t / SLIDE_TIME);
      const k = smooth(u);
      s.root.lerpVectors(s.from.root, s.bedRoot, k);
      s.root.y += Math.sin(Math.PI * k) * 0.07;
      s.facing = angLerp(s.from.facing, s.bedFacing, k);
      g.player.setPose('lie', s.root, s.facing);
      let push2 = null;
      if (u < 0.26) {
        // Mani sul fianco del paziente (spalla e anca) dal lato della paramedica
        const sc = s.sc;
        const hd = _h.set(-Math.sin(s.facing), 0, -Math.cos(s.facing));
        const nx = -Math.cos(s.heading), nz = Math.sin(s.heading); // −X della barella (verso la paramedica)
        const A = _v.copy(s.root).addScaledVector(hd, 1.36 * sc);
        A.x += nx * 0.16 * sc; A.z += nz * 0.16 * sc;
        const L = this.torsoPoint(s.medic2, A);
        const Bp = _v.copy(s.root).addScaledVector(hd, 0.92 * sc);
        Bp.x += nx * 0.16 * sc; Bp.z += nz * 0.16 * sc;
        push2 = { L, R: this.torsoPoint(s.medic2, Bp), lean: 0.34 };
      }
      s.medic1.anim.update(dt, { speed: 0, state: 'auto', push: this.handlePush(0.06) });
      s.medic2.anim.update(dt, { speed: 0, state: 'auto', push: push2 });
      s.doctor.anim.update(dt, { speed: 0, state: 'auto', gaze: this.gazeAt(s.doctor, this.headOf(g.player.mesh, _h)) });
      if (u >= 1 && s.resolve) { const r = s.resolve; s.resolve = null; r(); }
    } else {
      // Visita e poi in piedi: i paramedici lasciano la presa e guardano il paziente, il medico lo visita
      s.t += dt;
      const target = this.headOf(g.player.mesh, _h);
      s.medic1.anim.update(dt, { speed: 0, state: 'auto', gaze: this.gazeAt(s.medic1, target) });
      s.medic2.anim.update(dt, { speed: 0, state: 'auto', gaze: this.gazeAt(s.medic2, target) });
      s.doctor.anim.update(dt, s.phase === 'visit'
        ? { speed: 0, state: 'tinker' }
        : { speed: 0, state: 'auto', gaze: this.gazeAt(s.doctor, target) });
    }
  }

  /** Barella e persone restano nella stanza: collider statici finché sono lì. */
  park() {
    const g = this.game;
    const s = this.seq;
    if (s) s.stretcher.userData.rail.position.y = -RAIL_DROP;
    const I = g.interior;
    if (!s || !I || !I.addBody) return;
    const O = INTERIOR_ORIGIN;
    const c = s.stretcher.localToWorld(_q.set(0, 0, -0.05));
    this.blocks.push(I.addBody(STRETCHER.halfW * 2, 1.05, 2.32, c.x - O.x, 0.525, c.z - O.z, s.heading));
    for (const p of [s.medic1, s.medic2, s.doctor]) {
      const m = p.mesh.position;
      this.blocks.push(I.addBody(0.5, 1.8, 0.5, m.x - O.x, 0.9, m.z - O.z));
    }
  }

  cleanup() {
    const g = this.game;
    for (const b of this.blocks) {
      g.physics.removeBody(b);
      const list = g.interior && g.interior.bodies;
      if (list) { const i = list.indexOf(b); if (i >= 0) list.splice(i, 1); }
    }
    this.blocks.length = 0;
    this.parked = null;
    if (this.scene) {
      g.scene.remove(this.scene);
      disposeObject3D(this.scene);
      this.scene = null;
    }
    this.people = [];
  }

  /** Accettazione: visita (se ferito) oppure pagamento del conto. */
  reception() {
    const g = this.game;
    const st = g.state;
    const bill = st.hospitalBill;
    if (bill > 0) {
      g.dialogs.show({
        title: 'Ospedale · accettazione',
        subtitle: `Conto delle cure da saldare: <b>${formatMoney(bill)}</b>. Non puoi uscire finché non paghi.`,
        body: `${g.dialogs.payToggleHtml()}<div class="hosp-bill"><span>Cure e ricovero</span><b>${formatMoney(bill)}</b></div>
          <div class="chips"><button class="btn-solid" data-act="paybill">Paga ${formatMoney(bill)}</button><button class="btn-ghost" data-act="cannot">Non posso pagare</button></div>`,
        handlers: {
          pay: (d) => { g.dialogs.payMethod = d.m; this.reception(); },
          paybill: () => {
            if (!st.payWith(bill, g.dialogs.payMethod)) { g.toast('Fondi insufficienti: prova con la carta o chiama aiuto.', 2600); return; }
            st.hospitalBill = 0;
            audio.cash();
            g.dialogs.close();
            g.toast('Conto pagato. Arrivederci e riguardati!', 2600);
            g.autosaver.saveNow();
          },
          cannot: () => { g.dialogs.close(); this.cannotPay(); },
        },
      });
      return;
    }
    if (st.health >= st.maxHealth - 0.5) { g.toast('Il medico ti visita: sei in perfetta salute!'); return; }
    g.dialogs.show({
      title: 'Ospedale · accettazione',
      subtitle: `Visita e cure complete: ${formatMoney(SERVICE_PRICES.hospital)} (da pagare all'uscita).`,
      body: '<p>Un infermiere ti accompagna in barella fino alla stanza di ricovero.</p><div class="chips"><button class="btn-solid" data-act="visit">Fatti visitare</button></div>',
      handlers: {
        visit: async () => {
          g.dialogs.close();
          await fadeTo(1, 0.5, '#000');
          if (g.disposed) return;
          this.admit({ reason: 'visit', bill: SERVICE_PRICES.hospital, title: 'Un infermiere ti fa stendere sulla barella…' });
        },
      },
    });
  }

  /** Niente soldi: arriva la polizia → prigione per un giorno, −10 Aura, multa di € 900 (debito). */
  cannotPay() {
    const g = this.game;
    const st = g.state;
    const fine = SERVICE_PRICES.unpaidHospitalFine;
    st.hospitalBill = 0;
    st.cash -= fine; // può andare in negativo: debito
    st.changeAura(-10, 'Non hai pagato le cure in ospedale');
    st.changeHappiness(-8, 'Arrestato in ospedale');
    audio.siren(4);
    g.toast('L\'accettazione chiama la polizia…', 2400);
    setTimeout(() => {
      if (g.disposed) return;
      g.arrest(`Non hai pagato le cure: multa di ${formatMoney(fine)} (saldo: ${formatMoney(st.cash)}) e −10 Aura.`);
    }, 1800);
  }

  dispose() {
    audio.heartMonitor(false);
    this.cleanup();
    this.seq = null;
  }
}
