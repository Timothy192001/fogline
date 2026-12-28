import assert from 'node:assert/strict'
import { FOOTPRINT } from './asylum.ts'
import { Partner, partnerHaze } from './partner.ts'

const atRest = () => ({ position: { x: 0, z: 0 }, velocity: { x: 0, z: 0 }, yaw: 0 })
function contact(z: number) { return { alive: true, root: { visible: true, position: { x: 0, y: 0, z } } } }

// Start off the sight line. The light searches independently of a still camera.
{
  const p = atRest(), mate = new Partner(p)
  const { x, z, aim } = mate
  assert.ok(Math.abs(x) > 1 && z < -1)
  for (let n = 1; n <= 60; n++) mate.update(1 / 60, p, [], n / 60)
  assert.ok(Math.abs(mate.aim - aim) > 0.2)
  assert.equal(mate.x, x)
  assert.equal(mate.z, z)
  const walker = contact(-5), runner = contact(-5.3)
  const dead = contact(-0.4), hidden = contact(-0.1)
  dead.alive = hidden.root.visible = false
  const group = [dead, hidden, walker, runner]
  mate.update(0.04, p, group, 2)
  assert.equal(mate.target, walker)
  runner.root.position.z = -4.8
  mate.update(0.04, p, group, 2.04)
  assert.equal(mate.target, walker) // hysteresis while the two cross
  runner.root.position.z = -3.6
  for (let i = 0; i < 30; i++) mate.update(0.04, p, group, 3 + i * 0.04)
  assert.equal(mate.target, runner)
  const angle = Math.atan2(-mate.x, runner.root.position.z - mate.z)
  assert.ok(Math.cos(angle - mate.aim) > 0.999)
  runner.alive = walker.alive = false
  mate.update(0.04, p, group, 5)
  assert.equal(mate.target, null)
}

// No advance warning for a distant spawn. A close contact earns one call,
// even if the nearest threat changes several times in the next second.
{
  const p = atRest(), mate = new Partner(p)
  const rear = contact(4), other = contact(1)
  assert.equal(mate.update(0.03, p, [rear], 0), false)
  assert.equal(mate.target, null)
  rear.root.position.z = 2.5
  assert.equal(mate.update(0.03, p, [rear], 1), true)
  assert.equal(mate.update(0.03, p, [rear], 1.1), false)
  assert.equal(mate.update(0.03, p, [other], 1.2), false)
  assert.equal(mate.update(0.03, p, [rear], 7.1), true)
}

// Traverse the whole playable area while reversing view every two seconds.
// No camera pushes, corner teleports, or turns that snap through 180 degrees.
for (const hz of [15, 30, 60, 120]) {
  const p = atRest(), mate = new Partner(p)
  for (let n = 0; n < 60 * hz; n++) {
    const t = n / hz
    p.position.x = 1.68 * Math.sin(t * 1.25)
    p.position.z = -1.5 + 5.7 * Math.sin(t * 0.43)
    p.velocity.x = 2.1 * Math.cos(t * 1.25)
    p.velocity.z = 5.7 * 0.43 * Math.cos(t * 0.43)
    p.yaw = Math.floor(t / 2) * Math.PI
    const { x, z, aim } = mate
    const before = { ...p.position }
    mate.update(1 / hz, p, [], t)
    assert.deepEqual(p.position, before)
    assert.ok(Math.abs(mate.x) < FOOTPRINT.x && mate.z > FOOTPRINT.far && mate.z < FOOTPRINT.near)
    assert.ok(Math.hypot(mate.x - x, mate.z - z) <= 4.151 / hz)
    assert.ok(Math.abs(mate.aim - aim) <= 6.201 / hz)
    assert.ok(Math.hypot(mate.x - before.x, mate.z - before.z) > 0.6)
  }
}

// A cross-hall view must never see gaps between samples. Each centre sits
// inside the preceding disc even at low quality, with the same total weight.
for (const quality of ['low', 'auto', 'medium', 'high']) {
  const { discs, step } = partnerHaze(0.31, 11, quality)
  assert.ok(discs.length <= 28)
  assert.ok(discs[0].z < 0.17 && discs.at(-1)!.z > 9)
  assert.ok(Math.abs(step * discs.length - Math.log(11 / 0.14)) < 1e-10)
  for (const [i, { z, radius }] of discs.entries()) {
    assert.ok(z > 0 && z < 11 && Math.abs(Math.atan(radius / z) - 0.31) < 1e-10)
    if (i) {
      const prev = discs[i - 1]
      assert.ok(z > prev.z && z < prev.z + prev.radius)
    }
  }
}
