import assert from 'node:assert/strict'
import { CAMPAIGN } from './campaign.ts'
import { NIGHT, WEATHER, WEATHERS, rollWeather, phaseAt, lookAt, mixLook, STAND_DUSK, STAND_DAWN, STAND_NIGHT } from './night.ts'

const T = CAMPAIGN.nightSec
// phases in order: dusk, night, small hours, dawn
{
  assert.equal(phaseAt(0), 'dusk')
  assert.equal(phaseAt(T * (NIGHT.phases.night + 0.01)), 'night')
  assert.equal(phaseAt(T * (NIGHT.phases.smallHours + 0.01)), 'smallHours')
  assert.equal(phaseAt(T - 1), 'dawn')
}
// weather: the first night is clear; odds hold over many rolls; every kind can come
{
  assert.equal(rollWeather(0.99, 1), 'clear')
  const n: Record<string, number> = {}
  let total = 0
  for (const w of WEATHERS) total += WEATHER[w].odds
  for (let i = 0; i < 10000; i++) { const w = rollWeather(i / 10000); n[w] = (n[w] ?? 0) + 1 }
  for (const w of WEATHERS) assert.ok(Math.abs(n[w] / 10000 - WEATHER[w].odds / total) < 0.01, w)
  assert.ok(WEATHER.fog.sight < 1 && WEATHER.rain.steps < 1 && WEATHER.storm.lightning)
}
// the look: dusk at the start, dawn at the end, the night in the middle, and no jumps anywhere
{
  assert.equal(mixLook(STAND_DUSK, STAND_DAWN, 0).fogColor, STAND_DUSK.fogColor)
  assert.equal(mixLook(STAND_DUSK, STAND_DAWN, 1).fogColor, STAND_DAWN.fogColor)
  assert.equal(lookAt(0).fogColor, STAND_DUSK.fogColor)
  assert.equal(lookAt(T).fogColor, STAND_DAWN.fogColor)
  assert.ok(Math.abs(lookAt(T * 0.4).hemiIntensity - STAND_NIGHT.hemiIntensity) < 1e-6)
  assert.ok(lookAt(T * 0.8).hemiIntensity < STAND_NIGHT.hemiIntensity) // the small hours are darker
  const ch = (h: number) => [(h >> 16) & 255, (h >> 8) & 255, h & 255]
  let prev = lookAt(0)
  for (let t = 1; t <= T; t += 1) {
    const l = lookAt(t)
    assert.ok(Math.abs(l.hemiIntensity - prev.hemiIntensity) < 0.05, `hemi jump at ${t}`)
    assert.ok(Math.abs(l.sunIntensity - prev.sunIntensity) < 0.05, `sun jump at ${t}`)
    const a = ch(l.fogColor), b = ch(prev.fogColor)
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(a[i] - b[i]) <= 3, `fog jump at ${t}`)
    prev = l
  }
}
console.log('night tests passed')
