// Step 43: age, weather and sweat (node --experimental-strip-types)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CAST } from './cast.ts'
import { WINTER, ageLines, pallor, sweatStep } from './winter.ts'

// every cast member's age and weather are the recipe's
for (const c of CAST) {
  const r = JSON.parse(readFileSync(`recipes/blight/${c.id}.json`, 'utf8'))
  const w = WINTER.cast[c.id]
  assert.ok(w, `${c.id} missing`)
  assert.ok(Math.abs(w[0] - r.makehuman.age) < 0.006, `${c.id} age`)
  assert.ok(Math.abs(w[1] - (r.blight?.weather ?? 0.5)) < 0.006, `${c.id} weather`)
}
// age lines: none at 25, some at 40, deep at 70+; rising; pallor only for the old
assert.equal(ageLines(0.5), 0)
assert.ok(ageLines(0.62) > 0.1 && ageLines(0.62) < 0.5)
assert.ok(ageLines(0.9) > 0.9)
for (let a = 0.4; a < 1; a += 0.05) assert.ok(ageLines(a + 0.05) >= ageLines(a))
assert.equal(pallor(0.6), 0)
assert.ok(pallor(0.9) > 0.1 && pallor(1) <= WINTER.pale + 1e-9)
// sweat: comes when winded (within ~8 s), dries slowly (about a minute), never past 0..1
let s = 0
for (let t = 0; t < 10; t += 0.1) s = sweatStep(s, 1, 0.1)
assert.ok(s > 0.95)
for (let t = 0; t < 20; t += 0.1) s = sweatStep(s, 0, 0.1)
assert.ok(s > 0.5 && s < 0.8, `after 20 s rest ${s}`)
for (let t = 0; t < 60; t += 0.1) s = sweatStep(s, 0, 0.1)
assert.equal(s, 0)
assert.equal(sweatStep(0, 0.2, 1), 0, 'barely winded: no sweat')

console.log('winter tests passed')
