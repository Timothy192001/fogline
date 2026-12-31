import * as THREE from 'three'
import { COLLAR, EAR_SOCKET, EarpieceCord } from '../partnerEarpieceCord.ts'
import type { BodycamAPI } from '../registry.ts'

function findRig(root: THREE.Object3D) {
  // The original jacket stays on the root even on low detail. Check its
  // skeleton and joint spacing before using this uniform's measured offsets.
  const jacket = root.getObjectByName('body')
  if (!(jacket instanceof THREE.SkinnedMesh) || Array.isArray(jacket.material) ||
      jacket.material.name !== 'mh_outfit') return
  const head = jacket.skeleton?.getBoneByName('Head')
  const spine = jacket.skeleton?.getBoneByName('spine_03')
  const neck = head?.parent
  if (!head || !spine || !(neck instanceof THREE.Bone) || neck.name !== 'neck_01' ||
      neck.parent !== spine || Math.abs(head.position.y - 0.06847) > 0.001 ||
      Math.abs(neck.position.y - 0.18912) > 0.001) return
  return { head, spine }
}

// An oval moulding tucked into the groove behind the ear. Narrow boot,
// two relief ribs, split line in the shell, then the rounded upper lip.
// Profile dimensions are millimetres from the cable socket.
function receiver() {
  const profile = [
    [0, -2], [3.2, -2], [3.5, 0], [3, 1], [3.6, 2], [3.1, 3],
    [4, 4], [4.3, 6], [7.6, 9], [8, 12], [8, 22], [7.3, 22.5],
    [7.3, 23], [8, 23.5], [7.8, 28], [6, 31], [3, 32.5], [0, 33],
  ]
  const shape = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 12)
  shape.scale(0.00074, 0.001, 0.001).rotateX(0.17).rotateZ(-0.1)
  const mesh = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ color: 0x171a1c, roughness: 0.54 }))
  mesh.name = 'Left radio earpiece'
  mesh.position.copy(EAR_SOCKET)
  mesh.receiveShadow = true
  mesh.userData.bodycamNoCollide = true
  return mesh
}

const segments = 20, sides = 8

/** Reuse the same indexed tube and normals through the entire patrol. */
function cable() {
  const geometry = new THREE.BufferGeometry()
  const attribute = () => new THREE.BufferAttribute(new Float32Array((segments + 1) * sides * 3), 3)
    .setUsage(THREE.DynamicDrawUsage)
  const positions = attribute(), normals = attribute()
  geometry.setAttribute('position', positions)
  geometry.setAttribute('normal', normals)
  const indices: number[] = []
  const ring = Array.from({ length: sides }, (_, i) => {
    const angle = i * Math.PI * 2 / sides
    return [Math.cos(angle), Math.sin(angle)]
  })
  for (let i = 0; i < segments * sides; i++) {
    const j = i % sides === sides - 1 ? i + 1 - sides : i + 1
    indices.push(i, j, i + sides, j, j + sides, i + sides)
  }
  geometry.setIndex(indices)
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x202327, roughness: 0.36 }))
  mesh.name = 'Partner radio cord'
  mesh.userData.bodycamNoCollide = true
  mesh.receiveShadow = true
  const points = Array.from({ length: segments + 1 }, () => new THREE.Vector3())
  const tangent = new THREE.Vector3(), across = new THREE.Vector3(), around = new THREE.Vector3()
  const radial = new THREE.Vector3()

  function bend(curve: EarpieceCord) {
    for (let i = 0; i <= segments; i++) curve.sample(i / segments, points[i])
    for (let i = 0; i <= segments; i++) {
      const center = points[i]
      tangent.subVectors(points[i + 1] ?? center, points[i - 1] ?? center).normalize()
      // The run is always downhill. Project the chest's lateral axis
      // onto each ring so the highlight doesn't spin as the head turns.
      across.set(1, 0, 0).addScaledVector(tangent, -tangent.x).normalize()
      around.crossVectors(tangent, across)
      const radius = i === segments ? 0.0038 : i === segments - 1 ? 0.003 : 0.00225
      for (let j = 0; j < sides; j++) {
        const k = i * sides + j
        radial.copy(across).multiplyScalar(ring[j][0]).addScaledVector(around, ring[j][1])
        normals.setXYZ(k, radial.x, radial.y, radial.z)
        radial.multiplyScalar(radius).add(center)
        positions.setXYZ(k, radial.x, radial.y, radial.z)
      }
    }
    positions.needsUpdate = normals.needsUpdate = true
    geometry.computeBoundingSphere()
  }
  return { mesh, bend }
}

function attach(root: THREE.Object3D) {
  const rig = findRig(root)
  if (!rig) return
  const { head, spine } = rig
  const shell = receiver(), cord = cable()
  const curve = new EarpieceCord()
  const socket = new THREE.Vector3()
  head.add(shell)
  spine.add(cord.mesh)
  return {
    update(dt: number, reducedMotion: boolean) {
      head.localToWorld(socket.copy(shell.position))
      spine.worldToLocal(socket)
      curve.update(socket, COLLAR, dt, reducedMotion)
      cord.bend(curve)
    },
    dispose() {
      for (const part of [shell, cord.mesh]) {
        part.removeFromParent()
        part.geometry.dispose()
        part.material.dispose()
      }
    },
  }
}

export function registerBodycamModule(api: BodycamAPI) {
  let current: THREE.Object3D | undefined
  let attachment: ReturnType<typeof attach>
  api.register({
    order: 17, // partner mixer, neck twist and radio arm have all run
    onUpdate(dt) {
      const root = api.scene.children.find(child => child.name === 'Flashlight partner')
      if (root !== current) {
        attachment?.dispose()
        current = root
        attachment = root && attach(root)
      }
      attachment?.update(dt, api.reducedMotion)
    },
    dispose() {
      attachment?.dispose()
      attachment = current = undefined
    },
  })
}
