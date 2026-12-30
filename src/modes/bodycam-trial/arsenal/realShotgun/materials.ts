import * as THREE from 'three'
import { createKit, createLook } from '../../weaponModel.ts'

// Fine longitudinal scratches in the bluing. The spare metal palette uses
// the same lighting uniforms as the gloves, including the brief shot bounce.
export function createFinishes() {
  const kit = createKit(createLook())
  const steel = kit.steel
  steel.color.set(0xffffff)
  steel.vertexColors = true
  steel.metalness = 0.47
  steel.roughness = 0.39
  // Keep the moulded furniture matte. Reuse the kit's fine grip stipple,
  // leaving the longitudinal wear map on the metal assemblies only.
  kit.polymer.color.set(0xffffff)
  kit.polymer.vertexColors = true
  kit.polymer.roughness = 0.79
  kit.polymer.bumpScale = 0.13
  kit.polymer.bumpMap?.repeat.set(4, 4)
  const size = 256
  const bytes = new Uint8Array(size * size * 4)
  let seed = 72
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  for (let y = 0; y < size; y++) {
    const streak = 0.68 + 0.15 * rand()
    let scratch = 0
    for (let x = 0; x < size; x++) {
      if (rand() < 0.004) scratch = 0.3
      const value = Math.min(255, 255 * (streak + 0.16 * rand() + scratch))
      scratch *= 0.95
      const i = (y * size + x) * 4
      bytes[i] = bytes[i + 1] = bytes[i + 2] = value
      bytes[i + 3] = 255
    }
  }
  const map = new THREE.DataTexture(bytes, size, size)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = map.needsUpdate = true
  steel.roughnessMap = steel.map = map
  kit.textures.push(map)
  return kit
}
