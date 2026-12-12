// Nests (plan Step 83): plain rules, tested. In Last Stand, mounds grow in shell holes out in no-man's-land: three at
// first, more as the nights go on. Each living nest sends out a zombie every so often all night. To destroy one, plant
// a demolition charge on it (made at the Workshop, or found) and get clear: while the fuse burns the nest pours them
// out. When it blows, it's gone for the rest of the campaign, and so are the zombies it sent. Blowing them all is a
// way to win (Step 85).

export interface NestSpot { id: string; x: number; z: number }

/** Tim: where they grow, when, how many they send, the charge. Metres, seconds. */
export const NESTS = {
  spots: [
    { id: 'n1', x: -8, z: -50 }, { id: 'n2', x: 18, z: -40 }, { id: 'n3', x: -88, z: -56 },
    { id: 'n4', x: 58, z: -52 }, { id: 'n5', x: 86, z: -74 },
  ] as NestSpot[],
  /** [from night, how many have grown]: the first in the list come first. */
  grow: [[1, 3], [4, 4], [7, 5]] as [number, number][],
  /** Seconds between two zombies from one nest in the night; and while a charge's fuse burns on it. */
  every: 40,
  swarmEvery: 2.2,
  /** Holding use to plant the charge (s), how near you must be (m), and the fuse (s). */
  plantSec: 2.5, reach: 2.4, fuse: 25,
  /** The blast: everything inside `kill` m dies; out to `radius` m it's hurt; you and the men within `hurt` m too. */
  blast: { kill: 6, radius: 14, damage: 700, hurt: 12 },
  /** From this night a nest sends runners too (one in `runnerOneIn`). */
  runnersFrom: 8, runnerOneIn: 3,
}

/** The nests growing on night n (those blown up are gone for good). */
export function nestsOn(night: number, gone: readonly string[]): NestSpot[] {
  let n = 0
  for (const [from, k] of NESTS.grow) if (night >= from) n = k
  return NESTS.spots.slice(0, n).filter((s) => !gone.includes(s.id))
}

/** About how many extra zombies the nests send in a night of `nightSec` seconds. */
export function extraPerNight(nests: number, nightSec: number): number {
  return Math.round(nests * (nightSec / NESTS.every))
}

/** What a nest sends next on night n (`roll` 0..1). */
export function nestKind(night: number, roll: number): 'shambler' | 'runner' {
  return night >= NESTS.runnersFrom && roll < 1 / NESTS.runnerOneIn ? 'runner' : 'shambler'
}

/** How much the blast hurts the player or a man `d` m away (health points). */
export function blastHurt(d: number): number {
  const B = NESTS.blast
  return d >= B.hurt ? 0 : Math.round(140 * (1 - d / B.hurt) ** 1.5)
}

/** A charge on a nest: counts down; true the moment it blows. */
export class Fuse {
  left: number
  readonly id: string
  constructor(id: string, secs = NESTS.fuse) { this.id = id; this.left = secs }
  step(dt: number): boolean { const was = this.left; this.left -= dt; return was > 0 && this.left <= 0 }
}

export function loadNests(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const ids = NESTS.spots.map((s) => s.id)
  return [...new Set(raw.filter((x): x is string => typeof x === 'string' && ids.includes(x)))]
}
