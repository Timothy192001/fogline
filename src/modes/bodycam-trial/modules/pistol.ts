import * as THREE from 'three'
import { makePistol } from '../pistolModel.ts'
import { pistolAction, pistolPose, type Magazine } from '../pistolMotion.ts'
import { easeTuck, inAisle, REACH, tuckPistol, tuckTarget } from '../pistolClearance.ts'

// Structural subset of the optional trial registry, so the module can land
// independently. No input listeners or second weapon state machine.
interface PistolHost {
  scene: THREE.Scene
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

// Probe along the relaxed muzzle line, independent of recoil or the tucked
// pose itself. Only corridor geometry counts, never actors or the viewmodel.
function clearance({ scene, camera }: PistolHost) {
  const probe = new THREE.Raycaster()
  probe.far = REACH
  const hits: THREE.Intersection[] = []
  const tip = new THREE.Vector3()
  let wait = 0, target = 0, amount = 0
  return (dt: number) => {
    wait -= dt
    if (wait <= 0) {
      wait = 1 / 20
      const hall = scene.children.find(o => o.name === 'Asylum corridor' && o.visible)
        ?? scene.children.find(o => o.name === 'Trial corridor' && o.visible)
      target = 0
      if (hall) {
        probe.ray.origin.copy(camera.position)
        probe.ray.direction.set(0.13, -0.29, -1).normalize().applyQuaternion(camera.quaternion)
        if (!inAisle(camera.position) || !inAisle(probe.ray.at(REACH, tip))) {
          hits.length = 0
          probe.intersectObjects(hall.children, false, hits)
          if (hits.length) target = tuckTarget(hits[0].distance)
        }
      }
    }
    amount = easeTuck(amount, target, dt)
    return amount
  }
}

export function registerBodycamModule(api: PistolHost) {
  const model = makePistol()
  const tuck = clearance(api)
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
      const held = pistolPose(action, player, api.camera.fov, api.camera.aspect, api.reducedMotion)
      model.pose(tuckPistol(held, tuck(dt), action.lift, api.reducedMotion), action)
    },
    dispose: model.dispose,
  })
}
