import assert from 'node:assert/strict'
import { RAIDS, RAID_IDS, toggleRaid, siteAt, siteOf, looted, pushSize, home, loadRaids } from './raids.ts'
import { SEARCH } from './search.ts'

// choose up to two; choosing again drops it
let c = toggleRaid([], 'plane')
c = toggleRaid(c, 'guns')
assert.deepEqual(toggleRaid(c, 'post'), ['plane', 'guns'])
assert.deepEqual(toggleRaid(c, 'plane'), ['guns'])
// every target's spots exist in the search list, and are inside its radius; targets don't overlap
const ids = new Set(SEARCH.spots.map((s) => s.id))
for (const id of RAID_IDS) {
  const s = RAIDS.sites[id]
  assert.ok(s.spots.length >= 2, id)
  for (const sp of s.spots) {
    assert.ok(ids.has(sp), sp)
    const o = SEARCH.spots.find((q) => q.id === sp)!
    assert.ok(Math.hypot(o.x - s.x, o.z - s.z) < s.r, `${sp} inside ${id}`)
    assert.equal(siteOf(sp), id)
  }
  assert.equal(siteAt(s.x, s.z), id)
  for (const o of RAID_IDS) if (o !== id) assert.ok(Math.hypot(RAIDS.sites[o].x - s.x, RAIDS.sites[o].z - s.z) > s.r + RAIDS.sites[o].r)
  assert.ok(s.z < -50, 'out past the wire') // well out in no-man's-land
}
assert.equal(siteAt(0, 0), null)
assert.equal(siteOf('crate-t1'), null)
// looted once every spot is searched
const done = new Set(['plane-1'])
assert.ok(!looted('plane', (s) => done.has(s)))
done.add('plane-2')
assert.ok(looted('plane', (s) => done.has(s)))
// the Big Push grows with the nights, to a cap; home is the trench
assert.ok(pushSize(1) < pushSize(10) && pushSize(100) === RAIDS.push.max)
assert.ok(home(0) && !home(-5))
assert.deepEqual(loadRaids(['post', 'x', 'post', 'farm', 'guns']), ['post', 'farm'])
assert.deepEqual(loadRaids(7), [])
console.log('raids ok')
