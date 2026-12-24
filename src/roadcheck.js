// Controllo su strada: l'agente (posto di blocco o pattuglia, roadofficers.js) viene al finestrino e chiede i documenti
// uno alla volta. Carta d'identità e patente si prendono dal portafoglio [E], il certificato di assicurazione dal cruscotto
// [O] (insurance.js fa i gesti); chi non ha un documento risponde [N]. Poi l'agente controlla al terminale e:
// - tutto in regola → buon viaggio;
// - manca qualcosa → verbale con una multa per ogni documento, proporzionata a quello che manca, da pagare subito;
// - patente non valida per quel mezzo → sequestro, multa, Aura e una notte in carcere;
// - veicolo rubato → arresto.
// Se riparti durante il controllo, o te ne vai a piedi, è una fuga (patrols.js fa partire l'inseguimento).
import { PENALTIES, SERVICE_PRICES } from './items.js';
import { licenseFor, LICENSES, plateFor } from './licenses.js';
import { formatMoney } from './birthdata.js';
import { insurable } from './civicdata.js';
import { clockOf } from './railway.js';
import { audio } from './audio.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const FORCE_NAME = { polizia: 'Polizia di Stato', carabinieri: 'Carabinieri' };
const LEAVE = 13; // m dall'agente alla guida: oltre te ne stai andando
const LEAVE_FOOT = 24; // m dall'agente a piedi
const LEAVE_SPEED = 4.5;
const SCAN = 1.7; // secondi al terminale
const BODY = 0.3, WALK = 0.52; // m attorno ai mezzi: spazio che non si attraversa e distanza a cui si gira

/* ---------- Percorsi a piedi attorno ai mezzi fermi ---------- */
/** Il segmento a-b passa attraverso il mezzo v (allargato di BODY metri)? */
function crosses(v, a, b) {
  const p = v.body.position, h = v.heading, sn = Math.sin(h), cs = Math.cos(h), hx = v.spec.wid / 2 + BODY, hz = v.spec.len / 2 + BODY;
  const x = (a.x - p.x) * cs - (a.z - p.z) * sn, z = (a.x - p.x) * sn + (a.z - p.z) * cs;
  const dx = (b.x - p.x) * cs - (b.z - p.z) * sn - x, dz = (b.x - p.x) * sn + (b.z - p.z) * cs - z;
  let t0 = 0, t1 = 1;
  for (const [d, q] of [[-dx, x + hx], [dx, hx - x], [-dz, z + hz], [dz, hz - z]]) {
    if (Math.abs(d) < 1e-6) { if (q <= 0) return false; continue; }
    const r = q / d;
    if (d < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
    if (t0 >= t1) return false;
  }
  return t1 - t0 > 1e-3;
}

/** Strada più corta a piedi da `from` a `to` senza passare attraverso i mezzi: lista di punti (l'ultimo è `to`). */
export function footpath(from, to, cars) {
  const nodes = [{ x: from.x, z: from.z }, { x: to.x, z: to.z }];
  for (const v of cars) {
    const p = v.body.position, h = v.heading, sn = Math.sin(h), cs = Math.cos(h), hx = v.spec.wid / 2 + WALK, hz = v.spec.len / 2 + WALK;
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) nodes.push({ x: p.x + sx * hx * cs + sz * hz * sn, z: p.z - sx * hx * sn + sz * hz * cs });
  }
  const n = nodes.length, best = new Array(n).fill(Infinity), prev = new Array(n).fill(-1), done = new Array(n).fill(false);
  best[0] = 0;
  for (;;) {
    let i = -1;
    for (let k = 0; k < n; k++) if (!done[k] && best[k] < Infinity && (i < 0 || best[k] < best[i])) i = k;
    if (i < 0 || i === 1) break;
    done[i] = true;
    for (let k = 1; k < n; k++) {
      if (done[k]) continue;
      const l = best[i] + Math.hypot(nodes[k].x - nodes[i].x, nodes[k].z - nodes[i].z);
      if (l < best[k] && !cars.some((v) => crosses(v, nodes[i], nodes[k]))) { best[k] = l; prev[k] = i; }
    }
  }
  const out = [];
  for (let k = 1; k > 0; k = prev[k]) out.unshift(nodes[k]);
  return out;
}

export class RoadCheck {
  constructor(game) {
    this.game = game;
    this.cur = null; // { v, force, officer, cars, onEnd, state: 'come' | 'ask' | 'scan' | 'talk' | 'out', at, run }
  }

  get active() { return !!this.cur; }
  /** L'agente sta ancora arrivando al finestrino. */
  get coming() { return !!this.cur && this.cur.state === 'come'; }

  /**
   * L'agente parte verso il finestrino di v; cars = altri mezzi fermi da aggirare (la pattuglia).
   * onEnd(esito): 'ok' | 'fine' (multa pagata) | 'jail' | 'fled' (te ne sei andato) | 'hurt' (hai investito l'agente).
   */
  begin(v, { force, officer, cars = [], onEnd }) {
    this.cur = { v, force, officer, cars, onEnd, state: 'come', at: null, run: 0 };
    officer.raise(false);
    this.approach();
  }

  /** Percorso fino al finestrino di chi guida (sulle due ruote dal lato più vicino). */
  approach() {
    const c = this.cur, v = c.v, o = c.officer, p = v.body.position, sn = Math.sin(v.heading), cs = Math.cos(v.heading), L = v.layout, ride = !!v.spec.ride;
    c.state = 'come';
    c.run++;
    c.at = { x: p.x, z: p.z };
    const at = (x, z) => ({ x: p.x + x * cs + z * sn, z: p.z - x * sn + z * cs });
    const side = ride && (o.pos.x - p.x) * cs - (o.pos.z - p.z) * sn < 0 ? -1 : 1, half = v.spec.wid / 2;
    // Quanto si china: gli occhi all'altezza di quelli di chi guida (niente sui mezzi a due ruote e sui SUV più alti)
    const eye = ride || !L ? 1.6 : v.fitDriver(this.game.player.mesh).eye.y;
    c.lean = ride ? 0 : Math.min(0.72, Math.acos(Math.max(0, Math.min(1, (eye - 0.72) / 0.68))));
    const to = at(side * (half + Math.max(0.42, 0.62 * Math.sin(c.lean) + 0.1)), L ? L.ref.hip.z + 0.42 : 0.15);
    o.lean = 0;
    o.go(footpath(o.pos, to, [v, ...c.cars]), Math.atan2(-side * cs, side * sn), () => { if (this.cur === c && c.state === 'come') { o.lean = c.lean; this.papers(c); } });
  }

  update() {
    const c = this.cur, g = this.game;
    if (!c) return;
    const v = c.v, o = c.officer;
    if (o.fall) { this.end('hurt'); return; }
    if (g.driving !== v) {
      // Sei sceso: l'agente aspetta che risali; se ti allontani o prendi un altro mezzo è una fuga
      if (c.state === 'talk') return;
      if (c.state !== 'out') {
        c.state = 'out';
        c.run++;
        this.hush();
        Object.assign(o, { act: null, lean: 0, read: false });
        g.toast('👮 «Risalga a bordo, per favore: il controllo non è finito.»', 3600);
      }
      const f = g.player.feet;
      if (g.driving || g.interior || Math.hypot(f.x - o.pos.x, f.z - o.pos.z) > LEAVE_FOOT) this.end('fled');
      return;
    }
    if (c.state === 'out') { this.approach(); return; }
    if (c.state === 'talk') return;
    const p = v.body.position;
    if (Math.abs(v.speed) > LEAVE_SPEED || (c.state !== 'come' && Math.hypot(p.x - o.pos.x, p.z - o.pos.z) > LEAVE)) { this.end('fled'); return; }
    // Ti sei spostato mentre arrivava: ti raggiunge
    if (c.state === 'come' && Math.abs(v.speed) < 0.6 && Math.hypot(p.x - c.at.x, p.z - c.at.z) > 0.7) this.approach();
  }

  /** Barra dei documenti chiusa, gesti interrotti. */
  hush() {
    const ins = this.game.insurance;
    if (ins.asking) ins.answer(null);
    if (ins.act || ins.car) ins.abort();
    ins.bar(null);
  }

  /** Fine del controllo: l'agente si raddrizza, chi l'ha mandato decide il resto. */
  end(result) {
    const c = this.cur;
    if (!c) return;
    this.cur = null;
    this.hush();
    Object.assign(c.officer, { act: null, lean: 0, read: false });
    c.onEnd(result);
  }

  /** Interrotto da fuori (prigione, ospedale, partenza): nessun esito. */
  cancel() {
    if (!this.cur) return;
    this.cur = null;
    this.hush();
  }

  /* ---------- I documenti, uno alla volta ---------- */
  async papers(c) {
    const g = this.game, st = g.state, ins = g.insurance, v = c.v, o = c.officer, run = c.run, on = () => this.cur === c && c.run === run && !g.disposed;
    c.state = 'ask';
    const hello = g.hour >= 5 && g.hour < 17 ? 'Buongiorno' : 'Buonasera';
    const id = await ins.askCard(v, o, 'id', `👮 «${hello}, ${FORCE_NAME[c.force]}. La carta d'identità, per favore.»`, st.has('carta_identita'));
    if (!on() || id === null) return;
    const license = await ins.askCard(v, o, 'license', '👮 «Adesso la patente di guida.»', st.has('patente'));
    if (!on() || license === null) return;
    const policy = insurable(v.kind) ? await ins.ask(v, o) : 'shown';
    if (!on() || policy === null) return;
    c.state = 'scan';
    o.read = true;
    ins.bar('👮 «Un momento: controllo i dati al terminale.»');
    audio.keyClick();
    await new Promise((k) => setTimeout(k, SCAN * 1000));
    if (!on()) return;
    o.read = false;
    ins.bar(null);
    c.state = 'talk';
    st.licenses.checks++;
    this.verdict(c, { id, license, policy });
  }

  /* ---------- Esito ---------- */
  verdict(c, got) {
    const g = this.game, st = g.state, v = c.v, ins = g.insurance, rows = [], notes = [];
    if (v.owner === 'stolen') { this.stolen(c); return; }
    const lic = licenseFor(st.licenses.held, v.model);
    if (got.id === 'none') rows.push(['Carta d\'identità non mostrata', PENALTIES.noIdFine]);
    else if (!st.docValid('id', g.day)) { rows.push(['Carta d\'identità scaduta', PENALTIES.oldIdFine]); notes.push('Rinnova la carta d\'identità in Comune, al Centro Civico.'); }
    if (lic.ok && got.license === 'none') rows.push(['Patente non mostrata', PENALTIES.noLicensePaperFine]);
    if (insurable(v.kind)) {
      if (v.rental || ins.valid(v.uid)) {
        if (got.policy === 'none') { rows.push(['Certificato di assicurazione non mostrato', PENALTIES.noPaperFine]); if (!v.spec.ride) notes.push('Tieni il certificato nel cruscotto: così lo mostri subito.'); }
      } else {
        const r = ins.uninsured(v), day = g.docDate(r.until);
        rows.push([r.full ? 'Veicolo senza assicurazione' : 'Certificato di assicurazione mancante', r.fine]);
        notes.push(r.full ? `−${PENALTIES.noInsuranceAura} Aura. Assicura il veicolo all'Agenzia Assicurativa del Centro Civico entro il ${day}.` : `Hai tempo fino al ${day} per assicurarlo all'Agenzia Assicurativa del Centro Civico: poi la multa sale a ${formatMoney(r.next)}.`);
      }
    }
    if (!lic.ok) this.noLicense(c, lic, rows);
    else if (rows.length) this.ticket(c, rows, notes);
    else this.clean(c, lic);
  }

  clean(c, lic) {
    const g = this.game;
    audio.stamp();
    audio.voice(c.officer.female, 5);
    g.state.changeHappiness(1, 'Controllo di polizia superato');
    g.toast(lic.by ? `👮 Documenti in regola (patente ${lic.by}): buon viaggio!` : '👮 Documenti in regola: buon viaggio!', 3000);
    this.end('ok');
  }

  /** Verbale: veicolo, targa, data e una riga per ogni multa con il totale. */
  sheet(c, rows) {
    const g = this.game, v = c.v, plate = plateFor(v.model, v.uid), total = rows.reduce((a, r) => a + r[1], 0), n = (g.state.licenses.checks * 37 + g.day * 11) % 9000 + 1000;
    return `<div class="verbale" data-force="${c.force}"><header><b>${FORCE_NAME[c.force]}</b><span>Verbale <u data-notr>${n}/${g.day}</u></span></header>
      <dl><div><dt>Veicolo</dt><dd>${esc(v.name)}</dd></div>${plate ? `<div><dt>Targa</dt><dd class="plate" data-notr>${esc(plate)}</dd></div>` : ''}<div><dt>Data</dt><dd data-notr>${g.docDate(g.day)}, ${clockOf(Math.floor(g.hour * 60))}</dd></div></dl>
      <ul>${rows.map(([t, f]) => `<li><span>${esc(t)}</span><b data-notr>${formatMoney(f)}</b></li>`).join('')}<li class="tot"><span>Totale da pagare</span><b data-notr>${formatMoney(total)}</b></li></ul></div>`;
  }

  /** Una voce per ogni documento mancante o non valido, si paga subito. */
  ticket(c, rows, notes) {
    const g = this.game, st = g.state, dl = g.dialogs, total = rows.reduce((a, r) => a + r[1], 0);
    const card = st.has('carta_credito') && st.bank.account && st.bank.balance >= total, cash = st.cash >= total;
    audio.error();
    const pay = (how) => {
      if (how === 'sign') st.cash -= total; else if (!st.payWith(total, how)) { audio.error(); return; }
      if (how === 'sign') audio.stamp(); else audio.cash();
      st.changeHappiness(-2, 'Multa al controllo dei documenti');
      dl.close();
      g.toast(how === 'sign' ? `Verbale firmato: ${formatMoney(total)} in debito. Puoi ripartire.` : `Multa pagata: ${formatMoney(total)}. Puoi ripartire.`, 2800);
      this.end('fine');
    };
    dl.show({
      title: '🚔 Verbale di contestazione', locked: true,
      body: `${this.sheet(c, rows)}${notes.map((t) => `<p class="verb-note">${t}</p>`).join('')}
        ${card || cash ? '' : '<p class="warn">Non hai abbastanza soldi: l\'importo va in debito.</p>'}
        <div class="chips">${card ? '<button class="btn-solid" data-act="card">💳 Paga con la carta</button>' : ''}${cash ? `<button class="${card ? 'btn-ghost' : 'btn-solid'}" data-act="cash">💶 Paga in contanti</button>` : ''}${card || cash ? '' : '<button class="btn-solid" data-act="sign">🖊️ Firma il verbale</button>'}</div>`,
      handlers: { card: () => pay('card'), cash: () => pay('cash'), sign: () => pay('sign') },
    });
  }

  stolen(c) {
    const g = this.game, dl = g.dialogs, v = c.v;
    audio.siren(2);
    dl.show({
      title: '🚨 Veicolo rubato!', locked: true,
      body: `<p class="dlg-npc">«Il veicolo ${esc(v.name)} risulta rubato! Scenda subito con le mani bene in vista!»</p>
        <div class="chips"><button class="btn-solid" data-act="ok">Scendi</button></div>`,
      handlers: { ok: () => { dl.close(); this.end('jail'); g.busted(); } },
    });
  }

  /** Patente assente o non valida per il mezzo: sequestro, multa, Aura e una notte in carcere (più le altre multe). */
  noLicense(c, lic, rows) {
    const g = this.game, dl = g.dialogs, st = g.state, v = c.v;
    audio.error();
    const need = LICENSES[lic.need] ? LICENSES[lic.need].name : 'patente', all = [['Guida senza la patente richiesta', PENALTIES.noLicenseFine], ...rows], total = all.reduce((a, r) => a + r[1], 0);
    dl.show({
      title: '🚔 Guida senza patente', locked: true,
      body: `<p class="dlg-npc">«Per guidare ${esc(v.name)} serve la ${esc(need)}${lic.auto ? ' per i mezzi a marce (la sua AM ha il codice 78)' : ''}. Lei non può guidare questo veicolo.»</p>${this.sheet(c, all)}
        <ul class="penalty-list"><li>🚚 Sequestro del veicolo (dissequestro in officina con la patente: ${formatMoney(SERVICE_PRICES.seizedRelease)} più la riparazione)</li>
        <li>🔒 Una notte in carcere</li><li>✨ −${PENALTIES.noLicenseAura} Aura</li></ul>
        <div class="chips"><button class="btn-solid" data-act="ok">Segui gli agenti</button></div>`,
      handlers: {
        ok: () => {
          dl.close();
          this.end('jail');
          this.seize(v);
          st.cash -= total; // addebitata subito (anche in debito)
          st.changeAura(-PENALTIES.noLicenseAura, 'Guida senza la patente richiesta', true);
          st.changeHappiness(-10, 'Veicolo sotto sequestro');
          st.licenses.seized++;
          g.arrest(`Guida senza ${need}: veicolo sotto sequestro e multa di ${formatMoney(total)}.`);
        },
      },
    });
  }

  /** Sequestro: il veicolo finisce nel deposito dell'officina (o torna all'autonoleggio, con i danni addebitati). */
  seize(v) {
    const g = this.game, st = g.state;
    if (g.driving === v) g.exitVehicle();
    if (v.rental) {
      const fee = g.railway.damageFee ? g.railway.damageFee(v) : 0;
      if (fee) st.cash -= fee;
      g.vehicles.remove(v);
    } else if (v.owner === 'player') {
      st.impound.push({
        uid: v.uid, model: v.model, name: v.name, color: v.color, tune: { ...v.tune }, odo: Math.round(v.odo || 0),
        cost: SERVICE_PRICES.seizedRelease + g.repairCost(v), city: g.city.id, reason: 'seized',
      });
      g.vehicles.remove(v);
    }
    st.vehicles = g.vehicles.serializeOwned();
  }
}
