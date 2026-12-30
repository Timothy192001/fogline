// All inputs are viewport CSS pixels. The HUD translates its border box
// without scaling it, so subtracting its origin gives clip-path coordinates.
export interface Bounds {
  left: number
  top: number
  right: number
  bottom: number
}

const MARGIN = 3
const BORDER = 1

function overlaps(a: Bounds, b: Bounds) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
}

function crossesBorder(frame: Bounds, cut: Bounds) {
  return overlaps(frame, cut) && (cut.left < frame.left + BORDER || cut.right > frame.right - BORDER ||
    cut.top < frame.top + BORDER || cut.bottom > frame.bottom - BORDER)
}

/** Return the visible pieces of the tracker in its own coordinates.
 * null leaves it unmasked. Never shrink or reposition the recognition box. */
export function visibleTracker(frame: Bounds, label: Bounds, lines: readonly Bounds[]): Bounds[] | null {
  if (!lines.length || frame.right <= frame.left || frame.bottom <= frame.top) return null

  const cuts: Bounds[] = []
  for (const line of lines) {
    if (!(line.left < line.right && line.top < line.bottom)) continue
    const cut = {
      left: line.left - MARGIN, right: line.right + MARGIN,
      top: line.top - MARGIN, bottom: line.bottom + MARGIN,
    }
    if (crossesBorder(frame, cut) || overlaps(label, cut)) cuts.push(cut)
  }
  if (!cuts.length) return null

  // The centered label can overhang even the sides of a distant lock.
  // Leave room for its shadow and for fractional border rasterization.
  const bleed = 5
  const left = Math.min(frame.left, label.left) - bleed
  const right = Math.max(frame.right, label.right) + bleed
  const top = Math.min(frame.top, label.top) - bleed
  const bottom = Math.max(frame.bottom, label.bottom) + bleed

  // Padded lines frequently overlap on a phone. Two even-odd holes would
  // paint the overlap green again. Sweep horizontal bands, skipping the
  // union of covered x intervals in each, including disjoint text runs.
  const edges = [top, bottom]
  for (const cut of cuts) {
    edges.push(Math.max(top, cut.top), Math.min(bottom, cut.bottom))
  }
  edges.sort((a, b) => a - b)
  cuts.sort((a, b) => a.left - b.left)
  const visible: Bounds[] = []
  for (let i = 1; i < edges.length; i++) {
    const y = edges[i - 1], end = edges[i]
    if (end <= y) continue
    let x = left
    function keep(until: number) {
      if (until > x) visible.push({
        left: x - frame.left, right: until - frame.left, top: y - frame.top, bottom: end - frame.top,
      })
    }
    for (const cut of cuts) {
      if (cut.bottom <= y || cut.top >= end) continue
      keep(cut.left)
      x = Math.max(x, cut.right)
    }
    keep(right)
  }
  return visible
}

export function trackerClip(frame: Bounds, label: Bounds, lines: readonly Bounds[]): string {
  const pieces = visibleTracker(frame, label, lines)
  if (!pieces) return ''
  if (!pieces.length) return 'inset(50%)'
  // One nonzero path keeps adjacent bands seamless, including at fractional DPR.
  const path = pieces.map(r => `M${r.left} ${r.top}H${r.right}V${r.bottom}H${r.left}Z`).join('')
  return `path("${path}")`
}
