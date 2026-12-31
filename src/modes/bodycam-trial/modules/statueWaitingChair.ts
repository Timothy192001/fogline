import * as THREE from 'three'
import { decayNoise, generator } from '../asylum.ts'
import { meterBeam } from '../asylumMaterials.ts'
import type { BodycamAPI } from '../registry.ts'
import { buildWaitingChair, chairFits, followFigure } from '../statueWaitingChair.ts'
import type { Surface } from '../stoneFigurePlacement.ts'

// Varnish broken along the grain, with a broad patch rubbed through on
// the seat. Bake the scratches once, so they mip away in the long shot.
function walnut() {
  const size = 256, pixels = decayNoise(size), random = generator(239)
  const lines = Float32Array.from({ length: size }, random)
  for (let i = 0; i < pixels.length; i += 4) {
    const x = (i / 4) % size, y = Math.floor(i / 4 / size)
    const cloud = pixels[i] / 255, pits = pixels[i + 1] / 255
    const seat = y < size / 2
    const u = (seat ? y * 2 : x) + 8 * cloud + 2 * Math.sin((seat ? x : y) * 0.051)
    const ring = lines[Math.floor(u) % size]
    const grain = 0.36 + 0.42 * ring + 0.51 * cloud + 0.29 * (random() - 0.5)
    const rubbed = seat ? 1 - ((x - 132) / 99) ** 2 - ((y - 72) / 54) ** 2 : 0
    const raw = Math.min(1, Math.max(0, 2.8 * (pits + 0.39 * rubbed - 0.76)))
    pixels[i] = (16 + 23 * raw) * grain
    pixels[i + 1] = (8 + 17 * raw) * grain
    pixels[i + 2] = (4 + 11 * raw) * grain
  }
  for (let i = 0; i < 84; i++) {
    const x = 24 + random() * 177, y = 34 + random() * 76
    const slope = (random() - 0.6) * 0.7, length = 4 + 44 * random() ** 3
    for (let j = 0; j < length; j++) {
      if (random() < 0.21) continue
      const p = 4 * (Math.floor(x + j) + size * Math.floor(y + j * slope))
      const light = Math.sin(Math.PI * j / length) * random()
      pixels[p] += 56 * light
      pixels[p + 1] += 41 * light
      pixels[p + 2] += 26 * light
    }
  }
  const map = new THREE.DataTexture(pixels, size, size)
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = map.needsUpdate = true
  return map
}

function surfaces(hall: THREE.Object3D) {
  const result: Surface[] = []
  hall.updateWorldMatrix(true, true)
  const inverse = hall.matrixWorld.clone().invert(), identity = new THREE.Matrix4()
  hall.traverseVisible(child => {
    if (!(child instanceof THREE.Mesh)) return
    const geometry: THREE.BufferGeometry = child.geometry
    const position = geometry.getAttribute('position')
    if (!position) return
    const matrix = new THREE.Matrix4().multiplyMatrices(inverse, child.matrixWorld)
    const local = matrix.equals(identity) ? position : position.clone().applyMatrix4(matrix)
    result.push({ position: local.array, index: geometry.index?.array })
  })
  return result
}

function mount(hall: THREE.Object3D, figure: THREE.Object3D) {
  const { x, y, z } = figure.position
  if (!(figure instanceof THREE.Mesh) || Math.abs(x - 1.945) > 0.01 || y !== 0 || Math.abs(z + 4.55) > 0.01) return
  const chair = buildWaitingChair(z)
  if (!chairFits(chair, z, surfaces(hall))) return

  const geometry = new THREE.BufferGeometry()
  for (const attr of ['position', 'normal', 'color', 'uv'] as const) {
    geometry.setAttribute(attr, new THREE.Float32BufferAttribute(chair[attr], attr === 'uv' ? 2 : 3))
  }
  geometry.setIndex(chair.index)
  const map = walnut()
  const material = new THREE.MeshStandardMaterial({
    map, vertexColors: true, roughness: 0.62, bumpMap: map, bumpScale: 0.004,
  })
  material.onBeforeCompile = shader => { shader.fragmentShader = meterBeam(shader.fragmentShader) }
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Statue waiting chair'
  mesh.castShadow = mesh.receiveShadow = true
  mesh.matrixAutoUpdate = false
  hall.add(mesh)
  return () => {
    mesh.removeFromParent()
    geometry.dispose()
    material.dispose()
    map.dispose()
  }
}

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  const sync = followFigure<THREE.Object3D>(mount)
  register({
    order: 1, // after the figure chooses its hall
    onUpdate() { sync(scene.children) },
    dispose() { sync([]) },
  })
}
