/**
 * Motor del plato. Lleva una sola velocidad (1 = 33⅓ rpm) que siguen a la vez el disco dibujado y
 * el sonido. Cada cambio parte de la velocidad que haya en ese momento, así que se puede pulsar
 * el botón a mitad de un frenado o de un arranque sin saltos.
 */

/** Recorrido del pitch: ±8 %, como en un plato de DJ. */
export const PITCH_RANGE = 0.08;
/** De parado a 33⅓ rpm. */
export const START_MS = 2000;
/** De 33⅓ rpm a parado. */
export const BRAKE_MS = 2600;
/** Paso de 33 a 45 (o al revés) con el disco en marcha. */
export const CHANGE_MS = 500;
/** Por debajo de esta velocidad el sonido se va apagando, como en un tocadiscos de verdad. */
const FADE_BELOW = 0.35;

export type Motor = { from: number; to: number; since: number; ms: number };

export const createMotor = (): Motor => ({ from: 0, to: 0, since: 0, ms: 0 });

export function motorSpeed(m: Motor, now: number): number {
  if (now >= m.since + m.ms) return m.to;
  const t = Math.max(0, (now - m.since) / m.ms);
  // Al frenar pierde velocidad de forma constante; al arrancar coge fuerza y se asienta.
  const k = m.to === 0 ? t : 1 - (1 - t) * (1 - t);
  return m.from + (m.to - m.from) * k;
}

/** Cambia la velocidad a la que va el plato. Sin `ms`, tarda lo que tardaría desde donde está. */
export function motorTo(m: Motor, to: number, now: number, ms?: number): void {
  if (m.to === to) return;
  const from = motorSpeed(m, now);
  m.from = from;
  m.to = to;
  m.since = now;
  m.ms = ms ?? (to === 0 ? BRAKE_MS * Math.min(1, from) : START_MS * Math.min(1, Math.abs(to - from) / to));
}

export const volumeAt = (speed: number) => Math.min(1, Math.max(0, speed / FADE_BELOW));
