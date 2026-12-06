// Multiplayer: pannello «Stanza amici» (nickname, Crea Stanza con codice SFP-XXXX e Copia Codice, Unisciti con il codice,
// stato della connessione, giocatori connessi, Disconnetti) e chat rapida in basso a sinistra (T a piedi, Y o Invio ovunque).
// Il pannello si apre dal menu principale e dal menu di pausa; i testi dei giocatori non vengono mai tradotti (data-notr).
import { multiplayer, MP_MAX_PLAYERS, MP_CHAT_MAX, MP_NAME_MAX, parseRoomCode, cleanName } from './multiplayer.js';
import { colorFor } from './remoteplayers.js';
import { $, toast } from './ui.js';
import { audio, bindUiSounds } from './audio.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* =====================================================================
   Pannello «Multiplayer · Stanza amici»
   ===================================================================== */
class MultiplayerPanel {
  constructor() {
    this.root = $('mp-panel');
    this.nameInput = $('mp-name');
    this.codeInput = $('mp-join-code');
    this.statusEl = $('mp-status');
    this.statusText = $('mp-status-text');
    this.codeBox = $('mp-code-box');
    this.codeEl = $('mp-code');
    this.list = $('mp-list');
    this.count = $('mp-count');
    this.leaveBtn = $('mp-leave');
    this.hostBtn = this.root.querySelector('[data-mp="host"]');
    this.joinBtn = this.root.querySelector('[data-mp="join"]');
    this.ctx = null; // { game?, character?, canJoin?, onClose? }
    this.nameInput.maxLength = MP_NAME_MAX;
    bindUiSounds(this.root);
    this.root.addEventListener('click', (e) => this.onClick(e));
    // Codice in maiuscolo mentre lo scrivi (SFP-1234)
    this.codeInput.addEventListener('input', () => {
      const v = this.codeInput.value.toUpperCase().replace(/[^A-Z0-9-\s]/g, '');
      if (v !== this.codeInput.value) this.codeInput.value = v;
    });
    // Fase di cattura: ESC chiude il pannello e Invio/Tab non arrivano al menu o al gioco
    window.addEventListener('keydown', (e) => this.onKey(e), true);
    multiplayer.on('status', () => this.render());
    multiplayer.on('roster', () => this.render());
  }

  get isOpen() {
    return !this.root.classList.contains('hidden');
  }

  /**
   * @param {{ game?: object, character?: object, canJoin?: () => (string|null), onClose?: () => void }} opts
   *   canJoin: messaggio d'errore se non puoi entrare in una stanza (es. nessun personaggio salvato)
   */
  open(opts = {}) {
    this.ctx = opts;
    if (!multiplayer.role) this.nameInput.value = multiplayer.defaultName(opts.character || null);
    this.root.classList.remove('hidden');
    this.render();
    setTimeout(() => {
      if (!this.isOpen) return;
      (multiplayer.role ? this.root.querySelector('[data-mp="close"]') : this.nameInput.value ? this.codeInput : this.nameInput).focus({ preventScroll: true });
    }, 60);
  }

  /** silent = senza richiamare onClose (la partita viene smontata). */
  close(silent = false) {
    if (!this.isOpen) return;
    this.root.classList.add('hidden');
    if (document.activeElement && this.root.contains(document.activeElement)) document.activeElement.blur();
    const cb = this.ctx && this.ctx.onClose;
    this.ctx = null;
    if (cb && !silent) cb();
  }

  onKey(e) {
    if (!this.isOpen) return;
    if (e.code === 'Escape') {
      if (document.querySelector('#modal:not(.hidden)')) return;
      e.preventDefault();
      e.stopPropagation();
      this.close();
    } else if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      e.stopPropagation();
      if (document.activeElement === this.codeInput) { e.preventDefault(); this.join(); }
      else if (document.activeElement === this.nameInput) e.preventDefault();
    } else if (e.code === 'Tab') {
      e.stopPropagation(); // Tab sposta il fuoco nel pannello (il gioco non apre l'inventario)
    }
  }

  onClick(e) {
    if (e.target === this.root) { this.close(); return; }
    const b = e.target.closest('[data-mp]');
    if (!b || b.disabled) return;
    const a = b.dataset.mp;
    if (a === 'close') this.close();
    else if (a === 'host') this.host();
    else if (a === 'join') this.join();
    else if (a === 'copy') this.copy();
    else if (a === 'leave') this.leave();
  }

  nameValue() {
    return cleanName(this.nameInput.value || multiplayer.defaultName(this.ctx ? this.ctx.character : null));
  }

  async host() {
    if (multiplayer.role || multiplayer.busy) return;
    const ok = await multiplayer.host(this.nameValue(), this.ctx ? this.ctx.character : null);
    if (ok) audio.confirm();
    else if (multiplayer.status === 'error') audio.error();
  }

  async join() {
    if (multiplayer.role || multiplayer.busy) return;
    const block = this.ctx && this.ctx.canJoin ? this.ctx.canJoin() : null;
    if (block) { multiplayer.setStatus('error', block); audio.error(); return; }
    if (!parseRoomCode(this.codeInput.value)) {
      multiplayer.setStatus('error', 'Codice stanza non valido: usa il formato SFP-1234.');
      audio.error();
      this.codeInput.focus();
      return;
    }
    // Dal menu principale: appena l'host è in città si parte con il proprio personaggio salvato
    multiplayer.joinFromMenu = !(this.ctx && this.ctx.game);
    const ok = await multiplayer.join(this.codeInput.value, this.nameValue(), this.ctx ? this.ctx.character : null);
    if (ok) audio.confirm();
    else if (multiplayer.status === 'error') audio.error();
  }

  async copy() {
    const code = multiplayer.code;
    if (!code) return;
    let ok = false;
    try {
      await navigator.clipboard.writeText(code);
      ok = true;
    } catch (e) {
      // Ripiego senza permessi per gli appunti: selezione nascosta + comando di copia
      const ta = document.createElement('textarea');
      ta.value = code;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      ta.remove();
    }
    if (ok) audio.click();
    toast(ok ? `Codice ${code} copiato: mandalo agli amici!` : `Copia non riuscita: il codice è ${code}`, 2600);
  }

  leave() {
    multiplayer.leave('left');
    audio.click();
  }

  render() {
    if (!this.isOpen) return;
    const mp = multiplayer;
    const locked = mp.busy || !!mp.role;
    this.statusText.textContent = mp.statusText;
    this.statusEl.dataset.state = mp.busy ? 'busy' : mp.status;
    this.hostBtn.disabled = locked;
    this.joinBtn.disabled = locked;
    this.nameInput.disabled = locked;
    this.codeInput.disabled = locked;
    this.codeBox.classList.toggle('hidden', !(mp.role === 'host' && mp.code));
    if (mp.code) this.codeEl.textContent = mp.code;
    $('mp-host-card').classList.toggle('dim', mp.role === 'guest');
    $('mp-join-card').classList.toggle('dim', mp.role === 'host');
    this.leaveBtn.classList.toggle('hidden', !mp.role && !mp.busy);
    this.leaveBtn.textContent = mp.busy && !mp.inRoom ? 'Annulla' : 'Disconnetti';
    const rows = [];
    if (mp.inRoom) {
      rows.push(this.row({ id: mp.selfId, name: mp.name, lvl: mp.profile.lvl, host: mp.role === 'host' }, true));
      for (const rec of mp.peers.values()) rows.push(this.row(rec, false));
    }
    this.list.innerHTML = rows.join('') || '<li class="mp-empty">Nessun giocatore: crea una stanza o unisciti con un codice.</li>';
    this.count.textContent = mp.inRoom ? `${mp.playerCount}/${MP_MAX_PLAYERS}` : '';
  }

  row(p, self) {
    return `<li><i style="background:${colorFor(p.id)}"></i><b data-notr>${esc(p.name)}</b><span>Aura Lv. ${Number(p.lvl) || 0}</span>${p.host ? '<em>Host</em>' : ''}${self ? '<em class="me">Tu</em>' : ''}</li>`;
  }
}

/* =====================================================================
   Chat rapida (in basso a sinistra, sopra la minimappa)
   ===================================================================== */
class MultiplayerChat {
  constructor() {
    this.root = $('mp-chat');
    this.log = $('mp-chat-log');
    this.form = $('mp-chat-form');
    this.input = $('mp-chat-input');
    this.game = null;
    this.typing = false;
    this.closing = false;
    this.input.maxLength = MP_CHAT_MAX;
    this.form.addEventListener('submit', (e) => { e.preventDefault(); this.submit(); });
    // I tasti digitati restano nel campo: il gioco e il menu non li vedono
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.code === 'Escape') { e.preventDefault(); this.close(); }
      else if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); this.submit(); }
    });
    this.input.addEventListener('blur', () => { if (this.typing && !this.closing) this.close(); });
    multiplayer.on('chat', (m) => this.addLine(m));
    multiplayer.on('status', () => this.refresh());
    multiplayer.on('roster', () => this.refresh());
  }

  /** La chat segue la partita in corso (una per volta). */
  attach(game) {
    this.game = game;
    this.log.textContent = '';
    for (const m of multiplayer.chat.slice(-8)) this.addLine(m, true);
    this.refresh();
  }

  detach(game) {
    if (this.game !== game) return;
    this.close(true);
    this.game = null;
    this.refresh();
  }

  refresh() {
    const on = !!(this.game && multiplayer.inRoom);
    this.root.classList.toggle('hidden', !on);
    if (!on && this.typing) this.close();
  }

  get isOpen() {
    return this.typing;
  }

  open() {
    if (!this.game || !multiplayer.inRoom || this.typing) return false;
    this.typing = true;
    this.root.classList.add('typing');
    this.form.classList.remove('hidden');
    this.game.openUi('chat');
    this.input.value = '';
    this.input.focus({ preventScroll: true });
    return true;
  }

  /** silent = la partita si sta chiudendo (niente richiesta del Pointer Lock). */
  close(silent = false) {
    if (!this.typing) return;
    this.typing = false;
    this.closing = true;
    this.root.classList.remove('typing');
    this.form.classList.add('hidden');
    this.input.blur();
    this.closing = false;
    if (this.game && !silent) this.game.closeUi('chat');
  }

  submit() {
    const text = this.input.value;
    if (text.trim() && !multiplayer.sendChat(text)) toast('Aspetta un attimo prima di scrivere di nuovo.', 1600);
    this.close();
  }

  /** Riga della chat: nome colorato e testo (mai tradotti); i messaggi di sistema hanno il nome e una frase tradotta. */
  addLine(m, old = false) {
    if (!m) return;
    const line = document.createElement('div');
    line.className = `mp-line${m.sys ? ' sys' : ''}${old ? ' old' : ''}`;
    const b = document.createElement('b');
    b.setAttribute('data-notr', '');
    const span = document.createElement('span');
    if (m.sys) {
      b.textContent = m.name;
      span.textContent = m.text;
      line.append(b, document.createTextNode(' '), span);
    } else {
      b.textContent = `${m.name}:`;
      b.style.color = colorFor(m.id);
      span.setAttribute('data-notr', '');
      span.textContent = ` ${m.text}`;
      line.append(b, span);
    }
    this.log.appendChild(line);
    while (this.log.children.length > 30) this.log.firstChild.remove();
  }
}

export const mpPanel = new MultiplayerPanel();
export const mpChat = new MultiplayerChat();
