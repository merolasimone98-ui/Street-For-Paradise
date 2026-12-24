// Primo piano del Comune: la Sala del Consiglio con i banchi a emiciclo, la Sala dei Matrimoni con l'arco di fiori e il
// pianerottolo con la grande veduta della città. Chiamato da hallhouse.js durante la costruzione del palazzo.
import * as THREE from 'three';
import { BM, wayfinding, fitText, frostedGlass } from './bigmat.js';
import { PBR, softBox, canvasTexture, PbrBatch } from './pbrtex.js';
import { unit } from './shopkit.js';
import { tr } from './i18n.js';

const L = 'f1', H = Math.PI / 2;

export function buildHallRooms(S, M, T, hall) {
  const { ZF, ZB, Y1, YR, AT } = hall.HH, top = YR - 0.1;
  const frost = frostedGlass(0xe7eef0, 0.42);
  for (const e of [-1, 1]) {
    // Parete di vetro sul ballatoio, con l'ingresso alla sala e lame di legno
    S.glassWall(L, { axis: 'z', at: e * AT, a0: ZF + 0.3, a1: ZB - 0.1, y0: Y1, y1: top, bay: 3, rows: [Y1 + 2.56], glass: M.rail, frame: T.bronze, gaps: [[16.2, 19.2, 2.5]] });
    for (let z = ZF + 1; z < ZB - 0.6; z += 0.62) if (z < 16 || z > 19.4) S.box(L, T.wood, e * (AT + 0.12), e * (AT + 0.34), Y1, top, z - 0.025, z + 0.025);
    S.add(L, frost, new THREE.PlaneGeometry(3, 0.4), e * AT, Y1 + 2.86, 17.7, 0, H, 0);
    S.box(L, M.black, e * (AT - 0.12), e * (AT - 0.06), Y1 + 2.56, Y1 + 3.1, 15.7, 19.7);
    S.sign(wayfinding([{ icon: 'crown', text: e > 0 ? 'Sala del Consiglio' : 'Sala dei Matrimoni' }], { bg: '#14202f', ic: '#f0c25a' }), 3.9, 0.5, e * (AT - 0.125), Y1 + 2.83, 17.7, -e * H, { px: 130 });
  }
  council(S, M, T, hall, top);
  weddings(S, M, T, hall, top);
  landing(S, M, T, hall);
}

/** Copie di un oggetto fatto di più materiali: una InstancedMesh per materiale. */
function copies(S, build, places) {
  const b = new PbrBatch();
  build(b);
  const tmp = new THREE.Group();
  b.build(tmp);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
  for (const m of [...tmp.children]) {
    const im = new THREE.InstancedMesh(m.geometry, m.material, places.length);
    places.forEach(([x, y, z, ry], i) => im.setMatrixAt(i, m4.compose(v.set(x, S.base + y, z), q.setFromAxisAngle(up, ry), one)));
    im.castShadow = im.receiveShadow = true;
    im.computeBoundingSphere();
    S.layer(L).group.add(im);
  }
}

/** Bandiera da interno: asta con la punta dorata e drappo che ricade in pieghe. */
function standingFlag(S, T, x, y, z, colors) {
  S.cyl(L, T.brass, 0.2, 0.24, 0.06, x, y + 0.03, z, { seg: 24 });
  S.cyl(L, T.brass, 0.016, 0.018, 2.5, x, y + 1.3, z, { seg: 10 });
  S.add(L, T.brass, new THREE.ConeGeometry(0.04, 0.16, 12), x, y + 2.62, z);
  colors.forEach((c, i) => {
    const g = new THREE.PlaneGeometry(0.2, 1.7, 8, 10), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const u = p.getX(k) / 0.2 + 0.5, v = 0.5 - p.getY(k) / 1.7; p.setX(k, p.getX(k) * (0.75 + v * 0.45) + (v - 0.5) * 0.04); p.setZ(k, Math.sin((u + i) * 5.2) * 0.05 * (0.4 + v)); }
    g.computeVertexNormals();
    const m = T[`cloth${c}`] || (T[`cloth${c}`] = S.lit(new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, side: THREE.DoubleSide }), 0.28));
    S.add(L, m, g, x + 0.12 + i * 0.17, y + 1.64, z + 0.02);
  });
}

/* ---------- Sala del Consiglio ---------- */
function council(S, M, T, hall, top) {
  const { ZF, ZB, Y1, AT, W } = hall.HH, cx = 23, cz = 27.2;
  S.flat(L, S.lit(BM.carpet(0xa0676a, { key: 'rugC' }), 0.3), AT + 0.06, W - 0.15, ZF + 0.25, ZB - 0.1, Y1 + 0.006);
  // Banchi a emiciclo: tre file divise in tre settori da due corridoi
  const sectors = [[33, 65], [73, 107], [115, 147]].map(([a, b]) => [(a * Math.PI) / 180, (b * Math.PI) / 180]), chairs = [];
  const seg = (r0, r1, a0, a1, h, mat, y) => {
    const s = new THREE.Shape();
    s.absarc(0, 0, r1, a0, a1, false);
    s.absarc(0, 0, r0, a1, a0, true);
    const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 16 });
    S.add(L, mat, g.rotateX(-H), cx, y, cz);
  };
  [6.3, 8.6, 10.9].forEach((r, row) => {
    for (const [a0, a1] of sectors) {
      seg(r, r + 0.045, a0, a1, 0.72, T.slatsV, Y1 + 0.03);
      seg(r - 0.05, r + 0.6, a0, a1, 0.045, T.wood, Y1 + 0.75);
      seg(r - 0.052, r - 0.03, a0, a1, 0.012, T.brass, Y1 + 0.74);
      const n = 3 + row, k = (a1 - a0) / n;
      for (let i = 0; i < n; i++) {
        const a = a0 + k * (i + 0.5), px = cx + Math.cos(a) * (r + 0.98), pz = cz - Math.sin(a) * (r + 0.98);
        chairs.push([px, Y1, pz, Math.atan2(cx - px, cz - pz)]);
        // Microfono a stelo con la spia, fogli
        const mx = cx + Math.cos(a) * (r + 0.16), mz = cz - Math.sin(a) * (r + 0.16);
        S.cyl(L, M.black, 0.045, 0.05, 0.03, mx, Y1 + 0.81, mz, { seg: 14 }); S.cyl(L, M.black, 0.006, 0.008, 0.3, mx, Y1 + 0.96, mz, { seg: 6, rx: 0.25 * Math.sin(a), rz: 0.25 * Math.cos(a) });
        if ((i + row) % 2) S.soft(L, T.paper, 0.21, 0.01, 0.29, cx + Math.cos(a + 0.03) * (r + 0.36), Y1 + 0.801, cz - Math.sin(a + 0.03) * (r + 0.36), 0.003, a + H);
      }
      // Collider: quattro corde per settore
      for (let i = 0; i < 4; i++) { const a = a0 + ((a1 - a0) * (i + 0.5)) / 4; S.solidY(cx + Math.cos(a) * (r + 0.55), Y1 + 0.45, cz - Math.sin(a) * (r + 0.55), ((a1 - a0) * (r + 0.55)) / 4, 0.9, 1.05, a + H); }
    }
  });
  const leather = S.lit(PBR.leather(0x7a2b2f), 0.22);
  copies(S, (b) => {
    b.add(leather, softBox(0.52, 0.1, 0.5, 0.04, 2), 0, 0.46, 0); b.add(leather, softBox(0.5, 0.62, 0.08, 0.035, 2), 0, 0.84, -0.25, -0.12);
    for (const e of [-1, 1]) { b.add(M.black, softBox(0.05, 0.04, 0.34, 0.015, 1), e * 0.29, 0.66, -0.02); b.add(M.black, new THREE.CylinderGeometry(0.012, 0.012, 0.22, 8), e * 0.29, 0.55, -0.02); }
    b.add(M.steel, new THREE.CylinderGeometry(0.03, 0.03, 0.38, 10), 0, 0.24, 0); b.add(M.steel, new THREE.CylinderGeometry(0.24, 0.27, 0.03, 24), 0, 0.02, 0);
  }, chairs);

  // Presidenza: pedana, tavolo, cinque poltrone, parete di legno con stemma, schermi e bandiere
  const yd = Y1 + 0.11;
  S.box(L, T.step, 17.4, 28.6, Y1, yd, 26, ZB - 0.1, { solid: true });
  S.box(L, T.wood, 19.4, 26.6, yd, yd + 0.74, 26.5, 26.56); for (const x of [19.4, 26.54]) S.box(L, T.wood, x, x + 0.06, yd, yd + 0.74, 26.5, 27.3);
  S.box(L, T.wood, 19.3, 26.7, yd + 0.74, yd + 0.8, 26.4, 27.35); S.box(L, T.brass, 19.3, 26.7, yd + 0.73, yd + 0.745, 26.39, 26.41);
  S.solid(19.4, 26.6, yd, yd + 0.8, 26.45, 27.3);
  S.add(L, hall.crestMat, new THREE.CircleGeometry(0.29, 32), cx, yd + 0.38, 26.49, 0, Math.PI, 0, { uv: 'keep' });
  const big = [0, 1, 2, 3, 4].map((i) => [cx + (i - 2) * 1.4, yd, 28.05, Math.PI]);
  copies(S, (b) => {
    b.add(leather, softBox(0.6, 0.12, 0.54, 0.05, 2), 0, 0.46, 0); b.add(leather, softBox(0.6, 0.98, 0.1, 0.045, 2), 0, 1.02, -0.27, -0.1);
    for (const e of [-1, 1]) { b.add(T.wood, softBox(0.06, 0.05, 0.44, 0.018, 1), e * 0.33, 0.7, 0); for (const z of [-0.19, 0.19]) b.add(T.wood, new THREE.BoxGeometry(0.045, 0.7, 0.045), e * 0.33, 0.35, z); }
  }, big);
  const seat = S.world.addBench('ch', S.wx(cx), S.base + yd, S.base + yd + 0.5, S.wz(28.05), S.wa(Math.PI), 0.7, 'site');
  seat.local = { x: cx, y: yd, z: 28.05, facing: Math.PI };
  S.box(L, T.slatsV, 15.4, 30.6, Y1, top, ZB - 0.16, ZB - 0.1);
  S.add(L, hall.crestMat, new THREE.CircleGeometry(1.05, 48), cx, Y1 + 3.5, ZB - 0.2, 0, Math.PI, 0, { uv: 'keep' });
  S.add(L, T.brass, new THREE.TorusGeometry(1.09, 0.06, 12, 56), cx, Y1 + 3.5, ZB - 0.2);
  standingFlag(S, T, 18.3, yd, 29.3, [0xf4f4f2, 0x1c4c78, 0xf4f4f2]); standingFlag(S, T, 27.3, yd, 29.3, [0x1c4c78, 0xe8c15a, 0x1c4c78]);
  for (const e of [-1, 1]) {
    S.soft(L, M.black, 2.9, 1.72, 0.08, cx + e * 5.4, Y1 + 3.2, ZB - 0.22, 0.02);
    S.sign((g, w, h) => {
      g.fillStyle = '#0b1522'; g.fillRect(0, 0, w, h);
      fitText(g, tr('Consiglio comunale'), w * 0.05, h * 0.12, w * 0.9, h * 0.11, { color: '#f0c25a' });
      fitText(g, tr(e < 0 ? 'Ordine del giorno' : 'Esito della votazione'), w * 0.05, h * 0.27, w * 0.9, h * 0.085, { weight: 500, color: '#c9d4e2' });
      if (e < 0) ['Nuovi alberi nei parchi', 'Piste ciclabili in centro', 'Orari dei musei la domenica', 'Festa della città'].forEach((t, i) => fitText(g, `${i + 1}. ${tr(t)}`, w * 0.05, h * (0.44 + i * 0.13), w * 0.9, h * 0.085, { weight: 500 }));
      else [['Favorevoli', 24, '#4fbf7a'], ['Contrari', 9, '#d9574f'], ['Astenuti', 3, '#8fa0b4']].forEach(([t, n, c], i) => { const y = h * (0.46 + i * 0.18); fitText(g, tr(t), w * 0.05, y, w * 0.26, h * 0.085, { weight: 500 }); g.fillStyle = '#1f3247'; g.fillRect(w * 0.34, y - h * 0.045, w * 0.5, h * 0.085); g.fillStyle = c; g.fillRect(w * 0.34, y - h * 0.045, (w * 0.5 * n) / 36, h * 0.085); fitText(g, String(n), w * 0.95, y, w * 0.08, h * 0.1, { align: 'right' }); });
    }, 2.76, 1.58, cx + e * 5.4, Y1 + 3.2, ZB - 0.265, Math.PI, { px: 170, key: `council${e}` });
  }
  // Lampadario a tre anelli e posti per il pubblico davanti alla vetrata
  for (const [r, y] of [[2.6, 9.7], [1.8, 9.3], [1, 8.95]]) { S.add(L, T.brass, new THREE.TorusGeometry(r, 0.05, 10, 72), cx, y, 18, H); S.add(L, M.led, new THREE.TorusGeometry(r, 0.035, 8, 72), cx, y - 0.05, 18, H); for (let k = 0; k < 3; k++) { const a = k * 2.094; S.cyl(L, M.steel, 0.006, 0.006, top - y, cx + Math.cos(a) * r, (top + y) / 2, 18 + Math.sin(a) * r, { seg: 5 }); } }
  for (const x of [17.2, 23, 28.8]) { const b = S.seats(L, x, 7, 0, 6, Y1, { pad: T.fabric, metal: M.steel, prefix: 'ch', place: 'site', pitch: 0.66 }); if (x !== 23) S.sitOn(L, b, 2); }
  S.box(L, T.brass, 14.4, 31.6, Y1 + 0.86, Y1 + 0.9, 8.38, 8.42); for (let x = 14.4; x <= 31.7; x += 1.72) S.cyl(L, T.brass, 0.018, 0.022, 0.88, x, Y1 + 0.44, 8.4, { seg: 10 });
  S.solid(14.4, 31.6, Y1, Y1 + 1.1, 8.34, 8.46);
  S.person(L, 14.2, Y1, 20.4, 1.2, { keep: true, look: { shirt: 0x1b2432, pants: 0x1b2432, sleeves: 'long' } });
}

/* ---------- Sala dei Matrimoni ---------- */
function weddings(S, M, T, hall, top) {
  const { ZF, ZB, Y1, AT, W } = hall.HH, cx = -23, rn = S.rnd;
  const ivory = S.lit(BM.plaster(0xece5d8, { key: 'ivory' }), 0.34), rug = S.lit(BM.carpet(0x8c2f3c, { key: 'rugW' }), 0.26), cloth = S.lit(PBR.fabric(0xf0ebe0), 0.32);
  const parquet = S.lit(BM.panelWood(0xb07a45, { key: 'parquet', size: 1.6, nx: 2, ny: 8, rough: 0.5 }), 0.3);
  parquet.envMapIntensity = 0.2;
  S.flat(L, parquet, -W + 0.15, -AT - 0.06, ZF + 0.25, ZB - 0.1, Y1 + 0.006);
  S.flat(L, rug, cx - 0.85, cx + 0.85, 7, 25.4, Y1 + 0.012);
  for (const e of [-1, 1]) S.box(L, T.brass, cx + e * 0.85 - 0.025, cx + e * 0.85 + 0.025, Y1, Y1 + 0.016, 7, 25.4);
  // Parete di fondo con specchiature e lo stemma, tavolo della cerimonia
  S.box(L, ivory, -31.6, -14.4, Y1, top, ZB - 0.18, ZB - 0.1);
  for (let i = 0; i < 5; i++) { const x = -29.9 + i * 3.45; if (i === 2) continue; for (const [a, b, c, d] of [[-1.3, 1.3, 0.3, 0.36], [-1.3, 1.3, 4.6, 4.66], [-1.3, -1.24, 0.3, 4.66], [1.24, 1.3, 0.3, 4.66]]) S.box(L, T.brass, x + a, x + b, Y1 + c, Y1 + d, ZB - 0.2, ZB - 0.18); }
  S.box(L, T.step, cx - 4, cx + 4, Y1, Y1 + 0.1, 25.4, ZB - 0.18, { solid: true });
  const yd = Y1 + 0.1;
  S.soft(L, cloth, 2.5, 0.72, 0.8, cx, yd + 0.36, 26.6, 0.03); S.box(L, T.wood, cx - 1.3, cx + 1.3, yd + 0.72, yd + 0.77, 26.15, 27.05); S.box(L, T.brass, cx - 1.24, cx + 1.24, yd + 0.05, yd + 0.09, 26.18, 26.2);
  S.solid(cx - 1.3, cx + 1.3, yd, yd + 0.78, 26.15, 27.05);
  // Registro aperto con la penna
  for (const e of [-1, 1]) S.soft(L, T.paper, 0.26, 0.022, 0.36, cx + e * 0.13, yd + 0.785, 26.5, 0.006, 0, 0, e * -0.05);
  S.cyl(L, T.brass, 0.006, 0.006, 0.17, cx + 0.42, yd + 0.78, 26.46, { rx: H, ry: 0.5, seg: 8 });
  S.spot(cx, Y1, 25.2, 1.7, 'leggere le pubblicazioni di matrimonio', (g) => g.townhall.weddings());

  // Arco di fiori: due montanti, una curva e grappoli di rose, peonie e foglie
  const petals = [0xf6f0ea, 0xe9b8bd, 0xd98a9a, 0xf3d9c4].map((c) => S.lit(new THREE.MeshStandardMaterial({ color: c, roughness: 0.75 }), 0.3)), green = S.lit(new THREE.MeshStandardMaterial({ color: 0x5c7f49, roughness: 0.9 }), 0.24);
  const bloom = (x, y, z, r) => { const m = petals[Math.floor(rn() * 4)]; for (let k = 0; k < 2; k++) { const g = new THREE.IcosahedronGeometry(r * (1 - k * 0.32), 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const q = 0.82 + rn() * 0.3; p.setXYZ(i, p.getX(i) * q, p.getY(i) * q * 0.8, p.getZ(i) * q); } g.computeVertexNormals(); S.add(L, m, g, x, y + k * r * 0.4, z, rn(), rn() * 6, 0); } };
  const leaf = (x, y, z, r) => S.add(L, green, new THREE.IcosahedronGeometry(r, 0), x, y, z, rn() * 3, rn() * 3, rn() * 3);
  const az = 28.3, ar = 1.5, ay = yd + 1.55;
  for (const e of [-1, 1]) S.cyl(L, T.brass, 0.025, 0.025, 1.6, cx + e * ar, yd + 0.8, az, { seg: 10 });
  S.add(L, T.brass, new THREE.TorusGeometry(ar, 0.025, 8, 40, Math.PI), cx, ay, az);
  const dense = S.quality.density;
  for (let i = 0; i < 46 * dense; i++) {
    const t = rn() * 1.9 - 0.45, a = Math.max(0, Math.min(1, t)) * Math.PI, dy = t < 0 ? t * 2.6 : t > 1 ? (1 - t) * 2.6 : 0;
    const x = cx + Math.cos(a) * ar + (rn() - 0.5) * 0.26, y = ay + Math.sin(a) * ar + dy + (rn() - 0.5) * 0.2, z = az + (rn() - 0.5) * 0.3;
    if (rn() < 0.55) bloom(x, Math.max(yd + 0.1, y), z, 0.07 + rn() * 0.06); else for (let k = 0; k < 3; k++) leaf(x + (rn() - 0.5) * 0.24, Math.max(yd + 0.1, y + (rn() - 0.5) * 0.2), z + (rn() - 0.5) * 0.2, 0.08 + rn() * 0.05);
  }
  S.add(L, hall.crestMat, new THREE.CircleGeometry(0.62, 40), cx, Y1 + 4.1, ZB - 0.24, 0, Math.PI, 0, { uv: 'keep' });
  S.add(L, T.brass, new THREE.TorusGeometry(0.65, 0.04, 10, 48), cx, Y1 + 4.1, ZB - 0.24);

  // Sedie dorate in file da otto, mazzi a capo di ogni fila lungo la guida rossa
  const places = [];
  for (let r = 0; r < 6; r++) for (const e of [-1, 1]) for (let i = 0; i < 5; i++) places.push([cx + e * (1.55 + i * 0.62), Y1, 11.4 + r * 1.75, 0]);
  copies(S, (b) => {
    b.add(cloth, softBox(0.4, 0.06, 0.4, 0.025, 2), 0, 0.46, 0.02);
    for (const e of [-1, 1]) { b.add(T.brass, new THREE.CylinderGeometry(0.013, 0.012, 0.95, 7), e * 0.185, 0.47, -0.19, -0.07); b.add(T.brass, new THREE.CylinderGeometry(0.013, 0.011, 0.44, 7), e * 0.18, 0.22, 0.19); }
    for (const y of [0.92, 0.72]) b.add(T.brass, new THREE.CylinderGeometry(0.011, 0.011, 0.38, 7), 0, y, -0.21 - (y - 0.5) * 0.06, 0, 0, H);
    for (let k = -2; k <= 2; k++) b.add(T.brass, new THREE.CylinderGeometry(0.007, 0.007, 0.44, 6), k * 0.065, 0.7, -0.205, -0.07);
    b.add(T.brass, new THREE.BoxGeometry(0.38, 0.03, 0.4), 0, 0.42, 0.01);
  }, places);
  for (let r = 0; r < 6; r++) for (const e of [-1, 1]) {
    const z = 11.4 + r * 1.75;
    S.solid(cx + e * 1.25, cx + e * 4.4, Y1, Y1 + 0.92, z - 0.24, z + 0.24);
    if (r % 2 === 0) { S.cyl(L, ivory, 0.13, 0.17, 0.78, cx + e * 1.02, Y1 + 0.39, z, { seg: 20 }); for (let k = 0; k < 7; k++) bloom(cx + e * 1.02 + (rn() - 0.5) * 0.24, Y1 + 0.86 + rn() * 0.16, z + (rn() - 0.5) * 0.24, 0.065 + rn() * 0.03); for (let k = 0; k < 6; k++) leaf(cx + e * 1.02 + (rn() - 0.5) * 0.34, Y1 + 0.82 + rn() * 0.1, z + (rn() - 0.5) * 0.34, 0.08); }
  }
  // Tende leggere davanti alla vetrata, lampadari di cristallo, consolle con i fiori
  const veil = new THREE.MeshStandardMaterial({ color: 0xf7f3ea, transparent: true, opacity: 0.55, roughness: 0.9, side: THREE.DoubleSide, depthWrite: false });
  for (let i = 0; i < 7; i++) {
    const g = new THREE.PlaneGeometry(1.5, top - Y1 - 0.1, 24, 1), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) p.setZ(k, Math.sin(p.getX(k) * 17 + i) * 0.07);
    g.computeVertexNormals();
    S.add(L, veil, g, -31.4 + i * 2.8, (top + Y1) / 2, ZF + 0.62);
  }
  const drop = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.03, clearcoat: 1, emissive: 0xffe3b0, emissiveIntensity: 0.55, envMapIntensity: 1.6 });
  S.glow(drop, 0.45, 1.3);
  for (const z of [12.4, 19.6]) {
    S.cyl(L, T.brass, 0.02, 0.02, 1.1, cx, top - 0.55, z, { seg: 8 });
    for (const [r, y, n] of [[1.15, 9.45, 30], [0.75, 9.2, 20], [0.35, 8.95, 10]]) {
      S.add(L, T.brass, new THREE.TorusGeometry(r, 0.022, 8, 48), cx, y, z, H);
      for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; S.add(L, drop, new THREE.OctahedronGeometry(0.035, 0), cx + Math.cos(a) * r, y - 0.09, z + Math.sin(a) * r, 0, a, 0, { sy: 2.1 }); }
    }
  }
  for (const e of [-1, 1]) { const x = cx + e * 7.6; S.box(L, T.wood, x - 0.7, x + 0.7, Y1 + 0.8, Y1 + 0.85, 28.6, 29.1); for (const q of [-0.6, 0.6]) S.box(L, T.brass, x + q - 0.02, x + q + 0.02, Y1, Y1 + 0.8, 28.7, 29); S.solid(x - 0.7, x + 0.7, Y1, Y1 + 0.86, 28.6, 29.1); S.cyl(L, ivory, 0.1, 0.07, 0.28, x, Y1 + 0.99, 28.85, { seg: 18 }); for (let k = 0; k < 9; k++) bloom(x + (rn() - 0.5) * 0.34, Y1 + 1.2 + rn() * 0.2, 28.85 + (rn() - 0.5) * 0.3, 0.07 + rn() * 0.04); }
}

/* ---------- Pianerottolo: veduta della città e poltroncine ---------- */
function landing(S, M, T, hall) {
  const { ZB, Y1 } = hall.HH, w = 8.4, h = 3.4;
  const art = canvasTexture(`hallView:${hall.city.id}`, 1024, (g, cw, ch, rnd) => {
    const sky = g.createLinearGradient(0, 0, 0, ch * 0.7);
    sky.addColorStop(0, '#2f4d7a'); sky.addColorStop(0.45, '#d48a5e'); sky.addColorStop(1, '#f6d9a0');
    g.fillStyle = sky; g.fillRect(0, 0, cw, ch);
    g.fillStyle = 'rgba(255,240,200,0.9)'; g.beginPath(); g.arc(cw * 0.7, ch * 0.52, ch * 0.09, 0, 7); g.fill();
    // Colline, palazzi in controluce, campanili e riflessi sull'acqua: pennellate larghe
    for (let r = 0; r < 4; r++) {
      g.fillStyle = ['#a7664f', '#7a4a4a', '#4d3547', '#2c2536'][r];
      let x = -20;
      g.beginPath(); g.moveTo(0, ch);
      while (x < cw + 40) { const bw = 14 + rnd() * 46, top = ch * (0.5 + r * 0.075) - rnd() * ch * (0.16 - r * 0.02); g.lineTo(x, top); g.lineTo(x + bw, top); if (rnd() < 0.18) { g.lineTo(x + bw + 3, top - ch * 0.12); g.lineTo(x + bw + 9, top - ch * 0.17); g.lineTo(x + bw + 15, top - ch * 0.12); x += 18; } x += bw; }
      g.lineTo(cw, ch); g.closePath(); g.fill();
    }
    for (let i = 0; i < 420; i++) { g.fillStyle = `rgba(255,${200 + rnd() * 40},${120 + rnd() * 60},${0.25 + rnd() * 0.5})`; g.fillRect(rnd() * cw, ch * (0.56 + rnd() * 0.26), 2 + rnd() * 3, 3 + rnd() * 4); }
    for (let i = 0; i < 900; i++) { const y = ch * (0.84 + rnd() * 0.16); g.fillStyle = rnd() < 0.4 ? 'rgba(246,205,140,0.35)' : 'rgba(40,38,66,0.4)'; g.fillRect(rnd() * cw, y, 14 + rnd() * 70, 2); }
    for (let i = 0; i < 2600; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.045)'; g.fillRect(rnd() * cw, rnd() * ch, 6 + rnd() * 26, 1.6); }
  }, { srgb: true, w: 1024, h: 416 });
  S.add(L, S.lit(new THREE.MeshStandardMaterial({ map: art, roughness: 0.7 }), 0.42), new THREE.PlaneGeometry(w, h), 0, Y1 + 2.75, ZB - 0.17, 0, Math.PI, 0, { uv: 'keep' });
  for (const [x0, x1, y0, y1] of [[-w / 2 - 0.12, w / 2 + 0.12, -h / 2 - 0.12, -h / 2], [-w / 2 - 0.12, w / 2 + 0.12, h / 2, h / 2 + 0.12], [-w / 2 - 0.12, -w / 2, -h / 2, h / 2], [w / 2, w / 2 + 0.12, -h / 2, h / 2]]) S.box(L, T.brass, x0, x1, Y1 + 2.75 + y0, Y1 + 2.75 + y1, ZB - 0.22, ZB - 0.13);
  for (const e of [-1, 1]) {
    const F = unit(S, L, e * 3, Y1, ZB - 0.75, Math.PI);
    F.box(T.fabric2, 1.7, 0.3, 0.66, 0, 0.28, 0, 0.06); F.box(T.fabric2, 1.62, 0.14, 0.6, 0, 0.44, 0.02, 0.05); F.box(T.wood, 1.6, 0.12, 0.5, 0, 0.07, 0);
    F.solid(1.7, 0.5, 0.66, 0, 0.25, 0);
    const b = S.world.addBench('ch', S.wx(e * 3), S.base + Y1, S.base + Y1 + 0.5, S.wz(ZB - 0.75), S.wa(Math.PI), 1.5, 'site');
    b.local = { x: e * 3, y: Y1 + 0.03, z: ZB - 0.75, facing: Math.PI };
  }
  for (const e of [-1, 1]) S.plant(L, e * 11.4, ZB - 1.1, Y1, { pot: M.pot, trunk: M.trunk, h: 2.4, r: 0.4 });
  for (const [x, z, ry, st = 'auto'] of [[-11, 11.4, -1.4], [-10.6, 12.3, -2.2], [11, 21.8, 1.2, 'phone']]) S.person(L, x, Y1, z, ry, { state: st });
}
