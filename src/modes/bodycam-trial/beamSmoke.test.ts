import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SMOKE, shaft, smokeShader, thickness } from './beamSmoke.ts'
import { layerDepth, lightingBudget } from './lighting.ts'
import { planHaze, readSlices, retainedCount } from './phoneHaze.ts'

// --- Banks: the gaps keep a trace of haze, and nothing overshoots.
assert.equal(thickness(0), SMOKE.clear)
assert.equal(thickness(1), SMOKE.clear + SMOKE.bank)
for (let i = 1; i <= 100; i++) assert.ok(thickness(i / 100) >= thickness((i - 1) / 100))
assert.ok(Math.abs(SMOKE.weights.reduce<number>((a, b) => a + b, 0) - 1) < 1e-9, 'the mix must stay in 0..1')

// Sample the real pattern's statistics: bilinear lookups into random texels.
let seed = 7181
const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
function lookup() {
  const u = random(), v = random()
  return (random() * (1 - u) + random() * u) * (1 - v) + (random() * (1 - u) + random() * u) * v
}
const samples = Array.from({ length: 20000 }, () =>
  thickness(SMOKE.weights.reduce<number>((sum, weight) => sum + weight * lookup(), 0))).sort((a, b) => a - b)
const mean = samples.reduce((a, b) => a + b) / samples.length
assert.ok(mean > 0.85 && mean < 1.25, `glow is quoted for average air, got ${mean}`)
assert.ok(samples[18000] / samples[2000] > 3, 'thick and thin air must differ enough to see')

// --- The shaft fades steadily away from the lamp and stays finite at it.
assert.equal(shaft(SMOKE.reach), 1)
assert.equal(shaft(0), shaft(0.3))
for (let z = 0.4; z < 12; z += 0.1) assert.ok(shaft(z + 0.1) < shaft(z))

function planes(count: number) {
  return Array.from({ length: count }, (_, i) => layerDepth(i, count))
}
const glow = (depths: number[]) => depths.reduce((sum, z) => sum + shaft(z), 0) / depths.length
/** Share of the glow that lies beyond a distance. */
const beyond = (depths: number[], from: number) => glow(depths.map(z => z < from ? Infinity : z)) / glow(depths)
const high = planes(lightingBudget('high').layers), low = planes(lightingBudget('low').layers)
assert.ok(beyond(high, 5) < 0.12, 'far doorways stay black')

// --- Low quality and the phone's halved stack must look like the full one.
assert.ok(Math.abs(glow(low) / glow(high) - 1) < 0.05)
for (const depths of [high, low]) {
  const matrices = new Float32Array(16 * depths.length)
  depths.forEach((z, i) => {
    matrices[i * 16] = matrices[i * 16 + 5] = z
    matrices[i * 16 + 10] = matrices[i * 16 + 15] = 1
    matrices[i * 16 + 14] = -z
  })
  const slices = readSlices(matrices, depths.length)
  if (!slices) throw new Error('unreadable stack')
  const plan = planHaze(slices, 1 / depths.length, retainedCount(depths.length), true)
  const ratio = plan.weight * plan.depths.reduce((sum, z) => sum + shaft(z), 0) / glow(depths)
  assert.ok(ratio > 0.9 && ratio < 1.4, `phone haze brightness ${ratio}`)
}

// --- GLSL needs a decimal point in every literal, and lighting must use it.
assert.ok(!/[^\w.]\d+[^\w.]/.test(smokeShader.replace(/\/\/.*/g, '')), 'integer literal in the shader')
const lighting = readFileSync(new URL('./modules/lighting.ts', import.meta.url).pathname, 'utf8')
assert.ok(lighting.includes('visibility() * shaft(lightCoord.w) * smoke(pattern, world, time)'))
