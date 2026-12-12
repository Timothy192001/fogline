import assert from 'node:assert/strict'
import { rollSurvivor, gainStanding, standingFor, survivorEffects, traitMorale, loadSurvivors, STANDING, MODERN_TRAIT_IDS, type Survivor } from './people.ts'
import { seeded } from '../../director/director.ts'

const r = seeded(4)
const s = rollSurvivor(r)
assert.equal(s.standing, 'stray'); assert.equal(s.job, 'idle'); assert.equal(s.traits.length, 2); assert.equal(s.modern.length, 1)
// names not reused while any are free
const team: Survivor[] = []; for (let i = 0; i < 20; i++) team.push(rollSurvivor(r, team.map((x) => x.name)))
assert.equal(new Set(team.map((x) => x.name)).size, 20)
// standing thresholds
assert.equal(standingFor(0), 'stray'); assert.equal(standingFor(99), 'stray'); assert.equal(standingFor(100), 'resident'); assert.equal(standingFor(299), 'resident'); assert.equal(standingFor(300), 'pillar')
const g = rollSurvivor(seeded(1))
assert.equal(gainStanding(g, STANDING.xp.kill * 50), false)
assert.equal(gainStanding(g, STANDING.xp.rucksack * 5), true, 'kills + rucksacks reach Resident'); assert.equal(g.standing, 'resident')
assert.equal(g.perk, undefined)
assert.equal(gainStanding(g, STANDING.xp.mission * 8), true); assert.equal(g.standing, 'pillar'); assert.ok(g.perk, 'a Pillar gets a perk')
assert.equal(gainStanding(g, 1000), false, 'no higher standing')
// trait effects
const w = (m: Survivor['modern']): Survivor => ({ ...rollSurvivor(seeded(9)), modern: m })
assert.equal(survivorEffects(w(['mechanic'])).buildMul, 1.25); assert.equal(survivorEffects(w(['nurse'])).healMul, 1.3)
assert.equal(survivorEffects(w(['farmer'])).farmAdd, 1); assert.equal(survivorEffects(w(['lookout'])).watchMul, 1.15)
assert.equal(survivorEffects(w(['sprinter'])).runMul, 1.1); assert.equal(survivorEffects(w(['hothead'])).meleeMul, 1.1)
assert.equal(survivorEffects(w(['hoarder'])).scavengeMul, 1.1); assert.equal(survivorEffects(w([])).buildMul, 1)
assert.equal(traitMorale([w(['hothead']), w(['hothead'])], { bedsShort: 0, supplyDays: 5 }), -6)
assert.equal(traitMorale([w(['heavySleeper'])], { bedsShort: 1, supplyDays: 5 }), -1)
assert.equal(traitMorale([{ ...w(['heavySleeper']), home: 'Bunkhouse' }], { bedsShort: 1, supplyDays: 5 }), 0)
assert.equal(traitMorale([w(['hoarder'])], { bedsShort: 0, supplyDays: 1 }), -2)
assert.equal(MODERN_TRAIT_IDS.length, 8)
// save / load round trip and junk
const back = loadSurvivors(JSON.parse(JSON.stringify([g, ...team.slice(0, 3)])))
assert.deepEqual(back[0], g)
assert.equal(back.length, 4)
assert.deepEqual(loadSurvivors('x'), [])
const junk = loadSurvivors([{ name: 5, job: 'pilot', standingXp: 'lots', morale: 900, modern: ['wizard', 'nurse'], perk: 'tough' }])[0]!
assert.equal(junk.job, 'idle'); assert.equal(junk.standing, 'stray'); assert.equal(junk.morale, 100); assert.deepEqual(junk.modern, ['nurse']); assert.equal(junk.perk, undefined)
console.log('holdfast people tests passed')
