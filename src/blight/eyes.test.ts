import assert from 'node:assert/strict'
import { EYE, fitSphere, pupilFor, Pupil, splitEyes, eyeLocal, fitUv, lidLines, ringGrid } from './eyes.ts'

// pupil: small in firelight, wide in the dark, monotonic
assert.equal(pupilFor(1e4), EYE.pupilBright)
assert.equal(pupilFor(1e-4), EYE.pupilDark)
let prev = Infinity
for (const lux of [0.01, 0.1, 1, 10, 100, 1000]) { const p = pupilFor(lux); assert.ok(p <= prev); prev = p }
const pu = new Pupil()
for (let i = 0; i < 300; i++) pu.update(1 / 60, 500)
assert.ok(Math.abs(pu.value - EYE.pupilBright) < 0.01, 'adapts in a few seconds')

// two balls 6 cm apart, 12 mm radius: split, centre, radius, nose side
const P: number[] = []
const ball = (cx: number) => { for (let i = 0; i < 200; i++) { const u = Math.acos(1 - 2 * ((i + 0.5) / 200)), v = i * 2.39996; P.push(cx + 0.012 * Math.sin(u) * Math.cos(v), 1.6 + 0.012 * Math.sin(u) * Math.sin(v), 0.1 + 0.012 * Math.cos(u)) } }
ball(-0.03); ball(0.03)
const eyes = splitEyes(P)
assert.equal(eyes.length, 2)
for (const e of eyes) {
  assert.ok(Math.abs(e.radius - 0.012) < 0.0006, `radius ${e.radius}`)
  assert.ok(Math.abs(Math.abs(e.centre[0]) - 0.03) < 0.001)
  assert.equal(e.side, e.centre[0] < 0 ? 1 : -1, 'side points to the nose')
  const toNose = eyeLocal(e, e.centre[0] + (e.centre[0] < 0 ? 0.01 : -0.01), e.centre[1], e.centre[2])
  assert.ok(toNose[0] > 0.99)
}

// a front cap only (z > 0.3 of a ball): the fitted centre is still the ball's
const cap: [number, number, number][] = []
for (let i = 0; i < 300; i++) { const u = Math.acos(1 - 0.7 * ((i + 0.5) / 300)), v = i * 2.39996; cap.push([0.01 * Math.sin(u) * Math.cos(v), 0.01 * Math.sin(u) * Math.sin(v), 0.5 + 0.01 * Math.cos(u)]) }
const fs = fitSphere(cap)
assert.ok(Math.abs(fs.radius - 0.01) < 1e-6 && Math.abs(fs.centre[2] - 0.5) < 1e-6, `cap fit ${fs.radius} ${fs.centre}`)

// uv fit recovers an affine map from the front of the ball
const loc: [number, number, number][] = [], uv: [number, number][] = []
for (let i = 0; i < 60; i++) {
  const x = Math.sin(i) * 0.6, y = Math.cos(i * 1.7) * 0.6, z = Math.sqrt(1 - x * x - y * y)
  loc.push([x, y, z]); uv.push([0.4 + 0.2 * x - 0.05 * y, 0.6 + 0.03 * x - 0.22 * y])
}
const f = fitUv(loc, uv)
const want = [0.4, 0.6, 0.2, -0.05, 0.03, -0.22]
f.forEach((v, i) => assert.ok(Math.abs(v - want[i]) < 1e-6, `fit ${i}: ${v}`))

// lids from lash roots: roots on the ball at y = +0.5 above and -0.4 below, cards sticking out
const e = eyes[0], lash: number[] = []
for (let k = 0; k < 20; k++) {
  const x = -0.75 + 1.5 * (k / 19)
  for (const y of [0.5, -0.4]) {
    const z = Math.sqrt(1 - x * x - y * y)
    for (const out of [1.02, 1.3]) lash.push(e.centre[0] + x / e.side * e.radius * out, e.centre[1] + y * e.radius * out, e.centre[2] + z * e.radius * out)
  }
}
const lids = lidLines(e, lash)
assert.ok(Math.abs(lids.upper - 0.5) < 0.02, `upper ${lids.upper}`)
for (const y of lids.lower) assert.ok(Math.abs(y + 0.4) < 0.02, `lower ${y}`)
const none = lidLines(e, [])
assert.equal(none.upper, EYE.upperLid)
assert.ok(none.lower.every((v) => v === EYE.lowerLid))

// ring grid: counts, unit directions, triangles facing out
const g = ringGrid(6, 12, 1.6)
assert.equal(g.pos.length / 3, 1 + 6 * 12)
assert.equal(g.index.length / 3, 12 + 5 * 12 * 2)
for (let t = 0; t < g.index.length; t += 3) {
  const v = (k: number) => [g.pos[g.index[t + k] * 3], g.pos[g.index[t + k] * 3 + 1], g.pos[g.index[t + k] * 3 + 2]]
  const a = v(0), b = v(1), c = v(2)
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
  const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
  const m = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3]
  assert.ok(n[0] * m[0] + n[1] * m[1] + n[2] * m[2] > 0, 'outward')
}

console.log('eyes tests passed')
