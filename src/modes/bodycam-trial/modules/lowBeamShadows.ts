import type { Object3D, SkinnedMesh } from 'three'
import type { BodycamAPI } from '../registry.ts'

/** Low already renders a 256px shadow map for the chest light. Let the
 * visible, simplified bodies block that same light on the walls and in
 * the haze. The shared character loader normally disables their shadows. */
export function registerBodycamModule({ settings, scene, renderer, register }: BodycamAPI) {
  if (settings.quality !== 'low') return

  const changed: Object3D[] = []

  function cast(node: Object3D) {
    // Only the loader's low meshes. Leave the full-detail fallback, hidden
    // accessories and any meshes already casting their own shadows alone.
    if (node.castShadow || !(node as SkinnedMesh).isSkinnedMesh || !node.name.endsWith('_lod')) return
    node.castShadow = true
    changed.push(node)
  }

  function restore() {
    for (const node of changed) node.castShadow = false
    changed.length = 0
  }

  register({
    // Keep the soft floor contacts (30) under the boots even where the
    // narrow beam misses them. Only lend the meshes to the current draw.
    order: 45,
    onBeforeRender({ lights, zombies }) {
      restore()
      if (!renderer.shadowMap.enabled || !lights.some(light =>
        light.name === 'Body flashlight' && light.castShadow && light.visible && light.intensity > 0)) return

      // A ragdoll still interrupts the light. Hidden spawns do not.
      for (const { root } of zombies) root.traverseVisible(cast)
      scene.children.find(node => node.name === 'Flashlight partner')?.traverseVisible(cast)
    },
    onAfterRender: restore,
    dispose: restore,
  })
}
