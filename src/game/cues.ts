// Step 94: sounds for the newer systems that tell the game what happened over the event bus (events.ts):
// the buy chime on every purchase, drop pick-ups, a Gasbag bursting, a charge's fuse lit on a nest, building
// work at dawn and defences put up on the day screen, and the field telephone ringing at first light when HQ
// has orders. The sounds themselves are made by code in src/engine/sfx.ts.
// Plain code (no three, no page): game.ts hands in a `play` that turns `at` into a 3D sound. Tested in cues.test.ts.
import type { EventBus, At } from './events.ts'

export interface CueOpts { volume: number; rate?: number; ref?: number; at?: At; group?: 'effects' | 'voice' | 'ambience' }
export type Play = (name: string, o: CueOpts) => void

/** Each cue: the sound, how loud, its pitch, how far it carries (3D ones), and the least gap (s) between two. Tim: change these. */
export const CUES = {
  /** Any purchase (Pay spent). */
  buy: { sound: 'chime', volume: 0.45, rate: 1, gap: 0.12 },
  /** A drop (Step 31) picked up. */
  drop: { sound: 'pickup', volume: 0.7, rate: 1, gap: 0.1 },
  /** A Gasbag (Step 51) bursts: heard from a long way. */
  gasBurst: { sound: 'burst', volume: 1, rate: 1, ref: 8, gap: 0 },
  /** Step 83: a demolition charge planted on a nest (the fuse lit, right by you). */
  charge: { sound: 'fuse', volume: 0.9, rate: 1, gap: 0 },
  /** Building finished at dawn (Step 64), one per dawn however many finished. */
  built: { sound: 'build', volume: 0.6, rate: 1, gap: 2 },
  /** A defence placed or repaired on the day screen (Step 80). */
  defence: { sound: 'build', volume: 0.45, rate: 1.1, gap: 0.2 },
  /** Step 84: the field telephone rings at first light when HQ has orders; `after` s after dawn. */
  phone: { sound: 'ring', volume: 0.55, rate: 1, gap: 5, after: 1.2 },
}

type CueId = keyof typeof CUES

/** Listen on the bus and play the cues. `ordersToday`: HQ offered orders this morning. Returns a function that stops listening. */
export function wireCues(bus: EventBus, play: Play, ask: { ordersToday: () => boolean }, now: () => number = () => performance.now() / 1000, later: (fn: () => void, s: number) => void = (fn, s) => { setTimeout(fn, s * 1000) }): () => void {
  const last = new Map<CueId, number>()
  const cue = (id: CueId, at?: At) => {
    const c = CUES[id], t = now()
    if (t - (last.get(id) ?? -1e9) < c.gap) return
    last.set(id, t)
    play(c.sound, { volume: c.volume, rate: c.rate, ...('ref' in c ? { ref: c.ref } : {}), ...(at ? { at } : { group: 'effects' as const }) })
  }
  const off = [
    bus.on('pay', (e) => { if (e.amount < 0) cue('buy') }),
    bus.on('dropTaken', () => cue('drop')),
    bus.on('gasBurst', (e) => cue('gasBurst', e.at)),
    bus.on('chargePlanted', () => cue('charge')),
    bus.on('built', () => cue('built')),
    bus.on('defencePlaced', () => cue('defence')),
    bus.on('dawn', () => later(() => { if (ask.ordersToday()) cue('phone') }, CUES.phone.after)),
  ]
  return () => { for (const f of off) f() }
}
