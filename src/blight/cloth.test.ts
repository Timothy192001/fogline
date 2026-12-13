// Step 53: cloth motion (node --experimental-strip-types)
import assert from 'node:assert/strict'
import { CLOTH_SIM, ClothSim, clothTier, gridTopology, upsampleGrid, windAt, type StepOpts } from './cloth.ts'

// tiers: Low none, Medium coarse, High / Ultra fine
assert.equal(clothTier('low'), 'none'); assert.equal(clothTier('medium'), 'coarse'); assert.equal(clothTier('high'), 'fine'); assert.equal(clothTier('ultra'), 'ultra')
assert.ok(CLOTH_SIM.near <= 3, 'at most 3 moving pieces near the camera')

// topology: a 3×3 sheet has 12 stretch, 8 shear, 6 bend constraints and 8 triangles; a tube joins its seam
{
  const g = gridTopology(3, 3, false)
  assert.equal(g.cons.length / 2, 12 + 8 + 6); assert.equal(g.tris.length / 3, 8)
  const t = gridTopology(6, 2, true)
  assert.equal(t.tris.length / 3, 12, 'a tube closes')
  assert.ok(t.tris.every((i) => i >= 0 && i < 12))
}

/** a sheet cols × rows, spacing d, hanging in the x-y plane from its top row at y = 0 */
function sheet(cols: number, rows: number, d = 0.1) {
  const pos = new Float32Array(cols * rows * 3)
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) pos.set([c * d, -r * d, 0], (r * cols + c) * 3)
  const g = gridTopology(cols, rows, false)
  return new ClothSim(pos, Array.from({ length: cols }, (_, i) => i), g.cons, g.stiff, g.tris, 0.45)
}
const calm = (wind = [0, 0, 0]): StepOpts => ({ gravity: 9.81, damping: CLOTH_SIM.damping, iterations: 4, wind, airDrag: CLOTH_SIM.airDrag, floor: -100 })

// a sheet pinned along its top hangs and stays near its length (stretch under 4 %); the pins do not move
{
  const s = sheet(9, 14)
  // start it sticking out sideways: it must swing down
  for (let i = 9; i < s.n; i++) { const r = Math.floor(i / 9); s.p[i * 3 + 1] = 0; s.p[i * 3 + 2] = r * 0.1; s.q.set(s.p.subarray(i * 3, i * 3 + 3), i * 3) }
  for (let k = 0; k < 600; k++) s.step(1 / 60, calm())
  const bottom = s.p[(13 * 9 + 4) * 3 + 1]
  assert.ok(bottom < -1.2 && bottom > -1.36, `hangs down to ${bottom.toFixed(3)}`)
  assert.equal(s.p[4 * 3 + 1], 0, 'pins stay')
  let worst = 0
  for (let k = 0; k < s.rest.length; k++) if (s.stiff[k] === 1) {
    const a = s.cons[k * 2] * 3, b = s.cons[k * 2 + 1] * 3
    worst = Math.max(worst, Math.hypot(s.p[a] - s.p[b], s.p[a + 1] - s.p[b + 1], s.p[a + 2] - s.p[b + 2]) / s.rest[k] - 1)
  }
  assert.ok(worst < 0.04, `stretch ${worst.toFixed(3)}`)
}

// wind blows the sheet the way it blows (sideways through the sheet's face)
{
  const s = sheet(9, 14)
  for (let k = 0; k < 300; k++) s.step(1 / 60, calm([0, 0, 4]))
  const z = s.p[(13 * 9 + 4) * 3 + 2]
  assert.ok(z > 0.25, `the hem blows out ${z.toFixed(3)} m`)
  // running is the same as wind from ahead: the cloth trails behind
  const t = sheet(9, 14)
  for (let k = 0; k < 300; k++) { for (let c = 0; c < 9; c++) t.pin(c, c * 0.1, 0, (k + 1) * 3 / 60); t.step(1 / 60, calm()) }
  const lag = (300 * 3 / 60) - t.p[(13 * 9 + 4) * 3 + 2]
  assert.ok(lag > 0.25, `trails ${lag.toFixed(3)} m behind when carried at 3 m/s`)
}

// capsules push cloth out; the floor holds it up
{
  const s = sheet(3, 3)
  s.caps = new Float32Array([0.1, -0.1, -1, 0.1, -0.1, 1, 0.08])
  s.p.set([0.11, -0.1, 0], 4 * 3)
  s.collide(-100)
  const d = Math.hypot(s.p[12] - 0.1, s.p[13] + 0.1)
  assert.ok(Math.abs(d - 0.08) < 1e-5, `out to the capsule's skin (${d})`)
  s.p[8 * 3 + 1] = -5; s.collide(-0.15)
  assert.ok(Math.abs(s.p[8 * 3 + 1] + 0.15) < 1e-6)
}

// upsampling keeps the corners and is linear between
{
  const src = new Float32Array([0, 0, 0, 1, 0, 0, 0, -1, 0, 1, -1, 0])
  const out = new Float32Array(3 * 3 * 3)
  upsampleGrid(src, 2, 2, false, out, 3, 3)
  assert.deepEqual([...out.subarray(0, 3)], [0, 0, 0]); assert.deepEqual([...out.subarray(24, 27)], [1, -1, 0])
  assert.deepEqual([...out.subarray(12, 15)], [0.5, -0.5, 0])
}

// the weather's wind: a breeze with gusts, never backwards, flat
for (let t = 0; t < 60; t += 0.7) {
  const w = windAt(t), sp = Math.hypot(w[0], w[2])
  assert.ok(sp >= 0 && sp < CLOTH_SIM.wind.speed * (1 + CLOTH_SIM.wind.gust) + 1e-6); assert.equal(w[1], 0)
}

// cost: one frame (one 60 Hz step) of the High cloak and skirt together well under 1 ms, Ultra under 1.5 ms (node, one core)
for (const [tier, budget] of [['fine', 1], ['ultra', 1.5]] as const) {
  const [cc, cr] = CLOTH_SIM.grid.cloak[tier], [sc, sr] = CLOTH_SIM.grid.skirt[tier]
  const a = sheet(cc, cr), b = sheet(sc, sr)
  const o = { ...calm([1, 0, 2]), iterations: CLOTH_SIM.iterations[tier] }
  for (let k = 0; k < 60; k++) { a.step(1 / 60, o); b.step(1 / 60, o) } // warm up
  const t0 = performance.now(), N = 300
  for (let k = 0; k < N; k++) { a.step(1 / 60, o); b.step(1 / 60, o) }
  const ms = (performance.now() - t0) / N
  assert.ok(ms < budget, `${tier}: ${ms.toFixed(3)} ms a frame`)
  console.log(`cloth ${tier}: ${ms.toFixed(3)} ms a frame (cloak ${cc}×${cr} + skirt ${sc}×${sr})`)
}
console.log('cloth tests passed')
