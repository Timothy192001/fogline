import assert from 'node:assert/strict'
import { Partner } from './partner.ts'

function contact(x: number, z: number) {
  return { alive: true, root: { visible: true, position: { x, y: 0, z } } }
}

function opening(hz = 60) {
  const player = { position: { x: 0, z: 0 }, velocity: { x: 0, z: 0 }, yaw: 0, down: false }
  const mate = new Partner(player), walker = contact(0.55, -6.3)
  const step = (time: number, contacts = [walker]) => mate.update(1 / hz, player, contacts, time)
  for (let i = 1; i <= hz; i++) step(i / hz)
  return { player, mate, walker, step }
}

// Look over either shoulder, check for 400 ms, then face the ward again.
// The torch still follows a moving walker while the partner holds position.
for (const hz of [15, 30, 60, 120]) for (const side of [-1, 1]) {
  const { player, mate, walker, step } = opening(hz)
  const { x, z, aim } = mate
  for (let i = 1; i <= hz * 2; i++) {
    const t = i / hz
    player.yaw = side * Math.PI * Math.max(0, Math.min(t / 0.24, 1, (0.88 - t) / 0.24))
    walker.root.position.x = 0.55 - 0.45 * t
    step(1 + t)
    assert.equal(mate.target, walker)
    assert.equal(mate.patrol.line, undefined)
    assert.ok(Math.hypot(mate.x - x, mate.z - z) < 0.2)
    const bearing = Math.atan2(walker.root.position.x - mate.x, walker.root.position.z - mate.z)
    assert.ok(Math.cos(bearing - mate.aim) > 0.999)
  }
  assert.ok(Math.abs(mate.aim - aim) > 0.1)
}

function lookBehind() {
  const scene = opening()
  scene.player.yaw = Math.PI
  assert.equal(scene.step(1.1), false)
  assert.equal(scene.mate.target, scene.walker)
  return scene
}

// Holding the rear view must not keep refreshing the timer.
{
  const { step, mate, walker } = lookBehind()
  step(1.8)
  assert.equal(mate.target, walker)
  step(2.1)
  assert.equal(mate.target, null)
  assert.equal(mate.patrol.mode, 'lead')
}

for (const reason of ['move', 'down', 'dead', 'hidden', 'removed', 'range', 'off beam']) {
  const { player, mate, walker, step } = lookBehind()
  if (reason === 'move') player.velocity.z = 1
  if (reason === 'down') player.down = true
  if (reason === 'dead') walker.alive = false
  if (reason === 'hidden') walker.root.visible = false
  if (reason === 'range') walker.root.position.z = -9
  if (reason === 'off beam') walker.root.position.x = -1.4
  step(1.2, reason === 'removed' ? [] : [walker])
  assert.equal(mate.target, null, reason)
}

// Even a more distant contact in the new view takes precedence.
{
  const { step, mate, walker } = lookBehind()
  const other = contact(0, 4.2)
  walker.root.position.z = -4
  step(1.2, [walker, other])
  assert.equal(mate.target, other)
}

// The same tracked walker can still trigger a rear warning as it closes.
{
  const { step, mate, walker } = lookBehind()
  walker.root.position.z = -3.2
  assert.equal(step(1.2), true)
  assert.equal(step(1.3), false)
  assert.equal(mate.target, walker)
}
