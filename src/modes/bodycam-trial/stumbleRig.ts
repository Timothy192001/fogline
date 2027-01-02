import * as THREE from 'three'
import { catchToe } from './stumbleFoley.ts'
import type { Body } from '../../engine/body.ts'
import { makeStumble, stumble, stumblePose, type Lying, type Walker } from './stumble.ts'

interface Contact { root: THREE.Object3D; alive: boolean }

/** Bones at the ends of each part worth tripping on, and its half width. */
const PARTS: [from: string, to: string, radius: number][] = [
  ['pelvis', 'neck_01', 0.24], ['thigh_l', 'foot_l', 0.13], ['thigh_r', 'foot_r', 0.13],
]
/** A body is down once its hips are this near the floor. */
const DOWN = 0.42
/** Height of the ball of a planted foot. */
const SOLE = 0.03

const v = new THREE.Vector3(), w = new THREE.Vector3(), side = new THREE.Vector3()
const skeletons = new WeakMap<THREE.Object3D, Map<string, THREE.Object3D>>()

function bonesOf(root: THREE.Object3D) {
  let bones = skeletons.get(root)
  if (!bones) {
    const found = bones = new Map<string, THREE.Object3D>()
    root.traverse(o => { if ((o as THREE.Bone).isBone) found.set(o.name, o) })
    skeletons.set(root, found)
  }
  return bones
}

/** Dead bodies on the floor. One still falling is not in the way yet. */
function lying(contacts: readonly Contact[], floor: number): Lying[] {
  const bodies: Lying[] = []
  for (const { root, alive } of contacts) {
    if (alive || !root.visible) continue
    const bones = bonesOf(root), hips = bones.get('pelvis')
    if (!hips || hips.getWorldPosition(v).y - floor > DOWN) continue
    for (const [from, to, radius] of PARTS) {
      const a = bones.get(from)?.getWorldPosition(v), b = bones.get(to)?.getWorldPosition(w)
      if (a && b) bodies.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, radius })
    }
  }
  return bodies
}

/** Trips one zombie over the others' bodies. */
export class StumbleRig {
  private readonly mind = makeStumble()
  private readonly kept = new THREE.Vector3()
  private readonly left = new THREE.Vector3(Infinity)

  /** Call once the clip has posed the body for this frame. */
  update(body: Body, walker: Walker, contacts: readonly Contact[], floor: number, dt: number) {
    const hips = body.bone('pelvis')
    if (!hips) return
    // The mixer leaves a bone alone while its clip holds still.
    if (hips.position.equals(this.left)) hips.position.copy(this.kept)
    this.left.setX(Infinity)
    stumble(this.mind, walker, lying(contacts, floor), dt)
    const { pitch, lunge, arms } = stumblePose(this.mind), { leg, tread } = this.mind
    const ahead = leg > 0 ? 'l' : 'r'
    if (dt > 0 && this.mind.age === 0) {
      catchToe(body.c.root, walker, this.mind, floor, body.bone(`foot_${ahead}`), body.bone(`ball_${ahead}`))
    }
    if (pitch + lunge + arms + tread < 0.002) return

    const before = this.sole(body)
    side.set(Math.cos(walker.heading), 0, -Math.sin(walker.heading)) // positive turns pitch forward
    const behind = leg > 0 ? 'r' : 'l'
    body.twist(`thigh_${ahead}`, side, -0.75 * lunge)
    body.twist(`calf_${ahead}`, side, 0.95 * lunge)
    body.twist(`thigh_${behind}`, side, 0.3 * lunge)
    body.twist(`calf_${behind}`, side, 0.55 * lunge)
    body.twist('spine_01', side, 0.55 * pitch)
    body.twist('spine_02', side, 0.4 * pitch)
    body.twist('neck_01', side, -0.6 * pitch) // it never looks away
    body.twist(`upperarm_${ahead}`, side, -1.0 * arms)
    body.twist(`upperarm_${behind}`, side, -1.5 * arms)

    // Bent legs lower the hips. Stand the nearer foot back where it was, or on
    // the floor if the run was between strides: a slowed one would hang there.
    const gap = Math.max(0, before - floor - SOLE)
    const rise = before - gap * lunge - this.sole(body) + tread
    this.kept.copy(hips.position)
    const parent = hips.parent!
    hips.position.copy(parent.worldToLocal(hips.getWorldPosition(v).setY(v.y + rise)))
    this.left.copy(hips.position)
    hips.updateMatrixWorld(true)
  }

  private sole(body: Body) {
    let low = Infinity
    for (const name of ['foot_l', 'foot_r', 'ball_l', 'ball_r']) {
      const y = body.bone(name)?.getWorldPosition(v).y
      if (y !== undefined) low = Math.min(low, y)
    }
    return low
  }
}
