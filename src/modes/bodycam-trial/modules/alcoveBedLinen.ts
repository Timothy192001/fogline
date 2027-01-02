import * as THREE from 'three'
import { alcoveDeck, buildAlcoveLinen } from '../alcoveBedLinen.ts'
import { decayNoise } from '../asylum.ts'
import { meterBeam } from '../asylumMaterials.ts'
import type { BodycamAPI } from '../registry.ts'
import { wardAttachment } from '../wardGenerator.ts'

// Clouded cotton with a fine cross weave. Let the mip chain filter the
// threads out across the corridor so they don't crawl during the sidestep.
function cotton() {
  const size = 128, pixels = decayNoise(size)
  for (let i = 0; i < pixels.length; i += 4) {
    const u = i / 4 % size, v = Math.floor(i / 4 / size)
    const thread = ((u + v) % 2 ? 16 : -16) + (u % 4 < 2 ? 7 : -7)
    const value = 66 + 0.44 * pixels[i] + 0.32 * pixels[i + 1] + thread
    const damp = Math.max(0, pixels[i + 2] - 150) * 0.46
    pixels[i] = value
    pixels[i + 1] = value - damp * 0.52
    pixels[i + 2] = value - damp
  }
  const map = new THREE.DataTexture(pixels, size, size)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.repeat.setScalar(1.6)
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = map.needsUpdate = true
  return map
}

function mount(hall: THREE.Object3D) {
  const iron = hall.children.find(child => child.name === 'Asylum iron')
  const geometrySource: THREE.BufferGeometry | undefined = iron instanceof THREE.Mesh ? iron.geometry : undefined
  const position = geometrySource?.getAttribute('position')
  const deck = position && alcoveDeck(position.array)
  if (!deck) return () => {}

  const data = buildAlcoveLinen(deck)
  const geometry = new THREE.BufferGeometry()
  for (const key of ['position', 'color', 'uv'] as const) {
    geometry.setAttribute(key, new THREE.Float32BufferAttribute(data[key], key === 'uv' ? 2 : 3))
  }
  geometry.setIndex(data.index)
  geometry.computeVertexNormals()
  const map = cotton()
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, side: THREE.DoubleSide, roughness: 0.97, map, bumpMap: map, bumpScale: 0.002,
  })
  material.onBeforeCompile = shader => { shader.fragmentShader = meterBeam(shader.fragmentShader) }
  const linen = new THREE.Mesh(geometry, material)
  linen.name = 'Alcove bed linen'
  linen.position.set(deck.x, 0, deck.z)
  linen.rotation.y = deck.yaw
  linen.castShadow = linen.receiveShadow = true
  linen.updateMatrix()
  linen.matrixAutoUpdate = false
  hall.add(linen)
  return () => {
    linen.removeFromParent()
    geometry.dispose()
    material.dispose()
    map.dispose()
  }
}

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  const attach = wardAttachment(mount)
  const sync = () => attach(scene.children)
  register({
    onInit() {
      scene.addEventListener('childadded', sync)
      scene.addEventListener('childremoved', sync)
      sync()
    },
    dispose() {
      scene.removeEventListener('childadded', sync)
      scene.removeEventListener('childremoved', sync)
      attach([])
    },
  })
}
