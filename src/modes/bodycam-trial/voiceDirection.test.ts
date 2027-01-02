import assert from 'node:assert/strict'
import { voiceTreble } from './voiceDirection.ts'

// A forward charge stays clear through the weave. Turning away softens
// the voice equally on either side, independent of distance and rig scale.
assert.equal(voiceTreble(1, 1, 0, 1), 0)
assert.equal(voiceTreble(0, 1, 0, -1), -12)
assert.equal(voiceTreble(1, 0, 1, 0), 0)
assert.equal(voiceTreble(0, 0, 1, 0), 0)
assert.equal(voiceTreble(1, 0, 0, 0), 0)
let last = 0
for (let i = 0; i <= 180; i++) {
  const x = Math.sin(i * Math.PI / 180), z = Math.cos(i * Math.PI / 180)
  const gain = voiceTreble(0, 1, x, z)
  assert.ok(gain <= last && gain >= -12 && last - gain < 0.2)
  assert.ok(Math.abs(gain - voiceTreble(0, 6, -x * 0.4, z * 0.4)) < 1e-8)
  last = gain
}

// The opening actor faces the far doors, then turns toward the wearer.
const heading = 2.75
assert.ok(voiceTreble(-0.55, 6.3, Math.sin(heading), Math.cos(heading)) < -11)
assert.equal(voiceTreble(-0.55, 6.3, 0, 1), 0)
