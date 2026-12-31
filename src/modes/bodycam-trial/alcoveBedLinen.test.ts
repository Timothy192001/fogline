import assert from 'node:assert/strict'
import { alcoveDeck, buildAlcoveLinen } from './alcoveBedLinen.ts'
import { DOORS, HALL, buildAsylum } from './asylum.ts'

const iron = new Float32Array(buildAsylum().get('iron')!.position)
const deck = alcoveDeck(iron)!
assert.ok(deck)
assert.ok(Math.abs(deck.x + 3.95) < 1e-5 && Math.abs(deck.z + 4.2) < 1e-5)
assert.ok(Math.abs(deck.yaw - 1.35) < 1e-5)
assert.equal(alcoveDeck([]), undefined)
assert.equal(alcoveDeck(iron.filter((_, i) => iron[i - i % 3 + 2] < HALL.far)), undefined, 'overturned bed only')
assert.equal(alcoveDeck(iron.filter((_, i) => iron[i - i % 3 + 2] > -5)), undefined, 'incomplete rails')

const { position, index, color, uv, sheetStart } = buildAlcoveLinen(deck)
assert.equal(color.length, position.length)
assert.equal(uv.length, position.length / 3 * 2)
assert.ok([position, color, uv].every(a => a.every(Number.isFinite)))
assert.ok(index.every(k => Number.isInteger(k) && k >= 0 && 3 * k < position.length))
assert.equal(index.length % 3, 0)

const door = DOORS.find(d => d.side === -1 && d.ajar)!
const hinge = -HALL.wall - 0.05
const latchX = hinge - (door.width - 0.01) * Math.sin(door.ajar)
const latchZ = door.at - door.width / 2 + (door.width - 0.01) * Math.cos(door.ajar)
const c = Math.cos(deck.yaw), s = Math.sin(deck.yaw)
const cloth: { x: number; z: number }[] = []
const contact = new Set<number>()
let centre = 0, shoulder = 0, hem = Infinity, ridge = 0
for (let k = 0; k < position.length; k += 3) {
  const x = position[k], y = position[k + 1], z = position[k + 2]
  const wx = deck.x + c * x + s * z, wz = deck.z - s * x + c * z
  assert.ok(wx > -4.7 && wx < latchX - 0.09, 'inside side room and clear of the knob')
  assert.ok(wz > -5.1 && wz < -2.7, 'fabric clears both end walls')
  assert.ok(Math.abs(x) < 0.95 - 0.019, 'inside the head and foot posts')
  if (k / 3 < sheetStart) {
    assert.ok(Math.abs(z) < 0.42 - 0.0125, 'mattress inside side rails')
    assert.ok(y >= 0.4665 && y < 0.59, 'thin filling on top of wire deck')
    if (Math.abs(y - 0.4665) < 1e-6) contact.add(Math.sign(x) + 2 * Math.sign(z))
    if (Math.abs(x) < 0.1 && Math.abs(z) < 0.08) centre = Math.max(centre, y)
    if (x < -0.6 && Math.abs(z) < 0.08) shoulder = Math.max(shoulder, y)
  } else {
    cloth.push({ x: wx, z: wz })
    if (y < 0.49) assert.ok(z > 0.4325, 'hem outside the ironwork')
    hem = Math.min(hem, y)
    ridge = Math.max(ridge, y)
  }
}
for (const quadrant of [-3, -1, 1, 3]) assert.ok(contact.has(quadrant), 'all four quarters rest on the deck')
assert.ok(centre > 0.51 && shoulder > centre + 0.02, 'worn hollow in the middle')
assert.ok(hem > 0.22 && hem < 0.39, 'hanging sheet leaves a deep gap')
assert.ok(ridge > 0.61 && ridge < 0.72, 'raised fold below the footboard')

// At bed height a sightline must clear the jamb and pass on the near
// side of the latch. Sample from the corridor while crossing the opening.
function visible(eyeZ: number) {
  return cloth.filter(p => {
    const zAt = (x: number) => eyeZ + (p.z - eyeZ) * (x + 0.65) / (p.x + 0.65)
    return Math.abs(zAt(-HALL.wall) - door.at) < door.width / 2 && zAt(latchX) > latchZ
  }).length
}
const through = visible(-3.8), passing = visible(-4.45)
assert.ok(through > passing && passing > 0)
assert.equal(visible(-6.2), 0)
