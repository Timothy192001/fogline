import assert from 'node:assert/strict'
import { BREATH, breathe, startBreath } from './breath.ts'
import { FOG, blow, breathPuff, exhale, flow, fogBudget } from './breathFog.ts'
import { advancePuff, chance, puffLook, type Aim, type Vec } from './discharge.ts'

const aim: Aim = { right: [1, 0, 0], up: [0, 1, 0], forward: [0, 0, -1] }
const lens: Vec = [0, 1.46, 0], still = { x: 0, z: 0 }
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ${b}`)

// Breathing in shows nothing.
assert.equal(exhale({ way: 'in', effort: 1, seconds: 0.5 }), null)
assert.equal(exhale({ way: 'out', effort: 1, seconds: 0 }), null)
assert.equal(exhale({ way: 'out', effort: 3, seconds: 1 })!.effort, 1)

// The same puffs at any frame rate, all sent before the next breath comes in.
for (const count of [fogBudget('low').breath, fogBudget('high').breath]) {
  const runs = [1 / 144, 1 / 60, 0.075, 2].map(dt => {
    const o = exhale({ way: 'out', effort: 0.5, seconds: 0.8 })!, sent: number[] = []
    for (let t = 0; t < 0.8; t += dt) sent.push(...blow(o, dt, count))
    return sent
  })
  for (const run of runs) assert.deepEqual(run, runs[0])
  assert.equal(runs[0].length, count)
  assert.ok(runs[0].every(s => s > 0 && s <= 1))
}
assert.deepEqual(blow(exhale({ way: 'out', effort: 0, seconds: 1 })!, 0, 14), [])
assert.ok(flow(0) === 0 && flow(1) === 0 && flow(0.09) > flow(0.5))

// It starts above the lens and sinks towards the beam in front of it. Panting
// gets there. A quiet breath only reaches the edge of the light.
function drift(effort: number, walk = still) {
  const p = breathPuff(lens, aim, walk, effort, 1, () => 0.5)
  near(p.at[1] - lens[1], FOG.mouth[1])
  let most = 0
  while (advancePuff(p, 1 / 60)) {
    most = Math.max(most, puffLook(p).opacity)
    if (p.age > 0.35 && p.age < 0.37) {
      assert.ok(p.at[1] < lens[1] + (effort ? 0 : 0.07) && p.at[1] > lens[1] - 0.4, `${effort}: ${p.at[1]}`)
      assert.ok(p.at[2] < lens[2] - 0.35 && p.at[2] > lens[2] - 1.1, `${effort}: ${p.at[2]}`)
    }
  }
  return { p, most }
}
const rest = drift(0), winded = drift(1)
assert.ok(winded.most > 2 * rest.most && winded.most < 0.3, 'never a wall of fog')
assert.ok(winded.p.at[2] < rest.p.at[2], 'panting carries further')
// A breath let out on the run keeps the runner's pace until the air takes it.
assert.ok(drift(1, { x: 0.5, z: 0 }).p.at[0] > 0.05)

// Turning the chest turns the breath with it.
const left = breathPuff(lens, { right: [0, 0, -1], up: [0, 1, 0], forward: [-1, 0, 0] }, still, 1, 1, () => 0.5)
assert.ok(left.velocity[0] < -2 && Math.abs(left.velocity[2]) < 1e-9)

// A minute flat out, on the real breathing cycle, stays inside the pool.
for (const quality of ['low', 'auto', 'high']) {
  const { breath, pool } = fogBudget(quality), random = chance(7), o = startBreath()
  let puffs: ReturnType<typeof breathPuff>[] = [], out: ReturnType<typeof exhale> = null, breaths = 0, most = 0
  for (let t = 0; t < 60; t += 1 / 30) {
    const gasp = breathe(o, 3.6, 1 / 30)
    if (gasp?.way === 'out') {
      assert.ok(!out || out.sent === breath, 'the last breath had finished')
      out = exhale(gasp)
      breaths++
    }
    puffs = puffs.filter(p => advancePuff(p, 1 / 30))
    if (out) for (const s of blow(out, 1 / 30, breath)) puffs.push(breathPuff(lens, aim, still, out.effort, s, random))
    most = Math.max(most, puffs.length)
  }
  assert.ok(breaths > 60 * BREATH.restRate && most > breath && most <= pool, `${quality}: ${most} of ${pool}`)
}

console.log('breathFog ok')
