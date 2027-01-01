import * as THREE from 'three'
import type { Body } from '../../engine/body.ts'
import { POUNCE, kneel, pounceWeight } from './pounce.ts'

const v = new THREE.Vector3(), w = new THREE.Vector3(), side = new THREE.Vector3()

/** Puts one zombie on its knees over a fallen wearer. Call it once the clip
 * has posed the body and before the arms reach. Body undoes the bends before
 * the next frame, and the model's height is set afresh with every pose. */
export class Pounce {
  private weight = 0

  /** Back on its feet at once, for a body that is being reused. */
  reset(body: Body) {
    this.weight = 0
    body.c.model.position.z = 0
  }

  pose(body: Body, on: boolean, heading: number, floor: number, dt: number) {
    const k = this.weight = pounceWeight(this.weight, on, dt)
    const { model } = body.c
    model.position.z = -POUNCE.back * k
    const hips = body.bone('pelvis')
    if (!k || !hips) return
    model.position.y -= k * Math.max(0, hips.getWorldPosition(v).y - floor - POUNCE.hips)
    model.updateMatrixWorld(true)

    const sin = Math.sin(heading), cos = Math.cos(heading)
    side.set(cos, 0, -sin) // positive turns pitch forward
    body.twist('pelvis', side, 0.3 * POUNCE.fold * k)
    body.twist('spine_01', side, 0.4 * POUNCE.fold * k)
    body.twist('spine_02', side, 0.3 * POUNCE.fold * k)
    body.twist('neck_01', side, (POUNCE.face - POUNCE.fold) * k)

    for (const s of ['l', 'r']) {
      const thigh = body.bone(`thigh_${s}`), calf = body.bone(`calf_${s}`)
      if (!thigh || !calf) continue
      const length = thigh.getWorldPosition(v).distanceTo(calf.getWorldPosition(w))
      const { forward, down } = kneel(v.y - floor, length)
      body.aim(`thigh_${s}`, `calf_${s}`, w.set(sin * forward, -down, cos * forward), k)
      body.aim(`calf_${s}`, `foot_${s}`, w.set(-sin, 0.04, -cos), k)
    }
  }
}
