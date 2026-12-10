// What you see of yourself: two arms in wool sleeves holding the gun. Drawn in its own little scene
// on top of the world (so the gun never pokes through walls), lit to match the world.
//
// Also owns the gun "state machine": ammo, firing rate, working the bolt, reloading, swapping, and
// all the hand-made animations (no animation files: positions are eased along small timelines).
import * as THREE from 'three'
import { buildGun, caseGeometry, gunMats, GUNS, type GunDef, type GunId, type GunModel } from './guns.ts'

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))
/** 0..1 over [a, b] of t, eased. */
const seg = (t: number, a: number, b: number) => ease((t - a) / (b - a))

type State = 'ready' | 'cycle' | 'reload' | 'lower' | 'raise'

interface Held {
  def: GunDef
  model: GunModel
  ammo: number
  spare: number
}

interface Case { m: THREE.Mesh; v: THREE.Vector3; w: THREE.Vector3; t: number }

/** Events the game reacts to (sounds, real bullets). */
export interface GunEvents {
  shot(def: GunDef, muzzleCam: THREE.Vector3): void
  sound(name: string, volume?: number): void
}

// ------------------------------------------------------------------ arms
function skinMat(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: 0x86654f, roughness: 0.75 })
}
function sleeveMat(): THREE.MeshStandardMaterial {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  g.fillStyle = '#5c5638'
  g.fillRect(0, 0, 64, 64)
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? '20,18,10' : '120,112,80'},${Math.random() * 0.18})`
    g.fillRect(Math.random() * 64, Math.random() * 64, 1, 1 + Math.random() * 2)
  }
  // mud on the cuffs
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return new THREE.MeshStandardMaterial({ map: t, roughness: 1 })
}

/** A hand: palm, four fingers curled round a bar running along z, and a thumb. side: 1 right, -1 left. */
function makeHand(side: number, skin: THREE.Material): THREE.Group {
  const h = new THREE.Group()
  const palm = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), skin)
  palm.scale.set(0.015, 0.03, 0.042)
  palm.position.set(side * 0.022, -0.006, 0.006)
  h.add(palm)
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.0072, 8, 14, Math.PI * 1.15), skin)
    // the torus lies in the x/y plane: it wraps round the z axis (the gun's grip)
    f.rotation.z = side > 0 ? -Math.PI * 0.5 : Math.PI * 0.35
    f.position.set(0, 0, -0.03 + i * 0.0195)
    f.scale.setScalar(1 - Math.abs(i - 1.2) * 0.04)
    h.add(f)
  }
  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.0085, 0.032, 4, 8), skin)
  thumb.rotation.x = Math.PI / 2 - 0.4
  thumb.position.set(-side * 0.012, 0.02, -0.02)
  h.add(thumb)
  return h
}

class Arm {
  readonly hand: THREE.Group
  private fore: THREE.Mesh
  private upper: THREE.Mesh
  private elbow = new THREE.Vector3()
  private tmp = new THREE.Vector3()
  private q = new THREE.Quaternion()
  private up = new THREE.Vector3(0, 1, 0)
  constructor(scene: THREE.Scene, readonly side: number, skin: THREE.Material, wool: THREE.Material) {
    this.hand = makeHand(side, skin)
    // sleeves: unit-length tubes stretched between joints each frame (y axis = along the arm)
    const fg = new THREE.CylinderGeometry(0.031, 0.04, 1, 12, 1, false)
    fg.translate(0, 0.5, 0)
    const ug = new THREE.CylinderGeometry(0.042, 0.05, 1, 12, 1, false)
    ug.translate(0, 0.5, 0)
    this.fore = new THREE.Mesh(fg, wool)
    this.upper = new THREE.Mesh(ug, wool)
    scene.add(this.fore, this.upper)
    for (const m of [this.fore, this.upper]) m.frustumCulled = false
  }
  /** Lay the sleeves from the wrist (just behind the hand) to a shoulder off-screen. */
  pose(wrist: THREE.Vector3, shoulder: THREE.Vector3): void {
    // elbow: below and outside the middle of wrist..shoulder
    this.elbow.copy(wrist).lerp(shoulder, 0.5)
    this.elbow.x += this.side * 0.09
    this.elbow.y -= 0.12
    this.place(this.fore, wrist, this.elbow)
    this.place(this.upper, this.elbow, shoulder)
  }
  private place(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3): void {
    this.tmp.subVectors(b, a)
    const len = this.tmp.length()
    m.position.copy(a)
    m.quaternion.copy(this.q.setFromUnitVectors(this.up, this.tmp.normalize()))
    m.scale.set(1, len, 1)
  }
}

// ------------------------------------------------------------------ flash texture
function flashTexture(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  r.addColorStop(0, 'rgba(255,250,220,1)')
  r.addColorStop(0.2, 'rgba(255,200,110,0.9)')
  r.addColorStop(0.5, 'rgba(255,120,30,0.35)')
  r.addColorStop(1, 'rgba(255,80,0,0)')
  g.fillStyle = r
  g.fillRect(0, 0, 128, 128)
  // spikes
  g.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + Math.random() * 0.4
    g.strokeStyle = 'rgba(255,210,140,0.5)'
    g.lineWidth = 3 + Math.random() * 4
    g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(a) * (40 + Math.random() * 22), 64 + Math.sin(a) * (40 + Math.random() * 22)); g.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

// ------------------------------------------------------------------ the view model
export class ViewModel {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(54, 1, 0.01, 10)
  private sun = new THREE.DirectionalLight(0xc2b4a0, 1.6)
  private hemi = new THREE.HemisphereLight(0x9aa3aa, 0x4a3f33, 1.4)
  private flashLight = new THREE.PointLight(0xffb060, 0, 2.5, 1.5)
  private rig = new THREE.Group() // the moving gun holder (sway, bob, recoil, ads)
  private guns = new Map<GunId, Held>()
  private order: GunId[] = ['rifle', 'pistol']
  held!: Held
  private wantGun: GunId | null = null
  private armR: Arm
  private armL: Arm
  private flash: THREE.Mesh
  private cases: Case[] = []
  private caseGeo = { rifle: caseGeometry(true), pistol: caseGeometry(false) }
  state: State = 'ready'
  private t = 0 // time in the current state
  private cooldown = 0
  private reloadPlan = { clips: 0, toAdd: 0 }
  private adsK = 0
  private sprintK = 0
  private recoil = 0
  private recoilRot = 0
  private sway = new THREE.Vector2()
  private flashT = 1
  private time = 0
  /** Set by the game each frame. */
  aiming = false
  sprinting = false
  moving = 0
  stride = 0
  private v = new THREE.Vector3()
  private v2 = new THREE.Vector3()

  constructor(private ev: GunEvents) {
    this.scene.add(this.sun, this.sun.target, this.hemi, this.flashLight, this.rig)
    this.camera.add(this.flashLight)
    const skin = skinMat(), wool = sleeveMat()
    this.armR = new Arm(this.scene, 1, skin, wool)
    this.armL = new Arm(this.scene, -1, skin, wool)
    for (const id of ['rifle', 'pistol', 'mg'] as GunId[]) {
      const def = GUNS[id]
      const model = buildGun(id)
      model.root.visible = false
      this.rig.add(model.root)
      this.guns.set(id, { def, model, ammo: def.mag, spare: def.spare })
    }
    this.flash = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: flashTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }))
    this.flash.visible = false
    this.flash.frustumCulled = false
    this.equip('rifle')
    gunMats()
  }

  /** Give the player the machine gun (later waves). */
  unlock(id: GunId): void {
    if (!this.order.includes(id)) this.order.push(id)
  }

  private equip(id: GunId): void {
    // put every moving part back (a swap can interrupt a reload half-way)
    for (const h of this.guns.values()) {
      h.model.root.visible = false
      const P = h.model.parts
      if (P.handle) P.handle.rotation.z = 0
      if (P.bolt) P.bolt.position.z = -0.02
      if (P.clip) P.clip.visible = false
      if (P.top) P.top.rotation.x = 0
      if (P.pan) { P.pan.position.set(0, 0.04, 0); P.pan.visible = true }
    }
    this.pendingReload = false
    this.held = this.guns.get(id)!
    this.held.model.root.visible = true
    this.held.model.root.add(this.armR.hand, this.armL.hand)
    this.held.model.root.add(this.flash)
    this.flash.position.copy(this.held.model.muzzle)
  }

  get gun(): GunDef { return this.held.def }
  get ammo(): number { return this.held.ammo }
  get spare(): number { return this.held.spare }
  get busy(): boolean { return this.state !== 'ready' }
  /** 0 (hip) .. 1 (looking down the sights). */
  get ads(): number { return this.adsK }

  setEnv(env: THREE.Texture | null, sunDir: THREE.Vector3, sunColor: THREE.Color, sunI: number, hemiSky: THREE.Color, hemiGround: THREE.Color, hemiI: number): void {
    this.scene.environment = env
    this.scene.environmentIntensity = 1.0
    this.sun.color.copy(sunColor); this.sun.intensity = sunI * 0.9
    this.hemi.color.copy(hemiSky); this.hemi.groundColor.copy(hemiGround); this.hemi.intensity = hemiI
    this.sunWorld.copy(sunDir)
  }
  private sunWorld = new THREE.Vector3(0, 1, 0)

  // ---------------------------------------------------------------- controls
  trigger(pressed: boolean, held: boolean): void {
    const d = this.held.def
    if (this.state !== 'ready' || this.cooldown > 0) return
    if (!(pressed || (held && d.auto))) return
    if (this.held.ammo <= 0) {
      if (pressed) { this.ev.sound('dry'); this.reload() }
      return
    }
    this.fire()
  }

  private pendingReload = false
  reload(): void {
    const h = this.held
    if (h.ammo >= h.def.mag || h.spare <= 0) return
    // pressed while working the bolt: do it straight after
    if (this.state === 'cycle') { this.pendingReload = true; return }
    if (this.state !== 'ready') return
    this.pendingReload = false
    const toAdd = Math.min(h.def.mag - h.ammo, h.spare)
    this.reloadPlan = { clips: Math.ceil(toAdd / 5), toAdd }
    this.state = 'reload'
    this.t = 0
  }

  swap(): void {
    if (this.state === 'lower' || this.state === 'raise') return
    const i = this.order.indexOf(this.held.def.id)
    this.wantGun = this.order[(i + 1) % this.order.length]
    this.state = 'lower'
    this.t = 0
  }

  /** Between waves: spare ammo topped back up to at least the starting amount. */
  resupply(): void {
    for (const h of this.guns.values()) h.spare = Math.max(h.spare, h.def.spare)
  }

  addAmmo(id: GunId, n: number): void {
    const h = this.guns.get(id)
    if (h) h.spare += n
  }

  private fire(): void {
    const h = this.held
    h.ammo--
    this.cooldown = h.def.interval
    this.recoil = 1
    this.recoilRot = h.def.id === 'pistol' ? 1.6 : h.def.id === 'mg' ? 0.35 : 1
    this.flashT = 0
    this.flash.visible = true
    this.flash.rotation.z = Math.random() * 6.28
    const big = h.def.id === 'pistol' ? 0.16 : 0.3
    this.flash.scale.setScalar(big * (0.8 + Math.random() * 0.5))
    this.flashLight.intensity = 6
    // muzzle position in camera space for smoke / tracer
    this.flash.getWorldPosition(this.v)
    this.ev.shot(h.def, this.v.clone())
    if (h.def.id === 'rifle' && h.ammo > 0) { this.state = 'cycle'; this.t = 0 }
    else if (h.def.id === 'rifle') { this.state = 'cycle'; this.t = 0 } // still work the bolt
    if (h.def.id === 'mg') this.ejectCase(true)
  }

  private ejectCase(rifle: boolean, from?: THREE.Vector3, dir?: THREE.Vector3): void {
    const geo = rifle ? this.caseGeo.rifle : this.caseGeo.pistol
    const m = new THREE.Mesh(geo, gunMats().brass)
    m.frustumCulled = false
    const p = from ?? this.held.model.ejector
    this.held.model.root.localToWorld(m.position.copy(p))
    this.scene.add(m)
    const v = dir ? dir.clone() : new THREE.Vector3(0.9 + Math.random() * 0.4, 1.1 + Math.random() * 0.4, 0.2)
    this.cases.push({ m, v, w: new THREE.Vector3(Math.random() * 20, Math.random() * 20, Math.random() * 20), t: 0 })
    this.ev.sound('shell', 0.5)
  }

  // ---------------------------------------------------------------- per frame
  update(dt: number, lookYaw: number, lookPitch: number, cam: THREE.Camera): void {
    this.time += dt
    this.t += dt
    this.lastDt = dt
    this.cooldown = Math.max(0, this.cooldown - dt)
    const h = this.held
    const id = h.def.id
    const model = h.model
    const P = model.parts

    // sun direction in camera space (the view model camera never moves)
    this.v.copy(this.sunWorld).transformDirection(cam.matrixWorldInverse)
    this.sun.position.copy(this.v).multiplyScalar(5)

    // aiming / sprinting blends
    const canAds = this.aiming && this.state !== 'reload' && this.state !== 'lower' && this.state !== 'raise' && !this.sprinting
    this.adsK += ((canAds ? 1 : 0) - this.adsK) * Math.min(1, dt * (id === 'pistol' ? 14 : 11))
    this.sprintK += ((this.sprinting && this.state !== 'reload' ? 1 : 0) - this.sprintK) * Math.min(1, dt * 8)
    // sway lags behind the look direction
    this.sway.x += (THREE.MathUtils.clamp(-lookYaw * 1.5, -0.06, 0.06) - this.sway.x) * Math.min(1, dt * 10)
    this.sway.y += (THREE.MathUtils.clamp(-lookPitch * 1.5, -0.05, 0.05) - this.sway.y) * Math.min(1, dt * 10)
    this.recoil = Math.max(0, this.recoil - dt * 5.5)
    this.recoilRot = Math.max(0, this.recoilRot - dt * 4.5)

    // ---- base placement: hip <-> sights
    const hip = id === 'rifle' ? new THREE.Vector3(0.09, -0.105, -0.3) : id === 'pistol' ? new THREE.Vector3(0.09, -0.068, -0.3) : new THREE.Vector3(0.12, -0.15, -0.14)
    const sights = id === 'rifle' ? new THREE.Vector3(0, -model.sightY, -0.25) : id === 'pistol' ? new THREE.Vector3(0, -model.sightY, -0.26) : new THREE.Vector3(0, -model.sightY, -0.06)
    const a = this.adsK
    const pos = this.v.copy(hip).lerp(sights, a)
    const rot = new THREE.Euler(0, (1 - a) * 0.06, 0, 'YXZ')
    // breathing + walking bob (much less when aiming)
    const bobK = (1 - a * 0.85) * this.moving
    pos.x += Math.sin(this.stride * Math.PI) * 0.012 * bobK + this.sway.x * (1 - a * 0.7)
    pos.y += -Math.abs(Math.cos(this.stride * Math.PI)) * 0.01 * bobK + Math.sin(this.time * 1.6) * 0.002 * (1 - a * 0.6) + this.sway.y * (1 - a * 0.7)
    rot.z += Math.sin(this.stride * Math.PI) * 0.02 * bobK
    // sprint: gun down and across
    pos.x -= this.sprintK * 0.05; pos.y -= this.sprintK * 0.06
    rot.y += this.sprintK * 0.6; rot.x -= this.sprintK * 0.35; rot.z += this.sprintK * 0.3
    // recoil: kick back and muzzle up
    const rk = this.recoil * this.recoil
    pos.z += rk * (id === 'mg' ? 0.025 : 0.055) * (1 - a * 0.4)
    rot.x += this.recoilRot * this.recoilRot * (id === 'pistol' ? 0.22 : 0.07)
    if (id === 'mg') { pos.x += (Math.random() - 0.5) * 0.004 * this.recoil; pos.y += (Math.random() - 0.5) * 0.004 * this.recoil }

    // ---- default hand places (in gun space)
    const handR = this.v2.copy(model.gripR)
    const handL = new THREE.Vector3().copy(model.gripL)
    let showL = true

    // ---- state timelines
    if (this.state === 'cycle') {
      // work the bolt: hand to knob, lift, pull back (case flies), push, lower, hand back
      const T = 0.78, s = this.t - 0.16
      if (s > 0) {
        const u = s / T
        const lift = seg(u, 0.16, 0.28) - seg(u, 0.62, 0.72)
        const back = seg(u, 0.3, 0.44) - seg(u, 0.48, 0.6)
        P.handle.rotation.z = lift * 1.1
        P.bolt.position.z = -0.02 + back * 0.085
        const reach = seg(u, 0, 0.16) - seg(u, 0.74, 1)
        if (reach > 0) {
          const knob = this.knobLocal()
          handR.lerp(knob.add(new THREE.Vector3(0.012, -0.01, 0.0)), reach)
        }
        rot.z -= Math.sin(Math.PI * Math.min(1, u)) * 0.14
        pos.y -= Math.sin(Math.PI * Math.min(1, u)) * 0.01 * (1 - a * 0.5)
        this.cue(s, 0.16 * T, 'bolt_up')
        this.cue(s, 0.3 * T, 'bolt_back')
        if (s - dt < 0.4 * T && s >= 0.4 * T) this.ejectCase(true)
        this.cue(s, 0.48 * T, 'bolt_fwd')
        this.cue(s, 0.64 * T, 'bolt_down')
        if (u >= 1) {
          this.state = 'ready'; P.handle.rotation.z = 0; P.bolt.position.z = -0.02
          if (this.pendingReload || h.ammo === 0) this.reload()
        }
      }
    } else if (this.state === 'reload') {
      const k = this.reloadTimeline(dt, handR, handL, pos, rot)
      showL = k
    } else if (this.state === 'lower' || this.state === 'raise') {
      const d = 0.28
      const u = Math.min(1, this.t / d)
      const down = this.state === 'lower' ? seg(u, 0, 1) : 1 - seg(u, 0, 1)
      pos.y -= down * 0.3
      rot.x -= down * 0.6
      if (u >= 1) {
        if (this.state === 'lower') {
          this.equip(this.wantGun ?? 'rifle')
          this.state = 'raise'
          this.t = 0
          this.ev.sound('bolt_down', 0.4)
        } else this.state = 'ready'
      }
    }

    // ---- apply
    this.rig.position.copy(pos)
    this.rig.rotation.copy(rot)
    model.root.position.set(0, 0, 0)
    this.armR.hand.position.copy(handR)
    this.armL.hand.position.copy(handL)
    this.armL.hand.visible = showL
    // flash fades in two frames
    this.flashT += dt
    this.flash.visible = this.flashT < 0.05
    ;(this.flash.material as THREE.MeshBasicMaterial).opacity = 1 - this.flashT / 0.05
    this.flashLight.intensity = Math.max(0, 6 * (1 - this.flashT / 0.07))
    this.flash.lookAt(this.camera.position)
    // sleeves: from each wrist to a shoulder behind and below the camera
    this.scene.updateMatrixWorld()
    const wr = this.armR.hand.localToWorld(new THREE.Vector3(0, -0.012, 0.05))
    const wl = this.armL.hand.localToWorld(new THREE.Vector3(0, -0.012, 0.05))
    const shR = new THREE.Vector3(0.24, -0.32, 0.2 - this.adsK * 0.05)
    const shL = new THREE.Vector3(-0.2, -0.42, 0.2)
    this.armR.pose(wr, shR)
    if (showL) this.armL.pose(wl, shL)
    else this.armL.pose(new THREE.Vector3(-0.3, -0.7, 0), shL)

    // ---- flying cases
    for (let i = this.cases.length - 1; i >= 0; i--) {
      const c = this.cases[i]
      c.t += dt
      c.v.y -= 9.8 * dt
      c.m.position.addScaledVector(c.v, dt)
      c.m.rotation.x += c.w.x * dt; c.m.rotation.y += c.w.y * dt; c.m.rotation.z += c.w.z * dt
      if (c.t > 0.8) { this.scene.remove(c.m); this.cases.splice(i, 1) }
    }
  }

  private cue(s: number, at: number, name: string): void {
    // s is this frame's time; the previous frame was a bit earlier
    if (s >= at && s - this.lastDt < at) this.ev.sound(name)
  }
  private lastDt = 0.016

  /** The rifle bolt knob's position in gun space. */
  private knobLocal(): THREE.Vector3 {
    const knob = this.held.model.parts.handle.children[1]
    const w = knob.getWorldPosition(new THREE.Vector3())
    return this.held.model.root.worldToLocal(w)
  }

  /** Reload animations. Returns whether the left hand is on show. */
  private reloadTimeline(_dt: number, handR: THREE.Vector3, handL: THREE.Vector3, pos: THREE.Vector3, rot: THREE.Euler): boolean {
    const h = this.held
    const P = h.model.parts
    const id = h.def.id
    const t = this.t
    if (id === 'rifle') {
      // open bolt (0.5) -> clips (0.75 each) -> close bolt (0.5)
      const open = 0.55, per = 0.8, close = 0.5
      const nC = this.reloadPlan.clips
      const total = open + nC * per + close
      const tiltK = seg(t, 0, 0.3) - seg(t, total - 0.3, total)
      rot.z += tiltK * 0.45
      rot.x += tiltK * 0.12
      pos.y -= tiltK * 0.02
      pos.x -= tiltK * 0.03
      pos.z -= tiltK * 0.1
      // bolt
      const lift = seg(t, 0.12, 0.28) - seg(t, total - close + 0.25, total - close + 0.38)
      const back = seg(t, 0.28, 0.48) - seg(t, total - close + 0.05, total - close + 0.22)
      P.handle.rotation.z = lift * 1.1
      P.bolt.position.z = -0.02 + back * 0.085
      const reach = seg(t, 0, 0.12) - seg(t, total - 0.12, total)
      if (reach > 0) handR.lerp(this.knobLocal().add(new THREE.Vector3(0.012, -0.01, 0)), reach)
      this.cue(t, 0.12, 'bolt_up')
      this.cue(t, 0.28, 'bolt_back')
      this.cue(t, total - close + 0.05, 'bolt_fwd')
      this.cue(t, total - close + 0.25, 'bolt_down')
      // clips: left hand brings a clip above the receiver and thumbs the rounds down
      const clip = P.clip
      const ct = t - open
      if (ct >= 0 && ct < nC * per) {
        const k = Math.floor(ct / per)
        const u = (ct - k * per) / per
        clip.visible = u > 0.05 && u < 0.85
        const above = new THREE.Vector3(0, 0.15, -0.04)
        const seat = new THREE.Vector3(0, 0.03, -0.04)
        const push = seg(u, 0.35, 0.7)
        const inK = seg(u, 0.05, 0.35)
        clip.position.copy(above).lerp(seat, push)
        clip.position.y += (1 - inK) * 0.12
        clip.position.x -= (1 - inK) * 0.12
        handL.copy(clip.position).add(new THREE.Vector3(-0.01, 0.06, 0))
        if (u > 0.85) handL.lerp(h.model.gripL, seg(u, 0.85, 1))
        this.cue(ct - k * per, 0.4 * per, 'clip')
        // rounds go in when the clip is pushed
        if (u >= 0.7 && (ct - this.lastDt - k * per) / per < 0.7) {
          const n = Math.min(5, this.reloadPlan.toAdd)
          this.reloadPlan.toAdd -= n
          h.ammo += n
          h.spare -= n
        }
      } else clip.visible = false
      if (t >= total) { this.state = 'ready'; P.handle.rotation.z = 0; P.bolt.position.z = -0.02; clip.visible = false }
      return true
    }
    if (id === 'pistol') {
      // break open, spent cases fly out, load, snap shut
      const total = h.def.reload
      const tilt = seg(t, 0, 0.25) - seg(t, total - 0.25, total)
      rot.x += tilt * 0.45
      rot.z += tilt * 0.5
      pos.x -= tilt * 0.05
      pos.y += tilt * 0.03
      const open = seg(t, 0.25, 0.45) - seg(t, total - 0.4, total - 0.28)
      P.top.rotation.x = -open * 0.85
      this.cue(t, 0.25, 'revolver_open')
      if (t >= 0.5 && t - this.lastDt < 0.5) {
        const spent = h.def.mag - h.ammo
        for (let i = 0; i < Math.min(6, spent); i++) this.ejectCase(false, new THREE.Vector3((Math.random() - 0.5) * 0.02, 0.06, 0.04), new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.6 + Math.random() * 0.4, 0.5))
      }
      // left hand comes up with fresh rounds
      const lk = seg(t, 0.7, 1.0) - seg(t, total - 0.6, total - 0.35)
      handL.lerp(new THREE.Vector3(-0.01, 0.08, 0.06), lk)
      this.cue(t, 1.2, 'clip')
      if (t >= 1.5 && t - this.lastDt < 1.5) {
        const n = this.reloadPlan.toAdd
        h.ammo += n
        h.spare -= n
      }
      this.cue(t, total - 0.3, 'revolver_close')
      if (t >= total) { this.state = 'ready'; P.top.rotation.x = 0 }
      return lk > 0.02
    }
    // machine gun: lift the pan off, new one on
    const total = h.def.reload
    const tilt = seg(t, 0, 0.3) - seg(t, total - 0.3, total)
    rot.z += tilt * 0.35
    rot.x += tilt * 0.15
    const off = seg(t, 0.4, 0.9) - seg(t, total - 1.2, total - 0.6)
    P.pan.position.set(-off * 0.25, 0.04 + off * 0.2, 0)
    P.pan.visible = !(t > 0.9 && t < total - 1.2)
    handL.copy(h.model.gripL).lerp(P.pan.position.clone().add(new THREE.Vector3(-0.1, 0.02, 0)), Math.max(seg(t, 0.3, 0.5) - seg(t, total - 0.5, total - 0.2), 0))
    this.cue(t, 0.5, 'bolt_back')
    this.cue(t, total - 0.8, 'clip')
    if (t >= total - 0.8 && t - this.lastDt < total - 0.8) {
      const n = this.reloadPlan.toAdd
      h.ammo += n
      h.spare -= n
    }
    this.cue(t, total - 0.3, 'bolt_fwd')
    if (t >= total) { this.state = 'ready'; P.pan.position.set(0, 0.04, 0); P.pan.visible = true }
    return true
  }

  render(renderer: THREE.WebGLRenderer, aspect: number): void {
    if (this.camera.aspect !== aspect) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix() }
    renderer.autoClear = false
    renderer.clearDepth()
    renderer.render(this.scene, this.camera)
    renderer.autoClear = true
  }
}

