// Negozi di quartiere: Pasticceria (dolci che rendono felici), Fiorista (mazzi da portare anche al cimitero)
// e Tabacchi (sigarette a € 10, −2 Aura). Interni costruiti con gli helper di Interior (coordinate locali).
import * as THREE from 'three';

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });

function checkerFloor(a, b, n = 8) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const s = 256 / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { g.fillStyle = (x + y) % 2 ? a : b; g.fillRect(x * s, y * s, s, s); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 3);
  return t;
}

/** Bancone con vetrina refrigerata (vetro trasparente sopra). */
function counter(I, x, z, w, color) {
  I.box(w, 0.95, 0.75, std(color, { roughness: 0.4 }), x, 0.475, z, { solid: true, shadow: true });
  I.box(w + 0.05, 0.05, 0.8, std(0xf4f1ea, { roughness: 0.2 }), x, 0.975, z);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: 0.85, roughness: 0.05, ior: 1.5, transparent: true, opacity: 0.35 });
  I.box(w, 0.45, 0.04, glass, x, 1.25, z + 0.36);
  I.box(w, 0.04, 0.7, glass, x, 1.47, z);
}

export function buildPastry(I) {
  const w = 12, d = 9, h = 3.3;
  const rng = I.rng;
  I.room({ w, d, h, floorMat: std(0xffffff, { map: checkerFloor('#f4ece2', '#c98a9a'), roughness: 0.25 }), wallMat: std(0xfbe9ee, { roughness: 0.9 }), trim: 0x8a3a52 });
  I.ambient(0xfff4f6, 0x8a6a70, 0.6);
  for (const x of [-3, 0, 3]) I.light(x, h - 0.15, -1, 0xfff1e6, 12, { fixture: 'pendant', shadow: x === 0 });
  I.sign('PASTICCERIA', '#ffc2d6', 3.6, 0.6, 0, h - 0.5, -d / 2 + 0.04, 0, 'rgba(60,20,34,0.95)');
  counter(I, 0, -1.6, 7, 0xb05a76);
  // Vassoi di dolci in vetrina: sfogliatelle, babà, cannoli, bignè, zeppole
  const kinds = [
    { geo: new THREE.ConeGeometry(0.07, 0.06, 12), color: 0xe3b06a },
    { geo: new THREE.CylinderGeometry(0.045, 0.06, 0.1, 12), color: 0xc8823a },
    { geo: new THREE.CapsuleGeometry(0.03, 0.12, 4, 8), color: 0xe8c48a, rot: true },
    { geo: new THREE.SphereGeometry(0.045, 10, 8), color: 0xf2d8a0 },
    { geo: new THREE.TorusGeometry(0.05, 0.022, 8, 16), color: 0xd89a5a, flat: true },
  ];
  kinds.forEach((k, ki) => {
    const tray = I.box(1.2, 0.02, 0.5, std(0xd8d8d8, { metalness: 0.6, roughness: 0.3 }), -2.8 + ki * 1.4, 1.02, -1.6);
    void tray;
    const n = 12;
    const inst = new THREE.InstancedMesh(k.geo, std(k.color, { roughness: 0.6 }), n);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (let i = 0; i < n; i++) {
      const px = -2.8 + ki * 1.4 - 0.45 + (i % 4) * 0.3, pz = -1.75 + Math.floor(i / 4) * 0.15;
      if (k.rot) q.setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)); else if (k.flat) q.setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)); else q.identity();
      m.compose(new THREE.Vector3(px, 1.08, pz), q, new THREE.Vector3(1, 1, 1));
      inst.setMatrixAt(i, m);
    }
    I.group.add(inst);
  });
  // Torte sugli scaffali alle spalle del pasticcere
  for (let i = 0; i < 5; i++) {
    I.box(1.6, 0.05, 0.4, std(0xffffff), -3.4 + i * 1.7, 1.4, -d / 2 + 0.3);
    const cake = I.mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.16, 20), std([0xf4e2c8, 0x6b3a22, 0xffc2d6, 0xf2f0e8, 0xd94a5a][i], { roughness: 0.6 }), -3.4 + i * 1.7, 1.5, -d / 2 + 0.3);
    void cake;
    I.mesh(new THREE.SphereGeometry(0.035, 8, 6), std(0xc8102e), -3.4 + i * 1.7, 1.6, -d / 2 + 0.3);
  }
  I.npc({ shirt: 0xffffff, pants: 0xffffff, sleeves: 'long', cap: 0xffffff, sex: rng() < 0.5 ? 'f' : 'm' }, 0.5, -2.6, 0);
  // Tavolino con due sedie
  I.table(3.6, 2.2, 0.8, 0.8, std(0xf4f1ea, { roughness: 0.4 }));
  I.chair(3.6, 2.9, Math.PI, 0xb05a76);
  I.chair(3.6, 1.5, 0, 0xb05a76);
  I.plant(-w / 2 + 0.6, d / 2 - 0.7, 1.0);
  I.interact(0, -0.6, 'scegliere i dolci al banco', 'shop', { shop: 'pastry' }, 1.8);
  return { w, d, h };
}

export function buildFlorist(I) {
  const w = 11, d = 9, h = 3.3;
  const rng = I.rng;
  I.room({ w, d, h, floorMat: std(0xffffff, { map: checkerFloor('#e6e0d2', '#b9c4a6'), roughness: 0.6 }), wallMat: std(0xe8f2e0, { roughness: 0.95 }), trim: 0x3a5a2a });
  I.ambient(0xf6fff0, 0x6b7a5a, 0.6);
  for (const x of [-2.5, 2.5]) I.light(x, h - 0.15, 0, 0xfffbe8, 12, { fixture: 'panel', shadow: x < 0 });
  I.sign('✿ FIORI', '#a6f08a', 3, 0.6, 0, h - 0.5, -d / 2 + 0.04, 0, 'rgba(14,40,18,0.95)');
  // Secchi di fiori a gradoni lungo le pareti
  const flowerCols = [0xc8102e, 0xffffff, 0xf0d060, 0xff7aa2, 0x9b59b6, 0xff8c1a, 0xf2e6b8];
  const heads = [];
  for (const side of [-1, 1]) {
    for (let step = 0; step < 3; step++) {
      I.box(0.5, 0.35 + step * 0.35, 6, std(0x6b4a2b), side * (w / 2 - 0.4 - step * 0.5), (0.35 + step * 0.35) / 2, 0, { solid: step === 0 });
      for (let k = 0; k < 9; k++) {
        const z = -2.6 + k * 0.65, x = side * (w / 2 - 0.4 - step * 0.5), y = 0.35 + step * 0.35;
        I.mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.3, 10), std(0x8a8f96, { metalness: 0.6, roughness: 0.4 }), x, y + 0.15, z);
        const col = flowerCols[Math.floor(rng() * flowerCols.length)];
        for (let f = 0; f < 7; f++) heads.push([x + (rng() - 0.5) * 0.2, y + 0.55 + rng() * 0.2, z + (rng() - 0.5) * 0.2, col]);
      }
    }
  }
  const inst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 8, 6), std(0xffffff, { roughness: 0.75 }), heads.length);
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  heads.forEach(([x, y, z, col], i) => { m.makeTranslation(x, y, z); inst.setMatrixAt(i, m); inst.setColorAt(i, c.set(col)); });
  I.group.add(inst);
  // Banco con carta da regalo e fiorista
  I.box(3.4, 0.95, 0.8, std(0x3a5a2a, { roughness: 0.6 }), 0, 0.475, -2.6, { solid: true, shadow: true });
  I.box(3.5, 0.05, 0.9, std(0xd8c8a8), 0, 0.975, -2.6);
  I.mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.8, 10), std(0xf4c2d0), -1, 1.05, -2.6).rotation.z = Math.PI / 2;
  I.npc({ shirt: 0x3a5a2a, pants: 0x2b2b33, sex: rng() < 0.6 ? 'f' : 'm' }, 0.4, -3.4, 0);
  I.plant(0, d / 2 - 1.2, 1.3);
  I.interact(0, -1.6, 'comprare dei fiori (anche per il cimitero)', 'shop', { shop: 'florist' }, 1.8);
  return { w, d, h };
}

export function buildTobacco(I) {
  const w = 10, d = 8, h = 3.1;
  const rng = I.rng;
  I.room({ w, d, h, floorMat: std(0xffffff, { map: checkerFloor('#d8d8d4', '#9aa0a8'), roughness: 0.4 }), wallMat: std(0xeef0f4, { roughness: 0.9 }), trim: 0x1d2a5a });
  I.ambient(0xf4f8ff, 0x6a6e78, 0.55);
  I.light(0, h - 0.15, -0.5, 0xf6f9ff, 13, { fixture: 'panel', shadow: true });
  I.sign('T  TABACCHI', '#ffffff', 3.2, 0.6, 0, h - 0.5, -d / 2 + 0.04, 0, 'rgba(16,30,90,0.97)');
  // Espositore di pacchetti alle spalle del tabaccaio
  I.box(6, 2, 0.35, std(0x2b2b30, { roughness: 0.5 }), 0, 1.3, -d / 2 + 0.25);
  const packs = [];
  for (let r = 0; r < 6; r++) for (let k = 0; k < 22; k++) packs.push([-2.75 + k * 0.26, 0.5 + r * 0.3, -d / 2 + 0.45, [0xffffff, 0xc8102e, 0x1d3f8f, 0xf0c020, 0x2a2a2e, 0x3fa34d][Math.floor(rng() * 6)]]);
  const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.26, 0.06), std(0xffffff, { roughness: 0.5 }), packs.length);
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  packs.forEach(([x, y, z, col], i) => { m.makeTranslation(x, y, z); inst.setMatrixAt(i, m); inst.setColorAt(i, c.set(col)); });
  I.group.add(inst);
  // Bancone, gratta e vinci e avviso sul fumo
  I.box(4, 1.0, 0.8, std(0x1d2a5a, { roughness: 0.4 }), 0, 0.5, -1.9, { solid: true, shadow: true });
  I.box(4.1, 0.05, 0.9, std(0xd8d8d8, { metalness: 0.5, roughness: 0.3 }), 0, 1.02, -1.9);
  for (let i = 0; i < 6; i++) I.box(0.25, 0.35, 0.02, std([0xf0c020, 0xc8102e, 0x16b6a8][i % 3]), -1.8 + i * 0.32, 1.25, -1.55);
  I.sign('IL FUMO UCCIDE · VIETATO AI MINORI', '#ffffff', 3.4, 0.35, 0, 2.6, -d / 2 + 0.44, 0, 'rgba(20,20,20,0.95)');
  I.npc({ shirt: 0x6b6b70, pants: 0x2b2b33, glasses: true, sex: 'm' }, 0.5, -2.8, 0);
  I.plant(w / 2 - 0.6, d / 2 - 0.7, 0.9);
  I.interact(0, -0.9, 'comprare al banco dei tabacchi', 'shop', { shop: 'tobacco' }, 1.8);
  return { w, d, h };
}
