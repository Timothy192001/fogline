import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Exchange } from './motion.ts'

type Node = THREE.Object3D
const groups = (o: Node) => o.children.filter(c => c instanceof THREE.Group)
const identity = new THREE.Matrix4()
const forward = new THREE.Vector3(0, 0, -1)

/** Reuse weaponModel's articulated glove for both hands. The original right
 * thumb is part of a static mesh. Mirroring the support topology gives it
 * independent joints without splitting a baked mesh by vertex offsets.
 * Both hands share two buffers and the original knit and rubber shaders. */
export function makeGloves(left: Node, right: Node) {
  const body = groups(left)[0]
  const roots = body && groups(body)
  if (!roots || roots.length !== 5 || groups(roots[4]).length !== 1) return
  const source: Node[] = []
  const bones: THREE.Bone[] = []
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>()
  function collect(node: Node, parent?: THREE.Bone) {
    const bone = new THREE.Bone()
    bone.position.copy(node.position)
    parent?.add(bone)
    bone.updateWorldMatrix(false, false)
    const index = bones.length
    bones.push(bone)
    source.push(node)
    for (const child of node.children) {
      if (child instanceof THREE.Group) collect(child, bone)
      if (!(child instanceof THREE.Mesh) || Array.isArray(child.material)) continue
      child.updateMatrix()
      const g = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone()
      g.applyMatrix4(child.matrix).applyMatrix4(bone.matrixWorld)
      const n = g.attributes.position.count
      const ids = new Uint16Array(n * 4), weights = new Float32Array(n * 4)
      for (let i = 0; i < n; i++) {
        ids[4 * i] = index
        weights[4 * i] = 1
        // Spread flex over the fabric at the knuckle, not the rigid pads.
        if (parent && child.geometry.type === 'CapsuleGeometry') {
          const along = bone.matrixWorld.elements[14] - g.attributes.position.getZ(i)
          const blend = THREE.MathUtils.clamp(0.32 - 30 * along, 0, 0.48)
          ids[4 * i + 1] = bones.indexOf(parent)
          weights[4 * i] -= blend
          weights[4 * i + 1] = blend
        }
      }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(ids, 4))
      g.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4))
      if (!parts.has(child.material)) parts.set(child.material, [])
      parts.get(child.material)!.push(g)
    }
  }
  collect(body)
  const batches = Array.from(parts, ([material, items]) => {
    const geometry = mergeGeometries(items)
    items.forEach(g => g.dispose())
    return { geometry, material }
  })
  const inverse = bones.map(b => b.matrixWorld.clone().invert())
  function attach(hand: Node, mirror: boolean) {
    const root = new THREE.Group()
    root.name = 'Glove fabric'
    root.visible = false
    if (mirror) root.scale.x = -1
    const joints: THREE.Bone[] = []
    const base = bones[0].clone()
    base.traverse(b => joints.push(b as THREE.Bone))
    const skeleton = new THREE.Skeleton(joints, inverse)
    root.add(base)
    for (const { geometry, material } of batches) {
      const mesh = new THREE.SkinnedMesh(geometry, material)
      mesh.bind(skeleton, identity)
      mesh.frustumCulled = false
      root.add(mesh)
    }
    hand.add(root)
    return { root, skeleton, joints }
  }
  const originals = [...left.children, ...right.children]
  const support = attach(left, false), firing = attach(right, true)
  const thumb = source.indexOf(roots[4])
  const digits = roots.slice(0, 4).map(o => source.indexOf(o))
  const direction = new THREE.Vector3(), previous = new THREE.Quaternion(), absolute = new THREE.Quaternion()
  // Directions are in mirrored wrist space. Wrap around the back strap first,
  // then bring the pad inwards onto the moving catch.
  function aim(joint: THREE.Bone, x: number, y: number, z: number) {
    absolute.setFromUnitVectors(forward, direction.set(x, y, z).normalize())
    joint.quaternion.copy(previous).invert().multiply(absolute)
    previous.copy(absolute)
  }
  function pose(exchange: Exchange, trigger: number) {
    const r = firing.joints, l = support.joints
    for (let i = 0; i < source.length; i++) l[i].quaternion.copy(source[i].quaternion)
    const t = exchange.thumb
    r[thumb].position.set(0.025, -0.013, -0.012)
    r[thumb].quaternion.identity()
    previous.identity()
    aim(r[thumb + 1], 9 - 4 * t, -31, -17 - 4 * t)
    aim(r[thumb + 2], 7 - 4 * t, -3, -29)
    aim(r[thumb + 3], 1 - 8 * t, 4 + 5 * t, -23)
    r[thumb + 3].scale.y = 1 - 0.12 * t

    const index = exchange.index
    for (let i = 0; i < 4; i++) {
      const j = digits[i]
      if (!i) {
        // Clear the guard during the exchange. Follow the trigger on a shot.
        r[j].position.z = -0.076
        r[j].scale.setScalar(0.91)
        r[j].rotation.set(0.44 - 0.15 * index, -0.06 - 0.29 * index, 0)
        r[j + 1].rotation.x = (-1.87 - 0.2 * trigger) * (1 - index) - 0.19 * index
        r[j + 2].rotation.x = -0.88 + 0.79 * index
      } else {
        // The short outer finger needs more reach around the front strap.
        const grip = 0.94 - 0.015 * i + 0.024 * exchange.pressure
        if (i === 3) r[j].position.set(-0.029, -0.004, -0.085)
        r[j].rotation.set(-1.5 * grip, (1.5 - i) * 0.02, 0)
        r[j + 1].rotation.x = -1.62 * grip
        r[j + 2].rotation.x = -0.96 * grip
      }
      // The fingertip at the front indexes the magazine. Stagger the other
      // pads as the palm drives home, then let the base regrip take over.
      const carry = exchange.carry
      l[j].rotation.x += carry * (i === 0 ? 0.43 : 0.10 - 0.04 * i)
      l[j + 1].rotation.x += carry * (i === 0 ? 0.3 : -0.06)
      l[j + 2].scale.y = 1 - 0.12 * exchange.pressure - 0.09 * exchange.rack
      l[j + 1].rotation.x -= 0.12 * exchange.rack
    }
    support.root.visible = firing.root.visible = true
  }
  return {
    originals, pose,
    restore() { support.root.visible = firing.root.visible = false },
    dispose() {
      for (const glove of [support, firing]) {
        glove.root.removeFromParent()
        glove.skeleton.dispose()
      }
      for (const b of batches) b.geometry.dispose()
    },
  }
}
