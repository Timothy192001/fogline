import assert from 'node:assert/strict'
import { DOORS } from './asylum.ts'
import { Partner } from './partner.ts'
import { COVER } from './partnerBrain.ts'

const RELOAD = 1.25
const opening = DOORS.find(d => d.ajar)!
const zombie = (x: number, z: number) => ({ alive: true, root: { visible: true, position: { x, y: 0, z } } })
const player = (z = 0, yaw = 0) => ({ position: { x: 0, z }, velocity: { x: 0, z: 0 }, yaw, down: false })

/** Radians between the torch arm and the way the player faces. */
function stray(mate: Partner, yaw: number) {
  return Math.abs(Math.atan2(Math.sin(mate.aim - yaw - Math.PI), Math.cos(mate.aim - yaw - Math.PI)))
}

// A reload pulls the light off a doorway and down the hall, and holds it
// there until the pistol is back out. The patrol then carries on.
for (const hz of [15, 60, 120]) for (const yaw of [0, Math.PI]) {
  const f = Math.cos(yaw)
  const p = player(opening.at + 1.6 * f, yaw), mate = new Partner(p)
  let t = 6
  const lines: string[] = []
  const run = (seconds: number, each = () => {}) => {
    for (let i = 0; i < seconds * hz; i++) {
      const { x, z, aim } = mate
      mate.update(1 / hz, p, [], t += 1 / hz)
      if (mate.patrol.line) lines.push(mate.patrol.line.kind)
      assert.ok(Math.hypot(mate.x - x, mate.z - z) <= 4.151 / hz)
      assert.ok(Math.abs(mate.aim - aim) <= 6.201 / hz)
      each()
    }
  }
  run(1)
  assert.equal(mate.patrol.mode, 'check')
  assert.ok(stray(mate, yaw) > 0.3)
  mate.reloading = true
  const from = t
  run(RELOAD, () => {
    assert.equal(mate.patrol.mode, 'cover')
    if (t - from > 0.4) assert.ok(stray(mate, yaw) < 0.12)
  })
  const ahead = (p.position.z - mate.z) * f
  assert.ok(Math.abs(ahead - COVER.lead) < 0.05, 'steps up into shot')
  assert.ok(Math.abs(mate.x) > 1, 'stays out of the sights')
  mate.reloading = false
  run(COVER.after - 2 / hz, () => assert.equal(mate.patrol.mode, 'cover'))
  run(0.2)
  assert.notEqual(mate.patrol.mode, 'cover')
  assert.deepEqual(lines.filter(kind => kind === 'cover'), ['cover'])
}

// Hold the line as a walker closes on the torch arm, without stepping into
// it. The usual retreat would leave the player in front, mid-reload.
for (const hz of [15, 60, 120]) {
  const p = player(), mate = new Partner(p)
  const walker = zombie(0.8 * mate.x, -3.2)
  let t = 6
  mate.update(1 / hz, p, [walker], t)
  mate.reloading = true
  for (let i = 0; i < RELOAD * hz; i++) {
    walker.root.position.z += 0.72 / hz
    mate.update(1 / hz, p, [walker], t += 1 / hz)
    assert.ok(mate.z < -0.5, 'in front of the player')
    assert.ok(Math.hypot(mate.x - walker.root.position.x, mate.z - walker.root.position.z) > 1.2)
    assert.notEqual(mate.patrol.line?.kind, 'cover') // the spotter says "Hurry."
  }
}

// Already on point: stay there while the player backs away to load.
{
  const p = player(3), mate = new Partner(p)
  let t = 6
  p.velocity.z = -1.8
  for (let i = 0; i < 90; i++) {
    p.position.z -= 0.03
    mate.update(1 / 60, p, [], t += 1 / 60)
  }
  p.velocity.z = 1.8
  mate.reloading = true
  const post = mate.z
  for (let i = 0; i < 60; i++) {
    p.position.z += 0.03
    mate.update(1 / 60, p, [], t += 1 / 60)
    assert.ok(Math.abs(mate.z - post) < 0.1)
  }
}

// A zombie at the player's back still comes first, and nobody covers a body.
{
  const p = player(), mate = new Partner(p), rear = zombie(0.4, 2.5)
  let t = 6
  mate.update(1 / 60, p, [], t)
  mate.reloading = true
  for (let i = 0; i < 60; i++) {
    mate.update(1 / 60, p, [rear], t += 1 / 60)
    assert.equal(mate.patrol.covering, false)
    assert.equal(mate.target, rear)
  }
  assert.ok(stray(mate, 0) > 2)
  p.down = true
  mate.update(1 / 60, p, [], t += 1 / 60)
  assert.equal(mate.patrol.covering, false)
}

// One call for a burst of reloads, with a far zombie or none.
{
  const p = player(), mate = new Partner(p), far = zombie(0, -7)
  let calls = 0
  for (let i = 0; i < 9 * 60; i++) {
    mate.reloading = i % 180 < 75
    mate.update(1 / 60, p, i > 200 ? [far] : [], 6 + i / 60)
    if (mate.patrol.line?.kind === 'cover') calls++
  }
  assert.equal(calls, 1)
}

console.log('partner reload cover: ok')
