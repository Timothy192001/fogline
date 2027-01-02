import * as THREE from 'three'
import type { Body } from '../../engine/body.ts'
import { follow, makeGaze } from './gaze.ts'
import type { Zombie } from './zombieBrain.ts'

const UP = new THREE.Vector3(0, 1, 0)
/** Out of the face, from the head bone. The same on all three models: their
 * bind poses look down +Z with the bone tipped 8 degrees. */
const FACE = new THREE.Vector3(0, 0.14, 0.99).normalize()
/** The neck takes this much of the turn and the skull the rest. */
const NECK = 0.45

const way = new THREE.Vector3(), eyes = new THREE.Vector3(), side = new THREE.Vector3()
const turn = new THREE.Quaternion()

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const rise = (d: THREE.Vector3) => Math.atan2(d.y, Math.hypot(d.x, d.z))

/** Holds a zombie's face on the lens over whatever the rest of it is doing. */
export class GazeRig {
  private gaze = makeGaze()

  reset() { this.gaze = makeGaze() }

  /** After the clip, the crook of the spine and the pivot have posed the neck. */
  pose(body: Body, mind: Zombie, lens: THREE.Vector3, dt: number) {
    const head = body.bone('Head')
    if (!head) return
    head.getWorldPosition(eyes)
    way.subVectors(lens, eyes)
    this.gaze = follow(this.gaze, mind.mode, wrap(Math.atan2(way.x, way.z) - mind.heading), rise(way), dt)
    const { yaw, pitch, weight } = this.gaze
    if (weight < 0.01) return
    // Yaw first, then nod about the ears it ends up with. A cocked head stays cocked.
    way.copy(FACE).applyQuaternion(head.getWorldQuaternion(turn))
    const round = weight * wrap(mind.heading + yaw - Math.atan2(way.x, way.z))
    body.twist('neck_01', UP, NECK * round)
    body.twist('Head', UP, (1 - NECK) * round)
    way.copy(FACE).applyQuaternion(head.getWorldQuaternion(turn))
    const nod = weight * (pitch - rise(way)), facing = Math.atan2(way.x, way.z)
    side.set(-Math.cos(facing), 0, Math.sin(facing)) // its right: a positive turn lifts the chin
    body.twist('neck_01', side, NECK * nod)
    body.twist('Head', side, (1 - NECK) * nod)
  }
}
