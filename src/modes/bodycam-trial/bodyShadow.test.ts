import assert from 'node:assert/strict'
import { BODY_SHADOW, bodyShade, makeBodyShadow } from './bodyShadow.ts'

const chest = { x: 0.3, y: 1.4, z: -2 }
/** A sound `degrees` round from the way the chest faces. */
function around(degrees: number, { yaw = 0, pitch = 0, distance = 3, drop = 0 } = {}) {
  const a = yaw + degrees * Math.PI / 180, flat = Math.cos(pitch)
  return bodyShade(chest,
    { x: -Math.sin(yaw) * flat, y: Math.sin(pitch), z: -Math.cos(yaw) * flat },
    { x: chest.x - Math.sin(a) * distance, y: chest.y - drop, z: chest.z - Math.cos(a) * distance })
}

// Everything the lens can see is heard clean, and straight behind is not.
for (const degrees of [0, 30, 60, 80]) assert.equal(around(degrees), 0)
assert.ok(around(90) > 0 && around(90) < 0.12, 'barely starts at the shoulder')
assert.ok(around(180) > 0.999)

// Turning towards a sound only ever opens it up, evenly on both sides.
for (let degrees = 0; degrees < 180; degrees += 5) {
  assert.ok(around(degrees + 5) >= around(degrees))
  assert.ok(Math.abs(around(degrees) - around(-degrees)) < 1e-9)
}

// Same answer whichever way down the hall, and whether or not they look up.
for (const yaw of [0, 1, 2.5, -3]) assert.ok(Math.abs(around(130, { yaw }) - around(130)) < 1e-9)
for (const pitch of [-1, 0.6, 1.1]) assert.ok(Math.abs(around(130, { pitch }) - around(130)) < 1e-9)

// A magazine dropped at their feet is below the chest, not behind it.
assert.ok(around(180, { distance: 0.1, drop: 1.4 }) < 0.2)
// On their back with the lens at the ceiling, no direction is behind.
assert.ok(around(180, { pitch: Math.PI / 2 }) < 0.1)
assert.equal(bodyShade(chest, { x: 0, y: 0, z: -1 }, chest), 0)

// The first setting is immediate. Later ones glide, and a still pose is free.
const glides: number[] = []
const gain = { value: 0, setTargetAtTime: (to: number) => void glides.push(to) }
const shadow = makeBodyShadow({
  currentTime: 0, createBiquadFilter: () => ({ type: '', frequency: { value: 0 }, gain }),
} as unknown as BaseAudioContext)
shadow.set(1)
assert.equal(gain.value, BODY_SHADOW.loss)
shadow.set(1)
shadow.set(0.999)
assert.deepEqual(glides, [])
shadow.set(0.5)
assert.deepEqual(glides, [BODY_SHADOW.loss / 2])
