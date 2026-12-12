import assert from 'node:assert/strict'
import { dealOmens, omenEffect, HOLDFAST_OMEN_IDS, newCampaign, dawn, swarmOver, calendarOf, readSave, HOLDFAST_SLOT, setLeader, epitaph, skipDay, type HoldfastSave } from './campaign.ts'
import { migrate } from '../../genre/save.ts'
import { OMEN_CARDS } from '../../director/omens.ts'
import { STANDING } from './people.ts'
import { rollSurvivor } from './people.ts'
import { seeded } from '../../director/director.ts'

/** A playable test colony: you plus a balanced crew (scavengers, farmers, a medic) and gardens built. */
function crew(seed: number): HoldfastSave {
  const s = newCampaign(seed, 'quiet')
  const r = seeded(seed + 100)
  while (s.colony.people.length < 7) s.colony.people.push(rollSurvivor(r, s.colony.people.map((p) => p.name)))
  const jobs = ['builder', 'scavenger', 'scavenger', 'scavenger', 'farmer', 'farmer', 'medic'] as const // you build; the crew goes out
  s.colony.people.forEach((p, i) => { p.job = jobs[i] })
  s.placed.push({ id: 'garden', x: 0, z: 0, rot: 0, bpDone: 30, done: true }, { id: 'raintanks', x: 8, z: 0, rot: 0, bpDone: 20, done: true }, { id: 'bunkhouse', x: 0, z: 8, rot: 0, bpDone: 0, done: false })
  s.colony.stock.food = 20; s.colony.stock.medicine = 8
  return s
}

/** Run a campaign to its end: each dawn, and each swarm held (or not). */
function play(s: HoldfastSave, holdEvery = true): void {
  const cal = calendarOf(s)
  for (let guard = 0; guard < 60 && !s.over; guard++) {
    const day = s.colony.day
    dawn(s)
    if (s.over) break
    const sw = cal.find((w) => w.day === day)
    if (sw) swarmOver(s, sw, holdEvery, ['You'])
  }
}

// a win: the final swarm on day 30 is held
let won = 0
for (let seed = 1; seed <= 10; seed++) { const s = crew(seed); play(s); if (s.over === 'won') won++ }
assert.ok(won >= 7, `won ${won}/10`)
const w = crew(1); play(w)
if (w.over === 'won') { const e = epitaph(w); assert.ok(e.daysHeld >= 29); assert.equal(e.swarms, 10); assert.match(e.line, /thirty days/) }

// a loss: the first swarm breaks through
const l = crew(2); play(l, false)
assert.equal(l.over, 'lost')
assert.ok(l.colony.day <= 6)
assert.deepEqual(dawn(l), []) // over: nothing more happens
// a loss: everyone dead
const e = newCampaign(3); e.colony.people = []
dawn(e); assert.equal(e.over, 'lost')

// building gets done by builders
const b = crew(4)
for (let i = 0; i < 6; i++) dawn(b)
assert.ok(b.placed[2].done)

// save / reload mid-campaign restores everything, and the future is the same
const a = crew(5)
for (let i = 0; i < 8; i++) dawn(a)
const stored = JSON.stringify({ version: 1, data: a })
const back = migrate(HOLDFAST_SLOT, stored)!
assert.deepEqual(back, JSON.parse(JSON.stringify(a)))
const ra: string[] = [], rb: string[] = []
for (let i = 0; i < 8; i++) { ra.push(...dawn(a)); rb.push(...dawn(back)) }
assert.deepEqual(rb, ra)
assert.deepEqual(back.colony.stock, a.colony.stock)
// junk
assert.equal(readSave({}), null)
assert.equal(migrate(HOLDFAST_SLOT, '{"version":1,"data":{"seed":1,"colony":{"people":"x"}}}'), null)
assert.equal(migrate(HOLDFAST_SLOT, 'not json'), null)

// leaders: only a Pillar
const ld = crew(6)
const p = ld.colony.people[1]
assert.equal(setLeader(ld, p.name, 'broker'), false)
p.standingXp = STANDING.pillar
assert.ok(setLeader(ld, p.name, 'broker'))
assert.equal(ld.leader?.role, 'broker')
const q = ld.colony.people[2]; q.standingXp = STANDING.pillar
const before = p.morale
setLeader(ld, q.name, 'warden')
assert.equal(p.morale, before - 10)
assert.deepEqual(ld.sulks, [{ name: p.name, daysLeft: 2 }])
dawn(ld); assert.equal(ld.sulks.length, 1)
const pm = ld.colony.people.find((x) => x.name === p.name)
const m1 = pm ? pm.morale : 0
dawn(ld)
if (pm && ld.colony.people.includes(pm)) assert.ok(pm.morale >= m1 + 10 - 1e-9 || pm.morale === 100, 'the sulk ends after 2 days')
assert.equal(ld.sulks.length, 0)
// debug skip
const sk = crew(7); skipDay(sk); assert.equal(sk.colony.day, 2)
// C17: omens for the night ahead, dealt at dawn the same way after a reload; only cards Holdfast honours
for (const id of HOLDFAST_OMEN_IDS) assert.ok(OMEN_CARDS.some((c) => c.id === id), id)
assert.deepEqual(dealOmens(9, 7), dealOmens(9, 7))
const om = crew(8)
for (let i = 0; i < 10; i++) { dawn(om); assert.deepEqual(om.omens, dealOmens(om.seed, om.colony.day)); for (const id of om.omens) assert.ok(HOLDFAST_OMEN_IDS.includes(id)) }
let swell = false
for (let d = 1; d <= 30; d++) { const s = { ...om, omens: dealOmens(3, d) }; if (omenEffect(s).swarmMul > 1) swell = true }
assert.ok(swell, 'a Blood Moon turns up in 30 nights')
assert.equal(omenEffect({ ...om, omens: [] }).swarmMul, 1)
// C17: the walls are saved (tier, hp, floodlight) and junk is dropped
const wsave = crew(9)
wsave.walls = [{ id: 3, tier: 'sandbag', hp: 120, max: 400, light: true }, { id: 4, tier: 'gate', hp: 999, max: 600, light: false }]
const wback = readSave(JSON.parse(JSON.stringify({ ...wsave, walls: [...wsave.walls, { id: 'x' }] })))!
assert.deepEqual(wback.walls, [{ id: 3, tier: 'sandbag', hp: 120, max: 400, light: true }, { id: 4, tier: 'gate', hp: 600, max: 600, light: false }])
// C17: difficulties change the calendar and upkeep
const quiet = calendarOf(newCampaign(11, 'quiet')), dire = calendarOf(newCampaign(11, 'dire'))
assert.ok(dire[0].size > quiet[0].size)
console.log('campaign ok')
