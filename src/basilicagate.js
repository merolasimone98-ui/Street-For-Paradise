// Sagrato dei monumenti visitabili in Piazza del Monumento: facciata scolpita (churchfront.js), portale con i battenti che
// si aprono all'orario di visita, padiglione della biglietteria con l'addetto, corsia con i cordoni di velluto, custode,
// pannello degli orari, visitatori. Alle moschee si entra gratis: al posto dei biglietti ci sono le informazioni e la
// scaffalatura per le scarpe. Costruito dopo la città senza usare il suo generatore casuale; biglietto e ingresso li
// gestisce visits.js (game.visits).
import * as THREE from 'three';
import { BASILICAS, VISIT_HOURS, visitPrice } from './basilicadata.js';
import { formatMoney } from './birthdata.js';
import { CITY_STYLE } from './landmarks.js';
import { BigSite } from './bigbuild.js';
import { BM, fitText, panoramicGlass, pictogram, shopSign } from './bigmat.js';
import { PBR, softBox } from './pbrtex.js';
import { buildChurchFront } from './churchfront.js';
import { swingLeaves } from './frontkit.js';
import { MOBILE } from './settings.js';
import { tr } from './i18n.js';

/** Aperto ai visitatori (l'ultimo ingresso è mezz'ora prima della chiusura). */
export const visitOpen = (hour) => hour >= VISIT_HOURS[0] && hour < VISIT_HOURS[1] - 0.5;
export const hoursText = () => `${VISIT_HOURS[0]}:00 – ${VISIT_HOURS[1]}:00`;

/** Cordoni di velluto su colonnine d'ottone, lungo z. */
function ropes(S, L, M, x, z0, z1, n = 3) {
  const step = (z1 - z0) / n;
  for (let i = 0; i <= n; i++) {
    const z = z0 + step * i;
    S.cyl(L, M.brass, 0.15, 0.17, 0.03, x, 0.115, z, { seg: 24 });
    S.cyl(L, M.brass, 0.024, 0.024, 0.86, x, 0.55, z, { seg: 12 });
    S.cyl(L, M.brass, 0.042, 0.042, 0.05, x, 0.93, z, { seg: 14 });
    S.add(L, M.brass, new THREE.SphereGeometry(0.044, 14, 10), x, 0.99, z);
    if (i === n) break;
    const c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(x, 0.92, z), new THREE.Vector3(x, 0.52, z + step / 2), new THREE.Vector3(x, 0.92, z + step));
    S.add(L, M.velvet, new THREE.TubeGeometry(c, 14, 0.026, 8), 0, 0, 0);
  }
  S.solid(x - 0.06, x + 0.06, 0, 1.05, z0, z1);
}

/** Padiglione di vetro e bronzo con il bancone verso la piazza (+z). Ritorna { x, z } davanti allo sportello. */
function pavilion(S, M, { x, z, title, sub, icon, lines }) {
  const L = 'facciata', D = 'dettagli', w = 2.35, d = 1.55, H = 2.85, zf = z + d;
  S.box(L, M.stone, x - w - 0.3, x + w + 0.3, -0.05, 0.1, z - d - 0.3, zf + 0.75);
  S.solid(x - w - 0.3, x + w + 0.3, -0.3, 0.1, z - d - 0.3, zf + 0.75);
  // Zoccolo a listelli, piano di pietra, montanti di bronzo, vetri su quattro lati
  for (const [a, b, c, e] of [[x - w, x + w, zf - 0.1, zf], [x - w, x - w + 0.1, z - d, zf], [x + w - 0.1, x + w, z - d, zf], [x - w, x + w, z - d, z - d + 0.1]]) S.box(L, M.slats, a, b, 0.1, 1, c, e);
  S.soft(L, M.top, w * 2 + 0.12, 0.06, 0.62, x, 1.03, zf - 0.14, 0.02);
  S.box(L, M.led, x - w + 0.1, x + w - 0.1, 0.16, 0.185, zf + 0.002, zf + 0.012);
  for (const px of [-w + 0.05, -0.78, 0.78, w - 0.05]) for (const pz of [zf - 0.05, z - d + 0.05]) S.box(L, M.bronze, x + px - 0.04, x + px + 0.04, 0.1, H, pz - 0.05, pz + 0.05);
  for (const s of [-1, 1]) S.box(L, M.bronze, x + s * (w - 0.05) - 0.04, x + s * (w - 0.05) + 0.04, 0.1, H, z - 0.05, z + 0.05);
  S.add(L, M.glass, new THREE.PlaneGeometry(1.5, H - 1.06), x - 1.55, (H + 1.06) / 2, zf - 0.05);
  S.add(L, M.glass, new THREE.PlaneGeometry(1.5, H - 1.06), x + 1.55, (H + 1.06) / 2, zf - 0.05);
  S.add(L, M.glass, new THREE.PlaneGeometry(1.5, H - 1.95), x, (H + 1.95) / 2, zf - 0.05); // sportello: vetro alzato
  for (const s of [-1, 1]) S.add(L, M.glass, new THREE.PlaneGeometry(d * 2 - 0.1, H - 1), x + s * (w - 0.05), (H + 1) / 2, z, 0, Math.PI / 2, 0);
  // Tetto con la gronda illuminata e l'insegna sui due fronti
  S.soft(L, M.roof, w * 2 + 1.1, 0.2, d * 2 + 1.5, x, H + 0.12, z + 0.2, 0.05);
  S.box(L, M.led, x - w - 0.36, x + w + 0.36, H + 0.0, H + 0.035, zf + 0.56, zf + 0.62);
  S.box(L, M.led, x - w + 0.3, x + w - 0.3, H - 0.03, H + 0.02, z - 0.06, z + 0.06);
  S.box(L, M.bronze, x - 1.95, x + 1.95, H + 0.26, H + 0.96, zf + 0.42, zf + 0.54);
  for (const s of [1, -1]) S.sign(shopSign(title, { bg: '#4a1220', fg: '#f6e6bf', ic: '#f0c35a', icon, sub }), 3.8, 0.6, x, H + 0.61, zf + 0.48 + s * 0.065, s > 0 ? 0 : Math.PI, { px: 130, key: `sagrato:${title}` });
  // Parete di fondo con il manifesto, tariffe, scrivania dell'addetto
  S.box(L, M.panel, x - w + 0.1, x + w - 0.1, 1, H, z - d + 0.02, z - d + 0.1);
  S.sign((g, pw, ph) => {
    const bg = g.createLinearGradient(0, 0, 0, ph); bg.addColorStop(0, '#241016'); bg.addColorStop(1, '#3d1620'); g.fillStyle = bg; g.fillRect(0, 0, pw, ph);
    g.strokeStyle = 'rgba(240,195,90,0.7)'; g.lineWidth = ph * 0.008; g.strokeRect(ph * 0.03, ph * 0.03, pw - ph * 0.06, ph * 0.94);
    lines.forEach(([l, v], i) => { const y = ph * (0.24 + (i * 0.62) / Math.max(1, lines.length - 1)); fitText(g, l, pw * 0.05, y, pw * 0.56, ph * 0.13, { color: '#f3e4c4', weight: 500, font: '"Inter", sans-serif' }); fitText(g, v, pw * 0.95, y, pw * 0.32, ph * 0.15, { align: 'right', color: '#f0c35a' }); });
  }, 3.6, 1.3, x, 1.95, z - d + 0.112, 0, { px: 170 });
  S.soft(D, M.black, 0.5, 0.33, 0.035, x + 0.62, 1.32, zf - 0.34, 0.01, Math.PI - 0.35);
  S.box(D, M.bronze, x + 0.58, x + 0.66, 1.06, 1.2, zf - 0.38, zf - 0.32);
  S.soft(D, M.black, 0.09, 0.05, 0.17, x + 0.28, 1.09, zf - 0.02, 0.012, 0.3); // lettore di carte
  S.soft(D, M.white, 0.22, 0.17, 0.26, x - 0.62, 1.15, zf - 0.34, 0.02);
  for (let i = 0; i < 3; i++) { // pieghevoli della visita
    S.box(D, M.bronze, x - 2.1 + i * 0.26, x - 1.88 + i * 0.26, 1.06, 1.1, zf - 0.12, zf + 0.02);
    for (let k = 0; k < 4; k++) S.add(D, M.leaflet[i], new THREE.BoxGeometry(0.19, 0.27, 0.006), x - 1.99 + i * 0.26, 1.2, zf - 0.1 + k * 0.018, -0.22, 0, 0);
  }
  S.solid(x - w, x + w, 0, H, z - d, zf);
  S.cam(x - w - 0.5, x + w + 0.5, 0, H + 0.3, z - d - 0.4, zf + 0.5);
  S.lamp(x, 2.6, zf + 0.9);
  return { x, z: zf + 0.62 };
}

/** Pannello degli orari: lastra di bronzo con il testo illuminato. */
function totem(S, M, { x, z, name, rows, free }) {
  const L = 'facciata';
  S.box(L, M.stone, x - 0.85, x + 0.85, -0.05, 0.12, z - 0.3, z + 0.3);
  S.soft(L, M.bronze, 1.36, 2.34, 0.12, x, 1.28, z, 0.03);
  S.box(L, M.led, x - 0.62, x + 0.62, 2.35, 2.375, z + 0.062, z + 0.072);
  S.sign((g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#141a22'); bg.addColorStop(1, '#1f2732'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
    pictogram(g, 'info', w * 0.13, h * 0.075, w * 0.15, '#f0c35a');
    fitText(g, tr('Orari e visita'), w * 0.25, h * 0.078, w * 0.68, h * 0.045, { color: '#ffffff' });
    g.fillStyle = 'rgba(240,195,90,0.75)'; g.fillRect(w * 0.06, h * 0.13, w * 0.88, h * 0.004);
    fitText(g, tr(name), w * 0.06, h * 0.185, w * 0.88, h * 0.05, { color: '#f6e6bf' });
    rows.forEach(([l, v], i) => { const y = h * (0.28 + i * 0.085); fitText(g, tr(l), w * 0.06, y, w * 0.55, h * 0.03, { color: 'rgba(255,255,255,0.78)', weight: 500, font: '"Inter", sans-serif' }); fitText(g, v, w * 0.94, y, w * 0.36, h * 0.034, { align: 'right', color: '#ffffff' }); g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(w * 0.06, y + h * 0.036, w * 0.88, h * 0.002); });
    ['Spalle e ginocchia coperte', free ? 'Si entra senza scarpe' : 'Niente cibo né bevande', 'Voce bassa: qui si prega'].forEach((t, i) => { const y = h * (0.72 + i * 0.07); g.fillStyle = '#f0c35a'; g.beginPath(); g.arc(w * 0.085, y, w * 0.014, 0, 7); g.fill(); fitText(g, tr(t), w * 0.13, y, w * 0.8, h * 0.028, { color: 'rgba(255,255,255,0.85)', weight: 500, font: '"Inter", sans-serif' }); });
  }, 1.24, 2.2, x, 1.28, z + 0.064, 0, { px: 260 });
  S.solid(x - 0.7, x + 0.7, 0, 2.5, z - 0.1, z + 0.1);
  S.lamp(x, 2.2, z + 1);
}

/** Scaffale delle scarpe accanto all'ingresso della moschea. */
function shoeRack(S, M, x, y, z) {
  const L = 'dettagli', w = 1.5, cols = [0x2b2b2e, 0x6a4a32, 0xd8d5cc, 0x34506e, 0x8a2f34, 0x4c5a42];
  for (const e of [-1, 1]) S.box(L, M.wood, x + e * w - 0.03, x + e * w + 0.03, y, y + 1.3, z - 0.19, z + 0.19);
  S.box(L, M.wood, x - w, x + w, y, y + 1.3, z - 0.21, z - 0.19);
  const mats = cols.map((c) => PBR.leather(c, { rep: 8, rough: 0.6 }));
  for (let j = 0; j < 4; j++) {
    S.box(L, M.wood, x - w, x + w, y + 0.06 + j * 0.31, y + 0.09 + j * 0.31, z - 0.19, z + 0.19);
    for (let i = 0; i < 8; i++) if (S.rnd() < 0.72 && j < 4) for (const k of [-0.05, 0.05]) { const sx = x - w + 0.2 + i * 0.37 + k, m = mats[Math.floor((i * 7 + j * 5) % 6)]; if (j === 3 && i > 5) continue; S.add(L, m, softBox(0.085, 0.07, 0.26, 0.03, 2), sx, y + 0.125 + j * 0.31, z); S.add(L, m, softBox(0.08, 0.06, 0.12, 0.028, 2), sx, y + 0.17 + j * 0.31, z - 0.06); }
  }
  S.box(L, M.wood, x - w, x + w, y + 1.27, y + 1.3, z - 0.2, z + 0.2);
  S.solid(x - w, x + w, y, y + 1.3, z - 0.22, z + 0.2);
}

/**
 * Costruisce facciata e sagrato del monumento della città (se è una chiesa visitabile) e registra la porta 'basilica'.
 * @returns {{ door: object, desk: object, site: BigSite } | null}
 */
export function buildBasilicaGate(world, P) {
  const city = world.city, B = BASILICAS[city.id];
  if (!B) return null;
  const S = new BigSite(world, { id: 'basilica', x: P.x, z: P.z, base: 0.05, seed: (world.seed ^ 0xba511ca) >>> 0, bounds: { x0: -30, x1: 30, z0: 0, z1: 40 } });
  const tier = S.quality.tier, k = (MOBILE ? 0.6 : 1) * (tier === 'low' ? 0.5 : tier === 'medium' ? 0.8 : 1);
  S.layer('dettagli').reach = 85 * k;
  const f = buildChurchFront(S, city.id, CITY_STYLE[city.id]);
  if (!f) return null;
  const free = !B.price, price = visitPrice(city), M = {
    bronze: PBR.metal(0x4b3826, { rough: 0.44, rep: 2 }), brass: PBR.brass(0xd9aa4a, { rough: 0.2 }), velvet: PBR.fabric(0x7c1424, { rep: 3 }),
    stone: f.M.steps, top: BM.marble(0x3b3430, 0x8d7a68, { size: 1.2, n: 1, rough: 0.2, key: 'banco', joint: 0 }), slats: BM.slats(0x6e4a30, { size: 0.9, n: 12, vertical: true, rough: 0.5 }),
    panel: BM.panelWood(0x5a3a28, { size: 1.6, nx: 2, ny: 1, rough: 0.45 }), wood: PBR.wood(0x7a5234, { rough: 0.55 }), black: BM.paint(0x17191c, { rough: 0.35 }), white: BM.paint(0xd8d6cf, { rough: 0.5 }),
    roof: PBR.metal(0x54402c, { rough: 0.5, rep: 1 }), glass: panoramicGlass({ tint: 0xdfe9ea, opacity: 0.12 }), led: S.glow(BM.led(0xffe0ae, 0.6), 0.6, 2.4),
    leaflet: [0x8a2430, 0xd9b25c, 0x3a5f86].map((c) => PBR.paper(c, { rough: 0.55 })),
  };
  // Padiglione a destra del sagrato, pannello degli orari a sinistra
  const bx = Math.max(f.half + 5.4, 9), bz = f.ahead + 2.9;
  const hours = hoursText(), last = `${VISIT_HOURS[1] - 1}:30`;
  const lines = free
    ? [[tr('Orario di visita'), hours], [tr('Ultimo ingresso'), last], [tr('Ingresso'), tr('gratuito')]]
    : [[tr('Biglietto d\'ingresso'), formatMoney(price)], [tr('Orario di visita'), hours], [tr('Domeniche e feste'), tr('gratis')]];
  const desk = pavilion(S, M, { x: bx, z: bz, title: free ? 'Informazioni' : 'Biglietteria', sub: B.name, icon: free ? 'info' : 'ticket', lines });
  const tx = -bx + 1.2, tz = bz + 0.4;
  totem(S, M, { x: tx, z: tz, name: B.name, free, rows: free ? [['Orario di visita', hours], ['Ultimo ingresso', last], ['Ingresso', tr('gratuito')]] : [['Orario di visita', hours], ['Ultimo ingresso', last], ['Biglietto d\'ingresso', formatMoney(price)], ['Domeniche e feste', tr('gratis')]] });
  for (const e of [-1, 1]) ropes(S, 'dettagli', M, e * 1.7, f.ahead + 0.5, f.ahead + 4.7);
  if (free) shoeRack(S, M, -(f.half + 2.3), f.floor, f.F + 0.55);

  // Persone: addetto, custode al portale, visitatori. Fuori orario non c'è nessuno
  const G = 'gente', dark = { shirt: 0x2a2d36, sleeves: 'long', pants: 0x1d1f25 };
  S.worker(G, { ...dark, shirt: 0x6d1f2c }, bx + 0.02, 0.1, bz + 0.72, 0);
  const guard = S.worker(G, dark, f.half + 0.85, f.floor, f.front + 0.75, -0.35);
  const face = Math.PI, z1 = f.ahead;
  const queue = [[0.35, z1 + 1.2, face], [-0.4, z1 + 2.6, face + 0.2], [0.45, z1 + 3.9, face - 0.15]];
  for (const [x, z, ry] of queue) S.person(G, x, 0, z, ry, { state: 'auto' });
  for (const [x, z, ry, state] of [[bx + 1.5, bz + 3, face + 0.25, 'auto'], [-4.6, z1 + 7, face - 0.2, 'phone'], [-5.8, z1 + 7.6, face + 0.15, 'auto'], [5.2, z1 + 8.4, face + 0.35, 'phone'], [tx + 0.9, tz + 1.7, face - 0.3, 'auto'], [-13.5, z1 + 5.4, 2.4, 'auto'], [-12.7, z1 + 6.3, -2.4, 'auto'], [15.5, z1 + 9.5, face - 0.5, 'phone']]) S.person(G, x, 0, z, ry, { state });
  S.layer(G).cast = false;

  // Serranda del padiglione e luce dello stato (aperto/chiuso)
  const shut = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.92, 0.04), M.slats);
  shut.position.set(bx, S.base + 1.5, bz + 1.5);
  const c = document.createElement('canvas'), g2 = c.getContext('2d'); c.width = 320; c.height = 80;
  const st = new THREE.CanvasTexture(c); st.colorSpace = THREE.SRGBColorSpace; st.userData.sign = true;
  const paint = (on) => { g2.fillStyle = '#0c0f13'; g2.fillRect(0, 0, 320, 80); g2.fillStyle = on ? '#4be08a' : '#ff6a5c'; g2.beginPath(); g2.arc(44, 40, 14, 0, 7); g2.fill(); fitText(g2, tr(on ? 'Aperto' : 'Chiuso'), 76, 43, 228, 46, { color: on ? '#4be08a' : '#ff6a5c' }); st.needsUpdate = true; };
  const state = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.27), new THREE.MeshBasicMaterial({ map: st, toneMapped: false }));
  state.position.set(bx, S.base + 2.36, bz + 1.56);
  S.layer('facciata').group.add(shut, state);
  let open = null;
  S.services.push((g, dt) => {
    const on = visitOpen(g.hour);
    if (on !== open) { open = on; paint(on); shut.visible = !on; S.layer(G).reach = on ? 130 * k : -1; }
    swingLeaves(S, dt, on, !S.near);
  });

  // Punti d'interazione e porta
  S.spot(desk.x, 0, desk.z, 1.5, (g) => g.visits.deskLabel(), (g) => g.visits.office());
  S.spot(tx, 0, tz + 0.9, 1.3, 'leggere orari e notizie sul monumento', (g) => g.visits.read());
  const x = P.x + f.door.x, y = S.base + f.floor;
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.68, 48), new THREE.MeshBasicMaterial({ color: 0xf0b43c, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(x, y + 0.02, P.z + f.front + 0.95);
  ring.renderOrder = 2;
  world.root.add(ring);
  world.doorRings.push(ring);
  // y = quota del pavimento davanti al portale (i pronai stanno in cima a una scalinata); stop = dove si ferma il taxi
  const door = { id: 'basilica-0', type: 'basilica', name: B.name, x, z: P.z + f.front - 0.75, nx: 0, nz: 1, y: y - 0.05, stop: { x: P.x, z: P.z + f.ahead + 7.5 } };
  world.doors.push(door);
  world.mapData.doors.push(door);
  S.finish();
  return { door, desk, guard, site: S, info: B };
}
