import assert from 'node:assert/strict'
import { mulberry32, seedOf, dayKey, isDayKey, dailyFromQuery, dailyRun, dailyRnd, dayName, DAILY } from './daily.ts'
import { CrateState, CRATE } from './crate.ts'
import { DropRules } from './drops.ts'
import { nextGasRound } from './gas.ts'
import type { GunId } from './guns.ts'

// the generator: same seed, same numbers, all in 0..1, and not stuck
{
  const a = mulberry32(42), b = mulberry32(42), c = mulberry32(43)
  const xs = Array.from({ length: 1000 }, a), ys = Array.from({ length: 1000 }, b), zs = Array.from({ length: 1000 }, c)
  assert.deepEqual(xs, ys)
  assert.ok(JSON.stringify(xs) !== JSON.stringify(zs))
  assert.ok(xs.every((x) => x >= 0 && x < 1))
  const mean = xs.reduce((s, x) => s + x, 0) / xs.length
  assert.ok(Math.abs(mean - 0.5) < 0.05, `mean ${mean}`)
  assert.ok(new Set(xs).size > 990)
}
// seeds from text
assert.equal(seedOf('2026-12-11'), seedOf('2026-12-11'))
assert.notEqual(seedOf('2026-12-11'), seedOf('2026-12-12'))
// dates
assert.equal(dayKey(new Date(2026, 11, 11, 23, 59)), '2026-12-11')
assert.equal(dayKey(new Date(2027, 0, 2)), '2027-01-02')
assert.ok(isDayKey('2026-12-11')); assert.ok(!isDayKey('2026-02-30')); assert.ok(!isDayKey('12/11/2026')); assert.ok(!isDayKey(''))
assert.equal(dailyFromQuery('?mode=hold', '2026-12-11'), null)
assert.equal(dailyFromQuery('?daily', '2026-12-11'), '2026-12-11')
assert.equal(dailyFromQuery('?daily=2026-01-05&debug', '2026-12-11'), '2026-01-05')
assert.equal(dailyFromQuery('?daily=nonsense', '2026-12-11'), '2026-12-11')
assert.equal(dayName('2026-12-11'), 'Fri 11 Dec 2026')

// the fog for a day: inside the table's range, the same every time for a date
{
  const f = dailyRun('2026-12-11').fog
  assert.ok(f >= DAILY.fog[0] && f <= DAILY.fog[1])
  assert.equal(dailyRun('2026-12-11').fog, f)
  const fogs = new Set(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'].map((d) => dailyRun(d).fog))
  assert.ok(fogs.size > 1, 'fog changes from day to day')
}

// Done when: two runs on the same date with the same inputs roll the same crate weapons (a different date rolls differently)
function crateRun(date: string): GunId[] {
  const st = new CrateState(() => 0.5) // the game's crate, before the daily seeds it
  st.reseed(dailyRun(date).rnd.crate)
  let looks = 0
  const look = () => (looks = (looks + 0.37) % 1) // the flicking is looks only: a different stream
  ;(st as unknown as { look: () => number }).look = look
  const owned: GunId[] = ['rifle', 'pistol']
  const got: GunId[] = []
  const all = () => true
  for (let i = 0; i < 20; i++) {
    assert.ok(st.open(() => true, owned))
    for (let t = 0; t < CRATE.roll + 0.1; t += 0.05) st.update(0.05, all)
    const g = st.take()!
    got.push(g)
    // the same inputs: take it and keep the rifle plus whatever came last
    owned[1] = g
    for (let t = 0; t < 6; t += 0.1) st.update(0.1, all) // sinks and moves if it's time
  }
  return got
}
{
  const a = crateRun('2026-12-11'), b = crateRun('2026-12-11'), c = crateRun('2026-12-12')
  assert.deepEqual(a, b)
  assert.ok(a.join() !== c.join(), "another date rolls other guns")
}
// the flicking doesn't change the picks: a crate that rolls at a different frame rate still gives the same guns
{
  const pick = (dt: number) => {
    const st = new CrateState(dailyRnd('2026-12-11', 'crate'), Math.random)
    const out: string[] = []
    for (let i = 0; i < 10; i++) { st.open(() => true, ['rifle']); for (let t = 0; t < CRATE.roll + 0.1; t += dt) st.update(dt, () => true); out.push(st.take()!); for (let t = 0; t < 6; t += dt) st.update(dt, () => true) }
    return out
  }
  assert.deepEqual(pick(1 / 30), pick(1 / 144))
}
// drops: the same kills on the same date drop the same things
{
  const drops = (date: string) => {
    const r = dailyRun(date).rnd.drops, rules = new DropRules(), out: string[] = []
    for (let k = 0; k < 400; k++) { if (k % 40 === 0) rules.newRound(); const d = rules.onKill(k * 3, r(), r()); if (d) out.push(`${k}:${d}`) }
    return out.join(',')
  }
  assert.equal(drops('2026-12-11'), drops('2026-12-11'))
  assert.ok(drops('2026-12-11').length > 0)
  assert.notEqual(drops('2026-12-11'), drops('2026-12-12'))
}
// gas rounds: the same schedule on the same date
{
  const gas = (date: string) => { const r = dailyRun(date).rnd.waves; let g = nextGasRound(0, r()); const out = [g]; for (let i = 0; i < 5; i++) out.push(g = nextGasRound(g, r())); return out }
  assert.deepEqual(gas('2026-12-11'), gas('2026-12-11'))
}
console.log('daily tests passed')
