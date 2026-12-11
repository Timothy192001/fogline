import assert from 'node:assert/strict'
import { addRun, compareRuns, cleanRuns, cleanDaily, addDaily, canStartAt, startAt, RUNS, START_AT, type RunRecord } from './runs.ts'

const run = (held: number, pay = 0, kills = 0, extra: Partial<RunRecord> = {}): RunRecord => ({ held, pay, kills, diff: 'hot', date: '2026-12-11', ...extra })

// ranking: rounds, then Pay, then kills
assert.ok(compareRuns(run(5), run(4)) < 0)
assert.ok(compareRuns(run(5, 100), run(5, 200)) > 0)
assert.ok(compareRuns(run(5, 100, 9), run(5, 100, 3)) < 0)
assert.equal(compareRuns(run(5, 1, 1), run(5, 1, 1)), 0)

// the top ten: sorted, capped, the place reported
{
  let list: RunRecord[] = []
  const places: number[] = []
  for (const h of [3, 8, 1, 12, 5, 5, 7, 2, 9, 4]) { const r = addRun(list, run(h, h * 100)); list = r.list; places.push(r.place) }
  assert.equal(list.length, RUNS.keep)
  assert.deepEqual(list.map((r) => r.held), [12, 9, 8, 7, 5, 5, 4, 3, 2, 1])
  assert.deepEqual(places.slice(0, 4), [1, 1, 3, 1])
  // a run worse than all ten doesn't get in; a better one pushes the last out
  const low = addRun(list, run(0)); assert.equal(low.place, 0); assert.equal(low.list.length, 10); assert.equal(low.list.at(-1)!.held, 1)
  const hi = addRun(list, run(10, 5000, 1, { diff: 'salient' })); assert.equal(hi.place, 2); assert.equal(hi.list[1].diff, 'salient'); assert.equal(hi.list.at(-1)!.held, 2)
  // a tie goes below the run already there
  const tie = addRun(list, run(9, 900, 0, { date: 'new' })); assert.equal(tie.place, 3); assert.equal(tie.list[1].date, '2026-12-11')
  // the old list is not changed
  assert.equal(list.length, 10)
}

// from the save file: junk dropped, sorted, at most ten
{
  const raw = [run(2), { held: 'x' }, null, 7, { held: 9, pay: -5, kills: 3.7, diff: 4, date: '2026-12-01', daily: true, from: 10 }, ...Array.from({ length: 12 }, (_, i) => run(i))]
  const l = cleanRuns(raw)
  assert.equal(l.length, 10)
  assert.deepEqual(l[0], { held: 11, pay: 0, kills: 0, diff: 'hot', date: '2026-12-11' })
  const nine = l.find((r) => r.held === 9 && r.daily)!
  assert.deepEqual(nine, { held: 9, pay: 0, kills: 3, diff: 'hot', date: '2026-12-01', daily: true, from: 10 })
  assert.deepEqual(cleanRuns('nope'), [])
}

// daily bests: one per date, only better runs replace it, old dates fall off
{
  let b: Record<string, RunRecord> = {}
  let r = addDaily(b, '2026-12-11', run(6, 600)); b = r.bests; assert.ok(r.best)
  r = addDaily(b, '2026-12-11', run(4, 900)); assert.ok(!r.best); assert.equal(r.bests['2026-12-11'].held, 6)
  r = addDaily(b, '2026-12-11', run(6, 600)); assert.ok(!r.best) // a tie isn't a new best
  r = addDaily(b, '2026-12-11', run(7, 10)); b = r.bests; assert.ok(r.best); assert.equal(b['2026-12-11'].held, 7); assert.equal(b['2026-12-11'].daily, true)
  r = addDaily(b, '2026-12-12', run(1)); b = r.bests; assert.equal(Object.keys(b).length, 2)
  const many: Record<string, unknown> = { junk: run(3), '2026-12-13': 'x' }
  for (let d = 0; d < 70; d++) many[new Date(Date.UTC(2026, 9, 1 + d)).toISOString().slice(0, 10)] = run(d) // 1 Oct .. 9 Dec
  const c = cleanDaily(many)
  assert.equal(Object.keys(c).length, RUNS.dailyDays)
  assert.ok(!('junk' in c) && !('2026-12-13' in c))
  assert.ok('2026-12-09' in c && !('2026-10-01' in c)) // the newest kept
  assert.deepEqual(cleanDaily(null), {})
}

// Start at round 10: unlocked once you've reached round 20 (held 19), and starts with the table's Pay
assert.equal(canStartAt(0), false)
assert.equal(canStartAt(START_AT.unlockReached - 2), false)
assert.equal(canStartAt(START_AT.unlockReached - 1), true)
assert.equal(canStartAt(40), true)
assert.deepEqual(startAt(1, 500), { wave: 0, pay: 500 })
assert.deepEqual(startAt(START_AT.round, 500), { wave: START_AT.round - 1, pay: START_AT.pay })
console.log('runs tests passed')
