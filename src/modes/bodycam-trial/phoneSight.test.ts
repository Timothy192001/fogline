import assert from 'node:assert/strict'
import { DOORS, FOOTPRINT, HALL, buildAsylum, generator, type Sheet } from './asylum.ts'
import {
  RANGE_DEFAULTS, buildSightRanges, clipRun, createRuns, phoneSightEnabled, selectRuns,
  type Runs, type SightRanges, type Vec3,
} from './phoneSight.ts'

// Brute force, independent of the module: closed segment from-to against
// every triangle, both faces, edges and corners included. Three's own test is
// stricter (it may cull back faces and drops exactly parallel rays), so any
// triangle three can hit is in this set.
function segmentHits(sheet: Sheet, from: Vec3, to: Vec3, only?: Runs): number[] {
  const p = sheet.position, index = sheet.index
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z
  const hits: number[] = []
  const test = (t: number) => {
    const a = 3 * index[t], b = 3 * index[t + 1], c = 3 * index[t + 2]
    const e1x = p[b] - p[a], e1y = p[b + 1] - p[a + 1], e1z = p[b + 2] - p[a + 2]
    const e2x = p[c] - p[a], e2y = p[c + 1] - p[a + 1], e2z = p[c + 2] - p[a + 2]
    const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x
    const det = e1x * hx + e1y * hy + e1z * hz
    if (det === 0) return
    const sx = from.x - p[a], sy = from.y - p[a + 1], sz = from.z - p[a + 2]
    const u = (sx * hx + sy * hy + sz * hz) / det
    const slack = 1e-9 // generous on edges: a grazing hit must never be lost
    if (u < -slack || u > 1 + slack) return
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x
    const v = (dx * qx + dy * qy + dz * qz) / det
    if (v < -slack || u + v > 1 + slack) return
    const along = (e2x * qx + e2y * qy + e2z * qz) / det
    if (along >= -slack && along <= 1 + slack) hits.push(t)
  }
  if (only) {
    for (let r = 0; r < only.length; r++) {
      for (let t = only.start[r]; t < only.start[r] + only.count[r]; t += 3) test(t)
    }
  } else {
    for (let t = 0; t < index.length; t += 3) test(t)
  }
  return hits
}

function covered(runs: Runs, t: number) {
  for (let r = 0; r < runs.length; r++) {
    if (t >= runs.start[r] && t < runs.start[r] + runs.count[r]) return true
  }
  return false
}

// --- structure of the ranges on the real hall -----------------------------

const sheets = [...buildAsylum()]
const built = sheets.map(([surface, sheet]) => {
  const ranges = buildSightRanges(sheet.position, sheet.index)
  if (!ranges) throw new Error(`${surface} should be supported`)
  return { surface, sheet, ranges }
})

for (const { surface, sheet, ranges } of built) {
  const { start, bounds, blockStart, blockBounds, indexCount } = ranges
  const count = start.length - 1
  assert.equal(indexCount, sheet.index.length)
  assert.equal(bounds.length, 6 * count)
  assert.equal(start[0], 0)
  assert.equal(start[count], indexCount, `${surface} ranges tile the whole index`)
  for (let r = 0; r < count; r++) {
    const n = start[r + 1] - start[r]
    assert.ok(n > 0 && n % 3 === 0 && n / 3 <= RANGE_DEFAULTS.maxTriangles, `${surface} range ${r} holds whole triangles`)
    for (let i = start[r]; i < start[r + 1]; i++) {
      const v = sheet.index[i]
      for (let k = 0; k < 3; k++) {
        const c = sheet.position[3 * v + k]
        assert.ok(c >= bounds[6 * r + k] && c <= bounds[6 * r + k + 3], `${surface} range ${r} holds its corners`)
      }
    }
  }
  assert.equal(blockStart[0], 0)
  assert.equal(blockStart[blockStart.length - 1], count)
  for (let b = 0; b + 1 < blockStart.length; b++) {
    assert.ok(blockStart[b + 1] - blockStart[b] <= RANGE_DEFAULTS.blockSize)
    for (let r = blockStart[b]; r < blockStart[b + 1]; r++) {
      for (let k = 0; k < 3; k++) {
        assert.ok(blockBounds[6 * b + k] <= bounds[6 * r + k] && blockBounds[6 * b + k + 3] >= bounds[6 * r + k + 3])
      }
    }
  }
}
// The detailed surfaces really do split into many small pieces.
for (const surface of ['wall', 'wood', 'iron']) {
  const ranges = built.find(b => b.surface === surface)!.ranges
  assert.ok(ranges.start.length - 1 > 100, `${surface} splits into many ranges`)
}

// --- seeded hall rays against brute force ---------------------------------

const random = generator(0x5ee1)
const between = (a: number, b: number) => a + (b - a) * random()
interface Probe { kind: string; from: Vec3; to: Vec3 }
const probes: Probe[] = []

function eye(): Vec3 {
  return { x: between(-FOOTPRINT.x, FOOTPRINT.x), y: between(1.15, 1.7), z: between(FOOTPRINT.far, FOOTPRINT.near) }
}
// The HUD's probe: from the near plane to 5 cm short of the anchor.
function sight(kind: string, start: Vec3, target: Vec3, near = 0.035, short = 0.05) {
  const dx = target.x - start.x, dy = target.y - start.y, dz = target.z - start.z
  const length = Math.hypot(dx, dy, dz)
  const at = (t: number) => ({ x: start.x + dx * t / length, y: start.y + dy * t / length, z: start.z + dz * t / length })
  probes.push({ kind, from: at(near), to: at(Math.max(near, length - short)) })
}

for (let i = 0; i < 260; i++) {
  // Chest and head anchors in the hall, in the wing past the doors, and in
  // the side room behind the ajar door.
  const where = random()
  const target = where < 0.55
    ? { x: between(-2, 2), y: between(0.9, 1.75), z: between(HALL.far, HALL.near) }
    : where < 0.8
      ? { x: between(-2, 2), y: between(0.9, 1.75), z: between(HALL.end + 0.5, HALL.far) }
      : { x: between(-4.5, -2.4), y: between(0.9, 1.75), z: between(-5, -2.8) }
  sight('hall', eye(), target)
}

// Aim exactly at an edge, a corner or a face of a random triangle and stop
// right on it, short of it, or past it. These are the hits that only just
// count, and the boxes are tightest around them.
const all = built.map(b => b.sheet)
for (let i = 0; i < 260; i++) {
  const sheet = all[Math.floor(random() * all.length)]
  const t = 3 * Math.floor(random() * (sheet.index.length / 3))
  const corner = (k: number) => {
    const v = 3 * sheet.index[t + k]
    return { x: sheet.position[v], y: sheet.position[v + 1], z: sheet.position[v + 2] }
  }
  const a = corner(0), b = corner(1), c = corner(2)
  const s = random(), pick = random()
  const target = pick < 0.4
    ? { x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s, z: a.z + (b.z - a.z) * s } // on an edge
    : pick < 0.6 ? [a, b, c][Math.floor(3 * s)] // a corner
      : { x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3, z: (a.z + b.z + c.z) / 3 }
  const end = random()
  sight('grazing', eye(), target, 0.035, end < 0.4 ? 0 : end < 0.7 ? 0.004 : -0.3)
}

// Short probes: a figure at arm's length, or a ray starting right at a wall.
for (let i = 0; i < 160; i++) {
  const from = { x: between(-2.3, 2.3), y: between(0, HALL.height), z: between(HALL.end, HALL.near) }
  const length = between(0.002, 0.35)
  const yaw = random() * 2 * Math.PI, pitch = between(-1.2, 1.2)
  const axis = random() < 0.3 // exactly axis-aligned, so a slab has zero width
  const d = axis ? [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1]][i % 5]
    : [Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw)]
  probes.push({ kind: 'short', from, to: { x: from.x + d[0] * length, y: from.y + d[1] * length, z: from.z + d[2] * length } })
}
// Lying in the plane of the inner wall face and the floor, along the hall.
for (const z of [-6, -2, 1, 3.9]) {
  probes.push({ kind: 'short', from: { x: -HALL.wall, y: 1.6, z }, to: { x: -HALL.wall, y: 1.6, z: z - 0.25 } })
  probes.push({ kind: 'short', from: { x: 0.3, y: 0, z }, to: { x: 0.3, y: 0, z: z + 0.2 } })
}
// Degenerate: a point.
probes.push({ kind: 'short', from: { x: -2.25, y: 1, z: -2 }, to: { x: -2.25, y: 1, z: -2 } })

const totals = new Map<string, { brute: number; candidates: number; hits: number; probes: number }>()
const runs = createRuns()
let missed = 0
for (const probe of probes) {
  const tally = totals.get(probe.kind) ?? { brute: 0, candidates: 0, hits: 0, probes: 0 }
  totals.set(probe.kind, tally)
  tally.probes++
  for (const { sheet, ranges } of built) {
    const hits = segmentHits(sheet, probe.from, probe.to)
    selectRuns(ranges, probe.from, probe.to, runs)
    tally.brute += sheet.index.length / 3
    tally.candidates += runs.triangles
    tally.hits += hits.length
    for (const t of hits) if (!covered(runs, t)) missed++
    // The production gap setting only ever adds triangles.
    const joined = selectRuns(ranges, probe.from, probe.to, createRuns(), 4)
    assert.ok(joined.triangles >= runs.triangles && joined.length <= runs.length)
    for (const t of hits) assert.ok(covered(joined, t))
    // Windows are ascending and disjoint.
    for (let r = 1; r < runs.length; r++) assert.ok(runs.start[r] >= runs.start[r - 1] + runs.count[r - 1])
  }
}
assert.equal(missed, 0, 'no triangle the segment touches is ever skipped')

let brute = 0, candidates = 0
for (const [kind, t] of totals) {
  brute += t.brute
  candidates += t.candidates
  assert.ok(t.hits > 0, `${kind} probes include real hits`)
  // Every class of probe must benefit on its own, not just the average.
  assert.ok(t.candidates <= 0.5 * t.brute, `${kind}: ${t.candidates} of ${t.brute} triangles tested`)
}
assert.ok(candidates <= 0.5 * brute, `${candidates} of ${brute} triangles tested`)
assert.ok(totals.get('grazing')!.hits >= 200, 'most grazing probes really touch their triangle')

// --- the doorway: an exposed figure, then the same figure behind the jamb --

const door = DOORS.find(d => d.side === -1 && d.ajar > 0)!
const camera = { x: 1.5, y: 1.45, z: -1.2 }
function blocked(target: Vec3, accelerated: boolean) {
  return built.some(({ sheet, ranges }) => {
    const only = accelerated ? selectRuns(ranges, camera, target, createRuns(), 4) : undefined
    return segmentHits(sheet, camera, target, only).length > 0
  })
}
const exposed = { x: -2.6, y: 1.3, z: door.at + 0.1 }
const hidden = { x: -2.6, y: 1.3, z: door.at + door.width / 2 + 0.3 }
assert.equal(blocked(exposed, false), false, 'the figure in the doorway is in plain sight')
assert.equal(blocked(hidden, false), true, 'the jamb and wall hide it a step to the side')
for (let z = -5.2; z <= -2.4; z += 0.05) {
  for (const x of [-2.45, -2.6, -2.9, -3.3]) {
    const target = { x, y: 1.3, z }
    assert.equal(blocked(target, true), blocked(target, false), `same verdict at ${x}, ${z.toFixed(2)}`)
  }
}

// --- edge cases on hand-made data ---------------------------------------

const tri = buildSightRanges([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 2])!
const at = (x: number, y: number, z: number): Vec3 => ({ x, y, z })
assert.equal(selectRuns(tri, at(0.2, 0.2, 1), at(0.2, 0.2, 0)).triangles, 1, 'segment ending on the face')
assert.equal(selectRuns(tri, at(0.2, 0.2, 1), at(0.2, 0.2, 0.01)).triangles, 0, 'segment ending short of it')
assert.equal(selectRuns(tri, at(0.5, 0.5, 1), at(0.5, 0.5, -1)).triangles, 1, 'through the hypotenuse')
assert.equal(selectRuns(tri, at(2, 2, 1), at(2, 2, -1)).triangles, 0, 'well clear of it')
assert.equal(selectRuns(tri, at(0, 0, 0), at(0, 0, 0)).triangles, 1, 'a point on the corner')
assert.equal(selectRuns(tri, at(NaN, 0, 0), at(0, 0, 0)).triangles, 1, 'non-finite input tests everything')
assert.equal(selectRuns(tri, at(-Infinity, 0, 0), at(0, 0, 0)).length, 1)

// Two far-apart groups in one buffer split into separate ranges.
const pair = buildSightRanges([0, 0, 0, 0.1, 0, 0, 0, 0.1, 0, 5, 0, 0, 5.1, 0, 0, 5, 0.1, 0], [0, 1, 2, 3, 4, 5])!
assert.equal(pair.start.length - 1, 2)
const near5 = selectRuns(pair, at(5.02, 0.02, 1), at(5.02, 0.02, -1))
assert.deepEqual([near5.length, near5.start[0], near5.count[0]], [1, 3, 3])
// Neighbouring windows always coalesce.
const along = selectRuns(pair, at(0.02, 0.02, 0), at(5.02, 0.02, 0))
assert.deepEqual([along.length, along.start[0], along.count[0], along.triangles], [1, 0, 6, 2])
// With a miss between them: two windows, or one once the gap is joined.
const trio = buildSightRanges([0, 0, 0, 0.1, 0, 0, 0, 0.1, 0, 0, 9, 0, 0.1, 9, 0, 0, 9.1, 0,
  5, 0, 0, 5.1, 0, 0, 5, 0.1, 0], [0, 1, 2, 3, 4, 5, 6, 7, 8])!
const apart = selectRuns(trio, at(0.02, 0.02, 0), at(5.02, 0.02, 0))
assert.deepEqual([apart.length, apart.start[1], apart.triangles], [2, 6, 2])
const joined = selectRuns(trio, at(0.02, 0.02, 0), at(5.02, 0.02, 0), createRuns(), 1)
assert.deepEqual([joined.length, joined.start[0], joined.count[0], joined.triangles], [1, 0, 9, 3])
assert.equal(selectRuns(trio, at(0.02, 0.02, 0), at(5.02, 0.02, 0), createRuns(), 0.9).length, 2)

const empty = buildSightRanges([], [])!
assert.equal(empty.start.length - 1, 0)
assert.equal(selectRuns(empty, at(0, 0, 0), at(1, 1, 1)).length, 0)
assert.equal(selectRuns(empty, at(NaN, 0, 0), at(1, 1, 1)).length, 0)

assert.equal(buildSightRanges([0, 0, 0, 1, 0, 0], [0, 1]), null, 'partial triangle')
assert.equal(buildSightRanges([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 3]), null, 'index past the end')
assert.equal(buildSightRanges([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 1.5]), null, 'fractional index')
assert.equal(buildSightRanges([0, 0, NaN, 1, 0, 0, 0, 1, 0], [0, 1, 2]), null, 'NaN corner')
assert.equal(buildSightRanges([0, 0, 0, 1, 0], [0, 0, 0]), null, 'ragged positions')

const ranged = buildSightRanges(Array.from({ length: 30 }, (_, i) => i % 3 === 0 ? i * 0.001 : 0),
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1], { maxTriangles: 2, blockSize: 1 })!
assert.deepEqual([...ranged.start], [0, 6, 12])
assert.equal(ranged.blockStart.length - 1, 2)

const reused: SightRanges = tri
const recycled = createRuns()
selectRuns(pair, at(0.02, 0.02, 1), at(5.02, 0.02, -1), recycled)
selectRuns(reused, at(2, 2, 1), at(2, 2, -1), recycled)
assert.deepEqual([recycled.length, recycled.triangles], [0, 0], 'runs reset between probes')

assert.deepEqual(clipRun(0, 36, 0, Infinity), { start: 0, count: 36 })
assert.deepEqual(clipRun(30, 12, 0, 36), { start: 30, count: 6 })
assert.deepEqual(clipRun(30, 12, 33, 3), { start: 33, count: 3 })
assert.equal(clipRun(30, 12, 42, Infinity), null)
assert.equal(clipRun(30, 12, 0, 30), null)

assert.equal(phoneSightEnabled('', true), true)
assert.equal(phoneSightEnabled('', false), false)
assert.equal(phoneSightEnabled('?mode=bodycam-trial&phonesight=1', false), true)
assert.equal(phoneSightEnabled('?phonesight=on', false), true)
assert.equal(phoneSightEnabled('?phonesight=0', true), false)
assert.equal(phoneSightEnabled('?phonesight=off', true), false)
assert.equal(phoneSightEnabled('?phonesight=maybe', true), true)

console.log(`phoneSight: ${probes.length} probes, ${candidates} of ${brute} triangles tested ` +
  `(${(100 * candidates / brute).toFixed(1)}%), 0 missed`)
