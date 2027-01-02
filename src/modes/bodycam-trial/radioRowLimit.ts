// Pure logic for keeping overlapping radio calls inside two visible rows.
// Nothing here touches the page: the module measures the Radio log and feeds
// plain rectangles and strings in, then applies the returned hidden flags.
//
// The radio log (modules/hud.ts) keeps at most two display slots and reuses
// them: when the older call expires the second <div> is removed and the first
// one takes over the newer text. A hidden flag therefore belongs to a *call*,
// never to a slot, and has to follow its call from one node to the next.

export interface Rect { left: number; top: number; right: number; bottom: number }

/** Two rows of the compact bottom-left captions seen in c_015 and c_031. */
export const ROW_LIMIT = 2

/** Fragments thinner than this are caret or wrap artefacts, not glyphs. */
const MIN_FRAGMENT = 0.5

/**
 * Count the visual rows of one call from its text fragment rectangles
 * (Range.getClientRects() in the page). Soft wraps produce one fragment per
 * row, but a row can also be split into several fragments (bidi runs, the
 * `>>` prefix in its own text node, shaping boundaries), and Chrome reports
 * zero-width rectangles at wrap points. Fragments whose vertical centre falls
 * inside the current row join it. When the text could not be measured as
 * fragments, fall back to the block height over the line height.
 */
export function countRows(rects: readonly Rect[], fallback?: { height: number; lineHeight: number }): number {
  const glyphs = rects
    .filter(r => r.right - r.left >= MIN_FRAGMENT && r.bottom - r.top >= MIN_FRAGMENT)
    .map(r => ({ top: r.top, bottom: r.bottom, middle: (r.top + r.bottom) / 2 }))
    .sort((a, b) => a.middle - b.middle)
  if (!glyphs.length) {
    if (!fallback || !(fallback.lineHeight > 0) || !(fallback.height > 0)) return 0
    // Rounding absorbs sub-pixel line boxes. Anything visible is one row.
    return Math.max(1, Math.round(fallback.height / fallback.lineHeight))
  }
  let rows = 1
  let top = glyphs[0].top, bottom = glyphs[0].bottom
  for (const glyph of glyphs.slice(1)) {
    if (glyph.middle >= top && glyph.middle <= bottom) {
      // Mixed fonts on one row: grow the row, keep it as one.
      top = Math.min(top, glyph.top)
      bottom = Math.max(bottom, glyph.bottom)
      continue
    }
    rows++
    top = glyph.top
    bottom = glyph.bottom
  }
  return rows
}

/**
 * Give every display slot a stable call id. The HUD shows a window of its
 * queue in start order: calls leave individually as they expire and new ones
 * only ever arrive at the end. Walk the new slot texts in order and match
 * each against the previous calls that come after the last match. Anything
 * unmatched, and everything after it, is a new call. A repeat of an earlier
 * caption ("A, B, A") therefore gets a fresh id instead of reviving the old.
 */
export function alignCalls(previous: readonly { id: number; text: string }[], texts: readonly string[],
  nextId: number): { ids: number[]; nextId: number } {
  const ids: number[] = []
  let from = 0, fresh = false
  for (const text of texts) {
    let match = -1
    if (!fresh) {
      for (let j = from; j < previous.length; j++) {
        if (previous[j].text === text) { match = j; break }
      }
    }
    if (match < 0) {
      fresh = true
      ids.push(nextId++)
    } else {
      ids.push(previous[match].id)
      from = match + 1
    }
  }
  return { ids, nextId }
}

export interface PlannedCall { id: number; rows: number }

/**
 * Decide which calls show. The newest call always shows complete, however
 * many rows it needs. Older calls show, newest first, only while everything
 * shown still fits in `limit` rows; once one older call is out, every call
 * older than it is out too, so the log never shows a gap between calls.
 *
 * `displaced` maps each hidden call to the newer call it gave way to. A call
 * whose successor has already left stays down until it expires itself: an
 * old call popping back in at full strength after the newer one faded would
 * read as a repeat. It no longer takes up any rows.
 */
export function planRows(calls: readonly PlannedCall[], displaced: ReadonlyMap<number, number>, limit = ROW_LIMIT) {
  const present = new Set(calls.map(call => call.id))
  const retired = new Set<number>()
  for (const call of calls) {
    const by = displaced.get(call.id)
    if (by !== undefined && !present.has(by)) retired.add(call.id)
  }
  const live = calls.filter(call => !retired.has(call.id))
  const hidden = new Set(retired)
  const next = new Map<number, number>()
  for (const id of retired) next.set(id, displaced.get(id)!)
  const newest = live.at(-1)
  if (newest) {
    let used = Math.max(0, newest.rows)
    let full = false
    for (let i = live.length - 2; i >= 0; i--) {
      const call = live[i]
      const rows = Math.max(0, call.rows)
      if (!full && used + rows <= limit) {
        used += rows
        continue
      }
      full = true
      hidden.add(call.id)
      next.set(call.id, displaced.get(call.id) ?? newest.id)
    }
  }
  return { hidden, displaced: next }
}

/**
 * Frame-to-frame controller. `frame` is cheap while nothing changed: it reads
 * the slot texts and a layout key and returns the hidden flag of each slot.
 * When the set of calls, any text or the layout changed it asks for one
 * measurement of every slot. The caller must make every slot it hid visible
 * again before measuring, since a hidden node has no rows to count.
 */
export function createRowLimiter(limit = ROW_LIMIT) {
  let calls: { id: number; text: string }[] = []
  let nextId = 1
  let displaced = new Map<number, number>()
  let hidden = new Set<number>()
  let key: string | null = null
  let measurements = 0

  return {
    frame(texts: readonly string[], layout: string, measure: () => readonly number[]): boolean[] {
      const aligned = alignCalls(calls, texts, nextId)
      nextId = aligned.nextId
      calls = texts.map((text, index) => ({ id: aligned.ids[index], text }))
      const signature = layout + '\u0001' + calls.map(call => call.id + '\u0002' + call.text).join('\u0001')
      if (signature !== key) {
        key = signature
        const rows = calls.length > 1 ? measure() : []
        if (calls.length > 1) measurements++
        // A single call is the newest: it never needs measuring to be shown,
        // but it may be a retired call that already gave way.
        const plan = planRows(calls.map((call, index) => ({ id: call.id, rows: rows[index] ?? 0 })), displaced, limit)
        hidden = plan.hidden
        displaced = plan.displaced
      }
      return calls.map(call => hidden.has(call.id))
    },
    /** Forget the window, e.g. when the log is replaced. */
    reset() {
      calls = []
      displaced = new Map()
      hidden = new Set()
      key = null
    },
    /** Number of times this limiter asked for a measurement. */
    get measurements() { return measurements },
  }
}
