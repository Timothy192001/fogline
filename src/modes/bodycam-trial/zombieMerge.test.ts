// Where the merged zombie features meet: doorway entrances, the crawl, arm
// recoil metadata and the swipe at the lens all share one brain.
import assert from 'node:assert/strict'
import { CRAWL } from './crawl.ts'
import { HALL, ZOMBIE, advance, firstHit, makeZombie, place, strike, type Capsule, type Viewer } from './zombieBrain.ts'
import { ROUTES } from './zombieDoors.ts'

const viewer: Viewer = { x: 0, z: 0, fx: 0, fz: -1 }

// With both legs shot out it hauls itself to the player's boots. It snatches
// there but never swipes the lens, and its chest never turns ahead of its hips.
for (const hz of [30, 60, 144]) {
  const o = makeZombie(5)
  place(o, 0, -3, 0, 'shamble')
  assert.equal(strike(o, 'limb', 0, 1, 'l'), false)
  assert.equal(o.down, 0, 'one leg only buckles')
  assert.equal(strike(o, 'limb', 0, 1, 'r'), false)
  assert.equal(o.mode, 'slump')
  assert.ok(o.down > 0)
  let landed = false
  for (let i = 0; i < hz * 14; i++) {
    landed ||= advance(o, viewer, [], 1 / hz)
    assert.ok(o.mode === 'crawl' || o.mode === 'slump', o.mode)
    assert.ok(Math.abs(o.turnLead) < 1e-9)
  }
  assert.equal(landed, false)
  const range = Math.hypot(o.x, o.z)
  assert.ok(range >= CRAWL.reach - 0.12 - 1e-6 && range < CRAWL.reach + 0.3, `${range}`)
  // A new life clears the legs, the crawl and any route.
  place(o, 1, 1, 0, 'shamble')
  assert.deepEqual([o.legs, o.down, o.stride, o.route], [0, 0, 0, undefined])
}

// Through each doorway, off the hall's own bounds until it is inside, then on
// to the player to swipe like any other.
for (const route of ROUTES) {
  const o = makeZombie(9)
  const player: Viewer = { x: -0.6, z: -1.2, fx: 0, fz: -1 }
  place(o, route[0].x, route[0].z, Math.atan2(route[1].x - route[0].x, route[1].z - route[0].z), 'shamble', [...route])
  let inside = -1, landed = false
  for (let i = 0; i < 60 * 40 && !landed; i++) {
    landed = advance(o, player, [], 1 / 60)
    if (!o.route && inside < 0) inside = i
    if (o.route) continue
    assert.ok(Math.abs(o.x) <= HALL.x + 1e-9 && o.z >= HALL.far - 1e-9 && o.z <= HALL.near + 1e-9)
  }
  assert.ok(inside >= 0, 'came through')
  assert.ok(landed, 'reached the player and swiped')
  assert.ok(Math.hypot(o.x - player.x, o.z - player.z) >= ZOMBIE.hold - 1e-6)
}

// A round reports both the leg it went through and the arm it struck.
const thigh: Capsule = { a: [0.1, 0.5, -3], b: [0.1, 0.9, -3], radius: 0.095, part: 'limb', leg: 'l' }
const forearm: Capsule = { a: [-0.3, 1.2, -2.5], b: [0.3, 1.2, -2.5], radius: 0.055, part: 'limb', arm: { side: 'r', forearm: true } }
assert.deepEqual(firstHit([0.1, 0.7, 0], [0, 0, -1], [forearm, thigh]), { distance: 3 - 0.095, part: 'limb', leg: 'l', arm: undefined })
const across = firstHit([0, 1.2, 0], [0, 0, -1], [thigh, forearm])!
assert.deepEqual([across.leg, across.arm], [undefined, { side: 'r', forearm: true }])
console.log('bodycam zombie merge tests passed')
