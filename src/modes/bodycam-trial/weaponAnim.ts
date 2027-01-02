// Pure animation for the Bodycam Trial's low-held pistol: no three, no page.
// The weapon module (modules/weapon.ts) turns one WeaponFrame per frame into
// transforms on the procedural hands and pistol in weaponModel.ts.
//
// Units: metres, seconds, radians. Camera space is three's: +X right, +Y up,
// looking down -Z. A pose's roll is about the view axis, positive turns the top
// of the slide to the left (inward for a right-handed shooter). Gun space has
// its origin at the top of the grip, where the web of the firing hand sits,
// the bore running along -Z above it.

export interface Pose { x: number; y: number; z: number; pitch: number; yaw: number; roll: number }

export const pose = (x = 0, y = 0, z = 0, pitch = 0, yaw = 0, roll = 0): Pose => ({ x, y, z, pitch, yaw, roll })
const KEYS = ['x', 'y', 'z', 'pitch', 'yaw', 'roll'] as const

export function copyPose(out: Pose, a: Pose): Pose {
  for (const k of KEYS) out[k] = a[k]
  return out
}
/** out += a * k */
export function addPose(out: Pose, a: Pose, k = 1): Pose {
  for (const k2 of KEYS) out[k2] += a[k2] * k
  return out
}
/** out = a + (b - a) * t (out may be a) */
export function mixPose(out: Pose, a: Pose, b: Pose, t: number): Pose {
  for (const k of KEYS) out[k] = a[k] + (b[k] - a[k]) * t
  return out
}

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
/** 0 at a, 1 at b, smooth between (a may be greater than b). */
export function smooth(a: number, b: number, v: number): number {
  const t = clamp01((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export const easeOutCubic = (t: number) => 1 - (1 - clamp01(t)) ** 3
export const easeInQuad = (t: number) => clamp01(t) ** 2

/** Frame-rate independent approach toward a target at `rate` per second. */
export function approach(current: number, target: number, rate: number, dt: number): number {
  return target + (current - target) * Math.exp(-rate * dt)
}

/** Small deterministic generator for shot-to-shot variation (tests stay repeatable). */
export function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---------------------------------------------------------------- tuning

export const WEAPON = {
  /** Field of view the stances were framed at, and the grip's distance from the
   * lens there. Wider lenses bring the gun closer so it keeps its size on screen. */
  refFov: 68,
  depth: 0.33,
  /** Seconds the arms stay punched out after a shot before relaxing low again. */
  extendHold: 0.85,
  /** Approach rates (1/s) into and out of each stance. */
  raise: 16,
  relax: 4.2,
  lowerIn: 5.5,
  lowerOut: 9,
  /** Above this ground speed the shooter drops the muzzle into a low ready. */
  sprintSpeed: 2.6,
  /** One left + right cycle, matching the chest camera's stride. */
  strideLength: 1.8,
  walkSpeed: 1.85,
  /** Slide travel (m) at full recoil and with the slide locked open. */
  slideTravel: 0.027,
  slideLock: 0.9,
  /** Seconds: slide reaches the rear, then runs home. */
  slideBack: 0.011,
  slideHome: 0.048,
  trigger: 0.075,
  /** Flash: a frame at full size, then gone within ~3 frames. */
  flashHold: 0.017,
  flashFade: 0.035,
  /** The flash lighting the gloves lasts slightly longer than the sprite. */
  glowFade: 0.075,
} as const

/** Where the top of the grip sits on screen (normalised device coordinates,
 * -1 at the bottom), its distance as a multiple of WEAPON.depth, and its angles. */
export interface Stance { ndcX: number; ndcY: number; depth: number; pitch: number; yaw: number; roll: number }

export const STANCES = {
  /** Compressed point-shooting: hands low in the lower middle, wrists locked,
   * slide canted inward, the light doing the aiming. */
  ready: { ndcX: 0.06, ndcY: -0.44, depth: 1, pitch: 0.05, yaw: 0.05, roll: 0.17 },
  /** Punched out at chest height while shooting. Still well under the eye line. */
  extend: { ndcX: 0.03, ndcY: -0.3, depth: 1.14, pitch: 0.02, yaw: 0.025, roll: 0.11 },
  /** Low ready while running: muzzle dropped, gun tucked toward the chest. */
  lowered: { ndcX: -0.06, ndcY: -0.95, depth: 0.9, pitch: -0.5, yaw: 0.3, roll: 0.42 },
  /** Turned up and toward the support hand so the magwell meets the fresh magazine. */
  reload: { ndcX: -0.04, ndcY: -0.42, depth: 0.85, pitch: 0.34, yaw: -0.22, roll: -0.5 },
} as const satisfies Record<string, Stance>

/** Camera-space position of a point shown at (ndcX, ndcY), at `depth` metres
 * from the lens along the view axis (three's vertical fov, in degrees). */
export function viewPoint(ndcX: number, ndcY: number, depth: number, fovDeg: number, aspect: number) {
  const t = Math.tan((fovDeg * Math.PI) / 360)
  return { x: ndcX * depth * t * aspect, y: ndcY * depth * t, z: -depth }
}

/** Distance that keeps the gun the same size on screen as at the reference lens. */
export function framedDepth(fovDeg: number, base: number = WEAPON.depth): number {
  const ref = Math.tan((WEAPON.refFov * Math.PI) / 360)
  const now = Math.tan((Math.min(150, Math.max(10, fovDeg)) * Math.PI) / 360)
  return (base * ref) / now
}

/** Turn a stance into a camera-space pose. Very wide or tall screens keep the
 * hands near the middle: horizontal offsets are framed against a 16:9 width. */
export function stancePose(s: Stance, fovDeg: number, aspect: number, out: Pose = pose()): Pose {
  const d = framedDepth(fovDeg) * s.depth
  const p = viewPoint(s.ndcX * Math.min(1, 1.78 / Math.max(0.3, aspect)), s.ndcY, d, fovDeg, aspect)
  out.x = p.x; out.y = p.y; out.z = p.z
  out.pitch = s.pitch; out.yaw = s.yaw; out.roll = s.roll
  return out
}

// ---------------------------------------------------------------- springs

/** Damped spring toward zero, integrated in fixed substeps so it behaves the
 * same at 30 and 144 Hz. Impulses go into velocity. */
export class Spring {
  x = 0
  v = 0
  omega: number
  zeta: number
  constructor(omega: number, zeta: number) {
    this.omega = omega
    this.zeta = zeta
  }
  kick(v: number): void { this.v += v }
  step(dt: number, target = 0): number {
    const h = 1 / 480
    let left = Math.min(dt, 0.25)
    while (left > 1e-9) {
      const s = Math.min(h, left)
      const a = -this.omega * this.omega * (this.x - target) - 2 * this.zeta * this.omega * this.v
      this.v += a * s
      this.x += this.v * s
      left -= s
    }
    return this.x
  }
  reset(): void { this.x = this.v = 0 }
}

/** The pistol's kick against locked wrists: the muzzle flips, the gun drives
 * back into the hands and comes home with a little overshoot. Each channel
 * peaks inside ~45 ms and settles within a quarter second. */
export const RECOIL = {
  flip: 4.9, // rad/s muzzle-up impulse
  back: 1.35, // m/s into the hands
  rise: 0.42,
  roll: 1.6, // random sign
  yaw: 0.9,
  omega: 29,
  zeta: 0.56,
  /** Rotation is softened when the arms are punched out (more lock). */
  extendedFlip: 0.8,
} as const

export class Recoil {
  pitch = new Spring(RECOIL.omega, RECOIL.zeta)
  yaw = new Spring(RECOIL.omega * 0.9, RECOIL.zeta)
  roll = new Spring(RECOIL.omega * 0.85, RECOIL.zeta * 0.9)
  z = new Spring(RECOIL.omega * 1.15, RECOIL.zeta * 1.1)
  y = new Spring(RECOIL.omega, RECOIL.zeta)
  fire(random: () => number, scale = 1): void {
    const r = () => random() * 2 - 1
    this.pitch.kick(RECOIL.flip * scale * (0.9 + 0.2 * random()))
    this.z.kick(RECOIL.back * (0.9 + 0.2 * random()))
    this.y.kick(RECOIL.rise * scale)
    this.roll.kick(RECOIL.roll * scale * r())
    this.yaw.kick(RECOIL.yaw * scale * r())
  }
  step(dt: number, out: Pose): Pose {
    out.pitch = this.pitch.step(dt)
    out.yaw = this.yaw.step(dt)
    out.roll = this.roll.step(dt)
    out.z = this.z.step(dt)
    out.y = this.y.step(dt)
    out.x = 0
    return out
  }
}

// ---------------------------------------------------------------- per-shot curves

/** Slide position, 0 = in battery, 1 = full travel. Locked open after the last round. */
export function slideCycle(sinceShot: number, locked: boolean): number {
  if (sinceShot < 0) return locked ? WEAPON.slideLock : 0
  if (sinceShot < WEAPON.slideBack) return Math.sin((sinceShot / WEAPON.slideBack) * Math.PI * 0.5)
  const home = (sinceShot - WEAPON.slideBack) / WEAPON.slideHome
  if (locked) return WEAPON.slideLock + (1 - WEAPON.slideLock) * (1 - easeOutCubic(home * 2))
  return 1 - easeOutCubic(home)
}

/** Index finger on the trigger: pressed at the shot, resets in ~75 ms. */
export function triggerPull(sinceShot: number): number {
  if (sinceShot < 0 || sinceShot > WEAPON.trigger) return 0
  return 1 - smooth(0.01, WEAPON.trigger, sinceShot)
}

/** Muzzle flash sprite opacity. */
export function flashCurve(sinceShot: number): number {
  if (sinceShot < 0) return 0
  if (sinceShot < WEAPON.flashHold) return 1
  return Math.max(0, 1 - (sinceShot - WEAPON.flashHold) / WEAPON.flashFade) ** 2
}

/** How strongly the flash lights the gloves and steel. */
export function glowCurve(sinceShot: number): number {
  if (sinceShot < 0 || sinceShot > WEAPON.glowFade) return 0
  return (1 - sinceShot / WEAPON.glowFade) ** 2
}

// ---------------------------------------------------------------- sway

/** Breathing: a slow rise and settle with a little wander. */
export function breathSway(t: number, out: Pose): Pose {
  const b = Math.sin((t * Math.PI * 2) / 4.1)
  const w = Math.sin((t * Math.PI * 2) / 7.3 + 1.1)
  const tremor = Math.sin(t * 9.7) * Math.sin(t * 3.1 + 0.6)
  out.x = 0.0014 * w + 0.00025 * tremor
  out.y = 0.0021 * b
  out.z = 0.0008 * b
  out.pitch = -0.0075 * b + 0.0008 * tremor
  out.yaw = 0.0055 * w
  out.roll = 0.004 * Math.sin((t * Math.PI * 2) / 5.6)
  return out
}

/** Walking: the arms lag the shoulders, so the gun swings across on each step,
 * drops on each footfall and rolls into the planted foot. `amount` is 0 when
 * still, 1 at a walk and up to ~1.6 at a run. */
export function walkSway(stride: number, amount: number, out: Pose): Pose {
  const p = (Math.PI * 2 * stride) / WEAPON.strideLength
  const footfall = Math.sin(2 * p - 0.4)
  out.x = amount * 0.0085 * Math.sin(p - 0.5)
  out.y = amount * (0.0055 * footfall - 0.0022 * Math.cos(4 * p))
  out.z = amount * 0.004 * Math.cos(2 * p)
  out.pitch = amount * 0.02 * Math.sin(2 * p - 0.9)
  out.yaw = amount * 0.016 * Math.sin(p - 0.2)
  out.roll = amount * 0.028 * Math.sin(p - 0.7)
  return out
}

/** The arms trail the chest when turning: the gun slides against the turn and
 * rolls, then catches up. Input is the look angle; output is a pose offset. */
export class LookLag {
  private yaw = new Spring(15, 0.7)
  private pitch = new Spring(17, 0.75)
  private lastYaw = NaN
  private lastPitch = NaN
  step(dt: number, yaw: number, pitch: number, out: Pose): Pose {
    if (dt <= 0 || Number.isNaN(this.lastYaw)) {
      this.lastYaw = yaw; this.lastPitch = pitch
      return copyPose(out, ZERO)
    }
    const dy = Math.atan2(Math.sin(yaw - this.lastYaw), Math.cos(yaw - this.lastYaw))
    const dp = pitch - this.lastPitch
    this.lastYaw = yaw; this.lastPitch = pitch
    const cap = (v: number, m: number) => Math.max(-m, Math.min(m, v))
    // Target lag proportional to angular rate, capped so a flick can't throw the gun off screen.
    const ly = this.yaw.step(dt, cap(dy / dt, 7) * 0.012)
    const lp = this.pitch.step(dt, cap(dp / dt, 6) * 0.01)
    // Turning left (yaw rising) leaves the gun to the right, pointing right of the view.
    out.x = ly * 0.42
    out.y = -lp * 0.38
    out.z = 0
    out.yaw = -ly * 0.9
    out.pitch = -lp * 0.9
    out.roll = -ly * 1.6
    return out
  }
}
const ZERO = pose()

// ---------------------------------------------------------------- keyframe tracks

/** A key: normalised time, values, and whether motion stops dead there (a contact). */
export interface Key { u: number; v: readonly number[]; stop?: boolean }

/** Cubic Hermite through the keys with averaged slopes (smooth through passes,
 * eased into `stop` keys and the ends). Clamps outside the first/last key. */
export function sampleTrack(keys: readonly Key[], u: number, out: number[] = []): number[] {
  const n = keys[0].v.length
  out.length = n
  if (u <= keys[0].u) { for (let i = 0; i < n; i++) out[i] = keys[0].v[i]; return out }
  const last = keys[keys.length - 1]
  if (u >= last.u) { for (let i = 0; i < n; i++) out[i] = last.v[i]; return out }
  let j = 0
  while (keys[j + 1].u < u) j++
  const a = keys[j], b = keys[j + 1], span = b.u - a.u
  const t = (u - a.u) / span, t2 = t * t, t3 = t2 * t
  const h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2
  const slope = (k: number, i: number) => {
    const key = keys[k]
    if (key.stop || k === 0 || k === keys.length - 1) return 0
    const p = keys[k - 1], q = keys[k + 1]
    const s1 = (key.v[i] - p.v[i]) / (key.u - p.u), s2 = (q.v[i] - key.v[i]) / (q.u - key.u)
    // Flat at turning points so a hand never overshoots a key it reverses at.
    return s1 * s2 <= 0 ? 0 : (s1 + s2) / 2
  }
  for (let i = 0; i < n; i++) {
    out[i] = h00 * a.v[i] + h10 * span * slope(j, i) + h01 * b.v[i] + h11 * span * slope(j + 1, i)
  }
  return out
}

// ---------------------------------------------------------------- reload

/** Gun-space geometry the choreography is written against (weaponModel.ts builds to it). */
export const GRIP = {
  /** Grip rake: the bottom of the grip sits behind the top. */
  angle: 0.3,
  /** Distance from the top of the grip to the magazine well's mouth. */
  length: 0.108,
} as const

/** Unit vector down the grip (magazine insertion axis, pointing out of the well). */
export const gripAxis = () => ({ x: 0, y: -Math.cos(GRIP.angle), z: Math.sin(GRIP.angle) })

/** Empty reload beats, as fractions of the host timer. Leave time to rack. */
export const RELOAD = {
  tiltIn: [0, 0.15],
  peel: 0.05,
  release: 0.1,
  pouch: 0.27,
  align: 0.43,
  seat: 0.55,
  grab: 0.66,
  rack: 0.72,
  regrip: 0.86,
  tiltOut: [0.8, 1],
} as const

/** With a round chambered, use the extra time for the magazine exchange.
 * The catch and seat line up with the vest mic and chest camera. */
export const TACTICAL = {
  release: 0.16, pouch: 0.34, align: 0.55, seat: 0.7, regrip: 0.84, tiltOut: [0.74, 1],
} as const

// The firing glove has to fit inside the guard. Lengths of the three
// segments, from knuckle to pad. Angles below are absolute in gun space.
export const TRIGGER_FINGER = {
  lengths: [0.034, 0.022, 0.017], radius: 0.0075,
  y: -0.015, z: -0.020, triggerZ: -0.0465,
} as const

// Withdraw sideways before straightening, then rest along the frame.
// Each key is knuckle X, three headings around Y, then tilt up.
const INDEX_CLEAR: Key[] = [
  { u: 0, v: [0.023, -0.17, 1.573, 1.59, 0] },
  { u: 0.22, v: [0.030, -0.39, 1.44, 1.59, 0] },
  { u: 0.42, v: [0.033, -0.68, 1.2, 1.36, 0] },
  { u: 0.6, v: [0.033, -0.68, 0.9, 1.2, 0.04] },
  { u: 1, v: [0.023, -0.22, 0.16, 0.21, 0.2] },
]

export function triggerFinger(pull: number, weapon: Pick<WeaponState, 'reloadTime' | 'reloadRemaining'>, out: number[] = []) {
  const u = weapon.reloadRemaining > 0 && weapon.reloadTime > 0 ? 1 - weapon.reloadRemaining / weapon.reloadTime : 0
  const clear = smooth(0, RELOAD.tiltIn[1], u) * (1 - smooth(RELOAD.regrip, 1, u))
  sampleTrack(INDEX_CLEAR, clear, out)
  // A reload can start during trigger reset. Only follow the blade
  // while the pad is still inside the guard.
  const press = pull * (1 - smooth(0, 0.22, clear))
  out[1] -= 0.2 * press
  out[2] += (0.05 - 0.028 * press) * press
  out[3] += 0.09 * press
  return out
}

/** Left hand pose in gun space: x, y, z, pitch, yaw, roll, finger curl (0 open, 1 fist), thumb curl. */
export type HandPose = [number, number, number, number, number, number, number, number]

/** Support grip: palm against the firing hand's fingers on the left of the grip,
 * thumb forward along the frame under the slide. */
export const SUPPORT: HandPose = [-0.04, -0.024, 0.04, -0.2, -0.3, 1.5, 0.8, 0.1]

const R = RELOAD, T = TACTICAL
/** Where the free hand goes (gun space). Hand rotations are XYZ Euler on a hand
 * whose fingers point -Z with the palm down: roll +pi/2 turns the left palm
 * onto the grip, yaw -pi/2 lays it across the top of the slide. */
const reach = (pouch: number): Key[] => [
  { u: 0, v: SUPPORT },
  { u: R.peel, v: SUPPORT },
  { u: 0.12, v: [-0.09, -0.08, 0.08, 0.1, -0.2, 1.3, 0.35, 0.2] },
  { u: 0.2, v: [-0.13, -0.22, 0.14, 0.4, -0.1, 1.0, 0.45, 0.3] },
  { u: pouch, v: [-0.12, -0.36, 0.2, 0.9, 0, 0.6, 0.85, 0.5], stop: true },
]

// Palm slips out around the base plate, then closes on the support grip.
// Stay below the slide throughout the return.
const REGRIP: Key[] = [
  ...reach(T.pouch),
  { u: T.seat, v: [-0.032, -0.054, 0.067, -0.3, -0.25, 1.57, 0.82, 0.6], stop: true },
  { u: 0.76, v: [-0.063, -0.057, 0.063, -0.14, -0.32, 1.34, 0.38, 0.28] },
  { u: T.regrip, v: SUPPORT, stop: true },
]

const RACK: Key[] = [
  ...reach(R.pouch),
  // (0.28-0.56 the hand is carried by the magazine, see holdMag)
  { u: 0.575, v: [-0.05, -0.12, 0.075, 0.1, -0.3, 1.4, 0.4, 0.15] },
  // Round the left of the frame and up over the top of the slide: palm on
  // top, fingers draped down its right side, heel of the hand on the left.
  { u: 0.6, v: [-0.1, -0.02, 0.07, 0.1, -0.8, 0.9, 0.3, 0.2] },
  { u: 0.63, v: [-0.075, 0.095, 0.035, 0, -1.35, 0.2, 0.3, 0.3] },
  { u: R.grab, v: [-0.052, 0.074, 0.022, 0, -1.45, 0.1, 0.92, 0.75], stop: true },
  { u: R.rack, v: [-0.052, 0.074, 0.052, 0, -1.45, 0.1, 0.95, 0.8] },
  // Let go hard: the hand flies on back and opens.
  { u: 0.755, v: [-0.07, 0.085, 0.075, 0.1, -1.2, 0.3, 0.5, 0.35] },
  { u: 0.81, v: [-0.085, -0.01, 0.07, 0, -0.6, 1.1, 0.5, 0.25] },
  { u: R.regrip, v: SUPPORT, stop: true },
  { u: 1, v: SUPPORT },
]

/** The fresh magazine in gun space: x, y, z, pitch, yaw, roll. Offset from seated. */
const magazine = (beats: typeof R | typeof T, rise: number, insert: number): Key[] => [
  { u: beats.pouch, v: [-0.1, -0.29, 0.15, 0.9, -0.2, -0.5] },
  { u: rise, v: [-0.035, -0.17, 0.08, 0.35, -0.15, -0.3] },
  { u: beats.align, v: [0, -0.06, 0.018, 0.06, 0, -0.05], stop: true },
  { u: insert, v: [0, -0.038, 0.011, 0, 0, 0] },
  { u: beats.seat, v: [0, 0, 0, 0, 0, 0], stop: true },
]

const DRY_MAG = magazine(R, 0.36, 0.49)
const TACTICAL_MAG = magazine(T, 0.45, 0.63)

/** Additive gun motion during the reload: the release flick, the seat slap,
 * the tug of the rack and the snap back when it's let go. */
const exchange = (beats: typeof R | typeof T): Key[] => [
  { u: 0, v: [0, 0, 0, 0, 0, 0] },
  { u: beats.release, v: [0, 0.004, 0, 0.04, 0, 0.03] },
  { u: beats.release + 0.06, v: [0, 0, 0, 0, 0, 0] },
  { u: beats.align, v: [0, -0.002, 0, -0.02, 0, 0] },
  { u: beats.seat, v: [0, 0.016, -0.004, 0.11, 0.01, -0.03], stop: true },
]
const TACTICAL_GUN: Key[] = [
  ...exchange(T),
  { u: 0.76, v: [0, -0.003, 0.002, -0.02, 0, 0.01] },
  { u: T.regrip, v: [0, 0, 0, 0, 0, 0] },
]
const DRY_GUN: Key[] = [
  ...exchange(R),
  { u: 0.6, v: [0, 0.002, 0, 0.01, 0, 0] },
  { u: R.grab, v: [0.004, 0.006, -0.006, 0.08, -0.04, -0.12] },
  { u: R.rack, v: [0.006, 0.008, -0.02, 0.12, -0.05, -0.16], stop: true },
  { u: 0.755, v: [0, -0.004, 0.004, -0.04, 0.02, 0.05] },
  { u: 0.81, v: [0, 0, 0, 0, 0, 0] },
  { u: 1, v: [0, 0, 0, 0, 0, 0] },
]

export interface ReloadFrame {
  /** How far the gun is turned into the reload stance (0..1). */
  stance: number
  gun: Pose
  left: HandPose
  /** 0..1: the left hand carries the fresh magazine instead of following the free hand track. */
  holdMag: number
  /** Fresh magazine offset from seated, or null while it is still in the pouch. */
  mag: Pose | null
  /** Old magazine: seconds since it fell (negative while still seated). */
  drop: number
  /** Slide 0..1 (1 = full travel). */
  slide: number
  /** Right thumb on the magazine release, 0..1. */
  release: number
}

/** The reload at fraction `u` of `duration` seconds. `empty` means the slide
 * started locked open. */
export function reloadFrame(u: number, empty: boolean, duration: number): ReloadFrame {
  const beats = empty ? R : T
  const stance = smooth(R.tiltIn[0], R.tiltIn[1], u) * (1 - smooth(beats.tiltOut[0], beats.tiltOut[1], u))
  const g = sampleTrack(empty ? DRY_GUN : TACTICAL_GUN, u)
  const left = sampleTrack(empty ? RACK : REGRIP, u) as HandPose
  const holdMag = smooth(beats.pouch, beats.pouch + 0.015, u) * (1 - smooth(beats.seat, beats.seat + 0.035, u))
  let mag: Pose | null = null
  if (u >= beats.pouch) {
    const m = sampleTrack(empty ? DRY_MAG : TACTICAL_MAG, u)
    mag = pose(m[0], m[1], m[2], m[3], m[4], m[5])
  }
  let slide = 0
  if (empty) {
    slide = u < R.rack
      ? WEAPON.slideLock + (1.04 - WEAPON.slideLock) * smooth(R.grab, R.rack, u)
      : 1.04 * (1 - easeOutCubic(((u - R.rack) * duration) / WEAPON.slideHome))
  }
  const catchTime = u - beats.release
  const release = smooth(-0.025, 0, catchTime) * (1 - smooth(0.02, 0.06, catchTime))
  return {
    stance,
    gun: pose(g[0], g[1], g[2], g[3], g[4], g[5]),
    left,
    holdMag,
    mag,
    drop: catchTime >= 0 ? catchTime * duration : -1,
    slide,
    release,
  }
}

/** Old magazine fall: along the grip axis at first (it's still in the well),
 * then tumbling free with gravity. Returns metres along the axis, sideways
 * drift, and tumble angle. */
export function magDrop(t: number) {
  if (t <= 0) return { along: 0, side: 0, back: 0, tumble: 0 }
  const along = 0.06 * t + 0.5 * 9.8 * 0.85 * t * t
  const free = Math.max(0, t - 0.035)
  return { along, side: 0.12 * free, back: 0.05 * free, tumble: 6.5 * free * free + 1.2 * free }
}

/** Named beats crossed going from u0 to u1, for sound and haptics. */
export function reloadEvents(u0: number, u1: number, empty: boolean): string[] {
  const out: string[] = []
  const timing = empty ? R : T
  const beats: [string, number][] = [['release', timing.release], ['pouch', timing.pouch], ['seat', timing.seat]]
  if (empty) beats.push(['grab', R.grab], ['rack', R.rack])
  beats.push(['ready', 1])
  for (const [name, at] of beats) if (u0 < at && u1 >= at) out.push(name)
  return out
}

// ---------------------------------------------------------------- weapon state helpers (standalone)

export interface WeaponState { ammo: number; capacity: number; shots: number; cooldown: number; reloadTime: number; reloadRemaining: number }

/** Same rules as the trial host, for running the viewmodel without it. Returns what happened. */
export function pressTrigger(w: WeaponState): 'shot' | 'reload' | 'none' {
  if (w.cooldown > 0 || w.reloadRemaining > 0) return 'none'
  if (!w.ammo) return startReload(w) ? 'reload' : 'none'
  w.ammo--
  w.shots++
  w.cooldown = 0.15
  return 'shot'
}
export function startReload(w: WeaponState): boolean {
  if (w.reloadRemaining > 0 || w.ammo === w.capacity) return false
  w.reloadRemaining = w.reloadTime
  return true
}
export function tickWeapon(w: WeaponState, dt: number): void {
  w.cooldown = Math.max(0, w.cooldown - dt)
  if (w.reloadRemaining > 0) {
    w.reloadRemaining = Math.max(0, w.reloadRemaining - dt)
    if (!w.reloadRemaining) w.ammo = w.capacity
  }
}

// ---------------------------------------------------------------- the animator

export interface WeaponInput {
  /** Ground speed (m/s) and distance walked (m). */
  speed: number
  stride: number
  /** Look angles, radians. */
  yaw: number
  pitch: number
  /** Arms punched out (right mouse / held fire button). */
  extend: boolean
  weapon: WeaponState
  fov: number
  aspect: number
  reducedMotion?: boolean
}

export interface WeaponFrame {
  /** Grip pose in camera space. */
  gun: Pose
  left: HandPose
  holdMag: number
  mag: Pose | null
  /** Old magazine fall time (s), negative while seated, and whether it's still showing. */
  drop: number
  slide: number
  trigger: number
  release: number
  flash: number
  glow: number
  /** Counts shots so the renderer can re-roll the flash shape and eject a case. */
  shotId: number
  /** True while a reload is in progress. */
  reloading: boolean
  /** Show the top round on the dropped magazine. */
  oldMagLoaded: boolean
  events: string[]
}

/** Owns every bit of weapon-feel state. Feed it the host's weapon state each
 * frame; shots and reloads are detected from the counters, so missing or
 * duplicated hook calls can't desync it. */
export class WeaponAnimator {
  readonly recoil = new Recoil()
  private look = new LookLag()
  private random: () => number
  private time = 0
  private sinceShot = -1
  private shots = -1
  private extendTimer = 0
  private w = { extend: 0, lowered: 0, move: 0 }
  private reload: { empty: boolean; u: number; loaded: boolean } | null = null
  private lastU = 0
  private dropT = -1
  private tmp = { a: pose(), b: pose(), c: pose() }
  readonly frame: WeaponFrame = {
    gun: pose(), left: [...SUPPORT] as HandPose, holdMag: 0, mag: null, drop: -1, slide: 0, trigger: 0, release: 0,
    flash: 0, glow: 0, shotId: 0, reloading: false, oldMagLoaded: true, events: [],
  }

  constructor(seed = 1) { this.random = rng(seed) }

  /** Register a shot now (also detected automatically from weapon.shots). */
  shot(): void {
    this.sinceShot = 0
    this.extendTimer = WEAPON.extendHold
    this.recoil.fire(this.random, 1 - (1 - RECOIL.extendedFlip) * this.w.extend)
    this.frame.shotId++
    this.frame.events.push('shot')
  }

  update(dt: number, input: WeaponInput): WeaponFrame {
    const f = this.frame
    f.events.length = 0
    dt = Math.max(0, Math.min(dt, 0.1))
    this.time += dt
    const wpn = input.weapon
    if (this.shots < 0) this.shots = wpn.shots
    while (this.shots < wpn.shots) { this.shots++; this.shot() }
    if (this.sinceShot >= 0) this.sinceShot += dt
    this.extendTimer = Math.max(0, this.extendTimer - dt)

    // Reload: progress comes from the host's timer so the hands finish exactly when the ammo refills.
    if (wpn.reloadRemaining > 0 && wpn.reloadTime > 0) {
      const u = clamp01(1 - wpn.reloadRemaining / wpn.reloadTime)
      if (!this.reload) {
        this.reload = { empty: wpn.ammo === 0, u, loaded: wpn.ammo > 0 }
        this.lastU = 0
        this.dropT = -1
      }
      this.reload.u = u
    } else if (this.reload) {
      this.reload.u = 1
    }
    const R0 = this.reload
    let rf: ReloadFrame | null = null
    if (R0) {
      rf = reloadFrame(R0.u, R0.empty, wpn.reloadTime || 1.25)
      f.events.push(...reloadEvents(this.lastU, R0.u, R0.empty))
      this.lastU = R0.u
      if (R0.u >= 1) this.reload = null
    }
    f.reloading = !!R0 && R0.u < 1
    // The dropped magazine keeps falling after a short reload ends.
    if (rf && rf.drop >= 0) this.dropT = rf.drop
    else if (this.dropT >= 0) this.dropT += dt
    if (this.dropT > 0.9) this.dropT = -1
    f.drop = this.dropT
    f.oldMagLoaded = R0 ? R0.loaded : wpn.ammo > 0

    // Stance weights.
    const sprint = input.speed > WEAPON.sprintSpeed && !f.reloading
    const extend = (input.extend || this.extendTimer > 0) && !f.reloading && !sprint ? 1 : 0
    const w = this.w
    w.extend = approach(w.extend, extend, extend > w.extend ? WEAPON.raise : WEAPON.relax, dt)
    w.lowered = approach(w.lowered, sprint ? 1 : 0, sprint ? WEAPON.lowerIn : WEAPON.lowerOut, dt)
    const moveTarget = Math.min(1.6, input.speed / WEAPON.walkSpeed)
    w.move = approach(w.move, moveTarget, 6, dt)

    const { a, b, c } = this.tmp
    const gun = stancePose(STANCES.ready, input.fov, input.aspect, f.gun)
    mixPose(gun, gun, stancePose(STANCES.extend, input.fov, input.aspect, a), easeOutCubic(w.extend))
    mixPose(gun, gun, stancePose(STANCES.lowered, input.fov, input.aspect, a), smooth(0, 1, w.lowered))
    if (rf) {
      mixPose(gun, gun, stancePose(STANCES.reload, input.fov, input.aspect, a), rf.stance)
      addPose(gun, rf.gun)
    }

    // Sway: steadier when punched out, looser at a low ready.
    const motion = input.reducedMotion ? 0.35 : 1
    const steadiness = 1 - 0.45 * w.extend + 0.4 * w.lowered
    addPose(gun, breathSway(this.time, b), motion * steadiness)
    addPose(gun, walkSway(input.stride, w.move, b), motion * (1 - 0.35 * w.extend) * (rf ? 0.5 : 1))
    addPose(gun, this.look.step(dt, input.yaw, input.pitch, c), motion)
    const k = this.recoil.step(dt, b)
    addPose(gun, k, 1)

    // Per-shot pieces.
    const locked = wpn.ammo === 0 && !f.reloading
    const st = this.sinceShot
    f.slide = rf && f.reloading ? rf.slide : slideCycle(st, locked)
    f.trigger = triggerPull(st)
    f.flash = flashCurve(st)
    f.glow = glowCurve(st)
    if (rf) {
      f.left = rf.left
      f.holdMag = rf.holdMag
      f.mag = rf.mag
      f.release = rf.release
    } else {
      for (let i = 0; i < 8; i++) f.left[i] = SUPPORT[i]
      f.holdMag = 0
      f.mag = null
      f.release = 0
    }
    return f
  }
}
