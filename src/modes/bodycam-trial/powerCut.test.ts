import assert from 'node:assert/strict'
import { buildWardGenerator } from './wardGenerator.ts'
import { POWER, ember, generatorSound, makePower, supply, type Change, type Way } from './powerCut.ts'

/** Times at which the light turns from falling to rising. */
function flashes(levels: number[], dt: number) {
  const at: number[] = []
  let falling = true
  for (let i = 1; i < levels.length; i++) {
    if (levels[i] > levels[i - 1] + 1e-9 && falling) at.push(i * dt)
    if (Math.abs(levels[i] - levels[i - 1]) > 1e-9) falling = levels[i] < levels[i - 1]
  }
  return at
}

for (const [way, from, to] of [['fail', 1, 0], ['start', 0, 1]] as const) {
  for (const calm of [false, true]) {
    const levels = Array.from({ length: 500 }, (_, i) => supply(way, i / 200, calm))
    assert.equal(levels[0], from)
    assert.equal(levels.at(-1), to)
    assert.ok(levels.every(l => l >= 0 && l <= 1.12 + 1e-9))
    assert.ok(levels.every((l, i) => !i || Math.abs(l - levels[i - 1]) < 0.05), 'a filament never jumps')
    const rises = flashes(levels, 1 / 200).length
    if (calm) assert.equal(rises, way === 'start' ? 1 : 0, 'no stutter with reduced motion')
    else assert.ok(rises <= 2)
  }
}

// Redder as it sags, and exactly the lamp's own colour at full power.
assert.deepEqual(ember(1), [1, 1, 1])
assert.deepEqual(ember(1.12), [1, 1, 1])
let last = ember(1)
for (const level of [0.8, 0.5, 0.2, 0.05, 0]) {
  const [r, g, b] = ember(level)
  assert.ok(r === 1 && g < last[1] && b < last[2] && b < g && b > 0)
  last = [r, g, b]
}

// Same cuts whatever the frame rate, and in the same order every time.
for (const dt of [1 / 144, 1 / 60, 0.075]) {
  const step = makePower(() => 0.5)
  const seen: [Change, number][] = []
  let dark = 0
  for (let n = 1; n * dt < 200; n++) {
    const { level, change } = step(dt)
    if (change) seen.push([change, n * dt])
    if (level === 0) dark += dt
    if (!seen.length) assert.equal(level, 1)
  }
  assert.deepEqual(seen.slice(0, 5).map(s => s[0]), ['failing', 'out', 'starting', 'back', 'failing'])
  const length = (i: number) => seen[i + 1][1] - seen[i][1]
  const close = (a: number, b: number) => assert.ok(Math.abs(a - b) <= 2 * dt, `${a} vs ${b}`)
  close(seen[0][1], POWER.first)
  close(length(0), POWER.fail)
  close(length(1), 18.5)
  close(length(2), POWER.start)
  close(length(3), 70)
  assert.ok(dark > 18 && dark < 40, 'mostly lit')
}

// The sound comes from the generator that is standing there.
const { position } = buildWardGenerator().body
for (let axis = 0; axis < 3; axis++) {
  const values = position.filter((_, i) => i % 3 === axis)
  const low = values.reduce((a, b) => Math.min(a, b)), high = values.reduce((a, b) => Math.max(a, b))
  assert.ok(low < POWER.at[axis] && POWER.at[axis] < high)
}

const sr = 24000
for (const way of ['fail', 'start'] as Way[]) {
  const d = generatorSound(sr, 3, way)
  assert.ok(d.every(s => Number.isFinite(s) && Math.abs(s) <= 0.85 + 1e-6))
  assert.ok(Math.abs(d[0]) < 0.01 && Math.abs(d.at(-1)!) < 1e-3, 'no click at either end')
  assert.deepEqual(generatorSound(sr, 3, way), d)
}
// Running down, the last of it is quieter than the first. Catching, louder.
const power = (d: Float32Array, from: number, to: number) => d.subarray(from * sr, to * sr).reduce((sum, s) => sum + s * s, 0) / (to - from)
const fail = generatorSound(sr, 3, 'fail'), start = generatorSound(sr, 3, 'start')
assert.ok(power(fail, 0.1, 0.5) > power(fail, 1.85, 2.2))
assert.ok(power(start, 1.3, 1.9) > power(start, 0.4, 0.9))
