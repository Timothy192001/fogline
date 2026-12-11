import assert from 'node:assert/strict'
import { SIGHT, sightRange, canSee, type Visibility } from './perception.ts'

const night: Visibility = { fog: 0.014, flare: 0, flashAgo: Infinity, fireGlow: 0, crouched: false, hidden: false, onStep: false }
const r = sightRange(night)
assert.ok(r > 25 && r < 35, `about 30 m in night fog (${r.toFixed(1)})`)
assert.ok(sightRange({ ...night, fog: 0.03 }) < r, 'thicker fog: less far')
assert.ok(Math.abs(sightRange({ ...night, flare: 1 }) - SIGHT.flare) < 0.01, '60 m under a flare')
const crouchDark = sightRange({ ...night, crouched: true })
assert.ok(crouchDark > 8 && crouchDark < 12, `about 10 m crouched in the dark (${crouchDark.toFixed(1)})`)
assert.ok(sightRange({ ...night, flashAgo: 0.2 }) > r, 'firing gives you away')
assert.ok(sightRange({ ...night, fireGlow: 1 }) > r, 'a fire nearby too')
assert.ok(sightRange({ ...night, onStep: true }) > r, 'up on the fire step: easier to see')
assert.ok(sightRange({ ...night, hidden: true, crouched: true }) < crouchDark, 'crouched behind the sandbags: hardest')
// the cone: 100° wide, facing +z at heading 0
assert.ok(canSee(0, 0, 0, 0, 20, 30))
assert.ok(canSee(0, 0, 0, 15, 15, 30), '45° off: inside')
assert.ok(!canSee(0, 0, 0, 20, 5, 30), '76° off: outside')
assert.ok(!canSee(0, 0, 0, 0, -10, 30), 'behind')
assert.ok(canSee(0, 0, 0, 0, -2, 30), 'but bumped into: noticed')
assert.ok(!canSee(0, 0, 0, 0, 40, 30), 'too far')
assert.ok(canSee(0, 0, Math.PI / 2, 20, 0, 30), 'turned to +x')
console.log('perception tests passed')

// ---- hearing (Step 47)
{
  const { HEARING, heardStrength, fadedStrength, louder, heardRadius } = await import('./perception.ts')
  const { GUNS } = await import('./guns.ts')
  // gunshots carry 80-150 m; the rifle further than the pistol
  for (const g of ['rifle', 'pistol', 'smg', 'shotgun'] as const) assert.ok(GUNS[g].noise[0] >= 80 && GUNS[g].noise[0] <= 150, g)
  assert.ok(GUNS.rifle.noise[0] > GUNS.pistol.noise[0])
  // which sound wins: a rifle 60 m off beats footsteps 5 m off; a nearer shot beats a farther one
  const rifle = heardStrength(GUNS.rifle.noise[0], GUNS.rifle.noise[1], 60, 0)
  const steps = heardStrength(6, 0.15, 5, 0)
  assert.ok(louder(steps, rifle) && !louder(rifle, steps))
  assert.ok(heardStrength(120, 0.9, 20, 0) > heardStrength(120, 0.9, 90, 0))
  assert.equal(heardStrength(120, 0.9, 130, 0), 0, 'out of range: not heard')
  assert.ok(!louder(0.5, 0), 'silence never wins')
  // an old loud sound fades, so a fresh quieter one takes over
  const old = fadedStrength(0.8, HEARING.memory * 0.75)
  assert.ok(louder(old, 0.3))
  assert.equal(fadedStrength(1, HEARING.memory), 0)
  // below the parapet the walls take 30% off the radius
  assert.equal(heardRadius(100, true), 70)
  assert.equal(heardRadius(100, false), 100)
  // a muzzle cap (Step 44) cuts the radius, so fewer hear it
  const { applyMods } = await import('./mods.ts')
  assert.ok(GUNS.rifle.noise[0] * (applyMods(GUNS.rifle, ['cap']).noiseMul ?? 1) < GUNS.rifle.noise[0])
  console.log('hearing tests passed')
}
