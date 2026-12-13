// The player in Thornwick, seen over the shoulder: the villager body (a Fogline stand-in until Step 28),
// walk / jog / sprint matched to the ground speed, a placeholder sword in the right hand, and one simple
// swing (Step 10). Phase F replaces the swing with directional strikes, stamina, blocks and the rest.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { loadCharacter, type Character } from '../engine/character.ts'
import { Body } from '../engine/body.ts'
import { playStride, strideFor, breathe } from '../engine/gait.ts'
import { poseHands } from '../engine/hands.ts'
import type { FpsPlayer } from '../engine/fps.ts'
import type { Tracker } from './memory.ts'
import { Holding } from './hold.ts'
import { loadoutById, type Loadout } from './weapons.ts'
import { FpArms, FP } from './fparms.ts'
import type { TierName } from './tiers.ts'
import { wearKit, LOADOUTS, type Loadout as KitLoadout } from './kit.ts'

export const HERO = {
  /** Over-the-shoulder camera: distance back, right, height of the pivot (m). */
  camBack: 2.7, camRight: 0.55, camUp: 1.62, fov: 62,
  /** The placeholder swing: clips in turn, speed, the part of the clip where the blade hurts, damage. */
  swings: [{ clip: 'Sword_Attack', from: 0.2, to: 0.62 }], swingSpeed: 1.25, damage: 52,
  /** The slash clips cut across the right half: turn the body this much (rad) while swinging so the blade crosses the aim line. */
  swingTurn: -0.2, limbFactor: 1.9,
  /** Blade: grip to tip length (m) of the placeholder sword the Watch carry (`armWithSword`). */
  blade: 0.95,
  /** Realism stage 13: the knight's body (Step 28 cast; the knight's kit goes on in kit.ts). */
  model: 'player_man',
}

export class Hero {
  c!: Character
  body!: Body
  holding!: Holding
  readonly loadout: Loadout = loadoutById(typeof location !== 'undefined' ? new URLSearchParams(location.search).get('weapon') : null)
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
  ready = false

  constructor(private t: Tracker, private scene: THREE.Object3D) {}

  /** `kit`: the knight's loadout (default the Knight; null = the forge clothes). */
  async load(kit: KitLoadout | null = LOADOUTS.knight): Promise<void> {
    this.c = await loadCharacter(`${import.meta.env.BASE_URL}blight/models/${HERO.model}.json`, { lod: false })
    this.t.add(this.scene, this.c.root)
    if (kit) wearKit(this.c, kit) // Realism stage 13 (Blighthold Step 52.5): the player is a knight
    this.body = new Body(this.c)
    this.body.play('Sword_Idle', 0)
    // the loadout held (Step 34): weapons ride their hand, two-handed ones sit in a hold and both hands reach
    for (let i = 0; i < 10; i++) this.body.update(1 / 30)
    this.holding = new Holding(this.body, this.loadout)
    this.holding.attach()
    for (const w of [this.holding.main, this.holding.left]) if (w) this.t.track(w.object)
    this.ready = true
  }

  /** First person (Step 34): `?fp`; the loadout: `&weapon=sword|sword_shield|sword_torch|axe|spear|bow|crossbow`. */
  fp: FpArms | null = null
  async loadFp(tier: TierName): Promise<void> {
    this.fp = new FpArms(this.t, this.scene, this.loadout)
    await this.fp.load(tier)
    this.c.root.visible = false // the body would fill the view from inside (it still owns the moves)
  }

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
    else if (!moving) want = p.yaw + Math.PI
    else want = Math.atan2(p.move.vx, p.move.vz)
    let d = want - this.heading
    d = Math.atan2(Math.sin(d), Math.cos(d))
    this.heading += d * Math.min(1, dt * (this.swingT >= 0 ? 14 : 9))
    root.rotation.y = this.heading
    if (this.swingT >= 0) {
      this.swingT += dt
      if (this.swingT >= this.swingLen) { this.swingT = -1; this.body.current = '' }
    }
    if (this.swingT < 0) {
      const s = strideFor(p.speed, p.sprinting)
      if (s) playStride(this.body, s.clip, 0.2, s.ts)
      else this.body.play('Sword_Idle', 0.25)
    }
    this.body.update(dt)
    if (this.swingT < 0) breathe(this.body, dt)
    poseHands(this.body, dt, 2, 'relaxed', 'relaxed')
    this.holding.update()
    if (!this.fp) { this.prevBase.copy(this.base); this.prevTip.copy(this.tip); this.holding.edge(this.base, this.tip) }
  }

  /** First person: after the camera is set, the arms follow it (and the blade that hits is theirs). */
  fpUpdate(dt: number, cam: THREE.Camera, stamina = 1, health = 1): void {
    if (!this.fp) return
    this.fp.update(dt, cam, this.swingT >= 0 ? this.swingT / this.swingLen : -1, stamina, health)
    this.prevBase.copy(this.base); this.prevTip.copy(this.tip)
    this.fp.edge(this.base, this.tip)
  }

  /** Stand still in the sword idle with the grip closed (the Close-up Bench). */
  pose(dt: number): void {
    if (!this.ready) return
    this.body.play('Sword_Idle', 0)
    this.body.update(dt)
    poseHands(this.body, dt, 2, 'relaxed', 'relaxed')
    this.holding?.update()
  }

  /** Over-the-shoulder camera (or the eyes, in first person). */
  camera(cam: THREE.PerspectiveCamera, p: FpsPlayer): void {
    const yaw = p.yaw, pitch = THREE.MathUtils.clamp(p.pitch, -0.9, 0.7)
    const back = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw))
    if (this.fp) {
      cam.position.set(p.pos.x, p.pos.y + (p.crouching ? FP.eyeCrouch : FP.eye), p.pos.z)
      cam.rotation.order = 'YXZ'
      cam.rotation.set(pitch, yaw, 0)
      if (Math.abs(cam.fov - FP.fov) > 0.01) { cam.fov = FP.fov; cam.updateProjectionMatrix() }
      return
    }
    const pivot = new THREE.Vector3(p.pos.x, p.pos.y + (p.crouching ? HERO.camUp - 0.45 : HERO.camUp), p.pos.z)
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
  // Step 53: one mesh, one draw (the Watch carry five): steel blade, guard and pommel, the dark grip coloured per
  // vertex (it sits in the fist; a touch of metal on it does not show)
  const part = (g: THREE.BufferGeometry, y: number, col: number) => {
    const n = g.index ? g.toNonIndexed() : g.clone()
    g.dispose()
    n.deleteAttribute('uv'); n.translate(0, y, 0)
    const c = new THREE.Color(col), cs = new Float32Array(n.getAttribute('position').count * 3)
    for (let i = 0; i < cs.length; i += 3) c.toArray(cs, i)
    n.setAttribute('color', new THREE.BufferAttribute(cs, 3))
    return n
  }
  const parts = [
    part(new THREE.BoxGeometry(0.045, HERO.blade - 0.2, 0.007), 0.2 + (HERO.blade - 0.2) / 2 + 0.02, 0xc8ccd0),
    part(new THREE.BoxGeometry(0.2, 0.022, 0.03), 0.2, 0xc8ccd0),
    part(new THREE.CylinderGeometry(0.015, 0.017, 0.12, 10), 0.13, 0x24170e),
    part(new THREE.SphereGeometry(0.026, 12, 10), 0.06, 0xc8ccd0),
  ]
  const merged = mergeGeometries(parts)!
  for (const g of parts) g.dispose()
  sword.add(new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.9, roughness: 0.32 })))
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
