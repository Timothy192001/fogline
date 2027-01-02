import * as THREE from 'three'
import { haloFalloff, haloRadius, lampGain, shadeCoverage, shadeOf, shadeProfile, visibleHall } from '../lampHalos.ts'
import type { BodycamAPI } from '../registry.ts'

function scatterMap() {
  const size = 128
  const data = new Uint8Array(size * size * 4)
  data.fill(255)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot(2 * x + 1 - size, 2 * y + 1 - size) * haloRadius / size
      data[4 * (y * size + x) + 3] = Math.round(255 * haloFalloff(r))
    }
  }
  const texture = new THREE.DataTexture(data, size, size)
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = texture.needsUpdate = true
  return texture
}

type Points = THREE.BufferAttribute | THREE.InterleavedBufferAttribute

// The static rooms batch thousands of triangles per finish. Bound short
// runs of adjacent faces once, so each sight line skips most of a batch.
// Only the room needs this extra test. Ordinary depth testing still clips
// individual fragments against actors, the weapon, trim and the lamp itself.
function roomSight(hall: THREE.Object3D, shades: Set<THREE.Object3D | undefined>) {
  const boxes: THREE.Box3[] = []
  // Store a shallow bounding volume hierarchy in visit order. A miss
  // jumps over the whole subtree, with no per-ray stack or allocations.
  const runs: { bounds: THREE.Box3; skip: number; position: Points; index: THREE.BufferAttribute; start: number; end: number }[] = []
  const matrix = new THREE.Matrix4()
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  function partition(position: Points, index: THREE.BufferAttribute, start: number, end: number): THREE.Box3 {
    const bounds = new THREE.Box3()
    const run = { bounds, position, index, start, end, skip: 0 }
    runs.push(run)
    if (end - start <= 12 * 3) {
      for (let i = start; i < end; i++) {
        bounds.expandByPoint(a.fromBufferAttribute(position, index.getX(i)))
      }
    } else {
      const mid = start + 3 * Math.floor((end - start) / 6)
      bounds.copy(partition(position, index, start, mid)).union(partition(position, index, mid, end))
    }
    run.skip = runs.length
    return bounds
  }

  for (const mesh of hall.children) {
    if (!(mesh instanceof THREE.Mesh) || shades.has(mesh)) continue
    if (!mesh.visible || mesh.material.transparent || !mesh.material.depthWrite) continue
    if (mesh instanceof THREE.InstancedMesh) {
      // The trial's instanced joinery consists of axis-aligned unit cubes.
      const cube = new THREE.Box3(a.setScalar(-0.5), b.setScalar(0.5))
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix)
        boxes.push(cube.clone().applyMatrix4(matrix))
      }
      continue
    }
    // Both asylum builders bake vertices in building coordinates, but props
    // placed in the hall stand on their own origin. Read those where they are,
    // or the stone figure blocks the middle of the room instead of its wall.
    const { index, attributes }: THREE.BufferGeometry = mesh.geometry
    if (!index) continue
    if (mesh.matrixAutoUpdate) mesh.updateMatrix()
    const placed = !mesh.matrix.equals(matrix.identity())
    partition(placed ? attributes.position.clone().applyMatrix4(mesh.matrix) : attributes.position, index, 0, index.count)
  }

  const ray = new THREE.Ray(), hit = new THREE.Vector3()
  return (eye: THREE.Vector3, target: THREE.Vector3, inset: number) => {
    ray.origin.copy(eye)
    ray.direction.subVectors(target, eye)
    const far = ray.direction.length() - inset
    if (far <= 0) return true
    ray.direction.normalize()
    const farSq = far * far
    for (const box of boxes) {
      if (ray.intersectBox(box, hit) && eye.distanceToSquared(hit) < farSq) return false
    }
    for (let n = 0; n < runs.length;) {
      const { bounds, position, index, start, end, skip } = runs[n++]
      if (!ray.intersectsBox(bounds) || bounds.distanceToPoint(eye) > far) {
        n = skip
        continue
      }
      if (skip !== n) continue // interior node
      for (let i = start; i < end; i += 3) {
        a.fromBufferAttribute(position, index.getX(i))
        b.fromBufferAttribute(position, index.getX(i + 1))
        c.fromBufferAttribute(position, index.getX(i + 2))
        if (ray.intersectTriangle(a, b, c, false, hit) && eye.distanceToSquared(hit) < farSq) return false
      }
    }
    return true
  }
}

const additive = {
  blending: THREE.AdditiveBlending, transparent: true, depthTest: true, depthWrite: false, fog: false,
} as const

// Pleated shades bake their own radiance. Lift its green and blue towards its
// red, so the lit cloth clips to cream while the dark hems stay dark.
const overexposed = new THREE.Color().setRGB(0.55, 1.05, 2.4)

type Shade = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>

function fixture(hall: THREE.Object3D, light: THREE.PointLight, map: THREE.Texture) {
  const profile = shadeProfile(hall.name, light)
  if (!profile) return
  const { width, power, rise } = profile
  const shade = shadeOf(hall.children, light.position) as Shade | undefined
  if (!shade && hall.name !== 'Asylum') return
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ ...additive, map, color: 0xffbf78 }))
  sprite.name = 'Shade halo'
  sprite.scale.setScalar(2 * haloRadius * width)
  sprite.raycast = () => {}

  // Keep the bright centre exactly inside the cloth silhouette. Borrow the
  // geometry, never change the material that the corridor animates. The
  // batched ward already supplies an HDR core in its vertex colours.
  const core = shade && new THREE.Mesh(shade.geometry, new THREE.MeshBasicMaterial({
    ...additive, side: shade.material.side, depthFunc: THREE.EqualDepth,
    vertexColors: shade.material.vertexColors,
    color: shade.material.vertexColors ? overexposed : 0xfff0cc,
    forceSinglePass: true,
  }))
  if (core) {
    core.name = 'Shade core'
    core.raycast = () => {}
    hall.add(core)
  }
  hall.add(sprite)
  return { light, shade, core, sprite, width, power, rise }
}

export function registerBodycamModule({ scene, camera, register }: BodycamAPI) {
  const map = scatterMap()
  const eye = new THREE.Vector3(), across = new THREE.Vector3(), target = new THREE.Vector3()
  const frustum = new THREE.Frustum(), projection = new THREE.Matrix4()
  const sphere = new THREE.Sphere()
  const lamps: NonNullable<ReturnType<typeof fixture>>[] = []
  let hall: THREE.Object3D | undefined
  let clear: ReturnType<typeof roomSight> | undefined

  function release() {
    for (const { sprite, core } of lamps) {
      sprite.removeFromParent()
      sprite.material.dispose()
      core?.removeFromParent()
      core?.material.dispose()
    }
    lamps.length = 0
    hall = clear = undefined
  }

  register({
    order: 60,
    onBeforeRender() {
      // After the scaffold visibility switch and this frame's flicker.
      const next = visibleHall(scene.children)
      if (next !== hall) {
        release()
        if (!next) return
        hall = next
        for (const node of hall.children.slice()) {
          if (!(node instanceof THREE.PointLight)) continue
          const lamp = fixture(hall, node, map)
          if (lamp) lamps.push(lamp)
        }
        // The halos themselves are transparent, so they never block a sight line.
        clear = roomSight(hall, new Set(lamps.map(lamp => lamp.shade)))
      }
      const sight = clear
      if (!hall || !sight) return
      camera.getWorldPosition(eye)
      hall.worldToLocal(eye)
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(hall.matrixWorld)
      frustum.setFromProjectionMatrix(projection)
      for (const { light, shade, core, sprite, width, power, rise } of lamps) {
        const gain = light.visible && light.parent === hall && camera.layers.test(light.layers) &&
          (!shade || (shade.visible && shade.material.visible && shade.parent === hall)) ? lampGain(light.intensity, power) : 0
        sprite.visible = false
        if (core && shade) {
          core.visible = gain > 0
          core.position.copy(shade.position)
          core.material.opacity = gain * 0.95
        }
        if (!gain) continue
        sprite.position.copy(light.position)
        sprite.position.y += rise
        if (!frustum.intersectsSphere(sphere.set(sprite.position, width * haloRadius))) continue
        across.subVectors(sprite.position, eye)
        across.set(-across.z, 0, across.x).normalize()
        const coverage = shadeCoverage(width, (x, y) => {
          target.copy(sprite.position).addScaledVector(across, x)
          target.y += y
          // Stop at the near rim, before the ward's opaque shade and trim.
          return sight(eye, target, width * 0.56)
        })
        sprite.material.opacity = 0.32 * gain * coverage
        sprite.visible = coverage > 0
      }
    },
    dispose() {
      release()
      map.dispose()
    },
  })
}
