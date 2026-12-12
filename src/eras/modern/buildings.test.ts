import assert from 'node:assert/strict'
import { BUILDINGS, BUILD, snap, footprint, canPlace, spendBuildPoints, buildingFacts, applyBuildings, moraleFacts, type Placed } from './buildings.ts'
import { newColony, dayTick } from './colony.ts'
import { rollSurvivor } from './people.ts'
import { seeded } from '../../director/director.ts'

// the plan's costs
const want: Record<string, [number, number]> = { bunkhouse: [6, 40], garden: [5, 30], raintanks: [4, 20], kitchen: [8, 50], infirmary: [10, 60], workshop: [10, 60], watchtower: [8, 40], storage: [6, 30], generator: [12, 60], radiomast: [10, 50], bench: [12, 60] }
for (const [id, [m, bp]] of Object.entries(want)) { const b = BUILDINGS[id as keyof typeof BUILDINGS]; assert.equal(b.materials, m, id); assert.equal(b.bp, bp, id); assert.equal(b.w % 2, 0); assert.equal(b.d % 2, 0) }
assert.equal(BUILDINGS.infirmary.medicine, 2); assert.ok(BUILDINGS.radiomast.needsPower && BUILDINGS.bench.needsPower)
// grid
assert.deepEqual(snap('bunkhouse', 0.7, 0.4), { x: 1, z: 0 }, '6 x 4: edges on 2 m lines')
assert.deepEqual(snap('watchtower', 3.1, -2.9), { x: 3, z: -3 })
assert.deepEqual(footprint({ id: 'bunkhouse', x: 1, z: 0, rot: 1 }), { x0: -1, x1: 3, z0: -3, z1: 3 })
// placing
const yard = [{ x0: -20, x1: 20, z0: -15, z1: 15 }]
const money = { materials: 50, medicine: 0, power: false, research: [], leader: null }
const placed: Placed[] = []
assert.deepEqual(canPlace({ id: 'bunkhouse', x: 1, z: 0, rot: 0 }, placed, yard, money), { ok: true })
placed.push({ id: 'bunkhouse', x: 1, z: 0, rot: 0, bpDone: 0, done: false })
assert.equal(canPlace({ id: 'garden', x: 3, z: 1, rot: 0 }, placed, yard, money).ok, false, 'overlap')
assert.equal(canPlace({ id: 'garden', x: 7, z: 1, rot: 0 }, placed, yard, money).ok, true, 'touching edges is fine')
assert.equal(canPlace({ id: 'garden', x: 19, z: 1, rot: 0 }, placed, yard, money).ok, false, 'outside the yard')
assert.equal(canPlace({ id: 'radiomast', x: -9, z: -9, rot: 0 }, placed, yard, money).ok, false, 'needs power')
assert.equal(canPlace({ id: 'infirmary', x: -9, z: -9, rot: 0 }, placed, yard, money).ok, false, 'needs medicine')
assert.equal(canPlace({ id: 'bunkhouse', x: -9, z: -9, rot: 0 }, placed, yard, { ...money, materials: 5 }).ok, false, 'too poor')
assert.equal(canPlace({ id: 'barracks', x: -9, z: -9, rot: 0 }, placed, yard, money).ok, false, 'leader building')
const full = Array.from({ length: BUILD.maxBuildings }, (_, i): Placed => ({ id: 'raintanks', x: -19 + (i % 10) * 4, z: -13 + Math.floor(i / 10) * 4, rot: 0, bpDone: 0, done: false }))
assert.equal(canPlace({ id: 'raintanks', x: 15, z: 13, rot: 0 }, full, yard, money).ok, false, 'max 24')
// build points
const queue: Placed[] = [{ id: 'garden', x: 0, z: 0, rot: 0, bpDone: 0, done: false }, { id: 'watchtower', x: 9, z: 0, rot: 0, bpDone: 0, done: false }]
assert.deepEqual(spendBuildPoints(queue, 25), { left: 0, finished: [] })
assert.deepEqual(spendBuildPoints(queue, 20), { left: 0, finished: ['Garden'] })
assert.deepEqual(spendBuildPoints(queue, 100), { left: 75, finished: ['Watchtower'] })
// effects show in the daily report
const f = rollSurvivor(seeded(1)); f.job = 'farmer'; f.modern = []
const c = newColony([f], { food: 5 })
const town: Placed[] = [{ id: 'garden', x: 0, z: 0, rot: 0, bpDone: 30, done: true }, { id: 'bunkhouse', x: 10, z: 0, rot: 0, bpDone: 40, done: true }, { id: 'watchtower', x: -10, z: 0, rot: 0, bpDone: 40, done: true }]
applyBuildings(c, town)
const rep = dayTick(c, seeded(2))
assert.ok(rep.some((l) => /garden gave 1.5 food/.test(l)), rep.join(' / '))
assert.equal(buildingFacts(town).beds, 4)
assert.deepEqual(moraleFacts(c, town, { pillarLeader: false, hotheads: 0 }), { watchtower: true, beds: 4, people: 1, hotMeals: false, power: false, pillarLeader: false, hotheads: 0 })
// the garden dries up after day 10 without rain tanks
c.day = 11; applyBuildings(c, town); assert.equal(c.farms, 0)
applyBuildings(c, [...town, { id: 'raintanks', x: 0, z: 10, rot: 0, bpDone: 20, done: true }]); assert.equal(c.farms, 1)
// a generator gives power until the fuel runs out
const g = newColony([f], { food: 9, fuel: 3 })
applyBuildings(g, [{ id: 'generator', x: 0, z: 0, rot: 0, bpDone: 60, done: true }])
dayTick(g, seeded(1)); assert.equal(g.power, true); dayTick(g, seeded(1)); assert.equal(g.power, false)
assert.equal(buildingFacts([{ id: 'storage', x: 0, z: 0, rot: 0, bpDone: 30, done: true }]).storageCap, 60)
console.log('holdfast building tests passed')
