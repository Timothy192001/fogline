// Holdfast: the survivor you play, in third person (genre plan C1). Same controls as Fogline: FpsPlayer moves,
// this body follows it and the camera sits over the shoulder. Placeholder body: a Fogline recipe until the modern
// Forge recipes arrive (Step C14).
import * as THREE from 'three'
import { modelUrl } from './recruits.ts'
import { loadCharacter, type Character } from '../../engine/character.ts'
import { Body } from '../../engine/body.ts'
import { playStride, strideFor, footToGround } from '../../engine/gait.ts'
import { posture } from '../../engine/posture.ts'
import { poseHands, reach } from '../../engine/hands.ts'
import type { FpsPlayer } from '../../engine/fps.ts'
import type { Tracker } from '../../genre/track.ts'
import type { Box } from '../../engine/collide.ts'
import { clearShare } from './plan.ts'
import { buildGun, type GunModel } from '../../game/guns.ts'
import { rifleReady } from '../../game/poses.ts'
import { buildPack, wearPack } from '../../engine/pack.ts'
import { MODERN_GUNS, type ModernGunId } from './arms.ts'
import { LowPose } from '../../engine/lowpose.ts'
import { WwMover, movesUrl, movesOn } from '../../engine/wwmoves.ts'

/** Free a body's geometries, materials and textures (the Tracker would do it on leaving; this is for a swap). */
export function disposeTree(o: THREE.Object3D): void {
  o.traverse((n) => {
    const m = n as THREE.Mesh
    m.geometry?.dispose()
    const sk = n as THREE.SkinnedMesh
    if (sk.isSkinnedMesh && sk.skeleton) sk.skeleton.dispose() // its bone texture lives on the GPU
    for (const mat of ([] as THREE.Material[]).concat((m.material as THREE.Material | THREE.Material[] | undefined) ?? [])) {
      for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose()
      mat.dispose()
    }
  })
}

/** Tim: the over-the-shoulder camera (m), its field of view, and which body you wear. */
export const SURVIVOR = { camBack: 1.95, camRight: 0.74, camUp: 1.66, fov: 58, /* night look: close over the right shoulder, the body low on the left (the mood reference's framing) */ model: 'eras/modern/models/mod_rb_surv_man' /* Realism stage 14: Rocketbox (MIT) */, portraitBack: 1.65, portraitRight: 0.2, /** an upright phone sees more round you */ portraitFov: 66, /** standing still, turn to face where you look once it is this far round (radians) */ turnAt: 0.7 /* Realism stage 15 (B6): closer, lower, the survivor to one side */ }

/** Ridgeway's ground is flat (roads 1 cm up). */
const FLAT = (): number => 0.012
const _look = new THREE.Vector3()
const _gf = new THREE.Vector3(), _gd = new THREE.Vector3(), _gu = new THREE.Vector3()
const _ik = { sl: new THREE.Vector3(), sr: new THREE.Vector3(), mid: new THREE.Vector3(), now: new THREE.Vector3(), tr: new THREE.Vector3(), tl: new THREE.Vector3(), pole: new THREE.Vector3(), rt: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0) }
/** Tim: the aiming hold (m, along the aim / to the body's right / up, from between the shoulders). Handgun: both hands
 *  meet out in front; rifle: the grip hand by the right shoulder, the other hand out on the fore-end. Poles: which way
 *  the elbows point (out to the side and down). */
export const AIM_HOLD = {
  pistol: { out: 0.5, right: 0.02, up: -0.06, leftOff: [-0.05, -0.03] as [number, number], pole: [0.75, -1] as [number, number] },
  rifle: { out: 0.2, right: 0.16, up: -0.04, fore: 0.42, foreUp: -0.04, poleR: [0.9, -0.9] as [number, number], poleL: [-0.45, -1] as [number, number] },
}
const _g1 = new THREE.Vector3(), _g2 = new THREE.Vector3(), _g3 = new THREE.Vector3(), _gz = new THREE.Vector3(), _gq = new THREE.Quaternion()

export class Survivor {
  c: Character | null = null
  body: Body | null = null
  heading = 0
  /** Crouch, prone and slide, posed by hand (no clips for them). */
  private low = new LowPose()
  /** WW moves: the WW2 rifleman's motion on this body (null until loaded, or not ready: the old strides). */
  mover: WwMover | null = null

  model = ''
  /** Face this way (aiming, shooting) instead of where you walk; null: face where you walk. */
  face: number | null = null
  /** Seconds a one-off clip (a swing) still owns the body. */
  private busy = 0
  /** Standing still and turning to face where you look (until it's square on). */
  private squaring = false

  /** Realism stage 15 (A6): the gun in your hands (townfight.ts sets which), its model, and whether it is a long gun. */
  gunId: ModernGunId | null = null
  private pack: THREE.Object3D | null = null // Realism stage 15 (A7.5)
  private gun: { id: ModernGunId; m: GunModel; long: boolean } | null = null
  private aimK = 0
  private t: Tracker | null = null

  /** Play a one-off clip (a melee swing) for `secs`. */
  act(clip: string, secs: number, speed = 1): void { if (!this.body) return; this.body.playOnce(clip, 0.08, speed); this.busy = secs }

  /** The right hand's place in the world (the muzzle flash starts here). */
  hand(out: THREE.Vector3): THREE.Vector3 {
    const b = this.c?.bones.get('hand_r')
    return b ? b.getWorldPosition(out) : out.copy(this.c?.root.position ?? out).setY(1.3)
  }

  async load(t: Tracker, scene: THREE.Object3D, model = SURVIVOR.model): Promise<void> {
    this.t = t
    const c = await loadCharacter(modelUrl(model), { lod: false, moves: movesOn() ? movesUrl() : undefined })
    t.track(c.root)
    if (this.c) { const old = this.c.root; old.removeFromParent(); disposeTree(old) } // play as someone else: the old body goes
    scene.add(c.root)
    this.model = model
    this.c = c
    this.body = new Body(c)
    this.body.play('Idle_Loop', 0)
    this.mover = new WwMover(this.body)
    if (!this.mover.ready) this.mover = null
    if (!this.pack) { this.pack = buildPack(); t.track(this.pack) }
    scene.add(this.pack)
  }

  update(dt: number, p: FpsPlayer): void {
    if (!this.c || !this.body) return
    this.c.root.position.copy(p.pos)
    const moving = p.speed > 0.3
    // prone or sliding: the body lines up with the camera (crawling sideways would roll the body over)
    // standing still, the body squares up to where you look once you look far enough round (your back stays to the camera)
    const lookYaw = p.yaw + Math.PI
    const off = Math.abs(Math.atan2(Math.sin(lookYaw - this.heading), Math.cos(lookYaw - this.heading)))
    if (moving || off < 0.05) this.squaring = false
    else if (off > SURVIVOR.turnAt) this.squaring = true
    const want = p.proning || p.sliding ? lookYaw : this.face ?? (moving ? Math.atan2(p.move.vx, p.move.vz) : this.squaring ? lookYaw : this.heading)
    let d = want - this.heading
    d = Math.atan2(Math.sin(d), Math.cos(d))
    this.heading += d * Math.min(1, dt * (this.face !== null ? 16 : 9))
    this.c.root.rotation.y = this.heading
    this.busy = Math.max(0, this.busy - dt)
    const s = p.sliding ? null : p.proning && p.speed > 0.2 ? { clip: 'Walk_Loop', ts: 1.2 } : strideFor(p.speed, p.sprinting)
    const mv = this.mover
    if (this.busy > 0) { /* the swing plays out */ }
    else if (mv) mv.update(dt, p, this.heading) // WW moves: the rifleman's walk, jog, crouch, prone, crawl and jump
    else if (s) playStride(this.body, s.clip, 0.2, s.ts)
    else this.body.play('Idle_Loop', 0.25)
    this.body.update(dt)
    if (mv && this.busy <= 0) {
      // the arms: a long gun is carried the rifleman's way; empty hands or a handgun swing as before, in step
      const standing = mv.state === 'Idle' || mv.state === 'Walk' || mv.state === 'Sprint' || mv.state === 'CrouchIdle' || mv.state === 'CrouchWalk'
      const own = standing && !(this.gunId && this.gun?.long) ? (s && (mv.state === 'Walk' || mv.state === 'Sprint' || mv.state === 'CrouchWalk') ? s.clip : 'Idle_Loop') : null
      mv.armLayer(dt, own)
    }
    this.low.update(this.c.model, dt, p, !!mv && this.busy <= 0)
    // Realism stage 15 (A3-A6): weight shift, lean and bank, breath that follows effort, the head looks where the
    // camera looks, hanging arms rest in (posture.ts; it does the breathing)
    const cp = THREE.MathUtils.clamp(p.pitch, -0.9, 0.7)
    _look.set(-Math.sin(p.yaw) * Math.cos(cp), Math.sin(cp), -Math.cos(p.yaw) * Math.cos(cp))
    posture(this.body, dt, { speed: p.speed, yaw: this.heading, look: _look, lookDir: true, armsFree: this.busy <= 0 && !this.gunId })
    footToGround(this.body, FLAT) // Realism stage 15 (A2): toes roll instead of going through the floor
    this.holdGun(dt, _look)
    if (this.pack) wearPack(this.pack, this.body) // Realism stage 15 (A7.5): the pack rides the back
    // Realism stage 15 (A1 hands): fists in a swing, the right hand round a grip and the left ready when aiming,
    // half-closed running, a loose natural curl otherwise (the clips clench both hands all the time)
    const held = this.gun && this.busy <= 0
    const right = this.busy > 0 ? 'fist' : held ? 'trigger' : s && p.speed > 2.4 ? 'loose' : 'relaxed'
    const left = this.busy > 0 ? 'fist' : held ? (this.gun!.long ? 'grip' : this.aimK > 0.5 ? 'grip' : 'relaxed') : s && p.speed > 2.4 ? 'loose' : 'relaxed'
    poseHands(this.body, dt, 0, left, right)
  }

  /**
   * Realism stage 15 (A6, arms): carry the gun. Aiming (or just fired): both hands bring it up along the aim, a long
   * gun to the shoulder, a handgun out in front in two hands. Otherwise a long gun is carried low across the body in
   * both hands, a handgun hangs in the right hand. The model is the Fogline gun the modern one is built on.
   */
  private holdGun(dt: number, look: THREE.Vector3): void {
    const c = this.c, b = this.body
    if (!c || !b) return
    if (this.gun && this.gun.id !== this.gunId) { const g = this.gun.m.root; g.removeFromParent(); disposeTree(g); this.gun = null }
    if (!this.gun && this.gunId && c.root.parent) {
      const base = MODERN_GUNS[this.gunId].base
      const m = buildGun(base)
      m.root.traverse((o) => { o.castShadow = true; o.frustumCulled = false })
      m.root.matrixAutoUpdate = false
      c.root.parent.add(m.root)
      this.t?.track(m.root)
      this.gun = { id: this.gunId, m, long: base !== 'pistol' && base !== 'semi' }
    }
    const g = this.gun
    if (!g) return
    g.m.root.visible = this.busy <= 0
    if (this.busy > 0) return
    this.aimK += ((this.face !== null ? 1 : 0) - this.aimK) * Math.min(1, dt * 10)
    const fwd = _gf.set(Math.sin(this.heading), 0, Math.cos(this.heading))
    // where the muzzle points: the aim when up, low and ahead when carried
    _gd.copy(fwd).multiplyScalar(0.75).add(_gu.set(0, -0.65, 0)).normalize().lerp(look, this.aimK).normalize()
    const hr = c.bones.get('hand_r'), hl = c.bones.get('hand_l')
    if (!hr || !hl) return
    if (g.long) rifleReady(b, _gd, 0.25) // carried; aimed below
    if (this.aimK > 0.02) this.aimArms(b, _gd, g.long, this.aimK)
    c.model.updateMatrixWorld(true)
    // the gun: grip in the right hand, pointing at the left hand (long) or along the aim / the forearm (handgun)
    const a = hr.getWorldPosition(_g1)
    const dir = _g2
    if (g.long) { hl.getWorldPosition(dir).sub(a); if (dir.lengthSq() < 1e-4) dir.copy(_gd); dir.normalize() }
    else if (this.aimK > 0.5) dir.copy(_gd)
    else dir.copy(fwd).multiplyScalar(0.55).add(_gu.set(0, -0.83, 0)).normalize().lerp(_gd, this.aimK).normalize() // low ready: muzzle ahead and down
    const root = g.m.root
    _gq.setFromUnitVectors(_gz.set(0, 0, -1), dir)
    // keep the gun upright (sights up) about its own axis
    root.quaternion.copy(_gq)
    root.position.copy(a).sub(_g3.copy(g.m.gripR).applyQuaternion(_gq))
    root.updateMatrix()
    root.matrixWorld.copy(root.matrix)
    root.traverse((o) => { if (o !== root) o.updateMatrixWorld(true) })
  }

  /**
   * Aiming: the hands put where a gun is held (two-bone reach, engine/hands.ts), the elbows pushed out and down,
   * eased in from wherever the hands were by `k`. Replaces turning each bone along a direction, which folded the
   * elbows in across the chest and jumped as the aim moved.
   */
  private aimArms(b: Body, aim: THREE.Vector3, long: boolean, k: number): void {
    const L = b.bone('upperarm_l'), R = b.bone('upperarm_r'), hl = b.bone('hand_l'), hr = b.bone('hand_r')
    if (!L || !R || !hl || !hr) return
    const I = _ik
    L.getWorldPosition(I.sl); R.getWorldPosition(I.sr)
    I.mid.copy(I.sl).add(I.sr).multiplyScalar(0.5)
    I.rt.crossVectors(aim, I.up)
    if (I.rt.lengthSq() < 1e-6) I.rt.subVectors(I.sr, I.sl)
    I.rt.normalize() // the aim's right
    if (long) {
      const A = AIM_HOLD.rifle
      I.tr.copy(I.mid).addScaledVector(aim, A.out).addScaledVector(I.rt, A.right).addScaledVector(I.up, A.up)
      I.tl.copy(I.tr).addScaledVector(aim, A.fore).addScaledVector(I.up, A.foreUp)
      reach(b, 'r', I.now.copy(hr.getWorldPosition(I.now)).lerp(I.tr, k), I.pole.copy(I.rt).multiplyScalar(A.poleR[0]).addScaledVector(I.up, A.poleR[1]))
      reach(b, 'l', I.now.copy(hl.getWorldPosition(I.now)).lerp(I.tl, k), I.pole.copy(I.rt).multiplyScalar(A.poleL[0]).addScaledVector(I.up, A.poleL[1]))
    } else {
      const A = AIM_HOLD.pistol
      I.tr.copy(I.mid).addScaledVector(aim, A.out).addScaledVector(I.rt, A.right).addScaledVector(I.up, A.up)
      I.tl.copy(I.tr).addScaledVector(I.rt, A.leftOff[0]).addScaledVector(I.up, A.leftOff[1])
      reach(b, 'r', I.now.copy(hr.getWorldPosition(I.now)).lerp(I.tr, k), I.pole.copy(I.rt).multiplyScalar(A.pole[0]).addScaledVector(I.up, A.pole[1]))
      reach(b, 'l', I.now.copy(hl.getWorldPosition(I.now)).lerp(I.tl, k), I.pole.copy(I.rt).multiplyScalar(-A.pole[0]).addScaledVector(I.up, A.pole[1]))
    }
  }

  /** Place the camera behind the shoulder; `blockers` (walls) pull it in so it never ends up inside one. */
  camera(cam: THREE.PerspectiveCamera, p: FpsPlayer, blockers: readonly Box[] = []): void {
    const yaw = p.yaw, pitch = THREE.MathUtils.clamp(p.pitch, -0.9, 0.7)
    const back = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw))
    const pivot = new THREE.Vector3(p.pos.x, p.pos.y + SURVIVOR.camUp + LowPose.camDrop(p), p.pos.z)
    const portrait = cam.aspect < 1 // a phone held upright sees little to the sides: pull back, nearer the middle
    const want = new THREE.Vector3().copy(pivot).addScaledVector(back, portrait ? SURVIVOR.portraitBack : SURVIVOR.camBack).addScaledVector(right, portrait ? SURVIVOR.portraitRight : SURVIVOR.camRight)
    const k = clearShare(pivot, want, blockers)
    cam.position.copy(pivot).lerp(want, k)
    if (cam.position.y < 0.3) cam.position.y = 0.3
    cam.rotation.order = 'YXZ'
    cam.rotation.set(pitch, yaw, 0)
    const fov = portrait ? SURVIVOR.portraitFov : SURVIVOR.fov
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix() }
  }
}

