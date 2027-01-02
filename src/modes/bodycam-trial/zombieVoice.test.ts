import assert from 'node:assert/strict'
import { ZombieVoice, voiceTakes } from './zombieVoice.ts'

const cast = ['rb_zombie_2', 'rb_zombie', 'rb_zombie_3'].map(id => new ZombieVoice(id))
const decoded = (count: number, missing: number[] = []): PromiseSettledResult<number>[] =>
  Array.from({ length: count }, (_, i) => missing.includes(i + 1)
    ? { status: 'rejected', reason: 'missing clip' }
    : { status: 'fulfilled', value: i + 1 })

// Even with the mixer's 4% variation, neighboring voices stay distinct.
for (let i = 1; i < cast.length; i++) assert.ok(cast[i - 1].rate * 1.04 < cast[i].rate * 0.96)
assert.equal(new ZombieVoice('unknown').rate, 1)

for (const [cue, count] of Object.entries({ groan: 9, gurgle: 6, screech: 7, zattack: 6, zpain: 6, zdie: 5 })) {
  const groups = voiceTakes(cue, decoded(count))!
  // Each recording belongs to exactly one actor, regardless of load order.
  const parts = cast.map(voice => groups[voice.register])
  assert.deepEqual(parts.flat().sort(), Array.from({ length: count }, (_, i) => i + 1))
  for (const voice of cast) {
    const clips = groups[voice.register]
    assert.ok(clips.length >= (cue === 'zdie' ? 1 : 2))
    let last = 0
    for (const roll of [0, 0, 0.5, 0.99999, 0.99999, 0]) {
      const next = voice.pick(cue, clips, roll)
      assert.ok(clips.includes(next))
      if (clips.length > 1) assert.notEqual(next, last)
      last = next
    }
  }
}

// A missing MP3 must not renumber any later take. Boots use the original bank.
assert.deepEqual(voiceTakes('zattack', decoded(6, [1, 3, 5])), [[], [2, 4], [6]])
assert.equal(voiceTakes('boot', decoded(8)), undefined)

// Synthesized banks fill one buffer at a time. Other actors and cries do
// not consume the previous take, even when the first clip was the only one.
const low = cast[0], high = cast[2]
assert.equal(low.pick('attack', [1], 0), 1)
assert.equal(high.pick('attack', [1, 2], 0), 1)
assert.equal(low.pick('pain', [1, 2], 0.9), 2)
assert.equal(low.pick('attack', [1, 2], 0), 2)
