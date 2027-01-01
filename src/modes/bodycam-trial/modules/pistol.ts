import * as THREE from 'three'
import { advanceCamera, startCamera, type CameraInput } from '../cameraMotion.ts'
import { LEAD, aimLead, leadPistol, type Lead } from '../pistolLead.ts'
import { makePistol } from '../pistolModel.ts'
import { easeTuck, inAisle, REACH, tuckPistol, tuckTarget } from '../pistolClearance.ts'
import { pistolAction, pistolPose, type Magazine } from '../pistolMotion.ts'

// Structural subset of the optional trial registry, so the module can land
// independently. No input listeners or second weapon state machine.
interface PistolHost {
  scene: THREE.Scene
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

// Probe along the relaxed muzzle line, independent of recoil or the tucked
// pose itself. The arms swing it into a turn ahead of the chest (pistolLead.ts),
// so follow their share of the lead. Only corridor geometry counts, never
// actors or the viewmodel.
function clearance({ scene, camera }: PistolHost) {
  const probe = new THREE.Raycaster()
  probe.far = REACH
  const hits: THREE.Intersection[] = []
  const tip = new THREE.Vector3()
  const facing = new THREE.Quaternion()
  const pitchAxis = new THREE.Vector3(1, 0, 0), yawAxis = new THREE.Vector3(0, 1, 0)
  let wait = 0, target = 0, amount = 0
  return (dt: number, lead: Lead, lift: number) => {
    wait -= dt
    if (wait <= 0) {
      wait = 1 / 20
      const hall = scene.children.find(o => o.name === 'Asylum corridor' && o.visible)
        ?? scene.children.find(o => o.name === 'Trial corridor' && o.visible)
      target = 0
      if (hall) {
        const arms = LEAD.arms * (1 - LEAD.reload * lift)
        camera.getWorldPosition(probe.ray.origin)
        probe.ray.direction.set(0.13, -0.29, -1).normalize()
          .applyAxisAngle(pitchAxis, arms * lead.pitch)
          .applyAxisAngle(yawAxis, arms * lead.yaw)
          .applyQuaternion(camera.getWorldQuaternion(facing))
        if (!inAisle(probe.ray.origin) || !inAisle(probe.ray.at(REACH, tip))) {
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
      motion = advanceCamera(motion, player, dt)
      const lead = aimLead(motion, api.reducedMotion)
      const held = pistolPose(action, player, api.camera.fov, api.camera.aspect, api.reducedMotion)
      // Fold the elbows in the pistol's own frame first, then swing the
      // folded pose toward the aim, so a turn into a wall still tucks.
      const tucked = tuckPistol(held, tuck(dt, lead, action.lift), action.lift, api.reducedMotion)
      model.pose(leadPistol(tucked, lead, action.lift, age), action)
    },
    dispose: model.dispose,
  })
}
