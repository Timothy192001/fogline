// Gore: what a bullet does to a body. Dark arterial blood that flies as real droplets and splashes where
// it lands; a fine mist; wounds left on the body where it was hit; limbs that come off as the zombie's
// own arm or leg (cut from its mesh, limbs.ts) and tumble, bleeding; and a rifle round through the head
// bursts it: skull shards, brain and flesh, a heavy spray, and the neck pumping for a few heartbeats.
//
// Phone budget: everything is made once and pooled (instanced droplets, chunks and splats, a fixed set
// of wound marks and limb pieces); nothing is created per shot. Counts drop on the 'low' and 'medium'
// quality tiers (FEET.tier: the perf governor's tier, set by game.ts).
// The Gore setting: Full = all of it, Reduced = less blood and no flying pieces, Off = none.
import * as THREE from 'three'
import { settings } from '../engine/settings.ts'
import type { Character } from '../engine/character.ts'
import type { Puffs } from './effects.ts'
import { groundAt } from './map.ts'
import { capParts, type PartId, type Piece } from './limbs.ts'
import { FEET } from './reactions.ts'
import { goreFx } from './rules/gorefx.ts'
import { QUALITY } from './rules/quality.ts'

/** Tuning. Colours are deliberately dark: fresh blood is near black-red except where light hits it. */
export const GORE = {
  blood: 0x3a0504,
  splat: 0x3c0504,
  /** Droplets: pool size; per bullet through the body / head; per burst head; stump pumping per second. */
  drops: 360, bodyDrops: 16, headDrops: 26, burstDrops: 90, pumpRate: 55,
  /** Bone and flesh chunks (pool each) and how many a burst head throws. */
  chunks: 48, burstBone: 12, burstFlesh: 10,
  /** Ground splats and body wounds alive at once (oldest reused). */
  splats: 140, wounds: 64,
  /** Seconds a stump pumps; a burst neck pumps longer. */
  pump: 1.8, neckPump: 2.8,
  /** Chance a popped head bursts (otherwise it comes off whole). */
  burst: 0.7,
}

const tierK = (): number => (FEET.tier() === 'low' ? 0.35 : FEET.tier() === 'medium' ? 0.65 : 1)

// ------------------------------------------------------------------ textures
function splatTexture(seed: number, streaks: boolean): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  let r = seed * 9301 + 49297
  const rnd = () => { r = (r * 1103515245 + 12345) & 0x7fffffff; return r / 0x7fffffff }
  const blob = (x: number, y: number, rad: number, a: number) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, rad)
    gr.addColorStop(0, `rgba(255,255,255,${a})`)
    gr.addColorStop(0.75, `rgba(255,255,255,${a * 0.9})`)
    gr.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = gr
    g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill()
  }
  blob(64, 64, streaks ? 16 : 30, 0.95)
  for (let i = 0; i < 24; i++) {
    const a = rnd() * 6.28, d = 14 + rnd() * 42
    blob(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 1.5 + rnd() * (streaks ? 4 : 8), 0.9)
  }
  if (streaks) {
    // spatter thrown outwards: thin tapering runs from the middle
    g.strokeStyle = 'rgba(255,255,255,0.85)'
    g.lineCap = 'round'
    for (let i = 0; i < 9; i++) {
      const a = rnd() * 6.28, L = 24 + rnd() * 34
      for (let k = 0; k < 6; k++) {
        g.lineWidth = 5 * (1 - k / 6) + 0.5
        g.beginPath()
        g.moveTo(64 + Math.cos(a) * (L * k / 6), 64 + Math.sin(a) * (L * k / 6))
        g.lineTo(64 + Math.cos(a) * (L * (k + 1) / 6), 64 + Math.sin(a) * (L * (k + 1) / 6))
        g.stroke()
      }
    }
  }
  return new THREE.CanvasTexture(c)
}

/** A wound on cloth or skin: a dark hole, a ragged soaked ring, and blood running down from it (canvas down = -y). */
function woundTexture(): { alpha: THREE.Texture; color: THREE.Texture } {
  const make = (colour: boolean) => {
    const c = document.createElement('canvas')
    c.width = 64; c.height = 128
    const g = c.getContext('2d')!
    let r = 77
    const rnd = () => { r = (r * 1103515245 + 12345) & 0x7fffffff; return r / 0x7fffffff }
    if (colour) { g.fillStyle = '#6e0b08'; g.fillRect(0, 0, 64, 128) }
    const blob = (x: number, y: number, rad: number, a: number, col: string) => {
      const gr = g.createRadialGradient(x, y, 0, x, y, rad)
      gr.addColorStop(0, col.replace('A', String(a)))
      gr.addColorStop(0.7, col.replace('A', String(a * 0.85)))
      gr.addColorStop(1, col.replace('A', '0'))
      g.fillStyle = gr
      g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill()
    }
    const base = colour ? 'rgba(105,9,7,A)' : 'rgba(255,255,255,A)'
    // the soaked patch, then runs down the body
    blob(32, 40, 22, 0.85, base)
    for (let i = 0; i < 10; i++) blob(32 + (rnd() - 0.5) * 34, 40 + (rnd() - 0.5) * 30, 3 + rnd() * 7, 0.8, base)
    for (let i = 0; i < 3; i++) {
      let x = 22 + rnd() * 20, w = 3 + rnd() * 3
      for (let y = 44; y < 44 + 30 + rnd() * 50 && w > 0.6; y += 2) {
        x += (rnd() - 0.5) * 1.2
        w *= 0.985
        blob(x, y, w, 0.8, base)
      }
    }
    // the hole: near black, wet
    blob(32, 40, 7, 1, colour ? 'rgba(12,1,1,A)' : 'rgba(255,255,255,A)')
    return new THREE.CanvasTexture(c)
  }
  const color = make(true)
  color.colorSpace = THREE.SRGBColorSpace
  return { alpha: make(false), color }
}

// ------------------------------------------------------------------ blood on the ground
class Splats {
  readonly mesh: THREE.InstancedMesh
  private i = 0
  private m4 = new THREE.Matrix4()
  private q = new THREE.Quaternion()
  private e = new THREE.Euler()
  private p = new THREE.Vector3()
  private s = new THREE.Vector3()
  private col = new THREE.Color()
  constructor(scene: THREE.Scene, private size: number) {
    const g = new THREE.PlaneGeometry(1, 1)
    g.rotateX(-Math.PI / 2)
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff, alphaMap: splatTexture(3, true), transparent: true, depthWrite: false, roughness: 0.08, metalness: 0,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    })
    this.mesh = new THREE.InstancedMesh(g, mat, size)
    this.mesh.frustumCulled = false
    this.mesh.receiveShadow = true
    for (let k = 0; k < size; k++) { this.mesh.setMatrixAt(k, this.m4.makeScale(0, 0, 0)); this.mesh.setColorAt(k, this.col.set(GORE.splat)) }
    this.mesh.count = 0 // only the slots used so far are drawn
    scene.add(this.mesh)
  }
  add(x: number, z: number, r: number, stretch = 1, yaw = Math.random() * 6.28): void {
    this.p.set(x, groundAt(x, z) + 0.012 + (this.i % 7) * 0.0008, z)
    this.e.set(0, yaw, 0)
    this.q.setFromEuler(this.e)
    this.s.set(r, 1, r * stretch * (0.8 + Math.random() * 0.4))
    this.m4.compose(this.p, this.q, this.s)
    this.mesh.setMatrixAt(this.i, this.m4)
    // a little variation: some darker, some redder (fresher)
    this.mesh.setColorAt(this.i, this.col.set(GORE.splat).multiplyScalar(0.75 + Math.random() * 0.5))
    this.mesh.instanceMatrix.needsUpdate = true
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
    this.mesh.count = Math.max(this.mesh.count, this.i + 1)
    this.i = (this.i + 1) % this.size
  }
}

// ------------------------------------------------------------------ flying droplets
/** Blood drops in flight: small glossy beads stretched along their path; each lands as a splash. */
class Drops {
  readonly mesh: THREE.InstancedMesh
  private p: Float32Array
  private v: Float32Array
  private r: Float32Array
  private t: Float32Array
  private live: Uint8Array
  private next = 0
  private m4 = new THREE.Matrix4()
  private q = new THREE.Quaternion()
  private a = new THREE.Vector3()
  private b = new THREE.Vector3()
  private s = new THREE.Vector3()
  private z = new THREE.Vector3(0, 0, 1)
  private splashes = 0
  constructor(scene: THREE.Scene, private n: number, private splats: Splats) {
    const g = new THREE.SphereGeometry(1, 5, 3) // Step 97: a few-mm drop needs no more (36 -> 20 triangles, x360 in a fight)
    const mat = new THREE.MeshStandardMaterial({ color: GORE.blood, roughness: 0.2, metalness: 0 })
    this.mesh = new THREE.InstancedMesh(g, mat, n)
    this.mesh.frustumCulled = false
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3)
    this.r = new Float32Array(n); this.t = new Float32Array(n); this.live = new Uint8Array(n)
    for (let k = 0; k < n; k++) this.mesh.setMatrixAt(k, this.m4.makeScale(0, 0, 0))
    this.mesh.count = 0 // drawn up to the highest drop in flight (none: nothing drawn)
    scene.add(this.mesh)
  }
  /** Throw `count` drops from `at` along `dir` (speed range m/s, spread 0..1, size range m). */
  emit(at: THREE.Vector3, dir: THREE.Vector3, count: number, speed: [number, number], spread: number, size: [number, number], up = 0.4): void {
    for (let c = 0; c < count; c++) {
      const k = this.next
      this.next = (this.next + 1) % this.n
      const sp = speed[0] + Math.random() * (speed[1] - speed[0])
      this.a.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(2 * spread).add(dir).normalize()
      this.p[k * 3] = at.x; this.p[k * 3 + 1] = at.y; this.p[k * 3 + 2] = at.z
      this.v[k * 3] = this.a.x * sp; this.v[k * 3 + 1] = this.a.y * sp + up * Math.random(); this.v[k * 3 + 2] = this.a.z * sp
      // many fine drops, a few big ones
      this.r[k] = size[0] + (size[1] - size[0]) * Math.random() ** 2.5
      this.t[k] = 0
      this.live[k] = 1
    }
  }
  update(dt: number): void {
    const n = this.n
    let any = false, top = -1
    this.splashes = 0
    for (let k = 0; k < n; k++) {
      if (!this.live[k]) continue
      any = true
      const i = k * 3
      // a little air drag on the fine ones
      const drag = Math.max(0, 1 - dt * (0.004 / this.r[k]))
      this.v[i] *= drag; this.v[i + 2] *= drag
      this.v[i + 1] = this.v[i + 1] * drag - 9.8 * dt
      this.p[i] += this.v[i] * dt; this.p[i + 1] += this.v[i + 1] * dt; this.p[i + 2] += this.v[i + 2] * dt
      this.t[k] += dt
      const gy = groundAt(this.p[i], this.p[i + 2])
      if (this.p[i + 1] <= gy || this.t[k] > 3) {
        this.live[k] = 0
        this.mesh.setMatrixAt(k, this.m4.makeScale(0, 0, 0))
        // a splash where it lands (bigger drops make bigger marks; not every fine one, and a few a frame)
        if (this.p[i + 1] <= gy && this.splashes < 6 && (this.r[k] > 0.006 || Math.random() < 0.3)) {
          this.splashes++
          const sp = Math.hypot(this.v[i], this.v[i + 2])
          this.splats.add(this.p[i], this.p[i + 2], 0.05 + this.r[k] * 9, 1 + Math.min(1.5, sp * 0.3), Math.atan2(this.v[i], this.v[i + 2]))
        }
        continue
      }
      this.a.set(this.v[i], this.v[i + 1], this.v[i + 2])
      const sp = this.a.length()
      this.q.setFromUnitVectors(this.z, this.a.multiplyScalar(1 / (sp || 1)))
      this.s.set(this.r[k], this.r[k], this.r[k] * (1 + Math.min(4, sp * 0.35)))
      this.m4.compose(this.b.set(this.p[i], this.p[i + 1], this.p[i + 2]), this.q, this.s)
      this.mesh.setMatrixAt(k, this.m4)
      top = k
    }
    this.mesh.count = top + 1
    if (any) this.mesh.instanceMatrix.needsUpdate = true
  }
}

// ------------------------------------------------------------------ chunks (skull shards, flesh)
class Chunks {
  readonly mesh: THREE.InstancedMesh
  private items: { p: THREE.Vector3; v: THREE.Vector3; rot: THREE.Euler; w: THREE.Vector3; s: THREE.Vector3; t: number; rest: boolean; live: boolean }[] = []
  private next = 0
  private m4 = new THREE.Matrix4()
  private q = new THREE.Quaternion()
  private col = new THREE.Color()
  constructor(scene: THREE.Scene, n: number, geo: THREE.BufferGeometry, mat: THREE.Material, private splats: Splats) {
    this.mesh = new THREE.InstancedMesh(geo, mat, n)
    this.mesh.frustumCulled = false
    this.mesh.castShadow = false
    for (let k = 0; k < n; k++) {
      this.mesh.setMatrixAt(k, this.m4.makeScale(0, 0, 0))
      this.mesh.setColorAt(k, this.col.set(0xffffff))
      this.items.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), rot: new THREE.Euler(), w: new THREE.Vector3(), s: new THREE.Vector3(), t: 0, rest: false, live: false })
    }
    this.mesh.count = 0 // drawn up to the highest live chunk
    scene.add(this.mesh)
  }
  throw(at: THREE.Vector3, dir: THREE.Vector3, count: number, speed: [number, number], size: [number, number], tint: () => number): void {
    for (let c = 0; c < count; c++) {
      const it = this.items[this.next]
      this.mesh.setColorAt(this.next, this.col.set(tint()))
      this.next = (this.next + 1) % this.items.length
      const sp = speed[0] + Math.random() * (speed[1] - speed[0])
      it.p.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.08).add(at)
      it.v.set(Math.random() - 0.5, Math.random() * 0.6, Math.random() - 0.5).multiplyScalar(1.6).add(dir).normalize().multiplyScalar(sp)
      it.v.y += 1 + Math.random() * 1.5
      it.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6)
      it.w.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(30)
      const s = size[0] + Math.random() * (size[1] - size[0])
      it.s.set(s * (0.7 + Math.random() * 0.6), s * (0.35 + Math.random() * 0.4), s * (0.7 + Math.random() * 0.6))
      it.t = 0; it.rest = false; it.live = true
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
  }
  update(dt: number): void {
    let any = false, top = -1
    this.items.forEach((it, k) => {
      if (!it.live) return
      it.t += dt
      if (it.t > 40) { it.live = false; this.mesh.setMatrixAt(k, this.m4.makeScale(0, 0, 0)); any = true; return }
      top = k
      if (it.rest) return
      any = true
      it.v.y -= 9.8 * dt
      it.p.addScaledVector(it.v, dt)
      it.rot.x += it.w.x * dt; it.rot.y += it.w.y * dt; it.rot.z += it.w.z * dt
      const gy = groundAt(it.p.x, it.p.z) + it.s.y * 0.5
      if (it.p.y < gy) {
        it.p.y = gy
        if (it.v.y < -2) this.splats.add(it.p.x, it.p.z, 0.08 + it.s.x * 2, 1.3, Math.atan2(it.v.x, it.v.z))
        it.v.y = -it.v.y * 0.2
        it.v.x *= 0.4; it.v.z *= 0.4
        it.w.multiplyScalar(0.4)
        if (it.v.lengthSq() < 0.15) { it.rest = true; it.rot.x = (Math.random() - 0.5) * 0.4; it.rot.z = (Math.random() - 0.5) * 0.4 }
      }
      this.q.setFromEuler(it.rot)
      this.mesh.setMatrixAt(k, this.m4.compose(it.p, this.q, it.s))
    })
    this.mesh.count = top + 1
    if (any) this.mesh.instanceMatrix.needsUpdate = true
  }
}

/** A lumpy, flattened chunk (unit size). */
function chunkGeo(seed: number, sharp: boolean): THREE.BufferGeometry {
  const g: THREE.BufferGeometry = sharp ? new THREE.TetrahedronGeometry(1, 1) : new THREE.IcosahedronGeometry(1, 1) // already non-indexed (polyhedra)
  const pos = g.getAttribute('position') as THREE.BufferAttribute
  let r = seed * 7919 + 1
  const rnd = () => { r = (r * 1103515245 + 12345) & 0x7fffffff; return r / 0x7fffffff }
  const seen = new Map<string, number>()
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`
    let k = seen.get(key)
    if (k === undefined) { k = 0.7 + rnd() * (sharp ? 0.6 : 0.45); seen.set(key, k) }
    pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k, pos.getZ(i) * k)
  }
  g.computeVertexNormals()
  return g
}

// ------------------------------------------------------------------ flying pieces (the zombie's own limbs)
interface Flying {
  g: THREE.Group
  v: THREE.Vector3
  w: THREE.Vector3
  t: number
  resting: boolean
  bleed: number
}

/** Most meshes a piece can be cut from (body, clothes, boots, eyes...). */
const PIECE_MESHES = 8
const PIECES = 10

export class Gore {
  private splats: Splats
  private drops: Drops
  private bone: Chunks
  private flesh: Chunks
  private flying: Flying[] = []
  private pieces: THREE.Group[] = []
  private nextPiece = 0
  private wounds: THREE.Mesh[] = []
  private nextWound = 0
  private gushes: { at: THREE.Object3D; t: number; full: number }[] = []
  private v = new THREE.Vector3()
  private v2 = new THREE.Vector3()
  private q = new THREE.Quaternion()
  private up = new THREE.Vector3(0, 1, 0)

  constructor(scene: THREE.Scene, private puffs: Puffs) {
    this.splats = new Splats(scene, GORE.splats)
    this.drops = new Drops(scene, GORE.drops, this.splats)
    const boneMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 })
    const fleshMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0 })
    this.bone = new Chunks(scene, GORE.chunks, chunkGeo(5, true), boneMat, this.splats)
    this.flesh = new Chunks(scene, GORE.chunks, chunkGeo(9, false), fleshMat, this.splats)
    // wound marks: a fixed set, moved from body to body (oldest first)
    const wGeo = new THREE.PlaneGeometry(1, 2)
    wGeo.translate(0, -0.6, 0) // the hole near the top; the runs hang below it
    const wt = woundTexture()
    const wMat = new THREE.MeshStandardMaterial({
      map: wt.color, alphaMap: wt.alpha, transparent: true, depthWrite: false, roughness: 0.15,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    })
    for (let i = 0; i < GORE.wounds; i++) {
      const m = new THREE.Mesh(wGeo, wMat)
      m.visible = false
      m.userData.wound = true
      scene.add(m)
      this.wounds.push(m)
    }
    // limb pieces: groups of plain meshes that take the cut geometry and the zombie's material, plus a torn end
    const { g: cg, m: cm } = capParts()
    for (let i = 0; i < PIECES; i++) {
      const g = new THREE.Group()
      for (let k = 0; k < PIECE_MESHES; k++) {
        const m = new THREE.Mesh(undefined, undefined)
        m.castShadow = k === 0 // Step 97: the main part only (each shadow is a draw; clothes and eyes added none you'd see)
        m.visible = false
        g.add(m)
      }
      const cap = new THREE.Group()
      cap.add(new THREE.Mesh(cg.flesh, cm.flesh), new THREE.Mesh(cg.rim, cm.rim), new THREE.Mesh(cg.bone, cm.bone))
      cap.name = 'cap'
      g.add(cap)
      g.visible = false
      scene.add(g)
      this.pieces.push(g)
    }
  }

  get level(): 'full' | 'reduced' | 'off' { return settings.gore }

  /** A bullet went into a body at `point` (on the surface facing the shooter). `on`: the body hit (for a wound mark). */
  hit(point: THREE.Vector3, dir: THREE.Vector3, head: boolean, on?: Character): void {
    if (this.level === 'off') return
    const full = this.level === 'full'
    const k = tierK() * (full ? 1 : 0.4)
    // out the back: a cone of drops along the bullet, a few spattering back toward the shooter
    const exit = this.v.copy(point).addScaledVector(dir, head ? 0.16 : 0.22)
    this.drops.emit(exit, dir, Math.round((head ? GORE.headDrops : GORE.bodyDrops) * k), [2.5, head ? 7 : 5.5], 0.35, [0.0025, 0.011], 0.6)
    this.drops.emit(point, this.v2.copy(dir).negate(), Math.round(4 * k), [0.6, 1.8], 0.6, [0.002, 0.006])
    // a fine mist that hangs a moment
    this.puffs.burst(exit, dir, { count: full ? (head ? 5 : 3) : 1, speed: 1.6, spread: 0.5, size: [0.05, head ? 0.5 : 0.35], life: 0.7, alpha: full ? 0.45 : 0.25, color: 0x3a0606, drag: 4, grav: -1.5 })
    if (on) this.wound(on, point, dir, head ? 0.11 : 0.13 + Math.random() * 0.07)
  }

  /** A dark, wet hole where the round went in, stuck to the nearest bone so it moves with the body. */
  private wound(c: Character, point: THREE.Vector3, dir: THREE.Vector3, size: number): void {
    let best: THREE.Bone | null = null, bd = Infinity
    for (const b of c.bones.values()) {
      if (b.userData.severed) continue
      const d = b.getWorldPosition(this.v2).distanceToSquared(point)
      if (d < bd) { bd = d; best = b }
    }
    if (!best) return
    const w = this.wounds[this.nextWound]
    // fewer marks alive on slower phones (each is a draw call): the oldest is moved first
    const cap = FEET.tier() === 'low' ? 16 : FEET.tier() === 'medium' ? 32 : this.wounds.length
    this.nextWound = (this.nextWound + 1) % cap
    w.removeFromParent()
    w.position.copy(point).addScaledVector(dir, -0.012)
    // face the shooter, upright, so the blood runs down
    w.lookAt(this.v.copy(w.position).sub(dir))
    w.rotateZ((Math.random() - 0.5) * 0.4)
    w.scale.setScalar(size)
    w.visible = true
    w.updateMatrixWorld()
    best.attach(w)
    w.userData.owner = c.root
    w.userData.char = c
    const list: THREE.Object3D[] = c.root.userData.wounds ?? (c.root.userData.wounds = [])
    list.push(w)
  }

  /** Step 92: a Brute's plate shot off: blood where it was riveted into it (how much: rules/gorefx.ts by Gore). */
  plate(at: THREE.Vector3, dir: THREE.Vector3): void {
    const b = goreFx(this.level).plateBlood
    if (b <= 0) return
    const k = tierK() * b
    this.drops.emit(at, dir, Math.round(24 * k), [1, 3.5], 0.6, [0.003, 0.011], 0.7)
    this.puffs.burst(at, dir, { count: b > 0.5 ? 3 : 1, speed: 1.4, spread: 0.6, size: [0.05, 0.35], life: 0.7, alpha: 0.45 * b, color: 0x3a0606, drag: 4, grav: -1.5 })
  }

  /** Blood pooling under a body (deaths). */
  bloodPool(x: number, z: number): void {
    if (this.level === 'off') return
    this.splats.add(x, z, this.level === 'full' ? 0.9 + Math.random() * 0.5 : 0.5)
    this.splats.add(x + (Math.random() - 0.5) * 0.5, z + (Math.random() - 0.5) * 0.5, 0.4 + Math.random() * 0.3)
  }

  /**
   * A part came off: the stump (`stump`, the cap from limbs.ts, which carries the cut-out piece) pumps
   * blood, and the piece flies along the bullet. A popped head usually bursts instead.
   */
  sever(id: PartId, from: THREE.Vector3, dir: THREE.Vector3, stump: THREE.Object3D | undefined, mustBurst = false): void {
    if (this.level === 'off') return
    const full = this.level === 'full'
    const k = tierK() * (full ? 1 : 0.4)
    const head = id === 'head'
    const burst = head && full && (mustBurst || Math.random() < GORE.burst)
    if (stump) this.gushes.push({ at: stump, t: (head ? GORE.neckPump : GORE.pump) * (full ? 1 : 0.4), full: head ? GORE.neckPump : GORE.pump })
    // where the part was: the head's middle sits ~12 cm past the neck joint
    const at = this.v.copy(from)
    if (stump) {
      stump.getWorldPosition(at)
      if (head) at.addScaledVector(this.v2.set(0, 1, 0).applyQuaternion(stump.getWorldQuaternion(this.q)), 0.12)
    }
    if (burst) {
      // the head bursts: a heavy spray along the round, skull shards and brain, a dark cloud
      this.drops.emit(at, dir, Math.round(GORE.burstDrops * k), [2.5, 9], 0.55, [0.003, 0.014], 1.2)
      this.drops.emit(at, this.v2.set(0, 1, 0), Math.round(20 * k), [1, 3], 0.8, [0.003, 0.01])
      this.bone.throw(at, dir, Math.round(GORE.burstBone * k), [2.5, 6.5], [0.018, 0.045], () => (Math.random() < 0.4 ? 0x4a5044 : Math.random() < 0.5 ? 0x8a7c68 : 0x5e3a32))
      this.flesh.throw(at, dir, Math.round(GORE.burstFlesh * k), [2, 5.5], [0.02, 0.05], () => (Math.random() < 0.3 ? 0x6e4645 : Math.random() < 0.5 ? 0x420605 : 0x280303))
      this.puffs.burst(at, dir, { count: Math.round(5 * k) + 1, speed: 2.2, spread: 0.6, size: [0.06, 0.45], life: 0.9, alpha: 0.35, color: 0x3a0606, drag: 4, grav: -1.5 })
      return
    }
    this.drops.emit(at, dir, Math.round(30 * k), [2, 6], 0.5, [0.003, 0.012], 0.8)
    this.puffs.burst(at, dir, { count: full ? 4 : 2, speed: 2, spread: 0.6, size: [0.05, 0.45], life: 0.8, alpha: full ? 0.45 : 0.3, color: 0x3a0606, drag: 3, grav: -2 })
    if (!full) return
    if (head) this.flesh.throw(at, dir, Math.round(4 * k), [2, 4], [0.015, 0.03], () => 0x3a0504)
    const piece = stump?.userData.piece as Piece | undefined
    if (piece) this.throwPiece(piece, stump!, dir)
  }

  /** Send the zombie's own lost part flying, posed as it was, tumbling along the bullet. */
  private throwPiece(piece: Piece, stump: THREE.Object3D, dir: THREE.Vector3): void {
    const g = this.pieces[this.nextPiece]
    // Step 97: fewer lying about on Medium and Low (each is up to 11 draws): reuse the oldest sooner
    this.nextPiece = (this.nextPiece + 1) % Math.min(this.pieces.length, QUALITY.limbPieces[FEET.tier()])
    const old = this.flying.findIndex((f) => f.g === g)
    if (old >= 0) this.flying.splice(old, 1)
    // posed as the limb was at the cut: the stored piece is in the lost bone's own frame
    const bone = stump.userData.bone as THREE.Bone | undefined
    if (bone) {
      bone.updateMatrixWorld()
      bone.matrixWorld.decompose(g.position, g.quaternion, this.v2)
    } else {
      stump.getWorldPosition(g.position)
      g.quaternion.setFromUnitVectors(piece.axis, this.v2.set(0, 1, 0).applyQuaternion(stump.getWorldQuaternion(this.q)))
    }
    let k = 0
    for (const c of g.children) {
      if (c.name === 'cap') continue
      const m = c as THREE.Mesh
      const part = piece.parts[k++]
      m.visible = !!part
      if (part) { m.geometry = part.geo; m.material = part.src.material as THREE.Material }
    }
    // the torn end faces back toward where it was attached
    const cap = g.getObjectByName('cap')!
    cap.quaternion.setFromUnitVectors(this.up, this.v.copy(piece.axis).negate())
    cap.scale.setScalar(Math.min(0.07, piece.len * 0.18))
    cap.position.set(0, 0, 0)
    g.visible = true
    g.children[0]!.castShadow = true // flying: its shadow (the main part only)
    const v = dir.clone().setY(0).normalize().multiplyScalar(1.5 + Math.random() * 2.5)
    v.y = 1.8 + Math.random() * 2.2
    this.flying.push({ g, v, w: new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14), t: 0, resting: false, bleed: 1.6 })
  }

  update(dt: number): void {
    // Step 97: a wound mark (a draw each) shows only while its body isn't on its simplest, far model: past ~16 m it
    // is two pixels, and a crowd being shot carried up to 32 of them
    for (const w of this.wounds) if (w.userData.owner) w.visible = (w.userData.char as Character).detail.level !== 'far'
    this.drops.update(dt)
    this.bone.update(dt)
    this.flesh.update(dt)
    const k = tierK()
    // tumbling pieces: gravity, bounce, roll to a stop, then lie there (reused oldest-first)
    for (const f of this.flying) {
      f.t += dt
      if (f.bleed > 0) {
        f.bleed -= dt
        if (Math.random() < dt * 30 * k) this.drops.emit(f.g.position, this.v.set(0, -1, 0), 1, [0.2, 1.2], 0.8, [0.002, 0.007])
      }
      if (f.resting) continue
      f.v.y -= 9.8 * dt
      f.g.position.addScaledVector(f.v, dt)
      f.g.rotation.x += f.w.x * dt; f.g.rotation.y += f.w.y * dt; f.g.rotation.z += f.w.z * dt
      const gy = groundAt(f.g.position.x, f.g.position.z) + 0.05
      if (f.g.position.y < gy) {
        f.g.position.y = gy
        if (f.v.y < -1.5) this.splats.add(f.g.position.x, f.g.position.z, 0.22 + Math.random() * 0.2)
        f.v.y = -f.v.y * 0.25
        f.v.x *= 0.5; f.v.z *= 0.5
        f.w.multiplyScalar(0.45)
        if (f.v.lengthSq() < 0.25) {
          f.resting = true
          f.g.children[0]!.castShadow = false // Step 97: lying flat it throws next to no shadow; one draw less a piece
          // lie along the ground
          f.g.rotation.x = Math.PI / 2 + (Math.random() - 0.5) * 0.3
          f.g.rotation.z = 0
        }
      }
    }
    // stumps pumping: spurts with each heartbeat, weakening
    for (let i = this.gushes.length - 1; i >= 0; i--) {
      const gsh = this.gushes[i]
      gsh.t -= dt
      if (gsh.t <= 0 || !gsh.at.visible) { this.gushes.splice(i, 1); continue }
      const life = gsh.t / gsh.full
      const beat = Math.max(0, Math.sin(gsh.t * 11)) ** 2 // ~1.7 beats a second
      if (Math.random() < dt * GORE.pumpRate * k * (0.25 + beat) * life) {
        gsh.at.getWorldPosition(this.v)
        const d = this.v2.set(0, 1, 0).applyQuaternion(gsh.at.getWorldQuaternion(this.q))
        this.drops.emit(this.v, d, 1, [0.6 + beat * 2.4 * life, 1 + beat * 3 * life], 0.15, [0.003, 0.009], 0)
      }
    }
  }
}
