import assert from 'node:assert/strict'
import { BLOCK, RECORDING, cosines, encoderLoad, hold, quantise, steps, videoSize, wholeDue } from './recording.ts'

const N = BLOCK, table = cosines()
const near = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`)

// The rows are orthonormal, so the same table takes the transform back out.
for (let a = 0; a < N; a++) {
  for (let b = 0; b < N; b++) {
    let dot = 0
    for (let i = 0; i < N; i++) dot += table[a * N + i] * table[b * N + i]
    near(dot, a === b ? 1 : 0)
  }
}

/** Luma blocks one after another, through the shaders' arithmetic. The first
 * is a whole picture. Returns the last as played back. */
function record(frames: number[][], coarse = 1, whole = (n: number): boolean => n === 0): number[] {
  const s = steps(), out = new Array(N * N).fill(0)
  for (let v = 0; v < N; v++) {
    for (let u = 0; u < N; u++) {
      const wave = (i: number) => table[u * N + i % N] * table[v * N + Math.floor(i / N)]
      const mean = u + v === 0
      let held = 0, sum = 0
      frames.forEach((block, n) => {
        sum = block.reduce((total, c, i) => total + c * wave(i), 0)
        held = hold(held, sum, whole(n), s[2 * (v * N + u)] * (mean ? 1 : coarse), mean ? 0 : RECORDING.dead)
      })
      const shown = Math.abs(held - sum) < (mean ? 0 : RECORDING.grain) ? sum : held
      out.forEach((_, i) => { out[i] += shown * wave(i) })
    }
  }
  return out
}
const spread = (b: number[]) => Math.max(...b) - Math.min(...b)
const make = (f: (x: number, y: number) => number) => Array.from({ length: N * N }, (_, i) => f(i % N, Math.floor(i / N)))

// Faint texture in the dark collapses to a flat block at the right level...
const murk = make(x => 0.04 + 0.004 * Math.cos(Math.PI * 2 * (x + 0.5) / N))
assert.ok(spread(record([murk])) < 1e-6)
near(record([murk])[0], 0.04, RECORDING.mean / N)
// ...grain too faint to be texture is left alone...
const speck = make((_, y) => 0.04 + 0.001 * Math.cos(Math.PI * 5 * (y + 0.5) / N))
assert.ok(spread(record([speck])) > 0.0015)
// ...while a door frame in the beam comes through. It gets rougher under load.
const edge = make(x => x < 3 ? 0.12 : 0.7)
const damage = (coarse: number) => Math.hypot(...record([edge], coarse).map((c, i) => c - edge[i])) / N
assert.ok(damage(1) < 0.03, `${damage(1)}`)
assert.ok(damage(1 + RECORDING.surge) > damage(1))
assert.ok(damage(1 + RECORDING.surge) < 0.09)

// Something faint goes past in the dark. A trace of it stays on the wall...
const step = steps()[2 * 2]
const murmur = (size: number) => make(x => 0.05 + size * step * table[2 * N + x] * table[0])
const gone = [murmur(0.9), murmur(0.45), murmur(0.45)]
assert.ok(spread(record([murmur(0.45)])) < 1e-6)
assert.ok(spread(record(gone)) > 0.8 * spread(murmur(1)))
// ...until the next whole picture, which owes nothing to the past.
assert.deepEqual(record(gone, 1, n => n % 2 === 0), record([murmur(0.45)]))

// Holding on never does worse than rounding afresh, so nobody hides in it.
for (const step of [0.045, 0.2]) {
  let held = 0
  for (let n = 0; n < 400; n++) {
    const value = Math.sin(n * 0.37) + 0.4 * Math.sin(n * 1.9)
    held = hold(held, value, false, step, RECORDING.dead)
    assert.ok(Math.abs(held - value) <= step * (0.5 + RECORDING.dead) + 1e-9)
  }
}
// Grain cannot move what is held, where rounding afresh would flicker.
const level = 0.0279, flecks = [0.002, -0.003, 0.003, -0.002, 0.001]
const fresh = new Set(flecks.map(f => quantise(level + f, 0.045, RECORDING.dead)))
let held = quantise(level, 0.045, RECORDING.dead)
const kept = new Set(flecks.map(f => held = hold(held, level + f, false, 0.045, RECORDING.dead)))
assert.equal(fresh.size, 2)
assert.equal(kept.size, 1)

// One whole picture per interval at any frame rate, long frames included.
for (const fps of [13.4, 30, 60, 144]) {
  let sent = 0
  for (let n = 0; n < Math.round(20.5 * fps); n++) if (wholeDue(n / fps, (n + 1) / fps)) sent++
  assert.equal(sent, Math.floor(20.5 / RECORDING.whole))
}
assert.ok(RECORDING.refresh < RECORDING.shot, 'a refresh is gentler than a gunshot')

const s = steps()
for (let i = 1; i < N; i++) {
  assert.ok(s[2 * i] > s[2 * (i - 1)] && s[2 * i + 1] > s[2 * i - 1])
  assert.equal(s[2 * i], s[2 * i * N])
  assert.ok(s[2 * i + 1] > s[2 * i], 'colour goes before brightness')
}

// Whole blocks that cover the screen, of a steady size against the picture.
for (const [w, h] of [[960, 540], [1920, 1080], [2880, 1620], [3840, 2160], [585, 1266], [333, 201], [1, 1]]) {
  const v = videoSize(w, h)
  assert.equal(v.width % N, 0)
  assert.equal(v.height % N, 0)
  assert.ok(v.width * v.shrink >= w && v.height * v.shrink >= h)
  assert.ok(v.height * v.shrink - h < N * v.shrink)
  if (h >= 540) assert.ok(h / v.shrink >= 450 && h / v.shrink <= 910)
}

// Walking is free. A whip round is not, and frame rate makes no difference.
const after = (rate: number, fps: number, seconds: number, load = 0) => {
  for (let i = 0; i < Math.round(seconds * fps); i++) load = encoderLoad(load, rate / fps, 1 / fps)
  return load
}
assert.equal(after(0.6, 60, 1), 0)
assert.equal(after(8, 60, 0.1), 1)
for (const fps of [20, 60, 144]) {
  near(after(3, fps, 0.5), after(3, 60, 0.5))
  near(after(0, fps, 0.2, 1), Math.exp(-0.2 / RECORDING.settle), 0.01)
}
assert.equal(encoderLoad(0.4, 0, 0), 0.4)
console.log('Bodycam recording tests passed')
