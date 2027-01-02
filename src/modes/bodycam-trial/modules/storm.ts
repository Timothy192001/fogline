import * as THREE from 'three'
import { generator } from '../asylum.ts'
import { AIM, SOURCE, STORM, Storm, WINDOW } from '../storm.ts'
import { followWard } from '../wardWarningLamp.ts'
import type { BodycamAPI } from '../registry.ts'

/** Lightning behind the doors at the end of the wing. For an instant the dark
 * ward is a lit window, and whatever stands between it and the wearer throws
 * its shadow the length of the hall. Skipped with `&skip=storm`. */
export function registerBodycamModule({ scene, settings, reducedMotion, register }: BodycamAPI): void {
  const storm = new Storm(generator(Math.floor(Math.random() * 2 ** 32)), reducedMotion)
  // Cold, like the chest light (coolBeam.ts): the grade takes half of it out.
  const sky = new THREE.SpotLight(0xa9c4ff, 0, STORM.range, STORM.angle, STORM.penumbra, STORM.decay)
  sky.name = 'Lightning'
  sky.position.set(SOURCE.x, SOURCE.y, SOURCE.z)
  sky.target.position.set(AIM.x, AIM.y, AIM.z)
  // The shadow map is only drawn while the sky is lit, so it costs nothing for
  // the rest of the minute. The first frame draws it once, to allocate it.
  sky.castShadow = true
  sky.shadow.autoUpdate = false
  sky.shadow.needsUpdate = true
  sky.shadow.mapSize.setScalar(settings.quality === 'low' ? 256 : 512)
  // Nothing stands this close to the glass. Starting the map further out spends
  // its depth on the hall, or light leaks round the corners of the doorway.
  sky.shadow.camera.near = 4
  sky.shadow.bias = -0.0002
  sky.shadow.normalBias = 0.02

  const pane = new THREE.PlaneGeometry(WINDOW.width, WINDOW.height)
  const cloud = new THREE.MeshBasicMaterial()
  const glass = new THREE.Group()
  glass.name = 'Lightning in the ward glass'
  for (const side of [-1, 1]) {
    const mesh = new THREE.Mesh(pane, cloud)
    mesh.position.set(side * WINDOW.x, WINDOW.y, WINDOW.z)
    glass.add(mesh)
  }

  // The plain corridor is walled off where the wing begins. Wait for the ward.
  let hall: THREE.Object3D | undefined
  const sync = followWard((next: THREE.Object3D) => {
    hall = next
    next.add(glass)
    return () => {
      hall = undefined
      glass.removeFromParent()
    }
  })

  register({
    order: 45, // beside the other lights, before the puddles reflect them
    onInit() {
      // Always in the scene, usually at zero, and not in `state.lights`, where
      // the lens would take it for a torch. A new light recompiles everything.
      scene.add(sky, sky.target)
      glass.visible = false
    },
    onUpdate(dt) {
      sync(scene.children)
      if (!hall) return
      const { level, thunder } = storm.advance(dt)
      sky.intensity = STORM.candela * level
      if (level > 0) sky.shadow.needsUpdate = true
      glass.visible = level > 0
      cloud.color.copy(sky.color).multiplyScalar(2.4 * level)
      if (thunder) window.dispatchEvent(new CustomEvent('bodycam:thunder', { detail: thunder }))
    },
    dispose() {
      sync([])
      sky.removeFromParent()
      sky.target.removeFromParent()
      sky.dispose()
      pane.dispose()
      cloud.dispose()
    },
  })
}
