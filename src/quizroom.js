// Aula computer di Tecnologia Musicale del liceo musicale (interno 'quizroom') e angolo del quiz nel Laboratorio
// Musicale. Stanza 10,4 × 12 m alta 3,9 m, grande e luminosa, con 18 postazioni numerate: una fila lungo la parete
// sinistra (rivolta verso il muro), due file centrali che si guardano con il corridoio praticabile in mezzo, una fila
// lungo la parete destra (rivolta verso il muro). Cattedra appena entrati, davanti alle file centrali; due finestre alte
// solo sulla parete di fronte all'ingresso (vista, luce e macchie di sole secondo l'ora); sedie scorrevoli blu ciano con
// i bordi neri (InstancedMesh: arretrano e avanzano quando ci si siede); lavagna bianca, bacheca, orologio con l'ora di
// gioco, cartelloni di acustica e teoria del suono, canaline e cavi ordinati, cuffie appese e tastiere MIDI.
// Collider fissi in un solo corpo statico composto, sedie con corpi cinematici; geometrie unite per materiale (Batch).
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { Batch } from './railway.js';
import { tr } from './i18n.js';
import { GROUPS } from './playerstate.js';

/* =====================================================================
   Misure e postazioni (coordinate locali dell'aula: ingresso sul lato +Z)
   ===================================================================== */
export const QROOM = { w: 10.4, d: 12, h: 3.9 };
const HW = QROOM.w / 2;
const HD = QROOM.d / 2;
const T = 0.25; // spessore dei muri
/** Porta dell'aula sulla parete d'ingresso (+Z), spostata verso destra. */
export const QDOOR = { x: 3.2, w: 1.1, h: 2.2 };
export const DESK_TOP = 0.75;
export const SEAT_TOP = 0.49;
/**
 * Dal bacino al bordo della scrivania (seduti), centro della sedia dietro il bacino, corsa della sedia per sedersi e
 * punto d'avvicinamento nel corridoio dietro la sedia (libero dal suo collider anche con la sedia accostata).
 */
export const KNEE = 0.38;
export const CHAIR_BACK = 0.06;
export const PULL = 0.36;
const APPROACH = 0.39;
/** Punto di lato alla sedia (da cui si scosta la sedia e si entra tra sedia e scrivania) e punto davanti alla seduta. */
export const SIDE_STEP = 0.62;
export const STAND_LZ = -0.02;
/** Finestre alte sulla parete di fondo (−Z): centri, larghezza, davanzale e architrave. */
const WIN = { xs: [-2.6, 2.6], w: 1.9, y0: 0.9, y1: 3.5 };

/**
 * Seduta (bacino in x, z; f = direzione dello sguardo verso la scrivania): b = verso «dietro», a = punto
 * d'avvicinamento dietro la sedia arretrata (da qui ci si siede e qui ci si rialza).
 */
function seatFrom(x, z, f) {
  const fx = Math.round(Math.sin(f) * 1e6) / 1e6, fz = Math.round(Math.cos(f) * 1e6) / 1e6;
  const s = { x, z, f, fx, fz, bx: -fx, bz: -fz, ax: x - fx * (PULL + APPROACH), az: z - fz * (PULL + APPROACH) };
  // Si entra dal lato verso l'ingresso dell'aula (+Z): lx del personaggio che porta verso +Z
  const zOfLx = -Math.round(Math.sin(f) * 1e6) / 1e6;
  s.side = zOfLx > 0.5 ? 1 : zOfLx < -0.5 ? -1 : 1;
  return s;
}

/** File di postazioni: bordo della scrivania dal lato dello studente, direzione dello sguardo (±X) e posizioni lungo Z. */
const ROWS = [
  { id: 'L', edge: -HW + 0.75, face: -1, z: [2.0, 0.7, -0.6, -1.9, -3.2] },
  { id: 'CL', edge: -1.3, face: 1, z: [1.425, 0.075, -1.275, -2.625] },
  { id: 'CR', edge: 1.3, face: -1, z: [1.425, 0.075, -1.275, -2.625] },
  { id: 'R', edge: HW - 0.75, face: 1, z: [2.0, 0.7, -0.6, -1.9, -3.2] },
];

/** 18 postazioni numerate da 1 (fila sinistra, davanti) a 18 (fila destra, in fondo). */
export const STATIONS = [];
for (const row of ROWS) {
  for (const z of row.z) {
    const x = row.edge - row.face * KNEE;
    const s = seatFrom(x, z, row.face > 0 ? Math.PI / 2 : -Math.PI / 2);
    s.n = STATIONS.length + 1;
    s.row = row.id;
    s.wall = row.id === 'L' || row.id === 'R';
    s.aisleX = x < 0 ? -2.875 : 2.875;
    STATIONS.push(s);
  }
}
export const CATTEDRA = { x: 0, z: 3.55, w: 1.8, d: 0.8 };
/** Il professore siede dietro la cattedra rivolto verso la classe (−Z). */
export const TEACHER_SEAT = seatFrom(0, CATTEDRA.z + CATTEDRA.d / 2 + KNEE, Math.PI);

export const DOOR_IN = [QDOOR.x, HD - 0.75];
/** Dove compari entrando nell'aula: accanto alla porta, fuori dal passaggio degli studenti. */
export const ROOM_SPAWN = { x: 4.15, z: HD - 0.7, facing: -2.6 };
export const DOOR_SILL = [QDOOR.x, HD - 0.1];
const FRONT_Z = HD - 0.85;

/** Corridoio trasversale tra la cattedra e le file centrali. */
export const CROSS_Z = 2.65;
/** Il professore parla alla classe in piedi accanto alla cattedra. */
export const TEACH_SPOT = [1.3, 3.45];

/** Percorso dalla porta alla seduta (corridoio trasversale davanti alla cattedra, poi lungo il corridoio laterale). */
export function pathToSeat(seat) {
  if (seat === TEACHER_SEAT) return [DOOR_IN, [1.05, FRONT_Z + 0.05], [seat.ax, seat.az]];
  if (seat.aisleX > 0) return [DOOR_IN, [seat.aisleX, 3.6], [seat.aisleX, seat.z], [seat.ax, seat.az]];
  return [DOOR_IN, [2.875, 3.6], [2.0, CROSS_Z], [seat.aisleX, CROSS_Z], [seat.aisleX, seat.z], [seat.ax, seat.az]];
}

/** Dalla seduta alla porta (percorso inverso, partendo dal punto d'avvicinamento). */
export function pathToDoor(seat) {
  return [...pathToSeat(seat).reverse(), DOOR_SILL];
}

/** Giri di controllo del professore tra le file (destra: corridoio laterale; sinistra: corridoio centrale). */
export const PATROLS = [
  [[TEACHER_SEAT.ax, TEACHER_SEAT.az], [1.2, FRONT_Z], [2.875, 3.0], [2.875, -4.3], [0, -4.55], [0, 2.55], [1.2, 2.7], [1.2, FRONT_Z], [TEACHER_SEAT.ax, TEACHER_SEAT.az]],
  [[TEACHER_SEAT.ax, TEACHER_SEAT.az], [-1.2, FRONT_Z], [-2.875, 3.0], [-2.875, -4.3], [0, -4.55], [0, 2.55], [-1.2, 2.7], [-1.2, FRONT_Z], [TEACHER_SEAT.ax, TEACHER_SEAT.az]],
];

/** Punto (lx, ly, lz) nel riferimento di una seduta: lz verso la scrivania, lx = +X del personaggio. */
export function seatPoint(seat, lx, ly, lz, out = new THREE.Vector3()) {
  const c = Math.cos(seat.f), s = Math.sin(seat.f);
  return out.set(seat.x + lx * c + lz * s, ly, seat.z - lx * s + lz * c);
}

/* =====================================================================
   Angolo del quiz nel Laboratorio Musicale (coordinate del laboratorio, 24 × 18 m)
   ===================================================================== */
export const LAB_QUIZ = {
  /** Banchetto del professore accanto all'ingresso (lungo Z) e posto del professore dietro di esso. */
  desk: { x: 3.4, z: 6.2, w: 0.62, d: 1.3, h: 0.78 },
  home: { x: 4.15, z: 6.2, f: -Math.PI / 2 },
  /** Porta dell'aula computer sulla parete d'ingresso del laboratorio (lato destro). */
  door: { x: 9.7, z: 9, w: 1.1, h: 2.2 },
  doorFront: [9.7, 8.3],
  doorSill: [9.7, 8.86],
  /** Dove ricompari tornando dall'aula (accanto alla porta, fuori dal passaggio della classe) e verso dove guardi. */
  back: { x: 7.9, z: 6.75, f: -1.75 },
  /** Gli studenti aspettano il professore in gruppo, lontani dal percorso dei musicisti (x ≈ 8). */
  gather: (() => {
    const out = [];
    const skip = new Set(['3,0', '0,4', '3,4']);
    const xs = [5.05, 5.8, 6.55, 7.3], zs = [5.35, 6.1, 6.85, 7.6, 8.35];
    for (let r = 0; r < zs.length; r++) {
      for (let c = 0; c < xs.length; c++) {
        if (skip.has(`${c},${r}`)) continue;
        const j = Math.sin((c + 1) * 12.9898 + (r + 1) * 78.233) * 43758.5453;
        const k = j - Math.floor(j);
        out.push([xs[c] + (k - 0.5) * 0.22, zs[r] + (((k * 7.13) % 1) - 0.5) * 0.18]);
      }
    }
    return out;
  })(),
  /** Uscita principale del laboratorio (gli studenti escono da qui a fine quiz). */
  exit: [0, 8.72],
};

/* =====================================================================
   Texture disegnate su canvas
   ===================================================================== */
function canvasTex(w, h, draw, repeat = null, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

/** Generatore pseudo-casuale fisso per le texture (sempre uguali). */
function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Linoleum a piastrelle da 60 cm con granuli (2 × 2 piastrelle per ripetizione). */
function vinylTex() {
  return canvasTex(512, 512, (g, w, h) => {
    const r = lcg(71);
    for (let ty = 0; ty < 2; ty++) {
      for (let tx = 0; tx < 2; tx++) {
        const k = 0.96 + r() * 0.06;
        g.fillStyle = `rgb(${Math.round(206 * k)},${Math.round(203 * k)},${Math.round(194 * k)})`;
        g.fillRect(tx * 256, ty * 256, 256, 256);
      }
    }
    for (let i = 0; i < 5200; i++) {
      const v = r();
      g.fillStyle = v < 0.45 ? 'rgba(90,88,84,0.35)' : v < 0.8 ? 'rgba(255,255,255,0.35)' : 'rgba(120,140,150,0.3)';
      const s = 1 + r() * 2.2;
      g.fillRect(r() * w, r() * h, s, s);
    }
    g.fillStyle = 'rgba(70,68,64,0.45)';
    for (const p of [0, 256]) {
      g.fillRect(p, 0, 2, h);
      g.fillRect(0, p, w, 2);
    }
  }, [QROOM.w / 1.2, QROOM.d / 1.2]);
}

/** Pannello fonoassorbente del controsoffitto (60 × 60 cm) con i profili a T. */
function ceilingTex() {
  return canvasTex(256, 256, (g, w, h) => {
    const r = lcg(5);
    g.fillStyle = '#f3f2ee';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(120,118,112,${0.15 + r() * 0.25})`;
      const x = 8 + r() * (w - 16), y = 8 + r() * (h - 16);
      g.fillRect(x, y, 1 + r() * 2.5, 1);
    }
    g.fillStyle = '#d6d6d2';
    g.fillRect(0, 0, w, 6);
    g.fillRect(0, 0, 6, h);
    g.fillStyle = 'rgba(0,0,0,0.12)';
    g.fillRect(0, 6, w, 2);
    g.fillRect(6, 0, 2, h);
  }, [QROOM.w / 0.6, QROOM.d / 0.6]);
}

/** Laminato color faggio dei piani delle scrivanie. */
function laminateTex() {
  return canvasTex(512, 128, (g, w, h) => {
    const r = lcg(19);
    g.fillStyle = '#d8c4a2';
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) {
      g.fillStyle = `rgba(${r() < 0.5 ? '150,110,70' : '255,240,220'},${0.04 + r() * 0.06})`;
      g.fillRect(0, y, w, 1 + Math.round(r()));
    }
    for (let i = 0; i < 30; i++) {
      g.strokeStyle = 'rgba(140,100,60,0.08)';
      g.beginPath();
      const y = r() * h;
      g.moveTo(0, y);
      g.bezierCurveTo(w * 0.3, y + (r() - 0.5) * 20, w * 0.7, y + (r() - 0.5) * 20, w, y + (r() - 0.5) * 8);
      g.stroke();
    }
  }, [1, 1]);
}

/** Tasti della tastiera del computer (vista dall'alto). */
function keysTex() {
  return canvasTex(512, 160, (g, w, h) => {
    g.fillStyle = '#121316';
    g.fillRect(0, 0, w, h);
    const rows = [[15, 1], [14, 1], [13, 1.15], [12, 1.3]];
    let y = 10;
    for (const [n, k] of rows) {
      let x = 10;
      const kw = (w * 0.78 - 20) / n;
      for (let i = 0; i < n; i++) {
        const ww = (i === 0 ? kw * k : kw) - 4;
        g.fillStyle = '#2b2e34';
        g.fillRect(x, y, ww, 26);
        g.fillStyle = 'rgba(255,255,255,0.08)';
        g.fillRect(x, y, ww, 3);
        g.fillStyle = 'rgba(230,234,240,0.55)';
        g.fillRect(x + 5, y + 7, 5, 5);
        x += ww + 4;
      }
      y += 32;
    }
    g.fillStyle = '#2b2e34';
    g.fillRect(w * 0.2, y, w * 0.4, 22);
    // tastierino numerico e frecce
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      g.fillStyle = '#2b2e34';
      g.fillRect(w * 0.8 + c * 24, 10 + r * 32, 20, 26);
    }
  });
}

/** Tastiera MIDI da 25 tasti (vista dall'alto): tasti bianchi e neri. */
function midiKeysTex() {
  return canvasTex(512, 128, (g, w, h) => {
    g.fillStyle = '#f4f4f0';
    g.fillRect(0, 0, w, h);
    const n = 15, kw = w / n;
    g.fillStyle = '#9a9a96';
    for (let i = 1; i < n; i++) g.fillRect(i * kw - 1, 0, 2, h);
    g.fillStyle = '#101012';
    for (let i = 0; i < n - 1; i++) {
      const m = i % 7;
      if (m === 2 || m === 6) continue;
      g.fillRect((i + 1) * kw - kw * 0.3, 0, kw * 0.6, h * 0.6);
    }
  });
}

/** Lavagna bianca con gli appunti del quiz (testi tradotti alla creazione). */
function whiteboardTex() {
  return canvasTex(1024, 410, (g, w, h) => {
    const r = lcg(33);
    g.fillStyle = '#fbfcfd';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 10; i++) {
      g.fillStyle = `rgba(150,160,175,${0.03 + r() * 0.04})`;
      g.beginPath();
      g.ellipse(r() * w, r() * h, 40 + r() * 120, 12 + r() * 30, r() * 3, 0, Math.PI * 2);
      g.fill();
    }
    const hand = (size, weight = 600) => `${weight} ${size}px "Segoe Print", "Bradley Hand", "Comic Sans MS", cursive`;
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#1f4fb4';
    g.font = hand(48, 700);
    g.fillText(`QUIZ TEC — ${tr('Tecnologia Musicale')}`, 40, 70);
    g.fillStyle = '#222';
    g.font = hand(30);
    g.fillText(tr('10 domande · 25 minuti · una sola risposta'), 44, 120);
    // Onda sinusoidale con ampiezza e periodo
    g.strokeStyle = '#1f4fb4';
    g.lineWidth = 4;
    g.beginPath();
    for (let x = 0; x <= 380; x += 2) {
      const y = 250 - Math.sin((x / 190) * Math.PI * 2) * 62;
      if (x === 0) g.moveTo(60 + x, y);
      else g.lineTo(60 + x, y);
    }
    g.stroke();
    g.strokeStyle = '#555';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(50, 250); g.lineTo(460, 250);
    g.stroke();
    g.strokeStyle = '#c0282d';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(107, 250); g.lineTo(107, 190);
    g.moveTo(100, 200); g.lineTo(107, 188); g.lineTo(114, 200);
    g.moveTo(60, 340); g.lineTo(250, 340);
    g.moveTo(60, 330); g.lineTo(60, 350);
    g.moveTo(250, 330); g.lineTo(250, 350);
    g.stroke();
    g.fillStyle = '#c0282d';
    g.font = hand(24);
    g.fillText(tr('ampiezza'), 118, 200);
    g.fillText(tr('periodo T'), 110, 375);
    g.fillStyle = '#222';
    g.font = hand(34, 700);
    g.fillText('f = 1 / T   [Hz]', 290, 375);
    // Inviluppo ADSR
    const ox = 560, oy = 330;
    g.strokeStyle = '#555';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(ox, oy); g.lineTo(ox + 400, oy);
    g.moveTo(ox, oy); g.lineTo(ox, oy - 170);
    g.stroke();
    g.strokeStyle = '#1a8f4a';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(ox, oy); g.lineTo(ox + 70, oy - 150); g.lineTo(ox + 140, oy - 95); g.lineTo(ox + 290, oy - 95); g.lineTo(ox + 380, oy);
    g.stroke();
    g.fillStyle = '#1a8f4a';
    g.font = hand(30, 700);
    g.fillText('A', ox + 22, oy + 34);
    g.fillText('D', ox + 95, oy + 34);
    g.fillText('S', ox + 205, oy + 34);
    g.fillText('R', ox + 325, oy + 34);
    g.fillStyle = '#222';
    g.font = hand(26);
    g.fillText(tr('Inviluppo ADSR'), ox + 170, oy - 160);
    g.fillStyle = '#c0282d';
    g.font = hand(36, 700);
    g.fillText(tr('Buon lavoro!'), 760, 120);
  });
}

/** Bacheca di sughero con il regolamento del laboratorio e l'orario. */
function corkTex() {
  return canvasTex(512, 384, (g, w, h) => {
    const r = lcg(8);
    g.fillStyle = '#b98a57';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4000; i++) {
      g.fillStyle = r() < 0.5 ? 'rgba(90,55,25,0.35)' : 'rgba(230,190,140,0.3)';
      g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
    }
    const note = (x, y, nw, nh, bg, rot, title, lines) => {
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(4, 5, nw, nh);
      g.fillStyle = bg;
      g.fillRect(0, 0, nw, nh);
      g.fillStyle = '#c0282d';
      g.beginPath();
      g.arc(nw / 2, 8, 6, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#1d2530';
      g.font = '700 17px Inter, "Segoe UI", sans-serif';
      g.fillText(tr(title), 12, 36);
      g.font = '500 13px Inter, "Segoe UI", sans-serif';
      lines.forEach((l, i) => g.fillText(tr(l), 12, 60 + i * 20));
      g.restore();
    };
    note(18, 18, 250, 190, '#fdfcf6', -0.03, 'REGOLAMENTO', ['Niente cibo né bevande', 'Cuffie a volume moderato', 'Salva il lavoro spesso', 'Spegni il PC a fine lezione']);
    note(285, 30, 205, 150, '#fff4a8', 0.05, 'ORARIO AULA', ['Lun · Mer · Ven', '8:00 – 14:00', 'Quiz: su richiesta']);
    note(300, 210, 190, 140, '#cfe8ff', -0.04, 'CONCERTO', ['di fine anno', 'Auditorium · ore 21']);
    note(40, 228, 220, 120, '#ffd9e1', 0.03, 'LABORATORIO', ['Tecnologia Musicale', '18 postazioni']);
  });
}

/** Targhette numerate delle postazioni: atlante 6 × 3 (numeri da 1 a 18). */
function plateAtlas() {
  return canvasTex(1020, 510, (g, w, h) => {
    const cw = w / 6, ch = h / 3;
    for (let i = 0; i < 18; i++) {
      const x = (i % 6) * cw, y = Math.floor(i / 6) * ch;
      g.fillStyle = '#f7f8fa';
      g.fillRect(x, y, cw, ch);
      g.strokeStyle = '#1b3f8b';
      g.lineWidth = 10;
      g.strokeRect(x + 7, y + 7, cw - 14, ch - 14);
      g.fillStyle = '#1b3f8b';
      g.font = '600 30px Inter, "Segoe UI", sans-serif';
      g.textAlign = 'center';
      g.fillText('PC', x + cw / 2, y + 44);
      g.font = '800 96px Oswald, Impact, sans-serif';
      g.textBaseline = 'middle';
      g.fillText(String(i + 1), x + cw / 2, y + ch / 2 + 22);
      g.textBaseline = 'alphabetic';
    }
  });
}

/** Corridoio buio dietro le porte (si vede quando si aprono). */
function corridorTex() {
  return canvasTex(256, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#1b1d22');
    gr.addColorStop(1, '#0c0d10');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    const vx = w / 2, vy = h * 0.42;
    g.fillStyle = '#2a2c31';
    g.beginPath();
    g.moveTo(0, h); g.lineTo(vx - 40, vy + 60); g.lineTo(vx + 40, vy + 60); g.lineTo(w, h);
    g.fill();
    g.fillStyle = '#3a3c42';
    g.fillRect(vx - 40, vy - 60, 80, 120);
    g.fillStyle = 'rgba(255,244,214,0.75)';
    for (let i = 0; i < 4; i++) {
      const t = i / 4, y = vy - 60 - (1 - t) * 0 - (vy - 60) * (1 - t) * 0.9;
      const half = 40 + (w / 2 - 40) * (1 - t) * 0.7;
      g.fillRect(vx - half * 0.3, y, half * 0.6, 6 - t * 4);
    }
    g.fillStyle = 'rgba(120,255,160,0.55)';
    g.fillRect(vx - 18, vy - 50, 36, 10);
  });
}

/** Cartelloni didattici (acustica, MIDI, catena audio, timbro, effetti, notazione, decibel). */
function posterTex(kind) {
  return canvasTex(512, 720, (g, w, h) => {
    const P = POSTERS[kind];
    g.fillStyle = P.bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = P.band;
    g.fillRect(0, 0, w, 118);
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    let size = 42;
    const title = tr(P.title);
    g.font = `700 ${size}px Oswald, Impact, sans-serif`;
    while (size > 20 && g.measureText(title).width > w - 50) {
      size -= 2;
      g.font = `700 ${size}px Oswald, Impact, sans-serif`;
    }
    g.fillText(title, w / 2, 76);
    g.textAlign = 'left';
    P.draw(g, w, h);
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.font = '500 16px Inter, "Segoe UI", sans-serif';
    g.textAlign = 'center';
    g.fillText(tr('Laboratorio di Tecnologia Musicale'), w / 2, h - 22);
  });
}

const label = (g, text, x, y, size = 22, color = '#1d2530', weight = 600, align = 'left') => {
  g.fillStyle = color;
  g.font = `${weight} ${size}px Inter, "Segoe UI", sans-serif`;
  g.textAlign = align;
  g.fillText(tr(text), x, y);
  g.textAlign = 'left';
};

const POSTERS = {
  waves: {
    title: 'LE ONDE SONORE', bg: '#f6f9ff', band: '#1f4fb4',
    draw(g, w) {
      g.strokeStyle = '#1f4fb4';
      g.lineWidth = 5;
      g.beginPath();
      for (let x = 0; x <= 400; x += 2) {
        const y = 290 - Math.sin((x / 200) * Math.PI * 2) * 90;
        if (x === 0) g.moveTo(56 + x, y); else g.lineTo(56 + x, y);
      }
      g.stroke();
      g.strokeStyle = '#888';
      g.lineWidth = 2;
      g.beginPath(); g.moveTo(40, 290); g.lineTo(w - 40, 290); g.stroke();
      g.strokeStyle = '#d6332e';
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(106, 290); g.lineTo(106, 200); g.moveTo(56, 420); g.lineTo(256, 420); g.stroke();
      label(g, 'ampiezza → intensità (dB)', 116, 215, 20, '#d6332e');
      label(g, 'periodo T', 110, 452, 20, '#d6332e');
      label(g, 'Frequenza = vibrazioni al secondo', 40, 520, 21);
      label(g, 'f = 1 / T  →  Hertz (Hz)', 40, 556, 24, '#1f4fb4', 800);
      label(g, 'Frequenza alta → suono acuto', 40, 600, 19, '#333', 500);
      label(g, 'Frequenza bassa → suono grave', 40, 630, 19, '#333', 500);
      label(g, 'Udito umano: 20 Hz – 20.000 Hz', 40, 664, 19, '#333', 500);
    },
  },
  adsr: {
    title: 'INVILUPPO ADSR', bg: '#f4fbf6', band: '#1a8f4a',
    draw(g) {
      const ox = 60, oy = 420;
      g.strokeStyle = '#777';
      g.lineWidth = 2;
      g.beginPath(); g.moveTo(ox, oy); g.lineTo(ox + 400, oy); g.moveTo(ox, oy); g.lineTo(ox, oy - 250); g.stroke();
      g.strokeStyle = '#1a8f4a';
      g.lineWidth = 6;
      g.beginPath(); g.moveTo(ox, oy); g.lineTo(ox + 70, oy - 230); g.lineTo(ox + 150, oy - 150); g.lineTo(ox + 300, oy - 150); g.lineTo(ox + 390, oy); g.stroke();
      g.fillStyle = '#1a8f4a';
      g.font = '800 34px Oswald, Impact, sans-serif';
      [['A', 20], ['D', 100], ['S', 215], ['R', 335]].forEach(([t, x]) => g.fillText(t, ox + x, oy + 44));
      label(g, 'A · Attack: attacco', 50, 520, 21);
      label(g, 'D · Decay: decadimento', 50, 556, 21);
      label(g, 'S · Sustain: sostegno', 50, 592, 21);
      label(g, 'R · Release: rilascio', 50, 628, 21);
      label(g, 'volume', ox + 8, oy - 255, 18, '#555', 500);
      label(g, 'tempo', ox + 340, oy + 24, 18, '#555', 500);
    },
  },
  midi: {
    title: 'IL PROTOCOLLO MIDI', bg: '#fbf6ff', band: '#6a3fb4',
    draw(g) {
      g.fillStyle = '#2a2a30';
      g.fillRect(50, 170, 180, 60);
      g.fillStyle = '#fff';
      for (let i = 0; i < 9; i++) g.fillRect(56 + i * 19, 196, 16, 30);
      g.fillStyle = '#2a2a30';
      g.fillRect(310, 160, 150, 95);
      g.fillStyle = '#6fb6ff';
      g.fillRect(320, 170, 130, 70);
      g.strokeStyle = '#6a3fb4';
      g.lineWidth = 4;
      g.beginPath(); g.moveTo(232, 200); g.lineTo(306, 200); g.moveTo(296, 190); g.lineTo(308, 200); g.lineTo(296, 210); g.stroke();
      label(g, 'messaggi, non suoni', 160, 290, 22, '#6a3fb4', 700);
      label(g, '• Note On / Note Off', 50, 350, 22);
      label(g, '• Velocity 0–127: forza sul tasto', 50, 392, 21);
      label(g, '• Control Change (CC)', 50, 434, 22);
      label(g, '• Program Change', 50, 476, 22);
      label(g, '• 16 canali per porta', 50, 518, 22);
      label(g, 'Nota 60 = Do centrale', 50, 580, 22, '#6a3fb4', 700);
    },
  },
  chain: {
    title: 'LA CATENA AUDIO', bg: '#fffaf3', band: '#d9822b',
    draw(g) {
      const steps = ['Microfono', 'Preamplificatore', 'Interfaccia audio · A/D', 'Computer · DAW', 'Interfaccia audio · D/A', 'Diffusori e cuffie'];
      steps.forEach((s, i) => {
        const y = 160 + i * 86;
        g.fillStyle = i % 2 ? '#fde7cf' : '#fff1e0';
        g.fillRect(70, y, 372, 56);
        g.strokeStyle = '#d9822b';
        g.lineWidth = 3;
        g.strokeRect(70, y, 372, 56);
        label(g, s, 256, y + 37, 21, '#3a2a18', 700, 'center');
        if (i < steps.length - 1) {
          g.fillStyle = '#d9822b';
          g.beginPath(); g.moveTo(244, y + 62); g.lineTo(268, y + 62); g.lineTo(256, y + 80); g.fill();
        }
      });
    },
  },
  timbre: {
    title: 'IL TIMBRO E GLI ARMONICI', bg: '#f3fbfc', band: '#14889b',
    draw(g) {
      const bars = (ox, vals, color) => vals.forEach((v, i) => {
        g.fillStyle = color;
        g.fillRect(ox + i * 34, 380 - v * 190, 22, v * 190);
      });
      bars(50, [1, 0.62, 0.5, 0.38, 0.3, 0.22], '#14889b');
      bars(290, [1, 0.08, 0.6, 0.06, 0.4, 0.05], '#d6332e');
      label(g, 'Violino', 98, 420, 22, '#14889b', 700);
      label(g, 'Clarinetto', 318, 420, 22, '#d6332e', 700);
      label(g, 'Stessa nota, stesso volume:', 50, 500, 21);
      label(g, 'cambiano gli armonici → il timbro', 50, 536, 21, '#14889b', 700);
      label(g, 'fondamentale + armonici', 50, 600, 19, '#333', 500);
    },
  },
  effects: {
    title: 'GLI EFFETTI AUDIO', bg: '#f8f8fb', band: '#33415c',
    draw(g) {
      const rows = [['Riverbero', "simula l'ambiente: stanza, sala, chiesa"], ['Delay', 'ripete il suono: eco'], ['Equalizzatore (EQ)', 'alza o abbassa le frequenze'], ['Filtro passa-alto', 'taglia i bassi'], ['Compressore', 'riduce la dinamica'], ['Chorus', 'raddoppia e allarga']];
      rows.forEach(([a, b], i) => {
        const y = 175 + i * 82;
        g.fillStyle = i % 2 ? '#e9ecf3' : '#ffffff';
        g.fillRect(40, y - 34, 432, 70);
        label(g, a, 56, y - 4, 22, '#33415c', 800);
        label(g, b, 56, y + 24, 17, '#333', 500);
      });
    },
  },
  notation: {
    title: 'NOTAZIONE MUSICALE', bg: '#fffdf7', band: '#8a5a2b',
    draw(g) {
      g.strokeStyle = '#333';
      g.lineWidth = 2;
      for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(40, 220 + i * 18); g.lineTo(472, 220 + i * 18); g.stroke(); }
      g.fillStyle = '#111';
      g.font = '120px serif';
      g.fillText('𝄞', 40, 318);
      const notes = [[150, 274], [210, 265], [270, 256], [330, 247], [390, 238]];
      for (const [x, y] of notes) {
        g.beginPath(); g.ellipse(x, y, 11, 8, -0.4, 0, Math.PI * 2); g.fill();
        g.fillRect(x + 9, y - 58, 3, 58);
      }
      label(g, 'Pentagramma, chiave di violino', 50, 400, 21);
      label(g, 'Software di notazione:', 50, 470, 22, '#8a5a2b', 800);
      label(g, 'MuseScore · Sibelius · Finale', 50, 506, 21);
      label(g, 'scrivere e impaginare spartiti', 50, 552, 20, '#333', 500);
    },
  },
  decibel: {
    title: 'LA SCALA DEI DECIBEL', bg: '#f7f7f7', band: '#b3191e',
    draw(g) {
      const rows = [['0 dB', 'soglia di udibilità'], ['30 dB', 'sussurro'], ['60 dB', 'conversazione'], ['90 dB', 'orchestra'], ['110 dB', 'concerto rock'], ['130 dB', 'soglia del dolore']];
      rows.forEach(([a, b], i) => {
        const y = 175 + i * 82, k = i / (rows.length - 1);
        g.fillStyle = `rgb(${Math.round(60 + k * 180)},${Math.round(170 - k * 130)},70)`;
        g.fillRect(40, y - 36, 120, 64);
        label(g, a, 100, y + 6, 24, '#fff', 800, 'center');
        label(g, b, 180, y + 6, 22, '#222', 600);
      });
    },
  },
};

/* =====================================================================
   Schermi dei computer (canvas): usati dal modulo del quiz per il PC del giocatore e per gli studenti
   ===================================================================== */
export const DESK_ICONS = [
  { id: 'pc', icon: '🖥️', name: 'Questo PC', color: '#4a90d9' },
  { id: 'docs', icon: '📁', name: 'Documenti', color: '#e0b04a' },
  { id: 'scores', icon: '🎼', name: 'Spartiti', color: '#e0b04a' },
  { id: 'musescore', icon: '🎵', name: 'MuseScore', color: '#2f6fd8' },
  { id: 'audacity', icon: '🎧', name: 'Audacity', color: '#f07b2f' },
  { id: 'daw', icon: '🎚️', name: 'Studio DAW', color: '#8a4fd8' },
  { id: 'synth', icon: '🎹', name: 'Sintetizzatore', color: '#d84f8a' },
  { id: 'tuner', icon: '🎸', name: 'Accordatore', color: '#3aa66a' },
  { id: 'metronome', icon: '⏱️', name: 'Metronomo', color: '#c94a3a' },
  { id: 'midi', icon: '🔌', name: 'MIDI Monitor', color: '#5a6b7d' },
  { id: 'theory', icon: '📘', name: 'Teoria musicale', color: '#2f8fb0' },
  { id: 'mixer', icon: '🔊', name: 'Mixer audio', color: '#5a6b7d' },
  { id: 'web', icon: '🌐', name: 'Browser', color: '#2f9fd8' },
  { id: 'calc', icon: '🧮', name: 'Calcolatrice', color: '#6b7580' },
  { id: 'trash', icon: '🗑️', name: 'Cestino', color: '#6b7580' },
  { id: 'quiztec', icon: '📝', name: 'QUIZ TEC', color: '#0aa3b8', main: true },
];

/** Sfondo del desktop: gradiente con onde sonore (comune al PC del giocatore e degli studenti). */
export function drawWallpaper(g, W, H) {
  const gr = g.createLinearGradient(0, 0, W, H);
  gr.addColorStop(0, '#0b2a4a');
  gr.addColorStop(0.55, '#16406b');
  gr.addColorStop(1, '#3a1f5c');
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
  g.lineWidth = Math.max(1, W / 320);
  for (let k = 0; k < 5; k++) {
    g.strokeStyle = `rgba(120,220,255,${0.08 + k * 0.035})`;
    g.beginPath();
    for (let x = 0; x <= W; x += 4) {
      const y = H * 0.62 + Math.sin(x / (W * 0.09) + k * 0.9) * H * (0.05 + k * 0.012) + Math.sin(x / (W * 0.031) + k) * H * 0.01;
      if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
  }
  g.fillStyle = 'rgba(255,255,255,0.06)';
  g.font = `700 ${Math.round(H * 0.07)}px Oswald, Impact, sans-serif`;
  g.textAlign = 'right';
  g.fillText(tr('LICEO MUSICALE'), W * 0.97, H * 0.86);
  g.textAlign = 'left';
}

/** Desktop con le icone (colonne a sinistra), la barra delle applicazioni e l'orologio. */
export function drawDesktop(g, W, H, clock = '10:30', highlight = null) {
  drawWallpaper(g, W, H);
  const s = W / 640;
  const cols = 2, cell = 74 * s;
  DESK_ICONS.forEach((ic, i) => {
    const col = Math.floor(i / 8), row = i % 8;
    if (col >= cols) return;
    const x = 12 * s + col * (cell + 6 * s), y = 10 * s + row * 40 * s;
    if (ic.main || ic.id === highlight) {
      g.fillStyle = 'rgba(80,200,255,0.28)';
      g.fillRect(x - 3 * s, y - 2 * s, cell, 38 * s);
    }
    g.fillStyle = ic.color;
    g.fillRect(x + cell / 2 - 12 * s, y + 2 * s, 24 * s, 20 * s);
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.font = `${Math.round(13 * s)}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
    g.textAlign = 'center';
    g.fillText(ic.icon, x + cell / 2, y + 17 * s);
    g.font = `${ic.main ? 700 : 500} ${Math.round(8.5 * s)}px Inter, "Segoe UI", sans-serif`;
    g.fillStyle = '#ffffff';
    g.fillText(tr(ic.name), x + cell / 2, y + 32 * s);
    g.textAlign = 'left';
  });
  drawTaskbar(g, W, H, clock);
}

export function drawTaskbar(g, W, H, clock, app = null) {
  const s = W / 640, th = 26 * s;
  g.fillStyle = 'rgba(10,16,26,0.92)';
  g.fillRect(0, H - th, W, th);
  g.fillStyle = '#2fa8ff';
  g.fillRect(8 * s, H - th + 5 * s, 16 * s, 16 * s);
  g.fillStyle = '#ffffff';
  g.font = `600 ${Math.round(10 * s)}px Inter, "Segoe UI", sans-serif`;
  g.fillText('♪', 12 * s, H - th + 17 * s);
  if (app) {
    g.fillStyle = 'rgba(80,200,255,0.3)';
    g.fillRect(34 * s, H - th + 3 * s, 86 * s, 20 * s);
    g.fillStyle = '#e8f7ff';
    g.font = `600 ${Math.round(9.5 * s)}px Inter, "Segoe UI", sans-serif`;
    g.fillText(app, 42 * s, H - th + 16.5 * s);
  }
  g.fillStyle = '#e8eef5';
  g.font = `600 ${Math.round(10 * s)}px Inter, "Segoe UI", sans-serif`;
  g.textAlign = 'right';
  g.fillText(clock, W - 10 * s, H - th + 17 * s);
  g.textAlign = 'left';
}

/**
 * Finestra di QUIZ TEC disegnata sullo schermo 3D. st = { view: 'login'|'quiz'|'confirm'|'done', q, answers, timer,
 * name } (q = domanda corrente, answers = indici scelti o −1, timer = testo «mm:ss»).
 */
export function drawQuizWindow(g, W, H, st, questions) {
  const s = W / 640;
  const x0 = 70 * s, y0 = 22 * s, ww = W - 110 * s, wh = H - 60 * s;
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.fillRect(x0 + 5 * s, y0 + 6 * s, ww, wh);
  g.fillStyle = '#f4f7fb';
  g.fillRect(x0, y0, ww, wh);
  g.fillStyle = '#0a8fa3';
  g.fillRect(x0, y0, ww, 26 * s);
  g.fillStyle = '#ffffff';
  g.font = `700 ${Math.round(12 * s)}px Inter, "Segoe UI", sans-serif`;
  g.fillText(`QUIZ TEC · ${tr('Tecnologia Musicale')}`, x0 + 10 * s, y0 + 17.5 * s);
  if (st.timer) {
    g.textAlign = 'right';
    g.fillStyle = st.late ? '#ffd0d0' : '#ffffff';
    g.font = `800 ${Math.round(13 * s)}px "Roboto Mono", Consolas, monospace`;
    g.fillText(`⏱ ${st.timer}`, x0 + ww - 10 * s, y0 + 18 * s);
    g.textAlign = 'left';
  }
  const bx = x0 + 18 * s, by = y0 + 46 * s, bw = ww - 36 * s;
  // raw = testo già pronto (nomi delle persone, risposte già tradotte): niente tr()
  const text = (t, x, y, size, color = '#1d2530', weight = 500, maxW = bw, raw = false) => {
    g.fillStyle = color;
    g.font = `${weight} ${Math.round(size * s)}px Inter, "Segoe UI", sans-serif`;
    wrap(g, raw ? t : tr(t), x, y, maxW, size * s * 1.25);
  };
  if (st.view === 'login') {
    text('Inserisci Nome e Cognome', bx, by + 10 * s, 15, '#0a6f80', 800);
    for (let i = 0; i < 2; i++) {
      g.fillStyle = '#ffffff';
      g.fillRect(bx, by + (34 + i * 46) * s, bw * 0.7, 30 * s);
      g.strokeStyle = '#9fb3c4';
      g.lineWidth = 1.5 * s;
      g.strokeRect(bx, by + (34 + i * 46) * s, bw * 0.7, 30 * s);
    }
    if (st.name) text(st.name, bx + 8 * s, by + 54 * s, 12, '#1d2530', 600, bw, true);
    g.fillStyle = '#0a8fa3';
    g.fillRect(bx, by + 136 * s, 130 * s, 30 * s);
    text('Inizia il test', bx + 18 * s, by + 156 * s, 12, '#ffffff', 700);
    text('10 domande · 25 minuti', bx, by + 196 * s, 11, '#55606c', 500);
  } else if (st.view === 'done') {
    text('✔ Test consegnato', bx, by + 30 * s, 20, '#1a8f4a', 800);
    text('Le risposte sono state inviate al professore.', bx, by + 70 * s, 12, '#1d2530', 500);
    text('Attendi le sue indicazioni.', bx, by + 92 * s, 12, '#1d2530', 500);
  } else {
    const q = questions[st.q] || questions[0];
    text(`Domanda ${st.q + 1} di ${questions.length}`, bx, by, 11, '#0a6f80', 800);
    g.fillStyle = '#d7e2ea';
    g.fillRect(bx, by + 8 * s, bw, 5 * s);
    g.fillStyle = '#0a8fa3';
    g.fillRect(bx, by + 8 * s, bw * ((st.q + 1) / questions.length), 5 * s);
    text(q.q, bx, by + 32 * s, 12.5, '#1d2530', 700);
    q.a.forEach((a, i) => {
      const yy = by + (84 + i * 34) * s;
      const sel = st.answers && st.answers[st.q] === i;
      g.fillStyle = sel ? '#cdeff5' : '#ffffff';
      g.fillRect(bx, yy, bw, 27 * s);
      g.strokeStyle = sel ? '#0a8fa3' : '#c3d0db';
      g.lineWidth = (sel ? 2.4 : 1.2) * s;
      g.strokeRect(bx, yy, bw, 27 * s);
      text(`${'ABCD'[i]}.  ${tr(a)}`, bx + 10 * s, yy + 18 * s, 11, '#1d2530', sel ? 700 : 500, bw, true);
    });
    if (st.view === 'confirm') {
      g.fillStyle = 'rgba(10,20,30,0.55)';
      g.fillRect(x0, y0 + 26 * s, ww, wh - 26 * s);
      g.fillStyle = '#ffffff';
      g.fillRect(x0 + ww * 0.2, y0 + wh * 0.35, ww * 0.6, wh * 0.3);
      text('Consegnare il test?', x0 + ww * 0.2 + 16 * s, y0 + wh * 0.35 + 30 * s, 14, '#0a6f80', 800, ww * 0.5);
    }
  }
}

/** Testo a capo entro maxW (canvas). */
export function wrap(g, text, x, y, maxW, lh) {
  const words = String(text).split(' ');
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (g.measureText(test).width > maxW && line) {
      g.fillText(line, x, y);
      line = w;
      y += lh;
    } else line = test;
  }
  if (line) g.fillText(line, x, y);
  return y;
}

/** Texture condivise degli schermi degli studenti: desktop, quiz (tre varianti) e test consegnato. */
function studentScreens(questions) {
  const make = (draw) => {
    const t = canvasTex(512, 320, draw);
    return new THREE.MeshBasicMaterial({ map: t, toneMapped: false, color: 0xe6e6e6 });
  };
  const quiz = (q, ans) => make((g, W, H) => {
    drawWallpaper(g, W, H);
    drawQuizWindow(g, W, H, { view: 'quiz', q, answers: { [q]: ans }, timer: '' }, questions);
    drawTaskbar(g, W, H, '', 'QUIZ TEC');
  });
  return {
    desk: make((g, W, H) => drawDesktop(g, W, H, '')),
    quiz: [quiz(2, 1), quiz(5, 3), quiz(8, -1)],
    done: make((g, W, H) => {
      drawWallpaper(g, W, H);
      drawQuizWindow(g, W, H, { view: 'done', q: 0 }, questions);
      drawTaskbar(g, W, H, '', 'QUIZ TEC');
    }),
  };
}

/* =====================================================================
   Vista dalle finestre e orologio (aggiornati con l'ora di gioco)
   ===================================================================== */
function daylight(hour) {
  const elev = Math.sin(((hour - 6) / 24) * Math.PI * 2);
  const day = THREE.MathUtils.smoothstep(elev, -0.12, 0.25);
  const dusk = Math.max(0, 1 - Math.abs(elev) / 0.3) * (elev > -0.2 ? 1 : 0);
  return { elev, day, dusk };
}

const _ca = new THREE.Color();
const _cb = new THREE.Color();
/** Panorama dietro le due finestre (le finestre ne mostrano due parti diverse). */
function drawView(g, W, H, hour) {
  const { elev, day, dusk } = daylight(hour);
  const mix = (a, b, k) => _ca.set(a).lerp(_cb.set(b), k);
  const top = mix('#08122a', '#3f86d8', day).lerp(_cb.set('#5b4a8a'), dusk * 0.45).getStyle();
  const bot = mix('#17233f', '#cfe6f6', day).lerp(_cb.set('#f2a25e'), dusk * 0.6).getStyle();
  const gr = g.createLinearGradient(0, 0, 0, H * 0.75);
  gr.addColorStop(0, top);
  gr.addColorStop(1, bot);
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
  const r = lcg(1234);
  if (day < 0.5) {
    g.fillStyle = `rgba(255,255,255,${(0.5 - day) * 1.6})`;
    for (let i = 0; i < 120; i++) g.fillRect(r() * W, r() * H * 0.55, 1.6, 1.6);
    g.fillStyle = `rgba(240,240,225,${(0.5 - day) * 1.8})`;
    g.beginPath();
    g.arc(W * 0.78, H * 0.16, 16, 0, Math.PI * 2);
    g.fill();
  }
  if (day > 0.02) {
    const sx = THREE.MathUtils.clamp((hour - 6) / 12, 0, 1) * W, sy = H * (0.62 - Math.max(0, elev) * 0.55);
    const sg = g.createRadialGradient(sx, sy, 4, sx, sy, 90);
    sg.addColorStop(0, `rgba(255,250,225,${0.95 * day})`);
    sg.addColorStop(0.25, `rgba(255,230,170,${0.35 * day})`);
    sg.addColorStop(1, 'rgba(255,230,170,0)');
    g.fillStyle = sg;
    g.fillRect(sx - 90, sy - 90, 180, 180);
    g.fillStyle = `rgba(255,255,255,${0.55 * day})`;
    for (let i = 0; i < 7; i++) {
      const cx = r() * W, cy = H * (0.12 + r() * 0.25);
      for (let k = 0; k < 5; k++) {
        g.beginPath();
        g.ellipse(cx + k * 22 - 44, cy + Math.sin(k) * 5, 34, 13, 0, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  // Colline lontane, palazzi della città (finestre accese di notte), alberi del cortile
  g.fillStyle = mix('#0e1626', '#7d93a8', day).getStyle();
  g.beginPath();
  g.moveTo(0, H * 0.62);
  for (let x = 0; x <= W; x += 32) g.lineTo(x, H * (0.56 + Math.sin(x / 120) * 0.035 + Math.sin(x / 47) * 0.012));
  g.lineTo(W, H); g.lineTo(0, H);
  g.fill();
  const bc = mix('#0a0f1a', '#5f6f80', day).getStyle();
  for (let x = 0; x < W;) {
    const bw = 28 + r() * 46, bh = H * (0.12 + r() * 0.2);
    g.fillStyle = bc;
    g.fillRect(x, H * 0.72 - bh, bw, bh + H * 0.3);
    if (day < 0.6) {
      g.fillStyle = `rgba(255,214,140,${(0.6 - day) * 1.4})`;
      for (let wy = H * 0.72 - bh + 6; wy < H * 0.72; wy += 9) for (let wx = x + 4; wx < x + bw - 5; wx += 8) if (r() < 0.35) g.fillRect(wx, wy, 4, 5);
    }
    x += bw + 2 + r() * 6;
  }
  const tc = mix('#06110a', '#3d6b3a', day).getStyle();
  g.fillStyle = tc;
  for (let x = -20; x < W + 40; x += 34 + r() * 20) {
    g.beginPath();
    g.ellipse(x, H * 0.9, 34 + r() * 16, 44 + r() * 22, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = mix('#151820', '#a9a49a', day).getStyle();
  g.fillRect(0, H * 0.93, W, H * 0.07);
}

function drawClock(g, W, H, hour) {
  const cx = W / 2, cy = H / 2, R = W / 2 - 10;
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#fcfcfa';
  g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#222';
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2, big = i % 5 === 0;
    g.lineWidth = big ? 5 : 2;
    g.beginPath();
    g.moveTo(cx + Math.sin(a) * (R - (big ? 18 : 9)), cy - Math.cos(a) * (R - (big ? 18 : 9)));
    g.lineTo(cx + Math.sin(a) * (R - 3), cy - Math.cos(a) * (R - 3));
    g.stroke();
  }
  g.fillStyle = '#222';
  g.font = '600 30px Inter, "Segoe UI", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 1; i <= 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.fillText(String(i), cx + Math.sin(a) * (R - 40), cy - Math.cos(a) * (R - 40));
  }
  const h12 = hour % 12, min = (hour % 1) * 60;
  const hand = (a, len, wdt, col) => {
    g.strokeStyle = col;
    g.lineWidth = wdt;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx - Math.sin(a) * 14, cy + Math.cos(a) * 14);
    g.lineTo(cx + Math.sin(a) * len, cy - Math.cos(a) * len);
    g.stroke();
  };
  hand((h12 / 12) * Math.PI * 2, R * 0.52, 9, '#1b1b1b');
  hand((min / 60) * Math.PI * 2, R * 0.78, 6, '#1b1b1b');
  g.fillStyle = '#c0282d';
  g.beginPath(); g.arc(cx, cy, 7, 0, Math.PI * 2); g.fill();
}

/* =====================================================================
   Geometrie
   ===================================================================== */
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o });
const _pe = new THREE.Euler(0, 0, 0, 'YXZ');
const _pm = new THREE.Matrix4();

/** Geometria nel riferimento di una seduta: ruotata (rx, ry, rz) su se stessa, poi portata in (lx, ly, lz). */
function putS(B, material, geo, seat, lx, ly, lz, rx = 0, ry = 0, rz = 0) {
  if (rx || ry || rz) geo.applyMatrix4(_pm.makeRotationFromEuler(_pe.set(rx, ry, rz, 'YXZ')));
  geo.rotateY(seat.f);
  const p = seatPoint(seat, lx, ly, lz);
  geo.translate(p.x, p.y, p.z);
  B.add(material, geo);
}
const boxS = (B, m, seat, w, h, d, lx, ly, lz, rx = 0, ry = 0, rz = 0) => putS(B, m, new THREE.BoxGeometry(w, h, d), seat, lx, ly, lz, rx, ry, rz);

function roundRect(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** Cuscino imbottito orizzontale (rettangolo arrotondato estruso con smusso), centrato in y = 0. */
function cushion(w, d, r, thick, bevel) {
  const g = new THREE.ExtrudeGeometry(roundRect(w, d, r), { depth: thick, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 6 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, -thick / 2, 0);
  return g;
}

/** Profilo tubolare lungo il bordo di un rettangolo arrotondato orizzontale (bordino nero delle sedie). */
function piping(w, d, r, tube) {
  const pts = roundRect(w, d, r).getSpacedPoints(40).slice(0, -1).map((p) => new THREE.Vector3(p.x, 0, -p.y));
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 64, tube, 5, true);
}

/**
 * Sedia scorrevole da laboratorio (riferimento: chi siede guarda verso +Z, pistone in (0, 0)): seduta e schienale
 * imbottiti blu ciano con i bordi neri, scocca e supporto neri, pistone cromato, base a 5 razze con le ruote.
 */
function chairBatch(M, opts = {}) {
  const B = new Batch();
  const seatY = SEAT_TOP - 0.035;
  const cy = (g, x, y, z, rx = 0, ry = 0, rz = 0) => B.add(M.cyan, g, x, y, z, rx, ry, rz);
  const bk = (g, x, y, z, rx = 0, ry = 0, rz = 0) => B.add(M.black, g, x, y, z, rx, ry, rz);
  // Seduta: cuscino ciano, bordino nero sul perimetro, scocca nera più larga sotto
  cy(cushion(0.42, 0.41, 0.07, 0.03, 0.017), 0, seatY, 0.01);
  bk(piping(0.455, 0.445, 0.085, 0.0085), 0, seatY + 0.008, 0.01);
  bk(cushion(0.46, 0.45, 0.08, 0.012, 0.006), 0, seatY - 0.032, 0.01);
  bk(new THREE.BoxGeometry(0.22, 0.045, 0.2), 0, seatY - 0.065, 0);
  bk(new THREE.BoxGeometry(0.16, 0.012, 0.02), 0.16, seatY - 0.07, 0.07, 0, 0.3, 0);
  // Schienale: cuscino ciano verticale con il bordino nero e la scocca nera dietro, leggermente inclinato
  const tilt = -0.13;
  const back = cushion(0.4, 0.32, 0.08, 0.026, 0.015);
  back.rotateX(Math.PI / 2);
  cy(back, 0, 0.86, -0.245, tilt, 0, 0);
  const pipe = piping(0.43, 0.35, 0.095, 0.0085);
  pipe.rotateX(Math.PI / 2);
  bk(pipe, 0, 0.86, -0.25, tilt, 0, 0);
  const shell = cushion(0.42, 0.34, 0.09, 0.01, 0.006);
  shell.rotateX(Math.PI / 2);
  bk(shell, 0, 0.86, -0.27, tilt, 0, 0);
  // Supporto dello schienale (barra piegata)
  bk(new THREE.BoxGeometry(0.06, 0.03, 0.2), 0, seatY - 0.06, -0.15);
  bk(new THREE.BoxGeometry(0.06, 0.3, 0.025), 0, seatY + 0.11, -0.262, tilt, 0, 0);
  // Colonna a gas: guaina nera, pistone cromato
  bk(new THREE.CylinderGeometry(0.032, 0.034, 0.17, 16), 0, 0.2, 0);
  B.add(M.chrome, new THREE.CylinderGeometry(0.021, 0.021, 0.14, 14), 0, 0.345, 0);
  // Base a 5 razze con le ruote piroettanti
  bk(new THREE.CylinderGeometry(0.05, 0.055, 0.06, 16), 0, 0.11, 0);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    const dx = Math.cos(a), dz = Math.sin(a); // direzione della razza (rotateY(−a) porta +X qui)
    const leg = new THREE.BoxGeometry(0.28, 0.035, 0.045);
    leg.translate(0.16, 0, 0);
    leg.rotateZ(-0.08);
    leg.rotateY(-a);
    B.add(M.black, leg, 0, 0.095, 0);
    bk(new THREE.BoxGeometry(0.03, 0.045, 0.03), dx * 0.3, 0.06, dz * 0.3, 0, -a, 0);
    // Ruota doppia: asse perpendicolare alla razza
    for (const o of [-0.011, 0.011]) {
      const wheel = new THREE.CylinderGeometry(0.025, 0.025, 0.016, 12);
      wheel.rotateZ(Math.PI / 2);
      wheel.rotateY(-a + Math.PI / 2);
      bk(wheel, dx * 0.31 + dz * o, 0.026, dz * 0.31 - dx * o);
    }
  }
  if (opts.arms) {
    for (const sx of [-1, 1]) {
      bk(new THREE.BoxGeometry(0.03, 0.2, 0.04), sx * 0.245, seatY + 0.07, -0.04);
      bk(new THREE.BoxGeometry(0.06, 0.03, 0.24), sx * 0.245, seatY + 0.18, 0.0);
    }
  }
  return B;
}

/**
 * Le 18 sedie scorrevoli: tre InstancedMesh (tessuto ciano, plastica nera, cromo) e un corpo cinematico per sedia.
 * set(i, x, z, ry) sposta la sedia i (coordinate dell'aula).
 */
export class ChairSet {
  constructor(I, M, count) {
    this.I = I;
    this.meshes = [];
    for (const [m, geo] of chairBatch(M).merge()) {
      geo.computeBoundingSphere();
      const im = new THREE.InstancedMesh(geo, m, count);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.frustumCulled = false;
      im.castShadow = false;
      im.receiveShadow = true;
      I.group.add(im);
      this.meshes.push(im);
    }
    this.items = [];
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3(1, 1, 1);
    this._y = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < count; i++) {
      const body = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC });
      body.addShape(new CANNON.Box(new CANNON.Vec3(0.26, 0.47, 0.26)), new CANNON.Vec3(0, 0.47, 0));
      body.collisionFilterGroup = GROUPS.NPC;
      body.collisionFilterMask = GROUPS.PLAYER;
      I.physics.addBody(body);
      I.bodies.push(body);
      this.items.push({ x: 0, z: 0, ry: 0, body });
    }
  }

  set(i, x, z, ry) {
    const it = this.items[i];
    it.x = x; it.z = z; it.ry = ry;
    this._q.setFromAxisAngle(this._y, ry);
    this._m.compose(this._p.set(x, 0, z), this._q, this._s);
    for (const m of this.meshes) {
      m.setMatrixAt(i, this._m);
      m.instanceMatrix.needsUpdate = true;
    }
    const o = this.I.toWorld(x, 0, z);
    it.body.position.set(o.x, o.y, o.z);
    it.body.quaternion.setFromEuler(0, ry, 0);
    it.body.aabbNeedsUpdate = true;
  }
}

/* =====================================================================
   Costruzione dell'aula
   ===================================================================== */
function roomMaterials() {
  const noShadow = (m) => { m.userData.noShadow = true; return m; };
  return {
    floor: std(0xffffff, { map: vinylTex(), roughness: 0.4 }),
    wallUp: std(0xf2f1ec, { roughness: 0.93 }),
    wallLow: std(0xbcd2d9, { roughness: 0.82 }),
    rail: std(0x6f8f9b, { roughness: 0.45 }),
    skirt: std(0x3c4046, { roughness: 0.6 }),
    ceil: std(0xffffff, { map: ceilingTex(), roughness: 1 }),
    panel: noShadow(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf2f6ff, emissiveIntensity: 1.3 })),
    laminate: std(0xffffff, { map: laminateTex(), roughness: 0.45 }),
    edge: std(0x2f3337, { roughness: 0.5 }),
    steel: std(0x9aa1a8, { metalness: 0.75, roughness: 0.35 }),
    melamine: std(0xe9ecec, { roughness: 0.7 }),
    plastic: std(0x15171b, { roughness: 0.36 }),
    plasticGrey: std(0x34383f, { roughness: 0.45 }),
    caseGrey: std(0x26292e, { metalness: 0.35, roughness: 0.42 }),
    keys: std(0xffffff, { map: keysTex(), roughness: 0.55 }),
    midiKeys: std(0xffffff, { map: midiKeysTex(), roughness: 0.4 }),
    pad: std(0x1d2a3a, { roughness: 0.95 }),
    tray: std(0x101114, { metalness: 0.4, roughness: 0.6 }),
    trunk: std(0xf4f4f1, { roughness: 0.55 }),
    hole: std(0x1a1a1a, { roughness: 0.9 }),
    cable: std(0x0d0e10, { roughness: 0.6 }),
    tieRed: std(0xc0392b, { roughness: 0.8 }),
    tieBlue: std(0x2e6fd1, { roughness: 0.8 }),
    walnut: std(0x5a3b26, { roughness: 0.42 }),
    whiteboard: std(0xffffff, { map: whiteboardTex(), roughness: 0.16 }),
    alu: std(0xc9ced3, { metalness: 0.85, roughness: 0.3 }),
    pvc: std(0xf5f5f2, { roughness: 0.4 }),
    glass: new THREE.MeshStandardMaterial({ color: 0xe4eef5, transparent: true, opacity: 0.16, roughness: 0.04, metalness: 0.2, depthWrite: false }),
    stone: std(0xd9d3c7, { roughness: 0.32 }),
    radiator: std(0xf3f3ef, { roughness: 0.38, metalness: 0.1 }),
    slat: std(0xdfe3e6, { metalness: 0.35, roughness: 0.35 }),
    door: std(0x9a7650, { roughness: 0.48 }),
    cork: std(0xffffff, { map: corkTex(), roughness: 0.95 }),
    red: std(0xb3191e, { roughness: 0.35, metalness: 0.2 }),
    cyan: std(0x12b5cf, { roughness: 0.8 }),
    black: std(0x101113, { roughness: 0.55 }),
    chrome: std(0xd9dde2, { metalness: 0.95, roughness: 0.18 }),
    paper: std(0xf7f6f1, { roughness: 0.9 }),
    folderBlue: std(0x2a5da8, { roughness: 0.6 }),
    folderRed: std(0xa83a2a, { roughness: 0.6 }),
    mug: std(0xf0efe8, { roughness: 0.3 }),
    green: noShadow(new THREE.MeshStandardMaterial({ color: 0x0b2a12, emissive: 0x39d46a, emissiveIntensity: 1.6 })),
    ledOn: noShadow(new THREE.MeshStandardMaterial({ color: 0x0b1a2a, emissive: 0x3aa0ff, emissiveIntensity: 2.6 })),
    ledOff: std(0x1d2025, { roughness: 0.4 }),
    scrOff: new THREE.MeshStandardMaterial({ color: 0x040507, roughness: 0.12, metalness: 0 }),
    plates: std(0xffffff, { map: plateAtlas(), roughness: 0.4 }),
    corridor: new THREE.MeshBasicMaterial({ map: corridorTex(), color: 0x8a8a8a }),
  };
}

/** Piano nel riferimento di una seduta con le UV di una cella dell'atlante delle targhette (n = 1..18). */
function plateGeo(n, w, h) {
  const geo = new THREE.PlaneGeometry(w, h);
  const c = (n - 1) % 6, r = Math.floor((n - 1) / 6);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (c + uv.getX(i)) / 6, 1 - (r + 1 - uv.getY(i)) / 3);
  return geo;
}

/** Piano con le UV di una parte [u0, u1] della texture (vista dalle finestre). */
function sliceGeo(w, h, u0, u1) {
  const geo = new THREE.PlaneGeometry(w, h);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, u0 + uv.getX(i) * (u1 - u0));
  return geo;
}

export function buildQuizRoom(I, questions) {
  const { w, d, h } = QROOM;
  const M = roomMaterials();
  const B = new Batch();
  const body = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: I.staticMaterial });
  const solid = (hx, hy, hz, x, y, z, ry = 0) => {
    const q = new CANNON.Quaternion();
    if (ry) q.setFromEuler(0, ry, 0);
    body.addShape(new CANNON.Box(new CANNON.Vec3(hx, hy, hz)), new CANNON.Vec3(x, y, z), q);
  };
  const camBlock = (bw, bh, bd, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), M.black);
    m.position.set(x, y, z);
    m.visible = false;
    I.group.add(m);
    I.collidables.push(m);
  };
  const wall = (bw, bh, bd, x, y, z) => {
    B.box(M.wallUp, bw, bh, bd, x, y, z);
    solid(bw / 2, bh / 2, bd / 2, x, y, z);
    camBlock(bw, bh, bd, x, y, z);
  };
  const add = (geo, mat, x, y, z, ry = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    I.group.add(m);
    return m;
  };

  /* ---------- Pavimento, soffitto, muri ---------- */
  const floor = add(new THREE.PlaneGeometry(w, d), M.floor, 0, 0.003, 0);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  const ceil = add(new THREE.PlaneGeometry(w, d), M.ceil, 0, h, 0);
  ceil.rotation.x = Math.PI / 2;
  camBlock(w + 1, 0.2, d + 1, 0, h + 0.1, 0);
  solid(w / 2 + 0.5, 0.1, d / 2 + 0.5, 0, h + 0.1, 0);
  // Pareti laterali piene
  for (const sx of [-1, 1]) wall(T, h, d + 2 * T, sx * (HW + T / 2), h / 2, 0);
  // Parete di fondo con le due finestre alte
  const bz = -HD - T / 2;
  const wl = WIN.xs[0] - WIN.w / 2, wr = WIN.xs[1] + WIN.w / 2;
  wall(wl + HW, h, T, (-HW + wl) / 2, h / 2, bz);
  wall(HW - wr, h, T, (wr + HW) / 2, h / 2, bz);
  wall(WIN.xs[1] - WIN.xs[0] - WIN.w, h, T, 0, h / 2, bz);
  for (const cx of WIN.xs) {
    wall(WIN.w, WIN.y0, T, cx, WIN.y0 / 2, bz);
    wall(WIN.w, h - WIN.y1, T, cx, (h + WIN.y1) / 2, bz);
  }
  // Parete d'ingresso con la porta (spostata a destra)
  const fz = HD + T / 2, dl = QDOOR.x - QDOOR.w / 2, dr = QDOOR.x + QDOOR.w / 2;
  wall(dl + HW, h, T, (-HW + dl) / 2, h / 2, fz);
  wall(HW - dr, h, T, (dr + HW) / 2, h / 2, fz);
  wall(QDOOR.w, h - QDOOR.h, T, QDOOR.x, (h + QDOOR.h) / 2, fz);
  // Zoccolo tinteggiato (fino all'altezza dei davanzali), listello e battiscopa su tutte le pareti
  const band = 0.9;
  const strip = (len, x, z, ry, y0 = 0, y1 = band) => {
    B.box(M.wallLow, len, y1 - y0, 0.006, x, (y0 + y1) / 2, z, ry);
  };
  for (const sx of [-1, 1]) {
    strip(d, sx * (HW - 0.003), 0, Math.PI / 2);
    B.box(M.rail, 0.025, 0.035, d, sx * (HW - 0.012), band, 0);
    B.box(M.skirt, 0.014, 0.09, d, sx * (HW - 0.007), 0.045, 0);
  }
  strip(w, 0, -HD + 0.003, 0);
  B.box(M.rail, w, 0.035, 0.025, 0, band, -HD + 0.012);
  B.box(M.skirt, w, 0.09, 0.014, 0, 0.045, -HD + 0.007);
  for (const [x0, x1] of [[-HW, dl], [dr, HW]]) {
    strip(x1 - x0, (x0 + x1) / 2, HD - 0.003, 0);
    B.box(M.rail, x1 - x0, 0.035, 0.025, (x0 + x1) / 2, band, HD - 0.012);
    B.box(M.skirt, x1 - x0, 0.09, 0.014, (x0 + x1) / 2, 0.045, HD - 0.007);
  }

  /* ---------- Controsoffitto: pannelli LED e luci ---------- */
  for (const px of [-2.6, 2.6]) {
    for (const pz of [3.0, 0.0, -3.0]) {
      B.box(M.panel, 1.18, 0.02, 0.58, px, h - 0.012, pz);
      B.box(M.alu, 1.24, 0.016, 0.03, px, h - 0.01, pz - 0.305);
      B.box(M.alu, 1.24, 0.016, 0.03, px, h - 0.01, pz + 0.305);
      B.box(M.alu, 0.03, 0.016, 0.64, px - 0.605, h - 0.01, pz);
      B.box(M.alu, 0.03, 0.016, 0.64, px + 0.605, h - 0.01, pz);
    }
  }
  for (const pz of [1.6, -1.6]) B.box(M.panel, 0.58, 0.02, 0.58, 0, h - 0.012, pz);
  I.ambient(0xf4f7ff, 0x8a8780, 0.62);
  for (const px of [-2.6, 2.6]) for (const pz of [2.2, -2.3]) I.light(px, h - 0.35, pz, 0xf3f6ff, 13, { fixture: 'none' });
  const sun = new THREE.PointLight(0xfff1da, 0, 0, 2);
  sun.position.set(0, 2.7, -HD + 0.9);
  I.group.add(sun);

  /* ---------- Finestre alte (solo sulla parete di fronte all'ingresso) ---------- */
  const viewCanvas = document.createElement('canvas');
  viewCanvas.width = 1024;
  viewCanvas.height = 384;
  const viewTex = new THREE.CanvasTexture(viewCanvas);
  viewTex.colorSpace = THREE.SRGBColorSpace;
  const viewMat = new THREE.MeshBasicMaterial({ map: viewTex, toneMapped: false });
  const winH = WIN.y1 - WIN.y0, wy = (WIN.y0 + WIN.y1) / 2;
  WIN.xs.forEach((cx, i) => {
    const view = add(sliceGeo(WIN.w + 0.1, winH + 0.1, i ? 0.55 : 0.05, i ? 0.95 : 0.45), viewMat, cx, wy, -HD - T - 0.06);
    view.castShadow = false;
    // Telaio in PVC: cornice, montante centrale, traverso del sopraluce, ante con le maniglie
    const gz = -HD - T + 0.07;
    B.box(M.pvc, WIN.w, 0.07, 0.09, cx, WIN.y1 - 0.035, gz);
    B.box(M.pvc, WIN.w, 0.07, 0.09, cx, WIN.y0 + 0.035, gz);
    B.box(M.pvc, 0.07, winH, 0.09, cx - WIN.w / 2 + 0.035, wy, gz);
    B.box(M.pvc, 0.07, winH, 0.09, cx + WIN.w / 2 - 0.035, wy, gz);
    B.box(M.pvc, 0.08, 2.4, 0.08, cx, WIN.y0 + 1.2, gz + 0.01);
    B.box(M.pvc, WIN.w, 0.08, 0.09, cx, WIN.y0 + 2.4, gz);
    for (const s of [-1, 1]) {
      B.box(M.pvc, 0.82, 0.05, 0.06, cx + s * 0.46, WIN.y0 + 0.1, gz + 0.03);
      B.box(M.pvc, 0.82, 0.05, 0.06, cx + s * 0.46, WIN.y0 + 2.31, gz + 0.03);
      B.box(M.pvc, 0.05, 2.2, 0.06, cx + s * 0.85, WIN.y0 + 1.2, gz + 0.03);
      B.box(M.alu, 0.03, 0.14, 0.04, cx + s * 0.08, WIN.y0 + 1.15, gz + 0.07);
      B.box(M.alu, 0.03, 0.03, 0.06, cx + s * 0.08, WIN.y0 + 1.2, gz + 0.05);
    }
    solid(WIN.w / 2, winH / 2, 0.06, cx, wy, gz - 0.02);
    camBlock(WIN.w, winH, 0.06, cx, wy, gz - 0.02);
    for (const [gx, gy, gw, gh] of [[cx - 0.46, WIN.y0 + 1.2, 0.78, 2.16], [cx + 0.46, WIN.y0 + 1.2, 0.78, 2.16], [cx, WIN.y0 + 2.47, WIN.w - 0.14, 0.95]]) {
      const pane = add(new THREE.PlaneGeometry(gw, gh), M.glass, gx, gy, gz + 0.012);
      pane.renderOrder = 2;
    }
    // Davanzale interno in pietra, termosifone a lamelle sotto la finestra
    B.box(M.stone, WIN.w + 0.12, 0.035, T + 0.08, cx, WIN.y0 - 0.0175, -HD - T / 2 + 0.04);
    for (let k = 0; k < 18; k++) B.box(M.radiator, 0.055, 0.56, 0.085, cx - 0.68 + k * 0.08, 0.43, -HD + 0.075);
    B.box(M.radiator, 1.46, 0.035, 0.05, cx, 0.72, -HD + 0.075);
    B.box(M.radiator, 1.46, 0.035, 0.05, cx, 0.14, -HD + 0.075);
    B.cyl(M.chrome, 0.012, 0.012, 0.14, 8, cx - 0.76, 0.07, -HD + 0.08);
    B.cyl(M.radiator, 0.028, 0.028, 0.06, 12, cx - 0.76, 0.75, -HD + 0.08);
    solid(0.74, 0.37, 0.07, cx, 0.37, -HD + 0.07);
    // Veneziana alzata a metà del sopraluce
    B.box(M.slat, WIN.w - 0.1, 0.05, 0.06, cx, WIN.y1 - 0.1, gz + 0.09);
    for (let k = 0; k < 14; k++) B.add(M.slat, new THREE.BoxGeometry(WIN.w - 0.14, 0.003, 0.05), cx, WIN.y1 - 0.15 - k * 0.042, gz + 0.09, 0.55, 0, 0);
    B.add(M.slat, new THREE.CylinderGeometry(0.003, 0.003, 0.9, 4), cx + WIN.w / 2 - 0.15, WIN.y1 - 0.6, gz + 0.12);
  });
  // Macchie di sole sul pavimento davanti alle finestre (additive, intensità secondo l'ora)
  const patchTex = canvasTex(128, 128, (g, cw, ch) => {
    const gr = g.createRadialGradient(cw / 2, ch / 2, 10, cw / 2, ch / 2, cw / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.65, 'rgba(255,255,255,0.75)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, cw, ch);
  });
  const patchMat = new THREE.MeshBasicMaterial({ map: patchTex, color: 0xffe9c4, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  for (const cx of WIN.xs) {
    const geo = new THREE.PlaneGeometry(WIN.w * 1.05, 2.6);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setX(i, pos.getX(i) + (1.3 - pos.getY(i)) * 0.25);
    const p = add(geo, patchMat, cx, 0.006, -HD + 1.3);
    p.rotation.x = -Math.PI / 2;
    p.renderOrder = 3;
  }

  /* ---------- Porta dell'aula (verso il laboratorio) ---------- */
  add(new THREE.PlaneGeometry(QDOOR.w, QDOOR.h), M.corridor, QDOOR.x, QDOOR.h / 2, HD + 0.06, Math.PI);
  for (const sx of [-1, 1]) B.box(M.alu, 0.07, QDOOR.h + 0.05, T + 0.02, QDOOR.x + sx * (QDOOR.w / 2 + 0.035), (QDOOR.h + 0.05) / 2, HD + T / 2);
  B.box(M.alu, QDOOR.w + 0.14, 0.07, T + 0.02, QDOOR.x, QDOOR.h + 0.035, HD + T / 2);
  const pivot = new THREE.Group();
  pivot.position.set(dl + 0.03, 0, HD - 0.03);
  const leafB = new Batch();
  leafB.box(M.door, QDOOR.w - 0.06, QDOOR.h - 0.04, 0.045, (QDOOR.w - 0.06) / 2, QDOOR.h / 2, 0);
  leafB.box(M.glass, 0.16, 0.9, 0.05, (QDOOR.w - 0.06) / 2 + 0.26, 1.45, 0);
  leafB.box(M.alu, QDOOR.w - 0.1, 0.18, 0.05, (QDOOR.w - 0.06) / 2, 0.11, 0);
  leafB.box(M.alu, 0.12, 0.022, 0.05, QDOOR.w - 0.2, 1.05, -0.05);
  leafB.box(M.alu, 0.03, 0.05, 0.05, QDOOR.w - 0.16, 1.05, -0.03);
  for (const [m, geo] of leafB.merge()) {
    const mesh = new THREE.Mesh(geo, m);
    mesh.castShadow = !m.transparent;
    mesh.receiveShadow = true;
    pivot.add(mesh);
  }
  I.group.add(pivot);
  solid(QDOOR.w / 2, QDOOR.h / 2, 0.12, QDOOR.x, QDOOR.h / 2, HD + 0.1);
  camBlock(QDOOR.w, QDOOR.h, 0.1, QDOOR.x, QDOOR.h / 2, HD + 0.1);
  I.sign('USCITA', '#7dff9a', 0.6, 0.2, QDOOR.x, QDOOR.h + 0.25, HD - 0.012, Math.PI);
  I.sign('LABORATORIO MUSICALE', '#ffd27a', 1.3, 0.22, QDOOR.x, QDOOR.h + 0.55, HD - 0.012, Math.PI, 'rgba(14,16,22,0.95)');
  // Interruttori e termostato accanto alla porta
  B.box(M.pvc, 0.08, 0.12, 0.02, dl - 0.25, 1.1, HD - 0.01);
  B.box(M.pvc, 0.09, 0.09, 0.025, dl - 0.25, 1.5, HD - 0.0125);

  /* ---------- Scrivanie: file a parete e file centrali contrapposte ---------- */
  const zW0 = 2.65, zW1 = -3.85, zC0 = 2.1, zC1 = -3.3;
  for (const sx of [-1, 1]) {
    // Fila a parete: piano continuo, bordo scuro, gambe, pannello di fondo, canalina portacavi e canalina a muro
    const x0 = sx * (HW - 0.375), len = zW0 - zW1, zc = (zW0 + zW1) / 2;
    B.box(M.laminate, 0.75, 0.03, len, x0, DESK_TOP - 0.015, zc, 0, [1, len / 0.75]);
    B.box(M.edge, 0.014, 0.032, len, sx * (HW - 0.75) - sx * 0.007, DESK_TOP - 0.016, zc);
    B.box(M.melamine, 0.02, 0.5, len, sx * (HW - 0.06), 0.47, zc);
    B.box(M.tray, 0.16, 0.07, len - 0.2, sx * (HW - 0.17), DESK_TOP - 0.12, zc);
    B.box(M.trunk, 0.05, 0.11, len + 0.6, sx * (HW - 0.025), 0.98, zc);
    for (const z of [zW0 - 0.03, zW1 + 0.03, ...[1.35, 0.05, -1.25, -2.55]]) {
      B.box(M.steel, 0.05, DESK_TOP - 0.03, 0.05, sx * (HW - 0.72), (DESK_TOP - 0.03) / 2, z);
      B.box(M.steel, 0.66, 0.04, 0.04, x0, DESK_TOP - 0.05, z);
    }
    solid(0.375, (DESK_TOP + 0.02) / 2, len / 2, x0, (DESK_TOP + 0.02) / 2, zc);
    // Fila centrale: piano, bordo verso lo studente, pannello di cortesia sul corridoio, gambe a T, canalina
    const cx = sx * 0.925, clen = zC0 - zC1, czc = (zC0 + zC1) / 2;
    B.box(M.laminate, 0.75, 0.03, clen, cx, DESK_TOP - 0.015, czc, 0, [1, clen / 0.75]);
    B.box(M.edge, 0.014, 0.032, clen, sx * 1.307, DESK_TOP - 0.016, czc);
    B.box(M.edge, 0.014, 0.032, clen, sx * 0.543, DESK_TOP - 0.016, czc);
    B.box(M.melamine, 0.02, 0.56, clen, sx * 0.57, 0.43, czc);
    B.box(M.tray, 0.16, 0.07, clen - 0.2, sx * 0.67, DESK_TOP - 0.12, czc);
    for (const z of [zC0 - 0.04, zC1 + 0.04, czc]) {
      B.box(M.steel, 0.05, DESK_TOP - 0.03, 0.05, sx * 1.22, (DESK_TOP - 0.03) / 2, z);
      B.box(M.steel, 0.62, 0.04, 0.04, cx, DESK_TOP - 0.05, z);
      B.box(M.steel, 0.05, 0.04, 0.6, sx * 1.22, 0.02, z);
    }
    solid(0.375, (DESK_TOP + 0.02) / 2, clen / 2, cx, (DESK_TOP + 0.02) / 2, czc);
  }
  // Prese sulla canalina a muro, una coppia per postazione
  for (const st of STATIONS) {
    if (!st.wall) continue;
    for (const o of [-0.12, 0.12]) {
      const p = seatPoint(st, o, 0.98, HW - Math.abs(st.x) - 0.05);
      B.box(M.pvc, 0.012, 0.07, 0.07, p.x, p.y, p.z, 0);
      B.box(M.hole, 0.004, 0.012, 0.03, p.x - Math.sign(st.x) * -0.004, p.y, p.z);
    }
  }

  /* ---------- Attrezzatura delle postazioni ---------- */
  const screens = [];
  const leds = [];
  const plateY = 1.62;
  const MIDI_AT = new Set([2, 5, 7, 11, 14, 17]);
  for (const st of STATIONS) {
    const n = st.n;
    // Monitor da 24": cornice, retro, supporto e base
    boxS(B, M.plastic, st, 0.56, 0.335, 0.022, 0, DESK_TOP + 0.335, KNEE + 0.45);
    boxS(B, M.plasticGrey, st, 0.48, 0.26, 0.04, 0, DESK_TOP + 0.345, KNEE + 0.48);
    boxS(B, M.caseGrey, st, 0.06, 0.25, 0.022, 0, DESK_TOP + 0.13, KNEE + 0.5, -0.12);
    boxS(B, M.caseGrey, st, 0.24, 0.012, 0.18, 0, DESK_TOP + 0.006, KNEE + 0.5);
    boxS(B, M.plasticGrey, st, 0.07, 0.008, 0.004, 0, DESK_TOP + 0.183, KNEE + 0.438);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.525, 0.296), M.scrOff);
    scr.position.copy(seatPoint(st, 0, DESK_TOP + 0.343, KNEE + 0.4385));
    scr.rotation.y = st.f + Math.PI;
    I.group.add(scr);
    screens.push(scr);
    // Computer sul pavimento sotto la scrivania (a sinistra delle gambe), con il LED d'accensione
    boxS(B, M.caseGrey, st, 0.19, 0.4, 0.42, 0.45, 0.2, KNEE + 0.33);
    boxS(B, M.plastic, st, 0.18, 0.39, 0.006, 0.45, 0.2, KNEE + 0.118);
    boxS(B, M.hole, st, 0.05, 0.012, 0.004, 0.45, 0.33, KNEE + 0.114);
    const ledGeo = new THREE.CircleGeometry(0.008, 10);
    ledGeo.rotateY(Math.PI + st.f);
    const lp = seatPoint(st, 0.45, 0.365, KNEE + 0.113);
    ledGeo.translate(lp.x, lp.y, lp.z);
    const led = new THREE.Mesh(ledGeo, M.ledOff);
    I.group.add(led);
    leds.push(led);
    // Tastiera (con i tasti), tappetino e mouse
    boxS(B, M.plastic, st, 0.44, 0.02, 0.145, 0.04, DESK_TOP + 0.01, KNEE + 0.18, 0.04);
    const keys = new THREE.PlaneGeometry(0.42, 0.13);
    putS(B, M.keys, keys, st, 0.04, DESK_TOP + 0.0215, KNEE + 0.18, -Math.PI / 2 + 0.04, Math.PI);
    boxS(B, M.pad, st, 0.24, 0.003, 0.2, -0.3, DESK_TOP + 0.0015, KNEE + 0.15);
    const mouse = new THREE.SphereGeometry(0.05, 16, 10);
    mouse.scale(0.62, 0.34, 1);
    putS(B, M.plastic, mouse, st, -0.3, DESK_TOP + 0.006, KNEE + 0.14);
    // Cavi: fascio dietro il monitor fino al passacavi, con la fascetta a strappo
    putS(B, M.cable, new THREE.CylinderGeometry(0.007, 0.007, 0.22, 6), st, 0.03, DESK_TOP + 0.11, KNEE + 0.56);
    putS(B, M.cable, new THREE.CylinderGeometry(0.005, 0.005, 0.22, 6), st, -0.02, DESK_TOP + 0.11, KNEE + 0.565);
    putS(B, M.cable, new THREE.TorusGeometry(0.02, 0.006, 6, 14), st, 0, DESK_TOP + 0.001, KNEE + 0.62, Math.PI / 2);
    putS(B, n % 2 ? M.tieRed : M.tieBlue, new THREE.TorusGeometry(0.014, 0.004, 6, 12), st, 0.005, DESK_TOP + 0.15, KNEE + 0.562, Math.PI / 2);
    putS(B, M.cable, new THREE.CylinderGeometry(0.009, 0.009, 0.62, 6), st, 0.04, 0.42, KNEE + 0.66);
    // Targhetta numerata ben visibile dal corridoio (sul muro o su un'asta in fondo alla scrivania) e sul bordo
    const plateLz = st.wall ? HW - Math.abs(st.x) - 0.012 : KNEE + 0.72;
    if (!st.wall) {
      putS(B, M.steel, new THREE.CylinderGeometry(0.012, 0.012, plateY - DESK_TOP - 0.08, 8), st, 0, (plateY + DESK_TOP - 0.08) / 2, plateLz + 0.012);
      boxS(B, M.pvc, st, 0.37, 0.2, 0.012, 0, plateY, plateLz + 0.012);
    } else boxS(B, M.pvc, st, 0.37, 0.2, 0.008, 0, plateY, plateLz + 0.004);
    putS(B, M.plates, plateGeo(n, 0.34, 0.17), st, 0, plateY, plateLz - 0.002, 0, Math.PI);
    if (!st.wall) putS(B, M.plates, plateGeo(n, 0.34, 0.17), st, 0, plateY, plateLz + 0.026, 0, 0);
    putS(B, M.plates, plateGeo(n, 0.1, 0.05), st, 0, DESK_TOP - 0.016, KNEE - 0.017, 0, Math.PI);
    // Cuffie appese al gancio sotto il bordo (destra) su metà delle postazioni
    if (n % 2 === 1) {
      boxS(B, M.steel, st, 0.015, 0.05, 0.05, -0.56, DESK_TOP - 0.05, KNEE + 0.03);
      const bandG = new THREE.TorusGeometry(0.085, 0.011, 8, 20, Math.PI);
      putS(B, M.plastic, bandG, st, -0.56, DESK_TOP - 0.16, KNEE + 0.035, 0, Math.PI / 2);
      for (const o of [-0.085, 0.085]) {
        const cup = new THREE.CylinderGeometry(0.045, 0.045, 0.035, 16);
        cup.rotateX(Math.PI / 2);
        putS(B, M.plastic, cup, st, -0.56, DESK_TOP - 0.17, KNEE + 0.035 + o, 0, Math.PI / 2);
      }
    }
    // Tastiere MIDI (25 tasti) su alcune postazioni, con il cavo USB e il cavo di scorta avvolto
    if (MIDI_AT.has(n)) {
      boxS(B, M.plasticGrey, st, 0.38, 0.045, 0.16, 0.47, DESK_TOP + 0.0225, KNEE + 0.26);
      putS(B, M.midiKeys, new THREE.PlaneGeometry(0.34, 0.09), st, 0.47, DESK_TOP + 0.046, KNEE + 0.22, -Math.PI / 2, Math.PI);
      for (let k = 0; k < 4; k++) putS(B, M.plastic, new THREE.CylinderGeometry(0.009, 0.009, 0.012, 10), st, 0.36 + k * 0.05, DESK_TOP + 0.05, KNEE + 0.315);
      const p0 = seatPoint(st, 0.47, DESK_TOP + 0.03, KNEE + 0.34), p1 = seatPoint(st, 0.4, DESK_TOP + 0.02, KNEE + 0.5), p2 = seatPoint(st, 0.25, DESK_TOP + 0.01, KNEE + 0.62), p3 = seatPoint(st, 0.08, DESK_TOP + 0.005, KNEE + 0.62);
      B.add(M.cable, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([p0, p1, p2, p3]), 16, 0.004, 5, false));
      for (let k = 0; k < 3; k++) putS(B, M.cable, new THREE.TorusGeometry(0.045, 0.004, 5, 18), st, 0.33, DESK_TOP + 0.005 + k * 0.007, KNEE + 0.6, Math.PI / 2);
    }
  }

  /* ---------- Sedie scorrevoli (una per postazione) ---------- */
  const chairs = new ChairSet(I, M, STATIONS.length);
  STATIONS.forEach((st, i) => chairs.set(i, st.x + st.bx * CHAIR_BACK, st.z + st.bz * CHAIR_BACK, st.f));

  /* ---------- Cattedra con sedia, portatile, appunti e casse ---------- */
  const C = CATTEDRA;
  B.box(M.walnut, C.w, 0.035, C.d, C.x, 0.7425, C.z);
  for (const sx of [-1, 1]) B.box(M.melamine, 0.03, 0.725, C.d - 0.02, C.x + sx * (C.w / 2 - 0.015), 0.3625, C.z);
  B.box(M.melamine, C.w - 0.06, 0.5, 0.02, C.x, 0.45, C.z - C.d / 2 + 0.03);
  B.box(M.melamine, 0.42, 0.6, 0.68, C.x + 0.62, 0.3, C.z + 0.02);
  for (let k = 0; k < 3; k++) {
    B.box(M.edge, 0.4, 0.004, 0.005, C.x + 0.62, 0.2 + k * 0.2, C.z + C.d / 2 - 0.035);
    B.box(M.alu, 0.12, 0.012, 0.02, C.x + 0.62, 0.15 + k * 0.2, C.z + C.d / 2 - 0.025);
  }
  solid(C.w / 2, 0.38, C.d / 2, C.x, 0.38, C.z);
  // Portatile aperto verso il professore (registro elettronico), pila di compiti, cartelline, portapenne, tazza, casse
  const top = 0.76;
  B.box(M.caseGrey, 0.34, 0.018, 0.24, C.x - 0.1, top + 0.009, C.z + 0.12);
  const lid = new THREE.Group();
  lid.position.set(C.x - 0.1, top + 0.018, C.z);
  lid.rotation.x = -0.26; // inclinato all'indietro, lontano dal professore
  const lidBack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.23, 0.01), M.caseGrey);
  lidBack.position.y = 0.115;
  lidBack.castShadow = true;
  const lapTex = canvasTex(256, 168, (g, cw, ch) => {
    g.fillStyle = '#f2f5f9';
    g.fillRect(0, 0, cw, ch);
    g.fillStyle = '#1b5fb4';
    g.fillRect(0, 0, cw, 20);
    g.fillStyle = '#fff';
    g.font = '700 11px Inter, sans-serif';
    g.fillText(tr('Registro elettronico'), 8, 14);
    for (let r = 0; r < 9; r++) {
      g.fillStyle = r % 2 ? '#e6ecf3' : '#ffffff';
      g.fillRect(6, 26 + r * 15, cw - 12, 14);
      g.fillStyle = '#7a8796';
      g.fillRect(12, 31 + r * 15, 70 + ((r * 37) % 50), 4);
      g.fillStyle = r % 3 ? '#2f9e5a' : '#d9822b';
      g.fillRect(cw - 40, 30 + r * 15, 22, 6);
    }
  });
  const lapScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.31, 0.2), new THREE.MeshBasicMaterial({ map: lapTex, toneMapped: false, color: 0xdddddd }));
  lapScreen.position.set(0, 0.118, 0.0055);
  lid.add(lidBack, lapScreen);
  I.group.add(lid);
  for (let k = 0; k < 6; k++) B.box(M.paper, 0.21, 0.004, 0.297, C.x + 0.45 + (k % 2) * 0.006, top + 0.002 + k * 0.004, C.z - 0.1, k * 0.02);
  B.box(M.folderBlue, 0.24, 0.012, 0.32, C.x - 0.6, top + 0.006, C.z - 0.08, 0.1);
  B.box(M.folderRed, 0.24, 0.012, 0.32, C.x - 0.6, top + 0.018, C.z - 0.06, -0.05);
  B.cyl(M.plastic, 0.035, 0.035, 0.1, 14, C.x + 0.3, top + 0.05, C.z + 0.25);
  for (const [px, col] of [[0.29, M.folderBlue], [0.31, M.red], [0.3, M.plastic]]) B.cyl(col, 0.004, 0.004, 0.15, 6, C.x + px, top + 0.11, C.z + 0.25 + (px - 0.3) * 2, 0.1);
  B.cyl(M.mug, 0.04, 0.036, 0.095, 16, C.x + 0.18, top + 0.0475, C.z + 0.27);
  B.add(M.mug, new THREE.TorusGeometry(0.025, 0.007, 6, 12), C.x + 0.225, top + 0.05, C.z + 0.27, 0, 0, Math.PI / 2);
  for (const sx of [-1, 1]) {
    B.box(M.plastic, 0.15, 0.24, 0.18, C.x + sx * 0.78, top + 0.12, C.z + 0.22, sx * 0.25);
    const woof = new THREE.CylinderGeometry(0.05, 0.05, 0.01, 18);
    woof.rotateX(Math.PI / 2);
    woof.rotateY(sx * 0.25 + Math.PI);
    B.add(M.plasticGrey, woof, C.x + sx * 0.78 - Math.sin(sx * 0.25) * 0.09, top + 0.08, C.z + 0.22 - Math.cos(sx * 0.25) * 0.09);
  }
  // Sedia del professore: nera con i braccioli (gruppo a parte, scorre come le altre)
  const tChair = new THREE.Group();
  for (const [m, geo] of chairBatch({ ...M, cyan: M.black }, { arms: true }).merge()) {
    const mesh = new THREE.Mesh(geo, m);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    tChair.add(mesh);
  }
  I.group.add(tChair);
  const tBody = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC });
  tBody.addShape(new CANNON.Box(new CANNON.Vec3(0.28, 0.47, 0.28)), new CANNON.Vec3(0, 0.47, 0));
  tBody.collisionFilterGroup = GROUPS.NPC;
  tBody.collisionFilterMask = GROUPS.PLAYER;
  I.physics.addBody(tBody);
  I.bodies.push(tBody);
  const teacherChair = {
    group: tChair, body: tBody,
    set(x, z, ry) {
      tChair.position.set(x, 0, z);
      tChair.rotation.y = ry;
      const o = I.toWorld(x, 0, z);
      tBody.position.set(o.x, o.y, o.z);
      tBody.quaternion.setFromEuler(0, ry, 0);
      tBody.aabbNeedsUpdate = true;
    },
  };
  const TS = TEACHER_SEAT;
  teacherChair.set(TS.x + TS.bx * CHAIR_BACK, TS.z + TS.bz * CHAIR_BACK, TS.f);

  /* ---------- Lavagna, proiettore, bacheca, orologio ---------- */
  const wbX = -1.9, wbY = 1.55, wbZ = HD - 0.025;
  add(new THREE.PlaneGeometry(3.0, 1.2), M.whiteboard, wbX, wbY, wbZ - 0.012, Math.PI);
  B.box(M.alu, 3.08, 0.04, 0.03, wbX, wbY + 0.62, wbZ - 0.01);
  B.box(M.alu, 3.08, 0.04, 0.03, wbX, wbY - 0.62, wbZ - 0.01);
  B.box(M.alu, 0.04, 1.24, 0.03, wbX - 1.52, wbY, wbZ - 0.01);
  B.box(M.alu, 0.04, 1.24, 0.03, wbX + 1.52, wbY, wbZ - 0.01);
  B.box(M.alu, 0.8, 0.02, 0.07, wbX + 0.6, wbY - 0.65, wbZ - 0.045);
  for (const [k, m] of [[0, M.folderBlue], [1, M.red], [2, M.plastic]]) B.add(m, new THREE.CylinderGeometry(0.009, 0.009, 0.13, 8), wbX + 0.4 + k * 0.05, wbY - 0.625, wbZ - 0.05, 0, 0, Math.PI / 2);
  B.box(M.plasticGrey, 0.12, 0.035, 0.05, wbX + 0.85, wbY - 0.62, wbZ - 0.05);
  B.box(M.pvc, 3.1, 0.1, 0.1, wbX, 2.6, wbZ - 0.05);
  B.box(M.pvc, 0.34, 0.12, 0.28, wbX, h - 0.42, 2.7);
  B.cyl(M.plastic, 0.035, 0.035, 0.03, 14, wbX, h - 0.42, 2.85, Math.PI / 2);
  B.cyl(M.steel, 0.02, 0.02, 0.36, 8, wbX, h - 0.18, 2.7);
  solid(1.55, 0.65, 0.04, wbX, wbY, wbZ - 0.02);
  add(new THREE.PlaneGeometry(1.1, 0.82), M.cork, 1.15, 1.55, HD - 0.026, Math.PI);
  B.box(M.walnut, 1.16, 0.88, 0.02, 1.15, 1.55, HD - 0.012);
  const clockCanvas = document.createElement('canvas');
  clockCanvas.width = clockCanvas.height = 256;
  const clockTex = new THREE.CanvasTexture(clockCanvas);
  clockTex.colorSpace = THREE.SRGBColorSpace;
  add(new THREE.CircleGeometry(0.17, 32), new THREE.MeshStandardMaterial({ map: clockTex, roughness: 0.3 }), 1.15, 2.62, HD - 0.03, Math.PI);
  B.add(M.plastic, new THREE.TorusGeometry(0.175, 0.012, 8, 32), 1.15, 2.62, HD - 0.03);
  B.cyl(M.plastic, 0.17, 0.17, 0.02, 32, 1.15, 2.62, HD - 0.016, Math.PI / 2);

  /* ---------- Cartelloni didattici sulle pareti ---------- */
  const poster = (kind, x, y, z, ry, pw = 0.6, ph = 0.84) => {
    const m = add(new THREE.PlaneGeometry(pw, ph), new THREE.MeshStandardMaterial({ map: posterTex(kind), roughness: 0.75 }), x, y, z, ry);
    m.castShadow = false;
    B.box(M.alu, pw + 0.03, ph + 0.03, 0.008, x - Math.sin(ry) * 0.008, y, z - Math.cos(ry) * 0.008, ry);
  };
  poster('waves', -HW + 0.012, 2.5, 1.35, Math.PI / 2);
  poster('adsr', -HW + 0.012, 2.5, -1.25, Math.PI / 2);
  poster('notation', -HW + 0.012, 1.75, -4.75, Math.PI / 2);
  poster('midi', HW - 0.012, 2.5, 1.35, -Math.PI / 2);
  poster('chain', HW - 0.012, 2.5, -1.25, -Math.PI / 2);
  poster('effects', HW - 0.012, 1.75, -4.75, -Math.PI / 2);
  poster('timbre', 0, 2.1, -HD + 0.012, 0, 0.8, 1.12);
  poster('decibel', -4.35, 2.58, HD - 0.012, Math.PI, 0.6, 0.84);

  /* ---------- Arredi in fondo e accanto all'ingresso ---------- */
  // Armadio con ante a vetri (cavi e microfoni) nell'angolo in fondo a sinistra, rack audio in fondo a destra
  const cbx = -4.55, cbz = -5.7;
  B.box(M.melamine, 1.0, 1.9, 0.02, cbx, 0.95, cbz - 0.23);
  for (const sx of [-1, 1]) B.box(M.melamine, 0.02, 1.9, 0.48, cbx + sx * 0.49, 0.95, cbz);
  B.box(M.melamine, 1.0, 0.02, 0.48, cbx, 1.89, cbz);
  B.box(M.melamine, 1.0, 0.1, 0.48, cbx, 0.05, cbz);
  B.box(M.melamine, 0.96, 0.4, 0.02, cbx, 0.3, cbz + 0.23);
  for (const y of [0.5, 0.95, 1.4]) B.box(M.melamine, 0.96, 0.02, 0.44, cbx, y, cbz - 0.01);
  for (const sx of [-1, 1]) {
    B.box(M.glass, 0.46, 1.36, 0.008, cbx + sx * 0.24, 1.19, cbz + 0.235);
    B.box(M.alu, 0.47, 0.02, 0.012, cbx + sx * 0.24, 0.51, cbz + 0.235);
    B.box(M.alu, 0.47, 0.02, 0.012, cbx + sx * 0.24, 1.87, cbz + 0.235);
    B.box(M.alu, 0.012, 0.15, 0.02, cbx + sx * 0.03, 1.2, cbz + 0.25);
  }
  // Cavi avvolti con le fascette, scatole dei microfoni e cuffie impilate sui ripiani
  for (let k = 0; k < 5; k++) {
    B.add(M.cable, new THREE.TorusGeometry(0.065, 0.011, 6, 18), cbx - 0.34 + k * 0.17, 0.525, cbz - 0.02, Math.PI / 2, 0, 0);
    B.add(k % 2 ? M.tieRed : M.tieBlue, new THREE.BoxGeometry(0.018, 0.026, 0.03), cbx - 0.34 + k * 0.17 + 0.065, 0.53, cbz - 0.02);
  }
  for (let k = 0; k < 4; k++) B.box(k % 2 ? M.plasticGrey : M.folderBlue, 0.18, 0.1, 0.14, cbx - 0.3 + k * 0.2, 1.01, cbz - 0.02);
  for (let k = 0; k < 3; k++) {
    const hb = new THREE.TorusGeometry(0.08, 0.01, 8, 20, Math.PI);
    B.add(M.plastic, hb, cbx - 0.2 + k * 0.2, 1.43, cbz - 0.02);
    B.cyl(M.plastic, 0.045, 0.045, 0.03, 14, cbx - 0.28 + k * 0.2, 1.455, cbz - 0.02, 0, 0, Math.PI / 2);
    B.cyl(M.plastic, 0.045, 0.045, 0.03, 14, cbx - 0.12 + k * 0.2, 1.455, cbz - 0.02, 0, 0, Math.PI / 2);
  }
  B.box(M.plastic, 0.6, 1.4, 0.6, 4.6, 0.7, -5.68);
  for (let k = 0; k < 6; k++) {
    B.box(M.caseGrey, 0.54, 0.12, 0.02, 4.6, 0.25 + k * 0.17, -5.375);
    B.box(k % 2 ? M.ledOn : M.green, 0.3, 0.008, 0.004, 4.55, 0.25 + k * 0.17, -5.364);
  }
  solid(0.5, 0.95, 0.25, -4.55, 0.95, -5.7);
  solid(0.3, 0.7, 0.3, 4.6, 0.7, -5.68);
  // Tavolino con la stampante e il cestino della carta vicino alla porta
  B.box(M.melamine, 0.9, 0.03, 0.6, 4.6, 0.72, 4.55);
  for (const [ox, oz] of [[-0.4, -0.26], [0.4, -0.26], [-0.4, 0.26], [0.4, 0.26]]) B.box(M.steel, 0.035, 0.7, 0.035, 4.6 + ox, 0.35, 4.55 + oz);
  B.box(M.plasticGrey, 0.46, 0.26, 0.4, 4.6, 0.865, 4.55);
  B.box(M.paper, 0.22, 0.01, 0.15, 4.6, 1.0, 4.45);
  solid(0.45, 0.37, 0.3, 4.6, 0.37, 4.55);
  B.cyl(M.folderBlue, 0.15, 0.13, 0.38, 16, 4.75, 0.19, 5.6);
  solid(0.15, 0.19, 0.15, 4.75, 0.19, 5.6);
  B.cyl(M.plasticGrey, 0.13, 0.11, 0.34, 16, 4.95, 0.17, 3.85);
  solid(0.13, 0.17, 0.13, 4.95, 0.17, 3.85);
  // Estintore e cartello accanto all'ingresso, casse a muro negli angoli
  B.cyl(M.red, 0.075, 0.075, 0.5, 16, -5.08, 0.45, 4.6);
  B.box(M.plastic, 0.1, 0.05, 0.05, -5.08, 0.74, 4.6);
  B.box(M.red, 0.005, 0.24, 0.24, -HW + 0.004, 1.15, 4.6);
  for (const sx of [-1, 1]) {
    B.box(M.plastic, 0.2, 0.3, 0.18, sx * (HW - 0.18), h - 0.45, HD - 0.18, sx * -0.6);
  }
  // Appendiabiti a muro con zaini a terra (a sinistra della lavagna)
  B.box(M.walnut, 1.3, 0.08, 0.03, -4.4, 1.75, HD - 0.02);
  for (let k = 0; k < 5; k++) B.add(M.alu, new THREE.CylinderGeometry(0.008, 0.008, 0.08, 6), -4.95 + k * 0.27, 1.73, HD - 0.07, Math.PI / 2 - 0.3, 0, 0);
  const bags = [[0x1f3a6b, -4.85], [0xa83a2a, -4.45], [0x2f6b3a, -4.0]];
  for (const [col, bx] of bags) {
    const bm = std(col, { roughness: 0.9 });
    B.box(bm, 0.32, 0.42, 0.18, bx, 0.21, HD - 0.18);
    B.box(bm, 0.26, 0.16, 0.06, bx, 0.16, HD - 0.29);
  }
  solid(0.75, 0.22, 0.15, -4.4, 0.22, HD - 0.18);

  /* ---------- Unione delle geometrie e corpo statico ---------- */
  for (const [m, geo] of B.merge()) {
    const mesh = new THREE.Mesh(geo, m);
    mesh.receiveShadow = !m.transparent;
    mesh.castShadow = !m.transparent && !m.userData.noShadow;
    if (m.transparent) mesh.renderOrder = 2;
    I.group.add(mesh);
  }
  const o = I.toWorld(0, 0, 0);
  body.position.set(o.x, o.y, o.z);
  I.physics.addBody(body);
  I.bodies.push(body);

  // Punto di comparsa (appena dentro la porta) e uscita (la porta riporta nel laboratorio)
  I.spawnLocal = { ...ROOM_SPAWN };
  I.exitLocal = { x: QDOOR.x, z: HD - 0.6 };

  const scr = studentScreens(questions);
  let lastView = -99, lastClock = -1;
  I.quizRoom = {
    M, screens, leds, chairs, teacherChair, scr,
    door: { pivot, a: 0, open: 1.45 },
    /** Ora di gioco: vista dalle finestre, luce del giorno, macchie di sole e orologio. */
    update(hour) {
      if (Math.abs(hour - lastView) > 0.2 || hour < lastView) {
        lastView = hour;
        drawView(viewCanvas.getContext('2d'), viewCanvas.width, viewCanvas.height, hour);
        viewTex.needsUpdate = true;
        const { day, dusk } = daylight(hour);
        sun.intensity = 9 * day + 2 * dusk;
        sun.color.setRGB(1, 0.92 - dusk * 0.12, 0.82 - dusk * 0.2);
        patchMat.opacity = 0.2 * Math.max(0, day - dusk * 0.5);
        viewMat.color.setScalar(0.55 + 0.45 * day);
      }
      const m = Math.floor(hour * 60);
      if (m !== lastClock) {
        lastClock = m;
        drawClock(clockCanvas.getContext('2d'), 256, 256, hour);
        clockTex.needsUpdate = true;
      }
    },
  };
  return { w, d, h };
}

/* =====================================================================
   Angolo del quiz nel Laboratorio Musicale: banchetto del professore e porta dell'aula computer
   ===================================================================== */
export function buildLabQuizCorner(I) {
  const L = LAB_QUIZ;
  const B = new Batch();
  const M = {
    wood: std(0x4a2f1d, { roughness: 0.45 }),
    oak: std(0xb88a5a, { roughness: 0.5 }),
    steel: std(0x2a2b30, { metalness: 0.6, roughness: 0.4 }),
    paper: std(0xf7f6f1, { roughness: 0.9 }),
    grey: std(0x2c2f35, { metalness: 0.3, roughness: 0.45 }),
    blue: std(0x2a5da8, { roughness: 0.6 }),
    door: std(0x3b2a1e, { roughness: 0.55 }),
    gold: std(0xc9a24a, { metalness: 0.9, roughness: 0.3 }),
  };
  const body = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: I.staticMaterial });
  // Banchetto: piano in rovere, pannello frontale con l'insegna, gambe in metallo
  const D = L.desk;
  B.box(M.oak, D.w + 0.06, 0.04, D.d + 0.06, D.x, D.h - 0.02, D.z);
  B.box(M.wood, 0.03, D.h - 0.08, D.d, D.x - D.w / 2 + 0.015, (D.h - 0.04) / 2, D.z);
  for (const sz of [-1, 1]) B.box(M.steel, D.w - 0.06, D.h - 0.04, 0.03, D.x, (D.h - 0.04) / 2, D.z + sz * (D.d / 2 - 0.015));
  body.addShape(new CANNON.Box(new CANNON.Vec3(D.w / 2, D.h / 2, D.d / 2)), new CANNON.Vec3(D.x, D.h / 2, D.z));
  const signTex = canvasTex(512, 300, (g, cw, ch) => {
    g.fillStyle = '#0d1b2e';
    g.fillRect(0, 0, cw, ch);
    g.strokeStyle = '#2fd0e8';
    g.lineWidth = 6;
    g.strokeRect(14, 14, cw - 28, ch - 28);
    g.fillStyle = '#2fd0e8';
    g.textAlign = 'center';
    g.font = '700 64px Oswald, Impact, sans-serif';
    g.fillText('QUIZ TEC', cw / 2, 108);
    g.fillStyle = '#ffffff';
    g.font = '600 34px Inter, "Segoe UI", sans-serif';
    g.fillText(tr('Tecnologia Musicale'), cw / 2, 170);
    g.font = '500 24px Inter, "Segoe UI", sans-serif';
    g.fillStyle = '#a9c6e0';
    g.fillText(tr('Liceo Musicale · aula computer'), cw / 2, 222);
  });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(D.d - 0.1, 0.48), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.6 }));
  sign.position.set(D.x - D.w / 2 - 0.002, 0.45, D.z);
  sign.rotation.y = -Math.PI / 2;
  I.group.add(sign);
  // Sul banchetto: le prove da correggere, una cartellina, il portatile e il portapenne
  const top = D.h;
  for (let k = 0; k < 7; k++) B.box(M.paper, 0.21, 0.004, 0.297, D.x + 0.05 + (k % 2) * 0.006, top + 0.002 + k * 0.004, D.z - 0.3, (k * 0.03) % 0.09);
  B.box(M.blue, 0.24, 0.012, 0.32, D.x + 0.02, top + 0.006, D.z + 0.02, 0.06);
  B.box(M.grey, 0.32, 0.016, 0.23, D.x + 0.05, top + 0.008, D.z + 0.38);
  B.add(M.grey, new THREE.BoxGeometry(0.32, 0.21, 0.008), D.x + 0.17, top + 0.11, D.z + 0.38, 0, 0, -0.3);
  B.cyl(M.steel, 0.035, 0.035, 0.1, 14, D.x - 0.18, top + 0.05, D.z - 0.5);
  for (let k = 0; k < 3; k++) B.cyl(k ? M.blue : M.paper, 0.004, 0.004, 0.15, 6, D.x - 0.18 + (k - 1) * 0.012, top + 0.11, D.z - 0.5, 0.12);

  // Porta dell'aula computer sulla parete d'ingresso: vano con il corridoio, cornice, anta che si apre, insegna
  const P = L.door;
  const corr = new THREE.Mesh(new THREE.PlaneGeometry(P.w, P.h), new THREE.MeshBasicMaterial({ map: corridorTex(), color: 0x8a8a8a }));
  corr.position.set(P.x, P.h / 2, P.z - 0.065);
  corr.rotation.y = Math.PI;
  I.group.add(corr);
  B.box(M.wood, 0.1, P.h + 0.06, 0.1, P.x - P.w / 2 - 0.05, (P.h + 0.06) / 2, P.z - 0.07);
  B.box(M.wood, 0.1, P.h + 0.06, 0.1, P.x + P.w / 2 + 0.05, (P.h + 0.06) / 2, P.z - 0.07);
  B.box(M.wood, P.w + 0.2, 0.1, 0.1, P.x, P.h + 0.05, P.z - 0.07);
  const pivot = new THREE.Group();
  pivot.position.set(P.x + P.w / 2 - 0.03, 0, P.z - 0.07);
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(P.w - 0.06, P.h - 0.04, 0.045), M.door);
  leaf.position.set(-(P.w - 0.06) / 2, P.h / 2, 0);
  leaf.castShadow = true;
  leaf.receiveShadow = true;
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), M.gold);
  knob.position.set(-(P.w - 0.16), 1.0, -0.04);
  pivot.add(leaf, knob);
  I.group.add(pivot);
  const sTex = canvasTex(1024, 200, (g, cw, ch) => {
    g.fillStyle = 'rgba(10,14,20,0.96)';
    g.fillRect(0, 0, cw, ch);
    g.strokeStyle = '#9fd8ff';
    g.globalAlpha = 0.6;
    g.lineWidth = 6;
    g.strokeRect(14, 14, cw - 28, ch - 28);
    g.globalAlpha = 1;
    g.fillStyle = '#9fd8ff';
    g.shadowColor = '#9fd8ff';
    g.shadowBlur = 16;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let size = 74;
    const text = tr('AULA COMPUTER · TECNOLOGIA MUSICALE');
    g.font = `600 ${size}px Oswald, Impact, sans-serif`;
    while (size > 20 && g.measureText(text).width > cw - 80) {
      size -= 2;
      g.font = `600 ${size}px Oswald, Impact, sans-serif`;
    }
    g.fillText(text, cw / 2, ch / 2 + 4);
  });
  const ds = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.37), new THREE.MeshBasicMaterial({ map: sTex, toneMapped: false }));
  ds.position.set(P.x, P.h + 0.42, P.z - 0.035);
  ds.rotation.y = Math.PI;
  I.group.add(ds);

  for (const [m, geo] of B.merge()) {
    const mesh = new THREE.Mesh(geo, m);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    I.group.add(mesh);
  }
  const o = I.toWorld(0, 0, 0);
  body.position.set(o.x, o.y, o.z);
  I.physics.addBody(body);
  I.bodies.push(body);
  I.labQuiz = { door: { pivot, a: 0, open: -1.45 } };
}
