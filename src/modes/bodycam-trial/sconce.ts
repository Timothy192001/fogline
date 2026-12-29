// Linear RGB radiance baked into one unlit mesh. The bright centre feeds
// the trial's existing bloom, while the bindings stay dark against the wall.
type Ring = [y: number, radius: number, red: number, green: number, blue: number]

export function sconceGeometry() {
  const position: number[] = [], color: number[] = [], index: number[] = []

  function revolve(profile: Ring[], segments: number, pleated = false) {
    for (const [row, [y, radius, r, g, b]] of profile.entries()) {
      const start = position.length / 3
      for (let i = 0; i < segments; i++) {
        const angle = i * 2 * Math.PI / segments
        // Folded cloth with six heavier seams. Keep the original outer radius.
        const fold = pleated && i % 2 === 1
        const scale = fold ? 0.71 : pleated && i % 8 === 0 ? 0.46 : 1
        const distance = fold ? radius - 0.003 : radius
        position.push(distance * Math.sin(angle), y, distance * Math.cos(angle))
        color.push(r * scale, g * scale, b * scale)
        if (!row) continue
        const a = start + i, next = start + (i + 1) % segments
        index.push(a - segments, next - segments, a, a, next - segments, next)
      }
    }
  }

  revolve([
    [-0.100, 0.130, 0.10, 0.041, 0.012],
    [-0.094, 0.129, 0.16, 0.061, 0.018],
    [-0.092, 0.128, 0.54, 0.215, 0.060],
    [-0.055, 0.120, 1.12, 0.505, 0.145],
    [ 0.000, 0.108, 2.80, 1.380, 0.460],
    [ 0.050, 0.096, 1.58, 0.735, 0.230],
    [ 0.092, 0.087, 0.61, 0.245, 0.072],
    [ 0.094, 0.086, 0.16, 0.061, 0.018],
    [ 0.100, 0.085, 0.10, 0.041, 0.012],
  ], 48, true)

  // The socket overlaps the iron stem, which ends 7 cm below the light.
  const bulbSegments = 16
  revolve([
    [-0.074, 0.022, 0.06, 0.03, 0.01],
    [-0.056, 0.022, 0.25, 0.10, 0.03],
    [-0.054, 0.019, 1.30, 0.52, 0.12],
    [-0.036, 0.022, 3.20, 1.61, 0.46],
    [-0.016, 0.035, 5.00, 3.12, 1.29],
    [ 0.000, 0.038, 5.00, 3.12, 1.29],
    [ 0.020, 0.033, 4.20, 2.43, 0.91],
    [ 0.034, 0.020, 3.20, 1.61, 0.46],
  ], bulbSegments)
  const tip = position.length / 3
  position.push(0, 0.04, 0)
  color.push(3.2, 1.61, 0.46)
  const last = tip - bulbSegments
  for (let i = 0; i < bulbSegments; i++) index.push(last + i, last + (i + 1) % bulbSegments, tip)
  return { position, color, index }
}
