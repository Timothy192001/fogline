// Ragdoll point indices, as in hallSolids. Support the broad parts of a
// resting body. A loose hand or the tip of a boot shouldn't prop up a chest.
const spans = [
  [0, 1, 0.24, 0.13], // pelvis to chest
  [1, 3, 0.16, 0.10], // neck and head
  [10, 11, 0.13, 0.08], [14, 15, 0.13, 0.08], // thighs
] as const

/** Height of the clothed body above the tiles at a solver point. Round the
 * edges into the floor so a sliding limb doesn't hit a vertical step. */
export function bodyHeight(p: Float32Array, x: number, z: number, floor: number, age = Infinity): number {
  let height = 0
  for (const [from, to, width, depth] of spans) {
    const a = 3 * from, b = 3 * to
    const dx = p[b] - p[a], dz = p[b + 2] - p[a + 2]
    const u = x - p[a], v = z - p[a + 2]
    const t = Math.max(0, Math.min(1, (u * dx + v * dz) / (dx * dx + dz * dz || 1)))
    const r2 = ((u - t * dx) ** 2 + (v - t * dz) ** 2) / (width * width)
    if (r2 >= 1) continue
    const top = p[a + 1] + t * (p[b + 1] - p[a + 1]) - floor + depth
    // A body caught upright against a radiator isn't a platform.
    height = Math.max(height, Math.min(0.46, top) * (1 - r2 * r2))
  }
  // A planted foot can start inside a body. Limit the initial rise to
  // 1.2 m/s so resolving that overlap cannot launch the new ragdoll.
  return Math.min(height, 1.2 * age)
}

/** Keep a lower body while a point of the upper one rests within a
 * joint radius of its surface. A body that slid clear can be recycled. */
export function bearsWeight(lower: Float32Array, upper: Float32Array, floor: number): boolean {
  for (let j = 0; j < upper.length; j += 3) {
    const height = bodyHeight(lower, upper[j], upper[j + 2], floor)
    if (height > 0 && upper[j + 1] - floor <= height + 0.13) return true
  }
  return false
}
