import assert from 'node:assert/strict'
import { moonVeil, moonDim, NIGHT_SKY } from './sky.ts'
let clear = 0, veiled = 0, min = 1, max = 0
for (let t = 0; t < NIGHT_SKY.veilSeconds * 10; t += 0.5) {
  const v = moonVeil(t)
  assert.ok(v >= 0 && v <= 1)
  if (v === 0) clear++
  if (v > 0.5) veiled++
  min = Math.min(min, moonDim(v)); max = Math.max(max, moonDim(v))
}
assert.ok(clear > veiled, `mostly clear (${clear} clear, ${veiled} veiled)`)
assert.ok(veiled > 0, 'the moon is veiled now and then')
assert.equal(max, 1)
assert.ok(min >= 1 - NIGHT_SKY.veilDim - 1e-9 && min < 0.8)
// slow: no big jumps in half a second
for (let t = 0; t < 200; t += 0.5) assert.ok(Math.abs(moonVeil(t + 0.5) - moonVeil(t)) < 0.08) // clear to veiled takes several seconds
console.log('sky tests passed')
