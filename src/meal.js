// Il pasto: ogni cibo e bevanda si consuma davvero, boccone dopo boccone, con il piatto 3D nella mano destra
// (modelli e regia del gesto in handfood.js, cinematica inversa e dita in characters.js e hands.js).
import { makeHeldItem, mountHeld } from './characters.js';
import { buildHeldFood, eatSync, handFoodInfo } from './handfood.js';
import { ITEMS, PENALTIES } from './items.js';
import { GOOD_KINDS, localGood } from './localgoods.js';
import { audio } from './audio.js';
import { disposeObject3D } from './ui.js';

const TAKE_TIME = 0.6; // s: la mano prende il cibo e lo porta davanti a sé
const LEAVE_TIME = 0.42; // s: finito il pasto le braccia tornano a riposo, poi l'involucro sparisce in tasca
const HURRY_RUN = 0.9; // s di corsa tenuta premuta: si finisce in fretta e si corre
const TWO_HANDS_SPEED = 1.5; // m/s: in auto, con il cibo da due mani, si mangia solo da fermi
/** Oltre questa ubriachezza si sviene (la stessa soglia di game.js). */
export const DRUNK_FAINT = 50;
/** Tipo di oggetto in mano per il cibo: 'hf:<id>' (viaggia anche agli amici in multiplayer). */
export const foodKind = (id) => `hf:${id}`;
export const isFoodKind = (k) => typeof k === 'string' && k.startsWith('hf:');
/** Cibi croccanti: il morso scrocchia. */
const CRUNCHY = new Set(['mela', 'barretta', 'cannolo', 'sfogliatella', 'fries', 'frites_mayo', 'cuoppo', 'scartosso', 'frittatina', 'pretzel', 'brezel', 'falafel',
  'corndog', 'simit', 'pastizzi', 'panipuri', 'churros', 'taco', 'croque', 'bocadillo', 'fishchips', 'elote', 'stroopwafel', 'barbagiuan', 'draniki', 'pastel', 'granita']);

/** Id del modello 3D di un oggetto dell'inventario (i piatti di strada hanno il prefisso sf_). */
export const foodIdOf = (itemId) => {
  if (itemId.startsWith('sf_')) return itemId.slice(3);
  if (itemId === 'mentine') return 'gd_caramella';
  const L = localGood(itemId); // prodotto tipico confezionato: il boccone del suo tipo
  return L && L.good ? GOOD_KINDS[L.good.kind].eat || itemId : itemId;
};

/* ---------- Oggetti in mano (giocatore e amici) ---------- */
/**
 * Mette un oggetto in mano a una persona: cibo ('hf:<id>', con il contenitore nella sinistra se servono due mani) o uno
 * degli oggetti di makeHeldItem (own = del giocatore). Ritorna { kind, mesh, side, off, rig } da passare a releaseHeld.
 */
export function holdItem(person, anim, kind, ride = false, own = false) {
  const food = isFoodKind(kind), mesh = food ? buildHeldFood(kind.slice(3)) : makeHeldItem(kind, own), u = person.userData;
  const grasp = mountHeld(person, kind, mesh, ride), side = mesh.parent === u.holdL ? 'L' : 'R', rig = food ? mesh.userData.eat : null, off = rig ? rig.off || null : null;
  if (off) u.holdOff.add(off);
  if (anim) anim.grasp[side] = grasp;
  return { kind, mesh, side, off, rig };
}

export function releaseHeld(held, anim) {
  if (!held) return;
  for (const o of [held.mesh, held.off]) {
    if (!o) continue;
    o.removeFromParent();
    disposeObject3D(o);
  }
  if (anim) anim.grasp[held.side] = null;
}

/** Bagaglio a mano: nella sinistra oppure posato a terra accanto al piede sinistro (down). */
export function placeLuggage(person, anim, mesh, down) {
  mesh.removeFromParent();
  if (down) {
    person.add(mesh);
    mesh.rotation.set(0, 0, 0);
    mesh.position.set(0.44, 0.597, 0.04);
    anim.grasp.R = null;
  } else {
    mesh.rotation.set(0, 0, 0);
    mesh.position.set(0, 0, 0);
    anim.grasp.R = mountHeld(person, 'suitcase', mesh);
  }
}

/**
 * Pasto di un amico in multiplayer: ef = [boccone, fase] ricevuti dalla rete. La fase avanza da sola con lo stesso ritmo
 * e si riallinea ai valori ricevuti; ritorna lo stato per HumanAnimator (o null).
 */
export function friendMeal(av, ef, dt) {
  const rig = av.heldRig;
  if (!rig || !ef) { av.meal = null; return null; }
  const m = (av.meal ||= { rig, i: ef[0], t: ef[1] });
  if (m.rig !== rig) { m.rig = rig; m.i = ef[0]; m.t = ef[1]; }
  const n = rig.bites, at = Math.min(n - 1, ef[0]);
  if (at !== m.i || ef[1] < 0 || m.t < 0) { m.i = at; m.t = ef[1]; } else {
    m.t = Math.min(1, m.t + dt / rig.cycle);
    const d = ef[1] - m.t;
    m.t = Math.abs(d) > 0.2 ? ef[1] : m.t + d * Math.min(1, dt * 4);
  }
  eatSync(rig, m.i, m.t);
  rig.update(dt);
  return m;
}

/* ---------- Pasto del giocatore ---------- */
export class MealService {
  constructor(game) {
    this.game = game;
    /** Pasto in corso: { o, i, t, wait, leave, hit, given, run } oppure null. */
    this.cur = null;
  }

  get active() { return this.cur; }
  /** Con la valigia in mano e un cibo da due mani si resta fermi: la valigia è posata a terra. */
  get still() { return !!(this.cur && !this.cur.leave && this.game.player.luggageDown); }

  /** Motivo per cui adesso non si può mangiare ('' = si può). */
  whyNot(id, drink = false) {
    const g = this.game, pl = g.player;
    if (this.cur && !this.cur.o.after) return this.cur.o.drink ? 'Stai già bevendo.' : 'Stai già mangiando.';
    if (this.cur) return 'Finisci prima quello che stai facendo.';
    if (g.transitioning || g.action || g.knockdown || pl.workState || pl.poseState) return 'Finisci prima quello che stai facendo.';
    if (pl.pose === 'lie') return 'Alzati prima di mangiare.';
    const v = g.driving;
    if (v) {
      if (v.owner === 'race' || v.owner === 'exam') return 'Durante la prova non si mangia.';
      if (v.spec.ride) return 'Fermati e scendi dal mezzo per mangiare.';
      if (!drink && handFoodInfo(id).two && Math.abs(v.speed) > TWO_HANDS_SPEED) return 'Servono due mani: ferma l\'auto prima di mangiare.';
    }
    return '';
  }

  /** Il personaggio non si vede o è in una scena: il cibo si consuma senza gesto. */
  get offstage() {
    const g = this.game, pl = g.player;
    return pl.pose === 'hidden' || !!g.paradise || !!g.cameraOverride || !!(g.passenger && g.passenger.active) || (!!g.driving && !pl.drivePose);
  }

  /** Cibo dell'inventario: si toglie dallo zaino e parte il pasto. Ritorna il messaggio per l'inventario. */
  useItem(itemId) {
    const st = this.game.state, it = ITEMS[itemId], id = foodIdOf(itemId), info = handFoodInfo(id);
    const why = this.whyNot(id, info.drink);
    if (why) return why;
    st.removeItem(itemId, 1);
    const o = {
      id, name: it.name, drink: info.drink, heal: it.heal || 0, stamina: it.stamina || 0,
      alcohol: it.alcohol || 0,
      happy: Math.max(0.5, Math.min(4, (it.heal || 0) / 6)) + (it.happy || 0), why: it.local ? `Specialità: ${it.name}` : it.happy ? `Un dolce: ${it.name}` : `Hai mangiato: ${it.name}`,
    };
    if (this.offstage) {
      this.give(o, 1);
      this.finish(o, true);
      if (o.drink) audio.drink(); else audio.eat();
      return `Hai consumato: ${o.name} (+${o.heal} salute${o.stamina ? `, +${o.stamina} stamina` : ''}).`;
    }
    this.start(o);
    return o.drink ? `Bevi: ${o.name}` : `Mangi: ${o.name}`;
  }

  /**
   * Medicinale che si manda giù (compressa, capsula, misurino di sciroppo): il gesto, poi l'effetto after().
   * @returns {boolean} false se non c'è un gesto (cerotti e kit, in sella, mani occupate, scene): l'effetto è subito
   */
  medicine(itemId, after) {
    const id = `dose_${itemId}`, info = handFoodInfo(id);
    if (!info.known || this.offstage || this.whyNot(id, info.drink)) return false;
    return this.start({ id, name: ITEMS[itemId].name, drink: info.drink, after });
  }

  /**
   * Comincia il pasto. o = { id, name, drink, heal, stamina, happy, why (motivo della Felicità), alcohol, toast }.
   * @returns {boolean} false se in questo momento non si può
   */
  start(o) {
    const g = this.game, pl = g.player;
    if (this.whyNot(o.id, o.drink)) return false;
    if (g.tabMenu && g.tabMenu.phoneOpen) g.tabMenu.closePhone(); // il telefono torna in tasca
    pl.aiming = false;
    this.cur = { o, i: 0, t: -1, wait: TAKE_TIME, leave: 0, hit: false, given: 0, run: 0 };
    pl.setMeal(foodKind(o.id));
    const rig = pl.heldRig;
    pl.parkLuggage(!!(rig && rig.two));
    pl.mealPace = rig && rig.two ? 1.45 : 2.2;
    return true;
  }

  update(dt) {
    const c = this.cur;
    if (!c) return;
    const g = this.game, pl = g.player, rig = pl.heldRig;
    if (c.leave > 0) {
      c.leave -= dt;
      pl.eat = null;
      if (c.leave <= 0) this.stop();
      return;
    }
    const why = this.interruption(dt);
    if (why === 'drop') { this.drop(); return; }
    if (why) { this.hurry(why === 'hurry'); return; }
    if (!rig) { this.stop(); return; }
    if (c.wait > 0) c.wait -= dt;
    else {
      c.t = Math.max(0, c.t) + dt / rig.cycle;
      if (!c.hit && c.t >= rig.hit(c.i)) { c.hit = true; this.bite(rig); }
      if (c.t >= 1) {
        if (c.i + 1 < rig.bites) { c.i++; c.t = 0; c.hit = false; } else {
          c.t = 1;
          c.leave = LEAVE_TIME;
          this.finish(c.o);
        }
      }
    }
    eatSync(rig, c.i, c.t);
    rig.update(dt);
    pl.eat = { rig, i: c.i, t: c.t };
    if (!c.leave) g.hud.setProgress(Math.min(1, (c.i + Math.max(0, c.t)) / rig.bites), `${c.o.drink ? 'Bevi' : c.o.after ? 'Prendi' : 'Mangi'}: ${c.o.name}`);
  }

  /** Boccone mangiato: la sua parte di salute ed energia, e il suono. */
  bite(rig) {
    const c = this.cur;
    this.give(c.o, 1 / rig.bites);
    if (c.o.after) { audio.sip(true); return; } // medicinale: si manda giù e basta
    if (c.o.drink) { if (rig.mode === 'straw') audio.sipStraw(); else audio.sip(rig.mode === 'shot'); return; }
    if (rig.hangs(c.i)) audio.slurp();
    else audio.bite(CRUNCHY.has(c.o.id) ? 1 : 0.25);
    audio.chew(rig.cycle * (0.98 - rig.hit(c.i) - 0.06));
  }

  give(o, share) {
    const st = this.game.state;
    if (o.heal) st.heal(o.heal * share);
    if (o.stamina) st.restoreStamina(o.stamina * share);
    if (this.cur) this.cur.given += share;
  }

  /** Fine del pasto: Felicità, effetto dell'alcol e messaggio. quiet = senza messaggio. */
  finish(o, quiet = false) {
    const g = this.game, st = g.state;
    g.hud.setProgress(null);
    if (o.after) { o.after(); g.toast(`${o.name}: la salute si ripristina in 3 secondi.`, 2600); return; }
    if (o.happy) st.changeHappiness(o.happy, o.why || o.name);
    if (o.alcohol) {
      st.drunk = Math.min(100, st.drunk + o.alcohol);
      st.changeAura(-PENALTIES.substanceAura, `Hai bevuto alcol (${o.name})`);
      if (st.drunk > DRUNK_FAINT) { this.stop(); g.faint('drunk'); return; }
      if (!quiet) g.toast(st.drunk > 35
        ? `Ubriachezza ${Math.round(st.drunk)}%: la testa gira forte… oltre il ${DRUNK_FAINT}% svieni!`
        : `${o.name}: ubriachezza ${Math.round(st.drunk)}%.`, 2600);
    } else if (!quiet) {
      g.toast(o.drink
        ? `${o.name}: rinfrescante!${o.stamina ? ` (+${o.stamina} stamina)` : ''}`
        : `${o.name}: +${o.heal || 0} salute${o.stamina ? ` · +${o.stamina} energia` : ''} · +Felicità`, 2600);
    }
  }

  /** Cosa interrompe il pasto: 'drop' (cade a terra), 'hurry' (corri o impugni un'arma), 'quiet' (altra scena), '' (niente). */
  interruption(dt) {
    const g = this.game, pl = g.player, c = this.cur, v = g.driving;
    if (g.knockdown) return 'drop';
    if (this.offstage || pl.pose === 'lie' || pl.workState || pl.poseState || g.action || pl.phone) return 'quiet';
    if (v && (v.spec.ride || v.owner === 'race' || v.owner === 'exam')) return 'quiet';
    if (v && pl.heldRig && pl.heldRig.two && Math.abs(v.speed) > TWO_HANDS_SPEED) return 'hurry';
    const inp = g.input, control = g.blockingUis() === 0 && !g.convo.isOpen;
    if (!control || v || pl.pose !== 'auto') { c.run = 0; return ''; }
    const eq = g.state.equipped, kind = eq && ITEMS[eq] ? ITEMS[eq].hold : null;
    if (kind === 'pistol' && inp.rightDown) return 'hurry';
    c.run = inp.down('ShiftLeft', 'ShiftRight') && inp.down('KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight') ? c.run + dt : 0;
    return c.run > HURRY_RUN ? 'hurry' : '';
  }

  /** Finisce in due bocconi: tutto l'effetto del cibo, subito. */
  hurry(tell = false) {
    const c = this.cur;
    if (!c) return;
    if (!c.leave) {
      this.give(c.o, Math.max(0, 1 - c.given));
      if (c.o.drink || c.o.after) audio.sip(true); else audio.bite(0.4);
      this.finish(c.o, true);
      if (tell && this.cur && !c.o.after) this.game.toast(c.o.drink ? `Finisci di bere in fretta: ${c.o.name}` : `Finisci di mangiare in fretta: ${c.o.name}`, 1800);
    }
    this.stop();
  }

  /** Il cibo cade a terra (investimento, caduta): il resto è perso. */
  drop() {
    const c = this.cur;
    if (c && !c.leave) this.game.toast(`Ti è caduto di mano: ${c.o.name}`, 2200);
    this.stop();
  }

  /** Chiude il pasto e rimette in mano l'oggetto equipaggiato (nessun altro effetto). */
  stop() {
    const g = this.game, pl = g.player;
    if (!this.cur) return;
    this.cur = null;
    pl.eat = null;
    pl.mealPace = 0;
    pl.setMeal(null);
    pl.parkLuggage(false);
    pl.updateHeld(g.state.equipped);
    g.hud.setProgress(null);
  }
}
