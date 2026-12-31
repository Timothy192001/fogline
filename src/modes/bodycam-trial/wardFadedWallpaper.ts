import { DOORS, HALL, LAMPS, RIBS, decayNoise, generator } from './asylum.ts'

// Hall-local metres. Clear the widest part of each moulding (including
// the overhanging door header and the capital at the top of the post).
const door = DOORS.find(d => d.side === -1 && d.ajar)!
const rib = RIBS.find(z => z < door.at)!
const lamp = LAMPS.find(l => l.side === -1 && l.z > rib && l.z < door.at)!
const inset = 0.004
export const BAY = {
  x: -HALL.wall,
  near: door.at - door.width / 2 - 0.15 - inset,
  far: rib + 0.15 + inset,
  bottom: HALL.dado + 0.045 / 2 + inset,
  top: HALL.height - 0.12 - inset,
}
export const REPEAT = { width: 0.18, height: 0.25 }

/** Look for a single inward facing Builder.box rectangle supporting the
 * entire sheet. The bounds of the wall batch also include doors and voids. */
export function supportsPaper(position: ArrayLike<number>, index: ArrayLike<number>) {
  for (let i = 0; i + 5 < index.length; i += 6) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3, d = index[i + 4] * 3
    if (index[i + 3] !== index[i + 1] || index[i + 5] !== index[i + 2]) continue
    if (position[a] !== BAY.x || position[b] !== BAY.x || position[c] !== BAY.x || position[d] !== BAY.x) continue
    if (position[a + 1] === position[c + 1] && position[b + 1] === position[d + 1] &&
        position[a + 2] === position[b + 2] && position[c + 2] === position[d + 2] &&
        position[a + 1] <= BAY.bottom && position[b + 1] >= BAY.top &&
        position[a + 2] <= BAY.far && position[c + 2] >= BAY.near) return true
  }
  return false
}

const saturate = (value: number) => Math.min(1, Math.max(0, value))

// Half-drop block print. Fold about the stem to draw a mirrored pair of
// leaves and the finer ogee lattice with the same ink. Heights run upwards.
export function printInk(u: number, v: number) {
  const row = Math.round(2 * v / REPEAT.height)
  const column = u / REPEAT.width - row * 0.5
  const x = Math.abs(column - Math.round(column))
  const y = v / REPEAT.height - row * 0.5
  const bud = saturate(1.35 - 1.3 * (x / 0.092 + Math.abs(y - 0.084) / 0.105))
  const leaf = saturate(1.4 - 1.25 * (Math.abs(y + 0.067 - x * (0.97 - x)) / 0.046
    + ((x - 0.124) / 0.115) ** 2))
  const stalk = saturate((0.04 - x) * 50) * saturate((0.102 - Math.abs(y + 0.041)) * 35)
  const arch = 0.25 + 0.135 * Math.cos(2 * Math.PI * y)
  const vine = saturate(1.2 - Math.abs(x - arch) * 37)
  const berry = saturate(1.5 - ((x - 0.25) / 0.039) ** 2 - ((Math.abs(y) - 0.238) / 0.036) ** 2)
  return Math.max(bud, leaf, stalk * 0.8, vine * 0.45, berry * 0.67)
}

// Signed margin in metres. Ragged losses grow in from the cut edges,
// with a narrower split where the overlapping paper has lifted.
function paperMargin(u: number, v: number, join: number, fray: number) {
  const width = BAY.near - BAY.far, height = BAY.top - BAY.bottom
  const nick = Math.min(
    u - 0.12 + Math.abs(v - 0.51 + 0.7 * u) * 0.72,
    v - 0.19 + Math.abs(u - 1.72 - 0.32 * v) * 1.13,
    width - u - 0.16 + Math.abs(v - 1.52) * 0.52,
    height - v - 0.12 + Math.abs(u - 0.48) * 0.69,
    Math.abs(join - 0.019) - 0.034 + Math.abs(v - 0.23) * 0.22,
  )
  const edge = Math.min(u, width - u, v, height - v)
  const plate = Math.max(Math.abs(BAY.near - u - lamp.z) - 0.072, Math.abs(BAY.bottom + v - 2) - 0.177)
  return Math.min(plate, nick + fray, edge - 0.004 + fray * 0.25)
}

export const SIDE = 512

/** Bake once. The torn edge is coverage in the same mip chain as the ink,
 * so even the smallest fibres have a stable footprint in a moving beam. */
export function wallpaperMaps() {
  const color = new Uint8Array(SIDE * SIDE * 4)
  const normal = new Uint8Array(color.length).fill(255)
  const relief = new Float32Array(SIDE * SIDE)
  const random = generator(3017)
  const size = 128, mask = size - 1, stride = 4 * size
  const noise = decayNoise(size)
  function field(x: number, y: number, channel: number) {
    const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j
    const p = (i & mask) * 4 + channel, q = ((i + 1) & mask) * 4 + channel
    const r = (j & mask) * stride, s = ((j + 1) & mask) * stride
    return ((noise[r + p] * (1 - a) + noise[r + q] * a) * (1 - b)
      + (noise[s + p] * (1 - a) + noise[s + q] * a) * b) / 255 - 0.5
  }
  const du = (BAY.near - BAY.far) / SIDE, dv = (BAY.top - BAY.bottom) / SIDE
  for (let y = 0; y < SIDE; y++) {
    const v = (y + 0.5) * dv
    const seam = 0.735 + 0.009 * v + 0.028 * field(8, v * 98, 0) + 0.003 * (random() - 0.5)
    for (let x = 0; x < SIDE; x++) {
      const u = (x + 0.5) * du, k = y * SIDE + x, i = k * 4
      const cloud = field(x / 4, y / 4, 0), pulp = field(x, y, 1), grit = random() - 0.5
      const streak = field(x * 0.7, y * 0.046, 2)
      const fray = 0.11 * pulp + 0.014 * grit + 0.048 * field(x / 2, y / 2, 2)
      const join = u - seam
      const margin = paperMargin(u, v, join, fray)
      color[i + 3] = Math.round(255 * saturate(0.5 + margin / du))

      // Slight misregistration across the lap. Ink wears off the high
      // fibres first, leaving incomplete sprigs in the paler patches.
      const ink = printInk(u + 0.004 * cloud, v + (join > 0 ? 0.023 : 0) + 0.003 * pulp)
        * saturate(0.86 - cloud * 0.75 - pulp * 0.68 - grit * 0.31)
      const rim = saturate(1 - Math.abs(margin - 0.006) / 0.009)
      const fold = saturate(1 - Math.abs(join - 0.006) / 0.011)
      const crease = saturate(1 - Math.abs(join + 0.004) / 0.007)
      const damp = saturate(0.33 - 1.2 * v + streak + cloud * 0.3)
        + saturate(v - 1.54 + 0.94 * streak - cloud * 0.55)
      const paper = 153 + 34 * cloud + 24 * pulp + 13 * grit - 44 * damp
        + 21 * rim + 12 * fold - 41 * crease - (join > 0 ? 4 : 0)
      color[i] = Math.max(0, paper - 58 * ink)
      color[i + 1] = Math.max(0, paper - 9 - 45 * ink - 7 * damp)
      color[i + 2] = Math.max(0, paper - 42 - 47 * ink - 10 * damp)
      relief[k] = 0.25 * pulp + 0.026 * grit + 0.45 * rim + 0.28 * fold - 0.09 * crease
    }
  }
  // Central differences in texels. Rolled lips catch light from either
  // end of the hall, while the printed design itself stays matte.
  for (let k = 0; k < relief.length; k++) {
    const x = k % SIDE
    const dx = relief[x ? k - 1 : k] - relief[x === SIDE - 1 ? k : k + 1]
    const dy = (relief[k - SIDE] ?? relief[k]) - (relief[k + SIDE] ?? relief[k])
    const scale = 127.5 / Math.sqrt(4 + dx * dx + dy * dy)
    normal[4 * k] = Math.round(127.5 + dx * scale)
    normal[4 * k + 1] = Math.round(127.5 + dy * scale)
    normal[4 * k + 2] = Math.round(127.5 + 2 * scale)
  }
  return { color, normal }
}
