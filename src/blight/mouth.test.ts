import assert from 'node:assert/strict'
import { MOUTH, rng, seedOf, findMouth, teeth, archAt, slitFromSlice } from './mouth.ts'

// seeded randoms repeat and stay in [0, 1)
const a = rng(5), b = rng(5)
for (let i = 0; i < 100; i++) { const v = a(); assert.equal(v, b()); assert.ok(v >= 0 && v < 1) }
assert.notEqual(seedOf('survivor_smith'), seedOf('survivor_baker'))

// a face profile: two lips bulging forward with a notch between, 75 mm under the eyes
const eye: [number, number, number] = [0, 1.6, 0.09]
const slitY = 1.525
const P: number[] = []
for (let y = 1.47; y < 1.56; y += 0.0005) {
  const lip = Math.exp(-(((y - (slitY + 0.006)) / 0.004) ** 2)) + Math.exp(-(((y - (slitY - 0.007)) / 0.0045) ** 2))
  const notch = Math.exp(-(((y - slitY) / 0.0012) ** 2))
  for (const x of [-0.002, 0, 0.002]) P.push(x, y, 0.1 + 0.008 * lip - 0.006 * notch)
}
const m = findMouth(P, eye)
assert.ok(m, 'found')
assert.ok(Math.abs(m!.slit - slitY) < 0.0012, `slit ${m!.slit}`)
assert.ok(m!.front > 0.105, `front ${m!.front}`)
// the same face at another scale (units) gives the same answer scaled
const P2 = P.map((v) => v * 100)
const m2 = findMouth(P2, [eye[0] * 100, eye[1] * 100, eye[2] * 100], 100)
assert.ok(m2 && Math.abs(m2.slit - slitY * 100) < 0.12, `scaled slit ${m2?.slit}`)
assert.equal(findMouth([], eye), null)
// an open slit (no points between the lips) and a deeper chin fold below: the slit still wins
const Q: number[] = []
for (let y = 1.47; y < 1.56; y += 0.0005) {
  if (Math.abs(y - slitY) < 0.0012) continue
  const lip = Math.exp(-(((y - (slitY + 0.006)) / 0.004) ** 2)) + Math.exp(-(((y - (slitY - 0.007)) / 0.0045) ** 2))
  const fold = Math.exp(-(((y - (slitY - 0.019)) / 0.003) ** 2))
  for (const x of [-0.002, 0, 0.002]) Q.push(x, y, 0.1 + 0.008 * lip - 0.009 * fold)
}
const mq = findMouth(Q, eye)
assert.ok(mq && Math.abs(mq.slit - slitY) < 0.0015, `open slit ${mq?.slit}`)

// the arch runs back from the middle
let prevZ = 1, prevX = -1
for (let s = 0.002; s < 0.05; s += 0.004) { const k = archAt(s, 1); assert.ok(k.z <= prevZ && k.x > prevX); prevZ = k.z; prevX = k.x }

// teeth: 32, mirrored, with a few gaps for the living and many for the dead
const live = teeth(1, 42, false), dead = teeth(1, 42, true)
assert.equal(live.length, 32)
const gaps = (t: typeof live) => t.filter((x) => x.missing).length
assert.ok(gaps(live) <= MOUTH.missing[1])
assert.ok(gaps(dead) >= MOUTH.missingDead[0] - 1 && gaps(dead) <= MOUTH.missingDead[1], `dead gaps ${gaps(dead)}`)
for (const t of live.filter((x) => x.side === 1)) {
  const twin = live.find((x) => x.side === -1 && x.n === t.n && x.upper === t.upper)!
  assert.ok(Math.abs(t.x + twin.x) < 1e-9 && Math.abs(t.z - twin.z) < 1e-9, 'mirrored')
}
// front teeth sit ahead of back teeth; lower teeth behind upper (overbite)
const up = live.filter((x) => x.upper && x.side === 1), lo = live.filter((x) => !x.upper && x.side === 1)
assert.ok(up[0].z > up[7].z)
assert.ok(lo[0].z < up[0].z)
// the living lose back teeth, not front ones
assert.ok(live.filter((x) => x.missing).every((x) => x.n >= 3))

// the slit from a slice: a face strip (x across, y up) whose surface dips 15 mm back in a 1 mm line at y 1.581,
// with a shallower 3 mm crease nearer the first guess (the chin fold's kind) that must not win
{
  const W = 21, H = 241, P: number[] = [], idx: number[] = []
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const y = 1.52 + r * 0.0005, x = -0.02 + c * 0.002
    const z = Math.abs(y - 1.581) < 0.0006 ? 0.135 : Math.abs(y - 1.572) < 0.001 ? 0.147 : 0.15
    P.push(x, y, z)
  }
  const at = (r: number, c: number) => r * W + c
  for (let r = 0; r < H - 1; r++) for (let c = 0; c < W - 1; c++) idx.push(at(r, c), at(r, c + 1), at(r + 1, c + 1), at(r, c), at(r + 1, c + 1), at(r + 1, c))
  const y = slitFromSlice(P, idx, { x: 0, slit: 1.574, front: 0.15 })
  assert.ok(y !== null && Math.abs(y - 1.581) < 0.001, `slice slit ${y}`)
  const flat = P.map((v, i) => (i % 3 === 2 ? 0.15 : v))
  assert.equal(slitFromSlice(flat, idx, { x: 0, slit: 1.574, front: 0.15 }), null)
}

console.log('mouth tests passed')
