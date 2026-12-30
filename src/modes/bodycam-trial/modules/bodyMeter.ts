import type * as THREE from 'three'
import { meterBody } from '../bodyMeter.ts'
import type { BodycamAPI } from '../registry.ts'

/** Keeps a charging zombie lit all the way in. Compare with &skip=bodyMeter. */
export function registerBodycamModule({ register }: BodycamAPI): void {
  const met = new WeakSet<THREE.Object3D>()

  function expose(material: THREE.Material) {
    const before = material.onBeforeCompile, key = material.customProgramCacheKey()
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer)
      shader.fragmentShader = meterBody(shader.fragmentShader)
    }
    material.customProgramCacheKey = () => `${key}|bodycam-body`
    material.needsUpdate = true
  }

  register({
    order: 14, // once they are dressed (deadSkin, wounds), before one is first drawn
    onUpdate(_, { zombies }) {
      for (const { root } of zombies) {
        if (met.has(root)) continue
        met.add(root)
        root.traverse(o => {
          const material = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
          if (material?.isMeshStandardMaterial) expose(material)
        })
      }
    },
  })
}
