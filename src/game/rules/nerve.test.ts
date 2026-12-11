import assert from 'node:assert/strict'
import { NERVE, settle, drift, jolt, dawnNerve, nerveEffects, nerveWord, loadNerve } from './nerve.ts'

const quiet = { fog: 0, dark: 0, howler: Infinity, health: 1, men: 0, lantern: false }

// it settles at calm with nothing around, lower in fog, dark and near a Howler, higher with men and a lantern
{
  assert.equal(settle(quiet), NERVE.calm)
  const bad = settle({ ...quiet, fog: 1, dark: 1, howler: 5, health: 0.3 })
  assert.ok(bad < NERVE.shaken, `bad ${bad}`)
  assert.ok(settle({ ...quiet, fog: 1, dark: 1, howler: 5, health: 0.3, hold: true }) > bad)
  assert.ok(settle({ ...quiet, men: 10, lantern: true }) === Math.min(100, NERVE.calm + NERVE.man * NERVE.menMax + NERVE.lantern))
  assert.ok(settle({ ...quiet, howler: 100 }) === NERVE.calm)
}

// it drifts toward the target without overshooting
{
  assert.equal(drift(80, 20, 1), 80 - NERVE.drift[0])
  assert.equal(drift(21, 20, 5), 20)
  assert.equal(drift(20, 80, 1), 20 + NERVE.drift[1])
}

// jolts, milder bad ones in Hold the Line, kept in 0..100
{
  assert.equal(jolt(50, 'manDied'), 50 + NERVE.manDied)
  assert.equal(jolt(50, 'manDied', true), 50 + NERVE.manDied * NERVE.holdMild)
  assert.equal(jolt(90, 'rum'), 100)
  assert.equal(jolt(5, 'manDied'), 0)
  assert.equal(jolt(50, 'kill', true), 50 + NERVE.kill)
}

// dawn: meals help, a bed shortage hurts
{
  assert.equal(dawnNerve(false, 0), NERVE.dawn)
  assert.ok(dawnNerve(true, 0) > dawnNerve(false, 0))
  assert.ok(dawnNerve(false, 1) < dawnNerve(false, 0))
}

// effects start below shaken, tremor below panic
{
  assert.deepEqual(nerveEffects(60), { shake: 0, reloadMul: 1, muffle: 0, heart: 0, tremor: 0 })
  const e = nerveEffects(20)
  assert.ok(e.shake > 0 && e.reloadMul > 1 && e.muffle > 0 && e.tremor === 0)
  const z = nerveEffects(0)
  assert.equal(z.reloadMul, NERVE.reload); assert.equal(z.tremor, NERVE.tremor)
  assert.equal(nerveWord(80), ''); assert.equal(nerveWord(30), 'Shaken'); assert.equal(nerveWord(5), 'Panicking')
  assert.equal(loadNerve(-1), NERVE.start); assert.equal(loadNerve('x'), NERVE.start); assert.equal(loadNerve(33), 33)
}
