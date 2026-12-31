// The chest camera's microphone, in numbers: a small capsule behind a grille
// under a soaked tunic flap, with automatic gain that a rifle shot or a near
// shell slams shut so the rain and the far guns drop away and then swell back.
// No Web Audio here (micChain.ts builds the graph), so node can test it.
import { MIX_GROUPS, groupLevel, type MixGroup, type MixVolumes } from '../../engine/mix.ts'

export const MIC = {
  /** The capsule: no real low end, a nasal presence lift, the top muffled by cloth and wet foam. */
  highpass: 115,
  boxy: { frequency: 520, q: 1.1, gain: 2.5 },
  presence: { frequency: 2500, q: 0.9, gain: 3.5 },
  lowpass: 6400,
  /** Preamp drive into the capsule's overload: loud transients crunch, quiet ones pass. */
  drive: 1.7,
  /** Automatic gain: quick to clamp, slow to let go. */
  agc: { threshold: -24, knee: 8, ratio: 6, attack: 0.003, release: 0.75 },
  /** Browsers add make-up gain to a compressor; take most back. */
  trim: 0.55,
  /** The safety stage at the end, so nothing reaching the speakers clips. */
  limit: { threshold: -4, knee: 0, ratio: 20, attack: 0.001, release: 0.15 },
  /** Open-air tail: no walls, just the far ground and the low cloud. */
  tail: { seconds: 2.8, level: 0.5 },
  /** The cut-off (Hz) the capsule sinks to when deafened by a near shell. */
  deaf: 700,
}

/** Groups that go through the mic. Music and the menu clicks stay clean. */
export const MIC_GROUPS: readonly MixGroup[] = ['effects', 'ambience', 'voice']

export function micLevels(volumes: MixVolumes): Record<MixGroup, number> {
  const out = {} as Record<MixGroup, number>
  for (const g of MIX_GROUPS) out[g] = groupLevel(volumes, g, false)
  return out
}

/** The capsule and preamp overloading: clean below the knee, then a soft
 * asymmetric squash (a little more on one side, as cheap electronics do). */
export function overloadCurve(n = 2049, drive = MIC.drive): Float32Array {
  const curve = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const x = ((i / (n - 1)) * 2 - 1) * drive
    const asym = x > 0 ? 1 : 0.88
    curve[i] = Math.tanh(x * asym) / Math.tanh(drive * asym) * 0.92
  }
  return curve
}

/** The capsule's top end (Hz) `t` seconds after being deafened by `amount` (0..1). */
export function deafness(amount: number, t: number, recover: number): number {
  const k = Math.min(1, Math.max(0, amount)) * (t < 0 ? 0 : Math.exp(-t / Math.max(0.1, recover / 3)))
  return MIC.lowpass * Math.pow(MIC.deaf / MIC.lowpass, k)
}

/** The open-air tail's early returns: a parados slap, the far wire and the
 * ground beyond, then the low cloud. Seconds and gains per side. */
export function fieldReturns(): { time: number; gain: number; side: 0 | 1 }[] {
  return [
    { time: 0.011, gain: 0.45, side: 0 }, { time: 0.017, gain: 0.4, side: 1 },
    { time: 0.09, gain: 0.18, side: 1 }, { time: 0.23, gain: 0.14, side: 0 },
    { time: 0.41, gain: 0.1, side: 1 }, { time: 0.66, gain: 0.08, side: 0 },
  ]
}
