import assert from 'node:assert/strict'
import { newColony, dayTick, daysLeft, JOBS, UPKEEP, SUPPLIES } from './colony.ts'
import { rollSurvivor, type Survivor } from './people.ts'
import { seeded } from '../../director/director.ts'

// 30 simulated days, 6 people, one farm, over many seeds: stock never negative, deaths only from named rolls
const named = new Set(['lost scavenging', 'turned', 'starved', 'died of wounds'])
let totalDead = 0
for (let seed = 1; seed <= 200; seed++) {
  const r = seeded(seed)
  const people: Survivor[] = []
  for (let i = 0; i < 6; i++) people.push(rollSurvivor(r, people.map((p) => p.name)))
  const jobs = ['scavenger', 'scavenger', 'scavenger', 'farmer', 'farmer', 'medic'] as const
  people.forEach((p, i) => { p.job = jobs[i]; p.modern = [] })
  const c = newColony(people)
  c.farms = 1
  for (let d = 0; d < 30; d++) {
    const rep = dayTick(c, r)
    assert.ok(Array.isArray(rep))
    for (const k of SUPPLIES) assert.ok(c.stock[k] >= 0, `${k} negative on day ${c.day}`)
    assert.ok(c.morale >= -100 && c.morale <= 100)
  }
  assert.equal(c.day, 31)
  for (const d of c.dead) assert.ok(named.has(d.cause), d.cause)
  totalDead += c.dead.length
}
console.log(`  30 days, 6 people (3 scavengers, 2 farmers on 1 farm, a medic): ${(totalDead / 200).toFixed(2)} deaths a colony on average`)
assert.ok(totalDead / 200 < 3, `deaths a colony in 30 days: ${totalDead / 200}`)

// upkeep and shortages
const r = seeded(77)
const a = rollSurvivor(r), b = rollSurvivor(r, [a.name])
a.modern = []; b.modern = []
const c = newColony([a, b], { food: 1, medicine: 0, fuel: 0 })
c.generators = 1
b.injured = 30
const rep = dayTick(c, seeded(5))
assert.equal(c.stock.food, 0); assert.ok(rep.includes('There was not enough food'))
assert.equal(a.health, 90); assert.equal(a.morale, -10)
assert.equal(b.injured, 40, 'no medicine: worse')
assert.equal(c.power, false); assert.ok(rep.some((l) => /power is off/.test(l)))
// jobs: farmer needs a farm; builder and researcher points
const f = rollSurvivor(seeded(3)); f.job = 'farmer'; f.modern = []
const cf = newColony([f], { food: 5 }); dayTick(cf, seeded(1)); assert.equal(cf.stock.food, 4, 'no farm: the farmer grows nothing')
cf.farms = 1; dayTick(cf, seeded(1)); assert.equal(cf.stock.food, 4.5)
const bu = rollSurvivor(seeded(4)); bu.job = 'builder'; bu.modern = ['mechanic']
const cb = newColony([bu]); dayTick(cb, seeded(1)); assert.equal(cb.buildPts, 12.5)
// infection turns in ~3 days, a medic slows it
const inf = rollSurvivor(seeded(6)); inf.infected = 0.01
const ci = newColony([inf], { food: 50 }); for (let d = 0; d < 3; d++) dayTick(ci, seeded(d)); assert.equal(ci.dead[0]?.cause, 'turned')
const inf2 = rollSurvivor(seeded(6)); inf2.infected = 0.01; const med = rollSurvivor(seeded(8), [inf2.name]); med.job = 'medic'
const cm = newColony([inf2, med], { food: 50 }); for (let d = 0; d < 3; d++) dayTick(cm, seeded(d)); assert.equal(cm.dead.length, 0, 'a medic buys time')
// scavenger risk rolls: injured 70 / bitten 20 / lost 10 over many days
let inj = 0, bit = 0, lost = 0
for (let s = 0; s < 4000; s++) {
  const p = rollSurvivor(seeded(s)); p.job = 'scavenger'; p.modern = []
  const cc = newColony([p], { food: 99, medicine: 99 }); dayTick(cc, seeded(s * 31 + 1))
  if (cc.dead.length) lost++; else if (p.infected > 0) bit++; else if (p.injured > 0) inj++
}
const fails = inj + bit + lost
assert.ok(Math.abs(fails / 4000 - JOBS.scavenger.riskPerDay!) < 0.015, `risk ${fails / 4000}`)
assert.ok(Math.abs(inj / fails - UPKEEP.risk.injured) < 0.1 && Math.abs(lost / fails - UPKEEP.risk.lost) < 0.06)
assert.equal(Math.round(daysLeft(newColony([a, b], { food: 6 })).food), 3)
console.log('holdfast colony tests passed')
