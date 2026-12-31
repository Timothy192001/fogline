// Pure layout for the strips behind the radio captions. Everything is in CSS
// pixels relative to the backing layer, top-left origin, y down. Nothing in
// this file touches the page, so the module can feed it measured client rects
// and the tests can feed it plain rectangles.

export interface Rect { left: number; top: number; right: number; bottom: number }

/** One painted strip: a single wrapped line of one transmission. */
export interface Strip extends Rect {
  /** Index of the transmission (caption element) this strip belongs to. */
  line: number
}

export const BACKING = {
  /** Black at this alpha, multiplied by the transmission's own fade. In the
   * reference the strip reads as a faint darkening, never a solid bar. */
  alpha: 0.4,
  /** Lead-in ahead of the first glyph, in em. Clears the ">>" chevrons. */
  lead: 0.3,
  /** Room after the last glyph. The strip must end within 4 px of it, so
   * this plus right-edge pixel rounding has to stay below that. */
  tail: 2.5,
  /** The strip stops this close to the last glyph at the very most. */
  maxTail: 4,
  /** Vertical breathing room above and below the glyph box, in em. Stacked
   * lines never overlap: shared edges split at the midpoint of their gap. */
  rise: 0.02,
} as const

/** Character ranges [start, end) of every run of visible glyphs. Spaces are
 * left out so a soft wrap never drags its trailing blank into the width. */
export function glyphRuns(text: string): [number, number][] {
  const runs: [number, number][] = []
  const pattern = /\S+/g
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    runs.push([match.index, match.index + match[0].length])
  }
  return runs
}

function usable(rect: Rect) {
  return Number.isFinite(rect.left) && Number.isFinite(rect.right) && Number.isFinite(rect.top) &&
    Number.isFinite(rect.bottom) && rect.right - rect.left > 0 && rect.bottom - rect.top > 0
}

/**
 * Merge glyph-run rectangles into one rectangle per visual line. A word broken
 * by overflow-wrap reports one rect per fragment, which lands on two lines.
 * Rects join a line when their vertical centre falls inside it, so a taller
 * fallback glyph or a sub-pixel baseline shift does not split the line.
 */
export function visualLines(rects: readonly Rect[]): Rect[] {
  const sorted = rects.filter(usable).sort((a, b) => (a.top + a.bottom) - (b.top + b.bottom) || a.left - b.left)
  const lines: Rect[] = []
  for (const rect of sorted) {
    const centre = (rect.top + rect.bottom) / 2
    const line = lines.find(l => centre >= l.top && centre <= l.bottom)
    if (line) {
      line.left = Math.min(line.left, rect.left)
      line.right = Math.max(line.right, rect.right)
      line.top = Math.min(line.top, rect.top)
      line.bottom = Math.max(line.bottom, rect.bottom)
    } else {
      lines.push({ left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom })
    }
  }
  return lines.sort((a, b) => a.top - b.top)
}

export interface Measured {
  /** Glyph-run rects per transmission, top to bottom, in layer space. */
  lines: Rect[][]
  /** Computed font size of the log, for the em-based paddings. */
  fontSize: number
  /** The backing layer's size. Strips never leave it. */
  width: number
  height: number
}

/**
 * Strips for every wrapped line of every transmission. Each strip hugs its own
 * line: the left edge leads the first glyph by a fraction of an em, the right
 * edge ends no more than BACKING.maxTail px after the last glyph. Edges are
 * whole CSS pixels so the translucent black stays crisp and never doubles up.
 */
export function backingStrips(measured: Measured): Strip[] {
  const { fontSize, width, height } = measured
  const em = Number.isFinite(fontSize) && fontSize > 0 ? fontSize : 16
  const lead = Math.round(BACKING.lead * em)
  const rise = BACKING.rise * em
  const strips: Strip[] = []
  measured.lines.forEach((rects, line) => {
    for (const visual of visualLines(rects)) {
      strips.push({
        line,
        left: Math.max(0, Math.floor(visual.left) - lead),
        // ceil(x) < x + 1 and floor(x + tail) <= x + tail, so the strip ends
        // at most 2.5 px past the last glyph and never short of it.
        right: Math.min(width, Math.max(Math.ceil(visual.right), Math.floor(visual.right + BACKING.tail))),
        top: visual.top - rise,
        bottom: visual.bottom + rise,
      })
    }
  })
  strips.sort((a, b) => a.top - b.top)
  // Split any vertical overlap at its midpoint. Two translucent strips on top
  // of each other would print a darker seam between consecutive lines, and
  // between the outgoing and incoming transmission.
  for (let i = 1; i < strips.length; i++) {
    const above = strips[i - 1], below = strips[i]
    if (above.bottom > below.top) {
      const seam = (above.bottom + below.top) / 2
      above.bottom = seam
      below.top = seam
    }
  }
  const kept: Strip[] = []
  for (const strip of strips) {
    strip.top = Math.max(0, Math.round(strip.top))
    strip.bottom = Math.min(height, Math.round(strip.bottom))
    if (strip.right > strip.left && strip.bottom > strip.top) kept.push(strip)
  }
  return kept
}

/** The inline opacity the radio log writes on each caption. Empty means the
 * caption has never been faded, i.e. fully visible. */
export function captionOpacity(value: string): number {
  if (!value.trim()) return 1
  const alpha = Number(value)
  return Number.isFinite(alpha) ? Math.max(0, Math.min(1, alpha)) : 1
}

/** Treat sub-pixel jitter from fractional zoom as no change. */
export function sizeChanged(a: { width: number; height: number } | null,
  b: { width: number; height: number }, epsilon = 0.5): boolean {
  return !a || Math.abs(a.width - b.width) > epsilon || Math.abs(a.height - b.height) > epsilon
}

/** What the module reads from the log every frame. Cheap, no layout. */
export interface Caption { text: string; opacity: number }

export interface Painted extends Strip { opacity: number }

/**
 * Caches the measured strips. Text and layout changes re-measure; per-frame
 * fades only re-colour. `layout` is a counter the host bumps on resize,
 * rotation, font loads and log size changes.
 */
export function createBackingCache(measure: () => Measured | null) {
  let key: string | null = null
  let strips: Strip[] = []
  let measurements = 0
  return {
    frame(captions: readonly Caption[] | null, layout: number): Painted[] {
      if (!captions || captions.length === 0) {
        // Expired or missing log: nothing to measure, nothing to paint.
        key = null
        strips = []
        return []
      }
      const next = layout + '\u0000' + captions.map(c => c.text).join('\u0000')
      if (next !== key) {
        const measured = measure()
        measurements++
        strips = measured ? backingStrips(measured) : []
        key = measured ? next : null
      }
      const painted: Painted[] = []
      for (const strip of strips) {
        const opacity = captions[strip.line]?.opacity ?? 0
        if (opacity > 0) painted.push({ ...strip, opacity })
      }
      return painted
    },
    /** For tests and diagnostics. */
    get measurements() { return measurements },
    reset() {
      key = null
      strips = []
    },
  }
}
