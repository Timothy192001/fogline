// Loading the Blighthold cast by tier (Step 29). Each cast member has a base model (<id>.json -> <id>.glb, 1k
// textures, Low / Medium) and a High / Ultra set (<id>.high.json -> <id>_2k.glb, 2048 skin, KTX2 textures); the
// player also has an Ultra hero set (<id>.ultra.json -> <id>_4k.glb: face and hands as their own 4096 materials).
// KTX2 needs a KTX2Loader on the shared character loader: castKtx2On() at start, castKtx2Off() when the app goes.
// If a tier's set fails to load (no KTX2, missing file, ?ktx=0), the base model is used.
import type * as THREE from 'three'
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
