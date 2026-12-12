import assert from 'node:assert/strict'
import { GORE_FX, goreFx } from './gorefx.ts'

const [f, r, o] = [GORE_FX.full, GORE_FX.reduced, GORE_FX.off]
// each step down shows less
assert.ok(f.plateBlood > r.plateBlood && r.plateBlood > o.plateBlood && o.plateBlood === 0)
assert.ok(f.mudFlesh > r.mudFlesh && r.mudFlesh >= o.mudFlesh && o.mudFlesh === 0)
assert.ok(f.burnTongues >= r.burnTongues && r.burnTongues >= o.burnTongues && o.burnTongues >= 1) // a burning body still shows it burns
assert.ok(f.burnSize > r.burnSize && r.burnSize > o.burnSize)
assert.equal(o.bossIchor, false)
// unknown: full (as the Gore setting's default)
assert.equal(goreFx('nonsense'), GORE_FX.full)
assert.equal(goreFx('off'), GORE_FX.off)
console.log('gorefx ok')
