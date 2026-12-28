import * as THREE from 'three'
import { hazePolicy, patchHazeShader, planHaze, readSlices, retainedCount, writeSlices } from '../phoneHaze.ts'

// Structural subset of the trial registry, so this module can be imported
// and run on its own, like the lighting module it adjusts.
interface HazeContext {
  scene: THREE.Scene
  settings: { quality: string }
}

interface HazeHooks {
  order: number
  onInit(ctx: HazeContext): void
  onBeforeRender(): void
  dispose(): void
}

type HazeMaterial = THREE.ShaderMaterial & { uniforms: { sliceWeight?: THREE.IUniform<number> } }

/** Everything we change on someone else's mesh, kept so exit is exact. */
interface Saved {
  matrices: Float32Array
  count: number
  weight: number
  uniforms: Record<string, THREE.IUniform>
  fragmentShader: string
}

function findHaze(scene: THREE.Scene) {
  // The player's haze only. Partner beams and their volumes keep their own budget.
  const haze = scene.getObjectByName('Flashlight haze')
  if (!(haze instanceof THREE.InstancedMesh)) return null
  const material = haze.material as HazeMaterial
  if (!(material instanceof THREE.ShaderMaterial) || typeof material.uniforms.sliceWeight?.value !== 'number') return null
  return { haze, material, weight: material.uniforms.sliceWeight as THREE.IUniform<number> }
}

function findLamp(scene: THREE.Scene) {
  const lamp = scene.getObjectByName('Body flashlight')
  return lamp instanceof THREE.SpotLight && lamp.castShadow ? lamp : null
}

/** Halve the plane stack in place, reusing its instance buffer and material.
 * Returns per-frame sync and exact restore, or null if the haze was missing
 * or not the shape we expected, in which case nothing was touched. */
function reduce(scene: THREE.Scene) {
  const found = findHaze(scene)
  if (!found) return null
  const { haze, material, weight } = found
  const slices = readSlices(haze.instanceMatrix.array, haze.count)
  if (!slices) return null
  const count = retainedCount(haze.count)
  if (count >= haze.count) return null

  const lamp = findLamp(scene)
  const patched = lamp ? patchHazeShader(material.fragmentShader) : null
  const plan = planHaze(slices, weight.value, count, patched !== null)
  const saved: Saved = {
    matrices: new Float32Array(haze.instanceMatrix.array),
    count: haze.count,
    weight: weight.value,
    uniforms: material.uniforms,
    fragmentShader: material.fragmentShader,
  }

  writeSlices(haze.instanceMatrix.array, plan)
  haze.instanceMatrix.needsUpdate = true
  haze.count = count
  // Recomputed lazily by the frustum test from the retained instances only.
  haze.boundingSphere = haze.boundingBox = null
  weight.value = plan.weight

  // Dust shares the uniforms object with the haze. Give the haze its own
  // table that points at the SAME uniform slots (time, depth map, matrices
  // still update live) plus the ramp's, and leave the dust's untouched.
  const ramp = {
    phoneHazeNear: { value: lamp?.shadow.camera.near ?? 0.12 },
    phoneHazeFar: { value: lamp?.distance || lamp?.shadow.camera.far || 19 },
    phoneHazeSpan: { value: plan.span },
  }
  if (patched && lamp) {
    material.uniforms = { ...material.uniforms, ...ramp }
    material.fragmentShader = patched
    material.needsUpdate = true
  }

  return {
    haze,
    sync() {
      if (!patched || !lamp) return
      // Mirrors SpotLightShadow.updateMatrices, which runs later this frame.
      ramp.phoneHazeNear.value = lamp.shadow.camera.near
      ramp.phoneHazeFar.value = lamp.distance || lamp.shadow.camera.far
    },
    restore() {
      haze.instanceMatrix.array.set(saved.matrices)
      haze.instanceMatrix.needsUpdate = true
      haze.count = saved.count
      haze.boundingSphere = haze.boundingBox = null
      weight.value = saved.weight
      if (patched) {
        material.uniforms = saved.uniforms
        material.fragmentShader = saved.fragmentShader
        material.needsUpdate = true
      }
    },
  }
}

export function registerBodycamModule(api: { register(hooks: HazeHooks): void }) {
  let scene: THREE.Scene | undefined
  let stack: ReturnType<typeof reduce> | undefined
  let pending = false
  api.register({
    // After lighting (40) has built the haze. Before any first draw, so the
    // patched shader compiles with everything else rather than mid-play.
    order: 41,
    onInit(ctx) {
      const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
      const search = typeof location === 'undefined' ? '' : location.search
      if (!hazePolicy(ctx.settings.quality, coarse, search).reduce) return
      scene = ctx.scene
      stack = reduce(scene)
      // A later-ordered module may still add the haze during init.
      pending = !stack
    },
    onBeforeRender() {
      if (pending && scene) {
        pending = false
        stack = reduce(scene)
      }
      if (!stack) return
      // Lighting was stopped and took its haze with it. Nothing left to drive.
      if (!stack.haze.parent) {
        stack.restore()
        stack = null
        return
      }
      stack.sync()
    },
    dispose() {
      stack?.restore()
      stack = undefined
      scene = undefined
      pending = false
    },
  })
}
