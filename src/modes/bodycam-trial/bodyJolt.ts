// A round into a body that has already gone limp. Metres and seconds.
// No three import, so node can test it.
import type { Vec } from './zombieBrain.ts'

export const JOLT = {
  speed: 3, // m/s given to the flesh right where the round goes in
  reach: 0.2, // how far from there it carries, one standard deviation
  hop: 0.3, // on the floor, the share of that speed that lifts it
  rebound: 0.45, // and how much more when the round comes straight down
  floor: [0.16, 0.45], // lying below the first height, falling free above the second
} as const

/** Kick the ragdoll's points nearest a hit. `now` and `last` are xyz positions
 * one step apart, so the difference is the velocity. `way` is the shot's unit
 * direction. A body in the air goes with the round. One on the floor has
 * nowhere to go but along the tiles and up off them. */
export function jolt(now: Float32Array, last: Float32Array, at: Vec, way: Vec, floor: number, step = 1 / 60): void {
  const [low, high] = JOLT.floor
  for (let i = 0; i < now.length; i += 3) {
    const dx = now[i] - at[0], dy = now[i + 1] - at[1], dz = now[i + 2] - at[2]
    const push = JOLT.speed * step * Math.exp(-(dx * dx + dy * dy + dz * dz) / (2 * JOLT.reach ** 2))
    const down = Math.min(1, Math.max(0, (high - (now[i + 1] - floor)) / (high - low)))
    const up = JOLT.hop + JOLT.rebound * Math.max(0, -way[1])
    last[i] -= push * way[0]
    last[i + 1] -= push * (way[1] + (up - way[1]) * down)
    last[i + 2] -= push * way[2]
  }
}
