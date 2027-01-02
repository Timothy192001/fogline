import { HALL, generator } from './asylum.ts'

// Metres relative to the leak. Keep the damage independent of the optional
// water simulation, including when the player skips it in the query string.
export const SEAM = { x: -0.9, z: -5.1 } as const

function smooth(lo: number, hi: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - lo) / (hi - lo)))
  return t * t * (3 - 2 * t)
}

// A broken diagonal joint. Both banks and the lifted leaves follow the same
// fracture, including the small dogleg right at the source.
const fault = [
  [-1, 0.24], [-0.73, 0.14], [-0.48, 0.13], [-0.41, 0.065], [-0.27, 0.08],
  [-0.13, 0.012], [-0.065, 0.024], [0, 0], [0.12, -0.018], [0.19, -0.068],
  [0.32, -0.053], [0.47, -0.14], [0.62, -0.15], [0.68, -0.216], [1.1, -0.25],
]

function joint(x: number) {
  const i = fault.findIndex(([at]) => at > x)
  if (i < 0) return fault[fault.length - 1][1]
  const [a, from] = fault[i - 1], [b, to] = fault[i]
  return from + (to - from) * (x - a) / (b - a)
}

// Torn sections, from attached hinge towards the fissure. Each is widest
// and most undercut at a different point along its length.
const curls = [
  // side, start, end, peak, width, lift
  [-1, -0.53, -0.395, -0.44, 0.057, 0.019],
  [1, -0.36, -0.086, -0.19, 0.11, 0.042],
  [1, -0.084, -0.043, -0.062, 0.029, 0.011],
  [-1, 0.049, 0.245, 0.117, 0.074, 0.033],
  [-1, 0.25, 0.313, 0.28, 0.035, 0.014],
  [1, 0.35, 0.49, 0.436, 0.062, 0.025],
]

/** Indexed, downward facing plaster. World-space UVs keep the hall's grain
 * continuous through the feathered perimeter and over the lifted paint. */
export function dampPlaster() {
  const random = generator(0x5ea1)
  const position: number[] = [], color: number[] = [], uv: number[] = [], index: number[] = []
  function point(dx: number, dz: number, depth: number, value: number, ochre = 0) {
    const x = SEAM.x + dx, z = SEAM.z + dz
    position.push(x, HALL.height - depth, z)
    uv.push(x, z)
    color.push(value, value * (1 - 0.14 * ochre), value * (1 - 0.32 * ochre))
  }

  // Join successive cross sections. Positive x crossed with positive z
  // points into the room. Reverse the other bank (and the turned-back lips).
  function stitch(rows: number, side: number, stride = rows) {
    const start = position.length / 3 - rows
    for (let j = start + 1; j < start + rows; j++) {
      const a = j - stride - 1, b = j - 1, c = j - stride
      if (side > 0) index.push(a, b, c, c, b, j)
      else index.push(a, c, b, c, j, b)
    }
  }

  // Concentrate samples at the split. Leave an eye-shaped opening at
  // zero, easing the path straight where the bead needs clear sight.
  const offsets = [0, 0.006, 0.014, 0.026, 0.045, 0.07, 0.1]
  for (let i = 1; i <= 15; i++) offsets.push(0.1 + i * 0.05)
  const columns = Array.from({ length: 64 }, (_, i) => (i - 30) / 30)
  columns.splice(30, 1, -0.015, -0.009, 0, 0.009, 0.015)
  for (const at of columns) {
    const close = Math.abs(at) <= 0.015
    const split = close ? -0.15 * at : joint(at) + (random() - 0.5) * 0.022
    const gap = Math.abs(at) < 0.015 ? 0.009 - Math.abs(at) * 0.16 : 0
    const strength = smooth(-0.85, -0.38, at) * (1 - smooth(0.42, 0.94, at))
    const width = 0.005 + 0.012 * random()
    for (const side of [-1, 1]) {
      for (const d of offsets) {
        // Stagger the outlying samples to avoid radiating streaks.
        const x = at + (close ? 0 : smooth(0.03, 0.15, d) * (random() - 0.5) * 0.016)
        const z = split + side * (gap + d)
        // Overlapping blooms of discoloured plaster, and a broken darker
        // tide line where the largest one dried. Fade to unmodified plaster.
        const field = Math.min(
          Math.hypot((x - 0.06) / 0.88, (z + 0.24 * x) / 0.43),
          Math.hypot((x + 0.39) / 0.43, (z - 0.24) / 0.38),
          Math.hypot((x - 0.38) / 0.44, (z + 0.32) / 0.31),
        ) + 0.088 * Math.sin(15 * x - 7 * z) + 0.072 * Math.sin(23 * z + 9 * x) + 0.24 * (random() - 0.5)
        const fade = smooth(-1, -0.79, at) * (1 - smooth(0.86, 1.1, at)) * (1 - smooth(0.6, 0.85, d))
        const damp = fade * (1 - smooth(0.7, 1.19, field))
        const tide = 1 - smooth(0, 0.12, Math.abs(field - 0.88))
        const cloud = Math.sin(x * 18 + z * 21) * Math.sin(z * 11 - x * 8)
        const stain = 1 - damp * (0.46 + 0.135 * cloud + 0.16 * random() + 0.23 * tide)
        const fissure = strength * (1 - smooth(width * 0.3, width * 2.1, d))
        const bruising = strength * (1 - smooth(0, 0.095, d))
        const shade = stain * (1 - 0.91 * fissure) * (1 - 0.45 * bruising)
        point(x, z, 0.0012 + damp * d * (1 - smooth(0, 0.18, d)) * 0.065, shade, damp)
      }
      // Cross sections alternate banks. Connect only to the same side.
      if (at > -1) stitch(offsets.length, side, 2 * offsets.length)
    }
  }

  // Distance from hinge, drop as a fraction of lift, reflectance. Roll
  // back behind the chalk-white fracture to show a thin dark underside.
  const profile = [
    [0, 0, 0.49], [0.4, 0.08, 0.65], [0.76, 0.47, 1.08],
    [0.94, 0.93, 1.54], [1, 1, 1.96], [1.04, 0.88, 0.66], [0.99, 0.7, 0.24],
  ]
  for (const [side, start, end, peak, width, lift] of curls) {
    const steps = Math.ceil((end - start) / 0.009)
    for (let i = 0; i <= steps; i++) {
      const x = start + (end - start) * i / steps
      const arc = Math.min((x - start) / (peak - start), (end - x) / (end - peak))
      const torn = Math.sqrt(Math.max(0, arc)) * (0.8 + random() * 0.24)
      const lip = 0.02 + 0.006 * Math.sin(79 * x) + (random() - 0.5) * 0.014
      const span = width * (0.18 + 0.82 * torn)
      for (const [t, drop, tint] of profile) {
        const dz = lip + span * (1 - t)
        const depth = 0.0006 + t * 0.005 + drop * lift * torn
        point(x, joint(x) + side * dz, depth, tint * (0.75 + random() * 0.48))
      }
      if (i) stitch(profile.length, -side)
    }
  }
  return { position, color, uv, index }
}
