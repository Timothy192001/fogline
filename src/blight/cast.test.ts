import assert from 'node:assert/strict'
import fs from 'node:fs'
import { CAST, castByRole, castFiles } from './cast.ts'

// every cast member has a recipe with the same id, a known role, and no two share an id
assert.equal(new Set(CAST.map((c) => c.id)).size, CAST.length)
assert.equal(castByRole('player').length, 2)
assert.equal(castByRole('watch').length, 8)
assert.equal(castByRole('survivor').length, 6)
assert.equal(castByRole('dead').length, 8)
const looks = new Set<string>()
for (const c of CAST) {
  assert.ok(c.id.startsWith(c.role + '_'), c.id)
  const r = JSON.parse(fs.readFileSync(`recipes/blight/${c.id}.json`, 'utf8'))
  assert.equal(r.id, c.id); assert.equal(r.style, 'blight')
  const m = r.makehuman, b = r.blight
  for (const k of ['age', 'muscle', 'weight', 'height', 'skin', 'hair', 'hair_color', 'eyebrows']) assert.ok(m[k] !== undefined, `${c.id} ${k}`)
  assert.ok(Array.isArray(b.scars) && b.teeth && Array.isArray(b.teeth.missing), `${c.id} scars/teeth`)
  // no two people alike: skin + hair + hair colour + build + cloth differ
  const look = [m.skin, m.hair, m.hair_color, m.age, m.weight, b.cloth].join('|')
  assert.ok(!looks.has(look), `${c.id} looks like someone else`); looks.add(look)
  // and the model was built
  assert.ok(fs.existsSync(`public/blight/models/${c.id}.json`), `${c.id} not built`)
}
// Step 29: which set each tier loads, and every set file exists
assert.deepEqual(castFiles('player_man', 'ultra'), ['player_man.ultra.json', 'player_man.high.json', 'player_man.json'])
assert.deepEqual(castFiles('watch_captain', 'ultra'), ['watch_captain.high.json', 'watch_captain.json'])
assert.deepEqual(castFiles('dead_bloater', 'high'), ['dead_bloater.high.json', 'dead_bloater.json'])
assert.deepEqual(castFiles('dead_bloater', 'medium'), ['dead_bloater.json'])
assert.deepEqual(castFiles('player_man', 'ultra', false), ['player_man.json'])
assert.deepEqual(castFiles('stand_villager', 'high'), ['stand_villager.json'])
for (const c of CAST) for (const t of ['high', 'ultra'] as const) for (const f of castFiles(c.id, t)) assert.ok(fs.existsSync(`public/blight/models/${f}`), `${f} missing`)
console.log('cast ok', CAST.length)
