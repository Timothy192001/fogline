import assert from 'node:assert/strict'
import { CONTROL_FADE, controlFade, dimControl } from './controlFade.ts'

const { settle, rest, opacity } = CONTROL_FADE

for (const dt of [1 / 144, 1 / 30, 0.075]) {
  const run = (step: ReturnType<typeof controlFade>, seconds: number, playing: boolean) => {
    let dim = false
    for (let t = 0; t < seconds - 1e-9; t += dt) dim = step(dt, playing)
    return dim
  }
  const step = controlFade()
  assert.equal(run(step, 20, false), false, 'untouched controls stay up')
  assert.equal(run(step, settle - 2 * dt, true), false, 'a new player sees them first')
  assert.equal(run(step, 3 * dt, true), true, 'then they leave the shot')
  assert.equal(run(step, rest - 2 * dt, false), true, 'a gap between taps is still play')
  assert.equal(run(step, dt, true), true)
  assert.equal(run(step, rest + 2 * dt, false), false, 'a pause brings them back')
  assert.equal(run(step, settle - 2 * dt, true), false, 'and the next spell starts afresh')
}

// One stray tap is not a spell of play that hides the way out for good.
const tap = controlFade()
tap(0.016, true)
let last = true
for (let t = 0; t < rest + 0.1; t += 0.016) last = tap(0.016, false)
assert.equal(last, false)

function fake(states: string[]) {
  return {
    style: { opacity: '', transition: '' },
    matches: (query: string) => query.split(', ').some(q => states.includes(q)),
  } as unknown as HTMLElement
}
const plain = fake([])
dimControl(plain, true, true)
assert.equal(plain.style.opacity, String(opacity))
dimControl(plain, false, true)
assert.equal(plain.style.opacity, '1')
const pointed = fake([':hover'])
dimControl(pointed, true, true)
assert.equal(pointed.style.opacity, '1', 'pointing at a control shows it')
dimControl(pointed, true, false)
assert.equal(pointed.style.opacity, String(opacity), 'a touch leaves :hover stuck')
const focused = fake([':focus-visible'])
dimControl(focused, true, false)
assert.equal(focused.style.opacity, '1', 'keyboard focus shows it')
assert.ok(opacity >= 0.3, 'the way out must stay findable')
