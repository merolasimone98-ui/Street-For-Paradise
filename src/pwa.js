// Progressive Web App: registrazione del Service Worker (sw.js, rete prima dei file locali), installazione dell'app e
// schermata iniziale «Installa app» (#pwa-install-screen in index.html).
// L'evento beforeinstallprompt arriva quando il browser permette di installare il gioco (Chrome/Edge su Android e PC):
// lo si conserva per il pulsante «Installa app» della schermata iniziale e per «INSTALLA APP» del menu principale
// (onInstallChange). Su iPhone/iPad (Safari non ha beforeinstallprompt) la schermata mostra le istruzioni
// «Condividi → Aggiungi alla schermata Home». Aperto dall'icona installata (standalone/fullscreen) la schermata non
// compare: lo decide già lo script in linea di index.html, prima dei moduli. Aperto come file locale non si registra nulla.

const SKIP_KEY = 'sfp_pwa_skip'; // sessionStorage: «Vai al gioco nel browser» vale per questa sessione
const INSTALLED_KEY = 'sfp_pwa_installed'; // localStorage: app installata su questo dispositivo (niente schermata nel browser)
const remember = (on) => { try { if (on) localStorage.setItem(INSTALLED_KEY, '1'); else localStorage.removeItem(INSTALLED_KEY); } catch (e) { /* storage non disponibile */ } };

let deferred = null;
// Chiusura della schermata «Installa app» (subito risolta se non compare): poi viene l'accesso all'account
let screenDone = null;
const screenClosed = new Promise((resolve) => { screenDone = resolve; });

/** Promessa risolta quando la schermata «Installa app» è chiusa (o non è mai comparsa). */
export function installScreenClosed() {
  return screenClosed;
}

let installed = false;
const listeners = new Set();
const notify = () => { for (const fn of listeners) { try { fn(!!deferred); } catch (e) { /* ascoltatore rotto */ } } };

/** Avvio (una volta, in main.js): Service Worker, ascolto dell'installazione e schermata «Installa app». */
export function initPwa() {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // niente banner automatico: si installa dai pulsanti del gioco
    deferred = e;
    remember(false); // il browser propone l'installazione: l'app non è (più) installata
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    installed = true;
    remember(true);
    notify();
  });
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    const register = () => navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('[PWA] Service Worker non registrato:', err && err.message));
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
  }
  initInstallScreen();
}

/** true se il gioco gira come app installata (icona sulla schermata Home / sul desktop). */
export function isInstalledApp() {
  const mq = (q) => { try { return window.matchMedia(q).matches; } catch (e) { return false; } };
  return mq('(display-mode: standalone)') || mq('(display-mode: fullscreen)') || mq('(display-mode: minimal-ui)') || window.navigator.standalone === true;
}

/** iPhone, iPad (anche iPadOS che si presenta come Mac) e iPod: si installa solo da Safari con «Aggiungi alla schermata Home». */
export function isAppleMobile() {
  const ua = navigator.userAgent || '';
  return /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && (navigator.maxTouchPoints || 0) > 1);
}

/** true se il browser permette di installare l'app adesso. */
export function canInstall() {
  return !!deferred;
}

/** Ascolta i cambi di disponibilità (subito chiamato con lo stato attuale); ritorna la funzione per smettere. */
export function onInstallChange(fn) {
  listeners.add(fn);
  fn(!!deferred);
  return () => listeners.delete(fn);
}

/** Mostra la richiesta di installazione del browser; true se accettata. */
export async function promptInstall() {
  const e = deferred;
  if (!e) return false;
  deferred = null;
  notify();
  try {
    e.prompt();
    const choice = await e.userChoice;
    return !!choice && choice.outcome === 'accepted';
  } catch (err) {
    return false;
  }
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
  const ios = document.getElementById('pis-ios');
  const hint = document.getElementById('pis-hint');
  const apple = isAppleMobile();
  const isOpen = () => screen.isConnected && !screen.classList.contains('hidden') && !screen.classList.contains('leaving');
  const setHint = (text) => { hint.textContent = text; hint.classList.toggle('hidden', !text); };

  const close = () => {
    if (!isOpen()) return;
    screen.classList.add('leaving');
    window.removeEventListener('keydown', onKey, true);
    setTimeout(() => { screen.classList.add('hidden'); screen.classList.remove('leaving'); screenDone(); }, 360);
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

  if (apple) {
    // Safari su iPhone/iPad: niente richiesta automatica, solo le istruzioni e il tasto per proseguire
    ios.classList.remove('hidden');
    btnInstall.classList.add('hidden');
    setHint('');
    btnBrowser.textContent = 'Vai al gioco';
  } else {
    // Chrome/Edge: il pulsante si attiva quando arriva beforeinstallprompt (di solito entro pochi secondi)
    let waitT = 0;
    onInstallChange((ready) => {
      if (installed) return;
      btnInstall.disabled = !ready;
      if (ready) { clearTimeout(waitT); setHint(''); }
    });
    if (!deferred) {
      setHint('Preparazione dell\'installazione…');
      waitT = setTimeout(() => {
        if (!deferred && !installed && isOpen()) setHint('Se il pulsante non si attiva, installa dal menu del browser (⋮ → «Installa app» o «Aggiungi a schermata Home»), oppure gioca nel browser.');
      }, 4500);
    }
    btnInstall.addEventListener('click', async () => {
      if (!deferred) return;
      btnInstall.disabled = true;
      const ok = await promptInstall();
      if (ok) {
        installed = true;
        remember(true);
        close(); // installata: si entra subito nel gioco (il browser offre anche di aprire l'app)
      } else {
        setHint('Installazione annullata: puoi sempre installare più tardi dal menu principale, oppure giocare nel browser.');
      }
    });
  }
  window.addEventListener('appinstalled', () => close());
  btnBrowser.addEventListener('click', skip);
  if (isOpen()) setTimeout(() => { if (isOpen()) (apple || btnInstall.disabled ? btnBrowser : btnInstall).focus({ preventScroll: true }); }, 50);
}
