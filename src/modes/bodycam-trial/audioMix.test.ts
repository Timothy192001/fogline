import assert from 'node:assert/strict'
import { dbToGain } from '../../engine/mix.ts'
import { farWingFocus, findFoleyBuses, foleyLevels, masterGate, outputCurve, peakBudget } from './audioMix.ts'
import { mixLevels } from './audioSynth.ts'

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} vs ${b}`)

// The contexts can run at different sample rates. Their peaks needn't
// line up with either a frame boundary or the other graph's envelope.
for (const layered of [false, true]) {
  let maximum = 0
  for (const stem of ['audio', 'foley'] as const) {
    const curve = outputCurve(stem, layered)
    const middle = (curve.length - 1) / 2
    assert.equal(curve[middle], 0)
    const quietGain = layered && stem === 'audio' ? dbToGain(-3) : 1
    for (let i = 0; i < curve.length; i++) {
      const input = i / middle - 1
      assert.ok(Number.isFinite(curve[i]))
      assert.ok(Math.abs(curve[i]) <= peakBudget(stem, layered))
      if (i) assert.ok(curve[i] >= curve[i - 1])
      near(curve[i], -curve[curve.length - i - 1])
      if (Math.abs(input) < 0.2) near(curve[i], input * quietGain)
    }
    const peak = curve[curve.length - 1]
    assert.ok(peak > peakBudget(stem, layered) * 0.9)
    maximum += peak
  }
  if (layered) assert.ok(maximum < 0.92)
}

for (const silent of [0, -1, NaN, Infinity]) assert.equal(masterGate(silent), 0)
for (const audible of [0.01, 0.5, 1, 3]) assert.equal(masterGate(audible), 1)

// A live change from silent to audible must work even when the initial
// dry, send and pistol gains were all zero. No division by initial levels.
const sliders = { masterVolume: 0.8, sfxVolume: 0.6, ambienceVolume: 0.4, voiceVolume: 1, musicVolume: 0 }
for (const patch of [{}, { masterVolume: 0 }, { sfxVolume: 0 }, { ambienceVolume: 0 },
  { masterVolume: 5, sfxVolume: NaN, ambienceVolume: -1 }, { voiceVolume: 0 }]) {
  const settings = Object.freeze({ ...sliders, ...patch })
  const layer = mixLevels(settings), foley = foleyLevels(settings)
  near(foley.effects, layer.effects)
  near(foley.ambience, layer.ambience)
  near(foley.bypass, layer.effects * 0.35)
  assert.ok(foley.report > 0 && foley.report < 1)
  // Both paths out of the report split must respect SFX mute.
  if (!layer.effects) assert.equal(foley.report * (foley.bypass + foley.effects), 0)
}

// Connection roles, independent of the sliders and number of early taps.
const routes: Record<string, string[]> = {
  trim: ['mic'], back: ['filter'], dry: ['filter'], wet: ['echo'],
  blast: ['clip', 'dry'], clip: ['mic'], tap: ['pan'], wind: ['filter'], send: ['echo'],
}
const identify = (graph: typeof routes) => findFoleyBuses(Object.keys(graph), key => graph[key],
  n => n === 'filter', n => n === 'echo', 'mic')
const buses = { effects: ['dry', 'wet'], ambience: ['wind', 'send'], report: ['blast'], bypass: ['clip'] }
assert.deepEqual(identify(routes), buses)
assert.deepEqual(identify({ wind: ['filter'], send: ['echo'], ...routes, tap2: ['pan2'] }), buses)
assert.equal(identify({}), undefined)
assert.equal(identify({ ...routes, blast: ['dry'] }), undefined)
assert.equal(identify({ ...routes, clip: ['filter'] }), undefined)
assert.equal(identify({ ...routes, send: ['unrelated'] }), undefined)
assert.equal(identify({ ...routes, extra: ['filter'], another: ['echo'] }), undefined)

// A call can outlast a whole burst. A shorter line and a simultaneous
// reload must neither truncate it nor stack attenuation per shot.
const wing = farWingFocus()
near(wing.gain(0), 1)
wing.hold('impact', 0, 0.16)
near(wing.gain(0.1), dbToGain(-5))
wing.hold('impact', 0.15, 0.16)
near(wing.gain(0.3), dbToGain(-5))
near(wing.gain(0.32), 1)
wing.hold('radio', 1, 2)
wing.hold('radio', 1.1, 1)
wing.hold('impact', 1.2, 0.16)
wing.hold('reload', 2, 1.25)
near(wing.gain(2.9), dbToGain(-6))
near(wing.gain(3), dbToGain(-4))
wing.hold('radio', 3.25, Infinity)
near(wing.gain(3.25), 1)
console.log('bodycam audio mix tests passed')
