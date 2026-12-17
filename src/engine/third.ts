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
import { settings } from './settings.ts'
import { fitFov } from './orient.ts'
import { loadCharacter, setDetail, type Character } from './character.ts'
import { Body } from './body.ts'
import { playStride, plantFeet, twoBone } from './gait.ts'
import { handsOf, reach, turnHand } from './hands.ts'
import { CamFeel, easeAim } from './camfeel.ts'
import { JumpFeel } from './landing.ts'
import { floorAt, ladderAt, type Ladder, type Walkable } from './collide.ts'
import type { FpsPlayer } from './fps.ts'
import { buildGun, GUNS, type GunId, type GunModel } from '../game/guns.ts'
import type { ViewModel } from '../game/viewmodel.ts'
import { GunFx } from './gunfx.ts'
import { KICK } from '../game/viewmodel.ts'
import { dress } from '../game/gear.ts'
import { Rifleman } from './rifleman.ts'

/** The melee swing's shape, u = 0..1 (same as game/rules/melee.ts swingCurve). */
function bashCurve(u: number): number {
  if (u <= 0 || u >= 1) return 0
  if (u < 0.25) return -0.5 * Math.sin((u / 0.25) * Math.PI / 2)
  if (u < 0.42) return -0.5 + 1.5 * ((u - 0.25) / 0.17)
  return (1 - (u - 0.42) / 0.58) ** 2
}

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
  sprintClip: 6.0,
  /** Settled in the aim with a rifle: lean forward (radians), knees bend (m), the butt rides up the shoulder (m). */
  aimLean: 0.09,
  aimKnees: 0.05,
  buttLift: 0.075,
  /** Seconds the body keeps facing the aim after a shot. */
  holdAim: 1.4,
  /** Camera heights to try above the shoulder when the spot behind is blocked (m). */
  lifts: [0, 0.45, 0.9],
  /** While aiming, the body turns this far (radians) from the aim, left shoulder forward, like a rifleman. */
  stance: -0.6,
  /** Stop settle (Elemental's SETTLE): the upper body tips on with the momentum and springs back. */
  settleKick: 0.035, // radians of forward swing per m/s of running speed just before the stop
  settleStiff: 70,
  settleDamp: 7,
  /** Standing still: breath period (s) and chest swing, weight-shift period (s) and hip sway (m). */
  breath: 4.2,
  breathAmp: 0.022,
  shift: 7.5,
  shiftAmp: 0.022,
  /** Seconds standing before glancing about, and the largest glance (radians). */
  glanceAfter: 3,
  glanceMax: 0.55,
  /** Hit flinch: the upper body jolts away from the blow and springs back. Radians = base + per damage point. */
  flinchBase: 0.1,
  flinchPerDmg: 0.008,
  flinchStiff: 140,
  flinchDamp: 12,
  /** A blow this heavy (a tank's) staggers: the Hit_Chest clip owns the body this long (s). */
  staggerDmg: 25,
  staggerTime: 0.55,
  /** Standing turn: steps in place (slow walk clip) while the body is this far (radians) from its target. */
  stepTurn: 0.3,
}



const UP = new THREE.Vector3(0, 1, 0)

/** The ladders' rungs as map.ts builds them: 7 rungs rising 2.2 m from 0.1 above the floor, leaning back
 *  0.62 m; the first rung's line is 0.27 m in front of the ladder spot. Change both together. */
const LADDER = { rungs: 7, base: 0.1, rise: 2.2, z0: -0.27, run: 0.62, standOff: 0.34 }

export interface HeldState {
  aiming: boolean
  firing: boolean
  reloading: boolean
  gun: GunId
  /** Field of view when aiming this gun (Step 14: revolver a little zoom, rifle more, scope most). */
  aimFov?: number
}

/** Prone: tipped this far face down (radians), moved back (m) and lifted off the ground (m). */
export const PRONE_POSE = { tip: Math.PI / 2 - 0.08, back: 0.95, lift: 0.16 }
/** Slide: leaning back (radians), hips this low (m), feet pushed ahead (m). */
export const SLIDE_POSE = { lean: 0.5, sink: -0.55, ahead: 0.25 }

export class ThirdPerson {
  /** Over the shoulder (true) or first person (false). Starts off with ?fp in the address; setOn switches live. */
  get on(): boolean { return this._on }
  private _on = !new URLSearchParams(location.search).has('fp')

  /**
   * Switch between over the shoulder (true) and first person (false) while playing. First person hides
   * this body and its gun; game.ts then draws the view model and player.applyCamera places the camera
   * (both already check .on every frame). The view model makes its own case-ejection sound again.
   */
  setOn(on: boolean): void {
    if (on === this._on) return
    this._on = on
    this.showBody()
    if (!on && this.gunState) this.gunState.ejectSound = true
    if (on) { this.seenShots = this.seenEjects = this.gunState ? this.gunState.shots : 0; this.seenShotsFx = -1; this.kz = this.kzv = this.kp = this.kpv = 0 }
  }

  private showBody(): void {
    const show = this._on && !this.mounted
    if (this.c) this.c.root.visible = show
    if (this.rifleman) this.rifleman.object.visible = show
    for (const [id, g] of this.guns) g.root.visible = show && id === this.gunId
    if (!show) this.fx?.quench()
    if (this.gunState) this.gunState.drawArms = !this._on
  }
  c: Character | null = null
  /** Step 86: called when a body has been dressed (the game puts your helmet cover on it). */
  onDressed?: (c: Character) => void
  private body: Body | null = null
  private guns = new Map<GunId, GunModel>()
  private buttZ = new Map<GunId, number>()
  /** True while the gun is posed from the shoulder (placeGun then leaves it be). */
  private shouldered: GunId | null = null
  private gunId: GunId = 'rifle'
  private bodyYaw = Math.PI
  private camT = 1
  private aimHold = 0
  private aimK = 0
  /** 0..1: settled into the aim (cheek on the stock, weight forward, knees soft); eases in over ~0.15 s. */
  private weldK = 0
  /** This frame's place in the locomotion clip (0..1, one full stride) and how much it shows (0 standing, 1 at a run). */
  private gaitPhase = 0
  private gaitK = 0
  private lean = new THREE.Vector2()
  private lastV = new THREE.Vector2()
  private lastYaw = Math.PI
  private v = new THREE.Vector3()
  private v2 = new THREE.Vector3()
  private aim = new THREE.Vector3()
  private v3 = new THREE.Vector3()
  private lift = 0
  private settle = 0
  private settleV = 0
  private lastSpeed = 0
  private runSpeed = 0
  private idleK = 0
  private idleT = 0
  private clock = 0
  private glance = 0
  private glanceWant = 0
  private glanceT = 0
  private stepping = false
  private crouchY = 0
  /** Prone and slide blends 0..1 (no clips for them: the body is tipped over or back by hand). */
  private proneK = 0
  private slideK = 0
  private seenHits = 0
  private flinch = 0
  private flinchV = 0
  private flinchAxis = new THREE.Vector3(1, 0, 0)
  private staggerT = 0
  private climbK = 0
  private rungs = { hl: 0, hr: 0, fl: 0, fr: 0, set: false, fresh: true }
  private climbT = { hl: new THREE.Vector3(), hr: new THREE.Vector3(), fl: new THREE.Vector3(), fr: new THREE.Vector3() }
  /** Camera trail / bob / dip / shake (Sound chat's camfeel.ts) and jump / landing (landing.ts). */
  private feel = new CamFeel()
  private jump = new JumpFeel()
  /** The gun's state (ammo, bolt, pump, reload hands): the view model runs it, the body copies it. */
  gunState: ViewModel | null = null
  private fx: GunFx | null = null
  private seenShots = 0
  private seenEjects = 0
  // recoil springs for the body's gun: push back (m) and muzzle rise (rad)
  private kz = 0
  private kzv = 0
  private kp = 0
  private kpv = 0

  constructor(private scene: THREE.Scene, private world: Walkable, private player: FpsPlayer) {}

  /** Loads even in first person (hidden), so setOn(true) can switch to it later. */
  async load(url = 'models/eb_soldier.json', lean = false): Promise<void> {
    this.modelUrl = url
    const c = await loadCharacter(url, { lod: false })
    dress(c, c.meta.gear ?? {}); this.onDressed?.(c)
    setDetail(c, 'high')
    this.c = c
    this.body = new Body(c)
    this.body.play('Idle_Loop')
    this.scene.add(c.root)
    this.fx = new GunFx(this.scene)
    // the first-person arms: the Elemental Bastions captain's hands (finger bones, nails, knuckles) in
    // khaki wool sleeves (tools/forge/fp_arms.mjs); a copy of this soldier if they don't load
    const arms = loadCharacter('models/fp_arms.json', { lod: false }).catch(() => loadCharacter(url, { lod: false })).then((a) => { setDetail(a, 'high'); this.gunState?.useArms(a) }).catch(() => {})
    for (const id of Object.keys(GUNS) as GunId[]) {
      const g = buildGun(id)
      if (g.parts.clip) g.parts.clip.visible = GUNS[id].feed !== 'clip' // the rifle's stripper clip only shows while reloading
      if (g.parts.shell) g.parts.shell.visible = false
      g.root.visible = id === 'rifle'
      g.root.traverse((o) => { o.castShadow = true })
      // the butt end (the gun points along -z, so the butt is its furthest +z), for shouldering
      g.root.updateMatrixWorld(true)
      this.buttZ.set(id, new THREE.Box3().setFromObject(g.root).max.z)
      this.scene.add(g.root)
      this.guns.set(id, g)
    }
    this.showBody() // hidden if the game starts in first person
    if (!lean) void this.loadRifleman()
    await arms
  }

  /**
   * The WW2 rifleman (engine/rifleman.ts) becomes the body you see once he has loaded; he loads late, after Play is
   * ready, and until then (or if he can't load) the Forge soldier above shows. The Forge body keeps running unseen:
   * its bones still place the camera's aim, the gun and the hands.
   */
  rifleman: Rifleman | null = null
  private riflemanHits = 0
  private async loadRifleman(): Promise<void> {
    if (new URLSearchParams(location.search).has('norifleman')) return
    try {
      const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
      const r = await Rifleman.load(undefined, coarse || settings.quality === 'low') // phones: smaller textures (GPU memory)
      r.setLOD(coarse || settings.quality === 'low' ? 1 : 0) // phones: the half-triangle level (the camera is ~2 m away)
      this.riflemanLod = r.lod
      this.riflemanHits = this.player.hits
      this.rifleman = r
      this.scene.add(r.object)
      this.showBody()
    } catch (err) {
      console.warn('[fogline] ww2_rifleman.glb did not load; keeping the Forge soldier as your body.', err)
    }
  }
  private riflemanLod = 0
  private aimAt = new THREE.Vector3()

  /** Hide the Forge body and its held gun and draw the rifleman in their place, with the same position and facing. */
  private skin(dt: number, cam: THREE.PerspectiveCamera, held: HeldState): void {
    const r = this.rifleman, c = this.c
    if (!r || !c) return
    const p = this.player
    c.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.visible = false })
    for (const g of this.guns.values()) g.root.visible = false
    const vx = p.move.vx, vz = p.move.vz
    const speed = p.move.grounded ? Math.hypot(vx, vz) : 0
    const hurt = p.hits !== this.riflemanHits
    this.riflemanHits = p.hits
    r.update(dt, {
      pos: c.root.position, yaw: c.root.rotation.y, vx, vz, speed,
      grounded: p.move.grounded, jumped: p.move.jumped, landed: p.move.landed,
      crouching: p.crouching, proning: p.proning, sliding: p.sliding, sprinting: p.sprinting, climbing: p.climbing,
      firing: held.firing, hurt,
      aim: this.weldK * (p.proning || p.climbing ? 0 : 1),
      aimAt: cam.getWorldDirection(this.aimAt).multiplyScalar(60).add(cam.position),
    })
    // hidden when the camera is pushed right into him (backed against a wall), like the Forge body
    const eye = this.v3.copy(p.pos); eye.y += Math.max(0.5, p.eyeHeight - 0.2)
    const d = cam.position.distanceTo(eye)
    r.object.visible = d > 0.45
    const lod = d > 25 ? 2 : this.riflemanLod
    if (lod !== r.lod) r.setLOD(lod)
  }

  /** Step 77: wear another man's body (another soldier model). The guns and the first-person arms stay. */
  async setModel(url: string): Promise<void> {
    if (url === this.modelUrl) return
    this.modelUrl = url
    const c = await loadCharacter(url, { lod: false })
    if (this.modelUrl !== url) return
    dress(c, c.meta.gear ?? {}); this.onDressed?.(c)
    setDetail(c, 'high')
    if (this.c) { c.root.position.copy(this.c.root.position); c.root.rotation.copy(this.c.root.rotation); this.scene.remove(this.c.root) }
    this.c = c
    this.body = new Body(c)
    this.body.play('Idle_Loop')
    this.scene.add(c.root)
    this.showBody()
  }
  private modelUrl = 'models/eb_soldier.json'

  /** World position of the held gun's muzzle (for the flash and smoke); null in first person (the view model's). */
  muzzle(out: THREE.Vector3): THREE.Vector3 | null {
    if (!this._on) return null
    if (this.rifleman?.object.visible && this.rifleman.muzzle(out)) return out // the end of his Garand
    const g = this.guns.get(this.gunId)
    if (!g) return out.copy(this.player.pos).setY(this.player.pos.y + 1.4)
    return g.root.localToWorld(out.copy(g.muzzle))
  }

  /**
   * On a mounted gun (emplacement.ts owns that view): hide the body and the held gun, and leave the camera
   * alone, so the caller places it behind the sights. update() does nothing while this is on.
   */
  /** Melee (Step 11): time into the swing and its length; the torso drives the rifle butt round. */
  private bashT = -1
  /** Which shoulder the camera is over: 1 right, -1 left (eased). */
  private sideK = 1
  private bashLen = 0.5
  private readonly bashAxis = new THREE.Vector3()
  bash(len: number): void { this.bashT = 0; this.bashLen = len }

  setMounted(on: boolean): void {
    if (on === this.mounted) return
    this.mounted = on
    this.showBody()
  }
  private mounted = false

  /** Place the body, the gun and the camera. Call instead of player.applyCamera. */
  update(dt: number, cam: THREE.PerspectiveCamera, held: HeldState, adsK: number): void {
    if (this.mounted) return
    this.place(dt, cam, held, adsK)
    this.skin(dt, cam, held)
  }

  private place(dt: number, cam: THREE.PerspectiveCamera, held: HeldState, adsK: number): void {
    const p = this.player
    // ----- camera -----
    this.aimK += ((held.aiming ? 1 : 0) - this.aimK) * Math.min(1, dt * 14)
    const k = easeAim(Math.max(this.aimK, adsK * 0.8))
    const fov = THREE.MathUtils.lerp(TPS.fov, held.aimFov ?? TPS.aimFov, k)
    p.applyCamera(cam, fitFov(fov, cam.aspect)) // rotation with recoil and shake; position is replaced below
    const pivot = this.v.copy(p.pos)
    pivot.y += Math.max(0.6, p.eyeHeight - TPS.drop) // prone: the camera stays a little above the back
    // trail behind a run, stride bob, landing dip, shake: added before the wall test so it can't end in a wall
    pivot.add(this.feel.update(dt, { vx: p.move.vx, vz: p.move.vz, grounded: p.move.grounded, stride: p.stride, aimK: k, landDip: p.landDip, trauma: p.trauma }))
    const fwd = this.v2.set(0, 0, -1).applyQuaternion(cam.quaternion)
    const right = new THREE.Vector3(Math.cos(p.yaw), 0, -Math.sin(p.yaw))
    const dist = THREE.MathUtils.lerp(TPS.dist, TPS.aimDist, k)
    // shoulder swap (Step 14): slide across behind the head; the wall test below keeps it out of the trench walls
    this.sideK += ((settings.leftShoulder ? -1 : 1) - this.sideK) * Math.min(1, dt * 7)
    const side = THREE.MathUtils.lerp(TPS.shoulder, TPS.aimShoulder, k) * this.sideK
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
    const lad = p.climbing ? ladderAt(this.world, p.pos.x, p.pos.z, p.pos.y) : null
    if (!lad) { this.climbK = 0; this.rungs.set = false; this.rungs.fresh = true }
    const vx = p.move.vx, vz = p.move.vz
    const speed = p.move.grounded ? Math.hypot(vx, vz) : 0
    if (held.firing || held.reloading || held.aiming) this.aimHold = TPS.holdAim
    this.aimHold -= dt
    const faceAim = this.aimHold > 0 || speed < 0.3 || p.proning || p.sliding
    // the model faces +z; the player looks along -z at yaw 0
    let want = faceAim ? p.yaw + Math.PI + (this.aimHold > 0 && speed < 1.5 ? TPS.stance : 0) : Math.atan2(vx, vz)
    if (!faceAim && speed < 0.3) want = this.bodyYaw
    if (lad) want = 0 // face the ladder (the back wall is +z)
    let d = want - this.bodyYaw
    d = Math.atan2(Math.sin(d), Math.cos(d))
    // standing turns are slower and stepped (below), not a spin on the spot
    const standTurn = speed < 0.25 && Math.abs(d) > 0.05
    // aiming, the body keeps right up with the camera (it used to trail it, which read as lag)
    this.bodyYaw += d * Math.min(1, dt * TPS.turn * (this.aimHold > 0 ? 1.8 : standTurn ? 0.55 : 1))
    c.root.rotation.y = this.bodyYaw

    // locomotion clip matched to the speed (no sliding feet)
    // jumping, falling and landing own the body while they play (landing.ts)
    const j = this.jump.update(dt, { grounded: p.move.grounded, jumped: p.move.jumped, landed: p.move.landed, landImpact: p.move.landImpact, speed })
    // a heavy blow staggers him (the clip plays once, then the legs pick up again)
    if (p.hits !== this.seenHits) {
      this.seenHits = p.hits
      this.onHit(p.hitDmg, p.hitFrom, !j.clip && p.move.grounded && !p.climbing)
    }
    this.staggerT -= dt
    if (this.staggerT > 0) {
      this.stepping = false
    } else if (p.sliding) {
      this.stepping = false
      b.play('Jump_Loop', 0.15) // knees up, leaning back on the slide
    } else if (p.proning) {
      this.stepping = false
      if (speed > 0.2) playStride(b, 'Walk_Loop', 0.3, Math.max(0.5, speed / TPS.walkClip) * 1.4) // the crawl
      else b.play('Idle_Loop', 0.4)
    } else if (j.clip) {
      this.stepping = false
      if (j.once) b.playOnce(j.clip, j.fade, j.speed)
      else b.play(j.clip, j.fade, j.speed)
    } else if (speed < 0.25) {
      if (Math.abs(d) > TPS.stepTurn || (this.stepping && Math.abs(d) > 0.08)) {
        this.stepping = true
        playStride(b, 'Walk_Loop', 0.2, 0.75)
      } else {
        this.stepping = false
        b.play('Idle_Loop', 0.35)
      }
    } else {
      this.stepping = false
      if (p.sprinting && speed > 4.2) playStride(b, 'Sprint_Loop', 0.25, speed / TPS.sprintClip)
      else if (speed > 2.4) playStride(b, 'Jog_Fwd_Loop', 0.25, speed / TPS.jogClip)
      else playStride(b, 'Walk_Loop', 0.25, Math.max(0.6, speed / TPS.walkClip))
    }
    // backing away while facing the aim: play the walk backwards
    if (faceAim && speed > 0.25 && !j.clip && this.staggerT <= 0) {
      const fx = Math.sin(this.bodyYaw), fz = Math.cos(this.bodyYaw)
      const along = (vx * fx + vz * fz) / speed
      const a = b.action(b.current)
      if (a) a.timeScale = Math.abs(a.timeScale) * (along < -0.3 ? -1 : 1)
    }
    b.update(dt)
    this.idle(dt, speed, held)
    // flinch spring: the torso tips away from the blow, the head a little more
    this.flinchV += (-TPS.flinchStiff * this.flinch - TPS.flinchDamp * this.flinchV) * dt
    this.flinch += this.flinchV * dt
    if (this.bashT >= 0) {
      this.bashT += dt
      const k = bashCurve(this.bashT / this.bashLen)
      if (this.bashT >= this.bashLen) this.bashT = -1
      const up = this.bashAxis.set(0, 1, 0)
      b.twist('spine_02', up, 0.55 * k)
      b.twist('spine_03', up, 0.35 * k)
      b.twist('spine_02', this.bashAxis.set(Math.cos(this.bodyYaw), 0, -Math.sin(this.bodyYaw)), 0.25 * k)
    }
    if (Math.abs(this.flinch) > 1e-3) {
      b.twist('spine_02', this.flinchAxis, this.flinch * 0.6)
      b.twist('spine_03', this.flinchAxis, this.flinch * 0.4)
      b.twist('Head', this.flinchAxis, this.flinch * 0.3)
    }

    // lean into speed changes and turns (Elemental's controller lean), on the model under the root
    const acc = (Math.hypot(vx, vz) - this.lastV.length()) / Math.max(dt, 1e-3)
    let turn = this.bodyYaw - this.lastYaw
    turn = Math.atan2(Math.sin(turn), Math.cos(turn)) / Math.max(dt, 1e-3)
    this.lastV.set(vx, vz)
    this.lastYaw = this.bodyYaw
    // the stop: a quick stop from a run swings the upper body on, then it springs back (one overshoot)
    // (the speed a moment ago: by the time the feet stop, the body has already slowed)
    if (speed < 0.25 && this.lastSpeed >= 0.25 && this.runSpeed > 1.2) this.settleV += this.runSpeed * TPS.settleKick * Math.sqrt(TPS.settleStiff)
    this.lastSpeed = speed
    this.runSpeed = Math.max(speed, this.runSpeed - dt * 2.5)
    this.settleV += (-TPS.settleStiff * this.settle - TPS.settleDamp * this.settleV) * dt
    this.settle += this.settleV * dt
    // speeding up leans into it; slowing down is the settle's job (leaning back looked like a skid)
    const longGun = GUNS[this.gunId].hold !== 'one'
    this.weldK += ((held.aiming && !held.reloading && !(p.sprinting && speed > 3) && !p.proning ? 1 : 0) - this.weldK) * Math.min(1, dt * 12)
    const wantPitch = THREE.MathUtils.clamp(Math.max(0, acc) * 0.012 + speed * 0.012, -0.12, 0.16) + TPS.aimLean * this.weldK
    const wantRoll = THREE.MathUtils.clamp(-turn * speed * 0.02, -0.14, 0.14)
    this.lean.x += (wantPitch - this.lean.x) * Math.min(1, dt * 6)
    this.lean.y += (wantRoll - this.lean.y) * Math.min(1, dt * 6)
    this.proneK += ((p.proning ? 1 : 0) - this.proneK) * Math.min(1, dt * 5)
    this.slideK += ((p.sliding ? 1 : 0) - this.slideK) * Math.min(1, dt * 12)
    // prone: tipped face down from the feet, then moved back so the chest is where the player is
    c.model.rotation.x = (this.lean.x + THREE.MathUtils.clamp(this.settle, -0.08, 0.14) + j.pitch) * (1 - this.proneK) + this.proneK * PRONE_POSE.tip - this.slideK * SLIDE_POSE.lean
    c.model.position.z = -this.proneK * PRONE_POSE.back + this.slideK * SLIDE_POSE.ahead
    c.model.rotation.z = this.lean.y + this.idleK * Math.sin((this.clock * Math.PI * 2) / TPS.shift) * 0.018
    c.model.position.x = this.idleK * Math.sin((this.clock * Math.PI * 2) / TPS.shift) * TPS.shiftAmp
    // crouch: sink the body a little (no crouch clip in the set)
    const sink = p.proning ? PRONE_POSE.lift : p.sliding ? SLIDE_POSE.sink : p.crouching ? -0.32 : -TPS.aimKnees * this.weldK
    this.crouchY += (sink - this.crouchY) * Math.min(1, dt * (p.proning ? 5 : 10))
    // feet on the ground under each one (fire step edge, duckboards, mud), hips dropping to let one reach
    const footW = p.move.grounded && !p.climbing && this.proneK < 0.1 && this.slideK < 0.1 ? 1 : 0
    plantFeet(b, (x, z) => floorAt(this.world, x, z, p.pos.y + 0.35, 0.04), p.pos.y, this.crouchY + j.sink, footW, dt)

    if (lad) {
      // on a ladder: hands and feet on the rungs, rifle slung (hidden), looking up the ladder
      this.climb(b, lad, p.pos.y, dt)
      b.aim('neck_01', 'Head', new THREE.Vector3(0, 1, 0.5).normalize(), 0.6)
      const gl = this.guns.get(this.gunId)
      if (gl) gl.root.visible = false
      for (const m of c.detail.high) m.visible = !m.userData.hidden
      this.gunEvents(dt, cam) // cases still falling keep falling
      return
    }
    // arms on the gun (two-bone reach to hand targets): butt in the right shoulder when aiming or
    // shooting, low ready when walking, across the chest at a sprint, tipped up to reload
    this.recoil(b, dt)
    {
      const a = b.action(b.current)
      const moving = /Loop$/.test(b.current) && b.current !== 'Idle_Loop' && speed > 0.5
      this.gaitPhase = a && moving ? (((a.time / a.getClip().duration) % 1) + 1) % 1 : this.gaitPhase
      this.gaitK += ((moving ? Math.min(1, speed / 5) : 0) - this.gaitK) * Math.min(1, dt * 6)
      // the shoulders swing against the hips with each stride: without it the arms, held on the gun by
      // the reach, made the upper body move as one block
      if (this.gaitK > 0.01) b.twist('spine_02', UP, Math.sin(this.gaitPhase * Math.PI * 2) * 0.09 * this.gaitK * (1 - this.weldK))
    }
    this.holdGun(b, fwd, held, p.sprinting && speed > 3)
    // prone: lift the head to look along the ground
    if (this.proneK > 0.5) b.twist('neck_01', this.bashAxis.set(Math.cos(this.bodyYaw), 0, -Math.sin(this.bodyYaw)), -0.9 * this.proneK)
    // the head follows the camera's look
    const look = this.v2.copy(fwd).applyAxisAngle(UP, this.glance)
    // settled in the aim with a rifle: the head comes forward and down onto the stock, tipped toward it
    const w = longGun ? this.weldK : 0, hR = this.hR
    b.aim('neck_01', 'Head', new THREE.Vector3(look.x * (0.35 + 0.3 * w) + hR.x * 0.32 * w, 1, look.z * (0.35 + 0.3 * w) + hR.z * 0.32 * w).normalize(), 0.5 + 0.3 * w)
    this.placeGun(held.gun)
    this.gunEvents(dt, cam)
    this.turnHands(b)
    // fingers round the gun: the right hand round the stock with the index finger on the trigger
    const hands = handsOf(b)
    hands.set('grip', 'trigger')
    hands.pose(dt)
    // hide the body when the camera is pushed right into it (backed against a wall)
    const near = cam.position.distanceTo(pivot) < 0.45
    for (const m of c.detail.high) m.visible = !near && !m.userData.hidden
    const g = this.guns.get(this.gunId)
    if (g) g.root.visible = !near // and the gun with it, or it floats on its own
  }

  /**
   * Climbing a ladder: the body stands off the rungs, each hand grips a rung near shoulder height and each
   * foot stands on one near the feet; as the body rises a hand or foot that falls too low moves up two rungs
   * (left and right take turns, so it reads as a climb). Rung spacing matches map.ts's ladders.
   */
  private climb(b: Body, lad: Ladder, y: number, dt: number): void {
    const c = this.c!
    const L = LADDER
    const rungY = (k: number) => lad.bottom + L.base + ((k + 0.5) / L.rungs) * L.rise
    const rungZ = (k: number) => lad.z + L.z0 + ((k + 0.5) / L.rungs) * L.run
    const top = L.rungs - 1
    // the body leans in, standing off the ladder at hip height
    this.climbK = Math.min(1, this.climbK + dt * 6)
    const hipK = THREE.MathUtils.clamp((y + 0.9 - lad.bottom - L.base) / L.rise, 0, 1)
    c.root.position.set(lad.x, y, lad.z + L.z0 + hipK * L.run - L.standOff)
    c.root.updateMatrixWorld(true)
    if (this.climbK < 1 && !this.rungs.set) {
      // first frame on: pick the rungs nearest the hands and feet, left and right one apart
      const near = (want: number) => Math.round(((want - lad.bottom - L.base) / L.rise) * L.rungs - 0.5)
      this.rungs.hl = THREE.MathUtils.clamp(near(y + 1.45), 0, top)
      this.rungs.hr = THREE.MathUtils.clamp(this.rungs.hl - 1, 0, top)
      this.rungs.fl = THREE.MathUtils.clamp(near(y + 0.15), 0, top)
      this.rungs.fr = THREE.MathUtils.clamp(this.rungs.fl + 1, 0, top)
      this.rungs.set = true
    }
    // a hand below its reach or a foot below the sole moves up two rungs
    if (rungY(this.rungs.hl) < y + 1.2 && this.rungs.hl + 2 <= top) this.rungs.hl += 2
    if (rungY(this.rungs.hr) < y + 1.2 && this.rungs.hr + 2 <= top) this.rungs.hr += 2
    if (rungY(this.rungs.fl) < y - 0.02 && this.rungs.fl + 2 <= top) this.rungs.fl += 2
    if (rungY(this.rungs.fr) < y - 0.02 && this.rungs.fr + 2 <= top) this.rungs.fr += 2
    const ease = Math.min(1, dt * 14)
    const want = (k: number, side: number, out: THREE.Vector3, lift: number) => out.set(lad.x + side, rungY(k) + lift, rungZ(k) - 0.03)
    this.climbT.hl.lerp(want(this.rungs.hl, 0.17, this.v3, 0.02), this.rungs.fresh ? 1 : ease)
    this.climbT.hr.lerp(want(this.rungs.hr, -0.17, this.v3, 0.02), this.rungs.fresh ? 1 : ease)
    this.climbT.fl.lerp(want(this.rungs.fl, 0.12, this.v3, 0.08), this.rungs.fresh ? 1 : ease)
    this.climbT.fr.lerp(want(this.rungs.fr, -0.12, this.v3, 0.08), this.rungs.fresh ? 1 : ease)
    this.rungs.fresh = false
    const fwdZ = new THREE.Vector3(0, 0, 1)
    // knees bend out toward the ladder, elbows down and out
    twoBone(b, 'thigh_l', 'calf_l', 'foot_l', this.climbT.fl, fwdZ)
    twoBone(b, 'thigh_r', 'calf_r', 'foot_r', this.climbT.fr, fwdZ)
    reach(b, 'l', this.climbT.hl, new THREE.Vector3(0.6, -1, -0.3))
    reach(b, 'r', this.climbT.hr, new THREE.Vector3(-0.6, -1, -0.3))
    const hands = handsOf(b)
    hands.set('grip')
    hands.pose(dt)
  }

  /** A zombie's blow: set the flinch going away from where it came from; a heavy one staggers. */
  private onHit(dmg: number, from: THREE.Vector3, canStagger: boolean): void {
    const b = this.body, c = this.c
    if (!b || !c) return
    // push direction (flat, from the zombie through the player); tip about the axis across it
    const push = this.v3.copy(c.root.position).sub(from).setY(0)
    if (push.lengthSq() < 1e-4) push.set(Math.sin(this.bodyYaw), 0, Math.cos(this.bodyYaw)).negate()
    push.normalize()
    this.flinchAxis.crossVectors(UP, push).normalize()
    this.flinchV += (TPS.flinchBase + dmg * TPS.flinchPerDmg) * Math.sqrt(TPS.flinchStiff) * 1.6
    if (canStagger && dmg >= TPS.staggerDmg) {
      this.staggerT = TPS.staggerTime
      b.playOnce('Hit_Chest', 0.08, 1.1)
    }
  }

  /**
   * Standing still (Elemental's idle): breathing in the chest, a slow weight shift side to side (applied
   * with the lean), and after a few seconds the head glances about. Off while moving, aiming or firing.
   */
  private idle(dt: number, speed: number, held: HeldState): void {
    const b = this.body
    if (!b) return
    this.clock += dt
    const calm = speed < 0.25 && !this.stepping && !held.aiming && !held.firing
    this.idleK += ((calm ? 1 : 0) - this.idleK) * Math.min(1, dt * (calm ? 1.5 : 6))
    this.idleT = calm ? this.idleT + dt : 0
    // breathing: the chest rises and the upper spine lifts a little on each breath (also while aiming, smaller)
    const breath = Math.sin((this.clock * Math.PI * 2) / TPS.breath)
    const spine = b.bone('spine_03')
    if (spine) {
      spine.rotation.x -= breath * TPS.breathAmp * (0.35 + 0.65 * this.idleK)
      spine.updateMatrixWorld(true)
    }
    // glances: now and then look somewhere else, then back
    this.glanceT -= dt
    if (this.idleT > TPS.glanceAfter && this.glanceT <= 0) {
      this.glanceWant = this.glanceWant !== 0 ? 0 : (Math.random() * 2 - 1) * TPS.glanceMax
      this.glanceT = this.glanceWant !== 0 ? 1.2 + Math.random() * 1.5 : 2.5 + Math.random() * 3
    }
    if (this.idleT <= 0) this.glanceWant = 0
    this.glance += (this.glanceWant - this.glance) * Math.min(1, dt * 3)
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
      // butt end in the pocket: the gun is posed first and the hands go to its grips, so the stock
      // can never poke out behind the back (it did when the hands sat closer than the gun's grip)
      along.copy(look).normalize()
      // a revolver is held out in both hands instead, the grip most of an arm's length along the look
      const pistol = GUNS[this.gunId].hold === 'one'
      const butt = pistol
        ? this.hD.copy(sh).addScaledVector(along, this.armLen(b, 'r') * 0.86).addScaledVector(R, -0.1).addScaledVector(UP, -0.05)
        : this.hD.copy(sh).addScaledVector(R, -0.07).addScaledVector(UP, 0.02 + TPS.buttLift * this.weldK) // the shoulder rises to bring the sights to the eye
      const g = this.guns.get(this.gunId)
      if (g) {
        g.root.quaternion.setFromRotationMatrix(this.hM.lookAt(_o, along, UP))
        // recoil: the muzzle climbs about the butt (the wrists for a revolver) and the gun is shoved back
        g.root.quaternion.premultiply(_q.setFromAxisAngle(R, this.kp))
        const local = (pistol ? this.hE.copy(g.gripR) : this.hE.set(0, g.gripR.y, this.buttZ.get(this.gunId) ?? 0.4)).applyQuaternion(g.root.quaternion)
        g.root.position.copy(butt).sub(local).addScaledVector(along, -this.kz)
        g.root.updateMatrixWorld(true)
        this.gunHands(g, hr, hl)
        // the fore-end can be past the left arm's reach: slide that hand back along the stock
        const ls = c.bones.get('upperarm_l')!.getWorldPosition(this.hE)
        const arm = this.armLen(b, 'l') * 0.97
        for (let i = 0; i < 8 && hl.distanceTo(ls) > arm && hl.distanceTo(hr) > 0.2; i++) hl.addScaledVector(along, -0.03)
        this.shouldered = this.gunId
      }
    } else if (held.reloading && !sprint && this.guns.get(this.gunId)) {
      // reloading: the gun tipped up in front of the chest, and the hands do what the view model's do
      // (work the bolt, push clips or shells in, swap the pan)
      const g = this.guns.get(this.gunId)!
      along.copy(F).addScaledVector(UP, 0.32).addScaledVector(R, -0.12).normalize()
      g.root.quaternion.setFromRotationMatrix(this.hM.lookAt(_o, along, UP))
      g.root.quaternion.multiply(_q.setFromAxisAngle(this.hE.set(0, 0, 1), 0.35)) // rolled to show the action
      const want = this.hD.copy(chest).addScaledVector(F, 0.24).addScaledVector(R, 0.1).addScaledVector(UP, -0.16)
      g.root.position.copy(want).sub(this.hE.copy(g.gripR).applyQuaternion(g.root.quaternion))
      g.root.updateMatrixWorld(true)
      this.gunHands(g, hr, hl)
      this.shouldered = this.gunId
    } else if (sprint) {
      // port arms: across the chest, muzzle up by the left shoulder
      along.copy(F).multiplyScalar(0.35).addScaledVector(UP, 0.75).addScaledVector(R, -0.55).normalize()
      hr.copy(chest).addScaledVector(F, 0.24).addScaledVector(R, 0.12).addScaledVector(UP, -0.2)
      hl.copy(hr).addScaledVector(along, 0.38)
      this.bob(hr, hl, R, 1)
    } else {
      // low ready
      const tip = held.reloading ? 0.35 : -0.55
      along.copy(F).addScaledVector(UP, tip).addScaledVector(R, -0.12).normalize()
      hr.copy(chest).addScaledVector(F, 0.2).addScaledVector(R, 0.14).addScaledVector(UP, held.reloading ? -0.12 : -0.22)
      hl.copy(hr).addScaledVector(along, 0.36)
      this.bob(hr, hl, R, 0.6)
    }
    reach(b, 'r', hr, this.hD.copy(UP).multiplyScalar(-1).addScaledVector(R, 0.7).addScaledVector(F, -0.3))
    reach(b, 'l', hl, this.hD.copy(UP).multiplyScalar(-1).addScaledVector(R, -0.7).addScaledVector(F, -0.2))
  }
  /** The carried gun rides the stride: it bounces twice a stride (each footfall) and sways side to side once. */
  private bob(hr: THREE.Vector3, hl: THREE.Vector3, R: THREE.Vector3, amt: number): void {
    const k = this.gaitK * amt, ph = this.gaitPhase * Math.PI * 2
    const up = -Math.abs(Math.sin(ph)) * 0.035 * k + 0.012 * k, side = Math.sin(ph) * 0.03 * k
    for (const h of [hr, hl]) h.addScaledVector(UP, up).addScaledVector(R, side)
    hl.addScaledVector(UP, Math.cos(ph) * 0.015 * k) // the muzzle end nods a little behind the butt
  }
  /** The hands' places on a posed gun: the view model's (on the bolt, the pump, a clip) or the grips. */
  private gunHands(g: GunModel, hr: THREE.Vector3, hl: THREE.Vector3): void {
    const vm = this.gunState
    const same = vm && vm.gun.id === this.gunId
    g.root.localToWorld(hr.copy(same ? vm.gunHandR : g.gripR))
    g.root.localToWorld(hl.copy(same && vm.gunHandLOn ? vm.gunHandL : g.gripL))
    // the support hand's wrist sits below and left of the wood, so the fingers wrap up round it
    if (GUNS[this.gunId].hold !== 'one') hl.addScaledVector(this.hE.set(-1, 0, 0).transformDirection(g.root.matrixWorld), 0.022).addScaledVector(this.hE.set(0, -1, 0).transformDirection(g.root.matrixWorld), 0.03)
  }

  /**
   * Turn the hands to hold the gun the way people do (the arm IK only aims the forearm, so the palm used
   * to face any way): the right palm against the left of the stock's wrist with the fingers down round
   * it, the left palm up under the fore-end with the fingers forward and round its right side. A hand
   * that's off its grip (on the bolt, fetching a clip) is left as the arm put it.
   */
  private turnHands(b: Body): void {
    const g = this.guns.get(this.gunId)
    if (!g) return
    const vm = this.gunState
    const same = vm && vm.gun.id === this.gunId
    const X = this.hF.set(1, 0, 0).transformDirection(g.root.matrixWorld)
    const Y = this.hS.set(0, 1, 0).transformDirection(g.root.matrixWorld)
    const Fw = this.hC.set(0, 0, -1).transformDirection(g.root.matrixWorld)
    if (!same || vm.gunHandR.distanceTo(g.gripR) < 0.01) {
      const pistol = GUNS[this.gunId].hold === 'one'
      turnHand(b, 'r', this.hA.copy(Y).multiplyScalar(-0.85).addScaledVector(Fw, pistol ? 0.25 : 0.45), this.hB.copy(X).negate())
    }
    if (!same || (vm.gunHandLOn && vm.gunHandL.distanceTo(g.gripL) < 0.1)) {
      turnHand(b, 'l', this.hA.copy(X).multiplyScalar(0.85).addScaledVector(Y, 0.55).addScaledVector(Fw, 0.45), this.hB.copy(Y).addScaledVector(X, -0.35))
    }
  }

  /** Recoil springs, kicked by each new shot; the shoulder rocks back with the rise. */
  private recoil(b: Body, dt: number): void {
    const vm = this.gunState
    if (vm && vm.shots !== this.seenShots) {
      // a little less than the first-person kick: the whole body takes it
      const K = KICK[vm.gun.id], v = 0.85 + Math.random() * 0.3
      for (let i = this.seenShots; i < vm.shots; i++) { this.kzv += K.back * 0.8 * v; this.kpv += K.rise * 0.75 * v }
      this.seenShots = vm.shots
    }
    const c = 2 * 0.6 * Math.sqrt(220)
    for (let i = 0; i < 2; i++) {
      const h = dt / 2
      this.kzv += (-220 * this.kz - c * this.kzv) * h; this.kz += this.kzv * h
      this.kpv += (-220 * this.kp - c * this.kpv) * h; this.kp += this.kpv * h
    }
    if (Math.abs(this.kp) > 1e-4) {
      const R = this.hR.set(Math.cos(this.bodyYaw), 0, -Math.sin(this.bodyYaw)).negate() // the body's right
      b.twist('spine_03', R, this.kp * 0.35 + this.kz * 1.5)
      b.twist('neck_01', R, -this.kp * 0.2) // the head stays on the sights
    }
  }

  /** The gun's moving parts copy the view model's; flash and thrown cases for new shots. */
  private gunEvents(dt: number, cam: THREE.Camera): void {
    const vm = this.gunState, fx = this.fx
    const g = this.guns.get(this.gunId)
    if (!vm || !fx || !g) return
    vm.ejectSound = false // gunfx.ts's landing clink instead (Sound chat)
    if (vm.gun.id === this.gunId) {
      for (const [name, part] of Object.entries(vm.held.model.parts)) {
        const to = g.parts[name]
        if (!to) continue
        to.position.copy(part.position); to.quaternion.copy(part.quaternion); to.visible = part.visible
      }
      g.root.updateMatrixWorld(true)
    }
    if (this.seenShotsFx !== vm.shots) {
      if (this.seenShotsFx >= 0 && vm.gun.id === this.gunId) fx.fire(this.gunId, g.root.localToWorld(this.hD.copy(g.muzzle)), this.hE.set(0, 0, -1).transformDirection(g.root.matrixWorld))
      this.seenShotsFx = vm.shots
    }
    if (this.seenEjects !== vm.ejects) {
      const n = Math.min(6, vm.ejects - this.seenEjects)
      for (let i = 0; i < n && vm.gun.id === this.gunId; i++) {
        const at = g.root.localToWorld(this.hD.copy(g.ejector))
        // out to the right and up, a little back, spinning
        const right = this.hE.set(1, 0, 0).transformDirection(g.root.matrixWorld)
        const vel = right.multiplyScalar(1.4 + Math.random() * 0.8)
        vel.y += 1.3 + Math.random() * 0.8
        vel.addScaledVector(this.hF.set(0, 0, 1).transformDirection(g.root.matrixWorld), 0.4 + Math.random() * 0.3)
        if (vm.ejectKind === 'pistol' && this.gunId === 'pistol') vel.set((Math.random() - 0.5) * 0.8, 0.3, (Math.random() - 0.5) * 0.8) // tipped out of the cylinder
        fx.eject(vm.ejectKind, at, vel)
      }
      this.seenEjects = vm.ejects
    }
    fx.update(dt, cam, (x, z, y) => floorAt(this.world, x, z, y, 0.02))
  }
  private seenShotsFx = -1

  private hF = new THREE.Vector3()
  private hR = new THREE.Vector3()
  private hS = new THREE.Vector3()
  private hC = new THREE.Vector3()
  private hA = new THREE.Vector3()
  private hB = new THREE.Vector3()
  private hD = new THREE.Vector3()
  private hE = new THREE.Vector3()
  private hM = new THREE.Matrix4()
  private arms: Partial<Record<'l' | 'r', number>> = {}
  /** Shoulder-to-wrist length of an arm (measured once). */
  private armLen(b: Body, side: 'l' | 'r'): number {
    const got = this.arms[side]
    if (got) return got
    const u = b.c.bones.get(`upperarm_${side}`)!.getWorldPosition(_s), l = b.c.bones.get(`lowerarm_${side}`)!.getWorldPosition(_e)
    const h = b.c.bones.get(`hand_${side}`)!.getWorldPosition(_h)
    return (this.arms[side] = u.distanceTo(l) + l.distanceTo(h))
  }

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
    const posed = this.shouldered === id
    this.shouldered = null
    if (posed) return // already posed from the shoulder in holdGun
    const hr = c.bones.get('hand_r'), hl = c.bones.get('hand_l')
    if (!hr || !hl) return
    const a = hr.getWorldPosition(new THREE.Vector3())
    const bl = hl.getWorldPosition(new THREE.Vector3())
    // grip points sit a little into the palm from the hand bones
    const dir = bl.clone().sub(a)
    const len = dir.length()
    dir.normalize()
    if (GUNS[id].hold === 'one' || len < 0.05) dir.copy(this.aim).normalize()
    // gun points along -z in its own space; keep it upright (no roll)
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), dir, UP)
    g.root.quaternion.setFromRotationMatrix(m)
    // put the right-hand grip on the right hand
    const grip = g.gripR.clone().applyQuaternion(g.root.quaternion)
    g.root.position.copy(a).sub(grip).addScaledVector(dir, 0.02)
    g.root.updateMatrixWorld(true)
  }
}

const _q = new THREE.Quaternion()
const _o = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Vector3(), _h = new THREE.Vector3()

// reach() and turnHand() moved to hands.ts (the first-person arms use them too); re-exported here
export { reach, turnHand } from './hands.ts'
