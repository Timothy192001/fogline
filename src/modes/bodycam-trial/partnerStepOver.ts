// The Flashlight partner lifts a swinging boot over a fallen zombie's leg.
// Pure geometry and timing, no three import, so node can test it.
// modules/partnerStepOver.ts samples the rig and bends the knee.
//
// World space, metres and seconds, Y up. Every boot sample is the clean
// walking pose of this frame: the module restores the leg before the next
// animation update, so nothing here ever sees its own flex.

export interface Vec { x: number; y: number; z: number }

/** A trouser leg: the shin bone from knee to ankle, wrapped in cloth. */
export interface Shin { a: Vec; b: Vec; radius: number }

/** The ankle bone and the toe tip of one boot. */
export interface Boot { ankle: Vec; toe: Vec }

/** A visible dead body this frame, keyed by its scene root. */
export interface BodySample { key: object; shins: readonly (readonly [knee: Vec, ankle: Vec])[] }

export const STEP_OVER = {
  /** Sole over the top of the trouser leg. The goal is 2 to 4 cm. */
  clearance: 0.03,
  /** Shin plus a loose, torn trouser leg. Matches the zombie hit capsule. */
  shinRadius: 0.07,
  /** The trouser hem and the top of the shoe continue past the ankle bone. */
  hem: 0.05,
  /** Highest trouser top above the floor that is still stepped over. A leg
   * propped higher than this is not a low leg, and a body still on its knees
   * is left alone. */
  lowShin: 0.32,
  /** The knee and hip cannot raise the ankle further than this in a walk. */
  maxLift: 0.24,
  /** Half the boot's width across the sole. */
  bootHalfWidth: 0.05,
  /** The heel sits this far behind the ankle bone along the boot. */
  heelBack: 0.06,
  /** Ankle bone and toe tip above a flat sole. Refined while the foot is planted. */
  ankleSole: 0.09,
  toeSole: 0.015,
  /** Foot speed hysteresis between stance and swing, m/s. */
  liftOff: 0.45,
  plant: 0.3,
  /** The ankle must also have left its planted height to count as a swing,
   * so a planted boot sliding under a slow clip never flexes. */
  raised: 0.012,
  /** And the toe its floor, so a heel rolling up off a planted boot is still stance. */
  toeOff: 0.006,
  /** Swing weight ramps in over this foot speed, m/s. */
  swingFull: 0.9,
  /** Begin lifting this far before the boot's footprint reaches the trouser. */
  lead: 0.3,
  /** After the crossing, the lift is gone by this fraction of the remaining path, */
  fadeBy: 0.8,
  /** or after this much more floor, whichever comes first. A cleared boot has
   * no reason to stay high, and the swing-length guess can run long. */
  fadeDistance: 0.25,
  /** Sampling step along the path, refined by bisection. */
  probe: 0.03,
  /** Dead-body endpoints slower than this count as at rest, m/s. */
  settleSpeed: 0.12,
  /** Seconds at rest before a body counts as grounded. */
  settleTime: 0.25,
  /** A lift whose cause vanished (a cleared body, a turned path) eases out at this rate, 1/s. */
  release: 16,
  /** Fastest the flex may raise the ankle, m/s. A trailing boot that lifts
   * off right behind a leg still clears it within a few frames. */
  rise: 2.4,
  /** Fastest it may let the boot fall back into the clip, m/s. A crossing
   * late in the swing comes down hard, as a real foot does after a step over. */
  drop: 3.6,
  /** Allowance on the predicted swing length before a crossing is written off
   * as beyond the plant. */
  slack: 0.02,
  /** A longer frame than this is a hitch or a teleport: start over. */
  hitch: 0.25,
} as const

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))
const smooth = (t: number) => {
  const x = clamp(t, 0, 1)
  return x * x * (3 - 2 * x)
}

// --- Fallen bodies -----------------------------------------------------------

interface Track { last: Vec[]; still: number; frame: number }

/**
 * Remembers each dead body's shin endpoints between frames. A body only
 * offers its shins once it has lain still for settleTime, so a zombie in the
 * middle of its collapse is never stepped over. A body that leaves the list
 * (cleared out of sight, respawned, hidden) is forgotten at once.
 */
export class FallenShins {
  private readonly tracks = new Map<object, Track>()
  private frame = 0

  update(dt: number, floor: number, bodies: readonly BodySample[]): Shin[] {
    const frame = ++this.frame
    const out: Shin[] = []
    const r = STEP_OVER.shinRadius
    for (const { key, shins } of bodies) {
      const points = shins.flat()
      let track = this.tracks.get(key)
      if (!track || track.last.length !== points.length) {
        track = { last: points.map(p => ({ ...p })), still: 0, frame }
        this.tracks.set(key, track)
      } else if (dt > 0) {
        let fastest = 0
        for (let i = 0; i < points.length; i++) {
          const p = points[i], q = track.last[i]
          fastest = Math.max(fastest, Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) / dt)
          q.x = p.x; q.y = p.y; q.z = p.z
        }
        track.still = fastest < STEP_OVER.settleSpeed && dt <= STEP_OVER.hitch ? track.still + dt : 0
      }
      track.frame = frame
      if (track.still < STEP_OVER.settleTime) continue
      for (const [knee, ankle] of shins) {
        if (Math.max(knee.y, ankle.y) + r - floor > STEP_OVER.lowShin) continue
        // Carry the trouser on past the ankle bone to the hem.
        const dx = ankle.x - knee.x, dy = ankle.y - knee.y, dz = ankle.z - knee.z
        const length = Math.hypot(dx, dy, dz)
        if (length < 1e-3) continue
        const k = STEP_OVER.hem / length
        out.push({ a: { ...knee }, b: { x: ankle.x + dx * k, y: ankle.y + dy * k, z: ankle.z + dz * k }, radius: r })
      }
    }
    for (const [key, track] of this.tracks) if (track.frame !== frame) this.tracks.delete(key)
    return out
  }

  clear() { this.tracks.clear() }
}

// --- Flat geometry -------------------------------------------------------------

interface Flat { x: number; z: number }

/** Closest approach of two segments on the floor plane, with the parameter on the second. */
export function segmentGap(p0: Flat, p1: Flat, q0: Flat, q1: Flat): { distance: number; u: number } {
  const dx = p1.x - p0.x, dz = p1.z - p0.z
  const ex = q1.x - q0.x, ez = q1.z - q0.z
  const rx = p0.x - q0.x, rz = p0.z - q0.z
  const a = dx * dx + dz * dz, e = ex * ex + ez * ez
  const f = ex * rx + ez * rz
  let s: number, u: number
  if (a < 1e-12 && e < 1e-12) { s = 0; u = 0 }
  else if (a < 1e-12) { s = 0; u = clamp(f / e, 0, 1) }
  else {
    const c = dx * rx + dz * rz
    if (e < 1e-12) { u = 0; s = clamp(-c / a, 0, 1) }
    else {
      const b = dx * ex + dz * ez, denom = a * e - b * b
      s = denom > 1e-12 ? clamp((b * f - c * e) / denom, 0, 1) : 0
      u = (b * s + f) / e
      if (u < 0) { u = 0; s = clamp(-c / a, 0, 1) }
      else if (u > 1) { u = 1; s = clamp((b - c) / a, 0, 1) }
    }
  }
  const gx = p0.x + dx * s - (q0.x + ex * u), gz = p0.z + dz * s - (q0.z + ez * u)
  return { distance: Math.hypot(gx, gz), u }
}

/** The boot's sole outline on the floor: heel to toe tip, as a segment with a half width. */
function footprint(boot: Boot): [Flat, Flat] {
  const { ankle, toe } = boot
  let ax = toe.x - ankle.x, az = toe.z - ankle.z
  const length = Math.hypot(ax, az)
  if (length < 1e-4) { ax = 0; az = 0 } else { ax /= length; az /= length }
  return [{ x: ankle.x - ax * STEP_OVER.heelBack, z: ankle.z - az * STEP_OVER.heelBack }, { x: toe.x, z: toe.z }]
}

/** Lowest point of the boot's sole above the floor, from the clean pose. */
export function soleHeight(boot: Boot, floor: number, ankleSole: number = STEP_OVER.ankleSole, toeSole: number = STEP_OVER.toeSole) {
  return Math.min(boot.ankle.y - ankleSole, boot.toe.y - toeSole) - floor
}

/** Highest trouser top under the overlap with the footprint, above the floor. */
function trouserTop(shin: Shin, u: number, floor: number) {
  const { a, b, radius } = shin
  const length = Math.hypot(b.x - a.x, b.z - a.z)
  const spread = length > 1e-4 ? (radius + STEP_OVER.bootHalfWidth) / length : 1
  let top = -Infinity
  for (const t of [u - spread, u, u + spread]) {
    const k = clamp(t, 0, 1)
    top = Math.max(top, a.y + (b.y - a.y) * k)
  }
  return top + radius - floor
}

/** Gap between the footprint slid `shift` metres along the path and the trouser band. */
function bandGap(heel: Flat, toe: Flat, dx: number, dz: number, shift: number, shin: Shin) {
  const ox = dx * shift, oz = dz * shift
  const g = segmentGap({ x: heel.x + ox, z: heel.z + oz }, { x: toe.x + ox, z: toe.z + oz }, shin.a, shin.b)
  return { gap: g.distance - shin.radius - STEP_OVER.bootHalfWidth, u: g.u }
}

/** First shift in [from, to] (walking from `from`) where the footprint meets the band. */
function firstContact(heel: Flat, toe: Flat, dx: number, dz: number, shin: Shin, from: number, to: number) {
  const step = Math.sign(to - from) * STEP_OVER.probe
  if (step === 0) return null
  let previous = from
  for (let i = 1, s = from; ; i++) {
    const done = step > 0 ? s >= to : s <= to
    if (bandGap(heel, toe, dx, dz, s, shin).gap <= 0) {
      if (s === from) return s
      // Refine between the last clear probe and this one.
      let lo = previous, hi = s
      for (let k = 0; k < 8; k++) {
        const mid = (lo + hi) / 2
        if (bandGap(heel, toe, dx, dz, mid, shin).gap <= 0) hi = mid
        else lo = mid
      }
      return hi
    }
    if (done) return null
    previous = s
    s = step > 0 ? Math.min(to, from + step * i) : Math.max(to, from + step * i)
  }
}

// --- The stride -----------------------------------------------------------------

interface Foot {
  known: boolean
  x: number
  z: number
  vx: number
  vz: number
  swinging: boolean
  /** Floor distance covered since lift-off. */
  travel: number
  /** Lift before the speed guard, eased toward its target. */
  eased: number
  /** Last lift needed while the footprint was over a trouser leg. */
  held: number
  /** Final lift applied this frame. */
  lift: number
}

const freshFoot = (): Foot => ({ known: false, x: 0, z: 0, vx: 0, vz: 0, swinging: false, travel: 0, eased: 0, held: 0, lift: 0 })

/** What one foot is doing this frame, for tests and debugging. */
export interface FootReport { swinging: boolean; lift: number; over: boolean; travel: number; remaining: number }

/**
 * Tracks both boots through the stride and decides how far to raise each
 * swinging ankle. A boot whose path will carry its footprint across a low
 * trouser leg rises ahead of it, holds its sole `clearance` over the cloth
 * while above it, then eases back into the clip's own swing so the plant
 * lands on the clip's footfall. A planted boot is never moved.
 */
export class StepOver {
  private readonly feet: Foot[] = [freshFoot(), freshFoot()]
  private ankleSole: number = STEP_OVER.ankleSole
  private toeSole: number = STEP_OVER.toeSole
  /** Floor distance of a full swing, learned from finished swings. */
  private swingLength = 0
  readonly report: FootReport[] = [0, 1].map(() => ({ swinging: false, lift: 0, over: false, travel: 0, remaining: 0 }))

  /**
   * `boots` are this frame's clean boots (null for a missing bone), `pace` the
   * partner's floor speed. Returns the ankle lift for each foot in metres.
   */
  update(dt: number, floor: number, boots: readonly (Boot | null)[], shins: readonly Shin[], pace: number): readonly number[] {
    const lifts: number[] = []
    for (let i = 0; i < this.feet.length; i++) {
      const foot = this.feet[i], boot = boots[i] ?? null
      if (!boot) {
        this.feet[i] = freshFoot()
        Object.assign(this.report[i], { swinging: false, lift: 0, over: false, travel: 0, remaining: 0 })
        lifts.push(0)
        continue
      }
      lifts.push(this.step(i, foot, boot, dt, floor, shins, pace))
    }
    return lifts
  }

  reset() {
    for (let i = 0; i < this.feet.length; i++) this.feet[i] = freshFoot()
    this.swingLength = 0
  }

  private step(index: number, foot: Foot, boot: Boot, dt: number, floor: number, shins: readonly Shin[], pace: number) {
    const { ankle } = boot
    const report = this.report[index]
    // A paused frame repeats the same pose: repeat the same lift.
    if (dt <= 0 && foot.known) return foot.lift
    const moved = foot.known ? Math.hypot(ankle.x - foot.x, ankle.z - foot.z) : 0
    if (!foot.known || dt > STEP_OVER.hitch || moved > 0.6) {
      Object.assign(foot, freshFoot(), { known: true, x: ankle.x, z: ankle.z })
      Object.assign(report, { swinging: false, lift: 0, over: false, travel: 0, remaining: 0 })
      return 0
    }

    // The phase follows the boot's own speed this frame, so lift-off is caught
    // at once. The direction of travel is smoothed against clip jitter.
    const rawX = (ankle.x - foot.x) / dt, rawZ = (ankle.z - foot.z) / dt
    const k = 1 - Math.exp(-30 * dt)
    foot.vx += (rawX - foot.vx) * k
    foot.vz += (rawZ - foot.vz) * k
    foot.x = ankle.x
    foot.z = ankle.z
    const speed = Math.hypot(rawX, rawZ)

    // The sole heights settle while the boot is flat on the floor.
    const ankleHigh = ankle.y - floor
    if (!foot.swinging && speed < STEP_OVER.plant) {
      const toeHigh = boot.toe.y - floor
      const down = (n: number, want: number) => n + (want - n) * (1 - Math.exp(-(want < n ? 8 : 0.3) * dt))
      if (ankleHigh < 0.16) this.ankleSole = clamp(down(this.ankleSole, ankleHigh), 0.05, 0.13)
      if (toeHigh < 0.06) this.toeSole = clamp(down(this.toeSole, toeHigh), 0, 0.05)
    }

    // Stance and swing, with hysteresis on the boot's own floor speed.
    const off = ankleHigh - this.ankleSole > STEP_OVER.raised && boot.toe.y - floor - this.toeSole > STEP_OVER.toeOff
    if (!foot.swinging && speed > STEP_OVER.liftOff && off) {
      foot.swinging = true
      foot.travel = 0
      foot.held = foot.eased = 0
    } else if (foot.swinging && speed < STEP_OVER.plant) {
      foot.swinging = false
      if (foot.travel > 0.3) this.swingLength = this.swingLength ? this.swingLength * 0.5 + foot.travel * 0.5 : foot.travel
    }
    if (!foot.swinging) {
      foot.eased = foot.held = foot.lift = 0
      Object.assign(report, { swinging: false, lift: 0, over: false, travel: 0, remaining: 0 })
      return 0
    }
    foot.travel += moved

    // Where this swing is going and how much of it is left.
    const expected = this.swingLength || clamp(pace * 1.1, 0.45, 1.8)
    // A boot still at full tilt is not about to land, whatever the last
    // stride said: the partner may have broken into a jog.
    const remaining = Math.max(0, expected - foot.travel, speed > 2 * STEP_OVER.swingFull ? 0.04 * speed : 0)
    const smoothed = Math.hypot(foot.vx, foot.vz)
    const [dx, dz] = smoothed > 0.05 ? [foot.vx / smoothed, foot.vz / smoothed] : [rawX / speed, rawZ / speed]
    const [heel, toe] = footprint(boot)
    const low = soleHeight(boot, floor, this.ankleSole, this.toeSole)

    let target = 0, over = false, engaged = false
    for (const shin of shins) {
      const here = bandGap(heel, toe, dx, dz, 0, shin)
      const need = (u: number) => clamp(trouserTop(shin, u, floor) + STEP_OVER.clearance - low, 0, STEP_OVER.maxLift)
      if (here.gap <= 0) {
        // Above the cloth: hold the sole exactly at the clearance.
        over = engaged = true
        target = Math.max(target, need(here.u))
        continue
      }
      // Coming up to it: rise ahead, unless the boot lands short of it.
      const ahead = firstContact(heel, toe, dx, dz, shin, 0, Math.min(STEP_OVER.lead, remaining + STEP_OVER.slack))
      if (ahead !== null) {
        engaged = true
        const u = bandGap(heel, toe, dx, dz, ahead, shin).u
        target = Math.max(target, need(u) * (1 - smooth(ahead / STEP_OVER.lead)))
      }
      // Already past it this swing: ease back into the clip before the plant.
      const behind = firstContact(heel, toe, dx, dz, shin, 0, -Math.min(foot.travel, 1))
      if (behind !== null && foot.held > 0) {
        engaged = true
        const back = -behind
        const done = Math.max(back / Math.max(1e-3, back + remaining) / STEP_OVER.fadeBy, back / STEP_OVER.fadeDistance)
        target = Math.max(target, foot.held * (1 - smooth(done)))
      }
    }
    // `held` belongs to the crossing just made. Clear it once nothing is underfoot or behind.
    if (!over && target === 0) foot.held = 0
    // While over the leg the held value tracks the current need, so the exit is continuous.
    if (over) foot.held = target

    // Follow the path profile within the knee's speed. When the cause
    // disappears between frames (a cleared body), ease out at the release rate.
    if (target >= foot.eased) foot.eased = Math.min(target, foot.eased + STEP_OVER.rise * dt)
    else {
      const fall = foot.eased - STEP_OVER.drop * dt
      foot.eased = Math.max(target, fall, engaged ? 0 : foot.eased * Math.exp(-STEP_OVER.release * dt))
    }
    if (foot.eased < 1e-4) foot.eased = 0
    // A slowing boot is about to plant. Whatever is left goes before it does.
    const guard = smooth((speed - STEP_OVER.plant) / (STEP_OVER.swingFull - STEP_OVER.plant))
    foot.lift = foot.eased * guard
    Object.assign(report, { swinging: true, lift: foot.lift, over, travel: foot.travel, remaining })
    return foot.lift
  }
}
