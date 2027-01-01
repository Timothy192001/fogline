import * as THREE from 'three'
import type { Body } from '../../engine/body.ts'
import { poseHands } from '../../engine/hands.ts'
import type { Zombie } from './zombieBrain.ts'
import { chargeBank, chargePose, chargeWeight, type Way } from './charge.ts'

const UP = new THREE.Vector3(0, 1, 0)
const ahead = new THREE.Vector3(), right = new THREE.Vector3(), way = new THREE.Vector3()

/** Bends one zombie out of the clean sprint clip and into a charge. Call it
 * after the clip and any twitches. Body undoes it before the next frame. */
export class Charge {
  private bank = 0
  private weight = 0
  private time = 0
  private readonly seed: number
  private readonly lead: 1 | -1

  /** `pace` is this zombie's own, and tells it apart from the others. */
  constructor(pace: number) {
    this.seed = 100 * pace
    this.lead = Math.floor(this.seed) % 2 ? 1 : -1
  }

  reset() {
    this.bank = this.weight = 0
  }

  pose(body: Body, mind: Pick<Zombie, 'mode' | 'heading' | 'speed'>, previousHeading: number, distance: number, dt: number) {
    const { heading, speed, mode } = mind
    const running = mode === 'sprint'
    this.weight = chargeWeight(this.weight, running, dt)
    this.time += dt
    const k = this.weight
    if (!k) return this.reset()
    this.bank = chargeBank(this.bank, running ? speed : 0, heading - previousHeading, dt)
    const run = body.action('Sprint_Loop')
    const stride = run ? (run.time / run.getClip().duration) % 1 : 0
    const pose = chargePose(this.time, stride, distance, this.lead, this.seed)
    ahead.set(Math.sin(heading), 0, Math.cos(heading))
    right.crossVectors(ahead, UP)

    const roll = k * (pose.roll + this.bank)
    body.twist('spine_01', ahead, 0.5 * roll)
    body.twist('spine_02', ahead, 0.5 * roll)
    body.twist('spine_02', UP, -k * pose.yaw)
    // The neck cancels the stride lurch and most of the turn to keep the face on the player.
    body.twist('neck_01', UP, k * pose.yaw)
    body.twist('neck_01', right, k * pose.chin)
    body.twist('neck_01', ahead, k * (pose.loll - pose.roll - 0.7 * this.bank))
    for (const [s, sign] of [['r', 1], ['l', -1]] as const) {
      const arm = sign > 0 ? pose.right : pose.left
      const aim = ([out, up, forward]: Way) =>
        way.copy(right).multiplyScalar(sign * out).addScaledVector(UP, up).addScaledVector(ahead, forward)
      body.aim(`upperarm_${s}`, `lowerarm_${s}`, aim(arm.upper), k)
      body.aim(`lowerarm_${s}`, `hand_${s}`, aim(arm.fore), k)
    }
    // Open hands. The sprint clip runs with its fists closed.
    poseHands(body, dt, distance, 'claw')
  }
}
