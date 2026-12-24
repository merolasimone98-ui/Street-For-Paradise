// Luce delle basiliche secondo l'ora: il sole gira attorno alla chiesa (altare a est, facciata a ovest) ed entra davvero dalle
// finestre con le ombre del muro, le vetrate colorano il pavimento, i raggi si vedono nell'aria; di sera restano lampadari,
// candele e la penombra. L'environment map è una piccola chiesa dipinta (finestre chiare, lampade, pavimento) rifatta quando
// la luce cambia. Numero di luci costante (basilica.js): qui cambiano solo intensità, colori e direzione.
import * as THREE from 'three';
import { graphicsOf } from './graphics-quality.js';
import { loadSettings } from './settings.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const _c = new THREE.Color(), _d = new THREE.Vector3();

export class ChurchLight {
  /** I = interno costruito da basilica.js; pmrem = PMREMGenerator; setEnv(texture|null) = dove mettere l'ambiente. */
  constructor(I, pmrem, setEnv) {
    this.I = I;
    this.C = I.church;
    this.pmrem = pmrem;
    this.setEnv = setEnv;
    this.sunA = 99;
    this.envDay = -1;
    this.rt = null;
    this.wait = 0;
    this.frame = 0;
    this.focus = new THREE.Vector3(1e6, 0, 0);
    const g = graphicsOf(loadSettings());
    this.fine = g.tier === 'ultra';
    this.fx = g.tier !== 'low' && !this.C.half;
    if (this.C.shadow) { this.C.sun.shadow.autoUpdate = false; this.C.top.shadow.autoUpdate = false; }
    this.build();
  }

  /** Macchie di luce colorata sul pavimento e raggi nell'aria (una mesh ciascuno, geometria riscritta quando il sole si sposta). */
  build() {
    const add = (o) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexColors: true, toneMapped: false, ...o });
    this.spotGeo = new THREE.BufferGeometry(); this.beamGeo = new THREE.BufferGeometry();
    this.spots = new THREE.Mesh(this.spotGeo, add({ map: this.softGlass(this.C.M.glassTex), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.beams = new THREE.Mesh(this.beamGeo, add({ map: this.beamTexture() }));
    for (const m of [this.spots, this.beams]) { m.frustumCulled = false; m.renderOrder = 3; m.visible = false; this.I.group.add(m); }
  }

  /** Copia sfocata della vetrata: i bordi dei colori si perdono con la distanza. */
  softGlass(tex) {
    const src = tex.image, w = Math.min(512, src.width >> 2), h = Math.min(512, src.height >> 2), a = document.createElement('canvas'), b = document.createElement('canvas');
    a.width = Math.max(8, w >> 3); a.height = Math.max(8, h >> 3); a.getContext('2d').drawImage(src, 0, 0, a.width, a.height);
    b.width = w; b.height = h; const g = b.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, w, h); g.globalAlpha = 0.72; g.drawImage(a, 0, 0, w, h);
    const t = new THREE.CanvasTexture(b); t.colorSpace = THREE.SRGBColorSpace; this.soft = t; return t;
  }

  /** Bordi morbidi del raggio (u attraverso) e pulviscolo appena accennato. */
  beamTexture() {
    const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d'), q = g.createLinearGradient(0, 0, 128, 0);
    for (const [s, k] of [[0, 0], [0.18, 0.55], [0.5, 1], [0.82, 0.55], [1, 0]]) { const v = Math.round(255 * k); q.addColorStop(s, `rgb(${v},${v},${v})`); }
    g.fillStyle = q; g.fillRect(0, 0, 128, 256);
    g.globalCompositeOperation = 'multiply'; for (let i = 0; i < 26; i++) { const v = 205 + ((i * 53) % 50); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect((i * 37) % 128, 0, 3 + (i % 5) * 3, 256); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; this.beamTex = t; return t;
  }

  /** Direzione verso il sole (locale) e quanto è alto (0-1). */
  sunAt(h) {
    const A = ((h - 6) / 12) * Math.PI, s = Math.sin(A), el = Math.max(0.05, s * 0.9);
    return { dir: _d.set(Math.sin(A) * Math.cos(el), Math.sin(el), -Math.cos(A) * Math.cos(el)), k: h > 6.15 && h < 17.85 ? smooth(0.03, 0.3, s) : 0, low: 1 - smooth(0.15, 0.6, s), A };
  }

  update(dt, hour, focus) {
    const C = this.C, M = C.M, L = C.look, day = smooth(5.6, 7.4, hour) * (1 - smooth(17.7, 19.7, hour)), S = this.sunAt(hour), warm = day * S.low, night = 1 - day;
    // Vetri: chiari di giorno, arancio al tramonto, blu profondo di notte
    const k = (L.glass === 'istoriate' ? 1.55 : 1.25) * (0.07 + 0.93 * day);
    if (this.glassK !== k || this.glassW !== warm) {
      this.glassK = k; this.glassW = warm; _c.setRGB(1, 1, 1).lerp(new THREE.Color(1.15, 0.72, 0.42), warm * 0.75).lerp(new THREE.Color(0.35, 0.5, 1.1), night);
      for (const m of [M.glass, M.rose]) if (m) { m.emissive.copy(_c); m.emissiveIntensity = k; }
    }
    // Luce diffusa, lampadari, altare e candele
    C.hemi.intensity = L.fill * (0.3 + 0.7 * day); C.hemi.color.setRGB(1, 0.955, 0.89).lerp(_c.setRGB(0.95, 0.74, 0.5), night * 0.8);
    C.top.intensity = 0.34 + 0.5 * day; C.top.color.setRGB(1, 0.94, 0.86).lerp(_c.setRGB(1, 0.78, 0.52), night);
    this.t = (this.t || 0) + dt;
    C.pts.forEach((l, i) => { l.intensity = (11 + 26 * night) * (1 + Math.sin(this.t * 7 + i * 2) * 0.015); });
    C.altar.intensity = (15 + 22 * night) * (1 + Math.sin(this.t * 9.1) * 0.02);
    if (C.candle) C.candle.intensity = (2.4 + 2.6 * night) * (1 + Math.sin(this.t * 11) * 0.07 + Math.sin(this.t * 23.7) * 0.05);
    for (const m of [this.I.domeMat, this.I.apseMat, this.I.pantMat]) if (m) m.emissiveIntensity = (m === this.I.domeMat ? 0.2 : 0.16) * day + 0.07;

    // Sole vero: passa solo dalle finestre grazie alle ombre dei muri (senza ombre resta spento: attraverserebbe le pareti)
    C.sun.intensity = (C.shadow ? 1 : 0) * S.k * (L.glass === 'istoriate' ? 1.5 : 2.2) * (1 - 0.25 * S.low); C.sun.color.setRGB(1, 0.93, 0.8).lerp(_c.setRGB(1, 0.62, 0.32), S.low * 0.8);
    this.frame++;
    this.wait -= dt;
    const moved = Math.hypot(focus.x - this.focus.x, focus.z - this.focus.z) > 3.5, turned = Math.abs(S.A - this.sunA) > 0.012;
    if (moved || turned || this.wait <= 0) {
      this.wait = 1.2;
      if (moved) this.focus.copy(focus);
      const px = Math.round(this.focus.x * 4) / 4, pz = Math.round(this.focus.z * 4) / 4;
      C.sun.target.position.set(px, 2, pz); C.sun.position.copy(S.dir).multiplyScalar(60).add(C.sun.target.position); C.sun.target.updateMatrixWorld(); C.sun.updateMatrixWorld();
      if (C.shadow && C.sun.intensity > 0) C.sun.shadow.needsUpdate = true;
      if (turned) { this.sunA = S.A; if (this.fx) this.project(S); }
    }
    this.spots.visible = this.beams.visible = this.fx && S.k > 0.02;
    this.spots.material.color.setScalar(S.k * (L.glass === 'istoriate' ? 0.34 : 0.1)); this.beams.material.color.setRGB(1, 0.86, 0.66).multiplyScalar(S.k * (L.glass === 'istoriate' ? 0.036 : 0.03));

    // Luce dall'alto con la sua telecamera d'ombra a 7 m: ombre di contatto di persone, banchi e colonne
    const T = C.top; T.target.position.set(focus.x, 0, focus.z); T.position.set(focus.x + 1.4, 7, focus.z + 1.1); T.target.updateMatrixWorld();
    if (C.shadow && (this.fine || this.frame % 2 === 0)) T.shadow.needsUpdate = true;

    if (Math.abs(day - this.envDay) > 0.07 || (this.envDay < 0)) { this.envDay = day; this.environment(day, warm); }
  }

  /** Proietta le finestre lungo i raggi: riquadri colorati sul pavimento e lame di luce fino a terra. */
  project(S) {
    const C = this.C, D = C.dims, d = S.dir, P = [], UV = [], CO = [], BP = [], BU = [], BC = [], [nx] = C.M.glass.userData.cells, quad = (A, U, K, p, u, c) => { for (const i of [0, 1, 2, 0, 2, 3]) { A.push(...p[i]); U.push(...u[i]); K.push(c[i], c[i], c[i]); } };
    if (S.k > 0) for (const w of C.wins) {
      const face = w.nx * d.x + w.nz * d.z; // il sole deve stare dietro la finestra
      if (face > -0.12) continue;
      const hh = w.kind === 'pointed' ? w.h * 0.93 : w.h, half = w.w / 2, at = (s, y) => [w.x + w.ux * s * half, y, w.z + w.uz * s * half];
      const drop = (p, m = 1e4) => { const t = Math.min(m, (p[1] - 0.02) / d.y); return [p[0] - d.x * t, p[1] - d.y * t, p[2] - d.z * t]; };
      const a = at(-1, w.y), b = at(1, w.y), c = at(1, w.y + hh), e = at(-1, w.y + hh), q = [a, b, c, e].map((p) => drop(p)), mx = (q[0][0] + q[2][0]) / 2, mz = (q[0][2] + q[2][2]) / 2;
      const lim = Math.abs(w.x) > D.P + 0.5 && Math.abs(w.nx) > 0.5 ? (w.y > D.ys * 0.6 ? D.P : D.X) : D.X, fade = 1 - smooth(0.78, 1.08, Math.abs(mx) / lim), fz = 1 - smooth(D.Z0 - 3, D.Z0 + 1, Math.abs(mz));
      const s0 = Math.min(1, -face * 1.6), f = fade * fz * s0;
      const u0 = (w.c % nx) / nx, u1 = u0 + 1 / nx, uv = w.kind === 'rose' ? [[0.1, 0.02], [0.9, 0.02], [0.9, 0.98], [0.1, 0.98]] : [[u1, 0.02], [u0, 0.02], [u0, 0.96], [u1, 0.96]];
      if (f > 0.03) quad(P, UV, CO, q, uv, [f, f, f, f]);
      // Raggi: due lame verticali e due inclinate, che svaniscono verso terra (o nell'aria, col sole basso)
      const g = s0 * Math.min(1, w.w / 2), m1 = Math.min(26, (w.kind === 'rose' ? 26 : D.X * 1.5) / Math.max(0.2, Math.hypot(d.x, d.z))), e1 = f > 0.03 ? 0.1 : 0, lane = [[0, 0], [1, 0], [1, 1], [0, 1]];
      for (const s of [-0.45, 0.4]) { const m = at(s, w.y), n = at(s, w.y + hh); quad(BP, BU, BC, [m, n, drop(n, m1), drop(m, m1)], lane, [g, g, g * e1, g * e1]); }
      for (const y of [0.35, 0.72]) { const m = at(-1, w.y + hh * y), n = at(1, w.y + hh * y); quad(BP, BU, BC, [m, n, drop(n, m1), drop(m, m1)], lane, [g, g, g * e1, g * e1]); }
    }
    for (const [geo, p, u, c] of [[this.spotGeo, P, UV, CO], [this.beamGeo, BP, BU, BC]]) {
      geo.setAttribute('position', new THREE.Float32BufferAttribute(p.length ? p : [0, -9, 0, 0, -9, 0, 0, -9, 0], 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(u.length ? u : [0, 0, 0, 0, 0, 0], 2)); geo.setAttribute('color', new THREE.Float32BufferAttribute(c.length ? c : new Array(9).fill(0), 3));
    }
  }

  /** Ambiente riflesso da marmi, ori e canne dell'organo: pareti, volta, finestre e lampade dipinte. */
  environment(day, warm) {
    if (!this.pmrem) return;
    const L = this.C.look, sc = new THREE.Scene(), junk = [], wall = new THREE.Color(L.wall), vault = new THREE.Color(L.vault), k = 0.12 + 0.34 * day, lum = L.fill;
    const box = (color, w, h, d, x, y, z, side = THREE.FrontSide) => { const g = new THREE.BoxGeometry(w, h, d), m = new THREE.MeshBasicMaterial({ color, side }); junk.push(g, m); const o = new THREE.Mesh(g, m); o.position.set(x, y, z); sc.add(o); };
    const dim = (c, q) => c.clone().multiplyScalar(q * lum).lerp(_c.setRGB(0.12, 0.07, 0.035), (1 - day) * 0.45);
    box(dim(wall, k), 13, 16, 46, 0, 6, 0, THREE.BackSide); box(dim(vault, k * 1.25), 13, 0.2, 46, 0, 13.6, 0); box(dim(new THREE.Color(0x8a7a66), k * 0.75), 13, 0.2, 46, 0, -1.6, 0);
    const win = new THREE.Color(1, 0.97, 0.9).lerp(new THREE.Color(1.2, 0.7, 0.4), warm * 0.7).multiplyScalar((L.glass === 'istoriate' ? 2.2 : 4.2) * day + 0.05);
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { box(win, 0.1, 4.4, 1.5, s * 6.3, 5, -18 + i * 7.2); box(win, 0.1, 2.4, 1.3, s * 6.3, 11, -18 + i * 7.2); }
    const lamp = new THREE.Color(1, 0.72, 0.4).multiplyScalar(3 + 8 * (1 - day)); for (const z of [-9, 3, 14]) box(lamp, 1.6, 0.25, 1.6, 0, 5.4, z); box(lamp, 3, 0.4, 0.2, 0, 2.2, -21);
    const rt = this.pmrem.fromScene(sc, 0.035);
    this.setEnv(rt.texture);
    if (this.rt) this.rt.dispose();
    this.rt = rt;
    junk.forEach((o) => o.dispose());
  }

  dispose() {
    this.setEnv(null);
    if (this.rt) { this.rt.dispose(); this.rt = null; }
    for (const t of [this.soft, this.beamTex]) if (t) t.dispose();
  }
}
