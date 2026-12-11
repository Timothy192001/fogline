import assert from 'node:assert/strict'
import { PACKS, packSize, packSlot, slotAt, followPace } from './packs.ts'

assert.equal(packSize(0, 30), 4)
assert.equal(packSize(0.999, 30), 15)
assert.equal(packSize(0.999, 9), 9, 'never more than are left')
assert.equal(packSize(0.5, 2), 2, 'the last few come together')
for (let r = 0; r < 1; r += 0.05) { const n = packSize(r, 100); assert.ok(n >= 4 && n <= 15) }
// places: behind the leader, spaced, no two the same
const seen = new Set<string>()
for (let i = 1; i < 15; i++) {
  const [s, b] = packSlot(i)
  assert.ok(b > 0, 'behind')
  const key = `${s.toFixed(2)},${b.toFixed(2)}`
  assert.ok(!seen.has(key)); seen.add(key)
}
for (let i = 1; i < 15; i++) for (let j = i + 1; j < 15; j++) {
  const [a, b] = packSlot(i), [c, d] = packSlot(j)
  assert.ok(Math.hypot(a - c, b - d) >= PACKS.spacing * 0.99, `places ${i} and ${j} apart`)
}
// heading +z (to the trench): places lie toward -z
const [x, z] = slotAt(1, 10, -40, 0)
assert.ok(z < -40 && Math.abs(x - 10) < PACKS.spacing * 1.01)
// turned to +x: places lie toward -x
const [x2, z2] = slotAt(1, 10, -40, Math.PI / 2)
assert.ok(x2 < 10 && Math.abs(z2 + 40) < PACKS.spacing * 1.01)
// pace: far behind, hurry; in place, keep to the slower leader
assert.equal(followPace(5, 0.5, 1), 1)
assert.equal(followPace(1, 0.5, 1), 0.5)
assert.equal(followPace(1, 2, 1), 1)
console.log('packs tests passed')
