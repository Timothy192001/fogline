import assert from 'node:assert/strict'
import { HALL, generator } from './asylum.ts'
import { Ceiling, DUST, dustBudget, fallen, loosen, release, terminal } from './ceilingDust.ts'

const random = generator(5)

// Always out of the hall's own ceiling, clear of the walls, wherever the
// shooter stands and faces.
for (let i = 0; i < 4000; i++) {
  const angle = 2 * Math.PI * random()
  const s = loosen({ x: 3.36 * (random() - 0.5), z: -7.2 + 11.4 * random(), fx: Math.sin(angle), fz: Math.cos(angle) }, random)
  for (const end of [-1, 1]) {
    assert.ok(Math.abs(s.x + end * s.dx) <= HALL.wall - DUST.inset + 1e-9)
    assert.ok(s.z + end * s.dz >= HALL.far + DUST.inset - 1e-9 && s.z + end * s.dz <= HALL.near - DUST.inset + 1e-9)
  }
  assert.ok(2 * Math.hypot(s.dx, s.dz) <= DUST.crack + 1e-9)
}

// Down the hall, it comes down in front of the shooter and not on the lens.
for (let i = 0; i < 500; i++) {
  const { z } = loosen({ x: 0, z: 2, fx: 0, fz: -1 }, random)
  assert.ok(2 - z >= DUST.near - 1e-9 && 2 - z <= DUST.far + 1e-9)
}

// A grain starts from rest, never rises, and settles at its own speed.
assert.equal(fallen(-1, 1), 0)
assert.equal(fallen(0, 1), 0)
assert.ok(Math.abs(fallen(0.01, 3) - 0.5 * DUST.gravity * 0.01 ** 2) < 1e-5)
for (const speed of [DUST.slow, DUST.fast]) {
  for (let t = 0; t < 5; t += 0.05) assert.ok(fallen(t + 0.05, speed) > fallen(t, speed))
  assert.ok(Math.abs(fallen(4, speed) - fallen(3, speed) - speed) < 0.01)
}
// The last of the grit is on the floor before its crack is used again.
assert.ok(fallen(DUST.life - release(1), terminal(1)) > HALL.height)
assert.ok(release(0) === 0 && release(1) === DUST.trickle && release(0.5) < DUST.trickle / 4)

// Emptying the magazine never cuts short dust that is already falling.
for (const quality of ['low', 'auto', 'high']) {
  const ceiling = new Ceiling(dustBudget(quality).slots)
  const from = { x: 0, z: 2, fx: 0, fz: -1 }
  ceiling.shake(from, random)
  assert.equal(ceiling.slots.filter(Boolean).length, DUST.sifts)
  const first = ceiling.slots[0]
  for (let shot = 0; shot < 11; shot++) {
    ceiling.advance(0.15)
    ceiling.shake(from, random)
  }
  assert.equal(ceiling.slots[0], first)
  assert.ok(ceiling.slots.every(Boolean))
  for (let i = 0; i < 100; i++) ceiling.advance(0.075)
  assert.ok(ceiling.slots.every(s => s === null))
}
console.log('bodycam ceiling dust: ok')
