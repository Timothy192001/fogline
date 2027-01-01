import assert from 'node:assert/strict'
import { DOWN, RISE, collapse, dark } from './down.ts'
import { riseSound } from './riseFoley.ts'

// Both contacts are after blackout, just as the vest starts to lift.
for (const reduced of [true, false]) {
  for (const t of [RISE.palm, RISE.boot]) {
    assert.ok(!dark(t, reduced))
    const height = (at: number) => 1 - collapse(at, reduced).drop
    assert.equal(height(t), height(t - 0.02))
    assert.ok(height(t + 0.02) > height(t))
  }
}

for (const sr of [22050, 44100, 48000, 96000]) {
  const energy = (d: Float32Array, from: number, to: number) => {
    const chunk = d.subarray(Math.floor(sr * from), Math.floor(sr * to))
    return chunk.reduce((sum, x) => sum + x * x, 0) / chunk.length
  }
  for (const seed of [31, 48, 97]) {
    const palm = riseSound(sr, seed, 'palmBrace'), boot = riseSound(sr, seed, 'bootPlant')
    assert.ok(palm.length / sr < RISE.boot - RISE.palm)
    assert.ok(boot.length / sr < DOWN.up - RISE.boot)
    for (const d of [palm, boot]) {
      assert.ok(d.every(x => Math.abs(x) <= 0.801))
      assert.equal(Math.abs(d[0]), 0)
      assert.equal(Math.abs(d[d.length - 1]), 0)
      assert.ok(energy(d, 0.1, 0.18) > 0.0001, 'friction after the impact')
    }
    // Weight lands immediately on the palm and later on the sole.
    assert.ok(energy(palm, 0, 0.025) > energy(palm, 0.03, 0.055))
    assert.ok(energy(boot, 0, 0.025) < energy(boot, 0.03, 0.055))
  }
}
