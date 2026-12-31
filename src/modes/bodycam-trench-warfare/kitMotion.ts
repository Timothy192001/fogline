// Stabilise motion relative to the chest. The player's position and look
// stay responsive, even when a foot stops against a wall.
import { breathe, breathPose, startBreath, startle } from '../bodycam-trial/breath.ts'
import { CHEST_CAMERA, recoilEnvelope } from '../bodycam-trial/cameraMotion.ts'

interface Gait {
  speed: number
  aiming: boolean
  sprinting: boolean
  yaw: number
}

interface Offset {
  x: number
  y: number
  z: number
  yaw: number
  pitch: number
  roll: number
}

const follow = (a: number, b: number, rate: number, dt: number) => a + (b - a) * -Math.expm1(-rate * dt)

export class KitMotion {
  private readonly lungs = startBreath()
  private readonly mount = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 }
  private mud = 0
  private run = 0
  private brace = 0
  private shotAge = Infinity
  private phase = 0

  fire(random: number) {
    this.shotAge = 0
    this.phase = random * 2 * Math.PI
    startle(this.lungs)
  }

  step(dt: number, player: Gait, inMud: boolean, reduced: boolean, trial: Offset) {
    this.mud = follow(this.mud, Number(inMud), 5, dt)
    this.run = follow(this.run, Number(player.sprinting), 6, dt)
    this.brace = follow(this.brace, Number(player.aiming), 7, dt)
    const gasp = breathe(this.lungs, player.speed * (1.08 + 0.32 * this.mud), dt)
    const breath = breathPose(this.lungs, reduced)
    const scale = reduced ? 0.16 : 1
    const steady = 1 - 0.6 * this.brace
    const ribs = steady * 0.38

    // The Trial already supplies the full stride, bank and sprung harness.
    // Filter their combined displacement once. Running tightens the straps,
    // and mud lowers the resting height gradually as the boots sink.
    const m = this.mount
    const travel = steady * (0.27 - 0.07 * this.run)
    const sink = scale * (0.024 * this.mud + 0.011 * this.run)
    m.x = follow(m.x, travel * trial.x, 14, dt)
    m.y = follow(m.y, travel * trial.y - sink, 10, dt)
    m.z = follow(m.z, travel * trial.z, 14, dt)
    m.pitch = follow(m.pitch, travel * trial.pitch - scale * 0.006 * this.run, 14, dt)
    m.yaw = follow(m.yaw, travel * trial.yaw, 18, dt)
    m.roll = follow(m.roll, travel * trial.roll, 12, dt)

    // The rifle impulse bypasses the gait filter. Sample the direction once
    // per report and preserve its attack even on a long frame.
    this.shotAge += this.shotAge === 0 ? Math.min(dt, CHEST_CAMERA.attack) : dt
    const { kick, shake } = recoilEnvelope(this.shotAge)
    const shock = reduced || !shake ? 0 : shake * Math.sin(113 * this.shotAge + this.phase)
    const twist = Math.cos(this.phase)
    const rifle = scale * kick * (1 - 0.24 * this.brace)
    const side = ribs * breath.side + 0.013 * rifle * twist
    const forward = ribs * breath.forward - 0.032 * rifle
    const c = Math.cos(player.yaw), s = Math.sin(player.yaw)
    return {
      gasp,
      x: m.x + c * side - s * forward,
      y: m.y + ribs * breath.up,
      z: m.z - s * side - c * forward,
      yaw: m.yaw + ribs * breath.yaw + 0.031 * rifle * twist + 0.044 * shock,
      pitch: m.pitch + ribs * breath.pitch + rifle * (0.101 + 0.016 * Math.sin(this.phase)) + 0.023 * shock,
      roll: m.roll + ribs * breath.roll + 0.054 * rifle * twist - 0.074 * shock,
    }
  }
}
