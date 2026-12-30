import assert from 'node:assert/strict'
import { decayNoise } from './asylum.ts'
import { PartnerPuddleRings, floorWater, type Receiver } from './partnerPuddleRings.ts'
import { PUDDLES, Rings } from './puddles.ts'

const pixels = decayNoise()
const wet = { x: -1.25, z: -0.5 }
const dry = { x: -1.25, z: -2.5 }
assert.equal(floorWater(pixels, wet.x, wet.z), 1)
assert.equal(floorWater(pixels, dry.x, dry.z), 0)
// Negative UVs wrap across the texture seam. Here a damp edge is
// sensitive to both the blue pool and the green fine-detail sample.
const edge = floorWater(pixels, -0.25, -4.5)
assert.ok(edge > 0.47 && edge < 0.49)
assert.ok(Math.abs(floorWater(pixels, -0.25, -4.5 + 1 / 0.13) - edge) < 1e-10)

const steps = new PartnerPuddleRings()
const rings = new Rings()
const { data } = rings
const mirror = { mirror: { value: {} }, mirrorLevel: { value: 1 }, rings: { value: data } }
const target = { hall: 3, floor: 4, pixels, mirror }
const active = () => data.filter((w, i) => i % 4 === 3 && w > 0).length

steps.land(target, 0, dry, 4)
assert.equal(steps.queued, false)
steps.flush(target)
assert.equal(active(), 0)

// Snapshot the ankle. Player and zombie land before the mirror pass.
const ankle = { ...wet }
steps.land(target, 1, ankle, 1.6)
ankle.x += 0.4
steps.land(target, 1, wet, 4)
assert.equal(active(), 0)
rings.add(1, -2, 0.24)
rings.advance(0.125)
rings.add(-1, -1, 0.28)
const actors = data.slice(0, 8)
steps.flush(target)
assert.deepEqual(data.slice(0, 8), actors)
assert.equal(active(), 3)
const slot = data.findIndex((v, i) => i >= 8 && i % 4 === 3 && v > 0) - 3
assert.deepEqual([...data.slice(slot, slot + 3)], [wet.x, wet.z, 0])
const walk = data[slot + 3]
assert.ok(walk > 0 && walk < 0.28)

// A repeated dispatch on the following frame must not restart the wave.
rings.advance(0.0625)
steps.land(target, 1.0625, wet, 1.6)
steps.flush(target)
assert.equal(active(), 3)
assert.equal(data[slot + 2], 0.0625)
steps.land(target, 1.5, wet, 4.15)
steps.flush(target)
assert.equal(active(), 4)
assert.ok(data.some((v, i) => i > 7 && i % 4 === 3 && v > walk && v < 0.28))
assert.ok(PUDDLES.spread * PUDDLES.life < 1)
rings.advance(1.5)
assert.equal(active(), 0)

// Fill the final slot after the event. Never evict, advance the owner's
// cursor, or replay this contact when a slot eventually opens up.
const full = new Rings()
const crowded = { ...target, mirror: { ...mirror, rings: { value: full.data } } }
for (let i = 0; i < PUDDLES.rings - 1; i++) full.add(i, 1, 0.28)
full.advance(0.5)
steps.land(crowded, 2, wet, 2)
full.add(5, -2, 0.22)
const before = full.data.slice()
steps.flush(crowded)
assert.deepEqual(full.data, before)
full.advance(1)
const expired = full.data.slice()
steps.flush(crowded)
assert.deepEqual(full.data, expired)
steps.land(crowded, 2.5, wet, 2)
steps.flush(crowded)
assert.equal(full.data.filter((v, i) => v !== expired[i]).length, 4)
assert.deepEqual(full.data.slice(-4), expired.slice(-4))
full.add(7, 8, 0.25)
assert.deepEqual([...full.data.slice(0, 4)], [7, 8, 0, 0.25])

// A replacement hall may even reuse the old uniforms. A missed reflection
// or a detached receiver must consume the queued step on that frame.
const unavailable: (Receiver | undefined)[] = [
  undefined, { ...target, hall: 9 }, { ...target, floor: 10 },
  { ...target, mirror: undefined },
  { ...target, mirror: { ...mirror, mirror: { value: null } } },
  { ...target, mirror: { ...mirror, mirrorLevel: { value: 0 } } },
  { ...target, mirror: { ...mirror, rings: undefined } },
]
for (const [i, receiver] of unavailable.entries()) {
  steps.land(target, 3 + i, wet, 2)
  assert.ok(steps.queued)
  steps.flush(receiver)
  assert.equal(steps.queued, false)
  steps.flush(target)
  assert.equal(active(), 0)
}
console.log('partner puddle rings ok')
