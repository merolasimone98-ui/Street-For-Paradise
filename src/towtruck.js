// Soccorso stradale: carro attrezzi chiamato dal telefono (contatto «Carro attrezzi» o app Garage).
// Dialogo con l'operatore (scelta del veicolo, preventivo, pagamento dell'uscita), mezzo con pianale basculante
// che arriva seguendo le strade (corsia di destra, come il taxi), operatore che scende e manovra le leve, pianale
// che si inclina e scorre fino a terra, verricello che tira il veicolo sul pianale, rientro e partenza verso
// l'officina. Il veicolo finisce nel deposito dell'officina (state.impound, reason 'tow') e si ritira riparato
// pagando all'accettazione. I veicoli a noleggio tornano all'autonoleggio (danni addebitati); quelli rubati
// non si rimorchiano. Corpo cinematico del carro (cabina, telaio e pianale che segue l'inclinazione) e veicolo
// caricato con il proprio corpo cinematico nella stessa posizione della mesh.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { makePerson, HumanAnimator, randomLook } from './characters.js';
import { snapRoad, roadRoute, samplePath } from './taxi.js';
import { SERVICE_PRICES } from './items.js';
import { kindIcon } from './vehicle.js';
import { formatMoney } from './birthdata.js';
import { GROUPS } from './playerstate.js';
import { audio } from './audio.js';
import { tr } from './i18n.js';
import { disposeObject3D } from './ui.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CRUISE = 11; // m/s in rettilineo
const CORNER = 4.5; // m/s in curva
const WHEEL_R = 0.48;
const WHEELBASE = 4.1; // dall'asse anteriore al centro del tandem posteriore
const BED_LEN = 5.6;
const BED_TILT = 0.259; // ~15°: inclinato, il pianale passa sopra le ruote posteriori
const BED_GROUND = 0.06; // altezza della coda del pianale appoggiata a terra
const PIVOT = { y: 1.01, z: -3.85 }; // fine del telaio: perno del pianale (riferimento del carro)
const PIVOT_L = { y: -0.14, z: 0.25 }; // lo stesso punto nel riferimento del pianale (coda = origine, piano a y 0)
const TILT_SPLIT = 0.35; // prima parte: il pianale si inclina sul perno; poi scorre all'indietro fino a terra
const TILT_TIME = 4.2;
const PULL_SPEED = 1.1;
const CLIMB_SPEED = 0.7;
const WINCH_STOP = 0.55; // spazio occupato dal verricello in testa al pianale
const STOP_AHEAD = 9.5; // il carro si ferma oltre il veicolo e lo carica da dietro
const SEAT_TOP = 1.55;
const SEAT = { x: -0.5, z: 2.45 };
const DOOR = { x: -1.5, z: 2.55 };
const LEVERS = { x: -1.62, z: -0.95 };
const WALK = 1.35;
const STEPS = ['In arrivo', 'Sul posto', 'Caricamento', 'Verso l\'officina'];

// Corsa del pianale: quanto scorre all'indietro, già inclinato, perché la coda tocchi terra
const SLIDE_MAX = (() => {
  const ca = Math.cos(BED_TILT), sa = Math.sin(BED_TILT);
  const y = PIVOT.y - (PIVOT_L.y * ca + PIVOT_L.z * sa);
  return (y - BED_GROUND) / sa;
})();

/** Posa del pianale per u ∈ [0, 1] (0 = sul telaio, 1 = coda a terra): coda (y, z) nel riferimento del carro e angolo. */
function bedPose(u, out) {
  const a = BED_TILT * Math.min(1, u / TILT_SPLIT);
  const ca = Math.cos(a), sa = Math.sin(a);
  out.a = a;
  out.y = PIVOT.y - (PIVOT_L.y * ca + PIVOT_L.z * sa);
  out.z = PIVOT.z - (-PIVOT_L.y * sa + PIVOT_L.z * ca);
  if (u > TILT_SPLIT) {
    const d = (SLIDE_MAX * (u - TILT_SPLIT)) / (1 - TILT_SPLIT);
    out.y -= sa * d;
    out.z -= ca * d;
  }
  return out;
}

/* ---------- Texture procedurali (insegne, lamiera mandorlata, strisce di pericolo) ---------- */
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function liveryTexture() {
  return canvasTex(512, 192, (g, w, h) => {
    g.fillStyle = '#f5a800'; g.fillRect(0, 0, w, h);
    // Fascia a spina di pesce nera e gialla in basso
    for (let i = -2; i < 22; i++) {
      g.fillStyle = i % 2 ? '#141414' : '#f5a800';
      g.beginPath(); g.moveTo(i * 28, h); g.lineTo(i * 28 + 28, h); g.lineTo(i * 28 + 52, h - 40); g.lineTo(i * 28 + 24, h - 40); g.closePath(); g.fill();
    }
    g.fillStyle = '#141414';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '800 54px Oswald, Impact, sans-serif';
    g.fillText(tr('SOCCORSO STRADALE'), w / 2, 52, w - 24);
    g.font = '600 32px Oswald, Impact, sans-serif';
    g.fillText(tr('Paradise · 24 ore su 24'), w / 2, 104, w - 24);
  });
}

function roofSignTexture() {
  return canvasTex(256, 48, (g, w, h) => {
    g.fillStyle = '#fff6d6'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#c62828';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '800 30px Oswald, Impact, sans-serif';
    g.fillText(tr('SOCCORSO'), w / 2, h / 2 + 1, w - 12);
  });
}

function treadTexture() {
  const t = canvasTex(128, 128, (g) => {
    g.fillStyle = '#9aa0a7'; g.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        g.save();
        g.translate(x * 16 + 8, y * 16 + 8);
        g.rotate((x + y) % 2 ? Math.PI / 4 : -Math.PI / 4);
        g.fillStyle = '#c6cbd1'; g.fillRect(-6, -1.6, 12, 3.2);
        g.fillStyle = '#737980'; g.fillRect(-6, 1.2, 12, 1);
        g.restore();
      }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(4, 10);
  return t;
}

function stripeTexture() {
  const t = canvasTex(128, 32, (g) => {
    g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, 128, 32);
    g.fillStyle = '#d32020';
    for (let i = -2; i < 10; i++) {
      g.beginPath(); g.moveTo(i * 16, 32); g.lineTo(i * 16 + 8, 32); g.lineTo(i * 16 + 40, 0); g.lineTo(i * 16 + 32, 0); g.closePath(); g.fill();
    }
  });
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/* ---------- Modello del carro attrezzi (cabina avanzata, telaio, pianale basculante, verricello) ---------- */
function buildTruck() {
  const root = new THREE.Group();
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1, ...o });
  const M = {
    paint: new THREE.MeshPhysicalMaterial({ color: 0xf5a800, roughness: 0.36, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 }),
    black: std(0x17191c, { roughness: 0.72 }),
    trim: std(0x24272c, { roughness: 0.55, metalness: 0.3 }),
    inner: std(0x2d3036, { roughness: 0.8 }),
    chrome: std(0xd0d4da, { metalness: 1, roughness: 0.18 }),
    alu: std(0xb5bbc2, { metalness: 0.85, roughness: 0.35 }),
    frame: std(0x202328, { metalness: 0.5, roughness: 0.55 }),
    tire: std(0x161616, { roughness: 0.88 }),
    rim: std(0xc3c7cd, { metalness: 0.85, roughness: 0.3 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x24303a, roughness: 0.04, metalness: 0, ior: 1.5, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false }),
    head: std(0xf4f6ff, { emissive: 0xfff3d6, emissiveIntensity: 0.05, roughness: 0.2 }),
    tail: std(0x7a0d0d, { emissive: 0xff1a1a, emissiveIntensity: 0.15, roughness: 0.3 }),
    beaconA: std(0xffa000, { emissive: 0xff8c00, emissiveIntensity: 0.2, roughness: 0.25, transparent: true, opacity: 0.92 }),
    beaconB: std(0xffa000, { emissive: 0xff8c00, emissiveIntensity: 0.2, roughness: 0.25, transparent: true, opacity: 0.92 }),
    livery: new THREE.MeshStandardMaterial({ map: liveryTexture(), roughness: 0.4, metalness: 0.1 }),
    roofSign: new THREE.MeshStandardMaterial({ map: roofSignTexture(), emissive: 0xffffff, emissiveIntensity: 0.25, roughness: 0.4 }),
    tread: new THREE.MeshStandardMaterial({ map: treadTexture(), metalness: 0.75, roughness: 0.42 }),
    stripes: new THREE.MeshStandardMaterial({ map: stripeTexture(), roughness: 0.5 }),
    piston: std(0x9fa6ad, { metalness: 0.95, roughness: 0.15 }),
  };
  M.stripes.map.repeat.set(4, 1);
  const box = (parent, w, h, d, mat, x, y, z, rx = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.rotation.x = rx;
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // Cabina avanzata (fronte piatto): parte bassa con la plancia scura in cima (vista dai finestrini)
  box(root, 2.3, 0.97, 2.07, [M.paint, M.paint, M.inner, M.black, M.paint, M.paint], 0, 1.435, 2.585);
  box(root, 2.26, 0.1, 1.87, M.paint, 0, 2.83, 2.515); // tetto
  box(root, 2.26, 0.86, 0.06, M.paint, 0, 2.35, 1.58); // parete posteriore
  for (const sx of [-1, 1]) {
    box(root, 0.07, 0.9, 0.07, M.paint, sx * 1.1, 2.35, 3.51, -0.206); // montanti del parabrezza
    box(root, 0.05, 0.86, 0.1, M.paint, sx * 1.12, 2.35, 1.74); // montante della portiera
    // Porta con la livrea del soccorso stradale
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.56), M.livery);
    door.position.set(sx * 1.153, 1.47, 2.62);
    door.rotation.y = sx * Math.PI / 2;
    root.add(door);
    // Gradini, specchi retrovisori
    box(root, 0.26, 0.05, 0.5, M.black, sx * 1.1, 0.66, 2.62);
    box(root, 0.05, 0.05, 0.3, M.black, sx * 1.27, 2.36, 3.32);
    box(root, 0.06, 0.34, 0.2, M.black, sx * 1.42, 2.3, 3.36);
    // Fari, indicatori di direzione
    box(root, 0.36, 0.18, 0.05, M.head, sx * 0.82, 1.15, 3.635);
    box(root, 0.12, 0.1, 0.05, M.beaconA, sx * 1.06, 1.15, 3.635);
  }
  // Finestrini laterali (trapezio che segue il parabrezza)
  const winGeo = new THREE.BufferGeometry();
  const wz0 = 1.8, wz1 = 3.58, wz2 = 3.42, y0 = 1.93, y1 = 2.76;
  winGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, y0, wz0, 0, y0, wz1, 0, y1, wz2, 0, y0, wz0, 0, y1, wz2, 0, y1, wz0], 3));
  winGeo.computeVertexNormals();
  for (const sx of [-1, 1]) {
    const w = new THREE.Mesh(winGeo, M.glass);
    w.position.x = sx * 1.152;
    root.add(w);
  }
  const shield = new THREE.Mesh(new THREE.PlaneGeometry(2.14, 0.88), M.glass);
  shield.position.set(0, 2.35, 3.515);
  shield.rotation.x = -0.206;
  root.add(shield);
  // Calandra con listelli cromati, paraurti, targa
  box(root, 1.5, 0.42, 0.05, M.black, 0, 1.36, 3.632);
  for (let i = 0; i < 4; i++) box(root, 1.44, 0.035, 0.03, M.chrome, 0, 1.22 + i * 0.09, 3.66);
  box(root, 2.36, 0.3, 0.22, M.black, 0, 0.78, 3.62);
  box(root, 0.52, 0.12, 0.02, std(0xf2f2f2, { roughness: 0.4 }), 0, 0.8, 3.735);
  // Barra dei lampeggianti e insegna sul tetto
  box(root, 1.5, 0.08, 0.26, M.black, 0, 2.92, 3.15);
  const domes = [];
  for (const sx of [-1, 1]) {
    const d = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.14, 16), sx < 0 ? M.beaconA : M.beaconB);
    d.position.set(sx * 0.56, 3.03, 3.15);
    root.add(d);
    domes.push(d);
  }
  const sign = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.16, 0.05), [M.black, M.black, M.black, M.black, M.roofSign, M.black]);
  sign.position.set(0, 3.04, 3.3);
  root.add(sign);
  // Interno: plancia, volante, schienali
  box(root, 2.1, 0.12, 0.34, M.inner, 0, 1.97, 3.36);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.025, 8, 24), M.black);
  wheel.position.set(SEAT.x, 2.12, 3.08);
  wheel.rotation.x = -1.0;
  root.add(wheel);
  for (const sx of [-1, 1]) box(root, 0.52, 0.62, 0.1, M.inner, sx * 0.5, 2.05, 2.12);

  // Telaio: longheroni, serbatoio, cassetta attrezzi, parafanghi, barra paraincastro e fanali
  for (const sx of [-1, 1]) box(root, 0.12, 0.3, 7.4, M.frame, sx * 0.45, 0.77, -0.15);
  box(root, 0.55, 0.45, 0.9, M.alu, -0.86, 0.66, 0.45);
  box(root, 0.5, 0.5, 1.0, M.black, 0.9, 0.7, 0.45);
  for (const sx of [-1, 1]) box(root, 0.4, 0.03, 2.4, M.black, sx * 1.02, 0.985, -1.75);
  box(root, 2.0, 0.12, 0.1, M.stripes, 0, 0.55, -3.9);
  for (const sx of [-1, 1]) box(root, 0.3, 0.14, 0.05, M.tail, sx * 0.82, 0.72, -3.9);
  // Postazione delle leve (lato sinistro)
  box(root, 0.08, 0.36, 0.5, M.black, -1.2, 1.0, -0.95);
  for (let i = 0; i < 3; i++) {
    const lv = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.28, 6), M.chrome);
    lv.position.set(-1.3, 1.05, -1.1 + i * 0.15);
    lv.rotation.z = Math.PI / 2 - 0.3;
    root.add(lv);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), M.black);
    knob.position.set(-1.43, 1.1, -1.1 + i * 0.15);
    root.add(knob);
  }

  // Ruote: anteriori sterzanti, tandem posteriore con gemellate
  const tireGeo = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.3, 22);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(WHEEL_R * 0.58, WHEEL_R * 0.58, 0.31, 14);
  rimGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.33, 8);
  hubGeo.rotateZ(Math.PI / 2);
  const spins = [], steers = [];
  const wheelAt = (x, z, dual, front) => {
    const holder = new THREE.Group();
    holder.position.set(x, WHEEL_R, z);
    const spin = new THREE.Group();
    holder.add(spin);
    const offs = dual ? [-0.15, 0.15] : [0];
    for (const o of offs) {
      const t = new THREE.Mesh(tireGeo, M.tire); t.position.x = o; t.castShadow = true; spin.add(t);
      const r = new THREE.Mesh(rimGeo, M.rim); r.position.x = o; spin.add(r);
    }
    const hub = new THREE.Mesh(hubGeo, M.chrome); spin.add(hub);
    root.add(holder);
    spins.push(spin);
    if (front) steers.push(holder);
  };
  for (const sx of [-1, 1]) {
    wheelAt(sx * 1.0, 2.35, false, true);
    wheelAt(sx * 1.0, -1.15, true, false);
    wheelAt(sx * 1.0, -2.35, true, false);
  }

  // Pianale basculante: origine alla coda, piano di carico a y 0, si allunga verso +z (testa sotto la cabina)
  const bed = new THREE.Group();
  root.add(bed);
  box(bed, 2.4, 0.12, BED_LEN, [M.paint, M.paint, M.tread, M.frame, M.paint, M.stripes], 0, -0.06, BED_LEN / 2);
  for (const sx of [-1, 1]) {
    box(bed, 0.06, 0.08, BED_LEN, M.alu, sx * 1.17, 0.04, BED_LEN / 2);
    box(bed, 0.1, 1.0, 0.1, M.paint, sx * 1.05, 0.5, BED_LEN - 0.08); // montanti della testata
  }
  box(bed, 2.2, 0.1, 0.1, M.paint, 0, 1.0, BED_LEN - 0.08);
  box(bed, 2.2, 0.08, 0.08, M.paint, 0, 0.55, BED_LEN - 0.08);
  for (const sx of [-1, 1]) {
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 12), sx < 0 ? M.beaconB : M.beaconA);
    lamp.position.set(sx * 0.9, 1.1, BED_LEN - 0.08);
    bed.add(lamp);
  }
  // Verricello: carter e tamburo con il cavo avvolto
  box(bed, 0.9, 0.3, 0.32, M.black, 0, 0.17, BED_LEN - 0.38);
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.62, 16), M.frame);
  drum.rotation.z = Math.PI / 2;
  drum.position.set(0, 0.22, BED_LEN - 0.62);
  bed.add(drum);
  // Pistone idraulico (dal telaio al pianale)
  const barrelGeo = new THREE.CylinderGeometry(0.07, 0.07, 1, 12);
  barrelGeo.translate(0, 0.5, 0);
  const rodGeo = new THREE.CylinderGeometry(0.035, 0.035, 1, 10);
  rodGeo.translate(0, 0.5, 0);
  const barrel = new THREE.Mesh(barrelGeo, M.frame);
  const rod = new THREE.Mesh(rodGeo, M.piston);
  root.add(barrel, rod);
  return { root, bed, spins, steers, drum, barrel, rod, domes, M };
}

export class TowService {
  constructor(game) {
    this.game = game;
    this.job = null; // intervento in corso
    this.truck = null; // modello e corpo del carro attrezzi
    this.pick = null; // uid del veicolo scelto al telefono (preventivo)
    this.payMethod = 'cash';
    this.msg = '';
    this.last = null; // ultimo intervento concluso (per il telefono)
    this.lastUid = null; // veicolo dell'ultimo messaggio (si cancella quando lo ritiri in officina)
    this.phoneT = 0;
    this.bedP = { y: 0, z: 0, a: 0 };
    this._m = new THREE.Matrix4();
    this._m2 = new THREE.Matrix4();
    this._p = new THREE.Vector3();
    this._p2 = new THREE.Vector3();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._s = new THREE.Vector3(1, 1, 1);
    this._up = new THREE.Vector3(0, 1, 0);
    this.cableGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 6);
    this.cableGeo.translate(0, 0.5, 0);
    this.cableMat = new THREE.MeshStandardMaterial({ color: 0x3b3f45, metalness: 0.8, roughness: 0.4 });
    this.cable = new THREE.Mesh(this.cableGeo, this.cableMat);
    this.cable.visible = false;
    game.scene.add(this.cable);
  }

  /* ---------- Telefono: operatore, scelta del veicolo, preventivo, stato dell'intervento ---------- */
  /** Contatto «Carro attrezzi»: squillo e schermata dell'operatore. */
  call(tab) {
    if (!tab.phoneOpen) tab.openPhone();
    this.pick = null;
    this.msg = '';
    tab.phoneGo('tow');
    audio.phoneRing();
    setTimeout(() => audio.voice(false, 9), 900);
  }

  candidates() {
    return this.game.vehicles.list.filter((v) => (v.owner === 'player' || v.owner === 'stolen') && !v.inGarage && v.active && !v.towed);
  }

  findVehicle(uid) {
    return this.game.vehicles.list.find((v) => v.uid === uid) || null;
  }

  phoneHtml() {
    const g = this.game, st = g.state;
    const here = g.mapPosition();
    const op = (t, cls = '') => `<div class="ph-op ${cls}"><span>🎧</span><p>${t}</p></div>`;
    const header = `<div class="ph-card"><b>🚛 Soccorso stradale Paradise</b><small>Operativo 24 ore su 24 · uscita ${formatMoney(SERVICE_PRICES.towCall)}</small></div>`;
    const msg = this.msg ? `<p class="ph-tip warn">${esc(this.msg)}</p>` : '';
    const j = this.job;
    if (j) {
      const v = j.v;
      const idx = j.phase === 'arriving' ? 0 : j.phase === 'leaving' || j.phase === 'parked' ? 3 : j.phase === 'onsite' || j.phase === 'waitPlayer' || j.phase === 'out' ? 1 : 2;
      const steps = `<div class="tow-steps">${STEPS.map((s, i) => `<span class="${i < idx ? 'done' : i === idx ? 'on' : ''}">${esc(i === 3 && j.rental ? 'Verso l\'autonoleggio' : s)}</span>`).join('')}</div>`;
      let text;
      if (j.phase === 'arriving') {
        const eta = Math.max(5, Math.round((j.path.len - j.s) / (CRUISE * 0.8)));
        text = `«Il carro attrezzi è in viaggio verso ${esc(j.name)}: arrivo tra circa ${eta < 60 ? `${eta} s` : `${Math.round(eta / 60)} min`}.»`;
      } else if (j.phase === 'waitPlayer') text = '«Il carro attrezzi è arrivato: scenda dal veicolo, così l\'operatore lo può caricare.»';
      else if (j.phase === 'leaving' || j.phase === 'parked') text = j.rental ? `«${esc(j.name)} torna all'autonoleggio della stazione.»` : `«${esc(j.name)} viaggia verso l'officina: lo ritira all'accettazione pagando la riparazione (${formatMoney(j.cost || 0)}).»`;
      else text = `«L'operatore sta caricando ${esc(j.name)} sul pianale.»`;
      const tp = this.truck ? this.truck.body.position : null;
      const dist = tp ? Math.round(Math.hypot(tp.x - here.x, tp.z - here.z)) : 0;
      return `${header}${steps}${op(text)}${msg}
        <div class="ph-card"><b>${kindIcon(v ? v.kind : 'car')} ${esc(j.name)}</b><small>Carro attrezzi a ${dist} m da te · puntino arancione sulla minimappa</small></div>
        ${j.phase === 'arriving' ? `<button class="ph-btn alt" data-tb="tow" data-op="cancel">Annulla l'intervento${j.fee ? ` (rimborso ${formatMoney(j.fee)})` : ''}</button>` : ''}`;
    }
    if (this.pick) {
      const v = this.findVehicle(this.pick);
      if (!v || !this.candidates().includes(v)) { this.pick = null; return this.phoneHtml(); }
      const back = '<button class="ph-btn alt" data-tb="tow" data-op="back">Indietro</button>';
      if (v.owner === 'stolen') {
        return `${header}${op(`«Dai nostri archivi ${esc(v.name)} non risulta intestato a lei. Non possiamo rimorchiare un veicolo che non è suo.»`, 'warn')}${back}`;
      }
      const p = v.body.position;
      const dist = Math.round(Math.hypot(p.x - here.x, p.z - here.z));
      const where = g.driving === v ? 'con lei a bordo' : `a ${dist} m da lei`;
      const repair = g.repairCost(v);
      const fee = v.rental ? 0 : SERVICE_PRICES.towCall;
      const pay = `<div class="ph-pay"><button data-tb="tow" data-op="pay" data-m="cash" class="${this.payMethod === 'cash' ? 'on' : ''}">💶 Contanti</button><button data-tb="tow" data-op="pay" data-m="card" class="${this.payMethod === 'card' ? 'on' : ''}">💳 Carta</button></div>`;
      const lines = v.rental
        ? `<div class="cc-item"><span>Uscita del carro attrezzi</span><b>inclusa nel noleggio</b></div>
           <div class="cc-item"><span>Danni addebitati dall'autonoleggio</span><b>${formatMoney(g.railway.damageFee ? g.railway.damageFee(v) : 0)}</b></div>`
        : `<div class="cc-item"><span>Uscita del carro attrezzi (subito)</span><b>${formatMoney(fee)}</b></div>
           <div class="cc-item"><span>${g.insurance.kasko(v.uid) ? 'Riparazione con la Kasko (al ritiro)' : 'Riparazione in officina (al ritiro)'}</span><b>${formatMoney(repair)}</b></div>`;
      return `${header}${op(`«${esc(v.name)}, ${where}${v.broken ? ', in panne' : ''}. Le mandiamo subito un carro attrezzi: lo carichiamo e lo portiamo ${v.rental ? 'all\'autonoleggio della stazione' : 'in officina'}.»`)}
        <div class="ph-card"><b>${kindIcon(v.kind)} ${esc(v.name)}</b><small>Condizioni ${Math.round(v.health)}%${v.broken ? ' · in panne' : ''}</small>
        <div class="tow-quote">${lines}</div></div>${msg}
        ${fee ? pay : ''}
        <button class="ph-btn" data-tb="tow" data-op="confirm">${fee ? `Conferma · ${formatMoney(fee)}` : 'Conferma'}</button>${back}`;
    }
    const list = this.candidates();
    const rows = list.map((v) => {
      const p = v.body.position;
      const dist = Math.round(Math.hypot(p.x - here.x, p.z - here.z));
      // Un solo testo per riga (si traduce a pezzi separati da « · »)
      const sub = `${v.broken ? 'in panne' : `Condizioni ${Math.round(v.health)}%`} · a ${dist} m${v.rental ? ' · noleggio' : ''}${v.owner === 'stolen' ? ' · non intestato a te' : ''}`;
      return `<button class="ph-row" data-tb="tow" data-op="pick" data-uid="${esc(v.uid)}"><span class="ph-ri">${kindIcon(v.kind)}</span><span class="ph-rt"><b>${esc(v.name)}</b><small${v.broken ? ' class="warn"' : ''}>${sub}</small></span><em>›</em></button>`;
    }).join('');
    const last = this.last ? op(this.last) : '';
    return `${header}${op('«Soccorso stradale, buongiorno! Quale veicolo dobbiamo recuperare?»')}${last}${msg}
      <div class="ph-sec">I tuoi veicoli in città</div>
      <div class="ph-list">${rows || '<p class="ph-empty">Nessun veicolo da recuperare: i tuoi mezzi sono nel garage di casa o in altre città.</p>'}</div>
      <p class="ph-tip">Il carro attrezzi carica il veicolo e lo porta all'officina 🔧: lo ritiri riparato pagando all'accettazione.</p>`;
  }

  phoneAction(d) {
    this.msg = '';
    switch (d.op) {
      case 'pick': this.pick = d.uid; audio.click(); break;
      case 'back': this.pick = null; audio.click(); break;
      case 'pay': this.payMethod = d.m === 'card' ? 'card' : 'cash'; audio.click(); break;
      case 'confirm': this.confirm(); break;
      case 'cancel': this.cancel(); break;
      default: break;
    }
  }

  confirm() {
    const g = this.game, st = g.state;
    if (this.job) return;
    const v = this.findVehicle(this.pick);
    if (!v || !this.candidates().includes(v)) { this.pick = null; this.msg = 'Veicolo non trovato.'; return; }
    if (v.owner === 'stolen') return;
    const fee = v.rental ? 0 : SERVICE_PRICES.towCall;
    if (fee && !st.payWith(fee, this.payMethod)) {
      audio.error();
      this.msg = this.payMethod === 'card' ? 'Saldo del conto insufficiente (o nessuna carta di credito).' : 'Non hai abbastanza contanti per l\'uscita del carro attrezzi.';
      return;
    }
    if (fee) audio.cash();
    if (!this.start(v, fee)) {
      if (fee) { if (this.payMethod === 'card') st.bank.balance += fee; else st.cash += fee; }
      this.msg = 'Nessun carro attrezzi disponibile al momento: riprova tra poco.';
      return;
    }
    this.pick = null;
    g.tabMenu.refreshWallet && g.tabMenu.refreshWallet();
  }

  /* ---------- Intervento ---------- */
  start(v, fee) {
    const g = this.game;
    const p = v.body.position;
    const car = { x: p.x, z: p.z };
    // Partenza da una strada a ~170 m, fuori dall'inquadratura
    let from = null;
    for (let k = 0; k < 10 && !from; k++) {
      const ang = Math.random() * Math.PI * 2;
      const c = snapRoad({ x: car.x + Math.cos(ang) * 170, z: car.z + Math.sin(ang) * 170 });
      if (k > 6 || !g.traffic.inView(c.x, c.z)) from = c;
    }
    // Arrivo: oltre il veicolo nel senso di marcia (lo carica da dietro)
    const first = roadRoute(from, car);
    if (first.pts.length < 2) return false;
    const a = first.pts[first.pts.length - 2], b = first.pts[first.pts.length - 1];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const stop = { x: b.x + ((b.x - a.x) / l) * STOP_AHEAD, z: b.z + ((b.z - a.z) / l) * STOP_AHEAD };
    const path = roadRoute(from, stop);
    this.build();
    const wb = v.layout ? v.layout.wb * 2 : (v.spec.wheelBase || v.spec.len * 0.62);
    this.job = {
      v, uid: v.uid, name: v.name, fee, payMethod: this.payMethod, rental: !!v.rental, carAt: car,
      phase: 'arriving', path, s: 0, speed: 0, t: 0, u: 0, wb, len: v.spec.len,
      delivered: false, warned: false, cost: 0,
    };
    const q = samplePath(path, 0);
    this.h = q.h;
    const tb = this.truck.body;
    tb.position.set(q.x, 0, q.z);
    tb.quaternion.setFromEuler(0, q.h, 0);
    tb.previousPosition.copy(tb.position);
    tb.interpolatedPosition.copy(tb.position);
    tb.interpolatedQuaternion.copy(tb.quaternion);
    this.setBed(0);
    this.seatDriver();
    audio.phoneNotify();
    g.toast(`🚛 Soccorso stradale: «Il carro attrezzi è partito, arriva tra circa ${Math.max(1, Math.round(path.len / (CRUISE * 0.8) / 60))} min.»`, 3600);
    return true;
  }

  cancel() {
    const g = this.game, st = g.state, j = this.job;
    if (!j || j.phase !== 'arriving') return;
    if (j.fee) { if (j.payMethod === 'card') st.bank.balance += j.fee; else st.cash += j.fee; }
    audio.click();
    this.last = `«Intervento annullato${j.fee ? `: le abbiamo rimborsato ${formatMoney(j.fee)}` : ''}.»`;
    this.job = null;
    this.leaveEmpty();
  }

  /** Il carro riparte vuoto (intervento annullato) e sparisce quando è lontano e fuori vista. */
  leaveEmpty() {
    if (!this.truck) return;
    const tp = this.truck.body.position;
    const far = { x: tp.x + Math.sin(this.h) * 220, z: tp.z + Math.cos(this.h) * 220 };
    this.empty = { path: roadRoute({ x: tp.x, z: tp.z }, far), s: 0, speed: 0, t: 0 };
    this.seatDriver();
    this.cable.visible = false;
    audio.winch(0);
  }

  /** Veicolo ritirato in officina (game.redeemImpounded): via l'ultimo messaggio; se era ancora sul carro, il carro lo consegna adesso. */
  handOver(uid) {
    if (this.lastUid === uid) { this.last = null; this.lastUid = null; }
    const j = this.job;
    if (!j || j.uid !== uid || !j.delivered) return;
    this.finish();
  }

  /** Fine dell'intervento: il veicolo esce dalla scena (è nel deposito dell'officina o all'autonoleggio). */
  finish() {
    const g = this.game, j = this.job;
    if (!j) return;
    if (j.v && g.vehicles.list.includes(j.v)) g.vehicles.remove(j.v);
    this.job = null;
    this.cable.visible = false;
    audio.winch(0);
    this.clearTruck();
  }

  /** Il veicolo è assicurato sul pianale: entra nel deposito dell'officina (o torna all'autonoleggio). */
  deliver() {
    const g = this.game, st = g.state, j = this.job, v = j.v;
    j.delivered = true;
    if (v.rental) {
      const fee = g.railway.damageFee ? g.railway.damageFee(v) : 0;
      if (fee) st.cash -= fee;
      this.last = `«${esc(j.name)} è tornato all'autonoleggio${fee ? `: addebitati ${formatMoney(fee)} di danni` : ''}.»`;
      g.toast(`🚛 ${j.name} torna all'autonoleggio${fee ? ` · danni ${formatMoney(fee)}` : ''}.`, 3600);
    } else {
      j.cost = g.repairCost(v);
      g.insurance.claim(v.uid, v.name, j.cost);
      st.impound.push({
        uid: v.uid, model: v.model, name: v.name, color: v.color, tune: { ...(v.tune || {}) }, odo: Math.round(v.odo || 0),
        cost: j.cost, city: g.city.id, reason: 'tow',
      });
      this.last = `«${esc(j.name)} è nel deposito dell'officina: lo ritira all'accettazione pagando la riparazione (${formatMoney(j.cost)}).»`;
      this.lastUid = v.uid;
      g.toast(`🚛 ${j.name} è sul carro attrezzi: lo trovi all'officina (riparazione ${formatMoney(j.cost)}).`, 4200);
    }
    v.owner = 'tow'; // non è più tra i tuoi veicoli in città (né nel salvataggio): è nel deposito
    st.vehicles = g.vehicles.serializeOwned();
    st.stats.tows = (st.stats.tows || 0) + 1;
    g.autosaver.saveNow();
  }

  /* ---------- Modello e fisica del carro ---------- */
  build() {
    if (this.truck) this.clearTruck();
    const g = this.game;
    const t = buildTruck();
    g.scene.add(t.root);
    const body = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC });
    body.addShape(new CANNON.Box(new CANNON.Vec3(1.15, 0.97, 1.04)), new CANNON.Vec3(0, 1.92, 2.6)); // cabina
    body.addShape(new CANNON.Box(new CANNON.Vec3(1.2, 0.42, 3.75)), new CANNON.Vec3(0, 0.56, -0.1)); // telaio e ruote
    body.addShape(new CANNON.Box(new CANNON.Vec3(1.2, 0.07, BED_LEN / 2)), new CANNON.Vec3(0, 1.08, -1.3)); // pianale
    body.collisionFilterGroup = GROUPS.VEHICLE;
    body.collisionFilterMask = GROUPS.WORLD | GROUPS.PLAYER | GROUPS.NPC | GROUPS.VEHICLE;
    g.physics.addBody(body);
    t.body = body;
    // Operatore: seduto al volante, scende per manovrare le leve
    const look = randomLook(Math.random);
    const driver = makePerson({ ...look, shirt: 0xf08c00, pants: 0x23303f, sleeves: 'long' });
    driver.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    t.root.add(driver);
    t.driver = { mesh: driver, anim: new HumanAnimator(driver), hip: driver.userData.hipHeight || 0.92, mode: 'seat', walk: null };
    t.obstacle = { body, spec: { len: 7.6 } };
    t.roll = 0;
    t.steer = 0;
    t.time = 0;
    t.beepT = 0;
    t.root.visible = !g.interior;
    this.truck = t;
    this.empty = null;
  }

  clearTruck() {
    const t = this.truck;
    this.truck = null;
    this.empty = null;
    this.cable.visible = false;
    if (!t) return;
    this.game.physics.removeBody(t.body);
    this.game.scene.remove(t.root);
    disposeObject3D(t.root);
  }

  /** Pianale in posa u (0 = sul telaio, 1 = coda a terra): mesh e forma fisica. */
  setBed(u) {
    const t = this.truck;
    if (!t) return;
    const P = bedPose(u, this.bedP);
    t.bed.position.set(0, P.y, P.z);
    t.bed.rotation.set(-P.a, 0, 0);
    const ca = Math.cos(P.a), sa = Math.sin(P.a);
    const ly = -0.07, lz = BED_LEN / 2;
    t.body.shapeOffsets[2].set(0, P.y + ly * ca + lz * sa, P.z - ly * sa + lz * ca);
    t.body.shapeOrientations[2].setFromEuler(-P.a, 0, 0);
    t.body.updateBoundingRadius();
    t.body.aabbNeedsUpdate = true;
    // Pistone: dal telaio al sottopianale
    const ax = 0, ay = 0.92, az = -1.25;
    const by = P.y + (-0.14) * ca + 4.9 * sa, bz = P.z - (-0.14) * sa + 4.9 * ca;
    const dir = this._p.set(0, by - ay, bz - az);
    const len = dir.length();
    dir.normalize();
    t.barrel.position.set(ax, ay, az);
    t.barrel.quaternion.setFromUnitVectors(this._up, dir);
    t.barrel.scale.set(1, Math.min(1.1, len * 0.62), 1);
    t.rod.position.set(ax, ay, az);
    t.rod.quaternion.copy(t.barrel.quaternion);
    t.rod.scale.set(1, len, 1);
  }

  seatDriver() {
    const t = this.truck;
    if (!t) return;
    const d = t.driver;
    d.mode = 'seat';
    d.walk = null;
    d.mesh.position.set(SEAT.x, SEAT_TOP + 0.02 - d.hip, SEAT.z);
    d.mesh.rotation.set(0, 0, 0);
  }

  /** L'operatore cammina (nel riferimento del carro) fino a un punto; poi guarda verso `face`. */
  walkDriver(to, face) {
    const t = this.truck;
    if (!t) return;
    const d = t.driver;
    if (d.mode === 'seat') {
      audio.door();
      d.mesh.position.set(DOOR.x, 0, DOOR.z);
    }
    d.mode = 'walk';
    d.walk = { x: to.x, z: to.z, face };
  }

  driverDone() {
    const d = this.truck && this.truck.driver;
    return !d || d.mode !== 'walk';
  }

  /** Posa del veicolo sul pianale con l'asse di testa a zLead (riferimento del pianale): matrice locale. */
  carLocal(zLead, out) {
    const j = this.job, P = this.bedP;
    const sa = Math.sin(P.a), ca = Math.cos(P.a);
    const h = (z) => (z >= 0 ? 0 : (-P.y - z * sa) / ca); // piano di carico o terreno (dietro la coda)
    const zt = zLead - j.wb;
    const yl = h(zLead), yt = h(zt);
    const th = Math.atan2(yl - yt, j.wb);
    this._e.set(-th, j.backward ? Math.PI : 0, 0, 'XYZ');
    return out.compose(this._p.set(0, (yl + yt) / 2, (zLead + zt) / 2), this._q.setFromEuler(this._e), this._s);
  }

  /** Scrive posizione e rotazione sul corpo del veicolo caricato (mesh e corpo coincidono). */
  writeCar(pos, quat) {
    const v = this.job.v;
    const b = v.body;
    b.position.set(pos.x, pos.y, pos.z);
    b.quaternion.set(quat.x, quat.y, quat.z, quat.w);
    b.previousPosition.copy(b.position);
    b.interpolatedPosition.copy(b.position);
    b.previousQuaternion.copy(b.quaternion);
    b.interpolatedQuaternion.copy(b.quaternion);
    b.velocity.set(0, 0, 0);
    b.angularVelocity.set(0, 0, 0);
    b.aabbNeedsUpdate = true;
    v.speed = 0;
    v.yawRate = 0;
  }

  /** Guida lungo il percorso (corpo cinematico che arriva esattamente nel punto calcolato). */
  drive(dt, R) {
    const t = this.truck;
    const ahead = samplePath(R.path, R.s + 7);
    const left = R.path.len - R.s;
    const target = left < 12 ? Math.max(1.5, left * 0.8) : ahead.corner < 7 ? CORNER : CRUISE;
    R.speed += Math.sign(target - R.speed) * Math.min(Math.abs(target - R.speed), (target > R.speed ? 2.4 : 5.5) * dt);
    R.s = Math.min(R.path.len, R.s + R.speed * dt);
    const q = samplePath(R.path, R.s);
    let dh = q.h - this.h;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    const prevH = this.h;
    this.h += dh * Math.min(1, dt * 6);
    const b = t.body;
    b.velocity.set((q.x - b.position.x) / dt, 0, (q.z - b.position.z) / dt);
    b.position.y = 0;
    b.quaternion.setFromEuler(0, this.h, 0);
    b.angularVelocity.set(0, 0, 0);
    t.speed = R.speed;
    const yawRate = (this.h - prevH) / dt;
    t.steer += (THREE.MathUtils.clamp(Math.atan((yawRate * WHEELBASE) / Math.max(1.5, R.speed)), -0.55, 0.55) - t.steer) * Math.min(1, dt * 5);
    return R.s >= R.path.len - 0.05;
  }

  hold() {
    const t = this.truck;
    const b = t.body;
    b.velocity.set(0, 0, 0);
    b.angularVelocity.set(0, 0, 0);
    t.speed = 0;
  }

  update(dt) {
    const g = this.game;
    if (dt <= 0) return;
    // Telefono aperto sulla schermata del soccorso: stato e tempo d'arrivo aggiornati
    this.phoneT += dt;
    if (this.phoneT > 1) {
      this.phoneT = 0;
      const tab = g.tabMenu;
      if (tab && tab.phoneOpen && tab.phoneScreen === 'tow' && (this.job || this.truck)) tab.renderPhone();
    }
    const t = this.truck;
    if (!t) return;
    t.time += dt;
    // Carro che riparte vuoto
    if (!this.job) {
      if (this.empty) {
        this.empty.t += dt;
        const done = this.drive(dt, this.empty);
        const tp = t.body.position, pp = g.mapPosition();
        if ((done || this.empty.t > 40) && (g.interior || !g.traffic.inView(tp.x, tp.z) || Math.hypot(tp.x - pp.x, tp.z - pp.z) > 200)) this.clearTruck();
      } else this.clearTruck();
      return;
    }
    const j = this.job;
    j.t += dt;
    const v = j.v;
    // Il veicolo non c'è più (venduto, sequestrato, rimosso): intervento annullato
    if (!g.vehicles.list.includes(v)) { this.job = null; this.leaveEmpty(); return; }
    const pp = g.mapPosition();
    const tp = t.body.position;
    const near = Math.hypot(tp.x - pp.x, tp.z - pp.z);
    switch (j.phase) {
      case 'arriving': {
        if (this.drive(dt, j)) {
          this.hold();
          const cp = v.body.position;
          if (Math.hypot(cp.x - j.carAt.x, cp.z - j.carAt.z) > 30) {
            this.last = '«Il veicolo non era più dove ci aveva detto: intervento annullato.»';
            g.toast('🚛 Soccorso stradale: il veicolo è stato spostato, intervento annullato.', 3600);
            this.job = null;
            this.leaveEmpty();
            return;
          }
          audio.npcHorn('car', Math.max(4, near));
          j.phase = 'onsite';
          j.t = 0;
        }
        break;
      }
      case 'onsite':
      case 'waitPlayer': {
        this.hold();
        if (g.driving === v) {
          if (j.phase !== 'waitPlayer') {
            j.phase = 'waitPlayer';
            g.toast('🚛 Il carro attrezzi è arrivato: scendi dal veicolo (F) per farlo caricare.', 4000);
          }
          const cp = v.body.position;
          if (Math.hypot(cp.x - j.carAt.x, cp.z - j.carAt.z) > 40) {
            this.last = '«Si è allontanato con il veicolo: intervento annullato.»';
            g.toast('🚛 Ti sei allontanato con il veicolo: intervento annullato.', 3200);
            this.job = null;
            this.leaveEmpty();
          }
          return;
        }
        if (j.t < 0.8) return;
        // L'operatore scende e va alle leve
        if (near < 30) { audio.voice(false, 8); g.toast('🚛 Operatore: «Buongiorno! Carico subito il veicolo e lo porto via.»', 3000); }
        this.walkDriver(LEVERS, Math.PI / 2);
        j.phase = 'out';
        j.t = 0;
        break;
      }
      case 'out':
        this.hold();
        if (this.driverDone()) { j.phase = 'tilt'; j.t = 0; }
        break;
      case 'tilt':
        this.hold();
        j.u = Math.min(1, j.t / TILT_TIME);
        this.setBed(j.u);
        this.hydraulic(dt, near);
        if (j.u >= 1) this.beginPull();
        break;
      case 'pull': {
        this.hold();
        audio.winch(near < 80 ? 1 - near / 80 : 0);
        if (j.t >= j.pullT) { j.phase = 'climb'; j.t = 0; j.z = -0.45; }
        break;
      }
      case 'climb':
        this.hold();
        audio.winch(near < 80 ? 1 - near / 80 : 0);
        j.z = Math.min(j.zEnd, j.z + CLIMB_SPEED * dt);
        if (j.z >= j.zEnd) { j.phase = 'secure'; j.t = 0; audio.winch(0); this.cable.visible = false; }
        break;
      case 'secure':
        this.hold();
        if (Math.floor(j.t * 3) !== Math.floor((j.t - dt) * 3) && j.t < 1.6 && near < 40) audio.click();
        if (j.t > 1.8) { j.phase = 'untilt'; j.t = 0; }
        break;
      case 'untilt':
        this.hold();
        j.u = Math.max(0, 1 - j.t / TILT_TIME);
        this.setBed(j.u);
        this.hydraulic(dt, near);
        if (j.u <= 0) {
          audio.winch(0);
          this.deliver();
          this.walkDriver(DOOR, -Math.PI / 2);
          j.phase = 'in';
          j.t = 0;
        }
        break;
      case 'in':
        this.hold();
        if (this.driverDone()) {
          audio.door();
          this.seatDriver();
          // Verso l'officina (o l'autonoleggio più vicino)
          const ws = g.world.doors.find((d) => d.type === 'workshop');
          const desk = j.rental && g.rentals && g.rentals.nearest(tp);
          let dest = desk ? { x: desk.desk.x, z: desk.desk.z } : ws ? g.world.doorExitSpot(ws) : null;
          if (!dest) dest = { x: tp.x + Math.sin(this.h) * 220, z: tp.z + Math.cos(this.h) * 220 };
          j.path = roadRoute({ x: tp.x, z: tp.z }, dest);
          j.s = 0;
          j.speed = 0;
          j.phase = 'leaving';
          j.t = 0;
        }
        break;
      case 'leaving': {
        const done = this.drive(dt, j);
        const hidden = g.interior || !g.traffic.inView(tp.x, tp.z);
        // Consegnato quando nessuno guarda (lontano e fuori vista) o all'arrivo
        if (hidden && near > 160) { this.finish(); return; }
        if (done) { this.hold(); j.phase = 'parked'; j.t = 0; }
        break;
      }
      case 'parked':
        this.hold();
        if (g.interior || !g.traffic.inView(tp.x, tp.z) || near > 90) this.finish();
        break;
      default: break;
    }
  }

  /** Pompa idraulica del pianale e bip di avvertimento. */
  hydraulic(dt, near) {
    const t = this.truck;
    audio.winch(near < 70 ? 0.55 * (1 - near / 70) : 0);
    t.beepT -= dt;
    if (t.beepT <= 0) {
      t.beepT = 0.55;
      if (near < 60) audio.reverseBeep();
    }
  }

  /** Il verricello tira il veicolo dalla sua posizione fino alla coda del pianale abbassato. */
  beginPull() {
    const g = this.game, j = this.job, v = j.v, t = this.truck;
    audio.winch(0);
    if (g.driving === v) g.exitVehicle();
    v.towed = true;
    v.fallen = false;
    v.lean = 0;
    v.setIndicator && v.setIndicator(0);
    v.setKinematic();
    // Carico in avanti o in retromarcia: il verso più vicino a quello attuale del veicolo
    const carH = v.heading;
    let dh = carH - this.h;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    j.backward = Math.abs(dh) > Math.PI / 2;
    const over = Math.max(0.2, (j.len - j.wb) / 2);
    j.zEnd = BED_LEN - WINCH_STOP - 0.12 - over;
    // Posa di partenza (dov'è ora) e posa d'arrivo dietro la coda, già allineata al carro
    const b = v.body;
    j.p0 = new THREE.Vector3(b.position.x, b.position.y, b.position.z);
    j.q0 = new THREE.Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
    t.root.position.set(t.body.position.x, t.body.position.y, t.body.position.z);
    t.root.quaternion.set(t.body.quaternion.x, t.body.quaternion.y, t.body.quaternion.z, t.body.quaternion.w);
    t.root.updateMatrixWorld(true);
    this._m2.multiplyMatrices(t.bed.matrixWorld, this.carLocal(-0.45, this._m));
    j.p1 = new THREE.Vector3();
    j.q1 = new THREE.Quaternion();
    this._m2.decompose(j.p1, j.q1, this._p2);
    j.pullT = THREE.MathUtils.clamp(j.p0.distanceTo(j.p1) / PULL_SPEED, 2.5, 14);
    j.phase = 'pull';
    j.t = 0;
  }

  /** Dopo lo step di fisica (prima di vehicles.sync): mesh del carro, pianale, cavo e veicolo caricato. */
  sync(dt) {
    const t = this.truck;
    if (!t) return;
    const b = t.body;
    t.root.position.set(b.interpolatedPosition.x, b.interpolatedPosition.y, b.interpolatedPosition.z);
    t.root.quaternion.set(b.interpolatedQuaternion.x, b.interpolatedQuaternion.y, b.interpolatedQuaternion.z, b.interpolatedQuaternion.w);
    if (dt > 0) {
      t.roll += ((t.speed || 0) * dt) / WHEEL_R;
      for (const s of t.spins) s.rotation.x = t.roll;
      for (const s of t.steers) s.rotation.y = t.steer;
    }
    // Lampeggianti arancioni (alternati) e fari di notte: solo emissione, nessuna luce aggiunta
    const ph = Math.floor(t.time * 5) % 2;
    t.M.beaconA.emissiveIntensity = ph ? 4 : 0.3;
    t.M.beaconB.emissiveIntensity = ph ? 0.3 : 4;
    const night = this.game.lastNight || 0;
    t.M.head.emissiveIntensity = night > 0.3 ? 2.4 : 0.05;
    t.M.tail.emissiveIntensity = night > 0.3 ? 1.4 : (t.speed || 0) < 0.5 ? 0.9 : 0.15;
    t.root.updateMatrixWorld(true);
    this.syncDriver(dt);
    const j = this.job;
    if (!j || !j.v || !j.v.towed || j.phase === 'arriving') { this.cable.visible = false; return; }
    // Veicolo: tirato a terra, poi sul pianale (posa dai contatti delle ruote), poi fissato al pianale
    if (j.phase === 'pull') {
      const k = Math.min(1, j.t / j.pullT);
      const e = k * k * (3 - 2 * k);
      this._p.copy(j.p0).lerp(j.p1, e);
      this._q.copy(j.q0).slerp(j.q1, e);
      this.writeCar(this._p, this._q);
    } else {
      const z = j.phase === 'climb' ? j.z : j.zEnd;
      this._m2.multiplyMatrices(t.bed.matrixWorld, this.carLocal(z, this._m));
      this._m2.decompose(this._p, this._q, this._p2);
      this.writeCar(this._p, this._q);
    }
    // Cavo del verricello: dal tamburo al gancio del veicolo (durante il traino)
    const pulling = j.phase === 'pull' || j.phase === 'climb';
    this.cable.visible = pulling && t.root.visible;
    if (pulling) {
      t.drum.rotation.x -= dt * 2.4;
      const A = this._p2.set(0, 0.22, BED_LEN - 0.62).applyMatrix4(t.bed.matrixWorld);
      const v = j.v;
      const hook = new THREE.Vector3(0, 0.42, (j.backward ? -1 : 1) * (j.len / 2 - 0.05));
      v.mesh.updateMatrixWorld(true);
      hook.applyMatrix4(v.mesh.matrixWorld);
      const dir = hook.sub(A);
      const len = dir.length();
      if (len > 0.01) {
        this.cable.position.copy(A);
        this.cable.quaternion.setFromUnitVectors(this._up, dir.multiplyScalar(1 / len));
        this.cable.scale.set(1, len, 1);
      }
    }
  }

  /** Operatore: al volante (posa di guida) o a piedi accanto al carro (cammina, manovra le leve). */
  syncDriver(dt) {
    const t = this.truck;
    if (!t || dt <= 0) return;
    const d = t.driver;
    const pp = this.game.mapPosition();
    const far = Math.hypot(t.body.position.x - pp.x, t.body.position.z - pp.z) > 120;
    if (d.mode === 'seat') {
      if (!far) d.anim.update(dt, { speed: 0, state: 'drive', steer: -t.steer * 1.5 });
      return;
    }
    if (d.mode === 'walk' && d.walk) {
      const m = d.mesh.position;
      const dx = d.walk.x - m.x, dz = d.walk.z - m.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.06) {
        m.x = d.walk.x; m.z = d.walk.z;
        d.mesh.rotation.y = d.walk.face;
        d.mode = 'stand';
        d.walk = null;
      } else {
        const step = Math.min(dist, WALK * dt);
        m.x += (dx / dist) * step;
        m.z += (dz / dist) * step;
        d.mesh.rotation.y = Math.atan2(dx, dz);
        if (!far) d.anim.update(dt, { speed: WALK, state: 'auto' });
        return;
      }
    }
    const j = this.job;
    const busy = j && (j.phase === 'tilt' || j.phase === 'pull' || j.phase === 'climb' || j.phase === 'untilt');
    if (!far) d.anim.update(dt, { speed: 0, state: busy ? 'reach' : 'auto', look: -0.6 });
  }

  /** Puntino arancione del carro attrezzi sulla minimappa. */
  dots() {
    const t = this.truck;
    if (!t || this.game.interior) return [];
    return [{ x: t.body.position.x, z: t.body.position.z, color: '#ff9f1a' }];
  }

  /** Ostacolo per il traffico (le auto rallentano dietro il carro). */
  obstacles() {
    return this.truck ? [this.truck.obstacle] : [];
  }

  setVisible(v) {
    if (this.truck) this.truck.root.visible = v;
    if (!v) this.cable.visible = false;
  }

  dispose() {
    const j = this.job;
    // Veicolo a metà carico: torna fermo a terra dov'è (la partita viene comunque smontata)
    if (j && j.v && j.v.towed && !j.delivered) {
      j.v.towed = false;
      j.v.body.position.y = 0.25;
      j.v.body.quaternion.setFromEuler(0, j.v.heading, 0);
    }
    this.job = null;
    audio.winch(0);
    this.clearTruck();
    this.game.scene.remove(this.cable);
    this.cableGeo.dispose();
    this.cableMat.dispose();
  }
}
