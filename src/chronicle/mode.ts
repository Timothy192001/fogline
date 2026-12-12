// The Chronicle (genre plan Phase E), its own lazy chunk: only `import('./chronicle/mode.ts')` from main.ts.
// Step A1: a placeholder until Phase E builds the hub.
import { comingSoon, type ModeHost } from '../genre/placeholder.ts'

let close: (() => void) | null = null

export async function enterChronicle(o: ModeHost): Promise<void> {
  o.progress(1)
  close = comingSoon(o, 'The Chronicle', 'Follow the fog through time.')
}

export function leaveChronicle(): void { close?.(); close = null }
