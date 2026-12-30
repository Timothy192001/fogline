import { Builder, DOORS, HALL, generator, type Opening, type Sheet } from './asylum.ts'

interface Bay extends Opening { side: number; ajar: number; boarded: boolean }

// Match this particular single leaf even if the list is reordered or the
// other door on the left is shut. Never fall back to the next closed door.
export function fanlightBay(doors: readonly Bay[] = DOORS) {
  return doors.find(d => d.side === -1 && Math.abs(d.at + 0.1) < 0.01 &&
    d.ajar === 0 && !d.boarded && d.width > 0 && d.height > 0)
}

// The header in buildAsylum is centred 70 mm above the opening, 150 mm
// tall and 110 mm deep. Its front is 75 mm proud of the plaster.
export function fanlightSeat(door: Opening) {
  return { x: -HALL.wall, y: door.height + 0.07 + 0.15 / 2, z: door.at, radius: door.width / 2 }
}

// A named hall alone isn't enough. Look for the two ends of the top of
// the actual header in the ward's timber batch, allowing for its chamfer.
export function hasLintel(seat: ReturnType<typeof fanlightSeat>, positions: ArrayLike<number>) {
  let left = false, right = false
  for (let i = 0; i < positions.length; i += 3) {
    if (Math.abs(positions[i + 1] - seat.y) > 0.001 ||
        Math.abs(positions[i] - seat.x - 0.02) > 0.055) continue
    const offset = positions[i + 2] - seat.z
    if (Math.abs(Math.abs(offset) - seat.radius - 0.15) > 0.02) continue
    if (offset < 0) left = true
    else right = true
    if (left && right) return true
  }
  return false
}

type Point = [number, number]
const segments = 64
const bar = 0.032 // half width, in units of the clear radius
const rail = 0.46

// Clip a convex polygon to one edge of a pane. Keep intersections on
// the same chords as the reveal, including where the rail meets the arch.
function clip(points: Point[], axis: 0 | 1, bound: number, sign: number) {
  const result: Point[] = []
  let a = points[points.length - 1]
  for (const b of points) {
    const da = (a[axis] - bound) * sign, db = (b[axis] - bound) * sign
    if (da * db < 0) {
      const t = da / (da - db)
      result.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
    }
    if (db >= 0) result.push(b)
    a = b
  }
  return result
}

function semicircle(): Point[] {
  return Array.from({ length: segments + 1 }, (_, i) => {
    const a = Math.PI * i / segments
    return [Math.cos(a), i === segments ? 0 : Math.sin(a)]
  })
}

function glazing(arc: Point[], radius: number) {
  const glass: Sheet = { position: [], normal: [], uv: [], color: [], index: [] }
  const clarity = [0.65, 0.95, 0.82, 0.87, 0.74, 1]
  for (let row = 0; row < 2; row++) {
    const strip = row ? clip(arc, 1, rail + bar, 1) : clip(arc, 1, rail - bar, -1)
    for (let col = 0; col < 3; col++) {
      let pane = strip
      if (col > 0) pane = clip(pane, 0, (2 * col - 3) / 3 + bar, 1)
      if (col < 2) pane = clip(pane, 0, (2 * col - 1) / 3 - bar, -1)
      const tint = clarity[row * 3 + col]
      const start = glass.position.length / 3
      for (const [u, v] of pane) {
        const i = glass.position.length / 3
        glass.position.push(u * radius, v * radius, 0.016)
        glass.normal.push(0, 0, 1)
        glass.uv.push(u, v)
        glass.color.push(tint, tint, tint)
        if (i >= start + 2) glass.index.push(start, i - 1, i)
      }
    }
  }
  return glass
}

// Sweep a rebated section around the arch. Each entry gives distance
// beyond the glass, projection from the wall, and varnish value. Split
// normals at the quirks but carry the grain continuously around the bend.
const profile = [
  [0, 0, 0.45], [0, 0.043, 0.7], [0.007, 0.053, 1.6], [0.014, 0.055, 1.35],
  [0.019, 0.048, 0.58], [0.026, 0.048, 0.72], [0.036, 0.062, 1.45],
  [0.069, 0.062, 1.1], [0.076, 0.073, 1.55], [0.087, 0.073, 1.4],
  [0.098, 0.061, 0.87], [0.098, 0, 0.55],
]

function surround(wood: Sheet, arc: Point[], radius: number) {
  for (let k = 1; k < profile.length; k++) {
    const a = profile[k - 1], b = profile[k]
    const dr = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dr, dz)
    arc.forEach(([x, y], i) => {
      const first = wood.position.length / 3
      for (const [offset, depth, tint] of [a, b]) {
        wood.position.push(x * (radius + offset), y * (radius + offset), depth)
        wood.normal.push(-dz * x / length, -dz * y / length, dr / length)
        wood.uv.push(0.35 + offset + depth, Math.PI * radius * i / segments)
        wood.color.push(tint, tint, tint)
      }
      if (i) wood.index.push(first - 2, first - 1, first, first, first - 1, first + 1)
    })
  }
}

/** Local +Z faces the corridor, origin on the top of the lintel. */
export function buildFanlight(radius: number) {
  const arc = semicircle()
  const builder = new Builder(generator(1912))
  const half = radius * bar, upright = radius / 3, y = radius * rail
  // Mortise the ends into the reveal. A slightly recessed crossbar keeps
  // the upright highlights unbroken, even across the two joints.
  const height = Math.sqrt(radius ** 2 - (upright - half) ** 2) + 0.002
  const end = Math.sqrt(radius ** 2 - (y - half) ** 2) + 0.002
  for (const side of [-1, 1]) {
    builder.box('wood', [side * upright, height / 2, 0.029], [2 * half, height, 0.04], 0.004, 1.45)
  }
  builder.box('wood', [0, y, 0.028], [end * 2, 2 * half, 0.032], 0.004, 1.25)
  const wood = builder.sheets.get('wood')!
  surround(wood, arc, radius)
  return { wood, glass: glazing(arc, radius) }
}
