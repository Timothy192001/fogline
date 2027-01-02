interface Positions {
  count: number
  getX(i: number): number
  getY(i: number): number
  getZ(i: number): number
}

/** The trial rigs stand on Y=0 in bind pose. Keep the bottom vertex in
 * each 4 cm patch so the contact can roll from heel to toe. Sample only
 * these indices after skinning, never scan a whole mesh during play. */
export function soleSamples(p: Positions): number[] {
  const sole = new Map<string, number>()
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i)
    if (Math.abs(y) > 0.035) continue
    const key = Math.floor(p.getX(i) / 0.04) + ',' + Math.floor(p.getZ(i) / 0.04)
    const previous = sole.get(key)
    if (previous === undefined || y < p.getY(previous)) sole.set(key, i)
  }
  return [...sole.values()]
}

/** In a shamble one shoe always carries the weight. As the sprint fades
 * in, allow both shoes off the floor, still lifting any buried toes. */
export function soleLift(gap: number, sprintWeight: number) {
  if (!Number.isFinite(gap)) return 0
  return Math.min(0.08, Math.max(-0.08 + 0.068 * sprintWeight, -gap))
}

/** Fallen boots can land on either edge or the heel. Include the uppers
 * as well as the tread. The trial rigs face +Z, with the left boot at +X. */
export function bootSamples(p: Positions) {
  const l: number[] = [], r: number[] = []
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > 0.145) continue
    const boot = p.getX(i) > 0 ? l : r
    boot.push(i)
  }
  // Sample from the faces of a cube around each boot. Only the outermost
  // vertices in those directions need skinning during the fall.
  function hull(indices: number[]) {
    const samples = new Set<number>()
    if (!indices.length) return []
    for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) for (let z = -2; z <= 2; z++) {
      if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) !== 2) continue
      let best = -Infinity, tip = indices[0]
      for (const i of indices) {
        const d = x * p.getX(i) + y * p.getY(i) + z * p.getZ(i)
        if (d > best) { best = d; tip = i }
      }
      samples.add(tip)
    }
    return [...samples]
  }
  // The toes flex independently, so include the edges on both sides of
  // the ball of the foot even when they lie inside the whole shoe's hull.
  function shoe(indices: number[]) {
    return [...hull(indices.filter(i => p.getZ(i) < 0.09)), ...hull(indices.filter(i => p.getZ(i) >= 0.09))]
  }
  return { l: shoe(l), r: shoe(r) }
}

/** Small upward swing about the knee. Each point rises by its horizontal
 * reach times the angle. Fade out for an upright shin with no leverage. */
export function bootSwing(depth: number, reach: number, span: number) {
  if (depth <= 0 || reach <= 0) return 0
  const leverage = Math.min(1, span / 0.18, reach / 0.1)
  return Math.min(0.18, depth / reach) * leverage
}
