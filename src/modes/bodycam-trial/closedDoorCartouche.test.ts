import assert from 'node:assert/strict'
import { DOORS, HALL, buildAsylum, type Sheet } from './asylum.ts'
import { carveCartouche, lockRail } from './closedDoorCartouche.ts'

const hall = buildAsylum()
const wood = hall.get('wood')!
const door = DOORS.find(d => d.side === -1 && d.at === -0.1)!
assert.ok(!door.ajar && !door.boarded)
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`)

// Use the same precision as the renderer. No fanlight geometry is present.
const seat = lockRail(Float32Array.from(wood.position), Uint32Array.from(wood.index))
if (!seat) throw new Error('Expected a flat lock rail on the closed left leaf')
const panel = carveCartouche(seat)
assert.deepEqual(panel, carveCartouche(seat))

function bounds(sheet: Sheet, include: (x: number, y: number, z: number) => boolean) {
  const xs: number[] = [], ys: number[] = [], zs: number[] = []
  for (let i = 0; i < sheet.position.length; i += 3) {
    const [x, y, z] = sheet.position.slice(i, i + 3)
    if (include(x, y, z)) { xs.push(x); ys.push(y); zs.push(z) }
  }
  assert.ok(xs.length >= 4)
  return {
    back: Math.min(...xs), front: Math.max(...xs), bottom: Math.min(...ys), top: Math.max(...ys),
    left: Math.min(...zs), right: Math.max(...zs),
  }
}

// Measure the flat of the rail independently of the triangle pairing in
// lockRail. Exclude the bevel returns. The stiles run down to the sill.
const hinge = door.at - door.width / 2
const latch = hinge + door.width - 0.01
const leafX = -HALL.wall - 0.05
const rail = bounds(wood, (x, y, z) => x > leafX + 0.022 && x < leafX + 0.023 &&
  y > 1 && y < 1.2 && z > hinge + 0.11 && z < latch - 0.11)
const stile = (at: number) => bounds(wood, (x, y, z) =>
  Math.abs(x - leafX) < 0.023 && Math.abs(z - at) < 0.111 && y < 0.03)
const iron = bounds(hall.get('iron')!, (x, y, z) =>
  x > leafX && x < -HALL.wall + 0.1 && y > 0.7 && y < 1.2 && z >= hinge && z <= latch)
const trim = bounds(panel, () => true)
near(rail.front, seat.x)
near((rail.left + rail.right) / 2, (hinge + latch) / 2)
near((trim.left + trim.right) / 2, (hinge + latch) / 2)
near((trim.bottom + trim.top) / 2, (rail.bottom + rail.top) / 2)
assert.ok(trim.left > rail.left + 0.01 && trim.right < rail.right - 0.01)
assert.ok(trim.bottom > rail.bottom + 0.008 && trim.top < rail.top - 0.008)
assert.ok(trim.left > stile(hinge).right + 0.015 && trim.right < stile(latch).left - 0.015)
assert.ok(iron.front > trim.front && iron.top > 1.06) // knob and escutcheon
assert.ok(iron.left - trim.right > 0.04)
assert.ok(trim.back < rail.front && trim.back > rail.front - 0.002)
assert.ok(trim.front - rail.front > 0.01 && trim.front - rail.front < 0.015)
assert.ok(trim.right - trim.left > 0.68 && trim.top - trim.bottom < 0.105)

// No compatible flat in an empty hall, the metal batch or a swung leaf.
assert.equal(lockRail([], []), undefined)
const metal = hall.get('iron')!
assert.equal(lockRail(metal.position, metal.index), undefined)
const swung = wood.position.map((v, i, p) => i % 3 === 0 ? v - 0.1 * (p[i + 2] - hinge) : v)
assert.equal(lockRail(swung, wood.index), undefined)

// The narrow bright ridge surrounds a lower, darker centre. Both rounded
// noses must recede from the top and bottom edges and turn towards the beam.
const { position, normal, color, uv, index } = panel
assert.equal(normal.length, position.length)
assert.equal(color.length, position.length)
assert.equal(uv.length * 3, position.length * 2)
assert.ok([position, normal, color, uv].every(a => a.every(Number.isFinite)))
const lip: number[] = [], field: number[] = []
let ends = 0
for (let i = 0; i < position.length; i += 3) {
  const [x, y, z] = position.slice(i, i + 3)
  const [nx, ny, nz] = normal.slice(i, i + 3)
  near(Math.hypot(nx, ny, nz), 1)
  if (x > trim.front - 0.001) lip.push(color[i])
  if (Math.abs(y - seat.y) < 0.026 && Math.abs(z - seat.z) < 0.28) {
    field.push(color[i])
    assert.ok(x > rail.front + 0.003 && x < trim.front - 0.007)
  }
  if (z < trim.left + 0.001 || z > trim.right - 0.001) {
    assert.ok(Math.abs(y - seat.y) < 0.011 && nz * (z - seat.z) > 0.28)
    ends++
  }
}
assert.ok(ends >= 4 && field.length && lip.length)
assert.ok(Math.min(...lip) > Math.max(...field))
assert.ok(Math.max(...lip) - Math.min(...lip) > 0.4)

// Every triangle, including the end fans and the closing seam, must face
// towards its shading normals. No zero-area slivers at the tangencies.
assert.ok(index.length > 0 && index.length < 3 * 1800)
for (let i = 0; i < index.length; i += 3) {
  const [a, b, c] = index.slice(i, i + 3).map(v => 3 * v)
  const delta = (p: number) => [0, 1, 2].map(k => position[p + k] - position[a + k])
  const [u, v, w] = delta(b), [r, s, t] = delta(c)
  const cross = [v * t - w * s, w * r - u * t, u * s - v * r]
  for (const p of [a, b, c]) assert.ok(cross.reduce((d, f, k) => d + f * normal[p + k], 0) > 1e-10)
}
