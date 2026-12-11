import assert from 'node:assert/strict'
import { SKILL, SKILL_IDS, newSkills, levelOf, toNext, learn, boost, cut, weakest, best, loadSkills } from './skills.ts'

// the level curve: 0 below the first step, 5 at the top, never past it; steps get bigger
assert.equal(levelOf(0), 0); assert.equal(levelOf(SKILL.levels[0]! - 0.01), 0); assert.equal(levelOf(SKILL.levels[0]!), 1)
assert.equal(levelOf(1e9), SKILL.max)
for (let i = 1; i < SKILL.levels.length; i++) assert.ok(SKILL.levels[i]! - SKILL.levels[i - 1]! > (i > 1 ? SKILL.levels[i - 1]! - SKILL.levels[i - 2]! : SKILL.levels[0]!))
assert.equal(toNext(0), 0); assert.equal(toNext(SKILL.levels[0]! / 2), 0.5); assert.equal(toNext(1e9), 1)
// a night of shooting (about 60 hits, 25 kills, 8 to the head) raises Marksmanship a level or two
{
  const s = newSkills(); let up = 0
  for (let i = 0; i < 60; i++) up = learn(s, 'marks', SKILL.xp.hit) || up
  for (let i = 0; i < 25; i++) up = learn(s, 'marks', SKILL.xp.kill) || up
  for (let i = 0; i < 8; i++) up = learn(s, 'marks', SKILL.xp.head) || up
  assert.ok(levelOf(s.marks) >= 1 && levelOf(s.marks) <= 2, `level ${levelOf(s.marks)}`)
  assert.ok(up >= 1)
}
// a manual doubles it; experience stops at the top
{ const a = newSkills(), b = newSkills(); learn(a, 'close', 10); learn(b, 'close', 10, SKILL.manual); assert.equal(b.close, 2 * a.close) }
{ const s = newSkills(); learn(s, 'fitness', 1e9); assert.equal(s.fitness, SKILL.levels[SKILL.max - 1]); assert.equal(learn(s, 'fitness', 5), 0) }
// boosts and cuts
assert.ok(Math.abs(boost('close', 5) - 1.4) < 1e-9); assert.ok(Math.abs(cut('fitness', 5) - 0.7) < 1e-9); assert.equal(cut('marks', 0), 1)
// the weakest skill, the best in a list, loading
{ const s = newSkills(); for (const k of SKILL_IDS) s[k] = 50; s.cooking = 3; assert.equal(weakest(s), 'cooking') }
{ const a = newSkills(), b = newSkills(); b.cooking = SKILL.levels[2]!; assert.equal(best([a, b], 'cooking'), 3) }
assert.deepEqual(loadSkills({ marks: 40, close: -5, nope: 9, cooking: 'x' }), { ...newSkills(), marks: 40 })
console.log('skills ok')
