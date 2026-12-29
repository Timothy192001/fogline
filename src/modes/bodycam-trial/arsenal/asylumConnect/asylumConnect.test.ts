import assert from 'node:assert/strict'
import { galleryY, receptionZ } from '../../asylumLayout.ts'
import { makeZombie, place } from '../../zombieBrain.ts'
import { Partner } from '../../partner.ts'
import { annex } from './annex.ts'
import { anchors, connect, type Area } from './plan.ts'
import { navigation, walk, type Foot } from './navigation.ts'
import { follow, pursue } from './followers.ts'

// Small contract fixtures remain independent of optional scenery modules.
// Offset the rooms to exercise the same translation used by their roots.
const z = receptionZ
const spawn = { x: 0, y: 0, z: 0 }
const rooms: Record<string, Area> = {}
for (const [id, door] of Object.entries(anchors)) {
  const entry = { x: door.x + 0.15, y: door.y, z: door.z - 0.05 }
  const depth = (x: number, z: number) => (x - entry.x) * door.dx + (z - entry.z) * door.dz
  const side = (x: number, z: number) => (x - entry.x) * door.dz - (z - entry.z) * door.dx
  rooms[id] = {
    entrances: [entry],
    floorAt(x, _, z) {
      const d = depth(x, z)
      if (d < 0 || d > 10 || Math.abs(side(x, z)) > 2) return
      return id === 'basement' ? -Math.min(3.6, Math.max(0, d - 1) * 0.6) : entry.y
    },
    isClear(x, _, z, r) {
      const d = depth(x, z)
      return Math.abs(side(x, z)) <= (d < 1 ? 0.8 : 2) - r && d <= 10 - r
    },
  }
}
const sealed = connect({}).map
const targets: Record<string, Foot> = {
  'west-wards': { x: -12, y: 0, z: z - 10.4 },
  'upper-ward': { x: 2, y: galleryY, z: z - 19 },
  basement: { x: 13.4, y: -3.6, z: z + 0.2 },
  courtyard: { x: 0, y: 0, z: z - 31 },
}
function distance(a: Foot, b: Foot) { return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) }

const local: Record<string, Area> = {}
for (const id of Object.keys(anchors)) {
  const { area, sheets } = annex(id)
  local[id] = area
  for (const sheet of sheets.values()) {
    assert.ok(sheet.position.every(Number.isFinite))
    assert.ok(sheet.index.every(i => i >= 0 && i * 3 < sheet.position.length))
  }
}
for (const areas of [rooms, local]) {
  const { map } = connect(areas)
  const nav = navigation(map)
  for (const [id, target] of Object.entries(targets)) {
    const d = anchors[id]
    assert.equal(sealed.step(d.x, d.y, d.z), undefined)
    assert.equal(map.step(d.x, d.y, d.z), d.y)
    assert.equal(map.step(d.x + d.dz * 0.65, d.y, d.z - d.dx * 0.65), undefined)
    const p = { ...spawn }
    for (const end of [target, spawn]) {
      for (let i = 0; i < 1800 && distance(p, end) > 0.08; i++) {
        const next = nav.route(p, end)
        const k = Math.min(1, 0.11 / (distance(p, next) || 1))
        const y = p.y
        walk(map, p, (next.x - p.x) * k, (next.z - p.z) * k, p)
        assert.ok(Math.abs(y - p.y) < 0.09)
        assert.equal(map.step(p.x, p.y, p.z), p.y)
      }
      assert.ok(distance(p, end) < 0.09, id + ' stopped at ' + JSON.stringify(p))
    }

    const player = { position: target, velocity: spawn, yaw: 0 }
    const partner = new Partner({ ...player, position: spawn })
    const boots = { ...spawn }, feet = { ...spawn }
    const zombie = makeZombie(37)
    const viewer = { x: target.x, z: target.z, fx: 0, fz: -1 }
    const local = { ...viewer }
    place(zombie, 0, 0, Math.PI, 'shamble')
    let hit = false
    for (let i = 0; i < 3200 && !hit; i++) {
      follow(partner, boots, player, [], i / 20, 0.05, nav)
      hit = pursue(zombie, feet, target, viewer, [], 0.05, nav, local)
    }
    assert.ok(hit && distance(feet, target) < 1.2, id + ' pursuit ' + JSON.stringify(feet))
    assert.ok(distance(boots, target) < 1.5, id + ' partner ' + JSON.stringify(boots))
  }
  assert.ok(!nav.clear({ x: 2, y: 0, z }, { x: 2, y: galleryY, z }))
  assert.equal(map.step(0, galleryY, z), undefined)
  assert.equal(map.step(-2, 0, z - 5), undefined)
  assert.ok(walk(map, spawn, 0, -100, { ...spawn }).z > z - (areas === rooms ? 33 : 37))
}
console.log('asylum connections: four round trips and floor-aware pursuit')

// Complete the loop explicitly, so the shorter original stair cannot mask
// a break in the east return, even if the route search favours it.
{
  const { map, stair } = connect(local)
  if (!stair) throw new Error('Missing return stair')
  const p = { x: 2, y: galleryY, z: stair.top.z }
  const turn = stair.top.x + 9.2
  const route = [[p.x, p.z, galleryY], [stair.top.x, p.z, galleryY],
    [turn, p.z, 0], [turn, stair.foot.z, 0], [0, stair.foot.z, 0]]
  for (const [x, z, y] of [...route, ...route.reverse()]) {
    walk(map, p, x - p.x, z - p.z, p)
    assert.ok(distance({ x, y, z }, p) < 1e-6, 'service flight ' + JSON.stringify(p))
  }
}
