import assert from 'node:assert/strict'
import { DEFENCES, place, whyNotPlace, repair, repairCost, wear, steer, pushOut, minesAt, inPit, loadDefences, canBe, type Placed } from './defences.ts'

const stock = { food: 10, medicine: 0, ammo: 500, materials: 30, fuel: 5 }
const gunAt = DEFENCES.sockets.findIndex((s) => !s.field)
// fields take field defences, the fire step takes the gun; one to a socket; it costs supplies
assert.ok(canBe(0, 'wire') && !canBe(0, 'gun') && canBe(gunAt, 'gun') && !canBe(gunAt, 'sandbags'))
let r = place([], 0, 'sandbags', stock)!
assert.equal(r.stock.materials, 30 - 8)
assert.equal(whyNotPlace(r.list, 0, 'wire', r.stock), 'Something is there already')
assert.equal(whyNotPlace([], 1, 'wire', { ...stock, materials: 1 }), 'Not enough supplies')
r = place(r.list, gunAt, 'gun', r.stock)!
assert.equal(r.stock.ammo, 350)
assert.equal(place(r.list, 1, 'gun', r.stock), null)
// wear and repair
const bags = r.list[0]
assert.ok(!wear(bags, 30))
assert.equal(bags.hp, 70)
assert.deepEqual(repairCost(bags), { materials: 2 }) // 8 x 0.3 x 0.8 = 1.92, rounded up
const fixed = repair(r.list, 0, r.stock)!
assert.equal(fixed.list[0].hp, 100)
assert.equal(fixed.stock.materials, r.stock.materials - 2)
assert.equal(repair(fixed.list, 0, fixed.stock), null) // whole already
assert.ok(wear(bags, 200) && bags.hp === 0 && !wear(bags, 5))
// zombies: slowed in wire, steered round sandbags, pushed back out of them; mines spread; the pit
const k = DEFENCES.sockets[2]
const list: Placed[] = [{ s: 2, id: 'sandbags', hp: 100 }, { s: 4, id: 'wire', hp: 100 }]
const w = DEFENCES.sockets[4]
assert.ok(steer(list, w.x, w.z)[1] < 1)
assert.equal(steer(list, w.x + 20, w.z)[1], 1)
assert.ok(steer(list, k.x + 2, k.z - 2)[0] > 0 && steer(list, k.x - 2, k.z - 2)[0] < 0) // the ends: round it
assert.equal(steer(list, k.x + 0.5, k.z - 2)[0], 0) // the middle: at it
assert.equal(steer(list, k.x + 2, k.z + 3)[0], 0) // already past it
const pos = { x: k.x, z: k.z - 0.1 }
assert.ok(pushOut(list, pos) && pos.z < k.z - DEFENCES.kinds.sandbags.half[1])
list[0].hp = 0
assert.ok(!pushOut(list, { x: k.x, z: k.z }) && steer(list, k.x + 2, k.z - 2)[0] === 0) // broken: walk through
assert.equal(minesAt(0).length, DEFENCES.kinds.mines.count)
assert.ok(inPit({ s: 1, id: 'petrol', hp: 100 }, DEFENCES.sockets[1].x + 1, DEFENCES.sockets[1].z))
// loading: bad entries dropped, health clamped, one per socket
assert.deepEqual(loadDefences([{ s: 0, id: 'wire', hp: 140 }, { s: 0, id: 'mines', hp: 50 }, { s: gunAt, id: 'wire', hp: 9 }, { s: 99, id: 'gun' }, 'x']), [{ s: 0, id: 'wire', hp: 100 }])
assert.deepEqual(loadDefences(null), [])
console.log('defences ok')
