import assert from 'node:assert/strict'
import { STRIKES, glassDropDelay, glassFragments, strikeSound, surfaceStrike } from './surfaceFoley.ts'

const energy = (d: Float32Array, from: number, to = d.length) => d.subarray(from, to).reduce((sum, v) => sum + v * v, 0)

// Loose paper lies directly over tile. The unnamed scaffold batch gets
// the short, non-ringing default.
for (const [mesh, sound] of [
  ['Asylum wood', 'wood'], ['Asylum iron', 'iron'], ['Asylum wall', 'plaster'], ['', 'plaster'],
  ['Asylum floor', 'tile'], ['Asylum paper', 'tile'], ['Asylum glass', 'glass'],
]) {
  assert.equal(surfaceStrike(mesh, 2).sound, sound)
}
assert.equal(surfaceStrike('', 0).delay, 0)
assert.ok(Math.abs(surfaceStrike('', 19).delay - 0.1082) < 0.0001)

// The floor has its own return path. A drop from 1.225 m adds half a second.
assert.equal(glassDropDelay(5, -0.01, 5), surfaceStrike('Asylum glass', 5).delay)
assert.ok(Math.abs(glassDropDelay(5, 1.225, 6) - (5 / 360 + 0.5 + 6 / 343)) < 1e-6)
assert.ok(glassDropDelay(5, 2.4, 5) > glassDropDelay(5, 1.6, 5))

for (const rate of [44100, 48000]) {
  const glass = strikeSound(rate, 31, 'glass'), tile = strikeSound(rate, 31, 'tile')
  assert.ok(energy(glass, rate * 0.02, rate * 0.05) > energy(tile, rate * 0.02, rate * 0.05))

  const chips = glassFragments(rate, 31)
  assert.deepEqual(glassFragments(rate, 31), chips)
  assert.ok(glassFragments(rate, 48).some((x, i) => x !== chips[i]))
  assert.ok(chips.every(x => Math.abs(x) < 0.86))
  assert.ok(energy(chips, 0, rate * 0.01) > 1)
  assert.ok(energy(chips, rate * 0.15) > 0.1)
  assert.ok(energy(chips, chips.length - 64) < 0.001)

  for (const material of Object.keys(STRIKES) as (keyof typeof STRIKES)[]) {
    const d = strikeSound(rate, 31, material)
    assert.deepEqual(strikeSound(rate, 31, material), d)
    assert.ok(strikeSound(rate, 48, material).some((x, i) => x !== d[i]))
    assert.ok(d.every(x => Math.abs(x) < 0.86))
    assert.ok(energy(d, 0, rate * 0.01) > 1)
    assert.ok(energy(d, rate * 0.06) > 0.1)
    assert.ok(energy(d, d.length - 64) < 0.001)
    assert.equal(energy(d, rate * 0.28) > 0.01, material === 'iron')
  }
}
