// Motore audio procedurale (Web Audio API): tutti i suoni sono sintetizzati, nessun file esterno.
// Bus: master -> compressore -> uscita; musica e SFX hanno volumi separati collegati alle Impostazioni.
import { loadSettings, onSettingsChange } from './settings.js';

const rand = (a, b) => a + Math.random() * (b - a);

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.engines = new Map();
    this.remoteHorns = new Map(); // clacson degli amici in multiplayer (uno per giocatore)
    this.loops = {};
    this.musicTimer = null;
    this.musicMode = null;
    this.birdTimer = 0;
    const unlock = () => this.unlock();
    window.addEventListener('pointerdown', unlock, { capture: true });
    window.addEventListener('keydown', unlock, { capture: true });
    onSettingsChange(() => this.applyVolumes());
  }

  /* ---------- Inizializzazione (serve un gesto dell'utente) ---------- */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const c = this.ctx;
      this.master = c.createGain();
      this.comp = c.createDynamicsCompressor();
      this.comp.threshold.value = -14;
      this.comp.ratio.value = 4;
      this.master.connect(this.comp).connect(c.destination);
      this.musicBus = c.createGain();
      this.sfxBus = c.createGain();
      this.musicBus.connect(this.master);
      this.sfxBus.connect(this.master);
      // Riverbero sintetico (risposta all'impulso generata)
      this.reverb = c.createConvolver();
      this.reverb.buffer = this.makeImpulse(2.6, 2.2);
      this.reverbSend = c.createGain();
      this.reverbSend.gain.value = 0.35;
      this.reverbSend.connect(this.reverb).connect(this.master);
      this.noiseBuf = this.makeNoise(2, 'white');
      this.brownBuf = this.makeNoise(3, 'brown');
      this.ready = true;
      this.applyVolumes();
      if (this.pendingMusic) { const m = this.pendingMusic; this.pendingMusic = null; this.playMusic(m); }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  applyVolumes() {
    if (!this.ready) return;
    const s = loadSettings();
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.masterVolume, t, 0.05);
    this.musicBus.gain.setTargetAtTime(s.musicVolume * 0.6, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(s.sfxVolume, t, 0.05);
  }

  makeNoise(seconds, kind) {
    const c = this.ctx;
    const len = Math.floor(c.sampleRate * seconds);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'brown') {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      } else d[i] = w;
    }
    return buf;
  }

  makeImpulse(seconds, decay) {
    const c = this.ctx;
    const len = Math.floor(c.sampleRate * seconds);
    const buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  get t() {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  /* ---------- Mattoni di base ---------- */
  tone({ type = 'sine', freq = 440, freqEnd = null, start = 0, dur = 0.2, gain = 0.3, attack = 0.005, release = null, dest = null, detune = 0, reverb = 0, pan = 0 }) {
    if (!this.ready) return null;
    const c = this.ctx;
    const t0 = this.t + start;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), t0 + dur);
    o.detune.value = detune;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + (release ?? dur));
    let node = o.connect(g);
    if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; node = node.connect(p); }
    node.connect(dest || this.sfxBus);
    if (reverb) { const s = c.createGain(); s.gain.value = reverb; node.connect(s).connect(this.reverbSend); }
    o.start(t0);
    o.stop(t0 + (release ?? dur) + 0.05);
    return o;
  }

  burst({ start = 0, dur = 0.1, gain = 0.3, type = 'lowpass', freq = 2000, freqEnd = null, q = 0.8, attack = 0.002, brown = false, dest = null, reverb = 0 }) {
    if (!this.ready) return;
    const c = this.ctx;
    const t0 = this.t + start;
    const src = c.createBufferSource();
    src.buffer = brown ? this.brownBuf : this.noiseBuf;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t0);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(dest || this.sfxBus);
    if (reverb) { const s = c.createGain(); s.gain.value = reverb; g.connect(s).connect(this.reverbSend); }
    src.start(t0, Math.random() * 1.5);
    src.stop(t0 + dur + 0.05);
  }

  distortion(amount) {
    const ws = this.ctx.createWaveShaper();
    const n = 1024;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / n) * 2 - 1;
      curve[i] = ((1 + amount) * x) / (1 + amount * Math.abs(x));
    }
    ws.curve = curve;
    return ws;
  }

  /* ---------- Interfaccia ---------- */
  hover() { this.tone({ type: 'sine', freq: 1500, freqEnd: 1700, dur: 0.05, gain: 0.04 }); }
  click() {
    this.tone({ type: 'triangle', freq: 880, freqEnd: 660, dur: 0.09, gain: 0.12 });
    this.burst({ dur: 0.03, gain: 0.05, type: 'highpass', freq: 3500 });
  }
  confirm() {
    this.tone({ type: 'sine', freq: 660, dur: 0.12, gain: 0.12 });
    this.tone({ type: 'sine', freq: 990, start: 0.08, dur: 0.18, gain: 0.12, reverb: 0.2 });
  }
  back() { this.tone({ type: 'sine', freq: 600, freqEnd: 380, dur: 0.12, gain: 0.1 }); }
  /** Errore (minigiochi, scelte sbagliate). */
  error() {
    this.tone({ type: 'square', freq: 220, dur: 0.12, gain: 0.07 });
    this.tone({ type: 'square', freq: 165, start: 0.12, dur: 0.18, gain: 0.07 });
    this.burst({ dur: 0.06, gain: 0.08, type: 'highpass', freq: 4500 });
  }
  /** Lamiera che si piega / vetri (urti dei veicoli). */
  crash(intensity = 1) {
    const k = Math.min(1.6, intensity);
    this.burst({ dur: 0.45, gain: 0.22 * k, type: 'lowpass', freq: 2600, freqEnd: 300, brown: true, reverb: 0.2 });
    this.tone({ type: 'sine', freq: 70, freqEnd: 35, dur: 0.3, gain: 0.3 * k });
    for (let i = 0; i < 5; i++) this.tone({ type: 'triangle', freq: rand(2500, 5200), start: 0.03 + i * 0.04, dur: 0.12, gain: 0.03 * k });
  }
  /** Proiettile che colpisce lamiera o muro. */
  ricochet() {
    this.tone({ type: 'sine', freq: rand(2400, 3200), freqEnd: rand(900, 1300), dur: 0.22, gain: 0.07 });
    this.burst({ dur: 0.05, gain: 0.12, type: 'highpass', freq: 3000 });
  }
  /** Taglio del metallo (motosega sul bancomat): scintille stridenti. */
  grind() {
    for (let i = 0; i < 6; i++) this.burst({ start: i * 0.12, dur: 0.1, gain: 0.07, type: 'bandpass', freq: rand(5000, 7500), q: 6 });
  }
  /** Motore che si rompe: colpi secchi e sbuffo. */
  engineDie() {
    for (let i = 0; i < 3; i++) this.tone({ type: 'square', freq: rand(55, 80), start: i * 0.18, dur: 0.1, gain: 0.12 });
    this.burst({ start: 0.5, dur: 0.8, gain: 0.08, type: 'lowpass', freq: 900, freqEnd: 200, brown: true });
  }
  cash() {
    this.burst({ dur: 0.05, gain: 0.12, type: 'bandpass', freq: 5000, q: 2 });
    this.tone({ type: 'sine', freq: 1760, start: 0.03, dur: 0.25, gain: 0.08, reverb: 0.3 });
    this.tone({ type: 'sine', freq: 2637, start: 0.08, dur: 0.3, gain: 0.06, reverb: 0.3 });
  }
  /** Campanello di casa: «din-don». */
  doorbell() {
    this.tone({ type: 'sine', freq: 659, dur: 0.95, gain: 0.16, reverb: 0.25 });
    this.tone({ type: 'sine', freq: 1318, dur: 0.6, gain: 0.035, reverb: 0.2 });
    this.tone({ type: 'sine', freq: 523, start: 0.6, dur: 1.3, gain: 0.16, reverb: 0.3 });
    this.tone({ type: 'sine', freq: 1046, start: 0.6, dur: 0.8, gain: 0.035, reverb: 0.25 });
  }

  /** Aspersione con l'acqua santa: fruscio e gocce leggere. */
  sprinkle() {
    this.burst({ dur: 0.3, gain: 0.06, type: 'highpass', freq: 3200, q: 0.8, reverb: 0.3 });
    for (let i = 0; i < 6; i++) this.burst({ start: 0.12 + i * 0.05 + Math.random() * 0.05, dur: 0.03, gain: 0.035, type: 'bandpass', freq: 3800 + Math.random() * 2600, q: 3 });
  }

  phoneNotify() {
    this.tone({ type: 'sine', freq: 1318.5, dur: 0.18, gain: 0.14, reverb: 0.25 });
    this.tone({ type: 'sine', freq: 1760, start: 0.14, dur: 0.32, gain: 0.14, reverb: 0.25 });
    this.tone({ type: 'sine', freq: 2637, start: 0.14, dur: 0.2, gain: 0.03 });
  }
  phoneRing() {
    for (let i = 0; i < 3; i++) {
      this.tone({ type: 'sine', freq: 425, start: i * 0.5, dur: 0.35, gain: 0.08 });
    }
  }
  door() {
    this.burst({ dur: 0.25, gain: 0.12, type: 'lowpass', freq: 700, freqEnd: 300, brown: true });
    this.tone({ type: 'sine', freq: 110, freqEnd: 70, start: 0.18, dur: 0.12, gain: 0.18 });
  }

  /** Serranda del garage: sferragliare metallico che si arrotola, poi il colpo di fine corsa. */
  shutter() {
    for (let i = 0; i < 14; i++) this.burst({ start: i * 0.07, dur: 0.06, gain: 0.07, type: 'bandpass', freq: rand(900, 1600), q: 3 });
    this.burst({ dur: 1.0, gain: 0.06, type: 'lowpass', freq: 500, freqEnd: 250, brown: true });
    this.tone({ type: 'sine', freq: 90, freqEnd: 60, start: 1.0, dur: 0.15, gain: 0.16 });
  }

  /** Tuning: avvitatore pneumatico. */
  impactWrench() {
    for (let i = 0; i < 3; i++) this.burst({ start: i * 0.28, dur: 0.18, gain: 0.08, type: 'bandpass', freq: rand(1800, 2600), q: 6 });
  }

  /* ---------- Corpo ---------- */
  /**
   * Passi: tallone + punta (due colpi ravvicinati), timbro e coda diversi per superficie:
   * asfalto ruvido, marciapiede, legno che risuona, piastrelle secche, erba frusciante, marmo con eco.
   */
  footstep(surface = 'asphalt', running = false) {
    const S = {
      asphalt: { f: 1500, q: 0.6, grit: 0.35, ring: 0, rev: 0 },
      sidewalk: { f: 2200, q: 0.7, grit: 0.25, ring: 0, rev: 0 },
      wood: { f: 900, q: 1.2, grit: 0.05, ring: 210, rev: 0.15 },
      tile: { f: 3000, q: 1.5, grit: 0.05, ring: 1800, rev: 0.2 },
      grass: { f: 700, q: 0.4, grit: 0.7, ring: 0, rev: 0 },
      marble: { f: 3400, q: 1.8, grit: 0.02, ring: 2400, rev: 0.45 },
    }[surface] || { f: 1500, q: 0.6, grit: 0.3, ring: 0, rev: 0 };
    const g = running ? 0.16 : 0.09;
    const f = S.f * rand(0.85, 1.15);
    // Tallone
    this.burst({ dur: running ? 0.08 : 0.06, gain: g, type: 'lowpass', freq: f, q: S.q, reverb: S.rev });
    this.tone({ type: 'sine', freq: rand(70, 95), freqEnd: 45, dur: 0.06, gain: g * 0.9 });
    // Punta (un attimo dopo, più leggera)
    this.burst({ start: running ? 0.03 : 0.05, dur: 0.04, gain: g * 0.55, type: 'bandpass', freq: f * 1.3, q: S.q, reverb: S.rev });
    // Granelli / fruscio (asfalto ed erba)
    if (S.grit > 0.1) this.burst({ start: 0.01, dur: 0.09, gain: g * S.grit * 0.5, type: 'highpass', freq: surface === 'grass' ? 2500 : 4500 });
    // Risonanza del materiale (legno, piastrelle, marmo)
    if (S.ring) this.tone({ type: 'triangle', freq: S.ring * rand(0.95, 1.05), dur: surface === 'wood' ? 0.06 : 0.035, gain: g * 0.25, reverb: S.rev });
  }
  jump() { this.burst({ dur: 0.22, gain: 0.07, type: 'bandpass', freq: 600, freqEnd: 1800, q: 1.2 }); }
  /** Urto di un corpo contro un mezzo (investimento): tonfo sordo e colpo secco sulla carrozzeria. */
  bodyHit(power = 1) {
    const p = Math.max(0.2, Math.min(1.5, power));
    this.burst({ dur: 0.22, gain: Math.min(0.45, 0.3 * p), type: 'lowpass', freq: 700, freqEnd: 180, brown: true });
    this.tone({ type: 'sine', freq: 92, freqEnd: 40, dur: 0.2, gain: Math.min(0.5, 0.38 * p) });
    this.tone({ type: 'triangle', freq: 220, freqEnd: 120, start: 0.005, dur: 0.06, gain: 0.1 * p });
  }
  land(intensity = 1) {
    this.burst({ dur: 0.14, gain: Math.min(0.3, 0.12 * intensity), type: 'lowpass', freq: 900, brown: true });
    this.tone({ type: 'sine', freq: 85, freqEnd: 40, dur: 0.15, gain: Math.min(0.35, 0.15 * intensity) });
  }
  hurt() {
    this.tone({ type: 'sawtooth', freq: 220, freqEnd: 140, dur: 0.25, gain: 0.06 });
    this.burst({ dur: 0.2, gain: 0.15, type: 'lowpass', freq: 500, brown: true });
  }
  eat() {
    for (let i = 0; i < 4; i++) this.burst({ start: i * 0.16 + rand(0, 0.04), dur: 0.06, gain: 0.12, type: 'bandpass', freq: rand(2200, 3800), q: 1.5 });
  }
  drink() {
    for (let i = 0; i < 3; i++) {
      this.tone({ type: 'sine', freq: rand(190, 230), freqEnd: rand(110, 140), start: i * 0.32, dur: 0.16, gain: 0.14 });
      this.burst({ start: i * 0.32 + 0.05, dur: 0.08, gain: 0.03, type: 'bandpass', freq: 900, q: 3 });
    }
  }
  /** Morso: scrocchio secco (crisp 1) o morbido (0), con il colpo sordo dei denti. */
  bite(crisp = 0.3) {
    const n = crisp > 0.6 ? 5 : 2;
    for (let i = 0; i < n; i++) this.burst({ start: i * 0.028 + rand(0, 0.012), dur: 0.05, gain: 0.05 + 0.11 * crisp, type: 'bandpass', freq: rand(1500, 2300) + 1500 * crisp, q: 1.4 });
    this.burst({ dur: 0.09, gain: 0.1, type: 'lowpass', freq: 620, freqEnd: 260, brown: true });
  }
  /** Pelle del portafoglio che si apre o si chiude. */
  leather() {
    this.burst({ dur: 0.16, gain: 0.1, type: 'lowpass', freq: 900, freqEnd: 320, brown: true });
    for (let i = 0; i < 4; i++) this.burst({ start: 0.03 + i * 0.05 + rand(0, 0.02), dur: 0.035, gain: 0.035, type: 'bandpass', freq: rand(500, 1300), q: 2.2 });
  }

  /** Carta o tessera che si sfila. */
  paper() {
    this.burst({ dur: 0.13, gain: 0.075, type: 'bandpass', freq: 3100, freqEnd: 5200, q: 0.8, attack: 0.02 });
    this.burst({ start: 0.1, dur: 0.05, gain: 0.06, type: 'highpass', freq: 3800, q: 0.7 });
  }

  /** Spruzzo di profumo: due nebulizzazioni brevi. */
  spray() {
    for (const start of [0, 0.34]) this.burst({ start, dur: 0.22, gain: 0.07, type: 'highpass', freq: 4200, freqEnd: 7000, q: 0.5, attack: 0.02 });
  }

  /** Cerniera della valigia: i denti che si aprono (tono che sale) o si chiudono. */
  zip(open = true) {
    const n = 20;
    for (let i = 0; i < n; i++) {
      const k = open ? i / n : 1 - i / n;
      this.burst({ start: i * 0.0135, dur: 0.014, gain: 0.05 + rand(0, 0.03), type: 'bandpass', freq: 2300 + 1900 * k + rand(-150, 150), q: 2.2 });
    }
    this.burst({ dur: 0.3, gain: 0.03, type: 'highpass', freq: 3200, freqEnd: open ? 5000 : 2600, attack: 0.04 });
  }

  /** Coperchio della valigia: fruscio della fodera quando si alza, tonfo morbido quando si chiude. */
  lid(open = true) {
    this.burst({ dur: 0.3, gain: 0.06, type: 'bandpass', freq: 700, freqEnd: 1300, q: 0.7, attack: 0.08 });
    if (open) return;
    this.burst({ start: 0.27, dur: 0.12, gain: 0.2, type: 'lowpass', freq: 420, q: 0.8 });
    this.burst({ start: 0.29, dur: 0.03, gain: 0.05, type: 'highpass', freq: 2600 });
  }

  /** Valigia appoggiata a terra: tonfo smorzato e ruote che toccano. */
  caseDown() {
    this.burst({ dur: 0.13, gain: 0.24, type: 'lowpass', freq: 360, q: 0.9 });
    this.tone({ type: 'sine', freq: 112, freqEnd: 66, dur: 0.12, gain: 0.12 });
    this.burst({ start: 0.02, dur: 0.03, gain: 0.06, type: 'bandpass', freq: 1700, q: 1.6 });
  }

  /** Cassetto di legno sulle guide: scorrimento e battuta di fine corsa. */
  drawer(open = true) {
    this.burst({ dur: open ? 0.4 : 0.27, gain: 0.12, type: 'bandpass', freq: open ? 420 : 560, freqEnd: open ? 640 : 380, q: 0.8, brown: true, attack: 0.05 });
    for (let i = 0; i < 5; i++) this.burst({ start: 0.03 + i * 0.055 + rand(0, 0.02), dur: 0.03, gain: 0.025, type: 'bandpass', freq: rand(900, 1700), q: 2.5 });
    const end = open ? 0.4 : 0.26;
    this.burst({ start: end, dur: 0.07, gain: open ? 0.08 : 0.2, type: 'lowpass', freq: open ? 700 : 430 });
    if (!open) this.tone({ type: 'sine', freq: 150, freqEnd: 88, start: end, dur: 0.08, gain: 0.1 });
  }

  /** Oggetto appoggiato nella valigia o nel cassetto: stoffa, metallo, carta o plastica secondo il tipo. */
  itemDown(id = '') {
    if (/coperta|sacco|tenda|fondina|rosa|fiori|mazzo|girasol|tulip|gigli|crisantem/.test(id)) {
      this.burst({ dur: 0.16, gain: 0.11, type: 'lowpass', freq: 900, freqEnd: 400, brown: true, attack: 0.02 });
    } else if (/cacciavite|coltello|pistola|medaglia|trofeo|motosega|torcia/.test(id)) {
      this.burst({ dur: 0.05, gain: 0.13, type: 'lowpass', freq: 900 });
      for (const [f, g] of [[2350, 0.03], [3720, 0.018]]) this.tone({ type: 'triangle', freq: f * rand(0.97, 1.03), dur: 0.1, gain: g });
    } else if (/patente|carta|sigarette|cerotti|kit|barretta/.test(id)) {
      this.burst({ dur: 0.06, gain: 0.08, type: 'bandpass', freq: 1900, q: 1 });
      this.burst({ dur: 0.05, gain: 0.08, type: 'lowpass', freq: 600 });
    } else {
      this.burst({ dur: 0.07, gain: 0.14, type: 'lowpass', freq: rand(480, 640) });
      this.burst({ dur: 0.03, gain: 0.035, type: 'bandpass', freq: 1500, q: 1.5 });
    }
  }

  /** Oggetto preso in mano. */
  itemUp() {
    this.burst({ dur: 0.07, gain: 0.05, type: 'bandpass', freq: 1200, freqEnd: 2100, q: 0.9, attack: 0.02 });
    this.burst({ dur: 0.04, gain: 0.06, type: 'lowpass', freq: 520 });
  }

  /** Masticazione a bocca chiusa per `dur` secondi, sempre più piano. */
  chew(dur = 1.2) {
    const n = Math.max(2, Math.round(dur / 0.36));
    for (let i = 0; i < n; i++) {
      const g = 0.075 * (1 - (0.55 * i) / n);
      this.burst({ start: 0.12 + (i * dur) / n + rand(0, 0.03), dur: 0.07, gain: g, type: 'bandpass', freq: rand(900, 1700), q: 1.2 });
    }
  }
  /** Sorso: labbra sul bordo e deglutizione (big = tutto d'un fiato). */
  sip(big = false) {
    this.burst({ dur: 0.12, gain: 0.03, type: 'bandpass', freq: 1300, freqEnd: 800, q: 3 });
    const n = big ? 3 : 2;
    for (let i = 0; i < n; i++) this.tone({ type: 'sine', freq: rand(190, 225), freqEnd: rand(105, 135), start: 0.06 + i * 0.27, dur: 0.15, gain: big ? 0.16 : 0.13 });
  }
  /** Bevanda tirata su con la cannuccia. */
  sipStraw() {
    this.burst({ dur: 0.45, gain: 0.035, type: 'bandpass', freq: 700, freqEnd: 1500, q: 4 });
    this.tone({ type: 'sine', freq: 205, freqEnd: 125, start: 0.48, dur: 0.15, gain: 0.12 });
  }
  /** Spaghetti risucchiati. */
  slurp() {
    this.burst({ dur: 0.42, gain: 0.06, type: 'bandpass', freq: 900, freqEnd: 2600, q: 3.5 });
  }
  /** Compresse che escono dalla confezione (swallow = si mandano giù subito, senza il gesto). */
  pills(swallow = true) {
    for (let i = 0; i < 3; i++) this.tone({ type: 'triangle', freq: rand(2500, 3500), start: i * 0.07, dur: 0.04, gain: 0.05 });
    if (swallow) this.drink();
  }

  /* ---------- Armi e attrezzi ---------- */
  gunshot() {
    this.burst({ dur: 0.35, gain: 0.55, type: 'lowpass', freq: 7000, freqEnd: 300, reverb: 0.5 });
    this.tone({ type: 'sine', freq: 140, freqEnd: 38, dur: 0.25, gain: 0.5 });
    this.burst({ start: 0.0, dur: 0.02, gain: 0.4, type: 'highpass', freq: 4000 });
  }
  screwdriver() {
    for (let i = 0; i < 6; i++) this.burst({ start: i * 0.4 + rand(0, 0.1), dur: 0.08, gain: 0.08, type: 'bandpass', freq: rand(3000, 5000), q: 4 });
  }

  /** Motosega: suono continuo, start/stop. */
  chainsaw(on) {
    if (!this.ready) return;
    if (on && !this.loops.chainsaw) {
      const c = this.ctx;
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = 95;
      const lfo = c.createOscillator();
      lfo.frequency.value = 11;
      const lfoG = c.createGain();
      lfoG.gain.value = 18;
      lfo.connect(lfoG).connect(o.frequency);
      const dist = this.distortion(30);
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 2600;
      const g = c.createGain();
      g.gain.value = 0.0001;
      g.gain.setTargetAtTime(0.18, this.t, 0.05);
      o.connect(dist).connect(f).connect(g).connect(this.sfxBus);
      o.start(); lfo.start();
      this.loops.chainsaw = { o, lfo, g };
    } else if (!on && this.loops.chainsaw) {
      const l = this.loops.chainsaw;
      l.g.gain.setTargetAtTime(0.0001, this.t, 0.08);
      l.o.stop(this.t + 0.4); l.lfo.stop(this.t + 0.4);
      this.loops.chainsaw = null;
    }
  }

  /* ---------- Sirene e allarmi ---------- */
  carAlarm(seconds = 6) {
    if (!this.ready) return;
    const n = Math.floor(seconds / 0.5);
    for (let i = 0; i < n; i++) {
      this.tone({ type: 'square', freq: i % 2 ? 1250 : 850, start: i * 0.5, dur: 0.45, gain: 0.07, attack: 0.01 });
    }
  }

  siren(seconds = 8) {
    if (!this.ready) return;
    const c = this.ctx;
    const t0 = this.t;
    const o = c.createOscillator();
    o.type = 'sawtooth';
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1800;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.09, t0 + 0.3);
    g.gain.setValueAtTime(0.09, t0 + seconds - 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
    for (let k = 0; k < seconds / 1.4; k++) {
      o.frequency.setValueAtTime(650, t0 + k * 1.4);
      o.frequency.linearRampToValueAtTime(1350, t0 + k * 1.4 + 0.7);
      o.frequency.linearRampToValueAtTime(650, t0 + k * 1.4 + 1.4);
    }
    o.connect(f).connect(g).connect(this.sfxBus);
    const s = c.createGain(); s.gain.value = 0.4; g.connect(s).connect(this.reverbSend);
    o.start(t0);
    o.stop(t0 + seconds + 0.1);
  }

  /* ---------- Voci e folla ---------- */
  /** Voce "simlish": sillabe con due formanti vocaliche casuali. */
  voice(female = false, syllables = 8) {
    if (!this.ready) return;
    const c = this.ctx;
    const vowels = [[730, 1090], [270, 2290], [530, 1840], [570, 840], [300, 870], [440, 1020]];
    const base = female ? rand(190, 240) : rand(100, 140);
    let t = 0;
    for (let i = 0; i < syllables; i++) {
      const d = rand(0.09, 0.2);
      const t0 = this.t + t;
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(base * rand(0.9, 1.15), t0);
      o.frequency.linearRampToValueAtTime(base * rand(0.85, 1.1), t0 + d);
      const [f1, f2] = vowels[Math.floor(Math.random() * vowels.length)];
      const b1 = c.createBiquadFilter(); b1.type = 'bandpass'; b1.frequency.value = f1; b1.Q.value = 6;
      const b2 = c.createBiquadFilter(); b2.type = 'bandpass'; b2.frequency.value = f2; b2.Q.value = 8;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.5, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
      o.connect(b1).connect(g);
      o.connect(b2).connect(g);
      g.connect(this.sfxBus);
      o.start(t0);
      o.stop(t0 + d + 0.02);
      if (Math.random() < 0.4) this.burst({ start: t + d * 0.8, dur: 0.04, gain: 0.02, type: 'highpass', freq: 4500 });
      t += d + rand(0.01, 0.06) + (i % 4 === 3 ? 0.15 : 0);
    }
  }

  /** Brusio di folla/città continuo (level 0..1). */
  setCrowd(level) {
    this.setLoopLevel('crowd', level, () => {
      const c = this.ctx;
      const src = c.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const f1 = c.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 500; f1.Q.value = 1.5;
      const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1400; f2.Q.value = 2.5;
      const lfo = c.createOscillator(); lfo.frequency.value = 3.3;
      const lfoG = c.createGain(); lfoG.gain.value = 250;
      lfo.connect(lfoG).connect(f1.frequency);
      const lfo2 = c.createOscillator(); lfo2.frequency.value = 4.7;
      const lfoG2 = c.createGain(); lfoG2.gain.value = 500;
      lfo2.connect(lfoG2).connect(f2.frequency);
      const g = c.createGain();
      src.connect(f1).connect(g);
      src.connect(f2).connect(g);
      src.start(); lfo.start(); lfo2.start();
      return { nodes: [src, lfo, lfo2], gain: g, max: 0.06 };
    });
  }

  /** Rumore di fondo urbano (traffico lontano). */
  setCity(level) {
    this.setLoopLevel('city', level, () => {
      const c = this.ctx;
      const src = c.createBufferSource();
      src.buffer = this.brownBuf;
      src.loop = true;
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
      const g = c.createGain();
      src.connect(f).connect(g);
      src.start();
      return { nodes: [src], gain: g, max: 0.12 };
    });
  }

  /** Vento leggero (Paradiso, spazio). */
  setWind(level) {
    this.setLoopLevel('wind', level, () => {
      const c = this.ctx;
      const src = c.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 0.7;
      const lfo = c.createOscillator(); lfo.frequency.value = 0.13;
      const lfoG = c.createGain(); lfoG.gain.value = 400;
      lfo.connect(lfoG).connect(f.frequency);
      const g = c.createGain();
      src.connect(f).connect(g);
      src.start(); lfo.start();
      return { nodes: [src, lfo], gain: g, max: 0.05 };
    });
  }

  setLoopLevel(name, level, create, tc = 0.4) {
    if (!this.ready) return;
    let l = this.loops[name];
    if (!l && level > 0.001) {
      l = this.loops[name] = create();
      l.gain.gain.value = 0;
      l.gain.connect(this.sfxBus);
    }
    if (l) l.gain.gain.setTargetAtTime(Math.max(0, Math.min(1, level)) * l.max, this.t, tc);
  }

  /** Uccellini: chiamare ogni frame; i cinguettii sono casuali (solo di giorno all'aperto). */
  birds(dt, active) {
    if (!this.ready || !active) return;
    this.birdTimer -= dt;
    if (this.birdTimer > 0) return;
    this.birdTimer = rand(1.5, 6);
    const pan = rand(-0.8, 0.8);
    const base = rand(2600, 4200);
    const notes = Math.floor(rand(2, 7));
    for (let i = 0; i < notes; i++) {
      const f = base * rand(0.85, 1.25);
      this.tone({ type: 'sine', freq: f, freqEnd: f * rand(0.7, 1.4), start: i * rand(0.07, 0.13), dur: rand(0.05, 0.1), gain: 0.025, pan, reverb: 0.2 });
    }
  }

  /* ---------- Motori ---------- */
  /** Avvia il suono del motore per il veicolo id (kind: car_small/car/suv/sport/moto/scooter/bike). */
  engineStart(id, kind) {
    if (!this.ready || this.engines.has(id)) return;
    const c = this.ctx;
    const out = c.createGain();
    out.gain.value = 0.0001;
    out.connect(this.sfxBus);
    const e = { kind, out, nodes: [], last: 0 };
    if (kind === 'electric') {
      // Motore elettrico (bici e monopattino elettrici): sibilo che sale con la velocità + rotolamento delle gomme
      const whine = c.createOscillator(); whine.type = 'triangle'; whine.frequency.value = 180;
      const wg = c.createGain(); wg.gain.value = 0.0001;
      whine.connect(wg).connect(out);
      const src = c.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.6;
      const tg = c.createGain(); tg.gain.value = 0.0001;
      src.connect(f).connect(tg).connect(out);
      whine.start(); src.start();
      e.nodes.push(whine, src);
      Object.assign(e, { whine, wg, tire: f, tg });
    } else if (kind === 'bike') {
      // Bici: rotolamento delle gomme + ticchettio della ruota libera
      const src = c.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.6;
      src.connect(f).connect(out);
      src.start();
      e.nodes.push(src);
      e.tire = f;
      e.tick = 0;
    } else {
      const o1 = c.createOscillator();
      const o2 = c.createOscillator();
      const sub = c.createOscillator();
      o1.type = kind === 'scooter' ? 'square' : 'sawtooth';
      o2.type = 'sawtooth';
      sub.type = 'sine';
      // formula (monoposto F1) e motogp (prototipo): motori da corsa che salgono molto di giri
      o2.detune.value = kind === 'moto' || kind === 'motogp' ? 9 : kind === 'formula' ? 6 : 14;
      const dist = this.distortion({ moto: 18, scooter: 25, sport: 12, formula: 10, motogp: 16 }[kind] || 6);
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = kind === 'scooter' ? 2200 : kind === 'formula' || kind === 'motogp' ? 1400 : 900;
      f.Q.value = 2;
      const mix = c.createGain(); mix.gain.value = 0.5;
      o1.connect(mix); o2.connect(mix);
      mix.connect(dist).connect(f).connect(out);
      const subG = c.createGain(); subG.gain.value = kind === 'scooter' ? 0.1 : kind === 'formula' ? 0.28 : 0.45;
      sub.connect(subG).connect(out);
      // Scoppiettio del motore (modulazione d'ampiezza)
      const am = c.createOscillator(); am.type = 'square';
      const amG = c.createGain(); amG.gain.value = { moto: 0.35, scooter: 0.35, motogp: 0.28, formula: 0.1 }[kind] ?? 0.15;
      const amBias = c.createGain(); amBias.gain.value = 1;
      am.connect(amG).connect(mix.gain);
      // Armonico superiore (ronzio meccanico ai giri alti) e aspirazione/scarico (rumore filtrato che segue i giri)
      const o3 = c.createOscillator(); o3.type = 'triangle';
      const o3g = c.createGain(); o3g.gain.value = 0.0001;
      o3.connect(o3g).connect(out);
      const intake = c.createBufferSource(); intake.buffer = this.noiseBuf; intake.loop = true;
      const inF = c.createBiquadFilter(); inF.type = 'bandpass'; inF.frequency.value = 400; inF.Q.value = 1.4;
      const inG = c.createGain(); inG.gain.value = 0.0001;
      intake.connect(inF).connect(inG).connect(out);
      [o1, o2, sub, am, o3, intake].forEach((n) => n.start());
      e.nodes.push(o1, o2, sub, am, o3, intake);
      Object.assign(e, { o1, o2, sub, am, filter: f, o3, o3g, inF, inG, lastRpm: 0 });
      void amBias;
    }
    this.engines.set(id, e);
  }

  /** speedRatio 0..1, throttle bool */
  engineUpdate(id, speed, maxSpeed, throttle, rpmOverride = null, level = 1) {
    const e = this.engines.get(id);
    if (!e) return;
    const t = this.t;
    const ratio = Math.min(1, Math.abs(speed) / Math.max(1, maxSpeed));
    if (e.kind === 'electric') {
      e.out.gain.setTargetAtTime(0.9 * level, t, 0.1);
      e.whine.frequency.setTargetAtTime(170 + ratio * 920, t, 0.08);
      e.wg.gain.setTargetAtTime((throttle ? 0.035 : 0.012) * (0.25 + ratio), t, 0.08);
      e.tire.frequency.setTargetAtTime(500 + ratio * 1500, t, 0.1);
      e.tg.gain.setTargetAtTime(Math.min(0.1, ratio * 0.16), t, 0.1);
      return;
    }
    if (e.kind === 'bike') {
      e.out.gain.setTargetAtTime(Math.min(0.12, ratio * 0.2) * level, t, 0.1);
      e.tire.frequency.setTargetAtTime(500 + ratio * 1600, t, 0.1);
      if (!throttle && ratio > 0.05) {
        e.tick -= 1 / 60;
        if (e.tick <= 0) {
          e.tick = 0.09 - ratio * 0.05;
          this.tone({ type: 'triangle', freq: 4200, dur: 0.015, gain: 0.03 });
        }
      }
      return;
    }
    // Cambio automatico simulato: il regime sale e scende a ogni marcia
    const gears = { scooter: 1, moto: 6, motogp: 6, formula: 8 }[e.kind] || 5;
    const g = Math.min(gears - 1, Math.floor(ratio * gears));
    const inGear = rpmOverride != null ? Math.max(0, Math.min(1, rpmOverride)) : gears === 1 ? ratio : ratio * gears - g;
    const rpm = 0.18 + inGear * 0.75 + (throttle ? 0.07 : 0);
    const base = { car_small: 34, car: 30, suv: 26, sport: 40, moto: 46, scooter: 70, formula: 72, motogp: 70 }[e.kind] || 30;
    const span = { car_small: 95, car: 90, suv: 70, sport: 150, moto: 170, scooter: 210, formula: 330, motogp: 300 }[e.kind] || 90;
    const racer = e.kind === 'formula' || e.kind === 'motogp';
    const f = base + rpm * span;
    e.o1.frequency.setTargetAtTime(f, t, 0.06);
    e.o2.frequency.setTargetAtTime(f * 1.005, t, 0.06);
    e.sub.frequency.setTargetAtTime(f / 2, t, 0.06);
    e.am.frequency.setTargetAtTime(f / (e.kind === 'moto' || e.kind === 'motogp' ? 2 : 4), t, 0.06);
    e.filter.frequency.setTargetAtTime((e.kind === 'scooter' ? 1500 : racer ? 900 : 500) + rpm * (throttle ? (racer ? 3200 : 2200) : 1100), t, 0.08);
    const vol = (e.kind === 'scooter' ? 0.07 : e.kind === 'moto' || e.kind === 'motogp' ? 0.12 : e.kind === 'formula' ? 0.11 : 0.1) * (0.55 + rpm * 0.6 + (throttle ? 0.25 : 0));
    e.out.gain.setTargetAtTime(vol * level, t, 0.08);
    // Armonico e aspirazione: crescono con i giri e con il gas
    e.o3.frequency.setTargetAtTime(f * 2.02, t, 0.06);
    e.o3g.gain.setTargetAtTime((0.02 + rpm * 0.08) * (racer ? 1.7 : e.kind === 'sport' || e.kind === 'moto' ? 1.4 : 1), t, 0.08);
    e.inF.frequency.setTargetAtTime(300 + rpm * (e.kind === 'scooter' ? 2600 : 1800), t, 0.08);
    e.inG.gain.setTargetAtTime((throttle ? 0.18 : 0.06) * (0.3 + rpm), t, 0.1);
    // Cambiata: il regime crolla di colpo → breve "sbuffo" dello scarico
    if (e.lastRpm - inGear > 0.35 && level > 0.5) this.burst({ dur: 0.12, gain: 0.05, type: 'lowpass', freq: 700, brown: true });
    e.lastRpm = inGear;
  }

  engineStop(id, silent = false) {
    const e = this.engines.get(id);
    if (!e) return;
    const t = this.t;
    e.out.gain.setTargetAtTime(0.0001, t, 0.15);
    for (const n of e.nodes) { try { n.stop(t + 0.8); } catch (err) { /* già fermo */ } }
    this.engines.delete(id);
    if (e.kind !== 'bike' && e.kind !== 'electric' && !silent) this.burst({ dur: 0.4, gain: 0.05, type: 'lowpass', freq: 400, brown: true });
  }

  engineIgnition(kind) {
    if (kind === 'bike') { this.tone({ type: 'triangle', freq: 3800, dur: 0.05, gain: 0.04 }); return; }
    if (kind === 'electric') {
      // Accensione del display: due bip
      this.tone({ type: 'sine', freq: 880, dur: 0.07, gain: 0.05 });
      this.tone({ type: 'sine', freq: 1320, start: 0.1, dur: 0.09, gain: 0.05 });
      return;
    }
    for (let i = 0; i < 5; i++) this.burst({ start: i * 0.09, dur: 0.07, gain: 0.08, type: 'lowpass', freq: 600, brown: true });
    this.tone({ type: 'sawtooth', freq: 40, freqEnd: 90, start: 0.4, dur: 0.5, gain: 0.08 });
  }

  /**
   * Autodromo: rombo dei cordoli (la frequenza segue la velocità) e stridio delle gomme in frenata/curva al limite.
   * Livelli 0..1 (0 = silenzio); chiamare ogni fotogramma durante prove e gare.
   */
  raceSurface(kerb, squeal, speed = 0) {
    this.setLoopLevel('kerb', kerb, () => {
      const c = this.ctx;
      const src = c.createBufferSource(); src.buffer = this.brownBuf; src.loop = true;
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 280;
      const am = c.createGain(); am.gain.value = 0.5;
      const lfo = c.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 30;
      const lfoG = c.createGain(); lfoG.gain.value = 0.5;
      lfo.connect(lfoG).connect(am.gain);
      const g = c.createGain();
      src.connect(f).connect(am).connect(g);
      src.start(); lfo.start();
      return { nodes: [src, lfo], gain: g, max: 0.32, lfo };
    });
    const k = this.loops.kerb;
    if (k && k.lfo) k.lfo.frequency.setTargetAtTime(8 + Math.min(60, Math.abs(speed) * 0.9), this.t, 0.1);
    this.setLoopLevel('squeal', squeal, () => {
      const c = this.ctx;
      const src = c.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2300; f.Q.value = 9;
      const lfo = c.createOscillator(); lfo.frequency.value = 7;
      const lfoG = c.createGain(); lfoG.gain.value = 260;
      lfo.connect(lfoG).connect(f.frequency);
      const g = c.createGain();
      src.connect(f).connect(g);
      src.start(); lfo.start();
      return { nodes: [src, lfo], gain: g, max: 0.3 };
    });
  }

  /**
   * Gomme che strisciano (freno a mano, derapata): stridio acuto che ondeggia, con la sua armonica, più il fruscio
   * cupo della gomma sull'asfalto. level 0..1; speed in m/s (con la velocità lo stridio sale di tono).
   */
  tireSkid(level, speed = 0) {
    this.setLoopLevel('skid', level, () => {
      const c = this.ctx;
      const g = c.createGain();
      const src = c.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = 11;
      const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 3850; f2.Q.value = 14;
      const lfo = c.createOscillator(); lfo.frequency.value = 6.5;
      const lfoG = c.createGain(); lfoG.gain.value = 170;
      lfo.connect(lfoG).connect(f.frequency);
      const h2 = c.createGain(); h2.gain.value = 0.35;
      src.connect(f).connect(g);
      src.connect(f2).connect(h2).connect(g);
      const rub = c.createBufferSource(); rub.buffer = this.brownBuf; rub.loop = true;
      const rf = c.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 520;
      const rg = c.createGain(); rg.gain.value = 0.8;
      rub.connect(rf).connect(rg).connect(g);
      src.start(); rub.start(); lfo.start();
      return { nodes: [src, rub, lfo], gain: g, max: 0.24, f, f2 };
    }, 0.07);
    const l = this.loops.skid;
    if (l && l.f) {
      const pitch = 1650 + Math.min(900, Math.abs(speed) * 28);
      l.f.frequency.setTargetAtTime(pitch, this.t, 0.15);
      l.f2.frequency.setTargetAtTime(pitch * 2.02, this.t, 0.15);
    }
  }

  /** Semaforo di partenza: un bip per ogni luce rossa che si accende, poi (n = 0) lo spegnimento: via! */
  startLight(n) {
    if (!this.ready) return;
    if (n > 0) this.tone({ type: 'square', freq: 620, dur: 0.16, gain: 0.06 });
    else this.tone({ type: 'square', freq: 1240, dur: 0.34, gain: 0.07 });
  }

  /* ---------- Aula computer (quiz di Tecnologia Musicale) ---------- */
  /** Pulsante d'accensione del PC: clic del tasto, scatto del relè dell'alimentatore e ventole che prendono giri. */
  pcPower() {
    this.burst({ dur: 0.025, gain: 0.1, type: 'bandpass', freq: 2600, q: 3 });
    this.tone({ type: 'square', freq: 95, start: 0.12, dur: 0.035, gain: 0.05 });
    this.burst({ start: 0.12, dur: 0.02, gain: 0.08, type: 'highpass', freq: 3800 });
    this.burst({ start: 0.18, dur: 1.6, gain: 0.05, type: 'bandpass', freq: 300, freqEnd: 900, q: 1.2, attack: 0.5 });
    this.tone({ type: 'sine', freq: 60, freqEnd: 118, start: 0.18, dur: 1.4, gain: 0.03, attack: 0.4 });
  }
  /** Bip del BIOS: autotest superato. */
  pcBeep() {
    this.tone({ type: 'square', freq: 1000, dur: 0.16, gain: 0.035, attack: 0.002 });
  }
  /** Melodia d'avvio del sistema operativo (arpeggio con riverbero). */
  osChime() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => this.tone({ type: 'sine', freq: f, start: i * 0.13, dur: 0.9 - i * 0.1, gain: 0.07, attack: 0.02, reverb: 0.45 }));
    this.tone({ type: 'triangle', freq: 261.63, dur: 1.5, gain: 0.05, attack: 0.05, reverb: 0.4 });
    this.tone({ type: 'sine', freq: 1567.98, start: 0.52, dur: 1.1, gain: 0.025, attack: 0.03, reverb: 0.5 });
  }
  /** Spegnimento del PC: arpeggio discendente e ventole che rallentano. */
  osShutdown() {
    const notes = [783.99, 659.25, 523.25, 392];
    notes.forEach((f, i) => this.tone({ type: 'sine', freq: f, start: i * 0.12, dur: 0.6, gain: 0.05, attack: 0.02, reverb: 0.35 }));
    this.burst({ start: 0.3, dur: 1.4, gain: 0.04, type: 'bandpass', freq: 800, freqEnd: 220, q: 1.2 });
  }
  /** Tasto della tastiera del computer (pan −1..1). */
  keyClick(gain = 0.05, pan = 0) {
    if (!this.ready) return;
    this.burst({ dur: 0.018, gain, type: 'bandpass', freq: rand(2800, 4200), q: 2.2 });
    this.tone({ type: 'triangle', freq: rand(380, 520), dur: 0.025, gain: gain * 0.5, pan });
  }
  /** Clic del mouse. */
  mouseClick() {
    this.burst({ dur: 0.012, gain: 0.06, type: 'highpass', freq: 4200 });
    this.tone({ type: 'square', freq: 2200, dur: 0.008, gain: 0.015 });
  }
  /** Sedia da ufficio che scorre sulle rotelle (dur secondi). */
  chairRoll(dur = 0.6, gain = 0.06) {
    this.burst({ dur, gain, type: 'bandpass', freq: 260, freqEnd: 200, q: 1.4, attack: 0.08, brown: true });
    this.burst({ dur: dur * 0.9, gain: gain * 0.35, type: 'bandpass', freq: 1400, freqEnd: 1100, q: 3, attack: 0.06 });
  }
  /** Ronzio dei computer accesi nell'aula (level 0..1). */
  setPcHum(level) {
    this.setLoopLevel('pcHum', level, () => {
      const c = this.ctx;
      const src = c.createBufferSource();
      src.buffer = this.brownBuf;
      src.loop = true;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 0.9;
      const hum = c.createOscillator(); hum.type = 'sine'; hum.frequency.value = 118;
      const humG = c.createGain(); humG.gain.value = 0.25;
      const g = c.createGain();
      src.connect(f).connect(g);
      hum.connect(humG).connect(g);
      src.start(); hum.start();
      return { nodes: [src, hum], gain: g, max: 0.05 };
    });
  }

  stopAllLoops() {
    for (const id of [...this.engines.keys()]) this.engineStop(id);
    this.chainsaw(false);
    this.hornStop();
    for (const id of [...this.remoteHorns.keys()]) this.remoteHornStop(id);
    this.radioStop();
    this.heartMonitor(false);
    if (this.fountainGain) this.fountainGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
    for (const name of ['crowd', 'city', 'wind', 'train', 'trainCabin', 'planeCabin', 'kerb', 'squeal', 'skid', 'pcHum']) this.setLoopLevel(name, 0, () => null);
  }

  /* ---------- Musica ---------- */
  /** mode: 'menu' (ambient rilassante), 'paradise' (celeste), null = silenzio */
  playMusic(mode) {
    if (!this.ready) { this.pendingMusic = mode; return; }
    if (this.musicMode === mode) return;
    this.stopMusic();
    if (!mode) return;
    this.musicMode = mode;
    const c = this.ctx;
    this.musicGain = c.createGain();
    this.musicGain.gain.value = 0.0001;
    this.musicGain.gain.setTargetAtTime(1, this.t, 1.5);
    this.musicGain.connect(this.musicBus);
    const send = c.createGain(); send.gain.value = 0.6;
    this.musicGain.connect(send).connect(this.reverbSend);
    const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
    const prog = mode === 'paradise'
      ? [[60, 64, 67, 71], [65, 69, 72, 76], [57, 60, 64, 67], [62, 65, 69, 72]]
      : [[57, 60, 64, 67], [53, 57, 60, 64], [48, 55, 60, 64], [55, 59, 62, 67]];
    const chordLen = mode === 'paradise' ? 6 : 5;
    let step = 0;
    let nextTime = this.t + 0.1;
    const schedule = () => {
      if (!this.musicMode) return;
      while (nextTime < this.t + 2) {
        const chord = prog[step % prog.length];
        // Pad: note lunghe, attacco e rilascio morbidi, leggero detune
        for (const n of chord) {
          for (const det of [-7, 6]) {
            const o = c.createOscillator();
            o.type = mode === 'paradise' ? 'sine' : 'triangle';
            o.frequency.value = midi(n);
            o.detune.value = det;
            const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = mode === 'paradise' ? 2400 : 1200;
            const g = c.createGain();
            g.gain.setValueAtTime(0.0001, nextTime);
            g.gain.linearRampToValueAtTime(0.035, nextTime + chordLen * 0.35);
            g.gain.linearRampToValueAtTime(0.0001, nextTime + chordLen + 1.2);
            o.connect(f).connect(g).connect(this.musicGain);
            o.start(nextTime);
            o.stop(nextTime + chordLen + 1.4);
          }
        }
        // Basso
        const b = c.createOscillator(); b.type = 'sine'; b.frequency.value = midi(chord[0] - 12);
        const bg = c.createGain();
        bg.gain.setValueAtTime(0.0001, nextTime);
        bg.gain.linearRampToValueAtTime(0.06, nextTime + 0.8);
        bg.gain.linearRampToValueAtTime(0.0001, nextTime + chordLen);
        b.connect(bg).connect(this.musicGain);
        b.start(nextTime); b.stop(nextTime + chordLen + 0.1);
        // Arpeggio delicato (stile carillon)
        const arp = [0, 1, 2, 3, 2, 1, 3, 2];
        const stepLen = chordLen / arp.length;
        arp.forEach((idx, k) => {
          if (Math.random() < 0.25) return;
          const tt = nextTime + k * stepLen;
          const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = midi(chord[idx] + 12);
          const g = c.createGain();
          g.gain.setValueAtTime(0.0001, tt);
          g.gain.exponentialRampToValueAtTime(mode === 'paradise' ? 0.05 : 0.035, tt + 0.01);
          g.gain.exponentialRampToValueAtTime(0.0001, tt + 1.2);
          o.connect(g).connect(this.musicGain);
          o.start(tt); o.stop(tt + 1.3);
        });
        nextTime += chordLen;
        step++;
      }
    };
    schedule();
    this.musicTimer = setInterval(schedule, 500);
  }

  /* ---------- Clacson (tenuto premuto = suono prolungato) ---------- */
  /** kind: 'bike' (campanello), 'scooter'/'moto' (bip), auto (clacson pieno). */
  hornStart(kind) {
    if (!this.ready || this.horn) return;
    this.horn = this.hornNodes(kind, 1);
  }

  hornStop() {
    const h = this.horn;
    if (!h) return;
    this.horn = null;
    this.hornEnd(h);
  }

  /**
   * Clacson di un amico in multiplayer (tenuto premuto = suono prolungato): uno per giocatore,
   * level 0..1 in base alla distanza (aggiornato ogni fotogramma finché suona).
   */
  remoteHorn(id, kind, level) {
    if (!this.ready) return;
    const lv = Math.max(0, Math.min(1, level));
    let h = this.remoteHorns.get(id);
    if (h && h.kind !== kind) { this.remoteHornStop(id); h = null; }
    if (!h) this.remoteHorns.set(id, this.hornNodes(kind, lv));
    else if (Math.abs(lv - h.level) > 0.01) {
      h.level = lv;
      h.out.gain.setTargetAtTime(Math.max(0.0001, lv), this.t, 0.05);
    }
  }

  remoteHornStop(id) {
    const h = this.remoteHorns.get(id);
    if (!h) return;
    this.remoteHorns.delete(id);
    this.hornEnd(h);
  }

  /** Nodi del clacson: campanello (bici), bip (moto e motorini) o clacson pieno (auto). */
  hornNodes(kind, level = 1) {
    const c = this.ctx;
    const out = c.createGain();
    out.gain.value = 0.0001;
    out.connect(this.sfxBus);
    const h = { out, nodes: [], timer: null, kind, level, t0: this.t };
    if (kind === 'bike') {
      // Campanello: "drin drin" ripetuto finché tieni premuto
      const ring = () => {
        for (let i = 0; i < 2; i++) {
          this.tone({ type: 'triangle', freq: 2350, start: i * 0.11, dur: 0.5, gain: 0.12, attack: 0.002, dest: out });
          this.tone({ type: 'sine', freq: 3520, start: i * 0.11, dur: 0.35, gain: 0.05, attack: 0.002, dest: out });
        }
      };
      ring();
      h.timer = setInterval(ring, 420);
      out.gain.value = Math.max(0.0001, level);
    } else {
      const moto = kind === 'scooter' || kind === 'moto';
      const freqs = moto ? [520, 650] : [392, 494];
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = moto ? 2600 : 1800;
      f.connect(out);
      for (const fr of freqs) {
        const o = c.createOscillator();
        o.type = moto ? 'square' : 'sawtooth';
        o.frequency.value = fr;
        const g = c.createGain();
        g.gain.value = moto ? 0.05 : 0.09;
        o.connect(g).connect(f);
        o.start();
        h.nodes.push(o);
      }
      out.gain.setTargetAtTime(Math.max(0.0001, level), this.t, 0.01);
    }
    return h;
  }

  hornEnd(h) {
    if (h.timer) clearInterval(h.timer);
    // Tocco rapido: almeno un "bip" corto e udibile
    const minEnd = Math.max(this.t, h.t0 + 0.16);
    h.out.gain.setTargetAtTime(0.0001, minEnd, 0.025);
    for (const o of h.nodes) o.stop(minEnd + 0.2);
    setTimeout(() => { try { h.out.disconnect(); } catch (e) { /* già scollegato */ } }, 600);
  }

  /* ---------- Ospedale ---------- */
  /** Barella: ruote che sferragliano sul pavimento, cigolii e passi dei paramedici. */
  stretcher(seconds = 6) {
    if (!this.ready) return;
    const steps = Math.floor(seconds / 0.13);
    for (let i = 0; i < steps; i++) {
      const t = i * 0.13 + rand(0, 0.03);
      this.burst({ start: t, dur: 0.05, gain: 0.035, type: 'bandpass', freq: rand(2200, 3400), q: 5 });
      if (i % 4 === 0) this.burst({ start: t, dur: 0.08, gain: 0.05, type: 'lowpass', freq: 600, brown: true });
      if (i % 9 === 0) this.tone({ type: 'triangle', freq: rand(1100, 1400), freqEnd: rand(900, 1000), start: t, dur: 0.18, gain: 0.012 });
    }
  }

  /** Monitor cardiaco: bip regolari finché è acceso. */
  heartMonitor(on) {
    if (this.monitorTimer) { clearInterval(this.monitorTimer); this.monitorTimer = null; }
    if (!on || !this.ready) return;
    const beep = () => this.tone({ type: 'sine', freq: 1046, dur: 0.12, gain: 0.05, attack: 0.004 });
    beep();
    this.monitorTimer = setInterval(beep, 850);
  }

  /* ---------- Chiesa ---------- */
  /** Campane: rintocchi con armonici inarmonici (come una campana vera) e lunga coda. */
  churchBells(rings = 4) {
    if (!this.ready) return;
    const base = [392, 330];
    for (let i = 0; i < rings; i++) {
      const f = base[i % 2];
      const t = i * 1.1;
      for (const [mul, g, d] of [[0.5, 0.05, 4], [1, 0.07, 3.5], [1.2, 0.03, 2.5], [1.5, 0.025, 2], [2, 0.03, 1.8], [2.76, 0.015, 1.2]]) {
        this.tone({ type: 'sine', freq: f * mul, start: t, dur: d, gain: g, attack: 0.003, reverb: 0.6 });
      }
    }
  }

  /** Coro: vocali "aah" con formanti (filtri) e leggero vibrato, accordi lenti. */
  choir(seconds = 6) {
    if (!this.ready) return;
    const c = this.ctx;
    const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
    const chords = [[57, 61, 64, 69], [55, 59, 62, 67], [57, 60, 64, 69]];
    const len = seconds / chords.length;
    chords.forEach((ch, k) => {
      const t0 = this.t + k * len;
      for (const n of ch) {
        const o = c.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = midi(n);
        const vib = c.createOscillator(); vib.frequency.value = 5 + Math.random();
        const vg = c.createGain(); vg.gain.value = 3;
        vib.connect(vg).connect(o.detune);
        const f1 = c.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 800; f1.Q.value = 6;
        const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1150; f2.Q.value = 8;
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.03, t0 + len * 0.4);
        g.gain.linearRampToValueAtTime(0.0001, t0 + len + 0.6);
        o.connect(f1).connect(g);
        o.connect(f2).connect(g);
        g.connect(this.sfxBus);
        const send = c.createGain(); send.gain.value = 0.8;
        g.connect(send).connect(this.reverbSend);
        o.start(t0); vib.start(t0);
        o.stop(t0 + len + 0.8); vib.stop(t0 + len + 0.8);
      }
    });
  }

  /** Accendino e fiammella della candela. */
  candle() {
    this.burst({ dur: 0.06, gain: 0.08, type: 'highpass', freq: 5000 });
    this.burst({ start: 0.08, dur: 0.5, gain: 0.04, type: 'bandpass', freq: 1200, q: 0.7 });
  }

  /** Manette: due scatti metallici a cricchetto. */
  handcuffs() {
    if (!this.ready) return;
    for (let i = 0; i < 6; i++) this.burst({ start: i * 0.045, dur: 0.02, gain: 0.07, type: 'highpass', freq: 4200 });
    this.tone({ type: 'triangle', freq: 2600, start: 0, dur: 0.06, gain: 0.03 });
    for (let i = 0; i < 6; i++) this.burst({ start: 0.5 + i * 0.045, dur: 0.02, gain: 0.07, type: 'highpass', freq: 4600 });
  }

  /** Scatto della telecamera del semaforo (T-red): clic dell'otturatore e fischio del flash che si ricarica. */
  cameraFlash() {
    if (!this.ready) return;
    this.burst({ dur: 0.025, gain: 0.12, type: 'highpass', freq: 3500 });
    this.burst({ start: 0.06, dur: 0.03, gain: 0.08, type: 'highpass', freq: 2800 });
    this.tone({ type: 'sine', freq: 2400, freqEnd: 5200, start: 0.1, dur: 0.6, gain: 0.025 });
  }

  /** Scatto della fotocamera del telefono: le due tendine dell'otturatore, secche e vicine. */
  phoneShutter() {
    if (!this.ready) return;
    this.burst({ dur: 0.022, gain: 0.13, type: 'bandpass', freq: 2600, q: 0.8 });
    this.tone({ type: 'triangle', freq: 900, freqEnd: 420, start: 0, dur: 0.03, gain: 0.03 });
    this.burst({ start: 0.075, dur: 0.03, gain: 0.1, type: 'bandpass', freq: 1700, q: 0.8 });
  }

  /** Fontana: scroscio d'acqua continuo (volume 0 = spento). Chiamato ogni fotogramma con la distanza. */
  fountain(volume) {
    if (!this.ready) return;
    if (!this.fountainSrc) {
      const c = this.ctx;
      const src = c.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1800;
      f.Q.value = 0.5;
      const g = c.createGain();
      g.gain.value = 0;
      src.connect(f).connect(g).connect(this.sfxBus);
      src.start();
      this.fountainSrc = src;
      this.fountainGain = g;
    }
    this.fountainGain.gain.setTargetAtTime(Math.max(0, Math.min(0.12, volume * 0.12)), this.ctx.currentTime, 0.2);
  }

  /* ---------- Barbiere ---------- */
  /** Forbici: coppie di "snip" metallici a ritmo irregolare. */
  scissors(seconds = 4) {
    if (!this.ready) return;
    let t = 0;
    while (t < seconds) {
      this.burst({ start: t, dur: 0.03, gain: 0.07, type: 'highpass', freq: 6000 });
      this.tone({ type: 'triangle', freq: rand(4200, 5200), start: t, dur: 0.04, gain: 0.02 });
      this.burst({ start: t + 0.09, dur: 0.03, gain: 0.06, type: 'highpass', freq: 6500 });
      t += rand(0.22, 0.5);
    }
  }

  /** Rasoio elettrico / tosatrice: ronzio a 120 Hz con armonici. */
  clipper(seconds = 3) {
    if (!this.ready) return;
    this.tone({ type: 'sawtooth', freq: 118, dur: seconds, gain: 0.035, attack: 0.05, release: seconds });
    this.tone({ type: 'square', freq: 236, dur: seconds, gain: 0.012, attack: 0.05, release: seconds });
    this.burst({ dur: seconds, gain: 0.02, type: 'bandpass', freq: 3800, q: 2 });
  }

  /* ---------- Varie ---------- */
  /** Sostanze: risucchio distorto e battito accelerato. */
  drugs() {
    if (!this.ready) return;
    this.tone({ type: 'sine', freq: 90, freqEnd: 900, dur: 1.4, gain: 0.05, reverb: 0.7 });
    this.tone({ type: 'triangle', freq: 1200, freqEnd: 140, start: 0.3, dur: 1.6, gain: 0.03, reverb: 0.7 });
    for (let i = 0; i < 6; i++) this.tone({ type: 'sine', freq: 60, start: 0.6 + i * 0.32, dur: 0.12, gain: 0.08 });
  }

  /**
   * Ambiente cittadino: eventi lontani e casuali sopra il brusio continuo (clacson in lontananza,
   * una sirena, un cane che abbaia, un motorino che passa, campane a mezzogiorno).
   */
  cityEvents(dt, active, hour = 12) {
    if (!this.ready || !active) return;
    this.cityT = (this.cityT ?? 6) - dt;
    if (this.cityT > 0) return;
    this.cityT = rand(5, 14);
    const r = Math.random();
    const night = hour < 6 || hour > 21;
    if (r < 0.3) this.npcHorn(Math.random() < 0.5 ? 'car' : 'scooter', rand(40, 65));
    else if (r < 0.42) {
      // Sirena lontana che sale e scende
      for (let i = 0; i < 3; i++) this.tone({ type: 'triangle', freq: 700, freqEnd: 1000, start: i * 0.9, dur: 0.85, gain: 0.012, reverb: 0.5 });
    } else if (r < 0.62) {
      // Cane che abbaia
      for (let i = 0; i < 2 + Math.floor(Math.random() * 2); i++) {
        this.tone({ type: 'sawtooth', freq: rand(320, 420), freqEnd: 180, start: i * 0.35, dur: 0.14, gain: 0.02, reverb: 0.3 });
        this.burst({ start: i * 0.35, dur: 0.1, gain: 0.015, type: 'bandpass', freq: 900, q: 2 });
      }
    } else if (r < 0.85 && !night) {
      // Motorino che passa in lontananza (effetto Doppler)
      this.tone({ type: 'square', freq: 190, freqEnd: 140, dur: 2.2, gain: 0.012, attack: 0.8, release: 2.2 });
    } else if (Math.abs(hour - 12) < 0.25) this.churchBells(3);
  }

  /** Esultanza (dono generoso). */
  cheer() {
    if (!this.ready) return;
    this.voice(false, 6);
    for (let i = 0; i < 3; i++) this.burst({ start: 0.2 + i * 0.12, dur: 0.05, gain: 0.05, type: 'bandpass', freq: 2500, q: 1 });
  }

  /** Clacson di un automobilista NPC (doppio colpo, volume in base alla distanza). */
  npcHorn(kind, distance = 10, style = 'double') {
    if (!this.ready) return;
    const k = Math.max(0.05, 1 - distance / 70);
    const moto = kind === 'scooter' || kind === 'moto';
    // Due colpi (di serie), uno lungo di protesta o uno breve: ogni clacson è un po' diverso dagli altri
    const beats = style === 'long' ? [[0, rand(0.75, 1.15)]] : style === 'short' ? [[0, 0.16]] : [[0, 0.2], [0.26, rand(0.18, 0.34)]], pitch = rand(0.94, 1.06);
    for (const [start, dur] of beats) {
      for (const f of moto ? [520, 650] : [370, 466]) {
        this.tone({ type: moto ? 'square' : 'sawtooth', freq: f * pitch, start, dur, gain: (moto ? 0.03 : 0.05) * k, attack: 0.01 });
      }
    }
  }

  /** Urlo di paura (passanti in fuga). */
  scream(female = false) {
    if (!this.ready) return;
    const f0 = female ? 880 : 520;
    this.tone({ type: 'sawtooth', freq: f0, freqEnd: f0 * 1.35, dur: 0.55, gain: 0.04, attack: 0.03 });
    this.tone({ type: 'sine', freq: f0 * 2, freqEnd: f0 * 2.5, dur: 0.5, gain: 0.02, attack: 0.03 });
  }

  /* ---------- Radio di bordo: 4 stazioni procedurali ---------- */
  radioStart(index) {
    if (!this.ready) return;
    this.radioStop();
    const st = RADIO_STATIONS[index];
    if (!st) return;
    const c = this.ctx;
    const out = c.createGain();
    out.gain.value = 0.0001;
    out.gain.setTargetAtTime(0.9, this.t, 0.3);
    // "Altoparlanti dell'auto": un po' di filtro passa-banda
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 70;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = st.lofi ? 3200 : 9000;
    out.connect(hp).connect(lp).connect(this.musicBus);
    const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
    const env = (node, t, a, peak, dur) => {
      node.gain.setValueAtTime(0.0001, t);
      node.gain.exponentialRampToValueAtTime(peak, t + a);
      node.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    };
    const osc = (type, freq, t, dur, peak, a = 0.005, dest = out, detune = 0) => {
      const o = c.createOscillator(); o.type = type; o.frequency.value = freq; o.detune.value = detune;
      const g = c.createGain(); env(g, t, a, peak, dur);
      o.connect(g).connect(dest); o.start(t); o.stop(t + dur + 0.05);
    };
    const noise = (t, dur, peak, type, freq) => {
      const s = c.createBufferSource(); s.buffer = this.noiseBuf || (this.noiseBuf = this.makeNoise(1, 'white'));
      const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq;
      const g = c.createGain(); env(g, t, 0.002, peak, dur);
      s.connect(f).connect(g).connect(out); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
    };
    const kick = (t) => {
      const o = c.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
      const g = c.createGain(); env(g, t, 0.003, 0.5, 0.22);
      o.connect(g).connect(out); o.start(t); o.stop(t + 0.3);
    };
    const snare = (t, k = 1) => { noise(t, 0.16, 0.18 * k, 'bandpass', 1900); osc('triangle', 190, t, 0.08, 0.08 * k); };
    const hat = (t, open = false) => noise(t, open ? 0.2 : 0.04, 0.05, 'highpass', 7000);
    const step = 60 / st.bpm / 4; // sedicesimi
    let n = 0;
    let next = this.t + 0.12;
    const tick = () => {
      if (this.radio !== r) return;
      while (next < this.t + 0.35) {
        const bar = Math.floor(n / 16), s = n % 16;
        const chord = st.prog[bar % st.prog.length];
        const sw = st.swing && s % 2 === 1 ? step * 0.33 : 0;
        const t = next + sw;
        st.play({ t, s, bar, chord, midi, osc, kick, snare, hat, noise, step });
        next += step;
        n++;
      }
    };
    const r = { out, timer: null, index };
    this.radio = r;
    tick();
    r.timer = setInterval(tick, 90);
  }

  radioStop() {
    const r = this.radio;
    if (!r) return;
    this.radio = null;
    clearInterval(r.timer);
    r.out.gain.setTargetAtTime(0.0001, this.t, 0.15);
    setTimeout(() => { try { r.out.disconnect(); } catch (e) { /* già scollegato */ } }, 1200);
  }

  /* ---------- Sport ---------- */
  beep(freq = 660) { this.tone({ type: 'sine', freq, dur: 0.22, gain: 0.16 }); }

  /** Fischietto dell'arbitro/giudice (trillo con la pallina). */
  whistle(seconds = 0.6) {
    if (!this.ready) return;
    const c = this.ctx, t0 = this.t;
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.value = 2900;
    const lfo = c.createOscillator();
    lfo.frequency.value = 32;
    const lg = c.createGain();
    lg.gain.value = 180;
    lfo.connect(lg).connect(o.frequency);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.13, t0 + 0.02);
    g.gain.setValueAtTime(0.13, t0 + seconds - 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
    o.connect(g).connect(this.sfxBus);
    o.start(t0); lfo.start(t0);
    o.stop(t0 + seconds + 0.05); lfo.stop(t0 + seconds + 0.05);
    this.burst({ dur: seconds, gain: 0.03, type: 'bandpass', freq: 3000, q: 2 });
  }

  splash(v = 1) {
    this.burst({ dur: 0.5, gain: 0.18 * v, type: 'lowpass', freq: 2400, freqEnd: 300, q: 0.7, reverb: 0.2 });
    this.burst({ start: 0.05, dur: 0.3, gain: 0.08 * v, type: 'bandpass', freq: 1200, q: 1.2 });
  }

  swish() {
    this.burst({ dur: 0.28, gain: 0.12, type: 'bandpass', freq: 3200, freqEnd: 1800, q: 1.5 });
  }

  rim() {
    this.tone({ type: 'triangle', freq: 520, dur: 0.5, gain: 0.12, reverb: 0.2 });
    this.tone({ type: 'sine', freq: 1270, dur: 0.35, gain: 0.06 });
    this.burst({ dur: 0.04, gain: 0.08, type: 'highpass', freq: 2500 });
  }

  ballBounce(v = 1) {
    this.tone({ type: 'sine', freq: 140, freqEnd: 60, dur: 0.12, gain: 0.22 * v });
    this.burst({ dur: 0.03, gain: 0.05 * v, type: 'lowpass', freq: 900 });
  }

  swoosh() { this.burst({ dur: 0.25, gain: 0.07, type: 'bandpass', freq: 500, freqEnd: 2200, q: 1.1 }); }

  racket() {
    this.burst({ dur: 0.04, gain: 0.14, type: 'bandpass', freq: 1500, q: 1.5 });
    this.tone({ type: 'sine', freq: 320, freqEnd: 200, dur: 0.07, gain: 0.12 });
  }

  spike() {
    this.tone({ type: 'sine', freq: 180, freqEnd: 50, dur: 0.16, gain: 0.3 });
    this.burst({ dur: 0.08, gain: 0.12, type: 'lowpass', freq: 1500 });
  }

  swordClash() {
    for (const [f, g] of [[2350, 0.08], [3410, 0.06], [4870, 0.04]]) this.tone({ type: 'sine', freq: f, dur: 0.45, gain: g, reverb: 0.25 });
    this.burst({ dur: 0.05, gain: 0.1, type: 'highpass', freq: 4000 });
  }

  /** Apparecchio della scherma che segnala la stoccata. */
  buzzer() {
    this.tone({ type: 'square', freq: 440, dur: 0.6, gain: 0.06 });
    this.tone({ type: 'square', freq: 446, dur: 0.6, gain: 0.04 });
  }

  kick(v = 1) {
    this.tone({ type: 'sine', freq: 160, freqEnd: 70, dur: 0.1, gain: 0.25 * v });
    this.burst({ dur: 0.025, gain: 0.06 * v, type: 'bandpass', freq: 1200 });
  }

  catchBall() {
    this.tone({ type: 'sine', freq: 110, freqEnd: 70, dur: 0.12, gain: 0.2 });
    this.burst({ dur: 0.06, gain: 0.06, type: 'lowpass', freq: 600 });
  }

  /** Boato del pubblico (ondate di rumore filtrato) per qualche secondo. */
  stadiumCrowd(seconds = 6) {
    if (!this.ready) return;
    for (let i = 0; i < Math.ceil(seconds / 1.5); i++) {
      this.burst({ start: i * 1.5, dur: 2.4, gain: 0.07 + Math.random() * 0.04, type: 'bandpass', freq: 650 + Math.random() * 250, q: 0.6, brown: false, reverb: 0.3, attack: 0.5 });
      this.burst({ start: i * 1.5 + 0.3, dur: 1.8, gain: 0.04, type: 'bandpass', freq: 1500, q: 0.8, attack: 0.4 });
    }
  }

  goal(home = true) {
    this.stadiumCrowd(home ? 4 : 2);
    if (home) { this.cheer(); this.fanfare(); }
    this.tone({ type: 'sawtooth', freq: 233, dur: 1.2, gain: 0.04, attack: 0.05 });
  }

  /** Fanfara di trombe (ingresso in campo e premiazione). */
  fanfare() {
    if (!this.ready) return;
    const seq = [[523, 0, 0.18], [523, 0.2, 0.12], [523, 0.34, 0.12], [659, 0.48, 0.3], [523, 0.82, 0.18], [659, 1.02, 0.18], [784, 1.22, 0.7]];
    for (const [f, s, d] of seq) {
      for (const [mul, g] of [[1, 0.06], [2, 0.025], [1.5, 0.015]]) {
        this.tone({ type: 'sawtooth', freq: f * mul, start: s, dur: d + 0.12, gain: g, attack: 0.03, reverb: 0.3 });
      }
    }
    this.tone({ type: 'triangle', freq: 131, start: 1.22, dur: 0.9, gain: 0.12 });
  }

  /** Campanella della medaglia (più brillante per l'oro). */
  medal(place = 1) {
    const base = [1568, 1319, 1175][place - 1] || 1175;
    this.tone({ type: 'sine', freq: base, dur: 0.9, gain: 0.08, reverb: 0.4 });
    this.tone({ type: 'sine', freq: base * 1.5, start: 0.08, dur: 0.7, gain: 0.05, reverb: 0.4 });
    this.cheer();
  }

  /** Applausi del pubblico: battimani sparsi (rumore filtrato, ognuno diverso) su un fondo che si spegne piano. */
  applause(seconds = 4, gain = 0.05) {
    if (!this.ready) return;
    const n = Math.min(140, Math.round(seconds * 22));
    for (let i = 0; i < n; i++) {
      const s = Math.random() * seconds;
      const fade = 1 - Math.max(0, s - seconds * 0.6) / (seconds * 0.5);
      this.burst({ start: s, dur: 0.03 + Math.random() * 0.03, gain: Math.max(0.0005, gain * (0.45 + Math.random() * 0.55) * fade), type: 'bandpass', freq: 1100 + Math.random() * 2300, q: 1 + Math.random() * 0.9, reverb: 0.15 });
    }
    this.burst({ dur: seconds + 0.6, gain: Math.max(0.0005, gain * 0.45), type: 'bandpass', freq: 1900, q: 0.45, attack: 0.3, reverb: 0.2 });
  }

  /** Coro dei tifosi «Cam-pio-ne!» (voci maschili e femminili un po' stonate, filtrate sulle vocali) e tre battimani. */
  crowdChant(times = 3, gain = 0.035) {
    if (!this.ready) return;
    const c = this.ctx;
    const out = c.createGain();
    out.gain.value = gain;
    out.connect(this.sfxBus);
    const rv = c.createGain();
    rv.gain.value = 0.5;
    out.connect(rv).connect(this.reverbSend);
    // Sillabe: inizio, durata, semitoni sopra il Sol, formanti della vocale, consonante iniziale
    const SYL = [
      { at: 0, dur: 0.24, st: 0, f: [820, 1260], k: 'c' },
      { at: 0.3, dur: 0.22, st: 0, f: [520, 920], k: 'p' },
      { at: 0.58, dur: 0.66, st: 4, f: [470, 1880], k: 'n' },
    ];
    const BEAT = 1.75;
    const lead = 0.06;
    for (let r = 0; r < times; r++) {
      for (const s of SYL) {
        const rel = lead + r * BEAT + s.at;
        const at = this.t + rel;
        const f0 = 196 * Math.pow(2, s.st / 12);
        const mix = c.createGain();
        mix.gain.setValueAtTime(0.0001, at);
        mix.gain.exponentialRampToValueAtTime(1, at + 0.05);
        mix.gain.setValueAtTime(1, at + s.dur - 0.06);
        mix.gain.exponentialRampToValueAtTime(0.0001, at + s.dur + 0.1);
        for (const [fq, q, g] of [[s.f[0], 5, 1], [s.f[1], 7, 0.5]]) {
          const bp = c.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = fq;
          bp.Q.value = q;
          const gg = c.createGain();
          gg.gain.value = g;
          mix.connect(bp).connect(gg).connect(out);
        }
        for (let v = 0; v < 6; v++) {
          const o = c.createOscillator();
          o.type = 'sawtooth';
          const fv = f0 * (v < 3 ? 1 : 2);
          o.frequency.setValueAtTime(fv * 0.96, at);
          o.frequency.linearRampToValueAtTime(fv, at + 0.07);
          o.detune.value = (Math.random() - 0.5) * 60;
          o.connect(mix);
          o.start(at + Math.random() * 0.04);
          o.stop(at + s.dur + 0.15);
        }
        // Consonante: «c» secca, «p» sorda, «n» nasale
        if (s.k === 'c') this.burst({ start: rel - 0.03, dur: 0.05, gain: gain * 0.9, type: 'highpass', freq: 2600, q: 0.7, reverb: 0.2 });
        else if (s.k === 'p') this.burst({ start: rel - 0.02, dur: 0.035, gain: gain * 0.7, type: 'lowpass', freq: 900, q: 0.7 });
        else this.tone({ type: 'triangle', freq: f0, start: rel - 0.06, dur: 0.09, gain: gain * 0.8, attack: 0.01 });
      }
      for (let k = 0; k < 3; k++) {
        for (let j = 0; j < 3; j++) {
          this.burst({ start: lead + r * BEAT + 1.02 + k * 0.19 + Math.random() * 0.02, dur: 0.05, gain: gain * 1.1, type: 'bandpass', freq: 1500 + j * 700, q: 0.9, reverb: 0.3 });
        }
      }
    }
  }

  /** Fischio di festa di un tifoso («fiu-fiuu»). */
  fanWhistle(start = 0) {
    if (!this.ready) return;
    this.tone({ type: 'sine', freq: 2200, freqEnd: 2950, start, dur: 0.3, gain: 0.022, attack: 0.03, reverb: 0.25 });
    this.tone({ type: 'sine', freq: 2950, freqEnd: 2100, start: start + 0.36, dur: 0.5, gain: 0.02, attack: 0.03, reverb: 0.25 });
  }

  /** Uscita dedicata agli strumenti (si può interrompere). */
  instrumentBus() {
    this.stopInstrument();
    const g = this.ctx.createGain();
    g.gain.value = 1;
    g.connect(this.sfxBus);
    const s = this.ctx.createGain(); s.gain.value = 0.35;
    g.connect(s).connect(this.reverbSend);
    this.instOut = g;
    return g;
  }

  stopInstrument() {
    if (!this.instOut) return;
    const g = this.instOut;
    this.instOut = null;
    try {
      g.gain.setTargetAtTime(0.0001, this.t, 0.15);
      setTimeout(() => { try { g.disconnect(); } catch (e) { /* già scollegato */ } }, 900);
    } catch (e) { /* contesto chiuso */ }
  }

  /** Uscita di un musicista NPC: volume regolabile (distanza) e interrompibile senza toccare lo strumento del giocatore. */
  musicianBus() {
    if (!this.ready) return null;
    const g = this.ctx.createGain();
    g.gain.value = 0.0001;
    // Posizione stereo del musicista rispetto alla telecamera
    if (this.ctx.createStereoPanner) {
      g._pan = this.ctx.createStereoPanner();
      g._pan.connect(this.sfxBus);
      g.connect(g._pan);
    } else g.connect(this.sfxBus);
    const s = this.ctx.createGain();
    s.gain.value = 0.35;
    g.connect(s).connect(this.reverbSend);
    return g;
  }

  /** Volume (e posizione stereo da −1 a 1) di un'uscita dei musicisti (morbido, niente scatti). */
  setBusGain(g, v, pan = null) {
    if (!g) return;
    try {
      g.gain.setTargetAtTime(Math.max(0.0001, v), this.t, 0.12);
      if (pan != null && g._pan) g._pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), this.t, 0.12);
    } catch (e) { /* contesto chiuso */ }
  }

  /** Sfuma e scollega l'uscita di un musicista (le note già programmate tacciono). */
  releaseBus(g) {
    if (!g) return;
    try {
      g.gain.setTargetAtTime(0.0001, this.t, 0.12);
      setTimeout(() => {
        try { g.disconnect(); if (g._pan) g._pan.disconnect(); } catch (e) { /* già scollegato */ }
      }, 900);
    } catch (e) { /* contesto chiuso */ }
  }

  /** Amplificatore distorto (chitarra elettrica): restituisce l'ingresso della catena verso dest. */
  overdrive(dest, drive = 6, tone = 2600) {
    const c = this.ctx;
    if (!this.driveCurve) {
      const n = 1024, curve = new Float32Array(n);
      for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; curve[i] = Math.tanh(x * 2.5); }
      this.driveCurve = curve;
    }
    const pre = c.createGain();
    pre.gain.value = drive;
    const sh = c.createWaveShaper();
    sh.curve = this.driveCurve;
    sh.oversample = '2x';
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = tone;
    lp.Q.value = 0.8;
    const post = c.createGain();
    post.gain.value = 0.16;
    pre.connect(sh).connect(lp).connect(post).connect(dest);
    return pre;
  }

  /**
   * Nota sostenuta (attacco, tenuta, rilascio) con parziali, vibrato che entra piano, filtro risonante e
   * attacco "dal basso" (scoop, in semitoni): archi, fiati e ance della fisarmonica.
   */
  sustain(dest, { type = 'sawtooth', freq, start, dur, gain = 0.05, attack = 0.06, release = 0.12, filter = 0, q = 0.7, vibrato = 0, vibRate = 5.5, partials = null, scoop = 0 }) {
    const c = this.ctx;
    const t0 = this.t + start;
    const t1 = t0 + Math.max(attack + 0.02, dur);
    const out = c.createGain();
    out.gain.setValueAtTime(0.0001, t0);
    out.gain.linearRampToValueAtTime(gain, t0 + attack);
    out.gain.setValueAtTime(gain, t1);
    out.gain.linearRampToValueAtTime(0.0001, t1 + release);
    let node = out;
    if (filter) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = filter;
      f.Q.value = q;
      out.connect(f);
      node = f;
    }
    node.connect(dest);
    const stop = t1 + release + 0.05;
    for (const [mul, g] of partials || [[1, 1]]) {
      const o = c.createOscillator();
      o.type = type;
      const f = freq * mul;
      if (scoop) {
        o.frequency.setValueAtTime(f * Math.pow(2, -scoop / 12), t0);
        o.frequency.exponentialRampToValueAtTime(f, t0 + Math.min(0.12, attack + 0.05));
      } else o.frequency.setValueAtTime(f, t0);
      const og = c.createGain();
      og.gain.value = g;
      if (vibrato) {
        const l = c.createOscillator();
        l.frequency.value = vibRate;
        const lg = c.createGain();
        lg.gain.setValueAtTime(0, t0);
        lg.gain.linearRampToValueAtTime(vibrato, t0 + Math.min(0.4, dur * 0.6));
        l.connect(lg).connect(o.detune);
        l.start(t0);
        l.stop(stop);
      }
      o.connect(og).connect(out);
      o.start(t0);
      o.stop(stop);
    }
  }

  /** Nota sintetica: oscillatori + filtro + inviluppo, su una destinazione. */
  note(dest, { type = 'sine', freq, start, dur, gain = 0.1, attack = 0.01, filter = 0, vibrato = 0, partials = null }) {
    const c = this.ctx;
    const t0 = this.t + start;
    const out = c.createGain();
    out.gain.setValueAtTime(0.0001, t0);
    out.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    out.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node = out;
    if (filter) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = filter;
      out.connect(f);
      node = f;
    }
    node.connect(dest);
    for (const [mul, g] of partials || [[1, 1]]) {
      const o = c.createOscillator();
      o.type = type;
      o.frequency.value = freq * mul;
      const og = c.createGain();
      og.gain.value = g;
      if (vibrato) {
        const l = c.createOscillator();
        l.frequency.value = 5.5;
        const lg = c.createGain();
        lg.gain.value = vibrato;
        l.connect(lg).connect(o.detune);
        l.start(t0); l.stop(t0 + dur + 0.05);
      }
      o.connect(og).connect(out);
      o.start(t0);
      o.stop(t0 + dur + 0.05);
    }
  }

  /**
   * Strumento del laboratorio musicale (lezione del giocatore o musicista NPC): melodia originale con il timbro
   * dello strumento per `seconds` secondi. Con `dest` suona su un'uscita propria (musicisti NPC), altrimenti
   * sull'uscita interrompibile degli strumenti.
   */
  instrument(kind, seconds = 10, dest = null) {
    if (!this.ready) return;
    const out = dest || this.instrumentBus();
    const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
    const prog = [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]]; // Do Sol Lam Fa
    const mel = [72, 74, 76, 79, 77, 76, 74, 72, 71, 72, 74, 76, 74, 72, 71, 67];
    const end = seconds - 0.3;
    // Frase con durate diverse (fiati): [nota, battiti] ripetuta fino alla fine
    const phrase = (notes, beat, play) => {
      let t = 0;
      for (let i = 0; t < end - 0.2; i++) {
        const [n, b] = notes[i % notes.length];
        const d = Math.min(b * beat, end - t);
        if (n) play(midi(n), t, d);
        t += b * beat;
      }
    };
    if (kind === 'guitar') {
      // Chitarra acustica: arpeggio fingerstyle (basso, terza, quinta, ottava)
      const step = 0.25;
      const pat = [0, 2, 1, 3, 2, 1, 2, 1];
      for (let i = 0; i * step < end; i++) {
        const ch = prog[Math.floor(i / 8) % 4];
        const tones = [ch[0] - 12, ch[1], ch[2], ch[0] + 12];
        const n = tones[pat[i % pat.length]];
        this.note(out, { type: 'triangle', freq: midi(n), start: i * step, dur: 1.3, gain: i % 8 === 0 ? 0.08 : 0.05, attack: 0.004, partials: [[1, 1], [2, 0.45], [3, 0.18], [4, 0.08]], filter: 2800 });
      }
    } else if (kind === 'eguitar') {
      // Chitarra elettrica: riff rock in Mi minore, power chord distorti stoppati e un accordo lungo in chiusura
      const amp = this.overdrive(out, 7, 2600);
      const step = 60 / 128 / 2;
      const riff = [40, 40, 43, 40, 45, 40, 43, 46, 40, 40, 43, 40, 38, 38, 40, 40];
      for (let i = 0; i * step < end; i++) {
        const k = i % riff.length;
        const long = k === 15 || k === 7;
        this.note(amp, { type: 'sawtooth', freq: midi(riff[k]), start: i * step, dur: k === 15 ? 0.95 : long ? 0.32 : 0.17, gain: long ? 0.06 : 0.045, attack: 0.003, partials: [[1, 1], [1.5, 0.7], [2, 0.5]] });
      }
    } else if (kind === 'bass') {
      // Basso elettrico: groove in Mi minore
      const step = 60 / 110 / 2;
      const line = [28, 28, 40, 28, 31, 31, 33, 35, 28, 28, 40, 28, 26, 26, 31, 33];
      for (let i = 0; i * step < end; i++) {
        const k = i % line.length;
        this.note(out, { type: 'triangle', freq: midi(line[k]), start: i * step, dur: k % 2 ? 0.25 : 0.42, gain: 0.13, attack: 0.005, partials: [[1, 1], [2, 0.45], [3, 0.16]], filter: 950 });
      }
    } else if (kind === 'violin') {
      // Violino: melodia legata con vibrato
      const line = [76, 74, 72, 74, 76, 79, 77, 76, 74, 72, 71, 72];
      const step = 0.82;
      for (let i = 0; i * step < end; i++) {
        this.sustain(out, { type: 'sawtooth', freq: midi(line[i % line.length]), start: i * step, dur: step - 0.06, gain: 0.04, attack: 0.12, release: 0.16, filter: 3200, q: 0.9, vibrato: 16 });
      }
    } else if (kind === 'cello') {
      // Violoncello: canto grave e caldo
      const line = [55, 57, 59, 60, 62, 60, 59, 57, 55, 52, 53, 55];
      const step = 1.0;
      for (let i = 0; i * step < end; i++) {
        this.sustain(out, { type: 'sawtooth', freq: midi(line[i % line.length]), start: i * step, dur: step - 0.08, gain: 0.065, attack: 0.16, release: 0.2, filter: 1700, q: 1.1, vibrato: 14 });
      }
    } else if (kind === 'harp') {
      // Arpa: glissando iniziale e arpeggi che salgono e scendono sugli accordi
      const scale = [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84];
      scale.forEach((n, i) => this.note(out, { type: 'sine', freq: midi(n), start: i * 0.035, dur: 1.4, gain: 0.035, attack: 0.003, partials: [[1, 1], [2, 0.35], [3, 0.12]], filter: 4200 }));
      const step = 0.14;
      for (let i = 0; scale.length * 0.035 + 0.3 + i * step < end; i++) {
        const ch = prog[Math.floor(i / 14) % 4];
        const up = [ch[0] - 12, ch[1] - 12, ch[2] - 12, ch[0], ch[1], ch[2], ch[0] + 12];
        const seq = [...up, ...up.slice(1, 6).reverse(), ch[0] - 12, ch[2] - 12];
        this.note(out, { type: 'sine', freq: midi(seq[i % seq.length]), start: scale.length * 0.035 + 0.3 + i * step, dur: 1.8, gain: 0.05, attack: 0.003, partials: [[1, 1], [2, 0.35], [3, 0.12], [4, 0.05]], filter: 4000 });
      }
    } else if (kind === 'sax') {
      // Sassofono: frase blues con attacchi "dal basso", vibrato e fiato
      const line = [[67, 1], [70, 0.5], [72, 1.5], [70, 0.5], [67, 1], [65, 1], [63, 2], [0, 0.5], [60, 0.5], [63, 0.5], [65, 0.5], [66, 1], [67, 2], [70, 1], [67, 2.5]];
      phrase(line, 0.3, (f, t, d) => {
        this.sustain(out, { type: 'sawtooth', freq: f, start: t, dur: d - 0.04, gain: 0.05, attack: 0.05, release: 0.1, filter: 2200, q: 2.2, vibrato: d > 0.5 ? 18 : 0, scoop: 1, partials: [[1, 1], [2, 0.25]] });
        this.burst({ start: t, dur: Math.min(0.25, d), gain: 0.012, type: 'bandpass', freq: 2600, q: 1.1, dest: out });
      });
    } else if (kind === 'trumpet') {
      // Tromba: fanfara squillante
      const line = [[67, 0.5], [72, 0.5], [76, 0.5], [79, 1.5], [76, 0.5], [79, 2], [77, 0.5], [76, 0.5], [74, 1], [72, 1], [74, 0.5], [76, 0.5], [72, 2], [0, 1]];
      phrase(line, 0.26, (f, t, d) => {
        this.sustain(out, { type: 'sawtooth', freq: f, start: t, dur: d - 0.05, gain: 0.045, attack: 0.025, release: 0.08, filter: 3800, q: 1.2, vibrato: d > 0.4 ? 8 : 0, scoop: 0.6, partials: [[1, 1], [2, 0.2]] });
      });
    } else if (kind === 'flute') {
      const line = [79, 81, 83, 84, 83, 81, 79, 76, 77, 79, 81, 79];
      const step = 0.62;
      for (let i = 0; i * step < end; i++) {
        this.note(out, { type: 'sine', freq: midi(line[i % line.length]), start: i * step, dur: step + 0.1, gain: 0.08, attack: 0.07, vibrato: 10, partials: [[1, 1], [2, 0.12]] });
        this.burst({ start: i * step, dur: step * 0.8, gain: 0.012, type: 'bandpass', freq: 2400, q: 1.2, dest: out });
      }
    } else if (kind === 'accordion') {
      // Fisarmonica: valzer in La minore, ance in "musette" (leggermente stonate fra loro), basso e accordi
      const beat = 0.32;
      const chords = [[57, 60, 64], [52, 56, 59], [57, 60, 64], [50, 53, 57], [52, 56, 59], [57, 60, 64], [50, 53, 57], [52, 56, 59]];
      const line = [76, 77, 76, 72, 74, 76, 77, 79, 77, 76, 74, 72, 71, 72, 74, 69];
      const reed = [[1, 1], [1.006, 0.75], [0.5, 0.2]];
      for (let m = 0; m * beat * 3 < end - 0.2; m++) {
        const t = m * beat * 3;
        const ch = chords[m % chords.length];
        this.sustain(out, { type: 'square', freq: midi(line[(m * 2) % line.length]), start: t, dur: beat * 2 - 0.05, gain: 0.022, attack: 0.02, release: 0.06, filter: 2800, partials: reed });
        this.sustain(out, { type: 'square', freq: midi(line[(m * 2 + 1) % line.length]), start: t + beat * 2, dur: beat - 0.05, gain: 0.022, attack: 0.02, release: 0.06, filter: 2800, partials: reed });
        this.sustain(out, { type: 'square', freq: midi(ch[0] - 24), start: t, dur: beat * 0.8, gain: 0.03, attack: 0.01, release: 0.05, filter: 900, partials: [[1, 1], [2, 0.5]] });
        for (const b of [1, 2]) for (const n of ch) this.sustain(out, { type: 'square', freq: midi(n - 12), start: t + b * beat, dur: beat * 0.55, gain: 0.009, attack: 0.01, release: 0.04, filter: 1600 });
      }
    } else if (kind === 'drums') {
      // Batteria: cassa, rullante e charleston a 110 bpm con un rullo finale
      const step = 60 / 110 / 2;
      for (let i = 0; i * step < seconds - 0.2; i++) {
        const t = i * step;
        if (i % 4 === 0) { this.note(out, { type: 'sine', freq: 150, start: t, dur: 0.25, gain: 0.3, attack: 0.002 }); }
        if (i % 4 === 2) { this.burst({ start: t, dur: 0.18, gain: 0.14, type: 'bandpass', freq: 1800, q: 0.7, dest: out }); this.note(out, { type: 'triangle', freq: 190, start: t, dur: 0.12, gain: 0.08, attack: 0.002 }); }
        this.burst({ start: t, dur: 0.05, gain: 0.04, type: 'highpass', freq: 7000, dest: out });
        if (i % 16 === 15) for (let k = 0; k < 4; k++) this.burst({ start: t + k * step / 4, dur: 0.08, gain: 0.08, type: 'bandpass', freq: 1500 + k * 120, q: 0.8, dest: out });
      }
    } else {
      // Pianoforte a coda: melodia con accordi nei bassi
      const step = 0.3;
      for (let i = 0; i * step < end - 0.1; i++) {
        const ch = prog[Math.floor(i / 8) % 4];
        this.note(out, { type: 'triangle', freq: midi(mel[i % mel.length]), start: i * step, dur: 1.1, gain: 0.09, attack: 0.005, partials: [[1, 1], [2, 0.3], [3, 0.12]], filter: 3500 });
        if (i % 4 === 0) for (const n of ch) this.note(out, { type: 'sine', freq: midi(n - 12), start: i * step, dur: 1.6, gain: 0.05, attack: 0.005, partials: [[1, 1], [2, 0.25]] });
      }
    }
  }

  /** Fiamme dell'Inferno: crepitio continuo, rombo cupo e lamenti lontani (interrompibile con stopInstrument). */
  hellFire(seconds = 30) {
    if (!this.ready) return;
    const out = this.instrumentBus();
    for (let t = 0; t < seconds; t += 0.11) {
      this.burst({ start: t + Math.random() * 0.1, dur: 0.04 + Math.random() * 0.08, gain: 0.03 + Math.random() * 0.06, type: 'bandpass', freq: 700 + Math.random() * 2600, q: 1.5, dest: out });
    }
    for (let t = 0; t < seconds; t += 2) {
      this.burst({ start: t, dur: 2.6, gain: 0.16, type: 'lowpass', freq: 160, brown: true, attack: 0.6, dest: out });
      this.note(out, { type: 'sawtooth', freq: 41 + Math.random() * 6, start: t, dur: 2.4, gain: 0.05, attack: 0.5, filter: 180 });
    }
    for (let t = 3; t < seconds; t += 4 + Math.random() * 3) {
      this.note(out, { type: 'triangle', freq: 220 + Math.random() * 60, start: t, dur: 1.6, gain: 0.025, attack: 0.3, vibrato: 40, filter: 900 });
    }
  }

  /** Valzer per la lezione di danza (3/4, pianoforte e archi). */
  danceMusic(seconds = 15) {
    if (!this.ready) return;
    const out = this.instrumentBus();
    const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
    const beat = 0.31;
    const prog = [[57, 60, 64], [52, 56, 59], [57, 60, 64], [50, 53, 57], [52, 56, 59], [57, 60, 64], [50, 53, 57], [52, 56, 59]];
    const mel = [76, 77, 76, 72, 74, 76, 77, 79, 77, 76, 74, 72, 71, 72, 74, 69];
    for (let m = 0; m * beat * 3 < seconds - 0.2; m++) {
      const ch = prog[m % prog.length];
      const t = m * beat * 3;
      this.note(out, { type: 'sine', freq: midi(ch[0] - 12), start: t, dur: 0.9, gain: 0.12, attack: 0.005, partials: [[1, 1], [2, 0.3]] });
      for (const b of [1, 2]) for (const n of ch) this.note(out, { type: 'triangle', freq: midi(n), start: t + b * beat, dur: 0.28, gain: 0.03, attack: 0.005 });
      this.note(out, { type: 'sawtooth', freq: midi(mel[m % mel.length]), start: t, dur: beat * 3, gain: 0.04, attack: 0.12, filter: 2400, vibrato: 14 });
    }
  }

  /* ---------- Treni, stazione e aereo ---------- */
  /** Nota tenuta (attacco, sostegno, rilascio) verso una destinazione: trombe dei treni e avvisi. */
  held(dest, { type = 'sine', freq, start = 0, dur = 1, gain = 0.1, attack = 0.04, release = 0.15, filter = 0 }) {
    const c = this.ctx;
    const t0 = this.t + start;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    g.gain.setValueAtTime(gain, t0 + Math.max(attack, dur - release));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node = o.connect(g);
    if (filter) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filter; node = node.connect(f); }
    node.connect(dest);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  /** Uscita temporanea con volume e riverbero propri: si scollega da sola dopo `seconds`. */
  tempBus(level = 1, reverb = 0.3, seconds = 4) {
    const c = this.ctx;
    const g = c.createGain();
    g.gain.value = level;
    g.connect(this.sfxBus);
    let s = null;
    if (reverb) { s = c.createGain(); s.gain.value = reverb; g.connect(s).connect(this.reverbSend); }
    setTimeout(() => { try { g.disconnect(); if (s) s.disconnect(); } catch (e) { /* già scollegato */ } }, seconds * 1000);
    return g;
  }

  /**
   * Rotolamento su rotaia (loop): rombo cupo, soffio dell'aria e il «tu-tum» dei giunti, due colpi per periodo
   * (carrello anteriore e posteriore) sempre più fitti con la velocità (m/s).
   */
  railLoop(name, level, speed, { lp = 260, max = 0.5, metal = 700, hissMax = 0.3 } = {}) {
    this.setLoopLevel(name, level, () => {
      const c = this.ctx;
      const g = c.createGain();
      const rumble = c.createBufferSource(); rumble.buffer = this.brownBuf; rumble.loop = true;
      const rf = c.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = lp;
      rumble.connect(rf).connect(g);
      const hiss = c.createBufferSource(); hiss.buffer = this.noiseBuf; hiss.loop = true;
      const hf = c.createBiquadFilter(); hf.type = 'bandpass'; hf.frequency.value = 1800; hf.Q.value = 0.5;
      const hg = c.createGain(); hg.gain.value = 0;
      hiss.connect(hf).connect(hg).connect(g);
      const saw = c.createOscillator(); saw.type = 'sawtooth'; saw.frequency.value = 1;
      const shaper = c.createWaveShaper();
      const n = 512, curve = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = (i / (n - 1)) * 2 - 1;
        curve[i] = Math.exp(-(((x - 0.82) / 0.06) ** 2)) + 0.8 * Math.exp(-(((x - 0.42) / 0.06) ** 2));
      }
      shaper.curve = curve;
      const clack = c.createGain(); clack.gain.value = 0;
      saw.connect(shaper).connect(clack.gain);
      const tick = c.createBufferSource(); tick.buffer = this.brownBuf; tick.loop = true;
      const tf = c.createBiquadFilter(); tf.type = 'bandpass'; tf.frequency.value = metal; tf.Q.value = 1.4;
      const tg = c.createGain(); tg.gain.value = 2.2;
      tick.connect(tf).connect(tg).connect(clack).connect(g);
      rumble.start(); hiss.start(); tick.start(); saw.start();
      return { nodes: [rumble, hiss, tick, saw], gain: g, max, saw, hiss: hg, hissMax };
    });
    const l = this.loops[name];
    if (l && l.saw) {
      l.saw.frequency.setTargetAtTime(Math.min(7, Math.max(0.25, speed / 24)), this.t, 0.4);
      l.hiss.gain.setTargetAtTime(Math.min(l.hissMax, speed / 120), this.t, 0.4);
    }
  }

  /** Motori a reazione in pista: livello 0..1 secondo spinta e distanza, spinta 0..1 per il timbro. Ogni fotogramma. */
  jetNoise(level, thrust = 0) {
    this.setLoopLevel('jet', level, () => {
      const c = this.ctx, g = c.createGain();
      const low = c.createBufferSource(); low.buffer = this.brownBuf; low.loop = true;
      const lf = c.createBiquadFilter(); lf.type = 'lowpass'; lf.frequency.value = 420;
      const lg = c.createGain(); lg.gain.value = 1.5;
      low.connect(lf).connect(lg).connect(g);
      const roar = c.createBufferSource(); roar.buffer = this.noiseBuf; roar.loop = true;
      const rf = c.createBiquadFilter(); rf.type = 'bandpass'; rf.frequency.value = 900; rf.Q.value = 0.4;
      const rg = c.createGain(); rg.gain.value = 0.2;
      roar.connect(rf).connect(rg).connect(g);
      // Fischio della ventola: due sinusoidi quasi all'unisono
      const wg = c.createGain(); wg.gain.value = 0.012;
      const w1 = c.createOscillator(); w1.type = 'sine'; w1.frequency.value = 1500;
      const w2 = c.createOscillator(); w2.type = 'triangle'; w2.frequency.value = 1512;
      w1.connect(wg); w2.connect(wg); wg.connect(g);
      low.start(); roar.start(); w1.start(); w2.start();
      return { nodes: [low, roar, w1, w2], gain: g, max: 0.62, jet: { lf, rf, rg, w1, w2, wg } };
    }, 0.25);
    const l = this.loops && this.loops.jet;
    if (l && l.jet && level > 0.001) {
      const j = l.jet, t = this.t, k = Math.max(0, Math.min(1, thrust));
      j.lf.frequency.setTargetAtTime(260 + k * 900, t, 0.3);
      j.rf.frequency.setTargetAtTime(600 + k * 1300, t, 0.3);
      j.rg.gain.setTargetAtTime(0.06 + k * 0.42, t, 0.3);
      j.w1.frequency.setTargetAtTime(1250 + k * 1500, t, 0.4);
      j.w2.frequency.setTargetAtTime(1262 + k * 1514, t, 0.4);
      j.wg.gain.setTargetAtTime(0.02 * (1 - k * 0.6), t, 0.3);
    }
  }

  /** Porta automatica a vetri che scorre. */
  doorSlide(gain = 0.5) {
    this.burst({ dur: 0.55, gain: 0.05 * gain, type: 'bandpass', freq: 900, freqEnd: 1500, q: 0.7, attack: 0.12 });
    this.tone({ type: 'sine', freq: 190, freqEnd: 240, dur: 0.5, gain: 0.018 * gain, attack: 0.1 });
    this.burst({ start: 0.5, dur: 0.06, gain: 0.07 * gain, type: 'lowpass', freq: 500 });
  }

  /** Treno che passa vicino (stazione): da chiamare ogni fotogramma con livello 0..1 e velocità in m/s. */
  trainRumble(level, speed = 0) { this.railLoop('train', level, speed, { lp: 300, max: 0.55, metal: 900, hissMax: 0.35 }); }

  /** Dentro la carrozza: rotolamento attutito e giunti più cupi. */
  trainCabin(level, speed = 0) { this.railLoop('trainCabin', level, speed, { lp: 170, max: 0.34, metal: 420, hissMax: 0.12 }); }

  /** Tromba del treno: due bicordi (alto e basso), come i segnali dei treni europei. level 0..1 (distanza). */
  trainHorn(level = 1) {
    if (!this.ready || level <= 0.02) return;
    const out = this.tempBus(Math.min(1, level), 0.5, 4);
    for (const [f, s, d] of [[349, 0, 0.8], [440, 0, 0.8], [294, 0.9, 1.3], [370, 0.9, 1.3]]) {
      this.held(out, { type: 'sawtooth', freq: f, start: s, dur: d, gain: 0.05, attack: 0.06, release: 0.2, filter: 1500 });
      this.held(out, { type: 'square', freq: f * 1.003, start: s, dur: d, gain: 0.018, attack: 0.06, release: 0.2, filter: 900 });
    }
  }

  /** Frenata del treno in arrivo: stridio metallico dei ceppi e soffio finale dell'aria compressa. */
  trainBrake(level = 1) {
    if (!this.ready || level <= 0.02) return;
    const out = this.tempBus(Math.min(1, level), 0.4, 7);
    this.held(out, { type: 'sine', freq: 2950, start: 0.3, dur: 3.2, gain: 0.02, attack: 0.8, release: 1.2 });
    this.held(out, { type: 'sine', freq: 3720, start: 1.1, dur: 2.4, gain: 0.012, attack: 0.6, release: 1.0 });
    this.burst({ dur: 4.2, gain: 0.05, type: 'bandpass', freq: 1900, q: 4, attack: 1.2, dest: out });
    this.burst({ start: 4.4, dur: 1.4, gain: 0.12, type: 'highpass', freq: 2500, freqEnd: 900, attack: 0.05, dest: out });
  }

  /** Porte del treno: segnale acustico di chiusura, soffio pneumatico e battuta delle ante. */
  trainDoors() {
    if (!this.ready) return;
    const out = this.tempBus(0.9, 0.3, 4);
    for (let i = 0; i < 4; i++) this.held(out, { type: 'square', freq: 1046, start: i * 0.32, dur: 0.18, gain: 0.03, attack: 0.005, release: 0.03, filter: 2500 });
    this.burst({ start: 1.3, dur: 0.6, gain: 0.12, type: 'highpass', freq: 1800, freqEnd: 600, dest: out });
    this.burst({ start: 1.75, dur: 0.18, gain: 0.2, type: 'lowpass', freq: 400, brown: true, dest: out });
  }

  /** Gong degli annunci di stazione (tre note ascendenti con riverbero). */
  stationChime() {
    if (!this.ready) return;
    const out = this.tempBus(0.8, 0.6, 5);
    [523, 659, 784].forEach((f, i) => {
      this.note(out, { type: 'sine', freq: f, start: i * 0.38, dur: 1.6, gain: 0.12, attack: 0.005, partials: [[1, 1], [2.01, 0.25], [3, 0.08]] });
    });
  }

  /** Annuncio dell'aeroporto: quattro note chiare con l'eco della sala. */
  airportChime() {
    if (!this.ready) return;
    const out = this.tempBus(0.8, 0.75, 5);
    [659, 831, 988, 1319].forEach((f, i) => {
      this.note(out, { type: 'sine', freq: f, start: i * 0.27, dur: 1.5, gain: 0.085, attack: 0.006, partials: [[1, 1], [2, 0.2], [3.01, 0.06]] });
    });
  }

  /** Ruote che toccano la pista: due stridii brevi e il colpo del carrello. */
  touchdown() {
    [0, 0.09].forEach((s) => {
      this.burst({ start: s, dur: 0.28, gain: 0.14, type: 'bandpass', freq: 1900, freqEnd: 900, q: 3 });
      this.tone({ type: 'sawtooth', freq: 860, freqEnd: 420, start: s, dur: 0.22, gain: 0.035 });
    });
    this.burst({ start: 0.05, dur: 0.5, gain: 0.5, type: 'lowpass', freq: 140, freqEnd: 50, brown: true });
  }

  /** Lettore di documenti o carta d'imbarco: ok = due note, altrimenti un suono basso. */
  scanBeep(ok = true) {
    if (ok) { this.tone({ type: 'sine', freq: 1320, dur: 0.09, gain: 0.09 }); this.tone({ type: 'sine', freq: 1760, start: 0.1, dur: 0.16, gain: 0.09 }); } else this.tone({ type: 'square', freq: 220, dur: 0.32, gain: 0.05 });
  }

  /** Cabina dell'aereo in volo (loop): soffio dell'aria, rombo dei motori e ronzio elettrico. */
  planeCabin(level) {
    this.setLoopLevel('planeCabin', level, () => {
      const c = this.ctx;
      const g = c.createGain();
      const src = c.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 520; f.Q.value = 0.4;
      src.connect(f).connect(g);
      const low = c.createBufferSource(); low.buffer = this.brownBuf; low.loop = true;
      const lf = c.createBiquadFilter(); lf.type = 'lowpass'; lf.frequency.value = 120;
      low.connect(lf).connect(g);
      const hum = c.createOscillator(); hum.type = 'sine'; hum.frequency.value = 112;
      const hg = c.createGain(); hg.gain.value = 0.05;
      hum.connect(hg).connect(g);
      src.start(); low.start(); hum.start();
      return { nodes: [src, low, hum], gain: g, max: 0.32 };
    });
  }

  /** «Ding-dong» degli avvisi di bordo (aereo e treno). */
  cabinDing() {
    if (!this.ready) return;
    const out = this.tempBus(0.8, 0.3, 3);
    this.note(out, { type: 'sine', freq: 1175, start: 0, dur: 1.1, gain: 0.1, partials: [[1, 1], [2, 0.15]] });
    this.note(out, { type: 'sine', freq: 880, start: 0.42, dur: 1.4, gain: 0.1, partials: [[1, 1], [2, 0.15]] });
  }

  /** Erogatore di benzina in funzione: ronzio della pompa e gorgoglio nel serbatoio (livello 0..1, ogni fotogramma). */
  fuelPump(level) {
    this.setLoopLevel('fuelPump', level, () => {
      const c = this.ctx;
      const g = c.createGain();
      const hum = c.createOscillator(); hum.type = 'sawtooth'; hum.frequency.value = 96;
      const hf = c.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 380;
      const hg = c.createGain(); hg.gain.value = 0.35;
      hum.connect(hf).connect(hg).connect(g);
      const flow = c.createBufferSource(); flow.buffer = this.noiseBuf; flow.loop = true;
      const ff = c.createBiquadFilter(); ff.type = 'bandpass'; ff.frequency.value = 900; ff.Q.value = 1.2;
      const lfo = c.createOscillator(); lfo.frequency.value = 6.5;
      const lfoG = c.createGain(); lfoG.gain.value = 320;
      lfo.connect(lfoG).connect(ff.frequency);
      const fg = c.createGain(); fg.gain.value = 0.9;
      flow.connect(ff).connect(fg).connect(g);
      hum.start(); flow.start(); lfo.start();
      return { nodes: [hum, flow, lfo], gain: g, max: 0.16 };
    });
  }

  /** Pistola dell'erogatore: aggancio/sgancio e (strong) scatto del pieno. */
  nozzleClick(strong = false) {
    this.burst({ dur: 0.03, gain: strong ? 0.2 : 0.12, type: 'highpass', freq: 2600 });
    this.tone({ type: 'square', freq: strong ? 240 : 320, freqEnd: 140, dur: 0.05, gain: 0.05 });
  }

  /** Benzina versata dalla tanica nel serbatoio. */
  pour(seconds = 1.4) {
    this.burst({ dur: seconds, gain: 0.12, type: 'bandpass', freq: 750, freqEnd: 1100, q: 1.4, attack: 0.08 });
  }

  /** Obliteratrice del capotreno: clic secco e colpo della pinza. */
  ticketPunch() {
    this.burst({ dur: 0.035, gain: 0.16, type: 'highpass', freq: 3000 });
    this.tone({ type: 'square', freq: 180, freqEnd: 90, dur: 0.06, gain: 0.06 });
    this.burst({ start: 0.12, dur: 0.03, gain: 0.08, type: 'bandpass', freq: 2200, q: 2 });
  }

  /** Relè delle frecce: «tic» quando si accendono, «tac» più cupo quando si spengono. */
  indicatorTick(on) {
    if (!this.ready) return;
    this.burst({ dur: 0.012, gain: on ? 0.09 : 0.06, type: 'bandpass', freq: on ? 2600 : 1700, q: 3 });
    this.tone({ type: 'square', freq: on ? 1250 : 880, dur: 0.012, gain: 0.025 });
  }

  /** Birillo di plastica urtato all'esame di guida: colpo sordo e rotolamento. */
  coneHit() {
    if (!this.ready) return;
    this.burst({ dur: 0.08, gain: 0.22, type: 'lowpass', freq: 900, q: 1.1 });
    this.tone({ type: 'triangle', freq: 320, freqEnd: 180, dur: 0.12, gain: 0.08 });
    for (let i = 1; i < 4; i++) this.burst({ start: 0.12 + i * 0.09, dur: 0.04, gain: 0.07 / i, type: 'bandpass', freq: 700, q: 2 });
  }

  /** Verricello del carro attrezzi (livello 0..1): motore elettrico e cavo d'acciaio che scorre. */
  winch(level) {
    this.setLoopLevel('winch', level, () => {
      const c = this.ctx;
      const g = c.createGain();
      const mot = c.createOscillator(); mot.type = 'sawtooth'; mot.frequency.value = 92;
      const mf = c.createBiquadFilter(); mf.type = 'lowpass'; mf.frequency.value = 420;
      const mg = c.createGain(); mg.gain.value = 0.45;
      mot.connect(mf).connect(mg).connect(g);
      const cable = c.createBufferSource(); cable.buffer = this.noiseBuf; cable.loop = true;
      const cf = c.createBiquadFilter(); cf.type = 'bandpass'; cf.frequency.value = 1800; cf.Q.value = 2.2;
      const cg = c.createGain(); cg.gain.value = 0.25;
      cable.connect(cf).connect(cg).connect(g);
      mot.start(); cable.start();
      return { nodes: [mot, cable], gain: g, max: 0.14 };
    });
  }

  /** Lampeggiante arancione del carro attrezzi o del posto di blocco: nessun suono, solo il bip di retromarcia. */
  reverseBeep() {
    if (!this.ready) return;
    this.tone({ type: 'square', freq: 1050, dur: 0.18, gain: 0.035 });
  }

  /** Timbro sui documenti (reception dei concessionari, Motorizzazione): fruscio di carta e colpo secco sul banco. */
  stamp() {
    if (!this.ready) return;
    this.burst({ dur: 0.18, gain: 0.06, type: 'bandpass', freq: 3200, q: 0.8, attack: 0.04 });
    this.burst({ start: 0.24, dur: 0.05, gain: 0.3, type: 'lowpass', freq: 520, q: 1 });
    this.tone({ type: 'sine', freq: 140, freqEnd: 70, start: 0.24, dur: 0.1, gain: 0.16 });
  }

  /** «Ding» dell'ascensore all'arrivo al piano. */
  liftDing() {
    if (!this.ready) return;
    const out = this.tempBus(0.8, 0.35, 3);
    this.note(out, { type: 'sine', freq: 1319, start: 0, dur: 1.3, gain: 0.09, partials: [[1, 1], [2.76, 0.12], [5.4, 0.05]] });
  }

  /** Porte automatiche dell'ascensore: scorrimento sul binario e piccolo colpo di fine corsa. */
  liftDoor() {
    this.burst({ dur: 0.9, gain: 0.05, type: 'bandpass', freq: 520, freqEnd: 760, q: 1.6, attack: 0.12 });
    this.tone({ type: 'sine', freq: 70, freqEnd: 52, start: 0.95, dur: 0.12, gain: 0.08 });
  }

  /** Ronzio del motore dell'ascensore e fruscio dell'aria nel vano (livello 0..1). */
  liftHum(level) {
    this.setLoopLevel('liftHum', level, () => {
      const c = this.ctx;
      const g = c.createGain();
      const hum = c.createOscillator(); hum.type = 'sawtooth'; hum.frequency.value = 58;
      const hf = c.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 240;
      const hg = c.createGain(); hg.gain.value = 0.5;
      hum.connect(hf).connect(hg).connect(g);
      const air = c.createBufferSource(); air.buffer = this.noiseBuf; air.loop = true;
      const af = c.createBiquadFilter(); af.type = 'bandpass'; af.frequency.value = 420; af.Q.value = 0.7;
      const ag = c.createGain(); ag.gain.value = 0.35;
      air.connect(af).connect(ag).connect(g);
      hum.start(); air.start();
      return { nodes: [hum, air], gain: g, max: 0.12 };
    });
  }

  /** Tre colpi di nocche su una porta di legno. */
  knock() {
    for (let i = 0; i < 3; i++) {
      this.burst({ start: i * 0.2, dur: 0.07, gain: 0.3, type: 'lowpass', freq: 420, q: 1.2 });
      this.tone({ type: 'sine', freq: 150, freqEnd: 95, start: i * 0.2, dur: 0.08, gain: 0.16 });
    }
  }

  /** Chiave che gira nella serratura e scatto del chiavistello. */
  keyTurn() {
    this.burst({ dur: 0.04, gain: 0.12, type: 'highpass', freq: 3200 });
    this.burst({ start: 0.1, dur: 0.05, gain: 0.1, type: 'highpass', freq: 2600 });
    this.burst({ start: 0.24, dur: 0.08, gain: 0.16, type: 'bandpass', freq: 1500, q: 2.5 });
    this.tone({ type: 'square', freq: 210, freqEnd: 120, start: 0.24, dur: 0.06, gain: 0.05 });
  }

  /** Valigia appoggiata sulla cappelliera (o ripresa): tonfo smorzato e scatto della maniglia. */
  luggage() {
    this.burst({ dur: 0.12, gain: 0.26, type: 'lowpass', freq: 380, q: 0.9 });
    this.tone({ type: 'sine', freq: 120, freqEnd: 70, dur: 0.12, gain: 0.14 });
    this.burst({ start: 0.16, dur: 0.03, gain: 0.08, type: 'highpass', freq: 2800 });
  }

  /** Ingresso in galleria: onda di pressione e rombo che si chiude. */
  tunnelWhoosh() {
    this.burst({ dur: 1.6, gain: 0.22, type: 'lowpass', freq: 1400, freqEnd: 180, attack: 0.15, brown: true });
    this.tone({ type: 'sine', freq: 52, freqEnd: 34, dur: 0.9, gain: 0.18 });
  }

  stopMusic() {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = null;
    this.musicMode = null;
    if (this.musicGain) {
      const g = this.musicGain;
      g.gain.setTargetAtTime(0.0001, this.t, 0.6);
      setTimeout(() => { try { g.disconnect(); } catch (e) { /* già scollegato */ } }, 4000);
      this.musicGain = null;
    }
  }
}

/**
 * Stazioni radio: ogni stazione suona in loop un brano procedurale (batteria, basso, accordi, melodia).
 * play() viene chiamata a ogni sedicesimo con il tempo di attacco t e la posizione s (0-15) nella battuta.
 */
export const RADIO_STATIONS = [
  {
    name: 'Paradise FM · Pop', bpm: 112,
    prog: [[60, 64, 67], [67, 71, 74], [57, 60, 64], [65, 69, 72]],
    play({ t, s, chord, midi, osc, kick, snare, hat, step }) {
      if (s % 4 === 0) kick(t);
      if (s === 4 || s === 12) snare(t);
      if (s % 2 === 0) hat(t, s === 14);
      if (s % 4 === 0 || s === 10) osc('triangle', midi(chord[0] - 24), t, step * 3.5, 0.16, 0.01);
      if (s === 0 || s === 8) for (const nn of chord) { osc('sawtooth', midi(nn), t, step * 7, 0.018, 0.03); osc('sawtooth', midi(nn), t, step * 7, 0.014, 0.03, undefined, 9); }
      const mel = [0, 2, 1, 2, 0, 1, 2, 1];
      if (s % 2 === 0 && Math.random() < 0.7) osc('square', midi(chord[mel[s / 2]] + 12), t, step * 1.6, 0.025);
    },
  },
  {
    name: 'Jazz Notturno', bpm: 96, swing: true,
    prog: [[62, 65, 69, 72], [67, 71, 74, 77], [60, 64, 67, 71], [57, 61, 64, 67]],
    play({ t, s, chord, midi, osc, kick, hat, noise, step }) {
      if (s % 4 === 0) osc('sine', midi(chord[(s / 4) % chord.length] - 24), t, step * 3.6, 0.2, 0.01);
      if (s % 4 === 0 || s % 4 === 3) noise(t, 0.25, 0.03, 'highpass', 6000);
      if (s === 0) kick(t);
      if (s === 2 || s === 10) for (const nn of chord) { osc('sine', midi(nn), t, step * 5, 0.03, 0.01); osc('triangle', midi(nn + 12), t, step * 2, 0.008, 0.005); }
      if (s % 2 === 1 && Math.random() < 0.45) osc('triangle', midi(chord[Math.floor(Math.random() * 4)] + 12), t, step * 1.8, 0.04, 0.01);
      if (s === 8 && Math.random() < 0.5) hat(t, true);
    },
  },
  {
    name: 'Lo-Fi Strada', bpm: 78, lofi: true,
    prog: [[57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65], [52, 55, 59, 62]],
    play({ t, s, chord, midi, osc, kick, snare, hat, noise, step }) {
      if (s === 0 || s === 7 || s === 10) kick(t);
      if (s === 4 || s === 12) snare(t, 0.7);
      if (s % 2 === 0) hat(t);
      if (s % 4 === 0) noise(t, step * 4, 0.006, 'bandpass', 3000); // fruscio del vinile
      if (s === 0) for (const nn of chord) osc('triangle', midi(nn), t, step * 15, 0.03, 0.08);
      if (s % 8 === 0) osc('sine', midi(chord[0] - 24), t, step * 7, 0.18, 0.02);
      if (s === 6 || s === 14) osc('sine', midi(chord[2] + 12), t, step * 3, 0.03, 0.02);
    },
  },
  {
    name: 'Rock Corsia', bpm: 138,
    prog: [[52, 59, 64], [55, 62, 67], [57, 64, 69], [50, 57, 62]],
    play({ t, s, chord, midi, osc, kick, snare, hat, step }) {
      if (s === 0 || s === 6 || s === 8 || s === 11) kick(t);
      if (s === 4 || s === 12) snare(t, 1.3);
      if (s % 2 === 0) hat(t, s === 6);
      if (s % 2 === 0) for (const nn of chord.slice(0, 2)) { osc('sawtooth', midi(nn - 12), t, step * 1.8, 0.035, 0.004); osc('square', midi(nn - 12), t, step * 1.8, 0.02, 0.004, undefined, 12); }
      if (s % 2 === 0) osc('triangle', midi(chord[0] - 24), t, step * 1.8, 0.14);
      if (s === 14 && Math.random() < 0.5) osc('sawtooth', midi(chord[2] + 12), t, step * 4, 0.03, 0.01);
    },
  },
];

export const audio = new AudioEngine();

/** Aggiunge suoni di hover/click a tutti i pulsanti dentro root. */
export function bindUiSounds(root) {
  if (!root || root.__uiSounds) return;
  root.__uiSounds = true;
  root.addEventListener('pointerover', (e) => {
    const b = e.target.closest('button');
    if (b && !b.disabled && !b.contains(e.relatedTarget)) audio.hover();
  });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b && !b.disabled) audio.click();
  });
}
