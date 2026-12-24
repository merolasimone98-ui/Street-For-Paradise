// Tombe di famiglia al cimitero della città natale (`game.graves`): mamma e papà e, accanto, nonna e nonno (modelli in
// familyplot.js). Con i fiori del fiorista e tre «L'eterno riposo» ogni tomba dà +5 Aura una volta a settimana, ognuna
// per conto suo. I fiori restano nei vasi: dopo una settimana appassiscono, dopo due si tolgono. Le foto ovali sulle
// lapidi sono scatti veri dei personaggi (photograph di wallet.js), fatti quando ti avvicini la prima volta.
import { ITEMS, PENALTIES } from './items.js';
import { weekKey } from './sports.js';
import { audio } from './audio.js';
import { photograph } from './wallet.js';
import { vaseFlowers } from './props.js';
import { disposeObject3D } from './ui.js';

const NEAR = 70; // m: da qui si preparano fiori e foto
const FADE_DAYS = 7, GONE_DAYS = 14;

/** Le due tombe: posto condiviso (slots.js) e testi. */
const TOMBS = {
  parents: {
    key: 'gr',
    done: 'fermarti in silenzio davanti alla tomba di mamma e papà (questa settimana hai già pregato)',
    ready: () => `posare i fiori e recitare tre «L'eterno riposo» per mamma e papà (+${PENALTIES.graveAura} Aura)`,
    empty: 'pregare sulla tomba di mamma e papà (porta dei fiori dal fiorista)',
    needs: 'Porta dei fiori per mamma e papà: li trovi dal Fiorista (✿ sulla mappa).',
    silence: 'Resti in silenzio davanti alla tomba di mamma e papà…',
    again: 'Questa settimana hai già pregato per loro: torna la prossima settimana con dei fiori.',
    memory: 'Ricordo dei genitori',
    heading: 'Sulla tomba di mamma e papà',
    aura: 'Hai pregato con i fiori sulla tomba di mamma e papà',
    happy: 'Hai portato i fiori ai tuoi genitori',
    amen: () => `Amen. Senti mamma e papà vicini, nel tuo cuore. (+${PENALTIES.graveAura} Aura)`,
  },
  grand: {
    key: 'gn',
    done: 'fermarti in silenzio davanti alla tomba di nonna e nonno (questa settimana hai già pregato)',
    ready: () => `posare i fiori e recitare tre «L'eterno riposo» per nonna e nonno (+${PENALTIES.graveAura} Aura)`,
    empty: 'pregare sulla tomba di nonna e nonno (porta dei fiori dal fiorista)',
    needs: 'Porta dei fiori per nonna e nonno: li trovi dal Fiorista (✿ sulla mappa).',
    silence: 'Resti in silenzio davanti alla tomba di nonna e nonno…',
    again: 'Questa settimana hai già pregato per loro: torna la prossima settimana con dei fiori.',
    memory: 'Ricordo dei nonni',
    heading: 'Sulla tomba di nonna e nonno',
    aura: 'Hai pregato con i fiori sulla tomba di nonna e nonno',
    happy: 'Hai portato i fiori ai tuoi nonni',
    amen: () => `Amen. Ti sembra di sentire ancora le storie di nonna e nonno. (+${PENALTIES.graveAura} Aura)`,
  },
};

export class FamilyGraves {
  constructor(game) {
    this.game = game;
    const c = game.world.cemetery;
    // Le tombe della tua famiglia sono solo nella tua città: altrove il recinto è di un'altra famiglia
    this.plot = !game.abroad && c && c.family ? c.family : null;
    this.shown = {};
  }

  dispose() { this.plot = null; }

  /** Stato salvato di una tomba: { week, flowers, day }. */
  record(id) { const c = this.game.state.cemetery; return id === 'grand' ? c.grand : c; }

  get flower() { const st = this.game.state; return Object.keys(ITEMS).find((id) => ITEMS[id].flower && st.has(id)) || null; }

  prayed(id) { const g = this.game; return this.record(id).week === weekKey(g.day, g.today()); }

  /** Tombe a portata di mano: [{ id, d }]. */
  near(feet) {
    if (!this.plot) return [];
    return Object.keys(TOMBS).map((id) => ({ id, d: Math.hypot(feet.x - this.plot[id].px, feet.z - this.plot[id].pz) })).filter((t) => t.d < 1.8);
  }

  label(id) {
    const T = TOMBS[id];
    return this.prayed(id) ? T.done : this.flower ? T.ready() : T.empty;
  }

  update() {
    if (!this.plot || this.ready || this.game.interior) return;
    const f = this.game.player.feet, t = this.plot.parents;
    if (Math.hypot(f.x - t.px, f.z - t.pz) > NEAR) return;
    this.ready = true;
    this.sync();
    this.portraits();
  }

  newDay() { if (this.ready) this.sync(); }

  /** Fiori nei vasi secondo i giorni passati: freschi, appassiti, tolti. */
  sync() {
    const g = this.game;
    for (const id of Object.keys(TOMBS)) {
      const r = this.record(id), age = g.day - (r.day || 0);
      const kind = r.flowers && ITEMS[r.flowers] && age < GONE_DAYS ? r.flowers : null, withered = age >= FADE_DAYS, look = kind ? `${kind}|${withered}` : '';
      if (this.shown[id] === look) continue;
      this.shown[id] = look;
      const was = this.plot[id].setFlowers(kind ? [1, 2].map((seed) => vaseFlowers(kind, { withered, seed })) : null);
      if (was) was.forEach((o) => disposeObject3D(o));
    }
  }

  /** Foto in ceramica: mamma e papà come nei ricordi, i nonni con i capelli bianchi (stampa seppia). */
  async portraits() {
    const g = this.game, c = g.character, P = c.parents || {}, m = P.mother || {}, d = P.father || {};
    const shot = (id, look, ry) => {
      const k = (look.height || 1.7) / 1.79, y = 1.6 * k;
      return photograph(g.renderer, `tomb|${id}|${c.name}|${c.surname}|${look.skin}`, [{ look: { sleeves: 'long', pants: 0x2c2c38, hands: false, ...look }, ry }], { w: 256, h: 324, bg: 0xcfd8de, eye: [0, y + 0.04, 1.5 * k], look: [0, y - 0.01, 0], fov: 21 });
    };
    const skin = (p) => p.skin ?? c.skin;
    const mum = await shot('m', { sex: 'f', height: m.height || 1.66, skin: skin(m), hair: m.hair ?? c.hair, hairStyle: m.hairStyle || 'long', shirt: 0xb8607a }, 0.22);
    const dad = await shot('d', { sex: 'm', height: d.height || 1.78, skin: skin(d), hair: d.hair ?? c.hair, hairStyle: d.hairStyle || 'short', shirt: 0x3f6b8c }, -0.22);
    if (g.disposed || !this.plot) return;
    this.plot.parents.setPortraits([mum, dad]);
    const nan = await shot('nn', { sex: 'f', height: 1.6, skin: skin(m), hair: 0xe4e0d8, hairStyle: 'bun', shirt: 0x6b4a5e }, 0.24);
    const pop = await shot('np', { sex: 'm', height: 1.72, skin: skin(d), hair: 0xd2cec6, hairStyle: 'short', beard: true, shirt: 0x4b5148 }, -0.24);
    if (g.disposed || !this.plot) return;
    this.plot.grand.setPortraits([nan, pop]);
  }

  /** Fiori e tre «L'eterno riposo» in ginocchio: Aura una volta a settimana per ogni tomba. */
  async visit(id) {
    const g = this.game, st = g.state, pl = g.player, T = TOMBS[id], t = this.plot && this.plot[id];
    if (!t || g.action || g.prayers.active || g.inferno) return;
    const done = this.prayed(id), flower = this.flower;
    if (!done && !flower) { g.toast(T.needs, 3200); return; }
    if (!g.kneelAt({ key: T.key, x: t.px, y: t.py, z: t.pz, facing: t.facing, offs: [0, 0.78, -0.78] })) return;
    pl.workState = 'pray';
    if (done) {
      g.action = {
        t: 0, dur: 4, text: T.silence,
        onDone: () => { pl.workState = null; st.changeHappiness(1, T.memory); g.toast(T.again, 3200); },
      };
      return;
    }
    st.removeItem(flower, 1);
    const r = this.record(id);
    r.flowers = flower;
    r.day = g.day;
    this.sync();
    audio.candle();
    const ok = await g.prayers.recite(['eternoRiposo', 'eternoRiposo', 'eternoRiposo'], { heading: T.heading });
    if (g.disposed) return;
    pl.workState = null;
    if (!ok) { g.toast('Hai posato i fiori. Recita le tre preghiere fino all\'Amen per ricevere l\'Aura.', 3200); return; }
    r.week = weekKey(g.day, g.today());
    st.stats.prayers++;
    st.changeAura(PENALTIES.graveAura, T.aura, true);
    st.changeHappiness(6, T.happy);
    audio.churchBells(1);
    g.toast(T.amen(), 3800);
    g.autosaver.saveNow();
  }
}
