// Fari del mezzo che guidi (game.beams): spenti → anabbaglianti → abbaglianti con [T].
// La luce sull'asfalto è una sola SpotLight vera, la stessa della torcia in mano: il numero di luci della scena non cambia
// mai (cambiarlo ricompilerebbe gli shader). Qui ne segue la forma: anabbaglianti larghi, corti e bassi, un po' verso il
// bordo della strada; abbaglianti stretti, lunghi e dritti. Il fascio parte dai fanali veri, quindi in moto segue piega e
// impennata. Di notte si vedono anche i coni nell'aria e il riflesso della lente (additivi, brillano col bloom).
import * as THREE from 'three';
import { canvasTexture } from './pbrtex.js';

/** Testi dell'avviso e della spia (0 spenti, 1 anabbaglianti, 2 abbaglianti). */
export const LIGHT_NAMES = ['💡 Fari spenti', '💡 Anabbaglianti accesi', '💡 Abbaglianti accesi'];

// Forma del fascio: angolo e sfumatura della SpotLight, portata, intensità, punto illuminato (avanti, a destra, altezza da
// terra), coni nell'aria. La luce parte RAISE metri sopra i fanali e si attenua piano (DECAY): così la strada si illumina in
// modo uniforme per tutta la lunghezza del fascio, senza una macchia bianca davanti al paraurti.
const LOW = { angle: 0.56, pen: 1, dist: 80, power: 270, ahead: 20, right: 0.9, y: 0, len: 7.5, wide: 1.35, dip: 0.05, air: 0.06, cut: 1 };
const HIGH = { angle: 0.36, pen: 1, dist: 200, power: 900, ahead: 60, right: 0.1, y: 0.4, len: 15, wide: 1.7, dip: 0.006, air: 0.09, cut: 0 };
const RIDE = 0.7; // un fanale solo: meno luce di due
const RAISE = 1.2;
const DECAY = 1;
const mix = (a, b, k) => a + (b - a) * k;

const VS = `
varying float vAlong;
varying float vUp;
varying vec3 vN;
varying vec3 vV;
void main() {
  vAlong = position.z;
  vUp = position.y / max(length(position.xy), 1e-4);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * vec3(position.xy, 0.0));
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

// Aria illuminata: forte accanto al fanale, sfumata ai bordi del cono; gli anabbaglianti si fermano al taglio orizzontale
const FS = `
uniform vec3 uColor;
uniform float uInt;
uniform float uCut;
varying float vAlong;
varying float vUp;
varying vec3 vN;
varying vec3 vV;
void main() {
  float z = clamp(vAlong, 0.0, 1.0);
  float edge = pow(clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 2.1);
  float air = pow(1.0 - z, 2.2) * smoothstep(0.0, 0.015, z);
  float cut = mix(1.0, 1.0 - smoothstep(-0.05, 0.55, vUp), uCut);
  gl_FragColor = vec4(uColor * max(edge * air * cut * uInt, 0.0), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Cono aperto lungo 1 verso +Z: stretto al fanale, raggio 1 in fondo (si scala con larghezza e lunghezza). */
function coneGeometry() {
  const g = new THREE.CylinderGeometry(1, 0.05, 1, 26, 1, true);
  g.translate(0, 0.5, 0);
  g.rotateX(Math.PI / 2);
  return g;
}

const _p = new THREE.Vector3(), _f = new THREE.Vector3(), _r = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion(), _t = new THREE.Quaternion(), _x = new THREE.Vector3(1, 0, 0), _y = new THREE.Vector3(0, 1, 0), _box = new THREE.Box3(), _inv = new THREE.Matrix4(), _m = new THREE.Matrix4();

/** Fanali anteriori nel riferimento del mezzo: due per le auto e il quad, uno per le due ruote. */
export function lampPoints(v) {
  if (v._lamps) return v._lamps;
  const s = v.spec, mat = v.lightMats && v.lightMats.head, all = [];
  if (mat) {
    v.mesh.updateMatrixWorld(true);
    _inv.copy(v.mesh.matrixWorld).invert();
    v.mesh.traverse((o) => {
      if (!o.isMesh || o.material !== mat) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      _box.copy(o.geometry.boundingBox).applyMatrix4(_m.multiplyMatrices(_inv, o.matrixWorld));
      const c = _box.getCenter(new THREE.Vector3()), size = _box.getSize(_p);
      if (size.x < s.wid * 0.5) all.push({ c, a: size.x * size.y, z: _box.max.z }); // i fendinebbia uniti in un pezzo solo non contano
    });
  }
  const pick = (side) => all.filter((q) => side === 0 || Math.sign(q.c.x) === side).sort((a, b) => b.a - a.a)[0];
  const two = !s.ride || s.wide, out = [];
  for (const side of two ? [-1, 1] : [0]) {
    const q = pick(side);
    out.push(q ? new THREE.Vector3(two ? q.c.x : 0, q.c.y, q.z + 0.01) : new THREE.Vector3(side * (s.wid / 2 - 0.3), s.ride ? 0.85 : 0.62, s.ride ? 0.6 : s.len / 2));
  }
  v._lamps = out;
  return out;
}

export class HeadBeams {
  constructor(scene) {
    this.scene = scene;
    this.level = 0; // 0-2, passa da uno all'altro in un attimo
    const geo = coneGeometry(), glow = canvasTexture('head-glow', 128, (g, w) => {
      const q = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.12, 'rgba(255,248,232,0.72)'); q.addColorStop(0.4, 'rgba(255,238,206,0.16)'); q.addColorStop(1, 'rgba(255,230,190,0)');
      g.fillStyle = q; g.fillRect(0, 0, w, w);
    });
    this.geo = geo;
    this.lamps = [0, 1].map(() => {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color(0xfff0d4) }, uInt: { value: 0 }, uCut: { value: 1 } },
        vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      });
      const cone = new THREE.Mesh(geo, mat);
      const flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xfff1d8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
      for (const o of [cone, flare]) { o.visible = false; o.frustumCulled = false; o.renderOrder = 3; scene.add(o); }
      return { cone, mat, flare };
    });
  }

  hide() { for (const l of this.lamps) l.cone.visible = l.flare.visible = false; }

  /**
   * light = SpotLight da muovere; level = 0, 1, 2; night = quanto è buio (0-1). Ritorna false se il fascio non serve
   * (fari spenti, di giorno, in panne): chi chiama può usare la luce per la torcia.
   */
  update(dt, v, level, night, light, camera) {
    this.level += (level - this.level) * Math.min(1, dt * 16);
    const on = v && level > 0 && night > 0.12 && !v.broken;
    if (!on) { this.hide(); this.level = level; return false; }
    const hi = THREE.MathUtils.clamp(this.level - 1, 0, 1), k = Math.min(1, this.level), dark = Math.min(1, (night - 0.12) * 3), ride = v.spec.ride && !v.spec.wide;
    const S = (key) => mix(LOW[key], HIGH[key], hi), pts = lampPoints(v);
    v.mesh.updateMatrixWorld(true);
    v.mesh.getWorldQuaternion(_q);
    // Il faro delle due ruote gira col manubrio
    if (ride && v.steer) _q.multiply(_t.setFromAxisAngle(_y, v.steer * 0.3));
    _f.set(0, 0, 1).applyQuaternion(_q);
    _r.set(-1, 0, 0).applyQuaternion(_q); // destra di chi guida
    _c.set(0, 0, 0);
    for (const p of pts) _c.add(_p.copy(p));
    v.mesh.localToWorld(_c.multiplyScalar(1 / pts.length));
    // Guardando il mezzo da davanti l'occhio è abbagliato dai fanali e la strada sembra meno chiara: niente macchia bianca
    const front = Math.max(0, _p.copy(camera.position).sub(_c).normalize().dot(_f));
    light.penumbra = S('pen');
    light.distance = S('dist');
    light.angle = S('angle');
    light.decay = DECAY;
    light.intensity = S('power') * (ride ? RIDE : 1) * dark * k * (1 - 0.6 * front);
    light.target.position.copy(_c).addScaledVector(_f, S('ahead')).addScaledVector(_r, S('right'));
    if (_f.y < 0.12) light.target.position.y = v.mesh.position.y + S('y'); // in impennata il fascio va in alto con il muso
    light.target.updateMatrixWorld();
    light.position.copy(_c);
    light.position.y += RAISE;
    // Coni nell'aria e riflesso delle lenti (si vede guardando il mezzo da davanti)
    _q.multiply(_t.setFromAxisAngle(_x, S('dip')));
    this.lamps.forEach((l, i) => {
      const p = pts[i];
      l.cone.visible = !!p;
      l.flare.visible = false;
      if (!p) return;
      v.mesh.localToWorld(_p.copy(p));
      l.cone.position.copy(_p);
      l.cone.quaternion.copy(_q);
      l.cone.scale.set(S('wide'), S('wide'), S('len'));
      l.mat.uniforms.uInt.value = S('air') * dark * k * (1 - 0.75 * front);
      l.mat.uniforms.uCut.value = S('cut');
      const face = _c.copy(camera.position).sub(_p).normalize().dot(_f);
      if (face > 0.05) {
        l.flare.visible = true;
        l.flare.position.copy(_p).addScaledVector(_f, 0.04);
        l.flare.scale.setScalar(mix(0.55, 1.15, hi) * (0.6 + 0.4 * face));
        l.flare.material.opacity = Math.pow(face, 1.6) * mix(0.5, 0.95, hi) * dark * k;
      }
    });
    return true;
  }

  dispose() {
    for (const l of this.lamps) { for (const o of [l.cone, l.flare]) this.scene.remove(o); l.mat.dispose(); l.flare.material.dispose(); }
    this.geo.dispose();
  }
}
