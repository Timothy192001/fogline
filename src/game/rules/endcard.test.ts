import assert from 'node:assert/strict'
import { ENDCARD, num, accuracy, timeLine, plural, namesLine, menLost, epitaphKind, pickEpitaph, holdCard, standCard, hudRows, esc, shareText, fileName, wrap, type HoldEnd, type StandEnd } from './endcard.ts'

// numbers
assert.equal(num(0), '0'); assert.equal(num(999), '999'); assert.equal(num(1000), '1,000'); assert.equal(num(1234567), '1,234,567')
assert.equal(num(-5), '0'); assert.equal(num(NaN), '0'); assert.equal(num(12.6), '13')
assert.equal(accuracy(0, 0), '0%'); assert.equal(accuracy(1, 3), '33%'); assert.equal(accuracy(9, 4), '100%')
assert.equal(timeLine(0), '0:00'); assert.equal(timeLine(605.9), '10:05'); assert.equal(timeLine(3725), '1:02:05')
assert.equal(plural(1, 'night'), '1 night'); assert.equal(plural(6, 'night'), '6 nights'); assert.equal(plural(0, 'round'), '0 rounds')

// names
assert.equal(namesLine([]), 'none')
assert.equal(namesLine(['Hale']), 'Hale')
assert.equal(namesLine(['Hale', 'Lin']), 'Hale and Lin')
assert.equal(namesLine(['Hale', 'Lin', 'Weir']), 'Hale, Lin and Weir')
assert.equal(namesLine(['a', 'b', 'c', 'd'], 2), 'a, b and 2 more')
assert.deepEqual(menLost(['Hale', 'Lin'], ['Lin', 'Weir'], ['Doyle', '']), ['Hale', 'Lin', 'Weir', 'Doyle'])

// epitaphs: the right list, the same line for the same ending, every line used by some seed
assert.equal(epitaphKind(true, true, 1), 'won')
assert.equal(epitaphKind(false, true, 9), 'turned')
assert.equal(epitaphKind(false, false, ENDCARD.shortStand), 'short')
assert.equal(epitaphKind(false, false, ENDCARD.shortStand + 1), 'fell')
for (const k of ['won', 'fell', 'short', 'turned'] as const) {
  const list = ENDCARD.epitaphs[k]
  assert.ok(list.length >= 2, `${k} has a few lines`)
  for (const l of list) assert.ok(l.length > 5 && l.length <= 80, `${k}: short line`)
  const seen = new Set<string>()
  for (let s = 0; s < 50; s++) { const e = pickEpitaph(k, s); assert.ok(list.includes(e)); assert.equal(e, pickEpitaph(k, s)); seen.add(e) }
  assert.equal(seen.size, list.length, `${k}: every line can come up`)
}
assert.ok(ENDCARD.epitaphs.won.includes(pickEpitaph('won', -3)) && ENDCARD.epitaphs.won.includes(pickEpitaph('won', NaN)))

// Hold the Line: the plan's rows first, in its order, with the right numbers
const hold: HoldEnd = { rounds: 12, difficulty: 'Hot Sector', seconds: 1265, alive: 3, squad: 5, kills: 1234, lineKills: 2001, headshots: 210, limbs: 40, downed: 1, pay: 23450, hits: 300, shots: 400, quest: 'hunting', parts: 2, partsOf: 4, medals: ['Stood Fast'], turned: false, best: 9 }
const hc = holdCard(hold)
assert.deepEqual(hc.rows.slice(0, 8).map((r) => r.label), ['Rounds held', 'Pay earned', 'Your kills', 'Head shots', 'Accuracy', 'Men still standing', 'Signal Quest', 'Medals earned'])
assert.deepEqual(hc.rows.slice(0, 8).map((r) => r.value), ['12', '23,450', '1,234', '210', '75%', '3 / 5', 'Not done (2 of 4 parts)', 'Stood Fast'])
assert.equal(hc.title, 'Overrun'); assert.equal(hc.headline, 'You held 12 rounds'); assert.equal(hc.note, 'New best: 12 rounds held (was 9)'); assert.equal(hc.epitaph, '')
assert.equal(hc.rows.find((r) => r.label === 'Time in the line')!.value, '21:05')
assert.equal(holdCard({ ...hold, quest: 'sent' }).rows[6]!.value, 'Signal sent: mentioned in despatches')
assert.equal(holdCard({ ...hold, quest: 'sent' }).rows[6]!.medal, true)
assert.equal(holdCard({ ...hold, parts: 0 }).rows[6]!.value, 'Not done')
assert.equal(holdCard({ ...hold, medals: [] }).rows[7]!.value, 'none')
assert.equal(holdCard({ ...hold, rounds: 1, best: 0 }).note, '')
assert.equal(holdCard({ ...hold, rounds: 3, best: 1 }).note, 'New best: 3 rounds held (was 1)')
assert.equal(holdCard({ ...hold, rounds: 3, best: 9, turned: true }).note, 'The Trench Rot took you. Your best: 9 rounds held')
assert.equal(holdCard({ ...hold, turned: true }).title, 'Turned')

// Last Stand lost: nights held, men lost by name, nests, orders, an epitaph
const stand: StandEnd = { won: null, turned: false, nights: 6, fellOn: 7, fellAt: '4:12', difficulty: 'The Salient', alive: 0, squad: 6, lost: ['Hale', 'Mercer', 'Okafor'], nests: 2, nestsOf: 5, orders: 4, hqMedals: 1, kills: 380, lineKills: 1450, raids: 2, downed: 3, medals: [] }
const sc = standCard(stand)
assert.equal(sc.title, 'Overrun'); assert.equal(sc.headline, 'You held for 6 nights')
const row = (c: typeof sc, l: string) => c.rows.find((r) => r.label.startsWith(l))!
assert.equal(row(sc, 'Men lost').label, 'Men lost (3)'); assert.equal(row(sc, 'Men lost').value, 'Hale, Mercer and Okafor')
assert.equal(row(sc, 'Nests destroyed').value, '2 / 5'); assert.equal(row(sc, 'HQ orders done').value, '4')
assert.equal(row(sc, 'Fell on night').value, '7, 4:12 to dawn'); assert.equal(row(sc, "Whole line's kills").value, '1,450')
assert.ok(ENDCARD.epitaphs.fell.includes(sc.epitaph)); assert.equal(sc.epitaph, standCard(stand).epitaph)
assert.equal(standCard({ ...stand, nights: 1 }).headline, 'You held for 1 night')
assert.ok(ENDCARD.epitaphs.short.includes(standCard({ ...stand, nights: 1 }).epitaph))
assert.ok(ENDCARD.epitaphs.turned.includes(standCard({ ...stand, turned: true }).epitaph))
assert.equal(standCard({ ...stand, turned: true }).title, 'Turned')
// won
const won = standCard({ ...stand, won: 'nests', nights: 11, alive: 4, nests: 5 })
assert.equal(won.title, 'Relieved'); assert.equal(won.headline, 'You held for 11 nights')
assert.ok(ENDCARD.epitaphs.won.includes(won.epitaph)); assert.equal(row(won, 'Won by').value, 'blowing every nest')
assert.ok(!won.rows.some((r) => r.label === 'Fell on night' || r.label === 'Times downed'))
assert.equal(row(standCard({ ...stand, won: 'nights' }), 'Won by').value, 'holding to the last night')

// for the HUD: escaped, a ribbon on medal rows
assert.equal(esc('<b>"x" & \'y\''), '&lt;b&gt;&quot;x&quot; &amp; &#39;y&#39;')
const hr = hudRows(holdCard({ ...hold, quest: 'sent' }))
assert.equal(hr.length, hc.rows.length)
assert.equal(hr[6]![0], '<span class="medal"></span>Signal Quest'); assert.equal(hr[0]![0], 'Rounds held')
assert.equal(hudRows({ ...hc, rows: [{ label: 'a<b', value: 'O\'Neil' }] })[0]![1], 'O&#39;Neil')

// sharing
assert.equal(shareText(sc), 'You held for 6 nights in Fogline (Last Stand). Overrun.')
assert.equal(fileName(hc, { y: 2026, m: 3, d: 9 }), 'fogline-end-hold-2026-03-09.png')

// wrapping (one unit a character)
assert.deepEqual(wrap('the fog gave ground before they did', 12, (s) => s.length), ['the fog gave', 'ground', 'before they', 'did'])
assert.deepEqual(wrap('', 10, (s) => s.length), [])
assert.deepEqual(wrap('unbreakablelongword x', 5, (s) => s.length), ['unbreakablelongword', 'x'])
