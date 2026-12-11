// Blighthold: the medieval zombie mode. Loaded only through `import('./blight/mode.ts')` from main.ts
// (its own build chunk), never imported statically by Fogline's WW1 code (tools/blight/no-static-import.mjs).
import { settings } from '../engine/settings.ts'
import { BlightApp } from './app.ts'

/** What the mode may use from the page it runs in. */
export interface BlightCtx {
  canvas: HTMLCanvasElement
  ui: HTMLElement
  /** Fogline's saved settings (gore, view, volumes, quality). */
  settings: typeof settings
  /** Progress for the loading panel, 0..1. */
  progress?: (f: number) => void
  /** Go back to Fogline's title screen (a page load: the surest way to free everything). */
  quit: () => void
}

let app: BlightApp | null = null

/** Start Blighthold on this page. */
export async function enterBlight(ctx: BlightCtx): Promise<void> {
  ctx.progress?.(1)
  app = new BlightApp({ ...ctx, quit: () => { leaveBlight(); ctx.quit() } })
  const w = window as unknown as { blight: unknown; blightReady: boolean }
  w.blight = app // test hook: tools/blight/*.cjs
  w.blightReady = true
  if (new URLSearchParams(location.search).has('play')) app.enter()
}

/** Free everything Blighthold made. */
export function leaveBlight(): void {
  app?.dispose()
  app = null
}
