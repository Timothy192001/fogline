// The camera is switched on in the hall. Until the first zombie and the partner
// have loaded there is only the radio, so nobody appears out of thin air.
// Seconds. No three import, so node can test it.
export const POWER_ON = {
  least: 0.9, // long enough to hear the radio check start
  settle: 0.15, // drawn unseen first, which gets the shader compiling out of the way
  alone: 1.6, // a loaded zombie gets no longer than this in the dark. A lurker turns at 2.2.
  most: 6, // a failed or very slow download never costs more than this
  opens: 1.1, // from the first picture to a settled exposure
} as const

export interface Present { hall: boolean; zombie: boolean; partner: boolean }

const ease = (t: number) => {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}

/** Exposure as the sensor finds its level: up from nothing, a little over,
 * and back to 1. Reduced motion only fades in. */
export function sensorGain(t: number, reduced = false): number {
  const { opens } = POWER_ON
  if (t >= opens) return 1
  if (reduced) return ease(t / opens)
  const up = ease(t / (0.4 * opens)), back = ease((t / opens - 0.4) / 0.6)
  return 1.45 * up - 0.45 * back
}

export function makePowerOn(reduced = false) {
  let time = 0, ready = 0, alone = 0
  let opened: number | undefined
  /** Black until `dark` is false. `done` once there is nothing left to do. */
  return (dt: number, { hall, zombie, partner }: Present) => {
    if (opened === undefined) {
      time += dt
      ready = hall && zombie && partner ? ready + dt : 0
      alone = zombie ? alone + dt : 0
      if ((time >= POWER_ON.least && ready >= POWER_ON.settle) || alone >= POWER_ON.alone || time >= POWER_ON.most) opened = 0
    } else opened += dt
    return {
      dark: opened === undefined,
      gain: opened === undefined ? 0 : sensorGain(opened, reduced),
      done: opened !== undefined && opened >= POWER_ON.opens,
    }
  }
}
