// What leaves a body in the air when a round goes through it: a fine mist that
// hangs in the light, and drops thrown clear of it. Metres, seconds and radians.
// No three import, so node can test it.
import { HALL, type Vec } from './asylum.ts'
import type { Puff } from './impacts.ts'
import type { Part } from './zombieBrain.ts'

type Random = () => number

export const MIST = {
  /** Puffs and drops for one round, both sides of the body together. */
  head: { puffs: 9, drops: 26, size: 0.2 },
  torso: { puffs: 7, drops: 18, size: 0.17 },
  limb: { puffs: 4, drops: 9, size: 0.11 },
  /** Share that comes back out of the entry, towards the pistol. The body hides
   * most of the rest from a camera behind the shot. */
  back: 0.35,
  /** Opacity of a fresh puff. */
  haze: 0.5,
  /** Seconds a puff hangs, shortest and longest. */
  hang: [0.7, 1.9],
  /** Metres a second a drop leaves at, slowest and fastest. */
  throw: [1.2, 5.2],
  /** Seconds the camera's shutter is open. A drop streaks this far. */
  shutter: 1 / 48,
  /** Mist is drawn this share of its width nearer the lens, or a flat puff
   * would slice through the body it came out of. */
  clear: 0.5,
  gravity: 9.8,
  drag: 1.1,
} as const satisfies Record<Part, unknown> & Record<string, unknown>

export function mistBudget(quality: string) {
  return quality === 'low' ? { puffs: 14, drops: 36, share: 0.5 } : { puffs: 36, drops: 110, share: 1 }
}

export interface Drop { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; age: number }

/** Within `spread` of `way`, unit length. */
function scatter(way: Vec, spread: number, random: Random): Vec {
  const v = way.map(k => k + spread * (2 * random() - 1))
  const size = Math.hypot(...v) || 1
  return [v[0] / size, v[1] / size, v[2] / size]
}

/** Everything one round puts in the air. `gore` scales the amount, as it does
 * for the stains. The first puffs and drops are the ones that come back. */
export function burst(entry: Vec, exit: Vec, way: Vec, part: Part, random: Random, share: number, gore: number) {
  const { puffs, drops, size } = MIST[part]
  const puff: Puff[] = [], drop: Drop[] = []
  if (gore <= 0) return { puffs: puff, drops: drop }
  const away: Vec = [-way[0], -way[1], -way[2]]
  const count = (n: number) => Math.max(1, Math.round(n * share * gore))
  const some = count(puffs), many = count(drops)
  for (let i = 0; i < some; i++) {
    const back = i < Math.ceil(some * MIST.back)
    const at = back ? entry : exit, [x, y, z] = scatter(back ? away : way, back ? 0.8 : 0.45, random)
    const speed = (back ? 0.5 : 1) * (0.5 + 2.4 * random())
    puff.push({
      x: at[0], y: at[1], z: at[2], vx: x * speed, vy: y * speed, vz: z * speed, age: 0,
      life: (back ? 0.6 : 1) * (MIST.hang[0] + (MIST.hang[1] - MIST.hang[0]) * random()),
      size: (back ? 0.75 : 1) * size * (0.7 + 0.6 * random()), spin: 6.3 * random(),
      haze: (back ? 0.7 : 1) * MIST.haze * (0.6 + 0.4 * random()),
    })
  }
  for (let i = 0; i < many; i++) {
    const back = i < Math.ceil(many * MIST.back)
    const at = back ? entry : exit, [x, y, z] = scatter(back ? away : way, back ? 1 : 0.6, random)
    const speed = (back ? 0.6 : 1) * (MIST.throw[0] + (MIST.throw[1] - MIST.throw[0]) * random() ** 1.5)
    drop.push({
      x: at[0], y: at[1], z: at[2], vx: x * speed, vy: y * speed + 0.7 * random(), vz: z * speed,
      size: 0.005 + 0.011 * random() ** 2, age: 0,
    })
  }
  return { puffs: puff, drops: drop }
}

/** Width and opacity now. It bursts open at once, then thins as it spreads. */
export function mistLook(p: Puff) {
  const t = Math.min(1, p.age / p.life)
  return { size: p.size * (0.45 + 1.9 * (1 - Math.exp(-4 * t))), alpha: p.haze * (1 - t) ** 1.8 }
}

/** Exact for any frame rate. False once it has reached the floor or a wall,
 * where modules/spatter.ts takes over. */
export function fly(d: Drop, dt: number, floor: number): boolean {
  const slow = Math.exp(-MIST.drag * dt), carry = (1 - slow) / MIST.drag, fall = MIST.gravity / MIST.drag
  d.x += d.vx * carry
  d.z += d.vz * carry
  d.y += (d.vy + fall) * carry - fall * dt
  d.vx *= slow
  d.vz *= slow
  d.vy = (d.vy + fall) * slow - fall
  d.age += dt
  return d.y > floor && Math.abs(d.x) < HALL.wall
}

/** Length of the streak a drop leaves while the shutter is open. */
export const streak = (d: Drop) => d.size + Math.hypot(d.vx, d.vy, d.vz) * MIST.shutter
