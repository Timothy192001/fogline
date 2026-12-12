// The first-person player: walking (Elemental Bastions' move.ts physics), crouch, ladders, and the
// camera feel (head bob, landing dip, recoil, shake). The weapon code adds recoil and reads `aiming`.
import * as THREE from 'three'
import { settings } from './settings.ts'
import { makeMoveState, stepMove, type MoveState } from './move.ts'
import { floorAt, ladderAt, slide, type Walkable } from './collide.ts'
import type { Controls } from './input.ts'

export const FPS = {
  walk: 3.0, // m/s (a loaded soldier)
  sprint: 5.6,
  crouch: 1.8, // a little quicker than before (plan Step 12): sneaking is worth doing
  aimSlow: 0.55, // speed share while aiming down sights
  eye: 1.62,
  eyeCrouch: 1.08,
  radius: 0.3,
  climb: 1.8, // ladder m/s
  jump: 5.2, // m/s up
  fov: 72,
  bobAmp: 0.028, // m
  bobFreq: 1.9, // steps per metre-ish
  pitchMin: -1.45,
  pitchMax: 1.45,
}

export class FpsPlayer {
  readonly pos = new THREE.Vector3()
  yaw = 0
  pitch = 0
  readonly move: MoveState = makeMoveState()
  crouching = false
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

  constructor(private world: Walkable) {}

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
    this.trauma = Math.min(1, this.trauma + amount * settings.shake) // Step 92: Settings > Screen shake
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

  update(dt: number, c: Controls): void {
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
      this.crouching = u > 0.1 && u < 0.85 // tucked going over (the third-person body crouches, the eye dips)
      if (u >= 1) { this.vaultT = -1; this.pos.copy(this.vTo); this.move.grounded = true; this.landDip = 0.06 }
      this.updateFeel(dt, 0)
      return
    }
    this.crouching = c.crouch
    this.aiming = c.aim
    this.sprinting = c.sprint && !c.aim && !this.crouching
    const top = this.sprinting ? FPS.sprint : this.crouching ? FPS.crouch : FPS.walk
    const sp = top * (this.aiming ? FPS.aimSlow : 1) * this.slow
    // stick to world: forward is -z when yaw = 0
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw)
    const fx = -sin, fz = -cos, rx = cos, rz = -sin
    let mx = c.moveX, my = c.moveY
    const m = Math.hypot(mx, my)
    if (m > 1) { mx /= m; my /= m }
    const wantX = (fx * my + rx * mx) * sp
    const wantZ = (fz * my + rz * mx) * sp

    // ladders: pushing forward at a ladder climbs it
    const lad = ladderAt(this.world, this.pos.x, this.pos.z, this.pos.y)
    if (lad && my > 0.3) {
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
    stepMove(s, { wantX, wantZ, jump: c.jump && !this.crouching && wasGrounded, dodge: false, faceX: fx, faceZ: fz }, dt)
    if (s.jumped) s.vy = FPS.jump // a hop in full kit (~0.5 m), not the samurai's 1.3 m leap
    const [nx, nz] = slide(this.world, this.pos.x, this.pos.z, s.vx * dt, s.vz * dt, this.pos.y, FPS.radius)
    // if we were blocked, kill the velocity into the wall
    if (dt > 0) { s.vx = (nx - this.pos.x) / dt; s.vz = (nz - this.pos.z) / dt }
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
    if (s.landed) this.landDip = Math.min(0.12, 0.03 + s.landImpact * 0.1)
    this.pos.y = y
    this.updateFeel(dt, s.grounded ? this.speed : 0)
  }

  private updateFeel(dt: number, groundSpeed: number): void {
    const wantEye = this.crouching ? FPS.eyeCrouch : FPS.eye
    this.eyeH += (wantEye - this.eyeH) * Math.min(1, dt * 10)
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
    const bobY = Math.abs(Math.sin(this.bobT * Math.PI)) * FPS.bobAmp * bobAmt
    const bobX = Math.sin(this.bobT * Math.PI) * FPS.bobAmp * 0.6 * bobAmt
    const t2 = this.trauma * this.trauma
    const sh = (f: number, o: number) => Math.sin(this.shakeT * f + o) * t2
    cam.position.set(this.pos.x, this.pos.y + this.eyeH + bobY - this.landDip, this.pos.z)
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw))
    cam.position.addScaledVector(right, bobX)
    cam.rotation.order = 'YXZ'
    cam.rotation.y = this.yaw + this.recoilYaw + this.aimOffset.yaw + sh(37, 1) * 0.02
    cam.rotation.x = this.pitch + this.recoilPitch + this.aimOffset.pitch + sh(41, 2) * 0.02
    cam.rotation.z = sh(29, 3) * 0.015 + bobX * 0.15
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov += (fov - cam.fov) * 0.25
      cam.updateProjectionMatrix()
    }
  }

  get eyeHeight(): number {
    return this.eyeH
  }
}
