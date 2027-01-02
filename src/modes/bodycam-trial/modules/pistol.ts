import * as THREE from 'three'
import { advanceCamera, startCamera, type CameraInput } from '../cameraMotion.ts'
import { aimLead, leadPistol } from '../pistolLead.ts'
import { makePistol } from '../pistolModel.ts'
import { pistolAction, pistolPose, type Magazine } from '../pistolMotion.ts'

// Structural subset of the optional trial registry, so the module can land
// independently. No input listeners or second weapon state machine.
interface PistolHost {
  field?: import('../daybreak.ts').Daybreak
  camera: THREE.PerspectiveCamera
  reducedMotion: boolean
  state: { player: CameraInput }
  register(hooks: {
    order: number
    onInit(): void
    onShot(): void
    onUpdate(dt: number, state: { weapon: Magazine; player: CameraInput }): void
    dispose(): void
  }): void
}

export function registerBodycamModule(api: PistolHost) {
  const model = makePistol()
  let age = Infinity
  let fired = false
  // Follows the same input as the chest camera, but never sees its recoil.
  let motion = startCamera(api.state.player)
  api.register({
    order: 20,
    onInit() { api.camera.add(model.root) },
    onShot() { fired = true },
    onUpdate(dt, { player, weapon }) {
      // Preserve the first kick even if the shot lands just before a slow frame.
      age = fired ? 0 : age + dt
      fired = false
      const action = pistolAction(weapon, age)
      motion = advanceCamera(motion, player, dt, !api.field)
      const held = pistolPose(action, player, api.camera.fov, api.camera.aspect, api.reducedMotion)
      model.pose(leadPistol(held, aimLead(motion, api.reducedMotion), action.lift, age), action)
    },
    dispose: model.dispose,
  })
}
