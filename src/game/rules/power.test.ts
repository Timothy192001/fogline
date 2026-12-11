import assert from 'node:assert/strict'
import { POWER, PowerState, lampSpots, lampDelay } from './power.ts'
import { NET } from './trenchnet.ts'

const p = new PowerState()
assert.equal(p.on, false)
assert.equal(p.objective(), 'Start the generator')
const [gx, gz] = NET.slots.generator
assert.equal(p.lampOn(gx, gz, 0, 0.9), false)
assert.equal(p.start(), true)
assert.equal(p.start(), false) // once
assert.equal(p.objective(), null)
assert.equal(p.lampOn(gx, gz, gx, gz), false) // still coughing
p.update(POWER.catchT + 0.01)
assert.equal(p.lampOn(gx, gz, gx, gz + 0.1), true)
assert.equal(p.lampOn(gx, gz, -90, 0.9), false) // far ones come on later
p.update(5)
assert.equal(p.lampOn(gx, gz, -90, 0.9), true)
assert.ok(lampDelay(gx, gz, -90, 0.9) > lampDelay(gx, gz, 10, 0.9))
// lamps: along both trenches, none in the gap where the communication trench leaves
const L = lampSpots()
assert.ok(L.length >= 14 && L.length <= 24, String(L.length))
for (const [x, , z] of L) if (z < 2) assert.ok(Math.abs(x - NET.comm[0][0]) >= 2)
assert.ok(L.some(([, , z]) => z > 30))
p.reset()
assert.equal(p.on, false)
console.log('power ok')
