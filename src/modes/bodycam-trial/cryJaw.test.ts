import assert from 'node:assert/strict'
import { CRY, cryGape, loudness, type Recording } from './cryJaw.ts'
import { advanceGape, makeGape } from './deadSkin.ts'

const near = (a: number, b: number, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`)

/** A tone whose loudness follows `shape`, as a decoded recording. */
function recording(seconds: number, shape: (t: number) => number, sampleRate = 48000): Recording {
  const data = Float32Array.from({ length: Math.round(seconds * sampleRate) },
    (_, i) => shape(i / sampleRate) * Math.sin(2 * Math.PI * 300 * i / sampleRate))
  return { sampleRate, getChannelData: () => data }
}

// Two bursts with a gap: loud from 0.2 to 0.5 s, half as loud from 0.8 to 1.
const bursts = (t: number) => (t >= 0.2 && t < 0.5 ? 0.3 : t >= 0.8 && t < 1 ? 0.15 : 0)

for (const rate of [22050, 44100, 48000]) { // any decoder's rate reads the same
  const levels = loudness(recording(1.2, bursts, rate))
  const at = (t: number) => levels[Math.floor(t / CRY.step)]
  assert.equal(levels.length, 60)
  near(at(0.35), 1, 0.02)
  near(at(0.9), 0.5, 0.02)
  near(at(0.65), 0)
}

{ // silence, an empty file and a last short window are all finite
  assert.ok(loudness(recording(0.1, () => 0)).every(v => v === 0))
  assert.equal(loudness(recording(0, () => 1)).length, 0)
  assert.ok(loudness(recording(0.031, () => 1)).every(Number.isFinite))
  assert.equal(cryGape('screech', recording(0, () => 1), 0), undefined)
}

{ // open on the burst, nearly shut in the gap, and less for the quieter one
  const cry = recording(1.2, bursts)
  const gape = (t: number, name = 'screech') => cryGape(name, cry, t)!
  near(gape(0.35), 1, 0.02)
  near(gape(0.65), CRY.rest)
  assert.ok(gape(0.9) > 0.6 && gape(0.9) < 0.75)
  // the mouth is already open when the sound arrives
  assert.ok(gape(0.2) > 0.9)
  assert.ok(gape(0.2 - 2 * CRY.lead) < 0.2)
  // a gurgle never throws the jaw as a scream does
  assert.ok(gape(0.35, 'gurgle') < gape(0.35, 'groan') && gape(0.35, 'groan') < gape(0.35))
  // queued but not started, and over
  near(cryGape('screech', cry, -0.4)!, gape(0))
  assert.equal(cryGape('screech', cry, 1.2), undefined)
  // boots and the body landing have no mouth
  assert.equal(cryGape('boot', cry, 0.35), undefined)
  for (let t = -0.1; t < 1.3; t += 0.007) {
    const open = cryGape('zattack', cry, t)
    assert.ok(open === undefined || (open >= CRY.rest && open <= 1))
  }
}

for (const fps of [20, 30, 60, 144]) { // the drawn jaw keeps up with the voice
  const cry = recording(1.2, bursts), gape = makeGape(), dt = 1 / fps
  let loud = 1, quiet = 0
  for (let t = 0; t < 1.2; t += dt) {
    advanceGape(gape, { alive: true, speed: 3.5, distance: 0.9, cry: cryGape('screech', cry, t) }, dt)
    if (t > 0.32 && t < 0.42) loud = Math.min(loud, gape.open)
    if (t > 0.62 && t < 0.72) quiet = Math.max(quiet, gape.open)
  }
  assert.ok(loud > 0.9, `${fps} fps: ${loud}`)
  assert.ok(quiet < 0.25, `${fps} fps: ${quiet}`)
}

{ // out of breath mid-charge it pants, unless there is no sound to follow
  const run = { alive: true, speed: 3.5, distance: 4 }
  const pant = makeGape(), scream = makeGape()
  for (let i = 0; i < 240; i++) {
    advanceGape(pant, { ...run, cry: null }, 1 / 60)
    advanceGape(scream, run, 1 / 60)
    if (i > 60) assert.ok(pant.open > 0.38 && pant.open < 0.62, `${pant.open}`)
  }
  near(scream.open, 0.95, 0.01)
}

{ // a dying breath still works the mouth, then it falls slack
  const gape = makeGape(), dead = { alive: false, speed: 0, distance: 2 }
  for (let i = 0; i < 30; i++) advanceGape(gape, { ...dead, cry: 0.95 }, 1 / 60)
  assert.ok(gape.open > 0.9)
  for (let i = 0; i < 120; i++) advanceGape(gape, dead, 1 / 60)
  near(gape.open, 0.62, 0.01)
}

console.log('cryJaw ok')
