import assert from 'node:assert/strict'
import { LIVE_CAPTION, makeLiveCaptions, spokenLength, wordOnsets } from './liveCaption.ts'
import { CALLS } from './callouts.ts'

const at = (line: string, age: number) => line.slice(0, spokenLength(line, wordOnsets(line), age))

// The prefix and the first word are up on the line's first frame.
assert.equal(at('>> Behind you!', 0), '>> Behind ')
assert.equal(at('>> Behind you!', 0.31), '>> Behind you!')
// A warning has to be read at once. Its direction cannot wait for the voice.
for (const line of ['>> Behind you!', '>> Contact, left!', '>> Movement, right!', '>> It’s running!']) {
  assert.ok(wordOnsets(line).at(-1)!.onset <= 0.46, line)
}
// A full stop takes a breath.
const plain = wordOnsets('>> Copy keep it'), stop = wordOnsets('>> Copy. Keep it')
assert.ok(Math.abs(stop[1].onset - plain[1].onset - LIVE_CAPTION.breath) < 1e-9)

// Every line is complete well before the HUD's shortest caption (1.4 s, with
// a 0.52 s fade) or the longest thing anyone says, and words come in order.
const script = Object.values(CALLS).flatMap(call => call.lines)
for (const text of [...script, 'word '.repeat(40).trim()]) {
  const line = '>> ' + text, words = wordOnsets(line)
  assert.equal(words[0].onset, 0)
  words.forEach((word, i) => assert.ok(i === 0 || word.onset > words[i - 1].onset))
  assert.ok(words.at(-1)!.onset <= LIVE_CAPTION.longest + 1e-9)
  assert.equal(at(line, LIVE_CAPTION.longest), line)
}

// Odd input never throws and never hides anything for good.
for (const line of ['', '>>', '>> …', '   ']) assert.equal(at(line, 0), line)

// A line keeps its place when the HUD moves it up a row, and a repeat after
// it has gone is spoken afresh. Frame rate does not change the timing.
for (const fps of [15, 60, 144]) {
  const step = makeLiveCaptions(), a = '>> Hurry. It’s close.', b = '>> Behind you!'
  assert.deepEqual(step([a], 0), [10])
  let now = 0
  while (now < 1) step([a], now += 1 / fps)
  assert.deepEqual(step([a, b], now), [a.length, 10])
  const began = now
  while (now < began + 0.35) step([a, b], now += 1 / fps)
  assert.deepEqual(step([b], now), [b.length])
  step([], now)
  assert.deepEqual(step([b], now), [10])
}
