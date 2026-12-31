// Where the wearer's feet are, and how they get between places: the trench
// floor, up onto the fire step, over the top by the parapet, across the open,
// and down into the enemy's trench. Pure numbers (no three): the host feeds it
// the step the controls want and copies the result into the player.
import { STEPS, TRENCH, inside, move } from './layout.ts'
import { ENEMY, enemyMove, fieldHeight, fieldMove, type WireBelt } from './field.ts'

export type Zone = 'trench' | 'step' | 'climb' | 'field' | 'drop' | 'enemy'

export const FEET = {
  /** Standing to on the fire step the wearer straightens up into the parapet:
   * the chest rises this much more (m), enough for the rifle, resting on the
   * bags, and the lens above it to clear them. */
  standTo: 0.32,
  /** Push into the fire step this long (s) to get up on it. */
  mount: 0.12,
  /** Up on the step, x of the chest (against the parapet). */
  stepX: STEPS[0].x0 + 0.27,
  /** Pull back this hard (m/s, toward +X) to step down again. */
  dismount: 0.55,
  /** Push into the parapet this long (s), once the whistle has gone, to climb out. */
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
  /** Extra chest height over TRENCH.chest (m): standing to, or the scramble. */
  lift: number
  /** Leaning the body forward (rad), for the scramble and the drop. */
  lean: number
  /** Progress through a scripted move (s), and its ends. */
  t: number
  from: { x: number; y: number; z: number }
  to: { x: number; y: number; z: number }
  /** Time spent pushing into the step or the parapet (s). */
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

export interface StepResult { blockedX: boolean; blockedZ: boolean; landed?: 'climbed' | 'dropped' | 'step' }

/**
 * One frame of walking. (toX, toZ) is where the controls would take the feet;
 * `out` says the whistle has gone and the wearer may go over the top. Returns
 * which axes the ground stopped, and the moment a scripted move finishes.
 */
export function stepFeet(f: Feet, toX: number, toZ: number, dt: number, out: boolean): StepResult {
  const wantX = toX - f.x
  f.snag = null
  switch (f.zone) {
    case 'trench': {
      const r = move(f.x, f.z, toX, toZ)
      const step = r.blockedX && wantX < 0 ? stepBeside(f.x, r.z) : null
      f.push = step ? f.push + dt : 0
      f.x = r.x
      f.z = r.z
      f.y = approach(f.y, TRENCH.floor, FEET.rise, dt)
      f.lift = approach(f.lift, 0, FEET.rise, dt)
      if (step && f.push >= FEET.mount) {
        f.zone = 'step'
        f.push = 0
        return { blockedX: true, blockedZ: r.blockedZ, landed: 'step' }
      }
      return { blockedX: r.blockedX, blockedZ: r.blockedZ }
    }
    case 'step': {
      const s = STEPS.find(r => inside(r, FEET.stepX, f.z)) ?? STEPS[0]
      const z = Math.min(s.z1 - TRENCH.radius, Math.max(s.z0 + TRENCH.radius, toZ))
      const blockedZ = z !== toZ
      f.z = z
      f.x = approach(f.x, FEET.stepX, FEET.rise, dt)
      f.y = approach(f.y, TRENCH.stepHeight, FEET.rise, dt)
      f.lift = approach(f.lift, FEET.standTo, FEET.rise * 0.6, dt)
      if (wantX > FEET.dismount * dt) {
        // Back down onto the boards behind.
        f.zone = 'trench'
        f.x = s.x1 + TRENCH.radius + 0.02
        return { blockedX: false, blockedZ }
      }
      f.push = out && wantX < -0.3 * dt ? f.push + dt : 0
      if (out && f.push >= FEET.climbPush) {
        script(f, 'climb', { x: -1.9, y: fieldHeight(-1.9, f.z), z: f.z })
        return { blockedX: true, blockedZ, landed: undefined }
      }
      return { blockedX: true, blockedZ }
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
      f.lift = FEET.standTo * (1 - up) - 0.42 * Math.sin(Math.PI * clamp01((k - 0.25) / 0.6))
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
