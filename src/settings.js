// Impostazioni grafiche, audio e di controllo, salvate a parte rispetto alla partita.
import { isMobileDevice, graphicsOf, GRAPHICS_KEYS, GRAPHICS_PRESETS, PRESET_LABELS, autoPreset } from './graphics-quality.js';

const KEY = 'sfp_settings_v1';

export const DEFAULT_SETTINGS = {
  masterVolume: 0.8, // 0..1
  musicVolume: 0.55,
  sfxVolume: 0.8,
  sensitivity: 1.0, // moltiplicatore
  invertY: false,
  fov: 62,
  // Grafica (graphics-quality.js): preset 'auto' | 'low' | 'medium' | 'ultra' | 'custom'; con un preset le voci
  // qui sotto sono quelle del preset, con 'custom' valgono queste
  gfxPreset: 'auto',
  shadows: 'high', // 'ultra' | 'high' | 'low' | 'off'
  quality: 'high', // 'ultra' | 'high' | 'medium' | 'low' (pixel ratio)
  bloom: true, // post-processing con bloom (EffectComposer)
  reflections: true, // riflessi PBR del cielo
  detail: true, // normal map e anisotropia dei materiali
  density: 'medium', // traffico e passanti: 'low' | 'medium' | 'high'
  showFps: false, // misuratore FPS in alto
  showMinimap: true,
  lang: 'it', // 'it' | 'en' | 'de' | 'ru'
  gearbox: 'auto', // 'auto' | 'manual' (E marcia su, Q marcia giù)
  speedUnit: 'kmh', // 'kmh' | 'mph'
  hints: true, // suggerimenti dei comandi quando servono (hints.js)
  // Solo su smartphone e tablet (sezione «Telefono», nascosta su PC): moltiplicatori dei comandi touch
  touchMove: 1.0, // sensibilità di movimento: quanto poco serve spostare il joystick (corsa compresa)
  touchLook: 1.0, // sensibilità della visuale: trascinamento del dito a destra
};

/** Impostazioni mostrate come moltiplicatore (1,00×). */
const MULT_KEYS = new Set(['sensitivity', 'touchMove', 'touchLook']);

// Smartphone o tablet (modalità prestazioni mobile): la funzione vive in graphics-quality.js insieme al rilevamento
export { isMobileDevice };

export const MOBILE = isMobileDevice();

/** Valori di partenza su smartphone e tablet (finché il giocatore non li cambia nelle Impostazioni). */
const MOBILE_DEFAULTS = { shadows: 'low', quality: 'high' };

/**
 * Salvataggi delle versioni senza preset grafico: chi aveva lasciato ombre e qualità di partenza passa ad
 * «Automatico», chi le aveva cambiate resta con le sue scelte («Personalizzato»).
 */
function migrateGraphics(raw, s) {
  if (raw.gfxPreset) return;
  const base = { ...DEFAULT_SETTINGS, ...(MOBILE ? MOBILE_DEFAULTS : {}) };
  const touched = ('shadows' in raw && raw.shadows !== base.shadows) || ('quality' in raw && raw.quality !== base.quality);
  s.gfxPreset = touched ? 'custom' : 'auto';
}

let cache = null;
const listeners = new Set();

export function loadSettings() {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    const stored = raw ? JSON.parse(raw) : {};
    cache = { ...DEFAULT_SETTINGS, ...(MOBILE ? MOBILE_DEFAULTS : {}), ...stored };
    migrateGraphics(stored, cache);
  } catch (e) {
    cache = { ...DEFAULT_SETTINGS, ...(MOBILE ? MOBILE_DEFAULTS : {}) };
  }
  return cache;
}

export function saveSettings(s) {
  cache = s;
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* storage non disponibile */ }
  for (const fn of listeners) fn(s);
}

/** Aggiorna una singola impostazione e notifica audio/gioco. */
export function setSetting(key, value) {
  const s = loadSettings();
  s[key] = value;
  saveSettings(s);
}

export function onSettingsChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function pixelRatioFor(quality) {
  const dpr = window.devicePixelRatio || 1;
  // Ultra: fino a 2× (1,75× su smartphone e tablet, dove lo schermo è piccolo e la GPU si scalda)
  if (quality === 'ultra') return Math.min(dpr, MOBILE ? 1.75 : 2);
  if (quality === 'low') return Math.min(dpr, 0.85);
  if (quality === 'medium') return Math.min(dpr, 1.25);
  // Tetto a 1,5: oltre, su schermi HiDPI e telefoni, il costo in pixel cresce senza un guadagno visibile
  return Math.min(dpr, 1.5);
}

const QUALITY_OPTS = [['ultra', 'Ultra'], ['high', 'Alta'], ['medium', 'Media'], ['low', 'Bassa']];
const SHADOW_OPTS = [['ultra', 'Ultra'], ['high', 'Alte'], ['low', 'Basse'], ['off', 'Disattivate']];
const DENSITY_OPTS = [['high', 'Affollati'], ['medium', 'Normali'], ['low', 'Radi']];
const PRESET_OPTS = ['auto', 'low', 'medium', 'ultra', 'custom'];

/** Sezione «Grafica»: preset e singole voci (mostrano i valori effettivi del preset in uso). */
function graphicsFormHtml(s) {
  const g = graphicsOf(s);
  const sel = (key, opts, value) => `<select data-set="${key}">${opts.map(([v, l]) => `<option value="${v}" ${value === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  const check = (key, label, on) => `<label class="set-row"><span>${label}</span><input type="checkbox" ${on ? 'checked' : ''} data-set="${key}"><b></b></label>`;
  return `<div class="set-group">Grafica</div>
    <label class="set-row"><span>Preset grafico</span>${sel('gfxPreset', PRESET_OPTS.map((p) => [p, PRESET_LABELS[p]]), s.gfxPreset || 'auto')}<b data-out="gfxPreset">${presetNote(s)}</b></label>
    <label class="set-row"><span>Qualità grafica</span>${sel('quality', QUALITY_OPTS, g.quality)}<b></b></label>
    <label class="set-row"><span>Ombre</span>${sel('shadows', SHADOW_OPTS, g.shadows)}<b></b></label>
    ${check('bloom', 'Bloom e post-processing', g.bloom)}
    ${check('reflections', 'Riflessi', g.reflections)}
    ${check('detail', 'Dettagli dei materiali', g.detail)}
    <label class="set-row"><span>Traffico e passanti</span>${sel('density', DENSITY_OPTS, g.density)}<b></b></label>
    ${check('showFps', 'Mostra FPS', !!s.showFps)}`;
}

/** Accanto al preset: quello scelto da «Automatico». */
function presetNote(s) {
  return (s.gfxPreset || 'auto') === 'auto' ? PRESET_LABELS[autoPreset()] : '';
}

/** Riporta nel modulo i valori effettivi dopo un cambio di preset (o il passaggio a Personalizzato). */
function syncGraphicsForm(root, s) {
  const g = graphicsOf(s);
  const vals = { gfxPreset: s.gfxPreset || 'auto', quality: g.quality, shadows: g.shadows, bloom: g.bloom, reflections: g.reflections, detail: g.detail, density: g.density };
  for (const [key, v] of Object.entries(vals)) {
    const el = root.querySelector(`[data-set="${key}"]`);
    if (!el) continue;
    if (el.type === 'checkbox') el.checked = !!v;
    else el.value = v;
  }
  const out = root.querySelector('[data-out="gfxPreset"]');
  if (out) out.textContent = presetNote(s);
}

/** Cambio di una voce grafica: il preset passa a Personalizzato partendo dai valori che si vedevano. */
function setGraphics(key, value) {
  const s = loadSettings();
  if (key === 'gfxPreset') {
    const next = GRAPHICS_PRESETS[value] || value === 'custom' ? value : 'auto';
    // Personalizzato parte dai valori del preset che si vedeva
    if (next === 'custom' && s.gfxPreset !== 'custom') Object.assign(s, pickGraphics(graphicsOf(s)));
    s.gfxPreset = next;
  } else {
    if (s.gfxPreset !== 'custom') {
      Object.assign(s, pickGraphics(graphicsOf(s)));
      s.gfxPreset = 'custom';
    }
    s[key] = value;
  }
  saveSettings(s);
  return s;
}

function pickGraphics(g) {
  const out = {};
  for (const k of GRAPHICS_KEYS) if (k in g) out[k] = g[k];
  return out;
}

/** HTML dei controlli impostazioni (usato nel menu principale e nella pausa). */
export function settingsFormHtml(s, { full = true } = {}) {
  const pct = (v) => Math.round(v * 100);
  const slider = (key, label, min, max, step, value, fmt) =>
    `<label class="set-row"><span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-set="${key}"><b data-out="${key}">${fmt(value)}</b></label>`;
  let html = `<div class="settings">
    ${slider('masterVolume', 'Volume generale', 0, 1, 0.01, s.masterVolume, (v) => pct(v) + '%')}
    ${slider('musicVolume', 'Volume musica', 0, 1, 0.01, s.musicVolume, (v) => pct(v) + '%')}
    ${slider('sfxVolume', 'Volume effetti (SFX)', 0, 1, 0.01, s.sfxVolume, (v) => pct(v) + '%')}
    ${slider('fov', 'Campo visivo (FOV)', 50, 95, 1, s.fov, (v) => v + '°')}`;
  if (full) {
    // Su telefono e tablet il mouse non c'è: al suo posto la sezione «Telefono» con joystick e visuale
    html += MOBILE ? `
    <div class="set-group">Telefono</div>
    ${slider('touchMove', 'Sensibilità di movimento', 0.5, 2, 0.05, s.touchMove, (v) => Number(v).toFixed(2) + '×')}
    ${slider('touchLook', 'Sensibilità della visuale', 0.4, 2.5, 0.05, s.touchLook, (v) => Number(v).toFixed(2) + '×')}
    <div class="set-group">Comandi</div>` : `
    ${slider('sensitivity', 'Sensibilità del mouse', 0.3, 2.5, 0.05, s.sensitivity, (v) => Number(v).toFixed(2) + '×')}`;
    html += `
    <label class="set-row"><span>Inverti asse Y</span><input type="checkbox" ${s.invertY ? 'checked' : ''} data-set="invertY"><b></b></label>
    <label class="set-row"><span>Suggerimenti dei comandi</span><input type="checkbox" ${s.hints !== false ? 'checked' : ''} data-set="hints"><b></b></label>
    <label class="set-row"><span>Minimappa</span><input type="checkbox" ${s.showMinimap ? 'checked' : ''} data-set="showMinimap"><b></b></label>
    ${graphicsFormHtml(s)}
    <div class="set-group">Guida</div>
    <label class="set-row"><span>Cambio</span><select data-set="gearbox">${[['auto', 'Automatico'], ['manual', 'Manuale (E marcia su · Q marcia giù)']].map(([v, l]) => `<option value="${v}" ${s.gearbox === v ? 'selected' : ''}>${l}</option>`).join('')}</select><b></b></label>
    <label class="set-row"><span>Tachimetro</span><select data-set="speedUnit">${[['kmh', 'km/h'], ['mph', 'mph']].map(([v, l]) => `<option value="${v}" ${s.speedUnit === v ? 'selected' : ''}>${l}</option>`).join('')}</select><b></b></label>
    <div class="set-group">Lingua</div>
    <label class="set-row"><span>Lingua</span><select data-set="lang">${[['it', 'Italiano'], ['en', 'English'], ['de', 'Deutsch'], ['ru', 'Русский']].map(([v, l]) => `<option value="${v}" ${s.lang === v ? 'selected' : ''}>${l}</option>`).join('')}</select><b></b></label>`;
  }
  html += '<p class="muted">Le impostazioni vengono salvate automaticamente su questo browser.</p></div>';
  return html;
}

/** Collega gli input generati da settingsFormHtml a setSetting (con aggiornamento delle etichette). */
export function bindSettingsForm(root) {
  const handler = (e) => {
    const el = e.target.closest('[data-set]');
    if (!el) return;
    const key = el.dataset.set;
    let value;
    if (el.type === 'checkbox') value = el.checked;
    else if (el.type === 'range') value = Number(el.value);
    else value = el.value;
    const out = root.querySelector(`[data-out="${key}"]`);
    if (out) {
      if (key.endsWith('Volume')) out.textContent = Math.round(value * 100) + '%';
      else if (key === 'fov') out.textContent = value + '°';
      else if (MULT_KEYS.has(key)) out.textContent = value.toFixed(2) + '×';
    }
    if (key === 'gfxPreset' || GRAPHICS_KEYS.includes(key)) {
      syncGraphicsForm(root, setGraphics(key, value));
      return;
    }
    setSetting(key, value);
  };
  root.addEventListener('input', handler);
  root.addEventListener('change', handler);
  return () => {
    root.removeEventListener('input', handler);
    root.removeEventListener('change', handler);
  };
}
