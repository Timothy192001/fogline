import * as THREE from 'three'
import type { Body } from '../../engine/body.ts'
import { poseHands } from '../../engine/hands.ts'
import { CHARGE, chargePose, chargeWeight, rearAngle, rearing, type Way } from './charge.ts'

const UP = new THREE.Vector3(0, 1, 0)
const ahead = new THREE.Vector3(), right = new THREE.Vector3(), way = new THREE.Vector3()
const hips = new THREE.Vector3(), head = new THREE.Vector3()

/** Bends one zombie out of the clean sprint clip and into a charge. Call it
 * after the clip and any twitches. Body undoes it before the next frame. */
export class Charge {
  private weight = 0
  private rear = 0
  private time = 0
  private readonly seed: number
  private readonly lead: 1 | -1

  /** `pace` is this zombie's own, and tells it apart from the others. */
  constructor(pace: number) {
    this.seed = 100 * pace
    this.lead = Math.floor(this.seed) % 2 ? 1 : -1
  }

  /** Straightens the trunk at the lens. Measured from the posed bones, so it
   * fades by itself as the claw or the walk brings the head back up. */
  private rise(body: Body, running: boolean, distance: number, lens: number, dt: number): number {
    const want = running ? rearing(distance) : 0
    this.rear += (want - this.rear) * (1 - Math.exp(-(want > this.rear ? CHARGE.rise : CHARGE.rear.fall) * dt))
    const from = body.bone('spine_01'), to = body.bone('Head')
    if (this.rear < 0.01 || !from || !to) return 0
    from.getWorldPosition(hips)
    to.getWorldPosition(head).sub(hips)
    const angle = this.rear * rearAngle(head.dot(ahead), head.y, lens - hips.y)
    for (const [bone, share] of [['spine_01', 0.45], ['spine_02', 0.3], ['spine_03', 0.25]] as const) {
      body.twist(bone, right, share * angle)
    }
    return angle
  }

  /** `lens` is the height of the player's camera in the world. */
  pose(body: Body, running: boolean, heading: number, distance: number, lens: number, dt: number) {
    this.weight = chargeWeight(this.weight, running, dt)
    this.time += dt
    ahead.set(Math.sin(heading), 0, Math.cos(heading))
    right.crossVectors(ahead, UP)
    // The neck gives back what the trunk gains, so the face stays on the lens.
    body.twist('neck_01', right, -this.rise(body, running, distance, lens, dt))
    const k = this.weight
    if (!k) return
    const run = body.action('Sprint_Loop')
    const stride = run ? (run.time / run.getClip().duration) % 1 : 0
    const pose = chargePose(this.time, stride, distance, this.lead, this.seed)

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
    // Open hands. The sprint clip runs with its fists closed.
    poseHands(body, dt, distance, 'claw')
  }
}
