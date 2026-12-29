import * as THREE from 'three'
import { aliasBones } from '../../../engine/rigmap.ts'
import { PARTS, THROES, knocks, planThroes, throePose, type Jerk, type Part } from '../deathThroes.ts'
import { hallSolids } from '../hallSolids.ts'
import type { BodycamAPI, BodycamState } from '../registry.ts'

type Entry = BodycamState['zombies'][number]

/** Radians at full strength. */
const PULL = { hip: 0.3, knee: 0.42, hop: 0.2, elbow: 0.5, wrist: 0.45, neck: 0.32 }
/** The hips are this near the floor once a body is down, not slumped upright. */
const LYING = 0.42
/** A joint may sink this far below where it lay, or to this height. */
const SINK = 0.012, REST = 0.045

const WATCHED = ['pelvis', 'spine_03', 'neck_01', 'thigh_l', 'calf_l', 'thigh_r', 'calf_r', 'lowerarm_l', 'lowerarm_r']
const SOLIDS = hallSolids()

const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
const left = new THREE.Vector3(), front = new THREE.Vector3(), axis = new THREE.Vector3()
const turn = new THREE.Quaternion(), world = new THREE.Quaternion(), parent = new THREE.Quaternion()

/** One zombie's skeleton. The jerks are drawn and then taken straight back
 * off, so the ragdoll, the hitboxes and the next life never see them. */
class Corpse {
  private readonly bones: Map<string, THREE.Object3D>
  private readonly pose = new Float64Array(WATCHED.length * 4 + 3)
  private readonly kept = new Map<THREE.Object3D, THREE.Quaternion>()
  private readonly pulls = Object.fromEntries(PARTS.map(p => [p, 0])) as Record<Part, number>
  /** How much of a jerk each part has room for, where it lies. */
  private room: Partial<Record<Part, number>> = {}
  /** Legs that lie too twisted to bend, and jump whole instead. */
  private readonly stiff = new Set<Part>()
  private jerks: Jerk[] | undefined
  private time = 0
  private still = 0

  constructor(private readonly root: THREE.Object3D) {
    const found: [string, THREE.Object3D][] = []
    root.traverse(o => { if ((o as THREE.Bone).isBone) found.push([o.name, o]) })
    this.bones = aliasBones(new Map(found))
  }

  private at(name: string, out: THREE.Vector3) { return this.bones.get(name)!.getWorldPosition(out) }

  /** True if anything else has moved the body since the last frame. */
  private moved(): boolean {
    let changed = false, i = 0
    const note = (n: number) => {
      if (this.pose[i] !== n) changed = true
      this.pose[i++] = n
    }
    for (const name of WATCHED) {
      const { x, y, z, w } = this.bones.get(name)!.quaternion
      note(x); note(y); note(z); note(w)
    }
    const { x, y, z } = this.bones.get('pelvis')!.position
    note(x); note(y); note(z)
    return changed
  }

  get rigged() { return ['foot_l', 'foot_r', 'hand_l', 'hand_r', 'upperarm_l', 'upperarm_r', 'Head', ...WATCHED].every(n => this.bones.has(n)) }

  rouse() {
    this.jerks = undefined
    this.still = 0
  }

  update(dt: number, floor: number, random: () => number) {
    if (dt <= 0) return
    if (this.moved()) return this.rouse()
    if (!this.jerks) {
      this.still += dt
      if (this.still < THROES.still || this.at('pelvis', a).y - floor > LYING) return
      this.jerks = planThroes(random)
      this.time = 0
      this.room = {}
      this.stiff.clear()
      for (const { part } of this.jerks) this.room[part] ??= this.fit(part, floor)
    }
    const from = this.time
    this.time += dt
    for (const { part, size } of knocks(this.jerks, from, this.time)) {
      const strength = size * this.room[part]!
      if (!strength) continue
      // modules/foley.ts knocks the boot on the tiles.
      const detail = { at: this.at(`foot_${part.at(-1)}`, new THREE.Vector3()), size: strength }
      window.dispatchEvent(new CustomEvent('bodycam:throe', { detail }))
    }
  }

  private twist(name: string, about: THREE.Vector3, angle: number) {
    const bone = this.bones.get(name)!
    if (!this.kept.has(bone)) this.kept.set(bone, bone.quaternion.clone())
    bone.getWorldQuaternion(world).premultiply(turn.setFromAxisAngle(about, angle))
    bone.quaternion.copy(bone.parent!.getWorldQuaternion(parent).invert().multiply(world))
    bone.updateWorldMatrix(false, true)
  }

  private bend(part: Part, pull: number) {
    if (part === 'head') {
      // Roll it over on the back of the skull, along the line of the neck.
      axis.subVectors(this.at('Head', a), this.at('neck_01', b)).normalize()
      return this.twist('neck_01', axis, PULL.neck * pull)
    }
    const s = part.at(-1)
    if (part.startsWith('arm')) {
      // Close the elbow further the way it is already bent. A straight arm
      // has no such way, so lift it.
      a.subVectors(this.at(`lowerarm_${s}`, b), this.at(`upperarm_${s}`, a)).normalize()
      b.subVectors(this.at(`hand_${s}`, c), b).normalize()
      if (axis.crossVectors(a, b).length() < 0.2) axis.crossVectors(b, a.set(0, 1, 0))
      if (axis.lengthSq() < 1e-6) return
      axis.normalize()
      this.twist(`lowerarm_${s}`, axis, PULL.elbow * pull)
      return this.twist(`hand_${s}`, axis, PULL.wrist * pull)
    }
    if (this.stiff.has(part)) {
      a.subVectors(this.at(`foot_${s}`, a), this.at(`thigh_${s}`, b)).normalize()
      if (axis.crossVectors(a, b.set(0, 1, 0)).lengthSq() > 1e-6) this.twist(`thigh_${s}`, axis.normalize(), PULL.hop * pull)
      return
    }
    left.subVectors(this.at('thigh_l', a), this.at('thigh_r', b)).normalize()
    front.crossVectors(left, a.subVectors(this.at('spine_03', a), this.at('pelvis', b))).normalize()
    // On its back a body draws the knee up and drags the heel. On its face
    // the hip has nowhere to go, and the boot kicks up off the tiles.
    const hip = PULL.hip * pull * THREE.MathUtils.smoothstep(front.y, -0.5, 0.1)
    if (hip) this.twist(`thigh_${s}`, left, -hip)
    this.twist(`calf_${s}`, left, Math.max(2 * hip, PULL.knee * pull))
  }

  /** Full strength if it stays out of the floor and the walls, else half or none. */
  private fit(part: Part, floor: number): number {
    if (part === 'head') return 1
    const s = part.at(-1)
    const joints = part.startsWith('arm') ? [`hand_${s}`] : [`calf_${s}`, `foot_${s}`, ...this.bones.has(`ball_${s}`) ? [`ball_${s}`] : []]
    const lay = joints.map(name => this.at(name, a).y)
    const clear = (pull: number) => {
      this.bend(part, pull)
      const ok = joints.every((name, i) => {
        const { x, y, z } = this.at(name, a)
        return y >= Math.min(lay[i] - SINK, floor + REST) &&
          !SOLIDS.some(o => x > o.x0 && x < o.x1 && y > o.y0 && y < o.y1 && z > o.z0 && z < o.z1)
      })
      this.restore()
      return ok
    }
    if (clear(0.5) && clear(1)) return 1
    if (part.startsWith('leg')) {
      this.stiff.add(part)
      if (clear(0.5) && clear(1)) return 1
      this.stiff.delete(part)
    }
    return clear(0.5) ? 0.5 : 0
  }

  draw() {
    this.restore()
    if (!this.jerks?.length || !this.root.visible) return
    throePose(this.jerks, this.time, this.pulls)
    for (const part of PARTS) {
      const pull = this.pulls[part] * (this.room[part] ?? 0)
      if (Math.abs(pull) > 1e-3) this.bend(part, pull)
    }
  }

  restore() {
    if (!this.kept.size) return
    for (const [bone, rest] of this.kept) bone.quaternion.copy(rest)
    for (const bone of this.kept.keys()) bone.updateWorldMatrix(false, true)
    this.kept.clear()
  }
}

/** The dead do not always lie still. Once the ragdoll has let go of a body its
 * nerves fire for a second or two: a leg kicks, a hand closes, the head rolls.
 * Now and then one stirs again long after it looked finished. */
export function registerBodycamModule({ register }: BodycamAPI): void {
  const morgue = new Map<Entry, Corpse>()
  register({
    order: 25, // after the zombies have moved, before the contact shadows are drawn
    onUpdate(dt, { player, zombies }) {
      for (const entry of zombies) {
        let corpse = morgue.get(entry)
        if (!corpse) morgue.set(entry, corpse = new Corpse(entry.root))
        if (!corpse.rigged) continue
        if (entry.alive || !entry.root.visible) corpse.rouse()
        else corpse.update(dt, player.position.y, Math.random)
      }
      for (const [entry, corpse] of morgue) {
        if (zombies.includes(entry)) continue
        corpse.restore()
        morgue.delete(entry)
      }
    },
    onBeforeRender() { for (const corpse of morgue.values()) corpse.draw() },
    onAfterRender() { for (const corpse of morgue.values()) corpse.restore() },
    dispose() {
      for (const corpse of morgue.values()) corpse.restore()
      morgue.clear()
    },
  })
}
