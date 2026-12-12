// The flamethrower's fire in the world (plan Step 41; rules in rules/flame.ts): a stream of additive flame sprites
// from the nozzle, flames licking up burning zombies, and one warm light reused for both (it follows the gush while
// you fire, and the biggest knot of burning zombies otherwise). Two instanced draws, one light; nothing made while playing.
import * as THREE from 'three'
import { Quads, flameTexture } from './fires.ts'
import { goreFx } from './rules/gorefx.ts'
import { settings } from '../engine/settings.ts'
import { FEET } from './reactions.ts'
import { spriteKept } from './rules/quality.ts'

const STREAM = 90
const BODY = 36

interface Bit { on: boolean; x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; life: number; spin: number }

export class FlameScene {
  private stream: Quads
  private body: Quads
  private bits: Bit[] = Array.from({ length: STREAM }, () => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 0.5, spin: 0 }))
  private next = 0
  private made = 0
  readonly light = new THREE.PointLight(0xff8a3a, 0, 14, 1.6)
  private gushT = 1
  private time = 0
  private m4 = new THREE.Matrix4()
  private q = new THREE.Quaternion()
  private v = new THREE.Vector3()
  private s = new THREE.Vector3()
  private gushAt = new THREE.Vector3()
  /** How brightly burning things light the fog (0..1), for the game to tint it. */
  glow = 0

  constructor(scene: THREE.Scene) {
    const tex = flameTexture()
    this.stream = new Quads(STREAM, tex, true)
    this.body = new Quads(BODY, tex, true)
    this.stream.mesh.count = 0
    this.body.mesh.count = 0
    scene.add(this.stream.mesh, this.body.mesh, this.light)
  }

  /** One burst from the nozzle at `from` along `dir` (world), with `n` sprites. */
  emit(from: THREE.Vector3, dir: THREE.Vector3, n = 3): void {
    const tier = FEET.tier()
    for (let i = 0; i < n; i++) {
      if (!spriteKept(tier, this.made++)) continue // Step 97: Low draws half (rules/quality.ts)
      const b = this.bits[this.next]
      this.next = (this.next + 1) % STREAM
      const sp = 11 + Math.random() * 4
      b.on = true
      b.x = from.x + dir.x * 0.1; b.y = from.y + dir.y * 0.1; b.z = from.z + dir.z * 0.1
      b.vx = dir.x * sp + (Math.random() - 0.5) * 1.6
      b.vy = dir.y * sp + (Math.random() - 0.5) * 1.6 + 0.4
      b.vz = dir.z * sp + (Math.random() - 0.5) * 1.6
      b.t = Math.random() * 0.05
      b.life = 0.42 + Math.random() * 0.18
      b.spin = Math.random() * 6.28
    }
    this.gushT = 0
    this.gushAt.copy(from).addScaledVector(dir, 2.5)
  }

  /** A frame: move the stream; draw flames on each burning zombie (`burning`: positions, strongest first). */
  update(dt: number, burning: THREE.Vector3[], cam: THREE.Vector3): void {
    this.time += dt
    this.gushT += dt
    let n = 0
    for (const b of this.bits) {
      if (!b.on) continue
      b.t += dt
      if (b.t >= b.life) { b.on = false; continue }
      const k = b.t / b.life
      b.vx *= 1 - dt * 2.2; b.vz *= 1 - dt * 2.2; b.vy = b.vy * (1 - dt * 2.2) + dt * 3
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt
      const w = 0.25 + k * 1.3
      this.m4.compose(this.v.set(b.x, b.y, b.z), this.q, this.s.set(w, w * 1.15, 1))
      this.stream.mesh.setMatrixAt(n, this.m4)
      this.stream.col.setXYZW(n, 1, 0.75 - k * 0.45, 0.35 - k * 0.3, Math.sin(Math.PI * Math.min(1, k * 1.3 + 0.08)) * 0.9)
      this.stream.spin.setX(n, b.spin + k)
      n++
    }
    this.stream.mesh.count = n
    if (n) { this.stream.mesh.instanceMatrix.needsUpdate = true; this.stream.col.needsUpdate = true; this.stream.spin.needsUpdate = true }
    // burning bodies: three tongues each, nearest first
    let m = 0, k = 0
    const tier = FEET.tier()
    const near = burning.slice().sort((a, b) => a.distanceToSquared(cam) - b.distanceToSquared(cam)).slice(0, BODY / 3)
    const gx = goreFx(settings.gore) // Step 92: Gore Reduced / Off: fewer, smaller flames on a burning body
    for (const p of near) for (let i = 0; i < gx.burnTongues; i++) {
      if (!spriteKept(tier, k++)) continue
      const t = (this.time * 1.6 + i / 3 + p.x * 0.37) % 1
      const w = (0.55 - t * 0.3) * gx.burnSize, h = (0.8 + t * 0.4) * gx.burnSize
      this.m4.compose(this.v.set(p.x + Math.sin(i * 2.1 + this.time * 3) * 0.15, p.y + 0.5 + t * 1.3, p.z + Math.cos(i * 2.1) * 0.15), this.q, this.s.set(w, h, 1))
      this.body.mesh.setMatrixAt(m, this.m4)
      this.body.col.setXYZW(m, 1, 0.62 - t * 0.4, 0.22 - t * 0.2, Math.sin(Math.PI * Math.min(1, t * 1.15)))
      this.body.spin.setX(m, i * 2 + t)
      m++
    }
    this.body.mesh.count = m
    if (m) { this.body.mesh.instanceMatrix.needsUpdate = true; this.body.col.needsUpdate = true; this.body.spin.needsUpdate = true }
    // the one light: the gush while firing, else the nearest burning zombie, flickering
    const flick = 0.8 + 0.2 * Math.sin(this.time * 23) * Math.sin(this.time * 7.3)
    if (this.gushT < 0.15) { this.light.position.copy(this.gushAt); this.light.intensity = 26 * flick }
    else if (near.length) { this.light.position.copy(near[0]).setY(near[0].y + 1.2); this.light.intensity = (10 + Math.min(4, near.length) * 4) * flick }
    else this.light.intensity = 0
    const want = this.gushT < 0.15 ? 1 : Math.min(1, near.length / 3)
    this.glow += (want - this.glow) * Math.min(1, dt * 3)
  }

  clear(): void { for (const b of this.bits) b.on = false; this.stream.mesh.count = this.body.mesh.count = 0; this.light.intensity = 0; this.glow = 0 }
}
