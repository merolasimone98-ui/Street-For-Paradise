// Sport in città: Centro Polisportivo (nuoto, tennis, calcetto, basket, pallavolo, scherma) e Stadio da Calcio
// con il nome reale dello stadio della città. Tornei settimanali + domenicali contro bot (Facile/Media/Difficile),
// premi in denaro e Aura ai primi 3, premiazione sul podio con medaglie.
import { audio } from './audio.js';
import { formatMoney } from './birthdata.js';
import { localFirstName, localSurname } from './names.js';
import { fadeTo } from './ui.js';
import { playArcade } from './sportgames.js';
import { SwimRace, BasketContest, PodiumCeremony, TvIntro } from './sportscenes.js';

/** Sport e giorno del torneo settimanale (0 = domenica, 1 = lunedì…). La domenica c'è il torneo di tutti gli sport. */
export const SPORTS = {
  nuoto: { name: 'Nuoto', icon: '🏊', venue: 'sports', weekday: 1, kind: 'race', desc: '50 m stile libero, 10 corsie: premi SPAZIO velocemente.' },
  tennis: { name: 'Tennis', icon: '🎾', venue: 'sports', weekday: 2, kind: 'duel', desc: 'Torneo a eliminazione: semifinale e finale (primo a 5 punti).' },
  basket: { name: 'Basket', icon: '🏀', venue: 'sports', weekday: 3, kind: 'contest', desc: 'Gara di tiro: 3 tiri da 5 posizioni, clicca quando l\'indicatore è al centro.' },
  pallavolo: { name: 'Pallavolo', icon: '🏐', venue: 'sports', weekday: 4, kind: 'duel', desc: 'Sfida a eliminazione: semifinale e finale (set a 11 punti).' },
  scherma: { name: 'Scherma', icon: '🤺', venue: 'sports', weekday: 5, kind: 'duel', desc: 'Spada: assalti a 5 stoccate con affondo e parata.' },
  calcetto: { name: 'Calcetto', icon: '⚽', venue: 'sports', weekday: 6, kind: 'team', desc: 'Calcio a 5 con le squadre della città: semifinale e finale.' },
  calcio: { name: 'Calcio', icon: '🏟️', venue: 'stadium', weekday: 6, kind: 'team', desc: 'Calcio a 11 allo stadio, ingresso in campo in diretta TV.' },
};

/** Difficoltà dei bot (abilità 0..1). */
export const DIFFICULTIES = {
  facile: { label: 'Facile', skill: 0.45, desc: 'Bot reattivi: sbagliano ancora qualche colpo.' },
  media: { label: 'Media', skill: 0.72, desc: 'Bot veloci e precisi: ogni tuo errore si paga.' },
  difficile: { label: 'Difficile', skill: 0.95, desc: 'Bot quasi perfetti: si adattano alla gara e non mollano.' },
};

/** Premi in denaro per piazzamento [1°, 2°, 3°] (valori della richiesta). */
export const TOURNAMENT_PRIZES = {
  facile: [1000, 2000, 3000],
  media: [2000, 4000, 6000],
  difficile: [3000, 6000, 9000],
};

/** Aura per piazzamento [1°, 2°, 3°], uguale per ogni difficoltà. */
export const TOURNAMENT_AURA = [5, 3, 1];

export { STADIUMS, stadiumFor } from './stadiums.js';
import { stadiumFor } from './stadiums.js';

/** Numero di giorno di gioco del lunedì della settimana corrente (chiave per i limiti settimanali). */
export function weekKey(day, date) {
  return day - ((date.getDay() + 6) % 7);
}

/** Tornei di oggi in una sede: il settimanale dello sport del giorno e, la domenica, quello domenicale di ogni sport. */
export function tournamentsToday(date, venue) {
  const wd = date.getDay();
  const out = [];
  for (const [id, s] of Object.entries(SPORTS)) {
    if (s.venue !== venue) continue;
    if (wd === 0) out.push({ sport: id, kind: 'domenicale' });
    else if (s.weekday === wd) out.push({ sport: id, kind: 'settimanale' });
  }
  return out;
}

const WEEKDAYS = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];

/** Colore abbastanza diverso? Altrimenti la seconda squadra usa la divisa da trasferta (colori invertiti). */
function kitDistance(a, b) {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  return Math.hypot(ar - br, ag - bg, ab - bb);
}
export function awayKit(home, away) {
  if (kitDistance(home.c1, away.c1) > 110) return away;
  return { ...away, c1: away.c2, c2: away.c1, away: true };
}

function botName() {
  const sex = Math.random() < 0.5 ? 'm' : 'f';
  return `${localFirstName(sex)} ${localSurname()}`;
}

/**
 * Gestisce la sede (Centro Polisportivo o Stadio) mentre sei dentro: segreteria dei tornei, scelta della difficoltà,
 * gare, premiazione e premi. Creato da game.openInterior, distrutto all'uscita.
 */
export class SportsCenter {
  constructor(game, interior, venue) {
    this.game = game;
    this.interior = interior;
    this.venue = venue; // 'sports' | 'stadium'
    this.busy = false;
    this.scene3d = null; // gara/cerimonia 3D in corso (update ogni fotogramma)
    this.disposed = false;
  }

  get stadium() {
    return stadiumFor(this.game.city.id);
  }

  /** Chiave del torneo di oggi (uno per sport e per giorno). */
  key(sport) {
    return `${sport}:${this.game.day}`;
  }

  /** Segreteria: elenco degli sport della sede, tornei di oggi e allenamenti liberi. */
  reception(only = null) {
    const g = this.game;
    const st = g.state;
    const today = g.today();
    const list = tournamentsToday(today, this.venue);
    const ids = Object.keys(SPORTS).filter((id) => SPORTS[id].venue === this.venue && (!only || only.includes(id)));
    const rows = ids.map((id) => {
      const s = SPORTS[id];
      const t = list.find((x) => x.sport === id);
      const done = st.sports.played[this.key(id)];
      const when = `Torneo settimanale: ${WEEKDAYS[s.weekday]} · torneo domenicale: domenica`;
      let action;
      if (t && !done) action = `<button class="btn-solid small" data-act="join" data-s="${id}">Iscriviti al torneo ${t.kind}</button>`;
      else if (t && done) action = '<span class="muted">Torneo di oggi già disputato</span>';
      else action = '<span class="muted">Nessun torneo oggi</span>';
      return `<div class="shop-row">
        <div class="shop-icon">${s.icon}</div>
        <div class="shop-info"><b>${s.name}</b><span>${s.desc}</span><span class="muted">${when}</span></div>
        <div class="sport-acts">${action}<button class="btn-ghost small" data-act="train" data-s="${id}">Allenamento</button></div>
      </div>`;
    }).join('');
    const m = st.sports.medals;
    const title = this.venue === 'stadium' ? `${this.stadium.name} · Segreteria tornei` : 'Centro Polisportivo · Segreteria';
    g.dialogs.show({
      title,
      subtitle: `Oggi è ${WEEKDAYS[today.getDay()]}. Premi ai primi 3: denaro (in base alla difficoltà) e Aura (+5 / +3 / +1). Medagliere: 🥇 ${m.gold} · 🥈 ${m.silver} · 🥉 ${m.bronze}`,
      wide: true,
      body: `<div class="shop-list">${rows}</div>`,
      handlers: {
        join: (d) => this.chooseDifficulty(d.s, true),
        train: (d) => this.chooseDifficulty(d.s, false),
      },
    });
  }

  /** Scelta della difficoltà (contro bot) con la tabella dei premi. */
  chooseDifficulty(sport, tournament) {
    const g = this.game;
    const s = SPORTS[sport];
    const rows = Object.entries(DIFFICULTIES).map(([id, d]) => {
      const p = TOURNAMENT_PRIZES[id];
      return `<button class="diff-card" data-act="go" data-d="${id}">
        <b>${d.label}</b>
        <em>${d.desc}</em>
        ${tournament ? `<span>1° ${formatMoney(p[0])} · +${TOURNAMENT_AURA[0]} Aura</span><span>2° ${formatMoney(p[1])} · +${TOURNAMENT_AURA[1]} Aura</span><span>3° ${formatMoney(p[2])} · +${TOURNAMENT_AURA[2]} Aura</span>` : '<span>Allenamento: nessun premio</span>'}
      </button>`;
    }).join('');
    g.dialogs.show({
      title: `${s.icon} ${s.name} · ${tournament ? 'Torneo' : 'Allenamento'}`,
      subtitle: 'Scegli la difficoltà degli avversari (bot).',
      wide: true,
      body: `<div class="diff-grid">${rows}</div>`,
      handlers: {
        go: (d) => {
          g.dialogs.close();
          this.start(sport, d.d, tournament);
        },
      },
      onClose: null,
    });
  }

  /** Avvia la gara: blocca i controlli normali, esegue lo sport, poi premiazione e premi. */
  async start(sport, diff, tournament) {
    const g = this.game;
    if (this.busy || g.transitioning) return;
    if (tournament && g.state.sports.played[this.key(sport)]) return;
    this.busy = true;
    g.openUi('sport');
    g.hud.hidePrompt();
    const skill = DIFFICULTIES[diff].skill;
    if (tournament) g.state.sports.played[this.key(sport)] = true;
    let result = null;
    try {
      const kind = SPORTS[sport].kind;
      if (kind === 'race') result = await this.runSwim(skill);
      else if (kind === 'contest') result = await this.runBasket(skill);
      else result = await this.runBracket(sport, skill);
    } catch (e) {
      console.error('[Sports] errore nella gara', e);
      result = null;
    }
    if (this.disposed) return;
    if (result) {
      await this.ceremony(sport, result);
      if (this.disposed) return;
      this.award(sport, diff, tournament, result.place);
    }
    this.restorePlayer();
    g.cameraOverride = null;
    this.busy = false;
    g.closeUi('sport');
    g.autosaver.saveNow();
  }

  /** Rimette il giocatore in piedi davanti alla segreteria con la fisica attiva. */
  restorePlayer() {
    const g = this.game;
    const p = g.player;
    p.workState = null;
    p.setPose('auto');
    p.setPhysicsEnabled(true);
    const sp = this.interior.sportsReturn || this.interior.spawn;
    p.setPosition(sp.x, 0.05, sp.z, sp.facing);
    g.rig.yaw = sp.facing + Math.PI;
    g.rig.pitch = 0.25;
    g.rig.firstPerson = false;
  }

  update(dt) {
    if (this.scene3d) this.scene3d.update(dt);
  }

  /** Esegue una scena 3D (gara o cerimonia) fino alla sua conclusione. */
  async runScene(scene) {
    this.scene3d = scene;
    const out = await scene.play();
    scene.dispose();
    if (this.scene3d === scene) this.scene3d = null;
    return out;
  }

  /* ---------------- Nuoto: 10 corsie ---------------- */
  async runSwim(skill) {
    const names = Array.from({ length: 9 }, botName);
    await fadeTo(1, 0.35, '#000');
    const race = new SwimRace(this.game, this.interior, { skill, names });
    await fadeTo(0, 0.4);
    const r = await this.runScene(race);
    if (!r) return null;
    return { place: r.place, podium: r.podium, table: r.table, unit: 's' };
  }

  /* ---------------- Basket: gara di tiro ---------------- */
  async runBasket(skill) {
    const names = Array.from({ length: 5 }, botName);
    await fadeTo(1, 0.35, '#000');
    const contest = new BasketContest(this.game, this.interior, { skill, names });
    await fadeTo(0, 0.4);
    const r = await this.runScene(contest);
    if (!r) return null;
    return { place: r.place, podium: r.podium, table: r.table, unit: 'pt' };
  }

  /* ---------------- Sport a eliminazione: semifinale + finale o finale 3° posto ---------------- */
  async runBracket(sport, skill) {
    const g = this.game;
    const s = SPORTS[sport];
    const team = s.kind === 'team';
    const city = this.stadium;
    const me = team ? { ...city.teams[0], player: true } : { name: g.character.name || 'Tu', player: true };
    const rivals = team ? city.teams.slice(1, 4).map((t) => ({ ...t })) : Array.from({ length: 3 }, () => ({ name: botName() }));
    // Ordine casuale degli avversari: semifinale contro il primo, l'altra semifinale si gioca "a parte"
    rivals.sort(() => Math.random() - 0.5);
    const semiOpp = rivals[0];
    const otherWinner = Math.random() < 0.5 ? rivals[1] : rivals[2];
    const otherLoser = otherWinner === rivals[1] ? rivals[2] : rivals[1];

    const semi = await this.playMatch(sport, skill, me, semiOpp, 'Semifinale');
    if (!semi) return null;
    const wonSemi = semi.win;
    const round = wonSemi ? 'Finale' : 'Finale 3° posto';
    const opp2 = wonSemi ? otherWinner : otherLoser;
    const fin = await this.playMatch(sport, skill, me, opp2, round);
    if (!fin) return null;
    let place;
    if (wonSemi) place = fin.win ? 1 : 2;
    else place = fin.win ? 3 : 4;
    // Podio: chi ha vinto/perso le due finali
    const champion = wonSemi ? (fin.win ? me : opp2) : (Math.random() < 0.5 ? semiOpp : otherWinner);
    const second = wonSemi ? (fin.win ? opp2 : me) : (champion === semiOpp ? otherWinner : semiOpp);
    const third = wonSemi ? (Math.random() < 0.5 ? semiOpp : otherLoser) : (fin.win ? me : opp2);
    const podium = [champion, second, third].map((x) => ({ name: x.name, player: !!x.player, c1: x.c1, c2: x.c2 }));
    const table = [
      { name: `${round}: ${me.name} ${fin.a} - ${fin.b} ${opp2.name}`, value: '' },
      { name: `Semifinale: ${me.name} ${semi.a} - ${semi.b} ${semiOpp.name}`, value: '' },
    ];
    return { place, podium, table, team };
  }

  /** Una partita: (calcio/calcetto) ingresso TV in 3D, poi il minigioco arcade a schermo intero. */
  async playMatch(sport, skill, me, opp, round) {
    const g = this.game;
    const s = SPORTS[sport];
    const away = s.kind === 'team' ? awayKit(me, opp) : opp;
    if (s.kind === 'team') {
      await fadeTo(1, 0.35, '#000');
      const intro = new TvIntro(this.game, this.interior, {
        sport, round, home: me, away, stadium: this.venue === 'stadium' ? this.stadium.name : 'Centro Polisportivo',
        city: g.city.city, players: sport === 'calcio' ? 11 : 5,
      });
      await fadeTo(0, 0.4);
      await this.runScene(intro);
      if (this.disposed) return null;
    }
    const res = await playArcade(sport, {
      skill, round, home: me, away,
      playerName: g.character.name || 'Tu',
      title: `${s.name} · ${round}`,
    });
    if (this.disposed) return null;
    return res;
  }

  /* ---------------- Premiazione ---------------- */
  async ceremony(sport, result) {
    const g = this.game;
    const s = SPORTS[sport];
    // Tabellone finale prima del podio
    await new Promise((resolve) => {
      const rows = (result.table || []).map((r, i) => `<div class="res-row ${r.player ? 'me' : ''}"><span>${r.rank ? `${r.rank}°` : '•'}</span><b>${r.name}</b><i>${r.value ?? ''}</i></div>`).join('');
      const placeTxt = result.place <= 3 ? `Hai conquistato il ${result.place}° posto!` : `Hai chiuso al ${result.place}° posto.`;
      g.dialogs.show({
        title: `${s.icon} ${s.name} · Classifica`,
        subtitle: placeTxt,
        body: `<div class="res-list">${rows}</div><div class="dlg-buttons"><button class="btn-solid" data-act="ok">Alla premiazione</button></div>`,
        locked: true,
        handlers: { ok: () => g.dialogs.close() },
        onClose: resolve,
      });
    });
    if (this.disposed) return;
    await fadeTo(1, 0.35, '#000');
    const cer = new PodiumCeremony(this.game, this.interior, { podium: result.podium, place: result.place, team: !!result.team });
    await fadeTo(0, 0.4);
    await this.runScene(cer);
    if (this.disposed) return;
    await fadeTo(1, 0.3, '#000');
    await fadeTo(0, 0.35);
  }

  /** Premi in denaro (solo torneo) e Aura per i primi 3, medaglia nell'inventario. */
  award(sport, diff, tournament, place) {
    const g = this.game;
    const st = g.state;
    const s = SPORTS[sport];
    st.sports.races = (st.sports.races || 0) + 1;
    if (!tournament) {
      g.toast(place <= 3 ? `Allenamento di ${s.name}: ${place}° posto. Ottimo lavoro!` : `Allenamento di ${s.name} concluso (${place}° posto).`, 3200);
      st.changeHappiness(2, `Allenamento di ${s.name}`);
      return;
    }
    if (place > 3) {
      st.changeHappiness(-1, `Torneo di ${s.name}: fuori dal podio`);
      g.toast(`Torneo di ${s.name}: ${place}° posto. Niente podio questa volta, riprova al prossimo torneo!`, 3600);
      return;
    }
    const money = TOURNAMENT_PRIZES[diff][place - 1];
    const aura = TOURNAMENT_AURA[place - 1];
    st.cash += money;
    st.changeAura(aura, `${place}° posto nel torneo di ${s.name}`, true);
    st.changeHappiness(place === 1 ? 8 : place === 2 ? 5 : 3, `Podio nel torneo di ${s.name}`);
    const medal = ['medaglia_oro', 'medaglia_argento', 'medaglia_bronzo'][place - 1];
    st.addKeepsake(medal, g.city.id); // «Vinta a …» nell'inventario
    st.sports.medals[['gold', 'silver', 'bronze'][place - 1]]++;
    audio.cash();
    g.toast(`Torneo di ${s.name}: ${place}° posto! +${formatMoney(money)} · +${aura} Aura · medaglia nell'inventario`, 4200);
  }

  dispose() {
    this.disposed = true;
    if (this.scene3d) { this.scene3d.abort(); this.scene3d.dispose(); this.scene3d = null; }
    this.game.cameraOverride = null;
    if (this.busy) {
      this.busy = false;
      this.game.closeUi('sport');
    }
  }
}
