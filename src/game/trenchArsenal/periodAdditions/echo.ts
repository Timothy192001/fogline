// Where a shot is fired from, and the echo that comes back. Plain rules (no three, no Web Audio).
//
// The engine already does part of this for every flat (player) sound with a reverb send (audio.ts):
//  - a generic short room tail, and
//  - while `enclosed` (head below the parapet, or under the dugout's roof), dense slaps off two plank
//    walls ~2 m apart, over the first 0.22 s.
// So the echoes here never repeat those. They add only what the engine has no part for:
//  - open trench: the late return off no-man's-land, the traverses and the far tree line, from 0.22 s
//    on (sounds.ts's trench echo is silent before that), heard over the parapet: duller and a little
//    quieter with your head down, fullest stood up on the fire step or out on top.
//  - dugout: the boom of the timber room (its low modes) and the shot leaking back down the stairs,
//    all under 500 Hz in the first 0.22 s (the engine's slaps are the bright part).
// They play only with the period reports, which are recorded dry (synth.ts): the trench game's other
// gunshots carry their own tails, so nothing is doubled.

export type Space = 'open' | 'trench' | 'dugout'

export interface Where {
  space: Space
  /** 0 out in the open .. 1 boxed in (the engine's `enclosed`, set by the soundscape). */
  enclosed: number
}

export const ECHO = {
  /** The engine's wall slaps run to here (s): the trench echo starts after it. */
  slapsUntil: 0.22,
  /** Above this (Hz) the dugout echo stays quiet while the engine's slaps play. */
  dugoutLowUntil: 500,
  /** Send levels per unit of report loudness. */
  open: 0.62,
  trenchDown: 0.4,
  dugoutRoom: 0.58,
  /** Shot inside, a little of the field return still finds its way down the stairs. */
  dugoutLeak: 0.1,
  /** Playback rate with the head right down (the parapet takes the top off the return). */
  downRate: 0.93,
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : Number.isFinite(v) ? v : 0)

/** The space the player fires from. `roof`: under the dugout's roof; `trench`: inside the trenches. */
export function whereAt(roof: boolean, trench: boolean, enclosed: number): Where {
  if (roof) return { space: 'dugout', enclosed: 1 }
  return { space: trench ? 'trench' : 'open', enclosed: trench ? clamp01(enclosed) : 0 }
}

export interface EchoPlay { name: string; volume: number; rate: number }

/** The echo sends for one shot of `loudness` (the def's report volume, times its noise share: the muzzle cap's). */
export function echoPlan(w: Where, loudness: number): EchoPlay[] {
  const k = Math.max(0, Math.min(1.5, Number.isFinite(loudness) ? loudness : 0))
  if (k <= 0.01) return []
  if (w.space === 'dugout') {
    return [
      { name: 'period_echo_dugout', volume: ECHO.dugoutRoom * k, rate: 1 },
      { name: 'period_echo_trench', volume: ECHO.dugoutLeak * k, rate: ECHO.downRate },
    ]
  }
  const e = w.space === 'trench' ? clamp01(w.enclosed) : 0
  return [{
    name: 'period_echo_trench',
    volume: (ECHO.open + (ECHO.trenchDown - ECHO.open) * e) * k,
    rate: 1 + (ECHO.downRate - 1) * e,
  }]
}
