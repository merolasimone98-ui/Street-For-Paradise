// Monumenti ispirati alla città di nascita.
// - Il monumento tipico sta al centro della "Piazza del Monumento", a nord della città, raggiungibile
//   da una strada dedicata: è solido (collisioni Cannon-es generate dalle sue parti principali)
//   e non invade più case e strade dei quartieri.
// - Gli elementi naturali (vulcano, colline, mare, skyline) restano come sfondo oltre il confine giocabile.
import * as THREE from 'three';
import { BASILICAS } from './basilicadata.js';
import { skinMonument } from './monumentskin.js';
import { PbrBatch } from './pbrtex.js';
import { statue, STATUE_SET } from './sacredart.js';
import { monumentDetail } from './monumentdetail.js';

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...o });

export const CITY_STYLE = {
  napoli: { landmark: 'castle', scenery: 'volcano', warm: true, sea: true, label: 'Castello sul porto' },
  newyork: { landmark: 'spire', scenery: 'skyline', warm: false, taxi: 0xf2c200, label: 'Grattacielo Art Déco' },
  tokyo: { landmark: 'redtower', warm: false, neon: true, label: 'Torre rossa' },
  rio: { landmark: 'statue', scenery: 'sugarloaf', warm: true, sea: true, label: 'Statua del Redentore' },
  berlino: { landmark: 'tvtower', warm: false, label: 'Torre della TV' },
  lagos: { landmark: 'spire', scenery: 'skyline', warm: true, sea: true, label: 'Torre sulla laguna' },
  mumbai: { landmark: 'arch', warm: true, sea: true, label: 'Arco monumentale' },
  cdmx: { landmark: 'column', warm: true, label: 'Colonna dell\'Angelo' },
  mosca: { landmark: 'domes', warm: false, label: 'Cupole a cipolla' },
  sydney: { landmark: 'shells', warm: true, sea: true, label: 'Teatro a vele' },
  cairo: { landmark: 'pyramids', warm: true, label: 'Piramidi' },
  londra: { landmark: 'clocktower', warm: false, label: 'Torre dell\'orologio' },
  seoul: { landmark: 'tvtower', scenery: 'hills', warm: false, neon: true, label: 'Torre sulla collina' },
  buenosaires: { landmark: 'obelisk', warm: true, label: 'Obelisco' },
  parigi: { landmark: 'lattice', warm: false, label: 'Torre di ferro' },
  istanbul: { landmark: 'mosque', warm: true, sea: true, label: 'Moschea con minareti' },
  losangeles: { landmark: 'observatory', scenery: 'hills', warm: true, label: 'Osservatorio sulle colline' },
  johannesburg: { landmark: 'tvtower', warm: true, label: 'Torre delle telecomunicazioni' },  // Capoluoghi di regione italiani
  torino: { landmark: 'mole', scenery: 'alps', warm: false, label: 'Mole Antonelliana' },
  aosta: { landmark: 'triumph', scenery: 'alps', warm: false, label: 'Arco di Augusto', p: { color: 0xc9bca0 } },
  milano: { landmark: 'gothic', scenery: 'alps', warm: false, label: 'Duomo gotico' },
  trento: { landmark: 'campanile', scenery: 'alps', warm: false, label: 'Torre civica', p: { color: 0xcbb796, top: 0x6d5446, h: 46, spire: 10 } },
  venezia: { landmark: 'campanile', warm: false, sea: true, label: 'Campanile di San Marco', p: { color: 0xa9563f, top: 0x5d8c72, h: 60, spire: 22 } },
  trieste: { landmark: 'lighthouse', scenery: 'hills', warm: false, sea: true, label: 'Faro della Vittoria', p: { round: true } },
  genova: { landmark: 'lighthouse', scenery: 'hills', warm: true, sea: true, label: 'La Lanterna' },
  bologna: { landmark: 'towers', scenery: 'hills', warm: false, label: 'Le Due Torri', p: { kind: 'bologna', color: 0xa4573c } },
  firenze: { landmark: 'florence', scenery: 'hills', warm: false, label: 'Cupola del Duomo' },
  ancona: { landmark: 'triumph', scenery: 'hills', warm: true, sea: true, label: 'Arco di Traiano', p: { color: 0xe3dccb } },
  perugia: { landmark: 'fountain', scenery: 'hills', warm: false, label: 'Fontana Maggiore', p: { backdrop: true } },
  roma: { landmark: 'colosseum', scenery: 'hills', warm: true, label: 'Colosseo' },
  laquila: { landmark: 'fountain', scenery: 'alps', warm: false, label: 'Fontana delle 99 cannelle', p: { cannelle: true } },
  campobasso: { landmark: 'castle', scenery: 'hills', warm: false, label: 'Castello Monforte', p: { color: 0xa69a86 } },
  bari: { landmark: 'basilica', warm: true, sea: true, label: 'Basilica di San Nicola', p: { color: 0xeee3c8, roof: 0x9b8f7a } },
  potenza: { landmark: 'campanile', scenery: 'hills', warm: false, label: 'Torre medievale', p: { color: 0xbfae8e, top: 0x7a6656, h: 38, spire: 8 } },
  catanzaro: { landmark: 'basilica', scenery: 'hills', warm: true, label: 'Duomo di Catanzaro', p: { color: 0xe6d6b8, towers: false } },
  palermo: { landmark: 'pantheon', scenery: 'hills', warm: true, sea: true, label: 'Teatro Massimo', p: { color: 0xe2cfa8, dome: 0x8a7a5a, domeMetal: 0.6, statues: true } },
  cagliari: { landmark: 'triumph', warm: true, sea: true, label: 'Bastione di Saint Remy', p: { arches: 3, color: 0xefe3c6 } },
  // Capitali europee
  tirana: { landmark: 'clocktower', scenery: 'hills', warm: false, label: 'Torre dell\'Orologio', p: { hall: false, h: 30, color: 0xcdb48e, trim: 0xb59a6a, top: 0x6a5a48 } },
  andorra: { landmark: 'campanile', scenery: 'alps', warm: false, label: 'Campanile romanico', p: { color: 0x8f8170, trim: 0xa89a86, top: 0x5b5550, h: 26, spire: 6 } },
  vienna: { landmark: 'ferris', scenery: 'hills', warm: false, label: 'Ruota panoramica del Prater' },
  minsk: { landmark: 'obelisk', warm: false, label: 'Obelisco della Città Eroe' },
  bruxelles: { landmark: 'atomium', warm: false, label: 'Atomium' },
  sarajevo: { landmark: 'mosque', scenery: 'hills', warm: false, label: 'Moschea di Gazi Husrev-beg' },
  sofia: { landmark: 'byzantine', scenery: 'alps', warm: false, label: 'Cattedrale Aleksandr Nevskij', p: { color: 0xe9e2d0, dome: 0x5f8f6c, mainDome: 0xd9b24a } },
  zagabria: { landmark: 'gothic', scenery: 'hills', warm: false, label: 'Cattedrale di Zagabria', p: { twin: true, color: 0xe6dfcf, roof: 0x7a8288 } },
  nicosia: { landmark: 'column', warm: true, label: 'Colonna veneziana', p: { figure: 0x8a7a5a } },
  praga: { landmark: 'gothic', scenery: 'hills', warm: false, label: 'Chiesa di Týn', p: { twin: true, color: 0xd8cdb8, roof: 0x2f3236 } },
  copenaghen: { landmark: 'mermaid', warm: false, sea: true, label: 'Sirenetta e Nyhavn' },
  tallinn: { landmark: 'gothic', warm: false, sea: true, label: 'Chiesa di Sant\'Olaf', p: { single: true, color: 0xd9d3c4, roof: 0x4f6f62 } },
  helsinki: { landmark: 'pantheon', warm: false, sea: true, label: 'Cattedrale di Helsinki', p: { color: 0xf2f2ee, dome: 0x4f8a72, domeMetal: 0.25, corners: true, statues: true } },
  atene: { landmark: 'parthenon', scenery: 'hills', warm: true, label: 'Partenone' },
  budapest: { landmark: 'parliament', scenery: 'hills', warm: false, label: 'Parlamento sul Danubio' },
  reykjavik: { landmark: 'hallgrim', warm: false, sea: true, label: 'Hallgrímskirkja' },
  dublino: { landmark: 'needle', warm: false, sea: true, label: 'The Spire' },
  riga: { landmark: 'column', warm: false, label: 'Monumento alla Libertà', p: { figure: 0x5f8f7a } },
  vaduz: { landmark: 'castle', scenery: 'alps', warm: false, label: 'Castello di Vaduz', p: { color: 0xd9d2c4 } },
  vilnius: { landmark: 'campanile', warm: false, label: 'Campanile della Cattedrale', p: { color: 0xece7dc, trim: 0xd9d2c4, top: 0x6e6f73, h: 46, spire: 8 } },
  lussemburgo: { landmark: 'column', scenery: 'hills', warm: false, label: 'Gëlle Fra' },
  lavalletta: { landmark: 'pantheon', warm: true, sea: true, label: 'Cupola dei Carmelitani', p: { color: 0xe3cc96, dome: 0x8c8f96, domeMetal: 0.3 } },
  chisinau: { landmark: 'triumph', warm: false, label: 'Arco di Trionfo', p: { color: 0xe6e0d0 } },
  monaco: { landmark: 'castle', scenery: 'hills', warm: true, sea: true, label: 'Palazzo del Principe', p: { color: 0xe9d9bd } },
  podgorica: { landmark: 'clocktower', scenery: 'alps', warm: true, label: 'Torre dell\'Orologio', p: { hall: false, h: 18, color: 0xbfb3a0, trim: 0xa89880, top: 0x5a524a } },
  amsterdam: { landmark: 'windmill', warm: false, label: 'Mulino e case sul canale' },
  skopje: { landmark: 'triumph', scenery: 'hills', warm: false, label: 'Porta Macedonia', p: { color: 0xece6d8 } },
  oslo: { landmark: 'towers', scenery: 'hills', warm: false, sea: true, label: 'Municipio di Oslo', p: { kind: 'oslo', color: 0x9b5a43 } },
  varsavia: { landmark: 'stalin', warm: false, label: 'Palazzo della Cultura' },
  lisbona: { landmark: 'triumph', scenery: 'hills', warm: true, sea: true, label: 'Arco di Rua Augusta', p: { color: 0xeadcb8 } },
  bucarest: { landmark: 'parliament', warm: false, label: 'Palazzo del Parlamento', p: { wide: true } },
  sanmarino: { landmark: 'towers', scenery: 'hills', warm: false, label: 'Le Tre Torri', p: { kind: 'sanmarino', color: 0xcfc2a5 } },
  belgrado: { landmark: 'byzantine', warm: false, label: 'Tempio di San Sava', p: { color: 0xf0eee8, dome: 0x4f8f6f } },
  bratislava: { landmark: 'castle', scenery: 'hills', warm: false, label: 'Castello di Bratislava', p: { color: 0xeeeae2 } },
  lubiana: { landmark: 'basilica', scenery: 'alps', warm: false, label: 'Chiesa Francescana', p: { color: 0xe3a59c, roof: 0x8a8f94, towers: false, statue: true } },
  madrid: { landmark: 'triumph', warm: false, label: 'Puerta de Alcalá', p: { arches: 3, color: 0xe3d7bd } },
  stoccolma: { landmark: 'campanile', warm: false, sea: true, label: 'Torre del Municipio', p: { color: 0x9b4a33, trim: 0xc9a86a, top: 0x6b8f74, crowns: true, h: 76, spire: 14 } },
  berna: { landmark: 'clocktower', scenery: 'alps', warm: false, label: 'Zytglogge', p: { hall: false, h: 34, color: 0xd9c9a8, trim: 0xc9a86a, top: 0x6b4a3a } },
  kiev: { landmark: 'byzantine', scenery: 'hills', warm: false, label: 'Cupole dorate di San Michele', p: { color: 0x9ec3d8, dome: 0xd9b24a, gold: true, onion: true, tower: true } },
  pristina: { landmark: 'clocktower', scenery: 'hills', warm: false, label: 'Torre dell\'Orologio', p: { hall: false, h: 26, color: 0xd8cdb8, trim: 0xb8a888, top: 0x5a524a } },
  vaticano: { landmark: 'stpeter', scenery: 'hills', warm: true, label: 'Basilica di San Pietro' },
};

/** Mesh con collisione (le sue dimensioni diventano un box statico). */
function solid(m) {
  m.userData.solid = true;
  return m;
}

function cyl(rt, rb, h, seg, mat) {
  return new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
}

const GHOST = new THREE.MeshBasicMaterial({ visible: false });
/** Collisione invisibile (pilastri, gambe, rocce): le parti fini del monumento restano attraversabili dove serve. */
function ghost(g, w, h, d, x, y, z, ry = 0) {
  const m = solid(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), GHOST));
  m.position.set(x, y, z);
  m.rotation.y = ry;
  m.visible = false;
  m.userData.ghost = true;
  g.add(m);
  return m;
}

/** Parallelepipedo posizionato (solido se richiesto). */
function box(g, w, h, d, x, y, z, mat, isSolid = false) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (isSolid) solid(m);
  g.add(m);
  return m;
}

/** Prisma triangolare (tetto a capanna o timpano): base w, altezza h, lunghezza d lungo z (ruotabile attorno a y). */
function gableGeo(w, h, d) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(0, h);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
  geo.translate(0, 0, -d / 2);
  return geo;
}
function gable(g, w, h, d, x, y, z, mat, ry = 0) {
  const m = new THREE.Mesh(gableGeo(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.y = ry;
  g.add(m);
  return m;
}

/** Facciata ad arcate (archi di trionfo): rettangolo w × h con fornici { x, o, ys } (centro, luce, imposta), spessore d. */
function arcadeGeo(w, h, d, spans) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  for (const { x, o, ys } of [...spans].sort((a, b) => a.x - b.x)) {
    s.lineTo(x - o / 2, 0);
    s.lineTo(x - o / 2, ys);
    s.absarc(x, ys, o / 2, Math.PI, 0, true);
    s.lineTo(x + o / 2, 0);
  }
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, h);
  s.lineTo(-w / 2, h);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 14 });
  geo.translate(0, 0, -d / 2);
  return geo;
}

/** Cupola a cipolla (chiese ortodosse): profilo ruotato, base di raggio r e altezza h. */
function onionGeo(r, h) {
  const pts = [[r * 0.92, 0], [r * 1.12, h * 0.22], [r * 1.08, h * 0.42], [r * 0.78, h * 0.62], [r * 0.38, h * 0.8], [r * 0.12, h * 0.92], [0.05, h]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(pts, 20);
}

/** Unisce molte piccole parti con lo stesso materiale in una sola mesh (poche draw call). */
class Batch {
  constructor() {
    this.map = new Map();
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler();
    this.p = new THREE.Vector3();
    this.s = new THREE.Vector3();
  }

  addMatrix(mat, geo, matrix) {
    const gg = geo.index ? geo.toNonIndexed() : geo.clone();
    geo.dispose();
    gg.applyMatrix4(matrix);
    for (const k of Object.keys(gg.attributes)) if (k !== 'position' && k !== 'normal') gg.deleteAttribute(k);
    if (!this.map.has(mat)) this.map.set(mat, []);
    this.map.get(mat).push(gg);
  }

  add(mat, geo, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    this.e.set(rx, ry, rz, 'YXZ');
    this.q.setFromEuler(this.e);
    this.m.compose(this.p.set(x, y, z), this.q, this.s.set(sx, sy, sz));
    this.addMatrix(mat, geo, this.m);
  }

  /** Trave cilindrica di raggio r tra due punti. */
  beam(mat, a, b, r, seg = 8) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    this.q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    this.m.compose(this.p.copy(a).lerp(b, 0.5), this.q, this.s.set(1, len, 1));
    this.addMatrix(mat, new THREE.CylinderGeometry(r, r, 1, seg), this.m);
  }

  build(g) {
    for (const [mat, list] of this.map) {
      let n = 0;
      for (const x of list) n += x.attributes.position.count;
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
      let o = 0;
      for (const x of list) {
        pos.set(x.attributes.position.array, o * 3);
        nor.set(x.attributes.normal.array, o * 3);
        o += x.attributes.position.count;
        x.dispose();
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.computeBoundingSphere();
      g.add(new THREE.Mesh(geo, mat));
    }
    this.map.clear();
    return g;
  }
}

/** Finestre scure sulle 4 facciate di un volume w × d centrato in (cx, cz). */
function windows(b, mat, w, d, y0, rows, cols, rowH, cx = 0, cz = 0, ww = 1.6, wh = 2.6) {
  for (let r = 0; r < rows; r++) {
    const y = y0 + r * rowH;
    for (let i = 0; i < cols; i++) {
      const t = (i + 0.5) / cols - 0.5;
      b.add(mat, new THREE.BoxGeometry(ww, wh, 0.3), cx + t * (w - 2), y, cz + d / 2 + 0.05);
      b.add(mat, new THREE.BoxGeometry(ww, wh, 0.3), cx + t * (w - 2), y, cz - d / 2 - 0.05);
      b.add(mat, new THREE.BoxGeometry(0.3, wh, ww), cx + w / 2 + 0.05, y, cz + t * (d - 2));
      b.add(mat, new THREE.BoxGeometry(0.3, wh, ww), cx - w / 2 - 0.05, y, cz + t * (d - 2));
    }
  }
}

/** Piccola statua stilizzata (bronzo o marmo): corpo, testa e braccia, alta circa h. */
let rich = false; // monumento vero: statue drappeggiate; miniature e souvenir: sagome semplici
function figure(b, mat, x, y, z, h = 3) {
  if (rich) {
    const k = Math.abs(Math.round(x * 7 + z * 3 + h * 5)) % STATUE_SET.length, g = statue(k, { ...STATUE_SET[k], lite: true });
    g.scale(h * 0.92, h * 0.92, h * 0.92);
    b.add(mat, g, x, y + h * 0.032, z);
    return;
  }
  b.add(mat, new THREE.CylinderGeometry(h * 0.1, h * 0.17, h * 0.62, 8), x, y + h * 0.31, z);
  b.add(mat, new THREE.SphereGeometry(h * 0.1, 8, 6), x, y + h * 0.72, z);
  b.add(mat, new THREE.BoxGeometry(h * 0.5, h * 0.07, h * 0.07), x, y + h * 0.52, z);
}

/** Arco di costoloni sulla cupola (da imposta a chiave), raggio r e schiacciamento sy. */
function ribs(b, mat, n, r, x, y, z, sy, tube = 0.45) {
  for (let k = 0; k < n; k++) {
    const phi = (k / n) * Math.PI * 2;
    b.add(mat, new THREE.TorusGeometry(r, tube, 4, 14, Math.PI / 2), x, y, z, 0, Math.PI + phi, 0, 1, sy, 1);
  }
}

/** Torre a traliccio con 4 montanti e piattaforme; solo i piedi dei montanti sono solidi. */
function lattice(g, height, baseW, mat, legR = 1.1) {
  const levels = 14;
  for (let i = 0; i < levels; i++) {
    const y0 = (i / levels) * height, y1 = ((i + 1) / levels) * height;
    const w0 = baseW * Math.pow(1 - i / levels, 1.6) + 2, w1 = baseW * Math.pow(1 - (i + 1) / levels, 1.6) + 2;
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const a = new THREE.Vector3(sx * w0 / 2, y0, sz * w0 / 2), b = new THREE.Vector3(sx * w1 / 2, y1, sz * w1 / 2);
      const dir = new THREE.Vector3().subVectors(b, a);
      const r = legR * (1.6 - i / levels);
      const m = cyl(r * 0.85, r, dir.length(), 8, mat);
      m.position.copy(a).addScaledVector(dir, 0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      if (i === 0) solid(m);
      g.add(m);
      // Crociere tra i montanti
      if (i < levels - 2) {
        const cross = new THREE.Mesh(new THREE.BoxGeometry(w0, 0.5, 0.5), mat);
        cross.position.set(0, y0 + (y1 - y0) * 0.5, sz * (w0 + w1) / 4);
        if (sx < 0) g.add(cross);
      }
    }
    if (i > 0 && i % 3 === 0) {
      const plat = new THREE.Mesh(new THREE.BoxGeometry(w0 + 3, 1.4, w0 + 3), mat);
      plat.position.y = y0;
      g.add(plat);
    }
  }
  // Arcate tra i piedi
  for (let k = 0; k < 4; k++) {
    const arch = new THREE.Mesh(new THREE.TorusGeometry(baseW * 0.32, legR * 0.7, 6, 24, Math.PI), mat);
    arch.position.y = 0;
    arch.rotation.y = (k * Math.PI) / 2;
    const off = baseW * 0.47;
    arch.position.x = k === 1 ? off : k === 3 ? -off : 0;
    arch.position.z = k === 0 ? off : k === 2 ? -off : 0;
    arch.scale.y = 1.15;
    g.add(arch);
  }
  const tip = cyl(0.4, 1.4, height * 0.12, 8, mat);
  tip.position.y = height * 1.06;
  g.add(tip);
}

/**
 * Monumento al centro della piazza (coordinate locali: piazza centrata in 0,0). front = la facciata la costruisce
 * churchfront.js (portali, rosoni, colonne): qui restano le masse, senza le porte e le finestre semplici del davanti.
 */
function buildMonument(style, front = false) {
  const g = new THREE.Group();
  const stone = std(0xc9bda6, { roughness: 0.9 });
  const concrete = std(0xa9adb2);
  const P = style.p || {};
  switch (style.landmark) {
    case 'spire': {
      const base = solid(new THREE.Mesh(new THREE.BoxGeometry(34, 160, 34), std(0x8d8f93, { metalness: 0.3, roughness: 0.5 })));
      base.position.y = 80;
      const s1 = new THREE.Mesh(new THREE.BoxGeometry(26, 40, 26), std(0x9a9ca0));
      s1.position.y = 180;
      const s2 = new THREE.Mesh(new THREE.BoxGeometry(16, 26, 16), std(0xa5a7ab));
      s2.position.y = 213;
      const crown = new THREE.Mesh(new THREE.ConeGeometry(rich ? 6 : 9, rich ? 30 : 22, 4), std(0xc8cbd0, { metalness: 0.8, roughness: 0.3 }));
      crown.rotation.y = Math.PI / 4;
      crown.position.y = rich ? 241 : 237;
      const needle = cyl(0.5, 2.2, 45, 8, std(0xc8cbd0, { metalness: 0.8, roughness: 0.3 }));
      needle.position.y = 270;
      const lobby = solid(new THREE.Mesh(new THREE.BoxGeometry(44, 12, 44), std(0x6f7176, { roughness: 0.6 })));
      lobby.position.y = 6;
      g.add(base, s1, s2, crown, needle, lobby);
      break;
    }
    case 'redtower': {
      const mat = std(0xd8452b, { roughness: 0.6 });
      lattice(g, 220, 70, mat, 1.0);
      for (let i = 0; i < 5; i++) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(11, 5, 11), std(i % 2 ? 0xf2f2f2 : 0xd8452b));
        band.position.y = 130 + i * 15;
        g.add(band);
      }
      break;
    }
    case 'lattice': {
      lattice(g, 300, 118, std(0x6b5a46, { roughness: 0.7, metalness: 0.2 }), 1.5);
      break;
    }
    case 'statue': {
      const ped = solid(new THREE.Mesh(new THREE.BoxGeometry(14, 10, 14), stone));
      ped.position.y = 5;
      const white = std(0xe8e4dc, { roughness: 0.7 });
      const body = solid(cyl(2.2, 3.4, 22, 14, white));
      body.position.y = 21;
      const arms = new THREE.Mesh(new THREE.BoxGeometry(26, 2.6, 2.6), white);
      arms.position.y = 29;
      const head = new THREE.Mesh(new THREE.SphereGeometry(2.1, 14, 10), white);
      head.position.y = 34;
      const steps = solid(new THREE.Mesh(new THREE.CylinderGeometry(14, 16, 1.5, 32), stone));
      steps.position.y = 0.75;
      if (rich) { body.visible = false; body.userData.ghost = true; g.add(steps, ped, body); } else g.add(steps, ped, body, arms, head);
      break;
    }
    case 'castle': {
      const tuff = std(P.color || 0x8f877a, { roughness: 1 });
      for (const [x, z] of [[-26, -18], [26, -18], [-26, 18], [26, 18]]) {
        const t = solid(cyl(8, 9, 30, 20, tuff));
        t.position.set(x, 15, z);
        const crown = new THREE.Mesh(new THREE.CylinderGeometry(9.4, 8.5, 3, 20), tuff);
        crown.position.set(x, 31.5, z);
        g.add(t, crown);
      }
      for (const [w, d, x, z] of [[52, 4, 0, -20], [4, 36, -28, 0], [4, 36, 28, 0], [18, 4, -17, 20], [18, 4, 17, 20]]) {
        const wall = solid(new THREE.Mesh(new THREE.BoxGeometry(w, 22, d), tuff));
        wall.position.set(x, 11, z);
        g.add(wall);
      }
      const arch = new THREE.Mesh(new THREE.BoxGeometry(16, 26, 4.5), std(0xe9e4d8, { roughness: 0.7 }));
      arch.position.set(0, 18, 20);
      const gate = new THREE.Mesh(new THREE.TorusGeometry(4.5, 0.8, 8, 18, Math.PI), std(0xd8d0c0));
      gate.position.set(0, 9, 22.4);
      if (!rich) g.add(arch, gate);
      break;
    }
    case 'tvtower': {
      const shaft = solid(cyl(4.5, 8, 200, 16, concrete));
      shaft.position.y = 100;
      const ball = new THREE.Mesh(new THREE.SphereGeometry(18, 24, 18), std(0x9aa3ad, { metalness: 0.7, roughness: 0.35 }));
      ball.position.y = 200;
      const ant = cyl(0.9, 2.2, 60, 8, std(0xd94a3a));
      ant.position.y = 248;
      const foot = solid(new THREE.Mesh(new THREE.CylinderGeometry(18, 22, 8, 6), std(0x7d8187)));
      foot.position.y = 4;
      g.add(shaft, ball, ant, foot);
      break;
    }
    case 'arch': {
      for (const sx of [-1, 1]) {
        const p = solid(new THREE.Mesh(new THREE.BoxGeometry(14, 40, 14), stone));
        p.position.set(sx * 17, 20, 0);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(5, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), stone);
        dome.position.set(sx * 17, 52, 0);
        g.add(p);
        if (!rich) g.add(dome);
      }
      const top = new THREE.Mesh(new THREE.BoxGeometry(48, 12, 15), stone);
      top.position.y = 46;
      const arch = new THREE.Mesh(new THREE.TorusGeometry(10, 3, 8, 20, Math.PI), stone);
      arch.position.y = 34;
      g.add(top);
      if (!rich) g.add(arch);
      break;
    }
    case 'column': {
      const base = solid(cyl(12, 14, 10, 16, stone));
      base.position.y = 5;
      const col = solid(cyl(2.6, rich ? 2.7 : 3.2, 60, 16, stone));
      col.position.y = 40;
      const angel = new THREE.Mesh(new THREE.ConeGeometry(2.6, 8, 8), std(P.figure || 0xd6a73a, { metalness: 0.9, roughness: 0.3 }));
      angel.position.y = 74;
      g.add(base, col);
      if (!rich) g.add(angel);
      break;
    }
    case 'domes': {
      const colors = [0xd23b2b, 0x2f8f5a, 0xe0b23a, 0x2f6fb0, 0xd23b2b];
      const hall = solid(new THREE.Mesh(new THREE.BoxGeometry(110, 16, 26), std(front ? 0xa5432d : 0xc9a27b)));
      hall.position.y = 8;
      g.add(hall);
      colors.forEach((c, i) => {
        const x = -48 + i * 24;
        const th = front ? [36, 46, 60, 46, 36][i] : 34 + i * 6;
        const tower = solid(cyl(7, front ? 7.4 : 8, th, front ? 28 : 12, std(front ? 0xa5432d : 0xc9a27b)));
        tower.position.set(x, th / 2, 0);
        g.add(tower);
        if (front) return; // le cupole a cipolla dipinte le fa churchfront.js
        const dome = new THREE.Mesh(new THREE.SphereGeometry(9.5, 16, 12), std(c, { roughness: 0.4 }));
        dome.scale.y = 1.3;
        dome.position.set(x, 34 + i * 6 + 8, 0);
        const tip = new THREE.Mesh(new THREE.ConeGeometry(3.5, 12, 10), std(c));
        tip.position.set(x, 34 + i * 6 + 24, 0);
        g.add(dome, tip);
      });
      break;
    }
    case 'shells': {
      const white = std(0xf4f2ec, { roughness: 0.35 });
      const base = solid(new THREE.Mesh(new THREE.BoxGeometry(120, 8, 56), std(0xb38a6a)));
      base.position.y = 4;
      g.add(base);
      for (let i = 0; i < 5; i++) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(28 - i * 3, 24, 16, 0, Math.PI, 0, Math.PI / 2), white);
        s.rotation.set(-0.4, Math.PI / 2, 0);
        s.position.set(-44 + i * 22, 8, 0);
        g.add(s);
      }
      break;
    }
    case 'pyramids': {
      const sand = std(0xd2b47c, { flatShading: true });
      [[0, -22, 50], [-48, 34, 34], [44, 38, 26]].forEach(([x, z, h]) => {
        const p = solid(new THREE.Mesh(new THREE.ConeGeometry(h * 0.8, h, 4), sand));
        p.rotation.y = Math.PI / 4;
        p.position.set(x, h / 2, z);
        g.add(p);
      });
      break;
    }
    case 'clocktower': {
      const sandstone = std(P.color || 0xc3a873);
      const tx = P.hall === false ? 0 : 30;
      const H = P.h || 80;
      const tower = solid(new THREE.Mesh(new THREE.BoxGeometry(14, H, 14), sandstone));
      tower.position.set(tx, H / 2, 0);
      const clockBox = new THREE.Mesh(new THREE.BoxGeometry(17, 18, 17), std(P.trim || 0xb09560));
      clockBox.position.set(tx, H + 9, 0);
      for (const [rx, z, x] of [[0, 8.6, 0], [Math.PI, -8.6, 0]]) {
        const face = new THREE.Mesh(new THREE.CircleGeometry(6.4, 24), new THREE.MeshStandardMaterial({ color: 0xf6f0d8, emissive: 0xffe9a8, emissiveIntensity: 0.4 }));
        face.position.set(tx + x, H + 9, z);
        face.rotation.y = rx;
        g.add(face);
      }
      const spire = new THREE.Mesh(new THREE.ConeGeometry(10, 30, 4), std(P.top || 0x4a4a4a));
      spire.rotation.y = Math.PI / 4;
      spire.position.set(tx, H + 33, 0);
      g.add(tower, clockBox, spire);
      if (P.hall !== false) {
        const hall = solid(new THREE.Mesh(new THREE.BoxGeometry(80, 26, 24), sandstone));
        hall.position.set(-18, 13, 0);
        g.add(hall);
      }
      break;
    }
    case 'obelisk': {
      const ob = solid(new THREE.Mesh(new THREE.CylinderGeometry(1.8, 5, 64, 4), std(0xeeeae0)));
      ob.rotation.y = Math.PI / 4;
      ob.position.y = 34;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(2.5, 6, 4), std(0xeeeae0));
      tip.rotation.y = Math.PI / 4;
      tip.position.y = 69;
      const base = solid(new THREE.Mesh(new THREE.BoxGeometry(12, 2, 12), stone));
      base.position.y = 1;
      g.add(base, ob, tip);
      break;
    }
    case 'mosque': {
      const base = solid(new THREE.Mesh(new THREE.BoxGeometry(80, 30, 64), std(0xd9d0bf)));
      base.position.y = 15;
      const main = new THREE.Mesh(new THREE.SphereGeometry(28, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), std(0x8e9aa3));
      main.position.y = 30;
      g.add(base, main);
      for (const [x, z] of [[-48, -40], [48, -40], [-48, 40], [48, 40]]) {
        const m = solid(cyl(2.6, 3, 70, 12, std(0xe8e2d4)));
        m.position.set(x, 35, z);
        const c = new THREE.Mesh(new THREE.ConeGeometry(3.4, 13, 12), std(0x7d8a94));
        c.position.set(x, 76, z);
        g.add(m, c);
      }
      break;
    }
    case 'observatory': {
      const white = std(0xefece4, { roughness: 0.6 });
      const hall = solid(new THREE.Mesh(new THREE.BoxGeometry(60, 14, 22), white));
      hall.position.y = 7;
      g.add(hall);
      for (const x of [-26, 0, 26]) {
        const drum = solid(cyl(x === 0 ? 11 : 7, x === 0 ? 11 : 7, 8, 24, white));
        drum.position.set(x, 18, 0);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(x === 0 ? 11.5 : 7.4, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), std(0x3e4a4f, { metalness: 0.7, roughness: 0.35 }));
        dome.position.set(x, 22, 0);
        g.add(drum, dome);
      }
      break;
    }
    case 'mole': { // Mole Antonelliana (Torino)
      const st = std(0xd8ccb4, { roughness: 0.85 });
      const zinc = std(0x8c9195, { metalness: 0.45, roughness: 0.45 });
      const dark = std(0x26282c, { roughness: 0.5 });
      box(g, 40, 40, 40, 0, 20, 0, st, true);
      const b = new Batch();
      windows(b, dark, 40, 40, 8, 4, 6, 8.5, 0, 0, 1.8, 4);
      for (let i = 0; i < 9; i++) for (const s of [-1, 1]) {
        b.add(st, new THREE.CylinderGeometry(0.8, 0.95, 8, 10), -18 + i * 4.5, 44, s * 20.6);
        b.add(st, new THREE.CylinderGeometry(0.8, 0.95, 8, 10), s * 20.6, 44, -18 + i * 4.5);
      }
      box(g, 44, 2.4, 44, 0, 49.2, 0, st);
      box(g, 36, 8, 36, 0, 54.4, 0, st, true);
      const dome = new THREE.Mesh(new THREE.CylinderGeometry(7, 20, 58, 4, 1), zinc);
      dome.rotation.y = Math.PI / 4;
      dome.position.y = 87.4;
      const temple = cyl(5.2, 5.6, 12, 12, st);
      temple.position.y = 122.4;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        b.add(st, new THREE.CylinderGeometry(0.35, 0.4, 9, 8), Math.cos(a) * 6.1, 122.4, Math.sin(a) * 6.1);
      }
      const spire = cyl(0.5, 3.4, 42, 10, std(0xb7bcc1, { metalness: 0.7, roughness: 0.35 }));
      spire.position.y = 149.4;
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(2.4), std(0xf0c85a, { metalness: 0.9, roughness: 0.25, emissive: 0x7a5410, emissiveIntensity: 0.5 }));
      star.position.y = 172.6;
      g.add(dome, temple, spire, star);
      b.build(g);
      break;
    }
    case 'triumph': { // arco di trionfo a uno o tre fornici
      const m = std(P.color || 0xd8cbb0, { roughness: 0.9 });
      const bronze = std(0x6e5a3a, { metalness: 0.8, roughness: 0.45 });
      const three = (P.arches || 1) === 3;
      const W = three ? 50 : 30, H = three ? 24 : 28, D = 10;
      const spans = three ? [{ x: -16, o: 6, ys: 9 }, { x: 0, o: 11, ys: 12 }, { x: 16, o: 6, ys: 9 }] : [{ x: 0, o: 12, ys: 13 }];
      g.add(new THREE.Mesh(arcadeGeo(W, H, D, spans), m));
      box(g, W + 2, 1.4, D + 2, 0, H + 0.7, 0, m);
      box(g, W - 4, 7, D - 1, 0, H + 4.9, 0, m);
      box(g, W - 2, 1, D + 0.4, 0, H + 8.9, 0, m);
      const b = new Batch();
      const colX = three ? [-22, -9.25, 9.25, 22] : [-12.5, -8, 8, 12.5];
      for (const x of colX) for (const s of [-1, 1]) {
        b.add(m, new THREE.CylinderGeometry(0.8, 0.9, H - 2, 12), x, (H - 2) / 2 + 0.6, s * (D / 2 + 0.7));
        b.add(m, new THREE.BoxGeometry(2.4, 0.8, 2.4), x, H - 0.6, s * (D / 2 + 0.7));
        b.add(m, new THREE.BoxGeometry(2.4, 1.2, 2.4), x, 0.6, s * (D / 2 + 0.7));
      }
      // Gruppo scultoreo in bronzo sull'attico
      b.add(bronze, new THREE.BoxGeometry(8, 1.2, 4), 0, H + 10, 0);
      figure(b, bronze, -2.4, H + 10.6, 0, 4.2);
      figure(b, bronze, 0, H + 10.6, 0, 5);
      figure(b, bronze, 2.4, H + 10.6, 0, 4.2);
      b.build(g);
      // Collisioni: solo i piloni e la parte alta (sotto i fornici si passa)
      if (three) {
        for (const x of [-22, 22]) ghost(g, 6, H, D, x, H / 2, 0);
        for (const x of [-9.25, 9.25]) ghost(g, 7.5, H, D, x, H / 2, 0);
        ghost(g, W, H + 10 - 17.5, D, 0, (17.5 + H + 10) / 2, 0);
      } else {
        for (const x of [-10.5, 10.5]) ghost(g, 9, H, D, x, H / 2, 0);
        ghost(g, W, H + 10 - 19, D, 0, (19 + H + 10) / 2, 0);
      }
      break;
    }
    case 'gothic': { // cattedrale gotica: Duomo con guglie, due campanili o una guglia altissima
      const m = std(P.color || 0xebe6dc, { roughness: 0.8 });
      const roof = std(P.roof || 0x6c7176, { roughness: 0.55, metalness: 0.25 });
      const dark = std(0x2b2d33, { roughness: 0.5 });
      const towers = P.twin ? [-12, 12] : P.single ? [0] : [];
      const nw = towers.length ? 34 : 56;
      box(g, nw, 30, 70, 0, 15, -12, m, true);
      gable(g, nw, 14, 70, 0, 30, -12, roof);
      gable(g, nw, 16, 3, 0, 30, 23.5, m);
      const glass = std(0x34477a, { emissive: 0x1e2a4f, emissiveIntensity: 0.6, roughness: 0.2 });
      if (!front) {
        const rose = new THREE.Mesh(new THREE.CircleGeometry(5, 24), glass);
        rose.position.set(0, towers.length ? 24 : 21, 23.3);
        g.add(rose);
      }
      const b = new Batch();
      if (!front) for (const x of [-nw / 3, 0, nw / 3]) b.add(dark, new THREE.BoxGeometry(x === 0 ? 5 : 3.6, x === 0 ? 11 : 8, 0.6), x, x === 0 ? 5.5 : 4, 23.2);
      if (!front) for (let i = 0; i < 7; i++) for (const s of [-1, 1]) b.add(glass, new THREE.BoxGeometry(0.4, 12, 3), s * (nw / 2 + 0.1), 16, -40 + i * 8);
      for (const x of towers) {
        box(g, 11, 66, 11, x, 33, 20, m, true);
        if (!front) for (const y of [56, 40]) b.add(dark, new THREE.BoxGeometry(2.4, 8, 0.4), x, y, 25.6);
        const sh = P.single ? 62 : 38;
        const sp = new THREE.Mesh(new THREE.ConeGeometry(P.single ? 7.2 : 6.6, sh, P.single ? 8 : 4), roof);
        sp.rotation.y = Math.PI / 4;
        sp.position.set(x, 66 + sh / 2, 20);
        g.add(sp);
        for (const [px, pz] of [[-5, -5], [5, -5], [5, 5], [-5, 5]]) b.add(roof, new THREE.ConeGeometry(0.9, 9, 6), x + px, 70.5, 20 + pz);
        b.add(std(0xd9b24a, { metalness: 0.9, roughness: 0.3 }), new THREE.SphereGeometry(0.9, 10, 8), x, 66 + sh + 0.6, 20);
      }
      if (!towers.length) {
        // Duomo di Milano: guglie su fianchi e facciata, tiburio e guglia maggiore con la Madonnina d'oro
        if (!front) for (let i = 0; i < 9; i++) for (const s of [-1, 1]) {
          const z = -44 + i * 8;
          b.add(m, new THREE.CylinderGeometry(0.5, 0.9, 10, 6), s * (nw / 2 - 1), 35, z);
          b.add(m, new THREE.ConeGeometry(0.9, 4, 6), s * (nw / 2 - 1), 42, z);
          figure(b, m, s * (nw / 2 - 1), 44, z, 1.6);
        }
        if (!front) for (let i = 0; i < 6; i++) {
          const x = -nw / 2 + 2 + i * ((nw - 4) / 5);
          b.add(m, new THREE.CylinderGeometry(0.6, 1, 14, 6), x, 37, 23.5);
          b.add(m, new THREE.ConeGeometry(1, 5, 6), x, 46.5, 23.5);
        }
        const tib = cyl(3, 6, 34, 8, m);
        tib.position.set(0, 61, -16);
        const sp = new THREE.Mesh(new THREE.ConeGeometry(2.8, 20, 8), m);
        sp.position.set(0, 88, -16);
        const mad = new THREE.Mesh(new THREE.ConeGeometry(0.9, 3.4, 8), std(0xe8be4a, { metalness: 0.95, roughness: 0.25, emissive: 0x5a4210, emissiveIntensity: 0.5 }));
        mad.position.set(0, 99.7, -16);
        g.add(tib, sp, mad);
      }
      b.build(g);
      break;
    }
    case 'campanile': { // campanile o torre civica con cella campanaria
      const H = P.h || 72;
      const m = std(P.color || 0xa9563f, { roughness: 0.9 });
      const trim = std(P.trim || 0xe9e2d2, { roughness: 0.8 });
      const dark = std(0x24262b, { roughness: 0.5 });
      box(g, 12, H, 12, 0, H / 2, 0, m, true);
      const b = new Batch();
      for (const s of [-1, 1]) for (const t of [-1, 0, 1]) {
        b.add(m, new THREE.BoxGeometry(1, H - 4, 0.6), t * 4, (H - 4) / 2, s * 6.2);
        b.add(m, new THREE.BoxGeometry(0.6, H - 4, 1), s * 6.2, (H - 4) / 2, t * 4);
      }
      for (const [x, z] of [[-5.5, -5.5], [5.5, -5.5], [5.5, 5.5], [-5.5, 5.5], [0, -5.5], [0, 5.5], [-5.5, 0], [5.5, 0]]) b.add(trim, new THREE.BoxGeometry(1.2, 9, 1.2), x, H + 4.5, z);
      box(g, 12.6, 1.2, 12.6, 0, H + 0.6, 0, trim);
      box(g, 8.6, 8, 8.6, 0, H + 4.5, 0, dark);
      box(g, 13, 1.4, 13, 0, H + 9.7, 0, trim);
      box(g, 11, 7, 11, 0, H + 13.9, 0, m);
      const sh = P.spire || 18;
      const top = new THREE.Mesh(new THREE.ConeGeometry(8.2, sh, 4), std(P.top || 0x5d8c72, { roughness: 0.5, metalness: 0.35 }));
      top.rotation.y = Math.PI / 4;
      top.position.y = H + 17.4 + sh / 2;
      g.add(top);
      const gold = std(0xe3b94c, { metalness: 0.95, roughness: 0.25 });
      const tipY = H + 17.4 + sh;
      if (P.crowns) for (let k = 0; k < 3; k++) b.add(gold, new THREE.TorusGeometry(0.8, 0.2, 6, 14), (k - 1) * 1.7, tipY + 1.1 + (k === 1 ? 0.6 : 0), 0);
      else figure(b, gold, 0, tipY, 0, 3.2);
      // Orologio sulla facciata
      b.add(std(0xf2ecd8, { emissive: 0x6a5a30, emissiveIntensity: 0.3 }), new THREE.CylinderGeometry(2.4, 2.4, 0.3, 20), 0, H - 8, 6.65, Math.PI / 2, 0, 0);
      b.build(g);
      break;
    }
    case 'lighthouse': { // la Lanterna di Genova o il Faro della Vittoria di Trieste
      const lamp = new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xffe7a0, emissiveIntensity: 1.4, roughness: 0.2 });
      const rock = std(0x6f6a62, { roughness: 1, flatShading: true });
      const rk = new THREE.Mesh(new THREE.DodecahedronGeometry(16, 0), rock);
      rk.scale.set(1.6, 0.5, 1.3);
      rk.position.y = 2;
      g.add(rk);
      ghost(g, 40, 8, 32, 0, 4, 0);
      const b = new Batch();
      if (P.round) {
        const st = std(0xe6e0d2, { roughness: 0.8 });
        const bronze = std(0x5f5a3e, { metalness: 0.85, roughness: 0.4 });
        box(g, 20, 10, 20, 0, 13, 0, st, true);
        const col = solid(cyl(4.2, 5.6, 46, 18, st));
        col.position.y = 41;
        const cage = cyl(5.4, 5.4, 3, 18, st);
        cage.position.y = 65.5;
        const lan = cyl(3.4, 3.4, 5, 16, lamp);
        lan.position.y = 69.5;
        const cap = new THREE.Mesh(new THREE.SphereGeometry(3.8, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), bronze);
        cap.position.y = 72;
        g.add(col, cage, lan, cap);
        figure(b, bronze, 0, 75.6, 0, 6);
        b.add(bronze, new THREE.BoxGeometry(0.3, 3.4, 2.2), -0.9, 80.4, -0.6, 0, 0, 0.5);
        b.add(bronze, new THREE.BoxGeometry(0.3, 3.4, 2.2), 0.9, 80.4, -0.6, 0, 0, -0.5);
        b.add(st, new THREE.CylinderGeometry(6.4, 6.4, 0.6, 18), 0, 64.3, 0);
        for (let i = 0; i < 10; i++) b.add(st, new THREE.BoxGeometry(0.3, 1.6, 0.3), Math.cos(i * 0.628) * 6.1, 65.4, Math.sin(i * 0.628) * 6.1);
      } else {
        const st = std(0xd9d1c0, { roughness: 0.85 });
        const dark = std(0x2b2d31, { roughness: 0.5 });
        box(g, 15, 36, 15, 0, 26, 0, st, true);
        box(g, 17, 2, 17, 0, 45, 0, st);
        box(g, 12, 30, 12, 0, 61, 0, st, true);
        box(g, 14, 1.6, 14, 0, 76.8, 0, st);
        const lan = cyl(3.6, 3.6, 6, 14, lamp);
        lan.position.y = 80.6;
        const cap = new THREE.Mesh(new THREE.SphereGeometry(4, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), std(0x3c4f45, { metalness: 0.5, roughness: 0.45 }));
        cap.position.y = 83.6;
        g.add(lan, cap);
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          b.add(st, new THREE.BoxGeometry(1.4, 1.6, 1.4), Math.cos(a) * 7.8, 46.8, Math.sin(a) * 7.8);
          b.add(st, new THREE.BoxGeometry(1.2, 1.4, 1.2), Math.cos(a) * 6.4, 78.3, Math.sin(a) * 6.4);
        }
        for (let i = 0; i < 6; i++) {
          b.add(dark, new THREE.BoxGeometry(1.2, 2, 0.3), 0, 14 + i * 5.6, 7.6);
          b.add(dark, new THREE.BoxGeometry(1.1, 1.8, 0.3), 0, 50 + i * 4.4, 6.1);
        }
        b.add(std(0xa7a9ab, { metalness: 0.8, roughness: 0.3 }), new THREE.CylinderGeometry(0.08, 0.12, 6, 6), 0, 90.4, 0);
      }
      b.build(g);
      break;
    }
    case 'towers': { // Due Torri di Bologna, Tre Torri di San Marino o le torri del Municipio di Oslo
      const m = std(P.color || 0xa4573c, { roughness: 0.95 });
      const dark = std(0x2a2a2e, { roughness: 0.6 });
      const b = new Batch();
      if (P.kind === 'bologna') {
        box(g, 9, 97, 9, -7, 48.5, 0, m, true);
        box(g, 10.6, 2.6, 10.6, -7, 97.6, 0, m);
        box(g, 6, 6, 6, -7, 101.9, 0, m);
        const gar = box(g, 8.4, 48, 8.4, 9, 24, 0, m, true);
        gar.rotation.z = -0.055;
        box(g, 16, 8, 16, -7, 4, 0, std(0xbfae90, { roughness: 0.9 }), true);
        for (let i = 0; i < 10; i++) b.add(dark, new THREE.BoxGeometry(0.8, 2.2, 0.3), -7, 14 + i * 8, 4.65);
        for (let i = 0; i < 4; i++) b.add(dark, new THREE.BoxGeometry(0.8, 2.2, 0.3), 9 + (12 + i * 9) * 0.055, 12 + i * 9, 4.35, 0, 0, -0.055);
      } else if (P.kind === 'sanmarino') {
        const rock = std(0x8a8378, { roughness: 1, flatShading: true });
        box(g, 110, 16, 26, 0, 8, 0, rock, true);
        for (let i = 0; i < 9; i++) {
          const r = new THREE.Mesh(new THREE.DodecahedronGeometry(7 + (i % 3) * 2, 0), rock);
          r.position.set(-48 + i * 12, 4 + (i % 2) * 3, (i % 2 ? 1 : -1) * 13);
          g.add(r);
        }
        for (const [x, h] of [[-38, 22], [0, 28], [38, 16]]) {
          box(g, 8, h, 8, x, 16 + h / 2, 0, m, true);
          for (const [px, pz] of [[-3.3, -3.3], [3.3, -3.3], [3.3, 3.3], [-3.3, 3.3], [0, -3.6], [0, 3.6], [-3.6, 0], [3.6, 0]]) b.add(m, new THREE.BoxGeometry(1.2, 1.6, 1.2), x + px, 16 + h + 0.8, pz);
          b.add(dark, new THREE.CylinderGeometry(0.08, 0.08, 4, 6), x, 16 + h + 3.6, 0);
          b.add(std(0xc9a646, { metalness: 0.8, roughness: 0.3 }), new THREE.BoxGeometry(1.6, 0.9, 0.06), x + 0.8, 16 + h + 4.8, 0);
          b.add(dark, new THREE.BoxGeometry(0.7, 1.8, 0.3), x, 16 + h * 0.6, 4.1);
        }
        box(g, 30, 7, 2, -19, 19.5, 0, m);
        box(g, 30, 7, 2, 19, 19.5, 0, m);
      } else {
        const trim = std(0xd9d0c0, { roughness: 0.8 });
        box(g, 60, 22, 30, 0, 11, -6, m, true);
        for (const x of [-17, 17]) {
          box(g, 17, 64, 17, x, 32, 4, m, true);
          box(g, 18, 1.5, 18, x, 64.75, 4, trim);
          windows(b, dark, 17, 17, 24, 5, 3, 7.5, x, 4, 1.4, 4.2);
        }
        windows(b, dark, 60, 30, 5, 2, 12, 8, 0, -6, 1.6, 4);
        b.add(std(0xe3b94c, { metalness: 0.9, roughness: 0.3 }), new THREE.CylinderGeometry(3, 3, 0.3, 24), 17, 60, 12.6, Math.PI / 2, 0, 0);
      }
      b.build(g);
      break;
    }
    case 'florence': { // Duomo con la Cupola del Brunelleschi e il Campanile di Giotto
      const marble = std(0xeee7d8, { roughness: 0.7 });
      const green = std(0x4f6b55, { roughness: 0.7 });
      const pink = std(0xd9a8a0, { roughness: 0.7 });
      const terra = std(0xb4583d, { roughness: 0.85, flatShading: true });
      const dark = std(0x2a2b30, { roughness: 0.5 });
      const b = new Batch();
      box(g, 34, 26, 64, 0, 13, 6, marble, true);
      gable(g, 34, 9, 64, 0, 26, 6, terra);
      if (!front) for (let i = 0; i < 8; i++) for (const s of [-1, 1]) b.add(green, new THREE.BoxGeometry(0.4, 24, 0.9), s * 17.1, 12, -22 + i * 8);
      if (!front) for (const y of [8, 17, 25.5]) for (const s of [-1, 1]) b.add(green, new THREE.BoxGeometry(0.4, 0.7, 64), s * 17.1, y, 6);
      gable(g, 34, 12, 2, 0, 26, 39, marble);
      if (!front) for (const y of [6, 13, 20]) b.add(pink, new THREE.BoxGeometry(32, 0.8, 0.4), 0, y, 38.15);
      if (!front) for (const x of [-12, 0, 12]) b.add(dark, new THREE.BoxGeometry(x ? 3.4 : 4.6, x ? 7 : 9, 0.4), x, x ? 3.5 : 4.5, 38.15);
      if (!front) b.add(std(0x34477a, { emissive: 0x1e2a4f, emissiveIntensity: 0.6, roughness: 0.2 }), new THREE.CylinderGeometry(3.6, 3.6, 0.3, 24), 0, 22, 38.15, Math.PI / 2, 0, 0);
      box(g, 56, 22, 26, 0, 11, -36, marble, true);
      const drum = cyl(20, 20, 12, 8, marble);
      drum.position.set(0, 28, -36);
      g.add(drum);
      if (!front) for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
        b.add(dark, new THREE.CylinderGeometry(1.6, 1.6, 0.3, 14), Math.sin(a) * 18.6, 28, -36 + Math.cos(a) * 18.6, Math.PI / 2, a, 0, 1, 1, 1);
      }
      const dome = new THREE.Mesh(new THREE.SphereGeometry(20, 8, 10, 0, Math.PI * 2, 0, Math.PI / 2), terra);
      dome.scale.y = 1.35;
      dome.position.set(0, 34, -36);
      g.add(dome);
      ribs(b, marble, 8, 20.1, 0, 34, -36, 1.35);
      const lan = cyl(3, 3.4, 8, 8, marble);
      lan.position.set(0, 65, -36);
      const lc = new THREE.Mesh(new THREE.ConeGeometry(3, 6, 8), marble);
      lc.position.set(0, 72, -36);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), std(0xd9b24a, { metalness: 0.95, roughness: 0.25 }));
      ball.position.set(0, 75.8, -36);
      g.add(lan, lc, ball);
      box(g, 12, 82, 12, 26, 41, 32, marble, true);
      if (!front) for (const y of [14, 28, 44, 60, 76]) b.add(green, new THREE.BoxGeometry(12.3, 0.8, 12.3), 26, y, 32);
      if (!front) for (const y of [21, 36, 52, 68]) for (const s of [-1, 1]) {
        b.add(pink, new THREE.BoxGeometry(7, 4, 0.3), 26, y, 32 + s * 6.1);
        b.add(pink, new THREE.BoxGeometry(0.3, 4, 7), 26 + s * 6.1, y, 32);
      }
      box(g, 13.6, 1.5, 13.6, 26, 82.7, 32, marble);
      b.build(g);
      break;
    }
    case 'fountain': { // Fontana Maggiore (Perugia) o Fontana delle 99 cannelle (L'Aquila)
      const water = new THREE.MeshStandardMaterial({ color: 0x3f7fa3, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.85 });
      const bronze = std(0x7a5a32, { metalness: 0.85, roughness: 0.4 });
      const b = new Batch();
      if (P.cannelle) {
        const pink = std(0xd9a7a0, { roughness: 0.8 }), white = std(0xf0ece4, { roughness: 0.8 });
        const walls = [[0, -14, 44, 0], [-22, -4, 20, Math.PI / 2], [22, -4, 20, Math.PI / 2]];
        for (const [cx, cz, len, ry] of walls) {
          const n = Math.round(len / 1.1);
          for (let r = 0; r < 6; r++) for (let i = 0; i < n; i++) {
            const t = (i + 0.5) * (len / n) - len / 2;
            const x = cx + (ry ? 0 : t), z = cz + (ry ? t : 0);
            b.add((i + r) % 2 ? pink : white, new THREE.BoxGeometry(ry ? 0.8 : len / n, 1, ry ? len / n : 0.8), x, 0.5 + r, z);
          }
          for (let i = 0; i < Math.floor(len / 1.6); i++) {
            const t = (i + 0.5) * 1.6 - len / 2;
            const x = cx + (ry ? (cx < 0 ? 0.6 : -0.6) : t), z = cz + (ry ? t : 0.6);
            b.add(bronze, new THREE.SphereGeometry(0.32, 8, 6), x, 1.4, z);
          }
          ghost(g, ry ? 0.8 : len, 6, ry ? len : 0.8, cx, 3, cz);
        }
        b.add(white, new THREE.BoxGeometry(44, 0.6, 3), 0, 0.3, -11.9);
        b.add(water, new THREE.BoxGeometry(43, 0.1, 2.4), 0, 0.62, -11.9);
        box(g, 44, 0.6, 0.4, 0, 0.3, -10.3, white, true);
        b.build(g);
        break;
      }
      const st = std(P.color || 0xdcc2b4, { roughness: 0.75 });
      const steps = cyl(17, 18, 1.2, 25, st);
      steps.position.y = 0.6;
      const steps2 = cyl(15.5, 16, 0.6, 25, st);
      steps2.position.y = 1.5;
      const basin = solid(cyl(14, 14, 3.2, 25, st));
      basin.position.y = 3.4;
      const w1 = new THREE.Mesh(new THREE.CircleGeometry(13.3, 25), water);
      w1.rotation.x = -Math.PI / 2;
      w1.position.y = 4.7;
      const shaft = cyl(2.6, 3.2, 5, 12, st);
      shaft.position.y = 7.5;
      const basin2 = cyl(7, 6, 2.2, 24, std(0xc9b49e, { roughness: 0.7 }));
      basin2.position.y = 10.6;
      const w2 = new THREE.Mesh(new THREE.CircleGeometry(6.5, 24), water);
      w2.rotation.x = -Math.PI / 2;
      w2.position.y = 11.6;
      const cup = cyl(1.6, 2.2, 3, 12, bronze);
      cup.position.y = 13.2;
      g.add(steps, steps2, basin, w1, shaft, basin2, w2, cup);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        figure(b, bronze, Math.cos(a) * 0.9, 14.6, Math.sin(a) * 0.9, 3.2);
      }
      for (let i = 0; i < 25; i++) {
        const a = (i / 25) * Math.PI * 2;
        b.add(std(0xb89f8c, { roughness: 0.8 }), new THREE.BoxGeometry(0.35, 3, 0.4), Math.sin(a) * 14.05, 3.4, Math.cos(a) * 14.05, 0, a, 0);
      }
      if (P.backdrop) {
        const pal = std(0xcbbba4, { roughness: 0.9 });
        const dark = std(0x2a2b2f, { roughness: 0.5 });
        box(g, 70, 28, 18, 0, 14, -42, pal, true);
        for (let i = 0; i < 24; i++) b.add(pal, new THREE.BoxGeometry(1.8, 2.4, 1.4), -34.5 + i * 3, 29.2, -33.4);
        for (let r = 0; r < 2; r++) for (let i = 0; i < 10; i++) b.add(dark, new THREE.BoxGeometry(1.8, 4.2, 0.3), -31.5 + i * 7, 10 + r * 9, -32.9);
        b.add(dark, new THREE.BoxGeometry(4.4, 7, 0.3), 0, 3.5, -32.9);
      }
      b.build(g);
      break;
    }
    case 'colosseum': { // Anfiteatro Flavio: tre ordini di arcate e attico, lato nord parzialmente crollato
      const tr = std(0xcdb796, { roughness: 0.95 });
      const inner = std(0xb9a47f, { roughness: 1, side: THREE.DoubleSide });
      const A = 62, Bz = 50, N = 64;
      const b = new Batch();
      const tiers = [{ y0: 0, h: 10.5 }, { y0: 11.5, h: 9.5 }, { y0: 22, h: 9 }];
      const L = (2 * Math.PI * Math.sqrt((A * A + Bz * Bz) / 2)) / N;
      for (let i = 0; i < N; i++) {
        const t = (i / N) * Math.PI * 2;
        const x = A * Math.cos(t), z = Bz * Math.sin(t);
        const ry = Math.atan2(-Bz * Math.cos(t), -A * Math.sin(t));
        const tm = t + Math.PI / N;
        const xm = A * Math.cos(tm), zm = Bz * Math.sin(tm);
        const rym = Math.atan2(-Bz * Math.cos(tm), -A * Math.sin(tm));
        const broken = Math.sin(t) < -0.25 && Math.cos(t) > -0.1;
        const nT = broken ? (Math.cos(t) > 0.55 ? 1 : 2) : 3;
        for (let k = 0; k < nT; k++) {
          const T = tiers[k];
          b.add(tr, new THREE.BoxGeometry(1.9, T.h, 2.8), x, T.y0 + T.h / 2, z, 0, ry, 0);
          b.add(tr, new THREE.CylinderGeometry(0.55, 0.6, T.h - 1, 8), x * 1.025, T.y0 + (T.h - 1) / 2 + 0.5, z * 1.03);
          // Arcata a tutto sesto tra un pilastro e l'altro, con la ghiera sporgente
          const hw = (L - 1.9) / 2 + 0.06, sp = T.h - hw - 0.9, arc = new THREE.Shape(); arc.moveTo(-hw, sp); arc.lineTo(-hw, T.h); arc.lineTo(hw, T.h); arc.lineTo(hw, sp); arc.absarc(0, sp, hw - 0.06, 0, Math.PI, false);
          const arch = new THREE.ExtrudeGeometry(arc, { depth: 2.6, bevelEnabled: false, curveSegments: 9 }); arch.translate(0, 0, -1.3);
          b.add(tr, arch, xm, T.y0, zm, 0, rym, 0);
          b.add(tr, new THREE.BoxGeometry(L + 0.15, 1, 3.4), xm, T.y0 + T.h + 0.5, zm, 0, rym, 0);
        }
        if (!broken) {
          b.add(tr, new THREE.BoxGeometry(L + 0.1, 9, 2.6), xm, 36, zm, 0, rym, 0);
          b.add(tr, new THREE.BoxGeometry(L + 0.3, 0.8, 3.2), xm, 40.9, zm, 0, rym, 0);
        }
        if (i % 2) ghost(g, L * 2.05, broken ? 22 : 41, 3.2, x, broken ? 11 : 20.5, z, ry);
      }
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 24, 48, 1, true), inner);
      ring.scale.set(A - 7, 1, Bz - 7);
      ring.position.y = 12;
      const cavea = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.62, 22, 48, 1, true), inner);
      cavea.scale.set(A - 6, 1, Bz - 6);
      cavea.position.y = 12;
      const arena = new THREE.Mesh(new THREE.CircleGeometry(1, 40), std(0xc9a878, { roughness: 1 }));
      arena.rotation.x = -Math.PI / 2;
      arena.scale.set((A - 6) * 0.62, (Bz - 6) * 0.62, 1);
      arena.position.y = 1.05;
      g.add(ring, cavea, arena);
      const hyp = std(0x6e6050, { roughness: 1 });
      for (let i = -4; i <= 4; i++) b.add(hyp, new THREE.BoxGeometry(0.8, 1.2, (Bz - 6) * 0.9), i * 5.5, 1.1, 0);
      for (let j = -2; j <= 2; j++) b.add(hyp, new THREE.BoxGeometry((A - 6) * 1.05, 1.2, 0.8), 0, 1.1, j * 6);
      b.build(g);
      break;
    }
    case 'basilica': { // basilica romanica: facciata a capanna, rosone, abside e torri
      const m = std(P.color || 0xe8dcc0, { roughness: 0.85 });
      const roof = std(P.roof || 0x9a5a44, { roughness: 0.8 });
      const dark = std(0x2a2b2f, { roughness: 0.6 });
      box(g, 34, 22, 64, 0, 11, -8, m, true);
      gable(g, 34, 9, 64, 0, 22, -8, roof);
      box(g, 36, 26, 3, 0, 13, 25, m, true);
      gable(g, 36, 11, 3, 0, 26, 25, m);
      const apse = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 18, 18, 1, false, Math.PI / 2, Math.PI), m);
      apse.position.set(0, 9, -40);
      g.add(apse);
      const b = new Batch();
      if (!front) {
        b.add(dark, new THREE.BoxGeometry(5, 9, 0.5), 0, 4.5, 26.6);
        b.add(m, new THREE.TorusGeometry(3.1, 0.5, 6, 14, Math.PI), 0, 9, 26.7);
        for (const x of [-11, 11]) b.add(dark, new THREE.BoxGeometry(3, 6, 0.5), x, 3, 26.6);
        const rose = new THREE.Mesh(new THREE.CircleGeometry(3.4, 20), std(0x34477a, { emissive: 0x1e2a4f, emissiveIntensity: 0.6, roughness: 0.2 }));
        rose.position.set(0, 19, 26.7);
        g.add(rose);
        for (let i = 0; i < 14; i++) {
          const x = -16 + i * (32 / 13);
          const y = 26 + (1 - Math.abs(x) / 18) * 11 - 0.9;
          b.add(m, new THREE.BoxGeometry(1.1, 0.8, 0.6), x, y, 26.6);
        }
      }
      if (!front) for (let i = 0; i < 6; i++) for (const s of [-1, 1]) b.add(dark, new THREE.BoxGeometry(0.3, 4.4, 1.6), s * 17.05, 14, -34 + i * 9);
      if (P.towers !== false) {
        box(g, 9, 34, 9, -21, 17, 21, m, true);
        box(g, 9, 30, 9, 21, 15, 21, m, true);
        for (const [x, h] of [[-21, 34], [21, 30]]) {
          const c = new THREE.Mesh(new THREE.ConeGeometry(6.7, 6, 4), roof);
          c.rotation.y = Math.PI / 4;
          c.position.set(x, h + 3, 21);
          g.add(c);
          if (!front) for (const y of [h - 6, h - 13]) b.add(dark, new THREE.BoxGeometry(1.4, 3.4, 0.3), x, y, 25.6);
        }
      }
      if (P.statue) figure(b, std(0x8a7e6c, { roughness: 0.6 }), 0, 37, 25, 4);
      else b.add(std(0xd9b24a, { metalness: 0.9, roughness: 0.3 }), new THREE.BoxGeometry(0.4, 3, 0.4), 0, 38.5, 25);
      b.build(g);
      break;
    }
    case 'pantheon': { // edificio classico con pronao, cupola e lanterna (teatri, cattedrali)
      const m = std(P.color || 0xe6dcc6, { roughness: 0.8 });
      const domeM = std(P.dome || 0x6f7a7f, { roughness: 0.45, metalness: P.domeMetal ?? 0.5 });
      const dark = std(0x2a2b2f, { roughness: 0.5 });
      const b = new Batch();
      box(g, 44, 24, 44, 0, 12, -6, m, true);
      if (!front) windows(b, dark, 44, 44, 6, 2, 6, 10, 0, -6, 2, 4);
      box(g, 40, 4, 14, 0, 2, 22, m, true);
      for (let k = 0; k < 5; k++) box(g, 40, 0.8 * (k + 1), 1.4 * (5 - k), 0, 0.4 * (k + 1), 29 + 0.7 * (5 - k), m);
      for (let i = 0; i < 6; i++) {
        const x = -15 + i * 6;
        if (!front) b.add(m, new THREE.CylinderGeometry(1.4, 1.6, 18, 16), x, 13, 26);
        if (!front) b.add(m, new THREE.BoxGeometry(3.4, 0.8, 3.4), x, 22.4, 26);
        ghost(g, 3, 18, 3, x, 13, 26);
      }
      box(g, 38, 3, 12, 0, 24.3, 22, m);
      gable(g, 38, 7, 12, 0, 25.8, 22, m);
      const drum = cyl(15, 15, 9, 28, m);
      drum.position.set(0, 28.5, -6);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(15.3, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), domeM);
      dome.scale.y = 1.1;
      dome.position.set(0, 33, -6);
      const lan = cyl(2.2, 2.4, 5, 12, m);
      lan.position.set(0, 52, -6);
      const lc = new THREE.Mesh(new THREE.SphereGeometry(2.4, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), domeM);
      lc.position.set(0, 54.5, -6);
      g.add(drum, dome, lan, lc);
      b.add(std(0xd9b24a, { metalness: 0.9, roughness: 0.3 }), new THREE.BoxGeometry(0.3, 3, 0.3), 0, 58.2, -6);
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        b.add(m, new THREE.CylinderGeometry(0.45, 0.5, 7, 8), Math.sin(a) * 15.6, 28.5, -6 + Math.cos(a) * 15.6);
      }
      if (P.corners) for (const [x, z] of [[-17, -23], [17, -23], [-17, 11], [17, 11]]) {
        b.add(m, new THREE.CylinderGeometry(3.4, 3.4, 4, 16), x, 26, z);
        b.add(domeM, new THREE.SphereGeometry(3.6, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), x, 28, z);
        b.add(std(0xd9b24a, { metalness: 0.9, roughness: 0.3 }), new THREE.BoxGeometry(0.2, 1.8, 0.2), x, 32.5, z);
      }
      if (P.statues && !front) for (const x of [-18, 18]) figure(b, std(0x6e6450, { metalness: 0.7, roughness: 0.45 }), x, 4, 30, 4.5);
      b.build(g);
      break;
    }
    case 'ferris': { // Ruota panoramica del Prater (Vienna)
      const steel = std(0x3b3f44, { metalness: 0.7, roughness: 0.45 });
      const red = std(0xb3262a, { roughness: 0.5, metalness: 0.2 });
      const glass = std(0x2a3440, { roughness: 0.15, metalness: 0.4 });
      const R = 30, hubY = R + 8;
      const b = new Batch();
      for (const z of [-3.2, 3.2]) {
        b.add(steel, new THREE.TorusGeometry(R, 0.45, 6, 72), 0, hubY, z);
        b.add(steel, new THREE.TorusGeometry(R - 3, 0.3, 6, 72), 0, hubY, z);
        for (let i = 0; i < 30; i++) {
          const a = (i / 30) * Math.PI * 2;
          b.add(steel, new THREE.BoxGeometry(R, 0.18, 0.18), (Math.cos(a) * R) / 2, hubY + (Math.sin(a) * R) / 2, z, 0, 0, a);
        }
      }
      for (let i = 0; i < 30; i++) {
        const a = (i / 30) * Math.PI * 2;
        b.add(steel, new THREE.BoxGeometry(0.25, 0.25, 6.4), Math.cos(a) * R, hubY + Math.sin(a) * R, 0);
      }
      b.add(steel, new THREE.CylinderGeometry(1.6, 1.6, 9, 16), 0, hubY, 0, Math.PI / 2, 0, 0);
      for (let i = 0; i < 15; i++) {
        const a = (i / 15) * Math.PI * 2 + 0.1;
        const x = Math.cos(a) * (R + 0.2), y = hubY + Math.sin(a) * (R + 0.2) - 2.4;
        b.add(red, new THREE.BoxGeometry(4.6, 3, 2.6), x, y, 0);
        b.add(glass, new THREE.BoxGeometry(4.7, 1.1, 2.7), x, y + 0.5, 0);
        b.add(steel, new THREE.BoxGeometry(4.9, 0.3, 2.9), x, y + 1.65, 0);
      }
      for (const z of [-1, 1]) for (const sx of [-1, 1]) {
        b.beam(steel, new THREE.Vector3(sx * 16, 0, z * 7), new THREE.Vector3(0, hubY, z * 4.2), 0.55);
        b.beam(steel, new THREE.Vector3(sx * 16, 0, z * 7), new THREE.Vector3(sx * 7, hubY * 0.55, z * 5.6), 0.3);
        ghost(g, 3, 8, 3, sx * 15, 4, z * 7);
      }
      box(g, 34, 6, 10, 0, 3, -14, std(0xd9cfbe, { roughness: 0.8 }), true);
      windows(b, glass, 34, 10, 3, 1, 8, 1, 0, -14, 2.4, 2.6);
      b.build(g);
      break;
    }
    case 'atomium': { // Atomium (Bruxelles): nove sfere unite da tubi, cubo appoggiato su un vertice
      const steel = std(0xc9ced3, { metalness: 0.95, roughness: 0.22 });
      const s = 34, r = 8.6;
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 1, 1).normalize(), new THREE.Vector3(0, 1, 0));
      const pts = [];
      for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) pts.push(new THREE.Vector3(x, y, z).multiplyScalar(s / 2).applyQuaternion(q));
      const lift = -Math.min(...pts.map((p) => p.y)) + 14;
      const all = [...pts, new THREE.Vector3()].map((p) => p.clone().setY(p.y + lift));
      const b = new Batch();
      for (const p of all) b.add(steel, new THREE.SphereGeometry(r, 24, 16), p.x, p.y, p.z);
      for (let i = 0; i < 8; i++) {
        for (let j = i + 1; j < 8; j++) { const d = i ^ j; if (d === 1 || d === 2 || d === 4) b.beam(steel, all[i], all[j], 1.5, 12); }
        b.beam(steel, all[i], all[8], 1.5, 12);
      }
      const low = all.slice(0, 8).sort((a, c) => a.y - c.y);
      b.beam(steel, new THREE.Vector3(low[0].x, 0, low[0].z), low[0], 2.2, 14);
      ghost(g, 5, 8, 5, low[0].x, 4, low[0].z);
      for (let k = 1; k <= 3; k++) {
        const p = low[k];
        const f = new THREE.Vector3(p.x * 1.35, 0, p.z * 1.35);
        b.beam(steel, f, p, 1.1, 10);
        ghost(g, 3, 6, 3, f.x, 3, f.z);
      }
      b.build(g);
      break;
    }
    case 'mermaid': { // la Sirenetta sullo scoglio e le case colorate di Nyhavn sul canale
      const water = new THREE.MeshStandardMaterial({ color: 0x2f6f8f, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.9 });
      const stone = std(0x8d8a84, { roughness: 0.9 });
      const rock = std(0x5f5a52, { roughness: 1, flatShading: true });
      const bronze = std(0x4f6b4a, { metalness: 0.75, roughness: 0.45 });
      const dark = std(0x2a2c30, { roughness: 0.5 });
      const white = std(0xf2efe8, { roughness: 0.8 });
      const b = new Batch();
      b.add(water, new THREE.BoxGeometry(80, 0.3, 16), 0, 0.15, -16);
      box(g, 80, 0.9, 0.5, 0, 0.45, -7.8, stone, true);
      box(g, 80, 0.9, 0.5, 0, 0.45, -24.2, stone, true);
      for (const x of [-40.2, 40.2]) box(g, 0.5, 0.9, 16.9, x, 0.45, -16, stone, true);
      for (let i = 0; i < 5; i++) {
        const rk = new THREE.Mesh(new THREE.DodecahedronGeometry(1.6 + (i % 2) * 0.8, 0), rock);
        rk.position.set(-3 + i * 1.6, 0.6 + (i === 2 ? 0.9 : 0), -14 - (i % 2) * 1.2);
        g.add(rk);
      }
      b.add(bronze, new THREE.CylinderGeometry(0.35, 0.5, 1.6, 10), 0.2, 3.1, -14, 0, 0, -0.25);
      b.add(bronze, new THREE.SphereGeometry(0.34, 10, 8), 0.45, 4.1, -14);
      b.add(bronze, new THREE.ConeGeometry(0.42, 2, 10), -1, 2.4, -13.8, 0, 0, Math.PI / 2 + 0.2);
      b.add(bronze, new THREE.BoxGeometry(0.9, 0.1, 0.5), -2.1, 2.3, -13.8, 0, 0.3, 0);
      ghost(g, 9, 3, 4, 0, 1.5, -14.5);
      for (let k = 0; k < 2; k++) {
        const bx = -24 + k * 46, bz = -17 + k * 3;
        b.add(std(0x6b3a24, { roughness: 0.7 }), new THREE.BoxGeometry(9, 1.6, 2.8), bx, 0.9, bz);
        b.add(white, new THREE.BoxGeometry(9.2, 0.3, 3), bx, 1.8, bz);
        b.add(std(0x5a4632, { roughness: 0.8 }), new THREE.CylinderGeometry(0.12, 0.15, 9, 6), bx, 6.2, bz);
      }
      const cols = [0xd9534f, 0xf2c14e, 0x3d85c6, 0xe07a5f, 0x81b29a, 0xf4f1de, 0xeab69f, 0x5b8c5a, 0xc94f3d];
      for (let i = 0; i < 9; i++) {
        const w = 8, h = 12 + (i % 3) * 3, x = -32 + i * 8;
        box(g, w, h, 10, x, h / 2, -33, std(cols[i], { roughness: 0.85 }), true);
        gable(g, w, 4.5, 10, x, h, -33, std(0x7a3b2e, { roughness: 0.8 }));
        for (let r = 0; r < Math.floor(h / 3.4); r++) for (const dx of [-2, 2]) {
          b.add(white, new THREE.BoxGeometry(1.6, 2.2, 0.2), x + dx, 2 + r * 3.4, -27.9);
          b.add(dark, new THREE.BoxGeometry(1.2, 1.8, 0.3), x + dx, 2 + r * 3.4, -27.9);
        }
      }
      b.build(g);
      break;
    }
    case 'parthenon': { // Partenone sull'Acropoli (Atene)
      const marble = std(0xe6dcc8, { roughness: 0.85 });
      const rock = std(0x8f8574, { roughness: 1, flatShading: true });
      const hill = new THREE.Mesh(new THREE.CylinderGeometry(40, 46, 8, 9, 1), rock);
      hill.position.y = 4;
      g.add(hill);
      ghost(g, 80, 8, 80, 0, 4, 0);
      box(g, 32, 1, 68, 0, 8.5, 0, marble);
      box(g, 30, 1, 66, 0, 9.5, 0, marble);
      box(g, 28.4, 1, 64.4, 0, 10.5, 0, marble);
      const b = new Batch();
      const colAt = (x, z) => {
        b.add(marble, new THREE.CylinderGeometry(0.82, 1, 10.4, 16), x, 16.2, z);
        b.add(marble, new THREE.BoxGeometry(2.3, 0.6, 2.3), x, 21.7, z);
      };
      for (let i = 0; i < 8; i++) for (const z of [-31, 31]) colAt(-12.6 + i * 3.6, z);
      for (let i = 1; i < 16; i++) for (const x of [-12.6, 12.6]) colAt(x, -31 + i * (62 / 16));
      box(g, 18, 9, 44, 0, 15.5, 0, marble);
      box(g, 28, 2.6, 64, 0, 23.3, 0, marble);
      box(g, 29, 0.8, 65, 0, 25, 0, marble);
      for (const z of [-31.8, 31.8]) gable(g, 29, 4.4, 1.6, 0, 25.4, z, marble);
      ghost(g, 28, 17, 64, 0, 19.5, 0);
      b.build(g);
      break;
    }
    case 'parliament': { // Parlamento di Budapest o Palazzo del Parlamento di Bucarest
      const dark = std(0x2a2c30, { roughness: 0.5 });
      const b = new Batch();
      if (P.wide) {
        const m = std(0xe8e1d2, { roughness: 0.8 });
        box(g, 130, 22, 70, 0, 11, -8, m, true);
        box(g, 104, 14, 56, 0, 29, -8, m, true);
        box(g, 72, 12, 40, 0, 42, -8, m, true);
        box(g, 30, 14, 24, 0, 55, -8, m, true);
        windows(b, dark, 130, 70, 4, 3, 26, 6, 0, -8, 1.6, 3.2);
        windows(b, dark, 104, 56, 25, 2, 20, 6, 0, -8, 1.6, 3.2);
        windows(b, dark, 72, 40, 40, 2, 14, 5, 0, -8, 1.6, 3);
        for (let i = 0; i < 10; i++) b.add(m, new THREE.CylinderGeometry(0.9, 1, 16, 12), -18 + i * 4, 8, 27.6);
        box(g, 44, 2, 6, 0, 17, 28, m);
        b.add(std(0x8a8d90, { metalness: 0.8, roughness: 0.3 }), new THREE.CylinderGeometry(0.12, 0.15, 12, 6), 0, 68, -8);
      } else {
        const m = std(0xeeeae0, { roughness: 0.75 });
        const roof = std(0xa5483a, { roughness: 0.7 });
        box(g, 120, 22, 30, 0, 11, -8, m, true);
        gable(g, 30, 10, 120, 0, 22, -8, roof, Math.PI / 2);
        const drum = cyl(13, 13, 14, 16, m);
        drum.position.set(0, 29, -8);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(13, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), roof);
        dome.scale.y = 1.5;
        dome.position.set(0, 36, -8);
        const sp = new THREE.Mesh(new THREE.ConeGeometry(1.8, 14, 8), m);
        sp.position.set(0, 62.5, -8);
        g.add(drum, dome, sp);
        ribs(b, m, 16, 13.1, 0, 36, -8, 1.5, 0.3);
        for (let x = -57; x <= 57; x += 6) for (const s of [-1, 1]) b.add(m, new THREE.ConeGeometry(0.6, 6, 6), x, 25, -8 + s * 15.2);
        for (const x of [-55, 55]) {
          box(g, 10, 30, 10, x, 15, 6, m, true);
          const c = new THREE.Mesh(new THREE.ConeGeometry(6.6, 12, 4), roof);
          c.rotation.y = Math.PI / 4;
          c.position.set(x, 36, 6);
          g.add(c);
        }
        for (const x of [-18, 18]) {
          b.add(m, new THREE.CylinderGeometry(1.4, 1.4, 28, 8), x, 14, 7.6);
          b.add(m, new THREE.ConeGeometry(1.6, 8, 8), x, 32, 7.6);
        }
        windows(b, dark, 120, 30, 6, 3, 30, 5.5, 0, -8, 1.4, 3.2);
      }
      b.build(g);
      break;
    }
    case 'hallgrim': { // Hallgrímskirkja (Reykjavík): torre centrale con ali a colonne di basalto
      const c = std(0xcfd1cf, { roughness: 0.9 });
      const dark = std(0x2b2e33, { roughness: 0.5 });
      box(g, 22, 20, 40, 0, 10, -30, c, true);
      gable(g, 22, 10, 40, 0, 20, -30, c);
      box(g, 14, 56, 12, 0, 28, 0, c, true);
      const sp = new THREE.Mesh(new THREE.ConeGeometry(7.6, 18, 4), c);
      sp.rotation.y = Math.PI / 4;
      sp.position.y = 65;
      g.add(sp);
      const b = new Batch();
      for (let k = 0; k < 7; k++) {
        const h = 46 - k * 6.2;
        for (const s of [-1, 1]) b.add(c, new THREE.BoxGeometry(3, h, 12 - k * 0.6), s * (8.5 + k * 3), h / 2, -k * 0.3);
      }
      ghost(g, 48, 46, 12, 0, 23, 0);
      ghost(g, 56, 8.8, 8.4, 0, 4.4, -1.8);
      if (!front) for (const x of [-3.2, 0, 3.2]) b.add(dark, new THREE.BoxGeometry(1, x ? 22 : 28, 0.3), x, x ? 30 : 31, 6.1);
      if (!front) b.add(dark, new THREE.BoxGeometry(4, 7, 0.3), 0, 3.5, 6.1);
      b.add(std(0xf2ecd8, { emissive: 0x6a5a30, emissiveIntensity: 0.3 }), new THREE.CylinderGeometry(2.2, 2.2, 0.3, 20), 0, 50, 6.1, Math.PI / 2, 0, 0);
      b.add(c, new THREE.BoxGeometry(0.4, 4, 0.4), 0, 76, 0);
      b.add(c, new THREE.BoxGeometry(2, 0.4, 0.4), 0, 76.6, 0);
      box(g, 4, 6, 4, 0, 3, 30, std(0x8a8d90, { roughness: 0.8 }), true);
      figure(b, std(0x4f5a4a, { metalness: 0.75, roughness: 0.45 }), 0, 6, 30, 4.4);
      b.build(g);
      break;
    }
    case 'needle': { // The Spire (Dublino) davanti al General Post Office
      const steel = std(0xd4d8dc, { metalness: 0.95, roughness: 0.18 });
      const base = cyl(2.4, 2.6, 1.2, 24, std(0x55595e, { metalness: 0.6, roughness: 0.4 }));
      base.position.y = 0.6;
      const n = cyl(0.08, 1.5, 120, 20, steel);
      n.position.y = 61.2;
      const tip = cyl(0.06, 0.16, 12, 10, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe9f2ff, emissiveIntensity: 1.2 }));
      tip.position.y = 115.2;
      g.add(base, n, tip);
      ghost(g, 3.2, 6, 3.2, 0, 3, 0);
      const gpo = std(0xd9d0bf, { roughness: 0.85 });
      const dark = std(0x2a2c30, { roughness: 0.5 });
      const b = new Batch();
      box(g, 70, 18, 16, 0, 9, -40, gpo, true);
      windows(b, dark, 70, 16, 4.5, 3, 12, 5, 0, -40, 1.6, 3);
      for (let i = 0; i < 6; i++) {
        b.add(gpo, new THREE.CylinderGeometry(0.9, 1, 13, 12), -12.5 + i * 5, 7.5, -30.6);
        ghost(g, 2, 13, 2, -12.5 + i * 5, 7.5, -30.6);
      }
      box(g, 30, 3, 4, 0, 15.5, -30.6, gpo);
      gable(g, 30, 4, 4, 0, 17, -30.6, gpo);
      for (const x of [-8, 0, 8]) figure(b, gpo, x, 21, -31, 3);
      b.build(g);
      break;
    }
    case 'windmill': { // mulino a vento olandese e case sul canale (Amsterdam)
      const brick = std(0x7c3b2a, { roughness: 0.95 });
      const wood = std(0x4a4036, { roughness: 0.9 });
      const thatch = std(0x5d5444, { roughness: 1 });
      const white = std(0xefece4, { roughness: 0.8 });
      const dark = std(0x24262a, { roughness: 0.5 });
      const water = new THREE.MeshStandardMaterial({ color: 0x3c6470, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.9 });
      const stone = std(0x8d8a84, { roughness: 0.9 });
      const b = new Batch();
      const base = solid(cyl(9.5, 10, 8, 8, brick));
      base.position.y = 4;
      const stel = cyl(13, 13, 0.5, 8, wood);
      stel.position.y = 8.25;
      const tower = cyl(5.2, 8.2, 16, 8, thatch);
      tower.position.y = 16.5;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(5.6, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), wood);
      cap.scale.z = 1.4;
      cap.position.y = 24.5;
      g.add(base, stel, tower, cap);
      b.add(dark, new THREE.BoxGeometry(2.2, 3.4, 0.4), 0, 1.7, 9.9);
      b.add(wood, new THREE.CylinderGeometry(0.6, 0.6, 4, 10), 0, 26, 7, Math.PI / 2, 0, 0);
      for (let k = 0; k < 4; k++) {
        const a = k * (Math.PI / 2) + 0.4;
        const cx = Math.cos(a), cy = Math.sin(a);
        b.add(wood, new THREE.BoxGeometry(0.45, 15, 0.45), cx * 7.5, 26 + cy * 7.5, 9, 0, 0, a - Math.PI / 2);
        const px = -cy * 1.8, py = cx * 1.8;
        b.add(white, new THREE.BoxGeometry(3.2, 11, 0.12), cx * 9.2 + px, 26 + cy * 9.2 + py, 9.1, 0, 0, a - Math.PI / 2);
        for (let j = 0; j < 5; j++) b.add(wood, new THREE.BoxGeometry(3.6, 0.15, 0.2), cx * (4.5 + j * 2.4) + px, 26 + cy * (4.5 + j * 2.4) + py, 9.2, 0, 0, a - Math.PI / 2);
      }
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        b.add(wood, new THREE.BoxGeometry(0.15, 1.1, 0.15), Math.sin(a) * 12.7, 9.05, Math.cos(a) * 12.7);
      }
      b.add(water, new THREE.BoxGeometry(70, 0.3, 10), 0, 0.15, -27);
      box(g, 70, 0.9, 0.4, 0, 0.45, -21.8, stone, true);
      box(g, 70, 0.9, 0.4, 0, 0.45, -32.2, stone, true);
      for (const x of [-35.2, 35.2]) box(g, 0.4, 0.9, 10.8, x, 0.45, -27, stone, true);
      for (let i = 0; i < 7; i++) {
        const x = -27 + i * 9;
        for (const dx of [-0.55, 0.55]) b.add(dark, new THREE.TorusGeometry(0.33, 0.035, 6, 16), x + dx, 0.36, -21);
        b.add(std([0x2a3a5a, 0x6b1f1f, 0x1f3f2a][i % 3], { roughness: 0.5 }), new THREE.BoxGeometry(1.05, 0.05, 0.05), x, 0.62, -21, 0, 0, 0.25);
      }
      const cols = [0x5a3a2b, 0x7a4a32, 0x3b3b3b, 0x6e2f25, 0x8a6a4a, 0x46352a];
      for (let i = 0; i < 8; i++) {
        const w = 6.5, h = 15 + ((i * 7) % 6), x = -28 + i * 8;
        const mat = std(cols[i % 6], { roughness: 0.9 });
        box(g, w, h, 11, x, h / 2, -38, mat, true);
        gable(g, w, 4, 11, x, h, -38, mat);
        b.add(white, new THREE.BoxGeometry(w, 0.4, 0.3), x, h, -32.4);
        b.add(white, new THREE.BoxGeometry(0.4, 1.2, 1.6), x, h + 3.3, -31.9);
        for (let r = 0; r < Math.floor(h / 3.4); r++) for (const dx of [-1.8, 0, 1.8]) {
          b.add(white, new THREE.BoxGeometry(1.4, 2.4, 0.2), x + dx, 2.2 + r * 3.4, -32.45);
          b.add(dark, new THREE.BoxGeometry(1.05, 2.0, 0.3), x + dx, 2.2 + r * 3.4, -32.45);
        }
      }
      b.build(g);
      break;
    }
    case 'stalin': { // Palazzo della Cultura e della Scienza (Varsavia)
      const m = std(0xd9ccb2, { roughness: 0.85 });
      const dark = std(0x2a2c30, { roughness: 0.5 });
      const b = new Batch();
      box(g, 96, 18, 44, 0, 9, -6, m, true);
      windows(b, dark, 96, 44, 4, 3, 24, 4.5, 0, -6, 1.2, 2.4);
      let y = 18;
      for (const [w, h] of [[40, 44], [34, 26], [28, 20], [22, 16], [16, 14], [11, 10]]) {
        box(g, w, h, w, 0, y + h / 2, -6, m, true);
        for (const [px, pz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.add(m, new THREE.ConeGeometry(0.9, 5, 6), px * (w / 2 - 1), y + h + 2.5, -6 + pz * (w / 2 - 1));
        windows(b, dark, w, w, y + 3, Math.max(1, Math.floor(h / 4.5)), Math.max(2, Math.floor(w / 3.5)), 4.5, 0, -6, 1.2, 2.4);
        y += h;
      }
      const sp = cyl(0.4, 4.5, 40, 8, m);
      sp.position.set(0, y + 20, -6);
      g.add(sp);
      for (const [x, z, ry] of [[0, 5.15, 0], [0, -17.15, Math.PI], [11.15, -6, Math.PI / 2], [-11.15, -6, -Math.PI / 2]]) {
        b.add(std(0xf2ecd8, { emissive: 0x6a5a30, emissiveIntensity: 0.3 }), new THREE.CylinderGeometry(3, 3, 0.3, 24), x, 120, z, Math.PI / 2, ry, 0);
      }
      b.build(g);
      break;
    }
    case 'byzantine': { // chiesa ortodossa a croce greca con cupole (Sofia, Belgrado, Kiev)
      const m = std(P.color || 0xf0ece2, { roughness: 0.8 });
      const domeM = std(P.dome || 0x6f9a7c, { roughness: 0.35, metalness: P.gold ? 0.95 : 0.4 });
      const mainM = P.mainDome ? std(P.mainDome, { roughness: 0.3, metalness: 0.95 }) : domeM;
      const gold = std(0xe2b84a, { metalness: 0.95, roughness: 0.25 });
      const dark = std(0x2a2c30, { roughness: 0.5 });
      const b = new Batch();
      box(g, 64, 24, 30, 0, 12, -6, m, true);
      box(g, 30, 24, 64, 0, 12, -6, m, true);
      gable(g, 30, 7, 64, 0, 24, -6, m);
      gable(g, 30, 7, 64, 0, 24, -6, m, Math.PI / 2);
      const drum = cyl(11, 11, 12, 24, m);
      drum.position.set(0, 34, -6);
      g.add(drum);
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        b.add(dark, new THREE.BoxGeometry(1.2, 4.4, 0.3), Math.sin(a) * 11.05, 34, -6 + Math.cos(a) * 11.05, 0, a, 0);
      }
      const dome = new THREE.Mesh(P.onion ? onionGeo(11, 22) : new THREE.SphereGeometry(11.5, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), mainM);
      dome.position.set(0, 40, -6);
      g.add(dome);
      const topY = 40 + (P.onion ? 22 : 11.5);
      b.add(gold, new THREE.BoxGeometry(0.4, 4, 0.4), 0, topY + 2, -6);
      b.add(gold, new THREE.BoxGeometry(2.2, 0.4, 0.4), 0, topY + 2.8, -6);
      for (const [x, z] of [[-15, -21], [15, -21], [-15, 9], [15, 9]]) {
        b.add(m, new THREE.CylinderGeometry(4.5, 4.5, 6, 18), x, 27, z);
        if (P.onion) b.add(domeM, onionGeo(4.4, 9), x, 30, z);
        else b.add(domeM, new THREE.SphereGeometry(4.7, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), x, 30, z);
        const ty = 30 + (P.onion ? 9 : 4.7);
        b.add(gold, new THREE.BoxGeometry(0.25, 2.4, 0.25), x, ty + 1.2, z);
        b.add(gold, new THREE.BoxGeometry(1.3, 0.25, 0.25), x, ty + 1.7, z);
      }
      if (!front) b.add(dark, new THREE.BoxGeometry(5, 9, 0.4), 0, 4.5, 26.1);
      if (!front) b.add(m, new THREE.TorusGeometry(3, 0.5, 6, 14, Math.PI), 0, 9, 26.2);
      if (!front) for (const s of [-1, 1]) for (let i = 0; i < 3; i++) b.add(dark, new THREE.BoxGeometry(1.4, 5, 0.3), s * (20 + i * 5), 12, 9.1);
      if (P.tower) {
        box(g, 10, 46, 10, 40, 23, 18, m, true);
        if (!front) b.add(dark, new THREE.BoxGeometry(2.6, 6, 0.3), 40, 38, 23.1);
        b.add(domeM, onionGeo(5, 10), 40, 46, 18);
        b.add(gold, new THREE.BoxGeometry(0.3, 2.6, 0.3), 40, 57.3, 18);
      }
      b.build(g);
      break;
    }
    case 'stpeter': { // Basilica di San Pietro con la cupola di Michelangelo, il colonnato del Bernini e l'obelisco
      const trav = std(0xe6dcc6, { roughness: 0.85 });
      const lead = std(0x8b9a9a, { roughness: 0.5, metalness: 0.35 });
      const dark = std(0x2a2b2f, { roughness: 0.5 });
      const b = new Batch();
      box(g, 80, 38, 52, 0, 19, -58, trav, true);
      box(g, 96, 40, 8, 0, 20, -28, trav, true);
      box(g, 96, 6, 8, 0, 43, -28, trav);
      if (!front) for (let i = 0; i < 13; i++) figure(b, trav, -36 + i * 6, 46, -26, 4);
      if (!front) for (let i = 0; i < 8; i++) b.add(trav, new THREE.CylinderGeometry(1.5, 1.6, 32, 14), -31.5 + i * 9, 16, -23.4);
      box(g, 98, 3, 9.6, 0, 33.5, -27.6, trav);
      gable(g, 28, 5, 1.4, 0, 35, -23.4, trav);
      if (!front) for (const x of [-22.5, -13.5, 0, 13.5, 22.5]) b.add(dark, new THREE.BoxGeometry(x ? 3.6 : 4.4, x ? 8 : 10, 0.3), x, x ? 4 : 5, -23.8);
      if (!front) for (let r = 0; r < 2; r++) for (const x of [-36, -27, -18, 18, 27, 36]) b.add(dark, new THREE.BoxGeometry(2.6, 4, 0.3), x, 15 + r * 11, -23.8);
      const drum = cyl(18, 18, 14, 32, trav);
      drum.position.set(0, 45, -62);
      g.add(drum);
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        for (const da of [-0.05, 0.05]) b.add(trav, new THREE.CylinderGeometry(0.55, 0.6, 12, 8), Math.sin(a + da) * 18.7, 45, -62 + Math.cos(a + da) * 18.7);
        b.add(dark, new THREE.BoxGeometry(1.8, 5, 0.3), Math.sin(a + Math.PI / 16) * 18.05, 45, -62 + Math.cos(a + Math.PI / 16) * 18.05, 0, a + Math.PI / 16, 0);
      }
      const dome = new THREE.Mesh(new THREE.SphereGeometry(18.5, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), lead);
      dome.scale.y = 1.25;
      dome.position.set(0, 52, -62);
      g.add(dome);
      ribs(b, trav, 16, 18.6, 0, 52, -62, 1.25, 0.35);
      const lan = cyl(3, 3.4, 8, 16, trav);
      lan.position.set(0, 79, -62);
      const lc = new THREE.Mesh(new THREE.ConeGeometry(3.2, 5, 16), lead);
      lc.position.set(0, 85.5, -62);
      g.add(lan, lc);
      b.add(std(0xd9b24a, { metalness: 0.95, roughness: 0.25 }), new THREE.SphereGeometry(0.9, 12, 8), 0, 88.6, -62);
      b.add(std(0xd9b24a, { metalness: 0.95, roughness: 0.25 }), new THREE.BoxGeometry(0.3, 3, 0.3), 0, 90.9, -62);
      for (const x of [-30, 30]) {
        b.add(trav, new THREE.CylinderGeometry(6, 6, 6, 16), x, 41, -50);
        b.add(lead, new THREE.SphereGeometry(6.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), x, 44, -50);
      }
      // Colonnato del Bernini: due bracci ellittici attorno alla piazza
      const cz = 6, a0 = 56, b0 = 40;
      for (const [t0, t1] of [[(125 * Math.PI) / 180, (235 * Math.PI) / 180], [(-55 * Math.PI) / 180, (55 * Math.PI) / 180]]) {
        const n = 22;
        for (let i = 0; i <= n; i++) {
          const t = t0 + ((t1 - t0) * i) / n;
          for (const k of [0.96, 1.04]) {
            const x = a0 * k * Math.cos(t), z = cz + b0 * k * Math.sin(t);
            b.add(trav, new THREE.CylinderGeometry(0.75, 0.8, 12, 10), x, 6, z);
            ghost(g, 1.5, 12, 1.5, x, 6, z);
          }
          if (i < n) {
            const tm = t + (t1 - t0) / n / 2;
            const x = a0 * Math.cos(tm), z = cz + b0 * Math.sin(tm);
            const seg = Math.hypot(a0 * Math.sin(tm), b0 * Math.cos(tm)) * ((t1 - t0) / n);
            const ry = Math.atan2(-b0 * Math.cos(tm), -a0 * Math.sin(tm));
            b.add(trav, new THREE.BoxGeometry(seg + 0.2, 2.2, 6.4), x, 13.1, z, 0, ry, 0);
            b.add(lead, new THREE.BoxGeometry(seg + 0.2, 0.6, 6.6), x, 14.5, z, 0, ry, 0);
            if (i % 2 === 0) figure(b, trav, x, 14.8, z, 2.6);
          }
        }
      }
      const ob = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.6, 24, 4), std(0xc9b79a, { roughness: 0.8 }));
      ob.rotation.y = Math.PI / 4;
      ob.position.set(0, 16, cz);
      const obBase = solid(new THREE.Mesh(new THREE.BoxGeometry(5, 4, 5), trav));
      obBase.position.set(0, 2, cz);
      g.add(ob, obBase);
      b.add(std(0xd9b24a, { metalness: 0.95, roughness: 0.25 }), new THREE.BoxGeometry(0.25, 2, 0.25), 0, 29, cz);
      const water = new THREE.MeshStandardMaterial({ color: 0x3f7fa3, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.85 });
      for (const x of [-22, 22]) {
        const bs = solid(cyl(4, 4.2, 1.2, 20, trav));
        bs.position.set(x, 0.6, cz);
        g.add(bs);
        b.add(water, new THREE.CircleGeometry(3.7, 20), x, 1.22, cz, -Math.PI / 2, 0, 0);
        b.add(trav, new THREE.CylinderGeometry(0.6, 0.9, 3, 12), x, 2.4, cz);
        b.add(trav, new THREE.CylinderGeometry(2, 1.4, 0.8, 16), x, 4.2, cz);
      }
      b.build(g);
      break;
    }
    default: {
      const ob = solid(new THREE.Mesh(new THREE.CylinderGeometry(1.8, 5, 50, 4), stone));
      ob.position.y = 25;
      g.add(ob);
    }
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

/** Sfondo naturale oltre il confine (nessuna collisione: non è raggiungibile). */
function buildScenery(style, edge) {
  const g = new THREE.Group();
  const z = -edge - 420;
  switch (style.scenery) {
    case 'volcano': {
      const m = new THREE.Mesh(new THREE.ConeGeometry(320, 190, 48, 6, true), std(0x5d5a52, { flatShading: true }));
      m.position.set(-120, 80, z - 200);
      const top = new THREE.Mesh(new THREE.ConeGeometry(130, 60, 32, 1, true), std(0x4a4842, { flatShading: true }));
      top.position.set(-120, 190, z - 200);
      g.add(m, top);
      break;
    }
    case 'sugarloaf': {
      const hill = new THREE.Mesh(new THREE.ConeGeometry(240, 260, 40, 4), std(0x3f6b3a, { flatShading: true }));
      hill.position.set(160, 110, z - 160);
      const sugar = new THREE.Mesh(new THREE.SphereGeometry(80, 24, 16), std(0x4d6b44, { flatShading: true }));
      sugar.scale.set(0.7, 1.5, 0.7);
      sugar.position.set(-260, 60, z - 40);
      g.add(hill, sugar);
      break;
    }
    case 'skyline': {
      for (let i = 0; i < 14; i++) {
        const hgt = 90 + ((i * 53) % 150);
        const t = new THREE.Mesh(new THREE.BoxGeometry(34, hgt, 34), std(0x7d8086, { roughness: 0.6, metalness: 0.2 }));
        t.position.set(-420 + i * 64, hgt / 2, z - 40 - ((i * 37) % 90));
        g.add(t);
      }
      break;
    }
    case 'alps': {
      const rock = std(0x6a6f79, { flatShading: true, roughness: 1 });
      const snow = std(0xf4f6f8, { flatShading: true, roughness: 0.9 });
      for (let i = 0; i < 9; i++) {
        const r = 170 + ((i * 47) % 90), h = 230 + ((i * 71) % 160);
        const x = -640 + i * 160, zz = z - 120 - ((i * 53) % 140);
        const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 9, 1), rock);
        m.position.set(x, h / 2 - 20, zz);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.37, h * 0.36, 9, 1), snow);
        cap.position.set(x, h - 20 - h * 0.18 + 0.4, zz);
        g.add(m, cap);
      }
      break;
    }
    case 'hills': {
      for (let i = 0; i < 6; i++) {
        const hill = new THREE.Mesh(new THREE.ConeGeometry(180 + i * 22, 130 + (i % 2) * 50, 24, 3), std(0x7d7350, { flatShading: true }));
        hill.position.set(-420 + i * 170, 50, z - 140);
        g.add(hill);
      }
      break;
    }
    default: break;
  }
  if (style.sea) {
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(3400, 900), new THREE.MeshStandardMaterial({ color: 0x24506e, roughness: 0.15, metalness: 0.2 }));
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(0, -0.6, edge + 520);
    g.add(sea);
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  return g;
}

/**
 * @param {string} cityId
 * @param {{ x: number, z: number, half: number, edge: number }} plaza  centro e metà lato della piazza; confine giocabile
 * @returns {{ group: THREE.Group, style: object, colliders: Array<{x:number,y:number,z:number,hx:number,hy:number,hz:number}>, solids: THREE.Mesh[] }}
 */
export function buildLandmark(cityId, plaza) {
  const style = CITY_STYLE[cityId] || CITY_STYLE.newyork;
  const group = new THREE.Group();
  rich = true;
  const monument = skinMonument(buildMonument(style, !!BASILICAS[cityId]));
  rich = false;
  const extra = monumentDetail(style, cityId);
  if (extra) {
    monument.add(extra.group);
    for (const s of extra.solids) ghost(monument, ...s);
  }
  monument.position.set(plaza.x, 0.05, plaza.z);
  group.add(monument, buildScenery(style, plaza.edge));
  group.updateMatrixWorld(true);
  // Collisioni: un box statico per ogni parte principale del monumento (AABB in coordinate mondo)
  const colliders = [];
  const solids = [];
  const box = new THREE.Box3();
  const c = new THREE.Vector3(), s = new THREE.Vector3();
  monument.traverse((o) => {
    if (!o.isMesh || !o.userData.solid) return;
    box.setFromObject(o, true); // precisa: usa i vertici reali (piramidi e montanti ruotati non "gonfiano" il box)
    box.getCenter(c);
    box.getSize(s);
    colliders.push({ x: c.x, y: c.y, z: c.z, hx: s.x / 2, hy: s.y / 2, hz: s.z / 2 });
    solids.push(o);
  });
  mergeParts(monument, solids);
  return { group, style, colliders, solids };
}

/** Una mesh sola per materiale: le parti solide restano in scena invisibili (servono alla telecamera), le altre si tolgono. */
function mergeParts(root, solids) {
  const B = new PbrBatch(), back = root.matrixWorld.clone().invert(), M = new THREE.Matrix4(), gone = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || !o.visible || o.userData.ghost || Array.isArray(o.material)) return;
    const g = o.geometry.clone();
    B.add(o.material, g.applyMatrix4(M.multiplyMatrices(back, o.matrixWorld)), 0, 0, 0, 0, 0, 0, { uv: 'keep' });
    gone.push(o);
  });
  for (const o of gone) { if (solids.includes(o)) o.visible = false; else { o.removeFromParent(); o.geometry.dispose(); } }
  B.build(root);
}

/**
 * Copia in miniatura del monumento della città (centro delle rotonde): stesse forme e materiali, un'unica mesh per
 * materiale, nessuna collisione propria. Scalata per stare in maxW × maxW di pianta e maxH di altezza, base a y = 0.
 */
export function buildMonumentModel(cityId, maxW = 8, maxH = 10) {
  const style = CITY_STYLE[cityId] || CITY_STYLE.newyork;
  const src = buildMonument(style);
  src.updateMatrixWorld(true);
  const b = new Batch();
  src.traverse((o) => {
    if (!o.isMesh || !o.visible || o.userData.ghost) return;
    b.addMatrix(o.material, o.geometry, o.matrixWorld);
  });
  const g = b.build(new THREE.Group());
  const bb = new THREE.Box3().setFromObject(g);
  const size = bb.getSize(new THREE.Vector3());
  const k = Math.min(maxW / Math.max(size.x, size.z, 0.01), maxH / Math.max(size.y, 0.01));
  g.scale.setScalar(k);
  g.position.set(-((bb.min.x + bb.max.x) / 2) * k, -bb.min.y * k, -((bb.min.z + bb.max.z) / 2) * k);
  const out = new THREE.Group();
  out.add(g);
  out.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  out.userData.height = size.y * k;
  return out;
}
