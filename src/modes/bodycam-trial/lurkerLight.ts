import type { Zombie } from './zombieBrain.ts'

/** Sweeps add up, even with a dark interval or a shot between them. */
export function expose(o: Zombie, dt: number, rate: number) {
  if (o.mode === 'lurk' && dt > 0) o.lit += rate * dt
}

/** How fast a flashlight alerts the opening lurker, in seconds of full
 * exposure per second. Keep dim spill below notice and cap a direct hit so
 * overlapping torches can't skip the pause at the start of the encounter. */
export function wakeRate(beam: {
  angle: number; penumbra: number; intensity: number; distance: number; decay: number
}, alignment: number, metres: number, reflector = 1): number {
  const edge = Math.cos(beam.angle)
  if (alignment <= edge || (beam.distance > 0 && metres >= beam.distance)) return 0
  const core = Math.cos(beam.angle * (1 - beam.penumbra))
  const t = alignment >= core ? 1 : (alignment - edge) / (core - edge)
  const cutoff = beam.distance > 0 ? (1 - (metres / beam.distance) ** 4) ** 2 : 1
  const light = beam.intensity * reflector * t * t * (3 - 2 * t) * cutoff / Math.max(0.01, metres ** beam.decay)
  return Math.min(1, Math.max(0, (light - 0.5) / 4))
}
