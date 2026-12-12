import assert from 'node:assert/strict'
import { RESEARCH_IDS, RESEARCH, newResearch, canResearch, startResearch, addPoints, pointsPerDay, costOf, loadResearch, LEADERS, LEADER_IDS, buildingAllowed, canLead } from './research.ts'
import { BUILDINGS } from './buildings.ts'

assert.equal(RESEARCH_IDS.length, 12)
for (const t of [1, 2, 3]) assert.equal(RESEARCH_IDS.filter((id) => RESEARCH[id].tier === t).length, 4)
assert.equal(costOf('power'), 40); assert.equal(costOf('firearms'), 80); assert.equal(costOf('leader'), 150)

// prerequisites
const s = newResearch()
assert.equal(canResearch(s, 'firearms').ok, false)
assert.equal(startResearch(s, 'antiviral'), false)
assert.ok(startResearch(s, 'power'))
assert.equal(addPoints(s, 39), null)
assert.equal(addPoints(s, 1), 'power')
assert.equal(canResearch(s, 'power').ok, false)
assert.equal(canResearch(s, 'firearms').ok, false) // only 1 of tier 1
startResearch(s, 'gardening'); addPoints(s, 40)
assert.ok(canResearch(s, 'firearms').ok)
assert.equal(canResearch(s, 'turrets').ok, false)
startResearch(s, 'firearms'); addPoints(s, 80)
startResearch(s, 'radionet'); addPoints(s, 80)
assert.ok(canResearch(s, 'turrets').ok)
// switching resets progress
startResearch(s, 'turrets'); addPoints(s, 100); startResearch(s, 'vehicles')
assert.equal(s.points, 0)

// points
assert.equal(pointsPerDay({ researchers: 2, schools: 1, hasBench: true }), 25)
assert.equal(pointsPerDay({ researchers: 2, schools: 1, hasBench: false }), 0)

// save round trip, junk dropped
assert.deepEqual(loadResearch(JSON.parse(JSON.stringify(s))), s)
assert.deepEqual(loadResearch({ done: ['power', 'nope'], current: 'x', points: -3 }), { done: ['power'], current: null, points: 0 })
assert.deepEqual(loadResearch(null), newResearch())

// leaders: each unlocks its two buildings (the second needs the Leader Project), nobody else's
for (const l of LEADER_IDS) {
  const [a, b] = LEADERS[l].buildings
  assert.equal(BUILDINGS[a].needsLeader, l); assert.equal(BUILDINGS[b].needsLeader, l)
  assert.ok(buildingAllowed(a, { leader: l, research: [], power: true }))
  assert.equal(buildingAllowed(b, { leader: l, research: [], power: true }), false)
  assert.ok(buildingAllowed(b, { leader: l, research: ['leader'], power: true }))
  for (const o of LEADER_IDS) if (o !== l) assert.equal(buildingAllowed(a, { leader: o, research: ['leader'], power: true }), false)
  assert.equal(buildingAllowed(a, { leader: null, research: ['leader'], power: true }), false)
}
assert.equal(buildingAllowed('radiomast', { leader: null, research: [], power: false }), false)
assert.ok(buildingAllowed('bunkhouse', { leader: null, research: [], power: false }))
assert.ok(canLead('pillar')); assert.equal(canLead('resident'), false)
console.log('research ok')
import { researchFx, nodeState, daysLeft, RESEARCH_FX } from './research.ts'
{
  const fx0 = researchFx([])
  assert.equal(fx0.streetlights, false); assert.equal(fx0.farmAdd, 0); assert.equal(fx0.gateMul, 1)
  const fx = researchFx(['power', 'gardening', 'betterwalls', 'fortification', 'radionet', 'antiviral', 'turrets', 'vehicles'])
  assert.ok(fx.streetlights && fx.barrier && fx.concrete && fx.radioMast && fx.antiviral && fx.turrets && fx.pickup)
  assert.equal(fx.farmAdd, RESEARCH_FX.gardeningFood); assert.equal(fx.gateMul, RESEARCH_FX.gateMul)
  const s = newResearch()
  assert.equal(nodeState(s, 'power').state, 'open')
  assert.equal(nodeState(s, 'firearms').state, 'locked')
  startResearch(s, 'power'); addPoints(s, 15)
  assert.deepEqual(nodeState(s, 'power'), { state: 'current', points: 15, cost: 40 })
  assert.equal(daysLeft(s, 10), 3); assert.equal(daysLeft(s, 0), Infinity)
  addPoints(s, 25)
  assert.equal(nodeState(s, 'power').state, 'done')
  console.log('research effects ok')
}
