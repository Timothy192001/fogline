// The field generator and power (plan Step 28): plain rules, tested. Cold at the start; hold use for a few
// seconds to start it; then the electric lamps along the trenches come on, and what needs power (the Field
// Tonics, Step 29; the Armourer's Bench, Step 30; traps, Step 32) works. Starting it is the first objective.

import { NET } from './trenchnet.ts'

/** Tim: how long to hold use, how the lamps come on, and where they hang. */
export const POWER = {
  hold: 3,
  /** The generator coughs this long before it runs; then the lamps come on outward from it, this fast (m/s). */
  catchT: 1.4, spread: 60,
  /** Electric lamps: x along the fire trench's back wall and along the support line (z of each wall face). */
  fire: { x0: -94, x1: 96, every: 19, z: 0.9, y: -0.2 },
  support: { x0: NET.support.x0 + 4, x1: NET.support.x1, every: 11, z: NET.support.z + NET.half - 0.08, y: NET.floor + 1.55 },
  /** How many of the nearest lamps get real light (the rest only glow). */
  lit: 2,
  objective: 'Start the generator',
}

/** Every lamp position [x, y, z], fire trench first. Stays clear of gaps in the back wall (the communication trench). */
export function lampSpots(): [number, number, number][] {
  const out: [number, number, number][] = []
  const commX = NET.comm[0][0]
  for (let x = POWER.fire.x0; x <= POWER.fire.x1; x += POWER.fire.every) out.push([Math.abs(x - commX) < 2 ? x + 3 : x, POWER.fire.y, POWER.fire.z])
  for (let x = POWER.support.x0; x <= POWER.support.x1; x += POWER.support.every) out.push([x, POWER.support.y, POWER.support.z])
  return out
}

/** Seconds after the engine catches that lamp (x, z) comes on, by its distance from the generator. */
export function lampDelay(gx: number, gz: number, x: number, z: number): number {
  return POWER.catchT + Math.hypot(x - gx, z - gz) / POWER.spread
}

export class PowerState {
  on = false
  /** Seconds since it was started (-1: never). */
  t = -1

  start(): boolean {
    if (this.on) return false
    this.on = true
    this.t = 0
    return true
  }

  update(dt: number): void { if (this.on) this.t += dt }

  /** Has lamp (x, z) come on yet? */
  lampOn(gx: number, gz: number, x: number, z: number): boolean { return this.on && this.t >= lampDelay(gx, gz, x, z) }

  /** The objective line for the HUD (null when done). */
  objective(): string | null { return this.on ? null : POWER.objective }

  reset(): void { this.on = false; this.t = -1 }
}
