// The switch on the wearer's chest flashlight. Seconds. No three import, so
// node can test it.
import { band, level, seeded } from './foley.ts'

export const SWITCH = {
  // Between presses that count. However fast the button is hammered, the hall
  // lights up at most twice a second.
  rest: 0.25,
  // Share of the torch's light on the gloves and pistol that is really the
  // hall's own, and stays when the torch is off.
  hands: 0.1,
} as const

export function makeSwitch() {
  let on = true, last = -Infinity
  return {
    get on() { return on },
    /** Returns true if the light changed. */
    press(time: number): boolean {
      if (time - last < SWITCH.rest) return false
      last = time
      on = !on
      return true
    },
  }
}

/** A rubber tail cap: the spring gives, then the latch snaps a moment later. */
export function tailCap(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = new Float32Array(Math.ceil(sr * 0.09))
  const snap = band(random, sr, 1800, 7500), body = band(random, sr, 350, 1500)
  const latch = 0.024 + 0.01 * random(), ring = 2 * Math.PI * (2900 + 500 * random())
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, after = t - latch
    d[i] = 0.3 * body() * Math.exp(-t / 0.006)
    if (after >= 0) d[i] += (snap() + 0.6 * body()) * Math.exp(-after / 0.005) + 0.12 * Math.sin(ring * after) * Math.exp(-after / 0.009)
  }
  return level(d, 0.8)
}
