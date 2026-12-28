import * as THREE from 'three'
import { carveFigure } from '../stoneFigureModel.ts'
import { selectBay, type Bay, type Surface } from '../stoneFigurePlacement.ts'

// One tile shared by albedo and bump. Mineral veins break across the
// carved forms, with finer pits in the darkened patches of limestone.
function limestone() {
  const size = 256, field = new Float32Array(size * size)
  let seed = 147
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let n = 4; n <= size; n *= 2) {
    const grid = Float32Array.from({ length: n * n }, random)
    const weight = (4 / n) ** 0.23
    for (let i = 0; i < field.length; i++) {
      const x = i % size * n / size, y = Math.floor(i / size) * n / size
      const a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b
      const c = (a + 1) % n, d = (b + 1) % n
      const top = grid[b * n + a] * (1 - u) + grid[b * n + c] * u
      const low = grid[d * n + a] * (1 - u) + grid[d * n + c] * u
      field[i] += (top * (1 - v) + low * v - 0.5) * weight
    }
  }
  const pixels = new Uint8Array(size * size * 4)
  for (let i = 0; i < field.length; i++) {
    const vein = Math.max(0, 1 - 13 * Math.abs(field[i] + 0.33))
    const fleck = random() < 0.045 ? 0.12 : 1
    const value = (164 + field[i] * 131 - 86 * vein + 60 * (random() - 0.5)) * fleck
    pixels.fill(Math.max(12, Math.min(255, value)), 4 * i, 4 * i + 3)
    pixels[i * 4 + 3] = 255
  }
  const tile = new THREE.DataTexture(pixels, size, size)
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping
  tile.magFilter = THREE.LinearFilter
  tile.minFilter = THREE.LinearMipmapLinearFilter
  tile.generateMipmaps = true
  tile.needsUpdate = true
  return tile
}

function statue(bay: Bay) {
  const data = carveFigure(bay)
  const geometry = new THREE.BufferGeometry()
  for (const name of ['position', 'color', 'uv'] as const) {
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(data[name], name === 'uv' ? 2 : 3))
  }
  geometry.setIndex(data.index)
  geometry.computeVertexNormals()
  const tile = limestone()
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, color: 0x979797, roughness: 0.94, map: tile, bumpMap: tile, bumpScale: 0.006,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Weathered stone figure'
  mesh.castShadow = mesh.receiveShadow = true
  mesh.position.set(bay.x, 0, bay.z)
  mesh.rotation.y = -Math.PI / 2
  mesh.updateMatrix()
  mesh.matrixAutoUpdate = false
  return {
    mesh,
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
      tile.dispose()
    },
  }
}

function inspect(root: THREE.Object3D) {
  const surfaces: Surface[] = []
  // The two builders batch in building space. Include unbatched objects
  // (such as lamp shades) in that same space without modifying their buffers.
  root.updateWorldMatrix(true, true)
  const inverse = root.matrixWorld.clone().invert()
  const identity = new THREE.Matrix4()
  root.traverseVisible(child => {
    if (!(child instanceof THREE.Mesh)) return
    const geometry: THREE.BufferGeometry = child.geometry
    const position = geometry.getAttribute('position')
    if (!position) return
    const matrix = new THREE.Matrix4().multiplyMatrices(inverse, child.matrixWorld)
    const local = matrix.equals(identity) ? position : position.clone().applyMatrix4(matrix)
    surfaces.push({ position: local.array, index: geometry.index?.array })
  })
  return { root, name: root.name, surfaces }
}

interface Host {
  scene: THREE.Scene
  register(hooks: { onUpdate(): void; dispose(): void }): void
}

export function registerBodycamModule({ scene, register }: Host) {
  let figure: ReturnType<typeof statue> | undefined
  let dirty = true
  const hospital = (o: THREE.Object3D) => o.name === 'Asylum corridor' || o.name === 'Asylum'
  function changed({ child }: { child: THREE.Object3D }) {
    if (hospital(child)) dirty = true
  }
  // PR #15 is present on frame one. The corridor arrives after texture
  // loading and shader compilation, or never arrives if loading fails.
  scene.addEventListener('childadded', changed)
  scene.addEventListener('childremoved', changed)
  register({
    onUpdate() {
      if (!dirty) return
      dirty = false
      if (figure?.mesh.parent?.parent === scene) return
      figure?.dispose()
      figure = undefined
      const spot = selectBay(scene.children.filter(o => o.visible && hospital(o)).map(inspect))
      if (!spot) return
      figure = statue(spot.bay)
      spot.building.root.add(figure.mesh)
    },
    dispose() {
      scene.removeEventListener('childadded', changed)
      scene.removeEventListener('childremoved', changed)
      figure?.dispose()
      figure = undefined
    },
  })
}
