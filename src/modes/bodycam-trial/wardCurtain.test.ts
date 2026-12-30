import assert from 'node:assert/strict'
import { DOORS, HALL, LAMPS } from './asylum.ts'
import { CURTAIN, DRAPE, Drape, curtainCloth, drapeIndex, drapeUv, railSheet, type Walker } from './wardCurtain.ts'

const { columns, rows } = CURTAIN, count = columns * rows
function run(d: Drape, seconds: number, bodies: Walker[] = [], fps = 60) {
  for (let i = 0; i < Math.round(seconds * fps); i++) d.advance(1 / fps, bodies)
}
const gap = (a: Float32Array, b: Float32Array) => {
  let most = 0
  for (let i = 0; i < a.length; i += 3) most = Math.max(most, Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2]))
  return most
}
const middle = (d: Drape) => {
  let z = 0
  for (let i = 0; i < count; i++) z += d.now[i * 3 + 2] / count
  return z - CURTAIN.z
}

// It hangs between the side door and the lamp, clear of both.
const door = DOORS.find(d => d.side < 0 && d.ajar)!, lamp = LAMPS.find(l => l.side < 0 && l.z < -5)!
assert.ok(CURTAIN.z < door.at - door.width / 2 - 0.2 && CURTAIN.z > lamp.z + 0.4)
assert.ok(CURTAIN.from > -HALL.wall)

// Still, it keeps its shape: off the floor, near its rail, with the torn corner sagging.
const still = new Drape()
for (let i = 0; i < count; i++) {
  const [x, y, z] = still.now.slice(i * 3, i * 3 + 3)
  assert.ok(y > 0.08 && y < CURTAIN.rail + 0.02, `point ${i} is at height ${y}`)
  assert.ok(Math.abs(z - CURTAIN.z) < 0.3 && x > -HALL.wall && x < CURTAIN.to + 0.25)
}
assert.ok(still.now[CURTAIN.lost[0] * 3 + 1] < CURTAIN.rail - 0.015)
assert.equal(still.now[1], Math.fround(CURTAIN.rail))

// The draught stirs it without ever carrying it off.
const airy = new Drape(), before = airy.now.slice()
run(airy, 20)
assert.ok(gap(airy.now, before) > 0.004 && gap(airy.now, before) < 0.25, `draught moved it ${gap(airy.now, before)}`)

// Frame rate does not change how it moves.
const fast = new Drape(), slow = new Drape()
run(fast, 2, [], 120)
run(slow, 2, [], 20)
assert.ok(gap(fast.now, slow.now) < 0.02)

// A shot from up the hall billows it away, more from close by, and it falls back.
function shoot(z: number) {
  const d = new Drape()
  const rest = middle(d)
  d.shot([0.1, 1.3, z], [0, 0, -1])
  let most = 0
  for (let i = 0; i < 60; i++) {
    d.advance(1 / 60, [])
    most = Math.min(most, middle(d) - rest)
  }
  run(d, 9)
  assert.ok(Math.abs(middle(d) - rest) < 0.05)
  return -most
}
const close = shoot(-3), far = shoot(3)
assert.ok(close > 0.05 && close < 0.8, `billowed ${close}`)
assert.ok(far > 0.004 && far < close / 2)

// Someone walking through it pushes it ahead, gets past, and leaves it hanging.
const walked = new Drape(), hung = walked.now.slice(), walker = { x: -1.5, z: CURTAIN.z + 1 }
let ahead = 0
for (let i = 0; i < 100; i++) {
  walker.z -= 1.85 / 60
  walked.advance(1 / 60, [walker])
  ahead = Math.min(ahead, middle(walked))
  assert.ok(walked.now.every(Number.isFinite))
}
assert.ok(ahead < -0.08, `pushed ${ahead}`)
run(walked, 12)
assert.ok(gap(walked.now, hung) < 0.3, `left ${gap(walked.now, hung)} out of place`)

// Nobody tears it: one body standing in it and a burst of shots at once.
const rough = new Drape()
for (let i = 0; i < 300; i++) {
  if (i % 9 === 0) rough.shot([-1.4, 1.3, -4], [0, 0, -1])
  rough.advance(1 / 60, [{ x: -1.5, z: CURTAIN.z }, { x: -1.2, z: CURTAIN.z - 0.2 }])
}
for (let i = 0; i < count; i++) {
  const [x, y, z] = rough.now.slice(i * 3, i * 3 + 3)
  assert.ok(Math.hypot(x + 1.55, y - 1.3, z - CURTAIN.z) < 2.2 && y >= 0.02 && x >= -HALL.wall) // its bounding sphere
}

// Mesh data line up, and the cloth is mostly whole with a few holes.
assert.equal(drapeUv().length, count * 2)
assert.ok(drapeIndex().every(i => i >= 0 && i < count))
assert.equal(drapeIndex().length, (columns - 1) * (rows - 1) * 6)
const pixels = curtainCloth()
let holes = 0
for (let i = 3; i < pixels.length; i += 4) if (!pixels[i]) holes++
const torn = holes / (pixels.length / 4)
assert.ok(torn > 0.01 && torn < 0.15, `${torn} of it is missing`)
const { position } = railSheet()
for (let i = 0; i < position.length; i += 3) {
  assert.ok(position[i + 1] > CURTAIN.rail - 0.05 && position[i + 1] <= HALL.height + 0.01)
}
assert.ok(DRAPE.slip[0] < DRAPE.slip[1])
console.log('ward curtain ok')
