import assert from 'node:assert/strict'
import {
  CROUCH_EYE_Y, GRENADE_MAX, JUMP_GRAVITY, JUMP_VELOCITY, STAND_EYE_Y, TrenchActions,
} from './trenchActions.ts'
import { GROUND_Y, TrenchWaves } from './trenchWaves.ts'

// 1. Jump reaches above the parapet (~1.0 m above trench floor) and lands with a smooth dip
{
  const actions = new TrenchActions()
  const waves = new TrenchWaves(false)
  const res = actions.requestJump(0, 0, waves)
  assert.equal(res.jumped, true)
  assert.equal(actions.airborne, true)
  let y = 0, peak = 0
  for (let i = 0; i < 90; i++) {
    y = actions.step(1 / 60, 0, y, false)
    if (y > peak) peak = y
  }
  const expectedPeak = (JUMP_VELOCITY * JUMP_VELOCITY) / (2 * JUMP_GRAVITY)
  assert.ok(peak > 0.92 && peak < expectedPeak + 0.05, `peak ${peak} should clear parapet`)
  assert.equal(actions.airborne, false)
  assert.equal(y, 0)
  // Check landing dip occurred right on touchdown
  const a2 = new TrenchActions()
  a2.requestJump(0, 0, waves)
  let y2 = 0, minDip = 0
  for (let i = 0; i < 65; i++) {
    y2 = a2.step(1 / 60, 0, y2, false)
    if (a2.landDip < minDip) minDip = a2.landDip
  }
  assert.ok(minDip < -0.025, `expected landing dip, got ${minDip}`)
}

// 2. When line is clear, Space/Jump vaults out of the trench instead of hopping in place
{
  const actions = new TrenchActions()
  const waves = new TrenchWaves(false)
  waves.phase = 'clear'
  const res = actions.requestJump(0, -0.4, waves)
  assert.equal(res.jumped, true)
  assert.equal(res.vault?.started, true)
  assert.equal(waves.phase, 'vaulting')
}

// 3. Crouch smoothly lowers eye height below parapet and cancels on jump or sprint
{
  const actions = new TrenchActions()
  const waves = new TrenchWaves(false)
  assert.equal(actions.toggleCrouch(), true)
  for (let i = 0; i < 40; i++) actions.step(1 / 60, 0, 0, false)
  assert.ok(actions.eyeHeight() < CROUCH_EYE_Y + 0.03)
  assert.ok(actions.eyeHeight() < STAND_EYE_Y - 0.45)
  actions.requestJump(0, 0, waves)
  assert.equal(actions.crouching, false)
}

// 4. ADS, Melee, Frag grenade count & refill, Flashlight toggle
{
  const actions = new TrenchActions()
  assert.equal(actions.toggleAds(), true)
  for (let i = 0; i < 40; i++) actions.step(1 / 60, 0, 0, false)
  assert.ok(actions.adsBlend > 0.95)

  assert.equal(actions.triggerMelee(), true)
  assert.equal(actions.triggerMelee(), false, 'melee respects cooldown')

  assert.equal(actions.grenades, GRENADE_MAX)
  assert.equal(actions.triggerGrenade(), true)
  assert.equal(actions.grenades, GRENADE_MAX - 1)
  assert.equal(actions.triggerGrenade(), false, 'grenade respects cooldown')
  actions.step(1.0, GROUND_Y, GROUND_Y, false)
  assert.equal(actions.triggerGrenade(), true)
  assert.equal(actions.grenades, GRENADE_MAX - 2)
  actions.refillGrenades(2)
  assert.equal(actions.grenades, GRENADE_MAX)

  assert.equal(actions.toggleFlashlight(), true)
  assert.equal(actions.toggleFlashlight(), false)
}

console.log('trenchActions tests passed')
