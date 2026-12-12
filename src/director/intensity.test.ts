import assert from 'node:assert/strict'
import { Intensity, INTENSITY, engaged } from './intensity.ts'

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`)
let i = new Intensity()
i.hurt(10); near(i.value, 12)
i = new Intensity(); i.downed(); near(i.value, 35)
i = new Intensity(); i.grabbed(); near(i.value, 20)
i = new Intensity(); i.killNear(0); near(i.value, 8)
i = new Intensity(); i.killNear(4); near(i.value, 4)
i = new Intensity(); i.killNear(8); near(i.value, 0); i.killNear(20); near(i.value, 0)
// clamp
i = new Intensity(); for (let k = 0; k < 10; k++) i.downed(); near(i.value, INTENSITY.max)
i.hurt(-50); near(i.value, 100)
// no decay while engaged
i = new Intensity(); i.downed()
for (let t = 0; t < 20; t += 0.1) i.update(0.1, true)
near(i.value, 35)
// held for 3 s after it ends, then 6 a second
for (let t = 0; t < 2.95; t += 0.1) i.update(0.1, false)
near(i.value, 35)
i.update(0.1, false) // calm reaches 3.0 -> 3.1: 0.1 s of decay
assert.ok(i.value < 35 && i.value > 34)
for (let k = 0; k < 10; k++) i.update(0.1, false)
near(i.value, 35 - 6 * 1.1)
for (let k = 0; k < 100; k++) i.update(0.1, false); near(i.value, 0)
// engagement resets the hold
i = new Intensity(); i.downed(); for (let k = 0; k < 25; k++) i.update(0.1, false); i.update(0.1, true); for (let k = 0; k < 25; k++) i.update(0.1, false); near(i.value, 35)
assert.equal(engaged([7, 9]), false); assert.equal(engaged([7, 5.9]), true); assert.equal(engaged([]), false)
console.log('director intensity tests passed')
