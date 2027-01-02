import * as THREE from 'three'
import { follow, standing, type Vec } from '../bounce.ts'
import { HAND_LIGHT, arriving, handFill } from '../handLight.ts'
import { FLASHLIGHT } from '../lighting.ts'
import type { BodycamAPI } from '../registry.ts'

/** Lent by weapon.ts. `drawn` is `fill` with this frame's burst at the muzzle on top. */
interface Bounce { fill: THREE.Color; drawn: THREE.Color; from: THREE.Vector3 }

/** The gloves and pistol are lit by what the flashlight comes back off, not by
 * a lamp of their own: bright at a wall, a dark shape down an open ward. */
export function registerBodycamModule({ scene, camera, register }: Pick<BodycamAPI, 'scene' | 'camera' | 'register'>): void {
  const hands = new THREE.Vector3(), way = new THREE.Vector3()
  const overhead = new THREE.Vector3(), steady = new THREE.Color(), tint = new THREE.Color()
  let bounce: Bounce | undefined, own: Pick<Bounce, 'fill' | 'from'> | undefined
  let elapsed = 0, lit = false

  /** weapon.ts has already added its burst, so move both by the same amount. */
  function light({ fill, drawn }: Bounce, next: THREE.Color) {
    drawn.sub(fill).add(next) // sub() stops at zero, and the burst is never below it
    fill.copy(next)
  }
  function restore() {
    if (bounce && own) {
      light(bounce, own.fill)
      bounce.from.copy(own.from)
    }
    lit = false
  }

  register({
    order: 70, // after the flashlight (40), anything that aims it (41) or dims it
    onUpdate(dt) { elapsed += dt },
    onBeforeRender({ zombies }) {
      if (!bounce) {
        bounce = camera.children.find(o => o.name === 'Bodycam viewmodel')?.userData.bounce as Bounce | undefined
        if (!bounce) return
        own = { fill: bounce.fill.clone(), from: bounce.from.clone() }
        overhead.copy(own.from).multiplyScalar(HAND_LIGHT.overhead)
      }
      const beam = scene.getObjectByName('Body flashlight') as THREE.SpotLight | undefined
      if (!beam) return restore()
      way.subVectors(beam.target.position, beam.position).normalize()
      hands.set(0, -0.15, -0.3).applyMatrix4(camera.matrixWorld)
      const back = arriving(beam.position.toArray() as Vec, way.toArray() as Vec, hands.toArray() as Vec,
        standing(zombies, scene.getObjectByName('Flashlight partner')))
      const k = lit ? follow(elapsed) : 1
      elapsed = 0
      lit = true
      const power = beam.visible ? beam.intensity / FLASHLIGHT.intensity : 0
      steady.lerp(tint.setRGB(...handFill(back, power)).multiply(beam.color), k)
      const flash = scene.getObjectByName('Muzzle flash') as THREE.PointLight | undefined
      const glow = flash ? Math.min(1, flash.intensity / FLASHLIGHT.muzzleIntensity) : 0
      light(bounce, tint.setRGB(...HAND_LIGHT.flash).multiplyScalar(glow).add(steady))
      way.set(...back.from).transformDirection(camera.matrixWorldInverse).add(overhead).normalize()
      bounce.from.lerp(way, k).normalize()
    },
    dispose: restore,
  })
}
