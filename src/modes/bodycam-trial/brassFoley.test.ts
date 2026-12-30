import assert from 'node:assert/strict'
import { HALL } from './asylum.ts'
import { launchBrass, listenForBrass } from './brassFoley.ts'
import { advanceCase, BRASS, chance, eject, firstLanding, type Vec } from './discharge.ts'

// Forecast once on ejection, then watch the live case hit the tiles.
const random = chance(123)
for (let i = 0; i < 120; i++) {
  const yaw = 2 * Math.PI * random(), x = Math.cos(yaw), z = Math.sin(yaw)
  const floor = i % 2 ? 0 : -1.25
  const c = eject([3.2 * (random() - 0.5), floor + 1.3, 4 - 11 * random()],
    { right: [x, 0, z], up: [0, 1, 0], forward: [z, 0, -x] }, { x: 3.6 * z, z: -3.6 * x }, random)
  const before = structuredClone(c)
  const hit = firstLanding(c, floor)
  assert.deepEqual(c, before)
  if (!hit) throw new Error('Missing first tile strike')
  for (let step = 1; step <= 120; step++) {
    advanceCase(c, floor, 1 / 120)
    if (c.at[1] > floor + BRASS.radius) continue
    assert.ok(Math.abs(hit.delay - step / 120) < 1e-9)
    break
  }
  assert.deepEqual(hit.at, c.at)
}

const at: Vec = [0, 1.3, 0]
const standing = firstLanding({ at, velocity: [1.6, 1.5, 0.4] }, 0)!
const running = firstLanding({ at, velocity: [1.6, 1.5, -3.2] }, 0)!
assert.ok(standing.delay > 0.65 && standing.delay < 0.75)
assert.equal(running.delay, standing.delay)
assert.ok(Math.abs(standing.at[2] - running.at[2] - 3.6 * running.delay) < 1e-9)
assert.ok(firstLanding({ at, velocity: [1.6, 0, 0] }, 0)!.delay < standing.delay)

// A fast throw into the corner comes back off both walls before it rings.
const corner = { at: [1.7, 1.3, -7.5] as Vec, velocity: [4, 1.5, -4] as Vec }
const camera = {}, off = new AbortController()
const rings: Vec[] = []
listenForBrass(camera, off.signal, (point, delay) => {
  assert.equal(delay, standing.delay)
  rings.push(point)
})
launchBrass({}, corner, 0)
assert.equal(rings.length, 0)
launchBrass(camera, corner, 0)
assert.equal(rings.length, 1)
assert.ok(rings[0][0] < corner.at[0] && rings[0][0] > -HALL.wall)
assert.ok(rings[0][2] > corner.at[2] && rings[0][2] < HALL.near)
assert.equal(rings[0][1], BRASS.radius)
off.abort()
launchBrass(camera, corner, 0)
assert.equal(rings.length, 1)
console.log('bodycam trial brass foley tests passed')
