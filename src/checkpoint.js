// Posti di blocco della polizia: ogni tanto (5-9 minuti reali di guida) una volante con i lampeggianti, due agenti
// (uno con la paletta) e una fila di birilli compaiono su una strada davanti a te, fuori dall'inquadratura. L'agente
// ti fa segno di accostare: fermati accanto a lui per il controllo di documenti e patente. Senza la patente giusta:
// sequestro del veicolo (dissequestro in officina con la patente), multa di 2.000 €, −10 Aura e una notte in carcere.
// Veicolo rubato: arresto. Se tiri dritto senza fermarti la polizia ti cerca. Bici e monopattini passano.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { Vehicle } from './vehicle.js';
import { makePerson, HumanAnimator } from './characters.js';
import { PENALTIES, SERVICE_PRICES } from './items.js';
import { licenseFor, licenseList, LICENSES } from './licenses.js';
import { formatMoney } from './birthdata.js';
import { GRID, RINGS, HALF, CELL, ROAD } from './world.js';
import { GROUPS } from './playerstate.js';
import { audio } from './audio.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const FIRST_DELAY = [200, 320]; // secondi di guida prima del primo posto di blocco
const EVERY = [300, 540]; // poi uno ogni 5-9 minuti reali
const CURB = 5.9; // distanza dalla mezzeria della volante (accostata al marciapiede, fuori dalla corsia del traffico)
const OFFICER = 4.3; // agente con la paletta, tra la volante e la corsia
const NEAR = 9; // raggio del controllo
const rnd = (a, b) => a + Math.random() * (b - a);

/** Paletta della polizia (disco rosso con bordo bianco e manico), impugnata nella mano destra. */
function makePaddle() {
  const g = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.22, 8), new THREE.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.6 }));
  handle.rotation.x = Math.PI / 2;
  handle.position.z = 0.09;
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.012, 24), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }));
  disc.rotation.z = Math.PI / 2;
  disc.position.z = 0.27;
  const red = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.014, 24), new THREE.MeshStandardMaterial({ color: 0xd32f2f, emissive: 0x5a0000, emissiveIntensity: 0.4, roughness: 0.5 }));
  red.rotation.z = Math.PI / 2;
  red.position.z = 0.27;
  g.add(handle, disc, red);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

const OFFICER_LOOK = {
  shirt: 0x2c4a7a, pants: 0x1b2a4a, shoes: 0x111111, sleeves: 'long', uniform: 'police', hair: 0x1b1410,
};

export class CheckpointService {
  constructor(game) {
    this.game = game;
    this.cp = null;
    this.timer = rnd(...FIRST_DELAY);
    this.coneGeo = new THREE.ConeGeometry(0.17, 0.62, 12);
    this.coneGeo.translate(0, 0.31, 0);
    this.coneMat = new THREE.MeshStandardMaterial({ color: 0xff6a10, roughness: 0.55 });
  }

  /** Si può far comparire un posto di blocco adesso? */
  canSpawn() {
    const g = this.game, v = g.driving;
    if (!v || g.interior || g.transitioning || g.paused) return false;
    if (v.kind === 'bike' || v.kind === 'kick' || v.owner === 'race' || v.owner === 'exam') return false;
    if (g.police.stars > 0 || (g.racing && g.racing.session) || (g.dmv && g.dmv.exam)) return false;
    if (g.inferno || g.taxi.riding) return false;
    return true;
  }

  /** Punto a metà isolato su una strada davanti al giocatore, a 140-300 m, fuori dall'inquadratura. */
  findSpot() {
    const g = this.game, v = g.driving;
    const p = v.body.position;
    const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
    const MIN = -RINGS, MAX = GRID + RINGS;
    let best = null, bestScore = Infinity;
    const tryAt = (x, z, ax) => {
      const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
      if (d < 140 || d > 300) return;
      if ((dx * fx + dz * fz) / d < 0.55) return;
      if (g.traffic.inView(x, z)) return;
      // Niente auto parcheggiate o altri mezzi sul tratto
      if (g.vehicles.list.some((o) => o.active && Math.hypot(o.body.position.x - x, o.body.position.z - z) < 16)) return;
      if (g.police.cars.some((c) => Math.hypot(c.body.position.x - x, c.body.position.z - z) < 40)) return;
      const score = Math.abs(d - 200) + Math.random() * 30;
      if (score < bestScore) { bestScore = score; best = { x, z, ax }; }
    };
    for (let i = MIN; i <= MAX; i++) {
      for (let j = MIN; j < MAX; j++) {
        // Strada nord-sud x = costante (punto a metà tra due incroci) e strada est-ovest z = costante
        tryAt(-HALF + i * CELL, -HALF + j * CELL + CELL / 2, 'z');
        tryAt(-HALF + j * CELL + CELL / 2, -HALF + i * CELL, 'x');
      }
    }
    if (!best) return null;
    // Senso di marcia di chi arriva dal giocatore: la volante si accosta sul suo lato destro
    const d = best.ax === 'z' ? [0, Math.sign(best.z - p.z) || 1] : [Math.sign(best.x - p.x) || 1, 0];
    return { ...best, d };
  }

  spawn() {
    const spot = this.findSpot();
    if (!spot) return false;
    const g = this.game;
    const [dx, dz] = spot.d;
    const rx = -dz, rz = dx; // destra rispetto al senso di marcia
    const heading = Math.atan2(dx, dz);
    const at = (along, side) => ({ x: spot.x + dx * along + rx * side, z: spot.z + dz * along + rz * side });
    const group = new THREE.Group();
    g.scene.add(group);
    // Volante accostata (lampeggianti accesi, motore spento)
    const cp0 = at(4, CURB);
    const car = new Vehicle(g.scene, g.physics, { model: 'polizia', police: true, owner: 'police', x: cp0.x, z: cp0.z, heading });
    car.sirenOn = true;
    car.makeStatic && car.makeStatic();
    // Birilli a imbuto prima della volante
    const cones = [];
    for (let k = 0; k < 5; k++) {
      const c = at(-6 - k * 3.2, CURB - 0.6 - k * 0.35);
      const m = new THREE.Mesh(this.coneGeo, this.coneMat);
      m.position.set(c.x, 0, c.z);
      m.castShadow = true;
      group.add(m);
      cones.push(m);
    }
    // Due agenti: uno con la paletta sul bordo della corsia, l'altro accanto alla volante
    const officers = [];
    const body = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
    const mk = (pos, facing, paddle) => {
      const mesh = makePerson({ ...OFFICER_LOOK, sex: Math.random() < 0.35 ? 'f' : 'm', skin: [0xe7bc98, 0xb7835b, 0xd29f78, 0xf3d3b8][Math.floor(Math.random() * 4)], height: 1.74 + Math.random() * 0.12 });
      mesh.position.set(pos.x, 0, pos.z);
      mesh.rotation.y = facing;
      mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      group.add(mesh);
      if (paddle) mesh.userData.holdR.add(makePaddle());
      body.addShape(new CANNON.Box(new CANNON.Vec3(0.3, 0.9, 0.3)), new CANNON.Vec3(pos.x, 0.9, pos.z));
      officers.push({ mesh, anim: new HumanAnimator(mesh), facing, paddle, pos });
    };
    const o1 = at(-1.5, OFFICER);
    mk(o1, heading + Math.PI, true); // guarda chi arriva
    mk(at(5.5, CURB - 1.6), heading + Math.PI * 0.75, false);
    body.collisionFilterGroup = GROUPS.WORLD;
    g.physics.addBody(body);
    this.cp = {
      x: o1.x, z: o1.z, spot, dir: spot.d, heading, group, car, cones, officers, body,
      state: 'wait', t: 0, near: false, stopT: 0, warned: false, passed: false, minD: Infinity, prevAlong: null,
    };
    return true;
  }

  clear() {
    const c = this.cp;
    if (!c) return;
    this.cp = null;
    const g = this.game;
    c.car.dispose();
    g.physics.removeBody(c.body);
    g.scene.remove(c.group);
    c.group.traverse((o) => {
      if (o.isMesh && o.geometry !== this.coneGeo) {
        o.geometry.dispose();
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m !== this.coneMat) m.dispose();
      }
    });
  }

  /** Ostacoli per il traffico (la volante è fuori dalla corsia, ma resta un ostacolo per chi la sfiora). */
  obstacles() {
    return this.cp ? [this.cp.car] : [];
  }

  update(dt) {
    const g = this.game;
    if (dt <= 0) return;
    const c = this.cp;
    if (!c) {
      if (!this.canSpawn()) return;
      this.timer -= dt;
      if (this.timer <= 0) {
        this.timer = this.spawn() ? rnd(...EVERY) : 20;
      }
      return;
    }
    c.t += dt;
    c.car.sync(dt);
    const pos = g.mapPosition();
    const dist = Math.hypot(pos.x - c.x, pos.z - c.z);
    // Animazione degli agenti (paletta alzata quando arrivi)
    const waving = c.state === 'wait' && g.driving && dist < 60 && !this.exempt(g.driving);
    for (const o of c.officers) {
      if (dist > 120) continue;
      o.anim.update(dt, { speed: 0, state: o.paddle && waving ? 'flag' : 'stand', look: o.paddle ? 0 : Math.sin(c.t * 0.6) * 0.4 });
    }
    // Lontano e fuori vista: si smonta
    if ((dist > 420 || (c.state === 'done' && dist > 80)) && !g.traffic.inView(c.x, c.z)) { this.clear(); return; }
    if (g.interior || c.state !== 'wait') return;
    const v = g.driving;
    if (!v) return;
    if (this.exempt(v)) {
      if (dist < 14 && !c.warned) { c.warned = true; g.toast('👮 L\'agente ti fa segno di proseguire: in bici e in monopattino non serve la patente.', 3000); }
      return;
    }
    if (dist < 55 && !c.warned) {
      c.warned = true;
      audio.whistle(0.9);
      g.toast('🚔 Posto di blocco! L\'agente alza la paletta: accosta a destra e fermati accanto a lui.', 4200);
    }
    // Fermo accanto all'agente: controllo
    if (dist < NEAR && Math.abs(v.speed) < 1.5) {
      c.stopT += dt;
      if (c.stopT > 0.6) this.check(v);
      return;
    }
    c.stopT = 0;
    // Tiri dritto: superi la paletta senza fermarti
    const along = (pos.x - c.x) * c.dir[0] + (pos.z - c.z) * c.dir[1];
    const lat = Math.abs((pos.x - c.x) * -c.dir[1] + (pos.z - c.z) * c.dir[0]);
    if (c.prevAlong != null && Math.sign(along) !== Math.sign(c.prevAlong) && lat < 14 && Math.abs(v.speed) > 3) this.evade();
    c.prevAlong = along;
  }

  exempt(v) {
    return v.kind === 'bike' || v.kind === 'kick';
  }

  evade() {
    const c = this.cp;
    c.state = 'done';
    const g = this.game;
    audio.siren(2);
    g.police.report(PENALTIES.checkpointStars, 'Posto di blocco forzato', { by: 'police' });
    g.toast('🚨 Hai forzato il posto di blocco: la polizia ti insegue!', 3600);
  }

  /** Controllo dei documenti: dialogo con l'agente ed esito. */
  check(v) {
    const g = this.game, dl = g.dialogs, st = g.state, c = this.cp;
    c.state = 'check';
    st.licenses.checks++;
    const lic = licenseFor(st.licenses.held, v.model);
    const stolen = v.owner === 'stolen';
    const name = `${g.character.name} ${g.character.surname}`;
    const step2 = () => {
      audio.click();
      dl.show({
        title: '👮 Controllo di polizia',
        locked: true,
        body: '<p class="dlg-npc">L\'agente controlla i documenti al terminale della volante…</p><div class="doc-scan"><span></span></div>',
      });
      setTimeout(() => {
        if (g.disposed || !this.cp || this.cp !== c) return;
        if (stolen) this.outcomeStolen(v);
        else if (lic.ok) this.outcomeOk(v, lic);
        else this.outcomeNoLicense(v, lic);
      }, 1500);
    };
    dl.show({
      title: '👮 Posto di blocco',
      subtitle: 'Polizia di Stato · controllo stradale',
      locked: true,
      body: `<p class="dlg-npc">«Buongiorno. Posto di controllo: patente e documenti del veicolo, prego.»</p>
        <p>Consegni la carta d'identità <b data-notr>(${esc(name)})</b>${st.licenses.held && Object.keys(st.licenses.held).length ? ` e la patente <b>${esc(licenseList(st.licenses.held))}</b>` : ', ma non hai una patente'}.</p>
        <div class="chips"><button class="btn-solid" data-act="docs">🪪 Consegna i documenti</button></div>`,
      handlers: { docs: step2 },
    });
  }

  outcomeOk(v, lic) {
    const g = this.game, dl = g.dialogs, c = this.cp;
    audio.stamp();
    g.state.changeHappiness(1, 'Controllo di polizia superato');
    dl.show({
      title: '✔ Documenti in regola',
      body: `<p class="dlg-npc">«Tutto in regola${lic.by ? ` (patente ${esc(lic.by)})` : ''}. Grazie e buona giornata!»</p>`,
      onClose: () => { if (this.cp === c) c.state = 'done'; },
    });
  }

  outcomeStolen(v) {
    const g = this.game, dl = g.dialogs, c = this.cp;
    audio.siren(2);
    dl.show({
      title: '🚨 Veicolo rubato!',
      locked: true,
      body: `<p class="dlg-npc">«Il veicolo ${esc(v.name)} risulta rubato! Scenda subito con le mani bene in vista!»</p>
        <div class="chips"><button class="btn-solid" data-act="ok">Scendi</button></div>`,
      handlers: {
        ok: () => {
          dl.close();
          if (this.cp === c) c.state = 'done';
          g.busted();
        },
      },
    });
  }

  outcomeNoLicense(v, lic) {
    const g = this.game, dl = g.dialogs, st = g.state, c = this.cp;
    audio.error();
    const need = LICENSES[lic.need] ? LICENSES[lic.need].name : 'patente';
    const fine = PENALTIES.noLicenseFine;
    dl.show({
      title: '🚔 Guida senza patente',
      locked: true,
      body: `<p class="dlg-npc">«Per guidare ${esc(v.name)} serve la ${esc(need)}${lic.auto ? ' per i mezzi a marce (la sua AM ha il codice 78)' : ''}. Lei non può guidare questo veicolo.»</p>
        <ul class="penalty-list"><li>🚚 Sequestro del veicolo (dissequestro in officina con la patente: ${formatMoney(SERVICE_PRICES.seizedRelease)} più la riparazione)</li>
        <li>💶 Multa di ${formatMoney(fine)}</li><li>🔒 Una notte in carcere</li><li>✨ −${PENALTIES.noLicenseAura} Aura</li></ul>
        <div class="chips"><button class="btn-solid" data-act="ok">Segui gli agenti</button></div>`,
      handlers: {
        ok: () => {
          dl.close();
          if (this.cp === c) c.state = 'done';
          this.seize(v);
          st.cash -= fine; // multa addebitata subito (anche in debito)
          st.changeAura(-PENALTIES.noLicenseAura, 'Guida senza la patente richiesta', true);
          st.changeHappiness(-10, 'Veicolo sotto sequestro');
          st.licenses.seized++;
          g.arrest(`Guida senza ${need}: veicolo sotto sequestro e multa di ${formatMoney(fine)}.`);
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

  dispose() {
    this.clear();
    this.coneGeo.dispose();
    this.coneMat.dispose();
  }
}
