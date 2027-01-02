import { Builder, HALL, decayNoise } from './asylum.ts'

// Hall-local metres. The 240 mm timber hangs flush with the ceiling.
// The optical axis crosses chest height a little inside the entrance.
export const MOUNT = { x: -0.84, y: HALL.height - 0.24, z: -2.35 } as const
const yaw = 0.218
const dip = 0.397
const pin = -0.127

/** The finish tile spans 160 mm. The front bars share UVs in metres, so
 * wear can bite into the two edges of the lip and run across the joints. */
export function enamel(side: number) {
  const pixels = decayNoise(side)
  for (let i = 0; i < side * side; i++) {
    const u = Math.abs((i % side + 0.5) / side - 0.5) * 0.16
    const v = Math.abs((Math.floor(i / side) + 0.5) / side - 0.5) * 0.16
    const edge = Math.max(u - 0.054, v - 0.07)
    const wear = Math.max(0, 1 - Math.min(Math.abs(edge), Math.abs(edge + 0.013)) / 0.005)
    const j = i * 4
    const dirt = pixels[j], pits = pixels[j + 1], flecks = pixels[j + 2]
    const chip = pits + 0.34 * flecks + 58 * wear > 273
    const paint = 169 + 0.31 * dirt - 0.08 * pits
    pixels[j] = chip ? 85 : paint
    pixels[j + 1] = chip ? 56 : paint - 9
    pixels[j + 2] = chip ? 39 : paint - 32
  }
  return pixels
}

function bracket(b: Builder) {
  b.box('iron', [0, -0.006, 0], [0.09, 0.012, 0.072], 0.002, 0.38)
  for (const x of [-0.033, 0.033]) for (const z of [-0.024, 0.024]) {
    b.box('iron', [x, -0.014, z], [0.009, 0.005, 0.009], 0.001, 0.09)
  }
  b.tube('iron', [0, -0.011, 0], [0, -0.03, 0], 0.023, 0.012, 12, 0.5)
  b.tube('iron', [0, -0.029, 0], [0, pin, 0], 0.012, 0.012, 12, 0.72)
  b.box('iron', [0, pin, 0], [0.028, 0.03, 0.029], 0.005, 0.42)
  b.box('iron', [0, pin, 0], [0.056, 0.014, 0.014], 0.003, 0.12)
}

// Local +X points out through the lens. Keep the bezel open all the way
// down to a black mask, so even a grazing view sees real depth.
function housing(b: Builder) {
  for (const s of [-1, 1]) {
    b.box('iron', [0, 0.083, s * 0.019], [0.03, 0.044, 0.009], 0.003, 0.55)
  }
  b.box('iron', [-0.008, 0, 0], [0.15, 0.134, 0.102], 0.005, 0.69)
  // Rear gasket and removable cover. Louver slots on the underside.
  b.box('iron', [-0.083, 0, 0], [0.006, 0.131, 0.1], 0.002, 0.06)
  b.box('iron', [-0.091, 0, 0], [0.013, 0.135, 0.102], 0.003, 0.5)
  for (let i = 0; i < 6; i++) {
    b.box('iron', [-0.063 + i * 0.01, -0.067, 0], [0.005, 0.002, 0.059], 0.0008, 0.04)
  }
  for (const s of [-1, 1]) {
    b.box('iron', [0.079, 0.0635 * s, 0], [0.032, 0.013, 0.108], 0.002)
    b.box('iron', [0.079, 0, 0.0475 * s], [0.032, 0.114, 0.013], 0.002)
    for (const t of [-1, 1]) {
      b.box('iron', [0.095, 0.0635 * s, 0.046 * t], [0.002, 0.005, 0.005], 0.0007, 0.14)
    }
  }
  b.box('iron', [0.068, 0, 0], [0.005, 0.116, 0.084], 0.001, 0.009)
  // Barrel, retaining ring and inner baffle. The front element sits
  // behind both the blackened ring and the chipped frame.
  b.tube('iron', [0.07, 0, 0], [0.084, 0, 0], 0.036, 0.032, 24, 0.037)
  b.tube('iron', [0.084, 0, 0], [0.085, 0, 0], 0.032, 0.026, 24, 0.13)
  b.tube('iron', [0.085, 0, 0], [0.074, 0, 0], 0.026, 0.023, 24, 0.016)
  b.box('glass', [0.073, 0, 0], [0.006, 0.051, 0.051], 0.001)
}

/** Batch once in hall space. Turn the assembly about the vertical stem,
 * then tilt the case about the cross pin between the mounting ears. */
export function watchSheets() {
  const b = new Builder(() => 0.5)
  b.place([MOUNT.x, MOUNT.y, MOUNT.z], yaw, () => {
    bracket(b)
    b.place([0, pin, 0], -Math.PI / 2, () => {
      b.place([0, -0.092, 0], 0, () => housing(b))
    }, -dip)
  })
  return { housing: b.sheets.get('iron')!, lens: b.sheets.get('glass')! }
}
