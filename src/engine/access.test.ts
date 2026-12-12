import assert from 'node:assert/strict'
import { ACCESS_DEFAULTS, ACCESS_CHOICES, ACCESS_RANGES, TEXT_SIZE, FLASH, MARK_COLOURS, STATUS_CUE, migrateSettings } from './access.ts'

const D = { ...ACCESS_DEFAULTS, quality: 'auto', gore: 'full' }

// nothing saved, or junk: the defaults
assert.deepEqual(migrateSettings(null, D), D)
assert.deepEqual(migrateSettings('nonsense', D), D)
assert.deepEqual(migrateSettings([1, 2], D), D)

// an old save (before Step 92): other settings kept, the new ones at their defaults
const old = migrateSettings({ quality: 'low', gore: 'off', aimAssist: true }, D)
assert.equal(old.quality, 'low')
assert.equal(old.gore, 'off')
assert.equal(old.aimAssistStrength, 1)
assert.equal(old.subtitles, false)
assert.equal(old.textSize, 'normal')
assert.equal('aimAssist' in old, false) // the old key is gone

// the old Aim assist off becomes strength 0; a saved strength wins
assert.equal(migrateSettings({ aimAssist: false }, D).aimAssistStrength, 0)
assert.equal(migrateSettings({ aimAssist: false, aimAssistStrength: 0.4 }, D).aimAssistStrength, 0.4)

// bad values fall back; numbers are clamped
const bad = migrateSettings({ colourBlind: 'purple', textSize: 3, shake: 7, aimAssistStrength: -2, filmGrain: 'yes', subtitles: true, reduceFlashing: true }, D)
assert.equal(bad.colourBlind, 'off')
assert.equal(bad.textSize, 'normal')
assert.equal(bad.shake, 1)
assert.equal(bad.aimAssistStrength, 0)
assert.equal(bad.filmGrain, true)
assert.equal(bad.subtitles, true)
assert.equal(bad.reduceFlashing, true)
assert.equal(migrateSettings({ shake: NaN }, D).shake, 1)

// unknown keys (other modes) are kept
assert.equal((migrateSettings({ somethingElse: 5 }, D) as Record<string, unknown>).somethingElse, 5)

// the tables hang together
for (const [k, list] of Object.entries(ACCESS_CHOICES)) assert.ok(list!.includes(ACCESS_DEFAULTS[k as keyof typeof ACCESS_DEFAULTS] as string), k)
for (const [k, [lo, hi]] of Object.entries(ACCESS_RANGES) as [string, [number, number]][]) { const v = ACCESS_DEFAULTS[k as keyof typeof ACCESS_DEFAULTS] as number; assert.ok(v >= lo && v <= hi, k) }
assert.ok(TEXT_SIZE.normal === 1 && TEXT_SIZE.large > 1 && TEXT_SIZE.largest > TEXT_SIZE.large)
for (const v of Object.values(FLASH)) assert.ok(v > 0 && v <= 2)
for (const k of ['lightning', 'flare', 'coil', 'muzzle', 'shell'] as const) assert.ok(FLASH[k] < 1, k) // reduced means dimmer
// colour-blind palette: kill and head differ from each other and from a plain hit; every level has a mark
const C = MARK_COLOURS.colours
assert.equal(new Set([C.hit, C.kill, C.head]).size, 3)
assert.equal(new Set([STATUS_CUE[1], STATUS_CUE[2], STATUS_CUE[3]]).size, 3)
console.log('access ok')
