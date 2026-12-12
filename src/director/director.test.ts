import assert from 'node:assert/strict'
import { Director, DIRECTOR, BossDeck, seeded, type DirectorInput, type DirectorOutput } from './director.ts'

const step = (d: Director, o: Partial<DirectorInput> = {}): DirectorOutput =>
  d.update({ dt: 0.1, intensity: 0, zombieNear: false, progressM: null, maxAlive: 24, ...o })

// a full cycle with a fake clock
{
  const d = new Director(3)
  assert.equal(d.state, 'BUILD_UP')
  step(d, { intensity: 80 }); assert.equal(d.state, 'SUSTAIN')
  let sustain = 0
  while (d.state === 'SUSTAIN') { step(d, { intensity: 80 }); sustain += 0.1 }
  assert.ok(sustain >= 3 - 0.11 && sustain <= 5 + 0.11, `sustain ${sustain}`)
  assert.equal(d.state, 'FADE')
  for (let k = 0; k < 50; k++) step(d, { intensity: 30, zombieNear: true })
  assert.equal(d.state, 'FADE', 'a zombie within 10 m holds FADE')
  step(d, { intensity: 40 }); assert.equal(d.state, 'FADE', 'intensity still >= 35')
  step(d, { intensity: 30 }); assert.equal(d.state, 'RELAX')
  let relax = 0, mobs = 0
  while (d.state === 'RELAX') { const o = step(d, { intensity: 0 }); relax += 0.1; mobs += o.mobNow; if (o.state === 'RELAX') { assert.equal(o.spawnMul, 0.1); assert.equal(o.specialNow, null); assert.equal(o.wanderCapPerMin, 2) } }
  assert.ok(relax >= 30 - 0.11 && relax <= 45 + 0.11, `relax ${relax}`)
  assert.equal(mobs, 0, 'no mob in RELAX')
  assert.equal(d.state, 'BUILD_UP')
}
// relax many times: 30-45 s, sustain 3-5 s
for (let s = 1; s < 40; s++) {
  const d = new Director(s)
  step(d, { intensity: 90 }); const sus = d.stateLeft; assert.ok(sus >= 3 && sus <= 5)
  d.calmBefore(0); // reset helper not used here
}
// progress ends RELAX early
{
  const d = new Director(5)
  step(d, { intensity: 90, progressM: 0 }); while (d.state !== 'FADE') step(d, { intensity: 90, progressM: 0 })
  step(d, { intensity: 0, progressM: 10 }); assert.equal(d.state, 'RELAX')
  step(d, { progressM: 30 }); assert.equal(d.state, 'RELAX')
  step(d, { progressM: 50.5 }); assert.equal(d.state, 'BUILD_UP', '40 m of progress ends the rest')
}
// mobs on their 90-180 s timer, size 10-18 capped by the mode, none in FADE or RELAX
{
  const d = new Director(9)
  const times: number[] = []; let t = 0
  for (let k = 0; k < 20000; k++) { t += 0.1; const o = step(d, { maxAlive: 14 }); if (o.mobNow) { times.push(t); assert.ok(o.mobNow >= 10 && o.mobNow <= 14); assert.equal(o.mobBehind, Math.round(o.mobNow * 0.75)) } }
  for (let k = 1; k < times.length; k++) { const g = times[k] - times[k - 1]; assert.ok(g >= 90 - 0.2 && g <= 180 + 0.2, `gap ${g}`) }
  assert.ok(times.length >= 10)
}
// Gasbag forces a mob now (even in RELAX) and resets the timer
{
  const d = new Director(11)
  d.calmBefore(40)
  d.mobIn = 5
  d.forceMob()
  const o = step(d); assert.ok(o.mobNow >= 10 && o.mobNow <= 18, 'forced mob'); assert.ok(d.mobIn >= 89, 'timer reset')
}
// Calm Before: relax, then a mob of the biggest size
{
  const d = new Director(12)
  d.calmBefore(120)
  let t = 0, mob = 0
  while (!mob && t < 200) { const o = step(d, { maxAlive: 30 }); t += 0.1; mob = o.mobNow }
  assert.ok(t >= 119.9 && t < 121, `calm lasted ${t}`); assert.equal(mob, DIRECTOR.phoneMobCap)
}
// specials only in full threat, each on its own timer
{
  const d = new Director(13)
  let n = 0; for (let k = 0; k < 6000; k++) { const o = step(d); if (o.specialNow) n++ }
  assert.ok(n >= 10, `specials ${n}`)
  const r = new Director(14); r.calmBefore(1e9)
  for (let k = 0; k < 6000; k++) assert.equal(step(r).specialNow, null)
}
// bosses: not paused by pacing; every 120 m or every 240 s
{
  const d = new Director(15); d.calmBefore(1e9)
  let bosses = 0, draws = 0, t = 0
  for (let k = 0; k < 24000; k++) { t += 0.1; const o = step(d); if (o.bossNow) bosses++ }
  draws = Math.floor(t / 240)
  assert.ok(bosses > 0 && bosses <= draws, 'bosses come even while relaxing')
  const p = new Director(16); let pb = 0, m = 0
  for (let k = 0; k < 1000; k++) { m += 1.2; const o = step(p, { progressM: m }); if (o.bossNow) pb++ }
  assert.ok(pb >= 4 && pb <= 10, `progress bosses ${pb}`)
}
// the boss deck never deals the same boss twice in a row over 1000 draws
for (const seed of [1, 2, 3, 99]) {
  const deck = new BossDeck(DIRECTOR.bossDeck, seeded(seed))
  let prev = ''; const count: Record<string, number> = {}
  for (let k = 0; k < 1000; k++) { const c = deck.draw(); if (c !== 'none') assert.notEqual(c, prev, `repeat ${c} at ${k}`); prev = c; count[c] = (count[c] ?? 0) + 1 }
  assert.ok(count.brute > count.mudborn, 'two brutes per mudborn in the deck')
}
// same seed, same timeline
const line = (seed: number) => { const d = new Director(seed); const out: string[] = []; for (let k = 0; k < 30000; k++) { const o = step(d, { intensity: (k % 900) / 9, zombieNear: k % 300 < 20 }); if (o.mobNow || o.specialNow || o.bossNow) out.push(`${k}:${o.mobNow}:${o.specialNow}:${o.bossNow}`) } return out.join(',') }
assert.equal(line(42), line(42)); assert.notEqual(line(42), line(43))
// pacing, not difficulty: outputs carry no health or damage
assert.deepEqual(Object.keys(step(new Director(1))).sort(), ['bossNow', 'mobBehind', 'mobNow', 'musicLayer', 'spawnMul', 'specialNow', 'state', 'wanderCapPerMin'])
console.log('director pacing tests passed')
