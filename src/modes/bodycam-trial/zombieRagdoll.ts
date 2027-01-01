// Same 18 world-space points as engine/ragdoll.ts. Keep the engine's
// bone mapping, braces and ground solver. Velocities live in p - old.
const LEFT = { hip: 10, knee: 11, ankle: 12, toe: 13 }
const RIGHT = { hip: 14, knee: 15, ankle: 16, toe: 17 }
const LEGS = [LEFT, RIGHT]
const CORE = new Set([0, 1, 2, 3, 4, 7, LEFT.hip, RIGHT.hip]) // spine, head, shoulders and hips
const STEP = 1 / 60
interface Vector { x: number; y: number; z: number }

/** Add the killing impulse to the posed body. Knees escape forward as the
 * pelvis drops, feet stay planted, and the bullet turns the near side first. */
export function buckle(p: Float32Array, old: Float32Array, heading: number, speed: number,
  at: Vector, way: Vector, head: boolean) {
  const fx = Math.sin(heading), fz = Math.cos(heading)
  const fold = head ? 1 : 0.78
  for (let i = 0; i < p.length / 3; i++) {
    const j = i * 3
    const dist2 = (p[j] - at.x) ** 2 + (p[j + 1] - at.y) ** 2 + (p[j + 2] - at.z) ** 2
    const knee = i === LEFT.knee || i === RIGHT.knee
    const foot = i === LEFT.ankle || i === LEFT.toe || i === RIGHT.ankle || i === RIGHT.toe
    const push = (head ? 1.45 : 2.4) * Math.exp(-dist2 / (0.35 ** 2))
    const forward = speed * (foot ? 0.15 : 0.7) + (knee ? 1.1 * fold : 0)
    const drop = fold * (CORE.has(i) ? 1.1 : knee ? 0.6 : 0)
    old[j] -= (forward * fx + push * way.x) * STEP
    old[j + 1] -= (0.5 * push * way.y - drop) * STEP
    old[j + 2] -= (forward * fz + push * way.z) * STEP
  }
}

/** Keep a knee from folding backwards as the torso turns. The hinge normal
 * follows the pelvis, even on the floor. Apply a small correction to both
 * Verlet samples so the constraint itself cannot kick the leg into the air. */
export function guideKnees(p: Float32Array, old: Float32Array) {
  const l = LEFT.hip * 3, r = RIGHT.hip * 3
  const sx = p[l] - p[r], sy = p[l + 1] - p[r + 1], sz = p[l + 2] - p[r + 2]
  for (const { hip, knee, ankle } of LEGS) {
    const h = hip * 3, k = knee * 3, a = ankle * 3
    const x = p[a] - p[h], y = p[a + 1] - p[h + 1], z = p[a + 2] - p[h + 2]
    const fx = y * sz - z * sy, fy = z * sx - x * sz, fz = x * sy - y * sx
    const length = Math.hypot(fx, fy, fz)
    if (length <= 0.35 * Math.hypot(x, y, z) * Math.hypot(sx, sy, sz)) continue
    const ahead = ((p[k] - p[h]) * fx + (p[k + 1] - p[h + 1]) * fy + (p[k + 2] - p[h + 2]) * fz) / length
    if (ahead >= -0.005) continue
    const correction = Math.min(0.015, -ahead * 0.5) / length
    for (const sample of [p, old]) {
      sample[k] += fx * correction
      sample[k + 1] += fy * correction
      sample[k + 2] += fz * correction
    }
  }
}
