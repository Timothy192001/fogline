import * as THREE from 'three'
import type { BodycamAPI, BodycamState } from '../registry.ts'
import { acceptsStain, clipSpan, fatalDepth, snapshotTargets, STAIN_REACH } from '../wallStains.ts'

const LIMIT = 8

// One mipmapped mask for the whole pool. Cluster the heavier drops around a
// broken diagonal core, with a sparse fringe and a couple of short runs.
function stainMaterial() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const g = canvas.getContext('2d')!
  let seed = 718
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  function drop(x: number, y: number, rx: number, ry: number, tilt: number, opacity: number) {
    g.globalAlpha = opacity
    g.beginPath()
    g.ellipse(x, y, rx, ry, tilt, 0, 2 * Math.PI)
    g.fill()
  }
  g.fillStyle = '#fff'
  for (let i = 0; i < 115; i++) {
    const a = random() * 2 * Math.PI, d = 9 + 95 * random()
    const r = 0.65 + 6 * random() ** 3 * (1 - d / 145)
    drop(128 + Math.cos(a) * d * 0.87, 123 + Math.sin(a) * d, r * (1 + random()), r, a, 0.48 + random() * 0.5)
  }
  for (const [x, y, size] of [[128, 130, 26], [148, 105, 18], [107, 117, 11], [119, 162, 9], [155, 142, 8]]) {
    for (let i = 0; i < 45; i++) {
      const a = random() * 2 * Math.PI, d = random() * size * 1.45
      const r = 1 + size * (0.12 + random() * 0.46) * (1 - d / (size * 1.7))
      drop(x + Math.cos(a) * d, y + Math.sin(a) * d, r, r * 1.4, a, 0.45 + random() * 0.53)
    }
  }
  for (const [x, y, length] of [[119, 158, 49], [137, 136, 34], [155, 143, 18]]) {
    drop(x, y + length / 2, 1.25, length / 2, 0, 0.73)
    drop(x, y + length, 1.9, 3.5, 0, 0.88)
  }
  // Fine pinholes let the grain of the panel show through the heavy centre.
  g.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 360; i++) {
    drop(80 + random() * 96, 78 + random() * 100, 0.4 + random(), 0.5 + random() * 2, 0, random() * 0.8)
  }
  return new THREE.MeshLambertMaterial({
    color: 0x210202, map: new THREE.CanvasTexture(canvas), opacity: 0.93, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  })
}

type Hit = THREE.Intersection<THREE.Mesh>

function surface({ object, instanceId }: Hit) {
  if (object.name === 'Asylum wood') return 'wood'
  if (object.name === 'Asylum wall') return 'plaster'
  // The temporary corridor batches every material into one tinted box mesh.
  if (object instanceof THREE.InstancedMesh && instanceId !== undefined && object.instanceColor
    && object.parent?.name === 'Trial corridor') {
    const tint = new THREE.Color()
    object.getColorAt(instanceId, tint)
    switch (tint.getHex()) {
      case 0xa69d83: return 'plaster'
      case 0x503d30: case 0x302620: case 0x765c44: return 'wood'
    }
  }
  return 'other'
}

function firstSolid(scene: THREE.Scene, state: BodycamState, ray: THREE.Raycaster) {
  const solids: THREE.Mesh[] = []
  function visit(o: THREE.Object3D) {
    if (!o.visible || o === state.camera || state.zombies.some(z => z.root === o)) return
    if (o instanceof THREE.Mesh) {
      const m = o.material
      // Exclude the light volume and previous decals. Keep glass, iron,
      // lamps and other opaque props in the cast even though they can't stain.
      if (Array.isArray(m) || (m.visible && m.depthWrite)) {
        o.updateWorldMatrix(true, false)
        solids.push(o)
      }
    }
    for (const child of o.children) visit(child)
  }
  visit(scene)
  return ray.intersectObjects<THREE.Mesh>(solids, false)[0]
}

// Both Builder.box and the fallback BoxGeometry emit consecutive triangle
// pairs per rectangle. Recover just this face, never the batch's bounding box.
// Validate the shared diagonal and right angle to fail closed on other topology.
function struckPanel(hit: Hit, world: THREE.Matrix4) {
  const { geometry } = hit.object
  const { index, attributes: { position } } = geometry
  if (!index || hit.faceIndex == null) return
  const base = 6 * Math.floor(hit.faceIndex / 2)
  if (base + 5 >= index.count) return
  const vertex = (i: number) => new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(world)
  const [a, b, c, ...other] = Array.from({ length: 6 }, (_, i) => index.getX(base + i))
  const d = other.find(i => i !== b && i !== c)
  if (d === undefined || !other.includes(b) || !other.includes(c)) return
  const corner = vertex(a), x = vertex(b).sub(corner), y = vertex(c).sub(corner)
  if (vertex(d).sub(corner).sub(x).sub(y).lengthSq() > 1e-10) return
  const width = x.length(), height = y.length()
  if (!width || !height || Math.abs(x.normalize().dot(y.normalize())) > 0.001) return
  const offset = hit.point.clone().sub(corner)
  return { x, y, width, height, u: offset.dot(x), v: offset.dot(y) }
}

type Mark = THREE.Mesh<THREE.PlaneGeometry, THREE.MeshLambertMaterial>

function imprint(mark: Mark, hit: Hit, normal: THREE.Vector3, panel: NonNullable<ReturnType<typeof struckPanel>>,
  radius: number, mirror: number) {
  const { x, y, width, height, u, v } = panel
  const [left, right] = clipSpan(u, width, radius)
  const [bottom, top] = clipSpan(v, height, radius)
  const { position, uv } = mark.geometry.attributes
  // Keep gravity vertical in the texture even on rolled planks and rotated leaves.
  const up = new THREE.Vector3(0, 1, 0)
  const across = up.clone().cross(normal).normalize()
  up.crossVectors(normal, across)
  const delta = new THREE.Vector3()
  for (let i = 0; i < 4; i++) {
    const dx = i % 2 ? right : left, dy = i < 2 ? top : bottom
    position.setXY(i, dx, dy)
    delta.copy(x).multiplyScalar(dx).addScaledVector(y, dy)
    uv.setXY(i, 0.5 + mirror * delta.dot(across) / (2 * radius), 0.5 + delta.dot(up) / (2 * radius))
  }
  position.needsUpdate = uv.needsUpdate = true
  mark.geometry.computeBoundingSphere()
  // Parent to the receiver so the mark disappears with a corridor replacement.
  mark.matrix.makeBasis(x, y, normal).setPosition(hit.point)
  mark.matrix.premultiply(hit.object.matrixWorld.clone().invert())
  mark.matrixWorldNeedsUpdate = true
  hit.object.add(mark)
}

export function registerBodycamModule(api: BodycamAPI) {
  const { scene, camera, settings } = api
  const ray = new THREE.Raycaster()
  const feet = new THREE.Vector3()
  const marks: Mark[] = []
  let material: THREE.MeshLambertMaterial | undefined
  let pending: Map<THREE.Object3D, number> | undefined
  let next = 0

  // The zombie hooks resolve the hit and start the fall between these two calls.
  api.register({
    order: 9,
    onShot({ zombies }) {
      if (settings.gore !== 'full') return
      camera.getWorldPosition(ray.ray.origin)
      camera.getWorldDirection(ray.ray.direction)
      pending = snapshotTargets(zombies, ray.ray.origin, ray.ray.direction, root => root.getWorldPosition(feet))
    },
    dispose() { pending = undefined },
  })

  api.register({
    order: 21,
    onShot(state) {
      const live = pending
      pending = undefined
      if (!live?.size) return
      const depth = fatalDepth(live, state.zombies)
      if (depth === undefined) return

      ray.far = depth + STAIN_REACH
      const hit = firstSolid(scene, state, ray)
      if (!hit?.face) return
      const world = hit.object.matrixWorld.clone()
      if (hit.object instanceof THREE.InstancedMesh && hit.instanceId !== undefined) {
        const instance = new THREE.Matrix4()
        hit.object.getMatrixAt(hit.instanceId, instance)
        world.multiply(instance)
      }
      const normal = hit.face.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(world))
      if (!acceptsStain(depth, { distance: hit.distance, normalY: normal.y, material: surface(hit) })) return
      const panel = struckPanel(hit, world)
      if (!panel) return

      if (marks.length < LIMIT) {
        material ??= stainMaterial()
        const mark = new THREE.Mesh(new THREE.PlaneGeometry(), material)
        mark.name = 'Wall stain'
        mark.matrixAutoUpdate = false
        mark.receiveShadow = true
        marks.push(mark)
      }
      const radius = 0.205 + 0.045 * (hit.distance - depth)
      imprint(marks[next], hit, normal, panel, radius, next % 2 ? -1 : 1)
      next = (next + 1) % LIMIT
    },
    onBeforeRender() {
      if (material) material.visible = settings.gore === 'full'
    },
    dispose() {
      for (const mark of marks) {
        mark.removeFromParent()
        mark.geometry.dispose()
      }
      marks.length = 0
      material?.map?.dispose()
      material?.dispose()
      material = undefined
    },
  })
}
