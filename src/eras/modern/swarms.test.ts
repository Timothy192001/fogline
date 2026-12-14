import assert from 'node:assert/strict'
import { seeded } from '../../director/director.ts'
import { guardKills, GUARDS, SWARMS, swarmCalendar, nextSwarm, swarmWarning, prowlersTonight, newPile, stepPile, pileKill, PILE, sleepersTurned, holdfastFallen } from './swarms.ts'

// schedule and size
const cal = swarmCalendar(seeded(4))
assert.equal(cal.length, SWARMS.schedule.length + 1)
assert.deepEqual(cal.map((s) => s.day), [...SWARMS.schedule, SWARMS.finalDay])
assert.equal(cal[0].size, SWARMS.size.base)
assert.equal(cal[1].size, SWARMS.size.base + SWARMS.size.perSwarm)
const fin = cal[cal.length - 1]
assert.ok(fin.final)
assert.equal(fin.size, Math.round((SWARMS.size.base + SWARMS.size.perSwarm * SWARMS.schedule.length) * SWARMS.finalMul))
assert.equal(fin.sides.length, 4)
for (const s of cal) {
  if (!s.final) { assert.equal(s.sides.length, 1); assert.ok(Math.abs(s.at - ((s.day - 1) * 24 + SWARMS.arriveHour)) <= SWARMS.jitterGameHours + 1e-9) }
  assert.equal(s.at - s.warnAt, s.final ? SWARMS.finalWarnGameHours : SWARMS.warnGameHours)
}
// seeded: same seed same calendar
assert.deepEqual(swarmCalendar(seeded(4)), cal)
// difficulty and nests scale size
assert.equal(swarmCalendar(seeded(4), { difficulty: 'quiet' })[0].size, Math.round(SWARMS.size.base * 0.6))
assert.equal(swarmCalendar(seeded(4), { nestsDestroyed: 1 })[0].size, Math.round(SWARMS.size.base * 0.9))
// radio mast warns earlier
assert.equal(swarmCalendar(seeded(4), { hoursEarlier: 4 })[0].warnAt, cal[0].warnAt - 4)

// warnings
assert.equal(swarmWarning(cal, cal[0].warnAt - 1), null)
const w = swarmWarning(cal, cal[0].warnAt + 1)!
assert.equal(w.swarm.index, 0)
assert.ok(Math.abs(w.hoursLeft - (SWARMS.warnGameHours - 1)) < 1e-9)
assert.match(w.text, new RegExp(`swarm of about ${SWARMS.size.base}`))
assert.match(swarmWarning(cal, fin.warnAt + 0.5)!.text, /last swarm.*every side/)
assert.equal(nextSwarm(cal, fin.at + 1), null)

// prowlers
assert.equal(prowlersTonight(7, () => 0), 0)
assert.ok(prowlersTonight(8, () => 0) >= 3)
assert.equal(prowlersTonight(8, () => 0.99), 0)
assert.ok(prowlersTonight(5, () => 0, 'dire') > 0)
let n = 0
const r = seeded(9)
for (let i = 0; i < 2000; i++) if (prowlersTonight(10, r) > 0) n++
assert.ok(Math.abs(n / 2000 - SWARMS.prowlerChancePerNight) < 0.04)
for (let i = 0; i < 200; i++) { const k = prowlersTonight(10, () => Math.random() * 0.34); assert.ok(k >= 3 && k <= 5) }

// climbers' pile
const p = newPile()
assert.equal(stepPile(p, 11, 10), false)
for (let t = 0; t < PILE.pressSec - 0.5; t += 0.5) assert.equal(stepPile(p, 12, 0.5), false)
assert.equal(stepPile(p, 12, 0.5), true)
for (let i = 0; i < PILE.killsToCollapse - 1; i++) pileKill(p)
assert.equal(stepPile(p, 12, 0.1), true)
pileKill(p)
assert.equal(p.openT, 0)
const q = newPile(); q.openT = 1
assert.equal(stepPile(q, 0, 2), false)

// bunkhouse infection
assert.equal(sleepersTurned(4.9, 4), 0)
assert.equal(sleepersTurned(5, 4), 1)
assert.equal(sleepersTurned(25, 4), 3)
assert.equal(sleepersTurned(500, 4), 4)
assert.equal(holdfastFallen({ deskHp: 0, alive: 3 }), true)
assert.equal(holdfastFallen({ deskHp: 10, alive: 0 }), true)
assert.equal(holdfastFallen({ deskHp: 10, alive: 1 }), false)
// G4: guards on the walls kill at a steady rate, keeping the fraction between steps
{ let carry = 0, k = 0; for (let i = 0; i < 100; i++) { const g = guardKills(2, 0.1, carry); carry = g.carry; k += g.kills } assert.equal(k, Math.floor(2 * GUARDS.killsPerSec * 10 + 1e-9)) }
assert.deepEqual(guardKills(0, 1, 0), { kills: 0, carry: 0 })
console.log('swarms ok')

// the Horde: a swarm every night, from every side after the first nights, into the thousands
{
  const { HORDE, hordeSize } = await import('./swarms.ts')
  const h = swarmCalendar(seeded(4), { difficulty: 'horde' })
  assert.equal(h.length, SWARMS.finalDay)
  assert.equal(h[0].size, hordeSize(1))
  assert.ok(h[19].size > 2000, 'thousands by day 20')
  assert.ok(h[h.length - 1].final && h[h.length - 1].size > 9000)
  assert.ok(h.every((s, i) => i === 0 || s.size > h[i - 1].size), 'bigger every night')
  assert.deepEqual(h[HORDE.allSidesFrom - 1].sides, ['N', 'E', 'S', 'W'])
}
console.log('horde ok')
