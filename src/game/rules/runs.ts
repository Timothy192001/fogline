// Hold the Line runs (plan Step 89): the local top-ten table, the best Daily Challenge score for each date, and
// the "Start at round 10" option once you've reached round 20.
// A run is ranked by rounds held, then Pay earned, then kills; a new run that only ties goes below the old ones.
// Plain code: no three, no page. Tim: change the tables.

/** Tim: how many runs the table keeps, and how many days of daily scores. */
export const RUNS = { keep: 10, dailyDays: 60 }

/** Tim: "Start at round 10": which round, when it unlocks (the round you must have reached), and the Pay you start with. */
export const START_AT = { round: 10, unlockReached: 20, pay: 4000 }

export interface RunRecord {
  /** Rounds held (the round you fell in, minus one). */
  held: number
  /** Pay earned this game. */
  pay: number
  kills: number
  /** Difficulty id (rules/difficulty.ts). */
  diff: string
  /** The day it was played, 'YYYY-MM-DD'. */
  date: string
  /** A Daily Challenge run. */
  daily?: boolean
  /** Started at this round (Start at round 10); missing = round 1. */
  from?: number
}

/** Negative when `a` ranks above `b`. */
export function compareRuns(a: RunRecord, b: RunRecord): number {
  return b.held - a.held || b.pay - a.pay || b.kills - a.kills
}

/** Put a run into the table: the new table and its place (1 = top), or place 0 if it didn't make it. */
export function addRun(list: readonly RunRecord[], run: RunRecord, keep = RUNS.keep): { list: RunRecord[]; place: number } {
  const out = [...list]
  let i = 0
  while (i < out.length && compareRuns(out[i], run) <= 0) i++ // ties: the older run stays above
  out.splice(i, 0, run)
  out.length = Math.min(out.length, keep)
  return { list: out, place: i < keep ? i + 1 : 0 }
}

const num = (v: unknown): number => (typeof v === 'number' && isFinite(v) ? Math.max(0, Math.floor(v)) : 0)

/** A run read from the save file, or null if it isn't one. */
export function cleanRun(x: unknown): RunRecord | null {
  if (!x || typeof x !== 'object') return null
  const r = x as Record<string, unknown>
  if (typeof r.held !== 'number' || !isFinite(r.held)) return null
  const run: RunRecord = { held: num(r.held), pay: num(r.pay), kills: num(r.kills), diff: typeof r.diff === 'string' ? r.diff : 'hot', date: typeof r.date === 'string' ? r.date : '' }
  if (r.daily === true) run.daily = true
  if (num(r.from) > 1) run.from = num(r.from)
  return run
}

/** The top-ten table from the save file: junk dropped, sorted, at most `keep`. */
export function cleanRuns(x: unknown, keep = RUNS.keep): RunRecord[] {
  if (!Array.isArray(x)) return []
  return x.map(cleanRun).filter((r): r is RunRecord => !!r).sort(compareRuns).slice(0, keep)
}

/** The daily bests from the save file (date -> run): junk dropped, only the newest `days` dates kept. */
export function cleanDaily(x: unknown, days = RUNS.dailyDays): Record<string, RunRecord> {
  const out: Record<string, RunRecord> = {}
  if (!x || typeof x !== 'object') return out
  const good = Object.entries(x).filter(([k]) => /^\d{4}-\d{2}-\d{2}$/.test(k)).map(([k, v]) => [k, cleanRun(v)] as const)
  const keep = good.filter(([, r]) => r).sort(([a], [b]) => (a < b ? -1 : 1)).slice(-days)
  for (const [k, r] of keep) out[k] = { ...r!, date: k, daily: true }
  return out
}

/** A daily run played on `date`: the new bests, and whether it beat that date's best. */
export function addDaily(bests: Record<string, RunRecord>, date: string, run: RunRecord): { bests: Record<string, RunRecord>; best: boolean } {
  const old = bests[date]
  if (old && compareRuns(old, run) <= 0) return { bests, best: false }
  return { bests: cleanDaily({ ...bests, [date]: { ...run, date, daily: true } }), best: true }
}

/** Has the save's best (rounds held) reached the round that unlocks starting at round 10? */
export function canStartAt(bestHeld: number): boolean { return bestHeld + 1 >= START_AT.unlockReached }

/** Where a run that starts at round `from` begins: the round counter before the first round, and the Pay. */
export function startAt(from: number, startPay: number): { wave: number; pay: number } {
  return from > 1 ? { wave: from - 1, pay: START_AT.pay } : { wave: 0, pay: startPay }
}
