// Step 92: the accessibility settings that are pure page styling, applied now and whenever Settings change: text
// size (--text, used by style.css), colour-blind marker shapes and colours, and calmer pulsing with Reduce flashing.
import { settings, onSettings } from './settings.ts'
import { FLASH, MARK_COLOURS, STATUS_CUE, TEXT_SIZE } from './access.ts'

function apply(): void {
  const root = document.documentElement, b = document.body
  root.style.setProperty('--text', String(TEXT_SIZE[settings.textSize] ?? 1))
  const cb = settings.colourBlind
  b.classList.toggle('cb-shapes', cb !== 'off')
  b.classList.toggle('cb-colours', cb === 'colours')
  b.classList.toggle('reduce-flash', settings.reduceFlashing)
  const c = cb === 'colours' ? MARK_COLOURS.colours : MARK_COLOURS.normal
  for (const [k, v] of Object.entries(c)) root.style.setProperty(`--mk-${k}`, v)
  for (const l of [1, 2, 3] as const) root.style.setProperty(`--st-cue${l}`, `'${STATUS_CUE[l]}'`)
}

let on = false
/** Apply now and follow Settings (once). */
export function startAccessUi(): void {
  if (on) return
  on = true
  apply()
  onSettings(apply)
}

/** Step 92: how bright a kind of flash may be now (1, or FLASH's share with Settings > Reduce flashing on). */
export function flashK(kind: 'lightning' | 'flare' | 'coil' | 'muzzle' | 'shell'): number {
  return settings.reduceFlashing ? FLASH[kind] : 1
}
