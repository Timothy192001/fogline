import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { FLASHLIGHT, lightingBudget } from './lighting.ts'
import {
  FLASH_LIGHT_NAME, FLASH_SHADOW, FlashShadowBudget, assessFlash, atlasBytes, atlasTexels, faceTexels,
  findFlash, flashShadowPolicy, texelSaving,
} from './phoneFlashShadowBudget.ts'
import type { FlashLightLike, ShadowTargetLike } from './phoneFlashShadowBudget.ts'

// --- Fakes shaped like the parts of THREE.PointLight / SpotLight we touch.

class Size {
  x: number
  y: number
  sets = 0
  constructor(side: number, y = side) {
    this.x = side
    this.y = y
  }
  set(x: number, y: number) {
    this.x = x
    this.y = y
    this.sets++
    return this
  }
}

class Target implements ShadowTargetLike {
  disposed = 0
  width: number
  height: number
  constructor(width: number, height: number) {
    this.width = width
    this.height = height
  }
  dispose() { this.disposed++ }
}

interface FakeLight extends FlashLightLike {
  shadow: FlashLightLike['shadow'] & {
    mapSize: Size
    map: Target | null
    autoUpdate: boolean
    bias: number
    normalBias: number
    camera: { near: number }
  }
}

/** The flash exactly as modules/lighting.ts builds it for a quality tier. */
function flash(quality = 'auto'): FakeLight {
  const side = lightingBudget(quality).flash
  return {
    name: FLASH_LIGHT_NAME,
    isPointLight: true,
    castShadow: side > 0,
    shadow: {
      mapSize: new Size(side || 1), map: null, needsUpdate: false, autoUpdate: false,
      bias: -0.0015, normalBias: 0.02, camera: { near: 0.25 },
    },
  }
}

/** The chest lamp, which must never be chosen or resized. */
function chestLamp(quality = 'auto') {
  const side = lightingBudget(quality).shadow
  return {
    name: 'Body flashlight',
    isSpotLight: true,
    castShadow: true,
    shadow: { mapSize: new Size(side), map: null, needsUpdate: false },
  }
}

/** What three's shadow pass does on first use: allocate at the CURRENT size. */
function allocate(light: FakeLight) {
  const { mapSize } = light.shadow
  light.shadow.map = new Target(mapSize.x * FLASH_SHADOW.atlas.x, mapSize.y * FLASH_SHADOW.atlas.y)
  light.shadow.needsUpdate = false
  return light.shadow.map
}

// --- Policy: coarse pointers on auto only.

assert.deepEqual(flashShadowPolicy('auto', true), { shrink: true, why: 'phone' })
assert.deepEqual(flashShadowPolicy('auto', false), { shrink: false, why: 'desktop' })
// Low has no flash shadow; medium/high are explicit choices, even on a phone.
for (const quality of ['low', 'medium', 'high']) {
  assert.deepEqual(flashShadowPolicy(quality, true), { shrink: false, why: 'quality' }, quality)
  assert.deepEqual(flashShadowPolicy(quality, false), { shrink: false, why: 'quality' }, quality)
  // Not even the desktop comparison flag overrides an explicit tier.
  assert.equal(flashShadowPolicy(quality, false, '?phoneflashshadow=1').shrink, false, quality)
}
assert.deepEqual(flashShadowPolicy('auto', true, '?phoneflashshadow=0'), { shrink: false, why: 'disabled' })
assert.deepEqual(flashShadowPolicy('auto', true, '?mode=bodycam-trial&phoneflashshadow=off'), { shrink: false, why: 'disabled' })
assert.deepEqual(flashShadowPolicy('auto', false, '?mode=bodycam-trial&phoneflashshadow=1'), { shrink: true, why: 'forced' })
assert.deepEqual(flashShadowPolicy('auto', false, '?phoneflashshadow=on'), { shrink: true, why: 'forced' })
assert.deepEqual(flashShadowPolicy('auto', true, '?phoneflashshadow=1'), { shrink: true, why: 'phone' })
// Unrelated or malformed flags change nothing.
assert.deepEqual(flashShadowPolicy('auto', false, '?phoneflashshadow=yes'), { shrink: false, why: 'desktop' })
assert.deepEqual(flashShadowPolicy('auto', true, '?phonehaze=0'), { shrink: true, why: 'phone' })
// Unknown tiers are treated as explicit, never as auto.
assert.equal(flashShadowPolicy('ultra', true).shrink, false)

// --- The budget this step assumes is the one lighting.ts actually uses.

assert.equal(lightingBudget('auto').flash, FLASH_SHADOW.from)
assert.equal(lightingBudget('low').flash, 0)
assert.ok(lightingBudget('medium').flash > FLASH_SHADOW.from)
assert.ok(lightingBudget('high').flash > FLASH_SHADOW.from)
// The chest lamp's own map is a separate budget and stays as it is.
assert.equal(lightingBudget('auto').shadow, 512)

// --- Texel accounting: a 75% cut across all six faces.

assert.equal(faceTexels(256), 393_216)
assert.equal(faceTexels(128), 98_304)
assert.equal(faceTexels(FLASH_SHADOW.from) - faceTexels(FLASH_SHADOW.to), 294_912)
assert.equal(texelSaving(FLASH_SHADOW.from, FLASH_SHADOW.to), 0.75)
assert.equal(faceTexels(FLASH_SHADOW.to) * 4, faceTexels(FLASH_SHADOW.from))
// Three's 4 x 2 atlas (two unused cells) shrinks by the same factor.
assert.equal(atlasTexels(256), 1024 * 512)
assert.equal(atlasTexels(128), 512 * 256)
assert.equal(1 - atlasTexels(128) / atlasTexels(256), 0.75)
assert.equal(atlasBytes(256), 4 * 1024 * 1024)
assert.equal(atlasBytes(128), 1024 * 1024)
assert.equal(texelSaving(256, 256), 0)
assert.throws(() => texelSaving(0, 128), 'zero side')
assert.throws(() => texelSaving(256, -1), 'negative side')

// --- Finding the flash: exact name, point lights only.

{
  const lamp = chestLamp()
  const muzzle = flash()
  const partner = { name: 'Partner flashlight', isSpotLight: true }
  const viewmodel = { name: 'Viewmodel muzzle light', isPointLight: true }
  assert.equal(findFlash([lamp, partner, viewmodel, muzzle]), muzzle)
  assert.equal(findFlash([lamp, partner, viewmodel]), null)
  assert.equal(findFlash([]), null)
  assert.equal(findFlash(undefined), null)
  assert.equal(findFlash(null), null)
  // A spot light that happens to carry the name is not a cube shadow.
  assert.equal(findFlash([{ name: FLASH_LIGHT_NAME, isSpotLight: true }]), null)
}

// --- Eligibility of the light itself.

assert.equal(assessFlash(null), 'missing')
assert.equal(assessFlash(undefined), 'missing')
assert.equal(assessFlash(flash('auto')), 'ready')
assert.equal(assessFlash(flash('low')), 'no-shadow')
assert.equal(assessFlash(flash('medium')), 'size')
assert.equal(assessFlash(flash('high')), 'size')
{
  const light = flash()
  allocate(light)
  assert.equal(assessFlash(light), 'allocated')
  const odd = flash()
  odd.shadow.mapSize.set(256, 128)
  assert.equal(assessFlash(odd), 'size')
  const off = flash()
  off.castShadow = false
  assert.equal(assessFlash(off), 'no-shadow')
}

// --- Apply: only the size changes, and only before allocation.

{
  const light = flash()
  const lamp = chestLamp()
  const before = JSON.stringify({ ...light.shadow, mapSize: null })
  const budget = new FlashShadowBudget<FakeLight>()
  assert.equal(budget.apply(light), 'ready')
  assert.equal(budget.target, light)
  assert.deepEqual([light.shadow.mapSize.x, light.shadow.mapSize.y], [128, 128])
  // Warmup and shot refresh still drive one exposure at a time; bias, near
  // plane and casting are untouched; the chest lamp is never involved.
  assert.equal(JSON.stringify({ ...light.shadow, mapSize: null }), before)
  assert.equal(light.castShadow, true)
  assert.equal(light.shadow.autoUpdate, false)
  assert.equal(lamp.shadow.mapSize.x, 512)
  assert.equal(lamp.shadow.mapSize.sets, 0)
  // Idempotent.
  assert.equal(budget.apply(light), 'ready')
  assert.equal(light.shadow.mapSize.sets, 1)

  // The renderer's first shadow pass then allocates the quartered atlas,
  // and lighting's warmup and per-shot needsUpdate keep working on it.
  const map = allocate(light)
  assert.deepEqual([map.width, map.height], [512, 256])
  assert.equal(map.width * map.height, atlasTexels(128))
  light.shadow.needsUpdate = true // lighting's onShot -> onBeforeRender
  assert.equal(light.shadow.needsUpdate, true)
}

// Ineligible lights are left exactly as they are, and nothing is held.
for (const [light, verdict] of [
  [flash('low'), 'no-shadow'],
  [flash('medium'), 'size'],
  [flash('high'), 'size'],
] as const) {
  const budget = new FlashShadowBudget<FakeLight>()
  const side = light.shadow.mapSize.x
  assert.equal(budget.apply(light), verdict)
  assert.equal(budget.target, null)
  assert.equal(light.shadow.mapSize.x, side)
  assert.equal(light.shadow.mapSize.sets, 0)
  assert.equal(budget.release(), 'idle')
  assert.equal(light.shadow.mapSize.x, side)
}

// An already allocated map is never resized (three would draw 128 viewports
// into a 1024 x 512 atlas still sampled as 256).
{
  const light = flash()
  const map = allocate(light)
  const budget = new FlashShadowBudget<FakeLight>()
  assert.equal(budget.apply(light), 'allocated')
  assert.equal(light.shadow.mapSize.x, 256)
  assert.equal(light.shadow.map, map)
  assert.equal(map.disposed, 0)
  assert.equal(budget.release(), 'idle')
}

// Missing light: nothing happens, nothing to undo, and a later flash is still
// caught if it arrives before its first draw.
{
  const budget = new FlashShadowBudget<FakeLight>()
  assert.equal(budget.apply(null), 'missing')
  assert.equal(findFlash([chestLamp()]), null)
  assert.equal(budget.apply(null), 'missing')
  assert.equal(budget.target, null)
  assert.equal(budget.release(), 'idle')
  const late = flash()
  assert.equal(findFlash([chestLamp(), late]), late)
  assert.equal(budget.apply(late), 'ready')
  assert.equal(late.shadow.mapSize.x, 128)
}

// --- Teardown.

// Never drawn: the exact original size comes back.
{
  const light = flash()
  const budget = new FlashShadowBudget<FakeLight>()
  budget.apply(light)
  assert.equal(budget.release(), 'restored')
  assert.deepEqual([light.shadow.mapSize.x, light.shadow.mapSize.y], [256, 256])
  assert.equal(light.shadow.map, null)
  assert.equal(budget.target, null)
  // Only once.
  assert.equal(budget.release(), 'idle')
  assert.equal(light.shadow.mapSize.sets, 2)
}

// Drawn at the phone size while still in the scene: size restored, the small
// map released and one dark exposure requested to rebuild it at 256.
{
  const light = flash()
  const budget = new FlashShadowBudget<FakeLight>()
  budget.apply(light)
  const map = allocate(light)
  assert.equal(budget.release(true), 'reallocated')
  assert.equal(map.disposed, 1)
  assert.equal(light.shadow.map, null)
  assert.equal(light.shadow.needsUpdate, true)
  assert.equal(light.shadow.autoUpdate, false)
  assert.deepEqual([light.shadow.mapSize.x, light.shadow.mapSize.y], [256, 256])
  // The next shadow pass allocates the original full-size atlas.
  const again = allocate(light)
  assert.deepEqual([again.width, again.height], [1024, 512])
  assert.equal(budget.release(), 'idle')
  assert.equal(again.disposed, 0)
}

// Lighting already tore the flash down: its map was disposed by its owner and
// must not be disposed again, and the light is not ours to edit.
{
  const light = flash()
  const budget = new FlashShadowBudget<FakeLight>()
  budget.apply(light)
  const map = allocate(light)
  map.dispose() // light.dispose() in lighting's own teardown
  assert.equal(budget.release(false), 'detached')
  assert.equal(map.disposed, 1)
  assert.equal(light.shadow.map, map)
  assert.equal(budget.target, null)
}

// forget() drops the reference without touching anything.
{
  const light = flash()
  const budget = new FlashShadowBudget<FakeLight>()
  budget.apply(light)
  budget.forget()
  assert.equal(budget.target, null)
  assert.equal(budget.release(), 'idle')
  assert.equal(light.shadow.mapSize.x, 128)
}

// Someone else resized it afterwards: theirs now, left alone.
{
  const light = flash()
  const budget = new FlashShadowBudget<FakeLight>()
  budget.apply(light)
  light.shadow.mapSize.set(64, 64)
  assert.equal(budget.release(), 'claimed')
  assert.equal(light.shadow.mapSize.x, 64)
}

// A map at some other size exists under our size (should not happen): do not
// make it worse by changing the size or disposing someone else's target.
{
  const light = flash()
  const budget = new FlashShadowBudget<FakeLight>()
  budget.apply(light)
  const foreign = new Target(1024, 512)
  light.shadow.map = foreign
  assert.equal(budget.release(), 'mismatched')
  assert.equal(foreign.disposed, 0)
  assert.equal(light.shadow.map, foreign)
  assert.equal(light.shadow.mapSize.x, 128)
}

// A fresh budget can be applied again after a full restore (mode re-entry).
{
  const light = flash()
  const first = new FlashShadowBudget<FakeLight>()
  first.apply(light)
  first.release()
  const second = new FlashShadowBudget<FakeLight>()
  assert.equal(second.apply(light), 'ready')
  assert.equal(light.shadow.mapSize.x, 128)
}

// --- Contract with modules/lighting.ts this module depends on. If any of
// these change, assessFlash stands down (size/name) rather than guess.

{
  const source = readFileSync(new URL('./modules/lighting.ts', import.meta.url).pathname, 'utf8')
  assert.ok(source.includes(`flash.name = '${FLASH_LIGHT_NAME}'`), 'lighting names the flash')
  assert.ok(source.includes('flash.shadow.mapSize.setScalar(budget.flash || 1)'), 'flash size comes from the budget')
  assert.ok(source.includes('flash.shadow.autoUpdate = false'), 'one exposure per shot')
  assert.ok(source.includes('flash.shadow.needsUpdate = true'), 'shot refresh and warmup')
  assert.ok(/order:\s*40,/.test(source), 'lighting initialises at order 40')
  const ownSource = readFileSync(new URL('./modules/phoneFlashShadowBudget.ts', import.meta.url).pathname, 'utf8')
  assert.ok(/order:\s*40,/.test(ownSource), 'runs at the same order, straight after lighting by file name')
  assert.ok('lighting.ts' < 'phoneFlashShadowBudget.ts')
  // The pulse this map is drawn for is short: nothing lingers after it.
  assert.ok(FLASHLIGHT.flashDuration < 0.1)
}
