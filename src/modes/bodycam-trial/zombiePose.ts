import type { Limb } from './zombieHit.ts'

/** Closed form of the hit spring (stiffness 170, damping 13). Start with
 * displacement and outward velocity, then recoil slightly past neutral.
 * Sample before advancing the clock so even a long frame sees the hit. */
export function flinchPose(age: number, limb?: Limb) {
  const w = Math.sqrt(170 - 6.5 ** 2)
  const k = Math.exp(-6.5 * age) * (Math.cos(w * age) + 1.2 * Math.sin(w * age) / w)
  const arm = limb?.startsWith('arm')
  const leg = limb?.startsWith('leg')
  return {
    recoil: k * (arm ? 0.22 : leg ? 0.1 : 0.65),
    twist: k * (limb ? 0.35 : 0.62),
    lag: -k * (limb ? 0.14 : 0.48),
    pitch: leg ? k * 0.32 : 0,
    kick: arm ? k * 0.85 : 0,
    knee: leg ? Math.max(0, k) * 0.65 : 0,
  }
}
