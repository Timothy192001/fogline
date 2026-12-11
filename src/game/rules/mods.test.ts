import assert from 'node:assert/strict'
import { GUNS } from './guns.ts'
import { MODS, MOD_ORDER, applyMods, canFit } from './mods.ts'
import { upgrade } from './armourer.ts'

const smg = GUNS.smg
// each mod changes the right stat
const lug = applyMods(smg, ['lug']); assert.equal(lug.lug, true)
const sc = applyMods(smg, ['scope']); assert.ok(sc.adsFov < smg.adsFov && sc.adsSpread < smg.adsSpread)
const mg = applyMods(smg, ['mag']); assert.equal(mg.mag, 48); assert.ok(mg.spare > smg.spare)
const sl = applyMods(smg, ['sling']); assert.ok(sl.swap! < 1)
const cap = applyMods(smg, ['cap']); assert.ok(cap.flashMul! < 1 && cap.noiseMul! < 1 && cap.fx.volume < smg.fx.volume)
// stacking: all five together change all five things, and the order they're bought in doesn't matter
const all = applyMods(smg, ['cap', 'sling', 'mag', 'scope', 'lug'])
assert.deepEqual(all, applyMods(smg, [...MOD_ORDER]))
assert.equal(all.mag, 48); assert.equal(all.lug, true); assert.equal(all.adsFov, sc.adsFov); assert.equal(all.swap, sl.swap); assert.equal(all.noiseMul, cap.noiseMul)
assert.deepEqual(all.mods, MOD_ORDER)
// once each: listing one twice does nothing more
assert.deepEqual(applyMods(smg, ['mag', 'mag']), mg)
// the base gun is never changed
assert.equal(GUNS.smg.mag, 32); assert.equal(GUNS.smg.mods, undefined)
// with the bench's upgrade: the bigger magazine grows the upgraded one
const up = applyMods(upgrade(smg), ['mag'])
assert.equal(up.mag, Math.round(upgrade(smg).mag * 1.5)); assert.ok(up.upgraded)
// mods that don't fit are ignored; canFit
assert.equal(applyMods(GUNS.rifle, ['lug']).lug, undefined)
assert.equal(canFit(GUNS.rifle, 'lug'), false)
assert.equal(canFit(GUNS.shotgun, 'lug'), true)
assert.equal(canFit(applyMods(GUNS.shotgun, ['lug']), 'lug'), false)
assert.equal(canFit(GUNS.semi, 'scope'), false, 'no scope on a pistol')
// every mod fits something and costs something
for (const m of MOD_ORDER) assert.ok(MODS[m].fits.length > 0 && MODS[m].price > 0)
console.log('mods tests passed')
