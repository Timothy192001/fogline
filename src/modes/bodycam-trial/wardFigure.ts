// Something in the ward beyond the far doors. Now and then it crosses behind
// the doorway, at the end of the flashlight's reach. Metres, seconds and
// radians on the floor plane, heading 0 along +Z. No three import, so node
// can test it.
import { HALL } from './asylum.ts'

export const WARD_FIGURE = {
  lane: -11.9, // crosses here, past the overturned bed
  end: 1.85, // stands this far off the centre line, either side
  half: 0.35, // half its width, with the arms
  fallen: 1.2, // and how far a body on the floor can reach
  jamb: 0.86, // half the doorway
  back: HALL.far - 0.12, // the ward side of that wall
  first: 7, // seconds before it is first seen, at the soonest
  rest: [24, 50], // and between crossings
  walk: 0.85,
  run: 3.4,
  near: -3.5, // the wearer coming this far down the hall sends it running
  pause: 0.6, // chance that it stops in the doorway to look at the light
  look: [1.1, 2],
} as const

const F = WARD_FIGURE
const { sin, sign, abs, min, max, exp } = Math

export type FigureMode = 'away' | 'cross' | 'look' | 'bolt' | 'stand' | 'down'

export interface Figure {
  mode: FigureMode
  x: number
  /** Which way it is going: 1 is toward +X. */
  way: 1 | -1
  speed: number
  limp: number
  /** Seconds left in this mode, or since it fell. */
  timer: number
  /** Where it will stop to look, if it is going to. */
  stop: number | null
  random: () => number
}

/** Unit vector (fx, fz) is the way the lens faces along the floor. */
export interface Watcher { x: number; z: number; fx: number; fz: number }

const between = ([a, b]: readonly [number, number], t: number) => a + (b - a) * t

export const makeFigure = (random: () => number): Figure =>
  ({ mode: 'away', x: F.end, way: -1, speed: 0, limp: 0, timer: F.first, stop: null, random })

/** Where a line from the lens through x in the doorway meets the lane. */
export const through = (v: { x: number; z: number }, x: number) =>
  v.x + (x - v.x) * (F.lane - v.z) / (F.back - v.z)

/** Out of sight behind the wall either side of the doorway. The door leaves
 * hide more, but their glass does not. */
export const behindWall = (x: number, v: { x: number; z: number }, half: number = F.half) =>
  x + half < through(v, -F.jamb) || x - half > through(v, F.jamb)

/** Cosine of the angle between the lens and a point in the lane. */
export function facing(v: Watcher, x: number) {
  const dx = x - v.x, dz = F.lane - v.z
  return (dx * v.fx + dz * v.fz) / Math.hypot(dx, dz)
}

function leave(o: Figure) {
  o.mode = 'away'
  o.speed = 0
  o.timer = between(F.rest, o.random())
}

/** A shot anywhere in the building. From a standstill it runs back across. */
export function startle(o: Figure) {
  if (o.mode !== 'cross' && o.mode !== 'look' && o.mode !== 'stand') return
  if (o.mode === 'stand') o.way = o.x > 0 ? -1 : 1
  o.mode = 'bolt'
}

export function drop(o: Figure) {
  o.mode = 'down'
  o.speed = o.timer = 0
}

/** `quiet` is false while there is something closer to look at. */
export function stepFigure(o: Figure, v: Watcher, quiet: boolean, dt: number) {
  if (dt <= 0) return
  const { random } = o
  if (o.mode === 'down') {
    // Cleared away only when nobody could see it go.
    o.timer += dt
    if (o.timer > 6 && (facing(v, o.x) < 0 || behindWall(o.x, v, F.fallen))) leave(o)
    return
  }
  o.timer -= dt
  if (o.mode === 'away') {
    // Never spend it on someone looking elsewhere, or let it appear in view.
    if (o.timer > 0 || !quiet || facing(v, through(v, 0)) < 0.93) return
    if (!behindWall(-F.end, v) || !behindWall(F.end, v)) return
    o.way = random() < 0.5 ? 1 : -1
    o.x = -o.way * F.end
    o.speed = 0
    o.limp = 6 * random()
    // The right-hand door leaf stands half shut, so it stops left of that.
    o.stop = random() < F.pause ? through(v, -0.5 + 0.5 * random()) : null
    o.mode = 'cross'
  }
  if (o.mode === 'stand') {
    // It got across with the wearer close enough to see past the jamb.
    if (facing(v, o.x) < 0 || behindWall(o.x, v)) leave(o)
    return
  }
  if (o.mode === 'look' && o.timer <= 0) o.mode = 'cross'
  if (o.mode !== 'bolt' && v.z < F.near) o.mode = 'bolt'

  o.limp += 4.6 * dt
  const want = o.mode === 'look' ? 0 : o.mode === 'bolt' ? F.run : F.walk * (1 + 0.5 * sin(o.limp))
  o.speed += (want - o.speed) * (1 - exp(-(want > o.speed ? 5 : 9) * dt))
  const from = o.x
  o.x = max(-F.end, min(F.end, o.x + o.way * o.speed * dt))
  if (o.mode === 'cross' && o.stop !== null && (o.x - o.stop) * o.way >= 0 && (from - o.stop) * o.way <= 0) {
    o.stop = null
    o.mode = 'look'
    o.timer = between(F.look, random())
  }
  if (abs(o.x) >= F.end && sign(o.x) === o.way) {
    o.mode = 'stand'
    o.speed = 0
  }
}

/** Does a bullet along the unit ray clear the doorway on its way to the lane? */
export function clearsDoorway(from: readonly number[], way: readonly number[]) {
  if (way[2] >= 0) return false
  return [HALL.far, F.back].every(z => {
    const t = (z - from[2]) / way[2]
    const y = from[1] + t * way[1]
    return t > 0 && abs(from[0] + t * way[0]) < F.jamb && y > 0 && y < 2.76
  })
}
