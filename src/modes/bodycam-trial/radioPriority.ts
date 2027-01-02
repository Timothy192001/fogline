import { CALLS, type Callout } from './callouts.ts'
import type { Transmission } from './partnerRadio.ts'

// Partner transmissions carry a kind. The spotter sends only the chosen
// line, so match its exact vocabulary and share its existing urgency scale.
const partnerRank: Record<Transmission['kind'], number> = {
  behind: 5,
  contact: CALLS.ahead.rank,
  corner: 1,
  moving: 1,
  waiting: 1,
}
const spotter = new Map<string, typeof CALLS[Callout]>()
for (const call of Object.values(CALLS)) {
  for (const line of call.lines) spotter.set(line, call)
}

function recognize(detail: unknown) {
  if (!detail || typeof detail !== 'object' || !('live' in detail) || detail.live !== true ||
    !('text' in detail) || typeof detail.text !== 'string' || !detail.text.trim() || /[\r\n]/.test(detail.text)) return

  if ('kind' in detail) {
    const kind = detail.kind
    if (typeof kind !== 'string' || !Object.hasOwn(partnerRank, kind)) return
    return { detail, rank: partnerRank[kind as Transmission['kind']], dry: false }
  }
  const call = spotter.get(detail.text)
  if (call) return { detail, rank: call.rank, dry: call === CALLS.dry }
}

/** A single update's contenders. Keep the best alternative to a dry call
 * in case the wearer starts reloading before the radio opens. First wins ties. */
export function makeRadioPriority() {
  let best: ReturnType<typeof recognize>
  let alternative: ReturnType<typeof recognize>

  function clear() {
    best = alternative = undefined
  }

  return {
    // True means the original event belongs to us, even if it loses.
    capture(detail: unknown, dark: boolean) {
      if (dark) clear()
      const call = recognize(detail)
      if (!call) return false
      if (!dark) {
        if (!best || call.rank > best.rank) best = call
        if (!call.dry && (!alternative || call.rank > alternative.rank)) alternative = call
      }
      return true
    },
    reload() { best = alternative },
    take(dark: boolean, reloading: boolean) {
      const winner = reloading ? alternative : best
      clear()
      return dark ? undefined : winner?.detail
    },
    clear,
  }
}
