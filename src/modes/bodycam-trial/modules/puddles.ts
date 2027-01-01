import * as THREE from 'three'
import { BootLanding } from '../zombieRipples.ts'
import { Pacer, Rings, clipAtFloor, mirrorPose, mirrorScale } from '../puddles.ts'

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
  mesh: THREE.Mesh
  waterAt?: (x: number, z: number) => number
  uniforms: { mirror: THREE.IUniform; mirrorLevel: THREE.IUniform; rings: THREE.IUniform }
}

function bindFeet(root: THREE.Object3D) {
  const feet = []
  for (const side of ['l', 'r']) {
    const ankle = root.getObjectByName('foot_' + side), toe = root.getObjectByName('ball_' + side)
    if (!ankle || !toe) return new Pacer()
    feet.push({ ankle, toe, landing: new BootLanding() })
  }
  return feet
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
  const paces = new WeakMap<object, ReturnType<typeof bindFeet>>()
  const heel = new THREE.Vector3(), ball = new THREE.Vector3()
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
    if (!mesh || !data?.mirror) return
    const uniforms = data.mirror
    floor = { mesh, uniforms, waterAt: data.waterAt }
    uniforms.mirror.value = target.texture
    uniforms.rings.value = rings.data
  }

  api.register({
    order: 95, // once the lights, bodies and camera are where they will be drawn
    onUpdate(dt, { player, zombies }) {
      find(dt)
      rings.advance(dt)
      const { x, z } = player.position
      step(own, x, z, player.yaw, 0.16 + 0.05 * player.speed)
      for (const { root, alive } of zombies) {
        if (!floor || !alive || !root.visible) {
          paces.delete(root)
          continue
        }
        let feet = paces.get(root)
        if (!feet) paces.set(root, feet = bindFeet(root))
        if (feet instanceof Pacer) {
          step(feet, root.position.x, root.position.z, root.rotation.y, 0.28)
          continue
        }
        for (const { ankle, toe, landing } of feet) {
          const hit = landing.sample(ankle.getWorldPosition(heel), toe.getWorldPosition(ball), root.position.y)
          if (!hit) continue
          const wet = floor.waterAt?.(hit.x, hit.z) ?? 1
          if (wet > 0) rings.add(hit.x, hit.z, wet * hit.strength)
        }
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
