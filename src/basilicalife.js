// Vita dentro le grandi chiese (interni 'basilica' e 'cathedral'): luce che segue l'ora (ChurchLight), fedeli e visitatori, il
// sacerdote con cui parlare (storia della chiesa, permesso di suonare l'organo) e la consolle dell'organo (organ.js).
// Un BasilicaService per interno, creato in Game.openInterior e smontato con lui.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { makePerson, HumanAnimator } from './characters.js';
import { ChurchLight } from './churchlight.js';
import { OrganSession, OrganEcho } from './organ.js';
import { CROWD } from './crowd.js';
import { PBR, softBox } from './pbrtex.js';
import { localFirstName } from './names.js';
import { INTERIOR_ORIGIN } from './interiors.js';
import { ITEMS } from './items.js';
import { audio } from './audio.js';
import { fadeTo, disposeObject3D } from './ui.js';
import { slotHolder, slotLost, friendName } from './slots.js';

/** Aura minima perché il sacerdote affidi l'organo. */
export const ORGAN_AURA = 20;
const TITLES = { cattolica: 'Don', ortodossa: 'Padre', luterana: 'Pastore' };
/** Notizie sulla cattedrale della città (porta 'cathedral'), secondo lo stile dell'interno. */
const STORIES = {
  barocca: ['La cattedrale è la chiesa del vescovo: prende il nome dalla cattedra, il seggio che vedi nel presbiterio.', 'Il barocco voleva stupire: oro, marmi colorati e cieli dipinti portano lo sguardo verso l\'alto.'],
  gotica: ['La cattedrale è la chiesa del vescovo: prende il nome dalla cattedra, il seggio che vedi nel presbiterio.', 'Il gotico fa salire la pietra con archi a sesto acuto e vetrate: la luce colorata raccontava la Bibbia a chi non sapeva leggere.'],
  romanica: ['La cattedrale è la chiesa del vescovo: prende il nome dalla cattedra, il seggio che vedi nel presbiterio.', 'Le chiese romaniche hanno muri spessi, archi a tutto sesto e poca luce: invitano al silenzio.'],
};

/** Sacerdote secondo il rito: talare e collarino, riassa con la croce e il copricapo alto, toga con le facciole. */
function makeCleric(rite) {
  const orth = rite === 'ortodossa', luth = rite === 'luterana';
  const p = makePerson({ sex: 'm', shirt: 0x15161a, pants: 0x15161a, shoes: 0x0f0f11, sleeves: 'long', hair: orth ? 0x9a948c : 0x8a8580, hairStyle: 'short', beard: orth, glasses: !orth, height: 1.76, skin: 0xe7bc98, hands: true });
  const u = p.userData, black = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.86, side: THREE.DoubleSide }), white = PBR.fabric(0xf4f1e8), gold = PBR.brass(0xd6a73a, { rough: 0.25 });
  const add = (parent, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  // Veste fino alle caviglie, con le pieghe
  const g = new THREE.CylinderGeometry(orth ? 0.19 : 0.175, orth ? 0.37 : 0.32, 0.88, 40, 5, true), q = g.attributes.position;
  for (let i = 0; i < q.count; i++) { const k = 0.5 - q.getY(i) / 0.88, a = Math.atan2(q.getX(i), q.getZ(i)), r = 1 + Math.cos(a * 11) * 0.045 * k; q.setX(i, q.getX(i) * r); q.setZ(i, q.getZ(i) * r * 0.8); }
  g.computeVertexNormals(); add(u.hips, g, black, 0, -0.4, 0);
  if (!orth && !luth) {
    add(u.spine, new THREE.BoxGeometry(0.034, 0.022, 0.01), white, 0, 0.468, 0.062);
    const dot = new THREE.SphereGeometry(0.0065, 8, 6); for (let i = 0; i < 9; i++) add(u.spine, dot, black, 0, 0.41 - i * 0.052, 0.128 - Math.abs(i - 4) * 0.002);
    add(u.hips, new THREE.CylinderGeometry(0.172, 0.176, 0.09, 24, 1, true), PBR.fabric(0x101114), 0, 0.06, 0).scale.z = 0.8;
  }
  if (luth) for (const e of [-1, 1]) add(u.spine, softBox(0.042, 0.13, 0.008, 0.003, 1), white, e * 0.026, 0.4, 0.118).rotation.z = e * 0.09;
  if (orth) {
    add(u.head, new THREE.CylinderGeometry(0.128, 0.108, 0.17, 28), black, 0, 0.2, -0.012);
    add(u.spine, softBox(0.022, 0.1, 0.008, 0.002, 1), gold, 0, 0.16, 0.134); add(u.spine, softBox(0.062, 0.02, 0.008, 0.002, 1), gold, 0, 0.18, 0.134); add(u.spine, softBox(0.034, 0.014, 0.008, 0.002, 1), gold, 0, 0.13, 0.134).rotation.z = 0.35;
    const c = add(u.spine, new THREE.TorusGeometry(0.115, 0.0035, 6, 40), gold, 0, 0.33, 0.07); c.rotation.x = -0.42; c.scale.set(0.86, 1.18, 1);
  }
  return p;
}

export class BasilicaService {
  constructor(game, interior, door) {
    this.game = game;
    this.I = interior;
    this.door = door;
    this.C = interior.church;
    this.rite = (this.C.info && this.C.info.rite) || 'cattolica';
    this.name = this.C.info ? this.C.info.name : door.name;
    this.t = 0;
    this.session = null;
    this.busy = false;
    this.disposed = false;
    this.local = new THREE.Vector3();
    this.light = new ChurchLight(interior, game.dayCycle.pmrem, (t) => { game.dayCycle.envOverride = t; });
    this.echo = interior.organ ? new OrganEcho(interior.organ) : null;
    CROWD.uFill.value = 0;
    if (interior.priestAt) this.addPriest(interior.priestAt);
    if (interior.organ) this.addRope(interior.organ);
    // La consolle: la scritta dice se hai già il permesso
    for (const it of interior.interactables) if (it.action === 'organ') it.label = () => (this.allowed ? 'suonare l\'organo a canne' : 'avvicinarti all\'organo a canne');
    game.rig.maxDist = 7.5;
    this.update(0);
  }

  /* ---------- Sacerdote ---------- */
  addPriest({ x, z, ry }) {
    const I = this.I, g = this.game, p = makeCleric(this.rite), first = localFirstName('m');
    this.priest = p; this.priestName = `${TITLES[this.rite] || 'Don'} ${first}`; this.yaw = ry; this.home = ry;
    p.position.set(x, 0, z); p.rotation.y = ry; I.group.add(p);
    this.anim = new HumanAnimator(p);
    const b = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: I.staticMaterial });
    b.addShape(new CANNON.Cylinder(0.3, 0.3, 1.8, 10)); b.position.set(INTERIOR_ORIGIN.x + x, 0.9, INTERIOR_ORIGIN.z + z);
    g.physics.addBody(b); I.bodies.push(b);
    I.interact(x, z, () => (this.session ? null : `parlare con ${this.priestName}`), 'priest', {}, 1.9);
  }

  say(text, actions = []) {
    const g = this.game, handlers = {}, sub = { cattolica: 'Sacerdote', ortodossa: 'Sacerdote ortodosso', luterana: 'Pastore luterano' }[this.rite];
    actions.forEach((a, i) => { handlers[`c${i}`] = a.act; });
    g.dialogs.show({ title: this.priestName, subtitle: `<span>${sub}</span>`, body: `<p class="dlg-quote">«${text}»</p><div class="dlg-choices">${actions.map((a, i) => `<button class="${a.main ? 'btn-solid' : 'btn-ghost'}" data-act="c${i}">${a.label}</button>`).join('')}</div>`, handlers });
    audio.voice(false, Math.min(16, 4 + Math.round(text.length / 14)));
  }

  /** [E] accanto al sacerdote. */
  talk() {
    this.game.markChurchVisit();
    this.menu(this.rite === 'cattolica' ? 'Pace e bene. Come posso aiutarti?' : 'La pace sia con te. Come posso aiutarti?');
  }

  menu(text) {
    const back = { label: 'Grazie, a presto', act: () => this.game.dialogs.close() }, list = [];
    if (this.I.organ && !this.allowed) list.push({ label: 'Posso suonare l\'organo a canne?', main: true, act: () => this.askOrgan() });
    list.push({ label: 'Mi racconti la storia di questa chiesa?', act: () => this.tell(0) });
    if (this.I.confess) list.push({ label: 'Vorrei confessarmi', act: () => this.menu('Il confessionale è nella navata laterale: entra quando vuoi, ti ascolto.') });
    this.say(text, [...list, back]);
  }

  /** Storia della chiesa, un pezzo alla volta. */
  lines() { const i = this.C.info; return (i && i.story) || STORIES[this.C.style] || STORIES.romanica; }

  tell(i) {
    const l = this.lines();
    this.say(l[i], [i + 1 < l.length ? { label: 'Continui, per favore', main: true, act: () => this.tell(i + 1) } : { label: 'Grazie del racconto', main: true, act: () => this.menu('È bello che qualcuno voglia ascoltarla. Altro?') }]);
  }

  /** Permesso per l'organo: vale fino a fine giornata in questa chiesa. */
  get key() { return `${this.door.type}:${this.game.city.id}:${this.game.day}`; }
  get allowed() { return this.game.state.visit.organ === this.key; }

  askOrgan() {
    const g = this.game, st = g.state, it = ITEMS[st.equipped], ok = { label: 'Va bene', main: true, act: () => g.dialogs.close() };
    if (it && (it.cat === 'armi' || st.equipped === 'motosega')) return this.say('In questa casa non si entra con un\'arma in mano. Riponila, e poi ne riparliamo.', [ok]);
    if (st.drunk > 12 || st.high > 0) return this.say('Adesso non mi sembri in condizione di suonare. Riposati, bevi un po\' d\'acqua e torna più tardi.', [ok]);
    if (g.police.stars > 0) return this.say('Fuori ti stanno cercando. Prima fai pace con la giustizia, poi con la musica.', [ok]);
    if (st.aura < ORGAN_AURA) return this.say('Sento che porti un peso. Accendi una candela o fermati a pregare, poi torna da me.', [ok]);
    st.visit.organ = this.key;
    this.rope.visible = false;
    audio.confirm();
    this.say('L\'organo? Volentieri: ha la voce di mille canne, trattalo con rispetto. Ho tolto il cordone dalla consolle, puoi suonare per tutta la giornata.', [{ label: 'Grazie! Vado a sedermi', main: true, act: () => g.dialogs.close() }]);
  }

  /** Pannello con la storia vicino all'ingresso. */
  story() {
    const g = this.game;
    g.dialogs.show({ title: this.name, subtitle: `<span>${this.C.monument ? 'Monumento di Piazza del Monumento' : 'Chiesa cattedrale della città'}</span>`, body: this.lines().map((t) => `<p class="dlg-read">${t}</p>`).join('') });
    audio.paper();
  }

  /* ---------- Organo ---------- */
  /** Cordone di velluto davanti alla panca finché il sacerdote non dà il permesso. */
  addRope(O) {
    const G = (this.rope = new THREE.Group()), brass = PBR.brass(0xc9a24a, { rough: 0.25 }), red = PBR.fabric(0x7a1420);
    G.position.set(O.x, 0, O.z); G.rotation.y = O.ry; this.I.group.add(G);
    const post = new THREE.LatheGeometry([[0, 0], [0.15, 0], [0.15, 0.018], [0.05, 0.05], [0.02, 0.08], [0.02, 0.86], [0.038, 0.88], [0.038, 0.92], [0.02, 0.94], [0.034, 0.97], [0.024, 1.0], [0, 1.01]].map(([a, b]) => new THREE.Vector2(a, b)), 22);
    for (const e of [-1, 1]) { const m = new THREE.Mesh(post, brass); m.position.set(e * 0.95, 0, -0.62); m.castShadow = true; G.add(m); }
    const pts = Array.from({ length: 13 }, (_, i) => { const u = i / 6 - 1; return new THREE.Vector3(u * 0.93, 0.62 + 0.28 * u * u, -0.62); }), r = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 36, 0.019, 10), red);
    r.castShadow = true; G.add(r); G.visible = !this.allowed;
  }

  async organ() {
    const g = this.game, O = this.I.organ;
    if (!O || this.session || this.busy) return;
    if (!this.allowed) { audio.error(); g.toast(`La consolle è chiusa da un cordone: chiedi il permesso a ${this.priestName}, vicino all'altare.`, 3600); return; }
    const who = slotHolder(g, 'or:0');
    if (who) { g.toast(`${friendName(who)} sta suonando l'organo: aspetta il tuo turno.`, 2800); return; }
    this.busy = true; g.mpSlot = 'or:0'; g.openUi('organ');
    await fadeTo(1, 0.35, '#000');
    if (this.disposed) return;
    this.session = new OrganSession(g, this.I, { name: this.name });
    await fadeTo(0, 0.4);
    const lost = await this.session.play();
    await fadeTo(1, 0.3, '#000');
    if (this.disposed) return;
    this.endOrgan();
    if (lost === 'slot') g.toast('La consolle l\'ha presa un amico: ti alzi e ascolti.', 2600);
    await fadeTo(0, 0.4);
  }

  endOrgan() {
    const g = this.game, O = this.I.organ, p = g.player;
    if (this.session) { this.session.dispose(); this.session = null; }
    if (g.mpSlot === 'or:0') g.mpSlot = null;
    p.setPose('auto'); p.setPhysicsEnabled(true);
    const a = O.ry + Math.PI, q = this.I.toWorld(O.x + Math.sin(a) * 1.15, 0, O.z + Math.cos(a) * 1.15);
    p.setPosition(q.x, 0.02, q.z, O.ry);
    this.busy = false;
    g.closeUi('organ');
  }

  /** Inquadratura dagli occhi dell'organista: la testa del giocatore non si disegna. */
  get eyes() { return !!this.session && this.session.eyes; }

  /** Note suonate da un amico nella stessa chiesa. */
  onEvent(d) { if (this.echo && !this.session && d && typeof d === 'object') this.echo.receive(d); }

  /* ---------- Ciclo ---------- */
  update(dt) {
    const g = this.game, I = this.I, f = g.player.feet;
    this.t += dt; CROWD.uT.value = this.t;
    this.local.set(f.x - INTERIOR_ORIGIN.x, f.y, f.z - INTERIOR_ORIGIN.z);
    this.light.update(dt, g.hour, this.local);
    if (I.crowd) I.crowd.lod(this.local);
    if (I.glow) I.glow.emissiveIntensity = 0.9 + Math.sin(this.t * 1.5) * 0.2;
    if (I.organ) I.organ.update(dt);
    if (this.echo) this.echo.update(dt);
    if (this.priest) {
      // Si volta verso chi gli si avvicina, altrimenti guarda la navata
      const p = this.priest.position, dx = this.local.x - p.x, dz = this.local.z - p.z, d = Math.hypot(dx, dz), near = d < 4.2, want = near ? Math.atan2(dx, dz) : this.home;
      let a = want - this.yaw; a = Math.atan2(Math.sin(a), Math.cos(a));
      this.yaw += a * (1 - Math.exp(-(d < 2.6 ? 3 : 1.4) * dt)); this.priest.rotation.y = this.yaw;
      this.anim.update(dt, { speed: 0, look: near ? THREE.MathUtils.clamp(a, -0.8, 0.8) : Math.sin(this.t * 0.35) * 0.4 });
    }
    if (this.session) {
      this.session.update(dt);
      if ((this.slotT = (this.slotT || 0) + dt) > 0.4) { this.slotT = 0; if (slotLost(g, 'or:0')) this.session.finish('slot'); }
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    const g = this.game;
    if (this.session) { this.session.dispose(); this.session = null; g.closeUi('organ'); }
    if (g.mpSlot === 'or:0') g.mpSlot = null;
    if (this.echo) this.echo.dispose();
    this.light.dispose();
    if (this.rope) disposeObject3D(this.rope);
    g.rig.maxDist = 10;
  }
}
