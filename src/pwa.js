// Progressive Web App: registrazione del Service Worker (sw.js, rete prima dei file locali), installazione dell'app e
// schermata iniziale «Installa app» (#pwa-install-screen in index.html).
// L'evento beforeinstallprompt arriva quando il browser permette di installare il gioco (Chrome/Edge/Brave/Samsung
// Internet su Android e PC): lo si conserva (deferredPrompt) per il pulsante «Installa app» della schermata iniziale e
// per «INSTALLA APP» del menu principale (onInstallChange). Il pulsante della schermata è sempre attivo: se il browser
// non ha (ancora) offerto l'installazione, mostra subito i passaggi esatti per installare dal menu del browser in uso
// (installGuide), senza impedire di entrare nel gioco. Aperto dall'icona installata (standalone/fullscreen) la schermata
// non compare (lo decide già lo script in linea di index.html) e, se il gioco passa in modalità app mentre è aperta o
// arriva appinstalled, si chiude da sola. Chiudendola si passa subito all'account (installScreenClosed in main.js).
// Aperto come file locale non si registra nulla.

const SKIP_KEY = 'sfp_pwa_skip'; // sessionStorage: «Vai al gioco nel browser» vale per questa sessione
const INSTALLED_KEY = 'sfp_pwa_installed'; // localStorage: app installata su questo dispositivo (niente schermata nel browser)
const remember = (on) => { try { if (on) localStorage.setItem(INSTALLED_KEY, '1'); else localStorage.removeItem(INSTALLED_KEY); } catch (e) { /* storage non disponibile */ } };

let deferredPrompt = null;
let installed = false;
const listeners = new Set();
const notify = () => { for (const fn of listeners) { try { fn(!!deferredPrompt); } catch (e) { /* ascoltatore rotto */ } } };
const installedListeners = new Set();
const notifyInstalled = () => { for (const fn of installedListeners) { try { fn(); } catch (e) { /* ascoltatore rotto */ } } };

// Chiusura della schermata «Installa app» (subito risolta se non compare): poi viene l'accesso all'account
let screenDone = null;
const screenClosed = new Promise((resolve) => { screenDone = resolve; });

/** Promessa risolta quando la schermata «Installa app» è chiusa (o non è mai comparsa). */
export function installScreenClosed() {
  return screenClosed;
}

const DISPLAY_MODES = ['(display-mode: standalone)', '(display-mode: fullscreen)', '(display-mode: minimal-ui)'];

/** Avvio (una volta, in main.js): Service Worker, ascolto dell'installazione e schermata «Installa app». */
export function initPwa() {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // niente banner automatico: si installa dai pulsanti del gioco
    deferredPrompt = e;
    remember(false); // il browser propone l'installazione: l'app non è (più) installata
    notify();
  });
  window.addEventListener('appinstalled', () => markInstalled());
  // Il gioco passa in modalità app (per esempio il browser lo riapre nella finestra dell'app appena installata)
  for (const q of DISPLAY_MODES) {
    try {
      const mq = window.matchMedia(q);
      const onChange = () => { if (mq.matches) markInstalled(); };
      if (mq.addEventListener) mq.addEventListener('change', onChange);
      else if (mq.addListener) mq.addListener(onChange);
    } catch (e) { /* matchMedia non disponibile */ }
  }
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    const register = () => navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('[PWA] Service Worker non registrato:', err && err.message));
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
  }
  initInstallScreen();
}

function markInstalled() {
  deferredPrompt = null;
  installed = true;
  remember(true);
  notify();
  notifyInstalled();
}

/** true se il gioco gira come app installata (icona sulla schermata Home / sul desktop). */
export function isInstalledApp() {
  const mq = (q) => { try { return window.matchMedia(q).matches; } catch (e) { return false; } };
  return DISPLAY_MODES.some(mq) || window.navigator.standalone === true;
}

/** iPhone, iPad (anche iPadOS che si presenta come Mac) e iPod: si installa solo con «Aggiungi alla schermata Home». */
export function isAppleMobile() {
  const ua = navigator.userAgent || '';
  return /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && (navigator.maxTouchPoints || 0) > 1);
}

/** true se il browser permette di installare l'app adesso. */
export function canInstall() {
  return !!deferredPrompt;
}

/** Ascolta i cambi di disponibilità (subito chiamato con lo stato attuale); ritorna la funzione per smettere. */
export function onInstallChange(fn) {
  listeners.add(fn);
  fn(!!deferredPrompt);
  return () => listeners.delete(fn);
}

/**
 * Mostra la richiesta di installazione del browser.
 * → 'accepted' | 'dismissed' | 'unavailable' (nessun beforeinstallprompt) | 'error' (prompt rifiutato dal browser)
 */
export async function promptInstallResult() {
  const e = deferredPrompt;
  if (!e) return 'unavailable';
  deferredPrompt = null; // un evento si può usare una volta sola
  notify();
  try {
    await e.prompt();
    const choice = await e.userChoice;
    if (choice && choice.outcome === 'accepted') {
      markInstalled();
      return 'accepted';
    }
    return 'dismissed';
  } catch (err) {
    console.warn('[PWA] richiesta di installazione non riuscita:', err && err.message);
    return 'error';
  }
}

/** Come promptInstallResult, ma risponde solo true (accettata) o false. */
export async function promptInstall() {
  return (await promptInstallResult()) === 'accepted';
}

/* =====================================================================
   Passaggi per installare dal menu del browser
   ===================================================================== */
/**
 * Browser in uso e passaggi esatti per installare il gioco dal suo menu.
 * → { id, title, steps: string[], note }
 */
export function installGuide() {
  const ua = navigator.userAgent || '';
  const apple = isAppleMobile();
  const android = /Android/i.test(ua);
  const mobile = apple || android || /Mobile/i.test(ua);
  const brave = !!(navigator.brave && typeof navigator.brave.isBrave === 'function');
  if (apple) {
    if (/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua)) {
      return {
        id: 'ios-other',
        title: 'Su iPhone e iPad (Chrome, Edge, Firefox)',
        steps: [
          'Tocca Condividi (il quadrato con la freccia in su) accanto alla barra degli indirizzi o nel menu ⋯',
          'Scegli «Aggiungi alla schermata Home», poi «Aggiungi»',
          'Apri il gioco dalla nuova icona',
        ],
        note: 'Se non trovi la voce, apri questa pagina in Safari e ripeti i passaggi.',
      };
    }
    return {
      id: 'ios-safari',
      title: 'Su iPhone e iPad (Safari)',
      steps: [
        'Tocca Condividi (il quadrato con la freccia in su) nella barra di Safari',
        'Scorri e scegli «Aggiungi alla schermata Home», poi «Aggiungi»',
        'Apri il gioco dalla nuova icona',
      ],
      note: '',
    };
  }
  if (/SamsungBrowser/i.test(ua)) {
    return {
      id: 'samsung',
      title: 'Su Samsung Internet',
      steps: [
        'Tocca il menu ≡ in basso a destra',
        'Scegli «Aggiungi pagina a», poi «Schermata Home» (o tocca l\'icona ⬇ nella barra degli indirizzi)',
        'Conferma con «Aggiungi» e apri il gioco dalla nuova icona',
      ],
      note: '',
    };
  }
  if (/Edg(e|A)?\//.test(ua)) {
    return mobile ? {
      id: 'edge-android',
      title: 'Su Microsoft Edge (Android)',
      steps: [
        'Tocca il menu ⋯ in basso al centro',
        'Scegli «Aggiungi al telefono» (o «Installa app»)',
        'Conferma con «Installa» e apri il gioco dalla nuova icona',
      ],
      note: '',
    } : {
      id: 'edge',
      title: 'Su Microsoft Edge (PC)',
      steps: [
        'Fai clic sull\'icona «App disponibile» (tre quadrati e un +) nella barra degli indirizzi',
        'Oppure apri il menu ⋯ → «App» → «Installa Street for Paradise»',
        'Conferma con «Installa»: il gioco si apre nella sua finestra',
      ],
      note: '',
    };
  }
  if (/Firefox|FxiOS/i.test(ua)) {
    return mobile ? {
      id: 'firefox-android',
      title: 'Su Firefox (Android)',
      steps: [
        'Tocca il menu ⋮',
        'Scegli «Installa» (o «Aggiungi alla schermata Home»)',
        'Conferma e apri il gioco dalla nuova icona',
      ],
      note: '',
    } : {
      id: 'firefox',
      title: 'Su Firefox (PC)',
      steps: [
        'Firefox per PC non installa le app web: gioca pure nel browser',
        'Per l\'app apri questa pagina con Chrome o Edge e premi «Installa app»',
      ],
      note: '',
    };
  }
  if (/OPR\/|Opera/i.test(ua)) {
    return {
      id: 'opera',
      title: 'Su Opera',
      steps: mobile
        ? ['Tocca il menu ⋮', 'Scegli «Aggiungi a…» → «Schermata Home»', 'Apri il gioco dalla nuova icona']
        : ['Fai clic sull\'icona di installazione nella barra degli indirizzi', 'Conferma con «Installa»'],
      note: '',
    };
  }
  if (brave) {
    return mobile ? {
      id: 'brave-android',
      title: 'Su Brave (Android)',
      steps: [
        'Tocca il menu ⋮',
        'Scegli «Installa app» (o «Aggiungi a schermata Home»)',
        'Conferma con «Installa» e apri il gioco dalla nuova icona',
      ],
      note: '',
    } : {
      id: 'brave',
      title: 'Su Brave (PC)',
      steps: [
        'Fai clic sull\'icona di installazione (schermo con la freccia) nella barra degli indirizzi',
        'Oppure apri il menu ≡ → «Salva e condividi» → «Installa pagina come app»',
        'Conferma con «Installa»: il gioco si apre nella sua finestra',
      ],
      note: '',
    };
  }
  if (/Chrome|Chromium|CriOS/i.test(ua)) {
    return mobile ? {
      id: 'chrome-android',
      title: 'Su Chrome (Android)',
      steps: [
        'Tocca il menu ⋮ in alto a destra',
        'Scegli «Installa app» (o «Aggiungi a schermata Home» → «Installa»)',
        'Apri il gioco dalla nuova icona',
      ],
      note: '',
    } : {
      id: 'chrome',
      title: 'Su Google Chrome (PC)',
      steps: [
        'Fai clic sull\'icona di installazione (schermo con la freccia) a destra nella barra degli indirizzi',
        'Oppure apri il menu ⋮ → «Trasmetti, salva e condividi» → «Installa pagina come app»',
        'Conferma con «Installa»: il gioco si apre nella sua finestra',
      ],
      note: '',
    };
  }
  if (/Safari/i.test(ua) && /Macintosh/.test(ua)) {
    return {
      id: 'safari-mac',
      title: 'Su Safari (Mac)',
      steps: ['Apri il menu File (o Condividi)', 'Scegli «Aggiungi al Dock»', 'Apri il gioco dall\'icona nel Dock'],
      note: '',
    };
  }
  return {
    id: 'other',
    title: 'Dal menu del browser',
    steps: ['Apri il menu del browser', 'Cerca «Installa app» o «Aggiungi alla schermata Home»', 'Apri il gioco dalla nuova icona'],
    note: '',
  };
}

/* =====================================================================
   Schermata «Installa app»
   ===================================================================== */
function initInstallScreen() {
  const screen = document.getElementById('pwa-install-screen');
  if (!screen) { screenDone(); return; }
  if (isInstalledApp()) { remember(true); screen.remove(); screenDone(); return; } // dall'icona installata si entra subito nel gioco
  const btnInstall = document.getElementById('pis-install');
  const btnBrowser = document.getElementById('pis-browser');
  const box = document.getElementById('pis-ios');
  const stepsTitle = document.getElementById('pis-steps-title');
  const stepsList = document.getElementById('pis-steps');
  const hint = document.getElementById('pis-hint');
  const apple = isAppleMobile();
  const isOpen = () => screen.isConnected && !screen.classList.contains('hidden');
  const setHint = (text) => { hint.textContent = text; hint.classList.toggle('hidden', !text); };

  // Chiusura immediata: la schermata sparisce subito (display: none) e non può coprire account, menu, finestre o HUD
  const close = () => {
    if (!isOpen()) { screenDone(); return; }
    window.removeEventListener('keydown', onKey, true);
    if (document.activeElement && screen.contains(document.activeElement)) document.activeElement.blur();
    screen.classList.add('hidden');
    screen.setAttribute('aria-hidden', 'true');
    screenDone();
  };

  // Finché la schermata è aperta, i tasti non arrivano al menu che si carica sotto (Invio = «Premi per giocare»)
  const onKey = (e) => {
    if (!isOpen()) return;
    e.stopPropagation();
    if (e.code === 'Escape') { e.preventDefault(); skip(); }
  };
  window.addEventListener('keydown', onKey, true);
  if (!isOpen()) screenDone();

  const skip = () => {
    try { sessionStorage.setItem(SKIP_KEY, '1'); } catch (e) { /* storage non disponibile */ }
    close();
  };

  /** Passaggi per installare dal menu del browser in uso (con un piccolo richiamo se sono già visibili). */
  const showGuide = (intro) => {
    const g = installGuide();
    stepsTitle.textContent = g.title;
    stepsList.replaceChildren(...g.steps.map((t) => { const li = document.createElement('li'); li.textContent = t; return li; }));
    const wasOpen = !box.classList.contains('hidden');
    box.classList.remove('hidden');
    box.dataset.browser = g.id;
    if (wasOpen) { box.classList.remove('pis-pulse'); void box.offsetWidth; box.classList.add('pis-pulse'); }
    setHint([intro, g.note].filter(Boolean).join(' '));
  };

  // Installata (appinstalled, richiesta accettata o il gioco è passato in modalità app): si va subito avanti
  installedListeners.add(close);

  // Su iPhone/iPad (niente beforeinstallprompt) i passaggi si vedono già all'apertura
  if (apple) showGuide('');

  let busy = false;
  btnInstall.addEventListener('click', async () => {
    if (busy) return;
    if (!deferredPrompt) {
      showGuide(apple ? '' : 'Il browser non ha ancora proposto l\'installazione: usa il suo menu come indicato qui sopra. Se l\'app è già installata, aprila dalla sua icona.');
      return;
    }
    busy = true;
    btnInstall.disabled = true;
    setHint('');
    let res = 'error';
    try {
      res = await promptInstallResult();
    } catch (e) {
      res = 'error';
    }
    busy = false;
    btnInstall.disabled = false;
    if (res === 'accepted' || installed) { close(); return; }
    if (res === 'dismissed') setHint('Installazione annullata: puoi installare più tardi dal menu principale o dal menu del browser, oppure giocare nel browser.');
    else showGuide('La richiesta del browser non si è aperta: installa dal suo menu come indicato qui sopra.');
  });
  btnBrowser.addEventListener('click', skip);
  if (isOpen()) setTimeout(() => { if (isOpen()) btnInstall.focus({ preventScroll: true }); }, 50);
}
