import * as THREE from 'three'
import type { Body } from '../../engine/body.ts'
import { reach, turnHand } from '../../engine/hands.ts'
import { WALL_HAND, dragHand, makeWallHand, type Finish, type Follower } from './wallHand.ts'

/** Sent for each short stretch of wall that a zombie's nails cross. */
export interface WallScratch { root: THREE.Object3D; at: THREE.Vector3; finish: Finish }

const UP = new THREE.Vector3(0, 1, 0)
const ahead = new THREE.Vector3(), out = new THREE.Vector3(), target = new THREE.Vector3()
const pole = new THREE.Vector3(), fingers = new THREE.Vector3(), palm = new THREE.Vector3(), v = new THREE.Vector3()
const before = new THREE.Quaternion(), turned = new THREE.Quaternion()

/** Puts one zombie's near hand on the wall it is following. */
export class WallHandRig {
  private readonly mind = makeWallHand()

  /** Which hand is hooked against the wall, if either. */
  get hand(): 'l' | 'r' | null {
    return this.mind.weight > 0.02 ? this.arm : null
  }
  private arm: 'l' | 'r' = 'l'

  /** Call after the clip, twitches and stumbles have posed the body. */
  update(body: Body, root: THREE.Object3D, follower: Follower, dt: number) {
    const { mind } = this, { heading, limp } = follower
    ahead.set(Math.sin(heading), 0, Math.cos(heading))
    const side = mind.weight > 0.02 ? mind.side : follower.wall || mind.side
    // A body's right is (-ahead.z, 0, ahead.x).
    const right = -ahead.z * side > 0
    if (mind.weight <= 0.02) this.arm = right ? 'r' : 'l'
    const s = this.arm
    const shoulder = body.bone(`upperarm_${s}`), elbow = body.bone(`lowerarm_${s}`), hand = body.bone(`hand_${s}`)
    if (!shoulder || !elbow || !hand) return

    // Lean on it before measuring the reach.
    const lean = (right ? 1 : -1) * mind.weight
    body.twist('spine_01', ahead, 0.1 * lean)
    body.twist('spine_03', ahead, 0.1 * lean)
    body.twist('neck_01', ahead, -0.12 * lean)

    shoulder.getWorldPosition(v)
    const height = root.position.y + WALL_HAND.height + 0.035 * Math.sin(0.37 * limp)
    const due = dragHand(mind, follower, v, height - v.y, dt)
    const k = mind.weight * mind.weight * (3 - 2 * mind.weight)
    if (k < 0.002) return

    out.set(mind.side, 0, 0)
    target.set(mind.side * (mind.face - WALL_HAND.wrist), height, mind.z)
    hand.getWorldPosition(v)
    target.lerpVectors(v, target, k)
    // Start from the elbow's own bend, then let it hang below and behind.
    elbow.getWorldPosition(pole).sub(shoulder.getWorldPosition(v)).normalize().multiplyScalar(1 - k)
      .addScaledVector(UP, -0.8 * k).addScaledVector(ahead, -0.45 * k)
    reach(body, s, target, pole)
    // Nails to the plaster, fingers trailing up and back from the wrist.
    before.copy(hand.quaternion)
    fingers.copy(out).multiplyScalar(0.8).addScaledVector(UP, 0.5).addScaledVector(ahead, -0.2)
    palm.copy(out).multiplyScalar(0.6).addScaledVector(UP, -0.75)
    turnHand(body, s, fingers.normalize(), palm.normalize())
    turned.slerpQuaternions(before, hand.quaternion, k)
    hand.quaternion.copy(before)
    body.setLocal(hand, turned) // undone before the next clip frame
    hand.updateMatrixWorld(true)

    if (!due) return
    const at = new THREE.Vector3(mind.side * mind.face, height, mind.z)
    window.dispatchEvent(new CustomEvent<WallScratch>('bodycam:wall-scratch', { detail: { root, at, finish: mind.finish } }))
  }
}
