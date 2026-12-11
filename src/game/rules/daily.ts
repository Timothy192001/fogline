// The Daily Challenge (plan Step 89.2): one Hold the Line game a day that is the same for everyone on the same
// date. The date is turned into seeds, and the seeds into random numbers (mulberry32) for the things a run
// rolls: the Quartermaster's Crate (which gun, how many uses before it moves, where it goes), drops (whether a
// kill drops something and what), the rounds (which are gas rounds, what each round sends) and how thick the
// fog is tonight. Each of those has its own stream, so buying the crate more often doesn't change your drops.
// The game also fixes the difficulty for the day so scores can be compared.
// Plain code: no three, no page. Tim: change the table.

/** Tim: the daily's rules. */
export const DAILY = {
  /** Everyone plays the daily on this difficulty (ids in rules/difficulty.ts). */
  difficulty: 'hot',
  /** Tonight's fog is the usual fog x a number picked between these for the day. */
  fog: [0.8, 1.35] as [number, number],
  /** Change this word to give every date a new set of rolls (e.g. after a big balance change). */
  salt: 'fogline-daily-1',
}

/** A small, fast random number maker: the same seed always gives the same numbers, 0..1. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A text to a 32-bit seed (FNV-1a with a final mix). */
export function seedOf(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13
  return h >>> 0
}

/** A date as 'YYYY-MM-DD' (the player's own calendar day). */
export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 'YYYY-MM-DD' that is a real date? */
export function isDayKey(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m) return false
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return dayKey(d) === s
}

/** `?daily` (today) or `?daily=YYYY-MM-DD` (that day) in the address; null without it. A bad date means today. */
export function dailyFromQuery(search: string, today: string): string | null {
  const q = new URLSearchParams(search)
  if (!q.has('daily')) return null
  const v = q.get('daily') ?? ''
  return isDayKey(v) ? v : today
}

export type DailyStream = 'crate' | 'drops' | 'waves' | 'fog'

/** One day's challenge: its date, tonight's fog and a fresh random stream for each thing it rolls. */
export interface DailyRun {
  date: string
  difficulty: string
  /** Fog thickness x this. */
  fog: number
  rnd: Record<Exclude<DailyStream, 'fog'>, () => number>
}

/** The stream for one thing on one date. */
export function dailyRnd(date: string, what: DailyStream): () => number { return mulberry32(seedOf(`${DAILY.salt}|${date}|${what}`)) }

/** Everything for the challenge on `date` ('YYYY-MM-DD'). */
export function dailyRun(date: string): DailyRun {
  const [a, b] = DAILY.fog
  return {
    date, difficulty: DAILY.difficulty,
    fog: a + (b - a) * dailyRnd(date, 'fog')(),
    rnd: { crate: dailyRnd(date, 'crate'), drops: dailyRnd(date, 'drops'), waves: dailyRnd(date, 'waves') },
  }
}

/** 'Fri 11 Dec 2026' for the menus. */
export function dayName(date: string): string {
  if (!isDayKey(date)) return date
  const [y, m, d] = date.split('-').map(Number)
  const t = new Date(y, m - 1, d)
  return `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][t.getDay()]} ${d} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${y}`
}
