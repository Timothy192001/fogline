import assert from 'node:assert/strict'
import { SCOPE, ScopeSteady, scopeSway } from './scope.ts'
import { GUNS } from './guns.ts'
import { RACKS } from './racks.ts'
import { CRATE } from './crate.ts'

// the scoped rifle: zoomed, Crate only and rare
assert.equal(GUNS.scoped.adsFov, SCOPE.fov)
assert.ok(GUNS.scoped.scope)
assert.ok(!RACKS.spots.some((s) => s.gun === 'scoped'))
const w = CRATE.table.find((e) => e.gun === 'scoped')!.w
assert.ok(w > 0 && CRATE.table.every((e) => e.gun === 'scoped' || e.w > w))
// sway stays small and is zero at share 0
for (let t = 0; t < 10; t += 0.1) { const [y, p] = scopeSway(t, 1); assert.ok(Math.abs(y) <= SCOPE.sway && Math.abs(p) <= SCOPE.sway) }
assert.deepEqual(scopeSway(3, 0).map(Math.abs), [0, 0])
// steady at first (costs stamina), then the sway comes back; worse when winded
const s = new ScopeSteady()
let r = s.update(0.5, true, 100, 0)
assert.ok(r.k < 0.5 && r.cost > 0)
for (let i = 0; i < 10; i++) r = s.update(0.5, true, 100, 0)
assert.equal(r.k, 1)
assert.equal(r.cost, 0)
assert.ok(s.update(0.1, true, 100, 1).k > 1)
// no stamina: no steadying
const e = new ScopeSteady()
assert.equal(e.update(0.1, true, 0, 0).k, 1)
// it comes back off the scope
s.update(10, false, 100, 0)
assert.equal(s.left, SCOPE.steadyFor)
console.log('scope ok')
