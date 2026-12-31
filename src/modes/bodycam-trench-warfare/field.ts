// No-man's-land and the enemy line: plain numbers, no three, so node tests them.
//
// Same frame as layout.ts: metres, Y up, the duckboards' top is y = 0, the
// enemy lies toward -X. Our fire trench runs along Z at x ≈ 0; the field
// starts a pace beyond our parapet and runs west, through our wire, across a
// shell-torn strip of mud to the enemy's wire and their trench at x ≈ -50.
//
//   x = -1.1    our parapet            x = -42 / -44.2   their wire, cut by our guns
//   x = -4.2 / -6.3   our wire          x = -49.05 .. -50.95   their trench
//
// The trench module's ground stops at `FIELD.seam`, where its ground is still
// level, and the field's ground takes over from there.
import { TRENCH, type Rect } from './layout.ts'

export const FIELD = {
  /** Where the trench module's ground hands over to the field (x). */
  seam: -2.2,
  /** Far edges of the field's ground (m). */
  west: -96,
  north: 44.14,
  south: -64.14,
  /** Where the wearer may walk out in the open (x .. and z ..). */
  walk: { x0: -48.9, x1: -1.35, z0: -40, z1: 22 },
  /** Shell-torn amplitude of the open ground (m), like the trench module's. */
  roll: 0.35,
} as const

/** The enemy fire trench: one long straight bay running off into the dark. */
export const ENEMY = {
  /** Walkway between the revetments (x0 west .. x1 east, toward us). */
  x0: -50.95,
  x1: -49.05,
  z0: FIELD.south + 0.14,
  z1: FIELD.north - 0.14,
  /** Their fire step along their east wall, facing us: high enough that a man
   * on it shows head and shoulders over their three courses of bags. */
  step: { x0: -49.5, x1: -49.05, height: 1.05 },
  /** Where a man going in drops over their parapet (x of the lip). */
  lip: -48.55,
  /** Land here, on their duckboards. */
  landX: -49.9,
} as const

/** The open trench at ground level, widened by the batter. */
export const ENEMY_MOUTH: Rect = { x0: ENEMY.x0 - TRENCH.batter, x1: ENEMY.x1 + TRENCH.batter, z0: ENEMY.z0, z1: ENEMY.z1 }

export interface WireBelt {
  x: number
  /** Gaps (z ranges) a man can pass through. */
  gaps: readonly (readonly [number, number])[]
  /** The belt runs between these z. */
  z0: number
  z1: number
  ours: boolean
}

/** Scaling ladders up our front wall, set from the fire steps for the push. */
export const LADDERS: readonly number[] = [-1.6, -5.6, -16.4, -20.8]

/** Our belts (trench module draws them) with lanes left open in front of the
 * ladders, and theirs, cut by our guns before the push. */
export const WIRE: readonly WireBelt[] = [
  { x: -4.2, z0: -28, z1: 5, ours: true, gaps: [[-2.9, -0.4], [-17.8, -15.2]] },
  { x: -6.3, z0: -28, z1: 5, ours: true, gaps: [[-6.9, -4.3], [-22.2, -19.6]] },
  { x: -42, z0: -40, z1: 22, ours: false, gaps: [[-13.6, -10.4], [-4.2, -1.6], [6.4, 9.2]] },
  { x: -44.2, z0: -40, z1: 22, ours: false, gaps: [[-12.2, -9.2], [-6.6, -3.8], [3.8, 6.8]] },
]

/** Half the depth of a wire belt (m): within this of its line, a man is in it. */
export const WIRE_DEPTH = 0.45

export const inGap = (belt: WireBelt, z: number, margin = 0) =>
  belt.gaps.some(([a, b]) => z > a + margin && z < b - margin)

/** The belt a man at (x, z) would be standing in, or null. */
export function wireAt(x: number, z: number): WireBelt | null {
  for (const belt of WIRE) {
    if (Math.abs(x - belt.x) < WIRE_DEPTH && z > belt.z0 && z < belt.z1 && !inGap(belt, z)) return belt
  }
  return null
}

export interface Crater { x: number; z: number; r: number; depth: number; water: boolean }

/** Small deterministic generator, so the field is the same every visit. */
export function seeded(seed: number) {
  let s = seed >>> 0
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296)
}

/** Shell holes, old and new: a few big ones and many small, none inside a trench. */
export const CRATERS: readonly Crater[] = (() => {
  const rand = seeded(1916)
  const out: Crater[] = [
    // Placed: cover on the way across, and two big old holes full of water.
    { x: -13.5, z: -2.6, r: 2.4, depth: 1.05, water: false },
    { x: -21, z: -6.8, r: 3.1, depth: 1.25, water: true },
    { x: -27.5, z: -1.2, r: 2.2, depth: 0.95, water: false },
    { x: -33.8, z: -9.4, r: 2.6, depth: 1.1, water: false },
    { x: -37.6, z: 2.6, r: 2.0, depth: 0.9, water: false },
    { x: -17, z: -15.6, r: 2.7, depth: 1.15, water: true },
    { x: -24.5, z: -19.8, r: 2.3, depth: 1.0, water: false },
    { x: -9.8, z: -11.4, r: 1.7, depth: 0.7, water: false },
  ]
  for (let i = 0; i < 60; i++) {
    const x = -8.5 - rand() * 38, z = -38 + rand() * 58
    const r = 0.7 + rand() * rand() * 2.4
    if (out.some(c => Math.hypot(c.x - x, c.z - z) < (c.r + r) * 0.8)) continue
    out.push({ x, z, r, depth: r * (0.32 + rand() * 0.14), water: r > 1.6 && rand() < 0.4 })
  }
  return out
})()

/** The same rolling shape as the trench module's open ground. */
export function undulation(x: number, z: number): number {
  const sx = x * 0.35, sz = z * 0.3
  return Math.sin(sx * 1.7 + Math.sin(sz * 0.9) * 1.3) * 0.5 + Math.sin(sz * 2.3 + sx * 0.6) * 0.3 + Math.sin((sx + sz) * 4.1) * 0.12
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const smoothstep = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t) }

/** 0 at a trench lip (level ground for the walls to meet), 1 out in the open. */
export function torn(x: number): number {
  const ours = clamp01((FIELD.seam - x) / 6) // the trench module's own ramp
  const theirs = x > ENEMY_MOUTH.x1 ? smoothstep(0.6, 6, x - ENEMY_MOUTH.x1) : smoothstep(0.6, 6, ENEMY_MOUTH.x0 - x)
  return Math.min(ours, theirs)
}

/** One shell hole's dip, with its thrown-up lip (m, negative is down). */
export function craterShape(c: Crater, x: number, z: number): number {
  const s = Math.hypot(x - c.x, z - c.z) / c.r
  if (s > 1.9) return 0
  const bowl = s < 1 ? -c.depth * (1 - s * s) ** 1.4 : 0
  const lip = c.depth * 0.32 * Math.exp(-(((s - 1.02) / 0.3) ** 2))
  return bowl + lip
}

/** Height of the open ground at (x, z), metres above the duckboards. */
export function fieldHeight(x: number, z: number): number {
  const k = torn(x)
  let h = TRENCH.ground + k * FIELD.roll * undulation(x, z)
  if (k > 0) for (const c of CRATERS) h += k * craterShape(c, x, z)
  return h
}

/** How far down in a hole a man at (x, z) is: 0 on open ground, 1 well down. */
export function craterCover(x: number, z: number): number {
  return clamp01((TRENCH.ground - fieldHeight(x, z) - 0.15) / 0.6)
}

export const inEnemyTrench = (x: number, z: number) => x >= ENEMY.x0 && x <= ENEMY.x1 && z >= ENEMY.z0 && z <= ENEMY.z1

/** Walk in the open: inside the field's edges, never through uncut wire.
 * A man already caught in the wire can only back out or work along it. */
export function fieldMove(x: number, _z: number, toX: number, toZ: number) {
  const W = FIELD.walk
  const nz = Math.min(W.z1, Math.max(W.z0, toZ))
  let nx = Math.min(W.x1, Math.max(W.x0, toX))
  let snag: WireBelt | null = null
  for (const belt of WIRE) {
    if (nz < belt.z0 || nz > belt.z1) continue
    const before = x - belt.x, after = nx - belt.x
    const crossing = Math.abs(after) < WIRE_DEPTH || Math.sign(before) !== Math.sign(after)
    if (!crossing || inGap(belt, nz)) continue
    // Stopped at the wire's near edge: the barbs hold the puttees.
    snag = belt
    nx = belt.x + Math.sign(before || 1) * WIRE_DEPTH
  }
  const blockedX = Math.abs(nx - toX) > 1e-9, blockedZ = Math.abs(nz - toZ) > 1e-9
  return { x: nx, z: nz, y: fieldHeight(nx, nz), blockedX, blockedZ, snag }
}

/** Inside their trench: along the duckboards, off the walls. */
export function enemyMove(toX: number, toZ: number, radius: number = TRENCH.radius) {
  const x = Math.min(ENEMY.x1 - radius, Math.max(ENEMY.x0 + radius, toX))
  const z = Math.min(ENEMY.z1 - radius, Math.max(ENEMY.z0 + radius, toZ))
  return { x, z, blockedX: x !== toX, blockedZ: z !== toZ }
}

/** Rectangles of field ground (outside both trenches' mouths and the trench
 * module's own ground), for meshing. West of us, either side of their trench. */
export function fieldCells(): Rect[] {
  return [
    { x0: ENEMY_MOUTH.x1, x1: FIELD.seam, z0: FIELD.south, z1: FIELD.north },
    { x0: FIELD.west, x1: ENEMY_MOUTH.x0, z0: FIELD.south, z1: FIELD.north },
  ]
}
