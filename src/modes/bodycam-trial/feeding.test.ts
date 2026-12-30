import assert from 'node:assert/strict'
import { FEED, feed, kneel, makeFeed, mouthful, rooted, seededEdge, tearSound } from './feeding.ts'
import { advance, hearShot, makeZombie, place, type Viewer } from './zombieBrain.ts'

const steps = [1 / 144, 1 / 60, 1 / 30, 0.075]

// A mouthful comes away once a cycle at any frame rate.
for (const dt of steps) {
  const o = makeFeed()
  kneel(o)
  let tears = 0
  for (let t = 0; t < FEED.cycle * 10; t += dt) if (feed(o, true, 0, dt)) tears++
  assert.ok(Math.abs(tears - 10) <= 1, `${tears} at ${dt}`)
  assert.ok(o.down === 1 && o.alert === 0 && rooted(o))
}

// Light stops it eating first. It is still on its knees, listening.
for (const dt of steps) {
  const o = makeFeed()
  kneel(o)
  for (let t = 0; t < 1; t += dt) assert.equal(feed(o, true, FEED.notice + 0.1, dt), false)
  assert.ok(o.alert > 0.99 && o.down === 1)
  const still = mouthful(o)
  for (const part of [still.dip, still.pull, still.chew]) assert.ok(Math.abs(part) < 0.02)
  // Then it gets up, once, over the time the brain is held for.
  let last = 1, t = 0
  while (o.down > 0) {
    feed(o, false, 9, dt)
    assert.ok(o.down < last)
    last = o.down
    t += dt
  }
  assert.ok(Math.abs(t - FEED.rise) < 0.08)
  assert.equal(feed(o, true, 0, dt), false, 'it never kneels again by itself')
}

// No step in the pose from frame to frame, including where the cycle wraps.
{
  const o = makeFeed()
  kneel(o)
  let last = mouthful(o)
  for (let i = 0; i < 1500; i++) {
    feed(o, true, 0, 1 / 240)
    const now = mouthful(o)
    for (const k of ['dip', 'pull', 'chew'] as const) {
      assert.ok(Math.abs(now[k] - last[k]) < 0.1, `${k} jumps at ${o.phase}`)
      assert.ok(Math.abs(now[k]) <= 1)
    }
    last = now
  }
}

// In the beam it feeds for a while longer than a lurker stands. A shot cuts that short.
const viewer: Viewer = { x: 0, z: 0, fx: 0, fz: -1 }
const wakes = (shot: boolean) => {
  const o = makeZombie(101)
  place(o, 0, -5.4, 2.3, 'lurk')
  o.lit = -FEED.engrossed
  if (shot) hearShot(o)
  let t = 0
  for (; o.mode === 'lurk' && t < 20; t += 1 / 60) advance(o, viewer, [], 1 / 60)
  return t
}
assert.ok(wakes(false) > FEED.cycle * (1 + FEED.tears) && wakes(false) < 6)
assert.ok(wakes(true) < 1)

const edge = seededEdge(48)
assert.ok(Math.max(...edge) === 1 && Math.min(...edge) > 0.3)
assert.deepEqual(edge, seededEdge(48))

for (let seed = 1; seed <= 4; seed++) {
  const sound = tearSound(24000, seed)
  assert.ok(sound.every(Number.isFinite))
  assert.ok(Math.abs(Math.max(...sound.map(Math.abs)) - 0.8) < 1e-6)
  assert.ok(Math.abs(sound[sound.length - 1]) < 0.02)
}
