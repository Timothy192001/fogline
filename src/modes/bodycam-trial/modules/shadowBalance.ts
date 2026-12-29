import { BODYCAM_POSTFX } from '../postfx.ts'
import type { BodycamAPI } from '../registry.ts'

export function registerBodycamModule(api: Pick<BodycamAPI, 'register'>): void {
  const fx = BODYCAM_POSTFX
  let original: Pick<typeof fx, 'black' | 'midGain'> | undefined

  api.register({
    onInit() {
      if (original) return
      // The finish pass reads both arrays live. Keep the caller's arrays intact
      // and give each session its own working values, including for live tuning.
      original = { black: fx.black, midGain: fx.midGain }

      // Linear light. Keep unlit corners neutral at about 7/255 in sRGB.
      // Bias lit plaster towards olive where the gain still has weight.
      // The shader fades it to unity by 0.48 luma for the beam and bulbs.
      fx.black = [0.002, 0.002, 0.002]
      fx.midGain = [0.96, 1.045, 0.86]
    },
    dispose() {
      if (!original) return
      fx.black = original.black
      fx.midGain = original.midGain
      original = undefined
    },
  })
}
