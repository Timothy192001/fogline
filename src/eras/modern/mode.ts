// Holdfast (genre plan Phase C), its own lazy chunk: only `import('./eras/modern/mode.ts')` from main.ts.
// ?mode=holdfast: the Holdfast card and world; ?mode=holdfast&bench=crowd: the crowd bench (Step A5);
// &play skips the card (tests); &lineup: the modern people and dead in a row (C14).
import type { ModeHost } from '../../genre/placeholder.ts'

let close: (() => void) | null = null

export async function enterHoldfast(o: ModeHost): Promise<void> {
  const q = new URLSearchParams(location.search)
  if (q.get('bench') === 'crowd') {
    const m = await import('../../genre/crowdbench.ts')
    close = await m.runCrowdBench({ ...o, quit: () => { leaveHoldfast(); o.quit() } })
    return
  }
  if (q.has('lineup')) {
    const m = await import('./lineup.ts')
    close = await m.runLineup(o)
    return
  }
  const { HoldfastApp } = await import('./app.ts')
  o.progress(1)
  const app = new HoldfastApp(o)
  ;(window as unknown as { holdfast: unknown; holdfastReady: boolean }).holdfast = app
  if (q.has('play')) app.enter(q.has('day') ? { difficulty: 'hard', startDay: Number(q.get('day')) || 1 } : {}) // &day=14: a late start
  ;(window as unknown as { holdfastReady: boolean }).holdfastReady = true
  // tools/genre/perf.cjs reads window.genre: ready, stats() and a fixed view
  ;(window as unknown as { genre: unknown }).genre = {
    get ready() { return !!app.world?.ready },
    stats: () => { const r = app.stage.renderer.info.render; return { triangles: r.triangles, calls: r.calls, ms: app.frameMs } },
    view: (x: number, y: number, z: number, lx: number, ly: number, lz: number) => { if (app.world) app.world.view = { x, y, z, lx, ly, lz } },
    app,
  }
  close = () => app.dispose()
}

export function leaveHoldfast(): void { close?.(); close = null }
