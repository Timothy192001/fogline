import * as THREE from 'three'
import type { Body } from '../../engine/body.ts'
import type { Arm, Way } from './charge.ts'
import { makeSlip, slip, slipPose } from './slip.ts'
import type { Walker } from './stumble.ts'

/** Sent when a foot goes, with where it was. Foley and the puddles listen. */
export type SlipEvent = CustomEvent<{ x: number; z: number }>

/** The sole is this far under the ball of a planted foot. */
const SOLE = 0.03
const UP = new THREE.Vector3(0, 1, 0)
const v = new THREE.Vector3(), way = new THREE.Vector3(), ahead = new THREE.Vector3(), right = new THREE.Vector3()

/** Takes one zombie's feet out from under it on a wet floor. */
export class SlipRig {
  private readonly mind = makeSlip()

  constructor(private readonly water: (x: number, z: number) => number) {}

  /** Call last, over the finished pose. Body undoes the bends and the caller
   * sets the model's height again before the next one. */
  update(body: Body, walker: Walker, running: boolean, busy: boolean, distance: number, floor: number, dt: number) {
    const { mind } = this
    let leg = mind.leg, water = 0
    if (running || mind.hold) {
      ahead.set(Math.sin(walker.heading), 0, Math.cos(walker.heading))
      const reach = (name: string) => body.bone(name)?.getWorldPosition(v).dot(ahead) ?? 0
      if (!mind.hold) leg = reach('foot_l') > reach('foot_r') ? 1 : -1
      const foot = body.bone(leg > 0 ? 'foot_l' : 'foot_r')?.getWorldPosition(v)
      if (foot) water = this.water(foot.x, foot.z)
      if (slip(mind, walker, { running, busy, water, leg, distance }, dt) && foot) {
        window.dispatchEvent(new CustomEvent('bodycam:slip', { detail: { x: foot.x, z: foot.z } }) satisfies SlipEvent)
      }
    } else slip(mind, walker, { running, busy, water, leg, distance }, dt)
    if (!mind.hold) return

    const pose = slipPose(mind)
    right.crossVectors(ahead, UP)
    const sign = mind.leg > 0 ? -1 : 1 // of the sliding leg's side, along `right`
    const [out, under] = mind.leg > 0 ? ['l', 'r'] : ['r', 'l']
    const before = this.sole(body)
    body.twist('pelvis', UP, sign * pose.yaw)
    const limb = (names: [string, string, string], side: number, { upper, fore }: Arm, weight: number) => {
      const aim = ([o, up, forward]: Way) =>
        way.copy(right).multiplyScalar(side * o).addScaledVector(UP, up).addScaledVector(ahead, forward)
      body.aim(names[0], names[1], aim(upper), weight)
      body.aim(names[1], names[2], aim(fore), weight)
    }
    const thigh = (s: string): [string, string, string] => [`thigh_${s}`, `calf_${s}`, `foot_${s}`]
    const shoulder = (s: string): [string, string, string] => [`upperarm_${s}`, `lowerarm_${s}`, `hand_${s}`]
    limb(thigh(out), sign, pose.out, pose.legs)
    limb(thigh(under), -sign, pose.under, pose.legs)
    // Positive about `right` tips it back. It leans away from the sliding leg.
    for (const [bone, share] of [['spine_01', 0.55], ['spine_02', 0.45], ['neck_01', -0.7]] as const) {
      body.twist(bone, right, -share * pose.pitch)
      body.twist(bone, ahead, -share * sign * pose.roll)
    }
    limb(shoulder(out), sign, pose.near, pose.arms)
    limb(shoulder(under), -sign, pose.far, pose.arms)

    // Bent legs lower the hips. Keep the lower foot where the run had it, and
    // on the floor by the time the split is complete.
    const gap = Math.max(0, before - floor - SOLE)
    const model = body.c.model
    model.position.y += before - gap * pose.legs - this.sole(body)
    model.updateMatrixWorld(true)
  }

  private sole(body: Body) {
    let low = Infinity
    for (const name of ['foot_l', 'foot_r', 'ball_l', 'ball_r']) {
      const y = body.bone(name)?.getWorldPosition(v).y
      if (y !== undefined) low = Math.min(low, y)
    }
    return low
  }
}
