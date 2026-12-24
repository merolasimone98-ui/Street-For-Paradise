// Autodromo (F1 e MotoGP) a nord-est della città, oltre la circonvallazione esterna. Ogni città ha il suo tracciato
// (LAYOUTS: forma delle curve, rettilinei e ambientazione) di circa 0,9-1,4 km, sempre con lo stesso rettilineo dei box
// e lo stesso curvone finale: cittadino (muri, reti e palazzi), costiero (palme e porticciolo), veloce (paraboliche
// sopraelevate e pini) o tecnico (tornanti, chicane, cordoli alti e tribune extra). Cordoli, vie di fuga in ghiaia,
// muri in cemento con reti, guard-rail e barriere di pneumatici (collisioni Cannon-es), corsia dei box con 10 garage e
// muretto, torre della direzione gara con l'Ufficio Gare, tribune con pubblico, semaforo di partenza, griglia,
// tabellone dei tempi, torri faro, paddock con bisarche, hospitality, podio, street food e il commissario che sventola
// la bandiera a scacchi sul traguardo a fine gara. Qui ci sono solo il mondo e i dati del tracciato: prove, qualifiche,
// gare con l'IA, penalità e premi sono in racing.js.
// Costruito dopo la città con generatori separati: disposizione della città e salvataggi non cambiano.
import * as THREE from 'three';
import { Batch, canvasTex } from './railway.js';
import { makePerson, HumanAnimator, randomLook } from './characters.js';
import { tr } from './i18n.js';
import { getCity } from './birthdata.js';

const smoothstep = THREE.MathUtils.smoothstep;
const clamp = THREE.MathUtils.clamp;
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });
const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
const FONT = '"Oswald", "Impact", sans-serif';
// Volumi invisibili per la telecamera (world.collidables): cubo unitario scalato, mai disegnato
const CAM_BOX = new THREE.BoxGeometry(1, 1, 1);
const CAM_MAT = new THREE.MeshBasicMaterial({ visible: false });

/* =====================================================================
   Geometria (coordinate del mondo)
   ===================================================================== */
/**
 * Area dell'autodromo (terreno in piano), strada d'accesso dalla circonvallazione (x = roadX), corsia dei box tra la
 * pista e il fabbricato dei garage, torre della direzione gara (Ufficio Gare sul retro), paddock verso la città.
 * Il rettilineo dei box corre lungo z = -525 verso ovest; il traguardo è a x = startX.
 */
export const CIRCUIT = {
  x0: 160, x1: 650, z0: -670, z1: -466,
  roadX: 377, roadZ1: -440,
  W: 12, kerbW: 1.2,
  pit: { x0: 284, x1: 598, z0: -519, z1: -503.5, wallZ: -516.2, wallX0: 305, wallX1: 570, laneZ: -511.9 },
  building: { x0: 346, x1: 548, z0: -503.5, z1: -490, back: -494.5, passage: [443, 451] },
  tower: { x0: 318, x1: 346, z0: -503.5, z1: -490 },
  paddock: { x0: 296, x1: 584, z0: -490, z1: -466 },
  office: { x: 332, z: -488.3 },
  podium: { x: 404, z: -482 },
  startX: 470,
  grid: { x0: 476, dx: 7.5, z: -525, dz: 2.6 },
  pylon: { x: 470, z: -541 },
  open: 8, close: 20,
};

/** Scuderie (nomi di fantasia): colori, sigla; l'ultima è quella del giocatore. Garage i = squadra i. */
export const TEAMS = [
  { id: 'vesuvio', name: 'Scuderia Vesuvio', code: 'VES', color: 0xc8102e, accent: 0xffd200 },
  { id: 'argento', name: 'Argento Racing', code: 'ARG', color: 0xc9ced6, accent: 0x00a19b },
  { id: 'notteblu', name: 'Notte Blu Energy', code: 'NBE', color: 0x1b2a6b, accent: 0xff3b30 },
  { id: 'arancio', name: 'Arancio GP', code: 'ARA', color: 0xff8000, accent: 0x1d1d22 },
  { id: 'smeraldo', name: 'Smeraldo Racing', code: 'SME', color: 0x0b6e4f, accent: 0xd0f000 },
  { id: 'azzurra', name: 'Azzurra Motorsport', code: 'AZZ', color: 0x2b8fd6, accent: 0xffffff },
  { id: 'nordica', name: 'Nordica Racing', code: 'NOR', color: 0xf2f2f2, accent: 0xd8202a },
  { id: 'lupo', name: 'Lupo Corse', code: 'LUP', color: 0x3a3d44, accent: 0xf2c200 },
  { id: 'sakura', name: 'Sakura Team', code: 'SAK', color: 0xf4a7c0, accent: 0x1d1d22 },
  { id: 'paradise', name: 'Paradise Racing', code: 'SFP', color: 0xf0b43c, accent: 0x14161a, player: true },
];
export const PLAYER_TEAM = TEAMS.length - 1;

/** Sponsor di fantasia dei cartelloni. */
const SPONSORS = [
  { text: 'AURA ENERGY', fg: '#ffffff', bg: '#d8202a' },
  { text: 'VELOCE OIL', fg: '#1d1d22', bg: '#ffd200' },
  { text: 'PARADISE TYRES', fg: '#ffd24a', bg: '#14161a' },
  { text: 'CIELO TELECOM', fg: '#ffffff', bg: '#1d4ea0' },
  { text: 'GRAN TURBO', fg: '#ffffff', bg: '#0b6e4f' },
  { text: 'LUMEN WATCHES', fg: '#1d1d22', bg: '#e8e8e8' },
  { text: 'PIZZA ROCKET', fg: '#ffffff', bg: '#ff6a1a' },
  { text: 'NOTTE BLU', fg: '#9fd0ff', bg: '#0d1a3a' },
];

/** Punti di controllo (x, z) del tracciato storico (Napoli): traguardo, curva 1, due tornanti, curvone finale. */
const CONTROL = [
  [470, -525], [380, -525], [300, -525], [250, -525], [228, -525], [216.8, -528], [208.5, -536.2], [205.5, -547.5],
  [208.5, -558.8], [216.8, -567], [228, -570], [262, -570], [300, -570], [336, -570], [346.2, -572.7], [353.8, -580.2],
  [356.5, -590.5], [353.8, -600.8], [346.2, -608.3], [336, -611], [300, -611], [262, -611], [240, -611], [229.5, -613.8],
  [221.8, -621.5], [219, -632], [221.8, -642.5], [229.5, -650.2], [240, -653], [300, -653], [420, -653], [510, -653],
  [562, -650], [600, -638], [622, -614], [626, -588], [618, -560], [598, -538], [568, -527],
];

/** Tipi di tracciato: nome e descrizione (Ufficio Gare), colori dei cordoli. L'ambientazione è in buildTheme. */
export const TRACK_TYPES = {
  cittadino: { label: 'Tracciato cittadino', icon: '🏙️', desc: 'Muri e reti a bordo pista tra i palazzi: niente vie di fuga, conta la precisione.', kerb: ['#f2c200', '#1d1d22'] },
  costiero: { label: 'Tracciato costiero', icon: '🌴', desc: 'Tra palme, porticciolo e barche: tornanti lenti e rettilinei in riva al mare.', kerb: ['#1d5fd0', '#f4f4f0'] },
  veloce: { label: 'Circuito veloce', icon: '💨', desc: 'Curvoni sopraelevati (paraboliche) e lunghi rettilinei: pieno gas e scia.', kerb: ['#1f8a4c', '#f4f4f0'] },
  tecnico: { label: 'Tracciato tecnico', icon: '🔧', desc: 'Tornanti e chicane con cordoli alti: frenate decise e trazione in uscita.', kerb: ['#d8202a', '#f4f4f0'] },
};

/**
 * Tracciato di ogni città: nome, tipo e percorso "a tartaruga" che parte dalla curva 1 (x = 300, z = -525, verso
 * ovest) e arriva sul rettilineo opposto (z = -653, verso est), dove si unisce al curvone finale comune (FINISH).
 * Comandi: ['x', X] / ['z', Z] rettilineo fino alla coordinata, ['f', m] rettilineo, ['a', raggio, gradi] curva
 * (gradi positivi = a destra), ['b', raggio, gradi] chicane (a, -2a, a). Napoli usa il tracciato storico (CONTROL).
 */
export const LAYOUTS = {
  napoli: { name: 'Circuito del Golfo', type: 'costiero' },
  newyork: {
    name: 'Circuito di Manhattan', type: 'cittadino',
    path: [['x', 236], ['a', 14, 90], ['z', -583], ['a', 14, 90], ['x', 300], ['a', 14, -90], ['z', -639], ['a', 14, 90], ['x', 420], ['a', 14, 90], ['z', -611], ['a', 14, -90], ['x', 470], ['a', 14, -90], ['z', -639], ['a', 14, 90], ['x', 525]],
  },
  tokyo: {
    name: 'Circuito del Sol Levante', type: 'tecnico',
    path: [['x', 228], ['a', 22.5, 180], ['a', 30, -40], ['a', 30, 80], ['a', 30, -80], ['a', 30, 40], ['x', 350], ['a', 18, -180], ['x', 260], ['a', 16.5, 180], ['x', 380], ['b', 25, 30], ['x', 525]],
  },
  rio: {
    name: 'Circuito di Copacabana', type: 'costiero',
    path: [['x', 228], ['a', 22.5, 180], ['x', 248], ['a', 50, -60], ['f', 38], ['a', 50, 60], ['x', 420], ['b', 16, 40], ['x', 525]],
  },
  berlino: {
    name: 'Anello di Berlino', type: 'veloce',
    path: [['x', 270], ['a', 50, 90], ['z', -614], ['a', 39, 90], ['b', 140, 10], ['x', 525]],
  },
  lagos: {
    name: 'Circuito della Laguna', type: 'costiero',
    path: [['x', 240], ['a', 26, 90], ['z', -627], ['a', 26, 90], ['x', 330], ['a', 30, 45], ['f', 40], ['a', 30, -45], ['x', 430], ['a', 22, -90], ['z', -631], ['a', 22, 90], ['x', 525]],
  },
  mumbai: {
    name: 'Circuito di Marine Drive', type: 'cittadino',
    path: [['x', 232], ['a', 16, 135], ['f', 58], ['a', 16, -135], ['x', 250], ['a', 16.18, 180], ['x', 360], ['b', 15, 40], ['x', 525]],
  },
  cdmx: {
    name: 'Circuito dello Stadio', type: 'tecnico',
    path: [['x', 236], ['a', 16, 90], ['z', -621], ['a', 16, 90], ['x', 292], ['a', 14, 90], ['f', 10], ['a', 16, 35], ['a', 26, -250], ['a', 16, 35], ['z', -639], ['a', 14, 90], ['x', 420], ['b', 14, 40], ['x', 525]],
  },
  mosca: {
    name: 'Circuito della Moscova', type: 'tecnico',
    path: [['x', 236], ['a', 18, 90], ['z', -593], ['a', 18, 90], ['x', 400], ['a', 16, 90], ['a', 16, -90], ['x', 470], ['a', 18, -90], ['z', -635], ['a', 18, 90], ['x', 525]],
  },
  sydney: {
    name: 'Circuito del Porto', type: 'costiero',
    path: [['x', 260], ['a', 35, 135], ['z', -635.4], ['a', 60, 45], ['x', 400], ['b', 30, 30], ['x', 525]],
  },
  cairo: {
    name: 'Circuito delle Piramidi', type: 'veloce',
    path: [['x', 236], ['a', 16, 90], ['z', -570], ['b', 16, -45], ['z', -637], ['a', 16, 90], ['x', 330], ['b', 16, 45], ['x', 430], ['b', 16, 45], ['x', 525]],
  },
  londra: {
    name: 'Circuito del Tamigi', type: 'veloce',
    path: [['x', 228], ['a', 22.5, 180], ['f', 30], ['a', 60, -30], ['a', 60, 30], ['x', 470], ['a', 40, -90], ['z', -633], ['a', 20, 90], ['x', 525]],
  },
  seoul: {
    name: 'Circuito di Gangnam', type: 'cittadino',
    path: [['x', 236], ['a', 16, 90], ['z', -637], ['a', 16, 90], ['x', 300], ['a', 16, 120], ['f', 42], ['a', 16, -180], ['f', 42], ['a', 16, 60], ['x', 430], ['a', 14, -90], ['z', -639], ['a', 14, 90], ['x', 525]],
  },
  buenosaires: {
    name: 'Circuito del Río de la Plata', type: 'tecnico',
    path: [['x', 228], ['a', 22.5, 180], ['x', 260], ['b', 14, -45], ['x', 340], ['a', 20.5, -180], ['x', 300], ['b', 14, 45], ['x', 250], ['a', 21, 180], ['x', 380], ['b', 15, 40], ['x', 525]],
  },
  parigi: {
    name: 'Circuito della Senna', type: 'tecnico',
    path: [['x', 236], ['a', 26, 90], ['z', -585], ['a', 26, 90], ['x', 320], ['a', 16, 90], ['a', 16, -90], ['x', 430], ['a', 18, -180], ['x', 380], ['a', 19, 180], ['x', 525]],
  },
  istanbul: {
    name: 'Circuito del Bosforo', type: 'costiero',
    path: [['x', 228], ['a', 22.5, 180], ['x', 300], ['a', 40, -27], ['a', 40, 27], ['x', 470], ['a', 15, -60], ['f', 4], ['a', 15, -60], ['f', 4], ['a', 15, -60], ['x', 300], ['a', 18.68, 180], ['x', 525]],
  },
  losangeles: {
    name: 'Circuito di Hollywood', type: 'cittadino',
    path: [['x', 236], ['a', 14, 90], ['z', -553], ['a', 14, 90], ['x', 260], ['b', 15, -40], ['x', 345], ['a', 14, -90], ['z', -598], ['a', 14, 90], ['x', 450], ['a', 14, -90], ['z', -639], ['a', 14, 90], ['x', 525]],
  },
  johannesburg: {
    name: "Circuito dell'Highveld", type: 'veloce',
    path: [['x', 250], ['a', 30, 135], ['f', 10], ['a', 30, -45], ['a', 25, 90], ['x', 330], ['a', 12, -90], ['a', 11.5, 90], ['x', 420], ['b', 40, 30], ['x', 525]],
  },
};

/**
 * Capoluoghi di regione italiani e capitali europee: «Circuito di <città>» con il disegno di uno dei tracciati
 * sopra ([tracciato di origine, tipo]). Le città sul mare hanno il tipo costiero (Monaco resta cittadino);
 * genova e reykjavik riprendono il tracciato storico. Record e classifiche restano separati per città.
 */
const BORROWED = {
  torino: ['parigi', 'tecnico'], aosta: ['mosca', 'tecnico'], milano: ['londra', 'veloce'], trento: ['buenosaires', 'tecnico'],
  venezia: ['istanbul', 'costiero'], trieste: ['sydney', 'costiero'], genova: ['napoli', 'costiero'], bologna: ['tokyo', 'tecnico'],
  firenze: ['cdmx', 'tecnico'], ancona: ['lagos', 'costiero'], perugia: ['johannesburg', 'veloce'], roma: ['newyork', 'cittadino'],
  laquila: ['mosca', 'tecnico'], campobasso: ['buenosaires', 'tecnico'], bari: ['rio', 'costiero'], potenza: ['parigi', 'tecnico'],
  catanzaro: ['cairo', 'veloce'], palermo: ['istanbul', 'costiero'], cagliari: ['sydney', 'costiero'],
  tirana: ['seoul', 'cittadino'], andorra: ['tokyo', 'tecnico'], vienna: ['berlino', 'veloce'], minsk: ['cairo', 'veloce'],
  bruxelles: ['londra', 'veloce'], sarajevo: ['mumbai', 'cittadino'], sofia: ['cdmx', 'tecnico'], zagabria: ['parigi', 'tecnico'],
  nicosia: ['johannesburg', 'veloce'], praga: ['buenosaires', 'tecnico'], copenaghen: ['lagos', 'costiero'], tallinn: ['rio', 'costiero'],
  helsinki: ['sydney', 'costiero'], atene: ['losangeles', 'cittadino'], budapest: ['tokyo', 'tecnico'], reykjavik: ['napoli', 'costiero'],
  dublino: ['istanbul', 'costiero'], riga: ['berlino', 'veloce'], vaduz: ['mosca', 'tecnico'], vilnius: ['johannesburg', 'veloce'],
  lussemburgo: ['seoul', 'cittadino'], lavalletta: ['rio', 'costiero'], chisinau: ['cairo', 'veloce'], monaco: ['newyork', 'cittadino'],
  podgorica: ['mumbai', 'cittadino'], amsterdam: ['londra', 'veloce'], skopje: ['cdmx', 'tecnico'], oslo: ['lagos', 'costiero'],
  varsavia: ['berlino', 'veloce'], lisbona: ['sydney', 'costiero'], bucarest: ['losangeles', 'cittadino'], sanmarino: ['tokyo', 'tecnico'],
  belgrado: ['parigi', 'tecnico'], bratislava: ['buenosaires', 'tecnico'], lubiana: ['mosca', 'tecnico'], madrid: ['johannesburg', 'veloce'],
  stoccolma: ['istanbul', 'costiero'], berna: ['cdmx', 'tecnico'], kiev: ['cairo', 'veloce'], pristina: ['seoul', 'cittadino'],
  vaticano: ['losangeles', 'cittadino'],
};
for (const [id, [from, type]] of Object.entries(BORROWED)) {
  const city = getCity(id);
  if (!city || city.id !== id || LAYOUTS[id]) continue;
  LAYOUTS[id] = { name: `Circuito di ${city.city}`, type, ...(LAYOUTS[from].path ? { path: LAYOUTS[from].path } : {}) };
}

/** Tracciato storico (record senza suffisso nei salvataggi). */
export const CLASSIC_LAYOUT = 'napoli';

/** Tracciato della città (id, nome, tipo, percorso); le città sconosciute usano quello storico. */
export function layoutFor(cityId) {
  const id = LAYOUTS[cityId] ? cityId : CLASSIC_LAYOUT;
  return { id, ...LAYOUTS[id] };
}

/** Punti del percorso "a tartaruga" (un punto ogni ≤ 40 m in rettilineo e ogni ≤ 30° in curva). */
function turtle(path, x0, z0, h0) {
  let x = x0, z = z0, h = h0;
  const pts = [];
  const straight = (len) => {
    if (len <= 0.01) return;
    const n = Math.max(1, Math.ceil(len / 40));
    const dx = Math.cos(h), dz = Math.sin(h);
    for (let k = 1; k <= n; k++) { const d = (len * k) / n; pts.push([x + dx * d, z + dz * d]); }
    x += dx * len;
    z += dz * len;
  };
  const arc = (r, deg) => {
    const dh = (deg * Math.PI) / 180, s = Math.sign(dh);
    const cx = x - r * s * Math.sin(h), cz = z + r * s * Math.cos(h);
    const n = Math.max(1, Math.ceil(Math.abs(deg) / 30));
    for (let k = 1; k <= n; k++) {
      const ph = h + (dh * k) / n;
      pts.push([cx + r * s * Math.sin(ph), cz - r * s * Math.cos(ph)]);
    }
    h += dh;
    x = cx + r * s * Math.sin(h);
    z = cz - r * s * Math.cos(h);
  };
  for (const [op, a, b] of path) {
    if (op === 'f') straight(a);
    else if (op === 'x') straight((a - x) / Math.cos(h));
    else if (op === 'z') straight((a - z) / Math.sin(h));
    else if (op === 'a') arc(a, b);
    else if (op === 'b') { arc(a, b); arc(a, -2 * b); arc(a, b); }
  }
  return pts;
}

const START = [[470, -525], [380, -525], [300, -525]];
const FINISH = [[562, -650], [600, -638], [622, -614], [626, -588], [618, -560], [598, -538], [568, -527]];

/** Punti di controllo del tracciato (traguardo → curva 1 → percorso della città → curvone finale). */
function controlFor(id) {
  const L = LAYOUTS[id];
  if (!L || !L.path) return CONTROL;
  return [...START, ...turtle(L.path, 300, -525, Math.PI), ...FINISH];
}

const wrapAngle = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

const TRACKS = new Map();
/**
 * Dati del tracciato di una città campionati ogni ~2 m: posizione, tangente, direzione, curvatura
 * (positiva = curva a sinistra) e traiettoria ideale (scostamento laterale, positivo = destra). In cache per tracciato.
 */
export function trackData(layoutId = CLASSIC_LAYOUT) {
  const id = LAYOUTS[layoutId] ? layoutId : CLASSIC_LAYOUT;
  if (TRACKS.has(id)) return TRACKS.get(id);
  const curve = new THREE.CatmullRomCurve3(controlFor(id).map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal');
  curve.arcLengthDivisions = 4000;
  const L = curve.getLength();
  const N = Math.round(L / 2);
  const pts = curve.getSpacedPoints(N);
  const ds = L / N;
  const X = new Float32Array(N), Z = new Float32Array(N), TX = new Float32Array(N), TZ = new Float32Array(N);
  const H = new Float32Array(N), K = new Float32Array(N), KS = new Float32Array(N), LINE = new Float32Array(N), KL = new Float32Array(N);
  for (let i = 0; i < N; i++) { X[i] = pts[i].x; Z[i] = pts[i].z; }
  const w = (i) => ((i % N) + N) % N;
  for (let i = 0; i < N; i++) {
    const a = w(i - 1), b = w(i + 1);
    const dx = X[b] - X[a], dz = Z[b] - Z[a], l = Math.hypot(dx, dz) || 1;
    TX[i] = dx / l; TZ[i] = dz / l;
    H[i] = Math.atan2(TX[i], TZ[i]);
  }
  for (let i = 0; i < N; i++) K[i] = wrapAngle(H[w(i + 4)] - H[w(i - 4)]) / (8 * ds);
  for (let i = 0; i < N; i++) { let s = 0; for (let d = -6; d <= 6; d++) s += K[w(i + d)]; KS[i] = s / 13; }
  // Traiettoria: esterno prima della curva, corda interna, uscita larga
  const raw = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const apex = -clamp(KS[i] * 55, -1, 1);
    let ahead = 0, behind = 0;
    for (let j = 6; j <= 22; j++) { const k = KS[w(i + j)]; if (Math.abs(k) > Math.abs(ahead)) ahead = k; }
    for (let j = 4; j <= 16; j++) { const k = KS[w(i - j)]; if (Math.abs(k) > Math.abs(behind)) behind = k; }
    const out = clamp(ahead * 55, -1, 1) * 0.85 + clamp(behind * 55, -1, 1) * 0.45;
    raw[i] = clamp(apex + out * (1 - Math.abs(apex)), -1, 1);
  }
  const lineMax = CIRCUIT.W / 2 - 1.6;
  for (let i = 0; i < N; i++) { let s = 0; for (let d = -7; d <= 7; d++) s += raw[w(i + d)]; LINE[i] = (s / 15) * lineMax; }
  // Curvatura della traiettoria ideale (profili di velocità dell'IA)
  const LX = new Float32Array(N), LZ = new Float32Array(N), LH = new Float32Array(N), LS = new Float32Array(N + 1);
  for (let i = 0; i < N; i++) { LX[i] = X[i] - TZ[i] * LINE[i]; LZ[i] = Z[i] + TX[i] * LINE[i]; }
  for (let i = 0; i < N; i++) { const a = w(i - 1), b = w(i + 1); LH[i] = Math.atan2(LX[b] - LX[a], LZ[b] - LZ[a]); }
  for (let i = 0; i < N; i++) LS[i + 1] = LS[i] + Math.hypot(LX[w(i + 1)] - LX[i], LZ[w(i + 1)] - LZ[i]);
  const lineLen = LS[N];
  const seg = (a, b) => { const d = LS[Math.min(N, b)] - LS[Math.max(0, a)]; return d > 0 ? d : 8 * ds; };
  const kl = new Float32Array(N);
  for (let i = 0; i < N; i++) kl[i] = wrapAngle(LH[w(i + 4)] - LH[w(i - 4)]) / (i >= 4 && i + 4 <= N ? seg(i - 4, i + 4) : 8 * ds);
  for (let i = 0; i < N; i++) { let s = 0; for (let d = -3; d <= 3; d++) s += kl[w(i + d)]; KL[i] = s / 7; }
  const T = {
    id, N, L, ds, X, Z, TX, TZ, H, K, KS, LINE, KL, lineLen,
    wrapS(s) { s %= L; return s < 0 ? s + L : s; },
    /** Punto sulla mezzeria all'ascissa s (interpolato). */
    at(s, out = {}) {
      const f = T.wrapS(s) / ds;
      const i = Math.floor(f) % N, j = (i + 1) % N, t = f - Math.floor(f);
      out.x = X[i] + (X[j] - X[i]) * t;
      out.z = Z[i] + (Z[j] - Z[i]) * t;
      const tx = TX[i] + (TX[j] - TX[i]) * t, tz = TZ[i] + (TZ[j] - TZ[i]) * t, l = Math.hypot(tx, tz) || 1;
      out.tx = tx / l; out.tz = tz / l;
      out.h = Math.atan2(out.tx, out.tz);
      out.k = KS[i] + (KS[j] - KS[i]) * t;
      out.kl = KL[i] + (KL[j] - KL[i]) * t;
      out.line = LINE[i] + (LINE[j] - LINE[i]) * t;
      out.i = i;
      return out;
    },
    /** Campione più vicino a (x, z): ascissa s, scostamento laterale off (positivo = destra), distanza d. */
    nearest(x, z, hint = -1) {
      let best = 0, bd = Infinity;
      const scan = (i0, i1) => {
        for (let k = i0; k <= i1; k++) {
          const i = w(k);
          const d = (X[i] - x) ** 2 + (Z[i] - z) ** 2;
          if (d < bd) { bd = d; best = i; }
        }
      };
      if (hint >= 0) scan(hint - 40, hint + 40);
      if (hint < 0 || bd > 900) { bd = Infinity; scan(0, N - 1); }
      const dx = x - X[best], dz = z - Z[best];
      const along = dx * TX[best] + dz * TZ[best];
      return { i: best, s: T.wrapS(best * ds + along), off: -dx * TZ[best] + dz * TX[best], d: Math.sqrt(bd) };
    },
  };
  TRACKS.set(id, T);
  return T;
}

/** 1 nell'area dell'autodromo e sulla strada d'accesso (terreno in piano), 0 lontano. */
export function circuitMask(x, z) {
  const C = CIRCUIT;
  const dx = Math.max(0, Math.max(C.x0 - x, x - C.x1));
  const dz = Math.max(0, Math.max(C.z0 - z, z - C.z1));
  const area = 1 - smoothstep(Math.hypot(dx, dz), 2, 24);
  let road = 0;
  if (z > C.z1 - 6 && z < C.roadZ1 + 10) road = 1 - smoothstep(Math.abs(x - C.roadX), 10, 24);
  return Math.max(area, road);
}

/** Corsia dei box (asfalto tra la pista e i garage). */
const inPitRect = (x, z) => x > 284 && x < 598 && z > -521.5 && z < -460;
/** Raccordo d'ingresso ai box sul lato sinistro dell'ultima curva. */
const inApronZone = (x, z) => x > 540 && x < 600 && z > -546 && z < -503;

/* =====================================================================
   Utilità geometriche
   ===================================================================== */
/** Intervalli [inizio, quanti] dei campioni marcati su un anello (un intervallo [0, N] = anello intero). */
function runsOf(flags) {
  const N = flags.length;
  const start = flags.indexOf(false);
  if (start < 0) return [[0, N]];
  const runs = [];
  let cur = null;
  for (let n = 1; n <= N; n++) {
    const i = (start + n) % N;
    if (flags[i]) { if (!cur) cur = [i, 0]; cur[1]++; }
    else if (cur) { runs.push(cur); cur = null; }
  }
  if (cur) runs.push(cur);
  return runs;
}

/**
 * Nastro orizzontale lungo il tracciato tra gli scostamenti a < b (positivo = destra) alle quote yA e yB
 * (numeri o funzioni dell'indice del campione). UV: u attraverso (0..uW), v lungo la pista (s / vLen).
 */
function ribbon(T, ranges, a, b, yA, yB, vLen, uW = 1) {
  const f = (v) => (typeof v === 'function' ? v : () => v);
  const fa = f(a), fb = f(b), fyA = f(yA), fyB = f(yB);
  const pos = [], uv = [], idx = [];
  for (const [i0, cnt] of ranges) {
    const first = pos.length / 3;
    for (let k = 0; k <= cnt; k++) {
      const i = (i0 + k) % T.N;
      const rx = -T.TZ[i], rz = T.TX[i];
      const oa = fa(i), ob = fb(i);
      pos.push(T.X[i] + rx * oa, fyA(i), T.Z[i] + rz * oa, T.X[i] + rx * ob, fyB(i), T.Z[i] + rz * ob);
      const v = ((i0 + k) * T.ds) / vLen;
      uv.push(0, v, uW, v);
      if (k < cnt) { const p = first + k * 2; idx.push(p, p + 1, p + 2, p + 1, p + 3, p + 2); }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

const newAcc = () => ({ pos: [], uv: [], idx: [] });

/**
 * Striscia verticale lungo una polilinea tra le quote y0 e y1 (numeri o funzioni dell'indice del punto);
 * u = lunghezza / uLen, v = quota / vLen.
 */
function stripInto(acc, pts, y0, y1, uLen, vLen) {
  const base = acc.pos.length / 3;
  const f0 = typeof y0 === 'function' ? y0 : () => y0, f1 = typeof y1 === 'function' ? y1 : () => y1;
  let d = 0;
  for (let k = 0; k < pts.length; k++) {
    if (k) d += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z);
    const a = f0(k), b = f1(k);
    acc.pos.push(pts[k].x, a, pts[k].z, pts[k].x, b, pts[k].z);
    acc.uv.push(d / uLen, a / vLen, d / uLen, b / vLen);
    if (k) { const q = base + (k - 1) * 2; acc.idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
  }
}

/** Nastro orizzontale tra due polilinee parallele alla quota y (numero o funzione dell'indice: coperchio dei muri). */
function capInto(acc, A, B, y, uLen) {
  const base = acc.pos.length / 3;
  const fy = typeof y === 'function' ? y : () => y;
  let d = 0;
  for (let k = 0; k < A.length; k++) {
    if (k) d += Math.hypot(A[k].x - A[k - 1].x, A[k].z - A[k - 1].z);
    acc.pos.push(A[k].x, fy(k), A[k].z, B[k].x, fy(k), B[k].z);
    acc.uv.push(d / uLen, 0, d / uLen, 0.08);
    if (k) { const q = base + (k - 1) * 2; acc.idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
  }
}

function accGeometry(acc) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(acc.pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(acc.uv, 2));
  g.setIndex(acc.idx);
  g.computeVertexNormals();
  return g;
}

/** Piano con le UV di una casella di un atlante (u0..u1, v0..v1). */
function atlasPlane(w, h, u0, v0, u1, v1, wSeg = 1, hSeg = 1) {
  const g = new THREE.PlaneGeometry(w, h, wSeg, hSeg);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  return g;
}

/** Posizioni distanziate di `step` lungo una polilinea: fn(x, z, segmento, t). */
function along(P, step, fn) {
  let carry = 0;
  for (let k = 1; k < P.length; k++) {
    const a = P[k - 1], b = P[k];
    const L = Math.hypot(b.x - a.x, b.z - a.z);
    if (L < 1e-4) continue;
    let d = carry;
    while (d <= L) { const t = d / L; fn(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, k - 1, t); d += step; }
    carry = d - L;
  }
}

/** Testo che sta in una larghezza massima (riduce la dimensione del carattere). */
function fitText(g, text, maxW, size, weight, x, y) {
  let s = size;
  g.font = `${weight} ${s}px ${FONT}`;
  while (g.measureText(text).width > maxW && s > 10) { s -= 2; g.font = `${weight} ${s}px ${FONT}`; }
  g.fillText(text, x, y);
}

const ink = (n) => {
  const c = new THREE.Color(n);
  return c.r * 0.3 + c.g * 0.59 + c.b * 0.11 > 0.55 ? '#14161a' : '#ffffff';
};

/* =====================================================================
   Autodromo
   ===================================================================== */
export function buildCircuit(world, tools) {
  return new Circuit(world, tools);
}

class Circuit {
  constructor(world, { signTexture, makeCanvas, asphaltTextures, seededRandom }) {
    this.world = world;
    // Tracciato della città (forma, tipo e ambientazione); sempre lo stesso per la stessa città (anche in multiplayer)
    this.layout = layoutFor(world.city.id);
    this.type = TRACK_TYPES[this.layout.type] ? this.layout.type : 'tecnico';
    this.T = trackData(this.layout.id);
    this.name = `Autodromo ${world.city.city}`;
    this.trackName = this.layout.name;
    this.root = new THREE.Group();
    world.root.add(this.root);
    this.people = [];
    this.crowd = { excite: 0 };
    this.racing = false;
    this.lastT = null;
    this.frame = 0;
    this._m = new THREE.Matrix4();
    this.tools = { signTexture, makeCanvas };
    // Zone occupate dall'ambientazione (tribune extra, porticciolo, palazzi): {x, z, hx, hz, ry}
    this.keepOut = [];
    this.themeStands = [];
    this.rng = seededRandom((world.seed ^ 0xa17d20) >>> 0);
    // Generatore dell'ambientazione, separato: non sposta nulla di quanto c'era già
    this.themeRng = seededRandom((world.seed ^ 0x7e3a11) >>> 0);
    this.buildTextures(makeCanvas, this.rng);
    this.buildMaterials(asphaltTextures, seededRandom);
    this.computeBarriers();
    this.planTheme();
    this.buildTrack();
    this.buildBarriers();
    this.buildPit();
    this.buildPitBuilding();
    this.buildTower(signTexture);
    this.buildGrandstands();
    this.buildGantry();
    this.buildPylon(makeCanvas);
    this.buildBillboards();
    this.buildLights();
    this.buildMarshals();
    this.buildTheme();
    this.buildFlagMarshal(makeCanvas);
    this.buildPaddock(signTexture);
    this.buildAccess();
    this.buildPeople();
    this.buildMap();
    // Ufficio Gare (retro della torre): iscrizioni, prove libere e Gran Premi (racing.js)
    this.officeSpot = {
      kind: 'circuit', x: CIRCUIT.office.x, z: CIRCUIT.office.z, r: 2.6,
      label: 'iscriverti alle gare (Ufficio Gare · F1 e MotoGP)',
      act: (g) => { if (g.racing) g.racing.office(); },
    };
    world.spots.push(this.officeSpot);
    this.taxiDoor = { id: 'circuit', type: 'circuit', name: this.name, x: 386.5, z: -461, nx: 0, nz: -1 };
    this.paddockSpawn = { x: 332, z: -485.6, facing: 0 };
    this.setTiming(null);
  }

  /* ---------- Utilità ---------- */
  /**
   * Collider statico (Cannon-es) del blocco; se è alto almeno 2 m aggiunge anche il suo volume invisibile agli
   * ostacoli della telecamera (world.collidables), così la visuale non passa dentro box, tribune, bisarche e hospitality.
   */
  solid(x, y, z, hx, hy, hz, rotY = 0, cam = true) {
    const body = this.world.addStaticBox(x, y, z, hx, hy, hz, rotY);
    if (cam && hy >= 1 && Math.max(hx, hz) >= 0.5) {
      const m = new THREE.Mesh(CAM_BOX, CAM_MAT);
      m.position.set(x, y, z);
      m.rotation.y = rotY;
      m.scale.set(hx * 2, hy * 2, hz * 2);
      m.updateMatrixWorld(true);
      this.world.collidables.push(m);
    }
    return body;
  }

  /** Punto a scostamento off (positivo = destra) dal campione i della mezzeria. */
  sidePoint(i, off) {
    const T = this.T;
    return { x: T.X[i] - T.TZ[i] * off, z: T.Z[i] + T.TX[i] * off };
  }

  /** Zone della corsia box e del raccordo d'ingresso (lato sinistro dell'ultima curva). */
  pitZone(x, z, side) {
    return inPitRect(x, z) || (side < 0 && inApronZone(x, z));
  }

  /** Asfalto della corsia box o del raccordo (nessun rallentamento fuori pista). */
  onPitAsphalt(x, z, off) {
    if (x > 284 && x < 598 && z > -519.2 && z < -503.5) return true;
    return off < 0 && inApronZone(x, z);
  }

  /** Superficie a scostamento off dal campione i: 'track', 'kerb', 'runoff', 'gravel' o 'grass'. */
  surfaceAt(i, off) {
    const W2 = CIRCUIT.W / 2, a = Math.abs(off), s = off >= 0 ? 1 : -1;
    if (a <= W2) return 'track';
    if (a <= W2 + CIRCUIT.kerbW && this.kerb[i]) return 'kerb';
    const gi = this.gravelIn[s][i];
    if (gi > 0 && a >= gi && a <= this.gravelOut[s][i] + 0.6) return 'gravel';
    if (a <= W2 + 3.2) return 'runoff';
    return 'grass';
  }

  /** Piazzola di partenza i (0 = pole, lato box). Le auto guardano verso ovest (-x). */
  gridSlot(i) {
    const G = CIRCUIT.grid;
    return { x: G.x0 + i * G.dx, z: G.z + (i % 2 === 0 ? G.dz : -G.dz), heading: -Math.PI / 2 };
  }

  /** Box della squadra davanti al garage (prove libere): in corsia box, muso verso l'uscita. */
  pitBox(team = PLAYER_TEAM) {
    const g = this.garages[team];
    return { x: g.cx, z: -506.6, heading: -Math.PI / 2 };
  }

  /** Punto libero fuori dalla pista e dalle barriere (torri faro, pali, commissari). */
  clearSpot(x, z, margin = 2) {
    const C = CIRCUIT, T = this.T;
    if (x < C.x0 + 4 || x > C.x1 - 4 || z < C.z0 + 4 || z > C.z1 - 4) return false;
    if (x > 278 && x < 604 && z > -523 && z < -458) return false; // box, torre e paddock
    if (x > 378 && x < 562 && z > -560 && z < -536) return false; // tribune principali
    if (x > 160 && x < 187 && z > -562 && z < -518) return false; // tribuna della curva 1
    for (const k of this.keepOut) {
      const dx = x - k.x, dz = z - k.z, c = Math.cos(k.ry), s = Math.sin(k.ry);
      if (Math.abs(dx * c - dz * s) < k.hx + margin && Math.abs(dx * s + dz * c) < k.hz + margin) return false;
    }
    for (let i = 0; i < T.N; i += 2) if ((T.X[i] - x) ** 2 + (T.Z[i] - z) ** 2 < 144) return false;
    const n = T.nearest(x, z);
    const s = n.off >= 0 ? 1 : -1;
    const bo = this.bar[s][n.i];
    if (bo > 0 && Math.abs(n.off) < bo + margin) return false;
    return Math.abs(n.off) > C.W / 2 + 6;
  }

  /**
   * Cerca un punto libero vicino al campione i0, oltre la barriera di `extra` metri (prima il lato esterno);
   * `fits(p, i)` facoltativo scarta i punti dove l'oggetto intero non starebbe.
   */
  findSpot(i0, extra, minGap, taken, fits = null) {
    const T = this.T, N = T.N;
    for (const di of [0, 5, -5, 10, -10, 16, -16, 24, -24, 32, -32]) {
      const i = (i0 + di + N) % N;
      const so = Math.sign(T.KS[i]) || 1;
      for (const s of [so, -so]) {
        const bo = this.bar[s][i];
        const off = (bo > 0 ? bo : CIRCUIT.W / 2 + 8) + extra;
        const p = this.sidePoint(i, s * off);
        if (!this.clearSpot(p.x, p.z, extra - 0.6)) continue;
        if (taken.some((t) => Math.hypot(t.x - p.x, t.z - p.z) < minGap)) continue;
        if (fits && !fits(p, i)) continue;
        return { x: p.x, z: p.z, i, s };
      }
    }
    return null;
  }

  /** Insegna su tela larga (rapporto w:h), tradotta come le altre insegne 3D. */
  wideSign(text, color, bg, w, h, upper = false) {
    const W = w < 3 ? 256 : 1024, H = Math.max(48, Math.round((W * h) / w));
    return canvasTex(this.tools.makeCanvas, W, H, (g) => {
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);
      const lw = Math.max(3, H * 0.05);
      g.strokeStyle = color;
      g.lineWidth = lw;
      g.strokeRect(lw, lw, W - lw * 2, H - lw * 2);
      let label = tr(text);
      if (upper) label = label.toUpperCase();
      g.fillStyle = color;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      fitText(g, label, W * 0.9, Math.round(H * 0.6), 700, W / 2, H / 2 + H * 0.03);
    });
  }

  signMesh(text, color, bg, w, h, x, y, z, ry = 0, upper = false) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.wideSign(text, color, bg, w, h, upper), toneMapped: false }));
    m.position.set(x, y, z);
    m.rotation.y = ry;
    this.root.add(m);
    return m;
  }

  /* ---------- Texture procedurali ---------- */
  buildTextures(makeCanvas, rng) {
    const speck = (g, w, h, n, cols, a = 0.25, size = 2) => {
      for (let i = 0; i < n; i++) {
        g.fillStyle = cols[Math.floor(rng() * cols.length)];
        g.globalAlpha = a * (0.5 + rng());
        g.fillRect(rng() * w, rng() * h, size, size);
      }
      g.globalAlpha = 1;
    };
    const clampWrap = (t) => { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; };
    // Ghiaia delle vie di fuga
    this.gravelTex = canvasTex(makeCanvas, 256, 256, (g) => {
      g.fillStyle = '#b9a98a'; g.fillRect(0, 0, 256, 256);
      speck(g, 256, 256, 6500, ['#8d7f66', '#d8cbb0', '#a6967a', '#6f6452', '#e8dcc4'], 0.55, 3);
    });
    // Cordoli a due colori secondo il tipo di tracciato (un periodo ogni 2 m)
    const [kerbA, kerbB] = TRACK_TYPES[this.type].kerb;
    this.kerbTex = canvasTex(makeCanvas, 32, 128, (g) => {
      g.fillStyle = kerbA; g.fillRect(0, 0, 32, 64);
      g.fillStyle = kerbB; g.fillRect(0, 64, 32, 64);
      g.fillStyle = 'rgba(0,0,0,0.14)'; g.fillRect(0, 58, 32, 6); g.fillRect(0, 122, 32, 6);
    });
    // Cemento (muri, tribune)
    this.concreteTex = canvasTex(makeCanvas, 256, 256, (g) => {
      g.fillStyle = '#cfcdc7'; g.fillRect(0, 0, 256, 256);
      speck(g, 256, 256, 3000, ['#a9a7a1', '#e2e0da', '#b5b3ad'], 0.3);
      g.strokeStyle = 'rgba(80,80,78,0.35)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, 1); g.lineTo(256, 1); g.moveTo(1, 0); g.lineTo(1, 256); g.stroke();
    });
    // Rete metallica (trasparente)
    this.fenceTex = canvasTex(makeCanvas, 64, 64, (g) => {
      g.clearRect(0, 0, 64, 64);
      g.strokeStyle = 'rgba(205,210,215,1)'; g.lineWidth = 2.5;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(64, 64); g.moveTo(64, 0); g.lineTo(0, 64); g.stroke();
    });
    // Pneumatici impilati (4 per pila)
    this.tyreTex = canvasTex(makeCanvas, 64, 128, (g) => {
      for (let k = 0; k < 4; k++) {
        g.fillStyle = '#18181a'; g.fillRect(0, k * 32, 64, 32);
        g.fillStyle = '#2c2c30'; g.fillRect(0, k * 32 + 5, 64, 7);
        g.fillStyle = '#060607'; g.fillRect(0, k * 32 + 27, 64, 5);
      }
    });
    // Nastro di protezione delle barriere di pneumatici
    this.beltTex = canvasTex(makeCanvas, 128, 32, (g) => {
      g.fillStyle = '#d8202a'; g.fillRect(0, 0, 64, 32);
      g.fillStyle = '#f2f2ee'; g.fillRect(64, 0, 64, 32);
    });
    // Lastre di cemento del paddock
    this.paveTex = canvasTex(makeCanvas, 256, 256, (g) => {
      g.fillStyle = '#b8b6b0'; g.fillRect(0, 0, 256, 256);
      speck(g, 256, 256, 2200, ['#9a9892', '#d0cec8', '#a8a6a0'], 0.25);
      g.strokeStyle = 'rgba(70,70,68,0.45)'; g.lineWidth = 2;
      for (let k = 0; k <= 256; k += 128) { g.beginPath(); g.moveTo(0, k); g.lineTo(256, k); g.moveTo(k, 0); g.lineTo(k, 256); g.stroke(); }
    });
    // Scacchi del traguardo
    this.checkerTex = canvasTex(makeCanvas, 64, 512, (g) => {
      for (let i = 0; i < 2; i++) for (let j = 0; j < 16; j++) { g.fillStyle = (i + j) % 2 ? '#111111' : '#f4f4f4'; g.fillRect(i * 32, j * 32, 32, 32); }
    });
    // Sponsor: 8 strisce 1024×128
    this.sponsorTex = clampWrap(canvasTex(makeCanvas, 1024, 1024, (g) => {
      SPONSORS.forEach((s, k) => {
        const y = k * 128;
        g.fillStyle = s.bg; g.fillRect(0, y, 1024, 128);
        g.fillStyle = s.fg; g.globalAlpha = 0.18;
        for (let x = -60; x < 1024; x += 90) { g.beginPath(); g.moveTo(x, y + 128); g.lineTo(x + 40, y + 128); g.lineTo(x + 100, y); g.lineTo(x + 60, y); g.closePath(); g.fill(); }
        g.globalAlpha = 1;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        fitText(g, s.text, 900, 92, 800, 512, y + 68);
      });
    }));
    // Squadre: fondali dei garage (5×2 caselle) e insegne (10 strisce)
    this.teamWallTex = clampWrap(canvasTex(makeCanvas, 2048, 1024, (g) => {
      TEAMS.forEach((t, i) => {
        const x = (i % 5) * 409.6, y = Math.floor(i / 5) * 512, w = 409.6, h = 512;
        g.fillStyle = hex(t.color); g.fillRect(x, y, w, h);
        g.save();
        g.beginPath(); g.rect(x, y, w, h); g.clip();
        g.fillStyle = hex(t.accent); g.globalAlpha = 0.9;
        g.beginPath(); g.moveTo(x - 40, y + h * 0.66); g.lineTo(x + w + 40, y + h * 0.4); g.lineTo(x + w + 40, y + h * 0.5); g.lineTo(x - 40, y + h * 0.76); g.closePath(); g.fill();
        g.restore();
        g.globalAlpha = 1;
        g.fillStyle = ink(t.color); g.textAlign = 'center'; g.textBaseline = 'middle';
        fitText(g, t.name.toUpperCase(), w * 0.86, 62, 800, x + w / 2, y + h * 0.24);
        g.globalAlpha = 0.92;
        fitText(g, t.code, w * 0.8, 120, 900, x + w / 2, y + h * 0.86);
        g.globalAlpha = 1;
        g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 6; g.strokeRect(x + 3, y + 3, w - 6, h - 6);
      });
    }));
    this.teamBoardTex = clampWrap(canvasTex(makeCanvas, 1024, 1024, (g) => {
      TEAMS.forEach((t, i) => {
        const y = i * 102.4;
        g.fillStyle = '#121418'; g.fillRect(0, y, 1024, 102.4);
        g.fillStyle = hex(t.color); g.fillRect(0, y, 120, 102.4);
        g.fillStyle = hex(t.accent); g.fillRect(120, y, 14, 102.4);
        g.fillStyle = ink(t.color); g.textAlign = 'center'; g.textBaseline = 'middle';
        fitText(g, t.code, 110, 52, 900, 60, y + 54);
        g.fillStyle = '#ffffff';
        fitText(g, t.name.toUpperCase(), 840, 64, 800, 585, y + 55);
      });
    }));
  }

  buildMaterials(asphaltTextures, seededRandom) {
    const asph = asphaltTextures(seededRandom((this.world.seed ^ 0xa5f1) >>> 0), 1);
    const flat = (o) => new THREE.MeshStandardMaterial({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...o });
    this.asphaltMat = new THREE.MeshStandardMaterial({
      map: asph.map, normalMap: asph.normalMap, roughnessMap: asph.roughnessMap, color: 0xa9a9a9, roughness: 1,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    });
    const rep = (t, x, y) => { const c = t.clone(); c.repeat.set(x, y); c.needsUpdate = true; return c; };
    this.mats = {
      paint: flat({ color: 0xf2f2ee, roughness: 0.6 }),
      yellow: flat({ color: 0xf2c200, roughness: 0.6 }),
      rubberLine: flat({ color: 0x0c0c0e, roughness: 0.5, transparent: true, opacity: 0.22, depthWrite: false }),
      kerb: flat({ map: this.kerbTex, roughness: 0.55 }),
      green: new THREE.MeshStandardMaterial({ color: 0x2f7d4a, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
      gravel: new THREE.MeshStandardMaterial({ map: this.gravelTex, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
      checker: flat({ map: this.checkerTex, roughness: 0.6 }),
      concrete: new THREE.MeshStandardMaterial({ map: this.concreteTex, color: 0xe2e0da, roughness: 0.9, side: THREE.DoubleSide }),
      concreteBox: new THREE.MeshStandardMaterial({ map: rep(this.concreteTex, 6, 1), color: 0xdad8d2, roughness: 0.9 }),
      // Sopraelevata delle paraboliche (lastre di cemento)
      banking: new THREE.MeshStandardMaterial({ map: this.concreteTex, color: 0xb9b6ae, roughness: 0.93 }),
      fence: new THREE.MeshStandardMaterial({ map: this.fenceTex, color: 0xd8dde2, alphaTest: 0.35, side: THREE.DoubleSide, metalness: 0.5, roughness: 0.45 }),
      rail: std(0xc7ccd2, { roughness: 0.28, metalness: 0.9, side: THREE.DoubleSide }),
      belt: new THREE.MeshStandardMaterial({ map: this.beltTex, roughness: 0.6, side: THREE.DoubleSide }),
      tyre: new THREE.MeshStandardMaterial({ map: this.tyreTex, roughness: 0.92 }),
      white: std(0xeeeeea, { roughness: 0.55 }),
      dark: std(0x24272c, { roughness: 0.6, metalness: 0.3 }),
      black: std(0x0c0d10, { roughness: 0.5 }),
      steel: std(0x8d949c, { roughness: 0.35, metalness: 0.85 }),
      roof: std(0xdfe3e6, { roughness: 0.5, metalness: 0.4 }),
      epoxy: std(0x9aa0a6, { roughness: 0.22, metalness: 0.05 }),
      rubber: std(0x141416, { roughness: 0.95 }),
      orange: std(0xff6a00, { roughness: 0.6 }),
      red: std(0xb3122a, { roughness: 0.9 }),
      podium: std(0xf2f2ee, { roughness: 0.4 }),
      screen: new THREE.MeshStandardMaterial({ color: 0x0b1a2a, emissive: 0x2a6fd6, emissiveIntensity: 0.6, roughness: 0.3 }),
      garageLight: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf4f8ff, emissiveIntensity: 1.4 }),
      // Torri faro e pali: si accendono di sera (update)
      lamp: new THREE.MeshStandardMaterial({ color: 0xfafcff, emissive: 0xfff4dc, emissiveIntensity: 0 }),
      glass: new THREE.MeshStandardMaterial({ color: 0x1b2833, roughness: 0.1, metalness: 0.6, emissive: 0x8a7350, emissiveIntensity: 0 }),
      railGlass: new THREE.MeshStandardMaterial({ color: 0xcfe4ec, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }),
      pave: new THREE.MeshStandardMaterial({ map: rep(this.paveTex, 72, 6), roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
      sponsor: new THREE.MeshStandardMaterial({ map: this.sponsorTex, roughness: 0.6 }),
      sponsorSide: new THREE.MeshStandardMaterial({ map: this.sponsorTex, roughness: 0.6, side: THREE.DoubleSide }),
      teamWall: new THREE.MeshStandardMaterial({ map: this.teamWallTex, roughness: 0.6 }),
      teamBoard: new THREE.MeshStandardMaterial({ map: this.teamBoardTex, roughness: 0.5, emissive: 0xffffff, emissiveMap: this.teamBoardTex, emissiveIntensity: 0.25 }),
      banner: new THREE.MeshStandardMaterial({ map: this.teamWallTex, roughness: 0.8, side: THREE.DoubleSide }),
    };
    this.world.windowMaterials.push(this.mats.glass);
    this.teamMats = TEAMS.map((t) => std(t.color, { roughness: 0.4, metalness: 0.25 }));
    this.accentMats = TEAMS.map((t) => std(t.accent, { roughness: 0.45, metalness: 0.2 }));
  }

  /* ---------- Barriere: scostamento dalla mezzeria per lato (-1 = assente) ---------- */
  computeBarriers() {
    const T = this.T, N = T.N;
    this.bar = { [-1]: new Float32Array(N), [1]: new Float32Array(N) };
    for (const s of [-1, 1]) {
      const base = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        const k = T.KS[i];
        const outside = Math.sign(k) === s;
        base[i] = 10 + (outside ? clamp((Math.abs(k) - 1 / 300) * 650, 0, 8.5) : 0);
      }
      const mx = new Float32Array(N);
      for (let i = 0; i < N; i++) { let m = 0; for (let d = -10; d <= 10; d++) m = Math.max(m, base[(i + d + N) % N]); mx[i] = m; }
      const off = this.bar[s];
      for (let i = 0; i < N; i++) { let a = 0; for (let d = -6; d <= 6; d++) a += mx[(i + d + N) % N]; off[i] = a / 13; }
      // Niente pieghe all'interno delle curve strette (o tra due tratti vicini): la barriera resta più vicina alla sua
      // pista che a ogni altro punto della mezzeria; se serve accorciarla, il lato intero viene raccordato
      const nearD = (o, i) => {
        const p = this.sidePoint(i, s * o);
        let m = Infinity;
        for (let j = 0; j < N; j++) { const d = (T.X[j] - p.x) ** 2 + (T.Z[j] - p.z) ** 2; if (d < m) m = d; }
        return Math.sqrt(m);
      };
      let folded = false;
      for (let i = 0; i < N; i++) {
        let o = off[i];
        if (nearD(o, i) >= o - 1.5) continue;
        while (o > CIRCUIT.W / 2 + 4 && nearD(o, i) < o - 1.5) o -= 0.25;
        off[i] = o;
        folded = true;
      }
      if (folded) {
        const ero = new Float32Array(N);
        for (let i = 0; i < N; i++) { let m = Infinity; for (let d = -4; d <= 4; d++) m = Math.min(m, off[(i + d + N) % N]); ero[i] = m; }
        for (let i = 0; i < N; i++) { let a = 0; for (let d = -4; d <= 4; d++) a += ero[(i + d + N) % N]; off[i] = a / 9; }
      }
      // Niente barriera dentro la corsia box o troppo vicino a un altro tratto della pista
      for (let i = 0; i < N; i++) {
        const p = this.sidePoint(i, s * off[i]);
        if (inPitRect(p.x, p.z)) { off[i] = -1; continue; }
        for (let j = 0; j < N; j++) {
          const di = Math.min(Math.abs(i - j), N - Math.abs(i - j));
          if (di <= 30) continue;
          if ((T.X[j] - p.x) ** 2 + (T.Z[j] - p.z) ** 2 < 90.25) { off[i] = -1; break; }
        }
      }
    }
    // Paraboliche (solo circuiti veloci): all'esterno dei curvoni (raggio 21-130 m, almeno 36 m di curva) la via di
    // fuga diventa una sopraelevata in cemento che sale fino al muro; quota raccordata agli estremi.
    this.bank = { [-1]: new Float32Array(N), [1]: new Float32Array(N) };
    if (this.type !== 'veloce') return;
    const from = CIRCUIT.W / 2 + 3.2;
    for (const s of [-1, 1]) {
      const flags = new Array(N);
      for (let i = 0; i < N; i++) {
        const k = T.KS[i], a = Math.abs(k);
        flags[i] = Math.sign(k) === s && a > 1 / 130 && a < 1 / 21 && this.bar[s][i] > from + 2.5;
      }
      for (const [i0, cnt] of runsOf(flags)) {
        if (cnt < 18 || cnt >= N) continue;
        for (let k = 0; k < cnt; k++) {
          const edge = Math.min(k, cnt - 1 - k);
          this.bank[s][(i0 + k) % N] = 3.2 * smoothstep(edge, 0, 9);
        }
      }
    }
  }

  /* ---------- Pista: asfalto, traiettoria gommata, linee, cordoli, vie di fuga, traguardo, griglia ---------- */
  buildTrack() {
    const T = this.T, N = T.N, W = CIRCUIT.W, KW = CIRCUIT.kerbW, root = this.root;
    const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; root.add(m); return m; };
    const ring = [[0, N]];
    add(ribbon(T, ring, -W / 2, W / 2, 0.04, 0.04, 12, 1), this.asphaltMat);
    add(ribbon(T, ring, (i) => T.LINE[i] - 0.9, (i) => T.LINE[i] + 0.9, 0.046, 0.046, 12, 1), this.mats.rubberLine);
    add(ribbon(T, ring, -W / 2 + 0.08, -W / 2 + 0.33, 0.05, 0.05, 4, 1), this.mats.paint);
    add(ribbon(T, ring, W / 2 - 0.33, W / 2 - 0.08, 0.05, 0.05, 4, 1), this.mats.paint);
    // Cordoli nelle curve (entrambi i lati), leggermente rialzati verso l'esterno
    const kerb = new Array(N).fill(false);
    for (let i = 0; i < N; i++) if (Math.abs(T.KS[i]) > 1 / 160) for (let d = -5; d <= 5; d++) kerb[(i + d + N) % N] = true;
    this.kerb = kerb;
    const kr = runsOf(kerb);
    if (kr.length && kr[0][1] < N) {
      add(ribbon(T, kr, -W / 2 - KW, -W / 2, 0.08, 0.052, 2, 1), this.mats.kerb);
      add(ribbon(T, kr, W / 2, W / 2 + KW, 0.052, 0.08, 2, 1), this.mats.kerb);
    }
    // Fascia verde asfaltata oltre i bordi e ghiaia all'esterno delle curve
    this.gravelIn = { [-1]: new Float32Array(N), [1]: new Float32Array(N) };
    this.gravelOut = { [-1]: new Float32Array(N), [1]: new Float32Array(N) };
    const from = W / 2 + 3.2;
    for (const s of [-1, 1]) {
      const green = new Array(N).fill(false);
      for (let i = 0; i < N; i++) { const p = this.sidePoint(i, s * (W / 2 + 1.6)); green[i] = !this.pitZone(p.x, p.z, s); }
      const gr = runsOf(green);
      if (gr.length) add(s < 0 ? ribbon(T, gr, -from, -W / 2, 0.036, 0.036, 6, 1) : ribbon(T, gr, W / 2, from, 0.036, 0.036, 6, 1), this.mats.green);
      const to = (i) => (this.bar[s][i] > 0 ? Math.max(from + 1.5, this.bar[s][i] - 1.2) : from + 3);
      const gv = new Array(N).fill(false);
      for (let i = 0; i < N; i++) {
        if (!(Math.abs(T.KS[i]) > 1 / 90 && Math.sign(T.KS[i]) === s)) continue;
        for (let d = -8; d <= 8; d++) gv[(i + d + N) % N] = true;
      }
      for (let i = 0; i < N; i++) {
        if (!gv[i]) continue;
        const p = this.sidePoint(i, s * to(i)), q = this.sidePoint(i, s * from);
        if (this.bank[s][i] > 0 || this.pitZone(p.x, p.z, s) || this.pitZone(q.x, q.z, s)) { gv[i] = false; continue; }
        this.gravelIn[s][i] = from;
        this.gravelOut[s][i] = to(i);
      }
      const vr = runsOf(gv);
      if (vr.length && vr[0][1] < N) add(s < 0 ? ribbon(T, vr, (i) => -to(i), -from, 0.032, 0.032, 5, 2) : ribbon(T, vr, from, (i) => to(i), 0.032, 0.032, 5, 2), this.mats.gravel);
      // Parabolica: lastre di cemento inclinate dalla fine della fascia verde al muro in cima
      const br = runsOf(Array.from(this.bank[s], (h) => h > 0));
      if (br.length && br[0][1] < N) {
        const top = (i) => Math.max(0.034, this.bank[s][i]);
        add(s < 0 ? ribbon(T, br, (i) => -this.bar[s][i], -from, top, 0.034, 8, 1) : ribbon(T, br, from, (i) => this.bar[s][i], 0.034, top, 8, 1), this.mats.banking);
      }
    }
    // Traguardo a scacchi e piazzole della griglia (segni a "[" davanti a ogni posizione)
    const b = new Batch();
    b.add(this.mats.checker, new THREE.PlaneGeometry(1.5, W), CIRCUIT.startX, 0.052, CIRCUIT.grid.z, -Math.PI / 2, 0, 0);
    for (let i = 0; i < 10; i++) {
      const g = this.gridSlot(i);
      const fx = g.x - 1.7;
      b.add(this.mats.paint, new THREE.PlaneGeometry(0.18, 2.3), fx, 0.052, g.z, -Math.PI / 2, 0, 0);
      for (const sz of [-1, 1]) b.add(this.mats.paint, new THREE.PlaneGeometry(1.4, 0.14), fx + 0.7, 0.052, g.z + sz * 1.08, -Math.PI / 2, 0, 0);
    }
    b.build(root, false);
  }

  /* ---------- Muri con reti, guard-rail e barriere di pneumatici (con collisioni) ---------- */
  buildBarriers() {
    const T = this.T, N = T.N, root = this.root;
    const wallAcc = newAcc(), railAcc = newAcc(), fenceAcc = newAcc(), beltAcc = newAcc();
    const posts = new Batch();
    const tyres = [];
    // Cittadino: muri con reti su tutto il giro; tecnico: più barriere di pneumatici nelle curve strette
    const street = this.type === 'cittadino';
    const tyreK = this.type === 'tecnico' ? 1 / 45 : 1 / 32;
    const fenced = (p) => street || (Math.abs(p.z + 525) < 16 && p.x > 250 && p.x < 600) || p.x < 200;
    const from = CIRCUIT.W / 2 + 3.2;
    for (const s of [-1, 1]) {
      const off = this.bar[s];
      const runs = runsOf(Array.from(off, (o) => o > 0));
      for (const [i0, cnt] of runs) {
        const n = cnt === N ? N + 1 : cnt;
        if (n < 2) continue;
        const P = [], I = [], types = [], fence = [], H = [], D = [];
        for (let k = 0; k < n; k++) {
          const i = (i0 + k) % N;
          const p = this.sidePoint(i, s * off[i]);
          P.push(p);
          I.push({ x: s * T.TZ[i], z: -s * T.TX[i] });
          const bank = this.bank[s][i] > 0;
          const tyre = !bank && Math.abs(T.KS[i]) > tyreK && Math.sign(T.KS[i]) === s;
          const f = !bank && fenced(p);
          types.push(bank ? 'bank' : tyre ? 'tyre' : f ? 'wall' : 'armco');
          fence.push(f);
          H.push(this.bank[s][i]);
          D.push(Math.max(0, off[i] - from));
        }
        // Tratti dello stesso tipo (condividono il punto di confine)
        let a = 0;
        while (a < n - 1) {
          let e = a + 1;
          while (e < n - 1 && types[e] === types[a]) e++;
          this.barrierPiece(types[a], P.slice(a, e + 1), I.slice(a, e + 1), { wallAcc, railAcc, beltAcc, fenceAcc, posts, tyres, H: H.slice(a, e + 1), D: D.slice(a, e + 1) });
          a = e;
        }
        // Reti di protezione vicino alle tribune
        a = 0;
        while (a < n) {
          if (!fence[a]) { a++; continue; }
          let e = a;
          while (e + 1 < n && fence[e + 1]) e++;
          if (e > a) {
            const FP = P.slice(a, e + 1).map((p, k) => ({ x: p.x - I[a + k].x * 0.15, z: p.z - I[a + k].z * 0.15 }));
            stripInto(fenceAcc, FP, 1.1, 4.3, 0.32, 0.32);
            along(FP, 4, (x, z) => posts.box(this.mats.steel, 0.1, 3.3, 0.1, x, 2.7, z));
          }
          a = e + 1;
        }
      }
    }
    const mesh = (acc, mat, shadow = true) => {
      if (!acc.idx.length) return;
      const m = new THREE.Mesh(accGeometry(acc), mat);
      m.castShadow = shadow;
      m.receiveShadow = true;
      root.add(m);
    };
    mesh(wallAcc, this.mats.concrete);
    mesh(railAcc, this.mats.rail);
    mesh(fenceAcc, this.mats.fence, false);
    mesh(beltAcc, this.mats.belt);
    posts.build(root);
    if (tyres.length) {
      const geo = new THREE.CylinderGeometry(0.33, 0.33, 1.0, 12);
      geo.translate(0, 0.5, 0);
      const im = new THREE.InstancedMesh(geo, this.mats.tyre, tyres.length);
      const m = this._m;
      tyres.forEach((t, k) => { m.makeRotationY(t.r); m.setPosition(t.x, 0.02, t.z); im.setMatrixAt(k, m); });
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = true;
      im.receiveShadow = true;
      root.add(im);
    }
  }

  barrierPiece(type, P, I, { wallAcc, railAcc, beltAcc, fenceAcc, posts, tyres, H, D }) {
    if (P.length < 2) return;
    const lerpI = (k, t) => ({ x: I[k].x + (I[k + 1].x - I[k].x) * t, z: I[k].z + (I[k + 1].z - I[k].z) * t });
    if (type === 'bank') {
      // Parabolica: parapetto in cima alla sopraelevata (con rete), parete posteriore fino a terra;
      // collisione al piede della sopraelevata (le auto restano sulla pista piana) e lungo il muro posteriore
      const outer = P.map((p, k) => ({ x: p.x - I[k].x * 0.4, z: p.z - I[k].z * 0.4 }));
      const top = (k) => H[k] + 1.0;
      stripInto(wallAcc, P, (k) => H[k], top, 4, 4);
      stripInto(wallAcc, outer, 0, top, 4, 4);
      capInto(wallAcc, P, outer, top, 4);
      const FP = P.map((p, k) => ({ x: p.x - I[k].x * 0.2, z: p.z - I[k].z * 0.2 }));
      stripInto(fenceAcc, FP, top, (k) => H[k] + 3.4, 0.32, 0.32);
      along(FP, 4, (x, z, k, t) => {
        const h = H[k] + (H[Math.min(H.length - 1, k + 1)] - H[k]) * t;
        posts.box(this.mats.steel, 0.1, 2.5, 0.1, x, h + 2.2, z);
      });
      const toe = P.map((p, k) => ({ x: p.x + I[k].x * D[k], z: p.z + I[k].z * D[k] }));
      this.chordColliders(toe, I, 0.5, -0.5, 0.7);
      this.chordColliders(P, I, 0.4, -0.2, (Math.max(...H) + 1) / 2);
      return;
    }
    if (type === 'wall') {
      const outer = P.map((p, k) => ({ x: p.x - I[k].x * 0.32, z: p.z - I[k].z * 0.32 }));
      stripInto(wallAcc, P, 0, 1.1, 4, 4);
      stripInto(wallAcc, outer, 0, 1.1, 4, 4);
      capInto(wallAcc, P, outer, 1.1, 4);
      this.chordColliders(P, I, 0.5, -0.4);
      return;
    }
    // Guard-rail a doppia lama con montanti (anche dietro le pile di pneumatici)
    stripInto(railAcc, P, 0.42, 0.72, 4, 1);
    stripInto(railAcc, P, 0.78, 1.08, 4, 1);
    along(P, 2, (x, z, k, t) => { const i = lerpI(k, t); posts.box(this.mats.steel, 0.1, 1.05, 0.12, x - i.x * 0.12, 0.52, z - i.z * 0.12, Math.atan2(i.x, i.z)); });
    if (type === 'armco') {
      this.chordColliders(P, I, 0.5, -0.35);
      return;
    }
    // Barriera di pneumatici: due file di pile davanti al guard-rail, nastro di protezione verso la pista
    along(P, 0.68, (x, z, k, t) => {
      const i = lerpI(k, t), r = Math.atan2(i.x, i.z);
      tyres.push({ x: x + i.x * 0.42, z: z + i.z * 0.42, r });
      tyres.push({ x: x + i.x * 1.06, z: z + i.z * 1.06, r });
    });
    const belt = P.map((p, k) => ({ x: p.x + I[k].x * 1.42, z: p.z + I[k].z * 1.42 }));
    stripInto(beltAcc, belt, 0.03, 1.02, 3, 1);
    this.chordColliders(P, I, 0.9, 0.7);
  }

  /** Collisioni delle barriere: tratti rettilinei (max 16 m, scarto 25 cm) come scatole ruotate (mezza altezza h). */
  chordColliders(P, I, thick, shift, h = 0.65) {
    let a = 0;
    while (a < P.length - 1) {
      let b = a + 1;
      while (b + 1 < P.length) {
        const c = b + 1;
        const dx = P[c].x - P[a].x, dz = P[c].z - P[a].z, len = Math.hypot(dx, dz);
        if (len > 16) break;
        let ok = true;
        for (let m = a + 1; m < c; m++) {
          const ex = P[m].x - P[a].x, ez = P[m].z - P[a].z;
          if (Math.abs(ex * dz - ez * dx) / len > 0.25) { ok = false; break; }
        }
        if (!ok) break;
        b = c;
      }
      const dx = P[b].x - P[a].x, dz = P[b].z - P[a].z, len = Math.hypot(dx, dz);
      if (len > 0.05) {
        const ix = (I[a].x + I[b].x) / 2, iz = (I[a].z + I[b].z) / 2;
        const cx = (P[a].x + P[b].x) / 2 + ix * shift, cz = (P[a].z + P[b].z) / 2 + iz * shift;
        this.solid(cx, h, cz, thick, h, len / 2 + 0.2, Math.atan2(dx, dz));
      }
      a = b;
    }
  }

  /* ---------- Corsia box: asfalto, raccordo, muretto con rete e striscioni, segnaletica, postazioni ---------- */
  buildPit() {
    const C = CIRCUIT, Pt = C.pit, T = this.T, world = this.world, root = this.root;
    const flat = new Batch();
    const pz0 = Pt.z0 - 0.05;
    flat.add(this.asphaltMat, new THREE.PlaneGeometry(Pt.x1 - Pt.x0, Pt.z1 - pz0), (Pt.x0 + Pt.x1) / 2, 0.036, (pz0 + Pt.z1) / 2, -Math.PI / 2, 0, 0, [(Pt.x1 - Pt.x0) / 12, (Pt.z1 - pz0) / 12]);
    // Linee: corsia veloce / zona di lavoro, bordo del muretto, piazzole gialle davanti ai garage
    flat.add(this.mats.paint, new THREE.PlaneGeometry(288, 0.15), 440, 0.05, -509.2, -Math.PI / 2, 0, 0);
    flat.add(this.mats.paint, new THREE.PlaneGeometry(Pt.wallX1 - Pt.wallX0, 0.12), (Pt.wallX0 + Pt.wallX1) / 2, 0.05, -515.6, -Math.PI / 2, 0, 0);
    flat.build(root, false);
    // Raccordo d'ingresso: tra il bordo sinistro dell'ultima curva e la corsia box
    const edge = [];
    for (let k = T.N - 90; k < T.N; k++) {
      const e = this.sidePoint(k, -C.W / 2);
      if (e.x <= 598 && e.z < -519.1) edge.push(e);
    }
    if (edge.length > 2) {
      const shape = new THREE.Shape();
      shape.moveTo(598, 519.05);
      shape.lineTo(598, -edge[0].z);
      for (const e of edge) shape.lineTo(e.x, -e.z);
      shape.lineTo(edge[edge.length - 1].x, 519.05);
      shape.closePath();
      const geo = new THREE.ShapeGeometry(shape);
      geo.rotateX(-Math.PI / 2);
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 12, uv.getY(i) / 12);
      const apron = new THREE.Mesh(geo, this.asphaltMat);
      apron.position.y = 0.04;
      apron.receiveShadow = true;
      root.add(apron);
    }
    const b = new Batch();
    // Muretto dei box con rete e striscioni degli sponsor verso la pista
    const wl = Pt.wallX1 - Pt.wallX0, wx = (Pt.wallX0 + Pt.wallX1) / 2;
    b.box(this.mats.concreteBox, wl, 1.1, 0.5, wx, 0.55, Pt.wallZ, 0, [wl / 8, 1]);
    this.solid(wx, 0.9, Pt.wallZ, wl / 2, 0.9, 0.25);
    const fenceAcc = newAcc();
    stripInto(fenceAcc, [{ x: Pt.wallX0, z: Pt.wallZ }, { x: Pt.wallX1, z: Pt.wallZ }], 1.1, 3.6, 0.32, 0.32);
    const fm = new THREE.Mesh(accGeometry(fenceAcc), this.mats.fence);
    root.add(fm);
    for (let x = Pt.wallX0; x <= Pt.wallX1; x += 5) b.box(this.mats.steel, 0.08, 2.5, 0.08, x, 2.35, Pt.wallZ + 0.05);
    for (let k = 0; k < 10; k++) {
      const x = 318 + k * 25.6, t = k % 8;
      b.add(this.mats.sponsor, atlasPlane(9, 1.1, 0, 1 - (t + 1) / 8, 1, 1 - t / 8), x, 1.75, Pt.wallZ - 0.3, 0, Math.PI, 0);
    }
    // Muri di chiusura della corsia box (lato paddock e testate)
    const wallBox = (x0, z0, x1, z1) => {
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = Math.max(0.3, x1 - x0), d = Math.max(0.3, z1 - z0);
      b.box(this.mats.concreteBox, w, 1.1, d, cx, 0.55, cz);
      this.solid(cx, 0.9, cz, w / 2, 0.9, d / 2);
    };
    wallBox(284, -503.65, 318, -503.35);
    wallBox(548, -503.65, 598, -503.35);
    wallBox(283.85, -515, 284.15, -503.5);
    wallBox(597.85, -521.5, 598.15, -503.5);
    b.build(root);
    // Cartello del limite di velocità all'ingresso della corsia
    this.signMesh('PIT LANE 60', '#111111', 'rgba(248,248,244,0.98)', 2.6, 0.9, 598.5, 3.4, -520.8, Math.PI / 2);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 8), this.mats.steel);
    post.position.set(598.4, 2.2, -520.8);
    root.add(post);
  }

  /* ---------- Fabbricato dei box: 10 garage, piano hospitality vetrato, terrazza, insegne delle squadre ---------- */
  buildPitBuilding() {
    const B = CIRCUIT.building, world = this.world, root = this.root;
    const FRONT = B.z0, BACK = B.back, REAR = B.z1, H1 = 5.2, H2 = 9.4;
    const b = new Batch(), flat = new Batch();
    this.garages = [];
    const partitions = [];
    for (let i = 0; i < 10; i++) {
      const x0 = i < 5 ? B.x0 + i * 19.4 : B.passage[1] + (i - 5) * 19.4;
      const x1 = x0 + 19.4, cx = (x0 + x1) / 2;
      this.garages.push({ i, x0, x1, cx, team: TEAMS[i] });
      partitions.push(x0);
      if (i === 4 || i === 9) partitions.push(x1);
      // Pavimento in resina, fascia della squadra, fondale con il nome
      flat.add(this.mats.epoxy, new THREE.PlaneGeometry(19, BACK - FRONT), cx, 0.045, (FRONT + BACK) / 2, -Math.PI / 2, 0, 0);
      flat.add(this.teamMats[i], new THREE.PlaneGeometry(17, 0.5), cx, 0.05, BACK - 0.8, -Math.PI / 2, 0, 0);
      const col = i % 5, row = Math.floor(i / 5);
      b.add(this.mats.teamWall, atlasPlane(19, H1 - 0.2, col / 5, 1 - (row + 1) / 2, (col + 1) / 5, 1 - row / 2), cx, (H1 - 0.2) / 2, BACK - 0.03, 0, Math.PI, 0);
      // Luci del soffitto, serranda avvolta, armadi degli attrezzi, pile di gomme
      for (let k = 0; k < 3; k++) b.box(this.mats.garageLight, 0.3, 0.06, 7.2, x0 + 4 + k * 5.7, H1 - 0.05, (FRONT + BACK) / 2);
      b.box(this.mats.dark, 19, 0.55, 0.55, cx, H1 - 0.3, FRONT + 0.3);
      for (const sx of [-1, 1]) {
        const ax = cx + sx * 6.2;
        b.box(this.teamMats[i], 3.2, 1.0, 0.62, ax, 0.5, BACK - 0.45);
        b.box(this.mats.dark, 3.24, 0.05, 0.66, ax, 1.02, BACK - 0.45);
        this.solid(ax, 0.5, BACK - 0.45, 1.6, 0.5, 0.31);
      }
      for (const [px, pz] of [[x0 + 1.1, BACK - 1.6], [x0 + 1.1, BACK - 2.4], [x1 - 1.1, BACK - 2.0]]) {
        for (let k = 0; k < 4; k++) b.cyl(this.mats.rubber, 0.33, 0.33, 0.3, 14, px, 0.15 + k * 0.31, pz);
        b.cyl(this.accentMats[i], 0.335, 0.335, 0.1, 14, px, 1.28, pz);
      }
      this.solid(x0 + 1.1, 0.65, BACK - 2.0, 0.4, 0.65, 0.8);
      // Insegna della squadra sulla fascia sopra il garage
      b.add(this.mats.teamBoard, atlasPlane(16, 1.1, 0, 1 - (i + 1) / 10, 1, 1 - i / 10), cx, 5.9, FRONT - 0.32, 0, Math.PI, 0);
      // Postazione della squadra sul muretto (lato corsia)
      const pz = -515.3;
      b.box(this.teamMats[i], 3.6, 1.3, 1.3, cx, 1.75, pz);
      b.box(this.mats.dark, 4.0, 0.15, 1.6, cx, 2.95, pz);
      for (const sx of [-1.8, 1.8]) b.box(this.mats.dark, 0.1, 2.9, 0.1, cx + sx, 1.45, pz + 0.6);
      for (const sx of [-0.65, 0.65]) b.add(this.mats.screen, new THREE.PlaneGeometry(0.9, 0.55), cx + sx, 2.65, pz + 0.66);
      this.solid(cx, 1.5, pz, 1.8, 1.5, 0.65);
    }
    // Pareti divisorie (anche ai lati del passaggio verso il paddock)
    for (const x of partitions) {
      b.box(this.mats.white, 0.3, H1, BACK - FRONT, x, H1 / 2, (FRONT + BACK) / 2);
      this.solid(x, H1 / 2, (FRONT + BACK) / 2, 0.15, H1 / 2, (BACK - FRONT) / 2);
    }
    // Corpo posteriore (uffici e magazzini) diviso dal passaggio; pavimento del passaggio
    for (const [x0, x1] of [[B.x0, B.passage[0]], [B.passage[1], B.x1]]) {
      const cx = (x0 + x1) / 2;
      b.box(this.mats.white, x1 - x0, H1, REAR - BACK, cx, H1 / 2, (BACK + REAR) / 2);
      this.solid(cx, H1 / 2, (BACK + REAR) / 2, (x1 - x0) / 2, H1 / 2, (REAR - BACK) / 2);
      for (let x = x0 + 9.7; x < x1; x += 19.4) b.add(this.mats.dark, new THREE.PlaneGeometry(3, 3), x, 1.5, REAR + 0.03);
    }
    flat.add(this.paveMaterial(), new THREE.PlaneGeometry(B.passage[1] - B.passage[0], REAR - FRONT), (B.passage[0] + B.passage[1]) / 2, 0.045, (FRONT + REAR) / 2, -Math.PI / 2, 0, 0, [1, 2]);
    // Piano superiore: volume, fascia delle insegne, vetrata continua, tetto con terrazza
    const len = B.x1 - B.x0, mx = (B.x0 + B.x1) / 2;
    b.box(this.mats.white, len, H2 - H1, REAR - FRONT - 0.2, mx, (H1 + H2) / 2, (FRONT + 0.2 + REAR) / 2);
    b.box(this.mats.white, len, 1.4, 0.25, mx, 5.9, FRONT - 0.12);
    b.add(this.mats.glass, new THREE.PlaneGeometry(len, H2 - 6.6), mx, (6.6 + H2) / 2, FRONT + 0.15, 0, Math.PI, 0);
    for (let x = B.x0; x <= B.x1 + 0.01; x += len / 50) b.box(this.mats.dark, 0.12, H2 - 6.6, 0.14, x, (6.6 + H2) / 2, FRONT + 0.1);
    b.add(this.mats.glass, new THREE.PlaneGeometry(len - 4, 1.6), mx, 7.6, REAR + 0.03);
    b.box(this.mats.roof, len + 1, 0.4, REAR - FRONT + 0.8, mx, H2 + 0.2, (FRONT + REAR) / 2);
    b.add(this.mats.railGlass, new THREE.PlaneGeometry(len, 1.0), mx, H2 + 0.9, FRONT - 0.3, 0, Math.PI, 0);
    b.build(root);
    flat.build(root, false);
  }

  paveMaterial() {
    if (!this._pavePassage) {
      const t = this.paveTex.clone();
      t.repeat.set(2, 4);
      t.needsUpdate = true;
      this._pavePassage = new THREE.MeshStandardMaterial({ map: t, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    }
    return this._pavePassage;
  }

  /* ---------- Torre della direzione gara con l'Ufficio Gare sul retro ---------- */
  buildTower(signTexture) {
    const Tw = CIRCUIT.tower, world = this.world, root = this.root;
    const cx = (Tw.x0 + Tw.x1) / 2, cz = (Tw.z0 + Tw.z1) / 2, w = Tw.x1 - Tw.x0, d = Tw.z1 - Tw.z0;
    const b = new Batch();
    b.box(this.mats.white, w, 12.2, d, cx, 6.1, cz);
    for (const y of [3.4, 8.0]) {
      b.add(this.mats.glass, new THREE.PlaneGeometry(w - 2, 2.2), cx, y, Tw.z0 - 0.03, 0, Math.PI, 0);
      b.add(this.mats.glass, new THREE.PlaneGeometry(w - 2, 2.2), cx, y + 0.2, Tw.z1 + 0.03);
    }
    // Sala di controllo vetrata (sporge verso la pista), tetto e antenna
    b.box(this.mats.glass, w + 2, 3.6, d + 2, cx, 14.0, cz - 0.6);
    b.box(this.mats.dark, w + 3, 0.5, d + 3, cx, 16.05, cz - 0.6);
    b.cyl(this.mats.steel, 0.08, 0.14, 6, 6, Tw.x1 - 4, 19.3, cz + 2);
    this.solid(cx, 6, cz, w / 2, 6, d / 2);
    // Porta dell'Ufficio Gare con pensilina
    const ox = CIRCUIT.office.x, rz = Tw.z1;
    b.add(this.mats.glass, new THREE.PlaneGeometry(2.2, 2.6), ox, 1.3, rz + 0.04);
    b.box(this.mats.dark, 2.5, 0.12, 0.14, ox, 2.62, rz + 0.06);
    for (const sx of [-1.2, 1.2]) b.box(this.mats.dark, 0.12, 2.62, 0.14, ox + sx, 1.31, rz + 0.06);
    b.box(this.mats.roof, 5, 0.22, 2.4, ox, 3.05, rz + 1.2);
    b.build(root);
    this.signMesh('DIREZIONE GARA', '#ffffff', 'rgba(16,22,40,0.96)', 14, 1.6, cx, 10.4, Tw.z0 - 0.06, Math.PI);
    this.signMesh(this.name, '#ffd24a', 'rgba(16,22,40,0.96)', 18, 1.8, cx, 10.4, Tw.z1 + 0.06, 0, true);
    const office = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.9), new THREE.MeshBasicMaterial({ map: signTexture('UFFICIO GARE', '#ffffff', 'rgba(200,16,46,0.96)'), toneMapped: false }));
    office.position.set(ox, 3.75, rz + 0.06);
    root.add(office);
    // Anello luminoso davanti alla porta (come gli ingressi degli edifici)
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xf0b43c, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.68, 48), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(ox, 0.06, CIRCUIT.office.z);
    root.add(ring);
    world.doorRings.push(ring);
  }

  /* ---------- Tribune con sedili e pubblico (istanze) ---------- */
  buildGrandstands() {
    const world = this.world, root = this.root;
    const b = new Batch();
    const seats = [];
    const stand = ({ fx, fz, ry, len, rows, color }) => {
      const F = { x: Math.sin(ry), z: Math.cos(ry) }, R = { x: Math.cos(ry), z: -Math.sin(ry) };
      const at = (u, back) => ({ x: fx + R.x * u - F.x * back, z: fz + R.z * u - F.z * back });
      const D = 1.35, rise = 0.5, y0 = 1.0;
      for (let r = 0; r < rows; r++) {
        const yTop = y0 + r * rise, c = at(0, r * D + D / 2);
        b.box(this.mats.concreteBox, len, yTop, D, c.x, yTop / 2, c.z, ry, [len / 6, 1]);
        for (let u = -len / 2 + 0.45; u < len / 2 - 0.3; u += 0.62) {
          const p = at(u, r * D + 0.62);
          seats.push({ x: p.x, y: yTop, z: p.z, ry, color });
        }
      }
      const topY = y0 + (rows - 1) * rise, depth = rows * D;
      const back = at(0, depth + 0.15);
      b.box(this.mats.concreteBox, len, topY + 2.4, 0.3, back.x, (topY + 2.4) / 2, back.z, ry, [len / 6, 1]);
      for (const sx of [-1, 1]) {
        const s = at(sx * len / 2, depth / 2);
        b.box(this.mats.concreteBox, 0.3, topY + 1.3, depth, s.x, (topY + 1.3) / 2, s.z, ry);
      }
      const front = at(0, -0.12);
      b.box(this.mats.concreteBox, len, 1.15, 0.25, front.x, 0.575, front.z, ry, [len / 6, 1]);
      // Tetto a sbalzo su pilastri posteriori
      const roofY = topY + 3.8;
      for (let k = 0; k <= 4; k++) {
        const p = at(-len / 2 + 0.6 + (k * (len - 1.2)) / 4, depth + 0.6);
        b.box(this.mats.steel, 0.4, roofY, 0.4, p.x, roofY / 2, p.z, ry);
      }
      const rc = at(0, depth / 2 - 0.6);
      b.box(this.mats.roof, len + 1, 0.3, depth + 3.2, rc.x, roofY, rc.z, ry);
      const c = at(0, depth / 2);
      this.solid(c.x, (topY + 1.3) / 2, c.z, len / 2, (topY + 1.3) / 2, depth / 2, ry);
    };
    stand({ fx: 420, fz: -541, ry: 0, len: 70, rows: 10, color: 0x1d4ea0 });
    stand({ fx: 520, fz: -541, ry: 0, len: 70, rows: 10, color: 0xc8102e });
    stand({ fx: 180, fz: -540, ry: Math.PI / 2, len: 36, rows: 8, color: 0xf2c200 });
    // Tracciati tecnici: tribune affacciate sui tornanti più stretti (planTheme)
    for (const st of this.themeStands) stand(st);
    b.build(root);
    // Sedili (istanze colorate)
    const sb = new Batch();
    const sm = std(0xffffff, { roughness: 0.5 });
    sb.box(sm, 0.46, 0.08, 0.4, 0, 0.42, 0.02);
    sb.box(sm, 0.46, 0.42, 0.06, 0, 0.64, -0.2);
    sb.box(sm, 0.1, 0.4, 0.3, 0, 0.2, 0);
    const [[, seatGeo]] = sb.merge();
    const seatMesh = new THREE.InstancedMesh(seatGeo, sm, seats.length);
    const m = this._m, col = new THREE.Color();
    seats.forEach((s, k) => {
      m.makeRotationY(s.ry);
      m.setPosition(s.x, s.y, s.z);
      seatMesh.setMatrixAt(k, m);
      seatMesh.setColorAt(k, col.setHex(s.color));
    });
    seatMesh.instanceMatrix.needsUpdate = true;
    if (seatMesh.instanceColor) seatMesh.instanceColor.needsUpdate = true;
    seatMesh.receiveShadow = true;
    root.add(seatMesh);
    // Pubblico seduto su circa il 72% dei posti (busto con il colore della maglia, testa con la pelle)
    const rng = this.rng;
    const fans = seats.filter(() => rng() < 0.72).map((s) => ({ ...s, ph: rng() * 6.28 }));
    const body = new THREE.CylinderGeometry(0.17, 0.21, 0.62, 6);
    body.translate(0, 0.78, 0.02);
    const head = new THREE.SphereGeometry(0.12, 8, 6);
    head.translate(0, 1.22, 0.03);
    const bodies = new THREE.InstancedMesh(body, std(0xffffff, { roughness: 0.85 }), fans.length);
    const heads = new THREE.InstancedMesh(head, std(0xffffff, { roughness: 0.6 }), fans.length);
    const shirts = [0x1d4ea0, 0xc8102e, 0xf2c200, 0xffffff, 0x2a2a2e, 0x3fa34d, 0xff8000, 0x9cc3e6, 0x6b3f75];
    const skins = [0xf3d3b8, 0xe7bc98, 0xd29f78, 0xb7835b, 0x8d5a3b, 0x6b4129];
    fans.forEach((s, k) => {
      m.makeRotationY(s.ry);
      m.setPosition(s.x, s.y, s.z);
      bodies.setMatrixAt(k, m);
      heads.setMatrixAt(k, m);
      bodies.setColorAt(k, col.setHex(shirts[Math.floor(rng() * shirts.length)]).multiplyScalar(0.8 + rng() * 0.3));
      heads.setColorAt(k, col.setHex(skins[Math.floor(rng() * skins.length)]));
    });
    for (const im of [bodies, heads]) {
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.castShadow = true;
      root.add(im);
    }
    this.fans = { list: fans, bodies, heads };
  }

  /* ---------- Portale del semaforo di partenza sopra il traguardo ---------- */
  buildGantry() {
    const x = CIRCUIT.startX, zc = CIRCUIT.grid.z, world = this.world, root = this.root;
    const b = new Batch();
    const zA = CIRCUIT.pit.wallZ, zB = -536.6, top = 7.2;
    for (const z of [zA, zB]) {
      b.box(this.mats.dark, 0.5, top, 0.5, x, top / 2, z);
      this.solid(x, top / 2, z, 0.3, top / 2, 0.3);
    }
    b.box(this.mats.dark, 0.7, 0.9, zA - zB + 0.6, x, top - 0.2, (zA + zB) / 2);
    b.box(this.mats.black, 0.5, 1.3, 6.2, x, 5.55, zc);
    b.box(this.mats.dark, 0.6, 1.25, 12.4, x, top + 0.85, zc);
    b.build(root);
    this.lightMats = [];
    const disc = new THREE.CircleGeometry(0.2, 18);
    for (let c = 0; c < 5; c++) {
      const mat = new THREE.MeshStandardMaterial({ color: 0x2a0606, emissive: 0xff1a12, emissiveIntensity: 0, roughness: 0.3 });
      this.lightMats.push(mat);
      for (const y of [5.25, 5.85]) {
        const d = new THREE.Mesh(disc, mat);
        d.position.set(x + 0.26, y, zc + (c - 2) * 1.15);
        d.rotation.y = Math.PI / 2;
        root.add(d);
      }
    }
    // Nome del tracciato della città sul portale (verso le auto in arrivo e dall'altra parte)
    const tex = this.wideSign(this.trackName, '#ffffff', 'rgba(16,18,24,0.96)', 12, 1.1, true);
    for (const ry of [Math.PI / 2, -Math.PI / 2]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(12, 1.1), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
      p.position.set(x + (ry > 0 ? 0.31 : -0.31), top + 0.85, zc);
      p.rotation.y = ry;
      root.add(p);
    }
  }

  /** Semaforo: n colonne rosse accese (0 = spento: via!). */
  setStartLights(n) {
    if (!this.lightMats) return;
    this.lightMats.forEach((m, c) => { m.emissiveIntensity = c < n ? 3.2 : 0; });
  }

  /* ---------- Tabellone dei tempi (posizioni in pista) ---------- */
  buildPylon(makeCanvas) {
    const P = CIRCUIT.pylon, root = this.root;
    this.pylonCanvas = makeCanvas(256, 1024);
    this.pylonTex = new THREE.CanvasTexture(this.pylonCanvas);
    this.pylonTex.colorSpace = THREE.SRGBColorSpace;
    this.pylonTex.anisotropy = 4;
    const g = new THREE.Group();
    g.position.set(P.x, 0, P.z);
    g.rotation.y = Math.PI / 4;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(3.4, 12.6, 0.8), this.mats.dark);
    frame.position.y = 7.0;
    frame.castShadow = true;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 11.6), new THREE.MeshBasicMaterial({ map: this.pylonTex, toneMapped: false }));
    screen.position.set(0, 7.0, 0.41);
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.8, 1.2), this.mats.concreteBox);
    base.position.y = 0.4;
    g.add(frame, screen, base);
    root.add(g);
    this.solid(P.x, 6.5, P.z, 1.5, 6.5, 1.5);
  }

  /**
   * Disegna il tabellone: data = { title, lap, laps, rows: [{ code, color, me }] } oppure null (a riposo).
   */
  setTiming(data) {
    const c = this.pylonCanvas;
    if (!c) return;
    const g = c.getContext('2d');
    const W = c.width, H = c.height;
    g.fillStyle = '#06080c';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#c8102e';
    g.fillRect(0, 0, W, 124);
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    fitText(g, tr(data && data.title ? data.title : 'TEMPI'), W - 20, 46, 800, W / 2, 40);
    const sub = data && data.lap != null ? `${tr('GIRO')} ${Math.min(data.lap, data.laps)}/${data.laps}` : this.world.city.city.toUpperCase();
    fitText(g, sub, W - 20, 34, 700, W / 2, 94);
    const rows = (data && data.rows) || [];
    for (let k = 0; k < 10; k++) {
      const y = 140 + k * 86;
      g.fillStyle = k % 2 ? '#0d1118' : '#0a0d13';
      g.fillRect(0, y, W, 84);
      g.textAlign = 'left';
      g.fillStyle = '#ffd200';
      g.font = `800 44px ${FONT}`;
      g.fillText(String(k + 1), 12, y + 44);
      const r = rows[k];
      if (!r) continue;
      g.fillStyle = r.color || '#888888';
      g.fillRect(72, y + 14, 12, 56);
      g.fillStyle = r.me ? '#ffd24a' : '#ffffff';
      g.font = `800 46px ${FONT}`;
      g.fillText(r.code, 98, y + 44);
    }
    this.pylonTex.needsUpdate = true;
  }

  /* ---------- Cartelloni degli sponsor ---------- */
  buildBillboards() {
    const world = this.world, root = this.root;
    const b = new Batch();
    const tile = (k) => { const t = k % 8; return [0, 1 - (t + 1) / 8, 1, 1 - t / 8]; };
    // Rettilineo opposto: dietro il guard-rail, verso la pista (solo dove c'è spazio oltre la barriera)
    for (let k = 0; k < 8; k++) {
      const x = 290 + k * 30, z = -666.5;
      if (![-6, 0, 6].every((dx) => this.beyondBarrier(x + dx, z, 1))) continue;
      const [u0, v0, u1, v1] = tile(k + 3);
      b.add(this.mats.sponsor, atlasPlane(12, 1.5, u0, v0, u1, v1), x, 1.75, z + 0.07);
      b.box(this.mats.dark, 12.3, 1.7, 0.12, x, 1.75, z);
      for (const sx of [-5, 0, 5]) b.box(this.mats.steel, 0.12, 0.95, 0.12, x + sx, 0.47, z - 0.1);
      this.solid(x, 1.3, z, 6.15, 1.3, 0.2);
      this.keepOut.push({ x, z, hx: 6.3, hz: 0.4, ry: 0 });
    }
    // Fuori dalla curva 1 e dal secondo tornante, sopra le reti
    const extra = [];
    for (const i0 of [Math.round(this.T.N * 0.155), Math.round(this.T.N * 0.36), Math.round(this.T.N * 0.6)]) {
      // Tutto il pannello (14 m) oltre le barriere, non solo il centro: nelle esse la pista gira attorno ai bordi
      const sp = this.findSpot(i0, 5.5, 20, extra, (p, i) => {
        const ry = Math.atan2(this.T.X[i] - p.x, this.T.Z[i] - p.z);
        return [-7, -3.5, 3.5, 7].every((sx) => this.beyondBarrier(p.x + Math.cos(ry) * sx, p.z - Math.sin(ry) * sx, 0.5));
      });
      if (!sp) continue;
      extra.push(sp);
      const ry = Math.atan2(this.T.X[sp.i] - sp.x, this.T.Z[sp.i] - sp.z);
      const [u0, v0, u1, v1] = tile(extra.length);
      b.add(this.mats.sponsorSide, atlasPlane(14, 1.75, u0, v0, u1, v1), sp.x, 3.0, sp.z, 0, ry, 0);
      for (const sx of [-6, 6]) b.box(this.mats.steel, 0.14, 3.9, 0.14, sp.x + Math.cos(ry) * sx, 1.95, sp.z - Math.sin(ry) * sx);
      this.solid(sp.x, 2, sp.z, 7, 2, 0.25, ry);
      this.keepOut.push({ x: sp.x, z: sp.z, hx: 7.2, hz: 0.5, ry });
    }
    b.build(root);
  }

  /** Punto oltre la barriera più vicina (anche fuori dall'area in piano: cartelloni del rettilineo opposto). */
  beyondBarrier(x, z, margin) {
    const n = this.T.nearest(x, z);
    if (n.d < 12) return false;
    const s = n.off >= 0 ? 1 : -1, bo = this.bar[s][n.i];
    return Math.abs(n.off) > (bo > 0 ? bo : CIRCUIT.W / 2 + 6) + margin;
  }

  /* ---------- Torri faro e pali d'illuminazione (luci reali dai punti lampione condivisi) ---------- */
  buildLights() {
    const T = this.T, N = T.N, world = this.world;
    const b = new Batch();
    this.towers = [];
    for (let k = 0; k < 9; k++) {
      const sp = this.findSpot(Math.round(((k + 0.5) * N) / 9), 4, 45, this.towers);
      if (!sp) continue;
      this.towers.push(sp);
      const ang = Math.atan2(T.X[sp.i] - sp.x, T.Z[sp.i] - sp.z);
      const H = 22;
      b.cyl(this.mats.steel, 0.28, 0.5, H, 10, sp.x, H / 2, sp.z);
      for (let y = 3; y < H; y += 3) b.cyl(this.mats.steel, 0.56, 0.56, 0.12, 10, sp.x, y, sp.z);
      const hx = sp.x + Math.sin(ang) * 0.5, hz = sp.z + Math.cos(ang) * 0.5;
      const head = new THREE.BoxGeometry(5.2, 2.8, 0.5);
      head.rotateX(0.45);
      b.add(this.mats.dark, head, hx, H + 1.3, hz, 0, ang, 0);
      const face = new THREE.PlaneGeometry(4.8, 2.4);
      face.translate(0, 0, 0.27);
      face.rotateX(0.45);
      b.add(this.mats.lamp, face, hx, H + 1.3, hz, 0, ang, 0);
      world.lampPoints.push(new THREE.Vector3(sp.x + Math.sin(ang) * 9, 11, sp.z + Math.cos(ang) * 9));
      this.solid(sp.x, H / 2, sp.z, 0.5, H / 2, 0.5);
    }
    // Pali lungo la pista, alternati sui due lati
    this.poles = [];
    for (let k = 0; k < N; k += 28) {
      const s = Math.round(k / 28) % 2 ? 1 : -1;
      const bo = this.bar[s][k];
      if (bo <= 0) continue;
      const p = this.sidePoint(k, s * (bo + 2));
      if (!this.clearSpot(p.x, p.z, 1.5)) continue;
      if (this.towers.some((t) => Math.hypot(t.x - p.x, t.z - p.z) < 12)) continue;
      const ix = s * T.TZ[k], iz = -s * T.TX[k], ry = Math.atan2(ix, iz);
      b.cyl(this.mats.steel, 0.09, 0.14, 9, 8, p.x, 4.5, p.z);
      b.add(this.mats.steel, new THREE.BoxGeometry(0.12, 0.12, 2.3), p.x + ix * 1.1, 8.9, p.z + iz * 1.1, 0, ry, 0);
      b.add(this.mats.lamp, new THREE.BoxGeometry(0.5, 0.12, 0.9), p.x + ix * 2.1, 8.82, p.z + iz * 2.1, 0, ry, 0);
      world.lampPoints.push(new THREE.Vector3(p.x + ix * 2.1, 8.4, p.z + iz * 2.1));
      this.solid(p.x, 4.5, p.z, 0.16, 4.5, 0.16);
      this.poles.push(p);
    }
    b.build(this.root);
  }

  /* ---------- Postazioni dei commissari di percorso ---------- */
  buildMarshals() {
    const T = this.T, N = T.N, world = this.world;
    const b = new Batch();
    this.marshalSpots = [];
    const taken = [...this.towers, ...this.poles];
    for (let k = 0; k < 4; k++) {
      const sp = this.findSpot(Math.round(((k + 0.3) * N) / 4), 2.6, 6, taken);
      if (!sp) continue;
      taken.push(sp);
      const ry = Math.atan2(T.X[sp.i] - sp.x, T.Z[sp.i] - sp.z);
      const bx = sp.x - Math.cos(ry) * 1.4, bz = sp.z + Math.sin(ry) * 1.4;
      b.box(this.mats.white, 1.6, 2.3, 1.6, bx, 1.15, bz, ry);
      b.box(this.mats.orange, 1.62, 0.35, 1.62, bx, 1.7, bz, ry);
      b.box(this.mats.dark, 2.0, 0.15, 2.0, bx, 2.38, bz, ry);
      b.add(this.mats.glass, new THREE.PlaneGeometry(1.2, 0.8), bx + Math.sin(ry) * 0.81, 1.6, bz + Math.cos(ry) * 0.81, 0, ry, 0);
      this.solid(bx, 1.2, bz, 0.85, 1.2, 0.85, ry);
      this.marshalSpots.push({ x: sp.x + Math.cos(ry) * 0.6, z: sp.z - Math.sin(ry) * 0.6, ry });
    }
    b.build(this.root);
  }

  /* =====================================================================
     Ambientazione del tracciato (secondo il tipo): generatore separato, niente nelle vie di fuga
     ===================================================================== */
  /**
   * Rettangolo libero (centro, semiassi lungo gli assi locali X/Z, rotazione ry): tutti i punti di una griglia di
   * passo ≤ 3 m sono liberi (clearSpot) e nessuno dei punti `pts` (torri, pali, commissari) cade dentro.
   */
  areaClear(x, z, hx, hz, ry, margin = 1, pts = []) {
    const c = Math.cos(ry), s = Math.sin(ry);
    const nx = Math.max(1, Math.ceil((hx * 2) / 3)), nz = Math.max(1, Math.ceil((hz * 2) / 3));
    for (let a = 0; a <= nx; a++) {
      for (let b = 0; b <= nz; b++) {
        const lx = -hx + (2 * hx * a) / nx, lz = -hz + (2 * hz * b) / nz;
        if (!this.clearSpot(x + lx * c + lz * s, z - lx * s + lz * c, margin)) return false;
      }
    }
    for (const p of pts) {
      const dx = p.x - x, dz = p.z - z;
      if (Math.abs(dx * c - dz * s) < hx + 2 && Math.abs(dx * s + dz * c) < hz + 2) return false;
    }
    return true;
  }

  /** Rettangolo libero w × d (lungo x o lungo z) il più lontano possibile dalla pista, fuori da box e tribune. */
  findArea(w, d) {
    const C = CIRCUIT, T = this.T, cand = [];
    for (let x = C.x0 + 14; x <= C.x1 - 14; x += 5) {
      for (let z = C.z0 + 12; z <= C.z1 - 12; z += 5) {
        if (x > 270 && x < 612 && z > -562) continue; // box, paddock e tribune principali
        const dist = T.nearest(x, z).d;
        if (dist > Math.min(w, d) / 2 + 13) cand.push({ x, z, dist });
      }
    }
    cand.sort((a, b) => b.dist - a.dist);
    for (const c of cand.slice(0, 80)) {
      for (const ry of [0, Math.PI / 2]) {
        if (this.areaClear(c.x, c.z, w / 2, d / 2, ry, 1)) return { x: c.x, z: c.z, hx: w / 2, hz: d / 2, ry };
      }
    }
    return null;
  }

  /** Prima di costruire: tribune sui tornanti (tecnico) e porticciolo (costiero), riservati in keepOut. */
  planTheme() {
    const T = this.T, N = T.N;
    if (this.type === 'tecnico') {
      // Tornanti più stretti (massimi locali della curvatura) con spazio all'esterno per una tribuna da 26 m
      const apex = [];
      for (let i = 0; i < N; i++) {
        const a = Math.abs(T.KS[i]);
        if (a < 1 / 32) continue;
        let peak = true;
        for (let d = -20; d <= 20 && peak; d++) if (Math.abs(T.KS[(i + d + N) % N]) > a) peak = false;
        if (peak) apex.push({ i, a });
      }
      apex.sort((p, q) => q.a - p.a);
      const colors = [0x0b6e4f, 0xff8000, 0x6b3f75];
      for (const { i } of apex) {
        if (this.themeStands.length >= 2) break;
        const s = Math.sign(T.KS[i]) || 1;
        const bo = this.bar[s][i];
        if (bo <= 0) continue;
        const len = 26, rows = 7, depth = rows * 1.35;
        for (const gap of [4, 7, 10]) {
          const f = this.sidePoint(i, s * (bo + gap));
          if (this.themeStands.some((t) => Math.hypot(t.fx - f.x, t.fz - f.z) < 50)) break;
          const ry = Math.atan2(T.X[i] - f.x, T.Z[i] - f.z);
          const cx = f.x - Math.sin(ry) * (depth / 2 + 0.6), cz = f.z - Math.cos(ry) * (depth / 2 + 0.6);
          if (!this.areaClear(cx, cz, len / 2 + 0.6, depth / 2 + 1.8, ry, 0.5)) continue;
          this.themeStands.push({ fx: f.x, fz: f.z, ry, len, rows, color: colors[this.themeStands.length % colors.length] });
          this.keepOut.push({ x: cx, z: cz, hx: len / 2 + 0.6, hz: depth / 2 + 1.8, ry });
          break;
        }
      }
    } else if (this.type === 'costiero') {
      this.marina = this.findArea(34, 18) || this.findArea(26, 14);
      if (this.marina) this.keepOut.push({ ...this.marina, hx: this.marina.hx + 1, hz: this.marina.hz + 1 });
    }
  }

  /** Dopo pista, barriere, torri faro, pali e commissari: palazzi, palme e porticciolo, pini o alberi e cordoli alti. */
  buildTheme() {
    const rng = this.themeRng;
    const taken = [...this.towers, ...this.poles, ...this.marshalSpots];
    if (this.type === 'cittadino') this.buildCityBlocks(rng, taken);
    else if (this.type === 'costiero') {
      this.buildMarina(rng);
      this.buildPalms(rng, taken);
    } else if (this.type === 'veloce') this.buildTrees(rng, taken, 'pine');
    else {
      this.buildSausageKerbs();
      this.buildTrees(rng, taken, 'round');
    }
  }

  /** Cittadino: palazzi con le facciate della città (finestre accese di sera) a ridosso dei muri. */
  buildCityBlocks(rng, taken) {
    const T = this.T, N = T.N, world = this.world;
    const lib = world.styleMaterials || {};
    const styles = ['glass', 'concrete', 'brick'].filter((s) => lib[s] && lib[s].length);
    if (!styles.length) return;
    const b = new Batch();
    const placed = [];
    // Parete: piano spostato di `off` davanti al centro e ruotato di ry (UV come le facciate della città: 16 × 14 m)
    const wall = (mat, w, h, off, x, z, ry) => {
      const g = new THREE.PlaneGeometry(w, h);
      const uv = g.attributes.uv;
      const su = Math.max(0.25, Math.round((w / 16) * 4) / 4), sv = h / 14;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
      g.translate(0, 0, off);
      b.add(mat, g, x, h / 2, z, 0, ry, 0);
    };
    for (let k = 0; k < 40 && placed.length < 20; k++) {
      const i0 = Math.round(((k + rng()) * N) / 40) % N;
      const w = 12 + rng() * 9, d = 10 + rng() * 7, h = 14 + rng() * 30;
      const sp = this.findSpot(i0, 5 + d / 2, 14, [...taken, ...placed]);
      if (!sp) continue;
      const ry = Math.atan2(T.X[sp.i] - sp.x, T.Z[sp.i] - sp.z);
      if (!this.areaClear(sp.x, sp.z, w / 2, d / 2, ry, 0.5, taken)) continue;
      const list = lib[styles[Math.floor(rng() * styles.length)]];
      const mat = list[Math.floor(rng() * list.length)];
      wall(mat, w, h, d / 2, sp.x, sp.z, ry);
      wall(mat, w, h, d / 2, sp.x, sp.z, ry + Math.PI);
      wall(mat, d, h, w / 2, sp.x, sp.z, ry + Math.PI / 2);
      wall(mat, d, h, w / 2, sp.x, sp.z, ry - Math.PI / 2);
      b.box(this.mats.dark, w + 0.4, 0.5, d + 0.4, sp.x, h + 0.25, sp.z, ry);
      this.solid(sp.x, h / 2, sp.z, w / 2, h / 2, d / 2, ry);
      this.keepOut.push({ x: sp.x, z: sp.z, hx: w / 2, hz: d / 2, ry });
      placed.push({ x: sp.x, z: sp.z });
    }
    b.build(this.root);
  }

  /** Costiero: porticciolo con banchine, acqua, barche ormeggiate, bitte e faro. */
  buildMarina() {
    const M = this.marina;
    if (!M) return;
    const b = new Batch();
    const c = Math.cos(M.ry), s = Math.sin(M.ry);
    const at = (lx, lz) => ({ x: M.x + lx * c + lz * s, z: M.z - lx * s + lz * c });
    const W = M.hx * 2, D = M.hz * 2, wt = 1.2, wh = 0.9;
    const stone = std(0xcabfae, { roughness: 0.9 });
    for (const [lx, lz, w, d] of [[0, -M.hz + wt / 2, W, wt], [0, M.hz - wt / 2, W, wt], [-M.hx + wt / 2, 0, wt, D - wt * 2], [M.hx - wt / 2, 0, wt, D - wt * 2]]) {
      const p = at(lx, lz);
      b.box(stone, w, wh, d, p.x, wh / 2, p.z, M.ry, [w / 4, 1]);
    }
    // Bitte sulle banchine lunghe
    for (const lz of [-M.hz + wt / 2, M.hz - wt / 2]) {
      for (let lx = -M.hx + 3; lx <= M.hx - 3; lx += 6) {
        const p = at(lx, lz);
        b.cyl(this.mats.dark, 0.13, 0.16, 0.42, 8, p.x, wh + 0.21, p.z);
      }
    }
    // Barche ormeggiate di prua verso la banchina (motoscafi e una barca a vela)
    const hull = std(0xf4f4f0, { roughness: 0.35 }), stripe = std(0x1d2a44, { roughness: 0.5 }), teak = std(0xb98a5a, { roughness: 0.6 });
    const n = W >= 30 ? 3 : 2;
    for (let k = 0; k < n; k++) {
      const lx = (k - (n - 1) / 2) * (W / (n + 0.4));
      const part = (mat, w, h, d, oz, y) => { const p = at(lx, oz); b.box(mat, w, h, d, p.x, y, p.z, M.ry); };
      part(hull, 2.4, 1.0, 6.2, -0.4, 0.85);
      part(hull, 1.6, 1.0, 1.4, 3.3, 0.9);
      part(stripe, 2.44, 0.16, 6.24, -0.4, 1.12);
      part(teak, 2.2, 0.06, 5.8, -0.4, 1.37);
      if (k === 1) {
        const p = at(lx, 0.6);
        b.cyl(this.mats.steel, 0.06, 0.08, 9, 8, p.x, 5.9, p.z);
        const q = at(lx, -0.9);
        const boom = new THREE.CylinderGeometry(0.05, 0.05, 3.2, 6);
        boom.rotateX(Math.PI / 2);
        b.add(this.mats.steel, boom, q.x, 2.3, q.z, 0, M.ry, 0);
      } else {
        part(hull, 1.8, 0.9, 2.6, -1.0, 1.85);
        part(this.mats.glass, 1.84, 0.36, 2.0, -0.9, 1.95);
      }
    }
    // Faro all'angolo della banchina (lanterna accesa di sera)
    const f = at(M.hx - 1.1, -M.hz + 1.1);
    const red = std(0xc8102e, { roughness: 0.6 });
    for (let k = 0; k < 4; k++) b.cyl(k % 2 ? this.mats.white : red, 0.78 - k * 0.06, 0.84 - k * 0.06, 1.7, 14, f.x, wh + 0.85 + k * 1.7, f.z);
    b.cyl(this.mats.lamp, 0.5, 0.5, 0.9, 12, f.x, wh + 7.25, f.z);
    b.add(red, new THREE.ConeGeometry(0.7, 0.9, 12), f.x, wh + 8.15, f.z);
    b.build(this.root);
    this.world.lampPoints.push(new THREE.Vector3(f.x, wh + 7.2, f.z));
    // Acqua del bacino (riflette il cielo)
    const water = new THREE.Mesh(new THREE.PlaneGeometry(W - wt * 2, D - wt * 2), new THREE.MeshStandardMaterial({ color: 0x1f5d7a, roughness: 0.06, metalness: 0.2 }));
    water.rotation.set(-Math.PI / 2, M.ry, 0, 'YXZ');
    water.position.set(M.x, 0.5, M.z);
    water.receiveShadow = true;
    this.root.add(water);
    // Il bacino non si attraversa a piedi; il faro ferma anche la telecamera
    this.solid(M.x, 0.6, M.z, M.hx, 0.6, M.hz, M.ry, false);
    this.solid(f.x, 4.2, f.z, 0.85, 4.2, 0.85);
  }

  /** Costiero: palme lungo la pista, alternate sui due lati, oltre le barriere. */
  buildPalms(rng, taken) {
    const T = this.T, N = T.N;
    const b = new Batch();
    const trunk = std(0x8b6b4a, { roughness: 0.95 });
    const frond = std(0x3d7a35, { roughness: 0.75, side: THREE.DoubleSide });
    const nut = std(0x5a3d22, { roughness: 0.7 });
    const palms = [];
    for (let i = 0; i < N; i += 7) {
      const s = Math.floor(i / 7) % 2 ? 1 : -1;
      const bo = this.bar[s][i];
      const p = this.sidePoint(i, s * ((bo > 0 ? bo : CIRCUIT.W / 2 + 8) + 3 + rng() * 3));
      if (!this.clearSpot(p.x, p.z, 1.5)) continue;
      if (taken.some((t) => Math.hypot(t.x - p.x, t.z - p.z) < 5) || palms.some((t) => Math.hypot(t.x - p.x, t.z - p.z) < 9)) continue;
      palms.push(p);
      this.palmInto(b, trunk, frond, nut, p.x, p.z, 7.5 + rng() * 4, rng);
      this.solid(p.x, 1.5, p.z, 0.25, 1.5, 0.25, 0, false);
    }
    b.build(this.root);
  }

  /** Palma: fusto curvo a segmenti, ciuffo di foglie arcuate e noci di cocco. */
  palmInto(b, trunkMat, frondMat, nutMat, x, z, h, rng) {
    const lean = 0.6 + rng() * 1.4, dir = rng() * Math.PI * 2;
    const dx = Math.cos(dir), dz = Math.sin(dir);
    const off = (t) => lean * t * t;
    const segs = 6;
    for (let k = 0; k < segs; k++) {
      const t0 = k / segs, t1 = (k + 1) / segs;
      const o0 = off(t0), o1 = off(t1), y0 = t0 * h, y1 = t1 * h;
      const len = Math.hypot(o1 - o0, y1 - y0);
      const g = new THREE.CylinderGeometry(0.24 - 0.08 * t1, 0.24 - 0.08 * t0, len * 1.03, 7);
      g.rotateZ(-Math.atan2(o1 - o0, y1 - y0));
      g.rotateY(-dir);
      const m = (o0 + o1) / 2;
      b.add(trunkMat, g, x + dx * m, (y0 + y1) / 2, z + dz * m);
    }
    const tx = x + dx * off(1), tz = z + dz * off(1);
    for (let k = 0; k < 9; k++) {
      const L = 2.6 + rng() * 1.1;
      const g = new THREE.PlaneGeometry(L, 0.72, 6, 1);
      g.translate(L / 2, 0, 0);
      g.rotateX(-Math.PI / 2);
      const pos = g.attributes.position;
      for (let v = 0; v < pos.count; v++) {
        const f = pos.getX(v) / L;
        pos.setY(v, 0.9 * f - 2.0 * f * f);
        pos.setZ(v, pos.getZ(v) * (1 - 0.75 * f));
      }
      g.rotateY((k / 9) * Math.PI * 2 + rng() * 0.3);
      b.add(frondMat, g, tx, h - 0.05, tz);
    }
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      b.add(nutMat, new THREE.SphereGeometry(0.13, 7, 5), tx + Math.cos(a) * 0.22, h - 0.35, tz + Math.sin(a) * 0.22);
    }
  }

  /** Veloce: pini alti (come nei parchi dei circuiti storici); tecnico: alberi tondeggianti. */
  buildTrees(rng, taken, kind) {
    const T = this.T, N = T.N;
    const b = new Batch();
    const bark = std(0x5b4636, { roughness: 0.95 });
    const leaf = std(kind === 'pine' ? 0x24502f : 0x3f6e2f, { roughness: 0.85 });
    const step = kind === 'pine' ? 6 : 9;
    const trees = [];
    for (let i = 0; i < N; i += step) {
      const s = Math.floor(i / step) % 2 ? 1 : -1;
      const bo = this.bar[s][i];
      const p = this.sidePoint(i, s * ((bo > 0 ? bo : CIRCUIT.W / 2 + 8) + 4 + rng() * 8));
      if (!this.clearSpot(p.x, p.z, 2.5)) continue;
      if (taken.some((t) => Math.hypot(t.x - p.x, t.z - p.z) < 6) || trees.some((t) => Math.hypot(t.x - p.x, t.z - p.z) < 8)) continue;
      trees.push(p);
      if (kind === 'pine') {
        const h = 11 + rng() * 6;
        b.cyl(bark, 0.16, 0.3, h * 0.5, 7, p.x, h * 0.25, p.z);
        for (let k = 0; k < 3; k++) {
          const ch = h * 0.34;
          b.add(leaf, new THREE.ConeGeometry(2.4 - k * 0.6, ch, 9), p.x, h * 0.42 + k * h * 0.17 + ch / 2, p.z, 0, rng() * 3, 0);
        }
      } else {
        const h = 6 + rng() * 3;
        b.cyl(bark, 0.16, 0.24, h * 0.55, 7, p.x, h * 0.275, p.z);
        b.add(leaf, new THREE.IcosahedronGeometry(1.9 + rng() * 0.8, 1), p.x, h * 0.7, p.z, rng(), rng(), 0);
      }
      this.solid(p.x, 1.5, p.z, 0.3, 1.5, 0.3, 0, false);
    }
    b.build(this.root);
  }

  /** Tecnico: cordoli alti gialli ("salsicciotti") all'interno dei tornanti e delle chicane più strette (solo estetica). */
  buildSausageKerbs() {
    const T = this.T, N = T.N, b = new Batch();
    const yellow = std(0xf2c200, { roughness: 0.5 });
    let last = -999;
    for (let i = 0; i < N; i++) {
      const a = Math.abs(T.KS[i]);
      if (a < 1 / 26) continue;
      let peak = true;
      for (let d = -12; d <= 12 && peak; d++) if (Math.abs(T.KS[(i + d + N) % N]) > a) peak = false;
      if (!peak || i - last < 15) continue;
      last = i;
      const inside = -(Math.sign(T.KS[i]) || 1);
      for (const di of [-3, 0, 3]) {
        const j = (i + di + N) % N;
        const p = this.sidePoint(j, inside * (CIRCUIT.W / 2 + CIRCUIT.kerbW + 0.55));
        const g = new THREE.CylinderGeometry(0.2, 0.2, 2.2, 10, 1, false, 0, Math.PI);
        g.rotateZ(Math.PI / 2);
        g.scale(1, 0.6, 1);
        b.add(yellow, g, p.x, 0.04, p.z, 0, Math.atan2(-T.TZ[j], T.TX[j]), 0);
      }
    }
    b.build(this.root, false);
  }

  /* ---------- Commissario con la bandiera a scacchi sul traguardo (compare a fine gara) ---------- */
  buildFlagMarshal(makeCanvas) {
    const x = CIRCUIT.startX - 2.8, z = -517.0;
    const rng = this.themeRng;
    // Scacchi 8 × 4 per la bandiera e la fascia della pedana
    this.flagTex = canvasTex(makeCanvas, 256, 128, (g) => {
      for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#111111' : '#f6f6f2'; g.fillRect(i * 32, j * 32, 32, 32); }
    });
    // Pedana a sbalzo sul lato pista del muretto, con fascia a scacchi e ringhiera
    const b = new Batch();
    const band = new THREE.MeshStandardMaterial({ map: this.flagTex, roughness: 0.6 });
    b.box(this.mats.dark, 2.2, 1.3, 1.0, x, 0.65, z);
    b.box(this.mats.steel, 2.3, 0.08, 1.1, x, 1.34, z);
    b.add(band, new THREE.PlaneGeometry(2.0, 0.5), x, 0.8, z - 0.505, 0, Math.PI, 0, [1, 0.5]);
    for (const sx of [-1.05, 1.05]) b.box(this.mats.steel, 0.06, 1.0, 0.06, x + sx, 1.88, z - 0.47);
    b.box(this.mats.steel, 2.16, 0.06, 0.06, x, 2.36, z - 0.47);
    b.build(this.root);
    this.solid(x, 0.65, z, 1.1, 0.65, 0.5);
    // Commissario: polo bianca, pantaloni blu, cappellino ufficiale con il logo della serie
    const p = makePerson({ ...randomLook(rng), shirt: 0xf4f4f2, pants: 0x1d2a44, shoes: 0x111111, sleeves: 'short', cap: 0x14161a, glasses: false, height: 1.78 });
    p.position.set(x, 1.38, z);
    p.rotation.y = Math.PI - 0.45;
    p.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    const logo = (text, fg, accent) => new THREE.MeshStandardMaterial({
      roughness: 0.6,
      map: canvasTex(makeCanvas, 256, 100, (g) => {
        g.fillStyle = '#f6f6f2'; g.fillRect(0, 0, 256, 100);
        g.fillStyle = accent; g.fillRect(0, 84, 256, 16);
        g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
        fitText(g, text, 236, 74, 900, 128, 44);
      }),
    });
    this.capLogos = { f1: logo('F1', '#e10600', '#e10600'), motogp: logo('MotoGP', '#14161a', '#e10600') };
    const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.036), this.capLogos.f1);
    badge.position.set(0, 0.185, 0.117);
    badge.rotation.x = -0.27;
    if (p.userData.head) p.userData.head.add(badge);
    // Bandiera a scacchi impugnata con la destra: asta lungo il braccio alzato, telo mosso dal vento (update)
    const rig = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.15, 8), this.mats.steel);
    pole.position.y = -0.48;
    rig.add(pole);
    const clothGeo = new THREE.PlaneGeometry(0.78, 0.52, 12, 6);
    clothGeo.translate(0.405, -0.79, 0);
    const cloth = new THREE.Mesh(clothGeo, new THREE.MeshStandardMaterial({ map: this.flagTex, roughness: 0.85, side: THREE.DoubleSide }));
    cloth.castShadow = true;
    rig.add(cloth);
    if (p.userData.holdMain) p.userData.holdMain.add(rig);
    p.visible = false;
    this.root.add(p);
    this.flagMan = { p, anim: new HumanAnimator(p), badge, cloth, base: Float32Array.from(clothGeo.attributes.position.array), on: false };
    this.flagMan.anim.update(1 / 60, { speed: 0, state: 'auto' });
    this.flagSpot = { x, y: 2.6, z };
  }

  /** Fine gara: il commissario compare sulla pedana e sventola la bandiera (logo F1 o MotoGP sul cappellino). */
  showFlag(seriesId) {
    const f = this.flagMan;
    if (!f) return;
    f.badge.material = seriesId === 'motogp' ? this.capLogos.motogp : this.capLogos.f1;
    if (f.on) return;
    f.on = true;
    f.p.visible = true;
    this.crowd.excite = 1;
  }

  hideFlag() {
    const f = this.flagMan;
    if (!f) return;
    f.on = false;
    f.p.visible = false;
  }

  /* ---------- Paddock: pavimentazione, parcheggio, bisarche, hospitality, podio, viale delle bandiere, recinzione ---------- */
  buildPaddock(signTexture) {
    const Pd = CIRCUIT.paddock, world = this.world, root = this.root;
    const flat = new Batch(), b = new Batch();
    flat.add(this.mats.pave, new THREE.PlaneGeometry(Pd.x1 - Pd.x0, Pd.z1 - Pd.z0), (Pd.x0 + Pd.x1) / 2, 0.035, (Pd.z0 + Pd.z1) / 2, -Math.PI / 2, 0, 0);
    // Parcheggio (strisce bianche): le auto guardano verso i box
    this.parkingBays = [];
    for (let k = 0; k < 15; k++) {
      const x = 301.5 + k * 3.4;
      if (k < 14) this.parkingBays.push({ x: x + 1.7, z: -470.6, heading: Math.PI });
      flat.add(this.mats.paint, new THREE.PlaneGeometry(0.12, 5.2), x, 0.045, -470.6, -Math.PI / 2, 0, 0);
    }
    flat.add(this.mats.paint, new THREE.PlaneGeometry(14 * 3.4, 0.12), 301.5 + 7 * 3.4, 0.045, -473.2, -Math.PI / 2, 0, 0);
    flat.build(root, false);
    // Bisarche delle squadre
    const trucks = [310, 327, 344, 428, 445, 462, 479, 496];
    trucks.forEach((x, i) => {
      const z = -481.5;
      b.box(this.teamMats[i], 11.6, 3.4, 2.55, x - 1.2, 2.25, z);
      b.box(this.accentMats[i], 11.64, 0.35, 2.59, x - 1.2, 1.35, z);
      b.box(this.mats.dark, 11.2, 0.5, 2.2, x - 1.2, 0.55, z);
      b.box(this.teamMats[i], 2.3, 2.6, 2.5, x + 5.75, 1.95, z);
      b.box(this.mats.glass, 0.06, 0.9, 2.2, x + 6.92, 2.65, z);
      for (const wx of [x - 5.6, x - 4.4, x - 3.2, x + 5.4]) for (const sz of [-1, 1]) b.cyl(this.mats.rubber, 0.5, 0.5, 0.35, 14, wx, 0.5, z + sz * 1.05, Math.PI / 2, 0, 0);
      b.add(this.mats.teamBoard, atlasPlane(10, 1.0, 0, 1 - (i + 1) / 10, 1, 1 - i / 10), x - 1.2, 2.75, z + 1.3);
      this.solid(x, 2, z, 7, 2, 1.35);
    });
    // Hospitality su due piani (Sakura Team e Paradise Racing)
    [[508, 543, 8], [549, 582, PLAYER_TEAM]].forEach(([x0, x1, i]) => {
      const cx = (x0 + x1) / 2, w = x1 - x0, z0 = -488.5, z1 = -476.5, cz = (z0 + z1) / 2, d = z1 - z0;
      b.box(this.mats.white, w, 3.4, d, cx, 1.7, cz);
      b.add(this.mats.glass, new THREE.PlaneGeometry(w - 1, 2.6), cx, 1.6, z1 + 0.03);
      b.box(this.teamMats[i], w + 0.6, 0.5, d + 0.6, cx, 3.65, cz);
      b.box(this.mats.white, w, 3.0, d, cx, 5.4, cz);
      b.add(this.mats.glass, new THREE.PlaneGeometry(w - 1, 2.0), cx, 5.4, z1 + 0.03);
      b.box(this.mats.roof, w + 1, 0.3, d + 1, cx, 7.05, cz);
      b.add(this.mats.teamBoard, atlasPlane(w * 0.62, w * 0.062, 0, 1 - (i + 1) / 10, 1, 1 - i / 10), cx, 3.65, z1 + 0.32);
      this.solid(cx, 3.5, cz, w / 2, 3.5, d / 2);
    });
    // Podio (1° al centro, 2° a +X, 3° a -X), tappeto rosso e fondale con gli sponsor
    const P = CIRCUIT.podium;
    const steps = [{ n: 1, dx: 0, h: 0.9 }, { n: 2, dx: 1.3, h: 0.6 }, { n: 3, dx: -1.3, h: 0.4 }];
    for (const s of steps) {
      b.box(this.mats.podium, 1.3, s.h, 1.2, P.x + s.dx, s.h / 2, P.z);
      this.solid(P.x + s.dx, s.h / 2, P.z, 0.65, s.h / 2, 0.6);
      const col = s.n === 1 ? 'rgba(212,165,42,0.98)' : s.n === 2 ? 'rgba(150,160,172,0.98)' : 'rgba(176,115,58,0.98)';
      this.signMesh(String(s.n), '#ffffff', col, 0.42, 0.42, P.x + s.dx, s.h * 0.55, P.z + 0.61);
    }
    b.box(this.mats.red, 5, 0.04, 3.2, P.x, 0.04, P.z + 0.8);
    b.box(this.mats.dark, 9.4, 4.6, 0.3, P.x, 2.3, P.z - 2.6);
    this.solid(P.x, 2.3, P.z - 2.6, 4.7, 2.3, 0.15);
    const back = canvasTex(this.tools.makeCanvas, 1024, 512, (g) => {
      g.fillStyle = '#10131a'; g.fillRect(0, 0, 1024, 512);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#ffd24a';
      fitText(g, tr(this.name).toUpperCase(), 940, 64, 800, 512, 60);
      for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) {
        const s = SPONSORS[(r * 3 + c) % SPONSORS.length];
        g.fillStyle = s.bg;
        g.fillRect(40 + c * 320, 130 + r * 92, 300, 76);
        g.fillStyle = s.fg;
        fitText(g, s.text, 280, 34, 800, 190 + c * 320, 168 + r * 92);
      }
    });
    const bd = new THREE.Mesh(new THREE.PlaneGeometry(9, 4.4), new THREE.MeshStandardMaterial({ map: back, roughness: 0.6 }));
    bd.position.set(P.x, 2.35, P.z - 2.43);
    root.add(bd);
    this.podium = { x: P.x, z: P.z, steps: steps.map((s) => ({ n: s.n, x: P.x + s.dx, y: s.h, z: P.z })) };
    // Viale d'ingresso con stendardi delle squadre (mossi dal vento)
    const fb = new Batch();
    let k = 0;
    for (const side of [-1, 1]) {
      const px = side < 0 ? 367.2 : 386.8;
      for (let z = -471; z >= -487; z -= 4) {
        const t = k++ % TEAMS.length, col = t % 5, row = Math.floor(t / 5);
        b.cyl(this.mats.steel, 0.05, 0.07, 5.2, 8, px, 2.6, z);
        b.box(this.mats.steel, 0.05, 0.05, 1.35, px, 5.05, z - 0.67);
        fb.add(this.mats.banner, atlasPlane(1.2, 1.6, col / 5, 1 - (row + 1) / 2, (col + 1) / 5, 1 - row / 2, 2, 6), px - side * 0.03, 4.2, z - 0.67, 0, -side * Math.PI / 2, 0);
        this.solid(px, 2.6, z, 0.08, 2.6, 0.08);
      }
    }
    const [[bm, bgeo]] = fb.merge();
    const banners = new THREE.Mesh(bgeo, bm);
    banners.castShadow = true;
    root.add(banners);
    const bp = bgeo.attributes.position;
    this.flags = { geo: bgeo, base: Float32Array.from(bp.array), weight: new Float32Array(bp.count) };
    for (let i = 0; i < bp.count; i++) this.flags.weight[i] = Math.max(0, Math.min(1, (5.0 - bp.getY(i)) / 1.6)) ** 1.2;
    // Recinzione del paddock (cancello sulla strada d'accesso)
    const fenceAcc = newAcc();
    const runs = [
      [{ x: 296, z: -466 }, { x: 365.3, z: -466 }],
      [{ x: 388.7, z: -466 }, { x: 584, z: -466 }],
      [{ x: 296, z: -466 }, { x: 296, z: -503.5 }],
      [{ x: 584, z: -466 }, { x: 584, z: -503.5 }],
    ];
    for (const r of runs) {
      stripInto(fenceAcc, r, 0.05, 2.2, 0.32, 0.32);
      along(r, 3, (x, z) => b.box(this.mats.steel, 0.07, 2.25, 0.07, x, 1.12, z));
      const cx = (r[0].x + r[1].x) / 2, cz = (r[0].z + r[1].z) / 2;
      // Rete trasparente: blocca il passaggio ma non la telecamera
      this.solid(cx, 1.1, cz, Math.max(0.1, Math.abs(r[1].x - r[0].x) / 2), 1.1, Math.max(0.1, Math.abs(r[1].z - r[0].z) / 2), 0, false);
    }
    const fm = new THREE.Mesh(accGeometry(fenceAcc), this.mats.fence);
    root.add(fm);
    b.build(root);
    // Street food per il pubblico (bancone verso il viale)
    world.addFoodTruck(361, -470.8, Math.PI / 2, 'autodromo');
    void signTexture;
  }

  /* ---------- Strada d'accesso dalla circonvallazione e portale d'ingresso ---------- */
  buildAccess() {
    const C = CIRCUIT, world = this.world, root = this.root;
    const flat = new Batch(), b = new Batch();
    const z0 = C.roadZ1 - 1.5, z1 = C.z1, len = z1 - z0;
    flat.add(this.asphaltMat, new THREE.PlaneGeometry(14, -len), C.roadX, 0.04, (z0 + z1) / 2, -Math.PI / 2, 0, 0, [14 / 12, -len / 12]);
    for (let z = z0 - 2; z > z1 + 1; z -= 6) flat.add(this.mats.paint, new THREE.PlaneGeometry(0.16, 3), C.roadX, 0.05, z - 1.5, -Math.PI / 2, 0, 0);
    for (const sx of [-1, 1]) flat.add(this.mats.paint, new THREE.PlaneGeometry(0.14, -len), C.roadX + sx * 6.6, 0.05, (z0 + z1) / 2, -Math.PI / 2, 0, 0);
    flat.build(root, false);
    // Portale con il nome dell'autodromo (scritta da entrambi i lati)
    for (const x of [366, 388]) {
      b.box(this.mats.dark, 1.4, 7.6, 1.4, x, 3.8, C.z1);
      this.solid(x, 3.8, C.z1, 0.7, 3.8, 0.7);
    }
    b.box(this.mats.dark, 23.4, 1.7, 1.0, C.roadX, 7.6, C.z1);
    for (const x of [368.5, 385.5]) for (const zz of [C.z1 + 6, C.z1 + 16]) {
      b.cyl(this.mats.steel, 0.08, 0.12, 6.4, 8, x, 3.2, zz);
      b.box(this.mats.lamp, 0.42, 0.1, 0.7, x + (x < C.roadX ? 1.0 : -1.0), 6.35, zz);
      b.box(this.mats.steel, 1.4, 0.1, 0.1, x + (x < C.roadX ? 0.5 : -0.5), 6.42, zz);
      world.lampPoints.push(new THREE.Vector3(x + (x < C.roadX ? 1.0 : -1.0), 6.0, zz));
      this.solid(x, 3.2, zz, 0.14, 3.2, 0.14);
    }
    b.build(root);
    const tex = this.wideSign(this.name, '#ffd24a', 'rgba(16,20,28,0.97)', 20, 1.4, true);
    for (const [dz, ry] of [[0.52, 0], [-0.52, Math.PI]]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(20, 1.4), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
      p.position.set(C.roadX, 7.6, C.z1 + dz);
      p.rotation.y = ry;
      root.add(p);
    }
  }

  /* ---------- Persone: meccanici, impiegata dell'Ufficio Gare, commissari, visitatori ---------- */
  buildPeople() {
    const rng = this.rng, world = this.world;
    const add = (opts, x, z, ry, state = 'auto', collider = true) => {
      const p = makePerson({ ...opts, height: opts.height || 1.6 + rng() * 0.25 });
      p.position.set(x, 0, z);
      p.rotation.y = ry;
      p.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      this.root.add(p);
      this.people.push({ p, anim: new HumanAnimator(p), state, phase: rng() * 10 });
      if (collider) this.solid(x, 0.9, z, 0.28, 0.9, 0.28);
    };
    this.garages.forEach((gar, i) => {
      add({ ...randomLook(rng), shirt: TEAMS[i].color, pants: 0x1d1e22, sleeves: 'long', cap: TEAMS[i].accent, glasses: false }, gar.cx + (rng() - 0.5) * 7, -497.5 + rng() * 1.5, Math.PI + (rng() - 0.5) * 0.8);
    });
    add({ ...randomLook(rng), shirt: 0x1d2a44, pants: 0x1d2a44, sleeves: 'long', cap: null }, CIRCUIT.office.x + 2.2, -489.0, -0.3, 'auto', false);
    for (const m of this.marshalSpots) add({ ...randomLook(rng), shirt: 0xff6a00, pants: 0xff6a00, sleeves: 'long', cap: 0xff6a00 }, m.x, m.z, m.ry, 'auto', false);
    for (const [x, z, ry] of [[372.5, -478, 0.5], [392, -474.5, -2.4], [520, -474.2, 0.2], [557, -473.8, 2.9], [470, -487.2, 1.5], [302, -486, 1]]) {
      add({ ...randomLook(rng) }, x, z, ry, rng() < 0.35 ? 'phone' : 'auto');
    }
  }

  /* ---------- Mappa: zone, tracciato e icona ---------- */
  buildMap() {
    const md = this.world.mapData;
    md.zones = md.zones || [];
    md.zones.push(
      { x0: 370, z0: -466, x1: 384, z1: CIRCUIT.roadZ1 - 1.5, color: '#2b2e33' },
      { x0: 296, z0: -490, x1: 584, z1: -466, color: '#a9a7a1' },
      { x0: 284, z0: -519, x1: 598, z1: -503.5, color: '#3a3d42' },
      { x0: 318, z0: -503.5, x1: 548, z1: -490, color: '#dcdcd6' },
      { x0: 385, z0: -554.5, x1: 455, z1: -541, color: '#3d6fb8' },
      { x0: 485, z0: -554.5, x1: 555, z1: -541, color: '#c0392b' },
      { x0: 169.2, z0: -558, x1: 180, z1: -522, color: '#e0b030' },
    );
    const pts = [];
    for (let i = 0; i < this.T.N; i += 3) pts.push([Math.round(this.T.X[i] * 10) / 10, Math.round(this.T.Z[i] * 10) / 10]);
    md.paths = md.paths || [];
    md.paths.push({ pts, width: CIRCUIT.W, color: '#30343a', edge: '#e8e8e8', closed: true });
    md.landmarks = md.landmarks || [];
    md.landmarks.push({ x: 332, z: -486, type: 'circuit', name: this.name });
    md.circuit = { x: 332, z: -486, name: this.name };
  }

  /* =====================================================================
     Aggiornamento: luci serali, stendardi, pubblico, persone
     ===================================================================== */
  update(t, focus) {
    const dt = this.lastT == null ? 0 : Math.min(0.1, Math.max(0, t - this.lastT));
    this.lastT = t;
    const night = this.world.night || 0;
    this.mats.lamp.emissiveIntensity = night > 0.3 ? 2.6 * Math.min(1, (night - 0.3) * 2) : 0;
    this.crowd.excite = Math.max(0, this.crowd.excite - dt * 0.2);
    if (!focus) return;
    const C = CIRCUIT;
    const near = focus.x > C.x0 - 120 && focus.x < C.x1 + 120 && focus.z > C.z0 - 120 && focus.z < C.z1 + 160;
    if (!near) return;
    // Stendardi del viale
    const f = this.flags;
    if (f && Math.abs(focus.x - 377) < 160 && Math.abs(focus.z + 478) < 160) {
      const p = f.geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const bx = f.base[i * 3], bz = f.base[i * 3 + 2];
        p.array[i * 3] = bx + Math.sin(t * 2.3 + bz * 0.9 + bx * 0.2) * 0.16 * f.weight[i];
      }
      p.needsUpdate = true;
    }
    // Pubblico (metà dei fotogrammi, solo se vicino alle tribune)
    this.frame = (this.frame + 1) % 2;
    const F = this.fans;
    if (F && this.frame === 0 && focus.x < 640 && focus.z < -440 && focus.z > -640) {
      const m = this._m, ex = this.crowd.excite;
      const amp = 0.015 + ex * 0.16, fr = 3 + ex * 5, up = ex > 0.6 ? 0.22 : 0;
      for (let k = 0; k < F.list.length; k++) {
        const s = F.list[k];
        m.makeRotationY(s.ry);
        m.setPosition(s.x, s.y + up + Math.max(0, Math.sin(t * fr + s.ph)) * amp, s.z);
        F.bodies.setMatrixAt(k, m);
        F.heads.setMatrixAt(k, m);
      }
      F.bodies.instanceMatrix.needsUpdate = true;
      F.heads.instanceMatrix.needsUpdate = true;
    }
    // Persone (animate solo da vicino)
    const cheer = this.crowd.excite > 0.6;
    for (const p of this.people) {
      if (Math.abs(p.p.position.x - focus.x) > 170 || Math.abs(p.p.position.z - focus.z) > 170) continue;
      p.anim.update(dt, { speed: 0, state: cheer && p.state === 'auto' ? 'clap' : p.state, look: Math.sin(t * 0.5 + p.phase) * 0.4 });
    }
    // Bandiera a scacchi: braccio che sventola (animatore) e telo ondulato, più ampio verso il bordo libero
    const fm = this.flagMan;
    if (fm && fm.on) {
      fm.anim.update(dt, { speed: 0, state: 'flag' });
      const pos = fm.cloth.geometry.attributes.position, base = fm.base;
      for (let i = 0; i < pos.count; i++) {
        const bx = base[i * 3], by = base[i * 3 + 1];
        const k = Math.max(0, bx - 0.015) / 0.78;
        const w = Math.sin(t * 13 - bx * 9 + by * 2.5);
        pos.array[i * 3] = bx - k * k * 0.05 * (1 + w);
        pos.array[i * 3 + 2] = w * 0.13 * k;
      }
      pos.needsUpdate = true;
      fm.cloth.geometry.computeVertexNormals();
    }
  }

  dispose() {
    this.people.length = 0;
    this.fans = null;
    this.flags = null;
    this.flagMan = null;
  }
}
