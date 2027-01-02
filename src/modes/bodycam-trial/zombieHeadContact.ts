interface Attribute {
  count: number
  getComponent(index: number, channel: number): number
}

// Fibonacci sphere in the bind pose, shared by all three rigs.
const directions = Array.from({ length: 80 }, (_, n) => {
  const y = (n + 0.5) / 40 - 1, radius = Math.sqrt(1 - y * y)
  return { x: radius * Math.cos(n * 2.39996), y, z: radius * Math.sin(n * 2.39996) }
})

/** Keep the outermost skull points in a spread of directions. A cheek,
 * the back of the head or the brow can each be the first to touch. */
export function headSamples(attributes: Record<string, Attribute>, head: number): number[] {
  const { position, skinIndex, skinWeight } = attributes
  if (head < 0 || !skinIndex || !skinWeight) return []
  const far = new Float64Array(directions.length).fill(-Infinity)
  const samples: number[] = []
  for (let i = 0; i < position.count; i++) {
    for (let k = 0; k < 4; k++) {
      if (skinIndex.getComponent(i, k) !== head || skinWeight.getComponent(i, k) <= 0.45) continue
      const x = position.getComponent(i, 0), y = position.getComponent(i, 1), z = position.getComponent(i, 2)
      for (let n = 0; n < directions.length; n++) {
        const d = directions[n], dot = x * d.x + y * d.y + z * d.z
        if (dot > far[n]) { far[n] = dot; samples[n] = i }
      }
      break
    }
  }
  return [...new Set(samples)]
}

/** Turn about the base of the neck. In the vertical plane along the
 * skull the new height is reach * sin(angle) + rise * cos(angle).
 * Allow 2 mm for skin between samples, and bound the bend on hard hits. */
export function neckLift(height: number, reach: number, rise: number) {
  const target = 0.002 - height
  if (rise >= target || reach <= 0 || height < 0.002) return 0
  return Math.min(0.55, Math.asin(target / Math.hypot(reach, rise)) - Math.atan2(rise, reach))
}
