import * as THREE from 'three'
import type { Capsule, Part, Vec } from '../../zombieBrain.ts'
import { damageAt, offset, type GunSpec } from './handling.ts'
import { baseDamage, resolveVolley, type Projectile } from './volley.ts'

interface Target {
  entry: { alive: boolean }
  mind: { health: number }
  capsules(): Capsule[]
  hit(part: Part, at: THREE.Vector3, way: THREE.Vector3): void
}

// Present only between shot orders 4 and 11. No second trigger, shot event
// or listener on the AI side. With no switcher the original ray runs unchanged.
export const volleys = new WeakMap<THREE.Scene, (actors: Target[]) => void>()

/** The primary ray uses the hall's regular dust, chips and scar. The outer
 * pellets leave smaller, energy-dependent pits in one instanced draw. */
export function createImpacts(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  const raycaster = new THREE.Raycaster()
  raycaster.far = 30
  const origin = new THREE.Vector3(), way = new THREE.Vector3(), normal = new THREE.Vector3()
  const matrix = new THREE.Matrix4(), normalMatrix = new THREE.Matrix3()
  const orientation = new THREE.Quaternion(), shift = new THREE.Quaternion()
  const forward = new THREE.Vector3(0, 0, -1)
  const pit = new THREE.Object3D()
  const geometry = new THREE.CircleGeometry(1, 8)
  const material = new THREE.MeshBasicMaterial({ color: 0x090705, transparent: true, opacity: 0.86,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -1 })
  const marks = new THREE.InstancedMesh(geometry, material, 64)
  marks.count = 0
  marks.frustumCulled = false
  marks.name = 'Pellet pits'
  marks.userData.bodycamNoCollide = true
  let cursor = 0, cast = false
  let scars: THREE.InstancedMesh | undefined, version = 0
  const previous = new Float32Array(64 * 16)
  const scale = new THREE.Vector3()
  scene.add(marks)
  const surfaces: THREE.Mesh[] = []
  const impacts: (THREE.Intersection | undefined)[] = []
  const rays: Projectile[] = []
  const intersections: THREE.Intersection[] = []
  const people = new Set<THREE.Object3D>()
  function collect(o: THREE.Object3D) {
    if (!o.visible || o === camera || people.has(o) || o.userData.bodycamNoCollide || o instanceof THREE.SkinnedMesh) return
    if (o instanceof THREE.Mesh) {
      const m = Array.isArray(o.material) ? o.material[0] : o.material
      if (m?.depthWrite && !m.transparent) surfaces.push(o)
    }
    o.children.forEach(collect)
  }

  function mark(index: number, spec: GunSpec) {
    const hit = impacts[index]
    if (!hit?.face) return
    if (!index && scars) {
      // The order-5 pass owns the primary decal, including its edge fit.
      // Scale just the freshly written slot, even after the ring wraps.
      const instances = scars.instanceMatrix
      if (instances.version === version) return
      const count = Math.min(scars.count, previous.length / 16)
      for (let i = 0; i < count; ++i) {
        const first = i * 16
        if (instances.array[first] === previous[first] && instances.array[first + 5] === previous[first + 5]) continue
        const factor = Math.min(1.32, Math.sqrt(damageAt(spec, hit.distance)))
        scars.getMatrixAt(i, matrix)
        scars.setMatrixAt(i, matrix.scale(scale.set(factor, factor, 1)))
        instances.needsUpdate = true
        break
      }
      return
    }
    matrix.copy(hit.object.matrixWorld)
    if (hit.object instanceof THREE.InstancedMesh && hit.instanceId !== undefined) {
      hit.object.getMatrixAt(hit.instanceId, pit.matrix)
      matrix.multiply(pit.matrix)
    }
    normal.copy(hit.face.normal).applyNormalMatrix(normalMatrix.getNormalMatrix(matrix))
    pit.position.copy(hit.point).addScaledVector(normal, 0.001)
    pit.quaternion.setFromUnitVectors(way.set(0, 0, 1), normal)
    pit.scale.setScalar(0.012 * Math.sqrt(damageAt(spec, hit.distance)))
    pit.updateMatrix()
    marks.setMatrixAt(cursor, pit.matrix)
    cursor = (cursor + 1) % marks.instanceMatrix.count
    marks.count = Math.min(marks.instanceMatrix.count, marks.count + 1)
    marks.instanceMatrix.needsUpdate = true
  }

  function begin(spec: GunSpec, zombies: { root: THREE.Object3D }[]) {
    camera.getWorldPosition(origin)
    orientation.copy(camera.quaternion)
    const pool = scene.getObjectByName('Bullet scars')
    scars = pool instanceof THREE.InstancedMesh ? pool : undefined
    if (scars) {
      version = scars.instanceMatrix.version
      previous.set(scars.instanceMatrix.array.subarray(0, previous.length))
    }
    const phase = Math.random() * Math.PI * 2
    people.clear()
    for (const z of zombies) people.add(z.root)
    surfaces.length = rays.length = impacts.length = 0
    collect(scene)
    for (let i = 0; i < spec.pellets; i++) {
      const { x, y } = offset(spec, i, phase)
      way.set(x, y, -1).normalize()
      if (!i) shift.setFromUnitVectors(forward, way)
      way.transformDirection(camera.matrixWorld)
      raycaster.set(origin, way)
      intersections.length = 0
      raycaster.intersectObjects(surfaces, false, intersections)
      const hit = intersections.find(h => h.face)
      impacts.push(hit)
      rays.push({ direction: way.toArray(), wall: hit?.distance ?? Infinity })
    }
    // The existing impact and wound hooks read the lens synchronously.
    // Aim them along the same primary ray, then restore before any draw.
    cast = true
    camera.quaternion.multiply(shift)
    volleys.set(scene, actors => {
      const live = actors.filter(a => a.entry.alive)
      const { hits, misses } = resolveVolley(spec, origin.toArray() as Vec, rays, live.map(a => a.capsules()))
      for (const [i, h] of hits) {
        const actor = live[i]
        // Actor.hit calls strike which subtracts the ordinary part damage.
        // Apply only the difference so all its AI and ragdoll hooks run once.
        actor.mind.health += baseDamage(h.part) - h.damage
        way.fromArray(h.ray.direction)
        actor.hit(h.part, normal.copy(origin).addScaledVector(way, h.distance), way)
      }
      for (const i of misses) mark(i, spec)
      volleys.delete(scene)
    })
  }

  function finish() {
    if (!cast) return
    cast = false
    camera.quaternion.copy(orientation)
    camera.updateWorldMatrix(true, false)
    // The actor module can be disabled independently.
    volleys.get(scene)?.([])
    volleys.delete(scene)
    scars = undefined
    surfaces.length = impacts.length = intersections.length = rays.length = 0
    people.clear()
  }
  return {
    begin, finish,
    dispose() {
      finish()
      marks.removeFromParent()
      marks.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}
