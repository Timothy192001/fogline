import * as THREE from 'three'
import { compileForFilm, holdSlot } from '../shaderWarmup.ts'
import type { BodycamAPI } from '../registry.ts'

/** Builds the shaders while the loading screen is still up, not when the partner
 * walks in or the trigger is first pulled. */
export function registerBodycamModule({ scene, camera, renderer, settings, state, register }: BodycamAPI): void {
  // An unlit twin of the partner's lamp in modules/partner.ts. It has to cast a
  // shadow whenever that one does, but never needs to draw it. If the partner
  // fails to load it stays: taking it out would rebuild everything again.
  const lamp = new THREE.SpotLight(0xffffff, 0)
  lamp.name = 'Partner flashlight slot'
  lamp.castShadow = settings.quality === 'high' || settings.quality === 'medium'
  lamp.shadow.autoUpdate = false
  const slot = holdSlot(() => {
    lamp.removeFromParent()
    lamp.dispose()
  })

  let warm = false

  register({
    order: 1000, // once every other module has put its lights and props in
    onInit() { scene.add(lamp) },
    onUpdate() { slot.update(state.lights) },
    // The first draw comes before the loading screen lifts, and only just after
    // the host has switched off the scaffold's own beam.
    onBeforeRender() {
      if (warm) return
      warm = true
      // Reaches hidden objects too, such as the pistol's smoke.
      compileForFilm(renderer, new THREE.WebGLRenderTarget(1, 1), () => renderer.compile(scene, camera))
    },
    dispose: slot.release,
  })
}
