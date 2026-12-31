import assert from 'node:assert/strict'
import { atStep, clearLine, CRATERS, ENEMY_LINE, fieldHeight, LANES, wireGap } from './battlefield.ts'
import { chest, Engagement, firstHit, orderFor, type Action, type Man } from './infantry.ts'
import { TRENCH } from './layout.ts'

const p = { x: 0, z: 1.8, y: 0, speed: 0, yaw: Math.PI / 2 }
const raised = { ...p, y: TRENCH.stepHeight + TRENCH.chest }
const target = { x: -9, z: p.z, y: fieldHeight(-9, p.z) + 1.33 }
assert.ok(atStep(p.x, p.z, p.yaw))
assert.ok(!atStep(p.x, -10, p.yaw))
assert.ok(!atStep(p.x, p.z, 0))
assert.ok(!clearLine({ ...raised, y: TRENCH.chest }, target))
assert.ok(clearLine(raised, target))
assert.ok(!clearLine(raised, { ...target, y: target.y - 0.56 }))
for (const { x, z } of CRATERS) assert.ok(fieldHeight(x, z) < fieldHeight(x + 1.85, z) - 0.8)
for (const { z } of LANES) assert.ok(wireGap(z))
assert.ok(fieldHeight(ENEMY_LINE, 0) < 1.2)

function exercise(lite: boolean) {
  const events: Action[] = []
  const section = new Engagement(lite, () => 0.67, e => events.push(e))
  const allies = section.men.filter(m => m.role === 'squad')
  const runners = section.men.filter(m => m.role === 'assault')
  const rush = new Set<number>(), cover = new Map<Man, Set<number>>()
  let covering = false, reload = false, crouch = false
  const fire = new Set<string>()
  const tick = () => {
    section.step(0.05, p)
    for (const e of events.splice(0)) {
      if (e.type !== 'shot') continue
      fire.add(e.man.role)
      assert.notEqual(e.man.stage, 'rush')
      if (e.man.role === 'support') {
        assert.equal(e.man.x, ENEMY_LINE)
        if (runners.some(m => m.stage === 'rush')) covering = true
      }
    }
    for (const m of section.men) {
      assert.ok(m.rounds >= 0 && m.rounds <= 5)
      assert.ok(Number.isFinite(m.x + m.y + m.z + m.yaw))
      if (m.reload > 0) reload = true
      if (m.stage === 'cover' && m.duck > 0.9) crouch = true
    }
  }
  for (let i = 0; i < 800; i++) {
    tick()
    for (const m of runners) {
      if (m.stage === 'rush' && m.leg === 1 && !cover.has(m)) {
        rush.add(i)
        cover.set(m, new Set())
      }
      if (m.stage === 'cover') cover.get(m)!.add(m.leg)
    }
  }
  assert.equal(rush.size, runners.length)
  assert.equal(new Set(runners.map(m => m.z)).size, runners.length)
  for (const m of runners) {
    assert.deepEqual([...cover.get(m)!], [1, 2])
    assert.equal(m.stage, 'wire')
  }
  assert.ok(covering && reload && crouch)
  assert.equal(fire.size, 3)
  assert.ok(allies.every(m => m.stage === 'line' && m.y === TRENCH.stepHeight))
  section.command('advance', p)
  assert.equal(events[0].type, 'call')
  for (let i = 0; i < 160; i++) tick()
  assert.ok(allies.every(m => m.stage === 'cover' && m.x < -8 && m.y === fieldHeight(m.x, m.z)))
  section.command('hold', p)
  for (let i = 0; i < 160; i++) tick()
  assert.ok(allies.every(m => m.stage === 'line' && m.y === TRENCH.stepHeight))
  section.command('advance', p)
  for (let i = 0; i < 27; i++) tick()
  section.command('hold', p)
  for (let i = 0; i < 120; i++) tick()
  assert.ok(allies.every(m => m.stage === 'line'))
}
exercise(true)
exercise(false)

const sim = new Engagement(true, () => 0.8, () => {})
const a = sim.men[0], b = sim.men[1]
const unit = { x: 0, y: 0, z: -1 }
const origin = { ...chest(a), z: 2 }
assert.equal(firstHit([b, a], origin, unit, 20)?.man, a)
assert.equal(firstHit([a], origin, unit, 1), undefined)
assert.equal(firstHit([a], { ...a, y: 5 }, { x: 0, y: -1, z: 0 }, 10)?.man, a)
assert.equal(firstHit([a], { ...a, y: 0 }, { x: 0, y: 1, z: 0 }, 10)?.man, a)
assert.equal(firstHit([a], origin, { ...unit, z: 1 }, 20), undefined)
assert.equal(firstHit([a], { ...origin, y: 5 }, unit, 20), undefined)
sim.hurt(a, 60)
assert.ok(a.flinch > 0)
sim.hurt(a, 60)
assert.equal(firstHit([b, a], origin, unit, 20)?.man, b)
for (let i = 0; i < 520; i++) sim.step(0.05, { ...p, yaw: 0 })
assert.equal(a.hp, 100)
assert.equal(a.stage, 'line')

let strikes = 0
const danger = new Engagement(true, () => 0, e => { if (e.type === 'struck') strikes++ })
for (let i = 0; i < 100; i++) danger.step(0.05, { ...p, yaw: 0 })
assert.equal(strikes, 0)
for (let i = 0; i < 300 && !danger.down; i++) danger.step(0.05, p)
assert.ok(danger.down > 0 && strikes === 2)
for (let i = 0; i < 100; i++) danger.step(0.05, { ...p, yaw: 0 })
assert.equal(danger.down, 0)
assert.ok(danger.lift < 0.01)
// Orders never steal the grenade key, and a rebound key keeps only its action.
const unbound = () => false
assert.equal(orderFor('KeyH', unbound), 'hold')
assert.equal(orderFor('KeyY', unbound), 'advance')
assert.equal(orderFor('KeyG', unbound), undefined)
assert.equal(orderFor('KeyY', code => code === 'KeyY'), undefined)
assert.equal(orderFor('KeyH', code => code === 'KeyY'), 'hold')
console.log('Bodycam Trench Warfare infantry tests passed')
