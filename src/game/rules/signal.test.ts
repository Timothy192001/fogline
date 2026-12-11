import assert from 'node:assert/strict'
import { SIGNAL, PART_IDS, PLACE_IDS, SignalState, placeParts, dawnLift } from './signal.ts'
import { inRuin, RUIN } from './ruin.ts'
import { DUGOUT, dugoutFloor } from './dugout.ts'

function seeded(s: number) { return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) }

// every game: four different parts in four different places
const seen = new Set<string>()
for (let g = 1; g <= 60; g++) {
  const ps = placeParts(seeded(g))
  assert.equal(new Set(ps.map((p) => p.part)).size, 4)
  assert.equal(new Set(ps.map((p) => p.place)).size, 4)
  seen.add(ps.map((p) => `${p.part}@${p.place}:${p.x}`).join(','))
}
assert.ok(seen.size > 20, 'placement changes from game to game')
// the spots are where they say
for (const [x, z] of SIGNAL.places.cellar.spots) assert.ok(inRuin(x, z), 'cellar in the ruin')
assert.deepEqual(SIGNAL.places.cellar.spots[0], RUIN.slots.hatch)
for (const [x, z] of SIGNAL.places.hq.spots) assert.ok(dugoutFloor(x, z) !== null && z > DUGOUT.doorZ, 'hq spot in the dugout room')
for (const [, z] of SIGNAL.places.officer.spots) assert.ok(z < -10, 'the officer is out on the wire')

// the quest
const s = new SignalState(seeded(3))
assert.equal(s.phase, 'hunting')
assert.ok(s.hint(0, 0))
assert.equal(s.deliver(2), 'short')
for (const p of PART_IDS) assert.ok(s.take(p))
assert.equal(s.take('valve'), false)
assert.equal(s.hint(0.5, 0.5), null) // nothing missing: no more hints
assert.equal(s.deliver(4), 'calling')
assert.equal(s.holdRound, 5)
assert.equal(s.deliver(4), 'already')
assert.equal(s.roundHeld(4), false) // the round it was handed over in doesn't count
assert.equal(s.roundHeld(5), true)
assert.equal(s.phase, 'answered')
assert.equal(s.roundHeld(6), false)
assert.equal(PLACE_IDS.length, 4)

// dawn: up, held, down
assert.equal(dawnLift(-1), 0)
assert.equal(dawnLift(SIGNAL.liftIn / 2), 0.5)
assert.equal(dawnLift(SIGNAL.liftIn + 5), 1)
assert.equal(dawnLift(SIGNAL.liftIn + SIGNAL.liftSecs + SIGNAL.liftOut + 1), 0)
console.log('signal tests passed')
