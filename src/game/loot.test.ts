import assert from 'node:assert/strict'
import { LOOT, RARITIES, rollLoot, oddsFor, guardFor, tableFor, isReal, type Table } from './loot.ts'
import { GUNS } from './rules/guns.ts'

const guns = Object.keys(GUNS)
const tables = Object.keys(LOOT.tables) as Table[]
// a seeded random, so the counts are the same every run
const seeded = (s: number) => () => { s = (s * 16807) % 2147483647; return s / 2147483647 }

// every entry is a real item or gun, with sensible counts
for (const t of tables) for (const r of RARITIES) for (const e of LOOT.tables[t][r] ?? []) {
  assert.ok(isReal(e.id, guns), `${t} ${r} ${e.id}`); assert.ok(e.n[0] >= 1 && e.n[1] >= e.n[0] && e.w > 0)
}
// places map to tables
assert.equal(tableFor('crate'), 'trenchCrate'); assert.equal(tableFor('shelf'), 'officerDugout'); assert.equal(tableFor('pack'), 'deadSoldier'); assert.equal(tableFor('cupboard'), 'farmCupboard')
// odds add up and shift toward the rare as the nights go on
{
  for (const n of [1, 7, 14]) { const o = oddsFor(n); assert.ok(Math.abs(RARITIES.reduce((a, r) => a + o[r], 0) - 1) < 1e-9) }
  assert.ok(oddsFor(14).rare > oddsFor(1).rare && oddsFor(14).common < oddsFor(1).common)
}
// 10,000 rolls: only real things; rare stays rare; very rare stays very rare; finds within the table's range
for (const t of tables) for (const night of [1, 14]) {
  const rnd = seeded(7 + night), n: Record<string, number> = { common: 0, uncommon: 0, rare: 0, veryRare: 0 }
  let finds = 0
  for (let i = 0; i < 10000; i++) {
    const got = rollLoot(t, night, rnd)
    assert.ok(got.length >= 1 && got.length <= LOOT.finds[t][1])
    for (const g of got) { assert.ok(isReal(g.id, guns), g.id); assert.ok(g.n >= 1); n[g.rarity]++; finds++ }
  }
  const share = (r: string) => n[r] / finds
  const o = oddsFor(night)
  assert.ok(share('rare') < o.rare * 1.3 + 0.01, `${t} night ${night} rare ${share('rare')}`)
  assert.ok(share('veryRare') < o.veryRare * 1.5 + 0.005, `${t} night ${night} very rare ${share('veryRare')}`)
  assert.ok(share('common') > 0.4, `${t} common`)
}
// guards: none early or in the trench; some later out in the field; never more than the cap
{
  assert.equal(guardFor(2, 'field', 0, 0), null)
  assert.equal(guardFor(10, 'trench', 0, 0), null)
  assert.ok(guardFor(10, 'field', 0.01, 0.5))
  let k = 0
  for (let i = 0; i < 1000; i++) if (guardFor(14, 'ruin', i / 1000, 0.3)) k++
  assert.ok(k <= LOOT.guard.max * 1000 + 1 && k > 100, String(k))
}
console.log('loot tests passed')
