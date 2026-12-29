import assert from 'node:assert/strict'
import { sleeveGrain, SLEEVE, SLEEVE_VERTICES } from './armSleeve.ts'
import { CLOTH_RADIUS, TAILORING, tailoringColour, tailoringHead } from './tailoring.ts'
import { CLOTH, clothColour, clothFragmentHead } from './viewmodelCloth.ts'

const { hem, rows, strap, seam, stitch } = TAILORING
const left = sleeveGrain(1), right = sleeveGrain(-1)

// The two arms are a mirrored pair: thumb side at +X on both, same length.
for (let i = 0; i < SLEEVE_VERTICES * 3; i += 3) {
  assert.ok(Math.abs(left[i] + right[i]) < 1e-5)
  assert.equal(left[i + 1], right[i + 1])
  assert.equal(left[i + 2], right[i + 2])
  assert.ok(Math.abs(Math.hypot(left[i], left[i + 1]) - CLOTH_RADIUS) < 1e-4, 'measured at the radius the shader assumes')
}

// Everything is sewn onto cloth that is there: rows and strap inside the hem,
// the hem inside the finely divided part of the sleeve.
assert.ok(rows[0] > 0 && rows[0] < rows[1] && rows[1] < hem && hem < SLEEVE.gathered * 1000)
const [low, high] = [strap.at[1] - strap.half[1], strap.at[1] + strap.half[1]]
assert.ok(low > rows[0] && high < rows[1], 'the strap leaves both rows showing')
assert.ok(strap.corner < Math.min(...strap.half) && strap.inset < strap.corner)

// Its open end lies on the side of the wrist the lens sees, clear of the seam,
// and it never reaches the join in the angle at the little finger.
const near = strap.at[0] + strap.half[0], far = strap.at[0] - strap.half[0]
const degrees = (mm: number) => mm / CLOTH_RADIUS * 180 / Math.PI
assert.ok(degrees(near) > -30 && degrees(near) < 0 && degrees(far) > -120)
assert.ok(near < seam.at && degrees(seam.at + seam.width) < 90)
assert.ok(stitch.length < stitch.pitch)

// Only the sleeves are tailored, and gloves and pads keep their own shader.
const sleeve = clothColour(CLOTH.twill)
assert.ok(sleeve.includes(tailoringColour()))
assert.ok(![CLOTH.knit, CLOTH.rubber].some(c => clothColour(c).includes('strapped')))
assert.ok(clothFragmentHead.includes(tailoringHead))
for (const source of [sleeve, clothFragmentHead]) {
  assert.ok(!/NaN|undefined|Infinity|object/.test(source))
  for (const [open, close] of ['()', '{}', '[]']) {
    assert.equal(source.split(open).length, source.split(close).length, `balanced ${open}${close}`)
  }
}
console.log('bodycam tailoring: ok')
