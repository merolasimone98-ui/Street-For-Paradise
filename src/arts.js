// Scuola di Danza (balletto di 15 s, +1 Aura, max 3 lezioni a settimana) e Laboratorio Musicale
// (noleggio strumento € 50, lezione di 10 s con il suono dello strumento, +1 Aura, max 3 a settimana e 1 al giorno).
import * as THREE from 'three';
import { audio } from './audio.js';
import { formatMoney } from './birthdata.js';
import { tr } from './i18n.js';
import { fadeTo } from './ui.js';
import { SceneBase } from './sportscenes.js';
import { randomLook } from './characters.js';
import { weekKey } from './sports.js';

export const DANCE_PER_WEEK = 3;
export const DANCE_SECONDS = 15;
export const MUSIC_PER_WEEK = 3;
export const MUSIC_SECONDS = 10;
export const MUSIC_RENT = 50;

/** Strumenti del laboratorio: posizione nella stanza (coordinate locali) e posa. */
export const INSTRUMENTS = {
  piano: { name: 'Pianoforte', icon: '🎹', seat: { x: -4, z: -2.55, y: 0.5 }, facing: Math.PI },
  guitar: { name: 'Chitarra', icon: '🎸', seat: { x: -0.9, z: -1.4 }, facing: 0 },
  violin: { name: 'Violino', icon: '🎻', seat: { x: 0.9, z: -1.4 }, facing: 0 },
  drums: { name: 'Batteria', icon: '🥁', seat: { x: 3.6, z: -1.9, y: 0.55 }, facing: Math.PI },
  flute: { name: 'Flauto', icon: '🪈', seat: { x: 0, z: 0.6 }, facing: 0 },
};

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o });

function woodFloor(rng, rx, ry) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  for (let y = 0; y < 256; y += 16) {
    const k = 0.85 + rng() * 0.2;
    g.fillStyle = `rgb(${Math.round(176 * k)},${Math.round(124 * k)},${Math.round(78 * k)})`;
    g.fillRect(0, y, 256, 15);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect((y * 53) % 256, y, 2, 15);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  return t;
}

/* =====================================================================
   Interni
   ===================================================================== */
export function buildDanceSchool(I) {
  const w = 14, d = 11, h = 3.8;
  const rng = I.rng;
  I.room({ w, d, h, floorMat: std(0xffffff, { map: woodFloor(rng, 4, 3), roughness: 0.35 }), wallMat: std(0xf3e6ee, { roughness: 0.9 }), trim: 0x6a3a5a });
  I.ambient(0xfff4fa, 0x6b5a60, 0.7);
  for (const x of [-4, 0, 4]) I.light(x, h - 0.2, -1, 0xfff4ec, 16, { fixture: 'panel', shadow: x === 0 });
  // Parete a specchio e sbarre da danza
  I.box(w - 0.6, 2.4, 0.04, new THREE.MeshStandardMaterial({ color: 0xc8d6e0, metalness: 0.98, roughness: 0.03 }), 0, 1.5, -d / 2 + 0.04);
  const barre = std(0xc9a26a, { roughness: 0.35 });
  for (const z of [-d / 2 + 0.35]) I.box(w - 1.2, 0.05, 0.05, barre, 0, 1.05, z);
  for (const x of [-w / 2 + 0.3, w / 2 - 0.3]) I.box(0.05, 0.05, d - 3, barre, x, 1.05, -0.5);
  I.sign('SCUOLA DI DANZA', '#ff9ad5', 4.2, 0.55, 0, h - 0.4, -d / 2 + 0.07, 0, 'rgba(40,12,30,0.95)');
  // Insegnante e allieve sulla panca
  I.npc({ sex: 'f', shirt: 0x1d1d22, pants: 0x1d1d22, sleeves: 'long', hairStyle: 'bun' }, -3.6, -2.6, 0.4);
  I.box(3, 0.45, 0.5, std(0x5a3e2b), w / 2 - 0.7, 0.225, 2, { solid: true, rotY: Math.PI / 2 });
  I.npcSit({ sex: 'f', shirt: 0xff9ad5, pants: 0x1d1d22 }, w / 2 - 0.75, 1.4, -Math.PI / 2, 0.45);
  I.npcSit({ sex: 'f', shirt: 0xd9b8ff, pants: 0x1d1d22 }, w / 2 - 0.75, 2.6, -Math.PI / 2, 0.45);
  I.plant(-w / 2 + 0.6, d / 2 - 0.7, 1.0);
  I.interact(0, 0.8, `lezione di danza classica (${DANCE_SECONDS} s · +1 Aura · max ${DANCE_PER_WEEK} a settimana)`, 'dance', {}, 2.0);
  I.danceSpot = { x: 0, z: -0.4 };
  return { w, d, h };
}

export function buildMusicLab(I) {
  const w = 13, d = 10, h = 3.4;
  const rng = I.rng;
  const panel = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#3a3f4a'; g.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 32) for (let x = 0; x < 128; x += 32) {
      g.fillStyle = (x + y) % 64 ? '#454b58' : '#2f343d';
      g.beginPath(); g.moveTo(x, y + 32); g.lineTo(x + 16, y); g.lineTo(x + 32, y + 32); g.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(6, 2);
    return t;
  })();
  I.room({ w, d, h, floorMat: std(0xffffff, { map: woodFloor(rng, 4, 3), roughness: 0.5 }), wallMat: std(0xffffff, { map: panel, roughness: 0.95 }), trim: 0x1d1d22 });
  I.ambient(0xfff6ea, 0x4a4036, 0.65);
  for (const x of [-3.5, 0, 3.5]) I.light(x, h - 0.2, -1.2, 0xffe9c8, 14, { fixture: 'pendant', shadow: x === 0 });
  I.sign('LABORATORIO MUSICALE', '#ffd27a', 4.4, 0.5, 0, h - 0.4, -d / 2 + 0.05, 0, 'rgba(20,14,8,0.95)');
  // Pianoforte verticale con panchetta
  const black = std(0x121214, { roughness: 0.15, metalness: 0.2 });
  const P = INSTRUMENTS.piano.seat;
  I.box(1.6, 1.3, 0.6, black, P.x, 0.65, P.z - 1.15, { solid: true });
  I.box(1.5, 0.05, 0.3, std(0xf4f2ea, { roughness: 0.3 }), P.x, 0.74, P.z - 0.75);
  for (let k = 0; k < 10; k++) I.box(0.05, 0.03, 0.17, black, P.x - 0.62 + k * 0.14, 0.785, P.z - 0.82);
  I.box(0.9, 0.48, 0.36, std(0x2a1d14), P.x, 0.24, P.z, { solid: true });
  // Batteria: grancassa, rullante, tom, piatti e sgabello
  const D = INSTRUMENTS.drums.seat;
  const shell = std(0xb3122a, { roughness: 0.3, metalness: 0.2 });
  const skin = std(0xf2efe6, { roughness: 0.6 });
  const chrome = std(0xd8dde4, { metalness: 0.95, roughness: 0.2 });
  const kick = I.mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.42, 24), shell, D.x, 0.3, D.z - 1.0);
  kick.rotation.x = Math.PI / 2;
  I.addBody(0.7, 0.6, 0.5, D.x, 0.3, D.z - 1.0);
  I.mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.14, 20), shell, D.x - 0.45, 0.62, D.z - 0.55);
  I.mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 20), skin, D.x - 0.45, 0.7, D.z - 0.55);
  for (const s of [-1, 1]) I.mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.16, 18), shell, D.x + s * 0.18, 0.78, D.z - 0.82);
  for (const [cx, cy] of [[-0.75, 1.1], [0.7, 1.15]]) {
    I.box(0.025, cy, 0.025, chrome, D.x + cx, cy / 2, D.z - 0.8);
    const cym = I.mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.01, 24), std(0xd4a52a, { metalness: 0.9, roughness: 0.25 }), D.x + cx, cy, D.z - 0.8);
    cym.rotation.z = 0.15;
  }
  I.box(0.36, 0.5, 0.36, std(0x1d1d22), D.x, 0.25, D.z, { solid: true });
  // Supporti per chitarra e violino, leggio e tavolo del flauto
  const G = INSTRUMENTS.guitar.seat, V = INSTRUMENTS.violin.seat;
  I.box(0.4, 0.9, 0.3, std(0x2a2a2e), G.x, 0.45, G.z - 1.6, { solid: true });
  I.box(0.4, 0.9, 0.3, std(0x2a2a2e), V.x, 0.45, V.z - 1.6, { solid: true });
  for (const x of [-2.4, 2.4]) {
    I.box(0.03, 1.2, 0.03, std(0x1d1d22, { metalness: 0.6 }), x, 0.6, -2.8);
    I.box(0.5, 0.35, 0.02, std(0x1d1d22, { metalness: 0.6 }), x, 1.25, -2.78);
    I.box(0.42, 0.28, 0.01, std(0xf4f2ea), x, 1.26, -2.76);
  }
  // Chitarre appese alla parete
  for (let i = 0; i < 3; i++) {
    const gx = -w / 2 + 0.2, gz = 0.5 + i * 1.2;
    I.mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.08, 20), std([0xc9781a, 0x1d1d22, 0x8a1f2f][i], { roughness: 0.3 }), gx + 0.05, 1.3, gz, 0).rotation.z = Math.PI / 2;
    I.box(0.04, 0.6, 0.05, std(0x3a2414), gx + 0.05, 1.7, gz);
  }
  // Bancone del noleggio con l'insegnante
  I.box(2.6, 1.05, 0.7, std(0x3a2a1c, { roughness: 0.4 }), 3.6, 0.52, d / 2 - 2.2, { solid: true });
  I.npc({ shirt: 0x6b4a2b, sex: rng() < 0.5 ? 'm' : 'f', glasses: true }, 3.6, d / 2 - 2.95, 0);
  I.sign(`NOLEGGIO STRUMENTI · ${formatMoney(MUSIC_RENT)}`, '#ffd27a', 2.6, 0.35, 3.6, 2.2, d / 2 - 2.6, 0, 'rgba(20,14,8,0.95)');
  I.interact(3.6, d / 2 - 1.3, `noleggia uno strumento (${formatMoney(MUSIC_RENT)} · lezione di ${MUSIC_SECONDS} s · +1 Aura)`, 'music', {}, 1.6);
  I.plant(-w / 2 + 0.6, d / 2 - 0.7, 1.0);
  return { w, d, h };
}

/* =====================================================================
   Mesh degli strumenti tenuti in mano (attaccati al personaggio)
   ===================================================================== */
function heldInstrument(kind) {
  const g = new THREE.Group();
  if (kind === 'guitar') {
    const wood = std(0xc9781a, { roughness: 0.35, metalness: 0.05 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.08, 24), wood);
    body.rotation.x = Math.PI / 2;
    const body2 = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.08, 24), wood);
    body2.rotation.x = Math.PI / 2;
    body2.position.set(0.18, 0.04, 0);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.05, 18), std(0x1a1008));
    hole.position.set(0.12, 0.02, 0.042);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.03), std(0x3a2414));
    neck.position.set(0.52, 0.12, 0.02);
    neck.rotation.z = 0.25;
    g.add(body, body2, hole, neck);
    g.position.set(-0.02, 0.12, 0.2);
    g.rotation.z = 0.15;
  } else if (kind === 'violin') {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 10), std(0x8a3a12, { roughness: 0.3 }));
    body.scale.set(0.75, 0.3, 1.45);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.02, 0.24), std(0x1d1d22));
    neck.position.set(0, 0.02, 0.24);
    g.add(body, neck);
    g.position.set(0.12, 0.42, 0.16);
    g.rotation.set(0.1, 0.55, 0.3);
  } else if (kind === 'flute') {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.62, 10), std(0xd8dde4, { metalness: 0.95, roughness: 0.2 }));
    tube.rotation.z = Math.PI / 2;
    tube.position.set(-0.28, 0, 0);
    g.add(tube);
    g.position.set(0, 0.0, 0.13);
  }
  return g;
}

/* =====================================================================
   Gestione degli interni (lezioni)
   ===================================================================== */
export class ArtsStudio {
  constructor(game, interior, kind) {
    this.game = game;
    this.interior = interior;
    this.kind = kind; // 'dance' | 'music'
    this.scene3d = null;
    this.busy = false;
    this.disposed = false;
  }

  week() {
    const g = this.game;
    return weekKey(g.day, g.today());
  }

  /** Conteggio settimanale (si azzera ogni lunedì). */
  slot(key) {
    const a = this.game.state.arts;
    const wk = this.week();
    if (!a[key] || a[key].week !== wk) a[key] = { week: wk, n: 0, day: -1 };
    return a[key];
  }

  /* ---------- Danza ---------- */
  danceDesk() {
    const g = this.game;
    const s = this.slot('dance');
    const left = DANCE_PER_WEEK - s.n;
    g.dialogs.show({
      title: 'Scuola di Danza',
      subtitle: `Lezione di danza classica di ${DANCE_SECONDS} secondi con l'insegnante: +1 Aura. Lezioni questa settimana: ${s.n}/${DANCE_PER_WEEK}.`,
      body: left > 0
        ? '<div class="dlg-buttons"><button class="btn-solid" data-act="go">Partecipa alla lezione</button></div>'
        : '<p class="warn">Hai già frequentato 3 lezioni questa settimana. Torna lunedì!</p>',
      handlers: { go: () => { g.dialogs.close(); this.dance(); } },
    });
  }

  async dance() {
    const g = this.game;
    if (this.busy) return;
    const s = this.slot('dance');
    if (s.n >= DANCE_PER_WEEK) return;
    this.busy = true;
    g.openUi('sport');
    await fadeTo(1, 0.35, '#000');
    const lesson = new DanceLesson(g, this.interior);
    await fadeTo(0, 0.4);
    this.scene3d = lesson;
    const ok = await lesson.play();
    lesson.dispose();
    this.scene3d = null;
    if (this.disposed) return;
    if (ok) {
      s.n++;
      g.state.stats.danceLessons = (g.state.stats.danceLessons || 0) + 1;
      g.state.changeAura(1, 'Lezione di danza', true);
      g.state.changeHappiness(3, 'Lezione di danza');
      audio.confirm();
      g.toast(`Brava/o! Lezione di danza completata: +1 Aura (${s.n}/${DANCE_PER_WEEK} questa settimana).`, 3400);
    }
    this.end();
  }

  /* ---------- Musica ---------- */
  musicDesk() {
    const g = this.game;
    const st = g.state;
    const s = this.slot('music');
    const doneToday = s.day === g.day;
    let body;
    if (s.n >= MUSIC_PER_WEEK) body = '<p class="warn">Hai già fatto 3 lezioni questa settimana. Torna lunedì!</p>';
    else if (doneToday) body = '<p class="warn">Oggi hai già fatto lezione: massimo una al giorno. Torna domani!</p>';
    else {
      body = `${g.dialogs.payToggleHtml()}<div class="instr-grid">${Object.entries(INSTRUMENTS).map(([id, ins]) => `<button class="diff-card" data-act="rent" data-i="${id}"><b>${ins.icon} ${ins.name}</b><span>${formatMoney(MUSIC_RENT)} · ${MUSIC_SECONDS} s</span></button>`).join('')}</div>`;
    }
    const render = (msg = '') => g.dialogs.show({
      title: 'Laboratorio Musicale',
      subtitle: `Noleggia uno strumento per la lezione (${formatMoney(MUSIC_RENT)}): +1 Aura. Lezioni questa settimana: ${s.n}/${MUSIC_PER_WEEK} · massimo 1 al giorno.`,
      body: msg + body,
      wide: true,
      handlers: {
        pay: (d) => { g.dialogs.payMethod = d.m; render(); },
        rent: (d) => {
          if (!st.payWith(MUSIC_RENT, g.dialogs.payMethod)) { render('<p class="warn">Fondi insufficienti.</p>'); return; }
          audio.cash();
          g.dialogs.close();
          this.music(d.i);
        },
      },
    });
    void render;
    render();
  }

  async music(kind) {
    const g = this.game;
    if (this.busy) return;
    const s = this.slot('music');
    this.busy = true;
    g.openUi('sport');
    await fadeTo(1, 0.35, '#000');
    const lesson = new MusicLesson(g, this.interior, kind);
    await fadeTo(0, 0.4);
    this.scene3d = lesson;
    const ok = await lesson.play();
    lesson.dispose();
    this.scene3d = null;
    if (this.disposed) return;
    // La lezione si conta anche se interrotta: lo strumento è stato noleggiato
    s.n++;
    s.day = g.day;
    g.state.stats.musicLessons = (g.state.stats.musicLessons || 0) + 1;
    g.state.changeAura(1, `Lezione di ${INSTRUMENTS[kind].name.toLowerCase()}`, true);
    g.state.changeHappiness(3, 'Lezione di musica');
    audio.confirm();
    g.toast(`${ok ? 'Bravissimo!' : 'Lezione conclusa.'} ${INSTRUMENTS[kind].name}: +1 Aura (${s.n}/${MUSIC_PER_WEEK} questa settimana).`, 3400);
    this.end();
  }

  end() {
    const g = this.game;
    const p = g.player;
    p.workState = null;
    p.setPose('auto');
    p.setPhysicsEnabled(true);
    const sp = this.kind === 'dance' ? this.interior.toWorld(0, 0, 1.6) : this.interior.toWorld(2.2, 0, 2.2);
    p.setPosition(sp.x, 0.05, sp.z, Math.PI);
    g.rig.yaw = 0;
    g.rig.pitch = 0.25;
    g.cameraOverride = null;
    this.busy = false;
    g.closeUi('sport');
    g.autosaver.saveNow();
  }

  update(dt) {
    if (this.scene3d) this.scene3d.update(dt);
  }

  dispose() {
    this.disposed = true;
    if (this.scene3d) { this.scene3d.abort(); this.scene3d.dispose(); this.scene3d = null; }
    this.game.cameraOverride = null;
    if (this.busy) { this.busy = false; this.game.closeUi('sport'); }
  }
}

/* =====================================================================
   Lezione di danza: il giocatore balla con l'insegnante e due allieve davanti allo specchio
   ===================================================================== */
class DanceLesson extends SceneBase {
  constructor(game, interior) {
    super(game, interior);
    const S = interior.danceSpot;
    this.S = S;
    game.player.setPhysicsEnabled(false);
    game.player.setPose('stand', this.W(S.x, 0, S.z), Math.PI);
    game.player.workState = 'dance';
    game.player.animator.time = 0;
    game.rig.firstPerson = false;
    const mk = (x, z, shirt) => {
      const a = this.person({ ...randomLook(), sex: 'f', shirt, pants: 0x1d1d22, shoes: 0xf2d6dc, sleeves: 'long', hairStyle: 'bun', cap: null, glasses: null }, x, z, Math.PI);
      a.state = 'dance';
      a.anim.time = 0;
      a.base = Math.PI;
      return a;
    };
    this.dancers = [mk(S.x, S.z - 2.2, 0x1d1d22), mk(S.x - 2, S.z + 0.5, 0xff9ad5), mk(S.x + 2, S.z + 0.5, 0xd9b8ff)];
    audio.danceMusic(DANCE_SECONDS);
    this.setCamera(this.W(S.x + 4, 2.2, S.z + 4.5), this.W(S.x, 1.1, S.z - 0.5), true);
    this.drawHud();
  }

  drawHud() {
    const k = Math.min(1, this.t / DANCE_SECONDS);
    this.hud(`<div class="sp-title">${tr('Lezione di danza classica')}</div>
      <div class="sp-meter"><span>${tr('Segui l\'insegnante')}</span><i><u style="width:${(k * 100).toFixed(1)}%"></u></i><b>${Math.max(0, DANCE_SECONDS - this.t).toFixed(0)} s</b></div>`, 'dance');
  }

  update(dt) {
    super.update(dt);
    // Piroetta durante il relevé (figura 1 di 8): giro completo
    const time = this.game.player.animator.time;
    const beatLen = 0.62;
    const beat = Math.floor(time / beatLen) % 8;
    const spin = beat === 1 ? ((time % beatLen) / beatLen) * Math.PI * 2 : 0;
    this.game.player.facing = Math.PI + spin;
    for (const a of this.dancers) a.p.rotation.y = a.base + spin;
    const ang = this.t * 0.35;
    const S = this.S;
    this.setCamera(this.W(S.x + Math.sin(ang) * 5, 2.1, S.z + Math.cos(ang) * 5), this.W(S.x, 1.0, S.z - 0.6));
    if ((this.hudT = (this.hudT || 0) + dt) > 0.2) { this.hudT = 0; this.drawHud(); }
    if (this.t >= DANCE_SECONDS) this.finish(true);
  }

  dispose() {
    this.game.player.workState = null;
    super.dispose();
  }
}

/* =====================================================================
   Lezione di musica: 10 s allo strumento noleggiato, con la sua melodia
   ===================================================================== */
class MusicLesson extends SceneBase {
  constructor(game, interior, kind) {
    super(game, interior);
    const ins = INSTRUMENTS[kind];
    this.kind = kind;
    this.ins = ins;
    const p = game.player;
    p.setPhysicsEnabled(false);
    const seatY = ins.seat.y ? ins.seat.y + 0.02 - p.mesh.userData.hipHeight : 0;
    p.setPose('stand', this.W(ins.seat.x, seatY, ins.seat.z), ins.facing);
    p.workState = `play_${kind}`;
    game.rig.firstPerson = false;
    this.held = null;
    if (kind === 'guitar' || kind === 'violin') {
      this.held = heldInstrument(kind);
      p.mesh.userData.spine.add(this.held);
      this.holder = p.mesh.userData.spine;
    } else if (kind === 'flute') {
      this.held = heldInstrument(kind);
      p.mesh.userData.head.add(this.held);
      this.holder = p.mesh.userData.head;
    }
    if (kind === 'violin') {
      const bow = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.62, 0.012), std(0x3a2414));
      bow.position.set(0, -0.3, 0.05);
      p.mesh.userData.handR.add(bow);
      this.bow = bow;
    }
    audio.instrument(kind, MUSIC_SECONDS);
    // Camera: di fronte al musicista (per piano e batteria di lato, si vedono tasti e tamburi)
    const f = ins.facing;
    const side = kind === 'piano' || kind === 'drums' ? 1 : 0;
    this.camBase = { x: ins.seat.x + Math.sin(f) * 3.2 + side * 2.2, z: ins.seat.z + Math.cos(f) * 3.2 + (side ? 3.4 : 0) };
    this.setCamera(this.W(this.camBase.x, 1.8, this.camBase.z), this.W(ins.seat.x, 1.0, ins.seat.z), true);
    this.drawHud();
  }

  drawHud() {
    const k = Math.min(1, this.t / MUSIC_SECONDS);
    this.hud(`<div class="sp-title">${this.ins.icon} ${tr('Lezione di')} ${tr(this.ins.name)}</div>
      <div class="sp-meter"><span>${tr('Ascolta e suona')}</span><i><u style="width:${(k * 100).toFixed(1)}%"></u></i><b>${Math.max(0, MUSIC_SECONDS - this.t).toFixed(0)} s</b></div>`, 'music');
  }

  update(dt) {
    super.update(dt);
    const sway = Math.sin(this.t * 0.4) * 0.8;
    this.setCamera(this.W(this.camBase.x + sway, 1.8, this.camBase.z), this.W(this.ins.seat.x, 1.0, this.ins.seat.z));
    if ((this.hudT = (this.hudT || 0) + dt) > 0.2) { this.hudT = 0; this.drawHud(); }
    if (this.t >= MUSIC_SECONDS) this.finish(true);
  }

  dispose() {
    const p = this.game.player;
    if (this.held && this.holder) this.holder.remove(this.held);
    if (this.bow) p.mesh.userData.handR.remove(this.bow);
    p.workState = null;
    audio.stopInstrument();
    super.dispose();
  }
}
