import assert from 'node:assert/strict'
import { seeded } from './foley.ts'
import { PARTS, THROES, jerkCurve, knocks, planThroes, throePose, type Part } from './deathThroes.ts'

const { rise, fall } = THROES
const empty = () => Object.fromEntries(PARTS.map(p => [p, 0])) as Record<Part, number>

// A twitch leaves from rest, peaks once and returns to rest without a step.
assert.equal(jerkCurve(-1), 0)
assert.equal(jerkCurve(0), 0)
assert.ok(Math.abs(jerkCurve(rise) - 1) < 1e-9)
assert.equal(jerkCurve(rise + fall), 0)
for (let t = 0, last = 0; t <= rise + fall + 0.05; t += 0.001) {
  const now = jerkCurve(t)
  assert.ok(now >= 0 && now <= 1)
  assert.ok(Math.abs(now - last) < 0.04, `jump at ${t}`)
  if (t > rise + 0.001) assert.ok(now <= last + 1e-9, 'it only relaxes after the peak')
  last = now
}

const plans = Array.from({ length: 400 }, (_, i) => planThroes(seeded(i + 1)))
const quiet = plans.filter(p => !p.length).length / plans.length
assert.ok(quiet > 0.13 && quiet < 0.27, `${quiet} lie still`)
let legs = 0, all = 0, late = 0
for (const plan of plans) {
  if (!plan.length) continue
  assert.ok(plan.length >= THROES.run[0] && plan.length <= THROES.run[1] + 1)
  assert.ok(plan[0].part.startsWith('leg') && plan[0].at >= THROES.pause[0])
  assert.ok(plan.at(-1)!.at < 10, 'the dead do lie still in the end')
  plan.forEach((j, i) => {
    assert.ok(j.size > 0.25 && j.size <= 1)
    if (i) assert.ok(j.at > plan[i - 1].at)
    all++
    if (j.part.startsWith('leg')) legs++
  })
  if (plan.length > 1 && plan.at(-1)!.at - plan.at(-2)!.at > THROES.lateBy[0]) late++
  // Nothing is left bent once it is over.
  const over = Object.values(throePose(plan, plan.at(-1)!.at + rise + fall + 1e-6, empty()))
  assert.ok(over.every(pull => pull === 0))
}
assert.ok(legs / all > 0.55, 'mostly the legs')
assert.ok(late > 60, 'some stir again after a long pause')
assert.deepEqual(planThroes(seeded(5)), planThroes(seeded(5)))

// Two jerks of one leg do not add up, and the head can roll either way.
const pose = throePose([
  { at: 0, part: 'leg_l', size: 0.9, way: 1 }, { at: 0.01, part: 'leg_l', size: 0.8, way: 1 },
  { at: 0, part: 'head', size: 0.5, way: -1 },
], rise, empty())
assert.ok(pose.leg_l <= 0.9 && pose.leg_l > 0.85)
assert.ok(Math.abs(pose.head + 0.5) < 1e-9)
assert.equal(pose.leg_r, 0)

// Each boot lands exactly once whatever the frame rate. Arms and heads are silent.
for (const plan of plans.slice(0, 60)) {
  const wanted = plan.filter(j => j.part.startsWith('leg')).length
  for (const dt of [1 / 144, 1 / 60, 0.075]) {
    let heard = 0
    for (let t = 0; t < 14; t += dt) heard += knocks(plan, t, t + dt).length
    assert.equal(heard, wanted)
  }
}
console.log('bodycam death throes tests passed')
