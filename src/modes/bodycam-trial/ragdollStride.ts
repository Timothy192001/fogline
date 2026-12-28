import type { Zombie } from './zombieBrain.ts'

/** Compare the last displayed root with the step the gait should have taken.
 * Exclude wall clamps and crowd separation, which can move a body in one frame. */
export function strideSample(o: Zombie, previous: { x: number; z: number }, dt: number,
  posed: boolean, flinch: number): 'before' | 'after' | 'hold' {
  if (!posed) return 'after'
  if (dt <= 0) return 'hold'
  if (flinch > 0 || o.speed <= 0 || (o.mode !== 'shamble' && o.mode !== 'sprint')) return 'after'
  const step = o.speed * dt
  const dx = o.x - previous.x - Math.sin(o.heading) * step
  const dz = o.z - previous.z - Math.cos(o.heading) * step
  // Allow up to 10 cm/s of residual knock-back from a previous hit.
  return Math.hypot(dx, dz) <= 0.1 * dt ? 'before' : 'after'
}
