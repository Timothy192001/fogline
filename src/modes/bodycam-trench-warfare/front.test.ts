import assert from 'node:assert/strict'
import { makeZombie, place } from '../bodycam-trial/zombieBrain.ts'
import {
  CAPTURE, FIELD_END, FIELD_MAX, FIELD_START, FIELD_TOTAL, FILES, LEFT, LIP, MUSTER, POSTS, RIGHT,
  bearing, ranks, reinforcement, rush, screens, station, vault,
} from './front.ts'
import { START, TRENCH } from './layout.ts'
import { Reclamation, strength, TOTAL } from './reclamation.ts'

function checkSpacing(group: { x: number; z: number }[]) {
  for (const p of group) {
    assert.ok(p.x >= LEFT && p.x <= RIGHT && p.z >= FIELD_START && p.z <= FIELD_END)
    assert.ok(group.every(q => p === q || Math.hypot(p.x - q.x, p.z - q.z) > 1))
  }
}

assert.equal(FILES.length, 8)
const viewer = { ...MUSTER, fx: 0, fz: 1 }
assert.equal(bearing(viewer, POSTS[0]), '↑')
assert.equal(bearing(viewer, { ...MUSTER, x: LEFT }), '→')
assert.equal(bearing({ ...viewer, fz: -1 }, POSTS[0]), '↓')
assert.equal(bearing({ ...viewer, ...POSTS[5] }, LIP), '←')
for (const z of [FIELD_START, MUSTER.z, FIELD_END]) checkSpacing(FILES.map((_, i) => station(i, z)))
const muzzle = { x: -20, z: -100 }, target = { x: -10, z: -90 }
assert.ok(screens(muzzle, target, { x: -15, z: -95 }))
assert.ok(!screens(muzzle, target, { x: -15, z: -96 }))
assert.ok(!screens(muzzle, target, { x: -21, z: -101 }))
assert.ok(!screens(muzzle, target, { x: -9, z: -89 }))
const rayFrom = { ...muzzle, y: 3.5 }, rayTo = { ...target, y: 3.1 }
assert.ok(screens(rayFrom, rayTo, { x: -15, y: 2, z: -95 }))
assert.ok(!screens(rayFrom, rayTo, { x: -15, y: 1.2, z: -95 }), 'the round clears a helmet in a crater')

const run = new Reclamation(true)
assert.equal(POSTS.length, 6)
assert.deepEqual(run.checkpoint, MUSTER)
run.phase = 'ready'
run.engage()
for (const [i, post] of POSTS.entries()) {
  const wave = Array.from({ length: ranks(i) }, (_, j) => reinforcement(i, j))
  assert.ok(wave.length <= FIELD_MAX)
  checkSpacing(wave)
  assert.ok(run.outside && !run.crossing)
  assert.equal(run.update(0.1, post.z, post.x), undefined, 'cannot rush through a defended flag')
  run.kill()
  assert.ok(run.hurt(100))
  assert.equal(run.update(4, post.z, post.x), 'retry')
  assert.deepEqual(run.checkpoint, i ? POSTS[i - 1] : MUSTER)
  assert.equal(run.remaining, wave.length)
  run.engage()
  for (const _ of wave) run.kill()
  assert.equal(run.update(0.1, post.z, post.x - CAPTURE - 1), undefined, 'rally at the flag to advance')
  assert.equal(run.update(0.1, post.z, post.x), 'post')
  assert.deepEqual(run.checkpoint, post)
}
assert.equal(FIELD_TOTAL + TOTAL, 154)
assert.ok(run.crossing && !run.remaining)
assert.ok(!run.hurt(100))
const fromZ = LIP.z - 1
assert.deepEqual(vault(0, fromZ), { x: LIP.x, y: TRENCH.ground, z: fromZ })
for (let i = 0; i <= 100; i++) {
  const { x, y } = vault(i / 100, fromZ)
  if (x >= -1.6 && x <= -0.95) assert.ok(y > TRENCH.parapet)
}
const end = vault(1, fromZ)
assert.ok(Math.hypot(end.x - START.x, end.z - START.z, end.y - TRENCH.floor) < 1e-6)
run.land()
assert.ok(!run.outside)
assert.deepEqual(run.checkpoint, START)
assert.equal(run.remaining, strength(0))
assert.equal(run.phase, 'ready')

// The same runner in wire must still close on a target far outside the asylum's bounds.
function stride(slow: number) {
  const o = makeZombie(17)
  place(o, MUSTER.x, MUSTER.z, 0, 'shamble')
  const viewer = { ...POSTS[0], fx: 0, fz: -1 }
  rush(o, viewer, [], { height: () => TRENCH.ground, slow: () => slow }, 0.05)
  return o.z - MUSTER.z
}
assert.ok(stride(0.4) > 0 && stride(0.4) < stride(1))
