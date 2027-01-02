// Where the wearer's own boots are. Each one stays put on the tile it landed
// on until it is lifted again. Metres, seconds and radians, yaw as the player's
// (0 faces -Z, positive turns left). No three import, so node can test it.
import { FOLEY } from './foley.ts'

export const STEP = {
  duty: 0.5, // share of each cycle a boot spends on the floor
  width: 0.12, // either side of the middle, walking
  stance: 0.18, // and standing: a shooter's feet, clear of the pistol in the picture
  stagger: 0.09, // standing, the left boot is this far ahead and the right behind
  clearance: 0.1, // highest point of a swing, on top of the lifted heel
  quick: 0.24, // seconds for a step that is not part of the stride
  shuffle: 0.14, // standing, a boot this far out of place is moved
  swivel: 0.55, // or turned this far from the hips
  astray: 0.3, // walking, a boot this far from where the stride wants it
  leg: 0.64, // no boot gets further than this from under the hips
  heel: 0.62, // heel lift as a boot leaves the floor
  toe: 0.24, // toe lift as it lands
  ball: 0.13, // ankle to the ball of the foot, along the floor and above it
  ankle: 0.07,
  moving: 0.35, // m/s
} as const

const S = STEP
const CYCLE = FOLEY.strideLength
/** Right boot, then left: the foley's order, on the side the camera sways to. */
const LANDS = [0.375, 0.875] as const

export interface Boot {
  /** 1 is the right boot, -1 the left. */
  side: 1 | -1
  /** The ankle over the floor, and its height above where it rests. */
  x: number
  z: number
  lift: number
  yaw: number
  /** Positive is heel up, negative toe up. */
  pitch: number
  down: boolean
  /** Where the sole is planted while it is down. */
  sole: { x: number; z: number }
  from: { x: number; z: number; lift: number; yaw: number; pitch: number; phase: number }
  /** Progress of a quick step, 0 to 1, or null in an ordinary stride. */
  quick: number | null
}

export interface Gait {
  /** Right, then left. */
  boots: [Boot, Boot]
  /** The hips follow the boots, not the lens. */
  hips: number
  /** How far the hips are turned into a sidestep. */
  turn: number
}

export interface Walker { x: number; z: number; yaw: number; vx: number; vz: number; stride: number }

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const ease = (t: number, a = 0, b = 1) => {
  const x = clamp((t - a) / (b - a), 0, 1)
  return x * x * (3 - 2 * x)
}

/** A point beside and ahead of the body. */
function beside(o: { x: number; z: number }, yaw: number, right: number, ahead: number) {
  const s = Math.sin(yaw), c = Math.cos(yaw)
  return { x: o.x + right * c - ahead * s, z: o.z - right * s - ahead * c }
}

const rest = (o: { x: number; z: number }, side: number, yaw: number) => beside(o, yaw, side * S.stance, -side * S.stagger)

export function startGait(o: Walker): Gait {
  const boot = (side: 1 | -1): Boot => {
    const at = rest(o, side, o.yaw)
    return {
      side, ...at, lift: 0, yaw: o.yaw, pitch: 0, down: true, sole: at, quick: null,
      from: { ...at, lift: 0, yaw: o.yaw, pitch: 0, phase: 0 },
    }
  }
  return { boots: [boot(1), boot(-1)], hips: o.yaw, turn: 0 }
}

function raise(b: Boot, phase: number, quick: boolean) {
  b.from = { x: b.x, z: b.z, lift: b.lift, yaw: b.yaw, pitch: b.pitch, phase }
  b.down = false
  b.quick = quick ? 0 : null
}

/** Roll the planted boot over its heel, then up on to the ball. */
function plant(b: Boot, pitch: number) {
  const heel = Math.max(0, pitch)
  const ahead = S.ball * (1 - Math.cos(heel)) + S.ankle * Math.sin(heel)
  Object.assign(b, beside(b.sole, b.yaw, 0, ahead))
  b.lift = S.ball * Math.sin(heel)
  b.pitch = pitch
}

function swing(b: Boot, to: { x: number; z: number }, yaw: number, t: number, toe: number, height: number) {
  const k = ease(t), { from } = b
  b.x = from.x + (to.x - from.x) * k
  b.z = from.z + (to.z - from.z) * k
  b.yaw = from.yaw + wrap(yaw - from.yaw) * k
  b.lift = from.lift * (1 - k) + height * Math.sin(Math.PI * t)
  b.pitch = from.pitch * (1 - ease(t, 0, 0.6)) - toe * ease(t, 0.5, 1)
}

function land(b: Boot, sole: { x: number; z: number }, yaw: number, pitch: number) {
  b.down = true
  b.quick = null
  b.sole = sole
  b.yaw = yaw
  plant(b, pitch)
}

export function advanceGait(g: Gait, o: Walker, dt: number): void {
  if (dt <= 0) return
  // Dragged clear, or put somewhere new. That is not a step.
  if (g.boots.some(b => Math.hypot(b.x - o.x, b.z - o.z) > 1.3)) Object.assign(g, startGait(o))

  const speed = Math.hypot(o.vx, o.vz), moving = speed > S.moving
  const wx = moving ? o.vx / speed : 0, wz = moving ? o.vz / speed : 0
  // Sidestepping, the hips open towards the way they are going (or, backing
  // off, away from it) so that the legs need not cross.
  const ahead = -wx * Math.sin(o.yaw) - wz * Math.cos(o.yaw), left = -wx * Math.cos(o.yaw) + wz * Math.sin(o.yaw)
  const back = ahead < -0.2 ? -1 : 1
  const open = moving ? 0.75 * clamp(Math.atan2(back * left, Math.abs(ahead)), -1.1, 1.1) : 0
  g.turn += (open - g.turn) * (1 - Math.exp(-9 * dt))
  const yaw = o.yaw + g.turn
  const forward = clamp(-wx * Math.sin(yaw) - wz * Math.cos(yaw), 0, 1)
  const brisk = clamp(speed / 1.85, 0.6, 1.5)

  g.boots.forEach((b, i) => {
    const other = g.boots[1 - i]
    if (!moving) {
      const home = rest(o, b.side, yaw)
      if (b.down) {
        plant(b, Math.max(0, b.pitch) * Math.exp(-12 * dt)) // the heel comes back down
        const out = Math.hypot(b.sole.x - home.x, b.sole.z - home.z) > S.shuffle || Math.abs(wrap(yaw - b.yaw)) > S.swivel
        if (!out || !other.down) return
        raise(b, 0, true)
      } else if (b.quick === null) raise(b, 0, true)
      b.quick = Math.min(1, b.quick! + dt / S.quick)
      if (b.quick >= 1) land(b, home, yaw, 0)
      else swing(b, home, yaw, b.quick, 0, 0.05)
      return
    }

    // 0 as this boot lands. `due` is where the stride has, or will have, put it.
    const p = (((o.stride / CYCLE - LANDS[i]) % 1) + 1) % 1
    const stance = p < S.duty
    const home = beside(o, yaw, b.side * S.width, 0)
    const reach = (S.duty / 2 + (stance ? -p : 1 - p)) * CYCLE
    const due = { x: home.x + wx * reach, z: home.z + wz * reach }
    const q = p / S.duty
    const roll = forward * (S.heel * ease(q, 0.5, 1) - S.toe * (1 - ease(q, 0, 0.18)))

    if (stance) {
      if (!b.down && b.quick === null) return land(b, due, yaw, roll)
      if (b.down) {
        const off = Math.hypot(b.sole.x - due.x, b.sole.z - due.z)
        const far = Math.hypot(b.sole.x - o.x, b.sole.z - o.z)
        if (far < S.leg && (off < S.astray || (!other.down && off < 0.55))) return plant(b, roll)
        raise(b, p, true) // setting off, or changing direction
      }
      b.quick = Math.min(1, b.quick! + dt / S.quick)
      if (b.quick >= 1) land(b, due, yaw, roll)
      else swing(b, due, yaw, b.quick, 0, 0.07)
      return
    }
    if (b.down || b.quick !== null) raise(b, p, false)
    const t = (p - b.from.phase) / (1 - b.from.phase || 1)
    swing(b, due, yaw, clamp(t, 0, 1), S.toe * forward, S.clearance * brisk)
  })

  for (const b of g.boots) {
    const far = Math.hypot(b.x - o.x, b.z - o.z)
    if (b.down || far <= S.leg) continue
    b.x = o.x + (b.x - o.x) * S.leg / far
    b.z = o.z + (b.z - o.z) * S.leg / far
  }

  const mean = yaw + (wrap(g.boots[0].yaw - yaw) + wrap(g.boots[1].yaw - yaw)) / 2
  g.hips = wrap(g.hips + wrap(mean - g.hips) * (1 - Math.exp(-12 * dt)))
  // Nobody's waist turns further than this.
  g.hips = wrap(o.yaw + clamp(wrap(g.hips - o.yaw), -0.95, 0.95))
}
