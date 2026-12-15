// WW2 zombie variants (rules/wwzombies.ts): the AI state -> clip map, speed matching, and the fallback roster.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { WW_ZOMBIES, WW_CLIPS, STATE_CLIP, OLD_CLIPS, wwClipFor, rateScale, crawlRate, clipAliases, rosterFor, pickVariant, parseRoster, fallbackFor, isWw } from './wwzombies.ts'

// every AI state lands on one of the eight embedded clips, and all eight are used
assert.equal(WW_CLIPS.length, 8)
for (const c of Object.values(STATE_CLIP)) assert.ok((WW_CLIPS as readonly string[]).includes(c), c)
assert.deepEqual(new Set(Object.values(STATE_CLIP)), new Set(WW_CLIPS))
assert.equal(STATE_CLIP.idle, 'Zombie_Idle')
assert.equal(STATE_CLIP.crawl, 'Zombie_Crawl')

// every clip name the zombie AI plays (zombie.ts, reactions.ts, engine/gait.ts) maps, except the get-up and roar
const expect: Record<string, string> = {
  Idle_Loop: 'Zombie_Idle', Zombie_Idle_Loop: 'Zombie_Idle', Walk_Loop: 'Zombie_Shamble', Zombie_Walk_Fwd_Loop: 'Zombie_Shamble',
  Jog_Fwd_Loop: 'Zombie_Run', Sprint_Loop: 'Zombie_Run', Zombie_Scratch: 'Zombie_Lunge', Punch_Cross: 'Zombie_Attack',
  Melee_Hook: 'Zombie_Attack', Hit_Chest: 'Zombie_HitReact', Death01: 'Zombie_Death', Hit_Knockback: 'Zombie_Death',
}
for (const [o, n] of Object.entries(expect)) assert.equal(wwClipFor(o), n, o)
assert.equal(wwClipFor('LayToIdle'), null, 'no get-up clip: the code tip-up stays')
assert.equal(wwClipFor('roar'), null)
const src = ['src/game/zombie.ts', 'src/game/reactions.ts', 'src/engine/gait.ts'].map((f) => fs.readFileSync(f, 'utf8')).join('\n')
for (const m of src.matchAll(/(?:play|playOnce|playStride\(b,)\s*\(?'([A-Z][A-Za-z_0-9]+)'/g)) {
  if (m[1] === 'LayToIdle' || m[1] === 'Zombie_Crawl') continue
  assert.ok(OLD_CLIPS[m[1]], `zombie code plays ${m[1]}: map it in OLD_CLIPS`)
}

// speed matching: the AI plays Walk_Loop at v / 1.45; a shamble authored at 0.8 m/s must run 1.45 / 0.8 faster
const speeds = { Zombie_Shamble: 0.8, Zombie_Run: 4.0, Zombie_Crawl: 0.3 }
assert.ok(Math.abs(rateScale('Walk_Loop', speeds) - 1.45 / 0.8) < 1e-9)
assert.ok(Math.abs(rateScale('Zombie_Walk_Fwd_Loop', speeds) - 1.5 / 0.8) < 1e-9)
assert.ok(Math.abs(rateScale('Sprint_Loop', speeds) - 5.6 / 4) < 1e-9)
assert.equal(rateScale('Hit_Chest', speeds), 1, 'not a moving clip')
assert.equal(rateScale('Walk_Loop', undefined), 1, 'no root speeds: unchanged')
assert.equal(rateScale('Walk_Loop', { Zombie_Shamble: 0 }), 1)
// e.g. a 0.6 m/s shambler: old rate 0.6/1.45, times the factor = 0.6/0.8 (the new clip's own pace)
assert.ok(Math.abs((0.6 / 1.45) * rateScale('Walk_Loop', speeds) - 0.6 / 0.8) < 1e-9)
assert.ok(Math.abs(crawlRate(0.3, speeds) - 1) < 1e-9)
assert.equal(crawlRate(10, speeds), WW_ZOMBIES.rate[1], 'clamped')
assert.equal(crawlRate(0.3, undefined, 0.7), 0.7)
const al = clipAliases(speeds)
assert.equal(al.clips.Walk_Loop, 'Zombie_Shamble')
assert.equal(Object.keys(al.clips).length, Object.keys(OLD_CLIPS).length)

// the attack's reach (0.79 s into the clip) meets the AI's blow (0.38 s into a swing played at 1.1)
for (const c of ['Punch_Cross', 'Melee_Hook']) assert.ok(Math.abs(0.79 / (1.1 * rateScale(c, { Zombie_Attack: 0 })) - 0.38) < 0.03, c)

// fallback roster: nothing available (assets missing), the switch off, or a malformed roster: the old dead unchanged
const OLD = ['rb_zombie', 'zombie_thin', 'rb_zombie_2', 'zombie_helmet', 'rb_zombie_3']
assert.deepEqual(rosterFor(OLD, []), OLD)
assert.deepEqual(rosterFor(OLD, ['zombie_ww_a', 'zombie_ww_b', 'zombie_ww_c'], false), OLD)
assert.deepEqual(rosterFor(OLD, ['zombie_ww_a', 'zombie_ww_b', 'zombie_ww_c']), ['zombie_ww_a', 'zombie_ww_b', 'zombie_ww_c'])
assert.deepEqual(rosterFor(OLD, ['zombie_ww_b']), ['zombie_ww_b'], 'only what is on hand')
assert.deepEqual(parseRoster(null), [])
assert.deepEqual(parseRoster({ variants: 'x' }), [])
assert.deepEqual(parseRoster({ variants: ['zombie_ww_a', 'rb_zombie', 3, 'zombie_ww_c'] }), ['zombie_ww_a', 'zombie_ww_c'])
// a missing or broken variant falls back to its own slot's old body
assert.equal(fallbackFor('zombie_ww_a'), 'rb_zombie')
assert.equal(fallbackFor('zombie_ww_b'), 'rb_zombie_2')
assert.equal(fallbackFor('zombie_ww_c'), 'rb_zombie_3')
for (const f of WW_ZOMBIES.fallback) assert.ok(fs.existsSync(`public/models/${f}.json`), f)
assert.ok(isWw('zombie_ww_a') && !isWw('rb_zombie'))
// random mix: every variant gets picked, rolls at the ends stay in range
const r3 = ['zombie_ww_a', 'zombie_ww_b', 'zombie_ww_c']
assert.equal(pickVariant(r3, 0), 'zombie_ww_a'); assert.equal(pickVariant(r3, 0.5), 'zombie_ww_b'); assert.equal(pickVariant(r3, 0.9999), 'zombie_ww_c')
assert.equal(pickVariant(r3, 1), 'zombie_ww_c')

// the shipped roster file parses; with the assets missing it must list none (the fallback path, no 404s)
const shipped = parseRoster(JSON.parse(fs.readFileSync('public/models/zombie_ww_roster.json', 'utf8')))
for (const id of shipped) for (const ext of ['.glb', '.lod.glb', '.far.glb', '.json']) assert.ok(fs.existsSync(`public/models/${id}${ext}`), `roster lists ${id} but ${id}${ext} is missing`)

// only the WW1 game loads them (Horde and MassBattle, through wwroster.ts); Blighthold, Holdfast and the modern era
// have their own entry points and characters (checked by the import scan in tools/genre / tools/blight no-static-import)
for (const f of ['src/game/waves.ts', 'src/game/mass.ts', 'src/game/zombie.ts']) assert.match(fs.readFileSync(f, 'utf8'), /wwroster|wwzombies/, f)
for (const f of ['src/blight/hero.ts', 'src/genre/crowd.ts', 'src/eras/modern/lineup.ts']) if (fs.existsSync(f)) assert.ok(!/wwroster|wwzombies/.test(fs.readFileSync(f, 'utf8')), f)
console.log('ww2 zombie tests passed')
