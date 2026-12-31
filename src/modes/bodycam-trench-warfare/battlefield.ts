// One height function for the ground mesh, boots, cover tests and falls.
// X increases towards our line. A pair of firing bays shares the same field.
import { MOUTH, STEPS, TRENCH, floorAt } from './layout.ts'

export const ENEMY_LINE = -24
export const LIP = -1.36
export const CREST = 2.45
export const POSTS = [-0.35, -5.8, -14, -20.6]
export const LANES = [
  { z: 1.8, far: -16, near: -9, offset: -1 },
  { z: -3.7, far: -18, near: -10.8, offset: 1.3 },
  { z: -7, far: -15.5, near: -8.7, offset: -1.6 },
  { z: -13, far: -17, near: -10, offset: -1.3 },
  { z: -17.3, far: -15, near: -8.6, offset: 1.2 },
  { z: -22.3, far: -17.7, near: -11, offset: 1.6 },
]
export const CRATERS = LANES.flatMap(({ z, far, near, offset }) => [
  { x: far, z: z + offset, radius: 2.25 },
  { x: near, z, radius: 1.95 },
])
export const smooth = (t: number) => t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t)

export function fieldHeight(x: number, z: number): number {
  if (x > MOUTH[0].x0) return floorAt(x, z)
  const rough = Math.sin(x * 1.7 + z * 0.4) * 0.07 + Math.sin(z * 1.9 - x) * 0.05 + Math.sin(4 * x + 2 * z) * 0.025
  let h = TRENCH.ground + rough * smooth((-x - 1.1) / 2)
  // Cut a continuous firing trench with a spoil heap on its forward lip.
  const d = Math.abs(x - ENEMY_LINE)
  if (d < 2.5) {
    h -= 0.96 * (1 - smooth((d - 0.63) / 0.75))
    h += 0.17 * (1 - smooth(Math.abs(d - 1.52) / 0.85))
  }
  for (const c of CRATERS) {
    if (Math.abs(x - c.x) > 3.2 || Math.abs(z - c.z) > 3.2) continue
    const r = Math.hypot(x - c.x, z - c.z) / c.radius
    h += 0.23 * (1 - smooth(Math.abs(r - 0.91) / 0.43)) - 1.03 * (1 - smooth(r / 0.92))
  }
  return h
}

export function wireGap(z: number) {
  return LANES.some(l => Math.abs(l.z - z) < 0.74) || POSTS.some(post => Math.abs(post - z) < 0.72)
}

export function atStep(x: number, z: number, yaw: number) {
  return x < 0.31 && Math.sin(yaw) > 0.68 && STEPS.some(s => z > s.z0 + 0.24 && z < s.z1 - 0.24)
}

export interface Point { x: number; y: number; z: number }

// Test the thin sandbag crest exactly, then walk the ray at the spacing of
// the terrain grid. Use this only at acquisition and trigger time.
export function clearLine(a: Point, b: Point): boolean {
  const dx = b.x - a.x, dz = b.z - a.z, dy = b.y - a.y
  if ((a.x > LIP) !== (b.x > LIP)) {
    const t = (LIP - a.x) / dx
    if (a.y + t * dy < CREST) return false
  }
  const n = Math.ceil(Math.hypot(dx, dz) / 0.24)
  for (let i = 1; i < n; i++) {
    const t = i / n, x = a.x + dx * t
    if (x < MOUTH[0].x0 && a.y + dy * t <= fieldHeight(x, a.z + dz * t)) return false
  }
  return true
}
