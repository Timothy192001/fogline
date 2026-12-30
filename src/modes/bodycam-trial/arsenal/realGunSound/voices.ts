// How many gun sounds may play at once, and which one gives way when a new
// one needs a voice. Seconds of audio-clock time. No Web Audio here: the
// engine keeps one `stop` callback per voice id.

/** Most voices on a phone (low quality or a touch screen) and elsewhere. */
export const VOICE_LIMIT = { phone: 16, desktop: 24 } as const

/** Higher keeps its voice. The report must never be lost to a case. */
export const PRIORITY = { casing: 1, handling: 2, report: 3 } as const
export type VoiceClass = keyof typeof PRIORITY

export interface Voice { id: number; priority: number; start: number; end: number }

export function voiceLimit(phone: boolean): number {
  return phone ? VOICE_LIMIT.phone : VOICE_LIMIT.desktop
}

/** A bounded set of playing sounds. `claim` either grants a voice, possibly
 * naming one to steal, or refuses. Ended voices are reclaimed lazily. */
export class VoicePool {
  readonly limit: number
  private voices: Voice[] = []
  private nextId = 1

  constructor(limit: number) {
    this.limit = Math.max(1, Math.floor(limit))
  }

  get size(): number {
    return this.voices.length
  }

  /** Forget voices whose sound has finished by `now`. */
  reap(now: number): void {
    if (this.voices.some(v => v.end <= now)) this.voices = this.voices.filter(v => v.end > now)
  }

  /** Ask for a voice from `start` to `end`. Returns the new id and, when the
   * pool was full, the id of the voice that must stop for it. A full pool
   * of equal or louder voices refuses a quieter one. */
  claim(priority: number, start: number, end: number, now: number): { id: number; steal?: number } | null {
    this.reap(now)
    let steal: number | undefined
    if (this.voices.length >= this.limit) {
      // The lowest priority gives way; among those, the oldest.
      let victim = -1
      for (let i = 0; i < this.voices.length; i++) {
        const v = this.voices[i], best = victim < 0 ? undefined : this.voices[victim]
        if (!best || v.priority < best.priority || (v.priority === best.priority && v.start < best.start)) victim = i
      }
      const loser = this.voices[victim]
      if (!loser || loser.priority > priority) return null
      steal = loser.id
      this.voices.splice(victim, 1)
    }
    const id = this.nextId++
    this.voices.push({ id, priority, start, end: Math.max(start, end) })
    return { id, steal }
  }

  /** A voice ended early (stopped or stolen). */
  release(id: number): void {
    const i = this.voices.findIndex(v => v.id === id)
    if (i >= 0) this.voices.splice(i, 1)
  }

  clear(): void {
    this.voices.length = 0
  }
}
