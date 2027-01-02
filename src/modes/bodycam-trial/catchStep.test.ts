import assert from 'node:assert/strict'
import { CATCH, CatchStep, type Spot } from './catchStep.ts'
import { advance, makeZombie, place, strike, type Mode, type Part, type Viewer } from './zombieBrain.ts'

const SOLE = 0.09
const viewer: Viewer = { x: 0, z: 0, fx: 0, fz: -1 }
const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z)

/** Shoot one that is coming at the player, and follow its shoes until it recovers. */
function shoot(part: Part, mode: Mode, stance: [Spot, Spot], dt: number, seed = 3) {
  const o = makeZombie(seed), step = new CatchStep()
  place(o, 0, -4, 0, 'shamble')
  o.mode = mode
  o.speed = mode === 'sprint' ? 3.5 : 0
  step.update(o, stance, dt)
  assert.equal(step.weight, 0, 'the clip walks it until then')
  strike(o, part, 0, -1)
  let shoes = stance
  const steps = [0, 0], frames: { shoes: [Spot, Spot]; sink: number }[] = []
  for (let t = 0; t < 3; t += dt) {
    advance(o, viewer, [], dt)
    step.update(o, shoes, dt)
    if (o.mode !== 'stagger') break
    assert.equal(step.weight, 1)
    const now: [Spot, Spot] = [step.foot(0, SOLE), step.foot(1, SOLE)]
    // One shoe at a time leaves the floor, and the other does not slide. One
    // lands as the next lifts, so a single frame can hold a trace of both.
    const moved = now.map((s, i) => gap(s, shoes[i]))
    if (dt < 0.02) assert.ok(Math.min(...moved) < 0.005, `both shoes moved at ${t}`)
    moved.forEach((m, i) => { if (m > 1e-9) steps[i]++ })
    for (const s of now) assert.ok(s.y > SOLE - 1e-9 && s.y < 0.45)
    assert.ok(step.sink >= 0 && step.sink <= CATCH.sink)
    frames.push({ shoes: now, sink: step.sink })
    shoes = now
  }
  return { o, step, steps, frames, shoes }
}

const standing = (): [Spot, Spot] => [{ x: 0.12, y: SOLE, z: -3.95 }, { x: -0.12, y: SOLE, z: -4.05 }]
const running = (): [Spot, Spot] => [{ x: 0.1, y: 0.3, z: -3.6 }, { x: -0.1, y: 0.4, z: -4.45 }]

for (const dt of [1 / 144, 1 / 60, 1 / 30, 0.075]) {
  const { frames, steps, shoes, o } = shoot('torso', 'claw', standing(), dt)
  assert.ok(steps[1] > 0, 'the right foot was behind, so it catches the weight')
  assert.ok(shoes[1].z < -4.25, `a real step back at ${dt}`)
  assert.ok(shoes[1].z < o.z && shoes[0].z > o.z, 'the hips end up between the shoes')
  assert.ok(shoes[0].x > 0 && shoes[1].x < 0, 'legs never cross')
  assert.ok(Math.max(...frames.map(f => f.sink)) > 0.03, 'and the knees take it')

  // A runner lands the leg that was in front, and brings up the one behind.
  const run = shoot('torso', 'sprint', running(), dt)
  assert.ok(run.shoes[1].z > -4.3 && run.shoes[0].z > run.shoes[1].z)
}

// A graze moves it less than a round in the chest.
const back = (part: Part) => shoot(part, 'claw', standing(), 1 / 60).frames.at(-1)!.shoes[1].z
assert.ok(back('limb') > back('torso') + 0.05 && back('limb') < -4.05)

// The first frame starts from the shoes as they were last drawn.
{
  const from = running(), { frames } = shoot('torso', 'sprint', from, 1 / 144)
  frames[0].shoes.forEach((s, i) => assert.ok(gap(s, from[i]) < 0.02 && Math.abs(s.y - from[i].y) < 0.03))
}

// Afterwards the clip gets its feet back, and nothing is left over.
{
  const { o, step, shoes } = shoot('torso', 'claw', standing(), 1 / 60)
  let last = step.weight
  assert.ok(last > 0.85 && last < 1)
  for (let i = 0; i < 12; i++) {
    advance(o, viewer, [], 1 / 60)
    step.update(o, shoes, 1 / 60)
    assert.ok(step.weight <= last)
    last = step.weight
  }
  assert.deepEqual([step.weight, step.sink], [0, 0])
}

// A second round while it is still reeling sets it off again from where it stands.
{
  const o = makeZombie(4), step = new CatchStep()
  place(o, 0, -4, 0, 'shamble')
  let shoes = standing()
  step.update(o, shoes, 1 / 60)
  strike(o, 'limb', 0, -1)
  const go = (n: number) => {
    for (let i = 0; i < n; i++) {
      advance(o, viewer, [], 1 / 60)
      step.update(o, shoes, 1 / 60)
      shoes = [step.foot(0, SOLE), step.foot(1, SOLE)]
    }
  }
  go(10)
  const before = shoes
  strike(o, 'limb', 0, -1)
  go(1)
  shoes.forEach((s, i) => assert.ok(gap(s, before[i]) < 0.03))
  go(9)
  assert.ok(Math.min(shoes[0].z, shoes[1].z) < Math.min(before[0].z, before[1].z) - 0.02)

  // Stood up again at the other end of the hall, it owes nothing to the old one.
  place(o, 0, 4, 0, 'shamble')
  step.update(o, shoes, 1 / 60)
  assert.equal(step.weight, 0)
}
