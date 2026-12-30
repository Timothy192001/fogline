// What the wearer feels, played on a phone's motor. Milliseconds, as
// navigator.vibrate takes them: on, off, on. No three import, so node can test it.

export type Touch = 'shot' | 'lastShot' | 'release' | 'seat' | 'rack' | 'blow' | 'ground'

/** The slide throws back with the shot and slams home about 50 ms later. After
 * the last round it stays open, so that second tap never comes: with no counter
 * on screen, the hand is told first. */
export const TOUCH: Record<Touch, readonly number[]> = {
  shot: [18, 32, 10],
  lastShot: [18],
  release: [7],
  seat: [16],
  rack: [12],
  blow: [45],
  ground: [160],
}

/** Beats of the reload that reach the palm. The others are only movement. */
export function reloadTouch(beat: unknown): Touch | undefined {
  return beat === 'release' || beat === 'seat' || beat === 'rack' ? beat : undefined
}

const length = (pattern: readonly number[]) => pattern.reduce((sum, ms) => sum + ms, 0)

/** A phone plays one pattern at a time and a new one cuts off the last, so a
 * light tap must not end a heavy blow early. */
export function makeTouch(vibrate: (pattern: number[]) => boolean, now: () => number) {
  let ends = -Infinity
  return {
    /** Returns true if the phone took it. */
    feel(touch: Touch): boolean {
      const pattern = TOUCH[touch], ms = length(pattern), at = now()
      if (ends - at > ms || !vibrate([...pattern])) return false
      ends = at + ms
      return true
    },
    stop() {
      if (ends > now()) vibrate([0])
      ends = -Infinity
    },
  }
}
