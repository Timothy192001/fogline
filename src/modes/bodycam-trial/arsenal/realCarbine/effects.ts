import * as THREE from 'three'

/** Three cases suffice even at the maximum semi-auto cadence. Keep the
 * trajectory in camera space so the carrier can return independently. */
export function casePool(parent: THREE.Group, brass: THREE.Material) {
  const profile = [[0, 0], [5, 0], [5, 1.4], [4.2, 1.6], [4.2, 2.7], [5, 3.4],
    [4.7, 28], [3.5, 31], [3.5, 36], [3, 36], [3, 27], [0, 27]]
  const shell = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r * .001, (h - 18) * .001)), 10)
  const mesh = new THREE.InstancedMesh(shell, brass, 3)
  mesh.name = 'Carbine brass'
  mesh.frustumCulled = false
  mesh.visible = false
  parent.add(mesh)
  const slot = new THREE.Object3D()
  const cases = Array.from({ length: 3 }, () => ({ at: new THREE.Vector3(), age: 1, side: 0 }))
  let next = 0
  return {
    eject(matrix: THREE.Matrix4, port: THREE.Vector3) {
      const c = cases[next]
      c.at.copy(port).applyMatrix4(matrix)
      c.age = 0
      c.side = next * .16
      next = (next + 1) % cases.length
    },
    update(dt: number) {
      let count = 0
      for (const c of cases) {
        const t = c.age += dt
        if (t >= .45) continue
        slot.position.set(c.at.x + (1.68 + c.side) * t, c.at.y + (1.19 + c.side - 4.9 * t) * t, c.at.z + .26 * t)
        slot.rotation.set(1.57 + 24 * t, c.side + 33 * t, 17 * t)
        slot.updateMatrix()
        mesh.setMatrixAt(count++, slot.matrix)
      }
      mesh.count = count
      mesh.visible = count > 0
      if (count) mesh.instanceMatrix.needsUpdate = true
    },
    dispose() { mesh.dispose() },
  }
}
