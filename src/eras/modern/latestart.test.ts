import assert from 'node:assert/strict'
import { newCampaign, calendarOf, readSave, dawn, armsDrop, lateWallTier, ARMS_BY_DAY, LATE_START } from './campaign.ts'
import { swarmCalendar, onslaughtSize, ONSLAUGHT, SWARMS } from './swarms.ts'
import { seeded } from '../../director/director.ts'
import { modernGun, MODERN_GUNS } from './arms.ts'

// a day-1 campaign is unchanged: no start day, the usual calendar
const one = newCampaign(5, 'hard')
assert.equal(one.startDay, undefined)
assert.equal(one.colony.day, 1)
assert.deepEqual(one.kit.guns, ['pistol'])
assert.deepEqual(calendarOf(one).map((s) => s.day), [...SWARMS.schedule, SWARMS.finalDay])

// starting on day 14: a seasoned colony, every heavy gun, a swarm every night from day 14 to 30
const s = newCampaign(5, 'hard', 14)
assert.equal(s.startDay, 14)
assert.equal(s.colony.day, 14)
assert.ok(s.colony.people.length > 2 && s.colony.people.length <= LATE_START.maxPeople)
assert.ok(s.colony.people.some((p) => p.name === 'You'))
for (const a of ARMS_BY_DAY) assert.ok(s.kit.guns.includes(a.gun), `has the ${a.gun}`)
assert.equal(s.kit.guns[0], 'lmg', 'the heaviest gun to hand first')
assert.ok(s.kit.guns.includes('pistol'))
assert.ok(s.colony.stock.ammo >= 60 + 20 * 14 - 1)
assert.ok(s.research.done.includes('firearms') && s.research.done.includes('fortification') && !s.research.done.includes('turrets'))
const cal = calendarOf(s)
assert.deepEqual(cal.map((x) => x.day), Array.from({ length: 17 }, (_, i) => 14 + i))
assert.ok(cal[0].size >= 200, `day 14 is a horde of hundreds (${cal[0].size})`)
assert.ok(cal[0].at > (14 - 1) * 24 + ONSLAUGHT.startHour, 'the first swarm comes after you arrive')
assert.ok(cal.every((x, i) => i === 0 || x.size >= cal[i - 1].size), 'each night bigger')
assert.ok(cal[cal.length - 1].final && cal[cal.length - 1].sides.length === 4)
// difficulties still scale it
assert.ok(calendarOf(newCampaign(5, 'quiet', 14))[0].size < cal[0].size)
assert.ok(calendarOf(newCampaign(5, 'dire', 14))[0].size > cal[0].size)
// the same seed gives the same calendar (the save recomputes it at dawn)
assert.deepEqual(swarmCalendar(seeded(9), { startDay: 20 }), swarmCalendar(seeded(9), { startDay: 20 }))
assert.equal(onslaughtSize(14), Math.round(ONSLAUGHT.size.base + ONSLAUGHT.size.perDaySq * 196))

// earlier and later starts
const d6 = newCampaign(7, 'hard', 6)
assert.ok(!d6.kit.guns.includes('battle') && d6.kit.guns.includes('carbine'))
assert.equal(lateWallTier(1), null)
assert.equal(lateWallTier(6), 'sandbag')
assert.equal(lateWallTier(14), 'barrier')
assert.equal(lateWallTier(25), 'concrete')
assert.equal(newCampaign(7, 'hard', 99).colony.day, ONSLAUGHT.maxStartDay, 'clamped')

// saved and loaded: the start day survives (so the calendar does too)
const back = readSave(JSON.parse(JSON.stringify(s)))!
assert.equal(back.startDay, 14)
assert.deepEqual(calendarOf(back), cal)
assert.equal(readSave(JSON.parse(JSON.stringify(one)))!.startDay, undefined)

// the military drops: in any campaign the heavy guns arrive at dawn on their day
const c = newCampaign(3, 'hard')
c.colony.day = 9
const lines = dawn(c)
assert.equal(c.colony.day, 10)
assert.ok(c.kit.guns.includes('battle'))
assert.ok(lines.some((l) => /supply drop/.test(l)))
assert.deepEqual(armsDrop(c, 10), [], 'only once')
assert.ok(armsDrop(c, 14)[0].includes('flamethrower'))

// the new guns: high calibre goes through bodies, the flamethrower burns on fuel
assert.equal(modernGun('battle').auto, true)
assert.ok((MODERN_GUNS.battle.over.pen ?? 1) > 1 && (MODERN_GUNS.lmg.over.pen ?? 1) > 1)
assert.equal(modernGun('flamer').feed, 'fuel')
assert.equal(modernGun('lmg').mag, 150)
console.log('holdfast late start ok')
