import type { VoiceKind } from './audioSynth.ts'

/** Recording names in the order to prepare if downloads stall. */
export const CRIES = {
  screech: 'screech', zattack: 'attack', zpain: 'pain',
  zdie: 'die', gurgle: 'gurgle', groan: 'groan',
} as const satisfies Record<string, VoiceKind>

/** Let the first usable recording replace synthesis immediately. Keep
 * file order for the final bank regardless of which download won. */
export async function loadTakes<T>(count: number, decode: (i: number) => Promise<T>,
  signal: AbortSignal, publish?: (takes: T[]) => void) {
  const takes: T[] = []
  const results = await Promise.allSettled(Array.from({ length: count }, async (_, i) => {
    const take = await decode(i)
    if (publish && !signal.aborted) {
      takes.push(take)
      if (takes.length === 1) publish(takes)
    }
    return take
  }))
  return results.flatMap(r => r.status === 'fulfilled' ? [r.value] : [])
}

export interface CrySamples { name: string; samples: Float32Array; rate: number }

/** Give cached files a head start. Never synthesize on the render thread
 * or interrupt a playing source when a recording comes in. */
export function prepareCries(ctx: BaseAudioContext, bank: Map<string, AudioBuffer[]>,
  signal: AbortSignal, VoiceWorker: new () => Worker) {
  if (signal.aborted) return
  let worker: Worker | undefined
  function stop() {
    clearTimeout(timer)
    worker?.terminate()
    worker = undefined
    signal.removeEventListener('abort', stop)
  }
  const timer = setTimeout(() => {
    const missing = Object.entries(CRIES).filter(([name]) => !bank.has(name))
    if (!missing.length || signal.aborted) return stop()
    try {
      worker = new VoiceWorker()
      worker.onerror = stop
      worker.onmessage = ({ data }: MessageEvent<CrySamples | null>) => {
        if (!data) return stop()
        if (signal.aborted || bank.has(data.name)) return
        const buffer = ctx.createBuffer(1, data.samples.length, data.rate)
        buffer.getChannelData(0).set(data.samples)
        bank.set(data.name, [buffer])
      }
      worker.postMessage(missing)
    } catch {
      // A browser that blocks workers can still use the recordings.
      stop()
    }
  }, 150)
  signal.addEventListener('abort', stop, { once: true })
}
