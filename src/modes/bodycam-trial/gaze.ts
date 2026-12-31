// Where a zombie looks while its body wanders. The walk and idle clips hang the
// head, and the walk weaves, so left alone the face points at the floor.
// Radians and seconds. No three import, so node can test it.
import type { Mode } from './zombieBrain.ts'

export const GAZE = {
  most: 0.88, // share of the way to the lens. The rest leaves the walk in the neck
  yaw: 1.15, // as far as the neck goes to either side of the hips
  up: 0.55,
  down: 0.75, // for a wearer on the floor
  lose: [1.7, 2.3], // it lets go of a player this far round behind it
  slack: 0.1, // the head hangs on its last angle until the aim is this far out
  snap: 16, // then catches up at this rate
  settle: 0.02,
  take: 5, // rate it finds the player, and lets go
  drop: 9,
} as const

export interface Gaze {
  /** Where the face points: from the hips, positive to its left, and above level. */
  yaw: number
  pitch: number
  weight: number
  moving: boolean
}

export const makeGaze = (): Gaze => ({ yaw: 0, pitch: 0, weight: 0, moving: false })

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))

/** The charge and the swipes carry the head their own way. A sleeper has not
 * noticed anyone, and a hit shakes the stare loose. */
export function interest(mode: Mode, yaw: number): number {
  const keen = mode === 'freeze' || mode === 'shamble' ? 1 : mode === 'stagger' ? 0.3 : 0
  const [from, to] = GAZE.lose
  const t = clamp((Math.abs(yaw) - from) / (to - from), 0, 1)
  return GAZE.most * keen * (1 - t * t * (3 - 2 * t))
}

/** Step toward a player at (yaw, pitch) from the hips, in fits and starts. */
export function follow(g: Gaze, mode: Mode, yaw: number, pitch: number, dt: number): Gaze {
  if (dt <= 0) return g
  const want = interest(mode, yaw)
  const weight = g.weight + (want - g.weight) * (1 - Math.exp(-(want > g.weight ? GAZE.take : GAZE.drop) * dt))
  const toYaw = clamp(yaw, -GAZE.yaw, GAZE.yaw), toPitch = clamp(pitch, -GAZE.down, GAZE.up)
  // Nothing shows yet, so start on the player instead of sweeping in from elsewhere.
  if (g.weight < 0.01) return { yaw: toYaw, pitch: toPitch, weight, moving: false }
  const off = Math.hypot(toYaw - g.yaw, toPitch - g.pitch)
  const moving = off > (g.moving ? GAZE.settle : GAZE.slack)
  const k = moving ? 1 - Math.exp(-GAZE.snap * dt) : 0
  return { yaw: g.yaw + (toYaw - g.yaw) * k, pitch: g.pitch + (toPitch - g.pitch) * k, weight, moving }
}
