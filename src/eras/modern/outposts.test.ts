import assert from 'node:assert/strict'
import { seeded } from '../../director/director.ts'
import { placeNests, hurtNest, nestKilled, nestsLeft, nestWalkers, runnersInOpen, canClaim, maxOutposts, outpostYield, NESTS } from './outposts.ts'

const nests = placeNests(seeded(2))
assert.equal(nests.length, 3)
assert.equal(new Set(nests.map((n) => n.block)).size, 3)
assert.deepEqual(placeNests(seeded(2)), nests)
assert.equal(nestWalkers(nests), 12)

// bursts at 66% and 33%
const n = nests[0]
assert.deepEqual(hurtNest(n, 400), { bursts: 0, died: false })
assert.deepEqual(hurtNest(n, 200), { bursts: 1, died: false })
assert.deepEqual(hurtNest(n, 2000), { bursts: 1, died: true })
assert.deepEqual(hurtNest(n, 10), { bursts: 0, died: false })
const big = placeNests(seeded(3))[0]
assert.deepEqual(hurtNest(big, 5000), { bursts: 2, died: true })

// the rest grow 15%
nestKilled(nests)
assert.equal(nests[1].max, Math.round(NESTS.hp * 1.15))
assert.equal(nests[1].hp, nests[1].max)
assert.equal(nestsLeft(nests), 2)
nests[1].dead = true; nests[2].dead = true
assert.equal(runnersInOpen(nests), false)

// claiming
assert.equal(maxOutposts(4), 2); assert.equal(maxOutposts(10), 4)
const free = placeNests(seeded(5))
const held = free[0].block
const other = (['grocer', 'pharmacy', 'hardware', 'houses', 'school', 'police'] as const).find((b) => !free.some((x) => x.block === b))!
const base = { clearFor: 60, materials: 4, outposts: [] as never[], survivors: 2, nests: free }
assert.equal(canClaim(held, base).ok, false)
assert.ok(canClaim(other, base).ok)
assert.equal(canClaim(other, { ...base, clearFor: 30 }).ok, false)
assert.equal(canClaim(other, { ...base, materials: 3 }).ok, false)
assert.equal(canClaim(other, { ...base, outposts: ['x', 'y'] as never[] }).ok, false)

assert.deepEqual(outpostYield(['grocer', 'houses', 'school', 'grocer']), { stock: { food: 2 }, beds: 2, research: 5 })
console.log('outposts ok')
