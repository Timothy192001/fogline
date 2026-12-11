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
