import * as THREE from 'three'
import type { BodycamAPI } from '../registry.ts'
import { mirrorScale } from '../puddles.ts'
import type { WaterUniforms } from '../waterLight.ts'

/** Puddles throw the chest lamp's light back up the walls and onto the ceiling,
 * rippling as feet land in them. The asylum's own materials draw it, so this
 * only tells them where the lamp is. No extra light and no extra pass. */
export function registerBodycamModule({ scene, settings, reducedMotion, register }: BodycamAPI): void {
  if (!mirrorScale(settings.quality)) return // no reflections on the wet floor either
  const way = new THREE.Vector3()
  let water: WaterUniforms | undefined
  let time = 0

  function material(name: string) {
    const mesh = scene.getObjectByName(name) as THREE.Mesh | undefined
    return mesh?.material as THREE.Material | undefined
  }
  const douse = () => { water?.lampPower.value.fill(0) }

  register({
    order: 90, // the lamp has been aimed, and the puddles have yet to draw the hall
    onUpdate(dt) { if (!reducedMotion) time += dt },
    onBeforeRender() {
      douse()
      water = material('Asylum wall')?.userData.waterLight
      const lamp = scene.getObjectByName('Body flashlight') as THREE.SpotLight | undefined
      const depth = lamp?.shadow.map?.texture
      if (!water || !lamp || !depth) return
      lamp.position.toArray(water.lampAt.value)
      way.subVectors(lamp.target.position, lamp.position).normalize().toArray(water.lampWay.value)
      const { r, g, b } = lamp.color
      water.lampPower.value = [r, g, b].map(c => c * lamp.intensity)
      water.lampBeam.value = [Math.cos(lamp.angle), Math.cos(lamp.angle * (1 - lamp.penumbra)), Math.tan(lamp.angle), lamp.distance]
      water.lampDecay.value = lamp.decay
      water.lampDepth.value = depth
      water.lampMatrix.value = lamp.shadow.matrix.elements
      water.waterTime.value = time
      const rings = material('Asylum floor')?.userData.mirror?.rings.value
      if (rings) water.waterRings.value = rings
    },
    dispose: douse,
  })
}
