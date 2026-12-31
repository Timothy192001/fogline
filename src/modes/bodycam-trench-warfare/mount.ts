// The mount absorbs footfalls and changes of pace. Filter only displacement
// from the chest so walking into cover never pulls the view through a wall.
import { addPose, approach, mixPose, pose, type Pose } from '../../shared/arsenal/handling.ts'
import { CHEST_CAMERA, advanceCamera, blowEnvelope, cameraPose, fireCamera, startCamera } from '../bodycam-trial/cameraMotion.ts'
import { HOLD } from './hold.ts'

const rest = { yaw: 0, pitch: 0, speed: 0, stride: 0 }

export class TrenchMount {
  private readonly travel = pose()
  private readonly out = pose()
  private lastYaw?: number
  private lastPitch?: number
  private brace = 0
  private recoil = startCamera(rest)
  private blastAge = Infinity
  private blastStrength = 0
  private bearing = 0

  // The Trial uses speed for footfall amplitude and distance for phase.
  // Limit only the amplitude before the Trial adds turn lag and harness
  // motion. A soft ceiling avoids a jump at the walk/run threshold.
  gaitSpeed(speed: number, aiming: boolean, dt: number) {
    this.brace = approach(this.brace, Number(aiming), aiming ? HOLD.raise : HOLD.lower, dt)
    const walk = CHEST_CAMERA.walkSpeed
    const pace = 0.65 * walk * Math.tanh(speed / walk)
    return pace * (1 - HOLD.steadyWalk * this.brace)
  }

  fire(round: number) {
    this.recoil = fireCamera(this.recoil, round)
  }

  blast(bearing: number, distance: number, strength: number) {
    this.blastAge = 0
    this.bearing = bearing
    // The guns across the field arrive as a low thump. Reserve the hard
    // pressure wave for a shell actually landing beside the trench.
    this.blastStrength = strength / (1 + Math.max(0, distance) / 90)
  }

  step(raw: Pose, yaw: number, pitch: number, time: number, dt: number, reduced: boolean): Pose {
    // Filter angles in the new look frame. Filtering only the lag would
    // cause a flick to snap ahead, then drift backwards as the lag catches up.
    const t = this.travel
    const dy = (this.lastYaw ?? yaw) - yaw
    t.yaw += Math.atan2(Math.sin(dy), Math.cos(dy))
    t.pitch += (this.lastPitch ?? pitch) - pitch
    this.lastYaw = yaw
    this.lastPitch = pitch
    const k = reduced ? 1 : -Math.expm1(-45 * dt)
    const pan = t.yaw + (raw.yaw * 0.4 - t.yaw) * k
    const tilt = t.pitch + (raw.pitch * 0.33 - t.pitch) * k
    mixPose(t, t, raw, -Math.expm1(-16 * dt))
    t.yaw = pan
    t.pitch = tilt
    const out = this.out
    const breath = reduced ? 0 : Math.sin(time * 2 * Math.PI / 4.1) * (1 - HOLD.steadyBreath * this.brace)
    out.x = t.x * 0.32
    out.z = t.z * 0.32
    out.y = t.y * 0.3 + breath * 0.0018
    out.pitch = t.pitch + breath * 0.0013
    out.yaw = t.yaw
    out.roll = t.roll * 0.26

    // Sample the trial's shot independently of the gait filter. Even the
    // first frame after a hitch gets the full impulse.
    if (this.recoil.shots.length) {
      this.recoil = advanceCamera(this.recoil, rest, dt)
      const kick = cameraPose(this.recoil, 0, reduced)
      // The resting camera faces -Z. Rotate the recoil back into world space.
      kick.x = kick.z * Math.sin(yaw)
      kick.z *= Math.cos(yaw)
      addPose(out, kick)
    }
    if (this.blastAge < CHEST_CAMERA.blowRecovery) {
      this.blastAge += dt
      const { kick, shake } = blowEnvelope(this.blastAge)
      const force = this.blastStrength * (reduced ? 0.1 : 1)
      out.y -= 0.026 * force * kick
      out.pitch += force * (0.043 * kick + 0.031 * shake * Math.sin(97 * this.blastAge))
      out.roll += force * (0.052 * kick * Math.sin(this.bearing + yaw) + 0.03 * shake * Math.sin(71 * this.blastAge))
    }
    return out
  }
}
