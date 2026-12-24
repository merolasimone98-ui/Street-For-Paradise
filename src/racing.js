// Autodromo: Ufficio Gare, prove libere, qualifiche e Gran Premi di F1 e MotoGP contro 9 piloti dell'IA.
// Semaforo di partenza, IA con traiettoria ideale, sorpassi e errori, penalità per il taglio delle curve,
// telemetria (marcia, giri, settori, delta, grafico della velocità) e podio con trofei per i primi 3.
import * as THREE from 'three';
import { Vehicle, DetailBatch, SPECS } from './vehicle.js';
import { VEHICLE_MODELS, registerPrices } from './items.js';
import { CIRCUIT, TEAMS, PLAYER_TEAM, trackData, TRACK_TYPES, CLASSIC_LAYOUT } from './circuit.js';
import { makePerson, HumanAnimator, randomLook, makeHelmet } from './characters.js';
import { PodiumCeremony } from './sportscenes.js';
import { trophyMetal } from './podiumfx.js';
import { AdaptiveSkill } from './sportgames.js';
import { DIFFICULTIES } from './sports.js';
import { localFirstName, localSurname } from './names.js';
import { audio } from './audio.js';
import { tr } from './i18n.js';
import { formatMoney } from './birthdata.js';
import { fadeTo, disposeObject3D } from './ui.js';

/** Campionati: mezzo, quote d'iscrizione, premi base [1°, 2°, 3°], distanze di sicurezza e ingombri. */
export const SERIES = {
  f1: {
    id: 'f1', name: 'Formula 1', icon: '🏎️', model: 'f1', sound: 'formula', laps: 5, fee: 500, practice: 150,
    prizes: [8000, 4500, 2500], gap: 9, wide: 1.05, len: 5.6, desc: 'Monoposto da oltre 300 km/h, 8 marce, ali e halo.',
  },
  motogp: {
    id: 'motogp', name: 'MotoGP', icon: '🏍️', model: 'motogp', sound: 'motogp', laps: 5, fee: 350, practice: 120,
    prizes: [6000, 3500, 2000], gap: 5, wide: 0.6, len: 2.4, desc: 'Prototipo da 300 km/h: pieghe estreme, impennate e casco da gara.',
  },
};
// Iscrizione e prove secondo il prestigio della città (i premi restano uguali ovunque)
for (const s of Object.values(SERIES)) registerPrices(s, ['fee', 'practice']);
/** Moltiplicatore dei premi per difficoltà. */
export const PRIZE_MULT = { facile: 0.6, media: 1, difficile: 1.5 };
/** Aura (esatta) e Felicità per il podio. */
export const RACE_AURA = [2, 1, 1];
const RACE_HAPPY = [10, 7, 5];
const TROPHIES = ['trofeo_oro', 'trofeo_argento', 'trofeo_bronzo'];
const DIFF_DESC = {
  facile: 'Piloti prudenti: frenano presto e sbagliano qualche curva.',
  media: 'Piloti veloci e costanti: ogni tuo errore si paga.',
  difficile: 'Piloti quasi perfetti: si adattano alla gara e non mollano.',
};
const PIT_LIMIT = 60 / 3.6;
const PLAYER_NUMBER = 18; // il protagonista comincia a 18 anni
const NUMBERS = [1, 4, 5, 7, 11, 14, 16, 22, 23, 31, 33, 44, 46, 55, 63, 77, 81, 93, 99];
const BINS = 220; // campioni del grafico della velocità per giro

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rand = (a, b) => a + Math.random() * (b - a);
const wrapAngle = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
const css = (hex) => `#${(hex >>> 0).toString(16).padStart(6, '0').slice(-6)}`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Tempo come m:ss.mmm (— se manca). */
export function lapText(t) {
  if (t == null || !isFinite(t)) return '—';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

/** Sigla di tre lettere dal cognome (senza accenti). */
function codeOf(surname) {
  const s = String(surname || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-zЀ-ӿ]/g, '').toUpperCase();
  return (s + 'XXX').slice(0, 3);
}

/** Marcia e regime (0..1) dell'IA in base alla velocità (stesso cambio dei veicoli guidati). */
function aiGear(v, speed) {
  const n = v.gears || 6, vmax = v.spec.maxSpeed;
  let g = 1;
  while (g < n && speed > Math.pow(g / n, 0.85) * vmax * 0.92) g++;
  return { gear: g, rpm: clamp(speed / Math.max(1, Math.pow(g / n, 0.85) * vmax), 0, 1) };
}

/**
 * Profilo di velocità lungo la traiettoria ideale: massima velocità a cui lo sterzo del mezzo
 * (imbardata = S / (1 + v / D)) segue la curvatura KL, poi frenate all'indietro e accelerazioni in avanti.
 */
function speedProfile(T, spec, twoWheel) {
  const N = T.N, ds = T.ds;
  const S = spec.steer * (twoWheel ? 1.18 : 1), D = spec.damp || (twoWheel ? 50 : 30);
  const v = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const k = Math.max(1e-4, Math.abs(T.KL[i]));
    const vk = (-D + Math.sqrt(D * D + (4 * D * S) / k)) / 2; // v (1 + v / D) = S / k
    v[i] = Math.min(spec.maxSpeed * 0.985, vk * 0.93);
  }
  const brake = spec.brake * 0.8;
  for (let r = 0; r < 2; r++) {
    for (let i = N - 1; i >= 0; i--) { const j = (i + 1) % N; v[i] = Math.min(v[i], Math.sqrt(v[j] * v[j] + 2 * brake * ds)); }
  }
  for (let r = 0; r < 2; r++) {
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      const a = spec.accel * Math.max(0.15, 1 - v[i] / spec.maxSpeed);
      v[j] = Math.min(v[j], Math.sqrt(v[i] * v[i] + 2 * a * ds));
    }
  }
  return v;
}

/**
 * Unisce per materiale le mesh statiche di un nodo (escluse le parti che ruotano: ruote e sterzo, e gli oggetti
 * trasparenti o con texture): i mezzi dell'IA non si deformano, così costano poche draw call.
 */
function flatten(root, pivots) {
  const B = new DetailBatch();
  const dead = [];
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const m = new THREE.Matrix4();
  const visit = (node) => {
    for (const c of node.children) {
      if (pivots.has(c) || c.visible === false) continue;
      if (c.isMesh && !Array.isArray(c.material) && !c.material.transparent && !c.material.map && c.geometry.attributes.normal) {
        m.multiplyMatrices(inv, c.matrixWorld);
        const g = c.geometry.clone();
        g.applyMatrix4(m);
        B.add(c.material, g, 0, 0, 0);
        dead.push(c);
      }
      if (c.children.length) visit(c);
    }
  };
  visit(root);
  for (const c of dead) {
    c.parent.remove(c);
    c.geometry.dispose();
  }
  B.build(root);
}
function flattenVehicle(v) {
  const pivots = new Set([...v.wheels.map((w) => w.node), ...v.steerNodes]);
  flatten(v.mesh, pivots);
  for (const p of pivots) flatten(p, pivots);
  v.deformables = [];
}

/** Trofeo (coppa su base nera) per il podio dell'Autodromo. */
function makeTrophy(place) {
  const g = new THREE.Group();
  const metal = trophyMetal(place);
  metal.side = THREE.DoubleSide;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 0.07, 18), new THREE.MeshPhysicalMaterial({ color: 0x15161a, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.06 }));
  base.position.y = 0.035;
  const prof = [[0, 0.07], [0.03, 0.07], [0.016, 0.1], [0.013, 0.16], [0.03, 0.18], [0.07, 0.23], [0.085, 0.31], [0.082, 0.33]];
  const cup = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 24), metal);
  g.add(base, cup);
  for (const sx of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.007, 6, 14, Math.PI), metal);
    h.position.set(sx * 0.085, 0.27, 0);
    h.rotation.z = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
    g.add(h);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

/** Premiazione dell'Autodromo: come quella della Cittadella, ma con i trofei al posto delle medaglie. */
class RacePodium extends PodiumCeremony {
  get winText() { return 'vince il Gran Premio'; }

  giveMedal(n) {
    const ath = this.athletes.find((a) => a.n === n);
    if (!ath || ath.medal) return;
    if (n === 1 && this.cup) {
      // Il vincitore riceve la grande coppa del Gran Premio: la porta il giudice e gliela consegna subito dopo
      ath.medal = this.cup;
      audio.medal(1);
      this.onMedal(null, 1);
      return;
    }
    const m = makeTrophy(n);
    m.position.set(0, 0.28, 0.3);
    ath.spine.add(m);
    ath.medal = m;
    this.medals.push({ m, spine: ath.spine });
    audio.medal(n);
    this.onMedal(m, n, [0.05, 0.27, 0.075]);
  }
}

/**
 * Servizio gare dell'Autodromo (uno per partita): game.racing.
 * Sessioni: 'practice' (prove libere, dalla piazzola box), 'race' (qualifica facoltativa, griglia, semaforo, gara).
 */
export class RaceService {
  constructor(game) {
    this.game = game;
    this.session = null;
    this.profiles = {};
    this._p = {};
    this._q = {};
    this.disposed = false;
  }

  get circuit() {
    return this.game.world && this.game.world.circuit;
  }

  /** Dati del tracciato della città in cui si trova l'Autodromo (ogni città ha il suo). */
  get T() {
    const c = this.circuit;
    return c && c.T ? c.T : trackData();
  }

  /** Giri del Gran Premio: circa 6,3 km di gara su ogni tracciato (5 giri su quello storico da 1,26 km). */
  lapsFor(series) {
    return clamp(Math.round((series.laps * 1260) / this.T.L), 3, 7);
  }

  /** Chiave del record personale: la serie sul tracciato storico, "serie@città" sugli altri. */
  recordKey(seriesId) {
    const id = this.T.id || CLASSIC_LAYOUT;
    return id === CLASSIC_LAYOUT ? seriesId : `${seriesId}@${id}`;
  }

  /** true durante prove, qualifiche e gare (blocca Inferno e altri eventi). */
  get active() {
    return !!this.session;
  }

  /** Il veicolo da gara del giocatore (o null). */
  get vehicle() {
    return this.session ? this.session.vehicle : null;
  }

  /** Casco da gara in sella al prototipo MotoGP. */
  helmetFor(v) {
    return this.session && v === this.session.vehicle && v.spec.ride ? 'casco_gara' : null;
  }

  /** Profilo di velocità (calcolato una volta per campionato e tracciato). */
  profile(series) {
    const key = `${series.id}@${this.T.id}`;
    if (!this.profiles[key]) {
      const def = VEHICLE_MODELS[series.model];
      const spec = { ...SPECS[def.kind], ...(def.spec || {}) };
      this.profiles[key] = speedProfile(this.T, spec, !!spec.ride);
    }
    return this.profiles[key];
  }

  /** Tempo sul giro stimato con un passo (frazione del profilo). */
  lapTimeFor(series, pace) {
    const v = this.profile(series), T = this.T;
    let t = 0;
    for (let i = 0; i < T.N; i++) t += T.ds / Math.max(3, v[i] * pace);
    return t;
  }

  prizes(series, diff) {
    return SERIES[series].prizes.map((p) => Math.round((p * PRIZE_MULT[diff]) / 50) * 50);
  }

  /* =====================================================================
     Ufficio Gare
     ===================================================================== */
  office() {
    const g = this.game;
    const st = g.state;
    if (this.session || g.transitioning || !this.circuit) return;
    if (g.driving) { g.toast('Scendi dal veicolo per entrare nell\'Ufficio Gare.', 2400); return; }
    if (g.hour < CIRCUIT.open || g.hour >= CIRCUIT.close) {
      g.toast(`L'Ufficio Gare è aperto dalle ${CIRCUIT.open} alle ${CIRCUIT.close}. Torna più tardi!`, 3000);
      return;
    }
    if (g.police && g.police.stars > 0) { g.toast('Con la polizia alle calcagna non ti fanno iscrivere alle gare.', 3000); return; }
    const rc = st.racing;
    // Scheda del tracciato della città: sagoma (coordinate del mondo), tipo, lunghezza e giri del Gran Premio
    const c = this.circuit, T = this.T, ty = TRACK_TYPES[c.type] || TRACK_TYPES.tecnico;
    const pts = [];
    for (let i = 0; i < T.N; i += 3) pts.push(`${T.X[i].toFixed(1)},${T.Z[i].toFixed(1)}`);
    const poly = pts.join(' ');
    const trackCard = `<div class="race-track">
        <svg class="race-track-map" viewBox="${CIRCUIT.x0} ${CIRCUIT.z0} ${CIRCUIT.x1 - CIRCUIT.x0} ${CIRCUIT.z1 - CIRCUIT.z0}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <polygon points="${poly}" fill="none" stroke="rgba(0,0,0,0.6)" stroke-width="17" stroke-linejoin="round"/>
          <polygon points="${poly}" fill="none" stroke="#e8e8e8" stroke-width="10" stroke-linejoin="round"/>
          <rect x="${CIRCUIT.startX - 2.5}" y="-534" width="5" height="18" fill="#f0b43c"/>
        </svg>
        <div class="race-track-info"><b><span data-notr>${ty.icon}</span> <span>${c.trackName}</span></b><span>${ty.label} · ${Math.round(T.L)} m · ${this.lapsFor(SERIES.f1)} giri</span><span class="muted">${ty.desc}</span></div>
      </div>`;
    const rows = Object.values(SERIES).map((s) => {
      const done = rc.played[`${s.id}:${g.day}`];
      const best = rc.best[this.recordKey(s.id)];
      const gp = done
        ? '<span class="muted">Gran Premio di oggi già disputato</span>'
        : `<button class="btn-solid small" data-act="gp" data-s="${s.id}">Gran Premio · ${formatMoney(s.fee)}</button>`;
      return `<div class="shop-row">
        <div class="shop-icon">${s.icon}</div>
        <div class="shop-info"><b>${s.name}</b><span>${s.desc}</span><span class="muted">${best ? `Record personale: ${lapText(best)}` : 'Nessun giro cronometrato'}</span></div>
        <div class="sport-acts">${gp}<button class="btn-ghost small" data-act="practice" data-s="${s.id}">Prove libere · ${formatMoney(s.practice)}</button></div>
      </div>`;
    }).join('');
    const t = rc.trophies;
    g.dialogs.show({
      title: `🏁 ${tr(this.circuit.name)} · ${tr('Ufficio Gare')}`,
      subtitle: `Ogni giorno un Gran Premio di F1 e uno di MotoGP (${this.lapsFor(SERIES.f1)} giri, 9 avversari). Premi in denaro, Aura e trofeo ai primi 3.`,
      wide: true,
      body: `${trackCard}<div class="shop-list">${rows}</div>
        <p class="muted race-cabinet">Bacheca: 🏆 ${t.gold} · 🥈 ${t.silver} · 🥉 ${t.bronze} · Gare: ${rc.races} · Vittorie: ${rc.wins}</p>`,
      handlers: {
        gp: (d) => this.chooseDifficulty(d.s),
        practice: (d) => this.confirmPractice(d.s),
      },
    });
  }

  confirmPractice(id) {
    const g = this.game;
    const s = SERIES[id];
    if (!this.pay(s.practice)) return;
    g.dialogs.close();
    this.start(id, 'practice', 'media', false);
  }

  /** Quota pagata in contanti (o con la carta, se i contanti non bastano). */
  pay(amount) {
    const g = this.game;
    const st = g.state;
    if (st.pay(amount) || st.payWith(amount, 'card')) { audio.cash(); return true; }
    g.toast(`Non hai abbastanza soldi: servono ${formatMoney(amount)}.`, 2600);
    audio.error && audio.error();
    return false;
  }

  chooseDifficulty(id) {
    const g = this.game;
    const s = SERIES[id];
    const cards = Object.entries(DIFFICULTIES).map(([d, info]) => {
      const p = this.prizes(id, d);
      return `<button class="diff-card" data-act="go" data-d="${d}">
        <b>${info.label}</b>
        <em>${DIFF_DESC[d]}</em>
        <span>1° ${formatMoney(p[0])} · +${RACE_AURA[0]} Aura</span><span>2° ${formatMoney(p[1])} · +${RACE_AURA[1]} Aura</span><span>3° ${formatMoney(p[2])} · +${RACE_AURA[2]} Aura</span>
      </button>`;
    }).join('');
    g.dialogs.show({
      title: `${s.icon} ${s.name} · Gran Premio`,
      subtitle: `Iscrizione ${formatMoney(s.fee)} · ${this.lapsFor(s)} giri · scegli il livello degli avversari.`,
      wide: true,
      body: `<div class="diff-grid">${cards}</div>`,
      handlers: { go: (d) => this.chooseGrid(id, d.d) },
    });
  }

  chooseGrid(id, diff) {
    const g = this.game;
    const s = SERIES[id];
    g.dialogs.show({
      title: `${s.icon} ${s.name} · Qualifiche`,
      subtitle: 'Un giro lanciato da solo in pista decide la tua posizione in griglia. Se tagli una curva il giro non vale.',
      body: `<div class="dlg-buttons"><button class="btn-solid" data-act="quali">Giro di qualifica</button><button class="btn-ghost" data-act="last">Parti ultimo in griglia</button></div>`,
      handlers: {
        quali: () => this.enterRace(id, diff, true),
        last: () => this.enterRace(id, diff, false),
      },
    });
  }

  enterRace(id, diff, quali) {
    const g = this.game;
    const s = SERIES[id];
    const key = `${id}:${g.day}`;
    if (g.state.racing.played[key]) { g.dialogs.close(); return; }
    if (!this.pay(s.fee)) return;
    g.state.racing.played[key] = true;
    g.dialogs.close();
    this.start(id, 'race', diff, quali);
  }

  /* =====================================================================
     Avvio della sessione
     ===================================================================== */
  async start(id, mode, diff, quali) {
    const g = this.game;
    if (this.session || g.transitioning || !this.circuit) return;
    const series = SERIES[id];
    const skill = DIFFICULTIES[diff].skill;
    const T = this.T;
    const S = this.session = {
      series, mode, diff, skill, quali, laps: this.lapsFor(series),
      phase: 'setup', clock: 0, t: 0, ai: [], entries: [], vehicle: null, player: null,
      profile: this.profile(series), adaptive: new AdaptiveSkill(skill),
      lightsT: 0, lightsN: 0, holdT: 0, coolT: 0, hudT: 0, boardT: 0, pylonT: 0, msgT: 0,
      confirmT: 0, camMode: 0, fastest: null, slot: null, ending: false, engines: new Map(),
    };
    this.circuit.racing = true;
    g.openUi('race');
    g.hud.hidePrompt();
    await fadeTo(1, 0.4, '#000');
    if (this.session !== S || this.disposed) return;
    this.clearTrack();
    // Mezzo del giocatore: squadra Paradise Racing, numero 18
    const team = TEAMS[PLAYER_TEAM];
    const v = g.vehicles.add({ model: series.model, color: team.color, accent: team.accent, helmet: team.color, number: PLAYER_NUMBER, x: 9000, z: 9000, heading: 0, owner: 'race' });
    v.speedUnit = g.settings.speedUnit;
    S.vehicle = v;
    const ch = g.character || {};
    S.player = {
      ai: false, v, team, name: `${ch.name || 'Tu'} ${ch.surname || ''}`.trim(), code: codeOf(ch.surname || ch.name || 'TU'), color: team.color, num: PLAYER_NUMBER,
      s: 0, off: 0, speed: 0, prog: 0, lap: 0, hint: -1, onTrack: true, lapStart: 0, lapInvalid: false, last: null, best: null,
      sector: 0, sectorStart: 0, sectors: [null, null, null], bestSectors: [null, null, null], lastSectors: [null, null, null],
      cuts: 0, penalty: 0, exc: null, finishT: null, dnf: false, wrongT: 0, downT: 0, prevX: 0, prevZ: 0,
      curTimes: new Float32Array(BINS), curSpeed: new Float32Array(BINS), bestTimes: null, bestSpeed: null, laps: [],
      qTime: null,
    };
    S.entries.push(S.player);
    if (mode === 'practice') {
      // Quattro piloti dell'IA girano in pista per compagnia (senza classifica)
      for (let k = 0; k < 4; k++) {
        const c = this.makeAI(k, TEAMS[(k * 2 + 1) % 9], k);
        const s0 = T.L * (0.12 + k * 0.22);
        this.placeAI(c, s0, T.LINE[Math.floor(s0 / T.ds) % T.N], S.profile[Math.floor(s0 / T.ds) % T.N] * c.basePace);
        c.go = 0;
      }
      const box = this.circuit.pitBox(PLAYER_TEAM);
      this.mountAt(box.x, box.z, box.heading, 0);
      this.trackPlayerReset(true);
      S.phase = 'practice';
      S.title = 'PROVE LIBERE';
    } else {
      for (let k = 0; k < 9; k++) this.makeAI(k, TEAMS[k], k);
      // Tempi di qualifica dell'IA (stimati dal passo, con un po' di variabilità)
      for (const c of S.ai) c.qTime = this.lapTimeFor(series, this.aiPace(c, 0)) * rand(0.997, 1.006);
      if (quali) {
        for (const c of S.ai) this.hideAI(c);
        const s0 = T.L - 110;
        const p = T.at(s0, this._p);
        const off = T.LINE[p.i];
        this.mountAt(p.x - p.tz * off, p.z + p.tx * off, p.h, 30);
        this.trackPlayerReset(false);
        S.phase = 'quali';
        S.title = 'QUALIFICHE';
        S.qualiLimit = this.lapTimeFor(series, 0.85) * 2.4 + 25;
        const pole = [...S.ai].sort((a, b) => a.qTime - b.qTime)[0];
        S.poleText = `${pole.code} ${lapText(pole.qTime)}`;
      } else {
        this.setupGrid();
      }
    }
    this.buildHud();
    g.rig.yaw = S.vehicle.heading + Math.PI;
    g.rig.pitch = 0.18;
    await fadeTo(0, 0.5);
    if (this.session !== S) return;
    if (S.phase === 'quali') this.msg(`Giro di qualifica: la pole provvisoria è ${S.poleText}`, 3600);
    if (S.phase === 'practice') this.msg('Prove libere: esci dalla corsia box (limite 60 km/h) e migliora il tuo tempo.', 4200);
  }

  /** Il giocatore sale sul proprio mezzo da gara nel punto indicato (con velocità iniziale). */
  mountAt(x, z, heading, speed) {
    const g = this.game;
    const v = this.session.vehicle;
    if (g.driving && g.driving !== v) g.exitVehicle();
    v.teleport(x, z, heading, 0);
    if (g.driving !== v) {
      g.player.setPosition(x, 0.4, z, heading);
      g.mountVehicle(v);
    }
    v.teleport(x, z, heading, speed);
    v.gear = 1;
    g.rig.yaw = heading + Math.PI;
  }

  /** Azzera il tracciamento del giocatore nel punto in cui si trova. */
  trackPlayerReset(practice) {
    const S = this.session, P = S.player, T = this.T;
    const pos = S.vehicle.body.position;
    const nr = T.nearest(pos.x, pos.z);
    P.hint = nr.i;
    P.s = nr.s;
    P.off = nr.off;
    // Si parte sempre prima della linea (griglia, giro lanciato, box): il primo passaggio apre il giro 1
    void practice;
    P.prog = nr.s - T.L;
    P.lap = 0;
    P.prevX = pos.x;
    P.prevZ = pos.z;
    P.exc = null;
    P.lapInvalid = false;
    P.sector = 0;
    P.sectors = [null, null, null];
  }

  /** Veicoli fermi in pista o nella corsia box: spostati nel parcheggio del paddock. */
  clearTrack() {
    const g = this.game, c = this.circuit, T = this.T;
    const bays = c.parkingBays.slice();
    for (const v of g.vehicles.list) {
      if (v.owner === 'race' || v === g.driving || v.inGarage) continue;
      const p = v.body.position;
      if (p.x < CIRCUIT.x0 - 10 || p.x > CIRCUIT.x1 + 10 || p.z < CIRCUIT.z0 - 10 || p.z > CIRCUIT.z1 + 4) continue;
      const nr = T.nearest(p.x, p.z);
      const inPit = p.x > 280 && p.x < 602 && p.z > -523 && p.z < -500;
      if (nr.d > CIRCUIT.W / 2 + 6 && !inPit) continue;
      const bay = bays.find((b) => !g.vehicles.list.some((o) => o !== v && Math.hypot(o.body.position.x - b.x, o.body.position.z - b.z) < 2.2));
      if (!bay) continue;
      bays.splice(bays.indexOf(bay), 1);
      v.teleport(bay.x, bay.z, bay.heading, 0);
      v.body.aabbNeedsUpdate = true;
    }
  }

  /* =====================================================================
     Piloti dell'IA
     ===================================================================== */
  makeAI(k, team, idx) {
    const g = this.game, S = this.session;
    const sex = Math.random() < 0.75 ? 'm' : 'f';
    const first = localFirstName(sex);
    // Cognome con una sigla diversa da quella degli altri piloti (e del giocatore), per il tabellone
    const codes = new Set(S.entries.map((e) => e.code));
    let last = localSurname();
    for (let tries = 0; tries < 12 && codes.has(codeOf(last)); tries++) last = localSurname();
    const taken = new Set([PLAYER_NUMBER, ...S.ai.map((c) => c.num)]);
    const pool = NUMBERS.filter((n) => !taken.has(n));
    const num = pool[Math.floor(Math.random() * pool.length)] ?? 2 + idx;
    const v = new Vehicle(g.scene, g.physics, {
      model: S.series.model, color: team.color, accent: team.accent, helmet: team.accent, number: num,
      x: 9100 + idx * 12, z: 9100, heading: 0, owner: 'race',
    });
    v.setKinematic();
    v.speedUnit = g.settings.speedUnit;
    flattenVehicle(v);
    let rider = null;
    if (v.spec.ride) {
      const mesh = makePerson({ ...randomLook(), sex, shirt: team.color, pants: team.accent, shoes: 0x111111, sleeves: 'long', cap: null, glasses: null });
      if (mesh.userData.head) mesh.userData.head.add(makeHelmet('integrale', team.color, team.accent));
      mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      mesh.position.set(0, v.spec.seatY - mesh.userData.hipHeight, v.spec.seatZ);
      v.mesh.add(mesh);
      const anim = new HumanAnimator(mesh);
      anim.update(1 / 60, { speed: 0, state: 'ride', lean: 0 });
      rider = { mesh, anim, t: 0 };
    }
    // Abilità individuale: il gruppo è distribuito attorno al livello scelto
    const skillOff = (4 - idx) * 0.018 + rand(-0.008, 0.008);
    const c = {
      ai: true, v, rider, team, name: `${first} ${last}`, code: codes.has(codeOf(last)) ? codeOf(first.slice(0, 1) + last) : codeOf(last), color: team.color, num,
      skillOff, skill: clamp(S.skill + skillOff, 0.05, 1), basePace: 0, s: 0, off: 0, speed: 0, prevSpeed: 0, heading: 0,
      prog: 0, lap: 0, lapStart: 0, best: null, last: null, finishT: null, onTrack: true, hidden: false,
      passSide: 0, passT: 0, slowT: 0, wideT: 0, wideDir: 1, go: 0, braking: false, qTime: null,
    };
    c.basePace = this.aiPace(c, 0);
    S.ai.push(c);
    S.entries.push(c);
    return c;
  }

  /** Passo dell'IA: 0,72-0,98 del profilo secondo l'abilità (che cresce un po' verso la fine). */
  aiPace(c, prog01) {
    const S = this.session;
    const sv = clamp(S.adaptive.value(0, 0, prog01) + c.skillOff, 0.05, 1);
    return 0.72 + 0.26 * sv;
  }

  placeAI(c, s, off, speed) {
    const T = this.T;
    c.s = T.wrapS(s);
    c.off = off;
    c.speed = speed;
    c.prevSpeed = speed;
    const p = T.at(c.s, this._p);
    c.heading = p.h;
    c.v.teleport(p.x - p.tz * off, p.z + p.tx * off, p.h, 0);
    c.v.body.position.y = 0;
    c.v.speed = speed;
    c.v.mesh.visible = true;
    c.hidden = false;
    c.onTrack = true;
  }

  hideAI(c) {
    c.hidden = true;
    c.onTrack = false;
    c.v.teleport(9100 + this.session.ai.indexOf(c) * 12, 9100, 0, 0);
    c.v.body.position.y = 0;
    c.v.mesh.visible = false;
  }

  /** Griglia di partenza: ordine dei tempi di qualifica (il giocatore senza tempo valido parte ultimo). */
  setupGrid() {
    const S = this.session, P = S.player, T = this.T;
    const order = [...S.ai].sort((a, b) => a.qTime - b.qTime);
    let slot = order.length;
    if (P.qTime != null) slot = order.filter((c) => c.qTime < P.qTime).length;
    order.splice(slot, 0, P);
    S.grid = order;
    order.forEach((e, i) => {
      const gs = this.circuit.gridSlot(i);
      const nr = T.nearest(gs.x, gs.z);
      if (e.ai) {
        this.placeAI(e, nr.s, nr.off, 0);
        e.prog = nr.s - T.L;
        e.lap = 0;
        e.go = 0.12 + (1 - e.skill) * 0.3 + rand(0, 0.15);
      } else {
        S.slot = gs;
        this.mountAt(gs.x, gs.z, gs.heading, 0);
        this.trackPlayerReset(false);
      }
    });
    S.gridPos = slot + 1;
    S.phase = 'grid';
    S.title = 'GRAN PREMIO';
    S.t = 0;
    S.clock = 0;
    this.circuit.setStartLights(0);
  }

  /* =====================================================================
     Aggiornamento (prima del passo della fisica)
     ===================================================================== */
  update(dt) {
    const S = this.session;
    if (!S || dt <= 0) return;
    const g = this.game;
    // Premiazione sul podio del paddock (giudice, trofei, coriandoli): la anima il ciclo di gioco
    if (this.ceremony) { this.ceremony.update(dt); return; }
    // Svenimento, ricovero o altre transizioni del gioco: la sessione si chiude senza premi
    if (g.transitioning && !S.ending) { this.end(true); return; }
    if (S.phase === 'setup' || S.phase === 'done') return;
    S.t += dt;
    if (S.confirmT > 0) S.confirmT -= dt;
    if (S.msgT > 0) { S.msgT -= dt; if (S.msgT <= 0 && this.hud) this.hud.msg.classList.remove('on'); }
    // C: cambio visuale (inseguimento vicino/lontano, abitacolo della monoposto o camera bassa sulla moto)
    if (g.input.consumePressed('KeyC') && g.driving === S.vehicle) this.cycleCamera();
    switch (S.phase) {
      case 'grid':
        this.holdOnGrid();
        if (S.t > 2.2) { S.phase = 'lights'; S.lightsT = 0; S.lightsN = 0; S.holdT = rand(0.2, 1.2); this.msg('Pronti al via!', 1600); }
        break;
      case 'lights': {
        this.holdOnGrid();
        S.lightsT += dt;
        const n = Math.min(5, Math.floor(S.lightsT));
        if (n !== S.lightsN && n > 0) {
          S.lightsN = n;
          this.circuit.setStartLights(n);
          audio.startLight(n);
        }
        if (S.lightsT >= 5 + S.holdT) {
          this.circuit.setStartLights(0);
          audio.startLight(0);
          S.lightsN = 0;
          S.phase = 'race';
          S.clock = 0;
          this.circuit.crowd.excite = 1;
          audio.cheer();
          this.msg('VIA!', 1200, 'go');
        }
        break;
      }
      case 'race':
      case 'quali':
      case 'practice':
      case 'cool':
        S.clock += dt;
        if (S.phase === 'cool') {
          S.coolT += dt;
          if (S.coolT > (S.player.dnf ? 1.6 : 3.6) && !S.ending) this.wrapUp();
        }
        break;
      default:
        break;
    }
    this.updateAI(dt);
    this.updatePlayer(dt);
  }

  /** Prima del via il giocatore resta fermo nella piazzola (il motore si può far ruggire). */
  holdOnGrid() {
    const S = this.session, v = S.vehicle;
    if (!S.slot || this.game.driving !== v) return;
    v.speed = 0;
    v.body.velocity.set(0, 0, 0);
    v.body.angularVelocity.set(0, 0, 0);
    v.body.position.x = S.slot.x;
    v.body.position.z = S.slot.z;
    v.body.quaternion.setFromEuler(0, S.slot.heading, 0);
  }

  cycleCamera() {
    const g = this.game, S = this.session, v = S.vehicle;
    S.camMode = (S.camMode + 1) % 3;
    const ride = !!v.spec.ride;
    g.rig.firstPerson = false;
    if (S.camMode === 0) { g.rig.targetDist = ride ? 4.8 : 7.5; g.rig.height = ride ? 1.6 : 1.3; }
    else if (S.camMode === 1) { g.rig.targetDist = ride ? 7.5 : 11; g.rig.height = ride ? 2.0 : 1.8; }
    else if (ride) { g.rig.targetDist = 3.0; g.rig.height = 1.15; }
    else g.rig.firstPerson = true; // abitacolo della monoposto (volante con display)
    audio.click();
  }

  /* ---------------- IA ---------------- */
  updateAI(dt) {
    const S = this.session;
    const moving = S.phase === 'race' || S.phase === 'cool' || S.phase === 'practice';
    for (const c of S.ai) {
      if (c.hidden) continue;
      if (!moving || (S.phase === 'race' && S.clock < c.go)) {
        const b = c.v.body;
        b.velocity.set(0, 0, 0);
        c.v.speed = 0;
        c.speed = 0;
        continue;
      }
      this.driveAI(c, dt);
    }
  }

  /** Distanza lungo la pista da a a b (positiva se b è davanti), sull'anello. */
  rel(a, b) {
    const L = this.T.L;
    let d = b.s - a.s;
    if (d > L / 2) d -= L;
    if (d < -L / 2) d += L;
    return d;
  }

  driveAI(c, dt) {
    const S = this.session, T = this.T, N = T.N, ser = S.series;
    const i = Math.floor(T.wrapS(c.s) / T.ds) % N;
    const prog01 = S.mode === 'race' ? clamp(c.prog / (S.laps * T.L), 0, 1) : 0.5;
    let pace = this.aiPace(c, prog01);
    if (S.mode === 'race' && S.player && !S.player.dnf) {
      // Leggero adattamento: chi è staccato dal giocatore spinge un po' di più, chi è davanti rifiata
      const lead = clamp((S.player.prog - c.prog) / 120, -1, 1);
      pace *= 1 + (lead > 0 ? lead * 0.035 * (0.4 + S.skill) : lead * 0.02);
    }
    if (c.finishT != null) pace *= 0.62; // giro di rientro
    let target = S.profile[i] * pace;
    // Errori (più frequenti per i piloti meno bravi): frenata lunga e traiettoria larga
    if (c.slowT > 0) { c.slowT -= dt; target *= 0.84; }
    else if (Math.abs(T.KL[i]) > 0.02 && Math.random() < (1 - c.skill) * 0.05 * dt) {
      c.slowT = rand(1, 2.2);
      c.wideT = rand(1.2, 2.4);
      c.wideDir = T.KL[i] > 0 ? 1 : -1;
    }
    const W2 = CIRCUIT.W / 2 - (ser.id === 'f1' ? 1.25 : 0.8);
    const need = ser.wide * 2.1;
    // Chi c'è davanti (IA e giocatore)
    let block = null, gapB = Infinity;
    for (const o of S.entries) {
      if (o === c || !o.onTrack || o.hidden) continue;
      const gap = this.rel(c, o);
      if (gap <= 0.5 || gap > 45) continue;
      if (Math.abs(o.off - c.off) > need * 1.35) continue;
      if (gap < gapB) { gapB = gap; block = o; }
    }
    let want = T.LINE[i] * (0.8 + 0.2 * c.skill);
    if (block) {
      const lat = Math.abs(block.off - c.off);
      const closing = c.speed - block.speed;
      if (!c.passSide && gapB < 32 && (closing > 0.3 || gapB < ser.gap * 1.6)) {
        const leftRoom = block.off + W2, rightRoom = W2 - block.off;
        if (Math.max(leftRoom, rightRoom) >= need) c.passSide = rightRoom >= leftRoom ? 1 : -1;
      }
      if (lat < need) {
        const safe = ser.gap + c.speed * 0.22;
        if (gapB < safe) target = Math.min(target, Math.max(0, block.speed - (safe - gapB) * 1.2));
      }
    }
    if (c.passSide) {
      const ref = block ? block.off : c.off;
      want = clamp(ref + c.passSide * need * 1.05, -W2, W2);
      c.passT = block ? 0 : c.passT + dt;
      if (c.passT > 1.2) { c.passSide = 0; c.passT = 0; }
    }
    if (c.wideT > 0) { c.wideT -= dt; want = clamp(want + c.wideDir * 2.2, -W2 - 0.6, W2 + 0.6); }
    // Affiancati: ognuno tiene la sua parte di pista
    for (const o of S.entries) {
      if (o === c || !o.onTrack || o.hidden) continue;
      if (Math.abs(this.rel(c, o)) > ser.len) continue;
      const dl = c.off - o.off;
      if (Math.abs(dl) < need) want = clamp(o.off + (dl >= 0 ? need : -need), -W2 - 0.4, W2 + 0.4);
    }
    const prevOff = c.off;
    const latRate = 2.2 + c.skill * 1.6;
    c.off += clamp(want - c.off, -latRate * dt, latRate * dt);
    // Velocità: stesse accelerazioni e frenate del mezzo
    const sp = c.v.spec;
    if (target > c.speed) c.speed = Math.min(target, c.speed + sp.accel * Math.max(0.15, 1 - c.speed / sp.maxSpeed) * dt);
    else c.speed = Math.max(target, c.speed - sp.brake * 1.05 * dt);
    const ds = c.speed * dt;
    c.s += ds;
    c.prog += ds;
    if (c.s >= T.L) { c.s -= T.L; this.aiCrossLine(c); }
    // Posa del corpo cinematico: punto della pista spostato lateralmente, direzione del moto
    const p = T.at(c.s, this._p);
    const x = p.x - p.tz * c.off, z = p.z + p.tx * c.off;
    const latV = (c.off - prevOff) / dt;
    const vx = p.tx * c.speed - p.tz * latV, vz = p.tz * c.speed + p.tx * latV;
    const hT = c.speed > 0.5 ? Math.atan2(vx, vz) : p.h;
    const prevH = c.heading;
    c.heading = wrapAngle(c.heading + wrapAngle(hT - c.heading) * (1 - Math.exp(-14 * dt)));
    const b = c.v.body;
    b.velocity.set((x - b.position.x) / dt, 0, (z - b.position.z) / dt);
    b.position.y = 0;
    b.quaternion.setFromEuler(0, c.heading, 0);
    b.angularVelocity.set(0, 0, 0);
    const dh = wrapAngle(c.heading - prevH);
    c.v.speed = c.speed;
    c.v.yawRate = dh / dt;
    c.v.steer += (clamp(dh / dt, -1, 1) - c.v.steer) * Math.min(1, dt * 6);
    const ge = aiGear(c.v, c.speed);
    c.v.gear = ge.gear;
    c.v.rpm = ge.rpm;
    c.braking = c.speed < c.prevSpeed - 3 * dt;
    c.prevSpeed = c.speed;
  }

  aiCrossLine(c) {
    const S = this.session;
    c.lap++;
    if (S.mode !== 'race') return;
    if (c.lap >= 2) {
      const lt = S.clock - c.lapStart;
      c.last = lt;
      if (c.best == null || lt < c.best) c.best = lt;
      if (S.fastest == null || lt < S.fastest.t) S.fastest = { t: lt, e: c };
    }
    c.lapStart = S.clock;
    if (c.lap > S.laps && c.finishT == null) {
      c.finishT = S.clock;
      if (!S.winner) {
        S.winner = c;
        // Il commissario sul traguardo sventola la bandiera a scacchi per il vincitore e per chi arriva dopo
        if (this.circuit) this.circuit.showFlag(S.series.id);
        if (S.phase === 'race') this.msg(`${c.code} vince il Gran Premio!`, 2400);
      }
    }
  }

  /* ---------------- Giocatore ---------------- */
  updatePlayer(dt) {
    const g = this.game, S = this.session, P = S.player, T = this.T, v = S.vehicle;
    if (S.phase === 'grid' || S.phase === 'lights') {
      P.speed = 0;
      return;
    }
    const ride = !!v.spec.ride;
    // A piedi dopo una caduta (moto) o sceso dal mezzo: 10 secondi per ripartire, poi ritiro
    if (g.driving !== v) {
      audio.raceSurface(0, 0);
      P.onTrack = false;
      if (S.phase === 'cool' || S.ending) return;
      P.downT += dt;
      const left = Math.ceil(10 - P.downT);
      if (S.msgT <= 0.2 || this.lastLeft !== left) {
        this.lastLeft = left;
        this.msg(v.fallen ? `Caduta! Rialza la moto con F (${left} s)` : `Torna sul tuo mezzo con F (${left} s)`, 1200);
      }
      if (P.downT > 10) this.retire(true);
      return;
    }
    P.downT = 0;
    if (v.broken && S.phase !== 'cool' && !S.ending) {
      this.msg('Mezzo distrutto: sei costretto al ritiro.', 2600, 'bad');
      this.retire(true);
      return;
    }
    const pos = v.body.position;
    const nr = T.nearest(pos.x, pos.z, P.hint);
    P.hint = nr.i;
    let ds = nr.s - P.s;
    if (ds > T.L / 2) ds -= T.L;
    if (ds < -T.L / 2) ds += T.L;
    P.s = nr.s;
    P.off = nr.off;
    P.speed = v.speed;
    P.prog += ds;
    const moved = Math.hypot(pos.x - P.prevX, pos.z - P.prevZ);
    P.prevX = pos.x;
    P.prevZ = pos.z;
    const c = this.circuit;
    const side = nr.off >= 0 ? 1 : -1;
    const inPit = c.pitZone(pos.x, pos.z, side);
    const limit = CIRCUIT.W / 2 + CIRCUIT.kerbW + (ride ? 0.4 : 0.9);
    const offTrack = !inPit && Math.abs(nr.off) > limit;
    P.onTrack = !inPit && Math.abs(nr.off) < CIRCUIT.W / 2 + 3;
    // Taglio delle curve: distanza guadagnata rispetto a quella percorsa fuori pista
    if (offTrack || P.exc) {
      if (!P.exc) P.exc = { prog: 0, travel: 0 };
      P.exc.prog += ds;
      P.exc.travel += moved;
      if (!offTrack) {
        const gain = P.exc.prog - P.exc.travel;
        P.exc = null;
        if (gain > 6 && S.phase !== 'cool') this.cut(gain);
      }
    }
    // Superficie: erba e ghiaia frenano, cordoli vibrano, corsia box con limitatore (60 km/h)
    const surf = inPit ? 'pit' : c.surfaceAt(nr.i, nr.off);
    const drag = surf === 'gravel' ? 2.3 : surf === 'grass' ? 0.9 : 0;
    // Rallentamento senza "urto": velocità del corpo e del mezzo scalate insieme prima del passo della fisica
    const scale = (k) => { v.speed *= k; v.body.velocity.x *= k; v.body.velocity.z *= k; };
    if (drag > 0 && Math.abs(v.speed) > 2) scale(Math.max(0, 1 - drag * dt));
    // Dopo la bandiera a scacchi (giro di rientro) il mezzo rallenta da solo mentre la telecamera inquadra il traguardo
    if (S.phase === 'cool' && P.finishT != null && Math.abs(v.speed) > 6) scale(Math.max(0, 1 - 0.9 * dt));
    const inLane = pos.x > 284 && pos.x < 598 && pos.z > -519.2 && pos.z < -503.5;
    if (inLane && v.speed > PIT_LIMIT) {
      scale(PIT_LIMIT / v.speed);
      if (!S.pitMsg) { S.pitMsg = true; this.msg('Limitatore box: 60 km/h', 1800); }
    } else if (!inPit) S.pitMsg = false;
    const spd = Math.abs(v.speed);
    const kerb = surf === 'kerb' && spd > 3 ? clamp(spd / 30, 0.35, 1) : 0;
    const braking = g.input.down('KeyS', 'ArrowDown') && spd > 20;
    const grip = surf === 'track' || surf === 'kerb' || surf === 'runoff' || surf === 'pit';
    const squeal = Math.max(spd > 15 ? clamp((Math.abs(v.steer) - 0.75) * 4, 0, 1) * clamp((spd - 15) / 20, 0, 1) : 0, braking ? 0.45 : 0) * (grip ? 1 : 0.2);
    audio.raceSurface(kerb, squeal, spd);
    // Contromano
    const hd = Math.abs(wrapAngle(v.heading - T.H[nr.i]));
    if (hd > 2.1 && v.speed > 4 && !inPit) {
      P.wrongT += dt;
      if (P.wrongT > 1.4 && S.msgT <= 0) this.msg('CONTROMANO!', 1200, 'bad');
    } else P.wrongT = 0;
    // Giri, settori e telemetria
    if (S.phase === 'race' || S.phase === 'quali' || S.phase === 'practice') {
      while (P.prog >= P.lap * T.L) this.playerCrossLine();
      if (!this.session) return;
      if (P.lap >= 1) {
        const sp = P.prog - (P.lap - 1) * T.L;
        const el = S.clock - P.lapStart;
        if (P.sector === 0 && sp >= T.L / 3) this.closeSector(0, el);
        if (P.sector === 1 && sp >= (2 * T.L) / 3) this.closeSector(1, el);
        const bin = clamp(Math.floor((sp / T.L) * BINS), 0, BINS - 1);
        P.curTimes[bin] = el;
        P.curSpeed[bin] = spd;
        P.bin = bin;
      }
    }
    if (S.phase === 'quali' && S.clock > S.qualiLimit && !S.ending) {
      this.msg('Tempo scaduto: partirai ultimo.', 2400, 'bad');
      P.qTime = null;
      this.toGrid();
    }
    if (S.phase === 'race' && S.winner && S.clock - S.winner.finishT > 45 && !S.ending) {
      // Doppiato e troppo lontano: la direzione gara chiude la corsa
      this.finishRace(false, true);
    }
  }

  /** Tempo del settore k (0 o 1) al passaggio dal suo traguardo intermedio; il terzo si chiude sulla linea. */
  closeSector(k, el) {
    const P = this.session.player;
    P.sectors[k] = k === 0 ? el : el - (P.sectors[0] || 0);
    P.sector = k + 1;
  }

  playerCrossLine() {
    const S = this.session, P = S.player;
    P.lap++;
    const now = S.clock;
    if (P.lap >= 2) {
      const lt = now - P.lapStart;
      P.sectors[2] = lt - (P.sectors[0] || 0) - (P.sectors[1] || 0);
      const valid = !P.lapInvalid && P.sector >= 2;
      P.last = lt;
      P.lastSectors = P.sectors.slice();
      P.laps.unshift({ t: lt, valid });
      if (P.laps.length > 6) P.laps.length = 6;
      if (valid) {
        const pb = P.best == null || lt < P.best;
        if (pb) {
          P.best = lt;
          P.bestTimes = P.curTimes.slice();
          P.bestSpeed = P.curSpeed.slice();
        }
        P.sectors.forEach((t, k) => { if (t != null && (P.bestSectors[k] == null || t < P.bestSectors[k])) P.bestSectors[k] = t; });
        const rc = this.game.state.racing;
        const rk = this.recordKey(S.series.id);
        if (rc.best[rk] == null || lt < rc.best[rk]) {
          rc.best[rk] = Math.round(lt * 1000) / 1000;
          if (S.phase !== 'quali') this.msg(`Nuovo record personale: ${lapText(lt)}`, 2600, 'good');
        } else if (pb && S.phase === 'practice') this.msg(`Giro migliore: ${lapText(lt)}`, 2200, 'good');
        if (S.mode === 'race' && S.phase === 'race' && (S.fastest == null || lt < S.fastest.t)) {
          S.fastest = { t: lt, e: P };
          this.msg(`Giro più veloce: ${lapText(lt)}`, 2200, 'good');
        }
      } else if (S.phase === 'practice') this.msg('Giro non valido (taglio di curva).', 2000, 'bad');
      if (S.phase === 'quali') {
        P.qTime = valid ? lt : null;
        this.msg(valid ? `Tempo di qualifica: ${lapText(lt)}` : 'Giro annullato: taglio di curva. Partirai ultimo.', 2600, valid ? 'good' : 'bad');
        this.toGrid();
        return;
      }
    }
    P.lapStart = now;
    P.lapInvalid = false;
    P.sector = 0;
    P.sectors = [null, null, null];
    P.curTimes.fill(0);
    P.curSpeed.fill(0);
    if (S.mode === 'race' && S.phase === 'race') {
      if (P.lap === S.laps) this.msg('Ultimo giro!', 2000, 'go');
      if (P.lap > S.laps) this.finishRace(false);
    }
  }

  /** Taglio di curva (guadagno in metri): avvertimenti, poi penalità; in qualifica e in prova il giro non vale. */
  cut(gain) {
    const S = this.session, P = S.player;
    S.adaptive.punish(4);
    if (S.phase === 'quali' || S.phase === 'practice') {
      if (!P.lapInvalid) this.msg('Giro annullato: taglio di curva.', 2200, 'bad');
      P.lapInvalid = true;
      return;
    }
    if (S.phase !== 'race') return;
    if (gain > 40) {
      P.penalty += 10;
      this.msg('Scorciatoia: +10 s di penalità', 2600, 'bad');
    } else {
      P.cuts++;
      if (P.cuts >= 3) {
        P.penalty += 5;
        this.msg('Taglio di curva: +5 s di penalità', 2400, 'bad');
      } else this.msg(`Taglio di curva! Avvertimento ${P.cuts}/2`, 2200, 'bad');
    }
    P.lapInvalid = true;
    audio.beep(330);
  }

  /** Fine della qualifica: dissolvenza e griglia di partenza. */
  async toGrid() {
    const S = this.session, g = this.game;
    if (!S || S.ending || S.phase === 'setup') return;
    S.phase = 'setup';
    await new Promise((r) => setTimeout(r, 1600));
    if (this.session !== S) return;
    await fadeTo(1, 0.4, '#000');
    if (this.session !== S) return;
    audio.raceSurface(0, 0);
    this.setupGrid();
    g.rig.yaw = S.vehicle.heading + Math.PI;
    await fadeTo(0, 0.5);
    if (this.session !== S) return;
    const pos = S.gridPos;
    this.msg(pos === 1 ? 'Pole position! Partirai davanti a tutti.' : `Partirai ${pos}° in griglia.`, 2600, pos <= 3 ? 'good' : '');
  }

  /** F alla guida: ritiro (gara), fine prove, rinuncia alla qualifica. Serve una conferma. */
  retire(force = false) {
    const S = this.session;
    if (!S || S.ending) return;
    if (!force && S.confirmT <= 0) {
      S.confirmT = 2.5;
      const what = S.phase === 'practice' ? 'Premi di nuovo F per terminare le prove libere' : S.phase === 'quali' ? 'Premi di nuovo F per rinunciare alla qualifica (partirai ultimo)' : 'Premi di nuovo F per ritirarti dalla gara';
      this.msg(what, 2500);
      return;
    }
    S.confirmT = 0;
    if (S.phase === 'practice') { this.endPractice(); return; }
    if (S.phase === 'quali') { S.player.qTime = null; this.toGrid(); return; }
    if (S.phase === 'grid' || S.phase === 'lights' || S.phase === 'race') this.finishRace(true);
  }

  /** Bandiera a scacchi (o ritiro): giro di rientro e poi classifica. */
  finishRace(dnf, timedOut = false) {
    const S = this.session, P = S.player;
    if (S.phase === 'cool' || S.ending) return;
    S.phase = 'cool';
    S.coolT = 0;
    if (dnf) {
      P.dnf = true;
      this.msg('Ritirato.', 2000, 'bad');
    } else if (timedOut) {
      P.dnf = false;
      P.lapped = true;
      this.msg('Gara finita: sei stato doppiato.', 2400, 'bad');
    } else {
      P.finishT = S.clock;
      this.circuit.crowd.excite = 1;
      this.circuit.showFlag(S.series.id);
      this.finishCamera(S);
      audio.cheer();
      this.msg('BANDIERA A SCACCHI', 3200, 'go');
    }
  }

  /**
   * Inquadratura del traguardo (3,2 s) come in TV: telecamera ferma tra la pista e le tribune, più alta della rete
   * del rettilineo (4,3 m), stretta sul commissario che sventola la bandiera a scacchi (teleobiettivo che si apre
   * piano: `fn.fov`, letto da game.js) mentre il mezzo del giocatore rallenta da solo nel giro di rientro.
   */
  finishCamera(S) {
    const g = this.game, f = this.circuit && this.circuit.flagSpot;
    if (!f) return;
    const eye = new THREE.Vector3(f.x - 19, 6.4, -537.5);
    const look = new THREE.Vector3(f.x, f.y + 0.2, f.z);
    let t = 0;
    const fn = (dt, cam) => {
      t += dt;
      if (this.session !== S || S.ending || t > 3.2) {
        if (g.cameraOverride === fn) g.cameraOverride = null;
        return;
      }
      fn.fov = 22 + 12 * THREE.MathUtils.smoothstep(t, 0.6, 3.2);
      cam.position.copy(eye);
      cam.lookAt(look);
    };
    fn.fov = 22;
    g.cameraOverride = fn;
  }

  /* =====================================================================
     Fine prove / gara
     ===================================================================== */
  async endPractice() {
    const S = this.session, g = this.game;
    if (!S || S.ending) return;
    S.ending = true;
    await fadeTo(1, 0.4, '#000');
    if (this.session !== S) return;
    const best = S.player.best;
    this.cleanup();
    this.restorePlayer();
    this.session = null;
    g.cameraOverride = null;
    g.closeUi('race');
    await fadeTo(0, 0.5);
    g.toast(best != null ? `Prove libere concluse: giro migliore ${lapText(best)}.` : 'Prove libere concluse.', 3200);
    g.state.changeHappiness(2, 'Prove libere all\'Autodromo');
    g.autosaver.saveNow();
  }

  /** Classifica finale: chi è arrivato per tempo, gli altri in base alla distanza che manca. */
  classify() {
    const S = this.session, P = S.player, T = this.T;
    const total = S.laps * T.L;
    const rows = S.entries.map((e) => {
      let time;
      if (e.ai) {
        if (e.finishT != null) time = e.finishT;
        else time = S.clock + Math.max(0, total - e.prog) / Math.max(12, e.prog / Math.max(1, S.clock));
      } else if (P.dnf) time = Infinity;
      else if (P.finishT != null) time = P.finishT + P.penalty;
      else time = S.clock + Math.max(0, total - P.prog) / Math.max(8, P.prog / Math.max(1, S.clock)) + P.penalty + 1e5;
      return { e, time };
    });
    rows.sort((a, b) => a.time - b.time);
    return rows;
  }

  async wrapUp() {
    const S = this.session, g = this.game, P = S.player;
    if (!S || S.ending) return;
    S.ending = true;
    const rows = this.classify();
    const place = rows.findIndex((r) => r.e === P) + 1;
    const dnf = P.dnf;
    await fadeTo(1, 0.4, '#000');
    if (this.session !== S) return;
    this.cleanup(rows);
    this.restorePlayer();
    await fadeTo(0, 0.5);
    if (this.disposed) return;
    // Tabellone finale
    const fastest = S.fastest;
    const lead = rows[0].time;
    const list = rows.map((r, k) => {
      const e = r.e;
      let val;
      if (!e.ai && P.dnf) val = tr('RIT');
      else if (!e.ai && P.lapped) val = tr('doppiato');
      else val = k === 0 ? lapText(r.time) : `+${(r.time - lead).toFixed(3)} s`;
      const fl = fastest && fastest.e === e ? ' ⏱' : '';
      return `<div class="res-row ${e.ai ? '' : 'me'}"><span>${k + 1}°</span><b><i class="race-dot" style="background:${css(e.color)}"></i>${esc(e.name)} <small class="muted">${esc(e.team.name)} · #${e.num}</small></b><i data-notr>${val}${fl}</i></div>`;
    }).join('');
    const podium = !dnf && place <= 3;
    let sub = tr(dnf ? 'Ti sei ritirato dalla gara.' : P.lapped ? 'Sei stato doppiato: gara conclusa.' : place === 1 ? 'Hai vinto il Gran Premio!' : `Hai chiuso al ${place}° posto.`);
    if (P.penalty > 0) sub += ` ${tr('Penalità')}: +${P.penalty} s.`;
    await new Promise((resolve) => {
      g.dialogs.show({
        title: `${S.series.icon} ${S.series.name} · ${tr('Classifica')}`,
        subtitle: sub,
        wide: true,
        body: `<div class="res-list race-res">${list}</div>
          <p class="muted">${fastest ? `${tr('Giro più veloce')}: ${esc(fastest.e.code)} ${lapText(fastest.t)}` : ''}${P.best != null ? ` · ${tr('Il tuo giro migliore')}: ${lapText(P.best)}` : ''}</p>
          <div class="dlg-buttons"><button class="btn-solid" data-act="ok">${podium ? 'Alla premiazione' : 'Continua'}</button></div>`,
        locked: true,
        handlers: { ok: () => g.dialogs.close() },
        onClose: resolve,
      });
    });
    if (this.disposed) return;
    if (podium) {
      g.openUi('sport');
      g.closeUi('race');
      await fadeTo(1, 0.35, '#000');
      const group = new THREE.Group();
      g.scene.add(group);
      const interior = {
        group, toWorld: (x, y, z) => new THREE.Vector3(x, y, z),
        podium: this.circuit.podium, stadiumCrowd: this.circuit.crowd,
      };
      const top = rows.slice(0, 3).map((r) => (r.e.ai ? { name: r.e.name, c1: r.e.team.color, c2: r.e.team.accent } : { player: true, name: r.e.name, c1: r.e.team.color, c2: r.e.team.accent }));
      const cer = new RacePodium(g, interior, { podium: top, place, team: true });
      this.ceremony = cer;
      await fadeTo(0, 0.4);
      await cer.play();
      cer.dispose();
      this.ceremony = null;
      g.scene.remove(group);
      if (this.disposed) return;
      await fadeTo(1, 0.3, '#000');
      this.restorePlayer();
      await fadeTo(0, 0.35);
      g.closeUi('sport');
    } else {
      g.closeUi('race');
    }
    this.award(place, dnf);
    this.session = null;
    g.cameraOverride = null;
    g.autosaver.saveNow();
  }

  /** Premi: denaro (per difficoltà), Aura esatta, Felicità, trofeo e statistiche. */
  award(place, dnf) {
    const g = this.game, st = g.state;
    const S = this.session;
    const s = S.series;
    const rc = st.racing;
    rc.races++;
    if (dnf) {
      st.changeHappiness(-2, `Ritiro nel Gran Premio di ${s.name}`);
      g.toast(`${s.name}: ti sei ritirato. Andrà meglio la prossima volta!`, 3400);
      return;
    }
    if (place > 3) {
      st.changeHappiness(1, `Gran Premio di ${s.name}`);
      g.toast(`${s.name}: ${place}° posto. Niente podio questa volta, riprova domani!`, 3600);
      return;
    }
    const money = this.prizes(s.id, S.diff)[place - 1];
    const aura = RACE_AURA[place - 1];
    st.cash += money;
    st.changeAura(aura, `${place}° posto nel Gran Premio di ${s.name}`, true);
    st.changeHappiness(RACE_HAPPY[place - 1], `Podio nel Gran Premio di ${s.name}`);
    st.addKeepsake(TROPHIES[place - 1], g.city.id); // «Vinto a …» nell'inventario
    rc.trophies[['gold', 'silver', 'bronze'][place - 1]]++;
    if (place === 1) rc.wins++;
    audio.cash();
    g.toast(`${s.name}: ${place}° posto! +${formatMoney(money)} · +${aura} Aura · trofeo nell'inventario`, 4400);
  }

  /** Rimette il giocatore a piedi nel paddock davanti all'Ufficio Gare. */
  restorePlayer() {
    const g = this.game, p = g.player;
    const sp = this.circuit ? this.circuit.paddockSpawn : g.world.getSpawn();
    if (g.driving) g.exitVehicle();
    p.workState = null;
    p.setPose('auto');
    p.setPhysicsEnabled(true);
    p.setPosition(sp.x, 0.4, sp.z, sp.facing || 0);
    g.rig.yaw = (sp.facing || 0) + Math.PI;
    g.rig.pitch = 0.25;
    g.rig.firstPerson = false;
  }

  /** Rimuove mezzi, piloti, suoni e HUD della sessione (la sessione resta per i premi). */
  cleanup(rows = null) {
    const g = this.game, S = this.session;
    if (!S) return;
    S.phase = 'done';
    if (g.driving && g.driving === S.vehicle) g.exitVehicle();
    if (S.vehicle && g.vehicles.list.includes(S.vehicle)) g.vehicles.remove(S.vehicle);
    if (g.lastRide && g.lastRide.v === S.vehicle) g.lastRide = null;
    for (const [id] of S.engines) audio.engineStop(id, true);
    S.engines.clear();
    for (const c of S.ai) c.v.dispose();
    S.ai.length = 0;
    audio.raceSurface(0, 0);
    if (this.circuit) {
      this.circuit.setStartLights(0);
      this.circuit.hideFlag();
      this.circuit.racing = false;
      if (rows && S.mode === 'race') this.circuit.setTiming({ title: 'ARRIVO', rows: rows.map((r) => ({ code: r.e.code, color: css(r.e.color), me: !r.e.ai })) });
      else this.circuit.setTiming(null);
    }
    this.removeHud();
    g.rig.firstPerson = false;
  }

  /** Chiusura senza premi (svenimento, ricovero, uscita dalla partita). */
  end(silent = true) {
    const g = this.game, S = this.session;
    if (!S) return;
    S.ending = true;
    if (this.ceremony) { this.ceremony.abort(); this.ceremony.dispose(); this.ceremony = null; }
    this.cleanup();
    this.session = null;
    g.closeUi('race');
    if (g.openUis && g.openUis.has('sport')) g.closeUi('sport');
    if (!silent) g.toast('Sessione all\'Autodromo interrotta.', 2400);
  }

  /* =====================================================================
     Sincronizzazione (dopo la fisica): mesh dell'IA, piloti, suoni e HUD
     ===================================================================== */
  sync(dt) {
    const S = this.session;
    if (!S) return;
    const g = this.game;
    const night = g.lastNight || 0;
    const cam = g.camera.position;
    for (const c of S.ai) {
      if (c.hidden) continue;
      c.v.sync(dt);
      c.v.setLights(night > 0.3 ? 1 : 0, c.braking);
      const r = c.rider;
      if (r) {
        const d = Math.hypot(c.v.body.position.x - cam.x, c.v.body.position.z - cam.z);
        r.t += dt;
        const every = d < 60 ? 0 : d < 140 ? 0.1 : 0.4;
        if (r.t >= every) {
          r.anim.update(r.t, { speed: 0, state: 'ride', lean: c.v.lean, grips: d < 60 ? c.v.handGrips() : null });
          r.t = 0;
        }
      }
    }
    this.updateEngines();
    if (S.vehicle) S.vehicle.racePos = S.mode === 'race' ? this.position() : 0;
    this.updateHud(dt);
  }

  /** Rombo dei 3 mezzi dell'IA più vicini alla camera. */
  updateEngines() {
    const S = this.session, cam = this.game.camera.position;
    const near = S.ai.filter((c) => !c.hidden)
      .map((c) => ({ c, d: Math.hypot(c.v.body.position.x - cam.x, c.v.body.position.z - cam.z) }))
      .filter((o) => o.d < 150).sort((a, b) => a.d - b.d).slice(0, 3);
    const want = new Set(near.map((o) => `race-${o.c.num}`));
    for (const [id] of S.engines) if (!want.has(id)) { audio.engineStop(id, true); S.engines.delete(id); }
    for (const { c, d } of near) {
      const id = `race-${c.num}`;
      if (!S.engines.has(id)) { audio.engineStart(id, S.series.sound); S.engines.set(id, c); }
      const level = Math.pow(clamp(1 - d / 150, 0, 1), 1.6) * 0.9;
      audio.engineUpdate(id, c.speed, c.v.spec.maxSpeed, !c.braking && c.speed > 1, c.v.rpm, level);
    }
  }

  /** Ordine in pista (gara): arrivati per tempo, poi per distanza percorsa. */
  order() {
    const S = this.session;
    return [...S.entries].sort((a, b) => {
      const fa = a.ai ? a.finishT : a.finishT != null ? a.finishT + a.penalty : null;
      const fb = b.ai ? b.finishT : b.finishT != null ? b.finishT + b.penalty : null;
      if (fa != null && fb != null) return fa - fb;
      if (fa != null) return -1;
      if (fb != null) return 1;
      if (!a.ai && a.dnf) return 1;
      if (!b.ai && b.dnf) return -1;
      return b.prog - a.prog;
    });
  }

  position() {
    const S = this.session;
    if (!S || S.mode !== 'race') return 0;
    if (S.phase === 'grid' || S.phase === 'lights') return S.gridPos || 0;
    return this.order().indexOf(S.player) + 1;
  }

  /* =====================================================================
     HUD della gara (DOM): posizione, giro, tempi, settori, classifica, mappa e telemetria
     ===================================================================== */
  buildHud() {
    const S = this.session;
    this.removeHud();
    const el = document.createElement('div');
    el.id = 'race-hud';
    el.className = S.series.id;
    const hint = S.mode === 'practice' ? 'C camera · F fine prove · ESC mappa' : 'C camera · F ritiro · ESC mappa';
    el.innerHTML = `
      <div class="rh-top">
        <div class="rh-box rh-posbox"><span>POS</span><b data-notr class="rh-pos">–</b></div>
        <div class="rh-box"><span>GIRO</span><b data-notr class="rh-lap">–</b></div>
        <div class="rh-box"><span>TEMPO</span><b data-notr class="rh-clock">0:00.000</b></div>
        <div class="rh-box rh-penbox"><span>PENALITÀ</span><b data-notr class="rh-pen">0 s</b></div>
      </div>
      <div class="rh-title"></div>
      <div class="rh-board" data-notr></div>
      <div class="rh-lights" data-notr><i></i><i></i><i></i><i></i><i></i></div>
      <div class="rh-msg" data-notr></div>
      <div class="rh-dash">
        <div class="rh-rpm"><i></i></div>
        <div class="rh-main"><b class="rh-gear" data-notr>N</b><div class="rh-speed"><b data-notr>0</b><span data-notr>km/h</span></div></div>
        <div class="rh-times">
          <div><span>Ultimo giro</span><b data-notr class="rh-last">—</b></div>
          <div><span>Giro migliore</span><b data-notr class="rh-best">—</b></div>
          <div><span>Delta</span><b data-notr class="rh-delta">—</b></div>
        </div>
        <div class="rh-sectors" data-notr><i>S1</i><i>S2</i><i>S3</i></div>
        <canvas class="rh-graph" width="260" height="64"></canvas>
      </div>
      <canvas class="rh-map" width="236" height="112"></canvas>
      <div class="rh-hint">${hint}</div>`;
    document.body.appendChild(el);
    const $ = (s) => el.querySelector(s);
    this.hud = {
      el, pos: $('.rh-pos'), lap: $('.rh-lap'), clock: $('.rh-clock'), pen: $('.rh-pen'), penBox: $('.rh-penbox'), posBox: $('.rh-posbox'),
      title: $('.rh-title'), board: $('.rh-board'), lights: [...el.querySelectorAll('.rh-lights i')], lightsBox: $('.rh-lights'),
      msg: $('.rh-msg'), rpm: $('.rh-rpm i'), gear: $('.rh-gear'), speed: $('.rh-speed b'), unit: $('.rh-speed span'),
      last: $('.rh-last'), best: $('.rh-best'), delta: $('.rh-delta'), sectors: [...el.querySelectorAll('.rh-sectors i')],
      graph: $('.rh-graph'), map: $('.rh-map'), key: {},
    };
    this.hud.mapBase = this.drawMapBase();
  }

  removeHud() {
    if (this.hud) { this.hud.el.remove(); this.hud = null; }
  }

  /** Messaggio grande al centro dello schermo. */
  msg(text, ms = 2000, cls = '') {
    const S = this.session;
    if (!S || !this.hud) return;
    const m = this.hud.msg;
    m.textContent = tr(text);
    m.className = `rh-msg on ${cls}`;
    S.msgT = ms / 1000;
  }

  /** Imposta un testo solo se è cambiato (meno lavoro per il DOM). */
  set(key, el, text) {
    if (this.hud.key[key] === text) return;
    this.hud.key[key] = text;
    el.textContent = text;
  }

  updateHud(dt) {
    const S = this.session, H = this.hud;
    if (!H) return;
    const P = S.player, v = S.vehicle, g = this.game;
    S.hudT -= dt;
    S.boardT -= dt;
    S.pylonT -= dt;
    // Semaforo (anche nell'HUD)
    const lightsOn = S.phase === 'grid' || S.phase === 'lights';
    H.lightsBox.classList.toggle('on', lightsOn);
    if (lightsOn) H.lights.forEach((l, k) => l.classList.toggle('lit', k < S.lightsN));
    if (S.hudT > 0) return;
    S.hudT = 0.08;
    this.set('title', H.title, tr(S.title || ''));
    const race = S.mode === 'race';
    H.posBox.style.display = race && S.phase !== 'quali' ? '' : 'none';
    const pos = this.position();
    this.set('pos', H.pos, race && pos ? `${pos}/${S.entries.length}` : '–');
    const lap = S.phase === 'quali' ? 'Q' : race ? `${clamp(P.lap, 1, S.laps)}/${S.laps}` : `${Math.max(0, P.lap)}`;
    this.set('lap', H.lap, lap);
    const el = P.lap >= 1 && S.phase !== 'grid' && S.phase !== 'lights' ? S.clock - P.lapStart : 0;
    this.set('clock', H.clock, race && S.phase !== 'quali' ? lapText(S.clock) : lapText(el));
    H.penBox.style.display = P.penalty > 0 ? '' : 'none';
    this.set('pen', H.pen, `+${P.penalty} s`);
    // Cruscotto
    const mph = g.settings.speedUnit === 'mph';
    const spd = Math.round(Math.abs(v.speed) * (mph ? 2.23694 : 3.6));
    this.set('speed', H.speed, String(spd));
    this.set('unit', H.unit, mph ? 'mph' : 'km/h');
    this.set('gear', H.gear, v.gearLabel || 'N');
    const rpm = clamp(v.rpm || 0, 0, 1);
    H.rpm.style.width = `${Math.round(rpm * 100)}%`;
    H.rpm.parentElement.classList.toggle('shift', rpm > 0.9);
    this.set('last', H.last, lapText(P.last));
    this.set('best', H.best, lapText(P.best));
    let delta = '—', dcls = '';
    if (P.bestTimes && P.lap >= 1 && P.bin != null && P.bin > 2) {
      const d = el - P.bestTimes[P.bin];
      if (isFinite(d) && P.bestTimes[P.bin] > 0) { delta = `${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(2)}`; dcls = d >= 0 ? 'slow' : 'fast'; }
    }
    this.set('delta', H.delta, delta);
    H.delta.className = `rh-delta ${dcls}`;
    H.sectors.forEach((s, k) => {
      const t = P.sector > k ? P.sectors[k] : P.last != null ? P.lastSectors[k] : null;
      const txt = t != null ? t.toFixed(2) : `S${k + 1}`;
      if (s.textContent !== txt) s.textContent = txt;
      const best = P.bestSectors[k];
      s.className = t == null ? '' : best != null && t <= best + 1e-6 ? 'pb' : 'slow';
    });
    if (S.boardT <= 0) {
      S.boardT = 0.25;
      this.drawBoard();
      this.drawMap();
      this.drawGraph();
    }
    if (S.pylonT <= 0 && this.circuit) {
      S.pylonT = 1;
      const rows = (race ? this.order() : [...S.entries].sort((a, b) => (a.best ?? 1e9) - (b.best ?? 1e9))).slice(0, 10)
        .map((e) => ({ code: e.code, color: css(e.color), me: !e.ai }));
      this.circuit.setTiming({ title: S.title, lap: race && S.phase !== 'quali' ? clamp(P.lap, 1, S.laps) : null, laps: S.laps, rows });
    }
  }

  drawBoard() {
    const S = this.session, H = this.hud, P = S.player;
    let html = '';
    if (S.mode === 'race' && S.phase !== 'quali') {
      const list = this.order();
      const lead = list[0];
      list.forEach((e, k) => {
        let gap = '';
        if (k > 0) {
          if (!e.ai && e.dnf) gap = 'RIT';
          else {
            const d = lead.prog - e.prog;
            if (d > this.T.L) gap = `+${Math.floor(d / this.T.L)} ${tr('giri')}`;
            else gap = `+${(d / Math.max(15, Math.abs(e.speed) || 15)).toFixed(1)}`;
          }
        }
        html += `<div class="rh-row ${e.ai ? '' : 'me'}"><span>${k + 1}</span><i style="background:${css(e.color)}"></i><b>${esc(e.code)}</b><em>${gap}</em></div>`;
      });
    } else if (S.phase === 'quali') {
      html = `<div class="rh-row head"><b>${tr('Pole provvisoria')}</b></div><div class="rh-row"><b>${esc(S.poleText || '')}</b></div>`;
    } else {
      html = `<div class="rh-row head"><b>${tr('I tuoi giri')}</b></div>` + (P.laps.map((l, k) => `<div class="rh-row ${l.valid ? '' : 'bad'}"><span>${P.lap - 1 - k}</span><b>${lapText(l.t)}</b><em>${l.valid ? '' : '✗'}</em></div>`).join('') || `<div class="rh-row"><b>—</b></div>`);
    }
    if (H.key.board !== html) { H.key.board = html; H.board.innerHTML = html; }
  }

  /** Sagoma della pista (disegnata una volta). */
  drawMapBase() {
    const T = this.T, cv = this.hud.map;
    const c = document.createElement('canvas');
    c.width = cv.width;
    c.height = cv.height;
    const g = c.getContext('2d');
    const k = Math.min((cv.width - 16) / (CIRCUIT.x1 - CIRCUIT.x0), (cv.height - 12) / (CIRCUIT.z1 - CIRCUIT.z0));
    const ox = (cv.width - (CIRCUIT.x1 - CIRCUIT.x0) * k) / 2, oz = (cv.height - (CIRCUIT.z1 - CIRCUIT.z0) * k) / 2;
    this.mapTf = (x, z) => [ox + (x - CIRCUIT.x0) * k, oz + (z - CIRCUIT.z0) * k];
    g.lineJoin = 'round';
    for (const [w, col] of [[7, 'rgba(0,0,0,0.55)'], [4, '#d8dde3']]) {
      g.strokeStyle = col;
      g.lineWidth = w;
      g.beginPath();
      for (let i = 0; i <= T.N; i += 2) {
        const [x, y] = this.mapTf(T.X[i % T.N], T.Z[i % T.N]);
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath();
      g.stroke();
    }
    // Traguardo
    const [lx, ly] = this.mapTf(CIRCUIT.startX, -525);
    g.fillStyle = '#ffffff';
    g.fillRect(lx - 1, ly - 5, 2, 10);
    return c;
  }

  drawMap() {
    const S = this.session, H = this.hud;
    const cv = H.map, g = cv.getContext('2d');
    g.clearRect(0, 0, cv.width, cv.height);
    g.drawImage(H.mapBase, 0, 0);
    for (const e of S.entries) {
      if (e.hidden) continue;
      const p = e.ai ? e.v.body.position : S.vehicle.body.position;
      const [x, y] = this.mapTf(p.x, p.z);
      g.beginPath();
      g.arc(x, y, e.ai ? 3 : 4.2, 0, Math.PI * 2);
      g.fillStyle = css(e.color);
      g.fill();
      g.lineWidth = e.ai ? 1 : 2;
      g.strokeStyle = e.ai ? '#000000' : '#ffffff';
      g.stroke();
    }
  }

  /** Telemetria: velocità del giro in corso (oro) sopra quella del giro migliore (grigio). */
  drawGraph() {
    const S = this.session, P = S.player, cv = this.hud.graph, g = cv.getContext('2d');
    const W = cv.width, H = cv.height, vmax = S.vehicle.spec.maxSpeed;
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,0.06)';
    for (let k = 1; k < 3; k++) g.fillRect((W * k) / 3, 0, 1, H);
    const line = (arr, upto, col, w) => {
      if (!arr) return;
      g.strokeStyle = col;
      g.lineWidth = w;
      g.beginPath();
      let started = false;
      for (let i = 0; i < Math.min(upto, BINS); i++) {
        if (!arr[i]) continue;
        const x = (i / BINS) * W, y = H - 3 - (arr[i] / vmax) * (H - 6);
        if (!started) { g.moveTo(x, y); started = true; } else g.lineTo(x, y);
      }
      g.stroke();
    };
    line(P.bestSpeed, BINS, 'rgba(200,205,215,0.55)', 1.5);
    line(P.curSpeed, (P.bin ?? -1) + 1, '#f0b43c', 2);
  }

  dispose() {
    this.disposed = true;
    if (this.session) this.end(true);
    this.removeHud();
  }
}
