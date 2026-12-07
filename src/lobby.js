// Multiplayer: scoperta delle stanze pubbliche (lobby) e ping in tempo reale, senza server nostro (GitHub Pages).
// Tre canali, usati insieme:
//  1. Registro PeerJS «eletto»: un id fisso sul server PeerJS pubblico (LOBBY_HUB_ID). Il primo gioco che cerca il
//     registro e non lo trova lo diventa (tiene l'elenco finché la sua pagina resta aperta); gli host delle stanze
//     PUBBLICHE gli mandano un heartbeat ogni HEARTBEAT_MS (10 s) e le stanze senza heartbeat da ROOM_TTL_MS spariscono.
//     Se il registro si chiude, il prossimo heartbeat o «Aggiorna Lista» ne elegge un altro.
//  2. BroadcastChannel «sfp-lobby»: le schede dello stesso browser si vedono subito (test locali, anche senza rete).
//  3. REST opzionale (LOBBY_REST.url, per esempio una tabella Supabase o un piccolo endpoint): POST heartbeat, DELETE
//     alla chiusura, GET per l'elenco. Spento finché url è null.
// Le stanze PRIVATE non vengono mai pubblicate su nessun canale: ci si entra solo con il codice SFP-XXXX.
// Il ping è misurato con pacchetti ping/pong diretti (WebRTC, PeerJS) verso l'host di ogni stanza in elenco.
import { loadPeerJS, openPeer, cleanText, parseRoomCode, formatRoomCode, PEER_PREFIX, MP_MAX_PLAYERS, MP_NAME_MAX, MP_PROTO } from './multiplayer.js';

export const LOBBY_HUB_ID = 'street-for-paradise-lobby-v1';
export const HEARTBEAT_MS = 10000;
export const ROOM_TTL_MS = 25000;
const LIST_REFRESH_MS = 10000;
const PING_EVERY_MS = 3000;
const PING_TIMEOUT_MS = 6000;
const HUB_CONNECT_MS = 6000;
const HUB_MAX_ROOMS = 300;
const PROBE_MAX = 16;
const PREFS_KEY = 'sfp_lobby_v1';
/** Endpoint REST facoltativo: { url: 'https://…/rooms', headers: { … } }. Con url null resta spento. */
export const LOBBY_REST = { url: null, headers: {} };

/* =====================================================================
   Paesi (bandiere SVG: le bandiere emoji su Windows si vedono come lettere)
   ===================================================================== */
const svg = (body) => `<svg viewBox="0 0 30 20" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${body}</svg>`;
export const COUNTRIES = {
  it: { name: 'Italia', emoji: '🇮🇹', flag: svg('<rect width="10" height="20" fill="#009246"/><rect x="10" width="10" height="20" fill="#fff"/><rect x="20" width="10" height="20" fill="#ce2b37"/>') },
  gb: { name: 'Regno Unito', emoji: '🇬🇧', flag: svg('<rect width="30" height="20" fill="#012169"/><path d="M0 0L30 20M30 0L0 20" stroke="#fff" stroke-width="4"/><path d="M0 0L30 20M30 0L0 20" stroke="#c8102e" stroke-width="1.6"/><path d="M15 0V20M0 10H30" stroke="#fff" stroke-width="6"/><path d="M15 0V20M0 10H30" stroke="#c8102e" stroke-width="3.4"/>') },
  de: { name: 'Germania', emoji: '🇩🇪', flag: svg('<rect width="30" height="7" fill="#000"/><rect y="6.67" width="30" height="6.67" fill="#dd0000"/><rect y="13.33" width="30" height="6.67" fill="#ffce00"/>') },
  ru: { name: 'Russia', emoji: '🇷🇺', flag: svg('<rect width="30" height="7" fill="#fff"/><rect y="6.67" width="30" height="6.67" fill="#0039a6"/><rect y="13.33" width="30" height="6.67" fill="#d52b1e"/>') },
  fr: { name: 'Francia', emoji: '🇫🇷', flag: svg('<rect width="10" height="20" fill="#0055a4"/><rect x="10" width="10" height="20" fill="#fff"/><rect x="20" width="10" height="20" fill="#ef4135"/>') },
  es: { name: 'Spagna', emoji: '🇪🇸', flag: svg('<rect width="30" height="20" fill="#aa151b"/><rect y="5" width="30" height="10" fill="#f1bf00"/>') },
  us: { name: 'USA', emoji: '🇺🇸', flag: svg(`<rect width="30" height="20" fill="#fff"/>${[0, 2, 4, 6, 8, 10, 12].map((i) => `<rect y="${(i * 20) / 13}" width="30" height="${20 / 13}" fill="#b22234"/>`).join('')}<rect width="13" height="10.77" fill="#3c3b6e"/>${[2, 5, 8, 11].map((x) => [2.2, 5.4, 8.6].map((y) => `<circle cx="${x}" cy="${y}" r="0.75" fill="#fff"/>`).join('')).join('')}`) },
  jp: { name: 'Giappone', emoji: '🇯🇵', flag: svg('<rect width="30" height="20" fill="#fff"/><circle cx="15" cy="10" r="6" fill="#bc002d"/>') },
  xx: { name: 'Altro', emoji: '🌍', flag: svg('<rect width="30" height="20" rx="2" fill="#1e3a8a"/><circle cx="15" cy="10" r="7" fill="#38bdf8"/><path d="M11 6c2 1 3 3 2 5s1 3 3 3M18 5c-1 2 1 3 2 4" stroke="#22c55e" stroke-width="2" fill="none"/>') },
};
export const countryOf = (id) => COUNTRIES[id] || COUNTRIES.xx;

const TZ_COUNTRY = {
  'Europe/Rome': 'it', 'Europe/Vatican': 'it', 'Europe/San_Marino': 'it',
  'Europe/London': 'gb', 'Europe/Belfast': 'gb', 'Europe/Guernsey': 'gb', 'Europe/Jersey': 'gb', 'Europe/Isle_of_Man': 'gb',
  'Europe/Berlin': 'de', 'Europe/Busingen': 'de',
  'Europe/Moscow': 'ru', 'Europe/Kaliningrad': 'ru', 'Europe/Samara': 'ru', 'Europe/Volgograd': 'ru', 'Asia/Yekaterinburg': 'ru',
  'Asia/Omsk': 'ru', 'Asia/Novosibirsk': 'ru', 'Asia/Krasnoyarsk': 'ru', 'Asia/Irkutsk': 'ru', 'Asia/Vladivostok': 'ru',
  'Europe/Paris': 'fr', 'Europe/Madrid': 'es', 'Atlantic/Canary': 'es', 'Africa/Ceuta': 'es',
  'America/New_York': 'us', 'America/Chicago': 'us', 'America/Denver': 'us', 'America/Phoenix': 'us',
  'America/Los_Angeles': 'us', 'America/Anchorage': 'us', 'Pacific/Honolulu': 'us', 'America/Detroit': 'us',
  'Asia/Tokyo': 'jp',
};
const LANG_COUNTRY = { it: 'it', de: 'de', ru: 'ru', fr: 'fr', es: 'es', ja: 'jp' };
const REGION_COUNTRY = { IT: 'it', SM: 'it', VA: 'it', GB: 'gb', UK: 'gb', DE: 'de', RU: 'ru', FR: 'fr', ES: 'es', US: 'us', JP: 'jp' };

/** Paese probabile dal fuso orario e dalla lingua del browser (nessuna richiesta di rete). */
export function detectCountry() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && TZ_COUNTRY[tz]) return TZ_COUNTRY[tz];
  } catch (e) { /* Intl non disponibile */ }
  const langs = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || '']).filter(Boolean);
  for (const l of langs) {
    const [lang, region] = l.split('-');
    if (region && REGION_COUNTRY[region.toUpperCase()]) return REGION_COUNTRY[region.toUpperCase()];
    if (LANG_COUNTRY[lang]) return LANG_COUNTRY[lang];
    if (lang === 'en') return 'gb';
  }
  return 'xx';
}

/** Preferenze della stanza (visibilità e paese) ricordate per la prossima volta. */
export function loadLobbyPrefs() {
  try {
    const d = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
    if (d && typeof d === 'object') {
      return { visibility: d.visibility === 'private' ? 'private' : 'public', country: COUNTRIES[d.country] ? d.country : detectCountry() };
    }
  } catch (e) { /* preferenze rovinate */ }
  return { visibility: 'public', country: detectCountry() };
}

export function saveLobbyPrefs(p) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify({ visibility: p.visibility, country: p.country })); } catch (e) { /* storage pieno */ }
}

/** Stanza ricevuta dalla rete: solo campi noti, testi ripuliti, numeri nei limiti. null se non valida. */
export function sanitizeRoom(r) {
  if (!r || typeof r !== 'object') return null;
  const num = parseRoomCode(r.code);
  if (!num) return null;
  const max = Math.max(2, Math.min(MP_MAX_PLAYERS, Math.round(Number(r.max)) || MP_MAX_PLAYERS));
  return {
    code: formatRoomCode(num),
    host: cleanText(r.host, MP_NAME_MAX) || 'Giocatore',
    country: COUNTRIES[r.country] ? r.country : 'xx',
    city: cleanText(r.city, 40),
    players: Math.max(1, Math.min(max, Math.round(Number(r.players)) || 1)),
    max,
    v: Number(r.v) || 0,
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => performance.now();
function send(conn, msg) {
  if (!conn || !conn.open) return;
  try { conn.send(msg); } catch (e) { /* connessione in chiusura */ }
}
function closeConn(conn) {
  try { conn.close(); } catch (e) { /* già chiusa */ }
}

/* =====================================================================
   Servizio lobby (uno per tutta l'app)
   ===================================================================== */
class LobbyService {
  constructor() {
    this.rooms = new Map(); // code → { ...room, seen, ping, pingAt, fails, own }
    this.listeners = new Set();
    this.published = null; // () => room (solo stanze pubbliche ospitate da questa pagina)
    this.publishTimer = 0;
    this.browsing = 0; // pannelli che stanno guardando la lista
    this.listTimer = 0;
    this.pingTimer = 0;
    this.loading = false;
    this.lastRefresh = 0;
    this.peer = null; // peer anonimo per registro e ping
    this.peerOpening = null;
    this.hubConn = null;
    this.hubConnecting = null;
    this.hubPeer = null; // questa pagina è il registro
    this.registry = new Map(); // (registro) code → { room, last }
    this.probes = new Map(); // code → conn di ping
    this.pending = new Map(); // code → { ts, resolve }
    this.channel = null;
    try {
      if (typeof BroadcastChannel === 'function') {
        this.channel = new BroadcastChannel('sfp-lobby');
        this.channel.onmessage = (e) => this.onChannel(e.data);
      }
    } catch (e) { this.channel = null; }
    if (typeof window !== 'undefined') window.addEventListener('pagehide', () => this.shutdown());
  }

  /** Ascolta gli aggiornamenti della lista: fn({ rooms, loading }). Ritorna la funzione per smettere. */
  on(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    const rooms = this.list();
    for (const fn of this.listeners) { try { fn({ rooms, loading: this.loading }); } catch (e) { /* ascoltatore rotto */ } }
  }

  /** Stanze conosciute, dalla più vicina (ping) alla più lontana; quelle irraggiungibili sono escluse. */
  list() {
    const t = Date.now();
    for (const [code, r] of this.rooms) if (!r.own && t - r.seen > ROOM_TTL_MS + 5000) this.rooms.delete(code);
    return [...this.rooms.values()]
      .filter((r) => r.v === MP_PROTO && (r.fails || 0) < 2)
      .sort((a, b) => (a.ping ?? 1e9) - (b.ping ?? 1e9) || a.host.localeCompare(b.host));
  }

  addRooms(list, own = false) {
    let changed = false;
    for (const raw of list || []) {
      const r = sanitizeRoom(raw);
      if (!r) continue;
      const prev = this.rooms.get(r.code);
      this.rooms.set(r.code, { ...(prev || {}), ...r, seen: Date.now(), own: own || (prev && prev.own) || false });
      changed = true;
    }
    if (changed) this.emit();
  }

  /* ---------- Peer anonimo (registro come cliente e ping) ---------- */
  async ensurePeer() {
    if (this.peer && !this.peer.destroyed && !this.peer.disconnected) return this.peer;
    if (this.peerOpening) return this.peerOpening;
    this.peerOpening = (async () => {
      const Peer = await loadPeerJS();
      if (!Peer) return null;
      const res = await openPeer(Peer, null);
      if (!res.peer) return null;
      const peer = res.peer;
      peer.on('error', (err) => this.onPeerError(err));
      peer.on('disconnected', () => { setTimeout(() => { if (!peer.destroyed) { try { peer.reconnect(); } catch (e) { /* riprova più tardi */ } } }, 2000); });
      this.peer = peer;
      return peer;
    })();
    try {
      return await this.peerOpening;
    } finally {
      this.peerOpening = null;
    }
  }

  onPeerError(err) {
    const type = err && err.type;
    const msg = String((err && err.message) || '');
    if (type !== 'peer-unavailable') return;
    // Il registro non esiste: lo diventa questa pagina (vedi connectHub)
    if (msg.includes(LOBBY_HUB_ID) && this.hubWaiter) this.hubWaiter(false);
    // Una stanza dell'elenco non risponde più
    for (const [code, conn] of this.probes) {
      if (msg.includes(conn.peer)) {
        this.probes.delete(code);
        this.failRoom(code);
      }
    }
  }

  /* ---------- Registro (hub) ---------- */
  /** Connessione al registro; se non c'è, questa pagina lo diventa. true se il registro è raggiungibile. */
  async connectHub() {
    if (this.hubPeer && !this.hubPeer.destroyed) return true;
    if (this.hubConn && this.hubConn.open) return true;
    if (this.hubConnecting) return this.hubConnecting;
    this.hubConnecting = (async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        const peer = await this.ensurePeer();
        if (!peer) return false;
        const ok = await new Promise((resolve) => {
          let done = false;
          const finish = (v) => { if (done) return; done = true; clearTimeout(timer); this.hubWaiter = null; resolve(v); };
          const timer = setTimeout(() => finish(false), HUB_CONNECT_MS);
          this.hubWaiter = finish;
          let conn;
          try {
            conn = peer.connect(LOBBY_HUB_ID, { reliable: true, serialization: 'json' });
          } catch (e) {
            finish(false);
            return;
          }
          conn.on('open', () => { this.hubConn = conn; finish(true); });
          conn.on('data', (msg) => this.onHubReply(msg));
          conn.on('close', () => { if (this.hubConn === conn) this.hubConn = null; finish(false); });
          conn.on('error', () => finish(false));
        });
        if (ok) return true;
        // Nessun registro: si prova a diventarlo (se nel frattempo un'altra pagina l'ha preso, si riprova a collegarsi)
        if (await this.becomeHub()) return true;
        await sleep(400 + Math.random() * 600);
      }
      return false;
    })();
    try {
      return await this.hubConnecting;
    } finally {
      this.hubConnecting = null;
    }
  }

  async becomeHub() {
    const Peer = await loadPeerJS();
    if (!Peer) return false;
    const res = await openPeer(Peer, LOBBY_HUB_ID);
    if (!res.peer) return false;
    const hub = res.peer;
    this.hubPeer = hub;
    hub.on('connection', (conn) => {
      conn.on('data', (msg) => this.onHubRequest(conn, msg));
    });
    hub.on('disconnected', () => { setTimeout(() => { if (!hub.destroyed) { try { hub.reconnect(); } catch (e) { /* riprova */ } } }, 2000); });
    hub.on('close', () => { if (this.hubPeer === hub) this.hubPeer = null; });
    hub.on('error', () => { /* le connessioni dei clienti restano */ });
    // Le stanze pubbliche di questa pagina entrano subito nel registro
    if (this.published) this.hubStore(this.published());
    return true;
  }

  hubStore(raw) {
    const r = sanitizeRoom(raw);
    if (!r) return;
    if (!this.registry.has(r.code) && this.registry.size >= HUB_MAX_ROOMS) return;
    this.registry.set(r.code, { room: r, last: Date.now() });
  }

  hubList() {
    const t = Date.now();
    for (const [code, e] of this.registry) if (t - e.last > ROOM_TTL_MS) this.registry.delete(code);
    return [...this.registry.values()].map((e) => e.room);
  }

  /** (Registro) richieste dei giochi collegati. */
  onHubRequest(conn, msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'reg') {
      // Una connessione registra al massimo 2 stanze (la sua)
      conn.sfpCodes = conn.sfpCodes || new Set();
      const r = sanitizeRoom(msg.room);
      if (!r || (!conn.sfpCodes.has(r.code) && conn.sfpCodes.size >= 2)) return;
      conn.sfpCodes.add(r.code);
      this.hubStore(r);
    } else if (msg.t === 'unreg') {
      const num = parseRoomCode(msg.code);
      const code = num && formatRoomCode(num);
      if (code && conn.sfpCodes && conn.sfpCodes.has(code)) this.registry.delete(code);
    } else if (msg.t === 'list') {
      send(conn, { t: 'rooms', rooms: this.hubList() });
    }
  }

  onHubReply(msg) {
    if (msg && msg.t === 'rooms' && Array.isArray(msg.rooms)) this.addRooms(msg.rooms.slice(0, HUB_MAX_ROOMS));
  }

  /* ---------- BroadcastChannel (schede dello stesso browser) ---------- */
  onChannel(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'reg' && msg.room) this.addRooms([msg.room]);
    else if (msg.t === 'unreg') {
      const num = parseRoomCode(msg.code);
      if (num && this.rooms.delete(formatRoomCode(num))) this.emit();
    } else if (msg.t === 'query' && this.published) this.post({ t: 'reg', room: this.published() });
  }

  post(msg) {
    if (!this.channel) return;
    try { this.channel.postMessage(msg); } catch (e) { /* canale chiuso */ }
  }

  /* ---------- REST facoltativo ---------- */
  async rest(method, body = null) {
    if (!LOBBY_REST.url || typeof fetch !== 'function') return null;
    try {
      const url = method === 'DELETE' && body ? `${LOBBY_REST.url}?code=${encodeURIComponent(body.code)}` : LOBBY_REST.url;
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', ...(LOBBY_REST.headers || {}) },
        body: method === 'POST' ? JSON.stringify(body) : undefined,
      });
      if (!res.ok || method !== 'GET') return null;
      const data = await res.json();
      return Array.isArray(data) ? data : Array.isArray(data && data.rooms) ? data.rooms : null;
    } catch (e) {
      return null;
    }
  }

  /* ---------- Pubblicazione (solo stanze pubbliche) ---------- */
  /** getRoom: () => { code, host, country, city, players, max, v }. Heartbeat ogni 10 s finché non si chiama unpublish. */
  publish(getRoom) {
    this.unpublish();
    this.published = getRoom;
    const beat = () => {
      if (this.published !== getRoom) return;
      const room = getRoom();
      if (!room) return;
      this.addRooms([room], true);
      this.post({ t: 'reg', room });
      this.rest('POST', room);
      if (this.hubPeer && !this.hubPeer.destroyed) this.hubStore(room);
      else this.connectHub().then((ok) => {
        if (!ok || this.published !== getRoom) return;
        if (this.hubPeer && !this.hubPeer.destroyed) this.hubStore(getRoom());
        else send(this.hubConn, { t: 'reg', room: getRoom() });
      });
    };
    beat();
    this.publishTimer = setInterval(beat, HEARTBEAT_MS);
  }

  /** Aggiorna subito i dati pubblicati (giocatori, città) senza aspettare il prossimo heartbeat. */
  touch() {
    if (!this.published) return;
    const room = this.published();
    if (!room) return;
    this.addRooms([room], true);
    this.post({ t: 'reg', room });
    if (this.hubPeer && !this.hubPeer.destroyed) this.hubStore(room);
    else send(this.hubConn, { t: 'reg', room });
  }

  unpublish() {
    clearInterval(this.publishTimer);
    this.publishTimer = 0;
    const get = this.published;
    this.published = null;
    const room = get ? sanitizeRoom(get()) : null;
    if (!room) return;
    this.rooms.delete(room.code);
    this.registry.delete(room.code);
    this.post({ t: 'unreg', code: room.code });
    send(this.hubConn, { t: 'unreg', code: room.code });
    this.rest('DELETE', room);
    this.emit();
  }

  /* ---------- Lista e ping ---------- */
  /** Il pannello multiplayer guarda la lista: aggiornamento subito, poi ogni 10 s, ping ogni 3 s. */
  startBrowsing() {
    this.browsing++;
    if (this.browsing > 1) return;
    this.refresh();
    this.listTimer = setInterval(() => this.refresh(), LIST_REFRESH_MS);
    this.pingTimer = setInterval(() => this.pingAll(), PING_EVERY_MS);
  }

  stopBrowsing() {
    this.browsing = Math.max(0, this.browsing - 1);
    if (this.browsing) return;
    clearInterval(this.listTimer);
    clearInterval(this.pingTimer);
    this.listTimer = 0;
    this.pingTimer = 0;
    for (const conn of this.probes.values()) closeConn(conn);
    this.probes.clear();
  }

  /** «Aggiorna Lista»: chiede l'elenco a tutti i canali e misura il ping delle stanze. */
  async refresh() {
    if (this.loading) return;
    this.loading = true;
    this.emit();
    this.post({ t: 'query' });
    const restRooms = this.rest('GET');
    try {
      const ok = await this.connectHub();
      if (this.hubPeer && !this.hubPeer.destroyed) this.addRooms(this.hubList());
      else if (ok && this.hubConn) {
        send(this.hubConn, { t: 'list' });
        await sleep(700); // risposta del registro (onHubReply)
      }
    } catch (e) { /* rete assente: restano le altre schede */ }
    const fromRest = await restRooms;
    if (fromRest) this.addRooms(fromRest);
    this.loading = false;
    this.lastRefresh = Date.now();
    this.emit();
    this.pingAll();
  }

  pingAll() {
    for (const r of this.list()) {
      if (r.own) { r.ping = 0; continue; }
      this.ping(r.code);
    }
  }

  failRoom(code) {
    const r = this.rooms.get(code);
    if (!r) return;
    r.fails = (r.fails || 0) + 1;
    r.ping = null;
    this.emit();
  }

  /** Ping/pong diretto con l'host (connessione tenuta aperta mentre guardi la lista). */
  async ping(code) {
    const num = parseRoomCode(code);
    if (!num || this.pending.has(code)) return;
    const peer = await this.ensurePeer();
    if (!peer) return;
    let conn = this.probes.get(code);
    if (!conn || (!conn.open && conn.sfpReady)) {
      if (this.probes.size >= PROBE_MAX) return;
      try {
        conn = peer.connect(PEER_PREFIX + num, { reliable: true, serialization: 'json' });
      } catch (e) {
        return;
      }
      this.probes.set(code, conn);
      conn.on('open', () => { conn.sfpReady = true; this.sendPing(code, conn); });
      conn.on('data', (msg) => this.onPong(code, msg));
      conn.on('close', () => { if (this.probes.get(code) === conn) this.probes.delete(code); });
      conn.on('error', () => { if (this.probes.get(code) === conn) this.probes.delete(code); this.failRoom(code); });
      // Nessuna risposta entro il tempo: la stanza non è raggiungibile
      setTimeout(() => { if (!conn.open && this.probes.get(code) === conn) { this.probes.delete(code); closeConn(conn); this.failRoom(code); } }, PING_TIMEOUT_MS);
      return;
    }
    if (conn.open) this.sendPing(code, conn);
  }

  sendPing(code, conn) {
    const ts = now();
    this.pending.set(code, { ts });
    send(conn, { t: 'ping', ts, v: MP_PROTO });
    setTimeout(() => {
      const p = this.pending.get(code);
      if (p && p.ts === ts) { this.pending.delete(code); this.failRoom(code); }
    }, PING_TIMEOUT_MS);
  }

  onPong(code, msg) {
    if (!msg || msg.t !== 'pong') return;
    const p = this.pending.get(code);
    if (!p || p.ts !== msg.ts) return;
    this.pending.delete(code);
    const rtt = Math.max(1, Math.round(now() - p.ts));
    const r = this.rooms.get(code);
    if (!r) return;
    // L'host risponde anche con i dati aggiornati (giocatori, città); una stanza diventata privata sparisce
    if (msg.room === null) { this.rooms.delete(code); this.emit(); return; }
    const fresh = sanitizeRoom(msg.room);
    if (fresh && fresh.code === code) Object.assign(r, fresh);
    r.ping = r.ping == null ? rtt : Math.round(r.ping * 0.5 + rtt * 0.5);
    r.fails = 0;
    r.seen = Date.now();
    this.emit();
  }

  shutdown() {
    this.unpublish();
    this.stopBrowsing();
    for (const p of [this.peer, this.hubPeer]) { if (p) { try { p.destroy(); } catch (e) { /* già chiuso */ } } }
    this.peer = null;
    this.hubPeer = null;
    this.hubConn = null;
  }
}

export const lobby = new LobbyService();

/** Colore del ping: 'good' < 60 ms, 'mid' < 120 ms, 'bad' oltre. */
export function pingClass(ms) {
  if (ms == null) return 'none';
  return ms < 60 ? 'good' : ms < 120 ? 'mid' : 'bad';
}
