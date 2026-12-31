import * as THREE from 'three'
import { caseGeometry, gunMats, shellGeometry } from '../../game/guns.ts'
import { advanceCase, eject, type Case } from '../../shared/arsenal/particles.ts'
import { floorAt, inTrench, TRENCH } from './layout.ts'
import { localX } from './assault.ts'

/** The pan gun and rifle use the shared brass batch. The shorter cases and
 * two-material paper hulls use the same physics with their own geometry. */
export function spent(scene: THREE.Scene, random: () => number, landed: (x: number, y: number, z: number) => void,
  ground: (x: number, z: number) => number = (x, z) => floorAt(localX(x), z)) {
  const short = caseGeometry(false)
  const { hull, head } = shellGeometry()
  const mats = gunMats()
  const slots: { body: Case; mesh: THREE.Group; rang: boolean }[] = []
  const axis = new THREE.Vector3()
  let next = 0
  return {
    eject(matrix: THREE.Matrix4, port: THREE.Vector3, paper: boolean, velocity: THREE.Vector3) {
      const position = port.clone().applyMatrix4(matrix)
      const right = axis.set(1, 0, 0).transformDirection(matrix).toArray()
      const forward = axis.set(0, 0, -1).transformDirection(matrix).toArray()
      const mesh = slots[next]?.mesh ?? new THREE.Group()
      if (!mesh.parent) {
        mesh.add(new THREE.Mesh(short, mats.brass), new THREE.Mesh(hull, mats.hull), new THREE.Mesh(head, mats.brass))
        scene.add(mesh)
      }
      mesh.children[0].visible = !paper
      mesh.children[1].visible = mesh.children[2].visible = paper
      const body = eject(position.toArray(), { right, forward, up: [0, 1, 0] }, velocity, random)
      if (!paper) {
        const k = random() * 1.1 - 0.65
        body.velocity[0] *= k
        body.velocity[2] *= k
        body.velocity[1] *= 0.5 + random()
      }
      slots[next] = { body, mesh, rang: false }
      next = (next + 1) % 8
    },
    step(dt: number) {
      for (const slot of slots) {
        const { body, mesh } = slot
        if (body.resting) continue
        // Every section shares one local frame. Below the lip a case
        // glances off the revetment; above it, it can fly out into the field.
        const [x, , z] = body.at
        const floor = ground(x, z)
        advanceCase(body, floor, dt)
        if (inTrench(localX(x), z) && !inTrench(localX(body.at[0]), body.at[2]) && body.at[1] < TRENCH.ground) {
          body.at[0] = x
          body.at[2] = z
          body.velocity[0] *= -0.25
          body.velocity[2] *= -0.25
        }
        mesh.position.fromArray(body.at)
        mesh.rotation.set(body.tilt, body.heading, 0, 'YXZ')
        if (!slot.rang && body.at[1] <= floor + 0.015) {
          landed(...body.at)
          slot.rang = true
        }
      }
    },
    dispose() {
      for (const slot of slots) slot.mesh.removeFromParent()
      for (const g of [short, hull, head]) g.dispose()
    },
  }
}
