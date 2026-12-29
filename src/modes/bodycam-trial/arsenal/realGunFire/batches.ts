import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

type Mesh = THREE.Mesh<THREE.BufferGeometry, THREE.Material>

/** One draw per finish on low. The source joints remain live. Cache vertices
 * relative to the grip so the entire assembly can sway without uploads. Only
 * changed ranges (trigger, slide, articulated fingers) need a new pose. */
export function gripBatches(grip: THREE.Object3D) {
  const groups = new Map<THREE.Material, Mesh[]>()
  grip.traverse(node => {
    const mesh = node as Mesh
    if (!mesh.isMesh || Array.isArray(mesh.material) || mesh.material.transparent) return
    if (!mesh.geometry.attributes.normal || !mesh.geometry.attributes.uv) return
    const list = groups.get(mesh.material) ?? []
    list.push(mesh)
    groups.set(mesh.material, list)
  })
  const batches: Mesh[] = []
  const parts: {
    source: Mesh
    target: Mesh
    original: THREE.BufferGeometry
    position: THREE.BufferAttribute
    normal: THREE.BufferAttribute
    previous: THREE.Matrix4
    shown?: boolean
  }[] = []
  for (const [material, meshes] of groups) {
    if (meshes.length < 2) continue
    const originals = meshes.map(m => m.geometry.index ? m.geometry.toNonIndexed() : m.geometry)
    const geometry = mergeGeometries(originals)
    if (!geometry) continue
    const target = new THREE.Mesh(geometry, material)
    target.frustumCulled = false
    target.visible = false
    grip.add(target)
    batches.push(target)
    let offset = 0
    for (let i = 0; i < meshes.length; i++) {
      const original = originals[i]
      const size = original.attributes.position.count * 3
      function slice(key: string) {
        const attribute = geometry.getAttribute(key) as THREE.BufferAttribute
        attribute.setUsage(THREE.DynamicDrawUsage)
        return new THREE.BufferAttribute(attribute.array.subarray(offset, offset + size), 3)
      }
      parts.push({ source: meshes[i], target, original, position: slice('position'), normal: slice('normal'),
        previous: new THREE.Matrix4().makeScale(0, 0, 0), shown: undefined })
      offset += size
    }
  }

  const transform = new THREE.Matrix4(), normalMatrix = new THREE.Matrix3()
  function draw(hide: (mesh: THREE.Object3D) => void) {
    for (const target of batches) target.visible = true
    for (const part of parts) {
      const { source, previous, position, normal, target, original } = part
      transform.identity()
      let shown = true
      for (let node: THREE.Object3D | null = source; node && node !== grip; node = node.parent) {
        if (!node.visible) shown = false
        transform.premultiply(node.matrix)
      }
      hide(source)
      if (shown === part.shown && (!shown || previous.equals(transform))) continue
      if (shown) {
        previous.copy(transform)
        position.array.set(original.attributes.position.array)
        normal.array.set(original.attributes.normal.array)
        position.applyMatrix4(transform)
        normal.applyNormalMatrix(normalMatrix.getNormalMatrix(transform))
        target.geometry.attributes.normal.needsUpdate = true
      } else position.array.fill(0)
      part.shown = shown
      target.geometry.attributes.position.needsUpdate = true
    }
  }
  return {
    draw,
    restore() { for (const mesh of batches) mesh.visible = false },
    dispose() {
      for (const mesh of batches) { mesh.removeFromParent(); mesh.geometry.dispose() }
      for (const part of parts) if (part.original !== part.source.geometry) part.original.dispose()
    },
  }
}
