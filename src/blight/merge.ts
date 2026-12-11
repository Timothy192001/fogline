// Merge static meshes that share a material into one mesh each (Step 25.3): fewer draw calls for walls, posts,
// boards. Only plain opaque meshes that are direct children of `group` are merged; sprites, transparent things,
// skinned or `userData.dynamic` meshes and anything with a different shadow setting stay as they are.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export interface MergeReport { before: number; after: number; merged: number }

/** Key that decides which meshes can share one merged mesh. */
export function mergeKey(m: THREE.Mesh): string | null {
  const mat = m.material as THREE.Material
  if (!m.isMesh || Array.isArray(m.material) || (m as THREE.SkinnedMesh).isSkinnedMesh || (m as THREE.InstancedMesh).isInstancedMesh) return null
  if (mat.transparent || m.userData.dynamic || m.renderOrder !== 0 || !m.geometry.index) return null
  return `${mat.uuid}|${m.castShadow}|${m.receiveShadow}|${Object.keys(m.geometry.attributes).sort().join(',')}`
}

export function mergeStatic(group: THREE.Group): MergeReport {
  group.updateMatrixWorld(true)
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert()
  const buckets = new Map<string, THREE.Mesh[]>()
  const meshes = group.children.filter((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh[]
  for (const m of meshes) {
    const k = mergeKey(m)
    if (!k) continue
    const list = buckets.get(k) ?? []
    list.push(m)
    buckets.set(k, list)
  }
  let merged = 0, after = meshes.length
  for (const list of buckets.values()) {
    if (list.length < 2) continue
    const geos = list.map((m) => m.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld)))
    const g = mergeGeometries(geos, false)
    for (const x of geos) x.dispose()
    if (!g) continue
    const first = list[0]
    const one = new THREE.Mesh(g, first.material)
    one.name = `merged:${(first.material as THREE.Material).name || first.name || 'static'}`
    one.castShadow = first.castShadow
    one.receiveShadow = first.receiveShadow
    for (const m of list) { m.removeFromParent(); m.geometry.dispose() }
    group.add(one)
    merged += list.length
    after -= list.length - 1
  }
  return { before: meshes.length, after, merged }
}
