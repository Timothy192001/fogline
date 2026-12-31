// Where the wearer's feet are, and how they get between places: the trench
// floor, stood up to the fire step, over the top by the parapet, across the
// open, and down into the enemy's trench. Pure numbers (no three): the host
// feeds it the step the controls want and copies the result into the player.
//
// Standing to is the firing line's (infantry.ts): facing the parapet beside a
// fire step, the wearer comes up onto it and his chest rises by the step's
// height. The host hands that rise in as `stand` (0 .. 1); this file only
// says when it is far enough up to count as on the step, and takes him over
// the bags from there once the whistle has gone.
import { STEPS, TRENCH, move } from './layout.ts'
import { atStep } from './battlefield.ts'
import { ENEMY, enemyMove, fieldHeight, fieldMove, type WireBelt } from './field.ts'

export type Zone = 'trench' | 'step' | 'climb' | 'field' | 'drop' | 'enemy'

export const FEET = {
  /** Stood this far up (of the firing line's 0 .. 1 rise) he is on the step:
   * the rifle rests on the bags and the head shows over them. */
  braced: 0.82,
  /** Push on into the parapet this long (s), once the whistle has gone, to climb out. */
  climbPush: 0.3,
  /** Seconds for the scramble over the parapet, and the drop into their trench. */
  climb: 1.55,
  drop: 0.62,
  /** Step up or down eases at this rate (1/s). */
  rise: 11,
} as const

export interface Feet {
  zone: Zone
  x: number
  y: number
  z: number
  /** Extra chest height over TRENCH.chest (m): the scramble's dip. */
  lift: number
  /** Leaning the body forward (rad), for the scramble and the drop. */
  lean: number
  /** Progress through a scripted move (s), and its ends. */
  t: number
  from: { x: number; y: number; z: number }
  to: { x: number; y: number; z: number }
  /** Time spent pushing into the parapet from the step (s). */
  push: number
  /** Caught on wire this frame. */
  snag: WireBelt | null
}

export const makeFeet = (x: number, z: number): Feet => ({
  zone: 'trench', x, y: TRENCH.floor, z, lift: 0, lean: 0, t: 0,
  from: { x, y: TRENCH.floor, z }, to: { x, y: TRENCH.floor, z }, push: 0, snag: null,
})

/** The fire step beside (x, z), if the wearer is right up against one. */
export function stepBeside(x: number, z: number) {
  return STEPS.find(s => z > s.z0 + 0.1 && z < s.z1 - 0.1 && x < s.x1 + TRENCH.radius + 0.06) ?? null
}

/** Where the firing line would stand him up (infantry.ts asks the same):
 * beside a fire step, facing the parapet, not hurrying. The host uses this
 * for its own rise when the firing line is not there to give one. */
export const canStand = (x: number, z: number, yaw: number, speed: number) => atStep(x, z, yaw) && speed < 2.6

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const ease = (t: number) => { const x = clamp01(t); return x * x * (3 - 2 * x) }

function approach(v: number, to: number, rate: number, dt: number) {
  return to + (v - to) * Math.exp(-rate * dt)
}

/** Begin a scripted move from where the feet are to `to`. */
function script(f: Feet, zone: 'climb' | 'drop', to: { x: number; y: number; z: number }) {
  f.zone = zone
  f.t = 0
  f.from = { x: f.x, y: f.y, z: f.z }
  f.to = to
  f.push = 0
}

export interface StepResult { blockedX: boolean; blockedZ: boolean; landed?: 'climbed' | 'dropped' }

/**
 * One frame of walking. (toX, toZ) is where the controls would take the feet;
 * `out` says the whistle has gone and the wearer may go over the top; `stand`
 * is how far the firing line has him stood up to the fire step (0 .. 1).
 * Returns which axes the ground stopped, and the moment a scripted move ends.
 */
export function stepFeet(f: Feet, toX: number, toZ: number, dt: number, out: boolean, stand = 0): StepResult {
  const wantX = toX - f.x
  f.snag = null
  switch (f.zone) {
    case 'trench':
    case 'step': {
      // The boards, walls and steps are the trench's; standing to only lifts the chest.
      const r = move(f.x, f.z, toX, toZ)
      f.x = r.x
      f.z = r.z
      f.y = approach(f.y, TRENCH.floor, FEET.rise, dt)
      f.lift = approach(f.lift, 0, FEET.rise, dt)
      f.zone = stand >= FEET.braced ? 'step' : 'trench'
      // Up on the step after the whistle: keep pushing at the bags and he goes over them.
      f.push = out && f.zone === 'step' && wantX < -0.3 * dt && stepBeside(f.x, f.z) ? f.push + dt : 0
      if (f.push >= FEET.climbPush) {
        // Feet on the step, where the rise has carried the chest.
        f.y = TRENCH.floor + Math.min(1, stand) * TRENCH.stepHeight
        script(f, 'climb', { x: -1.9, y: fieldHeight(-1.9, f.z), z: f.z })
        return { blockedX: true, blockedZ: true }
      }
      return { blockedX: r.blockedX, blockedZ: r.blockedZ }
    }
    case 'climb': {
      f.t += dt
      const k = clamp01(f.t / FEET.climb)
      // Hands on the bags and up (first 40%), then a knee over and out onto the mud.
      const up = ease(k / 0.42), over = ease((k - 0.3) / 0.7)
      f.x = f.from.x + (f.to.x - f.from.x) * over
      f.z = f.from.z + (f.to.z - f.from.z) * over
      f.y = f.from.y + (f.to.y - f.from.y) * up
      // The chest dips as the knee comes up onto the parapet, then straightens.
      f.lift = -0.42 * Math.sin(Math.PI * clamp01((k - 0.25) / 0.6))
      f.lean = 0.5 * Math.sin(Math.PI * clamp01((k - 0.1) / 0.85))
      if (k >= 1) {
        f.zone = 'field'
        f.lift = f.lean = 0
        return { blockedX: true, blockedZ: true, landed: 'climbed' }
      }
      return { blockedX: true, blockedZ: true }
    }
    case 'field': {
      const r = fieldMove(f.x, f.z, toX, toZ)
      f.x = r.x
      f.z = r.z
      f.y = approach(f.y, r.y, 16, dt)
      f.snag = r.snag
      f.lift = approach(f.lift, 0, FEET.rise, dt)
      f.lean = approach(f.lean, 0, 6, dt)
      if (f.x <= ENEMY.lip + 0.02) {
        script(f, 'drop', { x: ENEMY.landX, y: TRENCH.floor, z: f.z })
        return { blockedX: true, blockedZ: true }
      }
      return { blockedX: r.blockedX, blockedZ: r.blockedZ }
    }
    case 'drop': {
      f.t += dt
      const k = clamp01(f.t / FEET.drop)
      f.x = f.from.x + (f.to.x - f.from.x) * ease(k)
      f.z = f.from.z
      // A short hop up over their bags, then down 2 m into the trench.
      f.y = f.from.y + 0.28 * Math.sin(Math.PI * Math.min(1, k * 1.6)) + (f.to.y - f.from.y) * k * k
      f.lean = 0.35 * Math.sin(Math.PI * k)
      if (k >= 1) {
        f.zone = 'enemy'
        f.y = f.to.y
        f.lean = 0
        return { blockedX: true, blockedZ: true, landed: 'dropped' }
      }
      return { blockedX: true, blockedZ: true }
    }
    case 'enemy': {
      const r = enemyMove(toX, toZ)
      f.x = r.x
      f.z = r.z
      f.y = approach(f.y, TRENCH.floor, FEET.rise, dt)
      return { blockedX: r.blockedX, blockedZ: r.blockedZ }
    }
  }
}

/** How much of the wearer shows to an enemy rifle (0 hidden .. 1 standing in the open). */
export function exposure(zone: Zone, cover: number): number {
  switch (zone) {
    case 'trench': return 0
    case 'step': return 0.35
    case 'climb': return 0.9
    case 'drop': return 0.6
    case 'enemy': return 0.5
    case 'field': return 1 - 0.8 * cover
  }
}
