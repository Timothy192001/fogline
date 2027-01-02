import * as THREE from 'three'
import { closeFlash, type Limb, type Vec } from '../closeFlash.ts'
import { FLASHLIGHT } from '../lighting.ts'
import type { BodycamAPI } from '../registry.ts'

/** The parts that can swallow the flash. Hands and forearms are too thin to,
 * and one across the lens should not dim the hall. */
const TRUNK = [['neck_01', 'Head', 0.13], ['pelvis', 'spine_03', 0.165]] as const

export function registerBodycamModule({ scene, register }: BodycamAPI): void {
  const from = new THREE.Vector3(), to = new THREE.Vector3(), way = new THREE.Vector3()
  let fired = false, level = 1

  register({
    order: 41, // straight after the lighting module places the flash
    onShot() { fired = true },
    onBeforeRender({ camera, lights, zombies }) {
      const flash = lights.find(light => light.name === 'Muzzle flash')
      if (!flash || flash.parent !== scene) return
      if (fired) {
        fired = false
        const body: Limb[] = []
        // The dead count too: a killing shot is drawn before the body drops.
        for (const { root } of zombies) {
          if (!root.visible || root.position.distanceTo(camera.position) > 3) continue
          for (const [a, b, radius] of TRUNK) {
            const start = root.getObjectByName(a), end = root.getObjectByName(b)
            if (!start || !end) continue
            start.getWorldPosition(from)
            end.getWorldPosition(to)
            // The head runs on past its bone.
            if (b === 'Head') to.addScaledVector(way.subVectors(to, from).normalize(), 0.09)
            body.push({ a: from.toArray() as Vec, b: to.toArray() as Vec, radius })
          }
        }
        camera.getWorldDirection(way)
        from.setFromMatrixPosition(camera.matrixWorld)
        const reach = to.subVectors(flash.position, from).dot(way)
        const near = closeFlash(flash.position.toArray() as Vec, way.toArray() as Vec, reach, body, FLASHLIGHT.muzzleDecay)
        flash.position.addScaledVector(way, -near.back)
        level = near.level
      }
      // The lighting module sets the brightness afresh every frame.
      flash.intensity *= level
    },
  })
}
