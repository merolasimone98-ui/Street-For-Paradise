// Il mondo visto dall'aereo in volo: cielo, sole, stelle, campagne, mare, luci delle città di notte, nuvole con spessore e
// l'aeroporto vero e proprio (pista, vie di rullaggio, aerostazione, torre, hangar, aerei fermi, monumento della città).
// L'aereo resta fermo nell'origine: è il mondo che scorre e si inclina al contrario (rullata, salita, virate, atterraggio).
// Terra e nuvole lontane le calcola uno shader su una cupola (raggio contro piano e strato di nuvole a passi), così l'
// orizzonte arriva a cento chilometri senza geometria; vicino alla pista ci sono oggetti veri che ricevono le ombre.
import * as THREE from 'three';
import { prng, canvasTexture, softBox, PbrBatch } from './pbrtex.js';
import { BM } from './bigmat.js';
import { AIRLINES } from './airportdata.js';
import { displayPlane, glowMaterial, glowPoints } from './aircraft.js';
import { buildMonumentModel } from './landmarks.js';
import { MOBILE } from './settings.js';

const TAU = Math.PI * 2;
const smooth = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Quota delle ruote rispetto al pavimento della cabina. */
export const WHEELS_Y = -3.46;

const SKY = {
  nightTop: new THREE.Color(0x040814), nightHor: new THREE.Color(0x121a30),
  dawnTop: new THREE.Color(0x35497f), dawnHor: new THREE.Color(0xf0a36c),
  dayTop: new THREE.Color(0x2c69c4), dayHor: new THREE.Color(0xc6dcf0),
};

/* ---------- Texture ---------- */
let NOISE = null;
/** Rumore frattale che si ripete senza giunture: R ampio, G medio, B fine. */
function noiseTexture() {
  if (NOISE) return NOISE;
  const N = 256, data = new Uint8Array(N * N * 4), rnd = prng(4711);
  const oct = (f) => { const a = new Float32Array(f * f); for (let i = 0; i < a.length; i++) a[i] = rnd(); return { f, a }; };
  const layers = [[4, 8, 16, 32, 64], [8, 16, 32, 64, 128], [16, 32, 64, 128]].map((l) => l.map(oct));
  const at = ({ f, a }, x, y) => {
    const u = (x / N) * f, v = (y / N) * f, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j;
    const p = s * s * (3 - 2 * s), q = t * t * (3 - 2 * t), i1 = (i + 1) % f, j1 = (j + 1) % f;
    const e = a[j * f + i] + (a[j * f + i1] - a[j * f + i]) * p, g = a[j1 * f + i] + (a[j1 * f + i1] - a[j1 * f + i]) * p;
    return e + (g - e) * q;
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    layers.forEach((l, c) => {
      let v = 0, k = 0.5, sum = 0;
      for (const o of l) { v += at(o, x, y) * k; sum += k; k *= 0.52; }
      data[(y * N + x) * 4 + c] = Math.round(255 * Math.min(1, Math.max(0, (v / sum - 0.5) * 1.75 + 0.5)));
    });
    data[(y * N + x) * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.userData = { sharedAsset: true };
  t.needsUpdate = true;
  NOISE = t;
  return t;
}

/** Campagna dall'alto: appezzamenti, siepi, strade, paesi, boschi (si ripete senza giunture). */
function landTexture() {
  return canvasTexture('av:land', 1024, (g, w, h, rnd) => {
    const crops = ['#6d8344', '#7f9150', '#9aa05a', '#b7a568', '#c3b27a', '#8a7650', '#5b7440', '#a39254', '#74884a', '#cdbd86'];
    g.fillStyle = '#75874b';
    g.fillRect(0, 0, w, h);
    // Un disegno che sborda si ripete dall'altra parte
    const wrap = (x, y, r, fn) => { for (const a of [-w, 0, w]) for (const b of [-h, 0, h]) { if (x + a + r < 0 || x + a - r > w || y + b + r < 0 || y + b - r > h) continue; g.save(); g.translate(x + a, y + b); fn(); g.restore(); } };
    for (let i = 0; i < 520; i++) {
      const x = rnd() * w, y = rnd() * h, a = 0.35 + Math.floor(rnd() * 3) * 0.12 + (rnd() < 0.5 ? Math.PI / 2 : 0), pw = 34 + rnd() * 80, ph = 22 + rnd() * 52, c = crops[Math.floor(rnd() * crops.length)], n = 3 + Math.floor(rnd() * 5);
      wrap(x, y, 80, () => {
        g.rotate(a);
        g.fillStyle = c;
        g.fillRect(-pw / 2, -ph / 2, pw, ph);
        g.strokeStyle = 'rgba(30,40,14,0.09)';
        g.lineWidth = 1;
        for (let k = 1; k < n * 2; k++) { g.beginPath(); g.moveTo(-pw / 2, -ph / 2 + (ph * k) / (n * 2)); g.lineTo(pw / 2, -ph / 2 + (ph * k) / (n * 2)); g.stroke(); }
        g.strokeStyle = 'rgba(48,62,28,0.5)';
        g.lineWidth = 1.4;
        g.strokeRect(-pw / 2, -ph / 2, pw, ph);
      });
    }
    // Boschi
    for (let i = 0; i < 26; i++) {
      const x = rnd() * w, y = rnd() * h, r = 16 + rnd() * 46, pts = Array.from({ length: 60 }, () => [(rnd() + rnd() - 1) * r, (rnd() + rnd() - 1) * r * 0.75, 3 + rnd() * 6, rnd()]);
      wrap(x, y, r + 10, () => { for (const [px, py, q, s] of pts) { g.fillStyle = s < 0.5 ? '#35502a' : '#3f5c30'; g.beginPath(); g.arc(px, py, q, 0, 7); g.fill(); } });
    }
    // Strade
    g.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const v = rnd() < 0.5, p = rnd() * w, a = (rnd() - 0.5) * 120, b = (rnd() - 0.5) * 120;
      for (const o of [-w, 0, w]) {
        g.strokeStyle = '#a9a595';
        g.lineWidth = i < 3 ? 3 : 1.8;
        g.beginPath();
        if (v) { g.moveTo(p + o, 0); g.bezierCurveTo(p + a + o, h * 0.33, p + b + o, h * 0.66, p + o, h); } else { g.moveTo(0, p + o); g.bezierCurveTo(w * 0.33, p + a + o, w * 0.66, p + b + o, w, p + o); }
        g.stroke();
      }
    }
    // Paesi e cascine: tetti di coppi
    for (let i = 0; i < 34; i++) {
      const x = rnd() * w, y = rnd() * h, n = i < 9 ? 90 : 7, r = i < 9 ? 34 : 9;
      const roofs = Array.from({ length: n }, () => [(rnd() + rnd() - 1) * r, (rnd() + rnd() - 1) * r, 1.8 + rnd() * 3, 1.6 + rnd() * 2.2, rnd()]);
      wrap(x, y, r + 6, () => { for (const [px, py, a, b, s] of roofs) { g.fillStyle = s < 0.6 ? '#a4694c' : s < 0.85 ? '#c9c1b2' : '#8a8c90'; g.fillRect(px, py, a, b); } });
    }
  }, { srgb: true });
}

/** Luci di notte: paesi, strade e città (nero = niente luce). */
function lightsTexture() {
  return canvasTexture('av:lights', 1024, (g, w, h, rnd) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    const dot = (x, y, s, c) => { g.fillStyle = c; g.fillRect(((x % w) + w) % w, ((y % h) + h) % h, s, s); };
    const warm = ['#ffb45a', '#ffc987', '#ffdca8', '#fff2da', '#ff9d3c'];
    for (let i = 0; i < 20; i++) {
      const x = rnd() * w, y = rnd() * h, big = i < 5, n = big ? 900 : 120, r = big ? 95 : 26;
      for (let k = 0; k < n; k++) {
        // Vie a griglia: punti allineati, più fitti al centro
        const a = (rnd() + rnd() + rnd() - 1.5) * r, b = (rnd() + rnd() + rnd() - 1.5) * r, q = rnd() < 0.6;
        dot(x + (q ? Math.round(a / 7) * 7 : a), y + (q ? b : Math.round(b / 7) * 7), rnd() < 0.12 ? 2 : 1, warm[Math.floor(rnd() * 5)]);
      }
    }
    for (let i = 0; i < 9; i++) {
      const v = rnd() < 0.5, p = rnd() * w, a = (rnd() - 0.5) * 120;
      for (let k = 0; k < w; k += 5) { const s = Math.sin((k / w) * TAU) * a * 0.3; dot(v ? p + s : k, v ? k : p + s, 1, '#ff9d3c'); }
    }
  }, { srgb: true });
}

/* ---------- Cupola: cielo, terra e nuvole ---------- */
const DOME_V = `
  varying vec3 vDir;
  void main() {
    vDir = position;
    vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0);
    gl_Position = p.xyww;
  }`;
const DOME_F = `
  varying vec3 vDir;
  uniform mat4 uInv; uniform vec3 uPos; uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uSun; uniform vec3 uSunC; uniform vec3 uAmb; uniform vec3 uLit; uniform vec3 uShade;
  uniform float uNight; uniform float uCov; uniform float uSea; uniform float uVis; uniform vec4 uStrip;
  uniform sampler2D tLand; uniform sampler2D tNoise; uniform sampler2D tCity;
  const float H0 = 1350.0;
  const float H1 = 2250.0;
  float dens(vec3 q) {
    float n = texture2D(tNoise, q.xz / 12400.0).r * 0.58 + texture2D(tNoise, q.xz / 3300.0 + vec2(0.31, 0.17)).g * 0.28 + texture2D(tNoise, q.xz / 1150.0 + vec2(0.7, 0.1)).b * 0.14;
    float h = (q.y - H0) / (H1 - H0);
    float shape = smoothstep(0.0, 0.14, h) * (1.0 - smoothstep(0.3, 1.0, h)); // basi piatte, cime gonfie
    return clamp((n - uCov - (1.0 - shape) * 0.24) * 6.0, 0.0, 1.0);
  }
  vec3 sky(vec3 d) {
    float h = clamp(d.y * 1.45 + 0.05, 0.0, 1.0);
    vec3 c = mix(uHor, uTop, pow(h, 0.62));
    float s = max(dot(d, uSun), 0.0), haze = exp(-max(d.y, 0.0) * 9.0);
    return c + uSunC * (pow(s, 1400.0) * 9.0 + pow(s, 60.0) * 0.16 + pow(s, 7.0) * 0.1 + pow(s, 2.0) * 0.1 * haze);
  }
  void main() {
    vec3 d = normalize(vDir);
    vec3 o = (uInv * vec4(cameraPosition, 1.0)).xyz;
    o = vec3(o.x, max(0.4, uPos.y + o.y), uPos.z + o.z);
    vec3 col = sky(d);
    if (d.y < -0.0003) {
      float t = o.y / -d.y;
      vec2 p = o.xz + d.xz * t;
      vec3 a = texture2D(tLand, p / 3300.0).rgb;
      vec3 b = texture2D(tLand, mat2(0.8, 0.6, -0.6, 0.8) * p / 5600.0 + 0.37).rgb;
      float m = texture2D(tNoise, p / 23000.0).r, m2 = texture2D(tNoise, p / 61000.0 + 0.4).g;
      vec3 land = mix(a, b, smoothstep(0.44, 0.56, m)) * (0.82 + 0.36 * m2);
      land = mix(land, vec3(0.055, 0.085, 0.035), smoothstep(0.6, 0.72, m) * 0.75); // rilievi coperti di boschi
      float edge = abs(p.x) < uStrip.y ? 1.0 : 0.0; // niente mare sull'aeroporto
      float sea = max(uSea * smoothstep(0.475, 0.455, m2 + (texture2D(tNoise, p / 5200.0).b - 0.5) * 0.05), smoothstep(0.03, 0.0, abs(m - 0.36) - 0.004)) * (1.0 - edge * uStrip.w);
      vec3 lum = uAmb + uSunC * max(uSun.y, 0.0) * 0.95;
      vec3 c = land * lum;
      vec3 r = reflect(d, vec3(0.0, 1.0, 0.0));
      float gl = pow(max(dot(normalize(r + vec3((texture2D(tNoise, p / 420.0).r - 0.5) * 0.16, 0.0, (texture2D(tNoise, p / 420.0 + 0.5).g - 0.5) * 0.16)), uSun), 0.0), 90.0);
      vec3 water = mix(vec3(0.012, 0.05, 0.085) * lum, sky(vec3(r.x, abs(r.y), r.z)) * 0.55, 0.12 + 0.6 * pow(1.0 - clamp(-d.y, 0.0, 1.0), 4.0)) + uSunC * gl * 0.9;
      c = mix(c, water, sea);
      c += texture2D(tCity, p / 6900.0 + 0.2).rgb * uNight * 1.5 * (1.0 - sea) * (1.0 - edge * uStrip.w);
      if (uStrip.w > 0.5) { // aeroporto visto da lontano: prato e pista
        float z = p.y - uStrip.x;
        float in1 = step(abs(p.x), uStrip.y) * step(abs(z), uStrip.z);
        c = mix(c, vec3(0.105, 0.15, 0.05) * lum, in1);
        c = mix(c, vec3(0.075, 0.078, 0.085) * lum, step(abs(p.x), 22.5) * step(abs(z), uStrip.z - 250.0));
      }
      col = mix(c, uHor, 1.0 - exp(-pow(t / uVis, 1.2)));
    }
    // Nuvole: pochi passi dentro lo strato, con ombra propria
    float ta = (H0 - o.y) / d.y, tb = (H1 - o.y) / d.y;
    float t0 = max(0.0, min(ta, tb)), t1 = min(max(ta, tb), 70000.0);
    if (o.y > H0 && o.y < H1) t1 = min(t1, 9000.0);
    if (t1 > t0) {
      float dt = (t1 - t0) / float(STEPS), j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      float left = 1.0;
      vec3 acc = vec3(0.0);
      for (int i = 0; i < STEPS; i++) {
        float t = t0 + (float(i) + j) * dt;
        vec3 q = o + d * t;
        float k = dens(q);
        if (k > 0.004) {
          float s = dens(q + uSun * 210.0) + 0.5 * dens(q + uSun * 520.0);
          float h = clamp((q.y - H0) / (H1 - H0), 0.0, 1.0);
          float al = 1.0 - exp(-k * dt * 0.0052);
          vec3 c = mix(uShade, uLit, clamp(exp(-s * 1.5) * (0.35 + 0.8 * h), 0.0, 1.0));
          c += uSunC * pow(max(dot(d, uSun), 0.0), 9.0) * 0.45 * exp(-s * 2.4);
          c = mix(c, uHor, 1.0 - exp(-pow(t / (uVis * 1.5), 1.25)));
          acc += c * al * left;
          left *= 1.0 - al;
        }
      }
      col = col * left + acc;
    }
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export class AirView {
  /** o = { seed, sea, city (monumento dell'aeroporto d'arrivo), fog, quality: { tier } } */
  constructor(parent, o = {}) {
    this.o = o;
    this.group = new THREE.Group();
    this.group.position.y = WHEELS_Y;
    parent.add(this.group); // si inclina con l'assetto dell'aereo (al contrario)
    this.fog = o.fog || null;
    this.owned = [];
    this.S = 0;
    this.alt = 0;
    this.buildDome();
    this.buildLights();
    this.buildStrip();
    this._dir = new THREE.Vector3();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this.night = 0;
  }

  mat(m) { this.owned.push(m); return m; }

  buildDome() {
    const v3 = (x = 0, y = 0, z = 0) => ({ value: new THREE.Vector3(x, y, z) }), c = (h) => ({ value: new THREE.Color(h) });
    this.U = {
      uInv: { value: new THREE.Matrix4() }, uPos: v3(), uTop: c(0x2c69c4), uHor: c(0xc6dcf0), uSun: v3(0, 1, 0), uSunC: c(0xfff2d8), uAmb: c(0x8a96a8), uLit: c(0xffffff), uShade: c(0x8fa0b8),
      uNight: { value: 0 }, uCov: { value: 0.5 }, uSea: { value: this.o.sea ? 1 : 0 }, uVis: { value: 16000 }, uStrip: { value: new THREE.Vector4(0, 420, 2100, 1) },
      tLand: { value: landTexture() }, tNoise: { value: noiseTexture() }, tCity: { value: lightsTexture() },
    };
    const tier = this.o.quality ? this.o.quality.tier : 'medium';
    const m = this.mat(new THREE.ShaderMaterial({
      uniforms: this.U, vertexShader: DOME_V, fragmentShader: DOME_F, defines: { STEPS: tier === 'low' ? 5 : tier === 'medium' || MOBILE ? 8 : 14 },
      side: THREE.BackSide, depthWrite: false, fog: false,
    }));
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(900, 40, 20), m);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;
    this.dome.onBeforeRender = () => { this.U.uInv.value.copy(this.group.matrixWorld).invert(); };
    this.group.add(this.dome);
    // Stelle
    const rnd = prng(99), pos = [];
    for (let i = 0; i < 700; i++) { const a = rnd() * TAU, y = rnd() * 0.96 + 0.04, r = Math.sqrt(1 - y * y); pos.push(Math.cos(a) * r * 880, y * 880, Math.sin(a) * r * 880); }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.stars = new THREE.Points(sg, this.mat(new THREE.PointsMaterial({ color: 0xffffff, size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false })));
    this.stars.renderOrder = -9;
    this.stars.frustumCulled = false;
    this.group.add(this.stars);
  }

  buildLights() {
    const s = this.sun = new THREE.DirectionalLight(0xfff1dc, 3);
    s.castShadow = true;
    s.shadow.mapSize.set(MOBILE ? 1024 : 2048, MOBILE ? 1024 : 2048);
    s.shadow.bias = -0.0004;
    s.shadow.normalBias = 0.018;
    this.group.add(s, s.target);
    this.setShadowRange(11);
    // Luce del cielo: la direzione di una HemisphereLight è la sua posizione nel mondo, quindi va messa molto in alto
    this.hemi = new THREE.HemisphereLight(0xcfe6ff, 0x5a5446, 0.6);
    this.hemi.position.set(0, 4e6, 0);
    this.group.add(this.hemi);
  }

  /** Mezza larghezza della zona con le ombre: stretta in cabina, larga nelle inquadrature esterne. */
  setShadowRange(r) {
    if (this.range === r) return;
    this.range = r;
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -r;
    c.right = c.top = r;
    c.near = 1;
    c.far = 130;
    c.updateProjectionMatrix();
  }

  /** In cabina la luce del cielo entra solo dagli oblò: la luce diffusa si abbassa e il sole non brucia l'ala. */
  inside(on) {
    this.indoors = on;
    this.hemi.intensity = (this.hemiK == null ? 0.6 : this.hemiK) * (on ? 0.34 : 1);
    if (this.sunK != null) this.sun.intensity = this.sunK * (on ? 0.6 : 1);
  }

  /* ---------- Aeroporto: x a destra dell'aereo, si decolla verso −Z partendo da z = 0 ---------- */
  buildStrip() {
    const g = this.strip = new THREE.Group(), rnd = prng((this.o.seed || 1) ^ 0x1e55), b = new PbrBatch();
    this.group.add(g);
    const grass = this.mat(BM.turf(0x55643f, { key: 'av' }).clone()), asphalt = this.mat(BM.asphalt(0x3d4045, { key: 'av' }).clone()), apron = this.mat(BM.concrete(0x9a9c9c, { key: 'av' }).clone());
    const white = this.mat(new THREE.MeshStandardMaterial({ color: 0xe9ebea, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    const yellow = this.mat(new THREE.MeshStandardMaterial({ color: 0xd9a51e, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    const flat = (mat, x0, x1, z0, z1, y) => { const p = new THREE.PlaneGeometry(x1 - x0, z1 - z0); p.rotateX(-Math.PI / 2); b.add(mat, p, (x0 + x1) / 2, y, (z0 + z1) / 2); };
    flat(grass, -420, 420, -3300, 900, -0.06);
    flat(asphalt, -22.5, 22.5, -3000, 200, 0);
    flat(asphalt, 86, 104, -3000, 200, -0.01);
    for (const z of [120, -240, -900, -1700, -2600]) flat(asphalt, 22.5, 86, z - 11, z + 11, -0.01);
    flat(apron, 104, 250, -1150, 190, -0.015);
    // Segnaletica: soglia, asse, zona di contatto, fasce laterali, asse giallo della via di rullaggio
    for (const s of [-1, 1]) {
      for (let k = 0; k < 6; k++) { flat(white, s * (3 + k * 3) - 0.9, s * (3 + k * 3) + 0.9, 140, 170, 0.012); flat(white, s * (3 + k * 3) - 0.9, s * (3 + k * 3) + 0.9, -2970, -2940, 0.012); }
      flat(white, s * 21.6 - 0.45, s * 21.6 + 0.45, -3000, 180, 0.012);
      for (const z of [-20, -170, -320, -470]) for (let k = 0; k < (z < -300 ? 1 : 3); k++) flat(white, s * (8.5 + k * 2.6) - 0.9, s * (8.5 + k * 2.6) + 0.9, z - 22, z, 0.012);
      flat(white, s * 8.7 - 3, s * 8.7 + 3, -300, -255, 0.012);
    }
    for (let z = 70; z > -2900; z -= 50) flat(white, -0.45, 0.45, z - 30, z, 0.012);
    flat(yellow, 94.9, 95.1, -3000, 200, 0.012);
    for (const z of [120, -240, -900, -1700, -2600]) flat(yellow, 3, 95, z - 0.1, z + 0.1, 0.012);
    for (let k = 0; k < 9; k++) flat(yellow, 104, 236, 120 - k * 150 - 0.1, 120 - k * 150 + 0.1, 0.012);
    // Segni di gomma sull'asfalto nella zona di contatto
    const skid = this.mat(new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.95, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    for (let k = 0; k < 70; k++) { const x = (rnd() < 0.5 ? -1 : 1) * (3.8 + (rnd() - 0.5) * 2.6), z = -40 - rnd() * 560; flat(skid, x - 0.18, x + 0.18, z - 20 - rnd() * 60, z, 0.016); }
    // Aerostazione: vetrate, tetto a onda, pontili; torre di controllo e hangar
    const glass = this.mat(new THREE.MeshPhysicalMaterial({ color: 0x35566c, roughness: 0.08, metalness: 0.35, emissive: 0xffd9a0, emissiveIntensity: 0, clearcoat: 1, clearcoatRoughness: 0.05 }));
    const wall = this.mat(BM.slab(0xd9dbdc, { key: 'av' }).clone()), dark = this.mat(new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.6, metalness: 0.4 }));
    const roof = this.mat(new THREE.MeshStandardMaterial({ color: 0xe7e9ea, roughness: 0.42, metalness: 0.35 }));
    this.glassMat = glass;
    const box = (mat, w, h, d, x, y, z, ry = 0) => b.add(mat, new THREE.BoxGeometry(w, h, d), x, y, z, 0, ry, 0);
    box(wall, 60, 4.6, 520, 292, 2.3, -620);
    box(glass, 58, 12, 516, 292, 10.6, -620);
    for (let z = -872; z <= -368; z += 12) { box(dark, 0.5, 12, 0.4, 262.8, 10.6, z); }
    for (const y of [7.4, 11.4]) box(dark, 0.3, 0.3, 516, 262.8, y, -620);
    for (let k = 0; k < 13; k++) b.add(roof, softBox(72, 1.1, 41.5, 0.5, 2), 292, 17.6 + (k % 2) * 0.7, -860 + k * 40, 0, 0, 0.02);
    for (let k = 0; k < 6; k++) { box(wall, 26, 3.2, 3.4, 250, 6.6, -830 + k * 84); box(dark, 1.2, 5.2, 1.2, 240, 2.6, -830 + k * 84); }
    b.add(wall, new THREE.CylinderGeometry(4.2, 5.4, 44, 24), 300, 22, -260);
    b.add(dark, new THREE.CylinderGeometry(8.4, 5.6, 3, 24), 300, 45, -260);
    b.add(glass, new THREE.CylinderGeometry(9.2, 7.9, 5, 24), 300, 49, -260);
    b.add(roof, new THREE.CylinderGeometry(8.4, 9.6, 1.4, 24), 300, 52.2, -260);
    b.add(dark, new THREE.CylinderGeometry(0.16, 0.22, 11, 8), 300, 58, -260);
    for (const [z, w] of [[60, 74], [-24, 60], [150, 58]]) {
      box(wall, 60, 15, w, 280, 7.5, z);
      box(dark, 0.5, 12.4, w - 8, 249.8, 6.2, z);
      const arc = new THREE.CylinderGeometry(w / 1.75, w / 1.75, 61, 26, 1, false, Math.PI / 2 - 0.62, 1.24);
      b.add(roof, arc, 280, 15 - (w / 1.75) * Math.cos(0.62), z, 0, 0, Math.PI / 2);
    }
    // Mezzi di rampa e recinzione
    const paint = [0xf2f3f3, 0xe0a81c, 0x2f5f9a, 0xc7402f].map((c) => this.mat(new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.4, clearcoat: 0.5 })));
    for (let k = 0; k < 34; k++) { const x = 176 + rnd() * 58, z = 170 - rnd() * 1290; b.add(paint[k % 4], softBox(2.1, 1.7, 4.6, 0.25, 2), x, 1.2, z, 0, rnd() * 3, 0); box(dark, 1.9, 0.6, 4.2, x, 0.35, z, 0); }
    for (const s of [-1, 1]) box(dark, 0.08, 2.4, 4000, s * 352, 1.2, -1200);
    for (const m of b.build(g, { cast: true })) { if (m.material === grass || m.material === white || m.material === yellow || m.material === skid) m.castShadow = false; m.frustumCulled = false; }
    // Aerei fermi alle piazzole
    this.parked = [];
    for (let k = 0; k < (MOBILE ? 3 : 6); k++) displayPlane(g, AIRLINES[(k + (this.o.seed || 0)) % AIRLINES.length], 218, 0, -830 + k * 84, 1, Math.PI / 2);
    displayPlane(g, AIRLINES[(2 + (this.o.seed || 0)) % AIRLINES.length], 95, 0, -112, 1, Math.PI);
    displayPlane(g, AIRLINES[(4 + (this.o.seed || 0)) % AIRLINES.length], 205, 0, 62, 1, -Math.PI / 2);
    // Alberi lungo il recinto e palazzi della città sullo sfondo
    const tree = new THREE.IcosahedronGeometry(1, 1), leaf = this.mat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: false }));
    const trees = new THREE.InstancedMesh(tree, leaf, 420), m4 = new THREE.Matrix4(), c = new THREE.Color();
    for (let k = 0; k < 420; k++) {
      const s = k % 2 ? 1 : -1, h = 7 + rnd() * 9, x = s * (366 + rnd() * 90), z = 820 - rnd() * 3900;
      m4.makeScale(h * 0.42, h * 0.62, h * 0.42).setPosition(x, h * 0.55, z);
      trees.setMatrixAt(k, m4);
      trees.setColorAt(k, c.setHSL(0.25 + rnd() * 0.06, 0.32 + rnd() * 0.12, 0.17 + rnd() * 0.09));
    }
    trees.frustumCulled = false;
    g.add(trees);
    this.cityMat = this.mat(new THREE.MeshStandardMaterial({
      map: canvasTexture('av:block', 256, (q, w, h, r) => {
        q.fillStyle = '#c9c6bf'; q.fillRect(0, 0, w, h);
        for (let y = 0; y < 8; y++) for (let x = 0; x < 6; x++) { q.fillStyle = r() < 0.5 ? '#5d6b78' : '#4a5663'; q.fillRect(x * (w / 6) + 9, y * (h / 8) + 7, w / 6 - 18, h / 8 - 13); }
      }, { srgb: true }),
      emissiveMap: canvasTexture('av:blockN', 256, (q, w, h, r) => {
        q.fillStyle = '#000'; q.fillRect(0, 0, w, h);
        for (let y = 0; y < 8; y++) for (let x = 0; x < 6; x++) if (r() < 0.45) { q.fillStyle = r() < 0.7 ? '#ffcf8a' : '#dfe9ff'; q.fillRect(x * (w / 6) + 9, y * (h / 8) + 7, w / 6 - 18, h / 8 - 13); }
      }, { srgb: true }),
      emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.85,
    }));
    const blocks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.cityMat, 230);
    for (let k = 0; k < 230; k++) {
      const s = k % 3 === 0 ? -1 : 1, d = 520 + rnd() * 900, h = 12 + rnd() * rnd() * 74;
      m4.makeScale(18 + rnd() * 26, h, 18 + rnd() * 26).setPosition(s * d, h / 2, 500 - rnd() * 3000);
      blocks.setMatrixAt(k, m4);
      blocks.setColorAt(k, c.setHSL(0.07 + rnd() * 0.06, 0.1 + rnd() * 0.2, 0.55 + rnd() * 0.25));
    }
    blocks.frustumCulled = false;
    g.add(blocks);
    // Luci della pista e delle vie di rullaggio
    const L = [];
    for (let z = 180; z >= -3000; z -= 60) for (const s of [-1, 1]) L.push([s * 23.4, 0.35, z, 0xfff1cf, 1.5, 0]);
    for (let z = 180; z >= -3000; z -= 30) L.push([0, 0.12, z, 0xffffff, 0.8, 0]);
    for (let x = -21; x <= 21; x += 3) { L.push([x, 0.35, 184, 0x3dff86, 1.5, 0]); L.push([x, 0.35, -3004, 0xff3a30, 1.5, 0]); }
    for (let z = 190; z >= -3000; z -= 45) for (const x of [85, 105]) L.push([x, 0.35, z, 0x3f7bff, 1.1, 0]);
    for (let k = 1; k <= 14; k++) for (let x = -2; x <= 2; x++) L.push([x * 1.4, 0.6, 184 + k * 30, 0xffffff, 1.7, 0]);
    for (let k = 0; k < 4; k++) L.push([-32 - k * 4, 0.6, -120, k < 2 ? 0xffffff : 0xff3a30, 2.2, 0]);
    for (let z = -860; z <= 180; z += 64) L.push([249, 15, z, 0xffe2b0, 3.4, 0]);
    L.push([300, 64, -260, 0xff4a3a, 3, 0]);
    this.lampMat = this.mat(glowMaterial());
    this.lamps = glowPoints(L, this.lampMat);
    this.lamps.frustumCulled = false;
    this.owned.push(this.lamps.geometry);
    g.add(this.lamps);
  }

  /** Riflessi per l'aereo visto da fuori: mappa d'ambiente con il cielo, l'orizzonte e il suolo (o le nuvole) di adesso. */
  environment(pmrem) {
    const U = this.U;
    if (!this._env) {
      const geo = new THREE.SphereGeometry(10, 24, 24);
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3));
      const m = new THREE.Mesh(geo, this.mat(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false })));
      this._env = { scene: new THREE.Scene(), geo, rt: null };
      this._env.scene.add(m);
    }
    const E = this._env, p = E.geo.attributes.position, c = E.geo.attributes.color, a = new THREE.Color(), g = new THREE.Color();
    if (this.alt > 2300) g.copy(U.uLit.value).lerp(U.uShade.value, 0.5).multiplyScalar(0.8);
    else g.setRGB(0.16, 0.18, 0.1).multiply(new THREE.Color().copy(U.uAmb.value).add(a.copy(U.uSunC.value).multiplyScalar(Math.max(0, U.uSun.value.y))));
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / 10;
      if (y >= 0) a.copy(U.uHor.value).lerp(U.uTop.value, Math.min(1, y * 1.45 + 0.05) ** 0.62);
      else a.copy(U.uHor.value).lerp(g, Math.min(1, -y * 5));
      c.setXYZ(i, a.r, a.g, a.b);
    }
    c.needsUpdate = true;
    const rt = pmrem.fromScene(E.scene, 0.02);
    if (E.rt) E.rt.dispose();
    E.rt = rt;
    return rt.texture;
  }

  /** Fumo delle gomme al tocco: u = secondi dal contatto (negativo = niente), v = velocità con cui resta indietro. */
  touch(u, v) {
    if (!this.puffs) {
      const map = canvasTexture('af:puff', 64, (g, w, h) => { const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); r.addColorStop(0, 'rgba(235,236,240,0.9)'); r.addColorStop(0.5, 'rgba(225,227,232,0.4)'); r.addColorStop(1, 'rgba(220,222,228,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); }, { srgb: true });
      this.puffs = Array.from({ length: 10 }, () => { const s = new THREE.Sprite(this.mat(new THREE.SpriteMaterial({ map, transparent: true, opacity: 0, depthWrite: false }))); s.visible = false; this.group.add(s); return s; });
    }
    this.puffs.forEach((s, i) => {
      const e = u - (i >> 1) * 0.07, on = e > 0 && e < 2.2;
      s.visible = on;
      if (!on) return;
      s.position.set((i % 2 ? 1 : -1) * 3.8, 0.6 + e * 0.9, e * v);
      s.scale.setScalar(1.6 + e * 5);
      s.material.opacity = 0.62 * (1 - e / 2.2) * (1 - 0.6 * this.night);
    });
  }

  /** Il monumento della città d'arrivo, a grandezza quasi vera, oltre l'aerostazione. */
  addMonument(cityId) {
    if (this.monument) return;
    try {
      const m = this.monument = buildMonumentModel(cityId, 190, 150);
      m.position.set(620, 0, -720);
      m.rotation.y = -Math.PI / 2;
      m.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.frustumCulled = true; } });
      m.visible = false;
      this.strip.add(m);
    } catch (e) {
      console.warn('[AirView] monumento', e);
    }
  }

  /** Cielo e luci dell'ora h. */
  setTime(h) {
    const a = ((h - 6) / 24) * TAU, elev = Math.sin(a), P = SKY, U = this.U;
    // Il sole passa sul lato destro dell'aereo: entra dal finestrino del giocatore
    this._dir.set(0.72, Math.max(-0.4, elev), Math.cos(a) * 0.75).normalize();
    const day = smooth(elev, -0.12, 0.28), dusk = Math.max(0, 1 - Math.abs(elev) / 0.32) * (elev > -0.2 ? 1 : 0), up = elev > -0.04;
    const night = this.night = 1 - day;
    U.uTop.value.copy(P.nightTop).lerp(P.dayTop, day).lerp(P.dawnTop, dusk * 0.5);
    U.uHor.value.copy(P.nightHor).lerp(P.dayHor, day).lerp(P.dawnHor, dusk * 0.62);
    // In quota il cielo si fa più scuro
    U.uTop.value.multiplyScalar(1 - 0.45 * smooth(this.alt, 2500, 10500));
    U.uSun.value.copy(this._dir);
    U.uSunC.value.setRGB(1, 0.62 + 0.34 * smooth(elev, 0, 0.45), 0.34 + 0.56 * smooth(elev, 0, 0.5)).multiplyScalar(up ? 0.25 + 1.1 * day : 0);
    U.uAmb.value.copy(U.uTop.value).lerp(U.uHor.value, 0.5).multiplyScalar(0.28 + 0.42 * day);
    U.uLit.value.copy(U.uSunC.value).multiplyScalar(0.62).add(new THREE.Color(U.uHor.value).multiplyScalar(0.42));
    U.uShade.value.copy(U.uTop.value).lerp(U.uHor.value, 0.45).multiplyScalar(0.55 + 0.1 * day);
    U.uNight.value = smooth(night, 0.45, 0.95);
    U.uVis.value = 9500 + 30000 * smooth(this.alt, 200, 9000);
    this.stars.material.opacity = Math.min(0.9, Math.max(0, night - 0.5) * 2);
    const s = this.sun;
    s.position.copy(this._dir).multiplyScalar(60);
    if (!up) { s.position.set(20, 52, -24); s.color.set(0x8fa6d8); this.sunK = 0.32; } else { s.color.setRGB(1, 0.7 + 0.24 * smooth(elev, 0, 0.45), 0.46 + 0.42 * smooth(elev, 0, 0.5)); this.sunK = 0.4 + 3.4 * day; }
    s.intensity = this.sunK * (this.indoors ? 0.6 : 1);
    this.hemiK = 0.12 + 0.75 * day;
    this.hemi.intensity = this.hemiK * (this.indoors ? 0.34 : 1);
    this.hemi.color.copy(U.uTop.value).lerp(new THREE.Color(0xffffff), 0.45);
    this.glassMat.emissiveIntensity = 0.06 + 0.75 * night;
    this.cityMat.emissiveIntensity = 0.85 * smooth(night, 0.3, 0.9);
    this.lampMat.uniforms.uK.value = 0.12 + 0.95 * smooth(night, 0.15, 0.8);
    this.lampMat.uniforms.uPx.value = window.innerHeight * Math.min(2, window.devicePixelRatio || 1) * 0.5;
    if (this.fog) {
      // Sul pavimento della pista la foschia vera; dentro le nuvole tutto diventa bianco
      this.fog.color.copy(U.uHor.value);
      this.fog.near = 420;
      this.fog.far = 2500;
    }
    return { day, night };
  }

  /** Stato del volo: s metri percorsi, alt quota delle ruote, assetto; z0 = dove comincia questo aeroporto (null = in quota). */
  set({ s, alt, pitch = 0, bank = 0, z0 = 0, arrive = false }) {
    this.S = s;
    this.alt = alt;
    this._e.set(pitch, 0, -bank, 'XYZ');
    this.group.quaternion.setFromEuler(this._e).invert();
    this.U.uPos.value.set(0, alt, -s);
    const near = z0 != null && alt < 2400;
    this.strip.visible = near;
    this.U.uStrip.value.set(-(z0 || 0) - 1200, 420, 2100, near || alt < 5000 ? 1 : 0);
    if (near) this.strip.position.set(0, -alt, s - z0);
    if (this.monument) this.monument.visible = arrive;
  }

  dispose() {
    this.group.removeFromParent();
    this.sun.dispose && this.sun.dispose();
    for (const m of this.owned) m.dispose && m.dispose();
    this.strip.traverse((o) => { if ((o.isMesh || o.isPoints) && !(o.geometry.userData && o.geometry.userData.shared)) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); });
    this.dome.geometry.dispose();
    this.stars.geometry.dispose();
    if (this._env) { this._env.geo.dispose(); if (this._env.rt) this._env.rt.dispose(); }
  }
}
