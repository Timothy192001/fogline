import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { buildHand, buildSleeve, type Kit } from '../../weaponModel.ts'

// Bake finger chains in their grasp so even the trigger hand costs two draws.
function glove(kit: Kit, side: 1 | -1) {
  const hand = buildHand(kit, side, true)
  if (side === 1) hand.pose(0.72, 0.55)
  else hand.pose(0.92, 0.68, 0.68)
  const root = hand.root
  root.updateMatrixWorld()
  const cloth: THREE.BufferGeometry[] = [], pads: THREE.BufferGeometry[] = []
  root.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return
    const g: THREE.BufferGeometry = o.geometry
    const flat = g.index ? g.toNonIndexed() : g
    if (flat !== g) g.dispose()
    flat.applyMatrix4(o.matrixWorld)
    const list = o.material === kit.glove ? cloth : pads
    list.push(flat)
  })
  // Fill the wrist inside the sleeve hem, including at full reload rotation.
  const lining = new THREE.SphereGeometry(0.032, 14, 8).scale(1.12, 0.84, 1).translate(0, -0.002, 0.012)
  cloth.push(lining.toNonIndexed())
  lining.dispose()
  root.clear()
  root.add(new THREE.Mesh(mergeGeometries(cloth), kit.glove), new THREE.Mesh(mergeGeometries(pads), kit.armour))
  for (const g of [...cloth, ...pads]) g.dispose()
  return root
}

export function createHands(kit: Kit, root: THREE.Group, right: THREE.Group, left: THREE.Group) {
  right.add(glove(kit, -1))
  left.add(glove(kit, 1))
  right.rotation.set(-0.32, 0.12, -1.5)

  // One folded cloth tube for both arms. Aim its local +Z at the elbow,
  // keeping the cuff inside the heel of the glove through the full stroke.
  const sleeve = buildSleeve(kit)
  const x = new THREE.Vector3(1, 0, 0), y = new THREE.Vector3(0, 1, 0), z = new THREE.Vector3(0, 0, 1)
  sleeve.lay({ at: new THREE.Vector3(), right: x, up: y, back: z }, new THREE.Vector3(0, 0, 0.4))
  const other = sleeve.mesh.clone()
  root.add(sleeve.mesh, other)
  const mat = new THREE.Matrix4(), basis = new THREE.Matrix4()
  function aim(gun: THREE.Group, hand: THREE.Group, mesh: THREE.Mesh, side: number) {
    hand.updateMatrix()
    mat.multiplyMatrices(gun.matrix, hand.matrix).extractBasis(x, y, z)
    mesh.position.set(0, -0.002, 0.006).applyMatrix4(mat)
    z.set(0.295 * side, -0.38, -0.042).sub(mesh.position)
    mesh.scale.z = z.length() / 0.4
    z.normalize()
    y.crossVectors(z, x).normalize()
    x.crossVectors(y, z)
    mesh.quaternion.setFromRotationMatrix(basis.makeBasis(x, y, z))
  }
  return (gun: THREE.Group) => {
    aim(gun, right, sleeve.mesh, 1)
    aim(gun, left, other, -1)
  }
}
