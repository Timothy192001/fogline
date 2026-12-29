import assert from 'node:assert/strict'
import { generator } from './asylum.ts'
import { WET, backspray, handSmear, remains, type Mark } from './wetLens.ts'

const random = generator(11)
const many = (make: () => Mark[], times = 300) => Array.from({ length: times }, make)

// Only arm's length, and more the closer it is. A head bleeds most.
assert.equal(backspray('head', WET.reach, 1.78, 1, random).length, 0)
assert.equal(backspray('head', 6, 1.78, 1, random).length, 0)
const count = (part: 'head' | 'torso' | 'limb', distance: number, gore = 1) =>
  backspray(part, distance, 1.78, gore, random).length
assert.ok(count('head', 0.4) > count('head', 1.2) && count('head', 1.2) > 0)
assert.ok(count('head', 0.4) > count('torso', 0.4) && count('torso', 0.4) > count('limb', 0.4))
assert.equal(count('head', 0), count('head', WET.full))
assert.ok(count('head', 0) <= WET.most)

// The Gore setting thins it and switches it off.
assert.equal(count('head', 0.4, 0.5), count('head', 0.4) / 2)
assert.equal(count('head', 0.4, 0), 0)
assert.deepEqual(handSmear(1, 1.78, 0, random), [])

// Whatever the screen, a mark is never over the point of aim, however far it runs.
for (const aspect of [0.46, 1, 1.78, 2.4]) {
  for (const mark of many(() => backspray('head', 0.4, aspect, 1, random)).flat()) {
    const x = mark.x * aspect
    // Closest the run comes, from where it lands to where it stops.
    const y = Math.max(mark.y - mark.run, Math.min(mark.y, 0))
    assert.ok(Math.hypot(x, y) >= WET.clear - 1e-9, `${aspect} ${JSON.stringify(mark)}`)
    assert.ok(mark.size > 0 && mark.size < 0.08 && mark.run >= 0)
    if (aspect >= 1) assert.ok(Math.abs(mark.x) <= 1 && Math.abs(mark.y) <= 1)
  }
  for (const across of [1, -1]) {
    for (const mark of many(() => handSmear(across, aspect, 1, random)).flat()) {
      assert.ok(Math.hypot(mark.x * aspect, mark.y) >= WET.clear + mark.size - 1e-9)
      assert.ok(Math.abs(mark.x) < 0.8 && mark.y < 1, `off the glass at ${aspect}: ${mark.x}, ${mark.y}`)
      // It lands high on the side the hand came from, and is dragged across and down.
      assert.ok(Math.sign(mark.x) === -across && mark.y > 0)
      assert.ok(Math.sign(Math.cos(mark.drag!)) === across && Math.sin(mark.drag!) < 0)
    }
  }
}
const drops = many(() => backspray('head', 0.4, 1.78, 1, random)).flat()
const running = drops.filter(d => d.run).length / drops.length
assert.ok(running > 0.05 && running < 0.4, `${running}`) // mostly flecks

// Wet, then gone for good, without a jump.
assert.equal(remains(0), 1)
assert.equal(remains(WET.thins), 1)
assert.equal(remains(WET.gone), 0)
assert.equal(remains(1e6), 0)
for (let age = 0; age < WET.gone + 1; age += 1 / 60) {
  const step = remains(age) - remains(age + 1 / 60)
  assert.ok(step >= 0 && step < 0.01)
}
console.log('bodycam wet lens: ok')
