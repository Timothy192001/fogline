// Loading Blighthold textures: colour maps as sRGB, data maps (normal, roughness, AO, height, ORM, masks) as
// linear, decided by the file name (assets.ts colorSpaceFor). Every texture is tracked for freeing on leave.
import * as THREE from 'three'
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js'
import { colorSpaceFor, urlFor } from './assets.ts'
import type { Tracker } from './memory.ts'
import { setSecond } from './surface.ts'

const loader = new THREE.TextureLoader()

/** Apply the right colour space to a texture by its file name. */
export function setColorSpace(tex: THREE.Texture, path: string): THREE.Texture {
  tex.colorSpace = colorSpaceFor(path) === 'srgb' ? THREE.SRGBColorSpace : THREE.NoColorSpace
  return tex
}

/** Load a texture from public/blight/ (path like 'textures/medium/stone_col.webp'). */
export async function loadTex(t: Tracker, path: string, repeat = 1): Promise<THREE.Texture> {
  const tex = await loader.loadAsync(urlFor(path))
  setColorSpace(tex, path)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeat, repeat)
  tex.anisotropy = 4
  return t.track(tex)
}

// ---- Step 24: compressed texture sets (tools/blight/textures.mjs makes them) ----
// Each set is three maps in public/blight/textures/<tier>/: <name>_col (sRGB), _nrm (normal), _orm (R occlusion,
// G roughness, B metal). KTX2 (Basis) first; WebP if KTX2 isn't supported, fails, or `?ktx=0`.
// The game starts on a small set and swaps to the tier's set in the background once play has begun.

/** Texture sets: which file set, how often it repeats per material slot, normal strength. Tim: tune here. */
export const TEXTURE_SETS = {
  // tint: multiplies the colour map (the photo sources are daylight-bright; a winter night village is darker)
  mud: { normalScale: 1.0, aoIntensity: 1.0, tint: 0x9a948c },
  stone: { normalScale: 1.2, aoIntensity: 1.0, tint: 0x8c8a88 },
  wood: { normalScale: 0.9, aoIntensity: 1.0, tint: 0x8a7a6c },
  // Realism Stage 2: the village's own surfaces (vertex colours add per-building weathering on top of the tint)
  cobble: { normalScale: 1.1, aoIntensity: 1.0, tint: 0x8a857e },
  plaster: { normalScale: 0.8, aoIntensity: 1.0, tint: 0xa39b8e },
  timber: { normalScale: 1.0, aoIntensity: 1.0, tint: 0x7a6656 },
  thatch: { normalScale: 1.2, aoIntensity: 1.0, tint: 0x8c7d62 },
  bark: { normalScale: 1.1, aoIntensity: 1.0, tint: 0x7c7068 },
  snow: { normalScale: 0.7, aoIntensity: 0.8, tint: 0xb4bcc8 },
  // Realism Stage 3: leaf-strewn mud blended into the ground in the fields (surface.ts; a `second` slot)
  leafmud: { normalScale: 1.0, aoIntensity: 1.0, tint: 0x8a8070 },
  // Step 47: fabric weaves (grey detail; fabric.ts gives each fabric its dye tint)
  fab_linen: { normalScale: 1.0, aoIntensity: 1.0, tint: 0xffffff },
  fab_wool: { normalScale: 1.0, aoIntensity: 1.0, tint: 0xffffff },
  fab_felt: { normalScale: 1.0, aoIntensity: 1.0, tint: 0xffffff },
  fab_hessian: { normalScale: 1.0, aoIntensity: 1.0, tint: 0xffffff },
  fab_gambeson_d: { normalScale: 1.0, aoIntensity: 1.0, tint: 0xffffff },
  fab_gambeson_v: { normalScale: 1.0, aoIntensity: 1.0, tint: 0xffffff },
  fab_leather: { normalScale: 1.0, aoIntensity: 1.0, tint: 0xffffff }, // Step 49: ORM blue = crack network
  mail: { normalScale: 1.0, aoIntensity: 1.0, tint: 0xffffff }, // Step 50: ORM blue = ring coverage (alpha)
  plate: { normalScale: 1.0, aoIntensity: 1.0, tint: 0xffffff }, // Step 51: ORM blue = where rust starts first
  rust: { normalScale: 1.0, aoIntensity: 1.0, tint: 0xffffff }, // Step 51: ORM blue = lifted flakes
} as const
export type SetName = keyof typeof TEXTURE_SETS
export type TexTier = 'low' | 'medium' | 'high'
export const MAP_KINDS = ['col', 'nrm', 'orm'] as const
export type MapKind = (typeof MAP_KINDS)[number]

/** The texture folder a game tier ends up on (ultra shares high: 2048 everywhere but the hero set). */
export function texTierFor(tier: string): TexTier {
  return tier === 'low' ? 'low' : tier === 'medium' ? 'medium' : 'high'
}
/** The folder to start on: phones go straight to theirs; high/ultra start on medium and upgrade after play starts. */
export function startTierFor(tier: string): TexTier {
  return tier === 'low' ? 'low' : 'medium'
}
/** File path of one map. */
export function mapPath(name: SetName, kind: MapKind, tier: TexTier, ext: 'ktx2' | 'webp'): string {
  return `textures/${tier}/${name}_${kind}.${ext}`
}

/** A material slot: the materials that wear one set, and the UV repeat they use. */
export interface TexSlot {
  set: SetName; mats: THREE.MeshStandardMaterial[]; repeat: [number, number]; /** quarter turns (planks upright) */ turn?: number
  /** Realism Stage 3: blend this set into materials that already wear another (surface.ts), at repeat[0] x their UVs. List it after their own slot. */
  second?: boolean
}
type MapSet = Record<MapKind, THREE.Texture>

export class TextureSets {
  private ktx2: KTX2Loader | null = null
  private ktxBroken: boolean
  private loaded = new Map<string, MapSet>() // `${tier}/${name}` -> maps
  /** Which folder each set is on now. */
  readonly on = new Map<SetName, TexTier>()
  /** 'ktx2' or 'webp' per loaded map, for the notes. */
  readonly formats: string[] = []
  private readonly t: Tracker
  private readonly renderer: THREE.WebGLRenderer

  constructor(t: Tracker, renderer: THREE.WebGLRenderer) {
    this.t = t
    this.renderer = renderer
    this.ktxBroken = typeof location !== 'undefined' && new URLSearchParams(location.search).get('ktx') === '0'
  }

  private loaderKtx(): KTX2Loader {
    if (!this.ktx2) {
      this.ktx2 = new KTX2Loader().setTranscoderPath(urlFor('basis/'))
      this.ktx2.detectSupport(this.renderer)
      this.t.track(this.ktx2) // dispose() stops its transcoder workers
    }
    return this.ktx2
  }

  private async one(name: SetName, kind: MapKind, tier: TexTier): Promise<THREE.Texture> {
    let tex: THREE.Texture | null = null
    if (!this.ktxBroken) {
      try {
        tex = await this.loaderKtx().loadAsync(urlFor(mapPath(name, kind, tier, 'ktx2')))
        this.formats.push(`${tier}/${name}_${kind}: ktx2`)
      } catch (e) {
        console.warn(`[blight] KTX2 failed (${name}_${kind}), using WebP`, e)
        this.ktxBroken = true // don't keep trying a broken path
      }
    }
    if (!tex) {
      tex = await loader.loadAsync(urlFor(mapPath(name, kind, tier, 'webp')))
      this.formats.push(`${tier}/${name}_${kind}: webp`)
    }
    setColorSpace(tex, `${name}_${kind}`)
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping
    tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy())
    return this.t.track(tex)
  }

  /** Load one set from one tier folder (cached). */
  async load(name: SetName, tier: TexTier): Promise<MapSet> {
    const key = `${tier}/${name}`
    const have = this.loaded.get(key)
    if (have) return have
    const [col, nrm, orm] = await Promise.all(MAP_KINDS.map((k) => this.one(name, k, tier)))
    const set = { col, nrm, orm }
    this.loaded.set(key, set)
    return set
  }

  /** Put a loaded set on its materials; frees what the slot wore before (painted stand-ins or a smaller set). */
  async apply(slots: TexSlot[], tier: TexTier): Promise<void> {
    const names = [...new Set(slots.map((s) => s.set))]
    const sets = await Promise.all(names.map((n) => this.load(n, tier)))
    const old = new Set<THREE.Texture>()
    for (const s of slots) {
      const m = sets[names.indexOf(s.set)]
      const cfg = TEXTURE_SETS[s.set]
      if (s.second) {
        for (const mat of s.mats) {
          const base = (mat.userData.dry as { color: THREE.Color } | undefined)?.color ?? mat.color
          const tint = new THREE.Color(cfg.tint)
          tint.setRGB(tint.r / Math.max(0.01, base.r), tint.g / Math.max(0.01, base.g), tint.b / Math.max(0.01, base.b))
          setSecond(mat, m.col, m.nrm, m.orm, s.repeat[0], tint)
        }
        this.on.set(s.set, tier)
        continue
      }
      for (const mat of s.mats) {
        for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap'] as const) if (mat[k]) old.add(mat[k]!)
        const first = !mat.normalMap
        // one repeat per slot: each slot gets its own clones sharing the GPU upload (source) of the loaded maps
        const rep = (tex: THREE.Texture) => {
          const c = tex.clone()
          c.repeat.set(...s.repeat)
          if (s.turn) { c.center.set(0.5, 0.5); c.rotation = s.turn * Math.PI / 2 }
          this.t.track(c)
          return c
        }
        mat.map = rep(m.col)
        mat.normalMap = rep(m.nrm)
        mat.normalScale.setScalar(cfg.normalScale)
        const orm = rep(m.orm)
        mat.roughnessMap = mat.metalnessMap = mat.aoMap = orm
        mat.aoMapIntensity = cfg.aoIntensity
        mat.roughness = 1; mat.metalness = 1 // the ORM map carries both
        mat.color.setHex(cfg.tint)
        const dry = mat.userData.dry as { roughness: number; color: THREE.Color } | undefined
        if (dry) { dry.roughness = 1; dry.color.copy(mat.color) }
        if (first) mat.needsUpdate = true // new map slots: one recompile; later swaps reuse the program
      }
      this.on.set(s.set, tier)
    }
    // free the textures nothing wears any more (clones share a source: dispose of a clone frees the upload
    // only if no other texture still uses it, so dispose the whole old set)
    const worn = new Set<THREE.Texture>()
    for (const s of slots) for (const mat of s.mats) for (const k of ['map', 'normalMap', 'roughnessMap'] as const) if (mat[k]) worn.add(mat[k]!)
    for (const o of old) if (!worn.has(o)) this.t.release(o)
    for (const [key, set] of this.loaded) if (!key.startsWith(tier + '/')) { for (const x of Object.values(set)) this.t.release(x); this.loaded.delete(key) }
  }
}
