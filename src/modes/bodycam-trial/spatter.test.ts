import assert from 'node:assert/strict'
import { HALL, buildAsylum, generator, type Vec } from './asylum.ts'
import { SHAPES, TAKES, bleed, fall, goreAmount, makeRing, makeSoup, mould, stainSheet, type Landing } from './spatter.ts'

const near = (a: number, b: number, slack = 1e-6) => assert.ok(Math.abs(a - b) <= slack, `${a} is not ${b}`)
const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

// Straight down, straight at a wall, up to the ceiling, and off down the hall.
const dropped = fall([0, 1.25, 0], [0, 0, 0])
near(dropped.time, Math.sqrt(2.5 / 9.8))
assert.deepEqual(dropped.normal, [0, 1, 0])
const flung = fall([1.8, 1.4, 0], [9, 0, 0])
near(flung.at[0], HALL.wall)
near(flung.time, 0.05)
assert.deepEqual(flung.normal, [-1, 0, 0])
assert.ok(flung.at[1] < 1.4)
near(fall([0, 3.2, 0], [0, 6, 0]).at[1], HALL.height)
near(fall([0, 1, -7.8], [0, 1, -8]).at[2], HALL.far)
near(fall([0, 1.5, 0], [0, 0, -5], 0.2).at[1], 0.2)

const count = (part: 'head' | 'torso' | 'limb', gore = 1) => bleed([0, 1.3, -2], [0, 0, -1], part, generator(4), 1, 0, gore).length
assert.ok(count('head') > count('torso') && count('torso') > count('limb'))
assert.equal(count('head', goreAmount('off')), 0)
assert.ok(count('head', goreAmount('reduced')) < count('head', goreAmount('full')))

const ways: Vec[] = [[0, 0, -1], [0.8, 0, -0.6], [-0.6, -0.2, -Math.sqrt(0.6)], [0, -1, 0], [1, 0, 0]]
for (const way of ways) {
  for (let seed = 1; seed <= 20; seed++) {
    const landings = bleed([0.9, 1.35, -3], way, 'head', generator(seed))
    assert.ok(landings.some(l => l.normal[1] === 1), 'some always falls to the floor')
    landings.forEach((l, i) => {
      assert.ok(l.delay >= 0 && l.delay < 2 && (!i || l.delay >= landings[i - 1].delay))
      near(dot(l.right, l.right), 1)
      near(dot(l.right, l.normal), 0)
      assert.ok(Math.abs(l.at[0]) <= HALL.wall + 1e-6 && l.at[1] >= -1e-6 || l.shape === 'runs')
      if (l.shape !== 'runs') return
      // Runs go down the wall, never along it.
      assert.equal(l.normal[1], 0)
      const up = l.normal[2] * l.right[0] - l.normal[0] * l.right[2]
      near(up, 1)
    })
  }
}
assert.ok(bleed([1.6, 1.4, -1], [1, 0, 0], 'head', generator(2)).some(l => l.shape === 'runs' && l.normal[0] === -1))

// Moulded onto the real hall.
const corners: number[] = []
for (const sheet of buildAsylum().values()) {
  for (const i of sheet.index) corners.push(...sheet.position.slice(i * 3, i * 3 + 3))
}
const hall = makeSoup(new Float32Array(corners))
const wall: Landing = { at: [HALL.wall, 1.1, -0.9], normal: [-1, 0, 0], right: [0, 0, 1], width: 0.8, height: 0.8, shape: 'splash', delay: 0 }
const area = (p: number[]) => {
  let sum = 0
  for (let i = 0; i < p.length; i += 9) {
    const a = [p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]], b = [p[i + 6] - p[i], p[i + 7] - p[i + 1], p[i + 8] - p[i + 2]]
    sum += Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]) / 2
  }
  return sum
}
const on = mould(wall, hall)
assert.ok(area(on.position) >= 0.62, `covers the wall, ${area(on.position)}`)
assert.ok(on.position.length / 3 < 3000)
assert.equal(on.normal.length, on.position.length)
assert.equal(on.uv.length / 2, on.position.length / 3)
let nearest = Infinity
for (let i = 0; i < on.position.length; i += 3) {
  const [x, y, z] = on.position.slice(i, i + 3), [u, v] = on.uv.slice(i / 3 * 2, i / 3 * 2 + 2)
  assert.ok(Math.abs(y - 1.1) < 0.4001 && Math.abs(z + 0.9) < 0.4001 && x > HALL.wall - 0.25)
  assert.ok(u > -1e-6 && u < 1 + 1e-6 && v > -1e-6 && v < 1 + 1e-6)
  near(v, (y - 0.7) / 0.8, 1e-5) // upright
  assert.ok(on.normal[i] < 0, 'faces the hall')
  nearest = Math.min(nearest, x)
}
assert.ok(nearest < HALL.wall - 0.02, 'climbs over the rail')
// Nothing hangs in the air where there is no wall.
assert.equal(mould({ ...wall, at: [0, 1.6, -1] }, hall).position.length, 0)

// Both sizes the game builds.
for (const side of [128, 256]) {
  const sheet = stainSheet(side, generator(6143))
  assert.equal(sheet.width, side * SHAPES.length)
  assert.equal(sheet.height, side * TAKES)
  assert.equal(sheet.pixels.length, sheet.width * sheet.height * 4)
  SHAPES.forEach((shape, column) => {
    const takes = Array.from({ length: TAKES }, (_, row) => {
      const wet: boolean[] = []
      let covered = 0, late = 0
      for (let j = 0; j < side; j++) {
        for (let i = 0; i < side; i++) {
          const k = ((row * side + j) * sheet.width + column * side + i) * 4, thick = sheet.pixels[k + 3]
          if (!i || !j || i === side - 1 || j === side - 1) assert.equal(thick, 0, `${shape} has a clear edge`)
          if (thick > 60) covered++
          wet.push(thick > 60)
          late = Math.max(late, sheet.pixels[k + 2])
        }
      }
      assert.ok(covered > side * side * 0.008 && covered < side * side * 0.5, `${shape} ${row} covers ${covered}`)
      assert.equal(late > 0, shape === 'runs')
      return wet
    })
    // No take repeats another: most of what is wet in one is dry in the next.
    takes.forEach((a, n) => {
      const b = takes[(n + 1) % TAKES]
      const both = a.filter((on, i) => on && b[i]).length, either = a.filter((on, i) => on || b[i]).length
      assert.ok(both < 0.6 * either, `${shape} takes ${n} and ${(n + 1) % TAKES} share ${both} of ${either}`)
    })
  })

  // Runs start at different heights and lengths, never level like a comb.
  for (let row = 0; row < TAKES; row++) {
    const tops = new Set<number>()
    for (let i = 0; i < side; i++) {
      for (let j = side - 1; j >= 0; j--) {
        if (sheet.pixels[((row * side + j) * sheet.width + SHAPES.indexOf('runs') * side + i) * 4 + 3] <= 60) continue
        tops.add(Math.round(j / side * 40))
        break
      }
    }
    assert.ok(tops.size >= 3, `runs ${row} start at ${tops.size} heights`)
  }
}

// Full ring: whole stains go, oldest first, and nothing is lost in between.
const ring = makeRing(100)
assert.deepEqual(ring(40), { start: 0, evicted: [] })
assert.deepEqual(ring(50), { start: 40, evicted: [] })
assert.deepEqual(ring(30), { start: 0, evicted: [{ start: 0, count: 40 }] })
assert.deepEqual(ring(30), { start: 30, evicted: [{ start: 40, count: 50 }] })
assert.equal(ring(101), null)
assert.equal(ring(0), null)
