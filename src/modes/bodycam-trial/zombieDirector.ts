// Bodycam Trial zombies: how many, when and where. Pure (no three, no DOM).
// Counts stay modest so a phone keeps its frame rate: every zombie is one skinned draw call plus its shadow.

export interface Budget {
  /** Most zombies on their feet at once. */
  alive: number
  /** Most bodies left lying (older ones are cleared when out of sight). */
  corpses: number
  /** Most ragdolls simulating at once (extra deaths queue behind the cap by settling instantly). */
  ragdolls: number
}

export const DIRECTOR = {
  phone: { alive: 3, corpses: 4, ragdolls: 2 } as Budget,
  desktop: { alive: 5, corpses: 7, ragdolls: 4 } as Budget,
  /** Bodies already lying in the corridors and zombies already up when the trial opens. */
  startCorpses: 2,
  startAlive: 2,
  firstSpawn: 4,
  interval: [3.5, 7] as const,
  /** Spawn distance from the player (m). */
  minDist: 4,
  maxDist: 12,
  /** Seconds a body must have been lying before it may be cleared. */
  corpseMinAge: 8,
}

export function budget(o: { coarse: boolean; quality: string }): Budget {
  return o.coarse || o.quality === 'low' ? { ...DIRECTOR.phone } : { ...DIRECTOR.desktop }
}

export interface SpawnCandidate {
  x: number
  y: number
  z: number
  /** Horizontal distance from the player. */
  dist: number
  /** Cosine between the camera's horizontal view and the direction to the candidate. */
  view: number
  /** Placed by a level module (scene object with userData.bodycamZombieSpawn). */
  marker?: boolean
}

/** Higher is better; -Infinity rejects. Out of the camera's view and out past the flashlight's bright core
 *  wins, so a zombie is found shambling out of the dark rather than appearing in the beam. */
export interface SpawnRules {
  minDist?: number
  /** The opening placement may stand one in plain view if it is far down the corridor in the dark. */
  inView?: boolean
}

export function scoreSpawn(c: SpawnCandidate, random: number, rules: SpawnRules = {}): number {
  if (c.dist < (rules.minDist ?? DIRECTOR.minDist) || c.dist > DIRECTOR.maxDist * (c.marker ? 1.6 : 1)) return -Infinity
  // In plain view and close enough to see clearly: refuse.
  if (c.view > 0.72 && c.dist < (rules.inView ? 4.5 : 7)) return -Infinity
  if (rules.inView) return random + c.dist * 0.3 + (c.view > 0.72 ? 2 : 0)
  let s = random * 1.5
  if (c.marker) s += 3
  s += c.view < 0.5 ? 2 : 0
  s += Math.min(c.dist, 10) * 0.15
  return s
}

export function pickSpawn<T extends SpawnCandidate>(candidates: readonly T[], random: () => number, rules?: SpawnRules): T | null {
  let best: T | null = null, bs = -Infinity
  for (const c of candidates) {
    const s = scoreSpawn(c, random(), rules)
    if (s > bs) { bs = s; best = c }
  }
  return best
}

export class Director {
  private next = DIRECTOR.firstSpawn
  spawned = 0
  private random: () => number

  constructor(random: () => number) {
    this.random = random
  }

  /** Returns true when a zombie should be spawned this frame. */
  tick(dt: number, alive: number, cap: Budget): boolean {
    this.next -= dt
    if (this.next > 0) return false
    if (alive >= cap.alive) {
      this.next = 0.5
      return false
    }
    const [a, b] = DIRECTOR.interval
    // A little quicker while the corridor is empty.
    this.next = (a + (b - a) * this.random()) * (alive === 0 ? 0.5 : 1)
    this.spawned++
    return true
  }

  /** Retry soon if a spawn found no room. */
  retry() { this.next = 0.6 }
}

export interface CorpseInfo { age: number; inView: boolean; dist: number }

/** Which body to clear when over the cap: the oldest one out of view; never one the player can see. */
export function corpseToClear(corpses: readonly CorpseInfo[], cap: number): number {
  if (corpses.length <= cap) return -1
  let best = -1, score = -Infinity
  corpses.forEach((c, i) => {
    if (c.inView || c.age < DIRECTOR.corpseMinAge) return
    const s = c.age + c.dist * 2
    if (s > score) { score = s; best = i }
  })
  return best
}
