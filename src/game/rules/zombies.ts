// The zombies' numbers (plan Step 33: the rules core): health, pace, how hard and how often they hit. Plain data
// shared by the game (zombie.ts, waves.ts) and the simulator (tools/sim.ts).
import type { Kind } from './waves.ts'

/** Tim: zombie numbers by kind. Health points, metres per second, seconds. */
export const ZOMBIES = {
  /** Health (a torso or pelvis hit takes the full damage; a limb hit `limbShare` of it). */
  hp: { shambler: 150, runner: 110, crawler: 150, tank: 420, howler: 70, gasbag: 160, stalker: 90 } as Record<Kind, number>,
  limbShare: 0.45,
  /** Each limb's own health (a limb that runs out comes off; a leg: it crawls from then on). Forearms and shins 0.8 of these. */
  arm: { normal: 60, tank: 140 }, leg: { normal: 65, tank: 160 },
  /** Walking pace [min, max]; crawling: a crawler born that way, anyone else whose legs went. */
  speed: { shambler: [0.8, 1.2], runner: [3.1, 3.7], crawler: [0.8, 1.2], tank: [0.8, 0.8], howler: [1.2, 1.5], gasbag: [0.55, 0.7], stalker: [3.6, 4.2] } as Record<Kind, [number, number]>,
  crawl: { crawler: 0.95, other: 0.55 },
  /** Damage of one blow, and seconds between blows; crawling hits are this share as hard. */
  hit: { shambler: 12, runner: 9, crawler: 8, tank: 30, howler: 7, gasbag: 6, stalker: 9 } as Record<Kind, number>,
  hitEvery: { shambler: 1.4, runner: 0.9, crawler: 1.4, tank: 1.4, howler: 1.2, gasbag: 1.6, stalker: 0.8 } as Record<Kind, number>,
  crawlHit: 0.7,
  /** In wire they slow to this share of their pace (crawlers slip under). */
  wireSlow: { normal: 0.28, tank: 0.55 },
}

/** A new zombie's pace for a 0..1 roll. */
export function zombieSpeed(kind: Kind, roll: number): number {
  const [a, b] = ZOMBIES.speed[kind]
  return a + (b - a) * roll
}

/** One blow's damage. */
export function blowDamage(kind: Kind, crawling: boolean): number {
  return ZOMBIES.hit[kind] * (crawling ? ZOMBIES.crawlHit : 1)
}

/** Health left after a hit of `amount` on `part` ('head' kills outright). */
export function afterHit(hp: number, part: 'head' | 'body' | 'limb', amount: number): number {
  if (part === 'head') return 0
  return hp - (part === 'body' ? amount : amount * ZOMBIES.limbShare)
}

/** Tim: the Howler (Step 50). It keeps `keep` m [near, far] from whoever it's after; when it can see the player it
 *  stands and screams for `scream` s, at most every `every` s. The scream carries `radius` m (every pack in reach
 *  turns to it), stuns the player within `stun.radius` m for up to `stun.max` s (blurred view, slow aim), and calls
 *  `calls` [min, max] more out of the fog (runners at `callRunners` of them). After `screams` screams it stops
 *  hanging back and comes in like the rest. */
export const HOWLER = {
  keep: [18, 28] as [number, number],
  every: 14, scream: 1.7, radius: 160, loudness: 1,
  stun: { radius: 8, max: 2.5, look: 0.35 },
  calls: [3, 6] as [number, number], callRunners: 0.3,
  screams: 3,
}

/** Seconds of stun from a scream `d` m away (0 beyond the radius; the full stun right beside it). */
export function howlStun(d: number): number {
  const r = HOWLER.stun.radius
  return d >= r ? 0 : HOWLER.stun.max * (0.4 + 0.6 * (1 - Math.max(0, d) / r))
}

/** How many one scream calls out of the fog, for a 0..1 roll. */
export function howlCalls(roll: number): number {
  const [a, b] = HOWLER.calls
  return Math.min(b, a + Math.floor(roll * (b - a + 1)))
}

/** What the Howler wants to do `d` m from its target: come closer, back off, or hold (side-step). */
export function howlerMove(d: number): 'in' | 'back' | 'hold' {
  return d > HOWLER.keep[1] ? 'in' : d < HOWLER.keep[0] ? 'back' : 'hold'
}
