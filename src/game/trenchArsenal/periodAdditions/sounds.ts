// The period sound bank: every name the period additions add to the trench game's audio, how many
// takes of each, and how to make one. New names only: the trench's own sounds (sfx.ts SFX, its CC0
// recordings in RECORDED, the aliases in audio.ts) are never redefined, so nothing plays twice and no
// recording is covered over. No three; Web Audio only inside `makers` (called by the audio manager).
import { carbineReport, dugoutEcho, mechanism, officerReport, trenchEcho, type Mechanism } from './synth.ts'
import { REPORT } from './variants.ts'
import { ECHO } from './echo.ts'

export interface PeriodSound {
  /** Takes made (repeats pick one at random); on low quality only the first `low`. */
  takes: number
  low: number
  make(sr: number, seed: number): Float32Array
}

const mech = (kind: Mechanism, takes = 2): PeriodSound => ({ takes, low: 1, make: (sr, seed) => mechanism(sr, kind, seed) })

export const PERIOD_SOUNDS: Record<string, PeriodSound> = {
  // the reports (combat.ts plays the def's `sound` for each player shot)
  [REPORT.carbine]: { takes: 3, low: 2, make: carbineReport },
  [REPORT.officer]: { takes: 3, low: 2, make: officerReport },
  // where they were fired (echo.ts)
  period_echo_trench: { takes: 2, low: 1, make: (sr, seed) => trenchEcho(sr, seed, ECHO.slapsUntil + 0.02) },
  period_echo_dugout: { takes: 2, low: 1, make: (sr, seed) => dugoutEcho(sr, seed, ECHO.dugoutLowUntil) },
  // the period actions: a vocabulary for the trench guns' animations to cue by name
  period_bolt_lift: mech('bolt_lift'),
  period_bolt_draw: mech('bolt_draw'),
  period_bolt_push: mech('bolt_push'),
  period_bolt_turn: mech('bolt_turn'),
  period_cyl_open: mech('cyl_open', 1),
  period_cyl_eject: mech('cyl_eject'),
  period_cyl_spin: mech('cyl_spin', 1),
  period_cyl_close: mech('cyl_close', 1),
  period_pump_back: mech('pump_back'),
  period_pump_fwd: mech('pump_fwd'),
  period_pan_latch: mech('pan_latch', 1),
  period_pan_lift: mech('pan_lift', 1),
  period_pan_seat: mech('pan_seat', 1),
  period_pan_advance: mech('pan_advance', 3),
  period_stock_clip: mech('stock_clip', 1),
}

/** The order they are made in after the first tap: the reports first (a variant can be fired at once). */
export const MAKE_ORDER = Object.keys(PERIOD_SOUNDS).sort((a, b) => rank(a) - rank(b))
function rank(n: string): number { return n === REPORT.carbine || n === REPORT.officer ? 0 : n.startsWith('period_echo') ? 1 : 2 }

/** The takes of one sound as PCM (low quality: fewer takes). */
export function takesOf(name: string, sr: number, low: boolean): Float32Array[] {
  const s = PERIOD_SOUNDS[name]
  if (!s) return []
  const n = Math.max(1, low ? s.low : s.takes)
  return Array.from({ length: n }, (_, i) => s.make(sr, i + 1))
}

/** The audio manager's maker for a name: Web Audio buffers from the PCM. */
export function makerFor(name: string, low: boolean): (ctx: BaseAudioContext) => AudioBuffer[] {
  return (ctx) => takesOf(name, ctx.sampleRate, low).map((pcm) => {
    const b = ctx.createBuffer(1, pcm.length, ctx.sampleRate)
    b.getChannelData(0).set(pcm)
    return b
  })
}
