import * as THREE from 'three'
import type { Body } from '../../engine/body.ts'
import { twoBone } from '../../engine/gait.ts'
import { poseHands, reach } from '../../engine/hands.ts'
import { collapse, crawlHand, snatch } from './crawl.ts'

export interface Legless {
  heading: number
  /** Seconds since the legs were shot out, 0 while it stands. */
  down: number
  stride: number
  /** The last leg hit. */
  leg: 'l' | 'r'
}

const UP = new THREE.Vector3(0, 1, 0)
/** Height of the hips over the floor when it is flat out. */
const HIPS = 0.17
const SIDES = ['l', 'r'] as const

const ahead = new THREE.Vector3(), right = new THREE.Vector3(), over = new THREE.Vector3()
const way = new THREE.Vector3(), at = new THREE.Vector3(), pole = new THREE.Vector3(), shoulder = new THREE.Vector3()

/** Drops a body to the floor and crawls it, or buckles a knee, over whatever
 * clip is playing. Call it last. Body undoes the bends before the next frame.
 * The model's height is the zombies module's sole lift, set fresh each frame
 * before this runs. Drops are measured from it, never in place of it. */
export class CrawlRig {
  private readonly feet = { l: new THREE.Vector3(), r: new THREE.Vector3() }
  private grab = 0
  private time = 0

  /** `buckle` from 0 to 1 is how far a hit has folded the knee. */
  pose(body: Body, mind: Legless, buckle: number, distance: number, dt: number) {
    const { model } = body.c, { down, heading, leg } = mind
    const lift = model.position.y
    if (!down) this.grab = this.time = 0
    if (!down && buckle <= 0) return
    const floor = body.c.root.position.y
    const pelvis = body.bone('pelvis')
    if (!pelvis) return
    ahead.set(Math.sin(heading), 0, Math.cos(heading))
    right.crossVectors(ahead, UP)
    over.copy(right).negate() // turning about this tips it on to its face
    const hurt = leg === 'r' ? 1 : -1
    for (const s of SIDES) body.bone(`foot_${s}`)?.getWorldPosition(this.feet[s])

    if (!down) {
      model.position.y = lift - 0.17 * buckle
      model.updateMatrixWorld(true)
      // It sags over the leg that was hit, and the foot turns out from under it.
      body.twist('pelvis', ahead, 0.2 * hurt * buckle)
      body.twist('spine_02', over, 0.3 * buckle)
      for (const s of SIDES) {
        const bad = s === leg
        pole.copy(ahead).addScaledVector(right, bad ? -0.8 * hurt * buckle : 0)
        twoBone(body, `thigh_${s}`, `calf_${s}`, `foot_${s}`, this.feet[s], pole)
      }
      return
    }

    this.time += dt
    const { drop, pitch, arms, legs } = collapse(down)
    const near = 1 - THREE.MathUtils.smoothstep(distance, 1.15, 1.5)
    this.grab += (near * legs - this.grab) * (1 - Math.exp(-5 * dt))
    const roll = Math.sin(2 * Math.PI * mind.stride) * legs * (1 - 0.6 * this.grab)

    // The hips are measured with the lift already on, so add it back.
    pelvis.getWorldPosition(at)
    model.position.y = lift + (floor + HIPS - at.y) * drop
    model.updateMatrixWorld(true)
    body.twist('pelvis', over, 1.38 * pitch)
    body.twist('pelvis', ahead, 0.2 * roll + 0.35 * hurt * drop * (1 - pitch))
    // Chest up off the tiles, shoulders swinging with the pull, eyes on the player.
    const rear = 0.4 + 0.42 * this.grab
    way.copy(ahead).multiplyScalar(Math.cos(rear)).addScaledVector(UP, Math.sin(rear)).addScaledVector(right, -0.16 * roll)
    body.aim('spine_01', 'spine_03', way, pitch)
    body.twist('spine_03', ahead, 0.16 * roll)
    way.copy(ahead).addScaledVector(UP, 0.95).addScaledVector(right, 0.14 * roll)
    body.aim('neck_01', 'Head', way, pitch)
    body.twist('Head', over, -0.62 * pitch)
    body.twist('Head', ahead, (0.22 * hurt + 0.12 * Math.sin(this.time * 2.3)) * pitch)

    for (const s of SIDES) {
      const out = s === 'r' ? 1 : -1, bad = s === leg
      // The feet hold until the hips are nearly down, then trail behind them.
      const hip = body.bone(`thigh_${s}`)
      if (hip) {
        const push = bad ? 0 : 0.5 + 0.5 * Math.sin(2 * Math.PI * mind.stride)
        hip.getWorldPosition(at)
        way.copy(at).setY(floor + 0.07).addScaledVector(ahead, -(0.76 - 0.24 * push)).addScaledVector(right, out * (0.09 + 0.13 * push))
        at.lerpVectors(this.feet[s], way, legs)
        pole.copy(ahead).multiplyScalar(1 - legs).addScaledVector(right, out * (0.35 + 0.65 * legs)).addScaledVector(UP, -0.35 * legs)
        twoBone(body, `thigh_${s}`, `calf_${s}`, `foot_${s}`, at, pole)
        way.copy(ahead).multiplyScalar(-0.75).addScaledVector(UP, -0.12).addScaledVector(right, out * (bad ? 0.75 : 0.4))
        body.aim(`foot_${s}`, `ball_${s}`, way, legs)
      }
      const arm = body.bone(`upperarm_${s}`), hand = body.bone(`hand_${s}`)
      if (!arm || !hand) continue
      const step = crawlHand(mind.stride, s), up = this.grab * snatch(this.time, s)
      arm.getWorldPosition(shoulder)
      way.copy(shoulder).setY(floor + 0.05 + step.lift)
        .addScaledVector(ahead, step.ahead).addScaledVector(right, out * step.out)
      at.copy(shoulder).addScaledVector(ahead, 0.5).addScaledVector(UP, 0.22).addScaledVector(right, -0.06 * out)
      way.lerp(at, up)
      hand.getWorldPosition(at)
      way.lerpVectors(at, way, arms)
      pole.copy(right).multiplyScalar(out).addScaledVector(UP, 0.35 - 0.6 * up).addScaledVector(ahead, -0.4)
      reach(body, s, way, pole)
    }
    poseHands(body, dt, distance, 'claw')
  }
}
