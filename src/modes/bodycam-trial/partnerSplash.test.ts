import assert from 'node:assert/strict'
import { decayNoise } from './asylum.ts'
import { floorWater, partnerSplash, splashMix } from './partnerSplash.ts'

const water = floorWater(decayNoise(), 256)
assert.equal(water(-1, -1), 1)
assert.equal(water(-1, -3), 0)
assert.equal(splashMix(water(-1, -3), 4.15), undefined)
assert.equal(splashMix(water(0.5, -1), 4.15), undefined)
const edge = water(0.5, -2)
assert.ok(edge > 0.6 && edge < 0.62)
// Both layers repeat after 1/0.13 metres, even across negative UVs.
assert.ok(Math.abs(water(0.5 - 1 / 0.13, -2 + 1 / 0.13) - edge) < 1e-10)
const walk = splashMix(1, 1.2)!, run = splashMix(1, 4.15)!
assert.ok(splashMix(edge, 1.2)!.volume < walk.volume)
assert.ok(walk.volume < run.volume && walk.rate < run.rate)
assert.deepEqual(splashMix(1, 6), run)

for (const sr of [22050, 44100, 48000, 96000]) {
  for (const seed of [31, 48, 65, 82]) {
    const data = partnerSplash(sr, seed)
    assert.ok(data.length < sr * 0.24)
    assert.ok(data.every(x => Math.abs(x) <= 0.721))
    assert.equal(Math.abs(data[0]), 0)
    assert.equal(Math.abs(data[data.length - 1]), 0)
    const energy = (from: number, to: number) =>
      data.subarray(sr * from, sr * to).reduce((sum, x) => sum + x * x, 0) / (sr * (to - from))
    assert.ok(energy(0, 0.04) > energy(0.08, 0.18), 'initial rush leads the spray')
    assert.ok(energy(0.08, 0.18) > 0.00001, 'drops follow the boot')
  }
}
const other = partnerSplash(44100, 48)
assert.ok(partnerSplash(44100, 31).some((x, i) => x !== other[i]))
