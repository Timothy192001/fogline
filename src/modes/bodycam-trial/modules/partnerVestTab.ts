import * as THREE from 'three'
import { followPartner, projectTab, rearTriangle, tabFrame, weaveTab } from '../partnerVestTab.ts'
import type { BodycamAPI } from '../registry.ts'

function embroideredTab() {
  const map = new THREE.DataTexture(weaveTab(), 256, 128)
  map.generateMipmaps = true
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.magFilter = THREE.LinearFilter
  map.needsUpdate = true
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return map
}

function bindPoint(mesh: THREE.SkinnedMesh, name: string) {
  const { bones, boneInverses } = mesh.skeleton
  const inverse = boneInverses[bones.findIndex(bone => bone.name === name)]
  if (!inverse) return
  // inverseBind * bindMatrix takes a garment vertex to bone space.
  return new THREE.Vector3().setFromMatrixPosition(inverse.clone().multiply(mesh.bindMatrix).invert())
}

function cutTab(mesh: THREE.SkinnedMesh) {
  const left = bindPoint(mesh, 'upperarm_l'), right = bindPoint(mesh, 'upperarm_r')
  const spine = bindPoint(mesh, 'spine_03')
  if (!left || !right || !spine) return
  const frame = tabFrame(left, right, spine)
  const { attributes, index } = mesh.geometry
  const { position, normal, skinIndex, skinWeight } = attributes
  if (!frame || !index || !position || !normal || !skinIndex || !skinWeight) return

  // Copy just the intersecting triangles, with the exact same weights as
  // the garment. No shared buffers to dispose, no per-frame CPU skinning.
  const point = new THREE.Vector3()
  const samples = Array.from({ length: position.count }, (_, i) =>
    projectTab(frame, point.fromBufferAttribute(position, i)))
  const vertices: number[] = []
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2)
    if (rearTriangle(samples[a], samples[b], samples[c])) vertices.push(a, b, c)
  }
  if (!vertices.length) return
  const geometry = new THREE.BufferGeometry()
  for (const name of ['position', 'normal', 'skinIndex', 'skinWeight']) {
    const source = attributes[name]
    const attribute = new THREE.Float32BufferAttribute(new Float32Array(vertices.length * source.itemSize), source.itemSize)
    vertices.forEach((vertex, i) => {
      for (let k = 0; k < source.itemSize; k++) attribute.setComponent(i, k, source.getComponent(vertex, k))
    })
    geometry.setAttribute(name, attribute)
  }
  const uv = vertices.flatMap(i => [samples[i].u, samples[i].v])
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  return geometry
}

function attach(root: THREE.Object3D) {
  // Cut from the original garment even on low. Its simplified copy
  // collapses the middle of the back into a single sharp crease. Both
  // use the same skeleton and bind matrix, so keep only this tiny piece
  // at full detail and parent it to the visible garment.
  let cloth: THREE.SkinnedMesh | undefined
  root.traverseVisible(node => {
    if (node instanceof THREE.SkinnedMesh && node.skeleton && !Array.isArray(node.material) &&
        node.material.name === 'mh_outfit' && !node.name.startsWith('body_2')) cloth = node
  })
  if (!cloth) return
  const original = root.getObjectByName('body')
  const pattern = original instanceof THREE.SkinnedMesh && original.skeleton === cloth.skeleton
    ? original : cloth
  const geometry = cutTab(pattern)
  if (!geometry) return
  const map = embroideredTab()
  const material = new THREE.MeshStandardMaterial({
    map, roughness: 0.96, alphaTest: 0.5, side: THREE.FrontSide,
    polygonOffset: true, polygonOffsetUnits: -2,
  })
  const tab = new THREE.SkinnedMesh(geometry, material)
  tab.name = 'Partner vest tab'
  tab.bind(cloth.skeleton, cloth.bindMatrix)
  tab.boundingSphere = cloth.boundingSphere?.clone() ?? null
  tab.receiveShadow = true
  cloth.add(tab)
  return () => {
    tab.removeFromParent()
    geometry.dispose()
    material.dispose()
    map.dispose()
  }
}

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  const follow = followPartner(attach)
  register({
    order: 16,
    onUpdate() {
      follow(scene.children.find(child => child.name === 'Flashlight partner'))
    },
    dispose() { follow(undefined) },
  })
}
