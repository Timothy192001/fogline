import * as THREE from 'three'
import type { Body } from '../../engine/body.ts'
import { twoBone } from '../../engine/gait.ts'
import { CatchStep, type Spot, type Struck } from './catchStep.ts'

/** Ankle height of a flat shoe on the trial's zombies. */
const SOLE = 0.107

const v = new THREE.Vector3(), w = new THREE.Vector3(), knee = new THREE.Vector3()
const flat = new THREE.Quaternion(), parent = new THREE.Quaternion()

/** Plants one zombie's feet while it reels from a shot. */
export class CatchStepRig {
  private readonly step = new CatchStep()
  private readonly shoes: [Spot, Spot] = [{ x: 0, y: SOLE, z: 0 }, { x: 0, y: SOLE, z: 0 }]

  /** Call once the clip has posed the legs for this frame, and the model has
   * been set down on `floor`. */
  update(body: Body, mind: Struck, floor: number, dt: number) {
    const { step, shoes } = this
    step.update(mind, shoes, dt)
    const { weight } = step
    if (weight > 0) {
      const { model } = body.c
      model.position.y -= step.sink // set afresh every frame
      model.updateMatrixWorld(true)
      knee.set(Math.sin(mind.heading), 0.1, Math.cos(mind.heading))
    }
    for (const i of [0, 1] as const) {
      const s = i ? 'r' : 'l', ankle = body.bone(`foot_${s}`)
      if (!ankle) continue
      if (weight > 0) {
        const spot = step.foot(i, SOLE)
        ankle.getWorldQuaternion(flat)
        ankle.getWorldPosition(v)
        // The clip's foot sank with the hips. Hand back the one it would have had.
        v.y += step.sink
        v.lerp(w.set(spot.x, floor + spot.y, spot.z), weight)
        twoBone(body, `thigh_${s}`, `calf_${s}`, `foot_${s}`, v, knee)
        // The shin tips over the shoe. The shoe stays as it was.
        ankle.parent!.getWorldQuaternion(parent).invert()
        body.setLocal(ankle, parent.multiply(flat))
        ankle.updateMatrixWorld(true)
      }
      ankle.getWorldPosition(v)
      Object.assign(shoes[i], { x: v.x, y: v.y - floor, z: v.z })
    }
  }
}
