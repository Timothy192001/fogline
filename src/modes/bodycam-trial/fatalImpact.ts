import type { Part } from './zombieBrain.ts'

interface Point { x: number; y: number; z: number }

/** Add the killing shot to the ragdoll's starting velocities. The near
 * shoulder takes more of an off-centre hit, so the joints turn the chest
 * as it falls. A hit low on a leg shouldn't throw both shoulders back. */
export function fatalImpact(now: Float32Array, last: Float32Array, part: Part, at: Point, way: Point) {
  const spread = part === 'limb' ? 0.36 : 0.5
  const speed = part === 'head' ? 1.8 : 2.25
  for (let i = 0; i < now.length; i += 3) {
    const dx = now[i] - at.x, dy = now[i + 1] - at.y, dz = now[i + 2] - at.z
    const weight = Math.max(0, 1 - (dx * dx + dy * dy + dz * dz) / (spread * spread))
    // Verlet stores the last position one fixed 60 Hz step behind this
    // one. Leave the pose intact and let the existing constraints share
    // the impulse. Limit lift on uphill shots so the feet stay grounded.
    const step = speed * weight * weight / 60
    last[i] -= step * way.x
    last[i + 1] -= step * Math.min(0.25, way.y)
    last[i + 2] -= step * way.z
  }
}
