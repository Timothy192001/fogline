import type { BodycamAPI } from '../registry.ts'
import { VIEWMODEL_GRIP, VIEWMODEL_ROOT } from '../modules/singlePistol.ts'
import { createReflections, pistolAnchors } from '../../../shared/arsenal/index.ts'

/** Borrow the existing rig. The point-shoot module drives its pivots and
 * reload, and the visibility gate still chooses the rig for every draw. */
export function bindPistol({ camera, state, reducedMotion }: BodycamAPI) {
  const rig = camera.getObjectByName(VIEWMODEL_ROOT)
  const pistol = rig?.getObjectByName(VIEWMODEL_GRIP)?.getObjectByName('Pistol')
  const slide = pistol?.getObjectByName('Slide')
  const seated = pistol?.getObjectByName('Seated magazine')
  if (!rig || !pistol || !slide || !seated) return

  const light = createReflections({ camera, lights: state.lights, reducedMotion, strength: 0.48 })
  light.attach(pistol)
  // Other gun modules can provide finer anchors. Respect their ownership.
  const data = rig.userData
  const anchors = 'foglineGun' in data ? undefined : pistolAnchors(pistol, slide, seated)
  if (anchors) {
    // Object3D.clone serializes userData. Keep live node references out of JSON.
    Object.defineProperty(data, 'foglineGun', { value: anchors, configurable: true, writable: true })
  }
  return {
    update: light.update,
    dispose() {
      light.dispose()
      if (anchors && data.foglineGun === anchors) delete data.foglineGun
      anchors?.dispose()
    },
  }
}
