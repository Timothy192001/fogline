// Loading the Blighthold cast by tier (Step 29). Each cast member has a base model (<id>.json -> <id>.glb, 1k
// textures, Low / Medium) and a High / Ultra set (<id>.high.json -> <id>_2k.glb, 2048 skin, KTX2 textures); the
// player also has an Ultra hero set (<id>.ultra.json -> <id>_4k.glb: face and hands as their own 4096 materials).
// KTX2 needs a KTX2Loader on the shared character loader: castKtx2On() at start, castKtx2Off() when the app goes.
// If a tier's set fails to load (no KTX2, missing file, ?ktx=0), the base model is used.
import * as THREE from 'three'
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js'
import { loadCharacter, setCharacterKtx2, type Character } from '../engine/character.ts'
import { urlFor } from './assets.ts'
import { castFiles } from './cast.ts'
import type { TierName } from './tiers.ts'

let ktx: KTX2Loader | null = null
let ktxOff = false

export function castKtx2On(renderer: THREE.WebGLRenderer): void {
  ktxOff = typeof location !== 'undefined' && new URLSearchParams(location.search).get('ktx') === '0'
  if (ktx || ktxOff) return
  ktx = new KTX2Loader().setTranscoderPath(urlFor('basis/'))
  ktx.detectSupport(renderer)
  setCharacterKtx2(ktx)
}

export function castKtx2Off(): void {
  setCharacterKtx2(null)
  ktx?.dispose()
  ktx = null
}

/** Load a cast member (or any Blighthold model by id) at the best set this tier and browser can show. */
export async function loadCast(id: string, tier: TierName, opts: { lod?: boolean } = {}): Promise<Character & { set: string }> {
  const files = castFiles(id, tier, !!ktx && !ktxOff)
  let err: unknown = null
  for (const f of files) {
    try {
      const c = await loadCharacter(urlFor(`models/${f}`), opts)
      return Object.assign(c, { set: f })
    } catch (e) {
      err = e
      console.warn(`[blight] ${f} failed, trying the next set`, e)
    }
  }
  throw err
}

/**
 * Blighthold Step 53 (merge with Realism stage 13): halve a character's big plain textures in place (before its first
 * draw). The Watch are five more people on screen; at the base set's 1k plain textures (5.6 MB each on the card) they
 * took phone Medium past 350 MB. Compressed textures and small ones are left alone. Returns the bytes saved (estimate).
 */
export function shrinkTextures(root: THREE.Object3D, max: number): number {
  let saved = 0
  const done = new Set<unknown>()
  root.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    for (const mt of Array.isArray(m.material) ? m.material : [m.material]) for (const v of Object.values(mt)) {
      const t = v as THREE.Texture | null
      if (!t || !(t as THREE.Texture).isTexture || (t as THREE.CompressedTexture).isCompressedTexture || done.has(t.source)) continue
      done.add(t.source)
      const img = t.image as (CanvasImageSource & { width: number; height: number }) | undefined
      if (!img?.width || Math.max(img.width, img.height) <= max || typeof document === 'undefined') continue
      const k = max / Math.max(img.width, img.height)
      const cv = document.createElement('canvas')
      cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k)
      cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height)
      saved += (img.width * img.height - cv.width * cv.height) * 4 * 4 / 3
      ;(img as { close?: () => void }).close?.() // an ImageBitmap's memory goes now
      t.image = cv
      t.needsUpdate = true
    }
  })
  return saved
}
