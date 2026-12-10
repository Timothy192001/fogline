// Third-person view (Tim, 10 Dec: "it can be third person ... keep the movement"): the player is a
// soldier you see from behind the right shoulder, like the reference video, instead of a pair of arms.
// Movement physics stay in fps.ts (Elemental Bastions' move.ts); this file draws the body, holds
// the gun in its hands and places the camera:
//  - camera: over the right shoulder, pulled in and narrowed when aiming, kept out of trench walls,
//    sandbag piles and the ground (it marches out from the body and stops before anything solid);
//  - body: walk / jog / sprint clips matched to the ground speed (feet don't slide), cross-faded,
//    turned toward where you run, or toward the aim while aiming / shooting / reloading, with a lean
//    into speed changes and turns (Elemental's controller lean);
//  - gun: the held gun's model sits in the right hand and lies along the line to the left hand; the
//    arms are bent onto it (poses.ts rifleReady), raised to the shoulder when aiming.
// Characters chat file.
import * as THREE from 'three'
import { fitFov } from './orient.ts'
import { loadCharacter, setDetail, type Character } from './character.ts'
import { Body } from './body.ts'
import { floorAt, type Walkable } from './collide.ts'
import type { FpsPlayer } from './fps.ts'
import { buildGun, type GunId, type GunModel } from '../game/guns.ts'
import { dress } from '../game/gear.ts'

export const TPS = {
  /** Camera distance behind the shoulder (m): normal, aiming. */
  dist: 2.15,
  aimDist: 1.05,
  /** Sideways offset to the right (m): normal, aiming. */
  shoulder: 0.58,
  aimShoulder: 0.6,
  /** Camera pivot above the feet (m) is the eye height minus this. */
  drop: 0.12,
  /** Field of view (degrees): normal, aiming. */
  fov: 62,
  aimFov: 46,
  /** Keep this far (m) from walls and the ground. */
  pad: 0.16,
  /** How fast the camera moves back out after something pushed it in (per second). */
  outRate: 2.5,
  /** Body turning speed (per second, eased). */
  turn: 10,
  /** Clip ground speeds (m/s at timeScale 1) for the matched stride. */
  walkClip: 1.45,
  jogClip: 3.4,
  sprintClip: 5.6,
  /** Seconds the body keeps facing the aim after a shot. */
  holdAim: 1.4,
  /** Camera heights to try above the shoulder when the spot behind is blocked (m). */
  lifts: [0, 0.45, 0.9],
  /** While aiming, the body turns this far (radians) from the aim, left shoulder forward, like a rifleman. */
  stance: 0.45,
}

const UP = new THREE.Vector3(0, 1, 0)

export interface HeldState {
  aiming: boolean
  firing: boolean
  reloading: boolean
  gun: GunId
}

export class ThirdPerson {
  /** Off with ?fp in the address (the old first-person view, for comparison). */
  readonly on = !new URLSearchParams(location.search).has('fp')
  c: Character | null = null
  private body: Body | null = null
  private guns = new Map<GunId, GunModel>()
  private gunId: GunId = 'rifle'
  private bodyYaw = Math.PI
  private camT = 1
  private aimHold = 0
  private aimK = 0
  private lean = new THREE.Vector2()
  private lastV = new THREE.Vector2()
  private lastYaw = Math.PI
  private v = new THREE.Vector3()
  private v2 = new THREE.Vector3()
  private aim = new THREE.Vector3()
  private v3 = new THREE.Vector3()
  private lift = 0

  constructor(private scene: THREE.Scene, private world: Walkable, private player: FpsPlayer) {}

  async load(url = 'models/soldier_1.json'): Promise<void> {
    if (!this.on) return
    const c = await loadCharacter(url, { lod: false })
    dress(c, c.meta.gear ?? {})
    setDetail(c, 'high')
    this.c = c
    this.body = new Body(c)
    this.body.play('Idle_Loop')
    this.scene.add(c.root)
    for (const id of ['rifle', 'pistol', 'mg'] as GunId[]) {
      const g = buildGun(id)
      if (g.parts.clip) g.parts.clip.visible = id !== 'rifle' // the rifle's stripper clip only shows while reloading
      g.root.visible = id === 'rifle'
      g.root.traverse((o) => { o.castShadow = true })
      this.scene.add(g.root)
      this.guns.set(id, g)
    }
  }

  /** World position of the held gun's muzzle (for the flash and smoke). */
  muzzle(out: THREE.Vector3): THREE.Vector3 {
    const g = this.guns.get(this.gunId)
    if (!g) return out.copy(this.player.pos).setY(this.player.pos.y + 1.4)
    return g.root.localToWorld(out.copy(g.muzzle))
  }

  /** Place the body, the gun and the camera. Call instead of player.applyCamera. */
  update(dt: number, cam: THREE.PerspectiveCamera, held: HeldState, adsK: number): void {
    const p = this.player
    // ----- camera -----
    this.aimK += ((held.aiming ? 1 : 0) - this.aimK) * Math.min(1, dt * 10)
    const k = Math.max(this.aimK, adsK * 0.8)
    const fov = THREE.MathUtils.lerp(TPS.fov, TPS.aimFov, k)
    p.applyCamera(cam, fitFov(fov, cam.aspect)) // rotation with recoil and shake; position is replaced below
    const pivot = this.v.copy(p.pos)
    pivot.y += p.eyeHeight - TPS.drop
    const fwd = this.v2.set(0, 0, -1).applyQuaternion(cam.quaternion)
    const right = new THREE.Vector3(Math.cos(p.yaw), 0, -Math.sin(p.yaw))
    const dist = THREE.MathUtils.lerp(TPS.dist, TPS.aimDist, k)
    const side = THREE.MathUtils.lerp(TPS.shoulder, TPS.aimShoulder, k)
    // in a narrow trench the spot behind the shoulder is often inside the back wall: then try the
    // camera higher up (looking down over the shoulder, as a camera crane would) and keep whichever
    // gets furthest back; a higher spot must win clearly, so the camera doesn't hop about
    let best = -1, bestLift = 0
    for (const lift of TPS.lifts) {
      const w = this.v3.copy(pivot).addScaledVector(right, side).addScaledVector(fwd, -dist)
      w.y += lift
      const f = this.clearTo(pivot, w) - lift * 0.15
      if (f > best + 0.08) { best = f; bestLift = lift }
    }
    this.lift += (bestLift - this.lift) * Math.min(1, dt * 4)
    const camWant = pivot.clone().addScaledVector(right, side).addScaledVector(fwd, -dist)
    camWant.y += this.lift
    const free = this.clearTo(pivot, camWant)
    this.camT = free < this.camT ? free : Math.min(free, this.camT + dt * TPS.outRate)
    cam.position.copy(pivot).lerp(camWant, this.camT)
    if (this.lift > 0.01) cam.lookAt(this.v3.copy(pivot).addScaledVector(right, side * 0.5).addScaledVector(fwd, 6))

    // ----- body -----
    const c = this.c, b = this.body
    if (!c || !b) return
    c.root.position.copy(p.pos)
    const vx = p.move.vx, vz = p.move.vz
    const speed = p.move.grounded ? Math.hypot(vx, vz) : 0
    if (held.firing || held.reloading || held.aiming) this.aimHold = TPS.holdAim
    this.aimHold -= dt
    const faceAim = this.aimHold > 0 || speed < 0.3
    // the model faces +z; the player looks along -z at yaw 0
    let want = faceAim ? p.yaw + Math.PI + (this.aimHold > 0 && speed < 1.5 ? TPS.stance : 0) : Math.atan2(vx, vz)
    if (!faceAim && speed < 0.3) want = this.bodyYaw
    let d = want - this.bodyYaw
    d = Math.atan2(Math.sin(d), Math.cos(d))
    this.bodyYaw += d * Math.min(1, dt * TPS.turn)
    c.root.rotation.y = this.bodyYaw

    // locomotion clip matched to the speed (no sliding feet)
    if (speed < 0.25) b.play('Idle_Loop', 0.3)
    else if (p.sprinting && speed > 4.2) b.play('Sprint_Loop', 0.25, speed / TPS.sprintClip)
    else if (speed > 2.4) b.play('Jog_Fwd_Loop', 0.25, speed / TPS.jogClip)
    else b.play('Walk_Loop', 0.25, Math.max(0.6, speed / TPS.walkClip))
    // backing away while facing the aim: play the walk backwards
    if (faceAim && speed > 0.25) {
      const fx = Math.sin(this.bodyYaw), fz = Math.cos(this.bodyYaw)
      const along = (vx * fx + vz * fz) / speed
      const a = b.action(b.current)
      if (a) a.timeScale = Math.abs(a.timeScale) * (along < -0.3 ? -1 : 1)
    }
    b.update(dt)

    // lean into speed changes and turns (Elemental's controller lean), on the model under the root
    const acc = (Math.hypot(vx, vz) - this.lastV.length()) / Math.max(dt, 1e-3)
    let turn = this.bodyYaw - this.lastYaw
    turn = Math.atan2(Math.sin(turn), Math.cos(turn)) / Math.max(dt, 1e-3)
    this.lastV.set(vx, vz)
    this.lastYaw = this.bodyYaw
    const wantPitch = THREE.MathUtils.clamp(acc * 0.012 + speed * 0.012, -0.12, 0.16)
    const wantRoll = THREE.MathUtils.clamp(-turn * speed * 0.02, -0.14, 0.14)
    this.lean.x += (wantPitch - this.lean.x) * Math.min(1, dt * 6)
    this.lean.y += (wantRoll - this.lean.y) * Math.min(1, dt * 6)
    c.model.rotation.x = this.lean.x
    c.model.rotation.z = this.lean.y
    // crouch: sink the body a little (no crouch clip in the set)
    c.model.position.y += ((p.crouching ? -0.32 : 0) - c.model.position.y) * Math.min(1, dt * 10)
    c.model.updateMatrixWorld(true)

    // arms on the gun (two-bone reach to hand targets): butt in the right shoulder when aiming or
    // shooting, low ready when walking, across the chest at a sprint, tipped up to reload
    this.holdGun(b, fwd, held, p.sprinting && speed > 3)
    // the head follows the camera's look
    b.aim('neck_01', 'Head', new THREE.Vector3(fwd.x * 0.35, 1, fwd.z * 0.35).normalize(), 0.5)
    this.placeGun(held.gun)
    // hide the body when the camera is pushed right into it (backed against a wall)
    const near = cam.position.distanceTo(pivot) < 0.45
    for (const m of c.detail.high) m.visible = !near && !m.userData.hidden
    const g = this.guns.get(this.gunId)
    if (g) g.root.visible = !near // and the gun with it, or it floats on its own
  }

  /** Where the hands go for each way of holding the gun; then the arms reach for them. */
  private holdGun(b: Body, look: THREE.Vector3, held: HeldState, sprint: boolean): void {
    const c = b.c
    const F = this.hF.set(Math.sin(this.bodyYaw), 0, Math.cos(this.bodyYaw))
    const R = this.hR.crossVectors(F, UP).normalize() // the body's right (model faces +z)
    const sh = c.bones.get('upperarm_r')!.getWorldPosition(this.hS)
    const chest = c.bones.get('spine_03')!.getWorldPosition(this.hC)
    const along = this.aim
    const hr = this.hA, hl = this.hB
    if (this.aimHold > 0 && !held.reloading && !sprint) {
      // shouldered: the gun lies along the look line through the right shoulder pocket
      along.copy(look).normalize()
      const butt = this.hD.copy(sh).addScaledVector(R, -0.07).addScaledVector(UP, 0.02)
      hr.copy(butt).addScaledVector(along, 0.2).addScaledVector(UP, -0.06)
      hl.copy(butt).addScaledVector(along, 0.52).addScaledVector(UP, -0.06).addScaledVector(R, -0.02)
    } else if (sprint) {
      // port arms: across the chest, muzzle up by the left shoulder
      along.copy(F).multiplyScalar(0.35).addScaledVector(UP, 0.75).addScaledVector(R, -0.55).normalize()
      hr.copy(chest).addScaledVector(F, 0.24).addScaledVector(R, 0.12).addScaledVector(UP, -0.2)
      hl.copy(hr).addScaledVector(along, 0.38)
    } else {
      // low ready (or reloading: tipped up in front of the chest)
      const tip = held.reloading ? 0.35 : -0.55
      along.copy(F).addScaledVector(UP, tip).addScaledVector(R, -0.12).normalize()
      hr.copy(chest).addScaledVector(F, 0.2).addScaledVector(R, 0.14).addScaledVector(UP, held.reloading ? -0.12 : -0.22)
      hl.copy(hr).addScaledVector(along, 0.36)
    }
    reach(b, 'r', hr, this.hD.copy(UP).multiplyScalar(-1).addScaledVector(R, 0.7).addScaledVector(F, -0.3))
    reach(b, 'l', hl, this.hD.copy(UP).multiplyScalar(-1).addScaledVector(R, -0.7).addScaledVector(F, -0.2))
  }
  private hF = new THREE.Vector3()
  private hR = new THREE.Vector3()
  private hS = new THREE.Vector3()
  private hC = new THREE.Vector3()
  private hA = new THREE.Vector3()
  private hB = new THREE.Vector3()
  private hD = new THREE.Vector3()

  /** How far (0..1) from `a` toward `b` the camera can go before touching something solid. */
  private clearTo(a: THREE.Vector3, b: THREE.Vector3): number {
    const w = this.world
    const n = 24
    const pt = new THREE.Vector3()
    for (let i = 1; i <= n; i++) {
      const t = i / n
      pt.copy(a).lerp(b, t)
      const blocked =
        pt.x < w.minX || pt.x > w.maxX || pt.z < w.minZ || pt.z > w.maxZ ||
        // ground or trench wall within reach of the camera (sample round it)
        w.ground(pt.x, pt.z) > pt.y - TPS.pad ||
        w.ground(pt.x + TPS.pad, pt.z) > pt.y - 0.02 || w.ground(pt.x - TPS.pad, pt.z) > pt.y - 0.02 ||
        w.ground(pt.x, pt.z + TPS.pad) > pt.y - 0.02 || w.ground(pt.x, pt.z - TPS.pad) > pt.y - 0.02 ||
        floorAt(w, pt.x, pt.z, pt.y + 0.3, TPS.pad) > pt.y - 0.05
      if (blocked) return Math.max(0, (i - 1.5) / n)
    }
    return 1
  }

  /** The held gun in the right hand, lying along the line to the left hand. */
  private placeGun(id: GunId): void {
    const c = this.c
    if (!c) return
    if (id !== this.gunId) {
      this.guns.get(this.gunId)!.root.visible = false
      this.gunId = id
    }
    const g = this.guns.get(id)
    if (!g) return
    g.root.visible = true
    const hr = c.bones.get('hand_r'), hl = c.bones.get('hand_l')
    if (!hr || !hl) return
    const a = hr.getWorldPosition(new THREE.Vector3())
    const bl = hl.getWorldPosition(new THREE.Vector3())
    // grip points sit a little into the palm from the hand bones
    const dir = bl.clone().sub(a)
    const len = dir.length()
    dir.normalize()
    if (id === 'pistol' || len < 0.05) dir.copy(this.aim).normalize()
    // gun points along -z in its own space; keep it upright (no roll)
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), dir, UP)
    g.root.quaternion.setFromRotationMatrix(m)
    // put the right-hand grip on the right hand
    const grip = g.gripR.clone().applyQuaternion(g.root.quaternion)
    g.root.position.copy(a).sub(grip).addScaledVector(dir, 0.02)
    g.root.updateMatrixWorld(true)
  }
}

const _s = new THREE.Vector3(), _e = new THREE.Vector3(), _h = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3()

/**
 * Two-bone reach: bend the arm on `side` so its hand lands on `target` (world), the elbow pointing
 * toward `pole`. The bone lengths are the model's own.
 */
export function reach(b: Body, side: 'l' | 'r', target: THREE.Vector3, pole: THREE.Vector3): void {
  const up = b.bone(`upperarm_${side}`), lo = b.bone(`lowerarm_${side}`), hand = b.bone(`hand_${side}`)
  if (!up || !lo || !hand) return
  up.getWorldPosition(_s)
  lo.getWorldPosition(_e)
  hand.getWorldPosition(_h)
  const l1 = _s.distanceTo(_e), l2 = _e.distanceTo(_h)
  _d.copy(target).sub(_s)
  const d = THREE.MathUtils.clamp(_d.length(), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3)
  _d.normalize()
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a))
  // the bend direction: the pole with its part along the reach line removed
  _p.copy(pole).addScaledVector(_d, -pole.dot(_d)).normalize()
  const elbow = _e.copy(_s).addScaledVector(_d, a).addScaledVector(_p, h)
  b.aim(`upperarm_${side}`, `lowerarm_${side}`, elbow.clone().sub(_s), 1)
  const e2 = lo.getWorldPosition(new THREE.Vector3())
  b.aim(`lowerarm_${side}`, `hand_${side}`, _h.copy(_s).addScaledVector(_d, d).sub(e2), 1)
}
