import assert from 'node:assert/strict'
import { seeded } from '../../director/director.ts'
import { radioAnswer, hidingInside, recruit, startingPeople, modelFor, RECRUIT } from './recruits.ts'

const on = { mast: true, power: true, calledToday: false }
assert.equal(radioAnswer(() => 0, { ...on, mast: false }), false)
assert.equal(radioAnswer(() => 0, { ...on, power: false }), false)
assert.equal(radioAnswer(() => 0, { ...on, calledToday: true }), false)
assert.equal(radioAnswer(() => 0.39, on), true)
assert.equal(radioAnswer(() => 0.41, on), false)
// about 40% over many days, 25% for hiding
const r = seeded(3); let n = 0, h = 0
for (let i = 0; i < 4000; i++) { if (radioAnswer(r, on)) n++; if (hidingInside(r, true)) h++ }
assert.ok(Math.abs(n / 4000 - RECRUIT.radioChance) < 0.03)
assert.ok(Math.abs(h / 4000 - RECRUIT.hidingChance) < 0.03)
assert.equal(hidingInside(() => 0, false), false)
// start: you plus one
const people = startingPeople(seeded(1))
assert.equal(people.length, 1 + RECRUIT.startWith)
assert.equal(people[0].name, 'You')
// recruits never share a name while names are free
for (let i = 0; i < 10; i++) recruit(people, seeded(i + 10), 'radio', 'Grocer')
assert.equal(new Set(people.map((p) => p.name)).size, people.length)
assert.match(recruit(people, seeded(99), 'hiding', 'Pharmacy').line, /hiding in the Pharmacy/)
assert.match(recruit(people, seeded(98), 'radio', 'School').line, /answered the radio and waits at the School/)
// the same name always wears the same body
assert.equal(modelFor('Ana'), modelFor('Ana'))
assert.ok(RECRUIT.models.includes(modelFor('Mo')))
console.log('recruits ok')
