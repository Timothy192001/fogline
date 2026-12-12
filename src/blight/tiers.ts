// Blighthold quality tiers. Low / Medium are for phones, High for laptops, Ultra for desktop GPUs (opt-in,
// never picked on a phone). Every system reads its numbers from TIERS through `app.tier`.
export type TierName = 'low' | 'medium' | 'high' | 'ultra'
export const TIER_NAMES: TierName[] = ['low', 'medium', 'high', 'ultra']

export interface TierDef {
  /** Texture set loaded for this tier (folder under public/blight/textures/). */
  textures: TierName
  /** Moon shadow map size and cascade count (0 = no shadows, blob shadows instead). */
  shadowMap: number
  cascades: number
  /** Fire lights that are real lights / that cast shadows. */
  fireLights: number
  fireShadows: number
  /** Post passes. */
  post: { bloom: boolean; grain: boolean; ao: boolean; aa: 'none' | 'fxaa' | 'msaa' | 'taa'; volumetric: boolean; eyeAdapt: boolean }
  pixelRatio: number
  /** Distances (m) where people and props switch to the .lod model, the .far model, and (crowds) the impostor card. */
  lod: [number, number, number]
  /** Cross-fade level changes with a dither (lod.ts) instead of switching at once. */
  lodFade: boolean
  maxDead: number
  /** Step 45: how many of the nearest dead may be at full detail; the rest stay on .lod or below (never within LOD_FADE.near). */
  fullDead: number
  /** Multiplier on particle counts (blood, embers, smoke, rain). */
  particles: number
  cloth: 'none' | 'springs' | 'verlet'
  hairCards: number
  /** Close-up detail maps (pores, weave). */
  detail: number
}

export const TIERS: Record<TierName, TierDef> = {
  low:    { textures: 'low',    shadowMap: 0,    cascades: 0, fireLights: 2, fireShadows: 0, post: { bloom: false, grain: false, ao: false, aa: 'none', volumetric: false, eyeAdapt: false }, pixelRatio: 1,    lod: [10, 28, 45], lodFade: false, maxDead: 18, fullDead: 2, particles: 0.4, cloth: 'none',    hairCards: 0.3, detail: 0 },
  medium: { textures: 'medium', shadowMap: 1024, cascades: 1, fireLights: 3, fireShadows: 0, post: { bloom: true,  grain: false, ao: false, aa: 'fxaa', volumetric: false, eyeAdapt: false }, pixelRatio: 1.5,  lod: [14, 40, 60], lodFade: false, maxDead: 26, fullDead: 4, particles: 0.7, cloth: 'springs', hairCards: 0.6, detail: 0.5 },
  high:   { textures: 'high',   shadowMap: 2048, cascades: 3, fireLights: 4, fireShadows: 1, post: { bloom: true,  grain: true,  ao: true,  aa: 'msaa', volumetric: true, eyeAdapt: true }, pixelRatio: 2,    lod: [20, 60, 90], lodFade: true, maxDead: 40, fullDead: 10, particles: 1,   cloth: 'verlet',  hairCards: 1,   detail: 1 },
  ultra:  { textures: 'ultra',  shadowMap: 4096, cascades: 4, fireLights: 4, fireShadows: 2, post: { bloom: true,  grain: true,  ao: true,  aa: 'taa',  volumetric: true, eyeAdapt: true }, pixelRatio: 2,    lod: [30, 80, 120], lodFade: true, maxDead: 60, fullDead: 20, particles: 1.3, cloth: 'verlet',  hairCards: 1,   detail: 1 },
}

export interface DeviceInfo {
  /** Fogline's Settings > Graphics. */
  quality: 'auto' | 'low' | 'medium' | 'high'
  phone: boolean
  maxTexture: number
  /** navigator.deviceMemory (GB) where the browser tells it. */
  memoryGB?: number
  /** GPU name (WEBGL_debug_renderer_info) where allowed. */
  gpu?: string
  /** ?tier= in the address. */
  forced?: string | null
}

/** Pick the starting tier. Phones never start above Medium; Ultra only on desktop and only when asked for. */
export function pickTier(d: DeviceInfo): TierName {
  const cap: TierName = d.phone ? 'medium' : 'ultra'
  const clamp = (t: TierName): TierName => TIER_NAMES.indexOf(t) > TIER_NAMES.indexOf(cap) ? cap : t
  if (d.forced && (TIER_NAMES as string[]).includes(d.forced)) return d.forced === 'ultra' && d.phone ? 'medium' : d.forced as TierName
  if (d.quality !== 'auto') return clamp(d.quality)
  const weakGpu = /swiftshader|llvmpipe|software|mali-4|adreno \(tm\) [3-5]\d\d|powervr|intel.*hd graphics [2-5]\d{3}/i.test(d.gpu ?? '')
  if (d.phone) return (d.memoryGB !== undefined && d.memoryGB <= 3) || d.maxTexture < 4096 || weakGpu ? 'low' : 'medium'
  return weakGpu || d.maxTexture < 8192 ? 'medium' : 'high'
}

export function lowerTier(t: TierName): TierName | null {
  const i = TIER_NAMES.indexOf(t)
  return i > 0 ? TIER_NAMES[i - 1] : null
}

/**
 * The safety net: if frames stay slower than `slowMs` for `holdS` seconds, ask for one tier lower.
 * Feed it every frame's real time; it returns true once when it's time to drop.
 */
export class SlowWatch {
  private slowFor = 0
  private cooldown = 0
  slowMs = 40
  holdS = 5
  frame(ms: number, dt: number): boolean {
    if (this.cooldown > 0) { this.cooldown -= dt; return false }
    this.slowFor = ms > this.slowMs ? this.slowFor + dt : Math.max(0, this.slowFor - dt * 2)
    if (this.slowFor >= this.holdS) { this.slowFor = 0; this.cooldown = 8; return true }
    return false
  }
}
