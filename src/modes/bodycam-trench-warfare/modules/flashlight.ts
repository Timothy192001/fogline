// Keep the Trial light rig for the unlit fallback. Outside, only its muzzle
// pulse is needed, without the indoor spotlight, shafts and shadow passes.
import * as THREE from 'three'
import { registerBodycamModule as bodyLamp } from '../../bodycam-trial/modules/lighting.ts'
import { MuzzlePulse } from '../../bodycam-trial/lighting.ts'
import type { TrenchAPI } from '../registry.ts'

export function registerTrenchModule(api: TrenchAPI) {
  if (new URLSearchParams(location.search).get('skip')?.split(',').includes('trench')) return bodyLamp(api)
  const pulse = new MuzzlePulse()
  const flash = new THREE.PointLight(0xffc685, 0, 6)
  api.register({
    order: 40, replaces: 'flashlight',
    onInit() { api.scene.add(flash) },
    onShot() { pulse.fire() },
    onUpdate(dt) {
      flash.position.set(0.12, -0.24, -0.74).applyMatrix4(api.camera.matrixWorld)
      flash.intensity = pulse.advance(dt)
    },
    dispose() { api.scene.remove(flash); flash.dispose() },
  })
}
