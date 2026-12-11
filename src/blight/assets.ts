// Blighthold assets: one manifest (manifest.json) of every file by tier, and one loader that reports
// progress, retries a failed file twice and can be cancelled. Nothing here runs unless Blighthold is chosen.
import { FILES } from './manifest.ts'

export type Tier = 'low' | 'medium' | 'high' | 'ultra'
export const TIER_ORDER: Tier[] = ['low', 'medium', 'high', 'ultra']
export type AssetKind = 'glb' | 'texture' | 'audio' | 'json' | 'code'
export interface AssetEntry {
  id: string
  /** Path under public/blight/. */
  path: string
  kind: AssetKind
  tiers: Tier[]
  bytes: number
  /** Loads after the player can already play (High/Ultra sets). */
  late?: boolean
  /** Only fetched when the main file can't be used (WebP beside each KTX2); not counted in download totals. */
  fallback?: boolean
}

export const MANIFEST: AssetEntry[] = FILES

/** Files a tier needs, split into "before play" and "stream in later". */
export function filesFor(tier: Tier, list: AssetEntry[] = MANIFEST): { first: AssetEntry[]; late: AssetEntry[] } {
  const mine = list.filter((f) => f.tiers.includes(tier) && !f.fallback)
  return { first: mine.filter((f) => !f.late), late: mine.filter((f) => f.late) }
}

const DATA = ['_nrm', '_rgh', '_ao', '_h', '_orm', '_msk', '_thk']
/** Colour maps are sRGB, data maps linear, by file-name suffix (`stone_col.webp`, `stone_nrm.webp`). */
export function colorSpaceFor(path: string): 'srgb' | 'linear' {
  const base = path.replace(/^.*\//, '').replace(/\.[^.]+$/, '').replace(/_(1k|2k|4k|512)$/, '')
  return DATA.some((s) => base.endsWith(s)) ? 'linear' : 'srgb'
}

/** Where a file is served (works under a sub-folder, like the WW1 game's relative paths). */
export function urlFor(path: string): string {
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './'
  return `${base}blight/${path}`
}

type Fetcher = (url: string, init: { signal: AbortSignal }) => Promise<{ ok: boolean; status: number; arrayBuffer(): Promise<ArrayBuffer> }>

/**
 * Load files as bytes. `onProgress(f)` gets 0..1 by bytes (manifest sizes). A file that fails is tried twice
 * more, then the whole load fails. `cancel()` stops it (the promise rejects with 'cancelled').
 */
export class AssetLoader {
  private ac = new AbortController()
  readonly bytes = new Map<string, ArrayBuffer>()
  private fetcher: Fetcher
  private retryDelay: number
  constructor(fetcher: Fetcher = (u, i) => fetch(u, i), retryDelay = 400) { this.fetcher = fetcher; this.retryDelay = retryDelay }
  cancel(): void { this.ac.abort() }
  get cancelled(): boolean { return this.ac.signal.aborted }

  async load(files: AssetEntry[], onProgress?: (f: number) => void, parallel = 4): Promise<Map<string, ArrayBuffer>> {
    const total = files.reduce((s, f) => s + Math.max(1, f.bytes), 0) || 1
    let done = 0
    onProgress?.(files.length ? 0 : 1)
    const queue = [...files]
    const one = async (f: AssetEntry) => {
      for (let attempt = 0; ; attempt++) {
        if (this.cancelled) throw new Error('cancelled')
        try {
          const r = await this.fetcher(urlFor(f.path), { signal: this.ac.signal })
          if (!r.ok) throw new Error(`${f.path}: HTTP ${r.status}`)
          this.bytes.set(f.id, await r.arrayBuffer())
          break
        } catch (e) {
          if (this.cancelled) throw new Error('cancelled')
          if (attempt >= 2) throw e
          await new Promise((res) => setTimeout(res, this.retryDelay * (attempt + 1)))
        }
      }
      done += Math.max(1, f.bytes)
      onProgress?.(done / total)
    }
    const workers = Array.from({ length: Math.min(parallel, queue.length) }, async () => { while (queue.length) await one(queue.shift()!) })
    await Promise.all(workers)
    return this.bytes
  }
}
