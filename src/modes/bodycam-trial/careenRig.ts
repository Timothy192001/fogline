import * as THREE from 'three'
import type { Body } from '../../engine/body.ts'
import { reach, turnHand } from '../../engine/hands.ts'
import { HALL as SHELL } from './asylum.ts'
import { careen, careenGoal, careenPose, makeCareen, resetCareen, wallFace } from './careen.ts'
import { makeZombie, type Viewer, type Zombie } from './zombieBrain.ts'

/** Sent on the window as a body meets the wall. */
export interface WallSlam { at: THREE.Vector3; force: number }

const UP = new THREE.Vector3(0, 1, 0)
/** Wrist to fingertip, held straight. */
const FINGERS = 0.2
const wall = new THREE.Vector3(), axis = new THREE.Vector3(), ahead = new THREE.Vector3()
const pole = new THREE.Vector3(), away = new THREE.Vector3()

/** Runs one zombie into the wall now and then. */
export class CareenRig {
  // Its own luck, so the brain's choices stay as they were.
  private readonly state
  private readonly palm = new THREE.Vector3()
  private face: number = SHELL.wall
  private x = 0
  private z = 0

  constructor(seed: number) { this.state = makeCareen(makeZombie(Math.floor(1e6 * seed)).random) }

  /** Before the brain moves it: where to run. */
  goal(mind: Zombie, viewer: Viewer) {
    // Killed, or stood up again somewhere else.
    if (mind.mode === 'dead' || Math.hypot(mind.x - this.x, mind.z - this.z) > 0.6) resetCareen(this.state)
    this.x = mind.x
    this.z = mind.z
    return careenGoal(this.state, mind, viewer)
  }

  /** After the brain has moved it and the root stands there. */
  move(root: THREE.Object3D, mind: Zombie, dt: number) {
    const slammed = careen(this.state, mind, dt)
    const { hit, press, force } = this.state
    root.position.x += hit * press
    if (this.state.age > 0.4 || slammed) this.face = wallFace(hit, root.position.z) ?? this.face
    if (!slammed) return
    const at = new THREE.Vector3(hit * this.face, root.position.y + 1.3, root.position.z)
    window.dispatchEvent(new CustomEvent<WallSlam>('bodycam:wall-slam', { detail: { at, force } }))
  }

  /** Over the charge, once the clip and arms are posed. Body undoes it. */
  pose(body: Body, root: THREE.Object3D, heading: number) {
    const { lean, head, hand } = careenPose(this.state)
    if (Math.abs(lean) + Math.abs(head) + hand < 0.002) return
    const { hit, age } = this.state
    wall.set(hit, 0, 0)
    axis.crossVectors(UP, wall) // positive turns tip it towards the wall
    body.twist('spine_01', axis, 0.55 * lean)
    body.twist('spine_02', axis, 0.45 * lean)
    body.twist('neck_01', axis, head)
    if (hand < 0.01) return
    ahead.set(Math.sin(heading), 0, Math.cos(heading))
    // Facing +Z its left hand is on the +X side.
    const s = hit * ahead.z > 0 ? 'l' : 'r'
    // The palm lands ahead of the shoulder, then sticks while the body goes by.
    if (age > 0.4) {
      this.palm.set(hit * (this.face - 0.05), root.position.y + 1.42, root.position.z + 0.3 * Math.sign(ahead.z))
    }
    const bone = body.bone(`hand_${s}`)
    if (!bone) return
    bone.getWorldPosition(away).lerp(this.palm, hand)
    // The elbow hangs clear of the wall.
    reach(body, s, away, pole.copy(wall).multiplyScalar(-0.5).sub(UP))
    if (hand > 0.5) turnHand(body, s, pole.copy(UP).addScaledVector(ahead, 0.35).normalize(), wall)
    // The far arm is still grasping ahead of it. Stop those fingers at the wall.
    const other = s === 'l' ? 'r' : 'l', over = body.bone(`hand_${other}`)?.getWorldPosition(away)
    if (!over || hit * over.x <= this.face - FINGERS) return
    reach(body, other, over.setX(hit * (this.face - FINGERS)), pole.copy(wall).multiplyScalar(-1).sub(UP))
  }
}
