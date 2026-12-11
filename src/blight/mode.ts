// Blighthold: the medieval zombie mode. Loaded only through `import('./blight/mode.ts')` from main.ts
// (its own build chunk), never imported statically by Fogline's WW1 code (tools/blight/no-static-import.mjs).
import { settings } from '../engine/settings.ts'

/** What the mode may use from the page it runs in. */
export interface BlightCtx {
  canvas: HTMLCanvasElement
  ui: HTMLElement
  /** Fogline's saved settings (gore, view, volumes, quality). */
  settings: typeof settings
  /** Progress for the loading panel, 0..1. */
  progress?: (f: number) => void
  /** Go back to Fogline's title screen. */
  quit: () => void
}

let current: { root: HTMLElement } | null = null

/** Start Blighthold on this page. */
export async function enterBlight(ctx: BlightCtx): Promise<void> {
  ctx.progress?.(1)
  const root = document.createElement('div')
  root.className = 'overlay title blight'
  root.innerHTML = `<section class="panel menu"><h1>Blighthold</h1><p class="sub">Thornwick is being built. Coming soon.</p>
    <div class="main"><button class="big" data-a="back">Back to Fogline</button></div></section>`
  root.querySelector('[data-a=back]')!.addEventListener('click', () => { leaveBlight(); ctx.quit() })
  ctx.ui.append(root)
  current = { root }
  ;(window as unknown as { blightReady: boolean }).blightReady = true
}

/** Free everything Blighthold made. */
export function leaveBlight(): void {
  current?.root.remove()
  current = null
}
