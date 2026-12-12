import assert from 'node:assert/strict'
import { CAPTIONS, SUBS, SubQueue, sideOf, soundLine } from './subtitles.ts'

// sides, facing north (−z)
assert.equal(sideOf(0, -10, 0, -1), 'ahead')
assert.equal(sideOf(0, 10, 0, -1), 'behind')
assert.equal(sideOf(-10, 0, 0, -1), 'left')
assert.equal(sideOf(10, 0, 0, -1), 'right')
// facing east (+x): north is on the left
assert.equal(sideOf(0, -10, 1, 0), 'left')
assert.equal(sideOf(0, 10, 1, 0), 'right')

// the lines
assert.equal(soundLine('howl', 'left'), '[Howler screams, left]')
assert.equal(soundLine('siren'), '[Gas alarm]')
assert.equal(soundLine('rifle'), null)
// every key sound the plan names has a caption
for (const id of ['siren', 'howl', 'bruteRoar', 'mudRise', 'shellBurst', 'engine', 'crateMove', 'whistle']) assert.ok(CAPTIONS[id], id)

// the queue: speech and sounds, newest last, at most SUBS.lines
const q = new SubQueue()
q.say('Pte Hardy', 'Here they come!')
assert.equal(q.sound('howl', 'left'), true)
assert.deepEqual(q.lines.map((l) => l.text), ['Here they come!', '[Howler screams, left]'])
assert.equal(q.lines[0].who, 'Pte Hardy')
// the same sound again too soon: not repeated
assert.equal(q.sound('howl', 'right'), false)
// quiet far rumbles are skipped; unknown sounds too
assert.equal(q.sound('shellBurst', null, 0.2), false)
assert.equal(q.sound('rifle', null), false)
for (let i = 0; i < 5; i++) q.say('Lookout', `line ${i}`)
assert.equal(q.lines.length, SUBS.lines)
assert.equal(q.lines[q.lines.length - 1].text, 'line 4')
// a repeat of a line showing moves it to the bottom rather than doubling it
q.say('Lookout', 'line 2')
assert.equal(q.lines.filter((l) => l.text === 'line 2').length, 1)
assert.equal(q.lines[q.lines.length - 1].text, 'line 2')
// lines time out; after `again` seconds the sound can show again
assert.equal(q.tick(SUBS.max + 0.1), true)
assert.equal(q.lines.length, 0)
assert.equal(q.sound('howl', 'behind'), true)
assert.equal(q.lines[0].text, '[Howler screams, behind]')
// long lines stay longer, never past the most
const q2 = new SubQueue()
q2.say('Operator', 'x'.repeat(10)); q2.say('Operator', 'y'.repeat(300))
assert.ok(q2.lines[1].t > q2.lines[0].t && q2.lines[1].t <= SUBS.max)
// Step 99: the Step 94 sounds that carry news have lines
for (const id of ['gasbag', 'static', 'fuse', 'build', 'grind']) assert.ok(CAPTIONS[id], id)
console.log('subtitles ok')
