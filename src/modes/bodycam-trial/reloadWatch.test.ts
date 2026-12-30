import assert from 'node:assert/strict'
import { BEAT } from './reloadBody.ts'
import { ReloadWatch } from './reloadWatch.ts'

const deg = Math.PI / 180
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-10, `${a} vs ${b}`)
const reload = (reloadTime = 1.25) => ({
  weapon: { reloadTime, reloadRemaining: reloadTime },
  player: { down: false },
  dark: false,
  zombies: [
    { alive: false, root: { visible: true } },
    { alive: true, root: { visible: false } },
  ],
})

// A single cone, including pitch. Being close on each axis isn't enough.
for (const angle of [0, 11.999 * deg, 12 * deg, 12.001 * deg,
  Math.acos(Math.cos(9 * deg) ** 2), Math.PI, NaN, undefined]) {
  const state = reload(), watch = new ReloadWatch()
  watch.begin(state, angle)
  const accepted = angle !== undefined && angle <= 12 * deg
  assert.equal(watch.active, accepted)
  state.weapon.reloadRemaining = 0.75
  // A late sweep into perfect alignment cannot acquire a missed watch.
  assert.equal(watch.weight(state, 0), accepted ? 1 : 0)
}

// Track past the capture angle once committed, but never wind the light
// farther than the wrist can turn, even for a large change of heading.
{
  const state = reload(), watch = new ReloadWatch()
  watch.begin(state, 8 * deg)
  state.weapon.reloadRemaining = 0.6
  for (let i = 0; i <= 180; i++) {
    const angle = i * deg
    const weight = watch.weight(state, angle)
    if (i <= 24) assert.equal(weight, 1)
    if (i >= 25 && i <= 31) {
      // Even at full extension, keep the core inside the 1.71 m opening.
      assert.ok(7 * Math.tan(angle * (1 - weight)) < 0.855)
    }
    assert.ok(weight >= 0 && weight <= 1 && angle * weight <= 0.42)
    if (i >= 42) assert.equal(weight, 0)
  }
  assert.equal(watch.weight(state, 5 * deg), 0)
}

// Cancel on the very frame that the threat appears, the wearer falls,
// the recording cuts out, the host interrupts, or the doorway disappears.
for (const interrupt of ['threat', 'fall', 'dark', 'stop', 'door']) {
  const state = reload(), watch = new ReloadWatch()
  watch.begin(state, 0.1)
  state.weapon.reloadRemaining = 0.7
  assert.equal(watch.weight(state, 0.2), 1)
  if (interrupt === 'threat') state.zombies[1].root.visible = true
  if (interrupt === 'fall') state.player.down = true
  if (interrupt === 'dark') state.dark = true
  if (interrupt === 'stop') state.weapon.reloadRemaining = 0
  const angle = interrupt === 'door' ? undefined : 0.2
  assert.equal(watch.weight(state, angle), 0)
  assert.equal(watch.active, false)
  const next = reload()
  assert.equal(watch.weight(next, 0.1), 0)
  watch.begin(state, angle)
  assert.equal(watch.active, false)
  watch.begin(next, 0.1)
  assert.equal(watch.active, true)
  assert.equal(watch.weight(next, 0.1), 0)
}

function sample(hz: number, duration: number) {
  const state = reload(duration), watch = new ReloadWatch()
  watch.begin(state, 0.1)
  const weights: number[] = []
  for (let i = 0; i <= Math.ceil(duration * hz); i++) {
    state.weapon.reloadRemaining = Math.max(0, duration - i / hz)
    const w = watch.weight(state, 0.3)
    const phase = i / hz / duration
    if (phase >= BEAT.catch && phase <= BEAT.slide) near(w, 1)
    if (phase > BEAT.slide) assert.ok(w <= weights[i - 1])
    weights.push(w)
  }
  assert.equal(weights[0], 0)
  assert.equal(weights.at(-1), 0)
  assert.equal(watch.active, false)
  return weights
}

// Compare the entire release curve at common instants, including a reload
// that ends between ticks. A single long frame must land on the same curve.
for (const duration of [1.25, 1.6]) {
  const slow = sample(30, duration), fast = sample(60, duration)
  slow.forEach((w, i) => near(w, fast[2 * i] ?? 0))
  const state = reload(duration), watch = new ReloadWatch()
  watch.begin(state, 0.1)
  state.weapon.reloadRemaining = duration * (1 - BEAT.slide) / 2
  near(watch.weight(state, 0.3), 0.5)
}
