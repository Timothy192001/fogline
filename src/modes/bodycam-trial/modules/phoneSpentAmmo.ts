import { phoneEligible } from '../phoneResolution.ts'

// Both discharge and magazineDrop put their pools directly under the scene.
// Keep this structural so the draw hooks also work without either owner.
interface Child {
  name: string
  visible: boolean
}

interface MatrixBuffer {
  itemSize: number
  array: ArrayLike<number>
  version: number
}

interface Pool extends Child {
  isInstancedMesh: true
  instanceMatrix: MatrixBuffer
  count: number
}

interface Host {
  scene: { children: readonly Child[] }
  settings: { quality: string }
  register(hooks: ReturnType<typeof spentAmmoHooks>): void
}

function isPool(child: Child): child is Pool {
  if (child.name !== 'Spent cases' && child.name !== 'Spent magazines' && child.name !== 'Spent magazine rounds') return false
  const mesh = child as Partial<Pool>
  return mesh.isInstancedMesh === true && mesh.instanceMatrix?.itemSize === 16 &&
    typeof mesh.count === 'number' && Number.isInteger(mesh.count) && mesh.count > 0 &&
    mesh.instanceMatrix.array.length >= 16 * mesh.count
}

/** Keep holes in place. A dry reload can leave an empty round slot below a
 * loaded one, and an older magazine can still be resting past the ring head.
 * Only the three basis columns encode scale. Ignore translation and w, and
 * preserve even the tiny, rotated 0.001-scale magazine transforms. */
export function spentDrawCount(array: ArrayLike<number>, count: number): number {
  for (let i = count - 1; i >= 0; i--) {
    const m = i * 16
    if (array[m] || array[m + 1] || array[m + 2] ||
        array[m + 4] || array[m + 5] || array[m + 6] ||
        array[m + 8] || array[m + 9] || array[m + 10]) return i + 1
  }
  return 0
}

interface Draw {
  mesh: Pool
  ownerCount: number
  warmed: boolean
  buffer?: MatrixBuffer
  array?: ArrayLike<number>
  version?: number
  drawCount: number
}

export function spentAmmoHooks({ scene, settings }: Pick<Host, 'scene' | 'settings'>, pointer: { matches: boolean }) {
  const cache = new WeakMap<Pool, Draw>()
  const frame: Draw[] = []
  let disposed = false

  function restore(rendered = false) {
    for (const draw of frame) {
      draw.mesh.count = draw.ownerCount
      if (rendered) draw.warmed = true
    }
    frame.length = 0
  }

  return {
    // Restore even after an interrupted draw before discharge (25) advances
    // its ring with (next + 1) % brass.count.
    order: 24,
    onUpdate() { if (frame.length) restore() },
    onBeforeRender() {
      if (frame.length) restore()
      if (disposed || !phoneEligible(pointer.matches, settings.quality)) return
      for (const mesh of scene.children) {
        if (!mesh.visible || !isPool(mesh)) continue
        const { count, instanceMatrix: buffer } = mesh
        let draw = cache.get(mesh)
        if (!draw) {
          draw = { mesh, ownerCount: count, warmed: false, drawCount: 0 }
          cache.set(mesh, draw)
        }
        frame.push(draw)
        const resized = draw.ownerCount !== count
        draw.ownerCount = count
        // Leave the first complete draw at full size for the owners' shader
        // warm-up, including the shadow pass for magazines and top rounds.
        if (!draw.warmed) continue
        if (resized || draw.buffer !== buffer || draw.array !== buffer.array || draw.version !== buffer.version) {
          draw.drawCount = spentDrawCount(buffer.array, count)
          draw.buffer = buffer
          draw.array = buffer.array
          draw.version = buffer.version
        }
        mesh.count = draw.drawCount
      }
    },
    onAfterRender() { restore(true) },
    dispose() {
      disposed = true
      restore()
    },
  }
}

export function registerBodycamModule(api: Host): void {
  if (typeof matchMedia === 'function') api.register(spentAmmoHooks(api, matchMedia('(pointer: coarse)')))
}
