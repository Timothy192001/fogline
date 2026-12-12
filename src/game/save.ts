// The game's save file (plan Step 5): one versioned JSON under `fogline.save.v1` in localStorage.
// Load, save, migrate, wipe. When the browser blocks storage (game sites show the game in a frame and
// Safari can refuse there) everything is kept in memory instead: the game runs, it just forgets on reload.
// Plain code: no three, no page globals except through the Storage handed in, so it can be tested.
// Settings keep their own key (`fogline.settings.v1`, engine/settings.ts), read and written the same safe way.

import { cleanRuns, cleanDaily, type RunRecord } from './rules/runs.ts'

export const SAVE_KEY = 'fogline.save.v1'
export const SAVE_VERSION = 1

export interface SaveData {
  version: number
  /** Most waves held in Hold the Line. */
  best: number
  /** Tutorial tips already shown (Step 18). */
  tipsDone: string[]
  /** Free-form records added by later steps (records screen, medals, daily challenge...). */
  records: Record<string, number>
  /** Step 86: medals earned (ids from rules/medals.ts), and the looks chosen on the Records screen (slot -> id). */
  medals: string[]
  kit: Record<string, string>
  /** Step 87: the difficulty last chosen on the mode screen. */
  difficulty: string
  /** Step 89: the local top-ten Hold the Line runs (rules/runs.ts), and the best Daily Challenge run for each date. */
  runs: RunRecord[]
  daily: Record<string, RunRecord>
  /** Step 91: the Hold the Line start guns chosen on the mode screen (slot -> gun id; rules/loadout.ts checks them). */
  loadout: Record<string, string>
}

export const EMPTY: SaveData = { version: SAVE_VERSION, best: 0, tipsDone: [], records: {}, medals: [], kit: {}, difficulty: 'hot', runs: [], daily: {}, loadout: {} }

/** The part of localStorage we use. */
export interface KV { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

/** A store that never throws: falls back to memory when the real one refuses. */
export class SafeStore implements KV {
  private mem = new Map<string, string>()
  private real: KV | null
  constructor(real: KV | null) { this.real = real }
  getItem(k: string): string | null {
    if (this.real) { try { const v = this.real.getItem(k); if (v !== null) return v } catch { this.real = null } }
    return this.mem.get(k) ?? null
  }
  setItem(k: string, v: string): void {
    this.mem.set(k, v)
    if (this.real) { try { this.real.setItem(k, v) } catch { /* blocked or full: memory only */ } }
  }
  removeItem(k: string): void {
    this.mem.delete(k)
    if (this.real) { try { this.real.removeItem(k) } catch { /* ignore */ } }
  }
}

/** Bring any older or partial save up to the current shape. Never throws. */
export function migrate(raw: unknown, store: KV): SaveData {
  const d: SaveData = { ...EMPTY, tipsDone: [], records: {}, medals: [], kit: {}, difficulty: 'hot', runs: [], daily: {}, loadout: {} }
  if (raw && typeof raw === 'object') {
    const r = raw as Partial<SaveData>
    if (typeof r.best === 'number' && isFinite(r.best)) d.best = Math.max(0, Math.floor(r.best))
    if (Array.isArray(r.tipsDone)) d.tipsDone = r.tipsDone.filter((x) => typeof x === 'string')
    if (r.records && typeof r.records === 'object') for (const [k, v] of Object.entries(r.records)) if (typeof v === 'number' && isFinite(v)) d.records[k] = v
    if (Array.isArray(r.medals)) d.medals = [...new Set(r.medals.filter((x) => typeof x === 'string'))]
    if (typeof r.difficulty === 'string') d.difficulty = r.difficulty
    if (r.kit && typeof r.kit === 'object') for (const [k, v] of Object.entries(r.kit)) if (typeof v === 'string') d.kit[k] = v
    d.runs = cleanRuns(r.runs); d.daily = cleanDaily(r.daily)
    if (r.loadout && typeof r.loadout === 'object') for (const [k, v] of Object.entries(r.loadout)) if (typeof v === 'string') d.loadout[k] = v
  }
  // before the save file: the best score lived in its own key
  const oldBest = Number(store.getItem('fogline.best'))
  if (isFinite(oldBest) && oldBest > d.best) d.best = Math.floor(oldBest)
  d.version = SAVE_VERSION
  return d
}

export class SaveFile {
  data: SaveData
  private store: KV
  constructor(store: KV) { this.store = store; this.data = this.load() }

  load(): SaveData {
    let raw: unknown = null
    try { raw = JSON.parse(this.store.getItem(SAVE_KEY) ?? 'null') } catch { raw = null } // broken JSON: start fresh (old best still rescued)
    this.data = migrate(raw, this.store)
    return this.data
  }

  save(): void { this.store.setItem(SAVE_KEY, JSON.stringify(this.data)) }

  /** Change some values and save at once. */
  update(patch: Partial<SaveData>): void { Object.assign(this.data, patch); this.save() }

  wipe(): void {
    this.store.removeItem(SAVE_KEY)
    this.store.removeItem('fogline.best')
    this.data = { ...EMPTY, tipsDone: [], records: {}, medals: [], kit: {}, difficulty: 'hot', runs: [], daily: {}, loadout: {} }
  }
}

/** The browser's localStorage if it can be reached at all, else null. */
export function browserStorage(): KV | null {
  try { return typeof localStorage !== 'undefined' ? localStorage : null } catch { return null }
}

let _save: SaveFile | null = null
/** The one save file for this page. */
export function gameSave(): SaveFile { return (_save ??= new SaveFile(new SafeStore(browserStorage()))) }
