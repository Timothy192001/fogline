// Glare (50) places a full-screen quad in NDC. Rolling shutter (1000)
// subsequently changes the view of the world, including the torch, but
// the quad's vertex shader bypasses that view. Both still go through the
// same post-processing and barrel distortion after this draw.
const SHUTTER_ORDER = 1000
const EPSILON = 1e-7 // NDC, only for roundoff along the same camera ray

interface Centre { x: number; y: number }
interface Matrix { elements: ArrayLike<number> }

interface Child {
  name: string
  parent: object | null
  visible: boolean
  matrixWorld: Matrix
  updateWorldMatrix(parents: boolean, children: boolean): void
  isPoints?: boolean
  isMesh?: boolean
  material?: {
    name: string
    visible: boolean
    uniforms?: { at?: { value: Centre }; level?: { value: number } }
  }
}

interface Host {
  scene: { children: readonly Child[] }
  camera: { matrixAutoUpdate: boolean; matrixWorldInverse: Matrix; projectionMatrix: Matrix }
  reducedMotion: boolean
  register(hooks: {
    order: number
    onBeforeRender(): void
    onAfterRender?(): void
    dispose(): void
  }): void
}

// The sightline point is the local origin. Transform its world translation
// through the affine view, then divide by clip w. Reject clipped depths but
// let the shutter carry a framed light over the edge without pinning it.
function project(world: ArrayLike<number>, view: ArrayLike<number>, p: ArrayLike<number>, out: Centre) {
  const x = world[12], y = world[13], z = world[14]
  const u = view[0] * x + view[4] * y + view[8] * z + view[12]
  const v = view[1] * x + view[5] * y + view[9] * z + view[13]
  const d = view[2] * x + view[6] * y + view[10] * z + view[14]
  const w = p[3] * u + p[7] * v + p[11] * d + p[15]
  const depth = p[2] * u + p[6] * v + p[10] * d + p[14]
  if (!(w > 0 && Number.isFinite(w) && Math.abs(depth) <= w)) return false
  out.x = (p[0] * u + p[4] * v + p[8] * d + p[12]) / w
  out.y = (p[1] * u + p[5] * v + p[9] * d + p[13]) / w
  return Number.isFinite(out.x) && Number.isFinite(out.y)
}

function matches(a: Centre, b: Centre) {
  return Math.abs(a.x - b.x) <= EPSILON && Math.abs(a.y - b.y) <= EPSILON
}

export function registerBodycamModule({ scene, camera, reducedMotion, register }: Host): void {
  if (reducedMotion) return
  const view = new Float64Array(16)
  const projected = { x: 0, y: 0 }
  let armed = false, disposed = false
  let borrowed: Centre | undefined
  let x = 0, y = 0

  function restore() {
    armed = false
    // A later writer owns any new centre, even on an interrupted draw.
    if (borrowed && borrowed.x === projected.x && borrowed.y === projected.y) {
      borrowed.x = x
      borrowed.y = y
    }
    borrowed = undefined
  }

  function dispose() {
    disposed = true
    restore()
  }

  register({
    order: SHUTTER_ORDER - 1,
    onBeforeRender() {
      restore()
      if (disposed || !camera.matrixAutoUpdate) return
      view.set(camera.matrixWorldInverse.elements)
      armed = true
    },
    dispose,
  })

  register({
    order: SHUTTER_ORDER + 1,
    onBeforeRender() {
      // Only rollingShutter takes the camera out of auto-update for a draw.
      if (!armed || camera.matrixAutoUpdate) return
      armed = false
      // Both objects are direct scene children. Reacquire them so a removed
      // probe can never steer the residual glow during a fade.
      let probe: Child | undefined, at: Centre | undefined
      for (const child of scene.children) {
        if (!child.visible || child.parent !== scene) continue
        if (child.isPoints && child.name === 'Glare sightline') probe = child
        if (child.isMesh && child.name === 'Lens glare') {
          const material = child.material
          if (material?.visible && material.name === 'LensGlare') {
            const uniforms = material.uniforms
            if ((uniforms?.level?.value ?? 0) > 0) at = uniforms?.at?.value
          }
        }
      }
      if (!probe || !at || !(Math.max(Math.abs(at.x), Math.abs(at.y)) < 1)) return

      // Glare moves the probe 3 cm towards the lens for its depth query.
      // It must still project to the selected centre in the original view.
      probe.updateWorldMatrix(true, false)
      const world = probe.matrixWorld.elements, p = camera.projectionMatrix.elements
      if (!project(world, view, p, projected) || !matches(at, projected)) return
      if (!project(world, camera.matrixWorldInverse.elements, p, projected) || matches(at, projected)) return

      borrowed = at
      x = at.x
      y = at.y
      at.x = projected.x
      at.y = projected.y
    },
    onAfterRender: restore,
    dispose,
  })
}
