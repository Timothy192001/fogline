// Works a zombie's jaw from the recording it is crying with, so the mouth
// opens on the scream and falls shut as the breath runs out. Seconds. No three
// or Web Audio import, so node can test it.
export const CRY = {
  step: 0.02, // one loudness reading this often
  lead: 0.045, // a mouth opens just before the sound leaves it
  rest: 0.16, // between two bursts of one cry, lips barely parted
} as const

/** How wide each recording can throw the mouth, 0 to 1. */
const WIDTH: Readonly<Record<string, number>> = {
  gurgle: 0.42, groan: 0.62, zpain: 0.9, zdie: 0.95, screech: 1, zattack: 1,
}

/** The parts of an AudioBuffer read here. */
export interface Recording {
  readonly sampleRate: number
  getChannelData(channel: number): Float32Array
}

/** Loudness over time against the loudest moment, 0 to 1. */
export function loudness(recording: Recording): Float32Array {
  const data = recording.getChannelData(0)
  const window = Math.max(1, Math.round(recording.sampleRate * CRY.step))
  const levels = new Float32Array(Math.ceil(data.length / window))
  let most = 0
  for (let i = 0; i < levels.length; i++) {
    const from = i * window, to = Math.min(data.length, from + window)
    let sum = 0
    for (let j = from; j < to; j++) sum += data[j] * data[j]
    levels[i] = Math.sqrt(sum / (to - from))
    most = Math.max(most, levels[i])
  }
  if (most > 0) for (let i = 0; i < levels.length; i++) levels[i] /= most
  return levels
}

const measured = new WeakMap<Recording, Float32Array>()

/** How far open the mouth is `at` seconds into a recording, 0 to 1, or
 * undefined once it is over and the jaw is its own again. */
export function cryGape(name: string, recording: Recording, at: number): number | undefined {
  const width = WIDTH[name]
  if (width === undefined) return
  let levels = measured.get(recording)
  if (!levels) measured.set(recording, levels = loudness(recording))
  // Each reading belongs to the middle of its window.
  const t = Math.max(0, (Math.max(0, at) + CRY.lead) / CRY.step - 0.5), i = Math.floor(t)
  if (i >= levels.length) return
  const next = levels[i + 1] ?? 0
  // Ears hear quiet sounds as louder than their amplitude. So must the mouth.
  const level = (levels[i] + (next - levels[i]) * (t - i)) ** 0.65
  return CRY.rest + (width - CRY.rest) * level
}

/** Kept by the foley each frame, by a zombie's root: how open its mouth is, or
 * null between cries. Nothing at all while there is no sound to follow. */
export const crying = new WeakMap<object, number | null>()
