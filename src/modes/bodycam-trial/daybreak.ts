// Daybreak • parallel horizontal WW1 trench lines separated by open no man's land.
// Shared by the 3D builder, steering, shots, ragdolls and wave defense. Metres, forward is -Z.
import {
  GROUND_Y, TRENCH_HALF_LEN, TRENCH_HALF_W, TRENCH_Z, TrenchWaves,
} from './trenchWaves.ts'
import { TrenchActions } from './trenchActions.ts'

export { GROUND_Y, TRENCH_HALF_LEN, TRENCH_HALF_W, TRENCH_Z } from './trenchWaves.ts'
export const ROWS: readonly number[] = TRENCH_Z
export const LANES = [-10, 0, 10] as const
export const LIMIT = { side: TRENCH_HALF_LEN, near: TRENCH_HALF_W, far: -116 }

type Point = { x: number; z: number }
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n))
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
const bank = (x0: number, x1: number, z0: number, z1: number) => ({ x0, x1, z0, z1, y0: -0.3, y1: 2.05 })

// Outer perimeter embankments keep ragdolls and movement inside the battlefield
// while leaving no man's land open for line-of-sight firing and zombie charges.
export const BANKS: readonly ReturnType<typeof bank>[] = []
export const WALLS = [
  bank(-TRENCH_HALF_LEN - 5, -TRENCH_HALF_LEN, LIMIT.far, LIMIT.near),
  bank(TRENCH_HALF_LEN, TRENCH_HALF_LEN + 5, LIMIT.far, LIMIT.near),
  bank(-TRENCH_HALF_LEN - 5, TRENCH_HALF_LEN + 5, LIMIT.far - 5, LIMIT.far),
  bank(-TRENCH_HALF_LEN - 5, TRENCH_HALF_LEN + 5, LIMIT.near, LIMIT.near + 5),
]

const LIP_RAMP = 0.55

/** Ground height at (x, z): 0 on trench duckboards, smoothly ramping to GROUND_Y on no man's land. */
export function groundY(_x: number, z: number): number {
  for (let i = 0; i < TRENCH_Z.length; i++) {
    const dz = Math.abs(z - TRENCH_Z[i])
    if (dz <= TRENCH_HALF_W) return 0
    if (dz < TRENCH_HALF_W + LIP_RAMP) {
      const t = (dz - TRENCH_HALF_W) / LIP_RAMP
      return GROUND_Y * t * t * (3 - 2 * t)
    }
  }
  return GROUND_Y
}

/** True when z lies inside the given trench's floor span. */
export function inTrench(z: number, trenchIndex: number): boolean {
  const tz = TRENCH_Z[trenchIndex]
  return tz !== undefined && Math.abs(z - tz) <= TRENCH_HALF_W
}

/** Open no man's land has unobstructed sightlines from the trench parapet across the field. */
export function clear(a: Point, b: Point, pad = 0): boolean {
  const xMin = -LIMIT.side + pad, xMax = LIMIT.side - pad
  const zMin = LIMIT.far + pad, zMax = LIMIT.near - pad
  return a.x >= xMin && a.x <= xMax && b.x >= xMin && b.x <= xMax &&
    a.z >= zMin && a.z <= zMax && b.z >= zMin && b.z <= zMax
}

export function constrain(p: Point, pad = 0.48, rearLimit = LIMIT.near): Point {
  p.x = clamp(p.x, -LIMIT.side + pad, LIMIT.side - pad)
  p.z = clamp(p.z, LIMIT.far + pad, rearLimit - pad)
  return p
}

export class Daybreak {
  readonly bounds = LIMIT
  readonly walls = WALLS
  readonly waves: TrenchWaves
  readonly actions = new TrenchActions()
  readonly clear = clear
  readonly groundY = groundY
  private readonly player = { x: 0, z: 0 }

  constructor(phone = false) {
    this.waves = new TrenchWaves(phone)
  }

  /** General actor constraint (zombies & squad): stay inside the field and ahead of the rear parados. */
  constrain = (p: Point, pad = 0.48): Point => {
    const rear = this.waves.currentTrenchZ() + TRENCH_HALF_W
    return constrain(p, pad, rear)
  }

  /** Player constraint: locked inside the active trench until waves are cleared and parapet is vaulted. */
  constrainPlayer(p: Point, pad = 0.54): Point {
    p.x = clamp(p.x, -LIMIT.side + pad, LIMIT.side - pad)
    const { phase } = this.waves
    const tz = this.waves.currentTrenchZ()
    if (phase === 'vaulting') return p
    if (phase === 'advancing') {
      const nextZ = this.waves.nextTrenchZ()
      const frontLimit = (nextZ !== null ? nextZ - TRENCH_HALF_W : LIMIT.far) + pad
      const backLimit = tz - TRENCH_HALF_W - 0.1
      p.z = clamp(p.z, frontLimit, backLimit)
      return p
    }
    // defending, clear, or victory: stay inside the current trench between rear parados and front parapet.
    p.z = clamp(p.z, tz - TRENCH_HALF_W + pad, tz + TRENCH_HALF_W - pad)
    return p
  }

  update(p: Point): void {
    this.player.x = p.x
    this.player.z = p.z
  }

  steer(_from: Point, target: Point): Point {
    return target
  }

  rescue(p: Point, threats: readonly Point[]): { x: number; z: number; yaw: number } {
    const tz = this.waves.currentTrenchZ()
    let best = -Infinity
    let spot = { x: 0, z: tz }
    for (let x = -12; x <= 12; x += 4) {
      const candidate = { x, z: tz }
      const gap = threats.length ? Math.min(16, ...threats.map(t => distance(candidate, t))) : 16
      const score = gap - distance(candidate, p) * 0.12
      if (score > best) { best = score; spot = candidate }
    }
    return { ...spot, yaw: Math.atan2(spot.x - p.x, spot.z - p.z) }
  }
}

// Legacy initial entry list retained for compatibility; wave spawning is driven by Daybreak.waves.
export const ENTRY: readonly [number, number][] = Array.from({ length: 30 }, (_, i) => {
  const x = -13 + (i % 10) * 2.9
  const z = -16 - Math.floor(i / 10) * 6
  return [x, z] as [number, number]
})

export function reinforce(p: Point & { fx: number; fz: number }, others: readonly Point[], random: () => number) {
  for (let tries = 0; tries < 12; tries++) {
    const spot = { x: (random() * 2 - 1) * (TRENCH_HALF_LEN - 2), z: p.z - 16 - random() * 16 }
    if (spot.z < LIMIT.far + 2) continue
    if (others.some(o => distance(o, spot) < 1.4)) continue
    return spot
  }
  return null
}
