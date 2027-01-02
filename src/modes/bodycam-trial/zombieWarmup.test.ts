import assert from 'node:assert/strict'
import { WARMUP, forceDraw, lightSet, nextSheets } from './zombieWarmup.ts'

function sheet(side: number) {
  return { image: { width: side, height: side } }
}

// Every texture goes exactly once, in order, and never over budget unless it
// is a single large one.
{
  const all = [1, 2048, 1024, 512, 512, 512, 512, 512, 4, 4096].map(sheet)
  const waiting = [...all], sent: typeof all = []
  let frames = 0
  while (waiting.length) {
    const now = nextSheets(waiting)
    assert.ok(now.length > 0)
    const pixels = now.reduce((n, s) => n + s.image.width ** 2, 0)
    assert.ok(now.length === 1 || pixels <= WARMUP.budget)
    sent.push(...now)
    assert.ok(++frames <= all.length)
  }
  assert.deepEqual(sent, all)
  assert.ok(frames < all.length) // small ones share a frame
  assert.deepEqual(nextSheets(waiting), [])
}

// A texture with no image yet still leaves the queue.
{
  const waiting = [{ image: null }, {}, sheet(64)]
  assert.equal(nextSheets(waiting).length, 3)
}

// Anything that would rebuild the shaders gives a new set. Brightness does not.
{
  const lamp = { visible: true, castShadow: false, intensity: 1 }, beam = { visible: true, castShadow: true }
  const before = lightSet([lamp, beam])
  assert.notEqual(lightSet([lamp, beam, beam]), before)
  assert.notEqual(lightSet([lamp, { ...beam, castShadow: false }]), before)
  assert.notEqual(lightSet([{ ...lamp, visible: false }, beam]), before)
  lamp.intensity = 0
  assert.equal(lightSet([lamp, beam]), before)
}

// One still waiting outside is drawn far out of sight, then put back exactly.
{
  const root = { visible: false, position: { y: 0.2 } }
  const parts = [{ frustumCulled: true }, { frustumCulled: false }]
  const restore = forceDraw(root, parts)
  assert.equal(root.visible, true)
  assert.ok(root.position.y < -100) // the camera's far plane
  assert.ok(parts.every(part => !part.frustumCulled))
  restore()
  assert.deepEqual(root, { visible: false, position: { y: 0.2 } })
  assert.deepEqual(parts, [{ frustumCulled: true }, { frustumCulled: false }])
}

// One already in the hall must not move, even for a frame.
{
  const root = { visible: true, position: { y: 0 } }, parts = [{ frustumCulled: true }]
  const restore = forceDraw(root, parts)
  assert.deepEqual(root, { visible: true, position: { y: 0 } })
  assert.equal(parts[0].frustumCulled, false)
  restore()
  assert.equal(parts[0].frustumCulled, true)
}

console.log('bodycam zombie warmup tests passed')
