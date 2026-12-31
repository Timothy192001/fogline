import type { BodycamAPI } from '../registry.ts'
import {
  BACKING, captionOpacity, createBackingCache, glyphRuns, sizeChanged,
  type Caption, type Measured, type Painted, type Rect,
} from '../radioLineBacking.ts'

// A thin translucent black strip behind every wrapped line of the radio log,
// so the white captions stay readable when they cross the flashlight's hot
// spot on wet floors. The log itself (modules/hud.ts) is left untouched: its
// text, ">>" prefix, wrapping, touch margins and fades are all still its own.
// The strips live in a sibling layer painted underneath the log and the green
// tracker frame, so neither is ever covered.

const LOG = '[role="log"][aria-label="Radio"]'
/** Seconds of simulation time between searches while the log is absent. */
const SEARCH_INTERVAL = 1

interface Tile {
  node: HTMLDivElement
  transform: string
  width: string
  height: string
  opacity: string
}

function boxSize(entry: ResizeObserverEntry) {
  const border = entry.borderBoxSize?.[0]
  return border
    ? { width: border.inlineSize, height: border.blockSize }
    : { width: entry.contentRect.width, height: entry.contentRect.height }
}

export function registerBodycamModule(api: BodycamAPI): void {
  const { ui, state } = api

  let radio: HTMLElement | null = null
  let layer: HTMLDivElement | null = null
  let observer: ResizeObserver | null = null
  let nextSearch = -Infinity
  /** Bumped whenever the geometry under the captions may have moved. */
  let layout = 0
  const seen = new Map<Element, { width: number; height: number }>()
  const tiles: Tile[] = []
  const range = document.createRange()

  function invalidate() { layout++ }

  function observe(entries: ResizeObserverEntry[]) {
    for (const entry of entries) {
      const size = boxSize(entry)
      if (sizeChanged(seen.get(entry.target) ?? null, size)) {
        seen.set(entry.target, size)
        invalidate()
      }
    }
  }

  function captions(log: HTMLElement): Caption[] {
    const list: Caption[] = []
    for (const child of log.children) {
      const node = child as HTMLElement
      list.push({ text: node.textContent ?? '', opacity: node.hidden ? 0 : captionOpacity(node.style.opacity) })
    }
    return list
  }

  function measure(): Measured | null {
    if (!radio || !layer || !radio.isConnected) return null
    // One forced layout, only when the text or the layout changed.
    const origin = layer.getBoundingClientRect()
    const logBox = radio.getBoundingClientRect()
    // Record the sizes this measurement used, so the resize observer does not
    // ask for a second pass when a new caption grows the log.
    seen.set(radio, { width: logBox.width, height: logBox.height })
    seen.set(layer, { width: origin.width, height: origin.height })
    const lines: Rect[][] = []
    for (const child of radio.children) {
      const rects: Rect[] = []
      const walker = document.createTreeWalker(child, NodeFilter.SHOW_TEXT)
      for (let text = walker.nextNode() as Text | null; text; text = walker.nextNode() as Text | null) {
        for (const [start, end] of glyphRuns(text.data)) {
          range.setStart(text, start)
          range.setEnd(text, end)
          for (const r of range.getClientRects()) {
            rects.push({ left: r.left - origin.left, top: r.top - origin.top,
              right: r.right - origin.left, bottom: r.bottom - origin.top })
          }
        }
      }
      lines.push(rects)
    }
    return { lines, fontSize: parseFloat(getComputedStyle(radio).fontSize), width: origin.width, height: origin.height }
  }

  const cache = createBackingCache(measure)

  function tile(index: number): Tile {
    let t = tiles[index]
    if (!t) {
      const node = document.createElement('div')
      node.style.cssText = `position:absolute;left:0;top:0;background:rgba(0,0,0,${BACKING.alpha})`
      t = { node, transform: '', width: '', height: '', opacity: '' }
      tiles.push(t)
    }
    if (layer && t.node.parentNode !== layer) layer.append(t.node)
    return t
  }

  function paint(strips: readonly Painted[]) {
    strips.forEach((strip, index) => {
      const t = tile(index)
      const transform = `translate(${strip.left}px,${strip.top}px)`
      const width = strip.right - strip.left + 'px'
      const height = strip.bottom - strip.top + 'px'
      const opacity = String(Math.round(1000 * strip.opacity) / 1000)
      // Fades change every frame; geometry only when the cache re-measured.
      if (t.transform !== transform) t.node.style.transform = t.transform = transform
      if (t.width !== width) t.node.style.width = t.width = width
      if (t.height !== height) t.node.style.height = t.height = height
      if (t.opacity !== opacity) t.node.style.opacity = t.opacity = opacity
    })
    // Expired lines: drop their strips, keep the elements pooled.
    for (let i = strips.length; i < tiles.length; i++) tiles[i].node.remove()
  }

  function detach() {
    observer?.disconnect()
    observer = null
    seen.clear()
    for (const t of tiles) t.node.remove()
    layer?.remove()
    layer = null
    radio = null
    cache.reset()
  }

  function attach(log: HTMLElement) {
    const parent = log.parentElement
    if (!parent) return
    radio = log
    layer = document.createElement('div')
    layer.setAttribute('aria-hidden', 'true')
    layer.dataset.bodycam = 'radio-line-backing'
    layer.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;contain:strict'
    // First child: painted before the tracker frame and the captions.
    parent.insertBefore(layer, parent.firstChild)
    if (typeof ResizeObserver === 'function') {
      observer = new ResizeObserver(observe)
      observer.observe(log)
      observer.observe(layer)
    }
    invalidate()
  }

  function locate() {
    if (radio && radio.isConnected && layer?.parentElement === radio.parentElement) return radio
    if (radio) detach() // the log was removed or re-parented: start over
    // Also search again if the clock was reset behind the last search.
    if (state.time < nextSearch && state.time > nextSearch - 2 * SEARCH_INTERVAL) return null
    nextSearch = state.time + SEARCH_INTERVAL
    const log = ui.querySelector<HTMLElement>(LOG)
    if (log) attach(log)
    return radio
  }

  const fonts = typeof document.fonts?.addEventListener === 'function' ? document.fonts : null

  api.register({
    // After modules/hud.ts (100) has written this frame's captions and fades.
    order: 101,
    onInit() {
      fonts?.addEventListener('loadingdone', invalidate)
      locate()
    },
    onResize() {
      // Rotation and safe-area changes move and rewrap the captions.
      invalidate()
    },
    onAfterRender() {
      const log = locate()
      paint(cache.frame(log && !log.hidden ? captions(log) : null, layout))
    },
    dispose() {
      fonts?.removeEventListener('loadingdone', invalidate)
      detach()
      tiles.length = 0
    },
  })
}
