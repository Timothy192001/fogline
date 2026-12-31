import assert from 'node:assert/strict'
import { generator, HALL } from './asylum.ts'
import { KINDS, type Vec } from './impacts.ts'
import { RICOCHET, ricochet, ricochetDelays, ricochetWhine } from './ricochet.ts'

const random = generator(12), up: Vec = [0, 1, 0]
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
/** Down at the floor from the far side of the hall, at this angle to it. */
const low = (angle: number): Vec => [0, -Math.sin(angle), -Math.cos(angle)]

for (const kind of KINDS) {
  const steepest = RICOCHET.steepest[kind]
  // Always skips when shallow, never past the limit or straight in.
  for (let i = 0; i < 300; i++) {
    const angle = 0.01 + (0.84 * steepest - 0.01) * random(), way = low(angle)
    const skip = ricochet(way, up, kind, random)
    if (!skip) throw new Error(`${kind} dug in at ${angle}`)
    assert.ok(Math.abs(Math.hypot(...skip.way) - 1) < 1e-9)
    // Off the surface, flatter than it arrived, and still going the same way.
    const rise = Math.asin(dot(skip.way, up))
    assert.ok(rise > 0 && rise < angle, `${kind} left at ${rise}`)
    assert.ok(-skip.way[2] > 0.95)
    assert.ok(Math.abs(skip.way[0]) <= Math.sin(RICOCHET.stray) + 1e-9)
    assert.ok(skip.keep >= RICOCHET.keep[1] && skip.keep <= RICOCHET.keep[0])
    assert.equal(ricochet(low(steepest * 1.001 + random()), up, kind, random), null)
  }
  assert.equal(ricochet([0, -1, 0], up, kind, random), null)
  // Along the surface or out of it there is nothing to skip off.
  assert.equal(ricochet([0, 0, -1], up, kind, random), null)
  assert.equal(ricochet([0, 0.1, -Math.sqrt(0.99)], up, kind, random), null)
}
assert.ok(RICOCHET.steepest.tile > RICOCHET.steepest.plaster && RICOCHET.steepest.plaster > RICOCHET.steepest.wood)

// The same whichever way the surface faces.
const same = () => { let n = 0; return () => [0.3, 0.6, 0.2][n++ % 3] }
const floor = ricochet(low(0.2), up, 'tile', same())!
const wall = ricochet([Math.sin(0.2), 0, -Math.cos(0.2)], [-1, 0, 0], 'tile', same())!
assert.ok(Math.abs(dot(floor.way, up) - dot(wall.way, [-1, 0, 0])) < 1e-9)
assert.equal(floor.keep, wall.keep)

// From chest height, a shot at the feet of something 5 m off skips on under
// the ceiling. One at the tiles 2 m ahead digs in.
const at = (far: number) => ricochet(low(Math.atan2(1.46, far)), up, 'tile', same())
assert.ok(at(5) && at(5)!.way[1] * 6 < HALL.height)
assert.equal(at(2), null)

// The skip is heard before the second strike, unless they are all but one place.
for (const on of [0.5, 2, 8]) {
  const { whine, land } = ricochetDelays(4, on, 4 + on, 0.5, 0)
  assert.ok(whine > 0 && land > whine && land < 0.2)
  // Traced a frame late, it keeps its place in time as far as it can.
  assert.ok(Math.abs(ricochetDelays(4, on, 4 + on, 0.5, 0.016).whine - (whine - 0.016)) < 1e-9)
  assert.equal(ricochetDelays(4, on, 4 + on, 0.5, 1).land, 0)
}

// Audible, clean at both ends, dying away, and falling in pitch.
const sr = 48000
function crossings(d: Float32Array, a: number, b: number) {
  let n = 0
  for (let i = Math.floor(a * sr) + 1; i < b * sr; i++) if (d[i - 1] < 0 !== d[i] < 0) n++
  return n / (b - a)
}
const power = (d: Float32Array, a: number, b: number) =>
  Math.sqrt(d.slice(a * sr, b * sr).reduce((sum, v) => sum + v * v, 0) / ((b - a) * sr))
for (let seed = 31; seed < 120; seed += 17) {
  const d = ricochetWhine(sr, seed)
  assert.ok(d.every(Number.isFinite) && Math.max(...d.map(Math.abs)) <= 0.81)
  assert.ok(Math.abs(d[0]) < 0.01 && Math.abs(d.at(-1)!) < 0.01)
  assert.ok(power(d, 0, 0.05) > 4 * power(d, 0.2, 0.25))
  assert.ok(crossings(d, 0, 0.05) > 1.15 * crossings(d, 0.2, 0.3))
}
console.log('bodycam trial ricochet tests passed')
