import * as THREE from 'three'
import type { Body } from '../../engine/body.ts'
import { ARM_ROLL, shoulderRoll, within } from './armRoll.ts'

type Side = 'l' | 'r'
interface Arm {
  /** Rest of the forearm on the upper arm, and of the hand on the forearm. */
  fore: THREE.Quaternion
  hand: THREE.Quaternion
  roll: number
  palm: number
}

/** The elbow's axis in the upper arm's frame, halfway along what the walk,
 * idle and sprint clips use. Mirrored for the right arm. */
const HINGE = 0.26

const upper = new THREE.Vector3(), fore = new THREE.Vector3(), at = new THREE.Vector3()
const hinge = new THREE.Vector3(), bend = new THREE.Vector3(), axis = new THREE.Vector3()
const shoulderQ = new THREE.Quaternion(), foreQ = new THREE.Quaternion(), handQ = new THREE.Quaternion()
const turn = new THREE.Quaternion(), was = new THREE.Quaternion()

/** One zombie's arms. Reads the joints' rest from the skin's bind pose, so
 * every body in the cast gives the same angles. */
export class ArmRoll {
  private readonly arms: Partial<Record<Side, Arm>> = {}

  constructor(private readonly body: Body) {
    let skin: THREE.SkinnedMesh | undefined
    body.c.model.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) skin ??= o as THREE.SkinnedMesh })
    if (!skin) return
    const { bones, boneInverses } = skin.skeleton
    const bind = (name: string) => {
      const i = bones.indexOf(body.bone(name)!)
      return i < 0 ? null : new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().extractRotation(boneInverses[i].clone().invert()))
    }
    for (const s of ['l', 'r'] as const) {
      const a = bind(`upperarm_${s}`), b = bind(`lowerarm_${s}`), c = bind(`hand_${s}`)
      if (a && b && c) this.arms[s] = { fore: a.invert().multiply(b), hand: b.clone().invert().multiply(c), roll: 0, palm: 0 }
    }
  }

  /** Call with the arm reaching and `want` the hand's wanted rotation in world
   * space. Every joint stays where it is. Only the turn about each bone and
   * the hand on the end change, blended by `amount`. Muscle turns a bone, so
   * neither roll can jump as a swipe carries the elbow past its fold. */
  settle(s: Side, want: THREE.Quaternion, amount: number, dt: number) {
    const { body } = this, arm = this.arms[s]
    const shoulder = body.bone(`upperarm_${s}`), elbow = body.bone(`lowerarm_${s}`), hand = body.bone(`hand_${s}`)
    if (!arm || !shoulder || !elbow || !hand || amount <= 0) return
    elbow.getWorldPosition(at)
    upper.copy(at).sub(shoulder.getWorldPosition(axis)).normalize()
    hand.getWorldPosition(fore).sub(at).normalize()

    // Where the elbow bends, against the way it folds.
    shoulder.getWorldQuaternion(shoulderQ)
    hinge.set(Math.cos(HINGE), 0, (s === 'l' ? 1 : -1) * Math.sin(HINGE)).applyQuaternion(shoulderQ)
    hinge.addScaledVector(upper, -hinge.dot(upper)).normalize()
    bend.crossVectors(upper, fore)
    const flex = Math.atan2(bend.length(), upper.dot(fore))
    const off = Math.atan2(axis.crossVectors(hinge, bend).dot(upper), hinge.dot(bend))
    const follow = 1 - Math.exp(-ARM_ROLL.quick * dt)
    arm.roll += (shoulderRoll(off, this.palm(arm, hand, want), flex) - arm.roll) * follow
    this.put(shoulder, shoulderQ.premultiply(turn.setFromAxisAngle(upper, amount * arm.roll)))

    // The forearm turns over with the palm, and the wrist gives what is left.
    arm.palm += (within(this.palm(arm, hand, want), ARM_ROLL.palm) - arm.palm) * follow
    const forearm = ARM_ROLL.forearm * arm.palm
    elbow.getWorldQuaternion(was)
    was.premultiply(turn.setFromUnitVectors(axis.copy(hand.position).normalize().applyQuaternion(was), fore))
    foreQ.premultiply(turn.setFromAxisAngle(fore, forearm))
    this.put(elbow, was.slerp(foreQ, amount))

    // Then the bend, about an axis square to the forearm.
    handQ.premultiply(turn.setFromAxisAngle(fore, arm.palm))
    axis.copy(this.along(hand, s)).applyQuaternion(handQ)
    bend.copy(this.along(hand, s)).applyQuaternion(want)
    const angle = axis.angleTo(bend)
    turn.setFromUnitVectors(axis, bend)
    if (angle > ARM_ROLL.bend) turn.slerp(was.identity(), 1 - ARM_ROLL.bend / angle)
    handQ.premultiply(turn)
    hand.getWorldQuaternion(was)
    this.put(hand, was.slerp(handQ, amount))
  }

  /** Lays the forearm and hand at rest along `fore`, in `foreQ` and `handQ`,
   * and returns the turn about it that would bring the palm to `want`. */
  private palm(arm: Arm, hand: THREE.Object3D, want: THREE.Quaternion) {
    foreQ.copy(shoulderQ).multiply(arm.fore)
    foreQ.premultiply(turn.setFromUnitVectors(axis.copy(hand.position).normalize().applyQuaternion(foreQ), fore))
    handQ.copy(foreQ).multiply(arm.hand)
    turn.copy(handQ).invert().premultiply(want)
    return 2 * Math.atan2(turn.x * fore.x + turn.y * fore.y + turn.z * fore.z, turn.w)
  }

  /** From the wrist to the middle knuckle, in the hand's frame. */
  private along(hand: THREE.Object3D, s: Side) {
    return hinge.copy(this.body.bone(`middle_01_${s}`)?.position ?? hand.position).normalize()
  }

  /** Through Body, so the clip has the joint back next frame. */
  private put(bone: THREE.Bone, world: THREE.Quaternion) {
    this.body.setLocal(bone, bone.parent!.getWorldQuaternion(turn).invert().multiply(world))
    bone.updateMatrixWorld(true)
  }
}
