import * as THREE from 'three'
import { FLOOR_WEAR, wearMap } from './floorWear.ts'

/** Give the floor its map of lifted and broken tiles. Returns its disposal. */
export function wearFloor(material: THREE.Material): () => void {
  // Read by texel, one a tile, so never filtered.
  const map = new THREE.DataTexture(wearMap(), FLOOR_WEAR.columns, FLOOR_WEAR.rows)
  map.needsUpdate = true
  const compile = material.onBeforeCompile
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer)
    shader.uniforms.floorWear = { value: map }
  }
  return () => map.dispose()
}
