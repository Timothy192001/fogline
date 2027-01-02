// Phone budget for the muzzle flash's shadow. Pure numbers and structural
// types, no three, so node can test every rule.
//
// modules/lighting.ts gives the "Muzzle flash" point light a cube shadow at
// 256 texels a face on the auto preset. Three packs the six faces of a point
// shadow into a 4 x 2 atlas, so that is a 1024 x 512 colour target plus its
// depth buffer, re-rendered from six cameras on every shot. On a phone the
// flash is lit for 65 ms (FLASHLIGHT.flashDuration) and only ever seen through
// heavy grain, the recording's block compression and a 844 x 390 or smaller
// viewport, where 128 a face is already finer than what survives the picture.
// Halving the face side quarters the texels to render, store and filter.
//
// Only the map SIZE changes. Lighting keeps ownership of everything else:
// castShadow, autoUpdate = false (one exposure per shot), the warmup redraws
// that compile shadow programs while dark, the shot refresh that burns the
// shadow in where the round went off, its bias, normalBias and near plane, and
// the chest flashlight's own spot shadow, which is never looked at here.
//
// Three allocates a shadow target the first time its light is rendered and
// never resizes it afterwards: changing mapSize on an allocated map would draw
// smaller viewports into the old atlas while the shader still samples it as
// the new size. So an allocated map is always left alone, and teardown only
// restores a map it can return to a consistent state.

/** Name lighting.ts gives the flash. The chest lamp is "Body flashlight". */
export const FLASH_LIGHT_NAME = 'Muzzle flash'

export const FLASH_SHADOW = {
  /** Per-face side lighting.ts uses on auto (lightingBudget('auto').flash). */
  from: 256,
  /** Per-face side on phones. */
  to: 128,
  /** A cube shadow looks six ways. */
  faces: 6,
  /** Three's PointLightShadow frame extents: faces packed 4 wide, 2 high. */
  atlas: { x: 4, y: 2 },
  /** RGBA8 packed depth plus a 24/8 depth-stencil attachment, per texel. */
  bytesPerTexel: 8,
} as const

export type FlashShadowQuality = 'auto' | 'low' | 'medium' | 'high' | string

export interface FlashShadowPolicy {
  /** True when the phone-sized flash shadow should be installed. */
  shrink: boolean
  /** Short reason, for tests and diagnostics. */
  why: 'phone' | 'forced' | 'disabled' | 'quality' | 'desktop'
}

/** Coarse-pointer devices on the automatic preset only.
 *
 * - low already has no flash shadow at all (lightingBudget('low').flash is 0);
 * - medium and high are explicit requests for the full effect;
 * - desktop on auto keeps 256.
 *
 * `?phoneflashshadow=0` turns it off on a phone. `?phoneflashshadow=1` treats
 * a fine pointer as a phone for desktop comparison, but still never touches an
 * explicitly chosen tier. */
export function flashShadowPolicy(quality: FlashShadowQuality, coarsePointer: boolean, search = ''): FlashShadowPolicy {
  const flag = new URLSearchParams(search).get('phoneflashshadow')
  if (quality !== 'auto') return { shrink: false, why: 'quality' }
  if (flag === '0' || flag === 'off') return { shrink: false, why: 'disabled' }
  if (coarsePointer) return { shrink: true, why: 'phone' }
  if (flag === '1' || flag === 'on') return { shrink: true, why: 'forced' }
  return { shrink: false, why: 'desktop' }
}

/** Texels across all six faces at a given face side. */
export function faceTexels(side: number, faces: number = FLASH_SHADOW.faces): number {
  return side * side * faces
}

/** Texels in the whole render target three allocates for a point shadow. */
export function atlasTexels(side: number): number {
  return side * FLASH_SHADOW.atlas.x * side * FLASH_SHADOW.atlas.y
}

/** Rough GPU bytes for the atlas (colour plus depth attachment). */
export function atlasBytes(side: number): number {
  return atlasTexels(side) * FLASH_SHADOW.bytesPerTexel
}

/** Fraction of the six faces' texels removed by going from one side to another. */
export function texelSaving(from: number, to: number): number {
  if (!(from > 0) || !(to > 0)) throw new RangeError('Shadow sides must be positive')
  return 1 - faceTexels(to) / faceTexels(from)
}

// --- Structural view of the parts of a THREE.PointLight this touches.

export interface ShadowTargetLike {
  width: number
  height: number
  dispose(): void
}

export interface FlashShadowLike {
  mapSize: { x: number; y: number; set(x: number, y: number): unknown }
  map: ShadowTargetLike | null
  needsUpdate: boolean
}

export interface FlashLightLike {
  name: string
  castShadow: boolean
  isPointLight?: boolean
  shadow: FlashShadowLike
}

/** The lighting module's flash from the trial's light list, or null. Only a
 * point light by the exact name: never the chest lamp, the partner's torch or
 * the weapon's own fallback "Viewmodel muzzle light". */
export function findFlash<L extends { name: string; isPointLight?: boolean }>(lights: readonly L[] | null | undefined): L | null {
  if (!lights) return null
  for (const light of lights) if (light && light.name === FLASH_LIGHT_NAME && light.isPointLight === true) return light
  return null
}

export type FlashShadowAssessment =
  | 'missing' // no flash light (yet)
  | 'no-shadow' // it does not cast (low tier, or another module turned it off)
  | 'allocated' // its map already exists at a fixed size
  | 'size' // not the 256 square lighting.ts builds on auto, so someone else chose
  | 'ready'

/** Whether a light can safely take the phone size right now. */
export function assessFlash(light: FlashLightLike | null | undefined): FlashShadowAssessment {
  if (!light) return 'missing'
  if (!light.castShadow) return 'no-shadow'
  if (light.shadow.map !== null) return 'allocated'
  const { x, y } = light.shadow.mapSize
  if (x !== FLASH_SHADOW.from || y !== FLASH_SHADOW.from) return 'size'
  return 'ready'
}

export type FlashShadowRelease =
  | 'idle' // nothing was applied
  | 'detached' // the light left the scene with its owner; nothing to restore
  | 'claimed' // mapSize was changed again by someone else; theirs now
  | 'restored' // map never allocated; size put back
  | 'reallocated' // map was ours; size put back and map released for a fresh exposure
  | 'mismatched' // a map at some other size exists; touching it would break it

/** Applies the phone size to one light and undoes it exactly once. */
export class FlashShadowBudget<L extends FlashLightLike = FlashLightLike> {
  /** The light currently carrying the phone size, if any. */
  target: L | null = null
  private original = { x: 0, y: 0 }

  /** Shrink the light's shadow if it is safe to, returning why or why not.
   * Once applied, later calls are no-ops that report 'ready'. */
  apply(light: L | null | undefined): FlashShadowAssessment {
    if (this.target) return 'ready'
    const verdict = assessFlash(light)
    if (verdict !== 'ready' || !light) return verdict
    const { mapSize } = light.shadow
    this.original = { x: mapSize.x, y: mapSize.y }
    mapSize.set(FLASH_SHADOW.to, FLASH_SHADOW.to)
    this.target = light
    return 'ready'
  }

  /** Drop the reference without touching the light (its owner disposed it). */
  forget() {
    this.target = null
  }

  /** Undo, if the light is still in a state this module can vouch for.
   * `attached` is false once the light has left the scene: its owner has
   * already disposed it, and a second dispose of its map is not ours to do. */
  release(attached = true): FlashShadowRelease {
    const light = this.target
    this.target = null
    if (!light) return 'idle'
    if (!attached) return 'detached'
    const { mapSize } = light.shadow
    if (mapSize.x !== FLASH_SHADOW.to || mapSize.y !== FLASH_SHADOW.to) return 'claimed'
    const map = light.shadow.map
    if (map === null) {
      mapSize.set(this.original.x, this.original.y)
      return 'restored'
    }
    if (map.width !== FLASH_SHADOW.to * FLASH_SHADOW.atlas.x || map.height !== FLASH_SHADOW.to * FLASH_SHADOW.atlas.y) {
      return 'mismatched'
    }
    // Ours, allocated at the phone size. Put the original size back and let
    // the next shadow pass allocate it fresh. Lighting keeps autoUpdate off,
    // so ask for one exposure; the flash is dark between shots, so this is
    // the same unseen redraw as lighting's own warmup.
    mapSize.set(this.original.x, this.original.y)
    map.dispose()
    light.shadow.map = null
    light.shadow.needsUpdate = true
    return 'reallocated'
  }
}
