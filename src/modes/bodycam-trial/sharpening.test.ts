import assert from 'node:assert/strict'
import { BODYCAM_POSTFX } from './postfx.ts'
import { RING, SHARPEN, outline, outlineRadius, soften } from './sharpening.ts'

const near = (a: number, b: number, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`)

// The ring is centred, so a flat wall or an even falloff gains no outline.
near(RING.reduce((sum, [x]) => sum + x, 0), 0)
near(RING.reduce((sum, [, y]) => sum + y, 0), 0)
for (const [x, y] of RING) near(Math.hypot(x, y), 1)
for (const level of [0, 0.02, 0.3, 1]) assert.equal(Math.abs(outline(level, level)), 0)

/** A picture through the shader's arithmetic, at a point in pixels. */
type Picture = (x: number, y: number) => number
function sharpen(picture: Picture, x: number, y: number, height: number) {
  const r = outlineRadius(height)
  const around = RING.reduce((sum, [dx, dy]) => sum + picture(x + dx * r, y + dy * r), 0) / RING.length
  const s = r * SHARPEN.soft
  const mean = [[s, s], [-s, -s], [s, -s], [-s, s]].reduce((sum, [dx, dy]) => sum + picture(x + dx, y + dy), 0) / 4
  return soften(picture(x, y), mean) + outline(mean, around)
}
const step = (low: number, high: number): Picture => x => x < 0 ? low : high

// A lit door frame gets a dark line on one side and a pale one on the other...
const frame = step(0.2, 0.6)
assert.ok(sharpen(frame, -1, 0, 1080) < 0.2 - 0.03)
assert.ok(sharpen(frame, 1, 0, 1080) > 0.6 + 0.03)
// ...and nothing beyond it, whatever the screen.
for (const height of [540, 1080, 2160]) {
  const reach = outlineRadius(height)
  near(reach / height, SHARPEN.radius)
  for (const side of [-1, 1]) {
    near(sharpen(frame, side * reach * 1.01, 0, height), frame(side, 0))
    assert.ok(Math.abs(sharpen(frame, side * reach * 0.5, 0, height) - frame(side, 0)) > 0.02)
  }
}
// Every direction alike, to within the ring's coarseness.
for (let i = 0; i < 16; i++) {
  const a = i * Math.PI / 8
  const turned: Picture = (x, y) => frame(x * Math.cos(a) + y * Math.sin(a), 0)
  const at = sharpen(turned, 1.2 * Math.cos(a), 1.2 * Math.sin(a), 1080)
  assert.ok(at > 0.6 + 0.03 && at < 0.6 + SHARPEN.pale, `${at}`)
}
assert.equal(outlineRadius(200), 1)

// Grain is not an edge. Even its strongest speck stays below the core.
for (const wall of [0.05, 0.2, 0.5]) {
  near(outline(wall + BODYCAM_POSTFX.grain, wall), 0)
  near(outline(wall - BODYCAM_POSTFX.grain, wall), 0)
  near(soften(wall + BODYCAM_POSTFX.grain, wall), wall + BODYCAM_POSTFX.grain)
}
// A lone bright pixel on a stair-step is, and it loses most of its height.
assert.ok(soften(0.6, 0.3) - 0.3 < 0.1 * (0.6 - 0.3))
assert.ok(soften(0.1, 0.3) - 0.3 > 0.15 * (0.1 - 0.3))
// The dark end of the hall stays as dark, and as quiet, as it was.
assert.equal(Math.abs(outline(0.1, SHARPEN.shade[0])), 0)
assert.equal(Math.abs(outline(0, 0.02)), 0)

// Bounded on a lamp against a black wall, steady in between.
let last = outline(0, 0.5)
for (let y = 0; y <= 1; y += 0.001) {
  const add = outline(y, 0.5)
  assert.ok(add < SHARPEN.pale && add > -SHARPEN.dark)
  assert.ok(add >= last - 1e-12 && add - last < 0.002, 'no jump that would band a gradient')
  last = add
}
assert.ok(-outline(0.1, 0.5) > outline(0.9, 0.5), 'dark lines go further than pale ones')
console.log('Bodycam sharpening tests passed')
