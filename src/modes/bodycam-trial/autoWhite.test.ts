import assert from 'node:assert/strict'
import { WHITE, advanceBalance, aimBalance, readWarmth, startBalance, whiteGains, type Balance } from './autoWhite.ts'

const cells = WHITE.columns * WHITE.rows
type Rgb = readonly [number, number, number]
/** A thumbnail with `count` cells of one colour and the rest of another. */
const picture = (colour: Rgb, count = cells, rest: Rgb = [3, 3, 3]) =>
  Uint8Array.from({ length: cells * 4 }, (_, i) => i % 4 === 3 ? 255 : (i >> 2 < count ? colour : rest)[i % 4])
const LAMP: Rgb = [105, 92, 72], BEAM: Rgb = [91, 94, 93]

// Lamplight reads warm, the flashlight does not, and it is the light that counts, not its level.
const lamp = readWarmth(picture(LAMP))!, beam = readWarmth(picture(BEAM))!
assert.ok(lamp > 0.7 && Math.abs(beam) < 0.08)
assert.equal(readWarmth(picture([80, 80, 80])), 0)
assert.ok(Math.abs(readWarmth(picture(LAMP, 40))! - lamp) < 0.01, 'dark corners do not dilute it')
const mixed = readWarmth(picture(LAMP, 60, BEAM))!
assert.ok(mixed > beam && mixed < lamp)

// Nothing to go on: darkness, coloured noise in it, a speck of light, a clipped bulb.
for (const p of [picture([0, 0, 0]), picture([9, 2, 2]), picture(LAMP, 4), picture([255, 250, 200])]) assert.equal(readWarmth(p), null)
assert.ok(Math.abs(readWarmth(picture([255, 240, 160], 30, BEAM))! - beam) < 0.01, 'a bulb in shot is ignored')

// An unusable reading keeps the last one. A strong cast is only partly removed.
const held = startBalance()
aimBalance(held, lamp)
const asked = held.want
for (const bad of [null, NaN, Infinity]) aimBalance(held, bad)
assert.equal(held.want, asked)
assert.ok(asked > 0.3 && asked < lamp)
aimBalance(held, 9)
assert.equal(held.want, WHITE.most)
aimBalance(held, -9)
assert.equal(held.want, WHITE.least)

const run = (o: Balance, seconds: number, dt: number, each?: () => void) => {
  for (let i = 0; i < Math.round(seconds / dt); i++) { advanceBalance(o, dt); each?.() }
}

// Turning from the lamps back to the beam: still wrong a moment later, right
// within three seconds, without overshooting, and the same at any frame rate.
const after: number[] = []
for (const dt of [1 / 144, 1 / 60, 1 / 30, 0.075]) {
  const o = startBalance()
  aimBalance(o, lamp)
  run(o, 6, dt)
  assert.ok(Math.abs(o.now - o.want) <= WHITE.rest + 1e-9 && !o.moving)
  aimBalance(o, WHITE.neutral)
  const settled = o.now
  let last = o.now
  run(o, 0.6, dt, () => {
    assert.ok(o.now <= last && last - o.now <= WHITE.speed * dt + 1e-9)
    last = o.now
  })
  assert.ok(o.now > 0.4 * settled, `caught up too soon at ${dt}`)
  after.push(o.now)
  run(o, 2.4, dt, () => assert.ok(o.now >= -1e-9))
  assert.ok(o.now < 0.03, `still off at ${dt}`)
}
assert.ok(Math.max(...after) - Math.min(...after) < 0.02)

// Small changes, such as a zombie crossing the beam, do not set it off.
const calm = startBalance()
aimBalance(calm, WHITE.neutral + 0.9 * WHITE.wake / WHITE.strength)
run(calm, 5, 1 / 60)
assert.equal(calm.now, 0)

// Zero is a picture left alone. Otherwise grey keeps its brightness, and
// every gain fits the blend, which can at most double a channel.
assert.deepEqual(whiteGains(0), [1, 1, 1])
for (const shift of [WHITE.least, 0.2, WHITE.most]) {
  const [r, g, b] = whiteGains(shift)
  assert.ok(shift > 0 ? r < g && g < b : r > g && g > b)
  assert.ok(Math.abs(0.2126 * r ** 2.2 + 0.7152 * g ** 2.2 + 0.0722 * b ** 2.2 - 1) < 1e-9)
  assert.ok(Math.max(r, g, b) < 1.25 && Math.min(r, g, b) > 0.8)
  // Applying it takes that much warmth out of the picture.
  assert.ok(Math.abs(2.2 * Math.log(r / b) + shift) < 1e-9)
}

console.log('bodycam trial auto white balance tests passed')
