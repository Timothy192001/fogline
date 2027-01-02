import * as THREE from 'three'
import { HALL } from '../asylum.ts'
import { CEILING_LAMPS, Pendulum, SWING, lampSheet, strikes } from '../ceilingLamps.ts'
import { jolt, type Footfall } from '../overhead.ts'
import type { BodycamAPI } from '../registry.ts'

const DOWN = new THREE.Vector3(0, -1, 0)

function hang({ x, z, drop, lean }: (typeof CEILING_LAMPS)[number], index: number, iron: THREE.Material) {
  const sheet = lampSheet(drop, lean)
  const geometry = new THREE.BufferGeometry()
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]] as const) {
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(sheet[name], size))
  }
  geometry.setIndex(sheet.index)
  const mesh = new THREE.Mesh(geometry, iron)
  mesh.name = 'Ceiling lamp'
  mesh.position.set(x, HALL.height, z)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.userData.bodycamNoCollide = true // the HUD's sight line looks past it
  return { mesh, drop, swing: new Pendulum(drop, 4 * index) }
}

export function registerBodycamModule({ scene, camera, reducedMotion, register }: BodycamAPI): void {
  let lamps: ReturnType<typeof hang>[] = []
  const lean = new THREE.Vector3(), from = new THREE.Vector3(), way = new THREE.Vector3(), shade = new THREE.Vector3()

  /** A boot on the boards their hooks are screwed into. */
  function shaken(event: Event) {
    for (const { mesh: { position }, swing } of lamps) {
      const push = jolt((event as CustomEvent<Footfall>).detail, position.x, position.z)
      swing.push(push.x, push.z)
    }
  }

  register({
    order: -150, // straight after the asylum, so they arrive with its ceiling
    onInit() { window.addEventListener('bodycam:overhead', shaken) },
    onUpdate(dt) {
      if (!lamps.length) {
        const hall = scene.children.find(o => o.name === 'Asylum corridor')
        const iron = hall?.children.find(o => o.name === 'Asylum iron') as THREE.Mesh | undefined
        if (!hall || !iron) return
        lamps = CEILING_LAMPS.map((lamp, i) => hang(lamp, i, iron.material as THREE.Material))
        hall.add(...lamps.map(l => l.mesh))
      }
      if (reducedMotion) return
      for (const { mesh, swing } of lamps) {
        swing.advance(dt)
        lean.set(Math.sin(swing.x), -Math.cos(swing.x) * Math.cos(swing.z), Math.sin(swing.z)).normalize()
        mesh.quaternion.setFromUnitVectors(DOWN, lean)
      }
    },
    onShot() {
      camera.updateWorldMatrix(true, false)
      camera.getWorldPosition(from)
      camera.getWorldDirection(way)
      for (const { mesh, drop, swing } of lamps) {
        shade.set(0, -drop - 0.1, 0).applyQuaternion(mesh.quaternion).add(mesh.position)
        swing.blast(from.x - shade.x, from.y - shade.y, from.z - shade.z)
        // The one in the wing has the door frame in the way.
        if (shade.z > HALL.far && strikes(from.toArray(), way.toArray(), shade.toArray())) {
          swing.push(way.x * SWING.bullet, way.z * SWING.bullet)
        }
      }
    },
    dispose() {
      window.removeEventListener('bodycam:overhead', shaken)
      for (const { mesh } of lamps) {
        mesh.removeFromParent()
        mesh.geometry.dispose() // the iron belongs to the asylum
      }
      lamps = []
    },
  })
}
