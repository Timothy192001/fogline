import assert from 'node:assert/strict'
import { KIND_MIX, SPECIAL, pickKind, swarmKind, screechStep, bloaterWalls, gasDps, hitShare, grab } from './specials.ts'

// mixes: shares stay under 1, early swarms are walkers and runners only, later ones bring specials
for (const row of KIND_MIX.swarm) assert.ok(Object.values(row.mix).reduce((a, b) => a + (b ?? 0), 0) < 0.6)
assert.equal(pickKind({ runner: 0.2 }, 0.1), 'runner')
assert.equal(pickKind({ runner: 0.2 }, 0.5), 'walker')
const kinds = (day: number) => new Set(Array.from({ length: 200 }, (_, i) => swarmKind(day, i / 200)))
assert.deepEqual([...kinds(1)].sort(), ['runner', 'walker'])
assert.ok(kinds(20).has('armoured') && kinds(20).has('listener') && kinds(20).has('bloater'))
// a screech: only while hunting you within range, every few seconds
const t = { t: 0.5 }
assert.equal(screechStep(t, 0.2, true, 30), false)
assert.equal(screechStep(t, 0.6, true, 5), true)
assert.equal(t.t, SPECIAL.screech.everySec)
assert.equal(screechStep(t, 1, true, 5), false)
// a bloater bursts against the walls within 4 m
const hurt = bloaterWalls(0, 0, [{ x: 3, z: 0, hp: 100 }, { x: 6, z: 0, hp: 100 }, { x: 1, z: 1, hp: 0 }])
assert.deepEqual(hurt, [{ i: 0, damage: SPECIAL.bloater.wallDamage }])
assert.equal(gasDps([{ x: 0, z: 0, t: 1 }], 1, 1), SPECIAL.bloater.gasDps)
assert.equal(gasDps([{ x: 0, z: 0, t: 99 }], 1, 1), 0)
// armour: a shot from the front barely hurts; from behind or at the legs it does
assert.ok(hitShare('armoured', 0, 0, 10, 0, 0, 'body') < 0.3) // it faces +z, the shooter is at +z
assert.equal(hitShare('armoured', 0, 0, -10, 0, 0, 'body'), 1)
assert.equal(hitShare('armoured', 0, 0, 10, 0, 0, 'limb'), 1)
assert.equal(hitShare('walker', 0, 0, 10, 0, 0, 'body'), 1)
// the listener's grab
assert.deepEqual(grab(1), { damage: 0, knives: 0, killsIt: true })
assert.equal(grab(0).damage, 9999)
console.log('specials ok')
