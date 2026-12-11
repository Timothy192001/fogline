import assert from 'node:assert/strict'
import { NESTS, nestsOn, extraPerNight, nestKind, blastHurt, Fuse, loadNests } from './nests.ts'
import { RAIDS, RAID_IDS } from './raids.ts'

// they grow: three at first, four from night 4, five from night 7; blown ones stay gone
assert.equal(nestsOn(1, []).length, 3); assert.equal(nestsOn(3, []).length, 3)
assert.equal(nestsOn(4, []).length, 4); assert.equal(nestsOn(14, []).length, 5)
assert.deepEqual(nestsOn(8, ['n2', 'n5']).map((s) => s.id), ['n1', 'n3', 'n4'])
// each sends about a zombie every 40 s, so fewer nests means fewer of them
assert.equal(extraPerNight(3, 720), 54); assert.ok(extraPerNight(2, 720) < extraPerNight(3, 720)); assert.equal(extraPerNight(0, 720), 0)
// runners only later
assert.equal(nestKind(1, 0), 'shambler'); assert.equal(nestKind(NESTS.runnersFrom, 0), 'runner'); assert.equal(nestKind(9, 0.9), 'shambler')
// the blast: close is deadly to you, far is nothing
assert.ok(blastHurt(1) >= 100 && blastHurt(6) > 0 && blastHurt(NESTS.blast.hurt) === 0 && blastHurt(30) === 0)
// the fuse blows once
const f = new Fuse('n1', 1)
assert.ok(!f.step(0.6)); assert.ok(f.step(0.6)); assert.ok(!f.step(0.6))
// out in no-man's-land, apart from each other and from the raid targets
for (const s of NESTS.spots) {
  assert.ok(s.z < -30 && s.z > -90, s.id)
  for (const o of NESTS.spots) if (o !== s) assert.ok(Math.hypot(o.x - s.x, o.z - s.z) > 20)
  for (const r of RAID_IDS) assert.ok(Math.hypot(RAIDS.sites[r].x - s.x, RAIDS.sites[r].z - s.z) > RAIDS.sites[r].r + 8, `${s.id} clear of ${r}`)
}
assert.deepEqual(loadNests(['n3', 'x', 'n3', 4, 'n1']), ['n3', 'n1']); assert.deepEqual(loadNests(null), [])
console.log('nests ok')
