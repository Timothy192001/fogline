import assert from 'node:assert/strict'
import { makeFollowUp } from './followUp.ts'
import { pressTrigger, tickWeapon } from './weaponAnim.ts'

function fixture() {
  const weapon = { ammo: 12, capacity: 12, shots: 0, cooldown: 0, reloadTime: 1.25, reloadRemaining: 0 }
  const player = { down: false }
  let ms = 0
  const pending = makeFollowUp({ player, weapon }, () => ms)
  assert.equal(pressTrigger(weapon), 'shot')
  function advance(dt: number) {
    ms += dt * 1000
    tickWeapon(weapon, dt)
    if (pending.take()) assert.equal(pressTrigger(weapon), 'shot')
  }
  return { player, weapon, pending, advance }
}

// A pair of taps in the last few frames buys one follow-up, never a burst.
// Neither the ammo count nor the shot events change before the reset.
for (const hz of [15, 30, 60, 90, 120, 144]) {
  const { weapon, advance, pending } = fixture()
  const tapFrame = Math.ceil(0.115 * hz)
  for (let i = 0; i < tapFrame; i++) advance(1 / hz)
  assert.ok(weapon.cooldown > 0)
  pending.queue()
  pending.queue()
  for (let i = 0; i < hz && weapon.shots === 1; i++) {
    assert.equal(weapon.ammo, 11)
    const ready = weapon.cooldown <= 1 / hz
    advance(1 / hz)
    assert.equal(weapon.shots, ready ? 2 : 1)
  }
  assert.equal(weapon.cooldown, 0.15)
  for (let i = 0; i < hz; i++) advance(1 / hz)
  assert.equal(weapon.shots, 2)
  assert.equal(weapon.ammo, 10)
}

for (const reason of ['early', 'blur', 'empty', 'reload', 'down', 'stall']) {
  const { player, weapon, pending, advance } = fixture()
  advance(reason === 'early' ? 0.1 : 0.12)
  if (reason === 'empty') weapon.ammo = 0
  pending.queue()
  if (reason === 'blur') pending.clear()
  if (reason === 'reload') weapon.reloadRemaining = weapon.reloadTime
  if (reason === 'down') player.down = true
  advance(reason === 'stall' ? 0.2 : 0.01)
  player.down = false
  weapon.reloadRemaining = 0
  advance(0.04)
  assert.equal(weapon.shots, 1, reason)
  assert.equal(weapon.reloadRemaining, 0, reason)
  assert.equal(pressTrigger(weapon), reason === 'empty' ? 'reload' : 'shot')
}
