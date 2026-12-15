// Account locali: registrazione, accesso e sicurezza (schermata #auth-screen di index.html, prima del menu principale).
// Gli account vivono su questo dispositivo (localStorage «sfp_accounts_v1»): la password non viene mai salvata in chiaro,
// solo il sale casuale (16 byte) e l'hash PBKDF2-SHA-256 con 100.000 iterazioni (Web Crypto, crypto.subtle; dove il
// browser non lo espone, per esempio aprendo il gioco da un indirizzo http della rete locale, lo stesso algoritmo in JS).
// Ogni account ha il proprio salvataggio («sfp_save_<nome in minuscolo>», vedi saveKey e save.js).
// Anti-forza bruta: 5 password errate di fila sullo stesso account = blocco di 60 s (salvato: non si aggira ricaricando).
// «Resta connesso» (selezionato di default) tiene la sessione «sfp_active_session» in localStorage: chiudendo e riaprendo
// il gioco o l'app si entra subito nel menu. «Esci / Cambia account» la cancella. Senza la casella vale solo per la scheda.
import { toast, confirmDialog } from './ui.js';

const STORE_KEY = 'sfp_accounts_v1';
const SESSION_KEY = 'sfp_active_session';
const LEGACY_SAVE = 'sfp_save_v1'; // salvataggio unico delle versioni senza account
const LEGACY_BACKUP = 'sfp_save_v1_legacy';
export const PBKDF2_ITERATIONS = 100000;
export const MAX_FAILS = 5;
export const LOCK_MS = 60000;
export const USER_MIN = 4;
export const USER_MAX = 16;
export const PASS_MIN = 8;
export const PASS_MAX = 64;
const USER_RE = /^[A-Za-z0-9_.]+$/;
export const PASS_SPECIALS = '!@#$%^&*()_+-=[]{};\':"|,.<>/?';

/* =====================================================================
   Archivio degli account
   ===================================================================== */
function loadStore() {
  try {
    const d = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (d && typeof d === 'object' && d.users && typeof d.users === 'object') return d;
  } catch (e) { /* archivio rovinato: si riparte vuoti */ }
  return { users: {} };
}

function saveStore(store) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
    return true;
  } catch (e) {
    console.warn('[Account] archivio non salvato', e);
    return false;
  }
}

const keyOf = (name) => String(name || '').trim().toLowerCase();

function findUser(name) {
  const store = loadStore();
  const rec = store.users[keyOf(name)];
  return rec && typeof rec.hash === 'string' && typeof rec.salt === 'string' ? { store, rec } : { store, rec: null };
}

/** true se esiste un account con questo nome (senza distinguere maiuscole e minuscole). */
export function userExists(name) {
  return !!findUser(name).rec;
}

/* =====================================================================
   Sessione
   ===================================================================== */
// Sessione attiva: «sfp_active_session» = { username, token, created, last } in localStorage («Resta connesso», scelto
// di default): resta dopo la chiusura del browser o dell'app PWA, così alla riapertura si entra senza password.
// Senza «Resta connesso» la stessa sessione va solo in sessionStorage (finisce chiudendo la scheda).
// Il token (16 byte casuali) è anche sull'account: «Esci / Cambia account» lo toglie e ogni copia della sessione decade.
const OLD_SESSION_KEY = 'sfp_session_v1'; // sessione delle versioni precedenti (solo nome utente): convertita al volo
let active = null; // nome dell'account connesso (come scritto alla registrazione)
// L'account di questa scheda è stato cancellato da un'altra scheda: nessun ripiego sulla sessione di un altro account
let orphan = false;

function storages() {
  const out = [];
  try { out.push(localStorage); } catch (e) { /* storage non disponibile */ }
  try { out.push(sessionStorage); } catch (e) { /* storage non disponibile */ }
  return out;
}

function readJson(storage, key) {
  try {
    return JSON.parse(storage.getItem(key) || 'null');
  } catch (e) {
    return null;
  }
}

function newToken() {
  const t = new Uint8Array(16);
  crypto.getRandomValues(t);
  return b64(t);
}

/** true se la sessione salvata appartiene a un account esistente e ha il suo token. */
function sessionRecord(d) {
  if (!d || typeof d.username !== 'string' || typeof d.token !== 'string') return null;
  const { rec } = findUser(d.username);
  if (!rec || typeof rec.token !== 'string' || rec.token.length !== d.token.length) return null;
  let diff = 0;
  for (let i = 0; i < d.token.length; i++) diff |= d.token.charCodeAt(i) ^ rec.token.charCodeAt(i);
  return diff === 0 ? rec : null;
}

/** Scrive la sessione dell'account (in localStorage se «Resta connesso», altrimenti solo in sessionStorage). */
function writeSession(rec, remember) {
  const store = loadStore();
  const target = store.users[keyOf(rec.name)];
  if (!target) return;
  if (typeof target.token !== 'string' || !target.token) {
    target.token = newToken();
    saveStore(store);
  }
  const now = Date.now();
  const data = JSON.stringify({ username: keyOf(rec.name), token: target.token, created: now, last: now });
  for (const st of storages()) { try { st.removeItem(OLD_SESSION_KEY); } catch (e) { /* storage non disponibile */ } }
  try { sessionStorage.setItem(SESSION_KEY, data); } catch (e) { /* storage non disponibile */ }
  try {
    if (remember) localStorage.setItem(SESSION_KEY, data);
    else localStorage.removeItem(SESSION_KEY);
  } catch (e) { /* storage non disponibile */ }
}

function clearSession() {
  for (const st of storages()) {
    try { st.removeItem(SESSION_KEY); st.removeItem(OLD_SESSION_KEY); } catch (e) { /* storage non disponibile */ }
  }
}

/** Sessione delle versioni precedenti ({ user }): diventa una sessione con token nello stesso storage. */
function migrateOldSession() {
  let local = null;
  try { local = localStorage; } catch (e) { local = null; }
  for (const st of storages()) {
    const d = readJson(st, OLD_SESSION_KEY);
    if (!d) continue;
    try { st.removeItem(OLD_SESSION_KEY); } catch (e) { /* storage non disponibile */ }
    if (typeof d.user !== 'string' || readJson(st, SESSION_KEY)) continue;
    const { rec } = findUser(d.user);
    if (rec) writeSession(rec, st === local);
  }
}

/**
 * Nome dell'account connesso (null se nessuno). All'avvio guarda prima localStorage («Resta connesso»), poi
 * sessionStorage: la sessione vale solo se l'account esiste ancora e ha lo stesso token.
 */
export function currentUser() {
  if (active) {
    const { rec } = findUser(active);
    // Un «Esci» fatto in un'altra scheda toglie il token dell'account: questa scheda resta comunque sul suo account
    // (non passa mai in silenzio all'account dell'altra scheda, che riceverebbe il salvataggio di questa partita)
    if (rec) return active;
    active = null;
    orphan = true;
    return null;
  }
  if (orphan) return null;
  migrateOldSession();
  for (const st of storages()) {
    const d = readJson(st, SESSION_KEY);
    if (!d) continue;
    const rec = sessionRecord(d);
    if (!rec) { try { st.removeItem(SESSION_KEY); } catch (e) { /* storage non disponibile */ } continue; }
    active = rec.name;
    try { st.setItem(SESSION_KEY, JSON.stringify({ ...d, last: Date.now() })); } catch (e) { /* storage pieno */ }
    return active;
  }
  return null;
}

/** true se all'avvio c'è una sessione valida (si salta la schermata di accesso). */
export function hasActiveSession() {
  return !!currentUser();
}

/** Chiave del salvataggio della partita per l'account connesso (senza account: il vecchio salvataggio unico). */
export function saveKey(name = currentUser()) {
  if (!name) return orphan ? null : LEGACY_SAVE; // account cancellato altrove: questa scheda non salva più
  return `sfp_save_${keyOf(name)}`;
}

/**
 * Impronta corta dell'account su questo dispositivo: uguale in ogni scheda, diversa per un account omonimo creato su
 * un altro dispositivo. La stanza multiplayer la usa per non far entrare due volte lo stesso salvataggio.
 */
export function accountTag(name = currentUser()) {
  const rec = name ? findUser(name).rec : null;
  if (!rec) return '';
  const src = `${keyOf(rec.name)}|${rec.salt}|${rec.created || 0}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < src.length; i++) { h ^= src.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}

/** «Esci / Cambia account»: la sessione si cancella (anche il token dell'account); i salvataggi restano. */
export function logout() {
  const name = active;
  active = null;
  orphan = false;
  clearSession();
  if (name) {
    const store = loadStore();
    const rec = store.users[keyOf(name)];
    if (rec && rec.token) { delete rec.token; saveStore(store); }
  }
}

/**
 * «Cambia account / Esci»: si esce subito dall'account (come logout) ma si ricorda chi era connesso e se aveva
 * «Resta connesso», così «Indietro» nella schermata di accesso rientra senza password. null se non c'era nessuno.
 */
export function suspendSession() {
  const name = currentUser();
  if (!name) return null;
  let remember = false;
  try {
    const d = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    remember = !!(d && keyOf(d.username) === keyOf(name));
  } catch (e) {
    remember = false;
  }
  logout();
  return { name, remember };
}

/** «Indietro»: si rientra nell'account sospeso (nuova sessione, stesso «Resta connesso»). Ritorna il nome o null. */
export function resumeSession(snap) {
  if (!snap) return null;
  const { rec } = findUser(snap.name);
  if (!rec) return null;
  enter(rec, snap.remember);
  return rec.name;
}

/**
 * Il salvataggio delle versioni senza account passa al primo account che entra (se non ne ha già uno suo).
 * La copia originale non si cancella: diventa «sfp_save_v1_legacy». true se è stato collegato.
 */
function adoptLegacySave(name) {
  try {
    const raw = localStorage.getItem(LEGACY_SAVE);
    if (!raw) return false;
    const key = saveKey(name);
    if (localStorage.getItem(key)) return false;
    localStorage.setItem(key, raw);
    localStorage.setItem(LEGACY_BACKUP, raw);
    localStorage.removeItem(LEGACY_SAVE);
    return true;
  } catch (e) {
    return false;
  }
}

function enter(rec, remember) {
  active = rec.name;
  orphan = false;
  writeSession(rec, remember);
  keepStorage();
  return adoptLegacySave(rec.name);
}

/**
 * Chiede al browser di non liberare da solo lo spazio del gioco (account, sessione e salvataggi) quando il disco
 * è pieno. Chrome/Edge decidono in silenzio (sempre sì per l'app installata); se il browser non lo supporta, nulla.
 */
function keepStorage() {
  try {
    const sm = navigator.storage;
    if (!sm || typeof sm.persist !== 'function') return;
    Promise.resolve(typeof sm.persisted === 'function' ? sm.persisted() : false)
      .then((on) => (on ? true : sm.persist()))
      .catch(() => {});
  } catch (e) { /* non supportato */ }
}

/* =====================================================================
   Regole del nome utente
   ===================================================================== */
// Nomi riservati: «contiene» per quelli lunghi e inconfondibili, «inizia con» per quelli corti
const RESERVED_ANY = ['admin', 'moderator', 'moderatore', 'amministrator', 'jesus', 'gesucristo', 'streetforparadise'];
const RESERVED_START = ['staff', 'system', 'sistema', 'root', 'gesu', 'support', 'official', 'ufficiale'];
// Parole offensive (italiano, inglese, tedesco, russo traslitterato) cercate dentro il nome normalizzato
const OFFENSIVE = [
  'cazzo', 'cazzi', 'fanculo', 'vaffancul', 'stronz', 'puttan', 'troia', 'merda', 'coglion', 'frocio', 'froci', 'ricchion',
  'mignott', 'zoccol', 'bastard', 'porcodio', 'diocane', 'dioporco', 'porcamadonna', 'madonnaputt', 'pedofil', 'negro', 'negri',
  'nigger', 'nigga', 'faggot', 'fuck', 'shit', 'bitch', 'cunt', 'whore', 'slut', 'asshole', 'retard', 'rapist', 'penis', 'vagina',
  'porn', 'hitler', 'nazist', 'nazism', 'kkk', 'scheiss', 'hurensohn', 'fotze', 'wichser', 'arschloch', 'blyat', 'blyad',
  'pizdec', 'pizda', 'pidor', 'nahui', 'suka',
];
const OFFENSIVE_EXACT = ['nazi', 'nazis', 'sex', 'sesso', 'dick'];
const LEET = { 0: 'o', 1: 'i', 2: 'z', 3: 'e', 4: 'a', 5: 's', 6: 'g', 7: 't', 8: 'b', 9: 'g' };

/** Varianti del nome per i controlli: minuscolo senza _ e ., con le cifre lette come lettere, senza cifre, senza doppie. */
function nameVariants(name) {
  const base = String(name).toLowerCase().replace(/[_.]/g, '');
  const leet = base.replace(/[0-9]/g, (d) => LEET[d]);
  const noDigits = base.replace(/[0-9]/g, '');
  const squeeze = (s) => s.replace(/(.)\1+/g, '$1');
  return [...new Set([base, leet, noDigits, squeeze(leet), squeeze(noDigits)])].filter(Boolean);
}

function isReserved(name) {
  return nameVariants(name).some((v) => RESERVED_ANY.some((w) => v.includes(w)) || RESERVED_START.some((w) => v.startsWith(w)));
}

function isOffensive(name) {
  return nameVariants(name).some((v) => OFFENSIVE.some((w) => v.includes(w)) || OFFENSIVE_EXACT.includes(v));
}

/**
 * Controllo del nome utente: { ok, code, msg }. Per la registrazione (default) il nome deve anche essere libero.
 * code: 'empty' | 'short' | 'long' | 'space' | 'chars' | 'reserved' | 'offensive' | 'taken' | 'ok'
 */
export function validateUsername(name, { checkTaken = true } = {}) {
  const s = String(name ?? '');
  if (!s) return { ok: false, code: 'empty', msg: 'Scegli un nome utente' };
  if (/\s/.test(s)) return { ok: false, code: 'space', msg: 'Il nome utente non può contenere spazi' };
  if (!USER_RE.test(s)) return { ok: false, code: 'chars', msg: 'Solo lettere, numeri, _ e .' };
  if (s.length < USER_MIN) return { ok: false, code: 'short', msg: 'Almeno 4 caratteri' };
  if (s.length > USER_MAX) return { ok: false, code: 'long', msg: 'Al massimo 16 caratteri' };
  if (isReserved(s)) return { ok: false, code: 'reserved', msg: 'Questo nome è riservato' };
  if (isOffensive(s)) return { ok: false, code: 'offensive', msg: 'Questo nome non è consentito' };
  if (checkTaken && userExists(s)) return { ok: false, code: 'taken', msg: 'Nome utente già in uso' };
  return { ok: true, code: 'ok', msg: 'Nome utente disponibile' };
}

/* =====================================================================
   Regole della password
   ===================================================================== */
// Password comuni (dopo aver tolto simboli e numeri in testa/coda): «Password123!», «12345678!», «Qwerty123!»…
const COMMON = new Set([
  'password', 'passw0rd', 'passwort', 'parola', 'parolachiave', 'motdepasse', 'contrasena', 'pass', 'pwd', 'secret', 'segreto',
  'qwerty', 'qwertz', 'azerty', 'qwertyuiop', 'asdfgh', 'asdfghjkl', 'zxcvbn', 'zxcvbnm', 'qazwsx', 'qwer', 'asdf', 'abc', 'abcd',
  'abcdef', 'abcdefg', 'abcdefgh', 'iloveyou', 'ilovey', 'letmein', 'welcome', 'benvenuto', 'admin', 'administrator', 'root',
  'login', 'user', 'utente', 'guest', 'test', 'prova', 'football', 'soccer', 'calcio', 'baseball', 'basketball', 'monkey', 'dragon',
  'master', 'shadow', 'sunshine', 'princess', 'princesa', 'principessa', 'superman', 'batman', 'starwars', 'pokemon', 'minecraft',
  'fortnite', 'roblox', 'freedom', 'whatever', 'trustno', 'hello', 'ciao', 'ciaociao', 'amore', 'tiamo', 'amoremio', 'ilove',
  'juventus', 'juve', 'napoli', 'forzanapoli', 'milan', 'forzamilan', 'inter', 'forzainter', 'roma', 'forzaroma', 'lazio',
  'italia', 'italy', 'football', 'barcelona', 'realmadrid', 'liverpool', 'chelsea', 'arsenal', 'michael', 'jordan', 'charlie',
  'jessica', 'ashley', 'daniel', 'andrea', 'francesco', 'alessandro', 'giuseppe', 'marco', 'luca', 'matteo', 'giulia',
  'killer', 'hunter', 'ranger', 'buster', 'tigger', 'cookie', 'cheese', 'pepper', 'ginger', 'summer', 'winter', 'spring',
  'computer', 'internet', 'samsung', 'iphone', 'google', 'facebook', 'instagram', 'paradise', 'streetforparadise', 'street',
  'gesu', 'jesus', 'dio', 'god', 'angel', 'angelo', 'love', 'lovely', 'baby', 'babygirl', 'mother', 'mamma', 'papa',
  'changeme', 'default', 'secure', 'sicura', 'nopassword', 'zaq', 'zaqwsx', 'aaaaaa', 'oneday', 'onetwothree',
]);
const LEET_PASS = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't' };

/** true se la password è una di quelle che si indovinano subito (anche con numeri e simboli attaccati). */
function isCommonPassword(pw) {
  const lower = String(pw).toLowerCase();
  const core = lower.replace(/[^a-z0-9]/g, '');
  if (!core) return true;
  if (/^(.)\1*$/.test(core)) return true; // un solo carattere ripetuto
  if (/^\d+$/.test(core)) return true; // solo cifre e simboli («12345678!»)
  if ('01234567890123456789'.includes(core) || '98765432109876543210'.includes(core)) return true; // sequenze
  if ('abcdefghijklmnopqrstuvwxyz'.includes(core) || 'qwertyuiopasdfghjklzxcvbnm'.includes(core)) return true;
  // «P@ssw0rd2024!» → «passw0rd2024» → «passw0rd» → «password»
  const base = lower.replace(/@/g, 'a').replace(/\$/g, 's').replace(/[^a-z0-9]/g, '');
  const trimmed = base.replace(/^\d+|\d+$/g, '');
  const leet = (x) => x.replace(/[013457]/g, (c) => LEET_PASS[c]);
  const variants = new Set([core, base, trimmed, base.replace(/\d+$/, ''), base.replace(/^\d+/, ''), leet(base), leet(trimmed)]);
  for (const v of [...variants]) variants.add(v.replace(/(.)\1+/g, '$1'));
  for (const v of variants) {
    if (!v || COMMON.has(v)) return true;
    // Parola comune ripetuta («ciaociao», «qwertyqwerty»)
    for (let n = 1; n <= v.length / 2; n++) {
      if (v.length % n === 0 && v.slice(0, n).repeat(v.length / n) === v && COMMON.has(v.slice(0, n))) return true;
    }
  }
  return false;
}

/** Elenco dei requisiti con il loro stato: [{ id, label, ok }]. */
export function passwordChecks(pw, username = '') {
  const s = String(pw ?? '');
  const user = keyOf(username);
  const specials = [...s].some((c) => PASS_SPECIALS.includes(c) || c === '\\' || c === '`' || c === '~');
  return [
    { id: 'len', label: 'Da 8 a 64 caratteri', ok: s.length >= PASS_MIN && s.length <= PASS_MAX },
    { id: 'upper', label: 'Una lettera maiuscola', ok: /[A-Z]/.test(s) },
    { id: 'lower', label: 'Una lettera minuscola', ok: /[a-z]/.test(s) },
    { id: 'digit', label: 'Un numero', ok: /[0-9]/.test(s) },
    { id: 'special', label: 'Un simbolo (!@#$%…)', ok: specials },
    { id: 'common', label: 'Non è comune', ok: !!s && !isCommonPassword(s) },
    { id: 'user', label: 'Senza il nome utente', ok: !!s && !(user.length >= 3 && s.toLowerCase().includes(user)) },
  ];
}

export function passwordValid(pw, username = '') {
  return passwordChecks(pw, username).every((c) => c.ok);
}

const STRENGTH_LABELS = ['Debole', 'Media', 'Forte', 'Molto forte'];

/**
 * Robustezza stimata: bit ≈ lunghezza × log2(ampiezza dei caratteri usati), meno le ripetizioni.
 * Con requisiti mancanti resta al massimo «Media» (password comune o col nome utente: «Debole»).
 * → { level 0-3, label, bits }
 */
export function passwordStrength(pw, username = '') {
  const s = String(pw ?? '');
  if (!s) return { level: -1, label: '—', bits: 0 };
  let pool = 0;
  if (/[a-z]/.test(s)) pool += 26;
  if (/[A-Z]/.test(s)) pool += 26;
  if (/[0-9]/.test(s)) pool += 10;
  if (/[^A-Za-z0-9]/.test(s)) pool += 33;
  const unique = new Set(s).size;
  const effLen = Math.min(s.length, unique * 2 + 1); // «aaaaaaaa» non vale come 8 caratteri diversi
  const bits = effLen * Math.log2(Math.max(pool, 2));
  let level = bits < 40 ? 0 : bits < 60 ? 1 : bits < 80 ? 2 : 3;
  const checks = passwordChecks(s, username);
  const fail = (id) => !checks.find((c) => c.id === id).ok;
  if (fail('common') || fail('user') || fail('len')) level = 0;
  else if (checks.some((c) => !c.ok)) level = Math.min(level, 1);
  return { level, label: STRENGTH_LABELS[level], bits: Math.round(bits) };
}

/* =====================================================================
   PBKDF2-HMAC-SHA-256
   ===================================================================== */
const enc = new TextEncoder();
const b64 = (bytes) => btoa(String.fromCharCode(...bytes));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function hasSubtle() {
  return typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.deriveBits === 'function';
}

async function deriveSubtle(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return new Uint8Array(bits);
}

// --- Ripiego in JS (stesso risultato di Web Crypto): SHA-256 con gli stati HMAC precalcolati ---
const K256 = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01,
  0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
  0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08,
  0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const IV256 = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
const W64 = new Uint32Array(64);

/** Un blocco di 16 parole a 32 bit nello stato H (8 parole), sul posto. */
function compress(H, w) {
  for (let i = 0; i < 16; i++) W64[i] = w[i];
  for (let i = 16; i < 64; i++) {
    const a = W64[i - 15];
    const b = W64[i - 2];
    const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
    const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
    W64[i] = (W64[i - 16] + s0 + W64[i - 7] + s1) | 0;
  }
  let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
  for (let i = 0; i < 64; i++) {
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const t1 = (h + S1 + ((e & f) ^ (~e & g)) + K256[i] + W64[i]) | 0;
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
    h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
  }
  H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
}

/** SHA-256 di data partendo dallo stato start, dopo prefix byte già compressi. → stato finale (8 parole). */
function sha256From(start, data, prefix = 0) {
  const H = start.slice();
  const len = data.length;
  const buf = new Uint8Array(((len + 9 + 63) >> 6) << 6);
  buf.set(data);
  buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  const bits = (prefix + len) * 8;
  dv.setUint32(buf.length - 8, Math.floor(bits / 0x100000000));
  dv.setUint32(buf.length - 4, bits >>> 0);
  const w = new Uint32Array(16);
  for (let off = 0; off < buf.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    compress(H, w);
  }
  return H;
}

const wordsToBytes = (H) => {
  const out = new Uint8Array(32);
  const dv = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) dv.setUint32(i * 4, H[i]);
  return out;
};

function deriveJs(password, salt, iterations) {
  let key = enc.encode(password);
  if (key.length > 64) key = wordsToBytes(sha256From(IV256, key));
  const pad = (x) => {
    const w = new Uint32Array(16);
    for (let i = 0; i < 16; i++) {
      let v = 0;
      for (let j = 0; j < 4; j++) v = (v << 8) | ((key[i * 4 + j] || 0) ^ x);
      w[i] = v;
    }
    const H = IV256.slice();
    compress(H, w);
    return H;
  };
  const inner = pad(0x36);
  const outer = pad(0x5c);
  // U1 = HMAC(password, salt || 00000001)
  const first = new Uint8Array(salt.length + 4);
  first.set(salt);
  first[salt.length + 3] = 1;
  let U = sha256From(outer, wordsToBytes(sha256From(inner, first, 64)), 64);
  const T = U.slice();
  // U2…Un: messaggi di 32 byte = un solo blocco dopo lo stato precalcolato
  const w = new Uint32Array(16);
  w[8] = 0x80000000;
  w[15] = (64 + 32) * 8;
  const H = new Uint32Array(8);
  for (let n = 1; n < iterations; n++) {
    for (let i = 0; i < 8; i++) w[i] = U[i];
    H.set(inner);
    compress(H, w);
    for (let i = 0; i < 8; i++) w[i] = H[i];
    H.set(outer);
    compress(H, w);
    for (let i = 0; i < 8; i++) T[i] ^= H[i];
    U = H.slice();
  }
  return wordsToBytes(T);
}

/** PBKDF2-HMAC-SHA-256 a 256 bit (Web Crypto se c'è, altrimenti JS). */
export async function derivePassword(password, salt, iterations = PBKDF2_ITERATIONS) {
  if (hasSubtle()) {
    try { return await deriveSubtle(password, salt, iterations); } catch (e) { /* si ripiega sul JS */ }
  }
  await new Promise((r) => setTimeout(r, 0)); // lascia disegnare «Verifica…» prima del calcolo
  return deriveJs(password, salt, iterations);
}

/** Confronto a tempo costante (non si ferma al primo byte diverso). */
function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function randomSalt() {
  const s = new Uint8Array(16);
  crypto.getRandomValues(s);
  return s;
}

async function hashRecord(password) {
  const salt = randomSalt();
  const hash = await derivePassword(password, salt, PBKDF2_ITERATIONS);
  return { salt: b64(salt), hash: b64(hash), iter: PBKDF2_ITERATIONS };
}

async function verify(rec, password) {
  try {
    const hash = await derivePassword(password, unb64(rec.salt), rec.iter || PBKDF2_ITERATIONS);
    return sameBytes(hash, unb64(rec.hash));
  } catch (e) {
    return false;
  }
}

/* =====================================================================
   Operazioni sugli account
   ===================================================================== */
/** Millisecondi di blocco rimasti per questo account (0 = libero). */
export function lockRemaining(name) {
  const { rec } = findUser(name);
  if (!rec || !rec.lockUntil) return 0;
  return Math.max(0, rec.lockUntil - Date.now());
}

/** Crea l'account ed entra. → { ok, msg?, user?, migrated? } */
export async function register(name, password, confirm, remember = true) {
  const u = validateUsername(name);
  if (!u.ok) return { ok: false, msg: u.msg, field: 'user' };
  if (!passwordValid(password, name)) return { ok: false, msg: 'La password non rispetta tutti i requisiti', field: 'pass' };
  if (password !== confirm) return { ok: false, msg: 'Le password non coincidono', field: 'confirm' };
  const hashed = await hashRecord(password);
  const store = loadStore();
  if (store.users[keyOf(name)]) return { ok: false, msg: 'Nome utente già in uso', field: 'user' };
  const rec = { name: String(name), ...hashed, created: Date.now(), fails: 0, lockUntil: 0 };
  store.users[keyOf(name)] = rec;
  if (!saveStore(store)) return { ok: false, msg: 'Impossibile salvare l\'account: spazio del browser esaurito o bloccato' };
  const migrated = enter(rec, remember);
  return { ok: true, user: rec.name, migrated };
}

/** Accesso. → { ok, msg?, user?, locked? (ms), left? (tentativi rimasti) } */
export async function login(name, password, remember = true) {
  if (!String(name || '').trim() || !password) return { ok: false, msg: 'Inserisci nome utente e password' };
  const first = findUser(name);
  if (!first.rec) return { ok: false, msg: 'Account non trovato su questo dispositivo', field: 'user' };
  const wait = lockRemaining(name);
  if (wait > 0) return { ok: false, locked: wait, msg: 'Troppi tentativi errati: account bloccato' };
  const good = await verify(first.rec, password);
  // Si rilegge l'archivio dopo il calcolo (un'altra scheda può averlo cambiato)
  const { store, rec } = findUser(name);
  if (!rec) return { ok: false, msg: 'Account non trovato su questo dispositivo', field: 'user' };
  if (!good) {
    rec.fails = (rec.fails || 0) + 1;
    let res;
    if (rec.fails >= MAX_FAILS) {
      rec.fails = 0;
      rec.lockUntil = Date.now() + LOCK_MS;
      res = { ok: false, locked: LOCK_MS, msg: 'Troppi tentativi errati: account bloccato' };
    } else {
      res = { ok: false, left: MAX_FAILS - rec.fails, msg: 'Password errata', field: 'pass' };
    }
    saveStore(store);
    return res;
  }
  rec.fails = 0;
  rec.lockUntil = 0;
  rec.last = Date.now();
  saveStore(store);
  const migrated = enter(rec, remember);
  return { ok: true, user: rec.name, migrated };
}

/** Cambio password dell'account connesso (serve quella attuale). → { ok, msg } */
export async function changePassword(oldPw, newPw, confirm) {
  const user = currentUser();
  if (!user) return { ok: false, msg: 'Nessun account connesso' };
  const wait = lockRemaining(user);
  if (wait > 0) return { ok: false, locked: wait, msg: 'Troppi tentativi errati: account bloccato' };
  const first = findUser(user);
  const good = await verify(first.rec, oldPw);
  const { store, rec } = findUser(user);
  if (!rec) return { ok: false, msg: 'Account non trovato su questo dispositivo' };
  if (!good) {
    rec.fails = (rec.fails || 0) + 1;
    let res = { ok: false, left: MAX_FAILS - rec.fails, msg: 'La password attuale è sbagliata', field: 'old' };
    if (rec.fails >= MAX_FAILS) {
      rec.fails = 0;
      rec.lockUntil = Date.now() + LOCK_MS;
      res = { ok: false, locked: LOCK_MS, msg: 'Troppi tentativi errati: account bloccato' };
    }
    saveStore(store);
    return res;
  }
  if (!passwordValid(newPw, user)) return { ok: false, msg: 'La nuova password non rispetta tutti i requisiti', field: 'new' };
  if (newPw === oldPw) return { ok: false, msg: 'La nuova password deve essere diversa da quella attuale', field: 'new' };
  if (newPw !== confirm) return { ok: false, msg: 'Le password non coincidono', field: 'confirm' };
  const hashed = await hashRecord(newPw);
  const fresh = loadStore();
  const target = fresh.users[keyOf(user)];
  if (!target) return { ok: false, msg: 'Account non trovato su questo dispositivo' };
  Object.assign(target, hashed, { fails: 0, lockUntil: 0, changed: Date.now() });
  if (!saveStore(fresh)) return { ok: false, msg: 'Impossibile salvare l\'account: spazio del browser esaurito o bloccato' };
  return { ok: true, msg: 'Password cambiata' };
}

/** Elimina l'account connesso e il suo salvataggio (serve la password). → { ok, msg } */
export async function deleteAccount(password) {
  const user = currentUser();
  if (!user) return { ok: false, msg: 'Nessun account connesso' };
  const wait = lockRemaining(user);
  if (wait > 0) return { ok: false, locked: wait, msg: 'Troppi tentativi errati: account bloccato' };
  const first = findUser(user);
  const good = await verify(first.rec, password);
  const { store, rec } = findUser(user);
  if (!rec) return { ok: false, msg: 'Account non trovato su questo dispositivo' };
  if (!good) {
    rec.fails = (rec.fails || 0) + 1;
    let res = { ok: false, left: MAX_FAILS - rec.fails, msg: 'Password errata' };
    if (rec.fails >= MAX_FAILS) {
      rec.fails = 0;
      rec.lockUntil = Date.now() + LOCK_MS;
      res = { ok: false, locked: LOCK_MS, msg: 'Troppi tentativi errati: account bloccato' };
    }
    saveStore(store);
    return res;
  }
  delete store.users[keyOf(user)];
  saveStore(store);
  try { localStorage.removeItem(saveKey(user)); } catch (e) { /* storage non disponibile */ }
  logout();
  return { ok: true, msg: 'Account eliminato' };
}

/* =====================================================================
   Pezzi d'interfaccia riusati (schermata di accesso e Impostazioni)
   ===================================================================== */
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Pulsante «occhio»: mostra/nasconde la password del campo collegato. */
function bindEye(btn, input) {
  const set = (show) => {
    input.type = show ? 'text' : 'password';
    btn.textContent = show ? '🙈' : '👁';
    btn.setAttribute('aria-label', show ? 'Nascondi password' : 'Mostra password');
    btn.setAttribute('aria-pressed', String(show));
  };
  set(false);
  btn.addEventListener('click', () => { set(input.type === 'password'); input.focus({ preventScroll: true }); });
  return () => set(false);
}

function checksHtml() {
  return passwordChecks('').map((c) => `<li data-c="${c.id}">${esc(c.label)}</li>`).join('');
}

function renderChecks(ul, pw, user) {
  for (const c of passwordChecks(pw, user)) {
    const li = ul.querySelector(`[data-c="${c.id}"]`);
    if (li) li.classList.toggle('ok', c.ok);
  }
}

function renderStrength(meter, label, pw, user) {
  const s = passwordStrength(pw, user);
  meter.dataset.level = String(s.level);
  label.textContent = s.label;
}

function setStatus(el, state, text) {
  el.classList.toggle('ok', state === 'ok');
  el.classList.toggle('bad', state === 'bad');
  el.textContent = text || ''; // ✓ / ✗ li aggiunge il CSS (.auth-status.ok / .bad): il testo resta traducibile
}

function lockText(ms) {
  return `Troppi tentativi errati: riprova tra ${Math.ceil(ms / 1000)} s`;
}

function attemptsText(res) {
  if (res.locked) return lockText(res.locked);
  if (res.left != null) return `${res.msg}. Tentativi rimasti: ${res.left}`;
  return res.msg || '';
}

/* =====================================================================
   Schermata «Accedi / Crea account»
   ===================================================================== */
class AuthScreen {
  constructor() {
    this.el = null;
    this.resolve = null;
    this.busy = false;
    this.lockTimer = 0;
  }

  init() {
    if (this.el) return true;
    const el = document.getElementById('auth-screen');
    if (!el) return false;
    this.el = el;
    const q = (s) => el.querySelector(s);
    this.tabs = [...el.querySelectorAll('.auth-tab')];
    this.loginForm = q('#auth-login');
    this.regForm = q('#auth-register');
    this.welcome = q('#auth-welcome');
    this.backBtn = q('#auth-back');
    this.canBack = false;
    if (this.backBtn) this.backBtn.addEventListener('click', () => this.cancel());
    this.l = { user: q('#al-user'), pass: q('#al-pass'), remember: q('#al-remember'), msg: q('#al-msg'), submit: q('#al-submit') };
    this.r = {
      user: q('#ar-user'), userSt: q('#ar-user-st'), pass: q('#ar-pass'), checks: q('#ar-checks'), meter: q('#ar-meter'),
      strength: q('#ar-strength'), confirm: q('#ar-confirm'), confirmSt: q('#ar-confirm-st'), remember: q('#ar-remember'),
      msg: q('#ar-msg'), submit: q('#ar-submit'),
    };
    this.r.checks.innerHTML = checksHtml();
    this.resetEyes = [...el.querySelectorAll('[data-eye]')].map((b) => bindEye(b, q(`#${b.dataset.eye}`)));
    el.addEventListener('click', (e) => {
      const t = e.target.closest('[data-tab]');
      if (t) this.showTab(t.dataset.tab, true);
    });
    // I tasti scritti qui non arrivano al resto del gioco (menu, scorciatoie); Esc = «Indietro» quando c'è
    el.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.code === 'Escape' && this.canBack) { e.preventDefault(); this.cancel(); }
    });
    this.loginForm.addEventListener('submit', (e) => { e.preventDefault(); this.doLogin(); });
    this.regForm.addEventListener('submit', (e) => { e.preventDefault(); this.doRegister(); });
    this.l.user.addEventListener('input', () => { this.l.msg.textContent = ''; this.updateLock(); });
    this.l.pass.addEventListener('input', () => { if (!this.lockLeft()) this.l.msg.textContent = ''; });
    const live = () => this.updateRegister();
    this.r.user.addEventListener('input', live);
    this.r.pass.addEventListener('input', live);
    this.r.confirm.addEventListener('input', live);
    return true;
  }

  /** Mostra la schermata finché non si entra in un account; subito risolta se c'è già una sessione valida. */
  require() {
    const user = currentUser();
    if (user) return Promise.resolve({ user, resumed: true });
    return this.open();
  }

  /**
   * Apre la schermata. back = nome dell'account da cui si arriva («Cambia account / Esci»): compare «← Indietro»
   * (anche Esc), che chiude senza entrare e risolve { user: null, back: true }.
   */
  open(tab = null, { back = null } = {}) {
    if (!this.init()) return Promise.resolve({ user: null });
    if (this.resolve) return this.pending;
    this.busy = false;
    this.canBack = !!back && !!this.backBtn;
    if (this.backBtn) {
      this.backBtn.classList.toggle('hidden', !this.canBack);
      this.backBtn.title = back ? `Torna al menu come ${back}` : '';
    }
    this.loginForm.reset();
    this.regForm.reset();
    for (const r of this.resetEyes) r();
    this.l.remember.checked = true;
    this.r.remember.checked = true;
    this.l.msg.textContent = '';
    this.r.msg.textContent = '';
    this.welcome.classList.add('hidden');
    // Prima volta su questo dispositivo: si parte da «Crea account»
    const anyAccount = Object.keys(loadStore().users).length > 0;
    this.showTab(tab || (anyAccount ? 'login' : 'register'), false);
    this.updateRegister();
    this.el.classList.remove('hidden', 'leaving');
    this.pending = new Promise((resolve) => { this.resolve = resolve; });
    this.focusFirst();
    clearInterval(this.lockTimer);
    this.lockTimer = setInterval(() => this.updateLock(), 250);
    return this.pending;
  }

  get isOpen() {
    return !!this.el && !this.el.classList.contains('hidden');
  }

  /** «Indietro»: la schermata si chiude senza entrare in un account (solo se aperta da «Cambia account»). */
  cancel() {
    if (!this.isOpen || this.busy || !this.canBack) return;
    this.busy = true;
    this.canBack = false;
    clearInterval(this.lockTimer);
    if (document.activeElement && this.el.contains(document.activeElement)) document.activeElement.blur();
    this.loginForm.reset();
    this.regForm.reset();
    this.el.classList.add('leaving');
    setTimeout(() => {
      this.el.classList.add('hidden');
      this.el.classList.remove('leaving');
      this.backBtn.classList.add('hidden');
      this.busy = false;
      const done = this.resolve;
      this.resolve = null;
      if (done) done({ user: null, back: true });
    }, 380);
  }

  focusFirst() {
    setTimeout(() => {
      if (!this.isOpen || this.busy) return;
      // Su smartphone niente tastiera che compare da sola: si tocca il campo
      if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return;
      const f = this.tab === 'login' ? (this.l.user.value ? this.l.pass : this.l.user) : this.r.user;
      f.focus({ preventScroll: true });
    }, 80);
  }

  showTab(tab, focus) {
    this.tab = tab === 'register' ? 'register' : 'login';
    for (const t of this.tabs) {
      const on = t.dataset.tab === this.tab;
      t.classList.toggle('active', on);
      t.setAttribute('aria-selected', String(on));
    }
    this.loginForm.classList.toggle('hidden', this.tab !== 'login');
    this.regForm.classList.toggle('hidden', this.tab !== 'register');
    if (this.tab === 'login' && !this.l.user.value && this.r.user.value) this.l.user.value = this.r.user.value;
    this.updateLock();
    if (focus) this.focusFirst();
  }

  lockLeft() {
    const name = this.l.user.value.trim();
    return name ? lockRemaining(name) : 0;
  }

  updateLock() {
    if (!this.isOpen || this.tab !== 'login') return;
    const ms = this.lockLeft();
    if (ms > 0) {
      this.l.msg.textContent = lockText(ms);
      this.l.msg.classList.add('bad');
      this.locked = true;
    } else if (this.locked) {
      this.locked = false;
      this.l.msg.textContent = '';
    }
    this.l.submit.disabled = this.busy || ms > 0;
  }

  updateRegister() {
    const r = this.r;
    const name = r.user.value;
    const v = validateUsername(name);
    if (!name) setStatus(r.userSt, '', '4-16 caratteri: lettere, numeri, _ e .');
    else setStatus(r.userSt, v.ok ? 'ok' : 'bad', v.msg);
    renderChecks(r.checks, r.pass.value, name);
    renderStrength(r.meter, r.strength, r.pass.value, name);
    const pwOk = passwordValid(r.pass.value, name);
    if (!r.confirm.value) setStatus(r.confirmSt, '', '');
    else if (r.confirm.value === r.pass.value) setStatus(r.confirmSt, 'ok', 'Le password coincidono');
    else setStatus(r.confirmSt, 'bad', 'Le password non coincidono');
    r.submit.disabled = this.busy || !(v.ok && pwOk && r.confirm.value === r.pass.value);
    if (r.msg.textContent && !this.busy) r.msg.textContent = '';
  }

  setBusy(btn, on, label) {
    this.busy = on;
    if (on) { btn.dataset.label = btn.textContent; btn.textContent = label; }
    else if (btn.dataset.label) btn.textContent = btn.dataset.label;
    btn.disabled = on;
  }

  async doLogin() {
    if (this.busy || this.lockLeft() > 0) return;
    const l = this.l;
    this.setBusy(l.submit, true, 'Verifica…');
    let res;
    try {
      res = await login(l.user.value.trim(), l.pass.value, l.remember.checked);
    } catch (e) {
      res = { ok: false, msg: 'Errore imprevisto durante l\'accesso' };
    }
    this.setBusy(l.submit, false);
    if (res.ok) { this.finish(res, false); return; }
    l.msg.classList.add('bad');
    l.msg.textContent = attemptsText(res);
    this.locked = !!res.locked;
    l.pass.value = '';
    this.updateLock();
    if (!res.locked) (res.field === 'user' ? l.user : l.pass).focus({ preventScroll: true });
  }

  async doRegister() {
    if (this.busy) return;
    const r = this.r;
    this.setBusy(r.submit, true, 'Creazione…');
    let res;
    try {
      res = await register(r.user.value, r.pass.value, r.confirm.value, r.remember.checked);
    } catch (e) {
      res = { ok: false, msg: 'Errore imprevisto durante la registrazione' };
    }
    this.setBusy(r.submit, false);
    if (res.ok) { this.finish(res, true); return; }
    this.updateRegister();
    r.msg.classList.add('bad');
    r.msg.textContent = res.msg;
  }

  /** Benvenuto rapido, poi la schermata sparisce e si apre il menu. */
  finish(res, created) {
    this.busy = true;
    if (document.activeElement && this.el.contains(document.activeElement)) document.activeElement.blur();
    this.loginForm.classList.add('hidden');
    this.regForm.classList.add('hidden');
    this.canBack = false;
    if (this.backBtn) this.backBtn.classList.add('hidden');
    this.el.querySelector('#auth-welcome-t').textContent = created ? 'Account creato!' : 'Bentornato!';
    this.el.querySelector('#auth-welcome-n').textContent = res.user;
    this.welcome.classList.remove('hidden');
    // Le password non restano nei campi
    this.loginForm.reset();
    this.regForm.reset();
    clearInterval(this.lockTimer);
    setTimeout(() => {
      this.el.classList.add('leaving');
      setTimeout(() => {
        this.el.classList.add('hidden');
        this.el.classList.remove('leaving');
        this.welcome.classList.add('hidden');
        this.busy = false;
        const done = this.resolve;
        this.resolve = null;
        if (done) done({ user: res.user, created });
        if (res.migrated) setTimeout(() => toast('Il salvataggio già presente su questo dispositivo è stato collegato al tuo account.', 4200), 600);
      }, 380);
    }, 1100);
  }
}

export const authScreen = new AuthScreen();

/* =====================================================================
   Sezione «Account» delle Impostazioni del menu principale
   ===================================================================== */
/**
 * Riempie container con cambio password ed eliminazione dell'account connesso.
 * onDeleted: chiamata dopo l'eliminazione (si torna alla schermata di accesso). Ritorna la funzione di pulizia.
 */
export function renderAccountSettings(container, { onDeleted = null } = {}) {
  if (!container) return () => {};
  const user = currentUser();
  if (!user) { container.innerHTML = ''; return () => {}; }
  container.innerHTML = `
    <div class="acc-head">Account <span class="acc-user" data-notr>${esc(user)}</span></div>
    <form class="acc-form" id="acc-pass-form" novalidate autocomplete="on">
      <input type="text" name="username" autocomplete="username" value="${esc(user)}" hidden readonly>
      <div class="acc-title">Cambia password</div>
      <div class="auth-field"><label for="acc-old">Password attuale</label>
        <div class="auth-pass"><input id="acc-old" type="password" autocomplete="current-password" maxlength="64"><button type="button" class="auth-eye" data-eye="acc-old"></button></div></div>
      <div class="auth-field"><label for="acc-new">Nuova password</label>
        <div class="auth-pass"><input id="acc-new" type="password" autocomplete="new-password" maxlength="64"><button type="button" class="auth-eye" data-eye="acc-new"></button></div></div>
      <ul class="auth-checks" id="acc-checks">${checksHtml()}</ul>
      <div class="auth-strength"><div class="auth-meter" id="acc-meter" data-level="-1"><i></i><i></i><i></i><i></i></div><span>Robustezza:</span> <b id="acc-strength">—</b></div>
      <div class="auth-field"><label for="acc-confirm">Conferma nuova password</label>
        <div class="auth-pass"><input id="acc-confirm" type="password" autocomplete="new-password" maxlength="64"><button type="button" class="auth-eye" data-eye="acc-confirm"></button></div></div>
      <p class="auth-status" id="acc-confirm-st"></p>
      <p class="auth-msg" id="acc-pass-msg" role="alert"></p>
      <button type="submit" class="btn-ghost acc-btn" id="acc-pass-btn">Cambia password</button>
    </form>
    <form class="acc-form acc-danger" id="acc-del-form" novalidate>
      <div class="acc-title">Elimina account</div>
      <p class="acc-note">Cancella l'account e il suo salvataggio da questo dispositivo. Non si può annullare.</p>
      <div class="auth-field"><label for="acc-del-pass">Password</label>
        <div class="auth-pass"><input id="acc-del-pass" type="password" autocomplete="current-password" maxlength="64"><button type="button" class="auth-eye" data-eye="acc-del-pass"></button></div></div>
      <p class="auth-msg" id="acc-del-msg" role="alert"></p>
      <button type="submit" class="btn-ghost acc-btn acc-del-btn" id="acc-del-btn">Elimina account</button>
    </form>`;
  const q = (s) => container.querySelector(s);
  for (const b of container.querySelectorAll('[data-eye]')) bindEye(b, q(`#${b.dataset.eye}`));
  container.addEventListener('keydown', stop);
  const old = q('#acc-old');
  const pw = q('#acc-new');
  const confirm = q('#acc-confirm');
  const passMsg = q('#acc-pass-msg');
  const passBtn = q('#acc-pass-btn');
  const live = () => {
    renderChecks(q('#acc-checks'), pw.value, user);
    renderStrength(q('#acc-meter'), q('#acc-strength'), pw.value, user);
    const st = q('#acc-confirm-st');
    if (!confirm.value) setStatus(st, '', '');
    else setStatus(st, confirm.value === pw.value ? 'ok' : 'bad', confirm.value === pw.value ? 'Le password coincidono' : 'Le password non coincidono');
    passBtn.disabled = busy || !old.value || !passwordValid(pw.value, user) || pw.value !== confirm.value;
  };
  let busy = false;
  for (const i of [old, pw, confirm]) i.addEventListener('input', () => { passMsg.textContent = ''; live(); });
  live();
  q('#acc-pass-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy || passBtn.disabled) return;
    busy = true;
    passBtn.disabled = true;
    passMsg.className = 'auth-msg';
    passMsg.textContent = 'Verifica…';
    const res = await changePassword(old.value, pw.value, confirm.value);
    busy = false;
    passMsg.classList.add(res.ok ? 'ok' : 'bad');
    passMsg.textContent = res.ok ? res.msg : attemptsText(res);
    if (res.ok) { old.value = ''; pw.value = ''; confirm.value = ''; toast('Password cambiata', 2400); }
    else old.value = '';
    live();
  });

  const delPass = q('#acc-del-pass');
  const delMsg = q('#acc-del-msg');
  const delBtn = q('#acc-del-btn');
  delPass.addEventListener('input', () => { delMsg.textContent = ''; });
  q('#acc-del-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!delPass.value) { delMsg.className = 'auth-msg bad'; delMsg.textContent = 'Inserisci la password'; return; }
    const sure = await confirmDialog({
      title: 'Elimina account',
      text: 'L\'account e la sua partita salvata verranno cancellati per sempre da questo dispositivo. Continuare?',
      ok: 'Sì, elimina',
      cancel: 'Annulla',
    });
    if (!sure) return;
    busy = true;
    delBtn.disabled = true;
    delMsg.className = 'auth-msg';
    delMsg.textContent = 'Verifica…';
    const res = await deleteAccount(delPass.value);
    busy = false;
    delBtn.disabled = false;
    if (!res.ok) {
      delMsg.classList.add('bad');
      delMsg.textContent = attemptsText(res);
      delPass.value = '';
      return;
    }
    toast('Account eliminato', 2600);
    if (onDeleted) onDeleted();
  });

  return () => {
    container.removeEventListener('keydown', stop);
    container.innerHTML = '';
  };
}

/** I tasti scritti nei campi dell'account non arrivano al menu (ESC chiude ancora le Impostazioni). */
function stop(e) {
  if (e.code !== 'Escape') e.stopPropagation();
}
