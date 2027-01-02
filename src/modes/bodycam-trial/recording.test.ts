import assert from 'node:assert/strict'
import { PHONE_RESOLUTION, bufferSize } from './phoneResolution.ts'
import { BLOCK, RECORDING, cosines, encoderLoad, quantise, steps, videoSize } from './recording.ts'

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

/** One luma block through the shader's arithmetic. */
function record(block: number[], coarse = 1): number[] {
  const s = steps(), out = new Array(N * N).fill(0)
  for (let v = 0; v < N; v++) {
    for (let u = 0; u < N; u++) {
      let sum = 0
      const wave = (x: number, y: number) => table[u * N + x] * table[v * N + y]
      block.forEach((c, i) => { sum += c * wave(i % N, Math.floor(i / N)) })
      const mean = u + v === 0
      const kept = quantise(sum, s[2 * (v * N + u)] * (mean ? 1 : coarse), mean ? 0 : RECORDING.dead, mean ? 0 : RECORDING.grain)
      out.forEach((_, i) => { out[i] += kept * wave(i % N, Math.floor(i / N)) })
    }
  }
  return out
}
const spread = (b: number[]) => Math.max(...b) - Math.min(...b)
const make = (f: (x: number, y: number) => number) => Array.from({ length: N * N }, (_, i) => f(i % N, Math.floor(i / N)))

// Faint texture in the dark collapses to a flat block at the right level...
const murk = make(x => 0.04 + 0.004 * Math.cos(Math.PI * 2 * (x + 0.5) / N))
assert.ok(spread(record(murk)) < 1e-6)
near(record(murk)[0], 0.04, RECORDING.mean / N)
// ...grain too faint to be texture is left alone...
const speck = make((_, y) => 0.04 + 0.001 * Math.cos(Math.PI * 5 * (y + 0.5) / N))
assert.ok(spread(record(speck)) > 0.0015)
// ...while a door frame in the beam comes through. It gets rougher under load.
const edge = make(x => x < 3 ? 0.12 : 0.7)
const damage = (coarse: number) => Math.hypot(...record(edge, coarse).map((c, i) => c - edge[i])) / N
assert.ok(damage(1) < 0.03, `${damage(1)}`)
assert.ok(damage(1 + RECORDING.surge) > damage(1))
assert.ok(damage(1 + RECORDING.surge) < 0.09)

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

// Auto can cross the 905-line threshold on either step down. Losing
// resolution must never increase the work of the four block passes.
for (const [w, h] of [[390, 680], [360, 800], [844, 390], [768, 1366], [391, 603], [391, 604]]) {
  const full = bufferSize(w, h, 1.5)
  const native = videoSize(full.width, full.height)
  let previous = native.width * native.height
  for (const scale of PHONE_RESOLUTION.scales) {
    const size = bufferSize(w, h, 1.5 * scale)
    const v = videoSize(size.width, size.height, full.height)
    assert.equal(v.shrink, native.shrink)
    assert.ok(v.width * v.height <= previous)
    previous = v.width * v.height
    for (const [encoded, drawn] of [[v.width, size.width], [v.height, size.height]]) {
      assert.equal(encoded % N, 0)
      assert.ok(encoded * v.shrink >= drawn && (encoded - N) * v.shrink < drawn)
    }
  }
}
// Same buffer, different host. A real resize is free to choose a new step.
assert.deepEqual(videoSize(405, 900, 1200), { width: 208, height: 456, shrink: 2 })
assert.deepEqual(videoSize(405, 900), { width: 408, height: 904, shrink: 1 })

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
