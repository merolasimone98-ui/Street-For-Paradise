// Servizio al tavolo: cameriere NPC, menù, attesa di 10 s, pasto, scontrino, polizia se non paghi.
// Multiplayer: ogni tavolo ha 4 posti distinti (slot `rt:tavolo:posto` nello stato, vedi slots.js): ci si siede sul
// posto libero più vicino e due amici non finiscono mai sulla stessa sedia (chi ha la precedenza resta, l'altro passa
// al posto libero). Al conto si sceglie se pagare solo il proprio ordine oppure offrire il pasto a tutto il tavolo:
// gli amici seduti con il conto ancora aperto (`rb` nello stato) ricevono l'evento 'treat', il loro conto risulta
// pagato e rispondono 'thanks' (con `r: 1` se avevano già pagato: la loro quota torna a chi ha offerto).
import * as THREE from 'three';
import { Npc } from './npcs.js';
import { MENUS, PENALTIES } from './items.js';
import { formatMoney } from './birthdata.js';
import { disposeObject3D } from './ui.js';
import { audio } from './audio.js';
import { makeDish } from './food.js';
import { multiplayer } from './multiplayer.js';
import { friendsHere, friendSlots, slotLost, friendName, MAX_BILL } from './slots.js';
import { officerLook } from './uniforms.js';

const WAIT_FOOD = 10; // secondi prima che arrivi il piatto
const EAT_TIME = 8;
const SLOT_CHECK = 0.5; // s: controllo del posto conteso con un amico
const FRIEND_PLATES_EVERY = 0.5; // s: piatti degli amici sul tavolo
/** Stati con un'ordinazione da pagare. */
const OPEN_STATES = ['waiting', 'serving', 'eating', 'billComing', 'bill'];
/** Piatti portati dal cameriere: [laterale verso la destra del commensale, profondità verso di lui] dal coperto. */
const DISH_SPOTS = [[0, 0], [0.33, 0.06], [-0.33, 0.06]];

const slotOf = (seat) => `rt:${seat.tableNo}:${seat.seatNo}`;

export class RestaurantService {
  /**
   * @param {object} game
   * @param {import('./interiors.js').Interior} interior
   * @param {'restaurant'|'pizzeria'} menuKey
   */
  constructor(game, interior, menuKey) {
    this.game = game;
    this.interior = interior;
    this.menuKey = menuKey;
    this.state = 'idle';
    this.seat = null;
    this.order = [];
    this.timer = 0;
    this.plates = [];
    this.police = [];
    this.treatedBy = null; // id dell'amico che ha offerto il pasto
    this.treatedName = '';
    this.slotT = SLOT_CHECK;
    this.platesT = 0;
    this.friendPlates = new Map(); // slot dell'amico → { id: piatto, mesh }
    const k = interior.kitchen;
    this.kitchen = k.clone();
    this.floorY = k.y; // quota del pavimento (il ristorante dell'aeroporto è al secondo piano)
    // Corridoio del cameriere: lungo Z a x costante (interni) oppure lungo X a z costante (aeroporto)
    this.aisle = interior.aisle || { x: interior.toWorld(0, 0, 0).x };
    this.pass = interior.pass || new THREE.Vector3(k.x, k.y, k.z + 1);
    this.waiter = new Npc(game.scene, game.physics, {
      sex: Math.random() < 0.5 ? 'm' : 'f', skin: 0xd29f78, hair: 0x2a2018, shirt: 0xf4f4f2, pants: 0x1c1d22,
      shoes: 0x1a1a1c, sleeves: 'long', uniform: 'waiter', height: 1.74,
    }, { x: k.x, y: k.y, z: k.z, facing: interior.facing || 0, name: 'Cameriere' });
    this.tray = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.02, 20), new THREE.MeshStandardMaterial({ color: 0xc9ced3, metalness: 0.9, roughness: 0.25 }));
    this.tray.position.set(0, 0.0, 0.1);
    this.waiter.mesh.userData.holdR.add(this.tray);
    this.tray.visible = false;
  }

  get seated() {
    return this.seat !== null;
  }

  /** Mentre c'è un'ordinazione aperta o la polizia, non si può uscire. */
  get blocksExit() {
    return ['coming', 'ordering', 'waiting', 'serving', 'eating', 'billComing', 'bill', 'police', 'arrest'].includes(this.state);
  }

  get canStand() {
    return this.seated && (this.state === 'seated' || this.state === 'idle');
  }

  /** Punto del corridoio più vicino a p. */
  onAisle(p) {
    return this.aisle.z != null ? new THREE.Vector3(p.x, this.floorY, this.aisle.z) : new THREE.Vector3(this.aisle.x, this.floorY, p.z);
  }

  /** Percorso del cameriere fino al posto: corridoio centrale, eventuale punto di passaggio, posto. */
  routeFrom(from, seat) {
    const pts = [this.onAisle(from)];
    if (seat.waiterVia) pts.push(this.onAisle(seat.waiterVia), seat.waiterVia.clone());
    else pts.push(this.onAisle(seat.waiterSpot));
    pts.push(seat.waiterSpot.clone());
    return pts;
  }

  route(seat) {
    return this.routeFrom(this.waiter.pos, seat);
  }

  routeToKitchen() {
    return [this.onAisle(this.waiter.pos), this.onAisle(this.pass), this.kitchen.clone()];
  }

  /* ---------- Posti (multiplayer: niente sovrapposizioni) ---------- */
  /** Posti dei tavoli occupati dagli amici in questo locale: slot → id. */
  takenSeats() {
    if (!multiplayer.inRoom) return new Map();
    return friendSlots(this.game, 'rt:', this.game.mpArea());
  }

  seatBySlot(sl) {
    const m = /^rt:(\d+):(\d+)$/.exec(sl || '');
    if (!m) return null;
    const t = +m[1], s = +m[2];
    return this.interior.seats.find((x) => x.tableNo === t && x.seatNo === s) || null;
  }

  /** Posti liberi del tavolo `t` (nessun amico seduto), dal più vicino al giocatore. */
  freeSeats(t, except = null) {
    const taken = this.takenSeats();
    const feet = this.game.player.feet;
    const d = (s) => Math.hypot(s.seat.x - feet.x, s.seat.z - feet.z);
    return this.interior.seats.filter((s) => s.tableNo === t && s !== except && !taken.has(slotOf(s))).sort((a, b) => d(a) - d(b));
  }

  /** [E] al tavolo: ti siedi sul posto libero più vicino. */
  sitTable(t) {
    if (this.seated) return;
    if (!this.interior.seats.some((s) => s.tableNo === t)) return;
    const free = this.freeSeats(t);
    if (!free.length) {
      this.game.toast('Il tavolo è pieno: tutti e quattro i posti sono occupati.', 2400);
      audio.error();
      return;
    }
    this.sit(free[0]);
  }

  sit(seatOrIndex) {
    const seat = typeof seatOrIndex === 'number' ? this.interior.seats[seatOrIndex] : seatOrIndex;
    if (!seat || this.seated) return;
    this.seat = seat;
    this.treatedBy = null;
    this.order = [];
    this.game.mpSlot = slotOf(seat);
    this.slotT = SLOT_CHECK;
    this.game.sitAt(seat);
    this.state = 'coming';
    this.game.toast('Il cameriere arriva con il menù…', 1800);
    this.callWaiter();
  }

  callWaiter() {
    const seat = this.seat, way = this.route(seat);
    // Passo svelto nelle sale grandi
    this.waiter.walkTo(way, THREE.MathUtils.clamp(RestaurantService.pathLength(this.waiter.pos, way) / 6, 1.6, 2.2), () => {
      if (this.seat !== seat || this.state !== 'coming') return;
      this.waiter.lookTarget = seat.seat;
      this.state = 'ordering';
      this.game.dialogs.restaurantMenu(this.menuKey, (items) => this.onOrder(items), () => this.onNoOrder());
    });
  }

  /** Posto conteso: chi ha la precedenza resta, tu passi al posto libero dello stesso tavolo (o ti alzi). */
  checkSeat(dt) {
    if (!this.seat || !multiplayer.inRoom) return;
    this.slotT -= dt;
    if (this.slotT > 0) return;
    this.slotT = SLOT_CHECK;
    if (!slotLost(this.game, slotOf(this.seat), this.game.mpArea())) return;
    const free = this.freeSeats(this.seat.tableNo, this.seat);
    if (free.length) {
      this.moveTo(free[0]);
      this.game.toast('Quel posto l\'ha preso un amico: ti siedi accanto.', 2400);
      return;
    }
    // Tavolo pieno: ci si alza se non c'è ancora un'ordinazione aperta
    if (this.state === 'ordering' && this.game.dialogs.openFlag) this.game.dialogs.close();
    if (['coming', 'ordering', 'seated', 'idle'].includes(this.state)) {
      this.state = 'seated';
      this.waiter.lookTarget = null;
      this.waiter.walkTo(this.routeToKitchen(), 1.5);
      this.stand();
      this.game.toast('Il tavolo è pieno: un amico si è seduto al tuo posto.', 2600);
    }
  }

  moveTo(seat) {
    this.seat = seat;
    this.game.mpSlot = slotOf(seat);
    this.game.sitAt(seat);
    if (this.plates.length) this.spawnPlates();
    if (this.state === 'coming') this.callWaiter();
    else if (this.waiter.lookTarget) this.waiter.lookTarget = seat.seat;
  }

  stand() {
    if (!this.canStand) return false;
    this.seat = null;
    this.game.mpSlot = null;
    this.state = 'idle';
    this.treatedBy = null;
    this.clearPlates();
    this.game.standUp();
    return true;
  }

  onNoOrder() {
    this.state = 'seated';
    this.waiter.lookTarget = null;
    this.waiter.walkTo(this.routeToKitchen(), 1.5);
  }

  onOrder(items) {
    this.order = items;
    this.state = 'waiting';
    this.waiter.lookTarget = null;
    // Il piatto deve arrivare al tavolo dopo WAIT_FOOD secondi dall'ordine (vedi update()).
    this.orderClock = 0;
    this.game.toast(`Ordinazione presa. Il piatto arriva tra ${WAIT_FOOD} secondi.`, 2500);
    this.waiter.walkTo(this.routeToKitchen(), 3.0);
  }

  static pathLength(start, pts) {
    let len = 0;
    let prev = start;
    for (const p of pts) { len += Math.hypot(p.x - prev.x, p.z - prev.z); prev = p; }
    return len;
  }

  serve(route, speed) {
    this.state = 'serving';
    if (this.onServe) this.onServe(); // cucina a vista: il cuoco porge il piatto
    this.tray.visible = true;
    this.waiter.walkTo(route, speed, () => {
      this.tray.visible = false;
      if (!this.seat) return;
      this.waiter.lookTarget = this.seat.seat;
      this.game.hud.setProgress(null);
      this.spawnPlates();
      this.state = 'eating';
      this.timer = EAT_TIME;
      this.eatSfx = 0;
      this.game.toast('Buon appetito!', 1600);
    });
  }

  /** Amico seduto al posto `offset` (1 = a destra, 3 = a sinistra) rispetto al tuo. */
  neighbourBusy(seat, offset) {
    const n = this.interior.seats.find((s) => s.tableNo === seat.tableNo && s.seatNo === (seat.seatNo + offset) % 4);
    return !!(n && this.takenSeats().has(slotOf(n)));
  }

  spawnPlates() {
    this.clearPlates();
    const seat = this.seat;
    const r = seat.right || { x: 1, z: 0 }, t = seat.toward || { x: 0, z: 1 };
    // L'angolo a destra è sempre tuo; quello a sinistra solo se lì non siede un amico (sarebbe il suo angolo destro)
    const spots = this.neighbourBusy(seat, 3) ? DISH_SPOTS.slice(0, 2) : DISH_SPOTS;
    const n = Math.min(spots.length, this.order.length);
    for (let i = 0; i < n; i++) {
      const it = this.order[i];
      // Piatto 3D dettagliato in base alla portata (pizza, pasta, carne, pesce, dolci, bevande)
      const g = makeDish(it.id, it.color);
      g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      const p = seat.plate;
      const [lat, dep] = spots[i];
      g.position.set(p.x + r.x * lat + t.x * dep, p.y, p.z + r.z * lat + t.z * dep);
      if (i > 0) g.scale.setScalar(0.85);
      this.game.scene.add(g);
      this.plates.push(g);
    }
  }

  clearPlates() {
    for (const p of this.plates) { this.game.scene.remove(p); disposeObject3D(p); }
    this.plates = [];
  }

  /** Piatti che gli amici stanno mangiando, sul tavolo davanti al loro posto (dallo stato `rd`). */
  updateFriendPlates(dt) {
    this.platesT -= dt;
    if (this.platesT > 0) return;
    this.platesT = FRIEND_PLATES_EVERY;
    const want = new Map();
    if (multiplayer.inRoom) {
      for (const f of friendsHere(this.game, this.game.mpArea())) {
        const seat = f.s.rd ? this.seatBySlot(f.s.sl) : null;
        if (seat && seat !== this.seat) want.set(f.s.sl, f.s.rd);
      }
    }
    for (const [sl, e] of [...this.friendPlates]) {
      if (want.get(sl) === e.id) continue;
      this.game.scene.remove(e.mesh);
      disposeObject3D(e.mesh);
      this.friendPlates.delete(sl);
    }
    for (const [sl, id] of want) {
      if (this.friendPlates.has(sl)) continue;
      const mesh = makeDish(id);
      mesh.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      mesh.position.copy(this.seatBySlot(sl).plate);
      this.game.scene.add(mesh);
      this.friendPlates.set(sl, { id, mesh });
    }
  }

  clearFriendPlates() {
    for (const e of this.friendPlates.values()) { this.game.scene.remove(e.mesh); disposeObject3D(e.mesh); }
    this.friendPlates.clear();
  }

  /* ---------- Conto ---------- */
  orderTotal() {
    return this.order.reduce((t, i) => t + i.price * i.qty, 0);
  }

  /** Conto ancora da pagare, per gli amici al tavolo che vogliono offrire (0 se pagato, offerto o senza ordine). */
  unpaid() {
    if (!this.seat || this.treatedBy || !OPEN_STATES.includes(this.state)) return 0;
    return Math.min(MAX_BILL, this.orderTotal());
  }

  /** Piatto principale in tavola mentre mangi (gli amici lo vedono davanti al tuo posto). */
  dishOnTable() {
    if (this.state !== 'eating' || !this.order.length) return null;
    return this.order.reduce((b, i) => (i.price > b.price ? i : b), this.order[0]).id;
  }

  /** Amici seduti allo stesso tavolo con il conto ancora aperto. */
  tableFriends() {
    if (!this.seat || !multiplayer.inRoom) return [];
    const prefix = `rt:${this.seat.tableNo}:`;
    return friendsHere(this.game, this.game.mpArea())
      .filter((f) => f.s.sl && f.s.sl.startsWith(prefix) && f.s.rb > 0)
      .map((f) => ({ id: f.id, name: f.name, amount: f.s.rb }));
  }

  bringBill() {
    this.state = 'billComing';
    const seat = this.seat;
    this.waiter.walkTo(this.route(seat), 1.5, () => {
      if (this.seat !== seat) return;
      this.waiter.lookTarget = seat.seat;
      if (this.treatedBy) { this.onTreated(); return; }
      this.state = 'bill';
      this.game.dialogs.receipt(MENUS[this.menuKey].title, this.order, (total) => this.onPaid(total), (total) => this.onCannotPay(total), {
        friends: this.tableFriends(),
        onTreat: (total, list) => this.onTreatTable(total, list),
      });
    });
  }

  onPaid(total) {
    this.state = 'seated';
    this.game.state.stats.meals++;
    this.game.state.changeAura(0.5, 'Hai pagato onestamente il conto');
    this.game.toast(`Conto pagato: ${formatMoney(total)}. Premi E per alzarti.`, 3000);
    this.waiter.lookTarget = null;
    this.waiter.walkTo(this.routeToKitchen(), 1.5);
  }

  /** Hai offerto il pasto a tutto il tavolo (dialogs.receipt ha già incassato il totale). */
  onTreatTable(total, list) {
    const g = this.game;
    this.state = 'seated';
    g.state.stats.meals++;
    g.state.changeAura(0.5, 'Hai pagato onestamente il conto');
    g.state.changeAura(1, 'Hai offerto il pasto agli amici', true);
    g.state.changeHappiness(4, 'Hai offerto il pasto agli amici');
    const shares = g.mpTreatShares || (g.mpTreatShares = new Map());
    for (const f of list) {
      shares.set(f.id, { amount: f.amount, name: f.name });
      multiplayer.sendEvent('treat', { t: this.seat.tableNo, a: f.amount }, [f.id]);
    }
    audio.confirm();
    g.toast(`Hai offerto il pasto a tutto il tavolo: ${formatMoney(total)}. Premi E per alzarti.`, 3400);
    this.waiter.lookTarget = null;
    this.waiter.walkTo(this.routeToKitchen(), 1.5);
  }

  /** Un amico ti ha offerto il pasto: il conto risulta pagato (se era ancora aperto), altrimenti la sua quota torna a lui. */
  treated(id, d) {
    const g = this.game;
    const sameTable = this.seat && d && d.t === this.seat.tableNo;
    if (!sameTable || this.treatedBy || !OPEN_STATES.includes(this.state)) {
      multiplayer.sendEvent('thanks', { r: 1 }, [id]);
      return;
    }
    this.treatedBy = id;
    this.treatedName = friendName(id);
    g.state.changeHappiness(3, 'Un amico ti ha offerto il pasto');
    audio.confirm();
    multiplayer.sendEvent('thanks', {}, [id]);
    if (this.state === 'bill') {
      if (g.dialogs.openFlag) g.dialogs.close();
      this.onTreated();
    } else g.toast(`${this.treatedName} ti ha offerto il pasto! Il conto è già pagato.`, 3200);
  }

  onTreated(msg = '') {
    this.state = 'seated';
    this.game.state.stats.meals++;
    this.game.toast(msg || `Il conto l'ha pagato ${this.treatedName}. Premi E per alzarti.`, 3200);
    this.waiter.lookTarget = null;
    this.waiter.walkTo(this.routeToKitchen(), 1.5);
  }

  /** Risposta di chi hai invitato: ringraziamento, oppure rimborso della sua quota se aveva già pagato. */
  static thanks(game, id, d) {
    const shares = game.mpTreatShares;
    const sh = shares && shares.get(id);
    if (!sh) return;
    shares.delete(id);
    const name = friendName(id) || sh.name;
    if (d && d.r === 1) {
      game.state.cash += sh.amount;
      game.toast(`${name} aveva già pagato: ti tornano ${formatMoney(sh.amount)}.`, 3000);
    } else {
      game.toast(`${name} ti ringrazia per il pasto offerto!`, 3000);
      game.state.changeHappiness(1, 'Un amico ti ringrazia');
    }
  }

  onCannotPay(total) {
    this.state = 'police';
    this.game.state.changeAura(-PENALTIES.theftAura, 'Hai consumato senza poter pagare (7° comandamento)');
    this.game.toast(`Non hai ${formatMoney(total)} in contanti! Il cameriere chiama la polizia…`, 4000);
    this.waiter.walkTo(this.routeToKitchen(), 1.8);
    audio.siren(9);
    // La pattuglia entra e blocca l'uscita
    const ex = this.interior.exitPoint;
    for (let i = 0; i < 2; i++) {
      const cop = new Npc(this.game.scene, this.game.physics, officerLook('polizia', Math.random, { sex: i ? 'f' : 'm' }), { x: ex.x + (i ? 0.6 : -0.6), y: this.floorY, z: ex.z, facing: Math.PI, name: 'Agente' });
      this.police.push(cop);
    }
    this.policeDelay = 1.5;
  }

  update(dt) {
    this.waiter.update(dt);
    for (const p of this.police) p.update(dt);
    this.checkSeat(dt);
    this.updateFriendPlates(dt);
    if (this.state === 'waiting' || this.state === 'serving') {
      this.orderClock += dt;
      const left = Math.max(0, WAIT_FOOD - this.orderClock);
      this.game.hud.setProgress(Math.min(1, this.orderClock / WAIT_FOOD), left > 0 ? `Il piatto arriva tra ${Math.ceil(left)} s` : 'Il cameriere porta il piatto…');
      // Il cameriere riparte dalla cucina giusto in tempo per arrivare al tavolo allo scadere dei 10 secondi
      if (this.state === 'waiting' && !this.waiter.path) {
        const route = this.routeFrom(this.waiter.pos, this.seat);
        const L = RestaurantService.pathLength(this.waiter.pos, route);
        const remaining = WAIT_FOOD - this.orderClock;
        if (remaining <= L / 1.8) this.serve(route, THREE.MathUtils.clamp(L / Math.max(0.8, remaining), 1.4, 3.2));
      }
    } else if (this.state === 'eating') {
      this.timer -= dt;
      const k = 1 - this.timer / EAT_TIME;
      this.game.hud.setProgress(k, 'Stai mangiando…');
      this.eatSfx -= dt;
      if (this.eatSfx <= 0) {
        this.eatSfx = 1.6;
        if (Math.random() < 0.3) audio.drink(); else audio.eat();
      }
      for (const p of this.plates) p.userData.food.scale.setScalar(Math.max(0.05, 1 - k));
      if (this.timer <= 0) {
        this.game.hud.setProgress(null);
        const heal = this.order.reduce((t, i) => t + i.heal * i.qty, 0);
        this.game.state.heal(heal);
        this.game.state.restoreStamina(40);
        this.game.state.changeHappiness(Math.min(8, 3 + heal / 12), 'Un buon pasto al tavolo');
        if (this.treatedBy) this.onTreated(`Sei sazio (+${heal} salute). Il conto l'ha pagato ${this.treatedName}: premi E per alzarti.`);
        else {
          this.game.toast(`Sei sazio (+${heal} salute). Il cameriere porta il conto.`, 2600);
          this.bringBill();
        }
      }
    } else if (this.state === 'police') {
      this.policeDelay -= dt;
      if (this.policeDelay <= 0 && !this.policeDispatched) {
        this.policeDispatched = true;
        const target = this.seat ? this.seat.waiterSpot : this.game.player.feet;
        this.police.forEach((cop, i) => cop.walkTo([new THREE.Vector3(target.x + (i ? 0.7 : -0.7), this.floorY, target.z + 0.6)], 1.7, () => {
          cop.lookTarget = this.game.player.feet;
          if (this.state === 'police' && this.police.every((c) => !c.path)) {
            this.state = 'arrest';
            this.game.toast('"Venga con noi, passerà la notte in centrale."', 2500);
            setTimeout(() => this.game.arrest('Hai consumato un pasto senza pagare.'), 1600);
          }
        }));
      }
    }
  }

  dispose() {
    this.game.hud.setProgress(null);
    if (this.seat) this.game.mpSlot = null;
    this.seat = null;
    this.clearPlates();
    this.clearFriendPlates();
    this.waiter.dispose();
    for (const p of this.police) p.dispose();
    this.police = [];
  }
}
