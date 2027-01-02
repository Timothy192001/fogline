import { Euler, Quaternion } from 'three'
import { pointShot, settleHands, steadyHands } from '../pointShooting.ts'
import type { BodycamAPI } from '../registry.ts'

/** Outside every other module's order. */
const EDGE = 1e6

/** Everything that follows a bullet (zombies, wounds, blood, wall marks, foley)
 * takes its line from the camera while a shot is handed round. So tip the camera
 * off line before the first of them and put it back after the last. They all
 * agree on where the shot went, and no frame is drawn in between. */
export function registerBodycamModule({ camera, state, register }: BodycamAPI): void {
  const hands = steadyHands(state.player.yaw)
  const level = new Quaternion(), off = new Quaternion(), tilt = new Euler()
  const struck = () => { hands.blow = 1 }
  let tipped = false

  register({
    order: -EDGE,
    onInit() { window.addEventListener('bodycam:struck', struck) },
    onUpdate(dt, { player }) { settleHands(hands, player.yaw, dt) },
    onShot({ player }) {
      const { right, up } = pointShot(hands, player.speed, Math.random)
      level.copy(camera.quaternion)
      camera.quaternion.multiply(off.setFromEuler(tilt.set(up, -right, 0)))
      camera.updateMatrixWorld()
      tipped = true
    },
    dispose() { window.removeEventListener('bodycam:struck', struck) },
  })
  register({
    order: EDGE,
    onShot() {
      if (!tipped) return
      tipped = false
      camera.quaternion.copy(level)
      camera.updateMatrixWorld()
    },
  })
}
