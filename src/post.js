// Servizio delle Poste Italiane (game.post, nasce entrando nell'ufficio disegnato da postoffice.js): sportelli dalle 8 alle
// 20, chiusi la domenica e nei festivi, distributore dei numeri e totem che accetta la carta a qualsiasi ora.
// - Allo sportello l'impiegato trova tutte le multe a tuo nome (fines.js), anche quelle ancora sul veicolo: scegli quali
//   pagare, in contanti o con la carta, le leggi e ricevi la ricevuta timbrata.
// - In multiplayer ogni sportello serve un amico alla volta: posto "po:<n>" (slots.js).
import * as THREE from 'three';
import { POST_HOURS, POST_STAND } from './postoffice.js';
import { REASONS, CUT_DAYS, DUE_DAYS } from './fines.js';
import { INTERIOR_ORIGIN } from './interiors.js';
import { formatDate, gameDate, officeClosed } from './calendar.js';
import { multiplayer } from './multiplayer.js';
import { slotHolder, slotLost } from './slots.js';
import { formatMoney } from './birthdata.js';
import { keepName } from './names.js';
import { audio } from './audio.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const slotOf = (i) => `po:${i}`;
const CHECK_EVERY = 0.4; // s tra un controllo e l'altro dello sportello conteso
const quote = (say) => `<p class="dlg-quote">«${say.map((s) => `<span>${esc(s)}</span>`).join(' ')}»</p>`;

export class PostService {
  constructor(game, interior) {
    this.game = game;
    this.I = interior;
    this.K = interior.post;
    this.at = null; // sportello che ti sta servendo
    this.mine = null; // numero preso al distributore: { num, desk }
    this.num = 100 + ((game.day * 37 + Math.floor(game.hour * 9)) % 780);
    this.callT = 14;
    this.slotT = 0;
    this.pick = new Set();
    this.waits = [];
    this.dead = false;
    for (const it of interior.interactables) if (it.data && it.data.desk != null) it.label = () => this.deskLabel(it.data.desk);
    this.shut = !this.isOpen;
    this.shown();
    this.K.board.set(this.code(this.num), 1);
    interior.animators.push((t, dt) => this.update(dt));
  }

  /* ---------- Orari ---------- */
  closedOn(day) { return officeClosed(gameDate(this.game.character, day)); }
  get isOpen() { const g = this.game; return !this.closedOn(g.day) && g.hour >= POST_HOURS[0] && g.hour < POST_HOURS[1]; }

  /** Impiegati al loro posto oppure tendine abbassate. */
  shown() {
    for (const c of this.K.clerks) c.person.visible = !this.shut;
    for (const m of this.K.shutters) m.visible = this.shut;
  }

  hours() {
    const g = this.game;
    let day = g.hour >= POST_HOURS[1] ? g.day + 1 : g.day;
    while (this.closedOn(day)) day++;
    g.dialogs.show({
      title: 'Poste Italiane', subtitle: this.isOpen ? 'Sportelli aperti' : 'Sportelli chiusi in questo momento',
      body: `<div class="visit-rows"><p><span>Sportelli, dal lunedì al sabato</span><b data-notr>${POST_HOURS[0]}:00 – ${POST_HOURS[1]}:00</b></p><p><span>Totem automatico, solo carta</span><b>Sempre aperto</b></p></div>
        ${this.isOpen ? '' : `<p class="dlg-read">${day === g.day ? `Gli sportelli aprono oggi alle ${POST_HOURS[0]}:00.` : `Prossima apertura: ${formatDate(gameDate(g.character, day), true)}, ore ${POST_HOURS[0]}:00.`}</p>`}`,
    });
  }

  /* ---------- A ogni fotogramma ---------- */
  code(n) { return `A${String(((n - 1) % 999) + 1).padStart(3, '0')}`; }

  update(dt) {
    const g = this.game, p = g.player.feet, at = { x: p.x - INTERIOR_ORIGIN.x, z: p.z - INTERIOR_ORIGIN.z };
    if (this.dead) return;
    for (const w of [...this.waits]) if ((w.t -= dt) <= 0) { this.waits.splice(this.waits.indexOf(w), 1); w.ok(); }
    if (this.shut === this.isOpen) { this.shut = !this.isOpen; this.shown(); }
    if (!this.shut) this.K.clerks.forEach((c, i) => c.update(dt, at, this.at === i));
    if (!this.shut && this.at === null && !this.mine && (this.callT -= dt) <= 0) { // altri clienti
      this.callT = 24 + Math.random() * 26;
      this.call(++this.num, Math.floor(Math.random() * this.K.desks.length));
    }
    if (this.at !== null && (this.slotT += dt) > CHECK_EVERY) {
      this.slotT = 0;
      if (slotLost(g, slotOf(this.at))) { g.dialogs.close(); this.done(); g.toast('Questo sportello lo sta usando un amico: prova quello accanto.', 3000); }
    }
  }

  delay(s) { return new Promise((ok) => this.waits.push({ t: s, ok })); }

  /** Chiamata sul tabellone, con il suono a due note. */
  call(num, desk) {
    this.K.board.set(this.code(num), desk + 1);
    [[784, 0], [622, 0.24]].forEach(([f, t]) => audio.tone({ type: 'sine', freq: f, start: t, dur: 0.4, gain: 0.04, attack: 0.01, reverb: 0.4 }));
  }

  /* ---------- Punti [E] ---------- */
  interact(it) {
    const d = it.data;
    if (this.at !== null || this.working) return;
    if (d.ticket) this.ticket(); else if (d.totem) this.totem(); else this.use(d.desk);
  }

  free(i) { return !(multiplayer.inRoom && slotHolder(this.game, slotOf(i))); }

  ticket() {
    const g = this.game;
    if (!this.isOpen) { this.hours(); return; }
    if (this.mine) { g.toast(`Hai già il numero ${this.code(this.mine.num)}: ti aspettano allo sportello ${this.mine.desk + 1}.`, 2800); return; }
    const desk = this.K.desks.findIndex((d, i) => this.free(i));
    audio.ticketPunch();
    if (desk < 0) { g.toast('Gli sportelli sono tutti occupati: riprova tra un momento.', 2800); return; }
    this.mine = { num: ++this.num, desk };
    this.call(this.num, desk);
    this.K.clerks[desk].act('give', 1.4);
    g.toast(`🎫 Numero ${this.code(this.num)}: tocca a te, sportello ${desk + 1}.`, 3400);
  }

  deskLabel(i) {
    if (!this.isOpen) return 'leggere gli orari degli sportelli';
    return this.mine && this.mine.desk === i ? `presentarti allo sportello ${i + 1}` : `chiedere allo sportello ${i + 1}`;
  }

  /** Allo sportello i: ti fermi davanti al vetro e l'impiegato cerca le multe a tuo nome. */
  use(i) {
    const g = this.game;
    if (!this.isOpen) { this.hours(); return; }
    if (!this.free(i)) { g.toast('Questo sportello lo sta usando un amico: prova quello accanto.', 2800); return; }
    this.at = i;
    this.slotT = 0;
    this.mine = null;
    g.mpSlot = slotOf(i);
    g.player.setPose('stand', this.I.toWorld(this.K.desks[i].x, 0, POST_STAND - 0.12), Math.PI);
    g.player.setPhysicsEnabled(false);
    this.view(i);
    audio.voice(i !== 1, 5);
    this.K.clerks[i].act('give', 0.9);
    const L = g.fines.due();
    this.pick = new Set(L.map((f) => f.id));
    this.window([g.hour < 14 ? 'Buongiorno' : 'Buonasera', `${keepName(g.character.name)}.`, L.length ? 'Ecco che cosa risulta a suo nome.' : 'Non risulta niente da pagare a suo nome: è in regola.'].map((s, k) => (k === 0 ? `${s},` : s)));
  }

  /** Inquadratura da dietro la spalla. */
  view(i) {
    const g = this.game;
    if (i === null) { g.cameraOverride = null; return; }
    const d = this.K.desks[i], from = this.I.toWorld(d.x + 0.95, 1.72, POST_STAND + 0.95), look = this.I.toWorld(d.x - 0.2, 1.32, POST_STAND - 1.9), cam0 = g.camera.position.clone();
    let t = 0;
    const fn = (dt, camera) => {
      t = Math.min(1, t + dt * 1.8);
      camera.position.lerpVectors(cam0, from, t * t * (3 - 2 * t));
      camera.lookAt(look);
    };
    fn.fov = 52;
    g.cameraOverride = fn;
  }

  /** Fine: lo sportello torna libero. */
  done() {
    const g = this.game, i = this.at;
    if (i === null) return;
    this.at = null;
    if (g.mpSlot === slotOf(i)) g.mpSlot = null;
    this.view(null);
    g.player.workState = null;
    g.player.setPose('auto');
    g.player.setPhysicsEnabled(true);
  }

  totem() {
    const st = this.game.state;
    if (!(st.bank.account && st.has('carta_credito'))) { audio.error(); this.game.toast('Il totem accetta solo la carta: in contanti si paga agli sportelli.', 3400); return; }
    audio.tone({ type: 'sine', freq: 980, start: 0, dur: 0.09, gain: 0.05 });
    this.pick = new Set(this.game.fines.due().map((f) => f.id));
    this.window(null);
  }

  /* ---------- Finestra delle multe ---------- */
  /** say = quello che dice l'impiegato (elenco di frasi); null = totem. */
  window(say) {
    const g = this.game, D = g.dialogs, F = g.fines, L = F.due(), auto = !say, sum = L.reduce((a, f) => a + (this.pick.has(f.id) ? F.owed(f) : 0), 0);
    D.show({
      title: auto ? 'Totem automatico' : `Sportello ${this.at + 1}`, subtitle: auto ? 'Solo carta, 24 ore su 24' : 'Poste Italiane',
      body: `${say ? quote(say) : L.length ? '' : '<p class="dlg-read">Non risulta niente da pagare a tuo nome.</p>'}
        ${L.length ? `<div class="post-list">${L.map((f) => this.row(f)).join('')}</div>
        ${auto ? '' : D.payToggleHtml()}
        <div class="post-total"><span>Totale</span><b data-notr>${formatMoney(sum)}</b><button class="btn-solid" data-act="ok" ${sum ? '' : 'disabled'}>Paga</button></div>` : ''}`,
      onClose: () => { if (!this.working) this.done(); },
      handlers: {
        pay: (x) => { D.payMethod = x.m; this.window(say); },
        pick: (x) => { const id = +x.id; if (this.pick.has(id)) this.pick.delete(id); else this.pick.add(id); this.window(say); },
        read: (x) => {
          audio.paper();
          F.show(L, L.findIndex((f) => f.id === +x.id), { buttons: `<button class="btn-solid" data-act="desk">${auto ? 'Torna al totem' : 'Torna allo sportello'}</button>`, handlers: { desk: () => this.window(say) }, onClose: () => { if (!this.working) this.done(); } });
        },
        ok: () => this.pay(say),
      },
    });
  }

  row(f) {
    const F = this.game.fines, g = this.game, on = this.pick.has(f.id), cut = g.day <= f.day + CUT_DAYS, now = F.owed(f), until = g.docDate(f.day + (cut ? CUT_DAYS : DUE_DAYS));
    return `<div class="post-row ${on ? 'on' : ''}"><button class="post-pick" data-act="pick" data-id="${f.id}" aria-pressed="${on}"><i>${on ? '✓' : ''}</i>
      <span class="post-what"><b>${REASONS[f.kind].name}</b><small><span>${esc(f.name)}</span>${f.plate ? ` <span data-notr>${esc(f.plate)}</span>` : ''}</small><small>${cut ? `Sconto fino al ${until}` : `Da pagare entro il ${until}`}</small></span>
      <span class="post-sum"><b data-notr>${formatMoney(now)}</b>${now < f.amount ? `<s data-notr>${formatMoney(f.amount)}</s>` : ''}</span></button>
      <button class="btn-ghost small" data-act="read" data-id="${f.id}">Leggi</button></div>`;
  }

  async pay(say) {
    const g = this.game, D = g.dialogs, F = g.fines, auto = !say, method = auto ? 'card' : D.payMethod;
    const L = F.due().filter((f) => this.pick.has(f.id)), rows = L.map((f) => ({ name: REASONS[f.kind].name, sum: F.owed(f) }));
    if (!F.pay(L.map((f) => f.id), method)) {
      audio.error();
      if (auto) g.toast('La carta non passa: il saldo non basta.', 2800); else this.window([method === 'card' ? 'La carta non passa: il saldo non basta.' : 'I contanti non bastano. Può pagare anche con la carta.']);
      return;
    }
    if (method === 'cash') audio.cash(); else audio.tone({ type: 'sine', freq: 1240, start: 0, dur: 0.16, gain: 0.06 });
    this.working = true;
    D.close();
    if (!auto) {
      const c = this.K.clerks[this.at];
      g.openUi('post');
      c.act('type', 1.5);
      for (let i = 0; i < 7; i++) { audio.keyClick(0.05, 0); await this.delay(0.12 + Math.random() * 0.12); if (this.dead) return; }
      audio.stamp();
      await this.delay(0.55);
      if (this.dead) return;
      c.act('give', 2);
      g.player.workState = 'give';
      await this.delay(0.9);
      if (this.dead) return;
      g.player.workState = null;
      g.closeUi('post');
    } else audio.ticketPunch();
    audio.paper();
    g.state.changeHappiness(1, 'Multa pagata');
    this.working = false;
    this.receipt(rows, method, auto);
    setTimeout(() => { if (!g.disposed) g.autosaver.saveNow(); }, 400);
  }

  /** Ricevuta timbrata; dopo, se resta qualcosa da pagare, si torna alla finestra. */
  receipt(rows, method, auto) {
    const g = this.game, left = g.fines.due().length, total = rows.reduce((a, r) => a + r.sum, 0);
    g.dialogs.show({
      title: 'Ricevuta di pagamento', subtitle: 'Poste Italiane',
      body: `<div class="post-slip"><p><span>${g.docDate(g.day)}</span><span data-notr>${g.clockText()}</span></p>
        ${rows.map((r) => `<p><span>${r.name}</span><b data-notr>${formatMoney(r.sum)}</b></p>`).join('')}
        <p class="sum"><span>Totale</span><b data-notr>${formatMoney(total)}</b></p><p><span>${method === 'card' ? 'Pagato con la carta' : 'Pagato in contanti'}</span></p><em>PAGATO</em></div>
        ${left ? '<div class="dlg-buttons"><button class="btn-solid" data-act="more">Paga le altre multe</button></div>' : '<p class="ok">Sei in regola: nessun\'altra multa da pagare.</p>'}`,
      onClose: () => { if (!this.working) this.done(); },
      handlers: { more: () => { this.pick = new Set(g.fines.due().map((f) => f.id)); this.window(auto ? null : ['Ecco le altre.']); } },
    });
  }

  dispose() {
    this.dead = true;
    this.done();
    this.game.closeUi('post');
  }
}
