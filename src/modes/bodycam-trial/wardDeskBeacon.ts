import { Builder, generator, type Vec } from './asylum.ts'

// Hall coordinates in metres. The high writing surface just clears the
// overturned bed's upper rail, even looking in from the back of the aisle.
export const DESK = { x: -0.32, z: -13, width: 1.5, depth: 0.68, height: 0.91 } as const
export const LAMP = { x: -0.51, z: -12.96, foot: 0.107, shade: 0.205 } as const

const { x, z, width, depth, height } = DESK
const thick = 0.046

/** Two recessed fields on the public side, with a projecting plinth and
 * stepped moulding under the overhang. Use the hall's grain along each rail. */
export function deskJoinery() {
  const b = new Builder(generator(1904))
  const w = width - 0.12, d = depth - 0.12, h = height - thick
  const front = z + d / 2
  b.box('wood', [x, h / 2, z], [w, h, d], 0.009, 0.56)
  b.box('wood', [x, 0.067, z], [w + 0.05, 0.134, d + 0.05], 0.012, 0.77)
  b.box('wood', [x, 0.14, z], [w + 0.068, 0.038, d + 0.068], 0.009)
  b.box('wood', [x, h - 0.02, z], [w + 0.076, 0.04, d + 0.076], 0.01, 1.3)
  for (const y of [0.196, h - 0.084]) {
    b.box('wood', [x, y, front + 0.012], [w, 0.08, 0.034], 0.007)
  }
  const mid = (0.236 + h - 0.124) / 2, span = h - 0.36
  for (const offset of [-1, 0, 1]) {
    b.box('wood', [x + offset * (w / 2 - 0.045), mid, front + 0.012], [0.09, span, 0.034], 0.006)
  }
  for (const side of [-1, 1]) {
    const cx = x + side * (w - 0.09) / 4
    b.box('wood', [cx, mid, front + 0.005], [w / 2 - 0.19, span - 0.056, 0.032], 0.014, 0.94)
    for (const edge of [-1, 1]) {
      b.box('wood', [cx, mid + edge * (span / 2 - 0.009), front + 0.014],
        [w / 2 - 0.135, 0.018, 0.018], 0.006, 1.35)
    }
  }
  return b.sheets.get('wood')!
}

type Bake = { position: number[]; color: number[]; index: number[] }

function desktop({ position, color, index }: Bake) {
  // Sweep the actual top and its bullnose together. At grazing angles the
  // curved lip keeps a sliver of reflected light even on a low-res phone.
  const half = depth / 2
  const section = [[-half, -thick, 0], [-half, -0.012, 0.1]]
  for (let i = 0; i <= 16; i++) section.push([(i / 8 - 1) * (half - 0.018), 0, 1])
  section.push([half - 0.005, -0.005, 1.38], [half, -0.02, 0.76],
    [half, -0.034, 0.12], [half - 0.01, -thick, 0])
  const stride = section.length
  const columns = 40
  for (let i = 0; i <= columns; i++) {
    const px = x + width * (i / columns - 0.5)
    for (const [j, [dz, dy, facing]] of section.entries()) {
      const pz = z + dz
      const r = Math.hypot(px - LAMP.x, pz - LAMP.z)
      const contact = Math.min(1, Math.max(0, (r - LAMP.foot) / 0.046))
      const grain = 1 + 0.06 * Math.sin(116 * dz + 1.8 * Math.sin(7 * px))
      const amber = 0.005 + 0.51 * facing * grain * contact * Math.exp(-((r / 0.38) ** 2))
      const a = position.length / 3
      position.push(px, height + dy, pz)
      color.push(amber, amber * 0.48, amber * 0.145)
      if (i) {
        const next = j + 1 === stride ? a - j : a + 1
        index.push(a - stride, next - stride, a, a, next - stride, next)
      }
      if (j >= 2 && (i === 0 || i === columns)) {
        if (i === 0) index.push(a - j, a, a - 1)
        else index.push(a - j, a - 1, a)
      }
    }
  }
}

type Ring = [rise: number, radius: number, brightness: number]

/** Radiance in linear RGB. Only the fabric should drive the camera bloom. */
export function deskBeacon() {
  const bake: Bake = { position: [], color: [], index: [] }
  desktop(bake)
  const { position, color, index } = bake
  function turn(profile: Ring[], tint: Vec, sides: number, cloth = false) {
    for (const [row, [rise, radius, brightness]] of profile.entries()) {
      const start = position.length / 3
      for (let i = 0; i < sides; i++) {
        const angle = 2 * Math.PI * i / sides
        const fold = cloth && i % 2 === 1
        const r = fold ? radius - 0.005 : radius
        const scale = cloth ? (i % 8 === 0 ? 0.52 : fold ? 0.77 : 1)
          : 0.6 + 0.4 * Math.cos(3 * angle - 0.5)
        const value = brightness * scale
        position.push(LAMP.x + r * Math.sin(angle), height + rise, LAMP.z + r * Math.cos(angle))
        color.push(value * tint[0], value * tint[1], value * tint[2])
        if (row) {
          const a = start + i, b = start + (i + 1) % sides
          index.push(a - sides, b - sides, a, a, b - sides, b)
        }
      }
    }
  }

  // Tarnished brass foot, baluster and socket. Small polished beads catch
  // the downlight while the upright reads dark against the linen.
  const brass: Vec = [1, 0.61, 0.24]
  turn([
    [0, LAMP.foot, 0.018], [0.014, LAMP.foot, 0.05], [0.02, 0.101, 0.34],
    [0.025, 0.084, 0.09], [0.034, 0.081, 0.23], [0.048, 0.04, 0.13],
    [0.062, 0.029, 0.04], [0.072, 0.032, 0.3], [0.081, 0.021, 0.05],
    [0.16, 0.046, 0.072], [0.186, 0.043, 0.15], [0.22, 0.023, 0.27],
    [0.23, 0.026, 0.07], [0.237, 0.026, 0.34], [0.24, 0.014, 0.09],
    [0.314, 0.014, 0.12], [0.333, 0.034, 0.38], [0.37, 0.034, 0.07],
  ], brass, 20)
  // Rolled bindings, shallow pleats and six sewn ribs.
  turn([
    [0.35, LAMP.shade, 0.13], [0.362, LAMP.shade, 0.25],
    [0.365, 0.202, 0.94], [0.41, 0.185, 2.16], [0.463, 0.169, 3.35],
    [0.523, 0.153, 2.26], [0.567, 0.144, 1.04],
    [0.57, 0.145, 0.32], [0.58, 0.145, 0.15],
  ], [1, 0.76, 0.39], 48, true)
  turn([[0.565, 0.009, 0.13], [0.585, 0.009, 0.04],
    [0.595, 0.016, 0.22], [0.61, 0.004, 0.08]], brass, 12)
  return bake
}
