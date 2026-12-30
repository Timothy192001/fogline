import { fitFov } from '../../engine/orient.ts'

// Metres, seconds and radians, except for Three's vertical field of view.
export const CHEST_CAMERA = {
  fov: 95,
  // For a stereographic lens the division coefficient is tan²(θ/2),
  // where θ is the ray angle from centre to corner of the source frame.
  // Cap it on wide screens so the wider source keeps the same central aim scale.
  barrel(aspect: number): number {
    const halfFov = fitFov(CHEST_CAMERA.fov, aspect) * Math.PI / 360
    const diagonal = Math.tan(halfFov) * Math.hypot(aspect, 1)
    const secant = Math.hypot(1, diagonal)
    return Math.min(0.38, (secant - 1) / (secant + 1))
  },
  strideLength: 1.8, // one left + right cycle
  walkSpeed: 1.85,
  yawFrequency: 23, // angular frequencies of critically damped springs
  pitchFrequency: 31,
  bankFrequency: 40, // the straps take about 50 ms to follow the turning chest
  maxYawLag: 0.20,
  maxPitchLag: 0.115,
  maxBank: 0.18,
  kick: 0.078,
  attack: 0.018,
  shakeTime: 0.105,
  recovery: 0.32,
  // A blow to the chest: heavier and slower than the pistol.
  blowAttack: 0.055,
  blowRecovery: 0.62,
  blowShake: 0.2,
  shove: 0.085,
} as const

const C = CHEST_CAMERA
const tau = 2 * Math.PI

/** Local X is right. The shoulders change sides once per stride, with a
 * sharper dip on each footfall and a slight delay as the harness rolls. */
export function walkBob(distance: number, speed: number) {
  const p = tau * (distance / C.strideLength)
  const a = Math.min(1.45, Math.max(0, speed / C.walkSpeed) ** 0.8)
  const step = Math.sin(2 * p)
  return {
    side: a * 0.061 * Math.sin(p),
    up: a * 0.043 * (step + 0.18 * Math.cos(4 * p)),
    forward: a * 0.016 * Math.cos(2 * p),
    roll: -a * 0.041 * Math.sin(p - 0.34),
    pitch: a * 0.021 * Math.sin(2 * p - 0.53),
    yaw: a * 0.015 * Math.cos(p + 0.45),
  }
}

export interface Spring {
  target: number
  /** Position relative to target, and absolute velocity. */
  offset: number
  velocity: number
}

/** Exact solution of x'' + 2w x' + w²(x - target) = 0. Interpolate look
 * input over the frame so a steady pan has the same lag at 30 and 144 Hz.
 * Work relative to the shortest arc, including on crossing +/- pi. */
export function turnSpring(s: Spring, target: number, dt: number, w: number): Spring {
  if (dt <= 0) return s
  return follow(s, target, dt, w, shortArc(target - s.target) / dt)
}

const shortArc = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))

function follow(s: Spring, target: number, dt: number, w: number, rate: number): Spring {
  const decay = Math.exp(-w * dt)
  const b = s.velocity + rate + w * s.offset
  return {
    target,
    offset: (s.offset + b * dt) * decay + 2 * rate / w * Math.expm1(-w * dt),
    velocity: (s.velocity - w * b * dt) * decay + rate * (1 - decay),
  }
}

/** Normalised kick and high-frequency impact. Fast attack, slower spring
 * return. End both with zero slope so retiring one cannot pop the view. */
function impact(age: number, rise: number, recovery: number, shakeTime: number) {
  if (age < 0 || age >= recovery) return { kick: 0, shake: 0 }
  const attack = Math.min(1, age / rise)
  const t = Math.max(0, (age - rise) / (recovery - rise))
  const kick = attack * (2 - attack) * (1 + 5 * t) * (1 - t) ** 5
  const shake = Math.max(0, 1 - age / shakeTime) ** 2
  return { kick, shake }
}
export const recoilEnvelope = (age: number) => impact(age, C.attack, C.recovery, C.shakeTime)
export const blowEnvelope = (age: number) => impact(age, C.blowAttack, C.blowRecovery, C.blowShake)

export interface CameraInput {
  yaw: number
  pitch: number
  speed: number
  stride: number
}

export interface CameraMotion {
  yaw: Spring
  bank: Spring
  pitch: Spring
  speed: number
  shots: { age: number; phase: number }[]
  blows: Blow[]
}

/** (x, z) is the unit way along the floor that a blow drives the wearer.
 * `across` is 1 when the hand travels to its owner's left, -1 to the right. */
export interface Blow { age: number; x: number; z: number; across: number }

export function startCamera(input: CameraInput): CameraMotion {
  return {
    yaw: { target: input.yaw, offset: 0, velocity: 0 },
    bank: { target: 0, offset: 0, velocity: 0 },
    pitch: { target: input.pitch, offset: 0, velocity: 0 },
    speed: input.speed,
    shots: [],
    blows: [],
  }
}

/** Accepted shots only. Keep overlapping returns during rapid fire. */
export function fireCamera(motion: CameraMotion, shotNumber: number): CameraMotion {
  const shot = { age: 0, phase: shotNumber * 2.39996 }
  return { ...motion, shots: [...motion.shots.slice(-2), shot] }
}

/** Two zombies can land together, so the last few blows overlap too. */
export function strikeCamera(motion: CameraMotion, x: number, z: number, across: number): CameraMotion {
  return { ...motion, blows: [...motion.blows.slice(-2), { age: 0, x, z, across }] }
}

/** A flick can reverse the yaw spring fast enough to throw the harness
 * from one bank limit to the other in a single frame. Let the mount follow
 * the bounded lean. Sample the yaw arc within long frames so the straps
 * feel the same push at phone and desktop refresh rates. */
function turnBank(m: CameraMotion, yaw: Spring, rate: number, dt: number): Spring {
  // The host caps frames at 75 ms (18 samples). Bound work on longer gaps too.
  const steps = Math.min(32, Math.ceil(dt * 240))
  const step = dt / steps
  let bank = m.bank
  for (let i = 1; i <= steps; i++) {
    const t = i * step
    const turn = i === steps ? yaw : follow(m.yaw, m.yaw.target + rate * t, t, C.yawFrequency, rate)
    const lean = Math.tanh(turn.velocity * 0.42)
    bank = follow(bank, lean, step, C.bankFrequency, (lean - bank.target) / step)
  }
  return bank
}

export function advanceCamera(m: CameraMotion, player: CameraInput, dt: number): CameraMotion {
  if (dt <= 0) return m
  const rate = shortArc(player.yaw - m.yaw.target) / dt
  const yaw = follow(m.yaw, player.yaw, dt, C.yawFrequency, rate)
  return {
    yaw,
    bank: turnBank(m, yaw, rate, dt),
    pitch: turnSpring(m.pitch, player.pitch, dt, C.pitchFrequency),
    speed: m.speed + (player.speed - m.speed) * (1 - Math.exp(-18 * dt)),
    // A long frame must still show the first impact.
    shots: m.shots.length ? m.shots.map(({ age, phase }) => ({
      age: age === 0 ? Math.min(dt, C.attack) : age + dt, phase,
    })).filter(shot => shot.age < C.recovery) : m.shots,
    blows: m.blows.length ? m.blows.map(blow => ({
      ...blow, age: blow.age === 0 ? Math.min(dt, C.blowAttack) : blow.age + dt,
    })).filter(blow => blow.age < C.blowRecovery) : m.blows,
  }
}

/** Offsets relative to the host's chest anchor, angles absolute (YXZ).
 * Keep simulation input free of feedback from the spring, steps and recoil. */
export function cameraPose(m: CameraMotion, stride: number, reducedMotion: boolean) {
  const bob = walkBob(stride, m.speed)
  const amount = reducedMotion ? 0.16 : 1
  // Feed through some input directly and bound the separation on flicks.
  const yaw = m.yaw.target + amount * C.maxYawLag * Math.tanh(0.78 * m.yaw.offset / C.maxYawLag)
  const pitch = m.pitch.target + amount * C.maxPitchLag * Math.tanh(0.68 * m.pitch.offset / C.maxPitchLag)
  const bank = m.bank.target + m.bank.offset
  let kick = 0, shakeYaw = 0, shakePitch = 0, shakeRoll = 0
  for (const { age, phase } of m.shots) {
    const e = recoilEnvelope(age)
    kick += e.kick
    const shock = e.shake * (reducedMotion ? 0.06 : 1)
    shakeYaw += 0.036 * shock * Math.sin(149 * age + phase)
    shakePitch += 0.031 * shock * Math.sin(185 * age)
    shakeRoll += 0.064 * shock * Math.cos(117 * age + phase)
  }
  // Shoved off the blow, chin down if it came from in front, and wrenched
  // round after the hand. Aim goes with the view until the feet are set.
  let shoveX = 0, shoveZ = 0, duck = 0, wrench = 0
  for (const { age, x, z, across } of m.blows) {
    const e = blowEnvelope(age)
    const back = x * Math.sin(yaw) + z * Math.cos(yaw) // 1 is straight back
    shoveX += x * e.kick
    shoveZ += z * e.kick
    duck -= back * e.kick
    wrench -= across * back * e.kick
    const shock = e.shake * (reducedMotion ? 0.06 : 1)
    shakeYaw += 0.03 * shock * Math.sin(83 * age)
    shakePitch += 0.034 * shock * Math.sin(97 * age)
    shakeRoll += 0.05 * shock * Math.sin(71 * age)
  }
  const side = amount * (bob.side - 0.052 * bank)
  const forward = amount * (bob.forward - 0.027 * kick)
  const cos = Math.cos(yaw), sin = Math.sin(yaw)
  return {
    x: side * cos - forward * sin + amount * C.shove * shoveX,
    y: amount * (bob.up + 0.012 * kick - 0.02 * Math.abs(duck)),
    z: -side * sin - forward * cos + amount * C.shove * shoveZ,
    yaw: yaw + amount * (bob.yaw + 0.15 * wrench) + shakeYaw,
    pitch: Math.max(-1.54, Math.min(1.54, pitch + amount * (bob.pitch + C.kick * kick + 0.08 * duck) + shakePitch)),
    roll: amount * (bob.roll + C.maxBank * bank + 0.17 * wrench) + shakeRoll,
  }
}

/** Forward counterpart to the shader's inverse sampling warp. Apply to
 * projected NDC before placing screen-space trackers (x and y in -1..1). */
export function barrelNdc(x: number, y: number, aspect: number) {
  const r2 = ((x * aspect) ** 2 + y * y) / (aspect ** 2 + 1)
  const k = C.barrel(aspect)
  const scale = 2 / (1 - k + Math.sqrt((1 - k) ** 2 + 4 * k * r2))
  return { x: x * scale, y: y * scale }
}
