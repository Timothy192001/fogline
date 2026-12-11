// Wave makeup for Hold the Line: plain rules with no graphics, shared by the game (waves.ts) and tests.
// Wave n has 6 + 4n zombies (+n more on every 5th, "big push" wave, which also brings tanks).
// Shamblers from the start, crawlers from wave 2, runners from wave 3, tanks on waves 5, 10, 15...

export type Kind = 'shambler' | 'runner' | 'crawler' | 'tank'

/** Tuning for the wave makeup (Tim: change these). */
export const WAVES = {
  base: 6,
  perWave: 4,
  /** Every this-many waves is a big push with tanks. */
  bigEvery: 5,
  crawlersFrom: 2,
  /** Share of each wave that crawls (from crawlersFrom). */
  crawlerShare: 0.15,
  runnersFrom: 3,
  /** Runner share grows by this much per wave after runnersFrom - 1, up to runnerMax. */
  runnerStep: 0.06,
  runnerMax: 0.32,
  /** Seconds before wave 1, and the break between waves. */
  firstBreak: 4, breakSec: 14,
  /** Seconds between zombies coming out of the fog [min, max]; on a big push, this. */
  spawnGap: [0.6, 1.2] as [number, number], bigGap: 0.4,
  /** How far out (m from the trench) they appear [min, max]. */
  spawnDist: [70, 85] as [number, number],
  /** At most this many up at once, by the phone's speed (perf tier). */
  maxAlive: { low: 14, medium: 18, high: 24 },
}

export const isBig = (n: number): boolean => n % WAVES.bigEvery === 0

/** How many zombies come in wave n (tanks included). */
export function waveSize(n: number): number {
  return WAVES.base + n * WAVES.perWave + (isBig(n) ? n : 0)
}

/** How many tanks come in wave n. */
export function tanksIn(n: number): number {
  return isBig(n) ? 1 + Math.floor(n / WAVES.bigEvery) : 0
}

/** The kinds in wave n, shuffled (tanks come in the middle of a wave, not first). `rnd` returns 0..1. */
export function waveMakeup(n: number, rnd: () => number = Math.random): Kind[] {
  const q: Kind[] = []
  const tanks = tanksIn(n)
  for (let i = 0; i < tanks; i++) q.push('tank')
  const rest = waveSize(n) - tanks
  const runShare = n >= WAVES.runnersFrom ? Math.min(WAVES.runnerMax, (n - WAVES.runnersFrom + 1) * WAVES.runnerStep) : 0
  for (let i = 0; i < rest; i++) {
    const r = rnd()
    if (r < runShare) q.push('runner')
    else if (n >= WAVES.crawlersFrom && r > 1 - WAVES.crawlerShare) q.push('crawler')
    else q.push('shambler')
  }
  // Fisher-Yates shuffle
  for (let i = q.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[q[i], q[j]] = [q[j], q[i]]
  }
  return q
}
