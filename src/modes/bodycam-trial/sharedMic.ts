// The foley and the radio run through separate audio graphs, but the wearer
// has one microphone. A shot shuts the gain on the foley's side, and until now
// the radio on the vest talked straight over it at full level. This is what
// that gain does after a shot, for the side that never hears the pistol.
// No Web Audio import, so node can test it.
import { dbToGain } from '../../engine/mix.ts'

/** What foleyMic.ts does to a faint tone under the trial's own pistol
 * recordings, with effects at full and the three takes averaged. Measure the
 * tone: the compressor's own meter falls back more slowly than its gain.
 * Seconds after the shot, decibels. */
export const SHUT: readonly (readonly [after: number, db: number])[] = [
  [0, 0], [0.01, -22], [0.2, -18.5], [0.3, -15], [0.4, -11.5], [0.5, -8.4],
  [0.7, -5.8], [0.9, -2.9], [1.2, -0.6], [1.5, 0],
]

/** A quieter pistol shuts it less. This many dB for each dB off the slider. */
const FOLLOWS = 0.7

/** How far this shot shuts the gain, 0 to 1, from the level of the effects bus. */
export function shutDepth(effects: number) {
  if (!(effects > 0)) return 0
  return Math.min(1, Math.max(0, 1 - FOLLOWS * 20 * Math.log10(effects) / SHUT[1][1]))
}

export interface Point { at: number; gain: number }

/** Tracks the gain across a string of shots. Each one shuts it again from
 * wherever it had recovered to, so firing fast never steps or stacks it. */
export function makeSharedGain() {
  let points: Point[] = []

  /** Straight lines in decibels, which is what an exponential ramp draws. */
  function gain(now: number) {
    const next = points.findIndex(p => p.at > now)
    if (next < 0) return 1
    if (next === 0) return points[0].gain
    const a = points[next - 1], b = points[next]
    return a.gain * (b.gain / a.gain) ** ((now - a.at) / (b.at - a.at))
  }

  return {
    gain,
    /** The first point is where the gain is now. Ramp through the rest. */
    shot(now: number, effects: number): readonly Point[] {
      const depth = shutDepth(effects)
      if (!depth) return []
      const from = gain(now)
      points = SHUT.map(([after, db]) => ({ at: now + after, gain: dbToGain(db * depth) }))
      points[0].gain = from
      return points
    },
  }
}
