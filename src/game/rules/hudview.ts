// Step 90: what the HUD shows, with no picture: the round counter's words and chalk tally, the HUD size, and when the
// compass and stamina line are worth showing. hud.ts draws it; style.css places it.

export const HUD = {
  /** The "HUD size" setting: how much bigger or smaller every HUD readout is drawn (the crosshair stays the same). */
  sizes: { small: 0.85, normal: 1, large: 1.2 } as Record<string, number>,
  /** Rounds up to this many are drawn as chalk tally marks; after that, a number. */
  tallyUpTo: 5,
  /** The stamina line hides once stamina is at least this full. */
  staminaFull: 0.999,
  /** Chalk tally: stroke height, gap between strokes, the most a stroke leans or wobbles (in the svg's units). */
  tally: { h: 18, gap: 6, lean: 1.4, wobble: 1.2 },
}

export type HudSize = 'small' | 'normal' | 'large'

/** The scale for a HUD size (unknown sizes: normal). */
export function hudScale(size: string): number {
  return HUD.sizes[size] ?? 1
}

export interface RoundView {
  /** Small caps label over the counter: 'Round' or 'Stand to' ('' hides the counter). */
  label: string
  /** 1..5 chalk tally marks, 0 for none. */
  tally: number
  /** The round as a number past the tally ('' when tallied). */
  num: string
  /** The small line beside it: "8 left", "held · next in 12", "round 10 in 3". */
  line: string
}

/** The Hold the Line round counter. `wave` is the round being fought (or last fought, in a break), `from` the round
 *  the run started at (Step 89's Start at round 10 sets wave 9 before its first round). */
export function roundView(wave: number, left: number, breakIn: number | null, from = 1): RoundView {
  const secs = breakIn === null ? 0 : Math.max(0, Math.ceil(breakIn))
  if (wave < Math.max(1, from)) {
    if (breakIn === null) return { label: '', tally: 0, num: '', line: '' }
    return { label: 'Stand to', tally: 0, num: '', line: from > 1 ? `round ${from} in ${secs}` : `first round in ${secs}` }
  }
  const tally = wave <= HUD.tallyUpTo ? wave : 0
  const num = tally ? '' : String(wave)
  return { label: 'Round', tally, num, line: breakIn !== null ? `held · next in ${secs}` : `${Math.max(0, left)} left` }
}

/** Chalk strokes for `n` tally marks (1..5): [x1, y1, x2, y2] each; the fifth is a slash across the first four.
 *  A fixed wobble per stroke so it looks hand-drawn but doesn't jitter from frame to frame. */
export function tallyStrokes(n: number): [number, number, number, number][] {
  const T = HUD.tally
  const k = Math.max(0, Math.min(HUD.tallyUpTo, Math.floor(n)))
  const out: [number, number, number, number][] = []
  const w = (i: number, s: number) => Math.sin(i * 12.9898 + s * 78.233) * 0.5 // −0.5..0.5, fixed per stroke
  for (let i = 0; i < Math.min(4, k); i++) {
    const x = 3 + i * T.gap
    out.push([+(x + w(i, 1) * T.lean).toFixed(1), +(1 + w(i, 2) * T.wobble).toFixed(1), +(x - w(i, 3) * T.lean).toFixed(1), +(T.h + 1 + w(i, 4) * T.wobble).toFixed(1)])
  }
  if (k === 5) out.push([0, +(T.h - 2).toFixed(1), +(3 + 3 * T.gap + 4).toFixed(1), 4])
  return out
}

/** The width of the tally drawing for `n` marks (the svg's viewBox width). */
export function tallyWidth(n: number): number {
  const k = Math.max(1, Math.min(4, n))
  return n >= 5 ? 3 + 3 * HUD.tally.gap + 6 : 3 + (k - 1) * HUD.tally.gap + 4
}

/** Is the compass worth showing? Last Stand: always (raids, the HQ). Hold the Line: once the ruin is open (the Crate
 *  can be over there), or when you're out past the line and need the way home. */
export function showCompass(mode: string, ruinOpen: boolean, outPastLine: boolean): boolean {
  return mode !== 'hold' || ruinOpen || outPastLine
}
