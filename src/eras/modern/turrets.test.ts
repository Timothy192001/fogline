import assert from 'node:assert/strict'
import { TURRET, newTurret, turretStep } from './turrets.ts'

const t = newTurret(0, 0)
const stock = { ammo: 1 }
const dead = [{ uid: 1, x: 10, z: 0 }, { uid: 2, x: 5, z: 0 }, { uid: 3, x: 100, z: 0 }]
assert.equal(turretStep(t, 0.1, dead, stock, false), null, 'no power, no shots')
assert.equal(turretStep(t, 0.1, dead, stock, true), 2, 'the nearest')
assert.equal(stock.ammo, 0)
assert.equal(t.loose, TURRET.roundsPerAmmo - 1)
assert.equal(turretStep(t, 0.1, dead, stock, true), null, 'cooling down')
let shots = 1
for (let i = 0; i < 200; i++) if (turretStep(t, TURRET.everySec, dead, stock, true) !== null) shots++
assert.equal(shots, TURRET.roundsPerAmmo, 'one unit of ammo = roundsPerAmmo shots, then it stops')
assert.equal(turretStep(newTurret(0, 0), 1, [{ uid: 3, x: 100, z: 0 }], { ammo: 5 }, true), null, 'out of range')
console.log('turrets ok')
