import * as THREE from 'three'
import type { BodycamState } from './registry.ts'

/** Small, disposable stand-in. One batch of tinted boxes for all the joinery,
 * tile and plaster. Keep it separate from the replaceable body light. */
export function blockout(scene: THREE.Scene, state: BodycamState) {
  const hall = new THREE.Group()
  hall.name = 'Trial corridor'
  const boxes: { matrix: THREE.Matrix4; color: THREE.Color }[] = []
  function box(tint: number, x: number, y: number, z: number, w: number, h: number, d: number) {
    boxes.push({ matrix: new THREE.Matrix4().makeScale(w, h, d).setPosition(x, y, z), color: new THREE.Color(tint) })
  }

  const plaster = 0xa69d83, wood = 0x503d30, trim = 0x302620, iron = 0x17191a
  box(0x716c5c, 0, 3.55, -1.5, 4.6, 0.1, 13)
  for (let i = 0; i < 9; i++) {
    for (let j = 0; j < 26; j++) {
      box((i + j) % 2 ? 0x57524a : 0x756e60, (i - 4) * 0.5, -0.05, 4.75 - j * 0.5, 0.496, 0.1, 0.496)
    }
  }
  for (const s of [-1, 1]) {
    box(plaster, 2.3 * s, 1.75, -1.5, 0.1, 3.5, 13)
    box(wood, 2.23 * s, 0.56, -1.5, 0.05, 1.12, 13)
    for (const y of [0.09, 1, 1.13, 3.43]) box(trim, 2.18 * s, y, -1.5, 0.12, 0.09, 13)
    for (let z = -8; z <= 5; z += 0.65) box(trim, 2.19 * s, 0.54, z, 0.06, 0.9, 0.055)

    // Recesses between projecting ribs break up the silhouette at the beam edge.
    for (const z of [-6.8, -2.35, 2.1]) {
      box(trim, 2.15 * s, 1.74, z, 0.23, 3.48, 0.2)
      box(wood, 2.1 * s, 3.23, z, 0.34, 0.26, 0.31)
      if (s === 1) box(trim, 0, 3.39, z, 4.3, 0.22, 0.21)
    }
    const end = s === -1 ? -8 : 5
    box(plaster, 0, 1.75, end, 4.5, 3.5, 0.1)
    box(wood, 0, 0.55, end - s * 0.08, 4.5, 1.1, 0.07)
    box(trim, 0, 1.12, end - s * 0.13, 4.5, 0.09, 0.1)
    const door = end - s * 0.17
    box(trim, 0, 1.43, door, 1.86, 2.86, 0.12)
    box(wood, 0, 2.88, door, 2.06, 0.14, 0.28)
    for (const x of [-0.42, 0.42]) {
      box(0x765c44, x, 1.35, door - s * 0.08, 0.82, 2.7, 0.08)
      box(iron, x, 1.95, door - s * 0.13, 0.65, 1.2, 0.02)
      for (const y of [1.74, 2.15]) box(wood, x, y, door - s * 0.15, 0.65, 0.035, 0.04)
      box(wood, x, 1.95, door - s * 0.15, 0.035, 1.2, 0.04)
      for (const y of [0.4, 0.93]) box(wood, x, y, door - s * 0.13, 0.61, 0.43, 0.04)
      box(0xa18651, x * 0.26, 1.13, door - s * 0.18, 0.05, 0.28, 0.08)
    }
  }

  const shade = new THREE.MeshBasicMaterial({ color: 0xffedc2 })
  const cylinder = new THREE.CylinderGeometry(0.105, 0.15, 0.27, 12)
  const lamps: THREE.Light[] = []
  for (const [s, z] of [[-1, -5.6], [1, -3.25], [-1, 3.4]]) {
    box(iron, s * 2.22, 2, z, 0.09, 0.4, 0.15)
    box(iron, s * 2.07, 1.93, z, 0.37, 0.06, 0.06)
    const lamp = new THREE.Mesh(cylinder, shade)
    lamp.position.set(s * 1.92, 2.13, z)
    const pool = new THREE.PointLight(0xffcc88, 3.4, 3.5, 2)
    pool.position.copy(lamp.position)
    hall.add(lamp, pool)
    lamps.push(pool)
  }
  const geometry = new THREE.BoxGeometry()
  const material = new THREE.MeshStandardMaterial({ roughness: 0.78 })
  const batch = new THREE.InstancedMesh(geometry, material, boxes.length)
  boxes.forEach(({ matrix, color }, i) => {
    batch.setMatrixAt(i, matrix)
    batch.setColorAt(i, color)
  })
  batch.receiveShadow = true
  hall.add(batch)
  scene.add(hall)

  const beam = new THREE.SpotLight(0xe4eeff, 95, 17, 0.42, 0.85, 1.5)
  beam.name = 'Fallback flashlight'
  scene.add(beam, beam.target)
  state.lights.push(...lamps, beam)
  return {
    sync(corridor: boolean, flashlight: boolean) {
      hall.visible = corridor
      beam.visible = flashlight
      const { camera } = state
      beam.position.copy(camera.position)
      beam.position.y -= 0.08
      camera.getWorldDirection(beam.target.position).add(beam.position)
    },
    dispose() {
      scene.remove(hall, beam, beam.target)
      batch.dispose()
      geometry.dispose()
      material.dispose()
      cylinder.dispose()
      shade.dispose()
      beam.dispose()
      lamps.forEach(lamp => lamp.dispose())
    },
  }
}
