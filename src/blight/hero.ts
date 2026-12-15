// The player in Thornwick, seen over the shoulder: the villager body (a Fogline stand-in until Step 28),
// walk / jog / sprint matched to the ground speed, a placeholder sword in the right hand, and one simple
// swing (Step 10). Phase F replaces the swing with directional strikes, stamina, blocks and the rest.
import * as THREE from 'three'
import { loadCharacter, type Character } from '../engine/character.ts'
import { Body } from '../engine/body.ts'
import { playStride, strideFor, breathe } from '../engine/gait.ts'
import { poseHands } from '../engine/hands.ts'
import type { FpsPlayer } from '../engine/fps.ts'
import { LowPose } from '../engine/lowpose.ts'
import { WwMover, movesUrl, movesOn } from '../engine/wwmoves.ts'
import type { Tracker } from './memory.ts'
import { wearKit, LOADOUTS } from './kit.ts'

export const HERO = {
  /** Over-the-shoulder camera: distance back, right, height of the pivot (m). */
  camBack: 2.7, camRight: 0.55, camUp: 1.62, fov: 62,
  /** The placeholder swing: clips in turn, speed, the part of the clip where the blade hurts, damage. */
  swings: [{ clip: 'Sword_Attack', from: 0.2, to: 0.62 }], swingSpeed: 1.25, damage: 52,
  /** The slash clips cut across the right half: turn the body this much (rad) while swinging so the blade crosses the aim line. */
  swingTurn: -0.2, limbFactor: 1.9,
  /** Blade: grip to tip length (m). */
  blade: 0.95,
  /** Realism stage 13: the knight's body (Step 28 cast; the knight's kit goes on in kit.ts). */
  model: 'player_man',
}

export class Hero {
  c!: Character
  body!: Body
  sword = new THREE.Group()
  /** Blade base and tip in world space (updated each frame). */
  readonly base = new THREE.Vector3()
  readonly tip = new THREE.Vector3()
  /** Last frame's blade, so a fast swing is tested along its whole sweep, not just where it is now. */
  readonly prevBase = new THREE.Vector3()
  readonly prevTip = new THREE.Vector3()
  swingT = -1
  swingLen = 1
  private swingN = 0
  /** Bodies already hit by this swing. */
  readonly struck = new Set<unknown>()
  heading = 0
  private low = new LowPose()
  /** WW moves: the WW2 rifleman's motion on the knight's legs and body, his sword arms kept (null: the old strides). */
  mover: WwMover | null = null
  ready = false

  constructor(private t: Tracker, private scene: THREE.Object3D) {}

  async load(): Promise<void> {
    this.c = await loadCharacter(`${import.meta.env.BASE_URL}blight/models/${HERO.model}.json`, { lod: false, moves: movesOn() ? movesUrl() : undefined })
    this.t.add(this.scene, this.c.root)
    wearKit(this.c, LOADOUTS.knight) // Realism stage 13 (Blighthold Step 52.5): the player is a knight
    this.body = new Body(this.c)
    this.body.play('Sword_Idle', 0)
    this.mover = new WwMover(this.body)
    if (!this.mover.ready) this.mover = null
    this.buildSword()
    this.ready = true
  }

  /** Placeholder arming sword: blade, fuller line, guard, leather grip, pommel. */
  private buildSword(): void { armWithSword(this.c, this.t, this.sword) }

  /** Start a swing if not already swinging. */
  swing(): boolean {
    if (this.swingT >= 0) return false
    const sw = HERO.swings[this.swingN++ % HERO.swings.length]
    const clip = sw.clip
    this.window = [sw.from, sw.to]
    this.body.playOnce(clip, 0.08, HERO.swingSpeed)
    const a = this.body.action(clip)
    this.swingLen = (a?.getClip().duration ?? 1) / HERO.swingSpeed
    this.swingT = 0
    this.struck.clear()
    return true
  }

  /** In the hurting part of the swing? */
  private window: [number, number] = [0, 0]
  get cutting(): boolean { return this.swingT >= 0 && this.swingT / this.swingLen > this.window[0] && this.swingT / this.swingLen < this.window[1] }

  update(dt: number, p: FpsPlayer): void {
    if (!this.ready) return
    const root = this.c.root
    root.position.copy(p.pos)
    // face where we move; face the camera's way when swinging or standing
    const moving = p.speed > 0.3
    let want = this.heading
    if (this.swingT >= 0) want = p.yaw + Math.PI + HERO.swingTurn
    else if (!moving || p.proning || p.sliding) want = p.yaw + Math.PI
    else want = Math.atan2(p.move.vx, p.move.vz)
    let d = want - this.heading
    d = Math.atan2(Math.sin(d), Math.cos(d))
    this.heading += d * Math.min(1, dt * (this.swingT >= 0 ? 14 : 9))
    root.rotation.y = this.heading
    if (this.swingT >= 0) {
      this.swingT += dt
      if (this.swingT >= this.swingLen) { this.swingT = -1; this.body.current = '' }
    }
    const s = strideFor(p.speed, p.sprinting)
    const mv = this.mover
    if (this.swingT < 0) {
      if (mv) mv.update(dt, p, this.heading) // WW moves: the rifleman's walk, jog, crouch, prone, crawl and jump
      else if (s) playStride(this.body, s.clip, 0.2, s.ts)
      else this.body.play('Sword_Idle', 0.25)
    }
    this.body.update(dt)
    if (mv && this.swingT < 0) {
      // the arms keep the sword: the sword guard standing or crouched still, the knight's own arm swing walking
      const st = mv.state
      const arms = st === 'Idle' || st === 'CrouchIdle' ? 'Sword_Idle' : (st === 'Walk' || st === 'Sprint' || st === 'CrouchWalk') && s ? s.clip : null
      mv.armLayer(dt, arms)
    }
    this.low.update(this.c.model, dt, p, !!mv && this.swingT < 0)
    if (this.swingT < 0 && !mv) breathe(this.body, dt)
    poseHands(this.body, dt, 2, 'relaxed', 'grip')
    this.sword.updateMatrixWorld(true)
    this.prevBase.copy(this.base); this.prevTip.copy(this.tip)
    this.base.set(0, 0.22, 0).applyMatrix4(this.sword.matrixWorld)
    this.tip.set(0, HERO.blade + 0.02, 0).applyMatrix4(this.sword.matrixWorld)
  }

  /** Stand still in the sword idle with the grip closed (the Close-up Bench). */
  pose(dt: number): void {
    if (!this.ready) return
    this.body.play('Sword_Idle', 0)
    this.body.update(dt)
    poseHands(this.body, dt, 2, 'relaxed', 'grip')
  }

  /** Over-the-shoulder camera. */
  camera(cam: THREE.PerspectiveCamera, p: FpsPlayer): void {
    const yaw = p.yaw, pitch = THREE.MathUtils.clamp(p.pitch, -0.9, 0.7)
    const back = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw))
    const pivot = new THREE.Vector3(p.pos.x, p.pos.y + HERO.camUp + LowPose.camDrop(p), p.pos.z)
    cam.position.copy(pivot).addScaledVector(back, HERO.camBack).addScaledVector(right, HERO.camRight)
    if (cam.position.y < 0.3) cam.position.y = 0.3
    cam.rotation.order = 'YXZ'
    cam.rotation.set(pitch, yaw, 0)
    if (Math.abs(cam.fov - HERO.fov) > 0.01) { cam.fov = HERO.fov; cam.updateProjectionMatrix() }
  }
}

/**
 * Put a placeholder arming sword (blade, guard, leather grip, pommel) in a forge body's right fist: the grip across
 * the fist, blade out past the index knuckle (Character Forge's attachKatana), worked out from the body's own hand
 * bones in the bind pose so it fits any forge body. Used by the hero and the Watch (watch.ts).
 */
export function armWithSword(c: Character, t: Tracker, sword = new THREE.Group()): THREE.Group {
  const steel = new THREE.MeshStandardMaterial({ color: 0xc8ccd0, metalness: 1, roughness: 0.3 })
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.045, HERO.blade - 0.2, 0.007), steel)
  blade.position.y = 0.2 + (HERO.blade - 0.2) / 2 + 0.02
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.022, 0.03), steel); guard.position.y = 0.2
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.017, 0.12, 10), new THREE.MeshStandardMaterial({ color: 0x3a2516, roughness: 0.7 })); grip.position.y = 0.13
  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 10), steel); pommel.position.y = 0.06
  sword.add(blade, guard, grip, pommel)
  sword.traverse((o) => { o.castShadow = true })
  const root = c.root, hand = c.bones.get('hand_r')!
  root.updateMatrixWorld(true)
  const inv = new THREE.Matrix4().copy(hand.matrixWorld).invert()
  const at = (n: string) => new THREE.Vector3().setFromMatrixPosition(c.bones.get(n)!.matrixWorld).applyMatrix4(inv)
  const across = at('index_01_r').sub(at('pinky_01_r')).normalize()
  const gripAt = at('index_01_r').add(at('pinky_01_r')).multiplyScalar(0.5).lerp(new THREE.Vector3(), 0.35)
  const handScale = new THREE.Vector3().setFromMatrixScale(hand.matrixWorld).x || 1
  const holder = new THREE.Group()
  holder.add(sword)
  sword.position.set(0, -0.13, 0) // the grip's middle sits in the fist
  holder.position.copy(gripAt)
  holder.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), across)
  holder.scale.setScalar(1 / handScale)
  hand.add(holder)
  t.track(holder)
  return sword
}
