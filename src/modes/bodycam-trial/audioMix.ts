// Gain staging for the two independent chest mics. Neither context's own
// limiter sees the other one. Budget per channel, including the worst case
// of in-phase peaks, without changing the stereo image of quieter sounds.
import { dbToGain, groupLevel, softClip, type MixVolumes } from '../../engine/mix.ts'

export type Stem = 'foley' | 'audio'

// Input buses already apply the master slider. Gate residual convolution
// only at mute, so ordinary slider values never get applied twice.
export function masterGate(master: number) {
  return Number.isFinite(master) && master > 0 ? 1 : 0
}

export function peakBudget(stem: Stem, layered: boolean) {
  return layered ? (stem === 'foley' ? 0.58 : 0.34) : 0.92
}

/** Keep the quiet part linear. The engine knee bends only the last few dB.
 * A Web Audio shaper holds its endpoints for inputs beyond full scale. */
export function outputCurve(stem: Stem, layered: boolean) {
  const ceiling = peakBudget(stem, layered)
  const gain = layered && stem === 'audio' ? dbToGain(-3) : 1
  return Float32Array.from({ length: 2049 }, (_, i) =>
    ceiling * softClip((i / 1024 - 1) * gain / ceiling))
}

/** The pistol has a separate pre-AGC feed that bypasses the chest filters.
 * Leave room for the material strike immediately behind it. Keep the wet
 * send and the four short, panned wall returns at their authored levels. */
export function foleyLevels(settings: MixVolumes) {
  const effects = groupLevel(settings, 'effects', false)
  return {
    effects,
    ambience: groupLevel(settings, 'ambience', false),
    report: dbToGain(-6),
    bypass: effects * 0.35,
  }
}

/** Only foley's effects bus has a split from the pistol to both the
 * high-pass path and the capsule. Each group wires dry then wet. The
 * extra high-pass feed without a wet partner is the hall return. */
export function findFoleyBuses<T, G extends T>(gains: G[], outputs: (gain: G) => readonly T[],
  isFilter: (node: T) => boolean, isHall: (node: T) => boolean, capsule: T) {
  const split = gains.filter(g => outputs(g).length === 2 && outputs(g).every(n => gains.some(g => g === n)))
  if (split.length !== 1) return
  const blast = split[0]
  const bypass = gains.find(g => outputs(blast).includes(g) && outputs(g).includes(capsule))
  if (bypass === undefined) return

  const pairs: G[][] = []
  for (let i = 1; i < gains.length; i++) {
    const wet = outputs(gains[i]), dry = outputs(gains[i - 1])
    if (wet.length === 1 && isHall(wet[0]) && dry.length === 1 && isFilter(dry[0])) {
      pairs.push([gains[i - 1], gains[i]])
    }
  }
  if (pairs.length !== 2) return
  const [a, b] = pairs
  if (outputs(a[0])[0] !== outputs(b[0])[0] || outputs(a[1])[0] !== outputs(b[1])[0]) return
  const [effects, ambience] = outputs(blast).includes(a[0]) ? [a, b] : [b, a]
  if (!outputs(blast).includes(effects[0])) return
  return { effects, ambience, bypass: [bypass], report: [blast] }
}

/** Dips apply only to the long convolver return. The close reflections
 * still describe the walls, and the dry radio and reload never duck one
 * another. Times are seconds on the audio clock, even on slow frames. */
export type Focus = 'impact' | 'reload' | 'radio'
const DIP = { impact: -5, reload: -4, radio: -6 }

export function farWingFocus() {
  const until = { impact: -Infinity, reload: -Infinity, radio: -Infinity }
  return {
    hold(cue: Focus, now: number, seconds: number) {
      if (Number.isFinite(seconds) && seconds > 0) until[cue] = Math.max(until[cue], now + seconds)
    },
    gain(now: number) {
      // A burst during a call extends the hold without multiplying dips.
      const db = Math.min(now < until.impact ? DIP.impact : 0,
        now < until.reload ? DIP.reload : 0, now < until.radio ? DIP.radio : 0)
      return dbToGain(db)
    },
  }
}
