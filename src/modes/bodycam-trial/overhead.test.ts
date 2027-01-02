import assert from 'node:assert/strict'
import { HALL } from './asylum.ts'
import { CEILING_LAMPS, Pendulum, SWING } from './ceilingLamps.ts'
import { seeded } from './foley.ts'
import {
  OVERHEAD, Upstairs, jolt, overheadBudget, overheadStep, route, shed, sift, speckLook, type Below, type Footfall,
} from './overhead.ts'

function walks(seconds: number, fps: number, below: Below, seed = 5) {
  const upstairs = new Upstairs(seeded(seed)), heard: (Footfall & { at: number })[] = []
  for (let i = 1; i <= seconds * fps; i++) {
    const step = upstairs.advance(1 / fps, below)
    if (step) heard.push({ ...step, at: i / fps })
  }
  return heard
}

// Quiet first, then an uneven walk toward the wearer, a halt, and one hard step.
const start: Below = { z: 0, fz: -1, clear: true }
const heard = walks(30, 60, start)
assert.ok(heard.length >= 7 && heard.length <= 12, `${heard.length} steps`)
assert.ok(Math.abs(heard[0].at - OVERHEAD.first) < 0.05)
const gaps = heard.slice(1).map((s, i) => s.at - heard[i].at)
assert.ok(Math.abs(gaps.at(-1)! - OVERHEAD.halt) < 0.05)
assert.ok(gaps[1] / gaps[0] > 1.2, 'it limps')
const feet = heard.map(s => Math.abs(s.z - start.z))
assert.ok(feet.every((d, i) => !i || d <= feet[i - 1] + 1e-9), 'it never walks away')
assert.ok(Math.abs(feet.at(-1)! - OVERHEAD.to) < 1e-9)
assert.equal(Math.max(...heard.map(s => s.force)), heard.at(-1)!.force)

// The same walk at any frame rate.
for (const fps of [24, 144]) {
  const again = walks(30, fps, start)
  assert.deepEqual(again.map(s => [s.x, s.z, s.force]), heard.map(s => [s.x, s.z, s.force]))
  assert.ok(again.every((s, i) => Math.abs(s.at - heard[i].at) < 0.05), `${fps} fps`)
}

// It waits for a fight to finish, then comes back after a rest.
assert.equal(walks(60, 60, { ...start, clear: false }).length, 0)
const second = walks(80, 60, start).find((s, i, all) => i && s.at - all[i - 1].at > 5)!
assert.ok(second.at > heard.at(-1)!.at + OVERHEAD.quiet[0] - 0.1)

// Wherever the wearer stands and looks, it stays over the hall and ends in view.
for (let z = HALL.far + 0.8; z <= HALL.near - 0.8; z += 0.4) {
  for (const fz of [-1, 1]) {
    const { from, to } = route({ z, fz })
    for (const at of [from, to]) assert.ok(at > HALL.far && at < HALL.near)
    assert.ok((to - z) * fz >= 0.2, `stops behind them at ${z}, ${fz}`)
    assert.ok(Math.abs(to - from) > 2, `too short at ${z}, ${fz}`)
    for (const s of walks(30, 30, { z, fz, clear: true })) assert.ok(Math.abs(s.x) < HALL.wall - 0.5)
  }
}

// Dust starts at the plaster, stays between the walls and the grit lands first.
const boot: Footfall = { x: 0.8, z: -3, force: 1 }
for (const quality of ['low', 'auto', 'high']) {
  const budget = overheadBudget(quality), specks = shed(boot, 0, budget, seeded(3))
  assert.equal(specks.length, budget.powder + budget.grit)
  const landed = specks.map(p => {
    let t = 0
    while (sift(p, 1 / 60, 0)) {
      t += 1 / 60
      const { size, alpha } = speckLook(p)
      assert.ok(p.y < HALL.height && Math.abs(p.x) < HALL.wall && size > 0 && size < 0.8 && alpha >= 0 && alpha <= 1)
    }
    return { grit: !p.growth, t, y: p.y }
  })
  assert.ok(landed.filter(p => p.grit).every(p => p.t < 1.4 && p.y <= 0))
  assert.ok(landed.filter(p => !p.grit).every(p => p.t > 2.4))
}
// A new step never takes the place of a speck that is still in the air.
for (const quality of ['low', 'high']) {
  const budget = overheadBudget(quality), pool: { end: number }[] = [], random = seeded(4)
  let next = 0
  for (const step of heard) {
    for (const p of shed(step, 0, budget, random)) {
      const i = next++ % budget.specks
      assert.ok(!pool[i] || pool[i].end <= step.at, `${quality} pool`)
      pool[i] = { end: step.at + p.life }
    }
  }
}
// The fall does not depend on the frame rate.
const [slow, fast] = [1 / 15, 1 / 120].map(dt => {
  const [p] = shed(boot, 0, { powder: 1, grit: 0 }, seeded(8))
  for (let i = 0; i < Math.round(1 / dt); i++) sift(p, dt, 0)
  return p
})
assert.ok(Math.abs(slow.y - fast.y) < 1e-6 && Math.abs(slow.x - fast.x) < 1e-6)

// The lamp underneath trembles, less than from a shot, and a far one barely moves.
const [, lamp] = CEILING_LAMPS
function sway(step: Footfall) {
  const p = new Pendulum(lamp.drop), still = new Pendulum(lamp.drop), push = jolt(step, lamp.x, lamp.z)
  p.push(push.x, push.z)
  let most = 0
  for (let i = 0; i < 180; i++) {
    p.advance(1 / 60)
    still.advance(1 / 60)
    most = Math.max(most, Math.hypot(p.x - still.x, p.z - still.z))
  }
  return most
}
const close = sway({ x: 0.3, z: lamp.z + 0.4, force: 1 }), away = sway({ x: 0, z: lamp.z + 5, force: 1 })
assert.ok(close > 0.05 && close < SWING.most / 2, `${close}`)
assert.ok(away < close / 8)
const under = jolt({ x: lamp.x, z: lamp.z, force: 1 }, lamp.x, lamp.z)
assert.ok(Number.isFinite(under.x) && Number.isFinite(under.z))

// A dull thump: finite, silent at both ends, weighted below 400 Hz.
for (const seed of [1, 2, 3]) {
  const sr = 24000, d = overheadStep(sr, seed)
  assert.ok(d.every(Number.isFinite) && Math.abs(d[0]) < 0.02 && Math.abs(d.at(-1)!) < 0.01)
  let low = 0, y = 0, all = 0
  const a = 1 - Math.exp(-2 * Math.PI * 400 / sr)
  for (const v of d) {
    y += a * (v - y)
    low += y * y
    all += v * v
  }
  assert.ok(low / all > 0.7, `${low / all}`)
}
console.log('bodycam overhead footsteps ok')
