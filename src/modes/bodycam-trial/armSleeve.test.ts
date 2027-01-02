import assert from 'node:assert/strict'
import { layoutSleeve, sleeveGrain, sleeveIndex, SLEEVE, SLEEVE_VERTICES, type Vec, type Wrist } from './armSleeve.ts'
import { CLOTH, clothColour } from './viewmodelCloth.ts'

const stride = SLEEVE.sides + 1, rings = SLEEVE_VERTICES / stride
const index = sleeveIndex(), grain = sleeveGrain(1)
const at = (a: Float32Array, i: number): Vec => ({ x: a[i * 3], y: a[i * 3 + 1], z: a[i * 3 + 2] })
const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y + a.z * b.z
const cross = (a: Vec, b: Vec): Vec => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x })
const size = (a: Vec) => Math.hypot(a.x, a.y, a.z)

assert.ok(Number.isInteger(rings) && SLEEVE_VERTICES < 65536)
assert.ok(index.every(i => i < SLEEVE_VERTICES))

function lay(wrist: Wrist, elbow: Vec) {
  const position = new Float32Array(SLEEVE_VERTICES * 3).fill(NaN), normal = position.slice()
  const fold = new Float32Array(SLEEVE_VERTICES).fill(NaN)
  layoutSleeve(wrist, elbow, position, normal, fold)
  const centre = (ring: number) => {
    const c = { x: 0, y: 0, z: 0 }
    for (let j = 0; j < SLEEVE.sides; j++) {
      const p = at(position, ring * stride + j)
      c.x += p.x / SLEEVE.sides; c.y += p.y / SLEEVE.sides; c.z += p.z / SLEEVE.sides
    }
    return c
  }
  return { position, normal, fold, centre }
}
/** Hand pointing down the hall, turned about the view's up and right axes. */
function hand(yaw: number, pitch: number, x = 0.03): Wrist {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch)
  return {
    at: { x, y: -0.12, z: -0.16 },
    right: { x: cy, y: 0, z: -sy }, up: { x: sy * sp, y: cp, z: cy * sp }, back: { x: sy * cp, y: -sp, z: cy * cp },
  }
}

const elbow = { x: 0.3, y: -0.3, z: -0.05 }
const poses: [string, Wrist, Vec][] = [
  ['ready', hand(0, 0), elbow],
  ['wrist cocked', hand(0.9, -0.7), elbow],
  ['other arm', hand(-0.6, 0.4, -0.03), { x: -0.32, y: -0.3, z: -0.05 }],
  ['straight', hand(0, 0), { x: 0.03, y: -0.12, z: 0.2 }],
  ['folded back', hand(0, 0), { x: 0.03, y: -0.12, z: -0.5 }],
  ['elbow at the wrist', hand(0, 0), hand(0, 0).at],
]
for (const [name, wrist, to] of poses) {
  const { position, normal, fold, centre } = lay(wrist, to)
  assert.ok([position, normal, fold].every(a => a.every(Number.isFinite)), `${name}: finite`)
  assert.ok(fold.every(f => Math.abs(f) <= 1), name)
  // Starts at the glove, opening along the hand and no further out than its hem.
  assert.ok(size(sub(centre(0), wrist.at)) < 1e-3, `${name}: meets the glove`)
  assert.ok(dot(sub(centre(1), centre(0)), wrist.back) > 0, `${name}: leaves along the hand`)
  for (let i = 0; i < rings; i++) {
    const a = i * stride, b = a + SLEEVE.sides
    assert.ok(size(sub(at(position, a), at(position, b))) < 1e-7, `${name}: closed seam`)
    assert.ok(size(sub(at(normal, a), at(normal, b))) < 1e-6, `${name}: no lighting seam`)
  }
}

// Heads for the elbow once past the bend, and every face looks outward, so
// backface culling never opens a hole in the visible arm.
for (const [name, wrist, to] of poses.slice(0, 4)) {
  const { position, normal, centre } = lay(wrist, to)
  const run = sub(centre(rings - 1), centre(SLEEVE.gatheredRings)), want = sub(to, wrist.at)
  assert.ok(dot(run, want) / size(run) / size(want) > 0.999, `${name}: runs to the elbow`)
  // The normals must also agree with the winding. The crook itself may overlap.
  let agree = 0, faces = 0
  for (let k = 0; k < index.length; k += 3) {
    const [a, b, c] = [index[k], index[k + 1], index[k + 2]]
    const n = cross(sub(at(position, b), at(position, a)), sub(at(position, c), at(position, a)))
    if (size(n) < 1e-10) continue
    faces++
    if (dot(n, at(normal, a)) > 0) agree++
  }
  assert.ok(agree / faces > 0.97, `${name}: ${agree}/${faces} faces look out`)
  for (const ring of [0, rings - 1]) {
    for (let j = 0; j < SLEEVE.sides; j++) {
      const i = ring * stride + j
      assert.ok(dot(sub(at(position, i), centre(ring)), at(normal, i)) > 0, `${name}: outward`)
    }
  }
}

// The cloth keeps its length however far the arm reaches, so folds don't slide.
{
  const near = lay(hand(0, 0), elbow), far = lay(hand(0, 0), { x: 0.4, y: -0.4, z: -0.04 })
  const measure = (s: ReturnType<typeof lay>, ring: number) => {
    let d = 0
    for (let i = 1; i <= ring; i++) d += size(sub(s.centre(i), s.centre(i - 1)))
    return d
  }
  const end = SLEEVE.gatheredRings
  assert.ok(Math.abs(measure(near, end) - measure(far, end)) < 0.01)
  assert.ok(Math.abs(grain[end * stride * 3 + 2] / 1000 - SLEEVE.gathered) < 1e-6, 'weave measured in millimetres')
}

// Bending gathers the inside of the wrist. The stitched band stays smooth.
{
  const depth = (s: ReturnType<typeof lay>) => Math.max(...s.fold.map(Math.abs))
  const straight = lay(poses[3][1], poses[3][2]), bent = lay(hand(0, 0), elbow)
  assert.ok(depth(bent) > depth(straight) * 1.2)
  assert.ok(bent.fold.slice(0, stride).every(f => f === 0))
}

// Rubber has no weave. Cloth keeps its gloss low, or it films over with grey.
assert.ok(!clothColour(CLOTH.rubber).includes('WEAVE') && clothColour(CLOTH.twill).includes('WEAVE'))
assert.ok(CLOTH.knit.sheen < 0.1 && CLOTH.twill.sheen < 0.1)
assert.ok(!/NaN|undefined|Infinity/.test(Object.values(CLOTH).map(clothColour).join('')))
console.log('bodycam arm sleeve: ok')
