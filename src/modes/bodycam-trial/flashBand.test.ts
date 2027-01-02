import assert from 'node:assert/strict'
import { BandClock, FLASH_BAND, caught, edgeHeight, missedRows } from './flashBand.ts'

// Whatever the shot, the middle and everything below it catches the flash.
const magazine = Array.from({ length: 200 }, (_, i) => missedRows(i + 1))
for (const missed of magazine) {
  assert.ok(missed >= FLASH_BAND.least && missed <= FLASH_BAND.most)
  assert.equal(caught(0.5, missed), 1)
  assert.equal(caught(1, missed), 1)
  assert.equal(caught(0, missed), 0) // and there is always a strip that does not
}
// No two shots in a row cut the picture in the same place.
for (let i = 1; i < magazine.length; i++) assert.ok(Math.abs(magazine[i] - magazine[i - 1]) > 0.05)

// The edge is a short ramp around the last missed row, not a hard step.
assert.ok(edgeHeight() > 0.05 && edgeHeight() < 0.2)
assert.equal(caught(0.3, 0.3), 0.5)
for (let row = 0.01; row <= 1; row += 0.01) assert.ok(caught(row, 0.3) >= caught(row - 0.01, 0.3))

/** Frames that show the strip after a shot. The clock runs at a steady rate. */
function banded(rate: number, first = 1 / rate) {
  const clock = new BandClock()
  for (let i = 0; i < 5; i++) assert.equal(clock.advance(1 / rate), false) // nothing before a shot
  clock.fire()
  let frames = clock.advance(first) ? 1 : 0
  assert.equal(frames, 1) // the brightest frame, however late it came
  while (clock.advance(1 / rate)) frames++
  for (let i = 0; i < 50; i++) assert.equal(clock.advance(1 / rate), false)
  return frames
}
for (const rate of [13.4, 20, 30, 59.94, 60, 60.5]) assert.equal(banded(rate), 1)
assert.equal(banded(120), 2)
assert.equal(banded(144), 3)
assert.equal(banded(60, 0.075), 1)
