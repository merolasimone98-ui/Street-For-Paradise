// Progressive Web App: registrazione del Service Worker (sw.js, rete prima dei file locali) e installazione dell'app.
// L'evento beforeinstallprompt arriva quando il browser permette di installare il gioco: lo si conserva e il menu
// principale mostra il pulsante «INSTALLA APP» (onInstallChange). Aperto come file locale non si registra nulla.

let deferred = null;
const listeners = new Set();
const notify = () => { for (const fn of listeners) { try { fn(!!deferred); } catch (e) { /* ascoltatore rotto */ } } };

/** Avvio (una volta, in main.js): Service Worker e ascolto dell'installazione. */
export function initPwa() {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // niente banner automatico: si installa dal pulsante del menu
    deferred = e;
    notify();
  });
  window.addEventListener('appinstalled', () => { deferred = null; notify(); });
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    const register = () => navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('[PWA] Service Worker non registrato:', err && err.message));
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
  }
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
