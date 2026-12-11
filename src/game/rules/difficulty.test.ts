import assert from 'node:assert/strict'
import { DIFFICULTY, DIFFICULTY_IDS, DEFAULT_DIFFICULTY, setDifficulty, difficulty, toDifficulty } from './difficulty.ts'
import { healthMul, specialsIn, roundMakeup, ROUNDS } from './rounds.ts'
import { squadHitChance, SQUAD } from './squad.ts'
import { Rot, ROT } from './rot.ts'
import { startStock, worthOf, SUPPLIES } from './supplies.ts'

// the table: three levels, names and lines, Hot Sector is the game as tuned (all 1)
assert.deepEqual(DIFFICULTY_IDS, ['quiet', 'hot', 'salient'])
assert.equal(DEFAULT_DIFFICULTY, 'hot')
for (const id of DIFFICULTY_IDS) { const d = DIFFICULTY[id]; assert.equal(d.id, id); assert.ok(d.name && d.line) }
const H = DIFFICULTY.hot
assert.deepEqual([H.zombieHealth, H.specials, H.supplies, H.rot, H.squadAim], [1, 1, 1, 1, 1])
// each step up is harder in every number
const keys = ['zombieHealth', 'specials', 'rot'] as const, easier = ['supplies', 'squadAim'] as const
for (const k of keys) assert.ok(DIFFICULTY.quiet[k] < H[k] && H[k] < DIFFICULTY.salient[k], k)
for (const k of easier) assert.ok(DIFFICULTY.quiet[k] > H[k] && H[k] > DIFFICULTY.salient[k], k)

// unknown ids fall back
assert.equal(toDifficulty('nope'), 'hot'); assert.equal(toDifficulty(3), 'hot'); assert.equal(toDifficulty('salient'), 'salient')
assert.equal(setDifficulty('bad'), 'hot'); assert.equal(difficulty().id, 'hot')

// each level changes the numbers the rules hand out
const at = (id: string) => {
  setDifficulty(id)
  const rot = new Rot(); rot.bite(); rot.round()
  return {
    health: healthMul(10),
    gasbags: specialsIn(20, 'gasbag'),
    hit: squadHitChance(15, 1, false),
    rot: rot.p,
    food: startStock().food,
    worth: worthOf([{ id: 'rifleRounds', n: 10 }]).add.ammo,
  }
}
const q = at('quiet'), h = at('hot'), s = at('salient')
setDifficulty('hot')
assert.ok(Math.abs(h.health - healthMul(10)) < 1e-9)
assert.ok(Math.abs(q.health - h.health * DIFFICULTY.quiet.zombieHealth) < 1e-9)
assert.ok(Math.abs(s.health - h.health * DIFFICULTY.salient.zombieHealth) < 1e-9)
assert.ok(q.gasbags <= h.gasbags && h.gasbags < s.gasbags, `specials ${q.gasbags} ${h.gasbags} ${s.gasbags}`)
assert.ok(q.gasbags >= 1, 'a special that has started still comes on Quiet Sector')
assert.ok(q.hit > h.hit && h.hit > s.hit && q.hit <= SQUAD.maxHit)
assert.ok(Math.abs(h.rot - 1 / ROT.rounds) < 1e-9 && q.rot < h.rot && s.rot > h.rot)
assert.equal(h.food, SUPPLIES.start.food)
assert.ok(q.food > h.food && s.food < h.food)
assert.equal(h.worth, 10)
assert.ok(q.worth > h.worth && s.worth < h.worth)
// a whole round's makeup has more specials on The Salient
const specials = (id: string) => { setDifficulty(id); let r = 1; const k = roundMakeup(25, () => (r = (r * 16807) % 2147483647) / 2147483647); return k.filter((x) => x === 'howler' || x === 'gasbag' || x === 'stalker').length }
assert.ok(specials('salient') > specials('hot') && specials('hot') >= specials('quiet'))
assert.ok(ROUNDS)
setDifficulty('hot')
console.log('difficulty ok')
