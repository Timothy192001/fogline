import assert from 'node:assert/strict'
import { buildAsylum, DOORS, HALL } from './asylum.ts'
import { CONVERGENCE_RANGE, REST_AIM, closeBeamAim, viewedDepth } from './closeBeam.ts'
import { createConvergenceProbe } from './phoneConvergence.ts'
import type { Vec3 } from './phoneSight.ts'

function hall(offset = 0) {
  return [...buildAsylum()].map(([surface, sheet]) => ({
    surface,
    attributes: { position: {
      array: Float32Array.from(sheet.position, (n, i) => i % 3 === 0 ? n + offset : n),
      version: 0,
    } },
    index: { array: Uint32Array.from(sheet.index), version: 0 },
    drawRange: { start: 0, count: Infinity },
  }))
}

type Hall = ReturnType<typeof hall>
const probe = createConvergenceProbe()
const forward = { x: -1, y: 0, z: 0 }
const mount = { x: 0.145, y: -0.21, z: -0.24 }

// Looking left into the side rooms. Intersect independently by projecting
// each face onto YZ and interpolating X at the ray. Include both windings.
function sample(batches: Hall, eye: Vec3, culled: boolean) {
  const end = { ...eye, x: eye.x - CONVERGENCE_RANGE }
  const hits: { surface: string; face: number; depth: number }[] = []
  let tested = 0
  probe.beginFrame()
  for (const batch of batches) {
    const { surface, drawRange, index: { array: indices } } = batch
    const p = batch.attributes.position.array
    const exact = () => {
      const stop = Math.min(indices.length, drawRange.start + drawRange.count)
      for (let i = drawRange.start; i < stop; i += 3) {
        tested++
        const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3
        const by = p[b + 1] - p[a + 1], bz = p[b + 2] - p[a + 2]
        const cy = p[c + 1] - p[a + 1], cz = p[c + 2] - p[a + 2]
        const det = by * cz - bz * cy
        if (!det) continue
        const y = eye.y - p[a + 1], z = eye.z - p[a + 2]
        const u = (y * cz - z * cy) / det, v = (z * by - y * bz) / det
        if (u < 0 || v < 0 || u + v > 1) continue
        const x = p[a] + u * (p[b] - p[a]) + v * (p[c] - p[a])
        if (x <= eye.x && x >= end.x) hits.push({ surface, face: i / 3, depth: eye.x - x })
      }
    }
    if (culled && probe.prepare(batch)) probe.cast(batch, eye, end, exact)
    else exact()
    assert.deepEqual(drawRange, { start: 0, count: Infinity })
  }
  hits.sort((a, b) => a.depth - b.depth)
  const first = hits[0]
  const depth = viewedDepth(eye, forward, first && { ...eye, x: eye.x - first.depth })
  const aim = closeBeamAim(mount, depth) ?? REST_AIM
  return { hits, first, tested, aim }
}

function compare(batches: Hall, eye: Vec3) {
  const full = sample(batches, eye, false)
  const cut = sample(batches, eye, true)
  assert.deepEqual(cut.hits, full.hits, 'same ordered faces, depths and ties')
  assert.deepEqual(cut.aim, full.aim)
  if (full.first) {
    assert.ok(Math.abs(full.first.depth - cut.first.depth) <= 0.001)
    const travel = full.first.depth + mount.z
    const displacement = Math.hypot(mount.x + travel * cut.aim.x, mount.y + travel * cut.aim.y)
    if (full.first.depth >= 0.55 && full.first.depth <= 1) {
      assert.ok(displacement < 0.001, 'hotspot stays centred across the close jamb')
    }
  }
  return { first: cut.first, tested: cut.tested, total: full.tested }
}

const batches = hall()
const door = DOORS.find(d => d.side === -1 && !d.ajar)!
const open = DOORS.find(d => d.side === -1 && d.ajar)!
const latch = { x: -1.55, y: 0.97, z: door.at + door.width / 2 - 0.065 }
const edge = Math.fround(door.at + door.width / 2 - 0.01)

function approach() {
  let tested = 0, total = 0
  const trace = []
  for (let i = 0; i <= 48; i++) {
    const t = i / 48
    const point = { x: -0.15 - t * 1.4, y: 1.44 - t * 0.47, z: latch.z + 0.27 * (1 - t) }
    const result = compare(batches, point)
    trace.push(result.first)
    tested += result.tested
    total += result.total
  }
  return { trace, tested, total }
}

const cold = approach(), warm = approach()
assert.deepEqual(warm.trace, cold.trace)
assert.ok(warm.tested > 0 && warm.tested <= warm.total * 0.5)
assert.equal(compare(batches, latch).first.surface, 'iron')
assert.equal(compare(batches, { x: -1.4, y: 1.43, z: open.at + 0.25 }).first, undefined)
const grazing = [-1e-6, 0, 1e-6].map(dz => compare(batches, { ...latch, z: edge + dz }).first)
assert.ok(grazing.every(hit => hit.surface === 'wood'))
assert.ok(grazing[0].depth > grazing[2].depth, 'cross from recessed leaf onto the jamb')

// A replacement with the same batch names and counts must rebuild its boxes.
const replacement = hall(-0.3)
const reach = { ...latch, x: -HALL.wall + 1.9 }
assert.equal(compare(batches, reach).first.surface, 'iron')
for (let i = 0; i <= replacement.length; i++) assert.equal(compare(replacement, reach).first, undefined)
assert.equal(compare(replacement, latch).first.surface, 'iron')

// A partial draw must never grow, even if an exact call throws. Changes
// between installation and cast must go straight to the full draw.
const wood = batches.find(b => b.surface === 'wood')!
const end = { ...latch, x: latch.x - CONVERGENCE_RANGE }
const draw = wood.drawRange
draw.start = 3
draw.count = wood.index.array.length - 6
const original = { ...draw }
assert.ok(probe.prepare(wood))
const failure = new Error('exact failure')
let caught: unknown
try {
  probe.cast(wood, latch, end, () => {
    assert.ok(draw.start >= original.start && draw.start + draw.count <= original.start + original.count)
    assert.ok(draw.count < original.count)
    throw failure
  })
} catch (error) { caught = error }
assert.equal(caught, failure)
assert.deepEqual(draw, original)

function expectFull() {
  let calls = 0
  probe.cast(wood, latch, end, () => {
    calls++
    assert.deepEqual(draw, original)
  })
  assert.equal(calls, 1)
  assert.equal(probe.prepare(wood), false)
  probe.beginFrame()
  assert.ok(probe.prepare(wood))
}
wood.index.version++
expectFull()
wood.attributes.position.version++
expectFull()
wood.index = { ...wood.index }
expectFull()
wood.attributes.position.array = wood.attributes.position.array.slice()
expectFull()

// Two coincident faces separated by a distant triangle. Keep both in
// insertion order, and honour an existing draw that excludes the first.
const ties = {
  attributes: { position: { array: [-2, 0, 0, -2, 2, 0, -2, 0, 2, -7, 0, 0, -7, 2, 0, -7, 0, 2], version: 0 } },
  index: { array: [0, 1, 2, 3, 4, 5, 0, 1, 2], version: 0 },
  drawRange: { start: 0, count: Infinity },
}
probe.beginFrame()
assert.ok(probe.prepare(ties))
function windows(start: number) {
  ties.drawRange.start = start
  const seen: number[][] = []
  probe.cast(ties, latch, end, () => seen.push([ties.drawRange.start, ties.drawRange.count]))
  assert.deepEqual(ties.drawRange, { start, count: Infinity })
  return seen
}
assert.deepEqual(windows(0), [[0, 3], [6, 3]])
assert.deepEqual(windows(3), [[6, 3]])
assert.deepEqual(windows(1), [[1, Infinity]], 'misaligned draw uses the original triangle walk')

console.log(`phoneConvergence: warmed approach tested ${warm.tested} of ${warm.total} triangles`)
