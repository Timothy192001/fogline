import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// buildHand leaves each articulated phalanx and its pad as separate draws.
// Keep its joints, materials, vertex positions and UVs exactly. One rigid
// bone per leaf lets the original pose() animate two batches per hand.
export function batchGlove(hand: THREE.Object3D) {
  const leaves: { mesh: THREE.Mesh; bone: THREE.Bone; parent: THREE.Object3D; index: number }[] = []
  const sets = new Map<THREE.Material, THREE.BufferGeometry[]>()
  hand.traverseVisible(node => {
    if (!(node instanceof THREE.Mesh) || node.children.length || !node.parent ||
        Array.isArray(node.material) || !(node.material instanceof THREE.MeshStandardMaterial)) return
    const bone = new THREE.Bone()
    bone.position.copy(node.position)
    bone.quaternion.copy(node.quaternion)
    bone.scale.copy(node.scale)
    const g = node.geometry.index ? node.geometry.toNonIndexed() : node.geometry.clone()
    const n = g.attributes.position.count
    const index = new Uint16Array(n * 4), weight = new Float32Array(n * 4)
    for (let i = 0; i < n; i++) {
      index[4 * i] = leaves.length
      weight[4 * i] = 1
    }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4))
    g.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4))
    if (!sets.has(node.material)) sets.set(node.material, [])
    sets.get(node.material)!.push(g)
    leaves.push({ mesh: node, bone, parent: node.parent, index: node.parent.children.indexOf(node) })
  })
  // Geometry is already local to each joint. Identity inverses preserve
  // even the cloth shader's original, untransformed grain coordinates.
  const skeleton = new THREE.Skeleton(leaves.map(l => l.bone), leaves.map(() => new THREE.Matrix4()))
  const batches: THREE.SkinnedMesh[] = []
  for (const [material, parts] of sets) {
    const batch = new THREE.SkinnedMesh(mergeGeometries(parts), material)
    parts.forEach(g => g.dispose())
    batch.bind(skeleton, new THREE.Matrix4())
    batch.frustumCulled = false
    batches.push(batch)
  }
  for (const { mesh, bone, parent } of leaves) parent.remove(mesh).add(bone)
  hand.add(...batches)
  return () => {
    for (const mesh of batches) {
      mesh.removeFromParent()
      mesh.geometry.dispose()
    }
    skeleton.dispose()
    for (const { mesh, bone, parent, index } of leaves) {
      parent.remove(bone).add(mesh)
      parent.children.splice(index, 0, parent.children.pop()!)
    }
  }
}
