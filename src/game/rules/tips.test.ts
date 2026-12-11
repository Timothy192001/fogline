import assert from 'node:assert/strict'
import { nextTip, tipText, type TipCtx } from './tips.ts'

const calm: TipCtx = { t: 0, wave: false, magFrac: 1, canUse: false, zombieDist: Infinity }
assert.equal(nextTip(calm, [], {}), null) // nothing straight away
assert.equal(nextTip({ ...calm, t: 2 }, [], {}), 'move')
assert.equal(nextTip({ ...calm, t: 2 }, ['move'], {}), null) // seen in an earlier game
assert.equal(nextTip({ ...calm, t: 2 }, [], { move: true }), null) // already moved: no need
// a zombie in your face comes before the wave tip
assert.equal(nextTip({ ...calm, t: 9, wave: true, zombieDist: 2 }, ['move'], {}), 'melee')
assert.equal(nextTip({ ...calm, t: 9, wave: true }, ['move'], {}), 'fire')
assert.equal(nextTip({ ...calm, t: 9, wave: true, magFrac: 0.2 }, ['move'], { fire: true }), 'reload')
assert.equal(nextTip({ ...calm, t: 9, canUse: true }, ['move', 'fire', 'reload', 'melee'], {}), 'use')
assert.equal(nextTip({ ...calm, t: 9, wave: true, canUse: true, zombieDist: 1, magFrac: 0 }, ['move', 'fire', 'reload', 'use', 'melee'], {}), null)

const kb = { device: 'kb' as const, move: 'WASD', aim: 'Right click', fire: 'Left click', reload: 'R', use: 'E', melee: 'V', sprint: 'Shift' }
assert.match(tipText('reload', kb), /R to reload/)
assert.match(tipText('melee', { ...kb, melee: 'B' }), /B to hit/)
assert.match(tipText('fire', { ...kb, device: 'touch' }), /FIRE/)
assert.match(tipText('use', { ...kb, device: 'pad', use: 'LB' }), /LB/)
console.log('tips tests passed')
