import assert from 'node:assert/strict'
import { pickTarget, meleeDamage, MELEE } from './melee.ts'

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
console.log('melee tests passed')
