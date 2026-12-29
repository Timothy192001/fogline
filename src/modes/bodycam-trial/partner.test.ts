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

// Fall back down the hall, then advance on the same contact. The partner
// keeps the beam on it and changes stride without turning through the player.
for (const dt of [1 / 120, 1 / 30, 0.075]) for (const facing of [1, -1]) {
  for (const pace of [1.85, 3.6]) {
    const p = atRest()
    p.yaw = facing === 1 ? 0 : Math.PI
    p.position.z = -1.4
    const mate = new Partner(p), target = contact(p.position.z - facing * 4)
    let time = 0
    for (const speed of [0, pace, -pace]) {
      p.velocity.z = speed * facing
      for (let i = 0; i < 1 / dt; i++) {
        const { heading, aim } = mate
        time += dt
        p.position.z += p.velocity.z * dt
        mate.update(dt, p, [target], time)
        assert.equal(mate.target, target)
        assert.ok(Math.abs(mate.heading - heading) <= 4.6 * dt + 1e-9)
        assert.ok(Math.abs(mate.aim - aim) <= 6.2 * dt + 1e-9)
        if (speed) {
          const look = Math.atan2(-mate.x, target.root.position.z - mate.z)
          assert.ok(Math.cos(mate.aim - look) > 0.99, 'keep the contact in the beam')
          assert.ok(Math.cos(mate.heading) * facing < -0.8, 'no about-face')
        }
      }
      assert.equal(mate.backpedal, speed > 0)
      if (speed) assert.ok(mate.speed > 0.9 * pace)
    }
  }
}

// A contact bobbing across the line of travel must not reverse the gait
// every frame. Losing the contact restores ordinary forward movement.
{
  const p = atRest(), mate = new Partner(p), target = contact(-4)
  p.velocity.z = 1.85
  let time = 0
  function move() {
    time += 1 / 30
    p.position.z += p.velocity.z / 30
    mate.update(1 / 30, p, [target], time)
    return mate.backpedal
  }
  for (let i = 0; i < 10; i++) move()
  assert.ok(mate.backpedal)
  target.root.position.x = 1.25
  for (let i = 0; i < 12; i++) {
    target.root.position.z = mate.z + (i % 2 ? 0.16 : -0.16)
    assert.equal(move(), true)
  }
  target.root.visible = false
  assert.equal(move(), false)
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

// A zombie crowds the preferred shoulder while a second is in the sights.
// Cross behind the player in both directions, even facing up the hall.
for (const hz of [15, 60, 120]) for (const yaw of [0, Math.PI]) {
  const p = { ...atRest(), yaw }, mate = new Partner(p)
  const facing = Math.cos(yaw)
  const front = contact(-4 * facing), flank = contact(-2.2 * facing)
  for (const sign of [-1, 1]) {
    flank.root.position.x = sign * 1.2 * facing
    let crossed = false
    for (let i = 0; i < hz * 3; i++) {
      const { x, z } = mate
      mate.update(1 / hz, p, [front, flank], i / hz)
      assert.ok(Math.hypot(mate.x - x, mate.z - z) <= 4.151 / hz)
      if (Math.abs(mate.x) < 0.5) {
        assert.ok(mate.z * facing > 0.85, 'keep the shot clear')
        crossed = true
      }
    }
    assert.ok(crossed && mate.x * sign * facing < -1 && mate.z * facing < -1.4)
  }
}

// With a wall at our back there is no safe route. Hold clear, then
// release the detour when the contact downrange is no longer visible.
{
  const p = atRest()
  p.position.z = 3.8
  const mate = new Partner(p), front = contact(-1), flank = contact(1.6)
  flank.root.position.x = -1.2
  for (let i = 0; i < 90; i++) {
    mate.update(1 / 30, p, [front, flank], i / 30)
    assert.ok(mate.x < -0.8)
  }
  assert.ok(mate.speed < 0.01)
  front.root.visible = false
  for (let i = 0; i < 60; i++) mate.update(1 / 30, p, [front, flank], 3 + i / 30)
  assert.ok(mate.x > 1)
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
