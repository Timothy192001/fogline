import assert from 'node:assert/strict'
import { SEARCH, Searched, searchWay } from './search.ts'

// careful is slower and quieter than quick; both within 2-4 s
assert.equal(searchWay(true), 'careful'); assert.equal(searchWay(false), 'quick')
assert.ok(SEARCH.time.careful > SEARCH.time.quick && SEARCH.time.quick >= 2 && SEARCH.time.careful <= 4)
assert.ok(SEARCH.noise.careful[0] < SEARCH.noise.quick[0] && SEARCH.noise.careful[1] < SEARCH.noise.quick[1])
// every kind of place is there, ids are unique
{
  const ids = new Set(SEARCH.spots.map((s) => s.id))
  assert.equal(ids.size, SEARCH.spots.length)
  for (const p of ['crate', 'shelf', 'pack', 'cupboard']) assert.ok(SEARCH.spots.some((s) => s.place === p), p)
}
// searched spots are remembered until dusk
{ const s = new Searched(); s.mark('crate-t1'); assert.ok(s.has('crate-t1')); assert.ok(!s.has('crate-t2')); s.reset(); assert.equal(s.count, 0) }
console.log('search tests passed')
