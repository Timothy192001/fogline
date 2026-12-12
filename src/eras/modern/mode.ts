// Holdfast (genre plan Phase C), its own lazy chunk: only `import('./eras/modern/mode.ts')` from main.ts.
// Until Step C1 builds the shell: a coming-soon panel, and the crowd bench (?mode=holdfast&bench=crowd, Step A5).
import { comingSoon, type ModeHost } from '../../genre/placeholder.ts'

let close: (() => void) | null = null

export async function enterHoldfast(o: ModeHost): Promise<void> {
  if (new URLSearchParams(location.search).get('bench') === 'crowd') {
    const m = await import('../../genre/crowdbench.ts')
    close = await m.runCrowdBench({ ...o, quit: () => { leaveHoldfast(); o.quit() } })
    return
  }
  o.progress(1)
  close = comingSoon(o, 'Holdfast', 'Ridgeway, 2029. Build a town. Survive the swarms.')
}

export function leaveHoldfast(): void { close?.(); close = null }
