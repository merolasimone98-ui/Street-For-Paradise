// Service Worker di Street for Paradise (PWA).
// File locali: prima la rete (ogni aggiornamento su GitHub Pages arriva subito), copia in cache come riserva per
// quando manca la connessione. CDN e siti esterni (unpkg.com con Three.js, Cannon-es e PeerJS, fonts.googleapis.com,
// fonts.gstatic.com, Wikipedia) passano direttamente alla rete: il Service Worker non li tocca.
// Il Service Worker gestisce solo le proprie cache «sfp-…»: non tocca mai localStorage (account «sfp_accounts_v1»,
// sessione «sfp_active_session», salvataggi «sfp_save_*»), che resta intatto a ogni aggiornamento del sito.
// Percorsi relativi alla cartella del Service Worker: funzionano anche su GitHub Pages (utente.github.io/progetto/).
const CACHE = 'sfp-local-v3';
// CDN e servizi esterni: sempre e solo dalla rete (Three.js, Cannon-es e PeerJS da unpkg/jsdelivr, font di Google)
const PASSTHROUGH = new Set(['unpkg.com', 'cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com']);
// Guscio minimo copiato all'installazione, per aprire l'app anche senza rete dopo la prima visita
const SHELL = ['./', './index.html', './style.css', './manifest.json', './icon-192.png', './icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Un file mancante non deve impedire l'installazione: si copia quello che c'è
    await Promise.allSettled(SHELL.map((u) => cache.add(new Request(u, { cache: 'no-cache' }))));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('sfp-') && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || req.headers.has('range')) return; // audio/video a pezzi: direttamente alla rete
  const url = new URL(req.url);
  // CDN elencate e ogni altro sito esterno (immagini dei Santi, server PeerJS): direttamente alla rete
  if (PASSTHROUGH.has(url.hostname) || url.origin !== self.location.origin) return;
  // Fuori dalla cartella del gioco (altri progetti sullo stesso dominio GitHub Pages): non si toccano
  if (!url.href.startsWith(self.registration.scope)) return;
  // Lo zip del progetto non si mette in cache
  if (url.pathname.endsWith('.zip')) return;
  event.respondWith((async () => {
    try {
      // no-cache: si chiede sempre al server se il file è cambiato (niente copie vecchie della cache HTTP)
      const res = req.mode === 'navigate'
        ? await fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
        : await fetch(req, { cache: 'no-cache' });
      if (res && res.ok && res.type === 'basic') {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    } catch (err) {
      const hit = await caches.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') {
        const home = await caches.match('./index.html');
        if (home) return home;
      }
      throw err;
    }
  })());
});
