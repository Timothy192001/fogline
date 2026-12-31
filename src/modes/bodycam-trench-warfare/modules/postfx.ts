import * as THREE from 'three'
import { BodycamPostFX, BODYCAM_POSTFX } from '../../bodycam-trial/modules/postfx.ts'
import { Exposure, beamReturn } from '../exposure.ts'
import type { TrenchAPI } from '../registry.ts'

// Keep the Trial's depth-aware shutter and bloom chain. Tune its existing
// finish pass in linear light so the meter works before highlight clipping.
export function registerTrenchModule(api: TrenchAPI) {
  const { renderer, scene, camera, settings, reducedMotion } = api
  const fx = new BodycamPostFX(renderer, settings.quality)
  const meter = new Exposure()
  const axis = new THREE.Vector3()
  const offset = new THREE.Vector3()
  const direction = new THREE.Vector3()
  let elapsed = 0
  const grade = {
    ...BODYCAM_POSTFX,
    black: [0.005, 0.006, 0.007],
    midGain: [0.96, 1, 1.045],
    highlightGain: 0.22,
    saturation: 0.68,
    grain: settings.quality === 'low' ? 0.008 : 0.012,
    aberration: 0.004,
    aberrationPower: 2.8,
    vignetteStart: 0.34,
    vignetteStrength: 0.36,
    bloom: { ...BODYCAM_POSTFX.bloom, threshold: 0.8, neutral: 0.1 },
    smear: { ...BODYCAM_POSTFX.smear, limit: 0.006, held: [0.38, 0.78] },
  }

  api.register({
    order: 50,
    onShot() { meter.fire() },
    onUpdate(dt) { elapsed = dt },
    onRender({ lights }) {
      let reflected = 0, lamps = 0
      camera.getWorldDirection(direction)
      for (const light of lights) {
        if (!light.visible || light.intensity <= 0) continue
        if (light instanceof THREE.SpotLight && light.name === 'Body flashlight') {
          axis.subVectors(light.target.position, light.position).normalize()
          reflected = beamReturn(light.position, axis, light.intensity, light.decay)
        } else if (light instanceof THREE.PointLight && light.name !== 'Muzzle flash') {
          // A wick close to the optical axis pulls down the gain. Fade it
          // out smoothly at the periphery and ignore distant bays.
          light.getWorldPosition(offset).sub(camera.position)
          const d2 = offset.lengthSq()
          const facing = Math.max(0, offset.normalize().dot(direction))
          lamps += light.intensity * facing ** 3 / (0.35 + d2)
        }
      }
      const { gain, flash, shutter } = meter.step(elapsed, reflected, lamps, reducedMotion, direction.y)
      grade.exposure = gain
      grade.smear.shutter = shutter
      grade.bloom.strength = 0.042 + 0.055 * flash
      // The Trial reads its live controls synchronously in draw(). Limit
      // their lifetime to this one draw, including if a shader fails.
      const previous = { ...BODYCAM_POSTFX }
      try {
        Object.assign(BODYCAM_POSTFX, grade)
        fx.draw(scene, camera, reducedMotion || settings.quality === 'low' ? undefined : elapsed)
      } finally {
        Object.assign(BODYCAM_POSTFX, previous)
      }
    },
    dispose() { fx.dispose() },
  })
}
