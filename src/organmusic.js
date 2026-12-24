// Suono e brani dell'organo a canne: solo sintesi (Web Audio) e solo musica di pubblico dominio.
// - ORGAN_PIECES: brani scritti in note («Do4 per un tempo» = C4/1, accordi con +, pause con -, t = terzina), con le voci di
//   mano destra ('r', seconda tastiera), mano sinistra ('l', prima tastiera) e pedale ('p').
// - OrganSynth: ogni registro è una serie di armonici sommata in una PeriodicWave (16', 8', 4', 2', ripieno, ance), con
//   attacco del vento, voce umana calante, tremolo e il riverbero lungo della navata.
import { audio } from './audio.js';

/* =====================================================================
   Brani
   ===================================================================== */
const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = (s) => { const m = /^([A-G])([#b]?)(\d)$/.exec(s); return (Number(m[3]) + 1) * 12 + STEP[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0); };
/** Voce scritta in testo → eventi [inizio, durata, nota MIDI, mano]. */
function voice(hand, text, t0 = 0) {
  const out = [];
  let t = t0;
  for (const tok of text.trim().split(/\s+/)) {
    const [n, d] = tok.split('/'), q = d === 't' ? 1 / 3 : Number(d);
    if (n !== '-') for (const p of n.split('+')) out.push([t, q, midi(p), hand]);
    t += q;
  }
  out.end = t;
  return out;
}
/** Ripete una o più voci k volte. */
const repeat = (k, list) => { const len = Math.max(...list.map((v) => v.end)); return Array.from({ length: k }, (_, i) => list.flat().map(([t, d, n, h]) => [t + i * len, d, n, h])).flat(); };

/** Accordo spezzato del Preludio in do: cinque note per battuta, due volte l'arpeggio. */
const arpeggio = (bars) => bars.flatMap((b, i) => { const n = b.split(' ').map(midi), out = []; for (const h of [0, 2]) { const t = i * 4 + h; out.push([t, 1.9, n[0], 'l'], [t + 0.25, 1.65, n[1], 'l']); [2, 3, 4, 2, 3, 4].forEach((k, j) => out.push([t + 0.5 + j * 0.25, 0.24, n[k], 'r'])); } return out; });

const joy = 'F#4/1 F#4/1 G4/1 A4/1 A4/1 G4/1 F#4/1 E4/1 D4/1 D4/1 E4/1 F#4/1', joyL = 'D3+F#3+A3/4 C#3+E3+A3/4 D3+F#3+A3/2 E3+G3+B3/2', joyP = 'D3/2 D2/2 A2/2 A2/2 B2/2 G2/2';

export const ORGAN_PIECES = [
  {
    id: 'toccata', title: 'Toccata e fuga in re minore', by: 'J. S. Bach', bpm: 60, stops: ['principale', 'ottava', 'quintadecima', 'ripieno', 'tromba', 'subbasso'],
    notes: [
      ...voice('r', 'A5/.09 G5/.09 A5/1.5 -/.5 G5/.11 F5/.11 E5/.11 D5/.11 C#5/.28 D5/1.3 -/.7 A4/.09 G4/.09 A4/1.4 -/.45 E4/.3 F4/.3 C#4/.3 D4/1.3 -/.7'),
      ...voice('l', 'A4/.09 G4/.09 A4/1.5 -/.5 G4/.11 F4/.11 E4/.11 D4/.11 C#4/.28 D4/1.3 -/.7 A3/.09 G3/.09 A3/1.4 -/.45 E3/.3 F3/.3 C#3/.3 D3/1.3 -/.7'),
      ...voice('r', 'A3/.09 G3/.09 A3/1.4 -/.4 G3/.11 F3/.11 E3/.11 D3/.11 C#3/.28 D3/1.3', 9.83), ...voice('l', 'A2/.09 G2/.09 A2/1.4 -/.4 G2/.11 F2/.11 E2/.11 D2/.11 C#2/.28 D2/1.3', 9.83),
      [14.4, 7.6, 38, 'p'], ...['C#3', 'E3', 'G3', 'A#3', 'C#4', 'E4'].map((n, i) => [15 + i * 0.17, 3.2 - i * 0.17, midi(n), i < 3 ? 'l' : 'r']), ...['D3', 'F#3', 'A3'].map((n) => [18.3, 3.6, midi(n), 'l']), ...['D4', 'F#4', 'A4'].map((n) => [18.3, 3.6, midi(n), 'r']),
      ...voice('r', 'A4/.2 G4/.2 A4/.2 F4/.2 A4/.2 E4/.2 A4/.2 D4/.2 A4/.2 C#4/.2 A4/.2 D4/.2 A4/.2 E4/.2 A4/.2 F4/.2 A4/.2 A3/.2 A4/.2 B3/.2 A4/.2 C#4/.2 A4/.2 D4/.2 A4/.2 C#4/.2 A4/.2 D4/.2 A4/.2 E4/.2 A4/.2 F4/.2', 23),
      ...voice('r', 'D4+G4+A#4/1.2 C#4+E4+A4/1.2 D4+F4+A4/3.4', 29.6), ...voice('l', 'G3+A#3/1.2 E3+A3/1.2 F3+A3/3.4', 29.6), ...voice('p', 'G2/1.2 A2/1.2 D2/3.4', 29.6),
    ],
  },
  {
    id: 'gesu', title: 'Gesù, gioia dei desideri', by: 'J. S. Bach', bpm: 66, stops: ['principale', 'flauto', 'subbasso'],
    notes: repeat(2, [
      voice('r', '-/t G4/t A4/t B4/t D5/t C5/t C5/t E5/t D5/t D5/t G5/t F#5/t G5/t D5/t B4/t G4/t A4/t B4/t C5/t D5/t E5/t D5/t C5/t B4/t A4/t B4/t G4/t F#4/t G4/t A4/t D4/t F#4/t A4/t C5/t B4/t A4/t B4/t G4/t A4/t B4/t D5/t C5/t C5/t E5/t D5/t D5/t G5/t F#5/t G5/t D5/t B4/t G4/t A4/t B4/t E4/t D5/t C5/t B4/t A4/t G4/t D4/t G4/t F#4/t G4/3'),
      voice('l', 'G3+B3/1 D3+G3+B3/1 E3+G3+C4/1 D3+G3+B3/1 E3+G3+B3/1 D3+G3+B3/1 E3+G3+C4/1 D3+G3+B3/1 E3+A3+C4/1 D3+F#3+A3/1 F#3+A3+D4/1 F#3+A3+C4/1 D3+G3+B3/1 D3+G3+B3/1 E3+G3+C4/1 D3+G3+B3/1 E3+G3+B3/1 D3+G3+B3/1 E3+G3+C4/1 D3+G3+B3/1 D3+F#3+C4/1 D3+G3+B3/3'),
      voice('p', 'G2/1 G2/1 C3/1 B2/1 E2/1 G2/1 C3/1 G2/1 A2/1 D3/1 D2/1 D2/1 G2/1 G2/1 C3/1 B2/1 E2/1 G2/1 C3/1 D3/1 D2/1 G2/3'),
    ]),
  },
  {
    id: 'canone', title: 'Canone in re maggiore', by: 'J. Pachelbel', bpm: 66, stops: ['principale', 'bordone', 'ottava', 'subbasso'],
    notes: [
      ...voice('r', 'F#5/2 E5/2 D5/2 C#5/2 B4/2 A4/2 B4/2 C#5/2 D5+F#5/2 C#5+E5/2 B4+D5/2 A4+C#5/2 G4+B4/2 F#4+A4/2 G4+B4/2 E4+C#5/2 D5/1 F#5/1 A5/1 G5/1 F#5/1 D5/1 F#5/1 E5/1 D5/1 B4/1 D5/1 A5/1 G5/1 B5/1 A5/1 G5/1 A5/.5 F#5/.25 G5/.25 A5/.5 F#5/.25 G5/.25 A5/.25 A4/.25 B4/.25 C#5/.25 D5/.25 E5/.25 F#5/.25 G5/.25 F#5/.5 D5/.25 E5/.25 F#5/.5 F#4/.25 G4/.25 A4/.25 B4/.25 A4/.25 G4/.25 A4/.25 F#4/.25 G4/.25 A4/.25 G4/.5 B4/.25 A4/.25 G4/.5 F#4/.25 E4/.25 F#4/.25 E4/.25 D4/.25 E4/.25 F#4/.25 G4/.25 A4/.25 B4/.25 G4/.5 B4/.25 A4/.25 B4/.5 C#5/.25 D5/.25 A4/.25 B4/.25 C#5/.25 D5/.25 E5/.25 F#5/.25 G5/.25 A5/.25 F#5+D5/4'),
      ...repeat(4, [voice('l', 'F#3+A3+D4/2 E3+A3+C#4/2 F#3+B3+D4/2 F#3+A3+C#4/2 G3+B3+D4/2 F#3+A3+D4/2 G3+B3+D4/2 E3+A3+C#4/2'), voice('p', 'D3/2 A2/2 B2/2 F#2/2 G2/2 D2/2 G2/2 A2/2')]), ...voice('l', 'F#3+A3+D4/4', 64), ...voice('p', 'D2/4', 64),
    ],
  },
  {
    id: 'preludio', title: 'Preludio in do maggiore', by: 'J. S. Bach', bpm: 69, stops: ['bordone', 'flauto'],
    notes: [...arpeggio(['C4 E4 G4 C5 E5', 'C4 D4 A4 D5 F5', 'B3 D4 G4 D5 F5', 'C4 E4 G4 C5 E5', 'C4 E4 A4 E5 A5', 'C4 D4 F#4 A4 D5', 'B3 D4 G4 D5 G5', 'B3 C4 E4 G4 C5', 'A3 C4 E4 G4 C5', 'D3 A3 D4 F#4 C5', 'G3 B3 D4 G4 B4', 'G3 A#3 E4 G4 C#5', 'F3 A3 D4 A4 D5', 'F3 G#3 D4 F4 B4', 'E3 G3 C4 G4 C5', 'E3 F3 A3 C4 F4', 'D3 F3 A3 C4 F4', 'G2 D3 G3 B3 F4']), ...['C3', 'E3', 'G3'].map((n) => [72, 4, midi(n), 'l']), ...['C4', 'E4'].map((n) => [72, 4, midi(n), 'r'])],
  },
  {
    id: 'gioia', title: 'Inno alla gioia', by: 'L. van Beethoven', bpm: 112, stops: ['principale', 'ottava', 'quintadecima', 'subbasso'],
    notes: [
      ...voice('r', `${joy} F#4/1.5 E4/.5 E4/2 ${joy} E4/1.5 D4/.5 D4/2 E4/1 E4/1 F#4/1 D4/1 E4/1 F#4/.5 G4/.5 F#4/1 D4/1 E4/1 F#4/.5 G4/.5 F#4/1 E4/1 D4/1 E4/1 A3/2 ${joy} E4/1.5 D4/.5 D4/4`),
      ...voice('l', `${joyL} D3+F#3+A3/1.5 C#3+E3+A3/2.5 ${joyL} C#3+E3+A3/1.5 D3+F#3+A3/2.5 C#3+E3+A3/2 D3+F#3+A3/2 C#3+E3+A3/2 D3+F#3+A3/2 C#3+E3+A3/2 D3+F#3+A3/1 C#3+E3+A#3/1 B2+D3+F#3/1 E3+G#3+B3/1 A2+E3+A3/2 ${joyL} C#3+E3+A3/1.5 D3+F#3+A3/4.5`),
      ...voice('p', `${joyP} D3/1.5 A2/2.5 ${joyP} A2/1.5 D2/2.5 A2/2 D3/2 A2/2 D3/2 A2/2 D3/1 F#2/1 B2/1 E2/1 A2/2 ${joyP} A2/1.5 D2/4.5`),
    ],
  },
  {
    id: 'notte', title: 'Astro del ciel', by: 'F. X. Gruber', bpm: 88, stops: ['bordone', 'flauto', 'voce', 'subbasso'],
    notes: [
      ...voice('r', 'G4/1.5 A4/.5 G4/1 E4/3 G4/1.5 A4/.5 G4/1 E4/3 D5/2 D5/1 B4/3 C5/2 C5/1 G4/3 A4/2 A4/1 C5/1.5 B4/.5 A4/1 G4/1.5 A4/.5 G4/1 E4/3 A4/2 A4/1 C5/1.5 B4/.5 A4/1 G4/1.5 A4/.5 G4/1 E4/3 D5/2 D5/1 F5/1.5 D5/.5 B4/1 C5/3 E5/3 C5/1.5 G4/.5 E4/1 G4/1.5 F4/.5 D4/1 C4/5'),
      ...voice('l', 'E3+G3+C4/6 E3+G3+C4/6 F3+G3+B3/6 E3+G3+C4/6 F3+A3+C4/6 E3+G3+C4/6 F3+A3+C4/6 E3+G3+C4/6 F3+G3+B3/6 E3+G3+C4/6 E3+G3+C4/3 F3+G3+B3/3 E3+G3/5'), ...voice('p', 'C3/6 C3/6 G2/6 C3/6 F2/6 C3/6 F2/6 C3/6 G2/6 C3/6 G2/3 G2/3 C2/5'),
    ],
  },
  {
    id: 'adeste', title: 'Adeste fideles', by: 'J. F. Wade', bpm: 108, stops: ['principale', 'ottava', 'quintadecima', 'ripieno', 'subbasso'],
    notes: [
      ...voice('r', 'G4/1 G4/2 D4/1 G4/1 A4/2 D4/2 B4/1 A4/1 B4/1 C5/1 B4/2 A4/1 G4/1 G4/2 F#4/1 E4/1 F#4/1 G4/1 A4/1 B4/1 F#4/2 E4/1.5 D4/.5 D4/3 -/1 D5/2 C5/1 B4/1 C5/2 B4/2 A4/1 B4/1 G4/1 A4/1 F#4/1.5 E4/.5 D4/1 G4/1 G4/1 F#4/1 G4/1 A4/1 G4/2 D4/1 B4/1 B4/1 A4/1 B4/1 C5/1 B4/2 A4/1 B4/1 C5/1 B4/1 A4/1 G4/1 F#4/2 G4/1 C5/1 B4/2 A4/1.5 G4/.5 G4/4'),
      ...voice('l', '-/1 D3+G3+B3/4 D3+F#3+A3/4 D3+G3+B3/3 E3+G3+C4/1 D3+G3+B3/4 E3+G3+B3/2 C#3+E3+A3/2 D3+F#3+A3/2 D3+G3+B3/2 D3+F#3+A3/2 C#3+E3+A3/2 D3+F#3+A3/4 D3+G3+B3/4 E3+G3+C4/2 D3+G3+B3/2 D3+F#3+A3/1 D3+G3+B3/1 E3+G3+B3/1 E3+A3+C4/1 D3+F#3+A3/3 D3+G3+B3/1 D3+G3+B3/1 D3+F#3+A3/1 D3+G3+B3/1 D3+F#3+A3/1 D3+G3+B3/4 D3+G3+B3/1 D3+F#3+A3/1 D3+G3+B3/1 E3+G3+C4/1 D3+G3+B3/2 D3+F#3+A3/1 D3+G3+B3/1 E3+A3+C4/1 D3+G3+B3/1 D3+F#3+A3/1 E3+G3+B3/1 D3+F#3+A3/2 D3+G3+B3/1 E3+G3+C4/1 D3+G3+B3/2 D3+F#3+C4/2 D3+G3+B3/4'),
      ...voice('p', '-/1 G2/4 D3/4 G2/3 C3/1 G2/4 E2/2 A2/2 D3/2 G2/2 A2/4 D3/4 G2/4 C3/2 G2/2 D3/1 G2/1 E2/1 A2/1 D3/3 G2/1 G2/1 D3/1 G2/1 D3/1 G2/4 G2/1 D3/1 G2/1 C3/1 G2/2 D3/1 G2/1 A2/1 B2/1 D3/1 E3/1 D3/2 B2/1 C3/1 D3/2 D2/2 G2/4'),
    ],
  },
  {
    id: 'nozze', title: 'Coro nuziale dal Lohengrin', by: 'R. Wagner', bpm: 78, stops: ['principale', 'ottava', 'tromba', 'subbasso'],
    notes: repeat(2, [
      voice('r', 'G4/1 C5/.75 C5/.25 C5/2 G4/1 D5/.75 B4/.25 C5/2 G4/1 C5/.75 F5/.25 F5/1 E5/.75 D5/.25 C5/1 B4/.75 C5/.25 D5/2 G4/1 C5/.75 C5/.25 C5/2 G4/1 D5/.75 B4/.25 C5/2 G4/1 C5/.75 E5/.25 G5/1 E5/.75 C5/.25 A4/1 D5/.75 E5/.25 C5/2'),
      voice('l', 'E3+G3+C4/4 E3+G3+C4/1 F3+G3+B3/1 E3+G3+C4/2 E3+G3+C4/1 F3+A3+C4/2 E3+G3+C4/1 E3+A3+C4/1 D3+F#3+C4/1 D3+G3+B3/2 E3+G3+C4/4 E3+G3+C4/1 F3+G3+B3/1 E3+G3+C4/2 E3+G3+C4/4 F3+A3/1 F3+G3+B3/1 E3+G3+C4/2'),
      voice('p', 'C3/4 C3/1 G2/1 C3/2 C3/1 F2/2 C3/1 A2/1 D3/1 G2/2 C3/4 C3/1 G2/1 C3/2 C3/4 F2/1 G2/1 C3/2'),
    ]),
  },
].map((p) => { const notes = p.notes.slice().sort((a, b) => a[0] - b[0] || a[2] - b[2]); return { ...p, notes, len: Math.max(...notes.map(([t, d]) => t + d)) }; });

/** Durata di un brano in secondi. */
export const pieceSeconds = (p) => Math.round((p.len * 60) / p.bpm);

/** Melodia da seguire: per ogni attacco della mano destra la nota più acuta. */
export function melodyOf(p) {
  const out = [];
  for (const [t, d, n, h] of p.notes) { if (h !== 'r') continue; const l = out[out.length - 1]; if (l && Math.abs(l.t - t) < 0.02) { if (n > l.n) { l.n = n; l.d = d; } } else out.push({ t, d, n }); }
  return out;
}

/* =====================================================================
   Sintesi
   ===================================================================== */
/** Armonici di ogni registro rispetto agli 8 piedi: [passo, ampiezze]. */
const RANKS = {
  principale: [1, [1, 0.62, 0.42, 0.26, 0.17, 0.11, 0.07, 0.05, 0.035, 0.025]], bordone: [1, [0.9, 0.03, 0.24, 0.02, 0.07]], ottava: [2, [0.62, 0.34, 0.2, 0.12, 0.07, 0.04]], flauto: [2, [0.55, 0.05, 0.08]], quintadecima: [4, [0.42, 0.2, 0.1, 0.05]],
  ripieno: [2, [0, 0, 0.26, 0.3, 0, 0.22, 0, 0.2, 0, 0, 0, 0.12, 0, 0, 0, 0.09]], tromba: [1, [0.5, 0.66, 0.74, 0.66, 0.56, 0.46, 0.37, 0.29, 0.22, 0.17, 0.13, 0.1, 0.08, 0.06, 0.045, 0.035]],
};
const freq = (n) => 440 * Math.pow(2, (n - 69) / 12);
let HALL = null; // risposta della navata, una per contesto audio

export class OrganSynth {
  constructor() {
    this.voices = new Set();
    this.stops = new Set(['principale', 'ottava']);
    this.waves = new Map();
    const c = (this.c = audio.ready ? audio.ctx : null);
    if (!c) return;
    const g = (v) => { const n = c.createGain(); n.gain.value = v; return n; };
    this.bus = g(0.95); this.trem = g(1); this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 9200; this.lp.Q.value = 0.3;
    this.lfo = c.createOscillator(); this.lfo.frequency.value = 5.3; this.lfoGain = g(0); this.lfo.connect(this.lfoGain).connect(this.trem.gain); this.lfo.start();
    this.dry = g(0.5); this.wet = g(0.8); this.conv = c.createConvolver(); this.conv.normalize = true;
    if (!HALL || HALL.sampleRate !== c.sampleRate) HALL = this.hall(4.8);
    this.conv.buffer = HALL;
    this.bus.connect(this.trem).connect(this.lp); this.lp.connect(this.dry).connect(audio.sfxBus); this.lp.connect(this.conv).connect(this.wet).connect(audio.sfxBus);
    // Il mantice: un soffio appena percettibile
    this.wind = c.createBufferSource(); this.wind.buffer = audio.noiseBuf; this.wind.loop = true; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 320; f.Q.value = 0.6; this.windGain = g(0); this.wind.connect(f).connect(this.windGain).connect(this.dry); this.wind.start(); this.windGain.gain.setTargetAtTime(0.012, c.currentTime, 0.6);
  }

  /** Riverbero di una grande chiesa: primi rimbalzi e coda che si scurisce. */
  hall(sec) {
    const c = this.c, len = Math.floor(c.sampleRate * sec), b = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let y = 0;
      for (let i = 0; i < len; i++) { const t = i / c.sampleRate, k = 0.1 + 0.62 * Math.exp(-t * 1.5); y += (Math.random() * 2 - 1 - y) * k; d[i] = y * Math.exp(-t * 1.35) * Math.min(1, t / 0.035 + 0.15); }
      for (const [t, a] of [[0.021, 0.5], [0.037, 0.42], [0.058, 0.36], [0.083, 0.3], [0.121, 0.22]]) d[Math.floor((t + ch * 0.004) * c.sampleRate)] += a * (ch ? -1 : 1);
    }
    return b;
  }

  /** Forma d'onda dei registri tirati: base = 8 piedi (manuali) oppure 16 (pedale). */
  wave(pedal) {
    const key = `${pedal ? 'p' : 'm'}:${[...this.stops].sort().join()}`;
    if (this.waves.has(key)) return this.waves.get(key);
    const k = pedal ? 2 : 1, a = new Float32Array(65), add = (step, list, q = 1) => list.forEach((v, i) => { const h = step * (i + 1) * k; if (h < 65) a[h] += v * q; });
    if (pedal) { if (this.stops.has('subbasso')) { a[1] += 1.15; a[2] += 0.3; a[3] += 0.12; } add(1, RANKS.bordone[1], 0.7); if (this.stops.has('principale')) add(1, RANKS.principale[1], 0.6); if (this.stops.has('tromba')) add(1, RANKS.tromba[1], 0.5); } else {
      for (const s of this.stops) if (RANKS[s]) add(...RANKS[s]);
      if (!a.some((v) => v > 0)) add(1, RANKS.bordone[1], 0.5); // con tutti i registri chiusi resta un filo di voce
    }
    let e = 0; for (const v of a) e += v * v; const rms = Math.sqrt(e / 2) || 1, re = new Float32Array(65), im = new Float32Array(65);
    for (let h = 1; h < 65; h++) { const f = (h * h * 0.731) % (Math.PI * 2); re[h] = (a[h] / rms) * Math.sin(f); im[h] = (a[h] / rms) * Math.cos(f); }
    const w = { wave: this.c.createPeriodicWave(re, im, { disableNormalization: true }), gain: (pedal ? 0.062 : 0.04) * Math.pow(rms / 0.8, 0.55) };
    this.waves.set(key, w);
    return w;
  }

  setStops(set) {
    this.stops = new Set(set);
    if (this.c) this.lfoGain.gain.setTargetAtTime(this.stops.has('tremolo') ? 0.16 : 0, this.c.currentTime, 0.1);
  }

  /** Apre una canna (o una fila): n = nota, hand = 'r' | 'l' | 'p', when = tempo audio. Ritorna la voce da chiudere con off(). */
  on(n, hand, when = 0) {
    const c = this.c; if (!c) return null;
    const ped = hand === 'p', t = Math.max(when, c.currentTime), f = freq(n) / (ped ? 2 : 1), W = this.wave(ped), out = c.createGain(), v = { n, out, osc: [], end: Infinity };
    const lvl = W.gain * (n > 84 ? 0.8 : 1) * (hand === 'l' ? 0.72 : 1), at = 0.018 + 0.05 * Math.max(0, (60 - n) / 24);
    out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(lvl * 1.08, t + at); out.gain.setTargetAtTime(lvl, t + at, 0.05);
    const pan = c.createStereoPanner ? c.createStereoPanner() : null; if (pan) { pan.pan.value = (n % 2 ? 1 : -1) * 0.32; out.connect(pan).connect(this.bus); } else out.connect(this.bus);
    const osc = (det, g, w = W.wave) => { const o = c.createOscillator(); o.setPeriodicWave(w); o.frequency.value = f; o.detune.value = det; if (g === 1) o.connect(out); else { const q = c.createGain(); q.gain.value = g; o.connect(q).connect(out); } o.start(t); v.osc.push(o); };
    osc(-1.5, 1); osc(3.5, 0.42);
    if (!ped && this.stops.has('voce')) { this.cel = this.cel || (() => { const re = new Float32Array(6), im = new Float32Array([0, 1.1, 0.5, 0.26, 0.12, 0.05]); return c.createPeriodicWave(re, im, { disableNormalization: true }); })(); osc(11, 0.6, this.cel); }
    if (n < 90) audio.burst({ start: Math.max(0, t - c.currentTime), dur: 0.05, gain: 0.006, type: 'bandpass', freq: Math.min(6500, f * (ped ? 8 : 5)), q: 2, dest: this.bus });
    this.voices.add(v);
    return v;
  }

  off(v, when = 0) {
    if (!v || !this.c || v.end !== Infinity) return;
    const t = Math.max(when, this.c.currentTime); v.end = t;
    v.out.gain.cancelScheduledValues(t); v.out.gain.setTargetAtTime(0, t, 0.045);
    for (const o of v.osc) o.stop(t + 0.4);
    v.osc[0].onended = () => { this.voices.delete(v); try { v.out.disconnect(); } catch { /* già scollegata */ } };
  }

  /** Nota con la durata già nota (brani). */
  play(n, hand, when, dur) {
    const c = this.c; if (!c) return;
    const v = this.on(n, hand, when); if (!v) return;
    const t = Math.max(when, c.currentTime) + Math.max(0.05, dur); v.end = t;
    v.out.gain.setTargetAtTime(0, t, 0.045); for (const o of v.osc) o.stop(t + 0.4); v.osc[0].onended = () => { this.voices.delete(v); try { v.out.disconnect(); } catch { /* già scollegata */ } };
  }

  /** Chiude subito tutte le canne. */
  silence() {
    if (!this.c) return;
    const t = this.c.currentTime;
    for (const v of this.voices) { v.out.gain.cancelScheduledValues(t); v.out.gain.setTargetAtTime(0, t, 0.05); for (const o of v.osc) { try { o.stop(t + 0.4); } catch { /* non ancora partita */ } } }
    this.voices.clear();
  }

  dispose() {
    if (!this.c) return;
    this.silence(); this.windGain.gain.setTargetAtTime(0, this.c.currentTime, 0.2);
    const all = [this.bus, this.trem, this.lp, this.dry, this.wet, this.conv, this.lfoGain], { lfo, wind } = this;
    setTimeout(() => { try { lfo.stop(); wind.stop(); } catch { /* già fermi */ } for (const n of all) n.disconnect(); }, 5200); // la coda del riverbero finisce nella navata
    this.c = null;
  }
}
