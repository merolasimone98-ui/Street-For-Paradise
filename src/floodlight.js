// Illuminazione notturna dei monumenti: i proiettori ai piedi delle facciate sono calcolati nello shader dei materiali,
// quindi nessuna luce in più in scena (il numero di luci resta costante). La luce arriva dal basso: prende i sottosquadri
// di cornici e archivolti, lascia in ombra le sporgenze viste da sopra e si spegne salendo verso le guglie.
import * as THREE from 'three';

/** Intensità comune di tutti i proiettori: 0 di giorno, 1 di notte (la aggiorna il gioco con la luce del cielo). */
export const FLOOD = { value: 0 };

const VERT = `#include <project_vertex>
  #ifdef USE_INSTANCING
    vFloodY = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).y;
  #else
    vFloodY = (modelMatrix * vec4(transformed, 1.0)).y;
  #endif`;
const FRAG = `#include <emissivemap_fragment>
  if (uFlood > 0.002) {
    vec3 fN = inverseTransformDirection(normal, viewMatrix);
    float fE = 0.08 + 0.66 * max(0.0, dot(fN, vec3(-0.46, -0.50, 0.73))) + 0.40 * max(0.0, dot(fN, vec3(0.62, -0.55, 0.56))) + 0.34 * max(0.0, dot(fN, vec3(0.0, -0.45, -0.89)));
    float fY = max(0.0, vFloodY - uFloodA.x) / uFloodA.y;
    totalEmissiveRadiance += diffuseColor.rgb * uFloodC * (uFlood * uFloodA.z * fE / (1.0 + fY * fY));
  }`;

/** Vetri, quadranti e lampade dei monumenti: la loro emissione segue la notte (day = quota che resta accesa di giorno). */
export function nightLit(m, day = 0) {
  m.userData.flood = true;
  const D = { value: day };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFlood = FLOOD;
    sh.uniforms.uDay = D;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uFlood;\nuniform float uDay;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= mix(uDay, 1.0, uFlood);');
  };
  m.customProgramCacheKey = () => 'sfp-nightlit';
  return m;
}

/**
 * Illumina un materiale con i proiettori: base = quota del terreno, h = altezza a cui la luce si dimezza, k = intensità,
 * tone = colore della lampada. Vetri, materiali emissivi e materiali già illuminati restano come sono.
 */
export function floodlit(m, { base = 0, h = 26, k = 0.5, tone = 0xffc68a } = {}) {
  if (!m || !m.isMeshStandardMaterial || m.transparent || m.userData.flood) return m;
  if (m.emissive && m.emissive.getHex() !== 0 && m.emissiveMap) return m;
  m.userData.flood = true;
  const A = { value: new THREE.Vector3(base, h, k) }, C = { value: new THREE.Color(tone) };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFlood = FLOOD;
    sh.uniforms.uFloodA = A;
    sh.uniforms.uFloodC = C;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vFloodY;').replace('#include <project_vertex>', VERT);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFloodY;\nuniform float uFlood;\nuniform vec3 uFloodA, uFloodC;').replace('#include <emissivemap_fragment>', FRAG);
  };
  m.customProgramCacheKey = () => 'sfp-flood';
  return m;
}
