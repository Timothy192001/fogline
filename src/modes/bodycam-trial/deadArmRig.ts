import * as THREE from 'three'
import type { Body } from '../../engine/body.ts'
import { handsOf } from '../../engine/hands.ts'
import { DEAD_ARM, dropArm, swingArm, type DeadArm } from './deadArm.ts'

const UP = new THREE.Vector3(0, 1, 0)
const ahead = new THREE.Vector3(), right = new THREE.Vector3(), v = new THREE.Vector3()

/** Hangs one arm of a living zombie from its shoulder. */
export class DeadArmRig {
  private arm: DeadArm | null = null
  private side: 'l' | 'r' = 'r'
  private slump = 0

  constructor(private readonly body: Body) {}

  private at(name: string): [number, number, number] {
    return this.body.bone(name)!.getWorldPosition(v).toArray()
  }

  /** `arm` is 1 for its right. Starts from the pose the bullet found it in. */
  drop(arm: 1 | -1, way: THREE.Vector3) {
    const s = this.side = arm > 0 ? 'r' : 'l'
    this.arm = dropArm(this.at(`upperarm_${s}`), this.at(`lowerarm_${s}`), this.at(`hand_${s}`), way.toArray())
    this.slump = 0
    handsOf(this.body).override = { [s]: 'limp' }
  }

  reset() {
    this.arm = null
    handsOf(this.body).override = {}
  }

  /** Call last. Whatever the clips and the other poses did with this arm is overruled. */
  pose(heading: number, dt: number) {
    const { arm, body, side } = this
    if (!arm) return
    ahead.set(Math.sin(heading), 0, Math.cos(heading))
    right.crossVectors(ahead, UP)
    this.slump += (DEAD_ARM.slump - this.slump) * (1 - Math.exp(-9 * dt))
    body.twist(`clavicle_${side}`, ahead, side === 'r' ? this.slump : -this.slump)
    swingArm(arm, {
      shoulder: this.at(`upperarm_${side}`), right: right.toArray(), hips: this.at('pelvis'), chest: this.at('spine_03'),
    }, dt)
    const { shoulder, elbow, wrist } = arm
    body.aim(`upperarm_${side}`, `lowerarm_${side}`, v.set(elbow[0] - shoulder[0], elbow[1] - shoulder[1], elbow[2] - shoulder[2]))
    v.set(wrist[0] - elbow[0], wrist[1] - elbow[1], wrist[2] - elbow[2]).normalize()
    body.aim(`lowerarm_${side}`, `hand_${side}`, v)
    body.aim(`hand_${side}`, `middle_01_${side}`, v.addScaledVector(UP, -0.5)) // the wrist is slack too
  }
}
