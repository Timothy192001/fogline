import { seeded, synthVoice, voiceParams, type VoiceKind } from './audioSynth.ts'
import type { CrySamples } from './voiceBank.ts'

self.onmessage = ({ data }: MessageEvent<[string, VoiceKind][]>) => {
  const rate = 24000
  for (const [name, kind] of data) {
    const seed = 31 + kind.charCodeAt(0)
    const samples = synthVoice(rate, voiceParams(kind, seeded(seed)), seed)
    self.postMessage({ name, samples, rate } satisfies CrySamples, { transfer: [samples.buffer] })
  }
  self.postMessage(null)
}
