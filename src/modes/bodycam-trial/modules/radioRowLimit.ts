import type { BodycamAPI } from '../registry.ts'
import { countRows, createRowLimiter, type Rect } from '../radioRowLimit.ts'

// Keep overlapping radio calls inside two visible rows on a phone. When the
// two calls in the Radio log (modules/hud.ts) wrap to more than two rows
// together, the older call is hidden for as long as the newer one needs the
// space; the newest call always shows complete, ">>" prefix and all, even if
// it alone needs three rows. In c_015 and c_031 the captions stay a compact
// two-row block in the bottom-left corner and the figure above is never
// covered.
//
// The log keeps its own text, clock, fades, wrapping and touch margins: this
// module only toggles the standard `hidden` attribute on a caption node, which
// takes it out of layout. modules/radioLineBacking.ts already treats a hidden
// caption as fully faded and modules/radioTrackerClearance.ts finds no text
// rectangles for it, so neither leaves a strip or a gap behind for a call that
// is not shown. Both run at order 101; this runs at 100.5, after the HUD has
// written the frame's captions and before either reads them.

const LOG = '[role="log"][aria-label="Radio"]'
/** Seconds of simulation time between searches while the log is absent. */
const SEARCH_INTERVAL = 1

export function registerBodycamModule(api: BodycamAPI): void {
  const { ui, state } = api
  const limiter = createRowLimiter()
  const range = document.createRange()
  /** Caption nodes this module hid. Only these are ever un-hidden. */
  const owned = new Set<HTMLElement>()

  let radio: HTMLElement | null = null
  let observer: ResizeObserver | null = null
  let nextSearch = -Infinity
  /** Bumped whenever wrapping may have changed without the text changing. */
  let layout = 0
  let logWidth = -1, layerWidth = -1, layerHeight = -1

  function invalidate() { layout++ }

  function observe(entries: ResizeObserverEntry[]) {
    for (const entry of entries) {
      const { width, height } = entry.contentRect
      if (entry.target === radio) {
        // Only the width decides wrapping. Hiding a call changes the log's
        // height, which must not trigger another measurement.
        if (Math.abs(width - logWidth) > 0.25) {
          logWidth = width
          invalidate()
        }
      } else if (Math.abs(width - layerWidth) > 0.25 || Math.abs(height - layerHeight) > 0.25) {
        // Safe-area, viewport-unit font size and orientation changes.
        layerWidth = width
        layerHeight = height
        invalidate()
      }
    }
  }

  function setHidden(node: HTMLElement, hide: boolean) {
    if (hide) {
      if (!node.hidden) {
        node.hidden = true
        owned.add(node)
      }
    } else if (owned.delete(node) && node.hidden) {
      node.hidden = false
    }
  }

  /** Give back every node this module hid, attached or not. */
  function restore() {
    for (const node of owned) node.hidden = false
    owned.clear()
  }

  function rowsOf(node: HTMLElement): number {
    const rects: Rect[] = []
    range.selectNodeContents(node)
    for (const r of range.getClientRects()) rects.push(r)
    const style = getComputedStyle(node)
    const lineHeight = parseFloat(style.lineHeight) || 1.22 * parseFloat(style.fontSize)
    return countRows(rects, { height: node.getBoundingClientRect().height, lineHeight })
  }

  function measure(slots: readonly HTMLElement[]): number[] {
    // A hidden caption has no rows. Show everything for the measurement;
    // the hidden flags are written again before the browser paints.
    for (const node of slots) setHidden(node, false)
    return slots.map(rowsOf)
  }

  function detach() {
    observer?.disconnect()
    observer = null
    restore()
    radio = null
    limiter.reset()
    logWidth = layerWidth = layerHeight = -1
  }

  function attach(log: HTMLElement) {
    radio = log
    if (typeof ResizeObserver === 'function') {
      observer = new ResizeObserver(observe)
      observer.observe(log)
      if (log.parentElement) observer.observe(log.parentElement)
    }
    invalidate()
  }

  function locate(): HTMLElement | null {
    if (radio?.isConnected && ui.contains(radio)) return radio
    if (radio) detach() // the log was removed or replaced: start over
    // Also search again if the clock was reset behind the last search.
    if (state.time < nextSearch && state.time > nextSearch - 2 * SEARCH_INTERVAL) return null
    nextSearch = state.time + SEARCH_INTERVAL
    const log = ui.querySelector<HTMLElement>(LOG)
    if (log) attach(log)
    return radio
  }

  const fonts = typeof document.fonts?.addEventListener === 'function' ? document.fonts : null

  api.register({
    // modules/hud.ts writes the captions at 100. Line backing and tracker
    // clearance read them at 101.
    order: 100.5,
    onInit() {
      fonts?.addEventListener('loadingdone', invalidate)
      locate()
    },
    onResize() {
      // Rotation moves the touch margins and rescales the caption font.
      invalidate()
    },
    onAfterRender() {
      const log = locate()
      if (!log) return
      const slots: HTMLElement[] = []
      for (const child of log.children) if (child instanceof HTMLElement) slots.push(child)
      // Nodes the HUD dropped since the last frame: they are gone, and must
      // not come back hidden if a node is ever reattached.
      for (const node of owned) if (node.parentElement !== log) { node.hidden = false; owned.delete(node) }
      if (log.hidden) {
        // Nothing to lay out. Keep the window so the decision survives.
        return
      }
      const texts = slots.map(node => node.textContent ?? '')
      const hidden = limiter.frame(texts, String(layout), () => measure(slots))
      // Reused slots: a node that hid an older call may now carry the newest
      // one. Every slot is written every frame, so nothing stays stale.
      slots.forEach((node, index) => setHidden(node, hidden[index]))
    },
    dispose() {
      fonts?.removeEventListener('loadingdone', invalidate)
      detach()
    },
  })
}
