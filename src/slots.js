// Multiplayer: posti condivisi. Ogni attività con posti distinti (tavoli del ristorante, panchine, sedili del taxi,
// corsie della piscina, canestri, PC dell'aula, poltrona del barbiere, confessionale, letti) scrive il posto che occupa
// nello stato inviato agli amici: `sl` = "tipo:luogo:posto" (es. "rt:2:3" = tavolo 2, posto 3; "bn:p14:1" = panchina
// p14, posto 1). Prima di sederti il gioco sceglie un posto che nessun amico occupa; se due giocatori prendono lo
// stesso posto nello stesso istante resta a chi ha la priorità (l'host, poi gli ospiti in ordine di arrivo) e l'altro
// passa al posto libero più vicino. Altri prefissi: "or:0" consolle dell'organo a canne (la suona uno alla volta), "sp:<n>"
// sportelli del Municipio, "po:<n>" sportelli delle Poste, "ag:<n>" consulenti dell'agenzia assicurativa, "gr:"/"gn:" tombe dei genitori e dei nonni.
// Qui anche i campi di rete delle attività condivise, sempre ripuliti:
// `sg` (gara o allenamento in corso), `tr` (seduto in un taxi), `tx` (il tuo taxi), `rb`/`rd` (conto e piatto al ristorante).
import * as THREE from 'three';
import { multiplayer } from './multiplayer.js';

const clamp = THREE.MathUtils.clamp;
const num = (v, lim) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= lim ? v : null);
const SLOT_RE = /^[a-z]{1,3}:[A-Za-z0-9:._-]{1,40}$/;
const ID_RE = /^[A-Za-z0-9]{1,8}$/;
const FRESH_MS = 4000; // stato più vecchio di così: l'amico non conta più per i posti
/** Conto massimo di un amico al ristorante accettato dalla rete (€). */
export const MAX_BILL = 2000;

/** Etichetta di posto ricevuta dalla rete, ripulita (null se non valida). */
export const cleanSlot = (v) => (typeof v === 'string' && SLOT_RE.test(v) ? v : null);
export const cleanId = (v) => (typeof v === 'string' && ID_RE.test(v) ? v : null);

/** Priorità di un giocatore nella stanza: 0 = host, poi gli ospiti in ordine di arrivo (g1, g2, … g19). */
export function idRank(id) {
  if (id === 'h') return 0;
  const n = parseInt(String(id || '').replace(/\D/g, ''), 10);
  return Number.isFinite(n) ? n : 1e6;
}

/** true se `a` ha la precedenza su `b` per un posto conteso (confronto numerico: g2 prima di g10). */
export function beats(a, b) {
  const ra = idRank(a), rb = idRank(b);
  return ra < rb || (ra === rb && String(a) < String(b));
}

/* ---------- Campi delle attività condivise (stato di rete) ---------- */
const SWIM_ST = new Set(['b', 'd', 's', 't', 'f']); // sul blocco, tuffo, nuoto, virata, arrivato
const TAXI_ST = new Set(['a', 'w', 'b', 'r', 'l']); // in arrivo, in attesa, a bordo, in corsa, se ne va

/**
 * Gara o allenamento in corso (`sg`):
 * - nuoto  { k: 'sw', l: corsia 0-9, p: metri 0-50, st, t: tempo finale, du: sfida }
 * - basket { k: 'bk', h: canestro 0/1, r: anello delle postazioni 0/1, s: postazione 0-4, p: punti, n: tiri, b: contatore dei tiri, m: segnato, o: mira, du }
 * - tennis { k: 'tn', x, z: posizione in campo (metri), w: colpo in corso }
 * - altre  { k: 'ar', s: sport } (partita a schermo intero: l'amico è occupato)
 */
export function cleanSport(v) {
  if (!v || typeof v !== 'object') return null;
  if (v.k === 'sw') {
    const l = Math.round(num(v.l, 20) ?? -1);
    if (l < 0 || l > 9) return null;
    return {
      k: 'sw', l, p: clamp(num(v.p, 100) ?? 0, 0, 50), st: SWIM_ST.has(v.st) ? v.st : 's',
      t: clamp(num(v.t, 10000) ?? 0, 0, 900), du: v.du ? 1 : 0,
    };
  }
  if (v.k === 'bk') {
    return {
      k: 'bk', h: v.h === 1 ? 1 : 0, r: v.r === 1 ? 1 : 0, s: clamp(Math.round(num(v.s, 10) ?? 0), 0, 4),
      p: clamp(Math.round(num(v.p, 100) ?? 0), 0, 15), n: clamp(Math.round(num(v.n, 100) ?? 0), 0, 15),
      b: clamp(Math.round(num(v.b, 100000) ?? 0), 0, 99999), m: v.m ? 1 : 0, o: clamp(num(v.o, 10) ?? 0, -1, 1), du: v.du ? 1 : 0,
    };
  }
  if (v.k === 'tn') return { k: 'tn', x: clamp(num(v.x, 100) ?? 0, -9, 9), z: clamp(num(v.z, 100) ?? 0, -18, 18), w: clamp(num(v.w, 10) ?? 0, 0, 1) };
  if (v.k === 'ar' && typeof v.s === 'string' && /^[a-z]{3,12}$/.test(v.s)) return { k: 'ar', s: v.s };
  return null;
}

/** Seduto in un taxi (`tr`): { d: id di chi l'ha chiamato, s: posto 1-3 }. */
export function cleanRide(v) {
  if (!v || typeof v !== 'object') return null;
  const d = cleanId(v.d);
  const s = Number.isInteger(v.s) && v.s >= 1 && v.s <= 3 ? v.s : null;
  return d && s ? { d, s } : null;
}

/** Il taxi chiamato da un amico (`tx`): posa, velocità, sterzo, luci e fase della corsa. */
export function cleanTaxi(v) {
  if (!v || typeof v !== 'object') return null;
  const x = num(v.x, 9000), y = num(v.y, 600), z = num(v.z, 9000);
  if (x == null || y == null || z == null) return null;
  return {
    x, y, z, h: num(v.h, 1000) ?? 0, sp: clamp(num(v.sp, 100) ?? 0, -5, 40), st: clamp(num(v.st, 10) ?? 0, -1, 1),
    li: clamp(Math.round(num(v.li, 10) ?? 0), 0, 5), s: TAXI_ST.has(v.s) ? v.s : 'r',
  };
}

const cleanDish = (v) => (typeof v === 'string' && /^[a-z0-9_]{1,32}$/.test(v) ? v : null);

/* ---------- Ultimo stato degli amici (grezzo) → campi ripuliti, calcolati una volta per pacchetto ---------- */
const infoCache = new WeakMap();

/** Campi utili dell'ultimo stato ricevuto da un amico (rec di multiplayer.peers), ripuliti. */
export function peerInfo(rec) {
  const s = rec && rec.last;
  if (!s || typeof s !== 'object') return null;
  let o = infoCache.get(s);
  if (!o) {
    o = {
      w: typeof s.w === 'string' ? s.w : '', a: typeof s.a === 'string' ? s.a : 'x', hid: !!s.hid,
      x: num(s.x, 9000), y: num(s.y, 600), z: num(s.z, 9000), f: num(s.f, 1000) ?? 0,
      po: typeof s.po === 'string' ? s.po : 'a', drv: !!s.v,
      sl: cleanSlot(s.sl), sg: cleanSport(s.sg), tr: s.v ? null : cleanRide(s.tr), tx: cleanTaxi(s.tx),
      rb: clamp(Math.round((num(s.rb, 1e7) ?? 0) * 100) / 100, 0, MAX_BILL), rd: cleanDish(s.rd),
    };
    infoCache.set(s, o);
  }
  return o;
}

/** Amici nella tua stessa città e nella stessa zona (all'aperto o lo stesso edificio), con stato recente. */
export function friendsHere(game, area = null) {
  const out = [];
  if (!game || !multiplayer.inRoom) return out;
  const where = area || game.mpArea();
  const t = performance.now();
  for (const [id, rec] of multiplayer.peers) {
    if (t - (rec.lastSeen || 0) > FRESH_MS) continue;
    const s = peerInfo(rec);
    if (!s || s.w !== game.worldKey || s.a !== where) continue;
    out.push({ id, name: rec.name || 'Amico', rec, s });
  }
  return out;
}

/** Amici nella tua città (qualsiasi zona), con stato recente. */
export function friendsInWorld(game) {
  const out = [];
  if (!game || !multiplayer.inRoom) return out;
  const t = performance.now();
  for (const [id, rec] of multiplayer.peers) {
    if (t - (rec.lastSeen || 0) > FRESH_MS) continue;
    const s = peerInfo(rec);
    if (s && s.w === game.worldKey) out.push({ id, name: rec.name || 'Amico', rec, s });
  }
  return out;
}

/** Posti occupati dagli amici con un certo prefisso ('rt:2:', 'bn:'…): Map(posto → id di chi lo tiene). */
export function friendSlots(game, prefix, area = null) {
  const map = new Map();
  for (const f of friendsHere(game, area)) {
    const sl = f.s.sl;
    if (!sl || !sl.startsWith(prefix)) continue;
    const cur = map.get(sl);
    if (!cur || beats(f.id, cur)) map.set(sl, f.id);
  }
  return map;
}

/** Chi tiene un posto (id) o null. */
export function slotHolder(game, slot, area = null) {
  return slot ? friendSlots(game, slot, area).get(slot) || null : null;
}

/** true se un amico con la precedenza siede proprio sul tuo posto (allora tocca a te spostarti). */
export function slotLost(game, slot, area = null) {
  const holder = slotHolder(game, slot, area);
  return !!holder && beats(holder, multiplayer.selfId);
}

/** Nome di un amico della stanza (o «Amico»). */
export function friendName(id) {
  const rec = multiplayer.peers.get(id);
  return (rec && rec.name) || 'Amico';
}
