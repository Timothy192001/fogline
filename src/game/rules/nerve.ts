// Nerve (Step 71): how steady the player is. 0..100. It drifts toward a level set by what's around (fog, the dark,
// a Howler near, being hurt pull it down; squad men and lanterns near hold it up) and jumps with what happens
// (a man dying near you, a hit, a kill, a tot of rum). Low nerve: the aim wanders, reloads drag, the sound dulls and
// the heart pounds; very low, the hands shake.
// Plain code: no three, no page.

/** Tim: change these. */
export const NERVE = {
  start: 80,
  /** Where nerve settles with nothing good or bad around. */
  calm: 78,
  /** Points a second it moves toward where it would settle: [falling, rising]. */
  drift: [1.2, 0.8] as [number, number],
  /** Pulls on where it settles (points). fog and dark: at full (1); hurt: at 0 health (scaled by health lost). */
  fog: -14,
  dark: -12,
  howler: -22,
  /** How near a Howler (m) must be to count. */
  howlerNear: 22,
  hurt: -24,
  /** Each squad man within `menNear` m, up to `menMax` of them. */
  man: 5,
  menNear: 9,
  menMax: 3,
  /** A lantern within `lanternNear` m. */
  lantern: 10,
  lanternNear: 7,
  /** Jumps (points). `manDied`: a squad man dies within `diedNear` m. */
  manDied: -20,
  diedNear: 25,
  hit: -3,
  kill: 1.2,
  rum: 25,
  /** At dawn (Last Stand): a night's sleep brings it back to `dawn`; hot meals add, too few beds take away. */
  dawn: 72,
  hotMeal: 8,
  noBed: -15,
  /** Below `shaken` the effects start; below `panic` the hands shake as well. */
  shaken: 40,
  panic: 15,
  /** At 0 nerve: look drift (radians a frame, like the needs'), reload time x, muffle (0..1), heartbeat (0..1). */
  sway: 0.0016,
  reload: 1.3,
  muffle: 0.3,
  /** The hand tremor at 0 nerve (fast, small). */
  tremor: 0.0012,
  /** Hold the Line: the pulls and jumps that make it worse are this much milder. */
  holdMild: 0.6,
}

export interface NerveAround {
  /** Fog thickness 0..1 (beyond the usual). */
  fog: number
  /** How dark 0..1. */
  dark: number
  /** Distance (m) to the nearest Howler (Infinity: none). */
  howler: number
  /** Health share 0..1. */
  health: number
  /** Squad men within reach. */
  men: number
  /** A lantern within reach. */
  lantern: boolean
  /** Hold the Line (milder). */
  hold?: boolean
  /** Step 74: a squad man's traits: the bad pulls x this (Steady 0.5, Jumpy 1.6). */
  badMul?: number
}

const clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(b, x))

/** Where nerve settles with this around. */
export function settle(a: NerveAround): number {
  const N = NERVE, k = (a.hold ? N.holdMild : 1) * (a.badMul ?? 1)
  const bad = N.fog * clamp(a.fog, 0, 1) + N.dark * clamp(a.dark, 0, 1) + (a.howler <= N.howlerNear ? N.howler * (1 - a.howler / N.howlerNear * 0.5) : 0) + N.hurt * (1 - clamp(a.health, 0, 1))
  const good = N.man * Math.min(N.menMax, Math.max(0, a.men)) + (a.lantern ? N.lantern : 0)
  return clamp(N.calm + bad * k + good, 0, 100)
}

/** One step toward where it settles. */
export function drift(n: number, target: number, dt: number): number {
  const [down, up] = NERVE.drift
  if (n > target) return Math.max(target, n - down * dt)
  return Math.min(target, n + up * dt)
}

export type NerveEvent = 'manDied' | 'hit' | 'kill' | 'rum'

/** A jump for something that happened. */
export function jolt(n: number, e: NerveEvent, hold = false): number {
  const d = NERVE[e]
  return clamp(n + (d < 0 && hold ? d * NERVE.holdMild : d), 0, 100)
}

/** Nerve at dawn after the day (`fed`: hot meals from the kitchen; `noBedShare`: men without a bed, 0..1). */
export function dawnNerve(hotMeals: boolean, noBedShare: number): number {
  return clamp(NERVE.dawn + (hotMeals ? NERVE.hotMeal : 0) + NERVE.noBed * clamp(noBedShare, 0, 1), 0, 100)
}

export interface NerveEffects { shake: number; reloadMul: number; muffle: number; heart: number; tremor: number }

/** What low nerve does (nothing above `shaken`). */
export function nerveEffects(n: number): NerveEffects {
  const N = NERVE
  const s = clamp((N.shaken - n) / N.shaken, 0, 1) // 0 at shaken .. 1 at 0
  const p = clamp((N.panic - n) / N.panic, 0, 1)
  return { shake: N.sway * s, reloadMul: 1 + (N.reload - 1) * s, muffle: N.muffle * s, heart: s, tremor: N.tremor * p }
}

/** A word for the Kit screen ('' when steady). */
export function nerveWord(n: number): string {
  return n < NERVE.panic ? 'Panicking' : n < NERVE.shaken ? 'Shaken' : n < 60 ? 'Uneasy' : ''
}

/** A saved nerve (-1 or junk: a fresh start). */
export function loadNerve(x: unknown): number {
  return typeof x === 'number' && isFinite(x) && x >= 0 ? clamp(x, 0, 100) : NERVE.start
}
