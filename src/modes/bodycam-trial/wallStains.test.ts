import assert from 'node:assert/strict'
import { acceptsStain, clipSpan, fatalDepth, snapshotTargets } from './wallStains.ts'

const origin = { x: 1, z: 0 }
const forward = { x: 0, z: -1 }
const target = { root: { x: 1, z: -4 }, alive: true }
const bystander = { root: { x: -1, z: -3 }, alive: true }
const corpse = { root: { x: 1, z: -2 }, alive: false }
const actors = [target, bystander, corpse]
const capture = () => snapshotTargets(actors, origin, forward, root => root)
const before = capture()
assert.equal(fatalDepth(before, actors), undefined, 'miss or nonlethal shot with an old corpse')
assert.equal(fatalDepth(before, [corpse]), undefined, 'removal is not a kill')
assert.equal(fatalDepth(before, [{ root: { ...target.root }, alive: false }]), undefined, 'different root at same coordinates')
assert.equal(fatalDepth(new Map(), actors), undefined, 'no live targets at trigger time')

// Entries can mutate in place, be reordered or be replaced. Neither the fall
// nor camera recoil may change the depth recorded by the first hook.
target.alive = false
target.root.z = -4.8
origin.z = 0.3
forward.z = -0.8
assert.equal(fatalDepth(before, [corpse, { ...target }, bystander]), 4)
assert.equal(fatalDepth(capture(), actors), undefined, 'the next shot cannot claim this death')
target.alive = true
const later = capture()
target.alive = false
assert.ok(Math.abs(fatalDepth(later, actors)! - 5.1 / 0.8) < 1e-6, 'reused root, pitched camera')
assert.equal(snapshotTargets([bystander], origin, { x: 0, z: 1 }, p => p).size, 0, 'behind camera')
assert.equal(snapshotTargets([bystander], origin, { x: 0, z: 0 }, p => p).size, 0, 'vertical ray')

const wood = { distance: 4.5, normalY: 0, material: 'wood' } as const
assert.ok(acceptsStain(4, wood))
assert.ok(acceptsStain(4, { ...wood, material: 'plaster', distance: 5.2 }))
assert.ok(!acceptsStain(4, { ...wood, distance: 5.201 }), 'beyond reach')
assert.ok(!acceptsStain(4, { ...wood, distance: 4 }), 'flush with target')
assert.ok(!acceptsStain(4, { ...wood, distance: 2.8 }), 'intervening wood blocks a wall farther back')
assert.ok(!acceptsStain(4, { ...wood, material: 'other' }), 'iron or glass in front of wood')
assert.ok(!acceptsStain(4, { ...wood, normalY: 1 }), 'floor')
assert.ok(!acceptsStain(4, { ...wood, normalY: -1 }), 'ceiling')
assert.ok(!acceptsStain(4, { ...wood, normalY: 0.71 }), 'sloped trim')
assert.ok(!acceptsStain(4, undefined), 'empty cast through opening')
assert.ok(!acceptsStain(4, { ...wood, distance: NaN }))

// Exact crop to the receiver, including impacts at either edge of a narrow jamb.
assert.deepEqual(clipSpan(0.5, 1, 0.25), [-0.25, 0.25])
for (const width of [0.018, 0.11, 0.8, 3]) {
  for (const fraction of [0, 0.03, 0.5, 0.99, 1]) {
    const at = fraction * width
    const [lo, hi] = clipSpan(at, width, 0.23)
    assert.ok(lo <= 0 && hi >= 0 && lo >= -0.23 && hi <= 0.23)
    assert.ok(at + lo >= 0 && at + hi <= width + 1e-12)
  }
}
