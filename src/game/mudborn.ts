// The Mudborn (plan Step 55): the boss. A hulking shape of mud, wire and the dead, made in code (no skeleton: each
// limb is a group the code swings). It rises out of a shell crater in no-man's-land, walks up to stand off from the
// line, and fights from there: mud bombs lobbed into the trench, a wire lash that snares anyone standing up, and a
// call that turns its back while crawlers drag themselves out of the mud. Two glowing weak spots, on the chest and
// the back; the mud soaks most of anything else. Its numbers: rules/mudborn.ts.
//
// Under 60k triangles near (about 32k), with a lighter set of the same parts (about 6k) swapped in past LOD_FAR metres.
import * as THREE from 'three'
import { shadowFrom } from '../engine/shadowlod.ts'
import { MUDBORN, bossDamage, bombGap, bombAt } from './rules/mudborn.ts'
import { T, groundAt } from './map.ts'
import type { Puffs } from './effects.ts'
import type { Audio } from '../engine/audio.ts'
import { settings, onSettings } from '../engine/settings.ts'
import { goreFx } from './rules/gorefx.ts'

/** Past this far from the camera, the light parts. */
const LOD_FAR = 32

// ---- the look

function hash(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453
  return s - Math.floor(s)
}
/** Smooth 3D value noise, 0..1. */
function noise(x: number, y: number, z: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z)
  const fx = x - ix, fy = y - iy, fz = z - iz
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz)
  const l = (a: number, b: number, t: number) => a + (b - a) * t
  const c = (dx: number, dy: number, dz: number) => hash(ix + dx, iy + dy, iz + dz)
  return l(l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v), l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v), w)
}

/** How far toward flesh the flesh patches go at full gore (Gore Reduced / Off: rules/gorefx.ts mudFlesh). */
const MUD_FLESH = 0.7
const MUD_DARK = new THREE.Color(0x2a2118), MUD = new THREE.Color(0x4a3a28), CLAY = new THREE.Color(0x6d5a40), FLESH = new THREE.Color(0x5e3b32)

/** Lumpy mud over a shape: push each vertex out along its normal by noise, and colour it wet, dry or flesh. */
function mudify(g: THREE.BufferGeometry, amp: number, seed: number): THREE.BufferGeometry {
  g.computeVertexNormals()
  const p = g.attributes.position as THREE.BufferAttribute, n = g.attributes.normal as THREE.BufferAttribute
  const col = new Float32Array(p.count * 3)
  // Step 92: kept to recolour live by the Gore setting: the mud alone, and how far each vertex moves toward the flesh
  const mud = new Float32Array(p.count * 3), dF = new Float32Array(p.count * 3)
  const c = new THREE.Color(), m = new THREE.Color()
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const big = noise(x * 1.7 + seed, y * 1.7, z * 1.7) - 0.5
    const small = noise(x * 6 + seed, y * 6 + 3, z * 6) - 0.5
    const d = amp * (big * 1.4 + small * 0.45)
    p.setXYZ(i, x + n.getX(i) * d, y + n.getY(i) * d, z + n.getZ(i) * d)
    const wet = noise(x * 2.3, y * 2.3 + seed, z * 2.3)
    c.copy(MUD).lerp(wet > 0.55 ? MUD_DARK : CLAY, Math.abs(wet - 0.55) * 1.6)
    const shade = 0.85 + small * 0.4
    m.copy(c).multiplyScalar(shade)
    if (noise(x * 3 + 9, y * 3, z * 3 + seed) > 0.78) { // the dead it's made of, showing through
      dF[i * 3] = (FLESH.r * shade - m.r); dF[i * 3 + 1] = (FLESH.g * shade - m.g); dF[i * 3 + 2] = (FLESH.b * shade - m.b)
      c.lerp(FLESH, MUD_FLESH)
    }
    c.multiplyScalar(shade)
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b
    mud[i * 3] = m.r; mud[i * 3 + 1] = m.g; mud[i * 3 + 2] = m.b
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.userData.mud = mud; g.userData.dF = dF
  g.computeVertexNormals()
  return g
}

function merge(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  // a small merge (indexed geometries, same attributes): enough for our own parts
  const parts = gs.map((g) => (g.index ? g.toNonIndexed() : g))
  const names = Object.keys(parts[0].attributes)
  const out = new THREE.BufferGeometry()
  for (const name of names) {
    const size = parts[0].attributes[name].itemSize
    const total = parts.reduce((s, g) => s + g.attributes[name].count, 0)
    const arr = new Float32Array(total * size)
    let o = 0
    for (const g of parts) { arr.set(g.attributes[name].array as Float32Array, o); o += g.attributes[name].count * size }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size))
  }
  // Step 92: the mud / flesh arrays too (per vertex, so through the index like toNonIndexed does)
  if (gs.every((g) => g.userData.mud)) for (const key of ['mud', 'dF']) {
    const arrs = gs.map((g) => {
      const a = g.userData[key] as Float32Array
      if (!g.index) return a
      const idx = g.index.array, o = new Float32Array(idx.length * 3)
      for (let i = 0; i < idx.length; i++) o.set(a.subarray(idx[i] * 3, idx[i] * 3 + 3), i * 3)
      return o
    })
    const o = new Float32Array(arrs.reduce((n, a) => n + a.length, 0))
    let at = 0
    for (const a of arrs) { o.set(a, at); at += a.length }
    out.userData[key] = o
  }
  return out
}
function only(g: THREE.BufferGeometry, keep: string[]): THREE.BufferGeometry {
  for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k)
  return g
}

const mudMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 })
const wireMat = new THREE.MeshStandardMaterial({ color: 0x3a3631, roughness: 0.6, metalness: 0.6 })
const glowMat = new THREE.MeshStandardMaterial({ color: 0xffb060, emissive: 0xff7a1a, emissiveIntensity: 2.2, roughness: 0.4 })

/** A lump of mud: a stretched sphere. hi/lo: its detail. */
function lump(rx: number, ry: number, rz: number, hi: boolean, seed: number, amp = 0.2): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, hi ? 40 : 18, hi ? 28 : 12)
  g.scale(rx, ry, rz)
  return only(mudify(g, amp, seed), ['position', 'normal', 'color'])
}
/** A limb: a capsule hanging down from its pivot (length `len`). */
function limb(r: number, len: number, hi: boolean, seed: number): THREE.BufferGeometry {
  const g = new THREE.CapsuleGeometry(r, len, hi ? 10 : 4, hi ? 28 : 10)
  g.translate(0, -len / 2, 0)
  return only(mudify(g, r * 0.35, seed), ['position', 'normal', 'color'])
}
/** Barbed wire wound round something of radius r: a few loose coils (one geometry). */
function coils(r: number, n: number, hi: boolean, tilt: number): THREE.BufferGeometry {
  const gs: THREE.BufferGeometry[] = []
  for (let i = 0; i < n; i++) {
    const t = new THREE.TorusGeometry(r * (1 + (i % 2) * 0.06), 0.018, hi ? 5 : 3, hi ? 40 : 14)
    t.rotateX(Math.PI / 2 + tilt * (i % 2 ? 1 : -1))
    t.translate(0, (i - (n - 1) / 2) * 0.22, 0)
    gs.push(only(t, ['position', 'normal']))
  }
  return merge(gs)
}

interface Part { mesh: THREE.Mesh; hi: THREE.BufferGeometry; lo: THREE.BufferGeometry }

// ---- the fight

export type BossState = 'off' | 'rise' | 'walk' | 'stand' | 'throw' | 'lash' | 'call' | 'die'

/** What the boss needs from the game each frame. */
export interface BossWorld {
  /** The player's feet, and whether they could be lashed (out in the open, or standing up on the fire step). */
  player: THREE.Vector3
  exposed: boolean
  cam: THREE.Vector3
}

interface Bomb { mesh: THREE.Mesh; t: number; a: THREE.Vector3; b: THREE.Vector3 }

export class Mudborn {
  readonly root = new THREE.Group()
  state: BossState = 'off'
  hp = 0
  maxHp = 1
  /** The game's hooks: a bomb landed at `at`; the lash caught the player (or missed); crawlers called; it died. */
  onSplash: ((at: THREE.Vector3) => void) | null = null
  onLash: ((caught: boolean, from: THREE.Vector3) => void) | null = null
  onCall: ((x: number, z: number, n: number) => void) | null = null
  onDead: ((x: number, z: number) => void) | null = null
  /** The wire's held on the player for this long still (game.ts holds them still). */
  snared = 0

  private body = new THREE.Group()
  private hips = new THREE.Group()
  private legL = new THREE.Group()
  private legR = new THREE.Group()
  private armL = new THREE.Group()
  private armR = new THREE.Group()
  private foreL = new THREE.Group()
  private foreR = new THREE.Group()
  private handL = new THREE.Object3D()
  private handR = new THREE.Object3D()
  private chestSpot = new THREE.Object3D()
  private backSpot = new THREE.Object3D()
  private parts: Part[] = []
  private far = false
  private glow: THREE.Mesh
  private wireLine: THREE.Mesh
  private bombs: Bomb[] = []
  private bombGeo: THREE.BufferGeometry
  private t = 0
  private phase = 0
  private heading = 0
  private turn = 0
  private bombT = 3
  private lashT = 8
  private callT = 14
  private hurtFlash = 0
  private target = new THREE.Vector3()
  private x = 0
  private z = 0
  private y = 0

  constructor(private scene: THREE.Scene, private puffs: Puffs, private audio: Audio) {
    const S = 1
    const add = (parent: THREE.Object3D, hi: THREE.BufferGeometry, lo: THREE.BufferGeometry, mat: THREE.Material = mudMat) => {
      const mesh = new THREE.Mesh(hi, mat)
      mesh.castShadow = true
      shadowFrom(mesh, lo) // Step 97: its shadow from the light set (32k -> 6k triangles in the shadow map)
      parent.add(mesh)
      this.parts.push({ mesh, hi, lo })
      return mesh
    }
    // legs: short thick stumps from the hips
    this.hips.position.y = 1.45 * S
    for (const [leg, sx] of [[this.legL, 1], [this.legR, -1]] as [THREE.Group, number][]) {
      leg.position.set(sx * 0.48, 0, 0)
      this.hips.add(leg)
      add(leg, limb(0.36, 1.05, true, 3 + sx), limb(0.36, 1.05, false, 3 + sx))
    }
    // the body: a great hunched mass, the head sunk low between the shoulders, leaning forward
    this.body.position.y = -0.15
    this.body.rotation.x = 0.28
    this.hips.add(this.body)
    const torso = (hi: boolean) => merge([
      lump(1.05, 0.85, 0.8, hi, 1).translate(0, 0.65, 0),
      lump(1.3, 0.8, 0.95, hi, 2).translate(0, 1.55, 0.05),
      lump(0.45, 0.42, 0.48, hi, 5, 0.06).translate(0, 2.25, 0.55),
      lump(0.55, 0.5, 0.5, hi, 6).translate(0.95, 1.95, -0.05),
      lump(0.55, 0.5, 0.5, hi, 7).translate(-0.95, 1.95, -0.05),
    ])
    add(this.body, torso(true), torso(false))
    // wire wound round the chest, and old metal sunk in it (a helmet, a rifle)
    const metal = (hi: boolean) => {
      const helmet = new THREE.SphereGeometry(0.2, hi ? 14 : 6, hi ? 6 : 3, 0, Math.PI * 2, 0, Math.PI / 2.3)
      helmet.rotateZ(0.9).translate(-0.85, 1.35, 0.65)
      const rifle = new THREE.BoxGeometry(0.05, 0.08, 1.25)
      rifle.rotateX(0.5).rotateY(-0.6).translate(0.6, 1.05, -0.75)
      return merge([coils(1.18, 3, hi, 0.25).translate(0, 1.35, 0.05), only(helmet, ['position', 'normal']), only(rifle, ['position', 'normal'])])
    }
    add(this.body, metal(true), metal(false), wireMat)
    // the weak spots: a glowing wound in the chest and one between the shoulder blades, and two eyes
    const glowGeo = (hi: boolean) => {
      const seg = hi ? 16 : 8
      const spot = (x: number, y: number, z: number, r: number) => only(new THREE.SphereGeometry(r, seg, seg >> 1).scale(1, 1.25, 0.55).translate(x, y, z), ['position', 'normal'])
      return merge([spot(0.05, 1.35, 0.8, 0.28), spot(0, 1.7, -0.92, 0.27), spot(0.16, 2.33, 0.98, 0.05), spot(-0.16, 2.33, 0.98, 0.05)])
    }
    this.glow = add(this.body, glowGeo(true), glowGeo(false), glowMat)
    this.glow.castShadow = false
    this.chestSpot.position.set(0.05, 1.35, 0.82); this.body.add(this.chestSpot)
    this.backSpot.position.set(0, 1.7, -0.95); this.body.add(this.backSpot)
    // long arms, knuckles near the ground
    for (const [arm, fore, hand, sx] of [[this.armL, this.foreL, this.handL, 1], [this.armR, this.foreR, this.handR, -1]] as [THREE.Group, THREE.Group, THREE.Object3D, number][]) {
      arm.position.set(sx * 1.25, 1.95, 0)
      arm.rotation.z = sx * 0.18
      this.body.add(arm)
      add(arm, limb(0.32, 1.05, true, 10 + sx), limb(0.32, 1.05, false, 10 + sx))
      fore.position.y = -1.35
      fore.rotation.x = -0.35
      arm.add(fore)
      const foreGeo = (hi: boolean) => merge([limb(0.27, 1.1, hi, 20 + sx), lump(0.38, 0.42, 0.34, hi, 30 + sx).translate(0, -1.45, 0.05)])
      add(fore, foreGeo(true), foreGeo(false))
      add(fore, coils(0.3, 2, true, 0.3).translate(0, -0.55, 0), coils(0.3, 2, false, 0.3).translate(0, -0.55, 0), wireMat)
      hand.position.set(0, -1.5, 0.1)
      fore.add(hand)
    }
    this.root.add(this.hips)
    this.root.visible = false
    scene.add(this.root)
    // the lash: a length of barbed wire from its hand to you (stretched each frame)
    this.wireLine = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 5, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2), wireMat)
    this.wireLine.visible = false
    scene.add(this.wireLine)
    this.bombGeo = lump(0.32, 0.3, 0.32, false, 40, 0.08)
    this.setGore(settings.gore)
    onSettings((st) => this.setGore(st.gore))
  }

  private goreNow = ''
  /** Step 92: how much flesh shows through the mud (Settings > Gore; rules/gorefx.ts), recoloured live. */
  setGore(level: string): void {
    if (level === this.goreNow) return
    this.goreNow = level
    const a = goreFx(level).mudFlesh
    for (const g of [...this.parts.flatMap((p) => [p.hi, p.lo]), this.bombGeo]) {
      const mud = g.userData.mud as Float32Array | undefined, dF = g.userData.dF as Float32Array | undefined
      const col = g.attributes.color as THREE.BufferAttribute | undefined
      if (!mud || !dF || !col || col.array.length !== mud.length) continue
      const c = col.array as Float32Array
      for (let i = 0; i < c.length; i++) c[i] = mud[i] + dF[i] * a
      col.needsUpdate = true
    }
  }

  /** Triangles near and far (the perf budget: under 60k near). */
  triangles(): { near: number; far: number } {
    const n = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3
    return { near: this.parts.reduce((s, p) => s + n(p.hi), 0), far: this.parts.reduce((s, p) => s + n(p.lo), 0) }
  }

  get alive(): boolean { return this.state !== 'off' && this.state !== 'die' }
  get up(): boolean { return this.state !== 'off' }
  get pos(): THREE.Vector3 { return this.root.position }

  /** Rise out of the mud at (x, z), with hp for round `wave` (x the round's health multiplier `mul`). */
  start(x: number, z: number, mul: number): void {
    this.x = x; this.z = z
    this.maxHp = this.hp = Math.round(MUDBORN.hp * mul)
    this.state = 'rise'
    this.t = 0
    this.heading = 0
    this.turn = 0
    this.bombT = 4; this.lashT = MUDBORN.lash.every * 0.6; this.callT = MUDBORN.call.every * 0.6
    this.snared = 0
    this.root.visible = true
    this.root.rotation.set(0, 0, 0)
    this.place()
    this.audio.play('roar', { at: this.root.position.clone().setY(this.y + 3), volume: 1, ref: 30, rate: 0.55, cap: 'mudRise' })
  }

  private place(): void {
    this.y = groundAt(this.x, this.z)
    this.root.position.set(this.x, this.y, this.z)
    this.root.rotation.y = this.heading + this.turn
  }

  /**
   * Does a ray from `o` along `dir` (unit) hit it before `far`? A weak spot counts if the ray reaches it no later
   * than the mud around it.
   */
  hitTest(o: THREE.Vector3, dir: THREE.Vector3, far: number): { t: number; weak: boolean } | null {
    if (!this.alive) return null
    let tBody = Infinity
    const w = new THREE.Vector3()
    const sphere = (c: THREE.Vector3, r: number): number => {
      const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z
      const b = ox * dir.x + oy * dir.y + oz * dir.z
      const cc = ox * ox + oy * oy + oz * oz - r * r
      const h = b * b - cc
      if (h < 0) return Infinity
      const t = -b - Math.sqrt(h)
      return t > 0 ? t : Infinity
    }
    // quick reject: everything is inside 4.5 m of its middle
    w.copy(this.root.position); w.y += 2.6
    if (sphere(w, 4.5) > far && w.distanceTo(o) > 4.5) return null
    this.root.updateMatrixWorld(true)
    const body: [THREE.Object3D, number, number, number, number][] = [
      [this.body, 0, 0.65, 0, 1.0], [this.body, 0, 1.55, 0, 1.2], [this.body, 0, 2.25, 0.55, 0.48],
      [this.body, 0.95, 1.95, 0, 0.55], [this.body, -0.95, 1.95, 0, 0.55],
      [this.legL, 0, -0.5, 0, 0.42], [this.legR, 0, -0.5, 0, 0.42], [this.legL, 0, -1.2, 0, 0.4], [this.legR, 0, -1.2, 0, 0.4],
      [this.armL, 0, -0.5, 0, 0.36], [this.armR, 0, -0.5, 0, 0.36], [this.foreL, 0, -0.6, 0, 0.32], [this.foreR, 0, -0.6, 0, 0.32],
      [this.foreL, 0, -1.45, 0, 0.42], [this.foreR, 0, -1.45, 0, 0.42],
    ]
    for (const [obj, x, y, z, r] of body) {
      w.set(x, y, z); obj.localToWorld(w)
      tBody = Math.min(tBody, sphere(w, r))
    }
    let tWeak = Infinity
    for (const s of [this.chestSpot, this.backSpot]) { s.getWorldPosition(w); tWeak = Math.min(tWeak, sphere(w, 0.36)) }
    const weak = tWeak < far && tWeak <= tBody + 0.25
    const t = weak ? tWeak : tBody
    return t < far ? { t, weak } : null
  }

  /** A hit for `amount`; returns true if this one killed it. */
  hit(amount: number, weak: boolean, at: THREE.Vector3, dir: THREE.Vector3): boolean {
    if (!this.alive) return false
    this.hp -= bossDamage(amount, weak)
    this.hurtFlash = weak ? 1 : 0.4
    this.puffs.burst(at, dir.clone().negate(), { count: weak ? 6 : 3, speed: weak ? 3 : 2, spread: 0.6, size: [0.08, 0.5], life: 0.9, alpha: 0.6, color: weak && goreFx(settings.gore).bossIchor ? 0x8a4a20 : 0x3d3022, drag: 3, grav: -4 })
    if (this.hp <= 0) { this.die(); return true }
    return false
  }

  /** A blast (grenade, shell) of `dmg` reaching it: the mud takes it. */
  blast(at: THREE.Vector3, dmg: number): boolean {
    if (!this.alive || dmg <= 0) return false
    const dir = this.root.position.clone().sub(at).setY(0).normalize()
    return this.hit(dmg, false, at, dir)
  }

  private die(): void {
    this.hp = 0
    this.state = 'die'
    this.t = 0
    this.snared = 0
    this.wireLine.visible = false
    this.audio.play('roar', { at: this.root.position.clone().setY(this.y + 3), volume: 1, ref: 30, rate: 0.4, cap: 'mudDie' })
    this.onDead?.(this.x, this.z)
  }

  /** Clear it away (a new game). */
  reset(): void {
    this.state = 'off'
    this.root.visible = false
    this.wireLine.visible = false
    this.snared = 0
    for (const b of this.bombs) this.scene.remove(b.mesh)
    this.bombs.length = 0
  }

  update(dt: number, w: BossWorld): void {
    this.updateBombs(dt)
    if (this.state === 'off') return
    this.t += dt
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 3)
    glowMat.emissiveIntensity = 2.2 + Math.sin(this.t * 3.1) * 0.5 + this.hurtFlash * 3
    // near or far set
    const far = w.cam.distanceTo(this.root.position) > LOD_FAR
    if (far !== this.far) { this.far = far; for (const p of this.parts) p.mesh.geometry = far ? p.lo : p.hi }
    const frac = this.hp / this.maxHp
    const toP = Math.atan2(w.player.x - this.x, w.player.z - this.z)
    const face = (k: number) => { let d = toP - this.heading; d = Math.atan2(Math.sin(d), Math.cos(d)); this.heading += d * Math.min(1, dt * k) }
    // a slow breath and a sway, always
    this.body.rotation.z = Math.sin(this.t * 0.7) * 0.04
    let swing = 0
    switch (this.state) {
      case 'rise': {
        const k = Math.min(1, this.t / MUDBORN.rise)
        this.place()
        this.root.position.y = this.y - MUDBORN.height * (1 - k) ** 1.4
        this.armL.rotation.x = this.armR.rotation.x = -2.4 * (1 - k) - 0.2
        if (Math.random() < dt * 14) this.mudSpray(1.6 + Math.random() * 1.4, 0.6)
        if (k >= 1) { this.state = 'walk'; this.t = 0 }
        break
      }
      case 'walk': {
        const stop = T.front - (frac > MUDBORN.hurtAt ? MUDBORN.standOff : MUDBORN.standOffHurt)
        this.target.set(THREE.MathUtils.clamp(w.player.x, T.x0 + 6, T.x1 - 6), 0, stop)
        const dx = this.target.x - this.x, dz = this.target.z - this.z, d = Math.hypot(dx, dz)
        if (d < 0.6) { this.state = 'stand'; break }
        this.heading += Math.atan2(Math.sin(Math.atan2(dx, dz) - this.heading), Math.cos(Math.atan2(dx, dz) - this.heading)) * Math.min(1, dt * 1.5)
        const v = MUDBORN.speed * dt
        this.x += Math.sin(this.heading) * v; this.z += Math.cos(this.heading) * v
        this.phase += dt * 2.4
        swing = 1
        this.place()
        this.tick(dt, w, frac)
        break
      }
      case 'stand': {
        face(1.2)
        this.place()
        // keep up with the player along the line, and come in closer once hurt
        const stop = T.front - (frac > MUDBORN.hurtAt ? MUDBORN.standOff : MUDBORN.standOffHurt)
        if (Math.abs(w.player.x - this.x) > 12 || this.z < stop - 1) { this.state = 'walk'; break }
        this.armL.rotation.x += (-0.25 - this.armL.rotation.x) * Math.min(1, dt * 3)
        this.armR.rotation.x += (-0.25 - this.armR.rotation.x) * Math.min(1, dt * 3)
        this.tick(dt, w, frac)
        break
      }
      case 'throw': { // right arm back and up, then over: the bomb leaves the hand at 0.8 s
        face(2)
        this.place()
        const k = this.t
        this.armR.rotation.x = k < 0.8 ? -0.25 - (k / 0.8) * 2.6 : -2.85 + Math.min(1, (k - 0.8) / 0.25) * 2.9
        if (k >= 0.8 && this.t - dt < 0.8) this.throwBomb(w.player)
        if (k > 1.4) { this.state = 'stand'; this.t = 0 }
        break
      }
      case 'lash': { // the left arm up, shaking the wire, then a crack of it at you
        face(2)
        this.place()
        const L = MUDBORN.lash
        if (this.t < L.warn) {
          this.armL.rotation.x = -2.6 + Math.sin(this.t * 30) * 0.08
          if (Math.random() < dt * 8) this.audio.play('scrape', { at: this.handPos(), volume: 0.8, ref: 14, rate: 1.4 })
        } else if (this.t - dt < L.warn) {
          this.armL.rotation.x = -0.6
          const caught = w.exposed
          if (caught) this.snared = L.hold
          this.onLash?.(caught, this.handPos())
          this.audio.play('wirelash', { at: this.handPos(), volume: 1, ref: 20 })
        }
        // the wire stays on you while you're held
        if (this.snared > 0) {
          this.snared = Math.max(0, this.snared - dt)
          this.stretchWire(this.handPos(), w.player.clone().setY(w.player.y + 1.0))
        } else this.wireLine.visible = false
        if (this.t > L.warn + Math.max(0.6, this.snared > 0 ? L.hold : 0)) { this.state = 'stand'; this.t = 0; this.wireLine.visible = false; this.snared = 0 }
        break
      }
      case 'call': { // it turns its back to the line, arms up, and the dead crawl out of the mud: its back is open
        const C = MUDBORN.call
        const k = this.t
        this.turn = Math.PI * Math.min(1, k / 0.7) * (k < C.turn - 0.7 ? 1 : Math.max(0, (C.turn - k) / 0.7))
        this.place()
        this.armL.rotation.x = this.armR.rotation.x = -2.2 + Math.sin(k * 2) * 0.15
        if (k >= 1 && k - dt < 1) {
          this.onCall?.(this.x, this.z, C.count)
          this.audio.play('roar', { at: this.handPos(), volume: 0.9, ref: 30, rate: 0.7, cap: 'mudCall' })
          for (let i = 0; i < 6; i++) this.mudSpray(2.5 + Math.random() * 3, 0.3)
        }
        if (k > C.turn) { this.turn = 0; this.state = 'stand'; this.t = 0 }
        break
      }
      case 'die': { // it sinks back into the mud, going over backwards
        const k = Math.min(1, this.t / MUDBORN.sink)
        this.root.position.y = this.y - MUDBORN.height * 1.1 * k ** 1.6
        this.root.rotation.x = -0.5 * k
        this.armL.rotation.x = this.armR.rotation.x = -2.5 * Math.min(1, k * 3)
        if (Math.random() < dt * 12 * (1 - k)) this.mudSpray(1.5 + Math.random() * 2, 0.5)
        glowMat.emissiveIntensity = 2.5 * (1 - k)
        if (k >= 1) { this.state = 'off'; this.root.visible = false }
        break
      }
    }
    // the legs stride while it walks; the arms hang and swing
    const s = Math.sin(this.phase) * 0.4 * swing
    this.legL.rotation.x = s; this.legR.rotation.x = -s
    this.hips.position.y = 1.45 + Math.abs(Math.cos(this.phase)) * 0.1 * swing
    if (this.state === 'walk') { this.armL.rotation.x = -0.2 - s * 0.6; this.armR.rotation.x = -0.2 + s * 0.6 }
  }

  /** The clocks while it stands (or walks): bombs, the lash, the call. */
  private tick(dt: number, w: BossWorld, frac: number): void {
    if (Math.hypot(w.player.x - this.x, w.player.z - this.z) > 55) return // too far off to bother with you
    this.bombT -= dt; this.lashT -= dt; this.callT -= dt
    if (this.state !== 'stand') return
    if (this.callT <= 0) { this.callT = MUDBORN.call.every; this.state = 'call'; this.t = 0; return }
    if (this.lashT <= 0 && Math.hypot(w.player.x - this.x, w.player.z - this.z) < 24) { this.lashT = MUDBORN.lash.every; this.state = 'lash'; this.t = 0; return }
    if (this.bombT <= 0) { this.bombT = bombGap(frac); this.state = 'throw'; this.t = 0 }
  }

  private handPos(): THREE.Vector3 { return this.handL.getWorldPosition(new THREE.Vector3()) }

  private stretchWire(a: THREE.Vector3, b: THREE.Vector3): void {
    const m = this.wireLine
    m.visible = true
    m.position.copy(a)
    m.lookAt(b)
    m.scale.set(1, 1, a.distanceTo(b))
  }

  private mudSpray(r: number, up: number): void {
    const a = Math.random() * Math.PI * 2
    const at = new THREE.Vector3(this.x + Math.cos(a) * r, this.y + 0.1, this.z + Math.sin(a) * r)
    this.puffs.burst(at, new THREE.Vector3(Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3), { count: 3, speed: 4 * up + 1, spread: 0.5, size: [0.1, 0.6], life: 1.2, alpha: 0.6, color: 0x33281d, drag: 2, grav: -6 })
  }

  private throwBomb(target: THREE.Vector3): void {
    const a = this.handR.getWorldPosition(new THREE.Vector3())
    // where you are, give or take a little
    const b = new THREE.Vector3(target.x + (Math.random() - 0.5) * 1.6, 0, target.z + (Math.random() - 0.5) * 1.6)
    b.y = groundAt(b.x, b.z)
    if (b.z > T.front) b.y = Math.min(b.y, target.y) // into the trench: down to its floor
    const mesh = new THREE.Mesh(this.bombGeo, mudMat)
    mesh.position.copy(a)
    this.scene.add(mesh)
    this.bombs.push({ mesh, t: 0, a, b })
    this.audio.play('zattack', { at: a, volume: 1, ref: 20, rate: 0.5 })
  }

  private updateBombs(dt: number): void {
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const bm = this.bombs[i]
      bm.t += dt / MUDBORN.bomb.flight
      const u = Math.min(1, bm.t)
      const [x, y, z] = bombAt(u, bm.a.x, bm.a.y, bm.a.z, bm.b.x, bm.b.y, bm.b.z, 4)
      bm.mesh.position.set(x, y, z)
      bm.mesh.rotation.x += dt * 5
      if (u >= 1) {
        this.scene.remove(bm.mesh)
        this.bombs.splice(i, 1)
        this.puffs.burst(bm.b, new THREE.Vector3(0, 1, 0), { count: 10, speed: 5, spread: 0.9, size: [0.1, 0.7], life: 1.4, alpha: 0.7, color: 0x2e241a, drag: 2, grav: -7 })
        this.puffs.burst(bm.b, new THREE.Vector3(0, 1, 0), { count: 3, speed: 0.8, spread: 1, size: [0.4, 1.6], life: 2.5, alpha: 0.25, color: 0x4a3f33, drag: 1, grav: 0.2 })
        this.audio.play('thud', { at: bm.b, volume: 1, ref: 8, rate: 0.6 })
        this.onSplash?.(bm.b)
      }
    }
  }
}
