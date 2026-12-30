import * as THREE from 'three'
import type { Body } from '../../engine/body.ts'
import { ELBOW, bendElbow } from './elbow.ts'

const upper = new THREE.Vector3(), hinge = new THREE.Vector3(), turn = new THREE.Quaternion()

/** Points the forearm along `way` in world space, blended by `k`. Call after
 * aiming the upper arm. That leaves the arm rolled any way round, so this
 * brings the elbow under the bend first. */
export function aimForearm(body: Body, side: 'l' | 'r', way: THREE.Vector3, k: number) {
  const shoulder = body.bone(`upperarm_${side}`), elbow = body.bone(`lowerarm_${side}`)
  if (!shoulder || !elbow) return
  elbow.getWorldPosition(upper).sub(shoulder.getWorldPosition(hinge)).normalize()
  hinge.set(Math.cos(ELBOW.rest), 0, (side === 'l' ? 1 : -1) * Math.sin(ELBOW.rest))
    .applyQuaternion(shoulder.getWorldQuaternion(turn))
  hinge.addScaledVector(upper, -hinge.dot(upper)).normalize()
  const { roll, fore } = bendElbow(upper.toArray(), way.normalize().toArray(), hinge.toArray())
  body.twist(`upperarm_${side}`, upper, k * roll)
  body.aim(`lowerarm_${side}`, `hand_${side}`, way.fromArray(fore), k)
}
