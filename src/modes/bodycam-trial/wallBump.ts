import { band, level, seeded } from './foley.ts'

// What running into a wall does to a camera strapped to the chest. Metres,
// seconds and radians. No three import, so node can test it.
export const BUMP = {
  /** Speed into the wall that is first felt, and the one that hits hardest. */
  least: 1.1,
  most: 3.6,
  /** Seconds before the next one, so a jittery stick cannot drum on a wall. */
  rest: 0.35,
  // The body carries on into the wall, then rocks back off it.
  sway: 27, // rad/s
  settle: 10, // per second
  life: 0.55,
  travel: 0.05,
  pitch: 0.105,
  roll: 0.1,
  yaw: 0.055,
  shake: 0.02,
} as const

interface Flat { x: number; z: number }

/** (x, z) is the unit way the wearer was travelling into the wall. */
export interface Bump extends Flat { force: number }
export interface Jolt extends Bump { age: number }

/** Only a wall stops one axis dead: letting go of a key slows the wearer over
 * several frames. So this needs no layout, and works in any hall that zeroes
 * the speed it takes. Call once a frame, after the wearer has been confined. */
export function makeWallWatch() {
  let x = 0, z = 0, wait = 0
  return (dt: number, velocity: Flat, down: boolean): Bump | null => {
    if (dt <= 0) return null
    wait = Math.max(0, wait - dt)
    const lostX = !down && velocity.x === 0 ? x : 0, lostZ = !down && velocity.z === 0 ? z : 0
    x = velocity.x
    z = velocity.z
    const speed = Math.hypot(lostX, lostZ)
    if (speed < BUMP.least || wait > 0) return null
    wait = BUMP.rest
    const hard = Math.min(1, (speed - BUMP.least) / (BUMP.most - BUMP.least))
    return { x: lostX / speed, z: lostZ / speed, force: 0.15 + 0.85 * hard }
  }
}

const crest = Math.atan2(BUMP.sway, BUMP.settle) / BUMP.sway
const wave = (t: number) => Math.exp(-BUMP.settle * t) * Math.sin(BUMP.sway * t)

/** 1 at the deepest point, then below zero on the rebound. Ends at rest. */
export function rock(age: number): number {
  if (age <= 0 || age >= BUMP.life) return 0
  return wave(age) / wave(crest) * (1 - (age / BUMP.life) ** 4)
}

export function advanceJolts(jolts: readonly Jolt[], dt: number): Jolt[] {
  // A long frame must still show the hit.
  return jolts.map(j => ({ ...j, age: j.age ? j.age + dt : Math.min(dt, crest) })).filter(j => j.age < BUMP.life)
}

/** To add to the chest camera's pose: x and z in the world, angles in YXZ.
 * The chest folds over whichever side of it was stopped. */
export function joltPose(jolts: readonly Jolt[], yaw: number, reducedMotion: boolean) {
  const pose = { x: 0, z: 0, pitch: 0, yaw: 0, roll: 0 }
  const amount = reducedMotion ? 0.16 : 1
  const c = Math.cos(yaw), s = Math.sin(yaw)
  for (const { x, z, force, age } of jolts) {
    const k = amount * force * rock(age)
    const ahead = -x * s - z * c, right = x * c - z * s
    pose.x += BUMP.travel * k * x
    pose.z += BUMP.travel * k * z
    pose.pitch -= BUMP.pitch * k * ahead
    pose.roll -= BUMP.roll * k * right
    pose.yaw -= BUMP.yaw * k * right
    // The camera's own clip rattles for a moment after the body has hit.
    const shock = (reducedMotion ? 0.06 : 1) * BUMP.shake * force * Math.max(0, 1 - age / 0.13) ** 2
    pose.pitch += shock * Math.sin(171 * age)
    pose.roll += shock * Math.sin(133 * age + 0.6)
  }
  return pose
}

/** A shoulder and a loaded vest against old boards: the weight, the hollow
 * panel answering, then everything on the vest knocking once behind it. */
export function wallThud(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = new Float32Array(Math.ceil(0.42 * sr))
  const weight = 82 + 14 * random(), panel = 168 + 40 * random(), board = 395 + 90 * random()
  const cloth = band(random, sr, 250, 1500), grit = band(random, sr, 1800, 6000)
  const knock = 0.034 + 0.018 * random()
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, late = t - knock
    d[i] = Math.exp(-t / 0.05) * Math.sin(2 * Math.PI * weight * t)
      + 0.55 * Math.exp(-t / 0.075) * Math.sin(2 * Math.PI * panel * t)
      + 0.2 * Math.exp(-t / 0.03) * Math.sin(2 * Math.PI * board * t)
      + 1.3 * Math.exp(-t / 0.018) * cloth()
    if (late > 0) {
      d[i] += 0.28 * Math.exp(-late / 0.014) * Math.sin(2 * Math.PI * 720 * late)
        + 0.5 * Math.exp(-late / 0.06) * grit() // plaster ticking down behind the boards
    }
  }
  return level(d, 0.85)
}
