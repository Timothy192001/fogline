// Keeps the trial's older pistol sounds from doubling this module's guns.
//
// The chest-mic foley (modules/foley.ts) and the code-made soundscape
// (modules/audio.ts) each run their own AudioContext and play a pistol report,
// its spent case and the pistol's magazine clicks. Neither may be edited, and
// neither exposes its nodes. Both play those sounds synchronously from their
// registry hooks (orders 30 and 31), so this module brackets those hooks: a
// gate opens just before them (order 29.9) and closes just after (31.1).
// Only inside that window, AudioBufferSourceNode.prototype.start is wrapped;
// a source another context starts there is judged, and a report, case or
// magazine click this module now plays itself is disconnected before it
// starts. It still runs and ends, so the owner's voice counts and clean-up
// stay exact; it is just heard through nothing. Everything else (impacts,
// flesh, boots, throats) passes untouched. Closing the window restores the
// prototype, and nothing is gated while this module cannot play (asleep,
// still warming, muted by the browser), so the old report is the fallback.
//
// No DOM import: the prototype and sources are structural, so node can test
// the judging and the patch with plain objects.

export type GatePhase = 'shot' | 'reload'
export type Verdict = 'report' | 'casing' | 'reload' | 'keep'

export const GATE = {
  /** The report is started with no delay; an impact a metre away already has 6 ms. */
  reportLead: 0.001,
  /** Spent cases ring on the floor about half a second after the shot. */
  casingLead: [0.3, 0.9] as const,
  casingLength: 0.8,
} as const

export interface BufferLike { readonly length: number; readonly sampleRate: number; readonly duration: number; getChannelData(channel: number): ArrayLike<number> }
export interface SourceLike {
  readonly context: object & { readonly currentTime: number; readonly sampleRate?: number }
  readonly buffer: BufferLike | null
  disconnect(): void
}
export interface StartLike { start(this: SourceLike, when?: number, ...rest: number[]): void }

/** Samples sampled at fixed places: enough to tell two code-made buffers apart. */
const PROBES = [0.013, 0.071, 0.137, 0.211, 0.347, 0.5, 0.683, 0.89]
export function printOf(data: ArrayLike<number>): string {
  const n = data.length
  return `${n}:${PROBES.map(p => Math.round((data[Math.min(n - 1, Math.floor(p * n))] ?? 0) * 1e4)).join(',')}`
}

/** The older modules' magazine and slide buffers, recognised by content
 * (code-made ones) or by exact length at a rate (decoded recordings). */
export class BufferPrints {
  private prints = new Map<number, Set<string>>()
  private lengths = new Map<number, Set<number>>()
  private known = new WeakMap<object, boolean>()

  add(rate: number, data: ArrayLike<number>): void {
    let set = this.prints.get(rate)
    if (!set) this.prints.set(rate, set = new Set())
    set.add(printOf(data))
  }

  addLength(rate: number, length: number): void {
    let set = this.lengths.get(rate)
    if (!set) this.lengths.set(rate, set = new Set())
    set.add(length)
  }

  hasRate(rate: number): boolean {
    return this.prints.has(rate)
  }

  matches(buffer: BufferLike | null): boolean {
    if (!buffer) return false
    const cached = this.known.get(buffer)
    if (cached !== undefined) return cached
    const lengths = this.lengths.get(buffer.sampleRate)
    let hit = !!lengths && [-1, 0, 1].some(d => lengths.has(buffer.length + d))
    if (!hit) {
      const set = this.prints.get(buffer.sampleRate)
      hit = !!set && set.has(printOf(buffer.getChannelData(0)))
    }
    this.known.set(buffer, hit)
    return hit
  }
}

export class ReportGate {
  phase: GatePhase | null = null
  /** Contexts that have already had their report gated this shot. */
  private reported = new Set<object>()
  /** This module's own context: never gated. */
  mine: object | null = null
  readonly prints = new BufferPrints()
  readonly counts = { report: 0, casing: 0, reload: 0, kept: 0 }
  /** Gate the old cases too (this module plays its own for the gun). */
  casings = true

  open(phase: GatePhase): void {
    this.phase = phase
    this.reported.clear()
  }

  close(): void {
    this.phase = null
    this.reported.clear()
  }

  /** What to do with a source another context is starting now. */
  judge(context: object, lead: number, buffer: BufferLike | null): Verdict {
    if (!this.phase || context === this.mine) return 'keep'
    if (this.phase === 'shot') {
      if (lead < GATE.reportLead && !this.reported.has(context)) {
        this.reported.add(context)
        return 'report'
      }
      const [from, to] = GATE.casingLead
      if (this.casings && lead >= from && lead <= to && (buffer?.duration ?? Infinity) <= GATE.casingLength) return 'casing'
      return 'keep'
    }
    return this.prints.matches(buffer) ? 'reload' : 'keep'
  }

  /** Wrap `proto.start` for the open window. Returns the undo. A wrapper
   * somebody else stacked on top later is left alone; ours then passes
   * everything through. */
  patch(proto: StartLike): () => void {
    const original = proto.start
    let live = true
    const gate = this
    const wrapped = function (this: SourceLike, when?: number, ...rest: number[]) {
      if (live && gate.phase) {
        let verdict: Verdict = 'keep'
        try {
          const now = this.context.currentTime
          verdict = gate.judge(this.context, Math.max(0, (when ?? 0) - now), this.buffer)
        } catch {
          verdict = 'keep'
        }
        if (verdict === 'keep') gate.counts.kept++
        else {
          gate.counts[verdict]++
          try { this.disconnect() } catch { /* never connected */ }
        }
      }
      return original.call(this, when, ...rest)
    }
    proto.start = wrapped
    return () => {
      live = false
      if (proto.start === wrapped) proto.start = original
    }
  }
}
