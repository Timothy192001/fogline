import * as THREE from 'three'
import { decayNoise, generator } from '../asylum.ts'
import type { BodycamAPI } from '../registry.ts'
import { buildWardCoat, coatLifecycle } from '../wardCoat.ts'

// Mottled wool. The larger stains survive mip filtering at the doorway.
function wool() {
  const size = 128, pixels = decayNoise(size), random = generator(92)
  for (let i = 0; i < pixels.length; i += 4) {
    const dirt = pixels[i + 1] > 166 ? 0.57 : 1
    const nap = random() * 65 + 16 * Math.sin((i / 4 + Math.floor(i / (4 * size))) * Math.PI / 2)
    pixels.fill(Math.min(255, (38 + pixels[i] * 0.82 + nap) * dirt), i, i + 3)
  }
  const tile = new THREE.DataTexture(pixels, size, size)
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping
  tile.magFilter = THREE.LinearFilter
  tile.minFilter = THREE.LinearMipmapLinearFilter
  tile.generateMipmaps = tile.needsUpdate = true
  return tile
}

function mount(hall: THREE.Object3D) {
  const { cloth, hook } = buildWardCoat()
  const map = wool()
  const fabric = new THREE.MeshStandardMaterial({
    color: 0xb1ada2, map, bumpMap: map, bumpScale: 0.002, roughness: 0.96,
    vertexColors: true, side: THREE.DoubleSide,
  })
  const iron = new THREE.MeshStandardMaterial({
    color: 0x665244, vertexColors: true, roughness: 0.48, metalness: 0.56,
  })
  const root = new THREE.Group()
  root.name = 'Empty ward coat'
  for (const [data, material] of [[cloth, fabric], [hook, iron]] as const) {
    const g = new THREE.BufferGeometry()
    for (const attr of ['position', 'color', 'uv'] as const) {
      g.setAttribute(attr, new THREE.Float32BufferAttribute(data[attr], attr === 'uv' ? 2 : 3))
    }
    g.setIndex(data.index)
    if ('normal' in data) g.setAttribute('normal', new THREE.Float32BufferAttribute(data.normal, 3))
    else g.computeVertexNormals()
    const mesh = new THREE.Mesh(g, material)
    mesh.castShadow = mesh.receiveShadow = true
    root.add(mesh)
  }
  hall.add(root)
  return () => {
    root.removeFromParent()
    for (const mesh of root.children) if (mesh instanceof THREE.Mesh) mesh.geometry.dispose()
    fabric.dispose()
    iron.dispose()
    map.dispose()
  }
}

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  register(coatLifecycle(scene, mount))
}
