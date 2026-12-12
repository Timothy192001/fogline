import assert from 'node:assert/strict'
import { seeded } from '../../director/director.ts'
import { yardWalls, wallBoxes, newSiege, siegeStep, upgradeWall, repairWall, nextTier, killedAt, openPiles, bunkStep, doorOf, sleepersPer, nearestGap, type Bunk } from './siege.ts'
import { makeDead, stepDead, goTo, alive, type Dead } from './deadsim.ts'
import { WALLS } from './walls.ts'
import { PILE, BUNK_INFECT } from './swarms.ts'

const yard = { x0: -20, x1: 20, z0: -15, z1: 15 }, gate = { x: 0, z: 15 }
const segs = yardWalls(yard, gate)
// a closed ring: every side covered, no piece longer than a segment, one gate
const along = (side: (s: typeof segs[0]) => boolean, len: (s: typeof segs[0]) => number) => segs.filter(side).reduce((a, s) => a + len(s), 0)
assert.ok(Math.abs(along((s) => s.nz === -1, (s) => s.x1 - s.x0) - 40) < 1e-9)
assert.ok(Math.abs(along((s) => s.nx === 1, (s) => s.z1 - s.z0) - 30) < 1e-9)
assert.ok(Math.abs(along((s) => s.nz === 1, (s) => s.x1 - s.x0) - 40) < 1e-9, 'south side incl. gate')
assert.ok(segs.every((s) => Math.max(s.x1 - s.x0, s.z1 - s.z0) <= WALLS.segment + 1e-9))
assert.equal(segs.filter((s) => s.tier === 'gate').length, 1)
// the gate opens for you, not for them; broken pieces are gaps for both
assert.equal(wallBoxes(segs, true).length, segs.length)
assert.equal(wallBoxes(segs, false).length, segs.length - 1)
segs[0].hp = 0
assert.equal(wallBoxes(segs, true).length, segs.length - 1)
segs[0].hp = segs[0].max

// upgrades and repairs
const s0 = segs[1]
assert.equal(nextTier(s0), 'sandbag')
const stock = { materials: 5 }
assert.ok(upgradeWall(s0, stock, { buildings: [], research: [] }).ok); assert.equal(stock.materials, 1); assert.equal(s0.max, 600)
assert.equal(upgradeWall(s0, { materials: 99 }, { buildings: [], research: [] }).ok, false, 'barrier needs a workshop')
assert.equal(upgradeWall(s0, { materials: 99 }, { buildings: ['workshop'], research: [] }).ok, false, 'barrier needs Better Walls research too')
assert.ok(upgradeWall(s0, { materials: 99 }, { buildings: ['workshop'], research: ['betterwalls'] }).ok)
s0.hp = s0.max / 2
const r = repairWall(s0, { materials: 9 }); assert.ok(r.ok && r.cost === 3); assert.equal(s0.hp, s0.max)
assert.equal(repairWall(s0, { materials: 9 }).ok, false)

// a swarm walks up, claws the weakest piece down, pours through and goes for the desk
const rnd = seeded(3)
const st = newSiege(yard, gate, { x: -12, z: -9 }, { x: -12, z: -4 }, 2000, { x0: -18, x1: -6, z0: -13, z1: -5 })
for (const s of st.segs) if (s.nz === -1) s.hp = s.max
const target = st.segs.find((s) => s.nz === -1 && Math.abs(s.x - 2) < 0.01)!
target.hp = 40 // the weak spot
const list: Dead[] = []
for (let i = 0; i < 5; i++) { const d = makeDead('walker', target.x + (i - 2) * 0.8, -26, rnd); goTo(d, st.desk.x, st.desk.z); d.siege = true; d.speed = 1.2; list.push(d) }
const ctx = (boxes: ReturnType<typeof wallBoxes>) => ({ px: 60, pz: 60, visible: true, night: true, speedMul: 1, boxes, rnd })
let broke = 0
for (let i = 0; i < 1200 && st.deskHp === 2000; i++) { broke += siegeStep(list, st, 0.05).length; stepDead(list, 0.05, ctx(wallBoxes(st.segs, true))) }
assert.ok(broke >= 1, 'they broke a piece')
assert.ok(target.hp <= 0, 'the weakest one')
assert.ok(st.deskHp < 2000, `and reached the desk (${st.deskHp})`)
assert.ok(list.every((d) => alive(d)))

// a pile: twelve pressing one piece for 6 s lets runners over; six kills collapse it
const st2 = newSiege(yard, gate, { x: -12, z: -9 }, { x: -12, z: -4 }, 2000, { x0: -18, x1: -6, z0: -13, z1: -5 })
for (const s of st2.segs) s.hp = s.max = 1e9
const seg = st2.segs.find((s) => s.nz === -1 && Math.abs(s.x - 2) < 0.01)!
const crowd: Dead[] = []
for (let i = 0; i < PILE.press; i++) { const d = makeDead('walker', seg.x + seg.nx * 0.75, seg.z + seg.nz * 0.75, rnd); d.siege = true; crowd.push(d) }
for (let t = 0; t < PILE.pressSec + 0.2; t += 0.1) siegeStep(crowd, st2, 0.1)
assert.equal(openPiles(st2).length, 1)
const run = makeDead('runner', seg.x + seg.nx * 1.5, seg.z + seg.nz * 1.5, rnd); run.siege = true
siegeStep([run], st2, 0.05)
assert.ok(run.z > yard.z0, 'the runner went over')
for (let i = 0; i < PILE.killsToCollapse; i++) killedAt(st2, seg.x + seg.nx, seg.z + seg.nz)
assert.equal(openPiles(st2).length, 0)
assert.equal(nearestGap(st2.segs, 0, -20), null)

// the bunkhouse door: by night a zombie there turns one sleeper after 5 s, one more every 10 s
const b: Bunk = { placed: { id: 'bunkhouse', x: 4, z: 4, rot: 0, bpDone: 40, done: true }, doorSec: 0, turned: 0 }
const door = doorOf(b.placed)
const z = makeDead('walker', door.x, door.z, rnd)
let turned = 0
for (let t = 0; t < BUNK_INFECT.doorSec + BUNK_INFECT.everySec + 0.5; t += 0.5) turned += bunkStep(b, [z], 0.5, true, 4)
assert.equal(turned, 2)
assert.equal(bunkStep(b, [z], 1, false, 4), 0); assert.equal(b.doorSec, 0, 'by day it is safe')
assert.deepEqual(sleepersPer([b, b, b], 6), [4, 2, 0])
console.log('siege ok')
