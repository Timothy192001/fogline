// The Blender-baked field kit (public/eras/modern/scans/fl_field.glb, tools/terrain/kit.py) for any mode: shell- and
// blight-shattered tall trees (snag_a/b/c), broken fence sections (fence) and ruined brick farmhouses (ruin_a/b).
// Made for Fogline's terrain pass (game/terrain.ts); Blighthold (blight/fieldkit.ts) and Holdfast
// (eras/modern/fieldkit.ts) place the same props round their own maps. Each material's copies are merged into one
// static mesh (4 draw calls in all, whatever the count). Not solid: decoration only, gameplay is unchanged.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export type FieldProp = 'snag_a' | 'snag_b' | 'snag_c' | 'fence' | 'ruin_a' | 'ruin_b'

const base = (): string => (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './'

export function mulberry(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A prop's place: position, yaw, scale and a small tip about x / z (radians). */
export function fieldPose(x: number, y: number, z: number, yaw: number, s = 1, tx = 0, tz = 0): THREE.Matrix4 {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(tx, yaw, tz, 'YXZ')), new THREE.Vector3(s, s, s))
}

export interface FieldKitOpts {
  /** Multiplied into each material's photo colour (night / day grade). */
  tint: number
  envMapIntensity?: number
  /** Draw them into the shadow map too (Fogline: no, far in the fog). */
  castShadow?: boolean
  /** False once the mode has been left while the file was loading: nothing is added. */
  alive?: () => boolean
  /** Extra per-material set-up (a mode's own surface shader, wetness...). */
  style?: (m: THREE.MeshStandardMaterial) => void
}

/** Load the kit and add the given props (merged per material). Resolves with the meshes added. */
export async function placeField(parent: THREE.Object3D, poses: [FieldProp, THREE.Matrix4][], o: FieldKitOpts): Promise<THREE.Mesh[]> {
  let g: { scene: THREE.Group }
  try { g = await new GLTFLoader().loadAsync(`${base()}eras/modern/scans/fl_field.glb`) } catch (e) { console.warn('field kit', e); return [] }
  if (o.alive && !o.alive()) return []
  g.scene.updateMatrixWorld(true)
  // each prop: its pieces in its own space (centred, foot at y 0), by material
  const kinds = new Map<string, Map<THREE.Material, THREE.BufferGeometry[]>>()
  for (const node of g.scene.children) {
    const inv = new THREE.Matrix4().makeTranslation(-node.position.x, -node.position.y, -node.position.z)
    const by = new Map<THREE.Material, THREE.BufferGeometry[]>()
    node.traverse((n) => {
      const m = n as THREE.Mesh
      if (!m.isMesh) return
      const geo = m.geometry.clone().applyMatrix4(inv.clone().multiply(m.matrixWorld))
      for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k)
      const l = by.get(m.material as THREE.Material) ?? []
      l.push(geo.index ? geo.toNonIndexed() : geo)
      by.set(m.material as THREE.Material, l)
    })
    kinds.set(node.name, by)
  }
  const out: THREE.Mesh[] = []
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>()
  for (const [kind, m4] of poses) for (const [mat, l] of kinds.get(kind) ?? []) {
    const list = byMat.get(mat) ?? []
    for (const geo of l) list.push(geo.clone().applyMatrix4(m4))
    byMat.set(mat, list)
  }
  for (const [mat, list] of byMat) {
    const geo = mergeGeometries(list, false)
    for (const x of list) x.dispose()
    if (!geo) continue
    const sm = mat as THREE.MeshStandardMaterial
    sm.color.multiply(new THREE.Color(o.tint))
    sm.envMapIntensity = o.envMapIntensity ?? 0.3
    o.style?.(sm)
    const mesh = new THREE.Mesh(geo, sm)
    mesh.name = 'field-kit'
    mesh.receiveShadow = true
    mesh.castShadow = !!o.castShadow
    mesh.matrixAutoUpdate = false
    parent.add(mesh); out.push(mesh)
  }
  for (const by of kinds.values()) for (const l of by.values()) for (const x of l) x.dispose()
  return out
}

/**
 * Scatter `n` props of `kinds` (in turn) at spots `spot()` proposes that `ok()` accepts, standing on `ground`.
 * Snags get a random size and a small lean; fences a slight tip with the slope; ruins are placed by the caller.
 */
export function scatter(out: [FieldProp, THREE.Matrix4][], r: () => number, n: number, kinds: FieldProp[], spot: () => [number, number], ok: (x: number, z: number) => boolean, ground: (x: number, z: number) => number): void {
  for (let i = 0, k = 0; i < n * 40 && k < n; i++) {
    const [x, z] = spot()
    if (!ok(x, z)) continue
    const kind = kinds[k % kinds.length]
    const snag = kind.startsWith('snag')
    out.push([kind, fieldPose(x, ground(x, z) - (snag ? 0.15 : 0.05), z, r() * 6.3, snag ? 0.8 + r() * 0.5 : 1, (r() - 0.5) * (snag ? 0.12 : 0.1), (r() - 0.5) * (snag ? 0.12 : 0.1))])
    k++
  }
}
