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

/** The hands and shoes share a mesh. Keep the shoe indices with their
 * vertex buffer when the fingers come close enough to see individually. */
export function closeOutfit<G extends { attributes: Record<string, Positions> }>(
  outfit: { mesh: { geometry: G }; samples: number[] }, detailed: G,
) {
  const original = outfit.mesh.geometry, originalSamples = outfit.samples
  const detailedSamples = soleSamples(detailed.attributes.position)
  let near = false
  return (distance: number) => {
    // A half metre of slack avoids toggling when a shambler rocks in place.
    const next = distance < (near ? 3 : 2.5)
    if (next === near) return
    near = next
    outfit.mesh.geometry = near ? detailed : original
    outfit.samples = near ? detailedSamples : originalSamples
  }
}

/** In a shamble one shoe always carries the weight. As the sprint fades
 * in, allow both shoes off the floor, still lifting any buried toes. */
export function soleLift(gap: number, sprintWeight: number) {
  if (!Number.isFinite(gap)) return 0
  return Math.min(0.08, Math.max(-0.08 + 0.068 * sprintWeight, -gap))
}
