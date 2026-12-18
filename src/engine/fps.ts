// The first-person player: walking (Elemental Bastions' move.ts physics), crouch, ladders, and the
// camera feel (head bob, landing dip, recoil, shake). The weapon code adds recoil and reads `aiming`.
import * as THREE from 'three'
import { makeMoveState, stepMove, type MoveState } from './move.ts'
import { floorAt, ladderAt, settleDrop, slide, type Walkable } from './collide.ts'
import type { Controls } from './input.ts'

export const FPS = {
  walk: 3.3, // m/s (a loaded soldier)
  sprint: 6.6,
  crouch: 1.8, // a little quicker than before (plan Step 12): sneaking is worth doing
  aimSlow: 0.55, // speed share while aiming down sights
  eye: 1.62,
  eyeCrouch: 1.08,
  eyeProne: 0.38,
  prone: 0.9, // m/s crawling on your belly
  eyeSlide: 0.86,
  slideMin: 3.6, // you must be running at least this fast to slide
  slideBoost: 1.2, // m/s added to the run's speed when you drop
  slideTop: 7.4, // m/s, the most a slide starts at
  slideTime: 0.85, // s, longest slide
  slideDrag: 5.5, // m/s² it loses (a little steering with the stick)
  slideSteer: 2.2, // how quickly the stick bends it (per s)
  radius: 0.3,
  climb: 1.8, // ladder m/s
  jump: 5.2, // m/s up
  fov: 72,
  bobAmp: 0.028, // m
  bobFreq: 1.9, // steps per metre-ish
  pitchMin: -1.45,
  pitchMax: 1.45,
}

const SWARM_RATES = [36, 50] as const
export class FpsPlayer {
  swarm = false
  private lean = 0
  readonly pos = new THREE.Vector3()
  yaw = 0
  pitch = 0
  readonly move: MoveState = makeMoveState()
  crouching = false
  /** Lying flat (crouching is true too). */
  proning = false
  /** Sliding along the ground after a sprint (crouching is true too). */
  sliding = false
  private slideT = 0
  private readonly slideV = { x: 0, z: 0 }
  sprinting = false
  aiming = false
  climbing = false
  speed = 0
  /** Speed multiplier set by the game each frame (wire snagging you: wire.ts WireSnag). */
  slow = 1
  /** Camera offsets added by weapons / hits (radians), decaying back to 0. */
  private recoilPitch = 0
  private recoilYaw = 0
  /** Scope sway (Step 39): added to where you look (radians); set by the game each frame. */
  readonly aimOffset = { yaw: 0, pitch: 0 }
  /** Shake level 0..1 (read by the third-person camera). */
  trauma = 0
  private bobT = 0
  private eyeH = FPS.eye
  /** Landing dip (m), read by the third-person camera. */
  landDip = 0
  private shakeT = 0
  /** Distance walked (for footstep sounds). */
  stride = 0

  private world: Walkable
  constructor(world: Walkable) { this.world = world }

  spawn(x: number, z: number, yaw: number): void {
    this.pos.set(x, this.world.ground(x, z), z)
    this.yaw = yaw
    this.pitch = 0
  }

  /** Hits taken (counts up), the last one's damage and where it came from: the third-person body reacts. */
  hits = 0
  hitDmg = 0
  readonly hitFrom = new THREE.Vector3()
  hit(dmg: number, from: THREE.Vector3): void {
    this.hits++
    this.hitDmg = dmg
    this.hitFrom.copy(from)
  }

  kick(pitch: number, yaw: number): void {
    this.recoilPitch += pitch
    this.recoilYaw += yaw
  }

  shake(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount)
  }

  /** Vaulting (Fogline Step 13): a scripted hop from where you were to `vTo`, over `vTop`. */
  private vaultT = -1
  private vaultLen = 0.5
  private vFrom = new THREE.Vector3()
  private vTo = new THREE.Vector3()
  private vTop = 0
  private vArc: ((u: number, y0: number, top: number, y1: number) => number) | null = null
  get vaulting(): boolean { return this.vaultT >= 0 }
  /** Go over (or up onto) something: land at (x, y, z) after `len` s, clearing `top` along `arc`. */
  startVault(x: number, y: number, z: number, top: number, len: number, arc: (u: number, y0: number, top: number, y1: number) => number): void {
    this.vFrom.copy(this.pos)
    this.vTo.set(x, y, z)
    this.vTop = top
    this.vaultLen = len
    this.vArc = arc
    this.vaultT = 0
    this.move.vx = this.move.vz = this.move.vy = 0
  }

  update(dt: number, c: Controls, guided = false): void {
    this.yaw -= c.lookYaw
    this.pitch = THREE.MathUtils.clamp(this.pitch - c.lookPitch, FPS.pitchMin, FPS.pitchMax)
    if (this.vaultT >= 0) {
      this.vaultT += dt
      const u = Math.min(1, this.vaultT / this.vaultLen)
      const e = u * u * (3 - 2 * u)
      this.pos.x = this.vFrom.x + (this.vTo.x - this.vFrom.x) * e
      this.pos.z = this.vFrom.z + (this.vTo.z - this.vFrom.z) * e
      this.pos.y = this.vArc ? this.vArc(u, this.vFrom.y, this.vTop, this.vTo.y) : this.vFrom.y + (this.vTo.y - this.vFrom.y) * u
      this.speed = 0
      this.sprinting = false
      this.sliding = this.proning = false
      this.crouching = u > 0.1 && u < 0.85 // tucked going over (the third-person body crouches, the eye dips)
      if (u >= 1) { this.vaultT = -1; this.pos.copy(this.vTo); this.move.grounded = true; this.landDip = 0.06 }
      this.updateFeel(dt, 0)
      return
    }
    this.crouching = c.crouch
    this.proning = c.prone
    this.aiming = c.aim
    const s0 = this.move
    const flat = Math.hypot(s0.vx, s0.vz)
    if (c.slide && s0.grounded && flat >= (this.swarm ? 4 : FPS.slideMin) && !this.proning) {
      // crouch at a run: drop and carry the speed along the ground
      const v = Math.min(FPS.slideTop, flat + FPS.slideBoost)
      this.slideV.x = (s0.vx / flat) * v
      this.slideV.z = (s0.vz / flat) * v
      this.sliding = true
      this.slideT = 0
      this.landDip = Math.max(this.landDip, 0.05)
    }
    // a slide ends when it runs out, slows to a crouch, you stand, go prone, jump or leave the ground
    if (this.sliding && (this.slideT >= FPS.slideTime || Math.hypot(this.slideV.x, this.slideV.z) <= FPS.crouch || !c.crouch || this.proning || c.jump || !s0.grounded)) this.sliding = false
    this.sprinting = c.sprint && !c.aim && !this.crouching
    const top = this.sprinting ? (this.swarm ? 6.8 : FPS.sprint) : this.proning ? FPS.prone : this.crouching ? FPS.crouch : this.swarm ? 3.8 : FPS.walk
    const sp = top * (this.aiming ? FPS.aimSlow : 1) * this.slow
    // stick to world: forward is -z when yaw = 0
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw)
    const fx = -sin, fz = -cos, rx = cos, rz = -sin
    let mx = c.moveX, my = c.moveY
    const m = Math.hypot(mx, my)
    if (m > 1) { mx /= m; my /= m }
    let wantX = (fx * my + rx * mx) * sp
    let wantZ = (fz * my + rz * mx) * sp
    if (this.sliding) {
      // the slide carries on along its line, losing speed; the stick bends it a little
      this.slideT += dt
      const v = Math.hypot(this.slideV.x, this.slideV.z)
      const nv = Math.max(0, v - FPS.slideDrag * dt)
      const k = Math.min(1, FPS.slideSteer * dt)
      const bx = this.slideV.x + (wantX / Math.max(sp, 1e-3)) * v * k
      const bz = this.slideV.z + (wantZ / Math.max(sp, 1e-3)) * v * k
      const b = Math.hypot(bx, bz) || 1
      this.slideV.x = (bx / b) * nv
      this.slideV.z = (bz / b) * nv
      wantX = this.slideV.x
      wantZ = this.slideV.z
      this.move.vx = wantX // no ramp: the body already has the speed
      this.move.vz = wantZ
    }

    // ladders: pushing forward at a ladder climbs it
    const lad = !guided && ladderAt(this.world, this.pos.x, this.pos.z, this.pos.y)
    if (lad && my > 0.3 && !this.proning && (!this.swarm || this.climbing ||
        (this.move.grounded && (lad.exitX-lad.x)*fx+(lad.exitZ-lad.z)*fz > .45))) {
      this.climbing = true
      this.pos.y += FPS.climb * dt
      this.move.vy = 0
      this.move.vx = this.move.vz = 0
      if (this.pos.y >= lad.top - 0.06) { // main chat: ladderAt lets go at top - 0.05, so step off just before that
        this.pos.set(lad.exitX, lad.top, lad.exitZ)
        this.climbing = false
      }
      this.updateFeel(dt, 0)
      return
    }
    this.climbing = false

    const s = this.move
    const floor0 = floorAt(this.world, this.pos.x, this.pos.z, this.pos.y, FPS.radius)
    const wasGrounded = this.pos.y - floor0 < 0.02 && s.vy <= 0
    s.y = Math.max(0, this.pos.y - floor0)
    // no double jumps for a soldier: only pass the press when standing
    const targetLean = this.swarm ? -mx * (this.aiming ? 0.003 : 0.014) : 0
    this.lean += (targetLean - this.lean) * (1 - Math.exp(-dt * 11))
    stepMove(s, { groundRates: this.swarm ? SWARM_RATES : undefined, wantX, wantZ, jump: c.jump && !this.crouching && wasGrounded, dodge: false, faceX: fx, faceZ: fz }, dt)
    if (s.jumped) s.vy = FPS.jump // a hop in full kit (~0.5 m), not the samurai's 1.3 m leap
    const [nx, nz] = slide(this.world, this.pos.x, this.pos.z, s.vx * dt, s.vz * dt, this.pos.y, FPS.radius)
    // if we were blocked, kill the velocity into the wall
    if (dt > 0) { s.vx = (nx - this.pos.x) / dt; s.vz = (nz - this.pos.z) / dt }
    if (this.sliding) { this.slideV.x = s.vx; this.slideV.z = s.vz } // into a wall: the slide scrapes along it or stops
    this.speed = Math.hypot(nx - this.pos.x, nz - this.pos.z) / Math.max(dt, 1e-4)
    this.pos.x = nx
    this.pos.z = nz
    let y = floor0 + s.y
    const floor = floorAt(this.world, nx, nz, this.pos.y, FPS.radius)
    if (y <= floor) {
      y = floor // stepped up onto something, or landed
    } else if (wasGrounded && s.vy <= 0 && y - floor < 0.7) {
      y = floor // walking down a small step: keep the feet on the ground
      s.vy = 0
    } else if (s.grounded) {
      // stepMove thinks we're on the ground but the floor dropped away: start falling
      s.grounded = false
    }
    if (this.swarm && (y < this.pos.y || this.speed === 0 && m > 0)) {
      const [x,z] = settleDrop(this.world,nx,nz,y,FPS.radius)
      this.pos.x=x
      this.pos.z=z
      const support=floorAt(this.world,x,z,y,FPS.radius)
      if (y<=support && s.vy<=0) { y=support; s.grounded=true; s.vy=0; s.y=0 }
    }
    if (s.landed) this.landDip = Math.min(0.12, 0.03 + s.landImpact * 0.1)
    this.pos.y = y
    this.updateFeel(dt, s.grounded ? this.speed : 0)
  }

  private updateFeel(dt: number, groundSpeed: number): void {
    const wantEye = this.proning ? FPS.eyeProne : this.sliding ? FPS.eyeSlide : this.crouching ? FPS.eyeCrouch : FPS.eye
    // going down to the belly (or up from it) takes longer than ducking
    this.eyeH += (wantEye - this.eyeH) * Math.min(1, dt * (this.proning || this.eyeH < FPS.eyeSlide ? 5 : this.sliding ? 14 : 10))
    this.bobT += groundSpeed * dt * FPS.bobFreq
    this.stride += groundSpeed * dt
    this.landDip *= Math.exp(-dt * 8)
    // recoil recovers quickly, shake fades
    const k = Math.exp(-dt * 9)
    this.recoilPitch *= k
    this.recoilYaw *= k
    this.trauma = Math.max(0, this.trauma - dt * 1.6)
    this.shakeT += dt
  }

  /** Put the camera at the player's eyes with all the feel layered on. */
  applyCamera(cam: THREE.PerspectiveCamera, fov: number): void {
    const bobAmt = Math.min(1, this.speed / FPS.walk) * (this.aiming ? 0.25 : 1)
    const amplitude = this.swarm ? 0.018 : FPS.bobAmp
    const bobY = Math.abs(Math.sin(this.bobT * Math.PI)) * amplitude * bobAmt
    const bobX = Math.sin(this.bobT * Math.PI) * amplitude * 0.6 * bobAmt
    const t2 = this.trauma * this.trauma
    const sh = (f: number, o: number) => Math.sin(this.shakeT * f + o) * t2
    cam.position.set(this.pos.x, this.pos.y + this.eyeH + bobY - this.landDip, this.pos.z)
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw))
    cam.position.addScaledVector(right, bobX)
    cam.rotation.order = 'YXZ'
    cam.rotation.y = this.yaw + this.recoilYaw + this.aimOffset.yaw + sh(37, 1) * 0.02
    cam.rotation.x = this.pitch + this.recoilPitch + this.aimOffset.pitch + sh(41, 2) * 0.02
    cam.rotation.z = sh(29, 3) * 0.015 + bobX * 0.15 + this.lean
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov += (fov - cam.fov) * 0.25
      cam.updateProjectionMatrix()
    }
  }

  get eyeHeight(): number {
    return this.eyeH
  }
}
