import assert from 'node:assert/strict'
import { BLOODY, Stains, backsplash } from './bloodyHands.ts'

// Only from close up, and more the closer it is. A head bleeds most.
assert.equal(backsplash('head', BLOODY.reach, 1), 0)
assert.equal(backsplash('head', 6, 1), 0)
assert.equal(backsplash('head', 0.2, 1), backsplash('head', BLOODY.full, 1))
let last = Infinity
for (let d = BLOODY.full; d <= BLOODY.reach; d += 0.05) {
  const splash = backsplash('torso', d, 1)
  assert.ok(splash < last || d === BLOODY.full)
  last = splash
}
assert.ok(backsplash('head', 1, 1) > backsplash('torso', 1, 1))
assert.ok(backsplash('torso', 1, 1) > backsplash('limb', 1, 1))
// The Gore setting thins it and switches it off.
assert.equal(backsplash('head', 1, 0.5), backsplash('head', 1, 1) / 2)
assert.equal(backsplash('head', 1, 0), 0)

// Drops only ever arrive. None goes away, and the hands never fill in solid.
const s = new Stains()
s.update(5)
assert.equal(s.shown, 0)
let shown = 0
for (let i = 0; i < 3000; i++) {
  if (i % 100 === 0) s.add(backsplash('head', 0.6, 1))
  s.update(1 / 60)
  assert.ok(s.shown >= shown && s.shown <= BLOODY.most && s.dried <= s.shown)
  shown = s.shown
}
assert.ok(shown > 0.95 * BLOODY.most)

// One hit marks them plainly, is there within a tenth of a second, and dries
// long after. A second lands fresh on top of what has dried.
const one = new Stains()
one.add(backsplash('head', 0.6, 1))
one.update(0.1)
assert.ok(one.shown > 0.25 && one.dried < 0.01)
one.update(120)
assert.ok(one.shown - one.dried < 0.01)
one.add(backsplash('torso', 0.6, 1))
one.update(0.2)
assert.ok(one.shown - one.dried > 0.08)

// The same at any frame rate.
const at = (fps: number) => {
  const run = new Stains()
  run.add(0.4)
  for (let i = 0; i < fps * 2; i++) run.update(1 / fps)
  return run
}
assert.ok(Math.abs(at(15).shown - at(120).shown) < 1e-6)
assert.ok(Math.abs(at(15).dried - at(120).dried) < 0.002)
const still = at(60), before = still.shown
still.update(0)
assert.equal(still.shown, before)
console.log('bodycam bloody hands: ok')
