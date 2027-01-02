import assert from 'node:assert/strict'
import { RELOAD, TACTICAL, TRIGGER_FINGER as F, triggerFinger, triggerPull } from './weaponAnim.ts'

// Trace each phalanx in the pistol's coordinates, independently of wrist
// rotation, camera bob or screen size.
function joints(pull: number, u: number) {
  const [x, a, b, c, tilt] = triggerFinger(pull, { reloadTime: 1.25, reloadRemaining: 1.25 * (1 - u) })
  const points: { x: number; y: number; z: number }[] = [{ x, y: F.y, z: F.z }]
  for (const [i, angle] of [a, b, c].entries()) {
    const p = points[i], len = F.lengths[i], forward = len * Math.cos(angle)
    points.push({
      x: p.x - len * Math.sin(angle),
      y: p.y + forward * Math.sin(tilt),
      z: p.z - forward * Math.cos(tilt),
    })
  }
  return points
}

// At the centre of the blade the pad must follow the rotating front
// face throughout reset. Allow half a millimetre for the tapered glove.
for (let ms = 0; ms <= 75; ms++) {
  const pull = triggerPull(ms / 1000), angle = -0.32 * pull
  const [, , dip, tip] = joints(pull, 1)
  assert.ok(dip.x > 0 && tip.x < 0)
  const z = dip.z + (tip.z - dip.z) * dip.x / (dip.x - tip.x)
  const bladeY = -0.002 - 0.011 * Math.cos(angle) - 0.002 * Math.sin(angle)
  const bladeZ = F.triggerZ - 0.011 * Math.sin(angle) + 0.002 * Math.cos(angle)
  const face = angle - 0.25
  const gap = (bladeZ - z) * Math.cos(face) + (F.y - bladeY) * Math.sin(face) - 0.003
  const pad = F.radius * 0.86 * (1 - 0.08 * dip.x / (dip.x - tip.x))
  assert.ok(Math.abs(gap - pad) < 0.0005, 'pad lost the blade at ' + ms)
}

// Sweep both directions through the guard, including reload immediately
// after a shot. The fingertip must come out sideways before reaching forward.
for (const justFired of [false, true]) {
  let last = joints(justFired ? 1 : 0, 0)[3]
  for (let i = 0; i <= 500; i++) {
    const u = i / 500
    const [, , dip, tip] = joints(justFired ? triggerPull(1.25 * u) : 0, u)
    if (tip.x < 0.017) {
      assert.ok(tip.z > -0.058 && dip.z > -0.058, 'finger crossed front of guard')
      assert.ok(tip.y < -0.012 && tip.y > -0.018)
    }
    if (u >= RELOAD.release && u <= TACTICAL.regrip) {
      assert.ok(tip.x > 0.019 && tip.z < -0.078, 'finger should be alongside frame')
    }
    assert.ok(Math.hypot(tip.x - last.x, tip.y - last.y, tip.z - last.z) < 0.005)
    last = tip
  }
  assert.deepEqual(last, joints(0, 1)[3])
}
