import type { Mesh, Object3D } from 'three'
import type { BodycamAPI } from '../registry.ts'

const PUDDLE_ORDER = 95
const BRACKET = 1e-3

/** Puddles filters air at the scene root. The partner's discs ride under
 * the spotlight, which must stay in the mirror's light list. */
export function registerBodycamModule(api: BodycamAPI,
  coarsePointer = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) {
  if (!coarsePointer) return

  const { scene, register } = api
  let floor: Mesh | undefined
  let hidden: Object3D | undefined
  let disposed = false

  function mirrorBound() {
    // The hall streams in. Puddles binds the texture in update and clears
    // it on failure/disposal. mirrorLevel only indicates a *previous* draw.
    if (floor?.parent?.parent !== scene) {
      const hall = scene.children.find(child => child.name === 'Asylum corridor')
      floor = hall?.children.find(child => child.name === 'Asylum floor') as Mesh | undefined
    }
    const material = floor?.material
    return !Array.isArray(material) && !!material?.userData.mirror?.mirror?.value
  }

  function restore() {
    // Only a visible mesh is borrowed. Return that exact object even if
    // the partner was detached or replaced during the draw.
    if (!hidden) return
    hidden.visible = true
    hidden = undefined
  }

  function dispose() {
    disposed = true
    restore()
    floor = undefined
  }

  register({
    order: PUDDLE_ORDER - BRACKET,
    onBeforeRender({ lights }) {
      if (disposed || !mirrorBound()) return
      // The partner can join after init. Check the short live light list
      // and direct children only, never the character or scene subtrees.
      for (const light of lights) {
        if (light.name !== 'Partner flashlight' || !('isSpotLight' in light && light.isSpotLight)) continue
        for (const child of light.children) {
          if (child.name !== 'Partner flashlight haze' || !child.visible) continue
          if (!('isInstancedMesh' in child && child.isInstancedMesh)) continue
          hidden = child
          child.visible = false
          return
        }
      }
    },
    dispose,
  })
  // The registry isolates hook failures and continues in order. Both hooks
  // run before any onRender, including postfx and the host's fallback.
  register({ order: PUDDLE_ORDER + BRACKET, onBeforeRender: restore, dispose })
}
