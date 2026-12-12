import assert from 'node:assert/strict'
import { HUD, hudScale, roundView, tallyStrokes, tallyWidth, showCompass } from './hudview.ts'

// sizes: small < normal < large, normal is 1, unknown is normal
assert.equal(hudScale('normal'), 1)
assert.ok(hudScale('small') < 1 && hudScale('large') > 1)
assert.equal(hudScale('huge'), 1)

// before the first round: "Stand to", nothing tallied
assert.deepEqual(roundView(0, 0, 3.2, 1), { label: 'Stand to', tally: 0, num: '', line: 'first round in 4' })
assert.equal(roundView(0, 0, null).label, '') // nothing to show
// Step 89's Start at round 10 sets wave 9 before round 10: no "round 9 held"
const r10 = roundView(9, 0, 5, 10)
assert.equal(r10.label, 'Stand to'); assert.equal(r10.line, 'round 10 in 5')
assert.equal(roundView(10, 22, null, 10).num, '10')
assert.equal(roundView(10, 0, 8.5, 10).line, 'held · next in 9')

// rounds 1..5 tallied, then a number
for (let n = 1; n <= HUD.tallyUpTo; n++) { const v = roundView(n, 7, null); assert.equal(v.tally, n); assert.equal(v.num, ''); assert.equal(v.label, 'Round') }
const six = roundView(6, 12, null)
assert.equal(six.tally, 0); assert.equal(six.num, '6'); assert.equal(six.line, '12 left')
assert.equal(roundView(3, 0, 12).line, 'held · next in 12')
assert.equal(roundView(3, -1, null).line, '0 left')

// tally strokes: one per mark, the fifth a slash across the other four; fixed (same every call) and inside the box
for (let n = 1; n <= 5; n++) {
  const s = tallyStrokes(n)
  assert.equal(s.length, n)
  assert.deepEqual(s, tallyStrokes(n))
  for (const [x1, y1, x2, y2] of s) for (const [x, y] of [[x1, y1], [x2, y2]]) assert.ok(x >= -0.01 && x <= tallyWidth(n) && y >= 0 && y <= HUD.tally.h + 2, `stroke in box: ${n} ${x},${y}`)
}
const slash = tallyStrokes(5)[4]
assert.ok(slash[0] < slash[2] && slash[1] > slash[3], 'the fifth mark slants up across the others')
assert.equal(tallyStrokes(0).length, 0)
assert.equal(tallyStrokes(9).length, 5)

// compass: Last Stand always; Hold the Line once the ruin is open, or out past the line
assert.equal(showCompass('stand', false, false), true)
assert.equal(showCompass('hold', false, false), false)
assert.equal(showCompass('hold', true, false), true)
assert.equal(showCompass('hold', false, true), true)
console.log('hudview ok')
