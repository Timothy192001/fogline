// Curved knee braces under the crossbeam at z = -2.35. Hall metres, Y up.
// No three import, so node can test it.
//
// Each brace is a band between two concentric arcs, centred out in the aisle,
// so it reads hollow (concave) from below. Every profile point sweeps from
// where its own circle meets the post face to where it meets the beam soffit,
// which lands both ends flat on the timber they bear on. The band passes
// under the post's capital with a few centimetres of shadow between them.
import { Builder, HALL, RIBS, generator, type Sheet } from './asylum.ts'

export const BRACE_RIB = RIBS[1]

export const KNEE_BRACE = {
  /** Arc centre, this far inboard of the post face and below the soffit. */
  centre: 0.85,
  /** Intrados (underside) radius. A touch over `centre`, so the toe meets
   * the post at a clean angle rather than running out to a feather edge. */
  inner: 0.875,
  /** Extrados radius. Passes just under the capital's inner corner. */
  outer: 0.975,
  /** Across the corridor axis. Thinner than the 200 mm post and beam. */
  thickness: 0.11,
  bevel: 0.009,
  /** Flat band left either side of the recess, outside the bevel. */
  margin: 0.024,
  recess: 0.012,
  /** Run of each sloped recess wall. */
  slope: 0.006,
  /** Share of the sweep over which the recess eases in from each seat. */
  stop: 0.16,
  segments: 32,
} as const

/** What else hangs in this bay. The pipes are drawn by asylum.ts along the
 * right wall. The ceiling watch camera (a separate, optional step) hangs
 * from this same beam at x = -0.84; its measured envelope, with margin. */
export const FIXTURES = {
  pipes: [{ x: 2.12, y: 3.02, radius: 0.045 }, { x: 2.12, y: 2.9, radius: 0.024 }],
  camera: { x0: -0.98, x1: -0.71, y0: 2.9, y1: HALL.height, z0: -2.56, z1: -2.2 },
  /** Minimum air around the pipes and capital. */
  gap: 0.015,
  /** The camera needs room for a hand and a ladder, not just its case. */
  cameraGap: 0.2,
} as const

/** The rib as measured from the hall's own triangles. */
export interface BraceBay {
  z: number
  /** |x| of the posts' aisle faces. */
  post: number
  /** y of the crossbeam's underside. */
  soffit: number
  /** |x| of the capitals' aisle faces. */
  capitalInner: number
  /** y of the capitals' undersides. */
  capitalBottom: number
  /** Depth (z) of flat face both the post and the soffit offer. */
  depth: number
}

export interface Triangles { position: ArrayLike<number>; index?: ArrayLike<number> | null }

const EPS = 1e-4

/** Find the crossbeam, posts and capitals at `rib`. Undefined unless the
 * whole bay is there and the two sides mirror each other. */
export function findBraceBay(surfaces: readonly Triangles[], rib: number = BRACE_RIB): BraceBay | undefined {
  const post = new Map<number, { at: number; z0: number; z1: number }>()
  const inner: { side: number; at: number; y0: number; y1: number }[] = []
  const under: { side: number; y: number; at: number }[] = []
  let soffit: { y: number; z0: number; z1: number } | undefined

  for (const { position: p, index } of surfaces) {
    const count = index ? index.length : p.length / 3
    for (let t = 0; t + 2 < count; t += 3) {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity
      for (let k = 0; k < 3; k++) {
        const i = 3 * (index ? index[t + k] : t + k)
        x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i])
        y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1])
        z0 = Math.min(z0, p[i + 2]); z1 = Math.max(z1, p[i + 2])
      }
      if (z0 < rib - 0.2 || z1 > rib + 0.2) continue
      if (x1 - x0 < EPS) {
        const side = Math.sign(x0), at = Math.abs(x0)
        if (at < 1.5) continue
        if (y1 - y0 > 3 && z0 < rib && z1 > rib) {
          const known = post.get(side)
          if (!known || at < known.at) post.set(side, { at, z0, z1 })
        } else {
          inner.push({ side, at, y0, y1 })
        }
      } else if (y1 - y0 < EPS && y0 > 2.5) {
        if (x0 < -1.5 && x1 > 1.5) {
          if (!soffit || y0 < soffit.y) soffit = { y: y0, z0, z1 }
        } else if (Math.min(Math.abs(x0), Math.abs(x1)) > 1.5 && Math.sign(x0) === Math.sign(x1)) {
          under.push({ side: Math.sign(x0), y: y0, at: Math.min(Math.abs(x0), Math.abs(x1)) })
        }
      }
    }
  }

  const left = post.get(-1), right = post.get(1)
  if (!left || !right || !soffit || Math.abs(left.at - right.at) > 1e-3) return undefined
  const s = soffit
  const bottom = (side: number) => Math.min(...under
    .filter(u => u.side === side && u.at < right.at - 0.01 && u.y < s.y - 1e-3 && u.y > s.y - 0.4).map(u => u.y))
  const capital = (side: number, floor: number) => Math.min(...inner
    .filter(f => f.side === side && f.at < right.at - 0.01 && f.y0 >= floor - 1e-3 && f.y1 <= s.y + 1e-3)
    .map(f => f.at))
  const capitalBottom = bottom(1)
  const capitalInner = capital(1, capitalBottom)
  if (!Number.isFinite(capitalBottom) || !Number.isFinite(capitalInner)) return undefined
  if (Math.abs(bottom(-1) - capitalBottom) > 1e-3) return undefined
  if (Math.abs(capital(-1, capitalBottom) - capitalInner) > 1e-3) return undefined

  const z = (s.z0 + s.z1) / 2
  if (Math.abs(z - rib) > 0.01) return undefined
  const depth = Math.min(s.z1 - s.z0, left.z1 - left.z0, right.z1 - right.z0)
  return { z, post: right.at, soffit: s.y, capitalInner, capitalBottom, depth }
}

const smooth = (edge: number, x: number) => {
  const t = Math.min(1, Math.max(0, x / edge))
  return t * t * (3 - 2 * t)
}

/** Patchy rub along each underside arris, 0..1 from seat to seat: value
 * noise, so the light edge breaks up instead of reading as a drawn line. */
function arrisWear(seed: number, segments: number) {
  const random = generator(seed), knots = Array.from({ length: 8 }, () => random())
  return Array.from({ length: segments + 1 }, (_, k) => {
    const at = k / segments * (knots.length - 1), i = Math.min(Math.floor(at), knots.length - 2)
    const t = smooth(1, at - i)
    return knots[i] + (knots[i + 1] - knots[i]) * t
  })
}

/** Angle on a profile circle of radius `r`, from where it meets the post at
 * share 0 to where it meets the beam at share 1. Measured from the
 * horizontal through the arc centre; 0 points at the post. */
export function sweepAngle(r: number, share: number) {
  const foot = Math.acos(KNEE_BRACE.centre / r)
  return foot + share * (Math.PI / 2 - 2 * foot)
}

/** Hall-space point of the right-hand brace. `rho` is out from the intrados,
 * `zeta` across the corridor axis. */
export function bracePoint(bay: BraceBay, rho: number, zeta: number, share: number) {
  const r = KNEE_BRACE.inner + rho, phi = sweepAngle(r, share), c = KNEE_BRACE.centre
  return {
    position: [bay.post - c + r * Math.cos(phi), bay.soffit - c + r * Math.sin(phi), bay.z + zeta] as const,
    phi,
  }
}

type P2 = readonly [number, number]
interface Face {
  /** Start and end of the face in profile space (rho, zeta). `sunk` points
   * move into the recess by its depth at that ring. */
  a: P2; b: P2; sunkA: boolean; sunkB: boolean
  /** Profile normals at each end. A bevel blends its neighbours' normals
   * so it shades round and catches the light. */
  na: P2; nb: P2
  tint: number
  /** Faces across zeta take u from rho, the others from zeta. */
  across: boolean
}

function profile(depth: number, wear: readonly [number, number]): Face[] {
  const { thickness, bevel: b, margin: m, slope: c } = KNEE_BRACE
  const w = KNEE_BRACE.outer - KNEE_BRACE.inner, h = thickness / 2
  const len = Math.hypot(depth, c) || 1
  const faces: Face[] = []
  const add = (a: P2, b2: P2, na: P2, nb: P2, tint: number, across: boolean, sunkA = false, sunkB = false) =>
    faces.push({ a, b: b2, na, nb, tint, across, sunkA, sunkB })
  add([0, -h + b], [0, h - b], [-1, 0], [-1, 0], 0.8, false) // intrados, seen from below
  for (const [s, worn] of [[1, wear[0]], [-1, wear[1]]] as const) {
    // Walk each side face from the intrados out to the extrados.
    const face: [P2, P2, P2, P2, number, boolean, boolean, boolean][] = [
      [[0, s * (h - b)], [b, s * h], [-1, 0], [0, s], 1.15 + 0.35 * worn, false, false, false], // worn arris
      [[b, s * h], [m, s * h], [0, s], [0, s], 0.95, true, false, false],
      [[m, s * h], [m + c, s * h], [depth / len, s * c / len], [depth / len, s * c / len], 0.62, true, false, true],
      [[m + c, s * h], [w - m - c, s * h], [0, s], [0, s], 0.4, true, true, true], // dark recessed centre
      [[w - m - c, s * h], [w - m, s * h], [-depth / len, s * c / len], [-depth / len, s * c / len], 0.62, true, true, false],
      [[w - m, s * h], [w - b, s * h], [0, s], [0, s], 0.95, true, false, false],
      [[w - b, s * h], [w, s * (h - b)], [0, s], [1, 0], 1.05, false, false, false],
    ]
    for (const [a, b2, na, nb, tint, across, sa, sb] of face) add(a, b2, na, nb, tint, across, sa, sb)
  }
  add([w, h - b], [w, -h + b], [1, 0], [1, 0], 0.6, false) // extrados, into the soot of the corner
  return faces
}

/** Both braces as one batch: the right-hand one, then its mirror image. */
export function buildKneeBraces(bay: BraceBay): Sheet {
  const sheet: Sheet = { position: [], normal: [], uv: [], color: [], index: [] }
  const { position, normal, uv, color, index } = sheet
  const { segments, recess, stop, inner } = KNEE_BRACE
  const w = KNEE_BRACE.outer - inner, h = KNEE_BRACE.thickness / 2

  function triangle(i: number, j: number, k: number) {
    const v = (n: number, a: number) => position[3 * n + a]
    const e1 = [0, 1, 2].map(a => v(j, a) - v(i, a)), e2 = [0, 1, 2].map(a => v(k, a) - v(i, a))
    const cross = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
    let facing = 0
    for (const n of [i, j, k]) for (let a = 0; a < 3; a++) facing += cross[a] * normal[3 * n + a]
    index.push(...(facing < 0 ? [i, k, j] : [i, j, k]))
  }

  const rings: number[] = []
  const front = arrisWear(23, segments), back = arrisWear(35, segments)
  for (let k = 0; k <= segments; k++) {
    const share = k / segments
    const sunk = recess * smooth(stop, share) * smooth(stop, 1 - share)
    // Soot and dust settle where the brace meets the post and beam.
    const grime = 0.78 + 0.22 * smooth(0.1, Math.min(share, 1 - share))
    rings.push(position.length / 3)
    for (const f of profile(sunk, [front[k], back[k]])) {
      for (const [p, n, down] of [[f.a, f.na, f.sunkA], [f.b, f.nb, f.sunkB]] as const) {
        const zeta = down ? p[1] - Math.sign(p[1]) * sunk : p[1]
        const { position: at, phi } = bracePoint(bay, p[0], zeta, share)
        const r = inner + p[0]
        const length = Math.hypot(n[0], n[1])
        position.push(...at)
        normal.push(n[0] / length * Math.cos(phi), n[0] / length * Math.sin(phi), n[1] / length)
        // Metres, grain along the sweep, measured from the crown.
        uv.push(f.across ? p[0] : zeta, r * (phi - Math.PI / 4))
        const tint = f.tint * grime
        color.push(tint, tint, tint)
      }
    }
  }
  const perRing = (position.length / 3 - rings[0]) / rings.length
  for (let k = 0; k < segments; k++) {
    for (let f = 0; f < perRing; f += 2) {
      const a = rings[k] + f, b = a + 1, c = rings[k + 1] + f, d = c + 1
      triangle(a, b, c)
      triangle(b, d, c)
    }
  }

  // Oak pegs through each seat, proud of both faces and set in the recess
  // where it eases out, so they sit below the groove's lip.
  const pegs = new Builder(generator(2350))
  pegs.sheets.set('wood', sheet)
  for (const share of [0.1, 0.9]) {
    const { position: [x, y] } = bracePoint(bay, w / 2, 0, share)
    for (const s of [-1, 1]) pegs.box('wood', [x, y, bay.z + s * (h - 0.0035)], [0.022, 0.022, 0.017], 0.004, 0.62)
  }

  // The left-hand brace is the mirror image, scrubbed a shade darker and
  // cut from a different part of the log.
  const count = position.length / 3, triangles = index.length
  for (let i = 0; i < count; i++) {
    position.push(-position[3 * i], position[3 * i + 1], position[3 * i + 2])
    normal.push(-normal[3 * i], normal[3 * i + 1], normal[3 * i + 2])
    uv.push(-uv[2 * i] + 0.37, uv[2 * i + 1] + 1.9)
    for (let a = 0; a < 3; a++) color.push(color[3 * i + a] * 0.93)
  }
  for (let t = 0; t < triangles; t += 3) index.push(index[t] + count, index[t + 2] + count, index[t + 1] + count)
  return sheet
}

/** Distances that decide whether the pair can go up in this bay. */
export function braceClearances(sheet: Sheet, bay: BraceBay) {
  const { position } = sheet
  let capital = Infinity, pipes = Infinity, camera = Infinity, lowest = Infinity, reach = 0
  let past = 0, foot = [Infinity, -Infinity], head = [Infinity, -Infinity], depth = 0
  const cam = FIXTURES.camera
  for (let i = 0; i < position.length; i += 3) {
    const x = position[i], y = position[i + 1], z = position[i + 2], ax = Math.abs(x)
    // Outward from the capital box: aisle side of it, or below it.
    const dx = Math.max(bay.capitalInner - ax, 0), dy = Math.max(bay.capitalBottom - y, 0)
    capital = Math.min(capital, Math.hypot(dx, dy))
    if (x > 0) for (const p of FIXTURES.pipes) pipes = Math.min(pipes, Math.hypot(x - p.x, y - p.y) - p.radius)
    const cx = Math.max(cam.x0 - x, x - cam.x1, 0), cy = Math.max(cam.y0 - y, y - cam.y1, 0)
    const cz = Math.max(cam.z0 - z, z - cam.z1, 0)
    camera = Math.min(camera, Math.hypot(cx, cy, cz))
    lowest = Math.min(lowest, y)
    reach = Math.max(reach, bay.post - ax)
    past = Math.max(past, ax - bay.post, y - bay.soffit)
    depth = Math.max(depth, 2 * Math.abs(z - bay.z))
    if (Math.abs(ax - bay.post) < 1e-6) foot = [Math.min(foot[0], y), Math.max(foot[1], y)]
    if (Math.abs(y - bay.soffit) < 1e-6) head = [Math.min(head[0], ax), Math.max(head[1], ax)]
  }
  return { capital, pipes, camera, lowest, reach, past, depth, foot, head }
}

/** The pair seats flat on both members and keeps clear of everything else. */
export function bracesFit(sheet: Sheet, bay: BraceBay) {
  const c = braceClearances(sheet, bay)
  return c.capital >= FIXTURES.gap && c.pipes >= FIXTURES.gap && c.camera >= FIXTURES.cameraGap &&
    c.past <= 1e-6 && c.depth <= bay.depth - 0.02 &&
    c.foot[1] < bay.capitalBottom && c.foot[1] - c.foot[0] > 0.2 &&
    c.head[1] < bay.capitalInner && c.head[1] - c.head[0] > 0.2
}
