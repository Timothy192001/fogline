import * as THREE from 'three'
import { DoorEar, HINGE, Leaf, OPEN_DOORS, cutLeaf, leafRun, local, onLeaf, yaw, type Door } from '../doorSwing.ts'
import { seeded } from '../foley.ts'
import type { BodycamAPI } from '../registry.ts'

const UP = new THREE.Vector3(0, 1, 0)
const ATTRIBUTES = ['position', 'normal', 'uv', 'color'] as const
const from = new THREE.Vector3(), way = new THREE.Vector3(), at = new THREE.Vector3()
const matrix = new THREE.Matrix4(), delta = new THREE.Matrix4(), shift = new THREE.Matrix4()

interface Hung { leaf: Leaf; ear: DoorEar; parts: THREE.Mesh[]; drawn: number }

/** Take one leaf out of the hall's merged surfaces and give it meshes of its
 * own, standing exactly where it was. They keep the surface's name, material
 * and parent, so bullets, sound, sight lines and disposal treat them alike. */
function hang(hall: THREE.Object3D, door: Door): Hung | null {
  const parts: THREE.Mesh[] = []
  for (const mesh of [...hall.children] as THREE.Mesh[]) {
    if (!/^Asylum (wood|iron|glass)$/.test(mesh.name) || !mesh.isMesh || mesh.userData.bodycamSwings) continue
    const { geometry } = mesh, { index, attributes } = geometry
    if (!index || ATTRIBUTES.some(name => !attributes[name])) continue
    const run = leafRun(attributes.position.array, door)
    const cut = run && cutLeaf(index.array, run)
    if (!run || !cut?.leaf.length) continue

    const own = new THREE.BufferGeometry()
    for (const name of ATTRIBUTES) {
      const { array, itemSize } = attributes[name] as THREE.BufferAttribute
      own.setAttribute(name, new THREE.BufferAttribute(array.slice(run.from * itemSize, run.to * itemSize), itemSize))
    }
    own.setIndex(cut.leaf)
    own.applyMatrix4(pose(door, door.rest).invert())
    geometry.setIndex(cut.hall)
    const part = new THREE.Mesh(own, mesh.material)
    part.name = mesh.name
    part.userData.bodycamSwings = true // stains laid over the hall's fixed triangles leave it out
    // The timber runs behind the panes, and a handle's shadow is a pixel wide.
    part.castShadow = mesh.castShadow && mesh.name === 'Asylum wood'
    part.receiveShadow = mesh.receiveShadow
    part.matrixAutoUpdate = false
    parts.push(part)
  }
  if (!parts.length) return null
  hall.add(...parts)
  const leaf = new Leaf(door), hung = { leaf, ear: new DoorEar(leaf), parts, drawn: door.rest }
  stand(hung)
  return hung
}

function pose(door: Door, angle: number) {
  return matrix.makeRotationAxis(UP, yaw(door, angle)).setPosition(door.x, door.y, door.z)
}

function stand({ leaf, parts }: Hung) {
  pose(leaf.door, leaf.angle)
  for (const part of parts) {
    part.matrix.copy(matrix)
    part.matrixWorldNeedsUpdate = true
  }
}

/** Bullet holes are placed in the world. Turn the ones on this leaf with it. */
function carryScars(scars: THREE.InstancedMesh | undefined, { leaf: { door, angle }, drawn }: Hung) {
  if (!scars?.count) return
  delta.copy(pose(door, angle)).multiply(shift.copy(pose(door, drawn)).invert())
  let moved = false
  for (let i = 0; i < scars.count; i++) {
    scars.getMatrixAt(i, matrix)
    const { 12: x, 13: y, 14: z } = matrix.elements
    if (!onLeaf(door, local(door, drawn, x, y, z), 0.045)) continue
    scars.setMatrixAt(i, matrix.premultiply(delta))
    moved = true
  }
  if (moved) scars.instanceMatrix.needsUpdate = true
}

export function registerBodycamModule({ scene, camera, state, reducedMotion, register }: BodycamAPI): void {
  const random = seeded(1874)
  const ray = new THREE.Raycaster()
  let hall: THREE.Object3D | undefined
  let doors: Hung[] = []
  let wait: number = HINGE.first, next = 0

  /** Somebody standing in the way takes the round instead. */
  function blocked(distance: number) {
    const flat = Math.hypot(way.x, way.z) || 1
    return state.zombies.some(({ root: { position }, alive }) => {
      const dx = position.x - from.x, dz = position.z - from.z, along = (dx * way.x + dz * way.z) / flat
      return alive && along > 0 && along < distance * flat && Math.abs(dx * way.z - dz * way.x) / flat < 0.25
    })
  }

  register({
    order: -150, // straight after the asylum, before anything reads its triangles
    onUpdate(dt) {
      const now = scene.children.find(o => o.name === 'Asylum corridor')
      if (now !== hall) {
        hall = now
        doors = now ? OPEN_DOORS.flatMap(door => hang(now, door) ?? []) : []
        wait = HINGE.first
        next = 0
      }
      if (!doors.length || reducedMotion) return

      wait -= dt
      if (wait <= 0) {
        doors[next % doors.length].leaf.draught(0.8 + 0.4 * random())
        next += 1 + Math.floor(random() * (doors.length - 1)) // never the same one twice running
        wait = THREE.MathUtils.lerp(...HINGE.quiet, random())
      }
      for (const hung of doors) {
        const { leaf, ear } = hung
        leaf.advance(dt)
        const noise = ear.hear(dt)
        if (noise) window.dispatchEvent(new CustomEvent('bodycam:door', { detail: noise }))
        if (leaf.angle === hung.drawn) continue
        carryScars(scene.getObjectByName('Bullet scars') as THREE.InstancedMesh | undefined, hung)
        stand(hung)
        hung.drawn = leaf.angle
      }
    },
    onShot() {
      if (!hall || !doors.length || reducedMotion) return
      camera.updateWorldMatrix(true, false)
      camera.getWorldPosition(from)
      camera.getWorldDirection(way)
      for (const { leaf } of doors) leaf.blast(from.x, from.z)
      ray.set(from, way)
      const hit = ray.intersectObjects(hall.children, false)[0]
      const struck = hit && doors.find(d => d.parts.includes(hit.object as THREE.Mesh))
      if (!struck || blocked(hit.distance)) return
      at.copy(hit.point)
      struck.leaf.shot(at.x, at.z, way.toArray())
    },
    // The leaves belong to the hall by now. It draws and disposes of them.
    dispose() {
      hall = undefined
      doors = []
    },
  })
}
