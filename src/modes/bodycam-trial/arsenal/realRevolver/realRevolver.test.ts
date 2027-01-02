import assert from 'node:assert/strict'
import { cycle, mechanics, release, RevolverMotion, seat, spec, step, swingAngle } from './motion.ts'

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, `${a} vs ${b}`)
const weapon = { shots: 12, reloadRemaining: 0, reloadTime: spec.reloadTime }
const state = {
  weapon,
  player: { speed: 0, stride: 0, yaw: 0, pitch: 0 },
  camera: { fov: 95, aspect: 844 / 390 },
}
const motion = new RevolverMotion()
const f = motion.parts
assert.equal(spec.capacity, 6)
assert.equal(spec.interval, 0.45)
assert.equal(spec.reloadTime, 2.2)
assert.ok(spec.damage >= 3)
for (let i = 1; i <= 6; i++) {
  weapon.shots += 3 // shots from another gun must not affect the ratchet
  motion.shot(weapon.shots)
  motion.shot(weapon.shots)
  motion.update(0.032, state, false)
  near(f.index, i * step)
  near(f.hammer, 1)
  motion.update(0.048, state, false)
  near(f.hammer, 0)
  assert.ok(f.kick > 0 && f.roll > 0 && f.smoke > 0 && f.smoke < 1)
  assert.equal(f.fall, -1)
  assert.equal(f.rod, 0)
  motion.update(spec.interval - 0.08, state, false)
  near(f.index, i * step)
  near(f.kick, 0)
  near(f.smoke, 1)
}
near(f.index, 2 * Math.PI)

// At the host's maximum frame duration the hammer still gets a cocked
// frame, but the gap smoke must finish before another shot is accepted.
const slow = new RevolverMotion()
slow.shot(1)
slow.update(0.075, state, false)
near(slow.parts.hammer, 1)
slow.update(0.075, state, false)
near(slow.parts.hammer, 0)
assert.ok(slow.parts.kick > 0.5 && slow.parts.roll > 0.4)
for (let frame = 2; frame < 6; frame++) slow.update(0.075, state, false)
near(slow.parts.index, step)
near(slow.parts.smoke, 1)
near(slow.parts.kick, 0)
near(slow.parts.roll, 0)

const at = (u: number) => cycle(mechanics(), 2, 1, u, false)
for (let i = 0; i <= 1000; i++) {
  const u = i / 1000, p = at(u)
  if (p.fall >= 0 || p.rod > 0 || (p.insert > 0 && p.withdraw < 1)) near(p.open, 1)
  if (p.fall >= 0) near(p.loader, 0)
  if (p.turn > 0) near(p.insert, 1)
  for (const n of Object.values(p)) assert.ok(Number.isFinite(n))
}
near(at(release).rod, 1)
near(at(release).fall, 0)
near(at(seat).insert, 1)
near(at(seat).turn, 0)
near(at(1).open, 0)
near(at(1).grip, 0)
assert.ok(-0.012 + 0.012 * Math.cos(swingAngle) - 0.024 * Math.sin(swingAngle) < -0.038)

motion.reload()
weapon.reloadRemaining = spec.reloadTime * (1 - release)
motion.update(0.015, state, false)
near(f.rod, 1)
weapon.reloadRemaining = 0
motion.update(0.015, state, false)
near(f.open, 0)
motion.reload()
motion.update(0.6, state, true)
near(f.open, 1)
motion.update(1.7, state, true)
near(f.open, 0)
const regular = cycle(mechanics(), 1, 0.082, 0, false)
const gentle = cycle(mechanics(), 1, 0.082, 0, true)
assert.ok(gentle.kick < regular.kick / 2 && gentle.roll < regular.roll / 2)
near(gentle.index, regular.index)
