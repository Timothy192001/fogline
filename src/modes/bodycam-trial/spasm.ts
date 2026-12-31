// Fits that run through a zombie as it shambles or stands: a few hard jolts,
// never evenly spaced. Seconds and radians. No three import, so node can test it.
import type { Mode } from './zombieBrain.ts'

export const SPASM = {
  rise: 0.045, // a jolt peaks this long after it starts
  life: 0.6, // and is over by here
  rest: 1.1, // shortest calm between two fits
} as const

/** One jolt. Each share is -1 to 1. */
interface Jolt {
  at: number
  /** Positive arches the back, negative doubles it over. */
  arch: number
  yaw: number
  roll: number
  /** The arm that flies up, 1 for its right. */
  arm: 1 | -1
  fling: number
}

export interface Spasm {
  time: number
  /** Start of the next fit, unless it stops dead before then. */
  next: number
  /** End of the last one. */
  over: number
  jolts: Jolt[]
  /** Fades the fit out when it runs, claws or is shot. */
  weight: number
  frozen: boolean
  random: () => number
}

export function makeSpasm(random: () => number): Spasm {
  return { time: 0, next: 0.8 + 2 * random(), over: -Infinity, jolts: [], weight: 0, frozen: false, random }
}

function begin(s: Spasm) {
  const { random } = s
  let at = s.time, turn = random() < 0.5 ? 1 : -1
  s.jolts = Array.from({ length: 3 + Math.floor(4 * random()) }, () => {
    const jolt: Jolt = {
      at,
      arch: random() < 0.7 ? 0.5 + 0.5 * random() : -0.4 - 0.4 * random(),
      yaw: turn * (0.4 + 0.6 * random()),
      roll: -turn * (0.3 + 0.7 * random()),
      arm: random() < 0.5 ? 1 : -1,
      fling: 0.35 + 0.65 * random(),
    }
    at += 0.07 + 0.12 * random()
    turn = -turn
    return jolt
  })
  s.over = s.jolts.at(-1)!.at + SPASM.life
  s.next = s.over + SPASM.rest + 3.2 * random()
}

/** Call once a frame with what the zombie is doing. */
export function spasm(s: Spasm, mode: Mode, dt: number) {
  if (dt <= 0) return
  s.time += dt
  const frozen = mode === 'freeze', loose = frozen || mode === 'shamble'
  // Stopping dead brings one on. That is often the last warning before it runs.
  const stopped = frozen && !s.frozen && s.time > s.over + SPASM.rest
  if (loose && (stopped || s.time >= s.next)) begin(s)
  s.frozen = frozen
  s.weight += ((loose ? 1 : 0) - s.weight) * (1 - Math.exp(-(loose ? 24 : 16) * dt))
}

/** Snaps out, then rings once on the way back. Zero at both ends. */
export function jolt(age: number): number {
  if (age <= 0 || age >= SPASM.life) return 0
  if (age < SPASM.rise) {
    const x = age / SPASM.rise
    return x * x * (3 - 2 * x)
  }
  const t = age - SPASM.rise
  return Math.exp(-9 * t) * Math.cos(13 * t) * Math.min(1, (SPASM.life - age) / 0.1)
}

/** Where the fit has thrown the body. Each value stays within -1 to 1. */
export function spasmPose(s: Spasm) {
  let arch = 0, yaw = 0, roll = 0, left = 0, right = 0
  for (const j of s.jolts) {
    const k = s.weight * jolt(s.time - j.at)
    arch += k * j.arch
    yaw += k * j.yaw
    roll += k * j.roll
    if (j.arm > 0) right += k * j.fling
    else left += k * j.fling
  }
  // Jolts can land on top of each other. A spine only bends so far.
  return { arch: Math.tanh(arch), yaw: Math.tanh(yaw), roll: Math.tanh(roll), left: Math.tanh(left), right: Math.tanh(right) }
}
