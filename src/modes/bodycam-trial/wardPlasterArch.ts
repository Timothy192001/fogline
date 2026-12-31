import { HALL, generator } from './asylum.ts'

// A flattened crown leaves the square corners of the 2.12 m lintel exposed.
// The shoulders finish on the top rail, which swallows the two open ends.
const HALF_SPAN = 1.23
const SPRING = 2.47
const RISE = 0.805
const LEG_STEPS = 44
const CURVE_STEPS = 84

// From the sooty inner reveal across the rolled lip to the feathered outer
// edge. Outset, depth (metres), linear tint relative to the wall, chip weight.
const SECTION = [
  [0,     -0.002, 0.12, 0],
  [0.002,  0.025, 0.18, 0],
  [0.008,  0.032, 0.25, 0.1],
  [0.024,  0.032, 0.28, 0.2],
  [0.029,  0.038, 0.78, 0.6],
  [0.037,  0.049, 2.35, 1],
  [0.049,  0.052, 2.55, 1],
  [0.068,  0.051, 2.12, 0.55],
  [0.101,  0.044, 1.81, 0.35],
  [0.116,  0.036, 1.55, 0.75],
  [0.124,  0.018, 0.89, 0.65],
  [0.136,  0.008, 0.57, 0.18],
  [0.14,  -0.002, 0.42, 0],
] as const

// Signed station measured from the keystone. Mirror the inner curve and
// offset along its unit normal so the moulding stays the same width on bends.
function station(i: number) {
  const side = Math.sign(i)
  const t = 1 - Math.abs(i) / CURVE_STEPS
  if (t <= 0) {
    const down = (Math.abs(i) - CURVE_STEPS) / LEG_STEPS
    return { x: side * HALF_SPAN, y: SPRING - down * (SPRING - HALL.dado), nx: side, ny: 0 }
  }
  const u = 1 - t
  const x = HALF_SPAN * (1 - t * t)
  const y = SPRING + RISE * (1 - u * u * (1 - 0.27 * t))
  const dx = -2 * HALF_SPAN * t
  const dy = RISE * u * (2.27 - 0.81 * t)
  const length = Math.hypot(dx, dy)
  return { x: side * x, y, nx: side * dy / length, ny: -dx / length }
}

export function buildWardPlasterArch() {
  const position: number[] = [], uv: number[] = [], color: number[] = [], index: number[] = []
  const random = generator(0xc41a)
  const end = LEG_STEPS + CURVE_STEPS
  let inner = 0, outer = 0
  for (let i = -end; i <= end; i++) {
    const { x, y, nx, ny } = station(i)
    // Independent knocks on the two arrises. A deep break tails off into
    // smaller flakes. Recess the exposed aggregate without moving the outline.
    const chance = y > 2.8 ? 0.11 : 0.05
    inner = random() < chance ? 0.6 + random() * 0.4 : inner * 0.48
    outer = random() < chance ? 0.6 + random() * 0.4 : outer * 0.57
    const dirt = 0.94 + 0.12 * random() - 0.28 * Math.max(0, 1 - (y - HALL.dado) / 0.25)
    for (const [out, depth, tint, wear] of SECTION) {
      const chip = wear * (out < 0.08 ? inner : outer) * (0.55 + 0.45 * random())
      const z = depth - chip * 0.019
      position.push(x + nx * out, y + ny * out, HALL.far + z)
      // Unroll the steep returns too, so the normal map doesn't smear.
      const across = out + (out < 0.068 ? depth - 0.052 : 0.052 - depth)
      uv.push(x + nx * across, y + ny * across)
      const light = dirt * tint * (1 - 0.72 * chip)
      color.push(light, light * (1.04 - 0.18 * chip), light * (1.23 - 0.47 * chip))
    }
    if (i === -end) continue
    const start = position.length / 3 - SECTION.length
    for (let b = start; b < start + SECTION.length - 1; b++) {
      const a = b - SECTION.length
      index.push(a, b, a + 1, a + 1, b, b + 1)
    }
  }
  return { position, uv, color, index }
}
