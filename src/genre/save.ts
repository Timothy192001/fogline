// Genre plan Step A2: one versioned save per genre mode, each `{ version, data }` under its own key.
// Reuses SafeStore from the game's save file, so blocked storage (a game in a frame, Safari) falls back to memory.
// Plain code: no three, no page globals except through the KV handed in (plan rule R6).
import { SafeStore, type KV } from '../game/save.ts'

/** Tim: the save keys. Changing one starts that mode from an empty save. */
export const GENRE_SAVE_KEYS = {
  holdfast: 'fogline.holdfast.v1',
  endure: 'fogline.endure.v1',
  chronicle: 'fogline.chronicle.v1',
} as const

export type GenreSaveId = keyof typeof GENRE_SAVE_KEYS

export interface Envelope { version: number; data: unknown }

export interface SlotSpec<T> {
  id: GenreSaveId
  /** The current shape's version. Raise it when the shape changes and add a step to `steps`. */
  version: number
  /** steps[n] turns version n data into version n+1 data. May throw: the slot catches it and treats the save as junk. */
  steps?: Record<number, (data: unknown) => unknown>
  /** Check and clean current-version data; return null if it is not usable. May throw (treated as junk). */
  read: (data: unknown) => T | null
}

/** Turn whatever was stored into current data, or null on junk, unknown future versions or a failed step. Never throws. */
export function migrate<T>(spec: SlotSpec<T>, raw: unknown): T | null {
  try {
    if (typeof raw === 'string') raw = JSON.parse(raw)
    if (!raw || typeof raw !== 'object') return null
    const env = raw as Partial<Envelope>
    if (typeof env.version !== 'number' || !Number.isInteger(env.version) || env.version < 1 || env.version > spec.version) return null
    let data = env.data
    for (let v = env.version; v < spec.version; v++) {
      const step = spec.steps?.[v]
      if (!step) return null
      data = step(data)
    }
    return spec.read(data)
  } catch {
    return null
  }
}

/** One mode's save. */
export class GenreSlot<T> {
  readonly key: string
  private spec: SlotSpec<T>
  private store: KV
  constructor(spec: SlotSpec<T>, store: KV) {
    this.spec = spec
    this.key = GENRE_SAVE_KEYS[spec.id]
    this.store = store instanceof SafeStore ? store : new SafeStore(store)
  }
  /** The saved data, or null if there is none or it was junk. */
  load(): T | null {
    let raw: string | null = null
    try { raw = this.store.getItem(this.key) } catch { return null }
    return raw === null ? null : migrate(this.spec, raw)
  }
  save(data: T): void {
    const env: Envelope = { version: this.spec.version, data }
    try { this.store.setItem(this.key, JSON.stringify(env)) } catch { /* SafeStore keeps it in memory */ }
  }
  wipe(): void { try { this.store.removeItem(this.key) } catch { /* ignore */ } }
}
