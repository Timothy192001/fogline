// What the nerves do once a body has come to rest. Seconds, and strengths
// from 0 to 1. No three import, so node can test it.
export const THROES = {
  still: 0.12, // the ragdoll has let go once nothing has moved for this long
  quiet: 0.2, // share of the dead that never stir. Nobody knows which.
  pause: [0.2, 0.9], // before the first jerk
  run: [3, 6], // jerks in the first fit
  late: 0.45, // chance of one more, well after it looked finished
  lateBy: [1.8, 3.4],
  rise: 0.055, // a muscle snaps tight, then lets go
  fall: 0.36,
  heel: 0.13, // a lifted boot is back on the tiles this long after the peak
} as const

export const PARTS = ['leg_l', 'leg_r', 'arm_l', 'arm_r', 'head'] as const
export type Part = typeof PARTS[number]
export interface Jerk { at: number; part: Part; size: number; /** Which way the head rolls. */ way: 1 | -1 }
/** A leg dropping back. `size` is how hard. */
export interface Knock { part: Part; size: number }

export function planThroes(random: () => number): Jerk[] {
  const T = THROES
  const between = ([a, b]: readonly [number, number]) => a + (b - a) * random()
  if (random() < T.quiet) return []
  // One leg does most of it. The rest of the body only joins in.
  const side = random() < 0.5 ? 'l' : 'r', other = side === 'l' ? 'r' : 'l'
  const jerks: Jerk[] = []
  const add = (at: number, part: Part, size: number) => jerks.push({ at, part, size, way: random() < 0.5 ? -1 : 1 })
  const count = Math.round(between(T.run))
  let at = between(T.pause)
  for (let i = 0; i < count; i++) {
    const left = 1 - i / count, r = i ? random() : 0
    const part: Part = r < 0.55 ? `leg_${side}` : r < 0.78 ? `arm_${random() < 0.5 ? side : other}` : r < 0.9 ? 'head' : `leg_${other}`
    add(at, part, (0.4 + 0.6 * left) * (0.8 + 0.2 * random()))
    // Quick at first, then further and further apart.
    at += 0.13 + (0.12 + 0.5 * (1 - left)) * (0.4 + 0.9 * random())
  }
  if (random() < T.late) add(at + between(T.lateBy), `leg_${side}`, 0.6 + 0.25 * random())
  return jerks
}

/** One muscle twitch. Starts and ends at rest, with no step in between. */
export function jerkCurve(age: number): number {
  const { rise, fall } = THROES
  if (age <= 0 || age >= rise + fall) return 0
  if (age < rise) {
    const t = age / rise
    return t * t * (3 - 2 * t)
  }
  const t = (age - rise) / fall
  return (1 + 3 * t) * (1 - t) ** 3
}

/** How far each part is pulled at this moment. The head's is signed. */
export function throePose(jerks: readonly Jerk[], time: number, out: Record<Part, number>) {
  for (const part of PARTS) out[part] = 0
  for (const { at, part, size, way } of jerks) {
    // Overlapping jerks of one limb take the stronger pull, not both.
    const pull = size * jerkCurve(time - at)
    if (pull > Math.abs(out[part])) out[part] = part === 'head' ? way * pull : pull
  }
  return out
}

/** Boots that came back down in (from, to]. */
export function knocks(jerks: readonly Jerk[], from: number, to: number): Knock[] {
  const after = THROES.rise + THROES.heel
  return jerks.filter(j => j.part.startsWith('leg') && j.at + after > from && j.at + after <= to)
    .map(({ part, size }) => ({ part, size }))
}
