import assert from 'node:assert/strict'
import { pickTarget, pickTargets, meleeDamage, meleeFor, meleeOffer, MELEE } from './melee.ts'

const butt = MELEE.butt
// facing -z (yaw 0)
const list = [
  { x: 0, z: -1.5, alive: true }, // in front, close
  { x: 0, z: -3, alive: true }, // too far
  { x: 1.5, z: 0, alive: true }, // to the side
  { x: 0, z: 1.2, alive: true }, // behind
  { x: 0.3, z: -1.0, alive: false }, // dead
]
assert.equal(pickTarget(list, 0, 0, 0, butt), 0)
assert.equal(pickTarget(list, 0, 0, Math.PI, butt), 3, 'turned round: the one behind')
assert.equal(pickTarget(list, 0, 0, -Math.PI / 2, butt), 2, 'turned right (yaw -90): the one on the +x side')
assert.equal(pickTarget([{ x: 0, z: -5, alive: true }], 0, 0, 0, butt), -1)
// a crawler (150 hp) dies to 2 body blows
const crawlerHp = 150
const t = meleeDamage(butt, 'crawler', 'torso').amount
assert.ok(t * 2 >= crawlerHp && t < crawlerHp, '2 body blows kill a crawler')
assert.equal(meleeDamage(butt, 'shambler', 'head').kills, true)
assert.equal(meleeDamage(butt, 'tank', 'head').kills, false, "a tank's head doesn't cave in")
// Step 42: three melee weapons that differ
const { bayonet, club, spade } = MELEE
assert.ok(bayonet.reach > butt.reach && bayonet.reach > club.reach && bayonet.cone < butt.cone, 'bayonet: longest reach, narrow')
assert.ok(club.cone > butt.cone && club.hits === 2 && club.stun > 0 && club.windup > butt.windup, 'club: wide, two at once, knocks down, slow')
assert.ok(spade.windup + spade.recover < butt.windup + butt.recover && spade.stamina < butt.stamina && spade.dig < 1, 'spade: fast, cheap, digs')
for (const d of [bayonet, club, spade]) assert.ok(d.sound && d.blow)
// the club takes the two nearest in its arc, not one behind
const crowd = [{ x: 0, z: -1.8, alive: true }, { x: 1.2, z: -1.0, alive: true }, { x: -0.5, z: -1.2, alive: true }, { x: 0, z: 1, alive: true }]
assert.deepEqual(pickTargets(crowd, 0, 0, 0, club), [2, 1])
assert.deepEqual(pickTargets(crowd, 0, 0, 0, butt), [2])
assert.deepEqual(pickTargets(crowd, 0, 0, 0, bayonet), [0], 'the narrow stab only reaches the one straight ahead')
// two bayonet stabs kill a shambler (150 hp)
assert.ok(meleeDamage(bayonet, 'shambler', 'torso').amount * 2 >= 150)
// the bayonet is only on a rifle
assert.equal(meleeFor('bayonet', 'rifle').id, 'bayonet')
assert.equal(meleeFor('bayonet', 'pistol').id, 'butt')
assert.equal(meleeFor('bayonet', 'smg', true).id, 'bayonet', 'with a bayonet lug fitted')
assert.equal(meleeFor('club', 'pistol').id, 'club')
// racks: one melee weapon carried
assert.deepEqual(meleeOffer('club', 'club'), { kind: 'have' })
assert.deepEqual(meleeOffer('club', 'butt'), { kind: 'take', cost: 900, drops: null })
assert.deepEqual(meleeOffer('spade', 'club'), { kind: 'take', cost: 0, drops: 'club' })
console.log('melee tests passed')
