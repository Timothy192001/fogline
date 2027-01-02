import * as THREE from 'three'
import { torsoContact } from '../foley.ts'
import { Pacer, Rings, clipAtFloor, mirrorPose, mirrorScale, type WaterMap } from '../puddles.ts'

// Structural subset of the trial registry, so this file builds without it.
interface PuddleState {
  player: { position: THREE.Vector3; yaw: number; speed: number }
  zombies: { root: THREE.Object3D; alive: boolean }[]
}

interface PuddleHost {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  settings: { quality: string }
  register(hooks: {
    order: number
    onUpdate(dt: number, state: PuddleState): void
    onBeforeRender(): void
    dispose(): void
  }): void
}

interface Floor {
  water?: WaterMap
  mesh: THREE.Mesh
  uniforms: { mirror: THREE.IUniform; mirrorLevel: THREE.IUniform; rings: THREE.IUniform }
}

/** Smoke, haze and dust sheets add up to nothing useful in a puddle, and
 * they are the costliest pixels in the hall. */
function isAir(object: THREE.Object3D) {
  const material = (object as THREE.Mesh).material as THREE.Material | undefined
  return material?.transparent === true && !material.depthWrite
}

export function registerBodycamModule(api: PuddleHost): void {
  const { renderer, scene, camera } = api
  const scale = mirrorScale(api.settings.quality)
  if (!scale) return

  const hdr = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float')
  const target = new THREE.WebGLRenderTarget(1, 1, {
    ...hdr ? { type: THREE.HalfFloatType } : { colorSpace: THREE.SRGBColorSpace },
    generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
  })
  const eye = new THREE.PerspectiveCamera()
  eye.matrixAutoUpdate = eye.matrixWorldAutoUpdate = false
  const size = new THREE.Vector2()
  const rings = new Rings()
  const own = new Pacer()
  const paces = new WeakMap<object, Pacer>()
  let floor: Floor | undefined
  let wait = 0

  function step(pacer: Pacer, x: number, z: number, heading: number, strength: number) {
    if (!pacer.move(x, z)) return
    const side = 0.1 * pacer.foot
    rings.add(x + side * Math.cos(heading), z - side * Math.sin(heading), strength)
  }

  /** The asylum arrives when its textures have, and may be taken away again. */
  function find(dt: number) {
    if (floor?.mesh.parent?.parent) return
    floor = undefined
    wait -= dt
    if (wait > 0) return
    wait = 0.2
    const mesh = scene.getObjectByName('Asylum floor') as THREE.Mesh | undefined
    const data = (mesh?.material as THREE.Material | undefined)?.userData
    const uniforms = data?.mirror
    if (!mesh || !uniforms) return
    floor = { mesh, uniforms, water: data?.waterMap }
    uniforms.mirror.value = target.texture
    uniforms.rings.value = rings.data
  }

  // Watch each visible life once. Audio can time out on a suspended body,
  // but water needs physical contact even when foley is disabled.
  const pending = new WeakMap<THREE.Object3D, { hip?: THREE.Object3D; chest?: THREE.Object3D }>()
  const hip = new THREE.Vector3(), chest = new THREE.Vector3()
  function land(root: THREE.Object3D) {
    const rig = pending.get(root)
    if (!rig) return
    const { point, grounded } = torsoContact(root.position,
      rig.hip?.getWorldPosition(hip), rig.chest?.getWorldPosition(chest))
    if (!grounded || !point) return
    pending.delete(root)
    if (floor?.water) rings.land(floor.water, point.x, point.z)
  }

  api.register({
    order: 95, // once the lights, bodies and camera are where they will be drawn
    onUpdate(dt, { player, zombies }) {
      find(dt)
      rings.advance(dt)
      const { x, z } = player.position
      step(own, x, z, player.yaw, 0.16 + 0.05 * player.speed)
      for (const { root, alive } of zombies) {
        if (!root.visible) { pending.delete(root); continue }
        if (!alive) { land(root); continue }
        if (!pending.has(root)) pending.set(root, {
          hip: root.getObjectByName('pelvis'), chest: root.getObjectByName('spine_03'),
        })
        let pacer = paces.get(root)
        if (!pacer) paces.set(root, pacer = new Pacer())
        step(pacer, root.position.x, root.position.z, root.rotation.y, 0.28)
      }
    },
    onBeforeRender() {
      if (!floor) return
      floor.uniforms.mirrorLevel.value = 0
      camera.updateWorldMatrix(true, false)
      eye.matrixWorld.fromArray(mirrorPose(camera.matrixWorld.elements))
      const projection = clipAtFloor(camera.projectionMatrix.elements, eye.matrixWorld.elements)
      if (!projection) return
      eye.matrixWorldInverse.copy(eye.matrixWorld).invert()
      eye.projectionMatrix.fromArray(projection)
      eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert()
      eye.layers.mask = camera.layers.mask

      renderer.getDrawingBufferSize(size).multiplyScalar(scale).ceil()
      target.setSize(Math.max(1, size.x), Math.max(1, size.y))
      // The hands hang off the camera, with nobody above them to reflect. The
      // floor can't be drawn into the image it is reading. Never hide a light:
      // a change in their number recompiles every lit material.
      const hidden: THREE.Object3D[] = [floor.mesh, ...scene.children.filter(isAir)].filter(o => o.visible)
      camera.traverseVisible(o => { if ((o as THREE.Mesh).isMesh) hidden.push(o) })
      const previous = renderer.getRenderTarget()
      const face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel()
      const { autoClear, shadowMap } = renderer
      const shadows = shadowMap.autoUpdate
      try {
        for (const o of hidden) o.visible = false
        renderer.autoClear = true
        shadowMap.autoUpdate = false // last frame's will do, and cost nothing
        renderer.setRenderTarget(target)
        renderer.render(scene, eye)
        floor.uniforms.mirrorLevel.value = 1
      } finally {
        for (const o of hidden) o.visible = true
        renderer.autoClear = autoClear
        shadowMap.autoUpdate = shadows
        renderer.setRenderTarget(previous, face, mip)
      }
    },
    dispose() {
      if (floor) {
        floor.uniforms.mirrorLevel.value = 0
        floor.uniforms.mirror.value = null
      }
      floor = undefined
      target.dispose()
    },
  })
}
