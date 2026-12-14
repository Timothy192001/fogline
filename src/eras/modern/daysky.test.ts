import assert from 'node:assert/strict'
import { skyAt, sunAt, mixKey, DAY_KEYS, SKY_HOURS, type SkyKey } from './daysky.ts'

const night: SkyKey = { ...DAY_KEYS.dusk, horizon: [0.05, 0.05, 0.05], mid: [0.02, 0.02, 0.03], zenith: [0.01, 0.01, 0.01], sun: 2.9, hemi: 2, stars: 1, day: 0, fog: [0.02, 0.03, 0.03] }
const lum = (c: [number, number, number]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]

// deep night is exactly the tuned night look
for (const h of [0, 2, 23, 22]) assert.deepEqual(skyAt(h, night), mixKey(night, night, 0), `night at ${h}`)
// noon is the blue day
const noon = skyAt(12, night)
assert.equal(noon.day, 1)
assert.ok(noon.zenith[2] > noon.zenith[0] * 2, 'blue overhead')
assert.ok(lum(noon.horizon) > lum(night.horizon) * 8, 'much brighter than night')
// golden hour is warm, dusk darker, and it gets darker step by step into the night
const gold = skyAt(SKY_HOURS.golden, night)
assert.ok(gold.horizon[0] > gold.horizon[2] * 2, 'warm horizon')
let last = Infinity
for (let h = 17; h <= 21.6; h += 0.25) { const l = lum(skyAt(h, night).zenith); assert.ok(l <= last + 1e-9, `darkening at ${h}`); last = l }
// smooth: no jumps between neighbouring minutes, all day
for (let h = 0; h < 24; h += 1 / 60) {
  const a = skyAt(h, night), b = skyAt(h + 1 / 60, night)
  assert.ok(Math.abs(a.day - b.day) < 0.02 && Math.abs(lum(a.horizon) - lum(b.horizon)) < 0.03, `smooth at ${h.toFixed(2)}`)
}
// the sun: rises in the east, highest at midday in the south, sets in the west, under the horizon at night
assert.ok(Math.abs(sunAt(5.6).elevation) < 1e-9)
assert.ok(sunAt(13.25).elevation > 47 && Math.abs(sunAt(13.25).azimuth - 180) < 1)
assert.ok(sunAt(7).azimuth < 120 && sunAt(19.5).azimuth > 240)
assert.ok(sunAt(23).elevation < 0 && sunAt(3).elevation < 0)
console.log('daysky ok')

// Settings > Daylight: every hour shows as day
{
  const { dayLookHour: dl, SKY_HOURS: SH } = await import('./daysky.ts')
  for (let h = 0; h < 24; h += 0.25) { const v = dl(h); assert.ok(v >= SH.day && v <= SH.dayEnd, `hour ${h} -> ${v}`) }
  assert.ok(dl(12) < dl(20) && dl(23) < dl(3 + 24))
  console.log('daylight hours ok')
}
