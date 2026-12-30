import * as THREE from 'three'
import { follow } from '../../bounce.ts'
import { settle } from '../../glare.ts'
import { FLASHLIGHT } from '../../lighting.ts'
import { lampWash, spill } from './response.ts'

const transient = /flash|muzzle|bounce/i

function shown(node: THREE.Object3D) {
  for (let p: THREE.Object3D | null = node; p; p = p.parent) if (!p.visible) return false
  return !!node.parent
}

/** A tiny directional environment, in view space. Read the already corrected
 * aim and the already sampled bounce. No new hall probes or render passes. */
export function createIncident(reducedMotion: boolean) {
  const uniforms = {
    gunCool: { value: new THREE.Color(0) },
    gunWarm: { value: new THREE.Color(0) },
    gunAxis: { value: new THREE.Vector3(0, 0, -1) },
    gunLamp: { value: new THREE.Vector3(0, 1, 0) },
    gunPulse: { value: 0 },
    gunMotion: { value: reducedMotion ? 0.42 : 1 },
  }
  const mount = new THREE.Vector3(), direction = new THREE.Vector3(), patch = new THREE.Vector3()
  const warm = new THREE.Color(), cool = new THREE.Color()
  const centre = new THREE.Vector3(), toLamp = new THREE.Vector3()
  let first = true, level = 0

  function sample(camera: THREE.Camera, lights: readonly THREE.Light[], dt: number) {
    let beam: THREE.SpotLight | undefined, bounce: THREE.SpotLight | undefined
    let total = 0
    warm.setRGB(0, 0, 0)
    centre.set(0, 0, 0)
    uniforms.gunPulse.value = 0
    camera.updateWorldMatrix(true, false)
    const view = camera.matrixWorldInverse
    for (const light of lights) {
      if (!shown(light)) continue
      if (light instanceof THREE.SpotLight) {
        if (light.name === 'Body flashlight') beam = light
        if (light.name === 'Flashlight bounce') bounce = light
      } else if (light instanceof THREE.PointLight) {
        if (light.name === 'Muzzle flash') {
          uniforms.gunPulse.value = THREE.MathUtils.clamp(light.intensity / FLASHLIGHT.muzzleIntensity, 0, 1)
          continue
        }
        if (transient.test(light.name) || light.color.r <= light.color.b) continue
        light.getWorldPosition(toLamp).applyMatrix4(view)
        const weight = lampWash(light.intensity, toLamp.length(), light.distance)
        if (!weight) continue
        total += weight
        centre.addScaledVector(toLamp.normalize(), weight)
        warm.r += light.color.r * weight
        warm.g += light.color.g * weight
        warm.b += light.color.b * weight
      }
    }
    const k = first ? 1 : follow(reducedMotion ? dt * 0.35 : dt)
    uniforms.gunWarm.value.lerp(warm.multiplyScalar(1 / (1 + total)), k)
    if (centre.lengthSq() > 1e-8) uniforms.gunLamp.value.lerp(centre.normalize(), k).normalize()

    let target = 0
    if (beam && beam.intensity > 0) {
      beam.getWorldPosition(mount)
      beam.target.getWorldPosition(direction).sub(mount).normalize()
      cool.copy(beam.color)
      if (bounce) {
        bounce.getWorldPosition(patch).sub(mount)
        const distance = patch.length()
        target = spill(beam.intensity, bounce.intensity, distance, patch.normalize().dot(direction))
        // Keep the LED core cool even off old timber, tint the surround.
        cool.lerp(bounce.color, 0.36)
      } else target = 0.2 * Math.min(1, beam.intensity / FLASHLIGHT.intensity)
      uniforms.gunAxis.value.copy(direction).transformDirection(view)
    }
    level = first ? target : settle(level, target, dt, reducedMotion)
    uniforms.gunCool.value.copy(cool).multiplyScalar(level)
    first = false
  }
  return { uniforms, sample }
}

export type Incident = ReturnType<typeof createIncident>['uniforms']
