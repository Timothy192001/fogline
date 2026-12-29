import assert from 'node:assert/strict'
import { PartnerReflex } from './partnerReflex.ts'

const peak = (distance: number) => {
  const reflex = new PartnerReflex()
  reflex.shot(0, distance)
  return reflex.amount(0.135)
}

assert.equal(peak(0), 1)
assert.equal(peak(1.5), 1)
assert.ok(peak(2) > peak(3) && peak(3) > 0)
assert.equal(peak(4), 0)
assert.equal(peak(8), 0)

// A full magazine at the trial's minimum interval should give one
// flinch, with the same recovery as a single shot.
const burst = new PartnerReflex(), single = new PartnerReflex()
assert.equal(burst.amount(1), 0)
single.shot(1, 2)
for (let i = 0; i < 12; i++) {
  const now = 1 + i * 0.15
  burst.shot(now, i === 0 ? 2 : 1)
  for (const t of [now, now + 0.075, now + 0.135]) assert.equal(burst.amount(t), single.amount(t))
}
burst.shot(3.4, 1)
assert.ok(burst.amount(3.535) > 0.99)

// Even the host's longest frame samples the contraction. Check both
// the torso and the delayed wrist, including a pause and the final rest.
for (const dt of [0.075, 1 / 30, 1 / 60, 1 / 144]) {
  for (const lag of [0, 0.025]) {
    const reflex = new PartnerReflex()
    reflex.shot(0, 1)
    assert.equal(reflex.amount(0.04 - lag), 0)
    let max = 0
    for (let t = 0; t < 0.6; t += dt) {
      const level = reflex.amount(t - lag)
      assert.equal(reflex.amount(t - lag), level)
      assert.ok(level >= 0 && level <= 1)
      max = Math.max(max, level)
    }
    assert.ok(max > 0.9)
    assert.equal(reflex.amount(0.53 - lag), 0)
  }
}
