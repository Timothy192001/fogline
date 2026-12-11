import assert from 'node:assert/strict'
import { SEARCHLIGHT, inBeam, sweepAt, dirTo } from './searchlight.ts'

const lamp = { x: 0, y: 5, z: 0 }
const dir = dirTo(lamp, { x: 0, y: 0, z: -30 })
// on the beam's line: in; off to the side or behind: out; past its reach: out
assert.ok(inBeam(lamp, dir, { x: 0, y: 1, z: -24 }))
assert.ok(!inBeam(lamp, dir, { x: 12, y: 1, z: -30 }))
assert.ok(!inBeam(lamp, dir, { x: 0, y: 5, z: 10 }))
assert.ok(!inBeam(lamp, dirTo(lamp, { x: 0, y: 4, z: -200 }), { x: 0, y: 4, z: -SEARCHLIGHT.range - 10 }))
// the sweep stays over no-man's-land, within its width, and moves
for (let t = 0; t < 60; t += 0.5) {
  const s = sweepAt(t)
  assert.ok(Math.abs(s.x - SEARCHLIGHT.x) <= SEARCHLIGHT.sweepX + 1e-9)
  assert.ok(s.z <= SEARCHLIGHT.sweepZ[0] + 1e-9 && s.z >= SEARCHLIGHT.sweepZ[1] - 1e-9)
}
assert.ok(JSON.stringify(sweepAt(0)) !== JSON.stringify(sweepAt(3)))
console.log('searchlight ok')
