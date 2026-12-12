import assert from 'node:assert/strict'
import { HOLDFAST_SOUND, HOLDFAST_MUSIC, musicTarget, fadeToward } from './sounds.ts'
import { SFX } from '../../engine/sfx.ts'
import { MODERN_GUNS } from './arms.ts'

// every sound named is one Fogline can make (code-made, so Holdfast downloads nothing)
for (const g of Object.keys(MODERN_GUNS)) assert.ok(SFX[HOLDFAST_SOUND.guns[g as keyof typeof HOLDFAST_SOUND.guns]], g)
for (const [k, v] of Object.entries(HOLDFAST_SOUND)) if (typeof v === 'string') assert.ok(SFX[v], `${k}: ${v}`)
assert.ok(SFX[HOLDFAST_MUSIC.calm] && SFX[HOLDFAST_MUSIC.fight])

const calm = { swarm: false, pursuit: 0, near: 0, night: false, down: false }
assert.deepEqual(musicTarget(calm), { calm: 1, fight: 0 })
assert.equal(musicTarget({ ...calm, night: true }).calm, 0.6)
assert.deepEqual(musicTarget({ ...calm, swarm: true }), { calm: 0, fight: 1 })
assert.equal(musicTarget({ ...calm, pursuit: 1 }).fight, 0.5)
assert.equal(musicTarget({ ...calm, near: 3 }).fight, 0.5)
assert.deepEqual(musicTarget({ ...calm, swarm: true, down: true }), { calm: 0, fight: 0 })
// fades: steady, no overshoot
assert.equal(fadeToward(0, 1, 1), 0.25)
assert.equal(fadeToward(0.9, 1, 1), 1)
assert.equal(fadeToward(1, 0, 2), 0.5)
console.log('holdfast sounds ok')
