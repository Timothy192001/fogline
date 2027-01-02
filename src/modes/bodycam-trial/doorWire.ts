// Diamond wire screens for the glazed upper panels of the far double doors.
// Pure panel data, no three import, so node can test it. Metres, Y up, the
// same space as the asylum's merged meshes.
//
// The asylum bakes every leaf into one merged glass sheet, so nothing names a
// door. Each glass slab is recovered here from the raw triangles: welded into
// connected solids, then measured in its own frame. That frame follows the
// leaf however far it has swung, so the screen does too. The leaf's glazing
// bars are found the same way in the wood sheet and split each slab into
// panes, and the wire is clipped to those so it stops inside the timber.
import { HALL } from './asylum.ts'

export type V3 = readonly [number, number, number]

/** A flat rectangular slab recovered from mesh data. `u` runs across the
 * leaf (horizontal on an upright door), `v` up it and `n` through it; the
 * three are unit length and right handed. Extents are full sizes. */
export interface Panel {
  centre: V3
  u: V3
  v: V3
  n: V3
  width: number
  height: number
  depth: number
}

/** Panel coordinates, metres from the panel centre along `u` and `v`. */
export interface Pane { u0: number; v0: number; u1: number; v1: number }

export interface MeshData { position: ArrayLike<number>; index?: ArrayLike<number> | null }

/** Industrial diamond screen: open diamonds a little taller than wide, the
 * strand a thin galvanised wire. Distances are metres. */
export const WIRE = {
  /** Diamond diagonals, across and up. */
  across: 0.03,
  tall: 0.044,
  /** Wire diameter. */
  gauge: 0.0019,
  /** Crossings are twisted knuckles, a little fatter than the strand. */
  knuckle: 1.55,
  /** The selvedge rod round each pane, as a multiple of the gauge. */
  rod: 1.4,
  /** Clear space between the rod and the timber. */
  inset: 0.0025,
  /** How far the screen stands off the glass face. */
  standoff: 0.0022,
  /** Panes narrower than this are slivers between bars, not glazing. */
  smallest: 0.04,
} as const

/** Footprint, in diamond cells per pixel, over which the pattern settles to
 * its mean. Below the first figure the diamonds are resolved and filtered
 * exactly; past the second, only the average veil is drawn. */
export const FILTER = { resolved: 0.32, settled: 1.0, veil: 0.5, dark: [1.0, 4.0], dim: 0.7 } as const

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: V3): V3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l] }
const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s]

function point(data: MeshData, i: number): V3 {
  const p = data.position
  return [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]
}

function* triangles(data: MeshData): Generator<[number, number, number]> {
  const index = data.index
  const count = index ? index.length : data.position.length / 3
  for (let i = 0; i + 2 < count; i += 3) {
    yield index ? [index[i], index[i + 1], index[i + 2]] : [i, i + 1, i + 2]
  }
}

/** Split a sheet into its separate solids. The asylum's boxes keep each
 * face's corners apart (hard edges), so vertices are welded by position. */
export function solids(data: MeshData, weld = 1e-4): number[][] {
  const count = data.position.length / 3
  const parent = Int32Array.from({ length: count }, (_, i) => i)
  const find = (i: number) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]]
    return i
  }
  const join = (a: number, b: number) => { const x = find(a), y = find(b); if (x !== y) parent[x] = y }
  const seen = new Map<string, number>()
  for (let i = 0; i < count; i++) {
    const [x, y, z] = point(data, i)
    const key = `${Math.round(x / weld)},${Math.round(y / weld)},${Math.round(z / weld)}`
    const first = seen.get(key)
    if (first === undefined) seen.set(key, i)
    else join(i, first)
  }
  for (const [a, b, c] of triangles(data)) { join(a, b); join(b, c) }
  const groups = new Map<number, number[]>()
  for (const [a] of triangles(data)) {
    const root = find(a)
    if (!groups.has(root)) groups.set(root, [])
  }
  for (let i = 0; i < count; i++) groups.get(find(i))?.push(i)
  return [...groups.values()]
}

/** Measure one solid as a slab. Its broadest face gives the plane and two
 * edges; extents come from every vertex. Not a slab: null. */
export function measureSlab(data: MeshData, vertices: readonly number[], flatness = 0.2): Panel | null {
  const members = new Set(vertices)
  let best = 0, plane: V3 | null = null, edge: V3 | null = null
  for (const t of triangles(data)) {
    if (!members.has(t[0])) continue
    const [a, b, c] = t.map(i => point(data, i))
    const sides = [sub(b, a), sub(c, b), sub(a, c)]
    const normal = cross(sides[0], sides[1])
    const area = Math.hypot(...normal)
    if (area <= best * (1 + 1e-9)) continue
    best = area
    plane = unit(normal)
    // The longest side of a face's triangle is the rectangle's diagonal.
    // Of the other two, keep the more nearly level one as the width.
    const lengths = sides.map(s => Math.hypot(...s))
    const legs = sides.filter((_, i) => i !== lengths.indexOf(Math.max(...lengths)))
    const level = legs.map(s => Math.abs(s[1]) / Math.hypot(...s))
    edge = unit(legs[level[0] <= level[1] ? 0 : 1])
  }
  if (!plane || !edge) return null
  const n = plane
  // Up the leaf, then across it so that (u, v, n) is right handed.
  let v = unit(cross(n, edge))
  if (v[1] < 0 || (v[1] === 0 && v[2] < 0)) v = scale(v, -1)
  const u = unit(cross(v, n))
  const range = (axis: V3) => {
    let low = Infinity, high = -Infinity
    for (const i of vertices) {
      const d = dot(point(data, i), axis)
      low = Math.min(low, d)
      high = Math.max(high, d)
    }
    return [low, high] as const
  }
  const [ru, rv, rn] = [range(u), range(v), range(n)]
  const width = ru[1] - ru[0], height = rv[1] - rv[0], depth = rn[1] - rn[0]
  if (!(depth < flatness * Math.min(width, height)) || width < 1e-3 || height < 1e-3) return null
  const mid = (r: readonly [number, number]) => (r[0] + r[1]) / 2
  const c = [mid(ru), mid(rv), mid(rn)]
  const centre: V3 = [0, 1, 2].map(k => u[k] * c[0] + v[k] * c[1] + n[k] * c[2]) as unknown as V3
  return { centre, u, v, n, width, height, depth }
}

/** Every flat slab in a glass sheet. */
export function glassPanels(data: MeshData): Panel[] {
  return solids(data).flatMap(group => measureSlab(data, group) ?? [])
}

/** Where a pair of double doors hangs: the line of its wall, the half width
 * of its opening and how deep the leaves can swing either side. */
export interface Doorway { z: number; halfWidth: number; reach: number; sill: number }

/** The far doors between the reachable hall and the wing beyond. */
export const FAR_DOORS: Doorway = { z: HALL.far, halfWidth: 1.05, reach: 1.25, sill: 1.0 }

/** The upright panels hanging in a doorway, left to right. A leaf's glass
 * lies within a leaf width of its hinge however far it has swung, and an
 * upper light starts above sill height. */
export function doorwayPanels(panels: readonly Panel[], doorway: Doorway = FAR_DOORS): Panel[] {
  return panels.filter(p => {
    const [x, y, z] = p.centre
    return p.v[1] > 0.95 && Math.abs(x) < doorway.halfWidth && Math.abs(z - doorway.z) < doorway.reach
      && y - p.height / 2 > doorway.sill
  }).sort((a, b) => a.centre[0] - b.centre[0])
}

/** Panel coordinates of a world point: across, up, through. */
export function toPanel(panel: Panel, p: V3): V3 {
  const d = sub(p, panel.centre)
  return [dot(d, panel.u), dot(d, panel.v), dot(d, panel.n)]
}

/** Back to the mesh's space. */
export function fromPanel(panel: Panel, pu: number, pv: number, pn: number): V3 {
  const { centre: c, u, v, n } = panel
  return [0, 1, 2].map(k => c[k] + u[k] * pu + v[k] * pv + n[k] * pn) as unknown as V3
}

/** Merge overlapping intervals. */
function merge(spans: [number, number][]) {
  spans.sort((a, b) => a[0] - b[0])
  const out: [number, number][] = []
  for (const s of spans) {
    const last = out[out.length - 1]
    if (last && s[0] <= last[1] + 1e-6) last[1] = Math.max(last[1], s[1])
    else out.push([s[0], s[1]])
  }
  return out
}

/** Gaps left in [low, high] once `blocked` is taken out. */
function gaps(low: number, high: number, blocked: [number, number][]) {
  const out: [number, number][] = []
  let at = low
  for (const [a, b] of merge(blocked)) {
    if (b <= at) continue
    if (a > at) out.push([at, Math.min(a, high)])
    at = Math.max(at, b)
    if (at >= high) break
  }
  if (at < high) out.push([at, high])
  return out
}

/** Glazing bars standing proud of a panel, from timber triangles that lie
 * over its face, within frame depth and right across it in one direction. */
export function glazingBars(panel: Panel, wood: MeshData | null, frameDepth = 0.03) {
  const across: [number, number][] = [], up: [number, number][] = []
  if (!wood) return { across, up }
  const hw = panel.width / 2, hh = panel.height / 2, face = panel.depth / 2
  const reach = Math.hypot(hw, hh) + 0.05
  for (const t of triangles(wood)) {
    const p = t.map(i => point(wood, i))
    // Cheap reject: most of the hall is nowhere near this panel.
    if (p.every(q => Math.hypot(...sub(q, panel.centre)) > reach)) continue
    const local = p.map(q => toPanel(panel, q))
    const depth = local.map(q => Math.abs(q[2]))
    // A board sandwiched inside the glass never shows; one that stands well
    // clear of the glass is some other piece of joinery.
    if (Math.max(...depth) <= face + 1e-4 || Math.max(...depth) > face + frameDepth) continue
    const pu = local.map(q => q[0]), pv = local.map(q => q[1])
    const u0 = Math.min(...pu), u1 = Math.max(...pu), v0 = Math.min(...pv), v1 = Math.max(...pv)
    // Must reach inside the glazed opening, not just touch its edge.
    const gap = 1e-3
    if (u1 <= -hw + gap || u0 >= hw - gap || v1 <= -hh + gap || v0 >= hh - gap) continue
    if (v1 - v0 > 0.95 * panel.height && u1 - u0 < 0.25 * panel.width) up.push([Math.max(u0, -hw), Math.min(u1, hw)])
    else if (u1 - u0 > 0.95 * panel.width && v1 - v0 < 0.25 * panel.height) across.push([Math.max(v0, -hh), Math.min(v1, hh)])
  }
  return { across: merge(across), up: merge(up) }
}

/** The glazed lights of a panel, each inset from its timber. */
export function panes(panel: Panel, bars: ReturnType<typeof glazingBars>, inset: number = WIRE.inset): Pane[] {
  const hw = panel.width / 2, hh = panel.height / 2
  const columns = gaps(-hw, hw, bars.up), rows = gaps(-hh, hh, bars.across)
  const out: Pane[] = []
  for (const [v0, v1] of rows) {
    for (const [u0, u1] of columns) {
      const pane = { u0: u0 + inset, v0: v0 + inset, u1: u1 - inset, v1: v1 - inset }
      if (pane.u1 - pane.u0 >= WIRE.smallest && pane.v1 - pane.v0 >= WIRE.smallest) out.push(pane)
    }
  }
  return out
}

/** One flat quad per pane per face. Panel coordinates (`coord`) are shared
 * by both faces so the lattice reads as one sheet of wire through the glass,
 * continuous under the bars. */
export interface InsertSheet {
  position: number[]
  normal: number[]
  coord: number[]
  pane: number[]
  across: number[]
  rise: number[]
  seed: number[]
  index: number[]
}

export function insertSheet(fitted: readonly { panel: Panel; panes: readonly Pane[]; seed: number }[],
  standoff: number = WIRE.standoff): InsertSheet {
  const s: InsertSheet = { position: [], normal: [], coord: [], pane: [], across: [], rise: [], seed: [], index: [] }
  for (const { panel, panes, seed } of fitted) {
    const offset = panel.depth / 2 + standoff
    for (const face of [1, -1]) {
      const normal = scale(panel.n, face)
      for (const pane of panes) {
        const base = s.position.length / 3
        for (const [pu, pv] of [[pane.u0, pane.v0], [pane.u1, pane.v0], [pane.u1, pane.v1], [pane.u0, pane.v1]]) {
          s.position.push(...fromPanel(panel, pu, pv, face * offset))
          s.normal.push(...normal)
          s.coord.push(pu, pv)
          s.pane.push(pane.u0, pane.v0, pane.u1, pane.v1)
          s.across.push(...panel.u)
          s.rise.push(...panel.v)
          s.seed.push(seed)
        }
        // (u, v, n) is right handed: counter-clockwise seen from +n.
        s.index.push(...(face > 0
          ? [base, base + 1, base + 2, base, base + 2, base + 3]
          : [base, base + 2, base + 1, base, base + 3, base + 2]))
      }
    }
  }
  return s
}

/** Fit screens to the far doors from the asylum's own glass and wood. */
export function fitDoorWire(glass: MeshData, wood: MeshData | null, doorway: Doorway = FAR_DOORS) {
  return doorwayPanels(glassPanels(glass), doorway).map((panel, i) => ({
    panel,
    panes: panes(panel, glazingBars(panel, wood)),
    seed: (0.37 + 0.618034 * i) % 1,
  }))
}

// Filtering. The shader in modules/doorWire.ts runs these same formulas
// per pixel, with footprints from fwidth(); here they take them as numbers.

export const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** Running integral of a unit-period pulse train whose pulses are `duty`
 * long and start at each integer. */
function pulses(y: number, duty: number) {
  const whole = Math.floor(y)
  return whole * duty + Math.min(y - whole, duty)
}

/** Coverage of one family of parallel strands centred on the integers, with
 * `half` the strand half width, box filtered over `footprint` cells. Exact
 * area coverage while the cells are resolved; past that it settles on the
 * duty cycle, so a sub-pixel lattice cannot crawl when the camera pans. */
export function strandCoverage(x: number, half: number, footprint: number, fade = wireFade(footprint)) {
  const duty = Math.min(1, 2 * half)
  const f = Math.max(footprint, 1e-4)
  const y = x + half
  const box = Math.min(1, Math.max(0, (pulses(y + f / 2, duty) - pulses(y - f / 2, duty)) / f))
  return mix(box, duty, fade)
}

/** Lattice coordinates of the two strand families at a panel point. */
export function lattice(pu: number, pv: number, phase = 0) {
  return [pu / WIRE.across + pv / WIRE.tall + phase, pu / WIRE.across - pv / WIRE.tall + phase] as const
}

/** Distance between neighbouring parallel strands. */
export const spacing = WIRE.across * WIRE.tall / Math.hypot(WIRE.across, WIRE.tall)
/** Strand half width, in cells. */
export const strandHalf = WIRE.gauge / 2 / spacing

/** How far the detail has given way to its average, 0 resolved to 1 settled. */
export const wireFade = (footprint: number) => smoothstep(FILTER.resolved, FILTER.settled, footprint)

/** On a swung door each diagonal has a different pixel footprint. Integrate
 * them separately but fade both together, or distant diamonds become stripes. */
export function diamondCoverage(a: number, b: number, fa: number, fb: number, half = strandHalf) {
  const fade = wireFade(Math.max(fa, fb))
  const ca = strandCoverage(a, half, fa, fade), cb = strandCoverage(b, half, fb, fade)
  const knot = strandCoverage(a, half * WIRE.knuckle, fa, fade) * strandCoverage(b, half * WIRE.knuckle, fb, fade)
  return Math.max(ca + cb - ca * cb, knot)
}

/** Coverage of a pixel `metres` wide on the screen, seen square on.
 * Includes the selvedge rod and the knuckles, and is zero outside the pane. */
export function wireCoverage(pu: number, pv: number, pane: Pane, metres: number, phase = 0, thin = 1) {
  // Square on, fwidth of either lattice coordinate is |d/du| + |d/dv|.
  const footprint = metres * (1 / WIRE.across + 1 / WIRE.tall)
  const [a, b] = lattice(pu, pv, phase)
  const mesh = diamondCoverage(a, b, footprint, footprint, strandHalf * thin)
  const edge = Math.min(pu - pane.u0, pane.u1 - pu, pv - pane.v0, pane.v1 - pv)
  const m = Math.max(metres, 1e-6)
  const rodHalf = WIRE.gauge * WIRE.rod / 2
  // Box-filtered: the rod is a single pulse, the mesh a step welded to it.
  const overlap = (low: number, high: number) => Math.max(0, Math.min(high, edge + m / 2) - Math.max(low, edge - m / 2)) / m
  const rod = overlap(0, 2 * rodHalf)
  const inside = overlap(rodHalf, Infinity)
  return Math.min(1, Math.max(rod, mesh * inside))
}

/** Opacity of the screen once it has settled into an average veil. The
 * light that reaches it falls off too; this keeps the veil from greying a
 * door that should be lost in the dark. */
export const wireOpacity = (footprint: number) =>
  mix(1, FILTER.veil, wireFade(footprint)) * (1 - FILTER.dim * smoothstep(FILTER.dark[0], FILTER.dark[1], footprint))

/** Metres covered by one pixel, square on at `distance`, for a vertical
 * field of view `fov` drawn `rows` pixels tall. */
export const pixelMetres = (distance: number, fov: number, rows: number) => 2 * distance * Math.tan(fov / 2) / rows
