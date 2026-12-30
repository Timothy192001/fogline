import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { FLASHLIGHT, layerDepth, lightingBudget } from './lighting.ts'
import {
  RAMP_UNIFORMS, hazeBefore, hazePolicy, hazeQuantile, patchHazeShader, planBeam, planHaze, planeCover,
  readSlices, retainedCount, slabBounds, writeSlices,
} from './phoneHaze.ts'

function must<T>(value: T | null | undefined, message: string): T {
  assert.ok(value !== null && value !== undefined, message)
  return value as T
}

const close = (a: number, b: number, tolerance = 1e-9) =>
  assert.ok(Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(b)), `${a} != ${b}`)

// The stack exactly as modules/lighting.ts builds it, without three.
function lightingStack(layers: number) {
  const matrices = new Float32Array(layers * 16)
  for (let i = 0; i < layers; i++) {
    const z = layerDepth(i, layers), d = 2 * z * Math.tan(FLASHLIGHT.angle)
    matrices[i * 16] = matrices[i * 16 + 5] = d
    matrices[i * 16 + 10] = matrices[i * 16 + 15] = 1
    matrices[i * 16 + 14] = -z
  }
  return matrices
}

// --- Reduce the layer count only on auto/low phones or by explicit override.
assert.deepEqual(hazePolicy('auto', true), { reduce: true, why: 'phone' })
assert.deepEqual(hazePolicy('low', true), { reduce: true, why: 'phone' })
assert.deepEqual(hazePolicy('auto', false), { reduce: false, why: 'desktop' })
assert.deepEqual(hazePolicy('low', false), { reduce: false, why: 'desktop' })
assert.deepEqual(hazePolicy('medium', true), { reduce: false, why: 'quality' })
assert.deepEqual(hazePolicy('high', true), { reduce: false, why: 'quality' })
assert.deepEqual(hazePolicy('auto', false, '?mode=bodycam-trial&phonehaze=1'), { reduce: true, why: 'forced' })
assert.deepEqual(hazePolicy('high', false, '?phonehaze=on'), { reduce: true, why: 'forced' })
assert.deepEqual(hazePolicy('low', true, '?phonehaze=0'), { reduce: false, why: 'disabled' })
assert.deepEqual(hazePolicy('auto', true, '?phonehaze=nonsense'), { reduce: true, why: 'phone' })

// --- Budgets: 12 -> 6 on auto, 8 -> 4 on low.
assert.equal(retainedCount(lightingBudget('auto').layers), 6)
assert.equal(retainedCount(lightingBudget('low').layers), 4)
assert.equal(retainedCount(3), 2)
assert.equal(retainedCount(2), 2)

// Sweep a blocker across every original plane centre. A 2 mm move used
// to reveal an entire plane. The full stack should now reveal only the
// short interval the blocker crossed, even on high-quality touch devices.
for (const quality of ['low', 'auto', 'medium', 'high']) {
  const n = lightingBudget(quality).layers
  const slices = must(readSlices(lightingStack(n), n), 'original cone')
  const policy = hazePolicy(quality, quality === 'high')
  const plan = must(planBeam(slices, 1 / n, policy, true), 'full cone')
  assert.equal(plan.depths.length, n)
  assert.equal(plan.weight, 1 / n)
  assert.ok(plan.soft)
  const at = (d: number) => hazeBefore(plan.depths, plan.weight, d, plan.span)
  close(at(0.4), 0)
  close(at(11), 1)
  for (const z of slices.depths) {
    const jump = at(z + 0.001) - at(z - 0.001)
    close(jump, Math.log((z + 0.001) / (z - 0.001)) / Math.log(22))
    assert.ok(jump < 0.002)
  }
  assert.equal(planBeam(slices, 1 / n, policy, false), null, 'no matching shader')
  assert.equal(planBeam(slices, 1 / n, hazePolicy(quality, false, '?phonehaze=0'), true), null)
}

for (const quality of ['auto', 'low']) {
  const n = lightingBudget(quality).layers, m = retainedCount(n), w = 1 / n
  const matrices = lightingStack(n)
  const slices = must(readSlices(matrices, n), 'reads the lighting stack')
  slices.depths.forEach((z, i) => close(z, layerDepth(i, n), 1e-6))
  close(slices.spread, Math.tan(FLASHLIGHT.angle), 1e-6)

  // The full logarithmic range comes back from plane centres alone.
  const bounds = slabBounds(slices.depths)
  close(bounds[0], 0.48, 1e-6)
  close(bounds[n], 0.48 * 22, 1e-6)
  for (let i = 0; i < n; i++) close(Math.log(bounds[i + 1] / bounds[i]), Math.log(22) / n, 1e-5)
  close(hazeQuantile(bounds, 0), 0.48, 1e-6)
  close(hazeQuantile(bounds, 1), 0.48 * 22, 1e-6)
  close(hazeQuantile(bounds, 0.5), 0.48 * Math.sqrt(22), 1e-6)

  for (const soft of [true, false]) {
    const plan = planHaze(slices, w, m, soft)
    assert.equal(plan.depths.length, m)

    // Total weight: the open beam (nothing within range) is as bright as before.
    close(plan.weight * m, w * n)
    close(hazeBefore(plan.depths, plan.weight, 40, soft ? plan.span : null),
      hazeBefore(slices.depths, w, 40, null))

    // Depth coverage: the retained planes span the WHOLE range, not its near half.
    close(plan.near, 0.48, 1e-6)
    close(plan.far, 0.48 * 22, 1e-6)
    for (let j = 0; j < m; j++) {
      const expected = 0.48 * 22 ** ((j + (soft ? 0 : 0.5)) / m)
      close(plan.depths[j], expected, 1e-6)
      // Each plane is the cone's cross-section at its own new depth.
      close(plan.diameters[j], 2 * plan.depths[j] * Math.tan(FLASHLIGHT.angle), 1e-6)
      if (j) close(Math.log(plan.depths[j] / plan.depths[j - 1]), plan.span, 1e-6)
    }
    if (soft) {
      // Slabs tile [near, far] with no gap: last ramp finishes at the far end.
      close(plan.depths[m - 1] * Math.exp(plan.span), plan.far, 1e-6)
      assert.ok(plan.depths[0] <= slices.depths[0])
    } else {
      assert.ok(plan.depths[m - 1] > slices.depths[n - 2], 'last centre stays deep in the hall')
      assert.ok(plan.depths[0] < slices.depths[1])
    }
    // Same metre budget as the spotlight: nothing beyond its range.
    assert.ok(plan.depths.every(z => z > 0.4 && z < FLASHLIGHT.range))

    // Instance data round-trips through the same matrix layout.
    const written = new Float32Array(matrices)
    writeSlices(written, plan)
    const back = must(readSlices(written, m), 'reads its own output')
    back.depths.forEach((z, j) => close(z, plan.depths[j], 1e-6))
    close(back.spread, slices.spread, 1e-6)
    // Undrawn slots are untouched, so restoring a count would be safe anyway.
    assert.deepEqual(written.slice(m * 16), matrices.slice(m * 16))
  }

  // --- Sweep a surface from the near trim (0.3 m) out past distant bars
  // (23 m, the end of the wing). Compare haze in front of it per step.
  const phone = hazePolicy(quality, true)
  const soft = must(planBeam(slices, w, phone, true), 'reduced cone')
  const hard = must(planBeam(slices, w, phone, false), 'reduced fallback')
  assert.equal(soft.depths.length, m)
  assert.equal(hard.depths.length, m)
  const total = w * n
  let softJump = 0, hardJump = 0, softDrift = 0, hardDrift = 0
  let previous = { soft: 0, hard: 0, original: 0 }
  const steps = 4000
  for (let k = 0; k <= steps; k++) {
    const d = 0.3 * (23 / 0.3) ** (k / steps)
    const now = {
      soft: hazeBefore(soft.depths, soft.weight, d, soft.span),
      hard: hazeBefore(hard.depths, hard.weight, d, null),
      original: hazeBefore(slices.depths, w, d, null),
    }
    // Ideal continuous medium, the thing all three approximate.
    const ideal = total * Math.min(1, Math.max(0, Math.log(d / 0.48) / Math.log(22)))
    softDrift = Math.max(softDrift, Math.abs(now.soft - ideal))
    hardDrift = Math.max(hardDrift, Math.abs(now.hard - now.original))
    if (k) {
      softJump = Math.max(softJump, now.soft - previous.soft)
      hardJump = Math.max(hardJump, now.hard - previous.hard)
    }
    assert.ok(now.soft >= previous.soft - 1e-12, 'never darker further out (no glow loss behind)')
    // No haze at all in front of anything nearer than the stack.
    if (d < 0.48) assert.equal(now.soft, 0)
    previous = now
  }
  // Soft ramps: no bands. Each sample step adds only its own share.
  const sampleShare = total * Math.log(23 / 0.3) / steps / Math.log(22)
  assert.ok(softJump <= sampleShare * 1.001, `soft step ${softJump} > ${sampleShare}`)
  // ...and it IS the continuous medium (to float32 precision), which the
  // original twelve hard steps only approximate to within half a slab.
  assert.ok(softDrift < 1e-6, `soft drift ${softDrift}`)
  // A hard 6-plane step would band visibly: one jump is a sixth of the beam.
  close(hardJump, 2 * w, 1e-9)
  assert.ok(hardDrift <= w + 1e-9)
  assert.ok(softJump * 50 < hardJump)

  // No sudden cutoff halfway down the hall: the haze in front of a surface
  // still rises past 6 m and is complete in front of the far bars.
  const at = (d: number) => hazeBefore(soft.depths, soft.weight, d, soft.span) / total
  assert.ok(at(4) < at(6) && at(6) < at(9) && at(9) < at(10.5))
  for (const d of [4, 6, 9]) {
    assert.ok(Math.abs(at(d) - hazeBefore(slices.depths, w, d, null) / total) <= 0.5 / n + 1e-9)
  }
  close(at(11), 1)
  close(at(23), 1)
}

// --- Per-plane cover mirrors the shader.
assert.equal(planeCover(2, 2, 0.5), 0) // occluder at the plane hides it
assert.equal(planeCover(2, 1, 0.5), 0) // plane behind the surface: depth test
assert.equal(planeCover(2, 1, null), 0)
assert.equal(planeCover(2, 2.0001, null), 1)
close(planeCover(2, 2 * Math.exp(0.25), 0.5), 0.5)
assert.equal(planeCover(2, 50, 0.5), 1)

// --- Missing or foreign haze: nothing to read, nothing touched.
assert.equal(readSlices(new Float32Array(0), 0), null)
assert.equal(readSlices(new Float32Array(16), 1), null)
assert.equal(readSlices(new Float32Array(16), 2), null, 'array shorter than count')
const stack = lightingStack(12)
assert.equal(readSlices(new Float32Array(16 * 12), 12), null, 'zero matrices')
const rotated = new Float32Array(stack)
rotated[1] = 0.3
assert.equal(readSlices(rotated, 12), null, 'rotated plane')
const shuffled = new Float32Array(stack)
shuffled.copyWithin(0, 16, 32)
assert.equal(readSlices(shuffled, 12), null, 'not ascending')
const stretched = new Float32Array(stack)
stretched[5] *= 2
assert.equal(readSlices(stretched, 12), null, 'non-square plane')
const offCone = new Float32Array(stack)
offCone[16 * 11] *= 1.2
offCone[16 * 11 + 5] *= 1.2
assert.equal(readSlices(offCone, 12), null, 'not one cone')
assert.throws(() => planHaze(must(readSlices(stack, 12), 'stack'), 1 / 12, 13, true))
assert.throws(() => planHaze(must(readSlices(stack, 12), 'stack'), 1 / 12, 1, true))
assert.throws(() => slabBounds([1]))

// --- Shader patch against the real lighting module source (read as text).
const lighting = readFileSync(new URL('./modules/lighting.ts', import.meta.url).pathname, 'utf8')
assert.ok(lighting.includes("haze.name = 'Flashlight haze'"))
assert.ok(lighting.includes("beam.name = 'Body flashlight'"))
const chunk = must(/const scattering = \/\* glsl \*\/ `([\s\S]*?)`/.exec(lighting)?.[1], 'scattering chunk')
const patched = must(patchHazeShader(chunk), 'lighting.ts visibility line still matches the patch')
for (const name of RAMP_UNIFORMS) assert.ok(patched.includes(name))
assert.ok(patched.includes('phoneHazeRamp(depth, lightCoord.w)'))
assert.ok(patched.indexOf('phoneHazeRamp(float') > patched.indexOf('#include <packing>'))
assert.ok(patched.indexOf('phoneHazeRamp(float') < patched.indexOf('float visibility()'))
assert.equal((patched.match(/phoneHazeRamp\(depth/g) ?? []).length, 1)
// Everything else in the chunk is byte-identical.
assert.equal(patched.replace(/\n  uniform float phoneHazeNear[\s\S]*?\n  }/, '')
  .replace(' * phoneHazeRamp(depth, lightCoord.w)', ''), chunk)
assert.equal(patchHazeShader(patched), null, 'never patches twice')
assert.equal(patchHazeShader('void main() { gl_FragColor = vec4(1.0); }'), null)
assert.equal(patchHazeShader(chunk.replace('#include <packing>', '')), null)
