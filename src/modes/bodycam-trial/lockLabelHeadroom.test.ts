import assert from 'node:assert/strict'
import type { Box } from './hud.ts'
import { lockLabelOffset } from './lockLabelHeadroom.ts'

const box = (left: number, top: number, width: number, height: number): Box => ({ left, top, width, height })
const above = (frame: Box, width = 20, height = 8, gap = 4) =>
  box(frame.left + (frame.width - width) / 2, frame.top - gap - height, width, height)
const original = { x: 0, y: 0 }

// c_015 and c_036. The lower border can leave the gameplay band without
// costing any space above the target. Keep even the fractional CSS gap.
const band = box(0, 0, 1206, 560)
for (const frame of [box(588, 185, 168, 399), box(450, 251, 180, 425)]) {
  assert.deepEqual(lockLabelOffset(band, frame, above(frame, 26.5, 11, 5.05)), original)
}

for (const view of [box(0, 0, 844, 390), box(0, 0, 390, 844), box(12, 30, 360, 640)]) {
  const { left, top, width, height } = view
  const right = left + width
  const middle = left + width / 2
  function pan(y: number) {
    const frame = box(middle - 80, top + y, 160, 450)
    const label = above(frame)
    const shift = lockLabelOffset(view, frame, label)
    if (!shift) throw new Error(`Unexpected hidden label at top offset ${y}`)
    if (y >= 12) assert.deepEqual(shift, original)
    else {
      assert.equal(label.top + shift.y, Math.max(top, frame.top) + 3)
      assert.ok(label.left + shift.x > frame.left && label.left + shift.x + label.width < frame.left + frame.width)
    }
    return shift
  }

  // Exact fit, subpixel clipping, lost upper border, then reverse the pan.
  assert.deepEqual(pan(12), original)
  assert.deepEqual(pan(11.875), { x: 0, y: 15 })
  assert.deepEqual(pan(0), { x: 0, y: 15 })
  assert.deepEqual(pan(-4), { x: 0, y: 19 })
  assert.ok(Math.abs(pan(-34).x) >= 30, 'clear the face when its center is six pixels below the edge')
  assert.deepEqual(pan(-80), { x: 0, y: 95 })
  assert.deepEqual(pan(-4), { x: 0, y: 19 })
  assert.deepEqual(pan(12), original)
  assert.deepEqual(pan(100), original)

  // Side clipping on either side of a tilted camera. When only one
  // shoulder remains, use that side and keep the entire word in bounds.
  for (const x of [left - 78, right - 82]) {
    const frame = box(x, top - 34, 160, 420)
    const label = above(frame)
    const shift = lockLabelOffset(view, frame, label)
    if (!shift) throw new Error(`Unexpected hidden label at left edge ${x}`)
    const start = label.left + shift.x
    assert.ok(start >= left + 3 && start + label.width <= right - 3)
    assert.ok(Math.abs(shift.x) >= 30)
    assert.equal(label.top + shift.y, top + 3)
  }

  // Don't reject a distant, narrow box when the word fits above it.
  const narrow = box(middle - 6, top + 30, 12, 32)
  assert.deepEqual(lockLabelOffset(view, narrow, above(narrow)), original)
  for (const frame of [
    box(middle - 6, top, 12, 32),             // narrower than the word
    box(left - 135, top, 160, 400),          // cropped to 25px
    box(right - 25, top, 160, 400),
    box(middle - 80, top - 370, 160, 400),   // only a shallow strip remains
    box(middle - 20, top - 2, 40, 100),      // neither side clears the face
    box(middle - 80, top + height, 160, 400), // no box, even if the word fits
    box(right, top, 160, 400),
  ]) assert.equal(lockLabelOffset(view, frame, above(frame)), null)
  assert.deepEqual(pan(40), original)
}

const normal = box(80, 50, 100, 250)
for (const invalid of [box(0, 0, 0, 10), box(0, 0, 20, -1), box(NaN, 0, 20, 10), box(0, 0, 20, Infinity)]) {
  assert.equal(lockLabelOffset(invalid, normal, above(normal)), null)
  assert.equal(lockLabelOffset(band, invalid, above(normal)), null)
  assert.equal(lockLabelOffset(band, normal, invalid), null)
}
