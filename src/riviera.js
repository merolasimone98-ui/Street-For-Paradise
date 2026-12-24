// Riviera delle città sul mare: strada d'accesso dalla città, lungomare con palme, lampioni, panchine e ringhiera,
// spiaggia con ombrelloni, sdraio, torretta del bagnino e chiosco, pontile in legno e mare animato fino all'orizzonte.
// Costruita dopo la città, senza usare l'RNG; il terreno (spiaggia in piano e fondale) lo prepara terrainHeight.
import * as THREE from 'three';
import { RIVIERA, URBAN_HALF, ROAD } from './world.js';

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });

export function buildRiviera(world, { signTexture, makeCanvas, asphaltTextures, seededRandom }) {
  const R = RIVIERA;
  const root = new THREE.Group();
  world.root.add(root);
  const W = R.x1 - R.x0, cx = (R.x0 + R.x1) / 2;
  const plane = (w, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.receiveShadow = true;
    root.add(m);
    return m;
  };
  const tex = (draw, rx, ry, size = 256) => {
    const c = makeCanvas(size, size);
    draw(c.getContext('2d'), size);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.anisotropy = 8;
    return t;
  };

  // Strade: discesa dalla città e lungomare
  const roadTex = asphaltTextures(seededRandom((world.seed ^ 0x51a5e) >>> 0), 4);
  const roadMat = () => new THREE.MeshStandardMaterial({ map: roadTex.map, normalMap: roadTex.normalMap, roughnessMap: roadTex.roughnessMap, roughness: 1 });
  const zTop = URBAN_HALF - 2;
  plane(ROAD, R.roadZ - zTop + ROAD / 2, roadMat(), R.roadX, 0.035, (zTop + R.roadZ + ROAD / 2) / 2);
  plane(W, ROAD, roadMat(), cx, 0.036, R.roadZ);
  // Linea di mezzeria del lungomare
  const dash = new THREE.InstancedMesh(new THREE.PlaneGeometry(3, 0.18), new THREE.MeshBasicMaterial({ color: 0xf4f1e8 }), Math.floor(W / 6));
  const m4 = new THREE.Matrix4();
  const rot = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
  for (let i = 0; i < dash.count; i++) { m4.makeTranslation(R.x0 + 3 + i * 6, 0.045, R.roadZ).multiply(rot); dash.setMatrixAt(i, m4); }
  root.add(dash);

  // Passeggiata del lungomare (pietra chiara a lastre)
  const promW = 10;
  const promTex = tex((g, s) => {
    g.fillStyle = '#d8cdb4'; g.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 32) for (let x = (y / 32) % 2 ? -32 : 0; x < s; x += 64) {
      g.fillStyle = (x + y) % 128 ? '#cfc2a6' : '#e2d8c2';
      g.fillRect(x + 2, y + 2, 60, 28);
    }
  }, W / 8, promW / 8);
  plane(W, promW, new THREE.MeshStandardMaterial({ map: promTex, roughness: 0.85 }), cx, 0.05, R.promZ + promW / 2 - 6);
  // Spiaggia (sabbia)
  const sandTex = tex((g, s) => {
    g.fillStyle = '#c9a96a'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 4000; i++) { g.fillStyle = ['#d6b97c', '#b8955a', '#dcc28a', '#a98a52'][i % 4]; g.fillRect((i * 37) % s, (i * 101) % s, 2, 2); }
  }, W / 6, 8);
  const beachZ0 = R.promZ + promW - 6, beachZ1 = R.shore + 2;
  plane(W + 40, beachZ1 - beachZ0, new THREE.MeshStandardMaterial({ color: 0xd8c2a0, map: sandTex, roughness: 1 }), cx, 0.03, (beachZ0 + beachZ1) / 2);

  // Mare: grande piano animato fino all'orizzonte e schiuma sulla battigia
  const waveTex = tex((g, s) => {
    g.fillStyle = '#1f6f99'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 90; i++) {
      g.strokeStyle = `rgba(255,255,255,${0.04 + (i % 5) * 0.025})`;
      g.lineWidth = 2 + (i % 3);
      g.beginPath();
      const x = (i * 53) % s, y = (i * 97) % s;
      g.ellipse(x, y, 14 + (i % 7) * 4, 3 + (i % 3), 0, 0, Math.PI * 2);
      g.stroke();
    }
  }, 60, 30);
  const seaMat = new THREE.MeshStandardMaterial({ color: 0x6fa9c8, map: waveTex, roughness: 0.12, metalness: 0.2, transparent: true, opacity: 0.95 });
  const seaD = 1500;
  plane(W + 900, seaD, seaMat, cx + 150, -0.25, R.shore + seaD / 2 - 2);
  const foamTex = tex((g, s) => {
    const gr = g.createLinearGradient(0, 0, 0, s);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  }, W / 12, 1, 64);
  const foam = plane(W + 40, 2.2, new THREE.MeshBasicMaterial({ map: foamTex, transparent: true, depthWrite: false, toneMapped: false }), cx, -0.18, R.shore + 2.8);
  // Non si entra in mare oltre l'acqua alta alle ginocchia (barriera invisibile), tranne sul pontile
  const pierX = cx + 40, pierW = 4, pierL = 70;
  const barrierZ = R.shore + 4;
  world.addStaticBox((R.x0 - 20 + pierX - pierW / 2) / 2, 1, barrierZ, ((pierX - pierW / 2) - (R.x0 - 20)) / 2, 1.5, 0.3);
  world.addStaticBox((pierX + pierW / 2 + R.x1 + 20) / 2, 1, barrierZ, ((R.x1 + 20) - (pierX + pierW / 2)) / 2, 1.5, 0.3);

  // Pontile in legno con pali e corrimano (piano calpestabile)
  const woodMat = std(0x8a6a48, { roughness: 0.9 });
  const pz0 = R.shore - 10, pz1 = R.shore + pierL;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(pierW, 0.25, pz1 - pz0), woodMat);
  deck.position.set(pierX, 0.12, (pz0 + pz1) / 2);
  deck.castShadow = deck.receiveShadow = true;
  root.add(deck);
  world.addStaticBox(pierX, 0.12, (pz0 + pz1) / 2, pierW / 2, 0.125, (pz1 - pz0) / 2);
  for (let z = pz0 + 2; z < pz1; z += 6) for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 3.2, 8), woodMat);
    post.position.set(pierX + s * (pierW / 2 - 0.1), -1.2, z);
    root.add(post);
  }
  for (const s of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, pz1 - pz0), woodMat);
    rail.position.set(pierX + s * (pierW / 2 - 0.05), 1.05, (pz0 + pz1) / 2);
    root.add(rail);
    world.addStaticBox(pierX + s * (pierW / 2 - 0.05), 0.75, (pz0 + R.shore + pierL) / 2 + 5, 0.06, 0.6, (pz1 - pz0) / 2 - 5);
  }
  world.addStaticBox(pierX, 0.75, pz1 + 0.05, pierW / 2, 0.6, 0.06);

  // Palme, lampioni e panchine lungo il lungomare
  const trunkMat = std(0x8b6b45, { roughness: 1 });
  const leafMat = std(0x3f7d3a, { roughness: 0.9, side: THREE.DoubleSide });
  const leafGeo = new THREE.PlaneGeometry(0.7, 3.2, 1, 4);
  leafGeo.translate(0, 1.6, 0);
  const lp = leafGeo.attributes.position;
  for (let i = 0; i < lp.count; i++) { const y = lp.getY(i); lp.setZ(i, -0.05 * y * y); }
  leafGeo.computeVertexNormals();
  const ironMat = std(0x2c3036, { metalness: 0.6, roughness: 0.4 });
  const lampHead = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffd28a, emissiveIntensity: 0 });
  world.windowMaterials.push(lampHead); // si accende di notte come le finestre
  const benchMat = std(0x6b4a2b, { roughness: 0.85 });
  const promEdge = R.promZ + promW - 6;
  for (let x = R.x0 + 8, i = 0; x < R.x1 - 4; x += 14, i++) {
    const pz = R.promZ - 1.5;
    // Palma con tronco leggermente curvo
    const palm = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 7, 8), trunkMat);
    trunk.position.y = 3.5;
    trunk.rotation.z = 0.06 * (i % 2 ? 1 : -1);
    palm.add(trunk);
    for (let k = 0; k < 9; k++) {
      const leaf = new THREE.Mesh(leafGeo, leafMat);
      leaf.position.y = 7;
      leaf.rotation.set(-1.0, (k / 9) * Math.PI * 2, 0, 'YXZ');
      palm.add(leaf);
    }
    palm.position.set(x, 0, pz);
    palm.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    root.add(palm);
    world.addStaticBox(x, 1.5, pz, 0.3, 1.5, 0.3);
    // Lampione e panchina a metà tra due palme
    const lx = x + 7;
    if (lx < R.x1 - 4) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 4.2, 8), ironMat);
      pole.position.set(lx, 2.1, pz);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), lampHead);
      head.position.set(lx, 4.3, pz);
      root.add(pole, head);
      world.addStaticBox(lx, 2, pz, 0.12, 2, 0.12);
      const bench = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.5), benchMat);
      bench.position.set(lx, 0.5, pz + 2.2);
      const back = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.5, 0.06), benchMat);
      back.position.set(lx, 0.8, pz + 1.95);
      root.add(bench, back);
      world.addStaticBox(lx, 0.4, pz + 2.1, 0.95, 0.4, 0.3);
      world.addBench('r', lx, 0.05, 0.54, pz + 2.2, 0, 1.9, 'sea'); // vista sul mare
    }
  }
  // Ringhiera bianca tra passeggiata e spiaggia, con aperture verso le scalette ogni 40 m
  const railMat = std(0xf4f4f2, { metalness: 0.3, roughness: 0.4 });
  for (let x = R.x0; x < R.x1; x += 40) {
    const len = Math.min(34, R.x1 - x);
    const top = new THREE.Mesh(new THREE.BoxGeometry(len, 0.08, 0.08), railMat);
    top.position.set(x + len / 2, 1.0, promEdge);
    const mid = top.clone();
    mid.position.y = 0.55;
    root.add(top, mid);
    for (let px = x; px <= x + len; px += 2) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.0, 0.06), railMat);
      p.position.set(px, 0.5, promEdge);
      root.add(p);
    }
    world.addStaticBox(x + len / 2, 0.55, promEdge, len / 2, 0.55, 0.08);
  }

  // Lido: ombrelloni a righe colorate e sdraio, torretta del bagnino, chiosco e rete da beach volley
  const umbCols = [0xd8202a, 0x2b62c4, 0xf0c020, 0x16b6a8, 0xff7a1a];
  const stripeTex = (c) => tex((g, s) => {
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#ffffff' : `#${c.toString(16).padStart(6, '0')}`; g.beginPath(); g.moveTo(s / 2, s / 2); g.arc(s / 2, s / 2, s / 2, (i / 8) * Math.PI * 2, ((i + 1) / 8) * Math.PI * 2); g.fill(); }
  }, 1, 1, 128);
  const canopyMats = umbCols.map((c) => new THREE.MeshStandardMaterial({ map: stripeTex(c), roughness: 0.7, side: THREE.DoubleSide }));
  const canopyGeo = new THREE.ConeGeometry(1.4, 0.5, 16, 1, true);
  const loungerMat = std(0xf4f1ea, { roughness: 0.6 });
  for (let row = 0; row < 3; row++) {
    for (let x = R.x0 + 12; x < R.x1 - 10; x += 9) {
      if (Math.abs(x - pierX) < 8) continue;
      const z = promEdge + 8 + row * 7;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.4, 6), std(0xdddddd, { metalness: 0.5 }));
      pole.position.set(x, 1.2, z);
      const canopy = new THREE.Mesh(canopyGeo, canopyMats[(Math.floor(x / 9) + row) % canopyMats.length]);
      canopy.position.set(x, 2.45, z);
      canopy.castShadow = true;
      root.add(pole, canopy);
      world.addStaticBox(x, 1, z, 0.08, 1, 0.08);
      for (const s of [-1, 1]) {
        const l = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.12, 1.8), loungerMat);
        l.position.set(x + s * 1.1, 0.32, z + 0.6);
        l.rotation.x = -0.08;
        root.add(l);
      }
    }
  }
  // Torretta del bagnino
  const towerX = R.x0 + 60, towerZ = R.shore - 8;
  for (const [ox, oz] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.6, 0.12), woodMat);
    leg.position.set(towerX + ox, 1.3, towerZ + oz);
    root.add(leg);
  }
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.3, 1.9), std(0xd8202a));
  cabin.position.set(towerX, 3.25, towerZ);
  cabin.castShadow = true;
  root.add(cabin);
  world.addStaticBox(towerX, 1.3, towerZ, 0.9, 1.3, 0.9);
  // Chiosco del lido
  const kioskX = cx - 60, kioskZ = promEdge + 4;
  const kiosk = new THREE.Mesh(new THREE.BoxGeometry(6, 2.8, 3.5), std(0x2b62c4, { roughness: 0.6 }));
  kiosk.position.set(kioskX, 1.4, kioskZ);
  kiosk.castShadow = true;
  root.add(kiosk);
  world.collidables.push(kiosk);
  world.addStaticBox(kioskX, 1.4, kioskZ, 3, 1.4, 1.75);
  const kroof = new THREE.Mesh(new THREE.BoxGeometry(7, 0.2, 4.6), std(0xf4f1ea));
  kroof.position.set(kioskX, 2.95, kioskZ);
  root.add(kroof);
  const ksign = new THREE.Mesh(new THREE.PlaneGeometry(5, 0.9), new THREE.MeshBasicMaterial({ map: signTexture('LIDO · BAR', '#ffffff', 'rgba(16,40,90,0.96)'), toneMapped: false }));
  ksign.position.set(kioskX, 3.4, kioskZ + 2.31);
  root.add(ksign);
  // Rete da beach volley
  const netX = cx + 110, netZ = promEdge + 26;
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 8), std(0xffffff));
    p.position.set(netX, 1.3, netZ + s * 4.5);
    root.add(p);
    world.addStaticBox(netX, 1.3, netZ + s * 4.5, 0.06, 1.3, 0.06);
  }
  const net = new THREE.Mesh(new THREE.PlaneGeometry(9, 1), new THREE.MeshStandardMaterial({ color: 0x1d1d22, wireframe: true }));
  net.rotation.y = Math.PI / 2;
  net.position.set(netX, 2.0, netZ);
  root.add(net);
  // Targa del lungomare all'incrocio
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.4), new THREE.MeshBasicMaterial({ map: signTexture('LUNGOMARE', '#ffe08a', 'rgba(16,40,90,0.96)'), toneMapped: false }));
  sign.position.set(R.roadX + 10, 3, R.roadZ - ROAD / 2 - 1);
  sign.rotation.y = Math.PI;
  const signPost = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3, 0.18), ironMat);
  signPost.position.set(R.roadX + 10, 1.5, R.roadZ - ROAD / 2 - 0.95);
  root.add(sign, signPost);
  world.addStaticBox(R.roadX + 10, 1.5, R.roadZ - ROAD / 2 - 0.95, 0.1, 1.5, 0.1);

  // Mappa: strada, sabbia e mare
  world.mapData.zones = world.mapData.zones || [];
  world.mapData.zones.push(
    { x0: R.x0, z0: R.shore, x1: R.x1, z1: R.shore + 60, color: '#2a6f95' },
    { x0: R.x0, z0: promEdge, x1: R.x1, z1: R.shore, color: '#e3cf98' },
    { x0: R.x0, z0: R.roadZ - ROAD / 2, x1: R.x1, z1: promEdge, color: '#23262b' },
    { x0: R.roadX - ROAD / 2, z0: zTop, x1: R.roadX + ROAD / 2, z1: R.roadZ, color: '#23262b' },
  );
  world.mapData.landmarks = world.mapData.landmarks || [];
  world.mapData.landmarks.push({ x: cx, z: promEdge + 14, type: 'riviera', name: 'Riviera' });

  return {
    update(t) {
      waveTex.offset.set(t * 0.004, t * 0.012);
      foam.material.opacity = 0.55 + Math.sin(t * 1.3) * 0.3;
      foam.position.z = R.shore + 2.8 + Math.sin(t * 1.3) * 0.5;
    },
  };
}
