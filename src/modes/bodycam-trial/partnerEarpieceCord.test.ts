import assert from 'node:assert/strict'
import { COLLAR, EarpieceCord } from './partnerEarpieceCord.ts'

type Point = typeof COLLAR
const ear = { x: 0.057, y: 0.305, z: -0.002 }
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
const at = (cord: EarpieceCord, t: number) => cord.sample(t, { x: 0, y: 0, z: 0 })

function resting(top: Point, seam = COLLAR) {
  const cord = new EarpieceCord()
  cord.update(top, seam, 0, false)
  return cord
}

function sameCurve(a: EarpieceCord, b: EarpieceCord) {
  for (let i = 0; i <= 20; i++) assert.deepEqual(at(a, i / 20), at(b, i / 20))
}

for (const hz of [20, 30, 60, 120]) {
  const dt = 1 / hz
  const cord = resting(ear)
  const top = { ...ear }, seam = { ...COLLAR }
  // Reuse the inputs as the renderer does. Both sockets must remain
  // exact even when rapidly reversing direction in all three axes.
  let peak = 0
  for (let frame = 1; frame <= hz; frame++) {
    const yaw = 0.45 * Math.sin(4 * Math.PI * frame / hz)
    top.x = ear.x * Math.cos(yaw) - 0.035 * Math.sin(yaw)
    top.y = ear.y + 0.01 * yaw
    top.z = ear.z - ear.x * Math.sin(yaw)
    seam.x = COLLAR.x + 0.007 * yaw
    cord.update(top, seam, dt, false)
    assert.deepEqual(at(cord, 0), top)
    assert.deepEqual(at(cord, 1), seam)
    const rest = resting(top, seam)
    for (let i = 1; i < 20; i++) {
      const p = at(cord, i / 20)
      const lag = distance(p, at(rest, i / 20))
      assert.ok(lag <= 0.00800001)
      peak = Math.max(peak, lag)
      assert.ok(p.y > seam.y && p.y < top.y)
    }
  }
  assert.ok(peak > 0.003, 'loose middle should visibly trail the turn')
  const target = at(resting(top, seam), 0.5)
  let error = distance(at(cord, 0.5), target)
  for (let i = 0; i < Math.floor(hz / 4); i++) {
    cord.update(top, seam, dt, false)
    const next = distance(at(cord, 0.5), target)
    assert.ok(next <= error)
    error = next
  }
  assert.ok(error < 0.00005, 'settled to within 0.05 mm in a quarter second')
}

const rest = resting(ear)
const mid = at(rest, 0.5)
assert.ok(mid.x > (ear.x + COLLAR.x) / 2 + 0.015 && mid.z < (ear.z + COLLAR.z) / 2)
assert.ok(at(rest, 0.75).x > COLLAR.x + 0.01)
const turn = { ...ear, z: ear.z - 0.04 }
for (const reason of ['ear jump', 'collar jump', 'pause', 'reduced motion']) {
  const cord = resting(ear)
  cord.update(turn, COLLAR, 1 / 120, false)
  assert.ok(distance(at(cord, 0.5), at(resting(turn), 0.5)) > 0.0079)
  const top = reason === 'ear jump' ? { ...turn, x: -0.01 } : ear
  const seam = reason === 'collar jump' ? { ...COLLAR, z: -0.195 } : COLLAR
  cord.update(top, seam, reason === 'pause' ? 0.25 : 1 / 60, reason === 'reduced motion')
  sameCurve(cord, resting(top, seam))
  cord.update(top, seam, 1 / 60, false)
  sameCurve(cord, resting(top, seam))
}
