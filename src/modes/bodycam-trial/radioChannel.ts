// One receiver on the vest. The key clicks and the closing squelch can be
// scheduled well ahead, so retiring just the current voice isn't enough.
interface RadioSource {
  stop(at: number): void
  addEventListener(type: 'ended', done: () => void, options: { once: boolean }): void
}
interface Level {
  cancelScheduledValues(at: number): void
  setTargetAtTime(value: number, at: number, seconds: number): void
}

// Six time constants leave less than 0.3% of the signal. The next voice
// starts 30 ms after key-up, leaving room for the old one to fade.
const FADE = 0.024

export function makeRadioChannel() {
  const playing = new Map<RadioSource, { gain: Level; start: number; end?: number }>()
  return {
    track(source: RadioSource, gain: Level, start: number, end?: number) {
      playing.set(source, { gain, start, end })
      source.addEventListener('ended', () => playing.delete(source), { once: true })
      // A long murmur can outlast its slot even at maximum playback rate.
      if (end !== undefined) {
        gain.setTargetAtTime(0, end - FADE, FADE / 6)
        source.stop(end)
      }
    },
    interrupt(now: number, carrier: Level) {
      carrier.cancelScheduledValues(now)
      carrier.setTargetAtTime(0, now, FADE / 6)
      for (const [source, { gain, start, end }] of playing) {
        if (start >= now) {
          source.stop(now)
        } else if (end === undefined || end > now + FADE) {
          // Never push a stop back if the voice is already fading out.
          gain.cancelScheduledValues(now)
          gain.setTargetAtTime(0, now, FADE / 6)
          source.stop(now + FADE)
        }
      }
      playing.clear()
    },
  }
}
