// The battle director, the weather and the flares: plain numbers, no three.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  FARTHEST_SHELL, NEAREST_SHELL, TEMPO, WHISTLE_FLIGHTS, createBattle, flareShot, rates, shellSpot, sweep, type BattleEvent,
} from './battle.ts'
import {
  BUDGET, RAIN, concussion, flareAt, flareColour, footing, jolt, puff, rainfall, tier, wind, wrap,
} from './atmosphere.ts'
import { seeded } from '../bodycam-trial/foley.ts'
import { TRENCH, inTrench } from './layout.ts'

// ---------------------------------------------------------------- the director

{
  const battle = createBattle(7)
  const events: (BattleEvent & { t: number })[] = []
  const me = { x: 0.2, z: -2 }
  for (let i = 0; i < 60 * 600; i++) for (const e of battle.step(1 / 60, me)) events.push({ ...e, t: battle.time })
  const count = (k: BattleEvent['kind']) => events.filter(e => e.kind === k).length
  // Ten minutes at the front: something of everything, never a din.
  for (const k of ['incoming', 'blast', 'burst', 'whistle', 'shout', 'flare', 'tempo'] as const) assert.ok(count(k) > 0, `no ${k} in ten minutes`)
  assert.ok(count('blast') < 120, 'shells land too often')
  assert.ok(count('flare') > 15 && count('flare') < 70, `flares: ${count('flare')}`)
  // The tempo changes between lulls, stirs and barrages.
  const tempos = new Set(events.filter(e => e.kind === 'tempo').map(e => (e as { tempo: string }).tempo))
  assert.ok(tempos.has('barrage') && tempos.has('lull'))
  // A grace period, then every shell heard coming lands after its whistle's length, near but never in the trench.
  const first = events.find(e => e.kind === 'incoming')!
  assert.ok(first.t > TEMPO.grace)
  for (const e of events) {
    if (e.kind === 'incoming') {
      const landed = events.find(b => b.kind === 'blast' && b.id === e.id)
      if (!landed) throw new Error('a shell that never landed')
      assert.ok(Math.abs(landed.t - e.t - e.flight) < 0.05)
      assert.equal(e.flight, WHISTLE_FLIGHTS[e.variant])
    }
    if (e.kind === 'blast') {
      assert.ok(!inTrench(e.x, e.z), 'a shell in the trench')
      assert.ok(e.distance >= NEAREST_SHELL - 1e-9, `too close: ${e.distance}`)
    }
  }
  // The first flare goes up early.
  assert.ok(events.find(e => e.kind === 'flare')!.t < TEMPO.firstFlare + 0.1)
  // Same seed, same war.
  const again = createBattle(7)
  const replay: string[] = []
  for (let i = 0; i < 60 * 60; i++) for (const e of again.step(1 / 60, me)) replay.push(e.kind)
  assert.deepEqual(replay, events.filter(e => e.t <= 60 + 1e-9).map(e => e.kind))
  // Forced events happen on the next step, the grace period notwithstanding.
  const demo = createBattle(3)
  demo.step(0.1, me)
  demo.force('shell')
  demo.force('burst')
  const kinds = demo.step(0.1, me).map(e => e.kind)
  assert.ok(kinds.includes('incoming') && kinds.includes('burst'))
  assert.deepEqual(demo.step(0, me), [])
}

{
  const r0 = rates(0), r1 = rates(1)
  for (const k of Object.keys(r0) as (keyof typeof r0)[]) assert.ok(r1[k] > r0[k] && r0[k] > 0)
  assert.deepEqual(rates(Number.NaN), r0)
  const random = seeded(11)
  for (let i = 0; i < 500; i++) {
    const s = shellSpot(random, 1, -10)
    assert.ok(s.x <= -8 || s.x >= 10, 'shells stay off the trench line')
    assert.ok(s.distance >= NEAREST_SHELL && s.distance < FARTHEST_SHELL * 1.4)
    const b = sweep(random, 1, -10)
    assert.ok(b.rounds.length >= 5 && b.distance > 150)
    for (let k = 1; k < b.rounds.length; k++) assert.ok(b.rounds[k].delay > b.rounds[k - 1].delay)
    for (const r of b.rounds) {
      if (r.strike) assert.ok(r.x < -1.1 && r.y > TRENCH.ground && r.y < TRENCH.parapet + 0.05, 'strikes hit the parapet')
      else assert.ok(r.y > TRENCH.parapet, 'misses crack overhead, not through the trench')
    }
    const f = flareShot(random, 1, -10)
    assert.ok(f.apex > 30 && f.burn > 6 && f.climb > 1)
  }
}

// ---------------------------------------------------------------- weather

assert.equal(tier('low'), 'low')
assert.equal(tier('auto'), 'medium')
assert.ok(BUDGET.low.drops < BUDGET.medium.drops && BUDGET.medium.drops < BUDGET.high.drops)
assert.ok(!BUDGET.low.flareShadow && !BUDGET.medium.flareShadow, 'phones never pay for flare shadows')
for (let t = 0; t < 900; t += 3.7) {
  const w = wind(t)
  assert.ok(w.gust >= 0 && w.gust <= 1)
  assert.ok(w.x > 0, 'the wind blows from the enemy side')
  const r = rainfall(t)
  assert.ok(r >= 0.55 - 1e-9 && r <= 1 + 1e-9)
}
// Drops stay in their box round the camera whichever way they and it move.
for (const [seed, travel, centre] of [[0.3, 1e4, 3], [0.9, -77.7, -12], [0, 0, 0]]) {
  const x = wrap(seed, travel, centre, RAIN.box[0])
  assert.ok(x >= centre - RAIN.box[0] / 2 - 1e-6 && x < centre + RAIN.box[0] / 2 + 1e-6)
}
assert.ok(Math.abs(wrap(0.25, 13, 0, 13) - wrap(0.25, 0, 0, 13)) < 1e-9, 'a box length on, a drop is back where it was')

const boards = (x: number) => x > 0 && x < 1
assert.equal(footing(0.5, 0, boards, []), 'boards')
assert.equal(footing(2, 0, boards, []), 'mud')
assert.equal(footing(0.5, 0, boards, [{ x: 0.6, z: 0.1, r: 0.3 }]), 'puddle')

assert.deepEqual(puff(-1, 5), { grow: 0, alpha: 0 })
assert.deepEqual(puff(5, 5), { grow: 0, alpha: 0 })
assert.ok(puff(1.5, 5).alpha > 0.8 && puff(4.9, 5).alpha < 0.05)
assert.ok(puff(4, 5).grow > puff(1, 5).grow)

// ---------------------------------------------------------------- flares

{
  const f = flareShot(seeded(5), 0, 0)
  const start = flareAt(f, 0)
  assert.equal(start.phase, 'climb')
  assert.ok(start.y < 3)
  const top = flareAt(f, f.climb - 1e-3)
  assert.ok(Math.abs(top.y - f.apex) < 0.5)
  // It lights over a third of a second at the top, burns, then sinks.
  assert.ok(flareAt(f, f.climb + 0.05).light < flareAt(f, f.climb + 1).light)
  const lit = flareAt(f, f.climb + 2)
  assert.equal(lit.phase, 'burn')
  assert.ok(lit.light > 0.7 && lit.light < 1.1)
  assert.ok(flareAt(f, f.climb + 6).y < lit.y)
  assert.ok(flareAt(f, f.climb + f.burn - 0.05).light < 0.1, 'gutters out')
  assert.equal(flareAt(f, f.climb + f.burn + 1).phase, 'out')
  assert.equal(flareAt(f, f.climb + f.burn + 1).light, 0)
  assert.ok(flareColour('white')[0] >= flareColour('white')[2])
  assert.ok(flareColour('red')[0] > flareColour('red')[1])
}

// ---------------------------------------------------------------- shells

{
  const near = concussion(22), far = concussion(90)
  assert.ok(near.shake > far.shake && near.muffle > far.muffle)
  assert.ok(near.ring && !far.ring)
  assert.ok(near.earth > 0 && far.earth === 0)
  assert.ok(near.muffle <= 0.85)
  assert.equal(concussion(Number.NaN).earth, 0)
  assert.equal(concussion(30, 0).shake, 0)
  assert.deepEqual(jolt(3, 1, 0), [0, 0, 0])
  assert.deepEqual(jolt(0, 1, 0), [0, 0, 0])
  const kick = jolt(0.03, 0.05, 1)
  assert.ok(kick.some(v => Math.abs(v) > 0.005) && kick.every(v => Math.abs(v) <= 0.05))
  assert.ok(Math.abs(jolt(1.2, 0.05, 1)[0]) < 0.0015, 'the kick rings out')
}

// ---------------------------------------------------------------- words

// Words this mode never uses, in code or text (spelt in pieces so this file passes too).
const banned = new RegExp(`\\b(${['ava' + 'tar', 'be' + 'nd', 'be' + 'nder'].join('|')})s?\\b`, 'i')
const OWN = ['battle.ts', 'atmosphere.ts', 'battleSynth.ts', 'micModel.ts', 'micChain.ts', 'fieldLights.ts', 'battle.test.ts',
  'battleSynth.test.ts', 'modules/audio.ts', 'modules/battle.ts', 'modules/rain.ts', 'modules/smoke.ts', 'modules/flares.ts',
  'modules/shellfall.ts', 'modules/dusk.ts']
for (const file of OWN) {
  assert.ok(!banned.test(readFileSync(new URL(file, import.meta.url).pathname, 'utf8')), `${file} uses a word this mode avoids`)
}

console.log('bodycam trench warfare battle and weather tests passed')
