// Dust and plaster grit knocked up off the tiles by falling bodies and running
// feet. Metres and seconds, Y up. No three import, so node can test it.
import { HALL } from './asylum.ts'

export const FLOOR_DUST = {
  /** Slower than this (m/s) a body part settles without raising anything, and
   * at the second speed it raises all it can. */
  slap: [0.6, 2.4],
  /** A foot only scuffs up dust above this ground speed (m/s). */
  run: 2.2,
  /** A part must lift this far clear before it can land again. */
  rearm: 0.07,
  drag: 3.4,
  /** Metres a second it settles, once the air has stopped it. */
  sink: 0.035,
  /** The most opaque one puff gets. They overlap. */
  haze: 0.52,
  /** Linear reflectance. Half that of the plaster it came from: each puff is a
   * flat sheet square to the lamp, where real dust scatters light all round. */
  colour: [0.18, 0.165, 0.135],
} as const

/** Bones that raise dust as a body comes down: the bone, its height when it is
 * lying on the floor (the ragdoll's own radius and a little for the pose), and
 * its share of the dust. */
export const FALLING = [
  ['pelvis', 0.15, 1], ['spine_03', 0.16, 1], ['Head', 0.13, 0.5],
  ['calf_l', 0.11, 0.4], ['calf_r', 0.11, 0.4], ['hand_l', 0.08, 0.3], ['hand_r', 0.08, 0.3],
] as const

export function dustBudget(quality: string) {
  // Each puff is a soft quad close to the camera, so phones get far fewer.
  return quality === 'low' ? { puffs: 32, share: 0.45 } : { puffs: 72, share: 1 }
}

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))

/** Watches one bone's height above the floor. */
export interface Lander { y: number; fall: number; down: boolean }
export const makeLander = (y: number, contact: number): Lander => ({ y, fall: 0, down: y <= contact })

/** The speed (m/s) it struck the floor at, on the one step it lands, else 0. */
export function land(o: Lander, y: number, contact: number, dt: number): number {
  if (dt <= 0) return 0
  const fall = (o.y - y) / dt
  // The floor stops it part way through a step. The step before was free.
  const speed = Math.max(fall, o.fall)
  o.y = y
  o.fall = fall
  if (o.down) {
    if (y > contact + FLOOR_DUST.rearm) o.down = false
    return 0
  }
  if (y > contact) return 0
  o.down = true
  return Math.max(0, speed)
}

/** Watches one ankle through a stride. Its height at contact differs from rig
 * to rig, so look for the bottom of the swing instead. */
export interface Foot { y: number; top: number; falling: boolean }
export const makeFoot = (y: number): Foot => ({ y, top: y, falling: false })

/** True on the step a foot stops coming down, after a real stride. */
export function plant(o: Foot, y: number): boolean {
  const drop = o.y - y
  o.y = y
  if (drop > 0.004) {
    o.falling = true
    return false
  }
  const planted = o.falling && o.top - y > 0.1
  o.falling = false
  o.top = planted ? y : Math.max(o.top, y)
  return planted
}

/** How much dust a landing at this speed raises, 0 to 1. */
export function slapStrength(speed: number): number {
  const [least, most] = FLOOR_DUST.slap
  return clamp((speed - least) / (most - least), 0, 1) ** 0.8
}

export interface Dust {
  x: number; y: number; z: number
  vx: number; vy: number; vz: number
  age: number; life: number
  size: number; growth: number
  haze: number; spin: number
}

type Random = () => number

/** Squeezed out from under a body: fast and flat along the floor, all round. */
export function slapDust(x: number, floor: number, z: number, strength: number, share: number, random: Random): Dust[] {
  const count = strength > 0 ? Math.ceil((2 + 10 * strength) * share) : 0
  const from = 6.3 * random()
  return Array.from({ length: count }, (_, i) => {
    const way = from + (i + 0.7 * random()) * 2 * Math.PI / count
    const speed = (0.7 + 2.1 * random()) * (0.45 + 0.55 * strength)
    return {
      x: x + 0.12 * Math.cos(way), y: floor + 0.05 + 0.05 * random(), z: z + 0.12 * Math.sin(way),
      vx: speed * Math.cos(way), vy: (0.25 + 1.5 * random() ** 1.5) * strength, vz: speed * Math.sin(way),
      age: 0, life: 1.5 + 1.9 * random(), size: 0.09 + 0.07 * random(), growth: 0.17 + 0.3 * strength * (0.6 + 0.4 * random()),
      haze: FLOOR_DUST.haze * (0.4 + 0.6 * strength) * (0.6 + 0.4 * random()), spin: 6.3 * random(),
    }
  })
}

/** Kicked back off a shoe. (vx, vz) is how the runner is moving. */
export function scuffDust(x: number, floor: number, z: number, vx: number, vz: number, share: number, random: Random): Dust[] {
  const speed = Math.hypot(vx, vz)
  if (speed < FLOOR_DUST.run) return []
  const bx = -vx / speed, bz = -vz / speed
  return Array.from({ length: Math.ceil(3 * share) }, () => {
    const back = 0.3 + 0.9 * random(), side = 0.8 * (random() - 0.5)
    return {
      x, y: floor + 0.04, z, vx: bx * back - bz * side, vy: 0.25 + 0.45 * random(), vz: bz * back + bx * side,
      age: 0, life: 0.8 + 0.9 * random(), size: 0.05 + 0.04 * random(), growth: 0.12 + 0.1 * random(),
      haze: FLOOR_DUST.haze * (0.4 + 0.3 * random()), spin: 6.3 * random(),
    }
  })
}

/** Exact for any frame rate. Returns false once it has thinned to nothing. */
export function driftDust(p: Dust, floor: number, dt: number): boolean {
  p.age += dt
  const { drag, sink } = FLOOR_DUST
  const slow = Math.exp(-drag * dt), carry = (1 - slow) / drag
  // Dust that reaches a wall gathers along the foot of it.
  p.x = clamp(p.x + p.vx * carry, 0.15 - HALL.wall, HALL.wall - 0.15)
  p.y = Math.max(floor + 0.03, p.y + p.vy * carry - sink * dt)
  p.z += p.vz * carry
  p.vx *= slow
  p.vy *= slow
  p.vz *= slow
  return p.age < p.life
}

/** Radius and opacity now. It bursts out, spreads and thins. */
export function dustLook(p: Dust) {
  const t = Math.min(1, p.age / p.life)
  return {
    radius: p.size + p.growth * (1 - Math.exp(-3.5 * t)),
    opacity: p.haze * Math.min(1, p.age / 0.05) * (1 - t) ** 1.5,
  }
}
