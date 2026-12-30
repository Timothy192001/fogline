import assert from 'node:assert/strict'
import { COVER, CoverFire, blocked } from './coverFire.ts'

const contact = (x: number, z: number) => ({ root: { position: { x, z } } })
const muzzle = { x: -1.2, z: -2 }, player = { x: 0, z: 0 }

/** Shot times over some seconds, with the target walking at the player. */
function watch(o: { z?: number; speed?: number; seconds?: number; off?: number; hz?: number; shotAt?: number; player?: typeof player }) {
  const { z = -7, speed = 0, seconds = 6, off = 0, hz = 60, shotAt = Infinity, player: p = player } = o
  const target = contact(0, z), cover = new CoverFire(() => 0.5), times: number[] = []
  for (let n = 1; n <= seconds * hz; n++) {
    const t = n / hz
    target.root.position.z += speed / hz
    if (cover.update(1 / hz, muzzle, off, target, p, t >= shotAt ? 1 : 0)) times.push(t)
  }
  return times
}

// Something quiet down the hall is left to the player.
assert.deepEqual(watch({}), [])
assert.deepEqual(watch({ speed: 0.7, seconds: 1.5 }), []) // a shamble at range
// A charge is not, nor is anything close, nor once the player has opened fire.
assert.ok(watch({ speed: 3.7, seconds: 1.4 }).length >= 1)
assert.ok(watch({ z: -4 })[0] >= COVER.react)
{
  const [first] = watch({ shotAt: 2 })
  assert.ok(first >= 2 && first < 2.6)
}

// Running at a sleeper is not a charge by it.
{
  const sleeper = contact(0, -7), cover = new CoverFire(() => 0), p = { x: 0, z: 4 }
  for (let n = 0; n < 90; n++) {
    p.z -= 3.6 / 60
    assert.equal(cover.update(1 / 60, muzzle, 0, sleeper, p, 0), false)
  }
}

// Deliberate pairs, the same at any frame rate.
for (const hz of [15, 30, 60, 120]) {
  const times = watch({ z: -4, seconds: 8, hz })
  const gaps = times.slice(1).map((t, i) => t - times[i])
  assert.ok(times.length >= 4 && times.length <= 8, `${hz} Hz: ${times}`)
  gaps.forEach((gap, i) => {
    const want = i % 2 ? COVER.pause * 1.5 : COVER.split
    assert.ok(gap >= want - 1e-6 && gap <= want + 2.1 / hz, `${hz} Hz: gap ${gap}`)
  })
}

// Never off target, never through the player, never at nothing.
assert.deepEqual(watch({ z: -4, off: COVER.aligned * 1.5 }), [])
assert.deepEqual(watch({ z: -4, player: { x: -0.6, z: -3 } }), [])
assert.ok(blocked({ x: 0, z: -2 }, { x: 0, z: 3 }, { x: 0.3, z: 0 }))
assert.ok(!blocked({ x: 0, z: -2 }, { x: 0, z: -6 }, { x: 0, z: 0 })) // player behind the gun
assert.ok(!blocked({ x: -1.23, z: -1.6 }, { x: 0, z: 2.5 }, { x: 0, z: 0 })) // rear threat, from the partner's usual place
{
  const cover = new CoverFire()
  for (let n = 0; n < 60; n++) assert.equal(cover.update(1 / 60, muzzle, 0, null, player, n), false)
}

// A pause after one zombie does not hold up the shot at the next.
{
  const cover = new CoverFire(() => 1), first = contact(0, -3), next = contact(0.5, -2.5)
  let fired = 0
  while (fired < 2) fired += +cover.update(1 / 60, muzzle, 0, first, player, 0)
  let waited = 0
  while (!cover.update(1 / 60, muzzle, 0, next, player, 0)) waited += 1 / 60
  assert.ok(waited < 0.5)
}

// The next target starts quiet again, as does one that got up somewhere else.
{
  const cover = new CoverFire(() => 0), near = contact(0, -3), far = contact(0, -7)
  let shots = 0
  for (let n = 0; n < 60; n++) shots += +cover.update(1 / 60, muzzle, 0, near, player, 0)
  assert.ok(shots > 0)
  for (let n = 0; n < 300; n++) assert.equal(cover.update(1 / 60, muzzle, 0, far, player, 0), false)
  near.root.position.z = -7
  for (let n = 0; n < 300; n++) assert.equal(cover.update(1 / 60, muzzle, 0, near, player, 0), false)
}
