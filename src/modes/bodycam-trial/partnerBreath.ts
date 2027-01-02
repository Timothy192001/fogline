import type { Object3D } from 'three'

export interface PartnerBreath { head: Object3D; effort: number }

/** Only the stronger exhales carry across the hall. Build up over several
 * jogging strides, then let the partner catch their breath after stopping. */
export function makePartnerBreath() {
  let effort = 0, wait = 0
  return (dt: number, jogging: boolean, speaking = 0): number => {
    if (speaking > 0) wait = Math.max(wait, speaking + 0.2)
    if (dt <= 0) return 0
    const target = jogging ? 1 : 0
    effort += (target - effort) * (1 - Math.exp(-dt / (jogging ? 2 : 3.5)))
    if (effort < 0.3) {
      wait = Math.max(0, wait - dt)
      return 0
    }
    wait -= dt
    if (wait > 0) return 0
    // Carry fractional frames into the next interval during a sustained run.
    wait += 1.95 - 0.8 * effort
    return effort
  }
}
