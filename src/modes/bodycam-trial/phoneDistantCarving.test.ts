import assert from 'node:assert/strict'
import { carveFigure } from './stoneFigureModel.ts'
import type { Bay } from './stoneFigurePlacement.ts'
import {
  CARVING_DEFAULTS, CARVING_RANGE, CarvingController, carvingDetail, createCarvingJob, distanceToBox, gatherVertices,
  phoneCarvingEnabled, simplifyCarving, type CarvingBuild, type CarvingDetail, type CarvingHost, type CarvingLod,
} from './phoneDistantCarving.ts'

// The two bays stoneFigurePlacement.ts chooses between. The gallery one
// presses the relief flat against its wall.
const bays: Bay[] = [
  { name: 'Asylum corridor', x: 1.945, z: -4.55, wall: 2.25, path: 1.68 },
  { name: 'Asylum', x: 2.737, z: -8.34, wall: 2.93, path: 3 - 0.34 },
]

// --- Geometry checks ------------------------------------------------------

type Data = ReturnType<typeof carveFigure>

/** Shell id per vertex, by shared vertices. */
function shellsOf(index: ArrayLike<number>, vertices: number) {
  const parent = Array.from({ length: vertices }, (_, i) => i)
  const root = (i: number): number => parent[i] === i ? i : (parent[i] = root(parent[i]))
  for (let f = 0; f < index.length; f += 3) {
    parent[root(index[f + 1])] = root(index[f])
    parent[root(index[f + 2])] = root(index[f])
  }
  return Array.from({ length: vertices }, (_, i) => root(i))
}

/** Closest distance from p to triangle abc (Ericson, Real-Time Collision Detection 5.1.5). */
function pointTriangle(p: number[], a: number[], b: number[], c: number[]) {
  const sub = (u: number[], v: number[]) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]]
  const dot = (u: number[], v: number[]) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2]
  const at = (o: number[], d: number[], t: number) => [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t]
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a)
  const d1 = dot(ab, ap), d2 = dot(ac, ap)
  let q: number[]
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp)
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp)
  const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4
  if (d1 <= 0 && d2 <= 0) q = a
  else if (d3 >= 0 && d4 <= d3) q = b
  else if (vc <= 0 && d1 >= 0 && d3 <= 0) q = at(a, ab, d1 / (d1 - d3))
  else if (d6 >= 0 && d5 <= d6) q = c
  else if (vb <= 0 && d2 >= 0 && d6 <= 0) q = at(a, ac, d2 / (d2 - d6))
  else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) q = at(b, sub(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6)))
  else {
    const den = 1 / (va + vb + vc)
    q = at(at(a, ab, vb * den), ac, vc * den)
  }
  const d = sub(p, q)
  return Math.sqrt(dot(d, d))
}

/** Largest and mean distance from each source vertex to the light surface
 * of its own shell. Both meshes share these vertices, so this is the
 * furthest any point of the carving's surface moves at the swap. */
function deviation(data: Data, lod: CarvingLod) {
  const V = data.position.length / 3
  const shell = shellsOf(data.index, V)
  const point = (i: number) => [data.position[3 * i], data.position[3 * i + 1], data.position[3 * i + 2]]
  const byShell = new Map<number, number[][][]>()
  for (let f = 0; f < lod.index.length; f += 3) {
    const corners = [0, 1, 2].map(k => lod.vertices[lod.index[f + k]])
    const s = shell[corners[0]]
    if (!byShell.has(s)) byShell.set(s, [])
    byShell.get(s)!.push(corners.map(point))
  }
  let worst = 0, sum = 0
  for (let i = 0; i < V; i++) {
    const p = point(i)
    let best = Infinity
    for (const [a, b, c] of byShell.get(shell[i]) ?? []) best = Math.min(best, pointTriangle(p, a, b, c))
    worst = Math.max(worst, best)
    sum += best
  }
  return { worst, mean: sum / V }
}

for (const bay of bays) {
  const data = carveFigure(bay)
  const V = data.position.length / 3
  const started = performance.now()
  const lod = simplifyCarving(data)
  const elapsed = performance.now() - started
  if (!lod) throw new Error(`${bay.name}: the carving is unreadable`)
  const { vertices, index } = lod

  // At least 40% fewer triangles past the threshold, not a gutted figure.
  assert.equal(lod.sourceTriangles, data.index.length / 3)
  assert.equal(lod.triangles * 3, index.length)
  assert.ok(lod.triangles <= 0.6 * lod.sourceTriangles, `${bay.name}: ${lod.triangles} of ${lod.sourceTriangles}`)
  assert.ok(lod.triangles >= 0.5 * lod.sourceTriangles, `${bay.name}: not thinned below half`)
  assert.ok(elapsed < 3000, `${bay.name}: ${elapsed.toFixed(0)} ms`)

  // A subset of the original vertices, ascending, each one used.
  assert.ok(vertices.length < V)
  for (let i = 0; i < vertices.length; i++) {
    assert.ok(vertices[i] < V && (i === 0 || vertices[i] > vertices[i - 1]))
  }
  const used = new Uint8Array(vertices.length)
  for (let f = 0; f < index.length; f += 3) {
    const [a, b, c] = [index[f], index[f + 1], index[f + 2]]
    for (const v of [a, b, c]) {
      assert.ok(Number.isInteger(v) && v >= 0 && v < vertices.length)
      used[v] = 1
    }
    assert.ok(a !== b && b !== c && a !== c, 'no degenerate triangles')
  }
  assert.ok(used.every(Boolean))

  // Still closed and consistently wound: every directed edge once, and its
  // reverse once. No holes to see into, no face turned inside out.
  const edges = new Map<string, number>()
  for (let f = 0; f < index.length; f += 3) {
    for (let k = 0; k < 3; k++) {
      const e = `${index[f + k]}>${index[f + (k + 1) % 3]}`
      edges.set(e, (edges.get(e) ?? 0) + 1)
    }
  }
  for (const [e, n] of edges) {
    const [a, b] = e.split('>')
    assert.equal(n, 1, `${bay.name}: edge ${e} used once`)
    assert.equal(edges.get(`${b}>${a}`), 1, `${bay.name}: edge ${e} has a twin`)
  }

  // Every shell survives with its share: fingers, cord, clasp, each rail.
  const sourceShell = shellsOf(data.index, V)
  const sourceCount = new Map<number, number>(), lightCount = new Map<number, number>()
  for (let f = 0; f < data.index.length; f += 3) {
    const s = sourceShell[data.index[f]]
    sourceCount.set(s, (sourceCount.get(s) ?? 0) + 1)
  }
  for (let f = 0; f < index.length; f += 3) {
    const s = sourceShell[vertices[index[f]]]
    lightCount.set(s, (lightCount.get(s) ?? 0) + 1)
    assert.equal(sourceShell[vertices[index[f + 1]]], s)
    assert.equal(sourceShell[vertices[index[f + 2]]], s)
  }
  assert.equal(lod.shells, sourceCount.size)
  assert.equal(lightCount.size, sourceCount.size)
  for (const [s, n] of sourceCount) {
    const kept = lightCount.get(s) ?? 0
    if (n <= CARVING_DEFAULTS.minShellTriangles) assert.equal(kept, n)
    else assert.ok(kept >= Math.ceil(n * CARVING_DEFAULTS.shellKeep), `shell of ${n} kept ${kept}`)
  }

  // The outline at the swap. In the main bay the figure is measured in its
  // own frame: x across the wall, y up, z out of the wall.
  const box = (list: ArrayLike<number>, map = (i: number) => i) => {
    const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
    for (let i = 0; i < list.length; i++) {
      const v = map(i)
      for (let k = 0; k < 3; k++) {
        b[k] = Math.min(b[k], data.position[3 * v + k])
        b[k + 3] = Math.max(b[k + 3], data.position[3 * v + k])
      }
    }
    return b
  }
  const full = box({ length: V })
  const light = box(vertices, i => vertices[i])
  for (let k = 0; k < 6; k++) assert.ok(Math.abs(full[k] - light[k]) < 0.002, `${bay.name}: bound ${k}`)

  // Shape: no point of the full carving is more than 8 mm from the light
  // surface of its own part, and the typical point under a millimetre.
  // At the 4 m return that is under 0.002 rad, about a phone pixel through
  // the 95 degree chest camera; past 5 m less still.
  const { worst, mean } = deviation(data, lod)
  assert.ok(worst < 0.008, `${bay.name}: worst ${(worst * 1000).toFixed(1)} mm`)
  assert.ok(mean < 0.001, `${bay.name}: mean ${(mean * 1000).toFixed(2)} mm`)

  // The raised cross, the bowed head and the robe hem, part by part.
  let crossTip = 0, crossHigh = 0, headTop = 0, hand = 0, hemLow = Infinity, ridges = 0, grooves = 0
  for (const v of vertices) {
    const x = data.position[3 * v], y = data.position[3 * v + 1]
    if (y > 2.35 && x > 0.74) crossTip++
    if (x > 0.4) crossHigh = Math.max(crossHigh, y)
    if (Math.abs(x) < 0.25) headTop = Math.max(headTop, y)
    if (y > 2.16 && y < 2.28 && x > 0.44) hand++
    if (y > 0.25 && y < 1.2 && Math.abs(x) < 0.4 && sourceCount.get(sourceShell[v])! > 1000) hemLow = Math.min(hemLow, y)
    if (y > 1.4 && y < 2.1 && x > 0.25) {
      if (data.color[3 * v] > 0.55) ridges++
      if (data.color[3 * v] < 0.08) grooves++
    }
  }
  let sourceCrossHigh = 0, sourceHeadTop = 0, sourceHemLow = Infinity
  for (let v = 0; v < V; v++) {
    const x = data.position[3 * v], y = data.position[3 * v + 1]
    if (x > 0.4) sourceCrossHigh = Math.max(sourceCrossHigh, y)
    if (Math.abs(x) < 0.25) sourceHeadTop = Math.max(sourceHeadTop, y)
    if (y > 0.25 && y < 1.2 && Math.abs(x) < 0.4 && sourceCount.get(sourceShell[v])! > 1000) sourceHemLow = Math.min(sourceHemLow, y)
  }
  assert.ok(crossTip > 6, `${bay.name}: cross arm ${crossTip}`)
  assert.ok(Math.abs(crossHigh - sourceCrossHigh) < 0.002)
  assert.ok(Math.abs(headTop - sourceHeadTop) < 0.003)
  assert.ok(Math.abs(hemLow - sourceHemLow) < 0.003)
  assert.ok(hand > 25, `${bay.name}: fist ${hand}`)
  // Pleat crests and grooves keep their baked shading: only vertices go,
  // and the colour term holds on to the dark ones.
  assert.ok(ridges > 8 && grooves > 8, `${bay.name}: ridges ${ridges}, grooves ${grooves}`)

  // Attributes gather through the vertex list unchanged.
  const position = gatherVertices(Float32Array.from(data.position), 3, vertices, n => new Float32Array(n))
  const uv = gatherVertices(Float32Array.from(data.uv), 2, vertices, n => new Float32Array(n))
  assert.equal(position.length, vertices.length * 3)
  assert.equal(uv.length, vertices.length * 2)
  const last = vertices.length - 1
  assert.equal(position[3 * last + 1], Math.fround(data.position[3 * vertices[last] + 1]))
  assert.equal(uv[2 * last], Math.fround(data.uv[2 * vertices[last]]))

  // A job spread over frames reaches exactly the same result.
  const job = createCarvingJob(data)!
  let frames = 0, slowest = 0
  for (;;) {
    const t = performance.now()
    const done = job.step(400)
    slowest = Math.max(slowest, performance.now() - t)
    frames++
    if (done) break
    assert.throws(() => job.result())
  }
  assert.ok(frames > 5, 'spread over frames')
  assert.deepEqual(job.result().index, lod.index)
  assert.deepEqual(job.result().vertices, lod.vertices)
  assert.ok(job.step(400) && job.done)
}

// --- Bad input --------------------------------------------------------

const tetra = {
  position: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1],
  index: [0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3],
}
assert.equal(createCarvingJob({ ...tetra, index: [0, 1] }), null)
assert.equal(createCarvingJob({ ...tetra, index: [0, 1, 4] }), null)
assert.equal(createCarvingJob({ ...tetra, index: [0, 1, 1.5] }), null)
assert.equal(createCarvingJob({ ...tetra, position: [NaN, ...tetra.position.slice(1)] }), null)
assert.equal(createCarvingJob({ ...tetra, color: [1, 1, 1] }), null)
// Too small to thin: drawn exactly as it was.
const small = simplifyCarving(tetra)!
assert.equal(small.triangles, 4)
assert.deepEqual([...small.index], tetra.index)
assert.equal(simplifyCarving({ position: [], index: [] })!.triangles, 0)
// An open sheet keeps its border where it is.
{
  const n = 12, position: number[] = [], index: number[] = []
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) position.push(i / n, j / n, 0.002 * Math.sin(i + 2 * j))
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i
      index.push(a, a + 1, a + n + 2, a, a + n + 2, a + n + 1)
    }
  }
  const sheet = simplifyCarving({ position, index }, { ratio: 0.3 })!
  assert.ok(sheet.triangles <= 0.3 * 2 * n * n + 2)
  const kept = new Set(sheet.vertices)
  for (const corner of [0, n, n * (n + 1), (n + 1) * (n + 1) - 1]) assert.ok(kept.has(corner))
  for (const v of sheet.vertices) {
    const x = position[3 * v], y = position[3 * v + 1]
    assert.ok(x >= 0 && x <= 1 && y >= 0 && y <= 1)
  }
  // Area covered stays the unit square (border vertices only slide along it).
  let area = 0
  for (let f = 0; f < sheet.index.length; f += 3) {
    const [a, b, c] = [0, 1, 2].map(k => sheet.vertices[sheet.index[f + k]])
    area += ((position[3 * b] - position[3 * a]) * (position[3 * c + 1] - position[3 * a + 1]) -
      (position[3 * c] - position[3 * a]) * (position[3 * b + 1] - position[3 * a + 1])) / 2
  }
  assert.ok(Math.abs(area - 1) < 1e-9, `sheet area ${area}`)
}

// --- Switching --------------------------------------------------------

assert.deepEqual(CARVING_RANGE, { far: 5, near: 4 })
assert.equal(carvingDetail('full', 4.99), 'full')
assert.equal(carvingDetail('full', 5), 'full')
assert.equal(carvingDetail('full', 5.01), 'light')
assert.equal(carvingDetail('light', 4.01), 'light')
assert.equal(carvingDetail('light', 4), 'light')
assert.equal(carvingDetail('light', 3.99), 'full')
assert.equal(carvingDetail('light', NaN), 'full')
assert.equal(carvingDetail('light', Infinity), 'full')

// Walking up the corridor and back, swaying across both thresholds.
{
  let detail: CarvingDetail = 'full', switches = 0
  const walk: number[] = []
  for (let d = 9; d > 2; d -= 0.05) walk.push(d + 0.4 * Math.sin(d * 9))
  for (let d = 2; d < 9; d += 0.05) walk.push(d + 0.4 * Math.sin(d * 7))
  // Loitering right at each threshold.
  for (let i = 0; i < 200; i++) walk.push(4.5 + 0.45 * Math.sin(i * 0.7))
  const trace: string[] = []
  for (const d of walk) {
    const next = carvingDetail(detail, d)
    if (next !== detail) { switches++; trace.push(`${next}@${d.toFixed(2)}`) }
    detail = next
  }
  // Light on the way in from full, full once inside 4 m, light again past
  // 5 m on the way out, and nothing while loitering between 4.05 and 4.95 m
  // even with a 0.4 m sway either side of each threshold on the walk.
  assert.equal(switches, 3, trace.join(' '))
  assert.deepEqual(trace.map(t => t.split('@')[0]), ['light', 'full', 'light'])
  assert.equal(detail, 'light')
}

assert.equal(distanceToBox(0, 0, 0, [-1, -1, -1, 1, 1, 1]), 0)
assert.equal(distanceToBox(4, 0, 0, [-1, -1, -1, 1, 1, 1]), 3)
assert.equal(distanceToBox(4, 5, 0, [-1, -1, -1, 1, 1, 1]), 5)

assert.equal(phoneCarvingEnabled('', true), true)
assert.equal(phoneCarvingEnabled('', false), false)
assert.equal(phoneCarvingEnabled('?mode=bodycam-trial&phonecarving=1', false), true)
assert.equal(phoneCarvingEnabled('?phonecarving=on', false), true)
assert.equal(phoneCarvingEnabled('?phonecarving=0', true), false)
assert.equal(phoneCarvingEnabled('?phonecarving=off', true), false)

// --- The controller against the real carving ---------------------------

interface FakeGeometry { name: string; triangles: number; released: number; derived: boolean }
interface FakeMesh { geometry: FakeGeometry; attached: boolean }

function scenario(options: { thin?: boolean } = {}) {
  const data = carveFigure(bays[0])
  const original: FakeGeometry = { name: 'original', triangles: data.index.length / 3, released: 0, derived: false }
  const mesh: FakeMesh = { geometry: original, attached: false }
  const log = { finds: 0, prepares: 0, sets: [] as string[], released: [] as FakeGeometry[] }
  let distance = 12
  const host: CarvingHost<FakeMesh, FakeGeometry> = {
    find() { log.finds++; return mesh.attached ? mesh : null },
    present: m => m.attached,
    geometry: m => m.geometry,
    setGeometry(m, g) { m.geometry = g; log.sets.push(g.name) },
    distance: () => distance,
    prepare(g): CarvingBuild<FakeGeometry> | null {
      log.prepares++
      if (options.thin === false) return null
      assert.ok(!g.derived, 'built from an original, never from a copy')
      const job = createCarvingJob(data)!
      let made: FakeGeometry | null = null
      return {
        step: n => job.step(n),
        result: () => made ??= { name: 'light', triangles: job.result().triangles, released: 0, derived: true },
      }
    },
    release(g) {
      assert.ok(g.derived, 'only derived data is released')
      g.released++
      log.released.push(g)
    },
    triangles: g => g.triangles,
  }
  const controller = new CarvingController(host, { searchEvery: 10, budget: 800 })
  const frames = (n: number) => { for (let i = 0; i < n; i++) controller.update() }
  return { data, original, mesh, log, controller, frames, setDistance(d: number) { distance = d } }
}

// No figure (texture failure, blockout corridor, other bay): nothing at all.
{
  const s = scenario()
  s.frames(100)
  assert.equal(s.log.prepares, 0)
  assert.deepEqual(s.log.sets, [])
  assert.equal(s.log.finds, 10, 'searches are throttled')
  assert.equal(s.controller.stats.detail, 'none')
  s.controller.dispose()
  assert.equal(s.mesh.geometry, s.original)
}

// Arrives far away: full detail while the copy is built, then light.
{
  const s = scenario()
  s.mesh.attached = true
  s.frames(1)
  assert.equal(s.log.prepares, 1)
  assert.equal(s.mesh.geometry, s.original)
  assert.equal(s.controller.stats.detail, 'full')
  assert.ok(s.controller.stats.building)
  let frames = 1
  while (s.controller.stats.building) { s.frames(1); frames++ }
  assert.ok(frames > 2 && frames < 200, `built in ${frames} frames`)
  assert.equal(s.mesh.geometry.name, 'light')
  const light = s.mesh.geometry
  assert.ok(light.triangles <= 0.6 * s.original.triangles)
  assert.equal(s.controller.stats.fullTriangles, s.original.triangles)
  assert.equal(s.controller.stats.lightTriangles, light.triangles)
  assert.equal(s.log.prepares, 1)

  // Walk in: holds through 4-5 m, full inside 4 m, light again past 5 m.
  const sets = () => s.log.sets.length
  const before = sets()
  for (const d of [5.5, 4.9, 4.5, 4.1, 4.01]) { s.setDistance(d); s.frames(1) }
  assert.equal(sets(), before)
  s.setDistance(3.9); s.frames(1)
  assert.equal(s.mesh.geometry, s.original)
  for (const d of [4.2, 4.8, 5]) { s.setDistance(d); s.frames(1) }
  assert.equal(s.mesh.geometry, s.original)
  s.setDistance(5.2); s.frames(1)
  assert.equal(s.mesh.geometry, light, 'the cached copy, not a rebuild')
  assert.equal(s.log.prepares, 1)
  assert.deepEqual(s.log.sets, ['light', 'original', 'light'])

  // The figure goes (the hall is rebuilt): original back, copy freed once.
  s.mesh.attached = false
  s.frames(1)
  assert.equal(s.mesh.geometry, s.original)
  assert.deepEqual(s.log.released, [light])
  assert.equal(light.released, 1)
  assert.equal(s.original.released, 0)
  assert.equal(s.controller.stats.detail, 'none')
  s.frames(30)
  assert.equal(light.released, 1)

  // It comes back: found again by the next throttled search, rebuilt,
  // thinned again.
  s.mesh.attached = true
  s.frames(10)
  while (s.controller.stats.building) s.frames(1)
  assert.equal(s.log.prepares, 2)
  assert.equal(s.mesh.geometry.name, 'light')
  const second = s.mesh.geometry
  assert.notEqual(second, light)

  // Leaving the trial: original back, copy freed, then inert.
  s.controller.dispose()
  assert.equal(s.mesh.geometry, s.original)
  assert.equal(second.released, 1)
  s.controller.dispose()
  s.frames(5)
  assert.equal(second.released, 1)
  assert.equal(s.mesh.geometry, s.original)
}

// Close by: the copy is ready but never shown; disposal frees it.
{
  const s = scenario()
  s.mesh.attached = true
  s.setDistance(2)
  s.frames(200)
  assert.ok(s.controller.stats.ready)
  assert.deepEqual(s.log.sets, [])
  s.controller.dispose()
  assert.equal(s.log.released.length, 1)
  assert.equal(s.mesh.geometry, s.original)
}

// Between the thresholds on arrival: stays full until clearly past 5 m.
{
  const s = scenario()
  s.mesh.attached = true
  s.setDistance(4.6)
  s.frames(200)
  assert.equal(s.mesh.geometry, s.original)
  s.setDistance(5.3)
  s.frames(1)
  assert.equal(s.mesh.geometry.name, 'light')
}

// Removed while the copy is still being built: nothing to restore or free.
{
  const s = scenario()
  s.mesh.attached = true
  s.frames(2)
  assert.ok(s.controller.stats.building)
  s.mesh.attached = false
  s.frames(1)
  assert.deepEqual(s.log.sets, [])
  assert.deepEqual(s.log.released, [])
  assert.equal(s.controller.stats.detail, 'none')
}

// The owner swaps in a geometry of its own: hands off, start from that.
{
  const s = scenario()
  s.mesh.attached = true
  while (s.mesh.geometry === s.original) s.frames(1)
  const light = s.mesh.geometry
  const theirs: FakeGeometry = { name: 'theirs', triangles: 100, released: 0, derived: false }
  s.mesh.geometry = theirs
  s.setDistance(2)
  s.frames(1)
  assert.equal(s.mesh.geometry, theirs)
  assert.equal(light.released, 1)
  assert.equal(s.controller.stats.fullTriangles, 100)
}

// A geometry that can not be thinned: full detail, built once, no retries.
{
  const s = scenario({ thin: false })
  s.mesh.attached = true
  s.frames(50)
  assert.equal(s.log.prepares, 1)
  assert.deepEqual(s.log.sets, [])
  assert.equal(s.controller.stats.ready, false)
  s.controller.dispose()
  assert.deepEqual(s.log.released, [])
}
