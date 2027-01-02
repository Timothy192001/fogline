import type * as THREE from 'three'
import { meterPartner } from '../partnerFlash.ts'
import type { BodycamAPI } from '../registry.ts'

/** Keeps the partner's face and uniform readable while the muzzle flash lights
 * the hall. Their materials are their own copies, so nobody else changes. */
export function registerBodycamModule({ scene, register }: Pick<BodycamAPI, 'scene' | 'register'>): void {
  let partner: THREE.Object3D | undefined

  register({
    // Straight after the partner (15), who loads late. Catch them on the frame
    // they join, before their first draw, so nothing compiles twice.
    order: 16,
    onUpdate() {
      if (partner?.parent === scene) return
      partner = scene.children.find(child => child.name === 'Flashlight partner')
      partner?.traverse(object => {
        const { isSkinnedMesh, material } = object as THREE.SkinnedMesh
        if (!isSkinnedMesh) return
        for (const m of Array.isArray(material) ? material : [material]) meter(m)
      })
    },
    dispose() { partner = undefined },
  })
}

function meter(material: THREE.Material) {
  // Keep whatever the loader already does to the cloth.
  const before = material.onBeforeCompile, key = material.customProgramCacheKey()
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    shader.fragmentShader = meterPartner(shader.fragmentShader)
  }
  material.customProgramCacheKey = () => key + '|bodycam-partner-flash'
  material.needsUpdate = true
}
