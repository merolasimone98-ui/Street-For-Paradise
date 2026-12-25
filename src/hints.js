// Suggerimenti dei comandi «solo dove e quando servono»: nessun elenco fisso di tasti sullo schermo.
// Quando inizia una situazione nuova (prima passeggiata, salita su un'auto, una moto, una bici o un monopattino, cambio
// manuale, pistola in mano, stelle della polizia, navigatore acceso, stanza multiplayer) il riquadro #hud-hint sotto
// l'Aura mostra per qualche secondo solo i comandi di quel momento: tasti della tastiera o pulsanti touch, secondo il
// comando in uso. Ogni suggerimento compare una volta per partita e al massimo `times` volte per dispositivo
// (localStorage `sfp_hints_v1`); si spengono in Impostazioni › «Suggerimenti dei comandi». L'elenco completo dei comandi
// resta nella vista Pausa del menu ESC (`controlsHtml`).
import { $ } from './ui.js';
import { loadSettings } from './settings.js';
import { multiplayer } from './multiplayer.js';

const KEY = 'sfp_hints_v1';
const GAP = 1.4; // pausa tra due suggerimenti in coda (s)
const FADE_MS = 350;
const MOVE_AFTER = 2; // primo suggerimento dopo 2 s di gioco libero a piedi
const MENUS_AFTER = 40; // poi, dopo 40 s, inventario e mappa

const kbd = (...keys) => keys.map((k) => `<kbd>${k}</kbd>`).join('');
const btn = (...labels) => labels.map((l) => `<span class="hh-btn">${l}</span>`).join('');
/** Una riga di coppie [tasti, testo]: ogni testo sta in un elemento suo (il dizionario lo traduce da solo). */
const row = (...pairs) => `<div class="hh-row">${pairs.map(([keys, text]) => `<span class="hh-pair">${keys}<span class="hh-t">${text}</span></span>`).join('')}</div>`;
const note = (text) => `<div class="hh-note">${text}</div>`;

// Sgommata: gas e freno insieme
const BURN = [`${kbd('W')}+${kbd('S')}`, 'Sgommata'];
const BURN_TOUCH = [`${btn('GAS')}+${btn('FRENO')}`, 'Sgommata'];

const onFoot = (g) => !g.driving;
const riding = (test) => (g) => !!g.driving && test(g.driving);
const isKick = (v) => v.kind === 'kick';
const isBike = (v) => v.kind === 'bike';
const isMoto = (v) => !!v.motorTwoWheel;
const isQuad = (v) => v.kind === 'quad';
const isCar = (v) => !v.spec.ride;

/**
 * Suggerimenti: `when(g)` = ancora attuale (altrimenti si salta o si chiude), `kb(g)`/`touch(g)` = contenuto,
 * `times` = volte per dispositivo, `dur` = secondi a schermo.
 */
const HINTS = {
  move: {
    times: 3, dur: 9, when: onFoot,
    kb: () => row([kbd('W', 'A', 'S', 'D'), 'Muoviti'], [kbd('SHIFT'), 'Corri'], [kbd('SPAZIO'), 'Salta'])
      + row([kbd('MOUSE'), 'Telecamera'], [kbd('ROTELLA'), 'Zoom e prima persona']),
    touch: () => row([btn('◉'), 'Joystick: muoviti, a fondo corri'])
      + row([btn('☝'), 'Trascina a destra: telecamera']),
  },
  menus: {
    times: 3, dur: 8, when: onFoot,
    kb: () => row([kbd('TAB'), 'Inventario e telefono'], [kbd('C'), 'Scheda'])
      + row([kbd('ESC'), 'Mappa, navigatore e menu']),
    touch: () => row([btn('🎒'), 'Inventario e telefono'])
      + row([btn('⏸'), 'Mappa, navigatore e menu']),
  },
  car: {
    times: 3, dur: 9, when: riding(isCar),
    // Le monoposto da gara non hanno il freno a mano su SHIFT (resta SPAZIO) e non derapano
    kb: (g) => row([kbd('W'), 'Accelera'], [kbd('S'), 'Frena e retromarcia'], [kbd('A', 'D'), 'Sterza'])
      + row([kbd(g.driving && g.driving.race ? 'SPAZIO' : 'SHIFT SX'), 'Freno a mano'], ...(g.driving && g.driving.race ? [] : [BURN]), [kbd('H'), 'Clacson'])
      + row([kbd('T'), 'Fari'], [kbd('V'), 'Prima persona'], [kbd('R'), 'Radio'], [kbd('Z', 'C'), 'Frecce'], [kbd('F'), 'Scendi'])
      + (g.driving && g.driving.race ? '' : note('Freno a mano in curva: il retrotreno scivola, controsterza per tenere la derapata.')),
    touch: (g) => row([btn('GAS', 'FRENO'), 'Pedali'], [btn('◀', '▶'), 'Sterzo'])
      + (g.driving && g.driving.race ? row([btn('📯'), 'Clacson'], [btn('💡'), 'Fari'], [btn('👁'), 'Prima persona'])
        : row([btn('FRENO A MANO'), 'Derapata'], BURN_TOUCH) + row([btn('📯'), 'Clacson'], [btn('💡'), 'Fari'], [btn('👁'), 'Prima persona'])),
  },
  glove: { // hai con te il certificato dell'auto che stai guidando: si ripone nel cruscotto
    times: 3, dur: 9, when: (g) => { const v = g.driving, p = v && !v.spec.ride && g.insurance.policy(v.uid); return !!p && p.where === 'bag' && Math.abs(v.speed) < 2; },
    kb: () => row([kbd('O'), 'Riponi il certificato nel cruscotto']),
    touch: () => row([btn('🗂️'), 'Riponi il certificato nel cruscotto']),
  },
  quad: {
    times: 2, dur: 9, when: riding(isQuad),
    kb: () => row([kbd('W'), 'Accelera'], [kbd('S'), 'Frena e retromarcia'], [kbd('A', 'D'), 'Sterza'])
      + row([kbd('SHIFT SX'), 'Freno a mano'], BURN, [kbd('H'), 'Clacson'])
      + row([kbd('T'), 'Fari'], [kbd('V'), 'Prima persona'], [kbd('Z', 'C'), 'Frecce'], [kbd('F'), 'Scendi']),
    touch: () => row([btn('GAS', 'FRENO'), 'Pedali'], [btn('◀', '▶'), 'Sterzo'])
      + row([btn('FRENO A MANO'), 'Derapata'], BURN_TOUCH) + row([btn('📯'), 'Clacson'], [btn('💡'), 'Fari'], [btn('👁'), 'Prima persona']),
  },
  moto: {
    times: 3, dur: 10, when: riding(isMoto),
    kb: () => row([kbd('SHIFT'), 'Impennata'], [`${kbd('CTRL')}+${kbd('S')}`, 'Stoppie'], BURN)
      + row([kbd('T'), 'Fari'], [kbd('V'), 'Prima persona'], [kbd('H'), 'Clacson'], [kbd('Z', 'C'), 'Frecce'], [kbd('F'), 'Scendi'])
      + note("Dosa l'equilibrio: oltre il limite cadi. Il casco dimezza i danni."),
    touch: () => row([btn('IMPENNA'), 'Impennata'], [btn('STOPPIE'), 'Stoppie'], BURN_TOUCH)
      + row([btn('💡'), 'Fari'], [btn('👁'), 'Prima persona'])
      + note("Dosa l'equilibrio: oltre il limite cadi."),
  },
  bike: {
    times: 2, dur: 9, when: riding(isBike),
    kb: () => row([kbd('W'), 'Pedala'], [kbd('S'), 'Frena'], [kbd('SHIFT'), 'Impenna'])
      + row([kbd('T'), 'Fari'], [kbd('V'), 'Prima persona'], [kbd('Z', 'C'), 'Segnala la svolta con il braccio'], [kbd('F'), 'Scendi']),
    touch: () => row([btn('GAS'), 'Pedala'], [btn('IMPENNA'), 'Impenna'], [btn('👁'), 'Prima persona'])
      + row([btn('⬅', '➡'), 'Segnala la svolta con il braccio']),
  },
  kick: {
    times: 2, dur: 9, when: riding(isKick),
    kb: (g) => row([kbd('W'), g.driving && g.driving.def.electric ? 'Accelera' : 'Spingi con il piede (tieni premuto)'], [kbd('S'), 'Frena'])
      + row([kbd('T'), 'Fari'], [kbd('V'), 'Prima persona'], [kbd('Z', 'C'), 'Segnala la svolta con il braccio'], [kbd('F'), 'Scendi']),
    touch: (g) => row([btn('GAS'), g.driving && g.driving.def.electric ? 'Accelera' : 'Spingi con il piede (tieni premuto)'])
      + row([btn('⬅', '➡'), 'Segnala la svolta con il braccio']),
  },
  manual: {
    times: 3, dur: 7, when: riding((v) => !!v.manual),
    kb: () => row([kbd('E'), 'Marcia su'], [kbd('Q'), 'Marcia giù']) + note('Cambio manuale: si sceglie nelle Impostazioni.'),
    touch: () => row([btn('M+'), 'Marcia su'], [btn('M−'), 'Marcia giù']),
  },
  pistol: {
    times: 3, dur: 8, when: (g) => !g.driving && g.player.heldKind === 'pistol',
    kb: () => row([kbd('TASTO DESTRO'), 'Mira'], [kbd('TASTO SINISTRO'), 'Spara'])
      + note('Sparare è un reato: se qualcuno ti vede, chiama la polizia.'),
    touch: () => row([btn('MIRA'), 'Mira (di nuovo per smettere)'], [btn('SPARA'), 'Spara'])
      + note('Sparare è un reato: se qualcuno ti vede, chiama la polizia.'),
  },
  wanted: {
    times: 2, dur: 8, when: (g) => !!(g.police && g.police.stars > 0),
    kb: () => row([btn('★'), 'Sei ricercato: fuggi dalla vista della polizia finché le stelle si spengono']),
    touch: () => row([btn('★'), 'Sei ricercato: fuggi dalla vista della polizia finché le stelle si spengono']),
  },
  nav: {
    times: 2, dur: 7, when: (g) => !!(g.nav && g.nav.active),
    kb: () => row([btn('📍'), 'Segui le frecce rosa sulla strada e sulla minimappa'])
      + row([kbd('ESC'), 'Cambia o ferma la meta dalla mappa']),
    touch: () => row([btn('📍'), 'Segui le frecce rosa sulla strada'])
      + row([btn('⏸'), 'Cambia o ferma la meta dalla mappa']),
  },
  chat: {
    times: 3, dur: 7, when: () => !!multiplayer.inRoom,
    kb: () => row([kbd('T', 'Y', 'INVIO'), 'Chat con gli amici']),
    touch: () => row([btn('💬'), 'Chat con gli amici']),
  },
};

function loadCounts() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; }
}

export class HintService {
  constructor(game) {
    this.game = game;
    this.box = $('hud-hint');
    this.counts = loadCounts();
    this.seen = new Set(); // mostrati in questa partita
    this.queue = [];
    this.cur = null; // { id, t, dur, touch }
    this.gapT = 0;
    this.footT = 0;
    this.outTimer = null;
    this.last = { v: null, pistol: false, stars: 0, nav: false, room: false };
    this.disposed = false;
    if (this.box) { this.box.classList.add('hidden'); this.box.innerHTML = ''; }
  }

  get enabled() {
    return loadSettings().hints !== false;
  }

  /** Mette in coda un suggerimento (se non è già stato mostrato in questa partita o troppe volte su questo dispositivo). */
  want(id) {
    const h = HINTS[id];
    if (!h || this.seen.has(id) || (this.cur && this.cur.id === id) || this.queue.includes(id)) return;
    if ((this.counts[id] || 0) >= h.times) { this.seen.add(id); return; }
    this.queue.push(id);
  }

  /** Il riquadro può comparire: gioco libero, HUD visibile, nessuna finestra bloccante o scena. */
  canShow() {
    const g = this.game;
    if (g.disposed || g.transitioning || g.paradise || g.cameraOverride || g.blockingUis() > 0) return false;
    const hud = $('hud');
    if (!hud || hud.classList.contains('hidden') || hud.style.visibility === 'hidden') return false;
    // Avviso grande «Clicca per giocare» ancora aperto
    if (g.el && g.el.ctp && !g.el.ctp.classList.contains('hidden') && !g.el.ctp.classList.contains('soft')) return false;
    return true;
  }

  /** Controlla le situazioni nuove e mette in coda i suggerimenti giusti. */
  watch(dt, free) {
    const g = this.game;
    const L = this.last;
    if (free && !g.driving && g.input.enabled) this.footT += dt;
    if (this.footT >= MOVE_AFTER) this.want('move');
    if (this.footT >= MENUS_AFTER) this.want('menus');

    const v = g.driving || null;
    if (v !== L.v) {
      L.v = v;
      if (v && v.owner !== 'race') {
        if (isKick(v)) this.want('kick');
        else if (isBike(v)) this.want('bike');
        else if (isMoto(v)) this.want('moto');
        else if (isQuad(v)) this.want('quad');
        else if (isCar(v)) this.want('car');
        if (v.manual) this.want('manual');
      }
    }
    const pistol = !v && g.player.heldKind === 'pistol';
    if (pistol && !L.pistol) this.want('pistol');
    L.pistol = pistol;
    const stars = g.police ? g.police.stars : 0;
    if (stars > 0 && !L.stars) this.want('wanted');
    L.stars = stars;
    const nav = !!(g.nav && g.nav.active);
    if (nav && !L.nav) this.want('nav');
    L.nav = nav;
    if (HINTS.glove.when(g)) this.want('glove');
    const room = !!multiplayer.inRoom;
    if (room && !L.room) this.want('chat');
    L.room = room;
  }

  update(dt) {
    if (this.disposed || !this.box) return;
    const free = this.canShow();
    this.watch(dt, free);
    if (!this.enabled) {
      this.queue.length = 0;
      if (this.cur) this.end(true);
      return;
    }
    const g = this.game;
    const touch = !!(g.touch && g.touch.active);
    if (this.cur) {
      const h = HINTS[this.cur.id];
      if (!h.when(g)) { this.end(); return; }
      if (!free) { this.box.classList.add('hidden'); return; } // in pausa finché non torni a giocare
      if (this.box.classList.contains('hidden') || this.cur.touch !== touch) this.render(touch);
      // Sul telefono in orizzontale un avviso (#toast) può finire sopra il riquadro: il suggerimento si nasconde e il
      // suo tempo si ferma finché l'avviso non sparisce (si misura anche nascosto: visibility, non display)
      const covered = this.underToast();
      this.box.classList.toggle('under-toast', covered);
      if (covered) return;
      this.cur.t += dt;
      if (this.cur.t >= this.cur.dur) this.end();
      return;
    }
    if (this.gapT > 0) { this.gapT -= dt; return; }
    if (!free || !this.queue.length) return;
    // Il primo suggerimento ancora attuale (quelli superati si scartano)
    while (this.queue.length) {
      const id = this.queue.shift();
      if (!HINTS[id].when(g)) continue;
      this.start(id, touch);
      break;
    }
  }

  start(id, touch) {
    this.seen.add(id);
    this.counts[id] = (this.counts[id] || 0) + 1;
    try { localStorage.setItem(KEY, JSON.stringify(this.counts)); } catch (e) { /* storage non disponibile */ }
    this.cur = { id, t: 0, dur: HINTS[id].dur, touch };
    this.render(touch);
  }

  /** Un avviso visibile (#toast) copre il riquadro del suggerimento? */
  underToast() {
    const t = this.toastEl || (this.toastEl = $('toast'));
    if (!t || !t.classList.contains('show')) return false;
    const a = t.getBoundingClientRect();
    const b = this.box.getBoundingClientRect();
    return a.width > 0 && b.width > 0 && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  }

  render(touch) {
    const h = HINTS[this.cur.id];
    this.cur.touch = touch;
    clearTimeout(this.outTimer);
    this.box.innerHTML = (touch ? h.touch : h.kb)(this.game);
    this.box.dataset.hint = this.cur.id;
    this.box.classList.remove('hidden', 'out', 'under-toast');
  }

  /** Chiude il suggerimento in corso con una breve dissolvenza (subito con `now`). */
  end(now = false) {
    this.cur = null;
    this.gapT = GAP;
    clearTimeout(this.outTimer);
    this.box.classList.remove('under-toast');
    if (now) { this.box.classList.add('hidden'); return; }
    this.box.classList.add('out');
    this.outTimer = setTimeout(() => { if (!this.cur && this.box) this.box.classList.add('hidden'); }, FADE_MS);
  }

  dispose() {
    this.disposed = true;
    clearTimeout(this.outTimer);
    this.queue.length = 0;
    this.cur = null;
    if (this.box) { this.box.classList.add('hidden'); this.box.classList.remove('out'); this.box.innerHTML = ''; }
  }
}

/* ---------- Elenco completo dei comandi (vista Pausa del menu ESC) ---------- */
const CONTROLS_KB = [
  ['A piedi', [
    [kbd('W', 'A', 'S', 'D'), 'Muoviti'], [kbd('SHIFT'), 'Corri'], [kbd('SPAZIO'), 'Salta'], [kbd('MOUSE'), 'Telecamera'],
    [kbd('ROTELLA'), 'Zoom e prima persona'], [kbd('E'), 'Interagisci'], [kbd('F'), 'Sali / scendi dal veicolo'],
    [kbd('TASTO DESTRO'), 'Mira'], [kbd('TASTO SINISTRO'), 'Spara'],
  ]],
  ['Alla guida', [
    [kbd('W'), 'Accelera'], [kbd('S'), 'Frena e retromarcia'], [kbd('A', 'D'), 'Sterza'],
    [kbd('SHIFT SX', 'SPAZIO'), 'Freno a mano (auto e quad: derapata)'],
    [kbd('E', 'Q'), 'Marcia su / giù (cambio manuale)'], [kbd('SHIFT'), 'Impennata'], [`${kbd('CTRL')}+${kbd('S')}`, 'Stoppie'],
    [`${kbd('W')}+${kbd('S')}`, 'Sgommata, poi riparti più svelto (auto, moto, scooter, quad)'],
    [kbd('H'), 'Clacson'], [kbd('T'), 'Fari: spenti, anabbaglianti, abbaglianti'], [kbd('V'), 'Prima persona'], [kbd('R'), 'Radio'], [kbd('Z', 'C'), 'Frecce'], [kbd('X'), 'Quattro frecce'],
    [kbd('O'), 'Cruscotto: certificato di assicurazione (in auto)'],
    [kbd('E', 'N'), 'Al controllo: porgi il documento / non ce l\'hai'],
  ]],
  ['Menu', [
    [kbd('TAB'), 'Inventario e telefono'], [kbd('ESC'), 'Mappa, navigatore e menu'], [kbd('C'), 'Scheda'],
    [kbd('T', 'Y', 'INVIO'), 'Chat con gli amici'], [kbd('SPAZIO'), 'Fotocamera del telefono: scatta'], [kbd('ROTELLA'), 'Fotocamera del telefono: zoom'],
  ]],
];
const CONTROLS_TOUCH = [
  ['A piedi', [
    [btn('◉'), 'Joystick: muoviti, a fondo corri'], [btn('☝'), 'Trascina a destra: telecamera'],
    [btn('SALTA'), 'Salta'], [btn('E'), 'Interagisci'], [btn('F'), 'Sali / scendi dal veicolo'],
    [btn('MIRA'), 'Mira (di nuovo per smettere)'], [btn('SPARA'), 'Spara'],
  ]],
  ['Alla guida', [
    [btn('GAS', 'FRENO'), 'Pedali'], [btn('◀', '▶'), 'Sterzo'], [btn('M+', 'M−'), 'Marcia su / giù (cambio manuale)'],
    [btn('FRENO A MANO'), 'Freno a mano: derapata (auto e quad)'],
    [btn('IMPENNA'), 'Impennata'], [btn('STOPPIE'), 'Stoppie'], [btn('📯'), 'Clacson'],
    [`${btn('GAS')}+${btn('FRENO')}`, 'Sgommata, poi riparti più svelto (auto, moto, scooter, quad)'],
    [btn('💡'), 'Fari: spenti, anabbaglianti, abbaglianti'], [btn('👁'), 'Prima persona'],
    [btn('⬅', '➡'), 'Frecce'], [btn('⚠'), 'Quattro frecce'],
    [btn('🗂️'), 'Cruscotto: certificato di assicurazione (in auto)'],
  ]],
  ['Menu', [
    [btn('🎒'), 'Inventario e telefono'], [btn('⏸'), 'Mappa, navigatore e menu'], [btn('💬'), 'Chat con gli amici'],
  ]],
];

/** Tutti i comandi, per la tastiera o per i comandi touch (sezione «Comandi» della pausa). */
export function controlsHtml(touch) {
  return (touch ? CONTROLS_TOUCH : CONTROLS_KB).map(([title, items]) => `<div class="ctl-group"><div class="ctl-title">${title}</div>
    ${items.map(([keys, text]) => `<div class="ctl-row"><span class="ctl-keys">${keys}</span><span class="ctl-t">${text}</span></div>`).join('')}</div>`).join('');
}
