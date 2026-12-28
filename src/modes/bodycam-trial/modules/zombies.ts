// Bodycam Trial (pillar 6): zombies. Hunched ragged infected that lurch on a dragged leg, then burst into a
// jerky sprint with arms flailing; a shot snaps them back at once; a kill drops them in an instant
// articulated crumple that settles on the floor, against walls and down stairs.
//
// Pure behaviour, pose, ragdoll and hit maths live beside this file (zombieBrain/Pose/Ragdoll/Hit/Director)
// and are tested without three. This module owns the meshes, the scene probe and the frame loop.
//
// The world is whatever the other modules built: floors, stairs and walls are found by raycasting the
// scene's opaque meshes (cached per 10 cm cell), so it works on the scaffold's blockout corridor and on a
// replacement asylum alike. A level may place `userData.bodycamZombieSpawn = true` objects as spawn points
// and mark geometry `userData.bodycamNoCollide = true` to keep it out of the probe.
//
// For other modules: every zombie is in `state.zombies` as `{ root, alive }`; `root.userData.bodycamZombie`
// has `{ head, chest, kind, mode() }`. Events go out as `window` CustomEvent 'bodycam:zombie' with
// detail `{ type: 'notice'|'windup'|'burst'|'strike'|'groan'|'flinch'|'death'|'hit-corpse', x, y, z, kind }`.
// Tuning/QA handle: `scene.userData.bodycamZombies` has spawn(x, z, kind?, aware?), kill(id?), list(),
// brains(), pause(on) and probe(); e.g. `bodycamTrial.scene.userData.bodycamZombies.spawn(0, -3)`.
import * as THREE from 'three'
import { B, BONE_COUNT, OFFSET, PARENT, POINT_COUNT, P, makePose, posedPoints, type Placement, type Pose } from '../zombieRig.ts'
import { alert, createBrain, hitBrain, rng, stepBrain, type Brain, type ZombieKind } from '../zombieBrain.ts'
import { zombiePose } from '../zombiePose.ts'
import { RAG_FRAMES, ZombieRagdoll, ragdollFrames, type RagdollWorld, type Wall } from '../zombieRagdoll.ts'
import { hitTest, rayNear, type BodyHit } from '../zombieHit.ts'
import { DIRECTOR, Director, budget, corpseToClear, pickSpawn, type Budget, type SpawnCandidate } from '../zombieDirector.ts'
import { createZombieAssets, createZombieBody, type ZombieAssets, type ZombieBody } from '../zombieMesh.ts'

// Structural subset of the scaffold's BodycamAPI, so this file type-checks and imports on its own.
interface ZombieState {
  time: number
  player: { position: THREE.Vector3; velocity?: THREE.Vector3; yaw?: number }
  zombies?: { root: THREE.Object3D; alive: boolean }[]
}
interface ZombieHooks {
  order?: number
  onUpdate?(dt: number): void
  onShot?(): void
  dispose?(): void
}
interface ZombieHost {
  scene: THREE.Scene
  camera: THREE.Camera
  settings?: { quality?: string }
  state: ZombieState
  register(hooks: ZombieHooks): void
}

export function registerBodycamModule(api: ZombieHost): void {
  let system: ZombieSystem | null = null
  api.register({
    order: 20,
    onUpdate(dt) {
      // Built on the first frame, after every module's init has put its corridor in the scene.
      system ??= new ZombieSystem(api)
      system.update(dt)
    },
    onShot() {
      system?.shot()
    },
    dispose() {
      system?.dispose()
      system = null
    },
  })
}

// --- scene probe -----------------------------------------------------------------------------------------
const _o = new THREE.Vector3()
const _d = new THREE.Vector3()
const _n = new THREE.Vector3()
const _m3 = new THREE.Matrix3()
const _m4 = new THREE.Matrix4()
const DOWN = new THREE.Vector3(0, -1, 0)
const PROBE_OFFSETS = [[0, 0], [0.023, 0.017], [-0.019, -0.026], [0.031, -0.021], [-0.027, 0.029]]

function worldNormal(hit: THREE.Intersection, out: THREE.Vector3): THREE.Vector3 {
  if (!hit.face) return out.set(0, 1, 0)
  out.copy(hit.face.normal)
  const mesh = hit.object as THREE.Mesh
  _m4.copy(mesh.matrixWorld)
  if (hit.instanceId !== undefined && (mesh as THREE.InstancedMesh).isInstancedMesh) {
    const im = new THREE.Matrix4()
    ;(mesh as THREE.InstancedMesh).getMatrixAt(hit.instanceId, im)
    _m4.multiply(im)
  }
  return out.applyMatrix3(_m3.getNormalMatrix(_m4)).normalize()
}

function solid(o: THREE.Object3D): boolean {
  const mesh = o as THREE.Mesh
  if (!mesh.isMesh || (o as THREE.SkinnedMesh).isSkinnedMesh || o.userData.bodycamNoCollide) return false
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
  return mats.some(m => m && m.visible && !m.transparent && m.depthWrite)
}

class SceneProbe {
  private ray = new THREE.Raycaster()
  private list: THREE.Object3D[] = []
  private cache = new Map<number, number>()
  private refreshAt = -1
  /** No solid geometry at all (module running alone): treat the world as an open floor. */
  open = true
  markers: THREE.Object3D[] = []
  private scene: THREE.Scene
  private skip: Set<THREE.Object3D>

  constructor(scene: THREE.Scene, skip: THREE.Object3D[]) {
    this.scene = scene
    this.skip = new Set(skip)
  }

  refresh(time: number) {
    if (time < this.refreshAt) return
    this.refreshAt = time + 1.5
    const list: THREE.Object3D[] = [], markers: THREE.Object3D[] = []
    const walk = (o: THREE.Object3D) => {
      if (!o.visible || this.skip.has(o)) return
      if (o.userData.bodycamZombieSpawn) markers.push(o)
      if (solid(o)) list.push(o)
      for (const c of o.children) walk(c)
    }
    walk(this.scene)
    const changed = list.length !== this.list.length || list.some((o, i) => o !== this.list[i])
    this.list = list
    this.markers = markers
    this.open = list.length === 0
    if (changed) this.cache.clear()
  }

  cast(origin: THREE.Vector3, dir: THREE.Vector3, far: number): THREE.Intersection | null {
    if (this.open) return null
    this.ray.set(origin, dir)
    this.ray.near = 0
    this.ray.far = far
    const hits = this.ray.intersectObjects(this.list, false)
    return hits[0] ?? null
  }

  /** Highest upward-facing surface under (x, z) at most 0.5 m above y; NaN if none within 3 m below. */
  floor(x: number, y: number, z: number): number {
    if (this.open) return 0
    const ix = Math.round(x * 10) + 2048, iz = Math.round(z * 10) + 2048, iy = Math.floor((y + 0.5) * 4) + 512
    const key = (iy * 4096 + iz) * 4096 + ix
    const hit = this.cache.get(key)
    if (hit !== undefined) return hit
    if (this.cache.size > 40000) this.cache.clear()
    // Tiled floors have hairline gaps between tiles; a ray down one of them is not a hole. On a miss,
    // try a few points around the cell centre before believing it.
    let h = NaN
    for (const [ox, oz] of PROBE_OFFSETS) {
      _o.set((ix - 2048) / 10 + ox, (iy - 512 + 1) / 4, (iz - 2048) / 10 + oz)
      this.ray.set(_o, DOWN)
      this.ray.far = 3.5
      for (const r of this.ray.intersectObjects(this.list, false)) {
        if (worldNormal(r, _n).y > 0.35) { h = r.point.y; break }
      }
      if (!Number.isNaN(h)) break
    }
    this.cache.set(key, h)
    return h
  }

  /** Horizontal ray: distance and horizontal normal of the first steep surface, or null. */
  wall(x: number, y: number, z: number, dx: number, dz: number, far: number): { dist: number; nx: number; nz: number; x: number; z: number } | null {
    if (this.open) return null
    _o.set(x, y, z)
    _d.set(dx, 0, dz).normalize()
    this.ray.set(_o, _d)
    this.ray.far = far
    for (const r of this.ray.intersectObjects(this.list, false)) {
      const n = worldNormal(r, _n)
      if (Math.abs(n.y) > 0.6) continue
      const l = Math.hypot(n.x, n.z) || 1
      return { dist: r.distance, nx: n.x / l, nz: n.z / l, x: r.point.x, z: r.point.z }
    }
    return null
  }

  /** Wall planes around a spot, for a ragdoll. */
  walls(x: number, y: number, z: number): Wall[] {
    const out: Wall[] = []
    for (const h of [0.25, 0.8]) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2
        const w = this.wall(x, y + h, z, Math.sin(a), Math.cos(a), 1.8)
        if (!w) continue
        const d = w.nx * w.x + w.nz * w.z
        if (out.some(o => o.nx * w.nx + o.nz * w.nz > 0.95 && Math.abs(o.d - d) < 0.06)) continue
        out.push({ nx: w.nx, nz: w.nz, d, cx: w.x, cz: w.z, reach: 1.1 })
        if (out.length >= 10) return out
      }
    }
    return out
  }
}

// --- blood -------------------------------------------------------------------------------------------------
function discTexture(inner: string, outer: string, size = 64): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  gr.addColorStop(0, inner)
  gr.addColorStop(1, outer)
  g.fillStyle = gr
  g.fillRect(0, 0, size, size)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Irregular splat: a disc with a ragged edge and a few satellite drops. */
function poolTexture(seed: number): THREE.CanvasTexture {
  const size = 128, r = rng(seed)
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'
  g.beginPath()
  const n = 22
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2, rad = size * (0.3 + r() * 0.12)
    const x = size / 2 + Math.cos(a) * rad, y = size / 2 + Math.sin(a) * rad
    if (i) g.lineTo(x, y)
    else g.moveTo(x, y)
  }
  g.fill()
  for (let i = 0; i < 9; i++) {
    const a = r() * Math.PI * 2, d = size * (0.36 + r() * 0.12)
    g.beginPath()
    g.arc(size / 2 + Math.cos(a) * d, size / 2 + Math.sin(a) * d, 1.5 + r() * 4, 0, Math.PI * 2)
    g.fill()
  }
  const t = new THREE.CanvasTexture(c)
  return t
}

class Blood {
  readonly group = new THREE.Group()
  private count = 96
  private pos = new Float32Array(this.count * 3)
  private vel = new Float32Array(this.count * 3)
  private life = new Float32Array(this.count)
  private floorY = new Float32Array(this.count)
  private next = 0
  private drops: THREE.Points
  private dropMat: THREE.PointsMaterial
  private dropTex = discTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 32)
  private mistTex = discTexture('rgba(255,255,255,0.9)', 'rgba(255,255,255,0)')
  private mists: { sprite: THREE.Sprite; t: number }[] = []
  private poolGeo = new THREE.PlaneGeometry(1, 1)
  private poolMats: THREE.MeshStandardMaterial[] = []
  private poolTex: THREE.CanvasTexture[] = []

  constructor() {
    this.group.name = 'Bodycam zombie blood'
    this.pos.fill(-1000)
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage))
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4)
    this.dropMat = new THREE.PointsMaterial({ color: 0x3c0604, size: 0.028, map: this.dropTex, alphaTest: 0.45, transparent: false })
    this.drops = new THREE.Points(geo, this.dropMat)
    this.drops.frustumCulled = false
    this.group.add(this.drops)
    for (let i = 0; i < 4; i++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.mistTex, color: 0x5c0b08, transparent: true, depthWrite: false, opacity: 0 }))
      sprite.visible = false
      this.group.add(sprite)
      this.mists.push({ sprite, t: 1 })
    }
    this.poolGeo.rotateX(-Math.PI / 2)
    for (let i = 0; i < 3; i++) {
      const tex = poolTexture(i * 7 + 3)
      this.poolTex.push(tex)
      this.poolMats.push(new THREE.MeshStandardMaterial({
        color: 0x190201, roughness: 0.1, metalness: 0, alphaMap: tex, transparent: true, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      }))
    }
  }

  /** A bullet strike: a spray out of the exit side and a mist that hangs for a moment. */
  hit(p: THREE.Vector3, d: THREE.Vector3, floorY: number, amount: number) {
    const n = Math.round(9 + amount * 8)
    for (let k = 0; k < n; k++) {
      const i = this.next++ % this.count
      const spread = 0.9
      const back = k < 3 ? -0.5 : 1 // a few come back out of the entry wound
      this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z
      const s = 1.2 + Math.random() * 2.6
      this.vel[i * 3] = (d.x * back + (Math.random() - 0.5) * spread) * s
      this.vel[i * 3 + 1] = (d.y * back + (Math.random() - 0.2) * spread) * s
      this.vel[i * 3 + 2] = (d.z * back + (Math.random() - 0.5) * spread) * s
      this.life[i] = 0.5 + Math.random() * 0.5
      this.floorY[i] = floorY
    }
    const mist = this.mists.find(m => m.t >= 1) ?? this.mists[0]
    mist.t = 0
    mist.sprite.visible = true
    mist.sprite.position.copy(p).addScaledVector(d, 0.06)
  }

  update(dt: number) {
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) continue
      this.life[i] -= dt
      this.vel[i * 3 + 1] -= 9.8 * dt
      for (let k = 0; k < 3; k++) this.pos[i * 3 + k] += this.vel[i * 3 + k] * dt
      if (this.life[i] <= 0 || this.pos[i * 3 + 1] < this.floorY[i]) {
        this.life[i] = 0
        this.pos[i * 3 + 1] = -1000
      }
    }
    ;(this.drops.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
    for (const m of this.mists) {
      if (m.t >= 1) continue
      m.t = Math.min(1, m.t + dt / 0.35)
      const e = 1 - (1 - m.t) * (1 - m.t)
      m.sprite.scale.setScalar(0.08 + e * 0.42)
      ;(m.sprite.material as THREE.SpriteMaterial).opacity = 0.75 * (1 - m.t)
      if (m.t >= 1) m.sprite.visible = false
    }
  }

  pool(x: number, y: number, z: number, seed: number): THREE.Mesh {
    const mesh = new THREE.Mesh(this.poolGeo, this.poolMats[seed % this.poolMats.length])
    mesh.position.set(x, y + 0.004, z)
    mesh.rotation.y = (seed * 2.399) % (Math.PI * 2)
    mesh.scale.setScalar(0.01)
    mesh.receiveShadow = true
    mesh.renderOrder = 1
    this.group.add(mesh)
    return mesh
  }

  dispose() {
    this.drops.geometry.dispose()
    this.dropMat.dispose()
    this.dropTex.dispose()
    this.mistTex.dispose()
    for (const m of this.mists) m.sprite.material.dispose()
    this.poolGeo.dispose()
    this.poolMats.forEach(m => m.dispose())
    this.poolTex.forEach(t => t.dispose())
  }
}

// --- the system ------------------------------------------------------------------------------------------
interface Zombie {
  id: number
  brain: Brain
  body: ZombieBody
  pose: Pose
  at: Placement
  points: Float64Array
  entry: { root: THREE.Object3D; alive: boolean }
  ragdoll: ZombieRagdoll | null
  diedAt: number
  pool: THREE.Mesh | null
  poolSize: number
  poolAge: number
}

const BIND_FRAMES_INV: THREE.Quaternion[] = (() => {
  const f = ragdollFrames(posedPoints(makePose(), { x: 0, y: 0, z: 0, heading: 0, scale: 1 }))
  return RAG_FRAMES.map((_, k) => quatFromFrame(f, k).invert())
})()
function quatFromFrame(f: Float64Array, k: number, out = new THREE.Quaternion()): THREE.Quaternion {
  const o = k * 9
  _m4.set(
    f[o], f[o + 3], f[o + 6], 0,
    f[o + 1], f[o + 4], f[o + 7], 0,
    f[o + 2], f[o + 5], f[o + 8], 0,
    0, 0, 0, 1,
  )
  return out.setFromRotationMatrix(_m4)
}
const FRAME_OF_BONE: number[] = (() => {
  const map = new Array<number>(BONE_COUNT).fill(-1)
  RAG_FRAMES.forEach((name, k) => { map[B[name]] = k })
  return map
})()

const KINDS: ZombieKind[] = ['gaunt', 'patient', 'orderly']

class ZombieSystem {
  private host: ZombieHost
  private group = new THREE.Group()
  private assets: ZombieAssets
  private probe: SceneProbe
  private blood = new Blood()
  private director: Director
  private cap: Budget
  private random = rng(0xb0d1)
  private zombies: Zombie[] = []
  private started = false
  private nextId = 1
  private frames = new Float64Array(RAG_FRAMES.length * 9)
  private world = Array.from({ length: BONE_COUNT }, () => new THREE.Quaternion())
  private frustum = new THREE.Frustum()
  private seen = new THREE.Vector3()

  constructor(host: ZombieHost) {
    this.host = host
    this.group.name = 'Bodycam zombies'
    this.group.add(this.blood.group)
    host.scene.add(this.group)
    this.assets = createZombieAssets()
    this.probe = new SceneProbe(host.scene, [this.group, host.camera])
    this.director = new Director(this.random)
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
    this.cap = budget({ coarse, quality: host.settings?.quality ?? 'medium' })
    host.state.zombies ??= []
    host.scene.userData.bodycamZombies = {
      spawn: (x: number, z: number, kind?: ZombieKind, aware = true) => this.spawnAt(x, z, kind, aware),
      kill: (id?: number) => this.zombies.filter(q => q.entry.alive && (id === undefined || q.id === id))
        .forEach(q => this.kill(q, null)),
      list: () => this.zombies.map(q => ({ id: q.id, kind: q.brain.kind, mode: q.brain.mode, x: q.brain.x, z: q.brain.z, alive: q.entry.alive })),
      brains: () => this.zombies.map(q => q.brain),
      pause: (on: boolean) => { this.paused = on },
      probe: () => this.probe,
    }
  }

  private paused = false

  private get player() { return this.host.state.player.position }

  // --- spawning --------------------------------------------------------------------------------------------
  private candidates(min = DIRECTOR.minDist, max = DIRECTOR.maxDist): SpawnCandidate[] {
    const p = this.player
    const view = new THREE.Vector3()
    this.host.camera.getWorldDirection(view)
    view.y = 0
    view.normalize()
    const out: SpawnCandidate[] = []
    const add = (x: number, z: number, marker: boolean) => {
      const y = this.probe.floor(x, p.y + 0.6, z)
      if (Number.isNaN(y) || Math.abs(y - p.y) > 2.5) return
      if (this.zombies.some(q => q.entry.alive && Math.hypot(q.brain.x - x, q.brain.z - z) < 1.2)) return
      const dx = x - p.x, dz = z - p.z, dist = Math.hypot(dx, dz)
      out.push({ x, y, z, dist, view: dist > 0 ? (dx * view.x + dz * view.z) / dist : 1, marker })
    }
    for (const m of this.probe.markers) {
      m.getWorldPosition(_o)
      add(_o.x, _o.z, true)
    }
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + this.random() * 0.2
      const dx = Math.sin(a), dz = Math.cos(a)
      // Free line along the floor at knee and chest height: the candidate is in open corridor, reachable.
      const knee = this.probe.wall(p.x, p.y + 0.4, p.z, dx, dz, max + 0.6)?.dist ?? max + 0.6
      const chest = this.probe.wall(p.x, p.y + 1.2, p.z, dx, dz, max + 0.6)?.dist ?? max + 0.6
      const free = Math.min(knee, chest) - 0.5
      if (free < min) continue
      const d = min + (Math.min(free, max) - min) * (0.4 + this.random() * 0.6)
      add(p.x + dx * d, p.z + dz * d, false)
    }
    return out
  }

  private spawnAt(x: number, z: number, kind?: ZombieKind, aware = false, y?: number): Zombie {
    const seed = Math.floor(this.random() * 1e9)
    const r = rng(seed)
    kind ??= KINDS[Math.floor(r() * KINDS.length)]
    const floor = y ?? this.probe.floor(x, this.player.y + 0.6, z)
    const brain = createBrain({
      seed, kind, x, z, y: Number.isNaN(floor) ? this.player.y : floor, aware,
      heading: Math.atan2(this.player.x - x, this.player.z - z) + (r() - 0.5) * (aware ? 0.6 : 3),
    })
    const body = createZombieBody(this.assets, kind)
    const at: Placement = { x, y: brain.y, z, heading: brain.heading, scale: 0.93 + r() * 0.11 }
    body.root.scale.setScalar(at.scale)
    const entry = { root: body.root as THREE.Object3D, alive: true }
    const zombie: Zombie = {
      id: this.nextId++, brain, body, pose: makePose(), at, points: new Float64Array(POINT_COUNT * 3), entry,
      ragdoll: null, diedAt: 0, pool: null, poolSize: 0, poolAge: 0,
    }
    body.root.userData.bodycamZombie = {
      id: zombie.id, kind, head: body.bones[B.head], chest: body.bones[B.chest], mode: () => brain.mode,
    }
    this.group.add(body.root)
    this.zombies.push(zombie)
    this.host.state.zombies?.push(entry)
    this.pose(zombie)
    return zombie
  }

  /** Bodies already lying about when the trial opens, slumped against a wall where there is one. */
  private spawnCorpse(c: SpawnCandidate) {
    let best: ReturnType<SceneProbe['wall']> = null
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      const w = this.probe.wall(c.x, c.y + 0.5, c.z, Math.sin(a), Math.cos(a), 1.6)
      if (w && (!best || w.dist < best.dist)) best = w
    }
    const x = best ? best.x + best.nx * 0.36 : c.x, z = best ? best.z + best.nz * 0.36 : c.z
    const q = this.spawnAt(x, z, undefined, false, c.y)
    // Facing away from the wall (or anywhere), dropped backward into it: it slides down and sits.
    q.brain.heading = best ? Math.atan2(best.nx, best.nz) + (this.random() - 0.5) * 0.5 : this.random() * Math.PI * 2
    q.brain.events.length = 0
    this.pose(q)
    const back = { x: -Math.sin(q.brain.heading), z: -Math.cos(q.brain.heading) }
    this.kill(q, null, { dx: back.x, dy: 0, dz: back.z, x: q.points[P.chest * 3], y: q.points[P.chest * 3 + 1], z: q.points[P.chest * 3 + 2] }, true)
    q.ragdoll?.settle()
    if (q.ragdoll) this.applyRagdoll(q)
    this.restCorpse(q, true)
  }

  private start() {
    this.started = true
    const r = this.random
    const corpses = pickN(this.candidates(2.2, 8), DIRECTOR.startCorpses, r)
    corpses.forEach(c => this.spawnCorpse(c))
    // One standing unaware in the dark down the corridor ahead, one already coming from elsewhere.
    for (let i = 0; i < DIRECTOR.startAlive && i < this.cap.alive; i++) {
      const c = i === 0
        ? pickSpawn(this.candidates(4.5, 11), r, { minDist: 4.5, inView: true })
        : pickSpawn(this.candidates(3.5, 11), r, { minDist: 3.5 })
      if (c) this.spawnAt(c.x, c.z, undefined, i > 0, c.y)
    }
  }

  // --- frame -----------------------------------------------------------------------------------------------
  update(dt: number) {
    const state = this.host.state
    this.probe.refresh(state.time)
    if (!this.started) this.start()
    if (this.paused) dt = 0
    const alive = this.zombies.filter(q => q.entry.alive)
    if (dt > 0 && this.director.tick(dt, alive.length, this.cap)) {
      const c = pickSpawn(this.candidates(), this.random)
      if (c) this.spawnAt(c.x, c.z, undefined, true, c.y)
      else this.director.retry()
    }
    for (const q of alive) {
      if (dt > 0) this.think(q, dt)
      this.pose(q)
    }
    if (dt > 0) this.separate(alive)
    let simulating = 0
    for (const q of this.zombies) {
      if (!q.ragdoll || !q.ragdoll.awake) continue
      if (++simulating > this.cap.ragdolls) q.ragdoll.settle(0.6) // over budget: hurry it to rest
      if (!q.ragdoll.update(dt) || !q.ragdoll.awake) this.restCorpse(q, false)
      this.applyRagdoll(q)
    }
    for (const q of this.zombies) {
      if (!q.pool || q.poolAge >= 1) continue
      q.poolAge = Math.min(1, q.poolAge + dt / 7)
      q.pool.scale.setScalar(q.poolSize * (1 - Math.pow(1 - q.poolAge, 2.4)))
    }
    this.blood.update(dt)
    this.clearCorpses()
  }

  private think(q: Zombie, dt: number) {
    const b = q.brain, p = this.player
    const px = b.x, pz = b.z
    stepBrain(b, dt, { x: p.x, z: p.z })
    // Walls: probe the step at knee height and slide along what it meets.
    let mx = b.x - px, mz = b.z - pz
    const moved = Math.hypot(mx, mz)
    if (moved > 1e-5) {
      const w = this.probe.wall(px, b.y + 0.45, pz, mx, mz, moved + 0.32)
      if (w && w.dist < moved + 0.3) {
        const into = mx * w.nx + mz * w.nz
        if (into < 0) { mx -= into * w.nx; mz -= into * w.nz }
        const vin = b.vx * w.nx + b.vz * w.nz
        if (vin < 0) { b.vx -= vin * w.nx; b.vz -= vin * w.nz }
        if (w.dist < 0.28) { mx += w.nx * (0.28 - w.dist); mz += w.nz * (0.28 - w.dist) }
      }
      // Floor: climb stairs, refuse holes, ledges and anything too tall to step.
      const g = this.probe.floor(px + mx, b.y, pz + mz)
      if (Number.isNaN(g) || g - b.y > 0.42 || b.y - g > 0.7) {
        mx = mz = 0
        b.vx *= 0.3
        b.vz *= 0.3
      }
      b.x = px + mx
      b.z = pz + mz
    }
    const g = this.probe.floor(b.x, b.y, b.z)
    if (!Number.isNaN(g)) b.y += (g - b.y) * Math.min(1, dt * 14)
    // Keep the player from walking through it.
    const dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz)
    if (d < 0.5 && d > 1e-4) {
      p.x += (dx / d) * (0.5 - d)
      p.z += (dz / d) * (0.5 - d)
    }
    for (const e of b.events) {
      this.emit(e, q)
      if (e === 'strike') {
        const v = this.host.state.player.velocity
        if (v && d > 1e-4) { v.x += (dx / d) * 1.6; v.z += (dz / d) * 1.6 }
      }
    }
    b.events.length = 0
  }

  private separate(alive: Zombie[]) {
    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) {
        const a = alive[i].brain, b = alive[j].brain
        const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz)
        if (d >= 0.55 || d < 1e-5) continue
        const push = (0.55 - d) / 2
        a.x -= (dx / d) * push; a.z -= (dz / d) * push
        b.x += (dx / d) * push; b.z += (dz / d) * push
      }
    }
  }

  private pose(q: Zombie) {
    const b = q.brain, bones = q.body.bones
    zombiePose(b, q.pose)
    const rot = q.pose.rot
    for (let i = 0; i < BONE_COUNT; i++) bones[i].rotation.set(rot[i * 3], rot[i * 3 + 1], rot[i * 3 + 2])
    bones[B.hips].position.set(OFFSET[0][0] + q.pose.hips[0], OFFSET[0][1] + q.pose.hips[1], OFFSET[0][2] + q.pose.hips[2])
    q.at.x = b.x; q.at.y = b.y; q.at.z = b.z; q.at.heading = b.heading
    q.body.root.position.set(b.x, b.y, b.z)
    q.body.root.rotation.set(0, b.heading, 0)
    posedPoints(q.pose, q.at, q.points)
  }

  // --- shooting --------------------------------------------------------------------------------------------
  shot() {
    const cam = this.host.camera, p = this.player
    cam.updateMatrixWorld()
    const o = cam.getWorldPosition(new THREE.Vector3())
    const d = cam.getWorldDirection(new THREE.Vector3())
    for (const q of this.zombies) if (q.entry.alive && alert(q.brain, p.x, p.z)) this.drain(q)
    const wall = this.probe.cast(o, d, 80)
    const maxT = wall ? wall.distance : 80
    let best: { q: Zombie; hit: BodyHit } | null = null
    for (const q of this.zombies) {
      const pts = q.ragdoll ? q.ragdoll.p : q.points
      if (!rayNear(o.x, o.y, o.z, d.x, d.y, d.z, pts[P.chest * 3], pts[P.chest * 3 + 1], pts[P.chest * 3 + 2], 1.4)) continue
      const hit = hitTest(pts, o.x, o.y, o.z, d.x, d.y, d.z, best ? best.hit.t : maxT)
      if (hit) best = { q, hit }
    }
    if (!best) return
    const { q, hit } = best
    const hp = new THREE.Vector3(hit.x, hit.y, hit.z)
    this.blood.hit(hp, d, q.brain.y + 0.02, hit.part === 'head' ? 1 : 0.6)
    if (!q.entry.alive) {
      if (q.ragdoll) {
        q.ragdoll.nudge(hit.x, hit.y, hit.z, d.x, d.y, d.z, 1)
        q.body.mesh.frustumCulled = false
      }
      this.emit('hit-corpse', q)
      return
    }
    const res = hitBrain(q.brain, { part: hit.part, dx: d.x, dy: d.y, dz: d.z })
    if (res?.killed) this.kill(q, hit, { dx: d.x, dy: d.y, dz: d.z, x: hit.x, y: hit.y, z: hit.z })
    else this.pose(q) // the flinch shows on the very next frame drawn
    this.drain(q)
  }

  private drain(q: Zombie) {
    for (const e of q.brain.events) this.emit(e, q)
    q.brain.events.length = 0
  }

  private emit(type: string, q: Zombie) {
    if (typeof window === 'undefined' || typeof CustomEvent !== 'function') return
    const pts = q.ragdoll ? q.ragdoll.p : q.points
    window.dispatchEvent(new CustomEvent('bodycam:zombie', {
      detail: { type, id: q.id, kind: q.brain.kind, x: pts[P.chest * 3], y: pts[P.chest * 3 + 1], z: pts[P.chest * 3 + 2] },
    }))
  }

  // --- death -----------------------------------------------------------------------------------------------
  private kill(q: Zombie, hit: BodyHit | null, push?: { dx: number; dy: number; dz: number; x: number; y: number; z: number }, quiet = false) {
    const b = q.brain
    if (b.mode !== 'dead') {
      b.mode = 'dead'
      b.events.push('death')
    }
    if (quiet) b.events.length = 0
    q.entry.alive = false
    q.diedAt = this.host.state.time
    const world = this.ragdollWorld(b.x, b.y, b.z)
    const strength = hit?.part === 'head' ? 1.25 : hit ? 0.9 : 0.8
    q.ragdoll = new ZombieRagdoll({
      points: q.points, vx: b.vx, vz: b.vz, fx: Math.sin(b.heading), fz: Math.cos(b.heading),
      buckle: b.speed > 2 ? 0.45 : 0.85,
      hit: push ? { ...push, strength } : undefined,
    }, world)
    q.body.mesh.frustumCulled = false
    // Slack jaw, loose head.
    q.body.bones[B.jaw].rotation.set(0.42, 0, 0)
    q.body.bones[B.head].rotation.set(0.1, 0, (this.random() - 0.5) * 0.5)
    // Root keeps its transform; the ragdoll writes world rotations into the bones.
    q.body.root.updateMatrixWorld(true)
    this.applyRagdoll(q)
    this.drain(q)
  }

  private ragdollWorld(x: number, y: number, z: number): RagdollWorld {
    const walls = this.probe.walls(x, y, z)
    return {
      walls,
      floor: (px, py, pz) => {
        const g = this.probe.floor(px, py, pz)
        return Number.isNaN(g) ? y : g
      },
    }
  }

  private applyRagdoll(q: Zombie) {
    const rag = q.ragdoll
    if (!rag) return
    const f = ragdollFrames(rag.p, this.frames)
    const root = q.body.root, bones = q.body.bones, world = this.world
    const rootQ = root.quaternion
    const tmp = new THREE.Quaternion()
    for (let i = 0; i < BONE_COUNT; i++) {
      const parentQ = i === B.hips ? rootQ : world[PARENT[i]]
      const k = FRAME_OF_BONE[i]
      if (k >= 0) {
        quatFromFrame(f, k, world[i]).multiply(BIND_FRAMES_INV[k])
        bones[i].quaternion.copy(tmp.copy(parentQ).invert().multiply(world[i]))
      } else {
        world[i].copy(parentQ).multiply(bones[i].quaternion)
      }
    }
    _o.set(rag.p[0], rag.p[1], rag.p[2])
    root.worldToLocal(_o)
    bones[B.hips].position.copy(_o)
  }

  private restCorpse(q: Zombie, instant: boolean) {
    const rag = q.ragdoll
    if (!rag) return
    q.body.root.updateMatrixWorld(true)
    q.body.mesh.computeBoundingSphere()
    q.body.mesh.frustumCulled = true
    if (q.pool) return
    // A pool where the trunk lies on the floor (not for a body propped on a step edge).
    const x = (rag.p[0] + rag.p[P.chest * 3]) / 2, z = (rag.p[2] + rag.p[P.chest * 3 + 2]) / 2
    const low = Math.min(rag.p[1], rag.p[P.chest * 3 + 1])
    const g = this.probe.floor(x, low, z)
    const y = Number.isNaN(g) ? q.brain.y : g
    if (low - y > 0.3) return
    q.pool = this.blood.pool(x, y, z, q.id)
    q.poolSize = 0.7 + this.random() * 0.55
    q.poolAge = instant ? 1 : 0
    q.pool.scale.setScalar(instant ? q.poolSize : 0.01)
  }

  private clearCorpses() {
    const dead = this.zombies.filter(q => !q.entry.alive)
    if (dead.length <= this.cap.corpses) return
    const cam = this.host.camera
    cam.updateMatrixWorld()
    this.frustum.setFromProjectionMatrix(_m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse))
    const info = dead.map(q => {
      const pts = q.ragdoll ? q.ragdoll.p : q.points
      this.seen.set(pts[P.chest * 3], pts[P.chest * 3 + 1], pts[P.chest * 3 + 2])
      return {
        age: this.host.state.time - q.diedAt,
        inView: this.frustum.containsPoint(this.seen),
        dist: this.seen.distanceTo(this.player),
      }
    })
    const i = corpseToClear(info, this.cap.corpses)
    if (i >= 0) this.remove(dead[i])
  }

  private remove(q: Zombie) {
    this.group.remove(q.body.root)
    q.body.mesh.skeleton.dispose()
    if (q.pool) this.blood.group.remove(q.pool)
    this.zombies.splice(this.zombies.indexOf(q), 1)
    const list = this.host.state.zombies
    if (list) {
      const i = list.indexOf(q.entry)
      if (i >= 0) list.splice(i, 1)
    }
  }

  dispose() {
    for (const q of this.zombies.slice()) this.remove(q)
    this.host.scene.remove(this.group)
    this.blood.dispose()
    this.assets.dispose()
    delete this.host.scene.userData.bodycamZombies
  }
}

function pickN<T>(list: T[], n: number, random: () => number): T[] {
  const copy = list.slice()
  const out: T[] = []
  while (out.length < n && copy.length) out.push(copy.splice(Math.floor(random() * copy.length), 1)[0])
  return out
}
