import assert from 'node:assert/strict'
import { LIMB_SMEAR, limbPixels } from './limbSmear.ts'
import { BODYCAM_POSTFX } from './postfx.ts'
import { ZOMBIE, swipeArc } from './zombieBrain.ts'

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`)
const height = 540, fov = 95, eye = [0, 1.46, 0]
/** One joint `away` metres ahead of the lens, crossing it at `speed`. */
const crossing = (speed: number, away: number, fps = 60) =>
  limbPixels([speed / fps, 1.46, -away], [0, 1.46, -away], eye, 1 / fps, height, fov)

// The shutter decides the streak, not the frame rate.
for (const fps of [14, 30, 144]) assert.ok(Math.abs(crossing(2, 1, fps) / crossing(2, 1) - 1) < 0.02)
assert.ok(crossing(2, 0.5) > crossing(2, 1) && crossing(4, 1) > crossing(2, 1))

// Nothing to draw for a still body, a frozen clock or a twitch too small to see.
assert.equal(crossing(0, 1), 0)
assert.equal(limbPixels([1, 1, -1], [0, 1, -1], eye, 0, height, fov), 0)
assert.equal(crossing(0.05, 5), 0)

// The fastest joint counts, wherever it is in the list.
const still = [0.3, 1, -2], hand = [0, 1.4, -0.5]
near(limbPixels([...still, 0.04, 1.4, -0.5], [...still, ...hand], eye, 1 / 60, height, fov),
  limbPixels([0.04, 1.4, -0.5, ...still], [...hand, ...still], eye, 1 / 60, height, fov))

// A body put down at the far end of the hall did not fly there, even if only
// one joint says so. Neither did one whose skeleton changed.
assert.equal(limbPixels([0, 0, -6], [0, 0, 4], eye, 1 / 60, height, fov), 0)
assert.equal(limbPixels([...still, 0, 0, -6], [...still, 0, 0, 4], eye, 1 / 60, height, fov), 0)
assert.equal(limbPixels([0, 0, -6], [0, 0, -6, 0, 0, 0], eye, 1 / 60, height, fov), 0)
// Limbs outrun the body, but not by this much.
assert.ok(LIMB_SMEAR.fastest > 3 * ZOMBIE.sprint)

// The claw is the point of this: its fastest frame across the lens fills the
// longest streak the shutter allows, and a shamble down the hall barely shows.
const dt = 1 / 60
let fastest = 0
for (let t = 0; t < ZOMBIE.swipe; t += dt) {
  const a = swipeArc(t / ZOMBIE.swipe), b = swipeArc((t + dt) / ZOMBIE.swipe)
  fastest = Math.max(fastest, limbPixels([b.out, 1.46 + b.up, -0.19], [a.out, 1.46 + a.up, -0.19], eye, dt, height, fov))
}
assert.ok(fastest > BODYCAM_POSTFX.smear.limit * height, `${fastest}`)
const shamble = crossing(ZOMBIE.walk, 5)
assert.ok(shamble < 3, `${shamble}`)
console.log('Bodycam limb motion blur tests passed')
