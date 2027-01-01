// Shared by the asylum and trench casts. Only the animation and hit volumes
// live here. Each scene owns its navigation, lighting and ragdoll contacts.
import * as THREE from 'three'
import { Body } from '../../engine/body.ts'
import type { Character } from '../../engine/character.ts'
import { poseHands, reach, turnHand } from '../../engine/hands.ts'
import { Charge } from './chargeRig.ts'
import { StumbleRig } from './stumbleRig.ts'
import { swipeArc, type Capsule, type Part, type Zombie } from './zombieBrain.ts'
import { soleLift, soleSamples } from './zombieSoles.ts'

/** Bones at the ends of each capsule. The head's runs on past its bone. */
export const BODY: [from: string, to: string, radius: number, part: Part][] = [
  ['neck_01', 'Head', 0.13, 'head'],
  ['pelvis', 'spine_03', 0.165, 'torso'],
  ...(['l', 'r'] as const).flatMap((s): [string, string, number, Part][] => [
    ['upperarm', 'lowerarm', 0.06, 'limb'], ['lowerarm', 'hand', 0.055, 'limb'],
    ['thigh', 'calf', 0.095, 'limb'], ['calf', 'foot', 0.07, 'limb'],
  ].map(([a, b, r, p]) => [`${a}_${s}`, `${b}_${s}`, r, p] as [string, string, number, Part])),
]

const v = new THREE.Vector3(), w = new THREE.Vector3(), axis = new THREE.Vector3()
const side = new THREE.Vector3(), pole = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0)

export class ZombiePose {
  readonly body: Body
  private readonly soles: { mesh: THREE.SkinnedMesh; samples: number[] }[]
  private readonly charge: Charge
  private flinch = 0
  private readonly recoil = new THREE.Vector3()
  private spun = 0
  /** How far it is into a grab, 0 to 1. */
  private grab = 0
  private twitch = 0
  private readonly stumble = new StumbleRig()
  private twitchTo = 0
  private twitchIn = 0
  private readonly crook: number

  constructor(private readonly character: Character, mind: Zombie) {
    this.body = new Body(character)
    this.crook = 0.26 * mind.random() - 0.13
    this.charge = new Charge(mind.pace)
    const { detail } = character
    this.soles = detail[detail.level].map(mesh => ({ mesh, samples: soleSamples(mesh.geometry.attributes.position) }))
  }

  reset() {
    this.flinch = this.grab = 0
  }

  capsules(): Capsule[] {
    const { root, bones } = this.character
    root.updateWorldMatrix(true, true)
    return BODY.map(([from, to, radius, part]) => {
      bones.get(from)!.getWorldPosition(v)
      bones.get(to)!.getWorldPosition(w)
      if (part === 'head') w.addScaledVector(axis.subVectors(w, v).normalize(), 0.09)
      return { a: v.toArray(), b: w.toArray(), radius, part }
    })
  }

  flinchFrom(mind: Zombie, at: THREE.Vector3, dx: number, dz: number) {
    this.flinch = 1
    this.recoil.set(dz, 0, -dx)
    // A hit off the centre line turns the shoulders with it.
    const { x, z } = mind
    this.spun = THREE.MathUtils.clamp(((at.x - x) * dz - (at.z - z) * dx) * 9, -1, 1)
  }

  update(mind: Zombie, dt: number, lens: THREE.Vector3, distance: number,
    contacts: readonly { root: THREE.Object3D; alive: boolean }[], floor: number) {
    const { body } = this
    if (mind.mode === 'sprint') body.play('Sprint_Loop', 0.16, 0.35 + mind.speed * 0.19)
    // It rears up out of its hunch. Every zombie clip stoops below a chest camera's
    // sight at this range. The arms are grapple()'s.
    else if (mind.mode === 'claw') body.play('Idle_Loop', 0.22, 1.6)
    else if (mind.mode === 'shamble') body.play('Zombie_Walk_Fwd_Loop', 0.22, Math.max(0.25, mind.speed * 1.05))
    else body.play('Zombie_Idle_Loop', mind.mode === 'stagger' ? 0.08 : 0.25, mind.mode === 'lurk' ? 0.5 : 1.3)
    body.update(dt)

    // Body.update refreshed the skeleton and the inverse bind transform.
    // Mesh-local Y excludes last frame's lift. Keep the floor origin on
    // the root for AI, footsteps and ragdolls, moving only the posed model.
    let low = Infinity
    for (const { mesh, samples } of this.soles) {
      for (const index of samples) low = Math.min(low, mesh.getVertexPosition(index, v).y)
    }
    const { model } = this.character
    const sprint = body.action('Sprint_Loop')
    model.position.y = soleLift(low * model.scale.y, sprint?.isRunning() ? sprint.getEffectiveWeight() : 0)

    const calm = mind.mode === 'lurk'
    // The neck jerks to a new angle and holds it.
    this.twitchIn -= dt
    if (this.twitchIn <= 0) {
      this.twitchIn = (calm ? 1.6 : 0.22) + 1.1 * mind.random()
      this.twitchTo = (mind.random() * 2 - 1) * (calm ? 0.25 : 0.55)
    }
    this.twitch += (this.twitchTo - this.twitch) * (1 - Math.exp(-30 * dt))
    axis.set(Math.sin(mind.heading), 0, Math.cos(mind.heading))
    // Each one carries itself crooked, and sways over the bad leg.
    body.twist('spine_02', axis, this.crook + (mind.mode === 'shamble' ? 0.09 * Math.sin(mind.limp) : 0))
    body.twist('neck_01', axis, this.twitch - this.crook)
    if (mind.mode === 'sprint') body.twist('spine_01', v.set(axis.z, 0, -axis.x), 0.22) // head down, falling forward
    this.stumble.update(body, mind, contacts, floor, dt)

    // Turn the face first. The neck inherits the shoulders' share of the yaw.
    if (Math.abs(mind.turnLead) > 0.001) {
      const up = v.set(0, 1, 0)
      body.twist('spine_02', up, 0.4 * mind.turnLead)
      body.twist('neck_01', up, 0.6 * mind.turnLead)
    }

    this.grapple(mind, lens, dt)

    if (this.flinch > 0) {
      const jolt = this.flinch ** 2
      body.twist('spine_01', this.recoil, 0.3 * jolt)
      body.twist('spine_03', this.recoil, 0.4 * jolt)
      body.twist('spine_02', v.set(0, 1, 0), 0.65 * jolt * this.spun)
      body.twist('neck_01', this.recoil, -0.5 * jolt) // the head is left behind
      this.flinch = Math.max(0, this.flinch - dt * 3.2)
    }
    this.charge.pose(body, mind.mode === 'sprint', mind.heading, distance, dt)
  }

  /** Leans its face into the lens and swipes across it, one arm then the other. */
  private grapple(mind: Zombie, lens: THREE.Vector3, dt: number) {
    const { body } = this
    const on = mind.mode === 'claw'
    this.grab += ((on ? 1 : 0) - this.grab) * (1 - Math.exp(-(on ? 11 : 7) * dt))
    const near = lens.distanceTo(this.character.root.position)
    poseHands(body, dt, near, on ? 'grab' : 'relaxed')
    if (this.grab < 0.02) return
    const { out, up: height, weight } = swipeArc(mind.swipe)
    side.set(-axis.z, 0, axis.x) // its right
    body.twist('spine_01', side, -this.grab * (0.15 + 0.1 * Math.max(0, weight)))
    body.twist('spine_02', up, this.grab * 0.3 * weight * mind.arm)
    body.twist('neck_01', side, this.grab * 0.12) // eyes stay on the player
    for (const arm of [1, -1] as const) {
      const s = arm > 0 ? 'r' : 'l', swiping = arm === mind.arm
      const shoulder = body.bone(`upperarm_${s}`), elbow = body.bone(`lowerarm_${s}`), hand = body.bone(`hand_${s}`)
      if (!shoulder || !elbow || !hand) continue
      // The idle hand hangs on at the shoulder strap, clear of the lens.
      v.copy(lens).addScaledVector(axis, -0.19)
        .addScaledVector(side, arm * (swiping ? out : 0.2)).addScaledVector(up, swiping ? height : -0.1)
      hand.getWorldPosition(w)
      v.lerpVectors(w, v, this.grab)
      // Bend the arm where it is already bent, then ease the elbow out and down.
      elbow.getWorldPosition(pole).sub(shoulder.getWorldPosition(w)).normalize().multiplyScalar(1 - this.grab)
        .addScaledVector(side, 0.7 * arm * this.grab).addScaledVector(up, -0.6 * this.grab)
      reach(body, s, v, pole)
      if (this.grab > 0.5) turnHand(body, s, v.copy(axis).addScaledVector(up, 0.7).normalize(), pole.copy(up).multiplyScalar(-0.7).add(axis).normalize())
    }
  }
}
