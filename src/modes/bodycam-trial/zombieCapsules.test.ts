import assert from 'node:assert/strict'
import { firstHit, makeZombie, place, strike } from './zombieBrain.ts'
import { zombieCapsules } from './zombieCapsules.ts'

// Column-major world transforms. Roll the head alone while the neck stays put.
function bone(y: number, roll = 0, z = -3) {
  const c = Math.cos(roll), s = Math.sin(roll)
  return { matrixWorld: { elements: [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, y, z, 1] } }
}
const bones = new Map([['Head', bone(1.5)], ['neck_01', bone(1.43)]])
const aim = (x: number, y: number, field = false) =>
  firstHit([x, y, 0], [0, 0, -1], zombieCapsules(bones, field))?.part

assert.equal(aim(0, 1.6), 'head')
assert.equal(aim(0.12, 1.6), undefined, 'clear of the temple')
assert.equal(aim(0, 1.38), 'torso')
const zombie = makeZombie(101)
place(zombie, 0, -3, 0, 'shamble')
assert.equal(strike(zombie, aim(0, 1.38)!, 0, -1), false)
assert.equal(zombie.mode, 'stagger')

const field = zombieCapsules(bones, true)
assert.equal(field.length, 1)
assert.equal(field[0].radius, 0.13)
assert.equal(aim(0.12, 1.6, true), 'head')
for (const side of [-1, 1]) {
  bones.set('Head', bone(1.5, side * Math.PI / 3))
  assert.equal(aim(-side * 0.17, 1.57), 'head', 'leaning into the shot')
  assert.equal(aim(0, 1.69), undefined, 'vacated crown')
  assert.deepEqual(zombieCapsules(bones, true), field, 'Daybreak keeps its neck axis')
}

// A forearm in front of the face still catches the shot first.
bones.set('Head', bone(1.5))
bones.set('lowerarm_l', bone(1.54, 0, -2.6))
bones.set('hand_l', bone(1.68, 0, -2.6))
assert.equal(aim(0, 1.6), 'limb')
bones.delete('hand_l')
assert.equal(aim(0, 1.6), 'head')
assert.equal(strike(zombie, aim(0, 1.6)!, 0, -1), true)
console.log('Bodycam posed head hit tests passed')
