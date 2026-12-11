import assert from 'node:assert/strict'
import { newSkills } from './skills.ts'
import { PEOPLE, TRAITS, TRAIT_IDS, rollPerson, rollSquad, manEffects, sectionEffects, nerveHit, newManDue, loadPeople, swapWith, nextMan, type Person } from './people.ts'

// a seeded random source
function seeded(s: number): () => number { return () => ((s = (s * 16807) % 2147483647) / 2147483647) }

// a squad of 24: different names, two different traits each, never Steady and Jumpy together
{
  const sq = rollSquad(24, seeded(7))
  assert.equal(sq.length, 24)
  assert.equal(new Set(sq.map((p) => p.name)).size, 24)
  for (const p of sq) {
    assert.equal(p.traits.length, 2); assert.notEqual(p.traits[0], p.traits[1])
    assert.ok(!(p.traits.includes('steady') && p.traits.includes('jumpy')))
  }
  // over many squads every trait turns up
  const seen = new Set<string>(); const r = seeded(3)
  for (let i = 0; i < 20; i++) for (const p of rollSquad(24, r)) p.traits.forEach((t) => seen.add(t))
  assert.equal(seen.size, TRAIT_IDS.length)
  for (const t of TRAIT_IDS) assert.ok(TRAITS[t].does.length > 5)
}
// traits change numbers
{
  const sharp: Person = { name: 'A', traits: ['sharp', 'strong'], nerve: 75, skills: newSkills() }
  const plain: Person = { name: 'B', traits: ['cook', 'miner'], nerve: 75, skills: newSkills() }
  assert.equal(manEffects(sharp).hitMul, PEOPLE.sharpHit); assert.equal(manEffects(plain).hitMul, 1)
  assert.equal(manEffects(sharp).hurtMul, PEOPLE.strongHurt)
  assert.equal(manEffects({ name: 'C', traits: ['jumpy', 'cook'], nerve: 75, skills: newSkills() }).badMul, PEOPLE.jumpyMul)
  assert.equal(manEffects({ name: 'D', traits: ['steady', 'cook'], nerve: 75, skills: newSkills() }).badMul, PEOPLE.steadyMul)
  assert.equal(manEffects({ name: 'E', traits: ['drinker', 'cook'], nerve: 75, skills: newSkills() }).dusk, PEOPLE.drinkerNerve)
  const s = sectionEffects([sharp, plain, { name: 'F', traits: ['medic', 'drinker'], nerve: 75, skills: newSkills() }])
  assert.ok(Math.abs(s.foodMul - PEOPLE.cookFood * PEOPLE.drinkerFood) < 1e-9)
  assert.equal(s.upkeepMul, PEOPLE.minerUpkeep); assert.equal(s.healAdd, PEOPLE.medicHeal)
  assert.deepEqual(sectionEffects([sharp]), { foodMul: 1, upkeepMul: 1, healAdd: 0 })
  assert.equal(nerveHit(80), 1); assert.equal(nerveHit(20), PEOPLE.shakenHit)
}
// new men only every few nights, and only if someone's been lost
assert.equal(newManDue(PEOPLE.newEvery, 0), false)
assert.equal(newManDue(PEOPLE.newEvery, 2), true)
assert.equal(newManDue(PEOPLE.newEvery + 1, 2), false)
// a new man doesn't reuse a name
{ const p = rollPerson(seeded(5), PEOPLE.names.slice(0, PEOPLE.names.length - 1)); assert.equal(p.name, PEOPLE.names[PEOPLE.names.length - 1]) }
// loading
assert.deepEqual(loadPeople('x'), [])
assert.deepEqual(loadPeople([{ name: 'Hale', traits: ['sharp', 'nope', 'strong'], nerve: 300 }, null]), [{ name: 'Hale', traits: ['sharp', 'strong'], nerve: 100, skills: newSkills() }, { name: 'Private', traits: [], nerve: 75, skills: newSkills() }])
console.log('people ok')
// Step 77: swapping places and taking over
{
  const line: Person[] = [{ name: 'A', traits: ['sharp', 'cook'], nerve: 60, skills: newSkills() }, { name: 'B', traits: ['medic', 'strong'], nerve: 70, skills: newSkills() }]
  const me: Person = { name: 'Me', traits: ['steady', 'miner'], nerve: 80, skills: { ...newSkills(), marks: 50 } }
  const r = swapWith(line, 1, me)
  assert.equal(r.me.name, 'B'); assert.equal(r.people[1]!.name, 'Me'); assert.equal(r.people[1]!.skills.marks, 50)
  assert.equal(line[1]!.name, 'B', 'the old line is left as it was')
  assert.deepEqual(swapWith(line, 5, me), { people: line, me })
}
assert.equal(nextMan([Infinity, 12, 3, Infinity]), 2)
assert.equal(nextMan([Infinity, Infinity]), -1)
console.log('people takeover ok')
