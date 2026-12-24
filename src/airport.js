// Aeroporto internazionale della città: aerostazione vera (senza porta di caricamento) lunga 168 m su tre piani, con
// tetto a onde di legno e lucernari, vetrate trasparenti sulla pista, scale, scale mobili e due ascensori panoramici.
//   Piano terra: check-in, biglietteria, banco informazioni, tabacchi, bar, arrivi con il nastro bagagli.
//   Primo piano: negozi (profumeria, caseificio, prodotti tipici della città), controlli di sicurezza e uscite d'imbarco.
//   Secondo piano: ristorante, terrazza panoramica sulla pista con i binocoli, mostra dei modelli d'aereo.
// Coordinate locali (BigSite): ingressi a −Z (nord), vetrate sulla pista a +Z. I negozi sono in airshops.js, il piazzale
// aeromobili con pista e aerei in airfield.js, il piazzale esterno in airoutside.js, il gioco (voli) in flights.js.
// Costruito dopo la città con un generatore proprio: l'RNG della città non si tocca.
import * as THREE from 'three';
import { BigSite, Escalator, Lift, AutoDoor, modernMats } from './bigbuild.js';
import { BM, wayfinding, pictogram, fitText, shopSign } from './bigmat.js';
import { BoardScreen } from './streetkit.js';
import { AIRPORT, AIRLINES, gateWord, roofY, airportName, airportCode, arrival, departure, slotAt, BOARD_FROM, BOARD_TO } from './airportdata.js';
import { clockOf } from './railway.js';
import { getCity } from './birthdata.js';
import { softBox, PBR } from './pbrtex.js';
import { buildAirShops } from './airshops.js';
import { buildAirOutside } from './airoutside.js';
import { buildAirfield } from './airfield.js';
import { tr } from './i18n.js';

const { hw: HW, hd: HD, F } = AIRPORT;
export const Y1 = F, Y2 = F * 2; // quote dei piani
const BAY = 14; // passo dei pilastri e delle onde del tetto
const COLS = Array.from({ length: 12 }, (_, i) => -77 + i * BAY);
export const DOORS_X = [-42, 0, 42]; // ingressi
export const GATE_X = AIRPORT.stands.map((x) => x - 9); // porte d'imbarco (il pontile sta a sinistra dell'aereo)
export const AIRSIDE_Z = 15; // parete tra area pubblica e imbarchi
export const SEC = { x0: 15, x1: 35, z0: -1, z1: AIRSIDE_Z }; // controlli di sicurezza
export const CHECKIN = Array.from({ length: 13 }, (_, i) => -74 + i * 4.3); // banchi
export const STAFFED = [1, 3, 5, 7, 9, 11]; // banchi aperti

export class Airport {
  constructor(world, tools) {
    const id = world.city.id;
    this.world = world;
    this.cityId = id;
    this.name = `Aeroporto · ${airportName(id)}`;
    this.code = airportCode(id);
    const S = this.S = new BigSite(world, { id: 'airport', x: AIRPORT.x, z: AIRPORT.z, base: 0.14, seed: (world.seed ^ 0x41b9) >>> 0, bounds: { x0: -HW, x1: HW, z0: -HD, z1: HD } });
    // Accento della facciata: diverso per ogni città (dal nome)
    const hues = [0x1f6fb5, 0x0e7c7b, 0xb5482a, 0x5a4a9c, 0x2f7d4f, 0xa8324a, 0x8a6a1f];
    let h = 0;
    for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    this.accent = hues[h % hues.length];
    this.M = modernMats(S, { accent: this.accent });
    this.M.whiteIn = S.lit(BM.paint(0xf4f5f5, { rough: 0.4, coat: 0.25 }), 0.24); // pilastri e rami dentro l'aerostazione
    this.now = () => 0; // minuti assoluti di gioco: li imposta FlightService
    this.override = null; // volo del giocatore ({ slot, to })
    this.buildShell();
    this.buildSlabs();
    this.buildCore();
    this.buildCheckin();
    this.buildTicketOffice();
    this.buildArrivals();
    this.buildSecurity();
    this.buildGates();
    this.buildDeck();
    this.buildSigns();
    this.buildPeople();
    buildAirShops(this);
    buildAirOutside(this, tools);
    this.field = buildAirfield(this, tools);
    S.finish();
    this.register();
  }

  /* ---------- Involucro: facciate, tetto a onde, pilastri ad albero ---------- */
  buildShell() {
    const S = this.S, M = this.M, L = 'shell';
    // Facciata nord a tutta altezza con tre ingressi
    S.glassWall(L, { axis: 'x', at: -HD, a0: -HW, a1: HW, y0: 0, y1: 16.4, bay: 3.5, rows: [3.1, 6, 9.6, 13.2], glass: M.glass, frame: M.frame, gaps: DOORS_X.map((x) => [x - 3, x + 3, 2.95]) });
    // Facciata sud: vetrate sulla pista a ogni piano; al piano terra vetro solo davanti agli arrivi
    S.glassWall(L, { axis: 'x', at: HD, a0: -HW, a1: HW, y0: Y1, y1: 16.4, bay: 3.5, rows: [Y1 + 5.3, Y2 + 0.2], glass: M.glass, frame: M.frame, depth: 0.2, gaps: GATE_X.map((x) => [x - 1.3, x + 1.3, 2.6]) });
    S.glassWall(L, { axis: 'x', at: HD, a0: -14, a1: 44, y0: 0, y1: 5.3, bay: 3.5, rows: [2.9], glass: M.glass, frame: M.frame, depth: 0.2 });
    for (const [a, b] of [[-HW, -14], [44, HW]]) {
      S.box(L, M.alu, a, b, -0.14, 5.35, HD - 0.18, HD + 0.12, { solid: true, cam: true });
      for (let x = a + 6; x < b - 3; x += 10) { S.box(L, M.aluDark, x, x + 3.4, 0, 3.6, HD + 0.1, HD + 0.16); for (let k = 0; k < 8; k++) S.box(L, M.frame, x, x + 3.4, 0.2 + k * 0.45, 0.23 + k * 0.45, HD + 0.15, HD + 0.18); }
    }
    for (const y of [Y1, Y2]) S.box(L, M.white, -HW - 0.1, HW + 0.1, y - 0.72, y + 0.04, HD - 0.04, HD + 0.26);
    // Testate est e ovest
    for (const sx of [-1, 1]) {
      const x = sx * HW;
      S.glassWall(L, { axis: 'z', at: x, a0: -HD, a1: -6, y0: 0, y1: 16.4, bay: 3.4, rows: [3.1, 6, 9.6, 13.2], glass: M.glass, frame: M.frame });
      const a = x - 0.16, b = x + 0.16;
      S.box(L, M.alu, a, b, -0.14, Y1 + 1.0, -6, HD, { solid: true, cam: true });
      S.box(L, M.alu, a, b, Y1 + 4.4, Y2 + 0.9, -6, HD, { solid: true, cam: true });
      for (const [y0, y1] of [[Y1 + 1, Y1 + 4.4], [Y2 + 0.9, 16.4]]) S.glassWall(L, { axis: 'z', at: x, a0: -6, a1: HD, y0, y1, bay: 3.2, glass: M.glass, frame: M.frame });
      // Codice dell'aeroporto in grande sulla testata
      S.sign((g, w, h) => {
        g.fillStyle = `#${this.accent.toString(16).padStart(6, '0')}`;
        g.fillRect(0, 0, w, h);
        fitText(g, this.code, w / 2, h * 0.54, w * 0.86, h * 0.86, { align: 'center', weight: 700 });
      }, 9, 3.6, x + sx * 0.2, 3.1, 12, sx * Math.PI / 2, { px: 60 });
    }
    this.buildRoof();
    // Pilastri ad albero nella hall (tronco conico e quattro rami) e pilastri tondi lungo i solai e le vetrate
    for (const x of COLS) {
      const z = -16.8, yB = 9.6;
      S.cyl(L, M.whiteIn, 0.24, 0.42, yB, x, yB / 2, z, { seg: 20 });
      S.cyl(L, M.steel, 0.46, 0.46, 0.22, x, 0.11, z, { seg: 20 });
      S.cyl(L, M.accent, 0.29, 0.25, 0.5, x, yB, z, { seg: 20 });
      S.solid(x - 0.36, x + 0.36, 0, yB, z - 0.36, z + 0.36);
      for (const dx of [-1, 1]) for (const dz of [-1, 1]) this.strut(L, M.whiteIn, x, yB, z, x + dx * 4.6, roofY(x + 4.6) - 0.05, z + dz * 5.2, 0.17, 0.1);
      S.column(L, M.whiteIn, x, 24.6, 0, roofY(x), 0.27, { collar: M.steel });
      S.column(L, M.whiteIn, x, -5.35, 0, Y1 - 0.5, 0.3, { collar: M.steel });
      S.column(L, M.whiteIn, x, 11.2, 0, Y1 - 0.5, 0.3, { collar: M.steel });
      S.column(L, M.whiteIn, x, 11.2, Y1, Y2 - 0.5, 0.3, { collar: M.steel });
    }
    // Nome in lettere luminose sul tetto della facciata d'ingresso e sul lato pista
    const nm = airportName(this.cityId).toUpperCase();
    const letters = (g, w, h) => {
      g.fillStyle = '#0f1a2b';
      g.fillRect(0, 0, w, h);
      pictogram(g, 'plane', h * 0.62, h / 2, h * 0.78, '#ffc72e');
      fitText(g, nm, h * 1.25, h * 0.4, w - h * 1.6, h * 0.56, { weight: 700, color: '#c4ccd8' });
      fitText(g, tr('AEROPORTO INTERNAZIONALE'), h * 1.27, h * 0.81, w - h * 1.6, h * 0.2, { weight: 500, color: '#ffc72e' });
    };
    S.sign(letters, 40, 4.2, 0, 20.4, -36.2, Math.PI, { px: 50 });
    S.box(L, M.frame, -20.2, 20.2, 18.2, 22.6, -36.15, -35.9);
    for (const x of [-16, -8, 0, 8, 16]) this.strut(L, M.frame, x, 21, -35.9, x, roofY(x) + 0.5, -32.5, 0.06, 0.06);
    S.sign(letters, 34, 3.6, 0, 20.2, 29.4, 0, { px: 46 });
    S.box(L, M.frame, -17.2, 17.2, 18.3, 22.1, 29.1, 29.35);
    // Numeri degli ingressi e portali colorati
    DOORS_X.forEach((x, i) => {
      for (const s of [-1, 1]) S.box(L, M.accent, x + s * 3.0 - 0.14, x + s * 3.0 + 0.14, 0, 3.6, -HD - 0.9, -HD + 0.5, { solid: true });
      S.box(L, M.accent, x - 3.14, x + 3.14, 3.05, 3.75, -HD - 0.9, -HD + 0.5);
      S.box(L, M.led, x - 2.7, x + 2.7, 3.02, 3.05, -HD - 0.6, -HD + 0.2);
      // Porta scorrevole larga al centro, vetri fissi ai lati (le ante ci scorrono davanti)
      this.doors = [...(this.doors || []), new AutoDoor(S, L, { x, z: -HD - 0.05, w: 3.24, h: 2.9, mats: { glass: M.rail, steel: M.steel } })];
      for (const s of [-1, 1]) {
        const c = x + s * 2.24;
        S.add(L, M.rail, new THREE.PlaneGeometry(1.2, 2.86), c, 1.47, -HD + 0.08);
        for (const q of [c - 0.6, c + 0.6]) S.box(L, M.steel, q - 0.03, q + 0.03, 0, 2.95, -HD + 0.05, -HD + 0.11);
        S.solid(c - 0.63, c + 0.63, 0, 2.95, -HD + 0.02, -HD + 0.14);
      }
      S.box(L, M.steel, x - 2.86, x + 2.86, 2.93, 3.03, -HD - 0.12, -HD + 0.14);
      for (const [z, ry] of [[-HD - 0.92, Math.PI], [-HD + 0.52, 0]]) {
        S.sign(wayfinding(ry ? [{ icon: 'depart', text: 'Partenze', sub: 'Arrivi · Biglietteria' }, { badge: String(i + 1), text: 'Ingresso' }] : [{ icon: 'exit', text: 'Uscita', sub: 'Taxi · Noleggi · Parcheggio' }, { badge: String(i + 1) }]), 5.8, 0.58, x, 3.4, z, ry, { px: 130 });
      }
      S.box('f0', M.rubber, x - 2.9, x + 2.9, 0, 0.012, -HD + 0.3, -HD + 2.6);
      S.lamp(x, 3.0, -HD - 1.2, -2, 5);
    });
  }

  /** Trave tonda tra due punti (rami dei pilastri, tiranti). */
  strut(L, mat, x0, y0, z0, x1, y1, z1, r0, r1) {
    const a = new THREE.Vector3(x0, y0, z0), b = new THREE.Vector3(x1, y1, z1), d = b.clone().sub(a);
    const g = new THREE.CylinderGeometry(r1, r0, d.length(), 10);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
    const c = a.add(b).multiplyScalar(0.5);
    this.S.add(L, mat, g, c.x, c.y, c.z);
  }

  /** Tetto a onde: doghe di legno sotto, alluminio bianco sopra, lucernari di vetro sulle creste. */
  buildRoof() {
    const S = this.S, M = this.M, L = 'shell';
    const Z0 = -37, Z1 = 30.5, X0 = -HW - 5, X1 = HW + 5, SK = [-22, 7.5], w = 1.35, T = 0.55;
    const strip = (x0, x1, z0, z1, dy, up, mat, n = null) => {
      const k = n || Math.max(2, Math.ceil((x1 - x0) / 1.4)), pos = [], idx = [];
      for (let i = 0; i <= k; i++) { const x = x0 + ((x1 - x0) * i) / k, y = roofY(x) + dy; pos.push(x, y, z0, x, y, z1); }
      for (let i = 0; i < k; i++) { const a = i * 2; if (up) idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); else idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      S.add(L, mat, g);
    };
    const fascia = (x0, x1, z, dir, lo, hi, mat) => {
      const k = Math.max(2, Math.ceil((x1 - x0) / 1.4)), pos = [], idx = [];
      for (let i = 0; i <= k; i++) { const x = x0 + ((x1 - x0) * i) / k, y = roofY(x); pos.push(x, typeof lo === 'function' ? lo(x) : y + lo, z, x, y + hi, z); }
      for (let i = 0; i < k; i++) { const a = i * 2; if (dir > 0) idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); else idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      S.add(L, mat, g);
    };
    const crests = Array.from({ length: 11 }, (_, i) => -70 + i * BAY);
    let x = X0;
    for (const c of [...crests, null]) {
      const e = c == null ? X1 : c - w;
      strip(x, e, Z0, Z1, 0, false, M.slats);
      strip(x, e, Z0, Z1, T, true, M.white);
      if (c != null) {
        for (const [a, b] of [[Z0, SK[0]], [SK[1], Z1]]) { strip(c - w, c + w, a, b, 0, false, M.slats, 2); strip(c - w, c + w, a, b, T, true, M.white, 2); }
        strip(c - w, c + w, SK[0], SK[1], T - 0.04, true, M.glass, 1);
        const y = roofY(c - w);
        for (const s of [-1, 1]) S.box(L, M.white, c + s * w - 0.03, c + s * w + 0.03, y, y + T, SK[0], SK[1]);
        for (const z of SK) S.box(L, M.white, c - w, c + w, y, y + T, z - 0.03, z + 0.03);
        for (let z = SK[0] + 3.7; z < SK[1]; z += 3.7) S.box(L, M.frame, c - w, c + w, y + T - 0.14, y + T - 0.05, z - 0.04, z + 0.04);
        x = c + w;
      }
    }
    fascia(X0, X1, Z0, -1, -0.02, T + 0.02, M.white);
    fascia(X0, X1, Z1, 1, -0.02, T + 0.02, M.white);
    for (const sx of [-1, 1]) { const y = roofY(sx * X1); S.box(L, M.white, sx * X1 - 0.03, sx * X1 + 0.03, y - 0.02, y + T + 0.02, Z0, Z1); }
    // Fascia vetrata tra le facciate e l'onda del tetto
    for (const [z, d] of [[-HD, -1], [HD, 1]]) fascia(-HW, HW, z, d, () => 16.4, 0.02, M.glass);
    for (const sx of [-1, 1]) S.box(L, M.alu, sx * HW - 0.1, sx * HW + 0.1, 16.4, roofY(sx * HW) + 0.1, -HD, HD);
    // Strisce LED nei punti bassi dell'onda e volume per la telecamera
    for (const c of COLS) S.box(L, M.led, c - 0.11, c + 0.11, roofY(c) - 0.05, roofY(c) - 0.01, -24, 23.6);
    S.cam(-HW, HW, 16.6, 17.4, -HD, HD);
  }

  /* ---------- Solai, controsoffitti, parapetti ---------- */
  buildSlabs() {
    const S = this.S, M = this.M;
    S.box('shell', M.floor, -HW, HW, -0.24, 0, -HD, HD, { solid: true });
    const lift = [9.5 - 1.19, 9.5 + 1.19];
    // Primo piano: tre fasce, con i fori dei due ascensori
    const slab1 = (x0, x1, z0, z1, mat = M.floor2) => { S.box('f1', mat, x0, x1, Y1 - 0.06, Y1, z0, z1); S.box('f1', M.white, x0, x1, Y1 - 0.5, Y1 - 0.06, z0, z1); S.solid(x0, x1, Y1 - 0.5, Y1, z0, z1); S.cam(x0, x1, Y1 - 0.5, Y1, z0, z1); };
    slab1(-HW, HW, -6, 7.8);
    slab1(-HW, -lift[1], 7.8, 10); slab1(-lift[0], lift[0], 7.8, 10); slab1(lift[1], HW, 7.8, 10);
    slab1(-HW, HW, 10, AIRSIDE_Z);
    slab1(-HW, HW, AIRSIDE_Z, HD, M.carpet);
    S.box('f2', M.floor2, -HW, HW, Y2 - 0.06, Y2, 10, HD);
    S.box('f2', M.white, -HW, HW, Y2 - 0.5, Y2 - 0.06, 10, HD);
    S.solid(-HW, HW, Y2 - 0.5, Y2, 10, HD);
    S.cam(-HW, HW, Y2 - 0.5, Y2, 10, HD);
    // Bordi luminosi dei balconi
    for (const [L, y, z] of [['f1', Y1, -6], ['f2', Y2, 10]]) {
      S.box(L, M.white, -HW, HW, y - 0.56, y + 0.02, z - 0.06, z + 0.02);
      S.box(L, M.led, -HW + 1, HW - 1, y - 0.6, y - 0.56, z - 0.02, z + 0.06);
    }
    // Controsoffitti con file di lampade (piano terra sotto il primo, primo sotto il secondo)
    const ceil = (L, x0, x1, y, z0, z1) => {
      S.box(L, M.ceiling, x0, x1, y, y + 0.05, z0, z1);
      for (let z = z0 + 1.6; z < z1 - 0.6; z += 3.1) for (let x = x0 + 1.4; x < x1 - 1; x += 3.6) S.box(L, M.led, x, Math.min(x1 - 0.4, x + 1.9), y - 0.012, y + 0.01, z - 0.07, z + 0.07);
    };
    ceil('f0', -HW + 0.2, -14, 5.05, -5.9, 7);
    ceil('f0', -14, 14, 5.05, -5.9, 7.7);
    ceil('f0', -14, 44, 5.05, 10.1, HD - 0.3);
    ceil('f0', 14, HW - 0.2, 5.05, -5.9, 8.6);
    ceil('f1', -HW + 0.2, -11, Y1 + 5.05, 10.1, HD - 0.3);
    ceil('f1', -11, 11, Y1 + 5.05, 10.1, HD - 0.3);
    ceil('f1', 11, HW - 0.2, Y1 + 5.05, 10.1, HD - 0.3);
    // Parapetti dei balconi
    const r = { glass: M.rail, steel: M.steel };
    S.rail('f1', -HW + 0.2, -5.9, -3.35, -5.9, Y1, r);
    S.rail('f1', 3.35, -5.9, HW - 0.2, -5.9, Y1, r);
    for (const [a, b] of [[-HW + 0.2, -lift[1]], [-lift[0], -3.35], [3.35, lift[0]], [lift[1], HW - 0.2]]) S.rail('f2', a, 10.1, b, 10.1, Y2, r);
    // Luci serali dei piani (i lampioni vicini della città si spostano qui)
    for (let x = -72; x <= 72; x += 18) {
      S.lamp(x, 7.5, -15, -2, 4);
      if (x < -14 || x > 14) S.lamp(x, 4.6, 1, -2, 4);
      S.lamp(x, Y1 + 4.6, -2.5, 4, 10);
      S.lamp(x, Y1 + 4.6, 20, 4, 10);
      S.lamp(x, Y2 + 4, 18, 10, 18);
    }
    S.lamp(0, 4.6, 17, -2, 4);
    S.lamp(28, 4.6, 18, -2, 4);
  }

  /* ---------- Nodo centrale: scale, scale mobili, ascensori ---------- */
  buildCore() {
    const S = this.S, M = this.M, L = 'core';
    const groups = [
      { y0: 0, y1: Y1, e: [-17.35, -6.95], st: [-16.4, -6] },
      { y0: Y1, y1: Y2, e: [-0.35, 9.05], st: [-0.4, 10] },
    ];
    for (const g of groups) {
      const e0 = g.e[1] - 10.4, s0 = g.st[1] - 10.4;
      new Escalator(S, L, { x: 2.36, z0: e0, z1: g.e[1], y0: g.y0, y1: g.y1, up: true, mats: M.esc });
      new Escalator(S, L, { x: -2.36, z0: e0, z1: g.e[1], y0: g.y0, y1: g.y1, up: false, mats: M.esc });
      S.stairs(L, { x0: -1.36, x1: 1.36, z0: s0, z1: g.st[1], y0: g.y0, y1: g.y1, mat: M.top, side: M.white, glass: M.rail, steel: M.steel, led: M.led });
      S.understair(L, M.white, -3.2, 3.2, e0, g.e[1], g.y0, g.y1, { skip: [-1.46, 1.46] });
      // Luci sotto le rampe
      S.box(L, M.led, -3.1, 3.1, g.y1 - 0.98, g.y1 - 0.94, g.e[1] - 1.4, g.e[1] - 1.3);
    }
    const names = ['Piano terra · Check-in', 'Primo piano · Imbarchi', 'Secondo piano · Panorama'];
    this.lifts = [-9.5, 9.5].map((x) => new Lift(S, L, { x, z: 8.9, side: 1, floors: [0, Y1, Y2], names, mats: M.lift, top: Y2 + 3.3 }));
  }

  /* ---------- Piano terra: check-in ---------- */
  buildCheckin() {
    const S = this.S, M = this.M, L = 'f0';
    S.box(L, M.wallDark, -HW + 0.2, -14, 0, 5.05, 7, 7.25, { solid: true, cam: true });
    S.box(L, M.wall, -14.2, -14, 0, 5.05, 7, HD - 0.2, { solid: true, cam: true });
    // Fascia luminosa sopra i banchi
    S.box(L, M.black, -78, -18, 3.7, 4.75, 5.4, 5.6);
    for (let i = 0; i < 4; i++) {
      const x = -70.5 + i * 15;
      S.sign(wayfinding([{ icon: 'bag', text: 'Check-in', sub: 'Consegna bagagli · carta d\'imbarco' }, { badge: `${i * 3 + 1}-${i * 3 + (i === 3 ? 4 : 3)}` }]), 9, 0.86, x, 4.22, 5.38, Math.PI, { px: 90 });
    }
    S.box(L, M.led, -78, -18, 3.66, 3.7, 5.35, 5.65);
    const belt = PBR.rubber(0x1c1d20, { rep: 7 });
    // Nastro di raccolta dietro i banchi
    S.box(L, M.steel, -77.5, -18.5, 0, 0.34, 5.7, 6.7, { solid: true });
    S.box(L, belt, -77.5, -18.5, 0.34, 0.37, 5.78, 6.62);
    this.checkinAt = [];
    CHECKIN.forEach((x, i) => {
      const al = AIRLINES[i % AIRLINES.length], open = STAFFED.includes(i);
      const m = this.airlineMat(al);
      // Banco: corpo colorato, piano di pietra, vetro basso; nastro con la bilancia di fianco
      S.soft(L, m, 1.7, 1.02, 0.62, x, 0.53, 3.2, 0.05);
      S.soft(L, M.top, 1.8, 0.05, 0.76, x, 1.065, 3.18, 0.02);
      S.box(L, M.steel, x - 0.85, x + 0.85, 0, 0.09, 2.86, 2.9);
      S.solid(x - 0.9, x + 0.9, 0, 1.1, 2.84, 3.56);
      S.box(L, M.steel, x + 1.15, x + 2.05, 0, 0.3, 3.0, 5.7, { solid: true });
      S.box(L, belt, x + 1.22, x + 1.98, 0.3, 0.325, 3.05, 5.7);
      S.box(L, M.yellow, x + 1.15, x + 2.05, 0.3, 0.33, 2.98, 3.04);
      S.soft(L, M.black, 0.5, 0.34, 0.04, x + 0.35, 1.3, 3.3, 0.01, Math.PI);
      S.soft(L, M.black, 0.12, 0.14, 0.12, x + 0.35, 1.12, 3.32, 0.01);
      S.soft(L, M.black, 0.3, 0.13, 0.2, x - 0.45, 1.15, 3.3, 0.02);
      S.soft(L, M.leather, 0.5, 0.08, 0.5, x, 0.62, 4.35, 0.03);
      S.cyl(L, M.steel, 0.03, 0.03, 0.58, x, 0.3, 4.35, { seg: 10 });
      S.cyl(L, M.steel, 0.26, 0.28, 0.04, x, 0.03, 4.35, { seg: 18 });
      // Schermo del banco
      S.sign((g, w, h) => {
        g.fillStyle = open ? al.main : '#1b1e24'; g.fillRect(0, 0, w, h);
        fitText(g, String(i + 1), h * 0.55, h * 0.54, h * 0.9, h * 0.8, { align: 'center', weight: 700, color: '#ffffff' });
        g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(h * 1.08, h * 0.16, 2, h * 0.68);
        fitText(g, open ? al.name : tr('Chiuso'), h * 1.25, h * 0.36, w - h * 1.4, h * 0.36, { color: open ? '#ffffff' : '#9aa1ab' });
        fitText(g, open ? tr('Economy · Business') : '—', h * 1.25, h * 0.73, w - h * 1.4, h * 0.22, { color: open ? al.accent : '#9aa1ab', weight: 500, font: '"Inter", sans-serif' });
      }, 2.2, 0.62, x, 2.75, 3.4, Math.PI, { px: 100 });
      S.box(L, M.black, x - 1.13, x + 1.13, 2.41, 3.09, 3.42, 3.48);
      for (const e of [-0.9, 0.9]) S.cyl(L, M.steel, 0.012, 0.012, 2, x + e, 4.05, 3.45, { seg: 6 });
      if (open) {
        const st = S.worker(L, { shirt: parseInt(al.main.slice(1), 16), pants: 0x23262e, sleeves: 'long' }, x, 0, 4.0, Math.PI);
        this.checkinAt.push({ x, z: 1.75, i, airline: al, staff: st });
      }
    });
    // Corsie della coda: paletti e nastri
    this.queueLanes(L, -61.1, -3.6, 3, 2.1);
    this.queueLanes(L, -35.3, -3.6, 3, 2.1);
    // Totem per il check-in fai da te nella hall
    this.kiosks = [];
    for (let i = 0; i < 6; i++) {
      const x = -32 + (i % 3) * 2.4, z = -15.2 + Math.floor(i / 3) * 1.1, f = i < 3 ? Math.PI : 0;
      S.soft(L, M.white, 0.62, 1.12, 0.36, x, 0.56, z, 0.05);
      S.soft(L, M.accent, 0.64, 0.12, 0.38, x, 0.1, z, 0.02);
      const s = f ? -1 : 1;
      S.add(L, M.black, softBox(0.56, 0.62, 0.05, 0.02, 2), x, 1.38, z + s * 0.02, -s * 0.24);
      S.sign((g, w, h) => {
        const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#12305e'); gr.addColorStop(1, '#0a6a9c');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
        pictogram(g, 'plane', w / 2, h * 0.32, h * 0.36, '#ffc72e');
        fitText(g, tr('Check-in fai da te'), w / 2, h * 0.68, w * 0.88, h * 0.13, { align: 'center' });
        fitText(g, tr('Tocca per iniziare'), w / 2, h * 0.84, w * 0.8, h * 0.08, { align: 'center', weight: 500, color: '#bfe2ff', font: '"Inter", sans-serif' });
      }, 0.5, 0.5, x, 1.4, z + s * 0.06, f, { px: 300, key: 'kiosk' });
      S.solid(x - 0.32, x + 0.32, 0, 1.6, z - 0.2, z + 0.2);
      this.kiosks.push({ x, z: z + s * 0.75 });
    }
  }

  /** Corsia d'attesa a serpentina: paletti d'acciaio con nastro. */
  queueLanes(L, cx, z0, rows, dz) {
    const S = this.S, M = this.M, W = 5.4;
    const post = (x, z) => { S.cyl(L, M.black, 0.16, 0.18, 0.03, x, 0.015, z, { seg: 18 }); S.cyl(L, M.steel, 0.03, 0.03, 0.96, x, 0.5, z, { seg: 10 }); S.cyl(L, M.black, 0.045, 0.045, 0.1, x, 0.95, z, { seg: 12 }); S.solid(x - 0.08, x + 0.08, 0, 1, z - 0.08, z + 0.08); };
    for (let r = 0; r <= rows; r++) {
      const z = z0 + r * dz * 0.72, xs = [-W / 2, 0, W / 2].map((d) => cx + d);
      xs.forEach((x) => post(x, z));
      S.box(L, M.accent, xs[0], xs[2], 0.9, 0.95, z - 0.004, z + 0.004);
      S.solid(xs[0], xs[2], 0, 1, z - 0.03, z + 0.03);
    }
    for (const x of [cx - W / 2, cx + W / 2]) for (let r = 0; r < rows; r++) if ((r % 2 === 0) === (x > cx)) { const a = z0 + r * dz * 0.72; S.box(L, M.accent, x - 0.004, x + 0.004, 0.9, 0.95, a, a + dz * 0.72); }
  }

  airlineMat(al) {
    this._al = this._al || {};
    return this._al[al.code] || (this._al[al.code] = BM.paint(parseInt(al.main.slice(1), 16), { rough: 0.35, coat: 0.5 }));
  }

  /* ---------- Piano terra: biglietteria e banco informazioni ---------- */
  buildTicketOffice() {
    const S = this.S, M = this.M, L = 'f0', x0 = 14.2, x1 = 30, zf = -3, zb = 8.6;
    S.box(L, M.wall, 14, HW - 0.2, 0, 5.05, zb, zb + 0.2, { solid: true, cam: true });
    S.box(L, M.wall, x0 - 0.2, x0, 0, 5.05, zf + 0.4, zb, { solid: true, cam: true });
    S.box(L, M.wall, x1, x1 + 0.2, 0, 5.05, zf + 0.4, zb, { solid: true, cam: true });
    // Parete di fondo in legno con il planisfero luminoso delle rotte
    S.box(L, M.wallDark, x0, x1, 0, 5.05, zb - 0.14, zb - 0.02);
    const from = getCity(this.cityId);
    S.sign((g, w, h) => drawRoutes(g, w, h, from), 11, 2.9, (x0 + x1) / 2, 3.1, zb - 0.16, Math.PI, { px: 90 });
    S.box(L, M.frame, (x0 + x1) / 2 - 5.6, (x0 + x1) / 2 + 5.6, 1.55, 4.65, zb - 0.15, zb - 0.13);
    // Architrave con l'insegna
    S.box(L, M.black, x0 - 0.2, x1 + 0.2, 3.5, 5.05, zf + 0.3, zf + 0.5);
    S.sign(shopSign('Biglietteria', { icon: 'ticket', ic: '#ffc72e', sub: 'Biglietti aerei per tutte le destinazioni', bg: '#12305e' }), 9, 1.2, (x0 + x1) / 2, 4.25, zf + 0.29, Math.PI, { px: 100 });
    S.box(L, M.led, x0, x1, 3.46, 3.5, zf + 0.35, zf + 0.45);
    // Bancone con tre postazioni sedute
    S.soft(L, M.wallDark, x1 - x0 - 1.6, 1.0, 0.7, (x0 + x1) / 2, 0.5, 2.2, 0.04);
    S.soft(L, M.top, x1 - x0 - 1.4, 0.05, 0.86, (x0 + x1) / 2, 1.03, 2.16, 0.02);
    S.box(L, M.led, x0 + 0.9, x1 - 0.9, 0.1, 0.13, 1.83, 1.86);
    S.solid(x0 + 0.7, x1 - 0.7, 0, 1.06, 1.76, 2.6);
    this.ticketAt = [];
    for (let i = 0; i < 3; i++) {
      const x = x0 + 3.2 + i * 4.7;
      S.soft(L, M.black, 0.56, 0.36, 0.035, x + 0.5, 1.32, 2.3, 0.01, 0.25);
      S.cyl(L, M.black, 0.02, 0.02, 0.14, x + 0.5, 1.12, 2.32, { seg: 8 });
      S.cyl(L, M.black, 0.1, 0.1, 0.012, x + 0.5, 1.06, 2.32, { seg: 16 });
      S.soft(L, M.leather, 0.5, 0.08, 0.5, x, 0.5, 3.3, 0.03);
      S.soft(L, M.leather, 0.48, 0.56, 0.07, x, 0.86, 3.56, 0.03);
      S.cyl(L, M.steel, 0.03, 0.03, 0.46, x, 0.24, 3.3, { seg: 10 });
      S.cyl(L, M.steel, 0.27, 0.3, 0.04, x, 0.03, 3.3, { seg: 5 });
      const st = S.worker(L, { shirt: 0xf3f4f6, pants: 0x12305e, sleeves: 'long' }, x, 0, 3.26, Math.PI, { seat: 0.54 });
      S.text(String(i + 1), 0.42, 0.42, x, 2.55, 2.2, Math.PI, { bg: '#ffc72e', fg: '#15181d', px: 120 });
      S.cyl(L, M.steel, 0.01, 0.01, 2.3, x, 3.9, 2.24, { seg: 6 });
      this.ticketAt.push({ x, z: 0.95, i, staff: st });
    }
    // Banco informazioni rotondo nella hall
    const ix = 19, iz = -15.4;
    S.cyl(L, M.white, 1.5, 1.42, 0.98, ix, 0.49, iz, { seg: 40 });
    S.cyl(L, M.top, 1.62, 1.62, 0.05, ix, 1.0, iz, { seg: 40 });
    S.cyl(L, M.led, 1.44, 1.44, 0.04, ix, 0.05, iz, { seg: 40 });
    S.cyl(L, M.steel, 0.05, 0.05, 3.3, ix, 1.65, iz, { seg: 12 });
    S.cyl(L, M.accent, 1.3, 1.3, 0.34, ix, 3.3, iz, { seg: 40 });
    S.cyl(L, M.led, 1.32, 1.32, 0.03, ix, 3.11, iz, { seg: 40 });
    for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 2; S.sign((g, w, h) => { g.fillStyle = '#15181d'; g.fillRect(0, 0, w, h); pictogram(g, 'info', w / 2, h / 2, h * 0.8, '#ffc72e'); }, 0.8, 0.8, ix + Math.sin(a) * 1.33, 3.32, iz + Math.cos(a) * 1.33, a, { px: 120, key: 'info' }); }
    for (const [w, d] of [[2.9, 1.5], [1.5, 2.9], [2.3, 2.3]]) S.solid(ix - w / 2, ix + w / 2, 0, 1.05, iz - d / 2, iz + d / 2);
    this.info = { x: ix, z: iz, r: 2.6 };
    S.person(L, ix, 0, iz + 0.62, 0, { keep: true, look: { shirt: 0x12305e, pants: 0x23262e, sleeves: 'long' } });
    S.person(L, ix - 0.3, 0, iz - 0.62, Math.PI, { keep: true, look: { shirt: 0x12305e, pants: 0x23262e, sleeves: 'long' } });
  }

  /* ---------- Piano terra: arrivi con il nastro bagagli ---------- */
  buildArrivals() {
    const S = this.S, M = this.M, L = 'f0', x0 = 14, x1 = 44;
    S.box(L, M.wall, x1, x1 + 0.2, 0, 5.05, 8.8, HD - 0.2, { solid: true, cam: true });
    S.box(L, M.wall, 14, 14.2, 0, 5.05, 8.8, 11.2, { solid: true, cam: true });
    // Nastro: anello con le estremità tonde; piastre a scaglie che scorrono e valigie
    const cx = 30, cz = 18.4, a = 7, r = 1.9;
    const ring = (rr, half, y0, y1, mat) => {
      const s = new THREE.Shape();
      s.absarc(half, 0, rr, -Math.PI / 2, Math.PI / 2, false);
      s.absarc(-half, 0, rr, Math.PI / 2, Math.PI * 1.5, false);
      const g = new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false, curveSegments: 20 });
      g.rotateX(-Math.PI / 2);
      S.add(L, mat, g, cx, y0, cz);
    };
    ring(r + 0.55, a, 0, 0.36, M.steel);
    ring(r + 0.62, a, 0.3, 0.36, M.black);
    ring(r - 0.55, a, 0.36, 0.95, M.steel);
    ring(r - 0.5, a, 0.95, 0.99, M.black);
    S.solid(cx - a - 1.8, cx + a + 1.8, 0, 0.98, cz - r - 0.2, cz + r + 0.2);
    S.solid(cx - a, cx + a, 0, 0.42, cz - r - 0.6, cz + r + 0.6);
    const L1 = 2 * a, L2 = Math.PI * r, P = 2 * (L1 + L2);
    const at = (p) => {
      p = ((p % P) + P) % P;
      if (p < L1) return [cx - a + p, cz + r, 0];
      if (p < L1 + L2) { const t = (p - L1) / r; return [cx + a + Math.sin(t) * r, cz + Math.cos(t) * r, t]; }
      if (p < 2 * L1 + L2) return [cx + a - (p - L1 - L2), cz - r, Math.PI];
      const t = (p - 2 * L1 - L2) / r;
      return [cx - a - Math.sin(t) * r, cz - Math.cos(t) * r, Math.PI + t];
    };
    const n = 70, plate = softBox(P / n + 0.06, 0.03, 1.02, 0.01, 1);
    const plates = new THREE.InstancedMesh(plate, PBR.rubber(0x222428), n);
    plates.receiveShadow = true;
    plates.frustumCulled = false;
    const bags = [];
    const cols = [0x2f5d8a, 0x8a2f3a, 0x2c2e33, 0x3f7a5a, 0xb8863a, 0x6b4a8a, 0x9aa1a8];
    const bagGeo = softBox(0.68, 0.26, 0.44, 0.05, 2), bagMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.42, clearcoat: 0.4, clearcoatRoughness: 0.3 });
    const count = Math.max(6, Math.round(17 * S.quality.density));
    const bagMesh = new THREE.InstancedMesh(bagGeo, bagMat, count);
    bagMesh.castShadow = bagMesh.receiveShadow = true;
    bagMesh.frustumCulled = false;
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) { bags.push({ p: (i / count) * P + S.rnd() * 0.8, o: (S.rnd() - 0.5) * 0.3, r: S.rnd() * 0.8 - 0.4 }); bagMesh.setColorAt(i, c.set(cols[i % cols.length])); }
    S.layer(L).group.add(plates, bagMesh);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
    let shift = 0, drawn = false;
    S.tick((t, dt, l, night, d) => {
      if (drawn && (d > 40 || l.y > 4)) return;
      drawn = true;
      shift = (shift + dt * 0.42) % P;
      for (let i = 0; i < n; i++) { const [x, z, a2] = at((i / n) * P + shift); m.compose(v.set(x, S.base + 0.385, z), q.setFromAxisAngle(up, a2), one); plates.setMatrixAt(i, m); }
      bags.forEach((b, i) => { const [x, z, a2] = at(b.p + shift); m.compose(v.set(x + Math.sin(a2) * b.o, S.base + 0.53, z + Math.cos(a2) * b.o), q.setFromAxisAngle(up, a2 + b.r), one); bagMesh.setMatrixAt(i, m); });
      plates.instanceMatrix.needsUpdate = true;
      bagMesh.instanceMatrix.needsUpdate = true;
    });
    // Schermo del nastro e insegna degli arrivi
    S.box(L, M.steel, cx - 0.06, cx + 0.06, 0.95, 5.05, cz - 0.06, cz + 0.06);
    for (const e of [1, -1]) S.sign(wayfinding([{ badge: '1', text: 'Ritiro bagagli' }]), 3.2, 0.6, cx, 3.0, cz + e * 0.09, e > 0 ? 0 : Math.PI, { px: 110 });
    this.arriveAt = { x: 4, z: 17.5, facing: Math.PI };
  }

  /* ---------- Primo piano: controlli di sicurezza ---------- */
  buildSecurity() {
    const S = this.S, M = this.M, L = 'f1', y = Y1, C = SEC;
    // Parete tra area pubblica e imbarchi: piena dietro i negozi, di vetro nell'atrio centrale
    for (const [a, b] of [[-HW + 0.2, -14], [C.x1, HW - 0.2]]) S.box(L, M.wall, a, b, y, y + 5.05, AIRSIDE_Z - 0.12, AIRSIDE_Z + 0.12, { solid: true, cam: true });
    S.glassWall(L, { axis: 'x', at: AIRSIDE_Z, a0: -14, a1: C.x0, y0: y, y1: y + 5.05, bay: 3, rows: [y + 2.6], glass: M.glass, frame: M.frame, depth: 0.12, gaps: [[-13, -10.4, 2.5]] });
    // Uscita dagli imbarchi (si apre solo dall'interno)
    this.exitDoor = new AutoDoor(S, L, { x: -11.7, y, z: AIRSIDE_Z, w: 2.5, h: 2.45, mats: { glass: M.rail, steel: M.steel }, locked: () => S.local.z < AIRSIDE_Z - 0.3 });
    S.sign(wayfinding([{ icon: 'exit', text: 'Uscita' }]), 2.6, 0.46, -11.7, y + 2.95, AIRSIDE_Z + 0.1, 0, { px: 110 });
    S.sign((g, w, h) => { g.fillStyle = '#a5172c'; g.fillRect(0, 0, w, h); fitText(g, tr('Vietato l\'accesso'), w / 2, h * 0.54, w * 0.9, h * 0.6, { align: 'center' }); }, 2.6, 0.46, -11.7, y + 2.95, AIRSIDE_Z - 0.1, Math.PI, { px: 110 });
    // Recinto dei controlli
    S.box(L, M.wall, C.x0 - 0.2, C.x0, y, y + 5.05, C.z0, C.z1, { solid: true, cam: true });
    S.box(L, M.wall, C.x1, C.x1 + 0.2, y, y + 5.05, C.z0, C.z1, { solid: true, cam: true });
    S.box(L, M.black, C.x0 - 0.2, C.x1 + 0.2, y + 3.4, y + 5.05, C.z0, C.z0 + 0.2);
    S.sign(wayfinding([{ icon: 'security', text: 'Controlli di sicurezza', sub: 'Solo con carta d\'imbarco' }, { badge: '1-4', text: 'Uscite' }]), 15, 1.15, (C.x0 + C.x1) / 2, y + 4.22, C.z0 - 0.02, Math.PI, { px: 80 });
    S.box(L, M.led, C.x0, C.x1, y + 3.36, y + 3.4, C.z0 + 0.04, C.z0 + 0.16);
    // Tornelli con lettore: si aprono con la carta d'imbarco
    const gz = 1.6;
    this.gatesZ = gz;
    for (let i = 0; i <= 5; i++) {
      const x = C.x0 + 4.2 + i * 2.3;
      S.soft(L, M.steel, 0.3, 1.02, 1.7, x, y + 0.51, gz, 0.06);
      S.soft(L, M.black, 0.26, 0.05, 1.5, x, y + 1.04, gz, 0.02);
      S.box(L, M.ledCool, x - 0.06, x + 0.06, y + 1.066, y + 1.075, gz - 0.7, gz - 0.4);
      S.solid(x - 0.16, x + 0.16, y, y + 1.3, gz - 0.86, gz + 0.86);
    }
    S.box(L, M.wall, C.x0, C.x0 + 4.06, y, y + 1.3, gz - 0.06, gz + 0.06, { solid: true });
    S.box(L, M.wall, C.x0 + 15.86, C.x1, y, y + 1.3, gz - 0.06, gz + 0.06, { solid: true });
    this.flaps = [];
    for (let i = 0; i < 5; i++) {
      const x = C.x0 + 5.35 + i * 2.3, leaves = [];
      for (const s of [-1, 1]) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.7, 0.02), M.rail);
        m.position.set(x + s * 0.5, S.base + y + 0.78, gz);
        S.layer(L).group.add(m);
        leaves.push(m);
      }
      this.flaps.push({ x, leaves });
    }
    this.flapBody = S.mover([[11.8, 1.6, 0.1, 0, 0.8, 0]], C.x0 + 9.95, y, gz);
    this.flapOpen = 0;
    // Tre linee: rulliera, tunnel a raggi X, varco
    for (let i = 0; i < 3; i++) {
      const x = C.x0 + 3.6 + i * 6.4;
      S.box(L, M.steel, x - 0.45, x + 0.45, y, y + 0.72, 3.8, 11.4, { solid: true });
      for (let z = 3.95; z < 11.3; z += 0.16) S.cyl(L, M.chrome, 0.028, 0.028, 0.78, x, y + 0.735, z, { seg: 8, rz: Math.PI / 2 });
      S.soft(L, M.white, 1.15, 1.1, 2.2, x, y + 1.15, 7.4, 0.1);
      S.box(L, M.black, x - 0.38, x + 0.38, y + 0.76, y + 1.3, 6.26, 8.54);
      S.box(L, M.accent, x - 0.6, x + 0.6, y + 1.5, y + 1.56, 6.4, 8.4);
      S.solid(x - 0.58, x + 0.58, y, y + 1.8, 6.3, 8.5);
      S.soft(L, M.black, 0.5, 0.34, 0.04, x + 0.95, y + 1.35, 7.4, 0.01, Math.PI / 2);
      for (let k = 0; k < 3; k++) S.soft(L, k % 2 ? M.white : M.pot, 0.46, 0.12, 0.6, x, y + 0.83 + (k === 2 ? 0.12 : 0), 4.4 + (k % 2) * 0.75, 0.03);
      const px = x + 2.4;
      for (const s of [-1, 1]) { S.soft(L, M.white, 0.12, 2.2, 0.62, px + s * 0.55, y + 1.1, 7.4, 0.04); S.solid(px + s * 0.55 - 0.08, px + s * 0.55 + 0.08, y, y + 2.2, 7.06, 7.74); S.box(L, M.ledCool, px + s * 0.48 - 0.005, px + s * 0.48 + 0.005, y + 0.4, y + 1.9, 7.08, 7.12); }
      S.soft(L, M.white, 1.22, 0.22, 0.62, px, y + 2.28, 7.4, 0.04);
      if (i < 2) { S.box(L, M.wall, px + 1.4, px + 1.5, y, y + 1.2, 4.6, 10.6, { solid: true }); }
      S.person(L, px + 0.9, y, 9.6, Math.PI, { keep: i === 1, look: { shirt: 0x1c2c4c, pants: 0x20232a, sleeves: 'long' } });
    }
    this.secGuard = S.worker(L, { shirt: 0x1c2c4c, pants: 0x20232a, sleeves: 'long' }, C.x0 + 2.4, y, 0.6, Math.PI);
  }

  /** I tornelli si aprono se il giocatore ha la carta d'imbarco (o se sta uscendo dagli imbarchi). */
  updateFlaps(dt, open) {
    const want = open ? 1 : 0;
    if (want === this.flapOpen) return;
    this.flapOpen = Math.max(0, Math.min(1, this.flapOpen + Math.sign(want - this.flapOpen) * dt * 3));
    const e = this.flapOpen;
    for (const f of this.flaps) f.leaves.forEach((m, i) => { const s = i ? 1 : -1; m.position.x = f.x + s * (0.5 + e * 0.46); m.scale.x = Math.max(0.08, 1 - e * 0.92); });
    this.flapBody.collisionResponse = e < 0.5;
  }

  /* ---------- Primo piano: uscite d'imbarco ---------- */
  buildGates() {
    const S = this.S, M = this.M, L = 'f1', y = Y1;
    this.gateAt = [];
    this.gateDoors = [];
    this.gateBoards = [];
    GATE_X.forEach((gx, i) => {
      // Porta del pontile e banco dell'uscita
      const door = new AutoDoor(S, 'shell', { x: gx, y, z: HD, w: 2.5, h: 2.5, mats: { glass: M.rail, steel: M.steel }, reach: 1.6, locked: () => !this.gateOpen || !this.gateOpen(i) });
      this.gateDoors.push(door);
      const dx = gx + 4.4;
      S.soft(L, M.wallDark, 2.6, 1.02, 0.6, dx, y + 0.52, 22.4, 0.05);
      S.soft(L, M.top, 2.7, 0.05, 0.74, dx, y + 1.05, 22.38, 0.02);
      S.solid(dx - 1.32, dx + 1.32, y, y + 1.08, 22.05, 22.75);
      for (const e of [-0.6, 0.6]) { S.soft(L, M.black, 0.48, 0.32, 0.035, dx + e, y + 1.32, 22.5, 0.01); S.cyl(L, M.black, 0.02, 0.02, 0.14, dx + e, y + 1.13, 22.52, { seg: 8 }); }
      const st = S.worker(L, { shirt: 0x12305e, pants: 0x1d2028, sleeves: 'long' }, dx + 0.55, y, 23.4, Math.PI);
      // Portale luminoso con il numero
      S.box(L, M.black, gx - 1.7, gx + 6.2, y + 3.0, y + 3.9, 24.0, 24.2);
      S.sign((g, w, h) => {
        g.fillStyle = '#15181d'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#ffc72e'; g.fillRect(0, 0, h * 1.15, h);
        fitText(g, String(i + 1), h * 0.575, h * 0.54, h, h * 0.86, { align: 'center', color: '#15181d', weight: 700 });
        pictogram(g, 'depart', h * 1.75, h / 2, h * 0.66, '#ffc72e');
        fitText(g, tr(gateWord()), h * 2.3, h * 0.54, w - h * 2.5, h * 0.56);
      }, 3.4, 0.84, gx + 0.15, y + 3.45, 23.98, Math.PI, { px: 110 });
      const board = new BoardScreen(S, 512, 128, { key: () => this.gateKey(i), draw: (g, w, h) => this.drawGate(g, w, h, i), every: 1.5, reach: 60 });
      board.panel(L, 3.4, 0.85, gx + 4.15, y + 3.45, 23.97, Math.PI);
      this.gateBoards.push(board);
      for (const e of [-1.5, 6]) S.cyl(L, M.steel, 0.02, 0.02, 1.2, gx + e, y + 4.45, 24.1, { seg: 6 });
      // Cordone verso la porta
      for (const z of [22.3, 23.6, 24.9]) for (const e of [-1.5, 1.6]) { S.cyl(L, M.steel, 0.028, 0.028, 0.94, gx + e, y + 0.47, z, { seg: 10 }); S.cyl(L, M.black, 0.14, 0.16, 0.03, gx + e, y + 0.015, z, { seg: 16 }); }
      for (const e of [-1.5, 1.6]) { S.box(L, M.accent, gx + e - 0.004, gx + e + 0.004, y + 0.86, y + 0.91, 22.3, 24.9); S.solid(gx + e - 0.04, gx + e + 0.04, y, y + 1, 22.3, 24.9); }
      this.gateAt.push({ i, x: gx + 0.05, z: 21.2, staff: st });
      // Sedute dell'uscita: file schiena contro schiena, alcune rivolte alla pista
      const seat = { pad: M.leather, metal: M.steel, prefix: 'ap', place: 'airport' };
      const sx = gx + 12.5;
      for (const [zz, f] of [[17.2, 0], [19.4, Math.PI], [21.2, 0]]) {
        const b = S.seats(L, sx, zz, f, 7, y, seat);
        for (let k = 0; k < 7; k++) if (S.rnd() < 0.42) S.sitOn(L, b, k);
      }
      S.plant(L, gx + 8.3, 24.6, y, { pot: M.pot, leaf: M.leaf, trunk: M.trunk, h: 2.3 });
    });
    // Distributori e cestini lungo la parete
    for (const x of [-79, 40, 79]) {
      S.soft(L, M.accent, 0.95, 1.9, 0.8, x, y + 0.95, 15.7, 0.05);
      S.sign((g, w, h) => {
        g.fillStyle = '#0d1420'; g.fillRect(0, 0, w, h);
        for (let r = 0; r < 5; r++) for (let k = 0; k < 6; k++) { g.fillStyle = ['#d9455b', '#f2c94c', '#3fa7d6', '#59b36a', '#f08a3c', '#e8e8ea'][(r * 5 + k * 3) % 6]; g.fillRect(w * (0.06 + k * 0.15), h * (0.06 + r * 0.19), w * 0.1, h * 0.13); }
      }, 0.72, 1.35, x, y + 1.12, 16.12, 0, { px: 160, key: 'vending' });
      S.solid(x - 0.48, x + 0.48, y, y + 1.9, 15.2, 16.1);
    }
  }

  /* ---------- Secondo piano: terrazza panoramica e mostra ---------- */
  buildDeck() {
    const S = this.S, M = this.M, L = 'f2', y = Y2;
    // Pavimento in legno lungo le vetrate
    const wood = S.lit(BM.panelWood(0x9a6d42, { nx: 1, ny: 8, size: 1.6, rough: 0.5, coat: 0.25, key: 'deck' }), 0.28);
    S.box(L, wood, -15.5, HW - 0.3, y, y + 0.012, 19.4, HD - 0.3);
    S.sign(wayfinding([{ icon: 'plane', text: 'Terrazza panoramica', sub: 'Vista su pista e piazzale' }]), 7.5, 0.95, 0, y + 3.5, 12.0, Math.PI, { px: 90, back: 0.08 });
    S.box(L, M.black, -3.85, 3.85, y + 2.98, y + 4.02, 12.01, 12.07);
    for (const e of [-3, 3]) S.cyl(L, M.steel, 0.015, 0.015, 1.2, e, y + 4.6, 12.04, { seg: 6 });
    // Binocoli sulla pista
    this.scopes = [];
    for (const x of [-11, -3.8, 3.8, 11, 24, 38]) {
      S.cyl(L, M.steel, 0.2, 0.24, 0.06, x, y + 0.03, 24.4, { seg: 20 });
      S.cyl(L, M.accent, 0.055, 0.075, 1.16, x, y + 0.6, 24.4, { seg: 16 });
      S.soft(L, M.black, 0.34, 0.2, 0.3, x, y + 1.3, 24.4, 0.06, 0, 0.12);
      for (const e of [-0.085, 0.085]) { S.cyl(L, M.black, 0.06, 0.075, 0.34, x + e, y + 1.27, 24.68, { seg: 16, rx: Math.PI / 2 + 0.12 }); S.cyl(L, M.chrome, 0.066, 0.066, 0.02, x + e, y + 1.25, 24.85, { seg: 16, rx: Math.PI / 2 + 0.12 }); }
      S.solid(x - 0.2, x + 0.2, y, y + 1.4, 24.15, 24.75);
      this.scopes.push({ x, z: 23.5 });
    }
    // Poltrone verso la pista e file di sedute
    const seat = { pad: M.leather, metal: M.steel, prefix: 'ap', place: 'airport' };
    for (const x of [-10.5, 10.5, 20, 31, 42, 53, 64, 75]) {
      const b = S.seats(L, x, 21.6, 0, 6, y, seat);
      for (let k = 0; k < 6; k++) if (S.rnd() < 0.3) S.sitOn(L, b, k);
    }
    for (const x of [-15, 15.5, 26, 47.5, 58.5, 69.5, 80]) S.plant(L, x, 21.6, y, { pot: M.pot, leaf: M.leaf, trunk: M.trunk, h: 1.9 });
    // Mostra «Storia del volo»: pannelli e modelli su piedistallo (i modelli li mette airfield.js)
    S.sign(shopSign('Spazio Volo', { sub: 'Mostra di modelli e livree · ingresso libero', icon: 'plane', ic: '#ffc72e', bg: '#12305e' }), 9, 1.2, 46, y + 3.6, 11.2, Math.PI, { px: 90, back: 0.1 });
    S.box(L, M.black, 41.4, 50.6, y + 2.95, y + 4.25, 11.22, 11.28);
    for (const e of [42, 50]) S.cyl(L, M.steel, 0.015, 0.015, 1.4, e, y + 4.9, 11.25, { seg: 6 });
    this.pedestals = [];
    [26, 38, 50, 62, 74].forEach((x, i) => {
      S.soft(L, M.white, 2.6, 0.9, 1.5, x, y + 0.45, 15.6, 0.06);
      S.box(L, M.led, x - 1.2, x + 1.2, y + 0.03, y + 0.06, 14.83, 14.86);
      S.solid(x - 1.3, x + 1.3, y, y + 0.92, 14.85, 16.35);
      for (const s of [-1, 1]) S.add(L, M.rail, new THREE.PlaneGeometry(1.4, 0.95), x + s * 1.25, y + 1.38, 15.6, 0, Math.PI / 2, 0);
      for (const s of [-1, 1]) S.add(L, M.rail, new THREE.PlaneGeometry(2.5, 0.95), x, y + 1.38, 15.6 + s * 0.7);
      S.add(L, M.rail, new THREE.PlaneGeometry(2.5, 1.4), x, y + 1.86, 15.6, -Math.PI / 2, 0, 0);
      const al = AIRLINES[i];
      S.sign((g, w, h) => { g.fillStyle = al.main; g.fillRect(0, 0, w, h); fitText(g, al.name, w / 2, h * 0.36, w * 0.9, h * 0.42, { align: 'center' }); fitText(g, tr('Bireattore di linea · scala 1:20'), w / 2, h * 0.75, w * 0.9, h * 0.22, { align: 'center', weight: 500, color: al.accent, font: '"Inter", sans-serif' }); }, 1.9, 0.46, x, y + 0.5, 14.83, Math.PI, { px: 130 });
      this.pedestals.push({ x, y: y + 0.92, z: 15.6, airline: al });
    });
  }

  /* ---------- Insegne direzionali e tabelloni ---------- */
  buildSigns() {
    const S = this.S, M = this.M;
    const hang = (L, items, w, x, y, z, { back = null, h = 0.72, top } = {}) => {
      S.box(L, M.black, x - w / 2 - 0.05, x + w / 2 + 0.05, y - h / 2 - 0.05, y + h / 2 + 0.05, z - 0.05, z + 0.05);
      S.sign(wayfinding(items), w, h, x, y, z - 0.06, Math.PI, { px: 90 });
      S.sign(wayfinding(back || items), w, h, x, y, z + 0.06, 0, { px: 90 });
      for (const e of [-w / 2 + 0.5, w / 2 - 0.5]) S.cyl(L, M.steel, 0.014, 0.014, top - y - h / 2, x + e, (top + y + h / 2) / 2, z, { seg: 6 });
    };
    hang('f0', [{ arrow: 'left', icon: 'bag', text: 'Check-in', badge: '1-13' }, { arrow: 'up', icon: 'depart', text: 'Partenze', sub: 'Uscite 1-4 · Negozi' }, { arrow: 'right', icon: 'ticket', text: 'Biglietteria' }], 12, 0, 4.5, -20.5, { h: 0.86, top: roofY(5), back: [{ arrow: 'right', icon: 'bag', text: 'Check-in' }, { arrow: 'down', icon: 'exit', text: 'Uscita', sub: 'Taxi · Noleggi' }, { arrow: 'left', icon: 'ticket', text: 'Biglietteria' }] });
    hang('f0', [{ arrow: 'up', icon: 'lift', text: 'Ascensori' }, { arrow: 'right', icon: 'arrive', text: 'Arrivi', sub: 'Ritiro bagagli' }], 7, 0, 4.4, -4.6, { top: 5.05, back: [{ arrow: 'up', icon: 'exit', text: 'Uscita', sub: 'Taxi · Noleggi' }] });
    hang('f0', [{ arrow: 'right', icon: 'coffee', text: 'Bar' }, { icon: 'shop', text: 'Tabacchi' }], 6, 38, 4.4, -8.4, { top: roofY(40) });
    hang('f1', [{ arrow: 'left', icon: 'shop', text: 'Negozi', sub: 'Prodotti tipici · Profumeria' }, { arrow: 'up', icon: 'food', text: 'Ristorante', sub: 'Terrazza · 2° piano' }, { arrow: 'right', icon: 'security', text: 'Uscite 1-4', sub: 'Controlli' }], 11, 0, Y1 + 4.1, -4.6, { h: 0.8, top: roofY(4), back: [{ arrow: 'right', icon: 'shop', text: 'Negozi' }, { arrow: 'down', icon: 'exit', text: 'Uscita', sub: 'Piano terra' }, { arrow: 'left', icon: 'security', text: 'Uscite 1-4' }] });
    hang('f1', [{ arrow: 'left', badge: '1-2', icon: 'depart', text: 'Uscite' }, { arrow: 'right', badge: '3-4', icon: 'depart', text: 'Uscite' }], 8, 25, Y1 + 4.2, 17, { top: Y1 + 5.05, back: [{ icon: 'info', text: 'Buon viaggio' }] });
    hang('f2', [{ arrow: 'left', icon: 'food', text: 'Ristorante', sub: 'Vista pista' }, { arrow: 'right', icon: 'plane', text: 'Spazio Volo', sub: 'Mostra' }], 8, 0, Y2 + 4.1, 17.4, { top: roofY(3), back: [{ arrow: 'down', icon: 'exit', text: 'Uscita', sub: 'Piano terra' }, { icon: 'lift', text: 'Ascensori' }] });
    // Tabelloni delle partenze e degli arrivi sospesi nella hall, copie ai piani
    const dep = this.depBoard = new BoardScreen(S, 1024, 512, { key: () => this.fidsKey('dep'), draw: (g, w, h) => this.drawFids(g, w, h, 'dep'), every: 1.2, reach: 80 });
    const arr = this.arrBoard = new BoardScreen(S, 1024, 512, { key: () => this.fidsKey('arr'), draw: (g, w, h) => this.drawFids(g, w, h, 'arr'), every: 1.2, reach: 80 });
    for (const [b, x] of [[dep, -20.5], [arr, 20.5]]) {
      b.panel('f0', 9, 4.5, x, 10.2, -11, Math.PI, 0.32);
      S.box('f0', M.black, x - 4.65, x + 4.65, 7.8, 12.6, -11.14, -10.86);
      for (const e of [-3.8, 3.8]) S.cyl('f0', M.steel, 0.025, 0.025, 5, x + e, 15, -11, { seg: 6 });
    }
    dep.panel('f1', 4.2, 2.1, 8.2, Y1 + 2.9, 14.8, Math.PI);
    dep.panel('f1', 4.4, 2.2, 45.6, Y1 + 2.9, 15.2, 0);
    dep.panel('f1', 4.4, 2.2, -47, Y1 + 2.9, 15.2, 0);
    arr.panel('f0', 4.2, 2.1, -13.9, 2.9, 17, Math.PI / 2);
  }

  /** Righe del tabellone: partenze o arrivi dalle fasce vicine a adesso. */
  fidsRows(kind) {
    const now = this.now(), s0 = slotAt(now) - (kind === 'arr' ? 1 : 0), out = [];
    for (let s = s0; out.length < 8 && s < s0 + 12; s++) {
      const f = kind === 'dep' ? departure(this.cityId, s, this.override) : arrival(this.cityId, s);
      const left = f.at - now;
      if (kind === 'dep' ? left < -2 : left < -16) continue;
      let status, tone;
      if (kind === 'dep') {
        if (left <= 0) { status = 'Partito'; tone = '#8b93a0'; } else if (left <= BOARD_TO) { status = 'Uscita chiusa'; tone = '#ff6b5e'; } else if (left <= 8) { status = 'Ultima chiamata'; tone = '#ff9d3c'; } else if (left <= BOARD_FROM) { status = 'Imbarco'; tone = '#5fe08a'; } else { status = 'In orario'; tone = '#dfe5ee'; }
      } else if (left > 3) { status = 'In orario'; tone = '#dfe5ee'; } else if (left > 0) { status = 'In atterraggio'; tone = '#ffc72e'; } else { status = 'Atterrato'; tone = '#5fe08a'; }
      out.push({ ...f, status, tone });
    }
    return out;
  }

  fidsKey(kind) {
    return `${Math.floor(this.now())}|${tr('Partenze')}|${this.override ? this.override.slot : ''}|${kind}`;
  }

  drawFids(g, w, h, kind) {
    const dep = kind === 'dep', rows = this.fidsRows(kind);
    g.fillStyle = '#0b1320'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#12305e'; g.fillRect(0, 0, w, 74);
    pictogram(g, dep ? 'depart' : 'arrive', 46, 37, 50, '#ffc72e');
    fitText(g, tr(dep ? 'Partenze' : 'Arrivi'), 86, 40, 420, 44, { weight: 700 });
    fitText(g, clockOf(this.now()), w - 26, 40, 200, 44, { align: 'right', color: '#ffc72e', weight: 700 });
    const cols = [[26, tr('Ora')], [130, tr('Volo')], [280, tr(dep ? 'Destinazione' : 'Provenienza')], [668, tr(gateWord())], [768, tr('Stato')]];
    for (const [x, t] of cols) fitText(g, t, x, 98, 260, 20, { weight: 500, color: '#8fa3c0', font: '"Inter", sans-serif' });
    rows.forEach((r, i) => {
      const y = 136 + i * 47;
      if (i % 2 === 0) { g.fillStyle = 'rgba(255,255,255,0.045)'; g.fillRect(12, y - 22, w - 24, 44); }
      const mine = dep && this.override && this.override.slot === r.slot;
      if (mine) { g.fillStyle = 'rgba(255,199,46,0.18)'; g.fillRect(12, y - 22, w - 24, 44); }
      fitText(g, clockOf(r.at), 26, y, 96, 30, { color: '#ffffff' });
      fitText(g, r.number, 130, y, 140, 26, { color: r.airline.accent === '#ffffff' ? '#ffb3bd' : r.airline.accent, weight: 500 });
      fitText(g, tr(getCity(dep ? r.to : r.from).city), 280, y, 370, 30, { color: mine ? '#ffc72e' : '#ffffff' });
      fitText(g, String(r.gate), 692, y, 60, 30, { align: 'center', color: '#ffc72e' });
      fitText(g, tr(r.status), 768, y, w - 790, 26, { color: r.tone, weight: 500 });
    });
  }

  /** Volo assegnato adesso all'uscita i: la prossima partenza da quella piazzola. */
  gateFlight(i) {
    const now = this.now();
    let s = slotAt(now);
    while ((((s % 4) + 4) % 4) !== i || s * 30 + 5 - now < 0) s++;
    return departure(this.cityId, s, this.override);
  }

  gateKey(i) {
    const f = this.gateFlight(i), left = f.at - this.now();
    return `${f.slot}|${f.to}|${left <= BOARD_TO ? 3 : left <= BOARD_FROM ? 2 : 1}|${tr('Imbarco')}`;
  }

  drawGate(g, w, h, i) {
    const f = this.gateFlight(i), left = f.at - this.now(), on = left <= BOARD_FROM && left > BOARD_TO;
    g.fillStyle = '#0b1320'; g.fillRect(0, 0, w, h);
    g.fillStyle = f.airline.main; g.fillRect(0, 0, w, 10);
    fitText(g, `${clockOf(f.at)}  ${f.number}`, 16, 36, w - 32, 30, { color: '#ffc72e' });
    fitText(g, tr(getCity(f.to).city), 16, 76, w - 32, 40, { weight: 700 });
    fitText(g, tr(on ? 'Imbarco in corso' : left <= BOARD_TO ? 'Uscita chiusa' : 'In attesa dell\'imbarco'), 16, 110, w - 32, 22, { color: on ? '#5fe08a' : '#aab6c8', weight: 500 });
  }

  /* ---------- Viaggiatori ---------- */
  buildPeople() {
    const S = this.S, M = this.M;
    // Code ai banchi, gente davanti ai tabelloni e ai totem
    for (const [cx, k] of [[-61.1, 5], [-35.3, 5]]) {
      for (let i = 0; i < k; i++) S.person('f0', cx - 2 + (i % 3) * 1.9, 0, -2.9 + Math.floor(i / 3) * 1.5, (S.rnd() - 0.5) * 0.7, { state: i % 3 === 1 ? 'phone' : 'auto' });
    }
    for (const c of this.checkinAt.slice(0, 5)) S.person('f0', c.x - 0.2, 0, 1.9, 0, { state: 'auto' });
    for (const [x, z, r, st] of [[-20, -18.6, 0.1, 'auto'], [-18.6, -18.2, -0.2, 'auto'], [21, -19.4, 0.1, 'phone'], [-32, -16.4, 0, 'auto'], [-27.2, -13.2, Math.PI, 'phone'], [20.2, -17.6, -0.5, 'auto'], [18.6, 1.1, 0, 'auto'], [28, 21.6, Math.PI, 'auto'], [24.5, 21.5, Math.PI, 'phone'], [34.6, 21.5, Math.PI, 'auto'], [9, 22.6, 0, 'call']]) S.person('f0', x, 0, z, r, { state: st });
    // Sedute nella hall
    const seat = { pad: M.leather, metal: M.steel, prefix: 'ap', place: 'airport' };
    for (const [x, z, f, n] of [[-63, -22.6, 0, 8], [-52, -22.6, 0, 8], [52, -22.6, 0, 8], [63, -22.6, 0, 8], [57.5, -14.6, Math.PI, 8], [6, 22.8, 0, 6]]) {
      const b = S.seats('f0', x, z, f, n, 0, seat);
      for (let k = 0; k < n; k++) if (S.rnd() < 0.4) S.sitOn('f0', b, k);
    }
    for (const [x, z] of [[-70, -22.4], [-45.6, -22.4], [45.6, -22.4], [69.6, -22.4], [-57.5, -22.4], [57.5, -22.4], [12.6, 22.4], [-12.6, 22.4]]) S.plant('f0', x, z, 0, { pot: M.pot, leaf: M.leaf, trunk: M.trunk, h: 3.1 });
    for (const [x, z, r, st] of [[-6.4, -4.2, 0.4, 'phone'], [10.8, -4.6, 2.9, 'auto'], [21.5, -3.2, 0.3, 'auto'], [24, -3.4, -0.2, 'phone'], [27.4, 4.6, 0, 'auto'], [30.4, 11.6, 0, 'auto']]) S.person('f1', x, Y1, z, r, { state: st });
    for (const [x, z, r, st] of [[-7.4, 24.2, 0, 'auto'], [7.4, 24.4, 0.1, 'phone'], [31, 24.6, -0.1, 'auto'], [32, 24.5, 0.2, 'auto'], [38.6, 17.6, Math.PI, 'auto'], [60.4, 17.7, Math.PI, 'phone'], [46, 24.6, 0, 'auto']]) S.person('f2', x, Y2, z, r, { state: st });
    // Passanti con il trolley: dall'ingresso ai banchi, alle scale mobili, tra i negozi
    const H = 0, up = { belt: 0.6 };
    S.walker('f0', [{ x: 0.9, y: H, z: -28.5, wait: 3 }, { x: 0.9, y: H, z: -21 }, { x: -20, y: H, z: -9.6 }, { x: -34.6, y: H, z: -8.4 }, { x: -48.5, y: H, z: -8.2, wait: 9, face: 0 }, { x: -34, y: H, z: -9.4 }, { x: -9, y: H, z: -21.4 }, { x: -0.8, y: H, z: -22 }]);
    S.walker('core', [{ x: 2.36, y: H, z: -21.4 }, { x: 2.36, y: H, z: -18.4 }, { x: 2.36, y: H, z: -17.4, ...up }, { x: 2.36, y: Y1, z: -6.95, ...up }, { x: 2.36, y: Y1, z: -5.6, ...up }, { x: 5.8, y: Y1, z: -3.8 }, { x: 10.6, y: Y1, z: -3.4, wait: 5, face: 2.6 }, { x: 4.6, y: Y1, z: -4.4 }, { x: -2.36, y: Y1, z: -5.5 }, { x: -2.36, y: Y1, z: -6.95, ...up }, { x: -2.36, y: H, z: -17.35, ...up }, { x: -2.36, y: H, z: -18.4, ...up }, { x: -2.4, y: H, z: -21.6 }]);
    S.walker('f0', [{ x: 41.2, y: H, z: -28.6, wait: 4 }, { x: 41.2, y: H, z: -21 }, { x: 33, y: H, z: -10 }, { x: 22, y: H, z: -6.4, wait: 7, face: 0 }, { x: 34, y: H, z: -11 }, { x: 42.8, y: H, z: -21 }], 1);
    S.walker('f1', [{ x: -9, y: Y1, z: -3.6 }, { x: -44, y: Y1, z: -3.4, wait: 6, face: 0 }, { x: -62, y: Y1, z: -3.4, wait: 7, face: 0 }, { x: -30, y: Y1, z: -4.6 }]);
    S.walker('f1', [{ x: 25, y: Y1, z: 16.6 }, { x: 2, y: Y1, z: 17.4 }, { x: -23, y: Y1, z: 16.4 }, { x: -29.4, y: Y1, z: 20.2, wait: 12, face: 0 }, { x: -20, y: Y1, z: 16.4 }, { x: 6, y: Y1, z: 16.6 }]);
    S.walker('f0', [{ x: 4, y: H, z: 20.6 }, { x: 20.6, y: H, z: 22.2, wait: 6, face: Math.PI }, { x: 10, y: H, z: 20 }, { x: 5.8, y: H, z: 6 }, { x: 5.6, y: H, z: -8 }, { x: 5.2, y: H, z: -21 }, { x: 1.6, y: H, z: -28.4, wait: 5 }, { x: 5, y: H, z: -21 }, { x: 6, y: H, z: -6 }, { x: 5.6, y: H, z: 7 }]);
    S.walker('f2', [{ x: 6, y: Y2, z: 13 }, { x: 30, y: Y2, z: 18.2, wait: 6, face: 0 }, { x: 57, y: Y2, z: 18.4, wait: 6, face: Math.PI }, { x: 30, y: Y2, z: 18.4 }]);
  }

  /* ---------- Mappa ---------- */
  register() {
    const w = this.world, A = AIRPORT;
    w.mapData.zones = w.mapData.zones || [];
    w.mapData.zones.push(
      { x0: A.fence.x0, z0: 566, x1: A.fence.x1, z1: 688, color: '#3b4048' },
      { x0: A.x - 92, z0: 443, x1: A.x + 92, z1: 502, color: '#30343b' },
      { x0: A.x - 7, z0: 442, x1: A.x + 7, z1: 502, color: '#23262b' },
      { x0: A.x - 92, z0: 490, x1: A.x + 92, z1: 502, color: '#23262b' },
    );
    w.mapData.buildings.push({ x: A.x, z: A.z, w: HW * 2, d: HD * 2, district: 'middle' });
    w.mapData.landmarks.push({ x: A.x, z: A.z - HD - 6, type: 'airport', name: this.name });
    this.taxiDoor = { id: 'airport', type: 'airport', name: this.name, x: A.x + 10.5, z: A.z - HD - 8.2, nx: 0, nz: -1 };
  }

  update() {}

  dispose() {
    if (this.field && this.field.dispose) this.field.dispose();
  }
}

/** Planisfero stilizzato con le rotte che partono dalla città (biglietteria). */
function drawRoutes(g, w, h, from) {
  g.fillStyle = '#0d1c33'; g.fillRect(0, 0, w, h);
  const P = (lat, lon) => [((lon + 180) / 360) * w, ((82 - lat) / 142) * h];
  // Terre emerse: contorni semplificati dei continenti
  const land = [
    [[71, -156], [70, -128], [68, -95], [60, -95], [58, -80], [62, -75], [52, -56], [45, -65], [40, -74], [30, -81], [25, -81], [30, -90], [26, -97], [18, -95], [21, -87], [15, -84], [8, -78], [8, -83], [16, -96], [23, -107], [32, -117], [40, -124], [48, -125], [58, -137], [60, -150], [58, -158], [65, -168]],
    [[11, -72], [10, -62], [4, -51], [-5, -35], [-13, -39], [-23, -43], [-34, -53], [-39, -62], [-52, -69], [-55, -68], [-46, -75], [-30, -71], [-18, -71], [-5, -81], [2, -79], [8, -77]],
    [[36, -6], [37, 10], [32, 13], [31, 32], [12, 43], [11, 51], [-3, 41], [-15, 40], [-26, 33], [-34, 26], [-34, 18], [-17, 12], [4, 9], [5, -5], [15, -17], [28, -12]],
    [[43, -9], [37, -8], [37, -1], [43, 5], [44, 9], [38, 16], [41, 18], [45, 13], [37, 22], [41, 29], [37, 36], [30, 34], [13, 44], [17, 55], [25, 57], [30, 49], [25, 62], [20, 72], [8, 77], [16, 82], [22, 90], [10, 98], [1, 104], [10, 107], [21, 108], [30, 122], [39, 118], [35, 127], [43, 132], [54, 140], [60, 160], [66, 178], [71, 150], [77, 105], [72, 70], [68, 45], [71, 26], [62, 5], [57, 8], [54, 12], [52, 4], [48, -4]],
    [[-12, 131], [-11, 142], [-20, 149], [-33, 152], [-38, 147], [-35, 137], [-32, 125], [-34, 116], [-22, 114]],
    [[58, -5], [52, 1], [50, -5], [54, -3]], [[45, 142], [35, 140], [32, 131], [36, 136]], [[60, -45], [70, -22], [82, -30], [78, -70], [68, -53]], [[-1, 109], [6, 117], [-3, 115]], [[-15, 49], [-25, 46], [-20, 44]],
  ];
  g.fillStyle = '#27466f';
  for (const poly of land) { g.beginPath(); poly.forEach(([la, lo], i) => { const [x, y] = P(la, lo); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.closePath(); g.fill(); }
  const [x0, y0] = P(from.lat, from.lon);
  const ids = ['newyork', 'tokyo', 'rio', 'sydney', 'cairo', 'londra', 'mumbai', 'johannesburg', 'losangeles', 'seoul', 'buenosaires', 'mosca', 'lagos', 'madrid', 'reykjavik', 'istanbul', 'napoli', 'cdmx'];
  for (const id of ids) {
    const c = getCity(id);
    if (c.id === from.id) continue;
    const [x1, y1] = P(c.lat, c.lon), mx = (x0 + x1) / 2, my = Math.min(y0, y1) - Math.hypot(x1 - x0, y1 - y0) * 0.2;
    g.strokeStyle = 'rgba(255,199,46,0.7)';
    g.lineWidth = Math.max(1, h * 0.005);
    g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(mx, my, x1, y1); g.stroke();
    g.fillStyle = '#ffffff';
    g.beginPath(); g.arc(x1, y1, h * 0.011, 0, 7); g.fill();
  }
  g.fillStyle = '#ff5b4a';
  g.beginPath(); g.arc(x0, y0, h * 0.022, 0, 7); g.fill();
}

export function buildAirport(world, tools) {
  return new Airport(world, tools);
}
