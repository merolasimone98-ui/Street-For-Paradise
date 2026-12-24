// Centro Civico (nord-ovest, in fondo alla strada x = −261): piazza lastricata con la Torre Civica dell'orologio, vasca
// d'acqua, parcheggio, Giardino dei Cittadini e i due palazzi moderni in cui si entra a piedi, senza caricamenti:
// il Comune (hallhouse.js, hallrooms.js) e l'Agenzia Assicurativa (agencyhouse.js). Le attività sono in townhall.js e
// insurance.js. Costruito dopo la città senza usare il suo RNG.
import * as THREE from 'three';
import { BigSite, modernMats } from './bigbuild.js';
import { BM, pictogram, fitText, wayfinding } from './bigmat.js';
import { PBR, softBox, canvasTexture } from './pbrtex.js';
import { Street, streetMats, totem, flatPaint, hedge, laneArrow, payStation, charger, LightPools, ParkedFleet } from './streetkit.js';
import { CIVIC } from './civicdata.js';
import { buildHallHouse } from './hallhouse.js';
import { buildAgencyHouse } from './agencyhouse.js';
import { audio } from './audio.js';
import { tr } from './i18n.js';

const G = 'ground', L = 'street', H = Math.PI / 2;
const R = -0.115, P = -0.106; // quote (locali) della strada e della pietra a filo
const RD = -16; // mezzeria della strada davanti ai palazzi (z = −492 nel mondo)
const AX = -43; // mezzeria della strada d'accesso (x = −261 nel mondo)
const GX = -78; // asse dell'Agenzia Assicurativa
const CARS = [0xdfe2e6, 0x23262b, 0x7d868f, 0x8d1f24, 0x1f3f77, 0xb9bec4, 0x34564a, 0xc9b27a];

export function buildCivicCenter(world) {
  const C = CIVIC.hall;
  const S = new BigSite(world, { id: 'civic', x: C.x, z: CIVIC.z1, flip: true, base: 0.14, seed: 6121, bounds: { x0: -35, x1: 35, z0: -3, z1: 45 } });
  const M = modernMats(S, { accent: 0x1c4c78, floor: 0xd8d1c2 }), K = streetMats(S);
  const civic = { S, name: tr('Centro Civico'), hall: null, agency: null, taxiDoors: [] };
  civic.hall = buildHallHouse(S, M, world);
  buildGround(S, K);
  const pools = [];
  buildTower(S, K, pools);
  buildSquare(S, M, K, pools);
  const parked = buildParking(S, M, K, pools);
  buildGarden(S, M, K, pools);
  new LightPools(S, G, pools, { color: 0xffd3a0, k: 0.4 });
  new ParkedFleet(S, L, parked);
  roadSign(S, M, K);
  S.finish();
  civic.agency = buildAgencyHouse(world);

  const w = world.mapData;
  w.zones = w.zones || [];
  w.zones.push(
    { x0: CIVIC.x0, z0: -544, x1: CIVIC.x1, z1: -442, color: '#4b4a45' },
    { x0: -341, z0: -484, x1: -270, z1: -444, color: '#33373d' },
    { x0: -252, z0: -484, x1: -190, z1: -444, color: '#3f5a3a' },
    { x0: CIVIC.roadX - 7, z0: -486, x1: CIVIC.roadX + 7, z1: -442, color: '#23262b' },
    { x0: CIVIC.turnW, z0: -498, x1: CIVIC.turnE, z1: -486, color: '#23262b' },
  );
  for (const b of [CIVIC.hall, CIVIC.agency]) w.buildings.push({ x: b.x, z: b.z, w: b.hw * 2, d: b.hd * 2, district: 'middle' });
  w.landmarks.push({ x: C.x, z: CIVIC.z1 + 4, type: 'townhall', name: civic.hall.name }, { x: CIVIC.agency.x, z: CIVIC.z1 + 4, type: 'insurance', name: civic.agency.name });
  civic.taxiDoors.push(
    { id: 'townhall', type: 'townhall', name: civic.hall.name, x: C.x, z: CIVIC.z1 + 7.6, nx: 0, nz: 1 },
    { id: 'insurance', type: 'insurance', name: civic.agency.name, x: CIVIC.agency.x, z: CIVIC.z1 + 7.6, nx: 0, nz: 1 },
  );
  civic.dispose = () => {};
  return civic;
}

/* =====================================================================
   Strade, piazza, marciapiedi
   ===================================================================== */
function buildGround(S, K) {
  S.layer(G).reach = Infinity;
  const asphalt = flatPaint(BM.asphalt(0x41444a, { key: 'asF' }), 2), lot = flatPaint(BM.asphalt(0x52565b, { key: 'asL', size: 7 }), 2);
  const white = K.paintW = flatPaint(new THREE.MeshStandardMaterial({ color: 0xc9c7bf, roughness: 0.68 }), 5);
  const stone = flatPaint(BM.pavers(0xc4bba9, { key: 'pavC', size: 3, nx: 3, ny: 6 }), 1), dark = flatPaint(BM.pavers(0x857d70, { key: 'pavD', size: 1.9 }), 4), granite = K.granite = flatPaint(BM.concrete(0xd2cec5, { key: 'kerbS', size: 2 }), 5);
  const pav = BM.pavers(0xb8b3a7, { key: 'pavA', size: 2.4 }), kerb = BM.concrete(0xd0cdc5, { key: 'kerb', size: 2 });
  const flat = (m, x0, x1, z0, z1, y = R) => S.flat(G, m, x0, x1, z0, z1, y);
  K.walk = (x0, x1, z0, z1, sides = 'ns') => {
    S.box(G, pav, x0, x1, -0.2, 0, z0, z1, { solid: true });
    if (sides.includes('n')) S.box(G, kerb, x0, x1, -0.2, 0.012, z1 - 0.2, z1 + 0.02);
    if (sides.includes('s')) S.box(G, kerb, x0, x1, -0.2, 0.012, z0 - 0.02, z0 + 0.2);
    if (sides.includes('w')) S.box(G, kerb, x1 - 0.2, x1 + 0.02, -0.2, 0.012, z0, z1);
    if (sides.includes('e')) S.box(G, kerb, x0 - 0.02, x0 + 0.2, -0.2, 0.012, z0, z1);
  };

  // Piazza in pietra a filo della strada, con le fasce scure che continuano il passo delle facciate
  flat(stone, -112, 41, RD + 6, 0, P);
  flat(stone, -56, -33, 0, 42, P);
  for (let x = -30; x <= 30; x += 6) if (Math.abs(x) > 7) flat(dark, x - 0.3, x + 0.3, RD + 6.2, -1.2, P);
  for (let x = GX - 18; x <= GX + 18; x += 6) if (Math.abs(x - GX) > 4) flat(dark, x - 0.3, x + 0.3, RD + 6.2, -1.2, P);
  flat(dark, -5.6, 5.6, RD + 6.2, -1.2, P);
  flat(dark, GX - 3, GX + 3, RD + 6.2, -1.2, P);
  for (const [x, w] of [[0, 5.6], [GX, 3]]) for (const e of [-1, 1]) flat(granite, x + e * w - 0.16, x + e * w + 0.16, RD + 6.2, -1.2, P);
  flat(granite, -112, 41, RD + 5.8, RD + 6.14, P);

  // Strada d'accesso, strada davanti ai palazzi e le due piazzole di inversione
  flat(asphalt, AX - 7, AX + 7, -66.4, RD - 6);
  flat(asphalt, -100, 26, RD - 6, RD + 6);
  for (const x of [26, -100]) { const d = new THREE.CircleGeometry(10.4, 44); d.rotateX(-H); S.add(G, flatPaint(BM.asphalt(0x41444a, { key: 'asF' }), 3), d, x, R + 0.001, RD); }
  const dash = (x0, x1, z0, z1) => flat(white, x0, x1, z0, z1);
  for (let z = -64; z < RD - 8; z += 6) dash(AX - 0.08, AX + 0.08, z, z + 3);
  for (const e of [-1, 1]) dash(AX + e * 6.6 - 0.07, AX + e * 6.6 + 0.07, -66, RD - 6);
  for (let x = -90; x < 16; x += 5) if (Math.abs(x + 1.3) > 5 && Math.abs(x + 1.3 - GX) > 4 && Math.abs(x + 1.3 - AX) > 8) dash(x, x + 2.6, RD - 0.07, RD + 0.07);
  for (const [a, b] of [[-93, AX - 7], [AX + 7, 19]]) dash(a, b, RD - 5.7, RD - 5.56);
  for (const [x, z, r] of [[AX - 2.8, -50, 0], [AX + 2.8, -42, Math.PI], [-20, RD + 2.8, H], [-62, RD + 2.8, H], [-20, RD - 2.8, -H], [-62, RD - 2.8, -H]]) laneArrow(S, G, white, x, z, R, r, 3.4);
  dash(AX + 0.6, AX + 6.4, -65.6, -65.1);
  dash(AX - 6.4, AX - 0.6, RD - 7.2, RD - 6.8);
  // Attraversamenti davanti ai due ingressi e all'incrocio
  for (const x of [0, GX]) for (let z = RD - 5.8; z < RD + 5.6; z += 1.05) dash(x - 2.4, x + 2.4, z, z + 0.52);
  for (let x = AX - 6.3; x < AX + 6; x += 1.05) dash(x, x + 0.52, RD - 11.4, RD - 8);

  // Marciapiedi a sud della strada (aperti all'ingresso del parcheggio) e lungo la strada d'accesso
  const z0 = RD - 9.4, z1 = RD - 6;
  K.walk(-88, AX - 7, z0, z1, 'nsw');
  K.walk(AX + 7, -31, z0, z1, 'nsew');
  K.walk(-23, 14.4, z0, z1, 'nsew');
  K.walk(AX - 9.6, AX - 7, -66, z0, 'w');
  K.walk(AX + 7, AX + 9.6, -66, z0, 'ew');

  // Parcheggio e giardino
  flat(lot, -33.4, 41, -66, z0);
  flat(lot, -31, -23, z0, z1);
  flat(stone, -114, AX - 9.6, -66, z0, P);
}

/* =====================================================================
   Torre Civica: quattro pilastri di travertino, un cuore di luce dietro le lamelle di bronzo, l'orologio e la campana
   ===================================================================== */
const TX = -44.5, TZ = 9.5, TH = 34;

function dialTexture() {
  return canvasTexture('civicDial', 512, (g, w) => {
    const c = w / 2;
    g.fillStyle = '#f4efe2'; g.fillRect(0, 0, w, w);
    g.strokeStyle = '#1c2230';
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2, big = i % 5 === 0;
      g.lineWidth = big ? 15 : 4;
      g.beginPath(); g.moveTo(c + Math.sin(a) * 236, c - Math.cos(a) * 236); g.lineTo(c + Math.sin(a) * (big ? 182 : 220), c - Math.cos(a) * (big ? 182 : 220)); g.stroke();
    }
  }, { srgb: true });
}

function buildTower(S, K, pools) {
  const l = 'shell', trav = BM.marble(0xc9bda5, 0x9d8c70, { size: 3.4, n: 2, key: 'trav', rough: 0.55, joint: 1.2, strength: 0.7 });
  const bronze = PBR.metal(0x7b5b38, { rough: 0.42 }), brass = PBR.brass(0xb8924e, { rough: 0.3 }), iron = BM.paint(0x1b2130, { rough: 0.4, metal: 0.4 });
  const core = S.glow(BM.led(0xffc98a, 0.1), 0.1, 0.95), box = (m, x0, x1, y0, y1, z0, z1, o) => S.box(l, m, TX + x0, TX + x1, y0, y1, TZ + z0, TZ + z1, o);
  // Basamento a due gradini, pilastri, cuore luminoso, lamelle
  box(trav, -3.9, 3.9, P, 0, -3.9, 3.9, { solid: true });
  box(trav, -3.4, 3.4, 0, 0.11, -3.4, 3.4, { solid: true });
  for (const a of [-1, 1]) for (const b of [-1, 1]) box(trav, a * 1.55, a * 2.75, 0.11, TH, b * 1.55, b * 2.75);
  S.solid(TX - 2.75, TX + 2.75, 0.1, TH, TZ - 2.75, TZ + 2.75);
  S.cam(TX - 2.8, TX + 2.8, 0, TH, TZ - 2.8, TZ + 2.8);
  box(core, -1.9, 1.9, 3.2, 26.4, -1.9, 1.9);
  for (let y = 3.4; y < 26.2; y += 0.42) for (const e of [-1, 1]) {
    box(bronze, -1.56, 1.56, y, y + 0.09, e * 2.05, e * 2.5);
    box(bronze, e * 2.05, e * 2.5, y, y + 0.09, -1.56, 1.56);
  }
  // Base in travertino con la targa, anello dell'orologio, cella campanaria
  box(trav, -2.5, 2.5, 0.11, 3.2, -2.5, 2.5);
  box(trav, -2.9, 2.9, 26.4, 27, -2.9, 2.9);
  box(trav, -2.62, 2.62, 27, 31.4, -2.62, 2.62);
  box(bronze, -2.98, 2.98, 31.4, 31.75, -2.98, 2.98);
  box(trav, -3, 3, TH, TH + 0.6, -3, 3);
  box(bronze, -2.2, 2.2, TH + 0.6, TH + 0.9, -2.2, 2.2);
  S.cyl(l, bronze, 0.03, 0.09, 6.4, TX, TH + 4, TZ, { seg: 8 });
  S.add(l, brass, new THREE.SphereGeometry(0.24, 18, 12), TX, TH + 2.4, TZ);
  // Campana
  const bell = new THREE.LatheGeometry([[0, 1.24], [0.2, 1.22], [0.36, 1.08], [0.42, 0.8], [0.5, 0.45], [0.66, 0.16], [0.78, 0]].reverse().map(([a, b]) => new THREE.Vector2(a, b)), 28);
  S.add(l, brass, bell, TX, 32.1, TZ);
  box(bronze, -1.7, 1.7, 33.4, 33.6, -0.12, 0.12);
  // Quadranti sui quattro lati e lancette
  const tex = dialTexture(), dial = S.glow(new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffeccb, roughness: 0.45 }), 0.06, 0.8);
  const hub = 29.2, sides = [0, 1, 2, 3].map((i) => i * H);
  for (const a of sides) {
    const s = Math.sin(a), c = Math.cos(a);
    S.add(l, dial, new THREE.CircleGeometry(1.86, 48), TX + s * 2.66, hub, TZ + c * 2.66, 0, a, 0, { uv: 'keep' });
    S.add(l, bronze, new THREE.TorusGeometry(1.92, 0.12, 10, 56), TX + s * 2.66, hub, TZ + c * 2.66, 0, a, 0);
    S.add(l, brass, new THREE.CylinderGeometry(0.13, 0.13, 0.14, 16).rotateX(H), TX + s * 2.74, hub, TZ + c * 2.74, 0, a, 0);
  }
  const hand = (len, w, off) => {
    const geo = softBox(w, len, 0.04, 0.012, 1);
    geo.translate(0, len / 2 - 0.26, 2.7 + off);
    const m = new THREE.InstancedMesh(geo, iron, 4);
    m.frustumCulled = false;
    S.layer(l).group.add(m);
    return m;
  };
  const hh = hand(1.32, 0.16, 0.03), mh = hand(1.84, 0.1, 0.07), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), fw = new THREE.Vector3(0, 0, 1), m4 = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3(TX, S.base + hub, TZ), q2 = new THREE.Quaternion();
  let last = -1, rung = null;
  const set = (mesh, ang) => { sides.forEach((a, i) => { q.setFromAxisAngle(up, a).multiply(q2.setFromAxisAngle(fw, -ang)); mesh.setMatrixAt(i, m4.compose(v, q, one)); }); mesh.instanceMatrix.needsUpdate = true; };
  set(hh, 0); set(mh, 0);
  S.services.push((g) => {
    const m = Math.floor(g.hour * 60);
    if (m === last || S.dist > 900) return;
    last = m;
    set(hh, ((g.hour % 12) / 12) * Math.PI * 2);
    set(mh, ((m % 60) / 60) * Math.PI * 2);
    // Allo scoccare dell'ora, di giorno, la torre suona
    const h = Math.floor(g.hour);
    if (rung !== null && rung !== h && h >= 8 && h <= 20 && S.dist < 110) audio.churchBells(Math.min(4, h % 12 || 12));
    rung = h;
  });
  // Iscrizione sulla base, faretti a terra che illuminano i pilastri
  const plate = (g, w, h) => { g.fillStyle = '#2a221a'; g.fillRect(0, 0, w, h); fitText(g, tr('Torre Civica'), w / 2, h * 0.36, w * 0.9, h * 0.34, { align: 'center', color: '#f0d9a4' }); fitText(g, tr('Il tempo di tutti'), w / 2, h * 0.72, w * 0.8, h * 0.2, { align: 'center', color: '#d9c49a', weight: 500 }); };
  S.sign(plate, 2.6, 0.9, TX, 1.7, TZ - 2.52, Math.PI, { px: 130, key: 'torre' });
  for (const a of [-1, 1]) for (const b of [-1, 1]) { S.cyl(l, K.lamp, 0.13, 0.13, 0.03, TX + a * 3.1, 0.125, TZ + b * 3.1, { seg: 16 }); pools.push([TX + a * 3.1, 0.1, TZ + b * 3.1, 2.6]); }
  S.lamp(TX, 5, TZ - 5, -2, 9);
}

/* =====================================================================
   Piazza: vasca con i getti, bandiere, sedute, lanterne, alberi ai lati (mai davanti agli ingressi)
   ===================================================================== */
function buildSquare(S, M, K, pools) {
  const x0 = -50.4, x1 = -38.6, z0 = -5.4, z1 = 3.4, cx = (x0 + x1) / 2;
  // Vasca: bordo di pietra dove ci si appoggia, specchio d'acqua scuro e cinque getti
  const rim = BM.concrete(0xcfcabf, { key: 'rim', size: 2.4 });
  for (const [a, b, c, d] of [[x0, x1, z0, z0 + 0.5], [x0, x1, z1 - 0.5, z1], [x0, x0 + 0.5, z0 + 0.5, z1 - 0.5], [x1 - 0.5, x1, z0 + 0.5, z1 - 0.5]]) S.box(L, rim, a, b, P, 0.34, c, d);
  S.solid(x0, x1, P, 0.38, z0, z1);
  const water = new THREE.MeshPhysicalMaterial({ color: 0x1d3d45, roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.25, bumpMap: ripples(), bumpScale: 0.5 });
  const pond = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 - 0.9, z1 - z0 - 0.9).rotateX(-H), water);
  pond.position.set(cx, S.base + 0.2, (z0 + z1) / 2);
  pond.receiveShadow = true;
  S.layer(L).group.add(pond);
  const jet = new THREE.LatheGeometry([[0.13, 0], [0.05, 0.25], [0.035, 0.75], [0.07, 0.95], [0.02, 1]].map(([a, b]) => new THREE.Vector2(a, b)), 10);
  const foam = new THREE.MeshStandardMaterial({ color: 0xdfeef2, transparent: true, opacity: 0.5, roughness: 0.25, depthWrite: false, side: THREE.DoubleSide });
  const jets = new THREE.InstancedMesh(jet, foam, 5), m4 = new THREE.Matrix4();
  jets.frustumCulled = false;
  S.layer(L).group.add(jets);
  const flow = (t) => { for (let i = 0; i < 5; i++) { const h = 1.5 - Math.abs(i - 2) * 0.32 + Math.sin(t * 2.3 + i * 1.3) * 0.1 + Math.sin(t * 7.1 + i) * 0.04; jets.setMatrixAt(i, m4.makeScale(1, h, 1).setPosition(cx + (i - 2) * 2, S.base + 0.2, -1)); } jets.instanceMatrix.needsUpdate = true; };
  flow(0);
  S.tick((t, dt, l, night, d) => { if (d > 90) return; water.bumpMap.offset.set(t * 0.03, t * 0.021); flow(t); });
  for (const x of [x0 + 0.24, x1 - 0.24]) S.box(L, K.lamp, x - 0.02, x + 0.02, 0.345, 0.36, z0 + 0.6, z1 - 0.6);
  pools.push([cx, 0.2, -1, 7]);

  // Bandiere davanti al Comune, dissuasori lungo la strada, totem dei due edifici
  for (const [i, c] of [[0xf4f4f2, 0x1c4c78, 0xf4f4f2], [0x1b3f94, 0x1b3f94, 0x1b3f94], [0x1c4c78, 0xf0b43c, 0x1c4c78]].entries()) Street.flag(S, L, K, 9.6 + i * 2.1, P, -4.6, c, 9.5);
  for (const [a, b] of [[-31, -5], [5, 14.6], [-71, -54], [GX + 7, GX + 3.6], [GX - 3.6, -88]]) Street.bollards(S, L, K, Math.min(a, b), RD + 6.8, Math.max(a, b), RD + 6.8, P, 2.1);
  totem(S, L, K, M, -8.4, -6.2, 'doc', 'Municipio', '#1c4c78', '#ffffff', 'Documenti e certificati');
  totem(S, L, K, M, GX + 5.4, -6.2, 'shield', 'Assicurazioni', '#0d6f63', '#ffffff', 'Polizze per ogni veicolo');

  // Sedute, fioriere basse, cestini, biciclette
  const seat = { prefix: 'cv', place: 'site' };
  for (const x of [-28, -21, 19, 27]) Street.bench(S, L, K, x, P, -3.4, Math.PI, { ...seat, len: 2.2 });
  for (const x of [-66, -90]) Street.bench(S, L, K, x, P, -3.4, Math.PI, { ...seat, len: 2.2 });
  for (const e of [-1, 1]) Street.bench(S, L, K, cx + e * 7.4, P, -1, -e * H, { ...seat, len: 1.9 });
  for (const [x, w] of [[-24.5, 3.4], [23, 4.4], [-13.6, 3.4], [-62, 3.6], [-94, 3.4]]) Street.planter(S, L, K, x, P, -3.4, w, 1);
  for (const x of [-17, 15.6, -57.4, -70]) Street.bin(S, L, K, x, P, -3.4);
  Street.recycle(S, L, K, 31.6, P, -3.2, Math.PI);
  Street.bikes(S, L, K, 37.6, P, -4, 6, 0);

  // Alberi: in fondo alla piazza dietro la torre, ai capi, e sul marciapiede opposto lontano dagli assi degli ingressi
  for (const [x, z, h] of [[-52.6, 18, 7], [-36.6, 18, 6.8], [-52.6, 26, 6.6], [-36.6, 26, 7], [-44.6, 23, 7.4], [-52.6, 34, 6.8], [-36.6, 34, 6.6], [-44.6, 32, 7]]) Street.tree(S, L, K, x, P, z, { h, r: 2.1 });
  hedge(S, L, K, -55.6, -33.6, 40.4, 41.4, P, 1.5);
  for (const [x, z] of [[38, 4], [38, 12], [-105, -4], [-107, 4]]) Street.tree(S, L, K, x, P, z, { h: 6.8, r: 2 });
  for (const x of [-29, -17, 9.4, -57.5, -66, -87]) Street.tree(S, L, K, x, 0, RD - 8.4, { h: 6.2, r: 1.8 });
  for (const [x, z, f] of [[-48.6, 14.6, 0], [-40.4, 14.6, 0], [-48.6, 29, Math.PI], [-40.4, 29, Math.PI]]) Street.bench(S, L, K, x, P, z, f, seat);

  // Lampioni e lanterne
  for (const x of [-34.6, -25.4, -15.6, 15.6, 25.4, 34.6, -53.4, -61.6, -70, -86, -94.6]) Street.lantern(S, L, K, x, P, -8.2, { pools, r: 5 });
  for (const [x, z] of [[-55, 12], [-34.4, 12], [-55, 30], [-34.4, 30]]) Street.lantern(S, L, K, x, P, z, { pools, r: 5 });
  for (const x of [-82, -60, -34.4, -8, 12]) Street.lamp(S, L, K, x, 0, RD - 6.7, { h: 7.8, ry: 0, pools, r: 9 });
  for (const z of [-58, -42]) for (const e of [-1, 1]) Street.lamp(S, L, K, AX + e * 7.6, 0, z, { h: 7.8, ry: -e * H, pools, r: 8 });

  // Persone sulla piazza
  for (const [x, z, ry, state = 'auto'] of [[-6.8, -4.4, 0.4], [-7.6, -3.7, 2.4], [6.4, -7.4, -2.8, 'phone'], [-30.4, -5.6, 0.8], [-31.2, -4.9, -2.3], [-37.4, -6.4, 0.5, 'call'], [GX + 6.8, -3.6, -1.2], [GX + 5.9, -3.2, 1.9], [GX - 7.4, -5.2, 0.4, 'phone']]) S.person(L, x, P, z, ry, { state });
  for (const [b, i] of ownBenches(S).map((q, k) => [q, k])) if (i % 3 !== 1) S.sitOn(L, b, i % b.seats.length);
}
const ownBenches = (S) => S.world.benches.filter((q) => q.id.startsWith('cv') && q.local);

/** Increspature dell'acqua (rilievo). */
function ripples() {
  const t = canvasTexture('civicRipple', 256, (g, w, h, rnd) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      const x = rnd() * w, y = rnd() * h, r = 6 + rnd() * 22;
      g.strokeStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.13)' : 'rgba(0,0,0,0.13)';
      g.lineWidth = 2 + rnd() * 3;
      for (const ox of [0, -w, w]) for (const oy of [0, -h, h]) { g.beginPath(); g.ellipse(x + ox, y + oy, r, r * 0.42, 0.4, 0, 4.2); g.stroke(); }
    }
  }).clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 2.2);
  t.needsUpdate = true;
  return t;
}

/* =====================================================================
   Parcheggio
   ===================================================================== */
function buildParking(S, M, K, pools) {
  const parked = [], rn = S.rnd, white = K.paintW, w = 2.6;
  const row = (x0, n, z, dir, p, isl = []) => {
    const run = (a, b) => { if (b > a) Street.bays(S, G, white, x0 + w * a, z, b - a, w, 5, R + 0.002, { closed: dir }); };
    let from = 0;
    for (const i of [...isl, n]) { run(from, i); from = i + 1; }
    for (let i = 0; i < n; i++) {
      if (isl.includes(i) || rn() > p) continue;
      const q = rn();
      parked.push({ model: q < 0.5 ? 'utilitaria' : q < 0.8 ? 'berlina' : q < 0.96 ? 'suv' : 'sportiva', color: CARS[Math.floor(rn() * CARS.length)], x: x0 + w * (i + 0.5) + (rn() - 0.5) * 0.2, z: z + (rn() - 0.5) * 0.3, y: R, ry: (dir > 0) === (rn() < 0.8) ? 0 : Math.PI });
    }
  };
  // Ingresso a est (x −31…−23); due corsie est-ovest con gli stalli ai lati
  row(-20, 22, -28.2, 1, 0.42);
  row(-20, 22, -39.8, -1, 0.32, [7, 14]);
  row(-20, 22, -44.8, 1, 0.28, [7, 14]);
  row(-30, 26, -56.6, -1, 0.22);
  for (const i of [7, 14]) {
    const x = -20 + w * (i + 0.5);
    Street.bed(S, L, K, x - 1.15, x + 1.15, -47, -37.6, R, 0.2);
    Street.tree(S, L, K, x, R + 0.18, -39.6, { h: 6.2, r: 1.9, grate: false });
    Street.tree(S, L, K, x, R + 0.18, -45, { h: 5.8, r: 1.8, grate: false });
    Street.lamp(S, L, K, x, R + 0.18, -42.3, { h: 8, arms: 2, pools, r: 11 });
  }
  for (const [x, z, r] of [[-27, -27, 0], [-8, -34, H], [24, -34, H], [-8, -50.8, -H], [24, -50.8, -H], [39.2, -42, Math.PI], [-25, -44, 0]]) laneArrow(S, G, white, x, z, R + 0.002, r, 3);
  for (let i = 0; i < 4; i++) charger(S, L, K, M, -18.7 + i * 5.2, -25.9);
  payStation(S, L, K, M, 5, RD - 8.9);
  totem(S, L, K, M, -20.6, -23.4, 'parking', 'Parcheggio', '#1c5fb8', '#ffffff', 'Prima ora gratuita');
  for (let x = -33; x < 40; x += 14.6) { hedge(S, L, K, x, x + 12, -65.4, -64.4, R, 0.9); }
  for (let x = -26; x < 40; x += 14.6) Street.tree(S, L, K, x + 13.4, R, -62.4, { h: 6.4, r: 2 });
  for (const x of [-20, 6, 32]) Street.lamp(S, L, K, x, R, -61.4, { h: 7.8, ry: 0, pools, r: 9 });
  return parked;
}

/* =====================================================================
   Giardino dei Cittadini: quattro prati, siepi, alberi, e al centro una sfera armillare di bronzo
   ===================================================================== */
function buildGarden(S, M, K, pools) {
  const cx = -83.4, cz = -45.6, bronze = PBR.metal(0x86663e, { rough: 0.36 }), brass = PBR.brass(0xc09a52, { rough: 0.26 }), stone = BM.marble(0xc9bda5, 0x9d8c70, { size: 3.4, n: 2, key: 'trav', rough: 0.55, joint: 1.2, strength: 0.7 });
  const quads = [[-113, cx - 1.8, -65.4, cz - 1.8], [cx + 1.8, AX - 10.4, -65.4, cz - 1.8], [-113, cx - 1.8, cz + 1.8, RD - 10.2], [cx + 1.8, AX - 10.4, cz + 1.8, RD - 10.2]];
  const turf = flatPaint(BM.turf(0x4a7836, { key: 'turfC', size: 9 }), 2);
  quads.forEach(([x0, x1, z0, z1], i) => {
    const ex = i % 2 ? 1 : -1, ez = i > 1 ? 1 : -1; // verso l'esterno
    // Prato con l'angolo interno tagliato a quarto di cerchio attorno alla piazzetta
    const s = new THREE.Shape(), r = 7.6, a = Math.asin(1.8 / r), n = 12;
    const pt = (u, v) => [cx + ex * u, cz + ez * v];
    const far = [ex > 0 ? x1 - cx : cx - x0, ez > 0 ? z1 - cz : cz - z0], pts = [];
    for (let k = 0; k <= n; k++) { const t = a + ((H - 2 * a) * k) / n; pts.push(pt(Math.cos(t) * r, Math.sin(t) * r)); }
    pts.push(pt(1.8, far[1]), pt(far[0], far[1]), pt(far[0], 1.8));
    pts.forEach(([x, z], k) => (k ? s.lineTo(x, -z) : s.moveTo(x, -z)));
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: false }).rotateX(-H);
    S.add(L, turf, geo, 0, P, 0);
    // Siepe bassa lungo i lati esterni e aiuola fiorita verso il centro
    const X = (u) => cx + ex * u, Z = (v) => cz + ez * v, sb = (u0, u1, v0, v1, h) => hedge(S, L, K, Math.min(X(u0), X(u1)), Math.max(X(u0), X(u1)), Math.min(Z(v0), Z(v1)), Math.max(Z(v0), Z(v1)), P, h);
    sb(3.2, far[0] - 0.4, far[1] - 0.9, far[1] - 0.2, 0.75);
    sb(far[0] - 0.9, far[0] - 0.2, 3.2, far[1] - 1.4, 0.75);
    Street.planter(S, L, K, X(11.4), P, Z(3.2), 5, 0.9);
    for (const [u, v, h] of [[far[0] - 5, far[1] - 4.4, 7.2], [12, far[1] - 5.4, 6.4], [far[0] - 6, 6.4, 6.6]]) Street.tree(S, L, K, X(u), P + 0.06, Z(v), { h, r: 2.2, grate: false });
    // Panchina che guarda la scultura, lanterna
    const t = H / 2, bx = X(Math.cos(t) * 6.2), bz = Z(Math.sin(t) * 6.2);
    Street.bench(S, L, K, bx, P, bz, Math.atan2(cx - bx, cz - bz), { prefix: 'cv', place: 'site', len: 2 });
    Street.lantern(S, L, K, X(2.6), P, Z(7.8), { pools, r: 5 });
    Street.lantern(S, L, K, X(far[0] - 4), P, Z(2.7), { pools, r: 5 });
    Street.bin(S, L, K, X(7.8), P, Z(2.6));
  });
  // Sfera armillare su un piedistallo rotondo
  S.cyl(L, stone, 2, 2.1, 0.42, cx, P + 0.21, cz, { seg: 48 });
  S.cyl(L, stone, 0.52, 0.72, 1.3, cx, P + 1.07, cz, { seg: 28 });
  S.solid(cx - 1.7, cx + 1.7, P, P + 0.42, cz - 1.7, cz + 1.7);
  S.solid(cx - 0.6, cx + 0.6, P, 4.2, cz - 0.6, cz + 0.6);
  const ring = (r, t, rx, ry, m = bronze) => S.add(L, m, new THREE.TorusGeometry(r, t, 10, 64), cx, 2.9, cz, rx, ry, 0);
  ring(1.36, 0.05, H, 0); ring(1.36, 0.05, 0, 0); ring(1.36, 0.05, 0, H); ring(1.3, 0.035, H - 0.41, 0, brass); ring(0.98, 0.03, H - 0.41, 0.9);
  S.add(L, brass, new THREE.SphereGeometry(0.34, 26, 18), cx, 2.9, cz);
  S.cyl(L, bronze, 0.03, 0.03, 3.5, cx, 2.9, cz, { rz: 0.41, seg: 10 });
  S.cyl(L, bronze, 0.09, 0.16, 0.4, cx, 1.42, cz, { seg: 14 });
  pools.push([cx, P, cz, 7]);
  for (const [x, z] of [[-113.4, -26], [AX - 10.2, -26]]) wayPost(S, M, K, x, z);
  for (const [x, z, ry, state = 'auto'] of [[cx + 4.4, cz + 1.2, -1.2], [cx + 3.6, cz + 2, 2.2, 'phone'], [-100, cz - 0.6, 1.2]]) S.person(L, x, P, z, ry, { state });
}

/** Cartello del giardino. */
function wayPost(S, M, K, x, z) {
  for (const e of [-1, 1]) S.box(L, K.pole, x + e * 0.8 - 0.03, x + e * 0.8 + 0.03, P, 1.7, z - 0.03, z + 0.03);
  S.box(L, K.pole, x - 0.86, x + 0.86, 0.9, 1.72, z - 0.03, z + 0.03);
  S.solid(x - 0.86, x + 0.86, P, 1.72, z - 0.05, z + 0.05);
  S.sign((g, w, h) => { g.fillStyle = '#25442d'; g.fillRect(0, 0, w, h); fitText(g, tr('Giardino dei Cittadini'), w / 2, h * 0.38, w * 0.9, h * 0.3, { align: 'center' }); fitText(g, tr('Aperto dall\'alba al tramonto'), w / 2, h * 0.72, w * 0.84, h * 0.17, { align: 'center', color: '#cfe3c9', weight: 500 }); }, 1.6, 0.74, x, 1.31, z + 0.035, 0, { px: 150, key: 'giardino' });
}

/** Portale stradale all'ingresso: Comune e assicurazioni in fondo, centro città tornando indietro. */
function roadSign(S, M, K) {
  const x = AX + 8.4, z = -57, x1 = AX + 0.6;
  S.cyl(L, K.steel, 0.12, 0.16, 6.9, x, 3.45, z, { seg: 16 });
  for (const y of [5.5, 6.6]) S.box(L, K.steel, x1 - 0.1, x, y - 0.06, y + 0.06, z - 0.05, z + 0.05);
  S.solid(x - 0.17, x + 0.17, 0, 7, z - 0.17, z + 0.17);
  S.box(L, M.black, x1 - 0.1, x1 + 5.1, 5.2, 6.9, z - 0.09, z + 0.09);
  S.sign(wayfinding([{ icon: 'up', text: 'Centro città' }], { bg: '#0b5a35', ic: '#ffffff' }), 5, 1.6, x1 + 2.5, 6.05, z + 0.1, 0, { px: 80 });
  // Verso di chi arriva dalla città: sull'altro lato della strada
  const y0 = 5.2, w = 5, bx = AX - 8.4, b1 = AX - 0.6;
  S.cyl(L, K.steel, 0.12, 0.16, 6.9, bx, 3.45, z, { seg: 16 });
  for (const y of [5.5, 6.6]) S.box(L, K.steel, bx, b1 + 0.1, y - 0.06, y + 0.06, z - 0.05, z + 0.05);
  S.solid(bx - 0.17, bx + 0.17, 0, 7, z - 0.17, z + 0.17);
  S.box(L, M.black, b1 - 5.1, b1 + 0.1, y0, y0 + 1.7, z - 0.09, z + 0.09);
  S.sign((g, cw, ch) => {
    g.fillStyle = '#0c3f86'; g.fillRect(0, 0, cw, ch);
    pictogram(g, 'doc', ch * 0.5, ch * 0.5, ch * 0.58, '#ffffff');
    fitText(g, tr('Centro Civico'), ch * 0.95, ch * 0.34, cw - ch * 1.1, ch * 0.36, { weight: 700 });
    fitText(g, `${tr('Municipio')} · ${tr('Assicurazioni')} · ${tr('Parcheggio')}`, ch * 0.95, ch * 0.72, cw - ch * 1.1, ch * 0.21, { color: '#cfe0ff', weight: 500 });
  }, w, 1.6, b1 - 2.5, 6.05, z - 0.1, Math.PI, { px: 90 });
}
