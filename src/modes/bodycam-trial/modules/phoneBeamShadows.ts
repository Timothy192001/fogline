import * as THREE from 'three'
import { BeamShadowPlanner, Ledger, beamShadowPolicy, type BeamFrame, type BeamSample, type Reason } from '../phoneBeamShadows.ts'

// Phones only. Keeps the Body flashlight's depth map from one frame to the
// next while the lamp and everything in its cone hold still, and asks three
// for a fresh pass the moment anything could make it differ. Only that one
// light: the muzzle flash and the partner's torch keep their own schedules,
// and the renderer's shadow settings are never touched. See
// ../phoneBeamShadows.ts for the rules and the tolerance.
//
// The decision is made from inside the render, in the scene's own
// onBeforeRender: after every module has posed the lamp (lighting at 40, the
// close-range aim correction at 41, anything later) and after three has
// updated every world matrix, and just before it draws the shadow maps. So
// the pose and casters checked are exactly the ones that pass would use.
//
// `?phonebeam=1` forces it on a desktop, `?phonebeam=0` or
// `&skip=phoneBeamShadows` turns it off. While it runs, a remote debugger
// can read the counts and the reason for each pass at window.bodycamPhoneBeam.

// Structural subset of the trial registry, so this file builds without it.
interface BeamShadowContext {
  scene: THREE.Scene
  renderer: THREE.WebGLRenderer
  settings: { quality: string }
  state: { lights: THREE.Light[] }
}

interface BeamShadowHooks {
  order: number
  onInit(ctx: BeamShadowContext): void
  onShot(): void
  onBeforeRender(): void
  dispose(): void
}

/** Matches modules/lighting.ts. */
const LAMP_NAME = 'Body flashlight'
/** Both versions of the hall, as in modules/closeBeam.ts. */
const HALLS = ['Asylum corridor', 'Trial corridor']
/** Last of the before-render hooks: only bookkeeping happens here. */
const ORDER = 990

type SceneHook = THREE.Scene['onBeforeRender']
type Diagnostics = {
  why: string
  frames: number
  passes: number
  kept: number
  reasons: Partial<Record<Reason, number>>
  last: Reason | ''
  shift: number
  casters: number
  /** The first caster seen to differ from the kept pass, for a remote debugger. */
  mover: string
}

const noShadowHook = THREE.Object3D.prototype.onBeforeShadow

function attributeVersion(attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) {
  return (attribute as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute
    ? (attribute as THREE.InterleavedBufferAttribute).data.version : (attribute as THREE.BufferAttribute).version
}

/** What the depth material copies from a surface material, plus its version. */
function recordMaterial(ledger: Ledger, material: THREE.Material | undefined) {
  ledger.ref(material)
  if (!material) return
  const m = material as THREE.Material & {
    map?: THREE.Texture | null; alphaMap?: THREE.Texture | null; displacementMap?: THREE.Texture | null
    displacementScale?: number; displacementBias?: number; wireframe?: boolean
  }
  ledger.num(m.version)
  ledger.num(m.visible ? 1 : 0)
  ledger.num(m.side)
  ledger.num(m.shadowSide ?? -1)
  ledger.num(m.alphaTest)
  ledger.num(m.wireframe ? 1 : 0)
  ledger.ref(m.map ?? null)
  ledger.ref(m.alphaMap ?? null)
  ledger.ref(m.displacementMap ?? null)
  ledger.num(m.displacementScale ?? 0)
  ledger.num(m.displacementBias ?? 0)
  ledger.num(m.clipShadows ? 1 : 0)
  ledger.ref(m.clippingPlanes)
}

/** Everything about one caster that its depth would be drawn from. */
function recordCaster(ledger: Ledger, object: THREE.Mesh | THREE.Line | THREE.Points) {
  const mesh = object as THREE.Mesh & Partial<THREE.InstancedMesh> & Partial<THREE.SkinnedMesh> & { isBatchedMesh?: boolean }
  // Draws we cannot read the state of: count them as moving whenever seen.
  if (mesh.isBatchedMesh || mesh.onBeforeShadow !== noShadowHook) ledger.taint()
  ledger.ref(object)
  ledger.nums(object.matrixWorld.elements)

  const geometry = object.geometry
  ledger.ref(geometry)
  ledger.ref(geometry.index)
  if (geometry.index) ledger.num(geometry.index.version)
  for (const name in geometry.attributes) {
    const attribute = geometry.attributes[name]
    ledger.ref(attribute)
    ledger.num(attributeVersion(attribute))
  }
  for (const name in geometry.morphAttributes) {
    for (const attribute of geometry.morphAttributes[name]) {
      ledger.ref(attribute)
      ledger.num(attributeVersion(attribute))
    }
  }
  ledger.num(geometry.drawRange.start)
  ledger.num(geometry.drawRange.count)
  if (mesh.morphTargetInfluences) ledger.nums(mesh.morphTargetInfluences)

  const material = object.material as THREE.Material | THREE.Material[]
  if (Array.isArray(material)) {
    ledger.num(material.length)
    for (const m of material) recordMaterial(ledger, m)
    ledger.num(geometry.groups.length)
    for (const g of geometry.groups) {
      ledger.num(g.start)
      ledger.num(g.count)
      ledger.num(g.materialIndex ?? 0)
    }
  } else recordMaterial(ledger, material)
  const custom = object.customDepthMaterial
  ledger.ref(custom ?? null)
  if (custom) ledger.num(custom.version)

  if (mesh.isInstancedMesh) {
    ledger.num(mesh.count!)
    ledger.ref(mesh.instanceMatrix)
    ledger.num(mesh.instanceMatrix!.version)
    ledger.ref(mesh.morphTexture ?? null)
    if (mesh.morphTexture) ledger.num(mesh.morphTexture.version)
  }
  if (mesh.isSkinnedMesh && mesh.skeleton) {
    // The bones are posed by the animation and the ragdoll, while the mesh
    // itself stays where it was bound. Their world matrices are final here.
    ledger.ref(mesh.skeleton)
    ledger.num(mesh.bindMode === 'attached' ? 0 : 1)
    ledger.nums(mesh.bindMatrix!.elements)
    const bones = mesh.skeleton.bones
    ledger.num(bones.length)
    for (const bone of bones) {
      ledger.ref(bone)
      if (bone) ledger.nums(bone.matrixWorld.elements)
    }
  }
}

/** A readable path for a caster: its name and its nearest named ancestors. */
function describe(object: THREE.Object3D | null) {
  if (!object) return 'set changed'
  const names: string[] = []
  for (let o: THREE.Object3D | null = object; o && names.length < 3; o = o.parent) if (o.name) names.push(o.name)
  return names.join(' < ') || object.type
}

function createKeeper(ctx: BeamShadowContext, why: string) {
  const { scene, renderer, state } = ctx
  const planner = new BeamShadowPlanner()
  const setup = new Ledger(), casters = new Ledger()
  const probe = new THREE.PerspectiveCamera()
  const frustum = new THREE.Frustum()
  const projection = new THREE.Matrix4()
  const lamp = new THREE.Vector3(), aim = new THREE.Vector3()
  const sample: BeamSample = {
    position: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 },
    fov: 0, aspect: 1, near: 0, far: 0, width: 0, height: 0,
  }
  const frame: BeamFrame = {
    beam: null, map: null, hall: null, shot: false, external: false, setupSame: false, castersSame: false,
  }
  const stats: Diagnostics = { why, frames: 0, passes: 0, kept: 0, reasons: {}, last: '', shift: 0, casters: 0, mover: '' }

  let beam: THREE.SpotLight | null = null
  /** The light's own flags, as we found them. */
  let saved: { autoUpdate: boolean; needsUpdate: boolean } | null = null
  let shot = false
  let disposed = false
  let viewLayers: THREE.Layers | null = null
  let casterCount = 0
  let mover: THREE.Object3D | null = null

  function release() {
    if (beam && saved) {
      // Only if they are still ours. Someone who took the light over keeps it.
      if (beam.shadow.autoUpdate === false) {
        beam.shadow.autoUpdate = saved.autoUpdate
        beam.shadow.needsUpdate = saved.needsUpdate
      }
    }
    beam = null
    saved = null
    planner.reset('returned')
    setup.clear()
    casters.clear()
  }

  /** The player's lamp, if lighting has one that casts and nobody else is
   * already scheduling its shadow. */
  function acquire() {
    let found: THREE.SpotLight | null = null
    for (const light of state.lights) {
      if (light.name === LAMP_NAME && (light as THREE.SpotLight).isSpotLight) { found = light as THREE.SpotLight; break }
    }
    if (found !== beam) {
      release()
      if (!found || !found.castShadow || found.shadow.autoUpdate === false) return
      beam = found
      saved = { autoUpdate: found.shadow.autoUpdate, needsUpdate: found.shadow.needsUpdate }
      found.shadow.autoUpdate = false
      // Whatever map it has came from someone else's frame: the planner's
      // first decision asks for a new one.
      planner.reset('first')
      return
    }
    // Someone switched it back to every frame: theirs now.
    if (beam && beam.shadow.autoUpdate !== false) {
      saved = null
      release()
    }
  }

  function hall() {
    for (const child of scene.children) if (child.visible && HALLS.includes(child.name)) return child
    return null
  }

  /** Would three include the lamp in this render's shadow pass? */
  function lit(light: THREE.SpotLight, camera: THREE.Camera) {
    if (!light.castShadow || !light.layers.test(camera.layers)) return false
    for (let o: THREE.Object3D | null = light; o; o = o.parent) {
      if (!o.visible) return false
      if (o === scene) return true
    }
    return false
  }

  /** WebGLShadowMap.renderObject's walk: same culls, same order. */
  function walk(object: THREE.Object3D) {
    if (!object.visible) return
    const drawable = object as THREE.Mesh
    if (object.layers.test(viewLayers!) && (drawable.isMesh || (object as THREE.Line).isLine || (object as THREE.Points).isPoints) &&
        object.castShadow && (!object.frustumCulled || frustum.intersectsObject(object))) {
      const was = casters.diverged
      recordCaster(casters, drawable)
      casterCount++
      if (!was && casters.diverged) mover = object
    }
    const children = object.children
    for (let i = 0; i < children.length; i++) walk(children[i])
  }

  /** The shadow camera three is about to build, from the lamp's final matrices. */
  function measure(light: THREE.SpotLight) {
    const shadow = light.shadow
    lamp.setFromMatrixPosition(light.matrixWorld)
    aim.setFromMatrixPosition(light.target.matrixWorld)
    sample.position.x = lamp.x; sample.position.y = lamp.y; sample.position.z = lamp.z
    sample.target.x = aim.x; sample.target.y = aim.y; sample.target.z = aim.z
    sample.fov = 2 * light.angle * shadow.focus
    sample.aspect = shadow.mapSize.width / shadow.mapSize.height
    sample.near = shadow.camera.near
    sample.far = light.distance || shadow.camera.far
    sample.width = shadow.mapSize.width
    sample.height = shadow.mapSize.height
    // As SpotLightShadow.updateMatrices, for the cull.
    probe.fov = THREE.MathUtils.RAD2DEG * sample.fov
    probe.aspect = sample.aspect
    probe.near = sample.near
    probe.far = sample.far
    probe.zoom = shadow.camera.zoom
    probe.updateProjectionMatrix()
    probe.position.copy(lamp)
    probe.lookAt(aim)
    probe.updateMatrixWorld()
    projection.multiplyMatrices(probe.projectionMatrix, probe.matrixWorldInverse)
    frustum.setFromProjectionMatrix(projection)
  }

  function count(reason: Reason) {
    stats.reasons[reason] = (stats.reasons[reason] ?? 0) + 1
    stats.last = reason
  }

  /** Runs inside every render of the scene, before its shadow pass. */
  function check(camera: THREE.Camera) {
    const light = beam
    if (disposed || !light) return
    const shadow = light.shadow
    // Settle the last request first. Three clears the flag once it has drawn.
    if (planner.awaiting) {
      const ran = shadow.needsUpdate === false && shadow.map !== null
      if (ran) {
        stats.passes++
        setup.keep()
        casters.keep()
      } else {
        setup.clear()
        casters.clear()
      }
      planner.confirm(ran, shadow.map)
    }
    // A render that draws no shadows at all (the floor reflection) changes nothing.
    const map = renderer.shadowMap
    if (!map.enabled || (!map.autoUpdate && !map.needsUpdate)) return
    if (shadow.autoUpdate !== false) return // taken over; acquire() lets go next frame
    if (!lit(light, camera)) {
      // Left out of this pass, so its map is not drawn either way. Whatever
      // happened meanwhile, it comes back to a fresh one.
      planner.reset('returned')
      return
    }

    measure(light)
    setup.begin()
    setup.num(map.type)
    setup.num(camera.layers.mask)
    setup.num(renderer.localClippingEnabled ? 1 : 0)
    setup.num(shadow.camera.zoom)
    frame.setupSame = setup.matches()

    casters.begin()
    viewLayers = camera.layers
    casterCount = 0
    mover = null
    walk(scene)
    viewLayers = null
    frame.castersSame = casters.matches()

    frame.beam = sample
    frame.map = shadow.map
    frame.hall = hall()
    frame.shot = shot
    // Our own request is settled above, so a raised flag here is someone else's.
    frame.external = shadow.needsUpdate === true
    shot = false

    const decision = planner.decide(frame)
    stats.frames++
    stats.shift = decision.shift
    stats.casters = casterCount
    if (decision.reason === 'casters') stats.mover = describe(mover)
    count(decision.reason)
    if (decision.refresh) shadow.needsUpdate = true
    else stats.kept++
  }

  // Chain onto whatever the scene already runs before a render.
  const previous: SceneHook = scene.onBeforeRender
  const hadOwn = Object.prototype.hasOwnProperty.call(scene, 'onBeforeRender')
  const hook: SceneHook = function (this: THREE.Scene, ...args: Parameters<SceneHook>) {
    previous.apply(this, args)
    check(args[2])
  }
  scene.onBeforeRender = hook

  ;(window as { bodycamPhoneBeam?: Diagnostics }).bodycamPhoneBeam = stats
  acquire()

  return {
    shot() { shot = true },
    /** Lighting may stop, or hand over a new lamp, at any time. */
    frame() { if (!disposed) acquire() },
    dispose() {
      if (disposed) return
      disposed = true
      release()
      if (scene.onBeforeRender === hook) {
        if (hadOwn) scene.onBeforeRender = previous
        else delete (scene as Partial<Pick<THREE.Scene, 'onBeforeRender'>>).onBeforeRender
      }
      const w = window as { bodycamPhoneBeam?: Diagnostics }
      if (w.bodycamPhoneBeam === stats) delete w.bodycamPhoneBeam
    },
  }
}

export function registerBodycamModule(api: { register(hooks: BeamShadowHooks): void }): void {
  let keeper: ReturnType<typeof createKeeper> | undefined
  api.register({
    // Init after lighting (40) has made the lamp. The real decision happens
    // inside the render, after every module's before-render pose.
    order: ORDER,
    onInit(ctx) {
      const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
      const search = typeof location === 'undefined' ? '' : location.search
      const policy = beamShadowPolicy(ctx.settings.quality, coarse, search)
      if (!policy.enabled) return
      keeper = createKeeper(ctx, policy.why)
    },
    onShot() { keeper?.shot() },
    onBeforeRender() { keeper?.frame() },
    dispose() {
      keeper?.dispose()
      keeper = undefined
    },
  })
}
