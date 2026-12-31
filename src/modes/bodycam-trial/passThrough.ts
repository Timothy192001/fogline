// A pistol round does not stop in soft, rotten flesh. It leaves the first
// zombie slower and tumbling, and the one behind takes what is left of it.
// Damage, wounds, blood and sound all read the same path, so they agree on who
// was hit. Metres. No three import, so node can test it.
import { firstHit, type Capsule, type Part, type Vec } from './zombieBrain.ts'

export const PASS = {
  /** Bodies one round can mark. */
  bodies: 2,
  /** How far past the first one it is still worth anything. */
  reach: 3,
} as const

export interface Struck<T> { target: T; distance: number; part: Part }

/** The hits one round makes, nearest first, from the nearest on each body. */
export function carry<H extends { distance: number }>(hits: H[]): H[] {
  hits.sort((a, b) => a.distance - b.distance)
  return hits.slice(0, PASS.bodies).filter(({ distance }) => distance <= hits[0].distance + PASS.reach)
}

/** Everyone the round goes through, nearest first. `way` is a unit vector. A
 * spent round no longer drops a zombie with one hit to the head: it counts as
 * a body shot there. */
export function roundPath<T>(from: Vec, way: Vec, bodies: Iterable<readonly [target: T, capsules: readonly Capsule[]]>): Struck<T>[] {
  const hits: Struck<T>[] = []
  for (const [target, capsules] of bodies) {
    const hit = firstHit(from, way, capsules)
    if (hit) hits.push({ target, ...hit })
  }
  return carry(hits).map((hit, i) => i && hit.part === 'head' ? { ...hit, part: 'torso' } : hit)
}
