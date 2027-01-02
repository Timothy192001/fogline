import assert from 'node:assert/strict'
import { RECORDS, blast, clearance, flutter, recordCount, recordPages, scatter, thud, tilt, wake, type Sheet } from './looseRecords.ts'
import { ZOMBIE } from './zombieBrain.ts'

const R = RECORDS
const inside = (s: Sheet) => Math.abs(s.x) <= R.side && s.z <= R.near && s.z >= R.far
const one = (x: number, z: number): Sheet => ({ ...scatter(1)[0], x, z, dry: 1 })
const run = (s: Sheet, seconds: number, dt = 1 / 60) => {
  let top = s.y
  for (let t = 0; t < seconds; t += dt) {
    flutter(s, dt)
    top = Math.max(top, s.y)
    assert.ok(inside(s), 'stays in the hall')
    assert.ok(clearance(s) - Math.abs(Math.sin(tilt(s))) * R.length / 2 >= s.rest - 1e-9, 'never dips into the floor')
  }
  return top
}

// The same spill every visit, flat, still and at heights of their own.
for (const quality of ['low', 'auto', 'high']) {
  const sheets = scatter(recordCount(quality))
  assert.deepEqual(sheets, scatter(recordCount(quality)))
  assert.ok(sheets.every(s => inside(s) && s.resting && s.y === s.rest && tilt(s) === 0))
  assert.equal(new Set(sheets.map(s => s.rest)).size, sheets.length)
  assert.ok(Math.max(...sheets.map(s => s.rest)) < 0.03)
}
assert.ok(recordCount('low') < recordCount('auto'))

// A shot lifts what lies in front of the muzzle, away from the shooter, no
// higher than the waist, and it floats down again within a few seconds.
{
  const near = one(0, -2), far = one(0, -6.5), behind = one(0, 2)
  blast([near, far, behind], 0, 0, 0, -1)
  assert.ok(!near.resting && far.resting && behind.resting)
  const top = run(near, 4)
  assert.ok(top > 0.3 && top < 0.9, `rose ${top.toFixed(2)} m`)
  assert.ok(near.z < -2.2, 'blown down the hall')
  assert.ok(near.resting && near.y === near.rest && tilt(near) === 0, 'settles flat')
}
// Emptying the magazine keeps it up without throwing it at the ceiling.
{
  const s = one(0.1, -2)
  let top = 0
  for (let i = 0; i < 12; i++) {
    blast([s], 0, 0, 0, -1)
    top = Math.max(top, run(s, 0.15))
  }
  assert.ok(top < 1.1, `rose ${top.toFixed(2)} m`)
}

// Runners stir it, at the pace the zombies and the player really run. Walking doesn't.
const pass = (speed: number, dt = 1 / 60) => {
  const s = one(0.2, 0)
  for (let z = -1.5; z < 1.5; z += speed * dt) {
    wake([s], 0, z, 0, speed, dt)
    if (!s.resting) flutter(s, dt)
  }
  return s
}
for (const speed of [ZOMBIE.walk * 1.9, 1.85]) assert.ok(pass(speed).resting)
for (const speed of [ZOMBIE.sprint * 0.85, 3.6]) {
  const s = pass(speed)
  assert.ok(!s.resting && s.z > 0.05, 'dragged along behind')
}
// About the same at 20 frames a second as at 120.
assert.ok(Math.abs(pass(3.6, 1 / 20).z - pass(3.6, 1 / 120).z) < 0.35)

// A body drives it outwards on every side.
{
  const left = one(-0.6, 0), right = one(0.6, 0), clear = one(0, 3)
  thud([left, right, clear], 0, 0)
  run(left, 3)
  run(right, 3)
  assert.ok(left.x < -0.7 && right.x > 0.7 && clear.resting)
}
// Driven at a wall, it stops there.
{
  const s = one(R.side - 0.05, 0)
  for (let i = 0; i < 6; i++) { blast([s], R.side - 1, 0, 1, 0); run(s, 0.2) }
  run(s, 4)
  assert.ok(s.resting)
}
// Frame rate changes nothing about where a sheet lands.
{
  const slow = one(0, -1), quick = one(0, -1)
  for (const s of [slow, quick]) blast([s], 0, 0, 0, -1)
  run(slow, 4, 1 / 20)
  run(quick, 4, 1 / 60)
  assert.ok(Math.hypot(slow.x - quick.x, slow.z - quick.z) < 1e-6)
}
// Pages: opaque, mostly bare, and every one has writing on it.
{
  const side = 256, pixels = recordPages(side)
  for (let page = 0; page < 4; page++) {
    let dark = 0
    for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) {
      const at = (((page >> 1) * 128 + j) * side + (page % 2) * 128 + i) * 4
      if (pixels[at] < 160) dark++
      assert.equal(pixels[at + 3], 255)
    }
    assert.ok(dark > 600 && dark < 7000, `page ${page}: ${dark}`)
  }
}
console.log('loose records: ok')
