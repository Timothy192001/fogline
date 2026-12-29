import assert from 'node:assert/strict'
import { CONTACT_STRIDE, FALLEN, FEET, REACH, writeContact } from './contacts.ts'

const data = new Float32Array(2 * CONTACT_STRIDE)
const heel = { x: 1, y: 2.08, z: -6 }
const toe = { x: 1.125, y: 1.98, z: -6 }
const floor = 2
const radius = FEET[0][2]

// Neither shoe penetration nor a raised floor should lift the contact.
assert.equal(writeContact(data, 0, heel, toe, radius, floor), 1)
assert.deepEqual([...data.slice(0, CONTACT_STRIDE)], [1, 0, -6, Math.fround(radius), 1.125, 0, -6])

// Keep a planted toe while the heel clears the floor, even beyond the fade.
const lifted = { ...heel, y: floor + 0.5 }
assert.equal(writeContact(data, 1, lifted, toe, radius, floor), 2)
assert.equal(data[CONTACT_STRIDE + 1], Math.fround(0.5 - radius))
assert.equal(data[CONTACT_STRIDE + 5], 0)

// Airborne segments consume no slots. Reuse the same buffer as the body falls.
const before = data.slice()
for (const [, , r] of [...FEET, ...FALLEN]) {
  const high = { ...toe, y: floor + r * (1 + REACH) + 0.001 }
  assert.equal(writeContact(data, 0, high, high, r, floor), 0)
  assert.equal(writeContact(data, 2, heel, toe, r, floor), 2)
}
assert.deepEqual(data, before)
const hip = { x: -1, y: 2.11, z: -4 }
const chest = { x: -1, y: 2.2, z: -4.375 }
const torso = FALLEN[0][2]
assert.equal(writeContact(data, 0, hip, chest, torso, floor), 1)
assert.deepEqual([...data.slice(0, CONTACT_STRIDE)],
  [-1, 0, -4, Math.fround(torso), -1, Math.fround(0.2 - torso), -4.375])

console.log('bodycam floor contact tests passed')
