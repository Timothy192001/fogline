// Short vibrations on phones (navigator.vibrate) and rumble on controllers that have it (plan Step 17):
// heavy guns firing, getting hit, going down, a kill. Never more than 8 a second; silent where the
// browser has no vibration (iPhones). Settings > Vibration turns it off.

export const HAPTICS = {
  /** Most buzzes in any one second. */
  perSec: 8,
  /** Milliseconds for each kind. */
  ms: { heavy: 18, hurt: 45, down: 160, kill: 12 } as Record<HapticKind, number>,
  /** Controller rumble strength 0..1 for each kind. */
  rumble: { heavy: 0.35, hurt: 0.7, down: 1, kill: 0.25 } as Record<HapticKind, number>,
}

export type HapticKind = 'heavy' | 'hurt' | 'down' | 'kill'

/** Rate limit: keeps the times (ms) of recent buzzes; true if one more is allowed at `now`. */
export function allowBuzz(recent: number[], now: number, perSec = HAPTICS.perSec): boolean {
  while (recent.length && now - recent[0] >= 1000) recent.shift()
  if (recent.length >= perSec) return false
  recent.push(now)
  return true
}

export class Haptics {
  enabled = true
  /** How many buzzes actually went out (tests and the debug overlay). */
  sent = 0
  private recent: number[] = []

  buzz(kind: HapticKind): void {
    if (!this.enabled) return
    if (!allowBuzz(this.recent, performance.now())) return
    const ms = HAPTICS.ms[kind]
    let went = false
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') went = navigator.vibrate(ms) || went
    } catch { /* blocked in a frame, or not allowed yet: ignore */ }
    try {
      const pads = typeof navigator !== 'undefined' ? navigator.getGamepads?.() ?? [] : []
      for (const p of pads) {
        const act = (p as (Gamepad & { vibrationActuator?: { playEffect?: (t: string, o: object) => Promise<unknown> } }) | null)?.vibrationActuator
        if (act?.playEffect) {
          const s = HAPTICS.rumble[kind]
          void act.playEffect('dual-rumble', { duration: ms * 2, strongMagnitude: s, weakMagnitude: s * 0.6 }).catch(() => {})
          went = true
        }
      }
    } catch { /* ignore */ }
    if (went) this.sent++
    this.tried++
  }
  /** Buzzes asked for and let through the rate limit (counted even where nothing can vibrate). */
  tried = 0
}
