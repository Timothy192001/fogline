import type { BodycamAPI } from '../registry.ts'

function ease(value: number) {
  const t = Math.max(0, Math.min(1, value))
  return t * t * (3 - 2 * t)
}

// Critically damped response to a change of stance. The shoulders take
// about a third of a second to settle, even on a sudden stop at a wall.
const frequency = 14
function spring() {
  let position = 0, speed = 0
  return (target: number, dt: number, decay: number) => {
    const delta = position - target
    const slope = speed + frequency * delta
    position = target + (delta + slope * dt) * decay
    speed = (speed - frequency * slope * dt) * decay
    if (!target && Math.abs(position) < 1e-5 && Math.abs(speed) < 1e-4) position = speed = 0
    return position
  }
}

export function registerBodycamModule({ camera, register, reducedMotion }: BodycamAPI) {
  if (reducedMotion) return
  const sink = spring(), leanX = spring(), leanZ = spring()
  register({
    order: -95, // on the fresh chest pose, before breath, reload and knockdowns
    onUpdate(dt, { player }) {
      const { velocity, yaw, speed } = player
      // Use travel after collision resolution. A forward diagonal can be
      // a run, but a sideways dash or backpedal leaves the chest upright.
      const forward = -velocity.x * Math.sin(yaw) - velocity.z * Math.cos(yaw)
      const run = player.down ? 0 : ease((speed - 2) / 1.6) * ease((forward - 1) / 1.5)
      const decay = Math.exp(-frequency * dt)
      const stance = sink(run, dt, decay)
      // Keep the lean in world space so a flick cannot swing the lens
      // around the wearer faster than their weight can change direction.
      const reach = 0.06 * run / Math.max(1, speed)
      const x = leanX(reach * velocity.x, dt, decay)
      const z = leanZ(reach * velocity.z, dt, decay)
      if (!stance && !x && !z) return
      camera.position.x += x
      camera.position.z += z
      camera.position.y -= 0.07 * stance
      camera.rotation.x = Math.max(-1.54, camera.rotation.x - 0.035 * stance)
      camera.updateMatrixWorld()
    },
  })
}
