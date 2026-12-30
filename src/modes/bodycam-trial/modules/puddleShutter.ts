import * as THREE from 'three'
import type { BodycamAPI } from '../registry.ts'
import { mirrorScale } from '../puddles.ts'
import { mirrorSeen, seenFromMirror, PUDDLE_SHUTTER } from '../puddleShutter.ts'

/**
 * Keeps the wet floor's reflection under what it reflects while the rolling
 * shutter leans the picture.
 *
 * modules/puddles.ts draws the hall from under the floor at order 95, posed
 * from the camera as it stands then. modules/rollingShutter.ts skews that
 * camera at order 1000 for the main draw alone, and the floor, which looks its
 * reflection up by where it lands in the drawn picture, would read the mirror
 * image through the skewed pose. On a fast pan the reflection of a post then
 * slides sideways off its foot, and on a nod it rides up or sinks under it.
 *
 * This keeps the pose and lens the mirror was drawn with, and has the floor
 * look its reflection up through them instead. It draws nothing itself, and
 * the floor's vertical flip and ripples apply on top exactly as before.
 */

/** The hooks on the floor material this wraps, so they can be put back. */
interface Saved {
  own: boolean
  value: unknown
}
type Hook = 'onBeforeCompile' | 'customProgramCacheKey' | 'onBeforeRender'
const HOOKS: Hook[] = ['onBeforeCompile', 'customProgramCacheKey', 'onBeforeRender']

interface Patch {
  mesh: THREE.Mesh
  material: THREE.Material
  saved: Map<Hook, Saved>
  ours: Map<Hook, unknown>
  /** Cleared on disposal. A hook another module stacked on top of ours can't
   * be unwound, so ours stays in its chain and just passes the call along. */
  live: boolean
}

interface MirrorUniforms {
  mirror: THREE.IUniform
  mirrorLevel: THREE.IUniform
}

export function registerBodycamModule({ scene, camera, settings, reducedMotion, register }: BodycamAPI): void {
  // Reduced motion turns the skew off, and the lowest preset the mirror. With
  // either gone there is nothing to line up, so the floor is left untouched.
  if (reducedMotion || !mirrorScale(settings.quality)) return

  const seen: THREE.IUniform<THREE.Matrix4> = { value: new THREE.Matrix4() }
  const mirror = { world: new THREE.Matrix4(), projection: new THREE.Matrix4() }
  const pose = { world: mirror.world.elements, projection: mirror.projection.elements }
  let captured = false
  let patch: Patch | undefined
  let wait = 0

  function wrap(material: THREE.Material, mesh: THREE.Mesh): Patch {
    const saved = new Map<Hook, Saved>()
    for (const hook of HOOKS) {
      saved.set(hook, { own: Object.prototype.hasOwnProperty.call(material, hook), value: material[hook] })
    }
    const compile = material.onBeforeCompile
    const key = material.customProgramCacheKey
    const render = material.onBeforeRender
    const self: Patch = { mesh, material, saved, ours: new Map(), live: true }

    const onBeforeCompile: THREE.Material['onBeforeCompile'] = function (this: THREE.Material, shader, renderer) {
      compile.call(this, shader, renderer)
      if (!self.live) return
      const vertex = seenFromMirror(shader.vertexShader)
      if (!vertex) return // the floor changed its ways; leave it as it is
      shader.vertexShader = vertex
      shader.uniforms[PUDDLE_SHUTTER.uniform] = seen
    }
    const customProgramCacheKey = function (this: THREE.Material) {
      const base = key.call(this)
      return self.live ? `${base}|bodycam-puddle-shutter` : base
    }
    const onBeforeRender: THREE.Material['onBeforeRender'] = function (this: THREE.Material,
      renderer, drawnScene, drawnCamera, geometry, object, group) {
      render.call(this, renderer, drawnScene, drawnCamera, geometry, object, group)
      if (self.live) look(drawnCamera)
    }
    material.onBeforeCompile = onBeforeCompile
    material.customProgramCacheKey = customProgramCacheKey
    material.onBeforeRender = onBeforeRender
    self.ours.set('onBeforeCompile', onBeforeCompile)
    self.ours.set('customProgramCacheKey', customProgramCacheKey)
    self.ours.set('onBeforeRender', onBeforeRender)
    material.needsUpdate = true
    return self
  }

  function unwrap(old: Patch) {
    old.live = false
    const { material } = old
    const hooks = material as unknown as Record<Hook, unknown>
    for (const hook of HOOKS) {
      if (hooks[hook] !== old.ours.get(hook)) continue // someone wrapped ours; it now passes through
      const { own, value } = old.saved.get(hook)!
      if (own) hooks[hook] = value
      else delete hooks[hook]
    }
    material.needsUpdate = true
  }

  /** Per draw of the floor. Only the main camera was skewed, and only after
   * the mirror was drawn. Anything else looks itself up as it always has. */
  function look(drawn: THREE.Camera) {
    if (drawn === camera && captured) {
      seen.value.fromArray(mirrorSeen(pose, { world: drawn.matrixWorld.elements, projection: drawn.projectionMatrix.elements }))
    } else {
      seen.value.copy(drawn.projectionMatrix)
    }
  }

  /** The asylum arrives when its textures have, and may be taken away again.
   * The floor is only patched once the puddles have given it a mirror, so it
   * never recompiles for a reflection that isn't there. */
  function find(dt: number) {
    if (patch) {
      if (patch.mesh.parent?.parent && patch.mesh.material === patch.material) return
      unwrap(patch)
      patch = undefined
    }
    wait -= dt
    if (wait > 0) return
    wait = 0.2
    const mesh = scene.getObjectByName('Asylum floor') as THREE.Mesh | undefined
    const material = mesh?.material
    if (!mesh?.parent?.parent || !material || Array.isArray(material)) return
    const uniforms = material.userData.mirror as MirrorUniforms | undefined
    if (!uniforms?.mirror.value) return
    patch = wrap(material, mesh)
  }

  register({
    // Straight after the mirror is drawn at 95, before the shutter skews the
    // camera at 1000: the pose and lens the reflection was drawn with.
    order: 96,
    onUpdate(dt) { find(dt) },
    onBeforeRender() {
      camera.updateWorldMatrix(true, false)
      mirror.world.copy(camera.matrixWorld)
      mirror.projection.copy(camera.projectionMatrix)
      captured = true
    },
    // A pose left over from this frame must not steer a draw in the next.
    onAfterRender() { captured = false },
    dispose() {
      captured = false
      if (patch) unwrap(patch)
      patch = undefined
    },
  })
}
