// Daybreak • a network of communication trenches. The banks are shared
// by the builder, steering, shots and fallen bodies. Metres, forward is -Z.
export const LANES = [-22, 0, 22]
export const ROWS = [0, -22, -51, -76, -104]
export const LIMIT = { side: 25, near: 4, far: -108 }
type Point = { x: number; z: number }
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n))
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
const bank = (x0: number, x1: number, z0: number, z1: number) => ({ x0, x1, z0, z1, y0: -0.3, y1: 2.05 })
export const BANKS = ROWS.slice(1).flatMap((z, i) => {
  const left = i % 2 ? 2.8 : 3.9, right = 6.7 - left
  const end = ROWS[i] - (i === 0 ? 4 : 3)
  return [bank(-19, -left, z + 3, end), bank(right, 19, z + 3, end)]
})
export const WALLS = [
  ...BANKS, bank(-30, -25, -108, 4), bank(25, 30, -108, 4),
  bank(-30, 30, -113, -108), bank(-30, 30, 4, 9),
]
const junctions = ROWS.flatMap(z => LANES.map(x => ({ x, z })))

/** Segment against each bank. A swept body needs more clearance than a shot. */
export function clear(a: Point, b: Point, pad = 0) {
  const dx = b.x - a.x, dz = b.z - a.z
  for (const w of BANKS) {
    const l = w.x0 - pad, r = w.x1 + pad, f = w.z0 - pad, n = w.z1 + pad
    if (Math.max(a.x, b.x) <= l || Math.min(a.x, b.x) >= r ||
        Math.max(a.z, b.z) <= f || Math.min(a.z, b.z) >= n) continue
    if (!dx || !dz) return false
    const x0 = (l - a.x) / dx, x1 = (r - a.x) / dx
    const z0 = (f - a.z) / dz, z1 = (n - a.z) / dz
    if (Math.max(Math.min(x0, x1), Math.min(z0, z1)) < Math.min(Math.max(x0, x1), Math.max(z0, z1))) return false
  }
  return true
}

export function constrain(p: Point, pad = 0.48) {
  p.x = clamp(p.x, -LIMIT.side + pad, LIMIT.side - pad)
  p.z = clamp(p.z, LIMIT.far + pad, LIMIT.near - pad)
  for (const w of BANKS) {
    const l = w.x0 - pad, r = w.x1 + pad, f = w.z0 - pad, n = w.z1 + pad
    if (p.x <= l || p.x >= r || p.z <= f || p.z >= n) continue
    const d = Math.min(p.x - l, r - p.x, p.z - f, n - p.z)
    if (d === p.x - l) p.x = l
    else if (d === r - p.x) p.x = r
    else p.z = d === p.z - f ? f : n
  }
  return p
}

// Any two junctions are connected by an orthogonal route. Cache the
// cost from each to the wearer once, then steer to a visible junction.
export class Daybreak {
  readonly bounds = LIMIT
  readonly walls = WALLS
  readonly clear = clear
  readonly constrain = constrain
  private readonly cost = new Float64Array(junctions.length)
  private readonly direct = new Float64Array(junctions.length)
  private readonly player = { x: NaN, z: NaN }

  update(p: Point) {
    if (this.player.x === p.x && this.player.z === p.z) return
    this.player.x = p.x
    this.player.z = p.z
    for (let i = 0; i < junctions.length; i++) {
      const j = junctions[i]
      this.direct[i] = clear(j, p, 0.43) ? distance(j, p) : Infinity
    }
    for (let i = 0; i < junctions.length; i++) {
      const a = junctions[i]
      let best = Infinity
      for (let k = 0; k < junctions.length; k++) {
        const b = junctions[k]
        const d = Math.abs(a.x - b.x) + Math.abs(a.z - b.z) + this.direct[k]
        if (d < best) best = d
      }
      this.cost[i] = best
    }
  }

  steer(from: Point, target: Point) {
    if (clear(from, target, 0.43)) return target
    let best = Infinity, next = this.player
    for (let i = 0; i < junctions.length; i++) {
      const j = junctions[i], d = distance(from, j)
      if (d < 1.25 || d + this.cost[i] >= best || !clear(from, j, 0.43)) continue
      best = d + this.cost[i]
      next = j
    }
    return next
  }

  rescue(p: Point, threats: readonly Point[]) {
    let best = -Infinity, spot = junctions[1]
    for (const j of junctions) {
      const gap = Math.min(16, ...threats.map(t => distance(j,t)))
      const score = gap - distance(j, p) * 0.12
      if (score > best) { best = score; spot = j }
    }
    return { ...spot, yaw: Math.atan2(spot.x - p.x, spot.z - p.z) }
  }
}

// Open with a few staggered contacts downrange, with the rest entering
// from the flanks. Recycle a rig only where the player cannot see it.
export const ENTRY: readonly [number, number][] = [
  // Immediate horde visible down the centre trench on spawn.
  [0.7, -11], [-1.2, -14.5], [1.5, -18], [-0.4, -21.5], [1.8, -25],
  [-1.6, -29], [0.5, -33], [-1.1, -38], [1.3, -43], [-0.6, -48],
  // Cross-trench contacts on row 1 (z = -22) and start flanks (z = 0).
  [-9, -22], [-15, -22], [9, -22], [15, -22], [-14, 0], [14, 0],
  [-21.5, -8], [21.5, -10], [-21.5, -20], [21.5, -24],
  // Deeper trench lanes and cross-trenches (z = -51, -76, -104).
  [-10, -51], [10, -51], [-21.5, -36], [21.5, -38],
  [0.8, -58], [-1.1, -67], [0.4, -76], [-12, -76], [12, -76], [0, -92],
]
export function reinforce(p: Point & { fx: number; fz: number }, others: readonly Point[], random: () => number) {
  const start = Math.floor(random() * junctions.length)
  for (let i = 0; i < junctions.length; i++) {
    const j = junctions[(i + start) % junctions.length]
    const d = distance(j, p)
    if (d < 10 || d > 42 || others.some(o => distance(o, j) < 1.4)) continue
    if ((j.x - p.x) * p.fx + (j.z - p.z) * p.fz < -0.2 * d || !clear(p, j)) return j
  }
  return null
}
