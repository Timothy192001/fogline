import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { buildHand, buildSleeve, createKit, createLook } from '../../weaponModel.ts'

export const reserveNames = {
  shotgun: 'Pump shotgun',
  revolver: 'Six-shot revolver',
  carbine: 'Compact carbine',
}
export type Reserve = keyof typeof reserveNames

/** Bake each rigid assembly once. Moving pieces and sleeves stay separate. */
function mergeRigid(group: THREE.Group) {
  group.updateMatrixWorld(true)
  const batches = new Map<THREE.Material, THREE.BufferGeometry[]>()
  group.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return
    const g = node.geometry.index ? node.geometry.toNonIndexed() : node.geometry
    g.applyMatrix4(node.matrixWorld)
    if (g !== node.geometry) node.geometry.dispose()
    if (!batches.has(node.material)) batches.set(node.material, [])
    batches.get(node.material)!.push(g)
  })
  group.clear()
  for (const [material, parts] of batches) {
    group.add(new THREE.Mesh(mergeGeometries(parts), material))
    for (const part of parts) part.dispose()
  }
}

/** Small self-contained rigs for installations missing the optional factories.
 * Metres in grip space, with the bore along -Z. */
export function buildReserve(id: Reserve) {
  const kit = createKit(createLook())
  const { steel, polymer, dark, brass } = kit
  const root = new THREE.Group(), body = new THREE.Group(), moving = new THREE.Group()
  root.name = reserveNames[id]
  root.visible = false
  const cylinder = id === 'revolver', pump = id === 'shotgun'
  const end = cylinder ? -0.195 : pump ? -0.49 : -0.405
  const box = (parent: THREE.Group, mat: THREE.Material, w: number, h: number, d: number,
    x: number, y: number, z: number, radius = 0, pitch = 0) => {
    const shape = radius ? new RoundedBoxGeometry(w, h, d, 1, radius) : new THREE.BoxGeometry(w, h, d)
    parent.add(new THREE.Mesh(shape.rotateX(pitch).translate(x, y, z), mat))
  }
  const tube = (parent: THREE.Group, mat: THREE.Material, r: number, z1: number, z2: number, y: number, x = 0) => {
    const g = new THREE.CylinderGeometry(r, r, z2 - z1, 16).rotateX(Math.PI / 2).translate(x, y, (z1 + z2) / 2)
    parent.add(new THREE.Mesh(g, mat))
  }

  box(body, polymer, 0.033, 0.112, 0.045, 0, -0.039, 0.006, 0.009, -0.26)
  box(body, steel, 0.013, 0.006, 0.055, 0, -0.021, -0.038, 0.002)
  box(body, steel, 0.013, 0.034, 0.006, 0, -0.005, -0.061, 0.002, 0.23)
  box(body, dark, 0.007, 0.027, 0.006, 0, -0.001, -0.037, 0.002, -0.24)
  tube(body, steel, pump ? 0.015 : 0.011, end, -0.075, 0.041)
  tube(body, dark, 0.008, end - 0.0005, end, 0.041)
  if (cylinder) {
    box(body, steel, 0.031, 0.053, 0.065, 0, 0.026, 0.002, 0.006)
    box(body, steel, 0.025, 0.01, 0.095, 0, 0.054, -0.037, 0.003)
    box(body, steel, 0.026, 0.017, 0.078, 0, 0.008, -0.045, 0.004)
    box(body, steel, 0.018, 0.017, 0.094, 0, 0.026, -0.126, 0.004)
    box(body, steel, 0.012, 0.024, 0.017, 0, 0.046, 0.036, 0.002, 0.45)
    tube(moving, steel, 0.024, -0.082, -0.029, 0)
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3
      tube(moving, brass, 0.005, -0.03, -0.028, Math.cos(a) * 0.014, Math.sin(a) * 0.014)
      tube(moving, dark, 0.003, -0.083, -0.045, Math.cos(a) * 0.022, Math.sin(a) * 0.022)
    }
    for (const x of [-0.008, 0.008]) box(body, dark, 0.007, 0.007, 0.018, x, 0.061, 0.01, 0.001)
    box(body, steel, 0.004, 0.01, 0.019, 0, 0.056, end + 0.014, 0.001)
  } else {
    box(body, steel, 0.048, 0.059, 0.192, 0, 0.031, -0.055, 0.009)
    box(body, polymer, 0.05, 0.054, 0.104, 0, 0.023, 0.091, 0.012, 0.12)
    box(body, dark, 0.004, 0.021, 0.068, 0.023, 0.035, -0.088, 0.002)
    if (pump) {
      tube(body, steel, 0.013, end + 0.034, -0.135, 0.009)
      tube(body, polymer, 0.016, end + 0.03, end + 0.048, 0.009)
      box(body, steel, 0.023, 0.038, 0.016, 0, 0.026, end + 0.06, 0.003)
      box(body, brass, 0.005, 0.006, 0.005, 0, 0.058, end + 0.015, 0.002)
      box(moving, polymer, 0.05, 0.048, 0.146, 0, 0.009, -0.273, 0.012)
      for (let i = 0; i < 12; i++) tube(moving, polymer, 0.027, -0.33 + i * 0.01, -0.326 + i * 0.01, 0.009)
      for (let i = 0; i < 6; i++) tube(body, steel, 0.018, -0.22 + i * 0.012, -0.212 + i * 0.012, 0.041)
    } else {
      box(body, polymer, 0.05, 0.054, 0.185, 0, 0.034, -0.24, 0.008)
      tube(body, steel, 0.015, end, end + 0.046, 0.041)
      for (let i = 0; i < 29; i++) box(body, steel, 0.024, 0.007, 0.008, 0, 0.063, 0.028 - i * 0.012)
      for (const x of [-0.012, 0.012]) {
        box(body, steel, 0.006, 0.017, 0.037, x, 0.073, -0.009, 0.002)
        box(body, steel, 0.005, 0.019, 0.017, x, 0.074, -0.306, 0.002)
        for (let i = 0; i < 7; i++) box(body, dark, 0.002, 0.011, 0.015, x * 2.07, 0.04, -0.17 - 0.023 * i)
      }
      box(body, steel, 0.063, 0.009, 0.012, 0, 0.046, 0.043, 0.003)
      box(moving, polymer, 0.032, 0.145, 0.062, 0, -0.052, -0.11, 0.004, 0.12)
      box(moving, steel, 0.035, 0.009, 0.067, 0, -0.122, -0.119, 0.002, 0.12)
    }
  }
  mergeRigid(body)
  mergeRigid(moving)
  const hands = [buildHand(kit, -1, false, 0.92, 0.6), buildHand(kit, 1, false, 0.8, 0.42)]
  hands[0].pose(0.92, 0.6, 0.32)
  for (const hand of hands) mergeRigid(hand.root)
  const right = hands[0].root, left = hands[1].root
  right.name = 'GripRight'
  left.name = 'GripLeft'
  right.position.set(0.029, -0.007, 0.06)
  right.rotation.set(-0.32, 0.12, -1.5)
  left.rotation.set(-0.2, -0.3, cylinder ? 1.5 : 2.12)
  const sleeves = [buildSleeve(kit), buildSleeve(kit)]
  const elbows = [new THREE.Vector3(0.34, -0.24, 0.3), new THREE.Vector3(-0.36, -0.24, 0.3)]
  const wrist = { at: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), back: new THREE.Vector3() }
  function dress() {
    for (let i = 0; i < 2; ++i) {
      const hand = hands[i].root
      hand.updateMatrix()
      hand.matrix.extractBasis(wrist.right, wrist.up, wrist.back)
      wrist.at.set(0, -0.002, 0.014).applyMatrix4(hand.matrix)
      sleeves[i].lay(wrist, elbows[i])
    }
  }
  const muzzle = new THREE.Group(), port = new THREE.Group()
  muzzle.name = 'muzzle'
  muzzle.position.set(0, 0.041, end)
  port.name = 'ejectPort'
  port.position.set(0.024, 0.035, cylinder ? -0.03 : -0.08)
  root.add(body, moving, right, left, sleeves[0].mesh, sleeves[1].mesh, muzzle, port)
  return {
    root, moving, left, dress, muzzle, kit,
    dispose() {
      root.removeFromParent()
      root.traverse(node => { if (node instanceof THREE.Mesh) node.geometry.dispose() })
      for (const m of Object.values(kit)) if (m instanceof THREE.Material) m.dispose()
      for (const t of kit.textures) t.dispose()
    },
  }
}
