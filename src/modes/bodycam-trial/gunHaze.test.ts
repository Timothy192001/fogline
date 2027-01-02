import assert from 'node:assert/strict'
import { addShot, cleanAir, drift, makeScaler, thickness, type GunHaze } from './gunHaze.ts'

function wait(air: GunHaze, seconds: number, fps = 60) {
  for (let i = 0; i < Math.round(seconds * fps); i++) air = drift(air, 1 / fps)
  return air
}
function magazine(air = cleanAir(), fps = 60) {
  for (let i = 0; i < 12; i++) air = wait(addShot(air), 0.25, fps)
  return air
}

// Clean air leaves the beams alone, and so does the instant of a shot: the
// smoke has yet to spread.
assert.equal(thickness(cleanAir()), 0)
assert.equal(thickness(addShot(cleanAir())), 0)

// One shot barely shows. A magazine hangs in the light long after its puffs.
const one = thickness(wait(addShot(cleanAir()), 3)), many = thickness(wait(magazine(), 3))
assert(one > 0.05 && one < 0.2, `one shot: ${one}`)
assert(many > 0.65 && many < 0.9, `a magazine: ${many}`)

// It levels off however much is fired, and keeps building until then.
let air = cleanAir(), last = 0
for (let i = 0; i < 20; i++) {
  air = magazine(air)
  const now = thickness(air)
  assert(now >= last - 1e-3 && now < 1, `magazine ${i}: ${now}`)
  last = now
}

// The hall clears steadily, and all the way.
let level = thickness(wait(magazine(), 3))
for (air = wait(magazine(), 3); level > 0;) {
  air = wait(air, 5)
  assert(thickness(air) < level)
  level = thickness(air)
}
assert.deepEqual(air, cleanAir())

// The same at any frame rate, and a paused frame changes nothing.
for (const fps of [13, 30, 144]) {
  const at = (rate: number) => {
    let a = cleanAir()
    for (let i = 0; i < 5; i++) a = wait(addShot(a), 1, rate)
    return thickness(a)
  }
  assert(Math.abs(at(fps) - at(60)) < 1e-6, `${fps} fps`)
}
assert.deepEqual(drift({ fresh: 1, hung: 2 }, 0), { fresh: 1, hung: 2 })

// Scaling does not compound, follows other writers, and hands back what it took.
const slot = { value: 0.25 }, scaler = makeScaler()
for (let i = 0; i < 3; i++) scaler.apply(slot, 2)
assert.equal(slot.value, 0.5)
slot.value = 0.125
scaler.apply(slot, 4)
assert.equal(slot.value, 0.5)
scaler.restore(slot)
assert.equal(slot.value, 0.125)
scaler.apply(slot, 2)
slot.value = 1 // set by somebody else since
scaler.restore(slot)
assert.equal(slot.value, 1)
console.log('bodycam gun haze tests passed')
