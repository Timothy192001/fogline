// Holdfast (genre plan Phase C), its own lazy chunk: only `import('./eras/modern/mode.ts')` from main.ts.
// Step A1: a placeholder until Step C1 builds the shell.
import { comingSoon, type ModeHost } from '../../genre/placeholder.ts'

let close: (() => void) | null = null

export async function enterHoldfast(o: ModeHost): Promise<void> {
  o.progress(1)
  close = comingSoon(o, 'Holdfast', 'Ridgeway, 2029. Build a town. Survive the swarms.')
}

export function leaveHoldfast(): void { close?.(); close = null }
