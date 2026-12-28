// Bodycam Trial (pillar 8): procedural pose for the co-op partner. Pure maths:
// joint angles in radians, offsets in metres. Local frame: +X right, +Y up,
// forward -Z. Rotations about X pitch a limb forward (negative swings the
// foot forward, as a thigh lifting toward -Z).

export const GAIT = {
  /** Metres per full left + right cycle at a walk. */
  stride: 1.45,
  thighSwing: 0.42,
  kneeBend: 0.75,
  bob: 0.032,
  sway: 0.035,
  /** Knees and hips sink into a ready stance when alert. */
  crouchKnee: 0.32,
  crouchDrop: 0.075,
  lean: 0.09,
} as const

export interface PartnerPoseInput {
  /** Distance walked, metres. */
  stride: number
  /** Ground speed, m/s. */
  speed: number
  /** Upper body yaw relative to the hips (already limited by the brain). */
  twist: number
  /** Weapon light pitch, positive up. */
  aimPitch: number
  /** 0 relaxed .. 1 contact stance. */
  alert: number
  /** Seconds, for breathing. */
  time: number
  /** 0..1 progress through a reload, or 0. */
  reload: number
  /** Seconds since the partner last fired; large when not firing. */
  sinceShot: number
}

export interface PartnerPose {
  hipY: number
  hipSway: number
  hipRoll: number
  spineLean: number
  spineTwist: number
  chestPitch: number
  headYaw: number
  headPitch: number
  thighL: number
  thighR: number
  kneeL: number
  kneeR: number
  footL: number
  footR: number
  /** Extra weapon pitch from recoil, plus the dipped reload angle. */
  gunKick: number
  /** Weapon pulled back toward the chest (reload / recoil), metres. */
  gunPull: number
  /** Support hand drop during a reload, metres. */
  supportDrop: number
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** One leg's angles for a gait phase (radians around the cycle). */
export function legAngles(phase: number, amount: number) {
  // Swing forward in the first half, plant and push back in the second.
  const thigh = -Math.sin(phase) * GAIT.thighSwing * amount
  // Knee folds most while the leg swings through (phase ~ pi/2 lead-in).
  const lift = Math.max(0, Math.sin(phase + 0.55))
  const knee = (lift * lift * GAIT.kneeBend + 0.06) * amount
  const foot = Math.cos(phase + 0.3) * 0.22 * amount
  return { thigh, knee, foot }
}

export function partnerPose(p: PartnerPoseInput): PartnerPose {
  const walk = clamp(p.speed / 1.5, 0, 1)
  const jog = clamp((p.speed - 1.6) / 1.6, 0, 1)
  const amount = walk * (1 + 0.35 * jog)
  const cycle = (p.stride / (GAIT.stride * (1 + 0.25 * jog))) * Math.PI * 2
  const l = legAngles(cycle, amount)
  const r = legAngles(cycle + Math.PI, amount)
  const alert = clamp(p.alert, 0, 1)
  const crouch = alert * (1 - 0.5 * walk)
  // Two bobs per cycle (one per footfall), lowest just after contact.
  const bob = -Math.abs(Math.sin(cycle)) * GAIT.bob * amount
  const breathe = Math.sin(p.time * 1.7) * 0.004 * (1 - walk)
  const kick = Math.exp(-p.sinceShot * 18) * 0.16
  const reloadDip = p.reload > 0 ? Math.sin(Math.PI * clamp(p.reload, 0, 1)) : 0
  return {
    hipY: bob - crouch * GAIT.crouchDrop + breathe,
    hipSway: Math.sin(cycle) * GAIT.sway * amount,
    hipRoll: Math.sin(cycle) * 0.05 * amount,
    spineLean: GAIT.lean * (0.6 + 0.4 * walk) + 0.12 * jog + 0.08 * alert,
    spineTwist: p.twist * 0.75 - Math.sin(cycle) * 0.06 * amount,
    chestPitch: clamp(p.aimPitch, -0.7, 0.45) * 0.45,
    headYaw: p.twist * 0.25,
    headPitch: clamp(p.aimPitch, -0.7, 0.45) * 0.35,
    thighL: l.thigh - crouch * GAIT.crouchKnee * 0.55,
    thighR: r.thigh - crouch * GAIT.crouchKnee * 0.55,
    kneeL: l.knee + crouch * GAIT.crouchKnee,
    kneeR: r.knee + crouch * GAIT.crouchKnee,
    footL: l.foot - crouch * GAIT.crouchKnee * 0.45,
    footR: r.foot - crouch * GAIT.crouchKnee * 0.45,
    gunKick: kick - 0.55 * reloadDip,
    gunPull: kick * 0.35 + 0.08 * reloadDip,
    supportDrop: 0.22 * Math.sin(Math.PI * clamp(p.reload * 1.6, 0, 1)) * (p.reload > 0 ? 1 : 0),
  }
}
