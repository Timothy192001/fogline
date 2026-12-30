import assert from 'node:assert/strict'
import { DOORS, FOOTPRINT, HALL } from './asylum.ts'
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

// Follow the last fall with the light alone. The patrol resumes its sweep
// after the body lands, even while the corpse remains visible.
for (const hz of [15, 60, 120]) {
  const p = atRest(), mate = new Partner(p), walker = contact(-5)
  const dt = 1 / hz
  for (let i = 0; i < hz; i++) mate.update(dt, p, [walker], i * dt)
  walker.alive = false
  const aim = mate.aim
  for (let i = 0; i < 0.8 * hz; i++) {
    mate.update(dt, p, [walker], 1 + i * dt)
    assert.equal(mate.target, null)
    assert.equal(mate.lightTarget, walker)
    assert.equal(mate.patrol.line, undefined)
    assert.ok(Math.abs(mate.aim - aim) < 1e-6)
  }
  mate.update(dt, p, [walker], 1.86)
  assert.equal(mate.lightTarget, null)
  assert.ok(Math.abs(mate.aim - aim) > 0.01)
}

// A warning from behind interrupts the fall immediately. An interrupted
// check never resumes, even if the new threat disappears a frame later.
for (const reason of ['threat', 'hidden', 'removed', 'down', 'reused']) {
  const p = { ...atRest(), down: false }, mate = new Partner(p)
  const walker = contact(-5), rear = contact(2)
  mate.update(0.05, p, [walker], 1)
  walker.alive = false
  mate.update(0.05, p, [walker], 1.05)
  assert.equal(mate.lightTarget, walker)
  if (reason === 'threat') {
    assert.ok(mate.update(0.05, p, [walker, rear], 1.1))
    assert.equal(mate.lightTarget, rear)
  } else {
    if (reason === 'hidden') walker.root.visible = false
    if (reason === 'down') p.down = true
    if (reason === 'reused') { walker.alive = true; walker.root.position.z = 4 }
    mate.update(0.05, p, reason === 'removed' ? [] : [walker], 1.1)
    assert.equal(mate.lightTarget, null)
  }
  p.down = false
  walker.root.visible = true
  walker.alive = false
  mate.update(0.05, p, [walker], 1.15)
  assert.equal(mate.lightTarget, null)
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

// The patrol uses the real door width. Follow the light's intersection
// with the wall, including a return trip facing up the hall.
const opening = DOORS.find(d => d.ajar)!
for (const hz of [15, 60, 120]) for (const yaw of [0, Math.PI]) {
  const p = { ...atRest(), yaw }
  const direction = Math.cos(yaw)
  p.position.z = opening.at + 1.6 * direction
  const mate = new Partner(p)
  mate.update(1 / hz, p, [], 6, false)
  assert.equal(mate.patrol.mode, 'lead') // fallback hall
  const lines: string[] = []
  let near = false, far = false
  for (let i = 0; i < 4 * hz; i++) {
    mate.update(1 / hz, p, [], 6 + i / hz)
    const { mode, line } = mate.patrol
    if (line) lines.push(line.text)
    if (mode !== 'check') continue
    assert.equal(mate.speed, 0)
    const ray = (opening.side * HALL.wall - mate.x) / Math.sin(mate.aim)
    if (ray <= 0) continue
    const offset = (mate.z + ray * Math.cos(mate.aim) - opening.at) * direction
    if (offset > 0.15 && offset < opening.width / 2) near = true
    if (near && offset < -0.15 && offset > -opening.width / 2) far = true
  }
  assert.ok(near && far)
  assert.deepEqual(lines, [direction > 0 ? 'Checking left.' : 'Checking right.'])
  assert.equal(mate.patrol.mode, 'lead')
}

// Walk, pause out ahead and look back low. Hold the spot until caught
// up, even when the player stands still through several radio cooldowns.
for (const hz of [15, 60, 120]) {
  const p = atRest()
  p.position.z = 3.4
  p.velocity.z = -1.85
  const mate = new Partner(p)
  for (let i = 0; i < hz; i++) {
    p.position.z += p.velocity.z / hz
    mate.update(1 / hz, p, [], 5 + i / hz)
  }
  const stop = mate.z
  assert.ok(p.position.z - stop > 2.3)
  p.velocity.z = 0
  let glanced = false, calls = 0
  for (let i = 0; i < 18 * hz; i++) {
    mate.update(1 / hz, p, [], 6 + i / hz)
    assert.equal(mate.patrol.mode, 'wait')
    assert.equal(mate.z, stop)
    if (mate.patrol.line?.kind === 'waiting') calls++
    const dx = p.position.x - mate.x, dz = p.position.z - mate.z
    const range = Math.hypot(dx, dz)
    if (Math.sin(mate.aim) * dx + Math.cos(mate.aim) * dz > 0.99 * range &&
        range * Math.tan(mate.patrol.pitch) < -1) glanced = true
  }
  assert.ok(glanced)
  assert.equal(calls, 1)
  p.position.z -= 1.2
  mate.update(1 / hz, p, [], 24)
  assert.equal(mate.patrol.mode, 'lead')
  assert.equal(mate.patrol.line?.kind, 'moving')
  assert.ok(mate.z < stop)
}

// A contact interrupts a check, and a rear warning cuts through the
// doorway call. No stale directions or routine chatter while down.
{
  const p = { ...atRest(), down: false }
  p.position.z = opening.at + 1.6
  const mate = new Partner(p)
  mate.update(0.03, p, [], 8)
  assert.equal(mate.patrol.line?.kind, 'corner')
  const rear = contact(p.position.z + 2)
  assert.equal(mate.update(0.03, p, [rear], 8.1), true)
  assert.equal(mate.patrol.mode, 'engage')
  assert.equal(mate.patrol.line?.text, 'Behind you!')
  const side = contact(p.position.z)
  side.root.position.x = 1.5
  mate.update(0.03, p, [side], 8.2)
  assert.equal(mate.patrol.line, undefined)
  mate.update(0.03, p, [side], 10)
  assert.equal(mate.patrol.line, undefined)
  p.down = true
  assert.equal(mate.update(0.03, p, [rear], 16), false)
  assert.equal(mate.patrol.line, undefined)
}

// Close on the torch arm. The partner yields without turning their
// back, keeps the light on the walker and returns after the kill.
{
  const p = atRest(), mate = new Partner(p)
  const walker = contact(-3.1)
  walker.root.position.x = mate.x
  const start = mate.z
  mate.update(0.05, p, [walker], 5)
  assert.ok(mate.backpedal)
  assert.ok(mate.z > start && Math.cos(mate.heading) < -0.99)
  for (let n = 1; n <= 40; n++) mate.update(0.05, p, [walker], 5 + n / 20)
  assert.ok(mate.z > start + 0.8 && Math.cos(mate.aim) < -0.99)
  walker.alive = false
  for (let n = 1; n <= 40; n++) mate.update(0.05, p, [walker], 7 + n / 20)
  assert.ok(Math.abs(mate.z - start) < 0.01)
  assert.equal(mate.patrol.mode, 'lead')
}
