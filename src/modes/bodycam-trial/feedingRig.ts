import * as THREE from 'three'
import type { Body } from '../../engine/body.ts'
import { reach, turnHand } from '../../engine/hands.ts'
import { mouthful, type Feed } from './feeding.ts'

/** Height of each joint when that part rests on the floor. */
const RESTS: [bone: string, height: number][] = ['l', 'r'].flatMap((s): [string, number][] =>
  [[`calf_${s}`, 0.065], [`foot_${s}`, 0.075], [`ball_${s}`, 0.025]])

/** Where the hands dig in, ahead of the hips and off the floor. */
export const MEAT = { ahead: 0.52, height: 0.2 } as const

const UP = new THREE.Vector3(0, 1, 0)
const ahead = new THREE.Vector3(), right = new THREE.Vector3()
const v = new THREE.Vector3(), w = new THREE.Vector3(), pole = new THREE.Vector3()

/** Folds a standing zombie onto its knees. Call once the clip and its foot
 * planting have posed the body for this frame. */
export function poseFeeding(body: Body, state: Feed, heading: number, floor: number) {
  if (state.down <= 0) return
  const { down: t, alert } = state, down = t * t * (3 - 2 * t)
  const { dip, pull, chew } = mouthful(state)
  ahead.set(Math.sin(heading), 0, Math.cos(heading))
  right.set(-ahead.z, 0, ahead.x)

  // Sat back on its heels, knees apart. One knee comes up first as it rises.
  for (const [s, out] of [['l', -1], ['r', 1]] as const) {
    const w = s === 'l' ? down : Math.min(1, down * 1.5)
    body.aim(`thigh_${s}`, `calf_${s}`, v.copy(ahead).multiplyScalar(0.8).addScaledVector(right, 0.34 * out).addScaledVector(UP, -0.62), w)
    body.aim(`calf_${s}`, `foot_${s}`, v.copy(ahead).multiplyScalar(-1).addScaledVector(right, -0.1 * out).addScaledVector(UP, 0.02), w)
    body.aim(`foot_${s}`, `ball_${s}`, v.copy(ahead).multiplyScalar(-0.8).addScaledVector(UP, -0.6), w)
  }

  // Positive turns about its right side lean it back.
  const stoop = down * (1 - 0.55 * alert)
  body.twist('spine_01', right, -stoop * (0.2 + 0.3 * dip - 0.16 * pull))
  body.twist('spine_02', right, -stoop * (0.2 + 0.27 * dip - 0.12 * pull))
  body.twist('spine_02', UP, down * 0.16 * pull)
  body.twist('neck_01', right, -down * ((1 - alert) * (0.16 + 0.2 * dip) - 0.3 * alert + 0.05 * chew - 0.12 * pull))

  // Bent legs hang the body in the air. Set the lowest part back on the floor.
  const { model } = body.c
  let gap = Infinity
  for (const [name, height] of RESTS) {
    const bone = body.bone(name)
    if (bone) gap = Math.min(gap, bone.getWorldPosition(v).y - floor - height)
  }
  if (Number.isFinite(gap)) {
    model.position.y -= gap * Math.min(1, down * 5)
    model.updateMatrixWorld(true)
  }

  // Both hands in the body, then up to the mouth with what came away.
  const hips = body.bone('pelvis'), head = body.bone('Head')
  if (!hips || !head) return
  const lift = (1 - alert) * (1 - dip) * (1 - pull)
  for (const [s, out] of [['l', -1], ['r', 1]] as const) {
    const hand = body.bone(`hand_${s}`), shoulder = body.bone(`upperarm_${s}`)
    if (!hand || !shoulder) continue
    hips.getWorldPosition(v).setY(floor + MEAT.height + 0.09 * pull)
      .addScaledVector(ahead, MEAT.ahead - 0.1 * pull).addScaledVector(right, out * 0.1)
    head.getWorldPosition(w).addScaledVector(ahead, 0.17).addScaledVector(UP, -0.06 + 0.012 * chew).addScaledVector(right, out * 0.05)
    v.lerp(w, lift * (s === 'r' ? 1 : 0.8))
    v.lerpVectors(hand.getWorldPosition(w), v, down)
    reach(body, s, v, pole.copy(right).multiplyScalar(out).addScaledVector(UP, -0.35))
    if (down > 0.6) {
      turnHand(body, s, v.copy(ahead).addScaledVector(UP, lift - 0.9 * (1 - lift)).normalize(),
        pole.copy(right).multiplyScalar(-out).normalize())
    }
  }
}
