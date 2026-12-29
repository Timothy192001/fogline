import assert from 'node:assert/strict'
import { FLASHLIGHT } from './lighting.ts'
import { directLight, lockOpacity, spotWeight } from './trackingLight.ts'

assert.equal(directLight(4, 2, 0, 2), 1)
assert.equal(directLight(4, 2, 4, 2), (1 - 1 / 16) ** 2)
assert.equal(directLight(42, 11, 11, 1.5), 0)
assert.equal(directLight(42, 15, 11, 1.5), 0)
assert.ok(Number.isFinite(directLight(42, 0, 11, 1.5)))

const { angle, intensity, range, muzzleIntensity } = FLASHLIGHT
const core = Math.cos(angle * (1 - 0.78)), edge = Math.cos(angle)
assert.equal(spotWeight(1, angle, 0.78), 1)
assert.equal(spotWeight(edge, angle, 0.78), 0)
assert.equal(spotWeight(-1, angle, 0.78), 0)
assert.equal(spotWeight(1, angle, 0), 1)
assert.ok(Math.abs(spotWeight((core + edge) / 2, angle, 0.78) - 0.5) < 1e-8)

const dimHall = directLight(1.35, 2.7, 4.2, 2) + directLight(1.7, 3.8, 4.2, 2)
assert.equal(lockOpacity(dimHall, Infinity), 0)
for (const light of [
  directLight(intensity, 6, range, 1.3), // chest beam
  directLight(42, 7, 11, 1.5), // partner
  directLight(muzzleIntensity, 6, 10, 2),
  directLight(1.35, 1.5, 4.2, 2), // just under a sconce
]) assert.equal(lockOpacity(light, Infinity), 1)

// A sweep through the fringe can maintain an existing lock but cannot
// acquire a different target. The fade runs on elapsed simulation time.
assert.equal(lockOpacity(0.28, Infinity), 0)
assert.equal(lockOpacity(0.28, 0.07), 1)
assert.equal(lockOpacity(dimHall, 0.06), 0.5)
assert.equal(lockOpacity(dimHall, 0.12), 0)
assert.equal(lockOpacity(dimHall, 1), 0)
assert.equal(lockOpacity(1, 0.08), 1)
console.log('bodycam trial tracker lighting tests passed')
