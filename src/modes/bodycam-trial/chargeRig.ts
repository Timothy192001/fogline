import * as THREE from 'three'
import type { Body } from '../../engine/body.ts'
import { HANDS, handsOf } from '../../engine/hands.ts'
import { chargeHands, chargePose, chargeWeight, type Way } from './charge.ts'
import type { Mode } from './zombieBrain.ts'

const UP = new THREE.Vector3(0, 1, 0)
const ahead = new THREE.Vector3(), right = new THREE.Vector3(), way = new THREE.Vector3()

/** Bends one zombie out of the clean sprint clip and into a charge. Call it
 * after the clip and any twitches. Body undoes it before the next frame. */
export class Charge {
  private weight = 0
  private time = 0
  private readonly seed: number
  private readonly lead: 1 | -1

  /** `pace` is this zombie's own, and tells it apart from the others. */
  constructor(pace: number) {
    this.seed = 100 * pace
    this.lead = Math.floor(this.seed) % 2 ? 1 : -1
  }

  pose(body: Body, mode: Mode, heading: number, distance: number, dt: number) {
    // Advance the finger springs once, including while the arms blend out.
    // Only twitch when both hands reach, regardless of which one leads.
    if (distance <= HANDS.range) {
      const hands = handsOf(body)
      const [left, right] = chargeHands(mode, distance, this.lead)
      hands.set(left, right)
      hands.restless = left === 'claw' && right === 'claw' ? HANDS.restless : 0
      hands.pose(dt)
    }
    this.weight = chargeWeight(this.weight, mode === 'sprint', dt)
    this.time += dt
    const k = this.weight
    if (!k) return
    const run = body.action('Sprint_Loop')
    const stride = run ? (run.time / run.getClip().duration) % 1 : 0
    const pose = chargePose(this.time, stride, distance, this.lead, this.seed)
    ahead.set(Math.sin(heading), 0, Math.cos(heading))
    right.crossVectors(ahead, UP)

    body.twist('spine_01', ahead, 0.5 * k * pose.roll)
    body.twist('spine_02', ahead, 0.5 * k * pose.roll)
    body.twist('spine_02', UP, -k * pose.yaw)
    // The head keeps out of the lurch and stays on the player.
    body.twist('neck_01', UP, k * pose.yaw)
    body.twist('neck_01', right, k * pose.chin)
    body.twist('neck_01', ahead, k * (pose.loll - pose.roll))
    for (const [s, sign] of [['r', 1], ['l', -1]] as const) {
      const arm = sign > 0 ? pose.right : pose.left
      const aim = ([out, up, forward]: Way) =>
        way.copy(right).multiplyScalar(sign * out).addScaledVector(UP, up).addScaledVector(ahead, forward)
      body.aim(`upperarm_${s}`, `lowerarm_${s}`, aim(arm.upper), k)
      body.aim(`lowerarm_${s}`, `hand_${s}`, aim(arm.fore), k)
    }
  }
}
