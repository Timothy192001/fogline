import assert from 'node:assert/strict'
import { MUSIC, LAYERS, MusicMind, approach, nearCount, targets, tempo, type MusicInputs } from './music.ts'

const calmIn = (scene: MusicInputs['scene'], o: Partial<MusicInputs> = {}): MusicInputs => ({ scene, near: 0, fog: 0.011, smallHours: false, boss: false, ...o })
const dt = 1 / 30

/** Run the mind for `sec` s; returns the largest one-frame change of any layer and the stingers heard. */
function run(m: MusicMind, sec: number, i: MusicInputs): { jump: number; stings: string[] } {
  let jump = 0
  const stings: string[] = []
  for (let t = 0; t < sec; t += dt) {
    const before = { ...m.levels }
    const s = m.update(dt, i)
    if (s) stings.push(s)
    for (const k of LAYERS) jump = Math.max(jump, Math.abs(m.levels[k] - before[k]))
  }
  return { jump, stings }
}

const maxStep = Math.max(MUSIC.rate.up, MUSIC.rate.down, MUSIC.rate.bossUp) * dt + 1e-9

// approach: capped both ways, lands exactly on the target
{
  assert.equal(approach(0, 1, 1, 0.2, 0.1), 0.2)
  assert.equal(approach(1, 0, 1, 0.2, 0.1), 0.9)
  assert.equal(approach(0.95, 1, 1, 0.2, 0.1), 1)
  assert.equal(approach(0.05, 0, 1, 0.2, 0.1), 0)
}

// nearCount: close to you or close to the line; heavy ones count more; far ones not at all
{
  const f = -1
  const z = (camDist: number, zz: number, kind = 'shambler', alive = true) => ({ alive, camDist, pos: { z: zz }, kind })
  assert.equal(nearCount([z(5, -40)], f), 1)
  assert.equal(nearCount([z(50, f - 3)], f), 1)
  assert.equal(nearCount([z(50, -60)], f), 0)
  assert.equal(nearCount([z(5, -40, 'shambler', false)], f), 0, 'the dead do not count')
  assert.equal(nearCount([z(5, -5, 'tank')], f), MUSIC.near.heavy)
  assert.equal(nearCount([{ ...z(5, -5), brute: true }], f), MUSIC.near.heavy)
}

// targets: calm in the breaks and on the day screen; tense at round start, more in thick fog and the small hours
{
  const b = targets(calmIn('break'), false, Infinity)
  assert.ok(b.calm > 0.5 && b.fight === 0 && b.boss === 0)
  assert.ok(targets(calmIn('day'), false, Infinity).calm > 0.5)
  const r0 = targets(calmIn('round'), false, 0), rLate = targets(calmIn('round'), false, 100)
  assert.ok(r0.tense > rLate.tense, 'tenser at round start')
  assert.ok(targets(calmIn('round', { fog: 0.02 }), false, 100).tense > rLate.tense, 'thick fog')
  assert.ok(targets(calmIn('round', { smallHours: true }), false, 100).tense > rLate.tense, 'small hours')
  const f = targets(calmIn('round', { near: MUSIC.fight.full }), true, 100)
  assert.equal(f.fight, 1)
  assert.ok(f.calm < rLate.calm)
  const boss = targets(calmIn('round', { boss: true }), false, 100)
  assert.equal(boss.boss, MUSIC.boss.level)
  assert.ok(boss.calm <= rLate.calm)
  for (const s of Object.keys(MUSIC.scenes)) for (const k of LAYERS) {
    const v = targets(calmIn(s as MusicInputs['scene'], { near: 99, fog: 1, smallHours: true, boss: true }), true, 0)[k]
    assert.ok(v >= 0 && v <= 1, `${s} ${k} in 0..1`)
  }
}

// a whole round: title > break > round (start stinger) > many close (fight) > boss > cleared > break (end stinger); never a jump
{
  const m = new MusicMind()
  let r = run(m, 10, calmIn('title'))
  assert.ok(m.levels.calm > 0.5 && r.stings.length === 0)
  r = run(m, 10, calmIn('break'))
  assert.equal(r.stings.length, 0, 'title to break is no round')
  r = run(m, 6, calmIn('round'))
  assert.deepEqual(r.stings, ['start'])
  assert.ok(r.jump <= maxStep, 'no jump at round start')
  assert.ok(m.levels.tense > m.levels.calm, 'tense takes over')
  assert.equal(m.levels.fight, 0)
  r = run(m, 8, calmIn('round', { near: 10 }))
  assert.ok(m.fightOn && m.levels.fight > 0.5, 'drums come in')
  assert.ok(r.jump <= maxStep)
  // hysteresis: dipping just under `on` (but above `off`) keeps it; a short quiet keeps it
  run(m, 10, calmIn('round', { near: MUSIC.fight.on - 0.5 }))
  assert.ok(m.fightOn)
  run(m, MUSIC.fight.holdSec - 1, calmIn('round', { near: 0 }))
  assert.ok(m.fightOn, 'a short lull keeps the drums')
  run(m, 2, calmIn('round', { near: 10 }))
  r = run(m, 10, calmIn('round', { near: 10, boss: true }))
  assert.ok(m.levels.boss > 0.9, 'boss layer up')
  assert.ok(r.jump <= maxStep)
  r = run(m, 20, calmIn('round'))
  assert.ok(!m.fightOn && m.levels.fight < 0.2, 'drums fade out after the lull')
  assert.ok(r.jump <= maxStep)
  r = run(m, 20, calmIn('break'))
  assert.deepEqual(r.stings, ['end'])
  assert.ok(r.jump <= maxStep)
  assert.ok(m.levels.calm > 0.5 && m.levels.boss === 0)
}

// flicker: the threat bouncing around the threshold does not toggle the drums every frame
{
  const m = new MusicMind()
  run(m, 2, calmIn('break'))
  run(m, 5, calmIn('round'))
  let flips = 0, was = m.fightOn
  for (let i = 0; i < 600; i++) {
    m.update(dt, calmIn('round', { near: i % 20 < 10 ? MUSIC.fight.on + 0.5 : MUSIC.fight.off - 0.5 }))
    if (m.fightOn !== was) { flips++; was = m.fightOn }
  }
  assert.ok(flips <= 1, `drums flipped ${flips} times`)
}

// pause in a round: no stinger in or out; quieter, not cut
{
  const m = new MusicMind()
  run(m, 2, calmIn('break'))
  run(m, 10, calmIn('round', { near: 10 }))
  const r = run(m, 3, calmIn('paused'))
  assert.equal(r.stings.length, 0)
  assert.ok(m.levels.tense > 0, 'still playing under the pause menu')
  assert.equal(run(m, 3, calmIn('round', { near: 10 })).stings.length, 0, 'back from pause: no stinger')
  // Last Stand: day > night is a start, night > day an end; stingers are never closer than `gap`
  const n = new MusicMind()
  run(n, 2, calmIn('day'))
  assert.deepEqual(run(n, 1, calmIn('round')).stings, ['start'])
  assert.deepEqual(run(n, 1, calmIn('day')).stings, [], 'too soon after the last one')
  run(n, 5, calmIn('round'))
  assert.deepEqual(run(n, 1, calmIn('day')).stings, ['end'])
  // game over: everything fades to nothing, no stinger
  const o = run(n, 15, calmIn('over'))
  assert.equal(o.stings.length, 0)
  for (const k of LAYERS) assert.equal(n.levels[k], 0)
}

// tempo: faster with more of a fight, slow and heavy with the boss
{
  assert.equal(tempo({ bed: 0, calm: 0, tense: 0, fight: 1, boss: 0 }), MUSIC.tempo.bpm + MUSIC.tempo.fightPlus)
  assert.equal(tempo({ bed: 0, calm: 0, tense: 0, fight: 1, boss: 1 }), MUSIC.tempo.boss)
}
console.log('music ok')
