// The code-made sounds (sfx.ts) made off the main thread: some take a tenth of a second or more each on a phone,
// and making them on the page's thread in the first seconds of play showed as hitches. The makers only ask their
// context for sampleRate and createBuffer, so here they get a stand-in that hands out plain sample arrays; the
// page (audio.ts) wraps the finished samples in real AudioBuffers, which is only a copy.
import { SFX } from './sfx.ts'

interface Plain { numberOfChannels: number; length: number; sampleRate: number; duration: number; data: Float32Array[]; getChannelData(i: number): Float32Array }

self.onmessage = (e: MessageEvent<{ name: string; sampleRate: number }>) => {
  const { name, sampleRate } = e.data
  const make = SFX[name]
  if (!make) { self.postMessage({ name, bufs: null }); return }
  const ctx = {
    sampleRate,
    createBuffer(ch: number, length: number, sr: number): Plain {
      const data = Array.from({ length: ch }, () => new Float32Array(length))
      return { numberOfChannels: ch, length, sampleRate: sr, duration: length / sr, data, getChannelData: (i: number) => data[i] }
    },
  } as unknown as BaseAudioContext
  try {
    const out = (make(ctx) as unknown as Plain[]).map((b) => ({ sampleRate: b.sampleRate, data: b.data }))
    self.postMessage({ name, bufs: out }, { transfer: out.flatMap((b) => b.data.map((d) => d.buffer)) })
  } catch (err) {
    self.postMessage({ name, bufs: null, err: String(err) })
  }
}
