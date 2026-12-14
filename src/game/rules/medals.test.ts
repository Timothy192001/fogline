import assert from 'node:assert/strict'
import { COSMETICS, DEFAULT_KIT, MEDALS, MEDAL_RULES, SLOTS, newFacts, newMedals, unlockedSet, cleanKit, equip, addRecords } from './medals.ts'

// every medal unlocks something real, and only looks (every unlock is a cosmetic in a known slot)
const ids = new Set<string>()
for (const m of MEDALS) {
  assert.ok(!ids.has(m.id), `medal ${m.id} listed once`); ids.add(m.id)
  assert.ok(m.unlocks.length > 0, `${m.id} unlocks something`)
  for (const u of m.unlocks) assert.ok(COSMETICS[u] && SLOTS.includes(COSMETICS[u].slot), `${m.id} unlocks a known look ${u}`)
  assert.ok(m.feat.length > 0 && m.name.length > 0)
}
// the plan's five feats are all there
for (const id of ['stood_fast', 'despatches', 'relieved', 'dead_eye', 'back_to_mud']) assert.ok(ids.has(id), id)
// every non-starting look can be unlocked by some medal
for (const c of Object.values(COSMETICS)) if (!Object.values(DEFAULT_KIT).includes(c.id)) assert.ok(MEDALS.some((m) => m.unlocks.includes(c.id)), `${c.id} can be earned`)
// starting looks are in their own slots; faces have a model
for (const s of SLOTS) assert.equal(COSMETICS[DEFAULT_KIT[s]].slot, s)
for (const c of Object.values(COSMETICS)) if (c.slot === 'face') assert.match(c.model ?? '', /^models\/(soldier_\d|eb_soldier)\.json$/)

// a fresh game earns nothing
assert.deepEqual(newMedals([], newFacts('hold')), [])
assert.deepEqual(newMedals([], newFacts('stand')), [])

// Hold the Line: 10 clean rounds
const f = newFacts('hold')
f.cleanRounds = MEDAL_RULES.cleanRounds - 1
assert.deepEqual(newMedals([], f).map((m) => m.id), [])
f.cleanRounds = MEDAL_RULES.cleanRounds
assert.deepEqual(newMedals([], f).map((m) => m.id), ['stood_fast'])
// ...earned only once
assert.deepEqual(newMedals(['stood_fast'], f), [])
// clean rounds don't count in Last Stand
const s = newFacts('stand'); s.cleanRounds = 50
assert.deepEqual(newMedals([], s), [])

// head shots, signal, melee boss, twenty rounds, thousand kills
const g = newFacts('hold', MEDAL_RULES.totalKills)
g.heads = MEDAL_RULES.heads; g.signal = true; g.bossMelee = true; g.rounds = MEDAL_RULES.rounds
assert.deepEqual(newMedals([], g).map((m) => m.id).sort(), ['back_to_mud', 'dead_eye', 'despatches', 'thousand', 'twenty'])
// Last Stand: a night, a nest, the win
s.nights = 1
assert.deepEqual(newMedals([], s).map((m) => m.id), ['first_night'])
s.nests = 1; s.won = true
assert.deepEqual(newMedals(['first_night'], s).map((m) => m.id), ['relieved', 'sapper'])

// unlocks
assert.deepEqual([...unlockedSet([])].sort(), Object.values(DEFAULT_KIT).sort())
assert.ok(unlockedSet(['dead_eye']).has('fin_blued'))
assert.ok(!unlockedSet(['dead_eye']).has('helm_mud'))
assert.ok(unlockedSet(['nonsense']).size === 4, 'unknown medals unlock nothing')

// kit: locked, unknown and wrong-slot picks fall back; good ones stay
assert.deepEqual(cleanKit(null, []), DEFAULT_KIT)
assert.deepEqual(cleanKit({ finish: 'fin_blued' }, []), DEFAULT_KIT)
assert.deepEqual(cleanKit({ finish: 'fin_blued' }, ['dead_eye']), { ...DEFAULT_KIT, finish: 'fin_blued' })
assert.deepEqual(cleanKit({ face: 'fin_blued', helmet: 3, title: 'nope' }, ['dead_eye']), DEFAULT_KIT)
// equip
assert.equal(equip(DEFAULT_KIT, 'helm_mud', []), null)
assert.equal(equip(DEFAULT_KIT, 'nope', ['back_to_mud']), null)
assert.deepEqual(equip(DEFAULT_KIT, 'helm_mud', ['back_to_mud']), { ...DEFAULT_KIT, helmet: 'helm_mud' })
assert.deepEqual(equip(DEFAULT_KIT, 'face_hale', []), DEFAULT_KIT, 'a starting look can always be worn')

// records
let r = addRecords({}, { kills: 40, heads: 9, game: true })
assert.deepEqual(r, { games: 1, kills: 40, heads: 9, bestNights: 0, wins: 0, nests: 0 })
r = addRecords(r, { kills: 10, heads: 1, nights: 5, nests: 2 })
r = addRecords(r, { kills: 0, heads: 0, nights: 3, won: true, game: true })
assert.deepEqual(r, { games: 2, kills: 50, heads: 10, bestNights: 5, wins: 1, nests: 2 })
assert.equal(addRecords({ other: 7 }, { kills: 1, heads: 0 }).other, 7, 'other records kept')
assert.equal(addRecords({}, { kills: -5, heads: -1 }).kills, 0)

console.log('medals ok')
