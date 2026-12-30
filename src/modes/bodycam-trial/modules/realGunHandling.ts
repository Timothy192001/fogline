import * as THREE from 'three'
import type { BodycamAPI } from '../registry.ts'
import { hallSolids } from '../hallSolids.ts'
import { Exchange, Handling } from '../arsenal/realGunHandling/motion.ts'
import { makeHandlingRig } from '../arsenal/realGunHandling/rig.ts'

/** Use the collision layout, including the gaps through open doors. This
 * probe only drives the preferred rig. The fallback owns its own clearance. */
function clearance(camera: THREE.PerspectiveCamera) {
  const boxes = hallSolids().map(s => new THREE.Box3(
    new THREE.Vector3(s.x0, s.y0, s.z0), new THREE.Vector3(s.x1, s.y1, s.z1),
  ))
  const ray = new THREE.Ray(), hit = new THREE.Vector3()
  return () => {
    ray.origin.copy(camera.position)
    ray.direction.set(0.1, -0.26, -1).normalize().applyQuaternion(camera.quaternion)
    let nearest = Infinity
    for (const box of boxes) {
      if (ray.intersectBox(box, hit)) nearest = Math.min(nearest, hit.distanceTo(ray.origin))
    }
    return nearest
  }
}

export function registerBodycamModule(api: BodycamAPI) {
  const { camera, scene } = api
  const distance = clearance(camera)
  const handling = new Handling({ reducedMotion: api.reducedMotion })
  const exchange = new Exchange()
  let rig: ReturnType<typeof makeHandlingRig>
  let released = false
  api.register({
    // singlePistol decides visibility at 900. Keep the correction local to
    // this draw and let weapon, reloadBody and the light own their updates.
    order: 910,
    onInit() {
      const root = camera.getObjectByName('Bodycam viewmodel')
      if (root) rig = makeHandlingRig(scene, camera, root)
    },
    onReload({ weapon }) { exchange.begin(weapon) },
    onUpdate(dt, state) {
      if (!rig) return
      rig.restore()
      rig.update(dt)
      released = exchange.sample(state.weapon)
      handling.update(dt, state.player.speed, state.player.yaw, exchange.lift, distance(), 'turnLead' in state)
    },
    onBeforeRender({ player }) {
      rig?.draw(handling, exchange, released, player)
      released = false
    },
    onAfterRender() { rig?.restore() },
    dispose() { rig?.dispose(); rig = undefined },
  })
}
