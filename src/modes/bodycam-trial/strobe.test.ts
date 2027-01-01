import assert from 'node:assert/strict'
import { FLASHLIGHT } from './lighting.ts'
import { BODYCAM_POSTFX } from './postfx.ts'
import { Strobe, strobeLight } from './strobe.ts'

const { shutter } = BODYCAM_POSTFX.smear

// How long the picture stays frozen after a shot, in drawn frames.
function frozen(fps: number) {
  const strobe = new Strobe()
  assert.equal(strobe.advance(1 / fps), false) // nothing fired yet
  strobe.fire()
  let frames = 0
  while (strobe.advance(1 / fps)) frames++
  assert.equal(strobe.advance(1 / fps), false)
  return frames
}
// Always the first frame, however slow, then only while the shutter is open.
for (const fps of [13, 20, 30]) assert.equal(frozen(fps), 1)
for (const fps of [60, 90, 144, 240]) {
  assert.ok(frozen(fps) / fps >= shutter && (frozen(fps) - 1) / fps < shutter, `${fps} fps`)
}

// A second shot freezes the picture again. Two in one frame count as one.
const strobe = new Strobe()
strobe.fire()
strobe.fire()
assert.equal(strobe.advance(0.075), true)
assert.equal(strobe.advance(0.075), false)
strobe.fire()
assert.equal(strobe.advance(0.075), true)

// Fades with distance to nothing at the light's range, and never blows up.
const { muzzleIntensity, muzzleDecay, muzzleRange } = FLASHLIGHT
const light = (metres: number) => strobeLight(muzzleIntensity, metres, muzzleDecay, muzzleRange)
for (let d = 0.1; d < muzzleRange; d += 0.1) assert.ok(light(d + 0.1) < light(d))
assert.equal(light(muzzleRange), 0)
assert.equal(light(muzzleRange + 5), 0)
assert.ok(Number.isFinite(light(0)))
assert.equal(strobeLight(0, 2, muzzleDecay, muzzleRange), 0)
// Enough to hold a zombie right down the hall, but not to stop a bare lamp,
// whose shade is drawn at several times this, from leaving its streak.
assert.ok(light(7) > 0.5)
assert.ok(light(3) < 5)
console.log('Bodycam muzzle strobe tests passed')
