import { BodycamPostFX, BODYCAM_POSTFX } from '../../bodycam-trial/modules/postfx.ts'
import type { TrenchAPI } from '../registry.ts'

// The Trial reads its live tuning synchronously on draw. Scope the daylight
// exposure to that call so quitting or a failed render restores every value.
export function registerTrenchModule(api: TrenchAPI) {
  const fx = new BodycamPostFX(api.renderer, api.settings.quality)
  const daylight = {
    vignetteStrength: 0.65, saturation: 0.86, midGain: [1.02, 1, 0.97],
    grain: 0.014, aberration: 0.005, highlightGain: 1.15,
    smear: { ...BODYCAM_POSTFX.smear, shutter: 1 / 120 },
  }
  let elapsed = 0, section = 1
  api.register({
    onUpdate(dt) { elapsed = dt },
    onRender(state) {
      const original = { ...BODYCAM_POSTFX }
      try {
        Object.assign(BODYCAM_POSTFX, daylight)
        fx.draw(api.scene, api.camera, api.reducedMotion || section !== state.assault.section ? 0 : elapsed)
        section = state.assault.section
      } finally { Object.assign(BODYCAM_POSTFX, original) }
    },
    dispose() { fx.dispose() },
  })
}
