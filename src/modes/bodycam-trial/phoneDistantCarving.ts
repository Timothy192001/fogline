// Distant detail for the Weathered stone figure on phones. Pure data, no
// three import, so node can check it against the real carving.
//
// The carving is one indexed mesh of about 12k triangles: closed lofts for
// the plinth, robe, sleeves, head, cross rails and a few dozen small ovals.
// Past a few metres on a phone most of those triangles are a pixel or less.
// Here the mesh is thinned by half-edge collapses ordered by a quadric error
// (Garland and Heckbert), so a removed vertex always folds onto a kept one.
// The light mesh is then a subset of the original vertices: positions,
// baked cavity colour, UVs and the full mesh's normals carry over unchanged,
// and only the triangles between them change. Each shell keeps a share of
// its triangles, so a finger or a rail of the cross can not vanish; sharp
// creases (the folded cuff and hem lips, the rail arrises) are held in
// place; and the colour term keeps the dark pleat grooves and orbits where
// they were. Fan centres and anything non-manifold never move.
//
// The controller further down owns the swap: full detail inside `near`,
// light past `far`, nothing between the two thresholds, the original put
// back on detach and only the derived data released.

export interface CarvingSource {
  /** xyz per vertex. */
  position: ArrayLike<number>
  /** Three vertex indices per triangle. */
  index: ArrayLike<number>
  /** Optional rgb per vertex (the baked cavity shading). */
  color?: ArrayLike<number>
}

export interface CarvingOptions {
  /** Fraction of the source triangles to keep at most. */
  ratio?: number
  /** Each connected shell keeps at least this fraction of its triangles. */
  shellKeep?: number
  /** Shells this small (in triangles) are left exactly as they are. */
  minShellTriangles?: number
  /** Metres of surface error that cost the same as a full unit colour step
   * across a removed vertex. Keeps cavity lines and pleat grooves. */
  colorScale?: number
  /** A collapse may not turn any remaining triangle further than this
   * (cosine between its normals before and after). */
  minNormalDot?: number
  /** A collapse may not leave a triangle thinner than this (1 is
   * equilateral), unless it was already thinner. */
  minQuality?: number
}

export const CARVING_DEFAULTS = {
  ratio: 0.55,
  shellKeep: 0.3,
  minShellTriangles: 24,
  colorScale: 0.01,
  minNormalDot: 0.35,
  minQuality: 0.06,
} as const

export interface CarvingLod {
  /** Source vertex for each light vertex, ascending. Gather every
   * per-vertex attribute (position, normal, colour, uv) through it. */
  vertices: Uint32Array
  /** Triangles of the light mesh, indexing `vertices`. Source order kept. */
  index: Uint32Array
  sourceTriangles: number
  triangles: number
  /** Connected shells in the source (and, by construction, in the result). */
  shells: number
  /** Collapses performed. */
  collapses: number
  /** Largest quadric cost accepted, m^2. For diagnostics only. */
  worstCost: number
}

/** A simplification that can be spread over frames. */
export interface CarvingJob {
  /** Does about `work` vertex pricings (a collapse prices its ring again).
   * True once finished. */
  step(work: number): boolean
  readonly done: boolean
  /** Available once done. */
  result(): CarvingLod
}

const EPS = 1e-12
/** Vertices with more faces than this are kept. */
const MAX_VALENCE = 16
/** Faces meeting with normals further apart than this (cosine) form a crease. */
const CREASE = 0.2
/** A crease holds as firmly as one face plane. */
const CREASE_WEIGHT = 1

/** Returns null for data the renderer would draw differently from what this
 * reads: a partial triangle, an out-of-range or fractional index, a
 * non-finite corner or a colour array of the wrong length. */
export function createCarvingJob(source: CarvingSource, options: CarvingOptions = {}): CarvingJob | null {
  const ratio = clamp(options.ratio ?? CARVING_DEFAULTS.ratio, 0, 1)
  const shellKeep = clamp(options.shellKeep ?? CARVING_DEFAULTS.shellKeep, 0, 1)
  const minShell = Math.max(0, Math.floor(options.minShellTriangles ?? CARVING_DEFAULTS.minShellTriangles))
  const colorScale = Math.max(0, options.colorScale ?? CARVING_DEFAULTS.colorScale)
  const minDot = clamp(options.minNormalDot ?? CARVING_DEFAULTS.minNormalDot, -1, 1)
  const minQuality = clamp(options.minQuality ?? CARVING_DEFAULTS.minQuality, 0, 1)

  const { position, index, color } = source
  if (position.length % 3 !== 0 || index.length % 3 !== 0) return null
  const V = position.length / 3, F = index.length / 3
  if (color && color.length !== position.length) return null
  const p = new Float64Array(position.length)
  for (let i = 0; i < p.length; i++) {
    const v = position[i]
    if (!Number.isFinite(v)) return null
    p[i] = v
  }
  const rgb = color ? Float64Array.from(color) : null
  if (rgb && !rgb.every(Number.isFinite)) return null

  const face = new Int32Array(3 * F)
  for (let i = 0; i < face.length; i++) {
    const v = index[i]
    if (!(Number.isInteger(v) && v >= 0 && v < V)) return null
    face[i] = v
  }

  // Triangles that already repeat a corner draw nothing. Keep them out of
  // every count, so the result never pretends to have removed them.
  const alive = new Uint8Array(F)
  let live = 0
  for (let f = 0; f < F; f++) {
    const a = face[3 * f], b = face[3 * f + 1], c = face[3 * f + 2]
    if (a !== b && b !== c && a !== c) { alive[f] = 1; live++ }
  }
  const sourceTriangles = live

  // Faces around each vertex. Lists may hold dead faces; readers skip them.
  const around: number[][] = Array.from({ length: V }, () => [])
  for (let f = 0; f < F; f++) {
    if (!alive[f]) continue
    for (let k = 0; k < 3; k++) around[face[3 * f + k]].push(f)
  }

  // Connected shells by shared vertices.
  const parent = new Int32Array(V)
  for (let i = 0; i < V; i++) parent[i] = i
  const root = (i: number) => {
    while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i] }
    return i
  }
  for (let f = 0; f < F; f++) {
    if (!alive[f]) continue
    const a = root(face[3 * f]), b = root(face[3 * f + 1]), c = root(face[3 * f + 2])
    parent[b] = a
    parent[root(c)] = a
  }
  const shellOf = new Int32Array(V).fill(-1)
  const shellFaces: number[] = []
  for (let f = 0; f < F; f++) {
    if (!alive[f]) continue
    const r = root(face[3 * f])
    if (shellOf[r] < 0) { shellOf[r] = shellFaces.length; shellFaces.push(0) }
    shellFaces[shellOf[r]]++
  }
  for (let i = 0; i < V; i++) shellOf[i] = shellOf[root(i)]
  const shells = shellFaces.length
  const shellAlive = Int32Array.from(shellFaces)
  const shellFloor = Int32Array.from(shellFaces, n => n <= minShell ? n : Math.max(4, Math.ceil(n * shellKeep)))

  // Unit face normals, zero for a sliver.
  const faceNormal = new Float64Array(3 * F)
  const n = [0, 0, 0]
  for (let f = 0; f < F; f++) {
    if (!alive[f] || normal(p, face[3 * f], face[3 * f + 1], face[3 * f + 2], n) < EPS) continue
    faceNormal[3 * f] = n[0]; faceNormal[3 * f + 1] = n[1]; faceNormal[3 * f + 2] = n[2]
  }

  // Edges used by one face are borders, by three or more are non-manifold.
  // Border vertices may only slide along their border; non-manifold ones
  // stay put. Edges between faces that meet at a sharp angle are creases:
  // the folded lip of a cuff or hem, the arris of a rail. Counted per
  // vertex, so each edge is seen from both its ends.
  const border = new Uint8Array(V), locked = new Uint8Array(V)
  const borderEdges = new Set<number>()
  const key = (a: number, b: number) => a < b ? a * V + b : b * V + a
  /** u, w, face: the planes to hold along borders and creases. */
  const held: number[] = []
  {
    const tally = new Int32Array(V), first = new Int32Array(V), second = new Int32Array(V), touched: number[] = []
    for (let u = 0; u < V; u++) {
      touched.length = 0
      for (const f of around[u]) {
        for (let k = 0; k < 3; k++) {
          const w = face[3 * f + k]
          if (w === u) continue
          if (!tally[w]) { touched.push(w); first[w] = f } else second[w] = f
          tally[w]++
        }
      }
      for (const w of touched) {
        if (tally[w] === 1) {
          border[u] = 1
          if (u < w) { borderEdges.add(key(u, w)); held.push(u, w, first[w]) }
        } else if (tally[w] > 2) locked[u] = 1
        else if (u < w) {
          const f = first[w], g = second[w]
          const dot = faceNormal[3 * f] * faceNormal[3 * g] + faceNormal[3 * f + 1] * faceNormal[3 * g + 1] +
            faceNormal[3 * f + 2] * faceNormal[3 * g + 2]
          if (dot < CREASE) held.push(u, w, f, u, w, g)
        }
        tally[w] = 0
      }
    }
  }
  const isBorderEdge = (a: number, b: number) => borderEdges.size > 0 && borderEdges.has(key(a, b))
  // Fan centres (the caps of each loft) stay where they are. Pricing every
  // spoke of a 96-way fan again after each nearby collapse would be
  // quadratic, and the caps sit against the plinth or inside the robe.
  for (let v = 0; v < V; v++) if (around[v].length > MAX_VALENCE) locked[v] = 1

  // Quadrics: a00 a01 a02 a11 a12 a22 b0 b1 b2 c. Each face plane counts
  // once, whatever its size. Area weighting would make the finely cut
  // fingers, clasp and cord cheap to flatten; with equal weights the cost
  // tracks how far the surface moves, in any part.
  const Q = new Float64Array(10 * V)
  const addPlane = (v: number, nx: number, ny: number, nz: number, d: number, w: number) => {
    const o = 10 * v
    Q[o] += w * nx * nx; Q[o + 1] += w * nx * ny; Q[o + 2] += w * nx * nz
    Q[o + 3] += w * ny * ny; Q[o + 4] += w * ny * nz; Q[o + 5] += w * nz * nz
    Q[o + 6] += w * nx * d; Q[o + 7] += w * ny * d; Q[o + 8] += w * nz * d
    Q[o + 9] += w * d * d
  }
  for (let f = 0; f < F; f++) {
    if (!alive[f]) continue
    const nx = faceNormal[3 * f], ny = faceNormal[3 * f + 1], nz = faceNormal[3 * f + 2]
    if (!nx && !ny && !nz) continue
    const a = face[3 * f]
    const d = -(nx * p[3 * a] + ny * p[3 * a + 1] + nz * p[3 * a + 2])
    for (let k = 0; k < 3; k++) addPlane(face[3 * f + k], nx, ny, nz, d, 1)
  }
  // A stiff plane through each held edge, at right angles to its face, so
  // the edge can slide along itself but not across. On a crease of two
  // nearly opposed faces (a thin, pressed fold) the face planes alone
  // would let the lip shrink back for free.
  for (let i = 0; i < held.length; i += 3) {
    const u = held[i], w = held[i + 1], f = held[i + 2]
    const fx = faceNormal[3 * f], fy = faceNormal[3 * f + 1], fz = faceNormal[3 * f + 2]
    const ex = p[3 * w] - p[3 * u], ey = p[3 * w + 1] - p[3 * u + 1], ez = p[3 * w + 2] - p[3 * u + 2]
    let mx = ey * fz - ez * fy, my = ez * fx - ex * fz, mz = ex * fy - ey * fx
    const len = Math.sqrt(mx * mx + my * my + mz * mz)
    if (len < EPS) continue
    mx /= len; my /= len; mz /= len
    const md = -(mx * p[3 * u] + my * p[3 * u + 1] + mz * p[3 * u + 2])
    const weight = isBorderEdge(u, w) ? 10 : CREASE_WEIGHT
    addPlane(u, mx, my, mz, md, weight)
    addPlane(w, mx, my, mz, md, weight)
  }

  // Scratch sets, stamped so they never need clearing.
  const mark = new Int32Array(V), seen = new Int32Array(V)
  let stamp = 0, seenStamp = 0
  const ring: number[] = [], shared: number[] = []

  function neighbours(u: number, out: number[]) {
    out.length = 0
    stamp++
    for (const f of around[u]) {
      if (!alive[f]) continue
      for (let k = 0; k < 3; k++) {
        const w = face[3 * f + k]
        if (w !== u && mark[w] !== stamp) { mark[w] = stamp; out.push(w) }
      }
    }
    return out
  }

  /** Faces around u in place, with dead ones dropped. */
  function tidy(u: number) {
    const list = around[u]
    let j = 0
    for (let i = 0; i < list.length; i++) if (alive[list[i]]) list[j++] = list[i]
    list.length = j
    return list
  }

  const before = [0, 0, 0], after = [0, 0, 0]
  const tri = new Float64Array(9)

  /** Faces around u, the weight of the shading and length terms. */
  function weightAround(u: number) {
    let weight = 0
    for (const f of around[u]) if (alive[f]) weight++
    return weight
  }

  /** Price of folding u onto v: the quadric distance, the shading the
   * collapse smears over u's faces, and a tiny preference for short edges
   * so flat regions thin out evenly. */
  function price(u: number, v: number, weight: number) {
    const vx = p[3 * v], vy = p[3 * v + 1], vz = p[3 * v + 2]
    const a = 10 * u, b = 10 * v
    const q0 = Q[a] + Q[b], q1 = Q[a + 1] + Q[b + 1], q2 = Q[a + 2] + Q[b + 2], q3 = Q[a + 3] + Q[b + 3]
    const q4 = Q[a + 4] + Q[b + 4], q5 = Q[a + 5] + Q[b + 5], q6 = Q[a + 6] + Q[b + 6]
    const q7 = Q[a + 7] + Q[b + 7], q8 = Q[a + 8] + Q[b + 8], q9 = Q[a + 9] + Q[b + 9]
    const quadric = q0 * vx * vx + 2 * q1 * vx * vy + 2 * q2 * vx * vz + q3 * vy * vy + 2 * q4 * vy * vz +
      q5 * vz * vz + 2 * (q6 * vx + q7 * vy + q8 * vz) + q9
    const dx = p[3 * u] - vx, dy = p[3 * u + 1] - vy, dz = p[3 * u + 2] - vz
    let shade = 0
    if (rgb) {
      const r = rgb[3 * u] - rgb[3 * v], g = rgb[3 * u + 1] - rgb[3 * v + 1], bl = rgb[3 * u + 2] - rgb[3 * v + 2]
      shade = r * r + g * g + bl * bl
    }
    return Math.max(0, quadric) + weight * (shade * colorScale * colorScale + 1e-3 * (dx * dx + dy * dy + dz * dz))
  }

  /** Whether u can fold onto v without tearing, pinching, flipping or
   * emptying a shell. */
  function valid(u: number, v: number): boolean {
    if (locked[u] || locked[v]) return false
    if (border[u] && !isBorderEdge(u, v)) return false
    // The faces on edge uv die. Their third corners are the only vertices
    // u and v may have in common, or the surface would pinch.
    shared.length = 0
    for (const f of around[u]) {
      if (!alive[f]) continue
      const a = face[3 * f], b = face[3 * f + 1], c = face[3 * f + 2]
      if (a === v || b === v || c === v) shared.push(a !== u && a !== v ? a : b !== u && b !== v ? b : c)
    }
    if (!shared.length) return false
    const s = shellOf[u]
    if (shellAlive[s] - shared.length < shellFloor[s]) return false
    neighbours(v, ring)
    const nearV = stamp
    seenStamp++
    let extra = 0
    for (const f of around[u]) {
      if (!alive[f]) continue
      for (let k = 0; k < 3; k++) {
        const w = face[3 * f + k]
        if (w === u || w === v || seen[w] === seenStamp) continue
        seen[w] = seenStamp
        if (mark[w] !== nearV) extra++
        else if (!shared.includes(w)) return false
      }
    }
    // v must keep a ring of at least three.
    if (ring.length - 1 + extra < 3) return false

    // No remaining face may flip, fold sharply or turn into a sliver.
    const vx = p[3 * v], vy = p[3 * v + 1], vz = p[3 * v + 2]
    for (const f of around[u]) {
      if (!alive[f]) continue
      const a = face[3 * f], b = face[3 * f + 1], c = face[3 * f + 2]
      if (a === v || b === v || c === v) continue
      corners(p, a, b, c, -1, 0, 0, 0, tri)
      const old = cornerNormal(tri, before)
      const oldQuality = cornerQuality(tri, old)
      corners(p, a, b, c, u, vx, vy, vz, tri)
      const now = cornerNormal(tri, after)
      if (now < EPS || old < EPS) return false
      if (before[0] * after[0] + before[1] * after[1] + before[2] * after[2] < minDot) return false
      const q = cornerQuality(tri, now)
      if (q < minQuality && q < oldQuality) return false
    }
    return true
  }

  // Min-heap of (cost, vertex, target, version). Stale entries are skipped.
  const version = new Int32Array(V)
  const heapCost: number[] = [], heapU: number[] = [], heapV: number[] = [], heapVer: number[] = []
  function push(c: number, u: number, v: number) {
    let i = heapCost.length
    heapCost.push(c); heapU.push(u); heapV.push(v); heapVer.push(version[u])
    while (i > 0) {
      const up = (i - 1) >> 1
      if (heapCost[up] <= c) break
      move(i, up)
      i = up
    }
    heapCost[i] = c; heapU[i] = u; heapV[i] = v; heapVer[i] = version[u]
  }
  function move(to: number, from: number) {
    heapCost[to] = heapCost[from]; heapU[to] = heapU[from]; heapV[to] = heapV[from]; heapVer[to] = heapVer[from]
  }
  function pop() {
    const last = heapCost.length - 1
    const top = { c: heapCost[0], u: heapU[0], v: heapV[0], ver: heapVer[0] }
    const c = heapCost[last], u = heapU[last], v = heapV[last], ver = heapVer[last]
    heapCost.pop(); heapU.pop(); heapV.pop(); heapVer.pop()
    if (last > 0) {
      let i = 0
      for (;;) {
        const l = 2 * i + 1, r = l + 1
        if (l >= last) break
        const m = r < last && heapCost[r] < heapCost[l] ? r : l
        if (heapCost[m] >= c) break
        move(i, m)
        i = m
      }
      heapCost[i] = c; heapU[i] = u; heapV[i] = v; heapVer[i] = ver
    }
    return top
  }

  // Price every way u can go, then check validity cheapest first: most
  // vertices settle on their first or second choice.
  const targets: number[] = [], candidates: number[] = [], prices: number[] = []
  function consider(u: number) {
    version[u]++
    if (locked[u] || !around[u].length) return
    neighbours(u, targets)
    const weight = weightAround(u)
    const count = targets.length
    for (let i = 0; i < count; i++) {
      candidates[i] = targets[i]
      prices[i] = locked[targets[i]] ? Infinity : price(u, targets[i], weight)
    }
    for (let tries = 0; tries < count; tries++) {
      let best = -1
      for (let i = 0; i < count; i++) if (prices[i] < Infinity && (best < 0 || prices[i] < prices[best])) best = i
      if (best < 0) return
      if (valid(u, candidates[best])) { push(prices[best], u, candidates[best]); return }
      prices[best] = Infinity
    }
  }

  const target = Math.min(live, Math.floor(sourceTriangles * ratio))
  let collapses = 0, worstCost = 0, done = false, lod: CarvingLod | null = null
  let seeded = 0

  /** Returns the vertices priced again. */
  function collapse(u: number, v: number) {
    for (const f of tidy(u)) {
      const o = 3 * f
      if (face[o] === v || face[o + 1] === v || face[o + 2] === v) {
        alive[f] = 0
        live--
        shellAlive[shellOf[u]]--
        continue
      }
      for (let k = 0; k < 3; k++) if (face[o + k] === u) face[o + k] = v
      around[v].push(f)
    }
    around[u].length = 0
    for (let k = 0; k < 10; k++) Q[10 * v + k] += Q[10 * u + k]
    version[u]++
    tidy(v)
    const near = neighbours(v, [])
    consider(v)
    for (const w of near) consider(w)
    return near.length + 1
  }

  function finish(): CarvingLod {
    const remap = new Int32Array(V).fill(-1)
    for (let f = 0; f < F; f++) {
      if (!alive[f]) continue
      for (let k = 0; k < 3; k++) remap[face[3 * f + k]] = 0
    }
    const kept: number[] = []
    for (let i = 0; i < V; i++) if (remap[i] === 0) { remap[i] = kept.length; kept.push(i) }
    const out = new Uint32Array(3 * live)
    let j = 0
    for (let f = 0; f < F; f++) {
      if (!alive[f]) continue
      for (let k = 0; k < 3; k++) out[j++] = remap[face[3 * f + k]]
    }
    return {
      vertices: Uint32Array.from(kept), index: out, sourceTriangles, triangles: live, shells, collapses, worstCost,
    }
  }

  const job: CarvingJob = {
    get done() { return done },
    step(budget: number) {
      if (done) return true
      // Work is counted in vertices priced.
      let left = Math.max(1, Math.floor(budget))
      while (left > 0 && seeded < V) { consider(seeded++); left-- }
      while (left > 0 && seeded === V && live > target && heapCost.length) {
        const { c, u, v, ver } = pop()
        if (ver !== version[u] || !around[u].length) continue
        left--
        // Neighbourhoods two rings away may have changed since this was
        // queued. Check it again, and requeue if it has become dearer
        // than the next in line.
        if (!valid(u, v)) { consider(u); continue }
        const now = price(u, v, weightAround(u))
        if (now > c && heapCost.length && now > heapCost[0]) { push(now, u, v); continue }
        left -= collapse(u, v)
        collapses++
        worstCost = Math.max(worstCost, now)
      }
      if (seeded === V && (live <= target || !heapCost.length)) {
        done = true
        lod = finish()
      }
      return done
    },
    result() {
      if (!lod) throw new Error('Carving job is still running')
      return lod
    },
  }
  return job
}

/** Runs a job to completion. Null for unreadable data, as createCarvingJob. */
export function simplifyCarving(source: CarvingSource, options?: CarvingOptions): CarvingLod | null {
  const job = createCarvingJob(source, options)
  if (!job) return null
  while (!job.step(4096)) { /* run */ }
  return job.result()
}

/** Copies one per-vertex attribute through the light mesh's vertex list. */
export function gatherVertices<T extends Float32Array | Float64Array | Uint8Array | Uint16Array | Uint32Array | Int8Array | Int16Array | Int32Array>(
  source: T, itemSize: number, vertices: Uint32Array, make: (length: number) => T): T {
  const out = make(vertices.length * itemSize)
  for (let i = 0; i < vertices.length; i++) {
    const from = vertices[i] * itemSize, to = i * itemSize
    for (let k = 0; k < itemSize; k++) out[to + k] = source[from + k]
  }
  return out
}

// --- Switching ---------------------------------------------------------

export type CarvingDetail = 'full' | 'light'

/** Metres from the camera to the nearest point of the figure's bounds. */
export const CARVING_RANGE = { far: 5, near: 4 } as const

/** Light only once past `far`, full again only inside `near`. Between the
 * two the current choice holds, so walking along the threshold never
 * flickers. Unknown distance means full detail. */
export function carvingDetail(current: CarvingDetail, distance: number,
  range: { far: number; near: number } = CARVING_RANGE): CarvingDetail {
  if (!Number.isFinite(distance)) return 'full'
  if (current === 'full') return distance > range.far ? 'light' : 'full'
  return distance < range.near ? 'full' : 'light'
}

/** Distance from a point to an axis-aligned box given as min xyz, max xyz.
 * Zero inside. */
export function distanceToBox(x: number, y: number, z: number, box: ArrayLike<number>): number {
  const dx = Math.max(box[0] - x, 0, x - box[3])
  const dy = Math.max(box[1] - y, 0, y - box[4])
  const dz = Math.max(box[2] - z, 0, z - box[5])
  return Math.hypot(dx, dy, dz)
}

/** Phones only. `?phonecarving=1` forces it on a desktop for comparison,
 * `?phonecarving=0` (or `&skip=phoneDistantCarving`) turns it off. */
export function phoneCarvingEnabled(search: string, coarse: boolean): boolean {
  const flag = new URLSearchParams(search).get('phonecarving')
  if (flag === '0' || flag === 'off') return false
  if (flag === '1' || flag === 'on') return true
  return coarse
}

/** What the controller needs from the scene. M is a mesh, G a geometry. */
export interface CarvingHost<M, G> {
  /** The figure, if one is in the scene. Called sparingly. */
  find(): M | null
  /** Still in the scene and drawn. */
  present(mesh: M): boolean
  geometry(mesh: M): G
  setGeometry(mesh: M, geometry: G): void
  /** Metres from the camera to the figure. */
  distance(mesh: M): number
  /** Starts building the light geometry for this original. Null if the
   * original can not be thinned safely (groups, morphs, bad data). */
  prepare(original: G): CarvingBuild<G> | null
  /** Frees derived data only. Never called with an original. */
  release(derived: G): void
  /** Triangles drawn by a geometry, for the stats. */
  triangles?(geometry: G): number
}

export interface CarvingBuild<G> {
  step(budget: number): boolean
  /** The light geometry, once step has returned true. */
  result(): G
}

export interface CarvingStats {
  detail: CarvingDetail | 'none'
  distance: number
  switches: number
  building: boolean
  ready: boolean
  /** Triangles of the original and of the light copy (0 until built). */
  fullTriangles: number
  lightTriangles: number
}

export interface CarvingControllerOptions {
  /** Frames between searches while no figure is tracked. */
  searchEvery?: number
  /** Collapses per frame while building. */
  budget?: number
  range?: { far: number; near: number }
}

interface Tracked<M, G> {
  mesh: M
  original: G
  build: CarvingBuild<G> | null
  light: G | null
  /** The original can not be thinned. Stay at full detail. */
  failed: boolean
  detail: CarvingDetail
}

/** Tracks one figure and swaps its geometry by distance. */
export class CarvingController<M, G> {
  readonly stats: CarvingStats = {
    detail: 'none', distance: Infinity, switches: 0, building: false, ready: false, fullTriangles: 0, lightTriangles: 0,
  }
  private readonly host: CarvingHost<M, G>
  private readonly searchEvery: number
  private readonly budget: number
  private readonly range: { far: number; near: number }
  private tracked: Tracked<M, G> | null = null
  private wait = 0
  private disposed = false

  constructor(host: CarvingHost<M, G>, options: CarvingControllerOptions = {}) {
    this.host = host
    this.searchEvery = Math.max(1, Math.floor(options.searchEvery ?? 15))
    this.budget = Math.max(1, Math.floor(options.budget ?? 600))
    this.range = options.range ?? CARVING_RANGE
  }

  /** Once per frame, before the draw. */
  update() {
    if (this.disposed) return
    const { host } = this
    let t = this.tracked
    if (t && !host.present(t.mesh)) {
      this.drop()
      t = null
    }
    if (t) {
      const now = host.geometry(t.mesh)
      if (now !== t.original && now !== t.light) {
        // The owner swapped in a geometry of its own. Leave it alone and
        // start again from that one.
        this.forget(t)
        t = this.adopt(t.mesh)
      }
    }
    if (!t) {
      if (this.wait > 0) { this.wait--; return }
      this.wait = this.searchEvery - 1
      const mesh = host.find()
      if (!mesh || !host.present(mesh)) return
      t = this.adopt(mesh)
    }

    if (!t.light && !t.failed) {
      if (!t.build) t.build = host.prepare(t.original)
      if (!t.build) t.failed = true
      else if (t.build.step(this.budget)) {
        t.light = t.build.result()
        t.build = null
        this.stats.lightTriangles = host.triangles?.(t.light) ?? 0
      }
    }
    const distance = host.distance(t.mesh)
    let next = carvingDetail(t.detail, distance, this.range)
    if (next === 'light' && !t.light) next = 'full'
    if (next !== t.detail) {
      host.setGeometry(t.mesh, next === 'light' ? t.light! : t.original)
      t.detail = next
      this.stats.switches++
    }
    this.stats.detail = t.detail
    this.stats.distance = distance
    this.stats.building = !!t.build
    this.stats.ready = !!t.light
  }

  /** The tracked figure's geometries, if any. */
  current(): { mesh: M; original: G; light: G | null; detail: CarvingDetail } | null {
    const t = this.tracked
    return t ? { mesh: t.mesh, original: t.original, light: t.light, detail: t.detail } : null
  }

  /** Puts the original back and frees the derived data. */
  dispose() {
    if (this.disposed) return
    this.drop()
    this.disposed = true
  }

  private adopt(mesh: M): Tracked<M, G> {
    const t: Tracked<M, G> = {
      mesh, original: this.host.geometry(mesh), build: null, light: null, failed: false, detail: 'full',
    }
    this.tracked = t
    this.stats.fullTriangles = this.host.triangles?.(t.original) ?? 0
    this.stats.lightTriangles = 0
    return t
  }

  /** The figure left the scene, or we are shutting down. */
  private drop() {
    const t = this.tracked
    if (!t) return
    if (this.host.geometry(t.mesh) === t.light) this.host.setGeometry(t.mesh, t.original)
    this.forget(t)
  }

  private forget(t: Tracked<M, G>) {
    if (t.light) this.host.release(t.light)
    t.light = null
    t.build = null
    this.tracked = null
    this.wait = 0
    Object.assign(this.stats, {
      detail: 'none', distance: Infinity, building: false, ready: false, fullTriangles: 0, lightTriangles: 0,
    })
  }
}

// --- Geometry helpers ----------------------------------------------------

function clamp(v: number, lo: number, hi: number) {
  return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo
}

/** Unit normal into out; returns twice the area. */
function normal(p: Float64Array, a: number, b: number, c: number, out: number[]) {
  const ax = p[3 * a], ay = p[3 * a + 1], az = p[3 * a + 2]
  const ex = p[3 * b] - ax, ey = p[3 * b + 1] - ay, ez = p[3 * b + 2] - az
  const fx = p[3 * c] - ax, fy = p[3 * c + 1] - ay, fz = p[3 * c + 2] - az
  return unit(ey * fz - ez * fy, ez * fx - ex * fz, ex * fy - ey * fx, out)
}

/** Copies a triangle's corners into t, with vertex u standing at (x, y, z).
 * Pass u = -1 for the triangle as it is. */
function corners(p: Float64Array, a: number, b: number, c: number, u: number,
  x: number, y: number, z: number, t: Float64Array) {
  for (let k = 0; k < 3; k++) {
    const i = k === 0 ? a : k === 1 ? b : c
    if (i === u) { t[3 * k] = x; t[3 * k + 1] = y; t[3 * k + 2] = z } else {
      t[3 * k] = p[3 * i]; t[3 * k + 1] = p[3 * i + 1]; t[3 * k + 2] = p[3 * i + 2]
    }
  }
}

/** Unit normal of the corners in t into out; returns twice the area. */
function cornerNormal(t: Float64Array, out: number[]) {
  const ex = t[3] - t[0], ey = t[4] - t[1], ez = t[5] - t[2]
  const fx = t[6] - t[0], fy = t[7] - t[1], fz = t[8] - t[2]
  return unit(ey * fz - ez * fy, ez * fx - ex * fz, ex * fy - ey * fx, out)
}

function unit(x: number, y: number, z: number, out: number[]) {
  const len = Math.sqrt(x * x + y * y + z * z)
  if (len < EPS) { out[0] = out[1] = out[2] = 0; return 0 }
  out[0] = x / len; out[1] = y / len; out[2] = z / len
  return len
}

/** 4 sqrt(3) area over the sum of squared edges of the corners in t:
 * 1 equilateral, 0 flat. twiceArea is |cross|, as cornerNormal returns. */
function cornerQuality(t: Float64Array, twiceArea: number) {
  let sum = 0
  for (let k = 0; k < 3; k++) {
    const j = (k + 1) % 3
    const dx = t[3 * k] - t[3 * j], dy = t[3 * k + 1] - t[3 * j + 1], dz = t[3 * k + 2] - t[3 * j + 2]
    sum += dx * dx + dy * dy + dz * dz
  }
  return sum > EPS ? 2 * Math.sqrt(3) * twiceArea / sum : 0
}
