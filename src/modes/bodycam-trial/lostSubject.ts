// The body camera recognises a figure, not a life. When its subject is shot
// the box rides the body down, then lets go once nothing person-shaped is
// left standing. Metres and seconds. No three import, so node can test it.
export const LOST = {
  low: 0.75, // a head nearer the floor than this no longer reads as a person
  longest: 1.1, // give up even on one that comes to rest propped against a wall
  fade: 0.24,
} as const

export interface Fall {
  age: number
  /** Seconds since recognition gave out, or null while it holds. */
  gone: number | null
}

export const startFall = (): Fall => ({ age: 0, gone: null })

/** `head` is the height of the head above the floor. Once lost it stays lost,
 * so a body that bounces or is kicked is not picked up again. */
export function followFall(fall: Fall, head: number, dt: number): Fall {
  const step = Math.max(0, dt)
  const age = fall.age + step
  if (fall.gone !== null) return { age, gone: fall.gone + step }
  return { age, gone: head < LOST.low || age >= LOST.longest ? 0 : null }
}

/** Opacity of the box, 1 to 0. At 0 the subject is dropped. */
export function certainty({ gone }: Fall): number {
  if (gone === null) return 1
  const left = Math.min(1, Math.max(0, 1 - gone / LOST.fade))
  return left * left * (3 - 2 * left)
}
