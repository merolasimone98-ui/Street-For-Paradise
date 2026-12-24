// Entry point: renderer condiviso, macchina a stati (menu -> intro -> gioco) e game loop.
import * as THREE from 'three';
import { SpaceScene } from './space.js';
import { Menu } from './menu.js';
import { Intro } from './intro.js';
import { Game } from './game.js';
import { tweens } from './tween.js';
import { $, fadeTo, setFade, toast } from './ui.js';
import { audio } from './audio.js';
import { loadSettings, onSettingsChange, pixelRatioFor, MOBILE } from './settings.js';
import { GraphicsPipeline, FpsMeter, detectPreset, graphicsOf, PRESET_LABELS } from './graphics-quality.js';
import { models } from './models.js';
import { initI18n } from './i18n.js';
import { SaveSystem } from './save.js';
import { getCity, setAvoidNames } from './birthdata.js';
import { multiplayer } from './multiplayer.js';
import { mpPanel } from './mpui.js';
import { initPwa, installScreenClosed } from './pwa.js';
import { authScreen, saveKey, suspendSession, resumeSession, currentUser } from './auth.js';

window.__SFP_BOOTED = true;
// Lingua (IT/EN): traduzione automatica di tutta l'interfaccia, prima di mostrare qualsiasi schermata
initI18n();
// App installabile (PWA): Service Worker e pulsante «INSTALLA APP» del menu
initPwa();

// Errori asincroni non gestiti: li registriamo senza bloccare il gioco.
window.addEventListener('unhandledrejection', (e) => {
  console.error('[Street for Paradise] errore asincrono:', e.reason);
});

// Il gioco non deve mai restare con il mouse catturato fuori dal gameplay.
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement && app.state !== 'game') document.exitPointerLock();
});

function showBootError(message) {
  $('loading').style.display = 'none';
  $('boot-error-text').textContent = message;
  $('boot-error').classList.remove('hidden');
}

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('game-canvas'), antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  showBootError('WebGL non è disponibile su questo browser o dispositivo.');
  throw e;
}
renderer.localClippingEnabled = true; // morsi del cibo in mano: piani di taglio dei materiali (handfood.js)
// Preset «Automatico»: si sceglie dal dispositivo (GPU, memoria, mobile) prima di fissare la risoluzione
detectPreset(renderer);
renderer.setPixelRatio(pixelRatioFor(graphicsOf(loadSettings()).quality));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0; // il gioco la regola in base all'ora (DayCycle.exposure)
renderer.shadowMap.enabled = true;
// Smartphone e tablet: PCF semplice (un campionamento in meno per pixel); su PC ombre morbide
renderer.shadowMap.type = MOBILE ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
// Smartphone e tablet: interfaccia dedicata (testi per il touch, impostazioni solo da telefono, layout compatto)
document.documentElement.classList.toggle('mobile', MOBILE);
// Draw call contate per tutto il fotogramma (composer, passaggi delle finestre), azzerate a ogni giro del loop
renderer.info.autoReset = false;

/* ---------- Qualità grafica: post-processing unificato e misuratore FPS (graphics-quality.js) ---------- */
const pipeline = new GraphicsPipeline(renderer);
const fpsMeter = new FpsMeter($('fps-meter'));
function applyGraphics() {
  const s = loadSettings();
  const g = graphicsOf(s);
  pipeline.apply(g);
  fpsMeter.setVisible(s.showFps, PRESET_LABELS[g.preset] || '');
  // Risoluzione anche nel menu e nell'intro (la partita la regola di nuovo in applyAllSettings)
  const pr = pixelRatioFor(g.quality);
  if (Math.abs(renderer.getPixelRatio() - pr) > 0.01) {
    renderer.setPixelRatio(pr);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  }
}
applyGraphics();
onSettingsChange(applyGraphics);

const space = new SpaceScene(renderer);

/** Stati: 'loading' | 'auth' | 'menu' | 'intro' | 'transition' | 'game' */
const app = { state: 'loading', intro: null, game: null };

// Aggancio di debug (solo aprendo la pagina con #debug nell'URL)
if (location.hash === '#debug') { window.sfp = app; window.renderer = renderer; window.models = models; }

const menu = new Menu({
  onNewGame: (sex) => startNewGame(sex),
  onContinue: (save) => continueGame(save),
  onMultiplayer: () => openMultiplayerFromMenu(),
  onLogout: () => switchAccount(),
});

/**
 * «Cambia account / Esci» (o account appena eliminato): si esce dalla stanza multiplayer, il menu sparisce e torna
 * la schermata di accesso; il menu si riapre con il salvataggio del nuovo account.
 */
async function switchAccount() {
  if (app.state !== 'menu') return;
  app.state = 'auth';
  mpPanel.close(true);
  await menu.hide();
  // Si esce subito (come prima), ma «Indietro» rientra nello stesso account senza rifare l'accesso
  const before = suspendSession();
  const res = await authScreen.open('login', { back: before ? before.name : null });
  if (res && res.back) resumeSession(before);
  // Account diverso: la stanza multiplayer era dell'account di prima
  const now = currentUser();
  if (!before || !now || now.toLowerCase() !== before.name.toLowerCase()) {
    if (multiplayer.role || multiplayer.peer) multiplayer.leave('left');
  }
  app.state = 'menu';
  menu.show();
}

/** Pannello «Multiplayer · Stanza amici» dal menu principale (per entrare serve un personaggio salvato). */
function openMultiplayerFromMenu() {
  const save = SaveSystem.load();
  mpPanel.open({
    character: save ? save.character : null,
    canJoin: () => (SaveSystem.has() ? null : 'Per entrare in una stanza serve un personaggio salvato: inizia una nuova vita con NEW GAME.'),
  });
}

/**
 * Nomi dei personaggi già in uso: gli altri salvataggi di questo dispositivo (altri account) e gli amici della stanza
 * multiplayer. Il nuovo personaggio avrà un nome diverso, anche se nasce nella stessa città.
 */
function usedCharacterNames() {
  const out = [];
  const own = saveKey();
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith('sfp_save_') || key === own || key.endsWith('_legacy')) continue;
      try {
        const c = JSON.parse(localStorage.getItem(key)).character;
        if (c && c.name) out.push(`${c.name} ${c.surname || ''}`);
      } catch (e) { /* salvataggio illeggibile */ }
    }
  } catch (e) { /* storage non disponibile */ }
  if (multiplayer.inRoom) for (const rec of multiplayer.peers.values()) if (rec.cn) out.push(rec.cn);
  return out;
}

function startNewGame(sex) {
  setAvoidNames(usedCharacterNames());
  app.intro = new Intro({
    renderer,
    space,
    onComplete: (character) => enterGame({ character, save: null }),
  });
  app.state = 'intro';
  app.intro.start(sex);
}

async function continueGame(save) {
  app.state = 'transition';
  await fadeTo(1, 0.5, '#000');
  enterGame({ character: null, save });
}

/**
 * Da chiamare con lo schermo già coperto dal fade.
 * mp: ospite di una stanza multiplayer ({ world, spawn, clock } dell'host): la città costruita è quella dell'host.
 */
async function enterGame({ character, save, mp = null }) {
  if (app.intro) {
    app.intro.dispose();
    app.intro = null;
  }
  try {
    app.game = new Game({ renderer, character, save, mp, onExitToMenu: () => backToMenu(), onTravel: (s) => travel(s) });
  } catch (e) {
    console.error(e);
    app.game = null;
    // Città dell'host non costruibile: si esce dalla stanza (niente tentativi a ripetizione)
    if (mp) multiplayer.leave('left');
    space.setMenuMode();
    app.state = 'menu';
    menu.show();
    await fadeTo(0, 0.6);
    return;
  }
  app.game.resize(window.innerWidth, window.innerHeight);
  app.state = 'game';
  // Stanza multiplayer: l'host pubblica la sua città; un ospite fuori dalla città dell'host ci viene portato
  multiplayer.attachGame(app.game);
  await fadeTo(0, 1.3);
}

/* ---------- Multiplayer: ingresso nella città dell'host e ritorno nella propria ---------- */
// I cambi di città sono in fila: uno alla volta, mai due partite costruite insieme
let mpQueue = Promise.resolve();
function queueMp(fn) {
  mpQueue = mpQueue.then(fn).catch((e) => console.error('[Multiplayer]', e));
  return mpQueue;
}

const mpFrom = (world) => ({ world, spawn: multiplayer.spawn, clock: multiplayer.clockHour });

multiplayer.on('world', (world) => queueMp(() => joinHostWorld(world)));
multiplayer.on('left', (ev) => { if (ev && ev.role === 'guest') queueMp(() => leaveHostWorld(ev.reason)); });

async function joinHostWorld(world) {
  if (!world || multiplayer.role !== 'guest' || !multiplayer.inRoom) return;
  if (multiplayer.world && multiplayer.world.key !== world.key) return; // nel frattempo l'host ha cambiato città
  if (getCity(world.city).id !== world.city) {
    multiplayer.leave('left');
    toast('La città dell\'host non è disponibile in questa versione del gioco.', 3600);
    return;
  }
  if (app.state === 'menu') {
    // Entrato dal menu principale: si parte subito con il proprio personaggio salvato
    if (!multiplayer.joinFromMenu) return;
    multiplayer.joinFromMenu = false;
    const save = SaveSystem.load();
    if (!save) {
      multiplayer.leave('left');
      toast('Per entrare in una stanza serve un personaggio salvato: inizia una nuova vita con NEW GAME.', 3600);
      return;
    }
    mpPanel.close(true);
    app.state = 'transition';
    await menu.hide();
    await fadeTo(1, 0.5, '#000');
    if (multiplayer.role !== 'guest' || !multiplayer.world) { await returnToMenu(); return; }
    await enterGame({ character: null, save, mp: mpFrom(multiplayer.world) });
    return;
  }
  if (app.state !== 'game' || !app.game) return;
  if (app.game.guest && app.game.worldKey === world.key) return;
  // In partita: si salva (la tua posizione resta nella tua città) e si ricostruisce la città dell'host
  // (se eri già ospite e l'host ha cambiato città, noleggi e biglietto della città precedente si chiudono)
  app.game.leaveGuestWorld();
  const save = app.game.getSaveData();
  if (!save) return;
  app.state = 'transition';
  await fadeTo(1, 0.35, '#000');
  audio.stopAllLoops();
  if (app.game) {
    app.game.dispose();
    app.game = null;
  }
  if (multiplayer.role !== 'guest' || !multiplayer.world) {
    await enterGame({ character: null, save });
    return;
  }
  await enterGame({ character: null, save, mp: mpFrom(multiplayer.world) });
}

/** Uscito dalla stanza da ospite: si torna nella propria città, nel punto in cui eri prima di entrare. */
async function leaveHostWorld(reason) {
  if (app.state !== 'game' || !app.game || !app.game.guest) return;
  app.game.leaveGuestWorld(); // noleggi restituiti e biglietto della stazione dell'host rimborsato
  const save = app.game.getSaveData();
  if (!save) return;
  app.state = 'transition';
  await fadeTo(1, 0.35, '#000');
  audio.stopAllLoops();
  if (app.game) {
    app.game.dispose();
    app.game = null;
  }
  await enterGame({ character: null, save });
  const texts = {
    hostclosed: 'L\'host ha chiuso la stanza: sei tornato nella tua città.',
    hostlost: 'Connessione con l\'host persa: sei tornato nella tua città.',
    lost: 'Connessione al server multiplayer persa: sei tornato nella tua città.',
  };
  setTimeout(() => toast(texts[reason] || 'Hai lasciato la stanza: sei tornato nella tua città.', 4200), 900);
}

async function returnToMenu() {
  space.setMenuMode();
  space.resize(window.innerWidth, window.innerHeight);
  app.state = 'menu';
  menu.show();
  await fadeTo(0, 0.9);
}

/**
 * Viaggio in treno (o treno + aereo): la partita si salva, il mondo della città di partenza si smonta e si
 * ricostruisce quello della città d'arrivo con lo stesso salvataggio (lo schermo è già nero).
 */
async function travel(save) {
  if (app.state !== 'game' || !save) return;
  // Ospite di una stanza che parte in treno: lascia la stanza e arriva da solo (il salvataggio è già nella città d'arrivo)
  const leftHost = multiplayer.role === 'guest' && app.game && app.game.guest ? (multiplayer.hostName() || 'Host') : null;
  app.state = 'transition';
  if (leftHost) multiplayer.leave('left'); // leaveHostWorld non interviene: lo stato è già «transition»
  await fadeTo(1, 0.15, '#000');
  audio.stopAllLoops();
  multiplayer.attachGame(null); // durante il viaggio gli amici non ti vedono; all'arrivo l'host pubblica la nuova città
  if (app.game) {
    app.game.dispose();
    app.game = null;
  }
  await enterGame({ character: null, save });
  if (leftHost) setTimeout(() => toast(`Sei partito: hai lasciato la stanza di ${leftHost}.`, 4200), 1200);
}

async function backToMenu() {
  await fadeTo(1, 0.6, '#000');
  audio.stopAllLoops();
  multiplayer.attachGame(null); // la stanza resta aperta: il tuo avatar sparisce finché non rientri in città
  if (app.game) {
    app.game.dispose();
    app.game = null;
  }
  await returnToMenu();
}

/* ---------- Resize ---------- */
function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  space.resize(w, h);
  if (app.intro) app.intro.resize(w, h);
  if (app.game) app.game.resize(w, h);
}
window.addEventListener('resize', onResize);

/* ---------- Contesto WebGL perso (GPU resettata, troppe schede) ---------- */
// Three.js ricostruisce da solo il proprio stato al ripristino; noi saltiamo i fotogrammi nel frattempo.
let contextLost = false;
renderer.domElement.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  contextLost = true;
  console.warn('[Street for Paradise] contesto WebGL perso: in attesa del ripristino…');
}, false);
renderer.domElement.addEventListener('webglcontextrestored', () => {
  contextLost = false;
  last = performance.now();
  console.info('[Street for Paradise] contesto WebGL ripristinato.');
}, false);

/* ---------- Game loop (un solo loop: renderer.setAnimationLoop) ---------- */
let last = performance.now();
function frame() {
  const now = performance.now();
  const realDt = Math.max(0, (now - last) / 1000); // per il misuratore FPS (non limitato)
  renderer.info.reset();
  // Delta in secondi, limitato: niente valori negativi né salti enormi dopo una scheda nascosta
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  if (contextLost) return;
  tweens.update(dt);

  switch (app.state) {
    case 'intro':
      if (app.intro) {
        app.intro.update(dt);
        pipeline.render(app.intro.scene, app.intro.camera);
      }
      break;
    case 'game':
      if (app.game) {
        app.game.update(dt);
        models.update(dt); // animazioni dei modelli .glb (secondi)
        app.game.render();
      }
      break;
    default:
      space.update(dt);
      pipeline.render(space.scene, space.camera);
  }
  fpsMeter.tick(realDt, renderer.info.render.calls, pipeline.usedPost);
}
renderer.setAnimationLoop(frame);
// Ripresa dopo una scheda nascosta: il prossimo delta parte da adesso
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') last = performance.now(); });

/* ---------- Avvio ---------- */
(async function boot() {
  setFade(1, '#000');
  const loadingText = $('loading-text');
  const timer = setTimeout(() => { loadingText.textContent = 'Generazione del pianeta…'; }, 2500);
  try {
    // Pianeta del menu e modelli .glb opzionali (assets/models/manifest.json) in parallelo
    await Promise.all([space.ready, models.load(renderer)]);
  } catch (e) {
    console.warn(e);
  }
  clearTimeout(timer);
  // Precompila gli shader della scena spaziale per evitare scatti all'ingresso nel menu.
  renderer.compile(space.scene, space.camera);
  $('loading').classList.add('done');
  setTimeout(() => { $('loading').style.display = 'none'; }, 900);
  // Prima l'eventuale schermata «Installa app», poi l'account (subito superato con una sessione «Resta connesso»)
  app.state = 'auth';
  fadeTo(0, 1.4);
  await installScreenClosed();
  const res = await authScreen.require();
  if (res && res.resumed) setTimeout(() => toast(`Bentornato, ${res.user}!`, 2600), 700);
  app.state = 'menu';
  menu.show();
})();
