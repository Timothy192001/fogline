import assert from 'node:assert/strict'
import { HALL } from './asylum.ts'
import { hallSolids, settle } from './hallSolids.ts'

const solids = hallSolids()

/** Throw a loose set of points. The first four are the trunk. */
function thrown(at: number[], velocity: number[], points = 6, seconds = 1) {
  const now = new Float32Array(points * 3), last = new Float32Array(points * 3)
  for (let i = 0; i < points * 3; i++) {
    now[i] = at[i % 3]
    last[i] = at[i % 3] - velocity[i % 3] / 60
  }
  for (let t = 0; t < seconds; t += 1 / 60) {
    for (let i = 0; i < now.length; i++) {
      const v = now[i] - last[i]
      last[i] = now[i]
      now[i] += v
    }
    settle(now, last, solids)
  }
  return { now, last }
}

// Nothing thrown as hard as the ragdoll allows gets through a wall, wherever it lands.
for (let z = -7.6; z < 4.5; z += 0.13) {
  for (const side of [-1, 1]) {
    if (side < 0 && z > -5 && z < -2.8) continue // the open side door
    const { now } = thrown([side * 1.4, 0.5, z], [side * 6, 0, 0])
    for (let i = 0; i < now.length; i += 3) assert.ok(Math.abs(now[i]) < HALL.wall, `through the wall at z ${z.toFixed(2)}`)
  }
}
for (let x = -1.9; x <= 1.9; x += 0.1) {
  const { now } = thrown([x, 0.5, 4.2], [0, 0, 6])
  assert.ok(now[2] < HALL.near, 'through the shut doors')
  assert.ok(now[2] < now[14], 'the trunk is thicker than a limb')
}

// The way out at the far end and the side room stay open. The wall beside them does not.
assert.ok(thrown([0, 0.5, -7], [0, 0, -4]).now[2] < HALL.far - 1)
assert.ok(thrown([-1.4, 0.5, -3.9], [-4, 0, 0]).now[0] < -HALL.wall - 1)
assert.ok(thrown([1.5, 0.5, -7], [0, 0, -4]).now[2] > HALL.far)
assert.ok(thrown([-1.4, 0.5, -1.8], [-4, 0, 0]).now[0] > -HALL.wall)

// A body in the open is left alone, to the bit.
const now = Float32Array.from([0.3, 0.2, -1, 1.2, 0.9, 2.2]), last = now.map(v => v - 0.01)
const before = [now.slice(), last.slice()]
settle(now, last, solids)
assert.deepEqual([now, last], before)

// Against a wall it stops going in, but still slides down, and slower.
const slide = { now: new Float32Array([2.4, 0.8, 0]), last: new Float32Array([2.3, 0.85, 0]) }
settle(slide.now, slide.last, solids)
assert.equal(slide.now[0], slide.last[0])
const fell = slide.last[1] - slide.now[1]
assert.ok(fell > 0.03 && fell < 0.05)

// The fastest trunk point sets the knock, at the face of the wall. A limb
// can still collide harder without adding a second sound.
for (const side of [-1, 1]) {
  const p = Float32Array.from([side * 2.08, 1, 0, side * 2.09, 1.5, 0, 0, 1, 0, 0, 1, 0, side * 2.15, 1, 0])
  const o = p.slice()
  o[0] -= side * 0.03
  o[3] -= side * 0.05
  o[12] -= side * 0.09
  const hit = settle(p, o, solids)
  assert.ok(hit && Math.abs(hit.speed - 3) < 1e-5)
  assert.equal(hit?.x, side * (HALL.wall - 0.05))
  assert.equal(hit?.y, 1.5)
  assert.equal(hit?.z, 0)
  assert.equal(p[3], o[3])
  assert.equal(p[12], o[12])
  p[3] += side * 0.03 // pressed back into the same face
  assert.equal(settle(p, o, solids), undefined)
}

const contact = (p: number[], o: number[]) => settle(Float32Array.from(p), Float32Array.from(o), solids)
assert.equal(contact([0, 1, 4.84], [0, 1, 4.8])?.z, HALL.near - 0.05)
assert.equal(contact([0, 1, -7.84], [0, 1, -7.8]), undefined) // open doors
assert.equal(contact([2.075, 1, 0], [2.065, 1.2, 0]), undefined) // fast slide, gentle inward drift
assert.equal(contact([2.08, 1, 0], [2.12, 1, 0]), undefined) // moving away
const limb = Array(12).fill(0)
assert.equal(contact([...limb, 2.15, 1, 0], [...limb, 2.05, 1, 0]), undefined)

console.log('bodycam trial hall solids tests passed')
