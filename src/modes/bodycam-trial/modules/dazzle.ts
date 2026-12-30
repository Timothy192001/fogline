import * as THREE from 'three'
import { Body } from '../../../engine/body.ts'
import type { Character } from '../../../engine/character.ts'
import { Hands, reach, turnHand } from '../../../engine/hands.ts'
import { aliasBones } from '../../../engine/rigmap.ts'
import { DAZZLE, advanceShield, dazzled, lowered, shieldPose, type Lamp } from '../dazzle.ts'
import type { BodycamAPI, BodycamState } from '../registry.ts'

type Entry = BodycamState['zombies'][number]

const LAMPS = ['Body flashlight', 'Partner flashlight']
const FINGERS = ['index', 'middle', 'ring', 'pinky', 'thumb'].flatMap(f => [1, 2, 3].map(j => `${f}_0${j}`))
const NEEDED = ['spine_02', 'neck_01', 'Head', ...['l', 'r'].flatMap(s => ['upperarm', 'lowerarm', 'hand'].map(b => `${b}_${s}`))]

const UP = new THREE.Vector3(0, 1, 0)
const eyes = new THREE.Vector3(), ahead = new THREE.Vector3(), side = new THREE.Vector3(), light = new THREE.Vector3()
const v = new THREE.Vector3(), w = new THREE.Vector3(), posed = new THREE.Quaternion()

/** One zombie's skeleton. The arm is drawn up and then taken straight back
 * off, so the hitboxes, the clips and the ragdoll never see it. */
class Dazzled {
  private readonly shield = lowered()
  private readonly body: Body
  private readonly hands: Hands
  private readonly spine: THREE.Bone[]
  private readonly arms: Record<'l' | 'r', THREE.Bone[]>
  private readonly kept = new Map<THREE.Bone, THREE.Quaternion>()
  private readonly last = new THREE.Vector3()
  private speed = 0
  private lamp: Lamp | undefined

  constructor(private readonly root: THREE.Object3D, bones: Map<string, THREE.Bone>) {
    // Only for its bone helpers. The zombie's own Body plays the clips.
    this.body = new Body({ root, model: root, bones, clips: new Map() } as unknown as Character)
    this.hands = new Hands(this.body)
    this.hands.set('grab')
    const pick = (names: string[]) => names.flatMap(name => bones.get(name) ?? [])
    const arm = (s: string) => pick(['upperarm', 'lowerarm', 'hand', ...FINGERS].map(name => `${name}_${s}`))
    this.spine = pick(['spine_02', 'neck_01'])
    this.arms = { l: arm('l'), r: arm('r') }
    this.last.copy(root.position)
  }

  /** Between the eyes. The head's own joint is at the top of the neck. */
  private face() {
    ahead.set(Math.sin(this.root.rotation.y), 0, Math.cos(this.root.rotation.y))
    return this.body.bone('Head')!.getWorldPosition(eyes).addScaledVector(ahead, 0.08).addScaledVector(UP, 0.07)
  }

  update(dt: number, alive: boolean, player: THREE.Vector3, lamps: readonly Lamp[], random: () => number) {
    const { root, shield } = this
    if (dt <= 0) return
    const moved = Math.hypot(root.position.x - this.last.x, root.position.z - this.last.z)
    this.last.copy(root.position)
    if (!root.visible || moved > 1) { // stood up again somewhere else
      Object.assign(shield, lowered())
      this.speed = 0
      return
    }
    this.speed += (moved / dt - this.speed) * (1 - Math.exp(-12 * dt))
    const free = alive && this.speed < DAZZLE.run && root.position.distanceTo(player) > DAZZLE.near
    const face = this.face()
    const lamp = lamps.find(l => dazzled(face, ahead.x, ahead.z, l))
    if (lamp && !shield.up) this.lamp = lamp
    advanceShield(shield, !!lamp, free, dt, random)
  }

  draw() {
    this.restore()
    const { body, shield, lamp } = this
    if (!shield.weight || !lamp || !this.root.visible) return
    const arm = shield.arm, s = arm > 0 ? 'r' : 'l'
    const pose = shieldPose(shield), { spine, arms } = this
    for (const bone of [...spine, ...arms.l, ...arms.r]) this.kept.set(bone, bone.quaternion.clone())

    this.face()
    side.crossVectors(ahead, UP) // its right
    // Away from the light behind the raised arm, chin into the shoulder.
    body.twist('spine_02', UP, 0.5 * arm * pose.turn)
    body.twist('neck_01', UP, 0.5 * arm * pose.turn)
    body.twist('neck_01', side, -pose.duck)
    this.face()
    light.set(lamp.at.x, lamp.at.y, lamp.at.z).sub(eyes).normalize()
    v.copy(eyes).addScaledVector(light, pose.hand.lamp).addScaledVector(side, arm * pose.hand.out).addScaledVector(UP, pose.hand.up)
    // The joint is at the wrist. Hang the palm, not the wrist, before the eyes.
    v.addScaledVector(side, arm * 0.075).addScaledVector(UP, -0.045)
    reach(body, s, v, w.copy(side).multiplyScalar(arm).addScaledVector(UP, -0.45).addScaledVector(light, 0.3))
    turnHand(body, s, v.copy(side).multiplyScalar(-arm * 0.8).addScaledVector(UP, 0.6).normalize(), w.copy(light))
    this.hands.pose(0, true) // both hands, so put the other one back
    for (const bone of arms[s === 'r' ? 'l' : 'r']) bone.quaternion.copy(this.kept.get(bone)!)

    // The whole pose above is at full stretch. Take only as much as is due.
    for (const bone of [...spine, ...arms[s]]) {
      posed.copy(bone.quaternion)
      bone.quaternion.copy(this.kept.get(bone)!).slerp(posed, shield.weight)
    }
    this.root.updateWorldMatrix(true, true)
  }

  restore() {
    if (!this.kept.size) return
    for (const [bone, rest] of this.kept) bone.quaternion.copy(rest)
    this.kept.clear()
    this.root.updateWorldMatrix(true, true)
  }
}

function rig(root: THREE.Object3D) {
  const found = new Map<string, THREE.Bone>()
  root.traverse(o => { if ((o as THREE.Bone).isBone) found.set(o.name, o as THREE.Bone) })
  const bones = aliasBones(found)
  return NEEDED.every(name => bones.has(name)) ? new Dazzled(root, bones) : null
}

/** A flashlight in the eyes means something, even to these. One that is caught
 * in the beam throws an arm across its face and turns from the light, until it
 * gets used to it or breaks into a run. */
export function registerBodycamModule({ register }: BodycamAPI): void {
  const crowd = new Map<Entry, Dazzled | null>()
  register({
    order: 44, // after the zombies have moved, and the flashlights been aimed
    onUpdate(dt, { player, zombies, lights }) {
      const lamps = lights.flatMap((beam): Lamp[] => {
        if (!LAMPS.includes(beam.name) || !(beam instanceof THREE.SpotLight)) return []
        const at = beam.getWorldPosition(new THREE.Vector3()) // the partner's hangs off a torch
        const way = beam.target.getWorldPosition(new THREE.Vector3()).sub(at).normalize()
        return [{ at, way, on: beam.visible && beam.intensity > 1 }]
      })
      for (const entry of zombies) {
        if (!crowd.has(entry)) crowd.set(entry, rig(entry.root))
        crowd.get(entry)?.update(dt, entry.alive, player.position, lamps, Math.random)
      }
      for (const [entry, zombie] of crowd) {
        if (zombies.includes(entry)) continue
        zombie?.restore()
        crowd.delete(entry)
      }
    },
    onBeforeRender() { for (const zombie of crowd.values()) zombie?.draw() },
    onAfterRender() { for (const zombie of crowd.values()) zombie?.restore() },
    dispose() {
      for (const zombie of crowd.values()) zombie?.restore()
      crowd.clear()
    },
  })
}
