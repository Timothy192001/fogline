import assert from 'node:assert/strict'
import { buildNav, navRoute, nextPoint, clampToNav } from './nav.ts'
import { DUGOUT } from './dugout.ts'
import { NET } from './trenchnet.ts'

const nav = buildNav({ x0: -100, x1: 100, z0: -1, z1: 1 })
const all = () => true
// from the support line to the dugout room: along the support line, down the stairs, through the doorway
const r = navRoute(nav, 20, NET.support.z, -12, 48, all)
assert.ok(r.length >= 4)
const areas = r.map((i) => nav.nodes[i].area)
assert.equal(areas[0], 'support'); assert.equal(areas[areas.length - 1], 'hq')
const zs = r.map((i) => nav.nodes[i].z)
assert.ok(zs.some((z) => Math.abs(z - DUGOUT.doorZ) < 0.01), 'through the doorway')
// from far along the fire trench to the support line: along the line to the communication trench, then up it
const r2 = navRoute(nav, -60, 0, 25, NET.support.z, all)
const n2 = r2.map((i) => nav.nodes[i])
assert.ok(n2.some((n) => n.x === NET.comm[0][0] && Math.abs(n.z - NET.comm[0][1]) < 0.01), 'by the way into the communication trench')
for (let i = 0; i < n2.length - 1; i++) assert.ok(n2[i + 1].x >= n2[i].x - 1e-9 || n2[i].z > 1, 'never doubles back along the fire trench')
// a closed area: no way through
assert.deepEqual(navRoute(nav, 20, NET.support.z, -12, 48, (a) => a !== 'hq').map((i) => nav.nodes[i].area).includes('hq'), false)
assert.deepEqual(navRoute(nav, -60, 0, 25, NET.support.z, (a) => a === 'line').map((i) => nav.nodes[i].area).includes('support'), false)
// next point: the next node not yet passed; none at the end
const p = nextPoint(nav, r, 20, NET.support.z)
assert.ok(p && p[0] < 20)
assert.equal(nextPoint(nav, [r[r.length - 1]], -12, 48), null)
// walkable: the dugout room and stairs are, the ground behind the support line isn't
const [cx, cz] = clampToNav(nav, -12, 48)
assert.ok(Math.abs(cx + 12) < 1e-9 && Math.abs(cz - 48) < 1e-9, 'inside the room: unchanged')
const [, sz] = clampToNav(nav, 25, NET.support.z + 5)
assert.ok(sz <= NET.support.z + NET.half, 'pushed back into the support trench')
console.log('nav tests passed')

// the stair box and the room's overlap even after padding, so nothing sticks in the doorway
{
  const r = DUGOUT.room
  const [x, z] = clampToNav(nav, DUGOUT.x, r.z0 + 0.1, 0.28)
  assert.ok(Math.abs(x - DUGOUT.x) < 1e-6 && Math.abs(z - (r.z0 + 0.1)) < 1e-6, 'the room doorway is walkable')
}
console.log('nav doorway test passed')
