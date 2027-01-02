import { phoneEligible } from '../phoneResolution.ts'
import type { BodycamAPI } from '../registry.ts'

// Only the direct children of the impact group are candidates. In particular,
// neither the flashlight's suspended motes nor the gun smoke belong to it.
interface Pool {
  name: string
  visible: boolean
  isInstancedMesh?: boolean
  count?: number
  instanceMatrix?: { itemSize: number; array: ArrayLike<number> }
}

interface Scene {
  children: readonly { name: string; visible: boolean; children: readonly Pool[] }[]
}

/** impacts.ts writes makeScale(0, 0, 0) on expiry, leaving fade untouched.
 * Check the whole rotated basis, ignoring translation and homogeneous W.
 * Even the faintest nonzero puff keeps the original draw and instance order. */
function allExpired(matrices: ArrayLike<number>, count: number): boolean {
  const end = count * 16
  if (!Number.isInteger(count) || count < 0 || end > matrices.length) return false
  for (let i = 0; i < end; i += 16) {
    for (let column = i; column < i + 12; column += 4) {
      if (matrices[column] !== 0 || matrices[column + 1] !== 0 || matrices[column + 2] !== 0) return false
    }
  }
  return true
}

export function impactDustHooks(scene: Scene, settings: { quality: string }, pointer: { matches: boolean }) {
  let warmed: Pool | undefined
  let hidden: Pool | undefined

  function restore() {
    if (hidden) hidden.visible = true
    hidden = undefined
  }

  return {
    // After impacts (5), before puddles (95) can render a reflection.
    order: 6,
    onBeforeRender() {
      restore() // A previous draw may have thrown before onAfterRender.
      if (!phoneEligible(pointer.matches, settings.quality)) return
      const group = scene.children.find(child => child.name === 'Bullet impacts')
      if (!group?.visible) return
      const dust = group.children.find(child => child.name === 'Impact dust')
      if (!dust?.visible || !dust.isInstancedMesh || dust.instanceMatrix?.itemSize !== 16 || dust.count === undefined) return

      // Let each new pool take its initial empty pass to compile the shader.
      if (warmed !== dust) {
        warmed = dust
        return
      }
      // Count is a high-water mark. A shot can reuse any slot without
      // increasing it, so read the updated transforms even on a full ring.
      if (allExpired(dust.instanceMatrix.array, dust.count)) {
        hidden = dust
        dust.visible = false
      }
    },
    onAfterRender: restore,
    dispose() {
      restore()
      warmed = undefined
    },
  }
}

export function registerBodycamModule({ scene, settings, register }: BodycamAPI): void {
  if (typeof matchMedia !== 'function') return
  register(impactDustHooks(scene, settings, matchMedia('(pointer: coarse)')))
}
