import assert from 'node:assert/strict'
import { ROT, Rot } from './rot.ts'

const NIGHT = 720
// a bite starts the timer; a second bite doesn't restart it; nothing shows at first
{
  const r = new Rot()
  assert.equal(r.on, false); assert.deepEqual(r.signs(), { tint: 0, cough: 0, stamina: 1, health: 1 })
  assert.equal(r.bite(), true); assert.equal(r.on, true); assert.equal(r.p, 0)
  r.night(NIGHT * 0.5, NIGHT); assert.equal(r.bite(), false); assert.ok(r.p > 0)
}
// Last Stand: turns after exactly ROT.nights nights of play; signs come in order and only worsen
{
  const r = new Rot(); r.bite()
  let last = r.signs(), sawTint = -1, sawCough = -1, sawSt = -1, sawHp = -1
  for (let t = 0; t < ROT.nights * NIGHT; t += 10) {
    r.night(10, NIGHT)
    const s = r.signs()
    assert.ok(s.tint >= last.tint && s.stamina <= last.stamina && s.health <= last.health)
    if (s.cough && last.cough) assert.ok(s.cough <= last.cough, 'coughs come closer')
    if (s.tint && sawTint < 0) sawTint = r.p
    if (s.cough && sawCough < 0) sawCough = r.p
    if (s.stamina < 1 && sawSt < 0) sawSt = r.p
    if (s.health < 1 && sawHp < 0) sawHp = r.p
    last = s
  }
  assert.ok(sawTint < sawCough && sawCough < sawSt && sawSt < sawHp, `${sawTint} ${sawCough} ${sawSt} ${sawHp}`)
  assert.equal(r.turned, true)
  assert.deepEqual([last.stamina, last.health], [ROT.staminaMin, ROT.healthMin])
}
// Hold the Line: ROT.rounds rounds
{
  const r = new Rot(); r.bite()
  for (let i = 0; i < ROT.rounds - 1; i++) r.round()
  assert.equal(r.turned, false); r.round(); assert.equal(r.turned, true)
}
// serum cures; the Aid Post treats an early bite only (level 2+, with medicine)
{
  const r = new Rot(); r.bite(); r.night(NIGHT * 0.5, NIGHT)
  assert.equal(r.aidTreats(2, 2, 5), true); assert.equal(r.aidTreats(1, 2, 5), false); assert.equal(r.aidTreats(2, 2, 1), false)
  r.night(NIGHT, NIGHT); assert.equal(r.aidTreats(3, 2, 5), false, 'too far gone')
  assert.equal(r.cure(), true); assert.equal(r.on, false); assert.equal(r.cure(), false)
}
// save
{
  const r = new Rot(); r.load(0.4); assert.equal(r.p, 0.4); r.load(null); assert.equal(r.on, false); r.load(-1); assert.equal(r.on, false); r.load(7); assert.equal(r.p, 1)
}
console.log('rot ok')
