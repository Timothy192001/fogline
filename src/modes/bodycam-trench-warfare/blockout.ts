// The host's own plain trench and lamp, shown only while no healthy module
// has taken them over (modules/trench.ts, modules/flashlight.ts). Flat mud
// colours on the real layout, so the mode stays walkable if a module fails.
import * as THREE from 'three'
import { TRENCH, WALKWAY, WALLS, groundCells, wallFace } from './layout.ts'
import type { TrenchState } from './registry.ts'

export function blockout(scene: THREE.Scene, state: TrenchState) {
  const group = new THREE.Group()
  group.name = 'Trench blockout'
  const earth = new THREE.MeshStandardMaterial({ color: 0x3b3026, roughness: 1 })
  const boards = new THREE.MeshStandardMaterial({ color: 0x4a3b2c, roughness: 0.9 })
  const geometries: THREE.BufferGeometry[] = []
  const add = (g: THREE.BufferGeometry, m: THREE.Material) => {
    geometries.push(g)
    const mesh = new THREE.Mesh(g, m)
    mesh.receiveShadow = true
    group.add(mesh)
  }
  for (const r of WALKWAY) {
    add(new THREE.PlaneGeometry(r.x1 - r.x0, r.z1 - r.z0).rotateX(-Math.PI / 2).translate((r.x0 + r.x1) / 2, TRENCH.floor, (r.z0 + r.z1) / 2), boards)
  }
  WALLS.forEach((_, i) => {
    const f = wallFace(i)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([
      f.bottom[0][0], TRENCH.mud, f.bottom[0][1], f.bottom[1][0], TRENCH.mud, f.bottom[1][1],
      f.top[1][0], TRENCH.ground, f.top[1][1], f.top[0][0], TRENCH.ground, f.top[0][1],
    ], 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    g.computeVertexNormals()
    add(g, new THREE.MeshStandardMaterial({ color: 0x3b3026, roughness: 1, side: THREE.DoubleSide }))
  })
  for (const r of groundCells()) {
    add(new THREE.PlaneGeometry(r.x1 - r.x0, r.z1 - r.z0).rotateX(-Math.PI / 2).translate((r.x0 + r.x1) / 2, TRENCH.ground, (r.z0 + r.z1) / 2), earth)
  }
  const sky = new THREE.HemisphereLight(0x39404c, 0x16110c, 0.35)
  group.add(sky)
  scene.add(group)

  const lamp = new THREE.SpotLight(0xe4efff, 60, 18, 0.45, 0.7, 1.4)
  lamp.name = 'Fallback lamp'
  scene.add(lamp, lamp.target)
  state.lights.push(lamp)

  return {
    sync(trench: boolean, flashlight: boolean) {
      group.visible = trench
      lamp.visible = flashlight
      if (flashlight) {
        const cam = state.camera
        lamp.position.set(0.15, -0.2, -0.2).applyMatrix4(cam.matrixWorld)
        lamp.target.position.set(0, -0.6, -6).applyMatrix4(cam.matrixWorld)
      }
    },
    dispose() {
      scene.remove(group, lamp, lamp.target)
      const i = state.lights.indexOf(lamp)
      if (i >= 0) state.lights.splice(i, 1)
      lamp.dispose()
      sky.dispose()
      group.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) (m.material as THREE.Material).dispose() })
      for (const g of geometries) g.dispose()
      earth.dispose()
      boards.dispose()
    },
  }
}
