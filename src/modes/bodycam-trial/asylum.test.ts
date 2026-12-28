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
console.log(`asylum: ok, ${total} triangles in ${set.size} draws`)
