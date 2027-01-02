import type { InstancedBufferGeometry, InstancedMesh, Mesh } from 'three'
import { MAX_PATCHES } from '../actorContact.ts'
import { CONTACT_STRIDE, FEET, REACH } from '../contacts.ts'
import type { BodycamAPI } from '../registry.ts'

// Both producers sample the same world-space bones, but pack different subsets
// in different orders. Only compare their live prefixes, in metres.
const FOOT_RADIUS = Math.fround(FEET[0][2])
const BOOT_WIDTH = 0.32
const MAX_LENGTH = BOOT_WIDTH + 0.2 * 1.45
const PATCH_LIFT = 0.003
const EPSILON = 0.001 // allow float packing error, well inside the penumbra
const MATRIX = 16
const STRENGTH = 5 // instanceMatrix[1].y in the Actor contacts shader

function bootPatch(m: Float32Array, i: number, floorY: number, dx: number, dz: number) {
  // The two horizontal columns are scaled by width and length before yaw.
  // Knees, shoulders, hips and ribs all have different widths, even on a boot.
  const width = Math.hypot(m[i], m[i + 2])
  const length = Math.hypot(m[i + 8], m[i + 10])
  return Math.abs(width - BOOT_WIDTH) <= EPSILON
    && length >= BOOT_WIDTH - EPSILON && length <= MAX_LENGTH + EPSILON
    // Crossed feet can share a centre. An elongated print follows the sole,
    // while a round heel or toe print carries no reliable heading.
    && (length <= BOOT_WIDTH + EPSILON || Math.abs(dx * m[i + 10] - dz * m[i + 8]) <= EPSILON * length)
    && Math.abs(m[i + 13] - PATCH_LIFT - floorY) <= EPSILON
    && m[i + STRENGTH] > 0 && m[i + STRENGTH] <= 1
}

/** One capsule can replace at most one patch. The patch centre moves along
 * the segment as the foot rolls, all the way to either end on push-off. */
function matchingPatch(data: Float32Array, k: number, floorY: number, m: Float32Array, count: number) {
  const ax = data[k], h0 = data[k + 1], az = data[k + 2]
  const dx = data[k + 4] - ax, h1 = data[k + 5], dz = data[k + 6] - az
  const span2 = dx * dx + dz * dz
  let best = EPSILON * EPSILON, match = -1
  for (let i = 0; i < count * MATRIX; i += MATRIX) {
    const x = m[i + 12] - ax, z = m[i + 14] - az
    const t = span2 > 0 ? Math.max(0, Math.min(1, (x * dx + z * dz) / span2)) : 0
    const distance2 = (x - dx * t) ** 2 + (z - dz * t) ** 2
    if (!(distance2 <= best) || !bootPatch(m, i, floorY, dx, dz)) continue
    // Heights in the capsule are clearances above its receiver. A vertical
    // boot can still be planted at the lower endpoint.
    const clearance = span2 > 0 ? h0 * (1 - t) + h1 * t : Math.min(h0, h1)
    if (clearance >= 0 && clearance < REACH * FOOT_RADIUS) {
      best = distance2
      match = i + STRENGTH
    }
  }
  return match
}

export function registerBodycamModule({ scene, camera, register }: BodycamAPI) {
  const offsets = new Uint16Array(MAX_PATCHES)
  const strengths = new Float32Array(MAX_PATCHES)
  let saved = 0
  let target: InstancedMesh['instanceMatrix'] | undefined
  let original: Float32Array | undefined

  function restore() {
    if (!target || !original) return
    for (let i = 0; i < saved; i++) {
      // A new pose may already have reused this slot after an interrupted draw.
      if (original[offsets[i]] === 0) original[offsets[i]] = strengths[i]
    }
    if (target.array === original) target.needsUpdate = true
    saved = 0
    target = undefined
    original = undefined
  }

  register({
    order: 36, // Actor contacts (30) and Floor contacts (35) have both repacked
    onBeforeRender() {
      restore()
      const floor = scene.children.find(o => o.name === 'Floor contacts') as Mesh<InstancedBufferGeometry> | undefined
      const actor = scene.children.find(o => o.name === 'Actor contacts') as InstancedMesh | undefined
      if (!floor?.visible || !actor?.visible || !floor.isMesh || !actor.isInstancedMesh
        || !camera.layers.test(floor.layers) || !camera.layers.test(actor.layers)
        || Array.isArray(floor.material) || !floor.material.visible
        || Array.isArray(actor.material) || !actor.material.visible) return

      const { attributes, instanceCount } = floor.geometry
      const { startRadius, endPoint } = attributes
      const { instanceMatrix, count } = actor
      if (!startRadius || !endPoint || !('data' in startRadius) || !('data' in endPoint)
        || startRadius.data !== endPoint.data || startRadius.data.stride !== CONTACT_STRIDE
        || startRadius.itemSize !== 4 || startRadius.offset !== 0 || endPoint.itemSize !== 3 || endPoint.offset !== 4
        || instanceMatrix.itemSize !== MATRIX) return
      const data = startRadius.data.array, m = instanceMatrix.array
      if (!(data instanceof Float32Array) || !(m instanceof Float32Array)
        || !Number.isInteger(instanceCount) || instanceCount <= 0 || instanceCount * CONTACT_STRIDE > data.length
        || !Number.isInteger(count) || count <= 0 || count > MAX_PATCHES || count * MATRIX > m.length) return

      for (let k = 0; k < instanceCount * CONTACT_STRIDE; k += CONTACT_STRIDE) {
        // No fallen torso or limb capsule uses the foot radius.
        if (data[k + 3] !== FOOT_RADIUS) continue
        const offset = matchingPatch(data, k, floor.position.y, m, count)
        if (offset < 0) continue
        target = instanceMatrix
        original = m
        offsets[saved] = offset
        strengths[saved++] = m[offset]
        m[offset] = 0
      }
      if (target) target.needsUpdate = true
    },
    onAfterRender: restore,
    dispose: restore,
  })
}
