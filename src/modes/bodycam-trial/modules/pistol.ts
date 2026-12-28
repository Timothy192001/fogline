import * as THREE from 'three'
import { makePistol } from '../pistolModel.ts'
import { pistolAction, pistolPose, type Magazine } from '../pistolMotion.ts'

// Structural subset of the optional trial registry, so the module can land
// independently. No input listeners or second weapon state machine.
interface PistolHost {
  camera: THREE.PerspectiveCamera
  reducedMotion: boolean
  register(hooks: {
    order: number
    onInit(): void
    onShot(): void
    onUpdate(dt: number, state: { weapon: Magazine; player: { speed: number; stride: number } }): void
    dispose(): void
  }): void
}

export function registerBodycamModule(api: PistolHost) {
  const model = makePistol()
  let age = Infinity
  let fired = false
  api.register({
    order: 20,
    onInit() { api.camera.add(model.root) },
    onShot() { fired = true },
    onUpdate(dt, { player, weapon }) {
      // Preserve the first kick even if the shot lands just before a slow frame.
      age = fired ? 0 : age + dt
      fired = false
      const action = pistolAction(weapon, age)
      model.pose(pistolPose(action, player, api.camera.fov, api.camera.aspect, api.reducedMotion), action)
    },
    dispose: model.dispose,
  })
}
