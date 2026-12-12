import assert from 'node:assert/strict'
import { newKit, lootGun, researchGuns, nextGun, pickThrown, fireWear, craft, canCraft, nextCraft, launch, fly, blast, CRAFT, MAX_THROWN } from './kit.ts'
import { MODERN_THROWN } from './arms.ts'

const k = newKit()
assert.deepEqual(k.guns, ['pistol'])
assert.equal(lootGun(k, 'shotgun'), 'pump')
assert.equal(lootGun(k, 'shotgun'), 'revolver')
assert.equal(lootGun(k, 'shotgun'), null)
assert.deepEqual(researchGuns(k, ['scavenging']), [])
assert.deepEqual(researchGuns(k, ['firearms']), ['carbine', 'smg'])
assert.deepEqual(researchGuns(k, ['firearms']), [])
assert.equal(nextGun(k, 'pistol'), 'pump')
assert.equal(nextGun(k, 'smg'), 'pistol')
// thrown: you start with a lure; the pick skips what you have none of
assert.equal(pickThrown(k, 'pipebomb'), 'lure')
// wear: a new gun never jams; a worn one can
assert.equal(fireWear(k, 'pistol', 0), false)
assert.ok((k.cond.pistol ?? 1) < 1)
k.cond.pistol = 0.05
assert.equal(fireWear(k, 'pistol', 0.001), true)
// crafting from the colony's stock
const stock = { materials: 10, fuel: 1 }
assert.ok(craft(k, 'pipebomb', stock))
assert.deepEqual(stock, { materials: 10 - CRAFT.pipebomb.materials, fuel: 0 })
assert.equal(k.thrown.pipebomb, 1)
assert.equal(canCraft(k, 'molotov', stock), false) // no fuel
assert.equal(nextCraft(k, stock), 'lure')
k.thrown.lure = MAX_THROWN
assert.equal(nextCraft(k, stock), 'knife')
assert.ok(craft(k, 'nailbat', { materials: 9, fuel: 0 }))
assert.equal(k.melee, 'nailbat')
// a throw: it arcs, lands; a pipe bomb goes off at its fuse
const f = launch('molotov', { x: 0, y: 1.5, z: 0 }, { x: 0, y: 0, z: 1 })
let ev = null, n = 0
while (!ev && n++ < 400) ev = fly(f, 1 / 60)
assert.equal(ev, 'land')
assert.ok(f.z > 4 && f.z < 15, `molotov landed at ${f.z}`)
const b = launch('pipebomb', { x: 0, y: 1.5, z: 0 }, { x: 1, y: 0, z: 0 })
let bang = false
for (let i = 0; i < 60 * 5 && !bang; i++) bang = fly(b, 1 / 60) === 'bang'
assert.ok(bang)
assert.ok(Math.abs(b.t - MODERN_THROWN.pipebomb.grenade.fuse) < 0.05)
assert.equal(blast(0), MODERN_THROWN.pipebomb.grenade.damage)
assert.equal(blast(99), 0)
assert.ok(craft(k, 'axe', { materials: 6, fuel: 0 }))
assert.equal(k.melee, 'axe')
const st2 = { materials: 4, fuel: 0, ammo: 1 }
assert.equal(canCraft(k, 'ammo', st2), false, 'ammo needs the Armoury')
assert.ok(craft(k, 'ammo', st2, { armoury: true })); assert.equal(st2.ammo, 2); assert.equal(st2.materials, 2)
console.log('kit ok')
import { loadKit } from './kit.ts'
const back = loadKit(JSON.parse(JSON.stringify({ guns: ['pump', 'laser'], cond: { pump: 0.5 }, melee: 'axe', thrown: { molotov: 9 }, knives: 2 })))
assert.deepEqual(back.guns, ['pistol', 'pump'])
assert.equal(back.cond.pump, 0.5)
assert.equal(back.melee, 'axe')
assert.equal(back.thrown.molotov, MAX_THROWN)
assert.equal(back.knives, 2)
assert.deepEqual(loadKit(null), newKit())
console.log('kit save ok')
