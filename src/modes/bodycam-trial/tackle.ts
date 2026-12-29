import { FOLEY } from './foley.ts'

// What a charge does when it arrives: a whole body into the chest the camera is
// strapped to. Metres, seconds and radians. No three import, so node can test it.
export const TACKLE = {
  /** Its shoulder meets the vest here, just before it can start to claw. */
  reach: 1,
  /** How fast the gap must be closing to be felt, and what hits hardest. */
  least: 1.2,
  most: 4,
  /** It has to break off this far, or slow to this, before it can do it again. */
  clear: 1.8,
  spent: 1.2,
  // The wearer is driven back a step while they find their feet.
  shove: 0.34,
  steps: 0.4,
  // The chest is thrown, folds back past upright, and settles.
  sway: 14, // rad/s
  settle: 5, // per second
  life: 0.9,
  pitch: 0.19,
  roll: 0.13,
  yaw: 0.1,
  sink: 0.06,
  shake: 0.035,
} as const

const T = TACKLE

interface Flat { x: number; z: number }

/** (x, z) is the unit way the wearer is driven. `side` is 1 when the zombie
 * passes to the right of their middle, as it sees them, and -1 to the left. */
export interface Tackle extends Flat { force: number; side: 1 | -1 }
export interface Reel extends Tackle { age: number }

interface Runner { root: { position: Flat; visible: boolean }; alive: boolean }

/** Finds a charge landing from how the bodies move, so it needs nothing from
 * the zombies' own minds. Call it once a frame, after they have moved. */
export function makeTackleWatch() {
  const runs = new WeakMap<Runner, { x: number; z: number; speed: number; gap: number; ready: boolean }>()
  return (dt: number, wearer: Flat, runners: readonly Runner[], down: boolean): Tackle | null => {
    if (dt <= 0) return null
    let hardest: Tackle | null = null
    for (const runner of runners) {
      const { position, visible } = runner.root
      const dx = wearer.x - position.x, dz = wearer.z - position.z, gap = Math.hypot(dx, dz)
      const last = runs.get(runner)
      const mx = last ? position.x - last.x : 0, mz = last ? position.z - last.z : 0
      // Fallen, or stood up again somewhere else.
      if (!last || !runner.alive || !visible || Math.hypot(mx, mz) > 1) {
        runs.set(runner, { x: position.x, z: position.z, speed: 0, gap, ready: false })
        continue
      }
      // Its own way toward the wearer. It starts to pull up in the same step
      // that it arrives, so the step before counts as well.
      const speed = gap > 1e-4 ? (mx * dx + mz * dz) / gap / dt : 0
      const ran = Math.max(speed, last.speed), closing = Math.max((last.gap - gap) / dt, 0)
      if (gap > T.clear || speed < T.spent) last.ready = true
      if (last.ready && gap < T.reach && ran > FOLEY.sprintAt) {
        last.ready = false
        // Backing off takes the sting out of it. Outrunning it, all of it.
        const hard = Math.min(1, (closing - T.least) / (T.most - T.least))
        if (!down && hard > 0 && (!hardest || hard > hardest.force)) {
          hardest = { x: dx / gap, z: dz / gap, force: 0.3 + 0.7 * hard, side: mx * dz - mz * dx < 0 ? -1 : 1 }
        }
      }
      Object.assign(last, { x: position.x, z: position.z, speed, gap })
    }
    return hardest
  }
}

const crest = Math.atan2(T.sway, T.settle) / T.sway
const wave = (t: number) => Math.exp(-T.settle * t) * Math.sin(T.sway * t)

/** 1 with the chest thrown furthest, below zero as it folds back. Ends at rest. */
export function reel(age: number): number {
  if (age <= 0 || age >= T.life) return 0
  return wave(age) / wave(crest) * (1 - (age / T.life) ** 4)
}

/** How far the wearer has been driven, 0 to 1. */
export function stagger(age: number): number {
  return 1 - (1 - Math.min(1, Math.max(0, age / T.steps))) ** 3
}

/** Two can arrive together. A long frame must still show the hit. */
export function advanceReels(reels: readonly Reel[], dt: number): { reels: Reel[]; x: number; z: number } {
  let x = 0, z = 0
  const next = reels.map(r => {
    const age = r.age ? r.age + dt : Math.min(dt, crest)
    const step = T.shove * r.force * (stagger(age) - stagger(r.age))
    x += step * r.x
    z += step * r.z
    return { ...r, age }
  }).filter(r => r.age < T.life)
  return { reels: next, x, z }
}

/** To add to the chest camera's pose: `up` in metres, angles in YXZ. */
export function reelPose(reels: readonly Reel[], yaw: number, reducedMotion: boolean) {
  const pose = { up: 0, pitch: 0, yaw: 0, roll: 0 }
  const amount = reducedMotion ? 0.16 : 1
  const c = Math.cos(yaw), s = Math.sin(yaw)
  for (const { x, z, force, side, age } of reels) {
    const k = amount * force * reel(age)
    const back = x * s + z * c, right = x * c - z * s
    // Hit in the chest, the lens goes up. Hit in the back, down at the tiles.
    pose.pitch += T.pitch * k * back
    pose.roll -= k * (T.roll * right + 0.6 * T.roll * side * back)
    pose.yaw += T.yaw * k * side * back
    // The knees give, and take it back as the feet catch up.
    pose.up -= T.sink * amount * force * Math.sin(Math.PI * Math.min(1, age / T.life)) ** 2
    const shock = (reducedMotion ? 0.06 : 1) * T.shake * force * Math.max(0, 1 - age / 0.16) ** 2
    pose.pitch += shock * Math.sin(157 * age)
    pose.roll += shock * Math.sin(119 * age + 0.6)
  }
  return pose
}
