import assert from 'node:assert/strict'
import { STRIKES, strikeSound, surfaceStrike } from './surfaceFoley.ts'

const energy = (d: Float32Array, from: number, to = d.length) => d.subarray(from, to).reduce((sum, v) => sum + v * v, 0)

// Glass and loose paper over tile share the brittle impact. The unnamed
// scaffold batch gets the short, non-ringing default.
for (const [mesh, sound] of [
  ['Asylum wood', 'wood'], ['Asylum iron', 'iron'], ['Asylum wall', 'plaster'], ['', 'plaster'],
  ['Asylum floor', 'tile'], ['Asylum paper', 'tile'], ['Asylum glass', 'tile'],
]) {
  assert.equal(surfaceStrike(mesh, 2).sound, sound)
}
assert.equal(surfaceStrike('', 0).delay, 0)
assert.ok(Math.abs(surfaceStrike('', 19).delay - 0.1082) < 0.0001)

for (const rate of [44100, 48000]) {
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
