import assert from 'node:assert/strict'
import { impactPan, vestImpact } from './vestImpact.ts'

const wearer = { x: 1, z: -3 }
const right = { x: 1, z: 0 }
const side = impactPan(wearer, { x: 2, z: -3 }, right)
assert.ok(side > 0 && side < 0.5)
assert.equal(impactPan(wearer, { x: 0.5, z: -3 }, right), -side)
assert.equal(impactPan(wearer, wearer, right), 0)
const ahead = { x: 1, z: -4 }
assert.equal(impactPan(wearer, ahead, right), 0)
assert.equal(impactPan(wearer, ahead, { x: 0, z: -1 }), side)
assert.equal(impactPan(wearer, ahead, { x: 0, z: 1 }), -side)

for (const sr of [22050, 44100, 48000, 96000]) {
  for (const seed of [31, 48, 65, 82]) {
    const data = vestImpact(sr, seed)
    assert.ok(data.length < sr / 4)
    assert.ok(data.every(x => Math.abs(x) <= 0.851))
    assert.equal(Math.abs(data[0]), 0)
    assert.equal(Math.abs(data[data.length - 1]), 0)
    const energy = (from: number, to: number) => {
      const chunk = data.subarray(sr * from, sr * to)
      return chunk.reduce((sum, x) => sum + x * x, 0) / chunk.length
    }
    const cloth = energy(0.08, 0.15)
    assert.ok(energy(0, 0.03) > 4 * cloth, 'impact dominates the cloth tail')
    assert.ok(cloth > 0.001 && cloth > 4 * energy(0.18, 0.23), 'audible rub fades away')
  }
}
