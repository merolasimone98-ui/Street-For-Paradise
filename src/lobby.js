// Multiplayer: lobby pubblica «zero-config» (nessun server nostro, nessuna chiave API: funziona su GitHub Pages così com'è).
// Scoperta delle stanze PUBBLICHE solo con PeerJS (già usato dal multiplayer) più un canale locale:
//  1. Coordinatore Lista eletto: id fissi sul server PeerJS pubblico (LOBBY_DIRECTORY_IDS, «sfp-lobby-directory-1…3»).
//     Chi cerca l'elenco si collega a sfp-lobby-directory-1; se quell'id è libero lo prende lui in background e diventa il
//     coordinatore (tiene il registro finché la sua pagina resta aperta). Se l'id 1 è occupato ma non risponde (pagina
//     chiusa male, id ancora trattenuto dal server) si passa al 2 e poi al 3. Se il coordinatore esce, chi era collegato
//     lo nota (connessione chiusa) e dopo un attimo ripete l'elezione: il primo che trova l'id libero subentra e gli host
//     ripubblicano le stanze al heartbeat successivo. Un coordinatore su un id di riserva (2 o 3) controlla ogni 30 s se
//     l'id 1 risponde di nuovo e in quel caso cede il posto, così tutti tornano sullo stesso elenco.
//  2. BroadcastChannel «sfp-lobby»: le schede aperte sullo stesso browser/dispositivo si vedono subito.
// Ogni stanza pubblica manda un heartbeat ogni HEARTBEAT_MS (8 s) con room_code, peer_id, host_account, country_code,
// country_name, city, players_count, max_players e host_ping (ping misurato dall'host stesso: media verso i suoi ospiti,
// oppure verso il Coordinatore Lista); le stanze senza heartbeat da ROOM_TTL_MS (20 s) spariscono.
// Chi guarda la lista verifica il ping con pacchetti ping/pong diretti verso l'host: la riga mostra quel valore e, finché
// non è misurato, l'host_ping dichiarato.
// Le stanze PRIVATE non vengono mai inviate al registro né al canale: ci si entra solo con il codice SFP-XXXX.
// Il ping è misurato con pacchetti ping/pong diretti (WebRTC, PeerJS) verso l'host di ogni stanza in elenco.
import { loadPeerJS, openPeer, cleanText, parseRoomCode, formatRoomCode, PEER_PREFIX, MP_MAX_PLAYERS, MP_NAME_MAX, MP_PROTO } from './multiplayer.js';

/** Id fissi del Coordinatore Lista, in ordine di elezione. */
export const LOBBY_DIRECTORY_IDS = ['sfp-lobby-directory-1', 'sfp-lobby-directory-2', 'sfp-lobby-directory-3'];
export const HEARTBEAT_MS = 8000;
export const ROOM_TTL_MS = 20000;
const LIST_REFRESH_MS = 8000;
const PING_EVERY_MS = 3000;
const PING_TIMEOUT_MS = 6000;
const HUB_CONNECT_MS = 5000;
const HUB_RECHECK_MS = 30000; // coordinatore su un id di riserva: ogni quanto si controlla se l'id 1 è tornato
const HUB_MAX_ROOMS = 300;
const PROBE_MAX = 16;
const PREFS_KEY = 'sfp_lobby_v1';

/* =====================================================================
   Paesi (bandiere SVG: le bandiere emoji su Windows si vedono come lettere)
   ===================================================================== */
const svg = (body) => `<svg viewBox="0 0 30 20" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${body}</svg>`;
export const COUNTRIES = {
  it: { name: 'Italia', emoji: '🇮🇹', flag: svg('<rect width="10" height="20" fill="#009246"/><rect x="10" width="10" height="20" fill="#fff"/><rect x="20" width="10" height="20" fill="#ce2b37"/>') },
  gb: { name: 'UK', emoji: '🇬🇧', flag: svg('<rect width="30" height="20" fill="#012169"/><path d="M0 0L30 20M30 0L0 20" stroke="#fff" stroke-width="4"/><path d="M0 0L30 20M30 0L0 20" stroke="#c8102e" stroke-width="1.6"/><path d="M15 0V20M0 10H30" stroke="#fff" stroke-width="6"/><path d="M15 0V20M0 10H30" stroke="#c8102e" stroke-width="3.4"/>') },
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

/**
 * Stanza ricevuta dalla rete (formato del heartbeat: room_code, peer_id, host_account, country_code, country_name, city,
 * players_count, max_players, host_ping, v). Solo campi noti, testi ripuliti, numeri nei limiti; l'id PeerJS è sempre quello
 * del codice (mai un id arbitrario). Ritorna il formato interno { code, peer, host, country, city, players, max, hostPing, v }
 * oppure null se non è valida.
 */
function cleanPing(v) {
  if (v == null || v === '') return null;
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 && n <= 9999 ? Math.max(1, n) : null;
}

export function sanitizeRoom(r) {
  if (!r || typeof r !== 'object') return null;
  const num = parseRoomCode(r.room_code ?? r.code);
  if (!num) return null;
  const max = Math.max(2, Math.min(MP_MAX_PLAYERS, Math.round(Number(r.max_players ?? r.max)) || MP_MAX_PLAYERS));
  const country = String(r.country_code ?? r.country ?? '').toLowerCase();
  return {
    code: formatRoomCode(num),
    peer: PEER_PREFIX + num,
    host: cleanText(r.host_account ?? r.host, MP_NAME_MAX) || 'Giocatore',
    country: COUNTRIES[country] ? country : 'xx',
    city: cleanText(r.city, 40),
    players: Math.max(1, Math.min(max, Math.round(Number(r.players_count ?? r.players)) || 1)),
    max,
    hostPing: cleanPing(r.host_ping ?? r.hostPing),
    v: Number(r.v) || 0,
  };
}

/** Formato del heartbeat inviato in rete (registro, BroadcastChannel, pong). */
export function wireRoom(r) {
  const room = sanitizeRoom(r);
  if (!room) return null;
  return {
    room_code: room.code,
    peer_id: room.peer,
    host_account: room.host,
    country_code: room.country,
    country_name: countryOf(room.country).name,
    city: room.city,
    players_count: room.players,
    max_players: room.max,
    host_ping: room.hostPing,
    v: room.v,
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => performance.now();
const jitter = (a, b) => a + Math.random() * (b - a);
function send(conn, msg) {
  if (!conn || !conn.open) return;
  try { conn.send(msg); } catch (e) { /* connessione in chiusura */ }
}
function closeConn(conn) {
  try { conn.close(); } catch (e) { /* già chiusa */ }
}
function destroyPeer(p) {
  try { p.destroy(); } catch (e) { /* già chiuso */ }
}

/* =====================================================================
   Servizio lobby (uno per tutta l'app)
   ===================================================================== */
class LobbyService {
  constructor() {
    this.rooms = new Map(); // code → { ...room, seen, ping, fails, own }
    this.listeners = new Set();
    this.published = null; // () => room (solo stanze pubbliche ospitate da questa pagina)
    this.publishTimer = 0;
    this.browsing = 0; // pannelli che stanno guardando la lista
    this.listTimer = 0;
    this.pingTimer = 0;
    this.loading = false;
    this.lastRefresh = 0;
    this.peer = null; // peer anonimo per registro (come cliente) e ping
    this.peerOpening = null;
    this.hubConn = null; // connessione al Coordinatore Lista
    this.hubConnIndex = -1;
    this.hubRtt = null; // ping (ms) di questa pagina verso il Coordinatore Lista, misurato a ogni heartbeat
    this.hubConnecting = null;
    this.hubPeer = null; // questa pagina è il Coordinatore Lista
    this.hubIndex = -1; // indice in LOBBY_DIRECTORY_IDS dell'id tenuto da questa pagina
    this.hubRecheck = 0;
    this.hubWaiter = null; // { id, finish } durante un tentativo di collegamento
    this.rejoinTimer = 0;
    this.registry = new Map(); // (coordinatore) code → { room, last }
    this.probes = new Map(); // code → conn di ping
    this.pending = new Map(); // code → { ts }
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

  /** Stanze conosciute, dalla più vicina (ping) alla più lontana; scadute o irraggiungibili escluse. */
  list() {
    const t = Date.now();
    for (const [code, r] of this.rooms) if (!r.own && t - r.seen > ROOM_TTL_MS) this.rooms.delete(code);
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

  /** Stato per il pannello e per i test: 'hub' (questa pagina coordina), 'client', 'none'. */
  directoryState() {
    if (this.hubPeer && !this.hubPeer.destroyed) return { role: 'hub', id: LOBBY_DIRECTORY_IDS[this.hubIndex] };
    if (this.hubConn && this.hubConn.open) return { role: 'client', id: LOBBY_DIRECTORY_IDS[this.hubConnIndex] };
    return { role: 'none', id: null };
  }

  /** La lobby serve ancora? (stanza pubblica ospitata o pannello aperto) */
  get active() {
    return !!this.published || this.browsing > 0;
  }

  /* ---------- Peer anonimo (registro come cliente e ping) ---------- */
  async ensurePeer() {
    if (this.peer && !this.peer.destroyed && !this.peer.disconnected) return this.peer;
    if (this.peerOpening) return this.peerOpening;
    this.peerOpening = (async () => {
      if (this.peer && !this.peer.destroyed) destroyPeer(this.peer);
      const Peer = await loadPeerJS();
      if (!Peer) return null;
      const res = await openPeer(Peer, null);
      if (!res.peer) return null;
      const peer = res.peer;
      peer.on('error', (err) => this.onPeerError(err));
      peer.on('disconnected', () => { setTimeout(() => { if (!peer.destroyed && peer.disconnected) { try { peer.reconnect(); } catch (e) { /* riprova più tardi */ } } }, 2000); });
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
    // L'id del coordinatore cercato è libero: lo si può prendere (vedi connectHub)
    const w = this.hubWaiter;
    if (w && msg.includes(w.id)) w.finish('missing');
    // Una stanza dell'elenco non risponde più
    for (const [code, conn] of this.probes) {
      if (msg.includes(conn.peer)) {
        this.probes.delete(code);
        this.failRoom(code);
      }
    }
  }

  /* ---------- Coordinatore Lista (elezione) ---------- */
  /**
   * Prova a collegarsi al coordinatore con l'id indicato.
   * 'open' = collegato · 'missing' = id libero (nessuno lo tiene) · 'timeout' = id occupato ma muto · 'fail' = rete assente.
   */
  async tryDirectory(index) {
    const id = LOBBY_DIRECTORY_IDS[index];
    const peer = await this.ensurePeer();
    if (!peer) return 'fail';
    return new Promise((resolve) => {
      let done = false;
      let conn = null;
      const finish = (v) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (this.hubWaiter && this.hubWaiter.finish === finish) this.hubWaiter = null;
        if (v !== 'open' && conn) closeConn(conn);
        resolve(v);
      };
      const timer = setTimeout(() => finish('timeout'), HUB_CONNECT_MS);
      this.hubWaiter = { id, finish };
      try {
        conn = peer.connect(id, { reliable: true, serialization: 'json' });
      } catch (e) {
        finish('fail');
        return;
      }
      conn.on('open', () => {
        if (done) { closeConn(conn); return; }
        this.useHubConn(conn, index);
        finish('open');
      });
      conn.on('error', () => finish('timeout'));
    });
  }

  useHubConn(conn, index) {
    if (this.hubConn && this.hubConn !== conn) closeConn(this.hubConn);
    this.hubConn = conn;
    this.hubConnIndex = index;
    conn.on('data', (msg) => this.onHubReply(msg));
    conn.on('close', () => {
      if (this.hubConn !== conn) return;
      this.hubConn = null;
      this.hubConnIndex = -1;
      this.onHubLost();
    });
  }

  /** Il coordinatore è uscito: dopo un attimo (tempi diversi per ogni pagina) si ripete l'elezione e si ripubblica. */
  onHubLost() {
    if (!this.active || this.rejoinTimer) return;
    this.rejoinTimer = setTimeout(async () => {
      this.rejoinTimer = 0;
      if (!this.active) return;
      const ok = await this.connectHub();
      if (!ok) { this.onHubLost(); return; }
      if (this.published) this.sendReg(this.published());
      if (this.browsing) this.refresh();
    }, jitter(300, 1800));
  }

  /** Collegamento al Coordinatore Lista; se l'id è libero questa pagina lo diventa. true se l'elenco è raggiungibile. */
  async connectHub() {
    if (this.hubPeer && !this.hubPeer.destroyed) return true;
    if (this.hubConn && this.hubConn.open) return true;
    if (this.hubConnecting) return this.hubConnecting;
    this.hubConnecting = (async () => {
      for (let i = 0; i < LOBBY_DIRECTORY_IDS.length; i++) {
        let r = await this.tryDirectory(i);
        if (r === 'open') return true;
        if (r === 'fail') return false;
        if (r === 'missing') {
          // Id libero: lo si prende in background. Se un'altra pagina è stata più veloce, ci si collega a lei.
          if (await this.becomeHub(i)) return true;
          await sleep(jitter(300, 900));
          r = await this.tryDirectory(i);
          if (r === 'open') return true;
        }
        // 'timeout': id trattenuto ma muto → si passa all'id di riserva successivo
      }
      return false;
    })();
    try {
      return await this.hubConnecting;
    } finally {
      this.hubConnecting = null;
    }
  }

  async becomeHub(index) {
    const Peer = await loadPeerJS();
    if (!Peer) return false;
    const res = await openPeer(Peer, LOBBY_DIRECTORY_IDS[index]);
    if (!res.peer) return false;
    const hub = res.peer;
    this.hubPeer = hub;
    this.hubIndex = index;
    if (this.hubConn) { const c = this.hubConn; this.hubConn = null; closeConn(c); }
    hub.on('connection', (conn) => {
      conn.on('data', (msg) => this.onHubRequest(conn, msg));
    });
    hub.on('disconnected', () => { setTimeout(() => { if (!hub.destroyed && hub.disconnected) { try { hub.reconnect(); } catch (e) { /* riprova */ } } }, 2000); });
    hub.on('close', () => { if (this.hubPeer === hub) { this.hubPeer = null; this.hubIndex = -1; this.registry.clear(); this.onHubLost(); } });
    hub.on('error', () => { /* le connessioni dei clienti restano */ });
    // Le stanze pubbliche di questa pagina entrano subito nel registro
    if (this.published) this.hubStore(this.published());
    clearInterval(this.hubRecheck);
    this.hubRecheck = index > 0 ? setInterval(() => this.recheckPrimary(), HUB_RECHECK_MS) : 0;
    return true;
  }

  /** Coordinatore su un id di riserva: se un id precedente risponde di nuovo, si cede il posto (un solo elenco per tutti). */
  async recheckPrimary() {
    if (!this.hubPeer || this.hubIndex <= 0) { clearInterval(this.hubRecheck); this.hubRecheck = 0; return; }
    for (let i = 0; i < this.hubIndex; i++) {
      if (await this.tryDirectory(i) !== 'open') continue;
      // Cede il posto: le stanze del registro si ripubblicano al prossimo heartbeat dei rispettivi host
      clearInterval(this.hubRecheck);
      this.hubRecheck = 0;
      const old = this.hubPeer;
      this.hubPeer = null;
      this.hubIndex = -1;
      this.registry.clear();
      destroyPeer(old);
      if (this.published) this.sendReg(this.published());
      return;
    }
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
    return [...this.registry.values()].map((e) => wireRoom(e.room));
  }

  /** (Coordinatore) richieste dei giochi collegati. */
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
      const num = parseRoomCode(msg.room_code ?? msg.code);
      const code = num && formatRoomCode(num);
      if (code && conn.sfpCodes && conn.sfpCodes.has(code)) this.registry.delete(code);
    } else if (msg.t === 'list') {
      send(conn, { t: 'rooms', rooms: this.hubList() });
    } else if (msg.t === 'hping') {
      // Un host misura il proprio ping verso il coordinatore
      send(conn, { t: 'hpong', ts: Number(msg.ts) || 0 });
    }
  }

  onHubReply(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'rooms' && Array.isArray(msg.rooms)) this.addRooms(msg.rooms.slice(0, HUB_MAX_ROOMS));
    else if (msg.t === 'hpong') {
      const rtt = now() - Number(msg.ts);
      if (Number.isFinite(rtt) && rtt >= 0 && rtt < 10000) this.hubRtt = this.hubRtt == null ? rtt : this.hubRtt * 0.6 + rtt * 0.4;
    }
  }

  /** Heartbeat verso il coordinatore (questa pagina o quello remoto). */
  sendReg(raw) {
    const room = wireRoom(raw);
    if (!room) return;
    if (this.hubPeer && !this.hubPeer.destroyed) this.hubStore(room);
    else if (this.hubConn && this.hubConn.open) {
      send(this.hubConn, { t: 'reg', room });
      send(this.hubConn, { t: 'hping', ts: now() }); // ping dell'host verso il coordinatore (host_ping del prossimo heartbeat)
    } else this.connectHub().then((ok) => { if (ok && this.published) this.sendReg(this.published()); });
  }

  /* ---------- BroadcastChannel (schede dello stesso browser) ---------- */
  onChannel(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'reg' && msg.room) this.addRooms([msg.room]);
    else if (msg.t === 'unreg') {
      const num = parseRoomCode(msg.room_code ?? msg.code);
      if (num && this.rooms.delete(formatRoomCode(num))) this.emit();
    } else if (msg.t === 'query' && this.published) {
      const room = wireRoom(this.published());
      if (room) this.post({ t: 'reg', room });
    }
  }

  post(msg) {
    if (!this.channel) return;
    try { this.channel.postMessage(msg); } catch (e) { /* canale chiuso */ }
  }

  /* ---------- Pubblicazione (solo stanze pubbliche) ---------- */
  /** getRoom: () => stanza (vedi sanitizeRoom). Heartbeat ogni 8 s finché non si chiama unpublish. */
  publish(getRoom) {
    this.unpublish();
    this.published = getRoom;
    const beat = () => {
      if (this.published !== getRoom) return;
      const room = wireRoom(getRoom());
      if (!room) return;
      this.addRooms([room], true);
      this.post({ t: 'reg', room });
      this.sendReg(room);
    };
    beat();
    this.publishTimer = setInterval(beat, HEARTBEAT_MS);
  }

  /** Aggiorna subito i dati pubblicati (giocatori, città) senza aspettare il prossimo heartbeat. */
  touch() {
    if (!this.published) return;
    const room = wireRoom(this.published());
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
    this.post({ t: 'unreg', room_code: room.code });
    send(this.hubConn, { t: 'unreg', room_code: room.code });
    this.emit();
  }

  /* ---------- Lista e ping ---------- */
  /** Il pannello multiplayer guarda la lista: aggiornamento subito, poi ogni 8 s, ping ogni 3 s. */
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

  /** «Aggiorna»: chiede l'elenco al coordinatore e alle altre schede, poi misura il ping delle stanze. */
  async refresh() {
    if (this.loading) return;
    this.loading = true;
    this.emit();
    this.post({ t: 'query' });
    try {
      const ok = await this.connectHub();
      if (this.hubPeer && !this.hubPeer.destroyed) this.addRooms(this.hubList());
      else if (ok && this.hubConn) {
        send(this.hubConn, { t: 'list' });
        await sleep(700); // risposta del coordinatore (onHubReply)
      }
    } catch (e) { /* rete assente: restano le altre schede */ }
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
    // L'host risponde anche con i dati aggiornati (giocatori, città, host_ping); una stanza diventata privata sparisce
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
    clearInterval(this.hubRecheck);
    clearTimeout(this.rejoinTimer);
    this.hubRecheck = 0;
    this.rejoinTimer = 0;
    for (const p of [this.peer, this.hubPeer]) if (p) destroyPeer(p);
    this.peer = null;
    this.hubPeer = null;
    this.hubIndex = -1;
    this.hubConn = null;
  }
}

export const lobby = new LobbyService();

/** Colore del ping: 'good' < 60 ms, 'mid' < 120 ms, 'bad' oltre. */
export function pingClass(ms) {
  if (ms == null) return 'none';
  return ms < 60 ? 'good' : ms < 120 ? 'mid' : 'bad';
}
