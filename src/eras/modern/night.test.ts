import assert from 'node:assert/strict'
import { NIGHT, inCone, runnerSees, lit, pursuitLevel, Pursuit, dawnRank, outsideMul, walkerSpeedMul } from './night.ts'

// cones: facing +z
assert.ok(inCone({ x: 0, z: 0 }, 0, 50, 70, { x: 0, z: 30 }))
assert.ok(inCone({ x: 0, z: 0 }, 0, 50, 70, { x: Math.tan((34 * Math.PI) / 180) * 30, z: 30 }))
assert.equal(inCone({ x: 0, z: 0 }, 0, 50, 70, { x: Math.tan((36 * Math.PI) / 180) * 30, z: 30 }), false)
assert.equal(inCone({ x: 0, z: 0 }, 0, 50, 70, { x: 0, z: -10 }), false)
assert.equal(inCone({ x: 0, z: 0 }, 0, 50, 70, { x: 0, z: 51 }), false)
assert.ok(runnerSees({ x: 0, z: 0, yaw: Math.PI / 2 }, { x: 40, z: 0 }))
assert.equal(runnerSees({ x: 0, z: 0, yaw: Math.PI / 2 }, { x: -40, z: 0 }), false)

// light cone rule
const fl = [{ x: 0, z: 0, yaw: 0, rangeM: 20, deg: 60, on: true }]
assert.ok(lit(fl, { x: 0, z: 10 }))
assert.equal(lit(fl, { x: 0, z: -10 }), false)
assert.equal(lit([{ ...fl[0], on: false }], { x: 0, z: 10 }), false)

// pursuit levels
assert.deepEqual([0, 1, 2, 3, 5, 6, 9, 10, 30].map(pursuitLevel), [0, 1, 1, 2, 2, 3, 3, 4, 4])
const p = new Pursuit()
p.update(0.1, 6, true)
assert.equal(p.level, 3)
p.update(NIGHT.pursuitCoolSec - 1, 0, false)
assert.equal(p.level, 3)
p.update(1, 0, false)
assert.equal(p.level, 2)
for (let i = 0; i < 10; i++) p.update(NIGHT.pursuitCoolSec, 0, false)
assert.equal(p.level, 0)
assert.equal(p.peak, 3)
assert.equal(Pursuit.called({ x: 0, z: 0 }, [{ x: 10, z: 0 }, { x: 29, z: 0 }, { x: 31, z: 0 }]), 2)

// dawn rank
assert.equal(dawnRank({ seen: false, peak: 0 }), 'Unseen')
assert.equal(dawnRank({ seen: true, peak: 0 }), 'Seen')
assert.equal(dawnRank({ seen: true, peak: 2 }), 'Chased')
assert.deepEqual(outsideMul(true, false), { xp: 2, loot: 1.5 })
assert.deepEqual(outsideMul(true, true), { xp: 1, loot: 1 })
assert.equal(walkerSpeedMul(true), 1.15)
console.log('night ok')
