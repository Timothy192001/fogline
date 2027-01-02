import assert from 'node:assert/strict'
import { CRACK, WORST, cover, crackMap, cracks, trim } from './lensCrack.ts'

// Whole glass leaves the picture alone, however it is asked for.
assert.deepEqual(cracks(0), [])
assert.deepEqual([...crackMap(0, 1)], [128, 128, 0, 0])

// The same fall always breaks the same glass, and there is a worst.
assert.deepEqual(cracks(2), cracks(2))
assert.deepEqual(cracks(WORST + 4), cracks(WORST))

// A second fall lengthens the cracks already there without moving them.
const arms = (falls: number) => cracks(falls).filter(c => c.depth === 0)
for (let falls = 1; falls < WORST; falls++) {
  const before = arms(falls), after = arms(falls + 1)
  assert.equal(before.length, after.length)
  before.forEach(({ points, side }, i) => {
    assert.equal(side, after[i].side)
    assert.ok(after[i].points.length >= points.length)
    // The tip has moved on. Every corner before it has not.
    points.slice(0, -1).forEach((p, j) => assert.deepEqual(p, after[i].points[j]))
  })
  // The chords come last and stay where the first fall put them.
  const chords = (n: number) => {
    const all = cracks(n), last = all.map(c => c.depth).lastIndexOf(0)
    return all.slice(last + 1).filter(c => c.points.length === 2).flatMap(c => c.points)
  }
  const still = chords(falls), later = chords(falls + 1)
  assert.ok(still.length > 0 && still.length === later.length)
  still.forEach((p, i) => assert.ok(Math.hypot(p.x - later[i].x, p.y - later[i].y) < 1e-9))
  assert.ok(cracks(falls + 1).length >= cracks(falls).length)
}

// Everything fits on the map, and no leg has zero length to divide by.
for (const { points } of cracks(WORST)) {
  assert.ok(points.length > 1)
  points.forEach((p, i) => {
    assert.ok(Math.max(Math.abs(p.x), Math.abs(p.y)) < CRACK.reach - CRACK.bend)
    if (i) assert.ok(Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) > 1e-6)
  })
}

const line = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }]
assert.deepEqual(trim(line, 0.75), [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 0.5 }])
assert.deepEqual(trim(line, 1), line)

// The map: bent and marked near a crack, untouched at its rim, worse each time.
const side = 256
const marked = (falls: number) => {
  const map = crackMap(falls, side)
  let count = 0
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      const at = 4 * (j * side + i)
      if (map[at + 2] > 40) count++
      if (i && j && i < side - 1 && j < side - 1) continue
      assert.deepEqual([...map.slice(at, at + 4)], [128, 128, 0, 0])
    }
  }
  return count
}
const counts = [1, 2, 3].map(marked)
assert.ok(counts[0] > 100 && counts[0] < counts[1] && counts[1] < counts[2])
assert.ok(counts[2] < 0.05 * side * side) // a few lines, not a ruined picture

// The picture steps across a crack: opposite pushes either side of the longest
// arm, measured clear of the blow, where other cracks crowd in.
const map = crackMap(WORST, side)
const [a, b] = arms(WORST)[0].points.slice(2), leg = Math.hypot(b.x - a.x, b.y - a.y)
const n = { x: -(b.y - a.y) / leg, y: (b.x - a.x) / leg }
const push = (offset: number) => {
  const cell = (p: number) => Math.floor((p + CRACK.reach) / (2 * CRACK.reach) * side)
  const at = 4 * (cell(0.5 * (a.y + b.y) + n.y * offset) * side + cell(0.5 * (a.x + b.x) + n.x * offset))
  return (map[at] - 128) * n.x + (map[at + 1] - 128) * n.y
}
assert.ok(push(0.012) > 20 && push(-0.012) < -20)

// The square stays square on any screen, and lands where the camera hit.
for (const [w, h] of [[960, 540], [390, 844], [2560, 1080]]) {
  const { centre, half, unit } = cover(w, h)
  assert.ok(Math.abs(half[0] * w - half[1] * h) < 1e-6)
  assert.ok(Math.abs(unit[0] * w - Math.min(w, h)) < 1e-6 && Math.abs(unit[1] * h - Math.min(w, h)) < 1e-6)
  assert.ok(centre[0] < -0.5 && centre[1] < 0) // low on the left, the side it falls on
}
assert.ok(CRACK.clear[0] > 0.05 && CRACK.clear[0] < CRACK.clear[1])
console.log('Bodycam cracked lens tests passed')
