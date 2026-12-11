// Loading Blighthold textures: colour maps as sRGB, data maps (normal, roughness, AO, height, ORM, masks) as
// linear, decided by the file name (assets.ts colorSpaceFor). Every texture is tracked for freeing on leave.
import * as THREE from 'three'
import { colorSpaceFor, urlFor } from './assets.ts'
import type { Tracker } from './memory.ts'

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
