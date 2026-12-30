// The shared realistic gun system (src/shared/arsenal) adapted to the WW1 trench game's view model.
// viewmodel.ts loads this with import() and keeps its stock look until it is in, and for good if it
// fails. The period guns keep their shapes, sleeves, bayonets, sights, ammo rules and swaps. What
// changes:
//  - wear: the shared finish tiles (relief, roughness, metal) laid over the stock walnut, steel, brass,
//    grips and slings of the gun in your hands. The stock colour maps and the medal finishes stay.
//  - light: the world's own lights (moon, fires, flares, the searchlight, the muzzle flash) glint off
//    the steel, through the shared view-space reflection. No new lights, no cube capture.
//  - recoil: weighted shoulder recoil and settling (recoil.ts) instead of the stock spring.
//  - the report: the shared muzzle flash on the gun in the view model's pass (flash.ts), and the
//    shared smoke in the world, placed so it starts at the view model's muzzle on screen. Spent cases
//    are thrown into the world with the shared case physics and land on the floor, as the trench's
//    own rifle, pistol and shotgun cases.
// Each gun's numbers come from its file in guns/ (registry.ts).
import * as THREE from 'three'
import { brass as brassFinish, createEffects, createReflections, rng } from '../../shared/arsenal/index.ts'
import { BRASS, advanceCase, eject as ejectCase, type Aim, type Case as Spent, type Vec } from '../../shared/arsenal/particles.ts'
import { budget, type Quality } from '../../shared/arsenal/finish.ts'
import { settings } from '../../engine/settings.ts'
import { FPS } from '../../engine/fps.ts'
import { caseGeometry, gunMats, shellGeometry, type GunDef, type GunModel } from '../guns.ts'
import type { CaseKind } from '../viewmodel.ts'
import { trenchGuns, type TrenchRegistry } from './registry.ts'
import { ROLES, type Role, type TrenchGunProfile, type Wear } from './profiles.ts'
import { ShoulderRecoil } from './recoil.ts'
import { createMuzzleFlash } from './flash.ts'
import { STOCK_FLASH_HIDE, Velocity, floorBelow, lensScale, quality as toQuality, wearTile } from './surface.ts'

// Every period-gun file registers itself. A later step drops its own file in guns/.
import.meta.glob(['./guns/*.ts', '!./guns/*.test.ts'], { eager: true })

export interface ArsenalHost {
  /** The view model's own little scene and lens (the gun is drawn over the world with them). */
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  /** The stock flash star and side flame, hidden while the shared flash shows. */
  flash: THREE.Object3D
  flame: THREE.Object3D
}

export interface ArsenalShot {
  def: GunDef
  model: GunModel
  /** Massive Swarm's belt-fed .50: it keeps its own tuned look and feel. */
  heavy: boolean
  /** 0 hip .. 1 on the sights. */
  ads: number
  /** The game's kick multiplier (Steady Hand). */
  kick: number
}

export interface HeldFrame {
  model: GunModel
  id: string
  heavy: boolean
  /** The view model is drawn (first person, not looking through a scope). */
  firstPerson: boolean
}

export interface TrenchArsenal {
  /** A round fired. Kicks the weighted recoil; in first person the shared flash and smoke go off. */
  shot(s: ArsenalShot): void
  /** A spent case leaving `model` at `from` (gun space), `dir` a view-space throw. True when it went
   *  into the world (the stock view-model case is not needed). */
  eject(kind: CaseKind, model: GunModel, from: THREE.Vector3, dir?: THREE.Vector3): boolean
  /** Add this frame's weighted recoil to the hold. False: the stock spring should do it. */
  recoil(dt: number, pos: THREE.Vector3, rot: THREE.Euler, id: string, heavy: boolean): boolean
  /** Once a frame after the view model is posed. `cam` is the world camera. */
  update(dt: number, cam: THREE.Camera, held: HeldFrame): void
  readonly live: boolean
  dispose(): void
}

interface Worn { material: THREE.MeshStandardMaterial; stock: THREE.MeshStandardMaterial; relief: THREE.DataTexture; rough: number; metal: number }
interface Swap { mesh: THREE.Mesh; material?: THREE.Material; plain?: THREE.Material }
interface Adopted { swaps: Map<THREE.Mesh, Swap>; cleanups: (() => void)[]; key: string }
interface Pool { meshes: THREE.InstancedMesh[]; slots: { c: Spent; floor: number }[]; next: number; cap: number; lift: number }

const LIGHT_SCAN = 2 // s between looks for the world's lights (fires get lit, flares go up)
const ADOPT_SCAN = 1 // s between checks of the held gun's materials (mods, the Bench's finish)

const rootOf = (o: THREE.Object3D) => { while (o.parent) o = o.parent; return o }

export function createTrenchArsenal(host: ArsenalHost, registry: TrenchRegistry = trenchGuns): TrenchArsenal | null {
  // ?stockguns in the address: the stock trench guns (for side-by-side checks)
  if (new URLSearchParams(location.search).has('stockguns')) return null
  const q: Quality = toQuality(settings.quality)
  const random = rng(29)
  const shoulder = new ShoulderRecoil(31)
  const walk = new Velocity()
  const flash = createMuzzleFlash(rng(37))
  let live = true
  let held: HeldFrame | null = null
  let sinceShot = Infinity
  let adoptT = 0, lightT = 0

  // ---------------------------------------------------------------- wear
  const stockRole = new Map<THREE.Material, Role>()
  {
    const M = gunMats()
    for (const r of ROLES) stockRole.set(M[r], r)
  }
  const worn = new Map<string, Worn>()
  const mine = new Set<THREE.MeshStandardMaterial>()
  const adopted = new Map<GunModel, Adopted>()

  function wornFor(role: Role, wear: Wear): Worn {
    const key = role + JSON.stringify(wear)
    let w = worn.get(key)
    if (w) return w
    const stock = gunMats()[role]
    const tile = wearTile(wear, q, stock)
    const relief = new THREE.DataTexture(tile.surface as Uint8Array<ArrayBuffer>, tile.side, tile.side)
    relief.wrapS = relief.wrapT = THREE.RepeatWrapping
    relief.magFilter = THREE.LinearFilter
    relief.minFilter = THREE.LinearMipmapLinearFilter
    relief.generateMipmaps = true
    relief.repeat.set(wear.repeat[0], wear.repeat[1])
    if (wear.turn) { relief.center.set(0.5, 0.5); relief.rotation = Math.PI / 2 }
    relief.needsUpdate = true
    const material = stock.clone()
    material.name = `${stock.name || role} (shared wear)`
    material.roughnessMap = relief
    material.bumpMap = relief
    material.bumpScale = wear.bump
    if (tile.metal) material.metalnessMap = relief
    material.roughness = tile.roughness
    material.metalness = tile.metalness
    w = { material, stock, relief, rough: tile.roughness / Math.max(1e-3, stock.roughness), metal: tile.metalness / Math.max(1e-3, stock.metalness) }
    worn.set(key, w)
    mine.add(material)
    reflections?.bind(material)
    return w
  }

  /** The medal finishes (guns.ts setGunFinish) retint the stock materials: follow them. */
  function follow(): void {
    for (const w of worn.values()) {
      w.material.color.copy(w.stock.color)
      w.material.roughness = Math.min(1.6, w.stock.roughness * w.rough)
      if (w.material.metalnessMap) w.material.metalness = Math.min(1, w.stock.metalness * w.metal)
    }
  }

  function adopt(model: GunModel, id: string, profile: TrenchGunProfile): void {
    let a = adopted.get(model)
    const key = id + JSON.stringify(profile.wear)
    if (a && a.key !== key) { release(model); a = undefined }
    const first = !a
    if (!a) { a = { swaps: new Map(), cleanups: [], key }; adopted.set(model, a) }
    const swaps = a.swaps
    const take = (m: THREE.Material | undefined) => {
      const role = m && stockRole.get(m)
      const wear = role && profile.wear[role]
      return role && wear ? wornFor(role, wear).material : null
    }
    model.root.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh || Array.isArray(mesh.material)) return
      // The Bench's upgraded look keeps the plain material to put back: put ours back instead.
      const plain = mesh.userData.plain as THREE.Material | undefined
      const plainWorn = take(plain)
      if (plainWorn) {
        const s = swaps.get(mesh) ?? { mesh }
        s.plain ??= plain
        swaps.set(mesh, s)
        mesh.userData.plain = plainWorn
      }
      const now = take(mesh.material)
      if (now) {
        const s = swaps.get(mesh) ?? { mesh }
        s.material ??= mesh.material
        swaps.set(mesh, s)
        mesh.material = now
      }
      // ours, or the view model's own upgraded copy: never a material the world shares
      const m = mesh.material
      if (reflections && m instanceof THREE.MeshStandardMaterial && !m.transparent && (mine.has(m) || plain)) reflections.bind(m)
    })
    if (first) {
      for (const decorate of registry.decorators(id)) {
        const undo = decorate({
          id, root: model.root, parts: model.parts, quality: q,
          material: (role) => { const w = profile.wear[role]; return w ? wornFor(role, w).material : null },
        })
        if (undo) a.cleanups.push(undo)
      }
    }
  }

  function release(model: GunModel): void {
    const a = adopted.get(model)
    if (!a) return
    adopted.delete(model)
    for (const undo of a.cleanups.reverse()) {
      try { undo() } catch (e) { console.warn('Trench arsenal: a gun clean-up failed', e) }
    }
    for (const s of a.swaps.values()) {
      if (s.material && mine.has(s.mesh.material as THREE.MeshStandardMaterial)) s.mesh.material = s.material
      if (s.plain && mine.has(s.mesh.userData.plain)) s.mesh.userData.plain = s.plain
    }
  }

  // ---------------------------------------------------------------- the world side
  let world: {
    scene: THREE.Scene
    camera: THREE.PerspectiveCamera
    effects: ReturnType<typeof createEffects>
    pools: Record<CaseKind, Pool>
    ground: THREE.Object3D[]
  } | null = null
  const lights: THREE.Light[] = []
  const reflectOpts = { camera: host.camera as THREE.Camera, lights, strength: 0.6 }
  let reflections: ReturnType<typeof createReflections> | null = null
  const brassMat = brassFinish(q)
  const caseGeo = { rifle: caseGeometry(true), pistol: caseGeometry(false), shell: shellGeometry() }
  // the shell is built standing up (base at 0): lay it along z about its middle, like the brass cases
  for (const g of [caseGeo.shell.hull, caseGeo.shell.head]) g.rotateX(Math.PI / 2).translate(0, 0, -0.0315)

  function pool(parts: [THREE.BufferGeometry, THREE.Material][], cap: number, radius: number, scene: THREE.Scene): Pool {
    const meshes = parts.map(([g, m]) => {
      const mesh = new THREE.InstancedMesh(g, m, cap)
      mesh.name = 'Trench brass'
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.count = 0
      mesh.frustumCulled = false
      mesh.castShadow = false
      scene.add(mesh)
      return mesh
    })
    // the shared case rolls on a pistol case's radius: lift the fatter ones to sit on the floor
    return { meshes, slots: [], next: 0, cap, lift: radius - BRASS.radius }
  }

  function bindWorld(cam: THREE.Camera) {
    if (!(cam instanceof THREE.PerspectiveCamera)) return null
    const scene = rootOf(cam)
    if (!(scene instanceof THREE.Scene) || scene === host.scene) return null
    if (world && world.scene === scene && world.camera === cam) return world
    dropWorld()
    const cap = budget(q).cases
    const hull = gunMats().hull
    world = {
      scene, camera: cam,
      // smoke only (fired with size 0, the flash is drawn over the gun); the cases are this file's own
      effects: createEffects({ scene, camera: cam, quality: q, seed: 43 }),
      pools: {
        rifle: pool([[caseGeo.rifle, brassMat]], cap, 0.0062, scene),
        pistol: pool([[caseGeo.pistol, brassMat]], cap, 0.0056, scene),
        shell: pool([[caseGeo.shell.hull, hull], [caseGeo.shell.head, brassMat]], cap, 0.0105, scene),
      },
      ground: scene.children.filter((o) => o.name === 'ground'),
    }
    reflectOpts.camera = cam
    reflections = createReflections(reflectOpts)
    for (const m of mine) reflections.bind(m)
    lightT = 0
    return world
  }

  function dropWorld(): void {
    if (!world) return
    world.effects.dispose()
    for (const p of Object.values(world.pools)) for (const m of p.meshes) { m.removeFromParent(); m.dispose() }
    reflections?.dispose()
    reflections = null
    lights.length = 0
    world = null
  }

  function scanLights(scene: THREE.Scene): void {
    lights.length = 0
    scene.traverse((o) => {
      const l = o as THREE.Light
      if (!l.isLight) return
      if (l instanceof THREE.DirectionalLight || l instanceof THREE.PointLight || l instanceof THREE.SpotLight) lights.push(l)
    })
  }

  // floor under the player: cached per half-metre cell (one ray at the ground, not one per case)
  const ray = new THREE.Raycaster()
  ray.far = 4
  const down = new THREE.Vector3(0, -1, 0)
  let floorCell = '', floorRay: number | null = null
  function floorAt(eye: THREE.Vector3): number {
    if (!world) return eye.y - FPS.eye
    const cell = `${Math.round(eye.x * 2)},${Math.round(eye.z * 2)},${Math.round(eye.y * 4)}`
    if (cell !== floorCell) {
      floorCell = cell
      ray.set(eye, down)
      const hit = world.ground.length ? ray.intersectObjects(world.ground, false)[0] : undefined
      floorRay = hit ? hit.point.y : null
    }
    return floorBelow(eye.y, FPS.eye, floorRay)
  }

  // ---------------------------------------------------------------- shared shot placement
  const lens = new THREE.Matrix4(), shotM = new THREE.Matrix4(), worldM = new THREE.Matrix4()
  const tmp = new THREE.Vector3(), axis = new THREE.Vector3(), eye = new THREE.Vector3(), q4 = new THREE.Quaternion()
  /** Gun space to view space, with x and y scaled so the world camera shows it where the view model is. */
  function viewMatrix(model: GunModel, cam: THREE.PerspectiveCamera): THREE.Matrix4 {
    const k = lensScale(cam.fov, host.camera.fov)
    lens.makeScale(k, k, 1)
    model.root.updateWorldMatrix(true, false)
    return shotM.multiplyMatrices(lens, model.root.matrixWorld)
  }

  const fire = (s: ArsenalShot) => {
    const p = registry.profile(s.def.id)
    if (!p || s.heavy) return
    shoulder.fire(p.recoil, s.ads, s.kick)
    if (!p.flash || !held?.firstPerson || held.model !== s.model) return
    // the muzzle cap (Step 44) hides most of it
    flash.fire(s.model.root, s.model.muzzle, p.flash.size * (s.def.flashMul ?? 1))
    sinceShot = 0
    if (!world) return
    const cam = world.camera
    cam.updateWorldMatrix(true, false)
    world.effects.fire({ matrix: viewMatrix(s.model, cam), cameraSpace: true, muzzle: s.model.muzzle, ejector: s.model.ejector, size: 0 })
  }

  const aim: Aim = { right: [1, 0, 0], up: [0, 1, 0], forward: [0, 0, -1] }
  const throwCase = (kind: CaseKind, model: GunModel, from: THREE.Vector3, dir?: THREE.Vector3): boolean => {
    if (!world || !held?.firstPerson || held.heavy || held.model !== model) return false
    const p = registry.profile(held.id)
    if (!p?.worldBrass) return false
    const cam = world.camera
    cam.updateWorldMatrix(true, false)
    worldM.copy(viewMatrix(model, cam)).premultiply(cam.matrixWorld)
    const at = tmp.copy(from).applyMatrix4(worldM).toArray() as Vec
    axis.set(1, 0, 0).transformDirection(worldM).toArray(aim.right)
    axis.set(0, 1, 0).transformDirection(worldM).toArray(aim.up)
    axis.set(0, 0, -1).transformDirection(worldM).toArray(aim.forward)
    const c = ejectCase(at, aim, { x: walk.x, z: walk.z }, random)
    if (dir) {
      // the stock throw (a revolver's cylinder emptied, a self-loader's port) is in view space
      cam.getWorldQuaternion(q4)
      axis.copy(dir).applyQuaternion(q4)
      c.velocity = [axis.x + walk.x, axis.y, axis.z + walk.z]
    }
    const pl = world.pools[kind]
    const slot = { c, floor: floorAt(cam.getWorldPosition(eye)) + pl.lift }
    if (pl.slots.length < pl.cap) pl.slots.push(slot)
    else pl.slots[pl.next] = slot
    pl.next = (pl.next + 1) % pl.cap
    return true
  }

  const place = new THREE.Object3D()
  function stepBrass(dt: number): void {
    if (!world) return
    for (const pl of Object.values(world.pools)) {
      let dirty = false
      pl.slots.forEach(({ c, floor }, i) => {
        if (c.resting && pl.meshes[0].count > i) return
        advanceCase(c, floor, dt)
        place.position.fromArray(c.at)
        place.rotation.set(c.tilt, c.heading, 0, 'YXZ')
        place.updateMatrix()
        for (const m of pl.meshes) m.setMatrixAt(i, place.matrix)
        dirty = true
      })
      for (const m of pl.meshes) {
        m.count = pl.slots.length
        if (dirty) m.instanceMatrix.needsUpdate = true
      }
    }
  }

  // ---------------------------------------------------------------- frame
  function frame(dt: number, cam: THREE.Camera, h: HeldFrame): void {
    held = h
    const w = bindWorld(cam)
    if (w) {
      w.camera.getWorldPosition(eye)
      walk.step(dt, eye.x, eye.z)
      if ((lightT -= dt) <= 0) { lightT = LIGHT_SCAN; scanLights(w.scene) }
    }
    const p = h.heavy ? null : registry.profile(h.id)
    if (!p) { if (adopted.has(h.model)) release(h.model) }
    else if ((adoptT -= dt) <= 0 || !adopted.has(h.model)) { adoptT = ADOPT_SCAN; adopt(h.model, h.id, p) }
    follow()
    reflectOpts.strength = p?.reflect ?? 0.6
    reflections?.update(dt)
    flash.update(dt)
    w?.effects.update(dt)
    stepBrass(Math.min(0.1, Math.max(0, dt)))
    // the shared flash took the shot: keep the stock star and tongue out of it
    if (sinceShot < STOCK_FLASH_HIDE) { host.flash.visible = false; host.flame.visible = false }
    sinceShot += dt
  }

  // ---------------------------------------------------------------- warm-up
  // Compile our programs before they are needed: three would otherwise build them on the first shot
  // (flash, brass) mid-fight. The first time the view model is drawn with the world known, hand
  // three a throwaway scene with one tiny triangle per material (in parallel where the browser can).
  const sceneHook = host.scene.onBeforeRender
  let warmed = false
  function warm(renderer: THREE.WebGLRenderer): void {
    if (!world) return
    warmed = true
    const tri = new THREE.BufferGeometry()
    tri.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -1, 1e-4, 0, -1, 0, 1e-4, -1], 3))
    tri.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3))
    tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2))
    const view = new THREE.Scene(), outside = new THREE.Scene()
    for (const m of [...mine, ...flash.materials]) view.add(new THREE.Mesh(tri, m))
    for (const m of [brassMat, gunMats().hull]) outside.add(new THREE.InstancedMesh(tri, m, 1))
    world.scene.getObjectByName('Gun effects')?.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (mesh.isMesh && !(o as THREE.InstancedMesh).isInstancedMesh && !Array.isArray(mesh.material)) outside.add(new THREE.Mesh(tri, mesh.material))
    })
    Promise.all([renderer.compileAsync(view, host.camera, host.scene), renderer.compileAsync(outside, world.camera, world.scene)])
      .catch((e) => console.warn('Trench arsenal: warm-up skipped', e))
      .finally(() => tri.dispose())
  }
  const onDraw: typeof sceneHook = function (this: THREE.Scene, ...a) {
    sceneHook.apply(this, a)
    if (!warmed && live) warm(a[0])
  }
  host.scene.onBeforeRender = onDraw

  // ---------------------------------------------------------------- lifetime
  let disposed = false
  function dispose(): void {
    if (disposed) return
    disposed = true
    live = false
    removeEventListener('pagehide', onHide)
    if (host.scene.onBeforeRender === onDraw) host.scene.onBeforeRender = sceneHook
    for (const model of [...adopted.keys()]) release(model)
    dropWorld()
    flash.dispose()
    for (const w of worn.values()) { w.material.dispose(); w.relief.dispose() }
    worn.clear()
    mine.clear()
    brassMat.dispose()
    caseGeo.rifle.dispose(); caseGeo.pistol.dispose(); caseGeo.shell.hull.dispose(); caseGeo.shell.head.dispose()
    shoulder.reset()
  }
  const onHide = (e: PageTransitionEvent) => { if (!e.persisted) dispose() }
  addEventListener('pagehide', onHide)

  /** Any error: put the stock guns back and stay out of the way. */
  function guard<A extends unknown[], R>(fn: (...a: A) => R, fallback: R): (...a: A) => R {
    return (...a: A) => {
      if (!live) return fallback
      try { return fn(...a) } catch (e) {
        console.warn('Trench arsenal failed; back to the stock trench guns', e)
        try { dispose() } catch { /* already falling back */ }
        return fallback
      }
    }
  }

  return {
    shot: guard(fire, undefined),
    eject: guard(throwCase, false),
    recoil: guard((dt: number, pos: THREE.Vector3, rot: THREE.Euler, id: string, heavy: boolean) => {
      if (heavy || !registry.profile(id)) return false
      const o = shoulder.step(dt)
      pos.x += o.x; pos.y += o.y; pos.z += o.z
      rot.x += o.pitch; rot.y += o.yaw; rot.z += o.roll
      return true
    }, false),
    update: guard(frame, undefined),
    get live() { return live },
    dispose,
  }
}
