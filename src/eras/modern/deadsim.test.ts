import assert from 'node:assert/strict'
import { seeded } from '../../director/director.ts'
import { makeDead, populate, stepDead, hear, rayDead, meleeDead, hurtDead, sweep, stepClear, pushOut, goTo, alive, TOWN_DEAD, type DeadCtx } from './deadsim.ts'

const rnd = seeded(7)
const ctx = (o: Partial<DeadCtx> = {}): DeadCtx => ({ px: 0, pz: 0, visible: true, night: false, speedMul: 1, boxes: [], rnd, ...o })

// populate: perBlock each, nest blocks more, outposts none, never inside a building
const rect = () => ({ x0: 0, x1: 40, z0: 0, z1: 40 })
const blocked = (x: number, z: number) => x > 10 && x < 30 && z > 10 && z < 30
const pop = populate(rnd, { blocks: ['grocer', 'school', 'police'], nests: ['school'], outposts: ['police'], rect, blocked })
assert.equal(pop.length, TOWN_DEAD.perBlock * 2 + TOWN_DEAD.nestExtra)
assert.ok(pop.every((d) => !blocked(d.x, d.z)))

// a walker that sees you hunts you and swings when in reach; the hit lands once per swing
const w = makeDead('walker', 0, 10, rnd)
let hits = 0
for (let i = 0; i < 400; i++) hits += stepDead([w], 0.05, ctx()).length
assert.equal(w.mind, 'hunt')
assert.ok(Math.hypot(w.x, w.z) < TOWN_DEAD.reach + 0.1, 'it closed in')
assert.ok(hits >= 7 && hits <= 16, `about one hit per ${TOWN_DEAD.cooldownSec} s: ${hits}`)
// out of sight it stays idle
const far = makeDead('walker', 0, 40, rnd)
stepDead([far], 0.1, ctx())
assert.equal(far.mind, 'idle')
// hidden (Plan mode): no hits
const z2 = makeDead('walker', 0, 0.9, rnd); z2.mind = 'hunt'; z2.aware = 5
let h2 = 0
for (let i = 0; i < 60; i++) h2 += stepDead([z2], 0.05, ctx({ visible: false })).length
assert.equal(h2, 0)
// a Listener is blind but hears
const lis = makeDead('listener', 0, 5, rnd)
stepDead([lis], 0.1, ctx())
assert.equal(lis.mind, 'idle')
assert.equal(hear([lis, far], 3, 5, 10), 1)
assert.equal(lis.mind, 'hunt')

// a wall: they slide along it and never end inside
const wall = [{ minX: -5, maxX: 5, minZ: 4, maxZ: 5 }]
const behind = makeDead('walker', 0.5, 9, rnd)
for (let i = 0; i < 600; i++) { stepDead([behind], 0.05, ctx({ boxes: wall })); assert.ok(!(behind.x > -5 && behind.x < 5 && behind.z > 4 && behind.z < 5)) }
const p = { x: 0, z: 4.6 }; assert.ok(pushOut(p, 0.3, wall)); assert.equal(p.z, 5.3)

// swarm goal
const s = makeDead('walker', 30, 30, rnd); goTo(s, 0, 0)
for (let i = 0; i < 20; i++) stepDead([s], 0.1, ctx({ visible: false }))
assert.ok(Math.hypot(s.x, s.z) < Math.hypot(30, 30))

// shots: head, body, legs, the nearest of two, and misses
const a = makeDead('walker', 0, 10, rnd), b = makeDead('walker', 0, 15, rnd); a.scale = b.scale = 1
const ray = (y: number, dy = 0) => rayDead([b, a], { x: 0, y, z: 0 }, { x: 0, y: dy, z: 1 }, 50)
assert.equal(ray(1.65)!.part, 'head'); assert.equal(ray(1.65)!.d, a)
assert.equal(ray(1.1)!.part, 'body'); assert.equal(ray(0.4)!.part, 'limb')
assert.equal(ray(2.4), null)
assert.equal(rayDead([a], { x: 2, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }, 50), null)
assert.equal(rayDead([a], { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }, 5), null, 'out of range')
// melee: in front within reach, nearest first
const m1 = makeDead('walker', 0, 1.2, rnd), m2 = makeDead('walker', 0.3, 1.8, rnd), m3 = makeDead('walker', 0, -1.5, rnd)
assert.deepEqual(meleeDead([m3, m2, m1], 0, 0, 0, 1.8, 90, 2), [m1, m2])
// hurt, kill, sweep
assert.equal(hurtDead(a, 50), false); assert.equal(a.mind, 'hunt')
assert.equal(hurtDead(a, 999), true); assert.ok(!alive(a)); assert.equal(hurtDead(a, 5), false)
const list = [a, b]; a.near = true; stepDead(list, TOWN_DEAD.corpseSec + 0.1, ctx({ visible: false })); sweep(list)
assert.deepEqual(list, [b])

// clearing: a block's timer runs only while none of its dead are alive inside
const timers: Record<string, number> = {}
const g = makeDead('walker', 20, 5, rnd, 'grocer')
stepClear(timers, [g], 1, ['grocer'], rect); assert.equal(timers.grocer, 0)
hurtDead(g, 9999); stepClear(timers, [g], 1, ['grocer'], rect); stepClear(timers, [g], 1, ['grocer'], rect); assert.equal(timers.grocer, 2)
// walls stop shots: the ray ends at the wall, over a low crate it carries on
import { rayBoxes } from './deadsim.ts'
const box = [{ minX: -1, maxX: 1, minZ: 5, maxZ: 6, top: 3 }]
assert.equal(rayBoxes({ x: 0, y: 1.5, z: 0 }, { x: 0, y: 0, z: 1 }, box, 50), 5)
assert.equal(rayBoxes({ x: 0, y: 1.5, z: 0 }, { x: 0, y: 0, z: 1 }, [{ ...box[0], top: 0.8 }], 50), 50)
assert.equal(rayBoxes({ x: 3, y: 1.5, z: 0 }, { x: 0, y: 0, z: 1 }, box, 50), 50)
// Nightrunners: they see far in a cone (not behind), call the others within 30 m, keep out of light and flee it
const nr = makeDead('nightrunner', 0, -40, rnd); nr.heading = 0 // facing +z, you at the origin: 40 m ahead
const mate = makeDead('nightrunner', 20, -40, rnd), farMate = makeDead('nightrunner', 0, -90, rnd); mate.heading = Math.PI; farMate.heading = Math.PI
stepDead([nr, mate, farMate], 0.01, ctx({ night: true }))
assert.equal(nr.mind, 'hunt'); assert.equal(mate.mind, 'hunt'); assert.equal(farMate.mind, 'idle')
const blind = makeDead('nightrunner', 0, -40, rnd); blind.heading = Math.PI // facing away
stepDead([blind], 0.01, ctx({ night: true })); assert.equal(blind.mind, 'idle')
const lightRun = makeDead('nightrunner', 0, -20, rnd); lightRun.heading = 0
const litZone = (_x: number, z: number) => z > -10
for (let i = 0; i < 100; i++) stepDead([lightRun], 0.05, ctx({ night: true, lit: litZone }))
assert.ok(lightRun.z <= -10 + 1e-6, `it stopped at the light (${lightRun.z})`)
const caught = makeDead('nightrunner', 0, -5, rnd); caught.mind = 'hunt'; caught.aware = 5
stepDead([caught], 0.5, ctx({ night: true, lit: litZone }))
assert.ok(caught.flee > 0 && caught.z < -5, 'caught in the light it runs')
console.log('deadsim ok')
