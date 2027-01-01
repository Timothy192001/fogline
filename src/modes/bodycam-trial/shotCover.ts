import type * as THREE from 'three'

/** The first solid face under the centre of the lens, before recoil. Use the
 * actual triangles so the opening between two doors stays clear even when
 * both leaves share a mesh. Characters have their own hit tests. */
export function shotCover(scene: THREE.Scene, camera: THREE.Camera, ray: THREE.Raycaster) {
  camera.getWorldPosition(ray.ray.origin)
  camera.getWorldDirection(ray.ray.direction)
  const solids: THREE.Mesh[] = []
  function collect(node: THREE.Object3D) {
    if (!node.visible || node.userData.bodycamNoCollide) return
    const mesh = node as THREE.Mesh
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) return
    if (mesh.isMesh) {
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      if (materials.some(opaque)) solids.push(mesh)
    }
    node.children.forEach(collect)
  }
  // Only the active set and its props. The other scene roots include the
  // viewmodel, actors, ejected brass and the partner's handheld torch.
  for (const root of scene.children) {
    if (root.name === 'Asylum corridor' || root.name === 'Trial corridor') collect(root)
  }
  return ray.intersectObjects<THREE.Mesh>(solids, false).find(({ object, face }) => {
    if (!face) return false
    const m = object.material
    return !Array.isArray(m) || opaque(m[face.materialIndex])
  })
}

function opaque(material: THREE.Material) {
  return material.visible && !material.transparent && material.depthWrite
}
