import assert from 'node:assert/strict'
import { CLOCK, hourOf, isNight, dayOf, lightLevel, skipToDawn, clockText, timeAt, hoursUntil } from './clock.ts'

const at = (h: number, m = 0, day = 1) => timeAt(day, h + m / 60)
assert.equal(24 * CLOCK.realSecPerGameHour, 1440, 'a game day is 24 real minutes')
assert.equal((CLOCK.nightStart - CLOCK.dayStart) * CLOCK.realSecPerGameHour, 900, '15 minutes of day')
// 05:59
assert.equal(clockText(at(5, 59)), '05:59'); assert.ok(isNight(at(5, 59))); assert.equal(lightLevel(at(5, 59)), 0)
// 06:00
assert.equal(clockText(at(6)), '06:00'); assert.ok(!isNight(at(6))); assert.equal(lightLevel(at(6)), 0, 'dawn starts dark')
assert.ok(Math.abs(lightLevel(at(6) + 22.5) - 0.5) < 1e-9, 'half way through the 45 s dawn'); assert.equal(lightLevel(at(6) + 45), 1)
assert.equal(lightLevel(at(12)), 1)
// 20:59
assert.ok(!isNight(at(20, 59))); assert.ok(Math.abs(lightLevel(at(20, 59)) - 1 / 45) < 1e-9, '1 real s before night: nearly dark')
assert.equal(lightLevel(at(21) - 45), 1, 'dusk starts 45 s before 21:00')
// 21:00
assert.ok(isNight(at(21))); assert.equal(lightLevel(at(21)), 0); assert.equal(clockText(at(21)), '21:00')
// day roll-over at midnight
assert.equal(dayOf(at(23, 59)), 1); assert.equal(dayOf(at(0, 0, 2)), 2); assert.equal(dayOf(0), 1)
assert.ok(isNight(at(0, 0, 2))); assert.equal(hourOf(at(0, 30, 2)), 0.5)
// sleep skip
assert.equal(skipToDawn(at(22)), at(6, 0, 2), 'sleep at 22:00 wakes next morning')
assert.equal(skipToDawn(at(3, 0, 2)), at(6, 0, 2), 'sleep at 03:00 wakes the same morning')
assert.equal(skipToDawn(at(6)), at(6, 0, 2), 'at exactly 06:00: the next dawn')
assert.equal(dayOf(skipToDawn(at(22, 0, 7))), 8)
assert.equal(hoursUntil(at(20), 22), 2); assert.equal(hoursUntil(at(23), 4), 5)
console.log('genre clock tests passed')
