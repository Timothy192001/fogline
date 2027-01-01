import assert from 'node:assert/strict'
import { SHOT_HIT, shotLatch, type ShotHit } from './shotHit.ts'

assert.equal(SHOT_HIT, 'bodycam:hit')

// The shot hook gets this trigger's hit, even when it killed the target.
const latch = shotLatch<ShotHit<{ alive: boolean }>>()
const impact: ShotHit<{ alive: boolean }> = {
  zombie: { alive: false }, part: 'head', point: { x: 1, y: 1.5, z: -4 }, killed: true,
}
latch.hear(impact)
assert.equal(latch.take(), impact)
// A following miss, or a trial without zombies, never replays it.
assert.equal(latch.take(), undefined)
assert.equal(shotLatch<ShotHit>().take(), undefined)
// Only the newest hit counts, if two arrive before it is taken.
const leg: ShotHit<{ alive: boolean }> = { ...impact, part: 'limb', leg: 'l', killed: false }
latch.hear(impact)
latch.hear(leg)
assert.equal(latch.take(), leg)
assert.equal(latch.take(), undefined)
console.log('bodycam shot hit tests passed')
