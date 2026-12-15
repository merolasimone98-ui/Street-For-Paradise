// Gameplay open-world: mondo, giocatore, veicoli, NPC, interni, negozi, salute/stamina, Aura, audio,
// mappa ESC (senza pausa) con pulsante PAUSA, inventario/telefono TAB, prima persona, Paradiso e salvataggi.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { CityWorld, DayCycle, homeDoorFor } from './world.js';
import { Player, CameraRig } from './player.js';
import { HUD } from './hud.js';
import { Input, isTypingTarget } from './input.js';
import { AutoSaver } from './save.js';
import { getCity, getFamily, formatMoney, seededRandom } from './birthdata.js';
import { Interior, INTERIOR_ORIGIN } from './interiors.js';
import { PlayerState, GROUPS } from './playerstate.js';
import { ITEMS, itemInfo, SERVICE_PRICES, PENALTIES, TAXI_FARE, applyCityPrices } from './items.js';
import { VehicleManager, KIND_LABEL } from './vehicle.js';
import { NpcManager, pickHomelessSpots } from './npcs.js';
import { RestaurantService } from './restaurant.js';
import { Dialogs } from './dialogs.js';
import { EscMenu, TabMenu } from './menus.js';
import { Paradise } from './paradise.js';
import { loadSettings, onSettingsChange, pixelRatioFor } from './settings.js';
import { audio } from './audio.js';
import { $, toast, fadeTo, disposeObject3D } from './ui.js';
import { Conversation } from './conversation.js';
import { DrunkEffect } from './drunk.js';
import { gameDate, dayInfo, formatDate } from './calendar.js';
import { rewardFor, levelTitle, PARADISE_LEVEL, PARADISE_PREVIEW_LEVEL, MAX_AURA_LEVEL } from './aura.js';
import { PoliceManager } from './police.js';
import { Workshop } from './workshop.js';
import { VEHICLE_MODELS } from './items.js';
import { HomeGarage } from './garage.js';
import { TrafficManager } from './traffic.js';
import { HospitalCare } from './hospital.js';
import { LAKE_SPOT } from './world.js';
import { RADIO_STATIONS } from './audio.js';
import { PLAZA, SIDEWALK_H, HALF, CELL, ROAD, BLOCK, isSignalized } from './world.js';
import { setNameCity } from './names.js';
import { PrayerReader } from './prayers.js';
import { Procession } from './procession.js';
import { TaxiService } from './taxi.js';
import { saintForLevel } from './saints.js';
import { SportsCenter, stadiumFor, weekKey } from './sports.js';
import { ArtsStudio } from './arts.js';
import { MusicQuiz } from './musicquiz.js';
import { InfernoScene } from './inferno.js';
import { openFoodTruck } from './streetfood.js';
import { BlessingService } from './blessing.js';
import { RailwayService } from './journey.js';
import { clockOf } from './railway.js';
import { RaceService } from './racing.js';
import { multiplayer, MP_HOME_SLOTS } from './multiplayer.js';
import { RemotePlayers } from './remoteplayers.js';
import { PassengerService } from './passenger.js';
import { HotelWindows } from './portal.js';
import { mpPanel, mpChat } from './mpui.js';
import { compareText } from './i18n.js';
import { FuelService } from './fuel.js';
import { TouchControls } from './touch.js';
import { HotelService, hotelRoom, floorName } from './hotel.js';
import { ShowroomService, SHOWROOM_TYPES } from './showroom.js';
import { DmvService } from './dmv.js';
import { CheckpointService } from './checkpoint.js';
import { TowService } from './towtruck.js';
import { NavService } from './navigator.js';
import { WitnessService } from './witness.js';
import { HintService } from './hints.js';
import { licenseFor, licenseList, LICENSES } from './licenses.js';

const LOOT_ITEMS = ['torcia', 'coperta', 'kit_pronto_soccorso', 'candela'];

// 1 giorno di gioco = 1 ora reale: 1440 minuti di gioco in 3600 secondi reali.
const GAME_MINUTES_PER_SECOND = 1440 / 3600;
const AUTOSAVE_SECONDS = 30;
const INTERACT_RADIUS = 2.5;
const SLEEP_WAKE_HOUR = 7;
const PEDESTRIANS = 52;
// Furti (−10 Aura) e passaggio con il rosso (€ 100, −1 Aura, mai in bici o in monopattino): valori in items.js (PENALTIES)
const THEFT_AURA = PENALTIES.theftAura;
// Raggio (m) in cui un reato rumoroso fa girare (e scappare) le persone: testimoni possibili anche alle spalle
const SHOT_NOISE = 70;
const ALARM_NOISE = 45;
const CHAINSAW_NOISE = 55;
// Finestre che lasciano il mouse libero ma NON fermano il personaggio (si cammina e si guida)
const NON_BLOCKING_UI = new Set(['tab', 'phone', 'race']);
// Finestre con grafica propria (gare, scene, viaggio): l'HUD del gioco si nasconde
const HUD_HIDDEN_UI = new Set(['sport', 'inferno', 'scene', 'race', 'journey', 'pc']);
// Finestre che non rilasciano il Pointer Lock (in gara la visuale col mouse resta attiva)
const KEEP_LOCK_UI = new Set(['race']);
const DRUNK_FAINT = 50; // oltre il 50% di ubriachezza si sviene
const DRUNK_DECAY = 0.12; // punti di ubriachezza smaltiti al secondo
const DRINK_SIPS = 3;
const SIP_TIME = 1.6;
const CHURCH_TYPES = ['church', 'cathedral', 'chapel'];

const SURFACE_BY_DOOR = {
  home: 'wood', hospital: 'tile', market: 'tile', bank: 'marble', bar: 'wood', garage: 'tile', weapons: 'wood',
  clothing: 'wood', pharmacy: 'tile', restaurant: 'wood', pizzeria: 'tile', church: 'marble', police: 'tile',
  cathedral: 'marble', chapel: 'marble', house: 'wood', workshop: 'asphalt', homegarage: 'asphalt', barber: 'tile', helmets: 'tile', sports: 'tile', stadium: 'grass', dance: 'wood', music: 'wood',
  hotel: 'marble', carriage: 'tile', quizroom: 'tile', motodealer: 'tile', bikeshop: 'tile', dmv: 'tile',
};

export class Game {
  /**
   * @param {{ renderer: THREE.WebGLRenderer, character: object, save: object|null, onExitToMenu: () => void,
   *           onTravel?: (save: object) => void,
   *           mp?: { world: object, spawn: object|null, clock: number|null }|null }} opts
   *   mp: ospite di una stanza multiplayer (città dell'host, punto di comparsa accanto all'host, ora dell'host)
   */
  constructor({ renderer, character, save, onExitToMenu, onTravel = null, mp = null }) {
    this.renderer = renderer;
    this.canvas = renderer.domElement;
    this.onExitToMenu = onExitToMenu;
    this.onTravel = onTravel; // viaggio in treno: main.js ricostruisce il gioco nella città d'arrivo
    this.character = save ? save.character : character;
    // Multiplayer da ospite: si gioca nella città dell'host con il proprio personaggio (soldi, Aura e salvataggio restano tuoi)
    this.mp = mp && mp.world ? mp : null;
    this.guest = !!this.mp;
    // Città natale e città in cui ti trovi (viaggi in treno: state.location.city, null = a casa)
    this.homeCity = getCity(this.character.cityId);
    const locId = save && save.state && save.state.location ? save.state.location.city : null;
    const locCity = locId ? getCity(locId) : null;
    this.city = this.guest ? getCity(this.mp.world.city)
      : locCity && locCity.id === locId && locId !== this.homeCity.id ? locCity : this.homeCity;
    // Da ospite sei sempre «fuori casa»: niente garage, casa né letto (sono quelli dell'host)
    this.abroad = this.guest || this.city.id !== this.homeCity.id;
    setNameCity(this.city.id); // nomi degli NPC coerenti con la nazione della città in cui ti trovi
    applyCityPrices(this.city); // listini secondo il prestigio della città (prima di costruire mondo e insegne)
    this.family = getFamily(this.character.familyId);
    this.disposed = false;
    this.locked = false;
    this.exiting = false;
    this.paused = false;
    this.settings = loadSettings();

    // Stato di gioco
    this.state = new PlayerState(save ? save.state : null, this.character, save ? save.money : this.character.money);
    this.age = save ? save.age : 18;
    this.day = save ? save.time.day : 1;
    this.hour = save ? save.time.hour : 9.5;
    this.playTime = save ? save.playTime || 0 : 0;
    this.daysSinceBirthday = save ? save.time.daysSinceBirthday || 0 : 0;
    this.interior = null;
    this.currentDoor = null;
    this.restaurant = null;
    this.paradise = null;
    this.transitioning = false;
    this.driving = null;
    this.action = null;
    this.healOverTime = null;
    this.deliveries = [];
    this.elapsed = 0;
    this.mouseIdle = 0;
    this.openUis = new Set();
    this.stepPhase = 0;
    this.shotCooldown = 0;
    this.drinking = null;
    this.drunkView = 0;

    // Scena e fisica (la camera vede lontano: colline e montagne all'orizzonte)
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, window.innerWidth / window.innerHeight, 0.08, 2600);
    this.physics = new CANNON.World({ gravity: new CANNON.Vec3(0, -20, 0) });
    this.physics.broadphase = new CANNON.SAPBroadphase(this.physics);
    this.physics.allowSleep = false;
    this.physics.solver.iterations = 12;
    this.physics.solver.tolerance = 0.0005;
    this.physics.defaultContactMaterial.friction = 0;
    this.physics.defaultContactMaterial.restitution = 0;

    // Nella città natale il seme è quello di sempre (salvataggi invariati); ogni città visitata ha il suo
    // Da ospite si usano i parametri dell'host: stessa città, stessi edifici, stesse collisioni
    const seed = this.seed = this.guest ? this.mp.world.seed >>> 0
      : this.hashSeed(`${this.character.name}|${this.character.surname}|${this.city.id}|${this.character.birthYear}`);
    this.worldParams = this.guest
      ? { city: this.city.id, seed, familyId: getFamily(this.mp.world.familyId).id, surname: this.mp.world.surname || '', abroad: !!this.mp.world.abroad }
      : { city: this.city.id, seed, familyId: this.family.id, surname: this.abroad ? '' : this.character.surname, abroad: this.abroad };
    this.worldKey = `${this.city.id}:${seed}`; // chiave della città per il multiplayer (stessa chiave = stessa città)
    this.world = new CityWorld(this.scene, this.physics, {
      city: this.city, familyId: this.worldParams.familyId, seed, surname: this.worldParams.surname, abroad: this.worldParams.abroad,
    });
    this.dayCycle = new DayCycle(this.scene, this.world);
    this.dayCycle.setupEnvironment(renderer);

    this.player = new Player(this.scene, this.physics, this.character, this.state.outfit);
    this.player.onLand = (v) => this.onLand(v);
    this.player.updateHeld(this.state.equipped);
    this.player.setLuggage(this.state.has('valigia')); // bagaglio a mano preso da casa
    this.physics.addContactMaterial(new CANNON.ContactMaterial(this.player.material, this.world.staticMaterial, { friction: 0, restitution: 0 }));

    // Veicoli e NPC
    const rng = seededRandom((seed ^ 0x9e3779b9) >>> 0);
    this.vehicles = new VehicleManager(this.scene, this.physics);
    // Veicoli salvati: in scena solo quelli di questa città, gli altri restano «altrove»
    this.vehicles.city = this.city.id;
    this.vehicles.homeCity = this.homeCity.id;
    // Da ospite i tuoi veicoli restano nella tua città; quelli comprati qui finiscono nel tuo garage di casa
    this.vehicles.guestMode = this.guest;
    this.vehicles.spawnParked(this.world.parkingSpots, rng);
    if (this.world.style.taxi) {
      for (const v of this.vehicles.list.filter((x) => !x.spec.ride).slice(0, 5)) v.mesh.traverse((o) => { if (o.isMesh && o.material.clearcoat !== undefined && o.material.opacity === 1) o.material.color.set(this.world.style.taxi); });
    }
    this.vehicles.spawnSaved(this.state.vehicles);
    // Garage di casa: veicoli custoditi nei box, consegne del concessionario, tuning
    this.garage = new HomeGarage(this);
    this.garage.normalizeBays();
    // Bici iniziale: appena entri nel gioco trovi una bicicletta in un box del garage di casa (una volta sola)
    this.giveStarterBike();
    this.sadWarnDay = -1;
    this.npcs = new NpcManager(this.scene, this.physics, this.world, this.state, rng);
    this.npcs.spawnPedestrians(40);
    this.npcs.spawnHomeless(pickHomelessSpots(this.world, rng, 5));
    // Pedoni in più dopo i senzatetto: la sequenza casuale di quelli esistenti non cambia
    this.npcs.spawnPedestrians(PEDESTRIANS - 40);
    // Traffico: auto, scooter, Vespe e moto guidati da NPC
    this.traffic = new TrafficManager(this, seededRandom((seed ^ 0x7a11c) >>> 0));
    // Guida: radio (−1 = spenta), abbaglianti, clacson, caduta dalla moto
    this.radioIdx = -1;
    this.highBeam = false;
    this.beamCheckT = 0;
    this.knockdown = null;
    // Ospedale (barella, ricovero, conto), spacciatori nei vicoli, effetto delle sostanze
    this.hospital = new HospitalCare(this);
    this.npcs.spawnDealers(this.world.dealerSpots || []);
    // Preghiere recitate (testo + voce) e processione del Venerdì Santo; semafori: passaggio col rosso
    this.prayers = new PrayerReader(this);
    this.procession = new Procession(this);
    // Taxi giallo chiamato dal telefono (sedile posteriore in prima persona, tassametro)
    this.taxi = new TaxiService(this);
    // Benedizione pasquale della casa (Settimana Santa: campanello, parroco, preghiera e acqua santa)
    this.blessing = new BlessingService(this);
    // Stazione: biglietti, treni in banchina, viaggio in carrozza, autonoleggio e albergo
    this.railway = new RailwayService(this);
    // Autodromo: prove libere, qualifiche e Gran Premi di F1 e MotoGP
    this.racing = new RaceService(this);
    // Distributori di benzina: benzinaio (pieno servito), riserva e tanica d'emergenza
    this.petrol = new FuelService(this);
    // Motorizzazione (esami di teoria e di guida), posti di blocco della polizia, soccorso stradale
    this.dmv = new DmvService(this);
    this.checkpoint = new CheckpointService(this);
    this.tow = new TowService(this);
    // Navigatore GPS: meta scelta sulla mappa, frecce sull'asfalto, percorso sulla minimappa
    this.nav = new NavService(this);
    // Testimoni dei reati: la polizia arriva solo se qualcuno ti vede
    this.witness = new WitnessService(this);
    // Suggerimenti dei comandi solo quando servono (niente elenco fisso di tasti sullo schermo)
    this.hints = new HintService(this);
    this.redLightPrev = null;
    this.redLightCooldown = 0;
    this.tripView = 0;
    this.highDriveT = 0;
    this.cliffFall = null;
    this.pewSeat = null;
    this.pewCheckT = 0; // controllo dei posti contesi con gli amici in chiesa
    // Case già acquistate nei salvataggi: cartello VENDESI rimosso e nome aggiornato (non nella città di un amico)
    if (!this.guest) for (const door of this.world.houses) if (this.state.houses.includes(door.house.id)) this.markHouseOwned(door);

    this.rig = new CameraRig(this.camera, this.world.collidables);
    // Multiplayer: una casa per ogni amico nato in questa città (anche la tua, se sei ospite nella tua città natale)
    this.myHomeDoor = null;
    this.syncGuestHomes();
    // Ospite: il salvataggio resta ancorato al punto in cui eri prima di entrare nella stanza
    this.anchor = this.guest && save && save.player ? { ...save.player } : null;
    if (this.guest) {
      // Si riparte da dove eri nel tuo salvataggio (a casa tua o nel punto salvato), non tutti nello stesso posto
      const sp = this.guestStartPoint(save);
      this.player.setPosition(sp.x, sp.y + 0.25, sp.z, sp.f);
      this.rig.yaw = sp.camYaw ?? sp.f + Math.PI;
      this.rig.pitch = sp.camPitch ?? 0.16;
      this.rig.dist = this.rig.targetDist = 5.2;
    } else if (save && save.player) {
      this.player.setPosition(save.player.x, save.player.y - 0.05, save.player.z, save.player.facing || 0);
      this.rig.yaw = save.player.camYaw ?? 0;
      this.rig.pitch = save.player.camPitch ?? 0.22;
    } else {
      const sp = this.world.getSpawn();
      this.player.setPosition(sp.x, 0.2, sp.z, sp.yaw);
      this.rig.yaw = sp.yaw;
      this.rig.pitch = 0.12;
      this.rig.dist = this.rig.targetDist = 5.2;
    }

    // Appena arrivato in treno: si scende sulla banchina accanto al treno (da ospite no: il viaggio resta nel tuo salvataggio)
    const arrived = this.guest ? false : this.railway.placeArrival();

    this.hud = new HUD(this.world);
    this.hud.setCharacter(this.character, this.homeCity, this.family, this.city);
    this.hud.show();

    this.input = new Input();
    this.input.attach();
    // Smartphone e tablet: joystick, telecamera a trascinamento e pulsanti (scrivono negli stessi tasti di Input)
    this.touch = new TouchControls(this);
    this.autosaver = new AutoSaver(() => this.getSaveData(), AUTOSAVE_SECONDS, (ok) => this.hud.flashSave(ok));
    this.dialogs = new Dialogs(this);
    this.escMenu = new EscMenu(this);
    this.tabMenu = new TabMenu(this);
    this.convo = new Conversation(this);
    this.drunkFx = new DrunkEffect(renderer);
    this.police = new PoliceManager(this);
    this.workshop = null;
    this.buildShotFx();
    this.updateHeadlights(0); // crea subito i fari (niente ricompilazione degli shader durante il gioco)
    // Multiplayer: amici della stanza (avatar, mezzi, targhette, clacson), chat rapida e orologio dell'host
    this.hornOn = false;
    this.remotes = new RemotePlayers(this);
    // Passeggero sul mezzo di un amico (F accanto a un mezzo guidato da un amico)
    this.passenger = new PassengerService(this);
    // Grand Hotel: finestre della hall visibili dai due lati (la strada dalla hall, la hall dalla strada)
    this.portal = new HotelWindows(this);
    mpChat.attach(this);
    this.unsubMp = [
      multiplayer.on('clock', (h) => this.syncClock(h)),
      multiplayer.on('roster', () => this.syncGuestHomes()),
      multiplayer.on('status', () => { this.syncGuestHomes(); this.mpNoPause(); }),
    ];

    this.el = { ctp: $('click-to-play'), ctpTitle: $('ctp-title'), ctpSub: $('ctp-sub') };
    this.bindEvents();
    this.unsubSettings = onSettingsChange(() => this.applyAllSettings());
    this.applyAllSettings();
    this.dayCycle.update(this.hour, this.player.feet);
    this.rig.update(0.016, { dx: 0, dy: 0, wheel: 0 }, this.player.feet);
    this.player.animate(0);
    audio.playMusic(null);

    // Conto dell'ospedale rimasto in sospeso in un salvataggio (uscito senza pagare): diventa debito
    if (this.state.hospitalBill > 0) {
      const unpaid = this.state.hospitalBill;
      this.state.hospitalBill = 0;
      this.state.cash -= unpaid;
      setTimeout(() => { if (!this.disposed) this.toast(`Conto dell'ospedale non pagato: ${formatMoney(unpaid)} addebitati (saldo ${formatMoney(this.state.cash)}).`, 4200); }, 2500);
    }
    // Primo salvataggio: per una nuova vita sovrascrive quello vecchio.
    this.autosaver.saveNow();

    if (this.guest) {
      // Ospite: stessa ora dell'host (il giorno del calendario resta quello del tuo salvataggio)
      if (Number.isFinite(this.mp.clock)) this.syncClock(this.mp.clock);
      this.showClickToPlay(
        `Stanza ${multiplayer.code || ''}`.trim(),
        `Città di ${multiplayer.hostName() || 'Host'} · ${this.city.city} · Clicca per giocare`,
        false,
      );
      return;
    }
    this.showClickToPlay(
      arrived ? (this.abroad ? `Benvenuto a ${this.city.city}` : `Bentornato a ${this.city.city}`) : save ? 'Bentornato' : `${this.character.name}, 18 anni`,
      save
        ? `${this.city.city} · ${this.currentPlaceName()} · ${formatMoney(this.state.cash)}`
        : `${this.city.city}. Esci di casa con ${formatMoney(this.state.cash)} in tasca. Clicca per iniziare.`,
      false,
    );
  }

  hashSeed(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  /* =====================================================================
     Multiplayer (stanza amici): città condivisa, punto di comparsa, orologio, zona e aspetto
     ===================================================================== */
  /** Host: parametri per costruire la stessa città negli ospiti (stesso seme → stessi edifici e collisioni). */
  mpWorldInfo() {
    return { ...this.worldParams, cityName: this.city.city };
  }

  /** Host: gli amici che entrano compaiono accanto a te (da dentro un edificio, davanti alla porta). */
  mpSpawn() {
    const p = this.savePoint();
    return { x: p.x, y: p.y, z: p.z, f: p.facing };
  }

  /**
   * Ospite: dove ti trovavi nel tuo salvataggio. Se eri a casa tua (o il salvataggio è di un'altra città) riparti dalla
   * porta della tua casa in questa città; se eri in giro per la città riparti dal punto salvato (spinto fuori dai palazzi
   * diversi del mondo dell'host). Nato altrove e con il salvataggio in un'altra città: accanto all'host.
   */
  guestStartPoint(save) {
    const own = this.myHomeDoor;
    const p = save && save.player;
    const locId = save && save.state && save.state.location ? save.state.location.city : null;
    const here = (locId || this.homeCity.id) === this.city.id;
    if (here && p && Number.isFinite(p.x) && Number.isFinite(p.z)) {
      const hd = homeDoorFor(this.character.familyId);
      const atHome = locId == null || locId === this.homeCity.id ? Math.hypot(p.x - hd.x, p.z - hd.z) < 16 : false;
      if (!(own && atHome)) {
        const q = this.world.freeGroundPoint(p.x, p.z);
        if (q) {
          return {
            x: q.x, y: Number.isFinite(p.y) ? Math.max(0, p.y - 0.05) : 0, z: q.z, f: p.facing || 0,
            camYaw: p.camYaw ?? 0, camPitch: p.camPitch ?? 0.22,
          };
        }
      }
    }
    if (own) {
      const e = this.world.doorExitSpot(own);
      const yaw = own.nz > 0 ? 0 : Math.PI;
      return { x: e.x, y: 0, z: e.z, f: yaw, camYaw: yaw, camPitch: 0.12 };
    }
    return this.guestSpawnPoint(this.mp.spawn);
  }

  /**
   * Multiplayer: le case degli amici nati in questa città (una casella per ospite, assegnata dall'host). La tua (da
   * ospite nella tua città natale) si chiama «Casa» con l'icona di casa; quella dell'host, per gli ospiti, «Casa di …».
   * Le caselle libere restano porte chiuse senza icona; la minimappa si ridisegna solo se qualcosa cambia.
   */
  syncGuestHomes() {
    const w = this.world;
    if (this.disposed || !w || !w.setGuestHome) return;
    const want = new Map(); // casella → { owner, name, familyId, mine }
    if (multiplayer.inRoom) {
      if (this.guest && multiplayer.selfSlot != null && this.homeCity.id === this.city.id) {
        want.set(multiplayer.selfSlot, { owner: multiplayer.selfId, name: multiplayer.name, familyId: this.character.familyId, mine: true });
      }
      for (const [id, rec] of multiplayer.peers) {
        if (rec.slot == null || rec.hc !== this.city.id || want.has(rec.slot)) continue;
        want.set(rec.slot, { owner: id, name: rec.name, familyId: rec.fam || 'middle', mine: false });
      }
    }
    let changed = false;
    for (let s = 0; s < MP_HOME_SLOTS; s++) changed = w.setGuestHome(s, want.get(s) || null) || changed;
    if (this.guest) {
      const hd = w.doors.find((d) => d.type === 'home');
      const name = `Casa di ${multiplayer.hostName() || 'Host'}`;
      if (hd && (hd.name !== name || hd.icon !== 'mphome')) { hd.name = name; hd.icon = 'mphome'; changed = true; }
    }
    this.myHomeDoor = (w.guestHomes || []).find((d) => d && d.active && d.mine) || null;
    // Sei dentro la casa di un amico che ha lasciato la stanza: la porta resta, si esce normalmente
    if (changed && this.hud) this.hud.buildMapImage();
  }

  /** La casa in cui ti trovi (o la porta indicata) è tua: casa di famiglia, casa comprata o la tua casa da ospite. */
  isOwnHome(door = this.currentDoor) {
    if (!door) return false;
    if (door.type === 'mphome') return !!door.mine;
    if (this.guest) return false;
    if (door.type === 'home') return true;
    return door.type === 'house' && !!door.house && this.state.houses.includes(door.house.id);
  }

  /** Domenica o festa (giorno rosso): da ospite quella dell'host, così la chiesa è uguale per tutta la stanza. */
  festiveToday() {
    if (this.guest && multiplayer.clockFestive != null) return !!multiplayer.clockFestive;
    return !!dayInfo(this.today()).red;
  }

  /** Ospite: accanto all'host (dietro, davanti o di lato: dove non c'è un muro). */
  guestSpawnPoint(sp) {
    if (!sp) {
      const w = this.world.getSpawn();
      return { x: w.x, y: 0, z: w.z, f: w.yaw };
    }
    const f = Number.isFinite(sp.f) ? sp.f : 0;
    const y = Number.isFinite(sp.y) ? sp.y : 0;
    const from = new CANNON.Vec3(sp.x, y + 1.0, sp.z);
    const ray = new CANNON.RaycastResult();
    for (const a of [Math.PI, 0, Math.PI / 2, -Math.PI / 2]) {
      const x = sp.x + Math.sin(f + a) * 1.4;
      const z = sp.z + Math.cos(f + a) * 1.4;
      ray.reset();
      this.physics.raycastClosest(from, new CANNON.Vec3(x, y + 1.0, z), { collisionFilterMask: GROUPS.WORLD, skipBackfaces: true }, ray);
      if (!ray.hasHit) return { x, y, z, f };
    }
    return { x: sp.x, y, z: sp.z, f };
  }

  /**
   * Ospite: l'ora segue quella dell'host. Se l'host è avanti (fino a 12 ore) il tempo scorre in avanti, con il cambio
   * di giorno a mezzanotte; se è un po' indietro si riallinea solo l'ora (il calendario resta quello del tuo salvataggio).
   */
  syncClock(h) {
    if (!this.guest || this.disposed || !Number.isFinite(h)) return;
    h = ((h % 24) + 24) % 24;
    let d = h - this.hour;
    if (Math.abs(d) < 0.02) return;
    if (d < 0) d += 24;
    if (d <= 12) this.advanceTime((d * 60) / GAME_MINUTES_PER_SECOND);
    else if (!(this.hour < 0.5 && h > 23.5)) this.hour = h; // appena passata la mezzanotte: niente doppio cambio di giorno
  }

  /** Zona per il multiplayer: 'o' all'aperto, 'i:tipo@x,z' dentro un edificio, 'x' altrove (Paradiso, Inferno, viaggi). */
  mpArea() {
    if (this.paradise || this.inferno || (this.railway && this.railway.trip) || this.openUis.has('journey')) return 'x';
    if (this.interior) {
      const d = this.currentDoor;
      return d ? `i:${d.type}@${Math.round(d.x)},${Math.round(d.z)}` : 'x';
    }
    return 'o';
  }

  /** Aspetto del personaggio per gli amici: corpo, vestiti indossati e tuta da meccanico in turno. */
  mpLook() {
    const ch = this.character;
    return {
      c: {
        height: ch.height || (ch.sex === 'f' ? 1.66 : 1.78), sex: ch.sex, skin: ch.skin, hair: ch.hair,
        hairStyle: ch.hairStyle || null, beard: !!ch.beard,
      },
      o: { ...(this.state.outfit || {}) },
      u: this.player.uniform || null,
    };
  }

  /**
   * Ospite di una stanza multiplayer: quasi tutto funziona come in giocatore singolo (biglietteria e treni, albergo,
   * noleggio, negozi, banca, ristoranti, officina, ospedale, lavori, visita della casa dell'host e delle case in
   * vendita) con i TUOI soldi e il TUO salvataggio. Restano bloccate solo le cose che appartengono all'host:
   * 'garage' (i suoi veicoli custoditi) e 'buyhouse' (le case di un'altra città non esistono nel tuo mondo).
   * @param {'garage'|'buyhouse'} what
   * @returns {boolean} true se l'azione è bloccata (con avviso)
   */
  guestBlocked(what) {
    if (!this.guest) return false;
    const host = multiplayer.hostName() || 'Host';
    const texts = {
      garage: `Il garage è di ${host}: i tuoi veicoli restano nel garage della tua città.`,
      buyhouse: `Sei ospite nella città di ${host}: puoi visitare la casa, ma le case si comprano nella tua città.`,
    };
    if (!texts[what]) return false;
    this.toast(texts[what], 3600);
    audio.error();
    return true;
  }

  /** Giorno di calendario per orari condivisi (treni): da ospite quello dell'host, così si vedono gli stessi treni. */
  railDay() {
    if (!this.guest || !Number.isFinite(multiplayer.clockDay)) return this.day;
    // Messaggio dell'host ricevuto poco prima della mezzanotte: il giorno è già cambiato anche per lui
    const h0 = multiplayer.clockHour;
    return multiplayer.clockDay + (Number.isFinite(h0) && h0 > 18 && this.hour < 6 ? 1 : 0);
  }

  /**
   * Ospite che lascia la città dell'host (fine stanza, cambio di città dell'host, ritorno al menu): i noleggi di
   * questa città si restituiscono (danni addebitati) e un biglietto non usato da questa stazione si rimborsa per intero
   * (gli orari della città dell'host non valgono nel tuo mondo). Da chiamare prima di getSaveData().
   */
  leaveGuestWorld() {
    if (!this.guest || this.disposed || !this.railway) return;
    this.railway.leaveGuestWorld();
  }

  /**
   * Zaino/inventario (come il tasto TAB, chiamato direttamente dal pulsante 🎒 dei comandi touch): chiude il
   * telefono o l'inventario se sono aperti, altrimenti apre l'inventario. Funziona a piedi, alla guida e con una
   * stanza multiplayer attiva: la chat rapida aperta si chiude e un campo di testo rimasto attivo perde il fuoco.
   * @returns {boolean} true se l'inventario ora è aperto
   */
  toggleInventory() {
    if (this.disposed || this.paradise) return false;
    const typing = document.activeElement;
    if (isTypingTarget(typing) && !(this.dialogs && this.dialogs.isOpen)) typing.blur();
    if (mpChat.isOpen) mpChat.close();
    if (this.tabMenu.phoneOpen) { this.tabMenu.closePhone(); return false; }
    if (this.tabMenu.isOpen) { this.closeTabMenu(); return false; }
    if (this.blockingUis() > 0 || this.transitioning || this.drinking || this.convo.isOpen) return false;
    this.openTabMenu();
    return this.tabMenu.isOpen;
  }

  /** Chat rapida della stanza multiplayer (pulsante 💬 dei comandi touch): apre o chiude il campo di testo. */
  toggleChat() {
    if (this.disposed || !multiplayer.inRoom) return false;
    if (mpChat.isOpen) { mpChat.close(); return false; }
    if (this.blockingUis() > 0 || this.transitioning || this.convo.isOpen || this.paradise) return false;
    if (this.tabMenu.isOpen) this.closeTabMenu();
    return mpChat.open();
  }

  /** Pannello «Multiplayer · Stanza amici» dal menu di pausa. */
  openMultiplayer() {
    if (this.disposed || mpPanel.isOpen) return;
    this.openUi('mp');
    mpPanel.open({
      game: this,
      character: this.character,
      onClose: () => { if (!this.disposed) this.closeUi('mp'); },
    });
  }

  /** T a piedi, Y o Invio ovunque: apre la chat con gli amici della stanza. */
  chatKeyPressed(e) {
    if (!multiplayer.inRoom || e.repeat || mpChat.isOpen || isTypingTarget(e.target)) return false;
    const enter = e.code === 'Enter' || e.code === 'NumpadEnter';
    if (!enter && e.code !== 'KeyY' && !(e.code === 'KeyT' && !this.driving)) return false;
    if (this.blockingUis() > 0 || this.transitioning || this.convo.isOpen || this.tabMenu.isOpen || this.paradise) return false;
    e.preventDefault();
    return mpChat.open();
  }

  /** Clacson spento (anche per gli amici). */
  hornOff() {
    if (!this.hornOn) return;
    this.hornOn = false;
    audio.hornStop();
    multiplayer.sendHorn(false);
  }

  get money() {
    return this.state.cash;
  }

  /* =====================================================================
     Pointer Lock, menu e finestre
     ===================================================================== */
  bindEvents() {
    this._onLockChange = () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (this.locked) {
        // Una finestra si è aperta mentre il lock era in arrivo: si rilascia subito il mouse (non in gara: si guida col mouse)
        if (this.lockBlockingUis()) { document.exitPointerLock(); return; }
        this.el.ctp.classList.add('hidden');
        this.input.enabled = true;
      } else if (!this.disposed && !this.exiting && this.lockBlockingUis() === 0 && !this.transitioning) {
        // ESC durante il gioco: si apre la mappa a schermo intero (il gioco NON va in pausa).
        this.openMap();
      }
    };
    this._onLockError = () => {
      if (this.disposed || this.lockBlockingUis() || this.touch.active) return;
      this.showClickToPlay('Clicca per riprendere', '');
    };
    this._onCtpClick = () => this.requestLock();
    this._onCanvasClick = () => { if (!this.locked && this.lockBlockingUis() === 0) this.requestLock(); };
    this._onVisibility = () => { if (document.visibilityState === 'hidden') this.autosaver.saveNow(); };
    this._onPageHide = () => this.autosaver.saveNow();
    this._onKey = (e) => {
      if (this.disposed) return;
      if (this.paradise) {
        if (e.code === 'Escape') { e.preventDefault(); if (this.paradise.mode === 'memory') this.paradise.backToHub(); }
        return;
      }
      // Chat con gli amici della stanza multiplayer: T a piedi, Y o Invio ovunque
      if (this.chatKeyPressed(e)) return;
      // Con i menu aperti il mouse è libero: TAB/ESC chiudono il menu TAB, ESC chiude la mappa.
      // TAB è gestito solo qui (non dal loop), così aprire e chiudere non si sovrappongono nello stesso tasto.
      if (this.tabMenu.isOpen && (e.code === 'Tab' || e.code === 'Escape')) {
        e.preventDefault();
        if (!e.repeat) this.closeTabMenu();
      } else if (this.escMenu.isOpen && e.code === 'Escape' && !this.dialogs.isOpen && !document.querySelector('#modal:not(.hidden)')) {
        e.preventDefault();
        this.resume();
      } else if (e.code === 'Tab') {
        e.preventDefault();
        if (!e.repeat && this.blockingUis() === 0 && !this.transitioning && !this.drinking && !this.convo.isOpen) this.openTabMenu();
      } else if (e.code === 'Escape' && this.tabMenu.phoneOpen && !this.locked && this.blockingUis() === 0) {
        // ESC con il telefono in mano (mouse libero): si ripone il telefono
        e.preventDefault();
        this.tabMenu.closePhone();
      }
    };

    document.addEventListener('pointerlockchange', this._onLockChange);
    document.addEventListener('pointerlockerror', this._onLockError);
    this.el.ctp.addEventListener('click', this._onCtpClick);
    this.canvas.addEventListener('click', this._onCanvasClick);
    document.addEventListener('visibilitychange', this._onVisibility);
    window.addEventListener('pagehide', this._onPageHide);
    window.addEventListener('beforeunload', this._onPageHide);
    window.addEventListener('keydown', this._onKey);
  }

  unbindEvents() {
    document.removeEventListener('pointerlockchange', this._onLockChange);
    document.removeEventListener('pointerlockerror', this._onLockError);
    this.el.ctp.removeEventListener('click', this._onCtpClick);
    this.canvas.removeEventListener('click', this._onCanvasClick);
    document.removeEventListener('visibilitychange', this._onVisibility);
    window.removeEventListener('pagehide', this._onPageHide);
    window.removeEventListener('beforeunload', this._onPageHide);
    window.removeEventListener('keydown', this._onKey);
  }

  showClickToPlay(title, sub, soft = true) {
    this.el.ctpTitle.textContent = title;
    this.el.ctpSub.textContent = sub || '';
    // "soft": semplice avviso in alto (la tastiera funziona già, il clic serve solo a ricatturare il mouse)
    this.el.ctp.classList.toggle('soft', soft);
    this.el.ctp.classList.remove('hidden');
  }

  /** Finestre che bloccano i comandi (dialoghi, mappa, Paradiso…). Inventario e telefono NON bloccano il movimento. */
  blockingUis() {
    let n = 0;
    for (const k of this.openUis) if (!NON_BLOCKING_UI.has(k)) n++;
    return n;
  }

  /** Finestre aperte che hanno bisogno del cursore libero (la gara no: si guida e si guarda col mouse). */
  lockBlockingUis() {
    let n = 0;
    for (const k of this.openUis) if (!KEEP_LOCK_UI.has(k)) n++;
    return n;
  }

  requestLock() {
    if (this.disposed || this.locked || this.lockBlockingUis()) return;
    // Comandi touch: niente Pointer Lock (la telecamera si gira trascinando), basta chiudere l'avviso
    if (this.touch.active) {
      this.el.ctp.classList.add('hidden');
      if (this.blockingUis() === 0) this.input.enabled = true;
      return;
    }
    try {
      const r = this.canvas.requestPointerLock();
      if (r && typeof r.catch === 'function') r.catch(() => this._onLockError());
    } catch (e) {
      this._onLockError();
    }
  }

  /** Una finestra/menu ha bisogno del cursore: si rilascia il Pointer Lock (il mondo continua a vivere). */
  openUi(kind) {
    this.openUis.add(kind);
    // Gare, premiazioni, lezioni, scene e viaggi hanno la propria grafica: l'HUD del gioco si nasconde
    if (HUD_HIDDEN_UI.has(kind)) $('hud').style.visibility = 'hidden';
    if (!KEEP_LOCK_UI.has(kind)) this.el.ctp.classList.add('hidden');
    if (!NON_BLOCKING_UI.has(kind)) {
      this.input.enabled = false;
      this.input.reset();
      this.hud.hidePrompt();
      audio.chainsaw(false);
    }
    if (document.pointerLockElement && !KEEP_LOCK_UI.has(kind)) document.exitPointerLock();
  }

  /**
   * Chiude una finestra. La tastiera torna attiva SUBITO (anche senza Pointer Lock: nessun blocco dopo un acquisto);
   * il Pointer Lock viene richiesto dentro il gesto dell'utente e, se il browser lo rifiuta, basta un clic per la visuale.
   */
  closeUi(kind) {
    this.openUis.delete(kind);
    if (HUD_HIDDEN_UI.has(kind) && ![...this.openUis].some((k) => HUD_HIDDEN_UI.has(k))) $('hud').style.visibility = '';
    if (this.blockingUis() === 0) this.input.enabled = true;
    if (this.lockBlockingUis() === 0 && !this.locked && !this.disposed && !this.touch.active) {
      this.showClickToPlay('Clicca per riprendere', '');
      this.requestLock();
    }
  }

  setPaused(p) {
    // In multigiocatore il mondo è condiviso con gli amici: niente pausa (la vista PAUSA dell'ESC resta un menu)
    this.paused = !!p && !multiplayer.inRoom;
  }

  /** Stanza creata o raggiunta con il gioco in pausa: il tempo riparte subito. */
  mpNoPause() {
    if (!multiplayer.inRoom) return;
    if (this.paused) this.paused = false;
    if (this.escMenu && this.escMenu.isOpen) this.escMenu.render();
  }

  openMap() {
    if (this.disposed || this.escMenu.isOpen || this.paradise) return;
    if (this.tabMenu.isOpen) { this.tabMenu.close(); this.openUis.delete('tab'); }
    this.openUi('esc');
    this.escMenu.open('map');
    audio.click();
  }

  resume() {
    if (this.disposed) return;
    this.escMenu.close();
    this.setPaused(false);
    this.closeUi('esc');
  }

  openTabMenu() {
    if (this.tabMenu.isOpen || this.paradise) return;
    this.openUi('tab');
    this.tabMenu.open();
  }

  closeTabMenu() {
    if (!this.tabMenu.isOpen) return;
    this.tabMenu.close();
    this.player.updateHeld(this.state.equipped);
    this.closeUi('tab');
  }

  manualSave() {
    const ok = this.autosaver.saveNow();
    toast(ok ? 'Partita salvata' : 'Impossibile salvare (spazio di archiviazione non disponibile)');
    if (ok) audio.confirm();
  }

  exitToMenu() {
    if (this.exiting) return;
    this.exiting = true;
    this.leaveGuestWorld();
    this.autosaver.saveNow();
    this.onExitToMenu();
  }

  /** Notifica sul telefono (in alto a destra) con suono: app e testo. */
  notify(app, text, icon = '📱') {
    let box = document.getElementById('phone-notifs');
    if (!box) {
      box = document.createElement('div');
      box.id = 'phone-notifs';
      document.body.appendChild(box);
    }
    const el = document.createElement('div');
    el.className = 'phone-notif';
    el.innerHTML = `<div class="pn-icon">${icon}</div><div><b></b><span></span></div>`;
    el.querySelector('b').textContent = app;
    el.querySelector('span').textContent = text;
    box.appendChild(el);
    while (box.children.length > 3) box.firstChild.remove();
    audio.phoneNotify();
    setTimeout(() => el.classList.add('out'), 6000);
    setTimeout(() => el.remove(), 6500);
  }

  toast(text, ms = 2600) {
    toast(text, ms);
  }

  /* =====================================================================
     Impostazioni (sincronizzate con menu principale e pausa)
     ===================================================================== */
  applyAllSettings() {
    const s = this.settings = loadSettings();
    this.rig.sensitivity = 0.0024 * s.sensitivity;
    this.rig.invertY = s.invertY;
    this.camera.fov = s.fov;
    this.camera.updateProjectionMatrix();
    this.dayCycle.setShadows(s.shadows !== 'off', s.shadows === 'low' ? 1024 : 2048);
    const pr = pixelRatioFor(s.quality);
    if (Math.abs(this.renderer.getPixelRatio() - pr) > 0.01) {
      this.renderer.setPixelRatio(pr);
      this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    }
    this.hud.setMinimapVisible(s.showMinimap);
  }

  /* =====================================================================
     Salvataggio
     ===================================================================== */
  /** Punto in cui ti trovi, «sicuro» per salvare: fuori dagli edifici, giù dal veicolo, nel paddock durante le gare. */
  savePoint() {
    let p = this.player.body.position;
    let facing = this.player.facing;
    if (this.racing && this.racing.session && this.world.circuit) {
      // Durante prove o gare il salvataggio rimette il giocatore nel paddock (il mezzo da gara non si salva)
      const sp = this.world.circuit.paddockSpawn;
      p = { x: sp.x, y: 0.65, z: sp.z };
      facing = sp.facing;
    } else if (this.interior && this.currentDoor) {
      const spot = this.world.doorExitSpot(this.currentDoor);
      p = { x: spot.x, y: SIDEWALK_H + 0.45, z: spot.z };
      facing = spot.facing;
    } else if (this.driving) {
      const ex = this.safeExitPoint(this.driving);
      p = { x: ex.x, y: 0.65, z: ex.z };
    } else if (this.passenger && this.passenger.active) {
      // Passeggero di un amico: si riparte a piedi nel punto in cui eri (il mezzo è suo)
      const v = this.passenger.vehicle;
      const ex = v ? this.passenger.exitPoint(v, this.passenger.ride.s) : this.player.feet;
      p = { x: ex.x, y: 0.65, z: ex.z };
    }
    return { x: +p.x.toFixed(2), y: +(p.y - 0.45).toFixed(2), z: +p.z.toFixed(2), facing: +(facing || 0).toFixed(3) };
  }

  getSaveData() {
    if (this.disposed) return null;
    // Ospite di una stanza: la posizione salvata resta quella di prima (nella tua città)
    const p = this.anchor ? null : this.savePoint();
    this.state.vehicles = this.vehicles.serializeOwned();
    return {
      character: this.character,
      money: Math.round(this.state.cash),
      age: this.age,
      time: { day: this.day, hour: this.hour, daysSinceBirthday: this.daysSinceBirthday },
      playTime: Math.round(this.playTime),
      state: this.state.serialize(),
      player: this.anchor ? { ...this.anchor } : {
        x: p.x, y: p.y, z: p.z, facing: p.facing,
        camYaw: +this.rig.yaw.toFixed(3), camPitch: +this.rig.pitch.toFixed(3),
      },
    };
  }

  /* =====================================================================
     Loop
     ===================================================================== */
  update(dt) {
    this.touch.update();
    if (this.disposed) return;
    // Amici della stanza multiplayer: il tuo stato parte a 15 Hz, avatar e mezzi interpolati prima del passo della fisica
    // (le finestre del Grand Hotel decidono prima quale zona si vede attraverso il vetro)
    this.portal.update();
    this.remotes.update(dt);
    if (this.paradise) {
      this.paradise.update(dt);
      return;
    }
    const running = !this.paused;
    if (!running && this.hornOn) this.hornOff(); // in pausa il clacson si spegne (anche per gli amici)
    // Tastiera attiva se nessuna finestra "bloccante" è aperta (inventario e telefono lasciano camminare e guidare);
    // la visuale col mouse richiede invece il Pointer Lock.
    const control = this.blockingUis() === 0;
    const look = control && (this.locked || this.touch.active);

    if (running) {
      this.playTime += dt;
      this.advanceTime(dt);
      this.updateTimers(dt);
      if (this.driving) this.updateDriving(dt, control);
      else if (this.passenger.active) {
        // Passeggero: niente movimento a piedi, si segue il mezzo dell'amico
        this.passenger.update(dt);
        this.vehicles.update(dt, null, null);
      } else {
        this.updateOnFoot(dt, control);
        // Anche a piedi i veicoli vanno aggiornati: si fermano e diventano statici (non scivolano se li urti)
        this.vehicles.update(dt, null, null);
      }
      if (!this.interior) {
        // Le auto del traffico rallentano e si fermano anche davanti agli amici e ai loro mezzi
        // e dietro il carro attrezzi e la volante del posto di blocco
        const mpObs = this.remotes.obstacles();
        const svcObs = this.tow.truck || this.checkpoint.cp ? [...this.tow.obstacles(), ...this.checkpoint.obstacles()] : null;
        this.traffic.update(dt, {
          pos: this.mapPosition(), night: this.lastNight || 0, police: mpObs.length || svcObs ? [...this.police.cars, ...mpObs, ...(svcObs || [])] : this.police.cars,
          vehicle: this.driving, onFoot: this.driving ? null : this.player.feet,
        });
      }
      this.updateKnockdown(dt);
      this.checkPewSeat(dt);
      this.updateHigh(dt);
      this.procession.update(dt);
      this.taxi.update(dt);
      this.petrol.update(dt);
      this.dmv.update(dt);
      this.checkpoint.update(dt);
      this.tow.update(dt);
      this.checkRedLight(dt);
      this.hospital.update(dt);
      // Gare dell'Autodromo (IA cinematica, fuori pista, limitatore) e treni prima del passo della fisica
      if (this.racing.session) this.racing.update(dt);
      this.railway.update(dt);
      this.physics.step(1 / 60, dt, 5);
      if (!this.driving && this.player.bodyInWorld && this.player.body.position.y < -20) {
        const sp = this.world.getSpawn();
        this.player.setPosition(sp.x, 0.2, sp.z, 0);
      }
      this.autosaver.update(dt);
      this.updateDrunk(dt);
      this.updateHappiness(dt);
      this.updateLevelUps();
      // Aura a zero: 30 secondi tra le fiamme dell'Inferno, poi il salvataggio (Santo del livello o Gesù)
      if (this.inferno) this.inferno.update(dt);
      else if (this.state.aura <= 0.001 && this.canStartInferno()) this.startInferno();
      this.checkHealth();
    }
    if (control && running) {
      // C = scheda del personaggio (alla guida C è la freccia destra: lo consuma updateVehicleExtras prima)
      if (!this.driving && this.input.consumePressed('KeyC')) this.hud.toggleCard();
      this.input.consumePressed('Tab'); // TAB è gestito dal listener della tastiera
      if (this.convo.isOpen) {
        this.hud.hidePrompt();
        this.convo.update(dt, this.input);
      } else if (this.tabMenu.isOpen) {
        this.hud.hidePrompt(); // con l'inventario aperto si cammina, ma E/F non interagiscono
      } else {
        this.updateInteraction();
      }
      if (look) this.updateEquipment(dt);
    } else {
      if (this.convo.isOpen && !this.paused) this.convo.close();
      this.hud.hidePrompt();
      audio.chainsaw(false);
    }
    // Recupero: se il mouse non è catturato e nessun menu è aperto, l'invito a cliccare deve essere sempre visibile.
    if (!this.locked && !this.touch.active && this.lockBlockingUis() === 0 && !this.transitioning && this.el.ctp.classList.contains('hidden')) {
      this.showClickToPlay('Clicca per riprendere', '');
    }
    const mouse = look ? this.input.consumeMouse() : { dx: 0, dy: 0, wheel: 0 };
    if (!look) this.input.consumeMouse();
    this.input.endFrame();

    this.elapsed += dt;
    this.world.update(this.elapsed, this.interior ? null : this.player.feet);
    if (this.interior) this.interior.update(dt);
    if (this.restaurant && running) this.restaurant.update(dt);
    if (!this.interior && running) this.npcs.update(dt, this.player.feet);
    if (this.workshop && running) this.workshop.update(dt);
    if (this.sportsCenter) this.sportsCenter.update(running ? dt : 0);
    if (this.arts) this.arts.update(running ? dt : 0);
    if (this.musicQuiz) this.musicQuiz.update(running ? dt : 0);
    if (this.hotelSvc) this.hotelSvc.update(running ? dt : 0);
    if (this.showroom) this.showroom.update(running ? dt : 0);
    this.blessing.update(running ? dt : 0);
    if (running) this.police.update(dt);
    // Carro attrezzi prima dei veicoli: il mezzo caricato prende la posa del pianale
    this.tow.sync(running ? dt : 0);
    this.vehicles.sync(dt);
    this.railway.sync();
    if (this.racing.session) this.racing.sync(dt);
    this.police.sync(dt);
    if (!this.interior) this.traffic.sync(dt);
    this.taxi.sync(dt);
    if (running && !this.interior) {
      const mpCars = this.remotes.vehicleList();
      this.vehicles.updateSmoke(dt, this.mapPosition(), mpCars.length ? [...this.police.cars, ...mpCars] : this.police.cars);
    }
    this.updateShotFx(dt);
    if (this.driving) this.placeRider(dt);
    // Passeggero di un amico: seduto al suo posto sul mezzo appena posato
    if (this.passenger.active) this.passenger.place();
    // In taxi: il giocatore è nascosto sul sedile posteriore e la sua posizione segue l'auto
    if (this.taxi.car && (this.taxi.riding || this.taxi.state === 'boarded')) {
      const tp = this.taxi.car.body.position;
      this.player.setPose('hidden', new THREE.Vector3(tp.x, 0, tp.z), this.taxi.h);
    }
    this.player.animate(running ? dt : 0);
    if (this.arts) this.arts.afterAnimate();
    this.nav.update(running ? dt : 0);
    if (running) this.witness.update(dt);
    this.hints.update(running ? dt : 0);
    this.escMenu.update(dt);

    // Camera (terza o prima persona; in auto la prima persona mostra l'abitacolo)
    let focus = this.player.feet;
    const carFP = !!(this.driving && this.driving.cockpit && !this.driving.spec.ride);
    const inTaxi = !!(this.taxi.car && (this.taxi.riding || this.taxi.state === 'boarded'));
    // Seduti al PC dell'aula del quiz: prima persona sugli occhi del personaggio (rotellina disattivata)
    const pcSeat = !!(this.musicQuiz && this.musicQuiz.fpActive);
    this.rig.allowFirstPerson = (!this.driving && this.player.pose === 'auto') || carFP || inTaxi || pcSeat;
    let eyeOverride = null;
    if (pcSeat) {
      this.rig.firstPerson = true;
      mouse.wheel = 0;
      focus = this.musicQuiz.eyeWorld();
      eyeOverride = 0;
    } else if (inTaxi) {
      // Sedile posteriore del taxi: sempre in prima persona, l'abitacolo (cruscotto e sedili) è visibile
      this.rig.firstPerson = true;
      focus = this.taxi.eyeWorld().clone();
      eyeOverride = 0;
      this.taxi.car.updateCockpit(true);
    } else if (this.driving) {
      const vp = this.driving.position;
      focus = new THREE.Vector3(vp.x, vp.y, vp.z);
      if (carFP && this.rig.fpBlend > 0.02) {
        // Occhi del conducente sul sedile regolato per lui (abitacolo sospeso: segue beccheggio e rollio)
        const v = this.driving;
        const fit = v.fitDriver(this.player.mesh);
        v.mesh.updateMatrixWorld(true);
        focus = v.cabin.localToWorld((fit ? fit.eye : v.cockpit.eye).clone());
        eyeOverride = 0;
      }
      this.driving.speedUnit = this.settings.speedUnit;
      this.driving.updateCockpit(carFP && this.rig.fpBlend > 0.3);
      this.mouseIdle = mouse.dx || mouse.dy ? 0 : this.mouseIdle + dt;
      if (this.mouseIdle > 1.2 && Math.abs(this.driving.speed) > 2) {
        const behind = this.driving.heading + (this.driving.speed < 0 ? 0 : Math.PI);
        let d = (behind - this.rig.yaw) % (Math.PI * 2);
        if (d > Math.PI) d -= Math.PI * 2;
        if (d < -Math.PI) d += Math.PI * 2;
        this.rig.yaw += d * Math.min(1, dt * 2.5);
      }
    } else if (this.passenger.active && this.passenger.vehicle) {
      // Passeggero: la camera segue il mezzo dell'amico e, senza muovere il mouse, si rimette dietro
      const pv = this.passenger.vehicle;
      focus = pv.mesh.position.clone();
      this.mouseIdle = mouse.dx || mouse.dy ? 0 : this.mouseIdle + dt;
      if (this.mouseIdle > 1.2 && Math.abs(pv.speed) > 2) {
        let d = (pv.heading + (pv.speed < 0 ? 0 : Math.PI) - this.rig.yaw) % (Math.PI * 2);
        if (d > Math.PI) d -= Math.PI * 2;
        if (d < -Math.PI) d += Math.PI * 2;
        this.rig.yaw += d * Math.min(1, dt * 2.5);
      }
    }
    const eye = eyeOverride ?? 1.7 * this.player.mesh.userData.scale;
    this.rig.aim = !!this.player.aiming;
    this.rig.update(dt, mouse, focus, eye);
    // Gare, premiazioni e lezioni guidano la camera (inquadrature cinematografiche)
    if (this.cameraOverride) this.cameraOverride(dt, this.camera);
    // Zoom della mira; un'inquadratura cinematografica può stringere il campo visivo (teleobiettivo: cameraOverride.fov)
    const fov = ((this.cameraOverride && this.cameraOverride.fov) || this.settings.fov) * (1 - 0.3 * (this.rig.aimBlend || 0));
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    // Da ubriachi la visuale ondeggia (rollio e beccheggio)
    const dk = this.drunkView;
    if (dk > 0.01) {
      this.camera.rotateZ(Math.sin(this.elapsed * 0.9) * 0.06 * dk);
      this.camera.rotateX(Math.sin(this.elapsed * 0.7 + 1) * 0.025 * dk);
    }
    const fp = this.rig.fpBlend > 0.5;
    // Prima persona: testa e collo nascosti (al volante si vedono braccia, mani e gambe)
    this.player.mesh.userData.head.visible = !fp;
    if (this.player.mesh.userData.neck) this.player.mesh.userData.neck.visible = !fp;
    if (fp && this.player.pose === 'auto') this.player.facing = this.rig.yaw + Math.PI;
    const light = this.dayCycle.update(this.hour, focus);
    this.lastNight = light.night;
    this.renderer.toneMappingExposure += (this.dayCycle.exposure - this.renderer.toneMappingExposure) * Math.min(1, dt * 2);
    this.updateHeadlights(light.night);
    for (const c of this.police.cars) c.setLights(light.night > 0.3 ? 1 : 0, c.speed < 1);
    this.world.updateTraffic(this.elapsed, light.night);
    this.updateAmbience(dt);

    const mapPos = this.mapPosition();
    const today = this.today();
    this.hud.update(dt, {
      money: this.state.cash, age: this.age, day: this.day, hour: this.hour,
      date: formatDate(today), redDay: dayInfo(today).red,
      district: this.currentPlaceName(), x: mapPos.x, z: mapPos.z,
      facing: this.driving ? this.driving.heading : this.player.facing, camYaw: this.rig.yaw,
      health: this.state.health, maxHealth: this.state.maxHealth, stamina: this.state.stamina, maxStamina: this.state.maxStamina,
      exhausted: this.state.exhausted, aura: this.state.aura, auraLevel: this.state.auraLevel,
      drunk: this.state.drunk, vehicle: this.driving,
      stars: this.police.stars, starsBlink: this.police.blinking, police: this.interior ? [] : this.police.dots(),
      friends: this.tow.truck ? [...this.remotes.friendDots(), ...this.tow.dots()] : this.remotes.friendDots(),
      nav: this.nav.hudInfo(),
      crosshair: !!this.player.aiming && ((this.rig.aimBlend || 0) > 0.5 || this.rig.fpBlend > 0.5),
      crossSpread: this.crossSpread(dt), crossHit: this.hitMarkT > 0,
      vehicleHealth: this.driving ? this.driving.health : null,
      happiness: this.state.happiness, happyIcon: this.state.happinessIcon(), speedUnit: this.settings.speedUnit,
      balance: this.driving && this.driving.motorTwoWheel
        ? { wheelie: this.driving.wheelie, stoppie: this.driving.stoppie, wLimit: this.driving.kind === 'moto' ? 1.12 : 0.98, sLimit: 0.82 }
        : null,
      highBeam: !!(this.driving && this.highBeam),
      blink: this.driving && this.driving.indicator ? {
        mode: this.driving.indicator,
        l: this.driving.blinkLit && (this.driving.indicator === -1 || this.driving.indicator === 2),
        r: this.driving.blinkLit && (this.driving.indicator === 1 || this.driving.indicator === 2),
      } : null,
    });
  }

  /* =====================================================================
     Caduta dalla moto/motorino (impennata o stoppie esagerati)
     ===================================================================== */
  /** Con il casco in testa i danni da caduta in sella si dimezzano. */
  helmetFactor() {
    return this.player.helmetId ? 0.5 : 1;
  }

  bikeCrash(v) {
    const helm = this.helmetFactor(); // prima di scendere (scendendo il casco si toglie)
    const kind = v.crash;
    v.crash = null;
    const speed = Math.abs(v.speed);
    const h = v.heading;
    v.wheelie = v.stoppie = v.wheelieVel = v.stoppieVel = 0;
    this.exitVehicle();
    v.speed = 0;
    v.body.velocity.set(0, 0, 0);
    v.fallen = true;
    v.applyDamage(6 + speed * 0.6);
    // Il pilota vola all'indietro (impennata) o in avanti (stoppie) e resta a terra qualche istante
    const dir = kind === 'stoppie' ? 1 : -1;
    const dist = 1.6 + Math.min(4, speed * 0.25);
    const p = v.body.position;
    let x = p.x + Math.sin(h) * dist * dir, z = p.z + Math.cos(h) * dist * dir;
    const ex = this.safeExitPoint(v);
    if (!Number.isFinite(x) || Math.hypot(x - ex.x, z - ex.z) > 8) { x = ex.x; z = ex.z; }
    const dmg = Math.round((10 + speed * 1.1) * helm);
    this.state.damage(dmg);
    this.state.changeHappiness(-6, kind === 'stoppie' ? 'Caduta in stoppie' : 'Ti sei schienato in impennata');
    audio.crash(1.2);
    audio.hurt();
    this.player.setPhysicsEnabled(false);
    this.player.setPose('lie', new THREE.Vector3(x, (this.interior ? 0 : 0.02) + 0.12, z), h + (dir > 0 ? 0 : Math.PI));
    this.knockdown = { t: 0, dur: 1.9, x, z, facing: h };
    this.toast(kind === 'stoppie'
      ? `Stoppie esagerato: sei volato oltre il manubrio! −${dmg} salute. Rialza ${v.name} con F.`
      : `Ti sei schienato in impennata! −${dmg} salute. Rialza ${v.name} con F.`, 3600);
  }

  updateKnockdown(dt) {
    const k = this.knockdown;
    if (!k) return;
    k.t += dt;
    if (k.t < k.dur) return;
    this.knockdown = null;
    this.player.setPose('auto');
    this.player.setPhysicsEnabled(true);
    this.player.setPosition(k.x, this.interior ? 0 : 0.25, k.z, k.facing);
    this.player.updateHeld(this.state.equipped);
  }

  /** Clacson, abbaglianti e radio del veicolo guidato. */
  updateVehicleExtras(dt, control) {
    const v = this.driving;
    // Campanello per bici e monopattini, trombetta per motorini e quad, clacson per moto e auto
    const hornKind = v.kind === 'bike' || v.kind === 'kick' ? 'bike' : v.kind === 'quad' ? 'scooter' : v.spec.ride ? v.kind : 'car';
    // Clacson [H]: tocco = colpo breve, tenuto = suono prolungato. I passanti vicini sobbalzano.
    if (control && this.input.down('KeyH')) {
      if (!this.hornOn) {
        this.hornOn = true;
        audio.hornStart(hornKind);
        const p = v.body.position;
        this.npcs.startle(p.x, p.z, hornKind === 'bike' ? 12 : 24);
        this.traffic.reactHorn(p.x, p.z);
        multiplayer.sendHorn(true, hornKind); // gli amici vicini lo sentono
      }
    } else if (this.hornOn) this.hornOff();
    // Abbaglianti [T]
    if (control && this.input.consumePressed('KeyT')) {
      this.highBeam = !this.highBeam;
      audio.click();
      this.toast(this.highBeam ? '💡 Abbaglianti accesi' : '💡 Abbaglianti spenti', 1200);
    }
    if (this.highBeam) {
      this.beamCheckT -= dt;
      if (this.beamCheckT <= 0) {
        this.beamCheckT = 0.5;
        const p = v.body.position;
        this.npcs.dazzle(p.x, p.z, v.heading, (this.lastNight || 0) > 0.3 ? 50 : 22);
        this.traffic.reactHighBeam(p.x, p.z, v.heading);
      }
    }
    // Frecce: Z sinistra, C destra, X quattro frecce (bici e monopattini: braccio teso, niente quattro frecce).
    // In gara il tasto C cambia l'inquadratura (racing.js): niente frecce sui mezzi da gara.
    if (control && v.owner !== 'race') {
      const muscle = v.kind === 'bike' || v.kind === 'kick';
      let mode = null;
      if (this.input.consumePressed('KeyZ')) mode = v.indicator === -1 ? 0 : -1;
      else if (this.input.consumePressed('KeyC')) mode = v.indicator === 1 ? 0 : 1;
      else if (this.input.consumePressed('KeyX')) {
        if (muscle) this.toast('Bici e monopattini non hanno le quattro frecce: segnala la svolta con il braccio (Z / C).', 2400);
        else mode = v.indicator === 2 ? 0 : 2;
      }
      if (mode !== null) {
        v.setIndicator(mode);
        this.blinkTurn = mode === -1 || mode === 1 ? { dir: mode, h: v.heading, turned: 0 } : null;
        audio.click();
      }
    }
    // Freccia che si spegne da sola dopo la svolta (sterzo tornato dritto dopo almeno ~35°)
    const bt = this.blinkTurn;
    if (bt && v.indicator === bt.dir) {
      let dh = v.heading - bt.h;
      dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      bt.h = v.heading;
      bt.turned += dh * bt.dir;
      if (bt.turned > 0.6 && Math.abs(v.steer || 0) < 0.15) { v.setIndicator(0); this.blinkTurn = null; }
    } else if (bt) this.blinkTurn = null;
    // Ticchettio del relè (solo motori: le bici non hanno frecce elettriche)
    if (v.blinkFlips !== this.blinkFlipSeen) {
      this.blinkFlipSeen = v.blinkFlips;
      if (v.indicator && !(v.kind === 'bike' || v.kind === 'kick')) audio.indicatorTick(!!v.blinkLit);
    }
    // Radio [R] (solo in auto): spenta → 4 stazioni → spenta
    if (control && !v.spec.ride && this.input.consumePressed('KeyR')) {
      this.radioIdx = this.radioIdx + 1 >= RADIO_STATIONS.length ? -1 : this.radioIdx + 1;
      this.applyRadio(v, true);
    }
  }

  applyRadio(v, announce = false) {
    if (this.radioIdx < 0 || !v || v.spec.ride) {
      audio.radioStop();
      if (v) v.setRadioText('RADIO OFF');
      if (announce) this.toast('📻 Radio spenta', 1200);
      return;
    }
    const st = RADIO_STATIONS[this.radioIdx];
    audio.radioStart(this.radioIdx);
    v.setRadioText(st.name.split(' · ')[0].toUpperCase());
    if (announce) this.toast(`📻 ${st.name}`, 1600);
  }

  /**
   * Felicità nel tempo: tende piano verso il 50% (le emozioni si attenuano), cala se stai male
   * e un pasto al giorno fa piacere. Sotto il 20% compare un avviso (una volta al giorno).
   */
  updateHappiness(dt) {
    const st = this.state;
    const gameHours = (dt * GAME_MINUTES_PER_SECOND) / 60;
    st.happiness += (50 - st.happiness) * Math.min(1, 0.04 * gameHours);
    if (st.health < st.maxHealth * 0.3) st.changeHappiness(-1.5 * gameHours);
    if (st.drunk > 30) st.changeHappiness(-0.8 * gameHours);
    if (st.happiness < 20 && this.sadWarnDay !== this.day) {
      this.sadWarnDay = this.day;
      this.toast(`${st.happinessIcon()} Ti senti giù di morale. Un buon pasto, una Messa, un'opera di bene o una notte di sonno ti tireranno su.`, 4200);
    }
  }

  /** Data del calendario corrispondente al giorno di gioco corrente. */
  today() {
    if (this._todayDay !== this.day) {
      this._todayDay = this.day;
      this._today = gameDate(this.character, this.day);
    }
    return this._today;
  }

  updateOnFoot(dt, control) {
    const st = this.state;
    const blocked = !control || !!this.action || !!this.drinking || this.convo.isOpen || this.player.pose !== 'auto' || !!this.player.workState;
    const canRun = !st.exhausted && st.stamina > 1 && st.drunk < 35 && !this.player.aiming;
    const noInput = { down: () => false, consumePressed: () => false };
    const wasGrounded = this.player.grounded;
    // Da ubriachi si cammina storti: la direzione oscilla
    const sway = st.drunk > 8 ? Math.sin(this.elapsed * 1.3) * Math.min(0.55, st.drunk / 80) : 0;
    const running = this.player.update(dt, blocked ? noInput : this.input, this.rig.yaw + sway, blocked ? false : canRun);
    if (wasGrounded && !this.player.grounded && this.player.body.velocity.y > 2) audio.jump();
    if (running) {
      const drain = 16 * (1.25 - this.character.stats.resistenza / 200);
      st.stamina = Math.max(0, st.stamina - drain * dt);
      if (st.stamina <= 0) st.exhausted = true;
    } else {
      st.restoreStamina((this.player.speed > 0.3 ? 9 : 18) * dt);
      if (st.exhausted && st.stamina >= 30) st.exhausted = false;
    }
    // Passi sincronizzati con la camminata (due appoggi per ciclo)
    if (this.player.grounded && this.player.speed > 0.6 && this.player.pose === 'auto') {
      const ph = this.player.animator.phase;
      const step = Math.floor(ph / Math.PI);
      if (step !== this.stepPhase) {
        this.stepPhase = step;
        audio.footstep(this.surfaceUnderfoot(), running);
      }
    }
  }

  surfaceUnderfoot() {
    if (this.interior && this.currentDoor) return SURFACE_BY_DOOR[this.currentDoor.type] || 'tile';
    const f = this.player.feet;
    return f.y > SIDEWALK_H * 0.5 ? 'sidewalk' : 'asphalt';
  }

  updateDriving(dt, control) {
    const v = this.driving;
    // Esame di guida con un mezzo a marce (dmv.js): cambio manuale anche con l'automatico nelle impostazioni
    v.manual = !!v.forceManual || this.settings.gearbox === 'manual';
    // Senza controllo (pausa, inventario TAB, finestre aperte) il mezzo va in folle e rallenta da solo:
    // nessun freno né retromarcia "fantasma".
    // Durante il pieno dal benzinaio il mezzo resta fermo (in folle) finché la pistola non torna all'erogatore
    const ctl = control && !this.petrol.holds(v) ? {
      throttle: this.input.down('KeyW', 'ArrowUp'),
      brake: this.input.down('KeyS', 'ArrowDown'),
      // Sotto effetto di sostanze lo sterzo devia da solo (highSteer, vedi updateHigh)
      steer: THREE.MathUtils.clamp((this.input.down('KeyA', 'ArrowLeft') ? 1 : 0) - (this.input.down('KeyD', 'ArrowRight') ? 1 : 0) + (this.highSteer || 0), -1, 1),
      handbrake: this.input.down('Space'),
      wheelie: this.input.down('ShiftLeft', 'ShiftRight'),
      stoppie: this.input.down('ControlLeft'),
      gearUp: v.manual && !this.petrol.promptOn && this.input.consumePressed('KeyE'),
      gearDown: v.manual && this.input.consumePressed('KeyQ'),
    } : { throttle: false, brake: false, steer: 0, handbrake: false, wheelie: false, stoppie: false, gearUp: false, gearDown: false };
    if ((ctl.gearUp || ctl.gearDown) && v.gears) audio.click();
    const wasBroken = v.broken;
    this.vehicles.update(dt, v, ctl);
    // Impennata o stoppie esagerati: il mezzo si ribalta e il pilota cade
    if (v.crash) { this.bikeCrash(v); return; }
    // Fari: anabbaglianti di notte, abbaglianti con T, luci di stop in frenata
    const night = this.lastNight || 0;
    v.setLights(this.highBeam ? 2 : night > 0.3 ? 1 : 0, (ctl.brake && v.speed > -0.3) || ctl.handbrake);
    this.updateVehicleExtras(dt, control);
    const dead = v.broken || v.fuel === 0; // in panne o a secco il motore non tira
    audio.engineUpdate(v.uid, dead ? 0 : v.speed, v.spec.maxSpeed, ctl.throttle && !dead, v.gears && !dead ? v.rpm : null);
    if (v.impact > 0) {
      // Mezzi da gara: scocca e tuta protettive (spec.damageMul)
      const dmg = (v.impact - 6) * (v.spec.ride ? 5 * this.helmetFactor() : 2.5) * (v.spec.damageMul ?? 1);
      audio.crash(v.impact / 10);
      if (dmg > 1) {
        this.state.damage(dmg);
        this.state.changeHappiness(-Math.min(6, 1 + dmg / 8), 'Incidente stradale');
        audio.hurt();
        this.toast(`Incidente! −${Math.round(dmg)} salute · veicolo al ${Math.round(v.health)}%`, 1800);
      }
    }
    if (v.broken && !wasBroken) {
      audio.engineDie();
      audio.engineStop(v.uid);
      this.state.changeHappiness(-5, 'Il veicolo è in panne');
      this.toast(`${v.name} è in panne! Fallo riparare dal meccanico dell'Officina (O sulla mappa): lo sistema ovunque sia.`, 4200);
    }
    // Garage di casa: entri guidando piano verso la serranda, esci superandola dall'interno
    if (this.garage.inside) this.garage.checkDriveOut(v);
    else if (!this.interior) this.garage.checkDriveIn(v, dt);
    this.state.restoreStamina(12 * dt);
    if (this.state.exhausted && this.state.stamina >= 30) this.state.exhausted = false;
  }

  /** Armi/attrezzi impugnati: pistola (clic = sparo), motosega (tenere premuto). */
  updateEquipment(dt) {
    this.shotCooldown -= dt;
    const eq = this.state.equipped;
    const kind = eq && ITEMS[eq] ? ITEMS[eq].hold : null;
    const sawing = !!(this.action && this.action.chainsaw);
    if (this.driving || this.player.pose !== 'auto' || this.player.phone || this.player.workState || this.drinking) {
      this.player.aiming = false;
      audio.chainsaw(sawing);
      return;
    }
    // Pistola: tasto destro = mira sulla spalla con puntino al centro, sinistro = sparo
    this.player.aiming = kind === 'pistol' && this.input.rightDown && !this.action;
    if (this.player.aiming) this.player.facing = this.rig.yaw + Math.PI;
    // Il braccio armato segue l'inclinazione della camera (canna verso il centro dello schermo)
    this.player.aimPitch = this.rig.pitch || 0;
    if (kind === 'pistol' && this.input.consumePressed('Mouse0') && this.shotCooldown <= 0 && !this.action) {
      this.shotCooldown = 0.35;
      this.fireShot(this.player.aiming);
    }
    audio.chainsaw(sawing || (kind === 'chainsaw' && this.input.mouseDown));
  }

  /* =====================================================================
     Pistola: proiettile (raycast dal centro dello schermo), traccia, scintille, conseguenze
     ===================================================================== */
  /**
   * Apertura del mirino (0 = chiuso): si stringe mirando da fermi, si allarga muovendosi e dopo ogni colpo
   * (rinculo che si richiude in ~0,4 s). Aggiorna anche il segno di colpo a segno.
   */
  crossSpread(dt) {
    this.recoil = Math.max(0, (this.recoil || 0) - dt * 2.5);
    this.hitMarkT = Math.max(0, (this.hitMarkT || 0) - dt);
    const move = Math.min(1, (this.player.speed || 0) / 6);
    const target = (1 - (this.rig.aimBlend || 0)) * 0.6 + move * 0.4 + this.recoil * 0.7;
    this._spread = (this._spread ?? target) + (target - (this._spread ?? target)) * Math.min(1, dt * 12);
    return this._spread;
  }

  /** Fari del veicolo guidato: SpotLight reale di notte (sempre in scena, intensità 0 di giorno). */
  updateHeadlights(night) {
    if (!this.headlight) {
      this.headlight = new THREE.SpotLight(0xfff1d6, 0, 60, 0.5, 0.45, 1.6);
      this.headlight.position.set(0, -500, 0);
      this.scene.add(this.headlight, this.headlight.target);
    }
    const v = this.driving;
    const high = !!(v && this.highBeam);
    const on = v && !this.interior && (night > 0.3 || (high && night > 0.12)) && !v.broken;
    if (!on) { this.headlight.intensity = 0; return; }
    const h = v.heading;
    const p = v.body.interpolatedPosition;
    const front = v.spec.ride ? 0.6 : v.spec.len / 2;
    // Abbaglianti: fascio più stretto, più lungo e più potente
    const reach = high ? 48 : 18;
    this.headlight.distance = high ? 140 : 60;
    this.headlight.angle = high ? 0.36 : 0.5;
    this.headlight.position.set(p.x + Math.sin(h) * front, p.y + 0.8, p.z + Math.cos(h) * front);
    this.headlight.target.position.set(p.x + Math.sin(h) * (front + reach), p.y - (high ? 0.2 : 0.5), p.z + Math.cos(h) * (front + reach));
    this.headlight.target.updateMatrixWorld();
    const k = Math.min(1, Math.max(0, night - 0.12) * 3);
    this.headlight.intensity = (v.spec.ride ? 160 : 260) * (high ? 2.6 : 1) * k;
  }

  buildShotFx() {
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.tracer = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0 }));
    this.tracer.frustumCulled = false;
    this.flash = new THREE.PointLight(0xffc870, 0, 8, 2);
    this.spark = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0 }));
    this.scene.add(this.tracer, this.flash, this.spark);
    this.shotT = 0;
    this.shooter = new THREE.Raycaster();
    this.shooter.far = 140;
  }

  updateShotFx(dt) {
    if (this.shotT <= 0) return;
    this.shotT -= dt;
    const k = Math.max(0, this.shotT / 0.12);
    this.tracer.material.opacity = k;
    this.spark.material.opacity = k;
    this.spark.scale.setScalar(1 + (1 - k) * 2);
    this.flash.intensity = k * 6;
  }

  fireShot(aimed) {
    const st = this.state;
    st.stats.shots++;
    audio.gunshot();
    // La traccia parte dalla volata della canna (nodo 'muzzle' della pistola in mano)
    const hand = new THREE.Vector3();
    const muzzle = this.player.mesh.getObjectByName('muzzle');
    (muzzle || this.player.mesh.userData.holdL).getWorldPosition(hand);
    this.recoil = 1;
    // Dal centro dello schermo (con un po' di dispersione se non si mira)
    const spread = aimed ? 0.004 : 0.05;
    this.shooter.setFromCamera(new THREE.Vector2((Math.random() - 0.5) * spread * 2, (Math.random() - 0.5) * spread * 2), this.camera);
    // Bersagli: passanti, barboni, veicoli, volanti e palazzi (escluso il giocatore)
    const targets = [];
    if (this.interior) targets.push(this.interior.group);
    else {
      for (const n of [...this.npcs.pedestrians, ...this.npcs.homeless]) if (n.mesh.visible) targets.push(n.mesh);
      for (const v of this.vehicles.list) targets.push(v.mesh);
      for (const c of this.police.cars) targets.push(c.mesh);
      targets.push(...this.traffic.meshes());
      targets.push(...this.world.collidables);
    }
    const hits = this.shooter.intersectObjects(targets, true).filter((h) => h.distance > 1.2);
    const hit = hits[0];
    const end = hit ? hit.point : this.shooter.ray.at(this.shooter.far, new THREE.Vector3());
    this.tracer.geometry.setFromPoints([hand, end]);
    this.flash.position.copy(hand);
    this.spark.position.copy(end);
    this.spark.visible = !!hit;
    this.shotT = 0.12;
    if (this.interior) {
      if (hit) audio.ricochet();
      st.changeAura(-1, 'Hai sparato dentro un locale');
      return;
    }
    let owner = hit ? hit.object : null;
    while (owner && !owner.userData.npc && !owner.userData.vehicle) owner = owner.parent;
    const npc = owner && owner.userData.npc;
    const veh = owner && owner.userData.vehicle;
    if (npc || veh) this.hitMarkT = 0.25; // mirino: segno di colpo a segno
    if (npc) {
      npc.knockDown(15);
      audio.hurt();
      audio.voice(npc.look && npc.look.sex === 'f', 4);
      st.changeAura(-8, `Hai sparato a ${npc.name} (5° comandamento: non uccidere)`);
      // L'Aura si perde sempre; la polizia arriva solo se qualcuno ti vede (o la vittima quando si rialza)
      this.witness.crime(3, 'Hai ferito una persona', { noise: SHOT_NOISE, victim: npc });
    } else if (veh) {
      audio.ricochet();
      veh.applyDamage(7);
      if (veh.police) {
        st.changeAura(-4, 'Hai sparato a una volante della polizia');
        this.police.report(3, 'Hai sparato alla polizia', { by: 'police' });
      } else {
        if (veh.owner === 'npc') audio.carAlarm(3);
        st.changeAura(-1, 'Hai danneggiato un veicolo sparando');
        this.witness.crime(1, 'Colpi d\'arma da fuoco', { noise: SHOT_NOISE });
      }
    } else {
      if (hit) audio.ricochet();
      // Sparare in città spaventa e turba: piccola perdita di Aura (5° comandamento)
      st.changeAura(-0.5, 'Hai sparato in città, mettendo in pericolo le persone');
      this.witness.crime(1, 'Colpi d\'arma da fuoco', { noise: SHOT_NOISE });
    }
  }

  /** Suoni d'ambiente: uccellini di giorno, città, brusio della folla. */
  updateAmbience(dt) {
    const outdoors = !this.interior;
    const day = this.hour > 6 && this.hour < 19.5;
    audio.birds(dt, outdoors && day && !this.driving);
    audio.setCity(outdoors ? 0.8 : 0.15);
    audio.cityEvents(dt, outdoors, this.hour);
    // Scroscio delle fontane vicine
    let water = 0;
    if (outdoors) {
      const mp = this.mapPosition();
      for (const f of this.world.fountains || []) water = Math.max(water, 1 - Math.hypot(mp.x - f.x, mp.z - f.z) / 28);
    }
    audio.fountain(water);
    let crowd = 0;
    if (outdoors) {
      const f = this.player.feet;
      let n = 0;
      for (const p of this.npcs.pedestrians) if (Math.abs(p.pos.x - f.x) < 18 && Math.abs(p.pos.z - f.z) < 18) n++;
      crowd = Math.min(1, n / 4);
    } else if (this.currentDoor && ['restaurant', 'pizzeria', 'bar', 'market', 'hospital'].includes(this.currentDoor.type)) {
      crowd = 0.8;
    }
    audio.setCrowd(crowd);
  }

  /** Posizione del pilota (sella o abitacolo) sincronizzata col veicolo. */
  placeRider(dt = 0) {
    if (!this._seatV) { this._seatV = new THREE.Vector3(); this._seatQ = new THREE.Quaternion(); }
    const v = this.driving;
    const pl = this.player;
    // Alla guida in mano resta solo il telefono (aperto dall'inventario): gli altri oggetti vanno in tasca
    pl.setHeld(pl.phone ? 'phone' : null);
    if (v.spec.ride) {
      // Il pilota segue piega e impennata: la sella è calcolata nello spazio locale del mezzo
      v.mesh.updateMatrixWorld(true);
      // Monopattino: in piedi sulla pedana; gli altri mezzi: anche sulla sella
      const seat = v.mesh.localToWorld(v.riderLocal(this.player.mesh.userData.hipHeight, new THREE.Vector3()));
      this.player.rideQuat = v.mesh.quaternion;
      this.player.rideLean = v.lean;
      this.player.pedalPhase = v.crank ? v.pedalPhase : null; // bici: le gambe pedalano
      this.player.rideStyle = v.rideStyle;
      this.player.kickPhase = v.kicking ? v.kickPhase : null; // monopattino a spinta: il piede spinge a terra
      // Bici e monopattino non hanno frecce: si segnala la svolta con il braccio
      this.player.signal = (v.kind === 'bike' || v.kind === 'kick') && (v.indicator === -1 || v.indicator === 1) ? v.indicator : 0;
      // In gara il casco da gara della squadra, altrimenti quello scelto nell'inventario
      this.player.showHelmet((this.racing && this.racing.helmetFor(v)) || (this.state.helmet && this.state.has(this.state.helmet) ? this.state.helmet : null));
      this.player.setPose('ride', seat, v.heading);
    } else if (v.driverDummy || !v.cockpit) {
      // Monoposto: il pilota con il casco fa parte del modello del mezzo
      const p = v.position;
      pl.setPose('hidden', new THREE.Vector3(p.x, p.y, p.z), v.heading);
    } else if (!v.layout) {
      const p = v.position;
      pl.setPose('hidden', new THREE.Vector3(p.x, p.y, p.z), v.heading);
    } else {
      // Auto: sedile e schienale regolati sul conducente (la testa resta sotto il tetto), piedi sui pedali, mani sul
      // volante o sulla leva. Anche in prima persona il corpo resta visibile: si nascondono solo testa e collo.
      const fit = v.fitDriver(pl.mesh);
      v.seatDriver(fit);
      pl.drivePose = v.driverPose(fit);
      v.mesh.updateMatrixWorld(true);
      const seat = v.cabin.localToWorld(this._seatV.copy(fit.meshPos));
      pl.rideQuat = v.cabin.getWorldQuaternion(this._seatQ);
      pl.rideSteer = v.steer || 0;
      const fp = this.rig.fpBlend > 0.3;
      pl.phoneFront = fp;
      pl.setPose('drive', seat, v.heading);
      // Con il telefono in mano (in terza persona) i vetri si schiariscono: braccio e smartphone si vedono bene
      const want = pl.phone && !fp ? 1 : 0;
      this.cabinReveal = dt > 0 ? (this.cabinReveal || 0) + (want - (this.cabinReveal || 0)) * Math.min(1, dt * 5) : want;
      v.setCabinReveal(this.cabinReveal);
    }
  }

  updateTimers(dt) {
    if (this.action) {
      this.action.t += dt;
      this.hud.setProgress(this.action.t / this.action.dur, this.action.text);
      if (this.action.t >= this.action.dur) {
        const a = this.action;
        this.action = null;
        this.hud.setProgress(null);
        a.onDone();
      }
    }
    if (this.healOverTime) {
      const h = this.healOverTime;
      const step = Math.min(h.remaining, (h.total / 3) * dt);
      this.state.heal(step);
      h.remaining -= step;
      h.t += dt;
      if (!this.action) this.hud.setProgress(Math.min(1, h.t / 3), `${h.name}: la salute si ripristina…`);
      if (h.remaining <= 0.01 || h.t >= 3) {
        this.healOverTime = null;
        if (!this.action) this.hud.setProgress(null);
      }
    }
    for (const d of this.deliveries) {
      d.t -= dt;
      if (d.t <= 0) {
        this.state.addItem(d.item, d.qty);
        audio.phoneNotify();
        this.toast(d.text, 3200);
      }
    }
    this.deliveries = this.deliveries.filter((d) => d.t > 0);
    if (this.drinking) this.updateDrinking(dt);
  }

  /* =====================================================================
     Bar: bevande consumate al bancone e ubriachezza
     ===================================================================== */
  startDrink(drink) {
    if (this.drinking || this.transitioning) return;
    this.rig.firstPerson = false;
    this.player.phone = false;
    this.player.setHeld('glass:' + drink.color);
    this.player.drinkT = 0;
    this.drinking = { drink, t: 0, dur: DRINK_SIPS * SIP_TIME, sip: -1 };
    this.toast(`Il barista ti serve: ${drink.name}`, 1800);
  }

  /** Street food "Mangia qui": il piatto in mano, tre morsi (stessa animazione del bere), poi salute, energia e Felicità. */
  startEating(food) {
    if (this.drinking || this.transitioning) return false;
    this.rig.firstPerson = false;
    this.player.phone = false;
    this.player.setHeld('food:' + food.color);
    this.player.drinkT = 0;
    this.drinking = { drink: food, food: true, t: 0, dur: DRINK_SIPS * SIP_TIME, sip: -1 };
    this.toast(`Buon appetito: ${food.name}`, 1800);
    return true;
  }

  updateDrinking(dt) {
    const d = this.drinking;
    d.t += dt;
    const sip = Math.floor(d.t / SIP_TIME);
    this.player.drinkT = (d.t % SIP_TIME) / SIP_TIME;
    if (d.food) {
      if (sip !== d.sip && sip < DRINK_SIPS) {
        d.sip = sip;
        setTimeout(() => { if (!this.disposed) audio.eat(); }, SIP_TIME * 450);
        const held = this.player.mesh.userData.holdR.children[0];
        const bite = held && held.getObjectByName('food');
        if (bite) bite.scale.setScalar(Math.max(0.35, 1 - sip * 0.25));
      }
      this.hud.setProgress(Math.min(1, d.t / d.dur), `Mangi: ${d.drink.name}`);
      if (d.t >= d.dur) this.finishEating();
      return;
    }
    if (sip !== d.sip && sip < DRINK_SIPS) {
      d.sip = sip;
      setTimeout(() => { if (!this.disposed) audio.drink(); }, SIP_TIME * 450);
      // Il liquido nel bicchiere cala a ogni sorso
      const glass = this.player.mesh.userData.holdR.children[0];
      const liquid = glass && glass.getObjectByName('liquid');
      if (liquid) liquid.scale.y = Math.max(0.15, 1 - sip / DRINK_SIPS);
    }
    this.hud.setProgress(Math.min(1, d.t / d.dur), `Bevi: ${d.drink.name}`);
    if (d.t >= d.dur) this.finishDrink();
  }

  finishEating() {
    const f = this.drinking.drink;
    const st = this.state;
    this.drinking = null;
    this.player.drinkT = null;
    this.hud.setProgress(null);
    this.player.updateHeld(st.equipped);
    st.heal(f.heal || 0);
    if (f.stamina) st.restoreStamina(f.stamina);
    st.changeHappiness(Math.max(1, Math.min(4, (f.heal || 0) / 6)) + (f.happy || 0), `Street food: ${f.name}`);
    this.toast(`${f.name}: +${f.heal || 0} salute${f.stamina ? ` · +${f.stamina} energia` : ''} · +Felicità`, 2600);
  }

  finishDrink() {
    const d = this.drinking.drink;
    const st = this.state;
    this.drinking = null;
    this.player.drinkT = null;
    this.hud.setProgress(null);
    this.player.updateHeld(st.equipped);
    if (d.stamina) st.restoreStamina(d.stamina);
    if (d.heal) st.heal(d.heal);
    st.changeHappiness(d.alcohol ? 2.5 : 1.5, `Al bar: ${d.name}`);
    if (d.alcohol) {
      st.drunk = Math.min(100, st.drunk + d.alcohol);
      st.changeAura(-PENALTIES.substanceAura, `Hai bevuto alcol (${d.name})`);
      if (st.drunk > DRUNK_FAINT) { this.faint('drunk'); return; }
      this.toast(st.drunk > 35
        ? `Ubriachezza ${Math.round(st.drunk)}%: la testa gira forte… oltre il ${DRUNK_FAINT}% svieni!`
        : `${d.name}: ubriachezza ${Math.round(st.drunk)}%.`, 2600);
    } else {
      this.toast(`${d.name}: rinfrescante!${d.stamina ? ` (+${d.stamina} stamina)` : ''}`, 2000);
    }
  }

  updateDrunk(dt) {
    const st = this.state;
    if (st.drunk > 0 && !this.drinking) st.drunk = Math.max(0, st.drunk - DRUNK_DECAY * dt);
    const target = Math.min(1, Math.max(0, (st.drunk - 4) / 40));
    this.drunkView += (target - this.drunkView) * Math.min(1, dt * 1.5);
  }

  /* =====================================================================
     Livelli Aura e ricompense (app "Livelli" del telefono)
     ===================================================================== */
  updateLevelUps() {
    const st = this.state;
    if (!st.levelUps.length || this.transitioning) return;
    const lvl = st.levelUps.shift();
    st.changeHappiness(5, `Livello Aura ${lvl}`);
    audio.confirm();
    this.hud.flashLevel(lvl);
    this.toast(`✨ LIVELLO AURA ${lvl}${lvl >= MAX_AURA_LEVEL ? ' (MASSIMO)' : ''} · ${levelTitle(lvl)} — riscatta la ricompensa nell'app «Livelli» del telefono (TAB).`, 5000);
    // Il Santo del livello: scheda con immagine e biografia nell'app «Livelli»
    const saint = saintForLevel(lvl);
    if (saint) setTimeout(() => { if (!this.disposed) this.toast(`✝ Il Santo del livello ${lvl}: ${saint.name}. Leggi la sua storia nell'app «Livelli».`, 4400); }, 5200);
    this.autosaver.saveNow();
  }

  /** Ricompense non ancora riscattate (fino al livello attuale). */
  pendingRewards() {
    const st = this.state;
    const list = [];
    for (let l = 1; l <= st.auraLevel; l++) if (!st.rewardsClaimed.includes(l)) list.push(rewardFor(l));
    return list;
  }

  claimReward(level) {
    const st = this.state;
    if (level > st.auraLevel || st.rewardsClaimed.includes(level)) return 'Ricompensa non disponibile.';
    const r = rewardFor(level);
    st.rewardsClaimed.push(level);
    const got = [];
    if (r.money) { st.cash += r.money; got.push(formatMoney(r.money)); }
    if (r.items) for (const [id, qty] of r.items) { st.addItem(id, qty); got.push(`${itemInfo(id).name}${qty > 1 ? ` x${qty}` : ''}`); }
    if (r.vehicle) {
      const model = r.vehicle;
      setTimeout(() => { if (!this.disposed) this.onPurchaseVehicle(model, null, { reward: true }); }, 300);
      got.push('veicolo consegnato nel garage di casa');
    }
    audio.cash();
    this.autosaver.saveNow();
    if (r.paradise) {
      this.closeTabMenu();
      setTimeout(() => { if (!this.disposed) this.enterParadise(); }, 400);
      return 'Il cielo si apre…';
    }
    return `Riscattato livello ${level}: ${got.join(', ')}.`;
  }

  advanceTime(dt) {
    this.hour += (dt * GAME_MINUTES_PER_SECOND) / 60;
    while (this.hour >= 24) {
      this.hour -= 24;
      this.newDay();
    }
  }

  newDay() {
    this.day++;
    this.daysSinceBirthday++;
    if (this.daysSinceBirthday >= 365) {
      this.daysSinceBirthday = 0;
      this.age++;
      this.toast(`Buon compleanno! Ora hai ${this.age} anni.`, 3500);
    }
    this.checkChurchAbsence();
    // Autonoleggio: un altro giorno di noleggio per i veicoli presi alla stazione
    if (this.railway) this.railway.onNewDay();
    // Aura a zero: penalità di € 1.000 al giorno finché non risali (i contanti possono andare in debito)
    if (this.state.aura <= 0.05) {
      const pen = SERVICE_PRICES.zeroAuraPenalty;
      this.state.cash -= pen;
      this.state.stats.debtPenalties++;
      setTimeout(() => { if (!this.disposed) this.toast(`⚠ Aura a zero: penalità di ${formatMoney(pen)}. Saldo: ${formatMoney(this.state.cash)}. Fai opere di bene per risalire!`, 4600); }, 1500);
    }
    // I bancomat rapinati vengono riparati il giorno dopo
    for (const a of this.world.atms) {
      if (a.robbedDay >= 0 && a.robbedDay < this.day) {
        a.robbedDay = -1;
        a.screen.visible = true;
        a.group.rotation.z = 0;
      }
    }
    const info = dayInfo(this.today());
    if (info.feast) setTimeout(() => { if (!this.disposed) this.toast(`Oggi è ${info.feast}: vai a Messa per +5 Aura extra!`, 4200); }, 3800);
    if (info.feast === 'Venerdì Santo') setTimeout(() => { if (!this.disposed) this.toast('Alle 18 la processione parte dalla Piazza del Monumento e arriva alla Cattedrale: partecipa e prega con i fedeli (+10 Aura).', 5200); }, 8200);
    else if (info.sunday) setTimeout(() => { if (!this.disposed) this.toast('È domenica: in chiesa o in cattedrale recita il Padre Nostro e l\'Ave Maria (+10 Aura).', 4600); }, 8200);
  }

  /** Dopo 7 giorni senza andare in chiesa: −5 Aura, poi −2 per ogni giorno in più. */
  checkChurchAbsence() {
    const st = this.state;
    const since = this.day - st.lastChurchDay;
    if (since < 7 || st.lastChurchPenaltyDay === this.day) return;
    st.lastChurchPenaltyDay = this.day;
    const loss = since === 7 ? 5 : 2;
    st.changeAura(-loss, `Non vai in chiesa da ${since} giorni`);
    st.changeHappiness(-2, 'Ti manca la pace della chiesa');
    this.toast(`Non vai in chiesa da ${since} giorni: −${loss} Aura. Una Messa ti farà bene.`, 4000);
  }

  /** Visita in chiesa: azzera il conteggio dei giorni di assenza. */
  markChurchVisit() {
    this.state.lastChurchDay = this.day;
  }

  onLand(impactSpeed) {
    if (impactSpeed > 4) audio.land(impactSpeed / 8);
    if (impactSpeed > 12) {
      const dmg = (impactSpeed - 12) * 7;
      this.state.damage(dmg);
      this.state.changeHappiness(-3, 'Brutta caduta');
      audio.hurt();
      this.toast(`Caduta! −${Math.round(dmg)} salute`, 1500);
    }
  }

  checkHealth() {
    if (this.state.health <= 0 && !this.transitioning) this.faint();
  }

  /* =====================================================================
     Interazioni [E] e veicoli [F]
     ===================================================================== */
  updateInteraction() {
    if (this.transitioning || this.action || this.drinking || this.knockdown) {
      this.hud.hidePrompt();
      return;
    }
    // Quiz di Tecnologia Musicale: mentre ti siedi o ti alzi alla postazione nessuna interazione
    if (this.musicQuiz && this.musicQuiz.busy) {
      this.hud.hidePrompt();
      return;
    }
    const feet = this.player.feet;
    let eLabel = null, eAction = null, fLabel = null, fAction = null;
    const consider = (dist, label, act) => {
      if (eAction === null || dist < eAction.dist) { eLabel = label; eAction = { dist, act }; }
    };

    // In taxi: [E] salta il viaggio, [F] scendi qui (paghi il tassametro)
    if (this.taxi.riding) {
      this.hud.setPrompts(`saltare il viaggio (tassametro ${formatMoney(this.taxi.fareFor(this.taxi.meter))})`, 'scendere dal taxi qui');
      if (this.input.consumePressed('KeyE')) this.taxi.skip();
      if (this.input.consumePressed('KeyF')) this.taxi.alight(false);
      return;
    }
    if (this.taxi.state === 'boarded') { this.hud.hidePrompt(); return; }
    // Passeggero sul mezzo di un amico: solo [F] per scendere
    if (this.passenger.active) {
      this.hud.setPrompts(null, `scendere dal mezzo di ${this.passenger.ride.name}`);
      this.input.consumePressed('KeyE');
      if (this.input.consumePressed('KeyF')) this.passenger.requestLeave();
      return;
    }

    if (this.driving) {
      fLabel = `scendere ${{ bike: 'dalla bici', kick: 'dal monopattino', scooter: 'dal motorino', moto: 'dalla moto', quad: 'dal quad' }[this.driving.kind] || `dall'${KIND_LABEL[this.driving.kind]}`}`;
      fAction = () => this.exitVehicle();
      // All'Autodromo con il mezzo da gara: F = fine prove / rinuncia alla qualifica / ritiro (con conferma)
      if (this.racing.session && this.driving === this.racing.vehicle) {
        fLabel = this.racing.session.mode === 'practice' ? 'terminare le prove libere' : 'ritirarti dalla gara';
        fAction = () => this.racing.retire();
      }
      // Fermo accanto alle pompe di un distributore: [E] chiama il benzinaio per il pieno
      if (!this.interior) this.petrol.considerDriving(this.driving, consider);
      // Davanti alla serranda di casa: suggerimento (una volta per avvicinamento) per entrare in garage guidando.
      // Rubati e noleggi non entrano (avviso di garage.checkDriveIn): niente invito.
      const gd = this.garage.door;
      if (gd && !this.interior && this.driving.owner === 'player' && !this.driving.rental) {
        const p = this.driving.body.position;
        const near = Math.abs(p.x - gd.x) < 6 && (p.z - gd.z) * gd.nz > 0 && (p.z - gd.z) * gd.nz < 14;
        if (near && !this.garageHint) {
          this.garageHint = true;
          if (this.garage.freeBay() >= 0) this.toast('Garage di casa: guida piano verso la serranda per entrare.', 2600);
        } else if (!near) this.garageHint = false;
      }
    } else if (this.player.pose === 'sit') {
      // Al PC dell'aula del quiz: [E] accende (tenendo premuto) o usa il computer, [F] ti alzi
      if (this.musicQuiz && this.musicQuiz.seated) this.musicQuiz.considerSeated(consider, (l, a) => { fLabel = l; fAction = a; });
      if (this.restaurant && this.restaurant.canStand) consider(0, 'alzarti', () => this.restaurant.stand());
      // Seduto nel banco della chiesa: Messa con [E], alzarsi con [F]
      if (this.pewSeat) {
        if (this.state.daily.mass !== this.day) consider(0, 'partecipare alla Santa Messa', () => this.attendMass());
        else consider(0, 'restare in raccoglimento', () => this.toast('Resti seduto in silenzio. Hai già partecipato alla Messa oggi.', 2400));
        fLabel = 'alzarti dal banco';
        fAction = () => this.leavePew();
      }
    } else if (this.interior) {
      // Grand Hotel: in ascensore nessuna interazione (si scende all'arrivo al piano)
      if (this.hotelSvc && this.hotelSvc.riding) { this.hud.hidePrompt(); return; }
      if (this.showroom && this.showroom.riding) { this.hud.hidePrompt(); return; }
      const ex = this.interior.exitPoint;
      const dEx = Math.hypot(feet.x - ex.x, feet.z - ex.z);
      if (dEx <= INTERACT_RADIUS && feet.y - INTERIOR_ORIGIN.y < 1.5) consider(dEx, (this.musicQuiz && this.musicQuiz.exitLabel()) || 'uscire', () => this.exitBuilding());
      for (const it of this.interior.interactables) {
        // Interni a più piani (hotel): il punto vale solo sul suo piano; l'etichetta può dipendere dallo stato
        if (it.y != null && Math.abs(feet.y - it.y) > 1.3) continue;
        const d = Math.hypot(feet.x - it.x, feet.z - it.z);
        if (d > it.radius) continue;
        const label = typeof it.label === 'function' ? it.label() : it.label;
        if (!label) continue;
        consider(d, it.action === 'pray' ? this.prayLabel(label) : it.action === 'statue' ? this.statueLabel(it.data.kind) : it.action === 'confess' ? this.confessLabel() : label, () => this.runInteraction(it));
      }
      // Laboratorio Musicale e aula computer: professore, porta dell'aula, postazione assegnata
      if (this.musicQuiz) this.musicQuiz.consider(feet, consider);
      // Garage di casa: [F] guida il veicolo, [E] tuning del veicolo vicino
      if (this.garage.inside) {
        const v = this.vehicles.nearest(feet.x, feet.z, 1.4);
        if (v) {
          fLabel = `guidare ${v.name}`;
          fAction = () => this.mountVehicle(v);
          const p = v.body.position;
          consider(Math.hypot(feet.x - p.x, feet.z - p.z) - 1.5, `modificare ${v.name} (tuning)`, () => this.dialogs.tuning(v));
        }
      }
    } else {
      if (this.player.grounded) {
        const door = this.world.nearestDoor(feet.x, feet.z, INTERACT_RADIUS);
        if (door) {
          const p = this.world.doorExitSpot(door);
          const dist = Math.hypot(p.x - feet.x, p.z - feet.z);
          if (door.type === 'house') {
            const owned = this.state.houses.includes(door.house.id);
            consider(dist, owned ? `entrare · ${door.name}` : `vedere la ${door.house.kind} in vendita · ${formatMoney(door.house.price)}`, () => this.houseDoor(door));
          } else if (door.type === 'homegarage') {
            const n = this.garage.vehicles().length;
            consider(dist, `entrare nel garage · ${n}/${this.garage.capacity} box occupati`, () => this.enterBuilding(door));
          } else {
            consider(dist, `entrare · ${door.name}`, () => this.enterBuilding(door));
          }
        }
      }
      const saw = this.state.equipped === 'motosega';
      // Edicole in città: Madonna illuminata e crocifisso (+1 Aura per ogni preghiera)
      for (const s of this.world.shrines || []) {
        const d = Math.hypot(feet.x - s.px, feet.z - s.pz);
        if (d < 2.0) consider(d - 0.3, this.statueLabel(s.kind), () => this.prayAtShrine(s));
      }
      // Cimitero: tomba di mamma e papà
      // La tomba di mamma e papà è nel cimitero della città natale
      const tomb = !this.abroad && this.world.cemetery && this.world.cemetery.tomb;
      if (tomb) {
        const d = Math.hypot(feet.x - tomb.px, feet.z - tomb.pz);
        if (d < 1.8) consider(d - 0.2, this.graveLabel(), () => this.visitParentsGrave());
      }
      // Viale degli Illustri: tombe dei personaggi famosi sepolti in città (scheda con nome, anni, ruolo e biografia)
      for (const fg of (this.world.cemetery && this.world.cemetery.famous) || []) {
        const d = Math.hypot(feet.x - fg.px, feet.z - fg.pz);
        if (d < 1.7) consider(d - 0.15, `leggere la lapide di ${fg.grave.name}`, () => this.readFamousGrave(fg));
      }
      // Punti d'interesse all'aperto: furgoncini dello street food, stazione, autodromo…
      for (const sp of this.world.spots || []) {
        const d = Math.hypot(feet.x - sp.x, feet.z - sp.z);
        if (d < sp.r) consider(d - 0.1, this.spotLabel(sp), () => this.runSpot(sp));
      }
      // Stazione: salire sul treno in banchina («Imbarco»)
      this.railway.consider(feet, consider);
      // Distributori: parlare con il benzinaio (pieno del tuo mezzo alle pompe, tanica d'emergenza)
      this.petrol.considerOnFoot(feet, consider);
      // Napoli: murales di Maradona
      const mural = this.world.mural;
      if (mural) {
        const d = Math.hypot(feet.x - mural.x, feet.z - mural.z);
        if (d < 3.2) consider(d, mural.label, () => this.admireMural());
      }
      for (const a of this.world.atms) {
        const d = Math.hypot(feet.x - a.x, feet.z - a.z);
        if (d >= 1.4) continue;
        if (a.robbedDay === this.day) consider(d, 'guardare il bancomat distrutto', () => this.toast('Il bancomat è squarciato: lo ripareranno domani.', 2200));
        else if (saw) consider(d, 'tagliare il bancomat con la motosega (rapina)', () => this.robAtm(a));
        else consider(d, 'usare il bancomat', () => this.dialogs.atm());
      }
      const dealer = this.npcs.nearestDealer(feet.x, feet.z, 2.2);
      if (dealer) consider(Math.hypot(feet.x - dealer.pos.x, feet.z - dealer.pos.z) - 0.2, `parlare con ${dealer.name} (spacciatore)`, () => this.dialogs.dealerShop(dealer));
      const npc = this.npcs.nearest(feet.x, feet.z, 2.0);
      if (npc && npc.downT > 0) {
        consider(Math.hypot(feet.x - npc.pos.x, feet.z - npc.pos.z), `soccorrere ${npc.name}`, () => this.helpDowned(npc));
      } else if (npc) {
        const d = Math.hypot(feet.x - npc.pos.x, feet.z - npc.pos.z);
        if (npc.kind === 'homeless') consider(d, `aiutare ${npc.name}`, () => this.dialogs.donate(npc));
        else consider(d + 0.3, `parlare con ${npc.name}`, () => this.convo.open(npc));
      }
      const v = this.vehicles.nearest(feet.x, feet.z, 1.6);
      if (v) {
        if (!v.locked) {
          fLabel = `guidare ${v.name}`;
          fAction = () => this.mountVehicle(v);
        } else if (this.state.has('cacciavite')) {
          fLabel = `forzare ${v.name} e rubarlo (cacciavite)`;
          fAction = () => this.forceVehicle(v);
          // [E] scasso per saccheggiare l'abitacolo (solo auto, una volta per veicolo)
          if (!v.spec.ride && !v.looted) {
            const p = v.body.position;
            consider(Math.hypot(feet.x - p.x, feet.z - p.z), `scassinare la portiera e frugare dentro (cacciavite)`, () => this.lootVehicle(v));
          }
        } else {
          fLabel = 'provare la portiera (chiusa a chiave)';
          fAction = () => this.toast('Veicolo chiuso a chiave. Serve il cacciavite speciale (Armeria).', 2600);
        }
      }
    }
    // Taxi giallo che ti aspetta: [F] per salire dietro
    if (!this.driving && !this.interior && this.taxi.canBoard(feet)) {
      fLabel = 'salire sul taxi (sedile posteriore)';
      fAction = () => this.taxi.board();
    }
    // Mezzo guidato da un amico (multiplayer): [F] per salire come passeggero
    if (!fAction && !this.driving && !this.interior && this.player.grounded) {
      this.passenger.consider(feet, (label, act) => { fLabel = label; fAction = act; });
    }
    this.hud.setPrompts(eLabel, fLabel);
    if (eAction && this.input.consumePressed('KeyE')) eAction.act();
    if (fAction && this.input.consumePressed('KeyF')) fAction();
  }

  /** Etichetta del prompt [E] per un punto d'interesse all'aperto (world.spots). */
  spotLabel(sp) {
    if (sp.kind === 'food') return `ordinare da ${sp.truck.name} (street food)`;
    return typeof sp.label === 'function' ? sp.label() : sp.label || '';
  }

  runSpot(sp) {
    if (sp.kind === 'food') openFoodTruck(this, sp.truck);
    else if (sp.act) sp.act(this);
  }

  runInteraction(it) {
    const st = this.state;
    switch (it.action) {
      case 'shop': this.dialogs.shop(it.data.shop); break;
      case 'showroom': if (this.showroom) this.showroom.interact(it); break;
      case 'dmv': if (this.dmv) this.dmv.interact(it); break;
      case 'bank': this.dialogs.bank(); break;
      case 'atm': this.dialogs.atm(); break;
      case 'wardrobe': this.dialogs.wardrobe(); break;
      case 'seat': if (this.restaurant) this.restaurant.sit(it.data.index); break;
      case 'sleep':
        if (this.currentDoor && this.currentDoor.type === 'house' && !st.houses.includes(this.currentDoor.house.id)) {
          this.toast('Questa casa non è tua: comprala per poterci dormire.', 2600);
          break;
        }
        // Albergo: si dorme solo nella camera prenotata, una volta per ciascuna notte pagata
        if (this.currentDoor && this.currentDoor.type === 'hotel') {
          const why = this.railway.hotelSleepBlock();
          if (why) { this.toast(why, 2800); break; }
          if (this.transitioning) break;
          this.railway.markHotelSlept();
        }
        this.sleep(it.data);
        break;
      case 'hoteldesk': this.railway.hotelDesk(); break;
      case 'luggage': this.toggleLuggage(); break;
      case 'hotel': if (this.hotelSvc) this.hotelSvc.interact(it); break;
      case 'bar': this.dialogs.barMenu((drink) => this.startDrink(drink)); break;
      case 'sellcar': this.dialogs.sellVehicle(); break;
      case 'mechanic':
        if (this.workshop && this.workshop.onShift) {
          this.toast('Meccanico: «Siamo colleghi oggi! Se ti serve una mano chiedi pure quando arriva un cliente.»', 3200);
          audio.voice(false, 10);
        } else this.dialogs.repairShop();
        break;
      case 'workjob': if (this.workshop) this.workshop.manager(); break;
      case 'workpc': if (this.workshop) this.workshop.computer(); break;
      case 'ws': if (this.workshop) this.workshop.interact(it); break;
      case 'calendar': this.dialogs.calendar(this.today()); break;
      case 'tuning': this.dialogs.tuningGarage(); break;
      case 'confess': this.confess(); break;
      case 'animacristi': {
        const p = this.interior.toWorld(it.data.x, 0, it.data.z);
        this.prayAnimaChristi(() => this.player.setPosition(p.x, 0.02, p.z, Math.PI));
        break;
      }
      case 'statue': {
        this.markChurchVisit();
        const p = this.interior.toWorld(it.data.x, 0, it.data.z);
        this.prayAtStatue(it.data.kind, () => this.player.setPosition(p.x, 0.02, p.z, it.data.facing));
        break;
      }
      case 'pew': this.sitInPew(it.data.pew); break;
      case 'barber': this.dialogs.barber(it.data.seat); break;
      case 'togarage': if (!this.guestBlocked('garage')) this.passInnerDoor('homegarage'); break;
      case 'offering': this.markChurchVisit(); this.dialogs.churchOffering(); break;
      case 'tohouse': this.passInnerDoor('home'); break;
      case 'hospital': this.hospital.reception(); break;
      case 'pray': this.pray(it.data); break;
      case 'candle': this.lightVotiveCandle(); break;
      case 'paradise':
        if (st.auraLevel >= PARADISE_LEVEL) this.enterParadise();
        else if (st.auraLevel >= PARADISE_PREVIEW_LEVEL) this.paradisePreview();
        else this.toast(`La luce è ancora lontana: serve il Livello Aura ${PARADISE_PREVIEW_LEVEL} per intravederla e il ${PARADISE_LEVEL} per entrare (ora livello ${st.auraLevel}).`, 3800);
        break;
      case 'sportsdesk': if (this.sportsCenter) this.sportsCenter.reception(); break;
      case 'sport': if (this.sportsCenter) this.sportsCenter.reception(it.data.sports); break;
      case 'dance': if (this.arts) this.arts.danceDesk(); break;
      case 'music': if (this.arts) this.arts.musicDesk(it.data && it.data.i); break;
      case 'police':
        this.dialogs.message('Stazione di Polizia', st.aura < 30
          ? 'Agente: «Ti teniamo d\'occhio. Rigare dritto conviene a tutti.»'
          : st.stats.arrests > 0
            ? `Agente: «Spero che la notte in cella ti sia servita da lezione. Arresti finora: ${st.stats.arrests}.»`
            : 'Agente: «Buongiorno! Se ti serve aiuto, chiama il 112 dal telefono.»');
        audio.voice(false, 10);
        break;
      default: break;
    }
  }

  /* ---------- Chiesa: banchi, Messa, preghiera, candele, confessione, Paradiso ---------- */
  /** Si siede in un posto libero del banco (per la Messa bisogna essere seduti). */
  sitInPew(pew) {
    // Posti liberi: né fedeli né amici della stanza multiplayer già seduti lì
    const busy = this.friendPewSeats();
    const free = pew.seats.filter((s) => !s.taken && !busy.has(s));
    if (!free.length) { this.toast('Questo banco è pieno: prova quello accanto.', 2000); return; }
    const f = this.player.feet;
    free.sort((a, b) => Math.abs(a.x + INTERIOR_ORIGIN.x - f.x) - Math.abs(b.x + INTERIOR_ORIGIN.x - f.x));
    const seat = free[0];
    seat.taken = true;
    this.pewSeat = { pew, seat };
    this.sitAt({ seat: this.interior.toWorld(seat.x, 0.5, pew.z), facing: Math.PI });
    this.markChurchVisit();
  }

  leavePew() {
    if (!this.pewSeat) return;
    if (this.action) { this.toast('Aspetta la fine della Messa.', 1600); return; }
    this.pewSeat.seat.taken = false;
    const { pew } = this.pewSeat;
    this.pewSeat = null;
    this.player.setPose('auto');
    this.player.setPhysicsEnabled(true);
    // Nella navata accanto al banco; se un amico è in piedi proprio lì, un passo più in là
    let p = null;
    for (const dz of [0.4, 1.2, -0.75, 2.0]) {
      p = this.interior.toWorld(pew.aisleX, 0, pew.z + dz);
      if (!this.friendStandingNear(p, 0.7)) break;
    }
    this.player.setPosition(p.x, 0.02, p.z, Math.PI);
  }

  /** Multiplayer: posti dei banchi in cui sono seduti gli amici nella tua stessa chiesa (seat → id dell'amico). */
  friendPewSeats() {
    const out = new Map();
    const I = this.interior;
    if (!I || !I.pews || !multiplayer.inRoom) return out;
    const area = this.mpArea();
    for (const [id, rec] of multiplayer.peers) {
      const s = rec.last;
      if (!s || s.hid || s.v || s.ps || s.w !== this.worldKey || s.a !== area || s.po !== 's') continue;
      const x = Number(s.x) - INTERIOR_ORIGIN.x, z = Number(s.z) - INTERIOR_ORIGIN.z;
      if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
      for (const pew of I.pews) {
        if (Math.abs(pew.z - z) > 0.4) continue;
        for (const seat of pew.seats) if (Math.abs(seat.x - x) < 0.36) out.set(seat, id);
      }
    }
    return out;
  }

  /** Un amico in piedi (a piedi, visibile) entro r metri dal punto p. */
  friendStandingNear(p, r) {
    for (const av of this.remotes.avatars.values()) {
      if (av.visible && !av.carKey && !av.seatV && Math.hypot(av.pos.x - p.x, av.pos.z - p.z) < r) return true;
    }
    return false;
  }

  /**
   * Multiplayer: se tu e un amico vi siete seduti nello stesso posto nello stesso istante, resta chi ha l'id più
   * basso; l'altro passa al posto libero più vicino (stesso banco, poi quelli accanto), senza sovrapporsi.
   */
  checkPewSeat(dt) {
    const ps = this.pewSeat;
    if (!ps || !multiplayer.inRoom || this.action || !this.interior) return;
    this.pewCheckT -= dt;
    if (this.pewCheckT > 0) return;
    this.pewCheckT = 0.5;
    const busy = this.friendPewSeats();
    const other = busy.get(ps.seat);
    if (!other || !(other < multiplayer.selfId)) return;
    const I = this.interior;
    const pews = [...I.pews].sort((a, b) => Math.hypot(a.x - ps.pew.x, a.z - ps.pew.z) - Math.hypot(b.x - ps.pew.x, b.z - ps.pew.z));
    for (const pew of pews) {
      const free = pew.seats.filter((s) => !s.taken && !busy.has(s));
      if (!free.length) continue;
      free.sort((a, b) => Math.abs(a.x - ps.seat.x) - Math.abs(b.x - ps.seat.x));
      const seat = free[0];
      ps.seat.taken = false;
      seat.taken = true;
      this.pewSeat = { pew, seat };
      this.sitAt({ seat: I.toWorld(seat.x, 0.5, pew.z), facing: Math.PI });
      this.toast('Quel posto l\'ha preso un amico: ti siedi accanto.', 2400);
      return;
    }
    this.leavePew();
  }

  /** In ginocchio davanti all'altare, mani giunte. */
  pray(data) {
    const st = this.state;
    this.markChurchVisit();
    const p = this.interior.toWorld(data.x || 0, 0, data.z || 0);
    this.player.setPosition(p.x, 0.02, p.z + 0.3, Math.PI);
    // Fine della processione del Venerdì Santo (in cattedrale) o domenica: Padre Nostro e Ave Maria recitati
    const inCathedral = this.currentDoor && this.currentDoor.type === 'cathedral';
    if (inCathedral && this.procession.arrivedToday && st.daily.processionPrayer !== this.day) {
      this.recitePrayers('processione', PENALTIES.processionAura, 'Hai pregato con i fedeli alla fine della processione del Venerdì Santo', 'processionPrayer');
      return;
    }
    if (this.today().getDay() === 0 && st.daily.sundayPrayer !== this.day) {
      this.recitePrayers('domenica', PENALTIES.sundayPrayerAura, 'Hai recitato il Padre Nostro e l\'Ave Maria la domenica', 'sundayPrayer');
      return;
    }
    this.player.workState = 'pray';
    audio.choir(5);
    this.action = {
      t: 0, dur: 5, text: 'Preghi in ginocchio, a mani giunte…',
      onDone: () => {
        this.player.workState = null;
        if (st.daily.prayer !== this.day) {
          st.daily.prayer = this.day;
          st.stats.prayers++;
          st.changeAura(2, 'Hai pregato in chiesa');
          audio.confirm();
          this.toast('Preghi in silenzio per mamma e papà. Senti una grande pace.', 3000);
        } else {
          st.changeHappiness(1, 'Raccoglimento in chiesa');
          this.toast('Resti qualche minuto in raccoglimento.');
        }
      },
    };
  }

  /**
   * Padre Nostro (voce maschile) e Ave Maria (voce femminile) con il testo completo a schermo, in ginocchio.
   * Solo arrivando all'Amen si ottiene l'Aura (una volta al giorno per ciascun tipo: dailyKey).
   */
  async recitePrayers(kind, aura, reason, dailyKey) {
    const st = this.state;
    this.player.workState = 'pray';
    const heading = kind === 'processione' ? 'Venerdì Santo · con i fedeli in Cattedrale' : 'Preghiera della domenica';
    const ok = await this.prayers.recite(['padreNostro', 'aveMaria'], { heading });
    if (this.disposed) return;
    this.player.workState = null;
    if (!ok) {
      this.toast('Preghiera interrotta: per ricevere l\'Aura arriva fino all\'Amen.', 2600);
      return;
    }
    st.daily[dailyKey] = this.day;
    st.daily.prayer = this.day;
    st.stats.prayers++;
    st.changeAura(aura, reason, true);
    st.changeHappiness(4, 'Preghiera recitata');
    audio.churchBells(2);
    audio.confirm();
    this.toast(`Amen. Senti una pace profonda. (+${aura} Aura)`, 3400);
  }

  /** Etichetta del [E] davanti all'altare: speciale alla fine della processione e la domenica. */
  prayLabel(base) {
    const st = this.state;
    if (this.currentDoor && this.currentDoor.type === 'cathedral' && this.procession.arrivedToday && st.daily.processionPrayer !== this.day) {
      return 'pregare con i fedeli della processione (Padre Nostro e Ave Maria, +10 Aura)';
    }
    if (this.today().getDay() === 0 && st.daily.sundayPrayer !== this.day) return 'recitare il Padre Nostro e l\'Ave Maria (domenica, +10 Aura)';
    return base;
  }

  /** Edicola in città (Madonna o crocifisso): in ginocchio davanti alla statua. */
  prayAtShrine(s) {
    this.prayAtStatue(s.kind, () => this.player.setPosition(s.px, s.y + 0.02, s.pz, s.facing));
  }

  /** Preghiere del giorno davanti alla Madonna (kind 'madonna') o al crocifisso ('crucifix'): { n, max }. */
  statueCount(kind) {
    const key = kind === 'madonna' ? 'madonnaPrayers' : 'crossPrayers';
    const c = this.state.daily[key];
    return { key, n: c && c.day === this.day ? c.n : 0, max: PENALTIES.statuePrayersPerDay };
  }

  statueLabel(kind) {
    const { n, max } = this.statueCount(kind);
    const base = kind === 'madonna' ? 'pregare davanti alla Madonna (Ave Maria' : 'pregare davanti al Crocifisso (Padre Nostro';
    return n < max ? `${base}, +${PENALTIES.statuePrayerAura} Aura · ${n}/${max} oggi)` : `${base} · oggi ${max}/${max})`;
  }

  /**
   * Davanti alla Madonna si recita l'Ave Maria, davanti al Crocifisso il Padre Nostro (testo a schermo e voce):
   * arrivando all'Amen +3 Aura, al massimo 2 volte al giorno per ciascuna statua.
   */
  async prayAtStatue(kind, place) {
    if (this.action || this.prayers.active || this.inferno) return;
    const st = this.state;
    const { key, n, max } = this.statueCount(kind);
    const madonna = kind === 'madonna';
    if (place) place();
    this.player.workState = 'pray';
    const ok = await this.prayers.recite([madonna ? 'aveMaria' : 'padreNostro'], { heading: madonna ? 'Davanti alla Madonna' : 'Davanti al Crocifisso' });
    if (this.disposed) return;
    this.player.workState = null;
    if (!ok) { this.toast('Preghiera interrotta: per ricevere l\'Aura arriva fino all\'Amen.', 2600); return; }
    st.stats.prayers++;
    audio.candle();
    if (n >= max) {
      st.changeHappiness(1, 'Preghiera');
      this.toast(madonna ? 'Amen. Oggi hai già ricevuto l\'Aura dalla Madonna: torna domani.' : 'Amen. Oggi hai già ricevuto l\'Aura dal Crocifisso: torna domani.', 3200);
      return;
    }
    st.daily[key] = { day: this.day, n: n + 1 };
    st.changeAura(PENALTIES.statuePrayerAura, madonna ? 'Hai recitato l\'Ave Maria davanti alla Madonna' : 'Hai recitato il Padre Nostro davanti al Crocifisso', true);
    st.changeHappiness(2, 'Preghiera');
    this.toast(`Amen. (+${PENALTIES.statuePrayerAura} Aura · ${n + 1}/${max} oggi)`, 3000);
  }

  /** Candela votiva dall'inventario: la posi e la accendi nella zona delle candele (+1 Aura, max 5 al giorno). */
  lightVotiveCandle() {
    const st = this.state;
    this.markChurchVisit();
    if (!st.has('candela')) {
      this.toast(`Non hai candele votive: comprale al minimarket (${formatMoney(ITEMS.candela.price)}) o riscatta la ricompensa del Livello 1 Aura.`, 3400);
      return;
    }
    const today = st.daily.candleDay === this.day ? st.daily.candleCount || 0 : 0;
    if (!this.interior.lightCandle || !this.interior.lightCandle()) { this.toast('Il ripiano delle candele è pieno.', 2000); return; }
    st.removeItem('candela', 1);
    st.daily.candleDay = this.day;
    st.daily.candleCount = today + 1;
    audio.candle();
    if (today < 5) {
      st.changeAura(1, 'Hai acceso una candela votiva', true);
      this.toast('Accendi una candela votiva per i tuoi genitori. (+1 Aura)', 2600);
    } else {
      this.toast('Accendi un\'altra candela. (Oggi hai già ricevuto il massimo di Aura dalle candele)', 3000);
    }
  }

  attendMass() {
    const st = this.state;
    this.markChurchVisit();
    if (st.daily.mass === this.day) { this.toast('Hai già partecipato alla Messa oggi. Torna domani.', 2600); return; }
    if (!this.pewSeat) { this.toast('Per partecipare alla Messa siediti in un banco.', 2400); return; }
    audio.churchBells();
    audio.choir(8);
    const info = dayInfo(this.today());
    this.action = {
      t: 0, dur: 8, text: info.red ? `Santa Messa · ${info.feast || 'Domenica'}` : 'Partecipi alla Santa Messa…',
      onDone: () => {
        st.daily.mass = this.day;
        st.stats.prayers++;
        const bonus = info.red ? 5 : 0;
        st.changeAura(2 + bonus, info.red ? `Messa nel giorno festivo: ${info.feast || 'Domenica'}` : 'Hai partecipato alla Santa Messa');
        audio.confirm();
        this.toast(info.red
          ? `Messa solenne (${info.feast || 'Domenica'}): +2 Aura e +5 Aura extra per il giorno in rosso!`
          : 'La Messa ti ha riempito il cuore. (+2 Aura)', 3600);
      },
    };
    audio.voice(false, 14);
  }

  confessLabel() {
    return this.state.daily.confession === this.day ? 'confessarti (oggi l\'hai già fatto)' : `confessarti (Atto di dolore, +${PENALTIES.confessionAura} Aura)`;
  }

  /** Confessione: davanti al confessionale si recita l'Atto di dolore (testo e voce maschile), +3 Aura una volta al giorno. */
  async confess() {
    if (this.action || this.prayers.active || this.inferno) return;
    const st = this.state;
    this.markChurchVisit();
    if (st.daily.confession === this.day) { this.toast('Ti sei già confessato oggi: torna domani.', 2400); return; }
    this.player.workState = 'pray';
    audio.voice(false, 6);
    const ok = await this.prayers.recite(['attoDiDolore'], { heading: 'Confessione · davanti al confessionale' });
    if (this.disposed) return;
    this.player.workState = null;
    if (!ok) { this.toast('Confessione interrotta: recita l\'Atto di dolore fino in fondo per ricevere l\'assoluzione.', 3000); return; }
    st.daily.confession = this.day;
    st.stats.confessions = (st.stats.confessions || 0) + 1;
    st.changeAura(PENALTIES.confessionAura, 'Ti sei confessato recitando l\'Atto di dolore', true);
    st.changeHappiness(3, 'Confessione');
    audio.confirm();
    const penance = st.stats.badDeeds > st.stats.goodDeeds ? 'Penitenza: dieci Ave Maria e una buona azione al giorno.' : 'Penitenza: un Padre Nostro per i tuoi genitori.';
    this.dialogs.message('Confessione', `Don Michele: «Io ti assolvo dai tuoi peccati, nel nome del Padre, del Figlio e dello Spirito Santo. Va' in pace.» ${penance} (+${PENALTIES.confessionAura} Aura)`);
  }

  /* ---------- Cimitero: Viale degli Illustri ---------- */
  /** Scheda della tomba di un personaggio famoso: nome, anni, ruolo, breve biografia e luogo di sepoltura reale. */
  readFamousGrave(fg) {
    if (this.action || this.prayers.active || this.inferno) return;
    this.player.setPosition(fg.px, 0.05, fg.pz, fg.facing);
    audio.click();
    this.dialogs.famousGrave(fg.grave);
  }

  /* ---------- Cimitero: fiori e tre «L'eterno riposo» sulla tomba dei genitori ---------- */
  graveLabel() {
    const st = this.state;
    const done = st.cemetery.week === weekKey(this.day, this.today());
    const flower = Object.keys(ITEMS).find((id) => ITEMS[id].flower && st.has(id));
    if (done) return 'fermarti in silenzio davanti alla tomba di mamma e papà (questa settimana hai già pregato)';
    return flower ? `posare i fiori e recitare tre «L'eterno riposo» per mamma e papà (+${PENALTIES.graveAura} Aura)` : 'pregare sulla tomba di mamma e papà (porta dei fiori dal fiorista)';
  }

  async visitParentsGrave() {
    if (this.action || this.prayers.active || this.inferno) return;
    const st = this.state;
    const tomb = this.world.cemetery.tomb;
    const wk = weekKey(this.day, this.today());
    const flower = Object.keys(ITEMS).find((id) => ITEMS[id].flower && st.has(id));
    this.player.setPosition(tomb.px, 0.05, tomb.pz, tomb.facing);
    if (st.cemetery.week === wk) {
      this.player.workState = 'pray';
      this.action = {
        t: 0, dur: 4, text: 'Resti in silenzio davanti alla tomba di mamma e papà…',
        onDone: () => { this.player.workState = null; st.changeHappiness(1, 'Ricordo dei genitori'); this.toast('Questa settimana hai già pregato per loro: torna la prossima settimana con dei fiori.', 3200); },
      };
      return;
    }
    if (!flower) {
      this.toast('Porta dei fiori per mamma e papà: li trovi dal Fiorista (✿ sulla mappa).', 3200);
      return;
    }
    // Posa i fiori nei vasi, poi tre «L'eterno riposo» in ginocchio
    st.removeItem(flower, 1);
    st.cemetery.flowers = flower;
    this.world.cemetery.setFlowers(flower);
    audio.candle();
    this.player.workState = 'pray';
    const ok = await this.prayers.recite(['eternoRiposo', 'eternoRiposo', 'eternoRiposo'], { heading: 'Sulla tomba di mamma e papà' });
    if (this.disposed) return;
    this.player.workState = null;
    if (!ok) { this.toast('Hai posato i fiori. Recita le tre preghiere fino all\'Amen per ricevere l\'Aura.', 3200); return; }
    st.cemetery.week = wk;
    st.stats.prayers++;
    st.changeAura(PENALTIES.graveAura, 'Hai pregato con i fiori sulla tomba di mamma e papà', true);
    st.changeHappiness(6, 'Hai portato i fiori ai tuoi genitori');
    audio.churchBells(1);
    this.toast(`Amen. Senti mamma e papà vicini, nel tuo cuore. (+${PENALTIES.graveAura} Aura)`, 3800);
    this.autosaver.saveNow();
  }

  /* ---------- Napoli: murales di Maradona e Cristo Velato ---------- */
  admireMural() {
    const st = this.state;
    if (st.daily.mural === this.day) { this.toast('«D10S» — il murales che tutta Napoli ama.', 2400); return; }
    st.daily.mural = this.day;
    st.changeHappiness(3, 'Hai ammirato il murales di Maradona');
    audio.cheer();
    this.toast('Il murales di Maradona: tifosi, festoni azzurri e lumini. Napoli non dimentica il suo 10. (+Felicità)', 3800);
  }

  /** «Anima di Cristo» davanti al Cristo Velato: testo completo e voce maschile, +2 Aura una volta al giorno. */
  async prayAnimaChristi(place) {
    if (this.action || this.prayers.active || this.inferno) return;
    const st = this.state;
    if (place) place();
    this.player.workState = 'pray';
    const ok = await this.prayers.recite(['animaDiCristo'], { heading: 'Cappella Sansevero · davanti al Cristo Velato' });
    if (this.disposed) return;
    this.player.workState = null;
    if (!ok) { this.toast('Preghiera interrotta: per ricevere l\'Aura arriva fino all\'Amen.', 2600); return; }
    st.stats.prayers++;
    if (st.daily.animaChristi === this.day) { st.changeHappiness(1, 'Preghiera'); this.toast('Amen. Oggi hai già ricevuto l\'Aura qui: torna domani.', 2800); return; }
    st.daily.animaChristi = this.day;
    st.changeAura(PENALTIES.animaChristiAura, 'Hai recitato l\'Anima di Cristo davanti al Cristo Velato', true);
    st.changeHappiness(3, 'Preghiera davanti al Cristo Velato');
    audio.choir(3);
    this.toast(`Amen. Il velo di marmo sembra respirare. (+${PENALTIES.animaChristiAura} Aura)`, 3200);
  }

  /** Fuma una sigaretta: −1 salute, un po' di fumo e un attimo di pausa (l'Aura si perde al momento dell'acquisto). */
  smokeCigarette(id) {
    const st = this.state;
    if (this.action || this.driving) return this.driving ? 'Non fumare mentre guidi.' : '';
    st.removeItem(id, 1);
    st.stats.smoked = (st.stats.smoked || 0) + 1;
    this.player.workState = 'smoke';
    this.puffSmoke(5);
    this.action = {
      t: 0, dur: 5, text: 'Fumi una sigaretta…',
      onDone: () => {
        this.player.workState = null;
        st.damage(2);
        st.restoreStamina(-15);
        st.changeHappiness(1, 'Pausa sigaretta');
      },
    };
    return 'Accendi una sigaretta. Il fumo fa male: −2 salute, meno fiato per correre.';
  }

  /** Sbuffi di fumo grigio che salgono dalla testa (sprite temporanee, nessuna luce). */
  puffSmoke(seconds) {
    const tex = this._smokeTex || (this._smokeTex = (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d');
      const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30);
      gr.addColorStop(0, 'rgba(220,220,220,0.8)'); gr.addColorStop(1, 'rgba(200,200,200,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      return new THREE.CanvasTexture(c);
    })());
    const group = new THREE.Group();
    this.scene.add(group);
    const puffs = [];
    for (let i = 0; i < 14; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 }));
      group.add(s);
      puffs.push({ s, delay: (i / 14) * seconds, life: 2.2 });
    }
    const start = performance.now();
    const tick = () => {
      if (this.disposed) return;
      const t = (performance.now() - start) / 1000;
      const head = this.player.mesh.userData.head.getWorldPosition(new THREE.Vector3());
      let alive = false;
      for (const p of puffs) {
        const a = t - p.delay;
        if (a < 0) { alive = true; continue; }
        if (a > p.life) { p.s.visible = false; continue; }
        alive = true;
        if (!p.origin) p.origin = head.clone().add(new THREE.Vector3(Math.sin(this.player.facing) * 0.15, 0, Math.cos(this.player.facing) * 0.15));
        const k = a / p.life;
        p.s.position.copy(p.origin).add(new THREE.Vector3(Math.sin(a * 2) * 0.1, k * 0.9, 0));
        p.s.scale.setScalar(0.12 + k * 0.5);
        p.s.material.opacity = 0.55 * (1 - k);
      }
      if (alive) requestAnimationFrame(tick);
      else { this.scene.remove(group); group.traverse((o) => { if (o.material) o.material.dispose(); }); }
    };
    requestAnimationFrame(tick);
  }

  /* ---------- Inferno a 0 Aura ---------- */
  /** Le fiamme partono solo quando non c'è altro in corso (gare, preghiere, dissolvenze, Paradiso). */
  canStartInferno() {
    if (this.transitioning || this.paradise || this.action || this.drinking || this.knockdown) return false;
    if (this.openUis.has('sport') || this.openUis.has('prayer') || this.prayers.active) return false;
    if (this.openUis.has('journey') || this.openUis.has('race') || (this.railway && this.railway.trip)) return false;
    if (this.taxi && this.taxi.car && (this.taxi.riding || this.taxi.state === 'boarded')) return false;
    if (this.hospital && this.hospital.seq != null) return false;
    return true;
  }

  async startInferno() {
    if (this.inferno) return;
    this.inferno = new InfernoScene(this);
    try {
      await this.inferno.run();
    } catch (e) {
      console.error('[Inferno] errore', e);
      if (this.inferno) this.inferno.abort();
      this.state.aura = Math.max(this.state.aura, 20);
    }
    this.inferno = null;
  }

  async paradisePreview() {
    if (this.transitioning) return;
    this.transitioning = true;
    audio.confirm();
    await fadeTo(0.85, 1.4, '#fff');
    if (this.disposed) return;
    await this.showCaption(`Livello Aura ${this.state.auraLevel}`, 'Intravedi la luce del Paradiso',
      `Senti la voce di mamma e papà, lontana. Raggiungi il Livello ${PARADISE_LEVEL} per incontrare Gesù e rivivere i tuoi ricordi.`, 3600);
    await fadeTo(0, 1.4);
    this.transitioning = false;
  }

  /* ---------- Case nei quartieri residenziali ---------- */
  houseDoor(door) {
    this.dialogs.houseForSale(door, {
      onBuy: () => { if (!this.guestBlocked('buyhouse')) this.buyHouse(door); },
      onVisit: () => this.enterBuilding(door),
    });
  }

  buyHouse(door) {
    const st = this.state;
    if (!st.houses.includes(door.house.id)) st.houses.push(door.house.id);
    st.changeHappiness(15, `Hai comprato ${door.house.kind === 'villetta' ? 'una villetta' : 'una casa'}`);
    this.markHouseOwned(door);
    this.toast(`Congratulazioni! ${door.name} è tua: puoi dormirci e consultare il calendario.`, 4000);
    setTimeout(() => { if (!this.disposed) this.autosaver.saveNow(); }, 500);
  }

  markHouseOwned(door) {
    if (door.saleSign) door.saleSign.visible = false;
    door.name = door.house.kind === 'villetta' ? 'La tua villetta' : 'La tua casa';
  }

  nearestNpcForGift() {
    if (this.interior) return null;
    const f = this.player.feet;
    return this.npcs.nearest(f.x, f.z, 3);
  }

  /** Ultimo ringraziamento ricevuto (proporzionato al dono appena fatto). */
  thanks() {
    return this.lastThanks || this.npcs.thanksLine();
  }

  onDonate(npc, gift) {
    const st = this.state;
    const homeless = npc.kind === 'homeless';
    st.stats.donations++;
    let aura = 0;
    let reason = '';
    let value = 0; // valore del dono in Euro (per l'entusiasmo del ringraziamento)
    let exact = false;
    if (gift.kind === 'money') {
      st.stats.donatedMoney += gift.amount;
      value = gift.amount;
      // Elemosina ai senzatetto: 0,1 Aura per ogni Euro (es. € 2 = +0,2 Aura); ai passanti un po' meno
      aura = Math.round(gift.amount * (homeless ? 0.1 : 0.04) * 100) / 100;
      exact = true;
      reason = `Hai donato ${formatMoney(gift.amount)} a ${npc.name}`;
    } else if (gift.kind === 'item') {
      const big = ['sacco_a_pelo', 'tenda', 'coperta'].includes(gift.id);
      aura = big ? 3 : 1.5;
      value = itemInfo(gift.id).price || 5;
      reason = `Hai donato ${itemInfo(gift.id).name} a ${npc.name}`;
      if (homeless && big) {
        st.homelessGifts[npc.id] = { ...(st.homelessGifts[npc.id] || {}), [gift.id]: true };
        this.npcs.refreshGifts(npc);
      }
    } else if (gift.kind === 'cloth') {
      aura = 1.5;
      value = 40;
      reason = `Hai donato dei vestiti a ${npc.name}`;
    } else if (gift.kind === 'vehicle') {
      const v = this.vehicles.list.find((x) => x.uid === gift.uid);
      if (v) {
        if (this.driving === v) this.exitVehicle();
        audio.engineStop(v.uid);
        this.vehicles.remove(v);
      }
      aura = 8;
      value = 5000;
      reason = `Hai regalato un veicolo a ${npc.name}`;
    }
    st.changeAura(aura, reason + ' (opera di carità)', exact);
    const gained = exact ? aura : aura * 0.7;
    // Ringraziamento proporzionato al valore del dono (voce più lunga ed entusiasta)
    this.lastThanks = this.thanksFor(value, homeless);
    audio.voice(npc.look && npc.look.sex === 'f', Math.min(16, 5 + Math.round(Math.log2(value + 1) * 1.5)));
    if (value >= 100) audio.cheer();
    this.toast(`${npc.name}: «${this.lastThanks}» (+${gained.toFixed(1)} Aura)`, 3200);
  }

  /** Frase di ringraziamento in base al valore del dono. */
  thanksFor(value, homeless = true) {
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    if (!homeless) return pick(['Grazie, sei gentile!', 'Oh, grazie mille!']);
    if (value < 5) return pick(['Grazie, ogni moneta aiuta.', 'Grazie, Dio ti benedica.', 'Grazie… almeno un caffè caldo.']);
    if (value < 20) return pick(['Grazie di cuore! Oggi potrò mangiare.', 'Che gentile… grazie davvero!', 'Grazie! Non me lo aspettavo.']);
    if (value < 100) return pick(['Non so come ringraziarti… sei un angelo!', 'Grazie infinite! Mi hai cambiato la settimana!', 'Che Dio ti benedica, fratello! Grazie, grazie!']);
    if (value < 1000) return pick(['Non ci posso credere… è tantissimo! Che il cielo ti protegga!', 'Mi viene da piangere… grazie, mi hai ridato speranza!']);
    return pick(['Un regalo così?! Mi hai cambiato la vita! Non ti dimenticherò mai!', 'È un miracolo! Grazie, grazie, grazie dal profondo del cuore!']);
  }

  /* ---------- Inventario ---------- */
  useItem(id) {
    const st = this.state;
    const it = ITEMS[id];
    if (!it || !st.has(id)) return '';
    if (it.cat === 'cibo') {
      st.removeItem(id, 1);
      st.heal(it.heal || 0);
      if (it.stamina) st.restoreStamina(it.stamina);
      // Il cibo buono mette di buon umore (più è sostanzioso, più fa piacere)
      st.changeHappiness(Math.max(0.5, Math.min(4, (it.heal || 0) / 6)) + (it.happy || 0), it.happy ? `Un dolce: ${it.name}` : `Hai mangiato: ${it.name}`);
      if (['acqua', 'caffe'].includes(id)) audio.drink(); else audio.eat();
      return `Hai consumato: ${it.name} (+${it.heal || 0} salute${it.stamina ? `, +${it.stamina} stamina` : ''}).`;
    }
    if (it.cat === 'illegali') {
      st.removeItem(id, 1);
      st.high = Math.min(220, st.high + (it.high || 60));
      // La sostanza più pesante in corpo decide intensità visiva, sbandate e burrone
      const cur = ITEMS[st.highDrug];
      if (!cur || (it.power || 0) >= (cur.power || 0) || st.high <= (it.high || 60)) st.highDrug = id;
      st.stats.drugs++;
      st.changeAura(-PENALTIES.substanceAura, `Hai assunto sostanze illegali (${it.name})`);
      st.changeHappiness(3, 'Euforia artificiale');
      audio.drugs();
      return `${it.name}: tutto inizia a girare e a cambiare colore… Non metterti alla guida!`;
    }
    if (it.fuelCan) return this.petrol.pourCan(id);
    if (it.smoke) return this.smokeCigarette(id);
    if (it.cat === 'medicinali') {
      if (st.health >= st.maxHealth - 0.5) return 'Sei già in piena salute.';
      st.removeItem(id, 1);
      this.healOverTime = { total: it.heal, remaining: it.heal, t: 0, name: it.name };
      if (it.stamina) st.restoreStamina(it.stamina);
      audio.pills();
      return `${it.name}: la salute si ripristina in 3 secondi.`;
    }
    return '';
  }

  refreshOutfit() {
    this.player.setOutfit(this.state.outfit);
    this.player.updateHeld(this.state.equipped);
  }

  /* ---------- Veicoli ---------- */
  ownedVehicles() {
    const gd = this.garage ? this.garage.door : null;
    // Solo i veicoli tuoi: quelli rubati non compaiono nel garage del telefono né sulla mappa come tuoi
    return this.vehicles.list
      .filter((v) => v.owner === 'player')
      .map((v) => {
        const inG = v.inGarage && gd;
        return {
          uid: v.uid, name: v.name, inGarage: v.inGarage, health: v.health, kind: v.kind, rental: !!v.rental, model: v.model,
          fuel: v.usesFuel ? Math.round(v.fuel) : null,
          x: inG ? gd.x : v.body.position.x, z: inG ? gd.z : v.body.position.z,
        };
      });
  }

  /** Si accovaccia accanto alla portiera e armeggia con il cacciavite (animazione di scasso). */
  crouchAtDoor(v) {
    const ex = v.exitPoint();
    const p = v.body.position;
    this.player.setPosition(ex.x, this.player.feet.y, ex.z, Math.atan2(p.x - ex.x, p.z - ex.z));
    this.player.setHeld('screwdriver');
    this.player.workState = 'tinker';
    this.player.aiming = false;
    audio.screwdriver();
  }

  forceVehicle(v) {
    this.crouchAtDoor(v);
    this.action = {
      t: 0, dur: 3.2, text: `Forzi la serratura di ${v.name}…`,
      onDone: () => {
        this.player.workState = null;
        this.player.updateHeld(this.state.equipped);
        v.owner = 'stolen';
        this.state.stats.stolenVehicles++;
        this.state.changeAura(-THEFT_AURA, 'Hai rubato un veicolo (7° comandamento: non rubare)');
        audio.carAlarm(6);
        this.toast(`Serratura forzata: scatta l'antifurto! (−${THEFT_AURA} Aura)`, 2400);
        this.witness.crime(3, 'Furto di veicolo', { noise: ALARM_NOISE });
        this.mountVehicle(v);
      },
    };
  }

  /** Scasso della portiera per frugare nell'abitacolo: soldi o oggetti, antifurto e polizia. */
  lootVehicle(v) {
    this.crouchAtDoor(v);
    this.action = {
      t: 0, dur: 4.5, text: `Scassini la portiera di ${v.name} e frughi dentro…`,
      onDone: () => {
        this.player.workState = null;
        this.player.updateHeld(this.state.equipped);
        v.looted = true;
        const st = this.state;
        let found;
        if (Math.random() < 0.7) {
          const cash = 20 + Math.round(Math.random() * 16) * 10;
          st.cash += cash;
          found = formatMoney(cash);
          audio.cash();
        } else {
          const id = LOOT_ITEMS[Math.floor(Math.random() * LOOT_ITEMS.length)];
          st.addItem(id, 1);
          found = itemInfo(id).name;
        }
        st.stats.robberies++;
        st.changeAura(-THEFT_AURA, 'Hai rubato da un\'auto (7° comandamento: non rubare)');
        audio.carAlarm(5);
        this.toast(`Hai trovato: ${found}. Scatta l'antifurto! (−${THEFT_AURA} Aura)`, 3000);
        this.witness.crime(2, 'Furto in auto', { noise: ALARM_NOISE });
      },
    };
  }

  /** Rapina al bancomat con la motosega: scintille, rumore assordante, contanti e 3 stelle. */
  robAtm(atm) {
    const f = this.player.feet;
    this.player.facing = Math.atan2(atm.mx - f.x, atm.mz - f.z);
    this.player.aiming = false;
    const sparks = setInterval(() => {
      if (this.disposed) return;
      audio.grind();
      const p = new THREE.Vector3(atm.mx + (Math.random() - 0.5) * 0.5, 1.1 + Math.random() * 0.6, atm.mz);
      this.vehicles.smoke.emit(p, 0, true);
    }, 250);
    this.action = {
      t: 0, dur: 6, text: 'Tagli la cassaforte del bancomat con la motosega…', chainsaw: true,
      onDone: () => {
        clearInterval(sparks);
        const st = this.state;
        const cash = PENALTIES.atmRobbery; // € 3.000 dalla cassaforte
        st.cash += cash;
        st.stats.robberies++;
        atm.robbedDay = this.day;
        atm.screen.visible = false;
        atm.group.rotation.z = 0.12;
        audio.cash();
        audio.carAlarm(8);
        st.changeAura(-PENALTIES.atmRobberyAura, 'Hai rapinato un bancomat (7° comandamento: non rubare)');
        this.toast(`Hai preso ${formatMoney(cash)} dal bancomat! Scatta l'allarme… (−${PENALTIES.atmRobberyAura} Aura)`, 3400);
        this.witness.crime(3, 'Rapina al bancomat', { noise: CHAINSAW_NOISE });
      },
      onCancel: () => clearInterval(sparks),
    };
  }

  /** Soccorrere una persona a terra: si rialza e ringrazia. */
  helpDowned(npc) {
    npc.downT = 0.01;
    this.state.changeAura(1, `Hai soccorso ${npc.name}`);
    audio.voice(npc.look && npc.look.sex === 'f', 6);
    this.toast(`${npc.name}: «Grazie… mi hai salvato.» (+1 Aura)`, 2600);
  }

  /* ---------- Concessionario (usato) e officina ---------- */
  vehicleSellPrice(v) {
    const m = VEHICLE_MODELS[v.model];
    const base = m ? m.price : 5000;
    return Math.max(50, Math.round((base * 0.55 * (0.3 + 0.7 * v.health / 100)) / 10) * 10);
  }

  sellVehicle(v) {
    const price = this.vehicleSellPrice(v);
    if (this.driving === v) this.exitVehicle();
    audio.engineStop(v.uid);
    this.vehicles.remove(v);
    this.state.cash += price;
    this.state.vehicles = this.vehicles.serializeOwned();
    this.toast(`Hai venduto ${v.name} per ${formatMoney(price)}.`, 2600);
    setTimeout(() => { if (!this.disposed) this.autosaver.saveNow(); }, 400);
  }

  /**
   * Ricovero dopo un incidente o uno svenimento: il veicolo che stavi usando viene parcheggiato subito fuori
   * dall'ingresso dell'ospedale, accostato al marciapiede nel senso di marcia (con i danni che ha: se è in panne
   * lo ripara il meccanico dell'Officina, ovunque sia parcheggiato). Ritorna { name, broken } oppure null.
   */
  parkAtHospital(v) {
    if (!v || !this.vehicles.list.includes(v) || v.inGarage) return null;
    if (v.owner !== 'player' && v.owner !== 'stolen') return null; // mezzi da gara, della polizia o del traffico: no
    const spot = this.hospitalParkingSpot(v);
    if (!spot) return null;
    if (this.driving === v) this.exitVehicle();
    v.crash = null;
    v.fallen = false;
    v.wheelie = v.stoppie = v.wheelieVel = v.stoppieVel = 0;
    v.makeDynamic();
    v.teleport(spot.x, spot.z, spot.heading, 0);
    v.settle = 0;
    v.mesh.visible = !this.interior;
    if (this.lastRide && this.lastRide.v === v) this.lastRide = null;
    this.state.vehicles = this.vehicles.serializeOwned();
    return { name: v.name, broken: v.broken };
  }

  /** Posto libero accanto al marciapiede davanti all'ingresso dell'ospedale (corsia di destra, nel senso di marcia). */
  hospitalParkingSpot(v) {
    const door = this.hospital.door;
    if (!door) return null;
    const nx = door.nx || 0, nz = door.nz || 0;
    // Asse della strada davanti alla porta: la linea della griglia oltre l'isolato, nella direzione della facciata
    const cellOf = (c) => Math.floor((c + HALF) / CELL);
    const off = BLOCK / 2 + 1.4; // come le auto parcheggiate della città
    let x, z;
    if (Math.abs(nz) >= Math.abs(nx)) {
      const cz = -HALF + cellOf(door.z) * CELL + CELL / 2;
      x = door.x; z = cz + Math.sign(nz || 1) * off;
    } else {
      const cx = -HALF + cellOf(door.x) * CELL + CELL / 2;
      x = cx + Math.sign(nx) * off; z = door.z;
    }
    const heading = Math.atan2(-nz, nx); // corsia vicina al marciapiede: senso di marcia con il marciapiede a destra
    const along = { x: Math.sin(heading), z: Math.cos(heading) };
    const others = [...this.vehicles.list, ...this.police.cars];
    for (const k of [0, 6.5, -6.5, 13, -13, 19.5, -19.5]) {
      const px = x + along.x * k, pz = z + along.z * k;
      const busy = others.some((o) => o !== v && o.active && Math.hypot(o.body.position.x - px, o.body.position.z - pz) < 4.2);
      if (!busy) return { x: px, z: pz, heading };
    }
    return { x, z, heading };
  }

  /** Ritiro dall'officina: il veicolo riparato compare sulla strada davanti all'officina. */
  redeemImpounded(index) {
    const t = this.state.impound[index];
    if (!t) return;
    this.state.impound.splice(index, 1);
    // Ancora sul carro attrezzi (in viaggio verso l'officina): il carro lo consegna adesso
    if (this.tow) this.tow.handOver(t.uid);
    const ws = this.world.doors.find((d) => d.type === 'workshop');
    const spot = ws ? { x: ws.x + 6, z: ws.z + ws.nz * 6.5, heading: Math.PI / 2 } : { ...this.world.getSpawn(), heading: 0 };
    const v = this.vehicles.add({ model: t.model, color: t.color, x: spot.x, z: spot.z, heading: spot.heading, owner: 'player', uid: t.uid, tune: t.tune, health: 100, odo: t.odo });
    if (this.interior) v.mesh.visible = false;
    this.state.vehicles = this.vehicles.serializeOwned();
    this.state.changeHappiness(4, `Hai ritirato ${t.name} dall'officina`);
    this.autosaver.saveNow();
  }

  repairCost(v) {
    const m = VEHICLE_MODELS[v.model];
    const perPoint = (m ? m.price : 5000) / 2500 + 2;
    return Math.max(40, Math.round(((100 - v.health) * perPoint) / 5) * 5);
  }

  /** Fermato dalla polizia: arresto, multa e veicolo rubato restituito. */
  busted(how = null) {
    if (this.transitioning) return;
    const v = this.driving;
    if (v) {
      this.exitVehicle();
      if (v.owner === 'stolen') { v.owner = 'npc'; this.state.vehicles = this.vehicles.serializeOwned(); }
    }
    if (this.passenger.active) this.passenger.leave('silent'); // passeggero di un amico: giù dal mezzo
    const fine = Math.min(this.state.cash, SERVICE_PRICES.bustedFine * Math.max(1, this.police.stars));
    this.state.cash -= fine;
    this.police.clear(true);
    audio.siren(3);
    this.arrest(how === 'foot'
      ? `Ti hanno inseguito a piedi, ammanettato e caricato sulla volante. Multa: ${formatMoney(fine)}.`
      : `Gli agenti ti hanno fermato e ammanettato. Multa: ${formatMoney(fine)}.`);
  }

  /** Preso a piedi da un agente: mani dietro la schiena, manette, poi la volante ti porta in centrale. */
  cuffedByPolice(officer) {
    if (this.transitioning || this.action) return;
    const f = this.player.feet;
    officer.state = 'cuff';
    this.player.aiming = false;
    this.player.setHeld(null);
    this.player.facing = Math.atan2(f.x - officer.pos.x, f.z - officer.pos.z); // ti gira di spalle all'agente
    this.player.workState = 'give';
    audio.handcuffs();
    this.toast('Fermo! Un agente ti ha raggiunto e ti mette le manette…', 2400);
    this.action = {
      t: 0, dur: 2.2, text: 'Ti ammanettano e ti caricano sulla volante…',
      onDone: () => {
        this.player.workState = null;
        this.player.updateHeld(this.state.equipped);
        this.busted('foot');
      },
      onCancel: () => { this.player.workState = null; this.police.cuffing = false; },
    };
  }

  mountVehicle(v) {
    // Al chiuso si sale solo nel garage di casa o sul mezzo d'esame nel piazzale della Motorizzazione
    if (this.driving || (this.interior && !this.garage.inside && !(this.dmv && this.dmv.canMount(v)))) return;
    if (v.towed) { this.toast('Il veicolo è sul carro attrezzi: lo ritiri in officina.', 2600); return; }
    this.driving = v;
    v.occupied = true;
    v.fallen = false; // rialza la moto caduta
    v.makeDynamic();
    if (!v.spec.ride && this.radioIdx >= 0) this.applyRadio(v);
    this.player.setPhysicsEnabled(false);
    // Il telefono aperto resta in mano anche alla guida (gli altri oggetti vanno in tasca: vedi placeRider)
    this.player.phone = !!(this.tabMenu && this.tabMenu.phoneOpen);
    this.player.setHeld(this.player.phone ? 'phone' : null);
    this.cabinReveal = 0;
    this.rig.firstPerson = false;
    const tight = this.garage.inside; // nel garage di casa la camera resta vicina
    this.rig.maxDist = tight ? 6 : v.spec.ride ? 8 : 12;
    this.rig.targetDist = tight ? 4.5 : v.spec.ride ? 4.8 : 7.5;
    this.rig.height = v.spec.ride ? 1.6 : 1.3;
    this.rig.yaw = v.heading + Math.PI;
    this.player.aiming = false;
    v.setIndicator(0);
    this.placeRider();
    audio.door();
    if (v.broken) {
      audio.engineDie();
      this.toast(`${v.name} è in panne: il motore non parte. Serve il meccanico dell'Officina.`, 3200);
      return;
    }
    audio.engineIgnition(v.def.sound || v.kind);
    audio.engineStart(v.uid, v.def.sound || v.kind);
    const st = this.state;
    // I comandi del mezzo li mostra hints.js nel riquadro dei suggerimenti (tastiera o pulsanti touch)
    // Si può guidare anche senza patente, ma ai posti di blocco della polizia scatta il sequestro
    if (v.owner !== 'exam' && v.owner !== 'race') {
      const lic = licenseFor(st.licenses.held, v.model);
      if (!lic.ok && (this.noLicenseWarnT || 0) < this.elapsed) {
        this.noLicenseWarnT = this.elapsed + 90;
        const need = LICENSES[lic.need] ? LICENSES[lic.need].name : 'patente';
        setTimeout(() => {
          if (!this.disposed && this.driving === v) this.toast(`⚠ Non hai la ${need}${lic.auto ? ' per il cambio a marce' : ''}: ai posti di blocco della polizia rischi sequestro del mezzo, multa e una notte in carcere.`, 4600);
        }, 900);
      }
    }
  }

  /** Punto di discesa libero (lato guida, altrimenti lato opposto). */
  safeExitPoint(v) {
    const left = v.exitPoint();
    const p = v.body.position;
    const from = new CANNON.Vec3(p.x, 1.0, p.z);
    const ray = new CANNON.RaycastResult();
    const blocked = (pt) => {
      ray.reset();
      this.physics.raycastClosest(from, new CANNON.Vec3(pt.x, 1.0, pt.z), { collisionFilterMask: GROUPS.WORLD, skipBackfaces: true }, ray);
      return ray.hasHit;
    };
    if (!blocked(left)) return left;
    const right = { x: p.x * 2 - left.x, z: p.z * 2 - left.z, facing: left.facing };
    if (!blocked(right)) return right;
    const h = v.heading;
    return { x: p.x - Math.sin(h) * (v.spec.len / 2 + 0.8), z: p.z - Math.cos(h) * (v.spec.len / 2 + 0.8), facing: h };
  }

  exitVehicle() {
    const v = this.driving;
    if (!v) return;
    const ex = this.safeExitPoint(v);
    v.occupied = false;
    this.driving = null;
    this.lastRide = { v, time: this.elapsed }; // se poco dopo finisci in ospedale lo ritrovi parcheggiato lì davanti
    this.player.showHelmet(null); // il casco si toglie scendendo dalla sella
    audio.engineStop(v.uid);
    audio.door();
    this.hornOff();
    audio.hornStop();
    audio.radioStop();
    v.gear = 1;
    v.updateCockpit(false);
    if (this.player.mesh.userData.neck) this.player.mesh.userData.neck.visible = true;
    this.player.drivePose = null;
    v.setLights(0, false);
    v.setCabinReveal(0);
    this.cabinReveal = 0;
    this.highBeam = false;
    this.player.pedalPhase = null;
    this.player.rideSteer = 0;
    this.player.phoneFront = false;
    this.rig.firstPerson = false;
    this.player.setPose('auto');
    this.player.setPhysicsEnabled(true);
    this.player.setPosition(ex.x, this.interior ? 0.05 : 0.35, ex.z, ex.facing);
    this.player.updateHeld(this.state.equipped);
    // Sceso nel garage: il veicolo torna nel suo box (fermo e statico)
    if (this.garage.inside && v.inGarage) v.makeStatic();
    this.rig.maxDist = this.interior ? 4 : 10;
    this.rig.height = 1.55;
    this.rig.targetDist = Math.min(this.rig.targetDist, 5);
  }

  /** Bicicletta in un box del garage di casa alla prima partita (e ai salvataggi precedenti che non l'avevano). */
  giveStarterBike() {
    const st = this.state;
    if (st.starterBike || this.guest || this.abroad || !this.garage || !this.garage.door) return;
    st.starterBike = true;
    if (this.garage.freeBay() < 0) return;
    const v = this.vehicles.add({ model: 'bici', color: VEHICLE_MODELS.bici.colors[0], x: -9000, z: -9000, heading: 0, owner: 'player' });
    if (!this.garage.store(v)) { this.vehicles.remove(v); return; }
    st.vehicles = this.vehicles.serializeOwned();
    setTimeout(() => {
      if (!this.disposed) this.toast(`🚲 Nel garage di casa (box ${v.bay + 1}) ti aspetta una bicicletta: entra dalla serranda accanto alla porta (G sulla mappa).`, 5200);
    }, 7000);
  }

  /**
   * Veicolo acquistato (concessionari) o ricevuto in premio: va nel garage di casa (box libero); se il garage è pieno
   * o sei in un'altra città, ti aspetta in strada (davanti al rivenditore: opts.spot). opts.uid = identificativo del
   * mezzo esposto (stessa targa vista nella scheda). Nessuna attesa bloccante: il controllo torna subito al giocatore.
   */
  onPurchaseVehicle(model, color, opts = {}) {
    try {
      const v = this.vehicles.add({ model, color, x: -9000, z: -9000, heading: 0, owner: 'player', uid: opts.uid || undefined });
      this.state.changeHappiness(10, `Nuovo veicolo: ${v.name}`);
      // Consegna nel garage fisico di casa (box libero); se è pieno, in strada davanti alla serranda
      if (this.garage.door && this.garage.store(v)) {
        this.toast(`${v.name} consegnata nel garage di casa (box ${v.bay + 1}). Entra dalla serranda accanto alla porta di casa (G sulla mappa).`, 4600);
      } else {
        let spot = this.garage.door ? this.garage.streetSpot() : (opts.spot || this.world.dealerSpot || { ...this.world.getSpawn(), heading: 0 });
        // Se il punto è occupato da un altro veicolo, lo si sposta lungo la strada
        for (let tries = 0; tries < 6; tries++) {
          const busy = this.vehicles.list.some((x) => x !== v && x.active && Math.hypot(x.body.position.x - spot.x, x.body.position.z - spot.z) < 5);
          if (!busy) break;
          spot = { ...spot, x: spot.x + Math.sin(spot.heading) * 6, z: spot.z + Math.cos(spot.heading) * 6 };
        }
        v.teleport(spot.x, spot.z, spot.heading, 0);
        if (this.interior) v.mesh.visible = false;
        this.toast(this.abroad
          ? `${v.name} ti aspetta in strada davanti al rivenditore di ${this.city.city}. Il garage di casa è a ${this.homeCity.city}.`
          : `Il garage è pieno: ${v.name} ti aspetta in strada davanti a casa.`, 4200);
      }
      this.state.vehicles = this.vehicles.serializeOwned();
    } catch (e) {
      console.error('[Game] acquisto veicolo', e);
      this.toast('Il veicolo verrà consegnato a breve.');
    }
    // Salvataggio fuori dal gesto di acquisto, per non rallentare la ripresa del controllo
    setTimeout(() => { if (!this.disposed) this.autosaver.saveNow(); }, 600);
  }

  /* ---------- Telefono ---------- */
  /** Corsa in taxi stimata lungo le strade (€ 10-200, vedi TAXI_FARE e taxi.js). */
  taxiFare(door) {
    return this.taxi.estimate(door);
  }

  /** Destinazioni del taxi: piazza e porte della mappa (le case in vendita solo se sono tue). */
  taxiDestinations() {
    const st = this.state;
    const list = [this.plazaTaxiDoor()];
    if (this.world.station) list.push(this.world.station.taxiDoor);
    if (this.world.circuit) list.push(this.world.circuit.taxiDoor);
    if (this.world.fuel) for (const s of this.world.fuel.sites) list.push(s.taxiDoor);
    for (const d of this.world.doors) {
      if (d.active === false) continue; // casa di un amico non assegnata
      if (d.type === 'house' && (this.guest || !st.houses.includes(d.house.id))) continue;
      if (d.type === 'homegarage') continue;
      list.push(d);
    }
    // In ordine alfabetico (nella lingua del gioco), come la legenda della mappa
    return list.sort((a, b) => compareText(a.name, b.name));
  }

  /** Destinazione taxi "Piazza del Monumento" (ingresso sud della piazza). */
  plazaTaxiDoor() {
    const p = this.world.mapData.plaza || PLAZA;
    return { id: 'plaza', type: 'plaza', name: `Piazza del Monumento · ${p.label || ''}`.replace(/ · $/, ''), x: p.x, z: p.z + (p.half || PLAZA.half) - 4, nx: 0, nz: 1 };
  }

  phoneCall(id, tab) {
    const st = this.state;
    switch (id) {
      case 'priest': {
        let txt = 'Don Michele: «Figliolo, i tuoi genitori vegliano su di te. Fai del bene e un giorno li rivedrai.»';
        if (st.daily.momCall !== this.day) {
          st.daily.momCall = this.day;
          st.changeAura(1, 'Hai cercato conforto e consiglio dal parroco');
          txt += ' (+1 Aura)';
        }
        tab.call('⛪', 'Don Michele', txt);
        break;
      }
      case 'tow':
        // Soccorso stradale: dialogo con l'operatore, carro attrezzi che arriva, carica il mezzo e lo porta in officina
        this.tow.call(tab);
        break;
      case 'bank':
        tab.call('🏦', 'Banca', st.bank.account
          ? `Il saldo del tuo conto è ${formatMoney(st.bank.balance)}. Per prelievi usa un bancomat o lo sportello.`
          : 'Non risulta un conto a tuo nome. Passa in filiale per aprirlo e ritirare la carta.');
        break;
      case 'taxi':
        tab.phoneGo('taxi');
        break;
      case 'pizza': {
        const price = SERVICE_PRICES.pizzaDelivery;
        if (st.pay(price)) {
          this.deliveries.push({ t: 20, item: 'pizza_trancio', qty: 4, text: 'Il fattorino ti consegna la pizza: 4 tranci nell\'inventario.' });
          tab.call('🍕', 'Pizzeria Vesuvio', `Ordine ricevuto: una margherita intera (${formatMoney(price)}). Arriva tra 20 secondi ovunque tu sia!`);
        } else tab.call('🍕', 'Pizzeria Vesuvio', `Servono ${formatMoney(price)} in contanti per la consegna.`);
        break;
      }
      case 'police':
        tab.call('🚓', 'Polizia 112', 'Centrale operativa: «Nessuna emergenza in corso nella tua zona. Grazie per la segnalazione.»');
        break;
      case 'ambulance':
        tab.call('🚑', 'Ambulanza 118', st.health < st.maxHealth * 0.5
          ? 'Se ti senti male raggiungi l\'Ospedale (H sulla mappa) o usa un medicinale dall\'inventario.'
          : 'I tuoi parametri sembrano buoni. In caso di bisogno vai in Farmacia o all\'Ospedale.');
        audio.siren(3);
        break;
      default: break;
    }
  }

  /* =====================================================================
     Paradiso
     ===================================================================== */
  async enterParadise() {
    if (this.transitioning || this.paradise) return;
    this.transitioning = true;
    audio.confirm();
    await fadeTo(1, 1.6, '#fff');
    if (this.disposed) return;
    this.openUi('paradise');
    this.hud.hide();
    audio.stopAllLoops();
    this.paradise = new Paradise({ renderer: this.renderer, character: this.character, onExit: () => this.exitParadise() });
    this.paradise.resize(window.innerWidth, window.innerHeight);
    await fadeTo(0, 1.6);
    this.transitioning = false;
  }

  async exitParadise() {
    if (this.transitioning || !this.paradise) return;
    this.transitioning = true;
    await fadeTo(1, 1.2, '#fff');
    if (this.disposed) return;
    this.paradise.dispose();
    this.paradise = null;
    this.hud.show();
    this.applyAllSettings();
    await fadeTo(0, 1.2);
    this.transitioning = false;
    this.closeUi('paradise');
  }

  /* =====================================================================
     Ristorante, sonno, prigione, svenimento
     ===================================================================== */
  sitAt(seat) {
    this.player.setPhysicsEnabled(false);
    this.rig.firstPerson = false;
    const p = seat.seat.clone();
    p.y = seat.seat.y + 0.02 - this.player.mesh.userData.hipHeight;
    this.player.setPose('sit', p, seat.facing);
  }

  /** Il barbiere lavora (forbici e rasoio), poi il personaggio si alza con il nuovo look. */
  barberWork(pick, total) {
    const c = this.character;
    audio.scissors(4.5);
    if (pick.style === 'buzz' || pick.style === 'bald' || pick.beard !== !!c.beard) audio.clipper(3);
    this.action = {
      t: 0, dur: 5, text: 'Il barbiere è al lavoro…',
      onDone: () => {
        c.hairStyle = pick.style;
        c.hair = pick.color;
        c.beard = !!pick.beard;
        this.player.setOutfit(this.state.outfit);
        this.player.updateHeld(this.state.equipped);
        this.state.changeHappiness(5, 'Nuovo look dal barbiere');
        this.standUp();
        audio.confirm();
        this.toast(`Nuovo look! (−${formatMoney(total)}) Guardati allo specchio.`, 3000);
        this.autosaver.saveNow();
      },
    };
  }

  standUp() {
    const pos = this.player.posePosition ? this.player.posePosition.clone() : this.player.feet;
    const f = this.player.facing;
    this.player.setPose('auto');
    this.player.setPhysicsEnabled(true);
    this.player.setPosition(pos.x - Math.sin(f) * 0.8, 0.05, pos.z - Math.cos(f) * 0.8, f + Math.PI);
  }

  async showCaption(kicker, title, sub, ms) {
    $('bc-kicker').textContent = kicker;
    $('bc-title').textContent = title;
    $('bc-sub').textContent = sub || '';
    $('big-caption').classList.remove('hidden');
    await new Promise((r) => setTimeout(r, ms));
    $('big-caption').classList.add('hidden');
  }

  async sleep(data) {
    if (this.transitioning) return;
    if (this.guest) return this.guestRest(data);
    this.transitioning = true;
    this.rig.firstPerson = false;
    this.player.setPhysicsEnabled(false);
    this.player.setPose('lie', data.lie, data.facing);
    await new Promise((r) => setTimeout(r, 900));
    await fadeTo(1, 1.2, '#000');
    if (this.disposed) return;
    const slept = this.hour < SLEEP_WAKE_HOUR ? SLEEP_WAKE_HOUR - this.hour : 24 - this.hour + SLEEP_WAKE_HOUR;
    if (this.hour >= SLEEP_WAKE_HOUR) this.newDay();
    this.hour = SLEEP_WAKE_HOUR;
    const st = this.state;
    st.heal(st.maxHealth);
    st.stamina = st.maxStamina;
    st.exhausted = false;
    st.stats.nightsSlept++;
    st.drunk = 0;
    this.drunkView = 0;
    const ownBed = this.isOwnHome();
    st.changeHappiness(ownBed ? 6 : 3, ownBed ? 'Una bella dormita nel tuo letto' : 'Hai dormito');
    const info = dayInfo(this.today());
    await this.showCaption('Buonanotte', `${formatDate(this.today(), true)} · ore 07:00`,
      `Hai dormito ${Math.round(slept)} ore. Salute e stamina al massimo.${info.red ? ` Oggi è ${info.feast || 'domenica'}: c'è la Messa!` : ''}`, 2600);
    this.player.setPose('auto');
    this.player.setPhysicsEnabled(true);
    const it = this.interior ? this.interior.interactables.find((i) => i.action === 'sleep') : null;
    if (it) this.player.setPosition(it.x, (it.y || 0) + 0.02, it.z, data.facing);
    this.autosaver.saveNow();
    await fadeTo(0, 1.0);
    this.transitioning = false;
  }

  /**
   * Ospite: a letto ci si riposa (salute e stamina al massimo) ma l'ora resta quella dell'host, condivisa da tutta
   * la stanza; il calendario e il salvataggio restano i tuoi.
   */
  async guestRest(data) {
    this.transitioning = true;
    this.rig.firstPerson = false;
    this.player.setPhysicsEnabled(false);
    this.player.setPose('lie', data.lie, data.facing);
    await new Promise((r) => setTimeout(r, 900));
    await fadeTo(1, 1.0, '#000');
    if (this.disposed) return;
    const st = this.state;
    st.heal(st.maxHealth);
    st.stamina = st.maxStamina;
    st.exhausted = false;
    st.drunk = 0;
    this.drunkView = 0;
    st.changeHappiness(2, 'Un riposo a casa di un amico');
    await this.showCaption('Riposo', `ore ${this.clockText()}`,
      `Sei ospite nella città di ${multiplayer.hostName() || 'Host'}: l'ora segue quella dell'host. Salute e stamina al massimo.`, 2400);
    this.player.setPose('auto');
    this.player.setPhysicsEnabled(true);
    const it = this.interior ? this.interior.interactables.find((i) => i.action === 'sleep') : null;
    if (it) this.player.setPosition(it.x, (it.y || 0) + 0.02, it.z, data.facing);
    this.autosaver.saveNow();
    await fadeTo(0, 0.8);
    this.transitioning = false;
  }

  leaveInteriorImmediate() {
    if (!this.interior) return;
    const door = this.currentDoor;
    // Garage: se stavi guidando dentro, scendi; i veicoli tornano custoditi nei box
    if (this.garage.inside) {
      if (this.driving) this.exitVehicle();
      this.garage.deactivate();
    }
    if (this.restaurant) { this.restaurant.dispose(); this.restaurant = null; }
    this.pewSeat = null;
    if (this.hospital.seq == null) this.hospital.cleanup();
    if (this.workshop) {
      const onShift = this.workshop.onShift;
      this.workshop.dispose();
      this.workshop = null;
      if (onShift) this.toast('Sei uscito dall\'officina: turno terminato, ti sei tolto la tuta.', 2800);
    }
    if (this.sportsCenter) { this.sportsCenter.dispose(); this.sportsCenter = null; }
    if (this.musicQuiz) { this.musicQuiz.dispose(); this.musicQuiz = null; }
    if (this.arts) { this.arts.dispose(); this.arts = null; }
    if (this.hotelSvc) { this.hotelSvc.dispose(); this.hotelSvc = null; }
    if (this.showroom) { this.showroom.dispose(); this.showroom = null; }
    this.cameraOverride = null;
    this.player.workState = null;
    if (this.player.pose !== 'auto') { this.player.setPose('auto'); this.player.setPhysicsEnabled(true); }
    this.interior.dispose();
    this.interior = null;
    this.currentDoor = null;
    this.setOutdoorVisible(true);
    this.dayCycle.indoor = false;
    this.rig.collidables = this.world.collidables;
    this.rig.maxDist = 10;
    const spot = this.world.doorExitSpot(door);
    this.player.setPosition(spot.x, 0.2, spot.z, spot.facing);
  }

  async arrest(reason) {
    if (this.transitioning || this.disposed) return;
    this.transitioning = true;
    if (this.dialogs.isOpen) this.dialogs.close();
    if (this.convo.isOpen) this.convo.close();
    if (this.driving) this.exitVehicle();
    this.player.aiming = false;
    this.police.clear(true);
    await fadeTo(1, 1.0, '#000');
    if (this.disposed) return;
    const st = this.state;
    st.stats.arrests++;
    st.changeHappiness(-15, 'Una notte in prigione');
    this.leaveInteriorImmediate();
    const station = this.world.doors.find((d) => d.type === 'police');
    if (station) {
      const spot = this.world.doorExitSpot(station);
      this.player.setPosition(spot.x, 0.25, spot.z, spot.facing);
      this.rig.yaw = spot.facing;
    }
    this.newDay();
    this.hour = 8;
    st.stamina = st.maxStamina;
    await this.showCaption('Stazione di Polizia', 'Una notte in prigione', `${reason} Alle 8:00 gli agenti ti rilasciano davanti alla centrale.`, 3200);
    this.autosaver.saveNow();
    await fadeTo(0, 1.0);
    this.transitioning = false;
  }

  /** Svenimento: per salute a zero oppure per ubriachezza oltre il 50% (kind = 'drunk'). */
  async faint(kind = 'health') {
    if (this.transitioning) return;
    this.transitioning = true;
    const drunk = kind === 'drunk';
    // Veicolo che stavi usando (alla guida o appena sceso/caduto): lo ritrovi parcheggiato davanti all'ospedale
    const used = this.driving || (this.lastRide && this.elapsed - this.lastRide.time < 25 ? this.lastRide.v : null);
    if (this.driving) this.exitVehicle();
    if (this.convo.isOpen) this.convo.close();
    this.player.aiming = false;
    this.police.clear(true);
    if (drunk) {
      // Il personaggio crolla a terra prima del buio
      this.rig.firstPerson = false;
      const f = this.player.feet;
      this.player.setPhysicsEnabled(false);
      this.player.setPose('lie', new THREE.Vector3(f.x, f.y + 0.12, f.z), this.player.facing);
      audio.land(1.2);
      await new Promise((r) => setTimeout(r, 1400));
    }
    await fadeTo(1, 1.2, '#000');
    if (this.disposed) return;
    if (drunk) { this.player.setPose('auto'); this.player.setPhysicsEnabled(true); }
    const st = this.state;
    st.changeHappiness(-12, drunk ? 'Coma etilico' : 'Sei svenuto');
    if (drunk) {
      st.drunk = 0;
      this.drunkView = 0;
      st.changeAura(-10, 'Ti sei ubriacato fino a svenire');
    }
    this.hour = Math.min(23.5, this.hour + 6);
    const parked = this.parkAtHospital(used);
    // Ricovero: barella fino alla stanza, medico, ringraziamento, conto all'accettazione
    await this.hospital.admit({
      reason: drunk ? 'drunk' : 'faint',
      bill: SERVICE_PRICES.faintBill,
      title: drunk ? 'Coma etilico: l\'ambulanza ti porta in ospedale in barella…' : 'Sei svenuto: i paramedici ti portano in barella…',
      sub: drunk ? 'Coma etilico (−10 Aura)' : 'Sei svenuto',
    });
    this.announceParked(parked);
  }

  /** Avviso dopo il risveglio in ospedale: il tuo veicolo è parcheggiato qui fuori. */
  announceParked(parked) {
    if (!parked || this.disposed) return;
    setTimeout(() => {
      if (this.disposed) return;
      this.toast(parked.broken
        ? `${parked.name} è parcheggiato qui fuori, davanti all'ingresso dell'ospedale, ma è in panne: fallo riparare all'Officina (O sulla mappa).`
        : `${parked.name} è parcheggiato qui fuori, davanti all'ingresso dell'ospedale.`, 5200);
    }, 4500);
  }

  /* =====================================================================
     Sostanze illegali: effetto allucinogeno; alla guida → burrone e ospedale
     ===================================================================== */
  updateHigh(dt) {
    const st = this.state;
    if (st.high > 0) st.high = Math.max(0, st.high - dt);
    if (st.high <= 0) st.highDrug = null;
    // Ogni sostanza ha la sua intensità (power), il suo sbandamento (wobble) e il suo tempo prima del burrone (cliff)
    const drug = ITEMS[st.highDrug] || ITEMS.pillole;
    const power = drug.power ?? 1;
    // Intensità piena = power della sostanza (erba 0,45 … acido 1,6); svanisce negli ultimi 35 secondi
    const target = Math.min(1.6, Math.min(1, st.high / 35) * power);
    this.tripView += (target - this.tripView) * Math.min(1, dt * 0.8);
    this.highSteer = 0;
    if (this.driving && st.high > 0 && !this.cliffFall && !this.transitioning) {
      this.highDriveT += dt;
      // Sbandamento: lo sterzo devia da solo (più forte con le sostanze pesanti), poi l'eventuale burrone
      const ramp = Math.min(1, this.highDriveT / 1.5) * Math.min(1, st.high / 20);
      const e = this.elapsed;
      this.highSteer = (drug.wobble ?? 0.6) * ramp * (Math.sin(e * 2.3) * 0.6 + Math.sin(e * 5.7 + 1.3) * 0.4) * 1.3;
      if (drug.cliff != null && this.highDriveT > drug.cliff) this.cliffCrash();
    } else if (!this.driving) this.highDriveT = 0;
    if (this.cliffFall) {
      this.cliffFall.t += dt;
      const v = this.cliffFall.v;
      v.body.velocity.x = Math.sin(v.heading) * 16;
      v.body.velocity.z = Math.cos(v.heading) * 16;
      if (this.cliffFall.t > 2.4 && !this.cliffFall.done) {
        this.cliffFall.done = true;
        this.afterCliff();
      }
    }
  }

  /** Teletrasporto allucinato sul ciglio di un burrone: il mezzo precipita. */
  async cliffCrash() {
    if (this.cliffFall || this.transitioning) return;
    const v = this.driving;
    this.cliffFall = { t: 0, v, done: false };
    this.transitioning = true;
    audio.crash(0.6);
    await fadeTo(1, 0.25, '#ffffff');
    if (this.disposed) return;
    const s = LAKE_SPOT;
    const ground = this.world.getHeight(s.x, s.z);
    v.teleport(s.x, s.z, s.heading, 16);
    v.body.position.y = ground + 55;
    v.makeDynamic();
    this.rig.yaw = s.heading + Math.PI;
    this.rig.pitch = 0.35;
    this.cliffFall.t = 0;
    audio.scream(this.character.sex === 'f');
    await fadeTo(0, 0.25);
    this.toast('Ma dove sei finito?! Il vuoto sotto le ruote…', 2400);
  }

  async afterCliff() {
    const v = this.cliffFall.v;
    await fadeTo(1, 0.4, '#000');
    if (this.disposed) return;
    audio.crash(1.5);
    v.applyDamage(100);
    v.teleport(LAKE_SPOT.x, LAKE_SPOT.z, LAKE_SPOT.heading, 0);
    v.body.position.y = this.world.getHeight(LAKE_SPOT.x, LAKE_SPOT.z) + 0.3;
    this.cliffFall = null;
    this.highDriveT = 0;
    const st = this.state;
    st.high = 0;
    this.tripView = 0;
    st.health = Math.max(1, st.health * 0.3);
    st.changeAura(-15, 'Hai guidato sotto effetto di sostanze e sei precipitato');
    st.changeHappiness(-15, 'Precipitato nel burrone');
    this.transitioning = false;
    if (this.driving === v) this.exitVehicle();
    const parked = this.parkAtHospital(v);
    await this.hospital.admit({
      reason: 'cliff',
      bill: SERVICE_PRICES.faintBill,
      title: 'Sei precipitato nel burrone: l\'elisoccorso ti porta in ospedale…',
      sub: 'Ti risvegli in ospedale (−15 Aura)',
    });
    this.announceParked(parked);
  }

  /* =====================================================================
     Edifici
     ===================================================================== */
  setOutdoorVisible(v) {
    this.world.setVisible(v);
    this.npcs.setVisible(v);
    this.traffic.setVisible(v);
    for (const veh of this.vehicles.list) veh.mesh.visible = v && !veh.inGarage;
    this.police.setVisible(v);
    this.vehicles.smoke.setVisible(v);
    if (this.procession) this.procession.setVisible(v);
    if (this.taxi) this.taxi.setVisible(v);
    if (this.tow) this.tow.setVisible(v);
    if (this.checkpoint && this.checkpoint.cp) this.checkpoint.cp.group.visible = v;
  }

  /* =====================================================================
     Semafori: passaggio con il rosso (multa € 100 e −1 Aura; bici e monopattini esclusi)
     ===================================================================== */
  /**
   * Multa per il rosso: conta solo il passaggio sulla linea d'arresto di un incrocio con semaforo, entrando
   * verso il centro dell'incrocio dalla strada di quell'asse (chi svolta con il verde o attraversa l'incrocio
   * in uscita non viene multato). Il giallo è tollerato e il rosso deve essere acceso da almeno 1 secondo.
   */
  checkRedLight(dt) {
    this.redLightCooldown = Math.max(0, this.redLightCooldown - dt);
    const v = this.driving;
    const phase = this.world.trafficPhase;
    // In bicicletta (anche elettrica) non si prendono multe per il rosso
    if (!v || v.kind === 'bike' || v.kind === 'kick' || this.interior || this.racing.session || phase == null || phase < 0) { this.redLightPrev = null; return; }
    const p = v.body.position;
    const prev = this.redLightPrev;
    this.redLightPrev = { x: p.x, z: p.z };
    if (!prev || this.redLightCooldown > 0) return;
    // Un salto improvviso (teletrasporto, carro attrezzi) non è un passaggio
    if (Math.hypot(p.x - prev.x, p.z - prev.z) > 6) return;
    if (Math.hypot(v.body.velocity.x, v.body.velocity.z) < 2) return;
    const i = Math.round((p.x + HALF) / CELL), j = Math.round((p.z + HALF) / CELL);
    if (!isSignalized(i, j)) return;
    const ix = -HALF + i * CELL, iz = -HALF + j * CELL;
    const STOP = ROAD / 2 + 1.2; // linea d'arresto (come per il traffico)
    let axis = -1;
    // Asse nord-sud: sulla carreggiata della strada verticale, oltrepassando la linea verso il centro
    if (Math.abs(p.x - ix) < ROAD / 2 && ((prev.z < iz - STOP && p.z >= iz - STOP) || (prev.z > iz + STOP && p.z <= iz + STOP))) axis = 0;
    // Asse est-ovest
    else if (Math.abs(p.z - iz) < ROAD / 2 && ((prev.x < ix - STOP && p.x >= ix - STOP) || (prev.x > ix + STOP && p.x <= ix + STOP))) axis = 1;
    if (axis < 0) return;
    if (this.world.redSince(axis, this.elapsed) >= 1) this.redLightViolation();
  }

  redLightViolation() {
    const st = this.state;
    this.redLightCooldown = 4;
    st.cash -= PENALTIES.redLightFine; // multa addebitata subito (può andare in debito)
    st.changeAura(-PENALTIES.redLightAura, 'Sei passato con il semaforo rosso', true);
    st.changeHappiness(-2, 'Multa per il rosso');
    st.stats.redLights = (st.stats.redLights || 0) + 1;
    audio.error();
    audio.cameraFlash();
    // Lampo bianco dell'autovelox/T-red
    const flash = document.createElement('div');
    flash.className = 'cam-flash';
    document.body.appendChild(flash);
    setTimeout(() => flash.remove(), 700);
    this.toast(`📸 Sei passato con il rosso! Multa di ${formatMoney(PENALTIES.redLightFine)} e −${PENALTIES.redLightAura} Aura.`, 3600);
  }

  async enterBuilding(door) {
    if (this.transitioning || this.interior || this.driving) return;
    // Da ospite si entra nella casa dell'host e nelle case in vendita; il garage (veicoli dell'host) resta chiuso
    if (door.type === 'homegarage' && this.guestBlocked('garage')) return;
    this.transitioning = true;
    this.hud.hidePrompt();
    if (door.type === 'homegarage') audio.shutter(); else audio.door();
    await fadeTo(1, 0.35, '#000');
    if (this.disposed) return;
    if (!this.openInterior(door)) {
      this.transitioning = false;
      await fadeTo(0, 0.3);
      this.toast('Questo edificio è chiuso.');
      return;
    }
    const sp = this.interior.spawn;
    this.player.setPosition(sp.x, 0, sp.z, sp.facing);
    this.rig.yaw = 0;
    this.rig.pitch = 0.3;
    this.rig.targetDist = this.rig.dist = 3.2;
    await fadeTo(0, 0.45);
    this.transitioning = false;
    this.toast(door.name, 1600);
  }

  /**
   * Costruisce l'interno di una porta (senza dissolvenze) e ci "sposta" la scena: usato entrando a piedi
   * e dal garage quando entri guidando. Ritorna false se l'interno non si può costruire.
   */
  openInterior(door) {
    try {
      this.interior = new Interior({
        scene: this.scene,
        physics: this.physics,
        staticMaterial: this.world.staticMaterial,
        door,
        ctx: {
          familyId: this.family.id, city: this.city, seed: this.seed,
          houseTier: door.house ? door.house.tier : null, houseId: door.house ? door.house.id : null,
          // Domeniche e feste: chiese più affollate (da ospite il giorno dell'host)
          festive: this.festiveToday(),
          // Stadio: nome reale e squadre della città
          stadium: stadiumFor(this.city.id),
          // Casa benedetta a Pasqua: crocifisso e ramoscello d'ulivo
          blessed: door.type === 'home' && !!this.state.blessing.year,
          // Carrozza del treno: tipo di treno, classe, treno + volo
          journey: door.journey || null,
          // Ora del giorno: vista dalle finestre (Grand Hotel) e orologi della reception
          hour: this.hour,
        },
      });
    } catch (e) {
      console.error('[Game] impossibile costruire l\'interno', e);
      this.interior = null;
      return false;
    }
    this.currentDoor = door;
    if (this.convo.isOpen) this.convo.close();
    if (CHURCH_TYPES.includes(door.type)) { this.markChurchVisit(); audio.churchBells(2); }
    if (door.type === 'barber') setTimeout(() => audio.scissors(1.2), 600);
    if (door.type === 'restaurant' || door.type === 'pizzeria') this.restaurant = new RestaurantService(this, this.interior, door.type);
    if (door.type === 'workshop') this.workshop = new Workshop(this, this.interior);
    if (door.type === 'sports' || door.type === 'stadium') this.sportsCenter = new SportsCenter(this, this.interior, door.type);
    if (door.type === 'dance' || door.type === 'music') this.arts = new ArtsStudio(this, this.interior, door.type);
    // Laboratorio Musicale e aula computer: professore, classe e quiz di Tecnologia Musicale
    if (door.type === 'music' || door.type === 'quizroom') {
      try {
        this.musicQuiz = new MusicQuiz(this, this.interior, door.type);
      } catch (e) {
        console.error('[Game] quiz di Tecnologia Musicale', e);
        this.musicQuiz = null;
      }
    }
    if (door.type === 'hotel' && this.interior.hotel) this.hotelSvc = new HotelService(this, this.interior);
    // Concessionari a più piani: reception, schede dei veicoli, acquisti, scale e ascensore
    if (SHOWROOM_TYPES.includes(door.type) && this.interior.showroom) this.showroom = new ShowroomService(this, this.interior, door);
    // Valigia e armadio dei vestiti: solo a casa tua (in casa di un amico o in una casa in vendita restano chiusi)
    if (this.isOwnHome(door)) {
      if (this.interior.luggageMesh) {
        this.interior.luggageMesh.visible = !this.state.has('valigia') && !this.state.hotel.bag;
        const lug = this.interior.interactables.find((it) => it.action === 'luggage');
        if (lug) lug.label = () => this.homeLuggageLabel();
      }
    } else this.interior.interactables = this.interior.interactables.filter((it) => it.action !== 'luggage' && it.action !== 'wardrobe');
    this.player.aiming = false;
    this.setOutdoorVisible(false);
    if (door.type === 'homegarage') this.garage.activate();
    this.dayCycle.indoor = true;
    this.rig.collidables = this.interior.collidables;
    this.rig.maxDist = 4;
    this.dayCycle.update(this.hour, this.player.feet);
    this.renderer.compile(this.scene, this.camera);
    // Grand Hotel: foto della strada per le finestre della hall (durante la dissolvenza d'ingresso)
    if (door.type === 'hotel') this.portal.hotelOpened();
    return true;
  }

  /** Smonta l'interno corrente e riaccende la città, senza spostare il giocatore (uscita in auto dal garage). */
  closeInterior() {
    if (!this.interior) return;
    if (this.garage.inside) this.garage.deactivate();
    if (this.restaurant) { this.restaurant.dispose(); this.restaurant = null; }
    if (this.workshop) { this.workshop.dispose(); this.workshop = null; }
    if (this.sportsCenter) { this.sportsCenter.dispose(); this.sportsCenter = null; }
    if (this.musicQuiz) { this.musicQuiz.dispose(); this.musicQuiz = null; }
    if (this.arts) { this.arts.dispose(); this.arts = null; }
    if (this.hotelSvc) { this.hotelSvc.dispose(); this.hotelSvc = null; }
    if (this.showroom) { this.showroom.dispose(); this.showroom = null; }
    this.interior.dispose();
    this.interior = null;
    this.currentDoor = null;
    this.setOutdoorVisible(true);
    this.dayCycle.indoor = false;
    this.rig.collidables = this.world.collidables;
    this.rig.maxDist = 10;
  }

  /**
   * Valigia: la prendi (mano sinistra) o la lasci a casa tua (place 'home', angolo dell'ingresso) o sul portavaligie
   * della tua camera d'albergo (place 'hotel', state.hotel.bag). Si riprende solo da dove l'hai lasciata.
   */
  toggleLuggage(place = 'home') {
    const st = this.state;
    const hotel = place === 'hotel';
    if (st.has('valigia')) {
      st.removeItem('valigia', st.count('valigia'));
      if (hotel) st.hotel.bag = true;
      this.toast(hotel ? '🧳 Hai lasciato la valigia sul portavaligie della camera.' : '🧳 Hai lasciato la valigia a casa.', 2400);
    } else {
      if (hotel ? !st.hotel.bag : st.hotel.bag) return;
      if (hotel) st.hotel.bag = false;
      st.addItem('valigia', 1);
      this.toast('🧳 Hai preso la valigia: la porti nella mano sinistra. Sul treno la sistemi sulla cappelliera.', 3800);
    }
    audio.click();
    this.player.setLuggage(st.has('valigia'));
    if (this.interior && this.interior.luggageMesh) this.interior.luggageMesh.visible = !st.has('valigia') && !st.hotel.bag;
    if (this.hotelSvc) this.hotelSvc.syncBag();
  }

  /** Angolo della valigia a casa tua: la lasci, la prendi o niente (se l'hai lasciata in albergo). */
  homeLuggageLabel() {
    const st = this.state;
    if (st.has('valigia')) return 'lasciare qui la valigia';
    return st.hotel && st.hotel.bag ? null : 'prendere la valigia (bagaglio a mano)';
  }

  /** Dove puoi posare la valigia adesso (azione «Posa la valigia» dell'inventario): 'home', 'hotel' o null. */
  luggageSpot() {
    if (!this.interior || this.transitioning || !this.state.has('valigia')) return null;
    if (this.interior.luggageMesh && this.isOwnHome()) return 'home';
    if (this.hotelSvc && this.hotelSvc.inOwnSuite()) return 'hotel';
    return null;
  }

  /** Riga in più nella scheda di un oggetto dell'inventario (es. camera e check-out della chiave d'albergo). */
  itemExtraDesc(id) {
    if (id === 'biglietto_treno') {
      const t = this.state.ticket;
      if (!t) return '';
      return `${t.code} ${t.num} per ${getCity(t.to).city} · ore ${clockOf(t.dep)} · binario ${t.track + 1} · carrozza ${t.coach}, posto ${t.seat}`;
    }
    if (id === 'chiave_hotel') {
      const h = this.state.hotel;
      if (!h || !h.room) return '';
      if (this.railway && !this.railway.hotelValid(h)) return `Camera ${h.room} · soggiorno finito: riconsegna la chiave alla reception`;
      const r = hotelRoom(h.room);
      const left = h.from + h.nights - this.day;
      const out = left <= 0 ? 'check-out oggi alle 12:00' : left === 1 ? 'check-out domani alle 12:00' : `check-out tra ${left} giorni alle 12:00`;
      return `Camera ${h.room} · ${floorName(r ? r.f : 1)} · ${out}`;
    }
    if (id === 'patente') {
      const L = this.state.licenses;
      const held = licenseList(L.held);
      return held ? `Categorie: ${held}` : 'Nessuna categoria: prenota gli esami in Motorizzazione';
    }
    if (id === 'carta_identita') {
      const c = this.character;
      return `${c.name} ${c.surname} · ${this.age} anni · ${this.homeCity ? this.homeCity.city : this.city.city}`;
    }
    if (ITEMS[id] && ITEMS[id].won) return this.wonDesc(id);
    return '';
  }

  /**
   * Medaglie e trofei: «Vinta a Napoli», «Vinte a: Napoli (2), Tokyo». I salvataggi precedenti non registravano la
   * città: le vittorie senza città si contano nella città natale; se un oggetto è stato tolto, si scalano le più vecchie.
   */
  wonDesc(id) {
    const it = this.state.inventory.find((i) => i.id === id);
    if (!it || it.qty <= 0) return '';
    const raw = it.from && typeof it.from === 'object' && !Array.isArray(it.from) ? it.from : {};
    const counts = {};
    for (const [k, n] of Object.entries(raw)) if ((n | 0) > 0) counts[k] = n | 0;
    let known = Object.values(counts).reduce((s, n) => s + n, 0);
    if (known < it.qty) {
      const home = this.homeCity.id;
      const old = { [home]: it.qty - known };
      for (const [k, n] of Object.entries(counts)) old[k] = (old[k] || 0) + n;
      Object.keys(counts).forEach((k) => delete counts[k]);
      Object.assign(counts, old);
      known = it.qty;
    }
    let extra = known - it.qty;
    for (const k of Object.keys(counts)) {
      if (extra <= 0) break;
      const d = Math.min(counts[k], extra);
      counts[k] -= d;
      extra -= d;
    }
    const names = Object.entries(counts).filter(([, n]) => n > 0).map(([k, n]) => (n > 1 ? `${getCity(k).city} (${n})` : getCity(k).city));
    const f = ITEMS[id].won === 'f';
    if (it.qty === 1) return `${f ? 'Vinta' : 'Vinto'} a ${names[0]}`;
    return `${f ? 'Vinte' : 'Vinti'} a: ${names.join(', ')}`;
  }

  /**
   * Porta interna casa ↔ garage: si passa da un interno all'altro senza uscire in strada.
   * Il nuovo interno si costruisce dietro una breve dissolvenza; si compare davanti alla porta interna.
   */
  async passInnerDoor(targetType) {
    if (this.transitioning || !this.interior || this.driving) return;
    const target = targetType === 'homegarage' ? this.garage.door : this.world.doors.find((d) => d.type === 'home');
    if (!target) return;
    this.transitioning = true;
    this.hud.hidePrompt();
    audio.door();
    await fadeTo(1, 0.3, '#000');
    if (this.disposed) return;
    this.leaveInteriorImmediate();
    if (!this.openInterior(target)) {
      this.transitioning = false;
      await fadeTo(0, 0.3);
      return;
    }
    const sp = this.interior.innerDoorSpawn || this.interior.spawn;
    this.player.setPosition(sp.x, 0, sp.z, sp.facing);
    this.rig.yaw = sp.facing + Math.PI;
    this.rig.pitch = 0.3;
    this.rig.targetDist = this.rig.dist = 3.2;
    await fadeTo(0, 0.4);
    this.transitioning = false;
    this.toast(target.name, 1400);
  }

  /**
   * Da un interno a un altro con una dissolvenza (Laboratorio Musicale ↔ aula del quiz), senza passare dalla strada.
   * spawn: punto locale dell'interno d'arrivo { x, z, facing } (o { x, z, f }); senza, il suo ingresso.
   * Se l'interno d'arrivo non si costruisce si torna in quello di partenza. Ritorna true se riuscito.
   */
  async switchInterior(door, spawn = null) {
    if (this.transitioning || !this.interior || this.driving || this.disposed) return false;
    const from = this.currentDoor;
    this.transitioning = true;
    this.hud.hidePrompt();
    audio.door();
    await fadeTo(1, 0.3, '#000');
    if (this.disposed) return false;
    this.leaveInteriorImmediate();
    const ok = this.openInterior(door);
    const back = !ok && from ? this.openInterior(from) : false;
    if (ok || back) {
      let x, z, facing;
      if (ok && spawn) {
        const p = this.interior.toWorld(spawn.x, 0, spawn.z);
        x = p.x;
        z = p.z;
        facing = spawn.facing ?? spawn.f ?? 0;
      } else {
        const sp = this.interior.spawn;
        x = sp.x;
        z = sp.z;
        facing = sp.facing;
      }
      this.player.setPosition(x, 0, z, facing);
      this.rig.yaw = facing + Math.PI;
      this.rig.pitch = 0.3;
      this.rig.targetDist = this.rig.dist = 3.2;
    } else {
      const spot = this.world.doorExitSpot(from || door);
      this.rig.yaw = spot.facing;
      this.rig.pitch = 0.15;
      this.rig.targetDist = this.rig.dist = 4.6;
      this.dayCycle.update(this.hour, this.player.feet);
    }
    await fadeTo(0, 0.4);
    this.transitioning = false;
    if (ok) this.toast(door.name, 1400);
    else this.toast('Questo edificio è chiuso.');
    return ok;
  }

  async exitBuilding() {
    if (this.transitioning || !this.interior) return;
    // Aula del quiz: si torna al laboratorio con la classe (o si rinuncia al quiz prima che cominci)
    if (this.musicQuiz && this.musicQuiz.kind === 'quizroom' && !this.musicQuiz.leaving) {
      this.musicQuiz.requestExit();
      return;
    }
    if (this.restaurant && this.restaurant.blocksExit) {
      this.toast(this.restaurant.state === 'police' || this.restaurant.state === 'arrest'
        ? 'La polizia ti blocca l\'uscita!'
        : 'Prima di uscire devi finire e pagare il conto.', 2400);
      return;
    }
    if (this.hospital.inside && this.state.hospitalBill > 0) {
      this.toast(`Prima di uscire devi pagare le cure all'accettazione (${formatMoney(this.state.hospitalBill)}).`, 2800);
      return;
    }
    this.transitioning = true;
    this.hud.hidePrompt();
    audio.door();
    await fadeTo(1, 0.35, '#000');
    if (this.disposed) return;
    const door = this.currentDoor;
    this.leaveInteriorImmediate();
    const spot = this.world.doorExitSpot(door);
    this.rig.yaw = spot.facing;
    this.rig.pitch = 0.15;
    this.rig.targetDist = this.rig.dist = 4.6;
    this.dayCycle.update(this.hour, this.player.feet);
    this.renderer.compile(this.scene, this.camera);
    await fadeTo(0, 0.45);
    this.transitioning = false;
  }

  /* =====================================================================
     Info per menu e HUD
     ===================================================================== */
  mapPosition() {
    if (this.interior && this.currentDoor) return { x: this.currentDoor.x, z: this.currentDoor.z };
    if (this.driving) return { x: this.driving.body.position.x, z: this.driving.body.position.z };
    const f = this.player.feet;
    return { x: f.x, z: f.z };
  }

  currentPlaceName() {
    if (this.interior && this.currentDoor) return this.currentDoor.name;
    const p = this.mapPosition();
    return this.world.getDistrictAt(p.x, p.z).name;
  }

  homeDistrictName() {
    const h = this.world.mapData.home || this.world.mapData.hotel;
    return h ? this.world.getDistrictAt(h.x, h.z).name : '—';
  }

  clockText() {
    const hh = Math.floor(this.hour);
    const mm = Math.floor((this.hour - hh) * 60);
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }

  render() {
    if (this.paradise) {
      this.renderer.toneMappingExposure = 1;
      this.renderer.render(this.paradise.scene, this.paradise.camera);
    } else this.drunkFx.render(this.scene, this.camera, this.drunkView, this.elapsed, this.tripView, this.portal.prepare());
  }

  resize(w, h) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.paradise) this.paradise.resize(w, h);
  }

  dispose() {
    if (this.disposed) return;
    if (this.inferno) { this.inferno.abort(); this.inferno = null; }
    this.autosaver.saveNow();
    this.hornOff();
    this.disposed = true;
    this.unbindEvents();
    if (this.unsubSettings) this.unsubSettings();
    // Multiplayer: avatar e mezzi degli amici, chat e pannello legati a questa partita
    for (const u of this.unsubMp || []) u();
    this.remotes.dispose();
    this.portal.dispose();
    mpChat.detach(this);
    if (mpPanel.isOpen && mpPanel.ctx && mpPanel.ctx.game === this) mpPanel.close(true);
    if (this.musicQuiz) { this.musicQuiz.dispose(); this.musicQuiz = null; }
    if (document.pointerLockElement) document.exitPointerLock();
    audio.stopAllLoops();
    this.touch.dispose();
    this.input.detach();
    this.dialogs.dispose();
    this.convo.close();
    this.drunkFx.dispose();
    if (this.action && this.action.onCancel) this.action.onCancel();
    if (this.workshop) { this.workshop.dispose(); this.workshop = null; }
    if (this.hotelSvc) { this.hotelSvc.dispose(); this.hotelSvc = null; }
    if (this.showroom) { this.showroom.dispose(); this.showroom = null; }
    this.police.dispose();
    this.traffic.dispose();
    this.hospital.dispose();
    this.prayers.dispose();
    if (this.railway) this.railway.dispose();
    if (this.racing) this.racing.dispose();
    this.blessing.dispose();
    const notifs = document.getElementById('phone-notifs');
    if (notifs) notifs.remove();
    this.procession.dispose();
    this.taxi.dispose();
    if (this.petrol) this.petrol.dispose();
    if (this.dmv) this.dmv.dispose();
    if (this.checkpoint) this.checkpoint.dispose();
    if (this.tow) this.tow.dispose();
    if (this.nav) this.nav.dispose();
    if (this.witness) this.witness.dispose();
    if (this.hints) this.hints.dispose();
    this.renderer.toneMappingExposure = 1; // il menu principale torna all'esposizione neutra
    this.escMenu.close();
    this.escMenu.dispose();
    this.tabMenu.close();
    this.tabMenu.dispose();
    this.hud.hide();
    this.el.ctp.classList.add('hidden');
    $('big-caption').classList.add('hidden');
    if (this.paradise) { this.paradise.dispose(); this.paradise = null; }
    if (this.restaurant) { this.restaurant.dispose(); this.restaurant = null; }
    if (this.interior) { this.interior.dispose(); this.interior = null; }
    this.vehicles.dispose();
    this.npcs.dispose();
    this.player.dispose();
    disposeObject3D(this.player.mesh);
    disposeObject3D(this.world.root);
    disposeObject3D(this.world.sky);
    this.world.dispose();
    this.dayCycle.dispose();
    disposeObject3D(this.scene);
    this.scene.clear();
  }
}
