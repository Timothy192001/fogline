// What the zombie that brought the wearer down does next: it goes down on its
// knees after them. Metres, seconds, radians. No three import, so node can
// test it.
export const POUNCE = {
  drops: 5.5, // how fast it goes down, and gets up again, per second
  rises: 4,
  hips: 0.46, // height of the hips once it is kneeling
  knee: 0.07, // and of the knees: half a trouser leg off the tiles
  back: 0.3, // how far behind its feet the hips settle, to keep the face in the beam
  fold: 1.32, // radians the trunk pitches forward from upright
  face: 0.72, // and the face, so it looks into the lens and not at the floor
} as const

interface Point { x: number; z: number }
interface Clawing { mode: string; x: number; z: number }

/** One of them gets there first. The rest stay standing behind it, and it
 * keeps its place while it still has its hands on the wearer. */
export function pouncer<T extends Clawing>(minds: readonly T[], lens: Point, down: boolean, last?: T): T | undefined {
  if (!down) return
  if (last?.mode === 'claw' && minds.includes(last)) return last
  let best: T | undefined, least = Infinity
  for (const mind of minds) {
    if (mind.mode !== 'claw') continue
    const d = Math.hypot(mind.x - lens.x, mind.z - lens.z)
    if (d < least) [best, least] = [mind, d]
  }
  return best
}

/** Share of the way down, 0 to 1. Exact for any frame rate. */
export function pounceWeight(weight: number, on: boolean, dt: number): number {
  if (dt <= 0) return weight
  const next = weight + ((on ? 1 : 0) - weight) * (1 - Math.exp(-(on ? POUNCE.drops : POUNCE.rises) * dt))
  return !on && next < 0.01 ? 0 : next
}

/** Where the thigh points, as shares of its length forward and down, to rest
 * the knee on the floor from hips this high. The shin then lies back. */
export function kneel(hips: number, thigh: number): { forward: number; down: number } {
  const down = Math.min(1, Math.max(0, (hips - POUNCE.knee) / thigh))
  return { forward: Math.sqrt(1 - down * down), down }
}
