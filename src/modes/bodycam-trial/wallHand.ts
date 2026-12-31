// A shambler that keeps to one wall and drags its nails along it. Metres,
// seconds and radians. No three import, so node can test it.
import { DOORS, HALL, RIBS } from './asylum.ts'

export type Wall = 1 | -1
export type Finish = 'plaster' | 'wood'

export const WALL_HAND = {
  chance: 0.55, // of the arrivals that have a clear wall to follow
  start: 1.35, // arrives already beside it
  lane: 1.58, // steers a little past where a body may walk, to close the gap
  ahead: 0.8, // looks this far along the wall when it steers
  leave: 2.3, // pushes off for the player inside this distance
  nerve: 0.4, // chance a second of a charge while on the wall. 1.1 in the open.
  height: 1.27, // clear of the dado rail, below the lamps
  wrist: 0.14, // stands this far off the surface behind hooked fingers
  arm: 0.55, // shoulder to wrist, with a little give in the shoulder
  scratch: 0.2, // wall covered by each burst of sound
} as const

/** The robed figure and its chair stand against the right wall beyond this. */
const STATUE = -3.3

/** Whether a body can walk close beside the wall here. */
export const wallClear = (side: Wall, z: number) => side < 0 || z > STATUE

/** The wall for a new arrival to follow, or 0 for the middle of the hall. */
export function chooseWall(x: number, z: number, random: () => number): Wall | 0 {
  const chosen = random() < WALL_HAND.chance
  const nearest: Wall = x < 0 ? -1 : 1
  const side = wallClear(nearest, z) ? nearest : -nearest as Wall
  return chosen && wallClear(side, z) ? side : 0
}

/** Where a body following a wall should head, or null once it should make
 * straight for the player instead. */
export function wallCourse(side: Wall, x: number, z: number, player: { x: number; z: number }): number | null {
  const along = player.z - z
  if (Math.abs(along) < WALL_HAND.leave || !wallClear(side, z)) return null
  return Math.atan2(side * WALL_HAND.lane - x, Math.sign(along) * WALL_HAND.ahead)
}

/** What a hand at this height meets, and how far that is from the centre line.
 * Null at an open doorway. The width of the hand rides over narrow joinery. */
export function wallFace(side: Wall, z: number): { x: number; finish: Finish } | null {
  const hand = 0.05
  for (const rib of RIBS) if (Math.abs(z - rib) < 0.1 + hand) return { x: 2.05, finish: 'wood' }
  for (const door of DOORS) {
    if (door.side !== side) continue
    const off = Math.abs(z - door.at) - door.width / 2
    if (off > 0.11 + hand) continue
    if (off > -hand) return { x: HALL.wall - 0.07, finish: 'wood' } // the casing
    if (door.ajar) return null
    return { x: door.boarded ? HALL.wall - 0.1 : HALL.wall + 0.02, finish: 'wood' }
  }
  return { x: HALL.wall, finish: 'plaster' }
}

export interface WallHand {
  /** 0 with the arm in the walk clip, 1 with the hand on the wall. */
  weight: number
  side: Wall
  /** Eased distance of the surface, so the hand climbs over a post. */
  face: number
  finish: Finish
  z: number
  /** 1 while it walks, 0 once it has stopped to listen. */
  sway: number
  worn: number
}

export const makeWallHand = (): WallHand =>
  ({ weight: 0, side: 1, face: HALL.wall, finish: 'plaster', z: 0, sway: 0, worn: 0 })

export interface Follower { mode: string; wall: Wall | 0; heading: number; limp: number }

/** Moves the hand for one frame. `shoulder` is the one nearer the wall, and
 * `up` how far the target is above it. Returns true when another burst of
 * scratching is due. */
export function dragHand(o: WallHand, body: Follower, shoulder: { x: number; z: number }, up: number, dt: number): boolean {
  if (dt <= 0) return false
  const { wall, limp } = body
  const facing = Math.cos(body.heading)
  o.sway += ((body.mode === 'shamble' ? 1 : 0) - o.sway) * (1 - Math.exp(-6 * dt))
  // The body surges on its good leg. The hand lags, then catches up.
  const z = shoulder.z + Math.sign(facing) * (0.09 - 0.1 * o.sway * Math.sin(limp))
  const face = wall ? wallFace(wall, z) : null
  let holds = false
  if (wall && face && Math.abs(facing) > 0.6 && (body.mode === 'shamble' || body.mode === 'freeze')) {
    const gap = Math.max(0, face.x - WALL_HAND.wrist - wall * shoulder.x)
    holds = Math.hypot(gap, z - shoulder.z, up) < WALL_HAND.arm
  }
  if (holds && face && wall) {
    if (o.weight < 0.02) Object.assign(o, { side: wall, face: face.x, z, worn: 0 })
    o.finish = face.finish
    // Quick to lift clear of a post, slower to settle back behind it.
    o.face += (face.x - o.face) * (1 - Math.exp(-(face.x < o.face ? 45 : 14) * dt))
  }
  o.weight += ((holds ? 1 : 0) - o.weight) * (1 - Math.exp(-(holds ? 6 : 10) * dt))
  const moved = Math.abs(z - o.z)
  o.z = z
  if (!holds || o.weight < 0.8) return false
  o.worn += moved
  if (o.worn < WALL_HAND.scratch) return false
  o.worn %= WALL_HAND.scratch
  return true
}
