// Multiplayer Free-Roam con Codice Stanza: PeerJS (WebRTC) caricato da CDN, rete a stella Host → Client (2-20 giocatori).
// Il servizio vive per tutta la sessione dell'app: sopravvive ai cambi di città, ai viaggi e al ritorno al menu principale.
// Se PeerJS non si carica o la connessione cade, la partita in singolo continua senza errori.
// L'host fa da ripetitore: riceve stato, chat e clacson di ogni ospite e li inoltra agli altri. Con molti giocatori lo stato
// parte a pacchetti (uno per ospite ogni ~50 ms) e chi è lontano o in un'altra zona arriva più di rado (interesse per distanza).
// Gli eventi di gioco ('ev': ristorante, taxi condiviso, sfide sportive) passano dall'host verso i destinatari scelti.
// Parte 3D (avatar, veicoli, targhette, fumetti) in remoteplayers.js; pannello e chat in mpui.js.

import { currentUser, accountTag } from './auth.js';
import { lobby, COUNTRIES, countryOf } from './lobby.js';
export const MP_MAX_PLAYERS = 20;
export const MP_SEND_HZ = 15;
/** Frequenza di invio dello stato: 15 Hz fino a 8 giocatori, 12 Hz fino a 14, 10 Hz oltre (rete a stella fino a 20). */
export function mpSendHz(players) {
  return players > 14 ? 10 : players > 8 ? 12 : MP_SEND_HZ;
}
/** Ritardo dell'interpolazione (ms): sempre almeno due pacchetti nel buffer anche a frequenza ridotta. */
export function mpInterpDelay(players) {
  return Math.max(150, Math.round(2200 / mpSendHz(players)));
}
export const MP_CHAT_MAX = 120;
export const MP_NAME_MAX = 16;
// Case degli amici nati nella città della stanza: una per ospite (l'host ha la sua casa di famiglia)
export const MP_HOME_SLOTS = MP_MAX_PLAYERS - 1;
// Posti dei passeggeri: 1 = accanto al guidatore (o dietro al pilota in sella), 2-3 = sedili posteriori
export const MP_SEATS_MAX = 3;

const PROTO = 3; // 3: stanze da 20, stato a pacchetti ('S'), eventi di gioco ('ev')
export const MP_PROTO = PROTO;
// Prefisso degli id PeerJS: il codice SFP-4821 diventa «street-for-paradise-room-4821» sul server di segnalazione
export const PEER_PREFIX = 'street-for-paradise-room-';
const PROBE_MAX = 24; // connessioni di ping dalla lista delle stanze pubbliche accettate insieme
const PROBE_LIFE_MS = 180000;
const PEERJS_URLS = [
  'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js',
  'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js',
];
const KEEPALIVE_MS = 1000;
// Inoltro dello stato dall'host: pacchetti ogni RELAY_MS; chi è lontano (oltre RELAY_NEAR m), in un altro edificio
// o in un'altra città riceve gli aggiornamenti più di rado (bastano per minimappa e mappa)
const RELAY_MS = 50;
const RELAY_BATCH = 24;
const RELAY_NEAR = 320;
const RELAY_FAR_MS = 250;
const RELAY_AREA_MS = 500;
const RELAY_WORLD_MS = 1000;
const EVENT_MAX_JSON = 2000;
const EVENT_RATE = 40; // eventi al secondo per ospite (oltre si scartano)
const TIMEOUT_MS = 15000;
const CONNECT_TIMEOUT_MS = 15000;
const CLOCK_EVERY_MS = 4000;
const CHAT_KEEP = 60;
const NAME_KEY = 'sfp_mp_v1';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => performance.now();

/** Testo libero ricevuto dalla rete o digitato: niente caratteri di controllo, spazi compattati, lunghezza massima. */
export function cleanText(s, max) {
  return String(s ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export function cleanName(s) {
  return cleanText(s, MP_NAME_MAX) || 'Giocatore';
}

export const formatRoomCode = (num) => `SFP-${num}`;

/** Accetta «SFP-4821», «sfp 4821» o «4821». */
export function parseRoomCode(s) {
  const m = String(s || '').toUpperCase().replace(/\s+/g, '').match(/^(?:SFP-?)?(\d{4})$/);
  return m ? m[1] : null;
}

const clampInt = (v, a, b) => (Number.isFinite(v) ? Math.max(a, Math.min(b, Math.round(v))) : a);
const finiteHour = (h) => (Number.isFinite(h) ? ((h % 24) + 24) % 24 : null);
/** Giorno di calendario dell'host (orari condivisi come i treni): intero da 1 a 100.000, altrimenti null. */
const finiteDay = (d) => (Number.isInteger(d) && d >= 1 && d <= 100000 ? d : null);
const safeId = (v, max = 32) => (typeof v === 'string' && v.length <= max && /^[A-Za-z0-9_]+$/.test(v) ? v : null);
const FAMILY_IDS = new Set(['rich', 'middle', 'worker', 'poor']);
/** Casa assegnata dall'host a un ospite (0 … MP_HOME_SLOTS − 1), altrimenti null. */
const homeSlot = (v) => (Number.isInteger(v) && v >= 0 && v < MP_HOME_SLOTS ? v : null);

/** Dati del personaggio per gli amici: nome completo, città natale e famiglia (per la sua casa nella stanza). */
function cleanChar(d) {
  return {
    cn: cleanText(d && d.cn, 40),
    hc: (d && safeId(d.hc)) || '',
    fam: d && FAMILY_IDS.has(d.fam) ? d.fam : '',
  };
}

const OUTFIT_SLOTS = ['shirt', 'pants', 'shoes', 'cap', 'bracelet', 'ring', 'glasses'];

/** Aspetto ricevuto dalla rete: solo campi noti, numeri finiti e id semplici (gli abiti sconosciuti vengono ignorati). */
export function sanitizeLook(l) {
  if (!l || typeof l !== 'object') return null;
  const c = l.c && typeof l.c === 'object' ? l.c : {};
  const col = (v, d) => (Number.isFinite(v) ? (v >>> 0) & 0xffffff : d);
  const outfit = {};
  if (l.o && typeof l.o === 'object') for (const k of OUTFIT_SLOTS) { const v = safeId(l.o[k]); if (v) outfit[k] = v; }
  return {
    c: {
      height: Number.isFinite(c.height) ? Math.min(2.1, Math.max(1.4, c.height)) : 1.76,
      sex: c.sex === 'f' ? 'f' : 'm',
      skin: col(c.skin, 0xd29f78),
      hair: col(c.hair, 0x2e1f15),
      hairStyle: safeId(c.hairStyle, 16),
      beard: !!c.beard,
    },
    o: outfit,
    u: l.u === 'mechanic' ? 'mechanic' : null,
  };
}

/** Parametri della città dell'host (stesso seme → stessa città, edifici e collisioni comprese). */
function sanitizeWorld(w) {
  if (!w || typeof w !== 'object' || !safeId(w.city) || !Number.isFinite(w.seed)) return null;
  const seed = w.seed >>> 0;
  return {
    key: `${w.city}:${seed}`,
    city: w.city,
    seed,
    familyId: safeId(w.familyId) || '',
    surname: cleanText(w.surname, 40),
    abroad: !!w.abroad,
    cityName: cleanText(w.cityName, 40),
  };
}

function sanitizeSpawn(s) {
  if (!s || typeof s !== 'object') return null;
  const ok = (v) => Number.isFinite(v) && Math.abs(v) < 6000;
  if (!ok(s.x) || !ok(s.z)) return null;
  return { x: s.x, y: ok(s.y) ? s.y : 0, z: s.z, f: Number.isFinite(s.f) ? s.f : 0 };
}

function parkedMsg(msg) {
  if (typeof msg.w !== 'string' || msg.w.length > 48 || !Array.isArray(msg.list)) return null;
  return { w: msg.w, list: msg.list.slice(0, MP_PARKED_MAX) };
}

function send(conn, msg) {
  if (!conn || !conn.open) return;
  try { conn.send(msg); } catch (e) { /* connessione in chiusura */ }
}

/** Tipo di un evento di gioco: poche lettere minuscole. */
function cleanKind(k) {
  return typeof k === 'string' && /^[a-z]{2,12}$/.test(k) ? k : null;
}

/** Dati di un evento: solo un oggetto JSON piccolo (copiato: niente prototipi o funzioni). */
function cleanData(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  try {
    const s = JSON.stringify(d);
    if (!s || s.length > EVENT_MAX_JSON) return null;
    return JSON.parse(s);
  } catch (e) {
    return null;
  }
}

function closeSoon(conn) {
  setTimeout(() => { try { conn.close(); } catch (e) { /* già chiusa */ } }, 400);
}

function errorText(type, code) {
  switch (type) {
    case 'peer-unavailable': return `Stanza ${code} non trovata: controlla il codice.`;
    case 'network':
    case 'socket-error':
    case 'socket-closed':
    case 'server-error':
    case 'disconnected': return 'Server multiplayer non raggiungibile: controlla la connessione e riprova.';
    case 'browser-incompatible':
    case 'webrtc': return 'Questo browser non supporta il multiplayer (WebRTC).';
    case 'timeout': return 'Nessuna risposta dal server multiplayer: riprova tra poco.';
    default: return 'Errore di connessione: riprova.';
  }
}

/* ---------- PeerJS da CDN (tag async in index.html, con riserva su un secondo CDN) ---------- */
function peerCtor() {
  const g = window;
  const P = g.Peer || (g.peerjs && (g.peerjs.Peer || (g.peerjs.default && g.peerjs.default.Peer) || g.peerjs.default));
  return typeof P === 'function' ? P : null;
}

function injectScript(url) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = url;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { s.remove(); reject(new Error('load')); };
    document.head.appendChild(s);
  });
}

let peerLoading = null;
export function loadPeerJS() {
  if (peerCtor()) return Promise.resolve(peerCtor());
  if (!peerLoading) {
    peerLoading = (async () => {
      // Lo script di index.html (async) potrebbe essere ancora in arrivo
      for (let i = 0; i < 25 && !peerCtor(); i++) await sleep(120);
      for (const url of PEERJS_URLS) {
        if (peerCtor()) break;
        try { await injectScript(url); } catch (e) { /* si prova il CDN successivo */ }
      }
      const P = peerCtor();
      if (!P) peerLoading = null; // si potrà riprovare più tardi
      return P;
    })();
  }
  return peerLoading;
}

/** Apre un peer sul server di segnalazione: { peer } oppure { error: tipo }. */
export function openPeer(Peer, id) {
  return new Promise((resolve) => {
    let peer;
    try {
      peer = id ? new Peer(id, { debug: 0 }) : new Peer({ debug: 0 });
    } catch (e) {
      resolve({ error: 'browser-incompatible' });
      return;
    }
    let done = false;
    let timer = null;
    const finish = (r) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      peer.off('open', onOpen);
      peer.off('error', onError);
      resolve(r);
    };
    const onOpen = () => finish({ peer });
    const onError = (err) => {
      try { peer.destroy(); } catch (e) { /* già chiuso */ }
      finish({ error: (err && err.type) || 'error' });
    };
    timer = setTimeout(() => onError({ type: 'timeout' }), CONNECT_TIMEOUT_MS);
    peer.on('open', onOpen);
    peer.on('error', onError);
  });
}

/** Nickname salvato (con il personaggio per cui era stato scelto: un'altra vita riparte dal suo nome). */
function loadSavedName() {
  try {
    const d = JSON.parse(localStorage.getItem(NAME_KEY) || 'null');
    if (!d || typeof d.name !== 'string') return { name: '', char: '', acct: '' };
    return {
      name: cleanText(d.name, MP_NAME_MAX),
      char: typeof d.char === 'string' ? d.char.slice(0, 80) : '',
      acct: typeof d.acct === 'string' ? d.acct.slice(0, 16).toLowerCase() : '',
    };
  } catch (e) {
    return { name: '', char: '', acct: '' };
  }
}

/** Chiave del personaggio per il nickname salvato. */
export function characterKey(c) {
  return c ? `${c.name}|${c.surname}|${c.birthYear}`.slice(0, 80) : '';
}

/** Mezzi parcheggiati di un giocatore (lista «pk»): solo campi noti, al massimo 12. */
export const MP_PARKED_MAX = 12;

/* =====================================================================
   Servizio multiplayer (uno per tutta l'app)
   ===================================================================== */
class MultiplayerService {
  constructor() {
    this.status = 'off'; // 'off' | 'loading' | 'opening' | 'joining' | 'hosting' | 'joined' | 'error'
    this.statusText = 'Non connesso';
    this.role = null; // 'host' | 'guest'
    this.code = null; // «SFP-4821»
    this.selfId = null; // 'h' per l'host, 'g1', 'g2'… per gli ospiti
    this.peers = new Map(); // id → { id, name, look, lvl, host, buffer, off, last, lastSeen, conn }
    this.chat = [];
    this.world = null; // città dell'host (parametri per costruirla uguale)
    this.spawn = null; // punto di comparsa accanto all'host
    this.clockHour = null; // ora di gioco dell'host
    this.clockDay = null; // giorno di calendario dell'host (stessi treni in stazione per tutta la stanza)
    this.game = null; // partita in corso (null nei menu)
    this.profile = { look: null, lvl: 0, cn: '', hc: '', fam: '' };
    this.selfSlot = null; // casa assegnata dall'host a questo ospite (stessa città natale della stanza)
    this.clockFestive = null; // domenica o festa nel calendario dell'host (chiese con gli stessi fedeli per tutti)
    this.selfAcc = ''; // impronta dell'account dell'host (stesso account due volte nella stanza = stesso salvataggio)
    const saved = loadSavedName();
    this.name = saved.name;
    this.nameChar = saved.char; // personaggio per cui è stato scelto il nickname
    this.nameAcct = saved.acct; // account con cui è stato scelto (minuscolo)
    this.handlers = {};
    this.peer = null;
    this.hostConn = null;
    this.session = 0;
    this.nextGuest = 1;
    this.lastChatAt = 0;
    this.lastClock = 0;
    this.timer = null;
    this.relayTimer = null;
    this.relayQ = []; // stati da inoltrare agli ospiti (host)
    this.relayStart = 0;
    this.joinFromMenu = false; // l'ospite ha chiesto di entrare dal menu principale
    window.addEventListener('pagehide', () => { if (this.role) this.leave('closed'); });
  }

  /* ---------- Eventi: 'status' | 'roster' | 'chat' | 'world' | 'clock' | 'horn' | 'parked' | 'left' | 'event' ---------- */
  on(ev, fn) {
    (this.handlers[ev] || (this.handlers[ev] = new Set())).add(fn);
    return () => this.handlers[ev].delete(fn);
  }

  emit(ev, arg) {
    for (const fn of [...(this.handlers[ev] || [])]) {
      try { fn(arg); } catch (e) { console.error('[Multiplayer]', e); }
    }
  }

  get inRoom() {
    return this.role === 'host' || (this.role === 'guest' && this.status === 'joined');
  }

  get busy() {
    return this.status === 'loading' || this.status === 'opening' || this.status === 'joining';
  }

  get playerCount() {
    return this.inRoom ? this.peers.size + 1 : 0;
  }

  hostName() {
    if (this.role === 'host') return this.name;
    const h = this.peers.get('h');
    return h ? h.name : '';
  }

  setStatus(status, text) {
    this.status = status;
    this.statusText = text;
    this.emit('status');
  }

  fail(text) {
    this.session++;
    this.teardown();
    this.setStatus('error', text);
    this.emit('roster');
    return false;
  }

  /**
   * Nickname da proporre: con un account connesso il suo nome utente, salvo un nickname scelto con lo stesso account
   * (e lo stesso personaggio); senza account quello scelto per questo personaggio, altrimenti il nome del personaggio.
   */
  defaultName(character) {
    const key = characterKey(character);
    const acct = currentUser();
    if (acct) {
      if (this.name && this.nameAcct === acct.toLowerCase() && (!character || this.nameChar === key)) return this.name;
      return cleanName(acct);
    }
    if (this.name && (!character || this.nameChar === key)) return this.name;
    return character ? cleanText(character.name, MP_NAME_MAX) : this.name;
  }

  setName(name, character = null) {
    this.name = cleanName(name);
    if (character) this.nameChar = characterKey(character);
    const acct = currentUser();
    this.nameAcct = acct ? acct.toLowerCase() : '';
    try { localStorage.setItem(NAME_KEY, JSON.stringify({ name: this.name, char: this.nameChar || '', acct: this.nameAcct })); } catch (e) { /* storage pieno o bloccato */ }
  }

  /* ---------- Profilo (nome, aspetto, Livello Aura) ---------- */
  selfProfile() {
    const p = this.profile;
    return { id: this.selfId, name: this.name, look: p.look, lvl: p.lvl, host: this.role === 'host', cn: p.cn, hc: p.hc, fam: p.fam, slot: this.role === 'host' ? null : this.selfSlot };
  }

  profileOf(rec) {
    return { id: rec.id, name: rec.name, look: rec.look, lvl: rec.lvl, host: !!rec.host, cn: rec.cn, hc: rec.hc, fam: rec.fam, slot: rec.slot };
  }

  makeRecord(id, data = {}) {
    return {
      id, name: cleanName(data.name), look: sanitizeLook(data.look), lvl: clampInt(data.lvl, 0, 100), host: !!data.host || id === 'h',
      ...cleanChar(data), slot: homeSlot(data.slot),
      buffer: [], off: null, last: null, lastSeen: now(), conn: null,
    };
  }

  /** fromHost: la casa assegnata arriva solo dall'host (un ospite non può sceglierla da sé). */
  applyProfile(rec, msg, fromHost = false) {
    if (msg.name !== undefined) rec.name = cleanName(msg.name);
    if (msg.look !== undefined) rec.look = sanitizeLook(msg.look);
    if (msg.lvl !== undefined) rec.lvl = clampInt(msg.lvl, 0, 100);
    if (msg.cn !== undefined || msg.hc !== undefined || msg.fam !== undefined) Object.assign(rec, cleanChar({ cn: rec.cn, hc: rec.hc, fam: rec.fam, ...msg }));
    if (fromHost && msg.slot !== undefined) rec.slot = homeSlot(msg.slot);
  }

  /** Aspetto, livello e dati del proprio personaggio (inviati solo se cambiano). */
  setProfile({ look, lvl, cn = '', hc = '', fam = '' }) {
    const next = { look: sanitizeLook(look), lvl: clampInt(lvl, 0, 100), ...cleanChar({ cn, hc, fam }) };
    if (JSON.stringify(next) === JSON.stringify(this.profile)) return;
    this.profile = next;
    this.sendProfile();
  }

  sendProfile() {
    if (!this.inRoom) return;
    const p = this.profile;
    const msg = { t: 'prof', id: this.selfId, name: this.name, look: p.look, lvl: p.lvl, cn: p.cn, hc: p.hc, fam: p.fam };
    if (this.role === 'host') this.broadcast(msg);
    else send(this.hostConn, msg);
  }

  /**
   * Host: nickname unico nella stanza (senza distinguere maiuscole e minuscole): un doppione riceve « 2», « 3»…
   * exceptId = giocatore a cui si assegna il nome (il suo nome attuale non conta come doppione).
   */
  uniqueName(name, exceptId) {
    const base = cleanName(name);
    const taken = new Set();
    if (exceptId !== this.selfId) taken.add(String(this.name || '').toLowerCase());
    for (const r of this.peers.values()) if (r.id !== exceptId) taken.add(String(r.name || '').toLowerCase());
    if (!taken.has(base.toLowerCase())) return base;
    for (let n = 2; n < 100; n++) {
      const suffix = ` ${n}`;
      const cand = `${base.slice(0, MP_NAME_MAX - suffix.length).trim()}${suffix}`;
      if (!taken.has(cand.toLowerCase())) return cand;
    }
    return base;
  }

  /** Host: prima casa libera per un nuovo ospite (ognuna resta sua finché è nella stanza). */
  freeHomeSlot() {
    const used = new Set([...this.peers.values()].map((r) => r.slot).filter((s) => s != null));
    for (let s = 0; s < MP_HOME_SLOTS; s++) if (!used.has(s)) return s;
    return null;
  }

  /** Orologio dell'host per gli ospiti: ora, giorno e domenica/festa (chiese uguali per tutti). */
  clockMsg() {
    const g = this.game;
    return { t: 'clock', h: +g.hour.toFixed(4), d: g.day, fe: g.festiveToday() ? 1 : 0 };
  }

  /* ---------- Crea stanza (host) ---------- */
  /**
   * opts.visibility: 'public' (nella lista delle stanze pubbliche e con il codice) | 'private' (solo con il codice);
   * opts.country: paese dell'host (COUNTRIES di lobby.js); opts.city: città in gioco se l'host è ancora nel menu.
   */
  async host(name, character = null, opts = {}) {
    if (this.role || this.busy) return false;
    this.setName(name, character);
    this.selfAcc = accountTag();
    this.visibility = opts.visibility === 'private' ? 'private' : 'public';
    this.country = typeof opts.country === 'string' ? opts.country : 'xx';
    this.hostCity = cleanText(opts.city, 40);
    const session = ++this.session;
    this.setStatus('loading', 'Caricamento del servizio multiplayer…');
    const Peer = await loadPeerJS();
    if (session !== this.session) return false;
    if (!Peer) return this.fail('Servizio multiplayer non disponibile: impossibile caricare PeerJS (controlla la connessione).');
    for (let attempt = 0; attempt < 6; attempt++) {
      const num = String(1000 + Math.floor(Math.random() * 9000));
      this.setStatus('opening', 'Creazione della stanza…');
      const res = await openPeer(Peer, PEER_PREFIX + num);
      if (session !== this.session) {
        if (res.peer) res.peer.destroy();
        return false;
      }
      if (res.peer) {
        this.peer = res.peer;
        this.role = 'host';
        this.selfId = 'h';
        this.code = formatRoomCode(num);
        this.chat = [];
        this.nextGuest = 1;
        this.bindHostPeer(res.peer, session);
        this.startTimer();
        this.probes = 0;
        this.setStatus('hosting', this.visibility === 'public'
          ? `Stanza pubblica ${this.code} aperta: è nella lista delle stanze e si entra anche con il codice.`
          : `Stanza privata ${this.code} aperta: si entra solo con il codice, condividilo con gli amici.`);
        this.addSystem(this.name, 'ha aperto la stanza');
        if (this.game) this.publishWorld();
        // Solo le stanze pubbliche finiscono nella lista: quelle private non vengono mai annunciate
        if (this.visibility === 'public') lobby.publish(() => this.lobbyRoom());
        this.emit('roster');
        return true;
      }
      // Codice già usato da un'altra stanza: se ne genera un altro
      if (res.error !== 'unavailable-id') return this.fail(errorText(res.error, formatRoomCode(num)));
    }
    return this.fail('Impossibile creare la stanza: riprova.');
  }

  /**
   * Heartbeat della stanza per la lista pubblica (null se non è una stanza pubblica aperta da questa pagina):
   * room_code, peer_id, host_account (account di auth.js, altrimenti il nickname), country_code, country_name, city,
   * players_count, max_players. Le stanze private non lo producono mai, quindi non arrivano al registro.
   */
  lobbyRoom() {
    if (this.role !== 'host' || !this.code || this.visibility !== 'public') return null;
    const num = parseRoomCode(this.code);
    const country = COUNTRIES[this.country] ? this.country : 'xx';
    return {
      room_code: this.code,
      peer_id: PEER_PREFIX + num,
      host_account: cleanText(currentUser() || this.name, MP_NAME_MAX),
      country_code: country,
      country_name: countryOf(country).name,
      city: (this.world && this.world.cityName) || this.hostCity || '',
      players_count: this.playerCount,
      max_players: MP_MAX_PLAYERS,
      host_ping: this.hostPing(),
      v: PROTO,
    };
  }

  /**
   * Ping dell'host misurato dall'host stesso (ms, arrotondato): media dei ping verso gli ospiti collegati; senza ospiti,
   * il ping verso il Coordinatore Lista (lobby.hubRtt). null se non è ancora stato misurato.
   */
  hostPing() {
    const list = [...this.peers.values()].map((r) => r.rtt).filter((v) => Number.isFinite(v));
    const ms = list.length ? list.reduce((a, b) => a + b, 0) / list.length : lobby.hubRtt;
    return Number.isFinite(ms) ? Math.max(1, Math.round(ms)) : null;
  }

  bindHostPeer(peer, session) {
    peer.on('connection', (conn) => {
      if (session === this.session && this.role === 'host') this.acceptGuest(conn);
      else { try { conn.close(); } catch (e) { /* già chiusa */ } }
    });
    // Server di segnalazione perso: le partite già collegate continuano (P2P); si riprova per accettare nuovi amici
    peer.on('disconnected', () => {
      if (session !== this.session) return;
      setTimeout(() => {
        if (session !== this.session || peer.destroyed) return;
        try { peer.reconnect(); } catch (e) { /* si riproverà al prossimo evento */ }
      }, 2000);
    });
    peer.on('error', (err) => { if (session === this.session) console.warn('[Multiplayer] host:', err && err.type); });
    peer.on('close', () => { if (session === this.session) this.leave('lost'); });
  }

  acceptGuest(conn) {
    conn.on('data', (msg) => this.onHostData(conn, msg));
    conn.on('close', () => this.dropGuest(conn, 'left'));
    conn.on('error', () => this.dropGuest(conn, 'lost'));
    // Senza saluto entro 10 s la connessione si chiude (non quelle di ping della lista delle stanze)
    setTimeout(() => { if (!conn.sfpId && !conn.sfpDropped && !conn.sfpProbe) { conn.sfpDropped = true; try { conn.close(); } catch (e) { /* già chiusa */ } } }, 10000);
  }

  onHostData(conn, msg) {
    if (!msg || typeof msg !== 'object' || this.role !== 'host' || conn.sfpDropped) return;
    const id = conn.sfpId;
    if (!id) {
      // Ping dalla lista delle stanze: risposta immediata con i dati aggiornati (mai i dati di una stanza privata)
      if (msg.t === 'ping') {
        if (!conn.sfpProbe) {
          if (this.probes >= PROBE_MAX) { conn.sfpDropped = true; closeSoon(conn); return; }
          conn.sfpProbe = true;
          this.probes++;
          conn.on('close', () => { this.probes = Math.max(0, this.probes - 1); });
          setTimeout(() => { if (!conn.sfpId) { conn.sfpDropped = true; try { conn.close(); } catch (e) { /* già chiusa */ } } }, PROBE_LIFE_MS);
        }
        send(conn, { t: 'pong', ts: Number(msg.ts) || 0, room: this.lobbyRoom() });
        return;
      }
      if (msg.t !== 'hello') return;
      if (msg.v !== PROTO) { send(conn, { t: 'reject', reason: 'version' }); conn.sfpDropped = true; closeSoon(conn); return; }
      if (this.peers.size + 1 >= MP_MAX_PLAYERS) { send(conn, { t: 'reject', reason: 'full' }); conn.sfpDropped = true; closeSoon(conn); return; }
      // Stesso account già nella stanza (due schede dello stesso dispositivo): userebbero lo stesso salvataggio
      const acc = typeof msg.acc === 'string' && /^[a-z0-9]{1,16}$/.test(msg.acc) ? msg.acc : '';
      if (acc && (acc === this.selfAcc || [...this.peers.values()].some((r) => r.acc === acc))) {
        send(conn, { t: 'reject', reason: 'account' });
        conn.sfpDropped = true;
        closeSoon(conn);
        return;
      }
      const gid = `g${this.nextGuest++}`;
      conn.sfpId = gid;
      const rec = this.makeRecord(gid, { ...msg, slot: null });
      rec.host = false;
      rec.conn = conn;
      rec.acc = acc;
      rec.name = this.uniqueName(rec.name, gid); // due amici con lo stesso nome: il secondo diventa «Nome 2»
      rec.slot = this.freeHomeSlot();
      this.peers.set(gid, rec);
      send(conn, {
        t: 'welcome', id: gid, code: this.code, name: rec.name, slot: rec.slot,
        players: [this.selfProfile(), ...[...this.peers.values()].filter((r) => r.id !== gid).map((r) => this.profileOf(r))],
        world: this.world, spawn: this.spawnPoint(), clock: this.game ? +this.game.hour.toFixed(4) : null, day: this.game ? this.game.day : null,
        fe: this.game && this.game.festiveToday() ? 1 : 0,
      });
      this.broadcast({ t: 'join', p: this.profileOf(rec) }, gid);
      this.addSystem(rec.name, 'è entrato nella stanza');
      lobby.touch();
      this.emit('roster');
      return;
    }
    const rec = this.peers.get(id);
    if (!rec) return;
    rec.lastSeen = now();
    switch (msg.t) {
      case 's':
        this.pushState(rec, msg);
        this.queueRelay({ ...msg, id });
        break;
      case 'ev': {
        // Evento di gioco di un ospite: consegnato ai destinatari scelti (o a tutti), host compreso
        const t0 = now();
        if (!rec.evT || t0 - rec.evT > 1000) { rec.evT = t0; rec.evN = 0; }
        if (++rec.evN > EVENT_RATE) break;
        const k = cleanKind(msg.k);
        const d = cleanData(msg.d);
        if (!k || !d) break;
        const to = Array.isArray(msg.to) ? msg.to.map((x) => safeId(x, 8)).filter(Boolean).slice(0, MP_MAX_PLAYERS) : null;
        this.deliverEvent(id, k, d, to);
        break;
      }
      case 'chat': {
        const text = cleanText(msg.text, MP_CHAT_MAX);
        if (!text) break;
        this.addChat(id, rec.name, text);
        this.broadcast({ t: 'chat', id, text }, id);
        break;
      }
      case 'horn':
        this.broadcast({ t: 'horn', id, on: !!msg.on, k: msg.k }, id);
        this.emit('horn', { id, on: !!msg.on, k: msg.k });
        break;
      case 'prof': {
        const asked = msg.name !== undefined ? cleanName(msg.name) : null;
        this.applyProfile(rec, msg);
        if (asked !== null) {
          rec.name = this.uniqueName(asked, id);
          // Nome cambiato perché già usato: l'ospite riceve quello assegnato
          if (rec.name !== asked) send(rec.conn, { t: 'prof', id, name: rec.name, slot: rec.slot });
        }
        this.broadcast({ t: 'prof', ...this.profileOf(rec) }, id);
        this.emit('roster');
        break;
      }
      case 'pk': {
        const pk = parkedMsg(msg);
        if (!pk) break;
        this.broadcast({ t: 'pk', id, w: pk.w, list: pk.list }, id);
        this.emit('parked', { id, ...pk });
        break;
      }
      case 'bye':
        this.dropGuest(conn, 'left');
        break;
      case 'ka': {
        // «Ancora qui» dell'ospite; se rimanda l'istante del nostro 'ka' si misura il ping host ↔ ospite
        const echo = Number(msg.echo);
        if (Number.isFinite(echo) && echo > 0) {
          const rtt = now() - echo;
          if (rtt >= 0 && rtt < 10000) rec.rtt = rec.rtt == null ? rtt : rec.rtt * 0.6 + rtt * 0.4;
        }
        break;
      }
      default:
        break; // messaggi sconosciuti
    }
  }

  /** Un ospite esce o perde la connessione: sparisce subito per tutti (avatar, targhetta, veicolo). */
  dropGuest(conn, why) {
    if (conn.sfpDropped) return;
    conn.sfpDropped = true;
    const id = conn.sfpId;
    try { conn.close(); } catch (e) { /* già chiusa */ }
    const rec = id ? this.peers.get(id) : null;
    if (!rec || this.role !== 'host') return;
    this.peers.delete(id);
    this.broadcast({ t: 'leave', id, why });
    this.addSystem(rec.name, why === 'lost' ? 'ha perso la connessione' : 'ha lasciato la stanza');
    lobby.touch();
    this.emit('horn', { id, on: false });
    this.emit('roster');
  }

  broadcast(msg, except = null) {
    if (this.role !== 'host') return;
    for (const rec of this.peers.values()) if (rec.id !== except && rec.conn) send(rec.conn, msg);
  }

  /* ---------- Inoltro dello stato a pacchetti con gestione dell'interesse (host) ---------- */
  queueRelay(msg) {
    if (this.role !== 'host') return;
    const t = now();
    if (!this.relayQ.length) this.relayStart = t;
    this.relayQ.push(msg);
    // Anche con la scheda in secondo piano (timer rallentati) i messaggi in arrivo fanno partire i pacchetti
    if (t - this.relayStart >= RELAY_MS || this.relayQ.length >= RELAY_BATCH * 2) this.flushRelay();
  }

  flushRelay() {
    if (this.role !== 'host' || !this.relayQ.length) return;
    const q = this.relayQ;
    this.relayQ = [];
    const t = now();
    for (const rec of this.peers.values()) {
      if (!rec.conn || !rec.conn.open) continue;
      const at = rec.relayAt || (rec.relayAt = new Map());
      const list = [];
      for (const m of q) {
        if (m.id === rec.id) continue;
        const gap = this.relayGap(rec.last, m, rec.id);
        if (gap > 0) {
          const last = at.get(m.id) || 0;
          if (t - last < gap) continue;
        }
        at.set(m.id, t);
        list.push(m);
      }
      for (let i = 0; i < list.length; i += RELAY_BATCH) {
        const part = list.slice(i, i + RELAY_BATCH);
        send(rec.conn, part.length === 1 ? { t: 's', ...part[0] } : { t: 'S', l: part });
      }
    }
  }

  /**
   * Ogni quanto (ms) inoltrare lo stato m all'ospite il cui ultimo stato è `tl`: 0 = sempre (vicino, stessa zona,
   * passeggero dell'uno o dell'altro), di più se è lontano, in un altro edificio o in un'altra città.
   */
  relayGap(tl, m, targetId) {
    if (!tl || !m) return 0;
    if ((m.ps && m.ps.d === targetId) || (tl.ps && tl.ps.d === m.id) || (m.tr && m.tr.d === targetId) || (tl.tr && tl.tr.d === m.id)) return 0;
    if (m.w !== tl.w) return RELAY_WORLD_MS;
    if (m.a !== tl.a) return RELAY_AREA_MS;
    const ax = Number(m.x), az = Number(m.z), bx = Number(tl.x), bz = Number(tl.z);
    if (!Number.isFinite(ax) || !Number.isFinite(az) || !Number.isFinite(bx) || !Number.isFinite(bz)) return 0;
    return Math.hypot(ax - bx, az - bz) > RELAY_NEAR ? RELAY_FAR_MS : 0;
  }

  /* ---------- Eventi di gioco (ristorante, taxi condiviso, sfide) ---------- */
  /**
   * Invia un evento { k: tipo, d: dati } ad alcuni amici (to = elenco di id) o a tutta la stanza.
   * Chi lo riceve emette 'event' con { id: mittente, k, d }: i campi li ripulisce chi li usa.
   */
  sendEvent(k, d = {}, to = null) {
    if (!this.inRoom) return false;
    const kind = cleanKind(k);
    const data = cleanData(d);
    if (!kind || !data) return false;
    const list = Array.isArray(to) ? to.map((x) => safeId(x, 8)).filter((x) => x && x !== this.selfId).slice(0, MP_MAX_PLAYERS) : null;
    if (list && !list.length) return false;
    if (this.role === 'host') this.deliverEvent('h', kind, data, list);
    else send(this.hostConn, list ? { t: 'ev', k: kind, d: data, to: list } : { t: 'ev', k: kind, d: data });
    return true;
  }

  /** Host: consegna l'evento di `from` (lui stesso o un ospite) agli ospiti destinatari e, se serve, a sé. */
  deliverEvent(from, k, d, to) {
    const out = { t: 'ev', id: from, k, d };
    for (const rec of this.peers.values()) {
      if (rec.id === from || !rec.conn || (to && !to.includes(rec.id))) continue;
      send(rec.conn, out);
    }
    if (from !== 'h' && (!to || to.includes('h'))) this.emit('event', { id: from, k, d });
  }

  /* ---------- Unisciti a una stanza (ospite) ---------- */
  async join(code, name, character = null) {
    if (this.role || this.busy) return false;
    const num = parseRoomCode(code);
    if (!num) {
      this.setStatus('error', 'Codice stanza non valido: usa il formato SFP-1234.');
      return false;
    }
    this.setName(name, character);
    const session = ++this.session;
    this.setStatus('loading', 'Caricamento del servizio multiplayer…');
    const Peer = await loadPeerJS();
    if (session !== this.session) return false;
    if (!Peer) return this.fail('Servizio multiplayer non disponibile: impossibile caricare PeerJS (controlla la connessione).');
    const roomCode = formatRoomCode(num);
    this.setStatus('joining', `Connessione alla stanza ${roomCode}…`);
    const res = await openPeer(Peer, null);
    if (session !== this.session) {
      if (res.peer) res.peer.destroy();
      return false;
    }
    if (!res.peer) return this.fail(errorText(res.error, roomCode));
    const peer = res.peer;
    this.peer = peer;
    this.code = roomCode;
    this.role = 'guest'; // diventa «joined» con il benvenuto dell'host
    return new Promise((resolve) => {
      let settled = false;
      const settle = (ok) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(ok);
      };
      const timer = setTimeout(() => {
        if (session === this.session && this.status === 'joining') this.fail('Nessuna risposta dalla stanza: controlla il codice e riprova.');
        settle(false);
      }, CONNECT_TIMEOUT_MS);
      const lost = () => {
        if (session !== this.session) return;
        if (this.status === 'joining') { this.fail('Connessione rifiutata dalla stanza.'); settle(false); }
        else this.leave('hostlost');
      };
      peer.on('error', (err) => {
        if (session !== this.session) return;
        const type = err && err.type;
        if (this.status === 'joining') { this.fail(errorText(type, roomCode)); settle(false); }
        else console.warn('[Multiplayer] ospite:', type);
      });
      // Il server di segnalazione serve solo per entrare: una volta dentro la partita continua (P2P)
      peer.on('disconnected', () => {});
      const conn = peer.connect(PEER_PREFIX + num, { reliable: true, serialization: 'json' });
      this.hostConn = conn;
      conn.on('open', () => {
        const p = this.profile;
        if (session === this.session) send(conn, { t: 'hello', v: PROTO, name: this.name, look: p.look, lvl: p.lvl, cn: p.cn, hc: p.hc, fam: p.fam, acc: accountTag() });
      });
      conn.on('data', (msg) => {
        if (session !== this.session) return;
        const r = this.onGuestData(msg);
        if (r !== undefined) settle(r);
      });
      conn.on('close', lost);
      conn.on('error', lost);
    });
  }

  onGuestData(msg) {
    if (!msg || typeof msg !== 'object' || this.role !== 'guest') return undefined;
    const host = this.peers.get('h');
    if (host) host.lastSeen = now();
    switch (msg.t) {
      case 'welcome': {
        this.selfId = safeId(msg.id, 8) || 'g0';
        // Nickname già usato da un amico: per questa stanza vale quello assegnato dall'host (non si salva)
        if (msg.name !== undefined) this.name = cleanName(msg.name);
        this.selfSlot = homeSlot(msg.slot);
        this.clockFestive = msg.fe === 1 ? true : msg.fe === 0 ? false : null;
        this.peers.clear();
        for (const p of Array.isArray(msg.players) ? msg.players.slice(0, MP_MAX_PLAYERS) : []) {
          const pid = p && safeId(p.id, 8);
          if (!pid || pid === this.selfId) continue;
          this.peers.set(pid, this.makeRecord(pid, p));
        }
        if (!this.peers.has('h')) this.peers.set('h', this.makeRecord('h', { name: 'Host' }));
        this.world = sanitizeWorld(msg.world);
        this.spawn = sanitizeSpawn(msg.spawn);
        this.clockHour = finiteHour(msg.clock);
        this.clockDay = finiteDay(msg.day);
        this.chat = [];
        this.startTimer();
        this.setStatus('joined', this.world ? `Connesso alla stanza ${this.code}.` : `Connesso alla stanza ${this.code}: in attesa che l'host entri in città.`);
        this.addSystem(this.name, 'è entrato nella stanza');
        this.emit('roster');
        if (this.world) this.emit('world', this.world);
        return true;
      }
      case 'reject':
        this.fail(msg.reason === 'full'
          ? `La stanza è piena (massimo ${MP_MAX_PLAYERS} giocatori).`
          : msg.reason === 'account'
            ? 'Questo account è già nella stanza: per giocare in due sullo stesso dispositivo entra con un altro account (ognuno ha il suo salvataggio).'
            : 'Versione del gioco diversa da quella dell\'host: aggiorna la pagina e riprova.');
        return false;
      case 'join': {
        const p = msg.p;
        const pid = p && safeId(p.id, 8);
        if (pid && pid !== this.selfId && this.peers.size + 1 < MP_MAX_PLAYERS) {
          this.peers.set(pid, this.makeRecord(pid, p));
          this.addSystem(cleanName(p.name), 'è entrato nella stanza');
          this.emit('roster');
        }
        break;
      }
      case 'leave': {
        const rec = this.peers.get(msg.id);
        if (rec && msg.id !== 'h') {
          this.peers.delete(msg.id);
          this.addSystem(rec.name, msg.why === 'lost' ? 'ha perso la connessione' : 'ha lasciato la stanza');
          this.emit('horn', { id: msg.id, on: false });
          this.emit('roster');
        }
        break;
      }
      case 's': {
        const rec = this.peers.get(msg.id);
        if (rec) this.pushState(rec, msg);
        break;
      }
      case 'S': {
        // Pacchetto di stati inoltrato dall'host
        if (!Array.isArray(msg.l)) break;
        for (const m of msg.l.slice(0, RELAY_BATCH)) {
          const rec = m && typeof m === 'object' ? this.peers.get(m.id) : null;
          if (rec) this.pushState(rec, m);
        }
        break;
      }
      case 'ev': {
        const k = cleanKind(msg.k);
        const d = cleanData(msg.d);
        if (k && d && this.peers.has(msg.id)) this.emit('event', { id: msg.id, k, d });
        break;
      }
      case 'chat': {
        const rec = this.peers.get(msg.id);
        const text = cleanText(msg.text, MP_CHAT_MAX);
        if (rec && text) this.addChat(rec.id, rec.name, text);
        break;
      }
      case 'horn':
        if (this.peers.has(msg.id)) this.emit('horn', { id: msg.id, on: !!msg.on, k: msg.k });
        break;
      case 'prof': {
        // Il proprio profilo corretto dall'host (nickname già usato da un amico)
        if (msg.id === this.selfId) {
          if (msg.name !== undefined) this.name = cleanName(msg.name);
          if (msg.slot !== undefined) this.selfSlot = homeSlot(msg.slot);
          this.emit('roster');
          break;
        }
        const rec = this.peers.get(msg.id);
        if (rec) { this.applyProfile(rec, msg, true); this.emit('roster'); }
        break;
      }
      case 'pk': {
        const pk = parkedMsg(msg);
        if (pk && this.peers.has(msg.id)) this.emit('parked', { id: msg.id, ...pk });
        break;
      }
      case 'world':
        this.world = sanitizeWorld(msg.world);
        this.spawn = sanitizeSpawn(msg.spawn);
        if (this.status === 'joined') this.setStatus('joined', this.world ? `Connesso alla stanza ${this.code}.` : `Connesso alla stanza ${this.code}: in attesa che l'host entri in città.`);
        if (this.world) this.emit('world', this.world);
        break;
      case 'clock':
        this.clockHour = finiteHour(msg.h);
        if (finiteDay(msg.d) != null) this.clockDay = finiteDay(msg.d);
        if (msg.fe === 0 || msg.fe === 1) this.clockFestive = msg.fe === 1;
        if (this.clockHour != null) this.emit('clock', this.clockHour);
        break;
      case 'close':
        this.leave('hostclosed');
        break;
      case 'ka': {
        // L'host misura il ping: gli si rimanda subito l'istante del suo 'ka'
        const ts = Number(msg.ts);
        if (Number.isFinite(ts) && ts > 0) send(this.hostConn, { t: 'ka', echo: ts });
        break;
      }
      default:
        break; // messaggi sconosciuti
    }
    return undefined;
  }

  /* ---------- Stato in tempo reale (15 Hz) con buffer per l'interpolazione ---------- */
  pushState(rec, msg) {
    const ts = Number(msg.ts);
    if (!Number.isFinite(ts)) return;
    const t0 = now();
    const off = t0 - ts;
    // Scarto tra gli orologi (performance.now del mittente → locale): si tiene il ritardo minimo
    // (pacchetti più veloci), con una lenta deriva verso l'alto; un salto grande (pagina ricaricata) azzera tutto.
    if (rec.off == null || Math.abs(off - rec.off) > 2000) { rec.off = off; rec.buffer.length = 0; }
    else if (off < rec.off) rec.off = off;
    else rec.off += (off - rec.off) * 0.02;
    let t = ts + rec.off;
    const lastB = rec.buffer[rec.buffer.length - 1];
    if (lastB && t <= lastB.t) t = lastB.t + 1;
    rec.buffer.push({ t, s: msg });
    if (rec.buffer.length > 40) rec.buffer.splice(0, rec.buffer.length - 40);
    rec.last = msg;
    rec.lastSeen = t0;
  }

  sendState(st) {
    if (!this.inRoom) return;
    const msg = { t: 's', ts: Math.round(now()), ...st };
    if (this.role === 'host') this.queueRelay({ ...msg, id: 'h' });
    else send(this.hostConn, msg);
  }

  /** Frequenza di invio dello stato adatta al numero di giocatori nella stanza. */
  get sendHz() {
    return mpSendHz(this.playerCount);
  }

  /** Ritardo dell'interpolazione (ms) per la frequenza attuale. */
  get interpDelay() {
    return mpInterpDelay(this.playerCount);
  }

  /* ---------- Chat e clacson ---------- */
  sendChat(text) {
    const clean = cleanText(text, MP_CHAT_MAX);
    if (!clean || !this.inRoom) return false;
    const t = now();
    if (t - this.lastChatAt < 600) return false; // niente raffiche
    this.lastChatAt = t;
    this.addChat(this.selfId, this.name, clean);
    if (this.role === 'host') this.broadcast({ t: 'chat', id: 'h', text: clean });
    else send(this.hostConn, { t: 'chat', text: clean });
    return true;
  }

  /** Mezzi parcheggiati del proprio personaggio nella città attuale (w = chiave della città). */
  sendParked(w, list) {
    if (!this.inRoom) return;
    const msg = { t: 'pk', w: String(w || '').slice(0, 48), list: Array.isArray(list) ? list.slice(0, MP_PARKED_MAX) : [] };
    if (this.role === 'host') this.broadcast({ ...msg, id: 'h' });
    else send(this.hostConn, msg);
  }

  sendHorn(on, kind) {
    if (!this.inRoom) return;
    const k = kind === 'bike' || kind === 'scooter' || kind === 'moto' ? kind : 'car';
    if (this.role === 'host') this.broadcast({ t: 'horn', id: 'h', on: !!on, k });
    else send(this.hostConn, { t: 'horn', on: !!on, k });
  }

  addChat(id, name, text) {
    this.chat.push({ id, name, text, sys: false, at: Date.now() });
    if (this.chat.length > CHAT_KEEP) this.chat.splice(0, this.chat.length - CHAT_KEEP);
    this.emit('chat', this.chat[this.chat.length - 1]);
  }

  addSystem(name, text) {
    this.chat.push({ id: null, name, text, sys: true, at: Date.now() });
    if (this.chat.length > CHAT_KEEP) this.chat.splice(0, this.chat.length - CHAT_KEEP);
    this.emit('chat', this.chat[this.chat.length - 1]);
  }

  /* ---------- Partita collegata: città, punto di comparsa e orario dell'host ---------- */
  attachGame(game) {
    this.game = game || null;
    if (!this.inRoom) return;
    if (this.role === 'host') {
      if (game) this.publishWorld();
      else {
        // L'host torna al menu: il suo avatar sparisce, gli ospiti restano nella sua città
        this.world = null;
        this.sendState({ w: '', a: 'x', hid: 1 });
      }
      return;
    }
    if (!game) this.sendState({ w: '', a: 'x', hid: 1 });
    else if (this.world && (!game.guest || game.worldKey !== this.world.key)) this.emit('world', this.world);
    else if (game.guest && this.clockHour != null) game.syncClock(this.clockHour);
  }

  publishWorld() {
    const g = this.game;
    if (!g || this.role !== 'host') return;
    this.world = sanitizeWorld(g.mpWorldInfo());
    this.broadcast({ t: 'world', world: this.world, spawn: this.spawnPoint() });
    this.broadcast(this.clockMsg());
    this.lastClock = now();
    lobby.touch(); // la lista pubblica mostra la città in cui si trova l'host
  }

  spawnPoint() {
    const g = this.game;
    return g && this.role === 'host' ? sanitizeSpawn(g.mpSpawn()) : null;
  }

  /* ---------- Presenza: messaggi «ancora qui», tempi scaduti, orologio dell'host ---------- */
  startTimer() {
    if (!this.timer) this.timer = setInterval(() => this.tick(), KEEPALIVE_MS);
    if (this.role === 'host' && !this.relayTimer) this.relayTimer = setInterval(() => this.flushRelay(), RELAY_MS);
  }

  tick() {
    const t = now();
    if (this.role === 'host') {
      this.broadcast({ t: 'ka', ts: t });
      for (const rec of [...this.peers.values()]) if (rec.conn && t - rec.lastSeen > TIMEOUT_MS) this.dropGuest(rec.conn, 'lost');
      if (this.game && t - this.lastClock > CLOCK_EVERY_MS) {
        this.lastClock = t;
        this.broadcast(this.clockMsg());
      }
    } else if (this.role === 'guest' && this.status === 'joined') {
      send(this.hostConn, { t: 'ka' });
      const host = this.peers.get('h');
      if (host && t - host.lastSeen > TIMEOUT_MS) this.leave('hostlost');
    }
  }

  /** Esci dalla stanza (l'host la chiude per tutti). */
  leave(reason = 'left') {
    if (!this.role && !this.peer && !this.busy) return;
    const role = this.role;
    const wasIn = this.inRoom;
    if (role === 'host') this.broadcast({ t: 'close' });
    else if (this.hostConn) send(this.hostConn, { t: 'bye' });
    this.session++;
    this.teardown();
    const texts = {
      hostclosed: 'L\'host ha chiuso la stanza.',
      hostlost: 'Connessione con l\'host persa.',
      lost: 'Connessione al server multiplayer persa.',
    };
    this.setStatus(texts[reason] ? 'error' : 'off', texts[reason] || 'Non connesso');
    this.emit('roster');
    if (wasIn) this.emit('left', { role, reason });
  }

  teardown() {
    if (this.role === 'host') lobby.unpublish();
    clearInterval(this.timer);
    this.timer = null;
    clearInterval(this.relayTimer);
    this.relayTimer = null;
    this.relayQ = [];
    const peer = this.peer;
    const conns = [...this.peers.values()].map((r) => r.conn).filter(Boolean);
    const hc = this.hostConn;
    for (const rec of this.peers.values()) this.emit('horn', { id: rec.id, on: false });
    this.peer = null;
    this.hostConn = null;
    this.role = null;
    this.selfId = null;
    this.code = null;
    this.world = null;
    this.spawn = null;
    this.clockHour = null;
    this.clockDay = null;
    this.clockFestive = null;
    this.selfSlot = null;
    this.selfAcc = '';
    this.name = loadSavedName().name || this.name; // il nickname assegnato dall'host valeva solo per quella stanza
    this.joinFromMenu = false;
    this.peers.clear();
    // Chiusura un attimo dopo: i messaggi di saluto ('close' / 'bye') fanno in tempo a partire
    setTimeout(() => {
      for (const c of conns) { c.sfpDropped = true; try { c.close(); } catch (e) { /* già chiusa */ } }
      if (hc) { try { hc.close(); } catch (e) { /* già chiusa */ } }
      if (peer) { try { peer.destroy(); } catch (e) { /* già chiuso */ } }
    }, 250);
  }
}

export const multiplayer = new MultiplayerService();
