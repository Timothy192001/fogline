import assert from 'node:assert/strict'
import { trackerClip, visibleTracker, type Bounds } from './radioTrackerClearance.ts'

function rect(left: number, top: number, right: number, bottom: number): Bounds {
  return { left, top, right, bottom }
}

function visible(pieces: Bounds[] | null, x: number, y: number) {
  return pieces === null || pieces.some(p => p.left <= x && x < p.right && p.top <= y && y < p.bottom)
}

const box = rect(50.25, 400.5, 230.25, 550.5)
const label = rect(127, 383, 153.5, 394)
const line = rect(50, 494, 175, 517)
const partial = visibleTracker(box, label, [line])
assert.ok(partial)
assert.ok(!visible(partial, 0.5, 90.5), 'three pixels above the prefix')
assert.ok(visible(partial, 0.5, 90.49))
assert.ok(!visible(partial, 0.5, 119.49))
assert.ok(visible(partial, 0.5, 119.5), 'border resumes three pixels below')
assert.ok(visible(partial, 179.5, 100), 'opposite edge stays intact')
assert.ok(visible(partial, 90, -10), 'retain the label above the border')
assert.ok(trackerClip(box, label, [line]).startsWith('path("M'))

// A word can cross just part of a horizontal edge. Keep fractional
// coordinates until paint and don't alter the HUD's geometry.
const bottom = rect(80, 544, 165.75, 563)
const across = visibleTracker(box, label, [bottom])
assert.ok(visible(across, 26.74, 149.5))
assert.ok(!visible(across, 26.75, 149.5))
assert.ok(!visible(across, 118.49, 149.5))
assert.ok(visible(across, 118.5, 149.5))
assert.deepEqual(box, rect(50.25, 400.5, 230.25, 550.5))
assert.deepEqual(bottom, rect(80, 544, 165.75, 563))

// Two simultaneous calls. On the narrow display the padded bands
// overlap vertically, but the right edge fits beside both short tails.
const phone = rect(15, 467, 176, 655)
const tag = rect(86, 454, 105, 462)
const calls = [rect(15, 551, 213, 566), rect(15, 568, 73, 583),
  rect(15, 585, 198, 600), rect(15, 602, 111, 617)]
const wrapped = visibleTracker(phone, tag, calls)
for (let y = 548; y < 620; y++) {
  assert.ok(!visible(wrapped, 0.5, y - 467), 'no green at either prefix or between padded lines')
  assert.equal(visible(wrapped, 160.5, y - 467), y >= 569 && y < 582 || y >= 603)
}
assert.deepEqual(visibleTracker(phone, tag, [...calls].reverse()), wrapped)
assert.ok(visible(wrapped, 0.5, 620 - 467))

// Same-height fragments can have a real gap. They can also intersect
// the label alone, even where it sticks out past a very small frame.
const narrow = rect(80, 200, 90, 228)
const overhang = rect(72, 184, 98, 195)
const split = visibleTracker(narrow, overhang, [rect(30, 182, 73, 194), rect(94, 181, 128, 193)])
assert.ok(!visible(split, -6, -10))
assert.ok(visible(split, 5, -10))
assert.ok(!visible(split, 16, -10))
assert.ok(visible(split, 0.5, 0.5))
assert.equal(trackerClip(narrow, overhang, [rect(0, 155, 150, 240)]), 'inset(50%)')

// Rotation reflows the calls and changes both the origin and width
// of the frame. Only the new measurements should matter.
const rotated = rect(175, 180, 360, 382)
const rotatedTag = rect(257, 166, 278, 175)
const landscape = [rect(27, 308, 369, 325), rect(27, 330, 294, 347)]
assert.equal(visibleTracker(rotated, rotatedTag, calls), null)
const after = visibleTracker(rotated, rotatedTag, landscape)
assert.ok(!visible(after, 184.5, 136))
assert.ok(visible(after, 184.5, 160))
assert.ok(!visible(after, 0.5, 160))
assert.deepEqual(visibleTracker(phone, tag, calls), wrapped)

// Empty, expired, zero-area and non-intersecting text leave no clip.
// The empty center of a tracker doesn't count as an intersection.
for (const lines of [[], [rect(50, 490, 50, 505)], [rect(40, 490, 100, 490)],
  [rect(55, 450, 225, 510)], [rect(0, 450, 47.25, 510)]]) {
  assert.equal(trackerClip(box, label, lines), '')
}
assert.equal(trackerClip(rect(0, 0, 0, 0), label, [line]), '')
