import assert from 'node:assert/strict'
import { modernGun, modernMelee } from './arms.ts'
import { newGunner, trigger, startReload, tickGunner, shotDamage, swing, blowLands, roundsLeft, newHealth, stepHealth, FIGHT } from './fight.ts'
import { PLAYER_HP } from './deadsim.ts'

const pistol = modernGun('pistol')
const g = newGunner(pistol)
assert.equal(g.mag, 15)
// one shot per press, the interval between
assert.equal(trigger(g, pistol, true, true).shot, true)
assert.equal(trigger(g, pistol, true, true).shot, false, 'cooling')
tickGunner(g, pistol, pistol.interval + 0.01, { ammo: 0 })
assert.equal(trigger(g, pistol, true, false).shot, false, 'not automatic')
assert.equal(trigger(g, pistol, true, true).shot, true)
// empty: a click, then a reload draws from the colony's ammo
g.mag = 0; tickGunner(g, pistol, 1, { ammo: 0 })
assert.equal(trigger(g, pistol, false, true).empty, true)
const stock = { ammo: 2 }
assert.equal(roundsLeft(g, stock.ammo), 2 * FIGHT.roundsPerAmmo)
assert.ok(startReload(g, pistol, stock.ammo))
assert.equal(tickGunner(g, pistol, pistol.reload + 0.01, stock), 'loaded')
{ const units = Math.ceil(15 / FIGHT.roundsPerAmmo); assert.equal(g.mag, 15); assert.equal(stock.ammo, 2 - units); assert.equal(g.loose, units * FIGHT.roundsPerAmmo - 15) }
// nothing left: no reload
g.mag = 0; g.loose = 0
assert.equal(startReload(g, pistol, 0), false)
// an automatic fires while held
const smg = modernGun('smg'); const s = newGunner(smg)
let n = 0
for (let i = 0; i < 100; i++) { if (trigger(s, smg, true, false).shot) n++; tickGunner(s, smg, 0.01, { ammo: 0 }) }
assert.ok(n >= 12 && n <= 15, String(n))
// damage: head, body, and falloff with distance
assert.equal(shotDamage(pistol, 'head', 5), 999)
assert.ok(shotDamage(pistol, 'body', 5) > shotDamage(pistol, 'limb', 5))
assert.ok(shotDamage(pistol, 'body', 80) < shotDamage(pistol, 'body', 10))
// melee: the blow lands after the windup, and you can't swing again until it recovers
const bar = modernMelee('crowbar'); const m = newGunner(pistol)
assert.ok(swing(m, bar)); assert.equal(swing(m, bar), false)
assert.equal(blowLands(m, bar.windup / 2), false); assert.equal(blowLands(m, bar.windup), true); assert.equal(blowLands(m, 1), false)
// health: hits, regen after a quiet spell, going down
const h = newHealth()
assert.equal(stepHealth(h, 0.1, 30), false); assert.equal(h.hp, 70)
stepHealth(h, PLAYER_HP.regenAfter - 1, 0); assert.equal(h.hp, 70)
stepHealth(h, 2, 0); assert.ok(h.hp > 70)
assert.equal(stepHealth(h, 0.1, 999), true); assert.equal(h.hp, 0)
console.log('fight ok')
