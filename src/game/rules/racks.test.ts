import assert from 'node:assert/strict'
import { RACKS, rackOffer, ammoPrice, rackLabel, afterBuy } from './racks.ts'

assert.equal(RACKS.price.shotgun, 1200)
assert.equal(ammoPrice('shotgun'), 600)
assert.equal(ammoPrice('mg'), 900)
// a new gun, with a free hand: nothing dropped
assert.deepEqual(rackOffer('shotgun', ['rifle'], 'rifle', true), { kind: 'gun', cost: 1200, drops: null })
// with two guns: the one in your hands goes
assert.deepEqual(rackOffer('shotgun', ['rifle', 'pistol'], 'pistol', true), { kind: 'gun', cost: 1200, drops: 'pistol' })
assert.deepEqual(afterBuy(['rifle', 'pistol'], 'pistol', 'shotgun'), ['rifle', 'shotgun'])
assert.deepEqual(afterBuy(['rifle', 'pistol'], 'rifle', 'mg'), ['mg', 'pistol'])
assert.deepEqual(afterBuy(['rifle'], 'rifle', 'mg'), ['rifle', 'mg'])
// three with Pack Mule
assert.deepEqual(rackOffer('mg', ['rifle', 'pistol'], 'rifle', true, 3), { kind: 'gun', cost: 1800, drops: null })
// one you carry: ammunition for half, or nothing if full
assert.deepEqual(rackOffer('rifle', ['rifle', 'pistol'], 'pistol', false), { kind: 'ammo', cost: 300 })
assert.deepEqual(rackOffer('rifle', ['rifle', 'pistol'], 'pistol', true), { kind: 'full', cost: 0 })
assert.match(rackLabel('Lewis gun', rackOffer('mg', ['rifle', 'pistol'], 'rifle', true)), /drops what you hold/)
assert.equal(rackLabel('Lewis gun', rackOffer('mg', ['rifle'], 'rifle', true)), 'buy the Lewis gun')
// every gun has a price and a rack; racks in the places the plan names
for (const s of RACKS.spots) assert.ok(RACKS.price[s.gun] > 0)
assert.equal(RACKS.spots.filter((s) => s.area === 'line').length, 3) // rifle, shotgun, and the self-loading pistol (Step 38)
assert.equal(RACKS.spots.filter((s) => s.area === 'support').length, 2) // revolver and the submachine gun
assert.equal(RACKS.spots.filter((s) => s.area === 'ruin').length, 1)
assert.ok(RACKS.boxCost > 0 && RACKS.boxCost < 100)
console.log('racks ok')
