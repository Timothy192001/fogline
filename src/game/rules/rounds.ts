// Round scaling (plan Step 34): plain rules, tested, shared by the game (waves.ts) and the simulator. How many
// zombies a round brings, how tough they are, the mix of kinds, the specials' places, and how many may be up at
// once. One table, `ROUNDS`, and a few formulas over it. ("Round" and "wave" mean the same thing.)
//
// Round n brings 6 + 4n zombies (+n more on a big push, every 5th round, which also brings tanks). Their health
// rises gently to round 10 (+2.5% a round), then faster (+6% a round). Crawlers from round 2, runners from round 3
// (a growing share). The specials each have a slot here, empty until their own step adds them.

export type Kind = 'shambler' | 'runner' | 'crawler' | 'tank'
/** Special zombies still to come (Steps 50-54): their rounds are reserved here; share 0 until then. */
export type Special = 'howler' | 'gasbag' | 'stalker' | 'brute'

/** Tim: round numbers. */
export const ROUNDS = {
  /** Zombies in round n: base + perRound * n to round `countKnee`, then + latePerRound a round (they get tougher
   *  instead: see health), and n more on a big push. */
  base: 6, perRound: 4, countKnee: 10, latePerRound: 1.5,
  /** Every this-many rounds is a big push with tanks: 1 + n / bigEvery of them. */
  bigEvery: 5,
  /** Crawlers from this round, as this share of the rest. */
  crawlersFrom: 2, crawlerShare: 0.15,
  /** Runners from this round; their share grows by `runnerStep` a round up to `runnerMax`. */
  runnersFrom: 3, runnerStep: 0.06, runnerMax: 0.32,
  /** Health: x(1 + gentle * (n - 1)) to round `knee`, then + steep a round after it. */
  health: { gentle: 0.005, knee: 10, steep: 0.012 },
  /** At most this many up at once: start + perRound * n, never more than the phone allows (WAVES.maxAlive). */
  alive: { start: 16, perRound: 1 },
  /** The specials: from which round, and what share of a round (0 until their step: Howler 50, Gasbag 51,
   *  Stalker 53, Brute 54). */
  specials: {
    howler: { from: 8, share: 0 },
    gasbag: { from: 6, share: 0 },
    stalker: { from: 12, share: 0 },
    brute: { from: 10, share: 0 },
  } as Record<Special, { from: number; share: number }>,
}

export const isBig = (n: number): boolean => n > 0 && n % ROUNDS.bigEvery === 0

/** How many zombies come in round n (tanks included). */
export function roundSize(n: number): number {
  n = Math.max(1, Math.floor(n))
  const R = ROUNDS, k = R.countKnee
  return R.base + Math.round(Math.min(n, k) * R.perRound + Math.max(0, n - k) * R.latePerRound) + (isBig(n) ? n : 0)
}

/** How many tanks come in round n. */
export function tanksIn(n: number): number {
  return isBig(n) ? 1 + Math.floor(n / ROUNDS.bigEvery) : 0
}

/** Share of a round's ordinary zombies that run. */
export function runnerShare(n: number): number {
  return n >= ROUNDS.runnersFrom ? Math.min(ROUNDS.runnerMax, (n - ROUNDS.runnersFrom + 1) * ROUNDS.runnerStep) : 0
}

/** Health multiplier for round n (1 on round 1). */
export function healthMul(n: number): number {
  const h = ROUNDS.health
  n = Math.max(1, n)
  return n <= h.knee ? 1 + h.gentle * (n - 1) : 1 + h.gentle * (h.knee - 1) + h.steep * (n - h.knee)
}

/** At most this many up at once in round n, on a phone that allows `cap`. */
export function maxAliveFor(n: number, cap: number): number {
  return Math.max(1, Math.min(cap, ROUNDS.alive.start + ROUNDS.alive.perRound * Math.max(1, n)))
}

/** The specials that may come in round n (with a share above 0). */
export function specialsFor(n: number): Special[] {
  return (Object.keys(ROUNDS.specials) as Special[]).filter((s) => n >= ROUNDS.specials[s].from && ROUNDS.specials[s].share > 0)
}

/** The kinds in round n, shuffled (tanks come in the middle of a round, not first). `rnd` returns 0..1. */
export function roundMakeup(n: number, rnd: () => number = Math.random): Kind[] {
  const q: Kind[] = []
  const tanks = tanksIn(n)
  for (let i = 0; i < tanks; i++) q.push('tank')
  const rest = roundSize(n) - tanks
  const runShare = runnerShare(n)
  for (let i = 0; i < rest; i++) {
    const r = rnd()
    if (r < runShare) q.push('runner')
    else if (n >= ROUNDS.crawlersFrom && r > 1 - ROUNDS.crawlerShare) q.push('crawler')
    else q.push('shambler')
  }
  // Fisher-Yates shuffle
  for (let i = q.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[q[i], q[j]] = [q[j], q[i]]
  }
  return q
}
