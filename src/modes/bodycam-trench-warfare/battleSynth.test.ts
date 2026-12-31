// The code-made battlefield sounds and the chest mic's numbers: no Web Audio.
import assert from 'node:assert/strict'
import {
  boardStep, breathSound, bulletCrack, bulletWhizz, drip, drumfire, earthFall, flareShot, helmetRain, kit, micWind,
  mudStep, sandbagHit, seamless, shellBlast, shellWhistle, shout, splashStep, tinnitus,
} from './battleSynth.ts'
import { MIC, MIC_GROUPS, deafness, fieldReturns, micLevels, overloadCurve } from './micModel.ts'

const SR = 16000
const peak = (d: Float32Array) => d.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
const rms = (d: Float32Array, from = 0, to = d.length) => {
  let s = 0
  for (let i = from; i < to; i++) s += d[i] * d[i]
  return Math.sqrt(s / Math.max(1, to - from))
}

const sounds: [string, (seed: number) => Float32Array, number][] = [
  ['whistle', s => shellWhistle(SR, s, 1.9), 1.9],
  ['blast', s => shellBlast(SR, s), 4.6],
  ['earth', s => earthFall(SR, s), 2.4],
  ['drumfire', s => drumfire(SR, s, 4), 4],
  ['crack', s => bulletCrack(SR, s), 0.32],
  ['whizz', s => bulletWhizz(SR, s), 0.9],
  ['sandbag', s => sandbagHit(SR, s), 0.55],
  ['shout', s => shout(SR, s), 0.4],
  ['helmet', s => helmetRain(SR, s, 2), 2],
  ['drip', s => drip(SR, s), 0.16],
  ['mud', s => mudStep(SR, s), 0.62],
  ['splash', s => splashStep(SR, s), 0.5],
  ['board', s => boardStep(SR, s), 0.36],
  ['kit', s => kit(SR, s), 0.4],
  ['breath in', s => breathSound(SR, s, 'in', false), 1.35],
  ['gasp out', s => breathSound(SR, s, 'out', true), 0.7],
  ['mic wind', s => micWind(SR, s, 3), 3],
  ['ring', s => tinnitus(SR, s, 1), 1],
  ['flare', s => flareShot(SR, s), 2.2],
]
for (const [name, make, seconds] of sounds) {
  const a = make(3), b = make(3), c = make(4)
  assert.ok(a.length >= SR * seconds * 0.6, `${name} is too short`)
  assert.ok(a.every(Number.isFinite), `${name} has a bad sample`)
  const p = peak(a)
  assert.ok(p > 0.3 && p <= 1, `${name} peak ${p}`)
  assert.ok(Math.abs(a[a.length - 1]) < 0.02, `${name} ends on a step`)
  assert.deepEqual(a, b, `${name} is not repeatable`)
  assert.ok(a.length !== c.length || a.some((x, i) => x !== c[i]), `${name} variants are identical`)
}

// The whistle swells as it nears: loudest at the end.
{
  const w = shellWhistle(SR, 1, 2)
  assert.ok(rms(w, w.length - SR / 4) > 3 * rms(w, 0, SR / 4))
  // The blast's punch comes first; the roll and the falling earth after.
  const b = shellBlast(SR, 1)
  assert.ok(rms(b, 0, SR / 10) > 2 * rms(b, SR * 2, SR * 3))
  // The crack is sharp: most of its energy in the first 10 ms.
  const c = bulletCrack(SR * 2, 1)
  assert.ok(peak(c.subarray(0, SR / 50)) === peak(c))
  // A winded breath is shorter and the calm one softer at its start.
  assert.ok(breathSound(SR, 1, 'in', true).length < breathSound(SR, 1, 'in', false).length)
}

// Loops join without a click.
{
  const ramp = Float32Array.from({ length: 4000 }, (_, i) => Math.sin(i * 0.05) + i / 4000)
  const loop = seamless(ramp, 1000, 0.5)
  assert.equal(loop.length, 3500)
  assert.ok(Math.abs(loop[0] - ramp[3500]) < 0.05, 'the loop starts where it wraps from')
  for (const d of [helmetRain(SR, 2, 3), micWind(SR, 2, 3), drumfire(SR, 2, 3)]) {
    assert.ok(Math.abs(d[0] - d[d.length - 1]) < 0.25, 'loop seam')
  }
}

// ---------------------------------------------------------------- the mic

assert.ok(MIC.highpass < 200 && MIC.lowpass < 9000, 'a small, muffled capsule')
assert.ok(MIC.agc.release > MIC.agc.attack * 50, 'the gain clamps fast and lets go slowly')
assert.ok(MIC.deaf < MIC.lowpass)
assert.deepEqual([...MIC_GROUPS].sort(), ['ambience', 'effects', 'voice'])
{
  const curve = overloadCurve(1025)
  assert.equal(curve.length, 1025)
  assert.ok(Math.abs(curve[512]) < 1e-6, 'silence stays silent')
  for (let i = 1; i < curve.length; i++) assert.ok(curve[i] >= curve[i - 1], 'monotonic')
  assert.ok(Math.max(...curve.map(Math.abs)) <= 0.92 + 1e-6, 'never past the ceiling')
  // Quiet sounds pass nearly straight; loud ones squash.
  const at = (x: number) => curve[Math.round((x + 1) / 2 * 1024)]
  assert.ok(at(0.1) / 0.1 > 0.5 * at(1) / 1 * 1.5)
  assert.ok(Math.abs(Math.abs(at(-0.3)) - at(0.3)) > 1e-3, 'a little asymmetric')
}
assert.equal(deafness(0, 0, 2), MIC.lowpass)
assert.ok(Math.abs(deafness(1, 0, 2) - MIC.deaf) < 1)
assert.ok(deafness(1, 0.5, 2) < deafness(1, 3, 2), 'hearing comes back')
assert.ok(deafness(1, 10, 2) > MIC.lowpass * 0.95)
const levels = micLevels({ masterVolume: 0.5, musicVolume: 1, sfxVolume: 0.8, ambienceVolume: 0.4, voiceVolume: 1 })
assert.ok(Math.abs(levels.effects - 0.4) < 1e-9 && Math.abs(levels.ambience - 0.2) < 1e-9)
for (const r of fieldReturns()) assert.ok(r.time > 0 && r.time < 1 && r.gain < 0.5)

console.log('bodycam trench warfare sound tests passed')
