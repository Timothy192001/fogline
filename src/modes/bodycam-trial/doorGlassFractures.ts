import { generator } from './asylum.ts'
import { KINDS } from './impacts.ts'

/** impacts.ts increments instanceMatrix.version exactly once per successful
 * fit. A trigger pull can write nothing, and count stops growing when full.
 * Clearing the hall resets the writer's cursor but leaves version intact. */
export class ScarCursor {
  private version = 0
  private next = 0

  read(version: number, count: number, capacity: number): number | undefined {
    const writes = version - this.version
    this.version = version
    if (!count) {
      this.next = 0
      return
    }
    if (!writes) return
    this.next = count < capacity ? count : (this.next + writes) % capacity
    return (this.next + capacity - 1) % capacity
  }
}

interface Surface {
  name: string
  position: ArrayLike<number>
  index: ArrayLike<number>
}

const TILE = KINDS.indexOf('tile')
const HALF_BAR = 0.014 // leaf() in asylum.ts, including the bevel
const SCAR_LIFT = 0.0015

/** Builder.box emits a pair of triangles per rectangle. Its first vertex
 * is the low corner on both sides, but winding swaps the two adjacent
 * corners. Work in the glass batch's space, including swung door leaves. */
export function struckPane(surface: Surface, column: number, scar: ArrayLike<number>) {
  if (surface.name !== 'Asylum glass' || column !== TILE) return
  const { position: p, index } = surface
  for (let i = 0; i + 5 < index.length; i += 6) {
    const a = 3 * index[i], b = 3 * index[i + 1], c = 3 * index[i + 2]
    const front = p[b + 1] === p[a + 1]
    const h = front ? b : c, v = front ? c : b
    const dx = p[h] - p[a], dz = p[h + 2] - p[a + 2]
    const width = Math.hypot(dx, dz), height = p[v + 1] - p[a + 1]
    // Exclude the thin returns around the sheet.
    if (width < 0.1 || height < 0.1) continue
    const x = dx / width, z = dz / width
    const nx = front ? -z : z, nz = front ? x : -x
    if (scar[8] * nx + scar[10] * nz < 0.99999) continue
    const ox = scar[12] - p[a], oz = scar[14] - p[a + 2]
    if (Math.abs(ox * nx + oz * nz - SCAR_LIFT) > 0.0001) continue

    // A single glass box spans six lights. Trim the inner edges at the
    // wooden bars, leaving the outer edges flush with the stiles and rails.
    const u = ox * x + oz * z, y = scar[13] - p[a + 1]
    const col = Math.floor(2 * u / width), row = Math.floor(3 * y / height)
    if (col < 0 || col > 1 || row < 0 || row > 2) continue
    const left = (col ? width / 2 + HALF_BAR : 0) - u
    const right = (col ? width : width / 2 - HALF_BAR) - u
    const bottom = (row ? height * row / 3 + HALF_BAR : 0) - y
    const top = (row < 2 ? height * (row + 1) / 3 - HALF_BAR : height) - y
    if (left >= 0 || right <= 0 || bottom >= 0 || top <= 0) continue
    // Keep the quad facing out even on the reverse side.
    return { nx, nz, left: front ? left : -right, right: front ? right : -left, bottom, top }
  }
}

type Pane = NonNullable<ReturnType<typeof struckPane>>

/** Intersect the decal footprint with its pane. Inverse-project the trimmed
 * corners into the scar's original, possibly elongated basis. UV (.5,.5)
 * stays on the hole even if almost half the print is clipped away. */
export function fractureQuad(pane: Pane, m: ArrayLike<number>, slot: number) {
  const { nx, nz } = pane
  const xx = nz * m[0] - nx * m[2], xy = m[1]
  const yx = nz * m[4] - nx * m[6], yy = m[5]
  const w2 = xx * xx + xy * xy, h2 = yx * yx + yy * yy
  const rx = 0.5 * Math.hypot(xx, yx), ry = 0.5 * Math.hypot(xy, yy)
  const corner = (u: number, v: number) => ({
    x: m[12] + nz * u, y: m[13] + v, z: m[14] - nx * u,
    s: 0.5 + (slot & 1 ? -1 : 1) * (u * xx + v * xy) / w2,
    t: 0.5 + (slot & 2 ? -1 : 1) * (u * yx + v * yy) / h2,
  })
  const l = Math.max(-rx, pane.left), r = Math.min(rx, pane.right)
  const b = Math.max(-ry, pane.bottom), t = Math.min(ry, pane.top)
  return [corner(l, b), corner(r, b), corner(r, t), corner(l, t)]
}

/** One linear albedo/coverage map and a matching tangent normal map. Keep
 * pale RGB even in transparent texels so the finest splits survive filtering
 * without a dark fringe. Coordinates follow scarSheet's -1..1 tile. */
export function fractureMaps(side = 256) {
  const random = generator(871)
  const color = new Uint8Array(side * side * 4), normal = new Uint8Array(color.length)
  for (let k = 0; k < color.length; k += 4) {
    color.set([189, 209, 207, 0], k)
    normal.set([128, 128, 255, 255], k)
  }

  // A tapered stroke with one reflective facet. Different slopes along
  // the lip let individual chips catch the moving light in succession.
  function stroke(ax: number, ay: number, bx: number, by: number, start: number, end: number, opacity: number) {
    const dx = bx - ax, dy = by - ay, length = Math.hypot(dx, dy)
    const slope = random() * 0.94 - 0.47, scale = 127.5 / Math.hypot(slope, 1)
    const shade = 0.53 + 0.47 * random()
    const pad = Math.max(start, end) + 2 / side
    const pixel = (x: number) => Math.max(0, Math.min(side - 1, Math.floor((x + 1) * side / 2)))
    const right = pixel(Math.max(ax, bx) + pad), top = pixel(Math.max(ay, by) + pad)
    for (let j = pixel(Math.min(ay, by) - pad); j <= top; j++) {
      for (let i = pixel(Math.min(ax, bx) - pad); i <= right; i++) {
        const x = (2 * i + 1) / side - 1 - ax, y = (2 * j + 1) / side - 1 - ay
        const t = Math.min(1, Math.max(0, (x * dx + y * dy) / (length * length)))
        const r = start + (end - start) * t
        const d = Math.hypot(x - t * dx, y - t * dy)
        const coverage = Math.max(0, Math.min(1, r * side, 0.5 + (r - d) * side / 2))
        const alpha = Math.round(255 * coverage * opacity), k = (j * side + i) * 4
        if (alpha <= color[k + 3]) continue
        color.set([222 * shade, 246 * shade, 241 * shade, alpha], k)
        normal.set([128 - dy / length * slope * scale, 128 + dx / length * slope * scale, 127.5 + scale, 255], k)
      }
    }
  }

  // The dark core in the shared tile scar has radius .13. Break its
  // shoulder into unequal arcs, with occasional slivers on the outer lip.
  const tau = Math.PI * 2
  for (let i = 0; i < 31; i++) {
    const a = tau * i / 31, b = a + 0.08 + 0.18 * random()
    const r = 0.174 + 0.048 * random(), w = 0.016 + 0.035 * random()
    if (i === 4 || i === 5 || i === 17 || i === 26) continue
    stroke(r * Math.cos(a), r * Math.sin(a), r * Math.cos(b), r * Math.sin(b), w, w * random(), 0.75 + 0.25 * random())
    if (random() < 0.6) {
      const outer = r + 0.04 + 0.065 * random()
      stroke(r * Math.cos(b), r * Math.sin(b), outer * Math.cos(a), outer * Math.sin(a), 0.021, 0.002, 0.72)
    }
  }
  for (let i = 0; i < 5; i++) {
    const angle = (i + random() * 0.7) * tau / 5
    let x = 0.2 * Math.cos(angle), y = 0.2 * Math.sin(angle)
    const steps = 3 + i % 3
    for (let j = 0; j < steps; j++) {
      const a = angle + 0.72 * (random() - 0.5), length = 0.054 + 0.081 * random()
      const u = x + length * Math.cos(a), v = y + length * Math.sin(a)
      const w = 0.012 * (1 - j / steps)
      stroke(x, y, u, v, w, w * 0.55, 0.55 + 0.38 * random())
      if (j === 1 && i % 2 === 0) stroke(x, y, x + 0.105 * Math.cos(a + 0.8), y + 0.105 * Math.sin(a + 0.8), 0.006, 0, 0.53)
      x = u
      y = v
    }
  }
  return { color, normal, side }
}
