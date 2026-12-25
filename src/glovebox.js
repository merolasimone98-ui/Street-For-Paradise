// Vano portaoggetti dell'auto (game.insurance lo apre con il tasto O): sportello con maniglia, luce interna, libretto di
// uso e manutenzione e certificato di assicurazione, più le tappe del gesto della mano destra. L'incavo nella plancia è
// di carbody.js (layout.glove); lo sportello si crea solo sull'auto che guidi o sul taxi in cui viaggi (updateCockpit).
import * as THREE from 'three';
import { gripNode } from './hands.js';
import { heldPaper } from './walletart.js';
import { heldPlate, heldPlateSize } from './plateart.js';
import { PBR, canvasTexture, softBox } from './pbrtex.js';
import { disposeObject3D } from './ui.js';

const OPEN = -1.32; // rotazione dello sportello aperto (rad, verso il passeggero)
const sm = (k) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };

export class GloveBox {
  constructor(vehicle) {
    this.v = vehicle;
    const o = vehicle.layout, B = o.glove, R = vehicle.carRig, cabin = vehicle.cabin;
    this.B = B;
    const w = B.x1 - B.x0 + 0.012, h = B.y1 - B.y0 + 0.02, cx = (B.x0 + B.x1) / 2;
    this.group = new THREE.Group();
    cabin.add(this.group);
    const trim = R.trim, dark = PBR.plastic(0x0d0e10, { rough: 0.8 });
    this.mats = [dark];
    const add = (parent, mat, geo, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
      m.castShadow = false; m.receiveShadow = true; m.userData.noDeform = true;
      parent.add(m);
      return m;
    };
    // Sportello incernierato in basso: pannello, bordo rialzato, vaschetta interna, fianchi e maniglia
    const door = new THREE.Group();
    door.position.set(cx, B.y0 - 0.01, B.z - 0.002);
    this.group.add(door);
    add(door, trim, softBox(w, h, 0.016, 0.006, 2), 0, h / 2, -0.008);
    add(door, dark, softBox(w * 0.86, h * 0.62, 0.006, 0.003, 1), 0, h * 0.45, 0.002);
    for (const e of [-1, 1]) add(door, dark, new THREE.BoxGeometry(0.006, h * 0.52, 0.05), e * w * 0.43, h * 0.3, 0.024);
    const lx = w * 0.5 - 0.085, ly = h - 0.032;
    add(door, dark, softBox(0.1, 0.034, 0.008, 0.004, 2), lx, ly, -0.0165);
    this.latch = add(door, R.metal, softBox(0.076, 0.016, 0.01, 0.004, 2), lx, ly, -0.0235);
    this.door = door;
    // Contenuto: libretto dell'auto, panno, luce sul cielo del vano (solo emissiva)
    const deep = B.d - 0.03, zc = B.z + 0.015 + deep / 2, bx = Math.max(cx, B.x1 - 0.14);
    const book = PBR.vinyl(0x15283f), cloth = PBR.fabric(0xb0432f);
    this.mats.push(book, cloth);
    this.lit = [book, cloth]; // libretto e panno prendono un po' della luce del vano
    book.emissive.set(0x2a4568); cloth.emissive.set(0xb0432f);
    add(this.group, book, softBox(Math.min(0.2, w - 0.045), 0.022, Math.min(0.15, deep), 0.006, 2), bx, B.y0 + 0.014, zc, 0, 0.05);
    if (w > 0.3) add(this.group, cloth, softBox(0.1, 0.035, Math.min(0.1, deep), 0.015, 2), B.x0 + 0.075, B.y0 + 0.018, zc, 0, 0.3);
    this.glow = new THREE.MeshStandardMaterial({ color: 0x2a2620, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.6 });
    this.mats.push(this.glow);
    add(this.group, this.glow, new THREE.BoxGeometry(0.05, 0.005, 0.02), cx, B.y1 - 0.004, B.z + 0.05);
    // Rivestimento floccato: la luce del vano scende dall'alto e si spegne verso il fondo (emissiva, nessuna luce in più)
    const fall = canvasTexture('glove-fall', 64, (g, W, H) => {
      const q = g.createLinearGradient(0, 0, 0, H);
      q.addColorStop(0, '#fff2dc'); q.addColorStop(0.35, '#8d7a5c'); q.addColorStop(1, '#241d13');
      g.fillStyle = q; g.fillRect(0, 0, W, H);
    });
    this.lining = new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.95, side: THREE.BackSide, emissive: 0xffc88a, emissiveMap: fall, emissiveIntensity: 0 });
    this.mats.push(this.lining);
    add(this.group, this.lining, new THREE.BoxGeometry(B.x1 - B.x0 - 0.004, B.y1 - B.y0 - 0.004, B.d - 0.004), cx, (B.y0 + B.y1) / 2, B.z + B.d / 2 + 0.004);
    // Il certificato riposto sopra il libretto
    this.slot = new THREE.Group();
    this.slot.position.set(bx, B.y0 + 0.028, zc);
    this.slot.rotation.set(-Math.PI / 2 + 0.03, 0, Math.PI - 0.08); // si legge dal sedile
    this.group.add(this.slot);
    this.paper = null;
    // La targa ancora da montare sta appoggiata sopra il libretto, inclinata verso il sedile
    this.rack = new THREE.Group();
    this.rack.position.set(cx, B.y0 + 0.06, B.z + 0.072);
    this.rack.rotation.set(-Math.PI / 2 - 0.34, 0, Math.PI);
    this.group.add(this.rack);
    this.plate = null;
    // Prese della mano destra: maniglia, dentro il vano, finestrini
    this.latchGrip = gripNode(door, 'L', [lx, ly, -0.024], [1, 0.2, 0.3], [0.12, -0.72, 0.68], 0.0085, { out: 0.35 });
    this.inGrip = gripNode(cabin, 'L', [bx + 0.01, B.y0 + 0.06, B.z + 0.045], [1, 0.12, 0.1], [0.08, -0.95, 0.3], 0.011, { out: 0.35 });
    this.hand = null; // { a, b, w } letto da Vehicle.handGrips
    this.lean = { x: 0.34, y: 0.3, z: 0.42, hx: 0.12, hy: -0.32, k: 0 };
    this.open = 0;
    this.setOpen(0);
  }

  /** Apre lo sportello (0-1): rotazione e luce interna. */
  setOpen(k) {
    this.open = k;
    this.door.rotation.x = OPEN * sm(k);
    const on = sm(k * 2.5);
    this.glow.emissiveIntensity = 2.4 * on;
    this.lining.emissiveIntensity = 0.55 * on;
    for (const m of this.lit) m.emissiveIntensity = 0.16 * on;
  }

  /** Certificato dentro il vano (mostrato con lo sportello aperto). */
  setPaper(on) {
    if (on === !!this.paper) return;
    if (this.paper) { this.paper.removeFromParent(); disposeObject3D(this.paper); this.paper = null; }
    if (!on) return;
    this.paper = heldPaper('policy', true);
    this.paper.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.userData.noDeform = true; } });
    this.slot.add(this.paper);
  }

  /** Targa sciolta dentro il vano (mostrata con lo sportello aperto), a misura del vano. */
  setPlate(on) {
    if (on === !!this.plate) return;
    if (this.plate) { this.plate.removeFromParent(); disposeObject3D(this.plate); this.plate = null; }
    if (!on) return;
    const B = this.B, k = Math.min(1, (B.x1 - B.x0 - 0.02) / heldPlateSize(true).w);
    this.plate = heldPlate(true);
    this.plate.scale.setScalar(k);
    this.plate.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.userData.noDeform = true; } });
    this.rack.add(this.plate);
  }

  /** Centro del vano nel mondo (inquadratura del gesto). */
  center(out) { const B = this.B; return this.v.cabin.localToWorld(out.set((B.x0 + B.x1) / 2 + 0.05, (B.y0 + B.y1) / 2, B.z)); }

  /** Lascia tutto com'era: mano sul volante, sportello chiuso, busto dritto. */
  rest() { this.hand = null; this.lean.k = 0; this.setOpen(0); }
}
