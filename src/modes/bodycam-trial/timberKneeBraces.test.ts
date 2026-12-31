import assert from 'node:assert/strict'
import { DOORS, HALL, LAMPS, buildAsylum } from './asylum.ts'
import { CEILING_LAMPS } from './ceilingLamps.ts'
import {
  BRACE_RIB, FIXTURES, KNEE_BRACE, braceClearances, bracesFit, buildKneeBraces, findBraceBay, type Triangles,
} from './timberKneeBraces.ts'

const hall = buildAsylum()
const wood = hall.get('wood')!
const bay = findBraceBay([wood])!
const sheet = buildKneeBraces(bay)
const { position, normal, uv, color, index } = sheet
const vertices = position.length / 3
const half = vertices / 2

// The bay is measured from the hall's own wood, not assumed.
assert.equal(BRACE_RIB, -2.35)
assert.ok(bay, 'the crossbeam bay at z = -2.35 is found in the asylum wood')
assert.ok(Math.abs(bay.z - BRACE_RIB) < 1e-9)
assert.ok(Math.abs(bay.post - 2.05) < 1e-9 && Math.abs(bay.soffit - 3.26) < 1e-9)
assert.ok(Math.abs(bay.capitalInner - 1.89) < 1e-9 && Math.abs(bay.capitalBottom - 3.14) < 1e-9)
assert.ok(bay.depth > 0.15 && bay.depth <= 0.2)

// Nothing to attach to: no rib here, the plain scaffold's capital-less
// ribs, or a hall whose two sides no longer match.
assert.equal(findBraceBay([wood], -4.5), undefined)
assert.equal(findBraceBay([]), undefined)
function without(drop: (x: number[], y: number[], z: number[]) => boolean): Triangles {
  const kept: number[] = []
  for (let t = 0; t < wood.index.length; t += 3) {
    const tri = [0, 1, 2].map(k => 3 * wood.index[t + k])
    if (!drop(tri.map(i => wood.position[i]), tri.map(i => wood.position[i + 1]), tri.map(i => wood.position[i + 2]))) {
      kept.push(...tri.flatMap(i => [wood.position[i], wood.position[i + 1], wood.position[i + 2]]))
    }
  }
  return { position: kept }
}
const nearRib = (z: number[]) => z.every(v => Math.abs(v - BRACE_RIB) < 0.2)
const capitals = (x: number[], y: number[], z: number[], side?: number) =>
  nearRib(z) && y.every(v => v > 3.13 && v < 3.27) && x.every(v => Math.abs(v) > 1.88 && Math.abs(v) < 2.26) &&
  (side === undefined || x.every(v => Math.sign(v) === side))
assert.equal(findBraceBay([without((x, y, z) => capitals(x, y, z))]), undefined, 'no capitals')
assert.equal(findBraceBay([without((x, y, z) => capitals(x, y, z, 1))]), undefined, 'one capital gone')
assert.equal(findBraceBay([without((x, y, z) => nearRib(z) && y.every(v => v > 3.25) && Math.min(...x) < -1.5)]),
  undefined, 'no crossbeam')
// The full list of surfaces (walls, floor, iron, ...) finds the same bay.
assert.deepEqual(findBraceBay([...hall.values()]), bay)

// Well-formed, one modest batch.
for (const values of [position, normal, uv, color]) assert.ok(values.every(Number.isFinite))
assert.equal(normal.length, position.length)
assert.equal(uv.length, vertices * 2)
assert.equal(color.length, position.length)
assert.ok(index.length % 3 === 0 && index.every(i => Number.isInteger(i) && i >= 0 && i < vertices))
assert.ok(index.length / 3 < 6000, 'triangle budget')
for (let i = 0; i < vertices; i++) {
  assert.ok(Math.abs(Math.hypot(normal[3 * i], normal[3 * i + 1], normal[3 * i + 2]) - 1) < 1e-9)
}

// Every triangle winds to face the way its normals point, on both sides,
// so neither brace culls inside out.
function facing(t: number) {
  const p = (k: number, a: number) => position[3 * index[t + k] + a]
  const e1 = [0, 1, 2].map(a => p(1, a) - p(0, a)), e2 = [0, 1, 2].map(a => p(2, a) - p(0, a))
  const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
  const area = Math.hypot(...n)
  let dot = 0
  for (let k = 0; k < 3; k++) for (let a = 0; a < 3; a++) dot += n[a] * normal[3 * index[t + k] + a]
  return { area, dot }
}
let solid = 0
for (let t = 0; t < index.length; t += 3) {
  const { area, dot } = facing(t)
  if (area < 1e-10) continue
  solid++
  assert.ok(dot > 0, `triangle ${t / 3} faces away from its normals`)
}
assert.ok(solid > index.length / 3 * 0.9)

// Mirrored profiles: the second half is the first reflected through x = 0,
// with normals reflected and winding reversed.
assert.equal(vertices % 2, 0)
for (let i = 0; i < half; i++) {
  const j = i + half
  assert.ok(position[3 * i] > 0 && position[3 * j] < 0, 'right brace first, then left')
  assert.equal(position[3 * j], -position[3 * i])
  assert.equal(position[3 * j + 1], position[3 * i + 1])
  assert.equal(position[3 * j + 2], position[3 * i + 2])
  assert.equal(normal[3 * j], -normal[3 * i])
  assert.equal(normal[3 * j + 1], normal[3 * i + 1])
  assert.equal(normal[3 * j + 2], normal[3 * i + 2])
}
const triangles = index.length / 3
assert.equal(triangles % 2, 0)
for (let t = 0; t < triangles / 2; t++) {
  const a = index.slice(3 * t, 3 * t + 3), b = index.slice(3 * (t + triangles / 2), 3 * (t + triangles / 2) + 3)
  assert.deepEqual(b, [a[0] + half, a[2] + half, a[1] + half])
}
// The left brace is not a pixel-for-pixel copy of the right one's finish.
assert.ok(uv.slice(0, 2 * half).some((v, i) => v !== uv[2 * half + i]))

// Concave: the band lies between its two arcs about a centre out in the
// aisle, and the crown bows toward the corner past the straight chord.
const { centre, inner, outer, thickness } = KNEE_BRACE
const ox = bay.post - centre, oy = bay.soffit - centre
let sweep = 0
for (let i = 0; i < half; i++) {
  const r = Math.hypot(position[3 * i] - ox, position[3 * i + 1] - oy)
  // Pegs stand off the faces but stay inside the band's outline.
  assert.ok(r > inner - 1e-9 && r < outer + 1e-9, `vertex ${i} outside the arcs (r = ${r})`)
  if (Math.abs(r - inner) < 1e-9) sweep++
}
assert.ok(sweep > 2 * KNEE_BRACE.segments, 'the underside follows its arc the whole way')
const toe = [bay.post, oy + Math.sqrt(inner ** 2 - centre ** 2)]
const tip = [ox + Math.sqrt(inner ** 2 - centre ** 2), bay.soffit]
const crown = [ox + inner * Math.SQRT1_2, oy + inner * Math.SQRT1_2]
const chord = [(toe[0] + tip[0]) / 2, (toe[1] + tip[1]) / 2]
const corner = [bay.post, bay.soffit]
assert.ok(Math.hypot(crown[0] - corner[0], crown[1] - corner[1]) < Math.hypot(chord[0] - corner[0], chord[1] - corner[1]) - 0.05)

// Seated ends: a full ring of the profile lies flat on the post face below
// the capital, and another on the soffit inboard of it. Nothing passes
// through either member, and the seats stay inside their flat faces.
const c = braceClearances(sheet, bay)
assert.ok(c.past <= 1e-9)
const seats = { foot: 0, head: 0 }
const perRing = 32 // 16 profile faces, two vertices each
for (let i = 0; i < half; i++) {
  const x = position[3 * i], y = position[3 * i + 1], z = position[3 * i + 2]
  if (Math.abs(x - bay.post) < 1e-9) {
    seats.foot++
    assert.ok(y < bay.capitalBottom - FIXTURES.gap && Math.abs(z - bay.z) <= thickness / 2 + 1e-9)
  }
  if (Math.abs(y - bay.soffit) < 1e-9) {
    seats.head++
    assert.ok(x < bay.capitalInner - FIXTURES.gap && Math.abs(z - bay.z) <= thickness / 2 + 1e-9)
  }
}
assert.deepEqual(seats, { foot: perRing, head: perRing })
assert.ok(c.foot[1] - c.foot[0] > 0.25 && c.head[1] - c.head[0] > 0.25, 'long, solid seats')
assert.ok(Math.abs((c.foot[1] - c.foot[0]) - (c.head[1] - c.head[0])) < 1e-9, 'foot and head seats match')
assert.ok(c.depth <= bay.depth - 0.02, 'pegs and faces inside the beam and post depth')
assert.ok(bracesFit(sheet, bay))

// Fixture clearance. First prove the pipe constants still describe the
// asylum's iron, then keep the braces off them, the capital and the
// optional ceiling camera's envelope.
const iron = hall.get('iron')!
for (const pipe of FIXTURES.pipes) {
  let from = Infinity, to = -Infinity
  for (let i = 0; i < iron.position.length; i += 3) {
    const d = Math.hypot(iron.position[i] - pipe.x, iron.position[i + 1] - pipe.y)
    if (Math.abs(d - pipe.radius) < 1e-9) {
      from = Math.min(from, iron.position[i + 2])
      to = Math.max(to, iron.position[i + 2])
    }
  }
  assert.ok(from < BRACE_RIB - 10 && to > BRACE_RIB + 5, `pipe at y = ${pipe.y} runs past the rib`)
}
assert.ok(c.pipes >= FIXTURES.gap)
assert.ok(c.capital >= FIXTURES.gap && c.capital < 0.05, 'tucked close under the capital, not touching')
assert.ok(c.camera >= FIXTURES.cameraGap)
assert.ok(FIXTURES.camera.x1 < -0.5 && FIXTURES.camera.z0 < BRACE_RIB && FIXTURES.camera.z1 > BRACE_RIB)
// Its whole mount face on the soffit stays free of the left brace's head.
assert.ok(-c.head[1] < FIXTURES.camera.x0 - FIXTURES.cameraGap)

// No asylum timber pokes through the band (doors, trim, capitals).
for (const [, s] of hall) {
  for (let i = 0; i < s.position.length; i += 3) {
    const x = Math.abs(s.position[i]), y = s.position[i + 1], z = s.position[i + 2]
    if (Math.abs(z - bay.z) >= thickness / 2 || x >= bay.post || y >= bay.soffit) continue
    const r = Math.hypot(x - ox, y - oy)
    const phi = Math.atan2(y - oy, x - ox)
    assert.ok(!(r > inner && r < outer && phi > 0 && phi < Math.PI / 2), `hall vertex inside a brace at ${x}, ${y}`)
  }
}

// Lamps and doors keep their own space.
for (const lamp of LAMPS) assert.ok(Math.abs(lamp.z - bay.z) > 0.8)
for (const lamp of CEILING_LAMPS) assert.ok(Math.abs(lamp.z - bay.z) > 1.5)
for (const door of DOORS) assert.ok(c.lowest > door.height + 0.3)

// A level view keeps the central opening clear: the braces stay up in the
// top of the corridor and reach well short of the middle.
assert.ok(c.lowest > 2.55 && c.lowest < 2.75)
assert.ok(c.reach < 0.7 && 2 * (bay.post - c.reach) > 2.6)
assert.ok(c.lowest < HALL.height)

// Looking up from a low pistol hold, a thin worn arris on the underside
// catches the light, and the recessed centre of the face stays dark.
const eye = [0.15, 1.2, bay.z + 1.4]
let worn = 0, wornFacing = 0
const tints = new Set<number>()
for (let i = 0; i < vertices; i++) {
  const t = color[3 * i]
  assert.ok(color[3 * i + 1] === t && color[3 * i + 2] === t)
  tints.add(Math.round(t * 100))
  if (t < 1.15) continue
  worn++
  const view = [0, 1, 2].map(a => eye[a] - position[3 * i + a])
  if (view[0] * normal[3 * i] + view[1] * normal[3 * i + 1] + view[2] * normal[3 * i + 2] > 0) wornFacing++
}
assert.ok(worn > 0 && wornFacing > worn * 0.25, 'the worn underside arris faces a low camera')
assert.ok(Math.min(...tints) <= 40 && Math.max(...tints) >= 140, 'dark recess and bright worn edge')
// The underside normals point down into the aisle along the whole curve.
let soffitDown = 0
for (let i = 0; i < half; i++) {
  const r = Math.hypot(position[3 * i] - ox, position[3 * i + 1] - oy)
  if (Math.abs(r - inner) < 1e-9 && normal[3 * i + 2] === 0) {
    assert.ok(normal[3 * i] < 0 && normal[3 * i + 1] < 0)
    soffitDown++
  }
}
assert.ok(soffitDown > KNEE_BRACE.segments)

// Built the same way every time.
assert.deepEqual(buildKneeBraces(bay), sheet)
