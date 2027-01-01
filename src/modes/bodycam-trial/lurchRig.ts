import * as THREE from 'three'
import type { Body } from '../../engine/body.ts'
import { generator } from './asylum.ts'
import { lurch, lurchPose, makeLurch } from './lurch.ts'
import type { Zombie } from './zombieBrain.ts'

const UP = new THREE.Vector3(0, 1, 0)
const v = new THREE.Vector3(), ahead = new THREE.Vector3(), right = new THREE.Vector3(), over = new THREE.Vector3()

function sole(body: Body) {
  let low = Infinity
  for (const name of ['foot_l', 'foot_r', 'ball_l', 'ball_r']) {
    const y = body.bone(name)?.getWorldPosition(v).y
    if (y !== undefined) low = Math.min(low, y)
  }
  return low
}

/** Makes one zombie's charge lurch from side to side. */
export class LurchRig {
  private state

  /** `pace` is this zombie's own, and tells it apart from the others. */
  constructor(pace: number) {
    this.state = makeLurch(generator(Math.floor(pace * 1e6)))
  }

  /** Stood up again as somebody new. */
  reset() {
    this.state = makeLurch(this.state.random)
  }

  /** Call once the clip has posed the body and `model` has been stood on the
   * floor for this frame. Body undoes the bones before the next. */
  update(body: Body, model: THREE.Object3D, mind: Zombie, distance: number, dt: number) {
    lurch(this.state, mind, distance, dt)
    const { knee, trunk, head } = lurchPose(this.state), { side } = this.state
    if (knee + trunk + head < 0.002) return
    ahead.set(Math.sin(mind.heading), 0, Math.cos(mind.heading))
    right.crossVectors(ahead, UP)
    over.copy(right).negate() // positive turns pitch forward

    // Bent legs lower the hips. The nearer foot stays at the height it was.
    const before = sole(body)
    const [near, far] = side > 0 ? ['r', 'l'] : ['l', 'r']
    body.twist(`thigh_${near}`, over, -0.4 * knee)
    body.twist(`calf_${near}`, over, 0.78 * knee)
    body.twist(`thigh_${far}`, over, -0.2 * knee)
    body.twist(`calf_${far}`, over, 0.4 * knee)
    const rise = before - sole(body)
    if (Number.isFinite(rise)) {
      model.position.y += rise
      model.updateMatrixWorld(true)
    }

    body.twist('spine_01', over, 0.3 * trunk)
    body.twist('spine_01', ahead, 0.26 * side * trunk)
    body.twist('spine_02', ahead, 0.2 * side * trunk)
    body.twist('spine_02', UP, -0.25 * side * trunk) // that shoulder goes through first
    // The head is left behind, then snaps back onto the player.
    body.twist('neck_01', ahead, -0.5 * side * head)
    body.twist('neck_01', over, -0.25 * head)
  }
}
