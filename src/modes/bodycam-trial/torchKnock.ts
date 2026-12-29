// What a blow to the chest does to the light clipped there. The battery contact
// breaks, catches, breaks again, and holds. Seconds, and lamp power from 0 to 1.
// No three import, so node can test it.
export const KNOCK = {
  /** Not quite nothing: the emitter is still glowing. */
  out: 0.03,
  /** Power while the contact catches between the two breaks. */
  catch: 0.6,
  lasts: 0.62,
  /** A blow sooner than this after the last stutter began leaves the lamp
   * alone. Keeps the hall under three flashes a second, for photosensitive
   * players, however many zombies are swinging. */
  apart: 1.1,
  /** Reduced motion gets one soft dip, this deep, and no flicker. */
  dip: 0.4,
} as const

/** Lamp power this long after the blow. `roll`, 0 to 1, varies the rhythm. The
 * first break outlasts the host's longest frame, so it is always drawn. */
export function torchPower(age: number, roll: number, reduced = false): number {
  if (!(age >= 0 && age < KNOCK.lasts)) return 1
  if (reduced) return 1 - KNOCK.dip * Math.sin(Math.PI * age / KNOCK.lasts) ** 2
  const first = 0.09 + 0.05 * roll
  const caught = first + 0.06
  const second = caught + 0.12 - 0.05 * roll
  if (age < first) return KNOCK.out
  if (age < caught) return KNOCK.catch
  if (age < second) return KNOCK.out
  const t = (age - second) / (KNOCK.lasts - second)
  return 0.5 + 0.5 * t * t * (3 - 2 * t)
}

export function makeTorch(reduced = false, random: () => number = Math.random) {
  let age = Infinity, roll = 0
  return {
    struck() {
      if (age < KNOCK.apart) return
      age = 0
      roll = random()
    },
    advance(dt: number) {
      age += dt
      return torchPower(age, roll, reduced)
    },
  }
}
