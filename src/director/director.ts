// Genre plan Step B2: the Director's pacing (after the published Left 4 Dead AI Director talk). It watches the
// player's intensity and decides when the next mob, special and quiet moment come: BUILD_UP -> SUSTAIN (3-5 s at
// the peak) -> FADE -> RELAX (30-45 s) -> BUILD_UP. It changes pacing, never zombie health or damage.
// Bosses are dealt from a shuffled deck and are never paused by pacing. Plain code: no three, no page (rule R6).

export type PaceState = 'BUILD_UP' | 'SUSTAIN' | 'FADE' | 'RELAX'
export type SpecialKind = 'howler' | 'gasbag' | 'stalker'
export type MusicLayer = 'calm' | 'tense' | 'fight' | 'boss'

/** Tim: the pacing numbers. Seconds, metres, zombies. */
export const DIRECTOR = {
  peak: 70,
  sustainSec: [3, 5] as [number, number],
  relaxSec: [30, 45] as [number, number],
  relaxExitIfProgressM: 40,
  /** FADE ends when intensity < peak x fadeBelow and no zombie is within fadeClearM. */
  fadeBelow: 0.5, fadeClearM: 10,
  mobEverySec: [90, 180] as [number, number],
  mobSize: [10, 18] as [number, number],
  /** Share of a mob placed behind the player (relative to the objective), never in sight. */
  mobBehindShare: 0.75,
  specialEverySec: { howler: [60, 120], gasbag: [70, 130], stalker: [90, 160] } as Record<SpecialKind, [number, number]>,
  bossDeck: ['brute', 'brute', 'none', 'none', 'mudborn'],
  bossEveryM: 120,
  /** Modes with no progress: a boss card every this many seconds. */
  bossEverySec: 240,
  phoneMobCap: 18,
  spawnMul: { BUILD_UP: 1, SUSTAIN: 1, FADE: 0.35, RELAX: 0.1 } as Record<PaceState, number>,
  /** Wanderers a minute at most while relaxing. */
  relaxWanderPerMin: 2,
  /** Intensity above which BUILD_UP plays the tense layer. */
  tenseAt: 30,
}

export interface DirectorInput {
  dt: number
  intensity: number
  /** Is any zombie within DIRECTOR.fadeClearM of the player? */
  zombieNear: boolean
  /** Metres moved toward the current objective so far (cumulative), or null in modes with no progress. */
  progressM: number | null
  /** The mode's own limit on zombies up at once (a mob is never bigger than this or the phone cap). */
  maxAlive: number
  /** A boss is alive (for the music). */
  bossAlive?: boolean
}

export interface DirectorOutput {
  state: PaceState
  spawnMul: number
  /** Zombies in a mob to send now (0 = none); place mobBehind of them behind the player, out of sight. */
  mobNow: number
  mobBehind: number
  specialNow: SpecialKind | null
  bossNow: string | null
  /** Most wanderers a minute right now (null = no limit beyond spawnMul). */
  wanderCapPerMin: number | null
  musicLayer: MusicLayer
}

/** A small seeded random (mulberry32): the same seed gives the same timeline. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const range = (r: () => number, [a, b]: [number, number]) => a + (b - a) * r()

/** A shuffled deck that never deals the same boss card on two draws in a row (also across reshuffles). */
export class BossDeck {
  private pile: string[] = []
  private last: string | null = null
  private readonly cards: string[]
  private readonly rnd: () => number
  constructor(cards: string[], rnd: () => number) { this.cards = cards.slice(); this.rnd = rnd }
  private shuffle(): void {
    this.pile = this.cards.slice()
    for (let i = this.pile.length - 1; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)); [this.pile[i], this.pile[j]] = [this.pile[j], this.pile[i]] }
  }
  draw(): string {
    if (!this.pile.length) this.shuffle()
    const top = this.pile.length - 1
    if (this.pile[top] !== 'none' && this.pile[top] === this.last) {
      let j = this.pile.findIndex((c) => c !== this.last)
      if (j < 0) { const rest = this.pile; this.shuffle(); this.pile = [...this.pile, ...rest]; j = this.pile.findIndex((c) => c !== this.last) }
      const k = this.pile.length - 1;
      [this.pile[k], this.pile[j]] = [this.pile[j], this.pile[k]]
    }
    const c = this.pile.pop()!
    this.last = c
    return c
  }
}

export class Director {
  state: PaceState = 'BUILD_UP'
  /** Seconds left in SUSTAIN or RELAX; seconds to the next mob, each special, the next boss (no-progress modes). */
  stateLeft = 0
  mobIn: number
  specialIn: Record<SpecialKind, number>
  bossIn: number
  private relaxFrom = 0
  private bossAtM: number
  private forcedMob = 0
  private afterRelaxMob = false
  readonly rnd: () => number
  readonly deck: BossDeck
  /** Seconds spent in each state (the simulator reads these). */
  readonly time: Record<PaceState, number> = { BUILD_UP: 0, SUSTAIN: 0, FADE: 0, RELAX: 0 }
  peaks = 0

  constructor(seed = 1, table = DIRECTOR) {
    this.t = table
    this.rnd = seeded(seed)
    this.mobIn = range(this.rnd, table.mobEverySec)
    this.specialIn = { howler: range(this.rnd, table.specialEverySec.howler), gasbag: range(this.rnd, table.specialEverySec.gasbag), stalker: range(this.rnd, table.specialEverySec.stalker) }
    this.bossIn = table.bossEverySec
    this.bossAtM = table.bossEveryM
    this.deck = new BossDeck(table.bossDeck, this.rnd)
  }
  private readonly t: typeof DIRECTOR

  /** A Gasbag burst: a mob comes now and the mob timer starts again (the Boomer rule). */
  forceMob(): void { this.forcedMob++; this.mobIn = range(this.rnd, this.t.mobEverySec) }
  /** Omen "Calm Before": RELAX for `sec`, then a mob of the biggest size. */
  calmBefore(sec: number): void { this.enter('RELAX'); this.stateLeft = sec; this.afterRelaxMob = true }

  private enter(s: PaceState, progressM: number | null = null): void {
    this.state = s
    if (s === 'SUSTAIN') { this.stateLeft = range(this.rnd, this.t.sustainSec); this.peaks++ }
    if (s === 'RELAX') { this.stateLeft = range(this.rnd, this.t.relaxSec); this.relaxFrom = progressM ?? 0 }
  }

  update(i: DirectorInput): DirectorOutput {
    const t = this.t, dt = i.dt
    this.time[this.state] += dt
    // pacing state
    switch (this.state) {
      case 'BUILD_UP': if (i.intensity >= t.peak) this.enter('SUSTAIN'); break
      case 'SUSTAIN': if ((this.stateLeft -= dt) <= 0) this.state = 'FADE'; break
      case 'FADE': if (i.intensity < t.peak * t.fadeBelow && !i.zombieNear) this.enter('RELAX', i.progressM); break
      case 'RELAX': {
        this.stateLeft -= dt
        const moved = i.progressM !== null && i.progressM - this.relaxFrom >= t.relaxExitIfProgressM
        if (this.stateLeft <= 0 || moved) {
          this.state = 'BUILD_UP'
          if (this.afterRelaxMob) { this.afterRelaxMob = false; this.forcedMob++; this.forceMax = true }
        }
        break
      }
    }
    const threat = this.state === 'BUILD_UP' || this.state === 'SUSTAIN'
    const cap = Math.max(0, Math.min(t.phoneMobCap, i.maxAlive))
    // mobs: their timer runs all the time but only goes off in full threat (held until then)
    let mobNow = 0
    this.mobIn -= dt
    if (this.forcedMob > 0) {
      this.forcedMob--
      mobNow = this.forceMax ? cap : Math.min(cap, Math.round(range(this.rnd, t.mobSize)))
      this.forceMax = false
    } else if (this.mobIn <= 0 && threat) {
      mobNow = Math.min(cap, Math.round(range(this.rnd, t.mobSize)))
      this.mobIn = range(this.rnd, t.mobEverySec)
    }
    // specials: each on its own timer, one a frame, only in full threat
    let specialNow: SpecialKind | null = null
    for (const k of ['howler', 'gasbag', 'stalker'] as SpecialKind[]) {
      this.specialIn[k] -= dt
      if (!specialNow && threat && this.specialIn[k] <= 0) { specialNow = k; this.specialIn[k] = range(this.rnd, t.specialEverySec[k]) }
    }
    // bosses: never paused
    let bossNow: string | null = null
    if (i.progressM !== null) {
      if (i.progressM >= this.bossAtM) { this.bossAtM += t.bossEveryM; const c = this.deck.draw(); if (c !== 'none') bossNow = c }
    } else if ((this.bossIn -= dt) <= 0) {
      this.bossIn += t.bossEverySec
      const c = this.deck.draw(); if (c !== 'none') bossNow = c
    }
    // a trickle while relaxing
    let wanderCapPerMin: number | null = null
    if (this.state === 'RELAX') wanderCapPerMin = t.relaxWanderPerMin
    const musicLayer: MusicLayer = i.bossAlive || bossNow ? 'boss'
      : this.state === 'SUSTAIN' || i.intensity >= t.peak ? 'fight'
        : this.state === 'RELAX' ? 'calm'
          : this.state === 'FADE' || i.intensity >= t.tenseAt ? 'tense' : 'calm'
    return {
      state: this.state, spawnMul: t.spawnMul[this.state], mobNow, mobBehind: Math.round(mobNow * t.mobBehindShare),
      specialNow, bossNow, wanderCapPerMin, musicLayer,
    }
  }
  private forceMax = false
}
