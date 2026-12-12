import assert from 'node:assert/strict'
import { Morale, MORALE, lasting, moraleEffects, panelRows, type ColonyFacts } from './morale.ts'
import { seeded } from '../../director/director.ts'

const base: ColonyFacts = { watchtower: false, beds: 0, people: 4, hotMeals: false, power: false, pillarLeader: false, hotheads: 0 }
const m = new Morale()
assert.equal(m.value(base), -7 - 8, 'no watchtower, 4 short of beds')
assert.equal(m.value({ ...base, watchtower: true, beds: 4, hotMeals: true, power: true, pillarLeader: true }), 5 + 5 + 5 + 4 + 5)
assert.equal(m.value({ ...base, watchtower: true, beds: 4, hotheads: 2 }), 5 + 5 - 6)
// timed: a death -15 for 3 days, a fight -7 for 1, a held swarm +10 for 2, a rescue +6 for 1
const f = { ...base, watchtower: true, beds: 4 }
m.add('death', 'Ana died'); m.add('swarmHeld'); m.add('fight'); m.add('rescue')
assert.equal(m.value(f), 10 - 15 + 10 - 7 + 6)
m.dayPassed(); assert.equal(m.value(f), 10 - 15 + 10, 'fight and rescue expired after 1 day')
m.dayPassed(); assert.equal(m.value(f), 10 - 15, 'swarm held after 2')
m.dayPassed(); assert.equal(m.value(f), 10, 'death after 3')
assert.equal(m.timed.length, 0)
// clamp
const c = new Morale(); for (let i = 0; i < 20; i++) c.add('death'); assert.equal(c.value(f), -100)
// thresholds: fights below -25 (15%), leaving below -50 (10%), build/upkeep above 25, xp above 50
let fights = 0, leaves = 0
const r = seeded(3)
for (let i = 0; i < 20000; i++) { const e = moraleEffects(-60, r); if (e.fight) fights++; if (e.leave) leaves++ }
assert.ok(Math.abs(fights / 20000 - 0.15) < 0.01 && Math.abs(leaves / 20000 - 0.1) < 0.01)
for (let i = 0; i < 2000; i++) { const e = moraleEffects(-25, r); assert.ok(!e.fight && !e.leave, 'exactly -25 is not below') }
for (let i = 0; i < 2000; i++) assert.ok(!moraleEffects(-40, r).leave)
assert.deepEqual([moraleEffects(26, r).buildMul, moraleEffects(26, r).upkeepMul, moraleEffects(26, r).xpMul], [1.15, 0.9, 1])
assert.equal(moraleEffects(51, r).xpMul, 1.1); assert.equal(moraleEffects(25, r).buildMul, 1)
// the panel
const rows = panelRows(new Morale().list(f).concat([{ label: 'Ana died', value: -15, daysLeft: 2 }]))
assert.deepEqual(rows, ['+5 A watchtower', '+5 A bed for everyone', '-15 Ana died (2 days)'])
assert.equal(lasting(base).length, 2); assert.equal(MORALE.timed.death.days, 3)
console.log('holdfast morale tests passed')
