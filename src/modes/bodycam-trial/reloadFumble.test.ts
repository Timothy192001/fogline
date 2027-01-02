import assert from 'node:assert/strict'
import { reloadCues } from './foley.ts'
import { DROP } from './magazineDrop.ts'
import { FUMBLE, findWell, fumble, shake, steady, well } from './reloadFumble.ts'
import { reloadEvents } from './weaponAnim.ts'

const TIME = 1.25

/** Runs a whole reload the way the host does, with blows landing at `hits` seconds. */
function run(ammo: number, hits: number[], fps = 60) {
  const w = { ammo, reloadTime: TIME, reloadRemaining: TIME }, f = steady(), dt = 1 / fps
  const cues: string[] = [], beats: string[] = [], us: number[] = []
  let last = 0, time = 0, caught = 0
  const blows = [...hits]
  while (w.reloadRemaining > 0) {
    assert.ok(time < 5, 'the reload always ends')
    time += dt
    w.reloadRemaining = Math.max(0, w.reloadRemaining - dt)
    const step = fumble(f, w, dt)
    w.reloadRemaining = step.remaining
    if (step.caught) caught++
    const u = 1 - w.reloadRemaining / TIME
    assert.ok(u >= 0 && u <= 1)
    cues.push(...reloadCues(last, u, ammo === 0))
    beats.push(...reloadEvents(last, u, ammo === 0))
    us.push(last = u)
    while (blows.length && blows[0] <= time) {
      blows.shift()
      shake(f, w)
    }
  }
  return { time, cues, beats, us, caught }
}

for (const ammo of [0, 5]) {
  const { below, lip, seat } = well(ammo === 0)
  assert.ok(below < lip && lip < seat)
  const clean = run(ammo, [])
  assert.equal(clean.caught, 0)
  assert.ok(Math.abs(clean.time - TIME) < 0.02, 'an untouched reload keeps its time')
  assert.ok(clean.us.every((u, i) => !i || u > clean.us[i - 1]))

  const cost = FUMBLE.slip + FUMBLE.hunt + (lip - below) * TIME
  for (const fps of [20, 60, 144]) {
    // While reaching for the pouch, and with the magazine at the well.
    for (const at of [0.05, 0.3, lip * TIME - 0.05]) {
      const hit = run(ammo, [at], fps)
      assert.equal(hit.caught, 1)
      assert.ok(Math.abs(hit.time - TIME - cost) < 2.1 / fps, `${ammo} rounds at ${fps}: ${hit.time}`)
      // Every sound and beat of the reload still comes once, in order.
      assert.deepEqual(hit.cues, clean.cues)
      assert.deepEqual(hit.beats, clean.beats)
      const slipped = hit.us.slice(hit.us.findIndex((u, i) => i > 0 && u < hit.us[i - 1]))
      assert.ok(Math.min(...slipped) < lip - 0.03, 'the magazine visibly falls back')
      assert.ok(Math.min(...slipped) >= below - 1e-9 && below > DROP.release)
    }
    // Blow after blow costs no more than one.
    const mobbed = run(ammo, Array.from({ length: 60 }, (_, i) => i * 0.05), fps)
    assert.equal(mobbed.caught, 1)
    assert.ok(mobbed.time < TIME + 0.5)
  }
  // Once it is home there is nothing left to drop.
  assert.equal(run(ammo, [seat * TIME + 0.02]).caught, 0)
}

// Caught between the lip and home: it slips from where it is, without a jump.
{
  const { lip, seat } = well(false)
  const { us, caught } = run(5, [(lip + 0.04) * TIME], 144)
  assert.equal(caught, 1)
  assert.ok(Math.max(...us.slice(0, us.findIndex((u, i) => i > 0 && u < us[i - 1]))) < seat)
  us.forEach((u, i) => assert.ok(!i || Math.abs(u - us[i - 1]) < 0.02, 'no jump'))
}

// A blow with no reload under way is not saved up for the next one.
{
  const f = steady()
  shake(f, { ammo: 5, reloadTime: TIME, reloadRemaining: 0 })
  assert.equal(f.state, 'steady')
}
// The pistol comes up smoothly, is up while the hand hunts, and is back in the
// reload's own pose by the time the magazine is home.
{
  const { slip, hunt, home } = FUMBLE
  const size = (age: number, calm = false) => Math.max(...Object.values(findWell(age, calm)).map(Math.abs))
  assert.equal(size(-1), 0)
  assert.equal(size(0), 0)
  assert.equal(size(slip + hunt + home), 0)
  assert.ok(findWell(slip + hunt / 2, false).y > 0.05)
  for (const empty of [true, false]) {
    const { below, seat } = well(empty)
    assert.ok(home <= (seat - below) * TIME + 0.05)
  }
  for (let t = 0; t < 0.6; t += 0.001) {
    assert.ok(size(t, true) <= 0.4 * size(slip + hunt / 2), 'gentler with reduced motion')
    const a = findWell(t, false), b = findWell(t + 0.001, false)
    for (const k of Object.keys(a) as (keyof typeof a)[]) assert.ok(Math.abs(a[k] - b[k]) < 0.012, k)
  }
}
console.log('bodycam reload fumble tests passed')
