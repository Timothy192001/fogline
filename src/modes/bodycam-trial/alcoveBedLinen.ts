// Bed coordinates follow bedstead() in asylum.ts. +X runs towards the low
// footboard and +Z faces the open door. All dimensions in metres.
import { HALL } from './asylum.ts'

const rail = 0.46 + 0.045 / 2
const wire = 0.46 + 0.004 + 0.005 / 2
const farWall = -5.1

/** Both beds are baked into one batch. Read the eight distinct top corners
 * of the two square-section side rails behind the left wall. The irons at
 * the foot extend into the plaster, so include their buried ends too. */
export function alcoveDeck(iron: ArrayLike<number>) {
  const corners: { x: number; z: number }[] = []
  for (let i = 0; i < iron.length; i += 3) {
    const x = iron[i], z = iron[i + 2]
    if (x >= -HALL.wall - 0.12 || z > -2.7 || z < farWall - 0.15 || Math.abs(iron[i + 1] - rail) > 1e-5) continue
    if (!corners.some(p => p.x === x && p.z === z)) corners.push({ x, z })
  }
  if (corners.length !== 8) return
  corners.sort((a, b) => a.z - b.z)
  const x = corners.reduce((sum, p) => sum + p.x / 8, 0)
  const z = corners.reduce((sum, p) => sum + p.z / 8, 0)
  const foot = corners.slice(0, 4)
  const dx = foot.reduce((sum, p) => sum + (p.x - x) / 4, 0)
  const dz = foot.reduce((sum, p) => sum + (p.z - z) / 4, 0)
  const yaw = Math.atan2(-dz, dx)
  const c = Math.cos(yaw), s = Math.sin(yaw)
  for (const end of [-0.95, 0.95]) {
    for (const side of [-0.4325, -0.4075, 0.4075, 0.4325]) {
      if (!corners.some(p => Math.abs(p.x - x - end * c - side * s) < 1e-4 &&
        Math.abs(p.z - z + end * s - side * c) < 1e-4)) return
    }
  }
  return { x, z, yaw }
}

type Deck = NonNullable<ReturnType<typeof alcoveDeck>>
interface Fabric { position: number[]; color: number[]; uv: number[]; index: number[] }

const bell = (d: number) => Math.exp(-d * d)
const { sin, cos, PI } = Math

// Compressed filling, still a little plump around the edges. Keep the base
// flat on the wires. The sheet bridges the little hollows in the ticking.
function crown(x: number, z: number) {
  return wire + 0.103 - 0.036 * bell((x + 0.06) / 0.52) * bell(z / 0.29)
    + 0.004 * sin(12 * x + 5 * z) + 0.002 * cos(21 * x - 8 * z)
}

function quad(data: Fabric, a: number, b: number, c: number, d: number) {
  data.index.push(a, b, c, a, c, d)
}

function mattress(data: Fabric, deck: Deck) {
  const nx = 36, nz = 18, stride = nx + 1
  const perimeter: number[] = []
  // Pull the foot in diagonally to clear the back wall, allowing for the
  // rounded edge and its welt outside this top panel.
  const c = cos(deck.yaw), s = sin(deck.yaw)
  for (let j = 0; j <= nz; j++) {
    const z = 0.37 * (2 * j / nz - 1)
    const foot = Math.min(0.878, (deck.z - farWall - 0.055 + c * z) / s)
    for (let i = 0; i <= nx; i++) {
      const x = -0.878 + (foot + 0.878) * i / nx
      const tuft = (cos(22 * x) * cos(16 * z)) ** 8
      const stain = bell((x - 0.52) / 0.18) * bell((z - 0.13) / 0.23)
      const shade = (1 - 0.33 * tuft) * (1 - 0.45 * stain)
      data.position.push(x, crown(x, z) - 0.008 * tuft, z)
      data.color.push(0.132 * shade, 0.117 * shade, 0.094 * shade)
      data.uv.push(x, z)
      const k = j * stride + i
      if (i && j) quad(data, k - stride - 1, k - 1, k, k - stride)
    }
  }
  for (let i = 0; i < nx; i++) perimeter.push(i)
  for (let j = 0; j < nz; j++) perimeter.push(j * stride + nx)
  for (let i = nx; i > 0; i--) perimeter.push(nz * stride + i)
  for (let j = nz; j > 0; j--) perimeter.push(j * stride)

  // Offset, fraction of filling height, occlusion. The small step near
  // the top is a binding cord with a shadow line just below it.
  let previous = perimeter
  for (const [offset, height, light] of [
    [0.021, 0.95, 1], [0.031, 0.85, 1.15], [0.032, 0.8, 0.7],
    [0.028, 0.77, 0.43], [0.034, 0.47, 0.81], [0.031, 0.16, 0.54], [0.018, 0, 0.24],
  ]) {
    let distance = 0
    const ring = perimeter.map((k, i) => {
      const a = perimeter[(i + perimeter.length - 1) % perimeter.length] * 3
      const b = perimeter[(i + 1) % perimeter.length] * 3
      const p = data.position
      const dx = p[b] - p[a], dz = p[b + 2] - p[a + 2]
      const scale = offset / Math.hypot(dx, dz)
      const x = p[k * 3] + dz * scale, z = p[k * 3 + 2] - dx * scale
      const y = wire + (p[k * 3 + 1] - wire) * height
      distance += Math.hypot(dx, dz) / 2
      data.uv.push(distance, y)
      data.color.push(0.122 * light, 0.107 * light, 0.084 * light)
      return p.push(x, y, z) / 3 - 1
    })
    for (let i = 0; i < ring.length; i++) {
      const next = (i + 1) % ring.length
      quad(data, previous[i], previous[next], ring[next], ring[i])
    }
    previous = ring
  }
  const centre = data.position.push(0, wire, 0) / 3 - 1
  data.color.push(0.019, 0.016, 0.013)
  data.uv.push(0, 0)
  previous.forEach((k, i) => data.index.push(centre, k, previous[(i + 1) % previous.length]))
}

// Unroll the sheet from the back across the crown, round the rail and down
// towards the floor. Pleats change from vertical displacement to horizontal
// displacement in the bend. No animation or camera-dependent hiding.
function sheet(data: Fabric) {
  const across = 26, bend = 5, hanging = 10
  const along = 54, turn = 4, flap = 12, stride = along + turn + flap + 1
  for (let j = 0; j <= across + bend + hanging; j++) {
    const v = Math.min(1, j / across)
    const angle = PI / 2 * Math.max(0, Math.min(1, (j - across) / bend))
    const fall = Math.max(0, (j - across - bend) / hanging)
    const reach = 0.36 + 0.09 * angle + 0.21 * fall
    const at = reach - 0.66 * (1 - v)
    const corner = bell((at - 0.34) / 0.215)
    const start = -0.79 + 0.085 * sin(4 * at - 0.4) + 0.028 * sin(14 * at) + 0.15 * v ** 3
    const end = 0.49 - 0.73 * at - 0.31 * corner + 0.026 * sin(18 * at)
    const radius = 0.007 + 0.021 * corner
    for (let i = 0; i < stride; i++) {
      // The foot end doubles back on itself. A small rolled lip opens
      // into a broad triangular fold curling over the near edge.
      const arc = PI * Math.max(0, Math.min(1, (i - along) / turn))
      const back = Math.max(0, (i - along - turn) / flap)
      const width = 0.042 + 0.21 * corner
      const x = start + (end - start) * Math.min(1, i / along) + radius * sin(arc) - back * width
      const z = reach - (0.643 + 0.073 * sin(5 * x) + 0.025 * sin(13 * x)) * (1 - v)
      const pull = x + 0.55 * z + 0.031 * sin(13 * z)
      const crease = 0.045 * bell((pull + 0.25) / 0.053) + 0.029 * bell((x - 0.31 * z + 0.54) / 0.039)
        + 0.018 * bell((x + z * 0.83 - 0.43) / 0.034)
      const ripple = 0.006 * sin(36 * pull + 3 * sin(9 * x)) + 0.004 * sin(53 * x - 17 * z)
      const pleat = 0.038 * bell((x + 0.28 - 0.055 * fall) / 0.057) + 0.016 * sin(32 * x + fall)
      const lift = radius * (1 - cos(arc)) * (1 - 0.74 * back) + 0.026 * corner * sin(PI * back)
      const relief = 0.014 + (crease + ripple) * (1 - fall) + fall * (0.018 + pleat) + lift
      const drop = 0.031 + 0.119 * bell((x + 0.36) / 0.15) + 0.018 * sin(18 * x + 1) + 0.008 * sin(47 * x)
      const r = 0.091 + relief
      const y = crown(x, Math.min(0.36, z)) - 0.091 + r * cos(angle) - drop * fall
      data.position.push(x, y, Math.min(0.36, z) + r * sin(angle))
      data.uv.push(i <= along ? x : end + radius * arc + width * back, z)
      const seam = i === 0 || i === stride - 1 || j === 0 || fall === 1
      const grime = bell((x + 0.48) / 0.16) * bell((z - 0.47) / 0.27)
      const shade = (0.79 + 4 * crease - 0.49 * fall - 0.23 * grime) * (seam ? 0.62 : 1)
        * (1 + corner * (i > along ? 0.55 : -0.39 * bell((x - end + 0.18) / 0.1)))
      data.color.push(0.158 * shade, 0.155 * shade, 0.14 * shade)
      const k = data.position.length / 3 - 1
      if (i && j) quad(data, k - stride - 1, k - 1, k, k - stride)
    }
  }
}

export function buildAlcoveLinen(deck: Deck) {
  const data: Fabric = { position: [], color: [], index: [], uv: [] }
  mattress(data, deck)
  const sheetStart = data.position.length / 3
  sheet(data)
  return { ...data, sheetStart }
}
