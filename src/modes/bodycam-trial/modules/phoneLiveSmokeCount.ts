// Discharge owns the puffs, buffers and lighting callback. Only borrow the
// draw limits for the scene pass, so a geometry swap between frames sees
// the owner's original instanceCount (normally Infinity).
interface Look {
  readonly isInstancedBufferAttribute: boolean
  readonly itemSize: number
  readonly count: number
  readonly array: Float32Array
}

interface SmokeGeometry {
  readonly isInstancedBufferGeometry: boolean
  readonly attributes: { look?: Look }
  instanceCount: number
}

interface SceneChild {
  readonly name: string
  readonly parent: object | null
  readonly geometry?: unknown
  visible: boolean
}

interface SmokeScene {
  readonly children: readonly SceneChild[]
}

/** 'look' is (opacity, seed, age). Match the vertex shader's cutoff exactly.
 * The transparent puffs blend in emission order, including across holes. */
export function liveSmokeCount(look: Float32Array): number {
  for (let i = look.length - 3; i >= 0; i -= 3) {
    if (look[i] > 0) return i / 3 + 1
  }
  return 0
}

function isSmoke(child: SceneChild): boolean {
  return child.name === 'Gun smoke'
}

export function createSmokeHooks(scene: SmokeScene, pointer: { readonly matches: boolean }) {
  let smoke: SceneChild | undefined
  let geometry: SmokeGeometry | undefined
  let originalCount = 0
  let hidden = false
  let warmed = false
  let disposed = false

  function restore() {
    if (!geometry || !smoke) return
    geometry.instanceCount = originalCount
    if (hidden) smoke.visible = true
    geometry = undefined
  }

  return {
    // After discharge's update (25), before the puddle pass (95). A hidden
    // mesh never enters the render list or does the per-draw light lookups.
    order: 90,
    onBeforeRender() {
      restore() // also recover if a previous render was interrupted
      if (disposed || !pointer.matches) return
      // Discharge adds its mesh directly to the scene. Avoid walking the
      // corridor and all its descendants to find it on every frame.
      if (!smoke || smoke.parent !== scene || !isSmoke(smoke)) {
        smoke = scene.children.find(isSmoke)
        warmed = false
      }
      if (!smoke?.visible) return

      // The optional octagon changes the vertex/index streams only.
      const current = smoke.geometry as SmokeGeometry | undefined
      const look = current?.attributes?.look
      if (!current?.isInstancedBufferGeometry || !(current.instanceCount > 0) ||
          !look?.isInstancedBufferAttribute || look.itemSize !== 3 ||
          !(look.array instanceof Float32Array) || !look.count || look.array.length !== look.count * 3) return

      geometry = current
      originalCount = current.instanceCount
      const count = liveSmokeCount(look.array)
      // Keep one clipped instance on the first empty frame so the first
      // trigger pull doesn't have to compile the shader. A live shot also
      // warms it, and needs its entire prefix even on that first frame.
      current.instanceCount = Math.min(originalCount, warmed ? count : Math.max(1, count))
      hidden = current.instanceCount === 0
      if (hidden) smoke.visible = false
    },
    onAfterRender() {
      if (geometry && smoke?.visible) warmed = true
      restore()
    },
    dispose() {
      restore()
      smoke = undefined
      disposed = true
    },
  }
}

export function registerBodycamModule(api: {
  scene: SmokeScene
  register(hooks: ReturnType<typeof createSmokeHooks>): void
}): void {
  if (typeof matchMedia !== 'function') return
  const pointer = matchMedia('(pointer: coarse)')
  if (pointer.matches) api.register(createSmokeHooks(api.scene, pointer))
}
