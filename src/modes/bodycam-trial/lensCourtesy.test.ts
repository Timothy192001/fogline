import assert from 'node:assert/strict'
import { COURTESY, facingLens, underLens, type Offset } from './lensCourtesy.ts'
import { dazzle } from './glare.ts'

const off = (a: Offset, b: Offset) => Math.acos(Math.min(1,
  (a.x * b.x + a.y * b.y + a.z * b.z) / (Math.hypot(a.x, a.y, a.z) * Math.hypot(b.x, b.y, b.z))))
const at = (distance: number, bearing: number, y: number): Offset =>
  ({ x: distance * Math.sin(bearing), y, z: distance * Math.cos(bearing) })

// A zombie clawing at the wearer, lit from the partner's place up ahead. The
// beam used to run straight into the lens beside it.
const chest = at(1.5, 0, 0), lens = at(2, 0.28, 0.26)
const dipped = { ...chest, y: underLens(chest, lens, 1) }
assert.ok(Math.abs(off(dipped, lens) - COURTESY.clear) < 1e-6)
const glare = (aim: Offset) => dazzle(42, 2, off(aim, lens), 0.31)
assert.ok(glare(chest) > 0.35 && glare(dipped) < 0.2, `${glare(chest)} ${glare(dipped)}`)

for (let bearing = -Math.PI; bearing <= Math.PI; bearing += 0.05) {
  for (const height of [-0.4, 0, 0.26, 0.6]) {
    for (const y of [-0.8, -0.2, 0, 0.3]) {
      const aim = at(1.4, 0, y), eye = at(1.9, bearing, height)
      const before = off(aim, eye), low = underLens(aim, eye, 1), after = off({ ...aim, y: low }, eye)
      const dip = Math.atan2(y, 1.4) - Math.atan2(low, 1.4)
      // Only ever down, never past the limit, and the chest stays in the cone's reach.
      assert.ok(dip >= 0 && dip <= COURTESY.dip + 1e-9)
      if (before >= COURTESY.clear) assert.equal(low, y) // leave a clear beam alone
      else assert.ok(after >= COURTESY.clear - 1e-6 || Math.abs(dip - COURTESY.dip) < 1e-9)
    }
  }
}

// Half the weight dips half as far, and none at all leaves the aim alone.
assert.equal(underLens(chest, lens, 0), chest.y)
const angle = (weight: number) => -Math.atan2(underLens(chest, lens, weight), 1.5)
assert.ok(Math.abs(angle(0.5) - angle(1) / 2) < 1e-9)

// A light behind the wearer shows them the way. Leave it up.
assert.equal(facingLens(-1), 0)
assert.equal(facingLens(0), 0)
assert.equal(facingLens(0.8), 1)

// A light right at the lens, or a target underfoot, has no bearing to go by.
assert.equal(underLens(chest, { x: 0, y: 0.2, z: 0 }, 1), chest.y)
assert.equal(underLens({ x: 0, y: -1, z: 0 }, lens, 1), -1)
