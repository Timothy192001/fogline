import assert from 'node:assert/strict'
import { BLOCKS, blockRect, entries, blockAt, onRoad, HOLDFAST, TOWN } from './ridgeway.ts'
import { BLOCK_IDS } from './outposts.ts'

// every search block is placed once, plus the Holdfast in the centre
for (const id of BLOCK_IDS) assert.equal(BLOCKS.filter((b) => b.id === id).length, 1, id)
assert.equal(BLOCKS.length, 9)
const hf = BLOCKS.find((b) => b.id === 'holdfast')!
assert.deepEqual([hf.gx, hf.gz], [0, 0])
// blocks are 40 x 40, 10 m apart, inside the 160 m map, and never overlap
for (const b of BLOCKS) {
  const r = blockRect(b)
  assert.equal(r.x1 - r.x0, 40); assert.equal(r.z1 - r.z0, 40)
  assert.ok(r.x0 >= -TOWN.size / 2 && r.x1 <= TOWN.size / 2 && r.z0 >= -TOWN.size / 2 && r.z1 <= TOWN.size / 2)
}
assert.equal(blockRect({ gx: 1, gz: 0 }).x0 - blockRect({ gx: 0, gz: 0 }).x1, TOWN.road)
// the 40 x 30 yard sits inside the Holdfast cell
const y = HOLDFAST.yard, c = blockRect(hf)
assert.equal(y.x1 - y.x0, 40); assert.equal(y.z1 - y.z0, 30)
assert.ok(y.x0 >= c.x0 && y.x1 <= c.x1 && y.z0 >= c.z0 && y.z1 <= c.z1)
// 2 entries per side, each on a road
const es = entries()
for (const s of ['N', 'E', 'S', 'W']) assert.equal(es.filter((e) => e.side === s).length, 2)
for (const e of es) assert.ok(onRoad(e.x, e.z), JSON.stringify(e))
assert.equal(blockAt(0, 0)?.id, 'holdfast')
assert.equal(blockAt(50, 0)?.id, 'police')
assert.ok(onRoad(25, 0))
console.log('ridgeway ok')

// blockout
import { blockParts, townParts, towardCentre } from './ridgeway.ts'
const parts = townParts()
for (const p of parts) { assert.ok(p.x1 > p.x0 && p.z1 > p.z0, JSON.stringify(p)); assert.ok(Math.abs(p.x0) <= 80 && Math.abs(p.x1) <= 80 && Math.abs(p.z0) <= 80 && Math.abs(p.z1) <= 80) }
// every search building has a door: a 2 m gap you can walk through from the road toward the room centre
for (const b of BLOCKS.filter((b) => b.search)) {
  const ps = blockParts(b)
  const walls = ps.filter((p) => p.kind === 'wall' || p.kind === 'solid')
  assert.ok(ps.filter((p) => p.kind === 'wall').length >= 5, b.id) // 4 walls, one split by the door
  const roof = ps.find((p) => p.kind === 'roof')!
  const rc = { x: (roof.x0 + roof.x1) / 2, z: (roof.z0 + roof.z1) / 2 }
  const side = towardCentre(b)
  const dir = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[side]
  // walk from 8 m outside the door straight to the room centre, a body of radius 0.3
  let ok = true
  for (let t = 0; t <= 1; t += 0.01) {
    const x = rc.x + dir[0] * 13 * (1 - t), z = rc.z + dir[1] * 13 * (1 - t)
    for (const w of walls) if (x + 0.3 > w.x0 && x - 0.3 < w.x1 && z + 0.3 > w.z0 && z - 0.3 < w.z1) ok = false
  }
  assert.ok(ok, `${b.id}: the door is blocked`)
}
// the roads stay clear of solid parts and walls
const solids = parts.filter((p) => p.kind === 'solid' || p.kind === 'wall' || p.kind === 'fence')
for (const e of entries()) for (let t = 0; t <= 1; t += 0.02) {
  const x = e.x * (1 - t) + (e.side === 'E' || e.side === 'W' ? 0 : e.x) * t, z = e.z * (1 - t) + (e.side === 'N' || e.side === 'S' ? 0 : e.z) * t
  for (const s of solids) assert.ok(!(x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1), `road at ${x},${z} blocked`)
}
console.log('blockout ok')

// containers stand inside each search room, apart, and clear of the door
import { containerSpots, searchRoom } from './ridgeway.ts'
for (const b of BLOCKS.filter((b) => b.search)) {
  const r = searchRoom(b)!
  for (const n of [6, 10]) {
    const s = containerSpots(b, n)
    assert.equal(s.length, n, `${b.id} ${n}`)
    for (const p of s) assert.ok(p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1)
    for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) assert.ok(Math.hypot(s[i].x - s[j].x, s[i].z - s[j].z) > 1.8, `${b.id}: two containers on top of each other`)
  }
}
assert.equal(searchRoom(BLOCKS.find((b) => b.id === 'holdfast')!), null)
// open spots (nests, flags) stand clear of every building; blockedAt finds walls
import { openSpot, blockedAt } from './ridgeway.ts'
for (const b of BLOCKS) { const o = openSpot(b); assert.ok(!blockedAt(o.x, o.z, 2), b.id); const r = blockRect(b); assert.ok(o.x > r.x0 && o.x < r.x1 && o.z > r.z0 && o.z < r.z1) }
assert.ok(blockedAt(HOLDFAST.shop.x - HOLDFAST.shop.w / 2, HOLDFAST.shop.z), 'the shop wall')
console.log('containers ok')
