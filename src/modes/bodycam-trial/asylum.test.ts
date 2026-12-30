import {
  asylumClear, asylumFloor, asylumRandom, bodyRadius, galleryY, moveAsylum, receptionZ, stair,
} from './asylumLayout.ts'
import { surfaceMaps, type Finish } from './asylumSurface.ts'
import assert from 'node:assert/strict'
import {
  Builder, DOORS, FOOTPRINT, HALL, LAMPS, buildAsylum, confine, decayNoise, flicker, generator, wallPanels,
  type Sheet,
} from './asylum.ts'

const point = (s: Sheet, i: number) => s.position.slice(i * 3, i * 3 + 3)
function* triangles(s: Sheet) {
  for (let i = 0; i < s.index.length; i += 3) yield s.index.slice(i, i + 3)
}
/** Signed volume: positive only if a closed shape is wound outwards. */
function volume(s: Sheet) {
  let sum = 0
  for (const t of triangles(s)) {
    const [a, b, c] = t.map(i => point(s, i))
    sum += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])
  }
  return sum / 6
}
/** Every face must point the way its normals say, or it is culled or unlit. */
function facing(s: Sheet) {
  let least = Infinity
  for (const t of triangles(s)) {
    const [a, b, c] = t.map(i => point(s, i))
    const u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i])
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
    const size = Math.hypot(...n)
    if (size < 1e-12) continue
    for (const i of t) least = Math.min(least, n.reduce((d, v, k) => d + v * s.normal[i * 3 + k], 0) / size)
  }
  return least
}

// Primitives: closed, outward, and still so once turned and moved.
{
  const plain = new Builder(generator(1))
  plain.box('iron', [3, 1, 2], [1, 2, 3])
  assert.ok(Math.abs(volume(plain.sheets.get('iron')!) - 6) < 1e-9)
  assert.ok(facing(plain.sheets.get('iron')!) > 0.999)

  const bevelled = new Builder(generator(1))
  bevelled.place([1, 2, 3], 0.7, () => bevelled.box('wood', [0, 0, 0], [1, 2, 3], 0.05), -0.4)
  const s = bevelled.sheets.get('wood')!
  assert.equal(s.index.length / 3, 44)
  assert.ok(volume(s) > 5.9 && volume(s) < 6)
  assert.ok(facing(s) > 0.5) // corners average three faces

  const pipe = new Builder(generator(1))
  pipe.tube('iron', [0, 0, 0], [0, 2, 0], 0.1)
  pipe.tube('iron', [0, 0, 0], [1, 0, 1], 0.1)
  assert.ok(facing(pipe.sheets.get('iron')!) > 0.9)
}

// The set: repeatable, well formed and affordable.
const set = buildAsylum()
assert.deepEqual(buildAsylum(), set)
assert.equal(set.size, 7)
let total = 0
for (const [name, s] of set) {
  const count = s.position.length / 3
  assert.equal(s.normal.length, count * 3, name)
  assert.equal(s.uv.length, count * 2, name)
  assert.equal(s.color.length, count * 3, name)
  assert.ok([s.position, s.normal, s.uv, s.color].every(list => list.every(Number.isFinite)), name)
  assert.ok(s.index.every(i => i >= 0 && i < count), name)
  assert.ok(facing(s) > 0.3, `${name} has a face turned inside out`)
  total += s.index.length / 3
}
assert.ok(total < 45000, `${total} triangles`)

// Nothing to walk through: the footprint is clear from shin to head height.
for (const [name, s] of set) {
  for (const t of triangles(s)) {
    const p = t.map(i => point(s, i))
    const span = (k: number) => [Math.min(...p.map(v => v[k])), Math.max(...p.map(v => v[k]))]
    const [x, y, z] = [span(0), span(1), span(2)]
    const inside = x[1] > -FOOTPRINT.x && x[0] < FOOTPRINT.x && y[1] > 0.08 && y[0] < 2
      && z[1] > FOOTPRINT.far && z[0] < FOOTPRINT.near
    assert.ok(!inside, `${name} stands in the way at ${p[0]}`)
  }
}

// Doorways cut their wall and leave the lintel. One that doesn't fit is ignored.
assert.deepEqual(wallPanels(0, 4, 3, [{ at: 2, width: 1, height: 2 }]), [
  { from: 0, to: 1.5, bottom: 0, top: 3 },
  { from: 1.5, to: 2.5, bottom: 2, top: 3 },
  { from: 2.5, to: 4, bottom: 0, top: 3 },
])
assert.deepEqual(wallPanels(0, 1, 3, [{ at: 1, width: 1, height: 2 }]), [{ from: 0, to: 1, bottom: 0, top: 3 }])
for (const lamp of LAMPS) {
  assert.ok(lamp.z < HALL.near && lamp.z > HALL.far)
  assert.ok(DOORS.every(d => d.side !== lamp.side || Math.abs(d.at - lamp.z) > d.width / 2 + 0.2))
}

// Walls take only the speed that runs into them.
{
  const p = { x: 2, z: 0 }, v = { x: 1, z: -1 }
  assert.equal(confine(p, v), true)
  assert.deepEqual([p, v], [{ x: FOOTPRINT.x, z: 0 }, { x: 0, z: -1 }])
  assert.equal(confine(p, v), false)
  const corner = { x: -9, z: -9 }, w = { x: -1, z: -1 }
  confine(corner, w)
  assert.deepEqual([corner, w], [{ x: -FOOTPRINT.x, z: FOOTPRINT.far }, { x: 0, z: 0 }])
}

// The bad lamp dims visibly but never strobes: at most three dips in any second.
{
  const dips: number[] = []
  let least = 1, dark = false
  for (let t = 0; t < 40; t += 1 / 240) {
    const level = flicker(t)
    assert.ok(level >= 0.25 && level <= 1)
    least = Math.min(least, level)
    if (level < 0.75 && !dark) dips.push(t)
    dark = level < 0.75
  }
  assert.ok(least < 0.5)
  assert.ok(dips.every((t, i) => !dips[i + 3] || dips[i + 3] - t > 1))
}

// Noise uses the full range and has no seam where it repeats.
{
  const side = 64, n = decayNoise(side)
  for (let c = 0; c < 3; c++) {
    let seam = 0, inner = 0
    const at = (x: number, y: number) => n[(y * side + x) * 4 + c]
    const all = Array.from({ length: side * side }, (_, i) => n[i * 4 + c])
    assert.equal(Math.min(...all), 0)
    assert.equal(Math.max(...all), 255)
    for (let y = 0; y < side; y++) {
      seam += Math.abs(at(side - 1, y) - at(0, y)) + Math.abs(at(y, side - 1) - at(y, 0))
      inner += Math.abs(at(31, y) - at(32, y)) + Math.abs(at(y, 31) - at(y, 32))
    }
    assert.ok(seam < inner * 2 + 64, `channel ${c}: ${seam} against ${inner}`)
  }
}

const close = (a: number, b: number) => Math.abs(a - b) < 1e-6
const origin = { x: 0, y: 0, z: 0 }
const a = asylumRandom(7), b = asylumRandom(7), c = asylumRandom(8)
for (let i = 0; i < 512; i++) {
  const value = a()
  assert.ok(value >= 0 && value < 1 && value === b() && value !== c(), 'repeatable independent unit random streams')
}

// A continuous world-space route from the original lane, through both
// existing door pairs, all the way to the new glazed ward doors.
const z = receptionZ
assert.ok(asylumClear(0, 0, 0))
for (const portal of [HALL.far, HALL.end]) {
  assert.ok(asylumClear(0, 0, portal))
  assert.ok(!asylumClear(0.8, 0, portal - 0.6), 'open leaf')
  const approach = moveAsylum({ x: -1.25, y: 0, z: portal + 1 }, 0, -4)
  assert.ok(approach.z > portal, 'solid jamb')
}
assert.ok(!asylumClear(1.3, 0, -10.55), 'tipped bed')
// Verify the actual corridor triangles as well as the collision model. The
// bed and both door leaves must leave the centre route clear at body height.
for (const [name, s] of set) {
  for (const t of triangles(s)) {
    const p = t.map(i => point(s, i))
    const outside = (axis: number, low: number, high: number) =>
      p.every(v => v[axis] <= low) || p.every(v => v[axis] >= high)
    assert.ok(outside(0, -bodyRadius, bodyRadius) || outside(1, 0.08, 2)
      || outside(2, HALL.end - 1, FOOTPRINT.far), name + ' blocks the rear wing')
  }
}
assert.equal(asylumFloor(0, 0, z - 11), 0)
assert.equal(asylumFloor(0, galleryY, z - 11), galleryY)
assert.equal(asylumFloor(0, galleryY, z - 4), undefined)
assert.equal(asylumFloor(20, 0, z - 4), undefined)
assert.ok(!asylumClear(-2, 0, z - 2) && !asylumClear(1, 0, z - 5.8), 'desk and support')
assert.ok(!asylumClear(1.2, 0, z - 12) && asylumClear(0, 0, z - 12), 'gate')
assert.ok(!asylumClear(2.7, 0, z - 6) && asylumClear(2.2, galleryY, z - 6), 'bench only downstairs')

const north = moveAsylum(origin, 0, -55)
assert.ok(north.z >= z - 22.7 + bodyRadius && north.z < z - 22.25, 'stop at glazed doors')
const south = moveAsylum(north, 0, 60)
assert.ok(south.z <= FOOTPRINT.near && south.z > FOOTPRINT.near - 0.07)
const slide = moveAsylum({ x: 0, y: 0, z: z - 19 }, -4, -2)
assert.ok(close(slide.z, z - 21) && slide.x > -1.6 + bodyRadius - 1e-6, 'slide along corridor')
assert.ok(moveAsylum({ ...origin, z: z - 4 }, -10, 0).x > -1.85, 'solid desk')
assert.ok(moveAsylum({ ...origin, z: z - 4 }, 10, 0).x < 3, 'solid stair wall')

let p = moveAsylum(moveAsylum(origin, 0, z), 4.2, 0)
assert.ok(close(p.x, 4.2) && close(p.z, z), 'access stairs from spawn')
p = moveAsylum(p, 0, stair.bottom)
for (let i = 1; i <= stair.steps; i++) {
  p = moveAsylum(p, 0, (stair.top - stair.bottom) / stair.steps)
  assert.ok(close(p.y, galleryY * i / stair.steps), 'tread ' + i)
  assert.ok(moveAsylum(p, -3, 0).x > stair.x + bodyRadius, 'inner handrail')
  assert.ok(moveAsylum(p, 3, 0).x < stair.right - bodyRadius, 'outer handrail')
}
p = moveAsylum(p, 0, -1)
p = moveAsylum(p, -2.4, 0)
assert.ok(close(p.x, 1.8) && close(p.y, galleryY), 'walk onto gallery')
const rail = moveAsylum(p, -4, 0)
assert.ok(rail.x >= 1 + bodyRadius && rail.x < 1.61, 'side railing')
const bridge = moveAsylum(moveAsylum(p, 0, -2), -4, 0)
assert.ok(close(bridge.x, -2.2) && moveAsylum(bridge, 0, 5).z < z - 9.6, 'north overlook')
const rear = moveAsylum(moveAsylum(p, 0, 11.5), -4, 0)
assert.ok(close(rear.x, -2.2) && moveAsylum(rear, 0, -6).z > z + 2, 'south overlook')
p = moveAsylum(p, 2.4, 0)
p = moveAsylum(p, 0, 8.6)
p = moveAsylum(p, -4.2, 0)
p = moveAsylum(p, 0, -z)
assert.ok(close(p.x, 0) && close(p.z, 0) && p.y === 0, 'return downstairs to spawn')

// Small CPU-only samples. The normal alpha channel stores linear roughness.
function sample(kind: Finish) {
  const { albedo, normal } = surfaceMaps(kind, 128)
  let count = 0, rough = 0, relief = 0, lo = 255, hi = 0
  for (let i = 0; i < albedo.length; i += 4) {
    if (albedo[i + 3] === 0) continue
    count++
    rough += normal[i + 3]
    lo = Math.min(lo, albedo[i])
    hi = Math.max(hi, albedo[i])
    relief += Math.abs(128 - normal[i])
    const length = Math.hypot(normal[i] - 128, normal[i + 1] - 128, normal[i + 2] - 128)
    assert.ok(Math.abs(length - 127) < 1 && normal[i + 2] > 128, 'unit tangent-space normal')
  }
  assert.ok(hi - lo > 15 && relief / count > 0.5, 'visible variation in ' + kind)
  return { coverage: count / (128 * 128), rough: rough / (255 * count) }
}
for (const dry of ['paper', 'plaster', 'tile', 'oak', 'parquet', 'stone'] as const) {
  const s = sample(dry)
  assert.ok(s.coverage === 1 && s.rough > 0.3, 'continuous dry ' + dry)
}
for (const wet of ['water', 'blood'] as const) {
  const s = sample(wet)
  assert.ok(s.coverage > 0.08 && s.coverage < 0.5 && s.rough < 0.21, 'localized gloss ' + wet)
}

console.log(`asylum: ok, ${total} corridor triangles, ${stair.steps} steps and both overlooks`)
