import assert from 'node:assert/strict'
import { FOOTPRINT, HALL } from './asylum.ts'
import {
  FINISHES, LAMP_NEAR, WEAVE, detail, finishIndex, pistolFragment, pistolVertex, type FinishName,
} from './pistolSurface.ts'

const names = Object.keys(FINISHES) as FinishName[]

// Every part of the model carries a finish number the shader can look up.
names.forEach((name, i) => assert.equal(finishIndex(name), i))
for (const table of ['ROUGH', 'SHEEN', 'RELIEF']) {
  const row = pistolFragment.match(new RegExp(`const (?:float|vec3) ${table}\\[(\\d+)\\] = \\w+\\[(\\d+)\\]`))
  assert.deepEqual(row?.slice(1).map(Number), [names.length, names.length], table)
}
// Nothing missing was pasted into the shader source.
assert.ok(!/undefined|NaN|\[object/.test(pistolFragment))
assert.match(pistolVertex, /attribute vec4 grain/)

// Cloth must never shine, and only the slide may look like metal.
for (const name of names) {
  const { rough, sheen } = FINISHES[name]
  assert.ok(rough > 0.2 && rough <= 1 && sheen > 0 && sheen < 1, name)
  if (name !== 'steel') assert.ok(sheen < 0.06 && rough > FINISHES.steel.rough, name)
}
assert.ok(FINISHES.knit.rough > 0.8 && FINISHES.cloth.rough > 0.8)

// Threads are drawn up close and gone before they alias at two pixels each.
for (const period of Object.values(WEAVE)) {
  assert.equal(detail(period * 0.1, period), 1)
  assert.equal(detail(period * 0.6, period), 0)
  let last = 1
  for (let pixel = 0; pixel < period; pixel += 0.05) {
    const now = detail(pixel, period)
    assert.ok(now <= last && now >= 0)
    last = now
  }
}
assert.match(pistolFragment, /smoothstep\(0\.22, 0\.55, pixel \/ period\)/, 'the shader fades as detail() does')

// The room's muzzle light rides on the camera and must not light the gun a
// second time. A wall lamp, at the closest the player can get, still must.
const mount = [0.065, -0.14, -0.52] // flash.position in modules/lighting.ts
const hands = [0.03, -0.05, -0.12]
assert.ok(Math.hypot(...mount.map((v, i) => v - hands[i])) < LAMP_NEAR[0])
const lamp = [HALL.wall - 0.32 - FOOTPRINT.x, 2.13 - 1.46]
assert.ok(Math.hypot(lamp[0], lamp[1] + 0.05) > LAMP_NEAR[1])
console.log('bodycam pistol surface: ok')
