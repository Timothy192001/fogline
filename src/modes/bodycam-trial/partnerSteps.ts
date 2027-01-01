import type { Vector3 } from 'three'
import { strideFor } from '../../engine/gait.ts'

export interface PartnerStep { at: Vector3; speed: number }

/** The partner's ankle bottoms out near 9 cm walking
 * and 12 cm jogging. Require a clear lift before counting another landing,
 * even as the mixer blends between clips. Ignore standing turns. */
export function makePartnerSteps() {
  const lifted = [false, false]
  let last = -Infinity
  return (foot: number, height: number, moving: boolean, time: number): boolean => {
    if (!moving) lifted[foot] = false
    else if (height >= 0.19) lifted[foot] = true
    else if (lifted[foot] && height <= 0.15) {
      lifted[foot] = false
      // Blending out of a jog can bring both ankles down together.
      // Even the fastest catch-up jog takes ~0.38 s between steps.
      if (time - last < 0.2) return false
      last = time
      return true
    }
    return false
  }
}

export const PARTNER_BOOTS = ['partnerWalk', 'partnerJog'] as const

/** Leave each sound on the tile where the ankle landed, even as the
 * partner passes the camera. Use the same gait switch as the animation. */
export function listenForPartnerSteps(signal: AbortSignal,
  playAt: (at: Vector3, sound: string, mix: { volume: number; echo: number }) => void) {
  window.addEventListener('bodycam:partner-step', event => {
    const { at, speed } = (event as CustomEvent<PartnerStep>).detail
    const stride = strideFor(speed)
    if (!stride) return
    const pace = Math.min(1, speed / 4.15)
    playAt(at, stride.clip === 'Walk_Loop' ? 'partnerWalk' : 'partnerJog', { volume: 0.32 + 0.43 * pace, echo: 0.55 })
  }, { signal })
}
