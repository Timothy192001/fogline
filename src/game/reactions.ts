// Hit reactions and death falls for the zombies and the squad (Sound chat, agreed with the Main and
// Characters chats; walking gait and idle stay in gait.ts / poses.ts).
//  - every hit: the upper body bends away from the shot on a spring (overshoots, settles), the body is
//    knocked back a little and the walk stalls for a moment (a stagger). Rifles push harder than
//    pistols; the tank barely notices. An arm hit spins the shoulders; a leg hit buckles the knee.
//  - deaths fall the way the bullet was going: hit from the front they go over backwards (the violent
//    knock-back fall for a heavy hit, the slower death otherwise), turning up to 70 degrees toward the
//    shot as they go; hit from behind they pitch forward onto their faces.
// Everything is added on top of whatever the clips and poses did this frame (call update() last).
import * as THREE from 'three'
import type { Body } from '../engine/body.ts'

/** Tuning, all in one place. */
/** How close (m) a zombie must be for its feet to be planted on the ground (gait.ts IK), by quality tier:
 *  the IK roughly doubles a near zombie's update cost, so medium phones do it only up close, low not at all.
 *  game.ts points `tier` at the perf governor. */
export const FEET = {
  range: { high: 25, medium: 14, low: 0 } as Record<'high' | 'medium' | 'low', number>,
  tier: (): 'high' | 'medium' | 'low' => 'high',
}

export const REACT = {
  /** Damage that counts as a full-strength hit (a rifle round in the chest is 110). */
  full: 110,
  /** Upper-body bend (radians) per full hit, the spring's stiffness and damping. */
  bend: 0.32,
  stiff: 120,
  damp: 11,
  /** Knock-back (m) per full hit, spread over this long (s). */
  push: 0.28,
  pushTime: 0.22,
  /** Walk speed right after a full hit (0..1) and how long it takes to recover (s). */
  stall: 0.15,
  recover: 0.7,
  /** Leg hit: how far the hips drop (m); arm hit: shoulder spin (radians). */
  buckle: 0.09,
  spin: 0.4,
  /** Deaths: turn toward the shot at most this far (radians) while falling, over this long (s). */
  turnMax: 1.2,
  turnTime: 0.35,
  /** A kill at or above this damage from the front uses the violent knock-back fall. */
  knockAt: 100,
  /** Forward fall (shot from behind): time to hit the ground (s). */
  toppleTime: 0.75,
}

const UP = new THREE.Vector3(0, 1, 0)
const _axis = new THREE.Vector3()

export type HitPart = string

export class HitReact {
  /** Bend: where the top of the body is pushed (world x/z, radians) and its spring speed. */
  private bx = 0
  private bz = 0
  private vx = 0
  private vz = 0
  private spinA = 0
  private spinV = 0
  private dip = 0
  private dipV = 0
  /** Knock-back still to be applied (m, world x/z) and the time left to apply it. */
  private px = 0
  private pz = 0
  private pT = 0
  private stallK = 1
  /** Death: turn of the model toward the shot (radians: now, target) and the forward topple (0..1). */
  private turn = 0
  private turnWant = 0
  private toppleT = -1
  private lastDx = 0
  private lastDz = 1
  private lastAmount = 0
  private headImpulse = 0

  /**
   * A hit landed. `dir` is the way the bullet (or blow) was travelling; `mass` 1 = a normal man,
   * bigger shrugs it off (tank 2.5); `part` decides the extra (arm spin, leg buckle).
   */
  hit(dir: THREE.Vector3, amount: number, part: HitPart, mass = 1): void {
    const h = Math.hypot(dir.x, dir.z) || 1
    const dx = dir.x / h, dz = dir.z / h
    const k = Math.min(1.4, amount / REACT.full) / mass
    this.headImpulse = part === 'head' ? 1 : 0
    this.lastDx = dx; this.lastDz = dz; this.lastAmount = amount
    // the bend spring gets a kick (velocity), so it swings out and back with one overshoot
    const kick = REACT.bend * k * Math.sqrt(REACT.stiff)
    this.vx += dx * kick
    this.vz += dz * kick
    // knock-back and stall (several quick hits add up, to a limit)
    this.px = THREE.MathUtils.clamp(this.px + dx * REACT.push * k, -0.5, 0.5)
    this.pz = THREE.MathUtils.clamp(this.pz + dz * REACT.push * k, -0.5, 0.5)
    this.pT = REACT.pushTime
    this.stallK = Math.min(this.stallK, 1 - (1 - REACT.stall) * Math.min(1, k))
    if (part.startsWith('thigh') || part.startsWith('shin') || part === 'pelvis') this.dipV -= REACT.buckle * k * Math.sqrt(REACT.stiff) * 2
    if (part.startsWith('upperarm') || part.startsWith('forearm')) this.spinV += (part.endsWith('_l') ? 1 : -1) * REACT.spin * k * Math.sqrt(REACT.stiff)
  }

  /** Walking speed factor (stagger): multiply the walk speed by this. */
  get slow(): number {
    return this.stallK
  }

  /**
   * It died from the last hit: pick the fall. `heading` is the body's facing (the model looks along +z
   * turned by heading). Plays the clip on `body`; returns nothing (the turn / topple run in update()).
   */
  fall(body: Body, heading: number): void {
    // the backwards fall goes along the model's -z; how far is that from where the bullet was going?
    const bx = -Math.sin(heading), bz = -Math.cos(heading)
    const dot = bx * this.lastDx + bz * this.lastDz
    const cross = bx * this.lastDz - bz * this.lastDx
    const angle = Math.atan2(cross, dot) // signed angle from the back-fall direction to the bullet's
    if (Math.abs(angle) < Math.PI * 0.6) {
      // from the front or the side: over backwards, twisting toward the shot
      this.turnWant = -THREE.MathUtils.clamp(angle, -REACT.turnMax, REACT.turnMax)
      if (this.lastAmount >= REACT.knockAt && Math.random() < 0.65) body.playOnce('Hit_Knockback', 0.08, 0.85 + Math.random() * 0.2)
      else body.playOnce('Death01', 0.1, 0.95 + Math.random() * 0.35)
    } else {
      // from behind: a jolt, then face down, turned a little toward where the bullet was going
      const fwd = Math.atan2(-cross, -dot)
      this.turnWant = -THREE.MathUtils.clamp(fwd, -REACT.turnMax * 0.5, REACT.turnMax * 0.5)
      body.playOnce('Hit_Chest', 0.08, 0.7)
      this.toppleT = 0
    }
  }

  /**
   * Apply this frame (after the clips, gait and poses). `root` is moved by the knock-back when
   * `canMove`; `model` (under the root) takes the death turn, the topple and the leg-hit dip unless
   * `ownModel` is false (a crawler: its own code lays the model down every frame).
   */
  update(dt: number, body: Body, root: THREE.Object3D, model: THREE.Object3D, canMove: boolean, ownModel = true): void {
    const R = REACT
    // springs
    this.vx += (-R.stiff * this.bx - R.damp * this.vx) * dt
    this.vz += (-R.stiff * this.bz - R.damp * this.vz) * dt
    this.bx += this.vx * dt
    this.bz += this.vz * dt
    this.spinV += (-R.stiff * this.spinA - R.damp * this.spinV) * dt
    this.spinA += this.spinV * dt
    this.dipV += (-R.stiff * this.dip - R.damp * this.dipV) * dt
    this.dip += this.dipV * dt
    // knock-back, spread over pushTime
    if (this.pT > 0) {
      const f = Math.min(1, dt / this.pT)
      if (canMove) { root.position.x += this.px * f; root.position.z += this.pz * f }
      this.px -= this.px * f; this.pz -= this.pz * f
      this.pT -= dt
    }
    this.stallK += (1 - this.stallK) * Math.min(1, dt / R.recover * 2.5)
    // bend the spine: lower and upper back share it, so it curves rather than hinging
    this.headImpulse *= Math.exp(-dt * 7)
    const b = Math.hypot(this.bx, this.bz)
    if (b > 1e-4) {
      _axis.set(this.bz / b, 0, -this.bx / b)
      body.twist('spine_02', _axis, b * 0.4) // spine_01 is in no clip: a twist there would pile up each frame
      body.twist('spine_03', _axis, b * 0.6)
      body.twist('neck_01', _axis, Math.min(0.38, b * (0.3 + 1.3 * this.headImpulse))) // the head lags and whips a little
    }
    if (Math.abs(this.spinA) > 1e-4) body.twist('spine_03', UP, this.spinA)
    if (!ownModel) return
    model.position.y = this.baseY
    // death turn and topple
    this.turn += (this.turnWant - this.turn) * Math.min(1, dt / R.turnTime * 3)
    model.rotation.order = 'YXZ'
    model.rotation.y = this.turn
    if (this.toppleT >= 0) {
      this.toppleT = Math.min(R.toppleTime, this.toppleT + dt)
      model.rotation.x = this.toppleK * 1.45
    }
    model.updateMatrixWorld(true)
  }

  /** The model's height from the reactions (leg-hit dip, topple lift): pass to gait.ts plantFeet as baseY. */
  get baseY(): number {
    return Math.min(0, this.dip) + (this.toppleT >= 0 ? this.toppleK * 0.16 : 0)
  }

  /** Forward-fall progress 0..1, accelerating like a falling body. */
  private get toppleK(): number {
    const t = Math.max(0, this.toppleT) / REACT.toppleTime
    return t * t
  }

  /** New life (pooled zombies, revived soldiers): straighten up. */
  reset(model: THREE.Object3D): void {
    this.headImpulse = 0
    this.bx = this.bz = this.vx = this.vz = this.spinA = this.spinV = this.dip = this.dipV = 0
    this.px = this.pz = this.pT = 0
    this.stallK = 1
    this.turn = this.turnWant = 0
    this.toppleT = -1
    model.rotation.y = 0
  }
}
