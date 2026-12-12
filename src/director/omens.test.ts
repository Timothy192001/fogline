import assert from 'node:assert/strict'
import { OMEN_CARDS, OMENS, drawOmens, combine } from './omens.ts'

assert.equal(OMEN_CARDS.length, 16)
assert.equal(new Set(OMEN_CARDS.map((c) => c.id)).size, 16)
// deterministic per seed
for (let n = 1; n <= 12; n++) assert.deepEqual(drawOmens(n, 5).map((c) => c.id), drawOmens(n, 5).map((c) => c.id))
const seen = new Set<string>(); for (let s = 0; s < 50; s++) seen.add(drawOmens(3, s).map((c) => c.id).join())
assert.ok(seen.size > 5, 'different seeds deal different cards')
// counts: one a night, two from night 5, never past maxStack, never a card already in play, none twice
assert.equal(drawOmens(1, 1).length, 1); assert.equal(drawOmens(4, 1).length, 1); assert.equal(drawOmens(5, 1).length, 2)
assert.equal(drawOmens(9, 1, ['quiet', 'rain']).length, 1, 'maxStack 3')
assert.equal(drawOmens(9, 1, ['quiet', 'rain', 'calm']).length, 0)
for (let s = 0; s < 500; s++) {
  const night = 1 + (s % 14)
  const d = drawOmens(night, s, ['thickfog'])
  assert.equal(new Set(d.map((c) => c.id)).size, d.length, 'no duplicates')
  assert.ok(d.every((c) => c.minNight <= night), 'minNight respected')
  assert.ok(d.every((c) => c.id !== 'thickfog'), 'not one already in play')
}
assert.ok(!Array.from({ length: 300 }, (_, s) => drawOmens(6, s)).flat().some((c) => c.id === 'bloodmoon'), 'Blood Moon only from night 7')
assert.ok(Array.from({ length: 300 }, (_, s) => drawOmens(7, s)).flat().some((c) => c.id === 'bloodmoon'))
// stacking
const by = (id: string) => OMEN_CARDS.find((c) => c.id === id)!
const none = combine([])
assert.equal(none.sightMul, 1); assert.equal(none.specialsPerMinAdd, 0); assert.equal(none.redNight, false)
const e = combine([by('thickfog'), by('quiet'), by('rain')])
assert.ok(Math.abs(e.sightMul - 0.65) < 1e-9); assert.ok(Math.abs(e.fogMul - 1.4) < 1e-9)
assert.ok(Math.abs(e.mobTimerMul - 1.4) < 1e-9); assert.ok(Math.abs(e.payMul - 0.85) < 1e-9)
assert.ok(Math.abs(e.noiseRadiusMul - 0.75) < 1e-9); assert.equal(e.wet, true)
const twice = combine([by('hungry'), { ...by('hungry'), id: 'h2' }]); assert.ok(Math.abs(twice.zombieSpeedMul - 1.21) < 1e-9, 'multipliers multiply')
const adds = combine([by('graves'), by('longdark'), by('calm')]); assert.equal(adds.specialsPerMinAdd, 1); assert.equal(adds.nightHoursAdd, 2); assert.equal(adds.calmBeforeSec, 120)
assert.equal(combine([by('bloodmoon')]).redNight, true); assert.ok(Math.abs(combine([by('bloodmoon')]).swarmMul - 1.2) < 1e-9)
assert.equal(OMENS.maxStack, 3)
console.log('omen tests passed')
