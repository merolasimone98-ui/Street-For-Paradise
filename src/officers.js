// Agenti di Polizia e Carabinieri fuori e dentro le pattuglie: aspetto (uniforms.js), persone con animatore per chi scende
// dall'auto e fa i controlli, equipaggio «cotto» in due sole mesh (conducente e capopattuglia) per chi resta a bordo.
// Usato da police.js (inseguimento), patrols.js (giri di pattuglia) e checkpoint.js (posti di blocco).
import { makePerson, HumanAnimator } from './characters.js';
import { officerLook } from './uniforms.js';
import { bakedFigure } from './crowd.js';

export { officerLook };

/** Nome con cui si chiama un agente della forza ('polizia' | 'carabinieri'). */
export const officerName = (force) => (force === 'carabinieri' ? 'Carabiniere' : 'Agente');

/**
 * Mette a bordo l'equipaggio: conducente (posto 0) e capopattuglia (posto 1), figli della scocca. Le due mesh restano in
 * vehicle.crew: showCrew decide chi si vede (chi è sceso per il controllo non è più a bordo).
 */
export function boardCrew(vehicle, force, rnd = Math.random) {
  vehicle.crew = [null, null];
  if (!vehicle.layout || !vehicle.cabin) return vehicle.crew;
  for (const seat of [0, 1]) {
    const person = makePerson(officerLook(force, rnd, { bareHead: true, ...(seat === 0 ? { height: 1.78 } : null) }));
    const fit = seat === 0 ? vehicle.fitDriver(person) : vehicle.passengerFit(person, 1);
    if (!fit) continue;
    if (seat === 0) vehicle.seatDriver(fit);
    const anim = new HumanAnimator(person), drive = seat === 0 ? vehicle.driverPose(fit) : fit.pose;
    for (let i = 0; i < 60; i++) anim.update(1 / 30, { speed: 0, grounded: true, state: 'drive', look: 0, drive });
    const mesh = bakedFigure(person, { phase: rnd() * 10 });
    mesh.position.copy(fit.meshPos);
    vehicle.cabin.add(mesh);
    vehicle.crew[seat] = mesh;
  }
  vehicle.setCabinReveal(0.52); // vetri un po' più chiari: si vede chi è a bordo
  return vehicle.crew;
}

/** Chi è a bordo: seats = [conducente, capopattuglia]. */
export function showCrew(vehicle, driver = true, mate = true) {
  if (!vehicle.crew) return;
  if (vehicle.crew[0]) vehicle.crew[0].visible = driver;
  if (vehicle.crew[1]) vehicle.crew[1].visible = mate;
}
