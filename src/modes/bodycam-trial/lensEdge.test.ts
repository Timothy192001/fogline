import assert from 'node:assert/strict'
import { CHEST_CAMERA } from './cameraMotion.ts'
import { LENS_EDGE, edgeBlur, edgeKernel, edgeShader, edgeSpread, edgeTaps } from './lensEdge.ts'
import { aberrationPixels } from './postfx.ts'

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`)

// Sharp where the pistol points, then softer all the way out. Same look at any size.
near(edgeBlur(0, 720), 0)
near(edgeBlur(LENS_EDGE.start, 720), 0)
near(edgeBlur(LENS_EDGE.full, 720), LENS_EDGE.blur * 720)
near(edgeBlur(1, 720), LENS_EDGE.blur * 720)
for (let i = 1; i <= 100; i++) {
  assert.ok(edgeBlur(i / 100, 720) >= edgeBlur((i - 1) / 100, 720))
  near(edgeBlur(i / 100, 1440), 2 * edgeBlur(i / 100, 720))
}

// The chest lens squeezes the frame after this, so check the finished picture:
// crisp within a third of the way out, plainly soft at either side.
const drawn = (radius: number, aspect: number) => {
  const k = CHEST_CAMERA.barrel(aspect)
  return radius * (1 - k) / (1 - k * radius * radius)
}
for (const aspect of [16 / 9, 19.5 / 9, 9 / 19.5]) {
  assert.ok(edgeBlur(drawn(0.25, aspect), 720) < 0.25)
  assert.ok(edgeBlur(drawn(Math.SQRT1_2, aspect), 720) > 3)
}

assert.ok(edgeTaps('low') < edgeTaps('auto'))
for (const count of [edgeTaps('low'), edgeTaps('auto')]) {
  const { taps, spread } = edgeKernel(count)
  const mean = (f: (x: number, y: number) => number) => taps.reduce((sum, [x, y, w]) => sum + w * f(x, y), 0)
  assert.equal(taps.length, count)
  // No change in brightness, and nothing moves.
  near(mean(() => 1), 1)
  near(mean(x => x), 0)
  near(mean((_, y) => y), 0)
  near(mean(x => x * x), spread)
  assert.ok(taps.every(([x, y]) => Math.hypot(x, y) <= 1))

  // Red and blue still sit exactly where the fringe puts them, without any
  // sample ever taking light away.
  for (const height of [450, 720, 1440]) {
    for (let r = 0.05; r <= 1; r += 0.05) {
      const fringe = aberrationPixels(r, height)
      const { reach, lean } = edgeSpread(edgeBlur(r, height), fringe, spread)
      assert.ok(lean >= 0 && lean < 1 + 1e-9)
      near(mean(x => (1 + lean * x) * x * reach), fringe)
      near(mean(x => (1 - lean * x) * x * reach), -fringe)
      near(mean(x => 1 + lean * x), 1)
    }
  }
  assert.equal(edgeShader(count).match(/texture2D/g)!.length, count + 1)
}
// No blur and no fringe is no work.
assert.deepEqual(edgeSpread(0, 0, 0.3), { reach: 0, lean: 0 })
console.log('Bodycam lens edge tests passed')
