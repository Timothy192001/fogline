import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// The original rig has separate draws for every finger joint and pad.
// Pack the rigid vertices once per finish. Keep local coordinates for the
// cloth shader, moving just the positions and normals used for lighting.
function combine(parts: THREE.Mesh[], finish: THREE.Material) {
  const originals = parts.map(part => part.geometry)
  const pieces = originals.map((g, index) => {
    const piece = g.index ? g.toNonIndexed() : new THREE.BufferGeometry().copy(g)
    const ids = new Uint8Array(piece.attributes.position.count).fill(index)
    piece.setAttribute('gunPart', new THREE.BufferAttribute(ids, 1))
    return piece
  })
  const geometry = mergeGeometries(pieces)
  if (!geometry) return
  const poses = parts.map(() => new THREE.Matrix4())
  const material = finish.clone()
  const key = finish.customProgramCacheKey()
  material.customProgramCacheKey = () => key + '-rigid-' + poses.length
  material.onBeforeCompile = (shader, renderer) => {
    finish.onBeforeCompile(shader, renderer)
    shader.uniforms.gunPose = { value: poses }
    shader.vertexShader = `
      attribute float gunPart;
      uniform mat4 gunPose[${poses.length}];
    ` + shader.vertexShader
      .replace('#include <beginnormal_vertex>', `$&
        objectNormal = mat3(gunPose[int(gunPart)]) * objectNormal;`)
      .replace('#include <begin_vertex>', `$&
        transformed = (gunPose[int(gunPart)] * vec4(transformed, 1.0)).xyz;`)
  }
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false // joints move outside the unposed geometry bounds
  return {
    show(root: THREE.Object3D, inverse: THREE.Matrix4) {
      // A hidden magazine, swapped gun or replaced surface can always
      // use the regular draw path, without rebuilding buffers mid-frame.
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i]
        if (part.material !== finish || part.geometry !== originals[i] || part.children.length) return
        for (let p: THREE.Object3D | null = part; p !== root; p = p.parent) {
          if (!p?.visible) return
        }
        poses[i].multiplyMatrices(inverse, part.matrixWorld)
      }
      root.add(mesh)
      for (const part of parts) part.visible = false
    },
    restore() {
      if (!mesh.parent) return
      mesh.removeFromParent()
      for (const part of parts) part.visible = true
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}

function createGroupBatches() {
  const inverse = new THREE.Matrix4()
  const batches: NonNullable<ReturnType<typeof combine>>[] = []
  let root: THREE.Object3D | undefined

  function restore() {
    for (const batch of batches) batch.restore()
  }

  function dispose() {
    restore()
    for (const batch of batches) batch.dispose()
    batches.length = 0
    root = undefined
  }

  function apply(groupRoot: THREE.Object3D) {
    if (root !== groupRoot) {
      dispose()
      root = groupRoot
      const groups = new Map<THREE.Material, THREE.Mesh[]>()
      let kit = false
      groupRoot.traverseVisible(node => {
        if (!(node instanceof THREE.Mesh) || node.constructor !== THREE.Mesh || node.children.length) return
        const m = node.material
        if (Array.isArray(m) || m.transparent || !m.visible || node.castShadow || node.receiveShadow) return
        // Only the original kit uses these rigid, unit-scale pieces.
        // Deforming sleeves and replacement models keep their own draws.
        if (m.customProgramCacheKey().startsWith('bodycam-viewmodel-v2-')) kit = true
        else if (!(m instanceof THREE.MeshBasicMaterial) || m.map || m.vertexColors) return
        const position = node.geometry.attributes.position
        if (!(position instanceof THREE.BufferAttribute) || position.usage !== THREE.StaticDrawUsage) return
        const parts = groups.get(m) ?? []
        parts.push(node)
        groups.set(m, parts)
      })
      if (!kit) return
      for (const [finish, parts] of groups) {
        if (parts.length < 2 || parts.length > 32) continue
        const batch = combine(parts, finish)
        if (batch) batches.push(batch)
      }
    }
    groupRoot.updateWorldMatrix(true, true)
    inverse.copy(groupRoot.matrixWorld).invert()
    for (const batch of batches) batch.show(groupRoot, inverse)
  }
  return { apply, restore, dispose }
}

// The ejected magazine is carried in camera space independently of the
// hands. Its base and witness holes share finishes, even as it tumbles.
export function createRigidParts() {
  const held = createGroupBatches(), dropped = createGroupBatches()
  return {
    apply(rig: THREE.Object3D, grip: THREE.Object3D) {
      held.apply(grip)
      for (const child of rig.children) {
        if (child !== grip && child.visible && !child.matrixAutoUpdate && child instanceof THREE.Group) {
          dropped.apply(child)
          break
        }
      }
    },
    restore() { held.restore(); dropped.restore() },
    dispose() { held.dispose(); dropped.dispose() },
  }
}
