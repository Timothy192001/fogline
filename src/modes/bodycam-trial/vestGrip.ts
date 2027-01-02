// What a zombie's hold does to the wearer. A swipe that lands leaves a hand in
// the vest. Backing off pulls the arm straight, and from there the wearer hauls
// the zombie along until the cloth tears free. The camera is on that vest.
// Metres, seconds, radians. No three import, so node can test it.
import { ZOMBIE } from './zombieBrain.ts'

export const GRIP = {
  lasts: 1.3, // fingers slip this long after the last swipe landed. The next one renews it
  slack: ZOMBIE.hold + 0.02, // nearer than this the arm is bent and nothing pulls
  taut: 0.92, // here it is straight
  reach: 1.12, // no arm is longer
  free: 3.7, // fastest retreat with the arm bent, just over a sprint
  hauling: 0.85, // and with it straight, dragging the zombie's weight
  tears: 0.7, // seconds of hauling that rip the vest out of its hand
  // The lens on its strap: quick, and loose enough to swing back past centre.
  frequency: 19,
  damping: 0.4,
  shift: 0.05,
  pitch: 0.12,
  yaw: 0.05,
  roll: 0.15,
  tremor: 0.011,
} as const

interface Flat { x: number; z: number }
export interface Holder { alive: boolean; root: { visible: boolean; position: Flat } }
interface Grip { left: number; strain: number }

export interface Vest<T extends Holder> {
  grips: Map<T, Grip>
  /** How far the vest is pulled across the floor, and how fast. 1 is one straight arm. */
  lean: Flat
  rate: Flat
  /** 1 while the wearer is hauling against a hand, eased. */
  haul: number
  time: number
}

export const makeVest = <T extends Holder>(): Vest<T> =>
  ({ grips: new Map(), lean: { x: 0, z: 0 }, rate: { x: 0, z: 0 }, haul: 0, time: 0 })

/** 0 with the arm bent, 1 with it straight. */
export function tension(distance: number): number {
  const t = Math.min(1, Math.max(0, (distance - GRIP.slack) / (GRIP.taut - GRIP.slack)))
  return t * t * (3 - 2 * t)
}

/** A swipe has landed from (x, z). Whoever stands there now has hold. */
export function take<T extends Holder>(vest: Vest<T>, zombies: readonly T[], x: number, z: number): void {
  let by: T | undefined, nearest = 0.3
  for (const zombie of zombies) {
    if (!zombie.alive || !zombie.root.visible) continue
    const { position: p } = zombie.root
    const d = Math.hypot(p.x - x, p.z - z)
    if (d < nearest) {
      nearest = d
      by = zombie
    }
  }
  if (by) vest.grips.set(by, { left: GRIP.lasts, strain: vest.grips.get(by)?.strain ?? 0 })
}

/** Holds back the step just taken, and its speed, and moves the vest. Limits
 * speed rather than adding a force, so a grip is as strong at 30 fps as at 144.
 * Returns true if the wearer was held back. */
export function haul<T extends Holder>(vest: Vest<T>, position: Flat, velocity: Flat, dt: number): boolean {
  if (dt <= 0) return false
  vest.time += dt
  const target = { x: 0, z: 0 }
  let held = false
  for (const [zombie, grip] of vest.grips) {
    const { alive, root } = zombie
    const dx = root.position.x - position.x, dz = root.position.z - position.z, d = Math.hypot(dx, dz)
    grip.left -= dt
    if (!alive || !root.visible || grip.left <= 0 || d > GRIP.reach || d < 1e-4) {
      vest.grips.delete(zombie)
      continue
    }
    const x = dx / d, z = dz / d, pull = tension(d)
    const away = -(velocity.x * x + velocity.z * z)
    const extra = away - (GRIP.free + (GRIP.hauling - GRIP.free) * pull)
    if (extra > 0) {
      held = true
      velocity.x += x * extra
      velocity.z += z * extra
      position.x += x * extra * dt
      position.z += z * extra * dt
      grip.strain += dt
      if (grip.strain >= GRIP.tears) {
        vest.grips.delete(zombie)
        continue
      }
    } else grip.strain = Math.max(0, grip.strain - dt)
    target.x += x * pull
    target.z += z * pull
  }
  const most = Math.max(1, Math.hypot(target.x, target.z) / 1.4)
  vest.haul += (Number(held) - vest.haul) * (1 - Math.exp(-16 * dt))
  // Fixed short steps: the swing must look the same at any frame rate.
  const steps = Math.ceil(dt * 240 - 1e-6), h = dt / steps, w = GRIP.frequency
  for (let i = 0; i < steps; i++) {
    for (const k of ['x', 'z'] as const) {
      vest.rate[k] += (w * w * (target[k] / most - vest.lean[k]) - 2 * GRIP.damping * w * vest.rate[k]) * h
      vest.lean[k] += vest.rate[k] * h
    }
  }
  return held
}

/** Lets go of everything at once, with no swing left over. */
export function letGo<T extends Holder>(vest: Vest<T>): void {
  vest.grips.clear()
  vest.lean.x = vest.lean.z = vest.rate.x = vest.rate.z = vest.haul = 0
}

/** Added to the chest camera's own pose. (x, z) is along the floor. Pulled
 * from in front the lens dips, from behind it tips up, from the side it leans. */
export function gripPose({ lean, haul: hauling, time }: Vest<Holder>, yaw: number, reducedMotion: boolean) {
  const amount = reducedMotion ? 0.16 : 1
  const s = Math.sin(yaw), c = Math.cos(yaw)
  const back = lean.x * s + lean.z * c, right = lean.x * c - lean.z * s
  const shake = reducedMotion ? 0 : GRIP.tremor * hauling
  return {
    x: amount * GRIP.shift * lean.x,
    z: amount * GRIP.shift * lean.z,
    pitch: amount * GRIP.pitch * back + shake * Math.sin(41 * time),
    yaw: -amount * GRIP.yaw * right + 0.7 * shake * Math.sin(33 * time + 1),
    roll: -amount * GRIP.roll * right + shake * Math.sin(27 * time + 2),
  }
}
