import assert from 'node:assert/strict'
import { radioSchedule } from './audioSynth.ts'
import { makeRadioChannel } from './radioChannel.ts'

function level() {
  const cancelled: number[] = [], fades: number[][] = []
  return {
    cancelled, fades,
    cancelScheduledValues(at: number) { cancelled.push(at) },
    setTargetAtTime(value: number, at: number, seconds: number) { fades.push([value, at, seconds]) },
  }
}

const channel = makeRadioChannel(), carrier = level()
function cue(start: number, end?: number) {
  const gain = level(), stops: number[] = []
  let finish = () => {}
  channel.track({
    stop(at) { stops.push(at) },
    addEventListener(_, done) { finish = done },
  }, gain, start, end)
  return { gain, stops, finish }
}

const [first, reply] = radioSchedule('>> Holding here.\n>> Copy.')
const open = cue(0), voice = cue(0.03, first.end), close = cue(first.end)
const queued = cue(reply.start + 0.03, reply.end)
assert.deepEqual(voice.stops, [first.end], 'even a long voice stops at its squelch')
assert.ok(voice.gain.fades[0][1] < first.end)
open.finish()

const now = 0.4
channel.interrupt(now, carrier)
assert.deepEqual(carrier.cancelled, [now], 'remove the old hiss envelope, including the reply')
assert.deepEqual(open.stops, [], 'finished clicks are released')
assert.deepEqual(close.stops, [now], 'cancel the pending squelch')
assert.deepEqual(queued.stops, [reply.end, now], 'cancel the unheard reply before it starts')
assert.deepEqual(voice.gain.cancelled, [now])
const [target, at, decay] = voice.gain.fades[1]
assert.equal(target, 0)
assert.equal(at, now)
assert.ok(decay > 0 && voice.stops[1] >= now + 5 * decay && voice.stops[1] < now + 0.03)

// Late ended events from the old exchange must leave the replacement alone.
const warning = cue(now + 0.03, 1.5), tail = cue(1.5)
voice.finish()
close.finish()
channel.interrupt(1.49, carrier)
assert.deepEqual(warning.stops, [1.5], 'a cut-in during a fade must not extend it')
assert.deepEqual(tail.stops, [1.49])
assert.equal(queued.stops.length, 2, 'retired sources are never stopped twice on cut-in')
