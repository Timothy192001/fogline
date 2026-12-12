import assert from 'node:assert/strict'
import { MARKET, trade, traderToday } from './market.ts'

const stock = { food: 7, medicine: 0, ammo: 0, materials: 0, fuel: 0 }
assert.ok(trade(stock, 'food', 'medicine', 1))
assert.equal(stock.food, 7 - MARKET.give); assert.equal(stock.medicine, 1)
assert.equal(trade(stock, 'food', 'food', 1), false)
assert.equal(trade(stock, 'ammo', 'food', 1), false, 'nothing to give')
assert.ok(traderToday(3) && !traderToday(4))
assert.ok(trade(stock, 'food', 'ammo', 3))
assert.equal(stock.food, 7 - MARKET.give - MARKET.traderGive)
console.log('market ok')
