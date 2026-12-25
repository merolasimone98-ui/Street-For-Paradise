// ESC: mappa a schermo intero (il gioco continua) con pulsante PAUSA (impostazioni, statistiche, torna al menù).
// TAB: inventario compatto al centro (stile GTA V) + telefono piccolo in basso a sinistra.
import { itemInfo, CATEGORY_LABELS, ITEMS, VEHICLE_MODELS, TAXI_FARE } from './items.js';
import { formatMoney, getCity, priceDeltaText } from './birthdata.js';
import { MAP_ICONS, WORLD_EXT, URBAN_HALF, BUILDING_TYPES } from './world.js';
import { settingsFormHtml, bindSettingsForm, loadSettings } from './settings.js';
import { audio, bindUiSounds } from './audio.js';
import { $, confirmDialog } from './ui.js';
import { rewardFor, levelTitle, MAX_AURA_LEVEL, PARADISE_LEVEL, PARADISE_PREVIEW_LEVEL } from './aura.js';
import { tr, compareText } from './i18n.js';
import { saintForLevel, saintFallbackImage, fetchSaintImage } from './saints.js';
import { licensePhoneHtml } from './dmv.js';
import { kindIcon } from './vehicle.js';
import { multiplayer } from './multiplayer.js';
import { NAV_COLOR, navDistance } from './navigator.js';
import { gridRoute } from './taxi.js';
import { attachListSearch, forgetSearch, searchHasFocus } from './listsearch.js';
import { controlsHtml } from './hints.js';
import { MARKET_SCREENS, MARKET_TITLES } from './marketphone.js';

/** Nomi della legenda per i simboli che non sono edifici con porta. */
const LEGEND_NAMES = {
  atm: 'Bancomat', monument: 'Piazza del Monumento', cemetery: 'Cimitero', mural: 'Murales di Maradona',
  riviera: 'Riviera · Lungomare', food: 'Street food', fountain: 'Fontana', madonna: 'Madonna', crucifix: 'Crocifisso',
  station: 'Stazione', airport: 'Aeroporto', townhall: 'Municipio', insurance: 'Agenzia assicurativa', basilica: 'Monumento da visitare', circuit: 'Autodromo', fuel: 'Distributore di benzina', mphome: 'Casa di un amico', cam: 'Autovelox',
};

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const EXT = WORLD_EXT;
const MAP_SIZE = 900; // lato della tela della mappa grande (pixel)
const MAP_MAX_ZOOM = 9;
const MAP_ACTIONS = new Set(['zin', 'zout', 'zme', 'place', 'navgo', 'navstop', 'popclose']);

/* =====================================================================
   ESC: Mappa (live) · Statistiche · PAUSA
   ===================================================================== */
export class EscMenu {
  constructor(game) {
    this.game = game;
    this.root = $('esc-menu');
    this.view = 'map'; // 'map' | 'stats' | 'pause'
    this.redraw = 0;
    bindUiSounds(this.root);
    this._onClick = (e) => {
      const t = e.target.closest('[data-esc]');
      if (!t) return;
      const a = t.dataset.esc;
      if (a === 'view') this.setView(t.dataset.view);
      else if (a === 'pause') this.setView('pause');
      else if (a === 'resume') this.game.resume();
      else if (a === 'save') this.game.manualSave();
      else if (a === 'menu') this.askMainMenu();
      else if (a === 'mp') this.game.openMultiplayer();
      else if (MAP_ACTIONS.has(a)) this.onMapAction(a, t);
    };
    this.root.addEventListener('click', this._onClick);
    // Mappa: + e − (anche del tastierino) per lo zoom
    this._onKey = (e) => {
      if (!this.isOpen || this.view !== 'map' || e.target.closest && e.target.closest('input, select, textarea')) return;
      if (e.code === 'Equal' || e.code === 'NumpadAdd') { e.preventDefault(); this.onMapAction('zin'); }
      else if (e.code === 'Minus' || e.code === 'NumpadSubtract') { e.preventDefault(); this.onMapAction('zout'); }
    };
    window.addEventListener('keydown', this._onKey);
  }

  /** Smonta i listener (gli elementi HTML restano: li riusa la prossima partita). */
  dispose() {
    this.root.removeEventListener('click', this._onClick);
    window.removeEventListener('keydown', this._onKey);
    if (this.mapRaf) cancelAnimationFrame(this.mapRaf);
    this.root.classList.add('hidden');
  }

  get isOpen() {
    return !this.root.classList.contains('hidden');
  }

  open(view = 'map') {
    this.root.classList.remove('hidden');
    // La mappa si apre centrata su di te (lo zoom resta quello dell'ultima volta)
    const p = this.game.mapPosition();
    if (this.mv) { this.mv.cx = p.x; this.mv.cz = p.z; }
    this.sel = null;
    this.setView(view);
  }

  close() {
    this.root.classList.add('hidden');
    if (this.unbindSettings) { this.unbindSettings(); this.unbindSettings = null; }
    this.game.setPaused(false);
    forgetSearch('map');
  }

  setView(view) {
    this.view = view;
    // Solo la vista PAUSA ferma davvero il gioco
    this.game.setPaused(view === 'pause');
    this.render();
  }

  async askMainMenu() {
    const ok = await confirmDialog({
      title: 'Torna al menù principale',
      text: 'Sei sicuro di voler tornare al menù principale? I progressi vengono salvati automaticamente.',
      ok: 'Sì, torna al menù',
      cancel: 'Annulla',
    });
    if (ok) this.game.exitToMenu();
  }

  render() {
    if (this.unbindSettings) { this.unbindSettings(); this.unbindSettings = null; }
    const v = this.view;
    const mpOn = multiplayer.inRoom; // in una stanza multiplayer non c'è pausa
    this.root.innerHTML = `
      <div class="menu-shell">
        <div class="menu-tabs">
          <div class="menu-brand">STREET <em>for</em> PARADISE</div>
          <button class="menu-tab ${v === 'map' ? 'on' : ''}" data-esc="view" data-view="map">Mappa</button>
          <button class="menu-tab ${v === 'stats' ? 'on' : ''}" data-esc="view" data-view="stats">Statistiche</button>
          <div class="menu-spacer"></div>
          ${mpOn ? '<span class="live-badge">● Multigiocatore: il gioco non si ferma</span>'
            : v === 'pause' ? '<span class="paused-badge">IN PAUSA</span>' : '<span class="live-badge">● Il gioco continua</span>'}
          <button class="btn-pausa ${v === 'pause' ? 'on' : ''}" data-esc="pause">${mpOn ? '☰ MENU' : '❚❚ PAUSA'}</button>
          <button class="btn-solid" data-esc="resume">Torna al gioco<span class="kb-only"> [Esc]</span></button>
        </div>
        <div class="menu-page" id="esc-page"></div>
      </div>`;
    const page = $('esc-page');
    if (v === 'map') this.renderMap(page);
    else if (v === 'stats') this.renderStats(page);
    else this.renderPause(page);
  }

  /** Chiamato ogni frame dal gioco: la mappa è "live". */
  update(dt) {
    if (!this.isOpen || this.view !== 'map') return;
    this.redraw -= dt;
    if (this.redraw <= 0) {
      this.redraw = 0.15;
      const c = $('big-map');
      if (c) this.drawMap(c);
    }
  }

  renderMap(page) {
    // Legenda: solo i simboli presenti sulla mappa di questa città, tutti in ordine alfabetico (nella lingua del gioco)
    const md = this.game.world.mapData;
    const cams = this.game.world.roadrules ? this.game.world.roadrules.cams : [];
    const present = new Set(['atm', ...(cams.length ? ['cam'] : []), ...md.doors.filter((d) => d.active !== false).map((d) => d.icon || d.type), ...(md.landmarks || []).map((l) => l.type)]);
    const entries = Object.entries(MAP_ICONS).filter(([k]) => present.has(k)).map(([k, v]) => ({
      name: LEGEND_NAMES[k] || (BUILDING_TYPES[k] ? BUILDING_TYPES[k].name : k),
      icon: `<i style="background:${v.color}">${esc(v.letter)}</i>`,
    }));
    entries.push(
      { name: 'Persone', icon: '<i style="background:#ffffff;border-radius:50%"></i>' },
      { name: 'Senzatetto', icon: '<i style="background:#c9a77a;border-radius:50%"></i>' },
      { name: 'Tuoi veicoli', icon: '<i style="background:#4fd1c5"></i>' },
      { name: 'Navigatore', icon: `<i style="background:${NAV_COLOR}"></i>` },
    );
    if (this.game.remotes && this.game.remotes.avatars.size) entries.push({ name: 'Amici (multiplayer)', icon: '<i style="background:#f0b43c;border-radius:50%;box-shadow:0 0 0 2px #000"></i>' });
    entries.sort((a, b) => compareText(a.name, b.name));
    // Luoghi della città (dal più vicino): un tocco li mostra sulla mappa con la scheda del navigatore
    const here = this.game.mapPosition();
    this.places = this.mapPlaces().map((p) => ({ ...p, dist: Math.hypot(p.x - here.x, p.z - here.z) })).sort((a, b) => a.dist - b.dist);
    const rows = this.places.map((p, i) => `<button class="ph-row" data-esc="place" data-i="${i}"><span class="ph-ri">${this.placeIcon(p)}</span><span class="ph-rt"><b>${esc(p.name)}</b><small>${p.sub !== p.name ? `${esc(p.sub)} · ` : ''}${navDistance(p.dist)}</small></span><em>›</em></button>`).join('');
    page.innerHTML = `<div class="map-wrap">
      <div class="map-stage" id="map-stage">
        <canvas id="big-map" width="900" height="900" aria-label="Mappa della città"></canvas>
        <div class="map-ctrl">
          <button class="map-btn" type="button" data-esc="zin" aria-label="Ingrandisci">+</button>
          <button class="map-btn" type="button" data-esc="zout" aria-label="Riduci">−</button>
          <button class="map-btn" type="button" data-esc="zme" aria-label="Centra su di te">⌖</button>
        </div>
        <div class="map-pop hidden" id="map-pop"></div>
      </div>
      <div class="map-side">
        <div class="map-nav" id="map-nav"></div>
        <div class="map-places" id="map-places"><div class="ph-list places-list">${rows}</div></div>
        <details class="map-legend-box"><summary>Legenda</summary><div class="map-legend">${entries.map((e) => `<span>${e.icon}${esc(e.name)}</span>`).join('')}</div></details>
      </div>
    </div>`;
    attachListSearch($('map-places'), { key: 'map', min: 1, placeholder: 'Cerca un luogo…' });
    this.bindMap($('big-map'));
    this.renderNavCard();
    this.showMapPop();
    this.drawMap($('big-map'));
  }

  /** Luoghi da cercare e da raggiungere: edifici con porta, monumenti, bancomat, i tuoi veicoli e gli amici. */
  mapPlaces() {
    const g = this.game;
    const md = g.world.mapData;
    const typeName = (t) => LEGEND_NAMES[t] || (BUILDING_TYPES[t] ? BUILDING_TYPES[t].name : t);
    const out = [];
    for (const d of md.doors) {
      if (d.active === false) continue;
      const type = d.icon || d.type;
      out.push({ key: `door:${d.id}`, x: d.x, z: d.z + (d.nz || 0) * 3, name: d.name || typeName(type), type, sub: typeName(type), door: d });
    }
    for (const l of md.landmarks || []) out.push({ key: `lm:${l.type}:${Math.round(l.x)},${Math.round(l.z)}`, x: l.x, z: l.z, name: l.name || typeName(l.type), type: l.type, sub: typeName(l.type) });
    g.world.atms.forEach((a, i) => out.push({ key: `atm:${i}`, x: a.mx, z: a.mz, name: 'Bancomat', type: 'atm', sub: 'Prelievo contanti' }));
    for (const c of g.world.roadrules ? g.world.roadrules.cams : []) out.push({ key: `cam:${c.id}`, x: c.x, z: c.z, name: 'Autovelox', type: 'cam', sub: `Limite ${c.lim} km/h` });
    for (const v of g.ownedVehicles()) if (!v.inGarage) out.push({ key: `veh:${v.uid}`, x: v.x, z: v.z, name: v.name, type: 'myveh', sub: v.rental ? 'Veicolo a noleggio' : 'Il tuo veicolo', kind: v.kind });
    for (const f of g.remotes ? g.remotes.friendDots() : []) {
      out.push({ key: `mp:${f.id}`, x: f.x, z: f.z, name: f.name, type: 'friend', sub: 'Amico (multiplayer)', color: f.color, friend: f.id });
    }
    return out;
  }

  placeIcon(p) {
    if (p.type === 'friend') return `<i class="mi dot" style="background:${p.color}"></i>`;
    if (p.type === 'myveh') return `<i class="mi" style="background:#4fd1c5">${kindIcon(p.kind)}</i>`;
    if (p.type === 'waypoint') return `<i class="mi" style="background:${NAV_COLOR}">📍</i>`;
    const ic = MAP_ICONS[p.type];
    return ic ? `<i class="mi" style="background:${ic.color}">${esc(ic.letter)}</i>` : '<i class="mi">•</i>';
  }

  /** Vista della mappa: zoom 1 = tutta la città, centro in coordinate del mondo (sempre dentro i bordi). */
  mapView() {
    if (!this.mv) {
      const p = this.game.mapPosition();
      this.mv = { z: 1, cx: p.x, cz: p.z };
    }
    const v = this.mv;
    v.z = Math.max(1, Math.min(MAP_MAX_ZOOM, v.z));
    const half = EXT / v.z;
    v.cx = Math.max(-EXT + half, Math.min(EXT - half, v.cx));
    v.cz = Math.max(-EXT + half, Math.min(EXT - half, v.cz));
    return v;
  }

  mapScale() {
    return (MAP_SIZE / (EXT * 2)) * this.mapView().z;
  }

  toWorld(px, py) {
    const v = this.mapView();
    const k = this.mapScale();
    return { x: (px - MAP_SIZE / 2) / k + v.cx, z: (py - MAP_SIZE / 2) / k + v.cz };
  }

  /** Zoom attorno a un punto della mappa (pixel della tela): quel punto resta fermo sotto il dito o il mouse. */
  zoomAt(px, py, factor) {
    const w = this.toWorld(px, py);
    const v = this.mapView();
    v.z = Math.max(1, Math.min(MAP_MAX_ZOOM, v.z * factor));
    const k = this.mapScale();
    v.cx = w.x - (px - MAP_SIZE / 2) / k;
    v.cz = w.z - (py - MAP_SIZE / 2) / k;
    this.drawMapSoon();
  }

  panBy(dx, dy) {
    const v = this.mapView();
    const k = this.mapScale();
    v.cx -= dx / k;
    v.cz -= dy / k;
    this.drawMapSoon();
  }

  centerOn(x, z, minZoom = 1) {
    const v = this.mapView();
    v.cx = x;
    v.cz = z;
    v.z = Math.max(v.z, minZoom);
    this.drawMapSoon();
  }

  drawMapSoon() {
    if (this.mapRaf) return;
    this.mapRaf = requestAnimationFrame(() => {
      this.mapRaf = 0;
      const c = $('big-map');
      if (c && this.isOpen && this.view === 'map') this.drawMap(c);
    });
  }

  /** Mouse: rotella = zoom, trascina = sposta, clic = scegli. Touch: un dito sposta, due dita zoom, tocco = scegli. */
  bindMap(canvas) {
    if (!canvas) return;
    const pts = new Map();
    let drag = null;
    let pinch = null;
    const toCanvas = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: (e.clientX - r.left) * (canvas.width / r.width), y: (e.clientY - r.top) * (canvas.height / r.height), unit: canvas.width / r.width };
    };
    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* già rilasciato */ }
      const p = toCanvas(e);
      pts.set(e.pointerId, p);
      if (pts.size === 1) drag = { moved: 0 };
      else if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
        drag = null;
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      const p = toCanvas(e);
      if (!pts.has(e.pointerId)) {
        // Mouse sopra la mappa: manina sui simboli
        canvas.style.cursor = this.hitTarget(p.x, p.y, p.unit) ? 'pointer' : 'grab';
        return;
      }
      const prev = pts.get(e.pointerId);
      pts.set(e.pointerId, p);
      if (pts.size >= 2 && pinch) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        this.panBy(mx - pinch.mx, my - pinch.my);
        this.zoomAt(mx, my, d / pinch.d);
        pinch = { d, mx, my };
        return;
      }
      if (drag) {
        const dx = p.x - prev.x, dy = p.y - prev.y;
        drag.moved += Math.hypot(dx, dy) / p.unit;
        if (drag.moved > 6) { canvas.style.cursor = 'grabbing'; this.panBy(dx, dy); }
      }
    });
    const end = (e) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (pts.size === 0) {
        if (drag && drag.moved <= 6 && e.type === 'pointerup') this.mapTap(p.x, p.y, p.unit);
        drag = null;
        canvas.style.cursor = 'grab';
      }
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const p = toCanvas(e);
      this.zoomAt(p.x, p.y, e.deltaY < 0 ? 1.25 : 0.8);
    }, { passive: false });
  }

  /** Simbolo più vicino al punto toccato (raggio di circa 22 px sullo schermo). */
  hitTarget(px, py, unit = 1) {
    let best = null, bestD = 22 * unit;
    for (const h of this.mapHits || []) {
      const d = Math.hypot(h.px - px, h.py - py);
      if (d < bestD) { bestD = d; best = h.place; }
    }
    return best;
  }

  mapTap(px, py, unit) {
    const hit = this.hitTarget(px, py, unit);
    if (hit) this.sel = hit;
    else {
      const w = this.toWorld(px, py);
      const L = EXT - 25;
      const x = Math.max(-L, Math.min(L, w.x)), z = Math.max(-L, Math.min(L, w.z));
      this.sel = { key: `pt:${Math.round(x)},${Math.round(z)}`, x, z, name: 'Punto sulla mappa', type: 'waypoint', sub: 'Meta scelta da te' };
    }
    audio.click();
    this.showMapPop();
    this.drawMapSoon();
  }

  /** Meta per il navigatore (gli amici si seguono anche mentre si spostano). */
  navTarget(p) {
    const t = { key: p.key, x: p.x, z: p.z, name: p.name, type: p.type, door: p.door || null };
    if (p.friend) {
      const id = p.friend;
      t.track = () => {
        const f = this.game.remotes.friendDots().find((o) => o.id === id);
        return f ? { x: f.x, z: f.z } : null;
      };
    }
    return t;
  }

  /** Scheda del luogo scelto, in basso sulla mappa: distanza su strada e pulsanti del navigatore. */
  showMapPop() {
    const pop = $('map-pop');
    if (!pop) return;
    const s = this.sel;
    if (!s) { pop.classList.add('hidden'); pop.innerHTML = ''; return; }
    const nav = this.game.nav;
    const on = nav.isTarget(s);
    const from = this.game.mapPosition();
    const goal = s.door ? { x: s.door.x, z: s.door.z + (s.door.nz || 0) * 3 } : { x: s.x, z: s.z };
    const len = on && nav.path ? Math.max(0, nav.path.len - nav.s) : gridRoute(from, goal).len;
    pop.innerHTML = `<span class="mpop-ico">${this.placeIcon(s)}</span>
      <span class="mpop-txt"><b>${esc(s.name)}</b><small>${s.sub !== s.name ? `${esc(s.sub)} · ` : ''}${navDistance(len)} su strada</small></span>
      <span class="mpop-act">${on
        ? '<button class="btn-ghost small" type="button" data-esc="navstop">⏹ Ferma navigatore</button><button class="btn-solid small" type="button" data-esc="resume">Torna al gioco</button>'
        : '<button class="btn-solid small" type="button" data-esc="navgo">📍 Avvia navigatore</button>'}</span>
      <button class="mpop-x" type="button" data-esc="popclose" aria-label="Chiudi">✕</button>`;
    pop.classList.remove('hidden');
  }

  renderNavCard() {
    const el = $('map-nav');
    if (!el) return;
    const nav = this.game.nav;
    if (!nav.active) {
      el.innerHTML = '<p class="map-nav-tip">📍 Scegli una meta: tocca un simbolo sulla mappa o cercala qui sotto.</p>';
      return;
    }
    const left = nav.path ? Math.max(0, nav.path.len - nav.s) : 0;
    el.innerHTML = `<div class="nav-card"><span class="nav-ico">📍</span><span class="nav-txt"><b>${esc(nav.target.name)}</b><small>Navigatore attivo · ${navDistance(left)}</small></span><button class="btn-ghost small" type="button" data-esc="navstop">Ferma</button></div>`;
  }

  onMapAction(a, t) {
    const S = MAP_SIZE;
    if (a === 'zin') this.zoomAt(S / 2, S / 2, 1.6);
    else if (a === 'zout') this.zoomAt(S / 2, S / 2, 1 / 1.6);
    else if (a === 'zme') {
      const p = this.game.mapPosition();
      this.centerOn(p.x, p.z, 3);
    } else if (a === 'place') {
      const p = this.places && this.places[Number(t.dataset.i)];
      if (!p) return;
      this.sel = p;
      this.centerOn(p.x, p.z, 3.5);
      this.showMapPop();
    } else if (a === 'navgo' && this.sel) {
      if (this.game.nav.setTarget(this.navTarget(this.sel))) {
        this.renderNavCard();
        this.showMapPop();
        this.drawMapSoon();
      }
    } else if (a === 'navstop') {
      this.game.nav.clear();
      this.renderNavCard();
      this.showMapPop();
      this.drawMapSoon();
    } else if (a === 'popclose') {
      this.sel = null;
      this.showMapPop();
      this.drawMapSoon();
    }
  }

  drawMap(canvas) {
    const g = canvas.getContext('2d');
    const S = canvas.width;
    const v = this.mapView();
    const k = (S / (EXT * 2)) * v.z;
    const tx = (x) => (x - v.cx) * k + S / 2;
    const tz = (z) => (z - v.cz) * k + S / 2;
    const inView = (x0, z0, x1, z1) => tx(x1) >= -30 && tx(x0) <= S + 30 && tz(z1) >= -30 && tz(z0) <= S + 30;
    const md = this.game.world.mapData;
    g.fillStyle = '#34502c';
    g.fillRect(0, 0, S, S);
    const U = URBAN_HALF + 8;
    g.fillStyle = '#1c1f24';
    g.fillRect(tx(-U), tz(-U), U * 2 * k, U * 2 * k);
    if (md.lake) { g.fillStyle = '#2f6f8f'; g.beginPath(); g.arc(tx(md.lake.x), tz(md.lake.z), md.lake.r * k, 0, Math.PI * 2); g.fill(); }
    for (const b of md.blocks) {
      const h = b.size / 2;
      if (!inView(b.x - h, b.z - h, b.x + h, b.z + h)) continue;
      g.fillStyle = b.park ? '#3f5f35' : '#3a3d42';
      g.fillRect(tx(b.x - h), tz(b.z - h), b.size * k, b.size * k);
    }
    for (const b of md.buildings) {
      if (!inView(b.x - b.w / 2, b.z - b.d / 2, b.x + b.w / 2, b.z + b.d / 2)) continue;
      g.fillStyle = b.district === 'car' ? '#50555c' : b.district === 'church' ? '#cfc3a8' : b.district === 'suburb' ? '#b09075' : '#6f7378';
      g.fillRect(tx(b.x - b.w / 2), tz(b.z - b.d / 2), b.w * k, b.d * k);
    }
    // Rotatorie: isola verde al centro dell'incrocio
    for (const r of md.roundabouts || []) {
      g.fillStyle = '#4f7a3f';
      g.beginPath();
      g.arc(tx(r.x), tz(r.z), Math.max(2, r.r * k), 0, Math.PI * 2);
      g.fill();
    }
    if (md.plaza) {
      const p = md.plaza;
      g.fillStyle = '#1c1f24';
      g.fillRect(tx(p.x - 7), tz(p.z + p.half), 14 * k, (p.roadZ0 - p.z - p.half) * k);
      g.fillStyle = '#b9ad97';
      g.fillRect(tx(p.x - p.half), tz(p.z - p.half), p.half * 2 * k, p.half * 2 * k);
    }
    for (const z of md.zones || []) {
      g.fillStyle = z.color;
      g.fillRect(tx(z.x0), tz(z.z0), (z.x1 - z.x0) * k, (z.z1 - z.z0) * k);
    }
    for (const p of md.paths || []) {
      g.lineJoin = 'round';
      g.lineCap = 'round';
      g.beginPath();
      p.pts.forEach(([x, z], i) => (i ? g.lineTo(tx(x), tz(z)) : g.moveTo(tx(x), tz(z))));
      if (p.closed) g.closePath();
      if (p.edge) { g.strokeStyle = p.edge; g.lineWidth = Math.max(2, (p.width + 3) * k); g.stroke(); }
      g.strokeStyle = p.color;
      g.lineWidth = Math.max(1.5, p.width * k);
      g.stroke();
    }
    if (md.sportsPark) {
      const sp = md.sportsPark;
      g.fillStyle = '#1c1f24';
      g.fillRect(tx(sp.x - 7), tz(sp.roadZ0), 14 * k, (sp.roadZ1 - sp.roadZ0) * k);
      g.fillStyle = '#b4b1a9';
      g.fillRect(tx(sp.x - sp.hx), tz(sp.z - sp.hz), sp.hx * 2 * k, sp.hz * 2 * k);
    }
    // Navigatore: percorso rosa (con il bordo scuro) fino alla meta
    const nav = this.game.nav.hudInfo();
    if (nav && nav.route && nav.route.length > 1) {
      g.lineJoin = 'round';
      g.lineCap = 'round';
      g.beginPath();
      nav.route.forEach(([x, z], i) => (i ? g.lineTo(tx(x), tz(z)) : g.moveTo(tx(x), tz(z))));
      g.strokeStyle = 'rgba(20,6,16,0.8)';
      g.lineWidth = Math.max(6, 4.4 * k + 3);
      g.stroke();
      g.strokeStyle = NAV_COLOR;
      g.lineWidth = Math.max(3.5, 4.4 * k);
      g.stroke();
    }
    for (const d of this.game.npcs.mapDots()) {
      if (!inView(d.x, d.z, d.x, d.z)) continue;
      g.fillStyle = d.kind === 'homeless' ? '#c9a77a' : 'rgba(255,255,255,0.75)';
      g.beginPath();
      g.arc(tx(d.x), tz(d.z), d.kind === 'homeless' ? 4 : 2.5, 0, Math.PI * 2);
      g.fill();
    }
    const hits = [];
    const places = new Map((this.places || this.mapPlaces()).map((p) => [p.key, p]));
    for (const p of places.values()) {
      if (p.type !== 'myveh') continue;
      g.fillStyle = '#4fd1c5';
      g.fillRect(tx(p.x) - 5, tz(p.z) - 5, 10, 10);
      hits.push({ px: tx(p.x), py: tz(p.z), place: p });
    }
    const R = v.z >= 2.5 ? 11 : 9;
    const labels = v.z >= 3;
    const icon = (place) => {
      const ic = MAP_ICONS[place.type];
      if (!ic) return;
      const x = tx(place.x), y = tz(place.z);
      if (x < -20 || y < -20 || x > S + 20 || y > S + 20) return;
      g.fillStyle = ic.color;
      g.beginPath();
      g.arc(x, y, R, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.55)';
      g.lineWidth = 2;
      g.stroke();
      g.fillStyle = '#111';
      g.font = `700 ${R + 3}px Inter, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(ic.letter, x, y + 1);
      hits.push({ px: x, py: y, place });
      if (labels && place.type !== 'atm') {
        g.font = '600 12px Inter, sans-serif';
        g.textBaseline = 'top';
        g.lineWidth = 3;
        g.strokeStyle = 'rgba(0,0,0,0.85)';
        const label = tr(place.name);
        g.strokeText(label, x, y + R + 3);
        g.fillStyle = '#ffffff';
        g.fillText(label, x, y + R + 3);
      }
    };
    for (const p of places.values()) if (p.type !== 'myveh' && p.type !== 'friend') icon(p);
    // Meta del navigatore: bandierina rosa
    if (nav && nav.dest) {
      const x = tx(nav.dest.x), y = tz(nav.dest.z);
      g.save();
      g.translate(x, y);
      g.fillStyle = NAV_COLOR;
      g.strokeStyle = '#ffffff';
      g.lineWidth = 2.5;
      g.beginPath();
      g.moveTo(0, 0); g.lineTo(0, -30); g.lineTo(18, -23); g.lineTo(0, -16);
      g.stroke();
      g.fill();
      g.beginPath();
      g.arc(0, 0, 4, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    // Amici della stanza multiplayer: punto del loro colore con il nome (dentro un edificio: davanti alla porta)
    const friends = [...places.values()].filter((p) => p.type === 'friend');
    if (friends.length) {
      g.save();
      g.font = '600 12px Inter, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'bottom';
      for (const f of friends) {
        const fx = tx(f.x), fz = tz(f.z);
        g.fillStyle = f.color;
        g.strokeStyle = '#000';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(fx, fz, 7, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        g.lineWidth = 3;
        g.strokeText(f.name, fx, fz - 9);
        g.fillStyle = '#ffffff';
        g.fillText(f.name, fx, fz - 9);
        hits.push({ px: fx, py: fz, place: f });
      }
      g.restore();
    }
    // Luogo scelto: anello che pulsa
    if (this.sel) {
      const x = tx(this.sel.x), y = tz(this.sel.z);
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 220);
      g.strokeStyle = this.sel.type === 'waypoint' ? NAV_COLOR : '#ffffff';
      g.lineWidth = 3;
      g.beginPath();
      g.arc(x, y, R + 6 + pulse * 4, 0, Math.PI * 2);
      g.stroke();
      if (this.sel.type === 'waypoint') {
        g.fillStyle = NAV_COLOR;
        g.beginPath();
        g.arc(x, y, 5, 0, Math.PI * 2);
        g.fill();
      }
    }
    this.mapHits = hits;
    const p = this.game.mapPosition();
    g.save();
    g.translate(tx(p.x), tz(p.z));
    g.rotate(Math.PI - (this.game.driving ? this.game.driving.heading : this.game.player.facing));
    g.fillStyle = '#ffffff';
    g.strokeStyle = '#000';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, -13); g.lineTo(9, 10); g.lineTo(0, 5); g.lineTo(-9, 10); g.closePath();
    g.stroke(); g.fill();
    g.restore();
    // Intestazione: città, luogo e ora su una fascia scura
    const head = tr(`${this.game.city.city} · ${this.game.currentPlaceName()} · ${this.game.clockText()}`);
    g.font = '600 15px Inter, sans-serif';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    const w = g.measureText(head).width;
    g.fillStyle = 'rgba(8,9,14,0.72)';
    g.fillRect(10, 10, w + 24, 30);
    g.fillStyle = '#ffffff';
    g.fillText(head, 22, 26);
  }

  renderPause(page) {
    page.innerHTML = `<div class="pause-grid">
      <div class="pause-col">
        ${multiplayer.inRoom ? `<div class="pause-title">Menu</div>
        <p class="muted">In multigiocatore il gioco non si mette in pausa: il mondo, l'ora e i tuoi amici continuano a muoversi.</p>
        <button class="btn-pause" data-esc="resume">Torna al gioco</button>` : `<div class="pause-title">Pausa</div>
        <p class="muted">Il tempo di gioco è fermo. Premi «Torna al gioco» o Esc per riprendere.</p>
        <button class="btn-pause" data-esc="resume">Riprendi</button>`}
        <button class="btn-pause" data-esc="save">Salva partita</button>
        <button class="btn-pause" data-esc="view" data-view="stats">Statistiche</button>
        <button class="btn-pause" data-esc="mp">👥 Multiplayer (Stanza amici)</button>
        <button class="btn-pause danger" data-esc="menu">Torna al menù principale</button>
        <details class="ctl-box"><summary>Comandi</summary>${controlsHtml(!!(this.game.touch && this.game.touch.active))}</details>
      </div>
      <div class="pause-col"><div class="pause-title small">Impostazioni</div><div id="pause-settings">${settingsFormHtml(loadSettings())}</div></div>
    </div>`;
    this.unbindSettings = bindSettingsForm($('pause-settings'));
  }

  renderStats(page) {
    const st = this.game.state;
    const c = this.game.character;
    const aura = Math.round(st.aura);
    const log = st.auraLog.map((l) => `<li class="${l.delta >= 0 ? 'plus' : 'minus'}"><b>${l.delta >= 0 ? '+' : ''}${l.delta}</b> ${esc(l.reason)}</li>`).join('') || '<li class="muted">Nessuna azione rilevante finora.</li>';
    const row = (k, v) => `<div class="cc-item"><span>${k}</span><b>${v}</b></div>`;
    page.innerHTML = `<div class="stats-page">
      <div class="aura-card">
        <div class="aura-head"><span>AURA · LIVELLO ${st.auraLevel} / ${MAX_AURA_LEVEL}</span><b>${aura}%</b></div>
        <div class="aura-bar"><i style="width:${aura}%"></i></div>
        <div class="aura-title">${esc(levelTitle(st.auraLevel))} · ${esc(st.auraTitle())}</div>
        <p class="muted">L'Aura sale con le opere buone (carità, onestà, preghiera, Messa, confessione) e scende con i peccati (furto, inganno, violenza, ubriachezza), secondo i Dieci Comandamenti. Ogni volta che la barra arriva al 100% sali di un Livello Aura: riscatta le ricompense nell'app «Livelli» del telefono. Dal livello ${PARADISE_PREVIEW_LEVEL} intravedi il Paradiso in chiesa, al livello ${PARADISE_LEVEL} incontri Gesù e i tuoi genitori. Se non vai in chiesa per 7 giorni perdi Aura; la Messa nei giorni in rosso del calendario vale +5 Aura extra.</p>
        <ul class="aura-log">${log}</ul>
      </div>
      <div class="stats-grid">
        ${row('Età', `${this.game.age} anni`)}${row('Giorno', this.game.day)}
        ${row('Salute', `${Math.round(st.health)} / ${st.maxHealth}`)}${row('Stamina', `${Math.round(st.stamina)} / ${st.maxStamina}`)}
        ${row('Contanti', formatMoney(st.cash))}${row('Conto in banca', st.bank.account ? formatMoney(st.bank.balance) : 'Nessun conto')}
        ${row('Resistenza', c.stats.resistenza)}${row('Carisma', c.stats.carisma)}
        ${row('Riflessi', c.stats.riflessi)}${row('Veicoli posseduti', this.game.ownedVehicles().length)}
        ${row('Buone azioni', st.stats.goodDeeds)}${row('Cattive azioni', st.stats.badDeeds)}
        ${row('Donazioni', `${st.stats.donations} (${formatMoney(st.stats.donatedMoney)})`)}${row('Pasti al ristorante', st.stats.meals)}
        ${row('Veicoli rubati', st.stats.stolenVehicles)}${row('Notti in prigione', st.stats.arrests)}
        ${row('Preghiere e Messe', st.stats.prayers)}${row('Notti dormite', st.stats.nightsSlept)}
        ${row('Ultima visita in chiesa', this.game.day - st.lastChurchDay === 0 ? 'Oggi' : `${this.game.day - st.lastChurchDay} giorni fa`)}${row('Case di proprietà', st.houses.length)}
        ${row('Meccanico', st.jobs.mechanic ? `Assunto · ${st.jobs.repairs} riparazioni` : 'Non assunto')}${row('Guadagni in officina', formatMoney(st.jobs.earned))}
        ${row('Rapine e scassi', st.stats.robberies)}${row('Colpi sparati', st.stats.shots)}
        ${row('Debito', st.cash < 0 ? formatMoney(-st.cash) : 'Nessuno')}${row('Penalità Aura a zero', st.stats.debtPenalties || 0)}
        ${row('Felicità', `${st.happinessIcon()} ${Math.round(st.happiness)}% · ${esc(st.happinessTitle())}`)}${row('Veicoli in garage', `${this.game.garage.vehicles().length} / ${this.game.garage.capacity}`)}
        ${row('Città in cui ti trovi', esc(this.game.city.city))}${row('Prestigio della città', `${this.game.city.prestige}/100 · prezzi ${priceDeltaText(this.game.city)}`)}
      </div>
    </div>`;
  }
}

/* =====================================================================
   TAB: inventario compatto (stile GTA V) + portafoglio.
   Il telefono è un oggetto dell'inventario: si apre solo cliccandolo.
   ===================================================================== */
// I vestiti non sono nell'inventario: stanno nell'armadio di casa (dialogs.wardrobe)
const CATS = [['all', 'Tutto'], ['cibo', 'Cibo'], ['medicinali', 'Medicine'], ['attrezzi', 'Attrezzi'], ['armi', 'Armi'], ['varie', 'Varie'], ['illegali', 'Illegali'], ['documenti', 'Documenti']];

/** App del telefono (schermata Home), in ordine di griglia. */
const PHONE_APPS = [
  ['contacts', '📞', 'Telefono', '#2f9e5b'],
  ['map', '🗺️', 'Mappa', '#2b6cb0'],
  ['garage', '🚗', 'Garage', '#d69e2e'],
  ['market', '🏷️', 'PassaMano', '#ff5a1f'],
  ['license', '🪪', 'Patente', '#3b5bdb'],
  ['wallet', '💳', 'Wallet', '#1a202c'],
  ['post', '✉️', 'Poste', '#17366f'],
  ['taxi', '🚕', 'Taxi', '#f2c200'],
  ['trains', '🚆', 'Treni', '#c8102e'],
  ['flights', '✈️', 'Voli', '#12305e'],
  ['aura', '✨', 'Aura', '#6b46c1'],
  ['levels', '🏆', 'Livelli', '#c05621'],
  ['mood', '😊', 'Umore', '#d53f8c'],
  ['memories', '🖼️', 'Ricordi', '#2c7a7b'],
  ['notes', '📝', 'Note', '#b7791f'],
];
const PHONE_TITLES = {
  contacts: 'Telefono', garage: 'Garage', wallet: 'Wallet', taxi: 'Radio Taxi', aura: 'Aura', levels: 'Livelli Aura',
  mood: 'Umore', memories: 'Ricordi', notes: 'Note', call: 'Chiamata in corso', saint: 'Santi e Sante', trains: 'Treni e viaggi', flights: 'Voli',
  license: 'Patente e documenti', tow: 'Soccorso stradale', post: 'Poste Italiane', ...MARKET_TITLES,
};

/** Campo in scrittura (data-keep) e scorrimento della schermata: si rimettono a posto dopo aver ridisegnato il telefono. */
function keepPhone(root) {
  const el = document.activeElement, sc = root.querySelector('.ph-screen'), k = el && root.contains(el) && el.dataset ? el.dataset.keep : null;
  const text = {};
  root.querySelectorAll('[data-keep="mkmsg"]').forEach((f) => { text[f.dataset.keep] = f.value; });
  return { k, a: k ? el.selectionStart : 0, b: k ? el.selectionEnd : 0, text, top: sc ? sc.scrollTop : 0, end: !sc || sc.scrollHeight - sc.scrollTop - sc.clientHeight < 30 };
}
function restorePhone(root, was, same) {
  const sc = root.querySelector('.ph-screen');
  if (same) root.querySelectorAll('[data-keep="mkmsg"]').forEach((f) => { f.value = was.text[f.dataset.keep] || ''; });
  if (sc) {
    const end = sc.querySelector('[data-bottom]') && (!same || was.end);
    sc.scrollTop = end ? sc.scrollHeight : same ? was.top : 0;
    // Subito dopo arriva la traduzione (i18n.js) e i messaggi cambiano altezza: la chat torna in fondo prima di essere disegnata
    if (end) queueMicrotask(() => { sc.scrollTop = sc.scrollHeight; });
  }
  const el = same && was.k ? root.querySelector(`[data-keep="${was.k}"]`) : null;
  if (!el) return;
  el.focus({ preventScroll: true });
  try { el.setSelectionRange(was.a, was.b); } catch (e) { /* tipo di campo senza selezione */ }
}

export class TabMenu {
  constructor(game) {
    this.game = game;
    this.root = $('tab-menu');
    this.phoneRoot = $('phone-dock');
    this.cat = 'all';
    this.selected = null;
    this.phoneScreen = 'home';
    this.phoneStack = [];
    this.phoneOpen = false;
    bindUiSounds(this.root);
    bindUiSounds(this.phoneRoot);
    this._onClick = (e) => {
      const t = e.target.closest('[data-tb]');
      if (t) this.onAction(t.dataset.tb, t.dataset);
    };
    this.root.addEventListener('click', this._onClick);
    this.phoneRoot.addEventListener('click', this._onClick);
    // Navigazione da tastiera nel telefono: Backspace = indietro (H resta il clacson); non mentre scrivi in «Cerca…»
    this._onKey = (e) => {
      if (!this.phoneOpen || this.game.blockingUis() || (e.target.closest && e.target.closest('input, textarea'))) return;
      if (e.code === 'Backspace') { e.preventDefault(); this.phoneBack(); }
    };
    window.addEventListener('keydown', this._onKey);
  }

  get isOpen() {
    return !this.root.classList.contains('hidden');
  }

  /** Smonta i listener: una nuova partita crea il proprio menu sugli stessi elementi HTML. */
  dispose() {
    this.root.removeEventListener('click', this._onClick);
    this.phoneRoot.removeEventListener('click', this._onClick);
    window.removeEventListener('keydown', this._onKey);
    this.root.classList.add('hidden');
    this.phoneRoot.classList.add('hidden');
    this.phoneOpen = false;
  }

  /** TAB: solo l'inventario (se avevi il telefono in mano, lo riponi). */
  open() {
    this.root.classList.remove('hidden');
    this.closePhone(true);
    this.render();
  }

  /** Chiude l'inventario: il telefono, se in mano, resta aperto in basso a sinistra. */
  close() {
    this.root.classList.add('hidden');
    forgetSearch('inv');
  }

  /**
   * Impugna e apre il telefono (clic sull'oggetto Telefono): l'inventario si chiude da solo e il telefono resta
   * in basso a sinistra; si continua a camminare, guidare e interagire (il mouse resta libero per toccarlo).
   */
  openPhone(quiet = false) {
    if (this.phoneOpen) return;
    this.phoneOpen = true;
    this.phoneScreen = 'home';
    this.phoneStack = [];
    this.phoneRoot.classList.remove('hidden');
    this.game.openUi('phone');
    this.game.player.phone = true;
    this.game.player.updateHeld(this.game.state.equipped);
    this.renderPhone();
    if (this.isOpen) this.game.closeTabMenu();
    if (!quiet) audio.phoneNotify();
  }

  /** Ripone il telefono in tasca. */
  closePhone(silent = false) {
    const was = this.phoneOpen;
    this.phoneOpen = false;
    this.phoneRoot.classList.add('hidden');
    this.game.player.phone = false;
    if (!was) return;
    for (const k of Object.keys(PHONE_TITLES)) forgetSearch(`ph:${k}`);
    this.game.player.updateHeld(this.game.state.equipped);
    if (!silent && this.isOpen) this.render();
    this.game.closeUi('phone');
  }

  phoneGo(screen, reset = false) {
    if (reset) this.phoneStack = [];
    else if (screen !== this.phoneScreen) this.phoneStack.push(this.phoneScreen);
    this.phoneScreen = screen;
    this.renderPhone();
  }

  phoneBack() {
    this.phoneScreen = this.phoneStack.pop() || 'home';
    this.renderPhone();
  }

  render() {
    const st = this.game.state;
    if (!CATS.some(([id]) => id === this.cat)) this.cat = 'all';
    const groups = st.groupedInventory();
    let items = [];
    for (const [cat, list] of Object.entries(groups)) for (const it of list) items.push({ ...it, cat });
    if (this.cat !== 'all') items = items.filter((i) => i.cat === this.cat);
    const sel = this.selected ? items.find((i) => i.id === this.selected) : null;
    const near = this.game.nearestNpcForGift();
    const hadFocus = searchHasFocus(this.root);
    this.root.innerHTML = `
      <div class="inv-panel">
        <div class="inv-head">
          <div><div class="inv-title">Inventario</div><div class="muted"><span class="kb-only">Clicca un oggetto per usarlo · 📱 Telefono per aprirlo · TAB per chiudere</span><span class="touch-only">Tocca un oggetto per usarlo · 📱 Telefono per aprirlo</span></div></div>
          <button class="inv-wallet" data-tb="wallet" title="Clicca per aprire il portafoglio"><span>Portafoglio</span><b>${formatMoney(st.cash)}</b>${st.bank.account ? `<small>Conto ${formatMoney(st.bank.balance)}</small>` : ''}</button>
        </div>
        <div class="inv-cats">${CATS.map(([id, l]) => `<button class="${this.cat === id ? 'on' : ''}" data-tb="cat" data-cat="${id}">${l}</button>`).join('')}</div>
        <div class="inv-tiles">${items.map((it) => (it.id === 'telefono' ? `
          <button class="inv-tile phone-tile ${this.phoneOpen ? 'on worn' : ''}" data-tb="phone" title="Clicca per aprire o riporre il telefono">
            <span class="t-ico">📱</span><span class="t-name">${esc(it.name)}</span><span class="t-qty">${this.phoneOpen ? 'In mano' : 'Apri'}</span>
          </button>` : it.id === 'portafoglio' ? `
          <button class="inv-tile wallet-tile ${this.game.wallet.handLabel() ? 'worn' : ''}" data-tb="wallet" title="Clicca per aprire il portafoglio">
            <span class="t-ico">👛</span><span class="t-name">${esc(it.name)}</span><span class="t-qty">${this.game.wallet.handLabel() ? 'In mano' : 'Apri'}</span>
          </button>` : `
          <button class="inv-tile ${this.selected === it.id ? 'on' : ''} ${it.worn || st.equipped === it.id ? 'worn' : ''}" data-tb="sel" data-id="${it.id}">
            <span class="t-ico">${it.icon || '📦'}</span><span class="t-name">${esc(it.name)}</span>${it.cat !== 'vestiti' ? `<span class="t-qty">x${it.qty}</span>` : ''}
          </button>`)).join('') || '<p class="muted">Nessun oggetto in questa categoria.</p>'}</div>
        <div class="inv-detail">${sel ? this.detailHtml(sel) : '<span class="muted" style="grid-column: 1 / -1">Seleziona un oggetto per usarlo, impugnarlo o indossarlo.</span>'}</div>
        <div class="inv-give">
          ${near
            ? `<span>Vicino a te: <b>${esc(near.name)}</b>${near.kind === 'homeless' ? ' (senzatetto)' : ''}</span>
               <div class="chips">${[2, 5, 10, 20, 50].map((a) => `<button class="chip" data-tb="give" data-a="${a}" ${st.cash < a ? 'disabled' : ''}>Dona ${formatMoney(a)}</button>`).join('')}
               ${near.kind === 'homeless' ? '<button class="chip" data-tb="donatemore">Altri doni…</button>' : ''}</div>`
            : '<span class="muted">Avvicinati a una persona per cederle denaro.</span>'}
        </div>
        <p class="inv-msg" id="inv-msg"></p>
      </div>`;
    attachListSearch(this.root.querySelector('.inv-panel'), { key: 'inv', min: 1, placeholder: 'Cerca un oggetto…', into: this.root.querySelector('.inv-cats'), focus: hadFocus });
  }

  detailHtml(it) {
    const st = this.game.state;
    let actions = '';
    if (it.cat === 'cibo') actions = `<button class="btn-solid small" data-tb="use" data-id="${it.id}">Mangia / Bevi</button>`;
    else if (it.cat === 'medicinali') actions = `<button class="btn-solid small" data-tb="use" data-id="${it.id}">Usa</button>`;
    else if (it.cat === 'illegali') actions = `<button class="btn-solid small danger" data-tb="use" data-id="${it.id}">Assumi</button>`;
    else if (ITEMS[it.id] && ITEMS[it.id].fuelCan) actions = `<button class="btn-solid small" data-tb="use" data-id="${it.id}">Versa nel serbatoio</button>`;
    else if (ITEMS[it.id] && ITEMS[it.id].treat) actions = `<button class="btn-solid small" data-tb="use" data-id="${it.id}">${ITEMS[it.id].verb}</button>`;
    else if (ITEMS[it.id] && ITEMS[it.id].smoke) actions = `<button class="btn-solid small danger" data-tb="use" data-id="${it.id}">Fuma</button>`;
    else if (ITEMS[it.id] && ITEMS[it.id].helmet) actions = `<button class="btn-solid small" data-tb="helmet" data-id="${it.id}">${st.helmet === it.id ? 'Non usarlo più' : 'Usa in moto'}</button>`;
    else if (it.id === 'multa') actions = '<button class="btn-solid small" data-tb="fine">Leggi</button>';
    else if (ITEMS[it.id] && ITEMS[it.id].hold) actions = `<button class="btn-solid small" data-tb="equip" data-id="${it.id}">${st.equipped === it.id ? 'Riponi' : 'Impugna'}</button>`;
    else if (ITEMS[it.id] && ITEMS[it.id].luggage) actions = `<button class="btn-solid small" data-tb="opencase">Apri la valigia</button>${this.game.luggageSpot() ? `<button class="btn-ghost small" data-tb="luggage" data-id="${it.id}">Posa la valigia</button>` : ''}`;
    const extra = this.game.itemExtraDesc ? this.game.itemExtraDesc(it.id) : '';
    return `<div class="det-ico">${it.icon || '📦'}</div><div class="det-info"><b>${esc(it.name)}</b><span>${esc(it.desc || '')}${it.heal ? ` · +${it.heal} salute` : ''}</span>${extra ? `<small class="det-extra">${esc(extra)}</small>` : ''}</div>${actions}`;
  }

  renderPhone() {
    if (!this.phoneOpen) return;
    const st = this.game.state;
    const g = this.game;
    const groups = [
      ['Persone', [['priest', '⛪', 'Don Michele', 'Parroco · conforto e preghiera']]],
      ['Servizi', [
        ['tow', '🚛', 'Carro attrezzi', 'Soccorso stradale: porta il veicolo in officina'],
        ['bank', '🏦', 'Banca', 'Saldo e informazioni'],
        ['taxi', '🚕', 'Radio Taxi', 'Portami a…'],
        ['pizza', '🍕', 'Pizzeria Vesuvio', 'Consegna a domicilio'],
      ]],
      ['Emergenze', [
        ['police', '🚓', 'Polizia 112', 'Emergenze'],
        ['ambulance', '🚑', 'Ambulanza 118', 'Soccorso sanitario'],
      ]],
    ];
    const section = (title, inner) => `<div class="ph-sec">${esc(title)}</div>${inner}`;
    // Assicurazione e targa del veicolo, ognuna sulla sua riga
    const more = (icon, text) => (text ? `<span class="ph-more">${icon} <span>${esc(text)}</span></span>` : '');
    const insText = (v) => more('🛡️', g.insurance.phoneText(v)) + more('🔖', g.plates.phoneText(v));
    const row = (attrs, icon, title, sub, right = '') => `<button class="ph-row" ${attrs}><span class="ph-ri">${icon}</span><span class="ph-rt"><b>${esc(title)}</b>${sub ? `<small>${sub}</small>` : ''}</span>${right ? `<em>${right}</em>` : '<em>›</em>'}</button>`;
    let screen = '';
    if (this.phoneScreen === 'home') {
      const badge = { levels: this.game.pendingRewards().length > 0, garage: false, market: g.market.unread() > 0, post: g.fines.known().length > 0 };
      screen = `<div class="ph-clock">${g.clockText()}<small>${esc(g.currentPlaceName())}</small></div>
        <div class="ph-apps">${PHONE_APPS.map(([id, ic, label, color]) => `<button data-tb="app" data-s="${id}" class="${badge[id] ? 'badge' : ''}"><span style="background:${color}">${ic}</span>${esc(label)}</button>`).join('')}</div>`;
    } else if (this.phoneScreen === 'levels') {
      const lvl = st.auraLevel;
      const upTo = Math.min(MAX_AURA_LEVEL, Math.max(lvl + 5, 10));
      const rows = [];
      for (let l = 1; l <= upTo; l++) {
        const r = rewardFor(l);
        const claimed = st.rewardsClaimed.includes(l);
        const status = claimed
          ? '<em class="lv-done">✓ Riscattata</em>'
          : l <= lvl ? `<span class="chip lv-claim" data-tb="claim" data-l="${l}">Riscatta</span>` : '<em class="lv-lock">🔒</em>';
        const saint = saintForLevel(l);
        rows.push(`<div class="lv-row ${l <= lvl ? 'on' : ''}"><b>${l}</b><span>${esc(r.label)}${saint ? `<button class="lv-saint" data-tb="saint" data-l="${l}">✝ ${esc(saint.name)}</button>` : ''}</span>${status}</div>`);
      }
      if (upTo < MAX_AURA_LEVEL) {
        const r = rewardFor(MAX_AURA_LEVEL);
        rows.push(`<div class="lv-row final"><b>${MAX_AURA_LEVEL}</b><span>${esc(r.label)}</span><em class="lv-lock">🔒</em></div>`);
      }
      screen = `<div class="ph-note lv-head"><b>Livello Aura ${lvl} / ${MAX_AURA_LEVEL}</b><small>${esc(levelTitle(lvl))} · barra ${Math.round(st.aura)}%</small>
        <div class="aura-bar"><i style="width:${Math.round(st.aura)}%"></i></div></div>
        <div class="lv-list">${rows.join('')}</div><p class="lv-msg" id="lv-msg">${esc(this.levelMsg || '')}</p>`;
    } else if (this.phoneScreen === 'contacts') {
      screen = groups.map(([title, list]) => section(title, `<div class="ph-list">${list.map(([id, ic, name, sub]) => row(`data-tb="call" data-id="${id}"`, ic, name, esc(sub), '📞')).join('')}</div>`)).join('');
    } else if (this.phoneScreen === 'trains') {
      // Stazione: biglietto, partenze, noleggi e veicoli lasciati in altre città (journey.js)
      screen = g.railway ? g.railway.phoneHtml() : '<p class="ph-empty">Nessuna stazione in questa città.</p>';
    } else if (this.phoneScreen === 'flights') {
      // Aeroporto: biglietto o carta d'imbarco, partenze, oggetti in custodia (flights.js)
      screen = g.flights ? g.flights.phoneHtml() : '';
    } else if (this.phoneScreen === 'garage' && g.abroad) {
      // In viaggio: il garage è nella città natale; qui solo i veicoli comprati o noleggiati sul posto
      const icon = kindIcon;
      const f = g.mapPosition();
      const here = g.ownedVehicles();
      const away = g.vehicles.elsewhere();
      screen = `<div class="ph-card"><b>Garage di casa · ${esc(g.homeCity.city)}</b><small>Sei in viaggio a ${esc(g.city.city)}: i veicoli restano dove li hai lasciati.</small></div>
        ${section('In questa città', `<div class="ph-list">${here.map((v) => row('data-tb="noop"', v.rental ? '🔑' : icon(v.kind), v.name, `${v.rental ? 'noleggio · ' : ''}a ${Math.round(Math.hypot(v.x - f.x, v.z - f.z))} m · ${Math.round(v.health)}%${v.fuel !== null ? ` · ⛽ ${v.fuel}%` : ''}`, '📍')).join('') || '<p class="ph-empty">Nessun veicolo qui: noleggiane uno alla stazione.</p>'}</div>`)}
        ${section('In altre città', `<div class="ph-list">${away.map((v) => row('data-tb="noop"', v.inGarage ? '🏠' : icon((VEHICLE_MODELS[v.model] || {}).kind), v.name, `${v.inGarage ? 'nel garage di casa' : 'parcheggiato'} · ${getCity(v.city).city}`, '›')).join('') || '<p class="ph-empty">Nessuno.</p>'}</div>`)}
        <button class="ph-btn" data-tb="app" data-s="trains">Treni e autonoleggio</button>`;
    } else if (this.phoneScreen === 'garage') {
      const owned = g.ownedVehicles();
      const garaged = owned.filter((v) => v.inGarage);
      const outside = owned.filter((v) => !v.inGarage);
      const icon = kindIcon;
      const f = g.mapPosition();
      screen = `<div class="ph-card"><b>Garage di casa</b><small>Box occupati ${garaged.length}/${g.garage.capacity} · G sulla mappa</small></div>
        ${section('Nel garage', `<div class="ph-list">${garaged.map((v) => row('data-tb="noop"', icon(v.kind), v.name, `Condizioni ${Math.round(v.health)}%${v.fuel !== null ? ` · ⛽ ${v.fuel}%` : ''}${insText(v)}`, '🅿️')).join('') || '<p class="ph-empty">Nessun veicolo nei box.</p>'}</div>`)}
        ${section('In città', `<div class="ph-list">${outside.map((v) => row('data-tb="noop"', icon(v.kind), v.name, `a ${Math.round(Math.hypot(v.x - f.x, v.z - f.z))} m · ${Math.round(v.health)}%${v.fuel !== null ? ` · ⛽ ${v.fuel}%` : ''}${insText(v)}`, '📍')).join('') || '<p class="ph-empty">Nessun veicolo parcheggiato fuori.</p>'}</div>`)}
        <p class="ph-tip">I veicoli si comprano nei concessionari della città (auto, moto e Vespe, bici e monopattini): la reception controlla carta d'identità e patente.</p>
        <button class="ph-btn" data-tb="call" data-id="tow">🚛 Chiama il carro attrezzi</button>`;
    } else if (MARKET_SCREENS.has(this.phoneScreen)) {
      // PassaMano: annunci e chat dell'usato (marketphone.js)
      screen = g.market.phone.html(this.phoneScreen);
    } else if (this.phoneScreen === 'license') {
      // Documenti: carta d'identità, patenti conseguite, esami prenotati in Motorizzazione (dmv.js)
      screen = licensePhoneHtml(g);
    } else if (this.phoneScreen === 'post') {
      // Poste Italiane: multe da pagare con le scadenze, orari dell'ufficio, autovelox (fines.js)
      screen = g.fines.phoneHtml();
    } else if (this.phoneScreen === 'tow') {
      // Soccorso stradale: dialogo con l'operatore e stato del carro attrezzi (towtruck.js)
      screen = g.tow ? g.tow.phoneHtml() : '';
    } else if (this.phoneScreen === 'notes') {
      screen = `<div class="ph-card"><b>Note</b>
        <p>${st.bank.pin ? `PIN carta: <b>${st.bank.pin}</b>` : 'Apri un conto in banca per ricevere la carta.'}</p>
        <p>Casa: ${esc(g.homeDistrictName())} · Garage accanto alla porta di casa.</p>
        <p>Comandi: E interagisci · F veicolo · Q/E marce (cambio manuale) · Z/C frecce, X quattro frecce · TAB inventario · ESC mappa.</p></div>`;
    } else if (this.phoneScreen === 'memories') {
      screen = `<div class="ph-card"><b>Ricordi</b><p>Mamma e papà ti guardano da lassù. Al Livello Aura ${PARADISE_LEVEL} potrai incontrare Gesù e rivivere i ricordi d'infanzia in Paradiso, dalla chiesa.</p><p>Livello attuale: ${st.auraLevel} · Aura ${Math.round(st.aura)}%</p></div>`;
    } else if (this.phoneScreen === 'aura') {
      const since = g.day - st.lastChurchDay;
      screen = `<div class="ph-card"><b>Aura ${Math.round(st.aura)}% · Liv. ${st.auraLevel}</b><div class="aura-bar"><i style="width:${Math.round(st.aura)}%"></i></div><p>${esc(st.auraTitle())}</p>
        <p>Ultima volta in chiesa: ${since === 0 ? 'oggi' : `${since} giorni fa`}${since >= 5 ? ' — torna presto o perderai Aura!' : ''}</p></div>
        ${section('Ultime azioni', `<ul class="ph-log">${st.auraLog.slice(0, 6).map((l) => `<li class="${l.delta >= 0 ? 'plus' : 'minus'}"><b>${l.delta >= 0 ? '+' : ''}${l.delta}</b> ${esc(l.reason)}</li>`).join('') || '<li class="ph-empty">Nessuna azione rilevante finora.</li>'}</ul>`)}`;
    } else if (this.phoneScreen === 'mood') {
      const h = Math.round(st.happiness);
      screen = `<div class="ph-card"><b>${st.happinessIcon()} Felicità ${h}%</b><div class="aura-bar happy"><i style="width:${h}%"></i></div><p>${esc(st.happinessTitle())}</p>
        <p class="ph-tip">Sale con cibo buono, pasti al ristorante, sonno, Messa, opere di bene, acquisti e tuning. Scende con incidenti, ferite, arresti e svenimenti.</p></div>
        ${section('Ultimi momenti', `<ul class="ph-log">${st.happyLog.slice(0, 6).map((l) => `<li class="${l.delta >= 0 ? 'plus' : 'minus'}"><b>${l.delta >= 0 ? '+' : ''}${l.delta}</b> ${esc(l.reason)}</li>`).join('') || '<li class="ph-empty">Niente di particolare.</li>'}</ul>`)}`;
    } else if (this.phoneScreen === 'wallet') {
      screen = `<div class="ph-card wallet"><small>Contanti</small><b>${formatMoney(st.cash)}</b></div>
        <div class="ph-card wallet"><small>Conto corrente</small><b>${st.bank.account ? formatMoney(st.bank.balance) : '—'}</b>${st.bank.account ? '' : '<p>Nessun conto: aprilo in banca per avere la carta.</p>'}</div>
        ${section('Patrimonio', `<div class="ph-list">${row('data-tb="noop"', '🏠', 'Case di proprietà', '', String(st.houses.length))}${row('data-tb="app" data-s="garage"', '🚗', 'Veicoli', '', String(g.ownedVehicles().length))}</div>`)}`;
    } else if (this.phoneScreen === 'taxi') {
      // Taxi giallo: arriva sulla strada davanti a te; sali dietro con F e scegli la destinazione a bordo
      const t = g.taxi;
      const status = { idle: 'Nessun taxi in arrivo.', arriving: 'Il taxi giallo sta arrivando…', waiting: 'Il taxi ti aspetta: sali dietro con F.', boarded: 'Sei a bordo.', riding: `In viaggio · tassametro ${formatMoney(t.fareFor(t.meter))}`, leaving: 'Il taxi sta ripartendo.' }[t.state] || '';
      screen = `<div class="ph-card"><b>🚕 Radio Taxi</b><small>${esc(status)}</small>
          <p class="ph-tip">Corsa da ${formatMoney(TAXI_FARE.base)} a ${formatMoney(TAXI_FARE.max)} in base alla strada percorsa. Durante il viaggio: E salta il viaggio, F scendi.</p></div>
        <button class="ph-btn" data-tb="calltaxi" ${t.state === 'idle' ? '' : 'disabled'}>Chiama un taxi giallo</button>`;
    } else if (this.phoneScreen === 'saint') {
      // Scheda del Santo del livello: immagine dal web (Wikipedia) con ritratto di ripiego sempre disponibile
      const l = this.saintLevel || 1;
      const s = saintForLevel(l);
      const reached = st.auraLevel >= l;
      const fallback = saintFallbackImage(s, l);
      screen = `<div class="saint-card">
          <div class="saint-img"><img id="saint-img" alt="" src="${fallback}" data-l="${l}"></div>
          <div class="saint-level">Livello ${l}${reached ? ' · raggiunto' : ' · da raggiungere'}</div>
          <b class="saint-name">${esc(s.name)}</b>
          <small class="saint-feast">Festa: ${esc(s.feast)} · ${esc(s.patron)}</small>
          <p class="saint-bio">${esc(s.bio)}</p>
          <p class="saint-peace">«${esc(s.peace)}»</p>
          <div class="saint-listen"><button class="ph-btn" data-tb="saintread" data-l="${l}">🔊 Ascolta la sua storia</button></div>
          <div class="saint-nav"><button data-tb="saint" data-l="${Math.max(1, l - 1)}" ${l <= 1 ? 'disabled' : ''}>‹ Precedente</button><button data-tb="saint" data-l="${Math.min(99, l + 1)}" ${l >= 99 ? 'disabled' : ''}>Successivo ›</button></div>
        </div>`;
    } else if (this.phoneScreen === 'call') {
      screen = `<div class="ph-call"><div class="ph-avatar">${this.callIcon}</div><b>${esc(this.callName)}</b><p>${this.callText}</p><button class="ph-btn end" data-tb="hangup">Riaggancia</button></div>`;
    }
    const hadFocus = searchHasFocus(this.phoneRoot);
    const mk = MARKET_SCREENS.has(this.phoneScreen);
    const key = `${this.phoneScreen}:${this.phoneScreen === 'mkchat' ? g.market.phone.chatId : ''}`, was = keepPhone(this.phoneRoot);
    const title = this.phoneScreen === 'home' ? '' : `<div class="ph-head"><button data-tb="back" aria-label="Indietro">‹</button><span>${mk ? g.market.phone.title(this.phoneScreen) : esc(PHONE_TITLES[this.phoneScreen] || '')}</span><button data-tb="home" aria-label="Home">⌂</button></div>`;
    this.phoneRoot.innerHTML = `<div class="phone small ${mk ? 'mk' : ''}">
      <div class="ph-status"><span>${g.clockText()}</span><span>📶 5G 🔋</span></div>
      ${title}
      <div class="ph-screen ${this.phoneScreen === 'home' ? 'home' : ''}">${screen}</div>
      <div class="ph-nav"><button data-tb="back" title="Indietro (Backspace)">‹</button><button data-tb="home" title="Home">◯</button><button data-tb="phoneclose" title="Riponi il telefono">✕</button></div>
    </div>`;
    if (this.phoneScreen !== 'home') attachListSearch(this.phoneRoot.querySelector('.ph-screen'), { key: `ph:${this.phoneScreen}`, min: 5, focus: hadFocus });
    restorePhone(this.phoneRoot, was, key === this.phoneKey);
    this.phoneKey = key;
    // Immagine del Santo: si carica dal web e sostituisce il ritratto di ripiego solo se arriva davvero
    if (this.phoneScreen === 'saint') {
      const l = this.saintLevel || 1;
      fetchSaintImage(saintForLevel(l)).then((src) => {
        const img = this.phoneRoot.querySelector('#saint-img');
        if (!src || !img || Number(img.dataset.l) !== l) return;
        const probe = new Image();
        probe.referrerPolicy = 'no-referrer';
        probe.onload = () => { if (img.isConnected) img.src = src; };
        probe.src = src;
      });
    }
  }

  /** Orologio del telefono aperto: cammina con l'ora di gioco senza ridisegnare la schermata. */
  tickPhone() {
    const t = this.game.clockText();
    if (!this.phoneOpen || t === this.phoneTime) return;
    this.phoneTime = t;
    const bar = this.phoneRoot.querySelector('.ph-status span'), big = this.phoneRoot.querySelector('.ph-clock');
    if (bar) bar.textContent = t;
    if (big && big.firstChild) big.firstChild.nodeValue = t;
  }

  /** Mostra una "chiamata" sul telefono (lo apre se era in tasca). */
  call(icon, name, text) {
    if (!this.phoneOpen) this.openPhone();
    this.callIcon = icon;
    this.callName = name;
    this.callText = text;
    this.phoneGo('call');
    audio.phoneRing();
    setTimeout(() => audio.voice(Math.random() < 0.5, 10), 1200);
  }

  onAction(a, d) {
    const g = this.game;
    const st = g.state;
    const msg = (t) => { const el = $('inv-msg'); if (el) el.textContent = t; };
    switch (a) {
      case 'cat': this.cat = d.cat; this.selected = null; this.render(); break;
      case 'sel': this.selected = d.id; this.render(); break;
      case 'use': {
        const meal = g.meal.active, act = g.action;
        const r = g.useItem(d.id);
        // Mangiando, bevendo o fumando l'inventario si chiude: il gesto del personaggio si vede tutto
        if (g.meal.active && g.meal.active !== meal) { g.closeTabMenu(); break; }
        if (g.action && g.action !== act) { g.closeTabMenu(); if (r) g.toast(r, 3200); break; }
        this.render();
        msg(r);
        break;
      }
      case 'equip':
        st.equipped = st.equipped === d.id ? null : d.id;
        g.player.updateHeld(st.equipped);
        this.render();
        break;
      case 'luggage': {
        const spot = g.luggageSpot();
        if (spot) g.toggleLuggage(spot);
        this.selected = null;
        this.render();
        break;
      }
      case 'helmet':
        st.helmet = st.helmet === d.id ? null : d.id;
        this.render();
        msg(st.helmet ? `${itemInfo(d.id).name}: lo indosserai ogni volta che sali in sella.` : 'Niente casco: attento alle cadute!');
        break;
      case 'fine':
        this.close();
        g.fines.open();
        break;
      case 'fineread': this.closePhone(); g.fines.openId(+d.id); break;
      case 'finego': g.fines.route(); this.closePhone(); break;
      case 'opencase': {
        const why = g.storage.whyNot();
        if (why) msg(why); else g.storage.open({ kind: 'case', at: 'hand' });
        break;
      }
      case 'wallet': {
        const why = g.wallet.whyNot();
        if (why) msg(why); else g.wallet.open();
        break;
      }
      case 'give': {
        const npc = g.nearestNpcForGift();
        const amount = Number(d.a);
        if (npc && st.pay(amount)) {
          g.onDonate(npc, { kind: 'money', amount });
          audio.cash();
          this.render();
          msg(`Hai dato ${formatMoney(amount)} a ${npc.name}.`);
        }
        break;
      }
      case 'donatemore': {
        const npc = g.nearestNpcForGift();
        g.closeTabMenu();
        if (npc) g.dialogs.donate(npc);
        break;
      }
      case 'phone':
        if (this.phoneOpen) this.closePhone();
        else if (g.meal.active) msg('Hai le mani occupate: finisci prima di mangiare.');
        else this.openPhone();
        break;
      case 'phoneclose': this.closePhone(); break;
      case 'home': this.phoneGo('home', true); break;
      case 'back': this.phoneBack(); break;
      case 'hangup': this.phoneBack(); break;
      case 'app':
        if (d.s === 'map') { g.closeTabMenu(); g.openMap(); }
        else this.phoneGo(d.s);
        break;
      case 'saint':
        this.saintLevel = Number(d.l);
        if (this.phoneScreen === 'saint') this.renderPhone(); else this.phoneGo('saint');
        break;
      case 'saintread': {
        // Agiografia letta con voce femminile (testo a schermo riga per riga anche senza sintesi vocale)
        const s = saintForLevel(Number(d.l));
        if (!s || g.prayers.active) break;
        const lines = s.bio.split(/(?<=[.!?])\s+/).filter(Boolean);
        g.prayers.recite([{ title: s.name, voice: 'f', quiet: true, lines: [...lines, `«${s.peace}»`] }], { heading: `Livello ${d.l} · ${s.feast}` });
        break;
      }
      case 'claim':
        this.levelMsg = g.claimReward(Number(d.l));
        if (this.isOpen) { this.render(); this.renderPhone(); }
        break;
      case 'call': g.phoneCall(d.id, this); break;
      case 'calltaxi': g.taxi.call(); this.renderPhone(); break;
      case 'tow': if (g.tow) g.tow.phoneAction(d, this); this.renderPhone(); break;
      case 'market': g.market.phone.action(d, this); break;
      default: break;
    }
  }
}
