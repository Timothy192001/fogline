import * as THREE from 'three'
import type { Body } from '../../engine/body.ts'
import type { Ragdoll } from '../../engine/ragdoll.ts'
import { RISE, footing, lieFor, limpness, lying, markRisen, type Vec } from './rise.ts'
import { getUp, type Part, type Zombie } from './zombieBrain.ts'

const CLIP = 'LayToIdle'

interface Spot { x: number; z: number }

/** Joints that could swing through the floor on the way, and how thick they are. */
const EDGES = { Head: 0.08, hand_l: 0.03, hand_r: 0.03, lowerarm_l: 0.04, lowerarm_r: 0.04,
  calf_l: 0.06, calf_r: 0.06, foot_l: 0.05, foot_r: 0.05, ball_l: 0.02, ball_r: 0.02 }

const v = new THREE.Vector3(), q = new THREE.Quaternion()

/** Takes one fallen body from its ragdoll back onto its feet. */
export class RiseRig {
  private due = Infinity
  private spent = false
  private age = 0
  /** How it fell, in world space, parents first. Blending each bone against
   * its parent instead would sweep the legs through the floor. */
  private readonly fallen: { bone: THREE.Bone; was: THREE.Quaternion; now: THREE.Quaternion }[] = []
  private readonly hipsAt = new THREE.Vector3()
  /** The clip's own hips. The mixer leaves a bone alone while its clip holds still. */
  private readonly clipHips = new THREE.Vector3()
  private blended = false

  constructor(private readonly body: Body, private readonly mind: Zombie) {}

  /** A new zombie in this body. */
  clear() {
    this.due = Infinity
    this.spent = this.blended = false
    markRisen(this.body.c.root, false)
  }

  /** Decided as it dies, once in each life. */
  kill(part: Part) {
    this.due = this.spent || !this.body.action(CLIP) ? Infinity : lieFor(part, this.mind.random)
    this.spent = true
  }

  /** Put a round in it to be sure. */
  finish() { this.due = Infinity }

  get waiting() { return this.due < Infinity }

  /** Where it can stand up now, if it is going to. */
  private ready(dead: number, player: Spot, others: readonly Spot[]): (Spot & { heading: number }) | null {
    if (dead < this.due) return null
    if (dead > RISE.late) {
      this.finish()
      return null
    }
    const [hips, neck, left, right] = ['pelvis', 'neck_01', 'upperarm_l', 'upperarm_r']
      .map(name => this.body.bone(name)?.getWorldPosition(new THREE.Vector3()).toArray() as Vec | undefined)
    if (!hips || !neck || !left || !right) return null
    const { up, heading } = lying(hips, neck, left, right)
    const at = up < RISE.faceUp ? null : footing(hips, heading, 0.23)
    if (!at) {
      this.finish() // face down, or wedged against a wall
      return null
    }
    const clear = (o: Spot, room: number) => Math.hypot(o.x - hips[0], o.z - hips[2]) > room
    return clear(player, RISE.room) && others.every(o => clear(o, RISE.crowd)) ? { ...at, heading } : null
  }

  /** Call each frame once it lies still. True as it starts to get up. */
  rise(ragdoll: Ragdoll, player: Spot, others: readonly Zombie[]): boolean {
    if (!this.waiting) return false
    const { body, mind } = this, { root, model } = body.c
    const at = this.ready(mind.timer, player, others.filter(o => o !== mind && o.mode !== 'dead' && o.mode !== 'waiting'))
    if (!at) return false
    this.finish()
    this.age = 0
    this.fallen.length = 0
    root.updateMatrixWorld(true)
    const hips = body.bone('pelvis')!
    hips.getWorldPosition(this.hipsAt)
    hips.traverse(o => {
      const bone = o as THREE.Bone
      if (bone.isBone) this.fallen.push({ bone, was: bone.getWorldQuaternion(new THREE.Quaternion()), now: new THREE.Quaternion() })
    })
    ragdoll.reset()
    model.position.y = RISE.lift
    body.playOnce(CLIP, 0.1, RISE.rate)
    getUp(mind, at.x, at.z, at.heading, body.action(CLIP)!.getClip().duration / RISE.rate)
    markRisen(root, true)
    return true
  }

  /** Call after the root has moved to where the mind stands. */
  pose(dt: number, floor: number) {
    const { body, clipHips } = this
    const hips = body.bone('pelvis')!
    if (this.blended) hips.position.copy(clipHips)
    this.blended = false
    body.update(dt)
    this.age += dt
    const limp = limpness(this.age)
    if (limp <= 0) return
    clipHips.copy(hips.position)
    this.blended = true
    for (const { bone, now } of this.fallen) bone.getWorldQuaternion(now)
    const parent = hips.parent!
    hips.position.lerp(parent.worldToLocal(v.copy(this.hipsAt)), limp)
    for (const { bone, was, now } of this.fallen) {
      now.slerp(was, limp)
      body.setLocal(bone, bone.parent!.getWorldQuaternion(q).invert().multiply(now))
      bone.updateWorldMatrix(false, false)
    }
    let sunk = 0
    for (const [name, thick] of Object.entries(EDGES)) {
      const y = body.bone(name)?.getWorldPosition(v).y
      if (y !== undefined) sunk = Math.max(sunk, floor + thick - y)
    }
    // Ease it in and out with the blend, so neither end can pop.
    sunk *= Math.min(1, 6 * limp, 6 * (1 - limp))
    hips.position.copy(parent.worldToLocal(hips.getWorldPosition(v).setY(v.y + sunk)))
    hips.updateMatrixWorld(true)
  }
}
