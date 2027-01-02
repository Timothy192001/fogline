// The camera's own voice. A body camera beeps twice when it starts to record,
// and again every couple of minutes so nobody near it forgets. Seconds and Hz.
// No three or Web Audio import, so node can test it.
export const RECORD = {
  start: 0.15, // after the picture appears, and clear of the first radio call
  every: 120,
  cut: 0.5, // black for longer than this ended the recording. Less is a glitch.
  pitch: 2850, // where a small piezo rings loudest
  beep: 0.1,
  gap: 0.09,
  volume: 0.1, // quieter than the radio's squelch, and well under a gunshot
} as const

export interface Recorder {
  /** Seconds until the next pair. */
  wait: number
  /** How long the picture has been black. */
  black: number
}

export const startRecorder = (): Recorder => ({ wait: RECORD.start, black: 0 })

/** True on the step a pair of beeps is due. One that is due before the page is
 * allowed to make a sound waits until it can be heard. */
export function recordCue(r: Recorder, dt: number, dark: boolean, audible: boolean): boolean {
  if (dark) {
    r.black += dt
    return false
  }
  if (r.black > RECORD.cut) r.wait = RECORD.start
  r.black = 0
  r.wait = Math.max(0, r.wait - dt)
  if (r.wait > 0 || !audible) return false
  r.wait = RECORD.every
  return true
}

/** Both beeps. A piezo is driven by a square wave, so it has a hard edge, but
 * the disc takes a few milliseconds to start and stop ringing. */
export function recordTone(sr: number): Float32Array {
  const { pitch, beep, gap } = RECORD
  const d = new Float32Array(Math.ceil(sr * (2 * beep + gap + 0.03)))
  for (const at of [0, beep + gap]) {
    for (let i = Math.ceil(at * sr); i < d.length; i++) {
      const t = i / sr - at
      const ring = (1 - Math.exp(-t / 0.002)) * (t < beep ? 1 : Math.exp(-(t - beep) / 0.003))
      const phase = 2 * Math.PI * pitch * t
      // Only the harmonics this rate can hold.
      for (const n of [1, 3]) if (n * pitch < 0.45 * sr) d[i] += 0.5 * ring * Math.sin(n * phase) / n ** 1.5
    }
  }
  const fade = Math.min(d.length, 96)
  for (let i = 0; i < fade; i++) d[d.length - 1 - i] *= i / fade
  return d
}
