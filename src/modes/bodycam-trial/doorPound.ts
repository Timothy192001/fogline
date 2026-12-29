// Something shut in behind the hall's doors. Metres, seconds and radians.
// No three import, so node can test it.
import { DOORS, HALL } from './asylum.ts'
import { band, level, seeded, type Vec } from './foley.ts'

type Random = () => number

export const POUND = {
  near: 1, // from the player to the middle of the door
  far: 6.5,
  first: 11, // seconds of play before the first bout
  rest: [22, 40],
  hush: [35, 55], // after a round has gone through the door
  gap: [0.32, 0.95],
  blows: [4, 7],
} as const

/** How far a leaf gives before its latch stops it. The boarded one has lost
 * its lock, and only the planks across the frame hold it. */
const SLACK = { latched: 0.024, boarded: 0.075 } as const
const SPRING = 21 // rad/s
const DRAG = 5
const BOUNCE = 0.42

export interface Shut { door: number; side: 1 | -1; at: number; width: number; height: number; slack: number }

/** The side doors beside the walkable hall that are not already standing open. */
export const SHUT: readonly Shut[] = DOORS.flatMap(({ side, at, width, height, ajar, boarded }, door) =>
  ajar || at < HALL.far ? [] : [{ door, side, at, width, height, slack: boarded ? SLACK.boarded : SLACK.latched }])

/** Upright hinge, where the layout hangs the leaf. */
export const hinge = (d: Shut) => ({ x: d.side * (HALL.wall + 0.05), z: d.at - d.width / 2 })

export interface Leaf { angle: number; speed: number }

/** The body lands on the far side. The leaf is already against its stop, so it
 * springs back into the room and chatters. `force` is 0 to 1. */
export function knock(leaf: Leaf, slack: number, force: number): void {
  leaf.speed = Math.max(leaf.speed, 1.35 * force * slack * SPRING)
}

/** Angle is zero when shut and grows into the room, never into the hall. That
 * also keeps anything stuck to the hall side of the leaf in plain sight. */
export function rattle(leaf: Leaf, slack: number, dt: number): void {
  for (let left = dt; left > 1e-9; left -= 1 / 240) {
    const h = Math.min(left, 1 / 240)
    leaf.speed -= (SPRING ** 2 * leaf.angle + DRAG * leaf.speed) * h
    leaf.angle += leaf.speed * h
    if (leaf.angle > slack) {
      leaf.angle = slack
      leaf.speed *= -BOUNCE
    } else if (leaf.angle < 0) {
      leaf.angle = 0
      leaf.speed *= -BOUNCE
    }
  }
  if (leaf.angle < 2e-4 && Math.abs(leaf.speed) < 0.012) leaf.angle = leaf.speed = 0
}

export interface Blow { shut: Shut; force: number; /** Counts from 0 in each bout. */ count: number; last: boolean }

/** Decides when, and at which door. */
export function makePounder(random: Random) {
  const between = ([low, high]: readonly [number, number]) => low + (high - low) * random()
  let wait: number = POUND.first
  let bout: { shut: Shut; count: number; blows: number } | undefined
  let previous: Shut | undefined

  function choose(player: { x: number; z: number }) {
    const heard = SHUT.filter(d => {
      const range = Math.hypot(d.side * HALL.wall - player.x, d.at - player.z)
      return range > POUND.near && range < POUND.far
    })
    // Begin with the boarded door, then go round the others.
    if (!previous) return heard.find(d => d.slack === SLACK.boarded) ?? heard[0]
    const others = heard.filter(d => d !== previous)
    return others[Math.floor(random() * others.length)] ?? heard[0]
  }

  return {
    /** `busy` holds back a new bout, but never cuts one short. */
    step(dt: number, player: { x: number; z: number }, busy: boolean): Blow | undefined {
      if (dt <= 0) return
      wait -= dt
      if (wait > 0) return
      if (!bout) {
        const shut = busy ? undefined : choose(player)
        if (!shut) return
        bout = { shut, count: 0, blows: Math.round(between(POUND.blows)) }
        previous = shut
      }
      const { shut, blows } = bout, count = bout.count++
      const last = count === blows - 1
      // It works itself up, holds off, then throws its whole weight at it.
      const force = last ? 1 : Math.min(0.9, 0.4 + 0.4 * count / blows + 0.2 * random())
      wait = last ? between(POUND.rest) : count === blows - 2 ? 1.1 + 0.5 * random() : between(POUND.gap)
      if (last) bout = undefined
      return { shut, force, count, last }
    },
    /** A round came through. Returns true if that ended a bout. */
    hush(shut: Shut): boolean {
      if (bout?.shut !== shut) return false
      bout = undefined
      wait = between(POUND.hush)
      return true
    },
  }
}

/** The shut leaf a shot from inside the hall reaches, and how far off it is. */
export function doorHit(from: Vec, way: Vec): { shut: Shut; distance: number } | undefined {
  if (Math.abs(way[0]) < 1e-6) return
  const side = Math.sign(way[0])
  const distance = (side * HALL.wall - from[0]) / way[0]
  if (distance <= 0) return
  const y = from[1] + distance * way[1], z = from[2] + distance * way[2]
  const shut = SHUT.find(d => d.side === side && y > 0 && y < d.height && Math.abs(z - d.at) < d.width / 2)
  return shut && { shut, distance }
}

/** A shoulder against an old panelled door: the thump, the panel's own note,
 * then the latch and hinges chattering as the leaf settles. */
export function doorThud(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = new Float32Array(Math.ceil(sr * 0.62))
  const slap = band(random, sr, 160, 1500), scrape = band(random, sr, 500, 2600)
  const pitch = 2 * Math.PI * (0.92 + 0.16 * random())
  for (let i = 0; i < d.length; i++) {
    const t = i / sr
    d[i] = Math.sin(pitch * 108 * t) * Math.exp(-t / 0.085)
      + 0.5 * Math.sin(pitch * 187 * t) * Math.exp(-t / 0.06)
      + 0.28 * Math.sin(pitch * 331 * t) * Math.exp(-t / 0.035)
      + 1.5 * slap() * Math.exp(-t / 0.02) + 0.1 * scrape() * Math.exp(-t / 0.13)
  }
  for (let at = 0.05 + 0.02 * random(), size = 0.34; at < 0.42; at += 0.035 + 0.05 * random(), size *= 0.72) {
    const start = Math.floor(at * sr), note = 2 * Math.PI * (1350 + 900 * random())
    for (let i = 0; i < sr * 0.03; i++) {
      const t = i / sr
      d[start + i] += size * (Math.sin(note * t) * Math.exp(-t / 0.006) + 0.7 * slap() * Math.exp(-t / 0.009))
    }
  }
  const fade = Math.floor(sr * 0.04)
  for (let i = 0; i < fade; i++) d[d.length - 1 - i] *= i / fade
  return level(d, 0.88)
}

/** Sent on every blow. `at` is the middle of the leaf, `head` the frame above it. */
export interface DoorBlow { at: Vec; head: Vec; inward: Vec; width: number; force: number; voice: boolean }
