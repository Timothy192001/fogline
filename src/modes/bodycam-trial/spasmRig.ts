import * as THREE from 'three'
import type { Body } from '../../engine/body.ts'
import { seeded } from './foley.ts'
import { makeSpasm, spasm, spasmPose, type Spasm } from './spasm.ts'
import type { Zombie } from './zombieBrain.ts'

const UP = new THREE.Vector3(0, 1, 0)
const ahead = new THREE.Vector3(), side = new THREE.Vector3()

/** Throws one zombie's upper body about. The hips and legs keep to the clip,
 * so the feet stay where they were planted. */
export class SpasmRig {
  private readonly random: () => number
  private mind: Spasm

  /** Has its own dice, so the fits never change what the zombie decides. */
  constructor(seed: number) {
    this.random = seeded(seed)
    this.mind = makeSpasm(this.random)
  }

  /** Stood up again. No fit carries over from the last life. */
  reset() { this.mind = makeSpasm(this.random) }

  /** Call once the clip has posed the body. Body undoes it before the next frame. */
  update(body: Body, { mode, heading }: Pick<Zombie, 'mode' | 'heading'>, dt: number) {
    spasm(this.mind, mode, dt)
    const { arch, yaw, roll, left, right } = spasmPose(this.mind)
    if (Math.abs(arch) + Math.abs(yaw) + Math.abs(roll) + Math.abs(left) + Math.abs(right) < 0.002) return
    ahead.set(Math.sin(heading), 0, Math.cos(heading))
    side.set(ahead.z, 0, -ahead.x) // positive turns pitch forward

    body.twist('spine_01', side, -0.16 * arch)
    body.twist('spine_02', side, -0.22 * arch)
    body.twist('spine_02', ahead, 0.14 * roll)
    body.twist('spine_03', UP, 0.42 * yaw)
    // The skull is the last thing to follow, then it whips.
    body.twist('neck_01', side, -0.3 * arch)
    body.twist('neck_01', ahead, 0.4 * roll)
    for (const [s, fling] of [['l', left], ['r', right]] as const) {
      body.twist(`upperarm_${s}`, side, -0.75 * fling)
      body.twist(`lowerarm_${s}`, side, -0.85 * fling)
    }
  }
}
