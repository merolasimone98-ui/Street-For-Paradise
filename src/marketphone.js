// Schermate di PassaMano sul telefono (usedmarket.js): i tuoi annunci, i messaggi, gli annunci degli amici, il nuovo annuncio
// e la chat. L'app è chiara dentro il telefono scuro, come un vero sito di annunci: l'elemento che la distingue è il
// cartello VENDESI sulla foto (arancio fluorescente, lettere nere) con il prezzo, e la targa disegnata com'è sul veicolo.
// html(schermata) dà il contenuto, action(dati) risponde ai tocchi (data-tb="market" data-a="…"), onInput ai campi.
import { formatMoney } from './birthdata.js';
import { kindIcon } from './vehicle.js';
import { VEHICLE_MODELS } from './items.js';
import { clockOf } from './railway.js';
import { audio } from './audio.js';
import { PHOTO_MAX } from './phonecam.js';
import { multiplayer } from './multiplayer.js';
import { FACES, condText, kmText, nice, priceMood, valueOf } from './marketdata.js';

export const MARKET_SCREENS = new Set(['market', 'mkpick', 'mkedit', 'mkad', 'mkchat', 'mkfriend']);
export const MARKET_TITLES = { market: 'PassaMano', mkpick: 'Vendi un veicolo', mkedit: 'Nuovo annuncio', mkad: 'Il tuo annuncio', mkfriend: 'In vendita' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const btn = (a, text, cls = '', extra = '') => `<button type="button" class="${cls}" data-tb="market" data-a="${a}" ${extra}>${text}</button>`;
/** Quanto cambia il prezzo a ogni tocco di − e +. */
export const stepOf = (p) => (p < 300 ? 10 : p < 1500 ? 50 : p < 6000 ? 100 : p < 20000 ? 250 : p < 60000 ? 500 : 2500);
const TYPING = 2.2; // s finali dell'attesa in cui si vede «sta scrivendo…»
const DEAD = new Set(['closed', 'done']);

export const plateHtml = (plate) => (plate ? `<span class="mk-plate" data-notr>${esc(plate)}</span>` : '<span class="mk-plate none">Senza targa</span>');
export const signHtml = (price, src, cls = '') => `<span class="mk-pic ${cls}">${src ? `<img src="${src}" alt="">` : '<i class="mk-nopic">📷</i>'}<span class="mk-sign"><b>Vendesi</b><em>${formatMoney(price)}</em></span></span>`;
export const faceHtml = (who) => `<span class="mk-face" style="background:${FACES[(who.f || 0) % FACES.length]}" data-notr>${esc(who.n.split(' ').map((x) => x[0]).slice(0, 2).join('').toUpperCase())}</span>`;

export class MarketPhone {
  constructor(market) {
    this.m = market;
    this.tab = 'ads';
    this.adId = null;
    this.chatId = null;
    this.shot = 0; // foto mostrata in grande
    this.mode = null; // 'counter' | 'price' | 'drop' (conferma del ritiro)
    this.bid = 0; // prezzo della tua controproposta
    this.msg = '';
    this.sig = '';
    this.root = document.getElementById('phone-dock');
    this._input = (e) => this.onInput(e);
    this._key = (e) => { if (e.key === 'Enter' && e.target.dataset && e.target.dataset.keep === 'mkmsg') { e.preventDefault(); this.action({ a: 'send' }, market.game.tabMenu); } };
    this.root.addEventListener('input', this._input);
    this.root.addEventListener('keydown', this._key);
  }

  dispose() {
    this.root.removeEventListener('input', this._input);
    this.root.removeEventListener('keydown', this._key);
  }

  get menu() { return this.m.game.tabMenu; }
  get screen() { return this.menu.phoneOpen ? this.menu.phoneScreen : null; }
  watching(c) { return this.screen === 'mkchat' && this.chatId === c.id; }

  /** Ridisegna il telefono se sta mostrando PassaMano (o la schermata Home, per il pallino dei messaggi). */
  refresh() { const s = this.screen; if (s && (s === 'home' || MARKET_SCREENS.has(s))) this.menu.renderPhone(); }

  /** Ogni quarto di secondo: la schermata si ridisegna solo se è cambiato qualcosa che si vede. */
  tick() {
    const s = this.screen;
    if (!s || !MARKET_SCREENS.has(s)) return;
    const c = s === 'mkchat' ? this.m.chat(this.chatId) : null;
    const sig = c ? `${c.st}|${c.wait && c.wait.t < TYPING ? 1 : 0}|${c.st === 'set' ? Math.round(c.when - this.m.now) : ''}` : s === 'market' ? this.m.data.ads.map((a) => a.views).join() : '';
    if (sig !== this.sig) { this.sig = sig; if (s !== 'mkedit') this.menu.renderPhone(); }
  }

  title(screen) {
    if (screen !== 'mkchat') return esc(MARKET_TITLES[screen] || '');
    const c = this.m.chat(this.chatId);
    return c ? `<i data-notr>${esc(c.who.n)}</i>` : '';
  }

  html(screen) {
    switch (screen) {
      case 'mkpick': return this.pick();
      case 'mkedit': return this.edit();
      case 'mkad': return this.own();
      case 'mkchat': return this.talk();
      case 'mkfriend': return this.m.net.adHtml();
      default: return this.home();
    }
  }

  /* ---------- Annunci, messaggi, amici ---------- */
  home() {
    const m = this.m, un = m.unread(), room = multiplayer.inRoom;
    if (this.tab === 'friends') { if (room) m.net.seen(); else this.tab = 'ads'; }
    const tab = (id, label, n = 0) => btn('tab', `${label}${n ? ` <i data-notr>${n}</i>` : ''}`, this.tab === id ? 'on' : '', `data-v="${id}"`);
    const tabs = `<div class="mk-tabs">${tab('ads', 'I miei')}${tab('chats', 'Messaggi', un)}${room ? tab('friends', 'Amici', m.net.fresh()) : ''}</div>`;
    return tabs + (this.tab === 'chats' ? this.chats() : this.tab === 'friends' ? m.net.listHtml() : this.ads());
  }

  ads() {
    const m = this.m, D = m.data, g = m.game;
    const away = !m.home && D.ads.length ? `<p class="mk-note">${g.guest ? 'Sei ospite di un amico: qui il tuo annuncio lo vedono gli amici della stanza.' : 'Sei in viaggio: gli acquirenti ti scriveranno quando torni a casa.'}</p>` : '';
    const list = D.ads.map((a) => {
      const n = D.chats.filter((c) => c.ad === a.id && c.st !== 'closed').length, set = D.chats.find((c) => c.ad === a.id && c.st === 'set');
      return btn('ad', `${signHtml(a.price, m.thumb(a))}<span class="mk-line"><b>${esc(a.name)}</b>${plateHtml(a.plate)}</span><span class="mk-line soft"><span>${kmText(a.km)}</span><span>${condText(a.cond)}</span><span>${set ? `Appuntamento ${m.when(set.when)}` : n ? `${n} in trattativa` : a.views === 1 ? '1 visita' : `${a.views} visite`}</span></span>`, 'mk-ad', `data-id="${a.id}"`);
    }).join('');
    const sold = D.sold.length ? `<h4>Venduti</h4><div class="mk-sold">${D.sold.slice(0, 6).map((s) => `<div><b>${esc(s.name)}</b><em>${formatMoney(s.price)}</em><small data-notr>${esc(s.who)}</small></div>`).join('')}</div>` : '';
    const empty = D.ads.length ? '' : '<div class="mk-empty"><b>Vendi quello che non guidi più</b><p>Fotografa un tuo veicolo, scegli il prezzo e pubblica. Chi è interessato ti scrive qui.</p></div>';
    return `<div class="mk-body">${away}${empty}${list}${btn('new', 'Vendi un veicolo', 'mk-go')}${sold}</div>`;
  }

  chats() {
    const m = this.m, D = m.data;
    if (!D.chats.length) return '<div class="mk-body"><div class="mk-empty"><b>Nessun messaggio</b><p>Quando qualcuno è interessato a un tuo annuncio, lo trovi qui.</p></div></div>';
    return `<div class="mk-body flat">${D.chats.map((c) => {
      const last = c.msgs[c.msgs.length - 1], src = m.thumb(m.net.adOf(c)) || c.thumb || '';
      const text = c.wait && c.wait.t < TYPING ? '<small class="typing">sta scrivendo…</small>' : `<small ${c.peer && last && !last.k ? 'data-notr' : ''}>${last ? esc(last.t) : ''}</small>`;
      return btn('chat', `${faceHtml(c.who)}<span class="mk-who"><b data-notr>${esc(c.who.n)}</b>${text}</span>${src ? `<img src="${src}" alt="">` : ''}${c.unread ? `<i class="mk-dot" data-notr>${c.unread}</i>` : ''}`, `mk-chat ${c.st === 'closed' ? 'off' : ''}`, `data-id="${c.id}"`);
    }).join('')}</div>`;
  }

  /* ---------- Nuovo annuncio ---------- */
  pick() {
    const m = this.m, D = m.data, list = m.forSale(), far = m.net.sale.far();
    if (!list.length && !far.length) return `<div class="mk-body"><div class="mk-empty"><b>Nessun veicolo da vendere</b><p>Qui compaiono i veicoli di tua proprietà che si trovano in questa città.</p></div></div>`;
    return `<div class="mk-body flat">${list.map((v) => {
      const on = D.ads.some((a) => a.uid === v.uid);
      return btn('pick', `<span class="mk-ic">${kindIcon(v.kind)}</span><span class="mk-who"><b>${esc(v.name)}</b><small>${m.where(v)}</small></span><em>${on ? 'Online' : formatMoney(valueOf(v))}</em>`, 'mk-chat', `data-uid="${v.uid}" ${on ? 'disabled' : ''}`);
    }).join('')}${far.map((s) => {
      const on = D.ads.some((a) => a.uid === s.uid), M = VEHICLE_MODELS[s.model];
      return btn('bring', `<span class="mk-ic">${kindIcon(M.kind)}</span><span class="mk-who"><b>${esc(M.name)}</b><small>È nella tua città</small></span><em>${on ? 'Online' : 'Fallo arrivare'}</em>`, 'mk-chat', `data-uid="${esc(s.uid)}" ${on ? 'disabled' : ''}`);
    }).join('')}</div>`;
  }

  photos(target) {
    return `<div class="mk-shots">${Array.from({ length: PHOTO_MAX }, (_, i) => (target.photos[i]
      ? `<span><img src="${target.photos[i].src}" alt="">${btn('unshot', '✕', '', `data-i="${i}" aria-label="Togli la foto"`)}</span>`
      : btn('shoot', i === target.photos.length ? '<b>📷</b>Scatta' : '', i === target.photos.length ? 'next' : '', i === target.photos.length ? '' : 'disabled'))).join('')}</div>`;
  }

  /** Tabella dei dati: sono presi dal veicolo, non si scrivono a mano. */
  sheet(rows) { return `<dl class="mk-data">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`; }

  /** Prezzo con − e +, campo da scrivere e indicatore «affare / giusto / alto». */
  priceBox(price, value) {
    const M = priceMood(price / value);
    return `<div class="mk-price">${btn('less', '−', '', 'aria-label="Abbassa il prezzo"')}<label><span data-notr>€</span><input data-keep="mkprice" inputmode="numeric" autocomplete="off" maxlength="7" value="${price}" aria-label="Prezzo"></label>${btn('plus', '+', '', 'aria-label="Alza il prezzo"')}</div>
      <div class="mk-gauge ${M.id}"><i style="left:${this.mark(price / value)}%"></i></div><p class="mk-mood">${M.text}</p>`;
  }

  mark(r) { return Math.max(2, Math.min(98, r <= 0.85 ? (r / 0.85) * 24 : r <= 1.04 ? 24 + ((r - 0.85) / 0.19) * 26 : r <= 1.45 ? 50 + ((r - 1.04) / 0.41) * 34 : 84 + Math.min(1, (r - 1.45) / 1.2) * 14)); }

  edit() {
    const m = this.m, d = m.data.draft, v = d && m.vehicle(d.uid);
    if (!v) return '<div class="mk-body"><div class="mk-empty"><b>Questo veicolo non è più tuo</b></div></div>';
    const f = m.facts(v);
    return `<div class="mk-body"><h3>${esc(v.name)}</h3>${this.photos(d)}${this.msg ? `<p class="mk-msg">${this.msg}</p>` : ''}${this.why ? btn('nav', '📍 Portami al veicolo', 'mk-alt', `data-uid="${v.uid}"`) : ''}
      ${this.sheet([['Condizioni', `<b>${condText(f.cond)}</b> <span data-notr>${f.cond}%</span>`], ['Chilometri', kmText(f.km)], ['Targa', plateHtml(f.plate)], ['Dove si trova', `<span class="w">${m.where(v)}</span>`]])}
      <h4>Prezzo</h4>${this.priceBox(d.price, f.value)}
      ${this.sheet([['Valore tra privati', formatMoney(f.value)], ['Dal concessionario', formatMoney(m.game.vehicleSellPrice(v))]])}
      ${btn('publish', 'Pubblica l\'annuncio', 'mk-go', d.photos.length ? '' : 'disabled')}${d.photos.length ? '' : '<p class="mk-hint">Scatta almeno una foto per pubblicare.</p>'}</div>`;
  }

  /* ---------- Il tuo annuncio ---------- */
  own() {
    const m = this.m, ad = m.ad(this.adId);
    if (!ad) return '<div class="mk-body"><div class="mk-empty"><b>L\'annuncio non c\'è più</b></div></div>';
    const v = m.vehicle(ad.uid), chats = m.data.chats.filter((c) => c.ad === ad.id && c.st !== 'closed');
    if (this.shot >= ad.photos.length) this.shot = 0;
    const strip = ad.photos.length > 1 ? `<div class="mk-strip">${ad.photos.map((p, i) => btn('look', `<img src="${p.src}" alt="">`, i === this.shot ? 'on' : '', `data-i="${i}" aria-label="Foto ${i + 1}"`)).join('')}</div>` : '';
    const talk = chats.map((c) => btn('chat', `${faceHtml(c.who)}<span class="mk-who"><b data-notr>${esc(c.who.n)}</b><small>${this.stage(c)}</small></span>${c.unread ? `<i class="mk-dot" data-notr>${c.unread}</i>` : '<em>›</em>'}`, 'mk-chat', `data-id="${c.id}"`)).join('');
    const drop = this.mode === 'drop' ? `<p class="mk-hint">L'annuncio sparisce e le trattative si chiudono.</p>${btn('dropyes', 'Sì, ritira l\'annuncio', 'mk-alt bad')}${btn('back', 'Tienilo online', 'mk-alt')}` : btn('drop', 'Ritira l\'annuncio', 'mk-alt');
    return `<div class="mk-body">${signHtml(ad.price, ad.photos[this.shot].src, 'big')}${strip}
      <span class="mk-line"><b>${esc(ad.name)}</b>${plateHtml(ad.plate)}</span>
      ${this.sheet([['Condizioni', `<b>${condText(ad.cond)}</b> <span data-notr>${ad.cond}%</span>`], ['Chilometri', kmText(ad.km)], ['Visite', String(ad.views)], ...(v ? [['Dove si trova', `<span class="w">${m.where(v)}</span>`]] : [])])}
      ${talk ? `<div class="mk-group">${talk}</div>` : `<p class="mk-hint">${ad.st === 'on' ? priceMood(ad.price / ad.value).text : ''}</p>`}
      ${this.mode === 'price' ? `<h4>Nuovo prezzo</h4>${this.priceBox(this.bid, ad.value)}${btn('saveprice', 'Aggiorna il prezzo', 'mk-go')}` : btn('reprice', 'Cambia prezzo', 'mk-alt')}
      ${ad.photos.length < PHOTO_MAX && v ? btn('shoot', 'Aggiungi una foto', 'mk-alt') : ''}${this.msg ? `<p class="mk-msg">${this.msg}</p>` : ''}${drop}</div>`;
  }

  /** A che punto è la trattativa, in due parole. */
  stage(c) {
    if (c.st === 'set') return `Appuntamento ${this.m.when(c.when)}`;
    if (c.st === 'time' || c.st === 'timeBack') return `D'accordo a ${formatMoney(c.price)}: scegliete l'orario`;
    if (c.st === 'offer') return `${c.by === 's' ? 'Hai proposto' : 'Offre'} ${formatMoney(c.offer)}`;
    if (c.st === 'done') return 'Venduto';
    if (c.st === 'missed') return 'Appuntamento saltato';
    return 'Vuole informazioni';
  }

  /* ---------- Chat ---------- */
  talk() {
    const m = this.m, c = m.chat(this.chatId);
    if (!c) return '<div class="mk-body"><div class="mk-empty"><b>La chat non c\'è più</b></div></div>';
    c.unread = 0;
    const ad = m.net.adOf(c), src = m.thumb(ad) || c.thumb || '', gone = c.buy && !m.net.online(c.peer) && !DEAD.has(c.st) ? 'Annuncio di un amico' : 'Annuncio chiuso';
    const head = btn(!ad ? 'noop' : c.buy ? 'friend' : 'ad', `${src ? `<img src="${src}" alt="">` : ''}<span class="mk-who"><b>${esc(c.name)}</b><small>${c.st === 'done' ? `${c.buy ? 'Comprato' : 'Venduto'} a ${formatMoney(c.price)}` : ad ? formatMoney(ad.price) : gone}</small></span>`, 'mk-top', ad ? `data-id="${ad.id}" ${c.buy ? `data-p="${c.peer}"` : ''}` : '');
    let day = null;
    const now = Math.floor(m.now / 1440);
    const bubbles = c.msgs.map((x) => {
      const d = Math.floor(x.at / 1440), sep = d !== day ? `<p class="mk-day">${d === now ? 'Oggi' : d === now - 1 ? 'Ieri' : `Giorno ${d + 1}`}</p>` : '';
      day = d;
      if (x.m === 2) return `${sep}<p class="mk-day event">${esc(x.t)}</p>`;
      return `${sep}<p class="mk-b ${x.m ? 'me' : ''}"><span ${c.peer && !x.k ? 'data-notr' : ''}>${esc(x.t)}</span><time data-notr>${clockOf(x.at)}</time></p>`;
    }).join('');
    const typing = c.wait && c.wait.t < TYPING ? '<p class="mk-b typing" aria-label="sta scrivendo"><i></i><i></i><i></i></p>' : '';
    return `${head}<div class="mk-talk" data-bottom>${bubbles}${c.st === 'set' ? this.date(c) : ''}${typing}</div>${this.replies(c)}`;
  }

  /** Il promemoria dell'appuntamento, come il foglietto di un calendario. */
  date(c) {
    const left = Math.round(c.when - this.m.now), h = Math.floor(left / 60), min = left % 60;
    const soon = left <= 0 ? 'Adesso' : h ? `Tra ${h} h${min ? ` ${min} min` : ''}` : `Tra ${min} min`;
    return `<div class="mk-date"><span class="mk-leaf"><small>${this.m.when(c.when).split(' ')[0]}</small><b data-notr>${clockOf(c.when)}</b></span><span class="mk-who"><b>${c.peer ? this.m.net.sale.here('Davanti al garage') : 'Al tuo garage'}</b><small>${soon}</small></span><em>${formatMoney(c.price)}</em>
      <div>${btn('nav', '📍 Portami lì', '', 'data-uid=""')}${btn('move', 'Cambia orario')}${btn('cancel', 'Annulla', 'bad')}</div></div>`;
  }

  replies(c) {
    if (c.peer) return this.m.net.repliesHtml(c);
    const ops = this.m.options(c);
    if (!ops.length) return '';
    if (this.mode === 'counter' && c.st === 'offer') {
      return `<div class="mk-reply"><div class="mk-price small">${btn('bidless', '−', '', 'aria-label="Abbassa la cifra"')}<b>${formatMoney(this.bid)}</b>${btn('bidplus', '+', '', 'aria-label="Alza la cifra"')}</div>${btn('bidsend', `Proponi ${formatMoney(this.bid)}`, 'mk-go')}${btn('back', 'Indietro', 'mk-alt')}</div>`;
    }
    const label = c.st === 'time' ? '<p class="mk-hint">Quando può venire?</p>' : '';
    return `<div class="mk-reply ${c.st === 'time' ? 'times' : c.st === 'offer' ? 'deal' : ''}">${label}${ops.map((o) => btn('say', esc(o.text), o.id === 'accept' || o.id === 'timeYes' ? 'main' : '', `data-id="${o.id}" data-at="${o.at || 0}"`)).join('')}</div>`;
  }

  /* ---------- Tocchi ---------- */
  open(screen, reset = false) { this.msg = ''; this.why = false; this.mode = null; this.sig = ''; this.menu.phoneGo(screen, reset); }

  /** Apre la chat da una notifica o dall'elenco. */
  show(c) { this.chatId = c.id; this.open('mkchat'); }

  action(d, menu) {
    const m = this.m, D = m.data, g = m.game, scr = menu.phoneScreen, target = scr === 'mkad' ? m.ad(this.adId) : D.draft, c = m.chat(this.chatId);
    switch (d.a) {
      case 'tab': this.tab = d.v; break;
      case 'new': {
        const list = m.forSale();
        if (D.draft && m.vehicle(D.draft.uid)) { this.open('mkedit'); return; }
        if (list.length === 1 && !D.ads.some((a) => a.uid === list[0].uid)) { m.startDraft(list[0]); this.open('mkedit'); return; }
        this.open('mkpick');
        return;
      }
      case 'pick': { const v = m.vehicle(d.uid); if (!v) break; m.startDraft(v); this.open('mkedit'); menu.phoneStack = menu.phoneStack.filter((s) => s !== 'mkpick'); return; }
      case 'ad': this.adId = d.id; this.shot = 0; this.open('mkad'); return;
      case 'chat': this.chatId = d.id; this.open('mkchat'); return;
      case 'look': this.shot = Number(d.i); break;
      case 'shoot': { if (!target) break; const why = m.shoot(target); this.msg = why || ''; this.why = !!why && scr === 'mkedit'; if (!why) return; audio.error(); break; }
      case 'unshot': if (target) { target.photos.splice(Number(d.i), 1); this.msg = ''; } break;
      case 'less': case 'plus': {
        const p = scr === 'mkad' ? this.bid : D.draft.price, s = stepOf(d.a === 'less' ? p - 1 : p), q = Math.max(5, d.a === 'less' ? Math.ceil(p / s - 1) * s : Math.floor(p / s + 1) * s);
        if (scr === 'mkad') this.bid = q; else m.setDraftPrice(q);
        break;
      }
      case 'publish': { const why = m.publish(); if (why) { this.msg = why; audio.error(); break; } this.shot = 0; this.tab = 'ads'; menu.phoneStack = ['home', 'market']; this.msg = ''; this.why = false; menu.phoneScreen = 'mkad'; g.toast('Annuncio pubblicato: ti avviso appena qualcuno scrive.', 3200); break; }
      case 'reprice': this.mode = 'price'; this.bid = target ? target.price : 0; break;
      case 'saveprice': if (target) { m.setPrice(target, this.bid); audio.confirm(); } this.mode = null; break;
      case 'drop': this.mode = 'drop'; break;
      case 'dropyes': if (target) m.withdraw(target); this.mode = null; menu.phoneBack(); return;
      case 'back': this.mode = null; break;
      case 'nav': {
        const v = d.uid ? m.vehicle(d.uid) : null, G = g.world.homeGarage, at = c && c.peer && scr === 'mkchat' ? m.net.place() : v && !v.inGarage ? { x: v.body.position.x, z: v.body.position.z, name: v.name } : G && { x: G.x, z: G.z, name: 'Garage di casa' };
        if (at) { g.nav.setTarget({ x: at.x, z: at.z, name: at.name, sub: 'PassaMano' }); g.toast(`📍 Navigatore: ${at.name}`, 2200); }
        break;
      }
      case 'say': {
        if (!c) break;
        if (d.id === 'counter') { this.mode = 'counter'; const ad = m.ad(c.ad); this.bid = nice((c.offer + (ad ? ad.price : c.offer)) / 2); break; }
        this.mode = null;
        m.choose(c, d.id, Number(d.at));
        break;
      }
      case 'bidless': case 'bidplus': {
        const ad = c && m.ad(c.ad);
        if (!ad) break;
        const s = Math.max(5, nice((ad.price - c.offer) / 8));
        this.bid = Math.max(c.offer, Math.min(ad.price, this.bid + (d.a === 'bidless' ? -s : s)));
        break;
      }
      case 'bidsend': this.mode = null; if (c) m.choose(c, 'counter', this.bid); break;
      case 'move': case 'cancel': if (c) { if (c.peer) m.net.action(d, c); else m.choose(c, d.a); } break;
      default: if (m.net.action(d, c)) return; break;
    }
    menu.renderPhone();
  }

  /** Prezzo scritto a mano: l'indicatore si aggiorna senza ridisegnare il campo. */
  onInput(e) {
    const el = e.target;
    if (el.dataset && el.dataset.keep === 'mkbid') { this.m.net.onBid(el); return; }
    if (!el.dataset || el.dataset.keep !== 'mkprice') return;
    const p = Math.min(999000, Number(el.value.replace(/\D/g, '')) || 0), m = this.m, own = this.screen === 'mkad', ad = own ? m.ad(this.adId) : null;
    if (el.value !== String(p || '')) el.value = p || '';
    if (own) this.bid = Math.max(5, p); else m.setDraftPrice(p);
    const v = own ? null : m.vehicle(m.data.draft.uid), value = own ? ad.value : valueOf(v), M = priceMood(Math.max(5, p) / value), box = this.root.querySelector('.mk-gauge');
    if (!box) return;
    box.className = `mk-gauge ${M.id}`;
    box.firstElementChild.style.left = `${this.mark(Math.max(5, p) / value)}%`;
    this.root.querySelector('.mk-mood').textContent = M.text;
  }
}
