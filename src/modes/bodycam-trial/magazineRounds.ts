import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { STACK, roundDepths } from './magCheck.ts'

/** The slot down the left of a magazine, and the brass that shows through it.
 * Magazine space: feed lips at the origin, body down -Y, front toward -Z. */
export function addRounds(magazine: THREE.Object3D, capacity: number,
  { dark, brass, copper }: Record<'dark' | 'brass' | 'copper', THREE.Material>) {
  const root = new THREE.Group()
  root.name = 'Rounds'
  const face = -0.0104 // just proud of the steel
  const length = STACK.pitch * capacity
  const slot = new THREE.PlaneGeometry(0.0195, length + 0.004).rotateY(-Math.PI / 2)
    .translate(face, -STACK.top + STACK.pitch / 2 - length / 2, 0.001)
  root.add(new THREE.Mesh(slot, dark))

  // Half of each round, flattened against the slot. One draw for the cases and
  // one for the bullets, however many there are.
  const depths = roundDepths(capacity)
  const stack = (part: THREE.BufferGeometry) => {
    const copies = depths.map(y => part.clone().translate(0, -y, 0))
    const merged = mergeGeometries(copies)
    for (const g of [part, ...copies]) g.dispose()
    return merged
  }
  const half = (radius: number, tip: number, size: number, z: number) =>
    new THREE.CylinderGeometry(tip, radius, size, 6, 1, false, -Math.PI, Math.PI)
      .rotateX(-Math.PI / 2).scale(0.35, 1, 1).translate(face, 0, z)
  const r = STACK.radius
  const cases = new THREE.Mesh(stack(half(r, r, 0.0118, 0.0045)), brass)
  const bullets = new THREE.Mesh(stack(half(r * 0.95, r * 0.35, 0.006, -0.0045)), copper)
  root.add(cases, bullets)
  magazine.add(root)

  return {
    /** Only drawn out of the grip. */
    show(visible: boolean, count: number) {
      root.visible = visible
      if (!visible) return
      for (const { geometry } of [cases, bullets]) {
        geometry.setDrawRange(0, geometry.index!.count / capacity * Math.min(capacity, count))
      }
      cases.visible = bullets.visible = count > 0
    },
  }
}
