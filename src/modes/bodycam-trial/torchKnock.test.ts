import assert from 'node:assert/strict'
import { KNOCK, makeTorch, torchPower } from './torchKnock.ts'
import { registerBodycamModule } from './modules/torchKnock.ts'
import { registerModules, type BodycamContext } from './registry.ts'

const LONGEST_FRAME = 0.075 // the host's clamp in index.ts

for (const roll of [0, 0.5, 1]) {
  // Whatever the frame rate, the first draw after a blow is dark.
  for (const dt of [0, 1 / 120, 1 / 60, 1 / 30, LONGEST_FRAME]) assert.equal(torchPower(dt, roll), KNOCK.out)
  // It breaks twice, then comes back without a jump at the end.
  let breaks = 0, last = 1
  for (let t = 0; t < 1; t += 0.001) {
    const power = torchPower(t, roll)
    assert.ok(power >= KNOCK.out && power <= 1)
    if (power === KNOCK.out && last !== KNOCK.out) breaks++
    last = power
  }
  assert.equal(breaks, 2)
  assert.ok(torchPower(KNOCK.lasts - 0.001, roll) > 0.999)
  assert.equal(torchPower(KNOCK.lasts, roll), 1)
}
assert.equal(torchPower(Infinity, 0), 1)

/** When the lamp went out, under a crowd landing a blow every `every` seconds. */
function outages(every: number, reduced = false) {
  const torch = makeTorch(reduced, () => 0.5), at: number[] = []
  let last = 1, lowest = 1, next = 0
  for (let t = 0; t < 12; t += 1 / 120) {
    if (t >= next) {
      torch.struck()
      next += every
    }
    const power = torch.advance(1 / 120)
    if (power <= 0.1 && last > 0.1) at.push(t)
    last = power
    lowest = Math.min(lowest, power)
  }
  return { at, lowest }
}
for (const every of [0.05, 0.3, 0.76, 1.1, 2]) {
  const { at } = outages(every)
  assert.ok(at.length >= 10)
  for (const from of at) assert.ok(at.filter(t => t >= from && t < from + 1).length <= 3, `blows every ${every}s`)
}
const soft = outages(0.05, true)
assert.equal(soft.at.length, 0)
assert.ok(Math.abs(soft.lowest - (1 - KNOCK.dip)) < 0.01)

// In the mode: only the wearer's own light goes, and only while drawing.
const page = new EventTarget()
Object.assign(globalThis, { window: page })
const lights = [
  { name: 'Body flashlight', intensity: 148 }, { name: 'Flashlight bounce', intensity: 4 },
  { name: 'Bounce off a close body', intensity: 0.4 }, { name: 'Muzzle flash', intensity: 70 },
  { name: 'Wall lamp', intensity: 3 }, { name: 'Partner torch', intensity: 90 },
]
const levels = () => lights.map(o => o.intensity)
const full = levels()
const trial = registerModules({ state: { lights }, reducedMotion: false } as unknown as BodycamContext, '', {
  './modules/torchKnock.ts': { registerBodycamModule },
}, (path, error) => { throw new Error(`${path}: ${error}`) })
trial.init()
const drawn = () => {
  let seen: number[] = []
  trial.update(1 / 60)
  trial.render(() => { seen = levels() })
  assert.deepEqual(levels(), full)
  return seen
}
assert.deepEqual(drawn(), full)
page.dispatchEvent(new Event('bodycam:struck'))
assert.deepEqual(drawn(), full.map((v, i) => i < 3 ? v * KNOCK.out : v))
for (let i = 0; i < 60; i++) drawn()
assert.deepEqual(drawn(), full)

// Leaving mid-stutter puts the lamp back, and stops listening.
page.dispatchEvent(new Event('bodycam:struck'))
trial.update(1.2)
page.dispatchEvent(new Event('bodycam:struck'))
trial.update(1 / 60)
trial.render(() => trial.dispose())
assert.deepEqual(levels(), full)
page.dispatchEvent(new Event('bodycam:struck'))
trial.update(1 / 60)
trial.render(() => assert.deepEqual(levels(), full))
console.log('Bodycam torch knock tests passed')
