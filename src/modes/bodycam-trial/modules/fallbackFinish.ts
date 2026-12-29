import * as THREE from 'three'
import {
  SEARCH_INTERVAL, advanceFinish, closeFinish, initialFinish, settleFinish,
  type CorridorView, type FinishAction, type FinishState,
} from '../fallbackFinish.ts'
import { createFinishMaterial, type FinishMaterial } from '../fallbackFinishMaterial.ts'

/**
 * Keeps the corridor weathered when the asylum dressing never arrives (a ward
 * texture that fails to load, for instance while the foley bank is fetching).
 *
 * It never replaces the corridor: the scaffold keeps its boxes, tints, shadow
 * flags and movement bounds. If the plain batch is still the hall on screen
 * two seconds in, its material is swapped for a seeded, locally generated
 * weathered clone. The moment any asylum layout takes over, or the trial
 * exits, the original material goes back and everything this module made is
 * released. Visibility is read in onBeforeRender, after the host has synced
 * the corridor for the frame.
 */

// Structural subset of the trial registry, so this file builds without it.
interface FinishHost {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  renderer: THREE.WebGLRenderer
  settings: { quality: string }
  state: { time: number }
  register(hooks: FinishHooks): void
}

interface FinishHooks {
  order: number
  onBeforeRender(state: { time: number }): void
  dispose(): void
}

/** The scaffold's hall group (corridor.ts). */
const CORRIDOR = 'Trial corridor'
/** Root names of the asylum layouts that replace it. */
const REPLACEMENT = /^asylum\b/i
/** A compile that never reports back still gets applied: it compiles on draw. */
const COMPILE_TIMEOUT = 6000

interface Debug {
  state(): Readonly<FinishState>
  view(): Readonly<CorridorView> | undefined
  finishes(): number
}

declare global {
  interface Window { bodycamFallbackFinish?: Debug }
}

type ProgramInfo = { currentProgram?: { getUniforms?(): unknown; diagnostics?: { runnable: boolean } } }

export function registerBodycamModule(api: FinishHost): void {
  const { scene, camera, renderer, settings } = api
  let fsm = initialFinish()
  let hall: THREE.Object3D | undefined
  let batch: THREE.InstancedMesh | undefined
  let nextSearch = 0
  let lastView: CorridorView | undefined
  /** The batch wearing the finish, and its own material to give back. */
  let dressed: THREE.InstancedMesh | undefined
  let original: THREE.Material | undefined
  /** The build for the current ticket, ready or still compiling. */
  let build: { ticket: number; target?: THREE.InstancedMesh; finish?: FinishMaterial; outcome?: boolean } | undefined
  let current: FinishMaterial | undefined
  const frustum = new THREE.Frustum()
  const viewProjection = new THREE.Matrix4()

  function attached(object: THREE.Object3D) {
    for (let o: THREE.Object3D | null = object; o; o = o.parent) if (o === scene) return true
    return false
  }
  function shownChain(object: THREE.Object3D) {
    for (let o: THREE.Object3D | null = object; o; o = o.parent) {
      if (!o.visible) return false
      if (o === scene) return true
    }
    return false
  }

  function locate(time: number) {
    if (batch && hall && attached(batch)) return
    batch = hall = undefined
    if (time < nextSearch) return
    nextSearch = time + SEARCH_INTERVAL
    hall = scene.getObjectByName(CORRIDOR)
    const found = hall?.children.find((o): o is THREE.InstancedMesh => o instanceof THREE.InstancedMesh)
    batch = found
    if (!found) hall = undefined
  }

  function look(time: number): CorridorView {
    locate(time)
    const position = batch?.geometry?.getAttribute('position')
    const ours = current?.material
    const material = batch?.material
    const dressable = !!batch && (material === ours || material instanceof THREE.MeshStandardMaterial)
    let onScreen = false
    if (batch && position && batch.count > 0) {
      camera.updateMatrixWorld()
      viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      frustum.setFromProjectionMatrix(viewProjection)
      batch.updateWorldMatrix(true, false)
      onScreen = frustum.intersectsObject(batch)
    }
    return {
      time,
      found: !!batch,
      geometry: !!position && position.count > 0 && !!batch && batch.count > 0,
      material: dressable,
      visible: !!batch && shownChain(batch),
      onScreen,
      replaced: scene.children.some(child => child !== hall && child.visible && REPLACEMENT.test(child.name)),
    }
  }

  function apply() {
    const finish = build?.finish
    build = undefined
    if (!batch || !finish) return // settled as a failure in onBeforeRender
    dressed = batch
    original = batch.material as THREE.Material
    batch.material = finish.material
    current = finish
  }

  /** Put the batch's own material back and release ours. */
  function restore() {
    // Only take back our own swap: if someone else has since replaced the
    // material, theirs stays.
    if (current && dressed && dressed.material === current.material && original) dressed.material = original
    current?.dispose()
    current = undefined
    dressed = original = undefined
  }

  function release() {
    build?.finish?.dispose()
    build = undefined
  }

  function prepare(ticket: number) {
    release()
    const target = batch
    if (!target) return (build = { ticket, outcome: false })
    let finish: FinishMaterial
    try {
      finish = createFinishMaterial(target, target.material as THREE.MeshStandardMaterial, settings.quality)
    } catch (error) {
      console.warn('Bodycam Trial fallback finish could not be built', error)
      return (build = { ticket, outcome: false })
    }
    const entry: NonNullable<typeof build> = { ticket, target, finish }
    build = entry
    // Compile off the critical path where the driver allows, before the swap,
    // so dressing the hall does not hitch the frame it lands on.
    let timer = 0
    const timeout = new Promise<void>(resolve => { timer = window.setTimeout(resolve, COMPILE_TIMEOUT) })
    Promise.race([renderer.compileAsync(finish.proxy, camera, scene).then(() => {}), timeout])
      .finally(() => clearTimeout(timer))
      .then(() => {
        if (build !== entry) return false // already released; do not touch its program
        const program = (renderer.properties.get(finish.material) as ProgramInfo).currentProgram
        program?.getUniforms?.() // runs three's shader error check
        return program?.diagnostics?.runnable !== false
      }, () => true)
      .then(ok => { if (build === entry) entry.outcome = ok })
  }

  function act(action: FinishAction) {
    switch (action) {
      case 'prepare': return prepare(fsm.ticket)
      case 'apply': return apply()
      case 'restore': return restore()
      case 'cancel': case 'discard': return release()
    }
  }

  const hooks: FinishHooks = {
    order: 90,
    onBeforeRender({ time }) {
      if (fsm.phase === 'closed') return
      const view = look(time)
      lastView = view
      const step = advanceFinish(fsm, view)
      fsm = step.state
      act(step.action)
      // A build that finished since last frame lands now, after this frame's
      // visibility check, never between the host's sync and the draw.
      if (fsm.phase === 'preparing' && build?.ticket === fsm.ticket && build.outcome !== undefined) {
        // Built for a batch that has since been swapped out: count it as failed.
        const ok = build.outcome && !!build.finish && build.target === batch
        const settled = settleFinish(fsm, build.ticket, ok, time)
        fsm = settled.state
        act(settled.action)
      }
    },
    dispose() {
      const step = closeFinish(fsm)
      fsm = step.state
      act(step.action)
      restore()
      release()
      batch = hall = undefined
      lastView = undefined
      if (window.bodycamFallbackFinish === debug) delete window.bodycamFallbackFinish
    },
  }

  const debug: Debug = {
    state: () => fsm,
    view: () => lastView,
    finishes: () => current?.finishes.length ?? 0,
  }
  window.bodycamFallbackFinish = debug
  api.register(hooks)
}
