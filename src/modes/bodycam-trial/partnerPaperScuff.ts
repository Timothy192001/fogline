// Asylum's Builder.box emits three copies of each corner (X, Y, Z faces).
// Within each group of eight the low bits select positive X, Y and Z.
const STRIDE = 3 * 8 * 3
const REACH = 0.2
const RISE = 0.08
const SETTLE = 0.4

interface Point { x: number; y: number; z: number }
interface Edge {
  start: number
  axis: number
  side: number
  distance: number
}

/** Distance in the floor plane to a finite edge, including past its ends.
 * Use the actual rotated footprints, even for landings inside a page. */
function nearest(rest: Float32Array, at: Point): Edge | undefined {
  let best: Edge | undefined
  for (let start = 0; start < rest.length; start += STRIDE) {
    if (Math.abs(at.y - rest[start + 1]) > REACH) continue
    for (const axis of [1, 4]) {
      for (const side of [0, axis]) {
        const a = start + 3 * side
        const b = a + 3 * (axis === 1 ? 4 : 1)
        const dx = rest[b] - rest[a], dz = rest[b + 2] - rest[a + 2]
        const x = at.x - rest[a], z = at.z - rest[a + 2]
        const t = Math.max(0, Math.min(1, (x * dx + z * dz) / (dx * dx + dz * dz)))
        const distance = Math.hypot(x - dx * t, z - dz * t)
        if (distance <= REACH && (!best || distance < best.distance)) {
          best = { start, axis, side, distance }
        }
      }
    }
  }
  return best
}

function smooth(t: number) {
  return t * t * (3 - 2 * t)
}

/** Borrow the two packed attributes. At most one page is loose, and every
 * pose is measured from the untouched batch, never from the last frame. */
export function paperScuff(position: Float32Array, normal: Float32Array) {
  if (!position.length || position.length % STRIDE || normal.length !== position.length) return
  const rest = position.slice(), flat = normal.slice()
  let edge: Edge | undefined
  let age = 0, height = 0, from = 0, peak = 0

  function restore() {
    if (!edge) return
    const { start } = edge
    position.set(rest.subarray(start, start + STRIDE), start)
    normal.set(flat.subarray(start, start + STRIDE), start)
    edge = undefined
    height = 0
  }

  function land(at: Point, speed: number) {
    if (!(speed > 0) || !Number.isFinite(speed + at.x + at.y + at.z)) return
    const hit = nearest(rest, at)
    if (!hit) return
    // A second brush on the same lip picks up from its current height.
    // Changing hinges releases the old one before the next sheet moves.
    if (edge && (edge.start !== hit.start || edge.axis !== hit.axis || edge.side !== hit.side)) restore()
    edge = hit
    age = 0
    from = height
    const strength = (0.55 + 0.45 * Math.min(1, speed / 3)) * (1 - 0.85 * smooth(hit.distance / REACH))
    peak = Math.max(from, 0.03 * strength)
  }

  function advance(dt: number) {
    if (!edge) return false
    age += dt
    if (age >= SETTLE) {
      restore()
      return true
    }
    // Fast flick up, then a longer, air-braked fall without a bounce.
    height = age < RISE ? from + (peak - from) * smooth(age / RISE)
      : peak * (1 - smooth((age - RISE) / (SETTLE - RISE)))

    const { start, axis, side } = edge
    const a = start + side * 3, b = start + (axis - side) * 3
    const dx = rest[a] - rest[b], dz = rest[a + 2] - rest[b + 2]
    // The box has no interior vertices. Shade like a quadratic bend, with
    // zero slope at the planted edge and twice the average slope at the lip.
    const bend = 2 * height / (dx * dx + dz * dz)
    const up = 1 / Math.hypot(1, bend * dx, bend * dz)
    for (let vertex = 0; vertex < 24; vertex++) {
      if ((vertex & axis) !== side) continue
      const i = start + vertex * 3
      position[i + 1] = rest[i + 1] + height
      if (flat[i + 1]) {
        const y = flat[i + 1] * up
        normal[i] = -dx * bend * y
        normal[i + 1] = y
        normal[i + 2] = -dz * bend * y
      }
    }
    return true
  }

  return { land, advance, restore, get active() { return !!edge } }
}
