// Cimitero a est della città: muro di cinta con cancello, viale di cipressi, file di tombe, cappella e la tomba di
// famiglia di mamma e papà. Davanti alla tomba si posano i fiori comprati dal fiorista e si recitano tre «L'eterno
// riposo» (+5 Aura, una volta a settimana: vedi game.visitParentsGrave). Lungo il viale, il «Viale degli Illustri»
// con le tombe dei personaggi famosi sepolti in città (famousgraves.js, [E] legge la scheda: game.readFamousGrave).
// Costruito dopo la città, senza usare l'RNG.
import * as THREE from 'three';
import { CEMETERY, URBAN_HALF, ROAD } from './world.js';
import { gravesFor, isSaintGrave } from './famousgraves.js';
import { tr } from './i18n.js';

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });

/** Mazzi di fiori sulla tomba: colori dei petali per tipo (fiori dell'inventario). */
const FLOWER_COLORS = {
  mazzo_rose: [0xc8102e, 0xe0284a, 0xa0102a],
  crisantemi: [0xf2e6b8, 0xffffff, 0xf0d060],
  gigli: [0xffffff, 0xfff3f6, 0xf6e7ff],
  margherite: [0xffffff, 0xffffff, 0xffd24a],
};

export function buildCemetery(world, { signTexture, makeCanvas, asphaltTextures, seededRandom }) {
  const C = CEMETERY;
  const root = new THREE.Group();
  world.root.add(root);
  const x0 = C.x - C.hx, x1 = C.x + C.hx, z0 = C.z - C.hz, z1 = C.z + C.hz;

  // Prato rasato e vialetti in ghiaia
  const c = makeCanvas(256, 256);
  const g = c.getContext('2d');
  g.fillStyle = '#5f7f45'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${30 + (i * 7) % 40},${70 + (i * 13) % 50},20,0.25)`; g.fillRect((i * 37) % 256, (i * 91) % 256, 2, 2); }
  const grassTex = new THREE.CanvasTexture(c);
  grassTex.colorSpace = THREE.SRGBColorSpace;
  grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping;
  grassTex.repeat.set(C.hx / 6, C.hz / 6);
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(C.hx * 2, C.hz * 2), new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1 }));
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.set(C.x, 0.03, C.z);
  lawn.receiveShadow = true;
  root.add(lawn);
  const gc = makeCanvas(128, 128);
  const gg = gc.getContext('2d');
  gg.fillStyle = '#c9c0ad'; gg.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) { gg.fillStyle = ['#b3a994', '#ddd4c2', '#a59c88'][i % 3]; gg.fillRect((i * 29) % 128, (i * 53) % 128, 2, 2); }
  const gravel = new THREE.CanvasTexture(gc);
  gravel.colorSpace = THREE.SRGBColorSpace;
  gravel.wrapS = gravel.wrapT = THREE.RepeatWrapping;
  const pathMat = new THREE.MeshStandardMaterial({ map: gravel, roughness: 1 });
  const strip = (cx, cz, w, d) => {
    const tex = gravel.clone();
    tex.needsUpdate = true;
    tex.repeat.set(w / 3, d / 3);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(cx, 0.04, cz);
    m.receiveShadow = true;
    root.add(m);
  };
  void pathMat;
  strip(C.x, C.roadZ, C.hx * 2, 5); // viale principale (dal cancello alla cappella)
  for (const px of [C.x - 30, C.x, C.x + 30]) strip(px, C.z, 3, C.hz * 2 - 4);

  // Strada d'accesso dalla città
  const roadTex = asphaltTextures(seededRandom((world.seed ^ 0xce7e) >>> 0), 4);
  const roadX0 = URBAN_HALF - 2;
  const road = new THREE.Mesh(new THREE.PlaneGeometry(x0 - roadX0, ROAD), new THREE.MeshStandardMaterial({ map: roadTex.map, normalMap: roadTex.normalMap, roughnessMap: roadTex.roughnessMap, roughness: 1 }));
  road.rotation.x = -Math.PI / 2;
  road.position.set((roadX0 + x0) / 2, 0.035, C.roadZ);
  road.receiveShadow = true;
  root.add(road);

  // Muro di cinta (collider) con cancello a ovest
  const wallMat = std(0xd8d0c0, { roughness: 0.95 });
  const capMat = std(0x9c9282, { roughness: 0.9 });
  const H = 2.6, T = 0.5, gate = 7;
  const wall = (cx, cz, w, d) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, H, d), wallMat);
    m.position.set(cx, H / 2, cz);
    m.castShadow = m.receiveShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.18, d + 0.2), capMat);
    cap.position.set(cx, H + 0.09, cz);
    root.add(m, cap);
    world.collidables.push(m);
    world.addStaticBox(cx, H / 2, cz, w / 2, H / 2, d / 2);
  };
  wall(C.x, z0, C.hx * 2, T);
  wall(C.x, z1, C.hx * 2, T);
  wall(x1, C.z, T, C.hz * 2);
  const southLen = (C.roadZ - gate / 2) - z0, northLen = z1 - (C.roadZ + gate / 2);
  wall(x0, z0 + southLen / 2, T, southLen);
  wall(x0, z1 - northLen / 2, T, northLen);
  // Pilastri e arco del cancello con l'insegna
  for (const s of [-1, 1]) {
    const pil = new THREE.Mesh(new THREE.BoxGeometry(1, 4.2, 1), std(0xcfc6b4));
    pil.position.set(x0, 2.1, C.roadZ + s * (gate / 2 + 0.3));
    pil.castShadow = true;
    root.add(pil);
    world.addStaticBox(x0, 2.1, C.roadZ + s * (gate / 2 + 0.3), 0.5, 2.1, 0.5);
  }
  const arch = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.7, gate + 1.6), std(0x8a8170));
  arch.position.set(x0, 4.5, C.roadZ);
  root.add(arch);
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(gate - 0.6, 1.0), new THREE.MeshBasicMaterial({ map: signTexture('CIMITERO', '#f2ead8', 'rgba(40,36,30,0.96)'), toneMapped: false }));
  plate.position.set(x0 - 0.32, 4.5, C.roadZ);
  plate.rotation.y = -Math.PI / 2;
  root.add(plate);
  const cross = new THREE.Group();
  const cm = std(0xe8e2d2);
  const cv = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.2, 0.18), cm);
  const ch = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.7), cm);
  ch.position.y = 0.2;
  cross.add(cv, ch);
  cross.position.set(x0, 5.5, C.roadZ);
  root.add(cross);

  // Cipressi lungo il viale e lungo il muro (con collider)
  const cypMat = std(0x2e4a2a, { roughness: 1, flatShading: true });
  const trunkMat = std(0x4a3524, { roughness: 1 });
  const cypress = (x, z, h = 8) => {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 1.2, 6), trunkMat);
    t.position.set(x, 0.6, z);
    const crown = new THREE.Mesh(new THREE.ConeGeometry(0.85, h, 9), cypMat);
    crown.position.set(x, 1.1 + h / 2, z);
    crown.castShadow = true;
    root.add(t, crown);
    world.addStaticBox(x, 1, z, 0.3, 1, 0.3);
  };
  for (let x = x0 + 8; x < x1 - 14; x += 9) { cypress(x, C.roadZ - 4); cypress(x, C.roadZ + 4); }
  for (let x = x0 + 6; x < x1; x += 12) { cypress(x, z0 + 2, 6.5); cypress(x, z1 - 2, 6.5); }

  // File di tombe (lapidi istanziate, un collider per fila)
  const stones = [];
  const rowsZ = [];
  for (let z = z0 + 6; z < z1 - 5; z += 4.2) if (Math.abs(z - C.roadZ) > 7) rowsZ.push(z);
  for (const rz of rowsZ) {
    for (const [ax, bx] of [[x0 + 6, C.x - 33], [C.x - 27, C.x - 3], [C.x + 3, C.x + 27], [C.x + 33, x1 - 16]]) {
      if (bx - ax < 3) continue;
      for (let x = ax; x <= bx; x += 2.4) {
        // La tomba di famiglia occupa uno spazio libero vicino al viale
        if (Math.abs(x - C.x) < 6 && Math.abs(rz - (C.roadZ - 9)) < 3) continue;
        stones.push([x, rz, ((x * 13 + rz * 7) % 3 + 3) % 3]);
      }
      world.addStaticBox((ax + bx) / 2, 0.45, rz, (bx - ax) / 2 + 0.4, 0.45, 0.9);
    }
  }
  const stoneGeo = new THREE.BoxGeometry(0.75, 1.0, 0.14);
  stoneGeo.translate(0, 0.5, 0);
  const slabGeo = new THREE.BoxGeometry(0.85, 0.18, 1.7);
  slabGeo.translate(0, 0.09, 0.9);
  const stoneM = new THREE.InstancedMesh(stoneGeo, std(0xe9e4da, { roughness: 0.55 }), stones.length);
  const slabM = new THREE.InstancedMesh(slabGeo, std(0x9d9a92, { roughness: 0.7 }), stones.length);
  const m4 = new THREE.Matrix4();
  const col = new THREE.Color();
  const tones = [0xe9e4da, 0xc9c6bf, 0x7f7b74];
  stones.forEach(([x, z, k], i) => {
    m4.makeTranslation(x, 0, z - 0.85);
    stoneM.setMatrixAt(i, m4);
    stoneM.setColorAt(i, col.set(tones[k]));
    slabM.setMatrixAt(i, m4);
  });
  stoneM.castShadow = slabM.receiveShadow = true;
  root.add(stoneM, slabM);
  // Piccoli fiori e lumini su alcune tombe
  const vaseGeo = new THREE.SphereGeometry(0.13, 8, 6);
  const vaseM = new THREE.InstancedMesh(vaseGeo, std(0xffffff, { roughness: 0.8 }), stones.length);
  let nv = 0;
  stones.forEach(([x, z, k], i) => {
    if ((i * 7) % 3 === 0) return;
    m4.makeTranslation(x + 0.25, 0.32, z + 0.2);
    vaseM.setMatrixAt(nv, m4);
    vaseM.setColorAt(nv, col.set([0xc8102e, 0xffd24a, 0xffffff, 0x9b59b6, 0xff7aa2][(i + k) % 5]));
    nv++;
  });
  vaseM.count = nv;
  root.add(vaseM);

  // Cappella del cimitero in fondo al viale
  const chapX = x1 - 8;
  const chap = new THREE.Mesh(new THREE.BoxGeometry(8, 6, 9), std(0xe3dccb, { roughness: 0.9 }));
  chap.position.set(chapX, 3, C.roadZ);
  chap.castShadow = chap.receiveShadow = true;
  root.add(chap);
  world.collidables.push(chap);
  world.addStaticBox(chapX, 3, C.roadZ, 4, 3, 4.5);
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-4.8, 0); roofShape.lineTo(0, 2.6); roofShape.lineTo(4.8, 0); roofShape.closePath();
  const roof = new THREE.Mesh(new THREE.ExtrudeGeometry(roofShape, { depth: 9.6, bevelEnabled: false }), std(0x8c3b25, { roughness: 0.8 }));
  roof.rotation.y = Math.PI / 2;
  roof.position.set(chapX + 4.8, 6, C.roadZ);
  roof.castShadow = true;
  root.add(roof);
  const ccross = cross.clone();
  ccross.position.set(chapX - 4.05, 7.5, C.roadZ);
  root.add(ccross);
  const chapDoor = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.8, 1.8), std(0x4a3324));
  chapDoor.position.set(chapX - 4.05, 1.4, C.roadZ);
  root.add(chapDoor);

  // Tomba di famiglia di mamma e papà: basamento in marmo, due lapidi con i nomi, lume perpetuo e vasi per i fiori
  const tz = C.roadZ - 9, tx = C.x;
  const marble = std(0xf2efe8, { roughness: 0.3, metalness: 0.05 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.35, 3), marble);
  base.position.set(tx, 0.175, tz);
  base.castShadow = base.receiveShadow = true;
  root.add(base);
  world.addStaticBox(tx, 0.5, tz - 0.4, 2.1, 0.5, 1.1);
  const surname = (world.characterSurname || '').toUpperCase();
  const plaqueTex = (title, sub) => {
    const cv2 = makeCanvas(256, 320);
    const q = cv2.getContext('2d');
    q.fillStyle = '#f4f1ea'; q.fillRect(0, 0, 256, 320);
    q.strokeStyle = '#b89a52'; q.lineWidth = 6; q.strokeRect(12, 12, 232, 296);
    q.fillStyle = '#7a6a3a';
    q.font = '700 30px Georgia, serif'; q.textAlign = 'center';
    q.fillText('✝', 128, 70);
    q.font = '600 36px Georgia, serif'; q.fillText(title, 128, 140);
    q.font = 'italic 22px Georgia, serif'; q.fillText(sub, 128, 190);
    q.font = '18px Georgia, serif'; q.fillText('Vi porto nel cuore', 128, 262);
    const t = new THREE.CanvasTexture(cv2);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  for (const [sx, title] of [[-0.95, 'MAMMA'], [0.95, 'PAPÀ']]) {
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.8, 0.22), marble);
    head.position.set(tx + sx, 1.25, tz - 1.25);
    head.castShadow = true;
    root.add(head);
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.5), new THREE.MeshStandardMaterial({ map: plaqueTex(title, surname ? `Famiglia ${surname}` : 'Famiglia'), roughness: 0.4 }));
    pl.position.set(tx + sx, 1.28, tz - 1.13);
    root.add(pl);
  }
  // Lume perpetuo (emissivo, senza luci aggiunte)
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xff9a3a, emissiveIntensity: 1.8 });
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.25, 10), lampMat);
  lamp.position.set(tx, 0.5, tz - 1.05);
  root.add(lamp);
  // Vasi: i fiori portati dal giocatore compaiono qui
  const vaseMat = std(0x8a7a4a, { metalness: 0.7, roughness: 0.35 });
  const flowerSlots = [];
  for (const sx of [-0.95, 0.95]) {
    const v = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.35, 12), vaseMat);
    v.position.set(tx + sx, 0.52, tz - 0.6);
    root.add(v);
    const bunch = new THREE.Group();
    bunch.position.set(tx + sx, 0.7, tz - 0.6);
    bunch.visible = false;
    root.add(bunch);
    flowerSlots.push(bunch);
  }
  // Genuflessorio davanti alla tomba
  const kneel = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.18, 0.45), std(0x5a3e2b));
  kneel.position.set(tx, 0.12, tz + 1.6);
  root.add(kneel);

  // Viale degli Illustri: tombe dei personaggi famosi realmente sepolti in città (famousgraves.js), tra i cipressi
  // del viale e la prima fila di lapidi. Le lapidi guardano il viale: [E] da lì legge la scheda (game.readFamousGrave).
  const famous = [];
  const graves = gravesFor(world.city.id);
  if (graves.length) {
    const fz = C.roadZ + 6.7;
    const slots = [C.x - 4.5, C.x + 4.5, C.x - 13.5]; // tra un cipresso e l'altro, fuori dal vialetto centrale
    const fMarble = std(0xf1ede4, { roughness: 0.32, metalness: 0.04 });
    const fGranite = std(0x3c3f45, { roughness: 0.38, metalness: 0.06 });
    const fBronze = std(0x8a6a3a, { metalness: 0.78, roughness: 0.34 });
    const fGold = std(0xd4a640, { metalness: 0.85, roughness: 0.28 });
    const flameMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffa040, emissiveIntensity: 1.7 });
    // Targa in granito con lettere dorate: nome (su due righe se serve) e anni
    const plate = (gr, w, h) => {
      const cw = 512, ch = Math.round((512 * h) / w);
      const cv3 = makeCanvas(cw, ch);
      const q = cv3.getContext('2d');
      const grad = q.createLinearGradient(0, 0, cw, ch);
      grad.addColorStop(0, '#2a2c31'); grad.addColorStop(1, '#3d4047');
      q.fillStyle = grad; q.fillRect(0, 0, cw, ch);
      q.strokeStyle = '#c9a24a'; q.lineWidth = 5; q.strokeRect(14, 14, cw - 28, ch - 28);
      q.fillStyle = '#e8c76a'; q.textAlign = 'center'; q.textBaseline = 'middle';
      const name = String(tr(gr.name)).toUpperCase();
      const words = name.split(' ');
      let lines = [name];
      if (name.length > 16 && words.length > 1) {
        let best = 1, diff = Infinity;
        for (let k = 1; k < words.length; k++) {
          const d = Math.abs(words.slice(0, k).join(' ').length - words.slice(k).join(' ').length);
          if (d < diff) { diff = d; best = k; }
        }
        lines = [words.slice(0, best).join(' '), words.slice(best).join(' ')];
      }
      let size = Math.round(ch * 0.2);
      q.font = `600 ${size}px Georgia, serif`;
      const widest = () => Math.max(...lines.map((l) => q.measureText(l).width));
      while (widest() > cw - 70 && size > 18) { size -= 2; q.font = `600 ${size}px Georgia, serif`; }
      const top = ch * (lines.length > 1 ? 0.34 : 0.42);
      lines.forEach((l, k) => q.fillText(l, cw / 2, top + k * size * 1.15));
      q.font = `italic ${Math.round(ch * 0.12)}px Georgia, serif`;
      q.fillText(gr.years, cw / 2, ch * 0.78);
      const t = new THREE.CanvasTexture(cv3);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      return new THREE.MeshStandardMaterial({ map: t, roughness: 0.3, metalness: 0.1 });
    };
    // Parti della tomba nel riferimento locale (fronte verso +z), poi il gruppo si gira verso il viale
    const part = (grp, geo, mat, x, y, z, ry = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.y = ry;
      m.castShadow = m.receiveShadow = true;
      grp.add(m);
      return m;
    };
    const candle = (grp, x, z, y0) => {
      part(grp, new THREE.CylinderGeometry(0.05, 0.08, 0.36, 10), fGold, x, y0 + 0.18, z);
      part(grp, new THREE.CylinderGeometry(0.035, 0.035, 0.16, 8), fMarble, x, y0 + 0.44, z);
      const f = part(grp, new THREE.ConeGeometry(0.025, 0.08, 8), flameMat, x, y0 + 0.56, z);
      f.castShadow = false;
    };
    const STYLES = ['stele', 'sarcofago', 'obelisco'];
    graves.forEach((gr, i) => {
      const x = slots[i];
      const grp = new THREE.Group();
      grp.position.set(x, 0, fz);
      grp.rotation.y = Math.PI;
      root.add(grp);
      part(grp, new THREE.BoxGeometry(2.6, 0.3, 2.6), fGranite, 0, 0.15, 0);
      part(grp, new THREE.BoxGeometry(2.4, 0.06, 2.4), fMarble, 0, 0.33, 0);
      const style = isSaintGrave(gr) ? 'altare' : STYLES[i % STYLES.length];
      if (style === 'stele') {
        part(grp, new THREE.BoxGeometry(1.9, 0.22, 1.7), fGranite, 0, 0.47, 0.35);
        part(grp, new THREE.BoxGeometry(2.0, 2.5, 0.32), fMarble, 0, 1.61, -0.95);
        part(grp, new THREE.BoxGeometry(2.22, 0.16, 0.46), fMarble, 0, 2.94, -0.95);
        part(grp, new THREE.BoxGeometry(1.2, 0.3, 0.3), fMarble, 0, 3.17, -0.95);
        part(grp, new THREE.PlaneGeometry(1.55, 1.1), plate(gr, 1.55, 1.1), 0, 1.5, -0.785);
        part(grp, new THREE.TorusGeometry(0.27, 0.05, 8, 24), fBronze, 0, 2.45, -0.77);
        part(grp, new THREE.CylinderGeometry(0.22, 0.22, 0.04, 20), fBronze, 0, 2.45, -0.78).rotation.x = Math.PI / 2;
        for (const sx of [-1.07, 1.07]) part(grp, new THREE.CylinderGeometry(0.12, 0.09, 0.32, 12), fBronze, sx, 0.52, 1.05);
      } else if (style === 'sarcofago') {
        part(grp, new THREE.BoxGeometry(2.05, 0.18, 1.25), fGranite, 0, 0.45, 0);
        part(grp, new THREE.BoxGeometry(1.9, 0.82, 1.05), fMarble, 0, 0.95, 0);
        part(grp, new THREE.BoxGeometry(2.08, 0.12, 1.22), fMarble, 0, 1.42, 0);
        // Coperchio a capanna: prisma triangolare lungo x con lo spigolo in alto, schiacciato
        const lidGeo = new THREE.CylinderGeometry(0.62, 0.62, 2.02, 3, 1);
        lidGeo.rotateZ(Math.PI / 2);
        lidGeo.rotateX(-Math.PI / 2);
        lidGeo.scale(1, 0.35, 1);
        part(grp, lidGeo, fMarble, 0, 1.59, 0);
        for (const sx of [-0.98, 0.98]) for (const sz of [-0.55, 0.55]) part(grp, new THREE.BoxGeometry(0.16, 0.22, 0.16), fMarble, sx, 1.58, sz);
        part(grp, new THREE.PlaneGeometry(1.4, 0.6), plate(gr, 1.4, 0.6), 0, 0.95, 0.53);
        for (const sx of [-1.12, 1.12]) candle(grp, sx, 0.95, 0.36);
      } else if (style === 'obelisco') {
        part(grp, new THREE.BoxGeometry(1.2, 0.25, 1.2), fGranite, 0, 0.485, -0.55);
        part(grp, new THREE.BoxGeometry(1.0, 0.95, 1.0), fMarble, 0, 1.085, -0.55);
        part(grp, new THREE.BoxGeometry(1.12, 0.12, 1.12), fMarble, 0, 1.62, -0.55);
        part(grp, new THREE.CylinderGeometry(0.24, 0.38, 2.9, 4, 1), fMarble, 0, 3.13, -0.55, Math.PI / 4);
        part(grp, new THREE.ConeGeometry(0.24, 0.36, 4), fGold, 0, 4.76, -0.55, Math.PI / 4);
        part(grp, new THREE.PlaneGeometry(0.88, 0.72), plate(gr, 0.88, 0.72), 0, 1.06, -0.045);
        part(grp, new THREE.BoxGeometry(1.5, 0.16, 0.9), fGranite, 0, 0.44, 0.72);
        part(grp, new THREE.TorusGeometry(0.2, 0.04, 8, 20), fBronze, 0, 2.2, -0.55 + 0.3);
      } else {
        // Santi e papi: altare in marmo con croce dorata e due candele accese
        part(grp, new THREE.BoxGeometry(2.0, 0.16, 1.3), fGranite, 0, 0.44, -0.3);
        part(grp, new THREE.BoxGeometry(1.8, 0.95, 1.0), fMarble, 0, 0.995, -0.3);
        part(grp, new THREE.BoxGeometry(2.05, 0.1, 1.18), fMarble, 0, 1.52, -0.3);
        part(grp, new THREE.PlaneGeometry(1.45, 0.62), plate(gr, 1.45, 0.62), 0, 0.98, 0.205);
        part(grp, new THREE.BoxGeometry(0.1, 1.0, 0.1), fGold, 0, 2.07, -0.55);
        part(grp, new THREE.BoxGeometry(0.56, 0.1, 0.1), fGold, 0, 2.27, -0.55);
        for (const sx of [-0.7, 0.7]) candle(grp, sx, -0.45, 1.57);
      }
      world.addStaticBox(x, 0.9, fz, 1.3, 0.9, 1.3);
      famous.push({ grave: gr, px: x, pz: fz - 2.05, facing: 0 });
    });
    // Cartello del viale
    const sx0 = slots[0] - 3.2;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.7, 0.1), std(0x2a2a2c, { metalness: 0.6, roughness: 0.4 }));
    post.position.set(sx0, 0.85, fz - 0.6);
    root.add(post);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.58), new THREE.MeshBasicMaterial({ map: signTexture('VIALE DEGLI ILLUSTRI', '#f2ead8', 'rgba(40,36,30,0.96)'), toneMapped: false, side: THREE.DoubleSide }));
    sign.position.set(sx0, 1.85, fz - 0.6);
    sign.rotation.y = Math.PI;
    root.add(sign);
    world.addStaticBox(sx0, 0.85, fz - 0.6, 0.12, 0.85, 0.12);
  }

  world.mapData.zones = world.mapData.zones || [];
  world.mapData.zones.push({ x0, z0, x1, z1, color: '#55704a' }, { x0: roadX0, z0: C.roadZ - 7, x1: x0, z1: C.roadZ + 7, color: '#23262b' });
  world.mapData.landmarks = world.mapData.landmarks || [];
  world.mapData.landmarks.push({ x: x0 + 3, z: C.roadZ, type: 'cemetery', name: 'Cimitero' });

  let flowerKind = null;
  return {
    tomb: { px: tx, pz: tz + 1.9, facing: Math.PI },
    /** Tombe del Viale degli Illustri: { grave, px, pz, facing } (punto davanti alla lapide). */
    famous,
    /** Mostra i fiori posati (tipo dell'inventario) o li toglie (null). */
    setFlowers(kind) {
      if (kind === flowerKind) return;
      flowerKind = kind;
      for (const b of flowerSlots) {
        while (b.children.length) { const ch2 = b.children.pop(); ch2.geometry.dispose(); ch2.material.dispose(); }
        b.visible = !!kind;
        if (!kind) continue;
        const cols = FLOWER_COLORS[kind] || FLOWER_COLORS.margherite;
        for (let i = 0; i < 9; i++) {
          const a = i * 2.4, r = 0.03 + (i % 3) * 0.04;
          const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.32, 4), std(0x3f7a2a));
          stem.position.set(Math.cos(a) * r * 0.6, 0.12, Math.sin(a) * r * 0.6);
          const head = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), std(cols[i % cols.length], { roughness: 0.7 }));
          head.position.set(Math.cos(a) * r, 0.3 + (i % 2) * 0.04, Math.sin(a) * r);
          b.add(stem, head);
        }
      }
    },
    update(t) {
      lampMat.emissiveIntensity = 1.6 + Math.sin(t * 9) * 0.25 + Math.sin(t * 5.3) * 0.15;
    },
  };
}
