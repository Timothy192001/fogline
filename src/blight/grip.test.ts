import assert from 'node:assert/strict'
import * as THREE from 'three'
import { segDist, firstTouch, frameTurn } from './grip.ts'
import { buildWeapon, LOADOUTS, loadoutById } from './weapons.ts'

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
// distance to a segment: beside it, past its ends
assert.ok(Math.abs(segDist(V(1, 0.5, 0), V(0, 0, 0), V(0, 1, 0)) - 1) < 1e-9)
assert.ok(Math.abs(segDist(V(0, 3, 0), V(0, 0, 0), V(0, 1, 0)) - 2) < 1e-9)
// bisection finds the first touch, 0 if already touching, the max if never
assert.ok(Math.abs(firstTouch((s) => s >= 0.73, 2) - 0.73) < 2 / 2 ** 11)
assert.equal(firstTouch(() => true, 2), 0)
assert.equal(firstTouch(() => false, 2), 2)
// frame turn: x1 -> x2 and y1 -> y2 exactly (after squaring)
const q = frameTurn(V(1, 0, 0), V(0, 1, 0.3), V(0, 0, -1), V(0, 1, 0))
assert.ok(V(1, 0, 0).applyQuaternion(q).distanceTo(V(0, 0, -1)) < 1e-6)
assert.ok(V(0, 1, 0.3).normalize().applyQuaternion(q).distanceTo(V(0, 1, 0)) < 1e-6)
// every loadout's weapons build, and each has the grips its hands need
for (const l of LOADOUTS) {
  const r = buildWeapon(l.right)
  assert.ok(r.grips.r || r.grips.l, `${l.id}: no grip`)
  for (const g of Object.values(r.grips)) { assert.ok(g && Math.abs(g.axis.length() - 1) < 1e-6 && Math.abs(g.palm.dot(g.axis)) < 1e-6, `${l.id}: grip frame`) }
  if (l.left) assert.ok(buildWeapon(l.left).grips.l, `${l.left}: no left grip`)
}
assert.equal(loadoutById('nope').id, 'sword')
console.log('grip tests passed')
