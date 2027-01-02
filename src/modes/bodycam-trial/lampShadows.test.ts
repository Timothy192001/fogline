import assert from 'node:assert/strict'
import { LAMP_SHADOWS, ShadowQueue, lampsCast } from './lampShadows.ts'

const dt = 1 / 60
const idle = [false, false, false]

/** Redraws of each lamp over some seconds at 60 frames a second. */
function count(queue: ShadowQueue, seconds: number, near: (boolean | null)[]) {
  const drawn = near.map(() => 0)
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    const lamp = queue.next(dt, near)
    if (lamp >= 0) drawn[lamp]++
  }
  return drawn
}

// Nobody about: each lamp is redrawn once every couple of seconds.
for (const n of count(new ShadowQueue(), 10 * LAMP_SHADOWS.rest, idle)) assert.ok(n >= 9 && n <= 10, `${n} redraws`)

// Somebody near one, or near all three, keeps up without drawing every frame.
{
  const [a, b, c] = count(new ShadowQueue(), 4, [false, true, false])
  assert.ok(b >= 45 && b <= 61, `${b} redraws`)
  assert.ok(a <= 2 && c <= 2)
  for (const n of count(new ShadowQueue(), 4, [true, true, true])) assert.ok(n >= 45 && n <= 61, `${n} redraws`)
}

// Slow frames, with every lamp due at once: they take turns and none starves.
{
  const queue = new ShadowQueue()
  const turns = Array.from({ length: 9 }, () => queue.next(0.1, [true, true, true]))
  for (let i = 0; i < 9; i += 3) assert.deepEqual(turns.slice(i, i + 3).sort(), [0, 1, 2])
}

// Once more after they leave, to take the shadow away, then rest.
{
  const queue = new ShadowQueue()
  assert.equal(queue.next(0.1, [true, true, false]), 0)
  assert.equal(queue.next(0.1, [true, true, false]), 1)
  assert.deepEqual([queue.next(0.1, idle), queue.next(0.1, idle)].sort(), [0, 1])
  assert.equal(queue.next(0.1, idle), -1)
}

// A lamp that is off costs nothing, and is brought up to date when it returns.
{
  const queue = new ShadowQueue()
  assert.equal(count(queue, 5, [null, true, true])[0], 0)
  assert.equal(queue.next(dt, idle), 0)
}

// A changed set starts afresh.
{
  const queue = new ShadowQueue()
  queue.next(1, [true, true, true])
  queue.reset()
  assert.equal(queue.next(dt, idle), -1)
  assert.equal(queue.next(dt, []), -1)
}

assert.equal(lampsCast('low', false), false)
assert.equal(lampsCast('auto', true), false)
for (const quality of ['auto', 'medium', 'high']) assert.equal(lampsCast(quality, false), true)
